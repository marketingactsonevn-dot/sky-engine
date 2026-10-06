//! THE AI RESULT PATH TO DISK — the current picture is in `docs/WS-RETOUCH-AI.md` §1.
//!
//! =================================================================================================
//! VÌ SAO FILE NÀY TỒN TẠI
//! =================================================================================================
//! Kết quả của tab AI không được chỉ là một blob sống trong RAM của webview — đóng app là mất
//! trắng. Nó hạ cánh ở sân tạm, «Giữ» ghi file THẬT cạnh ảnh gốc, «Bỏ» xoá ngay.
//!
//! Ba luật, và mỗi luật là một hàm dưới đây:
//!
//!   1. **KHÔNG ĐÈ LÊN ẢNH GỐC.** Không bao giờ. Ảnh cưới gốc là tài sản của khách, và ghi đè
//!      là mất dữ liệu KHÔNG HOÀN TÁC ĐƯỢC — không có Undo nào lấy lại được. `keep_in` từ chối
//!      mọi đích trùng nguồn, và nó so bằng đường dẫn ĐÃ CHUẨN HOÁ (canonicalize) chứ không
//!      bằng chuỗi: `/a/b.jpg` và `/a/./b.jpg` là hai chuỗi khác nhau trỏ vào MỘT inode.
//!   2. **FILE TẠM PHẢI CÓ CHỦ.** Sân tạm gắn pid như `cut::staging_dir` (cùng lý do: hai bản
//!      app chạy song song không được dọn sân của nhau). Bấm «Bỏ» là xoá NGAY, không chờ; thoát
//!      app là dọn cả sân.
//!   3. **GHI Ở CUỐI, KHÔNG GHI DỞ DANG.** Ở đây engine đã trả về TRỌN khối bytes rồi ta mới
//!      ghi, nên không có ca «file ảnh dở» — cùng tính chất đã đo ở `sd-cli` (`sdcpp.rs`).
//!
//! =================================================================================================
//! VÌ SAO KHÔNG DÙNG LẠI `cut::stage_caption_png`
//! =================================================================================================
//! Nó là khuôn nhưng KHÔNG dùng lại được nguyên si, vì ba khác biệt:
//!   · nó chỉ nhận PNG (`is_png`), còn engine Retouch trả JPEG (`Session.jpeg`, quality 88);
//!   · sân tạm của nó bị `clear_staged_captions` dọn sạch sau MỖI lô Fast Cut — một tấm AI đang
//!     chờ Đại ca bấm «Giữ» mà nằm chung sân ấy thì biến mất giữa chừng;
//!   · nó nằm trong `cut.rs`, tức vùng của mũi Fast Cut. Retouch không được ghi vào đó.
//!
//! =================================================================================================
//! KHÔNG GATE NÀO CANH BA LỆNH NÀY NGOÀI HAI CÁI SAU — đừng gỡ chúng
//! =================================================================================================
//! `check:cut:ipc` / `check:download:ipc` / `check:minimax:ipc` **chỉ quét workspace của mình**,
//! và tab AI thuộc Retouch nên nằm NGOÀI cả ba. Canh nó là:
//!   · **phép 5 của `check-drop.mjs`** — mọi lệnh Rust mà JS ngoài `src/cut` gọi phải nằm trong
//!     `generate_handler!`. Vết xe đã trả giá: `drag_text` 20/08, `dondep::*` 20/08.
//!   · **`check:ai:vedia`** (`app/scripts/retouch/check-ai-vedia.ts`) — đúng một lệnh ghi file
//!     kết quả, ba lệnh đều có mặt trong `generate_handler!`, đường ghi không bao giờ trùng
//!     đường gốc, và nhánh «Bỏ» có gọi xoá.

use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};

/// Hai byte mở đầu của mọi file JPEG (SOI marker). Engine Retouch trả JPEG ở `Session.jpeg`.
///
/// Kiểm TRƯỚC khi ghi chứ không sau: một khối bytes rỗng hay cụt ghi ra đĩa thành một file
/// `.jpg` mở không được, và người dùng phát hiện ra điều đó vào lúc mở lại album tuần sau —
/// xa chỗ gây lỗi tới mức không ai truy ngược được.
const JPEG_SOI: &[u8] = &[0xFF, 0xD8, 0xFF];

/// Số thứ tự file tạm, để hai lượt vá xong trong cùng một mili giây không đè lên nhau.
static AI_SEQ: AtomicU64 = AtomicU64::new(0);

/// Trần số hậu tố thử khi tìm một tên còn trống. 99 vì hậu tố có hai chữ số (`_AI_01`);
/// chạm trần thì BÁO LỖI CÓ CHỮ chứ không âm thầm đè lên `_AI_99`.
const MAX_HAU_TO: u32 = 99;

/// Khối bytes này có phải một JPEG không.
fn la_jpeg(bytes: &[u8]) -> bool {
    bytes.len() > JPEG_SOI.len() && bytes.starts_with(JPEG_SOI)
}

/// Sân tạm của TIẾN TRÌNH này — cùng phép pid-namespace với `cut::staging_dir`.
///
/// Gắn pid là bắt buộc chứ không phải cẩn thận thừa: thư mục này bị xoá TRỌN lúc thoát app, và
/// một sân dùng chung sẽ để bản app thứ hai xoá mất tấm ảnh mà bản thứ nhất đang chờ Đại ca bấm
/// «Giữ bản này».
pub fn san_tam() -> PathBuf {
    std::env::temp_dir().join(format!("retouch-ai-{}", std::process::id()))
}

/// Ghi một kết quả AI vào `dir`, trả đường dẫn.
///
/// Tách khỏi lệnh để `dir` là tham số: bộ kiểm hạ cánh vào thư mục riêng của nó thay vì vào cái
/// sân mà một bộ kiểm chạy song song đang dọn (cùng lẽ với `cut::stage_png_in`).
fn stage_in(dir: &Path, bytes: &[u8]) -> Result<String, String> {
    if !la_jpeg(bytes) {
        return Err("Kết quả AI không phải ảnh JPEG nên không được ghi.".to_string());
    }
    std::fs::create_dir_all(dir)
        .map_err(|e| format!("Không tạo được sân tạm cho kết quả AI: {e}"))?;
    let path = dir.join(format!(
        "ai-{:06}.jpg",
        AI_SEQ.fetch_add(1, Ordering::Relaxed)
    ));
    std::fs::write(&path, bytes).map_err(|e| format!("Không ghi được kết quả AI: {e}"))?;
    Ok(path.to_string_lossy().into_owned())
}

/// Tên file thật cho kết quả, CẠNH ảnh gốc, KHÔNG BAO GIỜ trùng ảnh gốc.
///
/// `<thư mục gốc>/<tên gốc>_AI_01.jpg`, tăng số tới khi gặp một tên chưa ai chiếm. Trả `Err` khi
/// đã hết chỗ — im lặng đè lên `_AI_99` là đúng cái kiểu mất dữ liệu mà cả file này sinh ra để
/// chặn.
///
/// Hậu tố luôn là `.jpg` chứ không giữ đuôi của ảnh gốc, và đó là lời khai chứ không phải tiện
/// tay: khối bytes engine trả về LÀ JPEG. Một file `.png` chứa JPEG mở được ở Preview nhưng
/// gãy ở mọi thứ đọc theo đuôi.
fn ten_ket_qua(source: &Path) -> Result<PathBuf, String> {
    let dir = source
        .parent()
        .ok_or_else(|| "Ảnh gốc không có thư mục cha nên không biết ghi kết quả vào đâu.".to_string())?;
    let stem = source
        .file_stem()
        .ok_or_else(|| "Ảnh gốc không có tên nên không đặt được tên kết quả.".to_string())?
        .to_string_lossy()
        .into_owned();
    for n in 1..=MAX_HAU_TO {
        let ung_vien = dir.join(format!("{stem}_AI_{n:02}.jpg"));
        if !ung_vien.exists() {
            return Ok(ung_vien);
        }
    }
    Err(format!(
        "Đã có đủ {MAX_HAU_TO} bản AI cạnh ảnh này — dọn bớt rồi thử lại."
    ))
}

/// Ghi một kết quả AI đã hạ cánh xuống sân tạm thành FILE THẬT cạnh ảnh gốc.
///
/// Tách khỏi lệnh để bộ kiểm gọi được với một sân tạm riêng.
///
/// BỐN CỬA, theo thứ tự, và không cửa nào bỏ được:
///   1. `staged` phải nằm trong sân tạm — nó là một chuỗi ĐẾN TỪ WEBVIEW (xem CỬA 1 dưới thân);
///   2. `source` phải tồn tại thật (ghi cạnh một ảnh không có là ghi vào một thư mục tình cờ);
///   3. đích phải là một tên CHƯA ai chiếm (`ten_ket_qua`);
///   4. **đích ≠ nguồn, so bằng đường dẫn đã chuẩn hoá.** Cửa cuối này là lý do tồn tại của cả
///      hàm. `ten_ket_qua` đã không thể trả về chính `source` (nó luôn thêm `_AI_nn`), nhưng
///      một cửa chặn chỉ dựa vào «hàm kia chắc làm đúng» là một cửa chặn sẽ mở ra vào ngày ai
///      đó sửa hàm kia. `check:ai:vedia` bắn phép nghịch đúng vào đây.
fn keep_in(san: &Path, staged: &str, source: &str) -> Result<String, String> {
    let staged_p = PathBuf::from(staged);
    let san_that = san.canonicalize().unwrap_or_else(|_| san.to_path_buf());
    let staged_that = staged_p
        .canonicalize()
        .map_err(|_| "Bản AI tạm không còn trên đĩa — có thể đã bị bỏ rồi.".to_string())?;
    // CỬA 1 — `staged` là một chuỗi ĐẾN TỪ WEBVIEW. Không có dòng này thì một `../../../` biến
    // lệnh này thành lệnh đọc-rồi-xoá một file bất kỳ trên máy VỚI QUYỀN CỦA APP. Cùng bài học
    // `ghep_an_toan` của MiniMax (§N3): ghép đường dẫn phải đi qua đúng MỘT cửa.
    //
    // So bằng đường dẫn ĐÃ CHUẨN HOÁ, không bằng chuỗi thô: `/tmp` trên macOS là symlink của
    // `/private/tmp`, nên so chuỗi thô thì MỌI lời gọi thật đều trượt và tính năng chết câm.
    if !staged_that.starts_with(&san_that) {
        return Err("Đường dẫn bản tạm nằm ngoài sân tạm của app — từ chối.".to_string());
    }

    let source_p = PathBuf::from(source);
    let source_that = source_p
        .canonicalize()
        .map_err(|e| format!("Không tìm thấy ảnh gốc để ghi kết quả cạnh nó: {e}"))?;

    let dich = ten_ket_qua(&source_that)?;

    // CỬA 4 — xem khối chú thích trên. So sau khi đã chuẩn hoá phần THƯ MỤC: `dich` chưa tồn
    // tại nên `canonicalize()` của chính nó luôn `Err`, không dùng được để so.
    if dich == source_that {
        return Err("Đường ghi kết quả trùng ảnh gốc — từ chối để không mất ảnh gốc.".to_string());
    }

    std::fs::copy(&staged_that, &dich)
        .map_err(|e| format!("Không ghi được file kết quả: {e}"))?;
    // Sân tạm hết chủ thì dọn NGAY. Xoá không được không phải lỗi của lượt Giữ: file thật đã
    // nằm trên đĩa rồi, và `clear_in` ở `RunEvent::Exit` quét lại cả sân lượt nữa.
    let _ = std::fs::remove_file(&staged_that);
    Ok(dich.to_string_lossy().into_owned())
}

/// Xoá NGAY một bản tạm. Trả `true` nếu file đã biến mất khỏi đĩa sau lời gọi này.
///
/// «Đã biến mất» chứ không phải «đã xoá được»: bấm Bỏ hai lần, hay bỏ một bản mà lượt trước đã
/// dọn, đều phải là thành công. Một lỗi đỏ cho việc đã-xong-rồi là một lỗi không ai sửa được.
fn discard_in(san: &Path, staged: &str) -> Result<bool, String> {
    let p = PathBuf::from(staged);
    if !p.exists() {
        return Ok(true);
    }
    let san_that = san.canonicalize().unwrap_or_else(|_| san.to_path_buf());
    let that = p
        .canonicalize()
        .map_err(|e| format!("Không đọc được đường dẫn bản tạm: {e}"))?;
    // Cùng cửa với `keep_in` — xem chú thích ở đó. Lệnh «bỏ» KHÔNG được với tay ra ngoài sân
    // của nó: nó là một lệnh XOÁ nhận đường dẫn từ webview.
    if !that.starts_with(&san_that) {
        return Err("Đường dẫn bản tạm nằm ngoài sân tạm của app — từ chối xoá.".to_string());
    }
    std::fs::remove_file(&that).map_err(|e| format!("Không xoá được bản tạm: {e}"))?;
    Ok(true)
}

/// Xoá ảnh tạm do app tạo trong một sân tạm và trả số file đã đi. Không bao giờ là lỗi.
pub fn clear_in(dir: &Path) -> usize {
    let Ok(entries) = std::fs::read_dir(dir) else {
        // Chưa từng hạ cánh gì. Đó là số 0, không phải một lỗi.
        return 0;
    };
    let mut removed = 0;
    for entry in entries.flatten() {
        let path = entry.path();
        let la_jpg = path
            .extension()
            .and_then(|e| e.to_str())
            .is_some_and(|e| e.eq_ignore_ascii_case("jpg"));
        let la_png_sdcpp = path
            .file_name()
            .and_then(|e| e.to_str())
            .is_some_and(|e| e.starts_with("sky-ai-"))
            && path
                .extension()
                .and_then(|e| e.to_str())
                .is_some_and(|e| e.eq_ignore_ascii_case("png"));
        if (la_jpg || la_png_sdcpp) && std::fs::remove_file(&path).is_ok() {
            removed += 1;
        }
    }
    // Chỉ xoá được thư mục khi nó đã rỗng — đúng lưới an toàn muốn có: thứ ta không đặt vào đó
    // thì được để yên cùng thư mục chứa nó.
    let _ = std::fs::remove_dir(dir);
    removed
}

// ─────────────────────────────────────────────────────────────────────────────────────────────────
// BA LỆNH — phải nằm trong `generate_handler!` của `lib.rs` (phép 5 của check-drop canh).
//
// Dọn sân tạm KHÔNG có lệnh riêng: `clear_in` được gọi thẳng từ hook `RunEvent::Exit` bên
// `lib.rs`. Một `#[tauri::command]` mà không dòng JS nào gọi là một cái nút đã hỏng 100 %,
// chỉ khác là chưa ai kịp thất vọng (§N6 luật 6) — nên nó không được đẻ ra.
// ─────────────────────────────────────────────────────────────────────────────────────────────────

/// Hạ cánh một kết quả AI xuống sân tạm. Trả đường dẫn file tạm.
#[tauri::command]
pub fn ai_stage_result(bytes: Vec<u8>) -> Result<String, String> {
    stage_in(&san_tam(), &bytes)
}

/// «Giữ bản này» — ĐÂY LÀ LỆNH DUY NHẤT GHI FILE KẾT QUẢ RA ĐĨA.
///
/// Đúng một lệnh, và `check:ai:vedia` đếm đúng câu đó: hai đường ghi là hai bộ cửa chặn phải
/// nhớ giữ đồng bộ, và cái bị quên sẽ là cái đè lên ảnh cưới của khách.
#[tauri::command]
pub fn ai_keep_result(staged: String, source: String) -> Result<String, String> {
    keep_in(&san_tam(), &staged, &source)
}

/// «Discard» — delete the temporary copy AT ONCE, never waiting for app quit (rule 2 above).
#[tauri::command]
pub fn ai_discard_result(staged: String) -> Result<bool, String> {
    discard_in(&san_tam(), &staged)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn san_thu(ten: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("retouch-ai-test-{}-{ten}", std::process::id()));
        let _ = std::fs::remove_dir_all(&d);
        std::fs::create_dir_all(&d).unwrap();
        d
    }

    fn jpeg_gia() -> Vec<u8> {
        let mut v = vec![0xFF, 0xD8, 0xFF, 0xE0];
        v.extend_from_slice(b"khong-phai-anh-that-nhung-du-header");
        v
    }

    #[test]
    fn tu_choi_khoi_bytes_khong_phai_jpeg() {
        let san = san_thu("khongjpeg");
        assert!(stage_in(&san, b"PNG?").is_err());
        let _ = std::fs::remove_dir_all(&san);
    }

    #[test]
    fn giu_ban_ghi_canh_anh_goc_va_khong_dung_anh_goc() {
        let san = san_thu("giu");
        let goc_dir = san_thu("goc");
        let goc = goc_dir.join("co-dau.jpg");
        std::fs::write(&goc, jpeg_gia()).unwrap();
        let truoc = std::fs::read(&goc).unwrap();

        let staged = stage_in(&san, &jpeg_gia()).unwrap();
        let ra = keep_in(&san, &staged, goc.to_str().unwrap()).unwrap();

        assert!(ra.ends_with("co-dau_AI_01.jpg"), "tên kết quả sai: {ra}");
        assert_ne!(ra, goc.to_string_lossy());
        // The original photo does NOT CHANGE BY A SINGLE BYTE — an acceptance check.
        assert_eq!(truoc, std::fs::read(&goc).unwrap());
        // Bản tạm hết chủ thì đi ngay.
        assert!(!PathBuf::from(&staged).exists());

        // Lượt thứ hai không đè lượt thứ nhất.
        let staged2 = stage_in(&san, &jpeg_gia()).unwrap();
        let ra2 = keep_in(&san, &staged2, goc.to_str().unwrap()).unwrap();
        assert!(ra2.ends_with("co-dau_AI_02.jpg"), "tên kết quả sai: {ra2}");

        let _ = std::fs::remove_dir_all(&san);
        let _ = std::fs::remove_dir_all(&goc_dir);
    }

    #[test]
    fn tu_choi_ban_tam_nam_ngoai_san() {
        let san = san_thu("ngoaisan");
        let ngoai_dir = san_thu("ngoai");
        let ngoai = ngoai_dir.join("la.jpg");
        std::fs::write(&ngoai, jpeg_gia()).unwrap();
        let goc_dir = san_thu("goc2");
        let goc = goc_dir.join("a.jpg");
        std::fs::write(&goc, jpeg_gia()).unwrap();

        assert!(keep_in(&san, ngoai.to_str().unwrap(), goc.to_str().unwrap()).is_err());
        assert!(discard_in(&san, ngoai.to_str().unwrap()).is_err());
        // File ngoài sân còn nguyên — lệnh «bỏ» không được với tay ra ngoài sân của nó.
        assert!(ngoai.exists());

        for d in [&san, &ngoai_dir, &goc_dir] {
            let _ = std::fs::remove_dir_all(d);
        }
    }

    #[test]
    fn bo_hai_lan_van_la_thanh_cong() {
        let san = san_thu("bo2");
        let staged = stage_in(&san, &jpeg_gia()).unwrap();
        assert!(discard_in(&san, &staged).unwrap());
        assert!(discard_in(&san, &staged).unwrap());
        let _ = std::fs::remove_dir_all(&san);
    }

    #[test]
    fn thoat_app_don_ca_jpeg_va_png_sinh_bang_sdcpp() {
        let san = san_thu("don-jpg-png");
        std::fs::write(san.join("ai-000001.jpg"), jpeg_gia()).unwrap();
        std::fs::write(san.join("sky-ai-luot-1.png"), b"png-gia").unwrap();
        std::fs::write(san.join("khong-phai-cua-app.txt"), b"giu-lai").unwrap();

        assert_eq!(clear_in(&san), 2);
        assert!(!san.join("ai-000001.jpg").exists());
        assert!(!san.join("sky-ai-luot-1.png").exists());
        assert!(san.join("khong-phai-cua-app.txt").exists());
        let _ = std::fs::remove_dir_all(&san);
    }
}
