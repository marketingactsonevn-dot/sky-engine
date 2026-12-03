//! WORKSPACE DOWNLOAD — phần native của DOWNLOAD::ENGINE.
//!
//! Viết theo đúng khuôn `cut.rs`: tìm binary (bản kèm đi trước PATH), spawn, đọc tiến độ theo dòng,
//! giết được theo id. Khác `cut.rs` ở bốn chỗ, và cả bốn đều có lý do ghi ngay tại chỗ:
//!
//!   1. THỨ TỰ TÌM ĐẢO LẠI: `appDataDir` TRƯỚC sidecar. Đây là thứ làm cho nút «Cập nhật yt-dlp»
//!      có tác dụng mà không đụng một byte nào trong `.app` — sửa file trong bundle là hỏng chữ ký
//!      và macOS chặn lần mở sau.
//!   2. TIẾN TRÌNH CON CHẠY TRONG NHÓM RIÊNG. yt-dlp tự spawn ffmpeg để ghép hình+tiếng; giết mỗi
//!      con trực tiếp thì ffmpeg mồ côi ghi tiếp vào thư mục người dùng — đúng tiền lệ đã có trong
//!      repo này. `process_group(0)` + `kill -9 -<pgid>` giết cả chùm.
//!   3. FILE DỞ NẰM TRONG THƯ MỤC TẠM CỦA RIÊNG TASK (`-P temp:…`), không nằm lẫn trong thư mục
//!      Tải về. Huỷ = xoá nguyên thư mục đó, không có phép đoán «file nào là rác của ai».
//!   4. MẢNG ARGS ĐẾN TỪ JAVASCRIPT, kể cả lệnh probe. `src/download/engine/ytdlpArgs.ts` là chỗ
//!      duy nhất dựng lệnh (`WS-DOWNLOAD.md` §2) — nên module này KHÔNG tự ghép một cờ nào cho
//!      yt-dlp, chỉ thêm đường dẫn binary và biến môi trường.
//!
//! ffmpeg dùng CHUNG với Fast Cut (`cut::find_binary("ffmpeg")`) — không đóng gói bản thứ hai.

use std::collections::HashMap;
use std::io::{BufRead, BufReader};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_dialog::DialogExt;

use crate::cut;

// ─────────────────────────────────────────────────────────────────────────────
// Tìm yt-dlp và deno
// ─────────────────────────────────────────────────────────────────────────────

/// Chỗ yt-dlp thật sự nằm trên một máy không khởi động app từ shell đăng nhập.
///
/// Cùng lý do với `cut::EXTRA_DIRS`: app GUI trên macOS thừa hưởng một `PATH` tối thiểu, nên bản
/// Homebrew ở `/opt/homebrew/bin` vô hình với `Command::new` — triệu chứng là «chạy trong Terminal
/// thì được, trong app thì không tìm thấy».
#[cfg(target_os = "macos")]
const EXTRA_DIRS: &[&str] = &["/opt/homebrew/bin", "/usr/local/bin", "/opt/local/bin", "/usr/bin"];

/// Windows: không có chuyện `PATH` của app GUI bị cắt như macOS, nên đây chỉ là lưới hứng cho
/// bản ffmpeg người dùng tự giải nén vào một chỗ quen thuộc. Giữ CÙNG danh sách với `cut.rs`
/// (`EXTRA_DIRS` ở đó) — hai workspace tìm ffmpeg ở hai bộ chỗ khác nhau là kiểu lỗi «Fast Cut
/// thấy mà Download không thấy», không ai đoán ra.
#[cfg(target_os = "windows")]
const EXTRA_DIRS: &[&str] = &[
    "C:\\ffmpeg\\bin",
    "C:\\Program Files\\ffmpeg\\bin",
    "C:\\ProgramData\\chocolatey\\bin",
];

#[cfg(not(any(target_os = "macos", target_os = "windows")))]
const EXTRA_DIRS: &[&str] = &["/usr/local/bin", "/usr/bin"];

fn binary_name(stem: &str) -> String {
    if cfg!(target_os = "windows") {
        format!("{stem}.exe")
    } else {
        stem.to_string()
    }
}

/// Tên file sidecar NHƯ TAURI ĐÓNG GÓI: `<tên>-<bộ ba đích><đuôi exe>`.
///
/// `SKY_TARGET` do `build.rs` đóng vào từ biến `TARGET` của cargo, nên nó luôn là bộ ba của
/// chính bản đang biên dịch: `yt-dlp-aarch64-apple-darwin` ở đây, `yt-dlp-x86_64-pc-windows-msvc.exe`
/// trên máy Windows. Chép tay bộ ba của máy Mac vào mã là cách để `cargo test` bên kia lặng lẽ
/// bỏ qua phép thử («không thấy file thì return») thay vì chạy — một lưới thủng, tệ hơn lưới đỏ.
#[cfg(test)]
fn ten_sidecar(stem: &str) -> String {
    format!("{stem}-{}{}", env!("SKY_TARGET"), std::env::consts::EXE_SUFFIX)
}

/// `Command::new` không cửa sổ console đen trên Windows — bản dùng chung ở `lenh.rs` (gộp
/// 27/08 từ ba bản trùng byte). Giữ tên cũ `command` để mọi chỗ gọi trong file không đổi.
use crate::lenh::{kill_group, lenh as command, lenh_nhom};

fn first_file_in<I: IntoIterator<Item = PathBuf>>(dirs: I, name: &str) -> Option<PathBuf> {
    dirs.into_iter()
        .map(|dir| dir.join(name))
        .find(|candidate| candidate.is_file())
}

/// Thư mục Tauri đặt sidecar: cạnh chính file thực thi của app.
fn sidecar_dir() -> Option<PathBuf> {
    std::env::current_exe().ok().and_then(|exe| exe.parent().map(Path::to_path_buf))
}

/// Thư mục dữ liệu của app — nơi bản yt-dlp TỰ CẬP NHẬT được ghi vào.
fn data_dir(app: &AppHandle) -> Option<PathBuf> {
    app.path().app_data_dir().ok()
}

/// Đường dẫn bản yt-dlp mà nút «Cập nhật» sẽ ghi đè lên.
fn managed_ytdlp(app: &AppHandle) -> Option<PathBuf> {
    data_dir(app).map(|dir| dir.join(binary_name("yt-dlp")))
}

/// Tìm yt-dlp. **`appDataDir` TRƯỚC sidecar** — xem ghi chú 1 ở đầu file.
///
/// Cập nhật hỏng nửa chừng thì `appDataDir` không có file nào hợp lệ (bản mới chỉ được đổi tên vào
/// đó SAU khi `--version` chạy thành công), nên hàm này tự rơi về sidecar và app vẫn tải được. Đó
/// là toàn bộ ý nghĩa của thứ tự này: không bao giờ để app vào trạng thái không có yt-dlp nào dùng
/// được.
pub fn find_ytdlp(app: &AppHandle) -> Option<PathBuf> {
    let name = binary_name("yt-dlp");

    if let Some(managed) = managed_ytdlp(app) {
        if managed.is_file() {
            return Some(managed);
        }
    }
    if let Some(found) = first_file_in(sidecar_dir(), &name) {
        return Some(found);
    }
    if let Ok(path) = std::env::var("PATH") {
        if let Some(found) = first_file_in(std::env::split_paths(&path), &name) {
            return Some(found);
        }
    }
    first_file_in(EXTRA_DIRS.iter().map(PathBuf::from), &name)
}

/// `PATH` cho tiến trình con, có thư mục sidecar đứng ĐẦU.
///
/// **Đây là thứ làm YouTube chạy được trên máy cài từ `.dmg`.** yt-dlp cần một JS runtime (deno /
/// node / bun) để chạy `yt-dlp-ejs`; thiếu nó thì YouTube gãy với một lỗi khó hiểu. Máy dev có Node
/// nên lúc dev không thấy gì sai — đúng loại bẫy chỉ lộ ra ở máy người dùng. Bản cài mang theo
/// `deno` cạnh file thực thi, và yt-dlp chỉ tìm thấy nó nếu thư mục ấy có trong `PATH` của tiến
/// trình con.
///
/// Thư mục Homebrew được nối THÊM vào đuôi chứ không thay thế: máy dev vẫn dùng được `deno`/`node`
/// cài lẻ khi chưa chạy `dong-goi-ytdlp.sh`.
fn child_path() -> std::ffi::OsString {
    let mut dirs: Vec<PathBuf> = Vec::new();
    if let Some(dir) = sidecar_dir() {
        dirs.push(dir);
    }
    if let Ok(path) = std::env::var("PATH") {
        dirs.extend(std::env::split_paths(&path));
    }
    dirs.extend(EXTRA_DIRS.iter().map(PathBuf::from));
    std::env::join_paths(dirs).unwrap_or_else(|_| std::env::var_os("PATH").unwrap_or_default())
}

/// Một `Command` đã cắm sẵn `PATH` mở rộng. Mọi lần spawn yt-dlp phải đi qua đây.
/// Thư mục plugin của yt-dlp, nếu CÓ THẬT trên đĩa.
///
/// Ở đây có một plugin duy nhất: tắt `impersonate` cho TikTok (xem
/// `plugins/yt-dlp-plugins/skyengine/…/tiktok_no_impersonate.py` và §L-1ter của
/// `docs/BAY-NATIVE.md`). Thiếu nó là mọi link TikTok chết «Unexpected response».
///
/// VÌ SAO NẠP TỪ RUST CHỨ KHÔNG PHẢI TỪ `ytdlpArgs.ts`: file kia là hàm THUẦN chạy trong webview
/// — không có filesystem để hỏi thư mục có tồn tại không, và bộ kiểm của nó so từng chuỗi args
/// với một bảng cố định. Đường dẫn plugin là chuyện MÔI TRƯỜNG CHẠY (giống `PATH` và chỗ nằm của
/// binary), mà môi trường chạy vốn là việc của file này.
///
/// VÌ SAO PHẢI KIỂM TỒN TẠI: `--plugin-dirs` trỏ vào thư mục không có làm yt-dlp chết ở MỌI trang,
/// không riêng TikTok — biến một tính năng thiếu thành một app hỏng.
///
/// VÌ SAO KHÔNG ĐỂ CẠNH BINARY (yt-dlp tự dò `<thư mục exe>/yt-dlp-plugins`, không cần cờ): trong
/// bản cài, thư mục exe là `Contents/MacOS`, mà macOS chỉ cho phép MÃ THỰC THI nằm ở đó — một
/// file `.py` lạc vào là `codesign` từ chối ký cả app («code object is not signed at all»,
/// đo được 18/08). Nên plugin nằm ở `Contents/Resources` và được trỏ tới bằng cờ.
fn ytdlp_plugin_dir(app: &AppHandle) -> Option<PathBuf> {
    let mut ung_vien: Vec<PathBuf> = Vec::new();
    if let Ok(res) = app.path().resource_dir() {
        ung_vien.push(res.join("yt-dlp-plugins"));
    }
    // Bản dev: `npm run desktop` chép plugin cạnh binary trong `target/debug`.
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            ung_vien.push(dir.join("yt-dlp-plugins"));
        }
    }
    ung_vien.into_iter().find(|p| p.is_dir())
}

fn ytdlp_command(app: &AppHandle) -> Result<Command, String> {
    let binary = find_ytdlp(app).ok_or_else(|| {
        "yt-dlp was not found. The installer must bundle it — run: bash app/dong-goi-ytdlp.sh and rebuild."
            .to_string()
    })?;
    // ĐƯỜNG DẪN CHÍNH TẮC (canonicalize): bootloader PyInstaller chỉ nhận chế độ «con» khi
    // `_PYI_ARCHIVE_FILE` trùng đúng đường dẫn thật của file đang chạy — qua symlink là nó bung
    // lại từ đầu (đo 22/08: symlink 7,5 s, đường thật 0,18 s). Bản cài không có symlink, nhưng
    // sân cargo/test thì có, và một cú «chậm lại lặng lẽ» là đúng thứ không nên để xảy ra.
    let binary = binary.canonicalize().unwrap_or(binary);
    let mut cmd = command(&binary);
    cmd.env("PATH", child_path());
    // Bung sẵn một lần, mọi lượt sau khởi động trong ~0,2 s thay vì 7–9 s — xem `pyi_home_for`.
    if let Some(home) = pyi_home_for(app, &binary) {
        cmd.env("_PYI_PARENT_PROCESS_LEVEL", "0")
            .env("_PYI_APPLICATION_HOME_DIR", &home)
            .env("_PYI_ARCHIVE_FILE", &binary);
    }
    if let Some(dir) = ytdlp_plugin_dir(app) {
        cmd.arg("--plugin-dirs").arg(dir);
    }
    Ok(cmd)
}

// ─────────────────────────────────────────────────────────────────────────────
// Bung sẵn PyInstaller — vì sao mỗi lượt yt-dlp mất 7–9 giây chỉ để KHỞI ĐỘNG (DL-02, 22/08)
// ─────────────────────────────────────────────────────────────────────────────
//
// `yt-dlp_macos` là gói PyInstaller ONEFILE: mỗi lần chạy, tiến trình cha bung Python + ~140 file
// (.so, framework, zip) ra một thư mục `/var/folders/…/_MEIxxxx` MỚI, spawn chính nó làm tiến trình
// con với ba biến môi trường trỏ vào thư mục đó, rồi XOÁ thư mục khi con thoát. Đo 22/08:
// `time yt-dlp --version` = 7,5–8,9 s wall mà CPU chỉ 0,4 s — `sample` cho thấy 96 % mẫu đứng ở
// `dlopen` → `__fcntl` trong dyld: macOS KIỂM CHỮ KÝ từng file vừa bung vì chúng là inode mới.
// Ba lượt song song (3 probe lúc dán link) = 30–45 s; app gọi tới 7 lượt chồng nhau lúc vào workspace.
//
// Cách chữa: bung ĐÚNG MỘT LẦN vào `appDataDir/ytdlp-unpacked/<khoá>/` rồi spawn yt-dlp ở chế độ
// «tiến trình con» bằng chính ba biến mà bootloader dùng nội bộ (`_PYI_PARENT_PROCESS_LEVEL=0`,
// `_PYI_APPLICATION_HOME_DIR`, `_PYI_ARCHIVE_FILE`) — bootloader thấy biến là bỏ bước bung, đọc
// PYZ thẳng từ file gốc. Đo 22/08 (2026.08.19): lượt đầu sau khi bung 7,2 s (hệ kiểm chữ ký, trả
// một lần — chính là lượt `--version` nghiệm thu dưới đây), MỌI lượt sau 0,18 s; ba lượt song song
// 0,22 s tổng so với 21,2 s khi không bung sẵn.
//
// Khoá cache = kích thước + mtime của binary: «Cập nhật yt-dlp» ghi file mới vào appDataDir →
// khoá đổi → bung lại, thư mục khoá cũ bị dọn. Thư mục chỉ được dùng khi có dấu `.ready`, và dấu
// đó chỉ ghi sau khi `--version` chạy ĐƯỢC ở chế độ này — bootloader đổi tên biến ở một bản
// PyInstaller tương lai thì app tự rơi về cách spawn thường (chậm nhưng chạy), không chết.
//
// Định dạng PKG của PyInstaller (bản 6.x, đã đối chiếu trên yt-dlp 2026.07 và 2026.08): cookie
// 88 byte `MEI\x0c\x0b\x0a\x0b\x0e` + len + toc_pos + toc_len + pyvers + pylib[64] (big-endian)
// nằm ở CUỐI archive; archive bắt đầu tại `cookie_end - len`. TOC: dãy entry
// {entry_len u32, pos u32, clen u32, ulen u32, flag u8, type u8, name…}. Chỉ ba loại được bung:
// `b` (binary, 0700) · `x` (data, 0600) · `n` (symlink, nội dung = đích). PYZ (`z`) và mã bootstrap
// (`m`/`s`) ở lại trong file gốc. Đã so 137 file bung tay với 137 entry b+x: khớp 1-1.

const PYI_COOKIE_MAGIC: &[u8; 8] = b"MEI\x0c\x0b\x0a\x0b\x0e";
const PYI_COOKIE_LEN: usize = 88;
const PYI_READY_MARK: &str = ".ready";

struct PyiEntry {
    pos: u64,
    compressed_len: usize,
    compressed: bool,
    kind: u8,
    name: String,
}

fn be_u32(bytes: &[u8], at: usize) -> Option<u32> {
    bytes.get(at..at + 4).map(|b| u32::from_be_bytes([b[0], b[1], b[2], b[3]]))
}

/// Đọc TOC — trả `(offset đầu archive, entries)`. `None` nếu file không phải gói PyInstaller.
fn pyi_read_toc(data: &[u8]) -> Option<(u64, Vec<PyiEntry>)> {
    let cookie_at = data
        .windows(PYI_COOKIE_MAGIC.len())
        .rposition(|w| w == PYI_COOKIE_MAGIC)?;
    let archive_len = be_u32(data, cookie_at + 8)? as usize;
    let toc_pos = be_u32(data, cookie_at + 12)? as usize;
    let toc_len = be_u32(data, cookie_at + 16)? as usize;
    let cookie_end = cookie_at + PYI_COOKIE_LEN;
    let start = cookie_end.checked_sub(archive_len)?;
    let mut off = start.checked_add(toc_pos)?;
    let end = off.checked_add(toc_len)?;
    if end > data.len() {
        return None;
    }
    let mut entries = Vec::new();
    while off + 18 <= end {
        let entry_len = be_u32(data, off)? as usize;
        if entry_len < 18 || off + entry_len > end {
            return None;
        }
        let pos = be_u32(data, off + 4)? as u64;
        let clen = be_u32(data, off + 8)? as usize;
        let compressed = data[off + 16] == 1;
        let kind = data[off + 17];
        let name = String::from_utf8_lossy(&data[off + 18..off + entry_len])
            .trim_end_matches('\0')
            .to_string();
        entries.push(PyiEntry { pos, compressed_len: clen, compressed, kind, name });
        off += entry_len;
    }
    Some((start as u64, entries))
}

/// Tên entry phải nằm GỌN trong thư mục đích — một entry `../x` trong archive là đường ghi ra ngoài.
fn pyi_safe_name(name: &str) -> bool {
    !name.is_empty()
        && !name.starts_with('/')
        && !name.contains('\\')
        && !name.split('/').any(|part| part == ".." || part.is_empty())
}

/// Bung các entry `b`/`x`/`n` của `binary` vào `dest` (thư mục phải CHƯA tồn tại hoặc trống).
fn pyi_unpack(binary: &Path, dest: &Path) -> Result<usize, String> {
    use std::io::Read;
    let data = std::fs::read(binary).map_err(|e| format!("read: {e}"))?;
    let (start, entries) = pyi_read_toc(&data).ok_or("not a PyInstaller archive")?;
    std::fs::create_dir_all(dest).map_err(|e| format!("mkdir: {e}"))?;
    let mut written = 0usize;
    for entry in entries {
        if !matches!(entry.kind, b'b' | b'x' | b'n') {
            continue;
        }
        if !pyi_safe_name(&entry.name) {
            return Err(format!("unsafe entry name: {}", entry.name));
        }
        let from = (start + entry.pos) as usize;
        let raw = data
            .get(from..from + entry.compressed_len)
            .ok_or_else(|| format!("entry {} out of bounds", entry.name))?;
        let bytes: Vec<u8> = if entry.compressed {
            let mut out = Vec::new();
            flate2::read::ZlibDecoder::new(raw)
                .read_to_end(&mut out)
                .map_err(|e| format!("inflate {}: {e}", entry.name))?;
            out
        } else {
            raw.to_vec()
        };
        let target = dest.join(&entry.name);
        if let Some(parent) = target.parent() {
            std::fs::create_dir_all(parent).map_err(|e| format!("mkdir {}: {e}", entry.name))?;
        }
        if entry.kind == b'n' {
            let link_to = String::from_utf8_lossy(&bytes).trim_end_matches('\0').to_string();
            #[cfg(unix)]
            std::os::unix::fs::symlink(&link_to, &target).map_err(|e| format!("symlink {}: {e}", entry.name))?;
            #[cfg(not(unix))]
            let _ = link_to;
        } else {
            std::fs::write(&target, &bytes).map_err(|e| format!("write {}: {e}", entry.name))?;
            #[cfg(unix)]
            {
                use std::os::unix::fs::PermissionsExt;
                let mode = if entry.kind == b'b' { 0o700 } else { 0o600 };
                let _ = std::fs::set_permissions(&target, std::fs::Permissions::from_mode(mode));
            }
        }
        written += 1;
    }
    Ok(written)
}

/// Khoá cache: kích thước + mtime — đổi binary (cập nhật) là đổi khoá, không cần băm 38 MB mỗi lượt.
fn pyi_cache_key(binary: &Path) -> Option<String> {
    let meta = std::fs::metadata(binary).ok()?;
    let mtime = meta.modified().ok()?.duration_since(UNIX_EPOCH).ok()?.as_secs();
    Some(format!("{}-{}", meta.len(), mtime))
}

/// Sổ nhớ theo binary: `Some(home)` dùng được · `None` đã thử và hỏng (không thử lại trong phiên).
static PYI_HOMES: std::sync::OnceLock<Mutex<HashMap<PathBuf, Option<PathBuf>>>> = std::sync::OnceLock::new();

/// Sổ nhớ chỉ được TIN khi tên thư mục home (= khoá cache lúc dựng, xem `pyi_build_home`) còn
/// khớp khoá HIỆN TẠI của binary. «Cập nhật yt-dlp» rename bản mới đè ĐÚNG đường dẫn managed cũ,
/// nên đường dẫn — khoá của HashMap — không đổi mà binary đã là con khác: tin memo lúc đó là
/// spawn binary MỚI với `_PYI_APPLICATION_HOME_DIR` trỏ thư mục bung của bản CŨ — runtime cũ
/// chạy PYZ mới, ImportError trên mọi link tới khi mở lại app (bug 24/08). Hàm tách riêng để
/// unit test được không cần AppHandle (`doi_binary_la_doi_khoa_trong_tien_trinh`).
fn pyi_home_con_khop(binary: &Path, home: &Path) -> bool {
    match (pyi_cache_key(binary), home.file_name().and_then(|n| n.to_str())) {
        (Some(key), Some(name)) => key == name,
        _ => false,
    }
}

/// Thư mục bung sẵn cho `binary`, dựng nếu chưa có. `None` → spawn theo cách thường.
///
/// Khoá Mutex suốt lúc dựng: 3 probe + `--version` cùng nổ lúc vào workspace thì đúng MỘT lượt
/// bung, ba lượt kia đợi vài giây rồi cùng hưởng — không có ca hai lượt cùng ghi một thư mục.
fn pyi_home_for(app: &AppHandle, binary: &Path) -> Option<PathBuf> {
    let homes = PYI_HOMES.get_or_init(|| Mutex::new(HashMap::new()));
    let mut guard = homes.lock().ok()?;
    match guard.get(binary) {
        // Dây lưng + quần yếm (24/08): `update_ytdlp` đã clear cả map sau khi rename, nhưng memo
        // hit vẫn tự đối chiếu khoá — một đường thay binary khác (cscript ngoài, đồng bộ ổ mạng)
        // cũng không lừa được sổ nhớ. Khoá lệch thì rơi xuống dựng lại, không tin.
        Some(Some(known)) if pyi_home_con_khop(binary, known) => return Some(known.clone()),
        // Đã thử và hỏng TRONG PHIÊN với đúng binary này — giữ nguyên quyết định «không thử
        // lại» (binary đổi qua đường «Cập nhật» thì clear-map đã xoá entry này rồi).
        Some(None) => return None,
        _ => {}
    }
    let built = pyi_build_home(app, binary);
    guard.insert(binary.to_path_buf(), built.clone());
    built
}

fn pyi_build_home(app: &AppHandle, binary: &Path) -> Option<PathBuf> {
    let key = pyi_cache_key(binary)?;
    let root = data_dir(app)?.join("ytdlp-unpacked");
    let home = root.join(&key);
    if home.join(PYI_READY_MARK).is_file() {
        pyi_sweep(&root, &key);
        return Some(home);
    }
    let tmp = root.join(format!("{key}.tmp-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&tmp);
    let started = Instant::now();
    let count = match pyi_unpack(binary, &tmp) {
        Ok(n) => n,
        Err(e) => {
            eprintln!("[download] không bung sẵn được yt-dlp ({e}) — spawn theo cách thường.");
            let _ = std::fs::remove_dir_all(&tmp);
            return None;
        }
    };
    // Bản bung phải TỰ CHỨNG MINH chạy được ở chế độ «con» trước khi được nhận — bootloader đổi
    // tên biến là lượt này hỏng, và app rơi về cách thường thay vì rải lỗi lên mọi dòng hàng đợi.
    let ok = command(binary)
        .arg("--version")
        .env("PATH", child_path())
        .env("_PYI_PARENT_PROCESS_LEVEL", "0")
        .env("_PYI_APPLICATION_HOME_DIR", &tmp)
        .env("_PYI_ARCHIVE_FILE", binary)
        .stdin(Stdio::null())
        .output()
        .ok()
        .filter(|out| out.status.success() && !String::from_utf8_lossy(&out.stdout).trim().is_empty())
        .is_some();
    if !ok {
        eprintln!("[download] bản bung sẵn không chạy được --version — bỏ, spawn theo cách thường.");
        let _ = std::fs::remove_dir_all(&tmp);
        return None;
    }
    let _ = std::fs::remove_dir_all(&home);
    if let Err(e) = std::fs::rename(&tmp, &home) {
        eprintln!("[download] không đổi tên thư mục bung sẵn: {e}");
        let _ = std::fs::remove_dir_all(&tmp);
        return None;
    }
    if std::fs::write(home.join(PYI_READY_MARK), key.as_bytes()).is_err() {
        return None;
    }
    eprintln!(
        "[download] bung sẵn yt-dlp: {count} file vào {} ({:.1}s)",
        home.display(),
        started.elapsed().as_secs_f32()
    );
    pyi_sweep(&root, &key);
    Some(home)
}

/// Dọn các thư mục bung của khoá KHÁC (bản yt-dlp cũ) — mỗi bản 70 MB, không để chất đống.
fn pyi_sweep(root: &Path, keep: &str) {
    let Ok(entries) = std::fs::read_dir(root) else { return };
    for entry in entries.flatten() {
        let name = entry.file_name();
        if name.to_string_lossy() != keep {
            let _ = std::fs::remove_dir_all(entry.path());
        }
    }
}

// ─────────────────────────────────────────────────────────────────────────────
// Trạng thái yt-dlp — chip cạnh wordmark
// ─────────────────────────────────────────────────────────────────────────────

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct YtdlpStatus {
    ok: bool,
    path: String,
    /// `2026.08.01`, đúng chuỗi yt-dlp tự in ra. Rỗng khi không chạy được.
    version: String,
    /// Số ngày kể từ ngày phát hành của bản đang dùng. `None` khi không đọc được phiên bản.
    age_days: Option<i64>,
    /// Older than `STALE_AFTER_DAYS` (60): the chip turns to a warning (`WS-DOWNLOAD.md` §3.3).
    stale: bool,
    /// Có JS runtime cho `yt-dlp-ejs` hay không. Thiếu là YouTube gãy, không phải cả app gãy.
    has_js_runtime: bool,
}

/// Ngưỡng «bản này cũ rồi». yt-dlp ra bản mới hằng tháng vì các nền tảng đổi liên tục.
///
/// 45 → 60 ngày (22/08, DL-06): DMG đóng 21/08 mang sidecar 2026.07.04 (49 ngày) nên chip VÀNG
/// «cũ» hiện ngay lần mở đầu của một bản cài mới toanh — người dùng nghi app lỗi. Chuỗi phát hành
/// → đóng DMG → cài lên máy khách dễ mất 3–5 tuần, cộng chu kỳ ~1 tháng của yt-dlp là 60 ngày mới
/// là «cũ thật». Kèm theo đó `dong-goi-ytdlp.sh` phải chạy TRƯỚC MỖI LẦN đóng DMG (đã ghi vào
/// `binaries/README.md`), và `npm run check:download:live` là phép thử thật để biết bản đang đóng
/// còn tải được YouTube/TikTok hay không — ngưỡng ngày chỉ là lưới sau cùng.
const STALE_AFTER_DAYS: i64 = 60;

/// Số ngày kể từ 1970-01-01 của một ngày dương lịch. Thuật toán `days_from_civil` của Howard
/// Hinnant — không cần thêm một crate lịch chỉ để trừ hai ngày.
fn days_from_civil(y: i64, m: i64, d: i64) -> i64 {
    let y = if m <= 2 { y - 1 } else { y };
    let era = if y >= 0 { y } else { y - 399 } / 400;
    let yoe = y - era * 400;
    let mp = (m + 9) % 12;
    let doy = (153 * mp + 2) / 5 + d - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    era * 146_097 + doe - 719_468
}

/// `2026.08.01` → số ngày kể từ hôm nay.
///
/// Phiên bản của yt-dlp CHÍNH LÀ ngày phát hành, nên không cần đọc `ytdlp.lock.json` lúc chạy —
/// và điều đó còn đúng cả với bản người dùng vừa tự cập nhật vào `appDataDir`, thứ mà file lock
/// đóng băng trong bundle không thể biết. File lock vẫn tồn tại, nhưng là hồ sơ đóng gói (sha256 +
/// ngày), không phải nguồn sự thật lúc chạy.
fn age_in_days(version: &str) -> Option<i64> {
    let mut parts = version.trim().split('.');
    let y: i64 = parts.next()?.parse().ok()?;
    let m: i64 = parts.next()?.parse().ok()?;
    let d: i64 = parts.next()?.split(|c: char| !c.is_ascii_digit()).next()?.parse().ok()?;
    if !(1..=12).contains(&m) || !(1..=31).contains(&d) {
        return None;
    }
    let today = SystemTime::now().duration_since(UNIX_EPOCH).ok()?.as_secs() as i64 / 86_400;
    Some(today - days_from_civil(y, m, d))
}

fn has_js_runtime() -> bool {
    let path = child_path();
    let dirs: Vec<PathBuf> = std::env::split_paths(&path).collect();
    ["deno", "node", "bun"]
        .iter()
        .any(|stem| first_file_in(dirs.clone(), &binary_name(stem)).is_some())
}

/// `async` + `spawn_blocking`, KHÔNG phải hàm sync: thân hàm spawn một subprocess và đợi nó —
/// đường mã đồng bộ chạy trên main thread là cả cửa sổ đứng hình đúng bằng thời gian `--version`
/// (ấm qua `ytdlp_command` là ~0,35 s — đo 24/08; nhưng lượt ĐẦU sau khi đổi binary phải
/// bung sẵn + trả giá kiểm chữ ký một lần ~5 s trong mutex `PYI_HOMES`, và một binary nằm trên
/// ổ mạng ngủ là vài giây). Cùng lẽ với `cut::ffmpeg_status`.
#[tauri::command]
pub async fn ytdlp_status(app: AppHandle) -> YtdlpStatus {
    tauri::async_runtime::spawn_blocking(move || ytdlp_status_blocking(&app))
        .await
        .unwrap_or_else(|_| YtdlpStatus {
            ok: false,
            path: String::new(),
            version: String::new(),
            age_days: None,
            stale: false,
            has_js_runtime: false,
        })
}

fn ytdlp_status_blocking(app: &AppHandle) -> YtdlpStatus {
    let Some(path) = find_ytdlp(app) else {
        return YtdlpStatus {
            ok: false,
            path: String::new(),
            version: String::new(),
            age_days: None,
            stale: false,
            has_js_runtime: has_js_runtime(),
        };
    };

    // QUA `ytdlp_command`, KHÔNG spawn trần (24/08): spawn trần một binary PyInstaller onefile là
    // bootloader bung lại ~140 file (~70 MB) ra một `_MEI` MỚI và macOS kiểm chữ ký từng inode —
    // đo trên đúng sidecar này 24/08 (máy đo `do_toc_do_ytdlp_version`): 4,68–4,74 s; qua
    // ytdlp_command (canonicalize + ba biến `_PYI_*` trỏ vào thư mục bung sẵn) là 0,34–0,40 s
    // (−92 %). Hàm này viết 16/08, TRƯỚC DL-02 (22/08), nên
    // từng là cú spawn duy nhất đứng ngoài cơ chế bung sẵn — chip trạng thái đứng «chưa biết»
    // ~8 s mỗi lần mở Control Center. `find_ytdlp` vẫn đứng trên để trả trường `path` và câu
    // «không thấy binary» sớm; cờ `--plugin-dirs` mà ytdlp_command gắn thêm vô hại với --version.
    // Gate: check:download:ipc soi thân hàm này không còn `command(&path)`.
    let version = match ytdlp_command(app) {
        Ok(mut cmd) => cmd
            .arg("--version")
            .stdin(Stdio::null())
            .output()
            .ok()
            .filter(|out| out.status.success())
            .map(|out| String::from_utf8_lossy(&out.stdout).trim().to_string())
            .unwrap_or_default(),
        Err(_) => String::new(),
    };

    let age = age_in_days(&version);
    YtdlpStatus {
        // `ok` là «gọi được và trả lời», không phải «file có tồn tại». Một binary hỏng vì tải đứt
        // mạng vẫn là một file — và §I-9 nói hai màn hình đó phải khác nhau.
        ok: !version.is_empty(),
        path: path.to_string_lossy().into_owned(),
        version,
        age_days: age,
        stale: age.is_some_and(|d| d > STALE_AFTER_DAYS),
        has_js_runtime: has_js_runtime(),
    }
}

// ─────────────────────────────────────────────────────────────────────────────
// Probe
// ─────────────────────────────────────────────────────────────────────────────

#[derive(Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct ProbeFormat {
    format_id: String,
    ext: String,
    height: Option<u32>,
    fps: Option<f64>,
    vcodec: Option<String>,
    acodec: Option<String>,
    filesize: Option<u64>,
    filesize_approx: Option<u64>,
    tbr: Option<f64>,
    note: Option<String>,
}

#[derive(Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct ProbeResult {
    is_playlist: bool,
    extractor_key: Option<String>,
    title: Option<String>,
    duration_sec: Option<f64>,
    uploader: Option<String>,
    thumbnail_url: Option<String>,
    estimated_bytes: Option<u64>,
    formats: Vec<ProbeFormat>,
    /// Các dòng `WARNING:` yt-dlp in ra stderr trong lúc probe (22/08, DL-01). Probe không còn
    /// `--no-warnings`: «mweb client https formats require a GVS PO Token … will be skipped» là
    /// lời giải thích duy nhất cho một bảng format chỉ còn 360p, và nó phải lên được dòng hàng đợi.
    warnings: Vec<String>,
}

/// Dựng `ProbeResult` từ stdout của `--dump-single-json` — TÁCH RIÊNG để test được với JSON thật
/// (bộ test dưới cùng dùng một fixture chép đúng hình dạng YouTube trả về hôm 16/08, kể cả các
/// trường vắng và dòng storyboard).
/// Một mục con của `entries` có TRỎ SANG TRANG KHÁC không — dấu hiệu của playlist/kênh THẬT.
///
/// Lệnh probe luôn mang `--flat-playlist`, thứ bào mục con chỉ còn phần vỏ, nên ba trường này là
/// tất cả những gì còn đáng tin. Mục con KHÔNG có cái nào trong ba trường đó là một FILE MEDIA
/// nằm sẵn trên trang (bài báo, blog), không phải một video phải đi bóc tiếp.
fn muc_con_tro_sang_trang_khac(entry: &serde_json::Value) -> bool {
    matches!(
        entry.get("_type").and_then(|v| v.as_str()),
        Some("url") | Some("url_transparent") | Some("playlist")
    ) || entry.get("ie_key").is_some()
}

/// Estimate only streams selected by yt-dlp's -f, never sum the catalogue of alternatives.
fn estimate_selected_bytes(json: &serde_json::Value, inherited_duration: Option<f64>) -> Option<u64> {
    if let Some(bytes) = as_u64(json.get("filesize"))
        .filter(|n| *n > 0)
        .or_else(|| as_u64(json.get("filesize_approx")).filter(|n| *n > 0)) {
        return Some(bytes);
    }
    let duration = json.get("duration").and_then(|v| v.as_f64())
        .or(inherited_duration).filter(|n| n.is_finite() && *n > 0.0);
    let selected = json.get("requested_formats").or_else(|| json.get("requested_downloads"))
        .and_then(|v| v.as_array()).filter(|v| !v.is_empty());
    if let Some(streams) = selected {
        // A partial sum is misleading: an unknown audio/video stream keeps the total unknown.
        return streams.iter().try_fold(0u64, |sum, stream| {
            sum.checked_add(estimate_selected_bytes(stream, duration)?)
        });
    }
    let rate = json.get("tbr").and_then(|v| v.as_f64())
        .filter(|n| n.is_finite() && *n > 0.0)?;
    let bytes = duration? * rate * 1000.0 / 8.0;
    (bytes.is_finite() && bytes > 0.0 && bytes < u64::MAX as f64).then_some(bytes.round() as u64)
}

fn parse_probe_output(stdout: &[u8]) -> Result<ProbeResult, String> {
    let json: serde_json::Value = serde_json::from_slice(stdout)
        .map_err(|e| format!("yt-dlp returned something that is not JSON: {e}"))?;

    // HAI DẤU HIỆU CỦA PLAYLIST, PHẢI KIỂM CẢ HAI. `_type` là câu trả lời chính thức, nhưng vài
    // extractor cũ không đặt nó mà vẫn trả về `entries`. Bỏ sót một dấu hiệu là app im lặng tải
    // mục đầu tiên của một playlist — đúng cái §3.6 cấm.
    //
    // NHƯNG HÌNH DẠNG PLAYLIST KHÔNG ĐỦ ĐỂ TỪ CHỐI (sửa 18/08 — Đại ca dán một link BÀI BÁO và
    // app trả lời «Link này là playlist hoặc kênh», một lời khuyên vô nghĩa cho bài báo). Đo thật
    // trên tienphong.vn/…-post1868735.tpo: extractor `Generic` mò được 6 file media nhúng trong
    // HTML (một video m3u8 thật + mấy cái .gif.mp4 trang trí) rồi gói tất cả vào `entries` và đặt
    // `_type: "playlist"`. Trang đó KHÔNG phải playlist theo nghĩa người dùng hiểu.
    //
    // Phân biệt bằng HÌNH DẠNG MỤC CON, không bằng tên extractor — «Generic» không phải danh sách
    // đen, và một ngày nào đó YouTube cũng có thể rơi vào Generic. Đã đối chiếu trên JSON bắt từ
    // mạng thật: playlist YouTube, kênh @MrBeast, trang hồ sơ TikTok (1453 mục) đều vẫn bị từ
    // chối đúng; bài báo thì được nhận. Tổng sai = 0.
    let entries = json.get("entries").and_then(|v| v.as_array());
    let co_dang_playlist = json.get("_type").and_then(|v| v.as_str()) == Some("playlist")
        || entries.is_some();
    let is_playlist = co_dang_playlist
        && match entries {
            // Danh sách RỖNG vẫn tính là playlist: không có gì để tải, mà câu «mở playlist ra rồi
            // copy từng link» ít ra còn đúng hướng.
            Some(list) if !list.is_empty() => list.iter().any(muc_con_tro_sang_trang_khac),
            _ => true,
        };

    if is_playlist {
        return Ok(ProbeResult { is_playlist: true, ..Default::default() });
    }

    let formats = json
        .get("formats")
        .and_then(|v| v.as_array())
        .map(|list| {
            list.iter()
                .filter_map(|f| {
                    let format_id = f.get("format_id")?.as_str()?.to_string();
                    let vcodec = f.get("vcodec").and_then(|v| v.as_str()).map(str::to_string);
                    let acodec = f.get("acodec").and_then(|v| v.as_str()).map(str::to_string);
                    // Dòng không có hình lẫn tiếng là metadata (storyboard, mhtml) — không phải
                    // thứ ai đó chọn để tải.
                    if vcodec.as_deref() == Some("none") && acodec.as_deref() == Some("none") {
                        return None;
                    }
                    Some(ProbeFormat {
                        format_id,
                        ext: f.get("ext").and_then(|v| v.as_str()).unwrap_or("?").to_string(),
                        height: f.get("height").and_then(|v| v.as_u64()).map(|n| n as u32),
                        fps: f.get("fps").and_then(|v| v.as_f64()),
                        vcodec,
                        acodec,
                        filesize: as_u64(f.get("filesize")),
                        filesize_approx: as_u64(f.get("filesize_approx")),
                        tbr: f.get("tbr").and_then(|v| v.as_f64()),
                        note: f.get("format_note").and_then(|v| v.as_str()).map(str::to_string),
                    })
                })
                .collect::<Vec<_>>()
        })
        .unwrap_or_default();

    Ok(ProbeResult {
        is_playlist: false,
        extractor_key: json.get("extractor_key").and_then(|v| v.as_str()).map(str::to_string),
        title: json.get("title").and_then(|v| v.as_str()).map(str::to_string),
        duration_sec: json.get("duration").and_then(|v| v.as_f64()),
        uploader: json
            .get("uploader")
            .or_else(|| json.get("channel"))
            .and_then(|v| v.as_str())
            .map(str::to_string),
        thumbnail_url: json.get("thumbnail").and_then(|v| v.as_str()).map(str::to_string),
        estimated_bytes: estimate_selected_bytes(&json, None),
        formats,
        warnings: Vec::new(),
    })
}

/// Gói kết quả thô của một lượt probe — thay chỗ `std::process::Output` vì stdout/stderr được đọc
/// tay (child phải nằm trong sổ `Running` trong lúc đọc).
struct ProbeRaw {
    status: std::process::ExitStatus,
    stdout: Vec<u8>,
    stderr: String,
}

fn as_u64(value: Option<&serde_json::Value>) -> Option<u64> {
    value?.as_f64().filter(|n| n.is_finite() && *n >= 0.0).map(|n| n as u64)
}

/// Hỏi yt-dlp «đây là cái gì». Không tải một byte nội dung nào.
///
/// `args` đến từ `buildProbeArgs` bên TypeScript — module này không tự ghép cờ nào (ghi chú 4).
///
/// PROBE CŨNG VÀO SỔ `Running`, dưới khoá `probe:<task_id>` — vì hai lỗ đã bị soi ra ở bản đầu
/// (dùng `.output()` không giữ handle): (1) một probe treo trên trang chậm là mục KHÔNG huỷ,
/// KHÔNG xoá được cho tới khi nó tự chán; (2) thoát app giữa lúc probe là một yt-dlp mồ côi.
/// Cùng khoá đó, `cancel_download("probe:<id>")` và `kill_all` phủ luôn cả probe.
/// Tính hạn tổng (wall-clock) cho một lượt `probe_url` từ cờ `--socket-timeout` trong `args`.
/// `--socket-timeout` của yt-dlp chỉ áp cho từng thao tác socket đơn lẻ; một trang chuyển hướng
/// vòng lặp hoặc nhỏ giọt từng byte có thể chiếm làn probe vô hạn nếu không có trần tổng.
fn probe_deadline(args: &[String]) -> Duration {
    let sock_secs = args
        .windows(2)
        .find_map(|pair| {
            if pair[0] == "--socket-timeout" {
                pair[1].parse::<u64>().ok()
            } else {
                None
            }
        })
        .unwrap_or(15);
    Duration::from_secs(sock_secs.saturating_mul(4).clamp(60, 180))
}

/// Chạy tiến trình probe với trần tổng `timeout`, vẫn giữ đủ đọc song song stdout/stderr và huỷ
/// tức thì qua sổ `ledger`. Tách thành hàm thuần-độc-lập để `cargo test` kiểm trực tiếp trần treo.
fn run_probe_process(
    mut cmd: Command,
    ledger: &Arc<Mutex<Ledger>>,
    key: &str,
    timeout: Duration,
) -> Result<ProbeRaw, String> {
    cmd.stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped());
    #[cfg(unix)]
    {
        use std::os::unix::process::CommandExt;
        cmd.process_group(0);
    }
    let mut child = cmd.spawn().map_err(|e| format!("Could not start yt-dlp: {e}"))?;
    // SỔ TIẾN TRÌNH TRÊN ĐĨA (HM-KT-25) — xem `spawn_and_track` bên dưới.
    let _ve = crate::so_nhom::ghi(&child, "doc-link", "");

    let stdout = child.stdout.take();
    let stderr = child.stderr.take();
    // Tra mộ + vào sổ trong MỘT khoá — huỷ đến trước lúc đăng ký thì giết ngay tại đây.
    if let Err(mut child) = Running::admit(ledger, key, child) {
        kill_group(child.id());
        let _ = child.kill();
        let _ = child.wait();
        return Err("Cancelled".to_string());
    }

    // Cả stdout lẫn stderr đọc ở luồng riêng để (1) không bao giờ deadlock ống 64KB khi stderr nói
    // nhiều, và (2) luồng chính có thể canh hạn tổng bằng `rx_out.recv_timeout(timeout)` mà không
    // tốn vòng lặp polling.
    let stderr_thread = stderr.map(|mut pipe| {
        std::thread::spawn(move || {
            use std::io::Read;
            let mut raw = Vec::new();
            let _ = pipe.read_to_end(&mut raw);
            String::from_utf8_lossy(&raw).into_owned()
        })
    });
    let (tx_out, rx_out) = std::sync::mpsc::channel::<Vec<u8>>();
    let stdout_thread = std::thread::spawn(move || {
        use std::io::Read;
        let mut raw = Vec::new();
        if let Some(mut pipe) = stdout {
            let _ = pipe.read_to_end(&mut raw);
        }
        let _ = tx_out.send(raw);
    });

    let out_bytes = match rx_out.recv_timeout(timeout) {
        Ok(bytes) => bytes,
        Err(std::sync::mpsc::RecvTimeoutError::Timeout) => {
            let timed_out_child = ledger
                .lock()
                .ok()
                .and_then(|mut led| led.children.remove(key));
            if let Some(mut child) = timed_out_child {
                kill_group(child.id());
                let _ = child.kill();
                let _ = child.wait();
                let _ = stdout_thread.join();
                if let Some(handle) = stderr_thread {
                    let _ = handle.join();
                }
                return Err(format!(
                    "Probe timed out after {}s — the site did not finish responding in time.",
                    timeout.as_secs().max(1)
                ));
            }
            let _ = stdout_thread.join();
            if let Some(handle) = stderr_thread {
                let _ = handle.join();
            }
            return Err("Cancelled".to_string());
        }
        Err(std::sync::mpsc::RecvTimeoutError::Disconnected) => Vec::new(),
    };

    let _ = stdout_thread.join();
    let err_text = stderr_thread
        .and_then(|handle| handle.join().ok())
        .unwrap_or_default();

    // Huỷ đã rút child khỏi sổ → coi như lượt probe không tồn tại nữa.
    let mut child = ledger
        .lock()
        .map_err(|_| "internal lock error".to_string())?
        .children
        .remove(key)
        .ok_or_else(|| "Cancelled".to_string())?;
    let status = child.wait().map_err(|e| format!("yt-dlp did not exit cleanly: {e}"))?;

    Ok(ProbeRaw { status, stdout: out_bytes, stderr: err_text })
}

#[tauri::command]
pub async fn probe_url(
    app: AppHandle,
    running: State<'_, Running>,
    task_id: String,
    args: Vec<String>,
) -> Result<ProbeResult, String> {
    let key = format!("probe:{task_id}");
    let ledger = running.ledger.clone();
    let timeout = probe_deadline(&args);
    // Bia mộ còn sót từ một cú huỷ của LƯỢT TRƯỚC (huỷ đến khi chưa kịp spawn) — dọn trước, nếu
    // không lần thử-lại này bị giết oan ngay lúc đăng ký.
    if let Ok(mut led) = ledger.lock() {
        led.cancelled.remove(&key);
    }

    tauri::async_runtime::spawn_blocking(move || {
        let mut cmd = ytdlp_command(&app)?;
        cmd.args(&args);
        let output = run_probe_process(cmd, &ledger, &key, timeout)?;
        if !output.status.success() {
            // Lời cuối của yt-dlp, nguyên văn. Tầng trên dịch nó sang một câu tiếng người; giữ bản
            // thô ở đây vì `logTail` là toàn bộ manh mối lúc lỗi.
            let last = output.stderr.lines().rfind(|l| !l.trim().is_empty()).unwrap_or("");
            return Err(if last.is_empty() { "yt-dlp could not read this link.".to_string() } else { last.to_string() });
        }

        let mut result = parse_probe_output(&output.stdout)?;
        result.warnings = warning_lines(&output.stderr);
        Ok(result)
    })
    .await
    .map_err(|e| format!("The probe could not run: {e}"))?
}

/// Những dòng `WARNING:` trong stderr của yt-dlp — bỏ trùng (yt-dlp hay in cùng một câu cho mỗi
/// client nó thử), giữ nguyên thứ tự, tối đa 20 dòng để một trang lạ không đẩy cả trăm dòng qua IPC.
fn warning_lines(stderr: &str) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    for line in stderr.lines() {
        let line = line.trim();
        if line.starts_with("WARNING:") && !out.iter().any(|l| l == line) {
            out.push(line.to_string());
            if out.len() >= 20 {
                break;
            }
        }
    }
    out
}

// ─────────────────────────────────────────────────────────────────────────────
// Sổ tiến trình đang chạy
// ─────────────────────────────────────────────────────────────────────────────

/// Mỗi task một tiến trình, và mỗi tiến trình một NHÓM tiến trình riêng.
///
/// `cancelled` là SỔ MỘ CHO CÚ HUỶ ĐẾN SỚM: người dùng bấm Huỷ trong đúng khe mili-giây giữa lúc
/// JS gọi `run_download` và lúc child được đăng ký vào `children` — không có sổ này thì cú kill
/// trượt vào khoảng không, yt-dlp mồ côi tải trọn file dù dòng đã báo «đã huỷ». `register` tra sổ
/// trước khi nhận child; thấy tên mình thì giết ngay tại chỗ.
///
/// `temp_dirs` là sổ thư mục tạm CHO LÚC THOÁT («RunEvent::Exit giết mọi child, DỌN file
/// .part»): giết tiến trình mới là nửa việc, nửa kia là không để lại một thư mục task-* đầy
/// mảnh dở trong thư mục của người dùng.
/// (17/08) `children` + `cancelled` nay nằm sau MỘT Mutex (`Ledger`): hai khoá rời để lại khe hở
/// µs giữa «tra mộ» và «vào sổ» — cú Huỷ rơi đúng khe đó là kill trượt vào khoảng không. Giờ
/// register (tra + vào sổ) và cancel (rút + ghi mộ) mỗi bên là MỘT critical section trọn vẹn.
#[derive(Default)]
struct Ledger {
    children: HashMap<String, Child>,
    cancelled: std::collections::HashSet<String>,
    /// Đóng sổ lúc thoát — register đến muộn hơn `kill_all` tự giết child thay vì nhét vào map
    /// đã drain (child đó sẽ sống sót qua RunEvent::Exit).
    closed: bool,
}

#[derive(Default)]
pub struct Running {
    ledger: Arc<Mutex<Ledger>>,
    temp_dirs: Arc<Mutex<HashMap<String, PathBuf>>>,
}



impl Running {
    /// Rút child ra HOẶC ghi mộ — một critical section, không còn khe hở giữa hai thao tác.
    fn take_or_tombstone(ledger: &Mutex<Ledger>, task_id: &str) -> Option<Child> {
        let Ok(mut led) = ledger.lock() else { return None };
        match led.children.remove(task_id) {
            Some(child) => Some(child),
            None => {
                led.cancelled.insert(task_id.to_string());
                None
            }
        }
    }

    /// Tra mộ + vào sổ — một critical section. `Err(child)` = «đã bị huỷ/đóng sổ, giết nó đi»
    /// (giết NGOÀI khoá: kill_group chờ tới 120 ms cho nhóm chết, giữ khoá chừng đó là chặn mọi
    /// cancel khác).
    fn admit(ledger: &Mutex<Ledger>, key: &str, child: Child) -> Result<(), Child> {
        let Ok(mut led) = ledger.lock() else { return Err(child) };
        if led.closed || led.cancelled.remove(key) {
            return Err(child);
        }
        led.children.insert(key.to_string(), child);
        Ok(())
    }

    /// Còn tiến trình đang tải/probe không — cho câu hỏi «thoát app giữa việc?» của host.
    pub fn is_busy(&self) -> bool {
        self.ledger.lock().map(|led| !led.children.is_empty()).unwrap_or(false)
    }

    fn forget_temp(&self, task_id: &str) {
        if let Ok(mut map) = self.temp_dirs.lock() {
            map.remove(task_id);
        }
    }

    /// Giết và thu hồi mọi tiến trình còn sống, RỒI dọn thư mục tạm của chúng — thứ tự bắt buộc:
    /// xoá trước là xoá dưới chân một ffmpeg còn đang ghi. Gọi từ `RunEvent::Exit` của host.
    pub fn kill_all(&self) {
        let drained: Vec<Child> = match self.ledger.lock() {
            Ok(mut led) => {
                led.closed = true;
                led.children.drain().map(|(_, child)| child).collect()
            }
            Err(_) => return,
        };
        for mut child in drained {
            kill_group(child.id());
            let _ = child.kill();
            let _ = child.wait();
        }
        let dirs: Vec<PathBuf> = match self.temp_dirs.lock() {
            Ok(mut map) => map.drain().map(|(_, dir)| dir).collect(),
            Err(_) => return,
        };
        for dir in dirs {
            remove_task_dir(&dir);
        }
    }
}

/// Xoá một thư mục tạm của task — hai lớp khoá tên, dùng chung cho Exit lẫn `cleanup_temp`.
fn remove_task_dir(path: &Path) {
    if path.is_dir() && path.file_name().is_some_and(|n| n.to_string_lossy().starts_with("task-")) {
        let _ = std::fs::remove_dir_all(path);
    }
}

// ─────────────────────────────────────────────────────────────────────────────
// Tải
// ─────────────────────────────────────────────────────────────────────────────

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct DownloadProgress {
    task_id: String,
    /// 0–100. `None` khi không biết tổng dung lượng — bar chạy chế độ indeterminate.
    percent: Option<f32>,
    downloaded_bytes: u64,
    total_bytes: Option<u64>,
    speed_bytes_per_sec: Option<u64>,
    eta_seconds: Option<u64>,
    /// `"downloading"` | `"merging"`.
    stage: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DownloadOutcome {
    /// yt-dlp thoát 0. `false` vẫn là `Ok(outcome)` chứ không phải `Err`: lúc lỗi thứ quý nhất là
    /// `log_tail`, mà một `Err(String)` chỉ chở được đúng một câu. `Err` chỉ dành cho «không spawn
    /// được» và «bị huỷ».
    success: bool,
    /// Đường dẫn file cuối cùng. `None` khi không moi ra được — xem `QueueItem.outputPath`.
    output_path: Option<String>,
    /// File trùng tên đã có sẵn nên yt-dlp bỏ qua. Là `done`, KHÔNG phải lỗi.
    skipped_existing: bool,
    /// Cỡ THẬT của file cuối (17/09, P3): `stat` ngay khi có `output_path`. Trước đó dòng DONE in
    /// tổng của sự kiện tiến độ — với tải-chỉ-tiếng đó là cỡ luồng NGUỒN (m4a 128 kbps), còn file
    /// thật là mp3 V0 ≈ 1,9× hay wav ≈ 11×, in không dấu «~» như một con số chính xác.
    output_bytes: Option<u64>,
    /// Dòng lỗi đáng đọc nhất khi `success == false`, nguyên văn — JS dịch nó thành câu tiếng người.
    error_line: Option<String>,
    /// 200 dòng cuối stdout+stderr.
    log_tail: Vec<String>,
}

/// TRẦN 10 SỰ KIỆN MỖI GIÂY MỖI MỤC.
///
/// yt-dlp in tiến độ rất dày. Ba mục × 60 sự kiện/giây xuyên qua IPC là webview giật, và không mắt
/// nào đọc được một con số đổi 60 lần một giây — thứ người dùng cần là thanh chạy mượt, mà 10 Hz
/// đã dư cho việc đó.
const MIN_EMIT_GAP: Duration = Duration::from_millis(100);

const LOG_TAIL_LINES: usize = 200;

fn parse_opt_f64(map: &serde_json::Value, key: &str) -> Option<f64> {
    // Mọi trường trong DLJSON là CHUỖI (xem ghi chú 1 của `ytdlpArgs.ts`). `"NA"` là cách yt-dlp
    // nói «không có», và nó phải thành `None` chứ không phải một lỗi parse làm chết cả dòng.
    let raw = map.get(key)?.as_str()?;
    if raw.is_empty() || raw == "NA" || raw == "None" {
        return None;
    }
    raw.parse::<f64>().ok().filter(|n| n.is_finite() && *n >= 0.0)
}

/// Đọc một dòng `DLJSON:` thành sự kiện tiến độ. Dòng rác trả `None` và KHÔNG làm chết tiến trình.
fn parse_progress_line(task_id: &str, payload: &str, stage: &str) -> Option<DownloadProgress> {
    let json: serde_json::Value = serde_json::from_str(payload).ok()?;

    let downloaded = parse_opt_f64(&json, "d").unwrap_or(0.0) as u64;
    let total = parse_opt_f64(&json, "t")
        .or_else(|| parse_opt_f64(&json, "te"))
        .map(|n| n as u64)
        .filter(|n| *n > 0);

    // Đường cứu cho HLS: không khai dung lượng nhưng luôn biết mình có bao nhiêu mảnh. TikTok và
    // Facebook đi đường này gần như luôn luôn, nên đây là khác biệt giữa «một thanh chạy vô định»
    // và «34 / 120 mảnh».
    let by_fragment = match (parse_opt_f64(&json, "f"), parse_opt_f64(&json, "fc")) {
        (Some(index), Some(count)) if count > 0.0 => Some(((index / count) * 100.0) as f32),
        _ => None,
    };

    let percent = match total {
        Some(t) if t > 0 => Some(((downloaded as f64 / t as f64) * 100.0).clamp(0.0, 100.0) as f32),
        _ => by_fragment.map(|p| p.clamp(0.0, 100.0)),
    };

    Some(DownloadProgress {
        task_id: task_id.to_string(),
        percent,
        downloaded_bytes: downloaded,
        total_bytes: total,
        speed_bytes_per_sec: parse_opt_f64(&json, "s").map(|n| n as u64),
        eta_seconds: parse_opt_f64(&json, "e").map(|n| n as u64),
        stage: stage.to_string(),
    })
}

/// Câu «file đã có sẵn» của yt-dlp, và đường vớt đường dẫn ra khỏi nó.
///
/// Ca này là bẫy §I-bis-6 của file luật lặp lại nguyên xi: **thoát 0 ≠ đã ghi file.** Với
/// `--no-overwrites`, yt-dlp in một dòng rồi thoát 0 mà không tải gì và có thể không chạy hook
/// `after_move` — nên nếu chỉ nhìn mã thoát thì mục sẽ về `done` với một đường dẫn rỗng và hai nút
/// «mở file» / «mở thư mục» bấm không ra gì.
fn already_downloaded_path(line: &str) -> Option<String> {
    let rest = line.strip_suffix(" has already been downloaded")?;
    let path = rest.strip_prefix("[download] ").unwrap_or(rest).trim();
    (!path.is_empty()).then(|| path.to_string())
}

/// Chạy một lượt tải: spawn, đọc từng dòng, phát tiến độ, đợi xong.
///
/// Tách khỏi `#[tauri::command]` theo đúng lệ của `cut::spawn_and_track`: mọi thứ có thể hỏng nằm ở
/// đây, và ở đây không cần `AppHandle` để chạy được — nên nó test được.
fn spawn_and_track(
    mut cmd: Command,
    task_id: &str,
    mut on_progress: impl FnMut(DownloadProgress),
    register: impl FnOnce(Child) -> Result<(), String>,
    reclaim: impl FnOnce() -> Result<Child, String>,
) -> Result<DownloadOutcome, String> {
    cmd.stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped());

    // NHÓM TIẾN TRÌNH RIÊNG — xem `kill_group`. Phải đặt TRƯỚC `spawn`.
    #[cfg(unix)]
    {
        use std::os::unix::process::CommandExt;
        cmd.process_group(0);
    }

    let mut child = cmd.spawn().map_err(|e| format!("Could not start yt-dlp: {e}"))?;
    // SỔ TIẾN TRÌNH TRÊN ĐĨA (HM-KT-25): app chết giữa lô ⇒ bản ghi ở lại, lần mở sau hỏi Boss.
    // Nhóm riêng ⇒ dừng mồ côi quét luôn ffmpeg cháu mà yt-dlp đẻ để ghép. Xem đầu `so_nhom.rs`.
    let _ve = crate::so_nhom::ghi(&child, "tai-video", "");

    let stdout = child.stdout.take();
    let stderr = child.stderr.take();
    register(child)?;

    // stderr đọc ở luồng riêng: yt-dlp có thể ghi đầy ống stderr trong lúc ta đang đọc stdout, và
    // một ống đầy làm tiến trình con đứng im chờ — treo im lặng, không có lỗi nào để lần.
    let stderr_thread = stderr.map(|pipe| {
        std::thread::spawn(move || {
            // `read_until` + lossy, KHÔNG phải `lines()`: `lines()` dừng ở dòng đầu tiên không
            // phải UTF-8 (tên video đủ thứ bảng mã đi qua stderr), phần còn lại của log biến mất
            // và — tệ hơn — ống đầy làm yt-dlp chết vì SIGPIPE giữa chừng.
            let mut lines: Vec<String> = Vec::new();
            let mut reader = BufReader::new(pipe);
            let mut buf: Vec<u8> = Vec::new();
            loop {
                buf.clear();
                match reader.read_until(b'\n', &mut buf) {
                    Ok(0) | Err(_) => break,
                    Ok(_) => {}
                }
                let line = String::from_utf8_lossy(&buf);
                let line = line.trim_end_matches(['\r', '\n']);
                if line.trim().is_empty() {
                    continue;
                }
                lines.push(line.to_string());
                if lines.len() > LOG_TAIL_LINES {
                    lines.remove(0);
                }
            }
            lines
        })
    });

    let mut log_tail: Vec<String> = Vec::new();
    let mut output_path: Option<String> = None;
    let mut skipped_existing = false;
    let mut stage = "downloading".to_string();
    let mut last_emit = Instant::now() - MIN_EMIT_GAP;
    let mut pending: Option<DownloadProgress> = None;

    if let Some(pipe) = stdout {
        // Cùng lý do lossy như stderr ở trên — tiền tố DLJSON:/DLPATH: là ASCII nên không suy suyển.
        let mut reader = BufReader::new(pipe);
        let mut buf: Vec<u8> = Vec::new();
        loop {
            buf.clear();
            match reader.read_until(b'\n', &mut buf) {
                Ok(0) | Err(_) => break,
                Ok(_) => {}
            }
            let line_owned = String::from_utf8_lossy(&buf).into_owned();
            let trimmed = line_owned.trim_end();
            if trimmed.is_empty() {
                continue;
            }

            if let Some(payload) = trimmed.strip_prefix(PROGRESS_PREFIX) {
                if let Some(event) = parse_progress_line(task_id, payload, &stage) {
                    // Chặn ở đây, không ở JS: mục tiêu là không cho 60 sự kiện/giây ĐI QUA IPC.
                    if last_emit.elapsed() >= MIN_EMIT_GAP {
                        last_emit = Instant::now();
                        pending = None;
                        on_progress(event);
                    } else {
                        // Giữ lại dòng mới nhất để phát nốt khi hết — nếu không, 100% cuối cùng có
                        // thể rơi đúng vào khe bị chặn và thanh đứng ở 97% cho tới lúc mục xong.
                        pending = Some(event);
                    }
                }
                continue;
            }

            if let Some(path) = trimmed.strip_prefix(OUTPUT_PATH_PREFIX) {
                output_path = Some(path.trim().to_string());
                continue;
            }

            if let Some(path) = already_downloaded_path(trimmed) {
                skipped_existing = true;
                output_path.get_or_insert(path);
            }

            // Ghép hình + tiếng — và cả trích âm thanh / vá container — là những giai đoạn KHÁC
            // và không có phần trăm: nói ra chứ không để thanh đứng ở 100% trong lúc ffmpeg còn
            // chạy. `postprocessing` là giá trị thứ ba của hợp đồng §3.8 — chế độ «chỉ lấy âm
            // thanh» đi qua [ExtractAudio] chứ không bao giờ qua [Merger].
            let next_stage = if trimmed.starts_with("[Merger]") || trimmed.starts_with("[ffmpeg] Merging") {
                Some("merging")
            } else if trimmed.starts_with("[ExtractAudio]")
                || trimmed.starts_with("[FixupM4a]")
                || trimmed.starts_with("[FixupM3u8]")
                || trimmed.starts_with("[VideoConvertor]")
                || trimmed.starts_with("[VideoRemuxer]")
            {
                Some("postprocessing")
            } else {
                None
            };
            if let Some(name) = next_stage {
                stage = name.to_string();
                on_progress(DownloadProgress {
                    task_id: task_id.to_string(),
                    percent: None,
                    downloaded_bytes: 0,
                    total_bytes: None,
                    speed_bytes_per_sec: None,
                    eta_seconds: None,
                    stage: stage.clone(),
                });
                last_emit = Instant::now();
            }

            // Dòng nào không khớp thì ĐẨY VÀO LOG, KHÔNG VỨT — lúc lỗi đó là toàn bộ manh mối.
            log_tail.push(trimmed.to_string());
            if log_tail.len() > LOG_TAIL_LINES {
                log_tail.remove(0);
            }
        }
    }

    if let Some(event) = pending.take() {
        on_progress(event);
    }

    // Huỷ đã lấy `Child` ra khỏi sổ, nên `reclaim` trượt — và đó là đường bình thường của một cú
    // huỷ, không phải một lỗi phải báo lên người dùng.
    let mut child = reclaim()?;
    let status = child.wait().map_err(|e| format!("yt-dlp did not exit cleanly: {e}"))?;

    if let Some(handle) = stderr_thread {
        if let Ok(mut lines) = handle.join() {
            log_tail.append(&mut lines);
            if log_tail.len() > LOG_TAIL_LINES {
                let cut = log_tail.len() - LOG_TAIL_LINES;
                log_tail.drain(0..cut);
            }
        }
    }

    // Thoát khác 0 vẫn là `Ok` — xem chú thích trên `DownloadOutcome.success`. Dòng lỗi đáng đọc
    // nhất được chọn ở đây, chỗ duy nhất còn giữ toàn bộ log, để JS không phải mò lại.
    let success = status.success();
    let error_line = if success {
        None
    } else {
        Some(
            log_tail
                .iter()
                .rev()
                .find(|l| l.to_lowercase().contains("error"))
                .or_else(|| log_tail.last())
                .cloned()
                .unwrap_or_else(|| format!("yt-dlp stopped with code {}", status.code().unwrap_or(-1))),
        )
    };

    let output_bytes = co_kich_thuoc(output_path.as_deref());
    Ok(DownloadOutcome { success, output_path, output_bytes, skipped_existing, error_line, log_tail })
}

/// Cỡ file trên đĩa — `None` khi chưa có đường dẫn hay file không đọc được (không phải lỗi).
fn co_kich_thuoc(duong: Option<&str>) -> Option<u64> {
    duong.and_then(|p| std::fs::metadata(p).ok()).map(|m| m.len())
}

/// PHÂN LOẠI một lỗi ghi thử vào thư mục đích (17/09, P3). Trước đó mọi `Err` đều là "denied" và
/// câu phía app chỉ tới System Settings → Files & Folders — kể cả khi bệnh thật là ổ chỉ-đọc hay
/// đĩa đầy, hai thứ mà cấp quyền không chữa được.
fn phan_loai_loi_ghi(e: &std::io::Error) -> &'static str {
    use std::io::ErrorKind;
    match e.kind() {
        ErrorKind::ReadOnlyFilesystem => "readonly",
        ErrorKind::StorageFull => "full",
        _ => "denied",
    }
}

/// Tiền tố hợp đồng với `ytdlpArgs.ts`. Đổi một bên mà không đổi bên kia là tiến độ câm.
const PROGRESS_PREFIX: &str = "DLJSON:";
const OUTPUT_PATH_PREFIX: &str = "DLPATH:";

/// Trần cho ffprobe của lưới hậu kỳ — cùng con số và cùng lý do với `PROBE_TIMEOUT` bên `cut.rs`:
/// file trên ổ mạng/ổ ngoài đã ngủ có thể làm ffprobe đứng VÔ HẠN, và không có trần thì promise
/// `run_download` không bao giờ resolve — mục kẹt ở «merging/100%» mãi mãi (audit 20/08).
const POST_PROBE_TRAN: Duration = Duration::from_secs(20);

/// Nhịp ngó `try_wait` của vòng đợi có trần — cùng nhịp `POLL_INTERVAL` bên `cut.rs`.
const POST_PROBE_NHIP: Duration = Duration::from_millis(25);

/// Đợi một child ĐÃ VÀO SỔ `Running` kết thúc, có trần thời gian.
///
/// Vì sao không dùng `cut::run_capture_within`: bản đó tự giữ `Child` nên kill_all lúc thoát và
/// cú Huỷ không nhìn thấy nó — đúng lỗ audit chỉ ra («ffprobe mồ côi giữ FD của file sau khi app
/// đã thoát»). Ở đây child nằm TRONG sổ suốt vòng đợi, mỗi vòng chỉ giữ khoá đúng một cú
/// `try_wait` (không chặn) rồi nhả ngay — không lặp lại bug ôm-khoá-suốt-wait vừa sửa ở trên.
///
/// Trả `None` khi: child đã bị Huỷ/kill_all rút mất, hoặc quá trần (tự giết, tự thu thây).
fn doi_trong_so_co_tran(
    ledger: &Mutex<Ledger>,
    key: &str,
    tran: Duration,
) -> Option<std::process::ExitStatus> {
    let deadline = Instant::now() + tran;
    loop {
        let trang_thai = {
            let mut led = ledger.lock().ok()?;
            // Huỷ hoặc kill_all đã rút child (`?` trả None luôn) — với người gọi, lượt này coi
            // như không tồn tại.
            led.children.get_mut(key)?.try_wait().ok()?
        };
        if let Some(st) = trang_thai {
            // Xong thật: rút khỏi sổ (khoá ngắn) rồi wait thu thây NGOÀI khoá.
            let child = ledger.lock().ok()?.children.remove(key);
            if let Some(mut c) = child {
                let _ = c.wait();
            }
            return Some(st);
        }
        if Instant::now() >= deadline {
            // Quá trần — rút và giết NGOÀI khoá (kill_group chờ tới 120 ms, không được ôm khoá chừng đó).
            let child = ledger.lock().ok()?.children.remove(key);
            if let Some(mut c) = child {
                kill_group(c.id());
                let _ = c.kill();
                let _ = c.wait();
            }
            return None;
        }
        std::thread::sleep(POST_PROBE_NHIP);
    }
}

/// Sân tạm cho file CONVERT DỞ — trong thư mục tạm của HỆ, tuyệt đối không phải thư mục Tải về.
///
/// Bản trước ghi `.convert.tmp.mp4` NGAY CẠNH file đích: thoát/crash giữa lượt convert là một
/// file mp4 cụt nằm lại vĩnh viễn trong thư mục CỦA NGƯỜI DÙNG — và app không được phép quét xoá
/// theo mẫu tên ở đó (xoá nhầm file người ta còn tệ hơn rác). Đưa file dở vào sân riêng của app
/// thì Exit dọn nguyên sân là xong. Gắn pid cùng phép namespace với `cut::merge_staging_dir`:
/// hai bản app chạy song song không dọn nhầm sân của nhau.
pub fn convert_staging_dir() -> PathBuf {
    std::env::temp_dir().join(format!("retouch-download-convert-{}", std::process::id()))
}

/// Dọn nguyên sân convert. Gọi từ `RunEvent::Exit` SAU `kill_all` — thứ tự bắt buộc, xoá trước
/// là xoá dưới chân một ffmpeg còn đang ghi (cùng luật đã ghi ở `Running::kill_all`).
pub fn clear_convert_staging() {
    let _ = std::fs::remove_dir_all(convert_staging_dir());
}

/// Đưa file convert xong từ sân tạm về đích. `rename` trước — cùng volume là atomic; nhưng temp
/// của hệ với một thư mục Tải về trên ổ ngoài là HAI volume, rename fail (EXDEV) thì copy sang
/// một tên tạm CẠNH đích rồi rename nốt bước cuối (cùng thư mục = cùng volume = atomic), xong
/// xoá bản ở sân. KHÔNG copy đè thẳng lên đích: copy đứt giữa chừng là hỏng luôn file người dùng
/// đã tải được — tệ hơn mọi thứ rác. (Cửa sổ vài giây của bước copy vẫn có thể để lại một file
/// tạm cạnh đích nếu bị kill -9 đúng lúc đó — nhỏ hơn hàng trăm lần so với cửa sổ cả lượt
/// convert trước đây, và chỉ khi thư mục tải nằm khác volume.)
fn don_ve_dich(tmp: &Path, dich: &Path) -> bool {
    if std::fs::rename(tmp, dich).is_ok() {
        return true;
    }
    let canh_dich = PathBuf::from(format!("{}.convert.tmp.mp4", dich.to_string_lossy()));
    let ok = std::fs::copy(tmp, &canh_dich).is_ok() && std::fs::rename(&canh_dich, dich).is_ok();
    if ok {
        let _ = std::fs::remove_file(tmp);
    } else {
        let _ = std::fs::remove_file(&canh_dich);
    }
    ok
}

/// Đuôi file mà lưới hậu kỳ chịu SOI (24/08). Đuôi chỉ là vé vào cửa — ffprobe mới là người
/// phán codec, nên một .mkv chứa h264 vẫn không bị đụng một byte. Trước 24/08 lưới chỉ nhận
/// .mp4: nguồn chỉ có MỘT file VP9 trộn sẵn (không luồng tiếng rời) rơi nhánh lui `b` của
/// selector, yt-dlp giữ nguyên vỏ .webm vì `--merge-output-format` chỉ áp khi GHÉP — file «tải
/// thành công» mà QuickTime mở chết im, và lưới bỏ qua vì đuôi không phải .mp4.
fn luoi_hau_ky_nhan_duoi(path: &str) -> bool {
    let thap = path.to_lowercase();
    thap.ends_with(".mp4") || thap.ends_with(".webm") || thap.ends_with(".mkv")
}

/// Đích .mp4 CẠNH nguồn không-phải-mp4: cùng thư mục, cùng tên, đuôi .mp4 — trùng tên có sẵn
/// thì né sang « (1)», « (2)»… KHÔNG BAO GIỜ đè một file đang tồn tại của người dùng: convert
/// là việc app tự làm thêm, nó không có quyền hy sinh bất cứ file nào để hoàn thành.
fn dich_mp4_canh(nguon: &Path) -> Option<PathBuf> {
    let dir = nguon.parent()?;
    let stem = nguon.file_stem()?.to_string_lossy().into_owned();
    let thang = dir.join(format!("{stem}.mp4"));
    if !thang.exists() {
        return Some(thang);
    }
    (1..100)
        .map(|n| dir.join(format!("{stem} ({n}).mp4")))
        .find(|p| !p.exists())
}

/// Đọc bảng csv của ffprobe (`-show_entries stream=codec_type,codec_name,bit_rate -of csv=p=0`).
/// ffprobe in trường theo thứ tự CANONICAL của section stream — `codec_name,codec_type,bit_rate`
/// — KHÔNG theo thứ tự liệt kê trong -show_entries (đo bằng chính sidecar 24/08); bit_rate vắng
/// (mkv/webm) in «N/A». Trả (vcodec, v_bitrate, acodec) của luồng ĐẦU mỗi loại.
fn doc_probe_codec(text: &str) -> (String, Option<u64>, Option<String>) {
    let mut vcodec = String::new();
    let mut v_bitrate = None;
    let mut acodec = None;
    for line in text.lines() {
        let mut cot = line.trim().split(',');
        let name = cot.next().unwrap_or("").trim();
        let kind = cot.next().unwrap_or("").trim();
        match kind {
            "video" if vcodec.is_empty() => {
                vcodec = name.to_string();
                v_bitrate = cot.next().and_then(|b| b.trim().parse::<u64>().ok());
            }
            "audio" if acodec.is_none() => acodec = Some(name.to_string()),
            _ => {}
        }
    }
    (vcodec, v_bitrate, acodec)
}

/// `-c:a` theo luồng tiếng THẬT (24/08): bản cũ `copy` mù — với nguồn webm là nhét Opus/Vorbis
/// vào vỏ mp4, AVFoundation từ chối y như VP9 và file convert xong VẪN câm. aac/mp3 chép nguyên
/// (mp4 nhận cả hai, QuickTime mở được); không có luồng tiếng thì copy vô hại; còn lại ép AAC.
fn audio_arg_cho(acodec: Option<&str>) -> &'static str {
    match acodec {
        Some("aac") | Some("mp3") | None => "copy",
        Some(_) => "aac",
    }
}

/// LƯỚI HẬU KỲ TƯƠNG THÍCH (19/08): file tải xong mà luồng hình là VP8/VP9 thì QuickTime của
/// macOS KHÔNG mở được — «tải thành công» mà bấm đúp chết im là ca Đại ca báo bằng một file
/// 344KB thật. Selector đã né vp* từ gốc, nhưng nguồn CHỈ CÓ vp9 (nhánh lui cuối) vẫn lọt tới
/// đây — convert bằng chip video (h264_videotoolbox, sidecar ffmpeg có sẵn). Đo: 344KB ≈ 0,3s,
/// 30MB ≈ 7s. Codec xem được (h264/hevc/av1) thì KHÔNG đụng một byte nào.
///
/// MỞ RỘNG 24/08: nhận cả vỏ .webm/.mkv (xem `luoi_hau_ky_nhan_duoi` — trước đây VP9 trộn sẵn
/// trong .webm lọt lưới). Nguồn không-phải-mp4 thì KHÔNG convert đè tại chỗ: ffmpeg tự chọn
/// muxer theo đuôi, ghi vỏ mp4 dưới tên .webm là một file nói dối — đích là file .mp4 CẠNH tên
/// gốc (`dich_mp4_canh`), thành công mới xoá bản gốc, và ĐƯỜNG DẪN MỚI được trả về cho caller
/// cập nhật `output_path` (nút «mở file»/«Fast Cut»/lịch sử tải phải trỏ vào file xem được).
///
/// Trả `Some((codec_nguồn, đường_dẫn_cuối))` khi đã convert; `None` = không đụng gì.
///
/// Bitrate đích = bitrate nguồn × 1,2 (sàn 2M) — KHÔNG hardcode: đo được 31MB nguồn 2M mà ép
/// 4M cứng là file phình 65MB không thêm một nét nào.
///
/// ffprobe LẪN ffmpeg đều vào SỔ Running dưới chính task_id (đã trống sau reclaim) — cú Huỷ và
/// kill_all lúc thoát phủ trọn lưới hậu kỳ; ffprobe còn có trần `POST_PROBE_TRAN` vì nó đọc file
/// người dùng vừa tải (có thể nằm trên ổ mạng). File convert dở ghi vào `convert_staging_dir`
/// rồi `don_ve_dich` — xem hai hàm đó vì sao không ghi cạnh đích nữa.
fn convert_neu_khong_xem_duoc(
    app: &AppHandle,
    ledger: &Arc<Mutex<Ledger>>,
    task_id: &str,
    path: &str,
) -> Option<(String, PathBuf)> {
    if !luoi_hau_ky_nhan_duoi(path) {
        return None;
    }
    // `task_id` là chuỗi app tự sinh, nhưng nó ĐI QUA IPC — một dấu phân cách trong đó biến
    // `join` bên dưới thành đường ghi ra ngoài sân. Bác thẳng thay vì tin (cùng lệ
    // `is_plain_file_name` bên cut.rs).
    if task_id.is_empty() || task_id.contains(['/', '\\', '\0']) {
        return None;
    }
    let ffprobe = cut::find_binary("ffprobe")?;
    // KHÔNG dùng `.output()`: nó đợi vô hạn và child không vào sổ — ffprobe treo trên ổ mạng là
    // run_download treo vĩnh viễn, Huỷ không với tới, thoát app để lại một ffprobe mồ côi giữ FD
    // (audit 20/08). Spawn + vào sổ + đợi có trần, đúng khuôn yt-dlp/ffmpeg quanh đây.
    let mut probe_cmd = command(&ffprobe);
    // KHÔNG -select_streams nữa (24/08): cần cả acodec để `-c:a` chọn đúng — copy mù nhét Opus
    // vào vỏ mp4 là file convert xong vẫn câm. Thứ tự cột: xem `doc_probe_codec`.
    probe_cmd
        .args(["-v", "error", "-show_entries",
               "stream=codec_type,codec_name,bit_rate", "-of", "csv=p=0", path])
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null());
    #[cfg(unix)]
    {
        use std::os::unix::process::CommandExt;
        probe_cmd.process_group(0);
    }
    let mut probe = probe_cmd.spawn().ok()?;
    let probe_stdout = probe.stdout.take();
    if let Err(mut doomed) = Running::admit(ledger, task_id, probe) {
        // Cú Huỷ đến trước — không probe nữa, giết tại chỗ (NGOÀI khoá, admit đã nhả).
        let _ = doomed.kill();
        let _ = doomed.wait();
        return None;
    }
    // stdout rút ở luồng riêng: child chết (huỷ/quá trần) là ống đóng, read_to_end tự về —
    // không có ca hai bên chờ nhau như doc `run_capture_within` bên cut.rs đã tả.
    let doc_stdout = std::thread::spawn(move || {
        use std::io::Read;
        let mut raw = Vec::new();
        if let Some(mut pipe) = probe_stdout {
            let _ = pipe.read_to_end(&mut raw);
        }
        raw
    });
    let probe_status = doi_trong_so_co_tran(ledger, task_id, POST_PROBE_TRAN);
    let out_bytes = doc_stdout.join().unwrap_or_default();
    // Quá trần / bị huỷ / ffprobe kêu lỗi → bỏ lưới hậu kỳ, file gốc giữ nguyên — lưới này là
    // best-effort, không được biến một lượt tải đã xong thành lượt treo.
    if !probe_status.is_some_and(|st| st.success()) {
        return None;
    }
    let text = String::from_utf8_lossy(&out_bytes);
    let (codec, bitrate_goc, acodec) = doc_probe_codec(&text);
    if !codec.starts_with("vp") {
        return None; // h264/hevc/av1/… — xem được, không đụng (kể cả trong vỏ .mkv/.webm)
    }
    let bitrate = bitrate_goc
        .map(|b| (b as f64 * 1.2) as u64)
        .unwrap_or(0)
        .max(2_000_000);

    // Đích: mp4 thì convert ĐÈ tại chỗ như trước; vỏ khác thì ra file .mp4 CẠNH tên gốc — ffmpeg
    // chọn muxer theo đuôi, không có chuyện ghi vỏ mp4 dưới tên .webm. Không tìm được tên đích
    // (parent lạ / 99 bản trùng) thì bỏ lưới, file gốc giữ nguyên — best-effort như mọi nhánh.
    let nguon_la_mp4 = path.to_lowercase().ends_with(".mp4");
    let dich: PathBuf = if nguon_la_mp4 { PathBuf::from(path) } else { dich_mp4_canh(Path::new(path))? };

    let _ = app.emit(
        "download-progress",
        DownloadProgress {
            task_id: task_id.to_string(),
            percent: None,
            downloaded_bytes: 0,
            total_bytes: None,
            speed_bytes_per_sec: None,
            eta_seconds: None,
            stage: "converting".into(),
        },
    );

    let ffmpeg = cut::find_binary("ffmpeg")?;
    // File dở vào SÂN CỦA APP, không phải thư mục Tải về — xem `convert_staging_dir`. Đuôi .mp4
    // giữ nguyên để ffmpeg tự chọn đúng muxer.
    let stage = convert_staging_dir();
    std::fs::create_dir_all(&stage).ok()?;
    let tmp = stage.join(format!("{task_id}.convert.tmp.mp4"));
    let tmp_str = tmp.to_string_lossy().into_owned();
    // Encoder theo HỆ (19/08, dọn đường bản Windows): videotoolbox chỉ tồn tại trên macOS —
    // ghim cứng nó là bước convert chết «Unknown encoder» trên mọi máy Windows. Media
    // Foundation (h264_mf) là encoder hệ thống của Windows, LGPL, dùng chip khi có; các nền
    // khác rơi về libx264 nếu sidecar mang theo. Encoder vắng mặt thì convert fail sạch →
    // giữ nguyên file gốc (không tệ hơn không convert).
    let encoder = if cfg!(target_os = "macos") {
        "h264_videotoolbox"
    } else if cfg!(target_os = "windows") {
        "h264_mf"
    } else {
        "libx264"
    };
    // Convert cũng phải đi qua `command` (= lenh()) như mọi spawn console — bản trần cũ là
    // chỗ DUY NHẤT còn sót sau đợt gộp 27/08, Windows sẽ nháy hộp đen mỗi lần convert.
    let mut cmd = command(&ffmpeg);
    cmd.args(["-v", "error", "-y", "-i", path,
              "-c:v", encoder, "-b:v", &format!("{bitrate}"),
              // `-c:a` theo luồng tiếng thật — xem `audio_arg_cho`: copy mù nhét Opus vào mp4
              // là AVFoundation vẫn từ chối, convert xong file câm y như chưa convert.
              "-c:a", audio_arg_cho(acodec.as_deref()), "-movflags", "+faststart", &tmp_str])
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null());
    #[cfg(unix)]
    {
        use std::os::unix::process::CommandExt;
        cmd.process_group(0);
    }
    let child = cmd.spawn().ok()?;
    // SỔ TIẾN TRÌNH TRÊN ĐĨA (HM-KT-25): stdio null ⇒ app chết thì ffmpeg convert tiếp.
    let _ve = crate::so_nhom::ghi(&child, "chuyen-ma", &tmp_str);
    if let Err(mut doomed) = Running::admit(ledger, task_id, child) {
        // Đã có lệnh huỷ chờ sẵn — không convert nữa, dọn mảnh.
        let _ = doomed.kill();
        let _ = doomed.wait();
        let _ = std::fs::remove_file(&tmp);
        return None;
    }
    // Rút child ra khỏi sổ trong MỘT khoá NGẮN, rồi wait NGOÀI khoá — cùng luật «giết thì giết
    // ngoài khoá» đã ghi ở `admit`. Bản trước viết `.remove(task_id).map(|mut c| c.wait())` một
    // hơi: MutexGuard là temporary sống hết statement, closure của `.map` chạy TRONG statement đó,
    // nên cả lượt convert (0,3s tới nhiều phút) ôm trọn sổ Running — Huỷ mục khác đứng chờ,
    // `is_busy` lúc thoát làm đơ cửa sổ, và chính lượt convert cũng không huỷ được (đo thật
    // audit 20/08). `remove` trả ownership của Child nên guard nhả xong vẫn wait được.
    let child = ledger.lock().ok()?.children.remove(task_id);
    let status = child.map(|mut c| c.wait());
    match status {
        Some(Ok(st)) if st.success() => {
            // rename cùng volume, khác volume thì copy + rename bước cuối — xem `don_ve_dich`.
            if don_ve_dich(&tmp, &dich) {
                // Nguồn .webm/.mkv: bản .mp4 đã YÊN VỊ cạnh tên gốc rồi mới xoá bản gốc —
                // thứ tự này bảo đảm không có khoảnh khắc nào người dùng trắng tay. Xoá trượt
                // (file đang bị giữ) thì còn dư bản gốc, khó chịu nhưng vô hại.
                if !nguon_la_mp4 {
                    let _ = std::fs::remove_file(path);
                }
                Some((codec, dich))
            } else {
                let _ = std::fs::remove_file(&tmp);
                None
            }
        }
        _ => {
            // Convert hỏng/bị huỷ — file gốc vẫn nguyên, người dùng vẫn có thứ đã tải.
            let _ = std::fs::remove_file(&tmp);
            None
        }
    }
}

#[tauri::command]
pub async fn run_download(
    app: AppHandle,
    running: State<'_, Running>,
    task_id: String,
    args: Vec<String>,
    temp_dir: Option<String>,
) -> Result<DownloadOutcome, String> {
    let reclaim_id = task_id.clone();
    let outcome_id = task_id.clone();
    let ledger = running.ledger.clone();
    let temp_dirs = running.temp_dirs.clone();

    // Cùng phép dọn bia mộ như probe_url — xem chú thích ở đó.
    if let Ok(mut led) = ledger.lock() {
        led.cancelled.remove(&task_id);
    }

    // Ghi sổ thư mục tạm TRƯỚC khi spawn — để `RunEvent::Exit` dọn được cả lượt chạy chết non.
    if let Some(dir) = temp_dir.as_deref() {
        if let Ok(mut map) = temp_dirs.lock() {
            map.insert(task_id.clone(), PathBuf::from(dir));
        }
    }

    // Bản sao cho lưới hậu kỳ bên dưới — `app` gốc bị move vào closure tải.
    let app_for_convert = app.clone();
    // `mut` vì lưới hậu kỳ 24/08 có thể ĐỔI output_path (convert .webm ra file .mp4 cạnh tên gốc).
    let mut outcome = tauri::async_runtime::spawn_blocking(move || {
        let mut cmd = ytdlp_command(&app)?;
        cmd.args(&args);

        spawn_and_track(
            cmd,
            &task_id,
            |event| {
                let _ = app.emit("download-progress", event);
            },
            |child| {
                // Sổ mộ — tra + vào sổ trong MỘT khoá (xem `Ledger`): cú huỷ đến trước khi child
                // kịp đăng ký thì giết ngay tại đây, không để một yt-dlp mồ côi tải trọn file
                // dưới một dòng đã báo «đã huỷ».
                if let Err(mut child) = Running::admit(&ledger, &task_id, child) {
                    kill_group(child.id());
                    let _ = child.kill();
                    let _ = child.wait();
                    return Err("Cancelled".to_string());
                }
                Ok(())
            },
            || {
                ledger
                    .lock()
                    .map_err(|_| "internal lock error".to_string())?
                    .children
                    .remove(&reclaim_id)
                    .ok_or_else(|| "Cancelled".to_string())
            },
        )
    })
    .await
    .map_err(|e| format!("The download could not start: {e}"))?;

    // Xong (kể cả lỗi-có-kết-cục) thì thư mục tạm hết cần dọn-lúc-thoát; huỷ thì `cancel_download`
    // đã tự dọn. JS vẫn gọi `cleanup_temp` cho vỏ còn lại — hai đường không giẫm nhau.
    // Lưới hậu kỳ: chỉ chạy khi tải THÀNH CÔNG và codec không xem được trên macOS.
    if let Ok(ref mut o) = outcome {
        if o.success {
            if let Some(path) = o.output_path.clone() {
                let ledger2 = running.ledger.clone();
                let app2 = app_for_convert;
                let id2 = outcome_id.clone();
                let converted = tauri::async_runtime::spawn_blocking(move || {
                    convert_neu_khong_xem_duoc(&app2, &ledger2, &id2, &path)
                })
                .await
                .ok()
                .flatten();
                if let Some((codec, dich)) = converted {
                    eprintln!("[download] {outcome_id}: {codec} → h264 (hệ này không mở được {codec})");
                    // Nguồn .webm/.mkv convert ra file .mp4 CẠNH tên gốc (24/08) — outcome phải
                    // trỏ vào file CUỐI: nút «mở file», «Mở trong Fast Cut» và lịch sử tải đều
                    // đọc đường dẫn này; trỏ vào .webm đã xoá là ba nút chết cùng lúc.
                    o.output_path = Some(dich.to_string_lossy().into_owned());
                    o.output_bytes = co_kich_thuoc(o.output_path.as_deref());
                }
            }
        }
    }
    running.forget_temp(&outcome_id);
    outcome
}

/// Huỷ một mục: giết cả nhóm tiến trình, rồi xoá thư mục tạm của riêng nó.
///
/// `temp_dir` là thư mục `-P temp:` mà `ytdlpArgs.ts` đã cấp riêng cho task này. Xoá nguyên nó là
/// cách duy nhất chắc chắn không đụng vào file của mục khác — không có phép đoán «file `.part` nào
/// là rác của ai» trong thư mục Tải về chung.
/// `async` + spawn_blocking (17/08): thân lệnh có `kill_group` (chờ tới 120 ms) và `remove_dir_all`
/// trên thư mục có thể chứa nhiều GB — chạy sync trên luồng chính là cả cửa sổ khựng theo.
#[tauri::command]
pub async fn cancel_download(
    running: State<'_, Running>,
    task_id: String,
    temp_dir: Option<String>,
) -> Result<(), String> {
    let ledger = running.ledger.clone();
    let temp_dirs = running.temp_dirs.clone();
    tauri::async_runtime::spawn_blocking(move || {
        // Rút child HOẶC ghi mộ — một critical section (xem `Ledger`).
        if let Some(mut child) = Running::take_or_tombstone(&ledger, &task_id) {
            kill_group(child.id());
            let _ = child.kill();
            let _ = child.wait();
        }
        if let Ok(mut map) = temp_dirs.lock() {
            map.remove(&task_id);
        }
        if let Some(dir) = temp_dir {
            // Chốt an toàn: chỉ xoá thư mục MANG ĐÚNG TÊN app đặt ra — xem `remove_task_dir`.
            remove_task_dir(&PathBuf::from(&dir));
        }
    })
    .await
    .map_err(|e| format!("The cancel could not run: {e}"))
}

/// Dọn vỏ thư mục tạm sau khi một mục KẾT THÚC bình thường — yt-dlp đã dời file hoàn chỉnh ra
/// thư mục đích rồi, còn lại là cái vỏ (và đôi khi một mảnh `.part` của phụ đề bị bỏ dở).
///
/// Cùng chốt an toàn với `cancel_download`: chỉ xoá thư mục MANG ĐÚNG TÊN app đặt ra. Một
/// `remove_dir_all` chạy trên chuỗi đến từ tầng trên phải có hai lớp khoá.
#[tauri::command]
pub async fn cleanup_temp(temp_dir: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || remove_task_dir(&PathBuf::from(&temp_dir)))
        .await
        .map_err(|e| format!("The cleanup could not run: {e}"))
}

/// Nội dung CHỮ của clipboard — cho gợi ý «link vừa copy có muốn thêm không».
///
/// `/usr/bin/pbpaste` chứ không phải một plugin clipboard: bản cài chỉ có arm64 macOS (xem
/// `binaries/README.md`), pbpaste có trên MỌI máy Mac, và thêm một crate + một quyền capability
/// chỉ để đọc một chuỗi là cái giá không đáng. Nơi khác trả rỗng — tính năng gợi ý tự tắt, không
/// có gì gãy.
#[cfg(target_os = "macos")]
#[tauri::command]
pub async fn read_clipboard() -> String {
    // spawn_blocking như `dir_is_writable` ngay dưới: `.output()` đợi trọn một tiến trình —
    // pbpaste bình thường tức thì, nhưng clipboard đang bị một app khác giữ là đứng cả UI.
    tauri::async_runtime::spawn_blocking(|| {
        Command::new("/usr/bin/pbpaste")
            .stdin(Stdio::null())
            .output()
            .ok()
            .filter(|out| out.status.success())
            .map(|out| String::from_utf8_lossy(&out.stdout).into_owned())
            .unwrap_or_default()
    })
    .await
    .unwrap_or_default()
}

#[cfg(not(target_os = "macos"))]
#[tauri::command]
pub async fn read_clipboard() -> String {
    String::new()
}

// ─────────────────────────────────────────────────────────────────────────────
// Thư mục và mở file
// ─────────────────────────────────────────────────────────────────────────────

/// `~/Downloads`. KHÔNG tự tạo thư mục con nào — quyết định của Đại ca 15/08.
#[tauri::command]
pub fn default_download_dir(app: AppHandle) -> Option<String> {
    app.path()
        .download_dir()
        .ok()
        // Resolve the OS default without probing protected contents before first use.
        // Actual write permission is checked by dir_is_writable at download time.
        .map(|dir| dir.to_string_lossy().into_owned())
}

#[tauri::command]
pub async fn pick_download_dir(app: AppHandle) -> Option<String> {
    let dir = tauri::async_runtime::spawn_blocking(move || app.dialog().file().blocking_pick_folder())
        .await
        .ok()??;
    dir.into_path().ok().map(|p| p.to_string_lossy().into_owned())
}

/// `true` khi thư mục còn ở đó và ghi được. Rút ổ ngoài giữa chừng là ca này.
///
/// KIỂM BẰNG CÁCH GHI THẬT một file 0 byte rồi xoá — không đọc cờ quyền: `readonly()` chỉ nhìn
/// bit ghi trong mode, mà một thư mục 755 của root thì mode CÓ bit ghi (của chủ) và user vẫn không
/// ghi được — cờ nói «được» trong khi `open(2)` nói «không», và cơ chế §3.7 chết đúng lúc cần.
/// `async` + `spawn_blocking` vì một ổ mạng ngủ có thể ôm cú ghi này vài giây.
#[tauri::command]
/// BA trạng thái chứ không phải bool (17/08): «thư mục biến mất» và «macOS chặn quyền (TCC)»
/// là hai bệnh khác hẳn nhau — bool gộp chung làm app khuyên «chọn thư mục khác» cho một ca mà
/// thứ cần làm là cấp quyền trong System Settings, rồi còn tự trỏ về ~/Downloads là chính thư
/// mục đang bị chặn. Trả chuỗi `"ok" | "missing" | "denied"` — hợp đồng với `native.ts`.
pub async fn dir_is_writable(path: String) -> String {
    tauri::async_runtime::spawn_blocking(move || {
        let dir = PathBuf::from(&path);
        if !dir.is_dir() {
            return "missing".to_string();
        }
        let probe = dir.join(format!(".retouch-write-test-{}", std::process::id()));
        match std::fs::File::create(&probe) {
            Ok(_) => {
                let _ = std::fs::remove_file(&probe);
                "ok".to_string()
            }
            // Ba bệnh, ba câu (17/09): quyền (TCC) · ổ chỉ-đọc · đĩa đầy — xem `phan_loai_loi_ghi`.
            Err(e) => phan_loai_loi_ghi(&e).to_string(),
        }
    })
    .await
    .unwrap_or_else(|_| "missing".to_string())
}

/// Thân chung của «hiện trong Finder» — `open_path` rơi về đây cho file ngoài danh sách trắng.
/// `.spawn()` chứ không `.status()` (17/08): mã thoát của `open` vốn bị bỏ qua, mà `.status()`
/// thì ĐỢI — Finder đang bận (volume mạng ngủ) là treo luồng gọi theo.
#[cfg(target_os = "macos")]
fn reveal_sync(path: &str) -> Result<(), String> {
    if !Path::new(path).exists() {
        return Err("The file is no longer there — it may have been moved or deleted.".to_string());
    }
    Command::new("/usr/bin/open")
        .arg("-R")
        .arg(path)
        .stdin(Stdio::null())
        .spawn()
        .map_err(|e| format!("Could not open Finder: {e}"))?;
    Ok(())
}

#[cfg(target_os = "macos")]
#[tauri::command]
pub async fn reveal_in_finder(path: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || reveal_sync(&path))
        .await
        .map_err(|e| format!("Could not open Finder: {e}"))?
}

#[cfg(not(target_os = "macos"))]
#[tauri::command]
pub async fn reveal_in_finder(_path: String) -> Result<(), String> {
    Err("macOS only.".to_string())
}

/// Đuôi file mà «Mở file» chịu mở thẳng. Mọi thứ khác rơi về «hiện trong Finder» — một trang lạ
/// (đường generic của yt-dlp) về lý thuyết có thể dụ app mở một file thực thi, và `open` trên một
/// binary là CHẠY nó. Danh sách trắng rẻ hơn mọi lời giải thích sau tai nạn.
const OPENABLE_EXT: &[&str] = &[
    "mp4", "m4v", "mov", "webm", "mkv", "avi", "m4a", "mp3", "wav", "aac", "opus", "ogg", "flac",
    "srt", "vtt", "jpg", "jpeg", "png", "webp", "gif",
];

#[cfg(target_os = "macos")]
#[tauri::command]
pub async fn open_path(path: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let p = Path::new(&path);
        if !p.exists() {
            return Err("The file is no longer there — it may have been moved or deleted.".to_string());
        }
        let ext = p.extension().map(|e| e.to_string_lossy().to_lowercase()).unwrap_or_default();
        if !OPENABLE_EXT.contains(&ext.as_str()) {
            // Không mở thẳng thứ không phải media — chỉ CHỈ ra nó nằm đâu.
            return reveal_sync(&path);
        }
        Command::new("/usr/bin/open")
            .arg(&path)
            .stdin(Stdio::null())
            .spawn()
            .map_err(|e| format!("Could not open the file: {e}"))?;
        Ok(())
    })
    .await
    .map_err(|e| format!("Could not open the file: {e}"))?
}

#[cfg(not(target_os = "macos"))]
#[tauri::command]
pub async fn open_path(_path: String) -> Result<(), String> {
    Err("macOS only.".to_string())
}

// ─────────────────────────────────────────────────────────────────────────────
// Tự cập nhật yt-dlp — §6
// ─────────────────────────────────────────────────────────────────────────────

/// Khoá sổ Running của lượt tự cập nhật — cố định vì mỗi lúc chỉ một lượt.
const UPDATE_KEY: &str = "update:ytdlp";

const YTDLP_LATEST_URL: &str =
    "https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_macos";

/// Trang «bản phát hành mới nhất» của yt-dlp. GitHub trả 302 sang `…/releases/tag/<phiên bản>`,
/// nên chỉ cần đọc URL cuối cùng sau khi đi hết chuỗi chuyển hướng là biết bản mới nhất là gì.
const YTDLP_LATEST_TAG_URL: &str = "https://github.com/yt-dlp/yt-dlp/releases/latest";

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct UpdateProgress {
    percent: Option<f32>,
    stage: String,
}

/// Kết quả một lượt cập nhật — **không còn là một chuỗi phiên bản trần** (đổi 28/08).
///
/// Đại ca đòi «nếu update xong thì cũng cần có báo cáo là đã download». Một câu «đã cập nhật lên
/// 2026.07.04» không phải báo cáo: nó không nói app vừa kéo về bao nhiêu, ghi vào đâu, và có phải
/// khởi động lại không. Ba trường dưới đây là ba câu trả lời đó, đọc từ SỰ THẬT trên đĩa chứ
/// không phải từ hằng số.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateReport {
    /// Phiên bản của binary VỪA TẢI, lấy từ chính `--version` của nó (đã chạy để nghiệm thu).
    pub version: String,
    /// Kích thước file đã ghi, đọc bằng `metadata()` sau khi rename — không phải Content-Length
    /// mà máy chủ HỨA. Số này là thứ duy nhất chứng minh «đã tải xong thật».
    pub bytes: u64,
    /// Thư mục đã ghi vào — người dùng cần biết bản mới nằm ngoài .app, để hiểu vì sao gỡ app
    /// không xoá nó và vì sao bản sidecar vẫn còn nguyên làm lưới an toàn.
    pub path: String,
    /// **CÓ PHẢI KHỞI ĐỘNG LẠI KHÔNG.** Hôm nay LUÔN `false`, và đó là một sự thật đã trả giá để
    /// có: cú `rename` thay binary dưới đúng đường dẫn cũ, nên nếu app còn giữ sổ nhớ bung sẵn
    /// (`PYI_HOMES`) thì mọi lượt spawn sau đó chạy runtime CŨ với PYZ MỚI — 24/08 đã sập đúng
    /// kiểu đó. Cách sửa lúc ấy là XOÁ SỔ ngay sau rename (xem cuối `update_ytdlp`), chứ không
    /// phải bắt người dùng khởi động lại app. Trường này vẫn tồn tại vì nó là HỢP ĐỒNG: ngày nào
    /// một engine cập-nhật-nóng cần restart thật thì chỗ báo đã có sẵn, không phải bịa thêm.
    pub needs_restart: bool,
}

/// Hỏi bản yt-dlp mới nhất là bản nào — **KHÔNG tải gì**.
///
/// Cách hỏi: `curl -sI -L` lên trang `releases/latest` rồi đọc `%{url_effective}` — URL cuối cùng
/// sau chuyển hướng có dạng `…/releases/tag/2026.07.04`, đoạn cuối chính là phiên bản.
///
/// VÌ SAO KHÔNG DÙNG `api.github.com`: API trả JSON đẹp hơn nhưng chặn theo IP 60 lượt/giờ cho
/// khách vô danh, và một studio nhiều máy sau một NAT sẽ đụng trần rồi nhận về «đã là bản mới
/// nhất» — một lời nói dối im lặng. Đường chuyển hướng không tính vào hạn mức đó, và nó cũng là
/// đúng URL mà `update_ytdlp` tải từ, nên hai lệnh không thể nói về hai bản khác nhau.
///
/// KHÔNG kéo crate HTTP nào: cùng lẽ với `check_update` ở `vongdoi.rs` §3 — `/usr/bin/curl` là
/// binary thật của macOS, và đường tới nó lấy từ `vongdoi::duong_curl()` (một nguồn duy nhất).
#[tauri::command]
pub async fn ytdlp_latest_version() -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let out = command(crate::vongdoi::duong_curl())
            // `-I` (HEAD) chứ không GET: trang release nặng vài trăm KB, ta chỉ cần cái URL cuối.
            // `-o /dev/null` vì vài máy chủ vẫn nhả thân; `-f` để 404 thành mã lỗi chứ không
            // thành một chuỗi rỗng mà ta lỡ đọc là «không có bản nào».
            // Trần thời gian giống `check_update`: một lượt hỏi bản mới không đáng để người dùng
            // chờ lâu hơn mươi giây.
            .args([
                "-fsIL", "--connect-timeout", "10", "--max-time", "20",
                "-o", if cfg!(windows) { "NUL" } else { "/dev/null" },
                "-w", "%{url_effective}",
            ])
            .arg(YTDLP_LATEST_TAG_URL)
            .stdin(Stdio::null())
            .output()
            .map_err(|e| format!("Could not start curl: {e}"))?;
        if !out.status.success() {
            return Err("Could not reach the yt-dlp release page — check the network and try again.".to_string());
        }
        let url = String::from_utf8_lossy(&out.stdout).trim().to_string();
        // `rsplit('/')` chứ không cắt theo độ dài: URL cuối có thể mang query hoặc dấu `/` thừa.
        let tag = url.rsplit('/').find(|s| !s.is_empty()).unwrap_or_default().to_string();
        // NGHIỆM THU TRƯỚC KHI TIN: phiên bản yt-dlp LÀ một ngày (`2026.07.04`). Không có dạng ấy
        // nghĩa là GitHub đã đổi đường chuyển hướng — nói thẳng, đừng trả về «latest» rồi để giao
        // diện so chuỗi và kết luận bừa là có bản mới.
        if age_in_days(&tag).is_none() {
            return Err(format!("The release page answered something unexpected ({url}) — the check was skipped."));
        }
        Ok(tag)
    })
    .await
    .map_err(|e| format!("The check could not run: {e}"))?
}

/// Tải bản yt-dlp mới nhất về `appDataDir`.
///
/// BA QUY TẮC AN TOÀN, không được bỏ cái nào:
///
///   1. Tải vào FILE TẠM, chỉ đổi tên đè lên bản cũ **sau khi `--version` chạy thành công**. Một
///      lần tải đứt mạng không được để lại một binary hỏng mà app vẫn tin.
///   2. KHÔNG BAO GIỜ tự chạy nền. Chỉ chạy khi người dùng bấm — app tự tải binary về máy mà không
///      hỏi là hành vi của phần mềm rác.
///   3. Thất bại thì rơi về sidecar đang có và app vẫn tải được như thường (xem `find_ytdlp`).
///
/// Dùng `curl` của hệ thống thay vì thêm một HTTP client vào Cargo: `/usr/bin/curl` có trên mọi máy
/// macOS, biết theo redirect của GitHub, và `-f` làm nó trả mã lỗi thay vì ghi ra một trang HTML
/// 404 rồi bảo là thành công.
#[tauri::command]
pub async fn update_ytdlp(app: AppHandle, running: State<'_, Running>) -> Result<UpdateReport, String> {
    let ledger = running.ledger.clone();
    // Dọn bia mộ của lượt cập nhật trước (nếu có) — cùng phép với probe/run_download.
    if let Ok(mut led) = ledger.lock() {
        led.cancelled.remove(UPDATE_KEY);
    }
    tauri::async_runtime::spawn_blocking(move || {
        let dir = data_dir(&app).ok_or_else(|| "The app data folder could not be found.".to_string())?;
        std::fs::create_dir_all(&dir).map_err(|e| format!("The app data folder could not be created: {e}"))?;

        let target = dir.join(binary_name("yt-dlp"));
        let temp = dir.join("yt-dlp.download");
        let _ = std::fs::remove_file(&temp);

        let _ = app.emit("ytdlp-update-progress", UpdateProgress { percent: None, stage: "downloading".into() });

        // `command(...)` chứ không `Command::new(...)`: curl là chương trình console, và app
        // không có console trên Windows → hệ tự cấp một cửa sổ đen nhảy lên trước. Đường tới curl
        // lấy từ `vongdoi::duong_curl()` — một nguồn duy nhất cho cả hai chỗ app gọi curl.
        // Nhóm riêng (HM-KT-01 mũi 3): sổ này dừng mọi con bằng `kill_group` — curl đứng đầu
        // nhóm thì cú dừng về ngay khi curl chết (TERM), thay vì `killpg` trượt ESRCH rồi KILL tay.
        let mut child = lenh_nhom(crate::vongdoi::duong_curl())
            // Trần thời gian (17/08): không có thì một GitHub treo là curl chờ VÔ HẠN — nút
            // «Cập nhật» kẹt ở «đang tải» mãi mãi và không có gì huỷ được nó. 20s cho bắt tay,
            // --speed-time/--speed-limit cắt khi tốc độ dưới 1KB/s suốt 30s (file ~35MB, mạng
            // sống thì không bao giờ chạm ngưỡng này).
            .args(["-fL", "--progress-bar", "--connect-timeout", "20", "--speed-time", "30", "--speed-limit", "1024", "-o"])
            .arg(&temp)
            .arg(YTDLP_LATEST_URL)
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::piped())
            .spawn()
            .map_err(|e| format!("Could not start curl: {e}"))?;
        // Sổ tiến trình trên đĩa (HM-KT-25 lượt 2): đo cha giả `kill -9` — curl này (stderr
        // ống, lờ SIGPIPE) tải tiếp > 25 s, ghi 1,2 → 30,7 MB. Vé sống tới cuối closure.
        let _ve = crate::so_nhom::ghi(&child, "cap-nhat-ytdlp", &temp.to_string_lossy());

        // VÀO SỔ Running dưới khoá cố định — `cancel_download(UPDATE_KEY)` và `kill_all` lúc
        // thoát phủ luôn lượt cập nhật; trước đây curl là tiến trình vô chủ.
        let stderr_pipe = child.stderr.take();
        if let Err(mut child) = Running::admit(&ledger, UPDATE_KEY, child) {
            let _ = child.kill();
            let _ = child.wait();
            let _ = std::fs::remove_file(&temp);
            return Err("Cancelled".to_string());
        }

        // `--progress-bar` in `\r####...  45.2%` ra stderr. Đọc phần trăm cuối mỗi khối là đủ để
        // thanh chạy; không khớp được thì thanh về indeterminate, không phải đứng ở 0.
        if let Some(pipe) = stderr_pipe {
            use std::io::Read;
            let mut reader = BufReader::new(pipe);
            let mut buffer = [0u8; 256];
            let mut carry = String::new();
            while let Ok(read) = reader.read(&mut buffer) {
                if read == 0 {
                    break;
                }
                carry.push_str(&String::from_utf8_lossy(&buffer[..read]));
                if let Some(percent) = carry
                    .rsplit(['\r', '\n'])
                    .find_map(|chunk| chunk.trim().strip_suffix('%')?.rsplit(' ').next()?.parse::<f32>().ok())
                {
                    let _ = app.emit(
                        "ytdlp-update-progress",
                        UpdateProgress { percent: Some(percent), stage: "downloading".into() },
                    );
                }
                carry.clear();
            }
        }

        // Rút lại từ sổ — trống nghĩa là ai đó đã huỷ giữa chừng.
        let mut child = ledger
            .lock()
            .map_err(|_| "internal lock error".to_string())?
            .children
            .remove(UPDATE_KEY)
            .ok_or_else(|| {
                let _ = std::fs::remove_file(&temp);
                "Cancelled".to_string()
            })?;
        let status = child.wait().map_err(|e| format!("curl did not exit cleanly: {e}"))?;
        if !status.success() {
            let _ = std::fs::remove_file(&temp);
            return Err("Fetching the new build failed — check the network and try again. The current copy is untouched.".to_string());
        }

        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            std::fs::set_permissions(&temp, std::fs::Permissions::from_mode(0o755))
                .map_err(|e| format!("Could not mark the file executable: {e}"))?;
        }

        let _ = app.emit("ytdlp-update-progress", UpdateProgress { percent: None, stage: "verifying".into() });

        // QUY TẮC 1. Bản vừa tải phải TỰ CHỨNG MINH nó chạy được, trước khi được thay bản cũ.
        let probe = command(&temp)
            .arg("--version")
            .env("PATH", child_path())
            .stdin(Stdio::null())
            .output();
        let version = match probe {
            Ok(out) if out.status.success() => String::from_utf8_lossy(&out.stdout).trim().to_string(),
            _ => {
                let _ = std::fs::remove_file(&temp);
                return Err(
                    "The downloaded file would not run, so it was discarded. The current copy is untouched.".to_string()
                );
            }
        };

        std::fs::rename(&temp, &target).map_err(|e| {
            let _ = std::fs::remove_file(&temp);
            format!("Could not replace the old copy: {e}")
        })?;

        // XOÁ SỔ NHỚ BUNG SẴN (24/08): PYI_HOMES memo theo ĐƯỜNG DẪN cho cả đời tiến trình, mà
        // cú rename trên vừa thay binary dưới đúng đường dẫn cũ — không xoá thì mọi spawn sau
        // «Cập nhật» chạy runtime của bản CŨ với PYZ của bản MỚI (ImportError trên mọi link tới
        // khi mở lại app). Clear CẢ MAP chứ không remove một entry: khoá của map là đường dẫn ĐÃ
        // canonicalize (ytdlp_command làm việc đó, ở đây thì chưa), và một entry `None` của lượt
        // bung hỏng trước cũng phải được xoá để binary mới có cơ hội bung lại. Map thực tế chỉ
        // giữ một entry nên clear không tốn gì; lượt spawn kế tự dựng + tự nghiệm thu lại qua
        // `pyi_build_home`. Chốt hai lớp: memo-hit trong `pyi_home_for` cũng tự đối chiếu khoá.
        if let Some(homes) = PYI_HOMES.get() {
            if let Ok(mut guard) = homes.lock() {
                guard.clear();
            }
        }

        let _ = app.emit("ytdlp-update-progress", UpdateProgress { percent: Some(100.0), stage: "done".into() });
        // Đo cỡ SAU rename, trên file ĐÍCH — không phải trên `temp` (đã đổi tên) và không phải
        // Content-Length. Đọc hỏng thì báo 0 chứ không làm hỏng cả lượt cập nhật đã thành công:
        // một con số thiếu trong báo cáo không đáng để vứt một binary vừa nghiệm thu xong.
        let bytes = std::fs::metadata(&target).map(|m| m.len()).unwrap_or(0);
        Ok(UpdateReport {
            version,
            bytes,
            path: dir.to_string_lossy().into_owned(),
            // Xem ghi chú dài ở `UpdateReport::needs_restart`: sổ nhớ bung sẵn vừa được xoá ngay
            // trên, nên lượt tải kế tiếp đã dùng binary mới — không có gì để khởi động lại.
            needs_restart: false,
        })
    })
    .await
    .map_err(|e| format!("The update could not run: {e}"))?
}

// ─────────────────────────────────────────────────────────────────────────────
// Khởi động
// ─────────────────────────────────────────────────────────────────────────────

/// Nói ra sớm nếu thiếu yt-dlp hoặc thiếu JS runtime, thay vì để người dùng phát hiện lúc bấm tải.
pub fn on_startup(app: &AppHandle) {
    if find_ytdlp(app).is_none() {
        eprintln!("[download] không tìm thấy yt-dlp; workspace Download sẽ không tải được.");
    } else if !has_js_runtime() {
        eprintln!("[download] không tìm thấy deno/node/bun; YouTube sẽ gãy (yt-dlp-ejs cần một JS runtime).");
    }
    // ffmpeg dùng chung với Fast Cut. Không đóng gói bản thứ hai — xem `binaries/README.md`.
    if cut::find_binary("ffmpeg").is_none() {
        eprintln!("[download] không tìm thấy ffmpeg; ghép hình+tiếng sẽ gãy.");
    }
}

/// Đường dẫn ffmpeg tuyệt đối cho `--ffmpeg-location`. Tầng JS hỏi một lần rồi giữ.
#[tauri::command]
pub fn ffmpeg_location() -> Option<String> {
    cut::find_binary("ffmpeg").map(|p| p.to_string_lossy().into_owned())
}

// ─────────────────────────────────────────────────────────────────────────────
// Test
// ─────────────────────────────────────────────────────────────────────────────

#[cfg(test)]
mod tests {
    use super::*;

    /// MÁY ĐO cho DL-02 (24/08), không phải gate — `#[ignore]` vì nó spawn yt-dlp thật ~20 s.
    /// Chạy tay: `cargo test do_toc_do_ytdlp_version -- --ignored --nocapture`.
    ///
    /// Nó đo đúng hai cách spawn mà `ytdlp_status_blocking` từng/đang dùng: (1) trần — bootloader
    /// bung lại ~140 file mỗi lượt; (2) qua ba biến `_PYI_*` trỏ vào thư mục đã `pyi_unpack`.
    /// Số đo 24/08 trên sidecar đang đóng gói (M-series, 2 lượt chạy, sau warm-up trả giá kiểm
    /// chữ ký 4,56–4,97 s): trần 4,68–4,74 s · có env 0,34–0,40 s (132 file bung). Assert giữ một RĂNG thật: env phải nhanh hơn trần ≥5 lần —
    /// nếu cơ chế bung sẵn chết im (đổi tên biến ở PyInstaller mới), phép đo này là nơi lộ ra.
    #[test]
    #[ignore = "máy đo, spawn yt-dlp thật — chạy tay khi cần số"]
    fn do_toc_do_ytdlp_version() {
        let binary = Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("binaries")
            .join(ten_sidecar("yt-dlp"));
        if !binary.is_file() {
            eprintln!("bỏ qua: chưa có sidecar yt-dlp");
            return;
        }
        let binary = binary.canonicalize().expect("canonicalize sidecar");
        let home = std::env::temp_dir().join(format!("ytdlp-do-toc-do-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&home);
        let files = pyi_unpack(&binary, &home).expect("pyi_unpack phải bung được sidecar");

        let spawn_env = || {
            command(&binary)
                .arg("--version")
                .env("PATH", child_path())
                .env("_PYI_PARENT_PROCESS_LEVEL", "0")
                .env("_PYI_APPLICATION_HOME_DIR", &home)
                .env("_PYI_ARCHIVE_FILE", &binary)
                .stdin(Stdio::null())
                .output()
        };
        // Warm-up: lượt env ĐẦU trả giá macOS kiểm chữ ký từng inode mới ghi — giá một lần.
        let t = Instant::now();
        let dau = spawn_env().expect("spawn env warm-up");
        let gia_lan_dau = t.elapsed();
        assert!(dau.status.success(), "--version qua env phải chạy được");

        let t = Instant::now();
        let am = spawn_env().expect("spawn env ấm");
        let co_env = t.elapsed();

        let t = Instant::now();
        let tran = command(&binary)
            .arg("--version")
            .env("PATH", child_path())
            .stdin(Stdio::null())
            .output()
            .expect("spawn trần");
        let khong_env = t.elapsed();

        eprintln!(
            "[đo] {files} file bung · lượt env đầu (kiểm chữ ký) {:.2}s · env ấm {:.3}s · trần {:.2}s",
            gia_lan_dau.as_secs_f32(),
            co_env.as_secs_f32(),
            khong_env.as_secs_f32()
        );
        assert!(am.status.success() && tran.status.success());
        assert!(
            khong_env > co_env * 5,
            "env phải nhanh hơn trần ≥5 lần — bung sẵn chết im? trần={khong_env:?} env={co_env:?}"
        );
        let _ = std::fs::remove_dir_all(&home);
    }

    /// «Đổi binary là đổi khoá» phải đúng TRONG TIẾN TRÌNH, không chỉ trên đĩa (24/08): trước
    /// đây PYI_HOMES memo theo ĐƯỜNG DẪN cho cả đời tiến trình, nên «Cập nhật yt-dlp» (ghi binary
    /// mới đè đúng đường dẫn cũ) xong là mọi spawn chạy runtime CŨ với PYZ MỚI — ImportError trên
    /// mọi link tới khi mở lại app. Phép thử đi qua đúng `pyi_home_con_khop`, chốt của memo-hit.
    #[test]
    fn doi_binary_la_doi_khoa_trong_tien_trinh() {
        let goc = std::env::temp_dir().join(format!("pyi-khoa-test-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&goc);
        std::fs::create_dir_all(&goc).unwrap();
        let binary = goc.join("yt-dlp-gia");
        std::fs::write(&binary, b"phien ban 1").unwrap();
        let key = pyi_cache_key(&binary).expect("file có metadata là có khoá");
        let home = goc.join(&key);

        assert!(
            pyi_home_con_khop(&binary, &home),
            "binary chưa đổi thì home mang tên khoá của nó phải được tin"
        );
        // «Cập nhật yt-dlp» mô phỏng: ghi nội dung MỚI đè đúng đường dẫn — size đổi là khoá đổi
        // (không dựa vào mtime: hai lần ghi có thể rơi cùng một giây).
        std::fs::write(&binary, b"phien ban 2 dai hon han").unwrap();
        assert!(
            !pyi_home_con_khop(&binary, &home),
            "binary ĐÃ đổi mà memo vẫn được tin — đúng bug «runtime cũ + PYZ mới» 24/08"
        );
        // Đối chứng âm: home tên lạ (không phải khoá nào) không bao giờ được tin.
        assert!(!pyi_home_con_khop(&binary, &goc.join("khong-phai-khoa")));
        // Binary biến mất (bị xoá tay) → không còn khoá → memo phải bị bác, không panic.
        std::fs::remove_file(&binary).unwrap();
        assert!(!pyi_home_con_khop(&binary, &home));
        let _ = std::fs::remove_dir_all(&goc);
    }

    /// Ca đã báo trong audit 20/08: ffprobe hậu kỳ treo trên ổ mạng là `run_download` treo vĩnh
    /// viễn. `sleep 30` đóng vai ffprobe kẹt; nó phải bị giết trong trần, và sổ Running phải
    /// SẠCH sau đó — child kẹt lại trong sổ là `is_busy` nói dối lúc thoát.
    #[test]
    fn ffprobe_qua_tran_bi_giet_va_rut_khoi_so() {
        let ledger = Arc::new(Mutex::new(Ledger::default()));
        let child = Command::new("/bin/sleep")
            .arg("30")
            .stdin(Stdio::null())
            .spawn()
            .expect("máy test phải có /bin/sleep");
        Running::admit(&ledger, "t-tran", child).expect("sổ trống thì admit phải nhận");

        let bat_dau = Instant::now();
        let status = doi_trong_so_co_tran(&ledger, "t-tran", Duration::from_millis(300));
        let troi_qua = bat_dau.elapsed();

        assert!(status.is_none(), "quá trần phải trả None, không phải ngồi đợi sleep 30s");
        assert!(troi_qua < Duration::from_secs(5), "trần phải THẬT SỰ chấm dứt cú đợi: {troi_qua:?}");
        assert!(
            ledger.lock().unwrap().children.is_empty(),
            "child quá trần phải bị rút khỏi sổ — kẹt lại là is_busy nói dối"
        );
    }

    /// Đường thuận: child xong sớm thì trả đúng status và sổ cũng sạch — không zombie.
    #[test]
    fn ffprobe_xong_som_tra_status_va_so_sach() {
        let ledger = Arc::new(Mutex::new(Ledger::default()));
        let child = Command::new("/bin/sleep")
            .arg("0")
            .stdin(Stdio::null())
            .spawn()
            .expect("máy test phải có /bin/sleep");
        Running::admit(&ledger, "t-xong", child).expect("sổ trống thì admit phải nhận");

        let status = doi_trong_so_co_tran(&ledger, "t-xong", Duration::from_secs(20));
        assert!(status.is_some_and(|st| st.success()), "sleep 0 phải kết thúc thành công");
        assert!(ledger.lock().unwrap().children.is_empty());
    }

    /// Lưới hậu kỳ phải soi CẢ .webm/.mkv (24/08): nguồn chỉ có MỘT file VP9 trộn sẵn rơi nhánh
    /// lui `b` của selector, yt-dlp giữ nguyên .webm (`--merge-output-format` chỉ áp khi GHÉP) —
    /// bản cũ return sớm ở «không phải .mp4» nên file «tải thành công» mà QuickTime mở chết im.
    /// Đuôi chỉ là VÉ VÀO CỬA — ffprobe vẫn là người phán codec (h264 trong .mkv không bị đụng).
    #[test]
    fn luoi_hau_ky_nhan_dung_duoi() {
        for co in ["a.mp4", "b.MP4", "c.webm", "d.WebM", "e.mkv"] {
            assert!(luoi_hau_ky_nhan_duoi(co), "{co} phải được lưới soi");
        }
        for khong in ["a.m4a", "b.mp3", "c.jpg", "d.srt", "e.mp4.part", "f"] {
            assert!(!luoi_hau_ky_nhan_duoi(khong), "{khong} không phải việc của lưới");
        }
    }

    /// Convert nguồn KHÔNG-mp4 thì ra file .mp4 CẠNH tên gốc, không bao giờ đè file có sẵn của
    /// người dùng — «clip.webm» → «clip.mp4», trùng thì «clip (1).mp4».
    #[test]
    fn dich_mp4_canh_khong_de_file_co_san() {
        let goc = std::env::temp_dir().join(format!("dl-dich-mp4-test-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&goc);
        std::fs::create_dir_all(&goc).unwrap();
        let nguon = goc.join("clip.webm");
        std::fs::write(&nguon, b"vp9").unwrap();

        assert_eq!(dich_mp4_canh(&nguon), Some(goc.join("clip.mp4")), "chưa trùng thì lấy thẳng tên gốc + .mp4");
        std::fs::write(goc.join("clip.mp4"), b"cua nguoi dung").unwrap();
        assert_eq!(dich_mp4_canh(&nguon), Some(goc.join("clip (1).mp4")), "trùng thì né sang (1), không đè");
        std::fs::write(goc.join("clip (1).mp4"), b"cung cua nguoi dung").unwrap();
        assert_eq!(dich_mp4_canh(&nguon), Some(goc.join("clip (2).mp4")));
        let _ = std::fs::remove_dir_all(&goc);
    }

    /// Bảng csv của ffprobe in theo thứ tự CANONICAL của section stream (`codec_name,codec_type,
    /// bit_rate`), KHÔNG theo thứ tự -show_entries — đã đo bằng chính sidecar 24/08; bit_rate
    /// vắng (mkv/webm) in «N/A». Parser phải chịu cả hai và chịu file không có luồng tiếng.
    #[test]
    fn doc_probe_codec_dung_hang_dung_cot() {
        // Đo thật từ sidecar: mp4 h264+aac.
        let (v, vbr, a) = doc_probe_codec("h264,video,85144\naac,audio,70303\n");
        assert_eq!((v.as_str(), vbr, a.as_deref()), ("h264", Some(85_144), Some("aac")));
        // Đo thật: mkv remux — bit_rate «N/A».
        let (v, vbr, a) = doc_probe_codec("h264,video,N/A\naac,audio,N/A\n");
        assert_eq!((v.as_str(), vbr, a.as_deref()), ("h264", None, Some("aac")));
        // webm vp9+opus (ca đích của lưới 24/08).
        let (v, _, a) = doc_probe_codec("vp9,video,1000000\nopus,audio,N/A\n");
        assert_eq!((v.as_str(), a.as_deref()), ("vp9", Some("opus")));
        // Chỉ hình, không luồng tiếng.
        let (v, _, a) = doc_probe_codec("vp9,video,N/A\n");
        assert_eq!((v.as_str(), a), ("vp9", None));
        // Đối chứng âm: bảng rỗng → không codec nào, người gọi bỏ lưới.
        let (v, vbr, a) = doc_probe_codec("");
        assert_eq!((v.as_str(), vbr, a), ("", None, None));
    }

    /// `-c:a` theo LUỒNG TIẾNG THẬT (24/08): copy mù như bản cũ sẽ nhét Opus/Vorbis vào vỏ mp4 —
    /// AVFoundation cũng từ chối y như VP9, convert xong vẫn câm. aac/mp3 chép nguyên (nhanh,
    /// không mất chất); không có luồng tiếng thì copy vô hại; còn lại ép về AAC.
    #[test]
    fn am_thanh_theo_codec_that() {
        assert_eq!(audio_arg_cho(Some("aac")), "copy");
        assert_eq!(audio_arg_cho(Some("mp3")), "copy");
        assert_eq!(audio_arg_cho(None), "copy");
        assert_eq!(audio_arg_cho(Some("opus")), "aac");
        assert_eq!(audio_arg_cho(Some("vorbis")), "aac");
    }

    /// Đường về đích của file convert (audit 20/08: file dở không còn nằm trong thư mục Tải về).
    /// Cùng volume nên đi nhánh rename; nhánh copy xuyên volume không dựng được trong unit test —
    /// ghi nhận ở đây thay vì giả vờ đã thử.
    #[test]
    fn don_ve_dich_chuyen_file_khong_de_rac() {
        let goc = std::env::temp_dir().join(format!("dl-convert-test-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&goc);
        std::fs::create_dir_all(goc.join("san")).unwrap();
        std::fs::create_dir_all(goc.join("dich")).unwrap();
        let tmp = goc.join("san/t1.convert.tmp.mp4");
        let dich = goc.join("dich/video.mp4");
        std::fs::write(&tmp, b"h264-gia").unwrap();
        std::fs::write(&dich, b"vp9-goc").unwrap(); // đích đã có file gốc — rename phải ĐÈ được

        assert!(don_ve_dich(&tmp, &dich), "cùng volume thì rename phải thành công");
        assert_eq!(std::fs::read(&dich).unwrap(), b"h264-gia");
        assert!(!tmp.exists(), "bản ở sân phải biến mất sau khi về đích");
        // Không một file .convert.tmp.mp4 nào được nằm lại cạnh đích.
        let rac = std::fs::read_dir(goc.join("dich"))
            .unwrap()
            .flatten()
            .filter(|e| e.file_name().to_string_lossy().contains(".convert.tmp"))
            .count();
        assert_eq!(rac, 0, "thư mục của người dùng phải sạch rác convert");
        let _ = std::fs::remove_dir_all(&goc);
    }

    /// Đích không ghi được (thư mục cha không tồn tại): trả false và KHÔNG để lại mảnh nào —
    /// người gọi giữ nguyên file gốc, người dùng vẫn có thứ đã tải.
    #[test]
    fn don_ve_dich_fail_sach_khi_khong_ghi_duoc() {
        let goc = std::env::temp_dir().join(format!("dl-convert-fail-test-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&goc);
        std::fs::create_dir_all(&goc).unwrap();
        let tmp = goc.join("t1.convert.tmp.mp4");
        std::fs::write(&tmp, b"h264-gia").unwrap();
        let dich = goc.join("khong-ton-tai/video.mp4");

        assert!(!don_ve_dich(&tmp, &dich), "đích không ghi được thì phải báo false");
        assert!(!dich.exists());
        assert!(tmp.exists(), "bản ở sân để nguyên cho người gọi quyết — nó sẽ remove_file");
        let _ = std::fs::remove_dir_all(&goc);
    }

    #[test]
    fn dong_du_field_ra_tien_do_day_du() {
        let line = r#"{"d":"1048576","t":"10485760","te":"NA","s":"524288","e":"18","f":"NA","fc":"NA"}"#;
        let event = parse_progress_line("t1", line, "downloading").expect("phải parse được");
        assert_eq!(event.downloaded_bytes, 1_048_576);
        assert_eq!(event.total_bytes, Some(10_485_760));
        assert_eq!(event.speed_bytes_per_sec, Some(524_288));
        assert_eq!(event.eta_seconds, Some(18));
        assert_eq!(event.percent, Some(10.0));
    }

    /// Ca livestream/HLS: không khai dung lượng. Phải ra `None` để UI chạy bar indeterminate —
    /// KHÔNG được ra 0%, vì bar ghim 0% đọc ra là app treo.
    #[test]
    fn thieu_total_bytes_thi_percent_la_none() {
        let line = r#"{"d":"4096","t":"NA","te":"NA","s":"NA","e":"NA","f":"NA","fc":"NA"}"#;
        let event = parse_progress_line("t1", line, "downloading").unwrap();
        assert_eq!(event.total_bytes, None);
        assert_eq!(event.percent, None);
        assert_eq!(event.downloaded_bytes, 4096);
    }

    /// Đường cứu của HLS: biết số mảnh thì vẫn ra được phần trăm thật.
    #[test]
    fn khong_biet_dung_luong_nhung_biet_so_manh() {
        let line = r#"{"d":"0","t":"NA","te":"NA","s":"NA","e":"NA","f":"34","fc":"120"}"#;
        let event = parse_progress_line("t1", line, "downloading").unwrap();
        assert_eq!(event.total_bytes, None);
        assert_eq!(event.percent.map(|p| p.round()), Some(28.0));
    }

    #[test]
    fn dung_total_bytes_estimate_khi_khong_co_so_that() {
        let line = r#"{"d":"500","t":"NA","te":"1000","s":"NA","e":"NA","f":"NA","fc":"NA"}"#;
        let event = parse_progress_line("t1", line, "downloading").unwrap();
        assert_eq!(event.total_bytes, Some(1000));
        assert_eq!(event.percent, Some(50.0));
    }

    /// Dòng rác KHÔNG được làm chết tiến trình — nó chỉ trả `None` và đi vào log.
    #[test]
    fn dong_rac_tra_none_chu_khong_panic() {
        assert!(parse_progress_line("t1", "không phải json", "downloading").is_none());
        assert!(parse_progress_line("t1", "{", "downloading").is_none());
        assert!(parse_progress_line("t1", "", "downloading").is_none());
    }

    /// Nguồn khai dung lượng nhỏ hơn số byte thật (HLS ước lượng) — phần trăm phải bị kẹp ở 100,
    /// không được vọt lên 103 và làm con số bên cạnh thanh nói khác thanh.
    #[test]
    fn phan_tram_bi_kep_o_100() {
        let line = r#"{"d":"1030","t":"1000","te":"NA","s":"NA","e":"NA","f":"NA","fc":"NA"}"#;
        assert_eq!(parse_progress_line("t1", line, "downloading").unwrap().percent, Some(100.0));
    }

    #[test]
    fn nhan_ra_cau_file_da_co_san() {
        let line = "[download] /Users/me/Downloads/Video hay.mp4 has already been downloaded";
        assert_eq!(
            already_downloaded_path(line).as_deref(),
            Some("/Users/me/Downloads/Video hay.mp4"),
        );
        assert!(already_downloaded_path("[download] 100% of 4.00MiB").is_none());
    }

    /// Fixture chép ĐÚNG HÌNH DẠNG YouTube trả về (đối chiếu bản dump thật 16/08, video
    /// WM40hG8od10): `_type: video`, `filesize` vắng ở cấp gốc nhưng có `filesize_approx`,
    /// format có `tbr` số thực, và một dòng storyboard vcodec/acodec đều none.
    #[test]
    fn parse_probe_dung_hinh_dang_youtube_that() {
        let fixture = serde_json::json!({
            "_type": "video",
            "extractor_key": "Youtube",
            "title": "Thủ thuật macOS (2025): chia cửa sổ, trackpad đa nhiệm",
            "duration": 975,
            "uploader": "Duy Luân Dễ Thương",
            "channel": "Duy Luân Dễ Thương",
            "thumbnail": "https://i.ytimg.com/vi/WM40hG8od10/maxresdefault.jpg",
            "filesize_approx": 427222739u64,
            "formats": [
                { "format_id": "sb0", "ext": "mhtml", "vcodec": "none", "acodec": "none" },
                { "format_id": "140", "ext": "m4a", "vcodec": "none", "acodec": "mp4a.40.2",
                  "filesize": 15797364u64, "tbr": 129.478 },
                { "format_id": "401", "ext": "mp4", "height": 2160, "fps": 30,
                  "vcodec": "av01.0.12M.08", "acodec": "none",
                  "filesize": 412864680u64, "filesize_approx": 412864639u64,
                  "tbr": 3388.278, "format_note": "2160p" }
            ]
        });
        let out = parse_probe_output(serde_json::to_vec(&fixture).unwrap().as_slice())
            .expect("phải parse được");
        assert!(!out.is_playlist);
        assert_eq!(out.extractor_key.as_deref(), Some("Youtube"));
        assert_eq!(out.duration_sec, Some(975.0));
        assert_eq!(out.uploader.as_deref(), Some("Duy Luân Dễ Thương"));
        assert!(out.thumbnail_url.as_deref().unwrap_or("").contains("i.ytimg.com"));
        assert_eq!(out.estimated_bytes, Some(427_222_739));
        // Storyboard bị lọc, hai dòng thật còn lại với đủ trường.
        assert_eq!(out.formats.len(), 2);
        assert_eq!(out.formats[1].format_id, "401");
        assert_eq!(out.formats[1].height, Some(2160));
        assert_eq!(out.formats[1].note.as_deref(), Some("2160p"));
    }

    #[test]
    fn phan_loai_loi_ghi_ba_benh() {
        use std::io::{Error, ErrorKind};
        assert_eq!(phan_loai_loi_ghi(&Error::from(ErrorKind::ReadOnlyFilesystem)), "readonly");
        assert_eq!(phan_loai_loi_ghi(&Error::from(ErrorKind::StorageFull)), "full");
        assert_eq!(phan_loai_loi_ghi(&Error::from(ErrorKind::PermissionDenied)), "denied");
        // Đối chứng: lỗi lạ vẫn về "denied" — câu phía app có vế «chọn thư mục khác» nên không nói dối.
        assert_eq!(phan_loai_loi_ghi(&Error::from(ErrorKind::Other)), "denied");
    }

    #[test]
    fn co_kich_thuoc_doc_stat_that() {
        let dir = std::env::temp_dir().join(format!("sky-kich-thuoc-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let f = dir.join("a.bin");
        std::fs::write(&f, [7u8; 1234]).unwrap();
        assert_eq!(co_kich_thuoc(f.to_str()), Some(1234));
        assert_eq!(co_kich_thuoc(Some(dir.join("khong-co").to_str().unwrap())), None);
        assert_eq!(co_kich_thuoc(None), None);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn parse_probe_estimates_selected_streams() {
        let streams = br#"{"duration":10,"requested_formats":[{"filesize":1000000},{"tbr":128}]}"#;
        assert_eq!(parse_probe_output(streams).unwrap().estimated_bytes, Some(1_160_000));
        let bitrate = br#"{"duration":20,"tbr":2000}"#;
        assert_eq!(parse_probe_output(bitrate).unwrap().estimated_bytes, Some(5_000_000));
        let unknown = br#"{"duration":20,"formats":[{"filesize":10000000}]}"#;
        assert_eq!(parse_probe_output(unknown).unwrap().estimated_bytes, None);
        let partial = br#"{"duration":20,"requested_formats":[{"filesize":1000},{}]}"#;
        assert_eq!(parse_probe_output(partial).unwrap().estimated_bytes, None);
    }

    #[test]
    fn parse_probe_tu_choi_playlist_that() {
        // Hình dạng THẬT của playlist/kênh sau `--flat-playlist`: mục con TRỎ SANG TRANG KHÁC.
        // Ba mẫu dưới đây bắt từ mạng thật (playlist YouTube · kênh · hồ sơ TikTok).
        let a = parse_probe_output(br#"{"_type":"playlist","title":"Mix"}"#).unwrap();
        assert!(a.is_playlist, "playlist rỗng vẫn phải bị từ chối");

        let b = parse_probe_output(
            br#"{"title":"Mix","entries":[{"_type":"url","ie_key":"Youtube","id":"abc"}]}"#,
        )
        .unwrap();
        assert!(b.is_playlist, "mục con _type=url + ie_key là playlist thật");

        let c = parse_probe_output(
            br#"{"_type":"playlist","title":"@ai do","entries":[{"ie_key":"TikTok","id":"1"}]}"#,
        )
        .unwrap();
        assert!(c.is_playlist, "chỉ ie_key thôi cũng đủ — mục con phải bóc tiếp");
    }

    #[test]
    fn parse_probe_nhan_bai_bao_co_video_nhung() {
        // LỖI 18/08 (Đại ca báo): bài báo tienphong.vn bị trả lời «Link này là playlist hoặc kênh».
        // Extractor `Generic` mò được nhiều file media trong HTML rồi gói vào `entries` +
        // `_type: playlist`, nhưng KHÔNG mục nào trỏ sang trang khác — đó là media nằm sẵn trên
        // trang, không phải playlist. Mẫu dưới rút gọn từ JSON probe thật.
        let bai_bao = parse_probe_output(
            br#"{"_type":"playlist","extractor_key":"Generic","title":"Clip mua may lam...",
                 "entries":[{"id":"vid1","url":"https://cdn.tienphong.vn/a.m3u8","formats":[]},
                            {"id":"gif1","url":"https://cdn.tienphong.vn/b.gif.mp4","formats":[]}]}"#,
        )
        .unwrap();
        assert!(
            !bai_bao.is_playlist,
            "bài báo có video nhúng KHÔNG được coi là playlist — mục con không trỏ sang trang nào"
        );
    }

    #[test]
    fn parse_probe_khong_phai_json_ra_cau_loi() {
        match parse_probe_output(b"WARNING: not json") {
            Err(err) => assert!(err.contains("not JSON"), "{err}"),
            Ok(_) => panic!("chuỗi rác mà parse được là bộ parse nói dối"),
        }
    }

    #[test]
    fn warning_lines_chi_lay_dong_warning_bo_trung() {
        let stderr = "WARNING: [youtube] x: mweb client https formats require a GVS PO Token\n\
                      [debug] something\nERROR: boom\n  WARNING: [youtube] x: mweb client https formats require a GVS PO Token\n\
                      WARNING: other";
        let lines = warning_lines(stderr);
        assert_eq!(lines.len(), 2);
        assert!(lines[0].starts_with("WARNING: [youtube]"));
        assert_eq!(lines[1], "WARNING: other");
    }

    #[test]
    fn pyi_toc_doc_dung_archive_tong_hop() {
        // Dựng một archive PyInstaller TỐI THIỂU đúng khuôn: [rác][data entries][TOC][cookie 88B].
        let mut file: Vec<u8> = b"MACHO-BOOTLOADER".to_vec(); // phần mã trước archive
        let start = file.len();
        let payload_b = b"binary-bytes";
        let payload_n = b"Versions/Current/Python";
        let mut body: Vec<u8> = Vec::new();
        let pos_b = body.len();
        body.extend_from_slice(payload_b);
        let pos_n = body.len();
        body.extend_from_slice(payload_n);
        let mut toc: Vec<u8> = Vec::new();
        let mut entry = |pos: usize, len: usize, kind: u8, name: &str| {
            let entry_len = 18 + name.len();
            toc.extend_from_slice(&(entry_len as u32).to_be_bytes());
            toc.extend_from_slice(&(pos as u32).to_be_bytes());
            toc.extend_from_slice(&(len as u32).to_be_bytes());
            toc.extend_from_slice(&(len as u32).to_be_bytes());
            toc.push(0); // không nén
            toc.push(kind);
            toc.extend_from_slice(name.as_bytes());
        };
        entry(pos_b, payload_b.len(), b'b', "lib/x.so");
        entry(pos_n, payload_n.len(), b'n', "Python");
        entry(0, 0, b'z', "PYZ.pyz");
        let toc_pos = body.len();
        let toc_len = toc.len();
        let archive_len = body.len() + toc_len + PYI_COOKIE_LEN;
        file.extend_from_slice(&body);
        file.extend_from_slice(&toc);
        file.extend_from_slice(PYI_COOKIE_MAGIC);
        file.extend_from_slice(&(archive_len as u32).to_be_bytes());
        file.extend_from_slice(&(toc_pos as u32).to_be_bytes());
        file.extend_from_slice(&(toc_len as u32).to_be_bytes());
        file.extend_from_slice(&314u32.to_be_bytes());
        file.extend_from_slice(&[0u8; 64]);

        let (found_start, entries) = pyi_read_toc(&file).expect("archive hợp lệ");
        assert_eq!(found_start as usize, start);
        assert_eq!(entries.len(), 3);
        assert_eq!(entries[0].name, "lib/x.so");
        assert_eq!(entries[0].kind, b'b');
        assert_eq!(entries[1].name, "Python");
        assert_eq!(entries[1].kind, b'n');
        assert_eq!(entries[2].kind, b'z');

        // Bung thật vào thư mục tạm: 'b' ra file, 'n' ra symlink, 'z' ở lại.
        let dir = std::env::temp_dir().join(format!("pyi-test-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let bin = dir.join("fake-ytdlp");
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(&bin, &file).unwrap();
        let dest = dir.join("home");
        let n = pyi_unpack(&bin, &dest).expect("bung được");
        assert_eq!(n, 2);
        assert_eq!(std::fs::read(dest.join("lib/x.so")).unwrap(), payload_b);
        #[cfg(unix)]
        assert_eq!(std::fs::read_link(dest.join("Python")).unwrap(), PathBuf::from("Versions/Current/Python"));
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn pyi_ten_entry_thoat_ra_ngoai_bi_bac() {
        assert!(pyi_safe_name("Python.framework/Versions/3.14/Python"));
        assert!(!pyi_safe_name("../x"));
        assert!(!pyi_safe_name("a/../../x"));
        assert!(!pyi_safe_name("/etc/passwd"));
        assert!(!pyi_safe_name(""));
        assert!(!pyi_read_toc(b"khong phai pyinstaller").is_some());
    }

    /// Bung SIDECAR THẬT nếu có (máy dev) — khớp số file với bản bootloader tự bung (137 file +
    /// 4 symlink đo 22/08 trên 2026.07.04; bản khác có thể lệch vài file nên chỉ đòi «nhiều»).
    #[test]
    fn pyi_bung_sidecar_that_neu_co() {
        let bin = Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("binaries")
            .join(ten_sidecar("yt-dlp"));
        if !bin.is_file() {
            return;
        }
        let dest = std::env::temp_dir().join(format!("pyi-real-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dest);
        let n = pyi_unpack(&bin, &dest).expect("sidecar là gói PyInstaller");
        assert!(n > 100, "chỉ bung được {n} entry");
        assert!(dest.join("base_library.zip").is_file());
        assert!(dest.join("Python.framework").is_dir());
        // Và bản bung phải CHẠY ở chế độ «con» — đây là toàn bộ cơ chế DL-02. Lượt đầu trên thư
        // mục mới mất ~7 s (hệ kiểm chữ ký); lượt hai phải dưới 2 s (đo 22/08: 0,18 s).
        let bin = bin.canonicalize().unwrap(); // sân test trỏ symlink — bootloader đòi đường thật
        let run = || {
            let t = Instant::now();
            let out = command(&bin)
                .arg("--version")
                .env("_PYI_PARENT_PROCESS_LEVEL", "0")
                .env("_PYI_APPLICATION_HOME_DIR", &dest)
                .env("_PYI_ARCHIVE_FILE", &bin)
                .stdin(Stdio::null())
                .output()
                .expect("spawn");
            (out.status.success(), String::from_utf8_lossy(&out.stdout).trim().to_string(), t.elapsed())
        };
        let (ok1, v1, _) = run();
        assert!(ok1 && age_in_days(&v1).is_some(), "chế độ con không chạy: {v1}");
        let (ok2, v2, t2) = run();
        assert!(ok2 && v2 == v1);
        assert!(t2 < Duration::from_secs(2), "lượt hai vẫn mất {t2:?} — cache không có tác dụng");
        let _ = std::fs::remove_dir_all(&dest);
    }

    #[test]
    fn tuoi_cua_ban_yt_dlp() {
        // Bản của chính hôm nay: 0 ngày. Không dựa vào một ngày cứng nào — `days_from_civil` là
        // thứ đang được kiểm, và một hằng số ngày trong test sẽ hết hạn.
        let today = SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_secs() as i64 / 86_400;
        assert_eq!(days_from_civil(1970, 1, 1), 0);
        assert_eq!(days_from_civil(2000, 3, 1), 11_017);
        assert!(age_in_days("không phải phiên bản").is_none());
        assert!(age_in_days("").is_none());
        assert!(age_in_days("2026.13.01").is_none(), "tháng 13 không tồn tại");
        let age = age_in_days("2026.01.01").expect("phải đọc được");
        assert_eq!(age, today - days_from_civil(2026, 1, 1));
    }

    #[test]
    fn probe_deadline_va_giet_tien_trinh_treo() {
        assert_eq!(probe_deadline(&[]), Duration::from_secs(60));
        assert_eq!(
            probe_deadline(&["--socket-timeout".into(), "35".into()]),
            Duration::from_secs(140)
        );
        assert_eq!(
            probe_deadline(&["--socket-timeout".into(), "999".into()]),
            Duration::from_secs(180)
        );

        #[cfg(unix)]
        {
            let ledger = Arc::new(Mutex::new(Ledger::default()));
            let mut cmd = command("/bin/sleep");
            cmd.arg("10");
            let t0 = Instant::now();
            let err = run_probe_process(cmd, &ledger, "probe:hang", Duration::from_millis(250))
                .err()
                .expect("tiến trình ngủ 10s phải bị cắt bởi deadline 250ms");
            assert!(err.contains("Probe timed out"), "nhận {err}");
            assert!(t0.elapsed() < Duration::from_secs(3), "chờ quá lâu: {:?}", t0.elapsed());
            assert!(ledger.lock().unwrap().children.is_empty(), "sổ tiến trình phải sạch sau timeout");
        }
    }
}
