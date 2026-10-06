//! BridgeManager — owner of the sky-h3-bridge process.
//!
//! ONE ledger, ONE lock (the ledger pattern of cut.rs/download.rs): child + stdin + generation
//! number sit behind one Mutex; every «look up, then write» pair is one whole critical section.
//! NOBODY holds the lock while waiting for generate — generate lives on the other side of the
//! pipe; here there is only a one-line command write and a reader thread for events, so
//! cancel/status always get through.
//!
//! A DEAD BRIDGE DOES NOT KILL THE APP: on EOF/garbage the reader marks it dead and sends the sink
//! an error event; the next generate spawns a new bridge. The GENERATION number (`doi`) stops
//! ghost threads: a reader of an old generation that sees the ledger has moved on retires
//! quietly — the same pattern as ServiceState's `sang_doi_moi` (SH-12).
//!
//! KILL THE WHOLE TREE: h3 spawns ffmpeg itself via posix_spawnp — killing only the bridge leaves an
//! orphan ffmpeg still writing the MP4. `process_group(0)` before spawn + `/bin/kill -<pgid>`
//! (`lenh::kill_group`).

use std::io::{BufRead, BufReader, Write};
use std::path::PathBuf;
use std::process::{Child, ChildStdin, Stdio};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use super::nhatky;
use super::protocol::{parse_event, BridgeEvent, BridgeRequest};
use super::types::LoiModel;
use crate::lenh::{kill_group, lenh};

/// Nơi mọi event bridge đổ về — minimax.rs cắm emitter Tauri + sổ job vào đây.
pub type SuKienSink = Arc<dyn Fn(BridgeEvent) + Send + Sync>;

/// Đường chạy bridge — minimax.rs giải xong path rồi đưa vào, manager không tự đi tìm.
#[derive(Debug, Clone)]
pub struct CauHinhBridge {
    pub binary: PathBuf,
    /// CWD = thư mục chứa h3_shaders.metal — upstream mở shader bằng đường TƯƠNG ĐỐI
    /// (h3_gpu.m), xem README bridge.
    pub cwd: PathBuf,
    /// H3_FFMPEG/H3_FFPROBE… — trỏ sidecar đóng gói, không bắt máy người dùng có Homebrew.
    pub env: Vec<(String, String)>,
}

struct SoBridge {
    child: Option<Child>,
    stdin: Option<ChildStdin>,
    /// Số đời — tăng mỗi lần spawn/kill; reader thread mang đời của nó để tự biết mình ma.
    doi: u64,
    /// Shutdown CHỦ ĐÍCH đang diễn ra — EOF lúc này không phải «chết bất thường».
    dang_dong: bool,
}

pub struct BridgeManager {
    /// Arc vì reader thread cần một tay nắm 'static vào sổ (managed state của Tauri không cho
    /// mượn 'static ra thread thường) — vẫn là MỘT khoá duy nhất.
    so: Arc<Mutex<SoBridge>>,
}

impl Default for BridgeManager {
    fn default() -> Self {
        BridgeManager {
            so: Arc::new(Mutex::new(SoBridge { child: None, stdin: None, doi: 0, dang_dong: false })),
        }
    }
}

/* `kill_group` — bản cục bộ ĐÃ GỠ 30/08. Doc của nó tự khai là «nguyên văn khuôn download.rs»,
   và đo lại thì đúng trùng từng byte, nên hai bản gộp về `lenh.rs` (cùng lẽ với ba bản
   `command()` gộp 27/08). TERM cho h3 kịp buông Metal, KILL cho ca không phản hồi — thân hàm
   không đổi một dòng. */

impl BridgeManager {
    fn khoa(&self) -> std::sync::MutexGuard<'_, SoBridge> {
        self.so.lock().expect("sổ bridge poisoned")
    }

    /// Bridge còn sống không — «sống» là child có mặt và chưa thoát.
    pub fn is_running(&self) -> bool {
        let mut so = self.khoa();
        match so.child.as_mut() {
            Some(c) => matches!(c.try_wait(), Ok(None)),
            None => false,
        }
    }

    /// Make sure the bridge is alive — dead or absent ⇒ spawn it from the configuration. Strictly
    /// LAZY: nothing calls this at app launch (the test `construct_khong_spawn` pins that).
    pub fn ensure_started(&self, cau_hinh: &CauHinhBridge, sink: SuKienSink) -> Result<(), LoiModel> {
        let mut so = self.khoa();
        if let Some(c) = so.child.as_mut() {
            if matches!(c.try_wait(), Ok(None)) {
                return Ok(()); // đang sống — không spawn bản thứ hai
            }
            // Xác chết còn trong sổ — gặt rồi dọn chỗ.
            let _ = c.wait();
            so.child = None;
            so.stdin = None;
        }

        let mut cmd = lenh(&cau_hinh.binary);
        cmd.current_dir(&cau_hinh.cwd)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());
        for (k, v) in &cau_hinh.env {
            cmd.env(k, v);
        }
        #[cfg(unix)]
        {
            use std::os::unix::process::CommandExt;
            cmd.process_group(0); // giết được cả ffmpeg mà h3 spawnp — xem kill_group
        }
        // SỔ: đường binary + CWD + env là ba thứ đầu tiên phải biết khi một ca hỏng trên máy
        // người dùng («bridge nào đang chạy?»). Ghi TRƯỚC spawn để cả ca spawn-hỏng cũng có vết.
        nhatky::ghi(
            "SYS ",
            &format!(
                "spawn bridge binary={} cwd={} env={}",
                cau_hinh.binary.display(),
                cau_hinh.cwd.display(),
                cau_hinh
                    .env
                    .iter()
                    .map(|(k, v)| format!("{k}={v}"))
                    .collect::<Vec<_>>()
                    .join(" ")
            ),
        );
        let mut child = cmd.spawn().map_err(|e| {
            LoiModel::moi("ENGINE_MISSING", format!("không chạy được sky-h3-bridge: {e}"))
        })?;

        let stdout = child.stdout.take().ok_or_else(|| LoiModel::moi("IO_ERROR", "bridge không có stdout"))?;
        let stderr = child.stderr.take();
        so.stdin = child.stdin.take();
        so.doi += 1;
        so.dang_dong = false;
        let doi_nay = so.doi;
        let pid = child.id();
        so.child = Some(child);
        drop(so);

        // ── stdout reader: JSONL → sink. A garbage line = broken protocol → kill + report. ──
        let sink_stdout = Arc::clone(&sink);
        let quan_ly = self.so_arc();
        std::thread::Builder::new()
            .name("minimax-bridge-stdout".into())
            .spawn(move || {
                let reader = BufReader::new(stdout);
                for dong in reader.lines() {
                    let Ok(dong) = dong else { break };
                    if dong.trim().is_empty() {
                        continue;
                    }
                    // Mọi event vào sổ NGUYÊN VĂN trước khi parse: dòng làm parser gãy cũng phải
                    // đọc lại được, không thì «BRIDGE_PROTOCOL_BROKEN» là một kết luận không
                    // chứng minh nổi.
                    nhatky::ghi("EVT ", &dong);
                    match parse_event(&dong) {
                        Ok(ev) => sink_stdout(ev),
                        Err(loi) => {
                            // Protocol gãy: KHÔNG đoán mò — coi bridge hỏng, giết, báo một
                            // event lỗi không địa chỉ (requestId "") cho runtime gán vào job.
                            eprintln!("[minimax] bridge nói dòng lạ ({loi}): {dong}");
                            let mut so = quan_ly.lock().expect("sổ bridge poisoned");
                            if so.doi == doi_nay {
                                if let Some(mut c) = so.child.take() {
                                    so.stdin = None;
                                    drop(so);
                                    kill_group(pid);
                                    let _ = c.kill();
                                    let _ = c.wait();
                                } else {
                                    drop(so);
                                }
                                sink_stdout(BridgeEvent::Error {
                                    request_id: String::new(),
                                    code: "BRIDGE_PROTOCOL_BROKEN".into(),
                                    message: loi,
                                });
                            }
                            return;
                        }
                    }
                }
                // EOF: the bridge exited. Intended (our own shutdown/kill) ⇒ stay quiet; abnormal ⇒
                // clean the ledger + report — the app does NOT die with it; the next generate spawns a new one.
                let mut so = quan_ly.lock().expect("sổ bridge poisoned");
                if so.doi == doi_nay && !so.dang_dong {
                    let con = so.child.take();
                    so.stdin = None;
                    drop(so);
                    // Bridge chết kiểu crash/jetsam thì cháu (ffmpeg h3 `posix_spawnp`) mồ côi mà vẫn
                    // mang nhóm của nó — quét cả nhóm TRƯỚC khi báo (E5 26/09: cháu `sleep` sống tiếp
                    // sau cú SIGKILL cho tới khi app thoát; phép `e5_bridge_that_bi_giet_giua_muc_2`).
                    kill_group(pid);
                    if let Some(mut c) = con {
                        let _ = c.wait();
                    }
                    sink_stdout(BridgeEvent::Error {
                        request_id: String::new(),
                        code: "BRIDGE_DIED".into(),
                        message: "sky-h3-bridge thoát bất thường".into(),
                    });
                }
            })
            .map_err(|e| LoiModel::moi("IO_ERROR", format!("không mở được reader bridge: {e}")))?;

        // ── stderr reader: human-readable log — NEVER fed to the protocol parser. ──
        if let Some(stderr) = stderr {
            let _ = std::thread::Builder::new().name("minimax-bridge-stderr".into()).spawn(move || {
                for dong in BufReader::new(stderr).lines() {
                    let Ok(dong) = dong else { break };
                    // ĐÂY là đường đã nuốt mất «Unrecognized option 'preset'» của ca 28/08 —
                    // eprintln! vào một .app không console là ghi vào hư không. Nay vào sổ.
                    nhatky::ghi("ERR ", &dong);
                    eprintln!("[minimax] {dong}");
                }
            });
        }
        Ok(())
    }

    /// Tay nắm sổ cho reader thread — cùng một Arc, cùng một khoá.
    fn so_arc(&self) -> Arc<Mutex<SoBridge>> {
        Arc::clone(&self.so)
    }

    /// Gửi MỘT dòng lệnh xuống bridge đang sống. Trả id để caller đối chiếu event.
    pub fn request(&self, req: &BridgeRequest) -> Result<String, LoiModel> {
        let mut so = self.khoa();
        let Some(stdin) = so.stdin.as_mut() else {
            return Err(LoiModel::moi("ENGINE_MISSING", "bridge chưa chạy"));
        };
        let dong = req
            .thanh_dong()
            .map_err(|e| LoiModel::moi("IO_ERROR", format!("không serialize được request: {e}")))?;
        // Dòng lệnh NGUYÊN VĂN — đây chính là «tham số thật gửi cho h3» mà một cuộc điều tra
        // cần: khổ, số frame, steps, reuse, layers, cache, ssdStreaming, previewDenoise.
        nhatky::ghi("CMD ", &nhatky::che_giau(dong.trim_end()));
        stdin
            .write_all(dong.as_bytes())
            .and_then(|_| stdin.flush())
            .map_err(|e| LoiModel::moi("ENGINE_MISSING", format!("bridge không nhận lệnh: {e}")))?;
        Ok(req.id.clone())
    }

    /// Kill the whole process group NOW — the Tauri-side fallback when a soft cancel does not take.
    pub fn kill_now(&self) {
        let lay = {
            let mut so = self.khoa();
            so.dang_dong = true; // EOF sắp tới là chủ đích — reader không báo «chết bất thường»
            so.stdin = None;
            so.child.take()
        };
        if let Some(mut c) = lay {
            kill_group(c.id());
            let _ = c.kill();
            let _ = c.wait();
        }
    }

    /// Thoát tử tế lúc app đóng: bảo bridge shutdown, chờ ngắn, không nghe thì giết cả nhóm.
    pub fn shutdown(&self) {
        {
            let mut so = self.khoa();
            so.dang_dong = true;
            if let Some(stdin) = so.stdin.as_mut() {
                // Đi qua đúng khuôn protocol thay vì chuỗi tay — một nguồn sự thật với serde.
                if let Ok(dong) = super::protocol::BridgeRequest::moi("exit", super::protocol::BridgeCmd::Shutdown)
                    .thanh_dong()
                {
                    let _ = stdin.write_all(dong.as_bytes());
                    let _ = stdin.flush();
                }
            }
            so.stdin = None; // đóng ống — bridge còn thêm đường EOF để tự thoát
        }
        // Chờ tối đa ~2s cho h3 buông Metal — quá thì cưỡng chế (app đang thoát, không ai đợi lâu).
        for _ in 0..20 {
            if !self.is_running() {
                let mut so = self.khoa();
                if let Some(mut c) = so.child.take() {
                    let _ = c.wait();
                }
                return;
            }
            std::thread::sleep(Duration::from_millis(100));
        }
        self.kill_now();
    }
}

// ═════════════════════════════════════════════════════════════════════════════════════════════
#[cfg(test)]
mod tests {
    use super::*;
    use crate::minimax::protocol::BridgeCmd;
    /* `Command` chỉ còn CHỖ NÀY cần, sau khi `kill_group` dời sang `lenh.rs` (30/08) — phép thử
       dưới đây cố tình giết child KHÔNG đi qua manager để mô phỏng một cú crash. Khai trong mod
       test thay vì đầu file: đầu file là bản build thật, và ở đó không còn ai spawn gì cả. */
    use std::process::Command;
    use std::sync::mpsc;

    /// Bridge THẬT đã staged bởi dong-goi-h3.sh — không có thì test tự nói «bỏ qua» thay vì đỏ
    /// oan (lệ check:cut:args:sidecar). Cả bộ vòng đời dưới đây chạy KHÔNG cần model.
    fn binary_that() -> Option<PathBuf> {
        let p = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .join("binaries/sky-h3-bridge-aarch64-apple-darwin");
        p.is_file().then_some(p)
    }

    fn sink_kenh() -> (SuKienSink, mpsc::Receiver<BridgeEvent>) {
        let (tx, rx) = mpsc::channel();
        // Mutex quanh Sender: SuKienSink đòi Sync, mpsc::Sender chỉ chắc chắn Send trên mọi
        // toolchain — khoá rẻ hơn một giả định phiên bản.
        let tx = Mutex::new(tx);
        (Arc::new(move |ev| { let _ = tx.lock().unwrap().send(ev); }), rx)
    }

    /// Constructing spawns NOTHING — app launch must not create any H3 process.
    #[test]
    fn construct_khong_spawn() {
        let m = BridgeManager::default();
        assert!(!m.is_running());
    }

    /// Vòng đời thật: ready → probe root ma = MODEL_LAYOUT_INVALID → shutdown sạch.
    #[test]
    fn vong_doi_probe_loi_roi_shutdown() {
        let Some(bin) = binary_that() else {
            eprintln!("bỏ qua: chưa có binaries/sky-h3-bridge (chạy dong-goi-h3.sh)");
            return;
        };
        let (sink, rx) = sink_kenh();
        let cfg = CauHinhBridge { binary: bin, cwd: std::env::temp_dir(), env: vec![] };
        let m = BridgeManager::default();
        m.ensure_started(&cfg, Arc::clone(&sink)).unwrap();
        assert!(m.is_running());
        // ensure_started lần hai khi đang sống là no-op — không spawn bản thứ hai.
        m.ensure_started(&cfg, Arc::clone(&sink)).unwrap();

        let ready = rx.recv_timeout(Duration::from_secs(5)).unwrap();
        assert!(matches!(ready, BridgeEvent::Ready { .. }), "event đầu phải là ready, ra {ready:?}");

        m.request(&BridgeRequest::moi("p1", BridgeCmd::Probe { model_root: "/khong/he/ton/tai".into() }))
            .unwrap();
        match rx.recv_timeout(Duration::from_secs(10)).unwrap() {
            BridgeEvent::Error { request_id, code, .. } => {
                assert_eq!(request_id, "p1");
                assert_eq!(code, "MODEL_LAYOUT_INVALID");
            }
            khac => panic!("probe root ma phải ra error, ra {khac:?}"),
        }

        m.shutdown();
        assert!(!m.is_running());
        // Shutdown chủ đích: KHÔNG được có event BRIDGE_DIED «chết bất thường».
        while let Ok(ev) = rx.recv_timeout(Duration::from_millis(300)) {
            if let BridgeEvent::Error { code, .. } = &ev {
                assert_ne!(code, "BRIDGE_DIED", "shutdown chủ đích mà reader báo chết bất thường");
            }
        }
    }

    /// The bridge is KILLED UNEXPECTEDLY (simulated H3 crash): the reader must report BRIDGE_DIED,
    /// the app lives, and ensure_started afterwards brings up a NEW bridge.
    #[test]
    fn chet_bat_thuong_bao_va_song_lai_duoc() {
        let Some(bin) = binary_that() else {
            eprintln!("bỏ qua: chưa có binaries/sky-h3-bridge (chạy dong-goi-h3.sh)");
            return;
        };
        let (sink, rx) = sink_kenh();
        let cfg = CauHinhBridge { binary: bin, cwd: std::env::temp_dir(), env: vec![] };
        let m = BridgeManager::default();
        m.ensure_started(&cfg, Arc::clone(&sink)).unwrap();
        let _ = rx.recv_timeout(Duration::from_secs(5)).unwrap(); // ready

        // Giết như một cú crash: lấy pid từ sổ qua kill_now nhưng KHÔNG đặt cờ dang_dong —
        // mô phỏng bằng /bin/kill thẳng vào child (không đi qua manager).
        let pid = {
            let mut so = m.khoa();
            so.child.as_mut().map(|c| c.id()).unwrap()
        };
        let _ = Command::new("/bin/kill").arg("-KILL").arg(format!("{pid}")).status();

        // Reader thấy EOF không chủ đích → BRIDGE_DIED.
        let mut thay_chet = false;
        for _ in 0..50 {
            match rx.recv_timeout(Duration::from_millis(200)) {
                Ok(BridgeEvent::Error { code, .. }) if code == "BRIDGE_DIED" => {
                    thay_chet = true;
                    break;
                }
                Ok(_) => {}
                Err(_) => {}
            }
            if thay_chet { break; }
        }
        assert!(thay_chet, "kill bridge phải sinh event BRIDGE_DIED");

        // Lần sau spawn lại được — «next request may spawn a fresh bridge».
        m.ensure_started(&cfg, Arc::clone(&sink)).unwrap();
        assert!(m.is_running());
        m.shutdown();
    }
}
