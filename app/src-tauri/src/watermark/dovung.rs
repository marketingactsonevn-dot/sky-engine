//! DÒ VÙNG WATERMARK — Rust thuần + ffmpeg, KHÔNG một thư viện thị giác máy nào.
//!
//! ══════════════════════════════════════════════════════════════════════════════════════════
//! TÍN HIỆU: «CẠNH BỀN» (temporal min-gradient), KHÔNG PHẢI «VÙNG ÍT BIẾN THIÊN»
//! ══════════════════════════════════════════════════════════════════════════════════════════
//!
//! Đường đầu tiên thử là đường ai cũng nghĩ tới: watermark bán trong suốt làm NHOÀ biến thiên
//! của nền (hợp thành = α·logo + (1−α)·nền, nên độ lệch theo thời gian bị nhân với 1−α), vậy
//! cứ tìm vùng có độ lệch THẤP bất thường. Đo trên fixture thật (mandelbrot 1280×720 + hộp
//! trắng@0.55 góc dưới phải) thì đường ấy YẾU:
//!
//!   độ lệch trung vị toàn khung 8,75 · trong hộp watermark 6,30 · vành quanh hộp 14,45
//!
//! Tỉ số 6,30/14,45 = 0,44 — có tín hiệu, nhưng NỀN TĨNH cho đúng con số ấy hoặc thấp hơn.
//! Bản đồ ASCII của độ lệch (in ra lúc đo 28/08) cho thấy nửa TRÁI của hộp không
//! nổi lên chút nào, vì chỗ ấy nền vốn đã ít chuyển động: 0,45 × «gần 0» vẫn là gần 0, không
//! phân biệt được với nền.
//!
//! Tín hiệu MẠNH hơn hẳn là **cạnh bền**: watermark có đường viền và nét chữ nằm ở ĐÚNG toạ độ
//! ấy trong MỌI khung. Lấy độ lớn gradient của từng khung rồi lấy **cực tiểu theo thời gian**:
//!
//!   · nội dung cảnh chuyển động → hiếm khi có cạnh mạnh ở đúng một pixel suốt cả 12 khung
//!     → cực tiểu ≈ 0;
//!   · viền watermark → cạnh mạnh ở đúng pixel ấy trong cả 12 khung → cực tiểu CAO.
//!
//! Cùng fixture, bản đồ cực tiểu vẽ ra nguyên cái hộp và chữ «Veo» bên trong, sắc nét tới từng
//! pixel (p99 toàn khung = 29, đỉnh trong hộp = 213). Bbox suy ra lệch ~1 px lưới phân tích.
//!
//! THE PRICE OF THIS SIGNAL, stated plainly: a STILL part of the scene also has persistent edges.
//! No test on pixels alone can tell «a logo pasted on» from «a painting on a wall that never
//! moves». That is why detection returns a **confidence score** and an auto/manual flag: the
//! machine offers a box and a number saying how much it trusts it, and the user confirms or drags
//! it. Three nets in `cham_diem` lower the score for exactly those cases — the region must sit on
//! the EDGE BAND, the background around it must MOVE more than its inside, and it must be logo-sized.
//!
//! ══════════════════════════════════════════════════════════════════════════════════════════
//! RÚT KHUNG: `-ss … -f rawvideo` RA STDOUT, KHÔNG GHI FILE TẠM
//! ══════════════════════════════════════════════════════════════════════════════════════════
//!
//! Rút ra PNG/PGM rồi đọc lại thì phải có một thư mục tạm, phải dọn nó, và phải dọn được cả khi
//! lượt dò nổ giữa chừng — ba việc mà `cut.rs` đã trả giá để học (`clear_staging`, sân tên theo
//! pid, dọn ở `RunEvent::Exit`). Ở đây không cần: `-f rawvideo -pix_fmt gray` đổ ĐÚNG w×h byte
//! ra stdout, đọc thẳng vào `Vec<u8>`. Không file nào sinh ra thì không file nào phải dọn — và
//! nghiệm thu «không rác» thành hiển nhiên đúng thay vì phải canh.
//!
//! Mỗi khung một lượt spawn với `-ss` ĐỨNG TRƯỚC `-i` (seek nhanh, nhảy tới keyframe gần nhất
//! rồi giải mã 1 khung). 12 lượt trên một clip local là ~1 s. Một lượt `select` duy nhất tiết
//! kiệm được vài trăm ms nhưng phải tự lo chuyện khung ra không đúng số đã hẹn khi clip có
//! timestamp gãy — và một bản đồ dựng từ 9 khung trong khi mã tưởng là 12 là một bug im lặng.

use std::io::Read;
use std::path::Path;
use std::process::Stdio;
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};

use super::thamso::ThamSoDo;
use crate::lenh::lenh_nhom;

/// Trần thời gian cho MỘT lượt rút khung. Một file trên ổ mạng đang copy dở có thể treo ffmpeg
/// vô hạn; không có trần thì lượt dò treo theo, và nút Huỷ của lô cũng treo theo.
const TRAN_MOT_KHUNG: Duration = Duration::from_secs(30);
const NHIP_CHO: Duration = Duration::from_millis(15);

/// Sàn TUYỆT ĐỐI cho «cạnh bền». Phân vị một mình là chưa đủ: một clip nền đen tuyền có phân vị
/// 99% bằng 0, và mọi hạt nhiễu nén đều vượt «phân vị 99%» của một phân bố toàn số 0. Dưới sàn
/// này thì không có cạnh nào đáng gọi là cạnh.
const SAN_CANH: f32 = 10.0;

/// Khoảng cách (px lưới) mà hai mảnh còn được coi là CÙNG một watermark.
///
/// Watermark chữ («Veo», «Made with Google AI») không có viền: mỗi nét chữ là một mảnh rời, và
/// không gộp thì bbox trả về là bbox của MỘT chữ cái. 6 px lưới ở khổ 320 ứng với ~2% bề rộng
/// khung — đủ để nối các chữ trong một dòng, chưa đủ để nối logo góc trái với logo góc phải.
const KHE_GOP: i32 = 6;

/// Số pixel tối thiểu của một mảnh trước khi gộp. Dưới mức này là hạt nhiễu nén sống sót qua
/// ngưỡng, và một hạt đơn độc kéo bbox ra xa là cách chắc nhất để hộp trả về to gấp đôi.
const PX_MANH_TOI_THIEU: usize = 4;

/* ══════════════════════════════════════════════════════════════════════════════════════════
   MỒI SPARKLE GEMINI — hình học ĐO ĐƯỢC 29/08, không phải phỏng đoán
   ══════════════════════════════════════════════════════════════════════════════════════════

   Watermark Gemini là một ngôi sao 4 cánh (astroid) trắng bán trong suốt, và VỊ TRÍ + CỠ của
   nó là HẰNG SỐ theo cạnh ngắn của khung. Đo trên video Gemini thật ở BA khổ (script đo một
   lượt 29/08, không còn trong kho; công thức dưới đây do unit test
   `tim_sparkle_gemini_dung_cho_thi_bat_sai_cho_thi_khong` cuối file ghim):

     720×1280 dọc :  hộp 50×50  @ x575..624 y1135..1184 → mép phải/dưới 95 px
     1080×1920 dọc:  hộp 74×74  @ mép phải/dưới 143 px          (95/720 = 143/1080 = 13,2%)
     1280×720 ngang: hộp 48×50  @ mép phải/dưới 96/95 px

   Cả ba khớp một công thức: cạnh hộp = 6,9% × min(w,h), tâm cách mép phải VÀ mép dưới đúng
   16,7% × min(w,h). Biết trước hình dạng + vị trí thì không cần đợi thuật chung «cạnh bền»
   gom mảnh — dò THẲNG tại chỗ ấy bằng khuôn astroid: viền sao phải sáng trên bản đồ cạnh bền,
   còn TRONG sao lẫn NGOÀI sao phải tối. Một vật thể của cảnh muốn giả được tín hiệu này phải
   đứng yên suốt clip, nằm đúng toạ độ ấy, đúng cỡ ấy, VÀ có viền hình sao 4 cánh — xác suất
   ấy là cái giá chấp nhận được cho một cú «tìm thấy là chắc chắn». */

/// Cạnh hộp sparkle / cạnh ngắn khung (đo: 50/720 = 74/1080 = 0,069).
const SPARKLE_CANH: f32 = 0.069;
/// Tâm sparkle cách mép phải & mép dưới / cạnh ngắn khung (đo: 120/720 = 0,167).
const SPARKLE_TAM: f32 = 0.167;
/// Bán kính quét quanh vị trí kỳ vọng (theo cạnh ngắn) — phòng video bị crop/pad nhẹ.
const SPARKLE_QUET: f32 = 0.035;
/// Ba tỉ lệ cỡ đem thử — Gemini đổi cỡ theo đúng công thức, nhưng video bị scale lại
/// (ví dụ upload 1080 rồi tải về 720) làm sparkle to/nhỏ hơn danh nghĩa một chút.
const SPARKLE_TI_LE: [f32; 3] = [0.85, 1.0, 1.18];
/// Điểm khuôn tối thiểu để coi là TÌM THẤY. Đo 29/08: video Gemini thật cho q = 0,55–0,80;
/// fixture mandelbrot SẠCH (không con dấu) cho q < 0,2. Đặt giữa hai cụm. Fixture con dấu
/// sparkle của `tests::nghiem_thu_chay_that` rơi vào cụm trên (ra điểm 0,97).
const SPARKLE_Q_TOI_THIEU: f32 = 0.35;

/* ══════════════════════════════════════════════════════════════════════════════════════════
   CON DẤU TRÊN NỀN SÁNG — vì sao sàn tuyệt đối `SAN_CANH` phải nhường chỗ cho HÌNH DẠNG
   ══════════════════════════════════════════════════════════════════════════════════════════

   Ca của Đại ca (`Create_BBIA_beauty_video_202608261709.mp4`, quay mỹ phẩm trên nền trắng):
   con dấu CÒN NGUYÊN, khuôn astroid chấm q = 0,686 — thừa sức vượt `SPARKLE_Q_TOI_THIEU` —
   nhưng lượt quét BỎ QUA nó vì `m_vien` chỉ 8,9 < `SAN_CANH` (10,0). Trắng nửa trong suốt
   trên nền gần trắng thì cạnh YẾU TUYỆT ĐỐI, dù nó vẫn là cạnh mạnh nhất trong cả vùng.

   Đo TRỌN 73 video mp4 trong ~/Downloads (38 còn dấu · 35 sạch, đối chiếu bằng mắt trên ảnh
   trung vị theo thời gian của vùng con dấu):

     · Nền sáng KHÔNG hiếm: mười ba video còn dấu có `m_vien` < 10 — trong đó bảy cái hoặc
       tụt xuống rổ «gợi ý» hoặc mất hẳn. Đây là ca THƯỜNG của một studio quay nền trắng.
     · Hạ/bỏ sàn KHÔNG ĐỦ một mình: video SẠCH `flow-0485d152` chấm q = 0,337 — cách ngưỡng
       0,35 đúng 0,013. Bỏ sàn mà không thêm gì là mời hộp-ma quay lại qua chính cửa này.

   Chỗ tách bạch nằm ở HÌNH DẠNG, không ở độ mạnh. Sparkle Gemini có BỐN cánh; một cạnh của
   cảnh chỉ chiếu sáng được MỘT cung của vành. Chấm lại q trên cung YẾU NHẤT trong bốn cung:

       còn dấu, viền yếu:  0,232 · 0,318 · 0,411 · 0,441 · 0,483 · 0,487 · 0,522 … 0,674
       SẠCH, mọi ca:      ≤ 0,098   (và `flow-0485d152` — ca nguy hiểm nhất — ra −0,150)

   Hai cụm cách nhau một quãng rộng; 0,15 là trung bình nhân của 0,098 và 0,232.

   Nên: viền mạnh tuyệt đối (≥ `SAN_CANH`) → giữ NGUYÊN luật cũ, không đụng gì (video đang tự
   bật không được phép kém đi). Viền yếu → mở cửa, nhưng đòi con dấu phải ĐỦ BỐN CÁNH. */

/// q của cánh YẾU NHẤT phải vượt mức này thì một khuôn có viền yếu tuyệt đối mới được tin.
/// Trung bình nhân của hai cụm đo được (sạch ≤ 0,098 · còn dấu ≥ 0,232) — xem khối trên.
const SPARKLE_CANH_YEU_TOI_THIEU: f32 = 0.15;

/// «Bán kính» astroid của một điểm lệch tâm (dx, dy) so với sao bán kính `r`:
/// trị 1.0 đúng trên viền sao, < 1 trong sao, > 1 ngoài sao. Số mũ 2/3 là định nghĩa astroid —
/// bốn cánh nhọn theo trục, hõm sâu ở chéo, đúng dáng sparkle Gemini trong ảnh đo.
fn ban_kinh_sao(r: f32, dx: f32, dy: f32) -> f32 {
    if r <= 0.0 {
        return f32::INFINITY;
    }
    (dx.abs() / r).powf(2.0 / 3.0) + (dy.abs() / r).powf(2.0 / 3.0)
}

/// DÒ SPARKLE GEMINI trên bản đồ cạnh bền. Trả `(vùng trên lưới, điểm tin cậy)` khi khuôn khớp.
///
/// Cách chấm: tại mỗi tâm thử, chia các ô quanh tâm làm ba vành theo `ban_kinh_sao` —
/// VIỀN (0,78–1,18) · TRONG (< 0,55) · NGOÀI (1,35–1,85). Sparkle thật: viền sáng, trong và
/// ngoài tối (sao đặc màu nên trong phẳng, quanh sao là nền động nên cạnh bền ≈ 0).
/// q = (viền − nền)/(viền + nền + 4) — cộng 4 để một viền lờ mờ 2–3 đơn vị không chia ra q to.
pub fn tim_sparkle_gemini(gmin: &[f32], w: u32, h: u32) -> Option<(Vung, f32)> {
    let (wu, hu) = (w as usize, h as usize);
    if gmin.len() != wu * hu || wu < 32 || hu < 32 {
        return None;
    }
    let m = wu.min(hu) as f32;
    let cx0 = wu as f32 - SPARKLE_TAM * m;
    let cy0 = hu as f32 - SPARKLE_TAM * m;
    let quet = ((SPARKLE_QUET * m).round() as i32).max(2);

    // (q, r, cx, cy, viền, nền) — viền/nền đi kèm vì khâu duyệt cuối cần biết khuôn này thắng
    // nhờ cạnh MẠNH hay chỉ nhờ TỈ SỐ; xem khối «CON DẤU TRÊN NỀN SÁNG».
    let mut tot_nhat: Option<(f32, f32, i32, i32, f32, f32)> = None;
    for ti_le in SPARKLE_TI_LE {
        let r = SPARKLE_CANH * m / 2.0 * ti_le;
        // Khuôn dựng MỘT lần cho mỗi cỡ rồi trượt — dựng lại ở từng tâm là phí vô ích.
        let rr = (r * 1.9).ceil() as i32;
        let mut vien: Vec<(i32, i32)> = Vec::new();
        let mut trong: Vec<(i32, i32)> = Vec::new();
        let mut ngoai: Vec<(i32, i32)> = Vec::new();
        for dy in -rr..=rr {
            for dx in -rr..=rr {
                let rho = ban_kinh_sao(r, dx as f32, dy as f32);
                if rho < 0.55 {
                    trong.push((dx, dy));
                } else if (0.78..=1.18).contains(&rho) {
                    vien.push((dx, dy));
                } else if (1.35..=1.85).contains(&rho) {
                    ngoai.push((dx, dy));
                }
            }
        }
        if vien.len() < 8 {
            continue; // lưới quá thô cho cỡ này — không có gì để chấm
        }
        let tb = |cx: i32, cy: i32, o: &[(i32, i32)]| -> f32 {
            let mut s = 0.0f32;
            let mut n = 0usize;
            for &(dx, dy) in o {
                let x = cx + dx;
                let y = cy + dy;
                if x >= 0 && y >= 0 && (x as usize) < wu && (y as usize) < hu {
                    s += gmin[(y as usize) * wu + x as usize];
                    n += 1;
                }
            }
            if n == 0 { 0.0 } else { s / n as f32 }
        };
        for oy in -quet..=quet {
            for ox in -quet..=quet {
                let cx = cx0.round() as i32 + ox;
                let cy = cy0.round() as i32 + oy;
                // KHÔNG chặn ở `SAN_CANH` nữa: trên nền trắng, viền thật chỉ 7–10 mà q vẫn
                // 0,6–0,7. Sàn ấy chuyển thành điều kiện DUYỆT ở cuối hàm, nơi ca viền yếu
                // phải trả bằng bằng chứng hình dạng bốn cánh.
                let m_vien = tb(cx, cy, &vien);
                let nen = tb(cx, cy, &trong).max(tb(cx, cy, &ngoai));
                let q = (m_vien - nen) / (m_vien + nen + 4.0);
                if tot_nhat.map_or(true, |(bq, ..)| q > bq) {
                    tot_nhat = Some((q, r, cx, cy, m_vien, nen));
                }
            }
        }
    }

    let (q, r, cx, cy, m_vien, nen) = tot_nhat?;
    if q < SPARKLE_Q_TOI_THIEU {
        return None;
    }
    // VIỀN YẾU TUYỆT ĐỐI → phải đủ BỐN CÁNH. Viền mạnh thì giữ nguyên luật cũ, không đụng:
    // mọi video đang tự bật đều thắng ở nhánh này, và nhánh này không được phép kém đi.
    if m_vien < SAN_CANH && q_canh_yeu_nhat(gmin, wu, hu, r, cx, cy, nen) < SPARKLE_CANH_YEU_TOI_THIEU
    {
        return None;
    }
    // Hộp bao sao: cánh sao chạm đúng ±r theo trục; nở 15% cho quầng khử răng cưa.
    let nua = (r * 1.15).ceil() as i32;
    let x0 = (cx - nua).max(0);
    let y0 = (cy - nua).max(0);
    let x1 = (cx + nua + 1).min(wu as i32);
    let y1 = (cy + nua + 1).min(hu as i32);
    if x1 <= x0 || y1 <= y0 {
        return None;
    }
    // Điểm tin cậy: khuôn khớp là bằng chứng mạnh hơn mọi lưới của `cham_diem` — sàn 0,72
    // (đủ vượt ngưỡng tự bật mặc định 0,70), lên tới 0,97 khi viền tách bạch hẳn.
    let diem = (0.72 + 0.45 * q).min(0.97);
    Some((
        Vung { x: x0 as u32, y: y0 as u32, w: (x1 - x0) as u32, h: (y1 - y0) as u32 },
        diem,
    ))
}

/// q của CÁNH YẾU NHẤT trong bốn cánh sao. Chia vành viền astroid làm bốn cung theo trục —
/// phải · trên · trái · dưới, ranh giới là hai đường chéo, đúng chỗ astroid hõm sâu nhất — lấy
/// trung bình cạnh bền từng cung rồi chấm cung THẤP NHẤT bằng đúng công thức q của khuôn.
///
/// Vì sao đây là phép thử ĐÚNG cho ca viền yếu: một cạnh của cảnh (mép bàn, viền chai, đường
/// kẻ studio) chạy qua vị trí con dấu thì thắp sáng được MỘT cung của vành và để ba cung kia
/// tối — q tổng vẫn có thể đẹp, nhưng cung yếu nhất sụp xuống. Con dấu Gemini thì sáng đều cả
/// bốn cánh vì bốn cánh ấy là cùng một hình. Đo 73 video: video sạch nguy hiểm nhất
/// (`flow-0485d152`, q tổng 0,337) ra **−0,150** ở phép này, còn con dấu mờ nhất vẫn 0,232.
fn q_canh_yeu_nhat(gmin: &[f32], wu: usize, hu: usize, r: f32, cx: i32, cy: i32, nen: f32) -> f32 {
    let rr = (r * 1.9).ceil() as i32;
    let mut tong = [0.0f32; 4];
    let mut dem = [0usize; 4];
    for dy in -rr..=rr {
        for dx in -rr..=rr {
            if !(0.78..=1.18).contains(&ban_kinh_sao(r, dx as f32, dy as f32)) {
                continue;
            }
            let cung = if dx.abs() >= dy.abs() {
                if dx >= 0 { 0 } else { 2 }
            } else if dy < 0 {
                1
            } else {
                3
            };
            let x = cx + dx;
            let y = cy + dy;
            if x >= 0 && y >= 0 && (x as usize) < wu && (y as usize) < hu {
                tong[cung] += gmin[(y as usize) * wu + x as usize];
                dem[cung] += 1;
            }
        }
    }
    // Một cung KHÔNG có ô nào (khuôn thò ra ngoài lưới) là một cung không chứng minh được gì —
    // trả 0 cho nó, và cánh yếu nhất kéo cả khuôn xuống. Đây là hướng an toàn.
    let mut yeu = f32::INFINITY;
    for i in 0..4 {
        let tb = if dem[i] == 0 { 0.0 } else { tong[i] / dem[i] as f32 };
        yeu = yeu.min(tb);
    }
    (yeu - nen) / (yeu + nen + 4.0)
}

/// Một khung xám ở khổ lưới phân tích.
#[derive(Debug, Clone)]
pub struct KhungXam {
    pub w: u32,
    pub h: u32,
    pub px: Vec<u8>,
}

/// Vùng watermark trên khổ NGUỒN. `x/y/w/h` là pixel thật của video, không phải lưới phân tích.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Vung {
    pub x: u32,
    pub y: u32,
    pub w: u32,
    pub h: u32,
}

impl Vung {
    /// Nở ra `pad` px mỗi phía rồi KẸP vào trong khung. Không bao giờ trả về vùng rỗng: bề rộng
    /// và bề cao tối thiểu 2 px, vì một mặt nạ 0 px là một `removelogo` chạy mà không xoá gì và
    /// không báo gì.
    pub fn no_va_kep(self, pad: u32, kho_w: u32, kho_h: u32) -> Option<Vung> {
        if kho_w < 2 || kho_h < 2 {
            return None;
        }
        let x0 = self.x.saturating_sub(pad);
        let y0 = self.y.saturating_sub(pad);
        let x1 = self.x.saturating_add(self.w).saturating_add(pad).min(kho_w);
        let y1 = self.y.saturating_add(self.h).saturating_add(pad).min(kho_h);
        if x1 <= x0 || y1 <= y0 {
            return None;
        }
        let w = (x1 - x0).max(2).min(kho_w);
        let h = (y1 - y0).max(2).min(kho_h);
        // Sau khi ép bề rộng tối thiểu, gốc có thể tràn mép phải — kéo ngược vào.
        let x = x0.min(kho_w.saturating_sub(w));
        let y = y0.min(kho_h.saturating_sub(h));
        Some(Vung { x, y, w, h })
    }
}

/// A region WITH its record: position · size · confidence · auto-detected or manually adjusted.
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VungCoLyLich {
    #[serde(flatten)]
    pub vung: Vung,
    /// 0..1. Xem `cham_diem` — và xem đoạn «CÁI GIÁ CỦA TÍN HIỆU NÀY» ở đầu file.
    pub confidence: f32,
    /// `true` = detected by the machine · `false` = dragged by the user. This field CANNOT be
    /// derived from the data, so it must travel through the whole pipeline: the UI draws detected
    /// and dragged boxes differently, and a run must record which box it used.
    pub auto: bool,
}

/// Kết quả dò của MỘT clip.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct KetQuaDo {
    pub source_path: String,
    pub width: u32,
    pub height: u32,
    pub duration_us: u64,
    /// Rỗng = không tìm thấy gì đáng tin. KHÔNG phải lỗi — UI mời người dùng kéo tay.
    ///
    /// Từ 29/08 danh sách này CHỈ chứa vùng có điểm ≥ ngưỡng tự bật (`min_confidence`) —
    /// bệnh «3 hộp trên video 1 watermark» đến từ việc bày mọi ứng viên 44–58% như hộp thật.
    pub regions: Vec<VungCoLyLich>,
    /// Ứng viên DƯỚI ngưỡng tự bật — UI KHÔNG tự vẽ, chỉ bày khi người dùng mở «gợi ý thêm».
    /// Trường mới, cộng thêm: UI cũ chưa biết nó thì bỏ qua, không vỡ hợp đồng.
    pub suggestions: Vec<VungCoLyLich>,
    /// Số khung thật sự rút được (có clip trả về ít hơn số hẹn ở những giây cuối).
    pub frames_analysed: u32,
    /// Câu giải thích khi `regions` rỗng — để UI nói được VÌ SAO thay vì im lặng.
    pub note: Option<String>,
}

/// Khổ lưới phân tích ứng với một khổ nguồn. Cả hai cạnh CHẴN — `scale` ra khổ lẻ vẫn chạy
/// nhưng ánh xạ bbox ngược về nguồn sẽ lệch nửa pixel ở cạnh phải/dưới.
pub fn kho_luoi(src_w: u32, src_h: u32, be_rong: u32) -> Option<(u32, u32)> {
    if src_w == 0 || src_h == 0 {
        return None;
    }
    let w = be_rong.min(src_w).max(16) & !1;
    let h = ((u64::from(w) * u64::from(src_h) / u64::from(src_w)) as u32).max(16) & !1;
    Some((w, h))
}

/// Mốc thời gian (giây) của khung thứ `i` trong `n` khung rải đều.
///
/// Lấy GIỮA mỗi khoảng chứ không phải mép: khung tại t=0 của nhiều file là một khung đen hoặc
/// một khung fade-in, và khung tại t=duration thường không tồn tại. Giữa khoảng thì cả hai đầu
/// đều an toàn mà vẫn phủ đều trục thời gian.
pub fn moc_thoi_gian(i: u32, n: u32, thoi_luong_us: u64) -> f64 {
    let dur = thoi_luong_us as f64 / 1_000_000.0;
    if n == 0 {
        return 0.0;
    }
    dur * (f64::from(i) + 0.5) / f64::from(n)
}

/// Bộ đối số ffmpeg rút MỘT khung xám ra stdout. Hàm THUẦN, có test — đây là chỗ một cờ sai
/// biến cả bản đồ cạnh thành rác mà không ai thấy.
///
/// Vì sao từng cờ:
///   `-nostdin`                ffmpeg không được cướp stdin của app.
///   `-loglevel error`         stderr chỉ để bắt lỗi; KHÔNG cần `-stats` (không có tiến độ).
///   `-ss` TRƯỚC `-i`          seek nhanh: nhảy tới keyframe rồi giải mã, thay vì giải mã từ 0.
///   `-an -sn -dn`             không đụng tới tiếng/phụ đề/dữ liệu — chỉ tốn thời gian.
///   `-frames:v 1`             đúng một khung.
///   `scale=…:flags=bilinear`  bilinear chứ không lanczos: lanczos có overshoot ở cạnh, và ta
///                             đang ĐO cạnh — nó sẽ tự vẽ thêm cạnh cho mình đo.
///   `format=gray`             một kênh; watermark Gemini/Flow là xám/trắng, kênh màu không
///                             thêm tín hiệu mà nhân ba số phép.
///   `-f rawvideo -pix_fmt gray -`  đúng w×h byte ra stdout, không header, không file tạm.
pub fn doi_so_rut_khung(nguon: &Path, giay: f64, w: u32, h: u32) -> Vec<String> {
    vec![
        "-hide_banner".into(),
        "-nostdin".into(),
        "-loglevel".into(),
        "error".into(),
        "-ss".into(),
        format!("{giay:.3}"),
        "-i".into(),
        nguon.to_string_lossy().into_owned(),
        "-an".into(),
        "-sn".into(),
        "-dn".into(),
        "-frames:v".into(),
        "1".into(),
        "-vf".into(),
        format!("scale={w}:{h}:flags=bilinear,format=gray"),
        "-f".into(),
        "rawvideo".into(),
        "-pix_fmt".into(),
        "gray".into(),
        "-".into(),
    ]
}

/// Chạy ffmpeg và đọc stdout NHỊ PHÂN, có trần thời gian.
///
/// Vì sao không dùng `cut::run_capture_within`: hàm ấy là `private` và trả `String` — đổ w×h
/// byte gray qua `String::from_utf8_lossy` là hỏng dữ liệu (mọi byte ≥ 0x80 thành U+FFFD).
/// Sửa hàm bên ấy thì đụng file đang có workflow khác sửa, nên bản nhị phân sống ở đây; hình
/// dạng (hai luồng drain + poll `try_wait` + kill khi quá hạn) giữ NGUYÊN của bản gốc, vì đó
/// mới là phần đã trả giá: đọc stdout tới EOF trước khi `wait()` là công thức deadlock khi pipe
/// đầy, và không kill khi quá hạn là một ffmpeg treo giữ luôn cả lô.
fn chay_lay_byte(args: &[String], tran: Duration) -> Result<Vec<u8>, String> {
    let ffmpeg = crate::cut::find_binary("ffmpeg")
        .ok_or_else(|| "ffmpeg not found. Install FFmpeg and make sure it is on your PATH.".to_string())?;

    // Nhóm riêng + cửa dừng chung `cut::giet` (HM-KT-01 mũi 3) — cùng hợp đồng «HUỶ = GIẾT»
    // với mọi ffmpeg khác của app; hai cặp `kill()` + `wait()` chép tay bên dưới gộp về đó.
    let mut child = lenh_nhom(ffmpeg)
        .args(args)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("Could not start ffmpeg: {e}"))?;

    let doc_out = std::thread::spawn({
        let mut out = child.stdout.take();
        move || {
            let mut buf = Vec::new();
            if let Some(out) = out.as_mut() {
                let _ = out.read_to_end(&mut buf);
            }
            buf
        }
    });
    let doc_err = std::thread::spawn({
        let mut err = child.stderr.take();
        move || {
            let mut s = String::new();
            if let Some(err) = err.as_mut() {
                let _ = err.read_to_string(&mut s);
            }
            s
        }
    });

    let han = Instant::now() + tran;
    let xong = loop {
        match child.try_wait() {
            Ok(Some(st)) => break Some(st),
            Ok(None) => {}
            Err(e) => {
                crate::cut::giet(&mut child);
                return Err(format!("Could not wait for ffmpeg: {e}"));
            }
        }
        if Instant::now() >= han {
            // Giết là cách đóng pipe — hai luồng drain ở trên mới về được.
            crate::cut::giet(&mut child);
            break None;
        }
        std::thread::sleep(NHIP_CHO);
    };

    let out = doc_out.join().unwrap_or_default();
    let err = doc_err.join().unwrap_or_default();

    let Some(st) = xong else {
        return Err(format!("ffmpeg did not answer within {}s while sampling a frame.", tran.as_secs()));
    };
    if !st.success() {
        return Err(format!("ffmpeg failed while sampling a frame: {}", err.trim()));
    }
    Ok(out)
}

/// Số lượt rút khung chạy SONG SONG. Đo 29/08 (M-series, clip 720p–1080p local): tuần tự 12
/// khung mất 750–1300 ms/clip — mỗi lượt là một spawn + seek + decode độc lập, chẳng lượt nào
/// phải đợi lượt nào. 6 tiến trình một đợt ăn gần trọn phần thắng (xuống ~200–400 ms) mà không
/// dựng 48 ffmpeg cùng lúc khi người dùng kéo `sample_frames` lên trần.
const SONG_SONG_RUT_KHUNG: usize = 6;

/// Rút `n` khung xám rải đều. Khung nào ra sai số byte thì BỎ QUA (không nổ cả lượt): những
/// giây cuối của một file có timestamp gãy hay trả về khung rỗng, và mất 1 trong 12 khung
/// không làm bản đồ cạnh xấu đi đáng kể — mất cả lượt dò thì có.
///
/// Các lượt chạy song song theo đợt `SONG_SONG_RUT_KHUNG`; thứ tự khung trong kết quả vẫn là
/// thứ tự thời gian (đợt thu về theo chỉ số), vì `ban_do_lech` trung bình theo thời gian và
/// một hoán vị khung tuy không đổi toán học nhưng đổi «khung nào bị bỏ» khi có lỗi lẻ.
pub fn rut_khung_xam(
    nguon: &Path,
    n: u32,
    w: u32,
    h: u32,
    thoi_luong_us: u64,
) -> Result<Vec<KhungXam>, String> {
    let can = (w as usize) * (h as usize);
    let mut ra = Vec::with_capacity(n as usize);
    let mut loi_dau: Option<String> = None;
    let chi_so: Vec<u32> = (0..n).collect();
    for dot in chi_so.chunks(SONG_SONG_RUT_KHUNG) {
        // std::thread::scope: các luồng mượn `nguon` an toàn và CHẮC CHẮN được join trước khi
        // ra khỏi vòng — không có luồng rút khung nào sống lâu hơn lượt dò của chính nó.
        let ket: Vec<Result<Vec<u8>, String>> = std::thread::scope(|s| {
            let tay: Vec<_> = dot
                .iter()
                .map(|&i| {
                    let t = moc_thoi_gian(i, n, thoi_luong_us);
                    s.spawn(move || chay_lay_byte(&doi_so_rut_khung(nguon, t, w, h), TRAN_MOT_KHUNG))
                })
                .collect();
            tay.into_iter()
                .map(|j| j.join().unwrap_or_else(|_| Err("frame thread panicked".into())))
                .collect()
        });
        for kq in ket {
            match kq {
                Ok(px) if px.len() == can => ra.push(KhungXam { w, h, px }),
                Ok(_) => {}
                Err(e) => {
                    if loi_dau.is_none() {
                        loi_dau = Some(e);
                    }
                }
            }
        }
    }
    if ra.len() < 3 {
        // Dưới 3 khung thì «bền theo thời gian» không còn nghĩa gì — thà nói thẳng.
        return Err(loi_dau.unwrap_or_else(|| {
            format!("Only {} usable frames could be sampled from this file.", ra.len())
        }));
    }
    Ok(ra)
}

/// |∇| xấp xỉ bằng tổng sai phân trung tâm hai trục, cho MỘT khung.
///
/// Không dùng Sobel: Sobel làm mượt theo trục vuông góc, tức nó nhoè đúng cái nét chữ mảnh 1 px
/// mà ta đang cần thấy. Sai phân trung tâm giữ nguyên độ sắc, và ta chỉ cần một con số so được
/// với nhau chứ không cần một gradient đúng chuẩn.
fn gradient(f: &KhungXam, ra: &mut [f32]) {
    let w = f.w as usize;
    let h = f.h as usize;
    ra.fill(0.0);
    for y in 1..h.saturating_sub(1) {
        let hang = y * w;
        for x in 1..w.saturating_sub(1) {
            let i = hang + x;
            let gx = (i32::from(f.px[i + 1]) - i32::from(f.px[i - 1])).unsigned_abs();
            let gy = (i32::from(f.px[i + w]) - i32::from(f.px[i - w])).unsigned_abs();
            ra[i] = (gx + gy) as f32;
        }
    }
}

/// BẢN ĐỒ CẠNH BỀN: cực tiểu theo thời gian của |∇|. Xem đầu file.
pub fn ban_do_canh_ben(khung: &[KhungXam]) -> Vec<f32> {
    let Some(dau) = khung.first() else { return Vec::new() };
    let n = (dau.w as usize) * (dau.h as usize);
    let mut cuc_tieu = vec![f32::INFINITY; n];
    let mut tam = vec![0.0f32; n];
    for f in khung {
        if (f.w, f.h) != (dau.w, dau.h) {
            continue;
        }
        gradient(f, &mut tam);
        for i in 0..n {
            if tam[i] < cuc_tieu[i] {
                cuc_tieu[i] = tam[i];
            }
        }
    }
    for v in cuc_tieu.iter_mut() {
        if !v.is_finite() {
            *v = 0.0;
        }
    }
    cuc_tieu
}

/// BẢN ĐỒ ĐỘ LỆCH: độ lệch tuyệt đối trung bình theo thời gian. Không dùng để TÌM vùng (xem
/// đầu file — nó quá yếu), mà để CHẤM ĐIỂM: nền quanh watermark phải động hơn bên trong.
pub fn ban_do_lech(khung: &[KhungXam]) -> Vec<f32> {
    let Some(dau) = khung.first() else { return Vec::new() };
    let n = (dau.w as usize) * (dau.h as usize);
    let hop_le: Vec<&KhungXam> = khung.iter().filter(|f| (f.w, f.h) == (dau.w, dau.h)).collect();
    if hop_le.is_empty() {
        return vec![0.0; n];
    }
    let so = hop_le.len() as f32;
    let mut tb = vec![0.0f32; n];
    for f in &hop_le {
        for (o, px) in tb.iter_mut().zip(f.px.iter()) {
            *o += f32::from(*px);
        }
    }
    for v in tb.iter_mut() {
        *v /= so;
    }
    let mut lech = vec![0.0f32; n];
    for f in &hop_le {
        for ((o, px), m) in lech.iter_mut().zip(f.px.iter()).zip(tb.iter()) {
            *o += (f32::from(*px) - *m).abs();
        }
    }
    for v in lech.iter_mut() {
        *v /= so;
    }
    lech
}

/// Phân vị `q` (0..1) của một bản đồ. Sắp một bản sao — n ≤ 960×540, sắp là micro-giây, và
/// một thuật chọn-thứ-k tại chỗ sẽ phá bản đồ mà người gọi còn dùng tiếp.
pub fn phan_vi(ban_do: &[f32], q: f32) -> f32 {
    if ban_do.is_empty() {
        return 0.0;
    }
    let mut v: Vec<f32> = ban_do.to_vec();
    v.sort_by(|a, b| a.partial_cmp(b).unwrap_or(std::cmp::Ordering::Equal));
    let i = ((v.len() - 1) as f32 * q.clamp(0.0, 1.0)).round() as usize;
    v[i.min(v.len() - 1)]
}

/// Hộp trên LƯỚI phân tích, kèm thống kê đủ để chấm điểm.
#[derive(Debug, Clone, Copy, PartialEq)]
struct HopLuoi {
    x0: i32,
    y0: i32,
    x1: i32, // mở (exclusive)
    y1: i32,
    so_hit: usize,
    tong_gmin: f32,
}

impl HopLuoi {
    fn w(&self) -> i32 {
        self.x1 - self.x0
    }
    fn h(&self) -> i32 {
        self.y1 - self.y0
    }
    fn dien_tich(&self) -> i64 {
        i64::from(self.w()) * i64::from(self.h())
    }
    /// Hai hộp có gần nhau tới mức coi là một watermark không (khoảng cách Chebyshev ≤ khe).
    fn gan(&self, k: &HopLuoi, khe: i32) -> bool {
        let dx = (k.x0 - self.x1).max(self.x0 - k.x1).max(0);
        let dy = (k.y0 - self.y1).max(self.y0 - k.y1).max(0);
        dx <= khe && dy <= khe
    }
    fn gop(&mut self, k: &HopLuoi) {
        self.x0 = self.x0.min(k.x0);
        self.y0 = self.y0.min(k.y0);
        self.x1 = self.x1.max(k.x1);
        self.y1 = self.y1.max(k.y1);
        self.so_hit += k.so_hit;
        self.tong_gmin += k.tong_gmin;
    }
}

/// Gom mảnh 8-liên-thông trên bản đồ hit. BFS bằng ngăn xếp tường minh, KHÔNG đệ quy: một mảng
/// hit rộng có thể sâu hàng chục nghìn bước và đệ quy ở đó là tràn ngăn xếp trong bản release.
fn gom_manh(hit: &[bool], gmin: &[f32], w: usize, h: usize) -> Vec<HopLuoi> {
    let mut da_tham = vec![false; hit.len()];
    let mut ra = Vec::new();
    let mut ngan = Vec::new();
    for y0 in 0..h {
        for x0 in 0..w {
            let goc = y0 * w + x0;
            if !hit[goc] || da_tham[goc] {
                continue;
            }
            da_tham[goc] = true;
            ngan.clear();
            ngan.push((x0 as i32, y0 as i32));
            let mut hop = HopLuoi {
                x0: x0 as i32,
                y0: y0 as i32,
                x1: x0 as i32 + 1,
                y1: y0 as i32 + 1,
                so_hit: 0,
                tong_gmin: 0.0,
            };
            while let Some((x, y)) = ngan.pop() {
                let i = (y as usize) * w + (x as usize);
                hop.so_hit += 1;
                hop.tong_gmin += gmin[i];
                hop.x0 = hop.x0.min(x);
                hop.y0 = hop.y0.min(y);
                hop.x1 = hop.x1.max(x + 1);
                hop.y1 = hop.y1.max(y + 1);
                for dy in -1..=1i32 {
                    for dx in -1..=1i32 {
                        if dx == 0 && dy == 0 {
                            continue;
                        }
                        let nx = x + dx;
                        let ny = y + dy;
                        if nx < 0 || ny < 0 || nx >= w as i32 || ny >= h as i32 {
                            continue;
                        }
                        let j = (ny as usize) * w + (nx as usize);
                        if hit[j] && !da_tham[j] {
                            da_tham[j] = true;
                            ngan.push((nx, ny));
                        }
                    }
                }
            }
            if hop.so_hit >= PX_MANH_TOI_THIEU {
                ra.push(hop);
            }
        }
    }
    ra
}

/// Gộp các mảnh nằm gần nhau thành một watermark. Lặp tới khi không gộp được nữa — một dòng chữ
/// nối theo chuỗi (A gần B, B gần C, A xa C) chỉ về đúng một hộp sau vòng thứ hai.
fn gop_gan(mut hop: Vec<HopLuoi>, khe: i32) -> Vec<HopLuoi> {
    loop {
        let mut da_gop = false;
        'ngoai: for i in 0..hop.len() {
            for j in (i + 1)..hop.len() {
                if hop[i].gan(&hop[j], khe) {
                    let k = hop[j];
                    hop[i].gop(&k);
                    hop.remove(j);
                    da_gop = true;
                    break 'ngoai;
                }
            }
        }
        if !da_gop {
            return hop;
        }
    }
}

/// Trung bình của một bản đồ trên một hình chữ nhật (kẹp vào lưới).
fn tb_trong(ban_do: &[f32], w: usize, h: usize, x0: i32, y0: i32, x1: i32, y1: i32) -> (f32, usize) {
    let x0 = x0.max(0) as usize;
    let y0 = y0.max(0) as usize;
    let x1 = (x1.max(0) as usize).min(w);
    let y1 = (y1.max(0) as usize).min(h);
    if x1 <= x0 || y1 <= y0 {
        return (0.0, 0);
    }
    let mut s = 0.0f32;
    let mut n = 0usize;
    for y in y0..y1 {
        for x in x0..x1 {
            s += ban_do[y * w + x];
            n += 1;
        }
    }
    (if n == 0 { 0.0 } else { s / n as f32 }, n)
}

/// Trung bình của bản đồ trên VÀNH quanh hộp (hình chữ nhật nở ra `r`, trừ phần trong hộp).
fn tb_vanh(ban_do: &[f32], w: usize, h: usize, hop: &HopLuoi, r: i32) -> f32 {
    let (tb_ngoai, n_ngoai) = tb_trong(ban_do, w, h, hop.x0 - r, hop.y0 - r, hop.x1 + r, hop.y1 + r);
    let (tb_trong_hop, n_trong) = tb_trong(ban_do, w, h, hop.x0, hop.y0, hop.x1, hop.y1);
    if n_ngoai <= n_trong {
        return 0.0;
    }
    let tong_ngoai = tb_ngoai * n_ngoai as f32;
    let tong_trong = tb_trong_hop * n_trong as f32;
    (tong_ngoai - tong_trong) / (n_ngoai - n_trong) as f32
}

/// CONFIDENCE SCORE 0..1.
///
/// Năm lưới, mỗi lưới hạ điểm đúng một kiểu dương-tính-giả đã nghĩ ra được:
///   `c_ben`  cạnh có BỀN mạnh không — hạt nhiễu nén vừa vượt ngưỡng cho điểm thấp.
///   `c_dong` chữ ký BÁN TRONG SUỐT — xem khối chú thích ngay tại phép tính.
///   `c_kho`  đúng cỡ một cái logo chưa (dùng chính trần/sàn diện tích của tham số).
///   `c_goc`  nằm ở GÓC (Gemini/Flow) > nằm ở dải biên > nằm giữa hình.
///   `c_dac`  mật độ hit trong hộp — hộp to mà chỉ vài hạt rải rác là hộp bịa.
fn cham_diem(
    hop: &HopLuoi,
    lech: &[f32],
    w: usize,
    h: usize,
    ts: &ThamSoDo,
) -> f32 {
    let c_ben = ((hop.tong_gmin / hop.so_hit.max(1) as f32) / 40.0).clamp(0.0, 1.0);

    let (lech_trong, _) = tb_trong(lech, w, h, hop.x0, hop.y0, hop.x1, hop.y1);
    let r = (hop.w().max(hop.h()) / 3).clamp(4, 24);
    let lech_vanh = tb_vanh(lech, w, h, hop, r);
    // CHỮ KÝ BÁN TRONG SUỐT — SỬA 29/08, và vì sao bản cũ SAI. Bản cũ chấm
    // `1 − trong/vành`: điểm TỐI ĐA khi bên trong đứng im hoàn toàn. Nhưng «bên trong đứng im
    // tuyệt đối giữa nền động» chính là chữ ký của một VẬT ĐẶC đứng yên (chai mascara che hẳn
    // nền) — đo 29/08 trên 4 video sản phẩm của Đại ca: chính các hộp-sản-phẩm được thưởng
    // điểm cao nhất, và đó là bệnh «3 hộp trên video 1 watermark». Watermark THẬT thì
    // bán trong suốt: hợp thành = α·logo + (1−α)·nền, nên biến thiên bên trong bằng
    // (1−α)·biến thiên nền — KHÁC KHÔNG và nhỏ hơn vành. Đo được: tỉ số trong/vành của
    // watermark thật ≈ 0,3–0,7 (fixture 0,44); vật đặc ≈ 0. Nên điểm đầy nằm ở dải giữa,
    // và tỉ số ≈ 0 bị PHẠT thay vì được thưởng.
    let c_dong = if lech_vanh <= 0.5 {
        0.0 // nền đứng yên — không có gì để so, và không được vờ là có
    } else {
        let ti_so = (lech_trong / lech_vanh).max(0.0);
        if ti_so < 0.05 {
            0.10 // vật ĐẶC che hẳn nền — gần chắc chắn không phải overlay
        } else if ti_so < 0.15 {
            0.10 + (ti_so - 0.05) / 0.10 * 0.90
        } else if ti_so <= 0.85 {
            1.0 // đúng dải (1−α) của một overlay thấy được
        } else {
            // trong ≈ vành: chẳng có màn phủ nào làm nhoà — có thể là gì cũng được
            (1.0 - (ti_so - 0.85) / 0.15 * 0.7).max(0.3)
        }
    };

    let tong = (w * h) as f32;
    let phan = hop.dien_tich() as f32 / tong;
    let san = ts.min_area_permille as f32 / 1000.0;
    let tran = ts.max_area_percent as f32 / 100.0;
    let c_kho = if phan < san || phan > tran {
        0.0
    } else {
        // Điểm đầy ở khoảng «cỡ logo thật» (0,2%–6%), vuốt xuống ở hai đầu.
        let lo = 0.002f32.max(san);
        let hi = 0.06f32.min(tran);
        if phan >= lo && phan <= hi {
            1.0
        } else if phan < lo {
            (phan / lo).clamp(0.0, 1.0)
        } else {
            (1.0 - (phan - hi) / (tran - hi).max(1e-6)).clamp(0.0, 1.0)
        }
    };

    let bang_w = (w as f32 * ts.border_band_percent as f32 / 100.0) as i32;
    let bang_h = (h as f32 * ts.border_band_percent as f32 / 100.0) as i32;
    let trai = hop.x1 <= bang_w;
    let phai = hop.x0 >= w as i32 - bang_w;
    let tren = hop.y1 <= bang_h;
    let duoi = hop.y0 >= h as i32 - bang_h;
    let c_goc = if (trai || phai) && (tren || duoi) {
        1.0
    } else if trai || phai || tren || duoi {
        0.7
    } else {
        0.15
    };

    let mat_do = hop.so_hit as f32 / hop.dien_tich().max(1) as f32;
    let c_dac = if mat_do < 0.02 {
        (mat_do / 0.02).clamp(0.0, 1.0)
    } else if mat_do > 0.9 {
        0.5
    } else {
        1.0
    };

    // Trọng số 29/08: c_dong lên 0,35 (chữ ký trong-suốt giờ PHÂN BIỆT được vật đặc, đáng tin
    // hơn), c_ben xuống 0,30. Với vật đặc đứng yên Ở GÓC: 0,30 + 0,35·0,10 + 0,15 + 0,10 +
    // 0,10 = 0,685 < ngưỡng tự bật 0,70 — nó rơi xuống «gợi ý thêm» thay vì tự bật thành hộp.
    let diem = (0.30 * c_ben + 0.35 * c_dong + 0.15 * c_kho + 0.10 * c_goc + 0.10 * c_dac)
        .clamp(0.0, 1.0);

    // TRẦN NGOÀI-GÓC (29/08, đo trên 6 video Gemini thật): nắp bạc bóng loáng, hộp phấn nhựa
    // trong, dây cáp studio — vật thể THẬT của cảnh vẫn ghép được đủ bộ «cạnh bền + biến thiên
    // lửng lơ» và leo lên 0,73–0,79. Không một lưới pixel rẻ nào tách nổi «nhựa bóng đứng yên»
    // khỏi «overlay bán trong suốt». Nhưng mọi watermark đáng TỰ BẬT (Gemini sparkle, Veo) đều
    // nép GỌN vào một góc khung — nên hộp không nép góc bị đóng trần DƯỚI ngưỡng tự bật: nó
    // vẫn hiện đủ trong «gợi ý thêm», chỉ không tự nhảy lên mặt người dùng như hộp chắc chắn.
    if !nep_goc(hop, w, h) {
        return diem.min(TRAN_KHONG_NEP_GOC);
    }
    diem
}

/// Trần điểm cho hộp KHÔNG nép góc — phải THẤP hơn ngưỡng tự bật mặc định (70) một khấc.
const TRAN_KHONG_NEP_GOC: f32 = 0.65;

/* ══════════════════════════════════════════════════════════════════════════════════════════
   BẰNG CHỨNG SPARKLE — vì sao chỉ hộp «có dáng sparkle» mới được TỰ BẬT (29/08, đợt 2)

   Đo TRỌN 78 video thật trong ~/Downloads (36 bản đã qua erasio + 42 bản gốc):

     · MỌI watermark thật đều là sparkle Gemini/Veo: hoặc khuôn astroid bắt được (0,88–0,97),
       hoặc thuật chung ra một hộp ĐÚNG CỠ SPARKLE ĐÚNG VỊ TRÍ chuẩn (lệch tâm ≤ 13 px nguồn
       trên video 4K — dưới 0,6% cạnh ngắn; cỡ 0,78–1,03 lần cỡ danh nghĩa) khi sao bị nén/mờ
       tới mức khuôn không khớp nữa (điểm 0,71–0,81).
     · MỌI hộp-ma trên video sạch (ống son đứng 60×152 @0,76 · toà nhà 152×120 @0,78–0,80)
       và hộp-dư trên video còn watermark (dĩa mochi góc trên 197×224 @0,93!) đều TRẬT vị trí
       chuẩn hoặc TRẬT cỡ — không ca nào lọt cả hai lưới.

   Vật đứng yên của cảnh có thể giả được «cạnh bền + biến thiên lửng lơ + nép góc» (0,93 đo
   được!), nhưng không giả được «đúng chỗ Google đóng dấu, đúng cỡ con dấu». Nên:

     · Khuôn astroid khớp → đó LÀ watermark, và Gemini chỉ đóng MỘT dấu — mọi ứng viên khác
       mất quyền tự bật (trần `TRAN_THIEU_SPARKLE`), rơi xuống rổ «gợi ý».
     · Khuôn không khớp → chỉ ứng viên ở đúng vị trí + đúng cỡ sparkle giữ nguyên điểm;
       phần còn lại đóng trần. Video sạch không có sparkle → 0 hộp tự bật, hết «detect dư».

   Cái giá nói thẳng: một watermark KHÔNG-sparkle (hộp chữ «Veo» kiểu cũ, logo hãng khác) giờ
   chỉ còn hiện trong «gợi ý» chứ không tự bật. Chấp nhận: trên 78 video thật không có lấy một
   ca như thế, còn hộp-ma tự bật trên video sạch là bệnh Đại ca đang báo.

   ── SỬA LỜI KHAI, 29/08 đợt 3 ──────────────────────────────────────────────────────────────
   Câu «MỌI watermark thật đều được một trong hai lưới bắt» ở trên là SAI, và cách nó sai đáng
   ghi lại: đợt 2 đọc kết quả của chính máy dò làm sự thật nền. Đợt 3 dựng nền độc lập — cắt
   vùng con dấu của cả 73 mp4 trong ~/Downloads, lấy TRUNG VỊ THEO THỜI GIAN rồi trừ nền mờ,
   và nhìn bằng mắt: 38 video còn dấu · 35 sạch. Đối chiếu với bảng dò của đợt 2:

     · 25/38 tự bật · 13 con dấu THẬT bị bỏ sót, phần lớn vì nền sáng (xem khối
       «CON DẤU TRÊN NỀN SÁNG»). Không phải ca hiếm — đó là cách Đại ca quay mỹ phẩm.
     · 0/35 video sạch tự bật. Lằn ranh đợt 2 dựng lên vẫn đứng nguyên, và đợt 3 giữ nguyên.

   Bài học: một lưới lọc không tự nghiệm thu được bằng đầu ra của chính nó. Sự thật nền phải
   đến từ chỗ khác — ở đây là con mắt trên ảnh trung vị. */

/// Trần điểm cho ứng viên KHÔNG có bằng chứng sparkle — cùng khấc với `TRAN_KHONG_NEP_GOC`:
/// vẫn thấy được trong «gợi ý», không tự bật.
const TRAN_THIEU_SPARKLE: f32 = 0.65;
/// Tâm hộp được lệch khỏi vị trí sparkle chuẩn tối đa bao nhiêu (× cạnh ngắn lưới). Rộng hơn
/// `SPARKLE_QUET` (0,035) một chút vì bbox thuật chung ôm lỏng hơn khuôn; đo thật: lệch lớn
/// nhất 0,006 (real) vs 0,056/0,078 (hộp-ma gần nhất) — 0,05 nằm giữa, cách cả hai một quãng.
const SPARKLE_VITRI_LECH: f32 = 0.05;
/// Cỡ hộp so với cạnh sparkle danh nghĩa: sàn/trần. Đo thật: real 0,78–1,03 · ma gần nhất
/// 0,81 nhưng trật vị trí, còn ma đúng-hướng-cỡ đều ≥ 2,4. [0,4 · 1,8] chừa dư cho sao mờ.
const SPARKLE_CO_SAN: f32 = 0.4;
const SPARKLE_CO_TRAN: f32 = 1.8;

/// Ứng viên của thuật chung có ĐÚNG DÁNG SPARKLE không: tâm nằm trong vòng `SPARKLE_VITRI_LECH`
/// quanh vị trí chuẩn, và CẢ HAI cạnh trong khoảng [`SPARKLE_CO_SAN`, `SPARKLE_CO_TRAN`] lần
/// cạnh danh nghĩa. Cả hai lưới đều phải qua — cf22c800 có hộp chỉ trật MỘT lưới ở mỗi hướng.
fn dang_sparkle(v: &Vung, w: usize, h: usize) -> bool {
    let m = w.min(h) as f32;
    if m < 32.0 {
        return false;
    }
    let cx0 = w as f32 - SPARKLE_TAM * m;
    let cy0 = h as f32 - SPARKLE_TAM * m;
    let cx = v.x as f32 + v.w as f32 / 2.0;
    let cy = v.y as f32 + v.h as f32 / 2.0;
    let canh = SPARKLE_CANH * m;
    (cx - cx0).abs() <= SPARKLE_VITRI_LECH * m
        && (cy - cy0).abs() <= SPARKLE_VITRI_LECH * m
        && v.w as f32 >= SPARKLE_CO_SAN * canh
        && v.w as f32 <= SPARKLE_CO_TRAN * canh
        && v.h as f32 >= SPARKLE_CO_SAN * canh
        && v.h as f32 <= SPARKLE_CO_TRAN * canh
}

/// Hộp có NÉP GỌN vào một trong bốn góc khung không: cạnh-phía-góc của hộp phải nằm trong
/// 20% cuối của trục ấy, ở CẢ hai trục. Chặt hơn hẳn `c_goc` (dùng dải `border_band_percent`
/// 35% mỗi cạnh — hai dải giao nhau phủ tới 1/8 khung mỗi góc, đủ rộng cho cả cái chai đứng lọt).
fn nep_goc(hop: &HopLuoi, w: usize, h: usize) -> bool {
    let bw = (w as f32 * 0.20) as i32;
    let bh = (h as f32 * 0.20) as i32;
    let trai = hop.x0 <= bw;
    let phai = hop.x1 >= w as i32 - bw;
    let tren = hop.y0 <= bh;
    let duoi = hop.y1 >= h as i32 - bh;
    (trai || phai) && (tren || duoi)
}

/// TÌM VÙNG trên lưới phân tích. Hàm THUẦN (không đụng đĩa, không spawn) — đây là chỗ toàn bộ
/// thuật toán sống, và là chỗ cargo test bắn vào bằng bản đồ dựng tay.
///
/// Trả về hộp trên lưới + điểm, đã sắp theo điểm giảm dần.
pub fn tim_vung_tren_luoi(
    gmin: &[f32],
    lech: &[f32],
    w: u32,
    h: u32,
    ts: &ThamSoDo,
) -> Vec<(Vung, f32)> {
    let (wu, hu) = (w as usize, h as usize);
    if gmin.len() != wu * hu || wu == 0 || hu == 0 {
        return Vec::new();
    }
    let nguong = phan_vi(gmin, ts.phan_vi_nguong()).max(SAN_CANH);
    let hit: Vec<bool> = gmin.iter().map(|g| *g >= nguong).collect();
    let manh = gom_manh(&hit, gmin, wu, hu);
    let hop = gop_gan(manh, KHE_GOP);

    let tong = (wu * hu) as f32;
    let san = ts.min_area_permille as f32 / 1000.0;
    let tran = ts.max_area_percent as f32 / 100.0;
    let bang_w = (wu as f32 * ts.border_band_percent as f32 / 100.0) as i32;
    let bang_h = (hu as f32 * ts.border_band_percent as f32 / 100.0) as i32;

    let mut ung_vien: Vec<(Vung, f32)> = hop
        .into_iter()
        .filter(|hp| {
            let phan = hp.dien_tich() as f32 / tong;
            if phan < san || phan > tran {
                return false;
            }
            // Tỉ lệ cạnh điên rồ (một vệt 1×200) không phải logo mà là một đường kẻ của cảnh.
            let (a, b) = (hp.w().max(hp.h()) as f32, hp.h().min(hp.w()).max(1) as f32);
            if a / b > 25.0 {
                return false;
            }
            // MUST touch the edge band — the main rule (corner/band watermarks come first).
            hp.x1 <= bang_w
                || hp.x0 >= wu as i32 - bang_w
                || hp.y1 <= bang_h
                || hp.y0 >= hu as i32 - bang_h
        })
        .map(|hp| {
            let diem = cham_diem(&hp, lech, wu, hu, ts);
            (
                Vung {
                    x: hp.x0.max(0) as u32,
                    y: hp.y0.max(0) as u32,
                    w: hp.w().max(1) as u32,
                    h: hp.h().max(1) as u32,
                },
                diem,
            )
        })
        .collect();

    // MỒI SPARKLE GEMINI đi SAU thuật chung và THẮNG nó: khuôn khớp là bằng chứng mạnh hơn
    // mọi lưới điểm. Ứng viên chung nào đè lên sparkle (thường là chính sparkle bị thuật chung
    // gom dính vào cạnh sản phẩm bên cạnh — đo 29/08 trên video product: hộp gộp 114×223 nuốt
    // cả sao lẫn chai) bị THAY bằng hộp sao đúng cỡ, không đứng cạnh nó thành hai hộp.
    let sao = tim_sparkle_gemini(gmin, w, h);

    // BẰNG CHỨNG SPARKLE quyết định quyền tự bật — xem khối chú thích tại `TRAN_THIEU_SPARKLE`.
    // Khuôn đã khớp → Gemini chỉ đóng MỘT dấu, mọi ứng viên chung mất quyền; khuôn không khớp
    // → chỉ ứng viên đúng-chỗ-đúng-cỡ (`dang_sparkle`) giữ điểm. Đóng trần chứ không xoá:
    // rổ «gợi ý» vẫn cần chúng khi người dùng tự mở.
    for uv in ung_vien.iter_mut() {
        if sao.is_some() || !dang_sparkle(&uv.0, wu, hu) {
            uv.1 = uv.1.min(TRAN_THIEU_SPARKLE);
        }
    }

    if let Some((sao, diem_sao)) = sao {
        ung_vien.retain(|(v, _)| !giao_dang_ke(v, &sao));
        ung_vien.push((sao, diem_sao));
    }

    ung_vien.sort_by(|a, b| b.1.partial_cmp(&a.1).unwrap_or(std::cmp::Ordering::Equal));
    ung_vien.truncate(ts.max_regions as usize);
    ung_vien
}

/// Hai vùng có GIAO đáng kể không (giao > 25% diện tích vùng nhỏ hơn) — đủ để nói «cùng một
/// watermark», chưa đủ để hai logo thật đứng cạnh nhau bị nuốt nhầm.
fn giao_dang_ke(a: &Vung, b: &Vung) -> bool {
    let x0 = a.x.max(b.x);
    let y0 = a.y.max(b.y);
    let x1 = (a.x + a.w).min(b.x + b.w);
    let y1 = (a.y + a.h).min(b.y + b.h);
    if x1 <= x0 || y1 <= y0 {
        return false;
    }
    let giao = u64::from(x1 - x0) * u64::from(y1 - y0);
    let nho = (u64::from(a.w) * u64::from(a.h)).min(u64::from(b.w) * u64::from(b.h));
    giao * 4 > nho
}

/// Đổi một hộp trên lưới sang khổ NGUỒN. Làm tròn RA NGOÀI cả bốn phía (floor cho gốc, ceil cho
/// mép): một watermark bị cắt cụt 2 px vì làm tròn vào trong là một viền sáng còn lại trên file
/// ra — thà nở thừa 2 px vào nền, `removelogo` nội suy chỗ ấy không ai thấy.
pub fn luoi_ve_nguon(v: Vung, luoi_w: u32, luoi_h: u32, src_w: u32, src_h: u32) -> Option<Vung> {
    if luoi_w == 0 || luoi_h == 0 || src_w == 0 || src_h == 0 {
        return None;
    }
    let sx = f64::from(src_w) / f64::from(luoi_w);
    let sy = f64::from(src_h) / f64::from(luoi_h);
    let x0 = (f64::from(v.x) * sx).floor().max(0.0) as u32;
    let y0 = (f64::from(v.y) * sy).floor().max(0.0) as u32;
    let x1 = ((f64::from(v.x + v.w) * sx).ceil() as u32).min(src_w);
    let y1 = ((f64::from(v.y + v.h) * sy).ceil() as u32).min(src_h);
    if x1 <= x0 || y1 <= y0 {
        return None;
    }
    Some(Vung { x: x0, y: y0, w: x1 - x0, h: y1 - y0 })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn khung_deu(w: u32, h: u32, v: u8) -> KhungXam {
        KhungXam { w, h, px: vec![v; (w * h) as usize] }
    }

    #[test]
    fn kho_luoi_giu_ti_le_va_chan() {
        assert_eq!(kho_luoi(1920, 1080, 320), Some((320, 180)));
        assert_eq!(kho_luoi(1280, 720, 320), Some((320, 180)));
        // Dọc 9:16.
        assert_eq!(kho_luoi(1080, 1920, 320), Some((320, 568)));
        // Nguồn NHỎ hơn lưới: không phóng to lên (phóng to không thêm thông tin, chỉ thêm mờ).
        assert_eq!(kho_luoi(160, 90, 320), Some((160, 90)));
        // Hai cạnh luôn chẵn.
        let (w, h) = kho_luoi(1001, 667, 320).expect("khổ lẻ vẫn ra lưới");
        assert_eq!((w % 2, h % 2), (0, 0));
        assert_eq!(kho_luoi(0, 100, 320), None);
    }

    #[test]
    fn moc_thoi_gian_nam_giua_khoang() {
        // 12 khung trên 3 s: khung đầu ở 0,125 s (KHÔNG phải 0), khung cuối ở 2,875 s
        // (KHÔNG phải 3,0 — chỗ ấy thường không có khung nào).
        assert!((moc_thoi_gian(0, 12, 3_000_000) - 0.125).abs() < 1e-9);
        assert!((moc_thoi_gian(11, 12, 3_000_000) - 2.875).abs() < 1e-9);
        assert_eq!(moc_thoi_gian(0, 0, 3_000_000), 0.0, "n=0 không được chia cho 0");
        // Rải ĐỀU: khoảng cách giữa hai mốc liền nhau bằng nhau.
        let d1 = moc_thoi_gian(5, 12, 3_000_000) - moc_thoi_gian(4, 12, 3_000_000);
        let d2 = moc_thoi_gian(9, 12, 3_000_000) - moc_thoi_gian(8, 12, 3_000_000);
        assert!((d1 - d2).abs() < 1e-9);
    }

    #[test]
    fn doi_so_rut_khung_dung_khuon() {
        let a = doi_so_rut_khung(Path::new("/a/b c.mp4"), 1.25, 320, 180);
        let s = a.join(" ");
        assert!(s.contains("-ss 1.250 -i /a/b c.mp4"), "-ss phải ĐỨNG TRƯỚC -i (seek nhanh): {s}");
        assert!(s.contains("scale=320:180:flags=bilinear,format=gray"));
        assert!(s.contains("-f rawvideo -pix_fmt gray -"), "phải đổ raw ra stdout: {s}");
        assert!(s.contains("-frames:v 1"));
        assert!(s.contains("-an"), "không giải mã tiếng cho một khung hình");
        // Đường dẫn đi NGUYÊN một phần tử — không tự nối chuỗi, không tự thoát dấu.
        assert!(a.contains(&"/a/b c.mp4".to_string()));
    }

    #[test]
    fn no_va_kep_khong_bao_gio_ra_ngoai_khung() {
        let v = Vung { x: 100, y: 100, w: 50, h: 20 };
        let n = v.no_va_kep(10, 1920, 1080).expect("nở được");
        assert_eq!(n, Vung { x: 90, y: 90, w: 70, h: 40 });
        // Sát mép: gốc bị kẹp về 0, bề rộng không tràn.
        let v = Vung { x: 3, y: 1070, w: 40, h: 10 };
        let n = v.no_va_kep(20, 1920, 1080).expect("nở được");
        assert_eq!(n.x, 0);
        assert!(n.y + n.h <= 1080, "tràn đáy: {n:?}");
        assert!(n.x + n.w <= 1920);
        // Khung bé hơn cả vùng tối thiểu.
        assert_eq!(Vung { x: 0, y: 0, w: 4, h: 4 }.no_va_kep(0, 1, 1), None);
    }

    #[test]
    fn luoi_ve_nguon_lam_tron_ra_ngoai() {
        // Lưới 320×180 → nguồn 1280×720: hệ số 4.
        let v = luoi_ve_nguon(Vung { x: 245, y: 155, w: 65, h: 15 }, 320, 180, 1280, 720)
            .expect("đổi được");
        assert_eq!(v, Vung { x: 980, y: 620, w: 260, h: 60 });
        // Hệ số lẻ: phải nở RA, không cắt vào.
        let v = luoi_ve_nguon(Vung { x: 10, y: 10, w: 3, h: 3 }, 320, 180, 1000, 563)
            .expect("đổi được");
        assert!(f64::from(v.x) <= 10.0 * 1000.0 / 320.0, "gốc phải floor: {v:?}");
        assert!(f64::from(v.x + v.w) >= 13.0 * 1000.0 / 320.0, "mép phải ceil: {v:?}");
        assert!(v.x + v.w <= 1000 && v.y + v.h <= 563, "không được vượt khổ nguồn");
    }

    #[test]
    fn ban_do_canh_ben_bat_canh_tinh_bo_canh_dong() {
        // Lưới 40×40. Khung nào cũng có một cạnh dọc ĐỨNG YÊN ở x=30 (watermark), cộng một
        // cạnh dọc DI CHUYỂN (nội dung cảnh).
        let (w, h) = (40u32, 40u32);
        let mut khung = Vec::new();
        for k in 0..8u32 {
            let mut f = khung_deu(w, h, 40);
            for y in 0..h {
                // cạnh TĨNH: cột 30 trở đi sáng hẳn
                for x in 30..w {
                    f.px[(y * w + x) as usize] = 200;
                }
                // cạnh ĐỘNG: một cột sáng chạy từ 5 sang 12
                let cx = 5 + k;
                f.px[(y * w + cx) as usize] = 220;
            }
            khung.push(f);
        }
        let g = ban_do_canh_ben(&khung);
        // Ở cột 30 (mép của khối tĩnh) phải có cạnh bền mạnh…
        let tai_tinh = g[(20 * w + 29) as usize].max(g[(20 * w + 30) as usize]);
        assert!(tai_tinh > 50.0, "cạnh tĩnh phải sống sót qua cực tiểu: {tai_tinh}");
        // …còn ở dải cột 5..13 (cạnh động) thì cực tiểu phải về gần 0.
        for x in 5..13u32 {
            let v = g[(20 * w + x) as usize];
            assert!(v < 10.0, "cạnh động ở x={x} không được thành cạnh bền: {v}");
        }
    }

    #[test]
    fn ban_do_lech_bat_dung_bien_thien() {
        let (w, h) = (8u32, 8u32);
        let mut a = khung_deu(w, h, 100);
        let mut b = khung_deu(w, h, 100);
        // pixel 0 nhấp nháy ±20, pixel 1 đứng yên
        a.px[0] = 80;
        b.px[0] = 120;
        let l = ban_do_lech(&[a, b]);
        assert!((l[0] - 20.0).abs() < 1e-3, "lệch phải là 20: {}", l[0]);
        assert!(l[1].abs() < 1e-6, "pixel đứng yên phải lệch 0");
    }

    #[test]
    fn phan_vi_dung_hai_dau() {
        let v: Vec<f32> = (0..=100).map(|i| i as f32).collect();
        assert_eq!(phan_vi(&v, 0.0), 0.0);
        assert_eq!(phan_vi(&v, 1.0), 100.0);
        assert_eq!(phan_vi(&v, 0.5), 50.0);
        assert_eq!(phan_vi(&[], 0.5), 0.0, "bản đồ rỗng không được panic");
        // q ngoài khoảng bị kẹp, không panic.
        assert_eq!(phan_vi(&v, 5.0), 100.0);
        assert_eq!(phan_vi(&v, -1.0), 0.0);
    }

    #[test]
    fn gop_gan_noi_cac_net_chu_thanh_mot_dong() {
        let m = |x0, x1| HopLuoi { x0, y0: 10, x1, y1: 20, so_hit: 20, tong_gmin: 1000.0 };
        // Ba nét chữ cách nhau 3 px — phải thành MỘT hộp.
        let ra = gop_gan(vec![m(10, 15), m(18, 23), m(26, 31)], KHE_GOP);
        assert_eq!(ra.len(), 1, "ba nét gần nhau phải gộp: {ra:?}");
        assert_eq!((ra[0].x0, ra[0].x1), (10, 31));
        assert_eq!(ra[0].so_hit, 60, "số hit phải cộng dồn");
        // Cách nhau 40 px — phải là HAI watermark rời (góc trái + góc phải).
        let ra = gop_gan(vec![m(10, 15), m(120, 130)], KHE_GOP);
        assert_eq!(ra.len(), 2);
    }

    #[test]
    fn gom_manh_bo_hat_nhieu_va_dung_8_lien_thong() {
        let (w, h) = (20usize, 20usize);
        let mut hit = vec![false; w * h];
        let gmin = vec![60.0f32; w * h];
        // Một khối 4×4 — trên ngưỡng PX_MANH_TOI_THIEU.
        for y in 5..9 {
            for x in 5..9 {
                hit[y * w + x] = true;
            }
        }
        // Một hạt đơn độc — phải bị bỏ.
        hit[18 * w + 18] = true;
        let ra = gom_manh(&hit, &gmin, w, h);
        assert_eq!(ra.len(), 1, "hạt 1 px phải bị loại: {ra:?}");
        assert_eq!((ra[0].x0, ra[0].y0, ra[0].x1, ra[0].y1), (5, 5, 9, 9));
        assert_eq!(ra[0].so_hit, 16);

        // 8-liên-thông: hai khối chạm nhau ở GÓC là MỘT mảnh.
        let mut hit = vec![false; w * h];
        for y in 2..5 {
            for x in 2..5 {
                hit[y * w + x] = true;
            }
        }
        for y in 5..8 {
            for x in 5..8 {
                hit[y * w + x] = true;
            }
        }
        let ra = gom_manh(&hit, &gmin, w, h);
        assert_eq!(ra.len(), 1, "chạm góc phải là một mảnh (8-liên-thông)");
    }

    /// Bản đồ DỰNG TAY: một hộp watermark ở góc dưới phải, nền còn lại nhiễu thấp. Thuật toán
    /// phải trả đúng một vùng, đúng chỗ.
    ///
    /// ĐỔI 29/08 đợt 2: hộp chữ nhật dẹt 65×15 KHÔNG có dáng sparkle (trật cỡ lẫn vị trí
    /// chuẩn) nên theo luật «bằng chứng sparkle» nó bị đóng trần `TRAN_THIEU_SPARKLE` — vẫn
    /// TÌM THẤY đúng bbox, nhưng đi rổ «gợi ý» thay vì tự bật. Ca TỰ BẬT của thuật chung giờ
    /// là hộp đúng-chỗ-đúng-cỡ sparkle — test `hop_dang_sparkle_giu_nguyen_diem` ngay dưới.
    #[test]
    fn tim_vung_tren_luoi_bat_dung_hop_goc_duoi_phai() {
        let (w, h) = (320u32, 180u32);
        let n = (w * h) as usize;
        let mut gmin = vec![1.0f32; n];
        let mut lech = vec![20.0f32; n]; // nền ĐỘNG
        // Viền hộp 245..310 × 155..170, cạnh bền rất mạnh; bên trong lệch THẤP (bán trong suốt).
        for y in 155..170u32 {
            for x in 245..310u32 {
                let i = (y * w + x) as usize;
                lech[i] = 6.0;
                let vien = y == 155 || y == 169 || x == 245 || x == 309;
                if vien {
                    gmin[i] = 90.0;
                }
            }
        }
        let ts = ThamSoDo::default();
        let ra = tim_vung_tren_luoi(&gmin, &lech, w, h, &ts);
        assert!(!ra.is_empty(), "phải tìm thấy hộp");
        let (v, diem) = ra[0];
        assert_eq!(v, Vung { x: 245, y: 155, w: 65, h: 15 }, "bbox phải bám đúng viền");
        assert!(
            diem <= TRAN_THIEU_SPARKLE + 1e-6,
            "hộp không dáng sparkle phải bị đóng trần (đi rổ gợi ý), được {diem}"
        );
        assert!(diem > 0.5, "trần không được nghiền nát điểm — gợi ý vẫn cần thứ tự: {diem}");
    }

    /// Hộp thuật chung ĐÚNG CHỖ + ĐÚNG CỠ sparkle (sao mờ tới mức khuôn astroid không khớp —
    /// đo 29/08 đợt 2: 6 video Gemini thật rơi ca này, điểm 0,71–0,81) phải GIỮ NGUYÊN điểm
    /// và tự bật được. Vị trí chuẩn trên lưới 320×180: tâm (289,9 · 149,9), cạnh 12,4.
    #[test]
    fn hop_dang_sparkle_giu_nguyen_diem() {
        let (w, h) = (320u32, 180u32);
        let n = (w * h) as usize;
        let mut gmin = vec![1.0f32; n];
        let mut lech = vec![20.0f32; n]; // nền ĐỘNG
        // Viền hộp 284..296 × 144..156 — 12×12, tâm (290, 150).
        for y in 144..156u32 {
            for x in 284..296u32 {
                let i = (y * w + x) as usize;
                lech[i] = 6.0;
                if y == 144 || y == 155 || x == 284 || x == 295 {
                    gmin[i] = 90.0;
                }
            }
        }
        let ra = tim_vung_tren_luoi(&gmin, &lech, w, h, &ThamSoDo::default());
        assert!(!ra.is_empty(), "phải tìm thấy hộp");
        let (v, diem) = ra[0];
        assert_eq!(v, Vung { x: 284, y: 144, w: 12, h: 12 }, "bbox phải bám đúng viền");
        assert!(diem > 0.70, "đúng dáng sparkle phải giữ điểm tự bật, được {diem}");

        // ĐỐI CHỨNG: cùng hộp ấy dời lên 30 px (trật vị trí chuẩn) — phải bị đóng trần.
        let mut gmin2 = vec![1.0f32; n];
        let mut lech2 = vec![20.0f32; n];
        for y in 114..126u32 {
            for x in 284..296u32 {
                let i = (y * w + x) as usize;
                lech2[i] = 6.0;
                if y == 114 || y == 125 || x == 284 || x == 295 {
                    gmin2[i] = 90.0;
                }
            }
        }
        let ra = tim_vung_tren_luoi(&gmin2, &lech2, w, h, &ThamSoDo::default());
        assert!(!ra.is_empty());
        assert!(
            ra[0].1 <= TRAN_THIEU_SPARKLE + 1e-6,
            "trật vị trí chuẩn thì mất quyền tự bật, được {}",
            ra[0].1
        );
    }

    /// VẬT MẢNH-CAO sát mép phải — ca `flow-8c426bed` (video ĐÃ sạch, ống son đứng 60×152 vẫn
    /// chấm 0,76 và TỰ BẬT thành hộp ma). Đúng cỡ dọc theo cảnh thật: trên lưới 320×180 hộp
    /// 15×38 @ (304, 114) — nép góc dưới phải, viền bền, trong tĩnh hơn vành. Phải TÌM THẤY
    /// (rổ gợi ý cần nó) nhưng KHÔNG được vượt ngưỡng tự bật.
    ///
    /// PHÁ THỬ CHO ĐỎ: bỏ khối «BẰNG CHỨNG SPARKLE» trong `tim_vung_tren_luoi` là hộp này
    /// chấm ≈ 0,76 — test đỏ ngay.
    #[test]
    fn vat_manh_cao_sat_mep_khong_duoc_tu_bat() {
        let (w, h) = (320u32, 180u32);
        let n = (w * h) as usize;
        let mut gmin = vec![1.0f32; n];
        let mut lech = vec![20.0f32; n]; // nền ĐỘNG
        // «Ống son đứng»: 304..319 × 114..152 (15×38, tỉ lệ h/w = 2,5 như ca thật), nép góc
        // dưới phải (x1=319 ≥ 320−64 · y1=152 ≥ 180−36), viền bền mạnh, TRONG lệch lửng lơ
        // (nửa trong suốt giả — phản quang nhựa bóng).
        for y in 114..152u32 {
            for x in 304..319u32 {
                let i = (y * w + x) as usize;
                lech[i] = 6.0;
                if y == 114 || y == 151 || x == 304 || x == 318 {
                    gmin[i] = 90.0;
                }
            }
        }
        let ra = tim_vung_tren_luoi(&gmin, &lech, w, h, &ThamSoDo::default());
        assert!(!ra.is_empty(), "vẫn phải TÌM THẤY nó (để đưa vào gợi ý)");
        assert!(
            ra[0].1 < 0.70,
            "vật mảnh-cao sát mép phải nằm DƯỚI ngưỡng tự bật, được {}",
            ra[0].1
        );
    }

    /// Cùng hộp nhưng NỀN ĐỨNG YÊN: vẫn tìm ra vùng, nhưng điểm phải TỤT — máy không có cách
    /// nào biết đó là logo hay là một vật trong cảnh. Đây là hợp đồng của cờ confidence.
    #[test]
    fn nen_dung_yen_thi_diem_tin_cay_phai_tut() {
        let (w, h) = (320u32, 180u32);
        let n = (w * h) as usize;
        let mut gmin = vec![1.0f32; n];
        let lech = vec![0.0f32; n]; // nền ĐỨNG YÊN hoàn toàn
        for y in 155..170u32 {
            for x in 245..310u32 {
                let i = (y * w + x) as usize;
                if y == 155 || y == 169 || x == 245 || x == 309 {
                    gmin[i] = 90.0;
                }
            }
        }
        let ra = tim_vung_tren_luoi(&gmin, &lech, w, h, &ThamSoDo::default());
        assert!(!ra.is_empty());
        assert!(ra[0].1 < 0.72, "nền tĩnh phải hạ tin cậy, được {}", ra[0].1);
    }

    /// A box in the MIDDLE of the frame must be rejected: Gemini/Flow watermarks sit on the edge.
    #[test]
    fn hop_giua_hinh_bi_loai() {
        let (w, h) = (320u32, 180u32);
        let n = (w * h) as usize;
        let mut gmin = vec![1.0f32; n];
        let lech = vec![20.0f32; n];
        for y in 80..100u32 {
            for x in 140..190u32 {
                if y == 80 || y == 99 || x == 140 || x == 189 {
                    gmin[(y * w + x) as usize] = 90.0;
                }
            }
        }
        let ra = tim_vung_tren_luoi(&gmin, &lech, w, h, &ThamSoDo::default());
        assert!(ra.is_empty(), "hộp chính giữa không phải watermark góc: {ra:?}");
    }

    /// Khung SẠCH (không watermark) phải trả về RỖNG — không được bịa ra một hộp để có cái trả.
    #[test]
    fn khung_sach_khong_bia_ra_vung() {
        let (w, h) = (320u32, 180u32);
        let n = (w * h) as usize;
        let gmin = vec![0.5f32; n];
        let lech = vec![25.0f32; n];
        let ra = tim_vung_tren_luoi(&gmin, &lech, w, h, &ThamSoDo::default());
        assert!(ra.is_empty(), "không có cạnh bền nào mà vẫn ra vùng: {ra:?}");
    }

    /// Cả một NỬA KHUNG tĩnh (fade, letterbox) không được thành «watermark» — trần diện tích.
    #[test]
    fn vung_qua_to_bi_tran_dien_tich_chan() {
        let (w, h) = (320u32, 180u32);
        let n = (w * h) as usize;
        let mut gmin = vec![1.0f32; n];
        let lech = vec![20.0f32; n];
        for y in 0..180u32 {
            for x in 0..160u32 {
                if x == 0 || x == 159 || y == 0 || y == 179 {
                    gmin[(y * w + x) as usize] = 90.0;
                }
            }
        }
        let ra = tim_vung_tren_luoi(&gmin, &lech, w, h, &ThamSoDo::default());
        assert!(ra.is_empty(), "nửa khung (50%) vượt trần 12%: {ra:?}");
    }

    /// VẬT ĐẶC ĐỨNG YÊN — bệnh «3 hộp trên video 1 watermark» (Đại ca, 29/08). Một hộp có cạnh
    /// bền mạnh, nằm DẢI BIÊN nhưng KHÔNG nép góc, bên trong đứng im tuyệt đối giữa nền động
    /// (chai mascara che hẳn nền) phải bị chấm DƯỚI ngưỡng tự bật 0,70.
    ///
    /// CHỨNG MINH ĐỎ ĐƯỢC: đảo `c_dong` về công thức cũ `1 − trong/vành` (thưởng «đứng im
    /// tuyệt đối») và bỏ trần `nep_goc` là hộp này chấm ≈ 0,97 — test đỏ ngay.
    #[test]
    fn vat_dac_dung_yen_khong_duoc_tu_bat() {
        let (w, h) = (320u32, 180u32);
        let n = (w * h) as usize;
        let mut gmin = vec![1.0f32; n];
        let mut lech = vec![20.0f32; n]; // nền ĐỘNG
        // «Chai sản phẩm»: hộp 40×60 ở dải biên TRÁI, lửng giữa trục dọc (không nép góc),
        // viền cạnh bền rất mạnh, BÊN TRONG đứng im tuyệt đối (vật đặc che nền).
        for y in 60..120u32 {
            for x in 20..60u32 {
                let i = (y * w + x) as usize;
                lech[i] = 0.2; // trong/vành ≈ 0,01 — chữ ký vật đặc
                if y == 60 || y == 119 || x == 20 || x == 59 {
                    gmin[i] = 90.0;
                }
            }
        }
        let ra = tim_vung_tren_luoi(&gmin, &lech, w, h, &ThamSoDo::default());
        assert!(!ra.is_empty(), "vẫn phải TÌM THẤY nó (để đưa vào gợi ý)");
        assert!(
            ra[0].1 < 0.70,
            "vật đặc đứng yên phải nằm DƯỚI ngưỡng tự bật, được {}",
            ra[0].1
        );
    }

    /// Vẽ VIỀN astroid (sparkle Gemini) lên một bản đồ, tâm (cx, cy), «bán kính» r.
    fn ve_vien_sao(ban_do: &mut [f32], w: u32, cx: i32, cy: i32, r: f32, gia_tri: f32) {
        let rr = (r * 1.3).ceil() as i32;
        for dy in -rr..=rr {
            for dx in -rr..=rr {
                let rho = ban_kinh_sao(r, dx as f32, dy as f32);
                if (0.85..=1.10).contains(&rho) {
                    let (x, y) = (cx + dx, cy + dy);
                    if x >= 0 && y >= 0 && (x as u32) < w {
                        let i = (y as u32 * w + x as u32) as usize;
                        if i < ban_do.len() {
                            ban_do[i] = gia_tri;
                        }
                    }
                }
            }
        }
    }

    /// MỒI SPARKLE: khuôn astroid ĐÚNG CHỖ (tâm cách mép phải/dưới 16,7% cạnh ngắn) phải bắt
    /// được với điểm ≥ 0,72; cùng khuôn ấy đặt GIỮA khung thì không — vị trí là một nửa của
    /// bằng chứng, không phải chi tiết.
    #[test]
    fn tim_sparkle_gemini_dung_cho_thi_bat_sai_cho_thi_khong() {
        let (w, h) = (320u32, 568u32); // lưới của video dọc 720×1280
        let n = (w * h) as usize;
        let m = 320.0f32;
        let (cx, cy) = ((320.0 - 0.167 * m) as i32, (568.0 - 0.167 * m) as i32);
        let r = 0.069 * m / 2.0;

        let mut gmin = vec![1.0f32; n];
        ve_vien_sao(&mut gmin, w, cx, cy, r, 80.0);
        let (vung, diem) = tim_sparkle_gemini(&gmin, w, h).expect("khuôn đúng chỗ phải bắt được");
        assert!(diem >= 0.72, "điểm khuôn phải vượt ngưỡng tự bật: {diem}");
        let tam_x = vung.x + vung.w / 2;
        let tam_y = vung.y + vung.h / 2;
        assert!(
            (i64::from(tam_x) - i64::from(cx as u32)).abs() <= 3
                && (i64::from(tam_y) - i64::from(cy as u32)).abs() <= 3,
            "hộp phải ôm đúng tâm sao: {vung:?} vs ({cx},{cy})"
        );

        // Cùng khuôn, đặt GIỮA khung — chỗ ấy không phải chỗ của Gemini.
        let mut giua = vec![1.0f32; n];
        ve_vien_sao(&mut giua, w, 160, 284, r, 80.0);
        assert!(tim_sparkle_gemini(&giua, w, h).is_none(), "sao giữa khung không được bắt");

        // Cảnh tĩnh toàn khung (cạnh bền dày đặc khắp nơi): viền không TÁCH BẠCH khỏi nền
        // thì không có sao nào cả.
        let det = vec![60.0f32; n];
        assert!(tim_sparkle_gemini(&det, w, h).is_none(), "nền đặc kín không được bịa ra sao");
        // Bản đồ rỗng/sai khổ không panic.
        assert!(tim_sparkle_gemini(&[], w, h).is_none());
    }

    /// CON DẤU TRÊN NỀN SÁNG (ca Đại ca 29/08 đợt 3): trắng nửa trong suốt trên nền gần trắng
    /// cho viền YẾU TUYỆT ĐỐI — dưới `SAN_CANH` — mà vẫn là cạnh mạnh nhất cả vùng. Bản trước
    /// đợt này bỏ qua nó ngay trong lượt quét, nên `Create_BBIA_beauty_video_202608261709.mp4`
    /// chỉ nằm ở rổ «gợi ý» (0,58) dù con dấu còn nguyên. Nay phải TỰ BẬT.
    #[test]
    fn sao_mo_tren_nen_sang_van_tu_bat() {
        let (w, h) = (320u32, 568u32);
        let n = (w * h) as usize;
        let m = 320.0f32;
        let (cx, cy) = ((320.0 - 0.167 * m) as i32, (568.0 - 0.167 * m) as i32);
        let r = 0.069 * m / 2.0;

        let mut gmin = vec![0.5f32; n];
        ve_vien_sao(&mut gmin, w, cx, cy, r, 8.0); // 8,0 — DƯỚI sàn `SAN_CANH` = 10,0
        let (vung, diem) =
            tim_sparkle_gemini(&gmin, w, h).expect("sao mờ đúng chỗ, đủ bốn cánh, phải bắt được");
        assert!(diem >= 0.70, "phải vượt ngưỡng tự bật mặc định, không rơi xuống gợi ý: {diem}");
        let (tx, ty) = (vung.x + vung.w / 2, vung.y + vung.h / 2);
        assert!(
            (i64::from(tx) - i64::from(cx)).abs() <= 3 && (i64::from(ty) - i64::from(cy)).abs() <= 3,
            "hộp phải ôm đúng tâm sao: {vung:?} vs ({cx},{cy})"
        );
    }

    /// LẰN RANH của cửa vừa mở: viền yếu mà chỉ sáng MỘT PHÍA là một cạnh của cảnh chạy ngang
    /// chỗ con dấu, không phải con dấu. Nửa vành phải cho q tổng 0,6–0,7 — thừa sức vượt
    /// `SPARKLE_Q_TOI_THIEU` — nhưng cánh TRÁI tối om. Không được tự bật, nếu không thì đợt này
    /// vừa cứu ca nền sáng vừa mời hộp-ma quay lại đúng cửa ấy.
    #[test]
    fn vien_yeu_sang_mot_phia_khong_duoc_bat() {
        let (w, h) = (320u32, 568u32);
        let n = (w * h) as usize;
        let m = 320.0f32;
        let (cx, cy) = ((320.0 - 0.167 * m) as i32, (568.0 - 0.167 * m) as i32);
        let r = 0.069 * m / 2.0;

        let mut nua = vec![0.0f32; n];
        ve_vien_sao(&mut nua, w, cx, cy, r, 18.0);
        // Xoá sạch nửa TRÁI của vành: còn lại đúng dáng «một cạnh cảnh quét qua».
        for y in (cy - 40).max(0)..(cy + 40) {
            for x in (cx - 40).max(0)..cx {
                nua[(y as u32 * w + x as u32) as usize] = 0.0;
            }
        }
        assert!(
            tim_sparkle_gemini(&nua, w, h).is_none(),
            "vành sáng một phía KHÔNG phải con dấu — bốn cánh là bằng chứng, không phải trang trí"
        );

        // Đối chứng: cùng vành ấy, VẼ ĐỦ bốn cánh ở cùng độ sáng → phải bắt được. Khác biệt
        // duy nhất giữa hai bản đồ là ba cánh kia, nên phép thử này đo ĐÚNG cái nó nói.
        let mut du = vec![0.0f32; n];
        ve_vien_sao(&mut du, w, cx, cy, r, 18.0);
        assert!(tim_sparkle_gemini(&du, w, h).is_some(), "đủ bốn cánh thì phải bắt được");
    }

    /// MỒI SPARKLE THẮNG THUẬT CHUNG: khi thuật chung gom sao dính vào cạnh sản phẩm bên cạnh
    /// thành một hộp to (đo 29/08: hộp gộp 114×223 nuốt cả sao lẫn chai), hộp gộp phải bị THAY
    /// bằng hộp sao đúng cỡ — một watermark, một hộp.
    #[test]
    fn sparkle_thay_hop_gop_de_len_no() {
        let (w, h) = (320u32, 568u32);
        let n = (w * h) as usize;
        let m = 320.0f32;
        let (cx, cy) = ((320.0 - 0.167 * m) as i32, (568.0 - 0.167 * m) as i32);
        let r = 0.069 * m / 2.0;
        let mut gmin = vec![1.0f32; n];
        let lech = vec![20.0f32; n];
        ve_vien_sao(&mut gmin, w, cx, cy, r, 90.0);
        // «Cạnh sản phẩm» dính sát sao: một vệt dọc mạnh chạy qua vùng, cách sao < KHE_GOP.
        for y in (cy - 40)..(cy + 40) {
            let x = cx - (r as i32) - 3;
            gmin[(y as u32 * w + x as u32) as usize] = 90.0;
        }
        let ra = tim_vung_tren_luoi(&gmin, &lech, w, h, &ThamSoDo::default());
        assert!(!ra.is_empty(), "phải ra ít nhất hộp sao");
        let (dau, diem) = ra[0];
        assert!(diem >= 0.72, "hộp đứng đầu phải là sao tin cậy cao: {diem}");
        assert!(
            dau.w <= (2.6 * r) as u32 + 2 && dau.h <= (2.6 * r) as u32 + 2,
            "hộp đứng đầu phải đúng cỡ sao, không phải hộp gộp: {dau:?}"
        );
        // Không hộp nào khác được đè lên sao — một watermark, một hộp.
        for (v, _) in &ra[1..] {
            assert!(!giao_dang_ke(v, &dau), "còn hộp đè lên sao: {v:?}");
        }
    }

    /// Bản đồ sai kích thước không được panic — lệnh IPC có thể gọi vào sau một lượt rút khung
    /// hụt, và một `index out of bounds` ở đây là app sập.
    #[test]
    fn ban_do_lech_kich_thuoc_khong_panic() {
        let ra = tim_vung_tren_luoi(&[1.0; 10], &[1.0; 10], 320, 180, &ThamSoDo::default());
        assert!(ra.is_empty());
        assert!(ban_do_canh_ben(&[]).is_empty());
        assert!(ban_do_lech(&[]).is_empty());
    }
}
