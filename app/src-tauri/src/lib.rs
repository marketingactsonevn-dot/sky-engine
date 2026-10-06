//! Native side of Retouch Engine: start the Python service, learn which port it actually got, and
//! hand that URL to the webview.
//!
//! That is the whole job. No image touches this file — every pixel operation lives in
//! `engine/retouch/`, and every HTTP call lives in `src/lib/api.ts`. What a browser genuinely cannot
//! do is spawn a process against a real path, read its stdout, and kill it when the window closes.
//!
//! =================================================================================================
//! NHIỀU WORKSPACE, MỘT `tauri::Builder`
//! =================================================================================================
//! Phần native của từng workspace nằm trong module của nó (`cut.rs`, `download.rs`, `minimax.rs`,
//! `watermark.rs`…). File này chỉ gộp chúng vào MỘT `tauri::Builder`: plugin, managed state, một
//! `setup`, một `invoke_handler` và MỘT `RunEvent::Exit` giết engine Python cùng mọi tiến trình con
//! còn sống. Tên lệnh IPC không mang tiền tố module. Danh sách lệnh DUY NHẤT là `generate_handler!`
//! ở cuối file — không ghi con số ở đây, nó trôi mỗi lần thêm một lệnh.
//!
//! =================================================================================================
//! WHY THE PORT IS DISCOVERED AND NOT CONFIGURED
//! =================================================================================================
//! The service is started with `--port 0`, i.e. "ask the OS for any free port", and answers by
//! printing exactly one line to stdout before it starts serving:
//!
//! ```text
//! RETOUCH_SERVICE_READY http://127.0.0.1:53412
//! ```
//!
//! A hard-coded port would be one line shorter and would fail the first time anything else on the
//! machine held it — a second copy of the app, FastCut's own render service, a stale process from a
//! crash. The operator would see an app that does not open, with the real reason buried in a log
//! nobody reads. Reading the port back costs a thread and removes the entire class of failure.
//!
//! The line is also the READINESS signal, not just the address. `serve()` prints it after the socket
//! is bound and before `serve_forever()`, so a UI that has the URL has a service that will answer —
//! there is no window where the frontend can race ahead and get a connection refused.
//!
//! =================================================================================================
//! WHAT THE FRONTEND SEES
//! =================================================================================================
//!   `service_url` command   blocks until the line arrives (or the timeout), returns the URL or null
//!   `service-ready` event   the same URL, pushed, for a UI that wants to react rather than ask
//!
//! Both exist on purpose. `api.ts` calls the command once at first use, which is the simple path.
//! The event is what lets a status indicator go green without polling.

mod giao_thuc_asset;
/// ĐƯỜNG KẾT QUẢ AI VỀ ĐĨA — xem đầu `aive.rs`. Ba lệnh: hạ cánh xuống sân tạm, «Giữ bản này»
/// ghi file THẬT cạnh ảnh gốc (không bao giờ đè gốc), «Bỏ» xoá ngay. Dọn sân lúc thoát đi thẳng
/// qua `aive::clear_in` ở hook `RunEvent::Exit`, không qua một lệnh Tauri nào. Canh bởi phép 5
/// của `check-drop.mjs` + gate `check:ai:vedia`.
mod aive;
mod cut;
mod waveform;
/// Đọc nhật ký quay `.xlsx` cho importer Fast Cut (04/09) — calamine, một lệnh `read_log_xlsx`.
mod xlsx;
/// DÂY RUST CỦA TAB AI (A5, 31/08) — `sdcpp_sinh_anh` spawn `sd-cli`, chở KHỐI BYTE thô stdout
/// về JS qua sự kiện `sdcpp-tiendo` (bộ đọc `\r` đã ở `lib/sdcpp/tiendo.ts`, không viết bản hai),
/// `sdcpp_huy` giết theo §N6 kể cả lúc chưa có pid, `sdcpp_kho_san_sang` để UI không vẽ nút giả.
/// Dọn lúc thoát đi qua `sdcpp::dong_het` ở `RunEvent::Exit`. Xem đầu `sdcpp.rs`.
mod sdcpp;
/// CHỮ & NHÃN BẰNG MÔ HÌNH NGÔN NGỮ LOCAL (HM-AI-20, lát 1) — chỉ cửa HỎI `llm_san_sang`; model là
/// file Qwen3-4B của kho Sinh ảnh (dùng chung, không họ mới). Xem đầu `chu_llm.rs`.
mod chu_llm;
/// GIỌNG ĐỌC TIẾNG VIỆT (HM-AI-21) — lời → WAV mới bằng giọng của chính máy Mac (osascript + JXA,
/// không binary mới, không tải); con vào sổ `cut::Running`. Xem đầu `giong_doc.rs`.
mod giong_doc;

/// MÁY TẢI MODEL DÙNG CHUNG của bảy họ (12/09, phát hiện C43). Trước lượt gộp, sự thật «một model
/// được tải, kiểm băm và công nhận thế nào» nằm ở BẢY file gần trùng byte (81–85 %), và cái hỏng
/// là lượt sửa kế tiếp chỉ chạm sáu trên bảy. Cổng `check:rust:khuon` RK-02 giữ TRẦN cho con số
/// ấy. Bảy file họ nay chỉ còn bảng trọng số + hằng riêng + vỏ lệnh. Xem đầu `kho_model.rs`.
mod kho_model;

/// KHO TRỌNG SỐ PHÓNG TO AI (04/09) — tải·xoá·dời hai file Real-ESRGAN ONNX (~128 MB) vào kho
/// chung `/Users/Shared/AI_LIBRARY/SKY_Engine/ESRGAN`, cùng khuôn `sdcpp` nhưng SỔ RIÊNG: hai kho
/// phải dời được độc lập. Engine Python đọc chính `esrgan-settings.json` mà file này ghi, nên
/// đường tới kho là MỘT sự thật cho cả hai tầng. Dọn lúc thoát qua `esrgan::dong_het`.
mod esrgan;

/// KHO TRỌNG SỐ DÒ VẬT THỂ (04/09) — tải·xoá·dời một file YOLOX ONNX (36 MB, Apache-2.0) vào kho
/// chung `/Users/Shared/AI_LIBRARY/SKY_Engine/YOLOX`. Cùng khuôn `esrgan` và cùng lý do có SỔ
/// RIÊNG: ba kho model phải dời được độc lập. Engine Python đọc chính `yolox-settings.json` mà
/// file này ghi. Dọn lúc thoát qua `yolox::dong_het`.
mod yolox;

/// KHO TRỌNG SỐ CHỌN VÙNG (04/09 chiều) — tải·xoá·dời **bốn** file SAM 2.1 tiny ONNX (149 MB;
/// trọng số gốc của Meta là Apache-2.0) vào kho chung `/Users/Shared/AI_LIBRARY/SKY_Engine/SAM2`.
/// Cùng khuôn `yolox` và cùng lý do có SỔ RIÊNG. Khác một chỗ: BỐN file nên có ca «thiếu một
/// nửa» thật, và URL ghim theo SHA commit của repo Hugging Face chứ không theo nhánh `main`.
/// Engine Python đọc chính `sam-settings.json` mà file này ghi. Dọn lúc thoát qua `sam::dong_het`.
mod sam;

/// KHO TRỌNG SỐ DÒ THEO MÔ TẢ (05/09) — tải·xoá·dời **hai** file Grounding DINO tiny (ONNX 719 MB
/// Apache-2.0 + `vocab.txt` BERT) vào kho chung `/Users/Shared/AI_LIBRARY/SKY_Engine/GDINO`. Cùng
/// khuôn `sam` (nhiều file, URL ghim SHA commit Hugging Face), sổ riêng để dời độc lập — bộ này
/// to nhất trong các kho Retouch. Engine Python đọc chính `gdino-settings.json` mà file này ghi.
/// Dọn lúc thoát qua `gdino::dong_het`.
mod gdino;

/// KHO MODEL CHIỀU SÂU (04/09) — tải·xoá·dời một file Depth Anything V2 **Small** ONNX (99 MB,
/// Apache-2.0) vào kho chung `/Users/Shared/AI_LIBRARY/SKY_Engine/DEPTH`. Cùng khuôn `esrgan`,
/// cùng lý do có SỔ RIÊNG: bốn kho model phải dời được độc lập. Engine Python đọc chính
/// `depth-settings.json` mà file này ghi. **Bảng danh sách trắng chỉ được có bản Small** — hai
/// bản Base/Large của cùng nhà là CC-BY-NC, cấm thương mại; một `#[test]` trong `depth.rs` canh
/// đúng điều đó. Dọn lúc thoát qua `depth::dong_het`.
mod depth;

/// KHO TRỌNG SỐ PHỤC HỒI CHI TIẾT (04/09) — tải·xoá·dời một file RestoreFormer ONNX (292 MB,
/// Apache-2.0) vào kho chung `/Users/Shared/AI_LIBRARY/SKY_Engine/FaceRestore`. Cùng khuôn
/// `depth`, cùng lý do có SỔ RIÊNG: năm kho model phải dời được độc lập. Engine Python đọc chính
/// `facerestore-settings.json` mà file này ghi. **Bảng danh sách trắng CẤM CodeFormer · GFPGAN ·
/// GPEN** — cả ba đều phi thương mại (hoặc không giấy phép); một `#[test]` trong `facerestore.rs`
/// canh đúng điều đó. Dọn lúc thoát qua `facerestore::dong_het`.
mod facerestore;
/// PHỤ ĐỀ TỰ ĐỘNG (31/08): tìm bộ nghe whisper-cli, tải model 1,5 GiB về appDataDir, chạy lượt
/// nghe. Tách khỏi `cut` vì nó là một tiến trình con KHÁC (không phải ffmpeg) với một kênh sự
/// kiện riêng; nhưng nó MƯỢN sổ `cut::Running` nên nút Huỷ và lần dọn lúc thoát app dùng chung.
mod phude;
/// KÉO-THẢ NHIỀU FILE (mũi D3, 27/08) — móc `performDragOperation:` của WryWebView để gom đủ
/// N đường dẫn (NSFilenamesPboardType legacy chỉ trả 1 trên macOS 27). Xem đầu `keotha.rs`.
mod keotha;
/// `lenh()` — `Command::new` không cửa sổ console đen trên Windows (27/08, gộp từ ba bản trùng
/// byte của `cut.rs`/`download.rs`/`vongdoi.rs`). Lý do đầy đủ ở đầu `lenh.rs`.
mod lenh;
/// SỔ TIẾN TRÌNH CON TRÊN ĐĨA + QUÉT MỒ CÔI LÚC MỞ APP (HM-KT-25) — app sập / Force Quit
/// không có `RunEvent::Exit`, và curl/ffmpeg sống tiếp (đo ở đầu `so_nhom.rs`). Ba lệnh IPC + lưới
/// `dong_het_cua_minh` ở cuối `Exit`. Xem đầu `so_nhom.rs`.
mod so_nhom;
/// CANH VIỆC TREO IM LẶNG THEO PHA (HM-AI-10 + HM-KT-09) — chỉ cảnh báo, không tự giết.
/// Hai lệnh IPC (`canh_hoan`, `canh_hien_tai`) + kênh `canh-treo`. Xem đầu `giamsat.rs`.
mod giamsat;
/// WORKSPACE DOWNLOAD (16/08) — bọc yt-dlp. Xem `download.rs`; ffmpeg dùng chung với `cut`.
mod download;
/// DỌN DUNG LƯỢNG (20/08) — đo và giải phóng các thư mục tạm app tự sinh. Xem `dondep.rs`;
/// danh sách «tuyệt đối không xoá» nằm ngay đầu file đó.
mod dondep;
/// VÒNG ĐỜI VỎ APP (22/08) — hỏi trước khi thoát, menu ⌘Q, stderr engine vào file, dấu build,
/// gom log, mở bộ cài Python. Xem đầu `vongdoi.rs` cho ba bug SH-01/02/06 nó trả.
mod vongdoi;
/// WORKSPACE MINIMAX — Model Manager: pinned FL2VA/Ref2VA manifest, resumable curl download,
/// size check + h3 probe, model store OUTSIDE the .app. See the top of `minimax.rs`.
mod minimax;
/// FAST CUT · VISIBLE WATERMARK REMOVAL (`WS-FAST-CUT-XUAT.md` §6) — find the region with a
/// «persistent edge» map, then inpaint it with `removelogo` (NOT `delogo`: that is GPL and not in
/// the app's bundled ffmpeg — measurements at the top of `watermark/doiso.rs`). Its queue ledger is
/// a process-wide singleton, not managed state — read «SỔ HÀNG ĐỢI LÀ SINGLETON» at the top of
/// `watermark.rs`.
mod watermark;
/// CHẾ ĐỘ TỰ KIỂM (mũi APP-THẬT, 29/08) — `SKY_SELFTEST=1` thì app KHÔNG mở giao diện: nó lái
/// webview `main` sang `tu-kiem.html`, chạy một loạt phép đo TRONG chính webview ấy (đúng CSP,
/// đúng asset protocol, đúng bản release), ghi JSON rồi tự thoát. Sinh ra vì bản sửa «khung xem
/// watermark đen» mới chỉ được đo trên WKWebView TỰ DỰNG — đọc đầu `tukiem.rs` cho ba thứ mà
/// harness tự dựng không có.
mod tukiem;
/// FAST CUT · NỐI LẠI NGUỒN MẤT THEO THƯ MỤC (HM-FC-04) — hỏi file nào còn/mất và đi bộ
/// một thư mục nhặt file theo TÊN; luật khớp (tên → dung lượng → thời lượng → hỏi) ở phía TS.
/// Huỷ mượn sổ `cut::Running` như mọi việc dài của Fast Cut. Xem đầu `noilai.rs`.
mod noilai;

use std::io::{BufRead, BufReader, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, Stdio};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Condvar, Mutex};
use std::time::{Duration, Instant};

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons};

use vongdoi::LyDoHong;

/// The exact prefix `engine/server/service.py` prints. If you change it there, change it here — the
/// two strings are a contract, and there is nothing that will notice if they drift apart.
const READY_PREFIX: &str = "RETOUCH_SERVICE_READY ";

/// How long the frontend will wait for the engine before being told it is not there.
///
/// Thirty seconds is not generous, it is measured: the first import of `mediapipe` and `cv2` on a
/// cold filesystem is several seconds on a fast machine, and the service prints its ready line
/// BEFORE it imports the heavy modules (they are lazily imported per request), so this is mostly
/// interpreter start-up. A shorter timeout would report a working engine as broken on the slowest
/// machine in the studio, which is the machine most likely to be running an export overnight.
const READY_TIMEOUT: Duration = Duration::from_secs(30);

// ─────────────────────────────────────────────────────────────────────────────────────────────────
// The shared slot the stdout reader fills and the command waits on
// ─────────────────────────────────────────────────────────────────────────────────────────────────

/// `Mutex<Option<String>>` plus a `Condvar` rather than a channel, because there are MANY readers and
/// ONE write: the URL is asked for by every `service_url` call for the life of the process, and a
/// channel's value is consumed by whoever receives it first. This way the second caller gets the
/// same answer as the first without the reader having to remember to re-send.
/// BA TRẠNG THÁI chứ không phải `Option<String>` (17/08): spawn hỏng ngay (không có engine/,
/// không có Python, exec lỗi) mà slot chỉ có «chưa có» thì `wait()` vẫn ngồi đủ 30 giây — và MỖI
/// lần frontend hỏi lại là 30 giây nữa. `Failed` cho `wait()` tỉnh NGAY với câu trả lời thật.
/// `Failed` MANG LÝ DO (SH-03, 22/08): trước đây nó là một biến thể trần, câu «chưa cài Python
/// 3.12» chỉ đi qua `eprintln!` — tức hư không khi mở app từ Finder — và Header chỉ còn «engine
/// offline» + nút Restart lặp vô tận. Lý do đi lên qua `service_status` + sự kiện `service-failed`.
#[derive(Default, Clone, PartialEq)]
enum ServiceSlot {
    #[default]
    Pending,
    Ready(String),
    Failed(LyDoHong),
}

/// Ảnh chụp slot cho frontend — `service_status` trả cái này, không chặn, không chờ.
#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct ServiceStatus {
    /// `"pending" | "ready" | "failed"`
    state: &'static str,
    url: Option<String>,
    reason: Option<LyDoHong>,
}

#[derive(Default)]
struct ServiceState {
    slot: Mutex<ServiceSlot>,
    ready: Condvar,
    /// Kept only so the child is killed on drop or restart; nothing reads it back.
    child: Mutex<Option<Child>>,
    /// SỐ ĐỜI của engine — tăng mỗi lần `restart_service`. Luồng đọc stdout của ĐỜI CŨ chết muộn
    /// (EOF sau cú kill) không được phép ghi `Failed` đè lên slot Pending của đời mới.
    generation: AtomicU64,
    /// Lần tự spawn lại gần nhất sau khi engine chết SAU READY (SH-12) — chốt một lần/60 s: engine
    /// chết liên tiếp (model hỏng, OOM lặp) thì giữ đỏ như cũ thay vì vòng lặp spawn-chết-spawn.
    last_respawn: Mutex<Option<Instant>>,
}

/// Khoảng tối thiểu giữa hai lần tự spawn lại sau crash.
const RESPAWN_COOLDOWN: Duration = Duration::from_secs(60);

impl ServiceState {
    fn publish(&self, generation: u64, url: String) {
        let mut slot = self.slot.lock().expect("service url mutex poisoned");
        if self.generation.load(Ordering::SeqCst) == generation {
            *slot = ServiceSlot::Ready(url);
            self.ready.notify_all();
        }
    }

    /// Chỉ ghi `Failed` khi vẫn là ĐỜI mình và chưa ai công bố URL — xem chú thích `generation`.
    /// Ghi được thì phát `service-failed` mang lý do — Header đang ở «unreachable» nghe để nói
    /// đúng bệnh thay vì đợi vòng hỏi /health 2 s.
    fn fail(&self, app: &AppHandle, generation: u64, reason: LyDoHong) {
        let mut slot = self.slot.lock().expect("service url mutex poisoned");
        if self.generation.load(Ordering::SeqCst) == generation && *slot == ServiceSlot::Pending {
            eprintln!("[retouch] engine hỏng: {}", reason.detail);
            vongdoi::ghi_stderr_log(vongdoi::engine_logs_dir(app), &format!("[retouch] {}", reason.detail));
            *slot = ServiceSlot::Failed(reason.clone());
            self.ready.notify_all();
            drop(slot);
            let _ = app.emit("service-failed", reason);
        }
    }

    /// Ảnh chụp không chờ — cho `service_status`.
    fn snapshot(&self) -> ServiceStatus {
        match &*self.slot.lock().expect("service url mutex poisoned") {
            ServiceSlot::Pending => ServiceStatus { state: "pending", url: None, reason: None },
            ServiceSlot::Ready(url) => ServiceStatus { state: "ready", url: Some(url.clone()), reason: None },
            ServiceSlot::Failed(r) => ServiceStatus { state: "failed", url: None, reason: Some(r.clone()) },
        }
    }

    /// SANG ĐỜI MỚI: tăng generation TRƯỚC khi giết con cũ, đưa slot về Pending, reap con. Thứ tự
    /// «tăng đời rồi mới kill» là bắt buộc (SH-12): luồng stdout của con cũ thấy EOF sau cú kill
    /// sẽ kiểm `generation` — đã lệch thì nó biết đây là cú giết có chủ ý, không tự spawn lại.
    fn sang_doi_moi(&self) -> u64 {
        let gen = self.generation.fetch_add(1, Ordering::SeqCst) + 1;
        *self.slot.lock().expect("service url mutex poisoned") = ServiceSlot::Pending;
        if let Some(mut child) = self.child.lock().expect("child mutex poisoned").take() {
            let _ = child.kill();
            let _ = child.wait();
        }
        gen
    }

    /// Được phép tự spawn lại sau crash không? Ghi mốc nếu được. Hàm thuần theo đồng hồ truyền vào.
    fn cho_phep_respawn(&self, now: Instant) -> bool {
        let mut last = self.last_respawn.lock().expect("respawn mutex poisoned");
        match *last {
            Some(t) if now.duration_since(t) < RESPAWN_COOLDOWN => false,
            _ => {
                *last = Some(now);
                true
            }
        }
    }

    /// The URL, waiting up to `timeout` for the engine to announce itself. `None` nghĩa là engine
    /// KHÔNG có — spawn hỏng (trả lời ngay, nhờ `Failed`) hoặc quá hạn mà không thấy dòng READY.
    fn wait(&self, timeout: Duration) -> Option<String> {
        let slot = self.slot.lock().expect("service url mutex poisoned");
        let (slot, _) = self
            .ready
            .wait_timeout_while(slot, timeout, |state| *state == ServiceSlot::Pending)
            .expect("service url mutex poisoned");
        match &*slot {
            ServiceSlot::Ready(url) => Some(url.clone()),
            _ => None,
        }
    }
}

/// Cờ «phía engine Python đang có job» do FRONTEND báo (`set_engine_busy`): job export sống trong
/// RAM của engine, Rust không tự biết — nhưng phải biết để hỏi trước khi thoát giữa lô.
#[derive(Default)]
struct UiBusy(AtomicBool);

// ─────────────────────────────────────────────────────────────────────────────────────────────────
// Finding the engine and an interpreter for it
// ─────────────────────────────────────────────────────────────────────────────────────────────────

/// Where `engine/` is, in the three situations this binary actually runs in.
///
/// 1. `RETOUCH_ENGINE_DIR` — an explicit override, which is how you point a build at a checkout.
/// 2. The bundle's resource directory, which is where `bundle.resources` puts it in a shipped app.
/// 3. Two levels up from the crate, which is the repository layout: `app/src-tauri` → `engine`.
///
/// The order matters: an installed app must never prefer a developer's checkout, and a developer
/// must be able to override an installed copy without reinstalling.
pub(crate) fn engine_dir(app: &AppHandle) -> Option<PathBuf> {
    if let Ok(dir) = std::env::var("RETOUCH_ENGINE_DIR") {
        let dir = PathBuf::from(dir);
        if dir.join("server").join("serve.py").is_file() {
            return Some(dir);
        }
    }

    if let Ok(resources) = app.path().resource_dir() {
        let dir = resources.join("engine");
        if dir.join("server").join("serve.py").is_file() {
            return Some(dir);
        }
    }

    let dev = Path::new(env!("CARGO_MANIFEST_DIR"))
        .parent() // app/
        .and_then(Path::parent) // the project root
        .map(|root| root.join("engine"));
    match dev {
        Some(dir) if dir.join("server").join("serve.py").is_file() => Some(dir),
        _ => None,
    }
}

/// The interpreter to run the service with.
///
/// THE PROJECT'S OWN VENV COMES FIRST, AND THAT IS THE POINT. The engine needs NumPy, OpenCV and
/// MediaPipe in-process; the system Python on macOS has none of them, and on Windows there may be no
/// `python` on `PATH` at all. `engine/.venv` is what `engine/bootstrap.py` builds, so if it exists it
/// is by definition the one with the dependencies in it.
///
/// A GUI app also inherits a minimal `PATH` — on macOS typically `/usr/bin:/bin:/usr/sbin:/sbin` —
/// so a Homebrew interpreter is invisible to a bare `Command::new("python3")`. That is why the
/// fallbacks are absolute paths rather than names, and it is the same trap FastCut hit looking for
/// FFmpeg: "works in the terminal, not found in the app".
pub(crate) fn interpreter(engine: &Path) -> Option<PathBuf> {
    let venv = if cfg!(target_os = "windows") {
        engine.join(".venv").join("Scripts").join("python.exe")
    } else {
        engine.join(".venv").join("bin").join("python")
    };
    if venv.is_file() {
        return Some(venv);
    }

    let candidates: &[&str] = if cfg!(target_os = "windows") {
        &["python.exe", "python3.exe"]
    } else {
        &[
            // Python của bộ cài (python.org .pkg trong DMG) đứng ĐẦU, và trước /usr/bin/python3
            // vì lý do kép: /usr/bin/python3 là vỏ xcrun — máy chưa có Command Line Tools sẽ bật
            // hộp thoại «cần developer tools» ngay lần mở app đầu (bug 19/08); và nó là 3.9,
            // sai ABI với site-packages cp312. Nhánh này chỉ chạy khi KHÔNG có venv (máy dev
            // chưa bootstrap) — bản cài đi qua shim trong payload, tự trỏ framework 3.12.
            "/Library/Frameworks/Python.framework/Versions/3.12/bin/python3",
            "/Library/Frameworks/Python.framework/Versions/Current/bin/python3",
            "/opt/homebrew/bin/python3",
            "/usr/local/bin/python3",
            "/usr/bin/python3",
        ]
    };
    candidates
        .iter()
        .map(PathBuf::from)
        .find(|candidate| candidate.is_file())
        // On Windows the names above are not absolute paths, so fall back to letting the OS resolve
        // them on PATH — which there is the normal way an interpreter is found.
        .or_else(|| {
            if cfg!(target_os = "windows") {
                Some(PathBuf::from("python"))
            } else {
                None
            }
        })
}

// ─────────────────────────────────────────────────────────────────────────────────────────────────
// Spawning
// ─────────────────────────────────────────────────────────────────────────────────────────────────

/// Start the service and read its stdout on a background thread until it dies.
///
/// STDOUT IS READ FOR THE WHOLE LIFE OF THE PROCESS, not just until the ready line. A child whose
/// stdout is piped and never drained fills the OS pipe buffer and then BLOCKS on its next `print` —
/// and this service logs one line per job event, so an export would freeze partway through with no
/// error anywhere. Reading to EOF is not tidiness, it is the difference between a working queue and
/// a hang the operator can only fix by force-quitting.
fn spawn(app: &AppHandle, state: Arc<ServiceState>) {
    let generation = state.generation.load(Ordering::SeqCst);
    let Some(engine) = engine_dir(app) else {
        state.fail(app, generation, LyDoHong::new("no_engine", "Không tìm thấy thư mục engine/ trong bản cài — bản cài thiếu payload."));
        return;
    };
    let Some(python) = interpreter(&engine) else {
        state.fail(app, generation, LyDoHong::new("no_interpreter", "Không tìm thấy Python cho engine — máy dev: chạy `python engine/bootstrap.py`."));
        return;
    };

    // BẢN CÀI THIẾU PYTHON 3.12 — nói đúng bệnh TRƯỚC khi spawn (19/08). Python của payload là
    // shim exec framework 3.12; thiếu framework thì shim exit 86 nhưng stderr của nó trôi vào
    // log chứ không tới BackendGate. Kiểm ở đây thì câu chỉ đường («mở CAI PYTHON 3.12.pkg»)
    // xuất hiện ngay trong console + engine fail sạch một nhịp, không đợi hết vòng retry.
    #[cfg(target_os = "macos")]
    {
        let framework = Path::new("/Library/Frameworks/Python.framework/Versions/3.12/bin/python3");
        // Payload bản cài KHÔNG có pyvenv.cfg (dong-goi-engine.sh xoá nó) — venv máy dev thì có.
        let dung_shim_payload = python.starts_with(engine.join(".venv"))
            && !engine.join(".venv").join("pyvenv.cfg").is_file();
        if dung_shim_payload && !framework.is_file() {
            // Cùng lý do với mã thoát 86 của shim — một nguồn câu chữ, xem `vongdoi`.
            state.fail(app, generation, vongdoi::ly_do_tu_ma_thoat(Some(vongdoi::EXIT_NO_PYTHON312)));
            return;
        }
    }

    // Engine Python đi qua `lenh()` — python.exe là chương trình console, spawn trần trên
    // Windows nháy hộp đen NGAY LÚC MỞ APP (lý do đầy đủ ở doc `lenh.rs`).
    let mut command = lenh::lenh(&python);
    command
        // `--parent-watch` + stdin piped (17/08) — DÂY SINH TỬ: engine tự tắt khi ống stdin
        // đóng, và kernel đóng ống khi TIẾN TRÌNH NÀY chết bất kể kiểu gì. `RunEvent::Exit`
        // bên dưới chỉ chạy khi thoát SẠCH; app crash hay bị `kill -9` là engine 8–9GB thành
        // mồ côi giữ cổng — lớp này bịt nốt ca đó. Đầu ghi của ống nằm trong `Child` (không
        // `take`), sống trong `ServiceState.child` đúng bằng đời app.
        .args(["-m", "server.serve", "--bind", "127.0.0.1", "--port", "0", "--parent-watch"])
        .current_dir(&engine)
        // Unbuffered, so the ready line arrives when it is printed rather than when the pipe buffer
        // happens to fill. Python buffers stdout aggressively when it is not a terminal, and a pipe
        // is not a terminal — without this the app waits the full timeout for a line that was
        // written immediately.
        .env("PYTHONUNBUFFERED", "1")
        // Dấu build cho engine (SH-10): /health và dòng đầu engine.log có thể in nó ra.
        .env("SKY_BUILD", vongdoi::SKY_BUILD)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped());

    // STDERR VÀO FILE (SH-06): traceback lúc boot — trước khi `log()` của service.py có mặt — là
    // thứ duy nhất nói vì sao engine không dậy, và `Stdio::inherit()` đổ nó vào hư không khi app mở
    // từ Finder. Không mở được file thì mới rơi về inherit như cũ.
    let logs_dir = vongdoi::engine_logs_dir(app);
    match logs_dir.as_deref().and_then(vongdoi::open_stderr_log) {
        Some(mut f) => {
            let _ = f.write_all(vongdoi::dong_dau_phien(generation, &python).as_bytes());
            command.stderr(Stdio::from(f));
        }
        None => {
            command.stderr(Stdio::inherit());
        }
    }

    // CREATE_NO_WINDOW cho Windows đã nằm trong `lenh()` — trước 27/08 khối cfg(windows) đặt
    // cờ ngay tại đây; gộp về một nguồn để khỏi có hai chỗ cùng nói một luật.

    let mut child = match command.spawn() {
        Ok(child) => child,
        Err(error) => {
            state.fail(app, generation, LyDoHong::new("spawn_error", format!("Không chạy được {}: {error}", python.display())));
            return;
        }
    };

    let stdout = child.stdout.take();
    *state.child.lock().expect("child mutex poisoned") = Some(child);

    let Some(stdout) = stdout else {
        state.fail(app, generation, LyDoHong::new("spawn_error", "Không lấy được stdout của engine."));
        return;
    };
    let app = app.clone();

    std::thread::Builder::new()
        .name("retouch-service-stdout".into())
        .spawn(move || {
            let mut announced = false;
            for line in BufReader::new(stdout).lines() {
                let Ok(line) = line else { break };
                if !announced {
                    if let Some(url) = line.strip_prefix(READY_PREFIX) {
                        let url = url.trim().to_string();
                        announced = true;
                        state.publish(generation, url.clone());
                        // A failed emit means the window is already gone. Nothing to do about it,
                        // and nothing worth crashing the reader thread over.
                        let _ = app.emit("service-ready", url);
                        continue;
                    }
                }
                // Everything else is the service's own log. Forwarded rather than swallowed: when an
                // export fails, the traceback is here and nowhere else.
                println!("[engine] {line}");
            }
            // EOF = engine chết (hoặc bị ta kill). Lấy MÃ THOÁT trước đã — nó là nửa câu trả lời
            // (86 = chưa cài Python 3.12; -6/SIGABRT = C-extension nổ; None = bị kill).
            if state.generation.load(Ordering::SeqCst) != generation {
                // Đời cũ chết muộn sau restart/Exit có chủ ý — không đụng slot, không spawn lại.
                return;
            }
            // EOF stdout đến TRƯỚC khi kernel ghi nhận tiến trình thoát vài ms — `try_wait` một
            // phát là `None` oan. Chờ có trần (2 s, 50 ms/nhịp); không `wait()` trần vì một engine
            // đóng stdout mà còn sống (không có ca đó, nhưng) sẽ treo luồng này vĩnh viễn.
            let code = vongdoi::doi_ma_thoat(&state.child, Duration::from_secs(2));
            if !announced {
                // Chết lúc khởi động (file server/*.py hỏng, shim 86…). Không đánh dấu là
                // `service_url` treo đủ 30 giây cho một tiến trình ĐÃ chết.
                state.fail(&app, generation, vongdoi::ly_do_tu_ma_thoat(code));
                return;
            }
            // CHẾT SAU READY (SH-12): trước 22/08 slot giữ `Ready(url chết)` và chip chỉ đỏ sau
            // tối đa 30 s rồi chờ tay người bấm Restart. READY đo 0,11 s — spawn lại rẻ hơn nhiều
            // so với một lô xuất chờ người. Chốt một lần/60 s: chết lần hai trong cooldown thì
            // giữ đỏ như cũ (lỗi lặp không tự chữa được bằng spawn).
            let line = format!("[retouch] engine chết sau READY (mã {code:?})");
            vongdoi::ghi_stderr_log(vongdoi::engine_logs_dir(&app), &line);
            eprintln!("{line}");
            if state.cho_phep_respawn(Instant::now()) {
                state.sang_doi_moi();
                let _ = app.emit("service-restarted", code);
                spawn(&app, Arc::clone(&state));
            } else {
                *state.slot.lock().expect("service url mutex poisoned") =
                    ServiceSlot::Failed(LyDoHong { kind: "crashed", detail: format!("Engine chết lần hai trong 60 s (mã {code:?}) — xem logs/engine-stderr.log."), code });
                let _ = app.emit("service-failed", state.snapshot().reason);
            }
        })
        .expect("could not start the service stdout reader");
}

// ─────────────────────────────────────────────────────────────────────────────────────────────────
// Commands
// ─────────────────────────────────────────────────────────────────────────────────────────────────

/// The engine's base URL, or `null` if it never announced itself.
///
/// `async` so the wait happens off the main thread: this blocks for up to thirty seconds on a cold
/// start, and doing that on the UI thread would freeze the window before it had drawn.
#[tauri::command]
async fn service_url(state: State<'_, Arc<ServiceState>>) -> Result<Option<String>, String> {
    let state = Arc::clone(&state);
    tauri::async_runtime::spawn_blocking(move || state.wait(READY_TIMEOUT))
        .await
        .map_err(|error| error.to_string())
}

/// Ảnh chụp trạng thái engine — KHÔNG chờ (khác `service_url`). Header ở «unreachable» hỏi cái
/// này để biết VÌ SAO (chưa cài Python 3.12, thoát mã N…) và vẽ đúng nút.
#[tauri::command]
fn service_status(state: State<'_, Arc<ServiceState>>) -> ServiceStatus {
    state.snapshot()
}

/// The busy ledgers merged into one: Cut's ffmpeg, Download's yt-dlp, the engine's export job (the
/// `UiBusy` flag), and MiniMax's H3 generate run (quitting mid-render throws away all the GPU work,
/// so quitting asks for confirmation).
fn dang_ban(app: &AppHandle) -> bool {
    let cut_busy = app.try_state::<cut::Running>().is_some_and(|r| r.is_busy());
    let download_busy = app.try_state::<download::Running>().is_some_and(|r| r.is_busy());
    let engine_busy = app.try_state::<UiBusy>().is_some_and(|b| b.0.load(Ordering::SeqCst));
    // `dang_ban` chứ không `is_generating`: lượt PHÓNG TO cũng đang ghi ra một file thật, và
    // thoát app giữa chừng cũng để lại một mp4 cụt mang tên đủ (mũi UPSCALE 28/08).
    let minimax_busy = app.try_state::<minimax::MiniMaxRuntime>().is_some_and(|r| r.dang_ban());
    // Và một lô XOÁ WATERMARK đang chạy. Cùng hạng với `cut_busy`, không phải với tải model:
    // đây là ffmpeg đang ghi một mp4 thật, và thoát giữa chừng để lại một file cụt mang tên đủ.
    // Không đi qua `try_state` vì sổ hàng đợi của mũi này là singleton toàn tiến trình (đầu
    // `watermark.rs`) — đổi sang managed state thì dòng này thành
    // `app.try_state::<watermark::HangCho>()` như ba dòng trên, không đổi gì khác.
    let watermark_busy = watermark::is_busy();
    // Tải model MiniMax KHÔNG tính là «bận» chặn thoát: .part resume được, thoát app chỉ tạm
    // dừng tải (kill_all ở RunEvent::Exit giữ .part) — khác ffmpeg/yt-dlp để lại file hỏng.
    cut_busy || download_busy || engine_busy || minimax_busy || watermark_busy
}

/// KHỞI ĐỘNG LẠI engine Python — nút trên chip đỏ của Header (17/08) và Control Center (18/08).
///
/// Trước lệnh này app đầy lời khuyên «khởi động lại engine» mà không có bất kỳ cách nào làm điều
/// đó ngoài thoát hẳn app. Tăng SỐ ĐỜI rồi giết con cũ (thứ tự này — xem `sang_doi_moi`), đưa
/// slot về `Pending`, spawn lại, rồi chờ như một `service_url` bình thường.
///
/// KHOÁ KHI ĐANG XUẤT LÔ (SH-07, 22/08): `restart_service` từng kill vô điều kiện — bấm icon xoay
/// trong Control Center giữa lô 200 ảnh là SIGKILL job, ảnh dở trên đĩa. Nay `UiBusy` bật mà
/// không `force` thì trả `Err("busy")`. Header (chip đỏ = engine ĐÃ chết, cờ bận chỉ là cờ kẹt)
/// truyền `force: true`; Control Center thì không — nút của nó tự khoá theo cùng cờ.
#[tauri::command]
async fn restart_service(
    app: AppHandle,
    state: State<'_, Arc<ServiceState>>,
    force: Option<bool>,
) -> Result<Option<String>, String> {
    let engine_busy = app.try_state::<UiBusy>().is_some_and(|b| b.0.load(Ordering::SeqCst));
    if engine_busy && !force.unwrap_or(false) {
        return Err("busy".to_string());
    }
    let state = Arc::clone(&state);
    tauri::async_runtime::spawn_blocking(move || {
        state.sang_doi_moi();
        spawn(&app, Arc::clone(&state));
        state.wait(READY_TIMEOUT)
    })
    .await
    .map_err(|error| error.to_string())
}

/// HỎI TRƯỚC KHI THOÁT — gọi từ `flushOnClose.ts` NGAY khi có CloseRequested, trước mọi flush và
/// trước `destroy()` (SH-01). Không bận → `true` ngay. Bận → hộp thoại native «Thoát / Ở lại»
/// trong lúc cửa sổ CÒN NGUYÊN; «Ở lại» trả `false` và webview bỏ cú đóng. Trước 22/08 câu hỏi
/// này nằm ở `RunEvent::ExitRequested` — tức SAU khi cửa sổ cuối đã Destroyed — và «Ở lại» là
/// một app sống không cửa sổ.
#[tauri::command]
async fn confirm_quit_if_busy(app: AppHandle) -> Result<bool, String> {
    if !dang_ban(&app) {
        return Ok(true);
    }
    let dialog = app
        .dialog()
        .message(
            // FIVE busy ledgers, FIVE jobs — this sentence must list all five. When `dang_ban`
            // counted the H3 generate and upscale runs but the text still named only three jobs, a
            // user quitting mid-render got a dialog naming three things they were NOT running,
            // concluded the app was confused, and pressed Quit. The dialog lost its value exactly
            // when it mattered. ADD A BUSY LEDGER ⇒ ADD A CLAUSE HERE, in the same change.
            "Đang có việc chạy dở — xuất ảnh, cắt video, tải video, xoá watermark, hoặc MiniMax\n\
             đang sinh / phóng to video.\n\
             Thoát bây giờ sẽ huỷ giữa chừng và có thể để lại file dở.\n\n\
             Work is still running (export · cut · download · watermark · MiniMax render). Quit anyway?",
        )
        .title("SKY Engine")
        .buttons(MessageDialogButtons::OkCancelCustom("Thoát".into(), "Ở lại".into()));
    // `blocking_show` cấm trên main thread; lệnh async đang ở runtime thread, spawn_blocking cho chắc.
    tauri::async_runtime::spawn_blocking(move || dialog.blocking_show())
        .await
        .map_err(|e| e.to_string())
}

/// Frontend báo «đang có job export phía engine» — xem `UiBusy`. Gọi mỗi lần trạng thái đổi;
/// lệnh rẻ (một store atomic), không cần debounce.
#[tauri::command]
fn set_engine_busy(state: State<'_, UiBusy>, busy: bool) {
    state.0.store(busy, Ordering::SeqCst);
}

/// CHỮ trên drag pasteboard — đường sống sót cho «kéo link từ Chrome vào Download» (20/08).
///
/// Bật `dragDropEnabled` là wry nuốt trọn mọi cú kéo trước khi WKWebView thấy, và sự kiện Tauri
/// đưa lại CHỈ có `paths: string[]` — không có một chữ nào. Cú kéo một đường link vì thế về tới
/// frontend dưới dạng `paths` RỖNG, và nếu dừng ở đó thì tính năng chết hẳn.
///
/// Nó không phải chết. Chính phần điều tra 20/08 (xem doc của `cut::source_ref_for_path`) đã đo
/// được vế còn lại: cổng chặn của macOS chỉ đóng với FILE-FLAVOR; reader ở tiến trình khác VẪN
/// đọc được `public.utf8-plain-text` mà writer đặt lên cùng drag pasteboard đó. Nên đọc chữ
/// sau cú thả là hợp lệ, còn đọc path thì không.
///
/// Hai chi tiết đã trả giá, đừng sửa lại thành "gọn hơn":
///   • DÙNG HẰNG `NSPasteboardNameDrag`, không gõ literal. Bản `dropped_paths` cũ gõ tay
///     `"NSDragPboard"` và thế là `pasteboardWithName` TẠO MỚI một pasteboard tên khác, luôn
///     rỗng — bug im lặng suốt một bản cài.
///   • Hằng nằm trong khối `extern "C"` trần nên đọc nó PHẢI trong `unsafe`, dù mọi *method*
///     của objc2 0.6 đều đã safe. Chú thích cũ nói "objc2 khai safe, không cần unsafe" là đúng
///     một nửa và nửa sai là nửa không biên dịch.
///
/// ĐO THẬT 20/08 (writer ObjC ở tiến trình 1, đúng thân hàm này build riêng ở tiến trình 2,
/// writer đã thoát trước khi reader chạy):
/// ```text
///   trước khi writer chạy: types = (public.file-url, NSFilenamesPboardType, …)  <- rác của một
///                          cú kéo FILE cũ; public.url -> None, public.utf8 -> None
///   sau khi writer chạy:   public.url  -> Some("https://www.youtube.com/watch?v=DoDoTest")
///                          public.utf8 -> Some("https://www.youtube.com/watch?v=DoDoTest")
/// ```
/// Hai dòng đầu chính là bằng chứng thứ hai cho cổng chặn file-flavor: cùng một pasteboard,
/// cùng một reader, chữ đọc được còn file thì không.
#[cfg(target_os = "macos")]
#[tauri::command]
fn drag_text() -> Option<String> {
    use objc2_app_kit::{
        NSPasteboard, NSPasteboardNameDrag, NSPasteboardTypeString, NSPasteboardTypeURL,
    };
    use std::sync::atomic::AtomicI64;

    /* Drag pasteboard là trạng thái TOÀN CỤC của cả máy và không ai dọn nó: phép đo ở trên bắt
       được rác của một cú kéo file từ trước cả khi app chạy. Không có chốt này thì mọi cú thả
       "paths rỗng" về sau đều móc lại đúng cái link cũ và nhét thêm một dòng vào hàng đợi.
       `changeCount` tăng mỗi lần có ai declareTypes — tức mỗi PHIÊN KÉO MỚI — nên "đã ăn số
       này rồi thì thôi" vừa chặn được rác vừa không chặn nhầm cú kéo lại cùng một link. */
    static LAST_EATEN: AtomicI64 = AtomicI64::new(-1);

    // SAFETY: đọc ba `static` do AppKit xuất; chúng bất biến suốt vòng đời tiến trình.
    let (name, url_type, string_type) =
        unsafe { (NSPasteboardNameDrag, NSPasteboardTypeURL, NSPasteboardTypeString) };
    let pb = NSPasteboard::pasteboardWithName(name);
    // URL trước, chữ thuần sau — cùng thứ tự ưu tiên mà bản HTML5 dùng
    // (`text/uri-list` rồi mới `text/plain`): kéo một tấm link từ Chrome cho cả hai, và bản
    // uri-list là bản đã sạch khoảng trắng/nhãn.
    let text = pb
        .stringForType(url_type)
        .or_else(|| pb.stringForType(string_type))?
        .to_string();
    let text = text.trim().to_owned();
    if text.is_empty() {
        return None;
    }
    let change = pb.changeCount() as i64;
    if LAST_EATEN.swap(change, Ordering::SeqCst) == change {
        return None;
    }
    Some(text)
}

/// Bản cho hệ khác: chưa có máy Windows/Linux nào chạy app này, và trả None là "không có chữ",
/// đúng nghĩa mà phía TS đã xử lý sẵn — không cần nhánh riêng ở frontend.
#[cfg(not(target_os = "macos"))]
#[tauri::command]
fn drag_text() -> Option<String> {
    None
}

// ─────────────────────────────────────────────────────────────────────────────────────────────────

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    // DÒNG ĐẦU TIÊN, trước cả `tauri::Builder`. Bản phát hành dùng `panic = "abort"`: một cú
    // panic giết tiến trình NGAY, webview chết theo, nên máy gom sự cố ở tầng JS nằm trong chính
    // tiến trình vừa chết và không kịp nói gì. Móc chạy TRƯỚC cú abort — nó là đường duy nhất để
    // lớp sự cố này để lại một dòng trong `engine-stderr.log` (audit 12/09, C45).
    vongdoi::cai_moc_panic();

    let state = Arc::new(ServiceState::default());
    let mut context = tauri::generate_context!();
    tukiem::cach_ly_ho_so(
        context.config_mut(),
        tukiem::bat(),
        std::process::id(),
        std::env::var(tukiem::BIEN_HO_SO).ok().as_deref(),
    );

    // `asset://` của APP thay bản dựng sẵn của Tauri (khúc Range 16 MiB, đọc ngoài luồng chính) — `giao_thuc_asset.rs`.
    giao_thuc_asset::dang_ky(tauri::Builder::default())
        // MỘT plugin dialog cho cả hai bên: Retouch gọi nó từ JS (`@tauri-apps/plugin-dialog`),
        // Cut gọi từ Rust (`DialogExt` trong `cut.rs`). Đăng ký hai lần là panic lúc khởi động.
        .plugin(tauri_plugin_dialog::init())
        .manage(Arc::clone(&state))
        .manage(UiBusy::default())
        // Cờ «webview vừa sập» (mục 15) — đặt ở handler crash bên dưới, đọc-và-xoá bởi
        // `webview_da_sap`. Nằm ở Rust vì cú reload chữa crash xoá sạch mọi biến trong webview.
        .manage(vongdoi::WebviewDaSap::default())
        .manage(cut::Running::default())
        .manage(sdcpp::SoChay::default())
        .manage(esrgan::SoTaiEsrgan::default())
        // Sổ MỘT lượt sinh chữ (HM-AI-20 lát 2) — bia mộ + con `llama-server` để Huỷ/thoát dừng được.
        .manage(chu_llm::SoLlm::default())
        .manage(yolox::SoTaiYolox::default())
        .manage(sam::SoTaiSam::default())
        .manage(gdino::SoTaiGdino::default())
        .manage(depth::SoTaiDepth::default())
        .manage(facerestore::SoTaiFaceRestore::default())
        .manage(download::Running::default())
        // MiniMax model download ledger — one lock for phase/child/progress, see minimax/download.rs.
        .manage(minimax::download::TaiModel::default())
        // MiniMax generate runtime — the constructor spawns NOTHING: bridge/h3 live only once the
        // user presses Generate (pinned by the test construct_khong_spawn).
        .manage(minimax::MiniMaxRuntime::default())
        .setup({
            let state = Arc::clone(&state);
            move |app| {
                // MÓC KÉO-THẢ ĐỨNG TRƯỚC CẢ NHÁNH TỰ KIỂM (đổi 29/08). Hai lý do, và cả hai đều
                // là bài học vừa trả tiền:
                //   • nó KHÔNG đụng đĩa (chỉ hoán một IMP trong bộ nhớ) nên quyết định (A) của
                //     `tukiem.rs` — «đừng làm gì có thể phá seal bản cài đang đo» — vẫn nguyên;
                //   • đứng ở đây thì chế độ tự kiểm chạy ĐÚNG đường mà bản thật chạy, nên phép
                //     «móc kéo-thả đã cài» của `check:tukiem:app` mới nói được điều gì đó. Bản
                //     3.8 hỏng đúng vì móc trượt IM LẶNG mà không gate nào đo được nó.
                // Tauri dựng cửa sổ `main` TRƯỚC closure này, nên webview đã có thật để hỏi lớp.
                keotha::cai_moc_paths(&app.handle().clone());
                // SỔ TIẾN TRÌNH TRÊN ĐĨA (HM-KT-25) + SỔ CANH TREO (HM-AI-10) đứng TRƯỚC nhánh tự kiểm:
                // cả hai chỉ đặt một `OnceLock` — không đụng đĩa, không dựng luồng — nên quyết định
                // (A) của `tukiem.rs` vẫn nguyên, và mọi spawn (kể cả của chế độ tự kiểm) đều vào sổ.
                // Lượt quét mồ côi do giao diện hỏi sau.
                if let Ok(d) = app.path().app_data_dir() {
                    so_nhom::mo(d.join(so_nhom::TEN_THU_MUC));
                }
                giamsat::mo(app.handle().clone());
                // CHẾ ĐỘ TỰ KIỂM RẼ NGAY VÀ `return`. Không spawn engine Python (1,3 GB đọc đĩa —
                // và nó là thứ ghi `__pycache__` VÀO TRONG bundle, cú phá seal codesign đã trả giá
                // 21/08, §K12), không `cut::on_startup`: chế độ này đo webview, và một phép đo tự
                // làm hỏng bản cài đang đo thì vô dụng. Lý do đầy đủ ở đầu `tukiem.rs` (quyết
                // định A).
                if tukiem::bat() {
                    // Hỏng ở đây thì DỪNG khởi động thật: mở ra app bình thường là để gate ngồi
                    // chờ một file không bao giờ tới rồi đổ cho hạn giờ.
                    tukiem::khoi_dong(&app.handle().clone())?;
                    return Ok(());
                }
                spawn(&app.handle().clone(), Arc::clone(&state));
                cut::on_startup();
                download::on_startup(&app.handle().clone());
                Ok(())
            }
        })
        // MENU TỰ DỰNG (SH-02): ⌘Q đi qua `close()` của cửa sổ thay vì `terminate:` — xem `vongdoi`.
        .menu(vongdoi::dung_menu)
        .on_menu_event(|app, event| {
            if event.id() == vongdoi::MENU_QUIT_ID {
                vongdoi::xu_ly_quit(app);
            }
        })
        // WEBCONTENT CHẾT (SH-09): WKWebView mất tiến trình nội dung (ảnh 45 MP + canvas lớn, hết
        // RAM → jetsam) là cửa sổ trắng vĩnh viễn, lỗi duy nhất còn buộc Force Quit. Phiên đã tự
        // lưu trên đĩa (§4) nên reload là khôi phục gần trọn; cờ UiBusy do webview đặt phải về
        // false — không thì cú thoát sau đó hỏi «đang có việc» cho một job không còn ai theo dõi.
        .on_web_content_process_terminate(|wv| {
            let app = wv.app_handle();
            if let Some(b) = app.try_state::<UiBusy>() {
                b.0.store(false, Ordering::SeqCst);
            }
            // MỤC 15: dựng cờ để trang vừa nạp lại biết mình vừa sống sót qua một cú sập —
            // đây là nguồn DUY NHẤT nói được điều đó, vì reload xoá mọi state của webview.
            if let Some(c) = app.try_state::<vongdoi::WebviewDaSap>() {
                c.0.store(true, Ordering::SeqCst);
            }
            let line = "[retouch] WebContent của webview chết — nạp lại trang, phiên khôi phục từ đĩa";
            vongdoi::ghi_stderr_log(vongdoi::engine_logs_dir(app), line);
            eprintln!("{line}");
            let _ = wv.reload();
        })
        .invoke_handler(tauri::generate_handler![
            service_url,
            service_status,
            restart_service,
            set_engine_busy,
            confirm_quit_if_busy,
            drag_text,
            // Danh sách path ĐẦY ĐỦ của cú thả vừa rồi (mũi D3 27/08) — kho do móc trong
            // `keotha.rs` chất từ bên trong callback drop; KHÔNG đọc pasteboard sau cú thả.
            keotha::drag_paths,
            // Móc ấy có CÀI ĐƯỢC không (29/08). Bản 3.8 trả lời «không» bằng một dòng stderr mà
            // không ai đọc, và tính năng chết câm hai ngày — nay giao diện hỏi được để nói thẳng
            // với Đại ca, và `check:tukiem:app` hỏi được để làm gate đỏ.
            keotha::drag_moc_trang_thai,
            // ── CHẾ ĐỘ TỰ KIỂM — CHỈ trang `tu-kiem.html` gọi các lệnh `tu_kiem_*`. Đăng
            // ký vô điều kiện là cố ý: `generate_handler!` chạy lúc biên dịch, `#[cfg]` theo biến
            // môi trường ở đây sẽ là một danh sách lệnh KHÁC nhau giữa hai lần build cùng một mã.
            // Vô hại khi tắt chế độ vì `tu_kiem_ket_qua` tự hỏi `tukiem::bat()` ngay dòng đầu và
            // trả `false` — thân nó kết thúc bằng `process::exit`, nên cái cổng ấy là bắt buộc.
            tukiem::tu_kiem_cau_hinh,
            tukiem::tu_kiem_ket_qua,
            tukiem::tu_kiem_dat_co_cua_so,
            // ── VÒNG ĐỜI / HỖ TRỢ (22/08) — xem vongdoi.rs ─────────────────────────────────
            vongdoi::app_build_info,
            // TỰ BÁO BẢN MỚI (SH-10 phần 3). `check_update` KHÔNG chạm mạng khi
            // `vongdoi::UPDATE_MANIFEST_URL` trống (hiện đặt thư mục Drive phát hành).
            vongdoi::check_update,
            vongdoi::open_release_url,
            vongdoi::bundle_logs,
            vongdoi::open_logs_dir,
            // «Nhật ký engine» của Config Hub (04/09): đường dẫn + tổng cỡ, KHÔNG kéo nội dung.
            vongdoi::engine_logs_info,
            // TELEMETRY LỖI TỰ NGUYỆN (mục 15). Bốn lệnh, không lệnh nào tự gửi gì ra mạng:
            // `machine_info` + `read_engine_logs` đưa dữ liệu LÊN cho TS lọc, `webview_da_sap`
            // trả lời «vừa sập à», `bundle_crash_report` ghi .zip đã lọc xuống Desktop.
            vongdoi::machine_info,
            vongdoi::read_engine_logs,
            vongdoi::webview_da_sap,
            vongdoi::bundle_crash_report,
            vongdoi::open_python_installer,
            cut::ffmpeg_status,
            cut::hw_encoders,
            // KHO LUT (31/08) — `Resources/luts` của bản cài, `<repo>/vendor/luts` khi dev. Đây
            // là đường DUY NHẤT Fast Cut biết kho nằm đâu: engine Python chỉ dậy cho Retouch, và
            // trước lượt này câu trả lời là một chuỗi tuyệt đối của máy dev nướng trong
            // `lutLibrary.ts`. Người gọi là `src/lib/khoLut.ts` — NGOÀI `src/cut/**`, nên
            // check:cut:ipc KHÔNG canh dòng này (vết xe dondep ngay bên dưới); `check:lut:kho`
            // mới là gate canh nó.
            cut::lut_root,
            cut::pick_sources,
            cut::source_ref_for_path,
            cut::pick_media,
            cut::pick_output_dir,
            cut::probe_source,
            cut::keyframes_near,
            cut::stage_caption_png,
            cut::clear_staged_captions,
            cut::stage_merge_dir,
            cut::stage_concat_list,
            cut::stage_lut_cube,
            cut::clear_staged_merges,
            cut::stage_tieng_dir,
            cut::discard_staged_tieng,
            cut::clear_staged_tieng,
            cut::save_text_file,
            cut::run_cut,
            waveform::extract_waveform,
            cut::cancel_cut,
            // V7 (25/08): quét chuyển động + độ sáng cho highlight; huỷ dùng lại cancel_cut vì
            // lượt quét đăng ký vào cùng sổ Running với lượt cắt.
            cut::quet_chuyen_dong,
            cut::quet_ranh_canh,
            // F5 (31/08): lượt ĐO của chuẩn âm lượng cả băng — trả CHỮ (JSON loudnorm trên
            // stderr) chứ không cỡ file, nên không dùng lại được run_cut. Huỷ vẫn là cancel_cut.
            cut::do_am_luong,
            // File dự án Fast Cut `.fastcut.json` (15/08): chọn + đọc; ghi dùng lại save_text_file.
            cut::pick_project_file,
            cut::read_text_file,
            cut::doc_file_phien,
            // HM-FC-04: nối lại nguồn mất khi mở dự án — hỏi thiếu gì, quét thư mục.
            noilai::loc_file_thieu,
            noilai::tim_file_theo_ten,
            // Nhật ký quay .xlsx (04/09): sheet đầu → hàng chuỗi kiểu Excel-CSV; importer ghép
            // thành CSV rồi đi đúng đường parseCsv — không có nhánh nhập thứ hai.
            xlsx::read_log_xlsx,
            phude::whisper_status,
            phude::whisper_tai_model,
            phude::nghe_ra_chu,
            phude::whisper_xoa_model,
            phude::whisper_chon_model,
            phude::whisper_chon_kho,
            phude::whisper_dat_kho,
            // ── WORKSPACE DOWNLOAD (16/08) ───────────────────────────────────────────────────
            download::ytdlp_status,
            download::ffmpeg_location,
            download::probe_url,
            download::run_download,
            download::cancel_download,
            download::cleanup_temp,
            download::read_clipboard,
            download::default_download_dir,
            download::pick_download_dir,
            download::dir_is_writable,
            download::reveal_in_finder,
            download::open_path,
            download::update_ytdlp,
            // Kiểm bản mới của yt-dlp mà KHÔNG tải (28/08, mũi UPDATE): khối Engine của Config
            // Hub phải trả lời được «đang là bản mới nhất chưa» trước khi mời người dùng tải 35 MB.
            download::ytdlp_latest_version,
            // ── DỌN DUNG LƯỢNG (20/08) ──────────────────────────────────────────────────────
            // KHÔNG gate nào canh hai lệnh này: check:cut:ipc chỉ quét src/cut/**, mà phía JS
            // gọi từ src/lib/storage.ts. Quên đăng ký là gate xanh hết nhưng chạy thì «command
            // not found», và storage.ts nuốt lỗi nên bảng chỉ lặng lẽ trống.
            dondep::storage_report,
            dondep::storage_purge,
            // ── WORKSPACE MINIMAX · MODEL MANAGER ──────────────────────────────────────────
            // Gate check:minimax:model-manifest soát danh sách này khớp host.ts — quên đăng ký
            // là «command not found» lúc chạy dù mọi gate TS xanh (vết xe dondep 20/08).
            minimax::minimax_model_status,
            minimax::minimax_download_estimate,
            minimax::minimax_choose_model_root,
            minimax::minimax_set_model_root,
            minimax::minimax_delete_package,
            minimax::minimax_move_model_root,
            minimax::minimax_download_package,
            minimax::minimax_pause_download,
            minimax::minimax_resume_download,
            minimax::minimax_cancel_download,
            minimax::minimax_accept_model_license,
            minimax::minimax_open_model_folder,
            // ── WORKSPACE MINIMAX · GENERATE ───────────────────────────────────────────────
            // Cùng gate soát với nhóm trên; event tiến độ đi kênh riêng minimax://generate.
            minimax::minimax_status,
            minimax::minimax_generate,
            minimax::minimax_cancel_generate,
            minimax::minimax_release_memory,
            minimax::minimax_open_output_folder,
            // Output folder + persistent history/library — pick the output folder, check which
            // files still exist, delete ONE output video (confirmed by name in the UI, with a
            // multi-layer safety net in Rust).
            minimax::minimax_choose_output_dir,
            minimax::minimax_probe_outputs,
            minimax::minimax_delete_output,
            // Mode «Phóng to»: FFMPEG đóng kèm (mặc định) hoặc Real-ESRGAN (`phongto_ai`), KHÔNG
            // qua bridge h3 — engine không có đường super-resolution nào (xem đầu
            // `minimax/phongto.rs`). Event tiến độ đi kênh riêng `minimax://upscale`.
            minimax::phongto::minimax_upscale_probe,
            minimax::phongto::minimax_upscale_start,
            minimax::phongto::minimax_upscale_cancel,
            minimax::phongto_ai::minimax_upscale_ai_san_sang,
            // HM-AI-01 «tiếp cảnh»: trích khung cuối thật (ffmpeg đóng kèm, xem minimax/khungcuoi.rs).
            minimax::khungcuoi::minimax_extract_last_frame,
            // HM-AI-16 hàng chờ nhiều lượt (sổ bền sessions/minimax-queue.json, kênh minimax://queue).
            minimax::hangcho::minimax_queue_list,
            minimax::hangcho::minimax_queue_add,
            minimax::hangcho::minimax_queue_run,
            minimax::hangcho::minimax_queue_cancel,
            minimax::hangcho::minimax_queue_remove,
            minimax::hangcho::minimax_queue_move,
            minimax::hangcho::minimax_queue_retry,
            // ── FAST CUT · WATERMARK REMOVAL ───────────────────────────────────────────────
            // Event tiến độ đi kênh riêng `watermark://queue`. Quên đăng ký một lệnh
            // ở đây là «command not found» lúc chạy dù mọi gate TS xanh (vết xe dondep 20/08).
            watermark::watermark_detect,
            watermark::watermark_run,
            watermark::watermark_cancel,
            watermark::watermark_capabilities,
            watermark::watermark_queue_status,
            watermark::watermark_model_status,
            watermark::watermark_retry,
            watermark::watermark_clear_finished,
            watermark::watermark_discard_staged,
            // ── TAB AI · SINH ẢNH (sd-cli) ─────────────────────────────────────────────────
            sdcpp::sdcpp_kho_san_sang,
            sdcpp::sdcpp_sinh_anh,
            sdcpp::sdcpp_stage_png,
            sdcpp::sdcpp_huy,
            // Ba lệnh chọn/đổi/mở kho trọng số (31/08) — cùng khuôn ba lệnh model root của
            // MiniMax. Quên một dòng ở đây là vết xe `drag_text` 20/08: hàm có, JS gọi đúng
            // tên, cú bấm đơn giản KHÔNG LÀM GÌ.
            sdcpp::sdcpp_chon_kho,
            sdcpp::sdcpp_dat_kho,
            sdcpp::sdcpp_xoa_trong_so,
            sdcpp::sdcpp_doi_kho,
            sdcpp::sdcpp_mo_kho,
            sdcpp::sdcpp_tai_trong_so,
            sdcpp::sdcpp_luu_anh,
            // HM-AI-20 lát 1: nút chữ AI hỏi trạng thái thật (người gọi `src/lib/llm/cuaLlm.ts`, gõ
            // thẳng tên lệnh để phép 5 của `check-drop.mjs` thấy).
            chu_llm::llm_san_sang,
            chu_llm::llm_sinh,
            chu_llm::llm_huy,
            // HM-AI-21: giọng đọc tiếng Việt (người gọi `src/cut/engine/giongDoc.ts`; Huỷ = `cut::cancel_cut`).
            giong_doc::giong_doc_danh_sach,
            giong_doc::giong_doc_tao,
            // ── KHO PHÓNG TO AI (04/09) — bộ tám lệnh kho, cùng khuôn sdcpp nhưng sổ riêng ──
            esrgan::esrgan_kho_san_sang,
            esrgan::esrgan_chon_kho,
            esrgan::esrgan_dat_kho,
            esrgan::esrgan_mo_kho,
            esrgan::esrgan_tai_trong_so,
            esrgan::esrgan_huy,
            esrgan::esrgan_xoa_trong_so,
            esrgan::esrgan_doi_kho,
            // ── KHO DÒ VẬT THỂ (04/09) — cùng bộ tám lệnh, sổ riêng ────────────────────────
            yolox::yolox_kho_san_sang,
            yolox::yolox_chon_kho,
            yolox::yolox_dat_kho,
            yolox::yolox_mo_kho,
            yolox::yolox_tai_trong_so,
            yolox::yolox_huy,
            yolox::yolox_xoa_trong_so,
            yolox::yolox_doi_kho,
            // ── KHO CHỌN VÙNG (04/09 chiều) — cùng bộ tám lệnh, sổ riêng ───────────────────
            sam::sam_kho_san_sang,
            sam::sam_chon_kho,
            sam::sam_dat_kho,
            sam::sam_mo_kho,
            sam::sam_tai_trong_so,
            sam::sam_huy,
            sam::sam_xoa_trong_so,
            sam::sam_doi_kho,
            // ── KHO DÒ THEO MÔ TẢ (05/09) — cùng bộ tám lệnh, sổ riêng ─────────────────────
            gdino::gdino_kho_san_sang,
            gdino::gdino_chon_kho,
            gdino::gdino_dat_kho,
            gdino::gdino_mo_kho,
            gdino::gdino_tai_trong_so,
            gdino::gdino_huy,
            gdino::gdino_xoa_trong_so,
            gdino::gdino_doi_kho,
            depth::depth_kho_san_sang,
            depth::depth_chon_kho,
            depth::depth_dat_kho,
            depth::depth_mo_kho,
            depth::depth_tai_trong_so,
            depth::depth_huy,
            depth::depth_xoa_trong_so,
            depth::depth_doi_kho,
            facerestore::facerestore_kho_san_sang,
            facerestore::facerestore_chon_kho,
            facerestore::facerestore_dat_kho,
            facerestore::facerestore_mo_kho,
            facerestore::facerestore_tai_trong_so,
            facerestore::facerestore_huy,
            facerestore::facerestore_xoa_trong_so,
            facerestore::facerestore_doi_kho,
            // ── TAB AI · ĐƯỜNG KẾT QUẢ VỀ ĐĨA ─────────────────────────────────────────────────
            // Người gọi là `src/lib/aiEraseCua.ts` — NGOÀI `src/cut/**`, nên `check:cut:ipc`
            // KHÔNG canh ba dòng này (đúng vết xe `dondep` ghi ở trên). Canh nó là phép 5 của
            // `check-drop.mjs` — và để phép ấy THẤY được, `aiEraseCua.ts` gõ thẳng tên lệnh tại
            // chỗ gọi thay vì đi qua một bọc `invokeTauri(cmd, …)` — cộng gate riêng `check:ai:vedia`.
            aive::ai_stage_result,
            aive::ai_keep_result,
            aive::ai_discard_result,
            // ── TIẾN TRÌNH MỒ CÔI CỦA LẦN CHẠY TRƯỚC (HM-KT-25) — hỏi Boss rồi mới dừng.
            // Người gọi: `src/lib/tienTrinhMoCoi.ts` (NGOÀI `src/cut/**` ⇒ phép 5 của check-drop canh).
            so_nhom::tien_trinh_mo_coi,
            so_nhom::dung_tien_trinh_mo_coi,
            so_nhom::bo_qua_tien_trinh_mo_coi,
            // ── CANH VIỆC TREO (HM-AI-10 + HM-KT-09) — chip header hỏi/hoãn; KHÔNG lệnh nào
            // giết gì. Người gọi: `src/lib/canhTreo.ts` (NGOÀI `src/cut/**` ⇒ phép 5 check-drop canh).
            giamsat::canh_hoan,
            giamsat::canh_hien_tai,
        ])
        .build(context)
        .expect("could not build the Retouch Engine window")
        .run(move |app, event| {
            // ĐÓNG APP GIỮA VIỆC PHẢI CÓ MỘT LỜI — nhưng KHÔNG hỏi ở đây nữa (SH-01, 22/08).
            // `ExitRequested { code: None }` chỉ phát SAU khi cửa sổ cuối đã Destroyed
            // (tauri-runtime-wry 2.11.4 lib.rs:4310): hỏi ở đây là hỏi khi cửa sổ đã biến mất,
            // và «Ở lại» là một app sống không cửa sổ (không có handler Reopen). Câu hỏi dời lên
            // `confirm_quit_if_busy`, gọi từ webview NGAY lúc CloseRequested — cửa sổ còn nguyên.
            // Nhánh này giữ lại đúng một việc: ghi log nếu có ai thoát khi còn bận (lưới chẩn đoán).
            if let tauri::RunEvent::ExitRequested { code: None, .. } = &event {
                if dang_ban(app) {
                    vongdoi::ghi_stderr_log(
                        vongdoi::engine_logs_dir(app),
                        "[retouch] thoát khi còn việc chạy dở (đã xác nhận ở hộp thoại hoặc cờ kẹt)",
                    );
                }
            }
            // KILL THE ENGINE WHEN THE APP EXITS. It is a detached process listening on a socket; a
            // closed window that leaves it running means the next launch finds a stale service, and
            // an operator who quits mid-export has a batch still writing files they think they
            // stopped.
            if let tauri::RunEvent::Exit = event {
                // `sang_doi_moi` tăng đời TRƯỚC khi kill: luồng stdout thấy EOF sẽ không tự spawn
                // lại một engine mới cho một app đang thoát (SH-12).
                state.sang_doi_moi();
                // Cùng lẽ ấy cho workspace Cut: mọi ffmpeg đang cắt chết theo cửa sổ, và thư mục
                // caption tạm của tiến trình này được dọn — bản FastCut độc lập chưa từng làm hai
                // việc này lúc thoát.
                if let Some(running) = app.try_state::<cut::Running>() {
                    running.kill_all();
                }
                // Và cho workspace Download: một lô đang tải mà đóng cửa sổ thì mọi yt-dlp — CÙNG
                // với ffmpeg mà nó tự spawn để ghép — phải chết theo. Giết theo NHÓM tiến trình,
                // xem `lenh::kill_group`.
                if let Some(running) = app.try_state::<download::Running>() {
                    running.kill_all();
                }
                // And curl downloading a MiniMax model: it dies with the app but KEEPS `.part` — the
                // next launch resumes at the right offset with `--continue-at -` (quit = a clean stop).
                if let Some(tai) = app.try_state::<minimax::download::TaiModel>() {
                    tai.kill_all();
                }
                // AI TAB: clean the AI result temp area — rule 2 of `aive.rs`, «a temp file must
                // have an owner». Anything Boss pressed «Keep» on is already a real file next to the
                // original and not in this area; what is left here is exactly what nobody claimed.
                aive::clear_in(&aive::san_tam());
                // §O — và KHÔNG để một `sd-cli` nào sống sót. Tiến trình mồ côi ở đây giữ ~7 GB
                // RAM và đốt GPU: Đại ca đóng app xong vẫn nghe quạt chạy hết công suất.
                sdcpp::dong_het(app);
                esrgan::dong_het(app);
                chu_llm::dong_het(app);
                yolox::dong_het(app);
                sam::dong_het(app);
                gdino::dong_het(app);
                depth::dong_het(app);
                facerestore::dong_het(app);
                // And the H3 bridge: a clean shutdown (the bridge cancels its job + releases Metal),
                // after 2 s kill the whole group — h3 spawns ffmpeg children, so kill by pgid and
                // never leave an orphan process. The job's partial output is cleaned in shutdown.
                if let Some(rt) = app.try_state::<minimax::MiniMaxRuntime>() {
                    rt.shutdown();
                }
                // Và ffmpeg của mũi XOÁ WATERMARK (Fast Cut). Thiếu dòng này thì đóng app giữa
                // một lô đang xoá, ffmpeg vẫn ghi tiếp — đúng bệnh mà `cut::Running::kill_all`
                // ngay trên kia chữa. Không đi qua `try_state` vì sổ hàng đợi của mũi này là
                // singleton toàn tiến trình (đầu `watermark.rs`) — `kill_all()` tự tìm lấy sổ.
                watermark::kill_all();
                // Bản sạch XEM TRƯỚC của mũi xoá watermark (FC-LUỒNG 29/08) nằm trong sân tạm
                // của app (`watermark::san_xem_truoc`) — ffmpeg của mũi vừa bị kill_all ngay
                // trên, giờ dọn nguyên sân; đảo thứ tự là xoá dưới chân một ffmpeg đang ghi.
                watermark::clear_staging();
                // File convert dở của Download nằm trong sân tạm CỦA APP (không phải thư mục
                // Tải về — xem `download::convert_staging_dir`): ffmpeg vừa bị kill_all ở trên,
                // giờ dọn nguyên sân — thứ tự này bắt buộc, xoá trước là xoá dưới chân nó.
                download::clear_convert_staging();
                let _ = cut::clear_staging(&cut::staging_dir());
                // Mảnh merge là video, nặng hơn caption PNG nhiều lần — thoát giữa batch mà
                // không dọn là temp_dir phình theo từng lần render gộp dở dang.
                let _ = cut::clear_staged_merges();
                // Sân TIẾNG TÁCH RA — nó cố ý sống lâu hơn một lô render (xem chú thích ở
                // `cut::tieng_staging_dir`), nên nó KHÔNG được `clear_staged_merges` dọn hộ và
                // phải có dòng riêng ở đây. Một dự án 30 clip đã tách tiếng là 30 file `.m4a`.
                let _ = cut::clear_staged_tieng();
                // LƯỚI CUỐI (HM-KT-25): con CỦA app này còn trong sổ tiến trình mà vẫn chạy sau
                // mọi `kill_all` ở trên ⇒ dừng (đo 24/09: curl/whisper của `phude` không có dòng
                // nào ở đây). Không còn ai thì chỉ tốn một lượt đọc thư mục.
                so_nhom::dong_het_cua_minh();
            }
        });
}

#[cfg(test)]
mod tests {
    use super::*;

    /// SH-12: tự spawn lại sau crash đúng MỘT lần trong 60 s — lần hai trong cooldown bị từ chối
    /// (giữ đỏ), qua cooldown thì lại được. Đồng hồ truyền vào nên test không phải ngủ 60 s.
    #[test]
    fn respawn_mot_lan_moi_60s() {
        let st = ServiceState::default();
        let t0 = Instant::now();
        assert!(st.cho_phep_respawn(t0), "lần đầu phải được");
        assert!(!st.cho_phep_respawn(t0 + Duration::from_secs(30)), "lần hai trong 60 s phải bị chặn");
        assert!(st.cho_phep_respawn(t0 + Duration::from_secs(61)), "qua cooldown phải được lại");
    }

    /// `sang_doi_moi` tăng đời rồi mới đưa slot về Pending: luồng stdout đời cũ so generation lệch
    /// → không ghi Failed đè, không tự spawn lại (restart có chủ ý / Exit không thành vòng lặp).
    #[test]
    fn sang_doi_moi_tang_doi_va_reset_slot() {
        let st = ServiceState::default();
        *st.slot.lock().unwrap() = ServiceSlot::Ready("http://127.0.0.1:1".into());
        let doi_cu = st.generation.load(Ordering::SeqCst);
        let doi_moi = st.sang_doi_moi();
        assert_eq!(doi_moi, doi_cu + 1);
        assert_eq!(st.generation.load(Ordering::SeqCst), doi_moi);
        assert!(*st.slot.lock().unwrap() == ServiceSlot::Pending);
        // Ảnh chụp cho `service_status` nói đúng ba trạng thái.
        assert_eq!(st.snapshot().state, "pending");
        *st.slot.lock().unwrap() = ServiceSlot::Failed(vongdoi::ly_do_tu_ma_thoat(Some(86)));
        let snap = st.snapshot();
        assert_eq!(snap.state, "failed");
        assert_eq!(snap.reason.map(|r| r.kind), Some("no_python312"));
    }
}
