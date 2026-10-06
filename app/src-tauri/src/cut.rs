//! WORKSPACE CUT — phần native của FastCut::Engine (gốc là app Cut riêng, gộp vào host 15/08).
//! Không có `run()` riêng: Builder gộp nằm ở `lib.rs`, lệnh ở đây là `pub` để
//! `generate_handler![cut::…]` gọi được, và `Running::kill_all` + `on_startup` nối vào vòng đời
//! chung của app.
//!
//! Native side of the splitter: find FFmpeg, run it, and report progress.
//!
//! The frontend never constructs a command line — `src/cut/engine/ffmpegArgs.ts` does that, and this
//! module receives the finished argument vector. That is deliberate: the browser build, the desktop
//! build and the exported shell script must all cut identically, and they only can if there is one
//! place that decides the flags.
//!
//! What lives here is the part a browser genuinely cannot do: spawn a process against a real path,
//! stream its progress, and kill it on request.

use std::collections::{HashMap, HashSet};
use std::io::{BufRead, BufReader, Read};
use std::path::{Path, PathBuf};
use std::process::{Child, Stdio};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use serde::Serialize;
use tauri::{AppHandle, Emitter, State};
use tauri_plugin_dialog::DialogExt;

// ─────────────────────────────────────────────────────────────────────────────
// Finding FFmpeg
// ─────────────────────────────────────────────────────────────────────────────

/// Places FFmpeg actually lives on a machine that did not launch us from a login shell.
///
/// A GUI app on macOS inherits a minimal `PATH` — typically just `/usr/bin:/bin:/usr/sbin:/sbin` —
/// so a Homebrew FFmpeg at `/opt/homebrew/bin/ffmpeg` is invisible to a plain `Command::new`.
/// Every desktop app that shells out to a CLI hits this, and the symptom is "works in the terminal,
/// 'not found' in the app".
#[cfg(target_os = "macos")]
const EXTRA_DIRS: &[&str] = &[
    "/opt/homebrew/bin",
    "/usr/local/bin",
    "/opt/local/bin",
    "/usr/bin",
];

#[cfg(target_os = "windows")]
const EXTRA_DIRS: &[&str] = &[
    "C:\\ffmpeg\\bin",
    "C:\\Program Files\\ffmpeg\\bin",
    "C:\\ProgramData\\chocolatey\\bin",
];

#[cfg(not(any(target_os = "macos", target_os = "windows")))]
const EXTRA_DIRS: &[&str] = &["/usr/bin", "/usr/local/bin"];

fn binary_name(stem: &str) -> String {
    if cfg!(target_os = "windows") {
        format!("{stem}.exe")
    } else {
        stem.to_string()
    }
}

/// `Command::new`, minus the black console window Windows would otherwise flash up.
///
/// Every spawn in this file must go through here on Windows — the full incident write-up
/// (CREATE_NO_WINDOW vs DETACHED_PROCESS, why macOS never showed it) lives in `lenh.rs`, where
/// the three byte-identical copies this file, `download.rs` and `vongdoi.rs` used to carry were
/// merged on 27/08. The local name `command` is kept so call sites — and the diff against the
/// upstream `App Cut Video Engine` repo — stay unchanged.
///
/// HM-KT-01 mũi 3 · HM-AI-11: bốn chỗ spawn của file này đi qua `lenh_nhom` — `lenh()`
/// cộng nhóm tiến trình riêng, điều kiện để cửa dừng chung `giet` (bên dưới, sổ `Running`) với tới
/// cả nhóm và để sổ tiến trình trên đĩa (HM-KT-25) dừng theo nhóm. `command` chỉ còn cho mã thử.
use crate::lenh::{dung_nhom, lenh_nhom, KetThuc};
#[cfg(test)]
use crate::lenh::lenh as command;

/// The first `<dir>/<name>` in `dirs` that is a real file.
///
/// Split out of `find_binary` so the lookup can be pointed at a directory a test controls. The
/// alternative — setting `PATH` for the duration of a test — is not safe here: `cargo test` runs the
/// suite in one process with threads in parallel, so a stub `ffmpeg.exe` on a temporarily widened
/// `PATH` would be handed to whichever other test happened to call `find_binary("ffmpeg")` at that
/// moment.
fn first_binary_in<I: IntoIterator<Item = PathBuf>>(dirs: I, name: &str) -> Option<PathBuf> {
    dirs.into_iter()
        .map(|dir| dir.join(name))
        .find(|candidate| candidate.is_file())
}

/// Where Tauri puts `bundle.externalBin` sidecars: next to the app's own executable
/// (`Retouch Engine.app/Contents/MacOS/ffmpeg` on macOS, beside the `.exe` on Windows). Empty when
/// the process has no discoverable executable, which never happens for a launched app.
///
/// BẢN KÈM ĐI TRƯỚC PATH (v2.0, 15/08). Bản cài mang theo ffmpeg/ffprobe tĩnh (xem
/// `src-tauri/binaries/README.md`) để cài lên máy Mac khác không cần Homebrew; nó phải thắng bất kỳ
/// ffmpeg nào người dùng cài lẻ, vì đó là bản đã được kiểm cùng app — và là bản có mặt trên MỌI máy
/// cài từ .dmg. Khi dev (`tauri dev`, `cargo test`) thư mục `target/debug` không có sidecar nên tự
/// rơi về PATH như trước — hành vi của FastCut độc lập không đổi.
fn sidecar_dir() -> Option<PathBuf> {
    std::env::current_exe()
        .ok()
        .and_then(|exe| exe.parent().map(Path::to_path_buf))
}

/// Resolves `ffmpeg` / `ffprobe` to an absolute path: the bundled sidecar beside the executable
/// first, then `PATH`, then the known install locations above.
pub fn find_binary(stem: &str) -> Option<PathBuf> {
    let name = binary_name(stem);

    if let Some(found) = first_binary_in(sidecar_dir(), &name) {
        return Some(found);
    }

    if let Ok(path) = std::env::var("PATH") {
        if let Some(found) = first_binary_in(std::env::split_paths(&path), &name) {
            return Some(found);
        }
    }

    first_binary_in(EXTRA_DIRS.iter().map(PathBuf::from), &name)
}

#[derive(Serialize)]
pub struct FfmpegStatus {
    ok: bool,
    path: String,
    version: String,
}

fn ffmpeg_status_blocking() -> FfmpegStatus {
    let Some(path) = find_binary("ffmpeg") else {
        return FfmpegStatus {
            ok: false,
            path: String::new(),
            version: String::new(),
        };
    };

    // Through the timeout helper like everything else: this runs at startup, and a binary that hangs
    // on `-version` (a stale network mount on the PATH) would otherwise hold the whole header up.
    let version = run_capture("ffmpeg", vec!["-version".into()])
        .ok()
        .and_then(|text| text.lines().next().map(str::to_string))
        .unwrap_or_default();

    FfmpegStatus {
        ok: true,
        path: path.to_string_lossy().into_owned(),
        version,
    }
}

/// Async so the startup check cannot freeze the window before it has drawn. See `probe_source`.
#[tauri::command]
pub async fn ffmpeg_status() -> FfmpegStatus {
    tauri::async_runtime::spawn_blocking(ffmpeg_status_blocking)
        .await
        .unwrap_or(FfmpegStatus {
            ok: false,
            path: String::new(),
            version: String::new(),
        })
}

/// Encoders that hand the work to a media chip instead of the CPU.
///
/// Only these are ever offered. An unknown name from `-encoders` is not usable without knowing which
/// quality flag it takes, and `src/engine/ffmpegArgs.ts` carries that knowledge for exactly this
/// list — the two sides must not drift.
const KNOWN_HW_ENCODERS: &[&str] = &[
    "h264_videotoolbox",
    "hevc_videotoolbox",
    "h264_nvenc",
    "hevc_nvenc",
    "h264_qsv",
    "hevc_qsv",
    "h264_amf",
    "hevc_amf",
];

/// Hai encoder PHẦN MỀM cũng được hỏi cùng lượt (17/08): sidecar LGPL hồi ấy KHÔNG có
/// libx264/libx265 (bản GPL v3 đóng gói từ 31/08 thì CÓ), nhưng đường lùi của `native.ts` từng
/// mặc định «hết chip thì libx264» — trên một bản thiếu chúng đó là cú retry chắc chắn chết bằng
/// «Unknown encoder». Báo tên có/không để tầng JS thôi hứa một đường lùi không tồn tại.
const SOFTWARE_ENCODERS: &[&str] = &["libx264", "libx265"];

/// Pulls the encoder names out of `ffmpeg -encoders`.
///
/// Each row is `<flags> <name> <description>` under a `------` rule, so the name is the second
/// whitespace field. Compared by exact name: a substring search over the listing matches the
/// *description* of some other encoder that merely mentions this one.
fn hw_encoders_in(listing: &str) -> Vec<String> {
    KNOWN_HW_ENCODERS
        .iter()
        .chain(SOFTWARE_ENCODERS.iter())
        .filter(|wanted| {
            listing.lines().any(|line| {
                let mut fields = line.split_whitespace();
                matches!((fields.next(), fields.next()), (Some(_), Some(found)) if found == **wanted)
            })
        })
        .map(|name| name.to_string())
        .collect()
}

/// Which hardware encoders this machine's FFmpeg actually carries.
///
/// It informs a decision worth measuring: on the studio's own master a FRAME EXACT batch takes
/// 50m42s on `libx264 -preset medium` and 20m15s on `h264_videotoolbox` — 2.5x, for one flag. The
/// app cannot simply assume the chip is there; a machine without it must fall back to libx264 and
/// be slow rather than fail with "Unknown encoder" on every clip. So it is asked, once per session, and the answer is cached by
/// the caller.
///
/// Never errors: an FFmpeg that cannot be queried yields an empty list, which is the software path.
#[tauri::command]
pub async fn hw_encoders() -> Vec<String> {
    tauri::async_runtime::spawn_blocking(|| {
        run_capture("ffmpeg", vec!["-hide_banner".into(), "-encoders".into()])
            .map(|listing| hw_encoders_in(&listing))
            .unwrap_or_default()
    })
    .await
    .unwrap_or_default()
}

// ─────────────────────────────────────────────────────────────────────────────
// Kho LUT
// ─────────────────────────────────────────────────────────────────────────────

/// Ứng viên đầu tiên CÓ THẬT trên đĩa, hay `None`.
///
/// Tách khỏi `lut_root` chỉ để test được: `lut_root` cần một `AppHandle`, mà dựng một `AppHandle`
/// trong `cargo test` là dựng cả một app. Luật «chỉ nhận cái tồn tại» thì kiểm bằng hai thư mục
/// tạm là đủ, và đó mới là luật dễ gõ sai.
fn ung_vien_co_that<I: IntoIterator<Item = PathBuf>>(ds: I) -> Option<PathBuf> {
    ds.into_iter().find(|d| d.is_dir())
}

/// Kho LUT `.cube` nằm đâu — HỎI VỎ RUST, KHÔNG PHẢI HỎI ENGINE PYTHON (31/08).
///
/// VÌ SAO CÓ LỆNH NÀY. Gốc kho từng là một đường TUYỆT ĐỐI của máy dev nướng cứng trong
/// `src/lib/lutLibrary.ts`; chú thích của chính nó kể rằng lần repo dời chỗ trước đã làm CẢ TAB
/// LUT chết im lặng. Từ 19/08 engine Python khai `lutRoot` qua `/health`
/// (`engine/server/service.py` `_lut_root`) nên workspace Retouch hết bệnh — nhưng **Fast Cut
/// không dựng engine**. Mở thẳng Fast Cut thì không ai gọi `setLutRoot`, và trên máy khách
/// `lut3d=file=` trỏ vào hư không sẽ giết CẢ CLIP: ffmpeg đỏ nguyên dòng render, chứ không im
/// lặng như bên Retouch (ở đó `grading.py` `cube_for` nuốt `OSError` và trả `None`). Vỏ Rust thì
/// luôn có mặt, và nó biết mình đang chạy ở đâu mà không cần một dòng Python nào.
///
/// BA NHÁNH, ĐÚNG THỨ TỰ CỦA `engine_dir()` TRONG `lib.rs` — và thứ tự ấy có lý do:
///   1. `RETOUCH_LUT_DIR` — cửa đè tay, để trỏ một bản ĐÃ CÀI sang kho khác mà không cài lại.
///   2. `Contents/Resources/luts` của bản cài (`tauri.conf.json` chép `../../vendor/luts` →
///      `luts`; `check:bundle` đếm `.cube` ở đó cho khớp kho gốc). Bản cài PHẢI thắng checkout của người
///      phát triển — ngược lại là một app đã cài lặng lẽ đọc kho của một repo nào đó trên máy.
///   3. `<repo>/vendor/luts` khi chạy dev, suy từ `CARGO_MANIFEST_DIR`.
///
/// `CARGO_MANIFEST_DIR` LÀ MỘT ĐƯỜNG TUYỆT ĐỐI NƯỚNG LÚC BIÊN DỊCH — và ở đây nó KHÔNG phải cái
/// bẫy vừa gỡ, vì hai lẽ: nó do cargo tính từ chỗ crate THẬT SỰ nằm (dời repo ⇒ biên dịch lại ⇒
/// đường tự đúng, không ai gõ gì), và nhánh 3 chỉ trả lời khi thư mục CÓ THẬT — trên máy khách
/// nó không tồn tại nên nhánh này im, đúng như `engine_dir` đang làm với `engine/`.
///
/// `None` (không nhánh nào có thật) là câu trả lời hợp lệ: app giữ nguyên đường lùi của
/// `lutLibrary.ts` và panel hiện đường ấy ra — thà nói sai chỗ ra màn hình còn hơn im lặng.
#[tauri::command]
pub fn lut_root(app: AppHandle) -> Option<String> {
    use tauri::Manager;

    let mut ung_vien: Vec<PathBuf> = Vec::new();
    if let Ok(p) = std::env::var("RETOUCH_LUT_DIR") {
        if !p.is_empty() {
            ung_vien.push(PathBuf::from(p));
        }
    }
    if let Ok(res) = app.path().resource_dir() {
        ung_vien.push(res.join("luts"));
    }
    if let Some(repo) = Path::new(env!("CARGO_MANIFEST_DIR"))
        .parent() // app/
        .and_then(Path::parent) // gốc repo
    {
        ung_vien.push(repo.join("vendor").join("luts"));
    }

    ung_vien_co_that(ung_vien).map(|d| d.to_string_lossy().into_owned())
}

// ─────────────────────────────────────────────────────────────────────────────
// Pickers
// ─────────────────────────────────────────────────────────────────────────────

/// SourceRef dựng từ một ĐƯỜNG DẪN THẬT — cú thả nay đi qua sự kiện `tauri://drag-drop`.
///
/// Thay cho `dropped_paths` (19/08) vốn tự hỏi drag pasteboard SAU cú thả. Đường đó là NGÕ CỤT,
/// đo 20/08 bằng cặp writer/reader hai tiến trình: macOS trả `(null)` cho `public.file-url` và
/// `NSFilenamesPboardType` của DRAG pasteboard với mọi tiến trình không phải đích kéo đang hoạt
/// động — dù nguồn kéo còn sống, dù reader đã đóng gói .app và ký ad-hoc; cùng dữ liệu đó đặt
/// lên GENERAL pasteboard thì đọc ra hết, nên là cổng chặn riêng của drag pasteboard chứ không
/// phải lỗi cách ghi. (Bản cũ còn hỏng nặng hơn: truyền literal `"NSDragPboard"` tạo ra một
/// pasteboard MỚI luôn rỗng — hằng thật là `Apple CFPasteboard drag`.) Chỗ DUY NHẤT còn quyền
/// đọc file-flavor là callback `NSDraggingDestination`, và đó chính là chỗ wry đọc. Móc kéo-thả
/// nhiều file và hai lần nó hỏng: `docs/BAY-NATIVE.md` §L-7, §L-8.
///
/// Vì đường dẫn nay tới TỪ NGOÀI, hàm phải tự kiểm: chỉ nhận thứ đang thật sự là FILE. Thư mục
/// (kéo cả folder vào) và path đã biến mất giữa chừng đều trả None để người gọi nói một câu tử
/// tế thay vì để ffprobe nổ sâu bên trong.
#[tauri::command]
pub fn source_ref_for_path(path: String) -> Option<SourceRef> {
    let meta = std::fs::metadata(&path).ok()?;
    if !meta.is_file() {
        return None;
    }
    let name = Path::new(&path).file_name()?.to_string_lossy().into_owned();
    Some(SourceRef {
        name,
        size_bytes: meta.len(),
        path,
    })
}

#[derive(Serialize)]
pub struct SourceRef {
    path: String,
    name: String,
    #[serde(rename = "sizeBytes")]
    size_bytes: u64,
}

/// Hộp chọn nguồn — CHỌN ĐƯỢC NHIỀU. `blocking_pick_files` trả cả lô theo đúng thứ tự hộp
/// thoại trả; file lẻ nào không đổi ra path được thì BỎ QUA (filter_map) chứ không huỷ cả lô. Trần 6 nguồn KHÔNG chặn ở đây — luật
/// trần là của store, frontend (`useLoadSource.loadSource`) nhận 6 phần đầu và nói phần bỏ lại.
/// Chọn đúng 1 file thì kết quả là Vec 1 phần tử — người gọi đi qua cùng `routeLoad` như xưa.
#[tauri::command]
pub async fn pick_sources(app: AppHandle) -> Vec<SourceRef> {
    // The blocking picker must not run on the async runtime thread, so it is moved to the
    // dialog plugin's own blocking API inside a spawn_blocking.
    let files = tauri::async_runtime::spawn_blocking(move || {
        app.dialog()
            .file()
            .add_filter("Video", &["mp4", "mov", "mkv", "m4v", "mxf", "avi", "mts", "m2ts"])
            // ẢNH (HM-AI-05): ảnh chọn ở đây KHÔNG thành nguồn trực tiếp — `useLoadSource`
            // chuyển chúng sang hộp «Biến ảnh thành clip» qua vùng thả `cut-source`, cùng cửa với
            // cú kéo-thả ảnh. Cùng bộ đuôi với `DUOI_ANH` (core/clipAnh.ts) và `IMAGE_EXT` engine.
            .add_filter(
                "Photo",
                &["jpg", "jpeg", "png", "tif", "tiff", "webp", "bmp", "heic", "heif", "cr2", "cr3", "nef", "arw"],
            )
            .blocking_pick_files()
    })
    .await
    .ok()
    .flatten()
    .unwrap_or_default();

    files
        .into_iter()
        .filter_map(|file| {
            let path = file.into_path().ok()?;
            let size_bytes = std::fs::metadata(&path).map(|m| m.len()).unwrap_or(0);
            Some(SourceRef {
                name: path
                    .file_name()
                    .map(|n| n.to_string_lossy().into_owned())
                    .unwrap_or_default(),
                path: path.to_string_lossy().into_owned(),
                size_bytes,
            })
        })
        .collect()
}

/// Extensions offered for an add-in, by kind.
///
/// `None` for anything else, so a typo on the JS side opens no dialog at all rather than a picker
/// that quietly offers the whole disk.
fn media_filter(kind: &str) -> Option<(&'static str, &'static [&'static str])> {
    match kind {
        "image" => Some(("Image", &["png", "jpg", "jpeg", "webp", "gif"])),
        "audio" => Some(("Audio", &["mp3", "wav", "m4a", "aac", "flac", "ogg"])),
        // B-roll (FC-2 mũi B7, 11/09). Cùng bộ đuôi với bộ chọn NGUỒN — người dựng không phải
        // nhớ «đoạn này mở được ở cửa kia mà không mở được ở cửa này».
        "video" => Some(("Video", &["mp4", "mov", "m4v", "webm", "mkv", "avi"])),
        _ => None,
    }
}

/// Native picker for an overlay image or a music file.
///
/// This exists because the frontend used to open a throwaway `<input type="file">`, and inside a
/// webview that hands back a `Blob` and an object URL with **no filesystem path**. FFmpeg cannot
/// open a blob, so an overlay could be placed on the timeline and could never be burned into the
/// export. The path returned here is what makes the add-in real.
#[tauri::command]
pub async fn pick_media(app: AppHandle, kind: String) -> Option<SourceRef> {
    let (label, extensions) = media_filter(&kind)?;

    // Same reasoning as pick_sources: the blocking dialog must not sit on the async runtime thread.
    let file = tauri::async_runtime::spawn_blocking(move || {
        app.dialog()
            .file()
            .add_filter(label, extensions)
            .blocking_pick_file()
    })
    .await
    .ok()??;

    let path = file.into_path().ok()?;
    let size_bytes = std::fs::metadata(&path).map(|m| m.len()).unwrap_or(0);

    Some(SourceRef {
        name: path
            .file_name()
            .map(|n| n.to_string_lossy().into_owned())
            .unwrap_or_default(),
        path: path.to_string_lossy().into_owned(),
        size_bytes,
    })
}

#[tauri::command]
pub async fn pick_output_dir(app: AppHandle) -> Option<String> {
    let dir = tauri::async_runtime::spawn_blocking(move || app.dialog().file().blocking_pick_folder())
        .await
        .ok()??;

    dir.into_path()
        .ok()
        .map(|p| p.to_string_lossy().into_owned())
}

// ─────────────────────────────────────────────────────────────────────────────
// File dự án Fast Cut (`.fastcut.json`) — thêm 15/08 cho app gộp
// ─────────────────────────────────────────────────────────────────────────────
//
// Bản FastCut độc lập giữ cut list CHỈ trong bộ nhớ (HANDOVER RG-22 / SM-14): tắt app là mất 34
// dòng vừa soát tay. Retouch có file dự án (`lib/projectFile.ts`), nên Cut cũng phải có. Phía Rust
// chỉ cần hai việc webview không tự làm được: mở hộp CHỌN file (để có đường dẫn thật, không phải
// Blob) và ĐỌC file ấy thành chữ. Ghi file thì dùng lại `save_text_file` ở trên — cùng một hộp
// lưu, cùng một cách báo «đã huỷ» thay vì «lỗi».

/// Trần dung lượng cho một file chữ mà `read_text_file` chịu đọc, tính bằng byte.
///
/// Một file dự án thật (34 clip, vài overlay) nặng vài chục KB. 50 MB là trần rất rộng — nhưng phải
/// có trần: lệnh này nhận đường dẫn từ webview, và đọc nguyên một file 6,5 GB vào `String` vì một
/// đường dẫn sai là cách chắc nhất để app đứng hình mà không nói gì.
const MAX_TEXT_FILE_BYTES: u64 = 50 * 1024 * 1024;

/// Đọc một file chữ UTF-8 vào `String`, từ chối rõ ràng khi file không có, không phải file, quá
/// `cap` byte, hay không phải UTF-8. Tách khỏi lệnh Tauri để test được không cần AppHandle.
fn read_text_file_capped(path: &Path, cap: u64) -> Result<String, String> {
    let meta = std::fs::metadata(path)
        .map_err(|e| format!("Could not read {}: {e}", path.display()))?;
    if !meta.is_file() {
        return Err(format!("{} is not a file.", path.display()));
    }
    if meta.len() > cap {
        return Err(format!(
            "{} is {:.1} MB, larger than the {} MB this app will read as text.",
            path.display(),
            meta.len() as f64 / (1024.0 * 1024.0),
            cap / (1024 * 1024),
        ));
    }
    let bytes =
        std::fs::read(path).map_err(|e| format!("Could not read {}: {e}", path.display()))?;
    String::from_utf8(bytes).map_err(|_| format!("{} is not UTF-8 text.", path.display()))
}

/// Hộp chọn file dự án Fast Cut. Trả về `SourceRef` như `pick_sources` — cùng ba trường
/// (path · name · sizeBytes) để phía TS không cần thêm một kiểu nữa chỉ để mở một file.
///
/// Lọc theo đuôi `json` chứ không phải `fastcut.json`: hộp thoại hệ điều hành chỉ so ĐUÔI CUỐI, và
/// `x.fastcut.json` có đuôi cuối là `json`. Phía TS kiểm `format: 'fastcut-project'` bên trong
/// nội dung, nên một file JSON lạ được chọn nhầm chỉ ra một thông báo, không ra một dự án hỏng.
#[tauri::command]
pub async fn pick_project_file(app: AppHandle) -> Option<SourceRef> {
    // Cùng lý do với `pick_sources`: hộp thoại chặn không được ngồi trên luồng của async runtime.
    let file = tauri::async_runtime::spawn_blocking(move || {
        app.dialog()
            .file()
            .add_filter("Fast Cut project", &["json"])
            .blocking_pick_file()
    })
    .await
    .ok()??;

    let path = file.into_path().ok()?;
    let size_bytes = std::fs::metadata(&path).map(|m| m.len()).unwrap_or(0);

    Some(SourceRef {
        name: path
            .file_name()
            .map(|n| n.to_string_lossy().into_owned())
            .unwrap_or_default(),
        path: path.to_string_lossy().into_owned(),
        size_bytes,
    })
}

/// Đọc một file chữ (UTF-8) mà người dùng vừa chọn qua `pick_project_file`.
///
/// Đọc trong `spawn_blocking` như mọi I/O khác ở đây: một file trên ổ mạng chậm không được giữ
/// luồng runtime đang phục vụ tiến độ render. Lỗi là một câu đọc được — toast phía TS in nguyên.
#[tauri::command]
pub async fn read_text_file(path: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        read_text_file_capped(Path::new(&path), MAX_TEXT_FILE_BYTES)
    })
    .await
    .map_err(|e| format!("The file could not be read: {e}"))?
}

/// ĐỌC MỘT FILE PHIÊN, PHÂN BIỆT «CHƯA CÓ» VỚI «ĐỌC KHÔNG ĐƯỢC» (12/09).
///
/// ══════════════════════════════════════════════════════════════════════════════════════════
/// VÌ SAO PHẢI CÓ LỆNH THỨ HAI thay vì dùng `read_text_file`
/// ══════════════════════════════════════════════════════════════════════════════════════════
/// `read_text_file` gộp MỌI thất bại vào một `Err(String)`, nên phía TS bọc cả cụm trong một
/// `catch { return null }` — và `null` ở đó có nghĩa «chưa có phiên nào». Cái catch ấy nuốt luôn:
/// quyền đọc bị đổi (chép hồ sơ bằng Migration Assistant), file bị iCloud đẩy lên mây, I/O lỗi,
/// plugin bị thu quyền. Ba mạch khôi phục (Retouch · Thiết kế · Buổi chụp) đều hiểu `null` là
/// «chưa có gì» rồi đi tiếp IM LẶNG: Boss mở app thấy thư viện trống, kết luận mất sạch việc, và
/// bắt đầu làm lại — trong khi ba file JSON vẫn nằm nguyên trên đĩa. Nặng hơn: nhánh Thiết kế bật
/// `restoreConcluded` ngay khi không có chữ, tức từ giây đó «RAM trống = người dùng đã dọn» và
/// nhánh XOÁ bản lưu được mở.
///
/// Lệnh này trả ba trạng thái tách bạch thay vì hai:
///   `Ok(None)`        — file chưa từng có (hoặc đã bị clear thành rỗng). Êm, đúng như cũ.
///   `Ok(Some(text))`  — đọc được.
///   `Err(câu tiếng người)` — file CÓ ở đó mà đọc không nổi. Người gọi PHẢI nói ra và KHÔNG được
///                      coi đây là «chưa có gì».
///
/// Phân biệt bằng `ErrorKind::NotFound` của chính std, không bằng cách soi chữ trong câu lỗi —
/// câu lỗi là tiếng Anh của hệ điều hành và đổi theo phiên bản; `ErrorKind` thì không.
/// KHÔNG sửa `read_text_file`: nó có người dùng khác (CSV, .srt, nhật ký) và câu lỗi của nó đang
/// hiện ra cho người dùng ở những chỗ ấy.
/// Lõi ĐỒNG BỘ của `doc_file_phien`, tách ra để `cargo test` gọi thẳng được — lệnh `#[tauri::command]`
/// là async và chạy trong `spawn_blocking`, tức phải dựng cả runtime mới thử được một phép so.
fn doc_file_phien_dong_bo(p: &Path) -> Result<Option<String>, String> {
    match std::fs::metadata(p) {
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(None),
        Err(e) => return Err(format!("Could not read {}: {e}", p.display())),
        Ok(meta) if !meta.is_file() => return Err(format!("{} is not a file.", p.display())),
        Ok(_) => {}
    }
    read_text_file_capped(p, MAX_TEXT_FILE_BYTES).map(Some)
}

#[tauri::command]
pub async fn doc_file_phien(path: String) -> Result<Option<String>, String> {
    tauri::async_runtime::spawn_blocking(move || doc_file_phien_dong_bo(Path::new(&path)))
        .await
        .map_err(|e| format!("The file could not be read: {e}"))?
}

// ─────────────────────────────────────────────────────────────────────────────
// Probing
// ─────────────────────────────────────────────────────────────────────────────

/// How long a metadata read may take before the child is killed and the caller is told why.
///
/// ffprobe over the studio's own 6.5 GB master on a local SSD answers in 0.32 s, so this is not a
/// performance budget — it is the ceiling on the case the operator actually reported: a file on a
/// network share, on an external drive that has spun down, or still being copied, where ffprobe can
/// sit indefinitely. Without a ceiling the front end has nothing to fall back to and the LOAD button
/// stays dead for the rest of the session.
const PROBE_TIMEOUT: Duration = Duration::from_secs(20);

/// Asking FFmpeg about itself touches no media, so it gets a much shorter leash.
const SELF_QUERY_TIMEOUT: Duration = Duration::from_secs(10);

/// How often the wait loop checks whether the child has finished.
const POLL_INTERVAL: Duration = Duration::from_millis(25);

/// Reads a child pipe to the end, lossily. Consumes the handle so it can be moved onto its own
/// thread — see `run_capture_within` for why both pipes have to be drained concurrently.
fn drain<R: Read>(source: Option<R>) -> String {
    let mut buffer = Vec::new();
    if let Some(mut reader) = source {
        let _ = reader.read_to_end(&mut buffer);
    }
    String::from_utf8_lossy(&buffer).into_owned()
}

/// Runs a helper binary and returns its stdout, killing it if it outstays `timeout`.
///
/// `Command::output()` — what this replaced — waits forever. That is the whole of the reported
/// "I add a video and the app does nothing": ffprobe against a file on a network share or one that
/// is still copying simply does not return, and the front end had no way to stop waiting.
///
/// Both pipes are drained on their own threads rather than polled here. A child blocked writing into
/// a full 64 KB pipe never exits, so a parent that only polled `try_wait` would deadlock against it —
/// producing exactly the hang this function exists to end, with the timeout as its only escape.
fn run_capture_within(binary: &str, args: Vec<String>, timeout: Duration) -> Result<String, String> {
    let path = find_binary(binary).ok_or_else(|| {
        format!("{binary} not found. Install FFmpeg and make sure it is on your PATH.")
    })?;

    let mut child = lenh_nhom(path)
        .args(&args)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("Could not start {binary}: {e}"))?;

    let out_reader = std::thread::spawn({
        let stdout = child.stdout.take();
        move || drain(stdout)
    });
    let err_reader = std::thread::spawn({
        let stderr = child.stderr.take();
        move || drain(stderr)
    });

    let deadline = Instant::now() + timeout;
    let finished = loop {
        match child.try_wait() {
            Ok(Some(status)) => break Some(status),
            Ok(None) => {}
            Err(e) => {
                // Cửa dừng chung (HM-KT-01 mũi 3): bản cũ `kill()` KHÔNG `wait()` ⇒ một xác zombie giữ slot pid
                // tới lúc app thoát.
                giet(&mut child);
                return Err(format!("Could not wait for {binary}: {e}"));
            }
        }
        if Instant::now() >= deadline {
            // Killing closes the pipes, which is what lets the reader threads below finish.
            giet(&mut child);
            break None;
        }
        std::thread::sleep(POLL_INTERVAL);
    };

    let stdout = out_reader.join().unwrap_or_default();
    let stderr = err_reader.join().unwrap_or_default();

    let Some(status) = finished else {
        return Err(format!(
            "{binary} did not answer within {}s. The file may be on a network drive, still copying, \
             or unreadable.",
            timeout.as_secs()
        ));
    };

    if !status.success() {
        return Err(format!("{binary} failed: {}", stderr.trim()));
    }

    Ok(stdout)
}

/// The self-query flavour: `ffmpeg -version`, `ffmpeg -filters`. Never touches the operator's media.
fn run_capture(binary: &str, args: Vec<String>) -> Result<String, String> {
    run_capture_within(binary, args, SELF_QUERY_TIMEOUT)
}

/// `pub(crate)` từ 28/08 (mũi UPSCALE): `minimax/phongto.rs` cần ĐÚNG phép khám này để đọc khổ
/// và thời lượng video nguồn. Một `ffprobe` thứ hai với bộ cờ hơi khác là hai nguồn sự thật về
/// cùng một file — và cái sai sẽ là cái không ai chạy thường xuyên.
pub(crate) fn probe_source_blocking(path: String) -> Result<String, String> {
    run_capture_within("ffprobe", probe_argv(path), PROBE_TIMEOUT)
}

/// Argv của phép khám nguồn — JSON mà `parseProbeOutput` (TS) đọc. Tách thành hàm thuần để cargo
/// test ghim nó vào `scripts/cut/fixtures/argv_cases.json` › `probeArgs`: đây là argv DUY NHẤT app
/// chạy, TypeScript không dựng bản thứ hai.
fn probe_argv(path: String) -> Vec<String> {
    vec![
        "-v".into(), "error".into(),
        "-print_format".into(), "json".into(),
        "-show_format".into(),
        "-show_streams".into(),
        path,
    ]
}

/// **`async` on purpose, and it is not decoration.**
///
/// A `#[tauri::command]` declared without `async` is generated with a Blocking execution context and
/// runs on the webview's own thread, so a slow ffprobe froze the entire window: no repaint, no
/// clicks, nothing to tell the operator the app was alive. `pick_sources` already had this treatment;
/// the probe did not, which is why loading a video from a slow volume looked like a crash.
/// `spawn_blocking` keeps the wait off the async runtime's worker threads as well.
#[tauri::command]
pub async fn probe_source(path: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || probe_source_blocking(path))
        .await
        .map_err(|e| format!("The probe could not be started: {e}"))?
}

fn keyframes_near_blocking(path: String, start: f64, window: f64) -> Result<String, String> {
    run_capture_within("ffprobe", keyframes_argv(path, start, window), PROBE_TIMEOUT)
}

/// Argv dò keyframe quanh một điểm cắt; `parseKeyframeOutput` (TS) đọc đầu ra `csv=p=0`.
///
/// Gói trong một CỬA SỔ (`-read_intervals`): liệt kê keyframe cả file 6,5 GB là đọc hết file, còn
/// vài giây đầu gói quanh một điểm cắt trả lời dưới một giây. `-skip_frame nokey` để ffprobe không
/// giải mã khung thường. Cargo test ghim argv này vào fixture `probeArgs` như `probe_argv`.
fn keyframes_argv(path: String, start: f64, window: f64) -> Vec<String> {
    let from = start.max(0.0);
    vec![
        "-v".into(), "error".into(),
        "-read_intervals".into(), format!("{from:.3}%+{window:.3}"),
        "-select_streams".into(), "v:0".into(),
        "-skip_frame".into(), "nokey".into(),
        "-show_entries".into(), "frame=pts_time".into(),
        "-print_format".into(), "csv=p=0".into(),
        path,
    ]
}

/// Async for the same reason as `probe_source`: this one runs once per clip in a 31-clip batch.
#[tauri::command]
pub async fn keyframes_near(path: String, start: f64, window: f64) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || keyframes_near_blocking(path, start, window))
        .await
        .map_err(|e| format!("The keyframe probe could not be started: {e}"))?
}

// ─────────────────────────────────────────────────────────────────────────────
// Burned-in text: whether this machine can do it at all
// ─────────────────────────────────────────────────────────────────────────────

/// True when `ffmpeg -filters` lists a filter by exactly this name.
///
/// Only the name column is compared. A substring search over the whole listing would match the
/// description of some other filter that merely mentions this one.
///
/// `#[cfg(test)]`: the tests use it to assert that the FFmpeg on the build machine really does
/// carry `overlay` — the filter every caption and logo is composited with, and the one that is not
/// optional.
#[cfg(test)]
fn filter_list_has(listing: &str, name: &str) -> bool {
    listing.lines().any(|line| {
        // Each row is `<flags> <name> <in->out> <description>`.
        let mut fields = line.split_whitespace();
        matches!((fields.next(), fields.next()), (Some(_), Some(found)) if found == name)
    })
}

// Captions are PNGs the browser draws (`src/cut/services/textRender.ts`), staged by
// `stage_caption_png` below and composited with `overlay`. Do not reintroduce a drawtext path or a
// "does this FFmpeg have drawtext / which font" probe: nothing would consult it.

// ─────────────────────────────────────────────────────────────────────────────
// Staging caption PNGs
// ─────────────────────────────────────────────────────────────────────────────

/// The eight bytes every PNG begins with.
const PNG_MAGIC: &[u8] = &[0x89, b'P', b'N', b'G', 0x0d, 0x0a, 0x1a, 0x0a];

/// Sequence for staged filenames, so two captions rasterised in the same millisecond cannot collide.
static CAPTION_SEQ: AtomicU64 = AtomicU64::new(0);

/// True when these bytes are at least a PNG header followed by something.
///
/// Worth checking before the file is written rather than after FFmpeg chokes on it: a truncated or
/// empty overlay makes the render fail with a message about the filter graph, which points nowhere
/// near the caption that actually caused it.
fn is_png(bytes: &[u8]) -> bool {
    bytes.len() > PNG_MAGIC.len() && bytes.starts_with(PNG_MAGIC)
}

/// Where this process stages its caption PNGs.
///
/// Scoped to the process id on purpose. The directory is deleted wholesale when a batch ends, and a
/// shared one would let a second copy of the app delete the overlays a running render is still
/// reading — which would fail clips halfway through a batch for no visible reason.
pub fn staging_dir() -> PathBuf {
    std::env::temp_dir().join(format!("scene-splitter-captions-{}", std::process::id()))
}

/// Deletes the PNGs in a staging directory and reports how many went. Never an error: cleanup that
/// fails must not turn a finished batch into a failed one.
pub fn clear_staging(dir: &Path) -> usize {
    let Ok(entries) = std::fs::read_dir(dir) else {
        // Nothing was ever staged. That is a zero, not a failure.
        return 0;
    };

    let mut removed = 0;
    for entry in entries.flatten() {
        let path = entry.path();
        let is_png_file = path
            .extension()
            .and_then(|ext| ext.to_str())
            .is_some_and(|ext| ext.eq_ignore_ascii_case("png"));

        if is_png_file && std::fs::remove_file(&path).is_ok() {
            removed += 1;
        }
    }

    // Only succeeds once the directory is empty, which is the intended guard: anything we did not
    // put there is left alone along with the directory holding it.
    let _ = std::fs::remove_dir(dir);
    removed
}

/// Writes one rasterised caption into `dir` and returns its path.
///
/// Split from the command so the directory is a parameter: the tests then stage into their own
/// folder instead of the one a concurrently running test is clearing.
fn stage_png_in(dir: &Path, bytes: &[u8]) -> Result<String, String> {
    if !is_png(bytes) {
        return Err("Caption image is not a PNG, so it was not written.".to_string());
    }

    std::fs::create_dir_all(dir).map_err(|e| format!("Could not create the caption folder: {e}"))?;

    let path = dir.join(format!(
        "caption-{:06}.png",
        CAPTION_SEQ.fetch_add(1, Ordering::Relaxed)
    ));
    std::fs::write(&path, bytes).map_err(|e| format!("Could not write the caption image: {e}"))?;

    Ok(path.to_string_lossy().into_owned())
}

/// Writes one rasterised caption to a temp file and returns its path.
///
/// This exists because FFmpeg opens paths. The browser can draw the caption — correct diacritics,
/// correct font, no filtergraph escaping — but everything it can hand back is a `blob:` or `data:`
/// URL, and neither is something a process can `open(2)`. The same wall `pick_media` was built for.
#[tauri::command]
pub fn stage_caption_png(bytes: Vec<u8>) -> Result<String, String> {
    stage_png_in(&staging_dir(), &bytes)
}

/// Deletes the captions staged for this session, once a batch has finished. Returns the count.
#[tauri::command]
pub fn clear_staged_captions() -> usize {
    clear_staging(&staging_dir())
}

// ─────────────────────────────────────────────────────────────────────────────
// MERGE: sân tạm cho các MẢNH của một file gộp (19/08)
//
// Một nhóm merge được render làm hai thì: cắt từng mảnh ra thư mục tạm này (mỗi mảnh một lệnh
// `run_cut` bình thường, add-ins chạy nguyên), rồi nối bằng concat demuxer — cũng qua `run_cut`
// nên progress/cancel/sổ Running dùng chung một hợp đồng, không sinh đường ống mới. Ba command
// dưới đây chỉ lo phần "sân bãi": phát thư mục, ghi file danh sách, dọn sau batch.
// ─────────────────────────────────────────────────────────────────────────────

static MERGE_SEQ: AtomicU64 = AtomicU64::new(0);

/// Thư mục mảnh của TIẾN TRÌNH này — cùng phép pid-namespace với `staging_dir` để hai bản app
/// chạy song song không dọn nhầm sân của nhau.
pub fn merge_staging_dir() -> PathBuf {
    std::env::temp_dir().join(format!("scene-splitter-merge-{}", std::process::id()))
}

/// Tạo (nếu chưa có) và trả về đường dẫn sân tạm. JS trỏ outputPath của từng mảnh vào đây.
#[tauri::command]
pub fn stage_merge_dir() -> Result<String, String> {
    let dir = merge_staging_dir();
    std::fs::create_dir_all(&dir)
        .map_err(|e| format!("Could not create the merge staging folder: {e}"))?;
    Ok(dir.to_string_lossy().into_owned())
}

/// Ghi file danh sách cho concat demuxer (`-f concat -safe 0 -i <file này>`) và trả về đường dẫn.
///
/// `paths` là các mảnh ĐÃ cắt xong, đúng thứ tự ghép. Mỗi đường dẫn bị ép phải nằm TRONG sân tạm
/// của chính app — command này nhận dữ liệu từ front end, và một danh sách concat trỏ đi nơi khác
/// là một cách đọc file tuỳ ý đội lốt render. Dấu `'` trong đường dẫn được escape theo đúng luật
/// của demuxer (`'\''`), dù sân tạm hiện tại không thể chứa nó — đường dẫn là temp_dir + tên máy
/// sinh — vì luật escape đúng rẻ hơn một giả định về temp_dir của mọi hệ điều hành tương lai.
#[tauri::command]
pub fn stage_concat_list(paths: Vec<String>) -> Result<String, String> {
    if paths.is_empty() {
        return Err("A merge needs at least one piece; the list was empty.".to_string());
    }
    let dir = merge_staging_dir();
    for raw in &paths {
        let path = Path::new(raw);
        // «..» bị bác THẲNG, trước cả phép so tiền tố: `Path::starts_with` so từng thành phần mà
        // KHÔNG chuẩn hoá, nên "<sân>/../../Users/x/secret.mov" vẫn qua được nó — đo thật lúc
        // audit 20/08 (rustc, macOS: starts_with trả true cho đúng chuỗi đó). Không canonicalize
        // ở đây: bác mọi ParentDir rẻ hơn, không phụ thuộc file đã tồn tại hay chưa, và một đường
        // dẫn app tự dựng (temp_dir + tên máy sinh) không bao giờ chứa «..» hợp lệ.
        if path.components().any(|c| c == std::path::Component::ParentDir) {
            return Err(format!(
                "\"{raw}\" steps through a parent directory (\"..\"), so it was not listed."
            ));
        }
        if !path.starts_with(&dir) {
            return Err(format!(
                "\"{raw}\" is outside the merge staging folder, so it was not listed."
            ));
        }
    }
    std::fs::create_dir_all(&dir)
        .map_err(|e| format!("Could not create the merge staging folder: {e}"))?;
    let mut body = String::new();
    for raw in &paths {
        let escaped = raw.replace('\'', "'\\''");
        body.push_str(&format!("file '{escaped}'\n"));
    }
    let list_path = dir.join(format!(
        "concat-{:06}.txt",
        MERGE_SEQ.fetch_add(1, Ordering::Relaxed)
    ));
    std::fs::write(&list_path, body)
        .map_err(|e| format!("Could not write the concat list: {e}"))?;
    Ok(list_path.to_string_lossy().into_owned())
}

static LUT_SEQ: AtomicU64 = AtomicU64::new(0);

/// Ký tự mà một đường đi vào `-filter_complex` được phép mang. Bản Rust của `DUONG_CUBE_AN_TOAN`
/// (`src/cut/engine/ffmpegArgs.ts`) — hai bản phải nói cùng một câu, và bên TS là cái lưới cuối.
fn duong_an_toan_cho_filtergraph(s: &str) -> bool {
    !s.is_empty()
        && s.chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '/' | '_' | '.' | '-'))
}

/// DỌN SÂN CHO MỘT FILE `.cube` — chép nó sang sân tạm dưới một cái tên FFmpeg nuốt được.
///
/// ══════════════════════════════════════════════════════════════════════════════════════════
/// VÌ SAO PHẢI CHÉP, KHI FILE ĐÃ NẰM SẴN TRÊN ĐĨA
/// ══════════════════════════════════════════════════════════════════════════════════════════
/// Vì tên nó không đi được vào một filtergraph. Kho có `vendor/luts/seoul/After Hours 01.cube` —
/// DẤU CÁCH trong tên, và mười lăm file nhóm `seoul`/`melanin` đều thế. FFmpeg unescape giá trị
/// tuỳ chọn HAI LẦN, nên escape sai số lần không làm mất cái LUT: nó làm **ffmpeg bỏ CẢ CLIP**,
/// đỏ nguyên dòng render. Đó là bẫy mà `services/textRender.ts` kể là một trong ba lý do bỏ hẳn
/// `drawtext`; cách chữa đã chốt: dọn sân, đừng escape. Tên ra là
/// `lut_<số>.cube` — chỉ chữ thường, số và gạch dưới, không còn gì để escape.
///
/// CHÉP CHỨ KHÔNG LIÊN KẾT CỨNG: sân tạm nằm trên volume của `TMPDIR`, còn kho nằm trong
/// `Contents/Resources` của bản `.app` — hai volume khác nhau ở ca thường (app trong /Applications,
/// tạm trong /var/folders), và `hard_link` xuyên volume là `EXDEV`. Một nhánh dự phòng chỉ chạy
/// trên máy dev là một nhánh không ai thử. File `.cube` lớn nhất của kho là 885 KB.
///
/// KHÔNG SÂN TẠM MỚI: dùng lại `merge_staging_dir()`, thứ đã có người dọn sau mỗi lô
/// (`clear_staged_merges`) và một lần nữa lúc app thoát. Đây đúng là lời khuyên mà
/// `NativeEngine.ngheThuTieng` viết ra khi nó từ chối đẻ lệnh Rust thứ hai cho mẩu nghe thử.
///
/// ══════════════════════════════════════════════════════════════════════════════════════════
/// `id` TỚI TỪ FRONT END, NÊN NÓ BỊ KIỂM NHƯ MỌI THỨ TỚI TỪ ĐÓ
/// ══════════════════════════════════════════════════════════════════════════════════════════
/// «..» bị bác THẲNG, trước cả phép nối — cùng một câu, cùng một lý do đã đo ở
/// `stage_concat_list`: `Path::starts_with` so từng thành phần mà KHÔNG chuẩn hoá, nên một phép
/// so tiền tố sau khi nối vẫn để lọt `../../secret`. Một lệnh chép «bất kỳ file nào tôi bảo» là
/// một cách đọc file tuỳ ý đội lốt dọn sân, và đuôi `.cube` không cản được gì (`.cube` chỉ là
/// một cái tên; nội dung thì lệnh này không đọc).
///
/// Mọi ngã hỏng trả `Err` với MỘT CÂU ĐỌC ĐƯỢC có tên file trong đó: người gọi
/// (`stagePlanLuts`) biến nó thành một dòng trên hàng của clip, và clip ấy quay về `-c copy`
/// thay vì ngồi nén lại vài phút để sinh ra đúng những byte mà đường copy cho không.
/// `id` này có phải một id NẰM TRONG kho không — hay là một đường đi ra ngoài nó.
///
/// Tách khỏi `stage_lut_cube` để `cargo test` chạm được: lệnh kia cần một `AppHandle`, mà dựng
/// một `AppHandle` trong test là dựng cả một app. Đây mới là luật dễ gõ sai, và là luật mà một
/// lần gõ sai biến lệnh dọn sân thành một cách đọc file tuỳ ý.
fn id_lut_hop_le(id: &str) -> bool {
    if id.is_empty() {
        return false;
    }
    let p = Path::new(id);
    !p.is_absolute()
        && p.components()
            .all(|c| matches!(c, std::path::Component::Normal(_)))
}

#[tauri::command]
pub fn stage_lut_cube(app: AppHandle, id: String) -> Result<String, String> {
    if !id_lut_hop_le(&id) {
        return Err(format!(
            "\"{id}\" is not a plain id inside the LUT library, so it was not staged."
        ));
    }

    /*
     * GỌI THẲNG `lut_root` — KHÔNG chép lại ba nhánh của nó, và cũng KHÔNG tách nó ra một hàm
     * trợ giúp. Chép là hai gốc để lệch nhau, và lệch ở đây nghĩa là bảng màu hiện các ô của
     * kho A trong khi lượt render đọc file của kho B. Còn tách thì đã thử một lần trong chính
     * mũi này và phải hoàn lại: gate `check:lut:kho` (mũi LUT-CỨNG) đọc THÂN của
     * `pub fn lut_root` để khẳng định ba nhánh và THỨ TỰ của chúng, nên rút ruột hàm ấy làm 5
     * phép của một mũi khác đỏ mà không một dòng hành vi nào đổi. Một `#[tauri::command]` vẫn là
     * một hàm Rust bình thường; gọi nó từ Rust không tốn gì.
     */
    let goc = PathBuf::from(
        lut_root(app)
            .ok_or_else(|| "The LUT library folder could not be found on this machine.".to_string())?,
    );
    let nguon = goc.join(format!("{id}.cube"));
    if !nguon.is_file() {
        return Err(format!(
            "The LUT file for \"{id}\" is missing from the library ({}).",
            nguon.display()
        ));
    }

    let dir = merge_staging_dir();
    std::fs::create_dir_all(&dir)
        .map_err(|e| format!("Could not create the staging folder for LUTs: {e}"))?;
    let dich = dir.join(format!(
        "lut_{:06}.cube",
        LUT_SEQ.fetch_add(1, Ordering::Relaxed)
    ));

    // Đường RA cũng phải an toàn, không chỉ cái tên mình vừa đặt: `TMPDIR` là của HỆ, không của
    // app, và một thư mục tạm có dấu cách (hay một ký tự lạ) làm hỏng đúng cái mà lượt dọn sân
    // này sinh ra để chữa. Nói ra bằng một câu lỗi có đường dẫn trong đó, đừng trả về một đường
    // mà tầng dựng argv sẽ lặng lẽ từ chối.
    let ra = dich.to_string_lossy().into_owned();
    if !duong_an_toan_cho_filtergraph(&ra) {
        return Err(format!(
            "The temporary folder ({ra}) has characters FFmpeg's filtergraph cannot take, so \
             \"{id}\" was not staged. Set TMPDIR to a plain path."
        ));
    }

    std::fs::copy(&nguon, &dich).map_err(|e| format!("Could not stage the LUT \"{id}\": {e}"))?;
    Ok(ra)
}

/// Dọn cả sân tạm sau batch. Trả về số file đã nằm đó; không bao giờ lỗi — dọn dẹp hỏng không
/// được phép biến một batch đã xong thành batch fail (cùng luật với `clear_staging`).
#[tauri::command]
pub fn clear_staged_merges() -> usize {
    let dir = merge_staging_dir();
    let count = std::fs::read_dir(&dir)
        .map(|entries| entries.flatten().count())
        .unwrap_or(0);
    let _ = std::fs::remove_dir_all(&dir);
    count
}

// ─────────────────────────────────────────────────────────────────────────────
// SÂN TIẾNG TÁCH RA — bản trích nhẹ mà khung XEM THỬ phát (mũi TÁCH-THẬT, 05/09)
//
// ═══ VÌ SAO KHÔNG DÙNG `merge_staging_dir` DÙ NÓ ĐANG CHỨA `.ass` VÀ WAV CỦA WHISPER ═══════════
// Vì `clear_staged_merges` ngay trên kia là `remove_dir_all`, và nó được gọi SAU MỖI LÔ RENDER
// (`native.ts`, cuối `runBatch`). Mọi thứ trong sân merge là VẬT TƯ MỘT LƯỢT: mảnh của file gộp,
// file danh sách concat, `.ass` sinh ngay trước lượt nung, WAV 16 kHz whisper nghe xong là bỏ.
// Bản trích tiếng thì NGƯỢC LẠI — nó phải sống suốt phiên dựng, vì nó chính là thứ thẻ `<audio>`
// của dải tiếng đang phát. Để nó trong sân merge nghĩa là: Đại ca bấm RENDER, lô chạy xong, sân
// bị quét, và MỌI dải tiếng trên timeline câm ngay sau đó — đúng lớp lỗi mũi này sinh ra để chữa.
//
// Nên đây là sân THỨ BA, nhưng KHÔNG phải một cơ chế thứ ba: cùng đúng luật với hai sân đã có —
// `temp_dir` + tên có `pid` (hai bản app song song không dọn nhầm sân của nhau), tiền tố
// `scene-splitter-` nên `dondep.rs` đã quét được nó mà không phải sửa một dòng nào (xem danh sách
// mẫu tên ở đầu file đó), và `on_startup` dọn xác của lần chạy trước.
// ─────────────────────────────────────────────────────────────────────────────

/// Thư mục bản trích tiếng CỦA TIẾN TRÌNH NÀY.
pub fn tieng_staging_dir() -> PathBuf {
    std::env::temp_dir().join(format!("scene-splitter-tieng-{}", std::process::id()))
}

/// Tạo (nếu chưa có) và trả về sân tiếng. JS trỏ `outputPath` của lượt trích vào đây.
#[tauri::command]
pub fn stage_tieng_dir() -> Result<String, String> {
    let dir = tieng_staging_dir();
    std::fs::create_dir_all(&dir)
        .map_err(|e| format!("Could not create the detached-audio folder: {e}"))?;
    Ok(dir.to_string_lossy().into_owned())
}

/// Xoá ĐÚNG MỘT bản trích — khi dải tiếng bị xoá khỏi timeline.
///
/// Cùng hai lá chắn với `stage_concat_list`, và vì cùng một lẽ: đường dẫn tới từ front end, nên
/// một lệnh xoá nhận đường tuỳ ý là `rm` đội lốt dọn dẹp. «..» bị bác THẲNG trước phép so tiền tố
/// (`Path::starts_with` so từng thành phần mà KHÔNG chuẩn hoá), rồi mới hỏi «có nằm trong sân
/// không». Trả `false` khi không xoá gì — không bao giờ `Err`: dọn hỏng không được phép biến một
/// cú xoá dải đã xong thành một hộp thoại lỗi.
#[tauri::command]
pub fn discard_staged_tieng(path: String) -> bool {
    let p = Path::new(&path);
    if p.components().any(|c| c == std::path::Component::ParentDir) {
        return false;
    }
    if !p.starts_with(tieng_staging_dir()) {
        return false;
    }
    std::fs::remove_file(p).is_ok()
}

/// Dọn cả sân tiếng — đóng dự án, `clearAll`, và lượt thoát app. Trả về số file đã nằm đó.
#[tauri::command]
pub fn clear_staged_tieng() -> usize {
    let dir = tieng_staging_dir();
    let count = std::fs::read_dir(&dir)
        .map(|entries| entries.flatten().count())
        .unwrap_or(0);
    let _ = std::fs::remove_dir_all(&dir);
    count
}

// ─────────────────────────────────────────────────────────────────────────────
// Writing generated text files: the cut script, manifest.json, the crash rescue
// ─────────────────────────────────────────────────────────────────────────────

/// True only for a bare file name — no directory part, no traversal, no NUL.
///
/// The name arrives from the front end, which builds it from `MANIFEST_FILE_NAME`, the script
/// flavour or a timestamp. None of those can legitimately contain a separator, so anything that does
/// is refused rather than resolved: a command that writes wherever it is told is a command one bad
/// string away from overwriting something that matters.
fn is_plain_file_name(name: &str) -> bool {
    !name.is_empty()
        && !name.contains('/')
        && !name.contains('\\')
        && !name.contains('\0')
        && name != "."
        && name != ".."
}

/// GHI ATOMIC vào một thư mục cho trước — thân thật của nhánh `directory` trong `save_text_file`,
/// tách thành hàm tự do để unit test không cần AppHandle (mũi RB §6D, 28/08).
///
/// VÌ SAO ATOMIC (19/08, giữ nguyên): nhánh directory chở FILE PHIÊN LÀM VIỆC (sessionPersist
/// ghi mỗi ~1 s) — app bị giết đúng giữa một `std::fs::write` là file phiên thành JSON cụt, mở
/// lại mất trọn phiên. tmp CÙNG thư mục rồi rename đè: rename cùng ổ là atomic, file đích hoặc
/// nguyên bản cũ hoặc trọn bản mới, không bao giờ nửa vời.
///
/// BỀN CẢ KHI MÁY CHẾT, KHÔNG CHỈ KHI APP CHẾT (12/09): tmp+rename một mình chỉ đỡ được ca APP
/// chết — `rename` atomic về THỨ TỰ TÊN, không về DỮ LIỆU đã ra khỏi cache trang. Mất điện/kernel
/// panic vẫn có thể để lại file phiên CÓ TÊN mà ruột cụt. Nên thêm hai bước ép đĩa:
///   · `sync_all()` trên tmp TRƯỚC rename — chặn ca «có tên, rỗng ruột» (gánh chính);
///   · `sync_all()` trên THƯ MỤC sau rename — chốt cái tên mới, nuốt lỗi (thiếu nó thì xấu nhất
///     là thấy bản CŨ, vẫn là trạng thái hợp lệ).
/// GIÁ, đo bằng script trên chính máy này (rustc -O, ghi vào CÙNG thư mục phiên thật trên ổ APFS,
/// trung vị 40 lượt sau 3 lượt nguội, hai nhánh chạy xen kẽ nhau):
///     payload      write+rename    +sync_all      +sync_all & fsync thư mục
///      97 KB          0,32 ms        4,25 ms          7,58 ms  (max 11,72)
///     686 KB          0,47 ms           —             7,57 ms  (max  9,55)
///   1 600 KB          0,43 ms        5,22 ms          8,27 ms  (max 21,60)
/// 1,6 MB là phiên Retouch 300 ảnh — mức nặng nhất đã biết. ~8 ms mỗi nhịp tự-lưu 1 s, chạy trong
/// lệnh async (KHÔNG phải luồng webview), tức dưới 1% thời gian và không chạm đường vẽ. Vì thế
/// GIỮ NGUYÊN nhịp tự-lưu (1 000 ms ở Fast Cut, 800 ms ở Retouch): nới nhịp để né 8 ms là mua độ
/// bền bằng chính độ bền — đổi lấy đúng ngần ấy giây việc-dở của Boss.
///
/// HAI CHỐT DỌN THÊM 28/08 (§6D-6 «file tạm dọn sạch»):
///   · lượt ghi tmp hỏng giữa chừng (đĩa đầy) từng ĐỂ LẠI mảnh `.tmp-<pid>` — giờ xoá ngay
///     trong nhánh lỗi, như nhánh rename đã làm; nhánh lỗi ấy nay ôm cả `create/write_all/sync_all`;
///   · app CHẾT giữa write thì không ai còn đứng đó mà dọn, và pid lần chạy sau khác pid lần
///     trước nên mảnh cũ thành mồ côi VĨNH VIỄN bên cạnh file phiên — mỗi cú crash một mảnh.
///     Nên sau khi rename thành công, quét đúng họ `{file_name}.tmp-*` còn sót và xoá. An toàn
///     vì: tên tmp luôn mang pid, hai tiến trình app không bao giờ trùng pid đang sống, và mảnh
///     của CHÍNH lần ghi này đã rename đi rồi — thứ còn lại chắc chắn là xác của một lần chết.
///
/// MỘT BẢN DỰ PHÒNG `.prev` (HM-KT-04) — chỉ khi người gọi xin (`giu_ban_truoc`; file phiên
/// xin, file xuất cạnh clip thì không). Ngay trước bước rename, bản ĐANG nằm trên đĩa được giữ lại
/// thành `{file_name}.prev`; nếu bản chính về sau đọc ra hỏng (sửa tay, một bản app lỗi ghi rác),
/// người đọc phía TS còn MỘT thế hệ để ngã sang — không có `.prev` thì không còn gì.
/// VÌ SAO LIÊN KẾT CỨNG CHỨ KHÔNG RENAME bản cũ sang `.prev` như đề xuất gốc: rename để lại một khe
/// trong đó tên chính KHÔNG tồn tại (giữa hai rename) — app chết đúng khe ấy thì lần mở sau đọc
/// «chưa có phiên» và đi tiếp im lặng. `hard_link` thì tên chính luôn còn: `.prev` là tên thứ hai
/// của CÙNG inode cũ, rồi `rename(tmp → chính)` thay tên chính sang inode mới — inode cũ sống tiếp
/// dưới tên `.prev`. O(1), không chép byte; ổ không cho liên kết cứng thì rơi về `copy`.
/// Bản chính RỖNG (vừa «Xoá phiên», xem `clearSessionFile`) KHÔNG được đè lên `.prev`: đó là lúc
/// bản dự phòng đáng giá nhất. Mọi lỗi ở bước này nuốt im — dự phòng là việc phụ, không được biến
/// một lượt ghi đã thành công thành «failed».
/// GIÁ đo 24/09 (rustc -O, ổ APFS, cùng chuỗi ghi + sync_all + rename + fsync thư mục như dưới,
/// trung vị 40 lượt xen kẽ có/không): 97 KB 8,06 → 8,01 ms · 1,6 MB 9,06 → 9,09 ms — liên kết cứng
/// nằm trong nhiễu. Dung lượng: thêm đúng MỘT bản cũ mỗi file phiên.
fn ghi_atomic_vao_thu_muc(
    dir: &Path,
    file_name: &str,
    contents: &[u8],
    giu_ban_truoc: bool,
) -> Result<String, String> {
    use std::io::Write as _;
    std::fs::create_dir_all(dir).map_err(|e| format!("Could not create {}: {e}", dir.display()))?;
    let path = dir.join(file_name);
    let tmp = dir.join(format!("{file_name}.tmp-{}", std::process::id()));
    // GHI TMP RỒI ÉP XUỐNG ĐĨA TRƯỚC KHI ĐỔI TÊN (12/09). `std::fs::write` cũ chỉ đẩy byte vào
    // cache trang: `rename` atomic về THỨ TỰ TÊN, không về DỮ LIỆU. Mất điện/panic đúng kẽ ấy để
    // lại một file phiên CÓ TÊN mà RUỘT CỤT — `parseProjectDocument` ném, app mở ra trắng trơn,
    // và bản cũ đã bị rename phủ mất. `sync_all` (trên macOS là F_FULLFSYNC) đóng đúng kẽ đó.
    (|| -> std::io::Result<()> {
        let mut f = std::fs::File::create(&tmp)?;
        f.write_all(contents)?;
        f.sync_all()
    })()
    .map_err(|e| {
        // Mảnh ghi dở không được nằm lại: lần ghi sau cùng pid sẽ ghi đè nó, nhưng nếu người
        // dùng đổi thư mục/thoát app thì nó thành rác vĩnh viễn cạnh dữ liệu thật.
        let _ = std::fs::remove_file(&tmp);
        format!("Could not write {}: {e}", tmp.display())
    })?;
    if giu_ban_truoc {
        let prev = dir.join(format!("{file_name}.prev"));
        let cu_co_noi_dung = std::fs::metadata(&path).map(|m| m.is_file() && m.len() > 0).unwrap_or(false);
        if cu_co_noi_dung {
            let _ = std::fs::remove_file(&prev);
            if std::fs::hard_link(&path, &prev).is_err() {
                let _ = std::fs::copy(&path, &prev);
            }
        }
    }
    std::fs::rename(&tmp, &path).map_err(|e| {
        let _ = std::fs::remove_file(&tmp);
        format!("Could not finish writing {}: {e}", path.display())
    })?;
    // Đổi tên cũng nằm trong cache metadata. fsync THƯ MỤC chốt luôn cái tên mới. Nuốt lỗi: có
    // nền tảng/ổ không cho mở thư mục để sync, mà thiếu bước này thì hậu quả xấu nhất là sau mất
    // điện ta thấy BẢN CŨ — một trạng thái hợp lệ — chứ không phải file cụt. Không được vì nó mà
    // biến một lượt ghi đã thành công thành «failed».
    let _ = std::fs::File::open(dir).and_then(|d| d.sync_all());
    // Quét xác tmp của những lần chạy TRƯỚC (pid khác). Lỗi quét nuốt im: dọn rác là việc phụ,
    // không được biến một lượt ghi đã thành công thành «failed».
    let dau = format!("{file_name}.tmp-");
    if let Ok(items) = std::fs::read_dir(dir) {
        for it in items.flatten() {
            let ten = it.file_name().to_string_lossy().into_owned();
            if ten.starts_with(&dau) && ten != tmp.file_name().unwrap_or_default().to_string_lossy() {
                let _ = std::fs::remove_file(it.path());
            }
        }
    }
    Ok(path.to_string_lossy().into_owned())
}

/// Writes a generated text file to disk, and returns where it went.
///
/// **This command exists because `<a download>` does not work here.** The front end's only way to
/// hand the operator a generated file was an object URL on an anchor, and Tauri only installs a
/// download handler when the app registers one — this app does not, so wry answers the navigation
/// with `WKNavigationActionPolicy::Cancel`. No file, no error, no JS exception: EXPORT_SCRIPT,
/// SAVE MANIFEST.JSON and the crash-boundary SAVE_CUT_LIST all reported success and wrote nothing.
///
/// Two modes, because the two callers want different things. With a `directory` — the batch's own
/// output folder — the file lands beside the clips with no dialog, which is what makes the documented
/// "manifest.json next to the clips" true. Without one, the operator is asked where to put it, and a
/// dismissed dialog returns `None` rather than an error, so cancelling says "cancelled" instead of
/// "failed".
#[tauri::command]
pub async fn save_text_file(
    app: AppHandle,
    file_name: String,
    contents: String,
    directory: Option<String>,
    // Chỉ có nghĩa ở nhánh `directory`: giữ bản đang có thành `{file_name}.prev` trước khi thay
    // (HM-KT-04). Vắng = `false` — mọi người gọi cũ ghi y như trước.
    giu_ban_truoc: Option<bool>,
) -> Result<Option<String>, String> {
    if !is_plain_file_name(&file_name) {
        return Err(format!("\"{file_name}\" is not a file name this app will write."));
    }

    let target_dir = directory
        .as_deref()
        .map(str::trim)
        .filter(|dir| !dir.is_empty())
        .map(PathBuf::from);

    if let Some(dir) = target_dir {
        // spawn_blocking như `read_text_file`: một CSV lớn ghi vào đĩa chậm (thẻ SD, mạng) trên
        // luồng runtime là mọi lệnh async khác xếp hàng sau nó (17/08).
        let contents = contents.clone();
        return tauri::async_runtime::spawn_blocking(move || {
            ghi_atomic_vao_thu_muc(&dir, &file_name, contents.as_bytes(), giu_ban_truoc == Some(true))
                .map(Some)
        })
        .await
        .map_err(|e| format!("The write could not run: {e}"))?;
    }

    // Same reasoning as every other picker here: the blocking dialog must not sit on a runtime thread.
    let suggested = file_name.clone();
    let chosen = tauri::async_runtime::spawn_blocking(move || {
        app.dialog()
            .file()
            .set_file_name(suggested)
            .blocking_save_file()
    })
    .await
    .map_err(|e| format!("The save dialog could not be opened: {e}"))?;

    // Dismissing the dialog is not a failure and must not be reported as one.
    let Some(chosen) = chosen else { return Ok(None) };

    let path = chosen
        .into_path()
        .map_err(|e| format!("That location cannot be written to: {e}"))?;
    tauri::async_runtime::spawn_blocking(move || {
        std::fs::write(&path, contents.as_bytes())
            .map_err(|e| format!("Could not write {}: {e}", path.display()))?;
        Ok(Some(path.to_string_lossy().into_owned()))
    })
    .await
    .map_err(|e| format!("The write could not run: {e}"))?
}

// ─────────────────────────────────────────────────────────────────────────────
// Cutting
// ─────────────────────────────────────────────────────────────────────────────

/// Live children, so a cut can be cancelled from the UI.
///
/// The `Arc` is what lets `run_cut` hand the map to `spawn_blocking`. A cut holds its thread for the
/// whole clip, and before this the command was `async` while doing entirely blocking work — so it sat
/// on one of tokio's few worker threads from `-ss` to the last byte. With PARALLEL set to 4 that is
/// four workers gone, and the runtime that also serves `cancel_cut` and every progress emit is
/// starved by the very batch the operator is trying to stop.
/// Sổ MỘT khoá (17/08 — mượn nguyên mẫu `download::Running`): `children` + `cancelled` + `closed`
/// sau CÙNG một Mutex, để «tra mộ rồi đăng ký» và «rút child hoặc ghi mộ» mỗi bên là một critical
/// section trọn vẹn — hai khoá rời là khe hở µs cho cú Huỷ lọt giữa, ffmpeg cắt trọn clip dưới
/// một hàng đã báo «đã huỷ».
#[derive(Default)]
struct Ledger {
    children: HashMap<String, Child>,
    /// SỔ MỘ cho cú huỷ đến sớm — cancel tới trước khi child kịp đăng ký thì ghi tên; register
    /// thấy tên mình là giết ngay thay vì vào sổ.
    cancelled: HashSet<String>,
    /// Ý HUỶ THEO LƯỢT (R08, 25/09): `task_id` → MÃ LƯỢT (run id) mà cú Huỷ gần nhất nhắm tới. Sổ mộ `cancelled` chỉ
    /// biết TÊN việc, nên chặng MỞ không phân biệt được «bia mộ của lượt TRƯỚC» (phải dọn — bấm lại) với «cú Huỷ của
    /// CHÍNH lượt này tới Rust trước phần mở đầu của nó» (phải giữ): hai lệnh `async` gửi nối nhau là hai task tokio,
    /// thứ tự poll không được hứa (máy đo `tests::do_thu_tu_lenh_tauri`). Mã lượt do JS cấp lúc MỞ việc, không dùng
    /// lại; chặng mở mang đúng mã ấy thì từ chối, mang mã khác thì dọn cả hai sổ. Người gọi không gửi mã ⇒ y như cũ.
    huy_luot: HashMap<String, String>,
    /// ĐÓNG SỔ lúc thoát: register đến muộn hơn `kill_all` tự giết child thay vì nhét vào một
    /// map đã drain — không có cờ này thì đúng ffmpeg đó sống sót qua RunEvent::Exit.
    closed: bool,
}

#[derive(Default)]
pub struct Running(Arc<Mutex<Ledger>>);

impl Running {
    /* ══════════════════════════════════════════════════════════════════════════════════════
     * BA CỬA CHO MODULE KHÁC MƯỢN SỔ NÀY (thêm 31/08, mũi phụ đề)
     * ══════════════════════════════════════════════════════════════════════════════════════
     * `Ledger` và ô `.0` là RIÊNG của module này, cố ý. Nhưng mũi phụ đề cũng chạy tiến trình con
     * dài hơi (curl tải 1,5 GiB · whisper nghe 4 phút), và nó PHẢI vào đúng sổ này chứ không mở
     * sổ thứ hai: một sổ thứ hai là một nút Huỷ thứ hai, một lần dọn-lúc-thoát thứ hai, và cái
     * thứ hai bao giờ cũng là cái người ta quên cập nhật. Ba cửa dưới đây mở ĐÚNG những gì nghi
     * thức đăng ký cần, không mở `Ledger` ra ngoài.
     *
     * Vì sao `dang_ky` nhận `Child` và có thể GIẾT nó ngay: cú Huỷ có thể đến TRƯỚC khi tiến
     * trình con kịp đăng ký. Đọc sổ mộ `cancelled` trong CÙNG critical section với lúc chèn là
     * thứ bịt khe ấy — bỏ nó là mở lại một tiến trình con không ai giết được.
     */

    /// Bản sao tay cầm (Arc) để đưa vào `spawn_blocking` — `State` chỉ mượn được trong lượt invoke.
    pub fn nhan_ban(&self) -> Running {
        Running(self.0.clone())
    }

    /// Xoá tên khỏi sổ mộ trước khi bắt đầu một lượt mới mang cùng `task_id`.
    pub fn xoa_mo(&self, task_id: &str) {
        if let Ok(mut led) = self.0.lock() {
            led.cancelled.remove(task_id);
        }
    }

    /// MỞ MỘT CHẶNG của một việc có thể nhiều chặng cùng `task_id` (R08, 24/09) — gọi TRƯỚC khi spawn.
    ///
    /// · `tiep_noi = false` — chặng MỞ một việc mới: dọn bia mộ còn sót của lượt trước (đúng `xoa_mo` cũ).
    /// · `tiep_noi = true`  — chặng SAU của cùng việc (phụ đề: `run_cut` → `do_am_luong` → `nghe_ra_chu`, kể cả lượt
    ///   VAD-riêng và lượt thử lại không VAD): KHÔNG được xoá bia mộ. Cú Huỷ rơi vào khe giữa hai chặng (không con
    ///   nào trong sổ) đã ghi bia mộ; bản cũ để chặng sau xoá nó ở đầu lệnh rồi chạy tới hết. Gặp bia mộ ⇒
    ///   `Err("Cancelled")`, KHÔNG spawn. Bia mộ để nguyên cho tới chặng mở kế tiếp; cú Huỷ đến sau lượt tra này
    ///   vẫn bị `dang_ky` bắt trong cùng khoá như mọi lệnh khác.
    /// · `luot` (R08, 25/09) — MÃ LƯỢT của việc. Cú Huỷ mang đúng mã này (`rut_de_huy(.., Some(luot))`) đã tới thì
    ///   MỌI chặng của lượt — kể cả chặng MỞ — trả «Cancelled» không spawn: đó là cú Huỷ tới Rust TRƯỚC phần mở đầu
    ///   của chặng mở (lệnh đã gửi, task chưa poll), khe mà bia mộ theo tên không giữ được. Mã khác (lượt trước) hay
    ///   vắng mã ⇒ chặng mở dọn như cũ. Tra và dọn trong MỘT khoá.
    pub fn mo_chang(&self, task_id: &str, tiep_noi: bool, luot: Option<&str>) -> Result<(), String> {
        let mut led = self.0.lock().map_err(|_| "internal lock error".to_string())?;
        let luot_nay_da_huy = luot.is_some_and(|l| led.huy_luot.get(task_id).is_some_and(|h| h == l));
        if luot_nay_da_huy || (tiep_noi && (led.closed || led.cancelled.contains(task_id))) {
            return Err("Cancelled".to_string());
        }
        if !tiep_noi {
            led.cancelled.remove(task_id);
            led.huy_luot.remove(task_id);
        }
        Ok(())
    }

    /// Đăng ký một tiến trình con. `Err("Cancelled")` nghĩa là cú huỷ đã tới trước — child đã bị
    /// giết và thu xác ngay trong đây, người gọi không phải dọn gì.
    pub fn dang_ky(&self, task_id: &str, child: Child) -> Result<(), String> {
        let doomed = {
            let mut led = self.0.lock().map_err(|_| "internal lock error".to_string())?;
            if led.closed || led.cancelled.remove(task_id) {
                Some(child)
            } else {
                led.children.insert(task_id.to_string(), child);
                None
            }
        };
        if let Some(mut child) = doomed {
            giet(&mut child);
            return Err("Cancelled".to_string());
        }
        Ok(())
    }

    /// Nửa trong-khoá của `cancel_cut`: rút con khỏi sổ (người gọi giết NGOÀI khoá, bằng `giet`),
    /// hoặc — con chưa kịp đăng ký (spawn đang bay) — ghi SỔ MỘ ngay TRONG khoá này: `dang_ky` tra
    /// sổ trong cùng khoá nên không còn khe hở nào giữa hai thao tác.
    /// `luot` (R08, 25/09): cú Huỷ biết mã lượt đang mở của việc ⇒ ghi Ý HUỶ THEO LƯỢT, cũng trong khoá này —
    /// chặng mở của ĐÚNG lượt ấy tới sau vẫn thấy (`mo_chang`). Vắng ⇒ đúng như cũ.
    pub fn rut_de_huy(&self, task_id: &str, luot: Option<&str>) -> Result<Option<Child>, String> {
        let mut led = self.0.lock().map_err(|_| "internal lock error".to_string())?;
        if let Some(l) = luot {
            led.huy_luot.insert(task_id.to_string(), l.to_string());
        }
        Ok(match led.children.remove(task_id) {
            Some(child) => Some(child),
            None => {
                led.cancelled.insert(task_id.to_string());
                None
            }
        })
    }

    /// Lấy lại tiến trình con để `wait()`. Không còn trong sổ = đã bị `cancel_cut` mang đi giết.
    pub fn thu_hoi(&self, task_id: &str) -> Result<Child, String> {
        self.0
            .lock()
            .map_err(|_| "internal lock error".to_string())?
            .children
            .remove(task_id)
            .ok_or_else(|| "Cancelled".to_string())
    }

    /// Việc DÀI KHÔNG CÓ tiến trình con (quét thư mục của `noilai`, HM-FC-04) hỏi «đã bị huỷ chưa»
    /// bằng chính sổ mộ mà `cancel_cut` ghi khi không thấy child. KHÔNG rút tên — `xoa_mo` làm lúc
    /// việc xong. Sổ đã đóng (app đang thoát) cũng là «huỷ».
    pub fn da_huy(&self, task_id: &str) -> bool {
        self.0
            .lock()
            .map(|led| led.closed || led.cancelled.contains(task_id))
            .unwrap_or(true)
    }

    /// Cửa test: ghi sổ mộ đúng như nhánh «chưa có child» của `cancel_cut`.
    #[cfg(test)]
    pub(crate) fn ghi_mo(&self, task_id: &str) {
        if let Ok(mut led) = self.0.lock() {
            led.cancelled.insert(task_id.to_string());
        }
    }

    /// Còn tiến trình đang cắt không — cho câu hỏi «thoát app giữa việc?» của host.
    pub fn is_busy(&self) -> bool {
        self.0.lock().map(|led| !led.children.is_empty()).unwrap_or(false)
    }

    /// Kills and reaps every FFmpeg still registered. Gọi từ `RunEvent::Exit` của host: một batch
    /// đang cắt mà cửa sổ đóng thì các tiến trình con phải chết theo — bản FastCut độc lập không
    /// làm việc này (Rust `Child` không tự kill khi drop), và một ffmpeg mồ côi ghi tiếp vào thư
    /// mục xuất là đúng thứ người dùng tưởng mình đã dừng.
    pub fn kill_all(&self) {
        let drained: Vec<Child> = match self.0.lock() {
            Ok(mut led) => {
                led.closed = true;
                led.children.drain().map(|(_, child)| child).collect()
            }
            Err(_) => return,
        };
        for mut child in drained {
            giet(&mut child);
        }
    }
}

/// CỬA DỪNG CHUNG của sổ `Running` (HM-KT-01 mũi 3 · HM-AI-11) — Huỷ (`cancel_cut`), bia mộ
/// (`dang_ky`), thoát app (`kill_all`), khám nguồn quá hạn (`run_capture_within`). Trước HM-KT-01 là
/// bảy cặp `kill()` + `wait()` chép tay (ba nằm trong ba bản chép nghi thức đăng ký của
/// `run_cut`/`do_am_luong`/`quet_chuyen_dong` — nay gộp về `dang_ky`).
///
/// «HUỶ = GIẾT» — SIGKILL, KHÔNG TERM. Đo 24/09 (ffmpeg testsrc2 1080p x264 `+faststart`, định 60 s,
/// tín hiệu sau 1,5 s, 3 lượt mỗi loại): TERM và INT đều làm ffmpeg ghi `moov` ⇒ một clip 17–21 s
/// PHÁT ĐƯỢC, trông y như clip xong; KILL ⇒ không `moov`, `ffprobe` từ chối. Số đo này quyết hạn
/// TERM = 0 (đặc tả HM-AI-11 «grace ngắn làm MP4 thiếu moov» — ở đây thiếu moov mới là điều muốn:
/// file cụt bị nhận ra và `discard_partial_output` dọn).
///
/// Con đẻ qua `lenh_nhom` ⇒ KILL cả nhóm + kiểm nhóm đã sạch (`KetThuc::sach`). CHẶN tới khi gặt
/// xong — đo 24/09: ffmpeg 1080p đang mã hoá ~14 ms (12,6–17,0) — nên chỉ gọi NGOÀI luồng chính
/// (N-sexies-3): `cancel_cut` là lệnh `async` + `spawn_blocking` vì đúng lẽ này.
pub(crate) fn giet(child: &mut Child) -> KetThuc {
    dung_nhom(child, Duration::ZERO)
}

/// Hai việc `setup()` của FastCut từng làm, gom lại để `lib.rs` host gọi một dòng.
///
/// Surface a missing FFmpeg at startup rather than at the moment someone presses render after
/// twenty minutes of checking a log. The staging directory is named after the process id, and an OS
/// recycles those. Start from an empty one so a crashed previous run cannot leave a caption behind
/// for this session to composite.
pub fn on_startup() {
    if find_binary("ffmpeg").is_none() {
        eprintln!("[cut] ffmpeg not found on PATH; cutting will be unavailable.");
    }
    clear_staging(&staging_dir());
    // Cùng lẽ: một bản app bị `kill -9` để lại sân tiếng của pid ấy, và OS tái dùng pid. Bắt đầu
    // từ sân rỗng để không lượt nào phát nhầm bản trích của phiên trước.
    clear_staged_tieng();
}

#[derive(Clone, Serialize)]
struct Progress {
    #[serde(rename = "taskId")]
    task_id: String,
    #[serde(rename = "outMicroseconds")]
    out_microseconds: u64,
    speed: Option<String>,
}

/// `00:01:23.45` → microseconds. FFmpeg writes this on its `-stats` line.
fn parse_timecode_us(value: &str) -> Option<u64> {
    let mut parts = value.trim().split(':');
    let h: f64 = parts.next()?.parse().ok()?;
    let m: f64 = parts.next()?.parse().ok()?;
    let s: f64 = parts.next()?.parse().ok()?;
    Some(((h * 3600.0 + m * 60.0 + s) * 1_000_000.0) as u64)
}

/// Reads the value that follows `<key>=` on a stats line.
///
/// Splitting the line on whitespace does not work: FFmpeg pads its stats to fixed columns and writes
/// `speed=  16x` and `size=    2048kB`, so the token is `speed=` with the value stranded in the
/// next one. Skipping the whitespace after the `=` is the whole difference between a live speed
/// readout and a blank one.
fn stats_value<'a>(line: &'a str, key: &str) -> Option<&'a str> {
    let start = line.find(key)? + key.len();
    let rest = line[start..].trim_start();
    let end = rest.find(char::is_whitespace).unwrap_or(rest.len());
    let value = &rest[..end];
    if value.is_empty() {
        None
    } else {
        Some(value)
    }
}

/// Pulls `time=` and `speed=` out of an FFmpeg stats line.
fn parse_stats_line(line: &str) -> (Option<u64>, Option<String>) {
    (
        stats_value(line, "time=").and_then(parse_timecode_us),
        stats_value(line, "speed=").map(str::to_string),
    )
}

/// Creates the folder the clip is about to be written into. Never an error: FFmpeg's own "could not
/// open output" is a better message than anything invented here, and it arrives with the real cause.
///
/// Split out of `spawn_and_track` because `Path::parent` is separator-aware and a backslash is a
/// separator only on Windows — so `D:\Du an\clips\a.mp4` yields `D:\Du an\clips` there and the whole
/// string, unsplit, on macOS. One of the few lines in this file whose behaviour genuinely differs by
/// platform, which is why it is reachable from a test rather than buried inside the spawn.
fn ensure_output_parent(output_path: &str) {
    if let Some(parent) = Path::new(output_path).parent() {
        let _ = std::fs::create_dir_all(parent);
    }
}

/**
 * Spawns FFmpeg, streams its progress, waits for it, and reports the bytes written.
 *
 * Separated from the Tauri command on purpose: everything that can actually go wrong lives here -
 * the carriage-return-delimited stats stream, the truncated-file cleanup, turning a non-zero exit
 * into FFmpeg's own last words - and none of it needs an `AppHandle`. That means it can be, and is,
 * tested against real FFmpeg rather than only compiled.
 *
 * `on_progress` receives `(out_microseconds, speed)` for every stats line. `register` hands the
 * child process to the caller so a cancel can kill it; it returns the child back when the stream
 * ends.
 *
 * `pub(crate)` từ 28/08 (mũi UPSCALE): `minimax/phongto.rs` chạy ffmpeg qua ĐÚNG hàm này. Xem
 * chú thích đầu file đó — chép lại vòng đọc stderr là chép thiếu đúng một nhánh dọn file cụt.
 */
pub(crate) fn spawn_and_track(
    args: &[String],
    mut on_progress: impl FnMut(u64, Option<String>),
    register: impl FnOnce(Child) -> Result<(), String>,
    reclaim: impl FnOnce() -> Result<Child, String>,
) -> Result<u64, String> {
    let ffmpeg = find_binary("ffmpeg")
        .ok_or_else(|| "ffmpeg not found. Install FFmpeg and make sure it is on your PATH.".to_string())?;

    // The output path is the last argument — see buildCutArgs. Needed so the parent directory can
    // be created and the written size reported back.
    let output_path = args.last().cloned().unwrap_or_default();

    // ── Lượt «không ghi gì» (`-f null -`) ───────────────────────────────────────────────────────
    //
    // Đường đo chống rung (`buildDoRungArgs`, native.ts `doRungTruoc`) chạy `vidstabdetect` với
    // đích `-f null -`: sản phẩm là file `.trf` do CHÍNH bộ lọc ghi, còn «file ra» là dấu gạch.
    // Bản trước lấy `args.last()` = "-" làm đường file, rồi `metadata("-")` sau khi ffmpeg thoát
    // 0 và trả «Output file was not written» — mọi clip bật chống rung đều hỏng ở đúng lượt đo,
    // trước khi tới lượt cắt (đọc ra 04/09; `do_am_luong` đã tránh bẫy này bằng một lệnh riêng,
    // còn lượt đo rung thì chưa). Với đích null: không tạo thư mục cha, không so trước/sau, và
    // trả 0 byte vì không có file nào để đếm.
    let null_sink = output_path == "-";
    if !null_sink {
        ensure_output_parent(&output_path);
    }

    // What is at that path BEFORE the run, so the end of this function can tell "written" from
    // "declined to write". `None` means nothing was there, which is the ordinary case.
    let before = if null_sink {
        None
    } else {
        std::fs::metadata(&output_path)
            .ok()
            .map(|m| (m.modified().ok(), m.len()))
    };

    let mut child = lenh_nhom(ffmpeg)
        .args(args)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        // FFmpeg writes both errors and its stats line to stderr.
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("Could not start ffmpeg: {e}"))?;

    let stderr = child.stderr.take();
    // SỔ TIẾN TRÌNH TRÊN ĐĨA (HM-KT-25): ffmpeg LỜ SIGPIPE — đo 24/09, app bị `kill -9` giữa lượt
    // xuất thì ffmpeg xuất TIẾP vào thư mục giao khách. Vé giữ tới cuối hàm (sau `wait`); app chết
    // thì bản ghi ở lại để lần mở sau hỏi Boss. Xem đầu `so_nhom.rs`.
    let _ve = crate::so_nhom::ghi(&child, "xuat-video", if null_sink { "" } else { output_path.as_str() });
    register(child)?;

    // Stats are written with \r, not \n, so a line-based reader would block until the process ends
    // and no progress would ever be emitted. Split on carriage returns too.
    let mut tail = String::new();
    if let Some(stderr) = stderr {
        let mut reader = BufReader::new(stderr);
        let mut buffer = Vec::new();

        loop {
            buffer.clear();
            let read = reader
                .read_until(b'\r', &mut buffer)
                .map_err(|e| format!("Could not read ffmpeg output: {e}"))?;
            if read == 0 {
                break;
            }

            let chunk = String::from_utf8_lossy(&buffer);
            for line in chunk.split(['\r', '\n']) {
                if line.trim().is_empty() {
                    continue;
                }

                if line.contains("time=") {
                    let (time_us, speed) = parse_stats_line(line);
                    if let Some(out_microseconds) = time_us {
                        on_progress(out_microseconds, speed);
                    }
                } else {
                    // Keep the last few non-stats lines: if ffmpeg fails, these are the reason.
                    tail.push_str(line.trim());
                    tail.push('\n');
                    if tail.len() > 2000 {
                        tail = tail.split_off(tail.len() - 2000);
                    }
                }
            }
        }
    }

    // A cancel takes the child out of the map, so `reclaim` fails — and it used to fail with `?`,
    // straight past the cleanup below. What that left on disk is the whole point: a 206 MB file with
    // no `moov` atom, sitting in the delivery folder under a correct clip name, indistinguishable
    // from a finished clip until someone tries to play it. The cleanup has to happen on THIS path
    // too, which is why the `?` is gone.
    let mut child = match reclaim() {
        Ok(child) => child,
        Err(reason) => {
            if !null_sink {
                discard_partial_output(&output_path, &before);
            }
            return Err(reason);
        }
    };
    let status = child.wait().map_err(|e| {
        if !null_sink {
                discard_partial_output(&output_path, &before);
            }
        format!("ffmpeg did not finish: {e}")
    })?;

    if !status.success() {
        // A cancelled or failed run can leave a truncated file that looks like a real clip.
        if !null_sink {
                discard_partial_output(&output_path, &before);
            }
        return Err(failure_reason(&tail, status.to_string()));
    }

    // ── A zero exit is not proof a clip was written ──────────────────────────────────────────────
    //
    // With `-n` and a file already in the folder, FFmpeg 8.1.2 prints "File '…' already exists.
    // Exiting." and exits ZERO. Trusting the exit code then handed back the OLD file's byte count,
    // the row went green, and the clip was written into manifest.json — a delivery reported as
    // freshly cut that nothing had touched. The same applies to any future flag that makes FFmpeg
    // decline politely: the honest test is whether this file changed, not what the exit code said.
    if tail.to_lowercase().contains("already exists") {
        return Err(failure_reason(&tail, status.to_string()));
    }

    // Đích null thoát 0 là xong: không có file ra để so, sản phẩm phụ (`.trf`) do bộ lọc tự ghi.
    if null_sink {
        return Ok(0);
    }

    let after = std::fs::metadata(&output_path)
        .map_err(|e| format!("Output file was not written: {e}"))?;

    if let Some(before) = before {
        // Same modification time AND same size as before the run: nothing was written here. Compared
        // rather than assumed because a re-cut of the same clip legitimately produces the same byte
        // count, so size alone would raise a false alarm on every honest re-run.
        let unchanged = before.1 == after.len()
            && match (before.0, after.modified().ok()) {
                (Some(a), Some(b)) => a == b,
                _ => false,
            };
        if unchanged {
            return Err(format!(
                "ffmpeg exited without writing {}. The file that was already there is untouched.",
                Path::new(&output_path)
                    .file_name()
                    .map(|n| n.to_string_lossy().into_owned())
                    .unwrap_or_else(|| output_path.clone())
            ));
        }
    }

    Ok(after.len())
}

/// Deletes the half-written clip a failed or cancelled run left behind — and **only** that.
///
/// The distinction is the whole function. A cancelled cut must not leave a `moov`-less file under a
/// correct clip name, so the cleanup has to be aggressive; but with `-n` and a clip already in the
/// folder, FFmpeg can fail on the *input* before it ever looks at the output, and an unconditional
/// `remove_file` there would delete a finished clip the operator already had. Nothing this run did
/// not write is ever removed: `before` is what `stat` said at spawn time, and an untouched file has
/// the same size and the same mtime it had then.
fn discard_partial_output(output_path: &str, before: &Option<(Option<std::time::SystemTime>, u64)>) {
    let Some((before_modified, before_len)) = before else {
        // Nothing was there when we started, so anything there now is ours.
        let _ = std::fs::remove_file(output_path);
        return;
    };

    let Ok(now) = std::fs::metadata(output_path) else {
        return; // Already gone.
    };

    let untouched = now.len() == *before_len
        && match (before_modified, now.modified().ok()) {
            (Some(a), Some(b)) => *a == b,
            // Cannot tell — keep the operator's file. Leaving one stale file is recoverable;
            // deleting a finished clip is not.
            _ => true,
        };

    if !untouched {
        let _ = std::fs::remove_file(output_path);
    }
}

/// FFmpeg's own last words, trimmed to something a person can read.
///
/// Deliberately not `lines().last()`, which is what this used to be. FFmpeg's real diagnosis is
/// usually two or three lines — "File '…' already exists. Exiting." arrives as one line, but
/// "Error opening output file …" is preceded by the line that says why — and keeping only the final
/// line threw the half that explains it away. The app prints whatever it is given verbatim, so the
/// truncation was invisible: the operator saw a true sentence with the reason missing.
fn failure_reason(tail: &str, status: String) -> String {
    let reason = tail.trim();
    if reason.is_empty() {
        return format!("ffmpeg exited with status {status}");
    }
    // Bounded so one pathological run cannot push a wall of text into a modal row.
    let kept: Vec<&str> = reason.lines().rev().take(6).collect();
    kept.into_iter().rev().collect::<Vec<_>>().join("\n")
}

/// **The cut runs on a blocking thread, not on the async runtime.**
///
/// Everything `spawn_and_track` does is blocking — spawn, read stderr until EOF, `wait()` — and it
/// does it for the whole length of a clip. Declared `async` and awaited inline, as it was, that work
/// occupied a tokio worker for minutes at a time. Tokio's blocking pool exists for exactly this;
/// `probe_source` and `keyframes_near` were already moved onto it and the cut, which is by far the
/// longest of the three, was not. The symptom was a window that stopped answering during a FRAME
/// EXACT batch with PARALLEL above 1 — including, worst of all, the STOP button.
#[tauri::command]
pub async fn run_cut(
    app: AppHandle,
    running: State<'_, Running>,
    task_id: String,
    args: Vec<String>,
    luot: Option<String>,
) -> Result<u64, String> {
    let progress_id = task_id.clone();
    // Cloned out of the managed state because `State` borrows the invoke, and the closure below
    // outlives it.
    cat_theo_so(running.nhan_ban(), task_id, luot, args, move |out_microseconds, speed| {
        let _ = app.emit(
            "cut-progress",
            Progress {
                task_id: progress_id.clone(),
                out_microseconds,
                speed,
            },
        );
    })
    .await
}

/// THÂN của `run_cut` trừ `AppHandle` (R08, 25/09) — để test chạy ĐÚNG phần mở đầu + nghi thức sổ của lệnh thật,
/// không chép lại. Phần mở đầu là câu ĐẦU của future: Tauri `spawn` mỗi lệnh `async` thành một task riêng
/// (`respond_async_serialized`), nên nó chạy lúc task được poll lần đầu — không phải lúc lệnh được gửi.
///
/// `run_cut` luôn là chặng MỞ: bia mộ còn sót từ cú huỷ của LƯỢT TRƯỚC (cùng task_id thử lại) bị dọn, nếu không lần
/// chạy này bị giết oan ngay lúc đăng ký (cùng phép với `download::run_download`). `luot` (R08, 25/09): mã lượt của
/// việc — cú Huỷ của CHÍNH lượt này đã tới trước phần mở đầu thì trả «Cancelled», không spawn (`Running::mo_chang`).
/// Người gọi không gửi `luot` ⇒ y như cũ.
async fn cat_theo_so(
    so: Running,
    task_id: String,
    luot: Option<String>,
    args: Vec<String>,
    on_progress: impl FnMut(u64, Option<String>) + Send + 'static,
) -> Result<u64, String> {
    so.mo_chang(&task_id, false, luot.as_deref())?;

    tauri::async_runtime::spawn_blocking(move || {
        spawn_and_track(
            &args,
            on_progress,
            // Nghi thức sổ (tra mộ/cờ đóng-sổ + đăng ký trong MỘT khoá; thu hồi) là của `Running` —
            // một bản, không chép (trước đó ba lệnh mang ba bản chép tay của `dang_ky`).
            |child| so.dang_ky(&task_id, child),
            || so.thu_hoi(&task_id),
        )
    })
    .await
    .map_err(|e| format!("The cut could not be started: {e}"))?
}

/// Huỷ MỘT lượt của sổ `Running` (cắt · đo âm lượng · quét · phụ đề) theo `task_id`.
///
/// `async` + `spawn_blocking` (HM-KT-01 mũi 3): bản cũ là lệnh ĐỒNG BỘ — Tauri chạy nó
/// trên LUỒNG CHÍNH, và `kill()` + `wait()` một ffmpeg 1080p đang mã hoá chặn luồng ấy ~14 ms
/// (12,8–34,0; đo 24/09, máy tải 34) mỗi cú Huỷ — một lô 31 clip huỷ hai lần là hàng chục cú. Hợp
/// đồng JS không đổi: `invoke` vốn trả Promise, và Promise vẫn chỉ xong SAU khi con đã chết + gặt.
#[tauri::command]
pub async fn cancel_cut(
    running: State<'_, Running>,
    task_id: String,
    luot: Option<String>,
) -> Result<(), String> {
    huy_theo_so(running.inner(), &task_id, luot.as_deref()).await
}

/// THÂN của `cancel_cut` (R08, 25/09) — cùng lẽ `cat_theo_so`: test gọi đúng thân lệnh thật. `luot`: mã lượt đang
/// mở của việc (JS đọc ĐỒNG BỘ lúc bấm) — xem `Running::rut_de_huy`.
async fn huy_theo_so(running: &Running, task_id: &str, luot: Option<&str>) -> Result<(), String> {
    // Rút khỏi sổ trong khoá, giết NGOÀI khoá: giữ khoá qua lúc gặt là chặn chính `reclaim` của
    // luồng đọc stderr, vốn cần cùng khoá ấy.
    if let Some(mut child) = running.rut_de_huy(task_id, luot)? {
        // Gặt là bắt buộc: bỏ nó thì ffmpeg bị giết thành zombie tới lúc app thoát — một xác mỗi
        // clip bị huỷ.
        tauri::async_runtime::spawn_blocking(move || {
            giet(&mut child);
        })
        .await
        .map_err(|e| format!("The cancel could not be completed: {e}"))?;
    }
    Ok(())
}

// ─────────────────────────────────────────────────────────────────────────────
// Lượt ĐO của chuẩn âm lượng cả băng (mũi F5, 31/08/2026)
// ─────────────────────────────────────────────────────────────────────────────

/// Trần chữ giữ lại từ stderr của lượt đo. Bản JSON của `loudnorm` dài ~300 byte; 8 KB là thừa
/// sức cho nó cộng vài dòng chẩn đoán, và có trần thì một lượt đo bệnh hoạn không đẩy được cả
/// một bức tường chữ qua IPC.
const DO_AM_TRAN_CHU: usize = 8000;

/// Chạy LƯỢT ĐO của `loudnorm` và trả về CHỮ mà ffmpeg in ra stderr — bản JSON số đo nằm trong đó.
///
/// ══════════════════════════════════════════════════════════════════════════════════════════
/// VÌ SAO KHÔNG DÙNG LẠI `run_cut`
/// ══════════════════════════════════════════════════════════════════════════════════════════
/// `run_cut` trả về CỠ FILE RA — phép nghiệm thu của nó là «có file trên đĩa không». Lượt đo
/// KHÔNG ghi một byte nào (`-f null -`), và thứ nó sinh ra là mười hai dòng JSON trên stderr.
/// Hai hàm ấy đo hai thứ khác nhau, nên đây là lệnh riêng — cùng lẽ mà `quet_chuyen_dong` không
/// dùng lại `spawn_and_track`. Sổ `Running` thì dùng CHUNG: `cancel_cut(task_id)` giết được lượt
/// đo y như giết một lượt cắt, và `kill_all` lúc thoát app không bỏ sót nó.
///
/// argv do FRONTEND dựng (`buildDoAmLuongArgs`), đúng nếp `run_cut`: một chỗ duy nhất biết cách
/// dựng lệnh ffmpeg, và nó nằm bên TS để gate chạy được dưới Node.
///
/// ⚠️ Lượt đo phải ĐỌC HẾT file. Trên reel dài đó là một quãng im lặng dài trên màn hình nếu
/// không có tiến độ — nên nó emit `cut-progress` như mọi lượt khác, và frontend gắn nhãn chặng
/// «Đang cân tiếng» lên đó.
fn do_am_luong_blocking(
    args: &[String],
    mut on_progress: impl FnMut(u64, Option<String>),
    register: impl FnOnce(Child) -> Result<(), String>,
    reclaim: impl FnOnce() -> Result<Child, String>,
) -> Result<String, String> {
    let ffmpeg = find_binary("ffmpeg").ok_or_else(|| {
        "ffmpeg not found. Install FFmpeg and make sure it is on your PATH.".to_string()
    })?;

    let mut child = lenh_nhom(ffmpeg)
        .args(args)
        .stdin(Stdio::null())
        // stdout không mang gì (đầu ra là `null`), nhưng vẫn NULL hoá tường minh: để thừa kế
        // stdout của app là mở đường cho một bản ffmpeg khác đổ dữ liệu vào chỗ không ai đọc.
        .stdout(Stdio::null())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("Could not start ffmpeg: {e}"))?;

    let stderr = child.stderr.take();
    // SỔ TIẾN TRÌNH TRÊN ĐĨA (HM-KT-25) — xem `spawn_and_track`.
    let _ve = crate::so_nhom::ghi(&child, "do-am-luong", "");
    register(child)?;

    // GIỮ PHẦN CUỐI, không phải phần đầu — bản JSON là thứ CUỐI CÙNG filter in trước khi thoát,
    // còn phần đầu stderr là banner và bảng stream. Cắt nhầm đầu nào là mất đúng thứ cần đọc.
    let mut chu = String::new();
    if let Some(stderr) = stderr {
        let mut reader = BufReader::new(stderr);
        let mut buffer = Vec::new();
        loop {
            buffer.clear();
            let read = reader
                .read_until(b'\r', &mut buffer)
                .map_err(|e| format!("Could not read ffmpeg output: {e}"))?;
            if read == 0 {
                break;
            }
            let chunk = String::from_utf8_lossy(&buffer);
            for line in chunk.split(['\r', '\n']) {
                if line.trim().is_empty() {
                    continue;
                }
                if line.contains("time=") {
                    // Dòng tiến độ — KHÔNG vào bản chữ: nó lặp lại hàng nghìn lần và sẽ đẩy bản
                    // JSON ra khỏi trần chữ ở trên.
                    let (time_us, speed) = parse_stats_line(line);
                    if let Some(us) = time_us {
                        on_progress(us, speed);
                    }
                } else {
                    chu.push_str(line.trim());
                    chu.push('\n');
                    if chu.len() > DO_AM_TRAN_CHU {
                        chu = chu.split_off(chu.len() - DO_AM_TRAN_CHU);
                    }
                }
            }
        }
    }

    let mut child = reclaim()?;
    let status = child
        .wait()
        .map_err(|e| format!("ffmpeg did not finish: {e}"))?;
    if !status.success() {
        return Err(failure_reason(&chu, status.to_string()));
    }
    Ok(chu)
}

/// Lệnh của lượt ĐO. Cùng nghi thức sổ `Running` với `run_cut`/`quet_chuyen_dong` — xem ở đó.
/// `tiep_noi` (R08): lượt đo là chặng SAU của một việc nhiều chặng (phụ đề) ⇒ không xoá bia mộ — `Running::mo_chang`.
/// Vắng = chặng mở, như mọi người gọi cũ (cân tiếng reel). `luot` (R08, 25/09): mã lượt của việc — xem `mo_chang`.
#[tauri::command]
pub async fn do_am_luong(
    app: AppHandle,
    running: State<'_, Running>,
    task_id: String,
    args: Vec<String>,
    tiep_noi: Option<bool>,
    luot: Option<String>,
) -> Result<String, String> {
    let progress_id = task_id.clone();
    let so = running.nhan_ban();
    so.mo_chang(&task_id, tiep_noi.unwrap_or(false), luot.as_deref())?;

    tauri::async_runtime::spawn_blocking(move || {
        do_am_luong_blocking(
            &args,
            |out_microseconds, speed| {
                let _ = app.emit(
                    "cut-progress",
                    Progress {
                        task_id: progress_id.clone(),
                        out_microseconds,
                        speed,
                    },
                );
            },
            // Nghi thức sổ (tra mộ/cờ đóng-sổ + đăng ký trong MỘT khoá; thu hồi) là của `Running` —
            // một bản, không chép (trước đó ba lệnh mang ba bản chép tay của `dang_ky`).
            |child| so.dang_ky(&task_id, child),
            || so.thu_hoi(&task_id),
        )
    })
    .await
    .map_err(|e| format!("The loudness measurement could not be started: {e}"))?
}

// ─────────────────────────────────────────────────────────────────────────────
// Quét chuyển động + độ sáng cho highlight (V7, 25/08/2026)
// ─────────────────────────────────────────────────────────────────────────────

/// Một CỬA SỔ thời gian của lượt quét: điểm THÔ, chưa chuẩn hoá.
///
/// Vì sao trả số thô 0..255 chứ không chuẩn hoá về 0..1 ở đây: phần chuẩn hoá là LOGIC CHẤM ĐIỂM
/// (`chonCanh.ts:apDiemQuet`) và phải chạy được dưới Node cho gate `verify-highlight` — Rust chỉ
/// làm phần webview không làm nổi (chạy ffmpeg thật), đúng phân công của cả module này.
#[derive(Clone, Serialize, PartialEq, Debug)]
pub struct DiemQuet {
    /// Giây bắt đầu cửa sổ, tính trong file nguồn.
    pub t: f64,
    /// YDIF trung bình của cửa (0..255) — chênh lệch pixel giữa hai khung liên tiếp của dòng đã
    /// lọc, tức «có gì đang động». Khung đầu tiên của file YDIF = 0 vì chưa có khung trước.
    pub dong: f64,
    /// YAVG trung bình của cửa (0..255) — độ sáng.
    pub sang: f64,
}

/// Số khung lấy mẫu MỖI GIÂY khi quét. 4 là đủ dày để một cảnh nhảy múa không lọt khe giữa hai
/// mẫu, và đủ thưa để signalstats không thành gánh nặng — chi phí thật nằm ở decode (35–60 s cho
/// master 20 phút 4K, đo 23/08), tăng số này không đổi được phần đó.
const QUET_FPS: u32 = 4;

/// Trần/sàn bề rộng cửa sổ (giây) — chặn caller gửi 0 (chia cho 0) hay 10⁶ (một cửa nuốt cả file).
const QUET_CUA_MIN: f64 = 0.5;
const QUET_CUA_MAX: f64 = 30.0;

/// Gom dòng `metadata=print:file=-` của ffmpeg thành các cửa sổ điểm.
///
/// Khuôn đầu vào (mỗi khung một cụm, thứ tự cụm theo thời gian):
///
/// ```text
/// frame:12   pts:6006  pts_time:6.006
/// lavfi.signalstats.YAVG=126.028
/// lavfi.signalstats.YDIF=1.461
/// ```
///
/// Tách thành hàm THUẦN (chuỗi vào, Vec ra) để test được không cần ffmpeg — cùng lý do
/// `parse_stats_line` ở trên tách khỏi `spawn_and_track`. Dòng không khớp khuôn thì BỎ QUA chứ
/// không lỗi: giữa các cụm ffmpeg có thể chen dòng khác, và một khung thiếu số không đáng làm
/// hỏng cả lượt quét 20 phút.
fn gop_diem_quet(stdout: &str, cua_giay: f64) -> Vec<DiemQuet> {
    let cua = if cua_giay.is_finite() {
        cua_giay.clamp(QUET_CUA_MIN, QUET_CUA_MAX)
    } else {
        QUET_CUA_MIN
    };

    // (tổng động, tổng sáng, số khung) theo chỉ số cửa. BTreeMap để kết quả ra theo thứ tự thời
    // gian mà không cần sort — danh sách này đi thẳng về frontend.
    let mut theo_cua: std::collections::BTreeMap<u64, (f64, f64, u32)> = Default::default();

    // Khung đang đọc dở: (giây, sáng, động). Chỉ chốt vào cửa khi đủ cả ba — một khung thiếu
    // YAVG/YDIF là khung bỏ, không phải khung «điểm 0» (0 giả làm lệch trung bình cả cửa).
    let mut giay: Option<f64> = None;
    let mut sang: Option<f64> = None;
    let mut dong: Option<f64> = None;

    let chot = |giay: &mut Option<f64>, sang: &mut Option<f64>, dong: &mut Option<f64>,
                    theo_cua: &mut std::collections::BTreeMap<u64, (f64, f64, u32)>| {
        if let (Some(t), Some(s), Some(d)) = (*giay, *sang, *dong) {
            if t.is_finite() && t >= 0.0 {
                let idx = (t / cua).floor() as u64;
                let o = theo_cua.entry(idx).or_insert((0.0, 0.0, 0));
                o.0 += d;
                o.1 += s;
                o.2 += 1;
            }
        }
        *giay = None;
        *sang = None;
        *dong = None;
    };

    for line in stdout.lines() {
        let line = line.trim();
        if let Some(rest) = line.strip_prefix("frame:") {
            // Cụm mới bắt đầu — chốt cụm trước đã.
            chot(&mut giay, &mut sang, &mut dong, &mut theo_cua);
            giay = stats_value(rest, "pts_time:").and_then(|v| v.parse::<f64>().ok());
        } else if let Some(v) = line.strip_prefix("lavfi.signalstats.YAVG=") {
            sang = v.trim().parse::<f64>().ok();
        } else if let Some(v) = line.strip_prefix("lavfi.signalstats.YDIF=") {
            dong = v.trim().parse::<f64>().ok();
        }
    }
    chot(&mut giay, &mut sang, &mut dong, &mut theo_cua);

    theo_cua
        .into_iter()
        .map(|(idx, (d, s, n))| DiemQuet {
            t: idx as f64 * cua,
            dong: d / f64::from(n),
            sang: s / f64::from(n),
        })
        .collect()
}

// ─────────────────────────────────────────────────────────────────────────────
// Ranh cảnh + khung đen trong CÙNG lượt decode (HM-FC-21 + HM-AI-14)
// ─────────────────────────────────────────────────────────────────────────────

/// Nhánh B của lượt quét: dò ranh cảnh (`scdet`) và khung đen (`blackdetect`) ở TỐC ĐỘ KHUNG GỐC.
///
/// VÌ SAO TÁCH NHÁNH TRƯỚC `fps` (đặc tả 04 · HM-AI-14, bác bản «thêm scdet sau fps=4»): sau `fps=4`
/// hai khung đem so cách nhau 0,25 s — lia máy hay nhảy múa thành cắt cảnh giả, và mốc bị lượng tử
/// 250 ms. Nên đồ thị là `scale → split`, nhánh A giữ NGUYÊN `fps=4,signalstats` (đo 24/09 trên hai
/// file 4K: cụm của nhánh A trùng TỪNG BYTE, kể cả dòng `frame:`, với lượt quét cũ — `scale` là hàm
/// thuần theo khung còn `fps` chọn khung theo pts, đổi thứ tự hai bước không đổi khung nào ra),
/// nhánh B đi mọi khung. Vẫn MỘT lượt decode — thứ tốn tiền thật (35–60 s cho master 20 phút 4K).
///
/// `scdet=threshold=100`: ta KHÔNG để scdet tự quyết «cắt» (ngưỡng 10 mặc định của nó bỏ sót 15/58 cắt
/// thật có điểm 4,2–9,6 trên 4 file đã dựng, và coi 10 khung của cú lia tổng hợp — điểm 10,1–18,1 — là
/// cắt; đo 24/09, ghi ở `core/ranhCanh.ts`); ta chỉ cần hai số nó in
/// cho MỌI khung (`lavfi.scd.mafd`, `lavfi.scd.score`). Quyết định sống ở TS, chạy được dưới Node.
///
/// `blackdetect=d=0.1:pix_th=0.06:pic_th=0.98`: điểm khởi đầu của đặc tả (≈ 16/255, 98 % điểm,
/// ≥ 0,1 s). Nó gắn `lavfi.black_start`/`lavfi.black_end` vào ĐÚNG khung mép, nên đi chung đường
/// `metadata=print`. Đen kéo tới hết file thì KHÔNG có `black_end` (không còn khung nào để gắn) —
/// bên đọc tự hiểu là «đen tới hết hình».
const QUET_NHANH_B: &str = "scdet=threshold=100,blackdetect=d=0.1:pix_th=0.06:pic_th=0.98";

/// argv của lượt quét. `ranh = false` ⇒ ĐÚNG TỪNG CHỮ argv cũ (cargo test canh điều đó).
///
/// Hai nhánh cùng in ra stdout, mỗi nhánh một `metadata=print` với `direct=1`. KHÔNG `direct` là
/// hỏng: mỗi filter mở MỘT AVIOContext riêng trên cùng fd 1, đệm 32 KB rồi xả — hai bộ đệm xả xen
/// nhau sẽ cắt ngang một dòng của nhau. Với `direct=1` mỗi dòng là MỘT lời `write()` (< PIPE_BUF,
/// nguyên tử), và vì cả đồ thị chạy trên một thread, cụm dòng của một khung không bao giờ bị nhánh
/// kia chen vào giữa. Giá: ~3–30 lời gọi hệ thống mỗi khung — đo không ra so với decode 4K.
fn quet_args(path: &str, ranh: bool) -> Vec<String> {
    let mut args: Vec<String> = vec![
        "-hide_banner".into(), "-loglevel".into(), "error".into(), "-stats".into(),
        "-i".into(), path.into(),
        "-an".into(), "-sn".into(), "-dn".into(),
    ];
    if ranh {
        args.push("-filter_complex".into());
        args.push(format!(
            "[0:v]scale=160:-2:flags=area,split=2[qa][qb];\
             [qa]fps={QUET_FPS},signalstats,metadata=mode=print:file=-:direct=1[qra];\
             [qb]{QUET_NHANH_B},metadata=mode=print:file=-:direct=1,nullsink"
        ));
        args.push("-map".into());
        args.push("[qra]".into());
    } else {
        args.push("-vf".into());
        args.push(format!(
            "fps={QUET_FPS},scale=160:-2:flags=area,signalstats,metadata=mode=print:file=-"
        ));
    }
    args.extend(["-f".into(), "null".into(), "-".into()]);
    args
}

/// Hai sàn để một khung được gửi về TS làm ỨNG VIÊN ranh cảnh: mafd ≥ 3 VÀ ≥ 1,5 × nền. Cả hai lỏng
/// hơn hẳn luật quyết định bên TS (mafd ≥ 4 và ≥ 3 × nền, đo 24/09) để TS còn thấy MỌI gai — kể cả
/// gai «ra khỏi đèn flash» mà luật bắt cặp flash cần. Khung dưới sàn không bao giờ là gai; gửi về
/// chỉ tốn IPC — mà đo 24/09 thì một file 4K HEVC nhiễu (iPhone) có 98 % khung mafd ≥ 2, một cảnh
/// lia liên tục 88 % khung mafd ≥ 3: không có sàn tỉ lệ thì master 2 giờ gửi ~15 MB JSON.
/// Hệ quả phải nhớ: bên TS KHÔNG hạ được `mafdToiThieu` dưới 3 hay `heSoNen` dưới 1,5 mà không
/// sửa hai hằng này.
const RANH_MAFD_UNG_VIEN: f64 = 3.0;
const RANH_TI_LE_UNG_VIEN: f64 = 1.5;
/// Nửa bề rộng cửa NỀN (giây) quanh một khung ứng viên — «mức động bình thường» của đoạn ấy.
const RANH_NEN_NUA_CUA_GIAY: f64 = 1.0;

/// Một khung ứng viên của nhánh B — số THÔ, quyết định ở `core/ranhCanh.ts`.
#[derive(Clone, Serialize, PartialEq, Debug)]
pub struct KhungCanh {
    /// pts_time của khung, giây trong file nguồn.
    pub t: f64,
    /// `lavfi.scd.mafd` — chênh lệch tuyệt đối trung bình với khung TRƯỚC (0..100).
    pub mafd: f64,
    /// `lavfi.scd.score` — `min(mafd, |mafd − mafd trước|)` của scdet (0..100).
    pub diem: f64,
    /// Trung vị mafd trong ±`RANH_NEN_NUA_CUA_GIAY` quanh khung, TRỪ khung trước nó và ba khung sau
    /// (chỗ gai của chính nó và gai «ra khỏi flash» đứng) — nền để TS so tỉ lệ. 0 khi không có
    /// khung nào khác trong cửa.
    pub nen: f64,
}

/// Kết quả nhánh B của MỘT file.
#[derive(Clone, Serialize, PartialEq, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct RanhCanhTho {
    /// Khung vượt hai sàn ứng viên (`RANH_MAFD_UNG_VIEN`, `RANH_TI_LE_UNG_VIEN`), theo thời gian.
    pub khung: Vec<KhungCanh>,
    /// Giây bắt đầu mỗi đoạn đen (`lavfi.black_start`), theo thứ tự.
    pub den_vao: Vec<f64>,
    /// Giây kết thúc mỗi đoạn đen (`lavfi.black_end`). Ngắn hơn `den_vao` một phần tử khi đen kéo
    /// tới hết file.
    pub den_ra: Vec<f64>,
    /// Số khung nhánh B đã đọc — mẫu số: 0 nghĩa là nhánh B không chạy, không phải «không có cảnh».
    pub so_khung: u32,
    /// Giây «hết hình»: pts khung cuối + một bước khung (bước của hai khung cuối).
    pub het_giay: f64,
}

/// Kết quả lượt quét: cửa chuyển động (nhánh A, như cũ) + ranh cảnh khi được xin.
#[derive(Clone, Serialize, PartialEq, Debug)]
pub struct KetQuaQuet {
    pub cua: Vec<DiemQuet>,
    pub ranh: Option<RanhCanhTho>,
}

/// Gom cụm của nhánh B (cụm mang `lavfi.scd.mafd`) thành `RanhCanhTho`. THUẦN — cargo test chạy nó
/// trên stdout thật của ffmpeg lẫn chuỗi tay.
///
/// Cụm nhánh A (signalstats) đi qua đây bị bỏ vì không có `lavfi.scd.mafd`; dòng lạ chen giữa bị
/// bỏ qua, như `gop_diem_quet`.
fn gop_ranh_canh(stdout: &str) -> RanhCanhTho {
    let mut t: Vec<f64> = Vec::new();
    let mut m: Vec<f64> = Vec::new();
    let mut s: Vec<f64> = Vec::new();
    let mut den_vao: Vec<f64> = Vec::new();
    let mut den_ra: Vec<f64> = Vec::new();

    // Cụm đang đọc: (giây, mafd, score, black_start, black_end).
    let mut giay: Option<f64> = None;
    let mut mafd: Option<f64> = None;
    let mut diem: Option<f64> = None;
    let mut bs: Option<f64> = None;
    let mut be: Option<f64> = None;
    let mut chot = |giay: &mut Option<f64>, mafd: &mut Option<f64>, diem: &mut Option<f64>,
                    bs: &mut Option<f64>, be: &mut Option<f64>| {
        if let (Some(tt), Some(mm)) = (*giay, *mafd) {
            if tt.is_finite() && tt >= 0.0 && mm.is_finite() {
                t.push(tt);
                m.push(mm);
                s.push(diem.filter(|v| v.is_finite()).unwrap_or(0.0));
                // Mép đen chỉ tin khi nằm trong cụm của nhánh B (cụm có mafd) — cùng lẽ bỏ rác.
                if let Some(v) = bs.filter(|v| v.is_finite()) {
                    den_vao.push(v);
                }
                if let Some(v) = be.filter(|v| v.is_finite()) {
                    den_ra.push(v);
                }
            }
        }
        *giay = None;
        *mafd = None;
        *diem = None;
        *bs = None;
        *be = None;
    };

    for line in stdout.lines() {
        let line = line.trim();
        if let Some(rest) = line.strip_prefix("frame:") {
            chot(&mut giay, &mut mafd, &mut diem, &mut bs, &mut be);
            giay = stats_value(rest, "pts_time:").and_then(|v| v.parse::<f64>().ok());
        } else if let Some(v) = line.strip_prefix("lavfi.scd.mafd=") {
            mafd = v.trim().parse::<f64>().ok();
        } else if let Some(v) = line.strip_prefix("lavfi.scd.score=") {
            diem = v.trim().parse::<f64>().ok();
        } else if let Some(v) = line.strip_prefix("lavfi.black_start=") {
            bs = v.trim().parse::<f64>().ok();
        } else if let Some(v) = line.strip_prefix("lavfi.black_end=") {
            be = v.trim().parse::<f64>().ok();
        }
    }
    chot(&mut giay, &mut mafd, &mut diem, &mut bs, &mut be);

    let n = t.len();
    let het_giay = match n {
        0 => 0.0,
        1 => t[0],
        _ => t[n - 1] + (t[n - 1] - t[n - 2]).max(0.0),
    };

    // Nền: trung vị trong cửa trượt. Hai con trỏ trên mảng đã theo thời gian ⇒ O(n·cửa).
    let mut khung = Vec::new();
    let mut dau = 0usize;
    let mut cuoi = 0usize;
    let mut tam: Vec<f64> = Vec::new();
    for i in 0..n {
        while dau < n && t[dau] < t[i] - RANH_NEN_NUA_CUA_GIAY {
            dau += 1;
        }
        while cuoi < n && t[cuoi] <= t[i] + RANH_NEN_NUA_CUA_GIAY {
            cuoi += 1;
        }
        if m[i] < RANH_MAFD_UNG_VIEN {
            continue;
        }
        tam.clear();
        tam.extend((dau..cuoi).filter(|&j| j + 1 < i || j > i + 3).map(|j| m[j]));
        let nen = if tam.is_empty() {
            0.0
        } else {
            let giua = tam.len() / 2;
            let (_, v, _) = tam.select_nth_unstable_by(giua, |a, b| a.total_cmp(b));
            *v
        };
        if m[i] < RANH_TI_LE_UNG_VIEN * nen {
            continue;
        }
        khung.push(KhungCanh { t: t[i], mafd: m[i], diem: s[i], nen });
    }

    RanhCanhTho {
        khung,
        den_vao,
        den_ra,
        so_khung: u32::try_from(n).unwrap_or(u32::MAX),
        het_giay,
    }
}

/// Chạy ffmpeg quét một file: signalstats trên dòng đã hạ khung + hạ cỡ, KHÔNG ghi gì ra đĩa.
///
/// Cùng khung sườn với `spawn_and_track` nhưng không dùng lại được nó: bên kia đo «file ra có
/// thật không» (metadata đầu ra là phép nghiệm thu), còn ở đây đầu ra là `-f null -` — không có
/// file nào để đo, và thứ cần gom là STDOUT (metadata=print) chứ không phải cỡ file. Hệ quả dễ
/// chịu: huỷ giữa chừng không có gì phải dọn, vì lượt quét không tạo ra một byte nào trên đĩa.
///
/// `register`/`reclaim` nói cùng thứ tiếng với sổ `Running`, nên `cancel_cut` giết được lượt quét
/// y như giết một lượt cắt — không thêm lệnh huỷ riêng, không thêm sổ riêng.
fn quet_blocking(
    path: &str,
    cua_giay: f64,
    ranh: bool,
    mut on_progress: impl FnMut(u64, Option<String>),
    register: impl FnOnce(Child) -> Result<(), String>,
    reclaim: impl FnOnce() -> Result<Child, String>,
) -> Result<KetQuaQuet, String> {
    let ffmpeg = find_binary("ffmpeg")
        .ok_or_else(|| "ffmpeg not found. Install FFmpeg and make sure it is on your PATH.".to_string())?;

    // `-loglevel error -stats` là đúng bộ cờ `buildCutArgs` dùng — bộ đã chứng minh dòng `time=`
    // vẫn ra khi stderr là pipe. `fps` đứng TRƯỚC `scale` để khung bị bỏ không tốn công thu nhỏ;
    // `scale=160` vì signalstats đo TƯƠNG ĐỐI giữa các cửa của cùng một file — độ phân giải chỉ
    // cần đủ để «có người đang múa» khác «phông đứng im», không cần đủ để in ảnh.
    let args = quet_args(path, ranh);

    let mut child = lenh_nhom(ffmpeg)
        .args(&args)
        .stdin(Stdio::null())
        // metadata=print:file=- đổ về stdout; stats (tiến độ) và lỗi về stderr — hai dòng tách
        // sẵn, không phải gỡ nhau ra như một số tool trộn chung.
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("Could not start ffmpeg: {e}"))?;

    // Stdout RÚT TRÊN THREAD RIÊNG, y lý do của `run_capture_within`: master 20 phút in ~5 MB
    // metadata, đầy pipe 64 KB là ffmpeg đứng chờ mình trong khi mình đứng chờ stderr — deadlock
    // kinh điển của hai pipe một thread.
    let out_reader = std::thread::spawn({
        let stdout = child.stdout.take();
        move || drain(stdout)
    });
    let stderr = child.stderr.take();
    // SỔ TIẾN TRÌNH TRÊN ĐĨA (HM-KT-25) — app sập giữa lượt quét thì ffmpeg quét tiếp tới hết
    // băng; vé giữ tới cuối hàm. Xem đầu `so_nhom.rs`.
    let _ve = crate::so_nhom::ghi(&child, "quet-chuyen-dong", path);
    register(child)?;

    // Đọc stderr NGAY TẠI ĐÂY cho tiến độ — stats ngăn bằng \r, xem `spawn_and_track`.
    let mut tail = String::new();
    if let Some(stderr) = stderr {
        let mut reader = BufReader::new(stderr);
        let mut buffer = Vec::new();
        loop {
            buffer.clear();
            let read = reader
                .read_until(b'\r', &mut buffer)
                .map_err(|e| format!("Could not read ffmpeg output: {e}"))?;
            if read == 0 {
                break;
            }
            let chunk = String::from_utf8_lossy(&buffer);
            for line in chunk.split(['\r', '\n']) {
                if line.trim().is_empty() {
                    continue;
                }
                if line.contains("time=") {
                    let (time_us, speed) = parse_stats_line(line);
                    if let Some(us) = time_us {
                        on_progress(us, speed);
                    }
                } else {
                    tail.push_str(line.trim());
                    tail.push('\n');
                    if tail.len() > 2000 {
                        tail = tail.split_off(tail.len() - 2000);
                    }
                }
            }
        }
    }

    // Huỷ rút child khỏi sổ ⇒ `reclaim` trượt — trả lỗi thẳng, KHÔNG có file dở nào phải dọn
    // (khác `spawn_and_track`, và đó là điều nghiệm thu «huỷ không để lại rác» dựa vào).
    let mut child = reclaim()?;
    let status = child
        .wait()
        .map_err(|e| format!("ffmpeg did not finish: {e}"))?;
    let stdout = out_reader.join().unwrap_or_default();

    if !status.success() {
        return Err(failure_reason(&tail, status.to_string()));
    }

    let diem = gop_diem_quet(&stdout, cua_giay);
    if diem.is_empty() {
        // Exit 0 mà không một khung nào đo được: file không có video (nhạc thuần) hay filter bị
        // nuốt — nói thẳng thay vì trả một danh sách rỗng cho frontend hiểu là «phim đứng im».
        return Err("The scan read no video frames from this file.".to_string());
    }
    // Nhánh B chỉ có khi được xin — và khi được xin thì cụm của nó CÓ trong cùng stdout (xem
    // `quet_args`): `gop_diem_quet` bỏ qua các cụm ấy vì chúng không mang YAVG/YDIF.
    let ranh = ranh.then(|| gop_ranh_canh(&stdout));
    Ok(KetQuaQuet { cua: diem, ranh })
}

/// Quét chuyển động + độ sáng của MỘT file nguồn, theo cửa sổ `cua_giay` giây.
///
/// Cùng dàn giáo với `run_cut`, cùng lý do từng dòng: chạy trên blocking pool (một lượt quét là
/// 35–60 s đọc stderr + wait), đăng ký vào cùng sổ `Running` (nên `cancel_cut(task_id)` giết
/// được nó và `kill_all` lúc thoát app không bỏ sót nó), dọn bia mộ trước khi chạy (cùng task_id
/// thử lại không bị giết oan), và emit `cut-progress` — frontend đã có sẵn tai nghe sự kiện này.
#[tauri::command]
pub async fn quet_chuyen_dong(
    app: AppHandle,
    running: State<'_, Running>,
    task_id: String,
    path: String,
    cua_giay: f64,
) -> Result<Vec<DiemQuet>, String> {
    chay_quet(app, running.nhan_ban(), task_id, path, cua_giay, false)
        .await
        .map(|kq| kq.cua)
}

/// Quét chuyển động + RANH CẢNH + KHUNG ĐEN của một file trong CÙNG một lượt decode (HM-FC-21 +
/// HM-AI-14). Lệnh riêng chứ không thêm cờ vào `quet_chuyen_dong` để hình dạng kết quả của lệnh cũ
/// giữ nguyên (mảng cửa) cho mọi người gọi cũ; cùng sổ `Running`, cùng `cut-progress`, cùng
/// `cancel_cut` — xem `chay_quet`.
#[tauri::command]
pub async fn quet_ranh_canh(
    app: AppHandle,
    running: State<'_, Running>,
    task_id: String,
    path: String,
    cua_giay: f64,
) -> Result<KetQuaQuet, String> {
    chay_quet(app, running.nhan_ban(), task_id, path, cua_giay, true).await
}

/// Dàn giáo chung của hai lệnh quét — chép nguyên nghi thức sổ `Running` của `run_cut`.
async fn chay_quet(
    app: AppHandle,
    running: Running,
    task_id: String,
    path: String,
    cua_giay: f64,
    ranh: bool,
) -> Result<KetQuaQuet, String> {
    let progress_id = task_id.clone();
    let so = running.nhan_ban();
    so.xoa_mo(&task_id);

    tauri::async_runtime::spawn_blocking(move || {
        quet_blocking(
            &path,
            cua_giay,
            ranh,
            |out_microseconds, speed| {
                let _ = app.emit(
                    "cut-progress",
                    Progress {
                        task_id: progress_id.clone(),
                        out_microseconds,
                        speed,
                    },
                );
            },
            // Nghi thức sổ (tra mộ/cờ đóng-sổ + đăng ký trong MỘT khoá; thu hồi) là của `Running` —
            // một bản, không chép (trước đó ba lệnh mang ba bản chép tay của `dang_ky`).
            |child| so.dang_ky(&task_id, child),
            || so.thu_hoi(&task_id),
        )
    })
    .await
    .map_err(|e| format!("The scan could not be started: {e}"))?
}


// ─────────────────────────────────────────────────────────────────────────────
// Tests
// ─────────────────────────────────────────────────────────────────────────────

#[cfg(test)]
mod tests {
    use super::*;

    /// Argv khám nguồn / dò keyframe là argv app THẬT chạy (không có bản TS). Ghim vào fixture
    /// chung `scripts/cut/fixtures/argv_cases.json` › `probeArgs` — cùng fixture mà các gate
    /// ffprobe thật (`scripts/cut/ffprobe-gate.ts`) đối chiếu, nên hai phía đo vào MỘT kỳ vọng.
    #[test]
    fn argv_probe_va_keyframe_khop_fixture() {
        let fixture: serde_json::Value =
            serde_json::from_str(include_str!("../../scripts/cut/fixtures/argv_cases.json"))
                .expect("fixture argv_cases.json đọc được");
        let muc = &fixture["probeArgs"];
        let chuoi = |v: &serde_json::Value| -> Vec<String> {
            v.as_array()
                .expect("expectedArgv là mảng")
                .iter()
                .map(|x| x.as_str().expect("phần tử argv là chuỗi").to_string())
                .collect()
        };

        let probe = &muc["probe"];
        let duong = probe["path"].as_str().unwrap().to_string();
        assert_eq!(probe_argv(duong), chuoi(&probe["expectedArgv"]));

        let kf = &muc["keyframes"];
        let duong = kf["path"].as_str().unwrap().to_string();
        let tu = kf["windowStart"].as_f64().unwrap();
        let dai = kf["windowLength"].as_f64().unwrap();
        let argv = keyframes_argv(duong, tu, dai);
        assert_eq!(argv, chuoi(&kf["expectedArgv"]));
        assert!(argv.windows(2).any(|w| w[0] == "-skip_frame" && w[1] == "nokey"));

        // Cửa sổ lùi quá đầu file bị kẹp về 0 — `-read_intervals` âm là ffprobe từ chối.
        let am = keyframes_argv("/x.mp4".into(), -3.0, 6.0);
        assert!(am.contains(&"0.000%+6.000".to_string()), "{am:?}");
    }

    /// Lượt «đích null» (`-f null -`) — đường đo chống rung. Trước 04/09 `spawn_and_track` lấy
    /// dấu gạch làm đường file ra, `metadata("-")` trượt và mọi clip bật chống rung hỏng ngay ở
    /// lượt đo. Phép này chạy ffmpeg THẬT (bỏ qua nếu máy không có) với nguồn lavfi 0,2 s.
    #[test]
    fn luot_dich_null_khong_bi_bao_chua_ghi_file() {
        if find_binary("ffmpeg").is_none() {
            eprintln!("bỏ qua: máy không có ffmpeg");
            return;
        }
        let giu: std::cell::RefCell<Option<Child>> = std::cell::RefCell::new(None);
        let args: Vec<String> = [
            "-y", "-hide_banner", "-loglevel", "error", "-stats",
            "-f", "lavfi", "-i", "testsrc=duration=0.2:size=32x32:rate=10",
            "-f", "null", "-",
        ]
        .iter()
        .map(|s| s.to_string())
        .collect();
        let ket = spawn_and_track(
            &args,
            |_, _| {},
            |c| {
                *giu.borrow_mut() = Some(c);
                Ok(())
            },
            || giu.borrow_mut().take().ok_or_else(|| "mất child".to_string()),
        );
        assert_eq!(ket, Ok(0), "đích null phải trả Ok(0), không phải «Output file was not written»");
    }

    /// KHO LUT: nhánh nào KHÔNG có thật thì phải bị bỏ qua, không phải trả về.
    ///
    /// Đây là luật duy nhất của `lut_root` mà gõ sai được mà vẫn biên dịch xanh — và hậu quả của
    /// nó là `lut3d=file=<đường không có>` giết cả clip lúc render trên máy khách. Ba ứng viên
    /// theo đúng hình dạng thật (đè tay · Resources/luts · repo), hai cái đầu KHÔNG tồn tại.
    #[test]
    fn kho_lut_bo_qua_ung_vien_khong_co_that() {
        let san = std::env::temp_dir().join(format!("sky-lut-root-test-{}", std::process::id()));
        let that = san.join("vendor").join("luts");
        std::fs::create_dir_all(&that).expect("dựng được sân tạm");

        let chon = ung_vien_co_that(vec![
            san.join("khong-he-ton-tai"),
            san.join("Resources").join("luts"),
            that.clone(),
        ]);
        assert_eq!(chon.as_deref(), Some(that.as_path()));

        // Đối chứng âm: không ứng viên nào có thật ⇒ None, KHÔNG phải cái đầu tiên.
        let khong = ung_vien_co_that(vec![san.join("a"), san.join("b")]);
        assert_eq!(khong, None);

        // Và một FILE không phải một kho: `is_dir` chứ không phải `exists` (một `luts` là file
        // rác thì `resource_dir` vẫn trả nó, rồi ffmpeg mới chết ở tận lúc render).
        let la_file = san.join("luts-la-file");
        std::fs::write(&la_file, b"khong phai thu muc").expect("ghi được file");
        assert_eq!(ung_vien_co_that(vec![la_file]), None);

        let _ = std::fs::remove_dir_all(&san);
    }

    /// KHO LUT · nhánh 3 (dev): `CARGO_MANIFEST_DIR` lên hai bậc PHẢI ra kho thật của repo này.
    ///
    /// Đây là phép đo, không phải phép đoán: nếu ai đó dời `src-tauri/` xuống sâu một bậc thì số
    /// `.parent()` phải đổi theo, và không có gì khác báo — `lut_root` vẫn biên dịch xanh rồi im
    /// lặng rơi xuống `None`, tức Fast Cut lại mất gốc kho đúng như trước lượt sửa 31/08.
    #[test]
    fn kho_lut_nhanh_dev_tro_dung_vendor_luts_cua_repo_nay() {
        let repo = Path::new(env!("CARGO_MANIFEST_DIR"))
            .parent()
            .and_then(Path::parent)
            .expect("crate nằm sâu ít nhất hai bậc trong repo");
        let kho = repo.join("vendor").join("luts");
        assert!(kho.is_dir(), "không thấy kho LUT ở {}", kho.display());
        assert!(
            kho.join("seoul").join("After Hours 01.cube").is_file(),
            "kho có đó nhưng không có `.cube` nào quen mặt — nhánh 3 sẽ trả một thư mục rỗng"
        );
    }

    /// FFmpeg's stats line is the only source of progress, so misreading it means a bar that never
    /// moves through a multi-hour batch.
    #[test]
    fn reads_time_and_speed_from_a_stats_line() {
        let line = "frame=  240 fps=0.0 q=-1.0 size=    2048kB time=00:00:08.00 bitrate=2097.2kbits/s speed=  16x";
        let (time_us, speed) = parse_stats_line(line);
        assert_eq!(time_us, Some(8_000_000));
        assert_eq!(speed.as_deref(), Some("16x"));
    }

    /// Hours matter: a 65-minute master crosses the hour mark, and a parser that ignored the field
    /// would report the batch as stuck at 0% for the last five minutes.
    #[test]
    fn handles_hours_and_fractional_seconds() {
        assert_eq!(parse_timecode_us("01:05:30.25"), Some(3_930_250_000));
        assert_eq!(parse_timecode_us("00:00:00.00"), Some(0));
    }

    /// V7: khuôn `metadata=print:file=-` thật của signalstats — hai khung cửa 0, một khung cửa 1
    /// (cửa 2 s), trung bình từng cửa phải đúng số học, không phải «gần đúng».
    #[test]
    fn quet_gop_dung_cua_va_dung_trung_binh() {
        let stdout = "\
frame:0    pts:0     pts_time:0
lavfi.signalstats.YMIN=16
lavfi.signalstats.YAVG=100.0
lavfi.signalstats.YDIF=0.0
frame:1    pts:250   pts_time:0.25
lavfi.signalstats.YAVG=110.0
lavfi.signalstats.YDIF=3.0
frame:2    pts:2250  pts_time:2.25
lavfi.signalstats.YAVG=50.0
lavfi.signalstats.YDIF=9.0
";
        let diem = gop_diem_quet(stdout, 2.0);
        assert_eq!(diem.len(), 2);
        assert_eq!(diem[0].t, 0.0);
        assert!((diem[0].sang - 105.0).abs() < 1e-9, "sáng cửa 0: {}", diem[0].sang);
        assert!((diem[0].dong - 1.5).abs() < 1e-9, "động cửa 0: {}", diem[0].dong);
        assert_eq!(diem[1].t, 2.0);
        assert!((diem[1].sang - 50.0).abs() < 1e-9);
        assert!((diem[1].dong - 9.0).abs() < 1e-9);
    }

    /// V7: khung thiếu số bị BỎ chứ không thành «điểm 0 giả», dòng lạ chen giữa không phá cụm,
    /// và đầu vào rác cho ra danh sách rỗng (đối chứng — nếu parser «đoán» ra cửa từ rác thì mọi
    /// phép trên vô nghĩa).
    #[test]
    fn quet_bo_khung_thieu_va_tu_choi_rac() {
        let stdout = "\
frame:0    pts:0     pts_time:0
lavfi.signalstats.YAVG=100.0
[warning] something unrelated
frame:1    pts:250   pts_time:0.25
lavfi.signalstats.YAVG=200.0
lavfi.signalstats.YDIF=4.0
";
        // Khung 0 thiếu YDIF ⇒ chỉ khung 1 được tính; trung bình cửa là số của riêng nó.
        let diem = gop_diem_quet(stdout, 2.0);
        assert_eq!(diem.len(), 1);
        assert!((diem[0].sang - 200.0).abs() < 1e-9);
        assert!((diem[0].dong - 4.0).abs() < 1e-9);

        assert!(gop_diem_quet("", 2.0).is_empty());
        assert!(gop_diem_quet("no frames here\njust noise\n", 2.0).is_empty());
        // cua_giay rác không được làm chia-cho-0: kẹp về sàn, vẫn ra một cửa.
        assert_eq!(gop_diem_quet(stdout, 0.0).len(), 1);
        assert_eq!(gop_diem_quet(stdout, f64::NAN).len(), 1);
    }

    /// V7, chạy ffmpeg THẬT: chuỗi filter `fps→scale→signalstats→metadata` phải sống với chính
    /// binary đang ship — một chữ sai trong filter chỉ lộ lúc chạy, unit test chuỗi không thấy.
    /// Kiểm cả ba lời hứa của lệnh: có cửa sổ, có chuyển động đo được (testsrc là hình ĐỘNG),
    /// và huỷ (reclaim trượt) trả đúng lỗi thay vì nuốt.
    #[test]
    fn quet_a_real_clip_yields_windows_and_a_cancel_is_an_error() {
        if find_binary("ffmpeg").is_none() {
            eprintln!("skipped: no ffmpeg on this machine");
            return;
        }
        let dir = std::env::temp_dir().join("scene-splitter-quet-test");
        let _ = std::fs::create_dir_all(&dir);
        let Some(source) = make_source(&dir) else {
            eprintln!("skipped: could not make a test clip");
            return;
        };
        let path = source.to_str().unwrap().to_string();

        let slot: Mutex<Option<Child>> = Mutex::new(None);
        let diem = quet_blocking(
            &path,
            2.0,
            false,
            |_us, _speed| {},
            |child| {
                *slot.lock().unwrap() = Some(child);
                Ok(())
            },
            || slot.lock().unwrap().take().ok_or_else(|| "gone".to_string()),
        )
        .expect("scan should succeed on a real clip");
        assert!(diem.ranh.is_none(), "không xin nhánh ranh cảnh thì không được có nó");
        let diem = diem.cua;
        // Clip 6 s, cửa 2 s ⇒ 3 cửa; testsrc có đồng hồ chạy nên YDIF của cửa sau khung đầu > 0.
        assert_eq!(diem.len(), 3);
        assert!(diem.iter().skip(1).all(|d| d.dong > 0.0), "testsrc phải có chuyển động đo được");
        assert!(diem.iter().all(|d| d.sang > 0.0 && d.sang < 255.0));

        // Huỷ: child bị rút khỏi sổ trước khi reclaim ⇒ lệnh trả lỗi «Cancelled», không trả kết quả.
        let cancelled = quet_blocking(
            &path,
            2.0,
            false,
            |_us, _speed| {},
            |mut child| {
                let _ = child.kill();
                let _ = child.wait();
                Ok(())
            },
            || Err("Cancelled".to_string()),
        );
        assert_eq!(cancelled.unwrap_err(), "Cancelled");

        let _ = std::fs::remove_dir_all(&dir);
    }

    /// HM-FC-21/HM-AI-14 · IDENTITY: không xin ranh cảnh thì argv quét y TỪNG CHỮ bản cũ (V7).
    #[test]
    fn quet_args_khong_ranh_trung_argv_cu() {
        let cu: Vec<String> = [
            "-hide_banner", "-loglevel", "error", "-stats",
            "-i", "/a b/c.mp4",
            "-an", "-sn", "-dn",
            "-vf", "fps=4,scale=160:-2:flags=area,signalstats,metadata=mode=print:file=-",
            "-f", "null", "-",
        ]
        .iter()
        .map(|s| s.to_string())
        .collect();
        assert_eq!(quet_args("/a b/c.mp4", false), cu);
        // Có ranh: tách nhánh SAU scale, TRƯỚC fps; nhánh A giữ signalstats ở 4 khung/giây.
        let moi = quet_args("/a b/c.mp4", true).join(" ");
        assert!(moi.contains("split=2[qa][qb]"), "{moi}");
        assert!(moi.contains("[qa]fps=4,signalstats"), "{moi}");
        assert!(moi.contains("[qb]scdet="), "{moi}");
        assert!(!moi.contains("fps=4,scdet") && !moi.contains("fps=4,scale"), "scdet không được sau fps: {moi}");
        assert!(moi.matches("direct=1").count() == 2, "hai nhánh cùng stdout phải direct=1: {moi}");
    }

    /// HM-FC-21/HM-AI-14: gom cụm nhánh B, bỏ cụm nhánh A, đọc mép đen, tính nền trừ gai.
    #[test]
    fn quet_ranh_gop_cum_b_bo_cum_a_va_tinh_nen() {
        let mut text = String::new();
        // Cụm nhánh A chen giữa — phải bị bỏ (không mafd).
        text.push_str("frame:0    pts:0     pts_time:0\nlavfi.signalstats.YAVG=100\nlavfi.signalstats.YDIF=1\n");
        // 25 khung/giây, mafd nền 0,5, một gai 30 ở khung 10 (t = 0,4), đen từ khung 20 tới hết.
        for i in 0..40u32 {
            let t = f64::from(i) * 0.04;
            let mafd = if i == 10 { 30.0 } else { 0.5 };
            text.push_str(&format!("frame:{i}   pts:{i}   pts_time:{t}\nlavfi.scd.mafd={mafd:.3}\nlavfi.scd.score={:.3}\n", if i == 10 { 29.5 } else { 0.0 }));
            if i == 20 {
                text.push_str("lavfi.black_start=0.8\n");
            }
        }
        // Mép đen trong một cụm KHÔNG phải nhánh B (không mafd) ⇒ bỏ; dòng rác chen giữa ⇒ bỏ qua.
        text.push_str("[warning] rác chen giữa\nframe:99   pts:99   pts_time:5\nlavfi.signalstats.YAVG=1\nlavfi.black_end=9\n");
        let r = gop_ranh_canh(&text);
        assert_eq!(r.so_khung, 40);
        assert_eq!(r.khung.len(), 1, "chỉ khung gai vượt sàn {RANH_MAFD_UNG_VIEN}: {:?}", r.khung);
        let k = &r.khung[0];
        assert!((k.t - 0.4).abs() < 1e-9 && (k.mafd - 30.0).abs() < 1e-9 && (k.diem - 29.5).abs() < 1e-9);
        assert!((k.nen - 0.5).abs() < 1e-9, "nền phải là mức thường, không lẫn gai: {}", k.nen);
        // Đen kéo tới hết: có vào, KHÔNG có ra — và mép rác ngoài cụm không được nhận.
        assert_eq!(r.den_vao, vec![0.8]);
        assert!(r.den_ra.is_empty(), "{:?}", r.den_ra);
        assert!((r.het_giay - 1.6).abs() < 1e-9, "hết hình = khung cuối + một bước: {}", r.het_giay);
        // Rác ⇒ rỗng, mẫu số 0.
        let rong = gop_ranh_canh("no frames\n");
        assert_eq!(rong.so_khung, 0);
        assert!(rong.khung.is_empty());
    }

    /// Dựng một clip lavfi nhỏ bằng ffmpeg đang ship. `None` khi không có ffmpeg / dựng hỏng.
    fn make_lavfi(dir: &std::path::Path, ten: &str, graph: &str) -> Option<std::path::PathBuf> {
        let ffmpeg = find_binary("ffmpeg")?;
        let path = dir.join(format!("{ten}.mp4"));
        let ok = command(ffmpeg)
            .args([
                "-y", "-hide_banner", "-loglevel", "error",
                "-f", "lavfi", "-i", graph,
                "-c:v", "libx264", "-preset", "ultrafast", "-g", "250", "-pix_fmt", "yuv420p",
                path.to_str()?,
            ])
            .status()
            .ok()?;
        ok.success().then_some(path)
    }

    fn quet_that(path: &str, ranh: bool) -> Result<KetQuaQuet, String> {
        let slot: Mutex<Option<Child>> = Mutex::new(None);
        quet_blocking(
            path,
            2.0,
            ranh,
            |_us, _speed| {},
            |child| {
                *slot.lock().unwrap() = Some(child);
                Ok(())
            },
            || slot.lock().unwrap().take().ok_or_else(|| "gone".to_string()),
        )
    }

    /// HM-FC-21/HM-AI-14, chạy ffmpeg THẬT trên lavfi — bốn clip mà gate TS `check:cut:quetcanh` đọc:
    ///   · `canh`  : testsrc2 3 s │ đen 1 s │ mandelbrot 3 s ┃cắt┃ smptehdbars 2 s │ đen 0,5 s (tới hết)
    ///   · `lien`  : testsrc2 liền 6 s — đối chứng: không cảnh nào
    ///   · `flash` : testsrc2 8 s, đèn flash 1 · 2 · 3 khung — không phải cắt cảnh
    ///   · `lia`   : cửa 320×240 lia nhanh trên nền testsrc2 1280×720 — không phải cắt cảnh
    /// Có biến môi trường `SKY_QUETCANH_RA` thì ghi `<ten>.json` vào đó cho gate TS (một dữ liệu,
    /// hai phía — cùng khuôn fixture của `noilai`).
    #[test]
    fn quet_ranh_canh_lavfi_that() {
        if find_binary("ffmpeg").is_none() {
            eprintln!("skipped: no ffmpeg on this machine");
            return;
        }
        let dir = std::env::temp_dir().join("sky-quet-ranh-canh-test");
        let _ = std::fs::create_dir_all(&dir);
        let clips: [(&str, &str); 4] = [
            (
                "canh",
                "testsrc2=s=320x240:r=25:d=3[a];color=c=black:s=320x240:r=25:d=1[b];\
                 mandelbrot=s=320x240:r=25,trim=duration=3,setpts=PTS-STARTPTS[c];\
                 smptehdbars=s=320x240:r=25:d=2[d];color=c=black:s=320x240:r=25:d=0.5[e];\
                 [a][b][c][d][e]concat=n=5:v=1:a=0,format=yuv420p",
            ),
            ("lien", "testsrc2=s=320x240:r=25:d=6,format=yuv420p"),
            (
                "flash",
                "testsrc2=s=320x240:r=25:d=8,eq=brightness=0.6:enable='eq(n,50)+between(n,100,101)+between(n,150,152)',format=yuv420p",
            ),
            (
                "lia",
                "testsrc2=s=1280x720:r=25:d=6,crop=320:240:x='(1+sin(t*6))*460':y='(1+cos(t*9))*230',format=yuv420p",
            ),
        ];
        let ra = std::env::var("SKY_QUETCANH_RA").ok();
        for (ten, graph) in clips {
            let Some(source) = make_lavfi(&dir, ten, graph) else {
                panic!("không dựng được clip lavfi «{ten}» bằng ffmpeg đang ship");
            };
            let path = source.to_str().unwrap().to_string();
            let cu = quet_that(&path, false).expect("quét cũ");
            let moi = quet_that(&path, true).expect("quét có ranh");
            // IDENTITY nhánh A: thêm nhánh B không đổi một cửa nào của điểm chuyển động.
            assert_eq!(moi.cua, cu.cua, "«{ten}»: nhánh A phải trùng lượt quét cũ");
            let ranh = moi.ranh.clone().expect("xin ranh thì phải có");
            assert!(ranh.so_khung > 100, "«{ten}»: nhánh B phải đi MỌI khung (25/s), đọc {}", ranh.so_khung);
            if ten == "canh" {
                assert_eq!(ranh.den_vao.len(), 2, "«canh»: hai đoạn đen {:?}", ranh.den_vao);
                assert!((ranh.den_vao[0] - 3.0).abs() < 0.05 && (ranh.den_ra[0] - 4.0).abs() < 0.05, "{ranh:?}");
                assert!((ranh.den_vao[1] - 9.0).abs() < 0.05 && ranh.den_ra.len() == 1, "đen tới hết: {ranh:?}");
                assert!((ranh.het_giay - 9.5).abs() < 0.05, "hết hình {}", ranh.het_giay);
                let cat = ranh.khung.iter().find(|k| (k.t - 7.0).abs() < 0.05).expect("gai ở 7,0 s");
                assert!(cat.mafd > 10.0 && cat.diem > 10.0 && cat.nen < cat.mafd / 3.0, "{cat:?}");
            }
            if let Some(ra) = &ra {
                let json = serde_json::to_string(&moi).unwrap();
                std::fs::write(std::path::Path::new(ra).join(format!("{ten}.json")), json).unwrap();
            }
        }
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// ĐO TAY (không chạy mặc định): quét RANH CẢNH các file thật liệt kê trong `SKY_QUETCANH_FILES`
    /// (mỗi dòng một đường) rồi ghi `<số thứ tự>.json` + `mau.tsv` (đường · giây quét) vào
    /// `SKY_QUETCANH_RA`. Là cửa để đo precision/recall trên băng cưới thật có CSV làm đáp án:
    /// chạy `cargo test --lib quet_ranh_canh_do_file_that -- --ignored` rồi chấm các JSON ấy bằng CHÍNH
    /// `goiYTuRanh` của `core/ranhCanh.ts`.
    #[test]
    #[ignore]
    fn quet_ranh_canh_do_file_that() {
        let (Ok(ds), Ok(ra)) = (std::env::var("SKY_QUETCANH_FILES"), std::env::var("SKY_QUETCANH_RA")) else {
            eprintln!("skipped: cần SKY_QUETCANH_FILES + SKY_QUETCANH_RA");
            return;
        };
        let mut bang = String::new();
        for (i, path) in ds.lines().map(str::trim).filter(|l| !l.is_empty()).enumerate() {
            let dau = std::time::Instant::now();
            let kq = quet_that(path, true).unwrap_or_else(|e| panic!("{path}: {e}"));
            let giay = dau.elapsed().as_secs_f64();
            std::fs::write(
                std::path::Path::new(&ra).join(format!("{i}.json")),
                serde_json::to_string(&kq).unwrap(),
            )
            .unwrap();
            bang.push_str(&format!("{i}\t{path}\t{giay:.3}\n"));
        }
        std::fs::write(std::path::Path::new(&ra).join("mau.tsv"), bang).unwrap();
    }

    /// FFmpeg emits `time=-577014:32:22.77` before the first frame lands. Returning `None` keeps
    /// that out of the progress bar instead of showing a nonsense percentage.
    #[test]
    fn rejects_lines_that_are_not_timecodes() {
        assert_eq!(parse_timecode_us("N/A"), None);
        assert_eq!(parse_timecode_us(""), None);
        assert_eq!(parse_timecode_us("00:12"), None);
        assert_eq!(parse_stats_line("Output #0, mp4, to 'clip.mp4':").0, None);
    }

    /// A GUI app inherits a minimal PATH, so this lookup is the difference between "works in the
    /// terminal" and "not found" in the app. The test asserts the search runs and agrees with
    /// itself; it does not require FFmpeg to be installed on the machine running the tests.
    #[test]
    fn finds_ffmpeg_or_reports_that_it_cannot() {
        let status = ffmpeg_status_blocking();
        if status.ok {
            assert!(!status.path.is_empty(), "ok status must carry a path");
            assert!(std::path::Path::new(&status.path).is_file());
            assert!(status.version.starts_with("ffmpeg version"));
        } else {
            assert!(status.path.is_empty());
        }
    }

    /// FFmpeg pads its stats to fixed columns. This is the exact line shape that made `speed`
    /// come back as an empty string.
    #[test]
    fn survives_padded_stat_columns() {
        let line = "frame=  240 fps= 30 q=-1.0 size=    2048kB time=  00:00:08.00 speed=  16x    ";
        let (time_us, speed) = parse_stats_line(line);
        assert_eq!(time_us, Some(8_000_000));
        assert_eq!(speed.as_deref(), Some("16x"));
    }

    /// Builds a tiny real video with FFmpeg, for the tests that need something to cut.
    fn make_source(dir: &std::path::Path) -> Option<std::path::PathBuf> {
        let ffmpeg = find_binary("ffmpeg")?;
        let path = dir.join("source.mp4");
        let ok = command(ffmpeg)
            .args([
                "-y", "-hide_banner", "-loglevel", "error",
                "-f", "lavfi", "-i", "testsrc=size=320x240:rate=30:duration=6",
                "-c:v", "libx264", "-g", "30", "-pix_fmt", "yuv420p",
                path.to_str()?,
            ])
            .status()
            .ok()?;
        ok.success().then_some(path)
    }

    /// Runs the real spawn path with no Tauri around it, and holds the child the way the command
    /// does. Returns `(bytes, progress_events)`.
    fn track(args: &[String]) -> (Result<u64, String>, Vec<u64>) {
        let slot: Mutex<Option<Child>> = Mutex::new(None);
        let mut events = Vec::new();

        let result = spawn_and_track(
            args,
            |us, _speed| events.push(us),
            |child| {
                *slot.lock().unwrap() = Some(child);
                Ok(())
            },
            || slot.lock().unwrap().take().ok_or_else(|| "gone".to_string()),
        );

        (result, events)
    }

    /// The end-to-end native path: spawn FFmpeg, stream its progress, wait, report bytes written.
    /// Skipped rather than failed when FFmpeg is absent, so the suite still runs on a bare machine.
    #[test]
    fn cuts_a_real_clip_and_reports_progress() {
        let dir = std::env::temp_dir().join("scene-splitter-spawn-test");
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();

        let Some(source) = make_source(&dir) else {
            eprintln!("skipped: ffmpeg not available");
            return;
        };

        let output = dir.join("clip.mp4");
        // The same shape buildCutArgs emits for a copy cut: -copyts, pre-input -ss, absolute -to.
        let args: Vec<String> = vec![
            "-y", "-hide_banner", "-loglevel", "error", "-stats",
            "-copyts", "-ss", "1.000",
            "-i", source.to_str().unwrap(),
            "-to", "4.000",
            "-map", "0:v:0", "-map", "0:a:0?",
            "-c", "copy", "-avoid_negative_ts", "make_zero",
            "-movflags", "+faststart",
            output.to_str().unwrap(),
        ]
        .into_iter()
        .map(String::from)
        .collect();

        let (result, events) = track(&args);

        let bytes = result.expect("the cut should succeed");
        assert!(bytes > 0, "reported size must be the real file size");
        assert_eq!(bytes, std::fs::metadata(&output).unwrap().len());
        assert!(
            !events.is_empty(),
            "at least one progress event must reach the UI, or the bar never moves"
        );
        // Note what is NOT asserted: a non-zero timestamp. In copy mode FFmpeg reports
        // `time=00:00:00.00` for the whole cut, because `-avoid_negative_ts make_zero` rebases the
        // output timestamps and the muxer's clock goes with them. Measured, not assumed - a 95-second
        // copy cut reports zero from first line to last, with `-progress pipe:1` too. Dropping the
        // flag would fix the number and break the clips (they would open at the source's timecode),
        // so the reporting is what gives. Copy runs at ~60x realtime, so the practical cost is a
        // per-clip bar that jumps 0 to 100; overall progress still advances per finished clip, and
        // the UI shows CUTTING rather than a stalled 0%.
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// Re-encoding is the slow mode - minutes per clip - so this is the one where a progress bar has
    /// to actually move. Unlike copy, it reports a real output timestamp.
    #[test]
    fn a_re_encode_reports_a_moving_timestamp() {
        let dir = std::env::temp_dir().join("scene-splitter-precise-test");
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();

        let Some(source) = make_source(&dir) else {
            eprintln!("skipped: ffmpeg not available");
            return;
        };

        let output = dir.join("clip.mp4");
        let args: Vec<String> = vec![
            "-y", "-hide_banner", "-loglevel", "error", "-stats",
            "-ss", "1.000",
            "-i", source.to_str().unwrap(),
            "-t", "3.000",
            "-map", "0:v:0",
            "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p",
            output.to_str().unwrap(),
        ]
        .into_iter()
        .map(String::from)
        .collect();

        let (result, events) = track(&args);

        result.expect("the re-encode should succeed");
        assert!(
            events.iter().any(|&us| us > 0),
            "a re-encode must report a real output timestamp, or its progress bar never moves"
        );

        let _ = std::fs::remove_dir_all(&dir);
    }

    /// A failed cut must surface FFmpeg's own words and must not leave a truncated file behind that
    /// looks like a finished clip.
    #[test]
    fn a_failed_cut_reports_the_reason_and_leaves_no_file() {
        let dir = std::env::temp_dir().join("scene-splitter-fail-test");
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();

        if find_binary("ffmpeg").is_none() {
            eprintln!("skipped: ffmpeg not available");
            return;
        }

        let output = dir.join("clip.mp4");
        let args: Vec<String> = vec![
            "-y", "-hide_banner", "-loglevel", "error", "-stats",
            "-i", "/definitely/not/a/file.mp4",
            "-c", "copy",
            output.to_str().unwrap(),
        ]
        .into_iter()
        .map(String::from)
        .collect();

        let (result, _) = track(&args);

        let message = result.expect_err("a missing input must fail");
        assert!(!message.is_empty(), "the failure must say something");
        assert!(!output.exists(), "no half-written file may be left behind");

        let _ = std::fs::remove_dir_all(&dir);
    }

    /// The other half of the cleanup, and the one that would cost real footage.
    ///
    /// FFmpeg can fail on the INPUT before it ever looks at the output, so a failed run and an
    /// already-finished clip at that path can coexist. An unconditional `remove_file` would delete
    /// the clip the operator already had — the same class of loss this whole app exists to prevent,
    /// arriving through the fix for the opposite one.
    #[test]
    fn a_failed_cut_does_not_delete_a_clip_that_was_already_there() {
        let dir = std::env::temp_dir().join("scene-splitter-keep-test");
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();

        if find_binary("ffmpeg").is_none() {
            eprintln!("skipped: ffmpeg not available");
            return;
        }

        let output = dir.join("clip.mp4");
        std::fs::write(&output, b"a finished clip the operator already had").unwrap();

        // `-n` plus a broken input: FFmpeg dies on the input, never reaching the output check.
        let args: Vec<String> = vec![
            "-n", "-hide_banner", "-loglevel", "error", "-stats",
            "-i", "/definitely/not/a/file.mp4",
            "-c", "copy",
            output.to_str().unwrap(),
        ]
        .into_iter()
        .map(String::from)
        .collect();

        let (result, _) = track(&args);

        assert!(result.is_err(), "a missing input must fail");
        assert_eq!(
            std::fs::read(&output).unwrap(),
            b"a finished clip the operator already had",
            "a failed run must never delete a file it did not write",
        );

        let _ = std::fs::remove_dir_all(&dir);
    }

    /// **The exit-zero lie.** With `-n` over an existing file FFmpeg prints "already exists" and
    /// exits ZERO. Trusting that handed the app the OLD file's byte count, so the row went green and
    /// the untouched clip was written into manifest.json as freshly cut. This asserts the host now
    /// refuses, which is what makes `explainCutFailure`'s "switch on Overwrite" sentence reachable.
    #[test]
    fn a_run_that_wrote_nothing_is_not_reported_as_a_clip() {
        let dir = std::env::temp_dir().join("scene-splitter-exists-test");
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();

        let Some(source) = make_source(&dir) else {
            eprintln!("skipped: ffmpeg not available");
            return;
        };

        let output = dir.join("clip.mp4");
        // Something already at that path, with a size no real clip would have.
        std::fs::write(&output, b"not a video").unwrap();

        let args: Vec<String> = vec![
            "-n", "-hide_banner", "-loglevel", "error", "-stats",
            "-copyts", "-ss", "1.000",
            "-i", source.to_str().unwrap(),
            "-to", "4.000",
            "-map", "0:v:0",
            "-c", "copy", "-avoid_negative_ts", "make_zero",
            output.to_str().unwrap(),
        ]
        .into_iter()
        .map(String::from)
        .collect();

        let (result, _) = track(&args);

        let message = result.expect_err(
            "a run that wrote nothing must not be reported as a written clip, whatever it exited with",
        );
        assert!(
            message.to_lowercase().contains("already exists")
                || message.to_lowercase().contains("without writing"),
            "the message has to name the cause so the operator can act on it, got: {message}",
        );
        // The pre-existing file is the operator's, not ours: declining to write must not delete it.
        assert_eq!(
            std::fs::read(&output).unwrap(),
            b"not a video",
            "the file that was already there must be left exactly as it was",
        );

        let _ = std::fs::remove_dir_all(&dir);
    }

    /// R08 (25/09) — CÚ HUỶ TỚI RUST TRƯỚC PHẦN MỞ ĐẦU CỦA CHẶNG MỞ. Dựng lại CÓ KIỂM SOÁT, bằng đúng thân lệnh thật
    /// (`cat_theo_so` = `run_cut`, `huy_theo_so` = `cancel_cut`) trên đúng runtime của Tauri:
    ///   [1] JS gửi `run_cut` → Tauri `spawn` một task cho lệnh; task ấy CHƯA được poll — cửa tiêm `cho_poll` giữ nó
    ///       đúng ở chỗ ấy (thứ tự poll của hai task spawn nối nhau không được tokio hứa: máy đo `do_thu_tu_lenh_tauri`);
    ///   [2] người dùng bấm Huỷ → `cancel_cut` chạy trọn: chưa con nào trong sổ ⇒ ghi bia mộ (+ ý huỷ theo lượt);
    ///   [3] task `run_cut` được poll: phần mở đầu của nó chạy, rồi (nếu được) ffmpeg cắt.
    /// Bốn ca trên CÙNG một sổ (như app: một sổ cả phiên):
    ///   A · Huỷ mang mã lượt L2, chặng mở của L2 tới sau ⇒ «Cancelled», không spawn, không file. Trước 25/09 (phần mở
    ///       đầu `xoa_mo`): ĐỎ — `Ok(130213)`, clip cắt trọn dưới một cú Huỷ đã bấm (log r08-do-truoc-sua).
    ///   B · Huỷ của lượt TRƯỚC (mã L1) tới muộn, chặng mở của L3 ⇒ cắt trọn: bấm lại không bị giết oan.
    ///   C · Người gọi cũ không gửi mã (cắt Fast Cut, tách tiếng…) ⇒ y như trước: chặng mở dọn bia mộ theo tên.
    ///   D · Sau A, việc mới L4 cùng `task_id` chạy trọn.
    #[test]
    fn huy_toi_truoc_phan_mo_dau_cua_chang_mo() {
        let dir = std::env::temp_dir().join(format!("sky-r08-mo-dau-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let Some(source) = make_source(&dir) else {
            eprintln!("skipped: ffmpeg not available");
            return;
        };
        let so = Running::default();
        const TASK: &str = "phude-r08";
        // `huy`: `None` = không ai bấm Huỷ; `Some(ma)` = `cancel_cut` (mang mã lượt `ma`, hoặc không mã) chạy ở [2].
        let chay = |ten: &str, huy: Option<Option<&str>>, luot: Option<&str>| -> (Result<u64, String>, bool, usize) {
            let out = dir.join(format!("{ten}.mp4"));
            let args: Vec<String> = vec![
                "-y", "-hide_banner", "-loglevel", "error", "-stats",
                "-i", source.to_str().unwrap(),
                "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p",
                out.to_str().unwrap(),
            ]
            .into_iter()
            .map(String::from)
            .collect();
            let tien_do = std::sync::Arc::new(std::sync::atomic::AtomicUsize::new(0));
            let (mo_cua, cho_poll) = std::sync::mpsc::channel::<()>();
            // [1] lệnh đã gửi, task chưa poll.
            let lenh = {
                let (so, luot, tien_do) = (so.nhan_ban(), luot.map(String::from), tien_do.clone());
                tauri::async_runtime::spawn(async move {
                    let _ = tauri::async_runtime::spawn_blocking(move || cho_poll.recv()).await;
                    cat_theo_so(so, TASK.into(), luot, args, move |_, _| {
                        tien_do.fetch_add(1, std::sync::atomic::Ordering::SeqCst);
                    })
                    .await
                })
            };
            // [2] Huỷ chạy trọn trước.
            if let Some(ma) = huy {
                tauri::async_runtime::block_on(huy_theo_so(&so, TASK, ma)).expect("cancel_cut");
            }
            // [3] task lệnh được poll.
            mo_cua.send(()).unwrap();
            let kq = tauri::async_runtime::block_on(lenh).expect("task run_cut");
            (kq, out.exists(), tien_do.load(std::sync::atomic::Ordering::SeqCst))
        };

        let (a, a_file, a_tien_do) = chay("a", Some(Some("L2")), Some("L2"));
        assert_eq!(
            a.as_ref().map_err(String::as_str),
            Err("Cancelled"),
            "A · cú Huỷ tới trước phần mở đầu bị chặng mở dọn mất: lượt cắt chạy tới hết ({a:?})",
        );
        assert!(!a_file && a_tien_do == 0, "A · việc đã Huỷ không được spawn ffmpeg (file {a_file}, tiến độ {a_tien_do})");
        assert!(!so.is_busy());

        let (b, b_file, _) = chay("b", Some(Some("L1")), Some("L3"));
        assert!(b.is_ok() && b_file, "B · Huỷ của lượt trước giết oan lượt mới: {b:?}");

        let (c, c_file, _) = chay("c", Some(None), None);
        assert!(c.is_ok() && c_file, "C · người gọi không mã lượt phải giữ hành vi cũ: {c:?}");

        let (a2, _, _) = chay("a2", Some(Some("L5")), Some("L5")); // lặp lại A: sổ đang mang bia mộ + ý huỷ của L5
        assert_eq!(a2.as_ref().map_err(String::as_str), Err("Cancelled"), "A lặp lại: {a2:?}");
        let (d, d_file, _) = chay("d", None, Some("L6"));
        assert!(d.is_ok() && d_file, "D · việc mới sau cú Huỷ phải chạy trọn: {d:?}");
        assert!(!so.is_busy());
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// MÁY ĐO (không phải gate): `cargo test --lib do_thu_tu_lenh_tauri -- --ignored --nocapture`.
    /// Hai lệnh `async` gửi NỐI NHAU (A rồi B) thành hai task `spawn` từ một luồng NGOÀI runtime — đúng như bộ xử lý
    /// IPC của Tauri (`respond_async_serialized` → `async_runtime::spawn`). Đếm số lần phần ĐẦU của B chạy trước phần
    /// đầu của A, ở ba khoảng cách gửi (0 · 20 µs · 200 µs) và hai tải máy (rảnh · mọi lõi bận quay).
    #[test]
    #[ignore]
    fn do_thu_tu_lenh_tauri() {
        use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
        use std::sync::Arc;
        const N: usize = 20_000;
        let doi = |khoang: Duration| {
            let t = Instant::now();
            while t.elapsed() < khoang {
                std::hint::spin_loop();
            }
        };
        let mot_luot = |khoang: Duration| -> usize {
            let mut dao = 0;
            for _ in 0..N {
                let so_thu_tu = Arc::new(AtomicU64::new(0));
                let (a, b) = (so_thu_tu.clone(), so_thu_tu.clone());
                let ta = tauri::async_runtime::spawn(async move { a.fetch_add(1, Ordering::SeqCst) });
                doi(khoang);
                let tb = tauri::async_runtime::spawn(async move { b.fetch_add(1, Ordering::SeqCst) });
                let (ia, ib) = (
                    tauri::async_runtime::block_on(ta).unwrap(),
                    tauri::async_runtime::block_on(tb).unwrap(),
                );
                if ib < ia {
                    dao += 1;
                }
            }
            dao
        };
        let khoang = [Duration::ZERO, Duration::from_micros(20), Duration::from_micros(200)];
        for tai in [false, true] {
            let dung = Arc::new(AtomicBool::new(false));
            let quay: Vec<_> = if tai {
                (0..std::thread::available_parallelism().map(|n| n.get()).unwrap_or(8))
                    .map(|_| {
                        let dung = dung.clone();
                        std::thread::spawn(move || {
                            while !dung.load(Ordering::Relaxed) {
                                std::hint::spin_loop();
                            }
                        })
                    })
                    .collect()
            } else {
                Vec::new()
            };
            for k in khoang {
                let dao = mot_luot(k);
                eprintln!(
                    "[do_thu_tu_lenh_tauri] {} · cách {:>3} µs: B chạy trước A {dao}/{N} ({:.3} %)",
                    if tai { "mọi lõi bận" } else { "máy rảnh  " },
                    k.as_micros(),
                    dao as f64 * 100.0 / N as f64,
                );
            }
            dung.store(true, Ordering::Relaxed);
            for q in quay {
                let _ = q.join();
            }
        }
    }

    /// A cancel takes the child out of the map, so `reclaim` fails — and that path used to return
    /// before the cleanup, leaving a truncated file under a correct clip name. The STOP banner
    /// promises "the half-written one is discarded"; this is that promise.
    #[test]
    fn a_cancelled_cut_leaves_no_file_behind() {
        let dir = std::env::temp_dir().join("scene-splitter-cancel-test");
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();

        let Some(source) = make_source(&dir) else {
            eprintln!("skipped: ffmpeg not available");
            return;
        };

        let output = dir.join("clip.mp4");
        let args: Vec<String> = vec![
            "-y", "-hide_banner", "-loglevel", "error", "-stats",
            "-i", source.to_str().unwrap(),
            "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p",
            output.to_str().unwrap(),
        ]
        .into_iter()
        .map(String::from)
        .collect();

        // Exactly what `cancel_cut` does to the map: the child is taken away, killed and reaped, so
        // `reclaim` finds nothing.
        let slot: Mutex<Option<Child>> = Mutex::new(None);
        let result = spawn_and_track(
            &args,
            |_, _| {
                if let Some(mut child) = slot.lock().unwrap().take() {
                    let _ = child.kill();
                    let _ = child.wait();
                }
            },
            |child| {
                *slot.lock().unwrap() = Some(child);
                Ok(())
            },
            || slot.lock().unwrap().take().ok_or_else(|| "Cancelled".to_string()),
        );

        assert!(result.is_err(), "a cancelled cut is not a finished clip");
        assert!(
            !output.exists(),
            "a cancelled cut must not leave a playable-looking file in the delivery folder",
        );

        let _ = std::fs::remove_dir_all(&dir);
    }

    /// The whole reason to keep more than FFmpeg's last line: the sentence that says WHY usually
    /// comes before the one that says WHAT.
    #[test]
    fn a_failure_keeps_the_lines_that_explain_it() {
        let tail = "Conversion failed!\nError opening output file /Volumes/RAID/clip.mp4.\n";
        let reason = failure_reason(tail, "exit status: 1".into());
        assert!(reason.contains("Conversion failed!"), "got: {reason}");
        assert!(reason.contains("Error opening output file"), "got: {reason}");
        assert_eq!(
            failure_reason("   ", "exit status: 1".into()),
            "ffmpeg exited with status exit status: 1",
            "a silent failure still has to say something",
        );
    }

    /// Hardware encoding is 2.5x on the slow path, and the name has to be matched in the name column
    /// — a description that merely mentions VideoToolbox is not an encoder this app can spawn.
    #[test]
    fn hardware_encoders_are_read_from_the_name_column() {
        let listing = "\
Encoders:
 V..... = Video
 ------
 V....D h264_videotoolbox    VideoToolbox H.264 Encoder
 V....D libx264              libx264 H.264 / AVC (codec h264)
 A....D aac                  AAC (Advanced Audio Coding)
";
        let found = hw_encoders_in(listing);
        // 17/08: libx264 nay CŨNG được báo (xem SOFTWARE_ENCODERS) — đường lùi phần mềm phải
        // biết mình có tồn tại trong binary này không, và aac vẫn không được lọt vào.
        assert_eq!(found, vec!["h264_videotoolbox".to_string(), "libx264".to_string()]);

        // The name in a description must not count.
        let decoy = " V....D somethingelse   wraps h264_nvenc internally\n";
        assert!(
            hw_encoders_in(decoy).is_empty(),
            "a description mention is not an encoder",
        );
        assert!(
            hw_encoders_in("").is_empty(),
            "an unreadable listing means the software path, not a crash",
        );
    }

    /// The add-in picker is the whole reason burn-in is possible, so the dialog has to actually
    /// offer the formats the operator will reach for. An empty or wrong filter list produces a
    /// picker that appears broken: the file is right there and cannot be selected.
    #[test]
    fn media_filters_offer_the_formats_the_add_ins_accept() {
        let (label, images) = media_filter("image").expect("image is a supported kind");
        assert_eq!(label, "Image");
        for ext in ["png", "jpg", "jpeg", "webp", "gif"] {
            assert!(images.contains(&ext), "image picker must offer .{ext}");
        }

        let (label, audio) = media_filter("audio").expect("audio is a supported kind");
        assert_eq!(label, "Audio");
        for ext in ["mp3", "wav", "m4a", "aac", "flac", "ogg"] {
            assert!(audio.contains(&ext), "audio picker must offer .{ext}");
        }

        let (label, video) = media_filter("video").expect("video is a supported kind");
        assert_eq!(label, "Video");
        for ext in ["mp4", "mov", "m4v", "webm", "mkv", "avi"] {
            assert!(video.contains(&ext), "B-roll picker must offer .{ext}");
        }

        // The three lists must not bleed into each other, or picking "music" offers PNGs.
        assert!(!images.iter().any(|e| audio.contains(e)));
        assert!(!images.iter().any(|e| video.contains(e)));
        assert!(!audio.iter().any(|e| video.contains(e)));
    }

    /// An unrecognised kind opens no dialog at all. Falling through to a picker with no filter
    /// would let an operator choose a .srt as an "overlay image" and fail at render time instead.
    #[test]
    fn an_unknown_media_kind_offers_no_picker() {
        assert!(media_filter("subtitle").is_none());
        assert!(media_filter("").is_none());
        assert!(media_filter("Image").is_none(), "the kind is case sensitive");
    }

    /// The name column decides whether `overlay` is present, and `overlay` is what composites every
    /// caption and logo. Matching anywhere in the line would report success on a build that merely
    /// mentions the name in another filter's description.
    #[test]
    fn the_filter_listing_is_matched_on_the_name_column_only() {
        let listing = "Filters:\n  T.. = Timeline support\n T. drawtext          V->V       Draw text on top of video frames.\n .. overlay           VV->V      Overlay a video source on top of the input.\n";
        assert!(filter_list_has(listing, "overlay"));
        assert!(filter_list_has(listing, "drawtext"));
        assert!(!filter_list_has(listing, "drawbox"));

        // The build this project was developed against: no libfreetype, so no drawtext. `overlay`
        // is still there, which is exactly why captions are rasterised instead.
        let without = " .. overlay           VV->V      Overlay a video source on top of the input.\n .. showinfo          V->V       Show textual information for each video frame.\n";
        assert!(filter_list_has(without, "overlay"));
        assert!(!filter_list_has(without, "drawtext"));

        // A description that contains the word must not count as the filter being present.
        let decoy = " .. drawgraph         V->V       Draw a graph, not drawtext, using metadata.\n";
        assert!(!filter_list_has(decoy, "drawtext"));
    }

    /// A one-pixel transparent PNG, so the staging tests exercise real bytes rather than a marker.
    const TINY_PNG: &[u8] = &[
        0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44,
        0x52, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x06, 0x00, 0x00, 0x00, 0x1f,
        0x15, 0xc4, 0x89, 0x00, 0x00, 0x00, 0x0a, 0x49, 0x44, 0x41, 0x54, 0x78, 0x9c, 0x63, 0x00,
        0x01, 0x00, 0x00, 0x05, 0x00, 0x01, 0x0d, 0x0a, 0x2d, 0xb4, 0x00, 0x00, 0x00, 0x00, 0x49,
        0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82,
    ];

    /// Rejecting bad bytes before the write is what keeps a broken caption from failing the clip
    /// with a message about the filter graph, which points nowhere near the real cause.
    #[test]
    fn only_real_png_bytes_are_staged() {
        assert!(is_png(TINY_PNG));

        assert!(!is_png(&[]), "an empty buffer is not an image");
        assert!(!is_png(PNG_MAGIC), "a header with no image after it is not one either");
        assert!(!is_png(b"\x89PNG"), "a truncated header must not pass");
        assert!(!is_png(&[0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0]), "a JPEG is not a PNG");
        assert!(!is_png(b"<svg xmlns=\"http://www.w3.org/2000/svg\"/>"));
    }

    /// Two copies of the app must not share a staging folder: one finishing its batch would delete
    /// the overlays the other is still compositing, failing clips halfway through for no visible
    /// reason.
    #[test]
    fn the_staging_folder_belongs_to_this_process_only() {
        let dir = staging_dir();
        let name = dir.file_name().unwrap().to_string_lossy().into_owned();
        assert!(name.ends_with(&format!("-{}", std::process::id())), "got {name}");
        assert!(dir.starts_with(std::env::temp_dir()));
    }

    /// The round trip the caption path actually performs: write bytes, get a path FFmpeg could open,
    /// then clear the batch.
    #[test]
    fn staged_captions_are_written_then_cleaned_up() {
        let dir = std::env::temp_dir().join("scene-splitter-captions-roundtrip-test");
        let _ = std::fs::remove_dir_all(&dir);

        let first = stage_png_in(&dir, TINY_PNG).expect("a real PNG must be staged");
        let second = stage_png_in(&dir, TINY_PNG).expect("a real PNG must be staged");

        assert_ne!(first, second, "two captions on one clip must not overwrite each other");
        for path in [&first, &second] {
            let path = std::path::Path::new(path);
            assert!(path.is_file(), "FFmpeg is given this path, so it must exist: {path:?}");
            assert_eq!(std::fs::read(path).unwrap(), TINY_PNG, "the bytes must arrive intact");
        }

        assert_eq!(clear_staging(&dir), 2);
        assert!(!std::path::Path::new(&first).exists());
        assert!(!std::path::Path::new(&second).exists());
        assert!(!dir.exists(), "an emptied staging folder is removed with it");
    }

    #[test]
    fn staging_refuses_bytes_that_are_not_a_png() {
        let dir = std::env::temp_dir().join("scene-splitter-captions-refuse-test");
        let _ = std::fs::remove_dir_all(&dir);

        assert!(stage_png_in(&dir, b"not an image at all").is_err());
        assert!(stage_png_in(&dir, &[]).is_err());
        assert_eq!(
            dir.read_dir().map(|entries| entries.count()).unwrap_or(0),
            0,
            "a refused caption must leave no file behind"
        );

        let _ = std::fs::remove_dir_all(&dir);
    }

    /// Cleanup runs after every batch, including batches that staged nothing, and it must not turn
    /// a finished render into a failed one.
    #[test]
    fn clearing_is_safe_when_there_is_nothing_to_clear() {
        let missing = std::env::temp_dir().join("scene-splitter-captions-does-not-exist");
        let _ = std::fs::remove_dir_all(&missing);
        assert_eq!(clear_staging(&missing), 0);

        // Only our own PNGs are removed. Anything else in the folder is left alone, and so is the
        // folder holding it.
        let shared = std::env::temp_dir().join("scene-splitter-captions-mixed-test");
        let _ = std::fs::remove_dir_all(&shared);
        std::fs::create_dir_all(&shared).unwrap();
        std::fs::write(shared.join("a.png"), TINY_PNG).unwrap();
        std::fs::write(shared.join("notes.txt"), b"keep me").unwrap();

        assert_eq!(clear_staging(&shared), 1);
        assert!(shared.join("notes.txt").is_file());
        let _ = std::fs::remove_dir_all(&shared);
    }

    /// The overlay filter is what replaced `drawtext`, so its absence would be as fatal as
    /// `drawtext`'s was - and unlike `drawtext` it is not optional in any FFmpeg build.
    #[test]
    fn the_host_ffmpeg_can_overlay() {
        let Ok(listing) = run_capture("ffmpeg", vec!["-hide_banner".into(), "-filters".into()])
        else {
            eprintln!("skipped: ffmpeg not available");
            return;
        };
        assert!(
            filter_list_has(&listing, "overlay"),
            "captions and image overlays are both composited with `overlay`"
        );
    }

    /// The reported bug in one test: a helper that never returns must not hold the app forever.
    ///
    /// `sleep 30` stands in for ffprobe against a file on a network share or one still being copied,
    /// which is the case the operator actually hit. It must come back inside the timeout with a
    /// sentence, not sit there.
    #[test]
    fn a_helper_that_hangs_is_killed_and_reported() {
        if find_binary("sleep").is_none() {
            eprintln!("skipped: no sleep binary to stand in for a stalled probe");
            return;
        }

        let started = Instant::now();
        let result = run_capture_within("sleep", vec!["30".into()], Duration::from_millis(400));
        let elapsed = started.elapsed();

        let message = result.expect_err("a helper past its deadline must fail, not hang");
        assert!(
            message.contains("did not answer"),
            "the operator has to be told what happened, got: {message}"
        );
        assert!(
            elapsed < Duration::from_secs(5),
            "the timeout must actually end the wait, took {elapsed:?}"
        );
    }

    /// The normal path still works, and still returns stdout rather than a truncated read - the
    /// concurrent pipe drain is what stops a chatty child deadlocking against the wait loop.
    #[test]
    fn a_helper_that_finishes_returns_its_whole_output() {
        let Ok(listing) = run_capture("ffmpeg", vec!["-hide_banner".into(), "-filters".into()])
        else {
            eprintln!("skipped: ffmpeg not available");
            return;
        };
        // `-filters` is tens of kilobytes, i.e. several pipe buffers' worth.
        assert!(listing.len() > 4096, "the full listing must be read back");
        assert!(filter_list_has(&listing, "overlay"));
    }

    /// The command that replaced `<a download>`, which the Tauri webview cancels outright. A path
    /// with a directory part must be refused rather than resolved.
    #[test]
    fn only_a_bare_file_name_may_be_written() {
        assert!(is_plain_file_name("manifest.json"));
        assert!(is_plain_file_name("cut_clips.sh"));
        assert!(is_plain_file_name("cut-list-recovery-2026-07-27.json"));

        assert!(!is_plain_file_name(""));
        assert!(!is_plain_file_name("."));
        assert!(!is_plain_file_name(".."));
        assert!(!is_plain_file_name("../../etc/passwd"));
        assert!(!is_plain_file_name("clips/manifest.json"));
        assert!(!is_plain_file_name("C:\\Windows\\System32\\drivers\\etc\\hosts"));
        assert!(!is_plain_file_name("manifest\0.json"));
    }

    /// Chốt «mọi mảnh phải nằm trong sân tạm» của `stage_concat_list` từng bị xuyên bằng «..»:
    /// `starts_with` không chuẩn hoá, nên "<sân>/../../<file bất kỳ>" đi qua nó — và một danh
    /// sách concat trỏ ra ngoài là một cách đọc file tuỳ ý đội lốt render (đúng câu chốt này
    /// tự tuyên bố). Test này ghim đúng ca bypass đã đo lúc audit 20/08.
    #[test]
    fn concat_list_bac_duong_xuyen_bang_hai_cham() {
        let dir = merge_staging_dir();

        // Tiền đề của ca bypass: bản thân starts_with THÔ phải cho chuỗi này qua — nếu một ngày
        // std đổi hành vi thì test này nhắc ta xem lại chốt.
        let ra_ngoai = format!("{}/../../etc/passwd", dir.to_string_lossy());
        assert!(
            Path::new(&ra_ngoai).starts_with(&dir),
            "tiền đề: starts_with không chuẩn hoá nên phải cho «..» qua"
        );
        let err = stage_concat_list(vec![ra_ngoai]).expect_err("đường có «..» phải bị bác");
        assert!(err.contains("parent directory"), "câu từ chối phải nói rõ vì sao: {err}");

        // Đường ngoài sân không cần «..» vẫn bị chặn như trước.
        assert!(stage_concat_list(vec!["/etc/passwd".into()]).is_err());

        // Và mảnh HỢP LỆ trong sân vẫn đi qua — chốt mới không được chặn nhầm đường thật.
        std::fs::create_dir_all(&dir).unwrap();
        let list = stage_concat_list(vec![dir.join("piece-000.mp4").to_string_lossy().into_owned()])
            .expect("mảnh nằm trong sân phải được nhận");
        assert!(Path::new(&list).starts_with(&dir));
        let _ = std::fs::remove_file(&list);
    }

    /// SÂN TIẾNG — ba câu phải đúng, và câu thứ ba là câu đắt nhất.
    ///
    /// ① sân tiếng KHÁC sân merge: nếu một ngày ai gộp hai sân lại, `clear_staged_merges` sẽ quét
    ///    mất bản trích tiếng ngay sau mỗi lô render và mọi dải tiếng câm — test này là cái chốt.
    /// ② `discard_staged_tieng` xoá được file NẰM TRONG sân;
    /// ③ và KHÔNG xoá được gì bên ngoài, kể cả bằng lối «..» mà `starts_with` cho lọt (đúng ca
    ///    bypass đã đo lúc audit 20/08, chép nguyên phép thử của `stage_concat_list` sang đây —
    ///    một lệnh XOÁ mà thiếu chốt ấy thì tệ hơn một danh sách concat đọc lệch).
    #[test]
    fn san_tieng_rieng_va_chi_xoa_trong_san() {
        let san = tieng_staging_dir();
        assert_ne!(san, merge_staging_dir(), "sân tiếng phải sống lâu hơn một lô render");

        let duong = stage_tieng_dir().expect("dựng được sân tiếng");
        assert!(Path::new(&duong).starts_with(std::env::temp_dir()));

        // ② file thật trong sân — xoá được, và chỉ xoá được một lần.
        let f = san.join("tieng-test.m4a");
        std::fs::write(&f, b"x").unwrap();
        assert!(discard_staged_tieng(f.to_string_lossy().into_owned()));
        assert!(!f.exists());
        assert!(!discard_staged_tieng(f.to_string_lossy().into_owned()), "xoá cái đã mất = false");

        // ③ hai lối ra ngoài: đường tuyệt đối lạ, và «..» xuyên từ trong sân.
        let ngoai = std::env::temp_dir().join("sky-tieng-ngoai-san.m4a");
        std::fs::write(&ngoai, b"y").unwrap();
        assert!(!discard_staged_tieng(ngoai.to_string_lossy().into_owned()));
        let xuyen = format!("{}/../{}", san.to_string_lossy(), "sky-tieng-ngoai-san.m4a");
        assert!(
            Path::new(&xuyen).starts_with(&san),
            "tiền đề: starts_with không chuẩn hoá nên phải cho «..» qua"
        );
        assert!(!discard_staged_tieng(xuyen), "«..» phải bị bác TRƯỚC phép so tiền tố");
        assert!(ngoai.exists(), "file ngoài sân phải còn nguyên");
        let _ = std::fs::remove_file(&ngoai);

        clear_staged_tieng();
        assert!(!san.exists());
    }

    /// Đường đọc của file dự án (`.fastcut.json`, thêm 15/08). Một dự án thật có tên clip tiếng
    /// Việt, nên vòng đi-về phải giữ nguyên dấu; và ba đường từ chối phải là CÂU đọc được chứ không
    /// phải panic — toast phía TS in nguyên chuỗi này.
    #[test]
    fn a_project_file_round_trips_and_bad_ones_are_refused_in_words() {
        let dir = std::env::temp_dir().join("scene-splitter-project-read-test");
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();

        // Vòng đi-về UTF-8, có dấu.
        let project = dir.join("Glossy Eye Bunny.fastcut.json");
        let body = r#"{"format":"fastcut-project","version":1,"segments":[{"tag":"Thoa kem nền"}]}"#;
        std::fs::write(&project, body).unwrap();
        assert_eq!(read_text_file_capped(&project, MAX_TEXT_FILE_BYTES).unwrap(), body);

        // Không có file → câu nói rõ đường dẫn.
        let missing = dir.join("does-not-exist.fastcut.json");
        let err = read_text_file_capped(&missing, MAX_TEXT_FILE_BYTES).unwrap_err();
        assert!(err.contains("Could not read"), "{err}");
        assert!(err.contains("does-not-exist"), "{err}");

        // Một thư mục không phải file — không được đọc «thành công» ra chuỗi rỗng.
        let err = read_text_file_capped(&dir, MAX_TEXT_FILE_BYTES).unwrap_err();
        assert!(err.contains("is not a file"), "{err}");

        // Quá trần → từ chối TRƯỚC khi đọc (trần nhỏ để test không phải ghi 50 MB).
        let err = read_text_file_capped(&project, 8).unwrap_err();
        assert!(err.contains("larger than"), "{err}");

        // Không phải UTF-8 (0xFF không bao giờ hợp lệ) → từ chối, không panic, không lossy.
        let binary = dir.join("not-text.bin");
        std::fs::write(&binary, [0xFFu8, 0xFE, 0x00, 0x41]).unwrap();
        let err = read_text_file_capped(&binary, MAX_TEXT_FILE_BYTES).unwrap_err();
        assert!(err.contains("not UTF-8"), "{err}");

        let _ = std::fs::remove_dir_all(&dir);
    }

    /// MŨI RB §6D — cửa ghi atomic của file phiên: ghi hỏng giữa chừng không được phá bản cũ,
    /// và không được để mảnh `.tmp-*` nằm lại (kể cả xác của một lần app chết trước đó).
    #[test]
    fn session_writes_are_atomic_and_leave_no_tmp_corpses() {
        let dir = std::env::temp_dir().join("sky-ghi-atomic-test");
        let _ = std::fs::remove_dir_all(&dir);

        // 1 · Ghi thường: nội dung đúng, KHÔNG còn một mảnh .tmp-* nào trong thư mục.
        let path = ghi_atomic_vao_thu_muc(&dir, "retouch-session.json", b"{\"v\":1}", false).unwrap();
        assert_eq!(std::fs::read_to_string(&path).unwrap(), "{\"v\":1}");
        let manh = |d: &Path| {
            std::fs::read_dir(d)
                .unwrap()
                .flatten()
                .filter(|e| e.file_name().to_string_lossy().contains(".tmp-"))
                .count()
        };
        assert_eq!(manh(&dir), 0, "ghi xong còn mảnh tmp là §6D-6 vỡ");

        // 2 · Ghi đè: bản mới thay trọn bản cũ (rename đè là một bước, không có trạng thái nửa vời).
        ghi_atomic_vao_thu_muc(&dir, "retouch-session.json", b"{\"v\":2,\"photos\":[]}", false).unwrap();
        assert_eq!(std::fs::read_to_string(&path).unwrap(), "{\"v\":2,\"photos\":[]}");

        // 3 · XÁC của một lần app chết (pid khác) phải được lượt ghi thành công kế tiếp quét đi —
        //     không quét là mỗi cú crash để một mảnh vĩnh viễn cạnh file phiên.
        let xac = dir.join("retouch-session.json.tmp-99999999");
        std::fs::write(&xac, b"nua-chung").unwrap();
        ghi_atomic_vao_thu_muc(&dir, "retouch-session.json", b"{\"v\":3}", false).unwrap();
        assert!(!xac.exists(), "xác tmp của lần chạy trước phải được quét");
        assert_eq!(std::fs::read_to_string(&path).unwrap(), "{\"v\":3}");

        // 4 · Xác của FILE KHÁC thì không được đụng — quét theo đúng họ tên, không quét cả thư mục.
        let xac_khac = dir.join("fastcut-session.json.tmp-99999999");
        std::fs::write(&xac_khac, b"cua-nguoi-khac").unwrap();
        ghi_atomic_vao_thu_muc(&dir, "retouch-session.json", b"{\"v\":4}", false).unwrap();
        assert!(xac_khac.exists(), "mảnh của file khác không thuộc quyền quét của lượt ghi này");

        // 5 · Ghi HỎNG (đích là thư mục con đã chiếm chỗ tên tmp… ép write lỗi bằng cách biến
        //     tmp thành THƯ MỤC): bản cũ còn nguyên, mảnh không nằm lại, lỗi là câu đọc được.
        let tmp_chiem = dir.join(format!("retouch-session.json.tmp-{}", std::process::id()));
        std::fs::create_dir_all(tmp_chiem.join("con")).unwrap();
        let loi = ghi_atomic_vao_thu_muc(&dir, "retouch-session.json", b"{\"v\":5}", false).unwrap_err();
        assert!(loi.contains("Could not"), "{loi}");
        assert_eq!(
            std::fs::read_to_string(&path).unwrap(),
            "{\"v\":4}",
            "ghi hỏng giữa chừng KHÔNG được phá bản phiên cũ (§6D-5)"
        );
        let _ = std::fs::remove_dir_all(&tmp_chiem);

        // 6 · Không xin dự phòng thì KHÔNG mọc `.prev` — file xuất cạnh clip giữ nguyên nết cũ.
        assert!(!dir.join("retouch-session.json.prev").exists(), "không ai xin mà vẫn có .prev");

        let _ = std::fs::remove_dir_all(&dir);
    }

    /// BẢN DỰ PHÒNG `.prev` (HM-KT-04): giữ ĐÚNG một thế hệ trước, bản rỗng không đè dự phòng,
    /// tên chính không bao giờ vắng, và dự phòng không bị lượt quét xác tmp nuốt.
    #[test]
    fn session_prev_keeps_exactly_one_generation() {
        let dir = std::env::temp_dir().join("sky-ghi-prev-test");
        let _ = std::fs::remove_dir_all(&dir);
        let ten = "fastcut-session-v2.json";
        let prev = dir.join(format!("{ten}.prev"));

        // Lượt đầu: chưa có bản cũ ⇒ chưa có gì để giữ.
        let path = ghi_atomic_vao_thu_muc(&dir, ten, b"{\"n\":1}", true).unwrap();
        assert!(!prev.exists(), "lượt ghi đầu không có bản cũ nào để dự phòng");

        // Lượt hai: `.prev` = bản 1, chính = bản 2.
        ghi_atomic_vao_thu_muc(&dir, ten, b"{\"n\":2}", true).unwrap();
        assert_eq!(std::fs::read_to_string(&path).unwrap(), "{\"n\":2}");
        assert_eq!(std::fs::read_to_string(&prev).unwrap(), "{\"n\":1}");

        // Lượt ba: đúng MỘT thế hệ — `.prev` = bản 2, bản 1 đã đi.
        ghi_atomic_vao_thu_muc(&dir, ten, b"{\"n\":3}", true).unwrap();
        assert_eq!(std::fs::read_to_string(&prev).unwrap(), "{\"n\":2}");

        // «Xoá phiên» = ghi rỗng: `.prev` nhận bản 3 (bản có nội dung cuối cùng)…
        ghi_atomic_vao_thu_muc(&dir, ten, b"", true).unwrap();
        assert_eq!(std::fs::read_to_string(&prev).unwrap(), "{\"n\":3}");
        // …và lượt ghi KẾ sau khi xoá (bản chính đang rỗng) KHÔNG được đè dự phòng bằng rỗng.
        ghi_atomic_vao_thu_muc(&dir, ten, b"{\"n\":4}", true).unwrap();
        assert_eq!(std::fs::read_to_string(&prev).unwrap(), "{\"n\":3}", "bản rỗng không được đè dự phòng");

        // Liên kết cứng chứ không chép: ghi đè bản chính KHÔNG đổi ruột `.prev` (inode khác).
        ghi_atomic_vao_thu_muc(&dir, ten, b"{\"n\":5}", true).unwrap();
        assert_eq!(std::fs::read_to_string(&prev).unwrap(), "{\"n\":4}");
        assert_eq!(std::fs::read_to_string(&path).unwrap(), "{\"n\":5}");

        // Lượt quét xác `.tmp-*` không được coi `.prev` là xác.
        std::fs::write(dir.join(format!("{ten}.tmp-99999999")), b"xac").unwrap();
        ghi_atomic_vao_thu_muc(&dir, ten, b"{\"n\":6}", true).unwrap();
        assert!(prev.exists(), "quét xác tmp nuốt mất bản dự phòng");

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn binary_name_matches_the_platform() {
        let name = binary_name("ffprobe");
        if cfg!(target_os = "windows") {
            assert_eq!(name, "ffprobe.exe");
        } else {
            assert_eq!(name, "ffprobe");
        }
    }

    // ─────────────────────────────────────────────────────────────────────────────────────────────
    // Windows only
    //
    // Not one line of this project has ever run on Windows. Everything above was written and proved
    // on macOS, and the handful of behaviours below cannot be proved there at all — a backslash is
    // an ordinary filename character on macOS, `.exe` means nothing, and `C:` is a relative path
    // component. These tests compile in only on Windows and are the first thing that will speak up
    // when the assumptions turn out to be wrong. Until a Windows machine has run them, they are a
    // statement of intent, not evidence.
    // ─────────────────────────────────────────────────────────────────────────────────────────────

    /// Writes a stub that is a *file* at the given path, which is all `first_binary_in` inspects.
    /// It is never executed, so it does not have to be a real PE image.
    #[cfg(target_os = "windows")]
    fn stub_binary(dir: &std::path::Path, name: &str) -> std::path::PathBuf {
        std::fs::create_dir_all(dir).unwrap();
        let path = dir.join(name);
        std::fs::write(&path, b"stub").unwrap();
        path
    }

    /// On Windows an argv-0 without `.exe` is simply not found, and the symptom is the app reporting
    /// "ffmpeg not found" on a machine where `ffmpeg -version` works fine in the terminal.
    #[cfg(target_os = "windows")]
    #[test]
    fn windows_looks_for_the_exe_suffix() {
        assert_eq!(binary_name("ffmpeg"), "ffmpeg.exe");
        assert_eq!(binary_name("ffprobe"), "ffprobe.exe");
    }

    /// The PATH walk, exercised end to end against a directory this test owns.
    ///
    /// The `PATH` string is built and re-split with `std::env::join_paths` / `split_paths` rather
    /// than read from the environment: those are the very functions `find_binary` uses, so this
    /// covers the Windows separator (`;`, not `:`) and the quoting rules for a directory containing
    /// a space — while leaving the process's real `PATH` alone. See `first_binary_in`.
    #[cfg(target_os = "windows")]
    #[test]
    fn windows_finds_an_ffmpeg_exe_placed_on_the_path() {
        let root = std::env::temp_dir().join("scene-splitter-win-path-test");
        let _ = std::fs::remove_dir_all(&root);

        // A space in the folder name on purpose: "C:\Program Files\ffmpeg\bin" is one of the three
        // locations EXTRA_DIRS names, and a PATH entry with a space is where naive splitting breaks.
        let with_ffmpeg = root.join("Program Files").join("ffmpeg").join("bin");
        let without = root.join("empty");
        let expected = stub_binary(&with_ffmpeg, "ffmpeg.exe");
        std::fs::create_dir_all(&without).unwrap();

        let path_value = std::env::join_paths([&without, &with_ffmpeg]).unwrap();
        let dirs: Vec<PathBuf> = std::env::split_paths(&path_value).collect();
        assert_eq!(dirs.len(), 2, "a PATH with a space in it must still split into two entries");

        let found = first_binary_in(dirs.clone(), &binary_name("ffmpeg"))
            .expect("an ffmpeg.exe on the PATH must be found");
        assert_eq!(found, expected);

        // The suffix is the whole point: the same directory holds no bare `ffmpeg`.
        assert!(
            first_binary_in(dirs.clone(), "ffmpeg").is_none(),
            "Windows must not match a suffix-less name — that is the bug binary_name exists to stop",
        );
        // ffprobe is looked up separately and is genuinely absent here.
        assert!(first_binary_in(dirs, &binary_name("ffprobe")).is_none());

        let _ = std::fs::remove_dir_all(&root);
    }

    /// The fallback list, for the machine where FFmpeg was unzipped but never added to PATH — which
    /// is how most Windows installs of it end up, because the download is a zip and not an installer.
    #[cfg(target_os = "windows")]
    #[test]
    fn windows_falls_back_to_the_known_install_locations() {
        for dir in EXTRA_DIRS {
            assert!(
                dir.contains(":\\"),
                "a Windows fallback must be an absolute Windows path, got {dir}",
            );
        }
        assert!(EXTRA_DIRS.contains(&"C:\\ffmpeg\\bin"));
        assert!(EXTRA_DIRS.contains(&"C:\\Program Files\\ffmpeg\\bin"));
        assert!(EXTRA_DIRS.contains(&"C:\\ProgramData\\chocolatey\\bin"));

        // The real lookup over the real list must answer rather than panic, whether or not this
        // machine has FFmpeg in any of them.
        let _ = first_binary_in(EXTRA_DIRS.iter().map(PathBuf::from), &binary_name("ffmpeg"));
    }

    /// A studio path — drive letter, backslashes, a space, Vietnamese diacritics — through every
    /// conversion the app performs on one.
    ///
    /// `pick_output_dir` and `save_text_file` hand paths to the front end as `String` and take them
    /// back as `PathBuf`, and `spawn_and_track` splits the last argument. On macOS none of this can
    /// be tested: `Path::new("D:\\Du an\\clip.mp4").parent()` is `Some("")` there, because the
    /// backslashes are just characters in one long filename.
    #[cfg(target_os = "windows")]
    #[test]
    fn a_windows_path_survives_the_round_trip() {
        let original = "D:\\Du an\\2026\\Thang 7\\BCPP\\Glossy Eye Bunny\\clips\\01 - Thoa kem nền.mp4";

        let path = PathBuf::from(original);
        let back = path.to_string_lossy().into_owned();
        assert_eq!(back, original, "the string handed to the front end must come back unchanged");
        assert_eq!(PathBuf::from(&back), path);

        assert_eq!(
            path.file_name().unwrap().to_string_lossy(),
            "01 - Thoa kem nền.mp4",
            "the clip name the operator reads comes from here",
        );
        assert_eq!(
            path.parent().unwrap().to_string_lossy(),
            "D:\\Du an\\2026\\Thang 7\\BCPP\\Glossy Eye Bunny\\clips",
            "the output folder is what spawn_and_track creates before the cut",
        );
        assert!(path.is_absolute(), "a drive-letter path must not be treated as relative");

        // `join` must not double the separator, or the argument vector carries `clips\\\\name.mp4`.
        assert_eq!(
            PathBuf::from("D:\\Du an\\clips").join("01 - Thoa kem nền.mp4"),
            PathBuf::from("D:\\Du an\\clips\\01 - Thoa kem nền.mp4"),
        );

        // The guard on `save_text_file`: a full Windows path is not a file name this app will write.
        assert!(!is_plain_file_name(original));
        assert!(is_plain_file_name("manifest.json"));
    }

    /// The two filesystem side effects of a cut, on a real Windows path.
    ///
    /// The folder is created from the output argument alone — nobody passes the directory in — and a
    /// run that fails or is cancelled must take its own half-written file with it while leaving a
    /// finished clip that was already there completely alone. Both are pure path handling, and both
    /// go through `Path::parent`, which is the piece that behaves differently here.
    #[cfg(target_os = "windows")]
    #[test]
    fn windows_output_folders_are_created_and_partial_clips_cleaned_up() {
        // Deep, spaced and accented, the way a real delivery folder is.
        let root = std::env::temp_dir().join("scene-splitter-win-output-test");
        let _ = std::fs::remove_dir_all(&root);
        let clips = root
            .join("Du an 2026")
            .join("Thang 7")
            .join("Glossy Eye Bunny")
            .join("clips");

        let output = clips.join("01 - Thoa kem nền.mp4");
        let output_arg = output.to_string_lossy().into_owned();

        assert!(!clips.exists(), "the folder must not exist yet, or this proves nothing");
        ensure_output_parent(&output_arg);
        assert!(
            clips.is_dir(),
            "the output folder has to be created from the output argument alone: {}",
            clips.display(),
        );

        // Nothing was at that path when the run began, so whatever is there now is ours to remove.
        std::fs::write(&output, b"a truncated clip with no moov atom").unwrap();
        discard_partial_output(&output_arg, &None);
        assert!(
            !output.exists(),
            "a cancelled cut must not leave a playable-looking file in the delivery folder",
        );

        // A finished clip that was already there, untouched by the run: size and mtime both match
        // what `stat` said at spawn time, so it is the operator's and must survive.
        std::fs::write(&output, b"a finished clip the operator already had").unwrap();
        let meta = std::fs::metadata(&output).unwrap();
        let before = Some((meta.modified().ok(), meta.len()));
        discard_partial_output(&output_arg, &before);
        assert_eq!(
            std::fs::read(&output).unwrap(),
            b"a finished clip the operator already had",
            "a failed run must never delete a file it did not write",
        );

        let _ = std::fs::remove_dir_all(&root);
    }

    /// Cú thả nay đưa vào một CHUỖI từ ngoài app, nên hàm dựng SourceRef là cửa duy nhất còn
    /// kiểm được nó. Ba ca dưới đây là ba thứ tay người thật sự thả vào cửa sổ: một file
    /// (nhận), một THƯ MỤC (kéo cả folder video — phải từ chối, không thì ffprobe nổ sâu bên
    /// trong với một câu không ai đọc được), và một path đã biến mất giữa lúc kéo.
    ///
    /// Đây cũng là phần DUY NHẤT của tính năng kéo-thả nghiệm thu được bằng máy: phiên kéo thật
    /// của Finder không mô phỏng được từ dòng lệnh.
    #[test]
    fn source_ref_accepts_only_a_real_file() {
        let root = std::env::temp_dir().join("scene-splitter-source-ref-test");
        let _ = std::fs::remove_dir_all(&root);
        std::fs::create_dir_all(&root).unwrap();

        let file = root.join("master shot.mp4");
        std::fs::write(&file, b"not really a video, but it is really a file").unwrap();

        let got = source_ref_for_path(file.to_string_lossy().into_owned())
            .expect("a real file must yield a SourceRef");
        assert_eq!(got.name, "master shot.mp4", "tên hiển thị lấy từ file_name");
        assert_eq!(
            got.size_bytes,
            std::fs::metadata(&file).unwrap().len(),
            "sizeBytes phải là cỡ thật trên đĩa, không phải số ước lượng",
        );
        assert_eq!(got.path, file.to_string_lossy(), "path đi qua nguyên vẹn");

        assert!(
            source_ref_for_path(root.to_string_lossy().into_owned()).is_none(),
            "thả một THƯ MỤC vào phải trả None chứ không dựng SourceRef trỏ vào folder",
        );
        assert!(
            source_ref_for_path(root.join("khong-ton-tai.mov").to_string_lossy().into_owned())
                .is_none(),
            "path không tồn tại phải trả None",
        );

        let _ = std::fs::remove_dir_all(&root);
    }

    /// Mũi F6: `id` tới TỪ FRONT END, nên lệnh dọn sân phải tự kiểm nó.
    ///
    /// Một lệnh chép «bất kỳ file nào tôi bảo» là một cách đọc file tuỳ ý đội lốt dọn sân, và
    /// đuôi `.cube` không cản được gì — đuôi chỉ là một cái tên, nội dung thì lệnh này không đọc.
    /// «..» bị bác THẲNG chứ không sau một phép so tiền tố: `Path::starts_with` so từng thành
    /// phần mà KHÔNG chuẩn hoá, đo thật lúc audit 20/08 ở `stage_concat_list`.
    #[test]
    fn id_lut_chi_nhan_duong_nam_trong_kho() {
        assert!(id_lut_hop_le("seoul/After Hours 01"), "tên CÓ DẤU CÁCH vẫn là id hợp lệ");
        assert!(id_lut_hop_le("film-luts/negative_new/kodak_portra_400"));
        assert!(id_lut_hop_le("melanin/GB LUT_Caramel"));

        assert!(!id_lut_hop_le(""), "id rỗng");
        assert!(!id_lut_hop_le("../../../etc/passwd"), "«..» phải bị bác thẳng");
        assert!(!id_lut_hop_le("seoul/../../secret"), "«..» ở giữa cũng phải bị bác");
        assert!(!id_lut_hop_le("/etc/passwd"), "đường tuyệt đối");
        assert!(!id_lut_hop_le("./seoul/Peach 01"), "«.» không phải Normal component");
    }

    /// Mũi F6: đường RA của lượt dọn sân phải đi được vào một filtergraph.
    ///
    /// Bản Rust của `DUONG_CUBE_AN_TOAN` (`src/cut/engine/ffmpegArgs.ts`); hai bản phải nói cùng
    /// một câu. `TMPDIR` là của HỆ chứ không của app, nên một thư mục tạm có dấu cách làm hỏng
    /// đúng cái mà lượt dọn sân sinh ra để chữa — và ffmpeg khi ấy bỏ CẢ CLIP.
    #[test]
    fn duong_ra_phai_di_duoc_vao_filtergraph() {
        assert!(duong_an_toan_cho_filtergraph(
            "/var/folders/qk/8n1r/T/scene-splitter-merge-4242/lut_000000.cube"
        ));
        assert!(duong_an_toan_cho_filtergraph("/tmp/a-b_c.1/lut_000000.cube"));

        assert!(!duong_an_toan_cho_filtergraph(""));
        assert!(
            !duong_an_toan_cho_filtergraph("/tmp/My Temp/lut_000000.cube"),
            "DẤU CÁCH — đúng cái bẫy (b) mà cả mũi F6 sinh ra để đi vòng",
        );
        assert!(
            !duong_an_toan_cho_filtergraph("/tmp/x:y/lut_000000.cube"),
            "«:» ngăn cách tuỳ chọn trong filtergraph",
        );
        assert!(
            !duong_an_toan_cho_filtergraph("/tmp/x,y/lut_000000.cube"),
            "«,» ngăn cách mắt lọc trong filtergraph",
        );
        assert!(!duong_an_toan_cho_filtergraph("/tmp/x'y/lut.cube"));
        assert!(!duong_an_toan_cho_filtergraph("/tmp/x[y]/lut.cube"));
    }

    /// «CHƯA CÓ PHIÊN» PHẢI KHÁC «ĐỌC KHÔNG ĐƯỢC» — lõi của `doc_file_phien` (12/09).
    ///
    /// Phép này canh đúng chỗ mà một cái `catch { return null }` phía TS từng nuốt mất: file CÓ
    /// trên đĩa mà không đọc nổi bị hiểu thành «chưa có gì», và ba mạch khôi phục đi tiếp im lặng
    /// — Boss thấy trống trơn, kết luận mất sạch việc, trong khi JSON vẫn nằm nguyên đó.
    ///
    /// Đối chứng dương nằm ngay trong phép: cùng một thư mục, cùng một lượt chạy, file ĐỌC ĐƯỢC
    /// phải trả về đúng nội dung. Thiếu nó thì một hàm luôn trả `Err` cũng làm phép này xanh.
    #[test]
    fn doc_file_phien_phan_biet_vang_mat_voi_doc_khong_duoc() {
        let dir = std::env::temp_dir().join(format!("sky-docphien-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();

        // ① VẮNG MẶT ⇒ Ok(None), êm.
        let vang = dir.join("chua-co.json");
        assert!(matches!(
            doc_file_phien_dong_bo(&vang),
            Ok(None),
        ), "file chưa từng có phải là Ok(None), không phải Err");

        // ② ĐỌC ĐƯỢC ⇒ Ok(Some(nội dung)) — đối chứng dương.
        let co = dir.join("co-that.json");
        std::fs::write(&co, "{\"a\":1}").unwrap();
        assert_eq!(doc_file_phien_dong_bo(&co).unwrap().as_deref(), Some("{\"a\":1}"));

        // ③ CÓ MẶT MÀ KHÔNG PHẢI FILE (thư mục) ⇒ Err, KHÔNG được trả Ok(None).
        //    Ca này thay cho «đổi quyền đọc»: chmod 000 không đáng tin khi test chạy dưới root,
        //    còn «là thư mục» thì luôn dựng lại được trên mọi máy.
        let la_thu_muc = dir.join("la-thu-muc.json");
        std::fs::create_dir_all(&la_thu_muc).unwrap();
        assert!(
            doc_file_phien_dong_bo(&la_thu_muc).is_err(),
            "đường dẫn tồn tại mà đọc không nổi PHẢI là Err — gộp vào Ok(None) là con bug 12/09",
        );

        std::fs::remove_dir_all(&dir).ok();
    }
}

/// NGƯỜI TRÔNG CỦA SỔ `Running` (HM-KT-01 mũi 3 · HM-AI-11) — «CHÁU PHẢI CHẾT» qua ĐÚNG ba
/// cửa dừng của sổ này: `kill_all` (thoát app), `dang_ky` gặp bia mộ (Huỷ tới trước khi con kịp
/// vào sổ), và `rut_de_huy` + `giet` (thân của `cancel_cut`). Sổ này chở ffmpeg của Fast Cut, curl
/// và whisper-cli của phụ đề — hôm nay không đứa nào đẻ cháu, nhưng sổ không được giả định điều ấy:
/// thứ sổ hứa là «Huỷ thì cả nhóm đi», và phép này đo đúng lời hứa đó bằng một `sh` có cháu.
/// Đồ nghề chung ở `lenh::thu` (một bộ, không chép).
#[cfg(all(test, unix))]
mod tests_nguoi_trong {
    use super::*;
    use crate::lenh::thu::{cho_chet, de, don, song, tam};
    use crate::lenh::{lenh, lenh_nhom};

    fn so_moi() -> Running {
        Running::default()
    }

    /// Thoát app giữa lượt: `kill_all` phải kéo cả cháu đi.
    #[test]
    fn kill_all_giet_ca_chau() {
        let f = tam("cut-a");
        let (child, chau) = de(&mut lenh_nhom("sh"), &f, true);
        let so = so_moi();
        so.dang_ky("t-a", child).expect("sổ còn mở");
        so.kill_all();
        let chet = cho_chet(chau, Duration::from_secs(2));
        don(chau);
        assert!(chet, "cháu {chau} còn SỐNG sau Running::kill_all");
    }

    /// Huỷ tới TRƯỚC khi con kịp vào sổ (bia mộ): `dang_ky` giết ngay — cả cháu.
    #[test]
    fn dang_ky_gap_bia_mo_giet_ca_chau() {
        let f = tam("cut-b");
        let so = so_moi();
        so.0.lock().unwrap().cancelled.insert("t-b".into());
        let (child, chau) = de(&mut lenh_nhom("sh"), &f, true);
        let kq = so.dang_ky("t-b", child);
        let chet = cho_chet(chau, Duration::from_secs(2));
        don(chau);
        assert_eq!(kq.unwrap_err(), "Cancelled");
        assert!(chet, "cháu {chau} còn SỐNG sau dang_ky gặp bia mộ");
    }

    /// Huỷ khi con ĐANG CHẠY: đúng thân `cancel_cut` — `rut_de_huy` rút con khỏi sổ, `giet` ngoài
    /// khoá. Cháu đi theo; sổ không còn con; lần `thu_hoi` sau là «Cancelled» (luồng đọc stderr
    /// biết lượt đã bị huỷ). Huỷ khi con CHƯA vào sổ: ghi bia mộ, `dang_ky` sau đó giết ngay.
    #[test]
    fn huy_qua_rut_de_huy_giet_ca_chau_va_ghi_bia_mo() {
        let f = tam("cut-d");
        let (child, chau) = de(&mut lenh_nhom("sh"), &f, true);
        let so = so_moi();
        so.dang_ky("t-d", child).expect("sổ còn mở");
        let mut rut = so.rut_de_huy("t-d", None).expect("khoá").expect("con đang trong sổ");
        let k = giet(&mut rut);
        let chet = cho_chet(chau, Duration::from_secs(2));
        don(chau);
        assert!(chet, "cháu {chau} còn SỐNG sau rut_de_huy + giet");
        assert!(k.sach && k.cach == crate::lenh::CachDung::Kill, "HUỶ = GIẾT, nhóm sạch: {k:?}");
        assert_eq!(so.thu_hoi("t-d").unwrap_err(), "Cancelled");
        assert!(!so.is_busy());

        // Chưa vào sổ ⇒ bia mộ; con tới sau bị giết ngay trong `dang_ky`.
        assert!(so.rut_de_huy("t-e", None).expect("khoá").is_none());
        let muon = lenh_nhom("sleep").arg("30").stdin(Stdio::null()).spawn().expect("spawn sleep");
        let pid = muon.id();
        assert_eq!(so.dang_ky("t-e", muon).unwrap_err(), "Cancelled");
        assert!(!song(pid), "con {pid} tới sau bia mộ vẫn SỐNG");
    }

    /// R08 — Huỷ rơi vào KHE giữa hai chặng của MỘT việc (phụ đề: tách WAV → đo → nghe, kể cả lượt thử lại):
    /// không con nào trong sổ ⇒ bia mộ. Chặng TIẾP NỐI (`mo_chang(.., true)`) không được xoá nó và không được spawn;
    /// bia mộ còn nguyên cho mọi chặng sau; việc MỚI (`mo_chang(.., false)`) dọn nó và chạy được.
    /// Đối chứng (đường cũ): chặng sau mở bằng `xoa_mo` ⇒ bia mộ mất, `da_huy` = false, lượt chạy tới hết.
    #[test]
    fn huy_giua_hai_chang_giu_nguyen_so_mo() {
        let so = so_moi();
        so.ghi_mo("t-r08"); // bia mộ của cú Huỷ LƯỢT TRƯỚC
        so.mo_chang("t-r08", false, None).expect("chặng mở");
        assert!(!so.da_huy("t-r08"), "chặng mở phải dọn bia mộ cũ");
        let c1 = lenh_nhom("sleep").arg("30").stdin(Stdio::null()).spawn().expect("spawn sleep");
        so.dang_ky("t-r08", c1).expect("chặng 1 vào sổ");
        let mut c1 = so.thu_hoi("t-r08").expect("chặng 1 xong");
        giet(&mut c1);

        // Cú Huỷ rơi vào khe: không con nào trong sổ ⇒ ghi bia mộ.
        assert!(so.rut_de_huy("t-r08", None).expect("khoá").is_none());
        for lan in 0..3 {
            assert_eq!(so.mo_chang("t-r08", true, None).unwrap_err(), "Cancelled", "chặng tiếp nối #{lan} không được chạy");
            assert!(so.da_huy("t-r08"), "chặng tiếp nối #{lan} đã xoá bia mộ");
        }

        // Đối chứng: đúng khe ấy, nhưng chặng sau mở kiểu cũ (`xoa_mo`) ⇒ bia mộ mất — lỗi R08.
        let cu = so_moi();
        assert!(cu.rut_de_huy("t-cu", None).expect("khoá").is_none());
        cu.xoa_mo("t-cu");
        assert!(!cu.da_huy("t-cu"), "đối chứng: đường cũ phải làm mất bia mộ");

        // Việc MỚI cùng task_id (bấm Nghe lại) vẫn chạy đủ.
        so.mo_chang("t-r08", false, None).expect("việc mới");
        let c2 = lenh_nhom("sleep").arg("30").stdin(Stdio::null()).spawn().expect("spawn sleep");
        let pid = c2.id();
        so.dang_ky("t-r08", c2).expect("việc mới vào sổ");
        so.mo_chang("t-r08", true, None).expect("chặng tiếp nối của việc mới, không có Huỷ");
        let mut c2 = so.thu_hoi("t-r08").expect("việc mới còn trong sổ");
        giet(&mut c2);
        assert!(!song(pid));
        assert!(!so.is_busy());
    }

    /// R08 (25/09) — Ý HUỶ THEO LƯỢT sống qua MỌI chặng của lượt ấy, kể cả khi cú Huỷ gặp con ĐANG CHẠY (nhánh ấy
    /// không ghi bia mộ theo tên): chặng tiếp nối mang đúng mã ⇒ «Cancelled», không spawn. Người gọi không mã ⇒ như cũ.
    /// Lượt mới (mã khác) mở ⇒ dọn ý huỷ cũ, các chặng của nó chạy.
    #[test]
    fn y_huy_theo_luot_song_qua_moi_chang() {
        let so = so_moi();
        so.mo_chang("t-luot", false, Some("L1")).expect("chặng mở L1");
        let c1 = lenh_nhom("sleep").arg("30").stdin(Stdio::null()).spawn().expect("spawn sleep");
        let pid = c1.id();
        so.dang_ky("t-luot", c1).expect("chặng 1 vào sổ");
        let mut rut = so.rut_de_huy("t-luot", Some("L1")).expect("khoá").expect("con đang chạy");
        giet(&mut rut);
        assert!(!song(pid));
        assert!(!so.da_huy("t-luot"), "nhánh có con không ghi bia mộ theo tên (hành vi cũ giữ nguyên)");
        assert_eq!(so.mo_chang("t-luot", true, Some("L1")).unwrap_err(), "Cancelled", "chặng tiếp nối của lượt đã Huỷ");
        assert_eq!(so.mo_chang("t-luot", false, Some("L1")).unwrap_err(), "Cancelled", "mở lại ĐÚNG lượt đã Huỷ");
        so.mo_chang("t-luot", true, None).expect("người gọi không mã: như cũ");

        so.mo_chang("t-luot", false, Some("L2")).expect("lượt mới");
        so.mo_chang("t-luot", true, Some("L2")).expect("chặng tiếp nối của lượt mới");
        so.mo_chang("t-luot", true, Some("L1")).expect("ý huỷ của L1 đã được lượt mới dọn");
    }

    /// ĐỐI CHỨNG DƯƠNG — chạy MỖI LƯỢT: cùng `kill_all` nhưng con đẻ bằng `lenh()` (không nhóm
    /// riêng) thì cháu PHẢI còn sống. Đỏ ở đây = hai phép trên xanh vì lý do sai.
    #[test]
    fn doi_chung_con_khong_nhom_thi_chau_song() {
        let f = tam("cut-c");
        let (child, chau) = de(&mut lenh("sh"), &f, true);
        let so = so_moi();
        so.dang_ky("t-c", child).expect("sổ còn mở");
        so.kill_all();
        std::thread::sleep(Duration::from_millis(50));
        let con_song = song(chau);
        don(chau);
        assert!(con_song, "không nhóm riêng mà cháu vẫn chết ⇒ phép thử cháu không phân biệt được gì");
    }

    /// ffmpeg của Fast Cut đẻ qua ĐÚNG `spawn_and_track` phải đứng đầu nhóm riêng (pgid = pid) —
    /// điều kiện để các cửa dừng ở trên với tới cả nhóm, và để sổ tiến trình trên đĩa (HM-KT-25)
    /// dừng theo NHÓM. Chạy ffmpeg thật (nguồn lavfi 0,2 s, đích null); máy không có ffmpeg thì bỏ.
    #[test]
    fn ffmpeg_cua_spawn_and_track_dung_dau_nhom_rieng() {
        if find_binary("ffmpeg").is_none() {
            eprintln!("bỏ qua: máy không có ffmpeg");
            return;
        }
        let args: Vec<String> = [
            "-hide_banner", "-loglevel", "error", "-stats",
            "-f", "lavfi", "-i", "testsrc=size=64x64:rate=10:duration=0.2",
            "-f", "null", "-",
        ]
        .iter()
        .map(|s| s.to_string())
        .collect();
        let slot: Mutex<Option<Child>> = Mutex::new(None);
        let nhom: Mutex<Option<(u32, i32)>> = Mutex::new(None);
        let kq = spawn_and_track(
            &args,
            |_, _| {},
            |child| {
                let pid = child.id();
                let pgid = unsafe { libc::getpgid(pid as libc::pid_t) };
                *nhom.lock().unwrap() = Some((pid, pgid));
                *slot.lock().unwrap() = Some(child);
                Ok(())
            },
            || slot.lock().unwrap().take().ok_or_else(|| "gone".to_string()),
        );
        assert!(kq.is_ok(), "lượt đích null phải chạy xong: {kq:?}");
        let (pid, pgid) = nhom.lock().unwrap().expect("register phải được gọi");
        assert_eq!(pgid, pid as i32, "ffmpeg {pid} nằm trong nhóm {pgid} của app — không đứng đầu nhóm riêng");
    }

    fn trung_vi(v: &mut [f64]) -> (f64, f64, f64) {
        v.sort_by(|a, b| a.partial_cmp(b).unwrap());
        (v[v.len() / 2], v[0], v[v.len() - 1])
    }

    /// MÁY ĐO (không phải gate): `cargo test --lib do_huy_ffmpeg_that -- --ignored --nocapture`.
    /// Cùng một lượt, cùng tải máy, hai cách dừng một ffmpeg ĐANG MÃ HOÁ (testsrc2 1080p x264 vào
    /// file tạm, giết sau 400 ms):
    ///   A · cách cũ của `cancel_cut` — con đẻ bằng `lenh`, `kill()` + `wait()` (chạy trên LUỒNG
    ///       CHÍNH vì lệnh đồng bộ): con số này là thời gian luồng giao diện bị chặn mỗi cú Huỷ;
    ///   B · cách mới — con đẻ bằng `lenh_nhom`, vào sổ `Running` (`dang_ky`), Huỷ đúng thân
    ///       `cancel_cut`: `rut_de_huy` + `giet` (SIGKILL cả nhóm + gặt + kiểm) — chạy trên
    ///       `spawn_blocking`, luồng chính không chờ.
    /// Cộng «thoát app»: 5 lượt, mỗi lượt 3 ffmpeg đang mã hoá trong sổ, `kill_all`; và giá của nhóm
    /// riêng lúc SPAWN: 200 lượt `/usr/bin/true` qua `lenh` và `lenh_nhom`.
    #[test]
    #[ignore]
    fn do_huy_ffmpeg_that() {
        let Some(ffmpeg) = find_binary("ffmpeg") else {
            eprintln!("bỏ qua: máy không có ffmpeg");
            return;
        };
        let dir = std::env::temp_dir().join(format!("sky-do-huy-ffmpeg-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let args = |ra: &std::path::Path| -> Vec<String> {
            [
                "-nostdin", "-y", "-hide_banner", "-loglevel", "error",
                "-f", "lavfi", "-i", "testsrc2=size=1920x1080:rate=30",
                "-c:v", "libx264", "-preset", "veryfast", "-pix_fmt", "yuv420p", "-t", "60",
            ]
            .iter()
            .map(|s| s.to_string())
            .chain([ra.to_string_lossy().into_owned()])
            .collect()
        };
        const N: usize = 20;
        let (mut a, mut b) = (Vec::new(), Vec::new());
        let mut ban = 0usize;
        for i in 0..N {
            for moi in [false, true] {
                let ra = dir.join(format!("{i}-{moi}.mp4"));
                let mut cmd = if moi { lenh_nhom(&ffmpeg) } else { lenh(&ffmpeg) };
                let mut c = cmd
                    .args(args(&ra))
                    .stdin(Stdio::null())
                    .stdout(Stdio::null())
                    .stderr(Stdio::null())
                    .spawn()
                    .expect("spawn ffmpeg");
                std::thread::sleep(Duration::from_millis(400));
                let pid = c.id();
                let t0 = Instant::now();
                if moi {
                    let so = so_moi();
                    so.dang_ky("do", c).expect("sổ mở");
                    let mut rut = so.rut_de_huy("do", None).expect("khoá").expect("con trong sổ");
                    let k = giet(&mut rut);
                    assert!(k.sach, "{k:?}");
                } else {
                    let _ = c.kill();
                    let _ = c.wait();
                }
                let ms = t0.elapsed().as_secs_f64() * 1000.0;
                if song(pid) {
                    ban += 1;
                    don(pid);
                }
                if moi { b.push(ms) } else { a.push(ms) }
                let _ = std::fs::remove_file(&ra);
            }
        }
        let (am, a0, a1) = trung_vi(&mut a);
        let (bm, b0, b1) = trung_vi(&mut b);
        eprintln!("[do_huy_ffmpeg_that] A kill+wait (cũ): trung vị {am:.2} ms ({a0:.2}–{a1:.2}) · \
                   B rut_de_huy+giet: {bm:.2} ms ({b0:.2}–{b1:.2}) · pid còn sống sau dừng: {ban}");

        // «Thoát app» ×5: 3 ffmpeg đang mã hoá trong sổ, `kill_all`.
        let mut thoat = Vec::new();
        for lan in 0..5 {
            let so = so_moi();
            let mut pids = Vec::new();
            for j in 0..3 {
                let ra = dir.join(format!("thoat-{lan}-{j}.mp4"));
                let c = lenh_nhom(&ffmpeg)
                    .args(args(&ra))
                    .stdin(Stdio::null())
                    .stdout(Stdio::null())
                    .stderr(Stdio::null())
                    .spawn()
                    .expect("spawn ffmpeg");
                pids.push(c.id());
                so.dang_ky(&format!("t{j}"), c).expect("sổ mở");
            }
            std::thread::sleep(Duration::from_millis(400));
            let t0 = Instant::now();
            so.kill_all();
            thoat.push(t0.elapsed().as_secs_f64() * 1000.0);
            for p in pids {
                if song(p) {
                    ban += 1;
                    don(p);
                }
            }
        }
        let _ = std::fs::remove_dir_all(&dir);
        let (tm, t0, t1) = trung_vi(&mut thoat);
        eprintln!("[do_huy_ffmpeg_that] kill_all 3 ffmpeg ×5: trung vị {tm:.2} ms ({t0:.2}–{t1:.2}) · pid còn sống tổng: {ban}");

        let (mut sa, mut sb) = (Vec::new(), Vec::new());
        for _ in 0..200 {
            for moi in [false, true] {
                let t0 = Instant::now();
                let mut cmd = if moi { lenh_nhom("/usr/bin/true") } else { lenh("/usr/bin/true") };
                let mut c = cmd.stdin(Stdio::null()).spawn().expect("spawn true");
                let ms = t0.elapsed().as_secs_f64() * 1000.0;
                let _ = c.wait();
                if moi { sb.push(ms) } else { sa.push(ms) }
            }
        }
        let (sam, _, _) = trung_vi(&mut sa);
        let (sbm, _, _) = trung_vi(&mut sb);
        let p90 = |v: &[f64]| v[v.len() * 9 / 10];
        eprintln!("[do_huy_ffmpeg_that] spawn /usr/bin/true ×200: lenh {sam:.3} ms (p90 {:.3}) · lenh_nhom {sbm:.3} ms (p90 {:.3})",
                  p90(&sa), p90(&sb));
        assert_eq!(ban, 0, "còn tiến trình sống sau dừng");
    }
}
