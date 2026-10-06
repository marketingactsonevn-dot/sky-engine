//! PHÓNG TO MỘT VIDEO ĐÃ CÓ — ruột thật của mode «Upscale» (28/08, mũi UPSCALE).
//!
//! ══════════════════════════════════════════════════════════════════════════════════════════
//! ĐÂY LÀ PHÓNG TO BẰNG THUẬT TOÁN ẢNH, KHÔNG PHẢI AI — và cả file này viết ra để nói đúng thế
//! ══════════════════════════════════════════════════════════════════════════════════════════
//! h3-metal (revision đã ghim) KHÔNG có một cờ super-resolution nào: `h3 --help` chỉ có
//! `--width/--height` (khổ XUẤT) và `--render-width/--render-height` («Lower internal model
//! width» — render nội bộ NHỎ hơn rồi xuất khổ lớn, tức nhanh hơn và NÉT KÉM HƠN). Cả hai đều
//! là tham số SINH MỘT VIDEO MỚI từ prompt; không cái nào nhận một video đã có làm đầu vào.
//! Bản AI là nhánh RIÊNG (`phongto_ai.rs`, Real-ESRGAN qua engine Python), chỉ chạy khi UI xin
//! đúng `engine: "ai"`; file này vẫn là đường Lanczos mặc định.
//!
//! Cái người dùng gọi là «phóng to» thì làm được THẬT ngay hôm nay, bằng ffmpeg đã đóng kèm:
//! `scale=…:flags=lanczos` + một nhát `unsharp` nhẹ. Nó KHÔNG dựng thêm chi tiết — nó nội suy
//! những gì đã có ra khổ lớn hơn. UI phải nói đúng câu đó (xem `UpscalePanel.tsx`), và file này
//! phải không bao giờ làm gì khiến câu đó thành sai.
//!
//! ══════════════════════════════════════════════════════════════════════════════════════════
//! VÌ SAO DÙNG LẠI `cut::spawn_and_track` CHỨ KHÔNG VIẾT VÒNG ĐỌC STDERR THỨ HAI
//! ══════════════════════════════════════════════════════════════════════════════════════════
//! Vòng đó là nơi cả một lứa bài học nằm: dòng `time=` phân cách bằng `\r` chứ không `\n`
//! (đọc theo dòng là tiến độ đứng im tới lúc xong) · `speed=` căn cột nên tách theo khoảng
//! trắng là ra chuỗi rỗng · exit 0 KHÔNG chứng minh có file (`-n` gặp file cũ vẫn thoát 0) ·
//! huỷ giữa chừng phải xoá file cụt, và phải xoá cả trên nhánh `reclaim` trượt
//! (`docs/BAY-FAST-CUT.md` §I-bis mục 10 — một file 206 MB không có `moov` đã từng nằm trong
//! thư mục giao hàng).
//! Chép lại vòng ấy là hẹn ngày chép thiếu đúng một nhánh. Ở đây chỉ dựng ĐỐI SỐ và giữ SỔ
//! JOB; phần chạy là của cut.rs.
//!
//! ══════════════════════════════════════════════════════════════════════════════════════════
//! SỔ MỘ — cùng phép với `cut::run_cut` và `download::run_download`
//! ══════════════════════════════════════════════════════════════════════════════════════════
//! Người dùng bấm Huỷ trong khe giữa «lệnh đã nhận» và «ffmpeg đã spawn xong»: lúc đó chưa có
//! `Child` nào để giết. Cờ `huy` trong CÙNG khoá với chỗ đăng ký child chặn đúng khe ấy —
//! register tra cờ trước khi cất child, thấy cờ thì giết ngay tại chỗ và trả `Cancelled`.

use std::path::{Path, PathBuf};
use std::process::Child;
use std::sync::{Arc, Mutex};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, State};

use super::types::LoiModel;
use crate::minimax::MiniMaxRuntime;

/// Kênh sự kiện của nhánh phóng to — namespace riêng, cùng lệ `minimax://model-download` và
/// `minimax://generate`. Gate `check:minimax:ipc` đối chiếu chuỗi này với `listen()` bên host.ts.
pub const KENH_PHONG_TO: &str = "minimax://upscale";

/* ══════════════════════════════════════════════════════════════════════════════════════════
   HAI TRẦN, VÀ CẢ HAI ĐỀU LÀ SỐ ĐO CHỨ KHÔNG PHẢI SỐ TRA BẢNG
   ══════════════════════════════════════════════════════════════════════════════════════════
   Bản đầu của file này ghi trần 7680×4320 «theo h264 Level 6.2». SAI, và sai theo kiểu tệ
   nhất: lượt 4× đầu tiên chạy thật (1344×768 → 5376×3072) chết giữa chừng với

       [vost#0:0/h264_videotoolbox] Terminating thread with return code -22 (Invalid argument)
       Nothing was written into output file, because at least one of its streams received no packets

   — ffmpeg thoát KHÔNG-ZERO sau khi đã tạo file, tức đúng cái ca file-cụt-mang-tên-đủ. Bảng
   Level của chuẩn H.264 không phải là trần của BỘ MÃ PHẦN CỨNG Apple. Đo tay 28/08 trên chính
   binary đóng kèm (M5 Max), mỗi ca một lượt encode thật:

       h264_videotoolbox   4096×4096 ✅ · 4096×2432 ✅ · 4224×2304 ❌ · 5120×2880 ❌
       hevc_videotoolbox   5376×3072 ✅ · 7680×4320 ✅ · 8192×8192 ✅

   Kết luận: h264 trần **4096 MỖI CẠNH** (không phải theo tổng pixel — 4096×4096 = 16,7 Mpx
   chạy được trong khi 4224×2304 = 9,7 Mpx thì không), hevc trần 8192 mỗi cạnh.

   Vì thế BỘ MÃ ĐƯỢC CHỌN THEO KHỔ chứ không cố định: h264 khi cả hai cạnh ≤ 4096 (định dạng
   mở được ở mọi nơi), hevc khi vượt. Nếu chỉ dùng h264 thì mức 4× gần như vô dụng — khổ native
   của H3 (1344×768) phóng 4× đã là 5376×3072, tức nút 4× sẽ tắt trên chính video app tự sinh. */

/// Trần mỗi cạnh của `h264_videotoolbox` — trên mức này phải sang hevc (số đo, xem trên).
pub const TRAN_MOI_CANH_H264: u32 = 4096;
/// Trần mỗi cạnh của cả đường ống (hevc). Vượt là TỪ CHỐI mức phóng đó kèm lý do — không âm
/// thầm hạ mức xuống, vì «bấm 4× ra 2×» là nói dối.
pub const TRAN_MOI_CANH: u32 = 8192;

/// Hai mức phóng V1. Sống ở Rust CHỨ KHÔNG chỉ ở TS: lệnh `minimax_upscale_start` nhận số từ
/// JS, và một lệnh nhận số từ JS phải tự soát chứ không tin nút bấm đã soát hộ.
pub const MUC_PHONG_HOP_LE: [u32; 2] = [2, 4];

/* ══════════════════════════════════════════════════════════════════════════════════════════
   KHÁM VIDEO NGUỒN — ffprobe, và vì sao UI CẦN nó trước khi cho bấm
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/// Ảnh chụp video nguồn. UI vẽ «1344×768 → 2688×1536» từ đây; trước khi có phép khám này thì
/// mọi con số khổ-ra trên màn hình đều là bịa (chú thích cũ của `UpscalePanel` nói đúng điều đó).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AnhChupNguon {
    pub width: u32,
    pub height: u32,
    /// Thời lượng theo micro-giây — cùng đơn vị với dòng `time=` của FFmpeg, nên phần trăm
    /// tiến độ là một phép chia thẳng, không có bước đổi đơn vị nào để làm sai.
    pub duration_us: u64,
    /// Codec của luồng tiếng đầu tiên; `None` = video câm. Quyết định `-c:a copy` hay mã lại.
    pub audio_codec: Option<String>,
}

/// Góc xoay HIỂN THỊ của một luồng hình, quy về 0/90/180/270: ma trận hiển thị
/// (`side_data_list[].rotation`, ffprobe ≥ 5) trước, thẻ cũ `tags.rotate` sau. Không có ⇒ 0.
pub fn goc_xoay(s: &serde_json::Value) -> i64 {
    let tu_ma_tran = s
        .get("side_data_list")
        .and_then(|v| v.as_array())
        .and_then(|ds| ds.iter().find_map(|d| d.get("rotation").and_then(|r| r.as_f64())));
    let tu_the = || s.get("tags")?.get("rotate")?.as_str()?.trim().parse::<f64>().ok();
    let goc = tu_ma_tran.or_else(tu_the).unwrap_or(0.0).round() as i64;
    goc.rem_euclid(360) / 90 * 90
}

/// JSON của `ffprobe -show_format -show_streams` → ảnh chụp. TÁCH KHỎI I/O có chủ đích: đây là
/// chỗ dễ sai nhất (ffprobe trả `duration` là CHUỖI, `width` là SỐ, và một mp4 chỉ-tiếng thì
/// không có stream video nào) nên nó phải chạy được dưới `cargo test` với JSON dán tay.
///
/// KHỔ LÀ KHỔ HIỂN THỊ (26/09, M2): clip điện thoại dọc thường LƯU 1920×1080 kèm ma trận xoay 90°.
/// ffmpeg tự xoay khung khi giải mã (mặc định của cả hai nhánh phóng), nên khổ ra phải tính từ khổ
/// ĐÃ XOAY — tính từ khổ lưu là `scale=3840:2160` đè lên khung 1080×1920 đã xoay: hình bị kéo méo
/// và file ra nằm ngang. UI cũng đọc khổ này để nói «sẽ ra bao nhiêu», nên nó phải là thứ mắt thấy.
pub fn doc_anh_chup(json: &str) -> Result<AnhChupNguon, String> {
    let goc: serde_json::Value =
        serde_json::from_str(json).map_err(|e| format!("ffprobe trả JSON không đọc được: {e}"))?;
    let streams = goc.get("streams").and_then(|v| v.as_array()).ok_or("ffprobe không trả danh sách stream")?;

    let mut width = 0u32;
    let mut height = 0u32;
    let mut audio_codec: Option<String> = None;
    for s in streams {
        match s.get("codec_type").and_then(|v| v.as_str()) {
            // Luồng hình ĐẦU TIÊN có khổ hợp lệ mới được lấy: mp4 hay đính một «video stream»
            // là ảnh bìa 300×300 (`attached_pic`), lấy nhầm nó là phóng to cái bìa.
            Some("video") if width == 0 => {
                if s.get("disposition").and_then(|d| d.get("attached_pic")).and_then(|v| v.as_i64()) == Some(1) {
                    continue;
                }
                width = s.get("width").and_then(|v| v.as_u64()).unwrap_or(0) as u32;
                height = s.get("height").and_then(|v| v.as_u64()).unwrap_or(0) as u32;
                if goc_xoay(s) % 180 == 90 {
                    std::mem::swap(&mut width, &mut height);
                }
            }
            Some("audio") if audio_codec.is_none() => {
                audio_codec = s.get("codec_name").and_then(|v| v.as_str()).map(str::to_string);
            }
            _ => {}
        }
    }
    if width == 0 || height == 0 {
        return Err("file này không có luồng hình nào đọc được".to_string());
    }

    // `format.duration` là CHUỖI giây ("6.208000"). Thiếu nó không phải lỗi chí mạng — thanh
    // tiến độ sẽ chạy không xác định — nên quy về 0 chứ không ném.
    let duration_us = goc
        .get("format")
        .and_then(|f| f.get("duration"))
        .and_then(|v| v.as_str())
        .and_then(|s| s.parse::<f64>().ok())
        .filter(|s| s.is_finite() && *s > 0.0)
        .map(|s| (s * 1_000_000.0) as u64)
        .unwrap_or(0);

    Ok(AnhChupNguon { width, height, duration_us, audio_codec })
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   KHỔ RA — kẹp trần, làm chẵn
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/// Khổ ra của một mức phóng, hoặc `None` khi mức đó KHÔNG dùng được cho video này.
///
/// `None` có đúng ba nguồn, và cả ba đều là «nói không» chứ không phải «sửa hộ»:
///   · khổ nguồn không đọc được (0);
///   · mức phóng ngoài `MUC_PHONG_HOP_LE`;
///   · vượt trần 8192 mỗi cạnh (xem chú thích trần ở trên).
///
/// LÀM CHẴN bằng cách hạ xuống: yuv420p lấy mẫu màu 2×2 nên một cạnh lẻ là lỗi «width not
/// divisible by 2» của encoder — và hạ một pixel thì mắt không thấy, còn một lượt render trượt
/// sau ba phút thì thấy rất rõ. Chỉ có tác dụng khi khổ nguồn lẻ (hiếm), vì chẵn × 2 vẫn chẵn.
pub fn kho_ra(width: u32, height: u32, muc: u32) -> Option<(u32, u32)> {
    if width == 0 || height == 0 || !MUC_PHONG_HOP_LE.contains(&muc) {
        return None;
    }
    let w = width.checked_mul(muc)? & !1;
    let h = height.checked_mul(muc)? & !1;
    if w == 0 || h == 0 || w > TRAN_MOI_CANH || h > TRAN_MOI_CANH {
        return None;
    }
    Some((w, h))
}

/// Bộ mã hình cho một khổ ra — TRẢ VỀ CẶP `(tên, tag)`; `tag` khác `None` là cờ `-tag:v` bắt
/// buộc kèm theo.
///
/// `hvc1` không phải trang trí: HEVC ghi vào mp4 với tag mặc định `hev1` thì QuickTime, Finder
/// và `<video>` của WKWebView đều KHÔNG mở — file đúng, mọi trình phát trên máy im lặng từ
/// chối. Một lượt render 8K ba phút ra một file không xem được là tệ hơn không render.
pub fn bo_ma_hinh(w: u32, h: u32) -> (&'static str, Option<&'static str>) {
    if w <= TRAN_MOI_CANH_H264 && h <= TRAN_MOI_CANH_H264 {
        ("h264_videotoolbox", None)
    } else {
        ("hevc_videotoolbox", Some("hvc1"))
    }
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   ĐỐI SỐ FFMPEG — hàm THUẦN, có test, vì đây là chỗ chất lượng ảnh được quyết
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/// Cách xử luồng tiếng của video nguồn.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum XuTieng {
    /// Nguồn câm — `-an`, không dựng một luồng tiếng rỗng cho có.
    Khong,
    /// Codec đã nằm gọn trong mp4 (aac/mp3/alac) — CHÉP NGUYÊN, không mã lại một lần nữa.
    Chep,
    /// Opus/Vorbis/PCM… — mp4 không chở được (hoặc chở rất tệ), phải mã sang aac.
    MaLai,
}

/// Codec tiếng nào chép thẳng vào mp4 được. Danh sách CÓ CHỦ ĐÍCH NGẮN: mp4 chở được nhiều thứ
/// hơn thế, nhưng mỗi tên thêm vào là một ca `-c:a copy` có thể nổ giữa lượt render — và một
/// lượt mã lại aac 192k là cái giá rẻ hơn nhiều so với ba phút render đổ đi.
pub fn xu_tieng(audio_codec: Option<&str>) -> XuTieng {
    match audio_codec {
        None => XuTieng::Khong,
        // Viết thẳng ba tên vào pattern chứ không `if matches!(…)`: clippy::redundant_guards
        // bắt đúng ca này, và `-D warnings` ở cổng phát hành coi nó là LỖI, không phải gợi ý.
        Some("aac" | "mp3" | "alac") => XuTieng::Chep,
        Some(_) => XuTieng::MaLai,
    }
}

/// Bộ đối số ffmpeg của MỘT lượt phóng to. Đường ra đứng CUỐI — `spawn_and_track` đọc phần tử
/// cuối làm đường output (nó cần biết để tạo thư mục cha và để so «file có đổi không»).
///
/// Vì sao từng cờ:
///   `-nostdin`            ffmpeg không được cướp stdin của app (nó tưởng đang ở terminal).
///   `-loglevel error -stats`  ĐÚNG bộ mà `buildCutArgs` đã chứng minh là có dòng `time=`.
///   `-n`                  KHÔNG BAO GIỜ đè: đường ra do Rust bốc, đã bảo đảm chưa tồn tại;
///                         nếu vẫn đụng thì đó là bất thường và phải nổ, không phải ghi đè.
///   (không `-noautorotate`)  ffmpeg tự xoay khung theo ma trận hiển thị rồi BỎ ma trận ở file ra —
///                         `w`×`h` là khổ HIỂN THỊ (`doc_anh_chup`), nên hình ra đứng đúng chiều,
///                         không méo, và không trình phát nào xoay nó thêm lần nữa.
///   `scale=…:flags=lanczos`   nội suy tốt nhất trong nhóm chạy được trên mọi bản ffmpeg tĩnh:
///                         bicubic mềm hơn, neighbor thì răng cưa. KHÔNG phải AI (xem đầu file).
///   `unsharp=5:5:0.35…`   lanczos để lại một lớp mờ rất mỏng; 0.35 là mức trả lại độ nét mà
///                         chưa sinh viền sáng. Mặc định của bộ lọc là 1.0 — mức đó ăn ảnh.
///   `-c:v …videotoolbox`  ffmpeg đóng kèm 28/08 KHÔNG có libx264 (đo `-encoders`; bản GPL v3
///                         từ 31/08 thì có); hai bộ VideoToolbox có mặt trên mọi máy chạy bản cài.
///                         Chọn bộ nào là việc của `bo_ma_hinh` — theo TRẦN ĐO ĐƯỢC, xem trên.
///   `-q:v 75`             VideoToolbox không có CRF; thang của nó 1–100 và CAO là tốt. 75 ứng
///                         với CRF≈18 theo đúng phép đổi của `ffmpegArgs.ts` (100 − crf×1.4).
///   `-pix_fmt yuv420p`    khổ 4K/8K mà ra yuv444 thì QuickTime/Preview không mở được.
///   `-movflags +faststart`  index lên đầu file — cùng quyết định đã đo của Fast Cut
///                         (`docs/BAY-FAST-CUT.md` §I-bis mục 13).
pub fn doi_so_phong_to(nguon: &Path, ra: &Path, w: u32, h: u32, tieng: XuTieng) -> Vec<String> {
    let (ma, tag) = bo_ma_hinh(w, h);
    let mut a: Vec<String> = vec![
        "-hide_banner".into(),
        "-nostdin".into(),
        "-loglevel".into(),
        "error".into(),
        "-stats".into(),
        "-n".into(),
        "-i".into(),
        nguon.to_string_lossy().into_owned(),
        "-vf".into(),
        format!("scale={w}:{h}:flags=lanczos,unsharp=5:5:0.35:5:5:0.0"),
        "-c:v".into(),
        ma.into(),
        "-q:v".into(),
        "75".into(),
        "-pix_fmt".into(),
        "yuv420p".into(),
    ];
    if let Some(tag) = tag {
        a.push("-tag:v".into());
        a.push(tag.into());
    }
    match tieng {
        XuTieng::Khong => a.push("-an".into()),
        XuTieng::Chep => {
            a.push("-c:a".into());
            a.push("copy".into());
        }
        XuTieng::MaLai => {
            a.push("-c:a".into());
            a.push("aac".into());
            a.push("-b:a".into());
            a.push("192k".into());
        }
    }
    a.push("-movflags".into());
    a.push("+faststart".into());
    a.push(ra.to_string_lossy().into_owned());
    a
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   SỔ JOB — MỘT lượt một lúc, cùng luật với generate
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/// Một lượt phóng to đang sống.
#[derive(Debug)]
pub struct ViecPhongTo {
    id: String,
    output_path: PathBuf,
    /// `None` = ffmpeg chưa kịp đăng ký (đang trong khe spawn). Xem «SỔ MỘ» ở đầu file.
    child: Option<Child>,
    /// Đã có lệnh huỷ chưa — cờ này là bia mộ cho cái khe nói trên.
    huy: bool,
}

/// KHOẢNH KHỞI ĐỘNG của một lượt phóng to — §N6 `docs/BAY-NATIVE.md` (30/08).
///
/// Sổ chính (`ViecPhongTo`) chỉ có mặt SAU khi `minimax_upscale_start` đã khám nguồn bằng
/// **ffprobe** (một tiến trình con thật; file 4K trên ổ ngoài là hàng trăm mili-giây) và thăm dò
/// quyền ghi thư mục xuất. Nút Cancel đã sống trên màn hình suốt khoảnh đó. Không có bia mộ ở
/// đây thì cú bấm ấy nhận `NO_ACTIVE_JOB`, frontend nuốt êm (đúng §N4 — với một cú huỷ MUỘN thì
/// nuốt êm là đúng), và lượt phóng to chạy trọn: **người dùng đã bấm huỷ mà ffmpeg vẫn nghiền.**
///
/// Cùng đúng bug mà nhánh generate mắc phải và được vá cùng ngày (`minimax.rs::JobSong.huy`).
#[derive(Default)]
pub struct KhoiDongPhongTo {
    /// Số đời của lượt đang khởi động — cú huỷ chỉ đánh dấu cho ĐỜI hiện tại, để một bia mộ
    /// của lượt đã bỏ không giết lượt sau.
    luot: u64,
    /// Có lượt nào đang trong khoảnh khởi động không (giữa lúc vào lệnh và lúc ghi sổ chính).
    dang: bool,
    /// Đã có cú Cancel cho đời `luot` chưa.
    huy: bool,
}

/// Managed state của nhánh phóng to. Nằm TRONG `MiniMaxRuntime` (một cửa trạng thái MiniMax)
/// nhưng là khoá RIÊNG với sổ generate: hai việc khác nhau, và gộp khoá là một cú huỷ phóng to
/// phải đợi một cú generate nhả khoá.
///
/// Trường `.1` là bia mộ của khoảnh KHỞI ĐỘNG (xem `KhoiDongPhongTo`). **THỨ TỰ KHOÁ BẮT BUỘC:
/// `.0` trước `.1`** — cả hai người dùng (`minimax_upscale_start` lúc ghi sổ, và
/// `minimax_upscale_cancel` lúc thấy sổ trống) đều khoá theo đúng thứ tự ấy, nên quyết định
/// «huỷ hay không» là NGUYÊN TỬ dưới khoá `.0` và không có khe µs nào giữa hai lượt khoá.
#[derive(Default)]
pub struct SoPhongTo(pub Arc<Mutex<Option<ViecPhongTo>>>, pub Arc<Mutex<KhoiDongPhongTo>>);

/// RAII: hạ cờ `dang` dù `minimax_upscale_start` thoát bằng đường nào. Bảy đường `return Err`
/// nằm giữa lúc dựng cờ và lúc ghi sổ — một đường quên hạ cờ là mọi cú Cancel sau đó trả `Ok`
/// suông trong khi không có gì để huỷ.
struct GacKhoiDong<'a>(&'a Mutex<KhoiDongPhongTo>, u64);
impl Drop for GacKhoiDong<'_> {
    fn drop(&mut self) {
        if let Ok(mut k) = self.0.lock() {
            if k.luot == self.1 {
                k.dang = false;
            }
        }
    }
}

impl SoPhongTo {
    /// Mở khoảnh khởi động, trả số đời. Gọi ngay sau các guard BUSY của `minimax_upscale_start`.
    fn mo_khoi_dong(&self) -> u64 {
        let mut k = self.1.lock().expect("sổ khởi động phóng to poisoned");
        k.luot += 1;
        k.dang = true;
        k.huy = false;
        k.luot
    }

    /// Đóng khoảnh khởi động của đời `luot` và trả lời: **có ai đã bấm huỷ trong khoảnh đó
    /// không.** Gọi ĐÚNG MỘT LẦN, trong lúc đang giữ khoá sổ chính (`.0`) — xem thứ tự khoá.
    fn chot_khoi_dong(&self, luot: u64) -> bool {
        let mut k = self.1.lock().expect("sổ khởi động phóng to poisoned");
        if k.luot != luot {
            return false; // đời khác đã mở — bia mộ (nếu có) không phải của mình
        }
        k.dang = false;
        std::mem::take(&mut k.huy)
    }

    /// Cắm bia mộ cho lượt đang khởi động. `false` = không có lượt nào ⇒ `NO_ACTIVE_JOB` thật.
    /// Gọi trong lúc đang giữ khoá sổ chính (`.0`) và đã thấy nó trống.
    fn cam_bia_mo_khoi_dong(&self) -> bool {
        let mut k = self.1.lock().expect("sổ khởi động phóng to poisoned");
        if !k.dang {
            return false;
        }
        k.huy = true;
        true
    }

    /// Đang phóng to không — busy guard thoát app hỏi câu này (cùng hàng với `is_generating`).
    pub fn dang_chay(&self) -> bool {
        self.0.lock().expect("sổ phóng to poisoned").is_some()
    }

    /// Đường này có phải file mà lượt phóng to ĐANG GHI VÀO không — lưới của
    /// `minimax_delete_output`. Xoá một file ffmpeg đang mở thì trên macOS nó ghi tiếp vào một
    /// inode không còn tên: lượt chạy vẫn báo thành công, Thư viện vẫn mọc một thẻ, và không ai
    /// mở được gì. Bấm Cancel mới là việc người dùng thật sự muốn làm ở khoảnh khắc đó.
    pub fn dang_ghi_vao(&self, duong: &Path) -> bool {
        self.0
            .lock()
            .expect("sổ phóng to poisoned")
            .as_ref()
            .is_some_and(|v| v.output_path == duong)
    }

    /// Thoát app: giết ffmpeg con + xoá file cụt. Không làm thì một ffmpeg mồ côi ghi tiếp một
    /// file 4K vào thư mục xuất sau khi cửa sổ đã đóng — đúng thứ `CREATE_NO_WINDOW` và
    /// `kill_all` của Fast Cut sinh ra để chặn.
    pub fn shutdown(&self) {
        let viec = self.0.lock().expect("sổ phóng to poisoned").take();
        if let Some(mut v) = viec {
            if let Some(mut child) = v.child.take() {
                // Cả NHÓM: nhánh AI là Python + hai ffmpeg cháu (`phongto_ai`). ffmpeg của nhánh
                // Lanczos không đứng đầu nhóm nào ⇒ `dung_nhom` chỉ còn là kill + wait như cũ.
                let _ = crate::lenh::dung_nhom(&mut child, std::time::Duration::ZERO);
            }
            let _ = std::fs::remove_file(&v.output_path);
            let _ = std::fs::remove_file(super::phongto_ai::duong_tam(&v.output_path));
        }
    }
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   SỰ KIỆN — khuôn tagged `{ type }`, cùng lệ BridgeEvent
   ══════════════════════════════════════════════════════════════════════════════════════════ */

#[derive(Debug, Clone, Serialize)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum SuKienPhongTo {
    /// `total_us = 0` nghĩa là KHÔNG đo được thời lượng nguồn — UI phải vẽ thanh không xác
    /// định chứ không chia cho 0 rồi khoe một phần trăm bịa (bài học của Fast Cut,
    /// `docs/BAY-FAST-CUT.md` §I-bis mục 11).
    #[serde(rename_all = "camelCase")]
    Progress { task_id: String, out_us: u64, total_us: u64, speed: Option<String> },
    #[serde(rename_all = "camelCase")]
    Done { task_id: String, output_path: String, width: u32, height: u32, bytes: u64 },
    #[serde(rename_all = "camelCase")]
    Cancelled { task_id: String },
    #[serde(rename_all = "camelCase")]
    Error { task_id: String, code: String, message: String },
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   BA LỆNH IPC
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/// Khám một video nguồn. UI gọi NGAY sau khi người dùng chọn file, trước khi bày mức phóng —
/// không có khổ thật thì không nói được «sẽ ra bao nhiêu» và không tắt được mức vượt trần.
#[tauri::command]
pub async fn minimax_upscale_probe(path: String) -> Result<AnhChupNguon, LoiModel> {
    let file = PathBuf::from(&path);
    if !file.is_absolute() {
        return Err(LoiModel::moi("BAD_PATH", format!("'{path}' không phải đường tuyệt đối")));
    }
    if !file.is_file() {
        return Err(LoiModel::moi("SOURCE_NOT_FOUND", format!("{path} không còn trên đĩa")));
    }
    let json = tauri::async_runtime::spawn_blocking(move || crate::cut::probe_source_blocking(path))
        .await
        .map_err(|e| LoiModel::moi("IO_ERROR", format!("không chạy được ffprobe: {e}")))?
        .map_err(|e| LoiModel::moi("PROBE_FAILED", e))?;
    doc_anh_chup(&json).map_err(|e| LoiModel::moi("PROBE_FAILED", e))
}

/// Yêu cầu phóng to từ frontend — serde camelCase khớp host.ts từng chữ.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AskPhongTo {
    pub source_path: String,
    /// 2 hoặc 4 — Rust soát lại chứ không tin nút bấm (xem `MUC_PHONG_HOP_LE`).
    pub factor: u32,
    /// Bộ phóng. VẮNG ⇒ `lanczos` (đường cũ, «không phải AI») — mọi lời gọi cũ giữ nguyên nghĩa.
    #[serde(default)]
    pub engine: BoPhong,
}

/// Bộ phóng của một lượt (HM-AI-30, 24/09). Chữ trên dây là `"lanczos"` | `"ai"` — khớp
/// `MiniMaxUpscaleEngine` ở `core/types.ts`.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum BoPhong {
    /// ffmpeg `scale=…:flags=lanczos` + `unsharp` — KHÔNG phải AI.
    #[default]
    Lanczos,
    /// Real-ESRGAN compact trên từng khung (`phongto_ai`).
    Ai,
}

/// Trả về NGAY khi job ĐÃ NHẬN — tiến độ về qua event, cùng hợp đồng với `minimax_generate`.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NhanPhongTo {
    pub task_id: String,
    pub output_path: PathBuf,
    pub width: u32,
    pub height: u32,
    pub source_width: u32,
    pub source_height: u32,
    pub duration_us: u64,
    pub has_audio: bool,
}

#[tauri::command]
pub fn minimax_upscale_start(
    app: AppHandle,
    runtime: State<'_, MiniMaxRuntime>,
    request: AskPhongTo,
) -> Result<NhanPhongTo, LoiModel> {
    // 1 · MỘT lượt một lúc, và KHÔNG chạy cạnh một lượt generate: H3 đang ăn hàng chục GB RAM
    // thì một lượt scale 8K bên cạnh là hai việc cùng thua.
    if runtime.upscale.dang_chay() {
        return Err(LoiModel::moi("BUSY", "đang có một lượt phóng to chạy — đợi xong hoặc bấm Cancel"));
    }
    if runtime.is_generating() {
        return Err(LoiModel::moi("BUSY", "đang có một lượt generate chạy — đợi xong rồi hãy phóng to"));
    }

    // §N6 — MỞ KHOẢNH KHỞI ĐỘNG. Từ đây tới lúc ghi sổ ở bước 5 còn ffprobe (một tiến trình con
    // thật) và một phép thăm dò quyền ghi; nút Cancel sống suốt khoảnh đó, và không có cái cờ
    // này thì cú bấm ấy trượt vào khoảng không. `GacKhoiDong` hạ cờ ở MỌI đường thoát.
    let luot_nay = runtime.upscale.mo_khoi_dong();
    let _gac = GacKhoiDong(&runtime.upscale.1, luot_nay);

    // 2 · Nguồn phải là một file thật, đường tuyệt đối. Lệnh này nhận path từ JS.
    let nguon = PathBuf::from(&request.source_path);
    if !nguon.is_absolute() {
        return Err(LoiModel::moi("BAD_PATH", format!("'{}' không phải đường tuyệt đối", request.source_path)));
    }
    if !nguon.is_file() {
        return Err(LoiModel::moi("SOURCE_NOT_FOUND", format!("{} không còn trên đĩa", nguon.display())));
    }

    // 3 · Khám nguồn (đồng bộ — ffprobe trên một file local là chuyện của mili-giây, và ta cần
    // khổ thật TRƯỚC khi bốc tên file ra).
    let json = crate::cut::probe_source_blocking(request.source_path.clone())
        .map_err(|e| LoiModel::moi("PROBE_FAILED", e))?;
    let nhin = doc_anh_chup(&json).map_err(|e| LoiModel::moi("PROBE_FAILED", e))?;
    let Some((w, h)) = kho_ra(nhin.width, nhin.height, request.factor) else {
        return Err(LoiModel::moi(
            "SCALE_OUT_OF_RANGE",
            format!(
                "{}×{} phóng {}× vượt trần {} px mỗi cạnh",
                nhin.width, nhin.height, request.factor, TRAN_MOI_CANH
            ),
        ));
    };

    // 4 · Thư mục xuất + đường ra chưa va chạm — CÙNG thư mục với video H3 sinh ra (lệnh của
    // Đại ca: «file ra vào cùng thư mục xuất»), tên mang hậu tố mức phóng để Finder phân biệt
    // được bản gốc với bản đã phóng mà không phải mở từng file.
    let thu_muc_ra = super::chuan_bi_thu_muc_xuat(&app)?;
    let giay = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    // Seed của tên file băm từ khổ ra + giây: không cần ngẫu nhiên thật, chỉ cần tản đều.
    let hat = (u64::from(w) << 32) ^ u64::from(h) ^ giay;
    let output_path = super::duong_xuat_khong_va_cham(&thu_muc_ra, hat, giay, Some(request.factor))?;

    // Id phải DUY NHẤT theo LƯỢT, không chỉ theo giây: hai lượt cùng giây cùng mức phóng (bấm
    // lại ngay sau một cú huỷ) mà mang cùng id thì một event về muộn của lượt trước sẽ được
    // lượt sau nhận là của mình. Bộ đếm của runtime là thứ duy nhất ở đây đơn điệu thật.
    let so_thu_tu = runtime.dem.fetch_add(1, std::sync::atomic::Ordering::SeqCst) + 1;
    let task_id = format!("u{so_thu_tu}-{giay}-{}", request.factor);
    let args = doi_so_phong_to(&nguon, &output_path, w, h, xu_tieng(nhin.audio_codec.as_deref()));

    // 4b · NHÁNH AI (HM-AI-30): mọi thiếu sót nói TRƯỚC khi nhận job — model, engine, nhịp khung.
    // Không bao giờ âm thầm rơi về Lanczos: «bấm AI ra nội suy» là đúng câu nói dối mà nhãn
    // «không phải AI» của đường cũ sinh ra để chặn.
    let ai = match request.engine {
        BoPhong::Lanczos => None,
        BoPhong::Ai => {
            let (model, co_model) = crate::esrgan::model_video(&app);
            if !co_model {
                return Err(LoiModel::moi(
                    "AI_MODEL_MISSING",
                    format!("chưa có {} trong kho Real-ESRGAN ({})", crate::esrgan::TEN_MODEL_VIDEO, model.display()),
                ));
            }
            let Some((python, engine)) = super::phongto_ai::tim_python(&app) else {
                return Err(LoiModel::moi("AI_ENGINE_MISSING", "không tìm thấy engine Python của bản cài"));
            };
            let Some(ffmpeg) = crate::cut::find_binary("ffmpeg") else {
                return Err(LoiModel::moi("AI_ENGINE_MISSING", "không tìm thấy ffmpeg"));
            };
            let Some(nhip) = super::phongto_ai::doc_nhip_hinh(&json) else {
                return Err(LoiModel::moi("PROBE_FAILED", "không đọc được nhịp khung của video nguồn"));
            };
            let ma_tran = super::phongto_ai::ma_tran_mau(&json);
            let tam = super::phongto_ai::duong_tam(&output_path);
            let giai = super::phongto_ai::doi_so_giai(&nguon, ma_tran);
            let (nhan, mo_ta) = super::phongto_ai::nhan_tang_cuong(&json);
            let ma = super::phongto_ai::doi_so_ma(&nguon, &tam, w, h, nhip, xu_tieng(nhin.audio_codec.as_deref()), ma_tran, (&nhan, mo_ta));
            Some(super::phongto_ai::ChayAi {
                spec: super::phongto_ai::dung_spec(&ffmpeg, &giai, &ma, nhin.width, nhin.height, request.factor, &model),
                python,
                engine,
                tam,
                ra: output_path.clone(),
                us_moi_khung: 1_000_000.0 * f64::from(nhip.1) / f64::from(nhip.0),
            })
        }
    };

    // 5 · Ghi sổ TRƯỚC khi spawn — cú huỷ về sớm phải tìm thấy một chỗ để cắm bia mộ.
    //
    // §N6 (30/08): bia mộ nay có HAI đời. Cú huỷ tới SAU dòng này gặp `ViecPhongTo.huy` như cũ;
    // cú huỷ tới TRƯỚC nó (trong lúc ffprobe chạy) đã cắm vào `KhoiDongPhongTo`, và nó được
    // rót thẳng vào `huy` ngay tại đây — dưới CÙNG khoá `.0`, nên không có khe nào giữa hai
    // lượt khoá. `spawn_and_track` tra `!v.huy` lúc đăng ký child: thấy bia mộ thì giết ffmpeg
    // ngay tại chỗ và trả «Cancelled», tức đường ra vẫn là đúng một đường đã có phép thử.
    {
        let mut so = runtime.upscale.0.lock().expect("sổ phóng to poisoned");
        let huy_som = runtime.upscale.chot_khoi_dong(luot_nay);
        *so = Some(ViecPhongTo {
            id: task_id.clone(),
            output_path: output_path.clone(),
            child: None,
            huy: huy_som,
        });
    }

    let so_tien_do = Arc::clone(&runtime.upscale.0);
    let so_dang_ky = Arc::clone(&runtime.upscale.0);
    let so_lay_lai = Arc::clone(&runtime.upscale.0);
    let so_chot = Arc::clone(&runtime.upscale.0);
    let id_tien_do = task_id.clone();
    let id_dang_ky = task_id.clone();
    let id_lay_lai = task_id.clone();
    let id_chot = task_id.clone();
    let tong_us = nhin.duration_us;
    let app_tien_do = app.clone();
    let app_chot = app.clone();
    let duong_chot = output_path.clone();

    // 6 · Chạy trên blocking pool, KHÔNG trên worker async: đọc stderr tới EOF rồi `wait()` là
    // hàng phút cho một clip 4K — đúng bài học `run_cut` (nút STOP tự nó cũng chết theo).
    tauri::async_runtime::spawn_blocking(move || {
        let tien_do = |out_us: u64, speed: Option<String>| {
                // Event của lượt ĐÃ BỊ THAY (không thể xảy ra với một-lượt-một-lúc, nhưng sổ
                // là nguồn sự thật chứ không phải biến bắt được) thì không phát.
                let con_song = so_tien_do
                    .lock()
                    .expect("sổ phóng to poisoned")
                    .as_ref()
                    .is_some_and(|v| v.id == id_tien_do);
                if !con_song {
                    return;
                }
                let _ = app_tien_do.emit(
                    KENH_PHONG_TO,
                    SuKienPhongTo::Progress {
                        task_id: id_tien_do.clone(),
                        out_us,
                        total_us: tong_us,
                        speed,
                    },
                );
            };
        let dang_ky = |child: Child| {
                // MỘT critical section: tra bia mộ và cất child không tách rời. Giết thì giết
                // NGOÀI khoá — kill+wait có thể lâu, giữ khoá là chặn cả huỷ lẫn reclaim.
                let doomed = {
                    let mut so = so_dang_ky.lock().map_err(|_| "internal lock error".to_string())?;
                    match so.as_mut() {
                        Some(v) if v.id == id_dang_ky && !v.huy => {
                            v.child = Some(child);
                            None
                        }
                        _ => Some(child),
                    }
                };
                if let Some(mut child) = doomed {
                    let _ = crate::lenh::dung_nhom(&mut child, std::time::Duration::ZERO);
                    return Err("Cancelled".to_string());
                }
                Ok(())
            };
        let lay_lai = || {
                let mut so = so_lay_lai.lock().map_err(|_| "internal lock error".to_string())?;
                match so.as_mut() {
                    Some(v) if v.id == id_lay_lai => {
                        v.child.take().ok_or_else(|| "Cancelled".to_string())
                    }
                    _ => Err("Cancelled".to_string()),
                }
            };
        // MỘT dòng rẽ nhánh — cùng ba closure, cùng sổ, cùng đường chốt bên dưới.
        let ket_qua = match &ai {
            None => crate::cut::spawn_and_track(&args, tien_do, dang_ky, lay_lai),
            Some(viec) => super::phongto_ai::chay(viec, tien_do, dang_ky, lay_lai),
        };

        // 7 · Chốt sổ MỘT LẦN, rồi mới phát event. Rút sổ trước khi phát để một handler bên UI
        // gọi ngược xuống Rust không gặp một job đã chết mà sổ vẫn còn.
        let la_luot_nay = {
            let mut so = so_chot.lock().expect("sổ phóng to poisoned");
            match so.as_ref() {
                Some(v) if v.id == id_chot => {
                    *so = None;
                    true
                }
                _ => false,
            }
        };
        if !la_luot_nay {
            return; // đã có ai đó chốt hộ (shutdown) — không phát event trùng
        }
        let ev = match ket_qua {
            Ok(bytes) => SuKienPhongTo::Done {
                task_id: id_chot,
                output_path: duong_chot.to_string_lossy().into_owned(),
                width: w,
                height: h,
                bytes,
            },
            // «Cancelled» là chữ mà cả hai nhánh huỷ của `spawn_and_track` trả về — nó KHÔNG
            // phải một lỗi, và UI vẽ nó khác hẳn (không có câu «đã xảy ra lỗi»).
            Err(ly_do) if ly_do == "Cancelled" => SuKienPhongTo::Cancelled { task_id: id_chot },
            Err(ly_do) => SuKienPhongTo::Error {
                task_id: id_chot,
                code: "UPSCALE_FAILED".to_string(),
                // Lời cuối của ffmpeg đi NGUYÊN VĂN lên UI (nó nằm trong tooltip, không phải
                // trong câu chính) — cùng luật «mã thô ở tooltip» của PreviewPanel.
                message: ly_do,
            },
        };
        let _ = app_chot.emit(KENH_PHONG_TO, ev);
    });

    Ok(NhanPhongTo {
        task_id,
        output_path,
        width: w,
        height: h,
        source_width: nhin.width,
        source_height: nhin.height,
        duration_us: nhin.duration_us,
        has_audio: nhin.audio_codec.is_some(),
    })
}

/// Huỷ lượt phóng to đang chạy. Giết ffmpeg; file cụt do `spawn_and_track` dọn (nhánh
/// `reclaim` trượt), event `cancelled` do chính luồng chạy phát khi nó thoát.
#[tauri::command]
pub fn minimax_upscale_cancel(runtime: State<'_, MiniMaxRuntime>) -> Result<(), LoiModel> {
    let child = {
        let mut so = runtime.upscale.0.lock().map_err(|_| LoiModel::moi("IO_ERROR", "sổ phóng to poisoned"))?;
        let Some(v) = so.as_mut() else {
            // §N6 — sổ trống KHÔNG có nghĩa là không có việc: lượt có thể còn trong khoảnh
            // khởi động (ffprobe + thăm dò quyền ghi). Cắm bia mộ ở đó, DƯỚI CÙNG khoá `.0`
            // đang giữ, để `minimax_upscale_start` không thể ghi sổ chen vào giữa.
            return if runtime.upscale.cam_bia_mo_khoi_dong() {
                Ok(())
            } else {
                Err(LoiModel::moi("NO_ACTIVE_JOB", "không có lượt phóng to nào đang chạy"))
            };
        };
        // Bia mộ đặt TRONG khoá — nếu ffmpeg chưa kịp đăng ký thì `register` sẽ đọc thấy.
        v.huy = true;
        v.child.take()
    };
    // Giết NGOÀI khoá: `wait()` có thể lâu, và luồng đọc stderr cần chính cái khoá này. Giết CẢ
    // NHÓM (nhánh AI: Python + hai ffmpeg cháu) và NGOÀI luồng chính — `dung_nhom` có vòng kiểm
    // «đã chết thật» (luật đầu `lenh.rs`). ffmpeg của nhánh Lanczos không đứng đầu nhóm ⇒ kill + wait.
    if let Some(mut child) = child {
        tauri::async_runtime::spawn_blocking(move || {
            let _ = crate::lenh::dung_nhom(&mut child, std::time::Duration::ZERO);
        });
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    /// §N6 (30/08) — BIA MỘ CỦA KHOẢNH KHỞI ĐỘNG.
    ///
    /// Tái hiện: `minimax_upscale_start` khám nguồn bằng **ffprobe** (tiến trình con thật) rồi
    /// mới ghi sổ ở bước 5. Nút Cancel sống từ mili-giây đầu, nên cú bấm rơi vào khoảnh ấy gặp
    /// một sổ TRỐNG — bản cũ trả `NO_ACTIVE_JOB`, `upscaleService.cancelUpscale` nuốt êm, và
    /// lượt phóng to chạy trọn. Ba nhánh anh em (generate sau bản vá cùng ngày, cut, download)
    /// đều có bia mộ cho đúng cái khe này.
    #[test]
    fn huy_trong_khoanh_khoi_dong_khong_truot_vao_khoang_khong() {
        let so = SoPhongTo::default();

        // (a) Chưa ai bấm Start: sổ trống + không có khoảnh khởi động ⇒ NO_ACTIVE_JOB thật.
        assert!(!so.cam_bia_mo_khoi_dong(), "không có lượt nào thì không được nhận cú huỷ");

        // (b) Đang khởi động (ffprobe chạy): cú huỷ phải CẮM ĐƯỢC bia mộ…
        let luot = so.mo_khoi_dong();
        assert!(so.cam_bia_mo_khoi_dong());
        // …và bia mộ ấy phải tới được `ViecPhongTo.huy` lúc bước 5 ghi sổ.
        assert!(so.chot_khoi_dong(luot), "bia mộ phải được rót vào sổ chính");

        // (c) Đọc là XOÁ: lượt SAU không được thừa hưởng cú huỷ của lượt trước.
        let luot2 = so.mo_khoi_dong();
        assert!(!so.chot_khoi_dong(luot2));

        // (d) Bia mộ của một ĐỜI CŨ không giết được đời mới (người dùng bấm Cancel rồi bấm
        //     Upscale lại ngay: `mo_khoi_dong` tăng đời và xoá cờ).
        let cu = so.mo_khoi_dong();
        assert!(so.cam_bia_mo_khoi_dong());
        let moi = so.mo_khoi_dong();
        assert!(!so.chot_khoi_dong(cu), "đời cũ không được trả lời thay đời mới");
        assert!(!so.chot_khoi_dong(moi), "đời mới chưa ai huỷ");

        // (e) Sau khi đã chốt, khoảnh khởi động đóng: cú huỷ tiếp theo lại là NO_ACTIVE_JOB —
        //     lúc ấy sổ CHÍNH mới là chỗ trả lời (đường `ViecPhongTo.huy` cũ).
        assert!(!so.cam_bia_mo_khoi_dong());
    }

    /// `GacKhoiDong` hạ cờ dù thoát bằng đường nào — bảy đường `return Err` nằm giữa lúc dựng
    /// cờ và lúc ghi sổ, và một cờ kẹt `true` là mọi cú Cancel sau đó trả `Ok` suông.
    #[test]
    fn gac_khoi_dong_ha_co_o_moi_duong_thoat() {
        let so = SoPhongTo::default();
        {
            let luot = so.mo_khoi_dong();
            let _gac = GacKhoiDong(&so.1, luot);
            // …thoát sớm (ffprobe hỏng, khổ vượt trần, thư mục xuất không ghi được).
        }
        assert!(!so.cam_bia_mo_khoi_dong(), "cờ khởi động phải đã hạ khi lệnh thoát sớm");
    }

    #[test]
    fn kho_ra_kep_tran_va_lam_chan() {
        // Khổ native của H3 16:9 — 2× vẫn dưới trần, 4× thì 5376×3072 cũng vẫn dưới trần.
        assert_eq!(kho_ra(1344, 768, 2), Some((2688, 1536)));
        assert_eq!(kho_ra(1344, 768, 4), Some((5376, 3072)));
        // 4K nguồn: 2× = 7680×4320 còn dưới trần 8192 (nhận), 4× vượt (từ chối, không hạ hộ).
        assert_eq!(kho_ra(3840, 2160, 2), Some((7680, 4320)));
        assert_eq!(kho_ra(3840, 2160, 4), None);
        // Dọc cũng phải bị trần chặn — 9:16 native của H3 phóng 4× là 3072×5376, vẫn lọt;
        // nhưng một nguồn 2160×3840 thì 4× = 8640×15360, vượt.
        assert_eq!(kho_ra(768, 1344, 4), Some((3072, 5376)));
        assert_eq!(kho_ra(2160, 3840, 4), None);
        // Cạnh lẻ bị HẠ xuống chẵn, không làm tròn lên (yuv420p đòi chẵn).
        assert_eq!(kho_ra(721, 481, 2), Some((1442, 962)));
        assert_eq!(kho_ra(361, 241, 2), Some((722, 482)));
        // Mức lạ và khổ 0 đều là None — lệnh nhận số từ JS không được tin số đó.
        assert_eq!(kho_ra(1344, 768, 3), None);
        assert_eq!(kho_ra(1344, 768, 0), None);
        assert_eq!(kho_ra(0, 768, 2), None);
        // Tràn u32 không được panic (release build không bắt tràn — đây là lý do checked_mul).
        assert_eq!(kho_ra(u32::MAX, 2, 4), None);
    }

    /**
     * CHẠY THẬT — bộ đối số sản xuất, đi qua ĐÚNG `cut::spawn_and_track` mà lệnh IPC dùng.
     *
     * Vì sao phép này phải là một `#[test]` của Rust chứ không chỉ là gate node
     * `check:minimax:upscale-that`: gate node chép lại bộ cờ bằng JavaScript, và một bản chép
     * là một bản sẽ lệch. Ở đây `doi_so_phong_to` được GỌI THẬT, rồi `probe_source_blocking` +
     * `doc_anh_chup` — cũng là hai hàm sản xuất — đọc lại file ra. Ba mắt xích của đường ống
     * nắm tay nhau trong một phép, không có chỗ nào cho một bản mirror trôi đi.
     *
     * KHÔNG kiểm ca HUỶ ở đây: nhánh dọn file cụt nằm trong `spawn_and_track` và đã có
     * `cut::tests::a_cancelled_cut_leaves_no_file_behind` canh — thêm một bản thứ hai của cùng
     * phép ấy chỉ tốn 3 giây mỗi lượt gate mà không bắt thêm được lỗi nào.
     *
     * Máy không có ffmpeg (CI front-end thuần) thì BỎ QUA CÓ NÓI RÕ — cùng lệ với
     * `check:cut:render-that`.
     */
    #[test]
    fn phong_to_chay_that_ra_dung_kho_va_giu_tieng() {
        let Some(ffmpeg) = crate::cut::find_binary("ffmpeg") else {
            eprintln!("bỏ qua phong_to_chay_that: máy này không có ffmpeg trên PATH lẫn sidecar");
            return;
        };
        let san = std::env::temp_dir().join(format!("sky phóng to {}", std::process::id()));
        let _ = std::fs::remove_dir_all(&san);
        std::fs::create_dir_all(&san).expect("tạo được sân test");

        // Clip nguồn 1 giây, khổ NATIVE 16:9 của H3, CÓ TIẾNG — dựng bằng chính ffmpeg.
        let nguon = san.join("nguồn có dấu.mp4");
        let ra_nguon = crate::lenh::lenh(&ffmpeg)
            .args([
                "-hide_banner", "-loglevel", "error", "-y",
                "-f", "lavfi", "-i", "testsrc2=size=1344x768:rate=24:duration=1",
                "-f", "lavfi", "-i", "sine=frequency=440:duration=1",
                "-c:v", "h264_videotoolbox", "-q:v", "75", "-pix_fmt", "yuv420p",
                "-c:a", "aac", "-b:a", "96k", "-shortest",
            ])
            .arg(&nguon)
            .stdin(std::process::Stdio::null())
            .stdout(std::process::Stdio::null())
            .stderr(std::process::Stdio::null())
            .status()
            .expect("chạy được ffmpeg");
        assert!(ra_nguon.success() && nguon.is_file(), "không dựng được clip nguồn");

        // Khám nguồn bằng ĐÚNG cặp hàm sản xuất.
        let json = crate::cut::probe_source_blocking(nguon.to_string_lossy().into_owned())
            .expect("ffprobe đọc được clip vừa dựng");
        let nhin = doc_anh_chup(&json).expect("JSON của ffprobe đọc được");
        assert_eq!((nhin.width, nhin.height), (1344, 768));
        assert_eq!(nhin.audio_codec.as_deref(), Some("aac"));
        assert!(nhin.duration_us > 0, "phải đo được thời lượng");

        let (w, h) = kho_ra(nhin.width, nhin.height, 2).expect("2× phải nằm dưới trần");
        let ra = san.join("ra_x2.mp4");
        let args = doi_so_phong_to(&nguon, &ra, w, h, xu_tieng(nhin.audio_codec.as_deref()));

        // ĐÚNG ba closure mà lệnh IPC truyền vào — chỉ khác chỗ cất `Child` (ở đây là một ô cục bộ).
        let o: Arc<Mutex<Option<Child>>> = Arc::new(Mutex::new(None));
        let o_dang_ky = Arc::clone(&o);
        let o_lay_lai = Arc::clone(&o);
        let mut nhip_tien_do = 0usize;
        let byte = crate::cut::spawn_and_track(
            &args,
            |out_us, _speed| {
                if out_us > 0 {
                    nhip_tien_do += 1;
                }
            },
            move |child| {
                *o_dang_ky.lock().expect("ô không poisoned") = Some(child);
                Ok(())
            },
            move || {
                o_lay_lai
                    .lock()
                    .expect("ô không poisoned")
                    .take()
                    .ok_or_else(|| "Cancelled".to_string())
            },
        )
        .expect("lượt phóng to phải chạy xong");

        assert!(byte > 10_000, "file ra quá nhỏ, nghi là vỏ rỗng: {byte} byte");
        assert!(nhip_tien_do > 0, "không nhận được dòng time= nào — thanh tiến độ sẽ đứng im cả lượt");

        // Đọc lại bản ra bằng cùng cặp hàm: khổ ĐÚNG bội số, thời lượng KHÔNG đổi, tiếng CÒN.
        let json_ra = crate::cut::probe_source_blocking(ra.to_string_lossy().into_owned())
            .expect("ffprobe đọc được bản ra");
        let ket = doc_anh_chup(&json_ra).expect("JSON bản ra đọc được");
        assert_eq!((ket.width, ket.height), (2688, 1536), "khổ ra phải đúng gấp đôi");
        assert!(ket.audio_codec.is_some(), "nguồn có tiếng thì bản ra phải có tiếng");
        let lech = ket.duration_us.abs_diff(nhin.duration_us);
        assert!(lech < 150_000, "phóng to không được đổi thời lượng (lệch {lech} µs)");

        let _ = std::fs::remove_dir_all(&san);
    }

    /// M2 (26/09) — NGUỒN XOAY + THẺ NGUỒN, chạy thật bằng ĐÚNG bộ đối số sản xuất.
    /// Nguồn: testsrc2 320×240 có tiếng + title/comment, rồi gắn ma trận xoay 90° (`-display_rotation`,
    /// chép luồng) ⇒ hiển thị 240×320. Hợp đồng file ra ×2: khổ HIỂN THỊ = 480×640, không còn ma trận
    /// (trình phát không xoay thêm), hình trùng khung nguồn đã xoay (PSNR sau khi thu về 240×320),
    /// thẻ + tiếng + thời lượng giữ. Đối chứng âm: bộ cờ trước 26/09 (khổ LƯU 640×480) phải bị phép
    /// hình học này bắt.
    #[test]
    fn phong_to_nguon_xoay_dung_chieu_va_giu_the() {
        let (Some(ff), Some(fp)) = (crate::cut::find_binary("ffmpeg"), crate::cut::find_binary("ffprobe")) else {
            eprintln!("bỏ qua phong_to_nguon_xoay: máy này không có ffmpeg/ffprobe");
            return;
        };
        let san = std::env::temp_dir().join(format!("sky-phongto-xoay-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&san);
        std::fs::create_dir_all(&san).unwrap();
        let chay = |args: Vec<String>| {
            let o = crate::lenh::lenh(&ff).args(&args).stdin(std::process::Stdio::null()).output().unwrap();
            assert!(o.status.success(), "ffmpeg hỏng: {}", String::from_utf8_lossy(&o.stderr));
            String::from_utf8_lossy(&o.stderr).into_owned()
        };
        let s = |x: &str| x.to_string();
        let goc = san.join("goc.mp4");
        let xoay = san.join("xoay.mp4");
        chay([
            "-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i", "testsrc2=size=320x240:rate=24:duration=1",
            "-f", "lavfi", "-i", "sine=frequency=440:duration=1", "-c:v", "h264_videotoolbox", "-q:v", "75",
            "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", "-metadata", "title=Nguồn thử", "-metadata", "comment=Quay ở Đà Lạt",
        ].map(s).into_iter().chain([goc.to_string_lossy().into_owned()]).collect());
        chay(["-hide_banner", "-loglevel", "error", "-y", "-display_rotation", "90", "-i"].map(s).into_iter()
            .chain([goc.to_string_lossy().into_owned(), s("-c"), s("copy"), xoay.to_string_lossy().into_owned()]).collect());

        let json = crate::cut::probe_source_blocking(xoay.to_string_lossy().into_owned()).unwrap();
        let nhin = doc_anh_chup(&json).unwrap();
        assert_eq!((nhin.width, nhin.height), (240, 320), "khổ nguồn phải là khổ HIỂN THỊ");

        // (khổ ra, còn ma trận xoay không, title, có tiếng, thời lượng µs, PSNR so khung nguồn đã xoay)
        let kham = |ra: &Path| {
            let j = crate::cut::probe_source_blocking(ra.to_string_lossy().into_owned()).unwrap();
            let a = doc_anh_chup(&j).unwrap();
            let g: serde_json::Value = serde_json::from_str(&j).unwrap();
            let v = g["streams"].as_array().unwrap().iter().find(|x| x["codec_type"] == "video").unwrap().clone();
            let loi = chay(["-hide_banner", "-nostdin", "-i"].map(s).into_iter()
                .chain([ra.to_string_lossy().into_owned(), s("-i"), xoay.to_string_lossy().into_owned(), s("-lavfi"),
                    s("[0:v]scale=240:320:flags=area[a];[1:v]scale=240:320:flags=area[b];[a][b]psnr"), s("-f"), s("null"), s("-")])
                .collect());
            let psnr: f64 = loi.rsplit("average:").next().and_then(|t| t.split_whitespace().next()).and_then(|t| t.parse().ok()).unwrap_or(0.0);
            (((a.width, a.height), goc_xoay(&v)), g["format"]["tags"]["title"].as_str().map(str::to_owned), a.audio_codec.is_some(), a.duration_us, psnr)
        };

        let (w, h) = kho_ra(nhin.width, nhin.height, 2).unwrap();
        let ra = san.join("ra_x2.mp4");
        chay(doi_so_phong_to(&xoay, &ra, w, h, xu_tieng(nhin.audio_codec.as_deref())));
        let (hinh, title, co_tieng, dai, psnr) = kham(&ra);
        eprintln!("[do] xoay ×2: hinh={hinh:?} psnr={psnr:.2} title={title:?} tieng={co_tieng} lech_us={}", dai.abs_diff(nhin.duration_us));
        assert_eq!(hinh, ((480, 640), 0), "khổ hiển thị ×2, không còn ma trận xoay");
        assert!(psnr >= 30.0, "hình ra phải trùng khung nguồn đã xoay (PSNR {psnr:.2})");
        assert_eq!(title.as_deref(), Some("Nguồn thử"), "thẻ nguồn phải đi theo");
        assert!(co_tieng && dai.abs_diff(nhin.duration_us) < 150_000);
        let _ = fp; // ffprobe do `probe_source_blocking` tự tìm — chỉ đòi có mặt

        // ĐỐI CHỨNG ÂM: bộ cờ cũ tính khổ từ khổ LƯU (640×480) ⇒ hình học trên phải đỏ.
        let cu = san.join("cu_x2.mp4");
        chay(doi_so_phong_to(&xoay, &cu, 640, 480, xu_tieng(nhin.audio_codec.as_deref())));
        let (hinh_cu, ..) = kham(&cu);
        assert_ne!(hinh_cu, ((480, 640), 0), "đối chứng âm phải bị bắt: {hinh_cu:?}");
        let _ = std::fs::remove_dir_all(&san);
    }

    #[test]
    fn goc_xoay_doc_ma_tran_va_the_cu() {
        let v = |x: &str| serde_json::from_str::<serde_json::Value>(x).unwrap();
        assert_eq!(goc_xoay(&v(r#"{"side_data_list":[{"side_data_type":"Display Matrix","rotation":90}]}"#)), 90);
        assert_eq!(goc_xoay(&v(r#"{"side_data_list":[{"rotation":-90}]}"#)), 270);
        assert_eq!(goc_xoay(&v(r#"{"side_data_list":[{"rotation":-180}]}"#)), 180);
        assert_eq!(goc_xoay(&v(r#"{"tags":{"rotate":"270"}}"#)), 270);
        assert_eq!(goc_xoay(&v(r#"{"width":1}"#)), 0);
        let xoay = r#"{"streams":[{"codec_type":"video","width":1920,"height":1080,
            "side_data_list":[{"side_data_type":"Display Matrix","rotation":-90}]}],"format":{"duration":"1.0"}}"#;
        let a = doc_anh_chup(xoay).unwrap();
        assert_eq!((a.width, a.height), (1080, 1920), "khổ hiển thị, không phải khổ lưu");
        let lat = r#"{"streams":[{"codec_type":"video","width":1920,"height":1080,"side_data_list":[{"rotation":180}]}]}"#;
        assert_eq!(doc_anh_chup(lat).map(|a| (a.width, a.height)), Ok((1920, 1080)));
    }

    #[test]
    fn doc_anh_chup_lay_dung_luong_hinh() {
        let json = r#"{
            "streams": [
              {"codec_type":"audio","codec_name":"aac"},
              {"codec_type":"video","codec_name":"h264","width":1344,"height":768}
            ],
            "format": {"duration":"6.208000"}
        }"#;
        let a = doc_anh_chup(json).expect("JSON hợp lệ");
        assert_eq!(a.width, 1344);
        assert_eq!(a.height, 768);
        assert_eq!(a.duration_us, 6_208_000);
        assert_eq!(a.audio_codec.as_deref(), Some("aac"));
    }

    #[test]
    fn doc_anh_chup_bo_qua_anh_bia() {
        // mp4 có ảnh bìa: stream video ĐẦU TIÊN là bìa 300×300. Lấy nhầm nó là phóng to cái bìa.
        let json = r#"{
            "streams": [
              {"codec_type":"video","codec_name":"mjpeg","width":300,"height":300,
               "disposition":{"attached_pic":1}},
              {"codec_type":"video","codec_name":"h264","width":1920,"height":1080}
            ],
            "format": {"duration":"12.5"}
        }"#;
        let a = doc_anh_chup(json).expect("JSON hợp lệ");
        assert_eq!((a.width, a.height), (1920, 1080));
    }

    #[test]
    fn doc_anh_chup_video_cam_va_khong_co_hinh() {
        let cam = r#"{"streams":[{"codec_type":"video","width":64,"height":64}],"format":{}}"#;
        let a = doc_anh_chup(cam).expect("JSON hợp lệ");
        assert_eq!(a.audio_codec, None);
        // Không đo được thời lượng → 0, và 0 là tín hiệu «thanh không xác định», không phải lỗi.
        assert_eq!(a.duration_us, 0);

        let chi_tieng = r#"{"streams":[{"codec_type":"audio","codec_name":"aac"}],"format":{}}"#;
        assert!(doc_anh_chup(chi_tieng).is_err());
        assert!(doc_anh_chup("khong phai json").is_err());
    }

    #[test]
    fn xu_tieng_chon_dung_nhanh() {
        assert_eq!(xu_tieng(None), XuTieng::Khong);
        assert_eq!(xu_tieng(Some("aac")), XuTieng::Chep);
        assert_eq!(xu_tieng(Some("mp3")), XuTieng::Chep);
        assert_eq!(xu_tieng(Some("opus")), XuTieng::MaLai);
        assert_eq!(xu_tieng(Some("pcm_s16le")), XuTieng::MaLai);
    }

    #[test]
    fn doi_so_dung_khuon() {
        let a = doi_so_phong_to(Path::new("/a/nguon.mp4"), Path::new("/b/ra.mp4"), 2688, 1536, XuTieng::Chep);
        // Đường ra ĐỨNG CUỐI — `spawn_and_track` đọc phần tử cuối làm output path.
        assert_eq!(a.last().map(String::as_str), Some("/b/ra.mp4"));
        // Bộ cờ tiến độ: thiếu `-stats` là thanh tiến độ đứng im cả lượt.
        assert!(a.iter().any(|x| x == "-stats"));
        // KHÔNG BAO GIỜ đè file có sẵn.
        assert!(a.iter().any(|x| x == "-n"));
        assert!(!a.iter().any(|x| x == "-y"));
        // Chuỗi lọc: lanczos rồi mới unsharp, và mức unsharp phải là mức NHẸ đã chọn.
        let vf = a.iter().position(|x| x == "-vf").map(|i| a[i + 1].clone()).expect("có -vf");
        assert_eq!(vf, "scale=2688:1536:flags=lanczos,unsharp=5:5:0.35:5:5:0.0");
        assert!(vf.find("lanczos").unwrap() < vf.find("unsharp").unwrap());
        // Bộ mã hình phải là VideoToolbox, không libx264 (bản ffmpeg đóng kèm LGPL cũ không có nó).
        assert!(a.windows(2).any(|w| w[0] == "-c:v" && w[1] == "h264_videotoolbox"));
        assert!(!a.iter().any(|x| x == "libx264"));
        // 2688×1536 nằm dưới trần h264 nên KHÔNG được kèm `-tag:v` (tag chỉ của hevc).
        assert!(!a.iter().any(|x| x == "-tag:v"));

        let cam = doi_so_phong_to(Path::new("/a.mp4"), Path::new("/b.mp4"), 64, 64, XuTieng::Khong);
        assert!(cam.iter().any(|x| x == "-an"));
        let ma_lai = doi_so_phong_to(Path::new("/a.mp4"), Path::new("/b.mp4"), 64, 64, XuTieng::MaLai);
        assert!(ma_lai.windows(2).any(|w| w[0] == "-c:a" && w[1] == "aac"));
    }

    /// Trần ĐO ĐƯỢC 28/08 (xem khối chú thích đầu file): h264 chết ở 4224×2304 với -22, nên
    /// mọi khổ vượt 4096 một cạnh phải sang hevc — VÀ phải mang `-tag:v hvc1`, nếu không thì
    /// file đúng mà QuickTime/WKWebView không mở.
    #[test]
    fn bo_ma_doi_theo_kho_va_hevc_luon_co_tag() {
        assert_eq!(bo_ma_hinh(2688, 1536), ("h264_videotoolbox", None));
        assert_eq!(bo_ma_hinh(4096, 4096), ("h264_videotoolbox", None));
        // Đúng ca đã chết thật: 1344×768 phóng 4×.
        assert_eq!(bo_ma_hinh(5376, 3072), ("hevc_videotoolbox", Some("hvc1")));
        // Chỉ một cạnh vượt cũng đủ (4224×2304 là ca đo được h264 từ chối).
        assert_eq!(bo_ma_hinh(4224, 2304), ("hevc_videotoolbox", Some("hvc1")));
        assert_eq!(bo_ma_hinh(3072, 5376), ("hevc_videotoolbox", Some("hvc1")));

        let lon = doi_so_phong_to(Path::new("/a.mp4"), Path::new("/b.mp4"), 5376, 3072, XuTieng::Chep);
        assert!(lon.windows(2).any(|w| w[0] == "-c:v" && w[1] == "hevc_videotoolbox"));
        assert!(lon.windows(2).any(|w| w[0] == "-tag:v" && w[1] == "hvc1"));
        // Đường ra vẫn phải đứng CUỐI sau khi chèn thêm cặp cờ tag.
        assert_eq!(lon.last().map(String::as_str), Some("/b.mp4"));
    }
}
