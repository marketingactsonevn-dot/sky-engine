//! ỐNG NƯỚC TIẾN TRÌNH DÙNG CHUNG — «một bản, không ba bản».
//!
//!   · `lenh()`       — `Command::new` nhưng KHÔNG để Windows bật một cửa sổ console đen.
//!   · `kill_group()` — giết CẢ NHÓM tiến trình, không chỉ đứa con trực tiếp.
//!   · `lenh_nhom()` · `dung_nhom()` · `ConNhom` — MỘT NGƯỜI TRÔNG TIẾN TRÌNH CON (HM-KT-01 ·
//!     HM-AI-11): đẻ con đứng đầu nhóm riêng, dừng có hạn + có kiểm chứng «cháu đã chết»,
//!     `Drop` tự dọn. Đọc khối giữa file.
//!
//! ══════════════════════════════════════════════════════════════════════════════════════════
//! `lenh()`
//! ══════════════════════════════════════════════════════════════════════════════════════════
//!
//! GỘP 27/08 (mũi S): trước đây `cut.rs`, `download.rs`, `vongdoi.rs` mỗi file mang một bản
//! `command()`/`lenh()` **trùng từng byte thân hàm**. Ba bản là ba chỗ để một lần sửa quên hai
//! chỗ; gộp về đây, ba file cũ chỉ còn `use crate::lenh::lenh;` (cut/download giữ tên gọi cũ
//! `command` qua alias để diff với repo gốc `App Cut Video Engine` không phình). Thân hàm được
//! đối chiếu trùng-bit trước khi gộp — hành vi mọi nền tảng không đổi.
//!
//! VÌ SAO PHẢI CÓ NÓ (bài học Windows, chú thích gốc ở `cut.rs` trước 27/08):
//! `main.rs` khai `windows_subsystem = "windows"`, tức app không có console. Khi một tiến trình
//! không console khởi động một chương trình console (ffmpeg, ffprobe, yt-dlp, curl đều là console),
//! Windows «tốt bụng» cấp cho nó một cửa sổ terminal mới — một hộp đen nhảy lên trước, cướp bàn
//! phím, rồi biến mất khi child thoát. macOS không có hành vi tương đương, nên bug chỉ lộ lần đầu
//! chạy trên Windows: mở video nháy một cái, import log nháy một cái, render 30 clip nháy ba mươi
//! cái, mỗi cái cướp bàn phím khỏi việc người dùng đang làm.
//!
//! `CREATE_NO_WINDOW` chặn đúng việc cấp cửa sổ đó. Nó **không** tách child khỏi app và không
//! đóng pipe: stdout/stderr vẫn redirect y như trước — `spawn_and_track` vẫn đọc được dòng
//! `time=` của FFmpeg, tiến độ không suy suyển.
//!
//! KHÔNG dùng `DETACHED_PROCESS`: cờ đó cũng giấu cửa sổ nhưng cắt child khỏi job object — một
//! FFmpeg sống tiếp sau khi app thoát, vẫn giữ một file 6,5 GB mở và vẫn ghi một clip không ai
//! chờ.

use std::process::{Child, Command};
use std::time::{Duration, Instant};

/// Mọi spawn chương trình console trong app phải đi qua đây — lý do ở doc đầu file.
#[cfg(target_os = "windows")]
pub fn lenh(program: impl AsRef<std::ffi::OsStr>) -> Command {
    use std::os::windows::process::CommandExt;

    /// `CREATE_NO_WINDOW` trong bộ cờ tạo tiến trình Win32. Viết thẳng hằng thay vì kéo
    /// `windows-sys` — không tốn thêm một dependency cho đúng một cờ.
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;

    let mut cmd = Command::new(program);
    cmd.creation_flags(CREATE_NO_WINDOW);
    cmd
}

/// Hệ khác không tự đẻ cửa sổ cho tiến trình con — `Command::new` trần, y như trước.
#[cfg(not(target_os = "windows"))]
pub fn lenh(program: impl AsRef<std::ffi::OsStr>) -> Command {
    Command::new(program)
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   `kill_group()`
   ══════════════════════════════════════════════════════════════════════════════════════════
   GỘP 30/08 (mũi DỌN-MÃ): `download.rs:880` và `minimax/bridge.rs:66` mỗi file mang một bản
   `kill_group` TRÙNG TỪNG BYTE thân hàm — bản thứ hai còn tự khai trong doc của nó là «nguyên
   văn khuôn download.rs». Đúng một hạng với ba bản `command()` đã gộp về file này ngày 27/08,
   và gộp vì đúng lý do ấy: hai bản là hai chỗ để một lần sửa quên một chỗ, mà thứ đang sửa là
   đường DỪNG một tiến trình đang ghi vào thư mục của khách. Thân hàm dời sang đây nguyên văn,
   kể cả 120 ms ngủ giữa TERM và KILL.
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/// Giết cả nhóm tiến trình của `pid`, không chỉ mỗi tiến trình đó.
///
/// **Vì sao không dùng `child.kill()` một mình:** những chương trình ta spawn ở đây tự spawn tiếp
/// (yt-dlp gọi ffmpeg để ghép hình với tiếng; `h3` cũng gọi ffmpeg để đóng MP4), mà `Child::kill`
/// chỉ gửi tín hiệu cho con TRỰC TIẾP. Đứa cháu mồ côi sẽ ghi tiếp vào thư mục người dùng sau khi
/// họ đã bấm Dừng — cùng họ với bug đã có tiền lệ trong repo này («đóng cửa sổ mà còn tiến trình
/// chạy nền»).
///
/// ĐIỀU KIỆN ĐỂ NÓ ĂN: chỗ spawn phải đứng đầu một nhóm riêng — `lenh_nhom()`, hoặc
/// `cmd.process_group(0)` TRƯỚC `spawn` — nếu không `pid` không phải một pgid, `killpg` trả ESRCH
/// và hàm về NGAY (không còn ngủ suông 120 ms như bản trước HM-KT-01).
///
/// **HM-KT-01 — giấc ngủ cứng thành vòng kiểm.** Bản cũ: `/bin/kill -TERM`, ngủ CỨNG
/// 120 ms, `/bin/kill -KILL` — hai lượt spawn và 120 ms kể cả khi cả nhóm đã chết sau 2 ms; chú
/// thích cũ nói dùng `/bin/kill` «để không thêm dependency» nhưng `libc` đã là dependency trực tiếp
/// (`Cargo.toml`, `statvfs` của `minimax/models.rs`). Nay: `libc::killpg(TERM)` → hỏi
/// `killpg(pgid, 0)` mỗi `NHIP_KIEM` tới `HAN_TERM_MAC_DINH` (VẪN 120 ms — ca xấu nhất y hệt bản
/// cũ, ca thường về sớm) → còn ai sống thì `killpg(KILL)`. Hàm này KHÔNG cầm `Child` nên không gặt
/// được xác con — người gọi vẫn `kill()` + `wait()` như cũ; đường có `Child` là `dung_nhom`.
#[cfg(unix)]
pub fn kill_group(pid: u32) {
    // TERM trước để tiến trình kịp đóng file đang ghi, KILL sau cho ca nó không phản hồi.
    if !gui_nhom(pid, libc::SIGTERM) {
        return; // ESRCH: không có nhóm này (spawn thiếu nhóm riêng) hoặc cả nhóm đã đi.
    }
    let han = Instant::now() + HAN_TERM_MAC_DINH;
    while nhom_con_song(pid) && Instant::now() < han {
        std::thread::sleep(NHIP_KIEM);
    }
    if nhom_con_song(pid) {
        gui_nhom(pid, libc::SIGKILL);
    }
}

/// Windows không có nhóm tiến trình POSIX — không-op, y như hai bản cũ trước lượt gộp.
#[cfg(not(unix))]
pub fn kill_group(_pid: u32) {}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   MỘT NGƯỜI TRÔNG TIẾN TRÌNH CON — `lenh_nhom()` · `dung_nhom()` · `ConNhom` (HM-KT-01 · HM-AI-11)
   ══════════════════════════════════════════════════════════════════════════════════════════
   Cơ chế (đẻ con đứng đầu nhóm riêng; dừng = TERM cả nhóm → hỏi mỗi 5 ms tới hạn → KILL cả nhóm,
   kể cả khi con đầu nhóm đã tự thoát, để quét cháu; `Drop` tự dừng) học từ
   `Paperclip/packages/paperclip-runner/runner/crates/runner-core/src/process_supervisor.rs`
   (`process_group(0)`, `wait` quét nhóm, `terminate_group`, `impl Drop`) — Paperclip, MIT:

     Copyright (c) 2025 Paperclip AI
     Permission is hereby granted, free of charge, to any person obtaining a copy of this software
     and associated documentation files (the "Software"), to deal in the Software without
     restriction, including without limitation the rights to use, copy, modify, merge, publish,
     distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the
     Software is furnished to do so, subject to the following conditions: The above copyright
     notice and this permission notice shall be included in all copies or substantial portions of
     the Software. THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
     IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A
     PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE
     LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR
     OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER
     DEALINGS IN THE SOFTWARE.

   Viết lại theo cách SKY, KHÁC bản gốc ở ba chỗ có chủ ý:
     ① gửi tín hiệu bằng `libc::killpg`, KHÔNG spawn `kill` mỗi lần (một lượt spawn đo 1,3 ms —
       `check-rust-khuon.mjs`; vòng hỏi 5 ms mà mỗi nhịp một spawn là tự đốt CPU lúc đang dừng);
     ② bước KIỂM «đã chết thật» sau KILL (bản Rust của Paperclip không có; bản TS
       `server/src/services/local-service-supervisor.ts` có) — `KetThuc::sach` là câu trả lời;
     ③ `grace = 0` là «HUỶ = GIẾT» (không TERM) cho những hợp đồng dừng đã chọn SIGKILL từ trước
       (watermark, ffmpeg của `cut.rs`) — thêm nhóm mà không đổi hợp đồng.

   ĐO 24/09 TRÊN macOS (`killpg(pgid, 0)`), là nền của `nhom_con_song`:
     · nhóm còn ≥ 1 thành viên đang chạy          → 0
     · nhóm chỉ còn XÁC (zombie chưa ai gặt)       → −1, EPERM  ⟵ KHÔNG phải «còn sống»
     · nhóm rỗng                                   → −1, ESRCH
   (`kill(pid, 0)` lên một zombie thì trả 0 — nên kiểm theo NHÓM, không theo pid.)

   ⚠️ LUẬT: `dung_nhom` / `ConNhom::dung` / `Drop for ConNhom` CHẶN tới `grace` (+ hạn kiểm).
   Chỉ gọi/để rơi chúng ngoài luồng chính — trong `spawn_blocking`, luồng thợ, hoặc lúc
   `RunEvent::Exit` (bẫy N-sexies-3: lệnh chạm tiến trình phải `async` + `spawn_blocking`).
   ⏸ Windows: không nhóm POSIX — `lenh_nhom` = `lenh`, dừng = `Child::kill` (không đụng nhánh ấy).
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/// Nhịp hỏi «đã chết chưa» — 5 ms như `terminate_group` của Paperclip.
pub const NHIP_KIEM: Duration = Duration::from_millis(5);
/// Hạn TERM → KILL mặc định: đúng con số bản `kill_group` cũ ngủ cứng, nên ca xấu nhất (con lờ
/// TERM) không đổi một mili-giây; ca thường về ngay khi nhóm chết.
pub const HAN_TERM_MAC_DINH: Duration = Duration::from_millis(120);
/// Hạn KIỂM sau KILL: cháu bị KILL thành mồ côi, launchd nhận và gặt — thường < 5 ms. Quá hạn mà
/// nhóm còn người sống thì `KetThuc::sach = false` (tiến trình kẹt trong kernel, trạng thái `U`).
pub const HAN_KIEM_LAI: Duration = Duration::from_millis(250);

/// Đẻ con bằng cách nào đã dừng được nó.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum CachDung {
    /// Con đầu nhóm đã tự thoát trước khi ai hỏi — chỉ còn quét cháu.
    DaThoatSan,
    /// Chết sau TERM, trong hạn.
    Term,
    /// Phải KILL: lờ TERM tới hết hạn, hoặc `grace = 0` («HUỶ = GIẾT»).
    Kill,
}

/// Kết cục của một lần dừng — để người gọi (và UI) biết dừng có được thật không.
#[derive(Debug, Clone, Copy)]
pub struct KetThuc {
    pub cach: CachDung,
    /// Thời gian dừng, mili-giây (từ lúc gọi tới lúc kiểm xong).
    pub ms: f64,
    /// Sau cùng, nhóm KHÔNG còn ai đang chạy (chỉ đúng khi con đẻ qua `lenh_nhom`; con không có
    /// nhóm riêng thì chỉ bảo đảm được chính nó).
    pub sach: bool,
}

/// Như `lenh()`, nhưng đứa con đứng đầu một NHÓM tiến trình riêng (pgid = pid của nó) — điều kiện
/// để `dung_nhom` / `kill_group` với tới cả cháu. Giá phải trả: Ctrl-C ở terminal dev không còn
/// tới con (việc dọn lúc thoát vẫn là sổ của từng mũi ở `RunEvent::Exit`).
#[cfg(unix)]
pub fn lenh_nhom(program: impl AsRef<std::ffi::OsStr>) -> Command {
    use std::os::unix::process::CommandExt;
    let mut cmd = lenh(program);
    cmd.process_group(0);
    cmd
}

/// ⏸ Windows: không có nhóm POSIX — y hệt `lenh()`.
#[cfg(not(unix))]
pub fn lenh_nhom(program: impl AsRef<std::ffi::OsStr>) -> Command {
    lenh(program)
}

/// Nhóm `pgid` còn thành viên nào ĐANG CHẠY không (xác zombie không tính — xem bảng đo ở trên).
/// `pgid ≤ 1` luôn `false`: `killpg(0, …)` là nhóm CỦA CHÍNH APP, `1` là launchd.
#[cfg(unix)]
pub fn nhom_con_song(pgid: u32) -> bool {
    pgid > 1 && pgid <= i32::MAX as u32 && unsafe { libc::killpg(pgid as libc::pid_t, 0) } == 0
}

/// Gửi `sig` cho cả nhóm. `true` = tới được ít nhất một thành viên.
#[cfg(unix)]
fn gui_nhom(pgid: u32, sig: libc::c_int) -> bool {
    pgid > 1 && pgid <= i32::MAX as u32 && unsafe { libc::killpg(pgid as libc::pid_t, sig) } == 0
}

/// DỪNG MỘT CON VÀ CẢ NHÓM CỦA NÓ, có hạn và có kiểm chứng — thân chung của `ConNhom::dung` và
/// của mọi sổ còn cầm `Child` trần (`kho_model`, watermark).
///
///   1. Con đã tự thoát ⇒ `DaThoatSan`. Chưa ⇒ `grace > 0`: TERM cả nhóm (con không có nhóm riêng
///      thì TERM riêng nó) rồi `try_wait` mỗi `NHIP_KIEM` tới hạn; `grace = 0`: bỏ TERM.
///   2. Nhóm còn ai sống (cháu, hoặc con lờ TERM) ⇒ KILL cả nhóm — KỂ CẢ khi con đầu nhóm đã thoát:
///      cháu không tự chết theo cha (Paperclip `process_supervisor.rs:888-905`).
///   3. `Child::kill` (lưới cho con không có nhóm riêng; trên con đã gặt là không-op) + `wait`
///      (bắt buộc: bỏ nó là để lại zombie giữ slot pid).
///   4. Kiểm: hỏi nhóm tới `HAN_KIEM_LAI` ⇒ `sach`.
///
/// CHẶN — xem LUẬT ở khối trên.
pub fn dung_nhom(child: &mut Child, grace: Duration) -> KetThuc {
    let t0 = Instant::now();
    let pid = child.id();
    let mut cach = CachDung::DaThoatSan;
    if !matches!(child.try_wait(), Ok(Some(_))) {
        cach = CachDung::Kill;
        if !grace.is_zero() {
            #[cfg(unix)]
            if !gui_nhom(pid, libc::SIGTERM) {
                // Con không có nhóm riêng: TERM riêng nó, vẫn đi hết đường hạn/kiểm.
                unsafe { libc::kill(pid as libc::pid_t, libc::SIGTERM) };
            }
            let han = t0 + grace;
            loop {
                if matches!(child.try_wait(), Ok(Some(_))) {
                    cach = CachDung::Term;
                    break;
                }
                if Instant::now() >= han {
                    break;
                }
                std::thread::sleep(NHIP_KIEM);
            }
        }
    }
    #[cfg(unix)]
    if nhom_con_song(pid) {
        gui_nhom(pid, libc::SIGKILL);
    }
    let _ = child.kill();
    let _ = child.wait();
    #[cfg(unix)]
    let sach = {
        let han = Instant::now() + HAN_KIEM_LAI;
        while nhom_con_song(pid) && Instant::now() < han {
            std::thread::sleep(NHIP_KIEM);
        }
        !nhom_con_song(pid)
    };
    #[cfg(not(unix))]
    let sach = true;
    KetThuc { cach, ms: t0.elapsed().as_secs_f64() * 1000.0, sach }
}

/// NGƯỜI TRÔNG một tiến trình con — sở hữu `Child`, biết cả nhóm của nó, và KHÔNG BAO GIỜ để nó
/// sống sót khi rơi khỏi tay (`Drop`). Dùng cho sổ nào cầm con lâu (kho model: curl, sd-cli).
///
/// `thu_cho`/`cho` (≈ `try_wait`/`wait`) là của RIÊNG người trông: thấy con đầu nhóm thoát là
/// QUÉT nhóm NGAY (Paperclip `wait`), rồi đánh dấu xong — nên `Drop` về sau không bắn
/// tín hiệu nào vào một pgid có thể đã được hệ thống cấp lại. Ống stdio thì rút khỏi `Child`
/// TRƯỚC khi giao cho người trông (khuôn `sdcpp::nhan_con`) — người trông không cho mượn `Child`,
/// vì một `try_wait` gọi thẳng trên nó sẽ gặt xác mà người trông không biết.
pub struct ConNhom {
    child: Child,
    grace: Duration,
    ket_thuc: Option<KetThuc>,
    /// Vé trong SỔ TIẾN TRÌNH TRÊN ĐĨA (HM-KT-25, `so_nhom.rs`): con còn chạy thì bản ghi còn; dừng
    /// xong / thấy con thoát là trả vé (xoá bản ghi). App chết giữa chừng thì vé không kịp trả —
    /// lần mở sau tìm ra con mồ côi từ chính bản ghi ấy.
    ve: crate::so_nhom::Ve,
}

impl ConNhom {
    /// Nhận trông một con đã đẻ qua `lenh_nhom` (hoặc `process_group(0)`), và ghi nó vào sổ tiến
    /// trình trên đĩa dưới khoá `loai` (nhãn + hạn TERM khi phải dừng nó như một mồ côi) kèm file
    /// nó đang ghi (`chi_tiet`, rỗng nếu không có) — xem `so_nhom::ghi`.
    pub fn nhan(child: Child, grace: Duration, loai: &str, chi_tiet: &str) -> ConNhom {
        let ve = crate::so_nhom::ghi(&child, loai, chi_tiet);
        ConNhom { child, grace, ket_thuc: None, ve }
    }

    fn xong(&mut self, k: KetThuc) {
        self.ket_thuc = Some(k);
        self.ve = crate::so_nhom::Ve::rong(); // vé cũ rơi ⇒ xoá bản ghi
    }

    /// ≈ `Child::try_wait`, cộng: thấy con thoát ⇒ quét nhóm + đánh dấu xong. Tên Việt có chủ ý:
    /// trùng tên `try_wait` thì bộ dò đi-theo-lời-gọi của `check:rust:khuon` (khớp theo TÊN) kết tội
    /// oan mọi `child.try_wait()` không chặn trong crate.
    pub fn thu_cho(&mut self) -> std::io::Result<Option<std::process::ExitStatus>> {
        let r = self.child.try_wait()?;
        if r.is_some() && self.ket_thuc.is_none() {
            let k = dung_nhom(&mut self.child, Duration::ZERO);
            self.xong(k);
        }
        Ok(r)
    }

    /// ≈ `Child::wait`, cộng: quét nhóm + đánh dấu xong.
    pub fn cho(&mut self) -> std::io::Result<std::process::ExitStatus> {
        let st = self.child.wait()?;
        if self.ket_thuc.is_none() {
            let k = dung_nhom(&mut self.child, Duration::ZERO);
            self.xong(k);
        }
        Ok(st)
    }

    /// Dừng (TERM → hạn → KILL cả nhóm → kiểm). Gọi lần hai trả lại kết cục lần đầu.
    pub fn dung(&mut self) -> KetThuc {
        if let Some(k) = self.ket_thuc {
            return k;
        }
        let k = dung_nhom(&mut self.child, self.grace);
        self.xong(k);
        k
    }
}

impl Drop for ConNhom {
    /// Rơi khỏi tay ai (lỗi `?`, sổ bị drain, app thoát) là dừng — không có con mồ côi.
    fn drop(&mut self) {
        if self.ket_thuc.is_none() {
            let _ = self.dung();
        }
    }
}

/// ĐỒ NGHỀ CHUNG của các phép «CHÁU PHẢI CHẾT» — `lenh::tests` và sổ `cut::Running` (HM-KT-01
/// mũi 3) dùng chung một bộ, không chép. Khuôn `Paperclip/.../runner-core/tests/process_supervisor.rs`
/// (MIT — notice ở khối trên): mỗi phép dựng một `sh` đẻ một cháu `sleep 30` rồi ghi pid cháu ra
/// file — chờ bằng TÍN HIỆU THẬT (file có pid), không bằng đồng hồ. Cháu còn sót sau assert thì dọn
/// TRƯỚC khi panic, để một lượt đỏ không để lại rác trên máy Boss.
#[cfg(all(test, unix))]
pub(crate) mod thu {
    use std::path::{Path, PathBuf};
    use std::process::{Child, Command};
    use std::time::{Duration, Instant};

    pub fn tam(ten: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("sky-lenh-{}-{ten}", std::process::id()));
        let _ = std::fs::remove_file(&d);
        d
    }

    pub fn song(pid: u32) -> bool {
        let r = unsafe { libc::kill(pid as libc::pid_t, 0) };
        r == 0
    }

    /// Chờ tới khi `pid` biến mất (ESRCH) — cháu bị giết thành mồ côi, launchd gặt nó sau vài ms.
    pub fn cho_chet(pid: u32, han: Duration) -> bool {
        let het = Instant::now() + han;
        while song(pid) && Instant::now() < het {
            std::thread::sleep(Duration::from_millis(2));
        }
        !song(pid)
    }

    pub fn doc_pid_chau(f: &Path) -> u32 {
        let het = Instant::now() + Duration::from_secs(10);
        loop {
            if let Some(p) = std::fs::read_to_string(f).ok().and_then(|s| s.trim().parse().ok()) {
                let _ = std::fs::remove_file(f);
                return p;
            }
            assert!(Instant::now() < het, "sh không ghi được pid cháu vào {}", f.display());
            std::thread::sleep(Duration::from_millis(2));
        }
    }

    pub fn don(pid: u32) {
        if song(pid) {
            unsafe { libc::kill(pid as libc::pid_t, libc::SIGKILL) };
        }
    }

    /// `sh` đẻ cháu `sleep 30`, ghi pid cháu, rồi `wait` (hoặc thoát ngay nếu `cho = false`).
    pub fn de(cmd: &mut Command, f: &Path, cho: bool) -> (Child, u32) {
        let kich_ban = format!("sleep 30 & echo $! > '{}'{}", f.display(), if cho { "; wait" } else { "" });
        let child = cmd.args(["-c", &kich_ban]).spawn().expect("spawn sh");
        let chau = doc_pid_chau(f);
        (child, chau)
    }
}

#[cfg(all(test, unix))]
mod tests {
    use super::thu::*;
    use super::*;

    #[test]
    fn dung_nhom_giet_ca_con_lan_chau() {
        let f = tam("a");
        let (mut child, chau) = de(&mut lenh_nhom("sh"), &f, true);
        let k = dung_nhom(&mut child, HAN_TERM_MAC_DINH);
        let chet = cho_chet(chau, Duration::from_secs(2));
        don(chau);
        assert!(chet, "cháu {chau} còn SỐNG sau dung_nhom");
        assert!(k.sach, "nhóm phải sạch: {k:?}");
        assert_eq!(k.cach, CachDung::Term, "sh + sleep chết vì TERM, không cần KILL: {k:?}");
    }

    /// ĐỐI CHỨNG DƯƠNG — chạy MỖI LƯỢT: cùng kịch bản nhưng đẻ bằng `lenh()` (không nhóm riêng),
    /// cháu PHẢI còn sống. Nếu phép này đỏ thì phép trên xanh vì lý do sai (kịch bản không đẻ
    /// được cháu, hoặc `song()` hỏng) — cả bộ không đáng tin.
    #[test]
    fn doi_chung_khong_nhom_rieng_thi_chau_song() {
        let f = tam("b");
        let (mut child, chau) = de(&mut lenh("sh"), &f, true);
        let _ = dung_nhom(&mut child, HAN_TERM_MAC_DINH);
        std::thread::sleep(Duration::from_millis(50));
        let con_song = song(chau);
        don(chau);
        assert!(con_song, "không nhóm riêng mà cháu vẫn chết ⇒ phép thử cháu không phân biệt được gì");
    }

    #[test]
    fn con_lo_term_thi_kill_sau_han() {
        let mut child = lenh_nhom("sh").args(["-c", "trap '' TERM; exec sleep 30"]).spawn().expect("spawn");
        std::thread::sleep(Duration::from_millis(100)); // cho `trap` kịp chạy trước khi TERM tới
        let pid = child.id();
        let k = dung_nhom(&mut child, Duration::from_millis(100));
        assert_eq!(k.cach, CachDung::Kill, "{k:?}");
        assert!(k.ms >= 100.0, "phải đợi hết hạn TERM: {k:?}");
        assert!(k.sach && !nhom_con_song(pid), "{k:?}");
    }

    /// Con đầu nhóm TỰ THOÁT mà cháu còn sống: `ConNhom::cho` phải quét nhóm (Paperclip :888-905).
    #[test]
    fn con_tu_thoat_van_quet_chau() {
        let f = tam("c");
        let (child, chau) = de(&mut lenh_nhom("sh"), &f, false);
        let mut c = ConNhom::nhan(child, HAN_TERM_MAC_DINH, "thu", "");
        let _ = c.cho();
        let chet = cho_chet(chau, Duration::from_secs(2));
        don(chau);
        assert!(chet, "cháu {chau} còn SỐNG sau khi con đầu nhóm tự thoát");
        assert_eq!(c.dung().cach, CachDung::DaThoatSan);
    }

    #[test]
    fn drop_con_nhom_la_dung() {
        let f = tam("d");
        let chau = {
            let mut cmd = lenh_nhom("sh");
            let kich_ban = format!("sleep 30 & echo $! > '{}'; wait", f.display());
            cmd.args(["-c", &kich_ban]);
            let c = ConNhom::nhan(cmd.spawn().expect("spawn"), HAN_TERM_MAC_DINH, "thu", "");
            let chau = doc_pid_chau(&f);
            drop(c);
            chau
        };
        let chet = cho_chet(chau, Duration::from_secs(2));
        don(chau);
        assert!(chet, "rơi ConNhom mà cháu {chau} còn SỐNG");
    }

    /// `kill_group` bản HM-KT-01 về NGAY khi nhóm chết (bản cũ ngủ cứng 120 ms), và về NGAY khi
    /// `pid` không phải một nhóm (bản cũ: hai lượt `/bin/kill` «No such process» + 120 ms suông).
    #[test]
    fn kill_group_ve_som() {
        let mut child = lenh_nhom("sleep").arg("30").spawn().expect("spawn");
        let t0 = Instant::now();
        kill_group(child.id());
        let ms = t0.elapsed().as_secs_f64() * 1000.0;
        let _ = child.kill();
        let _ = child.wait();
        assert!(ms < 100.0, "kill_group mất {ms:.1} ms — vẫn ngủ cứng?");

        let mut tran = lenh("sleep").arg("30").spawn().expect("spawn");
        let t0 = Instant::now();
        kill_group(tran.id());
        let ms = t0.elapsed().as_secs_f64() * 1000.0;
        let _ = tran.kill();
        let _ = tran.wait();
        assert!(ms < 20.0, "pid không phải nhóm mà kill_group mất {ms:.1} ms");
    }

    #[test]
    fn nhom_con_song_khong_bao_gio_ban_vao_nhom_cua_app() {
        assert!(!nhom_con_song(0) && !nhom_con_song(1) && !nhom_con_song(u32::MAX));
    }
}
