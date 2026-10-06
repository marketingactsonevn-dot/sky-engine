//! SỔ TIẾN TRÌNH CON TRÊN ĐĨA + QUÉT MỒ CÔI LÚC KHỞI ĐỘNG (HM-KT-25).
//!
//! ══════════════════════════════════════════════════════════════════════════════════════════
//! VÌ SAO CÓ FILE NÀY — ĐO 24/09 TRƯỚC KHI VIẾT MỘT DÒNG
//! ══════════════════════════════════════════════════════════════════════════════════════════
//! `RunEvent::Exit` (`lib.rs`) là chỗ dọn con DUY NHẤT của app. App chết kiểu không có `Exit` —
//! sập, Force Quit, `panic = "abort"` của bản phát hành — thì không ai dọn. Bàn đo: một cha giả đẻ
//! sidecar THẬT theo ĐÚNG cấu hình stdio của app (ống nào app đọc thì cha giả đọc), rồi `kill -9`
//! cha, theo dõi con 22 s:
//!
//! ```text
//!   curl tải model   (stdout/stderr null — `kho_model`, MiniMax)   SỐNG > 22 s · ppid 1 · vẫn ghi `.part`
//!   curl bộ nghe     (`--progress-bar` vào ống — `phude`)          SỐNG > 22 s · curl lờ SIGPIPE
//!   ffmpeg xuất clip (stats vào ống stderr — `cut.rs`)             SỐNG > 22 s · ffmpeg lờ SIGPIPE, vẫn
//!                                                                  ghi file ra THƯ MỤC GIAO KHÁCH
//!   sd-cli           (stdout ống có người đọc)                     chết sau 135–525 ms (SIGPIPE ở lần
//!                                                                  ghi stdout kế tiếp) — 3 lượt
//! ```
//!
//! Tức lời đặc tả «sd-cli mồ côi giữ 7 GB» KHÔNG dựng lại được với bản sd-cli hôm nay (nó tự chết
//! vì SIGPIPE — may, không phải thiết kế: xem ghi chú HM-AI-23), còn curl và ffmpeg thì CÓ, và sống
//! tới khi xong việc: một model vài GB, một lượt xuất vài chục phút. Lần mở app sau còn tệ hơn:
//! bấm «Tải» lại là curl thứ hai `--continue-at -` vào CÙNG file `.part` với curl mồ côi.
//!
//! ⚠️ BẪY ĐO (suýt đầy đĩa): `curl --limit-rate` KHÔNG hãm được `file:///dev/zero` — bàn đo ghi
//! 37 GB trong 22 s. Đo curl mồ côi thì ghi ra `/dev/null`, hoặc dùng một server http thật.
//!
//! ══════════════════════════════════════════════════════════════════════════════════════════
//! CƠ CHẾ
//! ══════════════════════════════════════════════════════════════════════════════════════════
//!   · Chỗ spawn một tiến trình SỐNG LÂU gọi `ghi(&child, loai, chi_tiet)` ngay sau `spawn`, giữ
//!     cái `Ve` trả về tới khi con xong. Mỗi con MỘT file `<pid>.json` trong `appData/tien-trinh`
//!     (khuôn Paperclip: một file một bản ghi, đọc hỏng thì bỏ qua). `Ve` rơi ⇒ xoá file. App chết
//!     không có `Drop` nào chạy ⇒ file ở lại — đúng thứ cần.
//!   · `ConNhom::nhan` (người trông của `lenh.rs`) tự ghi — curl của bảy họ model và sd-cli vào sổ
//!     mà không chỗ gọi nào phải nhớ.
//!   · Danh tính một tiến trình = pid + GIỜ BẮT ĐẦU tới micro-giây (kernel, `proc_pidinfo`) + đường
//!     file thực thi (`proc_pidpath`). pid bị cấp lại cho tiến trình khác thì giờ bắt đầu khác ⇒
//!     KHÔNG BAO GIỜ bắn nhầm (đối chứng âm ở `tests`).
//!   · Mồ côi = bản ghi có CHỦ (pid + giờ bắt đầu của bản app đã đẻ nó) KHÔNG còn sống, mà con thì
//!     còn sống và đúng danh tính. Chủ còn sống — chính app này, hay một bản SKY thứ hai đang mở
//!     cùng thư mục dữ liệu (dev + bản cài) — thì bản ghi là của người ta: không đụng, không xoá.
//!   · Lúc mở app, giao diện hỏi `tien_trinh_mo_coi` rồi HỎI Boss (luật kho «hỏi trước khi giết
//!     thứ Boss đang dùng», quyết định 32b): «Dừng tất cả» / «Để chạy tiếp» / đóng hộp = hỏi lại lần
//!     sau. Dừng = TERM → hỏi mỗi 5 ms tới hạn → KILL → kiểm, theo NHÓM khi con đứng đầu nhóm riêng.
//!   · `dong_het_cua_minh` ở cuối `RunEvent::Exit`: lưới cuối cho con CỦA CHÍNH app này mà sổ nào
//!     đó quên giết lúc thoát (đo 24/09: `phude` — curl bộ nghe, whisper — không có dòng nào ở `Exit`).
//!
//! Cơ chế học từ `Paperclip/server/src/services/local-service-supervisor.ts` (sổ bản ghi trên đĩa,
//! đọc an toàn, `terminateLocalService` dừng có kiểm) — Paperclip, MIT (notice đủ ở `lenh.rs`,
//! khối «MỘT NGƯỜI TRÔNG TIẾN TRÌNH CON»: Copyright (c) 2025 Paperclip AI). Viết lại theo cách SKY,
//! KHÁC bản gốc: so danh tính bằng giờ bắt đầu của kernel thay vì so dòng lệnh; có CHỦ để hai bản
//! app cùng mở không giết con của nhau; không tự dọn khi chưa hỏi.
//!
//! GHI KHÔNG `fsync` — CỐ Ý, khác `cut::ghi_atomic_vao_thu_muc` (4–8 ms mỗi lượt vì hai `sync_all`,
//! số đo ở đó). Sổ này chỉ phải sống qua một cú APP chết, và app chết thì cache trang của kernel
//! vẫn còn nguyên. Mất điện / kernel panic thì mọi tiến trình đã chết theo — một bản ghi mất hay cụt
//! lúc đó không để lại con mồ côi nào. tmp + rename vẫn giữ: bên đọc không bao giờ thấy file dở.
//!
//! ⏸ Windows / Linux: `danh_tinh` trả `None` ⇒ không ghi, không quét, không giết.

use std::fs;
use std::path::{Path, PathBuf};
use std::process::Child;
use std::sync::OnceLock;
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};

use crate::lenh::{HAN_KIEM_LAI, HAN_TERM_MAC_DINH, NHIP_KIEM};

/// Khuôn bản ghi. Đọc thấy số khác ⇒ coi là hỏng (xoá), không đoán.
const PHIEN_BAN: u32 = 1;

/// Thư mục sổ, tính từ thư mục dữ liệu của app.
pub const TEN_THU_MUC: &str = "tien-trinh";

/// Hạn TERM → KILL theo LOẠI việc — đi theo hợp đồng Huỷ đang có của từng chỗ spawn, không đặt
/// một luật mới. ffmpeg (`cut.rs`, convert của Download) giữ «HUỶ = GIẾT»: TERM là ffmpeg ghi đuôi
/// file, và một clip bị cắt ngắn mà có đuôi hợp lệ trông Y NHƯ một clip xong (đầu `cut.rs`,
/// `discard_partial_output`). Còn lại TERM trước (curl đóng `.part` gọn, sd-cli buông GPU).
pub fn han_term(loai: &str) -> Duration {
    match loai {
        // `phong-to-ai` (HM-AI-30): Python + hai ffmpeg cháu — TERM là encoder ghi đuôi file tạm.
        "xuat-video" | "do-am-luong" | "quet-chuyen-dong" | "chuyen-ma" | "phong-to-ai" => Duration::ZERO,
        _ => HAN_TERM_MAC_DINH,
    }
}

/// Danh tính của bản app đang chạy — CHỦ của mọi bản ghi nó viết.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Chu {
    pub pid: u32,
    pub bat_dau_us: u64,
}

/// Danh tính một tiến trình đang chạy, hỏi thẳng kernel.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct DanhTinh {
    /// Giờ bắt đầu (µs từ epoch) — đặt lúc fork, `exec` không đổi.
    pub bat_dau_us: u64,
    /// File thực thi hiện hành (sau `exec`). Rỗng khi kernel không trả (file đã bị xoá…).
    pub duong: String,
    pub pgid: u32,
}

/// Một dòng trong sổ — đúng một file `<pid>.json`.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct BanGhi {
    pub v: u32,
    pub pid: u32,
    /// Con đứng đầu nhóm riêng lúc đẻ (`pgid == pid`) ⇒ dừng theo NHÓM, quét được cả cháu.
    pub nhom: bool,
    pub duong: String,
    pub bat_dau_us: u64,
    /// Khoá loại việc (`xuat-video`, `tai-model`…) — nhãn trên màn và hạn TERM đọc từ nó.
    pub loai: String,
    /// File con đang ghi (clip ra, `.part`…), rỗng khi không có. Chỉ để HIỆN cho Boss thấy file
    /// nào dở dang — không bao giờ tự xoá theo nó.
    #[serde(default)]
    pub chi_tiet: String,
    pub chu_pid: u32,
    pub chu_bat_dau_us: u64,
}

struct SoMo {
    thu_muc: PathBuf,
    chu: Chu,
}

static SO: OnceLock<SoMo> = OnceLock::new();

/// Mở sổ — MỘT lần, ở `setup` của bản chạy thật (không ở chế độ tự kiểm). Chưa mở thì `ghi` là
/// không-op: phép thử đơn vị và bàn đo không rải file vào thư mục dữ liệu của Boss.
pub fn mo(thu_muc: PathBuf) -> bool {
    let Some(chu) = chu_cua_toi() else { return false };
    SO.set(SoMo { thu_muc, chu }).is_ok()
}

/// Danh tính của chính tiến trình này.
pub fn chu_cua_toi() -> Option<Chu> {
    let pid = std::process::id();
    danh_tinh(pid).map(|d| Chu { pid, bat_dau_us: d.bat_dau_us })
}

/// Hỏi kernel về `pid`. `None` = không có tiến trình đang CHẠY mang pid này (không tồn tại, hoặc
/// chỉ còn là xác zombie chờ cha gặt — xác không chiếm CPU, không ghi file, không cần ai giết).
///
/// GIỚI HẠN (đo 24/09): chương trình TỰ `exec` sang file khác ngay khi chạy — `/bin/sh` của macOS
/// là shim `exec` sang `/bin/bash`, python bản framework `exec` sang `Python.app` — thì bản ghi có
/// thể chụp file TRƯỚC `exec`, lúc quét kernel báo file SAU ⇒ lệch ⇒ không nhận là mồ côi. Đó là
/// phía AN TOÀN (bỏ sót, không giết nhầm). Mọi chỗ đang ghi sổ đẻ file thật không tự `exec`
/// (curl, ffmpeg, sd-cli, whisper-cli, yt-dlp); chỗ mới muốn ghi sổ một launcher thì phải đo lại.
#[cfg(target_os = "macos")]
pub fn danh_tinh(pid: u32) -> Option<DanhTinh> {
    if pid == 0 || pid > i32::MAX as u32 {
        return None;
    }
    let co = std::mem::size_of::<libc::proc_bsdinfo>() as libc::c_int;
    // SAFETY: `proc_bsdinfo` là struct C thuần (toàn số), số 0 là giá trị hợp lệ.
    let mut info: libc::proc_bsdinfo = unsafe { std::mem::zeroed() };
    // SAFETY: bộ đệm đúng `co` byte; kernel ghi tối đa `co` byte và trả số byte đã ghi.
    let n = unsafe {
        libc::proc_pidinfo(pid as libc::c_int, libc::PROC_PIDTBSDINFO, 0, (&mut info as *mut libc::proc_bsdinfo).cast(), co)
    };
    if n != co || info.pbi_status == libc::SZOMB {
        return None;
    }
    let mut buf = vec![0u8; libc::PROC_PIDPATHINFO_MAXSIZE as usize];
    // SAFETY: bộ đệm `PROC_PIDPATHINFO_MAXSIZE` byte như `man proc_pidpath` đòi.
    let m = unsafe { libc::proc_pidpath(pid as libc::c_int, buf.as_mut_ptr().cast(), buf.len() as u32) };
    buf.truncate(m.max(0) as usize);
    Some(DanhTinh {
        bat_dau_us: info.pbi_start_tvsec.saturating_mul(1_000_000).saturating_add(info.pbi_start_tvusec),
        duong: String::from_utf8_lossy(&buf).into_owned(),
        pgid: info.pbi_pgid,
    })
}

/// ⏸ Ngoài macOS: không hỏi được giờ bắt đầu ⇒ không ghi, không giết (an toàn hơn đoán).
#[cfg(not(target_os = "macos"))]
pub fn danh_tinh(_pid: u32) -> Option<DanhTinh> {
    None
}

/// Vé của một con trong sổ — rơi là xoá bản ghi (con đã xong, không còn gì để trông).
#[must_use = "giữ vé tới khi tiến trình con xong — rơi ngay là xoá bản ghi ngay"]
pub struct Ve {
    tep: Option<PathBuf>,
}

impl Ve {
    /// Vé rỗng (sổ chưa mở, hoặc ghi không được) — rơi không làm gì.
    pub fn rong() -> Ve {
        Ve { tep: None }
    }
}

impl Drop for Ve {
    fn drop(&mut self) {
        if let Some(p) = self.tep.take() {
            let _ = fs::remove_file(p);
        }
    }
}

/// Ghi `child` vào sổ của app. Gọi NGAY sau `spawn`, giữ vé tới khi con xong. Không bao giờ
/// làm hỏng lượt spawn: sổ chưa mở / ghi lỗi ⇒ vé rỗng + một dòng stderr.
pub fn ghi(child: &Child, loai: &str, chi_tiet: &str) -> Ve {
    let Some(so) = SO.get() else { return Ve::rong() };
    Ve { tep: ghi_vao(&so.thu_muc, so.chu, child.id(), loai, chi_tiet) }
}

/// Thân của `ghi`, tách ra cho phép thử (thư mục + chủ truyền vào, không qua biến toàn cục).
pub fn ghi_vao(thu_muc: &Path, chu: Chu, pid: u32, loai: &str, chi_tiet: &str) -> Option<PathBuf> {
    // Con đã thoát ngay sau spawn (hoặc không phải macOS): không có gì để trông.
    let dt = danh_tinh(pid)?;
    let bg = BanGhi {
        v: PHIEN_BAN,
        pid,
        nhom: dt.pgid == pid,
        duong: dt.duong,
        bat_dau_us: dt.bat_dau_us,
        loai: loai.to_string(),
        chi_tiet: chi_tiet.to_string(),
        chu_pid: chu.pid,
        chu_bat_dau_us: chu.bat_dau_us,
    };
    let tep = thu_muc.join(format!("{pid}.json"));
    let tmp = thu_muc.join(format!("{pid}.json.tmp-{}", std::process::id()));
    let kq = serde_json::to_vec(&bg)
        .map_err(std::io::Error::other)
        .and_then(|json| {
            fs::create_dir_all(thu_muc)?;
            fs::write(&tmp, json)?;
            fs::rename(&tmp, &tep)
        });
    match kq {
        Ok(()) => Some(tep),
        Err(e) => {
            let _ = fs::remove_file(&tmp);
            eprintln!("[so_nhom] không ghi được sổ cho pid {pid} ({loai}): {e}");
            None
        }
    }
}

fn doc(tep: &Path) -> Option<BanGhi> {
    let bg: BanGhi = serde_json::from_slice(&fs::read(tep).ok()?).ok()?;
    let dung_ten = tep.file_stem().and_then(|s| s.to_str()) == Some(bg.pid.to_string().as_str());
    (bg.v == PHIEN_BAN && dung_ten).then_some(bg)
}

fn khop(bg: &BanGhi, d: &DanhTinh) -> bool {
    d.bat_dau_us == bg.bat_dau_us && d.duong == bg.duong
}

enum Phan {
    /// Chủ đã chết, con còn sống và đúng danh tính.
    MoCoi,
    /// Chủ còn sống (chính app này, hoặc bản SKY khác đang mở) — không phải việc của lượt quét.
    CuaChuSong,
    /// Con đã đi, hoặc pid đã thuộc về tiến trình khác — bản ghi hết nghĩa.
    HetNghia,
}

fn phan_loai(bg: &BanGhi, chu_nay: Chu) -> Phan {
    let chu_song = (bg.chu_pid == chu_nay.pid && bg.chu_bat_dau_us == chu_nay.bat_dau_us)
        || danh_tinh(bg.chu_pid).is_some_and(|d| d.bat_dau_us == bg.chu_bat_dau_us);
    if chu_song {
        return Phan::CuaChuSong;
    }
    match danh_tinh(bg.pid) {
        Some(d) if khop(bg, &d) => Phan::MoCoi,
        _ => Phan::HetNghia,
    }
}

/// Một tiến trình mồ côi, như giao diện cần để hỏi Boss.
#[derive(Serialize, Clone, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct MoCoi {
    pub pid: u32,
    pub loai: String,
    /// Tên file thực thi (không đường dẫn) — «ffmpeg-aarch64-apple-darwin», «curl».
    pub ten: String,
    pub chi_tiet: String,
    /// Giờ bắt đầu, mili-giây từ epoch.
    pub bat_dau_ms: u64,
    pub nhom: bool,
}

/// QUÉT SỔ: trả các con mồ côi, và dọn bản ghi hết nghĩa (con đã đi / pid tái dùng / file hỏng /
/// mảnh tmp của một lần chết giữa ghi). Bản ghi của chủ còn sống giữ nguyên. Không giết ai.
pub fn quet(thu_muc: &Path, chu_nay: Chu) -> Vec<MoCoi> {
    let Ok(ds) = fs::read_dir(thu_muc) else { return Vec::new() };
    let mut ra = Vec::new();
    for e in ds.flatten() {
        let p = e.path();
        let ten = e.file_name().to_string_lossy().into_owned();
        if let Some((_, chu_tmp)) = ten.split_once(".json.tmp-") {
            // Mảnh ghi dở: chỉ xoá khi bản app viết nó đã chết (bản kia có thể đang rename).
            if chu_tmp.parse().ok().and_then(danh_tinh).is_none() {
                let _ = fs::remove_file(&p);
            }
            continue;
        }
        if !ten.ends_with(".json") {
            continue;
        }
        let Some(bg) = doc(&p) else {
            // Sổ hỏng ⇒ bỏ qua dòng ấy, KHÔNG chặn khởi động.
            eprintln!("[so_nhom] bản ghi hỏng, bỏ: {ten}");
            let _ = fs::remove_file(&p);
            continue;
        };
        match phan_loai(&bg, chu_nay) {
            Phan::MoCoi => ra.push(MoCoi {
                pid: bg.pid,
                ten: Path::new(&bg.duong).file_name().map(|s| s.to_string_lossy().into_owned()).unwrap_or_default(),
                loai: bg.loai,
                chi_tiet: bg.chi_tiet,
                bat_dau_ms: bg.bat_dau_us / 1000,
                nhom: bg.nhom,
            }),
            Phan::CuaChuSong => {}
            Phan::HetNghia => {
                let _ = fs::remove_file(&p);
            }
        }
    }
    ra.sort_by_key(|m| (m.bat_dau_ms, m.pid));
    ra
}

/// Kết cục dừng một mồ côi.
#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct KetQuaDung {
    pub pid: u32,
    /// Sau cùng không còn tiến trình nào của nó chạy (cả nhóm, nếu có nhóm).
    pub sach: bool,
    /// `term` · `kill` · `da-thoat` (tự đi trước khi bắn) · `khong-co` (không có trong sổ) ·
    /// `chu-con-song` (của một bản app đang chạy — từ chối).
    pub cach: &'static str,
    pub ms: f64,
}

#[cfg(unix)]
fn gui(pid: u32, nhom: bool, sig: libc::c_int) {
    // SAFETY: `pid` đã qua kiểm danh tính ngay trước đó; `killpg`/`kill` không đụng bộ nhớ.
    unsafe {
        if nhom {
            libc::killpg(pid as libc::pid_t, sig);
        } else {
            libc::kill(pid as libc::pid_t, sig);
        }
    }
}

/// DỪNG MỘT MỒ CÔI — chỉ pid CÓ trong sổ, chỉ khi chủ đã chết và danh tính còn khớp (giao diện
/// không biến được lệnh này thành «giết pid tuỳ ý»). TERM (bỏ khi `han_term = 0`) → hỏi mỗi
/// `NHIP_KIEM` tới hạn → KILL → kiểm tới `HAN_KIEM_LAI`. Có nhóm riêng thì bắn theo NHÓM: cháu
/// (ffmpeg của yt-dlp…) đi cùng. CHẶN tới hạn TERM + hạn kiểm — gọi ngoài luồng chính.
pub fn dung(thu_muc: &Path, chu_nay: Chu, pid: u32) -> KetQuaDung {
    let t0 = Instant::now();
    let ra = |sach, cach| KetQuaDung { pid, sach, cach, ms: t0.elapsed().as_secs_f64() * 1000.0 };
    let tep = thu_muc.join(format!("{pid}.json"));
    let Some(bg) = doc(&tep) else { return ra(false, "khong-co") };
    match phan_loai(&bg, chu_nay) {
        Phan::CuaChuSong => return ra(false, "chu-con-song"),
        Phan::HetNghia => {
            let _ = fs::remove_file(&tep);
            return ra(true, "da-thoat");
        }
        Phan::MoCoi => {}
    }
    let sach = dung_da_kiem(&bg, han_term(&bg.loai));
    if sach.0 {
        let _ = fs::remove_file(&tep);
    }
    ra(sach.0, sach.1)
}

/// Thân chung của `dung` và `dong_het_cua_minh`: `bg` đã được kiểm là đúng tiến trình đang chạy.
#[cfg(unix)]
fn dung_da_kiem(bg: &BanGhi, han: Duration) -> (bool, &'static str) {
    let pid = bg.pid;
    // Còn chạy = con còn đúng danh tính, hoặc (có nhóm) nhóm còn thành viên đang chạy. pgid không
    // bị cấp lại chừng nào nhóm còn người (POSIX), nên hỏi nhóm sau khi con đầu nhóm đã đi vẫn an toàn.
    let con_chay = || danh_tinh(pid).is_some_and(|d| khop(bg, &d)) || (bg.nhom && crate::lenh::nhom_con_song(pid));
    let mut cach = "term";
    if han.is_zero() {
        cach = "kill";
    } else {
        gui(pid, bg.nhom, libc::SIGTERM);
        let het = Instant::now() + han;
        while con_chay() && Instant::now() < het {
            std::thread::sleep(NHIP_KIEM);
        }
    }
    if con_chay() {
        gui(pid, bg.nhom, libc::SIGKILL);
        cach = "kill";
    }
    let het = Instant::now() + HAN_KIEM_LAI;
    while con_chay() && Instant::now() < het {
        std::thread::sleep(NHIP_KIEM);
    }
    (!con_chay(), cach)
}

#[cfg(not(unix))]
fn dung_da_kiem(_bg: &BanGhi, _han: Duration) -> (bool, &'static str) {
    (false, "khong-ho-tro")
}

/// «Để chạy tiếp»: gạch bản ghi của một mồ côi khỏi sổ — Boss đã quyết, không hỏi lại. Bản ghi
/// của chủ còn sống thì không đụng.
pub fn bo_qua(thu_muc: &Path, chu_nay: Chu, pid: u32) {
    let tep = thu_muc.join(format!("{pid}.json"));
    if let Some(bg) = doc(&tep) {
        if !matches!(phan_loai(&bg, chu_nay), Phan::CuaChuSong) {
            let _ = fs::remove_file(&tep);
        }
    }
}

/// LƯỚI CUỐI LÚC THOÁT: con CỦA CHÍNH app này còn chạy sau mọi `kill_all` của `RunEvent::Exit`
/// ⇒ dừng (đó đã là luật của `Exit` với mọi sổ khác — không phải việc «hỏi»: Boss đang thoát app).
/// Trả số con đã phải dừng. Không có con nào sót thì chỉ tốn một lượt đọc thư mục.
pub fn dong_het_cua_minh() -> usize {
    let Some(so) = SO.get() else { return 0 };
    let Ok(ds) = fs::read_dir(&so.thu_muc) else { return 0 };
    let mut n = 0;
    for e in ds.flatten() {
        let p = e.path();
        let Some(bg) = doc(&p) else { continue };
        if bg.chu_pid != so.chu.pid || bg.chu_bat_dau_us != so.chu.bat_dau_us {
            continue;
        }
        if danh_tinh(bg.pid).is_some_and(|d| khop(&bg, &d)) {
            let (sach, cach) = dung_da_kiem(&bg, han_term(&bg.loai));
            eprintln!("[so_nhom] thoát app: con {} ({}) còn chạy — {cach}, sạch = {sach}", bg.pid, bg.loai);
            n += 1;
        }
        let _ = fs::remove_file(&p);
    }
    n
}

/* ══ LỆNH IPC ═══════════════════════════════════════════════════════════════════════════════
   Ba lệnh, cả ba `async` + `spawn_blocking` (N-sexies-3: dừng CHẶN tới hạn TERM + hạn kiểm, và
   quét đọc đĩa). Người gọi: `src/lib/tienTrinhMoCoi.ts` — tên lệnh gõ thẳng ở chỗ gọi để phép 5
   của `check-drop.mjs` thấy được. */

/// Các con mồ côi của lần chạy trước. Sổ chưa mở (chế độ tự kiểm, không có thư mục dữ liệu) ⇒ rỗng.
#[tauri::command]
pub async fn tien_trinh_mo_coi() -> Result<Vec<MoCoi>, String> {
    let Some(so) = SO.get() else { return Ok(Vec::new()) };
    tauri::async_runtime::spawn_blocking(move || quet(&so.thu_muc, so.chu))
        .await
        .map_err(|e| format!("quet-hong: {e}"))
}

/// Boss bấm «Dừng tất cả».
#[tauri::command]
pub async fn dung_tien_trinh_mo_coi(app: tauri::AppHandle, pids: Vec<u32>) -> Result<Vec<KetQuaDung>, String> {
    let Some(so) = SO.get() else { return Ok(Vec::new()) };
    let ra = tauri::async_runtime::spawn_blocking(move || {
        pids.into_iter().map(|pid| dung(&so.thu_muc, so.chu, pid)).collect::<Vec<_>>()
    })
    .await
    .map_err(|e| format!("dung-hong: {e}"))?;
    let sach = ra.iter().filter(|k| k.sach).count();
    let dong = format!(
        "[so_nhom] Boss dừng {} tiến trình mồ côi của lần trước — sạch {sach}/{} ({})",
        ra.len(),
        ra.len(),
        ra.iter().map(|k| format!("{}:{}", k.pid, k.cach)).collect::<Vec<_>>().join(" "),
    );
    crate::vongdoi::ghi_stderr_log(crate::vongdoi::engine_logs_dir(&app), &dong);
    eprintln!("{dong}");
    Ok(ra)
}

/// Boss bấm «Để chạy tiếp».
#[tauri::command]
pub async fn bo_qua_tien_trinh_mo_coi(pids: Vec<u32>) -> Result<(), String> {
    let Some(so) = SO.get() else { return Ok(()) };
    tauri::async_runtime::spawn_blocking(move || {
        for pid in pids {
            bo_qua(&so.thu_muc, so.chu, pid);
        }
    })
    .await
    .map_err(|e| format!("bo-qua-hong: {e}"))
}

/// PHÉP THỬ — cùng khuôn «chờ bằng TÍN HIỆU THẬT, dọn TRƯỚC khi assert» của `lenh.rs`: một lượt đỏ
/// không được để lại `sleep` nào trên máy Boss.
///
/// Phép chính (`mo_coi_that_sau_kill_9_cha`) dựng lại ĐÚNG cú app sập: chạy lại CHÍNH file thử này
/// làm một «app giả» (`vai_app_gia`, `#[ignore]` + biến môi trường — không có biến thì về ngay), nó
/// mở sổ thật, đẻ con qua `lenh_nhom` / `lenh` / `ConNhom` rồi đứng chờ; phép thử `kill -9` nó rồi
/// quét, dừng, và đòi `pgrep` = 0. Đối chứng dương nằm TRONG phép: ngay sau cú `kill -9`, mọi con
/// phải còn SỐNG (đó là con bug) — không thì phép xanh vì lý do sai.
#[cfg(all(test, target_os = "macos"))]
mod tests {
    use super::*;
    use crate::lenh::{lenh, lenh_nhom, ConNhom};
    use std::process::Stdio;

    const BIEN_VAI: &str = "SKY_SO_NHOM_VAI";

    fn san(ten: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("sky-so-nhom-{}-{ten}", std::process::id()));
        let _ = fs::remove_dir_all(&d);
        fs::create_dir_all(&d).unwrap();
        d
    }

    fn song(pid: u32) -> bool {
        danh_tinh(pid).is_some()
    }

    fn cho_chet(pid: u32, han: Duration) -> bool {
        let het = Instant::now() + han;
        while song(pid) && Instant::now() < het {
            std::thread::sleep(Duration::from_millis(2));
        }
        !song(pid)
    }

    fn giet(pid: u32) {
        if song(pid) {
            // SAFETY: pid của chính phép thử (hoặc cháu của nó).
            unsafe { libc::kill(pid as libc::pid_t, libc::SIGKILL) };
        }
    }

    fn so_ban_ghi(d: &Path) -> usize {
        fs::read_dir(d).map(|r| r.flatten().filter(|e| e.path().extension().is_some_and(|x| x == "json")).count()).unwrap_or(0)
    }

    fn doc_so(f: &Path, han: Duration) -> Option<String> {
        let het = Instant::now() + han;
        loop {
            if let Ok(s) = fs::read_to_string(f) {
                if s.ends_with('\n') {
                    return Some(s);
                }
            }
            if Instant::now() > het {
                return None;
            }
            std::thread::sleep(Duration::from_millis(5));
        }
    }

    /// Một chủ ĐÃ CHẾT: pid của chính mình nhưng giờ bắt đầu sai — `phan_loai` hỏi kernel và thấy
    /// không khớp, y như bản app đã sập.
    fn chu_da_chet() -> Chu {
        Chu { pid: std::process::id(), bat_dau_us: 1 }
    }

    fn sleep_nhom() -> Child {
        lenh_nhom("sleep").arg("30").stdin(Stdio::null()).spawn().expect("spawn sleep")
    }

    /// «APP GIẢ» — chỉ chạy khi được `mo_coi_that_sau_kill_9_cha` gọi lại với `SKY_SO_NHOM_VAI`.
    #[test]
    #[ignore = "vai diễn cho phép thử kill -9 — tự chạy khi có biến SKY_SO_NHOM_VAI"]
    // Cố ý không `wait`: vai này bị `kill -9` khi con còn chạy — chính là cú app sập cần dựng lại.
    #[allow(clippy::zombie_processes)]
    fn vai_app_gia() {
        let Ok(d) = std::env::var(BIEN_VAI) else { return };
        let d = PathBuf::from(d);
        assert!(mo(d.clone()), "mở sổ");
        // ① con dừng tử tế qua người trông ⇒ bản ghi PHẢI biến mất.
        let mut xong = ConNhom::nhan(sleep_nhom(), HAN_TERM_MAC_DINH, "thu-dung", "");
        assert!(xong.dung().sach);
        // ② con tự xong, vé rơi ⇒ bản ghi PHẢI biến mất.
        {
            let mut ngan = lenh("sleep").arg("0.2").stdin(Stdio::null()).spawn().unwrap();
            let _ve = ghi(&ngan, "thu-ngan", "");
            let _ = ngan.wait();
        }
        // ③ ba con sống lâu, app «sập» khi chúng còn chạy.
        let f = d.join("chau.pid");
        let kich_ban = format!("sleep 30 & echo $! > '{}'; wait", f.display());
        // `/bin/bash`, KHÔNG `sh`: `/bin/sh` của macOS là cái shim tự `exec` sang bash — bản ghi chụp
        // được `/bin/sh`, lúc quét thì kernel báo `/bin/bash` ⇒ lệch file thực thi ⇒ không nhận (đã
        // đỏ đúng vì thế lần chạy đầu). Xem «GIỚI HẠN» ở `danh_tinh`.
        let nhom = lenh_nhom("/bin/bash").args(["-c", &kich_ban]).stdin(Stdio::null()).spawn().unwrap();
        let _v1 = ghi(&nhom, "xuat-video", "/Giao khach/clip-03.mp4");
        let tran = lenh("sleep").arg("30").stdin(Stdio::null()).spawn().unwrap();
        let _v2 = ghi(&tran, "tai-model", "");
        let cn = sleep_nhom();
        let cn_pid = cn.id();
        let _cn = ConNhom::nhan(cn, HAN_TERM_MAC_DINH, "sinh-anh", "");
        let het = Instant::now() + Duration::from_secs(10);
        let chau = loop {
            if let Some(p) = fs::read_to_string(&f).ok().and_then(|s| s.trim().parse::<u32>().ok()) {
                break p;
            }
            assert!(Instant::now() < het, "sh không ghi pid cháu");
            std::thread::sleep(Duration::from_millis(2));
        };
        let _ = fs::remove_file(&f);
        fs::write(d.join("pids.txt"), format!("{} {chau} {} {cn_pid}\n", nhom.id(), tran.id())).unwrap();
        // Tự chết nếu không ai giết (BAY §O luật 2) — con `sleep 30` cũng tự đi sau 30 s.
        std::thread::sleep(Duration::from_secs(40));
    }

    #[test]
    fn mo_coi_that_sau_kill_9_cha() {
        let d = san("that");
        let mut cha = std::process::Command::new(std::env::current_exe().unwrap())
            .args(["--exact", "so_nhom::tests::vai_app_gia", "--ignored", "--test-threads=1"])
            .env(BIEN_VAI, &d)
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
            .expect("chạy lại file thử làm app giả");
        let Some(dong) = doc_so(&d.join("pids.txt"), Duration::from_secs(30)) else {
            let _ = cha.kill();
            let _ = cha.wait();
            panic!("app giả không báo pid (không chạy được vai_app_gia?)");
        };
        let pids: Vec<u32> = dong.split_whitespace().map(|s| s.parse().unwrap()).collect();
        let [nhom, chau, tran, cn] = pids[..] else { panic!("pids.txt sai khuôn: {dong}") };
        // APP SẬP: không `Drop`, không `RunEvent::Exit`.
        // SAFETY: `cha` là con của chính phép thử.
        unsafe { libc::kill(cha.id() as libc::pid_t, libc::SIGKILL) };
        let _ = cha.wait();
        std::thread::sleep(Duration::from_millis(100));
        let tat_ca = [nhom, chau, tran, cn];
        let don = || tat_ca.iter().for_each(|p| giet(*p));

        // ĐỐI CHỨNG DƯƠNG = CON BUG: app đã chết mà cả bốn còn chạy (ppid giờ là launchd).
        let con_song: Vec<u32> = tat_ca.iter().copied().filter(|p| song(*p)).collect();
        if con_song.len() != 4 {
            don();
            panic!("sau kill -9 chỉ {con_song:?} còn sống — kịch bản không dựng được mồ côi, phép thử không nói được gì");
        }
        // Hai bản ghi của con đã xong (① ②) phải đã biến mất ⇒ đúng 3.
        let n = so_ban_ghi(&d);
        let chu = chu_cua_toi().unwrap();
        let mc = quet(&d, chu);
        if n != 3 || mc.len() != 3 {
            don();
            panic!("sổ có {n} bản ghi, quét ra {} mồ côi (chờ 3 và 3): {mc:?}", mc.len());
        }
        let mut loai: Vec<&str> = mc.iter().map(|m| m.loai.as_str()).collect();
        loai.sort();
        assert_eq!(loai, ["sinh-anh", "tai-model", "xuat-video"]);
        let xv = mc.iter().find(|m| m.loai == "xuat-video").unwrap();
        assert!(xv.nhom && xv.ten == "bash" && xv.chi_tiet == "/Giao khach/clip-03.mp4", "{xv:?}");
        assert!(!mc.iter().find(|m| m.loai == "tai-model").unwrap().nhom, "con đẻ qua lenh() không có nhóm riêng");

        let kq: Vec<KetQuaDung> = mc.iter().map(|m| dung(&d, chu, m.pid)).collect();
        let chet = tat_ca.iter().all(|p| cho_chet(*p, Duration::from_secs(2)));
        don();
        assert!(kq.iter().all(|k| k.sach), "{kq:?}");
        assert!(chet, "còn tiến trình sống sau dung(): {:?}", tat_ca.iter().filter(|p| song(**p)).collect::<Vec<_>>());
        assert_eq!(so_ban_ghi(&d), 0, "dừng sạch thì bản ghi phải đi");
        // xuat-video là «HUỶ = GIẾT» (ffmpeg không được ghi đuôi hợp lệ cho một clip dở).
        assert_eq!(kq.iter().find(|k| k.pid == nhom).unwrap().cach, "kill");
        assert_eq!(kq.iter().find(|k| k.pid == cn).unwrap().cach, "term");
        let _ = fs::remove_dir_all(&d);
    }

    /// «APP GIẢ» ĐANG THOÁT — một sổ nào đó quên giết con lúc `RunEvent::Exit` (vé bị `forget` =
    /// không ai trả), cộng một bản ghi của CHỦ KHÁC còn sống trong cùng thư mục.
    #[test]
    #[ignore = "vai diễn cho phép thử lưới thoát — tự chạy khi có biến SKY_SO_NHOM_VAI"]
    #[allow(clippy::zombie_processes)] // con bị lưới giết; vai thoát ngay sau đó, launchd gặt
    fn vai_app_thoat() {
        let Ok(d) = std::env::var(BIEN_VAI) else { return };
        let d = PathBuf::from(d);
        assert!(mo(d.clone()));
        let quen = sleep_nhom();
        std::mem::forget(ghi(&quen, "nghe", ""));
        let so = |k: &str| std::env::var(k).unwrap().parse::<u64>().unwrap();
        let chu_khac = Chu { pid: so("SKY_CHU_KHAC_PID") as u32, bat_dau_us: so("SKY_CHU_KHAC_US") };
        ghi_vao(&d, chu_khac, so("SKY_CON_KHAC_PID") as u32, "tai-model", "").unwrap();
        let n = dong_het_cua_minh();
        fs::write(d.join("ket.txt"), format!("{n} {}\n", quen.id())).unwrap();
    }

    /// LƯỚI CUỐI LÚC THOÁT: con CỦA MÌNH còn chạy ⇒ dừng + gạch sổ; bản ghi của chủ khác còn sống ⇒
    /// không đụng (hai bản SKY cùng mở: thoát bản này không được giết việc của bản kia).
    #[test]
    fn luoi_thoat_chi_dung_con_cua_minh() {
        let d = san("thoat");
        let chu = chu_cua_toi().unwrap();
        let mut khac = sleep_nhom();
        let mut cha = std::process::Command::new(std::env::current_exe().unwrap())
            .args(["--exact", "so_nhom::tests::vai_app_thoat", "--ignored", "--test-threads=1"])
            .env(BIEN_VAI, &d)
            .env("SKY_CHU_KHAC_PID", chu.pid.to_string())
            .env("SKY_CHU_KHAC_US", chu.bat_dau_us.to_string())
            .env("SKY_CON_KHAC_PID", khac.id().to_string())
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
            .unwrap();
        let dong = doc_so(&d.join("ket.txt"), Duration::from_secs(30));
        let _ = cha.wait();
        let (n, quen) = dong
            .as_deref()
            .and_then(|s| s.split_once(' '))
            .map(|(a, b)| (a.parse::<usize>().unwrap_or(99), b.trim().parse::<u32>().unwrap_or(0)))
            .unwrap_or((99, 0));
        let quen_chet = cho_chet(quen, Duration::from_secs(1));
        giet(quen);
        let khac_song = song(khac.id());
        let file_khac = d.join(format!("{}.json", khac.id())).exists();
        let _ = khac.kill();
        let _ = khac.wait();
        assert_eq!(n, 1, "lưới thoát phải dừng đúng một con của mình: {dong:?}");
        assert!(quen_chet, "con bị quên {quen} còn SỐNG sau lưới thoát");
        assert!(!d.join(format!("{quen}.json")).exists(), "bản ghi con của mình phải đi");
        assert!(khac_song && file_khac, "lưới thoát đã đụng việc của chủ khác (sống {khac_song}, file {file_khac})");
        let _ = fs::remove_dir_all(&d);
    }

    /// ĐỐI CHỨNG ÂM — pid còn sống nhưng GIỜ BẮT ĐẦU lệch một micro-giây (tức pid đã về tay tiến
    /// trình khác): không được báo, không được giết; bản ghi hết nghĩa thì xoá.
    #[test]
    fn lech_gio_bat_dau_thi_khong_giet() {
        let d = san("lechgio");
        let mut c = sleep_nhom();
        let pid = c.id();
        let tep = ghi_vao(&d, chu_da_chet(), pid, "xuat-video", "").unwrap();
        let mut bg = doc(&tep).unwrap();
        bg.bat_dau_us += 1;
        fs::write(&tep, serde_json::to_vec(&bg).unwrap()).unwrap();
        let chu = chu_cua_toi().unwrap();
        let mc = quet(&d, chu);
        let con_song = song(pid);
        let con_file = tep.exists();
        let k = dung(&d, chu, pid);
        let van_song = song(pid);
        let _ = c.kill();
        let _ = c.wait();
        assert!(mc.is_empty() && con_song && !con_file, "{mc:?} sống={con_song} file={con_file}");
        assert_eq!(k.cach, "khong-co");
        assert!(van_song, "dung() đã giết một pid không có trong sổ");
        let _ = fs::remove_dir_all(&d);
    }

    /// ĐỐI CHỨNG ÂM — cùng pid, cùng giờ, nhưng FILE THỰC THI khác.
    #[test]
    fn lech_duong_thi_khong_giet() {
        let d = san("lechduong");
        let mut c = sleep_nhom();
        let pid = c.id();
        let tep = ghi_vao(&d, chu_da_chet(), pid, "tai-model", "").unwrap();
        let mut bg = doc(&tep).unwrap();
        bg.duong = "/usr/bin/khac".into();
        fs::write(&tep, serde_json::to_vec(&bg).unwrap()).unwrap();
        let mc = quet(&d, chu_cua_toi().unwrap());
        let van_song = song(pid);
        let _ = c.kill();
        let _ = c.wait();
        assert!(mc.is_empty() && van_song && !tep.exists());
        let _ = fs::remove_dir_all(&d);
    }

    /// Chủ CÒN SỐNG (chính app này; hay một bản SKY thứ hai đang mở — ở đây một `sleep` thật đóng
    /// vai chủ) ⇒ con của người ta: không báo, không xoá, `dung` từ chối, `bo_qua` không đụng.
    #[test]
    fn chu_con_song_thi_khong_dung_vao() {
        let d = san("chusong");
        let chu = chu_cua_toi().unwrap();
        let mut chu_khac_p = sleep_nhom();
        let chu_khac = Chu { pid: chu_khac_p.id(), bat_dau_us: danh_tinh(chu_khac_p.id()).unwrap().bat_dau_us };
        let mut a = sleep_nhom();
        let mut b = sleep_nhom();
        let ta = ghi_vao(&d, chu, a.id(), "tai-model", "").unwrap();
        let tb = ghi_vao(&d, chu_khac, b.id(), "tai-model", "").unwrap();
        let mc = quet(&d, chu);
        let ka = dung(&d, chu, a.id());
        let kb = dung(&d, chu, b.id());
        bo_qua(&d, chu, a.id());
        bo_qua(&d, chu, b.id());
        let (sa, sb, fa, fb) = (song(a.id()), song(b.id()), ta.exists(), tb.exists());
        for c in [&mut a, &mut b, &mut chu_khac_p] {
            let _ = c.kill();
            let _ = c.wait();
        }
        assert!(mc.is_empty(), "{mc:?}");
        assert_eq!((ka.cach, kb.cach), ("chu-con-song", "chu-con-song"));
        assert!(sa && sb && fa && fb, "sống {sa} {sb} · file {fa} {fb}");
        let _ = fs::remove_dir_all(&d);
    }

    /// Sổ hỏng không chặn khởi động: rác bị bỏ, file lạ để nguyên, mảnh tmp của chủ đã chết bị dọn,
    /// mảnh tmp của chủ còn sống giữ lại.
    #[test]
    fn so_hong_bo_qua_khong_chan() {
        let d = san("hong");
        fs::write(d.join("123.json"), b"{rac").unwrap();
        fs::write(d.join("124.json"), br#"{"v":9,"pid":124}"#).unwrap();
        let mut c = sleep_nhom();
        let t = ghi_vao(&d, chu_da_chet(), c.id(), "tai-model", "").unwrap();
        fs::rename(&t, d.join("99999.json")).unwrap(); // tên không khớp pid bên trong
        fs::write(d.join("7.json.tmp-99998"), b"{").unwrap();
        let tmp_song = d.join(format!("8.json.tmp-{}", std::process::id()));
        fs::write(&tmp_song, b"{").unwrap();
        fs::write(d.join("ghi-chu.txt"), b"x").unwrap();
        let mc = quet(&d, chu_cua_toi().unwrap());
        let _ = c.kill();
        let _ = c.wait();
        let con: Vec<String> = fs::read_dir(&d).unwrap().flatten().map(|e| e.file_name().to_string_lossy().into_owned()).collect();
        assert!(mc.is_empty(), "{mc:?}");
        let mut con = con;
        con.sort();
        assert_eq!(con, vec!["8.json.tmp-".to_string() + &std::process::id().to_string(), "ghi-chu.txt".into()]);
        assert!(quet(&d.join("khong-co"), chu_cua_toi().unwrap()).is_empty());
        let _ = fs::remove_dir_all(&d);
    }

    /// Con đã đi ⇒ bản ghi bị dọn im lặng; con là XÁC chưa gặt (zombie) cũng coi là đã đi.
    #[test]
    fn con_da_di_hay_la_xac_thi_xoa_ban_ghi() {
        let d = san("dadi");
        let mut c = sleep_nhom();
        let t1 = ghi_vao(&d, chu_da_chet(), c.id(), "tai-model", "").unwrap();
        let _ = c.kill();
        let _ = c.wait();
        let mut x = sleep_nhom();
        let t2 = ghi_vao(&d, chu_da_chet(), x.id(), "tai-model", "").unwrap();
        // SAFETY: con của phép thử; KHÔNG `wait` ⇒ nó thành xác.
        unsafe { libc::kill(x.id() as libc::pid_t, libc::SIGKILL) };
        std::thread::sleep(Duration::from_millis(50));
        let mc = quet(&d, chu_cua_toi().unwrap());
        let _ = x.wait();
        assert!(mc.is_empty() && !t1.exists() && !t2.exists(), "{mc:?}");
        let _ = fs::remove_dir_all(&d);
    }

    /// Mồ côi là con của CHÍNH tiến trình thử (chủ giả đã chết): dừng xong nó thành xác chưa gặt —
    /// `dung` phải nhận ra «không còn chạy» chứ không chờ hết hạn rồi báo bẩn.
    #[test]
    fn dung_mo_coi_la_con_cua_minh_thanh_xac_van_sach() {
        let d = san("xac");
        let mut c = sleep_nhom();
        ghi_vao(&d, chu_da_chet(), c.id(), "tai-model", "").unwrap();
        let chu = chu_cua_toi().unwrap();
        assert_eq!(quet(&d, chu).len(), 1);
        let k = dung(&d, chu, c.id());
        let _ = c.wait();
        assert!(k.sach && k.cach == "term" && k.ms < 100.0, "{k:?}");
        assert_eq!(so_ban_ghi(&d), 0);
        let _ = fs::remove_dir_all(&d);
    }

    #[test]
    fn ve_roi_la_xoa_ban_ghi() {
        let d = san("ve");
        let mut c = sleep_nhom();
        let ve = Ve { tep: ghi_vao(&d, chu_cua_toi().unwrap(), c.id(), "tai-model", "") };
        let co = so_ban_ghi(&d);
        drop(ve);
        let sau = so_ban_ghi(&d);
        let _ = c.kill();
        let _ = c.wait();
        assert_eq!((co, sau), (1, 0));
        let _ = fs::remove_dir_all(&d);
    }

    /// Nền của cả sổ: ngay khi `spawn()` trả về, kernel đã báo file thực thi SAU `exec` (không phải
    /// file của app cha) và giờ bắt đầu đứng yên giữa hai lần hỏi.
    #[test]
    fn danh_tinh_sau_spawn_da_la_file_that() {
        let mut c = lenh("sleep").arg("30").stdin(Stdio::null()).spawn().unwrap();
        let a = danh_tinh(c.id());
        std::thread::sleep(Duration::from_millis(20));
        let b = danh_tinh(c.id());
        let _ = c.kill();
        let _ = c.wait();
        let a = a.expect("danh tính con vừa đẻ");
        assert!(a.duong.ends_with("/sleep"), "{a:?}");
        assert_eq!(Some(a), b);
        assert!(danh_tinh(0).is_none() && danh_tinh(u32::MAX).is_none());
    }

    #[test]
    fn han_term_theo_hop_dong_huy_cu() {
        for l in ["xuat-video", "do-am-luong", "quet-chuyen-dong", "chuyen-ma"] {
            assert_eq!(han_term(l), Duration::ZERO, "{l}: ffmpeg là HUỶ = GIẾT");
        }
        assert_eq!(han_term("tai-model"), HAN_TERM_MAC_DINH);
    }

    /// «APP GIẢ» XUẤT CLIP THẬT — ffmpeg đi qua ĐÚNG `cut::spawn_and_track` (vé sổ ở trong đó).
    #[test]
    #[ignore = "vai diễn cho máy đo do_mo_coi_ffmpeg_that — tự chạy khi có biến SKY_SO_NHOM_VAI"]
    fn vai_app_gia_ffmpeg() {
        let Ok(d) = std::env::var(BIEN_VAI) else { return };
        let d = PathBuf::from(d);
        assert!(mo(d.clone()));
        let ra = d.join("clip-03.mp4").to_string_lossy().into_owned();
        let args: Vec<String> = [
            "-hide_banner", "-y", "-f", "lavfi", "-i", "testsrc2=size=1280x720:rate=30", "-t", "600",
            "-c:v", "libx264", "-preset", "veryfast", "-stats",
        ]
        .iter()
        .map(|x| x.to_string())
        .chain(std::iter::once(ra))
        .collect();
        std::thread::spawn(move || {
            let giu: std::sync::Arc<std::sync::Mutex<Option<Child>>> = Default::default();
            let g2 = giu.clone();
            let _ = crate::cut::spawn_and_track(&args, |_, _| {}, move |c| {
                *g2.lock().unwrap() = Some(c);
                Ok(())
            }, move || giu.lock().unwrap().take().ok_or_else(|| "mat".to_string()));
        });
        std::thread::sleep(Duration::from_secs(40));
    }

    /// MÁY ĐO (không phải gate): app xuất clip thật bị `kill -9` giữa chừng ⇒ ffmpeg có xuất tiếp
    /// không, và dừng qua sổ mất bao lâu. `cargo test --lib so_nhom::tests::do_mo_coi_ffmpeg_that
    /// -- --ignored --nocapture` (cần ffmpeg trên máy; tự dọn).
    #[test]
    #[ignore = "máy đo"]
    fn do_mo_coi_ffmpeg_that() {
        let d = san("ffmpeg");
        let mut cha = std::process::Command::new(std::env::current_exe().unwrap())
            .args(["--exact", "so_nhom::tests::vai_app_gia_ffmpeg", "--ignored", "--test-threads=1"])
            .env(BIEN_VAI, &d)
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
            .unwrap();
        let ra = d.join("clip-03.mp4");
        let het = Instant::now() + Duration::from_secs(20);
        while fs::metadata(&ra).map(|m| m.len()).unwrap_or(0) < 200_000 && Instant::now() < het {
            std::thread::sleep(Duration::from_millis(50));
        }
        // SAFETY: con của máy đo.
        unsafe { libc::kill(cha.id() as libc::pid_t, libc::SIGKILL) };
        let _ = cha.wait();
        let co = |p: &Path| fs::metadata(p).map(|m| m.len()).unwrap_or(0);
        let c0 = co(&ra);
        std::thread::sleep(Duration::from_secs(3));
        let c1 = co(&ra);
        let chu = chu_cua_toi().unwrap();
        let t = Instant::now();
        let mc = quet(&d, chu);
        let quet_ms = t.elapsed().as_secs_f64() * 1e3;
        let kq: Vec<KetQuaDung> = mc.iter().map(|m| dung(&d, chu, m.pid)).collect();
        let c2 = co(&ra);
        std::thread::sleep(Duration::from_secs(1));
        let c3 = co(&ra);
        let pids: Vec<u32> = mc.iter().map(|m| m.pid).collect();
        for p in &pids {
            giet(*p);
        }
        eprintln!(
            "[đo ffmpeg] sau kill -9 app: file {c0} → {c1} byte trong 3 s (ffmpeg xuất tiếp = {}) · quet {quet_ms:.2} ms ra {} mồ côi {:?} · \
             dung {:?} · file sau dừng {c2} → {c3} byte trong 1 s",
            c1 > c0,
            mc.len(),
            mc.iter().map(|m| (&m.loai, &m.ten, ten_file(&m.chi_tiet))).collect::<Vec<_>>(),
            kq,
        );
        let _ = fs::remove_dir_all(&d);
        assert!(c1 > c0 && mc.len() == 1 && kq.iter().all(|k| k.sach) && c3 == c2);
    }

    fn ten_file(p: &str) -> String {
        Path::new(p).file_name().map(|s| s.to_string_lossy().into_owned()).unwrap_or_default()
    }

    /// MÁY ĐO (không phải gate): giá của `ghi_vao` trên đường spawn, và của một lượt `quet`.
    /// `cargo test --lib so_nhom::tests::do_chi_phi -- --ignored --nocapture`
    #[test]
    #[ignore = "máy đo"]
    fn do_chi_phi() {
        let d = san("do");
        let chu = chu_cua_toi().unwrap();
        let c = sleep_nhom();
        let pid = c.id();
        let trung_vi = |v: &mut Vec<f64>| {
            v.sort_by(|a, b| a.total_cmp(b));
            (v[v.len() / 2], v[v.len() * 9 / 10])
        };
        let mut ghi_ms = Vec::new();
        for _ in 0..300 {
            let t = Instant::now();
            let ve = Ve { tep: ghi_vao(&d, chu, pid, "xuat-video", "/a/b.mp4") };
            ghi_ms.push(t.elapsed().as_secs_f64() * 1e3);
            drop(ve);
        }
        let mut spawn_ms = Vec::new();
        for _ in 0..300 {
            let t = Instant::now();
            let mut k = lenh("/usr/bin/true").spawn().unwrap();
            spawn_ms.push(t.elapsed().as_secs_f64() * 1e3);
            let _ = k.wait();
        }
        let mut doi_chung = Vec::new();
        for _ in 0..300 {
            let t = Instant::now();
            std::thread::sleep(Duration::from_millis(1));
            doi_chung.push(t.elapsed().as_secs_f64() * 1e3);
        }
        let mut ds = Vec::new();
        for _ in 0..10 {
            ds.push(sleep_nhom());
        }
        for x in &ds {
            ghi_vao(&d, chu, x.id(), "tai-model", "").unwrap();
        }
        let mut quet_ms = Vec::new();
        for _ in 0..100 {
            let t = Instant::now();
            let _ = quet(&d, chu);
            quet_ms.push(t.elapsed().as_secs_f64() * 1e3);
        }
        let mut rong_ms = Vec::new();
        let rong = san("do-rong");
        for _ in 0..100 {
            let t = Instant::now();
            let _ = quet(&rong, chu);
            rong_ms.push(t.elapsed().as_secs_f64() * 1e3);
        }
        for mut x in ds.into_iter().chain(std::iter::once(c)) {
            let _ = x.kill();
            let _ = x.wait();
        }
        eprintln!(
            "[đo] ghi_vao+Ve (300) trung vị/p90 {:?} ms · spawn /usr/bin/true (300) {:?} ms · đối chứng sleep(1 ms) {:?} ms · \
             quet 10 bản ghi của chủ sống (100) {:?} ms · quet sổ rỗng (100) {:?} ms",
            trung_vi(&mut ghi_ms), trung_vi(&mut spawn_ms), trung_vi(&mut doi_chung), trung_vi(&mut quet_ms), trung_vi(&mut rong_ms),
        );
        let _ = fs::remove_dir_all(&d);
        let _ = fs::remove_dir_all(&rong);
    }
}
