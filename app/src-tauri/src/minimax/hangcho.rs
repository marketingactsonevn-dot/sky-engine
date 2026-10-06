//! HÀNG CHỜ MINIMAX NHIỀU LƯỢT — chạy được qua đêm (HM-AI-16 — quyết định 32f).
//!
//! Tối xếp 5–10 cảnh, sáng có đủ clip để dựng. Mỗi mục là một YÊU CẦU ĐÃ CHỤP LÚC BẤM (cùng
//! luật `MiniMaxGenSnapshot`, `docs/WS-MINIMAX.md` §6.15): thông số giải sẵn ra số, ảnh chụp
//! của frontend đi kèm để bản ghi lịch sử viết đúng cái đã chạy, không phải cái đang gõ.
//!
//! ══════════════════════════════════════════════════════════════════════════════════════════
//! MỘT ĐƯỜNG SINH, KHÔNG HAI
//! ══════════════════════════════════════════════════════════════════════════════════════════
//! Thợ của hàng chờ KHÔNG có đường gọi bridge riêng: nó giao từng mục cho đúng hàm mà nút TẠO
//! VIDEO đi (`minimax::nhan_viec_generate`) — cùng sổ job, cùng bia mộ, cùng watchdog huỷ 90 s,
//! cùng nhãn AI sau `done`. Luật «một lượt một lúc» vì thế vẫn chỉ có MỘT người giữ
//! (`MiniMaxRuntime::is_generating`). `docs/WS-MINIMAX.md` dặn «đừng chắp vá vào
//! generateService»: hàng chờ sống ở Rust, frontend chỉ vẽ sổ và NHẬN lượt đang chạy vào sân
//! khấu sẵn có (thanh %, nút Dừng, bản ghi lịch sử — `services/hangChoService.ts`).
//!
//! ══════════════════════════════════════════════════════════════════════════════════════════
//! SÁU LUẬT CỦA SỔ (§N1–§N6 của `docs/BAY-NATIVE.md`)
//! ══════════════════════════════════════════════════════════════════════════════════════════
//! 1. Sổ JSON ghi ATOMIC (tmp + rename) ở `sessions/minimax-queue.json`; file hỏng thì cất sang
//!    `.hong-<ms>.json` rồi mở sổ trống — không nuốt êm, không chết app.
//! 2. **Quy tắc xác sống** (ý từ bộ nhịp tim phía server của repo Paperclip, MIT — không chép mã —
//!    «lượt "đang chạy" mà không có tiến trình sống là xác sống»): nạp sổ lúc mở app mà còn mục
//!    `running` thì mục ấy là GIÁN ĐOẠN, không phải đang chạy. Và mở app thì hàng LUÔN ở trạng
//!    thái tạm dừng — app launch không bao giờ tự đốt GPU (luật «lazy tuyệt đối» của bridge).
//! 3. KHÔNG tự khởi động lại một lượt hỏng (mỗi lượt ~15 phút, chục GB RAM). Hỏng thì đánh dấu
//!    rồi ĐI TIẾP mục kế (32f; ý «lô tuần tự, lỗi thì ghi rồi đi tiếp» của trình quản lý lô trong
//!    giao diện web repo Pixelle-Video, Apache-2.0 — không chép mã). Thử lại là nút của Boss.
//! 4. Máy trạng thái nhận KẾT CỤC ở mọi trạng thái mục có thể đứng (§N1): đang chạy, đang chờ
//!    huỷ, hay đã bị thợ tưởng là «mất kết cục» — kết cục thật về sau vẫn thắng.
//! 5. Huỷ bằng BIA MỘ (§N6): mục còn đang được thợ chuẩn bị (trích khung cha, chưa có requestId)
//!    thì cắm cờ, thợ đọc cờ trước khi giao việc. Huỷ/Dừng IDEMPOTENT tới UI (§N4): huỷ một mục
//!    đã xong là «đã ở trạng thái em muốn», không phải lỗi.
//! 6. Mục «nối từ» chờ mục cha XONG rồi lấy khung cuối THẬT của cha (`khungcuoi.rs`, HM-AI-01)
//!    làm khung đầu F2V, cùng khổ với cha. Cha hỏng/huỷ/gián đoạn ⇒ con thành hỏng
//!    `PARENT_FAILED` (không chạy một cảnh nối vào hư không) — hàng vẫn đi tiếp.

use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Condvar, Mutex, MutexGuard};
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager};

use super::protocol::BridgeEvent;
use super::types::LoiModel;
use super::{khungcuoi, GenerateAsk, MiniMaxRuntime};

/// Kênh sự kiện: cả sổ, mỗi lần sổ đổi (sổ nhỏ — trần `TRAN_MUC` mục).
pub const KENH_HANG_CHO: &str = "minimax://queue";
/// Tên file trong `sessions/` — `vongdoi::danh_sach_goi_log` LOẠI nó khỏi gói log (có prompt).
pub const TEN_SO: &str = "minimax-queue.json";
const PHIEN_BAN_SO: u32 = 1;
/// Trần số mục trong sổ (cả đã xong). Một đêm 5–10 cảnh; 100 là rộng mà vẫn chặn sổ phình vô hạn.
pub const TRAN_MUC: usize = 100;
/// Nhịp soát lại khi hàng đang chạy mà chưa giao được việc (đang có lượt phóng to / lượt tay).
/// Chỉ đếm khi hàng CHẠY — tạm dừng thì thợ ngủ hẳn trên condvar, 0 nhịp.
const NHIP_SOAT: Duration = Duration::from_secs(2);
/// Sổ nói «đang chạy» mà runtime không còn job nào mang requestId ấy suốt ngần này ⇒ kết cục đã
/// lạc (xác sống TRONG phiên). Phải > khe µs giữa «sink rút sổ job» và «sink báo hàng chờ».
const HAN_XAC_SONG_TRONG_PHIEN: Duration = Duration::from_secs(5);
/// Bộ đếm id mục trong phiên — id = `q<ms>-<n>`, không va nhau kể cả hai cú thêm cùng mili-giây.
static DEM_ID: AtomicU64 = AtomicU64::new(0);

/* ══════════════════════════════════════════════════════════════════════════════════════════
   KIỂU — khớp `host.ts` (MiniMaxQueueWire) từng chữ, serde camelCase
   ══════════════════════════════════════════════════════════════════════════════════════════ */

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
pub enum TrangThaiMuc {
    #[serde(rename = "pending")]
    Cho,
    #[serde(rename = "running")]
    DangChay,
    #[serde(rename = "done")]
    Xong,
    #[serde(rename = "failed")]
    Loi,
    #[serde(rename = "cancelled")]
    DaHuy,
    #[serde(rename = "interrupted")]
    GianDoan,
}

impl TrangThaiMuc {
    pub fn da_ket_thuc(self) -> bool {
        matches!(self, TrangThaiMuc::Xong | TrangThaiMuc::Loi | TrangThaiMuc::DaHuy | TrangThaiMuc::GianDoan)
    }
}

/// Mã lỗi riêng của hàng chờ (ngoài mã engine/bridge chở nguyên văn).
pub const MA_GIAN_DOAN: &str = "INTERRUPTED";
pub const MA_MAT_KET_CUC: &str = "OUTCOME_LOST";
pub const MA_CHA_HONG: &str = "PARENT_FAILED";
pub const MA_CHA_MAT: &str = "PARENT_MISSING";
pub const MA_TRICH_KHUNG: &str = "EXTRACT_FAILED";

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct MucHangCho {
    pub id: String,
    /// ms kể từ epoch.
    pub created_at: u64,
    pub state: TrangThaiMuc,
    /// Yêu cầu ĐÃ GIẢI ra số lúc bấm — đúng khuôn `minimax_generate` nhận.
    pub request: GenerateAsk,
    /// `MiniMaxGenSnapshot` của frontend — Rust CHỞ, không đọc (trừ `firstFrameName` của cảnh nối).
    #[serde(default)]
    pub snapshot: serde_json::Value,
    /// id mục cha — cảnh này bắt đầu ở khung cuối thật của cha.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub chain_from: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub request_id: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub output_path: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub seed: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub error_code: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub error_message: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub started_at: Option<u64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub finished_at: Option<u64>,
    /// BIA MỘ — Boss đã bấm huỷ mục đang chạy; kết cục thật của engine mới chốt trạng thái.
    #[serde(default)]
    pub cancel_requested: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SoHangCho {
    #[serde(default = "phien_ban_so")]
    pub version: u32,
    /// Hàng đang chạy (true) hay tạm dừng. Nạp từ đĩa thì LUÔN về false (luật 2 ở đầu file).
    #[serde(default)]
    pub running: bool,
    #[serde(default)]
    pub items: Vec<MucHangCho>,
}

fn phien_ban_so() -> u32 {
    PHIEN_BAN_SO
}

impl Default for SoHangCho {
    fn default() -> Self {
        SoHangCho { version: PHIEN_BAN_SO, running: false, items: Vec::new() }
    }
}

/// Mục mới từ frontend (`minimax_queue_add`).
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MucMoi {
    pub request: GenerateAsk,
    #[serde(default)]
    pub snapshot: serde_json::Value,
    #[serde(default)]
    pub chain_from: Option<String>,
}

/// Kết cục của MỘT lượt, dịch từ event bridge.
#[derive(Debug, Clone, PartialEq)]
pub enum KetCucLuot {
    Xong { output_path: String, seed: String },
    DaHuy,
    Loi { code: String, message: String },
}

impl KetCucLuot {
    pub fn tu_su_kien(ev: &BridgeEvent) -> Option<(String, KetCucLuot)> {
        match ev {
            BridgeEvent::Done { request_id, output_path, seed, .. } => Some((
                request_id.clone(),
                KetCucLuot::Xong { output_path: output_path.clone(), seed: seed.to_string() },
            )),
            BridgeEvent::Cancelled { request_id } => Some((request_id.clone(), KetCucLuot::DaHuy)),
            BridgeEvent::Error { request_id, code, message } => Some((
                request_id.clone(),
                KetCucLuot::Loi { code: code.clone(), message: message.clone() },
            )),
            _ => None,
        }
    }
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   HÀM THUẦN — mọi luật của sổ ở đây, `cargo test` diễn đủ mà không cần AppHandle (§N-bis-1:
   đồng hồ là ĐỐI SỐ `bay_gio`, không phải một lời gọi)
   ══════════════════════════════════════════════════════════════════════════════════════════ */

fn dat_loi(m: &mut MucHangCho, trang_thai: TrangThaiMuc, code: &str, message: impl Into<String>, bay_gio: u64) {
    m.state = trang_thai;
    m.error_code = Some(code.to_string());
    m.error_message = Some(message.into());
    m.finished_at = Some(bay_gio);
}

/// Luật 2 — chạy MỘT lần lúc nạp sổ từ đĩa. Trả số mục bị chuyển thành gián đoạn.
pub fn chua_xac_song(so: &mut SoHangCho, bay_gio: u64) -> usize {
    so.running = false;
    let mut n = 0;
    for m in so.items.iter_mut().filter(|m| m.state == TrangThaiMuc::DangChay) {
        dat_loi(m, TrangThaiMuc::GianDoan, MA_GIAN_DOAN, "app đã tắt giữa lượt — video dở không được giữ", bay_gio);
        m.cancel_requested = false;
        n += 1;
    }
    n
}

/// Mục kế tiếp được chạy: `(chỉ số, đường video của cha nếu là cảnh nối)`.
///
/// Đi đúng THỨ TỰ trong sổ. Cảnh nối mà cha còn chờ/đang chạy thì ĐỨNG ĐỢI (mục sau nó vẫn
/// được chạy trước — luôn tuần tự, nhưng không để một cảnh nối chặn cả hàng); cha đã hỏng/huỷ/
/// gián đoạn/mất ⇒ con thành hỏng ngay tại đây (mutate — người gọi phải lưu sổ).
pub fn chon_viec(so: &mut SoHangCho, bay_gio: u64) -> Option<(usize, Option<String>)> {
    if !so.running || so.items.iter().any(|m| m.state == TrangThaiMuc::DangChay) {
        return None;
    }
    for i in 0..so.items.len() {
        if so.items[i].state != TrangThaiMuc::Cho {
            continue;
        }
        let Some(cha_id) = so.items[i].chain_from.clone() else {
            return Some((i, None));
        };
        let cha = so.items.iter().find(|m| m.id == cha_id).map(|m| (m.state, m.output_path.clone()));
        match cha {
            None => dat_loi(&mut so.items[i], TrangThaiMuc::Loi, MA_CHA_MAT, "cảnh cha đã bị xoá khỏi hàng", bay_gio),
            Some((TrangThaiMuc::Xong, Some(duong))) => return Some((i, Some(duong))),
            Some((TrangThaiMuc::Xong, None)) => {
                dat_loi(&mut so.items[i], TrangThaiMuc::Loi, MA_CHA_MAT, "cảnh cha không có file ra", bay_gio)
            }
            Some((TrangThaiMuc::Cho | TrangThaiMuc::DangChay, _)) => continue,
            Some((_, _)) => dat_loi(
                &mut so.items[i],
                TrangThaiMuc::Loi,
                MA_CHA_HONG,
                "cảnh cha không xong (hỏng, huỷ hoặc gián đoạn) — không có khung cuối để nối",
                bay_gio,
            ),
        }
    }
    // HẾT VIỆC ⇒ DỪNG (quyết định 26/09, TAY-A24): không còn mục «chờ» nào thì hàng tự về «dừng» — mục thêm sau phải
    // bấm Bắt đầu, không tự chạy ngay. Người gọi thấy sổ đổi và lưu + phát như mọi lần `chon_viec` sửa sổ.
    if !so.items.iter().any(|m| m.state == TrangThaiMuc::Cho) {
        so.running = false;
    }
    None
}

/// Thợ nhận mục `i`: sang «đang chạy», xoá dấu vết của lần chạy trước (thử lại).
pub fn danh_dau_dang_chay(so: &mut SoHangCho, i: usize, bay_gio: u64) {
    let m = &mut so.items[i];
    m.state = TrangThaiMuc::DangChay;
    m.started_at = Some(bay_gio);
    m.finished_at = None;
    m.request_id = None;
    m.output_path = None;
    m.seed = None;
    m.error_code = None;
    m.error_message = None;
    m.cancel_requested = false;
}

/// Lượt đã có sổ job (requestId thật). Trả `true` nếu bia mộ đã cắm — người gọi huỷ lượt.
pub fn gan_luot(so: &mut SoHangCho, id: &str, request_id: &str, output_path: &str, seed: &str) -> bool {
    match so.items.iter_mut().find(|m| m.id == id && m.state == TrangThaiMuc::DangChay) {
        Some(m) => {
            m.request_id = Some(request_id.to_string());
            m.output_path = Some(output_path.to_string());
            m.seed = Some(seed.to_string());
            m.cancel_requested
        }
        // Mục biến mất/đổi trạng thái giữa chừng — không có ai để chạy cho: huỷ lượt.
        None => true,
    }
}

/// §N1 — áp kết cục của lượt `request_id`. Nhận ở MỌI trạng thái mà một lượt sống có thể đứng:
/// đang chạy (có hay không bia mộ) và «mất kết cục» do chính thợ đánh dấu trong phiên này.
/// Mục gián đoạn từ phiên TRƯỚC (`INTERRUPTED`) không bao giờ bị ghi đè — requestId chỉ có
/// nghĩa trong một tiến trình. Trả chỉ số mục đã đổi.
pub fn ap_ket_cuc(so: &mut SoHangCho, request_id: &str, kc: &KetCucLuot, bay_gio: u64) -> Option<usize> {
    let i = so.items.iter().position(|m| {
        m.request_id.as_deref() == Some(request_id)
            && (m.state == TrangThaiMuc::DangChay
                || (m.state == TrangThaiMuc::GianDoan && m.error_code.as_deref() == Some(MA_MAT_KET_CUC)))
    })?;
    let m = &mut so.items[i];
    m.cancel_requested = false;
    match kc {
        KetCucLuot::Xong { output_path, seed } => {
            m.state = TrangThaiMuc::Xong;
            m.output_path = Some(output_path.clone());
            m.seed = Some(seed.clone());
            m.error_code = None;
            m.error_message = None;
            m.finished_at = Some(bay_gio);
        }
        KetCucLuot::DaHuy => {
            dat_loi(m, TrangThaiMuc::DaHuy, "CANCELLED", "đã huỷ", bay_gio);
            m.output_path = None;
        }
        KetCucLuot::Loi { code, message } => {
            dat_loi(m, TrangThaiMuc::Loi, code, message.clone(), bay_gio);
            m.output_path = None;
        }
    }
    Some(i)
}

/// Đường của một cú huỷ mục.
#[derive(Debug, PartialEq)]
pub enum DuongHuyMuc {
    /// Mục không có / đã kết thúc — §N4: không phải lỗi.
    KhongCanGi,
    /// Mục đang chờ — huỷ tại chỗ.
    DaHuyTaiCho,
    /// Mục đang được thợ chuẩn bị (chưa có requestId) — bia mộ, thợ tự chốt.
    CamBiaMo,
    /// Lượt đã có requestId — người gọi huỷ lượt qua đường huỷ của nút Dừng.
    HuyLuot(String),
}

pub fn huy_muc(so: &mut SoHangCho, id: &str, bay_gio: u64) -> DuongHuyMuc {
    let Some(m) = so.items.iter_mut().find(|m| m.id == id) else {
        return DuongHuyMuc::KhongCanGi;
    };
    match m.state {
        TrangThaiMuc::Cho => {
            dat_loi(m, TrangThaiMuc::DaHuy, "CANCELLED", "đã huỷ trước khi chạy", bay_gio);
            DuongHuyMuc::DaHuyTaiCho
        }
        TrangThaiMuc::DangChay => {
            m.cancel_requested = true;
            match &m.request_id {
                Some(r) => DuongHuyMuc::HuyLuot(r.clone()),
                None => DuongHuyMuc::CamBiaMo,
            }
        }
        _ => DuongHuyMuc::KhongCanGi,
    }
}

/// Thợ chốt một mục chưa kịp có lượt (trích khung hỏng, bia mộ, `minimax_generate` từ chối).
pub fn chot_truoc_luot(so: &mut SoHangCho, id: &str, kc: &KetCucLuot, bay_gio: u64) {
    if let Some(m) = so.items.iter_mut().find(|m| m.id == id && m.state == TrangThaiMuc::DangChay) {
        m.cancel_requested = false;
        match kc {
            KetCucLuot::DaHuy => dat_loi(m, TrangThaiMuc::DaHuy, "CANCELLED", "đã huỷ", bay_gio),
            KetCucLuot::Loi { code, message } => dat_loi(m, TrangThaiMuc::Loi, code, message.clone(), bay_gio),
            KetCucLuot::Xong { .. } => {}
        }
    }
}

/// `minimax_generate` báo BUSY (một lượt tay/phóng to chen vào giữa nhịp soát và cú giao) —
/// mục về lại hàng chờ, không tính là hỏng.
pub fn tra_ve_cho(so: &mut SoHangCho, id: &str) {
    if let Some(m) = so.items.iter_mut().find(|m| m.id == id && m.state == TrangThaiMuc::DangChay) {
        m.state = TrangThaiMuc::Cho;
        m.started_at = None;
        m.request_id = None;
        m.output_path = None;
        m.seed = None;
        m.cancel_requested = false;
    }
}

pub fn them_muc(so: &mut SoHangCho, muc: MucHangCho) -> Result<(), &'static str> {
    if so.items.len() >= TRAN_MUC {
        return Err("QUEUE_FULL");
    }
    if let Some(cha) = &muc.chain_from {
        let Some(cha) = so.items.iter().find(|m| &m.id == cha) else {
            return Err("BAD_CHAIN");
        };
        // Cảnh nối PHẢI cùng khổ với cha: h3 kéo giãn khung đầu về khổ ra (STRETCH), khác khổ là
        // khung cuối của cha bị méo ngay ở khung 0 của con. Frontend dựng con bằng khổ của cha;
        // đây là lưới cuối cho mọi cửa khác.
        if (cha.request.width, cha.request.height) != (muc.request.width, muc.request.height) {
            return Err("CHAIN_SIZE_MISMATCH");
        }
    }
    so.items.push(muc);
    Ok(())
}

/// Xoá khỏi sổ. Đang chạy ⇒ BUSY (huỷ trước). Còn cảnh nối đang chờ nó ⇒ từ chối — xoá cha là
/// bỏ con vào hư không. Không có ⇒ Ok (§N4).
pub fn xoa_muc(so: &mut SoHangCho, id: &str) -> Result<(), &'static str> {
    let Some(i) = so.items.iter().position(|m| m.id == id) else {
        return Ok(());
    };
    if so.items[i].state == TrangThaiMuc::DangChay {
        return Err("BUSY");
    }
    if so.items.iter().any(|m| m.chain_from.as_deref() == Some(id) && !m.state.da_ket_thuc()) {
        return Err("QUEUE_HAS_DEPENDENTS");
    }
    so.items.remove(i);
    Ok(())
}

/// Đổi chỗ một mục ĐANG CHỜ với mục đang chờ liền trước (`len = true`) hoặc liền sau. Các mục
/// đã xong không tham gia — «lên một bậc» nghĩa là chạy sớm hơn một lượt, không phải nhảy qua
/// một dòng lịch sử. Trả `true` nếu có đổi.
pub fn doi_cho(so: &mut SoHangCho, id: &str, len: bool) -> bool {
    let cho: Vec<usize> =
        so.items.iter().enumerate().filter(|(_, m)| m.state == TrangThaiMuc::Cho).map(|(i, _)| i).collect();
    let Some(k) = cho.iter().position(|&i| so.items[i].id == id) else {
        return false;
    };
    let ben = if len { k.checked_sub(1) } else { Some(k + 1).filter(|&j| j < cho.len()) };
    match ben {
        Some(j) => {
            so.items.swap(cho[k], cho[j]);
            true
        }
        None => false,
    }
}

/// Thử lại mục hỏng/huỷ/gián đoạn: về «chờ», CUỐI hàng chờ hiện có (mục đang đợi từ trước không
/// bị chen). Mục đang chờ/đang chạy/đã xong ⇒ không đổi (§N4, không lỗi).
pub fn thu_lai(so: &mut SoHangCho, id: &str) -> bool {
    let Some(i) = so.items.iter().position(|m| m.id == id) else {
        return false;
    };
    if !matches!(so.items[i].state, TrangThaiMuc::Loi | TrangThaiMuc::DaHuy | TrangThaiMuc::GianDoan) {
        return false;
    }
    let mut m = so.items.remove(i);
    m.state = TrangThaiMuc::Cho;
    m.started_at = None;
    m.finished_at = None;
    m.request_id = None;
    m.output_path = None;
    m.seed = None;
    m.error_code = None;
    m.error_message = None;
    m.cancel_requested = false;
    so.items.push(m);
    true
}

/// Xác sống TRONG phiên: sổ nói mục `running` có requestId mà runtime không còn job ấy. Trả id
/// mục nghi (người gọi giữ mốc lần đầu thấy, chỉ kết án khi quá `HAN_XAC_SONG_TRONG_PHIEN`).
pub fn nghi_xac_song(so: &SoHangCho, job_song: Option<&str>) -> Option<String> {
    so.items
        .iter()
        .find(|m| m.state == TrangThaiMuc::DangChay)
        .and_then(|m| match (m.request_id.as_deref(), job_song) {
            (Some(r), Some(j)) if r == j => None,
            (Some(_), _) => Some(m.id.clone()),
            // Chưa có requestId: thợ đang chuẩn bị nó — chỉ thợ chạm được mục này.
            (None, _) => None,
        })
}

pub fn ket_an_xac_song(so: &mut SoHangCho, id: &str, bay_gio: u64) -> bool {
    match so.items.iter_mut().find(|m| m.id == id && m.state == TrangThaiMuc::DangChay) {
        Some(m) => {
            dat_loi(m, TrangThaiMuc::GianDoan, MA_MAT_KET_CUC, "không còn lượt nào đang chạy cho mục này", bay_gio);
            m.cancel_requested = false;
            true
        }
        None => false,
    }
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   ĐĨA — ghi atomic, đọc khoan dung
   ══════════════════════════════════════════════════════════════════════════════════════════ */

pub fn ghi_so(duong: &Path, so: &SoHangCho) -> Result<(), String> {
    if let Some(cha) = duong.parent() {
        std::fs::create_dir_all(cha).map_err(|e| format!("không tạo được {}: {e}", cha.display()))?;
    }
    let tmp = duong.with_extension(format!("json.{}.tmp", std::process::id()));
    let chu = serde_json::to_vec_pretty(so).map_err(|e| e.to_string())?;
    std::fs::write(&tmp, chu).map_err(|e| format!("không ghi được {}: {e}", tmp.display()))?;
    std::fs::rename(&tmp, duong).map_err(|e| {
        let _ = std::fs::remove_file(&tmp);
        format!("không rename được sổ hàng chờ: {e}")
    })
}

/// Đọc sổ + áp quy tắc xác sống. Không có file ⇒ sổ trống. Hỏng ⇒ cất nguyên file sang
/// `.hong-<ms>.json` (để Boss/dev còn xem được) rồi sổ trống — không bao giờ đè mất nó.
pub fn doc_so(duong: &Path, bay_gio: u64) -> (SoHangCho, usize) {
    let mut so = match std::fs::read(duong) {
        Err(_) => SoHangCho::default(),
        Ok(byte) => match serde_json::from_slice::<SoHangCho>(&byte) {
            Ok(s) => s,
            Err(e) => {
                eprintln!("[minimax] sổ hàng chờ hỏng ({e}) — cất sang .hong và mở sổ trống");
                let _ = std::fs::rename(duong, duong.with_extension(format!("hong-{bay_gio}.json")));
                SoHangCho::default()
            }
        },
    };
    let n = chua_xac_song(&mut so, bay_gio);
    (so, n)
}

pub fn gio_ms() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   TRẠNG THÁI SỐNG — một khoá, một condvar; thợ là MỘT luồng, sinh lười ở cú «Chạy» đầu tiên
   ══════════════════════════════════════════════════════════════════════════════════════════ */

#[derive(Default)]
struct Trong {
    /// Nạp lười ở lần chạm đầu (`minimax_queue_*`) — app launch không đọc gì.
    so: Option<SoHangCho>,
    duong: Option<PathBuf>,
    co_tho: bool,
    /// App đang thoát: thợ về, kết cục muộn của bridge không còn được ghi (mục đang chạy nằm lại
    /// `running` trên đĩa ⇒ lần mở sau là GIÁN ĐOẠN — đúng sự thật).
    dong: bool,
}

#[derive(Default)]
pub struct HangCho {
    trong: Mutex<Trong>,
    danh_thuc: Condvar,
}

fn duong_so(app: &AppHandle) -> Result<PathBuf, LoiModel> {
    app.path()
        .app_data_dir()
        .map(|d| d.join("sessions").join(TEN_SO))
        .map_err(|e| LoiModel::moi("IO_ERROR", format!("không tìm được thư mục phiên: {e}")))
}

impl HangCho {
    fn khoa(&self) -> MutexGuard<'_, Trong> {
        self.trong.lock().expect("sổ hàng chờ poisoned")
    }

    /// Khoá + nạp lười. Lần nạp đầu có xác sống thì ghi lại ngay (đĩa phải nói đúng sự thật).
    fn khoa_da_nap(&self, app: &AppHandle) -> Result<MutexGuard<'_, Trong>, LoiModel> {
        let mut g = self.khoa();
        if g.so.is_none() {
            let duong = duong_so(app)?;
            let (so, xac) = doc_so(&duong, gio_ms());
            if xac > 0 {
                let _ = ghi_so(&duong, &so);
            }
            g.so = Some(so);
            g.duong = Some(duong);
        }
        Ok(g)
    }

    /// Thoát app — gọi ĐẦU TIÊN trong `MiniMaxRuntime::shutdown`, trước khi giết bridge.
    pub fn dong_cua(&self) {
        let mut g = self.khoa();
        g.dong = true;
        drop(g);
        self.danh_thuc.notify_all();
    }
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   CẠNH CỦA THỢ — những gì thợ cần từ thế giới ngoài, gom vào MỘT trait
   ══════════════════════════════════════════════════════════════════════════════════════════
   Bản thật là `AppHandle` (runtime MiniMax + `nhan_viec_generate` + ffmpeg khung cuối + emit).
   Tách thành trait để `cargo test` chạy ĐÚNG vòng thợ (`vong_tho`/`cho_viec`) với một bridge giả:
   thứ tự, bridge chết giữa mục 2, BUSY chen ngang, xác sống trong phiên, thoát app — thứ mà hàm
   thuần ở trên không diễn được vì nó nằm ở nhịp giữa các khoá. */

pub(crate) trait CanhTho: Send + Sync + 'static {
    /// requestId của lượt render đang sống (sổ job của runtime).
    fn id_job_song(&self) -> Option<String>;
    /// Có việc nào đang ghi file ra (render H3 hoặc phóng to) — thợ không giao chen.
    fn dang_ban(&self) -> bool;
    /// Phát cả sổ lên kênh `minimax://queue`.
    fn phat_so(&self, so: &SoHangCho);
    /// Khung cuối THẬT của video cha (HM-AI-01) — PNG cho khung đầu cảnh nối.
    fn trich_khung_cuoi(&self, video: &Path) -> Result<PathBuf, String>;
    /// Giao MỘT lượt cho đúng đường của nút Tạo; `bao` được gọi khi lượt đã có sổ job.
    fn giao(&self, request: GenerateAsk, bao: super::BaoCoSo<'_>) -> Result<(), LoiModel>;
    fn nhip_soat(&self) -> Duration {
        NHIP_SOAT
    }
    fn han_xac_song(&self) -> Duration {
        HAN_XAC_SONG_TRONG_PHIEN
    }
}

impl CanhTho for AppHandle {
    fn id_job_song(&self) -> Option<String> {
        self.try_state::<MiniMaxRuntime>().and_then(|rt| rt.id_job_song())
    }
    fn dang_ban(&self) -> bool {
        self.try_state::<MiniMaxRuntime>().is_some_and(|rt| rt.dang_ban())
    }
    fn phat_so(&self, so: &SoHangCho) {
        let _ = self.emit(KENH_HANG_CHO, so);
    }
    fn trich_khung_cuoi(&self, video: &Path) -> Result<PathBuf, String> {
        khungcuoi::trich_khung_cuoi(video, &std::env::temp_dir().join("sky-h3-khungcuoi"))
    }
    fn giao(&self, request: GenerateAsk, bao: super::BaoCoSo<'_>) -> Result<(), LoiModel> {
        let rt = self
            .try_state::<MiniMaxRuntime>()
            .ok_or_else(|| LoiModel::moi("IO_ERROR", "runtime MiniMax chưa sẵn sàng"))?;
        super::nhan_viec_generate(self, &rt, request, Some(bao)).map(|_| ())
    }
}

/// Lưu + phát cả sổ. Gọi TRONG khoá: thứ tự sự kiện trên dây = thứ tự đổi sổ.
fn luu_va_phat(canh: &dyn CanhTho, g: &Trong) {
    let Some(so) = g.so.as_ref() else { return };
    if let Some(duong) = g.duong.as_ref() {
        if let Err(e) = ghi_so(duong, so) {
            // Ghi hỏng không được làm hỏng lượt đang chạy — sổ trong RAM vẫn đúng, UI vẫn thấy.
            eprintln!("[minimax] không lưu được sổ hàng chờ: {e}");
        }
    }
    canh.phat_so(so);
}

fn tay_nam(app: &AppHandle) -> Option<Arc<HangCho>> {
    app.try_state::<MiniMaxRuntime>().map(|rt| Arc::clone(&rt.hang_cho))
}

/// Sink bridge + cú huỷ cưỡng chế gọi vào đây SAU khi đã phát kết cục lên kênh generate. Chỉ
/// đụng sổ khi sổ đã nạp (chưa ai mở hàng chờ trong phiên ⇒ không có mục nào của phiên này).
pub fn bao_ket_cuc(app: &AppHandle, ev: &BridgeEvent) {
    if let Some(hc) = tay_nam(app) {
        hc.nhan_ket_cuc(app, ev);
    }
}

impl HangCho {
    /// Thân của `bao_ket_cuc` — tách ra để bàn thử bridge giả gọi đúng đường này.
    pub(crate) fn nhan_ket_cuc(&self, canh: &dyn CanhTho, ev: &BridgeEvent) {
        let Some((request_id, kc)) = KetCucLuot::tu_su_kien(ev) else { return };
        let mut g = self.khoa();
        if g.dong {
            return;
        }
        let doi = match g.so.as_mut() {
            Some(so) => ap_ket_cuc(so, &request_id, &kc, gio_ms()).is_some(),
            None => false,
        };
        if doi {
            luu_va_phat(canh, &g);
        }
        drop(g);
        // Có hay không đổi sổ, một lượt vừa kết thúc ⇒ thợ soát lại (lượt TAY xong cũng mở cửa).
        self.danh_thuc.notify_all();
    }
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   THỢ
   ══════════════════════════════════════════════════════════════════════════════════════════ */

fn sinh_tho_neu_chua(app: &AppHandle, hc: &Arc<HangCho>, g: &mut Trong) -> Result<(), LoiModel> {
    if g.co_tho {
        return Ok(());
    }
    let canh: Arc<dyn CanhTho> = Arc::new(app.clone());
    let hc2 = Arc::clone(hc);
    std::thread::Builder::new()
        .name("minimax-hang-cho".into())
        .spawn(move || vong_tho(canh, hc2))
        .map_err(|e| LoiModel::moi("IO_ERROR", format!("không mở được luồng hàng chờ: {e}")))?;
    g.co_tho = true;
    Ok(())
}

/// Chờ tới khi giao được một mục. `None` = app đang thoát.
fn cho_viec(canh: &dyn CanhTho, hc: &HangCho) -> Option<(String, GenerateAsk, Option<String>)> {
    let mut g = hc.khoa();
    let mut nghi: Option<(String, Instant)> = None;
    loop {
        if g.dong {
            return None;
        }
        let dang_chay = g.so.as_ref().is_some_and(|s| s.running);
        if dang_chay {
            let mut doi = false;
            // Xác sống TRONG phiên — kết cục lạc (không nên có; nếu có thì hàng không được kẹt).
            let job = canh.id_job_song();
            let nghi_moi = g.so.as_ref().and_then(|s| nghi_xac_song(s, job.as_deref()));
            match (nghi_moi, nghi.take()) {
                (Some(id), Some((cu, tu))) if id == cu => {
                    if tu.elapsed() >= canh.han_xac_song() {
                        if let Some(so) = g.so.as_mut() {
                            doi |= ket_an_xac_song(so, &id, gio_ms());
                        }
                    } else {
                        nghi = Some((cu, tu));
                    }
                }
                (Some(id), _) => nghi = Some((id, Instant::now())),
                (None, _) => {}
            }
            if !canh.dang_ban() {
                if let Some(so) = g.so.as_mut() {
                    let bay_gio = gio_ms();
                    let truoc = so.clone();
                    let chon = chon_viec(so, bay_gio);
                    doi |= *so != truoc;
                    if let Some((i, cha)) = chon {
                        danh_dau_dang_chay(so, i, bay_gio);
                        let muc = (so.items[i].id.clone(), so.items[i].request.clone(), cha);
                        luu_va_phat(canh, &g);
                        return Some(muc);
                    }
                }
            }
            if doi {
                luu_va_phat(canh, &g);
            }
            g = hc.danh_thuc.wait_timeout(g, canh.nhip_soat()).expect("sổ hàng chờ poisoned").0;
        } else {
            nghi = None;
            g = hc.danh_thuc.wait(g).expect("sổ hàng chờ poisoned");
        }
    }
}

/// Chốt một mục chưa có lượt + phát. Dùng cho mọi đường thợ tự kết thúc.
fn chot(canh: &dyn CanhTho, hc: &HangCho, id: &str, kc: KetCucLuot) {
    let mut g = hc.khoa();
    if g.dong {
        return;
    }
    if let Some(so) = g.so.as_mut() {
        chot_truoc_luot(so, id, &kc, gio_ms());
    }
    luu_va_phat(canh, &g);
}

fn bi_huy(hc: &HangCho, id: &str) -> bool {
    hc.khoa()
        .so
        .as_ref()
        .and_then(|s| s.items.iter().find(|m| m.id == id))
        .is_some_and(|m| m.cancel_requested || m.state != TrangThaiMuc::DangChay)
}

fn vong_tho(canh: Arc<dyn CanhTho>, hc: Arc<HangCho>) {
    while let Some((id, mut request, video_cha)) = cho_viec(&*canh, &hc) {
        // Cảnh nối: khung đầu = khung cuối THẬT của cha, cùng khổ với cha (h3 kéo giãn khung đầu
        // về khổ ra — `h3.c:1224-1230`, H3_IMAGE_FIT_STRETCH — nên khác khổ là méo hình;
        // `them_muc` đã chặn cảnh nối khác khổ).
        if let Some(video) = video_cha {
            match canh.trich_khung_cuoi(Path::new(&video)) {
                Ok(png) => {
                    let ten = png.file_name().map(|n| n.to_string_lossy().into_owned());
                    request.mode = "i2v".to_string();
                    request.first_frame = Some(png.to_string_lossy().into_owned());
                    request.references.clear();
                    let mut g = hc.khoa();
                    if let Some(m) = g.so.as_mut().and_then(|s| s.items.iter_mut().find(|m| m.id == id)) {
                        m.request = request.clone();
                        if let (Some(obj), Some(ten)) = (m.snapshot.as_object_mut(), ten) {
                            obj.insert("firstFrameName".into(), serde_json::Value::String(ten));
                        }
                    }
                }
                Err(e) => {
                    chot(&*canh, &hc, &id, KetCucLuot::Loi { code: MA_TRICH_KHUNG.into(), message: e });
                    continue;
                }
            }
        }
        if bi_huy(&hc, &id) {
            chot(&*canh, &hc, &id, KetCucLuot::DaHuy);
            continue;
        }
        let hc_bao = Arc::clone(&hc);
        let canh_bao = Arc::clone(&canh);
        let id_bao = id.clone();
        let bao = move |request_id: &str, output_path: &Path, seed: &str| -> bool {
            let mut g = hc_bao.khoa();
            if g.dong {
                return true;
            }
            let huy = match g.so.as_mut() {
                Some(so) => gan_luot(so, &id_bao, request_id, &output_path.to_string_lossy(), seed),
                None => true,
            };
            luu_va_phat(&*canh_bao, &g);
            huy
        };
        match canh.giao(request, &bao) {
            Ok(()) => {} // kết cục về qua sink → `bao_ket_cuc`
            Err(e) if e.code == "BUSY" => {
                let mut g = hc.khoa();
                if let Some(so) = g.so.as_mut() {
                    tra_ve_cho(so, &id);
                }
                luu_va_phat(&*canh, &g);
            }
            Err(e) => chot(&*canh, &hc, &id, KetCucLuot::Loi { code: e.code.to_string(), message: e.detail }),
        }
    }
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   LỆNH IPC — async + spawn_blocking (§N-sexies-3: lệnh chạm tiến trình/đĩa không chạy trên
   luồng chính). Mọi lệnh trả CẢ SỔ để UI vẽ ngay, và cũng phát lên `minimax://queue`.
   ══════════════════════════════════════════════════════════════════════════════════════════ */

async fn chay_nen<T: Send + 'static>(
    f: impl FnOnce() -> Result<T, LoiModel> + Send + 'static,
) -> Result<T, LoiModel> {
    tauri::async_runtime::spawn_blocking(f)
        .await
        .map_err(|e| LoiModel::moi("IO_ERROR", format!("luồng hàng chờ hỏng: {e}")))?
}

fn voi_so<T>(
    app: &AppHandle,
    f: impl FnOnce(&AppHandle, &Arc<HangCho>, &mut Trong) -> Result<T, LoiModel>,
) -> Result<T, LoiModel> {
    let hc = tay_nam(app).ok_or_else(|| LoiModel::moi("IO_ERROR", "runtime MiniMax chưa sẵn sàng"))?;
    let mut g = hc.khoa_da_nap(app)?;
    f(app, &hc, &mut g)
}

fn anh_so(g: &Trong) -> SoHangCho {
    g.so.clone().unwrap_or_default()
}

#[tauri::command]
pub async fn minimax_queue_list(app: AppHandle) -> Result<SoHangCho, LoiModel> {
    chay_nen(move || voi_so(&app, |_, _, g| Ok(anh_so(g)))).await
}

#[tauri::command]
pub async fn minimax_queue_add(app: AppHandle, item: MucMoi) -> Result<SoHangCho, LoiModel> {
    chay_nen(move || {
        voi_so(&app, |app, hc, g| {
            let bay_gio = gio_ms();
            let so = g.so.get_or_insert_with(SoHangCho::default);
            let muc = MucHangCho {
                id: format!("q{bay_gio}-{}", DEM_ID.fetch_add(1, Ordering::SeqCst) + 1),
                created_at: bay_gio,
                state: TrangThaiMuc::Cho,
                request: item.request,
                snapshot: item.snapshot,
                chain_from: item.chain_from,
                request_id: None,
                output_path: None,
                seed: None,
                error_code: None,
                error_message: None,
                started_at: None,
                finished_at: None,
                cancel_requested: false,
            };
            them_muc(so, muc).map_err(|ma| {
                LoiModel::moi(
                    ma,
                    match ma {
                        "QUEUE_FULL" => format!("hàng chờ đã đủ {TRAN_MUC} mục — xoá bớt mục đã xong"),
                        "CHAIN_SIZE_MISMATCH" => "cảnh nối phải cùng khổ với cảnh cha".to_string(),
                        _ => "cảnh cha không còn trong hàng chờ".to_string(),
                    },
                )
            })?;
            luu_va_phat(app, g);
            hc.danh_thuc.notify_all();
            Ok(anh_so(g))
        })
    })
    .await
}

#[tauri::command]
pub async fn minimax_queue_run(app: AppHandle, run: bool) -> Result<SoHangCho, LoiModel> {
    chay_nen(move || {
        voi_so(&app, |app, hc, g| {
            if g.dong {
                return Err(LoiModel::moi("BUSY", "app đang thoát"));
            }
            if let Some(so) = g.so.as_mut() {
                so.running = run;
            }
            if run {
                sinh_tho_neu_chua(app, hc, g)?;
            }
            luu_va_phat(app, g);
            hc.danh_thuc.notify_all();
            Ok(anh_so(g))
        })
    })
    .await
}

#[tauri::command]
pub async fn minimax_queue_cancel(app: AppHandle, id: String) -> Result<SoHangCho, LoiModel> {
    chay_nen(move || {
        let duong = voi_so(&app, |app, hc, g| {
            let duong = match g.so.as_mut() {
                Some(so) => huy_muc(so, &id, gio_ms()),
                None => DuongHuyMuc::KhongCanGi,
            };
            if duong != DuongHuyMuc::KhongCanGi {
                luu_va_phat(app, g);
            }
            hc.danh_thuc.notify_all();
            Ok(duong)
        })?;
        // Huỷ lượt đi đúng đường của nút Dừng — NGOÀI khoá sổ hàng chờ (đường ấy có thể chốt
        // huỷ cưỡng chế ⇒ gọi lại `bao_ket_cuc` ⇒ khoá lại sổ này).
        if let DuongHuyMuc::HuyLuot(request_id) = duong {
            if let Some(rt) = app.try_state::<MiniMaxRuntime>() {
                super::huy_luot_neu_con(&app, &rt, &request_id)?;
            }
        }
        voi_so(&app, |_, _, g| Ok(anh_so(g)))
    })
    .await
}

#[tauri::command]
pub async fn minimax_queue_remove(app: AppHandle, id: String) -> Result<SoHangCho, LoiModel> {
    chay_nen(move || {
        voi_so(&app, |app, _, g| {
            if let Some(so) = g.so.as_mut() {
                xoa_muc(so, &id).map_err(|ma| {
                    LoiModel::moi(
                        ma,
                        if ma == "BUSY" {
                            "mục này đang chạy — huỷ trước rồi hãy xoá"
                        } else {
                            "còn cảnh nối đang chờ mục này — huỷ hoặc xoá cảnh nối trước"
                        },
                    )
                })?;
            }
            luu_va_phat(app, g);
            Ok(anh_so(g))
        })
    })
    .await
}

#[tauri::command]
pub async fn minimax_queue_move(app: AppHandle, id: String, up: bool) -> Result<SoHangCho, LoiModel> {
    chay_nen(move || {
        voi_so(&app, |app, _, g| {
            if g.so.as_mut().is_some_and(|so| doi_cho(so, &id, up)) {
                luu_va_phat(app, g);
            }
            Ok(anh_so(g))
        })
    })
    .await
}

#[tauri::command]
pub async fn minimax_queue_retry(app: AppHandle, id: String) -> Result<SoHangCho, LoiModel> {
    chay_nen(move || {
        voi_so(&app, |app, hc, g| {
            if g.so.as_mut().is_some_and(|so| thu_lai(so, &id)) {
                luu_va_phat(app, g);
                hc.danh_thuc.notify_all();
            }
            Ok(anh_so(g))
        })
    })
    .await
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   TEST — hàm thuần, đủ tổ hợp; đồng hồ là đối số
   ══════════════════════════════════════════════════════════════════════════════════════════ */

#[cfg(test)]
mod tests {
    use super::*;

    fn ask(prompt: &str) -> GenerateAsk {
        serde_json::from_value(serde_json::json!({
            "mode": "t2v", "prompt": prompt, "firstFrame": null, "lastFrame": null, "references": [],
            "width": 512, "height": 288, "frames": 22, "steps": 10, "denoiseReuse": 1, "ditLayers": 50,
            "seed": "", "memoryMode": "fast"
        }))
        .expect("GenerateAsk mẫu")
    }

    fn muc(id: &str) -> MucHangCho {
        MucHangCho {
            id: id.into(),
            created_at: 1,
            state: TrangThaiMuc::Cho,
            request: ask(id),
            snapshot: serde_json::json!({ "prompt": id }),
            chain_from: None,
            request_id: None,
            output_path: None,
            seed: None,
            error_code: None,
            error_message: None,
            started_at: None,
            finished_at: None,
            cancel_requested: false,
        }
    }

    fn so(ids: &[&str]) -> SoHangCho {
        SoHangCho { version: 1, running: true, items: ids.iter().map(|i| muc(i)).collect() }
    }

    /// Chạy mục kế: chọn + đánh dấu + gán lượt. Trả id mục.
    fn chay_ke(s: &mut SoHangCho, rid: &str) -> Option<String> {
        let (i, _) = chon_viec(s, 10)?;
        danh_dau_dang_chay(s, i, 10);
        let id = s.items[i].id.clone();
        assert!(!gan_luot(s, &id, rid, &format!("/ra/{rid}.mp4"), "7"));
        Some(id)
    }

    fn xong(rid: &str) -> KetCucLuot {
        KetCucLuot::Xong { output_path: format!("/ra/{rid}.mp4"), seed: "7".into() }
    }

    fn trang_thai(s: &SoHangCho) -> Vec<TrangThaiMuc> {
        s.items.iter().map(|m| m.state).collect()
    }

    use TrangThaiMuc::*;

    #[test]
    fn xac_song_luc_nap_thanh_gian_doan_va_hang_tam_dung() {
        let mut s = so(&["a", "b", "c"]);
        s.items[0].state = Xong;
        s.items[1].state = DangChay;
        s.items[1].request_id = Some("g1-1".into());
        let n = chua_xac_song(&mut s, 99);
        assert_eq!(n, 1);
        assert_eq!(trang_thai(&s), vec![Xong, GianDoan, Cho]);
        assert_eq!(s.items[1].error_code.as_deref(), Some(MA_GIAN_DOAN));
        assert!(!s.running, "mở app không bao giờ tự chạy hàng — phải chờ Boss bấm");
        // Mục gián đoạn từ phiên trước KHÔNG nhận kết cục của một requestId trùng tên.
        assert_eq!(ap_ket_cuc(&mut s, "g1-1", &xong("g1-1"), 100), None);
        assert_eq!(s.items[1].state, GianDoan);
        // Và hàng tạm dừng thì không giao việc nào.
        assert_eq!(chon_viec(&mut s, 100), None);
    }

    #[test]
    fn het_viec_thi_hang_tu_dung() {
        // TAY-A24: mục cuối xong ⇒ `chon_viec` hạ `running`; còn mục chờ thì giữ chạy và trả mục ấy (đối chứng).
        let mut s = SoHangCho { version: 1, running: true, items: vec![muc("a")] };
        s.items[0].state = TrangThaiMuc::Xong;
        assert_eq!(chon_viec(&mut s, 5), None);
        assert!(!s.running, "hết việc mà hàng vẫn «đang chạy» — mục thêm sau sẽ tự chạy");
        let mut s2 = SoHangCho { version: 1, running: true, items: vec![muc("a"), muc("b")] };
        s2.items[0].state = TrangThaiMuc::Xong;
        assert_eq!(chon_viec(&mut s2, 5).map(|(i, _)| i), Some(1));
        assert!(s2.running);
    }

    #[test]
    fn tuan_tu_mot_luot_mot_luc_dung_thu_tu() {
        let mut s = so(&["a", "b", "c"]);
        assert_eq!(chay_ke(&mut s, "r1").as_deref(), Some("a"));
        // Đang có mục chạy ⇒ không giao mục thứ hai (luôn tuần tự).
        assert_eq!(chon_viec(&mut s, 11), None);
        assert_eq!(ap_ket_cuc(&mut s, "r1", &xong("r1"), 12), Some(0));
        assert_eq!(chay_ke(&mut s, "r2").as_deref(), Some("b"));
        assert_eq!(ap_ket_cuc(&mut s, "r2", &xong("r2"), 13), Some(1));
        assert_eq!(chay_ke(&mut s, "r3").as_deref(), Some("c"));
        assert_eq!(ap_ket_cuc(&mut s, "r3", &xong("r3"), 14), Some(2));
        assert_eq!(chon_viec(&mut s, 15), None);
        assert_eq!(trang_thai(&s), vec![Xong, Xong, Xong]);
    }

    /// ĐỐI CHỨNG DƯƠNG của đặc tả: giết bridge giữa mục 2 ⇒ mục 2 hỏng `BRIDGE_DIED`, cảnh nối
    /// của mục 2 hỏng `PARENT_FAILED`, hàng đi tiếp mục 3 (32f).
    #[test]
    fn bridge_chet_giua_muc_2_thi_muc_2_hong_va_hang_di_tiep() {
        let mut s = so(&["m1", "m2", "noi2", "m3"]);
        s.items[2].chain_from = Some("m2".into());
        chay_ke(&mut s, "r1");
        ap_ket_cuc(&mut s, "r1", &xong("r1"), 20);
        assert_eq!(chay_ke(&mut s, "r2").as_deref(), Some("m2"));
        let chet = BridgeEvent::Error { request_id: "r2".into(), code: "BRIDGE_DIED".into(), message: "EOF".into() };
        let (rid, kc) = KetCucLuot::tu_su_kien(&chet).unwrap();
        assert_eq!(ap_ket_cuc(&mut s, &rid, &kc, 21), Some(1));
        assert_eq!(s.items[1].state, Loi);
        assert_eq!(s.items[1].error_code.as_deref(), Some("BRIDGE_DIED"));
        assert_eq!(s.items[1].output_path, None, "file dở không được nhận là kết quả");
        assert_eq!(chay_ke(&mut s, "r3").as_deref(), Some("m3"), "hàng phải đi tiếp mục 3");
        assert_eq!(s.items[2].state, Loi);
        assert_eq!(s.items[2].error_code.as_deref(), Some(MA_CHA_HONG));
    }

    #[test]
    fn canh_noi_doi_cha_xong_roi_lay_video_cua_cha() {
        let mut s = so(&["noi", "cha", "le"]);
        s.items[0].chain_from = Some("cha".into());
        // Cảnh nối đứng TRƯỚC cha trong sổ: nó đợi, cha chạy trước (không chặn cả hàng).
        assert_eq!(chay_ke(&mut s, "r1").as_deref(), Some("cha"));
        ap_ket_cuc(&mut s, "r1", &xong("r1"), 30);
        let (i, cha) = chon_viec(&mut s, 31).unwrap();
        assert_eq!(s.items[i].id, "noi");
        assert_eq!(cha.as_deref(), Some("/ra/r1.mp4"));
    }

    #[test]
    fn canh_noi_cua_cha_bi_xoa_hoac_cha_bi_huy() {
        let mut s = so(&["cha", "noi"]);
        s.items[1].chain_from = Some("cha".into());
        assert_eq!(huy_muc(&mut s, "cha", 1), DuongHuyMuc::DaHuyTaiCho);
        assert_eq!(chon_viec(&mut s, 2), None);
        assert_eq!(s.items[1].error_code.as_deref(), Some(MA_CHA_HONG));
        // Cha biến khỏi sổ (sổ sửa tay) ⇒ PARENT_MISSING, không panic.
        let mut s2 = so(&["noi"]);
        s2.items[0].chain_from = Some("khong-co".into());
        assert_eq!(chon_viec(&mut s2, 3), None);
        assert_eq!(s2.items[0].error_code.as_deref(), Some(MA_CHA_MAT));
    }

    /// §N1 — kết cục về ở MỌI trạng thái một lượt sống có thể đứng.
    #[test]
    fn ket_cuc_nhan_o_moi_trang_thai() {
        // (a) đang chạy có bia mộ, engine vẫn kịp xong ⇒ file có thật, sự thật thắng.
        let mut s = so(&["a"]);
        chay_ke(&mut s, "r1");
        assert_eq!(huy_muc(&mut s, "a", 5), DuongHuyMuc::HuyLuot("r1".into()));
        assert_eq!(s.items[0].state, DangChay, "huỷ là một QUÁ TRÌNH — chờ engine xác nhận");
        ap_ket_cuc(&mut s, "r1", &xong("r1"), 6);
        assert_eq!(s.items[0].state, Xong);
        assert!(!s.items[0].cancel_requested);
        // (b) đang chạy có bia mộ, engine xác nhận huỷ.
        let mut s = so(&["a"]);
        chay_ke(&mut s, "r1");
        huy_muc(&mut s, "a", 5);
        ap_ket_cuc(&mut s, "r1", &KetCucLuot::DaHuy, 6);
        assert_eq!(s.items[0].state, DaHuy);
        // (c) thợ đã kết án «mất kết cục» (xác sống trong phiên), kết cục thật về muộn ⇒ vẫn nhận.
        let mut s = so(&["a"]);
        chay_ke(&mut s, "r1");
        assert_eq!(nghi_xac_song(&s, None).as_deref(), Some("a"));
        assert_eq!(nghi_xac_song(&s, Some("r1")), None, "job còn sống mang đúng requestId ⇒ không nghi");
        assert!(ket_an_xac_song(&mut s, "a", 7));
        assert_eq!(s.items[0].state, GianDoan);
        ap_ket_cuc(&mut s, "r1", &xong("r1"), 8);
        assert_eq!(s.items[0].state, Xong);
        // (d) requestId lạ (lượt TAY) ⇒ không đụng mục nào.
        let mut s = so(&["a"]);
        chay_ke(&mut s, "r1");
        assert_eq!(ap_ket_cuc(&mut s, "g-tay", &xong("g-tay"), 9), None);
        assert_eq!(s.items[0].state, DangChay);
    }

    /// §N6 + §N4 — bia mộ khi chưa có requestId; huỷ lặp và huỷ mục đã xong không phải lỗi.
    #[test]
    fn huy_bia_mo_va_idempotent() {
        let mut s = so(&["a", "b"]);
        let (i, _) = chon_viec(&mut s, 1).unwrap();
        danh_dau_dang_chay(&mut s, i, 1);
        assert_eq!(huy_muc(&mut s, "a", 2), DuongHuyMuc::CamBiaMo);
        assert!(gan_luot(&mut s, "a", "r1", "/ra/r1.mp4", "1"), "gán lượt phải báo bia mộ để huỷ ngay");
        assert_eq!(huy_muc(&mut s, "b", 3), DuongHuyMuc::DaHuyTaiCho);
        assert_eq!(huy_muc(&mut s, "b", 4), DuongHuyMuc::KhongCanGi, "huỷ lần hai = đã ở trạng thái muốn");
        assert_eq!(huy_muc(&mut s, "khong-co", 4), DuongHuyMuc::KhongCanGi);
        // Chốt trước lượt (thợ đọc bia mộ) ⇒ đã huỷ.
        let mut s = so(&["a"]);
        let (i, _) = chon_viec(&mut s, 1).unwrap();
        danh_dau_dang_chay(&mut s, i, 1);
        huy_muc(&mut s, "a", 2);
        chot_truoc_luot(&mut s, "a", &KetCucLuot::DaHuy, 3);
        assert_eq!(s.items[0].state, DaHuy);
    }

    #[test]
    fn busy_tra_ve_cho_khong_tinh_la_hong() {
        let mut s = so(&["a"]);
        let (i, _) = chon_viec(&mut s, 1).unwrap();
        danh_dau_dang_chay(&mut s, i, 1);
        tra_ve_cho(&mut s, "a");
        assert_eq!(s.items[0].state, Cho);
        assert_eq!(s.items[0].error_code, None);
        assert!(chon_viec(&mut s, 2).is_some());
    }

    #[test]
    fn doi_cho_chi_giua_cac_muc_dang_cho() {
        let mut s = so(&["xong", "a", "b", "c"]);
        s.items[0].state = Xong;
        assert!(doi_cho(&mut s, "c", true));
        assert_eq!(s.items.iter().map(|m| m.id.as_str()).collect::<Vec<_>>(), ["xong", "a", "c", "b"]);
        assert!(!doi_cho(&mut s, "a", true), "mục chờ đầu tiên không nhảy qua mục đã xong");
        assert!(!doi_cho(&mut s, "b", false));
        assert!(!doi_cho(&mut s, "xong", false), "mục đã xong không đổi chỗ");
    }

    #[test]
    fn thu_lai_ve_cuoi_hang_va_xoa_co_luat() {
        let mut s = so(&["a", "b", "noi"]);
        s.items[2].chain_from = Some("a".into());
        s.items[0].state = Loi;
        s.items[0].error_code = Some("H3_GENERATE_FAILED".into());
        assert_eq!(xoa_muc(&mut s, "a"), Err("QUEUE_HAS_DEPENDENTS"));
        assert!(thu_lai(&mut s, "a"));
        assert_eq!(s.items.last().map(|m| (m.id.as_str(), m.state, m.error_code.clone())), Some(("a", Cho, None)));
        assert!(!thu_lai(&mut s, "b"), "mục đang chờ: thử lại là no-op");
        s.items[0].state = DangChay;
        assert_eq!(xoa_muc(&mut s, "b"), Err("BUSY"));
        assert_eq!(xoa_muc(&mut s, "khong-co"), Ok(()));
        s.items[1].state = DaHuy; // «noi»
        s.items[2].state = Xong; // «a»
        assert_eq!(xoa_muc(&mut s, "a"), Ok(()), "con đã kết thúc thì xoá cha được");
    }

    #[test]
    fn them_muc_co_tran_va_cha_phai_ton_tai() {
        let mut s = SoHangCho::default();
        let mut noi = muc("noi");
        noi.chain_from = Some("khong-co".into());
        assert_eq!(them_muc(&mut s, noi), Err("BAD_CHAIN"));
        // Cảnh nối khác khổ cha ⇒ từ chối (h3 STRETCH khung đầu — khác khổ là méo khung 0).
        them_muc(&mut s, muc("cha")).unwrap();
        let mut lech = muc("lech");
        lech.chain_from = Some("cha".into());
        lech.request.width = 288;
        lech.request.height = 512;
        assert_eq!(them_muc(&mut s, lech), Err("CHAIN_SIZE_MISMATCH"));
        let mut dung = muc("dung");
        dung.chain_from = Some("cha".into());
        assert_eq!(them_muc(&mut s, dung), Ok(()));
        s.items.clear();
        for i in 0..TRAN_MUC {
            them_muc(&mut s, muc(&format!("m{i}"))).unwrap();
        }
        assert_eq!(them_muc(&mut s, muc("thua")), Err("QUEUE_FULL"));
    }

    #[test]
    fn so_ghi_atomic_doc_lai_va_file_hong_duoc_cat() {
        let dir = std::env::temp_dir().join(format!("sky-hangcho-test-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let duong = dir.join("sessions").join(TEN_SO);
        let mut s = so(&["cảnh một — dâu rể", "b"]);
        s.items[1].state = DangChay;
        s.items[1].request_id = Some("g9-1".into());
        // TAY-A9 I3: mục đã xếp mang SỐ BƯỚC đã giải lúc bấm — đổi mặc định sau này không chạm nó.
        s.items[0].request.steps = 6;
        ghi_so(&duong, &s).unwrap();
        let con_tmp: Vec<_> = std::fs::read_dir(duong.parent().unwrap())
            .unwrap()
            .flatten()
            .filter(|e| e.file_name().to_string_lossy().contains(".tmp"))
            .collect();
        assert!(con_tmp.is_empty(), "không để lại file .tmp");
        let (doc, xac) = doc_so(&duong, 50);
        assert_eq!(xac, 1);
        assert_eq!(doc.items[0].request.prompt, "cảnh một — dâu rể");
        assert_eq!(doc.items[0].request.steps, 6, "mục 6 bước đã xếp đọc lại vẫn 6 bước");
        assert_eq!(doc.items[1].state, GianDoan);
        assert_eq!(doc.items[0].snapshot, s.items[0].snapshot);
        // File hỏng ⇒ sổ trống + file cũ được cất, không bị đè.
        std::fs::write(&duong, b"{ khong phai json").unwrap();
        let (trong, _) = doc_so(&duong, 77);
        assert!(trong.items.is_empty());
        assert!(duong.with_extension("hong-77.json").is_file());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn day_wire_dung_chu_host_ts() {
        let mut s = so(&["a"]);
        chay_ke(&mut s, "r1");
        let v = serde_json::to_value(&s).unwrap();
        assert_eq!(v["running"], true);
        assert_eq!(v["items"][0]["state"], "running");
        assert_eq!(v["items"][0]["requestId"], "r1");
        assert_eq!(v["items"][0]["request"]["memoryMode"], "fast");
        assert!(v["items"][0].get("chainFrom").is_none());
        for (tt, chu) in [(Cho, "pending"), (Xong, "done"), (Loi, "failed"), (DaHuy, "cancelled"), (GianDoan, "interrupted")] {
            assert_eq!(serde_json::to_value(tt).unwrap(), chu);
        }
    }

    /* ══════════════════════════════════════════════════════════════════════════════════════
       BÀN THỬ VÒNG THỢ THẬT — `vong_tho` + `cho_viec` chạy trên luồng riêng, chỉ bridge là giả
       (`CanhTho`). Đây là chỗ các luật trên gặp nhau ở NHỊP: khoá sổ, condvar, sổ job của runtime.
       ══════════════════════════════════════════════════════════════════════════════════════ */

    use std::collections::VecDeque;
    use std::sync::atomic::AtomicBool;

    #[derive(Clone, Copy, Debug)]
    enum Kich {
        /// Lượt được nhận, chạy tới khi bàn thử phát kết cục.
        Nhan,
        /// `minimax_generate` từ chối BUSY (lượt tay/phóng to chen đúng khe).
        Busy,
        /// Từ chối SAU khi đã gán lượt (bridge không spawn được, tiền kiểm mux hỏng).
        TuChoiSauGan(&'static str),
        /// Đứng lại TRƯỚC khi có sổ job (khoảnh khám gói model / thư mục xuất) cho tới khi bàn
        /// thử thả — chỗ duy nhất một cú huỷ phải đi đường BIA MỘ (§N6).
        DoiTruocGan,
    }

    #[derive(Default)]
    struct BridgeGia {
        hc: Mutex<Option<Arc<HangCho>>>,
        job: Mutex<Option<String>>,
        ban_tay: AtomicBool,
        dem: AtomicU64,
        kich: Mutex<VecDeque<Kich>>,
        /// (prompt, mode, first_frame) theo đúng thứ tự giao.
        da_giao: Mutex<Vec<(String, String, Option<String>)>>,
        trich_hong: AtomicBool,
        dang_doi_gan: AtomicBool,
        tha_gan: AtomicBool,
    }

    impl CanhTho for BridgeGia {
        fn id_job_song(&self) -> Option<String> {
            self.job.lock().unwrap().clone()
        }
        fn dang_ban(&self) -> bool {
            self.job.lock().unwrap().is_some() || self.ban_tay.load(Ordering::SeqCst)
        }
        fn phat_so(&self, _so: &SoHangCho) {}
        fn trich_khung_cuoi(&self, video: &Path) -> Result<PathBuf, String> {
            if self.trich_hong.load(Ordering::SeqCst) {
                return Err("ffmpeg không đọc được video cha".into());
            }
            Ok(PathBuf::from(format!("{}.khungcuoi.png", video.display())))
        }
        fn giao(&self, request: GenerateAsk, bao: crate::minimax::BaoCoSo<'_>) -> Result<(), LoiModel> {
            let k = self.kich.lock().unwrap().pop_front().unwrap_or(Kich::Nhan);
            if let Kich::Busy = k {
                return Err(LoiModel::moi("BUSY", "lượt tay chen đúng khe"));
            }
            if let Kich::DoiTruocGan = k {
                self.dang_doi_gan.store(true, Ordering::SeqCst);
                while !self.tha_gan.load(Ordering::SeqCst) {
                    std::thread::sleep(Duration::from_millis(1));
                }
            }
            let rid = format!("g{}", self.dem.fetch_add(1, Ordering::SeqCst) + 1);
            self.da_giao.lock().unwrap().push((request.prompt.clone(), request.mode.clone(), request.first_frame.clone()));
            *self.job.lock().unwrap() = Some(rid.clone());
            let huy = bao(&rid, Path::new(&format!("/ra/{rid}.mp4")), "7");
            if let Kich::TuChoiSauGan(ma) = k {
                *self.job.lock().unwrap() = None; // `go_so_va_don` rút sổ job, KHÔNG phát event
                return Err(LoiModel::moi(ma, "bridge không mở được"));
            }
            if huy {
                // Đường thật: bia mộ ⇒ `chot_huy_cung` ⇒ `cancelled` ⇒ `bao_ket_cuc`.
                *self.job.lock().unwrap() = None;
                let hc = self.hc.lock().unwrap().clone().unwrap();
                hc.nhan_ket_cuc(self, &BridgeEvent::Cancelled { request_id: rid });
            }
            Ok(())
        }
        fn nhip_soat(&self) -> Duration {
            Duration::from_millis(5)
        }
        fn han_xac_song(&self) -> Duration {
            Duration::from_millis(40)
        }
    }

    fn dung_ban(s: SoHangCho, kich: &[Kich]) -> (Arc<BridgeGia>, Arc<HangCho>, std::thread::JoinHandle<()>) {
        let bg = Arc::new(BridgeGia::default());
        bg.kich.lock().unwrap().extend(kich.iter().copied());
        let hc = Arc::new(HangCho::default());
        hc.khoa().so = Some(s);
        *bg.hc.lock().unwrap() = Some(Arc::clone(&hc));
        let canh: Arc<dyn CanhTho> = bg.clone();
        let hc2 = Arc::clone(&hc);
        let tho = std::thread::spawn(move || vong_tho(canh, hc2));
        (bg, hc, tho)
    }

    fn cho_toi(ten: &str, f: impl Fn() -> bool) {
        let t = Instant::now();
        while !f() {
            assert!(t.elapsed() < Duration::from_secs(5), "quá 5 s vẫn chưa: {ten}");
            std::thread::sleep(Duration::from_millis(2));
        }
    }

    /// Đợi lượt `rid` sống rồi phát kết cục đúng cách sink làm: rút sổ job TRƯỚC, báo sau.
    fn ket_thuc(bg: &BridgeGia, hc: &HangCho, rid: &str, ev: BridgeEvent) {
        cho_toi(&format!("lượt {rid} bắt đầu"), || bg.id_job_song().as_deref() == Some(rid));
        *bg.job.lock().unwrap() = None;
        hc.nhan_ket_cuc(bg, &ev);
    }

    fn done(rid: &str) -> BridgeEvent {
        BridgeEvent::Done {
            request_id: rid.into(),
            output_path: format!("/ra/{rid}.mp4"),
            width: 512,
            height: 288,
            frames: 22,
            fps: 24,
            seed: 7,
        }
    }

    fn anh(hc: &HangCho) -> SoHangCho {
        hc.khoa().so.clone().unwrap()
    }

    fn dong(hc: &HangCho, tho: std::thread::JoinHandle<()>) {
        hc.dong_cua();
        let t = Instant::now();
        while !tho.is_finished() {
            assert!(t.elapsed() < Duration::from_secs(2), "thợ không về sau dong_cua");
            std::thread::sleep(Duration::from_millis(2));
        }
        tho.join().unwrap();
    }

    /// ĐỐI CHỨNG DƯƠNG CỦA ĐẶC TẢ, trên VÒNG THỢ THẬT: giết bridge giữa mục 2 ⇒ mục 2 hỏng
    /// `BRIDGE_DIED`, cảnh nối của mục 2 hỏng `PARENT_FAILED` (không chạy vào hư không), hàng
    /// đi tiếp mục 3; thứ tự giao đúng thứ tự sổ; không mục nào bị tự chạy lại.
    #[test]
    fn vong_tho_bridge_chet_giua_muc_2_hang_di_tiep() {
        let mut s = so(&["m1", "m2", "noi2", "m3"]);
        s.items[2].chain_from = Some("m2".into());
        let (bg, hc, tho) = dung_ban(s, &[]);
        ket_thuc(&bg, &hc, "g1", done("g1"));
        ket_thuc(&bg, &hc, "g2", BridgeEvent::Error {
            request_id: "g2".into(),
            code: "BRIDGE_DIED".into(),
            message: "EOF".into(),
        });
        ket_thuc(&bg, &hc, "g3", done("g3"));
        cho_toi("m3 xong", || anh(&hc).items[3].state == Xong);
        let a = anh(&hc);
        assert_eq!(trang_thai(&a), vec![Xong, Loi, Loi, Xong]);
        assert_eq!(a.items[1].error_code.as_deref(), Some("BRIDGE_DIED"));
        assert_eq!(a.items[2].error_code.as_deref(), Some(MA_CHA_HONG));
        let giao: Vec<String> = bg.da_giao.lock().unwrap().iter().map(|g| g.0.clone()).collect();
        assert_eq!(giao, ["m1", "m2", "m3"], "đúng thứ tự, mỗi mục MỘT lần, không chạy lại m2");
        std::thread::sleep(Duration::from_millis(30));
        assert_eq!(bg.dem.load(Ordering::SeqCst), 3, "hết việc thì thợ đứng yên");
        dong(&hc, tho);
    }

    #[test]
    fn vong_tho_canh_noi_lay_khung_cuoi_cua_cha_va_busy_khong_tinh_hong() {
        let mut s = so(&["cha", "noi"]);
        s.items[1].chain_from = Some("cha".into());
        let (bg, hc, tho) = dung_ban(s, &[Kich::Busy]);
        ket_thuc(&bg, &hc, "g1", done("g1"));
        ket_thuc(&bg, &hc, "g2", done("g2"));
        cho_toi("cảnh nối xong", || anh(&hc).items[1].state == Xong);
        let giao = bg.da_giao.lock().unwrap().clone();
        assert_eq!(giao[0].0, "cha", "BUSY trả mục về hàng chờ rồi giao lại — không thành hỏng");
        assert_eq!(giao[1], ("noi".to_string(), "i2v".to_string(), Some("/ra/g1.mp4.khungcuoi.png".to_string())));
        let a = anh(&hc);
        assert_eq!(a.items[0].error_code, None);
        assert_eq!(a.items[1].snapshot["firstFrameName"], "g1.mp4.khungcuoi.png");
        dong(&hc, tho);
    }

    #[test]
    fn vong_tho_xac_song_trong_phien_roi_ket_cuc_muon_van_thang() {
        let (bg, hc, tho) = dung_ban(so(&["a", "b"]), &[]);
        cho_toi("a chạy", || bg.id_job_song().as_deref() == Some("g1"));
        // Lượt biến mất khỏi runtime mà KHÔNG có kết cục nào — hàng không được kẹt.
        *bg.job.lock().unwrap() = None;
        cho_toi("a bị kết án mất kết cục", || anh(&hc).items[0].error_code.as_deref() == Some(MA_MAT_KET_CUC));
        cho_toi("b được giao", || bg.id_job_song().as_deref() == Some("g2"));
        // Kết cục thật của a về muộn ⇒ vẫn thắng (§N1).
        hc.nhan_ket_cuc(&*bg, &done("g1"));
        assert_eq!(anh(&hc).items[0].state, Xong);
        ket_thuc(&bg, &hc, "g2", done("g2"));
        cho_toi("b xong", || anh(&hc).items[1].state == Xong);
        dong(&hc, tho);
    }

    #[test]
    fn vong_tho_tam_dung_luot_tay_va_dong_cua() {
        let mut s = so(&["a", "b"]);
        s.running = false;
        let (bg, hc, tho) = dung_ban(s, &[]);
        std::thread::sleep(Duration::from_millis(30));
        assert_eq!(bg.dem.load(Ordering::SeqCst), 0, "hàng tạm dừng thì không giao gì");
        // Lượt TAY đang chạy khi Boss bấm Chạy ⇒ thợ đợi, không chen.
        bg.ban_tay.store(true, Ordering::SeqCst);
        hc.khoa().so.as_mut().unwrap().running = true;
        hc.danh_thuc.notify_all();
        std::thread::sleep(Duration::from_millis(30));
        assert_eq!(bg.dem.load(Ordering::SeqCst), 0, "đang có lượt tay ⇒ thợ đợi");
        bg.ban_tay.store(false, Ordering::SeqCst);
        cho_toi("a chạy sau khi lượt tay xong", || bg.id_job_song().as_deref() == Some("g1"));
        // Tạm dừng giữa lượt: lượt đang chạy đi tới cùng, mục kế KHÔNG bắt đầu.
        hc.khoa().so.as_mut().unwrap().running = false;
        ket_thuc(&bg, &hc, "g1", done("g1"));
        std::thread::sleep(Duration::from_millis(30));
        assert_eq!(bg.dem.load(Ordering::SeqCst), 1);
        assert_eq!(trang_thai(&anh(&hc)), vec![Xong, Cho]);
        dong(&hc, tho);
        // Sau khi đóng cửa: kết cục muộn không còn ghi sổ.
        hc.khoa().so.as_mut().unwrap().items[1].state = DangChay;
        hc.khoa().so.as_mut().unwrap().items[1].request_id = Some("g9".into());
        hc.nhan_ket_cuc(&*bg, &done("g9"));
        assert_eq!(anh(&hc).items[1].state, DangChay, "app đang thoát: sổ nằm lại để lần mở sau là GIÁN ĐOẠN");
    }

    #[test]
    fn vong_tho_tu_choi_sau_gan_luot_trich_khung_hong_va_huy_luot_dang_chay() {
        let mut s = so(&["a", "b", "noi", "c"]);
        s.items[2].chain_from = Some("b".into());
        let (bg, hc, tho) = dung_ban(s, &[Kich::TuChoiSauGan("MUX_MISSING")]);
        bg.trich_hong.store(true, Ordering::SeqCst);
        cho_toi("a hỏng MUX_MISSING", || anh(&hc).items[0].error_code.as_deref() == Some("MUX_MISSING"));
        ket_thuc(&bg, &hc, "g2", done("g2"));
        cho_toi("cảnh nối hỏng vì không trích được khung", || {
            anh(&hc).items[2].error_code.as_deref() == Some(MA_TRICH_KHUNG)
        });
        // Huỷ một lượt đang chạy: đường của nút Dừng (engine xác nhận ⇒ ĐÃ HUỶ, hàng đi tiếp).
        cho_toi("c chạy", || bg.id_job_song().as_deref() == Some("g3"));
        assert_eq!(huy_muc(hc.khoa().so.as_mut().unwrap(), "c", 1), DuongHuyMuc::HuyLuot("g3".into()));
        ket_thuc(&bg, &hc, "g3", BridgeEvent::Cancelled { request_id: "g3".into() });
        cho_toi("c đã huỷ", || anh(&hc).items[3].state == DaHuy);
        assert_eq!(trang_thai(&anh(&hc)), vec![Loi, Xong, Loi, DaHuy]);
        assert_eq!(bg.dem.load(Ordering::SeqCst), 3, "cảnh nối hỏng trích khung không đốt lượt GPU nào");
        dong(&hc, tho);
    }

    /// §N6 trên vòng thợ thật: Boss huỷ mục trong khoảnh nó đã «đang chạy» mà CHƯA có requestId
    /// ⇒ bia mộ; lúc gán lượt thợ thấy bia mộ ⇒ lượt bị huỷ ngay, không đốt GPU; hàng đi tiếp.
    #[test]
    fn vong_tho_bia_mo_truoc_khi_co_request_id() {
        let (bg, hc, tho) = dung_ban(so(&["a", "b"]), &[Kich::DoiTruocGan]);
        cho_toi("a đang được chuẩn bị", || bg.dang_doi_gan.load(Ordering::SeqCst));
        assert_eq!(huy_muc(hc.khoa().so.as_mut().unwrap(), "a", 1), DuongHuyMuc::CamBiaMo);
        bg.tha_gan.store(true, Ordering::SeqCst);
        cho_toi("a đã huỷ", || anh(&hc).items[0].state == DaHuy);
        ket_thuc(&bg, &hc, "g2", done("g2"));
        cho_toi("b xong", || anh(&hc).items[1].state == Xong);
        dong(&hc, tho);
    }

    /* ══════════════════════════════════════════════════════════════════════════════════════
       TAY-E5 CHẶNG 1 (26/09) — BRIDGE GIẢ LÀ MỘT TIẾN TRÌNH THẬT
       Khác `BridgeGia` (giả ở tầng trait): `BridgeManager` THẬT spawn một script sh nói đúng dây
       JSONL, mỗi lượt đẻ một cháu `sleep` (đóng vai ffmpeg mà h3 `posix_spawnp`), và bàn thử GIẾT
       bridge bằng SIGKILL giữa mục 2 (như h3 crash / jetsam). Phần giả duy nhất là sink: bản thu gọn
       của `minimax::sink_su_kien` (gán event không địa chỉ cho job sống, rút sổ job TRƯỚC, báo hàng
       chờ SAU) — bản thật cần `AppHandle`. Không model, không GPU, không sinh gì.
       ══════════════════════════════════════════════════════════════════════════════════════ */

    struct CanhCauThat {
        bm: crate::minimax::bridge::BridgeManager,
        cfg: crate::minimax::bridge::CauHinhBridge,
        job: Arc<Mutex<Option<String>>>,
        sink: crate::minimax::bridge::SuKienSink,
        dem: AtomicU64,
    }

    impl CanhTho for CanhCauThat {
        fn id_job_song(&self) -> Option<String> {
            self.job.lock().unwrap().clone()
        }
        fn dang_ban(&self) -> bool {
            self.job.lock().unwrap().is_some()
        }
        fn phat_so(&self, _so: &SoHangCho) {}
        fn trich_khung_cuoi(&self, _video: &Path) -> Result<PathBuf, String> {
            Err("bàn này không có cảnh nối".into())
        }
        fn giao(&self, r: GenerateAsk, bao: crate::minimax::BaoCoSo<'_>) -> Result<(), LoiModel> {
            use crate::minimax::protocol::{BridgeCmd, BridgeRequest, GenerateParams};
            let rid = format!("g{}", self.dem.fetch_add(1, Ordering::SeqCst) + 1);
            let ra = format!("/ra/{rid}.mp4");
            *self.job.lock().unwrap() = Some(rid.clone());
            let _ = bao(&rid, Path::new(&ra), "7");
            let lenh = BridgeRequest::moi(
                rid,
                BridgeCmd::Generate {
                    model_root: "/gia".into(),
                    prompt: r.prompt,
                    output_path: ra,
                    preview_dir: None,
                    cache: true,
                    params: GenerateParams {
                        width: r.width,
                        height: r.height,
                        frames: r.frames,
                        steps: r.steps,
                        seed: 7,
                        first_frame: None,
                        last_frame: None,
                        references: vec![],
                        denoise_reuse: r.denoise_reuse,
                        dit_layers: r.dit_layers,
                        core_reuse: 1,
                        token_reduction: false,
                        ssd_streaming: false,
                        preview_denoise: false,
                        render_width: 0,
                        render_height: 0,
                    },
                },
            );
            let gui = self.bm.ensure_started(&self.cfg, Arc::clone(&self.sink)).and_then(|_| self.bm.request(&lenh));
            if let Err(e) = gui {
                *self.job.lock().unwrap() = None;
                return Err(e);
            }
            Ok(())
        }
        fn nhip_soat(&self) -> Duration {
            Duration::from_millis(5)
        }
    }

    #[cfg(unix)]
    fn song(pid: i32) -> bool {
        // SAFETY: kill(pid, 0) chỉ hỏi quyền gửi tín hiệu — không gửi gì.
        unsafe { libc::kill(pid, 0) == 0 }
    }

    /// Ba mục, giết bridge THẬT giữa mục 2 ⇒ mục 2 hỏng `BRIDGE_DIED` (thử lại được), mục 3 chạy trên
    /// một bridge MỚI, hết việc thì hàng tự dừng, và sau khi đóng không còn tiến trình nào — kể cả cháu
    /// của bridge đã chết.
    #[cfg(unix)]
    #[test]
    fn e5_bridge_that_bi_giet_giua_muc_2() {
        let dir = std::env::temp_dir().join(format!("sky-e5-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let script = dir.join("bridge-gia.sh");
        std::fs::write(
            &script,
            r#"#!/bin/sh
echo $$ >> bridge.pids
echo '{"v":1,"type":"ready","h3Version":"gia","device":"gia"}'
while IFS= read -r dong; do
  id=$(printf '%s' "$dong" | sed -n 's/^{"v":1,"id":"\([^"]*\)".*/\1/p')
  case "$dong" in
    *'"cmd":"generate"'*)
      sleep 30 >/dev/null 2>&1 &
      echo $! >> chau.pids
      echo "{\"v\":1,\"type\":\"progress\",\"requestId\":\"$id\",\"phase\":\"denoise\",\"completed\":1,\"total\":2}"
      case "$dong" in
        *'"prompt":"treo"'*) wait ;;
        *) kill $! ; wait
           echo "{\"v\":1,\"type\":\"done\",\"requestId\":\"$id\",\"outputPath\":\"/ra/$id.mp4\",\"width\":512,\"height\":288,\"frames\":22,\"fps\":24,\"seed\":7}" ;;
      esac ;;
    *'"cmd":"shutdown"'*) exit 0 ;;
  esac
done
"#,
        )
        .unwrap();
        std::fs::set_permissions(&script, std::os::unix::fs::PermissionsExt::from_mode(0o755)).unwrap();
        let doc_pid = |ten: &str| -> Vec<i32> {
            std::fs::read_to_string(dir.join(ten))
                .unwrap_or_default()
                .lines()
                .filter_map(|l| l.trim().parse().ok())
                .collect()
        };

        let hc = Arc::new(HangCho::default());
        hc.khoa().so = Some(so(&["m1", "treo", "m3"]));
        let job: Arc<Mutex<Option<String>>> = Arc::new(Mutex::new(None));
        let (job_s, hc_s, cam) = (Arc::clone(&job), Arc::clone(&hc), BridgeGia::default());
        let sink: crate::minimax::bridge::SuKienSink = Arc::new(move |ev: BridgeEvent| {
            let ev = match ev {
                BridgeEvent::Error { request_id, code, message } if request_id.is_empty() => BridgeEvent::Error {
                    request_id: job_s.lock().unwrap().clone().unwrap_or_default(),
                    code,
                    message,
                },
                khac => khac,
            };
            if ev.la_ket_cuc() {
                let mut j = job_s.lock().unwrap();
                if j.as_deref() == ev.request_id() {
                    *j = None;
                }
                drop(j);
                hc_s.nhan_ket_cuc(&cam, &ev);
            }
        });
        let canh = Arc::new(CanhCauThat {
            bm: crate::minimax::bridge::BridgeManager::default(),
            cfg: crate::minimax::bridge::CauHinhBridge { binary: script.clone(), cwd: dir.clone(), env: vec![] },
            job: Arc::clone(&job),
            sink,
            dem: AtomicU64::new(0),
        });
        let canh_tho: Arc<dyn CanhTho> = canh.clone();
        let hc2 = Arc::clone(&hc);
        let tho = std::thread::spawn(move || vong_tho(canh_tho, hc2));

        cho_toi("m1 xong", || anh(&hc).items[0].state == Xong);
        cho_toi("mục 2 đang chạy và đã đẻ cháu", || {
            canh.id_job_song().as_deref() == Some("g2") && doc_pid("chau.pids").len() >= 2
        });
        let bridge_dau = doc_pid("bridge.pids")[0];
        // SIGKILL đúng MỘT tiến trình (không cả nhóm) — như một cú crash: cháu mồ côi ở lại.
        assert_eq!(unsafe { libc::kill(bridge_dau, libc::SIGKILL) }, 0);

        cho_toi("m3 xong trên bridge mới", || anh(&hc).items[2].state == Xong);
        let a = anh(&hc);
        assert_eq!(trang_thai(&a), vec![Xong, Loi, Xong]);
        assert_eq!(a.items[1].error_code.as_deref(), Some("BRIDGE_DIED"));
        assert!(!a.running, "hết việc ⇒ hàng tự dừng, mục thêm sau phải bấm Chạy");
        assert_eq!(doc_pid("bridge.pids").len(), 2, "mục 3 chạy trên một bridge MỚI");
        assert_eq!(canh.dem.load(Ordering::SeqCst), 3, "mỗi mục giao đúng MỘT lần, không tự chạy lại mục 2");
        let mut thu = a.clone();
        assert!(thu_lai(&mut thu, "treo"), "mục hỏng vì bridge chết phải thử lại được");

        // Cháu của bridge đã chết phải bị quét NGAY khi reader thấy EOF — không đợi app thoát.
        std::thread::sleep(Duration::from_millis(400));
        let chau_mo_coi: Vec<i32> = doc_pid("chau.pids").into_iter().filter(|p| song(*p)).collect();
        assert!(chau_mo_coi.is_empty(), "cháu mồ côi còn sống sau khi bridge chết: {chau_mo_coi:?}");

        dong(&hc, tho);
        canh.bm.shutdown();
        std::thread::sleep(Duration::from_millis(200));
        let con: Vec<i32> = doc_pid("bridge.pids").into_iter().chain(doc_pid("chau.pids")).filter(|p| song(*p)).collect();
        assert!(con.is_empty(), "còn tiến trình sau khi đóng: {con:?}");
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// Hiệu năng của đường chạm vào sink: ghi sổ 100 mục (trần) — chỉ xảy ra ở kết cục, không
    /// ở nhịp tiến độ. In số đo để ghi chú; ngưỡng rộng (không phải phép đo tốc độ máy).
    #[test]
    fn ghi_so_tran_du_nhanh() {
        let dir = std::env::temp_dir().join(format!("sky-hangcho-do-{}", std::process::id()));
        let duong = dir.join(TEN_SO);
        let s = SoHangCho { version: 1, running: true, items: (0..TRAN_MUC).map(|i| muc(&format!("m{i}"))).collect() };
        let t = Instant::now();
        for _ in 0..20 {
            ghi_so(&duong, &s).unwrap();
        }
        let ms = t.elapsed().as_secs_f64() * 1000.0 / 20.0;
        eprintln!("[do] ghi sổ {TRAN_MUC} mục: {ms:.3} ms/lần, {} byte", std::fs::metadata(&duong).unwrap().len());
        assert!(ms < 50.0);
        let _ = std::fs::remove_dir_all(&dir);
    }
}
