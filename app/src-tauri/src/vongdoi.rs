//! VÒNG ĐỜI VỎ APP (22/08) — những việc «quanh» engine mà không phải spawn nó: hỏi trước khi
//! thoát, menu ⌘Q đi đúng cửa, log sớm của engine, dấu build, gom log gửi dev, mở bộ cài Python.
//!
//! Tách khỏi `lib.rs` vì lib.rs là chỗ spawn/đọc stdout — một file 600 dòng đã đủ việc. Mọi hàm
//! ở đây hoặc THUẦN (có test), hoặc là lệnh IPC mỏng gọi hàm thuần.
//!
//! =================================================================================================
//! BA BUG CỦA ĐỢT RÀ SOÁT 21/08 MÀ FILE NÀY TRẢ
//! =================================================================================================
//! SH-01 — nút đỏ đóng cửa sổ giữa lô xuất: `flushOnClose.ts` từng `destroy()` cửa sổ TRƯỚC, rồi
//!   `RunEvent::ExitRequested` mới hỏi «Thoát / Ở lại» — mà ExitRequested(code None) chỉ phát SAU
//!   khi cửa sổ cuối đã Destroyed (tauri-runtime-wry 2.11.4 lib.rs:4310). Bấm «Ở lại» là app sống
//!   không cửa sổ, zombie trên Dock. Nay: webview gọi `confirm_quit_if_busy` TRƯỚC khi flush/destroy;
//!   cửa sổ còn nguyên khi hộp thoại hiện, «Ở lại» đúng nghĩa là ở lại.
//! SH-02 — ⌘Q của menu Quit mặc định là `NSApp terminate:` thẳng (muda 0.19.3 macos/mod.rs:994):
//!   không CloseRequested (mất flush phiên), không ExitRequested (không hỏi), chỉ RunEvent::Exit giết
//!   engine/ffmpeg/yt-dlp. Nay menu tự dựng: mục Quit là MenuItem thường có ⌘Q, handler gọi
//!   `main.close()` → CloseRequested → flushOnClose → hỏi bận → destroy → Exit. Một đường duy nhất
//!   cho cả nút đỏ lẫn ⌘Q.
//! SH-06 — engine chết trước khi `log()` có mặt (file server/*.py hỏng, framework thiếu lib): stderr
//!   đi `Stdio::inherit()` = hư không khi mở từ Finder. Nay stderr vào
//!   `<AppSupport>/RetouchEngine/logs/engine-stderr.log` (xoay 1 MB), mỗi lần spawn ghi một dòng
//!   đầu mang dấu build + đường Python; EOF chưa READY thì ghi mã thoát vào cùng file.

use std::collections::BTreeMap;
use std::fs::{self, File, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::OnceLock;

use regex::Regex;
use serde::{Deserialize, Serialize};
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem, Submenu};
use tauri::{AppHandle, Manager, Runtime, State};

/// Dấu build do `build.rs` đóng vào binary: `"<git-hash> <YYYY-MM-DDTHH:MM>"` — hoặc `"nogit …"`
/// khi build ngoài checkout. Bốn DMG cùng tên trong một ngày 21/08 là lý do nó tồn tại.
pub const SKY_BUILD: &str = env!("SKY_BUILD");

/// Tên mục menu Quit tự dựng — `on_menu_event` so với id này.
pub const MENU_QUIT_ID: &str = "sky-quit";

/// Trần file `engine-stderr.log` trước khi đè sang `.1` — stderr lúc boot là vài KB; 1 MB là cả
/// một mùa cảnh báo của onnxruntime, đủ để đọc lại mà không bao giờ phình.
const STDERR_LOG_MAX: u64 = 1024 * 1024;

// ─────────────────────────────────────────────────────────────────────────────────────────────────
// Thư mục dữ liệu của ENGINE (không phải của app Tauri)
// ─────────────────────────────────────────────────────────────────────────────────────────────────

/// Gương của `service.py::_user_data_dir()` — engine ghi `engine.log` ở đây, nên stderr của nó
/// phải nằm CẠNH, không phải trong `com.actsone.retouchengine` (thư mục sessions của app). Hai
/// thư mục khác tên là bẫy support thật (README từng chỉ một, người dùng mở cái kia); giữ hai
/// bản logic ở hai ngôn ngữ là giá của việc không kéo engine vào để hỏi. Hàm thuần để test được.
pub fn engine_data_dir_from(home: &Path, os: &str, appdata: Option<&str>, xdg: Option<&str>) -> PathBuf {
    match os {
        "macos" => home.join("Library").join("Application Support").join("RetouchEngine"),
        "windows" => match appdata {
            Some(a) if !a.is_empty() => PathBuf::from(a).join("RetouchEngine"),
            _ => home.join("AppData").join("Roaming").join("RetouchEngine"),
        },
        _ => match xdg {
            Some(x) if !x.is_empty() => PathBuf::from(x).join("retouch-engine"),
            _ => home.join(".local").join("share").join("retouch-engine"),
        },
    }
}

pub fn engine_data_dir<R: Runtime>(app: &AppHandle<R>) -> Option<PathBuf> {
    let home = app.path().home_dir().ok()?;
    let appdata = std::env::var("APPDATA").ok();
    let xdg = std::env::var("XDG_DATA_HOME").ok();
    Some(engine_data_dir_from(&home, std::env::consts::OS, appdata.as_deref(), xdg.as_deref()))
}

pub fn engine_logs_dir<R: Runtime>(app: &AppHandle<R>) -> Option<PathBuf> {
    engine_data_dir(app).map(|d| d.join("logs"))
}

// ─────────────────────────────────────────────────────────────────────────────────────────────────
// SH-06 — stderr của engine vào file
// ─────────────────────────────────────────────────────────────────────────────────────────────────

/// Mở (append) `engine-stderr.log` trong `dir`, xoay sang `.1` khi quá trần. Trả `None` khi không
/// ghi được (thư mục chỉ-đọc, đĩa đầy) — người gọi rơi về `Stdio::inherit()` như cũ: log là
/// đường phụ, không bao giờ được cản engine khởi động.
pub fn open_stderr_log(dir: &Path) -> Option<File> {
    fs::create_dir_all(dir).ok()?;
    let path = dir.join("engine-stderr.log");
    if let Ok(meta) = fs::metadata(&path) {
        if meta.len() > STDERR_LOG_MAX {
            let _ = fs::rename(&path, dir.join("engine-stderr.log.1"));
        }
    }
    OpenOptions::new().create(true).append(true).open(path).ok()
}

/// Dòng đầu mỗi phiên spawn — để khi đọc file biết traceback bên dưới thuộc bản nào, Python nào.
pub fn dong_dau_phien(generation: u64, python: &Path) -> String {
    format!(
        "=== {} SKY Engine build {} · spawn #{} · python={} ===\n",
        gio_hien_tai(),
        SKY_BUILD,
        generation,
        python.display()
    )
}

// ─────────────────────────────────────────────────────────────────────────────────────────────────
// MÓC PANIC — lớp sự cố DUY NHẤT không để lại chữ nào (audit 12/09, phát hiện C45)
// ─────────────────────────────────────────────────────────────────────────────────────────────────

/// Thư mục log tính được TRƯỚC khi có `AppHandle` — móc panic phải cài ở dòng đầu `run()`, tức
/// trước cả `tauri::Builder`, nên không mượn được `app.path().home_dir()`.
///
/// Bản phát hành dùng `panic = "abort"`: tiến trình chết NGAY, webview chết theo, nên máy gom sự
/// cố ở tầng JS (`telemetryGom.ts`) nằm trong chính tiến trình vừa bị abort và không kịp nói gì.
/// Móc này chạy TRƯỚC cú abort — nó là đường duy nhất để một cú panic để lại một dòng.
pub fn duong_log_som() -> Option<PathBuf> {
    let home = std::env::var("HOME")
        .ok()
        .filter(|h| !h.is_empty())
        .or_else(|| std::env::var("USERPROFILE").ok().filter(|h| !h.is_empty()))?;
    let appdata = std::env::var("APPDATA").ok();
    let xdg = std::env::var("XDG_DATA_HOME").ok();
    Some(
        engine_data_dir_from(Path::new(&home), std::env::consts::OS, appdata.as_deref(), xdg.as_deref())
            .join("logs"),
    )
}

/// Một dòng panic — hàm THUẦN để test được (không dựng được `PanicHookInfo` bằng tay).
///
/// KHÔNG kèm backtrace: nội dung panic có thể mang đường dẫn file của khách, và mọi thứ vào
/// telemetry phải đi qua `locNoiDungLog` bên TS; giữ dòng ngắn và một khuôn cố định để bên ấy
/// lọc được.
pub fn cau_panic(vi_tri: Option<&str>, thong_diep: &str) -> String {
    format!("[panic] {} — {}", vi_tri.unwrap_or("khong-ro-vi-tri"), thong_diep)
}

/// Lấy câu người-đọc-được ra khỏi payload của panic (`&str` hoặc `String`; kiểu khác → khuôn cố định).
/// Nhận PAYLOAD, không nhận `PanicHookInfo`: kiểu ấy ổn định từ 1.81, còn MSRV của crate là 1.77.
fn thong_diep_panic(p: &(dyn std::any::Any + Send)) -> String {
    if let Some(s) = p.downcast_ref::<&str>() {
        (*s).to_string()
    } else if let Some(s) = p.downcast_ref::<String>() {
        s.clone()
    } else {
        "payload khong doc duoc".to_string()
    }
}

/// Cài móc panic. Gọi ĐÚNG MỘT LẦN, ở dòng đầu `run()`. Móc cũ được gọi TIẾP sau khi ghi log —
/// không được nuốt tiếng kêu mặc định, nếu không thì `cargo test` mất luôn thông báo panic.
pub fn cai_moc_panic() {
    cai_moc_panic_voi(duong_log_som);
}

/// Thân của `cai_moc_panic`, nhận đường log qua tham số — để phép thử đo được CẢ CHUỖI (panic →
/// móc → dòng trong file) mà không ghi vào log thật của Boss.
pub fn cai_moc_panic_voi(duong: fn() -> Option<PathBuf>) {
    let truoc = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |info| {
        let vi_tri = info.location().map(|l| format!("{}:{}", l.file(), l.line()));
        ghi_stderr_log(duong(), &cau_panic(vi_tri.as_deref(), &thong_diep_panic(info.payload())));
        truoc(info);
    }));
}

/// Ghi một dòng vào `engine-stderr.log` (từ phía Rust — mã thoát, crash webview…). Nuốt lỗi.
pub fn ghi_stderr_log(dir: Option<PathBuf>, line: &str) {
    let Some(dir) = dir else { return };
    if let Some(mut f) = open_stderr_log(&dir) {
        let _ = writeln!(f, "[{}] {}", gio_hien_tai(), line);
    }
}

/// `YYYY-MM-DD HH:MM:SS` giờ địa phương, không kéo crate `chrono` vào chỉ cho một dòng log.
/// Thuật toán ngày từ epoch (Howard Hinnant, civil_from_days) — đúng cho mọi năm 1970-9999.
pub fn gio_hien_tai() -> String {
    let secs = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0);
    let offset = local_offset_secs();
    dinh_dang_gio(secs + offset)
}

fn dinh_dang_gio(secs: i64) -> String {
    let days = secs.div_euclid(86_400);
    let rem = secs.rem_euclid(86_400);
    let (h, m, s) = (rem / 3600, (rem % 3600) / 60, rem % 60);
    let z = days + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z.rem_euclid(146_097);
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let y = yoe + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let mo = if mp < 10 { mp + 3 } else { mp - 9 };
    let y = if mo <= 2 { y + 1 } else { y };
    format!("{y:04}-{mo:02}-{d:02} {h:02}:{m:02}:{s:02}")
}

/// Lệch múi giờ địa phương (giây) — hỏi `date +%z` một lần; không có thì coi như UTC. Một lệnh
/// con cho mỗi dòng log là đắt, nên cache vào `OnceLock`.
fn local_offset_secs() -> i64 {
    static OFFSET: std::sync::OnceLock<i64> = std::sync::OnceLock::new();
    *OFFSET.get_or_init(|| {
        let out = Command::new("date").arg("+%z").output().ok();
        let s = out
            .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string())
            .unwrap_or_default();
        phan_tich_lech_mui_gio(&s).unwrap_or(0)
    })
}

/// `+0700` → 25200; `-0330` → -12600. Hàm thuần cho test.
pub fn phan_tich_lech_mui_gio(s: &str) -> Option<i64> {
    let b = s.as_bytes();
    if b.len() != 5 {
        return None;
    }
    let sign = match b[0] {
        b'+' => 1,
        b'-' => -1,
        _ => return None,
    };
    let hh: i64 = s[1..3].parse().ok()?;
    let mm: i64 = s[3..5].parse().ok()?;
    Some(sign * (hh * 3600 + mm * 60))
}

// ─────────────────────────────────────────────────────────────────────────────────────────────────
// SH-03 / UX-01 — lý do engine hỏng, mang được tới giao diện
// ─────────────────────────────────────────────────────────────────────────────────────────────────

/// Vì sao engine không dậy. `kind` là khoá máy (frontend map sang câu chỉ đường + nút),
/// `detail` là câu tiếng người cho tooltip/log, `code` là mã thoát khi có.
#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LyDoHong {
    pub kind: &'static str,
    pub detail: String,
    pub code: Option<i32>,
}

impl LyDoHong {
    pub fn new(kind: &'static str, detail: impl Into<String>) -> Self {
        Self { kind, detail: detail.into(), code: None }
    }
}

/// Mã thoát của shim `engine-payload/.venv/bin/python3` khi thiếu framework Python 3.12 —
/// hợp đồng với `app/dong-goi-engine.sh` (exit 86). Đổi một bên phải đổi bên kia.
pub const EXIT_NO_PYTHON312: i32 = 86;
/// Mã thoát của `server/serve.py` khi `from service import main` nổ — hợp đồng với
/// `EXIT_BOOT_IMPORT` bên Python (SH-06). Traceback đã nằm trong engine.log.
pub const EXIT_BOOT_IMPORT: i32 = 87;

/// Engine chết trước dòng READY: dịch mã thoát thành lý do. 86 là ca «chưa cài Python 3.12» dù
/// kiểm framework ở `spawn()` đã lọt (framework có file nhưng không chạy được, hoặc bị xoá giữa
/// hai lần kiểm); mọi mã khác là «thoát mã N» + trỏ vào engine-stderr.log.
pub fn ly_do_tu_ma_thoat(code: Option<i32>) -> LyDoHong {
    match code {
        Some(EXIT_NO_PYTHON312) => LyDoHong {
            kind: "no_python312",
            detail: "Chưa cài Python 3.12 — mở file «CAI PYTHON 3.12.pkg» trong bộ cài rồi mở lại app.".into(),
            code,
        },
        Some(EXIT_BOOT_IMPORT) => LyDoHong {
            kind: "exited_before_ready",
            detail: "Engine chết lúc nạp server/service.py (mã 87) — traceback nằm trong engine.log và engine-stderr.log.".into(),
            code,
        },
        Some(n) => LyDoHong {
            kind: "exited_before_ready",
            detail: format!("Engine thoát mã {n} trước khi sẵn sàng — xem logs/engine-stderr.log."),
            code,
        },
        None => LyDoHong {
            kind: "exited_before_ready",
            detail: "Engine bị giết (tín hiệu) trước khi sẵn sàng — xem logs/engine-stderr.log.".into(),
            code: None,
        },
    }
}

/// Mã thoát của con trong `slot`, chờ tối đa `tran` (nhịp 50 ms). `None` = chưa thoát trong
/// trần hoặc bị giết bằng tín hiệu (không có mã) hoặc không có con.
pub fn doi_ma_thoat(slot: &std::sync::Mutex<Option<std::process::Child>>, tran: std::time::Duration) -> Option<i32> {
    let bat_dau = std::time::Instant::now();
    loop {
        let st = slot.lock().ok()?.as_mut().and_then(|c| c.try_wait().ok().flatten());
        match st {
            Some(st) => return st.code(),
            None if bat_dau.elapsed() >= tran => return None,
            None => std::thread::sleep(std::time::Duration::from_millis(50)),
        }
    }
}

// ─────────────────────────────────────────────────────────────────────────────────────────────────
// UX-01 — mở bộ cài Python 3.12 cho người dùng, không bắt họ đi tìm
// ─────────────────────────────────────────────────────────────────────────────────────────────────

/// Tìm thứ gần nhất với «bộ cài» trên máy: pkg trong DMG đang mount (tốt nhất — bấm là cài), rồi
/// file .dmg trong Downloads/Desktop (mở là mount, người dùng thấy pkg). Hàm thuần: nhận danh
/// sách ứng viên đã liệt kê, trả ứng viên đầu tiên hợp lệ theo thứ tự ưu tiên.
pub fn chon_bo_cai(ung_vien: &[PathBuf]) -> Option<PathBuf> {
    let la_pkg = |p: &PathBuf| {
        p.extension().is_some_and(|e| e.eq_ignore_ascii_case("pkg"))
            && p.file_name().is_some_and(|n| n.to_string_lossy().to_uppercase().contains("PYTHON"))
    };
    let la_dmg = |p: &PathBuf| {
        p.extension().is_some_and(|e| e.eq_ignore_ascii_case("dmg"))
            && p.file_name().is_some_and(|n| n.to_string_lossy().to_uppercase().contains("SKY ENGINE"))
    };
    ung_vien
        .iter()
        .find(|p| la_pkg(p))
        .or_else(|| ung_vien.iter().find(|p| la_dmg(p)))
        .cloned()
}

/// Liệt kê ứng viên thật trên máy macOS: mọi `/Volumes/SKY Engine*/CAI PYTHON*.pkg` rồi mọi
/// `SKY Engine*.dmg` trong ~/Downloads và ~/Desktop (bản mới nhất trước).
#[cfg(target_os = "macos")]
fn liet_ke_ung_vien(home: &Path) -> Vec<PathBuf> {
    let mut out = Vec::new();
    if let Ok(vols) = fs::read_dir("/Volumes") {
        for v in vols.flatten() {
            let name = v.file_name().to_string_lossy().to_uppercase();
            if !name.starts_with("SKY ENGINE") {
                continue;
            }
            if let Ok(items) = fs::read_dir(v.path()) {
                for it in items.flatten() {
                    let n = it.file_name().to_string_lossy().to_uppercase();
                    if n.ends_with(".PKG") && n.contains("PYTHON") {
                        out.push(it.path());
                    }
                }
            }
        }
    }
    let mut dmgs: Vec<(std::time::SystemTime, PathBuf)> = Vec::new();
    for dir in [home.join("Downloads"), home.join("Desktop")] {
        if let Ok(items) = fs::read_dir(dir) {
            for it in items.flatten() {
                let n = it.file_name().to_string_lossy().to_uppercase();
                if n.starts_with("SKY ENGINE") && n.ends_with(".DMG") {
                    let t = it.metadata().and_then(|m| m.modified()).unwrap_or(std::time::UNIX_EPOCH);
                    dmgs.push((t, it.path()));
                }
            }
        }
    }
    dmgs.sort_by_key(|d| std::cmp::Reverse(d.0));
    out.extend(dmgs.into_iter().map(|(_, p)| p));
    out
}

/// Mở bộ cài Python 3.12 — trả đường đã mở, hoặc Err với câu chỉ đường khi không tìm thấy gì.
#[cfg(target_os = "macos")]
#[tauri::command]
pub async fn open_python_installer(app: AppHandle) -> Result<String, String> {
    let home = app.path().home_dir().map_err(|e| e.to_string())?;
    tauri::async_runtime::spawn_blocking(move || {
        let Some(p) = chon_bo_cai(&liet_ke_ung_vien(&home)) else {
            return Err("Không thấy bộ cài (SKY Engine*.dmg) trong Downloads/Desktop — mở lại file .dmg đã nhận rồi bấm «CAI PYTHON 3.12.pkg».".to_string());
        };
        Command::new("/usr/bin/open")
            .arg(&p)
            .stdin(Stdio::null())
            .spawn()
            .map_err(|e| format!("Không mở được {}: {e}", p.display()))?;
        Ok(p.display().to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[cfg(not(target_os = "macos"))]
#[tauri::command]
pub async fn open_python_installer(_app: AppHandle) -> Result<String, String> {
    Err("macOS only.".to_string())
}

// ─────────────────────────────────────────────────────────────────────────────────────────────────
// SH-10 — dấu build
// ─────────────────────────────────────────────────────────────────────────────────────────────────

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BuildInfo {
    pub version: String,
    pub build: String,
}

/// Phiên bản + dấu build của CHÍNH binary này — chip About/tooltip/Control Center đọc; support
/// hỏi «bản nào» là trả lời được bằng một chuỗi thay vì đoán theo giờ file DMG.
#[tauri::command]
pub fn app_build_info(app: AppHandle) -> BuildInfo {
    BuildInfo {
        version: app.package_info().version.to_string(),
        build: SKY_BUILD.to_string(),
    }
}

// ─────────────────────────────────────────────────────────────────────────────────────────────────
// SH-10 PHẦN 3 — TỰ BÁO BẢN MỚI
// ─────────────────────────────────────────────────────────────────────────────────────────────────
//
// VÌ SAO CÓ MỤC NÀY: app không có một đường nào cho người dùng biết có bản mới. Studio nhận DMG
// qua Zalo/Drive rồi cài; ba tuần sau vẫn đang chạy bản có bug đã sửa, và support chỉ phát hiện
// khi hỏi «bản nào» (dấu build SH-10 phần 1+2 trả lời được câu đó, nhưng CHỈ khi có người hỏi).
//
// BỐN QUYẾT ĐỊNH ĐÃ CHỐT, ĐỪNG «TIỆN TAY» ĐỔI:
//
//  1. URL TRỐNG = TẮT HẲN. `UPDATE_MANIFEST_URL` trống thì app KHÔNG hỏi mạng một lần nào —
//     không phải «hỏi rồi nuốt lỗi». Một app ảnh cưới lặng lẽ gọi ra Internet là thứ không được
//     phép xảy ra ngoài ý muốn của người viết ra nó. Hằng hiện đặt thư mục Drive phát hành.
//  2. KHÔNG TỰ TẢI, KHÔNG TỰ CÀI. Bản cài 930 MB và app chưa có Developer ID (`signingIdentity:
//     "-"` trong tauri.conf.json) — một bản tự tải về sẽ bị Gatekeeper chặn ở máy khách và cách
//     duy nhất để cài vẫn là mở DMG bằng tay. Auto-update thật để phiên sau khi có chứng chỉ.
//  3. CHỈ `curl` CỦA HỆ, KHÔNG KÉO CRATE HTTP. `reqwest` có trong Cargo.lock (tauri kéo vào)
//     nhưng KHÔNG có một crate TLS nào (`grep '^name = "rustls\|native-tls"' Cargo.lock` = 0
//     dòng) — nó được biên dịch không TLS, https gọi không được. Thêm rustls là +30 crate cho
//     một GET 300 byte mỗi ngày. `/usr/bin/curl` là binary THẬT của macOS base (551 KB, chỉ link
//     libcurl/libz/libSystem — KHÔNG phải vỏ `xcselect` như `/usr/bin/python3`, nên không có
//     bẫy «đòi cài Command Line Tools» của 19/08). Cùng lẽ với `ditto` ở SH-11 và `sw_vers` ở
//     `thong_tin_may`.
//  4. TRẢ LỜI BẰNG DỮ LIỆU, KHÔNG BẰNG HÀNH ĐỘNG. Lệnh này chỉ nói «có/không/máy quá cũ»; quyết
//     định hiện dải báo, bỏ qua bản nào, mở link lúc nào là của giao diện (`lib/updates.ts`).

/// Chỗ đặt `updates.json`. Từ 22/08 là **thư mục Drive công khai của Đại ca** («SKY Engine
/// Update») — xem `docs/PHAT-HANH.md` §6. Để trống lại = `check_update` trả `state: "off"` và
/// KHÔNG spawn curl.
///
/// **HAI DẠNG ĐỀU NHẬN** (`giai_url_manifest` lo phần dịch):
///   · link FILE trực tiếp trả JSON (host bất kỳ) — dùng thẳng;
///   · link THƯ MỤC Drive `…/drive/folders/<ID>` — app tự liệt kê thư mục rồi tìm `updates.json`.
///
/// VÌ SAO CHỌN DẠNG THƯ MỤC: Đại ca phát hành bằng cách KÉO FILE VÀO DRIVE. Nếu chốt theo id của
/// một file thì mỗi lần xoá-và-tải-lại `updates.json` là id đổi và app mù cho tới khi có người
/// sửa hằng này rồi build lại. Trỏ vào THƯ MỤC thì id thư mục không bao giờ đổi.
///
/// Phải là `https://` — `kiem_url_https` từ chối mọi thứ khác, kể cả `http://` và `file://`.
pub const UPDATE_MANIFEST_URL: &str =
    "https://drive.google.com/drive/folders/1zN6QhGfisS1BQ65xvxG3t83mnEXaCPB5";

/// Tên file manifest phải tìm trong thư mục Drive.
pub const UPDATE_MANIFEST_NAME: &str = "updates.json";

/// Trần thời gian cho một lượt hỏi. 5 s là lệnh: quá số này thì mạng của studio đang tậm tịt và
/// một lần hỏi bản mới không đáng để người dùng chờ.
const UPDATE_TIMEOUT_S: u64 = 5;

/// Trần kích thước manifest. Nó là ~300 byte JSON; 64 KB là dư mười lần cho `notes` dài, và
/// chặn ca «URL trỏ nhầm vào một file 2 GB» treo app 5 s rồi ăn RAM.
const UPDATE_MAX_BYTES: u64 = 64 * 1024;

/// Khuôn `updates.json` — sáu trường, HAI bắt buộc (`version` + `url`). Khuôn đầy đủ + ví dụ: `docs/PHAT-HANH.md` §6.
///
/// ```json
/// { "version": "2.0.1", "build": "8d7010b 2026-08-25T21:40",
///   "notes": "https://…/ghi-chu-2-0-1.html", "url": "https://…/SKY%20Engine%202.0.1.dmg",
///   "minMacos": "13.3", "sha256": "3f2a…" }
/// ```
///
/// `notes` là **URL trang ghi chú** (không phải đoạn văn): dải báo chỉ có chỗ cho một dòng, và
/// ghi chú phát hành thật thì dài — nút «Xem ghi chú» mở nó bằng trình duyệt hệ thống.
/// `sha256` app KHÔNG kiểm (app không tải file) — nó đi kèm để người nhận DMG tự đối chiếu
/// `shasum -a 256`; mang nó xuống giao diện để tooltip nút tải in ra được.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BanPhatHanh {
    pub version: String,
    /// Dấu build của bản mới, cùng khuôn `SKY_BUILD` (`"<hash> <YYYY-MM-DDTHH:MM>"`). Đây là thứ
    /// phân biệt hai lần dựng CÙNG version — đúng cái bẫy «bốn DMG 21/08 cùng tên» đã trả giá.
    #[serde(default)]
    pub build: String,
    #[serde(default)]
    pub notes: Option<String>,
    pub url: String,
    #[serde(default)]
    pub min_macos: Option<String>,
    #[serde(default)]
    pub sha256: Option<String>,
    /// Số thứ tự phát hành theo KỲ ĐÁNH SỐ (04/09: `seq_cua`). Manifest cũ không có ⇒ so số như xưa.
    /// Vì sao có: 04/09 Đại ca đặt lại số bản cài 6.1 → 2.0; so số thuần thì mọi máy đang 4.7–6.1
    /// coi 2.0 là «cũ hơn» và không bao giờ thấy dải «có bản mới». `seq` đặt kỳ số lên trên số.
    #[serde(default)]
    pub seq: Option<u64>,
}

/// Kết quả một lượt hỏi. `state` là khoá máy, giao diện dịch sang câu:
///
/// * `off`               — chưa cấu hình URL (mặc định hiện nay). App không hỏi mạng.
/// * `current`           — đang chạy bản mới nhất (hoặc mới hơn: máy dev).
/// * `available`         — có bản mới VÀ máy này cài được.
/// * `needs-newer-macos` — có bản mới nhưng `minMacos` cao hơn macOS của máy. Tự động thì IM
///   LẶNG (giục người ta cài thứ họ không cài được là quấy rầy); bấm tay thì nói ra, vì lúc đó
///   người dùng đang hỏi.
#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct KetQuaKiemBan {
    pub state: &'static str,
    pub current_version: String,
    pub current_build: String,
    /// Chỉ có mặt khi đọc được manifest — `state: "off"` và mọi nhánh lỗi đều là `None`.
    pub latest: Option<BanPhatHanh>,
}

/// So hai chuỗi kiểu `2.0.10` theo SỐ từng đoạn, không theo thứ tự chữ cái (`"2.0.10" < "2.0.9"`
/// nếu so chuỗi — đó là cách một bản mới bị coi là cũ). Đoạn không phải số coi như 0; thiếu đoạn
/// coi như 0 (`2.0` == `2.0.0`).
pub fn so_sanh_phien_ban(a: &str, b: &str) -> std::cmp::Ordering {
    let so = |s: &str| -> Vec<u64> {
        s.trim()
            .trim_start_matches(['v', 'V'])
            .split('.')
            .map(|p| p.chars().take_while(char::is_ascii_digit).collect::<String>().parse().unwrap_or(0))
            .collect()
    };
    let (x, y) = (so(a), so(b));
    for i in 0..x.len().max(y.len()) {
        let c = x.get(i).copied().unwrap_or(0).cmp(&y.get(i).copied().unwrap_or(0));
        if c != std::cmp::Ordering::Equal {
            return c;
        }
    }
    std::cmp::Ordering::Equal
}

/// Rút phần ngày `YYYY-MM-DDTHH:MM` ra khỏi dấu build `"<hash> <ngày>"`. Trả `None` khi dấu build
/// không mang ngày (bản rất cũ, hoặc chuỗi lạ) — người gọi phải xử ca đó, không được đoán.
pub fn ngay_trong_dau_build(build: &str) -> Option<&str> {
    build
        .split_whitespace()
        .find(|t| t.len() >= 10 && t.as_bytes()[4] == b'-' && t.as_bytes()[7] == b'-' && t.starts_with(|c: char| c.is_ascii_digit()))
}

/// Có bản mới không. Hai vế, đúng như lệnh «so `version` + `build`»:
///
///  1. `version` của manifest LỚN HƠN version đang chạy → có.
///  2. Cùng version nhưng NGÀY trong dấu build của manifest MỚI HƠN → có. Đây là ca thật của
///     dự án này: bốn DMG 21/08 đều là `2.0.0`, khác nhau ở giờ dựng.
///
/// Ngày ISO so bằng chuỗi được (thứ tự từ điển = thứ tự thời gian). Thiếu ngày ở một trong hai
/// bên ⇒ **KHÔNG** báo có bản mới: hash khác nhau không nói được cái nào mới hơn, và báo nhầm
/// một bản CŨ là bản mới thì người dùng cài lùi.
pub fn co_ban_moi(version_dang_chay: &str, build_dang_chay: &str, m: &BanPhatHanh) -> bool {
    // Kỳ đánh số thắng số: bản đang chạy sinh sau 04/09 (kỳ 2) so `seq` với manifest có `seq`.
    // Manifest không có `seq` (bản phát hành trước 04/09) ⇒ rơi về so số + ngày như cũ.
    if let Some(seq_moi) = m.seq {
        let seq_cu = seq_cua(version_dang_chay, KY_DANH_SO);
        match seq_moi.cmp(&seq_cu) {
            std::cmp::Ordering::Greater => return true,
            std::cmp::Ordering::Less => return false,
            std::cmp::Ordering::Equal => {}
        }
    }
    match so_sanh_phien_ban(&m.version, version_dang_chay) {
        std::cmp::Ordering::Greater => true,
        std::cmp::Ordering::Less => false,
        std::cmp::Ordering::Equal => {
            match (ngay_trong_dau_build(&m.build), ngay_trong_dau_build(build_dang_chay)) {
                (Some(moi), Some(cu)) => moi > cu,
                _ => false,
            }
        }
    }
}

/// KỲ ĐÁNH SỐ hiện hành. Kỳ 1 = 2.0 (15/08) … 6.1 (03/09); kỳ 2 = 2.0 (04/09) … 2.9 (06/09);
/// kỳ 3 = 1.2 (07/09) … 3.5 (26/09); **kỳ 4 bắt đầu 27/09** khi Boss đặt lại số bản cài về 1.1. Nâng kỳ CHỈ khi số bản cài được đặt
/// lại lần nữa — và phải nâng cả hằng cùng tên trong `app/scripts/sinh-updates-json.mjs` (manifest
/// sinh ra cùng công thức).
///
/// VÌ SAO NÂNG KỲ LÀ BẮT BUỘC, không phải một thủ tục cho đẹp: `seq` là thứ app so TRƯỚC khi so
/// số bản. Đặt lại 2.9 → 1.2 mà giữ kỳ 2 thì `seq` tụt 2 020 900 → 2 010 200, và **mọi máy đã cài
/// 2.9 sẽ im lặng không bao giờ thấy bản mới nữa** — một lỗi không có triệu chứng, chỉ có sự vắng
/// mặt. Sang kỳ 3 thì 1.2 ra 3 010 200, vẫn lớn hơn mọi số của kỳ 2, nên dòng cập nhật liền mạch
/// qua đúng cái chỗ số bản đi lùi.
pub const KY_DANH_SO: u64 = 4;

/// `seq` = kỳ × 1 000 000 + major × 10 000 + minor × 100 + patch — tăng đơn điệu qua cả lần đặt lại số.
pub fn seq_cua(version: &str, ky: u64) -> u64 {
    let mut phan = version.trim().trim_start_matches(['v', 'V']).split('.').map(|x| {
        x.chars().take_while(|c| c.is_ascii_digit()).collect::<String>().parse::<u64>().unwrap_or(0)
    });
    let a = phan.next().unwrap_or(0);
    let b = phan.next().unwrap_or(0);
    let c = phan.next().unwrap_or(0);
    ky * 1_000_000 + a.min(99) * 10_000 + b.min(99) * 100 + c.min(99)
}

/// URL phải là `https://`, một dòng, không khoảng trắng. Dùng cho CẢ hai đường: URL manifest
/// (hằng của ta) và URL trong manifest (nội dung TẢI TỪ MẠNG — không được tin). Chặn
/// `file://`, `javascript:`, `ssh://` và cú tiêm tham số bằng ký tự điều khiển vào argv curl /
/// `/usr/bin/open`.
pub fn kiem_url_https(u: &str) -> bool {
    u.starts_with("https://")
        && u.len() > "https://".len()
        && u.len() <= 2048
        && !u.chars().any(|c| c.is_whitespace() || c.is_control())
}

/// Đọc manifest từ chuỗi JSON + kiểm những gì phải kiểm trước khi để nó chạm giao diện.
/// Tách khỏi phần mạng để test được bằng fixture (mạng thì không).
pub fn doc_manifest(json: &str) -> Result<BanPhatHanh, String> {
    let m: BanPhatHanh = serde_json::from_str(json).map_err(|e| format!("updates.json không đọc được: {e}"))?;
    if m.version.trim().is_empty() {
        return Err("updates.json thiếu trường «version».".into());
    }
    if !kiem_url_https(&m.url) {
        return Err("updates.json có «url» không phải https:// — bỏ qua.".into());
    }
    if let Some(n) = &m.notes {
        if !n.is_empty() && !kiem_url_https(n) {
            return Err("updates.json có «notes» không phải https:// — bỏ qua.".into());
        }
    }
    Ok(m)
}

/// Phán quyết cuối, hàm thuần: manifest + bản đang chạy + macOS của máy → một trong ba `state`.
/// `macos` là `None` khi không hỏi được `sw_vers` (không phải macOS, hoặc lệnh lỗi) — lúc đó
/// KHÔNG chặn theo `minMacos`: thà mời cài một bản có thể không hợp còn hơn giấu bản mới vì
/// không đọc được số phiên bản hệ điều hành.
pub fn phan_quyet_ban_moi(version: &str, build: &str, macos: Option<&str>, m: &BanPhatHanh) -> &'static str {
    if !co_ban_moi(version, build, m) {
        return "current";
    }
    match (m.min_macos.as_deref(), macos) {
        (Some(can), Some(dang)) if !can.is_empty() && so_sanh_phien_ban(dang, can) == std::cmp::Ordering::Less => {
            "needs-newer-macos"
        }
        _ => "available",
    }
}

/// Đúng bộ argv gọi curl. Hàm thuần để `cargo test` khẳng định từng cờ — cùng lệ với
/// `ffmpegArgs.ts`/`ytdlpArgs.ts`: bộ args là hợp đồng, «tương đương về nghĩa» không phải là
/// bằng nhau.
///
/// Từng cờ vì sao:
///   `-f`              HTTP 404/500 phải là LỖI, không phải một trang HTML lọt vào parser JSON.
///   `-sS`             im lặng nhưng vẫn in lỗi ra stderr (ta đưa lỗi đó lên giao diện).
///   `-L` + `--max-redirs 3`   host tĩnh hay 301 sang CDN; ba chặng là đủ, vòng lặp thì thôi.
///   `--proto =https` + `--proto-redir =https`  cả lượt đầu LẪN mọi redirect đều phải https —
///                     thiếu vế sau thì một 302 sang `http://` vẫn đi (mặc định của curl cho
///                     redirect là http,https).
///   `--max-time`      trần 5 s CHO CẢ LƯỢT, không phải chỉ lúc kết nối.
///   `--max-filesize`  xem `UPDATE_MAX_BYTES`.
///   `--retry 0`       một lượt là một lượt; thử lại là việc của người bấm nút.
///   `-H Cache-Control: no-cache`  GitHub Pages/Drive cache rất dai — hỏi bản mới mà nhận bản
///                     cache của hôm qua thì cả tính năng này vô nghĩa.
///   `-A`              user-agent mang phiên bản app. Đây là TOÀN BỘ những gì app gửi đi trong
///                     một lượt hỏi (ghi rõ ở `docs/PHAT-HANH.md` §6) — không cookie, không id
///                     máy, không tên ảnh.
pub fn argv_curl(url: &str, version: &str) -> Vec<String> {
    [
        "-fsSL",
        "--proto",
        "=https",
        "--proto-redir",
        "=https",
        "--max-redirs",
        "3",
        "--max-time",
        &UPDATE_TIMEOUT_S.to_string(),
        "--max-filesize",
        &UPDATE_MAX_BYTES.to_string(),
        "--retry",
        "0",
        "-H",
        "Cache-Control: no-cache",
        "-A",
        &format!("SKY-Engine/{version}"),
        url,
    ]
    .iter()
    .map(|s| s.to_string())
    .collect()
}

/// Chương trình `curl` của hệ — HÀM THUẦN, trả một chuỗi, để phép thử soi được mà không spawn gì.
///
/// macOS: an ABSOLUTE path. A GUI app inherits a minimal `PATH`, and `/usr/bin/curl` is the REAL
/// binary, not an `xcrun` shim (unlike `/usr/bin/python3` — §P-6 of `docs/BAY-CHUNG.md`), so
/// calling it directly is reliable and never pops the Command Line Tools dialog.
///
/// Windows: gọi theo TÊN, để hệ tự giải trên `PATH`. `curl.exe` là hàng có sẵn của Windows 10
/// 1803 trở đi, nằm trong `%SystemRoot%\System32` — nhưng `%SystemRoot%` không chắc là `C:\Windows`
/// (máy dựng sẵn của hãng hay để ổ khác), nên nướng cứng `C:\Windows\System32\curl.exe` là tự
/// đẻ ra đúng cái bẫy vừa gỡ. Windows KHÔNG có chuyện app GUI bị cắt `PATH` như macOS.
///
/// VÌ SAO PHẢI CÓ HÀM NÀY: trước 26/08 hai chỗ gọi `Command::new("/usr/bin/curl")` thẳng — kiểm
/// bản mới (`tai_manifest`) và tự cập nhật yt-dlp. Trên Windows cả hai trả «Không chạy được curl»
/// vĩnh viễn, mà triệu chứng người dùng thấy chỉ là «bấm Kiểm tra bản mới không ra gì».
pub fn duong_curl() -> &'static str {
    if cfg!(target_os = "windows") {
        "curl.exe"
    } else {
        "/usr/bin/curl"
    }
}

/// `Command::new` nhưng KHÔNG để Windows bật một cửa sổ console đen — bản dùng chung ở
/// `lenh.rs`. Món nợ «GỘP BA BẢN LÀM MỘT» ghi tại đây trước 27/08 đã trả: ba thân hàm được
/// đối chiếu trùng byte rồi mới gộp, hành vi từng nền tảng không đổi.
use crate::lenh::lenh;

/// Một lượt GET. Chặn tối đa `UPDATE_TIMEOUT_S` — người gọi phải ở trong `spawn_blocking`.
/// Bóc id thư mục từ link chia sẻ Drive. `None` nếu không phải link thư mục Drive.
///
/// Nhận cả `?usp=sharing`, cả dấu `/` thừa cuối. KHÔNG dùng regex (không có crate) — cắt chuỗi
/// đủ và dễ đọc hơn cho một khuôn cố định như thế này.
pub fn id_thu_muc_drive(url: &str) -> Option<String> {
    let u = url.trim();
    if !(u.starts_with("https://drive.google.com/") || u.starts_with("https://drive.usercontent.google.com/")) {
        return None;
    }
    let sau = u.split("/drive/folders/").nth(1)?;
    let id: String = sau
        .chars()
        .take_while(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_')
        .collect();
    // Id thư mục Drive dài 28–44 ký tự; ngắn hơn là cắt nhầm một URL khác.
    if id.len() >= 20 { Some(id) } else { None }
}

/// Tìm id của file tên `ten` trong HTML của `embeddedfolderview`.
///
/// VÌ SAO PARSE HTML — THỨ AI CŨNG BẢO ĐỪNG LÀM: liệt kê thư mục Drive bằng API chính thức cần
/// API key + hạn ngạch + một trang cấu hình Google Cloud; endpoint nhúng này thì công khai, không
/// đăng nhập, và trả một trang tĩnh nhỏ. Đổi lại phải chấp nhận Google có thể đổi khuôn HTML bất
/// cứ lúc nào — nên đường này HỎNG THÌ IM: `check_update` trả Err, giao diện nuốt khi tự động, và
/// app chạy như không có gì. Không một tính năng nào của app phụ thuộc vào nó.
///
/// Khuôn hiện tại (đo 22/08): mỗi mục là `<div class="flip-entry" id="entry-<FILE_ID>">` rồi tới
/// `<div class="flip-entry-title">tên file</div>`. Ta quét TÊN trước rồi lùi lại tìm `entry-` gần
/// nhất phía trước — thứ tự ấy đúng kể cả khi Google chèn thêm thuộc tính vào giữa.
pub fn tim_file_id_trong_html(html: &str, ten: &str) -> Option<String> {
    let moc = format!(">{ten}<");
    let vi_tri_ten = html.find(&moc)?;
    let truoc = &html[..vi_tri_ten];
    let vi_tri_entry = truoc.rfind("id=\"entry-")?;
    let sau = &truoc[vi_tri_entry + "id=\"entry-".len()..];
    let id: String = sau
        .chars()
        .take_while(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_')
        .collect();
    if id.len() >= 20 { Some(id) } else { None }
}

/// URL liệt kê một thư mục Drive công khai.
pub fn url_liet_ke_drive(folder_id: &str) -> String {
    format!("https://drive.google.com/embeddedfolderview?id={folder_id}#list")
}

/// URL tải nội dung một file Drive công khai. Chỉ dùng cho file NHỎ (manifest ~300 byte): file
/// lớn bị Drive chèn trang xác nhận quét virus, đó là lý do app không tự tải bản .dmg.
pub fn url_tai_file_drive(file_id: &str) -> String {
    format!("https://drive.usercontent.google.com/download?id={file_id}&export=download")
}

/// Dịch `UPDATE_MANIFEST_URL` thành URL trả THẲNG nội dung JSON.
///
/// Link thư mục Drive thì tốn thêm một lượt curl (liệt kê); link nào khác trả nguyên si.
fn giai_url_manifest(url: &str, version: &str) -> Result<String, String> {
    let Some(folder) = id_thu_muc_drive(url) else {
        return Ok(url.to_string());
    };
    let html = tai_manifest(&url_liet_ke_drive(&folder), version)?;
    let id = tim_file_id_trong_html(&html, UPDATE_MANIFEST_NAME).ok_or_else(|| {
        format!("Thư mục Drive chưa có «{UPDATE_MANIFEST_NAME}» (hoặc Google đã đổi khuôn trang liệt kê).")
    })?;
    Ok(url_tai_file_drive(&id))
}

fn tai_manifest(url: &str, version: &str) -> Result<String, String> {
    let out = lenh(duong_curl())
        .args(argv_curl(url, version))
        .stdin(Stdio::null())
        .output()
        .map_err(|e| format!("Không chạy được curl: {e}"))?;
    if !out.status.success() {
        let loi = String::from_utf8_lossy(&out.stderr).trim().to_string();
        return Err(if loi.is_empty() {
            format!("Không hỏi được máy chủ (curl thoát mã {:?}).", out.status.code())
        } else {
            loi
        });
    }
    String::from_utf8(out.stdout).map_err(|_| "updates.json không phải UTF-8.".to_string())
}

/// Phiên bản macOS của máy (`13.3`, `26.0`). `None` ngoài macOS hoặc khi `sw_vers` lỗi.
fn phien_ban_macos() -> Option<String> {
    #[cfg(target_os = "macos")]
    {
        let out = Command::new("/usr/bin/sw_vers").arg("-productVersion").output().ok()?;
        let s = String::from_utf8_lossy(&out.stdout).trim().to_string();
        if s.is_empty() { None } else { Some(s) }
    }
    #[cfg(not(target_os = "macos"))]
    None
}

/// Hỏi xem có bản mới không. Gọi hai nơi: một lần lúc mở app (giao diện tự chặn nhịp ≤1
/// lần/ngày) và nút tay trong Control Center.
///
/// LỖI MẠNG TRẢ `Err` — phía giao diện NUỐT khi tự động và NÓI khi bấm tay. Quyết định đó nằm ở
/// giao diện chứ không ở đây, vì chỉ giao diện biết ai đang hỏi.
#[tauri::command]
pub async fn check_update(app: AppHandle) -> Result<KetQuaKiemBan, String> {
    let version = app.package_info().version.to_string();
    let build = SKY_BUILD.to_string();
    tauri::async_runtime::spawn_blocking(move || {
        let url = UPDATE_MANIFEST_URL.trim();
        if url.is_empty() {
            return Ok(KetQuaKiemBan { state: "off", current_version: version, current_build: build, latest: None });
        }
        if !kiem_url_https(url) {
            return Err("UPDATE_MANIFEST_URL không phải https:// — sửa hằng trong vongdoi.rs.".to_string());
        }
        let that = giai_url_manifest(url, &version)?;
        let m = doc_manifest(&tai_manifest(&that, &version)?)?;
        let state = phan_quyet_ban_moi(&version, &build, phien_ban_macos().as_deref(), &m);
        Ok(KetQuaKiemBan { state, current_version: version, current_build: build, latest: Some(m) })
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Mở một URL của bản phát hành bằng TRÌNH DUYỆT HỆ THỐNG (`/usr/bin/open`).
///
/// VÌ SAO KHÔNG PHẢI MỘT LỆNH «MỞ URL» TỔNG QUÁT: chuỗi này đến từ một file tải trên mạng. Cửa
/// hẹp — chỉ `https://`, kiểm lại bằng chính `kiem_url_https` đã kiểm lúc đọc manifest — nghĩa
/// là dù manifest có bị đổi thì thứ tệ nhất xảy ra vẫn chỉ là mở một trang web, không phải chạy
/// một file hay mở một scheme lạ của hệ.
#[cfg(target_os = "macos")]
#[tauri::command]
pub async fn open_release_url(url: String) -> Result<(), String> {
    if !kiem_url_https(&url) {
        return Err("Chỉ mở được đường dẫn https://.".to_string());
    }
    tauri::async_runtime::spawn_blocking(move || {
        Command::new("/usr/bin/open")
            .arg("--")
            .arg(&url)
            .stdin(Stdio::null())
            .spawn()
            .map_err(|e| format!("Không mở được trình duyệt: {e}"))?;
        Ok(())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[cfg(not(target_os = "macos"))]
#[tauri::command]
pub async fn open_release_url(_url: String) -> Result<(), String> {
    Err("macOS only.".to_string())
}

// ─────────────────────────────────────────────────────────────────────────────────────────────────
// SH-11 — gom log để gửi
// ─────────────────────────────────────────────────────────────────────────────────────────────────

/// Những gì vào gói log — hàm thuần trả cặp (nguồn, tên trong zip); người gọi chỉ chép file CÓ
/// THẬT. Sessions chỉ lấy .json (không ảnh, không thumbnail) — phiên là ~1,6 MB JSON, đủ để dev
/// dựng lại đúng lô đang xuất mà không mang theo ảnh của khách.
pub fn danh_sach_goi_log(engine_logs: &Path, sessions: Option<&Path>) -> Vec<(PathBuf, String)> {
    // `engine.log` + BỐN bản xoay vòng: từ 04/09 engine ghi bằng `RotatingFileHandler`
    // (`engine/server/nhatky.py`, 5 file × 2 MB) chứ không còn «đè lên một bản `.1` duy nhất».
    // Liệt kê thiếu `.2 .3 .4` là gói log chỉ mang theo vài phút cuối của một sự cố xảy ra
    // giữa lô — đúng phần KHÔNG chứa nguyên nhân. File không có thật thì người gọi bỏ qua.
    let mut out = vec![
        (engine_logs.join("engine.log"), "engine.log".to_string()),
        (engine_logs.join("engine-stderr.log"), "engine-stderr.log".to_string()),
        (engine_logs.join("engine-stderr.log.1"), "engine-stderr.log.1".to_string()),
    ];
    for i in 1..=4 {
        out.push((engine_logs.join(format!("engine.log.{i}")), format!("engine.log.{i}")));
    }
    if let Some(s) = sessions {
        if let Ok(items) = fs::read_dir(s) {
            let mut names: Vec<PathBuf> = items
                .flatten()
                .map(|e| e.path())
                .filter(|p| p.extension().is_some_and(|e| e == "json"))
                // minimax-history.json KHÔNG vào gói log (chính sách privacy):
                // nó chứa PROMPT ĐẦY ĐỦ của người dùng — thứ mà bảng redact cấm mang ra khỏi
                // máy. Phiên Retouch/Cut vào gói vì dev cần dựng lại lô ảnh; lịch sử MiniMax
                // thì chẩn đoán bằng engine.log (phase timings + mã lỗi) là đủ.
                // Sổ hàng chờ MiniMax (HM-AI-16) cũng chở prompt đầy đủ + đường ảnh khung đầu ⇒ cùng luật.
                .filter(|p| {
                    !matches!(p.file_name().and_then(|n| n.to_str()), Some("minimax-history.json" | "minimax-queue.json"))
                })
                .collect();
            names.sort();
            for p in names {
                let n = p.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default();
                out.push((p, format!("sessions/{n}")));
            }
        }
    }
    out
}

/// Tên gói: `SKY-Engine-log-YYYYMMDD-HHMM.zip` — có giờ để hai lần gom không đè nhau.
pub fn ten_goi_log(gio: &str) -> String {
    let s: String = gio.chars().filter(|c| c.is_ascii_digit()).collect();
    // gio = "YYYY-MM-DD HH:MM:SS" → 14 số; lấy 12 số đầu = YYYYMMDDHHMM.
    let s = if s.len() >= 12 { format!("{}-{}", &s[..8], &s[8..12]) } else { s };
    format!("SKY-Engine-log-{s}.zip")
}

// ─────────────────────────────────────────────────────────────────────────────────────────────────
// HM-KT-20 — CHE BẢN CHÉP trong gói log (26/09)
// ─────────────────────────────────────────────────────────────────────────────────────────────────
// `engine.log` che Ở NGUỒN (`engine/server/nhatky.py::rut_gon_nhay_cam`); `engine-stderr.log` (dòng Rust: spawn, mã
// thoát, panic; stderr thô của Python lúc nạp) và `sessions/*.json` thì KHÔNG — chúng vào gói nguyên văn, kể cả
// `/Users/<tên đăng nhập>/Khách/Cưới Minh-Lan/IMG_0042.CR3`. Nay MỌI file vào gói đi qua ĐÚNG luật ấy, port sang Rust:
// một luật, hai nơi áp, CHUNG fixture `engine/tests/che_nhay_cam.json` (pytest `test_che_chung.py` + cargo
// test `che_nhay_cam_khop_fixture_chung`) để hai ngôn ngữ không lệch. File GỐC chỉ được đọc.
// Ranh giới: báo cáo sự cố (mục 15, `bundle_crash_report`) lọc bằng luật RIÊNG của `lib/telemetry.ts` bên TS.

/// Đuôi ảnh/RAW/video — CHÉP `nhatky.py::_DUOI_ANH` (fixture chung canh chỗ chép).
const DUOI_ANH: &str = "jpg|jpeg|jpe|png|tif|tiff|heic|heif|webp|bmp|gif|psd|psb|\
                        dng|cr2|cr3|nef|nrw|arw|srf|sr2|raf|orf|rw2|pef|srw|raw|mp4|mov|m4v|avi|mkv";
/// Tên khoá bí mật — CHÉP `nhatky.py::_RE_KHOA`.
const KHOA_BI_MAT: &str =
    "authorization|cookie|set-cookie|token|access[_-]?token|refresh[_-]?token|api[_-]?key|apikey|secret|password|passwd|pwd|bearer";

struct LuatChe {
    khoa: Regex,
    tien_to: Regex,
    duong_anh: Regex,
    khoa_json: Regex,
}

fn luat_che() -> &'static LuatChe {
    static L: OnceLock<LuatChe> = OnceLock::new();
    L.get_or_init(|| LuatChe {
        khoa: Regex::new(&format!(
            r#"(?i)\b({KHOA_BI_MAT})\b((?:["']?\s*[:=]\s*)|\s+)(?:bearer\s+|token\s+)?["']?[^\s"',;)}}\]]{{4,}}["']?"#
        ))
        .expect("luật khoá"),
        tien_to: Regex::new(r"\b(sk-|hf_|ghp_|xoxb-)[A-Za-z0-9_\-]{8,}").expect("luật tiền tố"),
        // Crate `regex` không có lookaround: `(?<![A-Za-z0-9_])` kiểm tay ở `che_duong_anh`; `(?![A-Za-z0-9])` thành
        // MỘT ký tự ăn ngoài nhóm 1 — lượt quét kế bắt đầu ngay sau nhóm 1, nên ký tự ấy vẫn mở được đường kế.
        duong_anh: Regex::new(&format!(
            r#"(?i)((?:~|[A-Za-z]:)?(?:[\\/][^\\/\n\r"'<>|*?]{{1,120}}){{1,12}}\.(?:{DUOI_ANH}))(?:[^A-Za-z0-9]|$)"#
        ))
        .expect("luật đường ảnh"),
        // Trong JSON: khoá bí mật và hai khoá mang TÊN KHÁCH (`tenKhach` buổi chụp, `ghiChuKhach` lời khách) ⇒ cả giá trị.
        khoa_json: Regex::new(&format!("(?i)^(?:{KHOA_BI_MAT}|tenKhach|ghiChuKhach)$")).expect("luật khoá JSON"),
    })
}

/// Đường dẫn ảnh → CHỈ tên file (`nhatky.py`: `replace("\\", "/").rsplit("/", 1)[-1]`).
fn che_duong_anh(re: &Regex, s: &str) -> String {
    let mut ra = String::with_capacity(s.len());
    let (mut chep, mut tu) = (0usize, 0usize);
    while let Some(c) = re.captures_at(s, tu) {
        let m = c.get(1).expect("nhóm 1");
        // `(?<![A-Za-z0-9_])`: dính chữ phía trước ⇒ không khớp TẠI đây, thử từ ký tự kế (đúng như Python quét).
        if s[..m.start()].chars().next_back().is_some_and(|x| x.is_ascii_alphanumeric() || x == '_') {
            tu = m.start() + s[m.start()..].chars().next().map_or(1, char::len_utf8);
            continue;
        }
        ra.push_str(&s[chep..m.start()]);
        ra.push_str(m.as_str().replace('\\', "/").rsplit('/').next().unwrap_or(""));
        chep = m.end();
        tu = m.end();
    }
    ra.push_str(&s[chep..]);
    ra
}

/// Port `nhatky.py::rut_gon_nhay_cam` — cùng THỨ TỰ: khoá/token → tiền tố khoá → đường dẫn ảnh → thư mục nhà `~`.
pub fn che_nhay_cam(s: &str, nha: &str) -> String {
    let l = luat_che();
    let s = l.khoa.replace_all(s, "${1}${2}***");
    let s = l.tien_to.replace_all(&s, "${1}***");
    let s = che_duong_anh(&l.duong_anh, &s);
    if nha.is_empty() || nha == "/" { s } else { s.replace(nha, "~") }
}

/// Một file phiên: che TỪNG chuỗi (khoá lẫn giá trị) bằng `che_nhay_cam` — JSON vẫn hợp lệ, in đẹp, cùng chuỗi vào ⇒
/// cùng chuỗi ra (quan hệ `path` ↔ `sourceId`… còn nguyên). Luật engine là luật DÒNG chữ, nên trong JSON giá trị của
/// khoá bí mật / khoá tên khách (`LuatChe::khoa_json`) thành `"***"` cả khối. JSON hỏng ⇒ che như văn bản.
/// ponytail: `serde_json` không bật `preserve_order` ⇒ khoá ra theo thứ tự chữ cái; hai KHOÁ là đường dẫn ảnh cùng tên
/// file thì gộp làm một (phiên hôm nay không có khoá là đường dẫn).
pub fn che_json(text: &str, nha: &str) -> String {
    use serde_json::Value as V;
    fn di(v: V, nha: &str) -> V {
        match v {
            V::String(s) => V::String(che_nhay_cam(&s, nha)),
            V::Array(a) => V::Array(a.into_iter().map(|x| di(x, nha)).collect()),
            V::Object(o) => V::Object(
                o.into_iter()
                    .map(|(k, x)| {
                        let x = if !x.is_null() && luat_che().khoa_json.is_match(&k) { V::String("***".into()) } else { di(x, nha) };
                        (che_nhay_cam(&k, nha), x)
                    })
                    .collect(),
            ),
            khac => khac,
        }
    }
    match serde_json::from_str::<V>(text) {
        Ok(v) => serde_json::to_string_pretty(&di(v, nha)).unwrap_or_default(),
        Err(_) => che_nhay_cam(text, nha),
    }
}

/// Thư mục tạm CỦA RIÊNG một lượt gói: `create_dir` (không `_all`) thành công mới là của mình; tên đã có ⇒ lấy số kế,
/// KHÔNG xoá nó. `sky-log-<pid>` cũ dùng chung cho mọi lượt của một tiến trình: lượt sau `remove_dir_all` mất file của
/// lượt trước đang nén. Rơi (`Drop`) ⇒ xoá đúng thư mục ấy — mọi đường ra, kể cả `?` và panic.
struct ThuMucTam(PathBuf);

impl ThuMucTam {
    fn tao(goc: &Path, tien_to: &str) -> std::io::Result<Self> {
        static SO: AtomicU64 = AtomicU64::new(0);
        loop {
            let p = goc.join(format!("{tien_to}-{}-{}", std::process::id(), SO.fetch_add(1, Ordering::Relaxed)));
            match fs::create_dir(&p) {
                Ok(()) => return Ok(Self(p)),
                Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => {}
                Err(e) => return Err(e),
            }
        }
    }
}

impl Drop for ThuMucTam {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

/// Giữ chỗ tên `.zip` bằng `create_new` (`ditto` ghi đè file rỗng ấy) — hai lượt gói trong cùng một phút không ghi
/// đè nhau: `…-HHMM.zip`, `…-HHMM-2.zip`…
fn giu_cho_zip(thu_muc: &Path, ten: &str) -> std::io::Result<PathBuf> {
    let goc = ten.strip_suffix(".zip").unwrap_or(ten);
    let mut i = 1u32;
    loop {
        let p = thu_muc.join(if i == 1 { format!("{goc}.zip") } else { format!("{goc}-{i}.zip") });
        match OpenOptions::new().write(true).create_new(true).open(&p) {
            Ok(_) => return Ok(p),
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => i += 1,
            Err(e) => return Err(e),
        }
    }
}

/// Phần ĐĨA của `bundle_logs` (test gọi thẳng): chép + CHE từng file vào thư mục tạm riêng dưới `tam`, nén bằng
/// `ditto` ra `.zip` giữ chỗ trong `ra`. Hỏng ở bước nào thì thư mục tạm và `.zip` giữ chỗ đều bị xoá.
#[cfg(target_os = "macos")]
fn dong_goi_log(
    nguon: &[(PathBuf, String)],
    may: &str,
    nha: &str,
    tam: &Path,
    ra: &Path,
    ten_zip: &str,
) -> Result<(PathBuf, usize), String> {
    let stage = ThuMucTam::tao(tam, "sky-log").map_err(|e| e.to_string())?;
    fs::create_dir(stage.0.join("sessions")).map_err(|e| e.to_string())?;
    let mut copied = 0usize;
    for (src, name) in nguon {
        let Ok(bytes) = fs::read(src) else { continue };
        let text = String::from_utf8_lossy(&bytes);
        let sach = if name.starts_with("sessions/") { che_json(&text, nha) } else { che_nhay_cam(&text, nha) };
        if fs::write(stage.0.join(name), sach).is_ok() {
            copied += 1;
        }
    }
    fs::write(stage.0.join("may.txt"), may).map_err(|e| e.to_string())?;
    let zip = giu_cho_zip(ra, ten_zip).map_err(|e| format!("Không tạo được file .zip: {e}"))?;
    let st = Command::new("/usr/bin/ditto")
        .args(["-c", "-k", "--sequesterRsrc"])
        .arg(&stage.0)
        .arg(&zip)
        .stdin(Stdio::null())
        .status();
    match st {
        Ok(s) if s.success() => Ok((zip, copied)),
        kq => {
            let _ = fs::remove_file(&zip);
            Err(match kq {
                Ok(s) => format!("ditto thoát mã {:?} — Desktop có ghi được không?", s.code()),
                Err(e) => format!("Không chạy được ditto: {e}"),
            })
        }
    }
}

/// Bảng THÔNG TIN MÁY — năm khoá, không hơn, và mỗi khoá giải thích được: macOS nào, chip gì,
/// RAM bao nhiêu, đã cài framework Python 3.12 chưa. **Không có tên máy, không có tên người
/// dùng, không có số hiệu phần cứng** — đó là lý do hàm này trả một BẢNG KHAI SẴN chứ không trả
/// `sw_vers` nguyên đầu ra: một bảng thì đếm được, một cục chữ thì không.
///
/// Cùng một bảng nuôi hai chỗ: gói log SH-11 (`may.txt`) và báo cáo sự cố (mục 15). Hai chỗ đọc
/// một nguồn nên không có ca «gói log biết mà báo cáo không biết».
pub fn may_cap<R: Runtime>(_app: &AppHandle<R>) -> BTreeMap<String, String> {
    let mut m = BTreeMap::new();
    m.insert("os".to_string(), format!("{} {}", std::env::consts::OS, std::env::consts::ARCH));
    #[cfg(target_os = "macos")]
    {
        let chay = |cmd: &str, args: &[&str]| -> String {
            Command::new(cmd)
                .args(args)
                .output()
                .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string())
                .unwrap_or_default()
        };
        m.insert("macos".to_string(), chay("/usr/bin/sw_vers", &["-productVersion"]));
        m.insert("chip".to_string(), chay("/usr/sbin/sysctl", &["-n", "machdep.cpu.brand_string"]));
        m.insert("ram".to_string(), format!("{} bytes", chay("/usr/sbin/sysctl", &["-n", "hw.memsize"])));
        let fw = Path::new("/Library/Frameworks/Python.framework/Versions/3.12/bin/python3").is_file();
        m.insert("python312".to_string(), if fw { "co" } else { "KHONG" }.to_string());
    }
    m
}

/// Lệnh IPC mỏng cho `lib/telemetryGom.ts` — cùng bảng mà `may.txt` của gói log đang dùng.
#[tauri::command]
pub fn machine_info(app: AppHandle) -> BTreeMap<String, String> {
    may_cap(&app)
}

/// Thông tin máy đi kèm gói log, dạng chữ. Dựng TỪ `may_cap` để hai đường không lệch nhau.
fn thong_tin_may(app: &AppHandle) -> String {
    let mut s = String::new();
    s.push_str(&format!("app: {} {}\n", app.package_info().name, app.package_info().version));
    s.push_str(&format!("build: {SKY_BUILD}\n"));
    s.push_str(&format!("luc gom: {}\n", gio_hien_tai()));
    for (k, v) in may_cap(app) {
        s.push_str(&format!("{k}: {v}\n"));
    }
    s
}

/// Gom engine.log(.1) + engine-stderr.log + sessions/*.json + thông tin máy thành một .zip trên
/// Desktop rồi hiện nó trong Finder. Trả đường .zip. Mọi file vào gói đã qua `che_nhay_cam`/`che_json` (HM-KT-20).
///
/// `ditto -c -k` là công cụ nén có sẵn trên mọi macOS — không kéo crate zip vào chỉ cho việc này.
#[cfg(target_os = "macos")]
#[tauri::command]
pub async fn bundle_logs(app: AppHandle) -> Result<String, String> {
    let engine_logs = engine_logs_dir(&app).ok_or("Không xác định được thư mục log")?;
    let sessions = app.path().app_data_dir().ok().map(|d| d.join("sessions"));
    let desktop = app.path().desktop_dir().map_err(|e| e.to_string())?;
    let may = thong_tin_may(&app);
    // Thư mục nhà để che thành `~` — cùng nguồn `$HOME` mà `Path.home()` của engine đọc.
    let nha = app.path().home_dir().map(|p| p.to_string_lossy().into_owned()).unwrap_or_default();
    tauri::async_runtime::spawn_blocking(move || {
        let nguon = danh_sach_goi_log(&engine_logs, sessions.as_deref());
        let (zip, copied) = dong_goi_log(&nguon, &may, &nha, &std::env::temp_dir(), &desktop, &ten_goi_log(&gio_hien_tai()))?;
        let _ = Command::new("/usr/bin/open").arg("-R").arg(&zip).stdin(Stdio::null()).spawn();
        Ok(format!("{} ({copied} file log)", zip.display()))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[cfg(not(target_os = "macos"))]
#[tauri::command]
pub async fn bundle_logs(_app: AppHandle) -> Result<String, String> {
    Err("macOS only.".to_string())
}

/// Thư mục log + tổng cỡ, cho hàng «Nhật ký engine» của Trung tâm cấu hình (04/09).
///
/// VÌ SAO KHÔNG DÙNG LẠI `read_engine_logs`: nó KÉO CẢ NỘI DUNG lên webview — tối đa 512 KB ×
/// bảy file — chỉ để hiện một con số và một đường dẫn. Lệnh này `metadata()` từng file và trả
/// đúng hai thứ: một chuỗi đường dẫn và một con số byte.
///
/// Đếm theo `danh_sach_goi_log` chứ không `read_dir`: con số phải là cỡ của thứ nút «Gửi log»
/// SẼ GÓI, không phải cỡ mọi thứ tình cờ nằm trong thư mục ấy — hai con số lệch nhau thì người
/// dùng gửi một gói 3 MB sau khi UI hứa 40 MB và không ai giải thích được.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TinLog {
    /// Đường dẫn thư mục, dạng người đọc được. Rỗng khi không xác định được thư mục dữ liệu.
    pub thu_muc: String,
    /// Số file log CÓ THẬT trên đĩa.
    pub so_file: usize,
    /// Tổng byte của những file ấy.
    pub tong_byte: u64,
}

#[tauri::command]
pub async fn engine_logs_info(app: AppHandle) -> Result<TinLog, String> {
    let dir = engine_logs_dir(&app).ok_or("Không xác định được thư mục log")?;
    tauri::async_runtime::spawn_blocking(move || {
        let mut so_file = 0usize;
        let mut tong_byte = 0u64;
        for (src, _) in danh_sach_goi_log(&dir, None) {
            if let Ok(md) = fs::metadata(&src) {
                if md.is_file() {
                    so_file += 1;
                    tong_byte += md.len();
                }
            }
        }
        Ok(TinLog { thu_muc: dir.display().to_string(), so_file, tong_byte })
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Mở thư mục log của engine trong Finder (tạo nếu chưa có — máy chưa từng chạy engine thì
/// thư mục chưa tồn tại, và `open` một đường không có là hộp lỗi vô nghĩa).
#[cfg(target_os = "macos")]
#[tauri::command]
pub async fn open_logs_dir(app: AppHandle) -> Result<String, String> {
    let dir = engine_logs_dir(&app).ok_or("Không xác định được thư mục log")?;
    tauri::async_runtime::spawn_blocking(move || {
        fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
        Command::new("/usr/bin/open")
            .arg(&dir)
            .stdin(Stdio::null())
            .spawn()
            .map_err(|e| format!("Không mở được Finder: {e}"))?;
        Ok(dir.display().to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[cfg(not(target_os = "macos"))]
#[tauri::command]
pub async fn open_logs_dir(_app: AppHandle) -> Result<String, String> {
    Err("macOS only.".to_string())
}

// ─────────────────────────────────────────────────────────────────────────────────────────────────
// MỤC 15 — TELEMETRY LỖI TỰ NGUYỆN: ba lệnh phục vụ báo cáo sự cố
// ─────────────────────────────────────────────────────────────────────────────────────────────────
//
// PHÂN VAI GIỮA RUST VÀ TS, VÀ VÌ SAO CHIA THẾ NÀY:
//   · Rust ĐỌC và Rust GHI, nhưng Rust KHÔNG QUYẾT nội dung. Nó đưa lên nguyên văn (log, bảng
//     thông tin máy) và nhận xuống nguyên văn (những file đã lọc) rồi nén.
//   · TS LỌC. Toàn bộ luật riêng tư nằm ở `lib/telemetry.ts` — hàm thuần, chạy được dưới `tsx`,
//     nên gate `check:telemetry` gọi thẳng chúng với dữ liệu bịa và có ĐỐI CHỨNG ÂM. Cùng bộ luật
//     ấy viết bằng Rust thì chỉ kiểm được bằng `cargo test` trên một cây không có sân mirror sẵn,
//     và tệ hơn: nó sẽ là BẢN THỨ HAI của một luật đã có bản thứ nhất ở TS (`redact.ts`).
//
// Hệ quả cố ý: `bundle_crash_report` không biết gì về ảnh khách, và cũng không cần biết — nó
// không bao giờ tự mở một file nào của người dùng. Nó chỉ ghi đúng những chuỗi được đưa cho.

/// Cờ «WebContent của webview vừa chết» (SH-09 → mục 15).
///
/// VÌ SAO PHẢI LÀ CỜ BÊN RUST, không phải một biến JS: cú chết ấy được chữa bằng `wv.reload()`,
/// và reload xoá sạch mọi thứ trong webview — kể cả cái biến vừa định ghi «tôi vừa sập». Cờ nằm
/// ngoài webview thì sống qua được cú reload. `localStorage` cũng sống qua reload nhưng không
/// phân biệt được «sập rồi reload» với «người dùng tự bấm ⌘R»; cờ này do đúng handler crash đặt.
#[derive(Default)]
pub struct WebviewDaSap(pub AtomicBool);

/// Đọc cờ VÀ XOÁ luôn (read-and-clear). Một cú sập được kể đúng một lần: front hỏi lúc mount,
/// và nếu nó hỏi lại sau một lần đổi workspace thì phải nhận `false`, không thì mỗi lần dựng lại
/// Header là một dải báo mới cho cùng một tai nạn cũ.
#[tauri::command]
pub fn webview_da_sap(state: State<'_, WebviewDaSap>) -> bool {
    state.0.swap(false, Ordering::SeqCst)
}

/// Một file văn bản trong gói báo cáo. `noi_dung` là chuỗi ĐÃ LỌC do TS đưa xuống.
///
/// `camelCase` cả hai chiều: Tauri chỉ tự đổi tên THAM SỐ của lệnh, còn trường bên trong struct
/// là việc của serde — thiếu dòng này thì TS phải viết `noi_dung` ở một chỗ và `tenGoi` ở chỗ
/// ngay cạnh, đúng loại lệch mà không trình biên dịch nào bắt được.
#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TepVanBan {
    pub ten: String,
    pub noi_dung: String,
}

/// Trần mỗi file log mang lên webview: 512 KB đuôi. `engine.log` xoay ở 1 MB nên đây là quá nửa
/// file; phần đầu của một log 1 MB không nói gì về cú chết ở cuối, mà 1 MB chuỗi đi qua cầu IPC
/// thì nhân đôi trong RAM của cả hai bên.
const TRAN_DOC_LOG: usize = 512 * 1024;

/// Đọc bốn file log của engine (log + stderr, mỗi thứ hai đời) — NGUYÊN VĂN, chưa lọc.
///
/// Chỉ log, KHÔNG kèm `sessions/*.json`: file phiên do TS tự đọc bằng `read_text_file` sẵn có,
/// vì nó phải đi qua `locPhienJson()` và chỗ hiểu hình dạng file phiên là TS chứ không phải Rust.
#[tauri::command]
pub async fn read_engine_logs(app: AppHandle) -> Result<Vec<TepVanBan>, String> {
    let dir = engine_logs_dir(&app).ok_or("Không xác định được thư mục log")?;
    tauri::async_runtime::spawn_blocking(move || {
        let mut ra = Vec::new();
        for (src, ten) in danh_sach_goi_log(&dir, None) {
            if !src.is_file() {
                continue;
            }
            let Ok(bytes) = fs::read(&src) else { continue };
            // Cắt ĐUÔI theo byte rồi mới chuyển sang chuỗi: `from_utf8_lossy` trên một lát cắt
            // giữa ký tự nhiều byte chỉ đẻ ra một dấu hỏi ở đầu dòng, còn cắt sau khi decode thì
            // phải giữ nguyên cả MB trong RAM đúng cái điều đang tránh.
            let tail = if bytes.len() > TRAN_DOC_LOG { &bytes[bytes.len() - TRAN_DOC_LOG..] } else { &bytes[..] };
            ra.push(TepVanBan { ten, noi_dung: String::from_utf8_lossy(tail).to_string() });
        }
        Ok(ra)
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Ghi những file ĐÃ LỌC thành một `.zip` trên Desktop rồi hiện nó trong Finder. Trả đường .zip.
///
/// Dùng lại `ditto` y như `bundle_logs` (SH-11) — cùng công cụ, cùng chỗ đến, cùng thao tác cuối
/// (`open -R`). Đây chính là lời hứa «không có endpoint thì đường Gửi rơi về đúng nút Gửi log
/// hôm nay»: rơi về không phải là một câu trong tài liệu, nó là cùng một đoạn mã.
///
/// `ten_goi` do TS đặt (`tenGoiBaoCao`), nhưng Rust vẫn KHỬ mọi dấu tách đường dẫn: một tên file
/// đến từ tầng trên mà chứa `../` là ghi ra ngoài Desktop.
#[cfg(target_os = "macos")]
#[tauri::command]
pub async fn bundle_crash_report(app: AppHandle, ten_goi: String, cac_tep: Vec<TepVanBan>) -> Result<String, String> {
    let desktop = app.path().desktop_dir().map_err(|e| e.to_string())?;
    tauri::async_runtime::spawn_blocking(move || {
        let an_toan = |s: &str| -> String {
            s.chars().filter(|c| !matches!(c, '/' | '\\' | ':')).collect::<String>()
        };
        let ten_goi = an_toan(&ten_goi);
        if ten_goi.is_empty() {
            return Err("Tên gói báo cáo rỗng".to_string());
        }
        let tam = ThuMucTam::tao(&std::env::temp_dir(), "sky-su-co").map_err(|e| e.to_string())?;
        let stage = &tam.0;
        let mut ghi = 0usize;
        for tep in &cac_tep {
            let ten = an_toan(&tep.ten);
            if ten.is_empty() {
                continue;
            }
            if fs::write(stage.join(&ten), &tep.noi_dung).is_ok() {
                ghi += 1;
            }
        }
        let zip = desktop.join(format!("{ten_goi}.zip"));
        let st = Command::new("/usr/bin/ditto")
            .args(["-c", "-k", "--sequesterRsrc"])
            .arg(stage)
            .arg(&zip)
            .stdin(Stdio::null())
            .status()
            .map_err(|e| format!("Không chạy được ditto: {e}"))?;
        drop(tam);
        if !st.success() {
            return Err(format!("ditto thoát mã {:?} — Desktop có ghi được không?", st.code()));
        }
        let _ = Command::new("/usr/bin/open").arg("-R").arg(&zip).stdin(Stdio::null()).spawn();
        Ok(format!("{} ({ghi} file)", zip.display()))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[cfg(not(target_os = "macos"))]
#[tauri::command]
pub async fn bundle_crash_report(_app: AppHandle, _ten_goi: String, _cac_tep: Vec<TepVanBan>) -> Result<String, String> {
    Err("macOS only.".to_string())
}

// ─────────────────────────────────────────────────────────────────────────────────────────────────
// SH-02 — menu tự dựng: Quit đi qua close() của cửa sổ
// ─────────────────────────────────────────────────────────────────────────────────────────────────

/// Dựng lại đúng bộ menu mặc định của Tauri (App · File · Edit · View · Window · Help) nhưng mục
/// Quit là MenuItem THƯỜNG mang ⌘Q. `PredefinedMenuItem::quit` đi thẳng `terminate:` của AppKit —
/// không một sự kiện nào của ta kịp chạy. Edit giữ đủ undo/redo/cut/copy/paste/select_all: thiếu
/// submenu Edit là ⌘C/⌘V trong ô nhập của webview chết — đó là lý do không được «chỉ thêm Quit».
pub fn dung_menu<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<Menu<R>> {
    let info = app.package_info();
    let about = tauri::menu::AboutMetadata {
        name: Some(info.name.clone()),
        version: Some(format!("{} · build {}", info.version, SKY_BUILD)),
        copyright: app.config().bundle.copyright.clone(),
        ..Default::default()
    };
    let quit = MenuItem::with_id(app, MENU_QUIT_ID, "Quit SKY Engine", true, Some("CmdOrCtrl+Q"))?;

    let app_menu = Submenu::with_items(
        app,
        info.name.clone(),
        true,
        &[
            &PredefinedMenuItem::about(app, None, Some(about))?,
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::services(app, None)?,
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::hide(app, None)?,
            &PredefinedMenuItem::hide_others(app, None)?,
            &PredefinedMenuItem::show_all(app, None)?,
            &PredefinedMenuItem::separator(app)?,
            &quit,
        ],
    )?;
    let file_menu = Submenu::with_items(app, "File", true, &[&PredefinedMenuItem::close_window(app, None)?])?;
    let edit_menu = Submenu::with_items(
        app,
        "Edit",
        true,
        &[
            &PredefinedMenuItem::undo(app, None)?,
            &PredefinedMenuItem::redo(app, None)?,
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::cut(app, None)?,
            &PredefinedMenuItem::copy(app, None)?,
            &PredefinedMenuItem::paste(app, None)?,
            &PredefinedMenuItem::select_all(app, None)?,
        ],
    )?;
    let view_menu = Submenu::with_items(app, "View", true, &[&PredefinedMenuItem::fullscreen(app, None)?])?;
    let window_menu = Submenu::with_items(
        app,
        "Window",
        true,
        &[
            &PredefinedMenuItem::minimize(app, None)?,
            &PredefinedMenuItem::maximize(app, None)?,
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::close_window(app, None)?,
        ],
    )?;
    Menu::with_items(app, &[&app_menu, &file_menu, &edit_menu, &view_menu, &window_menu])
}

/// Handler của mục Quit: đóng cửa sổ chính (→ CloseRequested → flushOnClose → hỏi bận → destroy
/// → ExitRequested → Exit). Không còn cửa sổ nào (ca lý thuyết) thì thoát thẳng — không có gì
/// để flush, và không thoát là app kẹt.
pub fn xu_ly_quit<R: Runtime>(app: &AppHandle<R>) {
    match app.get_webview_window("main") {
        Some(w) => {
            if w.close().is_err() {
                app.exit(0);
            }
        }
        None => app.exit(0),
    }
}

// ─────────────────────────────────────────────────────────────────────────────────────────────────
// Tests — hàm thuần
// ─────────────────────────────────────────────────────────────────────────────────────────────────

#[cfg(test)]
mod tests {
    use super::*;

    /// Thư mục log của Rust phải TRÙNG thư mục engine.log của service.py — không thì stderr nằm
    /// một nơi, engine.log một nơi, và gói log (SH-11) thiếu nửa.
    #[test]
    fn thu_muc_log_khop_service_py() {
        let home = Path::new("/Users/x");
        assert_eq!(
            engine_data_dir_from(home, "macos", None, None),
            PathBuf::from("/Users/x/Library/Application Support/RetouchEngine")
        );
        assert_eq!(
            engine_data_dir_from(home, "windows", Some("C:\\AppData"), None),
            PathBuf::from("C:\\AppData").join("RetouchEngine")
        );
        assert_eq!(
            engine_data_dir_from(home, "linux", None, None),
            PathBuf::from("/Users/x/.local/share/retouch-engine")
        );
        assert_eq!(
            engine_data_dir_from(home, "linux", None, Some("/xdg")),
            PathBuf::from("/xdg/retouch-engine")
        );
    }

    /// Exit 86 của shim = «chưa cài Python 3.12» (UX-01); mã khác = thoát trước READY kèm mã.
    #[test]
    fn ma_thoat_thanh_ly_do() {
        let r = ly_do_tu_ma_thoat(Some(86));
        assert_eq!(r.kind, "no_python312");
        assert!(r.detail.contains("CAI PYTHON 3.12.pkg"));
        let r = ly_do_tu_ma_thoat(Some(87));
        assert_eq!(r.kind, "exited_before_ready");
        assert!(r.detail.contains("service.py") && r.detail.contains("engine.log"));
        let r = ly_do_tu_ma_thoat(Some(1));
        assert_eq!(r.kind, "exited_before_ready");
        assert!(r.detail.contains("mã 1"));
        assert!(r.detail.contains("engine-stderr.log"));
        assert_eq!(ly_do_tu_ma_thoat(None).code, None);
    }

    /// Ưu tiên pkg trong DMG đang mount; không có thì .dmg; thứ lạ thì bỏ qua.
    #[test]
    fn chon_bo_cai_uu_tien_pkg() {
        let dmg = PathBuf::from("/Users/x/Downloads/SKY Engine 2.0.dmg");
        let pkg = PathBuf::from("/Volumes/SKY Engine 2.0/CAI PYTHON 3.12.pkg");
        let rac = PathBuf::from("/Users/x/Downloads/Other.pkg");
        assert_eq!(chon_bo_cai(&[dmg.clone(), pkg.clone()]), Some(pkg.clone()));
        assert_eq!(chon_bo_cai(&[dmg.clone(), rac.clone()]), Some(dmg));
        assert_eq!(chon_bo_cai(&[rac]), None);
        assert_eq!(chon_bo_cai(&[]), None);
    }

    /// Xoay log ở trần 1 MB: file quá trần thành `.1`, file mới mở rỗng và append được.
    #[test]
    fn stderr_log_xoay_khi_qua_tran() {
        let dir = std::env::temp_dir().join(format!("vongdoi-test-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        let big = vec![b'x'; (STDERR_LOG_MAX + 10) as usize];
        fs::write(dir.join("engine-stderr.log"), &big).unwrap();
        let mut f = open_stderr_log(&dir).unwrap();
        f.write_all(b"moi\n").unwrap();
        drop(f);
        assert_eq!(fs::metadata(dir.join("engine-stderr.log.1")).unwrap().len(), STDERR_LOG_MAX + 10);
        assert_eq!(fs::read_to_string(dir.join("engine-stderr.log")).unwrap(), "moi\n");
        // Dòng đầu phiên mang dấu build và đường python — để đọc lại biết traceback thuộc bản nào.
        let d = dong_dau_phien(3, Path::new("/x/python3"));
        assert!(d.contains("spawn #3") && d.contains("/x/python3") && d.contains(SKY_BUILD));
        let _ = fs::remove_dir_all(&dir);
    }

    /// Con thoát mã 86 → đọc được 86 dù stdout đóng trước khi kernel reap; con không thoát → None sau trần.
    #[test]
    fn doi_ma_thoat_doc_dung_ma() {
        let child = Command::new("sh").args(["-c", "exit 86"]).spawn().unwrap();
        let slot = std::sync::Mutex::new(Some(child));
        assert_eq!(doi_ma_thoat(&slot, std::time::Duration::from_secs(3)), Some(86));
        let child = Command::new("sleep").arg("5").stdin(Stdio::null()).spawn().unwrap();
        let slot = std::sync::Mutex::new(Some(child));
        let t0 = std::time::Instant::now();
        assert_eq!(doi_ma_thoat(&slot, std::time::Duration::from_millis(120)), None);
        assert!(t0.elapsed() < std::time::Duration::from_secs(2));
        let con = slot.lock().unwrap().take();
        if let Some(mut c) = con {
            let _ = c.kill();
            let _ = c.wait();
        }
    }

    #[test]
    fn gio_va_mui_gio() {
        assert_eq!(dinh_dang_gio(0), "1970-01-01 00:00:00");
        assert_eq!(dinh_dang_gio(1_787_356_800), "2026-08-22 00:00:00");
        assert_eq!(phan_tich_lech_mui_gio("+0700"), Some(25_200));
        assert_eq!(phan_tich_lech_mui_gio("-0330"), Some(-12_600));
        assert_eq!(phan_tich_lech_mui_gio("xx"), None);
        assert_eq!(ten_goi_log("2026-08-22 09:05:33"), "SKY-Engine-log-20260822-0905.zip");
    }

    // ── SH-10 phần 3 — tự báo bản mới ───────────────────────────────────────────────────────

    fn ban(version: &str, build: &str) -> BanPhatHanh {
        BanPhatHanh {
            version: version.into(),
            build: build.into(),
            notes: None,
            url: "https://sky.example/SKY%20Engine.dmg".into(),
            min_macos: None,
            sha256: None,
            seq: None,
        }
    }

    /// `2.0.10` PHẢI mới hơn `2.0.9` — so chuỗi thì ngược, và đó là cách một bản mới bị coi là cũ.
    #[test]
    fn so_phien_ban_theo_so_khong_theo_chu() {
        use std::cmp::Ordering::*;
        assert_eq!(so_sanh_phien_ban("2.0.10", "2.0.9"), Greater);
        assert_eq!(so_sanh_phien_ban("2.0.9", "2.0.10"), Less);
        assert_eq!(so_sanh_phien_ban("2.0", "2.0.0"), Equal);
        assert_eq!(so_sanh_phien_ban("v2.1.0", "2.0.9"), Greater);
        assert_eq!(so_sanh_phien_ban("2.0.0-beta", "2.0.0"), Equal);
        // macOS cũng đi qua hàm này: 26.0 mới hơn 13.3, và 9.x không được coi là mới hơn 13.x.
        assert_eq!(so_sanh_phien_ban("26.0", "13.3"), Greater);
        assert_eq!(so_sanh_phien_ban("9.9", "13.3"), Less);
    }

    /// Cùng version, khác GIỜ DỰNG — ca thật của dự án (bốn DMG 21/08 đều là 2.0.0).
    /// Đối chứng âm: thiếu ngày ở một bên thì KHÔNG được báo có bản mới (cài lùi còn tệ hơn).
    #[test]
    fn ban_moi_doc_ca_version_lan_dau_build() {
        let cu = ("2.0.0", "8d7010b 2026-08-22T04:31");
        assert!(co_ban_moi(cu.0, cu.1, &ban("2.0.1", "aaa 2026-08-25T21:40")), "version lớn hơn");
        assert!(co_ban_moi(cu.0, cu.1, &ban("2.0.0", "aaa 2026-08-25T21:40")), "cùng version, dựng sau");
        assert!(!co_ban_moi(cu.0, cu.1, &ban("2.0.0", "aaa 2026-08-21T22:26")), "cùng version, dựng TRƯỚC");
        assert!(!co_ban_moi(cu.0, cu.1, &ban("2.0.0", "8d7010b 2026-08-22T04:31")), "đúng bản đang chạy");
        assert!(!co_ban_moi(cu.0, cu.1, &ban("1.9.9", "aaa 2026-09-01T00:00")), "version nhỏ hơn");
        assert!(!co_ban_moi(cu.0, cu.1, &ban("2.0.0", "chi-co-hash")), "manifest không có ngày");
        assert!(!co_ban_moi(cu.0, "nogit", &ban("2.0.0", "aaa 2026-08-25T21:40")), "bản đang chạy không có ngày");
        assert_eq!(ngay_trong_dau_build("8d7010b+ 2026-08-22T04:31"), Some("2026-08-22T04:31"));
        assert_eq!(ngay_trong_dau_build("nogit"), None);
    }

    /// Cửa https: chặn mọi scheme khác + ký tự điều khiển (chuỗi này đến từ mạng và đi vào argv).
    #[test]
    fn chi_nhan_url_https() {
        assert!(kiem_url_https("https://sky.example/a.dmg"));
        assert!(!kiem_url_https("http://sky.example/a.dmg"));
        assert!(!kiem_url_https("file:///etc/passwd"));
        assert!(!kiem_url_https("javascript:alert(1)"));
        assert!(!kiem_url_https("https://"));
        assert!(!kiem_url_https("https://a b/c"));
        assert!(!kiem_url_https("https://a\nb"));
        assert!(!kiem_url_https(""));
    }

    /// Manifest thật đọc được; manifest có `url` không https bị TỪ CHỐI CẢ GÓI (không phải chỉ
    /// bỏ trường đó) — một bản phát hành mà không mở được link tải là một dải báo vô dụng.
    #[test]
    fn doc_manifest_va_tu_choi_url_la() {
        let m = doc_manifest(
            r#"{"version":"2.0.1","build":"8d7010b 2026-08-25T21:40",
                "notes":"https://sky.example/ghi-chu.html","url":"https://sky.example/a.dmg",
                "minMacos":"13.3","sha256":"3f2a"}"#,
        )
        .expect("manifest đủ trường phải đọc được");
        assert_eq!(m.version, "2.0.1");
        assert_eq!(m.min_macos.as_deref(), Some("13.3"));
        assert_eq!(m.notes.as_deref(), Some("https://sky.example/ghi-chu.html"));
        // Ba trường tuỳ chọn vắng mặt vẫn hợp lệ — Đại ca không phải điền đủ sáu dòng mỗi lần.
        let toi_thieu = doc_manifest(r#"{"version":"2.0.1","url":"https://sky.example/a.dmg"}"#).unwrap();
        assert_eq!(toi_thieu.build, "");
        assert!(toi_thieu.sha256.is_none());
        assert!(doc_manifest(r#"{"version":"2.0.1","url":"http://sky.example/a.dmg"}"#).is_err());
        assert!(doc_manifest(r#"{"version":"2.0.1","url":"https://a/b","notes":"file:///x"}"#).is_err());
        assert!(doc_manifest(r#"{"version":"","url":"https://a/b"}"#).is_err());
        assert!(doc_manifest("<html>404</html>").is_err());
    }

    /// `minMacos` cao hơn máy ⇒ `needs-newer-macos`, KHÔNG phải `available`: mời người ta cài
    /// thứ họ không cài được là quấy rầy. Không đọc được macOS ⇒ vẫn mời (không giấu bản mới).
    #[test]
    fn phan_quyet_ton_trong_min_macos() {
        let m = BanPhatHanh { min_macos: Some("14.0".into()), ..ban("2.0.1", "aaa 2026-08-25T21:40") };
        let cu = ("2.0.0", "8d7010b 2026-08-22T04:31");
        assert_eq!(phan_quyet_ban_moi(cu.0, cu.1, Some("13.3"), &m), "needs-newer-macos");
        assert_eq!(phan_quyet_ban_moi(cu.0, cu.1, Some("14.1"), &m), "available");
        assert_eq!(phan_quyet_ban_moi(cu.0, cu.1, None, &m), "available");
        assert_eq!(phan_quyet_ban_moi(cu.0, cu.1, Some("13.3"), &ban("2.0.1", "aaa 2026-08-25T21:40")), "available");
        assert_eq!(phan_quyet_ban_moi(cu.0, cu.1, Some("13.3"), &ban("2.0.0", "aaa 2026-08-21T22:26")), "current");
    }

    /// Bộ args curl là HỢP ĐỒNG (cùng lệ với ffmpegArgs/ytdlpArgs): thiếu `--proto-redir =https`
    /// là một 302 sang http vẫn đi; thiếu `-f` là trang lỗi HTML lọt vào parser JSON.
    #[test]
    fn argv_curl_du_cua_chan() {
        let a = argv_curl("https://sky.example/updates.json", "2.0.0");
        assert_eq!(a.first().map(String::as_str), Some("-fsSL"));
        assert_eq!(a.last().map(String::as_str), Some("https://sky.example/updates.json"));
        for cap in [("--proto", "=https"), ("--proto-redir", "=https"), ("--max-time", "5"), ("--max-filesize", "65536"), ("--retry", "0")] {
            let i = a.iter().position(|s| s == cap.0).unwrap_or_else(|| panic!("thiếu cờ {}", cap.0));
            assert_eq!(a[i + 1], cap.1, "giá trị sai cho {}", cap.0);
        }
        assert!(a.contains(&"SKY-Engine/2.0.0".to_string()), "user-agent mang phiên bản");
        assert!(a.iter().any(|s| s == "Cache-Control: no-cache"));
    }

    /// LỜI HỨA «app không lặng lẽ gọi ra Internet» — đổi hình từ 22/08 nhưng KHÔNG đổi chất.
    ///
    /// Bản đầu của tính năng này canh `UPDATE_MANIFEST_URL == ""` vì chưa có chỗ host. Đại ca cấp
    /// thư mục Drive ngày 22/08, nên hằng có giá trị và phép thử ấy hết nghĩa. Cái CÒN phải canh:
    ///   · hằng hoặc TRỐNG (không hỏi mạng lần nào), hoặc là một `https://` hợp lệ — không có
    ///     trạng thái thứ ba, và tuyệt đối không `http://` (manifest quyết định app khoe gì với
    ///     người dùng, đi qua đường không mã hoá là để người khác viết hộ);
    ///   · địa chỉ phải trỏ đúng chỗ Đại ca cấp — đổi host là một quyết định, không phải một cú
    ///     sửa tay lẻ; ai đổi thật thì sửa cả dòng này và ghi lý do vào `docs/PHAT-HANH-SU-CO.md` §6.4.
    #[test]
    fn dia_chi_hoi_ban_moi_dung_cho_dai_ca_cap() {
        let u = UPDATE_MANIFEST_URL.trim();
        if u.is_empty() {
            return; // Trống là hợp lệ: app không hỏi mạng.
        }
        assert!(kiem_url_https(u), "UPDATE_MANIFEST_URL phải là https:// hợp lệ, đang là: {u}");
        assert!(
            u.starts_with("https://drive.google.com/drive/folders/"),
            "Chỗ host Đại ca cấp 22/08 là thư mục Drive «SKY Engine Update»; đổi chỗ khác thì sửa cả phép thử này kèm lý do: {u}"
        );
        assert!(id_thu_muc_drive(u).is_some(), "Không bóc được id thư mục từ URL đang cắm: {u}");
    }

    /// curl của hệ phải có thật và nói được https — hệ nào bỏ nó đi thì tính năng kiểm bản mới
    /// câm, và ta muốn biết ở đây chứ không phải ở máy khách.
    ///
    /// Chạy qua chính `duong_curl()` chứ không nướng cứng `/usr/bin/curl`: phép thử phải hỏi
    /// đúng chương trình mà mã sản xuất sẽ gọi, không thì nó xanh trên máy này mà chứng minh
    /// một điều không liên quan gì tới máy kia.
    #[test]
    fn curl_cua_he_ton_tai_va_co_https() {
        let ten = duong_curl();
        let out = lenh(ten)
            .arg("--version")
            .output()
            .unwrap_or_else(|e| panic!("{ten} phải có trên hệ này ({e}) — Windows 10 1803+ có sẵn curl.exe"));
        let s = String::from_utf8_lossy(&out.stdout);
        assert!(s.contains("https"), "curl của hệ không khai protocol https: {s}");
    }

    /// `duong_curl()` phải khớp hệ đang biên dịch. Đối chứng âm thật: trên máy Mac nó KHÔNG được
    /// trả `curl.exe`, và trên Windows nó KHÔNG được trả một đường `/usr/bin/...` không tồn tại.
    #[test]
    fn duong_curl_theo_he() {
        let d = duong_curl();
        if cfg!(target_os = "windows") {
            assert_eq!(d, "curl.exe", "Windows phải để hệ giải curl trên PATH");
        } else {
            assert_eq!(d, "/usr/bin/curl", "macOS phải gọi đường tuyệt đối — PATH của app GUI bị cắt");
            assert!(Path::new(d).is_file(), "{d} phải là file thật trên máy này");
        }
    }

    /// Gói log lấy đủ file log + chỉ .json trong sessions (không ảnh).
    ///
    /// Danh sách có BỐN bản xoay vòng `engine.log.1..4` vì từ 04/09 engine ghi bằng
    /// `RotatingFileHandler` (`engine/server/nhatky.py`, 5 file × 2 MB) chứ không còn đè lên một
    /// bản `.1` duy nhất. Kỳ vọng cũ ở đây chỉ liệt kê `.1` — tức test lạc hậu so với hàm, chứ
    /// hàm không sai: thiếu `.2 .3 .4` là gói log chỉ mang vài phút cuối, đúng phần KHÔNG chứa
    /// nguyên nhân của sự cố xảy ra giữa lô. Thứ tự dưới đây là thứ tự hàm dựng ra, không phải
    /// thứ tự abc.
    #[test]
    fn goi_log_chi_lay_json_sessions() {
        let dir = std::env::temp_dir().join(format!("vongdoi-goilog-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        let ses = dir.join("sessions");
        fs::create_dir_all(&ses).unwrap();
        fs::write(ses.join("retouch-session.json"), "{}").unwrap();
        fs::write(ses.join("thumb.jpg"), "x").unwrap();
        // MiniMax history holds full prompts — it must NEVER go into the log bundle.
        fs::write(ses.join("minimax-history.json"), r#"{"items":[{"prompt":"bí mật"}]}"#).unwrap();
        // HM-AI-16: sổ hàng chờ cũng chở prompt + đường ảnh — cùng luật.
        fs::write(ses.join("minimax-queue.json"), r#"{"items":[{"request":{"prompt":"bí mật"}}]}"#).unwrap();
        let ds = danh_sach_goi_log(&dir.join("logs"), Some(&ses));
        let ten: Vec<&str> = ds.iter().map(|(_, n)| n.as_str()).collect();
        assert_eq!(
            ten,
            vec![
                "engine.log",
                "engine-stderr.log",
                "engine-stderr.log.1",
                "engine.log.1",
                "engine.log.2",
                "engine.log.3",
                "engine.log.4",
                "sessions/retouch-session.json",
            ]
        );
        let _ = fs::remove_dir_all(&dir);
    }

    /* ── HM-KT-20 · CHE BẢN CHÉP TRONG GÓI LOG (26/09) ─────────────────────────────────────────────────────────
       Fixture CHUNG với `engine/tests/test_che_chung.py`: `ra` sinh từ bản Python — bản Rust lệch một ký tự là đỏ. */
    const NHA_GIA: &str = "/Users/khach-gia";

    #[test]
    fn che_nhay_cam_khop_fixture_chung() {
        let d: serde_json::Value =
            serde_json::from_str(include_str!("../../../engine/tests/che_nhay_cam.json")).expect("fixture");
        let nha = d["nha"].as_str().unwrap();
        let ca = d["ca"].as_array().unwrap();
        assert!(ca.len() >= 20, "fixture chỉ có {} ca", ca.len());
        let lech: Vec<String> = ca
            .iter()
            .filter_map(|c| {
                let (vao, ra) = (c[0].as_str().unwrap(), c[1].as_str().unwrap());
                let rust = che_nhay_cam(vao, nha);
                (rust != ra).then(|| format!("{vao:?}\n   Python {ra:?}\n   Rust   {rust:?}"))
            })
            .collect();
        assert!(lech.is_empty(), "{}", lech.join("\n"));
    }

    #[test]
    fn che_json_giu_json_doc_duoc_va_quan_he() {
        let p = format!("{NHA_GIA}/Khách/Cưới Minh-Lan/IMG_0042.CR3");
        let goc = serde_json::json!({
            "photos": [{ "path": p, "params": { "exposure": 0.35, "crop": [0.1, 0.2] }, "rating": 3 }],
            "sources": [{ "id": "s1", "sourcePath": p }],
            "outputDir": format!("{NHA_GIA}/Desktop/xuất"),
            "buois": [{ "id": "b1", "tenKhach": "Minh Lan", "ghiChu": "watermark: không thấy" }],
            "ghiChuKhach": { "p1": "cô dâu muốn gầy hơn" },
            "password": "MatKhau!2026",
            "rong": null,
        })
        .to_string();
        let ra = che_json(&goc, NHA_GIA);
        let v: serde_json::Value = serde_json::from_str(&ra).expect("bản chép vẫn là JSON hợp lệ");
        for lo in [NHA_GIA, "Minh-Lan", "Minh Lan", "gầy hơn", "MatKhau"] {
            assert!(!ra.contains(lo), "lọt «{lo}»:\n{ra}");
        }
        // Quan hệ và số liệu chẩn đoán còn nguyên: cùng đường ⇒ cùng tên file ở hai chỗ, tham số không đổi.
        assert_eq!(v["photos"][0]["path"], "IMG_0042.CR3");
        assert_eq!(v["photos"][0]["path"], v["sources"][0]["sourcePath"]);
        assert_eq!(v["photos"][0]["params"]["exposure"], 0.35);
        assert_eq!(v["photos"][0]["rating"], 3);
        assert_eq!(v["outputDir"], "~/Desktop/xuất");
        assert_eq!(v["buois"][0]["id"], "b1");
        assert_eq!(v["buois"][0]["tenKhach"], "***");
        assert_eq!(v["buois"][0]["ghiChu"], "watermark: không thấy");
        assert_eq!(v["ghiChuKhach"], "***");
        assert_eq!(v["password"], "***");
        assert!(v["rong"].is_null());
        // JSON hỏng ⇒ che như văn bản, không vứt, không để lọt.
        let hong = che_json(&format!("{{\"path\": \"{p}\""), NHA_GIA);
        assert!(hong.contains("IMG_0042.CR3") && !hong.contains("Minh-Lan"), "{hong}");
    }

    /// Sân thử dưới temp: nguồn log + phiên mang đường RIÊNG TƯ giả, `tam`/`ra` riêng để đếm cái gì còn sót.
    #[cfg(target_os = "macos")]
    fn san_goi_log(ten: &str) -> (PathBuf, Vec<(PathBuf, String)>) {
        let san = std::env::temp_dir().join(format!("vongdoi-che-{ten}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&san);
        let (logs, ses) = (san.join("logs"), san.join("sessions"));
        for d in [&logs, &ses, &san.join("tam"), &san.join("desktop")] {
            fs::create_dir_all(d).unwrap();
        }
        fs::write(
            logs.join("engine-stderr.log"),
            format!("spawn gen 1 python={NHA_GIA}/Library/Application Support/RetouchEngine/venv/bin/python3\n\
                     Traceback: cannot open {NHA_GIA}/Khách/Cưới Minh-Lan/IMG_0042.CR3 (errno 13)\n"),
        )
        .unwrap();
        fs::write(
            ses.join("retouch-session.json"),
            format!(r#"{{"photos":[{{"path":"{NHA_GIA}/Khách/Cưới Minh-Lan/IMG_0042.CR3","params":{{"exposure":0.35}}}}]}}"#),
        )
        .unwrap();
        let nguon = danh_sach_goi_log(&logs, Some(&ses));
        (san, nguon)
    }

    #[cfg(target_os = "macos")]
    fn giai_zip(zip: &Path, vao: &Path) -> String {
        let st = Command::new("/usr/bin/ditto").args(["-x", "-k"]).arg(zip).arg(vao).status().unwrap();
        assert!(st.success(), "giải nén {zip:?}");
        let mut chu = String::new();
        for f in ["engine-stderr.log", "sessions/retouch-session.json", "may.txt"] {
            chu.push_str(&fs::read_to_string(vao.join(f)).unwrap_or_else(|_| panic!("thiếu {f} trong gói")));
        }
        chu
    }

    #[cfg(target_os = "macos")]
    #[test]
    fn goi_log_che_ban_chep_giu_goc_va_don_khi_hong() {
        let (san, nguon) = san_goi_log("mot");
        let goc: Vec<Vec<u8>> = nguon.iter().filter(|(p, _)| p.is_file()).map(|(p, _)| fs::read(p).unwrap()).collect();
        // Đối chứng dương: NGUỒN mang đúng thứ phải che — grep trên gói thô sẽ thấy.
        assert!(goc.iter().all(|b| String::from_utf8_lossy(b).contains(NHA_GIA)));
        let (zip, n) = dong_goi_log(&nguon, "app: SKY\n", NHA_GIA, &san.join("tam"), &san.join("desktop"), "goi.zip").unwrap();
        assert_eq!(n, 2);
        let chu = giai_zip(&zip, &san.join("giai"));
        assert!(!chu.contains(NHA_GIA) && !chu.contains("Minh-Lan"), "lọt đường riêng tư:\n{chu}");
        assert!(chu.contains("IMG_0042.CR3") && chu.contains("~/Library/Application Support") && chu.contains("(errno 13)"), "{chu}");
        serde_json::from_str::<serde_json::Value>(&fs::read_to_string(san.join("giai/sessions/retouch-session.json")).unwrap())
            .expect("phiên trong gói vẫn là JSON");
        // File GỐC không đổi một byte; thư mục tạm đã dọn.
        let sau: Vec<Vec<u8>> = nguon.iter().filter(|(p, _)| p.is_file()).map(|(p, _)| fs::read(p).unwrap()).collect();
        assert_eq!(goc, sau);
        assert_eq!(fs::read_dir(san.join("tam")).unwrap().count(), 0, "thư mục tạm còn sót");
        // Đường HỎNG (nơi ghi .zip không có): lỗi rõ, không sót thư mục tạm, không sót .zip dở.
        let hong = dong_goi_log(&nguon, "", NHA_GIA, &san.join("tam"), &san.join("khong-co"), "goi.zip");
        assert!(hong.is_err());
        assert_eq!(fs::read_dir(san.join("tam")).unwrap().count(), 0, "đường hỏng để sót thư mục tạm");
        let _ = fs::remove_dir_all(&san);
    }

    /// Hai lượt gói CÙNG LÚC trong một tiến trình (cùng pid, cùng phút): trước đây chung `sky-log-<pid>` — lượt sau
    /// `remove_dir_all` thư mục lượt trước đang nén — và chung tên `.zip`. Nay mỗi lượt một thư mục + một tên của riêng nó.
    #[cfg(target_os = "macos")]
    #[test]
    fn hai_luot_goi_cung_luc_khong_dam_nhau() {
        let (san, nguon) = san_goi_log("song-song");
        let (tam, ra) = (san.join("tam"), san.join("desktop"));
        let kq: Vec<(PathBuf, usize)> = std::thread::scope(|s| {
            let luot: Vec<_> = (0..4).map(|_| s.spawn(|| dong_goi_log(&nguon, "may\n", NHA_GIA, &tam, &ra, "cung-ten.zip").unwrap())).collect();
            luot.into_iter().map(|h| h.join().unwrap()).collect()
        });
        let mut duong: Vec<&PathBuf> = kq.iter().map(|(p, _)| p).collect();
        duong.sort();
        duong.dedup();
        assert_eq!(duong.len(), 4, "bốn lượt phải ra bốn .zip riêng: {duong:?}");
        for (i, (zip, n)) in kq.iter().enumerate() {
            assert_eq!(*n, 2);
            let chu = giai_zip(zip, &san.join(format!("giai-{i}")));
            assert!(chu.contains("IMG_0042.CR3") && !chu.contains(NHA_GIA));
        }
        assert_eq!(fs::read_dir(&tam).unwrap().count(), 0, "thư mục tạm còn sót");
        let _ = fs::remove_dir_all(&san);
    }

    /* ── MÓC PANIC (12/09, C45) ───────────────────────────────────────────────────────────────
       Bản phát hành `panic = "abort"` ⇒ webview chết cùng tiến trình ⇒ máy gom sự cố ở tầng JS
       không kịp nói gì. Phép dưới đo CẢ CHUỖI: cài móc → panic thật (bắt bằng `catch_unwind`,
       profile test vẫn unwind) → đòi một dòng trong `engine-stderr.log`. Bỏ `cai_moc_panic_voi`
       đi là phép này ĐỎ — đó là đối chứng của nó. */
    static DUONG_LOG_THU: std::sync::OnceLock<PathBuf> = std::sync::OnceLock::new();
    fn duong_log_thu() -> Option<PathBuf> {
        DUONG_LOG_THU.get().cloned()
    }

    #[test]
    fn moc_panic_de_lai_mot_dong() {
        let dir = std::env::temp_dir().join("sky-moc-panic-test");
        let _ = fs::remove_dir_all(&dir);
        DUONG_LOG_THU.set(dir.clone()).expect("chỉ đặt một lần");

        cai_moc_panic_voi(duong_log_thu);
        let r = std::panic::catch_unwind(|| panic!("dau-hieu-rieng-cua-phep-nay"));
        let _ = std::panic::take_hook(); // trả móc mặc định lại cho các phép khác
        assert!(r.is_err(), "catch_unwind phải bắt được cú panic");

        let log = fs::read_to_string(dir.join("engine-stderr.log")).expect("móc phải ghi file log");
        assert!(log.contains("[panic]"), "{log}");
        assert!(log.contains("dau-hieu-rieng-cua-phep-nay"), "{log}");
        assert!(log.contains("vongdoi.rs:"), "phải có vị trí file:dòng — {log}");
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn cau_panic_dung_khuon() {
        assert_eq!(cau_panic(Some("src/x.rs:9"), "vo"), "[panic] src/x.rs:9 — vo");
        // Panic không có location vẫn phải ra một dòng đọc được, không được rỗng.
        assert_eq!(cau_panic(None, "vo"), "[panic] khong-ro-vi-tri — vo");
    }

    #[test]
    fn duong_log_som_dung_cho_voi_duong_cua_app() {
        // Móc chạy trước `AppHandle`, nên nó phải ra ĐÚNG thư mục mà `engine_logs_dir` ra —
        // hai đường khác nhau là hai file log, đúng cái bẫy support mà đầu file đã ghi.
        let home = PathBuf::from("/Users/ai-do");
        let cho = engine_data_dir_from(&home, "macos", None, None).join("logs");
        assert_eq!(cho, home.join("Library/Application Support/RetouchEngine/logs"));
    }

    /* ── Đường Drive của bản cập nhật (22/08) ─────────────────────────────────────────────────
       Ba hàm thuần này là TOÀN BỘ phần có thể sai mà không cần mạng: bóc id thư mục, tìm id file
       trong trang liệt kê, dựng URL tải. Phần còn lại chỉ là hai lượt curl. HTML mẫu dưới đây
       chép đúng khuôn `embeddedfolderview` đo ngày 22/08 (class `flip-entry` / `flip-entry-title`),
       kèm một mục NHIỄU đứng trước để bắt lỗi «lấy nhầm id của file bên trên». */
    #[test]
    fn boc_id_thu_muc_drive() {
        assert_eq!(
            id_thu_muc_drive("https://drive.google.com/drive/folders/1zN6QhGfisS1BQ65xvxG3t83mnEXaCPB5?usp=sharing").as_deref(),
            Some("1zN6QhGfisS1BQ65xvxG3t83mnEXaCPB5")
        );
        assert_eq!(
            id_thu_muc_drive("https://drive.google.com/drive/folders/1zN6QhGfisS1BQ65xvxG3t83mnEXaCPB5/").as_deref(),
            Some("1zN6QhGfisS1BQ65xvxG3t83mnEXaCPB5")
        );
        // Link FILE trực tiếp hay host khác: KHÔNG phải thư mục ⇒ dùng thẳng, không liệt kê.
        assert!(id_thu_muc_drive("https://example.com/updates.json").is_none());
        assert!(id_thu_muc_drive("https://drive.google.com/file/d/1zN6QhGfisS1BQ65xvxG3t83mnEXa/view").is_none());
        // Id cụt (dưới 20 ký tự) là dấu hiệu cắt nhầm — thà bỏ qua còn hơn hỏi nhầm địa chỉ.
        assert!(id_thu_muc_drive("https://drive.google.com/drive/folders/abc").is_none());
    }

    #[test]
    fn tim_updates_json_trong_trang_liet_ke() {
        let html = concat!(
            r#"<div class="flip-entry" id="entry-1AAAAAAAAAAAAAAAAAAAAAAAAAAAnhieu">"#,
            r#"<div class="flip-entry-info"><div class="flip-entry-title">SKY Engine 2.0.dmg</div></div></div>"#,
            r#"<div class="flip-entry" id="entry-1BBBBBBBBBBBBBBBBBBBBBBBBBBthat">"#,
            r#"<div class="flip-entry-info"><div class="flip-entry-title">updates.json</div></div></div>"#,
        );
        assert_eq!(
            tim_file_id_trong_html(html, "updates.json").as_deref(),
            Some("1BBBBBBBBBBBBBBBBBBBBBBBBBBthat")
        );
        // Thư mục chưa có manifest ⇒ None ⇒ check_update trả Err ⇒ giao diện nuốt khi tự động.
        assert!(tim_file_id_trong_html(html, "khong-co.json").is_none());
        assert!(tim_file_id_trong_html("", "updates.json").is_none());
    }

    #[test]
    fn url_drive_dung_khuon() {
        assert_eq!(
            url_liet_ke_drive("FOLDER"),
            "https://drive.google.com/embeddedfolderview?id=FOLDER#list"
        );
        assert_eq!(
            url_tai_file_drive("FILE"),
            "https://drive.usercontent.google.com/download?id=FILE&export=download"
        );
        // Cả hai phải qua được cửa https của chính app.
        assert!(kiem_url_https(&url_liet_ke_drive("FOLDER")));
        assert!(kiem_url_https(&url_tai_file_drive("FILE")));
        assert!(kiem_url_https(UPDATE_MANIFEST_URL));
    }
}

#[cfg(test)]
mod seq_tests {
    use super::*;

    #[test]
    fn ky_danh_so_thang_so() {
        // 2.0.0 (kỳ 2) phải MỚI HƠN 6.1.0 (kỳ 1) — chính ca đặt lại số ngày 04/09.
        assert!(seq_cua("2.0.0", 2) > seq_cua("6.1.0", 1));
        assert!(seq_cua("2.1.0", 2) > seq_cua("2.0.0", 2));
        assert!(seq_cua("3.0.0", 2) > seq_cua("2.9.0", 2));
        // 1.2.0 (kỳ 3) phải MỚI HƠN 2.9.0 (kỳ 2) — ca đặt lại số ngày 07/09. Đây là phép canh
        // đúng cái lỗi không-có-triệu-chứng: giữ kỳ cũ thì vế này SAI, và mọi máy đã cài 2.9 im
        // lặng không bao giờ thấy bản mới nữa.
        assert!(seq_cua("1.2.0", 3) > seq_cua("2.9.0", 2));
        // 1.1.0 (kỳ 4) phải MỚI HƠN 3.5.0 (kỳ 3, bản REVIEW cuối trước lần đặt lại 27/09), và bản kế 1.2.0 cùng kỳ
        // phải mới hơn 1.1.0: cũ → 1.1 → kế, đúng dòng cập nhật máy đã cài 3.5 sẽ đi.
        assert!(seq_cua("1.1.0", 4) > seq_cua("3.5.0", 3));
        assert_eq!(seq_cua("1.1.0", 4), 4_010_100);
        assert!(seq_cua("1.2.0", 4) > seq_cua("1.1.0", 4));
        // Và hằng ĐANG DÙNG phải là kỳ 4 — nếu ai đó hạ nó mà quên, các phép trên vẫn xanh vì chúng
        // truyền kỳ bằng tay; phép này mới bắt được.
        assert_eq!(KY_DANH_SO, 4);
    }

    #[test]
    fn manifest_co_seq_thi_so_seq_khong_so_so() {
        let m = BanPhatHanh {
            version: "2.0.0".into(),
            build: "abc1234 2026-09-04T07:00".into(),
            url: "https://drive.google.com/x".into(),
            min_macos: None,
            sha256: None,
            /* KỲ ĐANG HÀNH, không phải một số ghim (sửa 07/09 v8). Bản cũ ghim `2`, nên lượt
               nâng kỳ 2 → 3 làm phép dưới SAI TIỀN ĐỀ: máy chạy 1.9.0 được tính ở kỳ 3 (seq
               3 019 000) trong khi manifest còn ở kỳ 2 (2 020 000) — tức máy MỚI HƠN manifest,
               đúng về ngữ nghĩa nhưng không còn là ca mà phép này muốn đo. Đo cơ chế thì lấy
               cùng kỳ mà `co_ban_moi` đang lấy, và phép sống qua mọi lần đặt lại số sau. */
            seq: Some(seq_cua("2.0.0", KY_DANH_SO)),
            notes: None,
        };
        // Máy đang chạy 2.0.0 cùng kỳ ⇒ cùng seq ⇒ so ngày ⇒ không mới.
        assert!(!co_ban_moi("2.0.0", "abc1234 2026-09-04T07:00", &m));
        // Máy đang chạy 1.9.0 CÙNG KỲ ⇒ seq nhỏ hơn ⇒ có bản mới dù so số kiểu cũ có thể nói khác.
        assert!(co_ban_moi("1.9.0", "abc0000 2026-09-03T00:00", &m));
    }
}
