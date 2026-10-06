//! DỌN DẸP DUNG LƯỢNG (20/08) — đo và giải phóng những thư mục app tự sinh ra.
//!
//! ════════════════════════════════════════════════════════════════════════════════════════════
//! DANH SÁCH TUYỆT ĐỐI KHÔNG ĐƯỢC XOÁ — chép nguyên vào đây để không ai phải đi tìm
//! ════════════════════════════════════════════════════════════════════════════════════════════
//!  · Ảnh gốc của người dùng ở BẤT KỲ đâu trên đĩa. App chưa bao giờ xoá file nguồn (lời hứa
//!    ghi ở `useStore.ts`: «file trên đĩa không bị đụng tới», quyết định #3 ngày 01/08) — đừng
//!    để module này là kẻ đầu tiên phá nó.
//!  · `<AppData>/RetouchEngine/presets/`   — preset của người dùng, KỂ CẢ `presets/.lich-su/`
//!    (sổ lịch sử chỉ-ghi-thêm của từng preset, HM-KT-19 — đường quay lại khi lưu đè lỡ tay).
//!  · `<AppData>/RetouchEngine/tuning.json` — bảng núm engine, và `tuning.lich-su.jsonl` cạnh nó
//!    (sổ lịch sử của chính bảng núm, HM-KT-19).
//!  · `<AppData>/RetouchEngine/imported/`  — ảnh GỐC mà preset trỏ tới; `service.py` đã chốt là
//!    CỐ Ý không tự xoá. Ở đây nó chỉ được ĐO và hiện số, nút dọn bị khoá.
//!  · `<AppData>/RetouchEngine/library/`   — kho chung; chỉ dọn bằng `library.sweep` có dry-run
//!    của chính nó, không bao giờ bằng `remove_dir_all`.
//!  · `engine/models/` — 636 MB model AI nằm trong bundle. Không một khoá nào giải ra đường này.
//!  · Thư mục lưu mà người dùng đã chọn (Fast Cut / Download).
//!
//! ════════════════════════════════════════════════════════════════════════════════════════════
//! VÌ SAO `key` LÀ MỘT ENUM ĐÓNG CHỨ KHÔNG PHẢI ĐƯỜNG DẪN TỪ JS
//! ════════════════════════════════════════════════════════════════════════════════════════════
//! `storage_purge` là một lệnh XOÁ ĐỆ QUY. Nhận `path` từ JS là dựng sẵn một `rm -rf` tuỳ ý cho
//! bất cứ mã nào chạy được trong webview. Nên JS chỉ gửi được MỘT TRONG NĂM chuỗi cố định, và
//! mỗi khoá TỰ TÍNH đường dẫn của nó ở phía Rust. Thêm một lớp khoá thứ hai: chỉ xoá thư mục có
//! TÊN khớp mẫu đã biết (`design`, `scene-splitter-*`, `.retouch-download-tmp`) — cùng lệ mà
//! `download::remove_task_dir` đã dùng.
//!
//! Đo dung lượng bằng cách duyệt `read_dir` + `metadata().len()` chứ không gọi `du`: bộ cài
//! Windows đang mở (`docs/BO-CAI-WINDOWS.md`) và `du` không có ở đó.

use std::fs;
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime};

use serde::Serialize;
use tauri::{AppHandle, Manager};

/// Sân tạm của một tiến trình khác đang chạy song song phải được để yên. 24 giờ là ngưỡng an
/// toàn: không một lượt render nào của Fast Cut sống lâu đến thế, nên thư mục già hơn thế chắc
/// chắn là xác của một lần app bị `kill -9` (đường Exit bình thường đã tự dọn).
const STALE_AFTER: Duration = Duration::from_secs(24 * 60 * 60);

/// Một mục trong bảng «Giải phóng dung lượng».
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StorageEntry {
    /// Khoá ổn định — JS đối chiếu để biết hàng nào bấm được, không phải chuỗi hiển thị.
    pub key: String,
    /// Đường dẫn thật, để hiện ra cho người dùng đọc (và mở Finder). Rỗng = không tìm thấy.
    pub path: String,
    pub bytes: u64,
    pub files: u64,
    /// `false` = chỉ đo, nút dọn khoá. Xem danh sách cấm ở đầu file.
    pub removable: bool,
}

/* ────────────────────────────────────────────────────────────────────────────────────────────
   ĐƯỜNG DẪN — mỗi khoá một hàm, không hàm nào nhận tham số từ JS
   ──────────────────────────────────────────────────────────────────────────────────────────── */

/// Thư mục dữ liệu của engine Python. PHẢI khớp `_user_data_dir()` trong `engine/server/service.py`
/// — hai chuỗi này là một hợp đồng, và không có gì báo nếu chúng trôi ra xa nhau.
fn engine_data_dir() -> Option<PathBuf> {
    #[cfg(target_os = "macos")]
    {
        dirs_home().map(|h| h.join("Library/Application Support/RetouchEngine"))
    }
    #[cfg(target_os = "windows")]
    {
        std::env::var_os("APPDATA")
            .map(PathBuf::from)
            .or_else(|| dirs_home().map(|h| h.join("AppData/Roaming")))
            .map(|b| b.join("RetouchEngine"))
    }
    #[cfg(all(not(target_os = "macos"), not(target_os = "windows")))]
    {
        std::env::var_os("XDG_DATA_HOME")
            .map(PathBuf::from)
            .or_else(|| dirs_home().map(|h| h.join(".local/share")))
            .map(|b| b.join("retouch-engine"))
    }
}

fn dirs_home() -> Option<PathBuf> {
    std::env::var_os("HOME")
        .or_else(|| std::env::var_os("USERPROFILE"))
        .map(PathBuf::from)
}

/* ────────────────────────────────────────────────────────────────────────────────────────────
   ĐO
   ──────────────────────────────────────────────────────────────────────────────────────────── */

/// Tổng byte + số file của một cây thư mục. KHÔNG đi theo symlink (`symlink_metadata`): một liên
/// kết trỏ ra ngoài sẽ khiến con số nói dối, và tệ hơn — nếu sau này ai đó dùng chính phép duyệt
/// này để xoá thì nó đi lạc ra khỏi vùng đã chốt.
fn measure(dir: &Path) -> (u64, u64) {
    let mut bytes = 0u64;
    let mut files = 0u64;
    let Ok(entries) = fs::read_dir(dir) else {
        return (0, 0);
    };
    for entry in entries.flatten() {
        let path = entry.path();
        let Ok(meta) = fs::symlink_metadata(&path) else { continue };
        if meta.is_dir() {
            let (b, f) = measure(&path);
            bytes += b;
            files += f;
        } else if meta.is_file() {
            bytes += meta.len();
            files += 1;
        }
    }
    (bytes, files)
}

fn entry_for(key: &str, dir: Option<PathBuf>, removable: bool) -> StorageEntry {
    let Some(dir) = dir else {
        return StorageEntry { key: key.into(), path: String::new(), bytes: 0, files: 0, removable };
    };
    let (bytes, files) = measure(&dir);
    StorageEntry { key: key.into(), path: dir.to_string_lossy().into_owned(), bytes, files, removable }
}

/// Luật «đủ già mới đụng», tách THUẦN để unit test không cần đĩa (24/08). mtime nằm ở tương lai
/// (đồng hồ máy bị chỉnh lùi) → `duration_since` lỗi → CHƯA già: sai về phía giữ lại, không bao
/// giờ về phía xoá một sân đang sống.
fn du_gia_de_don(modified: SystemTime, now: SystemTime) -> bool {
    now.duration_since(modified).is_ok_and(|age| age >= STALE_AFTER)
}

/// Mọi sân tạm `scene-splitter-*` ĐỦ GIÀ trong thư mục tạm của hệ điều hành.
///
/// Lọc theo tuổi là bắt buộc, không phải cẩn thận thừa: tên sân gắn `std::process::id()`, nên một
/// bản app thứ hai đang render có sân của nó nằm ngay cạnh — xoá là giết một lượt render đang
/// chạy (đúng cảnh báo đã ghi ở `cut::staging_dir`).
fn stale_cut_dirs() -> Vec<PathBuf> {
    let mut out = Vec::new();
    let Ok(entries) = fs::read_dir(std::env::temp_dir()) else { return out };
    let now = SystemTime::now();
    for entry in entries.flatten() {
        let path = entry.path();
        // `file_type()` KHÔNG đi theo symlink (khác `path.is_dir()`, vốn stat xuyên link) —
        // một symlink tên `scene-splitter-*` trỏ vào thư mục người dùng mà lọt vào danh sách
        // là `remove_dir_all` đứng ngay trước dữ liệu thật. Vá REL 27/08, có cargo test làm
        // chứng (`symlink_trong_san_tam_bi_bo_qua`); app không bao giờ tự tạo symlink ở đây,
        // nên bỏ qua là an toàn về phía GIỮ.
        if !entry.file_type().is_ok_and(|t| t.is_dir()) {
            continue;
        }
        let name = entry.file_name().to_string_lossy().into_owned();
        // Hai họ sân tạm của app trong temp_dir hệ thống, cùng luật «đủ già mới đụng»:
        // scene-splitter-* (caption/merge của Fast Cut) và retouch-download-convert-* (sân
        // convert vp9→h264 của Download, dời vào đây 20/08 đêm để thư mục Tải về của người
        // dùng không bao giờ chứa file tạm của app).
        if !name.starts_with("scene-splitter-") && !name.starts_with("retouch-download-convert-") {
            continue;
        }
        let Ok(meta) = fs::metadata(&path) else { continue };
        if meta.modified().is_ok_and(|m| du_gia_de_don(m, now)) {
            out.push(path);
        }
    }
    out
}

/// MiniMax preview areas OLD ENOUGH to clean: `temp_dir()/sky-h3-preview/<requestId>/`.
///
/// Mỗi lượt generate có MỘT sân BMP preview riêng do minimax.rs tạo và tự dọn lúc job chốt —
/// sân còn nằm đây là xác của một lần app bị kill giữa render. Cùng luật «đủ già mới đụng»
/// (một lượt render H3 dài nhất cũng không sống nổi 24 giờ) + cùng lá chắn symlink. Vỏ
/// `sky-h3-preview/` được GIỮ. TUYỆT ĐỐI không đụng: kho model (FL2VA/Ref2VA/`.downloads` —
/// `.part` resume được là TIẾN ĐỘ THẬT của một gói 144 GB, xoá nó «hộ» là phá của), video
/// output, media tham chiếu — cargo test `khoa_duoc_don_khong_bao_gio_tro_vao_vung_cam` canh.
fn stale_minimax_dirs() -> Vec<PathBuf> {
    let mut out = Vec::new();
    let Ok(entries) = fs::read_dir(std::env::temp_dir().join("sky-h3-preview")) else { return out };
    let now = SystemTime::now();
    for entry in entries.flatten() {
        let path = entry.path();
        if !entry.file_type().is_ok_and(|t| t.is_dir()) {
            continue;
        }
        let Ok(meta) = fs::metadata(&path) else { continue };
        if meta.modified().is_ok_and(|m| du_gia_de_don(m, now)) {
            out.push(path);
        }
    }
    out
}

/// Các sân con ĐỦ GIÀ trong `.retouch-download-tmp` của thư mục tải về (24/08).
///
/// Lọc tuổi ở đây KHÔNG phải cẩn thận thừa, y hệt lời cảnh báo của `stale_cut_dirs`: thư mục này
/// là sân tạm SỐNG của MỌI lượt tải (`<outputDir>/.retouch-download-tmp/task-<id>`, runItem bên
/// useStore.ts) — bản cũ `remove_dir_all` nguyên gốc từng xoá luôn sân của lượt 2 GB đang chạy,
/// đúng lúc hàng «Download temp folder» hiện số TO nhất (nó đo cả .part đang lớn dần). Chỉ trả
/// về THƯ MỤC con: `execute_purge` dọn bằng `remove_dir_all` và `measure` đếm bằng `read_dir`,
/// một file trần lạc vào đây sẽ làm hai phép lệch nhau. Vỏ `.retouch-download-tmp` được GIỮ —
/// runItem tự tạo lại sân task khi cần.
fn stale_download_dirs(base: &Path) -> Vec<PathBuf> {
    let mut out = Vec::new();
    let Ok(entries) = fs::read_dir(base.join(".retouch-download-tmp")) else { return out };
    let now = SystemTime::now();
    for entry in entries.flatten() {
        let path = entry.path();
        // Cùng lá chắn symlink với `stale_cut_dirs` (REL 27/08): sân `task-<id>` do app tạo
        // không bao giờ là symlink, còn một symlink lạ trỏ ra ngoài mà lọt vào danh sách thì
        // `execute_purge` (`remove_dir_all`) và `measure` (đi xuyên link khi đếm) sẽ nói về
        // hai thứ khác nhau — và thứ bị xoá có thể là của người dùng.
        if !entry.file_type().is_ok_and(|t| t.is_dir()) {
            continue;
        }
        let Ok(meta) = fs::metadata(&path) else { continue };
        if meta.modified().is_ok_and(|m| du_gia_de_don(m, now)) {
            out.push(path);
        }
    }
    out
}

/// Bảng dung lượng. Chạy LƯỜI ở phía JS (chỉ khi thẻ được mở) — nó duyệt vài cây thư mục.
///
/// **`async` + spawn_blocking, không phải trang trí** — cùng bài học `probe_source` bên cut.rs:
/// một `#[tauri::command]` không `async` chạy trên chính luồng của webview, mà `measure()` lstat
/// TỪNG file của webviewCache (cache WebKit chạy lâu là 10k-100k file) — mở thẻ «Giải phóng dung
/// lượng» là cửa sổ đứng hình 0,5-5s (audit 20/08).
#[tauri::command]
pub async fn storage_report(
    app: AppHandle,
    output_dir: Option<String>,
) -> Result<Vec<StorageEntry>, String> {
    tauri::async_runtime::spawn_blocking(move || storage_report_blocking(&app, output_dir))
        .await
        .map_err(|e| format!("The storage report could not run: {e}"))?
}

fn storage_report_blocking(
    app: &AppHandle,
    output_dir: Option<String>,
) -> Result<Vec<StorageEntry>, String> {
    let engine = engine_data_dir();
    let mut out = vec![
        // Lớp design PNG tạm cho lúc xuất. `Jobs._sweep_design` chỉ xoá file được LIỆT KÊ trong
        // payload của job vừa chạy, nên file mồ côi (job chết giữa chừng, harness thử nghiệm)
        // không ai dọn — đo 19/08: 4,9 MB toàn file của ngày 02/08 còn nguyên.
        entry_for("engineDesign", engine.as_ref().map(|d| d.join("design")), true),
        // Ảnh nhập: CHỈ ĐO. Xem danh sách cấm ở đầu file.
        entry_for("engineImported", engine.as_ref().map(|d| d.join("imported")), false),
        entry_for("enginePresets", engine.as_ref().map(|d| d.join("presets")), false),
        entry_for("engineLibrary", engine.as_ref().map(|d| d.join("library")), false),
        // Cache của webview nhúng — không phải app ghi, nhưng app chịu dung lượng.
        entry_for("webviewCache", app.path().app_cache_dir().ok(), true),
    ];

    let mut bytes = 0u64;
    let mut files = 0u64;
    let dirs = stale_cut_dirs();
    for d in &dirs {
        let (b, f) = measure(d);
        bytes += b;
        files += f;
    }
    out.push(StorageEntry {
        key: "cutStaging".into(),
        path: std::env::temp_dir().to_string_lossy().into_owned(),
        bytes,
        files,
        removable: true,
    });

    // Sân preview MiniMax mồ côi — chỉ ĐO đúng tập mà nút Free sẽ xoá (bất
    // biến «đo một nơi dọn một nẻo là nói dối»): sân TƯƠI của lượt render đang chạy không vào
    // số, hàng hiện 0 và nút tự mờ. Số này KHÔNG BAO GIỜ là byte của kho model.
    let mut bytes = 0u64;
    let mut files = 0u64;
    for d in stale_minimax_dirs() {
        let (b, f) = measure(&d);
        bytes += b;
        files += f;
    }
    out.push(StorageEntry {
        key: "minimaxTemp".into(),
        path: std::env::temp_dir().join("sky-h3-preview").to_string_lossy().into_owned(),
        bytes,
        files,
        removable: true,
    });

    // `.retouch-download-tmp` TRONG thư mục tải về KHÔNG phải di tích (sửa lời 24/08 — chú thích
    // cũ nói thế và nói SAI): nó là sân tạm SỐNG của mọi lượt tải, `task-<id>` cho từng mục
    // (runItem bên useStore.ts); audit 20/08 đêm chỉ dời sân CONVERT vào temp_dir hệ thống, chưa
    // bao giờ dời sân task. Vì vậy hàng này chỉ ĐO các sân con ĐỦ GIÀ — đúng tập mà nút Free sẽ
    // xoá (bất biến audit 20/08 «đo một nơi dọn một nẻo là nói dối»); hệ quả dễ chịu: đang tải
    // dở thì sân tươi không vào số, hàng hiện 0 byte và nút dọn tự mờ thay vì mời bấm đúng lúc
    // nguy hiểm nhất. base ưu tiên thư mục người dùng đã chọn (JS truyền xuống), rơi về Downloads.
    let base = output_dir
        .map(PathBuf::from)
        .or_else(|| app.path().download_dir().ok());
    if let Some(base) = base {
        let mut bytes = 0u64;
        let mut files = 0u64;
        for d in stale_download_dirs(&base) {
            let (b, f) = measure(&d);
            bytes += b;
            files += f;
        }
        out.push(StorageEntry {
            key: "downloadTemp".into(),
            path: base.join(".retouch-download-tmp").to_string_lossy().into_owned(),
            bytes,
            files,
            removable: true,
        });
    }
    Ok(out)
}

/* ────────────────────────────────────────────────────────────────────────────────────────────
   XOÁ
   ──────────────────────────────────────────────────────────────────────────────────────────── */

/// Xoá NỘI DUNG một thư mục nhưng giữ chính nó — engine đang chạy có thể mở lại `design/` bất cứ
/// lúc nào, và `_design_dir()` từng giết luồng worker ngày 03/08 vì `mkdir` trong bundle chỉ-đọc.
/// Giữ vỏ thư mục là không tạo lại cơ hội đó.
fn empty_dir(dir: &Path) {
    let Ok(entries) = fs::read_dir(dir) else { return };
    for entry in entries.flatten() {
        let path = entry.path();
        let Ok(meta) = fs::symlink_metadata(&path) else { continue };
        if meta.is_dir() {
            let _ = fs::remove_dir_all(&path);
        } else {
            let _ = fs::remove_file(&path);
        }
    }
}

/// Mục tiêu xoá ĐÃ GIẢI TỪ KHOÁ — bước «khoá → đường dẫn» tách khỏi bước «xoá» để test được
/// bằng chính mã sản xuất: hai phép thử cũ chỉ so literal với literal nên một nhánh match mới
/// giải cẩu thả vào `presets/` sẽ đi qua mọi gate mà không một đèn nào đỏ (audit 20/08).
enum PurgeTarget {
    /// Xoá NỘI DUNG, giữ vỏ thư mục — xem `empty_dir` vì sao vỏ phải sống.
    EmptyDir(PathBuf),
    /// Xoá nguyên TỪNG thư mục trong danh sách (các sân đủ già: `scene-splitter-*` /
    /// `retouch-download-convert-*` của cutStaging, `task-<id>` của downloadTemp).
    /// Biến thể `RemoveDir` (xoá nguyên MỘT thư mục) đã bỏ 24/08: người dùng cuối của nó là
    /// downloadTemp, mà xoá nguyên `.retouch-download-tmp` là giết lượt tải đang chạy.
    RemoveDirs(Vec<PathBuf>),
}

/// Giải một khoá thành mục tiêu xoá. THUẦN — không `AppHandle`, không đụng đĩa (trừ
/// `stale_cut_dirs`/`stale_download_dirs` phải đọc thư mục tạm để biết sân nào đủ già). Mọi
/// luật an toàn của từng khoá sống ở đây, và unit test đi qua ĐÚNG hàm này.
fn resolve_purge_target(
    key: &str,
    engine: Option<PathBuf>,
    cache_dir: Option<PathBuf>,
    download_base: Option<PathBuf>,
) -> Result<PurgeTarget, String> {
    match key {
        "engineDesign" => {
            let dir = engine
                .map(|d| d.join("design"))
                .ok_or("không tìm được thư mục dữ liệu engine")?;
            // Chốt tên: chỉ chấp nhận thư mục TÊN `design`. Thừa? Không — nó là thứ chặn một lần
            // sửa `engine_data_dir()` cẩu thả trong tương lai biến hàm này thành máy xoá bừa.
            if dir.file_name().and_then(|n| n.to_str()) != Some("design") {
                return Err("đường dẫn không khớp mẫu đã chốt".into());
            }
            Ok(PurgeTarget::EmptyDir(dir))
        }
        "webviewCache" => cache_dir
            .map(PurgeTarget::EmptyDir)
            .ok_or_else(|| "không tìm được thư mục cache của webview".to_string()),
        "cutStaging" => Ok(PurgeTarget::RemoveDirs(stale_cut_dirs())),
        // MiniMax: CHỈ sân preview mồ côi trong temp_dir hệ thống. Kho model/`.downloads` (tiến
        // độ resume 144 GB) và video output KHÔNG có đường nào giải ra từ khoá này — xem doc
        // `stale_minimax_dirs` + test vùng cấm.
        "minimaxTemp" => Ok(PurgeTarget::RemoveDirs(stale_minimax_dirs())),
        "downloadTemp" => {
            let base = download_base.ok_or("không biết thư mục tải về")?;
            // Chỉ các sân CON ĐỦ GIÀ của một tên cố định — `base` tự nó không bao giờ bị xoá,
            // và sân `task-<id>` của lượt tải ĐANG CHẠY cũng vậy (24/08): bản cũ RemoveDir
            // nguyên thư mục từng giết lượt tải dở, xem doc `stale_download_dirs`.
            Ok(PurgeTarget::RemoveDirs(stale_download_dirs(&base)))
        }
        // Bốn khoá chỉ-đo rơi vào đây cùng mọi chuỗi lạ: một câu Err đọc được, không phải im lặng.
        other => Err(format!("khoá không dọn được: {other}")),
    }
}

/// Thi hành một mục tiêu xoá. Trả về SỐ BYTE THẬT SỰ MẤT ĐI: đo trước, xoá, đo lại rồi trừ —
/// không tin phép trừ suông, vì file đang bị engine mở khoá thì `remove_file` thất bại trong
/// im lặng và một con số bịa còn tệ hơn không có con số nào.
fn execute_purge(target: PurgeTarget) -> u64 {
    match target {
        PurgeTarget::EmptyDir(dir) => purge_measured(&dir, empty_dir),
        PurgeTarget::RemoveDirs(dirs) => {
            let mut freed = 0u64;
            for d in dirs {
                let (before, _) = measure(&d);
                let _ = fs::remove_dir_all(&d);
                let (after, _) = measure(&d);
                freed += before.saturating_sub(after);
            }
            freed
        }
    }
}

/// Giải phóng một mục.
///
/// `output_dir` CHỈ dùng cho khoá `downloadTemp`, và chỉ để nối thêm ĐÚNG MỘT tên cố định
/// `.retouch-download-tmp` — không có đường nào để JS chỉ định thư mục cần xoá.
///
/// `async` + spawn_blocking cùng lý do `storage_report`: nhánh cutStaging `remove_dir_all` các
/// sân chứa MẢNH MERGE là video nhiều GB — chạy sync là cửa sổ đơ trọn thời gian xoá.
#[tauri::command]
pub async fn storage_purge(app: AppHandle, key: String, output_dir: Option<String>) -> Result<u64, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let target = resolve_purge_target(
            &key,
            engine_data_dir(),
            app.path().app_cache_dir().ok(),
            output_dir.map(PathBuf::from).or_else(|| app.path().download_dir().ok()),
        )?;
        Ok(execute_purge(target))
    })
    .await
    .map_err(|e| format!("The purge could not run: {e}"))?
}

fn purge_measured(dir: &Path, run: impl Fn(&Path)) -> u64 {
    let (before, _) = measure(dir);
    run(dir);
    let (after, _) = measure(dir);
    before.saturating_sub(after)
}

/* ────────────────────────────────────────────────────────────────────────────────────────────
   PHÉP THỬ
   ──────────────────────────────────────────────────────────────────────────────────────────── */

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::UNIX_EPOCH;

    /// ĐỐI CHỨNG ÂM (luật lưới kiểm của kho: một phép thử không thể trượt thì tệ hơn không có) — và
    /// lần này qua ĐÚNG mã sản xuất: hai phép thử cũ chỉ so literal với literal, thêm một nhánh
    /// match giải ra `presets/` thì chúng vẫn xanh (audit 20/08). Giờ `resolve_purge_target` là
    /// hàm thuần, mọi khoá dọn được phải giải ra NGOÀI bốn vùng cấm của cây engine.
    #[test]
    fn khoa_duoc_don_khong_bao_gio_tro_vao_vung_cam() {
        let engine = PathBuf::from("/tmp/dondep-test-engine-root");
        let cache = PathBuf::from("/tmp/dondep-test-cache");
        let base = PathBuf::from("/tmp/dondep-test-downloads");
        const CAM: [&str; 4] = ["presets", "imported", "library", "models"];

        for key in ["engineDesign", "webviewCache", "cutStaging", "downloadTemp", "minimaxTemp"] {
            let target = resolve_purge_target(
                key,
                Some(engine.clone()),
                Some(cache.clone()),
                Some(base.clone()),
            )
            .unwrap_or_else(|e| panic!("khoá dọn được {key} phải giải ra mục tiêu, được: {e}"));
            let duong: Vec<PathBuf> = match target {
                PurgeTarget::EmptyDir(d) => vec![d],
                PurgeTarget::RemoveDirs(ds) => ds,
            };
            for d in &duong {
                assert_ne!(d, &engine, "khoá {key} giải ra CHÍNH gốc engine — xoá cả cây");
                for cam in CAM {
                    assert!(
                        !d.starts_with(engine.join(cam)),
                        "khoá {key} giải vào vùng cấm {cam}: {d:?} — xem danh sách đầu dondep.rs"
                    );
                }
            }
        }
    }

    /// PHÉP ÂM: khoá minimaxTemp không bao giờ giải ra kho model MiniMax —
    /// dựng một kho GIẢ đầy «file final» + `.downloads/*.part` ngay trên đĩa, rồi chứng minh mọi
    /// ứng viên xoá đều nằm TRONG temp_dir()/sky-h3-preview và KHÔNG ứng viên nào chạm kho.
    #[test]
    fn minimax_temp_khong_cham_kho_model() {
        let kho = std::env::temp_dir().join(format!("dondep-minimax-kho-{}", std::process::id()));
        fs::create_dir_all(kho.join("FL2VA/vae")).unwrap();
        fs::write(kho.join("FL2VA/vae/final.safetensors"), b"weights").unwrap();
        fs::create_dir_all(kho.join(".downloads/Ref2VA")).unwrap();
        fs::write(kho.join(".downloads/Ref2VA/shard.part"), b"resume-duoc").unwrap();

        let target = resolve_purge_target("minimaxTemp", None, None, None).unwrap();
        let san = std::env::temp_dir().join("sky-h3-preview");
        match target {
            PurgeTarget::RemoveDirs(ds) => {
                for d in &ds {
                    assert!(d.starts_with(&san), "ứng viên xoá lạc ra ngoài sân preview: {d:?}");
                    assert!(!d.starts_with(&kho), "ứng viên xoá chạm kho model: {d:?}");
                }
            }
            PurgeTarget::EmptyDir(_) => panic!("minimaxTemp phải là RemoveDirs các sân đủ già"),
        }
        // Kho giả còn nguyên từng file — không một nhánh đo/giải nào đụng vào nó.
        assert!(kho.join("FL2VA/vae/final.safetensors").is_file());
        assert!(kho.join(".downloads/Ref2VA/shard.part").is_file());
        let _ = fs::remove_dir_all(&kho);
    }

    /// Sân preview TƯƠI (job có thể đang chạy) phải được ĐỂ YÊN; sân đủ già mới vào danh sách.
    #[test]
    fn minimax_temp_chi_don_san_du_gia() {
        let san = std::env::temp_dir().join("sky-h3-preview");
        let tuoi = san.join(format!("test-tuoi-{}", std::process::id()));
        fs::create_dir_all(&tuoi).unwrap();
        let ds = stale_minimax_dirs();
        assert!(!ds.contains(&tuoi), "sân preview vừa tạo (job có thể đang sống) không được vào danh sách xoá");
        let _ = fs::remove_dir_all(&tuoi);
    }

    /// Khoá lạ VÀ các khoá chỉ-đo đều phải bật Err — qua chính `resolve_purge_target`, không
    /// phải một mảng chép tay: `engineImported`/`enginePresets`/`engineLibrary` có mặt trong
    /// bảng đo nhưng tuyệt đối không được lọt vào máy xoá.
    #[test]
    fn khoa_la_va_khoa_chi_do_tra_err() {
        let engine = PathBuf::from("/tmp/dondep-test-engine-root");
        for la in ["", "presets", "../../..", "/", "engineImported", "enginePresets", "engineLibrary"] {
            let ket_qua = resolve_purge_target(
                la,
                Some(engine.clone()),
                Some(PathBuf::from("/tmp/dondep-test-cache")),
                Some(PathBuf::from("/tmp/dondep-test-downloads")),
            );
            assert!(ket_qua.is_err(), "khoá {la:?} phải bị bác, không được giải ra mục tiêu xoá");
        }
    }

    /// KHÓI THẬT cho engineDesign, chạy trọn đường «khoá → mục tiêu → xoá» bằng mã sản xuất
    /// trên một cây engine giả trong tempdir (AppHandle không dựng được trong unit test, nhưng
    /// từ sau lần tách 20/08 nó chỉ còn cấp mấy PathBuf — thay bằng gốc giả là đủ trung thực).
    #[test]
    fn purge_engine_design_don_dung_va_khong_dung_presets() {
        let root = std::env::temp_dir().join(format!("dondep-purge-test-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        fs::create_dir_all(root.join("design")).unwrap();
        fs::create_dir_all(root.join("presets")).unwrap();
        fs::write(root.join("design/a.png"), vec![0u8; 100]).unwrap();
        fs::write(root.join("presets/p.json"), b"{}").unwrap();

        let target = resolve_purge_target("engineDesign", Some(root.clone()), None, None).unwrap();
        let freed = execute_purge(target);

        assert_eq!(freed, 100, "số byte báo về phải là số THẬT SỰ mất đi");
        assert!(root.join("design").is_dir(), "empty_dir phải GIỮ vỏ design/ — engine còn mở lại nó");
        assert!(
            root.join("presets/p.json").is_file(),
            "presets là vùng cấm — không được mất một byte nào"
        );
        let _ = fs::remove_dir_all(&root);
    }

    /// KHÓI THẬT cho downloadTemp (viết lại 24/08 — bản cũ của phép thử này CHỨNG NHẬN đúng cái
    /// bug): `.retouch-download-tmp` là sân tạm SỐNG của mọi lượt tải (`<outputDir>/…/task-<id>`,
    /// runItem bên useStore.ts), nên sân TƯƠI của lượt đang chạy phải SỐNG SÓT qua nút dọn —
    /// cùng luật đủ-già 24 h mà cutStaging đã dùng, cùng lý do (xoá là giết một lượt đang chạy).
    /// Sân đủ già (xác của một lần kill -9) thì bay; file người dùng cạnh đó không được đụng.
    #[test]
    fn purge_download_temp_khong_dung_file_nguoi_dung() {
        let base = std::env::temp_dir().join(format!("dondep-dl-test-{}", std::process::id()));
        let _ = fs::remove_dir_all(&base);
        // Sân TƯƠI — một lượt tải 2 GB đang chạy, .part đang lớn dần.
        fs::create_dir_all(base.join(".retouch-download-tmp/task-abc")).unwrap();
        fs::write(base.join(".retouch-download-tmp/task-abc/piece.part"), vec![0u8; 64]).unwrap();
        // Sân ĐỦ GIÀ — xác 3 ngày tuổi của một lần app bị kill -9.
        let gia = base.join(".retouch-download-tmp/task-cu");
        fs::create_dir_all(&gia).unwrap();
        fs::write(gia.join("xac.part"), vec![0u8; 48]).unwrap();
        let ba_ngay_truoc = SystemTime::now() - Duration::from_secs(3 * 24 * 60 * 60);
        // Lùi mtime của CẢ thư mục lẫn file bên trong (measure đếm file, lọc tuổi soi thư mục).
        fs::File::open(&gia).unwrap().set_modified(ba_ngay_truoc).unwrap();
        fs::write(base.join("video của tôi.mp4"), vec![0u8; 32]).unwrap();

        let target = resolve_purge_target("downloadTemp", None, None, Some(base.clone())).unwrap();
        let freed = execute_purge(target);

        assert_eq!(freed, 48, "chỉ sân đủ già được dọn — 64 byte của lượt đang chạy phải còn");
        assert!(
            base.join(".retouch-download-tmp/task-abc/piece.part").is_file(),
            "sân của lượt tải ĐANG CHẠY phải sống sót — xoá nó là giết lượt tải sau khi đã kéo gần hết file"
        );
        assert!(!gia.exists(), "xác đủ già phải bay nguyên thư mục");
        assert!(base.join("video của tôi.mp4").is_file(), "file người dùng cạnh đó phải còn nguyên");

        // Gọi lại ngay: sân tươi vẫn còn đó nhưng chưa đủ già → 0 byte, không lỗi — nút dọn
        // bấm hai lần không được nổ, và không được «lần hai thì xoá nốt».
        let target = resolve_purge_target("downloadTemp", None, None, Some(base.clone())).unwrap();
        assert_eq!(execute_purge(target), 0);
        assert!(base.join(".retouch-download-tmp/task-abc").is_dir());
        let _ = fs::remove_dir_all(&base);
    }

    /// Luật tuổi tách thành hàm THUẦN nên thử được không cần đĩa — cả hai chiều, và cả ca đồng
    /// hồ máy bị chỉnh lùi (mtime ở tương lai → duration_since lỗi → coi là CHƯA già: an toàn
    /// về phía giữ lại, cùng chiều với stale_cut_dirs từ trước).
    #[test]
    fn du_gia_de_don_hai_chieu() {
        let now = UNIX_EPOCH + Duration::from_secs(100 * 24 * 60 * 60);
        assert!(du_gia_de_don(now - STALE_AFTER, now), "đúng ngưỡng 24 h là đủ già");
        assert!(du_gia_de_don(now - STALE_AFTER - Duration::from_secs(1), now));
        assert!(!du_gia_de_don(now - STALE_AFTER + Duration::from_secs(1), now), "non một giây là chưa già");
        assert!(!du_gia_de_don(now, now), "vừa sinh ra thì chưa già");
        assert!(!du_gia_de_don(now + Duration::from_secs(60), now), "mtime tương lai → giữ lại, không dọn");
    }

    /// REL 27/08 — SYMLINK KHÔNG BAO GIỜ VÀO DANH SÁCH DỌN. `path.is_dir()` cũ stat XUYÊN
    /// link: một symlink `task-evil` trong `.retouch-download-tmp` trỏ vào thư mục ảnh gốc
    /// của khách (mtime đích đủ già) là `remove_dir_all` đứng ngay trước dữ liệu thật.
    /// App không bao giờ tự tạo symlink trong sân tạm — bỏ qua là an toàn về phía GIỮ.
    #[cfg(unix)]
    #[test]
    fn symlink_trong_san_tam_bi_bo_qua() {
        let root = std::env::temp_dir().join(format!("dondep-syml-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        let anh = root.join("anh-goc-cua-khach");
        fs::create_dir_all(&anh).unwrap();
        fs::write(anh.join("cuoi.jpg"), vec![0u8; 77]).unwrap();
        let base = root.join("downloads");
        fs::create_dir_all(base.join(".retouch-download-tmp")).unwrap();
        std::os::unix::fs::symlink(&anh, base.join(".retouch-download-tmp/task-evil")).unwrap();
        let gia = SystemTime::now() - Duration::from_secs(3 * 24 * 60 * 60);
        fs::File::open(&anh).unwrap().set_modified(gia).unwrap();

        let ds = stale_download_dirs(&base);
        assert!(ds.is_empty(), "symlink trỏ ra ngoài phải bị BỎ QUA, được: {ds:?}");
        let target = resolve_purge_target("downloadTemp", None, None, Some(base.clone())).unwrap();
        assert_eq!(execute_purge(target), 0, "không có gì hợp lệ để dọn thì phải dọn 0 byte");
        assert!(anh.join("cuoi.jpg").is_file(), "ảnh gốc của khách phải NGUYÊN VẸN sau purge");
        let _ = fs::remove_dir_all(&root);
    }

    /// Cùng lá chắn cho cutStaging: symlink tên `scene-splitter-*` nằm ngay trong temp_dir
    /// HỆ THỐNG (chỗ `stale_cut_dirs` quét thật) không được lọt vào danh sách, dù đích đủ già.
    #[cfg(unix)]
    #[test]
    fn symlink_scene_splitter_khong_vao_danh_sach_cut() {
        let root = std::env::temp_dir().join(format!("dondep-cutlink-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        let dich = root.join("du-lieu-that");
        fs::create_dir_all(&dich).unwrap();
        fs::write(dich.join("giu.bin"), vec![0u8; 9]).unwrap();
        let gia = SystemTime::now() - Duration::from_secs(3 * 24 * 60 * 60);
        fs::File::open(&dich).unwrap().set_modified(gia).unwrap();
        let link = std::env::temp_dir()
            .join(format!("scene-splitter-dondep-test-{}", std::process::id()));
        let _ = fs::remove_file(&link);
        std::os::unix::fs::symlink(&dich, &link).unwrap();

        let ds = stale_cut_dirs();
        assert!(!ds.contains(&link), "symlink scene-splitter-* phải bị bỏ qua: {ds:?}");
        let _ = fs::remove_file(&link);
        let _ = fs::remove_dir_all(&root);
    }

    /// «ĐO» KHÔNG BAO GIỜ LÀ «XOÁ» — mọi viên gạch mà `storage_report` dùng (`measure` +
    /// `stale_*`) phải để nguyên TỪNG file, kể cả sân đủ già vừa bị điểm danh: điểm danh là
    /// việc của report, bay hay không là việc của purge, và chỉ purge.
    #[test]
    fn do_va_liet_ke_khong_xoa_gi() {
        let base = std::env::temp_dir().join(format!("dondep-dry-{}", std::process::id()));
        let _ = fs::remove_dir_all(&base);
        let gia_dir = base.join(".retouch-download-tmp/task-gia");
        fs::create_dir_all(&gia_dir).unwrap();
        fs::write(gia_dir.join("xac.part"), vec![0u8; 40]).unwrap();
        let gia = SystemTime::now() - Duration::from_secs(3 * 24 * 60 * 60);
        fs::File::open(&gia_dir).unwrap().set_modified(gia).unwrap();
        fs::write(base.join("cua-nguoi-dung.mp4"), vec![0u8; 5]).unwrap();

        let ds = stale_download_dirs(&base);
        assert_eq!(ds.len(), 1, "sân đủ già phải được ĐIỂM DANH: {ds:?}");
        let (b, f) = measure(&base);
        assert_eq!((b, f), (45, 2), "đo phải thấy đủ cả hai file");
        // Sau đo + liệt kê: không một byte nào rời đĩa.
        assert!(gia_dir.join("xac.part").is_file(), "report đã XOÁ sân già — đo một nơi dọn một nẻo");
        assert!(base.join("cua-nguoi-dung.mp4").is_file(), "report đụng file người dùng");
        let _ = fs::remove_dir_all(&base);
    }

    /// ĐƯỜNG DẪN THIẾU / DỊ DẠNG → FAIL SAFE, KHÔNG NỞ PHẠM VI: thiếu gốc là `Err` (không
    /// «đoán» một gốc khác), còn base dị dạng thì mục tiêu — nếu có — vẫn bị đóng đinh dưới
    /// đúng MỘT tên cố định `.retouch-download-tmp` của chính base ấy.
    #[test]
    fn thieu_hoac_di_dang_fail_safe_khong_no_pham_vi() {
        assert!(resolve_purge_target("engineDesign", None, None, None).is_err());
        assert!(resolve_purge_target("webviewCache", None, None, None).is_err());
        assert!(resolve_purge_target("downloadTemp", None, None, None).is_err());
        // Gốc engine bị giải sang một tên KHÁC `design` (một sửa `engine_data_dir` cẩu thả
        // trong tương lai) — chốt tên phải chặn, xem chú thích trong `resolve_purge_target`.
        for base in ["", "..", "../..", "/khong-ton-tai-dondep-xyz"] {
            match resolve_purge_target("downloadTemp", None, None, Some(PathBuf::from(base))) {
                Ok(PurgeTarget::RemoveDirs(ds)) => {
                    let chuan = PathBuf::from(base).join(".retouch-download-tmp");
                    for d in &ds {
                        assert!(d.starts_with(&chuan), "mục tiêu {d:?} trèo ra ngoài {chuan:?}");
                    }
                    assert!(ds.is_empty(), "base dị dạng {base:?} không được đẻ ra mục tiêu: {ds:?}");
                }
                Ok(_) => panic!("downloadTemp phải là RemoveDirs"),
                Err(_) => {}
            }
        }
    }

    /// WHITELIST DƯƠNG (REL 27/08) — mạnh hơn danh sách cấm: MỌI mục tiêu giải được phải nằm
    /// TRONG đúng một của BỐN gốc cho phép. Models, LUT, project người dùng, installer assets,
    /// session… không cần liệt kê từng cái nữa — cái gì ngoài bốn gốc là tự khắc bị bắt.
    #[test]
    fn moi_muc_tieu_nam_trong_goc_cho_phep() {
        let engine = PathBuf::from("/tmp/dondep-wl-engine");
        let cache = PathBuf::from("/tmp/dondep-wl-cache");
        let base = PathBuf::from("/tmp/dondep-wl-dl");
        let goc_ok = [
            engine.join("design"),
            cache.clone(),
            std::env::temp_dir(),
            base.join(".retouch-download-tmp"),
        ];
        for key in ["engineDesign", "webviewCache", "cutStaging", "downloadTemp"] {
            let target = resolve_purge_target(
                key,
                Some(engine.clone()),
                Some(cache.clone()),
                Some(base.clone()),
            )
            .unwrap_or_else(|e| panic!("khoá {key} phải giải được: {e}"));
            let duong: Vec<PathBuf> = match target {
                PurgeTarget::EmptyDir(d) => vec![d],
                PurgeTarget::RemoveDirs(ds) => ds,
            };
            for d in &duong {
                assert!(
                    goc_ok.iter().any(|g| d.starts_with(g)),
                    "khoá {key} giải ra NGOÀI bốn gốc cho phép: {d:?}"
                );
            }
        }
    }

    /// LỖI GIỮA CHỪNG KHÔNG XOÁ LỐ: một đường trong danh sách đã biến mất (lượt tải tự dọn
    /// xong trước khi purge chạy tới) — mục đó phải góp 0 byte, các mục sau vẫn được dọn, và
    /// file NGOÀI danh sách tuyệt đối không bị vạ lây.
    #[test]
    fn loi_giua_chung_khong_xoa_lo() {
        let root = std::env::temp_dir().join(format!("dondep-midfail-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        let mat = root.join("da-bien-mat");            // KHÔNG tạo — remove_dir_all sẽ lỗi
        let b = root.join("b");
        fs::create_dir_all(&b).unwrap();
        fs::write(b.join("x.bin"), vec![0u8; 10]).unwrap();
        fs::write(root.join("giu.txt"), vec![0u8; 3]).unwrap();

        let freed = execute_purge(PurgeTarget::RemoveDirs(vec![mat.clone(), b.clone()]));
        assert_eq!(freed, 10, "chỉ được tính byte THẬT SỰ mất; mục lỗi góp 0");
        assert!(!b.exists(), "mục sau mục lỗi vẫn phải được dọn");
        assert!(root.join("giu.txt").is_file(), "file ngoài danh sách bị vạ lây");
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn measure_dem_dung_byte_va_file() {
        let dir = std::env::temp_dir().join(format!("dondep-test-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(dir.join("con")).unwrap();
        fs::write(dir.join("a.bin"), vec![0u8; 1000]).unwrap();
        fs::write(dir.join("con/b.bin"), vec![0u8; 24]).unwrap();
        assert_eq!(measure(&dir), (1024, 2));
        empty_dir(&dir);
        assert_eq!(measure(&dir), (0, 0));
        assert!(dir.is_dir(), "empty_dir phải GIỮ vỏ thư mục");
        let _ = fs::remove_dir_all(&dir);
    }
}
