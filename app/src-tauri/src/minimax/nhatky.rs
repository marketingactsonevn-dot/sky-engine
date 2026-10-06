//! NHẬT KÝ H3 — bằng chứng trên đĩa cho một lượt render dài hai mươi phút.
//!
//! VÌ SAO CÓ FILE NÀY (mũi H3 28/08, ca của Đại ca). Lượt render của Đại ca chết sau 19 phút với
//! đúng một câu trên màn hình: «The engine could not finish this video. Nothing was saved.»
//! Câu THẬT SỰ giải thích mọi thứ đã được in ra — nhưng in vào stderr của bridge, mà stderr chỉ
//! đi tới `eprintln!` của Rust, mà một `.app` đã đóng gói KHÔNG có ai đọc stderr. Nó là:
//!
//! ```text
//! Unrecognized option 'preset'.
//! Error splitting the argument list: Option not found
//! ```
//!
//! Hai dòng đó chỉ thẳng nguyên nhân gốc (xem `native/h3-bridge/ffmpeg_shim.h`). Chúng bị vứt
//! đi, nên cuộc điều tra phải bắt đầu bằng việc dựng lại cả lượt chạy từ đầu. Đó là cái giá của
//! «không có log»: hai mươi phút của người dùng đổi lấy một câu vô nghĩa.
//!
//! LUẬT CỦA SỔ NÀY:
//!   · Một file MỖI NGÀY (`minimax-h3-YYYY-MM-DD.log`) trong `~/Library/Logs/SKY Engine` — đúng
//!     chỗ macOS quy ước, mở được bằng Console.app, và Đại ca gửi được nguyên file khi báo lỗi.
//!   · Ghi ĐỦ để dựng lại một ca: tham số THẬT gửi cho h3 (nguyên văn dòng JSONL), mọi event,
//!     mọi dòng stderr của bridge, và mốc giờ của từng dòng.
//!   · KHÔNG BAO GIỜ làm hỏng một lượt render: mọi lỗi ghi log đều nuốt êm. Sổ là để chẩn bệnh,
//!     không phải một điểm chết mới.
//!   · Cắt ngọn khi file quá lớn (một lượt 124 frame phát ~600 dòng; ngưỡng 8 MB là hàng trăm
//!     lượt) — xoay sang `.1` chứ không xoá trắng lịch sử ngay lúc người ta cần nó nhất.

use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

/// Trần một file trước khi xoay — xem doc đầu file.
const TRAN_BYTE: u64 = 8 * 1024 * 1024;

/// Thư mục sổ. Tách ra để test trỏ đi chỗ khác được mà không đụng `~/Library/Logs` thật.
pub fn thu_muc(home: &Path) -> PathBuf {
    if let Ok(p) = std::env::var("SKY_H3_LOG_DIR") {
        if !p.is_empty() {
            return PathBuf::from(p);
        }
    }
    if cfg!(target_os = "macos") {
        home.join("Library/Logs/SKY Engine")
    } else {
        home.join(".local/state/sky-engine/logs")
    }
}

/// Đường file sổ của NGÀY trong `moc` (`"YYYY-MM-DD HH:MM:SS"` của `vongdoi::gio_hien_tai`).
pub fn duong_file(home: &Path, moc: &str) -> PathBuf {
    let ngay = moc.split(' ').next().unwrap_or("0000-00-00");
    thu_muc(home).join(format!("minimax-h3-{ngay}.log"))
}

/// Home đã giải một lần. `AppHandle` không tới được reader thread của bridge, và một sổ mà chỉ
/// ghi được từ luồng lệnh thì bỏ mất đúng phần quý nhất (stderr + event).
static HOME: Mutex<Option<PathBuf>> = Mutex::new(None);

/// Cắm home lúc dựng runtime — gọi trước mọi `ghi`. Chưa cắm thì `ghi` im lặng không làm gì
/// (test đơn vị, hoặc máy không lấy được home): sổ không bao giờ là lý do một lượt render chết.
pub fn cam_home(home: PathBuf) {
    *HOME.lock().expect("sổ nhật ký poisoned") = Some(home);
}

/// Ghi MỘT dòng: `HH:MM:SS <kênh> <nội dung>`. `kenh` là bốn chữ ngắn để `grep` được:
/// `CMD ` (lệnh gửi xuống), `EVT ` (event nhận lên), `ERR ` (stderr bridge), `SYS ` (Rust nói).
pub fn ghi(kenh: &str, noi_dung: &str) {
    let Some(home) = HOME.lock().expect("sổ nhật ký poisoned").clone() else { return };
    let moc = crate::vongdoi::gio_hien_tai();
    let duong = duong_file(&home, &moc);
    let gio = moc.split(' ').nth(1).unwrap_or("00:00:00").to_string();
    let _ = ghi_vao(&duong, &format!("{gio} {kenh} {noi_dung}\n"));
}

/// Nhân thuần: bảo đảm thư mục, xoay khi quá trần, nối một dòng. Tách ra để test được.
pub fn ghi_vao(duong: &Path, dong: &str) -> std::io::Result<()> {
    if let Some(cha) = duong.parent() {
        std::fs::create_dir_all(cha)?;
    }
    if std::fs::metadata(duong).map(|m| m.len()).unwrap_or(0) > TRAN_BYTE {
        let _ = std::fs::rename(duong, duong.with_extension("log.1"));
    }
    let mut f = std::fs::OpenOptions::new().create(true).append(true).open(duong)?;
    f.write_all(dong.as_bytes())
}

/* ── CHE GIẤU — sổ được đọc bởi người, không được chở prompt của khách đi đâu ─────────────── */

/// Một dòng lệnh JSONL → bản AN TOÀN ĐỂ GHI SỔ.
///
/// CHÍNH SÁCH (gate `check:minimax:runtime` canh): prompt đầy đủ và đường media
/// riêng tư KHÔNG được rời khỏi máy. Sổ này nằm cạnh `engine.log` — file mà `bundle_logs` gom
/// vào gói gửi đi — nên chỉ cần một ngày ai đó thêm `minimax-h3-*.log` vào danh sách gói là
/// prompt của khách theo ra ngoài. Che ở NGUỒN thì cái bẫy ấy không tồn tại.
///
/// Che ĐÚNG hai thứ, giữ nguyên mọi thứ khác — vì mọi thứ khác chính là thứ cần để chẩn bệnh:
///   · `prompt` → «<n ký tự>» (độ dài vẫn nói được «prompt rỗng?», «prompt dài bất thường?»);
///   · đường media của người dùng (`firstFrame`, `lastFrame`, `references[].path`/`audioPath`)
///     → CHỈ tên file. Thư mục nhà/tên khách/tên buổi chụp nằm ở phần bị cắt.
/// GIỮ NGUYÊN: `modelRoot`, `outputPath`, `previewDir` — đó là đường của APP, và «file lưu ở
/// đâu, có lưu không» là đúng câu hỏi sổ này sinh ra để trả lời.
pub fn che_giau(dong: &str) -> String {
    let Ok(mut v) = serde_json::from_str::<serde_json::Value>(dong) else {
        return "<dòng lệnh không phải JSON — không ghi nguyên văn>".into();
    };
    fn ten_file(v: &mut serde_json::Value) {
        if let Some(s) = v.as_str() {
            let ten = Path::new(s).file_name().map(|n| n.to_string_lossy().into_owned());
            *v = serde_json::Value::String(ten.unwrap_or_else(|| "<đường dẫn>".into()));
        }
    }
    if let Some(p) = v.get_mut("prompt") {
        let n = p.as_str().map(|s| s.chars().count()).unwrap_or(0);
        *p = serde_json::Value::String(format!("<{n} ký tự>"));
    }
    if let Some(params) = v.get_mut("params") {
        for khoa in ["firstFrame", "lastFrame"] {
            if let Some(x) = params.get_mut(khoa) {
                ten_file(x);
            }
        }
        if let Some(refs) = params.get_mut("references").and_then(|r| r.as_array_mut()) {
            for r in refs {
                for khoa in ["path", "audioPath"] {
                    if let Some(x) = r.get_mut(khoa) {
                        ten_file(x);
                    }
                }
            }
        }
    }
    v.to_string()
}

// ═════════════════════════════════════════════════════════════════════════════════════════════
#[cfg(test)]
mod tests {
    use super::*;

    /// Tên file mang ĐÚNG ngày của mốc — một ca chạy qua nửa đêm không được trộn vào file hôm qua.
    #[test]
    fn ten_file_theo_ngay() {
        let home = PathBuf::from("/tmp/sky-nhatky-test-home");
        std::env::remove_var("SKY_H3_LOG_DIR");
        let d = duong_file(&home, "2026-08-28 21:07:33");
        assert!(d.to_string_lossy().ends_with("minimax-h3-2026-08-28.log"), "{d:?}");
    }

    /// Che giấu: prompt và đường media KHÔNG được nằm nguyên văn trong sổ; mọi con số kỹ
    /// thuật thì PHẢI còn — che quá tay là sổ vô dụng, che thiếu là rò dữ liệu khách.
    #[test]
    fn che_giau_prompt_va_duong_media() {
        let dong = r#"{"v":1,"id":"g1","cmd":"generate","modelRoot":"/kho/MiniMax-H3","prompt":"bí mật của khách","outputPath":"/Users/ai/Movies/H3_x.mp4","previewDir":"/tmp/p","cache":true,"params":{"width":1344,"height":768,"frames":124,"steps":10,"seed":42,"firstFrame":"/Users/ai/Ảnh riêng/cô dâu.jpg","lastFrame":null,"references":[{"kind":"image","path":"/Users/ai/Ảnh riêng/chú rể.png","audioPath":null}],"denoiseReuse":2,"ditLayers":45,"coreReuse":1,"tokenReduction":false,"ssdStreaming":false,"previewDenoise":false}}"#;
        let sach = che_giau(dong);
        assert!(!sach.contains("bí mật của khách"), "prompt lọt vào sổ: {sach}");
        assert!(sach.contains("<16 ký tự>"), "phải giữ ĐỘ DÀI prompt: {sach}");
        assert!(!sach.contains("Ảnh riêng"), "thư mục riêng của khách lọt vào sổ: {sach}");
        assert!(sach.contains("cô dâu.jpg") && sach.contains("chú rể.png"), "mất tên file: {sach}");
        // Mọi con số kỹ thuật còn nguyên — đây là toàn bộ giá trị của sổ.
        for can in ["1344", "768", "124", "\"steps\":10", "\"denoiseReuse\":2", "\"ditLayers\":45",
                    "\"ssdStreaming\":false", "\"previewDenoise\":false", "H3_x.mp4"] {
            assert!(sach.contains(can), "sổ mất «{can}»: {sach}");
        }
    }

    /// Dòng không phải JSON KHÔNG được ghi nguyên văn — nó có thể là bất cứ thứ gì.
    #[test]
    fn dong_khong_phai_json_khong_ghi_nguyen_van() {
        assert!(!che_giau("prompt bí mật trần trụi").contains("bí mật"));
    }

    /// Ghi rồi đọc lại được, và quá trần thì XOAY chứ không mất dòng mới.
    #[test]
    fn ghi_va_xoay() {
        let san = std::env::temp_dir().join(format!("sky-nhatky-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&san);
        let f = san.join("minimax-h3-2026-08-28.log");
        ghi_vao(&f, "một dòng\n").unwrap();
        assert_eq!(std::fs::read_to_string(&f).unwrap(), "một dòng\n");
        // Bơm quá trần rồi ghi tiếp — file chính phải chỉ còn dòng mới, bản cũ nằm ở .log.1.
        std::fs::write(&f, vec![b'x'; (TRAN_BYTE + 1) as usize]).unwrap();
        ghi_vao(&f, "dòng sau khi xoay\n").unwrap();
        assert_eq!(std::fs::read_to_string(&f).unwrap(), "dòng sau khi xoay\n");
        assert!(f.with_extension("log.1").is_file(), "bản cũ phải được giữ ở .log.1");
        let _ = std::fs::remove_dir_all(&san);
    }
}
