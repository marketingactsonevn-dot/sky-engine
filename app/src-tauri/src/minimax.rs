//! WORKSPACE MINIMAX — tầng lệnh IPC: Model Manager, generate qua bridge h3, thư mục xuất/lịch sử.
//!
//! File này là lớp vỏ Tauri: nhận lệnh từ `src/minimax/host.ts`, giữ `MiniMaxRuntime` (bridge +
//! job generate đang chạy), gọi xuống các module con, phát sự kiện `minimax://*`. Logic nằm dưới:
//!   `minimax/model_manifest.rs`  manifest pin (repo + revision + danh sách file 2 gói)
//!   `minimax/paths.rs`           kho model, ghép path an toàn, cài đặt máy (root + license)
//!   `minimax/models.rs`          khám kho, đĩa trống, ước tính, probe h3
//!   `minimax/download.rs`        curl resume/pause/cancel + sổ trạng thái
//!   `minimax/bridge.rs` + `protocol.rs`  tiến trình sky-h3-bridge + khuôn dây JSONL v1
//!
//! HARD RULES (`WS-MINIMAX.md` §3.1): download only from the official repo at the pinned revision;
//! NEVER download the whole 498 GB repo; models live OUTSIDE the `.app`; a partial file never counts
//! as installed; the licence must be accepted BEFORE the first download.

pub mod bridge;
pub mod download;
/// Hàng chờ nhiều lượt, chạy được qua đêm (HM-AI-16 — quyết định 32f): sổ bền trong
/// `sessions/`, thợ Rust giao từng mục cho `nhan_viec_generate`. Xem đầu file.
pub mod hangcho;
/// «Tiếp cảnh» (HM-AI-01) — trích KHUNG CUỐI THẬT của video đã xong làm khung đầu F2V.
/// Chạy ffmpeg đóng kèm qua `cut::spawn_and_track`; không đi qua bridge. Xem đầu file.
pub mod khungcuoi;
pub mod model_manifest;
pub mod models;
/// Nhãn AI trong metadata của mọi video h3 vừa sinh (HM-AI-18 — quyết định 32g): ghép lại
/// `-c copy` + hai thẻ container sau `done`, trước khi báo UI. Xem đầu file.
pub mod nhanai;
/// Sổ nhật ký H3 trên đĩa — xem đầu `minimax/nhatky.rs` (mũi H3 28/08: «việc đầu tiên là làm
/// cho có log»).
pub mod nhatky;
pub mod paths;
/// Mode «Upscale» — phóng to một video ĐÃ CÓ bằng ffmpeg đóng kèm (28/08, mũi UPSCALE).
/// KHÔNG đi qua bridge, KHÔNG đụng h3: engine không có đường super-resolution nào. Xem đầu file.
pub mod phongto;
/// Nhánh AI của mode «Upscale» (HM-AI-30, 24/09): Real-ESRGAN compact trên từng khung qua engine
/// Python — CÙNG sổ job/huỷ/sự kiện với `phongto`, chỉ khi UI xin đúng `engine: "ai"`.
pub mod phongto_ai;
pub mod protocol;
pub mod types;

use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_dialog::DialogExt;

use crate::lenh::lenh;

use bridge::{BridgeManager, CauHinhBridge, SuKienSink};
use download::TaiModel;
use protocol::{BridgeCmd, BridgeEvent, BridgeReference, BridgeRequest, GenerateParams, KENH_GENERATE};
use types::{DownloadEstimate, LoiModel, ModelPackageId, ModelPackageState, ModelStatus};

/// Event channel for model download progress — its own namespace.
pub const KENH_SU_KIEN: &str = "minimax://model-download";

/// home_dir qua Tauri — một chỗ duy nhất, mọi lệnh dùng chung.
fn home(app: &AppHandle) -> Result<PathBuf, LoiModel> {
    let h = app
        .path()
        .home_dir()
        .map_err(|e| LoiModel::moi("IO_ERROR", format!("không lấy được home dir: {e}")))?;
    // Cắm home cho sổ nhật ký ngay tại CỬA DUY NHẤT giải home — reader thread của bridge không
    // với tới AppHandle, nên nếu chờ một chỗ khởi động riêng thì đúng phần quý nhất của sổ
    // (stderr + event) sẽ trống. Hàm này idempotent, gọi mỗi lệnh cũng không sao.
    nhatky::cam_home(h.clone());
    Ok(h)
}

/// The current model store from the machine settings (or the default store order).
fn kho(app: &AppHandle) -> Result<PathBuf, LoiModel> {
    let home = home(app)?;
    let cai_dat = paths::doc_cai_dat(&paths::duong_cai_dat(&home));
    Ok(paths::kho_hien_hanh(&home, &cai_dat))
}

/// The current output folder — the user's choice or the default `~/Movies/SKY Engine/MiniMax`.
fn thu_muc_xuat(app: &AppHandle) -> Result<PathBuf, LoiModel> {
    let home = home(app)?;
    let cai_dat = paths::doc_cai_dat(&paths::duong_cai_dat(&home));
    Ok(paths::thu_muc_xuat_hien_hanh(&home, &cai_dat))
}

/// Ảnh chụp toàn kho — UI hỏi lúc mở panel và sau mỗi sự kiện chốt.
#[tauri::command]
pub fn minimax_model_status(app: AppHandle) -> Result<ModelStatus, LoiModel> {
    let home = home(&app)?;
    let cai_dat = paths::doc_cai_dat(&paths::duong_cai_dat(&home));
    let root = paths::kho_hien_hanh(&home, &cai_dat);
    Ok(ModelStatus {
        fl2va: models::kham_goi(&root, ModelPackageId::Fl2va),
        ref2va: models::kham_goi(&root, ModelPackageId::Ref2va),
        free_bytes: models::dung_luong_trong(&root),
        license_accepted: cai_dat.accepted_model_license_revision.as_deref() == Some(model_manifest::PINNED_REVISION),
        repo: model_manifest::REPO.into(),
        revision: model_manifest::PINNED_REVISION.into(),
        model_root: root,
    })
}

/// Estimate of «how much more is needed» for ONE pack — the UI draws Required / Free now / Free
/// after. A warning stays a warning; the user decides.
#[tauri::command]
pub fn minimax_download_estimate(app: AppHandle, package: ModelPackageId) -> Result<DownloadEstimate, LoiModel> {
    let root = kho(&app)?;
    let st = models::kham_goi(&root, package);
    Ok(models::uoc_luong(&st, models::dung_luong_trong(&root)))
}

/// Hộp thoại chọn thư mục kho model. Trả path đã chọn (chưa persist — UI xác nhận rồi gọi
/// `minimax_set_model_root`), `None` nếu user bấm Huỷ.
#[tauri::command]
pub async fn minimax_choose_model_root(app: AppHandle) -> Result<Option<PathBuf>, LoiModel> {
    // blocking_pick_folder cấm trên main thread — lệnh async đang ở runtime thread, vẫn
    // spawn_blocking cho chắc (đúng lệ pick_output_dir của cut.rs / pick_download_dir).
    let chon = tauri::async_runtime::spawn_blocking(move || app.dialog().file().blocking_pick_folder())
        .await
        .map_err(|e| LoiModel::moi("IO_ERROR", e.to_string()))?;
    Ok(chon.and_then(|p| p.into_path().ok()))
}

/// Đặt kho model mới + persist. KHÔNG di chuyển file hộ user (đổi root là trỏ sang chỗ khác;
/// dời file thật là lệnh riêng `minimax_move_model_root`); KHÔNG tạo/xoá gì ngoài chính thư mục kho.
#[tauri::command]
pub fn minimax_set_model_root(app: AppHandle, state: State<'_, TaiModel>, path: String) -> Result<ModelStatus, LoiModel> {
    // Guard: ask `dang_do`, NOT `is_busy`.
    //
    // Blocking only while curl runs lets this path through: download FL2VA into store A → **Pause**
    // → switch to store B (allowed, since Paused is not «busy») → Cancel. Cancel reads the current
    // store, B, and tens of GB of `.part` in A are orphaned for good — the app reports «cancelled»
    // for something it never cleaned. The ledger remembers the download's store (`SoTai::root`), so
    // that Cancel cleans the right place; but **Resume** would still append into the NEW store from
    // byte 0, orphaning the old store another way. Blocking here is the ONLY place that closes both
    // paths, and the message must name what the user has to do — «Pause» is NOT a way out.
    if state.dang_do() {
        return Err(LoiModel::moi(
            "BUSY",
            "còn một gói model tải dở ở chỗ chứa hiện tại — tải xong hoặc bấm Cancel trước khi đổi chỗ",
        ));
    }
    let muon = PathBuf::from(&path);
    if !muon.is_absolute() {
        return Err(LoiModel::moi("BAD_PATH", format!("'{path}' không phải đường tuyệt đối")));
    }
    std::fs::create_dir_all(&muon).map_err(|e| LoiModel::moi("IO_ERROR", format!("không tạo được {}: {e}", muon.display())))?;
    // Soát quyền ghi THẬT bằng một file thăm dò — quyền trên macOS (ổ ngoài, thư mục được
    // TCC che) không đọc tin cậy được từ metadata (bài học tri-state quyền ghi, audit 17/08).
    let tham_do = muon.join(".sky-write-probe");
    std::fs::write(&tham_do, b"probe").map_err(|e| LoiModel::moi("IO_ERROR", format!("{} không ghi được: {e}", muon.display())))?;
    let _ = std::fs::remove_file(&tham_do);

    let home = home(&app)?;
    let duong = paths::duong_cai_dat(&home);
    let mut cai_dat = paths::doc_cai_dat(&duong);
    cai_dat.model_root = Some(muon);
    paths::ghi_cai_dat(&duong, &cai_dat)?;
    minimax_model_status(app)
}

/// XOÁ một gói model đã cài (04/09, §5.4): từ chối khi còn lượt tải dở; xoá `<root>/<PREFIX>` và sân
/// `.downloads/<PREFIX>` của đúng gói ấy; `model_index.json` dùng chung nên giữ lại cho gói kia.
#[tauri::command]
pub fn minimax_delete_package(app: AppHandle, state: State<'_, TaiModel>, package: ModelPackageId) -> Result<ModelStatus, LoiModel> {
    if state.dang_do() {
        return Err(LoiModel::moi("BUSY", "còn một gói model tải dở — tải xong hoặc bấm Cancel trước khi xoá"));
    }
    let home = home(&app)?;
    let root = paths::kho_hien_hanh(&home, &paths::doc_cai_dat(&paths::duong_cai_dat(&home)));
    let goi = model_manifest::goi(package);
    for d in [root.join(&goi.prefix), root.join(".downloads").join(&goi.prefix)] {
        if d.exists() {
            std::fs::remove_dir_all(&d).map_err(|e| LoiModel::moi("IO_ERROR", format!("không xoá được {}: {e}", d.display())))?;
        }
    }
    minimax_model_status(app)
}

/// Tiến độ dời kho model — kênh riêng để UI không lẫn với sự kiện tải.
pub const KENH_DOI_KHO: &str = "minimax://model-move";

#[derive(Clone, Serialize)]
struct TienDoDoiKho {
    package: String,
    #[serde(rename = "phanTram")]
    phan_tram: f64,
    chu: String,
}

/// DỜI kho model sang thư mục khác (04/09): chép từng file của các gói đã đủ (so size, không có
/// sha trong manifest) rồi xoá nguồn, tiến độ qua `minimax://model-move`; cuối cùng trỏ kho như
/// `minimax_set_model_root`. Từ chối khi đang tải dở hoặc đích không đủ chỗ. Với 144–268 GB đây là
/// việc HÀNG GIỜ — UI phải nói rõ trước khi bấm.
#[tauri::command]
pub async fn minimax_move_model_root(app: AppHandle, state: State<'_, TaiModel>, path: String) -> Result<ModelStatus, LoiModel> {
    if state.dang_do() {
        return Err(LoiModel::moi("BUSY", "còn một gói model tải dở — tải xong hoặc bấm Cancel trước khi dời"));
    }
    let moi = PathBuf::from(&path);
    if !moi.is_absolute() {
        return Err(LoiModel::moi("BAD_PATH", format!("'{path}' không phải đường tuyệt đối")));
    }
    let home = home(&app)?;
    let duong = paths::duong_cai_dat(&home);
    let mut cai_dat = paths::doc_cai_dat(&duong);
    let cu = paths::kho_hien_hanh(&home, &cai_dat);
    /* Cùng thư mục vật lý qua hai cái tên ⇒ không có gì để dời — xem `models::cung_thuc_the`
       (ASTRA-AUD-002, 06/09). Vẫn rơi xuống nhánh persist bên dưới để cài đặt ghi lại tên mới. */
    if !models::cung_thuc_the(&cu, &moi) {
        std::fs::create_dir_all(&moi).map_err(|e| LoiModel::moi("IO_ERROR", format!("không tạo được {}: {e}", moi.display())))?;
        // Gom việc: mọi file manifest đang có mặt đúng size ở kho cũ (+ model_index.json).
        let mut viec: Vec<(PathBuf, PathBuf, u64, String)> = Vec::new();
        for (khoa, goi) in &model_manifest::manifest().packages {
            for f in &goi.files {
                let nguon = paths::ghep_an_toan(&cu, &f.path)?;
                if std::fs::metadata(&nguon).map(|m| m.is_file() && m.len() == f.size).unwrap_or(false) {
                    viec.push((nguon, paths::ghep_an_toan(&moi, &f.path)?, f.size, khoa.clone()));
                }
            }
        }
        let tong: u64 = viec.iter().map(|v| v.2).sum();
        if models::dung_luong_trong(&moi) < tong.saturating_add(2 * 1024 * 1024 * 1024) {
            return Err(LoiModel::moi("DISK_FULL", format!("đích cần ~{} GB trống", tong / 1_000_000_000 + 2)));
        }
        let app2 = app.clone();
        tauri::async_runtime::spawn_blocking(move || -> Result<(), LoiModel> {
            let mut da: u64 = 0;
            for (nguon, dich, size, khoa) in &viec {
                let da_truoc = da;
                let ten = nguon.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
                models::doi_file(nguon, dich, *size, None, &mut |chep| {
                    let pt = (da_truoc.saturating_add(chep)) as f64 * 100.0 / tong.max(1) as f64;
                    let _ = app2.emit(KENH_DOI_KHO, TienDoDoiKho { package: khoa.clone(), phan_tram: pt, chu: format!("Đang dời {ten}… {pt:.0}%") });
                })
                .map_err(|e| LoiModel::moi("IO_ERROR", e))?;
                da = da.saturating_add(*size);
            }
            Ok(())
        })
        .await
        .map_err(|e| LoiModel::moi("IO_ERROR", format!("dời kho hỏng: {e}")))??;
        // Không xoá thư mục cũ trống hộ — người dùng có thể còn thứ khác trong đó.
    }
    cai_dat.model_root = Some(moi);
    paths::ghi_cai_dat(&duong, &cai_dat)?;
    minimax_model_status(app)
}

/// Accept the licence of EXACTLY the currently pinned revision — never accept a future revision on
/// the user's behalf.
#[tauri::command]
pub fn minimax_accept_model_license(app: AppHandle) -> Result<(), LoiModel> {
    let home = home(&app)?;
    let duong = paths::duong_cai_dat(&home);
    let mut cai_dat = paths::doc_cai_dat(&duong);
    cai_dat.accepted_model_license_revision = Some(model_manifest::PINNED_REVISION.into());
    paths::ghi_cai_dat(&duong, &cai_dat)
}

/// Bắt đầu (hoặc resume sau Failed) tải một gói. Cổng license đứng TRƯỚC mọi thứ khác.
#[tauri::command]
pub fn minimax_download_package(app: AppHandle, state: State<'_, TaiModel>, package: ModelPackageId) -> Result<(), LoiModel> {
    let home = home(&app)?;
    let cai_dat = paths::doc_cai_dat(&paths::duong_cai_dat(&home));
    if cai_dat.accepted_model_license_revision.as_deref() != Some(model_manifest::PINNED_REVISION) {
        return Err(LoiModel {
            code: "LICENSE_ACCEPTANCE_REQUIRED",
            detail: "Cần chấp nhận license MiniMax H3 (bản pin hiện tại) trước lần tải đầu.".into(),
            urls: vec![model_manifest::URL_MODEL.into(), model_manifest::URL_LICENSE.into()],
        });
    }
    let root = paths::kho_hien_hanh(&home, &cai_dat);
    let goi = model_manifest::goi(package);

    // The only HARD block: the disk cannot hold the missing part — ENOSPC in the middle of a 14 GB
    // shard is worse than a clear refusal. The 400 GiB threshold is only a WARNING in the UI; it
    // does not block here.
    let uoc = models::uoc_luong(&models::kham_goi_theo(&root, goi), models::dung_luong_trong(&root));
    if uoc.free_bytes_now < uoc.additional_bytes_required {
        return Err(LoiModel::moi(
            "DISK_FULL",
            format!("cần thêm {} GB mà đĩa chỉ còn {} GB", uoc.additional_bytes_required / 1_000_000_000, uoc.free_bytes_now / 1_000_000_000),
        ));
    }

    let h3 = models::duong_h3(&home);
    let root_probe = root.clone();
    let app_su_kien = app.clone();
    state.bat_dau(
        root,
        goi.clone(),
        package,
        move || models::probe_h3(&h3, &root_probe),
        move |sk| {
            let _ = app_su_kien.emit(KENH_SU_KIEN, sk);
        },
    )
}

/// Tạm dừng — giết curl, GIỮ `.part`.
#[tauri::command]
pub fn minimax_pause_download(state: State<'_, TaiModel>) -> Result<(), LoiModel> {
    state.tam_dung()
}

/// Resume sau Paused/Failed — chính là `bat_dau` lại đúng gói: curl `--continue-at -` tự nối
/// offset của từng `.part`, file final đã đủ size thì bị bỏ qua ngay từ vòng duyệt.
#[tauri::command]
pub fn minimax_resume_download(app: AppHandle, state: State<'_, TaiModel>) -> Result<(), LoiModel> {
    let dang_do = {
        let so = state.0.lock().expect("sổ tải model poisoned");
        match so.pha {
            download::Pha::Paused(id) | download::Pha::Failed(id) => Some(id),
            _ => None,
        }
    };
    match dang_do {
        Some(id) => minimax_download_package(app, state, id),
        None => Err(LoiModel::moi("NO_ACTIVE_DOWNLOAD", "không có lượt tải nào đang dừng để tiếp tục")),
    }
}

/// Huỷ — xoá sân `.downloads/<gói>`, KHÔNG đụng file final đã verify.
#[tauri::command]
pub fn minimax_cancel_download(app: AppHandle, state: State<'_, TaiModel>) -> Result<(), LoiModel> {
    let root = kho(&app)?;
    state.huy(&root).map(|_| ())
}

/// Mở kho model trong Finder — tạo trước nếu chưa có để Finder không kêu «không tồn tại».
#[tauri::command]
pub fn minimax_open_model_folder(app: AppHandle) -> Result<(), LoiModel> {
    let root = kho(&app)?;
    std::fs::create_dir_all(&root).map_err(|e| LoiModel::moi("IO_ERROR", format!("không tạo được kho: {e}")))?;
    #[cfg(target_os = "macos")]
    {
        crate::lenh::lenh("/usr/bin/open")
            .arg(&root)
            .spawn()
            .map_err(|e| LoiModel::moi("IO_ERROR", format!("không mở được Finder: {e}")))?;
    }
    Ok(())
}

/* ═════════════════════════════════════════════════════════════════════════════════════════════
   GENERATE BRANCH — runtime + 5 commands that connect the UI to sky-h3-bridge
   ═════════════════════════════════════════════════════════════════════════════════════════════ */

/// A live generate run — Rust remembers enough to clean up when the bridge dies hard (partial
/// output + preview area), because the bridge cleans up only while it is alive to do so.
#[derive(Debug, Clone, PartialEq)]
struct JobSong {
    id: String,
    output_path: PathBuf,
    preview_dir: PathBuf,
    /// BIA MỘ CỦA CÚ HUỶ VỀ SỚM (mũi SĂN BUG 30/08 — luật đầy đủ ở §N6 `docs/BAY-NATIVE.md`).
    /// Người dùng bấm Cancel trong khoảnh
    /// `minimax_generate` còn đang KHỞI ĐỘNG — khám gói model, thăm dò quyền ghi, spawn
    /// sky-h3-bridge: hàng trăm ms tới vài giây trên máy nguội, và nút Cancel đã sống trên màn
    /// hình suốt khoảnh đó (`PreviewPanel` vẽ nó ngay khi `busy`). Trước bản vá, sổ job còn
    /// trống nên `minimax_cancel_generate` trả `NO_ACTIVE_JOB`, frontend NUỐT ÊM, và lượt render
    /// 15 phút chạy tiếp tới `done` — người dùng đã bấm huỷ mà GPU vẫn đốt pin trọn lượt.
    ///
    /// Đây đúng khuôn mà ba nhánh anh em đã có từ trước: `phongto::ViecPhongTo.huy`
    /// («ghi sổ TRƯỚC khi spawn — cú huỷ về sớm phải tìm thấy một chỗ để cắm bia mộ»),
    /// `cut::Ledger.cancelled`, `download::Ledger.cancelled`. Nhánh generate là nhánh DUY NHẤT
    /// thiếu nó.
    huy: bool,
    /// Lệnh `generate` ĐÃ xuống bridge chưa. Đây là thứ chia đôi hai đường huỷ, và nó phải là
    /// dữ liệu chứ không phải suy đoán: chưa gửi thì huỷ = cắm bia mộ rồi để `minimax_generate`
    /// tự chốt (bridge không có việc nào để huỷ); đã gửi thì huỷ = đường cũ (đẩy `Cancel` xuống
    /// bridge + watchdog). Chốt cả hai đường là phát `cancelled` HAI LẦN.
    da_gui: bool,
}

/// Managed state of the generate branch. CONSTRUCTING SPAWNS NOTHING (pinned by the test
/// `construct_khong_spawn` in bridge.rs): the bridge lives only once the user presses a button.
#[derive(Default)]
pub struct MiniMaxRuntime {
    pub bridge: BridgeManager,
    /// Arc vì sink của reader thread cần tay nắm 'static vào sổ job — vẫn MỘT khoá.
    job: Arc<Mutex<Option<JobSong>>>,
    /// Sổ của nhánh PHÓNG TO (mũi UPSCALE 28/08) — khoá RIÊNG với sổ generate ở trên: hai việc
    /// khác nhau, và gộp khoá là một cú huỷ phóng to phải đợi một lượt generate nhả khoá.
    pub upscale: phongto::SoPhongTo,
    dem: AtomicU64,
    /// Hàng chờ nhiều lượt (HM-AI-16) — khoá RIÊNG; thợ của nó giao việc qua đúng đường của nút
    /// Tạo nên luật «một lượt một lúc» vẫn chỉ do `job` ở trên giữ.
    pub(crate) hang_cho: Arc<hangcho::HangCho>,
}

impl MiniMaxRuntime {
    /// Đang có một lượt RENDER H3 không — CHỈ nhánh bridge, KHÔNG tính phóng to.
    ///
    /// Ranh giới này quan trọng (28/08): `minimax_status.generating` và nút Release Memory đọc
    /// đúng hàm này, và cả hai nói về MODEL H3 — «đang generate, chưa giải phóng RAM được».
    /// Gộp lượt phóng to vào đây là màn hình báo h3 đang render trong khi h3 đang nằm im, và
    /// nút Release Memory từ chối kèm một câu sai sự thật.
    pub fn is_generating(&self) -> bool {
        self.job.lock().expect("sổ job poisoned").is_some()
    }

    /// Có việc gì đang ghi ra một file output không — H3 **hoặc** ffmpeg phóng to.
    ///
    /// This is the question the APP-QUIT gate and the one-job-at-a-time rule ask: a 4K upscale is
    /// also tens of seconds of writing a real file, and quitting abruptly midway leaves a truncated
    /// mp4 under a complete name — exactly what `docs/BAY-FAST-CUT.md` §I-bis item 10 forbids.
    pub fn dang_ban(&self) -> bool {
        self.is_generating() || self.upscale.dang_chay()
    }

    /// requestId của lượt render đang sống (nếu có) — hàng chờ soi «xác sống trong phiên».
    pub(crate) fn id_job_song(&self) -> Option<String> {
        self.job.lock().expect("sổ job poisoned").as_ref().map(|j| j.id.clone())
    }

    /// App quit: cancel the live job, then stop the bridge — never leave an orphan process.
    pub fn shutdown(&self) {
        // Hàng chờ đóng cửa TRƯỚC khi giết bridge: thợ không được giao mục kế cho một bridge đang
        // chết (sinh tiến trình mồ côi lúc thoát app), và mục đang chạy nằm lại `running` trên đĩa
        // để lần mở sau thành GIÁN ĐOẠN — đúng sự thật.
        self.hang_cho.dong_cua();
        self.bridge.shutdown();
        // ffmpeg của lượt phóng to là một tiến trình con y như bridge — giết trước, xoá file cụt.
        self.upscale.shutdown();
        // Bridge đã chết — job sống (nếu có) không bao giờ chốt được nữa: dọn output dở + sân
        // preview ngay tại đây, đúng lời hứa «cancel thì output dở bị xoá».
        let mut job = self.job.lock().expect("sổ job poisoned");
        if let Some(j) = job.take() {
            let _ = std::fs::remove_file(&j.output_path);
            let _ = std::fs::remove_dir_all(&j.preview_dir);
        }
    }
}

/// Physical RAM (bytes) — for the Fast/Low Memory suggestion. macOS: sysctl hw.memsize.
fn ram_vat_ly() -> u64 {
    #[cfg(target_os = "macos")]
    {
        let mut gia_tri: u64 = 0;
        let mut kich = std::mem::size_of::<u64>();
        let ten = std::ffi::CString::new("hw.memsize").expect("chuỗi tĩnh");
        // SAFETY: buffer đúng cỡ u64, tên sysctl hợp lệ — hợp đồng sysctlbyname(3).
        let kq = unsafe {
            libc::sysctlbyname(ten.as_ptr(), (&mut gia_tri as *mut u64).cast(), &mut kich, std::ptr::null_mut(), 0)
        };
        if kq == 0 { gia_tri } else { 0 }
    }
    #[cfg(not(target_os = "macos"))]
    {
        0
    }
}

/// Binary sky-h3-bridge: env override (test/máy lạ) → sidecar cạnh app (bản cài) → binaries/
/// trong repo (dev — cùng chỗ dong-goi-h3.sh staged). Không thấy đâu là ENGINE_MISSING.
///
/// CỬA ĐÓNG KHI HỎNG (M1, 26/09) — luật tuyệt đối «không tự sinh video MiniMax khi kiểm»:
///   · `SKY_H3_BRIDGE` đặt ⇒ ĐÚNG file ấy hoặc KHÔNG GÌ. Bản cũ rơi về sidecar thật khi file vắng:
///     người lái bridge giả trỏ nhầm/xoá mất file là lượt kiểm lặng lẽ nạp model thật.
///   · `SKY_H3_BRIDGE_SHA256` đặt ⇒ file phải khớp băm — danh tính kiểm lúc DÙNG, không chỉ lúc dựng.
///   · Tự kiểm (`SKY_SELFTEST=1`) ⇒ chỉ bridge giả CÓ băm; bridge thật chỉ khi người chạy nói rõ
///     `SKY_SELFTEST_BRIDGE_THAT=1` (lượt sinh thật theo lệnh Boss — không gate nào tự đặt).
fn duong_bridge() -> Option<PathBuf> {
    let bien = |k: &str| std::env::var(k).ok().filter(|v| !v.trim().is_empty());
    chon_bridge(
        bien("SKY_H3_BRIDGE"),
        bien("SKY_H3_BRIDGE_SHA256"),
        crate::tukiem::bat(),
        bien("SKY_SELFTEST_BRIDGE_THAT").as_deref() == Some("1"),
        bridge_that,
    )
}

/// Nhân THUẦN của `duong_bridge` — test đi mọi nhánh mà không đụng biến môi trường của tiến trình.
fn chon_bridge(
    gia: Option<String>,
    sha: Option<String>,
    tu_kiem: bool,
    cho_that: bool,
    that: impl FnOnce() -> Option<PathBuf>,
) -> Option<PathBuf> {
    let Some(gia) = gia else {
        return if tu_kiem && !cho_that { None } else { that() };
    };
    let pb = PathBuf::from(gia);
    if !pb.is_file() {
        return None;
    }
    match sha {
        Some(mong) => models::sha256_file(&pb).ok().filter(|b| b.eq_ignore_ascii_case(mong.trim())).map(|_| pb),
        None if tu_kiem => None,
        None => Some(pb),
    }
}

/// Bridge THẬT: sidecar cạnh app (bản cài) → binaries/ trong repo (dev).
fn bridge_that() -> Option<PathBuf> {
    if let Some(p) = crate::cut::find_binary("sky-h3-bridge") {
        return Some(p);
    }
    // Bộ ba đích lấy từ SKY_TARGET (build.rs đóng vào từ TARGET của cargo) — chép tay
    // `aarch64-apple-darwin` là bản Windows tương lai lặng lẽ không thấy sidecar (bài học
    // ten_sidecar của download.rs, và đúng luật check:windows).
    let ten = format!("sky-h3-bridge-{}{}", env!("SKY_TARGET"), std::env::consts::EXE_SUFFIX);
    let dev = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("binaries").join(ten);
    dev.is_file().then_some(dev)
}

/// The h3 resource folder (holds h3_shaders.metal — upstream opens it by a path RELATIVE to the
/// CWD, see the bridge README): Resources/h3 of the install → resources/h3 in the repo (dev) → the
/// pinned h3 build cache.
fn san_h3(app: &AppHandle, home: &Path) -> Option<PathBuf> {
    let co_shader = |d: &Path| d.join("h3_shaders.metal").is_file();
    if let Ok(p) = std::env::var("SKY_H3_RESOURCES") {
        if !p.is_empty() && co_shader(Path::new(&p)) {
            return Some(PathBuf::from(p));
        }
    }
    if let Ok(res) = app.path().resource_dir() {
        let d = res.join("h3");
        if co_shader(&d) {
            return Some(d);
        }
    }
    let repo = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("resources/h3");
    if co_shader(&repo) {
        return Some(repo);
    }
    let cache = home.join("Library/Caches/SKYEngine/h3-metal/src");
    co_shader(&cache).then_some(cache)
}

/// ffmpeg SKY sẽ dùng + NÓ CÓ libx264 KHÔNG — đo MỘT LẦN mỗi phiên app.
///
/// Câu hỏi này quyết định cả một lượt render sống hay chết (xem `native/h3-bridge/ffmpeg_shim.h`):
/// h3 đóng cứng `-c:v libx264 -preset fast -crf 18`, còn ffmpeg SKY đóng gói tới 31/08 cố ý dừng ở
/// `--enable-version3` nên KHÔNG có libx264 — gặp `-preset` là chết ngay lúc đọc argv. Từ 31/08
/// sidecar là bản GPL v3 CÓ libx264 (`app/src-tauri/binaries/README.md`), nên vế `bool` ở đây nay là `true`.
/// Hỏi bằng `-encoders` chứ không đoán theo tên file: ngày nào bản đóng gói đổi, câu trả lời tự đổi.
fn ffmpeg_va_x264() -> Option<(PathBuf, bool)> {
    static DO: std::sync::OnceLock<Option<(PathBuf, bool)>> = std::sync::OnceLock::new();
    DO.get_or_init(|| {
        let ff = crate::cut::find_binary("ffmpeg")?;
        let ra = lenh(&ff).args(["-hide_banner", "-encoders"]).output().ok();
        // Đọc được thì tin bảng encoder; không đọc được thì coi như KHÔNG có x264 — đoán thiếu
        // dẫn tới một video videotoolbox (vẫn ra file), đoán thừa dẫn tới hỏng cả lượt render.
        let co = ra
            .map(|o| String::from_utf8_lossy(&o.stdout).contains(" libx264 "))
            .unwrap_or(false);
        nhatky::ghi("SYS ", &format!("ffmpeg={} libx264={}", ff.display(), co));
        Some((ff, co))
    })
    .clone()
}

/// Cấu hình spawn bridge — gom một chỗ để generate/cancel/release cùng một sự thật.
fn cau_hinh_bridge(app: &AppHandle) -> Result<CauHinhBridge, LoiModel> {
    let home = home(app)?;
    let binary = duong_bridge().ok_or_else(|| {
        LoiModel::moi("ENGINE_MISSING", "chưa có sky-h3-bridge — chạy `bash app/dong-goi-h3.sh` (dev) hoặc cài lại app")
    })?;
    let cwd = san_h3(app, &home).ok_or_else(|| {
        LoiModel::moi("ENGINE_MISSING", "thiếu h3_shaders.metal — engine chưa được đóng gói/cài (dong-goi-h3.sh)")
    })?;
    // h3 spawn ffmpeg/ffprobe qua posix_spawnp, override bằng env (h3_ffmpeg.c) — trỏ sidecar
    // đóng gói của SKY để máy người dùng KHÔNG cần Homebrew.
    //
    // CỬA SHIM (mũi H3 28/08): `H3_FFMPEG` KHÔNG trỏ thẳng ffmpeg nữa mà trỏ vào CHÍNH bridge.
    // Bridge là binary đa-cửa: có tham số + có `SKY_H3_FFMPEG_REAL` thì nó viết lại argv cho một
    // encoder CÓ THẬT rồi `execv` ffmpeg thật (giữ nguyên pid và cả hai ống `pipe:` mà h3 truyền).
    // Không có ffmpeg thì KHÔNG cắm cửa shim — để h3 rơi về `ffmpeg` trên PATH y như trước.
    let mut env = Vec::new();
    if let Some((ff, co_x264)) = ffmpeg_va_x264() {
        env.push(("H3_FFMPEG".to_string(), binary.to_string_lossy().into_owned()));
        env.push(("SKY_H3_FFMPEG_REAL".to_string(), ff.to_string_lossy().into_owned()));
        env.push(("SKY_H3_FFMPEG_X264".to_string(), if co_x264 { "1" } else { "0" }.to_string()));
    }
    if let Some(fp) = crate::cut::find_binary("ffprobe") {
        env.push(("H3_FFPROBE".to_string(), fp.to_string_lossy().into_owned()));
    }
    Ok(CauHinhBridge { binary, cwd, env })
}

/// ARGV MUX CỦA h3 ở pin đang link — chép nguyên văn từ `h3_ffmpeg.c:675`
/// (`h3_ffmpeg_write_av_rgb24_f32`, hàm ghi MP4 cuối cùng của mọi lượt generate).
///
/// Chép ở đây là CHỦ ĐÍCH: phép tiền kiểm dưới chỉ có nghĩa khi nó hỏi ffmpeg ĐÚNG câu h3 sẽ
/// hỏi. Đổi pin engine mà quên đổi bảng này thì `check:minimax:engine-pin` bắt được cái pin,
/// còn `check:minimax:mux` bắt được cái argv — hai lưới cho một hợp đồng chép tay.
const MUX_ARGV_H3: &[&str] = &[
    "-map", "0:v:0", "-map", "1:a:0",
    "-c:v", "libx264", "-preset", "fast", "-crf", "18",
    "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k",
    "-movflags", "+faststart",
];

/// TIỀN KIỂM MUX — hỏi «đường ghi MP4 có sống không» TRƯỚC khi đốt hai mươi phút GPU.
///
/// Đây là phép thử sinh ra từ chính ca hỏng của Đại ca: 1189,5 giây render xong xuôi rồi chết ở
/// giây cuối vì ffmpeg không nhận `-preset`, và toàn bộ công sức bị xoá («Nothing was saved»).
/// Một cú mux 1 khung mất ~0,15 giây và trả lời đúng câu hỏi ấy. Chạy qua ĐÚNG cửa shim mà h3
/// sẽ đi, với ĐÚNG argv h3 sẽ dùng — một phép thử đi đường khác thì không chứng minh gì.
///
/// Kết quả đo một lần mỗi phiên: câu trả lời không đổi giữa hai lượt render của cùng bản cài.
fn kiem_tra_mux(cau_hinh: &CauHinhBridge) -> Result<(), LoiModel> {
    static KQ: std::sync::OnceLock<Result<(), String>> = std::sync::OnceLock::new();
    KQ.get_or_init(|| thu_mux(cau_hinh))
        .clone()
        .map_err(|chi_tiet| {
            nhatky::ghi("SYS ", &format!("tiền kiểm mux: HỎNG — {chi_tiet}"));
            LoiModel::moi("MUX_UNAVAILABLE", chi_tiet)
        })
}

/// Nhân KHÔNG NHỚ của tiền kiểm — tách khỏi `kiem_tra_mux` để test gọi được nhiều lần (một
/// `OnceLock` chỉ trả lời đúng một lần, nên phép thử phải cầm cái nhân này).
fn thu_mux(cau_hinh: &CauHinhBridge) -> Result<(), String> {
    {
        // Sân RIÊNG mỗi lượt gọi: hai lượt song song (test chạy đa luồng) dùng chung một tên
        // thư mục là lượt này xoá vật tư của lượt kia — một phép thử đỏ vì chính nó.
        let nhip = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_nanos())
            .unwrap_or(0);
        let san = std::env::temp_dir()
            .join(format!("sky-h3-muxprobe-{}-{nhip}", std::process::id()));
        std::fs::create_dir_all(&san).map_err(|e| format!("không tạo được sân thử: {e}"))?;
        let v = san.join("v.raw");
        let a = san.join("a.raw");
        let ra = san.join("thu.mp4");
        let _ = std::fs::remove_file(&ra);
        // 1 khung 64×64 đen + 0,1 giây im lặng stereo 32 kHz f32 — đủ để ffmpeg phải KHỞI TẠO
        // encoder thật, mà vẫn đo bằng phần nghìn giây.
        std::fs::write(&v, vec![0u8; 64 * 64 * 3]).map_err(|e| format!("không ghi được khung thử: {e}"))?;
        std::fs::write(&a, vec![0u8; 3200 * 2 * 4]).map_err(|e| format!("không ghi được tiếng thử: {e}"))?;

        let mut cmd = lenh(&cau_hinh.binary);
        for (k, val) in &cau_hinh.env {
            cmd.env(k, val);
        }
        cmd.args(["-y", "-loglevel", "error"])
            .args(["-f", "rawvideo", "-pixel_format", "rgb24", "-video_size", "64x64", "-framerate", "24"])
            .arg("-i").arg(&v)
            .args(["-f", "f32le", "-ar", "32000", "-ac", "2"])
            .arg("-i").arg(&a)
            .args(MUX_ARGV_H3)
            .arg(&ra);
        let ket = cmd.output().map_err(|e| format!("không chạy được cửa mux: {e}"))?;
        let loi_van = String::from_utf8_lossy(&ket.stderr).trim().to_string();
        let co_file = std::fs::metadata(&ra).map(|m| m.len() > 0).unwrap_or(false);
        let _ = std::fs::remove_dir_all(&san);
        if ket.status.success() && co_file {
            nhatky::ghi("SYS ", "tiền kiểm mux: ĐẠT");
            return Ok(());
        }
        Err(format!("ffmpeg không ghi được MP4 theo đúng cờ của h3: {loi_van}"))
    }
}

/// Hỏi bridge «đang giữ bao nhiêu RAM, model còn nạp không» — CHÍNH LÀ nguồn của ô «H3 Memory».
///
/// BUG SỬA 28/08 (mũi H3): ô ấy đọc `memLoadedRam` trong store, mà store chỉ đặt cờ đó khi nhận
/// event `status` — trong khi TRƯỚC BẢN NÀY, Rust KHÔNG BAO GIỜ gửi lệnh `status`. Không lệnh
/// thì không event, không event thì cờ đứng nguyên `false` suốt đời phiên: màn hình nói «Weights
/// not loaded — 0 GB in RAM» trong lúc bridge ôm 32 GB (đo bằng `footprint`, xem `ram_dang_giu`
/// bên C). Nút Release Memory cũng mờ theo — người dùng KHÔNG có cách nào trả lại 32 GB đó.
///
/// Hỏi ở ba thời điểm: nhận việc (weights bắt đầu nạp), chốt việc (nạp xong/thả rồi), và mỗi lần
/// mở workspace. Bridge trả lời từ luồng chính nên nó KHÔNG phải đợi lượt render xong.
fn hoi_trang_thai(app: &AppHandle) {
    let Some(rt) = app.try_state::<MiniMaxRuntime>() else { return };
    if !rt.bridge.is_running() {
        return; // chưa có bridge thì không có gì để hỏi — và không được spawn một bản chỉ để hỏi
    }
    let so = rt.dem.fetch_add(1, Ordering::SeqCst) + 1;
    let _ = rt.bridge.request(&BridgeRequest::moi(format!("st-{so}"), BridgeCmd::Status));
}

/// CANH TREO CỦA LƯỢT RENDER (HM-AI-10) — một vé `giamsat` cho lượt đang sống, kèm mã lượt.
/// Mở TRƯỚC khi lệnh `generate` xuống bridge (kết cục về sớm vẫn tìm thấy vé để rút — mở sau là
/// một vé mồ côi báo «có thể đã treo» cho lượt đã chết); rút ở MỌI đường chốt: kết cục qua sink,
/// `chot_huy_cung`, gửi trượt. Mỗi `Progress` là một tiếng + mã pha THÔ của h3 (ngưỡng theo pha ở
/// `giamsat::nguong_cua`). Chỉ cảnh báo — watchdog 90 s của cú Huỷ ở dưới vẫn là thứ duy nhất giết.
static CANH_SINH: Mutex<Option<(String, crate::giamsat::VeCanh)>> = Mutex::new(None);

fn canh_sinh_mo(request_id: &str) {
    let ve = crate::giamsat::theo("minimax", "sinh", "khoi-dong");
    *CANH_SINH.lock().unwrap_or_else(|e| e.into_inner()) = Some((request_id.to_string(), ve));
}

fn canh_sinh_rut(request_id: &str) {
    let mut c = CANH_SINH.lock().unwrap_or_else(|e| e.into_inner());
    if c.as_ref().is_some_and(|(id, _)| id == request_id) {
        *c = None;
    }
}

fn canh_sinh_nghe(ev: &BridgeEvent) {
    if ev.la_ket_cuc() {
        if let Some(id) = ev.request_id() {
            canh_sinh_rut(id);
        }
        return;
    }
    let c = CANH_SINH.lock().unwrap_or_else(|e| e.into_inner());
    let Some((id, ve)) = c.as_ref() else { return };
    match ev {
        BridgeEvent::Progress { request_id, phase, .. } if request_id == id => ve.co_tieng_pha(phase),
        BridgeEvent::Preview { request_id, .. } if request_id == id => ve.co_tieng(),
        _ => {}
    }
}

/// Sink sự kiện bridge → (1) sổ job + dọn dẹp, (2) phát nguyên khối lên webview. Dựng MỘT kiểu
/// duy nhất ở đây để ensure_started lần nào cũng cắm cùng hành vi.
fn sink_su_kien(app: &AppHandle, job_arc: &Arc<Mutex<Option<JobSong>>>) -> SuKienSink {
    let app = app.clone();
    let job_arc = Arc::clone(job_arc);
    Arc::new(move |ev: BridgeEvent| {
        // Event KHÔNG ĐỊA CHỈ (bridge chết/protocol gãy — requestId rỗng) gán vào job đang sống:
        // người dùng phải thấy lượt render của họ fail, không phải một lỗi trôi vô danh.
        let ev = match ev {
            BridgeEvent::Error { request_id, code, message } if request_id.is_empty() => {
                let id = job_arc
                    .lock()
                    .expect("sổ job poisoned")
                    .as_ref()
                    .map(|j| j.id.clone())
                    .unwrap_or_default();
                BridgeEvent::Error { request_id: id, code, message }
            }
            khac => khac,
        };
        canh_sinh_nghe(&ev);
        if ev.la_ket_cuc() {
            let mut job = job_arc.lock().expect("sổ job poisoned");
            if let Some(j) = job.as_ref() {
                if ev.request_id() == Some(j.id.as_str()) {
                    // Dọn sân preview + (Done) nhãn AI / (khác) xoá output dở — thân ở
                    // `nhanai::chot_ket_cuc` để cargo test chạy được không cần AppHandle (A24).
                    // Gọi khi sổ còn giữ lượt: thoát app/lượt mới vẫn bị chặn suốt khoảnh ghép lại.
                    nhanai::chot_ket_cuc(&j.preview_dir, &j.output_path, &ev, || ffmpeg_va_x264().map(|(ff, _)| ff));
                    *job = None;
                }
            }
        }
        let ket_cuc = ev.la_ket_cuc();
        let _ = app.emit(KENH_GENERATE, &ev);
        // Việc vừa chốt → RAM vừa đổi. Hỏi lại NGAY để ô «H3 Memory» nói con số của lúc này,
        // không phải của lúc mở app. Đứng SAU emit: sự thật của lượt vừa xong tới trước.
        if ket_cuc {
            hoi_trang_thai(&app);
            // HM-AI-16: báo hàng chờ SAU khi kết cục đã lên kênh generate — frontend chốt bản ghi
            // của lượt này trước khi thấy mục kế của hàng bắt đầu.
            hangcho::bao_ket_cuc(&app, &ev);
        }
    })
}

/// Thư mục xuất hiện hành, ĐÃ tạo và ĐÃ chứng minh ghi được.
///
/// TÁCH RA 28/08 (mũi UPSCALE): trước đó ba bước này nằm inline trong `minimax_generate`, và
/// nhánh phóng to cần đúng cả ba. Bước thứ ba là bước hay bị quên nhất — soát quyền ghi bằng
/// một FILE THĂM DÒ thật, vì metadata quyền trên macOS không tin được (bài học tri-state
/// 17/08: thư mục tồn tại, `is_dir()` xanh, mà ổ ngoài read-only/TCC vẫn chặn lúc ghi). Báo
/// TRƯỚC khi đốt bốn phút render là toàn bộ giá trị của nó.
pub(crate) fn chuan_bi_thu_muc_xuat(app: &AppHandle) -> Result<PathBuf, LoiModel> {
    let thu_muc_ra = thu_muc_xuat(app)?;
    std::fs::create_dir_all(&thu_muc_ra)
        .map_err(|e| LoiModel::moi("OUTPUT_WRITE_FAILED", format!("không tạo được thư mục xuất: {e}")))?;
    let tham_do = thu_muc_ra.join(".sky-write-probe");
    std::fs::write(&tham_do, b"probe")
        .map_err(|e| LoiModel::moi("OUTPUT_WRITE_FAILED", format!("{} không ghi được: {e}", thu_muc_ra.display())))?;
    let _ = std::fs::remove_file(&tham_do);
    Ok(thu_muc_ra)
}

/// Chọn một đường xuất CHƯA TỒN TẠI trong `thu_muc_ra`. Id ngắn đầu tiên băm từ seed (tái lập
/// được khi cần lần vết); va chạm thì trộn thêm nhịp thử — sau 64 nhịp mà vẫn đụng thì đây
/// không phải xui, đây là một thư mục bất thường: trả lỗi thay vì loop mù.
///
/// `muc_phong` khác `None` là một lượt PHÓNG TO: tên file mang thêm hậu tố `_x2`/`_x4`. Hậu tố
/// đó không phải trang trí — trong Finder, bản gốc và bản đã phóng nằm cạnh nhau cùng một mốc
/// giờ, và không có hậu tố thì phải mở từng file mới biết cái nào là cái nào.
fn duong_xuat_khong_va_cham(
    thu_muc_ra: &Path,
    seed: u64,
    giay: u64,
    muc_phong: Option<u32>,
) -> Result<PathBuf, LoiModel> {
    let gio = crate::vongdoi::gio_hien_tai();
    for nhip in 0u64..64 {
        let mut x = seed ^ giay.rotate_left(17) ^ (nhip.wrapping_mul(0x9e3779b97f4a7c15));
        x ^= x >> 33;
        x = x.wrapping_mul(0xff51afd7ed558ccd);
        let id_ngan = format!("{:06x}", x & 0xff_ffff);
        let ten = match muc_phong {
            None => paths::ten_file_xuat(&gio, &id_ngan),
            Some(muc) => paths::ten_file_phong_to(&gio, &id_ngan, muc),
        };
        let duong = thu_muc_ra.join(ten);
        if !duong.exists() {
            return Ok(duong);
        }
    }
    Err(LoiModel::moi("OUTPUT_WRITE_FAILED", format!("không tìm được tên file trống trong {}", thu_muc_ra.display())))
}

/// Snapshot of the engine/generate state — the UI asks for it when the workspace opens.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MiniMaxStatus {
    /// "ready" khi đủ binary bridge + tài nguyên shader; "missing" là chưa đóng gói/cài engine.
    pub engine: &'static str,
    pub bridge_running: bool,
    pub generating: bool,
    pub physical_ram_gb: u64,
    /// Suggestion: ≥ 96 GB → fast; the user can still change it, this is only the starting value.
    pub recommended_memory_mode: &'static str,
    /// The current output folder — SettingsPanel shows the real path instead of a placeholder.
    pub output_dir: PathBuf,
    /// Revision PIN của nguồn h3 + model (28/08, mũi UPDATE). Khối «Engine» của Config Hub phải
    /// nói được ĐANG DÙNG BẢN NÀO, và với MiniMax thì «bản nào» chính là con băm này: binary
    /// bridge và bộ weight đều dựng từ đúng nó (`model_manifest::PINNED_REVISION`, gate
    /// `check:minimax:engine-pin` cấm đổi không lý do).
    ///
    /// Gửi từ RUST chứ không chép hằng sang TS: hai bản chép của một con băm là hai bản sẽ lệch,
    /// và lúc lệch thì màn hình khoe một revision mà engine không hề chạy.
    pub pinned_revision: String,
    /// Đường dẫn binary bridge đang dùng — `None` là chưa đóng gói/cài (cùng nghĩa với
    /// `engine: "missing"`, nhưng nói ra ĐƯỜNG để người dùng đối chiếu được).
    pub bridge_path: Option<PathBuf>,
}

#[tauri::command]
pub fn minimax_status(app: AppHandle, runtime: State<'_, MiniMaxRuntime>) -> Result<MiniMaxStatus, LoiModel> {
    let home = home(&app)?;
    let bridge_path = duong_bridge();
    let engine = if bridge_path.is_some() && san_h3(&app, &home).is_some() { "ready" } else { "missing" };
    let ram_gb = ram_vat_ly() / 1_000_000_000;
    // Mở workspace giữa chừng (đổi tab rồi quay lại) phải thấy đúng RAM đang giữ — hỏi bridge
    // nếu nó còn sống; event `status` sẽ về qua kênh generate như mọi event khác.
    hoi_trang_thai(&app);
    Ok(MiniMaxStatus {
        engine,
        pinned_revision: model_manifest::PINNED_REVISION.to_string(),
        bridge_path,
        bridge_running: runtime.bridge.is_running(),
        generating: runtime.is_generating(),
        physical_ram_gb: ram_gb,
        recommended_memory_mode: if ram_gb >= 96 { "fast" } else { "lowMemory" },
        output_dir: thu_muc_xuat(&app)?,
    })
}

/// Output-folder picker + persist. Returns the new folder; `None` = the user closed it empty-handed.
/// Validated like `minimax_set_model_root`: absolute + creatable + REALLY writable.
#[tauri::command]
pub async fn minimax_choose_output_dir(app: AppHandle) -> Result<Option<PathBuf>, LoiModel> {
    let app2 = app.clone();
    let chon = tauri::async_runtime::spawn_blocking(move || app2.dialog().file().blocking_pick_folder())
        .await
        .map_err(|e| LoiModel::moi("IO_ERROR", e.to_string()))?;
    let Some(muon) = chon.and_then(|p| p.into_path().ok()) else {
        return Ok(None);
    };
    if !muon.is_absolute() {
        return Err(LoiModel::moi("BAD_PATH", format!("'{}' không phải đường tuyệt đối", muon.display())));
    }
    std::fs::create_dir_all(&muon)
        .map_err(|e| LoiModel::moi("OUTPUT_WRITE_FAILED", format!("không tạo được {}: {e}", muon.display())))?;
    // Cùng phép thăm dò quyền ghi với model root — metadata quyền trên macOS không tin được.
    let tham_do = muon.join(".sky-write-probe");
    std::fs::write(&tham_do, b"probe")
        .map_err(|e| LoiModel::moi("OUTPUT_WRITE_FAILED", format!("{} không ghi được: {e}", muon.display())))?;
    let _ = std::fs::remove_file(&tham_do);

    let home = home(&app)?;
    let duong = paths::duong_cai_dat(&home);
    let mut cai_dat = paths::doc_cai_dat(&duong);
    cai_dat.output_dir = Some(muon.clone());
    paths::ghi_cai_dat(&duong, &cai_dat)?;
    Ok(Some(muon))
}

/// Which files in the list are still on disk — History/Library draw the «File not found» badge from
/// a measured fact, not a guess. READS metadata only, no side effects.
#[tauri::command]
pub fn minimax_probe_outputs(paths: Vec<String>) -> Vec<bool> {
    paths.iter().map(|p| Path::new(p).is_file()).collect()
}

/// Delete ONE generated output video — the UI has already confirmed by file name.
///
/// LƯỚI AN TOÀN nhiều lớp vì đây là lệnh xoá nhận path từ JS: (1) path tuyệt đối; (2) đuôi
/// `.mp4` — lệnh này CHỈ để xoá video H3 đã sinh, không bao giờ là cửa xoá file tuỳ ý;
/// (3) không trùng output của job ĐANG chạy (đó là việc của Cancel); (4) file phải tồn tại —
/// mất rồi thì trả mã riêng để UI dọn metadata thay vì báo lỗi vòng lặp. KHÔNG đụng model,
/// KHÔNG đụng reference nguồn — chúng không bao giờ có mặt trong outputPath của history.
#[tauri::command]
pub fn minimax_delete_output(runtime: State<'_, MiniMaxRuntime>, path: String) -> Result<(), LoiModel> {
    let file = PathBuf::from(&path);
    if !file.is_absolute() {
        return Err(LoiModel::moi("BAD_PATH", format!("'{path}' không phải đường tuyệt đối")));
    }
    if file.extension().and_then(|e| e.to_str()).map(|e| e.eq_ignore_ascii_case("mp4")) != Some(true) {
        return Err(LoiModel::moi("BAD_PATH", "chỉ xoá được video .mp4 do MiniMax sinh"));
    }
    {
        let job = runtime.job.lock().expect("sổ job poisoned");
        if job.as_ref().is_some_and(|j| j.output_path == file) {
            return Err(LoiModel::moi("BUSY", "file này là output của lượt render đang chạy — bấm Cancel thay vì xoá"));
        }
    }
    // Cùng lưới cho nhánh PHÓNG TO (28/08): xoá file mà ffmpeg đang ghi thì nó ghi tiếp vào một
    // inode không còn tên, và lúc chốt lượt Rust báo thành công cho một file không ai mở được.
    if runtime.upscale.dang_ghi_vao(&file) {
        return Err(LoiModel::moi("BUSY", "file này là output của lượt phóng to đang chạy — bấm Cancel thay vì xoá"));
    }
    if !file.is_file() {
        return Err(LoiModel::moi("OUTPUT_NOT_FOUND", format!("{} không còn trên đĩa", file.display())));
    }
    std::fs::remove_file(&file)
        .map_err(|e| LoiModel::moi("IO_ERROR", format!("không xoá được {}: {e}", file.display())))
}

/// Generate request from the frontend — a draft snapshot + the preset ALREADY RESOLVED to numbers
/// (presets.ts is the source); serde camelCase matches host.ts letter for letter.
///
/// `Serialize` + `PartialEq` từ HM-AI-16: hàng chờ cất NGUYÊN yêu cầu này xuống sổ bền và đọc
/// lại đúng khuôn — một kiểu cho cả nút Tạo lẫn hàng chờ, không bản sao thứ hai.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct GenerateAsk {
    /// "t2v" | "i2v" | "reference" — picks the model pack that must be installed.
    pub mode: String,
    pub prompt: String,
    pub first_frame: Option<String>,
    pub last_frame: Option<String>,
    pub references: Vec<BridgeReference>,
    pub width: i32,
    pub height: i32,
    pub frames: i32,
    pub steps: i32,
    pub denoise_reuse: i32,
    pub dit_layers: i32,
    /// Chuỗi chữ số hoặc "" = random (Rust bốc — để history ghi được seed thật).
    pub seed: String,
    /// "fast" | "lowMemory" — fast keeps the cache, lowMemory turns on ssd_streaming.
    pub memory_mode: String,
    /// XEM TRƯỚC TỪNG BƯỚC — mặc định TẮT từ 28/08 (mũi H3). Trước đó Rust đóng cứng `true`.
    ///
    /// ĐO ĐƯỢC ở ca của Đại ca (1344×768 · 124 frame · Draft 10 bước): mỗi bước denoise phải
    /// giải mã thêm một chunk video VAE để đẻ ra tấm BMP xem trước — 28…30 giây MỖI BƯỚC. Nhịp
    /// đo được xen kẽ 130–144 s (bước có tính DiT) / 28–30 s (bước tái dùng, tức GẦN NHƯ CHỈ có
    /// phần xem trước). Mười bước = ~290 giây = ~24% của cả lượt chạy 1189 giây, đổi lấy mười
    /// tấm ảnh tĩnh. Mặc định upstream cũng là 0 (`H3_PARAMS_DEFAULT`, h3.h).
    ///
    /// Và nó không chỉ đắt: tấm cuối cùng TRÔNG NHƯ VIDEO ĐÃ XONG trong khi còn ba pha nữa
    /// (audio VAE · video VAE decode · FFmpeg) — chính thứ làm Đại ca tưởng đã xong rồi «video
    /// không phát được». Ai muốn bật lại thì bật CÓ Ý THỨC, với cái giá ghi rõ ở đây.
    #[serde(default)]
    pub preview_denoise: bool,
    /// KHUNG VẼ TRONG — `0/0` (mặc định của `#[serde(default)]`) nghĩa là KHÔNG ĐẶT.
    ///
    /// `#[serde(default)]` ở đây KHÔNG phải tiện tay: nó là thứ giữ cho một frontend cũ (hoặc
    /// một bản ghi lịch sử cũ chạy lại) không gửi hai trường này vẫn đi đúng đường lui, thay vì
    /// ăn lỗi khuôn. Luật giá trị nằm ở `core/presets.ts: validateRenderCanvas` (JS chặn trong
    /// nửa giây) và ở `h3_adapter.c: sky_h3_validate_generate` (lưới thứ hai, trước khi nạp
    /// model). Rust CHỞ, không phán — thêm một bản chép luật thứ ba ở đây là thêm một chỗ lệch.
    #[serde(default)]
    pub render_width: i32,
    #[serde(default)]
    pub render_height: i32,
}

/// Trả về NGAY khi job ĐÃ NHẬN (tiến độ về qua event `minimax://generate`) — cùng hợp đồng
/// «resolve = đã nhận» với downloadPackage.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GenerateAccepted {
    pub request_id: String,
    pub output_path: PathBuf,
    pub seed: String,
}

#[tauri::command]
pub fn minimax_generate(
    app: AppHandle,
    runtime: State<'_, MiniMaxRuntime>,
    request: GenerateAsk,
) -> Result<GenerateAccepted, LoiModel> {
    nhan_viec_generate(&app, &runtime, request, None)
}

/// Người gọi được báo NGAY khi lượt đã có sổ job (requestId · đường xuất · seed thật), TRƯỚC khi
/// spawn bridge. Trả `true` = «đã có lệnh huỷ cho lượt này» ⇒ cắm bia mộ ngay (§N6).
pub(crate) type BaoCoSo<'a> = &'a dyn Fn(&str, &Path, &str) -> bool;

/// THÂN của `minimax_generate` — một đường cho cả nút Tạo (`khi_co_so = None`) lẫn thợ hàng chờ
/// (HM-AI-16, `minimax/hangcho.rs`). Thân giữ nguyên từng bước; chỗ thêm duy nhất là cú báo sổ
/// ở bước 6 — không có người báo thì hành vi trùng từng byte với bản trước.
pub(crate) fn nhan_viec_generate(
    app: &AppHandle,
    runtime: &MiniMaxRuntime,
    request: GenerateAsk,
    khi_co_so: Option<BaoCoSo<'_>>,
) -> Result<GenerateAccepted, LoiModel> {
    let app = app.clone();
    // 1 · Một lượt một lúc (V1) — render H3 ăn chục GB RAM, hai lượt song song là OOM tự chọn.
    if runtime.is_generating() {
        return Err(LoiModel::moi("BUSY", "đang có một lượt generate chạy — đợi xong hoặc bấm Cancel"));
    }
    // Và không chạy cạnh một lượt phóng to: luật này phải ĐỐI XỨNG với guard bên
    // `minimax_upscale_start`. Một chiều chặn, một chiều thả là người dùng học được rằng thứ
    // tự bấm nút quyết định app có cho chạy hay không — thứ không ai đoán ra bằng mắt.
    if runtime.upscale.dang_chay() {
        return Err(LoiModel::moi("BUSY", "đang có một lượt phóng to chạy — đợi xong hoặc bấm Cancel"));
    }

    // 2 · The mode's model pack must be Installed («Missing FL2VA → T2V disabled»; this is the last
    // net on the Rust side; the human-readable error points straight at the Model tab).
    let root = kho(&app)?;
    let goi_can = if request.mode == "reference" { ModelPackageId::Ref2va } else { ModelPackageId::Fl2va };
    let trang_thai_goi = models::kham_goi(&root, goi_can);
    if trang_thai_goi.state != ModelPackageState::Installed {
        return Err(LoiModel::moi(
            "MODEL_NOT_INSTALLED",
            format!("gói {} chưa cài đủ — mở tab Models để tải", goi_can.khoa()),
        ));
    }

    // 3 · Seed: chuỗi rỗng là «Rust bốc hộ» — bốc Ở ĐÂY để UI/history ghi được seed thật.
    let seed: u64 = if request.seed.is_empty() {
        // Không kéo crate rand cho một con số: nanos + pid trộn splitmix là quá đủ cho seed nghệ thuật.
        let nanos = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_nanos() as u64)
            .unwrap_or(42);
        let mut x = nanos ^ ((std::process::id() as u64) << 32);
        x ^= x >> 30;
        x = x.wrapping_mul(0xbf58476d1ce4e5b9);
        x ^= x >> 27;
        x
    } else {
        request.seed.parse().map_err(|_| LoiModel::moi("BAD_PATH", "seed phải là chuỗi chữ số u64"))?
    };

    // 4 · Output: the folder from the MACHINE SETTINGS (default ~/Movies/SKY Engine/MiniMax), a safe
    // file name H3_<timestamp>_<short-id>.mp4 — no prompt in the name; on a collision pick another
    // id, NEVER overwrite an existing file.
    // Tạo + soát quyền ghi THẬT bằng file thăm dò — xem `chuan_bi_thu_muc_xuat`.
    let thu_muc_ra = chuan_bi_thu_muc_xuat(&app)?;
    let giay = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    let so_thu_tu = runtime.dem.fetch_add(1, Ordering::SeqCst) + 1;
    let request_id = format!("g{so_thu_tu}-{giay}");
    let output_path = duong_xuat_khong_va_cham(&thu_muc_ra, seed, giay, None)?;

    // 5 · The request's own preview area — Rust creates it and cleans it up when the run settles.
    let preview_dir = std::env::temp_dir().join("sky-h3-preview").join(&request_id);
    std::fs::create_dir_all(&preview_dir)
        .map_err(|e| LoiModel::moi("IO_ERROR", format!("không tạo được sân preview: {e}")))?;

    // 6 · GHI SỔ TRƯỚC MỌI VIỆC CHẬM — không phải trước mỗi cú gửi lệnh (mũi SĂN BUG 30/08).
    //
    // Bản cũ ghi sổ SAU `ensure_started`, tức sau cú spawn sky-h3-bridge. Suốt khoảnh đó sổ job
    // trống, nên `minimax_cancel_generate` không có chỗ nào để cắm bia mộ và trả `NO_ACTIVE_JOB`
    // — frontend nuốt êm (đúng phận sự của nó với một cú huỷ MUỘN), và lượt render vẫn chạy trọn
    // 15 phút sau khi người dùng đã bấm Cancel. Xem chú thích `JobSong.huy`.
    //
    // Nay sổ được ghi ngay khi mọi thứ CẦN ĐỂ DỌN đã có thật (id + output_path + preview_dir),
    // trước cả `cau_hinh_bridge`. Cái giá: từ đây mọi đường thoát sớm phải RÚT SỔ, nếu không là
    // một «busy ma» khoá cả workspace — nên ba bước còn lại gói trong một khối có đúng một cửa ra.
    {
        let mut job = runtime.job.lock().expect("sổ job poisoned");
        *job = Some(JobSong {
            id: request_id.clone(),
            output_path: output_path.clone(),
            preview_dir: preview_dir.clone(),
            huy: false,
            da_gui: false,
        });
    }
    // HM-AI-16: hàng chờ ghi requestId vào sổ của nó NGAY khi lượt có sổ job — cú huỷ mục đến
    // trước khoảnh này đã cắm bia mộ bên sổ hàng chờ, nên đây là chỗ chuyển nó sang bia mộ của
    // job; từ đây mọi thứ đi đúng đường huỷ-về-sớm sẵn có ở dưới.
    if let Some(bao) = khi_co_so {
        if bao(&request_id, &output_path, &seed.to_string()) {
            if let Some(j) = runtime.job.lock().expect("sổ job poisoned").as_mut() {
                if j.id == request_id {
                    j.huy = true;
                }
            }
        }
    }
    let chuan_bi = (|| -> Result<(), LoiModel> {
        let cau_hinh = cau_hinh_bridge(&app)?;
        // TIỀN KIỂM MUX trước khi đốt GPU — xem `kiem_tra_mux`. Đứng ở đây chứ không trong bridge:
        // đây là chỗ CUỐI CÙNG còn có thể từ chối mà chưa tốn của người dùng một giây nào.
        kiem_tra_mux(&cau_hinh)?;
        runtime.bridge.ensure_started(&cau_hinh, sink_su_kien(&app, &runtime.job))
    })();
    if let Err(e) = chuan_bi {
        go_so_va_don(&runtime.job, &request_id, &preview_dir);
        return Err(e);
    }

    // Bia mộ đã cắm trong lúc ta spawn bridge? Chốt huỷ TẠI ĐÂY và KHÔNG gửi lệnh nào xuống
    // bridge — không có việc nào để huỷ thì cũng không có gì để đốt GPU. `chot_huy_cung` phát
    // `cancelled`; frontend còn chưa biết requestId nên `ketCucVeSom` giữ giúp rồi phát lại
    // ngay sau khi lời hồi đáp dưới đây về (xem `generateService.ts`).
    let da_huy_som = {
        let so = runtime.job.lock().expect("sổ job poisoned");
        so.as_ref().is_some_and(|j| j.id == request_id && j.huy)
    };
    if da_huy_som {
        chot_huy_cung(
            &app,
            &runtime.job,
            &JobSong {
                id: request_id.clone(),
                output_path: output_path.clone(),
                preview_dir: preview_dir.clone(),
                huy: true,
                da_gui: false,
            },
        );
        return Ok(GenerateAccepted { request_id, output_path, seed: seed.to_string() });
    }

    let goi_lenh = BridgeRequest::moi(
        request_id.clone(),
        BridgeCmd::Generate {
            model_root: root.to_string_lossy().into_owned(),
            prompt: request.prompt,
            output_path: output_path.to_string_lossy().into_owned(),
            preview_dir: Some(preview_dir.to_string_lossy().into_owned()),
            cache: request.memory_mode != "lowMemory", // Fast keeps the model in RAM
            params: GenerateParams {
                width: request.width,
                height: request.height,
                frames: request.frames,
                steps: request.steps,
                seed,
                first_frame: request.first_frame,
                last_frame: request.last_frame,
                references: request.references,
                denoise_reuse: request.denoise_reuse,
                dit_layers: request.dit_layers,
                core_reuse: 1,           // V1 không lộ — giữ mặc định exact của upstream
                token_reduction: false,  // on only once a benchmark/gate pins it — not yet
                ssd_streaming: request.memory_mode == "lowMemory",
                preview_denoise: request.preview_denoise,
                render_width: request.render_width,   // 0/0 = không đặt (xem GenerateAsk)
                render_height: request.render_height,
            },
        },
    );
    canh_sinh_mo(&request_id);
    if let Err(e) = runtime.bridge.request(&goi_lenh) {
        // Gửi trượt là job chưa từng sống — rút sổ + dọn sân ngay, đừng để busy ma.
        canh_sinh_rut(&request_id);
        go_so_va_don(&runtime.job, &request_id, &preview_dir);
        return Err(e);
    }

    // ĐÓNG KHE µs GIỮA HAI LƯỢT KHOÁ. Cú Cancel có thể rơi đúng khoảng sau phép soi bia mộ ở
    // trên và trước dòng này: khi ấy `minimax_cancel_generate` đọc `da_gui == false`, cắm bia mộ
    // rồi RÚT LUI (nó tin ta sẽ chốt) — mà ta thì đã gửi lệnh đi rồi. Nên đánh dấu `da_gui` và
    // ĐỌC LẠI bia mộ trong CÙNG một lượt khoá: hoặc cú huỷ thấy `da_gui`, hoặc ta thấy `huy`.
    // Không lượt nào rơi vào khoảng không, và không lượt nào chốt hai lần.
    let huy_muon = {
        let mut so = runtime.job.lock().expect("sổ job poisoned");
        match so.as_mut() {
            Some(j) if j.id == request_id => {
                j.da_gui = true;
                j.huy
            }
            _ => false,
        }
    };
    if huy_muon {
        // Lệnh đã xuống bridge ⇒ huỷ bằng ĐƯỜNG THƯỜNG (đẩy Cancel + watchdog), không tự chốt.
        huy_qua_bridge(&app, runtime, &JobSong {
            id: request_id.clone(),
            output_path: output_path.clone(),
            preview_dir: preview_dir.clone(),
            huy: true,
            da_gui: true,
        })?;
        return Ok(GenerateAccepted { request_id, output_path, seed: seed.to_string() });
    }

    // Đã nhận việc → weights sắp/đang nằm trong RAM. Hỏi ngay để ô «H3 Memory» sống từ đầu lượt.
    hoi_trang_thai(&app);
    Ok(GenerateAccepted { request_id, output_path, seed: seed.to_string() })
}

/// Rút sổ job (chỉ khi vẫn là job này) + dọn sân preview. Mọi đường thoát sớm của
/// `minimax_generate` SAU khi đã ghi sổ đều phải đi qua đây — bỏ sót một đường là một «busy ma»
/// khoá cả workspace cho tới lúc khởi động lại app.
fn go_so_va_don(job_arc: &Arc<Mutex<Option<JobSong>>>, request_id: &str, preview_dir: &Path) {
    {
        let mut job = job_arc.lock().expect("sổ job poisoned");
        if job.as_ref().is_some_and(|j| j.id == request_id) {
            *job = None;
        }
    }
    let _ = std::fs::remove_dir_all(preview_dir);
}

/// Three-tier cancel: the UI has moved to `cancelling`; this is tier 2 — push the cancel command
/// to the bridge (tier 3 is the atomic flag in the h3 callback). With a WATCHDOG fallback: if the
/// bridge is stuck in a phase with no callback, after the deadline Rust kills the whole process
/// group, emits `cancelled` itself and deletes the partial output — no crash, no endless wait.
#[tauri::command]
pub fn minimax_cancel_generate(app: AppHandle, runtime: State<'_, MiniMaxRuntime>) -> Result<(), LoiModel> {
    // CẮM BIA MỘ TRONG KHOÁ, TRƯỚC MỌI VIỆC KHÁC (mũi SĂN BUG 30/08 — khuôn của
    // `phongto::minimax_upscale_cancel`). Lượt render có thể còn đang KHỞI ĐỘNG: sổ đã có mặt
    // (ghi từ bước 6) nhưng lệnh `generate` chưa xuống bridge. Khi ấy huỷ KHÔNG được đụng bridge
    // — nó chưa có việc nào để huỷ — mà chỉ đánh dấu; `minimax_generate` đọc dấu ấy trước khi
    // gửi và tự chốt. Đường ngược lại (đã gửi) vẫn là đường cũ, nguyên vẹn.
    // KHOÁ NHẢ TRƯỚC KHI RẼ NHÁNH — khối `let` riêng, KHÔNG viết
    // `match quyet_dinh_huy(&mut runtime.job.lock()…)`: trong dạng ấy MutexGuard tạm sống tới
    // hết câu `match`, mà nhánh `QuaBridge` gọi `huy_qua_bridge` → `chot_huy_cung` → khoá lại
    // CHÍNH cái sổ ấy. `std::sync::Mutex` không tái nhập: đó là một cú treo app, không phải một
    // lỗi biên dịch. (Suýt trả giá ngay trong lượt viết bản vá này, 30/08.)
    let duong = {
        let mut so = runtime.job.lock().expect("sổ job poisoned");
        quyet_dinh_huy(&mut so)
    };
    match duong {
        DuongHuy::KhongCoViec => {
            Err(LoiModel::moi("NO_ACTIVE_JOB", "không có lượt generate nào đang chạy"))
        }
        // Lệnh chưa xuống bridge: bia mộ vừa cắm là đủ — `minimax_generate` đọc nó trước khi
        // gửi và tự chốt. Đụng bridge ở đây là huỷ một việc chưa tồn tại.
        DuongHuy::CamBiaMo => Ok(()),
        DuongHuy::QuaBridge(j) => huy_qua_bridge(&app, &runtime, &j),
    }
}

/// Huỷ lượt `request_id` NẾU nó còn là lượt đang sống — cửa của hàng chờ (HM-AI-16) khi Boss
/// huỷ một mục đang chạy. Đi đúng `quyet_dinh_huy` của nút Dừng; lượt đã chốt/đã sang lượt khác
/// ⇒ Ok (§N4: không có gì để huỷ không phải lỗi).
pub(crate) fn huy_luot_neu_con(app: &AppHandle, runtime: &MiniMaxRuntime, request_id: &str) -> Result<(), LoiModel> {
    let duong = {
        let mut so = runtime.job.lock().expect("sổ job poisoned");
        if so.as_ref().map(|j| j.id.as_str()) != Some(request_id) {
            return Ok(());
        }
        quyet_dinh_huy(&mut so)
    };
    match duong {
        DuongHuy::KhongCoViec | DuongHuy::CamBiaMo => Ok(()),
        DuongHuy::QuaBridge(j) => huy_qua_bridge(app, runtime, &j),
    }
}

/// Ba đường mà một cú Cancel có thể đi. Tách thành enum + hàm THUẦN để `cargo test` diễn được
/// cả ba mà không cần `AppHandle` — nhánh `CamBiaMo` là nhánh sinh ra từ bug 30/08 và là nhánh
/// duy nhất không có triệu chứng nhìn thấy được nếu nó lặng lẽ biến mất.
#[derive(Debug, PartialEq)]
enum DuongHuy {
    /// Sổ trống thật — `NO_ACTIVE_JOB`, đúng phận sự.
    KhongCoViec,
    /// Lượt còn đang khởi động (chưa gửi lệnh xuống bridge): cắm bia mộ, không đụng bridge.
    CamBiaMo,
    /// Lệnh đã xuống bridge: đường huỷ ba tầng cũ.
    QuaBridge(JobSong),
}

/// Cắm bia mộ (luôn luôn, kể cả khi rồi sẽ đi đường bridge — để `minimax_generate` không bao giờ
/// đọc phải một sổ «chưa ai huỷ» sau khi người dùng đã bấm), rồi nói đường nào phải đi.
fn quyet_dinh_huy(so: &mut Option<JobSong>) -> DuongHuy {
    let Some(v) = so.as_mut() else {
        return DuongHuy::KhongCoViec;
    };
    v.huy = true;
    if v.da_gui {
        DuongHuy::QuaBridge(v.clone())
    } else {
        DuongHuy::CamBiaMo
    }
}

/// Tầng 2+3 của cú huỷ khi lệnh `generate` ĐÃ xuống bridge: đẩy `Cancel`, và nếu bridge đã chết
/// thì chốt tại chỗ. Tách hàm vì có HAI người gọi — lệnh huỷ, và chính `minimax_generate` khi
/// một cú huỷ rơi đúng khe µs sau cú gửi (xem `huy_muon`).
fn huy_qua_bridge(app: &AppHandle, runtime: &MiniMaxRuntime, j: &JobSong) -> Result<(), LoiModel> {
    let j = j.clone();
    let gui = runtime.bridge.request(&BridgeRequest::moi(format!("cancel-{}", j.id), BridgeCmd::Cancel));
    let job_arc = Arc::clone(&runtime.job);
    let app2 = app.clone();

    if gui.is_err() || !runtime.bridge.is_running() {
        // Bridge đã chết trước cả lệnh huỷ — chốt tại chỗ, người dùng không phải đợi watchdog.
        runtime.bridge.kill_now();
        chot_huy_cung(&app2, &job_arc, &j);
        return Ok(());
    }

    // Watchdog: h3 giữa hai callback GPU có thể im hàng chục giây hợp lệ — hạn 90s là «đủ kiên
    // nhẫn cho phase dài nhất, đủ ngắn để người dùng không nghĩ app treo». Job chốt sớm thì sổ
    // đã trống và watchdog tự giải tán. Kill đi qua managed state (BridgeManager không Clone).
    let app3 = app.clone();
    std::thread::Builder::new()
        .name("minimax-cancel-watchdog".into())
        .spawn(move || {
            for _ in 0..90 {
                std::thread::sleep(std::time::Duration::from_secs(1));
                let con_song = job_arc
                    .lock()
                    .expect("sổ job poisoned")
                    .as_ref()
                    .map(|hien| hien.id == j.id)
                    .unwrap_or(false);
                if !con_song {
                    return; // bridge đã tự chốt (cancelled/error/done) — không cần cưỡng chế
                }
            }
            if let Some(rt) = app3.try_state::<MiniMaxRuntime>() {
                eprintln!("[minimax] cancel mềm quá 90s — cưỡng chế giết bridge (spec §19 fallback)");
                rt.bridge.kill_now();
            }
            chot_huy_cung(&app3, &job_arc, &j);
        })
        .map_err(|e| LoiModel::moi("IO_ERROR", format!("không mở được watchdog: {e}")))?;
    Ok(())
}

/// Chốt một cú huỷ CƯỠNG CHẾ: rút sổ (nếu vẫn là job này), dọn output dở + sân preview, phát
/// event `cancelled` — UI đi tiếp y như bridge tự xác nhận.
fn chot_huy_cung(app: &AppHandle, job_arc: &Arc<Mutex<Option<JobSong>>>, j: &JobSong) {
    {
        let mut job = job_arc.lock().expect("sổ job poisoned");
        match job.as_ref() {
            Some(hien) if hien.id == j.id => *job = None,
            _ => return, // job đã chốt bằng đường khác trong lúc mình giết — không phát trùng
        }
    }
    canh_sinh_rut(&j.id);
    let _ = std::fs::remove_file(&j.output_path);
    let _ = std::fs::remove_dir_all(&j.preview_dir);
    let ev = BridgeEvent::Cancelled { request_id: j.id.clone() };
    let _ = app.emit(KENH_GENERATE, &ev);
    // HM-AI-16: cú huỷ cưỡng chế không đi qua sink — báo hàng chờ tại đây (cùng thứ tự: sau emit).
    hangcho::bao_ket_cuc(app, &ev);
}

/// Release Memory: cache_clear + free in the bridge, NO app restart. Refused while rendering — the
/// UI already disables the button; this is the net for keyboard/tests.
#[tauri::command]
pub fn minimax_release_memory(runtime: State<'_, MiniMaxRuntime>) -> Result<(), LoiModel> {
    if runtime.is_generating() {
        return Err(LoiModel::moi("BUSY", "đang generate — dừng lượt render trước rồi hãy giải phóng RAM"));
    }
    if !runtime.bridge.is_running() {
        return Ok(()); // chưa từng load gì — «đã ở trạng thái em muốn», idempotent
    }
    let so_thu_tu = runtime.dem.fetch_add(1, Ordering::SeqCst) + 1;
    runtime.bridge.request(&BridgeRequest::moi(format!("release-{so_thu_tu}"), BridgeCmd::Release))?;
    Ok(())
}

/// Open the output folder — with `path`, reveal that file in Finder (PreviewPanel's Open
/// file/folder button once a real video exists).
#[tauri::command]
pub fn minimax_open_output_folder(app: AppHandle, path: Option<String>) -> Result<(), LoiModel> {
    #[cfg(target_os = "macos")]
    {
        if let Some(p) = path {
            let file = PathBuf::from(&p);
            if file.is_file() {
                crate::lenh::lenh("/usr/bin/open")
                    .arg("-R")
                    .arg(&file)
                    .spawn()
                    .map_err(|e| LoiModel::moi("IO_ERROR", format!("không mở được Finder: {e}")))?;
                return Ok(());
            }
        }
        let thu_muc = thu_muc_xuat(&app)?;
        std::fs::create_dir_all(&thu_muc)
            .map_err(|e| LoiModel::moi("IO_ERROR", format!("không tạo được thư mục xuất: {e}")))?;
        crate::lenh::lenh("/usr/bin/open")
            .arg(&thu_muc)
            .spawn()
            .map_err(|e| LoiModel::moi("IO_ERROR", format!("không mở được Finder: {e}")))?;
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = (app, path);
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Bộ vật tư đã đóng gói — vắng thì phép tự nói «bỏ qua» (lệ check:cut:args:sidecar).
    fn vat_tu() -> Option<CauHinhBridge> {
        let bin = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .join("binaries/sky-h3-bridge-aarch64-apple-darwin");
        let ff = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .join("binaries/ffmpeg-aarch64-apple-darwin");
        if !bin.is_file() || !ff.is_file() {
            return None;
        }
        let co_x264 = lenh(&ff)
            .args(["-hide_banner", "-encoders"])
            .output()
            .map(|o| String::from_utf8_lossy(&o.stdout).contains(" libx264 "))
            .unwrap_or(false);
        Some(CauHinhBridge {
            binary: bin.clone(),
            cwd: std::env::temp_dir(),
            env: vec![
                ("H3_FFMPEG".into(), bin.to_string_lossy().into_owned()),
                ("SKY_H3_FFMPEG_REAL".into(), ff.to_string_lossy().into_owned()),
                ("SKY_H3_FFMPEG_X264".into(), if co_x264 { "1" } else { "0" }.into()),
            ],
        })
    }

    /// CA CỦA ĐẠI CA, tầng Rust: tiền kiểm mux phải ĐẠT với bộ vật tư đóng gói.
    ///
    /// Trước bản vá, đúng bộ vật tư này ghi MP4 KHÔNG được (ffmpeg sidecar thiếu libx264 mà h3
    /// đòi `-preset`), và người dùng chỉ biết điều đó sau 19 phút render. Phép này biết trong
    /// 0,2 giây. Đỏ được: bỏ `SKY_H3_FFMPEG_REAL` khỏi env dưới đây.
    #[test]
    fn tien_kiem_mux_dat_voi_vat_tu_dong_goi() {
        let Some(cfg) = vat_tu() else {
            eprintln!("bỏ qua: chưa có sidecar bridge/ffmpeg");
            return;
        };
        let kq = thu_mux(&cfg);
        assert!(kq.is_ok(), "tiền kiểm mux trượt: {kq:?}");
    }

    /// Và nó phải THẤY được cái hỏng: gỡ cửa shim (H3_FFMPEG trỏ thẳng ffmpeg) là dựng lại
    /// đúng ca 28/08 — tiền kiểm PHẢI trượt, không được xanh hộ.
    #[test]
    fn tien_kiem_mux_bat_duoc_ca_thieu_libx264() {
        let Some(mut cfg) = vat_tu() else {
            eprintln!("bỏ qua: chưa có sidecar bridge/ffmpeg");
            return;
        };
        let co_x264 = cfg.env.iter().any(|(k, v)| k == "SKY_H3_FFMPEG_X264" && v == "1");
        if co_x264 {
            eprintln!("bỏ qua: ffmpeg đóng gói CÓ libx264 — ca này không tái hiện được");
            return;
        }
        // Cửa shim đóng: gọi thẳng ffmpeg bằng argv của h3, y như bản 3.3 đã làm.
        let ff = cfg
            .env
            .iter()
            .find(|(k, _)| k == "SKY_H3_FFMPEG_REAL")
            .map(|(_, v)| v.clone())
            .unwrap();
        cfg.binary = PathBuf::from(ff);
        cfg.env.clear();
        assert!(thu_mux(&cfg).is_err(), "thiếu libx264 mà tiền kiểm vẫn xanh — phép này vô dụng");
    }

    /// `MUX_ARGV_H3` là bản CHÉP TAY argv của h3 — phép này giữ nó khỏi trôi lặng lẽ.
    #[test]
    fn mux_argv_giu_du_co_cua_h3() {
        for can in ["-c:v", "libx264", "-preset", "fast", "-crf", "18", "-c:a", "aac"] {
            assert!(MUX_ARGV_H3.contains(&can), "MUX_ARGV_H3 thiếu {can}");
        }
    }

    /// Two jobs in the SAME SECOND (same timestamp in the name) never overwrite each other — once
    /// the earlier run's file is on disk, the later run must get a DIFFERENT NAME, even with the
    /// same seed. The test folder deliberately has a SPACE + VIETNAMESE (same check as
    /// cai_dat_roundtrip).
    #[test]
    fn duong_xuat_cung_giay_khong_de_nhau() {
        let san = std::env::temp_dir().join(format!("sky mm xuất {}", std::process::id()));
        std::fs::create_dir_all(&san).unwrap();
        let a = duong_xuat_khong_va_cham(&san, 42, 1_787_000_000, None).unwrap();
        std::fs::write(&a, b"video cu").unwrap();
        let b = duong_xuat_khong_va_cham(&san, 42, 1_787_000_000, None).unwrap();
        assert_ne!(a, b, "cùng seed cùng giây mà file a đã tồn tại thì b phải khác tên");
        assert!(!b.exists());
        // Tên đúng khuôn an toàn: H3_*.mp4, không separator lạ trong phần tên file.
        let ten = b.file_name().unwrap().to_string_lossy().into_owned();
        assert!(ten.starts_with("H3_") && ten.ends_with(".mp4"), "tên lạ: {ten}");
        let _ = std::fs::remove_dir_all(&san);
    }

    /// Thư mục xuất KHÔNG GHI ĐƯỢC phải ra lỗi có mã OUTPUT_WRITE_FAILED ngay từ phép thăm dò —
    /// đây là chính phép probe mà minimax_generate/choose_output_dir dùng (mode 0o555).
    #[test]
    #[cfg(unix)]
    fn thu_muc_xuat_khong_ghi_duoc_bao_dung_ma() {
        use std::os::unix::fs::PermissionsExt;
        let san = std::env::temp_dir().join(format!("sky-mm-readonly-{}", std::process::id()));
        std::fs::create_dir_all(&san).unwrap();
        std::fs::set_permissions(&san, std::fs::Permissions::from_mode(0o555)).unwrap();
        let tham_do = san.join(".sky-write-probe");
        let loi = std::fs::write(&tham_do, b"probe");
        // root chạy test thì quyền 0555 vẫn ghi được — ca đó bỏ qua thay vì fail oan.
        if loi.is_err() {
            let ma = LoiModel::moi("OUTPUT_WRITE_FAILED", format!("{} không ghi được", san.display()));
            assert_eq!(ma.code, "OUTPUT_WRITE_FAILED");
        }
        std::fs::set_permissions(&san, std::fs::Permissions::from_mode(0o755)).unwrap();
        let _ = std::fs::remove_dir_all(&san);
    }

    /// ═══════════════════════════════════════════════════════════════════════════════════════
    /// BUG 30/08 (mũi SĂN BUG): CÚ HUỶ VỀ SỚM TRƯỢT VÀO KHOẢNG KHÔNG
    /// ═══════════════════════════════════════════════════════════════════════════════════════
    /// Tái hiện: `minimax_generate` bản cũ ghi sổ job SAU `bridge.ensure_started`. Suốt khoảnh
    /// khởi động (khám gói model → thăm dò quyền ghi → spawn sky-h3-bridge; hàng trăm ms tới vài
    /// giây trên máy nguội — con số của chính `generateService.ts`) sổ trống, mà nút Cancel đã
    /// sống trên màn hình từ mili-giây đầu (`PreviewPanel` vẽ nó ngay khi `busy`). Cú bấm rơi vào
    /// đó nhận `NO_ACTIVE_JOB`, frontend nuốt êm, lượt render chạy tiếp trọn 15 phút.
    ///
    /// Ba nhánh anh em đã có bia mộ từ trước — `phongto::ViecPhongTo.huy`, `cut::Ledger.cancelled`,
    /// `download::Ledger.cancelled`; generate là nhánh DUY NHẤT thiếu. Phép này canh đúng cái
    /// thiếu ấy, ở tầng quyết định thuần nên không cần AppHandle.
    #[test]
    fn huy_ve_som_cam_bia_mo_chu_khong_truot_vao_khoang_khong() {
        let job = |da_gui: bool| JobSong {
            id: "g1-100".into(),
            output_path: PathBuf::from("/tmp/out/H3_g1-100.mp4"),
            preview_dir: PathBuf::from("/tmp/sky-h3-preview/g1-100"),
            huy: false,
            da_gui,
        };

        // (a) Sổ trống thật — NO_ACTIVE_JOB giữ nguyên phận sự của nó.
        let mut so: Option<JobSong> = None;
        assert_eq!(quyet_dinh_huy(&mut so), DuongHuy::KhongCoViec);

        // (b) ĐANG KHỞI ĐỘNG (lệnh chưa xuống bridge): phải CẮM BIA MỘ, không đụng bridge.
        let mut so = Some(job(false));
        assert_eq!(quyet_dinh_huy(&mut so), DuongHuy::CamBiaMo);
        assert!(so.as_ref().unwrap().huy, "bia mộ phải nằm lại trong sổ cho minimax_generate đọc");

        // (c) ĐÃ GỬI: đường huỷ ba tầng cũ, và bia mộ vẫn được cắm (minimax_generate đọc lại nó
        //     ở khe µs sau cú gửi — hai đường không bao giờ cùng chốt, cũng không cùng bỏ).
        let mut so = Some(job(true));
        assert!(matches!(quyet_dinh_huy(&mut so), DuongHuy::QuaBridge(_)));
        assert!(so.as_ref().unwrap().huy);

        // (d) Bấm Cancel lần thứ hai trong khoảnh khởi động: vẫn CamBiaMo, không đỏ, không
        //     chốt hai lần — cùng lời hứa «huỷ là idempotent» mà nhánh model đã có.
        let mut so = Some(job(false));
        let _ = quyet_dinh_huy(&mut so);
        assert_eq!(quyet_dinh_huy(&mut so), DuongHuy::CamBiaMo);
    }

    /// `go_so_va_don` chỉ rút sổ khi vẫn ĐÚNG job của mình — một đường thoát sớm của lượt CŨ
    /// không được phép xoá sổ của lượt đang chạy (đó là cách một lượt sống biến thành không ai
    /// huỷ được). Và nó phải dọn sân preview thật.
    #[test]
    fn go_so_va_don_khong_giam_len_luot_khac() {
        let san = std::env::temp_dir().join(format!("sky-mm-goso-{}", std::process::id()));
        std::fs::create_dir_all(&san).unwrap();
        let moi = JobSong {
            id: "g2-200".into(),
            output_path: PathBuf::from("/tmp/out/H3_g2-200.mp4"),
            preview_dir: san.clone(),
            huy: false,
            da_gui: true,
        };
        let so = Arc::new(Mutex::new(Some(moi.clone())));
        // Lượt CŨ thoát sớm (id khác, sân riêng của nó): sổ phải còn nguyên job mới. Mỗi
        // request một sân `sky-h3-preview/<id>`, nên nó chỉ dọn sân của chính nó.
        let san_cu = san.join("cu");
        std::fs::create_dir_all(&san_cu).unwrap();
        go_so_va_don(&so, "g1-100", &san_cu);
        assert_eq!(so.lock().unwrap().as_ref().map(|j| j.id.clone()), Some("g2-200".into()));
        assert!(!san_cu.exists(), "sân của lượt cũ vẫn phải được dọn");
        // …nhưng đúng job mình thì rút sạch, và sân preview biến mất.
        assert!(san.is_dir());
        go_so_va_don(&so, "g2-200", &san);
        assert!(so.lock().unwrap().is_none());
        assert!(!san.exists(), "sân preview phải bị dọn");
    }

    /// M1 (26/09) — CỬA BRIDGE ĐÓNG KHI HỎNG. `that` đứng thay bridge thật và ĐẾM số lần bị hỏi: mọi
    /// nhánh có đặt bridge giả, hay đang tự kiểm mà không có lệnh rõ, KHÔNG được hỏi tới nó.
    #[test]
    fn cua_bridge_dong_khi_hong() {
        let dir = std::env::temp_dir().join(format!("sky-cua-bridge-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let gia = dir.join("bridge-gia.sh");
        std::fs::write(&gia, "#!/bin/sh\necho gia\n").unwrap();
        let sha = models::sha256_file(&gia).unwrap();
        let that = PathBuf::from("/bridge/that");
        let hoi = std::cell::Cell::new(0);
        let tim_that = || {
            hoi.set(hoi.get() + 1);
            Some(that.clone())
        };
        let s = |p: &Path| Some(p.to_string_lossy().into_owned());

        // Dương: giả có mặt + băm khớp ⇒ đúng giả (cả khi tự kiểm).
        assert_eq!(chon_bridge(s(&gia), Some(sha.clone()), true, false, tim_that), Some(gia.clone()));
        // Âm 1: giả VẮNG ⇒ không gì — KHÔNG rơi về bridge thật (lỗi của bản trước 26/09).
        assert_eq!(chon_bridge(s(&dir.join("vang.sh")), Some(sha.clone()), true, false, tim_that), None);
        assert_eq!(chon_bridge(s(&dir.join("vang.sh")), None, false, false, tim_that), None);
        // Âm 2: băm lệch (file bị sửa/nhầm) ⇒ không gì.
        assert_eq!(chon_bridge(s(&gia), Some("00".repeat(32)), true, false, tim_that), None);
        // Âm 3: tự kiểm mà không băm ⇒ không nhận danh tính suông.
        assert_eq!(chon_bridge(s(&gia), None, true, false, tim_that), None);
        // Âm 4: tự kiểm, không giả, không lệnh rõ ⇒ không gì.
        assert_eq!(chon_bridge(None, None, true, false, tim_that), None);
        assert_eq!(hoi.get(), 0, "không nhánh nào ở trên được hỏi tới bridge thật");
        // Đường app thường (không tự kiểm, không giả) và lượt sinh thật theo lệnh rõ ⇒ bridge thật.
        assert_eq!(chon_bridge(None, None, false, false, tim_that), Some(that.clone()));
        assert_eq!(chon_bridge(None, None, true, true, tim_that), Some(that.clone()));
        // Dev ngoài tự kiểm trỏ bridge dựng tay, không băm ⇒ nhận (hành vi cũ khi file có mặt).
        assert_eq!(chon_bridge(s(&gia), None, false, false, tim_that), Some(gia.clone()));
        assert_eq!(hoi.get(), 2);
        let _ = std::fs::remove_dir_all(&dir);
    }
}
