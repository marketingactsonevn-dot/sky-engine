//! ĐƯỜNG «ĐẸP» — xoá watermark bằng LaMa inpainting của engine Python (mũi CHẤT-LƯỢNG 29/08),
//! qua một WORKER BỀN (WM-01 · WM-03, 10/09).
//!
//! ═══════════════════════════════════════════════════════════════════════════════════════════
//! VÌ SAO CÓ ĐƯỜNG NÀY — removelogo là SUY DIỄN VIỀN, không phải inpaint
//! ═══════════════════════════════════════════════════════════════════════════════════════════
//! `removelogo` nội suy vùng mặt nạ từ các pixel NGOÀI viền — trên nền phẳng thì sạch, trên
//! nền CHI TIẾT (vân gỗ, chữ, da) nó để lại một mảng nhoè hình chữ nhật. Chuẩn Đại ca chỉ
//! đích danh là erasio: «xoá xong nền LIỀN LẠC như chưa từng có watermark». Nhà đã có sẵn
//! LaMa (`engine/retouch/inpaint_lama.py` — đúng model heal của Retouch): vùng watermark được
//! THAY bằng nội dung sinh từ nền lân cận thay vì kéo mờ từ viền.
//!
//! ═══════════════════════════════════════════════════════════════════════════════════════════
//! HÌNH DẠNG ĐƯỜNG CHẠY (10/09) — MỘT python sống qua nhiều clip, ffmpeg là CHILD-QUA-PIPE của nó
//! ═══════════════════════════════════════════════════════════════════════════════════════════
//! Trước 10/09 mỗi clip spawn một `python wm_lama.py` mới ⇒ mỗi clip trả ~1,5 s import + ~1,4 s
//! nạp model (đo 10/09: lô 4 clip tĩnh 38,4 s, trong đó ~11,6 s là trả oan). Nay Rust spawn
//! `python wm_lama.py --server` ĐÚNG MỘT LẦN, nói chuyện bằng JSON từng dòng qua stdin/stdout,
//! và giữ nó sống giữa các clip. Hai luật đi kèm, cả hai đều là hợp đồng với `watermark.rs`:
//!
//!   · HUỶ = GIẾT. Trong lúc một clip chạy, `Child` của worker nằm trong sổ `children` dưới
//!     `clip_id` ấy — y như child ffmpeg của đường «Nhanh» — nên `watermark_cancel`/`kill_all`
//!     giết nó mà không cần biết mục đang đi đường nào. Worker chết là mất model, clip kế
//!     spawn lại (~3 s). Cú huỷ là chuyện hiếm; một cơ chế huỷ THỨ HAI (lệnh «cancel» qua
//!     stdin, chờ python hợp tác) là một chỗ nữa để sinh tiến trình mồ côi.
//!   · NHẢ MODEL SAU 90 s KHÔNG VIỆC (WM-03) — do `watermark.rs::dong_ho_nha_model` cầm, không
//!     phải ở đây. Nhả bằng cách giết tiến trình: sạch hơn mọi `del` — RAM của model, của ORT,
//!     của numpy đi hết một lượt, đo được bằng `ps`.
//!
//! Script Python KHÔNG được để lại tiến trình mồ côi khi bị SIGKILL (luật §O — máy Đại ca là
//! máy sản xuất), nên mọi ffmpeg con của nó đều nối với nó bằng PIPE: python chết là SIGPIPE
//! giết decoder và EOF đóng encoder trong tích tắc. Giữa hai clip worker KHÔNG có ffmpeg con —
//! giết lúc idle là giết đúng một tiến trình. Đuôi `.part` encoder vừa đóng sau cú giết được
//! chính Rust dọn (`don_dau_vet`).
//!
//! 24/09 (HM-KT-01 mũi 2) — «tích tắc» ĐO ĐƯỢC là 79–108 ms (decoder) và 343–396 ms (encoder ghi
//! trailer + faststart vào `.part`), và lúc thoát app không ai dọn sau khoảng ấy. Nay worker đẻ qua
//! `lenh_nhom` (nhóm riêng) và `watermark::giet_con` giết CẢ NHÓM: hai ffmpeg chết cùng python.
//! Lưới pipe ở trên vẫn giữ — nó là lưới cho ca python bị giết bởi ai khác ngoài app.
//!
//! ═══════════════════════════════════════════════════════════════════════════════════════════
//! RƠI VỀ «NHANH» LÀ HÀNH VI, KHÔNG PHẢI LỖI
//! ═══════════════════════════════════════════════════════════════════════════════════════════
//! Máy không có engine Python / thiếu model → `tim_duong_dep` trả None NGAY LÚC XẾP HÀNG và mục
//! chạy đường removelogo — người dùng vẫn có file ra. Worker cũng có thể phát hiện muộn
//! (onnxruntime hỏng): nó phát `{"ev":"unavailable"}` lúc khởi động hoặc `error.unavailable`
//! giữa clip rồi tự thoát 3 — `chay_mot_muc` thấy `LoiTho::Unavailable` thì chạy lại bằng
//! removelogo thay vì báo hỏng một mục mà máy vẫn xoá được.

use std::io::{BufRead, BufReader, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, ChildStdin, ChildStdout, Stdio};
use std::sync::{Arc, Mutex};

use super::doiso::{BoMa, XuTieng};
use super::dovung::Vung;
use super::thamso::ThamSoXoa;

/// Chuỗi mà script in ra khi backend LaMa không chạy được — hợp đồng với
/// `engine/tools/wm_lama.py` (đơn lượt: stderr; server: `ev:"unavailable"`). Đổi bên nào thì
/// đổi cả hai.
pub const LAMA_UNAVAILABLE: &str = "LAMA_UNAVAILABLE";

/// Bộ đường dẫn đã KIỂM TRA TỒN TẠI của đường «Đẹp». Resolve MỘT lần lúc xếp hàng
/// (`watermark_run` có `AppHandle`; luồng thợ thì không) rồi đi theo mục.
#[derive(Debug, Clone)]
pub struct DuongDep {
    pub python: PathBuf,
    pub script: PathBuf,
    pub ffmpeg: PathBuf,
}

/// Tìm đường «Đẹp» trên máy này. `None` = máy không đủ đồ — mục sẽ đi đường «Nhanh».
///
/// Dùng ĐÚNG phép tìm engine/interpreter của service Retouch (`lib.rs`): bản cài đọc payload
/// trong resources, máy dev đọc `engine/` cạnh repo, venv thắng python hệ thống. Không chép
/// lại phép tìm là không có bản chép để trôi.
pub fn tim_duong_dep(app: &tauri::AppHandle) -> Option<DuongDep> {
    let engine = crate::engine_dir(app)?;
    let python = crate::interpreter(&engine)?;
    let script = engine.join("tools").join("wm_lama.py");
    let model = engine.join("models").join("lama_fp32.onnx");
    if !script.is_file() || !model.is_file() {
        return None;
    }
    let ffmpeg = crate::cut::find_binary("ffmpeg")?;
    Some(DuongDep { python, script, ffmpeg })
}

/// Giá trị chất lượng cho từng bộ mã — ĐÚNG phép đổi của `doiso::doi_so_xoa`, có test đối
/// chứng giữ cho hai bản không trôi khỏi nhau (`viec_lama_khop_phep_chat_luong_cua_doiso`).
fn chat_luong_cho(ma: BoMa, quality: u8) -> u32 {
    match ma {
        BoMa::VideoToolbox => u32::from(quality),
        BoMa::X264 => ((100.0 - f32::from(quality)) / 1.4).round().clamp(0.0, 51.0) as u32,
        BoMa::Mpeg4 => ((100 - u32::from(quality)) * 30 / 100 + 1).clamp(1, 31),
    }
}

/// MỘT VIỆC gửi cho worker — đúng khuôn dòng JSON `{"cmd":"clean", …}` mà `wm_lama.py --server`
/// đọc. Dựng bằng `serde_json` chứ không ghép chuỗi: đường dẫn có dấu, có nháy, có `\n` đều
/// phải đi nguyên vẹn, và đây là hợp đồng dây nên có test giữ khuôn.
#[derive(Debug, Clone, serde::Serialize, PartialEq)]
pub struct ViecLama {
    pub cmd: &'static str,
    pub id: String,
    pub input: String,
    pub output: String,
    pub regions: Vec<[u32; 4]>,
    pub ffmpeg: String,
    pub vcodec: String,
    pub vq: u32,
    pub audio: &'static str,
}

/// Dựng việc cho MỘT clip. Hàm THUẦN, có test.
///
/// Tám tham số là tám trường của hợp đồng dây — gom chúng vào một struct trung gian chỉ để
/// làm clippy im là thêm một tầng chép; `doiso::doi_so_xoa` cùng khuôn cũng đi đường này.
#[allow(clippy::too_many_arguments)]
pub fn viec_lama(
    duong: &DuongDep,
    clip_id: &str,
    nguon: &Path,
    ra: &Path,
    vung: &[Vung],
    ts: &ThamSoXoa,
    tieng: XuTieng,
    ma: BoMa,
) -> ViecLama {
    ViecLama {
        cmd: "clean",
        id: clip_id.to_string(),
        input: nguon.to_string_lossy().into_owned(),
        output: ra.to_string_lossy().into_owned(),
        regions: vung.iter().map(|v| [v.x, v.y, v.w, v.h]).collect(),
        ffmpeg: duong.ffmpeg.to_string_lossy().into_owned(),
        vcodec: ma.ten().into(),
        vq: chat_luong_cho(ma, ts.quality),
        audio: match tieng {
            XuTieng::Khong => "none",
            XuTieng::Chep => "copy",
            XuTieng::MaLai => "aac",
        },
    }
}

/// Đuôi `.part` mà script ghi dở — encoder ghi vào đây rồi python ĐỔI TÊN khi xong, để một cú
/// giết giữa chừng không bao giờ để lại một file mp4 cụt mang tên thành phẩm.
pub fn duong_part(ra: &Path) -> PathBuf {
    let mut ten = ra.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
    ten.push_str(".part");
    ra.with_file_name(ten)
}

/// Dọn dấu vết của một lượt hỏng/huỷ: file ra (nếu lượt này mới sinh nó) + file `.part`.
///
/// `.part` được thử xoá VÀI LẦN cách quãng: encoder của python nhận EOF sau cú giết vẫn cần
/// một nhịp để đóng trailer — xoá đúng lúc nó đang flush thì file mọc lại sau lưng mình.
fn don_dau_vet(ra: &Path, co_truoc: bool) {
    if !co_truoc {
        let _ = std::fs::remove_file(ra);
    }
    let part = duong_part(ra);
    for _ in 0..4 {
        let _ = std::fs::remove_file(&part);
        std::thread::sleep(std::time::Duration::from_millis(150));
        if !part.exists() {
            break;
        }
    }
}

/// Kết cục của một việc trên worker. Ba nhánh, ba cách xử KHÁC NHAU ở người gọi — nên là
/// enum chứ không phải `String` để so chữ.
#[derive(Debug)]
pub enum LoiTho {
    /// Backend LaMa không chạy được (lúc spawn, hoặc gãy giữa clip). Người gọi rơi về removelogo;
    /// worker đã tự thoát (hoặc phải bị bỏ).
    Unavailable(String),
    /// Cú huỷ đã rút và giết child. Không phải lỗi; UI vẽ khác hẳn.
    Cancelled,
    /// Lỗi của CHÍNH VIỆC NÀY (không mở được nguồn, ffmpeg mã hoá hỏng…). Worker có thể còn
    /// sống — hỏi `con_song()` trước khi quyết định giữ hay bỏ.
    Loi(String),
}

/// Sự kiện worker phát trên stdout. `serde(other)` không dùng được với struct-variant, nên
/// đọc theo `ev` rồi lấy trường bằng tay.
#[derive(Debug, serde::Deserialize)]
struct DongTho {
    ev: String,
    #[serde(default)]
    id: Option<String>,
    #[serde(default)]
    secs: Option<f64>,
    #[serde(default)]
    bytes: Option<u64>,
    #[serde(default)]
    message: Option<String>,
    #[serde(default)]
    unavailable: Option<bool>,
    #[serde(default)]
    reason: Option<String>,
    #[serde(default)]
    load_ms: Option<u64>,
    #[serde(default)]
    pool: Option<u32>,
    #[serde(default)]
    pid: Option<u32>,
    #[serde(default)]
    lama_calls: Option<u64>,
    #[serde(default)]
    frames: Option<u64>,
}

/// Worker Python bền. Sở hữu stdin/stdout; `Child` thì đi vào sổ `children` của hàng đợi
/// TRONG LÚC một việc chạy (để cú huỷ giết được) và về lại đây khi việc xong.
pub struct ThoLama {
    child: Option<Child>,
    stdin: ChildStdin,
    stdout: BufReader<ChildStdout>,
    /// 2 KB stderr cuối, do một luồng riêng gom — để câu lỗi có chữ người đọc được.
    stderr_duoi: Arc<Mutex<String>>,
    pub pid: u32,
    pub load_ms: u64,
    pub pool: u32,
    /// Số việc đã chạy trọn — bằng chứng «không nạp lại model» cho test và cho sổ.
    pub so_viec: u64,
}

impl ThoLama {
    /// Spawn + chờ dòng `ready`. Trả `Unavailable` khi worker báo thiếu đồ (nó tự thoát 3).
    pub fn spawn(dd: &DuongDep) -> Result<ThoLama, LoiTho> {
        // NHÓM RIÊNG (HM-KT-01 mũi 2): hai ffmpeg con của worker cùng nhóm với nó, để
        // `watermark::giet_con` giết cả ba trong một cú — xem doc hàm ấy.
        let mut child = crate::lenh::lenh_nhom(&dd.python)
            .arg(&dd.script)
            .arg("--server")
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn()
            .map_err(|e| LoiTho::Loi(format!("Could not start the AI inpaint engine: {e}")))?;
        let pid = child.id();
        let stdin = child.stdin.take().ok_or_else(|| LoiTho::Loi("no stdin".into()))?;
        let stdout = child.stdout.take().ok_or_else(|| LoiTho::Loi("no stdout".into()))?;
        let stderr = child.stderr.take();

        // stderr phải có người đọc, không thì pipe đầy là python treo ở lần `print` kế (bài học
        // `spawn_and_track`). Giữ 2 KB cuối; luồng tự chết khi pipe đóng.
        let stderr_duoi = Arc::new(Mutex::new(String::new()));
        if let Some(err) = stderr {
            let duoi = Arc::clone(&stderr_duoi);
            std::thread::spawn(move || {
                let mut doc = BufReader::new(err);
                let mut dong = String::new();
                while let Ok(n) = doc.read_line(&mut dong) {
                    if n == 0 {
                        break;
                    }
                    if let Ok(mut d) = duoi.lock() {
                        d.push_str(&dong);
                        if d.len() > 2000 {
                            let cat = d.len() - 2000;
                            d.drain(..cat);
                        }
                    }
                    dong.clear();
                }
            });
        }

        let mut tho = ThoLama {
            child: Some(child),
            stdin,
            stdout: BufReader::new(stdout),
            stderr_duoi,
            pid,
            load_ms: 0,
            pool: 0,
            so_viec: 0,
        };
        // Dòng đầu: `ready` hoặc `unavailable`. Không có dòng nào (python chết lúc import) thì
        // stderr là câu trả lời.
        match tho.doc_dong() {
            Some(d) if d.ev == "ready" => {
                tho.load_ms = d.load_ms.unwrap_or(0);
                tho.pool = d.pool.unwrap_or(1);
                if let Some(p) = d.pid {
                    tho.pid = p;
                }
                Ok(tho)
            }
            Some(d) if d.ev == "unavailable" => {
                tho.kill();
                Err(LoiTho::Unavailable(d.reason.unwrap_or_default()))
            }
            Some(d) => {
                tho.kill();
                Err(LoiTho::Loi(format!("unexpected first line from the AI inpaint engine: {}", d.ev)))
            }
            None => {
                let duoi = tho.stderr_cuoi();
                tho.kill();
                Err(if duoi.contains(LAMA_UNAVAILABLE) {
                    LoiTho::Unavailable(duoi)
                } else if duoi.is_empty() {
                    LoiTho::Loi("The AI inpaint engine exited before it was ready.".into())
                } else {
                    LoiTho::Loi(duoi.lines().last().unwrap_or(&duoi).to_string())
                })
            }
        }
    }

    fn doc_dong(&mut self) -> Option<DongTho> {
        let mut dong = String::new();
        loop {
            dong.clear();
            match self.stdout.read_line(&mut dong) {
                Ok(0) | Err(_) => return None,
                Ok(_) => {
                    let d = dong.trim();
                    if d.is_empty() {
                        continue;
                    }
                    if let Ok(v) = serde_json::from_str::<DongTho>(d) {
                        return Some(v);
                    }
                    // Dòng không phải JSON trên stdout là lỗi hợp đồng của script — bỏ qua,
                    // không chết; câu lỗi thật (nếu có) đến qua `error`.
                }
            }
        }
    }

    fn stderr_cuoi(&self) -> String {
        self.stderr_duoi.lock().map(|d| d.trim().to_string()).unwrap_or_default()
    }

    /// Worker còn cầm child (chưa bị huỷ/giết) không.
    pub fn con_song(&self) -> bool {
        self.child.is_some()
    }

    /// Tiến trình có THẬT SỰ còn chạy không — `try_wait` trên child, khác `con_song` (chỉ hỏi
    /// «ta có cầm handle không»). Một python chết sau lưng (OOM, crash) trả `false` ở đây và
    /// `true` ở kia; `watermark_model_status` cần câu thật.
    pub fn dang_song(&mut self) -> bool {
        match self.child.as_mut() {
            Some(c) => matches!(c.try_wait(), Ok(None)),
            None => false,
        }
    }

    /// Chạy MỘT việc. `register`/`reclaim` là cửa vào/ra sổ `children` — cùng hợp đồng với
    /// `cut::spawn_and_track`, để cancel/kill_all giết được worker giữa clip.
    ///
    /// Trả `Ok(bytes)` khi xong; sau đó `con_song()` là `true` và worker dùng lại được.
    /// `Err(Cancelled)`: child đã bị rút và giết — worker chết. `Err(Unavailable)`: worker đã
    /// tự thoát — chết. `Err(Loi)`: việc hỏng; worker THƯỜNG còn sống (kiểm `con_song()`).
    pub fn chay(
        &mut self,
        viec: &ViecLama,
        ra: &Path,
        mut on_progress: impl FnMut(u64),
        register: impl FnOnce(Child) -> Result<(), String>,
        reclaim: impl FnOnce() -> Result<Child, String>,
    ) -> Result<u64, LoiTho> {
        if let Some(cha) = ra.parent() {
            let _ = std::fs::create_dir_all(cha);
        }
        let co_truoc = ra.exists();
        let Some(child) = self.child.take() else {
            return Err(LoiTho::Loi("The AI inpaint engine is no longer running.".into()));
        };
        // Vào sổ TRƯỚC khi gửi việc: bia mộ đến sớm giết ngay ở đây, không có clip nào kịp
        // chạy dưới một cú huỷ đã tới.
        if let Err(e) = register(child) {
            return Err(if e == "Cancelled" { LoiTho::Cancelled } else { LoiTho::Loi(e) });
        }

        let dong = match serde_json::to_string(viec) {
            Ok(s) => s,
            Err(e) => {
                let _ = self.lay_ve(reclaim);
                return Err(LoiTho::Loi(format!("bad job: {e}")));
            }
        };
        if let Err(e) = self.stdin.write_all(dong.as_bytes()).and_then(|_| self.stdin.write_all(b"\n")).and_then(|_| self.stdin.flush()) {
            // Không viết được = worker đã chết (hoặc vừa bị giết). Rút child để biết nhánh nào.
            return match self.lay_ve(reclaim) {
                Err(LoiTho::Cancelled) => {
                    don_dau_vet(ra, co_truoc);
                    Err(LoiTho::Cancelled)
                }
                _ => Err(LoiTho::Loi(format!("Could not send the job to the AI inpaint engine: {e}"))),
            };
        }

        // Đọc sự kiện tới `done`/`error`/EOF. Chỉ nhận sự kiện mang ĐÚNG `id` — một `done`
        // muộn của việc trước (không thể có, nhưng rẻ để chặn) không được chốt việc này.
        let ket_qua: Result<u64, LoiTho> = loop {
            match self.doc_dong() {
                None => {
                    break match self.lay_ve_giu_nguyen(reclaim) {
                        Err(LoiTho::Cancelled) => Err(LoiTho::Cancelled),
                        _ => {
                            let duoi = self.stderr_cuoi();
                            Err(if duoi.contains(LAMA_UNAVAILABLE) {
                                LoiTho::Unavailable(duoi)
                            } else if duoi.is_empty() {
                                LoiTho::Loi("The AI inpaint engine died mid-run.".into())
                            } else {
                                LoiTho::Loi(duoi.lines().last().unwrap_or(&duoi).to_string())
                            })
                        }
                    };
                }
                Some(d) => {
                    if d.id.as_deref().is_some_and(|i| i != viec.id) {
                        continue;
                    }
                    match d.ev.as_str() {
                        "progress" => {
                            if let Some(s) = d.secs {
                                if s.is_finite() && s >= 0.0 {
                                    on_progress((s * 1_000_000.0) as u64);
                                }
                            }
                        }
                        "done" => {
                            let _ = (d.lama_calls, d.frames);
                            // Rút child về: việc xong, cú huỷ không còn cửa nào để giết nó
                            // dưới tên clip này.
                            match self.lay_ve_giu_nguyen(reclaim) {
                                Ok(()) => {}
                                Err(LoiTho::Cancelled) => break Err(LoiTho::Cancelled),
                                Err(e) => break Err(e),
                            }
                            self.so_viec += 1;
                            break Ok(d.bytes.unwrap_or_else(|| std::fs::metadata(ra).map(|m| m.len()).unwrap_or(0)));
                        }
                        "error" => {
                            let msg = d.message.unwrap_or_else(|| "unknown error".into());
                            let unavailable = d.unavailable.unwrap_or(false);
                            let _ = self.lay_ve_giu_nguyen(reclaim);
                            break Err(if unavailable {
                                LoiTho::Unavailable(msg)
                            } else {
                                LoiTho::Loi(msg)
                            });
                        }
                        _ => {}
                    }
                }
            }
        };

        match &ket_qua {
            Ok(_) => {
                if std::fs::metadata(ra).is_err() {
                    return Err(LoiTho::Loi("The AI inpaint engine reported success but wrote no file.".into()));
                }
            }
            Err(LoiTho::Unavailable(_)) => {
                // Worker tự thoát 3 sau khi báo — bỏ child cho chắc, dọn dấu vết.
                if let Some(mut c) = self.child.take() {
                    super::giet_con(&mut c);
                }
                don_dau_vet(ra, co_truoc);
            }
            Err(LoiTho::Cancelled) => don_dau_vet(ra, co_truoc),
            Err(LoiTho::Loi(_)) => don_dau_vet(ra, co_truoc),
        }
        ket_qua
    }

    /// Rút child ra khỏi sổ về lại `self.child`. `reclaim` là `FnOnce` nên chỉ gọi được một
    /// lần — hai bản `lay_ve*` chỉ khác ở kiểu trả để chỗ gọi đọc gọn.
    fn lay_ve(&mut self, reclaim: impl FnOnce() -> Result<Child, String>) -> Result<(), LoiTho> {
        self.lay_ve_giu_nguyen(reclaim)
    }

    fn lay_ve_giu_nguyen(&mut self, reclaim: impl FnOnce() -> Result<Child, String>) -> Result<(), LoiTho> {
        match reclaim() {
            Ok(c) => {
                self.child = Some(c);
                Ok(())
            }
            Err(e) if e == "Cancelled" => Err(LoiTho::Cancelled),
            Err(e) => Err(LoiTho::Loi(e)),
        }
    }

    /// Giết và gặt xác. Idempotent: worker đã bị cancel rút child thì không còn gì để giết.
    pub fn kill(&mut self) {
        if let Some(mut c) = self.child.take() {
            super::giet_con(&mut c);
        }
    }
}

impl Drop for ThoLama {
    /// Rơi khỏi tay ai (lỗi, thoát app) là chết theo — không có worker mồ côi.
    fn drop(&mut self) {
        self.kill();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn duong() -> DuongDep {
        DuongDep {
            python: PathBuf::from("/v/.venv/bin/python"),
            script: PathBuf::from("/e/tools/wm_lama.py"),
            ffmpeg: PathBuf::from("/b/ffmpeg"),
        }
    }

    #[test]
    fn viec_lama_dung_khuon_json() {
        let v = viec_lama(
            &duong(),
            "clip-1",
            Path::new("/a/nguồn có dấu \"nháy\".mp4"),
            Path::new("/b/ra.mp4"),
            &[Vung { x: 10, y: 20, w: 30, h: 40 }, Vung { x: 1, y: 2, w: 3, h: 4 }],
            &ThamSoXoa::default(),
            XuTieng::Chep,
            BoMa::VideoToolbox,
        );
        let j = serde_json::to_string(&v).expect("json");
        assert!(j.starts_with("{\"cmd\":\"clean\""), "{j}");
        assert!(j.contains("\"regions\":[[10,20,30,40],[1,2,3,4]]"), "{j}");
        assert!(j.contains("\"vcodec\":\"h264_videotoolbox\",\"vq\":80,\"audio\":\"copy\""), "{j}");
        // Đường có dấu + nháy đi NGUYÊN qua serde (đã escape) — parse lại phải ra đúng chuỗi.
        let lai: serde_json::Value = serde_json::from_str(&j).expect("parse lại");
        assert_eq!(lai["input"], "/a/nguồn có dấu \"nháy\".mp4");
        // Ba nhánh tiếng.
        let khong = viec_lama(&duong(), "c", Path::new("/a/n.mp4"), Path::new("/b/r.mp4"),
            &[Vung { x: 0, y: 0, w: 1, h: 1 }], &ThamSoXoa::default(), XuTieng::Khong, BoMa::VideoToolbox);
        assert_eq!(khong.audio, "none");
        let ma_lai = viec_lama(&duong(), "c", Path::new("/a/n.mp4"), Path::new("/b/r.mp4"),
            &[Vung { x: 0, y: 0, w: 1, h: 1 }], &ThamSoXoa::default(), XuTieng::MaLai, BoMa::VideoToolbox);
        assert_eq!(ma_lai.audio, "aac");
    }

    /// Phép đổi chất lượng phải TRÙNG bản của `doiso::doi_so_xoa` — hai đường xoá không được
    /// cho hai chất lượng khác nhau ở cùng một con số trên thanh trượt.
    #[test]
    fn viec_lama_khop_phep_chat_luong_cua_doiso() {
        assert_eq!(chat_luong_cho(BoMa::VideoToolbox, 80), 80);
        assert_eq!(chat_luong_cho(BoMa::X264, 80), 14, "100−80 = 20 ÷ 1,4 = 14 (ffmpegArgs.ts)");
        assert_eq!(chat_luong_cho(BoMa::X264, 100), 0);
        assert_eq!(chat_luong_cho(BoMa::Mpeg4, 100), 1);
        assert!(chat_luong_cho(BoMa::Mpeg4, 1) >= 30);
    }

    #[test]
    fn dong_tho_doc_duoc_ba_kieu_su_kien() {
        let p: DongTho = serde_json::from_str(r#"{"ev":"progress","id":"c","secs":1.5}"#).unwrap();
        assert_eq!((p.ev.as_str(), p.secs), ("progress", Some(1.5)));
        let d: DongTho = serde_json::from_str(r#"{"ev":"done","id":"c","frames":3,"lama_calls":1,"secs":0.2,"bytes":99}"#).unwrap();
        assert_eq!((d.ev.as_str(), d.bytes), ("done", Some(99)));
        let e: DongTho = serde_json::from_str(r#"{"ev":"error","id":null,"message":"x","unavailable":true}"#).unwrap();
        assert_eq!((e.ev.as_str(), e.unavailable), ("error", Some(true)));
        let r: DongTho = serde_json::from_str(r#"{"ev":"ready","load_ms":2400,"pool":2,"pid":123}"#).unwrap();
        assert_eq!((r.load_ms, r.pool, r.pid), (Some(2400), Some(2), Some(123)));
    }

    #[test]
    fn duong_part_giu_nguyen_thu_muc() {
        assert_eq!(
            duong_part(Path::new("/b/ra.mp4")),
            PathBuf::from("/b/ra.mp4.part"),
            ".part phải nằm CẠNH file ra — cùng ổ đĩa thì rename mới nguyên tử"
        );
    }

    /// MÁY ĐO «cháu ffmpeg của worker LaMa sống bao lâu sau cú giết» (HM-KT-01 mũi 2) —
    /// không phải gate: `cargo test do_chau_ffmpeg_lama_that -- --ignored --nocapture`.
    ///
    /// Worker THẬT (`engine/.venv` + `wm_lama.py --server` + `lama_fp32.onnx`), việc THẬT trên
    /// một clip `Demo/`, đi qua ĐÚNG `ThoLama::chay` với cửa `register`/`reclaim` như hàng đợi.
    /// Ngay ở sự kiện `progress` đầu tiên (hai ffmpeg con đã chạy), rút child khỏi «sổ» đúng như
    /// `watermark_cancel` rồi gọi `giet_con`. Đo từng cháu (pid lấy bằng `pgrep -P` TRƯỚC cú
    /// giết) tới khi `kill(pid, 0)` trả ESRCH; đo luôn `.part` có mọc lại sau `don_dau_vet` không.
    /// `SKY_DO_LUOT` (mặc định 5), `SKY_DO_CLIP` (mặc định `Demo/app evoto.mov`).
    #[test]
    #[ignore]
    fn do_chau_ffmpeg_lama_that() {
        use std::sync::mpsc;
        use std::time::{Duration, Instant};
        let goc = Path::new(env!("CARGO_MANIFEST_DIR")).join("../..");
        let dd = DuongDep {
            python: goc.join("engine/.venv/bin/python"),
            script: goc.join("engine/tools/wm_lama.py"),
            ffmpeg: crate::cut::find_binary("ffmpeg").expect("ffmpeg"),
        };
        let clip = std::env::var("SKY_DO_CLIP").map(PathBuf::from).unwrap_or_else(|_| {
            goc.join("Demo/app evoto.mov")
        });
        assert!(clip.is_file(), "thiếu clip đo {}", clip.display());
        let luot: usize = std::env::var("SKY_DO_LUOT").ok().and_then(|v| v.parse().ok()).unwrap_or(5);
        let tmp = std::env::temp_dir().join(format!("sky-do-lama-{}", std::process::id()));
        std::fs::create_dir_all(&tmp).unwrap();
        let song = |pid: u32| unsafe { libc::kill(pid as libc::pid_t, 0) } == 0;
        let mut tho_chet_ms: Vec<f64> = Vec::new();
        let mut part_moc = 0usize;
        for i in 0..luot {
            let ra = tmp.join(format!("ra-{i}.mp4"));
            let tho = ThoLama::spawn(&dd).unwrap_or_else(|_| panic!("worker LaMa không lên"));
            let viec = viec_lama(&dd, &format!("do-{i}"), &clip, &ra,
                &[Vung { x: 16, y: 16, w: 160, h: 64 }], &ThamSoXoa::default(), XuTieng::Chep,
                BoMa::VideoToolbox);
            let o: Arc<Mutex<Option<Child>>> = Arc::new(Mutex::new(None));
            let (tx, rx) = mpsc::channel::<()>();
            let (o_reg, o_rec) = (Arc::clone(&o), Arc::clone(&o));
            let ra_luong = ra.clone();
            let luong = std::thread::spawn(move || {
                let mut tho = tho;
                let mut bao = Some(tx);
                let kq = tho.chay(
                    &viec,
                    &ra_luong,
                    |_| { if let Some(t) = bao.take() { let _ = t.send(()); } },
                    |c| { *o_reg.lock().unwrap() = Some(c); Ok(()) },
                    || o_rec.lock().unwrap().take().ok_or_else(|| "Cancelled".to_string()),
                );
                (kq.is_err(), tho)
            });
            rx.recv_timeout(Duration::from_secs(120)).expect("không thấy progress đầu tiên");
            let mut c = o.lock().unwrap().take().expect("child trong sổ");
            let pid = c.id();
            let chau: Vec<u32> = std::process::Command::new("/usr/bin/pgrep")
                .args(["-P", &pid.to_string()])
                .output()
                .map(|x| String::from_utf8_lossy(&x.stdout).split_whitespace().filter_map(|t| t.parse().ok()).collect())
                .unwrap_or_default();
            assert_eq!(chau.len(), 2, "lượt {i}: worker phải có đúng HAI ffmpeg con lúc đang chạy, thấy {chau:?}");
            let t0 = Instant::now();
            giet_con_do(&mut c);
            let giet_ms = t0.elapsed().as_secs_f64() * 1000.0;
            let mut chet: Vec<f64> = Vec::new();
            for &p in &chau {
                let han = Instant::now() + Duration::from_secs(20);
                while song(p) && Instant::now() < han { std::thread::sleep(Duration::from_millis(1)); }
                chet.push(if song(p) { f64::INFINITY } else { t0.elapsed().as_secs_f64() * 1000.0 });
            }
            let (loi, tho_con) = luong.join().expect("luồng chay");
            drop(tho_con);
            // `.part` có mọc lại SAU khi `don_dau_vet` đã chạy xong (luồng đã về) không.
            std::thread::sleep(Duration::from_millis(1500));
            let moc = duong_part(&ra).exists();
            if moc { part_moc += 1; }
            for &p in &chau { if song(p) { unsafe { libc::kill(p as libc::pid_t, libc::SIGKILL) }; } }
            println!("lượt {i}: giết worker {giet_ms:.1} ms · cháu chết sau {:?} ms · chay lỗi={loi} · .part mọc lại={moc}",
                chet.iter().map(|v| (v * 10.0).round() / 10.0).collect::<Vec<_>>());
            tho_chet_ms.extend(chet);
            let _ = std::fs::remove_file(&ra);
            let _ = std::fs::remove_file(duong_part(&ra));
        }
        let _ = std::fs::remove_dir_all(&tmp);
        tho_chet_ms.sort_by(|a, b| a.partial_cmp(b).unwrap());
        println!("cháu ffmpeg sống sau cú giết: trung vị {:.1} ms · lớn nhất {:.1} ms ({} cháu) · .part mọc lại {part_moc}/{luot}",
            tho_chet_ms[tho_chet_ms.len() / 2], tho_chet_ms[tho_chet_ms.len() - 1], tho_chet_ms.len());
    }

    /// Đường giết mà máy đo dùng — đúng `super::giet_con` của hàng đợi.
    fn giet_con_do(c: &mut Child) {
        super::super::giet_con(c);
    }
}
