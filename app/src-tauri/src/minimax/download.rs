//! Downloader model MiniMax: curl từng file, resume bằng HTTP Range, verify size, rename atomic.
//!
//! VÌ SAO CURL CHỨ KHÔNG THƯ VIỆN HTTP RUST: /usr/bin/curl có mặt trên MỌI máy macOS, đã ngàn
//! giờ bay với `--continue-at -` (resume), `--retry` (mạng chớp), và không kéo thêm một crate
//! TLS nào vào binary. Rust ở đây làm phần curl KHÔNG làm được: sổ sách trạng thái, verify size
//! theo manifest pin, rename atomic, và không bao giờ để file dở mang tên final.
//!
//! WHY PROGRESS IS MEASURED FROM `.part` METADATA, NOT BY PARSING CURL: curl's progress bar is text
//! for humans whose format changes between versions — parsing it is a contract with something that
//! promises nothing. The `.part` size is the kernel's truth; asking 4 times a second is smooth
//! enough for the UI.
//!
//! SỔ MỘ (khuôn `cut.rs`): mọi child curl nằm trong `SoTai.child` sau khoá; pause/cancel/thoát
//! app giết nó qua đúng một chỗ. App thoát thì tải DỪNG TỬ TẾ — `.part` ở lại, lần sau resume.

use std::path::{Path, PathBuf};
use std::process::{Child, Stdio};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use serde::Serialize;

use super::model_manifest::ManifestPackage;
use super::models::{self, ProbeKq};
use super::paths;
use super::types::{DownloadProgress, LoiModel, ModelPackageId, ModelPackageState};
use crate::lenh::lenh;

/// Poll rate for `.part` metadata — 4 Hz: smooth for the UI, negligible for the SSD.
const NHIP_POLL: Duration = Duration::from_millis(250);
/// Số lượt thử lại MỖI FILE ở tầng ngoài (curl bên trong đã tự `--retry 3` cho lỗi thoáng qua).
const SO_LAN_THU: u32 = 3;

/// Yêu cầu từ UI xuống worker — worker đọc mỗi nhịp poll.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum YeuCau {
    TiepTuc,
    TamDung,
    Huy,
}

/// Phase of ONE download job (exactly one pack at a time — several multi-GB shards in parallel
/// would only choke both the SSD and the network).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Pha {
    Idle,
    Downloading(ModelPackageId),
    Paused(ModelPackageId),
    Verifying(ModelPackageId),
    Failed(ModelPackageId),
    Done(ModelPackageId),
}

/// Sổ trạng thái tải — managed state của Tauri, MỘT khoá cho mọi biến (khuôn «sổ mộ một khoá»
/// của audit 17/08: register/cancel mỗi bên một critical section trọn vẹn).
pub struct SoTai {
    pub pha: Pha,
    pub yeu_cau: YeuCau,
    /// curl đang chạy — pause/cancel/kill_all giết qua đây.
    pub child: Option<Child>,
    /// KHO mà lượt tải hiện thời ĐÃ BẮT ĐẦU — nơi `.part` của nó thật sự nằm.
    ///
    /// VÌ SAO KHÔNG HỎI LẠI CÀI ĐẶT LÚC HUỶ (bug săn được 28/08, mũi BUG-A): kho hiện hành là
    /// một hàm của THẾ GIỚI BÊN NGOÀI, không phải của lượt tải này — người dùng đổi chỗ chứa
    /// trong Control Center giữa lúc gói đang Paused, hoặc chỉ cần `/Users/Shared/AI_LIBRARY/
    /// SKY_Engine` xuất hiện (ổ ngoài gắn vào) là `kho_mac_dinh` trả một đường KHÁC ngay lần
    /// gọi sau. Huỷ theo đường mới là xoá một thư mục rỗng rồi báo «đã dọn», trong khi hàng
    /// chục GB `.part` của kho cũ mồ côi vĩnh viễn: không sổ nào nhớ chúng nữa, không nút nào
    /// với tới. Sổ nhớ kho của CHÍNH lượt tải là cách duy nhất để lời hứa của Cancel còn đúng.
    /// Luật: `docs/BAY-NATIVE.md` §N2.
    pub root: Option<PathBuf>,
    pub tien_do: DownloadProgress,
    pub loi: Option<LoiModel>,
}

impl Default for SoTai {
    fn default() -> Self {
        SoTai {
            pha: Pha::Idle,
            yeu_cau: YeuCau::TiepTuc,
            child: None,
            root: None,
            tien_do: DownloadProgress::default(),
            loi: None,
        }
    }
}

/// Managed state — `Default` để lib.rs `.manage(TaiModel::default())`.
#[derive(Default, Clone)]
pub struct TaiModel(pub Arc<Mutex<SoTai>>);

/// Sự kiện phát về UI qua `minimax://model-download` — payload CÓ KIỂU, không phải dòng log.
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(tag = "state", rename_all = "camelCase")]
pub enum SuKien {
    Downloading { progress: DownloadProgress },
    Paused { progress: DownloadProgress },
    Verifying { package: ModelPackageId },
    Installed { package: ModelPackageId },
    Failed { package: ModelPackageId, error: LoiModel },
    Cancelled { package: ModelPackageId },
}

impl TaiModel {
    fn khoa(&self) -> std::sync::MutexGuard<'_, SoTai> {
        self.0.lock().expect("sổ tải model poisoned")
    }

    /// Có curl SỐNG không (đang tải/verify). Hẹp hơn `dang_do` đúng hai pha, và ranh giới ấy
    /// là chỗ một bug đã sập (xem `dang_do`) — nên hàm này CHỈ để nói về tiến trình đang chạy,
    /// không bao giờ là câu trả lời cho «đổi chỗ chứa được chưa».
    #[cfg(test)]
    pub fn is_busy(&self) -> bool {
        matches!(self.khoa().pha, Pha::Downloading(_) | Pha::Verifying(_))
    }

    /// Còn một gói DỞ DANG không — đang tải, đang verify, HOẶC đang dừng/hỏng với `.part` nằm
    /// lại trong kho. Khác `is_busy` ở đúng hai pha cuối, và đó là khác biệt đắt tiền: guard đổi
    /// chỗ chứa hỏi câu NÀY, vì một gói Paused vẫn đang giữ hàng chục GB `.part` trong kho cũ.
    pub fn dang_do(&self) -> bool {
        !matches!(self.khoa().pha, Pha::Idle | Pha::Done(_))
    }

    /// App thoát: giết curl, giữ `.part` — «dừng tử tế, lần sau resume». Gọi từ RunEvent::Exit.
    pub fn kill_all(&self) {
        let mut so = self.khoa();
        so.yeu_cau = YeuCau::TamDung;
        if let Some(mut c) = so.child.take() {
            let _ = c.kill();
            let _ = c.wait();
        }
    }

    /// Tạm dừng: giết curl NGAY (curl bị SIGKILL để lại `.part` nguyên vẹn — chính là điều ta
    /// muốn), worker thấy yêu cầu ở nhịp poll kế và ghi pha Paused.
    pub fn tam_dung(&self) -> Result<(), LoiModel> {
        let mut so = self.khoa();
        match so.pha {
            Pha::Downloading(_) => {
                so.yeu_cau = YeuCau::TamDung;
                if let Some(mut c) = so.child.take() {
                    let _ = c.kill();
                    let _ = c.wait();
                }
                Ok(())
            }
            _ => Err(LoiModel::moi("NO_ACTIVE_DOWNLOAD", "không có lượt tải đang chạy để tạm dừng")),
        }
    }

    /// Cancel: while running, the worker cleans up; when Paused/Failed (worker gone), clean up here.
    /// Deletes only `.downloads/<pack>` — a VERIFIED final file is never touched.
    pub fn huy(&self, root: &Path) -> Result<ModelPackageId, LoiModel> {
        let mut so = self.khoa();
        match so.pha {
            Pha::Downloading(id) | Pha::Verifying(id) => {
                so.yeu_cau = YeuCau::Huy;
                if let Some(mut c) = so.child.take() {
                    let _ = c.kill();
                    let _ = c.wait();
                }
                Ok(id)
            }
            Pha::Paused(id) | Pha::Failed(id) => {
                // Dọn theo kho ĐÃ BẮT ĐẦU (xem `SoTai::root`); `root` của caller chỉ là lưới
                // cho một sổ đời cũ chưa kịp ghi kho nào.
                let that = so.root.clone();
                don_dep_goi(that.as_deref().unwrap_or(root), id);
                so.root = None;
                so.pha = Pha::Idle;
                so.loi = None;
                so.tien_do = DownloadProgress::default();
                Ok(id)
            }
            _ => Err(LoiModel::moi("NO_ACTIVE_DOWNLOAD", "không có lượt tải nào để huỷ")),
        }
    }

    /// Bắt đầu (hoặc resume) tải MỘT gói. Từ chối khi đang có job khác — V1 đúng một gói một
    /// lúc. `probe` tiêm được để test; bản thật truyền `models::probe_h3`.
    pub fn bat_dau(
        &self,
        root: PathBuf,
        goi: ManifestPackage,
        id: ModelPackageId,
        probe: impl FnOnce() -> ProbeKq + Send + 'static,
        mut bao: impl FnMut(&SuKien) + Send + 'static,
    ) -> Result<(), LoiModel> {
        {
            let mut so = self.khoa();
            match so.pha {
                Pha::Idle | Pha::Done(_) => {}
                // Resume đúng gói đang dừng/hỏng thì hợp lệ; gói KHÁC thì phải Cancel trước —
                // hai kho `.part` nửa vời cùng lúc là gấp đôi chỗ đĩa treo lơ lửng.
                Pha::Paused(cu) | Pha::Failed(cu) if cu == id => {}
                Pha::Paused(cu) | Pha::Failed(cu) => {
                    return Err(LoiModel::moi("BUSY", format!("gói {:?} đang dở — Cancel hoặc tải xong nó trước", cu)));
                }
                Pha::Downloading(cu) | Pha::Verifying(cu) => {
                    return Err(LoiModel::moi("BUSY", format!("đang tải gói {:?}", cu)));
                }
            }
            so.pha = Pha::Downloading(id);
            so.yeu_cau = YeuCau::TiepTuc;
            so.loi = None;
            // Ghi kho của lượt này NGAY ở đây — mọi đường dọn về sau đọc nó, không đọc cài đặt.
            so.root = Some(root.clone());
        }

        let so_tai = self.clone();
        std::thread::Builder::new()
            .name("minimax-model-download".into())
            .spawn(move || chay_goi(&so_tai, &root, &goi, id, probe, &mut bao))
            .map_err(|e| LoiModel::moi("IO_ERROR", format!("không mở được luồng tải: {e}")))?;
        Ok(())
    }
}

/// Xoá sân `.downloads/<gói>` — final files KHÔNG nằm trong đó nên an toàn theo cấu trúc.
pub fn don_dep_goi(root: &Path, id: ModelPackageId) {
    let prefix = match id {
        ModelPackageId::Fl2va => "FL2VA",
        ModelPackageId::Ref2va => "Ref2VA",
    };
    let _ = std::fs::remove_dir_all(root.join(".downloads").join(prefix));
}

/// Thân worker: tuần tự từng file của gói. Chạy trên luồng riêng, mọi lần đụng sổ đều qua khoá.
fn chay_goi(
    so_tai: &TaiModel,
    root: &Path,
    goi: &ManifestPackage,
    id: ModelPackageId,
    probe: impl FnOnce() -> ProbeKq,
    bao: &mut impl FnMut(&SuKien),
) {
    let files_total = goi.files.len();
    let mut done_bytes: u64 = 0;
    let mut files_done: usize = 0;

    for f in &goi.files {
        // File final đã đúng size từ trước (lượt tải trước, hoặc gói kia đặt model_index.json)
        // thì KHÔNG tải lại — «resume» ở mức gói.
        let final_path = match paths::ghep_an_toan(root, &f.path) {
            Ok(p) => p,
            Err(e) => return that_bai(so_tai, id, e, bao),
        };
        if let Ok(m) = std::fs::metadata(&final_path) {
            if m.is_file() && m.len() == f.size {
                done_bytes += f.size;
                files_done += 1;
                continue;
            }
        }

        let part = match paths::duong_part(root, &goi.prefix, &f.path) {
            Ok(p) => p,
            Err(e) => return that_bai(so_tai, id, e, bao),
        };
        match tai_mot_file(so_tai, id, &f.url, &part, &final_path, f.size, goi.total_bytes, done_bytes, files_done, files_total, bao) {
            KetCuc::Xong => {
                done_bytes += f.size;
                files_done += 1;
            }
            KetCuc::DungLai => return, // pha đã được ghi (Paused/Idle sau Huy) bên trong
            KetCuc::Hong(e) => return that_bai(so_tai, id, e, bao),
        }
    }

    // ── Final verify: size once more + h3 probe, only then Installed ──
    so_tai.khoa().pha = Pha::Verifying(id);
    bao(&SuKien::Verifying { package: id });
    let chot = models::kham_goi_chot(root, goi, probe);
    if chot.state == ModelPackageState::Installed {
        models::ghi_dau_xac_minh(root, &[id.khoa()]);
        {
            let mut so = so_tai.khoa();
            so.pha = Pha::Done(id);
            // Cài xong thì không còn `.part` nào để dọn — nhả kho khỏi sổ để lần tải sau ghi mới.
            so.root = None;
        }
        bao(&SuKien::Installed { package: id });
    } else {
        that_bai(so_tai, id, LoiModel::moi("INTEGRITY_ERROR", format!("gói tải xong nhưng verify chung cuộc ra {:?}", chot.state)), bao);
    }
}

fn that_bai(so_tai: &TaiModel, id: ModelPackageId, e: LoiModel, bao: &mut impl FnMut(&SuKien)) {
    let mut so = so_tai.khoa();
    so.pha = Pha::Failed(id);
    so.loi = Some(e.clone());
    drop(so);
    bao(&SuKien::Failed { package: id, error: e });
}

enum KetCuc {
    Xong,
    /// Bị TamDung/Huy — worker thoát, pha đã ghi xong.
    DungLai,
    Hong(LoiModel),
}

/// Tải MỘT file tới xong: spawn curl (resume `--continue-at -`), poll `.part` 4 Hz, verify size
/// CHÍNH XÁC rồi rename atomic. `.part` và final cùng filesystem (cùng nằm dưới root) nên
/// rename là nguyên tử — không tồn tại nửa file mang tên final.
#[allow(clippy::too_many_arguments)]
fn tai_mot_file(
    so_tai: &TaiModel,
    id: ModelPackageId,
    url: &str,
    part: &Path,
    final_path: &Path,
    expected: u64,
    package_total: u64,
    done_bytes: u64,
    files_done: usize,
    files_total: usize,
    bao: &mut impl FnMut(&SuKien),
) -> KetCuc {
    if let Some(cha) = part.parent() {
        if let Err(e) = std::fs::create_dir_all(cha) {
            return KetCuc::Hong(LoiModel::moi("IO_ERROR", format!("không tạo được {}: {e}", cha.display())));
        }
    }

    for _lan in 0..SO_LAN_THU {
        // Fixed arg vector — separate args, no shell, no added quoting.
        // Gate check:minimax:model-download đối chiếu nguyên văn khối này, sửa là phải sửa cả gate.
        let mut cmd = lenh("/usr/bin/curl");
        cmd.args(["-L", "--fail", "--retry", "3", "--retry-delay", "2", "--continue-at", "-", "--output"])
            .arg(part)
            .arg(url)
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null());

        let child = match cmd.spawn() {
            Ok(c) => c,
            Err(e) => return KetCuc::Hong(LoiModel::moi("IO_ERROR", format!("không chạy được curl: {e}"))),
        };
        // SỔ TIẾN TRÌNH TRÊN ĐĨA (HM-KT-25): stdout/stderr null ⇒ app chết thì curl tải tiếp gói
        // hàng chục GB. Vé giữ tới hết vòng thử này (curl đã thoát). Xem đầu `so_nhom.rs`.
        let _ve = crate::so_nhom::ghi(&child, "tai-model", &part.to_string_lossy());
        so_tai.khoa().child = Some(child);

        // ── Poll: tiến độ + yêu cầu dừng, tới khi curl thoát ─────────────────────────────
        let trang_thai = loop {
            let mut so = so_tai.khoa();
            match so.yeu_cau {
                YeuCau::TamDung => {
                    // child đã bị tam_dung()/kill_all() giết và take(); nếu chưa thì giết nốt.
                    if let Some(mut c) = so.child.take() {
                        let _ = c.kill();
                        let _ = c.wait();
                    }
                    so.pha = Pha::Paused(id);
                    let td = so.tien_do.clone();
                    drop(so);
                    bao(&SuKien::Paused { progress: td });
                    return KetCuc::DungLai;
                }
                YeuCau::Huy => {
                    if let Some(mut c) = so.child.take() {
                        let _ = c.kill();
                        let _ = c.wait();
                    }
                    so.pha = Pha::Idle;
                    so.tien_do = DownloadProgress::default();
                    drop(so);
                    // Dọn sân gói — final đã verify không nằm trong sân, không bị đụng.
                    if let Some(kho) = part.ancestors().find(|p| p.parent().map(|c2| c2.ends_with(".downloads")).unwrap_or(false)) {
                        let _ = std::fs::remove_dir_all(kho);
                    }
                    bao(&SuKien::Cancelled { package: id });
                    return KetCuc::DungLai;
                }
                YeuCau::TiepTuc => {}
            }
            let da_thoat = match so.child.as_mut() {
                Some(c) => match c.try_wait() {
                    Ok(Some(st)) => Some(Ok(st)),
                    Ok(None) => None,
                    Err(e) => Some(Err(e)),
                },
                // child biến mất khỏi sổ mà yêu cầu vẫn TiepTuc — coi như thoát, vòng ngoài xử.
                None => Some(Err(std::io::Error::other("child rời sổ"))),
            };
            if let Some(kq) = da_thoat {
                if kq.is_ok() {
                    so.child = None;
                }
                break kq;
            }
            // Tiến độ từ metadata .part — KHÔNG parse chữ curl.
            let file_downloaded = std::fs::metadata(part).map(|m| m.len()).unwrap_or(0);
            let td = DownloadProgress {
                package: Some(id),
                current_file: final_path.file_name().map(|s| s.to_string_lossy().into_owned()).unwrap_or_default(),
                file_downloaded,
                file_total: expected,
                package_downloaded: done_bytes + file_downloaded,
                package_total,
                files_done,
                files_total,
            };
            let doi_moi = td != so.tien_do;
            so.tien_do = td.clone();
            drop(so);
            if doi_moi {
                bao(&SuKien::Downloading { progress: td });
            }
            std::thread::sleep(NHIP_POLL);
        };

        // ── curl đã thoát: phân xử theo size THẬT trên đĩa, không theo lời curl ──────────
        let co_size = std::fs::metadata(part).map(|m| m.len()).unwrap_or(0);
        if co_size == expected {
            if let Some(cha) = final_path.parent() {
                if let Err(e) = std::fs::create_dir_all(cha) {
                    return KetCuc::Hong(LoiModel::moi("IO_ERROR", format!("không tạo được {}: {e}", cha.display())));
                }
            }
            return match std::fs::rename(part, final_path) {
                Ok(()) => KetCuc::Xong,
                Err(e) => KetCuc::Hong(LoiModel::moi("IO_ERROR", format!("không rename được về final: {e}"))),
            };
        }
        if co_size > expected {
            // Server trả NHIỀU hơn manifest — đây không phải file của revision pin. `.part`
            // là rác chắc chắn: xoá để lần sau tải sạch; final cũ (nếu có) không bị đụng.
            let _ = std::fs::remove_file(part);
            return KetCuc::Hong(LoiModel::moi(
                "INTEGRITY_ERROR",
                format!("{} nhận {co_size} byte > manifest {expected} — nguồn lệch revision?", final_path.display()),
            ));
        }
        // Thiếu byte: giữ `.part` và thử lại — lượt sau `--continue-at -` nối đúng offset.
        let _ = trang_thai;
    }

    KetCuc::Hong(LoiModel::moi(
        "DOWNLOAD_FAILED",
        format!("{} vẫn thiếu byte sau {SO_LAN_THU} lượt — giữ .part để Resume tay", final_path.display()),
    ))
}

// ═════════════════════════════════════════════════════════════════════════════════════════════
#[cfg(test)]
mod tests {
    use super::*;
    use crate::minimax::models::tests::{goi_gia, san_tam};
    use std::io::{Read, Write};
    use std::net::TcpListener;

    /// Server HTTP Range tí hon cho test — đủ cho curl: GET, `Range: bytes=N-`, 200/206,
    /// Content-Length/Content-Range, đóng kết nối sau mỗi response. Ghi lại header Range
    /// cuối cùng để test soi «resume đúng offset».
    fn mo_server(noi_dung: Vec<u8>) -> (String, Arc<Mutex<Vec<Option<u64>>>>) {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let dia_chi = format!("http://{}/f.bin", listener.local_addr().unwrap());
        let cac_range: Arc<Mutex<Vec<Option<u64>>>> = Arc::default();
        let ghi = Arc::clone(&cac_range);
        std::thread::spawn(move || {
            for stream in listener.incoming() {
                let Ok(mut s) = stream else { break };
                let mut buf = [0u8; 4096];
                let mut dau = Vec::new();
                // Đọc tới hết header (curl gửi request nhỏ, một read thường đủ — lặp cho chắc).
                // `while let` per clippy::while_let_loop.
                while let Ok(n) = s.read(&mut buf) {
                    if n == 0 {
                        break;
                    }
                    dau.extend_from_slice(&buf[..n]);
                    if dau.windows(4).any(|w| w == b"\r\n\r\n") {
                        break;
                    }
                }
                let header = String::from_utf8_lossy(&dau);
                let offset = header.lines().find_map(|l| {
                    l.to_ascii_lowercase()
                        .strip_prefix("range: bytes=")
                        .and_then(|r| r.split('-').next().map(str::to_string))
                        .and_then(|n| n.parse::<u64>().ok())
                });
                ghi.lock().unwrap().push(offset);
                let tong = noi_dung.len() as u64;
                let tu = offset.unwrap_or(0).min(tong);
                let phan = &noi_dung[tu as usize..];
                let dau_tra = if offset.is_some() {
                    format!(
                        "HTTP/1.1 206 Partial Content\r\nContent-Range: bytes {tu}-{}/{tong}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
                        tong - 1,
                        phan.len()
                    )
                } else {
                    format!("HTTP/1.1 200 OK\r\nContent-Length: {}\r\nConnection: close\r\n\r\n", phan.len())
                };
                let _ = s.write_all(dau_tra.as_bytes());
                let _ = s.write_all(phan);
            }
        });
        (dia_chi, cac_range)
    }

    /// Mẫu byte tất định — cùng công thức bên fixture Node (range-server.mjs) để hai tầng test
    /// nói về cùng một dữ liệu.
    fn mau(n: usize) -> Vec<u8> {
        (0..n).map(|i| ((i * 7 + i / 251) % 256) as u8).collect()
    }

    fn so_moi() -> TaiModel {
        TaiModel::default()
    }

    /// Resume nối ĐÚNG OFFSET: có sẵn `.part` 120 000 byte thì request kế phải mang
    /// `Range: bytes=120000-`, file final đủ byte, `.part` biến mất.
    #[test]
    fn resume_dung_offset() {
        let root = san_tam("resume");
        let du_lieu = mau(300_000);
        let (url, ranges) = mo_server(du_lieu.clone());
        let part = root.join(".downloads/FL2VA/f.bin.part");
        std::fs::create_dir_all(part.parent().unwrap()).unwrap();
        std::fs::write(&part, &du_lieu[..120_000]).unwrap();
        let final_path = root.join("FL2VA/f.bin");
        let so = so_moi();
        so.khoa().pha = Pha::Downloading(ModelPackageId::Fl2va);
        let kq = tai_mot_file(&so, ModelPackageId::Fl2va, &url, &part, &final_path, 300_000, 300_000, 0, 0, 1, &mut |_| {});
        assert!(matches!(kq, KetCuc::Xong));
        assert_eq!(std::fs::read(&final_path).unwrap(), du_lieu);
        assert!(!part.exists(), ".part phải biến mất sau rename atomic");
        assert_eq!(ranges.lock().unwrap().as_slice(), &[Some(120_000)], "curl phải resume đúng offset 120000");
        let _ = std::fs::remove_dir_all(&root);
    }

    /// Server trả NHIỀU byte hơn manifest → INTEGRITY_ERROR, `.part` rác bị xoá, final không sinh.
    #[test]
    fn verify_bat_size_thua() {
        let root = san_tam("thua");
        let (url, _) = mo_server(mau(3000));
        let part = root.join(".downloads/FL2VA/f.bin.part");
        let final_path = root.join("FL2VA/f.bin");
        let so = so_moi();
        so.khoa().pha = Pha::Downloading(ModelPackageId::Fl2va);
        let kq = tai_mot_file(&so, ModelPackageId::Fl2va, &url, &part, &final_path, 2000, 2000, 0, 0, 1, &mut |_| {});
        match kq {
            KetCuc::Hong(e) => assert_eq!(e.code, "INTEGRITY_ERROR"),
            _ => panic!("phải ra lỗi integrity"),
        }
        assert!(!part.exists(), ".part thừa byte là rác chắc chắn — phải xoá");
        assert!(!final_path.exists());
        let _ = std::fs::remove_dir_all(&root);
    }

    /// Server trả THIẾU byte → sau các lượt thử vẫn Hong nhưng `.part` được GIỮ cho Resume tay.
    #[test]
    fn thieu_byte_giu_part_cho_resume() {
        let root = san_tam("thieu");
        let (url, _) = mo_server(mau(1000));
        let part = root.join(".downloads/FL2VA/f.bin.part");
        let final_path = root.join("FL2VA/f.bin");
        let so = so_moi();
        so.khoa().pha = Pha::Downloading(ModelPackageId::Fl2va);
        let kq = tai_mot_file(&so, ModelPackageId::Fl2va, &url, &part, &final_path, 5000, 5000, 0, 0, 1, &mut |_| {});
        match kq {
            KetCuc::Hong(e) => assert_eq!(e.code, "DOWNLOAD_FAILED"),
            _ => panic!("phải báo DOWNLOAD_FAILED"),
        }
        assert!(part.exists(), ".part thiếu byte phải Ở LẠI để resume");
        assert!(!final_path.exists(), "file dở không bao giờ mang tên final");
        let _ = std::fs::remove_dir_all(&root);
    }

    /// State machine: while FL2VA downloads, Ref2VA is refused BUSY; a Paused other pack is refused
    /// too; cancel while Paused cleans the area and returns to Idle.
    #[test]
    fn may_trang_thai_mot_goi_mot_luc() {
        let root = san_tam("statemachine");
        let so = so_moi();
        so.khoa().pha = Pha::Downloading(ModelPackageId::Fl2va);
        let goi = goi_gia("Ref2VA");
        let kq = so.bat_dau(root.clone(), goi, ModelPackageId::Ref2va, || ProbeKq::KhongCo, |_| {});
        assert_eq!(kq.unwrap_err().code, "BUSY");
        assert!(so.is_busy());

        // Paused FL2VA + xin tải Ref2VA → vẫn BUSY (phải Cancel trước, một sân .part một lúc).
        so.khoa().pha = Pha::Paused(ModelPackageId::Fl2va);
        assert!(!so.is_busy(), "Paused không còn curl nào chạy");
        // …NHƯNG vẫn là «còn dở»: `.part` đang nằm trong kho, nên guard đổi chỗ chứa phải chặn
        // (bug 28/08 — xem `huy_don_dung_kho_da_bat_dau_chu_khong_kho_hien_hanh`).
        assert!(so.dang_do(), "Paused phải là 'còn dở' — đổi kho lúc này là bỏ rơi .part của kho cũ");
        let kq = so.bat_dau(root.clone(), goi_gia("Ref2VA"), ModelPackageId::Ref2va, || ProbeKq::KhongCo, |_| {});
        assert_eq!(kq.unwrap_err().code, "BUSY");

        // Huỷ khi Paused: dọn đúng sân FL2VA, giữ final, về Idle.
        let san = root.join(".downloads/FL2VA");
        std::fs::create_dir_all(&san).unwrap();
        std::fs::write(san.join("x.part"), b"do dang").unwrap();
        std::fs::create_dir_all(root.join("FL2VA")).unwrap();
        std::fs::write(root.join("FL2VA/da_xong.bin"), b"final").unwrap();
        so.huy(&root).unwrap();
        assert!(!san.exists(), "sân .downloads/FL2VA phải bị xoá sạch");
        assert!(root.join("FL2VA/da_xong.bin").exists(), "final đã verify không được đụng");
        assert!(matches!(so.khoa().pha, Pha::Idle));

        assert!(!so.dang_do(), "dọn xong về Idle thì không còn gì dở — đổi kho được");

        // Idle mà pause/cancel → lỗi có kiểu, không panic.
        assert_eq!(so.tam_dung().unwrap_err().code, "NO_ACTIVE_DOWNLOAD");
        assert_eq!(so.huy(&root).unwrap_err().code, "NO_ACTIVE_DOWNLOAD");
        let _ = std::fs::remove_dir_all(&root);
    }

    /// SĂN BUG 28/08 (mũi BUG-A, nghi phạm 1 «kho model vừa đổi chỗ»).
    ///
    /// CA THẬT: tải FL2VA vào kho A → Pause/Failed → người dùng đổi chỗ chứa sang kho B trong
    /// Control Center → bấm **Cancel**. `minimax_cancel_download` đọc kho HIỆN HÀNH (B) rồi đưa
    /// xuống `huy`, nên trước bản vá nó xoá `B/.downloads/FL2VA` (rỗng) và đặt pha về Idle —
    /// còn hàng chục GB `.part` trong kho A thì mồ côi vĩnh viễn: không sổ nào nhớ chúng, không
    /// nút nào dọn được, và người dùng vừa được app hứa là đã huỷ xong.
    ///
    /// Sổ phải nhớ kho mà lượt tải ĐÃ BẮT ĐẦU và dọn theo kho ĐÓ. Bẫy này còn sập cả khi không
    /// ai đụng cài đặt: `kho_mac_dinh` hỏi `KHO_CHUNG.is_dir()` MỖI LẦN GỌI, nên chỉ cần
    /// `/Users/Shared/AI_LIBRARY/SKY_Engine` xuất hiện (hoặc ổ ngoài gắn vào) giữa hai lời gọi
    /// là kho hiện hành đã khác kho lúc bắt đầu.
    #[test]
    fn huy_don_dung_kho_da_bat_dau_chu_khong_kho_hien_hanh() {
        let kho_cu = san_tam("kho-cu");
        let kho_moi = san_tam("kho-moi");
        let so = so_moi();
        // URL của `goi_gia` trỏ cổng 9 (không ai lắng nghe) → worker chốt Failed gần như tức thì.
        so.bat_dau(kho_cu.clone(), goi_gia("FL2VA"), ModelPackageId::Fl2va, || ProbeKq::KhongCo, |_| {})
            .unwrap();
        for _ in 0..200 {
            if matches!(so.khoa().pha, Pha::Failed(_)) {
                break;
            }
            std::thread::sleep(Duration::from_millis(20));
        }
        assert!(matches!(so.khoa().pha, Pha::Failed(ModelPackageId::Fl2va)), "worker phải chốt Failed");

        // Byte dở nằm trong kho CŨ — đây chính là thứ Cancel hứa dọn.
        let san_cu = kho_cu.join(".downloads/FL2VA");
        std::fs::create_dir_all(&san_cu).unwrap();
        std::fs::write(san_cu.join("shard.bin.part"), vec![7u8; 4096]).unwrap();

        // Người dùng đã đổi chỗ chứa: lệnh Cancel đưa xuống kho MỚI.
        so.huy(&kho_moi).unwrap();
        assert!(!san_cu.exists(), "sân .part của kho CŨ phải bị dọn, nếu không thì mọi byte trong đó mồ côi");
        assert!(so.khoa().root.is_none(), "dọn xong thì sổ không còn giữ kho nào");
        assert!(matches!(so.khoa().pha, Pha::Idle));

        let _ = std::fs::remove_dir_all(&kho_cu);
        let _ = std::fs::remove_dir_all(&kho_moi);
    }

    /// Đường CẤM không bao giờ chạy tới spawn curl: gói mang path `../` phải Failed ngay.
    #[test]
    fn duong_cam_khong_toi_curl() {
        let root = san_tam("path-cam");
        let mut goi = goi_gia("FL2VA");
        // Đặt path cấm ở FILE ĐẦU: worker duyệt tuần tự, phải chết vì BAD_PATH trước khi kịp
        // đụng tới bất kỳ URL nào (url của goi_gia trỏ cổng 9 — không có gì lắng nghe).
        goi.files[0].path = "FL2VA/../../escape.bin".into();
        let so = so_moi();
        let bao_ve: Arc<Mutex<Vec<SuKien>>> = Arc::default();
        let ghi = Arc::clone(&bao_ve);
        so.bat_dau(root.clone(), goi, ModelPackageId::Fl2va, || ProbeKq::KhongCo, move |sk| ghi.lock().unwrap().push(sk.clone()))
            .unwrap();
        // Worker chạy trên luồng riêng — chờ nó chốt pha (path hỏng chốt gần như tức thì).
        for _ in 0..100 {
            if matches!(so.khoa().pha, Pha::Failed(_)) {
                break;
            }
            std::thread::sleep(Duration::from_millis(20));
        }
        assert!(matches!(so.khoa().pha, Pha::Failed(ModelPackageId::Fl2va)));
        let sk = bao_ve.lock().unwrap();
        assert!(sk.iter().any(|s| matches!(s, SuKien::Failed { error, .. } if error.code == "BAD_PATH")));
        assert!(!Path::new("/escape.bin").exists());
        let _ = std::fs::remove_dir_all(&root);
    }

    /// Trọn gói nhỏ end-to-end qua server local: 3 file → Installed, sự kiện Verifying rồi
    /// Installed, mọi file final đúng nội dung, sân .downloads sạch part.
    #[test]
    fn tron_goi_end_to_end() {
        let root = san_tam("e2e");
        // Ba file cùng MỘT server: nội dung theo size — dùng ba server cho ba nội dung khác nhau.
        let n1 = mau(10);
        let n2 = mau(100);
        let n3 = mau(200);
        let (u1, _) = mo_server(n1.clone());
        let (u2, _) = mo_server(n2.clone());
        let (u3, _) = mo_server(n3.clone());
        let mut goi = goi_gia("FL2VA");
        goi.files[0].url = u1;
        goi.files[1].url = u2;
        goi.files[2].url = u3;
        let so = so_moi();
        let bao_ve: Arc<Mutex<Vec<SuKien>>> = Arc::default();
        let ghi = Arc::clone(&bao_ve);
        so.bat_dau(root.clone(), goi, ModelPackageId::Fl2va, || ProbeKq::KhongCo, move |sk| ghi.lock().unwrap().push(sk.clone()))
            .unwrap();
        for _ in 0..200 {
            if matches!(so.khoa().pha, Pha::Done(_) | Pha::Failed(_)) {
                break;
            }
            std::thread::sleep(Duration::from_millis(25));
        }
        assert!(matches!(so.khoa().pha, Pha::Done(ModelPackageId::Fl2va)), "loi: {:?}", so.khoa().loi);
        assert_eq!(std::fs::read(root.join("model_index.json")).unwrap(), n1);
        assert_eq!(std::fs::read(root.join("FL2VA/a.bin")).unwrap(), n2);
        assert_eq!(std::fs::read(root.join("FL2VA/vae/b.bin")).unwrap(), n3);
        let sk = bao_ve.lock().unwrap();
        assert!(sk.iter().any(|s| matches!(s, SuKien::Verifying { .. })));
        assert!(matches!(sk.last(), Some(SuKien::Installed { package: ModelPackageId::Fl2va })));
        let _ = std::fs::remove_dir_all(&root);
    }
}
