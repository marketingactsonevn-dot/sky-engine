//! WORKSPACE FAST CUT · WATERMARK REMOVAL — ENGINE LAYER.
//!
//! The rules live in `docs/WS-FAST-CUT-XUAT.md` §6.
//!
//! Việc của mũi này: video do CHÍNH người dùng sinh ra bằng Gemini / Google Flow có một
//! watermark NHÌN THẤY ở góc; đây là một cú chỉnh sửa video thường ngày — cùng loại việc với
//! xoá logo đài bằng After Effects — trên nội dung của chính họ.
//!
//! ══════════════════════════════════════════════════════════════════════════════════════════
//! RANH GIỚI, NÓI MỘT LẦN CHO RÕ
//! ══════════════════════════════════════════════════════════════════════════════════════════
//! «Invisible watermark / provenance signal removal» is explicitly OUT OF SCOPE. The code in this
//! folder does NOT touch any hidden provenance signal (SynthID and its kin): it only reads the
//! brightness of pixels in one rectangle on the edge band and has `removelogo` inpaint exactly that
//! rectangle. Everything outside the mask goes through the video encoder like a normal export.
//! Never add anything here beyond that boundary.
//!
//! ══════════════════════════════════════════════════════════════════════════════════════════
//! BA MẢNH, VÀ CHỖ TỪNG MẢNH SỐNG
//! ══════════════════════════════════════════════════════════════════════════════════════════
//!   `watermark/dovung.rs`  DÒ — rút khung xám qua ffmpeg, dựng bản đồ «cạnh bền», ra bbox +
//!                          điểm tin cậy. Vì sao là «cạnh bền» chứ không phải «vùng ít biến
//!                          thiên»: đọc đầu file ấy, có số đo.
//!   `watermark/doiso.rs`   XOÁ — mặt nạ PGM + bộ đối số ffmpeg. Vì sao `removelogo` chứ không
//!                          `delogo` (delogo là GPL, KHÔNG có trong bản ffmpeg app đóng gói):
//!                          đọc đầu file ấy, cũng có số đo.
//!   `watermark/thamso.rs`  THAM SỐ nâng cao — hợp đồng với Config Hub của Fast Cut
//!                          (`method: fast|quality` — hai nấc chất lượng xoá).
//!   `watermark/lama.rs`    ĐƯỜNG «ĐẸP» — LaMa inpaint qua engine Python (mặc định). Vì sao
//!                          và vì sao không mồ côi tiến trình: đọc đầu file ấy.
//!   file này               HÀNG ĐỢI LÔ + các lệnh IPC `watermark_*` (danh sách khai trong
//!                          `generate_handler!` của `lib.rs` là sự thật).
//!
//! ══════════════════════════════════════════════════════════════════════════════════════════
//! SỔ HÀNG ĐỢI LÀ SINGLETON TOÀN TIẾN TRÌNH (nợ còn mở, không đổi hành vi)
//! ══════════════════════════════════════════════════════════════════════════════════════════
//! Sổ hàng đợi (`so()` bên dưới) là một `OnceLock` toàn tiến trình chứ không phải managed state
//! của Tauri như `cut::Running` / `download::Running`, nên `lib.rs` gọi `watermark::is_busy()`
//! (trong `dang_ban()`) và `watermark::kill_all()` (ở `RunEvent::Exit`) dạng hàm tự do thay vì
//! `app.try_state::<…>()`. Cách trả: thêm `.manage(watermark::HangCho::default())` rồi đổi
//! `so()` thành `State<'_, HangCho>` — hình dạng sổ đã giống hệt hai sổ kia nên chỗ sửa chỉ là
//! chữ ký hàm. Khác một dòng về hình thức, không khác gì về hành vi.
//!
//! ⚠ THÊM MỘT SỔ BẬN Ở ĐÂY THÌ SỬA CẢ HAI CHỖ TRONG `lib.rs` CÙNG LƯỢT: `dang_ban()` và câu chữ
//! của `confirm_quit_if_busy` — một sổ bận câm là một file mp4 cụt.

pub mod doiso;
pub mod dovung;
pub mod lama;
pub mod thamso;

use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::process::Child;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex, OnceLock};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter};

use doiso::BoMa;
use dovung::{Vung, VungCoLyLich};
use thamso::{PhuongPhapXoa, ThamSoDo, ThamSoXoa};

/// Kênh sự kiện của mũi này. Cùng lệ đặt tên với `minimax://upscale`, `minimax://generate`.
pub const KENH: &str = "watermark://queue";

/// Bản đồ engine cho Config Hub. Đây là trạng thái đọc từ máy ở thời điểm mở Hub,
/// không phải lời hứa tĩnh trong frontend.
#[derive(Debug, Clone, Serialize)]
pub struct NangLucWatermark {
    pub co_ffmpeg: bool,
    pub duong_ffmpeg: String,
    pub co_lama: bool,
}

#[tauri::command]
pub fn watermark_capabilities(app: AppHandle) -> NangLucWatermark {
    let ffmpeg = crate::cut::find_binary("ffmpeg");
    NangLucWatermark {
        co_ffmpeg: ffmpeg.is_some(),
        duong_ffmpeg: ffmpeg
            .map(|p| p.to_string_lossy().into_owned())
            .unwrap_or_default(),
        co_lama: lama::tim_duong_dep(&app).is_some(),
    }
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   KHÁM NGUỒN — ffprobe một lần, dùng cho cả dò lẫn xoá
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/// Những gì lượt dò và lượt xoá cần biết về một file nguồn.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AnhChup {
    pub width: u32,
    pub height: u32,
    pub duration_us: u64,
    pub audio_codec: Option<String>,
}

/// Đọc ảnh chụp từ JSON của ffprobe.
///
/// BỎ QUA ảnh bìa (`disposition.attached_pic`): một mp4 có bìa 300×300 đứng TRƯỚC luồng hình
/// thật, và lấy nhầm nó là dựng mặt nạ 300×300 cho một video 1080p — `removelogo` từ chối vì
/// mặt nạ sai khổ, và câu lỗi sẽ nói về mặt nạ chứ không nói về cái bìa. (Cùng bẫy đã bắt được
/// ở `minimax::phongto::doc_anh_chup`.)
pub fn doc_anh_chup(json: &str) -> Result<AnhChup, String> {
    let v: serde_json::Value =
        serde_json::from_str(json).map_err(|e| format!("ffprobe returned unreadable JSON: {e}"))?;
    let streams = v.get("streams").and_then(|s| s.as_array()).cloned().unwrap_or_default();

    let hinh = streams
        .iter()
        .filter(|s| s.get("codec_type").and_then(|c| c.as_str()) == Some("video"))
        .find(|s| {
            s.get("disposition")
                .and_then(|d| d.get("attached_pic"))
                .and_then(serde_json::Value::as_i64)
                .unwrap_or(0)
                == 0
        })
        .ok_or_else(|| "This file has no video stream.".to_string())?;

    let width = hinh.get("width").and_then(serde_json::Value::as_u64).unwrap_or(0) as u32;
    let height = hinh.get("height").and_then(serde_json::Value::as_u64).unwrap_or(0) as u32;
    if width == 0 || height == 0 {
        return Err("The video stream reports no picture size.".to_string());
    }

    // Thời lượng 0 KHÔNG phải lỗi — nó là tín hiệu «thanh tiến độ không xác định» (bài học
    // của Fast Cut, `docs/BAY-FAST-CUT.md` §I-bis mục 11: chia cho 0 rồi khoe một phần trăm
    // bịa là tệ hơn một thanh chạy vô định). Nhưng lượt DÒ thì cần nó để rải mốc, nên
    // `dò_mot_clip` tự rơi về một mặc định.
    let duration_us = v
        .get("format")
        .and_then(|f| f.get("duration"))
        .and_then(serde_json::Value::as_str)
        .and_then(|s| s.parse::<f64>().ok())
        .map(|s| (s * 1_000_000.0) as u64)
        .unwrap_or(0);

    let audio_codec = streams
        .iter()
        .find(|s| s.get("codec_type").and_then(|c| c.as_str()) == Some("audio"))
        .and_then(|s| s.get("codec_name").and_then(serde_json::Value::as_str))
        .map(str::to_string);

    Ok(AnhChup { width, height, duration_us, audio_codec })
}

/// Bộ mã hình của máy này — hỏi ffmpeg MỘT lần rồi nhớ.
///
/// `ffmpeg -encoders` mất ~80 ms. Một lô 30 clip mà hỏi lại mỗi clip là 2,4 s vứt đi, và câu
/// trả lời không thể đổi giữa lô (binary không tự thay chính nó).
fn chon_bo_ma() -> BoMa {
    static NHO: OnceLock<BoMa> = OnceLock::new();
    *NHO.get_or_init(|| {
        let liet_ke = crate::cut::find_binary("ffmpeg")
            .and_then(|ff| {
                crate::lenh::lenh(ff)
                    .args(["-hide_banner", "-encoders"])
                    .stdin(std::process::Stdio::null())
                    .output()
                    .ok()
            })
            .map(|o| String::from_utf8_lossy(&o.stdout).into_owned())
            .unwrap_or_default();
        BoMa::tu_danh_sach(&liet_ke)
    })
}

/// Sân chứa mặt nạ PGM. Tên mang pid như `cut::staging_dir` — hệ điều hành tái dùng pid, và
/// một mặt nạ của phiên trước còn nằm đó là một mặt nạ sai khổ chờ được dùng nhầm.
pub fn san_mat_na() -> PathBuf {
    std::env::temp_dir().join(format!("sky-watermark-masks-{}", std::process::id()))
}

/// Sân chứa BẢN SẠCH XEM TRƯỚC (mũi FC-LUỒNG, 29/08).
///
/// VÌ SAO CÓ NÓ: Đại ca đổi luồng — bấm CONFIRM thì KHÔNG được ghi file vào thư mục của người
/// dùng nữa; bản sạch là file TRUNG GIAN mà UI thay vào nguồn của project để xem ngay trong app,
/// còn file thật chỉ ghi khi START_RENDER. File trung gian là file CỦA APP, nên nó phải nằm
/// trong sân app được phép dọn cả thư mục — đúng khuôn `download::convert_staging_dir`: nằm
/// trong temp của HỆ, tên mang pid để hai bản app chạy song song không dọn nhầm sân của nhau,
/// và `RunEvent::Exit` dọn nguyên sân một nhát.
///
/// ⚠ Chuỗi `sky-watermark-clean-` là HỢP ĐỒNG với TS (`core/watermark.ts::DAU_SAN_XEM_TRUOC`):
/// UI nhận diện «đường ra này là bản xem trước» bằng đúng mẩu tên đó. Đổi ở đây là đổi cả hai.
pub fn san_xem_truoc() -> PathBuf {
    std::env::temp_dir().join(format!("sky-watermark-clean-{}", std::process::id()))
}

/// Dọn nguyên sân xem trước. Gọi từ `RunEvent::Exit` SAU `kill_all` — thứ tự bắt buộc, xoá
/// trước là xoá dưới chân một ffmpeg còn đang ghi (cùng luật `download::clear_convert_staging`).
pub fn clear_staging() {
    let _ = std::fs::remove_dir_all(san_xem_truoc());
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   BATCH QUEUE — THE SAME PATTERN AS `cut::Running` / `download::Running`
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/// State of one item (queued · running · done · failed), plus `cancelled`, because «the user
/// pressed Cancel» is NOT an error and the UI must draw it quite differently.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum TrangThai {
    Pending,
    Running,
    Done,
    Failed,
    Cancelled,
}

/// Một mục trong hàng đợi.
#[derive(Debug, Clone)]
struct Muc {
    clip_id: String,
    nguon: PathBuf,
    ra: PathBuf,
    vung: Vec<VungCoLyLich>,
    xoa: ThamSoXoa,
    /// Đường «Đẹp» (LaMa) đã resolve LÚC XẾP HÀNG — `Some` khi người dùng chọn Quality VÀ máy
    /// có engine Python + model. `None` = mục đi đường «Nhanh» (removelogo). Resolve sớm vì
    /// luồng thợ không có `AppHandle` để tự tìm engine (xem `lama::tim_duong_dep`).
    duong_dep: Option<lama::DuongDep>,
    trang_thai: TrangThai,
    loi: Option<String>,
    bytes: u64,
    tong_us: u64,
    out_us: u64,
}

/// Ảnh chụp một mục cho UI.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TomTatMuc {
    pub clip_id: String,
    pub source_path: String,
    pub output_path: String,
    pub status: TrangThai,
    pub error: Option<String>,
    pub bytes: u64,
    pub out_us: u64,
    pub total_us: u64,
    pub regions: Vec<VungCoLyLich>,
}

impl From<&Muc> for TomTatMuc {
    fn from(m: &Muc) -> Self {
        TomTatMuc {
            clip_id: m.clip_id.clone(),
            source_path: m.nguon.to_string_lossy().into_owned(),
            output_path: m.ra.to_string_lossy().into_owned(),
            status: m.trang_thai,
            error: m.loi.clone(),
            bytes: m.bytes,
            out_us: m.out_us,
            total_us: m.tong_us,
            regions: m.vung.clone(),
        }
    }
}

/// SỔ MỘT KHOÁ. Mượn nguyên mẫu `cut::Ledger` (17/08): `muc` + `children` + `cancelled` +
/// `closed` nằm sau CÙNG một Mutex, để «tra mộ rồi đăng ký» và «rút child hoặc ghi mộ» mỗi bên
/// là một critical section trọn vẹn. Hai khoá rời là một khe µs cho cú Huỷ lọt vào giữa —
/// ffmpeg xoá trọn clip dưới một hàng UI đã báo «đã huỷ».
#[derive(Default)]
struct SoHangCho {
    muc: Vec<Muc>,
    children: HashMap<String, Child>,
    /// SỔ MỘ cho cú huỷ đến SỚM: cancel tới trước khi child kịp đăng ký thì ghi tên vào đây;
    /// `register` thấy tên mình là tự giết thay vì nằm vào map.
    cancelled: HashSet<String>,
    /// Đóng sổ (thoát app): `register` đến muộn hơn `kill_all` tự giết child thay vì nhét vào
    /// một map đã drain — không có cờ này thì đúng ffmpeg đó sống sót.
    closed: bool,
    /// Đúng MỘT luồng thợ chạy cả hàng. Không chạy song song: một lượt `removelogo` + mã lại
    /// đã ăn hết lõi máy, hai lượt cạnh nhau chỉ chia đôi tốc độ và nhân đôi RAM.
    co_tho: bool,
    /// WORKER LaMa BỀN (WM-01/WM-03, 10/09) đang RẢNH — nằm đây giữa hai clip để clip kế khỏi
    /// nạp lại model. TRONG LÚC một clip chạy, nó KHÔNG ở đây: `chay_mot_muc` rút nó ra, child
    /// của nó vào `children` (để cancel giết được), xong việc mới về. Đồng hồ `dong_ho_nha_model`
    /// giết nó sau `NHA_MODEL_SAU` không việc.
    tho_lama: Option<lama::ThoLama>,
    /// Thế hệ của đồng hồ nhả model: mỗi lô mới tăng một, đồng hồ cũ thấy số lệch thì thôi —
    /// không giết một worker mà lô mới vừa bắt đầu dùng (§6.3 brief: «timer cũ không được unload
    /// giữa inference»).
    the_he_tho: u64,
}

/// Nhả model LaMa sau bấy nhiêu giây không việc — TRẦN của brief WM-03 («chậm nhất sau 90 giây»).
/// Không phải mốc «tự nhiên»: worker vốn có thể thoát ngay sau lô; giữ nó 90 s là để lượt kế
/// (Boss vừa xem kết quả rồi bấm Clean tiếp) khỏi trả 3 s nạp lại. Test truyền số nhỏ hơn.
pub const NHA_MODEL_SAU: std::time::Duration = std::time::Duration::from_secs(90);

/// Model LaMa có đang nằm trong RAM không: worker rảnh trong sổ, HOẶC một mục Đẹp đang chạy
/// (lúc ấy worker đã bị rút khỏi sổ nhưng vẫn sống).
fn model_dang_nap(s: &SoHangCho) -> bool {
    s.tho_lama.is_some()
        || s.muc.iter().any(|m| m.trang_thai == TrangThai::Running && m.duong_dep.is_some())
}

#[derive(Default)]
pub struct HangCho(Arc<Mutex<SoHangCho>>);

/// Sổ toàn tiến trình — xem «SỔ HÀNG ĐỢI LÀ SINGLETON» ở đầu file.
fn so() -> &'static HangCho {
    static S: OnceLock<HangCho> = OnceLock::new();
    S.get_or_init(HangCho::default)
}

/// Bộ đếm sinh `clipId` khi frontend không tự đặt. Đơn điệu theo tiến trình: hai mục cùng giây
/// mà trùng id thì một event về muộn của mục trước sẽ được mục sau nhận là của mình.
static DEM: AtomicU64 = AtomicU64::new(0);

impl HangCho {
    /// Còn mục nào đang chạy không — cho câu hỏi «thoát app giữa việc?» của host.
    pub fn is_busy(&self) -> bool {
        self.0
            .lock()
            .map(|s| s.muc.iter().any(|m| m.trang_thai == TrangThai::Running))
            .unwrap_or(false)
    }

    /// Giết mọi ffmpeg còn đăng ký và ĐÓNG SỔ. Xem món nợ 2 ở đầu file: chỗ gọi đúng là
    /// `RunEvent::Exit` trong `lib.rs`.
    pub fn kill_all(&self) {
        let rut = match self.0.lock() {
            Ok(mut s) => {
                s.closed = true;
                for m in s.muc.iter_mut() {
                    if m.trang_thai == TrangThai::Running || m.trang_thai == TrangThai::Pending {
                        m.trang_thai = TrangThai::Cancelled;
                    }
                }
                // Worker rảnh cũng đi cùng lượt: `ThoLama::drop` giết nó. Kéo ra ngoài khoá
                // rồi mới drop — cùng lý do với `children`.
                let tho = s.tho_lama.take();
                (s.children.drain().map(|(_, c)| c).collect::<Vec<_>>(), tho)
            }
            Err(_) => return,
        };
        let (rut, tho) = rut;
        for mut c in rut {
            giet_con(&mut c);
        }
        drop(tho);
    }
}

/// Giết mọi ffmpeg của mũi này. Một dòng cho `lib.rs` đợt sau.
pub fn kill_all() {
    so().kill_all();
}

/// Còn lượt xoá nào đang chạy không.
pub fn is_busy() -> bool {
    so().is_busy()
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   SỰ KIỆN — khuôn tagged `{ type }`, cùng lệ với `SuKienPhongTo`
   ══════════════════════════════════════════════════════════════════════════════════════════ */

#[derive(Debug, Clone, Serialize)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum SuKien {
    #[serde(rename_all = "camelCase")]
    Queued { items: Vec<TomTatMuc> },
    #[serde(rename_all = "camelCase")]
    Started { clip_id: String },
    /// `total_us = 0` nghĩa là KHÔNG đo được thời lượng — UI phải vẽ thanh không xác định chứ
    /// không chia cho 0 rồi khoe một phần trăm bịa (`docs/BAY-FAST-CUT.md` §I-bis mục 11).
    #[serde(rename_all = "camelCase")]
    Progress { clip_id: String, out_us: u64, total_us: u64, speed: Option<String> },
    #[serde(rename_all = "camelCase")]
    Done { clip_id: String, output_path: String, bytes: u64 },
    #[serde(rename_all = "camelCase")]
    Failed { clip_id: String, message: String },
    #[serde(rename_all = "camelCase")]
    Cancelled { clip_id: String },
    /// Cả hàng đã ngưng — UI tắt spinner tổng, mở lại nút Export.
    #[serde(rename_all = "camelCase")]
    Finished { done: u32, failed: u32, cancelled: u32 },
    /// Đang spawn worker LaMa + nạp model (~3 s). UI nói «Đang nạp model…» thay vì để thanh
    /// tiến độ đứng im (WM-03: «nếu có độ trễ, status nói Đang nạp model…»).
    #[serde(rename_all = "camelCase")]
    ModelLoading {},
    /// Worker đã sẵn sàng — `pid` để test/ps đối chứng, `load_ms` để sổ ghi số thật.
    #[serde(rename_all = "camelCase")]
    ModelReady { load_ms: u64, pid: u32 },
    /// Worker đã bị giết (hết 90 s idle, hoặc thoát app) — RAM model đã trả.
    #[serde(rename_all = "camelCase")]
    ModelUnloaded {},
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   COMMANDS 1–2 · REGION DETECTION — one clip or the whole batch
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/// Thời lượng giả khi ffprobe không đo được: vẫn rải 12 mốc trong 10 s đầu. Một clip không có
/// `format.duration` (mp4 ghi dở, một số webm) vẫn phải dò được — thà lấy mẫu 10 s đầu còn hơn
/// trả về «không đo được thời lượng» cho một file mở lên xem vẫn chạy.
const THOI_LUONG_DU_PHONG_US: u64 = 10_000_000;

/// Kết quả dò của một clip: xong hoặc hỏng. Tagged để TS phân nhánh bằng `status` chứ không
/// phải bằng «có trường error hay không» — một clip hỏng và một clip không tìm thấy vùng là
/// HAI chuyện, và trộn chúng là cách chắc nhất để UI báo lỗi cho ca thứ hai.
#[derive(Debug, Clone, Serialize)]
#[serde(tag = "status", rename_all = "camelCase")]
pub enum KetQuaDoClip {
    Ok(dovung::KetQuaDo),
    #[serde(rename_all = "camelCase")]
    Error { source_path: String, message: String },
}

fn do_mot_clip(duong: &str, ts: &ThamSoDo) -> KetQuaDoClip {
    let loi = |m: String| KetQuaDoClip::Error { source_path: duong.to_string(), message: m };
    let p = PathBuf::from(duong);
    if !p.is_file() {
        return loi(format!("{duong} is not a file on this machine."));
    }
    let json = match crate::cut::probe_source_blocking(duong.to_string()) {
        Ok(j) => j,
        Err(e) => return loi(e),
    };
    let anh = match doc_anh_chup(&json) {
        Ok(a) => a,
        Err(e) => return loi(e),
    };
    let Some((lw, lh)) = dovung::kho_luoi(anh.width, anh.height, ts.analysis_width) else {
        return loi("This video reports a zero picture size.".into());
    };
    let dur = if anh.duration_us == 0 { THOI_LUONG_DU_PHONG_US } else { anh.duration_us };
    let khung = match dovung::rut_khung_xam(&p, ts.sample_frames, lw, lh, dur) {
        Ok(k) => k,
        Err(e) => return loi(e),
    };
    let so_khung = khung.len() as u32;
    let gmin = dovung::ban_do_canh_ben(&khung);
    let lech = dovung::ban_do_lech(&khung);
    let tren_luoi = dovung::tim_vung_tren_luoi(&gmin, &lech, lw, lh, ts);

    // TÁCH HAI RỔ theo ngưỡng tự bật (29/08): vùng đủ tin thì UI tự vẽ hộp; ứng viên lửng lơ
    // (44–67% — sản phẩm đứng yên, mảng tĩnh của cảnh) đi rổ «gợi ý» cho người dùng tự mở.
    // Bày cả ba như hộp thật chính là màn «3 hộp trên video 1 watermark» Đại ca chụp lại.
    let nguong_tu_bat = f32::from(ts.min_confidence) / 100.0;
    let mut regions: Vec<VungCoLyLich> = Vec::new();
    let mut suggestions: Vec<VungCoLyLich> = Vec::new();
    for (v, diem) in tren_luoi {
        let Some(nguon) = dovung::luoi_ve_nguon(v, lw, lh, anh.width, anh.height) else {
            continue;
        };
        let vung = VungCoLyLich { vung: nguon, confidence: diem, auto: true };
        if diem >= nguong_tu_bat {
            regions.push(vung);
        } else {
            suggestions.push(vung);
        }
    }

    let note = if regions.is_empty() && !suggestions.is_empty() {
        Some(
            "Nothing was certain enough to mark automatically. Open the suggestions or draw \
             the region by hand."
                .to_string(),
        )
    } else if regions.is_empty() {
        Some(
            "No steady corner overlay stood out from the moving picture. Draw the region by hand \
             if you can see one."
                .to_string(),
        )
    } else {
        None
    };

    KetQuaDoClip::Ok(dovung::KetQuaDo {
        source_path: duong.to_string(),
        width: anh.width,
        height: anh.height,
        duration_us: anh.duration_us,
        regions,
        suggestions,
        frames_analysed: so_khung,
        note,
    })
}

/// DÒ VÙNG cho một hoặc nhiều clip.
///
/// One command for both cases, not two: detection runs for the WHOLE batch before the user reviews
/// it, and a one-element `Vec` is exactly what the single-clip case needs. Two commands would mean
/// two places to edit on every contract change.
///
/// Chạy trên blocking pool: mỗi clip là 12 lượt spawn ffmpeg + vài triệu phép số học.
#[tauri::command]
pub async fn watermark_detect(
    paths: Vec<String>,
    options: Option<ThamSoDo>,
) -> Result<Vec<KetQuaDoClip>, String> {
    let ts = options.unwrap_or_default().kep();
    tauri::async_runtime::spawn_blocking(move || {
        paths.iter().map(|p| do_mot_clip(p, &ts)).collect::<Vec<_>>()
    })
    .await
    .map_err(|e| format!("The watermark scan could not run: {e}"))
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   LỆNH 3 · CHẠY XOÁ (hàng đợi)
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/// Một mục frontend gửi xuống.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct YeuCauMuc {
    /// Id của UI. Thiếu thì Rust tự sinh — nhưng UI NÊN gửi, vì đó là khoá nó dùng để nối
    /// event về đúng hàng.
    pub clip_id: Option<String>,
    pub source_path: String,
    /// Đường ra tường minh. Thiếu thì suy ra trong `output_dir` (hoặc cạnh nguồn) theo
    /// `duong_ra_khong_va_cham` — never overwrites an existing file.
    pub output_path: Option<String>,
    pub output_dir: Option<String>,
    /// Vùng đã được người dùng XÁC NHẬN (hoặc kéo tay). Rỗng = từ chối mục này: một lượt mã
    /// lại 3 phút không xoá gì là tệ hơn một câu lỗi.
    pub regions: Vec<VungCoLyLich>,
    /// MŨI FC-LUỒNG (29/08): `true` = ghi vào SÂN XEM TRƯỚC của app (`san_xem_truoc`) thay vì
    /// thư mục của người dùng — luồng «xem trong app trước, render sau». `serde(default)` để
    /// một caller cũ (không gửi trường này) vẫn đi đường `output_dir`/cạnh nguồn như trước,
    /// không đổi một byte hợp đồng nào.
    #[serde(default)]
    pub staging: bool,
}

/// Trả về NGAY khi hàng đã nhận — tiến độ về qua event, cùng hợp đồng với `minimax_generate`.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NhanHangCho {
    pub accepted: Vec<TomTatMuc>,
    /// Mục bị từ chối NGAY (nguồn không còn, không có vùng…) kèm lý do — chúng KHÔNG vào hàng.
    pub rejected: Vec<(String, String)>,
}

/// Ảnh chụp cả hàng.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AnhChupHangCho {
    pub items: Vec<TomTatMuc>,
    /// Worker LaMa đang giữ model trong RAM (rảnh hoặc đang chạy). UI hiện «model đang nạp»
    /// và test WM-03 đọc trường này để chứng minh nhả/nạp thật.
    pub model_loaded: bool,
    /// PID của worker rảnh trong sổ — để kịch bản `.app` đối chiếu bằng `ps` từ ngoài webview.
    /// `None` khi không có worker rảnh (chưa spawn, đã nhả, hoặc đang bị một mục rút ra dùng).
    pub model_pid: Option<u32>,
    pub running: bool,
}

/// Hậu tố mà `doiso::duong_ra_khong_va_cham` gắn vào tên file ra. Chép LẠI ở đây làm hằng vì
/// `ten_goc_khong_hau_to` phải bóc đúng nó; test `ten_goc_khong_hau_to_boc_dung_va_khop_doiso`
/// canh hai bản không trôi.
const HAU_TO_SACH: &str = " - no watermark";

/// Bỏ hậu tố « - no watermark» / « - no watermark (k)» khỏi MỘT TÊN FILE (giữ đuôi).
///
/// Vì sao cần: luồng xem-trước chạy được NHIỀU LƯỢT trên cùng một nguồn — lượt hai nhận vào
/// chính bản sạch của lượt một (UI đã thay nguồn), và nếu cứ nối hậu tố thì tên phình
/// «… - no watermark - no watermark …» vô hạn trong sân staging.
fn ten_goc_khong_hau_to(ten: &str) -> String {
    let p = Path::new(ten);
    let stem = p.file_stem().map(|s| s.to_string_lossy().into_owned()).unwrap_or_default();
    let ext = p.extension().map(|e| format!(".{}", e.to_string_lossy())).unwrap_or_default();
    let goc = match stem.rfind(HAU_TO_SACH) {
        // `i > 0`: tên chỉ gồm đúng hậu tố thì giữ nguyên — bóc nốt là ra tên rỗng.
        Some(i) if i > 0 => {
            let duoi = &stem[i + HAU_TO_SACH.len()..];
            let la_so_thu_tu = duoi.is_empty()
                || (duoi.starts_with(" (")
                    && duoi.ends_with(')')
                    && duoi[2..duoi.len() - 1].chars().all(|c| c.is_ascii_digit())
                    && duoi.len() > 3);
            if la_so_thu_tu { &stem[..i] } else { stem.as_str() }
        }
        _ => stem.as_str(),
    };
    format!("{goc}{ext}")
}

/// Chốt ĐƯỜNG RA cho một mục — tách khỏi `dung_muc` thành hàm thuần trên path để cargo test
/// bắn thẳng vào được (dung_muc còn phải ffprobe nguồn, thứ cần fixture thật).
///
/// Thứ tự ưu tiên: `staging` (sân xem trước của app) → `output_path` tường minh → `output_dir`
/// → cạnh nguồn. `staging` đứng TRÊN `output_path` có chủ ý: một caller đã xin xem-trước thì
/// không có lý gì lại được ghi ra ngoài sân — hai trường mâu thuẫn thì sân của app thắng, vì
/// đường ghi vào thư mục người dùng là đường nguy hiểm hơn.
fn chot_duong_ra(y: &YeuCauMuc, nguon: &Path) -> Result<PathBuf, String> {
    let ten = nguon.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
    if y.staging {
        let san = san_xem_truoc();
        std::fs::create_dir_all(&san)
            .map_err(|e| format!("The preview staging folder could not be created: {e}"))?;
        return doiso::duong_ra_khong_va_cham(&san, &ten_goc_khong_hau_to(&ten));
    }
    match (&y.output_path, &y.output_dir) {
        (Some(p), _) => Ok(PathBuf::from(p)),
        (None, Some(d)) => doiso::duong_ra_khong_va_cham(Path::new(d), &ten),
        (None, None) => {
            let cha = nguon.parent().unwrap_or_else(|| Path::new("."));
            doiso::duong_ra_khong_va_cham(cha, &ten)
        }
    }
}

/// Chuẩn bị một mục: khám nguồn, chốt đường ra, kiểm vùng. Trả `Err` cho mục bị từ chối.
fn dung_muc(
    y: &YeuCauMuc,
    xoa: ThamSoXoa,
    duong_dep: Option<&lama::DuongDep>,
) -> Result<Muc, String> {
    let nguon = PathBuf::from(&y.source_path);
    if !nguon.is_absolute() {
        return Err(format!("'{}' is not an absolute path.", y.source_path));
    }
    if !nguon.is_file() {
        return Err(format!("{} is no longer on disk.", nguon.display()));
    }
    if y.regions.is_empty() {
        return Err("No watermark region was confirmed for this clip.".into());
    }

    let json = crate::cut::probe_source_blocking(y.source_path.clone())?;
    let anh = doc_anh_chup(&json)?;

    // Vùng đến TỪ NGOÀI (người dùng kéo tay, hoặc một dự án lưu từ bản trước với khổ khác) —
    // kẹp vào khung ở đây, một lần, thay vì tin nó rồi để `removelogo` nhận một mặt nạ lệch.
    let mut vung = Vec::with_capacity(y.regions.len());
    for r in &y.regions {
        match r.vung.no_va_kep(0, anh.width, anh.height) {
            Some(v) => vung.push(VungCoLyLich { vung: v, ..*r }),
            None => return Err("A confirmed region falls outside the picture.".into()),
        }
    }

    let ra = chot_duong_ra(y, &nguon)?;
    // KHÔNG ghi đè nguồn — người dùng chọn nhầm thư mục ra là mất bản gốc, không lấy lại được.
    if ra == nguon {
        return Err("The cleaned file would overwrite the source. Choose another folder.".into());
    }

    let clip_id = y.clip_id.clone().unwrap_or_else(|| {
        format!("wm{}", DEM.fetch_add(1, Ordering::SeqCst) + 1)
    });

    Ok(Muc {
        clip_id,
        nguon,
        ra,
        vung,
        xoa,
        // Nấc «Đẹp» chỉ có nghĩa khi máy có đường: chọn Quality trên máy thiếu engine thì mục
        // vẫn chạy — bằng removelogo. Người dùng có file ra thay vì một câu lỗi về Python.
        duong_dep: if xoa.method == PhuongPhapXoa::Quality {
            duong_dep.cloned()
        } else {
            None
        },
        trang_thai: TrangThai::Pending,
        loi: None,
        bytes: 0,
        tong_us: anh.duration_us,
        out_us: 0,
    })
}

/// Xếp hàng và chạy. Trả về ngay.
#[tauri::command]
pub async fn watermark_run(
    app: AppHandle,
    items: Vec<YeuCauMuc>,
    options: Option<ThamSoXoa>,
) -> Result<NhanHangCho, String> {
    let xoa = options.unwrap_or_default().kep();
    // Resolve đường «Đẹp» MỘT lần cho cả lô, ngay tại đây vì cần `AppHandle` — luồng thợ và
    // `dung_muc` trên blocking pool không có nó.
    let duong_dep = lama::tim_duong_dep(&app);
    let nhan = tauri::async_runtime::spawn_blocking(move || {
        let mut nhan_muc = Vec::new();
        let mut tu_choi = Vec::new();
        for y in &items {
            match dung_muc(y, xoa, duong_dep.as_ref()) {
                Ok(m) => nhan_muc.push(m),
                Err(e) => tu_choi.push((y.source_path.clone(), e)),
            }
        }
        (nhan_muc, tu_choi)
    })
    .await
    .map_err(|e| format!("The queue could not be prepared: {e}"))?;

    let (moi, tu_choi) = nhan;
    let tom_tat: Vec<TomTatMuc> = {
        let mut s = so().0.lock().map_err(|_| "internal lock error".to_string())?;
        if s.closed {
            return Err("The app is shutting down.".into());
        }
        for m in moi {
            // Bia mộ còn sót từ cú huỷ của LƯỢT TRƯỚC (cùng clipId thử lại) — dọn trước, nếu
            // không lần chạy này bị giết oan ngay lúc đăng ký. Cùng phép với `run_cut`.
            s.cancelled.remove(&m.clip_id);
            // Cùng clipId xếp lại thì THAY, không nhân đôi hàng.
            if let Some(cu) = s.muc.iter_mut().find(|c| c.clip_id == m.clip_id) {
                *cu = m;
            } else {
                s.muc.push(m);
            }
        }
        s.muc.iter().map(TomTatMuc::from).collect()
    };

    let _ = app.emit(KENH, SuKien::Queued { items: tom_tat.clone() });
    khoi_dong_tho(app)?;

    Ok(NhanHangCho { accepted: tom_tat, rejected: tu_choi })
}

/// Khởi động luồng thợ nếu chưa có. Ý tưởng cả hàm nằm trong một critical section: đọc `co_tho`
/// rồi bật nó phải KHÔNG TÁCH RỜI, nếu không hai cú `watermark_run` sát nhau sinh hai thợ và
/// hai thợ cùng bốc một mục.
///
/// TRẢ `Err` KHI KHÔNG KHỞI ĐỘNG ĐƯỢC (mũi FC-LUỒNG, 29/08 — «lỗi không được nuốt im»): bản
/// trước nuốt ca khoá hỏng bằng một `return` trần — hàng nhận việc, `watermark_run` trả về như
/// thật, nhưng KHÔNG một thợ nào chạy và không một event nào phát: đúng hình dạng «bấm CONFIRM
/// mà không có gì xảy ra» Đại ca báo. Nay người gọi (`watermark_run`/`watermark_retry`) đẩy câu
/// lỗi này về UI thành chữ người đọc được.
fn khoi_dong_tho(app: AppHandle) -> Result<(), String> {
    {
        let mut s = so()
            .0
            .lock()
            .map_err(|_| "The cleanup queue is stuck (internal lock error). Restart the app.".to_string())?;
        if s.co_tho || s.closed {
            return Ok(());
        }
        if !s.muc.iter().any(|m| m.trang_thai == TrangThai::Pending) {
            return Ok(());
        }
        s.co_tho = true;
        // Lô mới ⇒ đồng hồ nhả model của lô trước (nếu còn đếm) phải THÔI.
        s.the_he_tho = s.the_he_tho.wrapping_add(1);
    }
    tauri::async_runtime::spawn_blocking(move || {
        {
            let app_bao = app.clone();
            vong_tho_voi(&mut |ev| {
                let _ = app_bao.emit(KENH, ev);
            });
        }
        // Hết việc ⇒ bật đồng hồ 90 s nhả model (WM-03). Bật TRƯỚC khi hạ `co_tho` cũng được,
        // nhưng bật sau cho rõ: «không thợ, không việc» là điều kiện của đồng hồ.
        let app_nha = app.clone();
        dong_ho_nha_model(NHA_MODEL_SAU, move |ev| {
            let _ = app_nha.emit(KENH, ev);
        });
        // Hạ cờ TRƯỚC khi phát `Finished`: một handler bên UI bắt `Finished` rồi gọi ngay
        // `watermark_run` cho lô kế phải tìm thấy một hàng không thợ, chứ không phải một cờ
        // còn bật và một lô nằm im mãi mãi.
        let (d, f, c) = {
            let Ok(mut s) = so().0.lock() else { return };
            s.co_tho = false;
            let d = s.muc.iter().filter(|m| m.trang_thai == TrangThai::Done).count() as u32;
            let f = s.muc.iter().filter(|m| m.trang_thai == TrangThai::Failed).count() as u32;
            let c = s.muc.iter().filter(|m| m.trang_thai == TrangThai::Cancelled).count() as u32;
            (d, f, c)
        };
        let _ = app.emit(KENH, SuKien::Finished { done: d, failed: f, cancelled: c });
    });
    Ok(())
}

/// ĐỒNG HỒ NHẢ MODEL (WM-03). Sau `sau` không việc, giết worker LaMa rảnh và phát `ModelUnloaded`.
///
/// Đếm bằng vòng 250 ms thay vì một `sleep(sau)` trần: mỗi nhịp hỏi lại sổ, và thôi ngay khi
/// (a) thế hệ đã đổi — một lô mới đã bắt đầu, có thể đang dùng chính worker này; (b) worker đã
/// không còn trong sổ (bị `kill_all`, hoặc đang bị một mục rút ra dùng); (c) sổ đã đóng.
/// Nhờ (a) mà «job mới tới trước hạn phải huỷ timer cũ» không cần một kênh huỷ riêng.
///
/// Tách `sau` thành tham số để test truyền 1–2 s; production truyền `NHA_MODEL_SAU`.
pub(crate) fn dong_ho_nha_model(sau: std::time::Duration, bao: impl Fn(SuKien) + Send + 'static) {
    let the_he = match so().0.lock() {
        Ok(s) if s.tho_lama.is_some() && !s.closed => s.the_he_tho,
        _ => return, // không có worker rảnh thì không có gì để nhả
    };
    std::thread::spawn(move || {
        let bat_dau = std::time::Instant::now();
        loop {
            std::thread::sleep(std::time::Duration::from_millis(250));
            let Ok(mut s) = so().0.lock() else { return };
            if s.closed || s.the_he_tho != the_he || s.tho_lama.is_none() {
                return;
            }
            if bat_dau.elapsed() >= sau {
                let tho = s.tho_lama.take();
                drop(s); // giết NGOÀI khoá — kill+wait có thể mất một nhịp
                drop(tho);
                bao(SuKien::ModelUnloaded {});
                return;
            }
        }
    });
}

/// Bốc mục Pending kế tiếp và đánh dấu Running. `None` = hết việc.
fn boc_muc() -> Option<Muc> {
    let mut s = so().0.lock().ok()?;
    if s.closed {
        return None;
    }
    let i = s.muc.iter().position(|m| m.trang_thai == TrangThai::Pending)?;
    // Cú huỷ tới TRƯỚC khi mục được bốc: bia mộ đã có tên → đổi thẳng sang Cancelled và bỏ qua.
    let id = s.muc[i].clip_id.clone();
    if s.cancelled.remove(&id) {
        s.muc[i].trang_thai = TrangThai::Cancelled;
        return None; // vòng ngoài gọi lại — mục kế tiếp vẫn được xét
    }
    s.muc[i].trang_thai = TrangThai::Running;
    s.muc[i].out_us = 0;
    s.muc[i].loi = None;
    Some(s.muc[i].clone())
}

/// Ghi kết quả vào sổ. Trả `false` khi mục đã biến mất (đã bị `kill_all` chốt hộ).
fn chot_muc(clip_id: &str, tt: TrangThai, loi: Option<String>, bytes: u64) -> bool {
    let Ok(mut s) = so().0.lock() else { return false };
    let Some(m) = s.muc.iter_mut().find(|m| m.clip_id == clip_id) else { return false };
    // `kill_all` đã đặt Cancelled — không được đè lên bằng Failed («ffmpeg bị giết» không phải
    // một lỗi để báo).
    if m.trang_thai != TrangThai::Running {
        return false;
    }
    m.trang_thai = tt;
    m.loi = loi;
    m.bytes = bytes;
    true
}

/// Vòng thợ, tách khỏi `AppHandle`: nó chỉ cần một chỗ để ĐỔ SỰ KIỆN.
///
/// Vì sao tách. `AppHandle` chỉ dựng được bên trong một app Tauri thật, và crate này KHÔNG bật
/// feature `tauri/test` (đổi `Cargo.toml` nằm ngoài phần mũi này được phép đụng). Nếu vòng thợ
/// và lượt xoá bám vào `AppHandle` thì phần chạy thật — spawn ffmpeg, sổ mộ, huỷ giữa lô, dọn
/// file cụt — sẽ KHÔNG có một dòng cargo test nào chạm tới, và cái duy nhất được test là mấy
/// hàm dựng chuỗi. Đúng thứ mà `phongto.rs` gọi là «gate nói dối». Với một `&mut dyn FnMut`,
/// bản production đổ sự kiện ra `app.emit`, còn test đổ vào một `Vec` rồi soi.
fn vong_tho_voi(bao: &mut dyn FnMut(SuKien)) {
    loop {
        // Còn Pending nhưng `boc_muc` trả None (mục vừa bị huỷ) thì phải quay lại xét tiếp,
        // chứ không phải kết thúc cả hàng.
        let con_viec = {
            match so().0.lock() {
                Ok(s) => !s.closed && s.muc.iter().any(|m| m.trang_thai == TrangThai::Pending),
                Err(_) => false,
            }
        };
        if !con_viec {
            return;
        }
        let Some(m) = boc_muc() else { continue };
        bao(SuKien::Started { clip_id: m.clip_id.clone() });
        chay_mot_muc(bao, &m);
    }
}

/// GIẾT + GẶT XÁC một tiến trình con của mũi watermark — MỘT chỗ cho cả năm đường dừng (huỷ,
/// huỷ-sớm lúc đăng ký, thoát app, worker LaMa rảnh bị nhả, worker báo gãy). Gặt xác là bắt buộc:
/// không `wait` thì mỗi clip bị huỷ để lại một zombie tới lúc thoát app — một lô 31 clip huỷ hai
/// lần là hàng chục (bài học `cancel_cut`).
///
/// **CẢ NHÓM (HM-KT-01 mũi 2).** Hợp đồng «HUỶ = GIẾT» giữ nguyên — `grace = 0`, không
/// TERM, không chờ python hợp tác — nhưng nay giết theo NHÓM: worker LaMa đẻ qua `lenh_nhom` nên
/// hai ffmpeg con của nó (giải mã + mã hoá `.part`) chết CÙNG cú giết. Đo trước khi sửa (worker
/// thật, 5 lượt, `do_chau_ffmpeg_lama_that`): giết mỗi python thì decoder sống thêm 79–108 ms
/// (chờ SIGPIPE) và encoder 343–396 ms (nhận EOF → đóng trailer + faststart vào `.part`) — lúc
/// thoát app không còn ai `don_dau_vet` sau khoảng ấy. ffmpeg của đường «Nhanh» đẻ qua
/// `cut::spawn_and_track` — từ HM-KT-01 mũi 3 cũng đứng đầu nhóm riêng.
///
/// Thân là cửa dừng chung `cut::giet` (cùng hợp đồng «HUỶ = GIẾT», cùng số đo moov ở đó) — một
/// bản, không hai.
pub(crate) fn giet_con(c: &mut Child) {
    crate::cut::giet(c);
}

/// Chạy MỘT mục: khám nguồn, ghi mặt nạ, gọi ffmpeg qua `cut::spawn_and_track`, chốt sổ,
/// phát sự kiện.
/// Đăng ký child của MỘT mục vào sổ — MỘT critical section: tra mộ/cờ đóng-sổ và đăng ký
/// không tách rời; giết thì giết NGOÀI khoá (kill+wait có thể lâu, giữ khoá là chặn cả cancel
/// lẫn reclaim). Dùng chung cho cả child ffmpeg (đường «Nhanh») lẫn child python (đường «Đẹp»)
/// — cancel/kill_all vì thế giết được CẢ HAI mà không biết mục đang đi đường nào.
fn dang_ky_child(clip_id: &str, child: Child) -> Result<(), String> {
    let doomed = {
        let mut s = so().0.lock().map_err(|_| "internal lock error".to_string())?;
        if s.closed || s.cancelled.remove(clip_id) {
            Some(child)
        } else {
            s.children.insert(clip_id.to_string(), child);
            None
        }
    };
    if let Some(mut child) = doomed {
        giet_con(&mut child);
        return Err("Cancelled".to_string());
    }
    Ok(())
}

/// Rút child của mục ra khỏi sổ khi luồng đọc đã tới EOF. `Err("Cancelled")` = cú huỷ đã rút
/// nó trước mình.
fn lay_lai_child(clip_id: &str) -> Result<Child, String> {
    so().0
        .lock()
        .map_err(|_| "internal lock error".to_string())?
        .children
        .remove(clip_id)
        .ok_or_else(|| "Cancelled".to_string())
}

fn chay_mot_muc(bao: &mut dyn FnMut(SuKien), m: &Muc) {
    // Khám LẠI ngay trước khi chạy, không dùng lại số đo lúc xếp hàng: giữa lúc xếp và lúc
    // chạy có thể là hai mươi phút, và người dùng có thể đã thay file dưới chân ta. Khổ thật
    // là thứ quyết định khổ mặt nạ, và một mặt nạ sai khổ là một câu lỗi khó hiểu của ffmpeg.
    let anh = match crate::cut::probe_source_blocking(m.nguon.to_string_lossy().into_owned())
        .and_then(|j| doc_anh_chup(&j))
    {
        Ok(a) => a,
        Err(e) => return bao_hong(bao, m, e),
    };
    // NỞ theo `padding_px` rồi KẸP vào khung — một lượt, với khổ thật.
    let vung: Vec<Vung> = m
        .vung
        .iter()
        .filter_map(|r| r.vung.no_va_kep(m.xoa.padding_px, anh.width, anh.height))
        .collect();
    if vung.is_empty() {
        return bao_hong(bao, m, "No usable region is left after clamping to the picture.".into());
    }

    // ĐƯỜNG «ĐẸP» — LaMa inpaint qua engine Python (mũi CHẤT-LƯỢNG 29/08). Chỉ khi mục mang
    // đường đã resolve lúc xếp hàng. Ba kết cục: xong → chốt; huỷ → chốt huỷ; backend LaMa
    // báo không chạy được (`LAMA_UNAVAILABLE`) → RƠI XUỐNG đường «Nhanh» bên dưới — người
    // dùng có bản removelogo còn hơn một mục đỏ trên một máy vẫn xoá được. Lỗi khác thì báo
    // thẳng: một Traceback giữa lượt không phải lý do để lặng lẽ đổi chất lượng.
    if let Some(dd) = m.duong_dep.clone() {
        let viec = lama::viec_lama(
            &dd,
            &m.clip_id,
            &m.nguon,
            &m.ra,
            &vung,
            &m.xoa,
            doiso::xu_tieng(anh.audio_codec.as_deref(), m.xoa.keep_audio),
            chon_bo_ma(),
        );
        // LẤY WORKER RẢNH, hoặc spawn mới (WM-01 ②: không nạp lại model giữa các clip). Rút ra
        // khỏi sổ trong lúc chạy — khoá không được giữ qua một việc dài phút.
        let tho_cu = so().0.lock().ok().and_then(|mut s| s.tho_lama.take());
        let mut tho = match tho_cu {
            Some(t) => t,
            None => {
                bao(SuKien::ModelLoading {});
                match lama::ThoLama::spawn(&dd) {
                    Ok(t) => {
                        bao(SuKien::ModelReady { load_ms: t.load_ms, pid: t.pid });
                        t
                    }
                    Err(lama::LoiTho::Unavailable(ly_do)) => {
                        // Máy có đường mà backend không lên — rơi xuống removelogo bên dưới,
                        // cùng hợp đồng với `LAMA_UNAVAILABLE` của bản đơn lượt. Lý do vào
                        // stderr của app: rơi về là hành vi, nhưng VÌ SAO rơi thì phải tra được.
                        eprintln!("[watermark] LaMa unavailable, falling back to removelogo: {ly_do}");
                        return chay_nhanh(bao, m, &anh, &vung);
                    }
                    Err(lama::LoiTho::Cancelled) => {
                        if chot_muc(&m.clip_id, TrangThai::Cancelled, None, 0) {
                            bao(SuKien::Cancelled { clip_id: m.clip_id.clone() });
                        }
                        return;
                    }
                    Err(lama::LoiTho::Loi(e)) => return bao_hong(bao, m, e),
                }
            }
        };
        let id_tien_do = m.clip_id.clone();
        let id_dang_ky = m.clip_id.clone();
        let id_lay_lai = m.clip_id.clone();
        let tong_us = m.tong_us;
        let bao_tien_do = &mut *bao;
        let ket_qua = tho.chay(
            &viec,
            &m.ra,
            |out_us| {
                if let Ok(mut s) = so().0.lock() {
                    if let Some(mm) = s.muc.iter_mut().find(|x| x.clip_id == id_tien_do) {
                        mm.out_us = out_us;
                    }
                }
                bao_tien_do(SuKien::Progress {
                    clip_id: id_tien_do.clone(),
                    out_us,
                    total_us: tong_us,
                    speed: None,
                });
            },
            |child| dang_ky_child(&id_dang_ky, child),
            || lay_lai_child(&id_lay_lai),
        );
        // TRẢ WORKER VỀ SỔ nếu nó còn sống — kể cả sau một lỗi của riêng việc này (nguồn hỏng
        // không phải lý do để vứt một model đã nạp). Sổ đã đóng (thoát app) thì thả cho drop giết.
        if tho.con_song() {
            match so().0.lock() {
                Ok(mut s) if !s.closed => s.tho_lama = Some(tho),
                _ => drop(tho),
            }
        } else {
            drop(tho);
        }
        match ket_qua {
            Ok(bytes) => {
                if chot_muc(&m.clip_id, TrangThai::Done, None, bytes) {
                    bao(SuKien::Done {
                        clip_id: m.clip_id.clone(),
                        output_path: m.ra.to_string_lossy().into_owned(),
                        bytes,
                    });
                }
                return;
            }
            Err(lama::LoiTho::Cancelled) => {
                if chot_muc(&m.clip_id, TrangThai::Cancelled, None, 0) {
                    bao(SuKien::Cancelled { clip_id: m.clip_id.clone() });
                }
                return;
            }
            Err(lama::LoiTho::Unavailable(ly_do)) => {
                // rơi xuống removelogo bên dưới — có chủ ý, xem chú thích đầu nhánh
                eprintln!("[watermark] LaMa failed mid-run, falling back to removelogo: {ly_do}");
            }
            Err(lama::LoiTho::Loi(ly_do)) => return bao_hong(bao, m, ly_do),
        }
    }
    chay_nhanh(bao, m, &anh, &vung)
}

/// Đường «NHANH» — removelogo qua ffmpeg. Tách hàm để nhánh Đẹp rơi về đây được ở hai chỗ
/// (spawn worker thất bại, hoặc gãy giữa clip) mà không chép thân.
fn chay_nhanh(bao: &mut dyn FnMut(SuKien), m: &Muc, anh: &AnhChup, vung: &[Vung]) {

    let san = san_mat_na();
    let mat_na = san.join(format!("{}.pgm", ten_an_toan(&m.clip_id)));
    if let Err(e) = doiso::viet_mat_na(&mat_na, anh.width, anh.height, vung) {
        return bao_hong(bao, m, e);
    }

    let args = doiso::doi_so_xoa(
        &m.nguon,
        &m.ra,
        &mat_na,
        vung,
        anh.width,
        anh.height,
        &m.xoa,
        doiso::xu_tieng(anh.audio_codec.as_deref(), m.xoa.keep_audio),
        chon_bo_ma(),
    );

    // Chỉ trong bản test: cất lại ARGV vừa dựng để `tests.rs` ghi vào bằng chứng, rồi gate
    // `check:cut:watermark` phát lại CHÍNH nó trên ffmpeg sidecar. Không có dòng này thì gate
    // phải tự dựng lại bộ cờ bằng JavaScript — một bản chép, và bản chép sẽ trôi.
    #[cfg(test)]
    {
        if let Ok(mut o) = ARGV_CUOI.lock() {
            *o = args.clone();
        }
        // Kèm cả BYTE của mặt nạ: `chay_mot_muc` xoá file .pgm ngay khi ffmpeg buông nó, nên
        // gate không còn gì để phát lại nếu chỉ có đường dẫn.
        if let Ok(mut o) = MATNA_CUOI.lock() {
            *o = std::fs::read(&mat_na).unwrap_or_default();
        }
    }

    let id_tien_do = m.clip_id.clone();
    let id_dang_ky = m.clip_id.clone();
    let id_lay_lai = m.clip_id.clone();
    let tong_us = m.tong_us;
    // Mượn lại `bao` cho closure tiến độ. Mượn kết thúc khi `spawn_and_track` trả về, nên hai
    // nhánh chốt bên dưới dùng lại `bao` được — không cần một kênh thứ hai.
    let bao_tien_do = &mut *bao;

    let ket_qua = crate::cut::spawn_and_track(
        &args,
        |out_us, speed| {
            // Ghi tiến độ vào sổ để `watermark_queue_status` (UI mở lại giữa lô) nói đúng.
            if let Ok(mut s) = so().0.lock() {
                if let Some(mm) = s.muc.iter_mut().find(|x| x.clip_id == id_tien_do) {
                    mm.out_us = out_us;
                }
            }
            bao_tien_do(SuKien::Progress {
                clip_id: id_tien_do.clone(),
                out_us,
                total_us: tong_us,
                speed,
            });
        },
        |child| dang_ky_child(&id_dang_ky, child),
        || lay_lai_child(&id_lay_lai),
    );

    // Mặt nạ là rác ngay khi ffmpeg buông nó — 8 MB mỗi clip 4K, một lô 30 clip là 250 MB nằm
    // trong temp cho tới lần khởi động sau. Dọn ở đây, trên MỌI nhánh (kể cả nhánh huỷ).
    let _ = std::fs::remove_file(&mat_na);

    match ket_qua {
        Ok(bytes) => {
            if chot_muc(&m.clip_id, TrangThai::Done, None, bytes) {
                bao(SuKien::Done {
                    clip_id: m.clip_id.clone(),
                    output_path: m.ra.to_string_lossy().into_owned(),
                    bytes,
                });
            }
        }
        // «Cancelled» là chữ mà cả hai nhánh huỷ của `spawn_and_track` trả về — nó KHÔNG phải
        // một lỗi, và UI vẽ nó khác hẳn (không có câu «đã xảy ra lỗi»).
        Err(ly_do) if ly_do == "Cancelled" => {
            if chot_muc(&m.clip_id, TrangThai::Cancelled, None, 0) {
                bao(SuKien::Cancelled { clip_id: m.clip_id.clone() });
            }
        }
        Err(ly_do) => bao_hong(bao, m, ly_do),
    }
}

fn bao_hong(bao: &mut dyn FnMut(SuKien), m: &Muc, ly_do: String) {
    if chot_muc(&m.clip_id, TrangThai::Failed, Some(ly_do.clone()), 0) {
        bao(SuKien::Failed { clip_id: m.clip_id.clone(), message: ly_do });
    }
}

/// Tên file mặt nạ an toàn từ một clipId đến TỪ FRONTEND.
///
/// `clipId` là chuỗi do JS đặt, và nó đi thẳng vào một tên file. `../../etc/passwd` hay một tên
/// có `/` là một đường ghi ra ngoài sân tạm. Giữ lại đúng chữ-số-gạch, còn lại thay bằng `_`;
/// rỗng thì đặt tên chết. Trần 64 ký tự vì một số hệ file chết ở 255 byte.
fn ten_an_toan(id: &str) -> String {
    let s: String = id
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() || c == '-' || c == '_' { c } else { '_' })
        .take(64)
        .collect();
    if s.is_empty() {
        "mask".to_string()
    } else {
        s
    }
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   LỆNH 4 · HUỶ · LỆNH 5 · TRẠNG THÁI · LỆNH 6 · THỬ LẠI
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/// Huỷ MỘT mục (`clip_id = Some`) hoặc CẢ hàng (`None`).
///
/// Mục đang chạy: rút child ra khỏi sổ rồi giết NGOÀI khoá (giữ khoá qua `wait()` là chặn chính
/// luồng đọc stderr đang cần khoá ấy để `reclaim` — deadlock). Mục chưa spawn: ghi bia mộ TRONG
/// cùng khoá, nên không còn khe hở nào giữa «tra» và «ghi».
///
/// `async` + `spawn_blocking` (HM-KT-01 mũi 3, trả nợ RK-05b): bản đồng bộ chạy trên LUỒNG
/// CHÍNH, và giết + gặt worker LaMa 45 MP chặn luồng ấy 24–33 ms mỗi cú Huỷ (đo 24/09).
/// Hợp đồng JS không đổi: Promise vẫn chỉ xong SAU khi con đã chết + gặt.
#[tauri::command]
pub async fn watermark_cancel(clip_id: Option<String>) -> Result<(), String> {
    let mut giet: Vec<Child> = Vec::new();
    {
        let mut s = so().0.lock().map_err(|_| "internal lock error".to_string())?;
        let ids: Vec<String> = match &clip_id {
            Some(id) => vec![id.clone()],
            None => s.muc.iter().map(|m| m.clip_id.clone()).collect(),
        };
        for id in ids {
            match s.children.remove(&id) {
                Some(c) => giet.push(c),
                None => {
                    // Chưa spawn (hoặc đã xong) — bia mộ chỉ có nghĩa cho mục còn chờ/đang chạy.
                    if s.muc.iter().any(|m| {
                        m.clip_id == id
                            && matches!(m.trang_thai, TrangThai::Pending | TrangThai::Running)
                    }) {
                        s.cancelled.insert(id.clone());
                    }
                }
            }
            // Mục CÒN CHỜ chuyển thẳng sang Cancelled: thợ sẽ không bốc nó nữa. Mục ĐANG CHẠY
            // giữ nguyên Running — chính luồng chạy sẽ chốt khi ffmpeg chết, và chỉ nó mới biết
            // ffmpeg đã kịp ghi gì.
            if let Some(m) = s.muc.iter_mut().find(|m| m.clip_id == id) {
                if m.trang_thai == TrangThai::Pending {
                    m.trang_thai = TrangThai::Cancelled;
                }
            }
        }
    }
    if !giet.is_empty() {
        tauri::async_runtime::spawn_blocking(move || {
            for mut c in giet {
                giet_con(&mut c);
            }
        })
        .await
        .map_err(|e| format!("Huỷ không hoàn tất được: {e}"))?;
    }
    Ok(())
}

/// Trạng thái worker LaMa — bằng chứng cho WM-03 (10/09).
///
/// `alive` hỏi CHÍNH tiến trình (`try_wait`), không hỏi cờ: một worker rảnh trong sổ mà đã chết
/// sau lưng (python bị OOM-kill, chẳng hạn) thì `loaded=true` là nói dối, và `alive=false` là
/// câu nói thật duy nhất. Kịch bản `check:cut:wmnen:app` đọc cả ba trường, rồi còn đối chiếu
/// `pid` bằng `ps` từ NGOÀI webview.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TrangThaiModel {
    pub loaded: bool,
    pub pid: Option<u32>,
    pub alive: bool,
}

#[tauri::command]
pub fn watermark_model_status() -> Result<TrangThaiModel, String> {
    let mut s = so().0.lock().map_err(|_| "internal lock error".to_string())?;
    let loaded = model_dang_nap(&s);
    let (pid, alive) = match s.tho_lama.as_mut() {
        Some(t) => (Some(t.pid), t.dang_song()),
        None => (None, false),
    };
    Ok(TrangThaiModel { loaded, pid, alive })
}

/// Ảnh chụp hàng đợi — UI mở lại giữa lô phải dựng lại đúng bảng.
#[tauri::command]
pub fn watermark_queue_status() -> Result<AnhChupHangCho, String> {
    let s = so().0.lock().map_err(|_| "internal lock error".to_string())?;
    Ok(AnhChupHangCho {
        items: s.muc.iter().map(TomTatMuc::from).collect(),
        running: s.co_tho,
        model_loaded: model_dang_nap(&s),
        model_pid: s.tho_lama.as_ref().map(|t| t.pid),
    })
}

/// RETRY failed items. `clip_ids = None` = every Failed item. Cancelled items can be retried too —
/// a user who pressed Cancel and changed their mind is normal.
#[tauri::command]
pub fn watermark_retry(app: AppHandle, clip_ids: Option<Vec<String>>) -> Result<Vec<TomTatMuc>, String> {
    let tom_tat = danh_dau_thu_lai(clip_ids)?;
    khoi_dong_tho(app)?;
    Ok(tom_tat)
}

/// Phần THUẦN của `watermark_retry` — đổi trạng thái trong sổ, không đụng `AppHandle`. Tách ra
/// vì đây là phần có logic (bia mộ, ca Cancelled) và là phần cargo test bắn vào được.
fn danh_dau_thu_lai(clip_ids: Option<Vec<String>>) -> Result<Vec<TomTatMuc>, String> {
    let tom_tat = {
        let mut s = so().0.lock().map_err(|_| "internal lock error".to_string())?;
        if s.closed {
            return Err("The app is shutting down.".into());
        }
        for m in s.muc.iter_mut() {
            let chon = match &clip_ids {
                Some(ids) => ids.contains(&m.clip_id),
                None => true,
            };
            if chon && matches!(m.trang_thai, TrangThai::Failed | TrangThai::Cancelled) {
                m.trang_thai = TrangThai::Pending;
                m.loi = None;
                m.out_us = 0;
                m.bytes = 0;
            }
        }
        // Bia mộ của lượt trước phải xoá, nếu không mục vừa hồi sinh bị giết oan lúc đăng ký.
        let song: Vec<String> = s
            .muc
            .iter()
            .filter(|m| m.trang_thai == TrangThai::Pending)
            .map(|m| m.clip_id.clone())
            .collect();
        for id in song {
            s.cancelled.remove(&id);
        }
        s.muc.iter().map(TomTatMuc::from).collect::<Vec<_>>()
    };
    Ok(tom_tat)
}

/// Xoá khỏi hàng những mục đã xong/hỏng/huỷ — UI gọi khi người dùng bấm «Clear». Mục đang chạy
/// KHÔNG bị đụng: xoá một hàng mà ffmpeg của nó còn sống là mất luôn đường huỷ nó.
#[tauri::command]
pub fn watermark_clear_finished() -> Result<AnhChupHangCho, String> {
    let mut s = so().0.lock().map_err(|_| "internal lock error".to_string())?;
    s.muc.retain(|m| matches!(m.trang_thai, TrangThai::Pending | TrangThai::Running));
    Ok(AnhChupHangCho {
        items: s.muc.iter().map(TomTatMuc::from).collect(),
        running: s.co_tho,
        model_loaded: model_dang_nap(&s),
        model_pid: s.tho_lama.as_ref().map(|t| t.pid),
    })
}

/// XOÁ FILE TRONG SÂN XEM TRƯỚC (mũi FC-LUỒNG, 29/08). UI gọi khi: bản sạch cũ của một nguồn
/// bị THAY bởi lượt xoá mới, hoặc dự án bị dọn (`clearAll`) — hai trong ba cửa dọn của luồng
/// xem-trước; cửa thứ ba là thoát app (`clear_staging` ở `RunEvent::Exit`).
///
/// CHỈ nhận file nằm NGAY TRONG sân (`parent == san_xem_truoc()`): `paths` là chuỗi từ JS, và
/// một lệnh xoá tin chuỗi ấy là một lệnh xoá file NGƯỜI DÙNG chỉ chờ một bug phía TS. Đường có
/// `..` tự rớt — parent của nó không còn bằng đúng sân. Trả về số file đã xoá thật, để phép thử
/// chứng minh được cả chiều «file ngoài sân KHÔNG bị đụng».
#[tauri::command]
pub fn watermark_discard_staged(paths: Vec<String>) -> Result<u32, String> {
    let san = san_xem_truoc();
    let mut da_xoa = 0u32;
    for p in paths {
        let duong = PathBuf::from(&p);
        if duong.parent() == Some(san.as_path())
            && duong.is_file()
            && std::fs::remove_file(&duong).is_ok()
        {
            da_xoa += 1;
        }
    }
    Ok(da_xoa)
}

/// ARGV + BYTE MẶT NẠ của lượt xoá gần nhất — CHỈ có trong bản test (ghi trong `chay_mot_muc`).
/// Gate `check:cut:watermark` phát lại đúng cặp này trên ffmpeg SIDECAR.
#[cfg(test)]
static ARGV_CUOI: Mutex<Vec<String>> = Mutex::new(Vec::new());
#[cfg(test)]
static MATNA_CUOI: Mutex<Vec<u8>> = Mutex::new(Vec::new());

#[cfg(test)]
mod tests;
