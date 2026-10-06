//! PHỤ ĐỀ TỰ ĐỘNG — phía Rust: tìm bộ nghe, quản model (catalog · tải · xoá · đổi/dời kho), chạy
//! whisper-cli, hạ file xuống sân tạm.
//!
//! ═══ BỐN QUYẾT ĐỊNH CỦA MODULE NÀY, và lý do từng cái ═══
//!
//! 1. **argv do FRONTEND dựng** (`src/cut/services/phuDeService.ts`), y hệt nếp `run_cut` và
//!    `do_am_luong`. Một chỗ duy nhất biết cách dựng lệnh, và chỗ ấy nằm bên TS để gate chạy được
//!    dưới Node mà không cần mở app. Rust ở đây chỉ lo tiến trình con, tiến độ và huỷ.
//!
//! 2. **DÙNG LẠI sổ `cut::Running`, không mở sổ thứ hai.** Nhờ vậy `cancel_cut(task_id)` giết
//!    được lượt nghe y như giết một lượt cắt, và `kill_all` lúc thoát app không bỏ sót nó. Một
//!    băng lễ 40 phút nghe mất gần 4 phút — không có nút Huỷ thì đó là 4 phút app trông như treo.
//!
//! 3. **MODEL TẢI BẰNG `curl` CHẠY NHƯ TIẾN TRÌNH CON.** Nghe lạ, nhưng nó là cách RẺ NHẤT để có
//!    đủ bốn thứ mà một lượt tải nửa GiB bắt buộc phải có: tiến độ, huỷ được, nối lại được, và
//!    KHÔNG kéo thêm một crate HTTP nào vào cây build. Vì curl là tiến trình con nên nó vào thẳng
//!    sổ `Running` ở trên — cùng một nút Huỷ, cùng một lần dọn lúc thoát app.
//!
//! 4. **CATALOG GHIM Ở ĐÂY, model sống NGOÀI `.app`** (04/09, chuẩn hoá §5.1). Webview chỉ đưa
//!    `id`, không đưa URL/sha — một giao diện bị chiếm không biến bộ tải model thành lệnh tải file
//!    tuỳ ý với quyền của app (cùng luật `sdcpp::TRONG_SO`). Kho mặc định
//!    `/Users/Shared/AI_LIBRARY/SKY_Engine/Whisper` theo luật §N3 (chỉ thắng khi nó đã có model
//!    hoặc chỗ cũ trống); `appDataDir/whisper-models` vẫn được ĐỌC để 574 MB đã tải trước 04/09
//!    không phải tải lại. Gate `check:whisper:bundle` canh chiều ngược lại — không một byte model
//!    nào lọt vào bó cài.

use std::io::{BufRead, BufReader};
use std::path::{Path, PathBuf};
use std::process::{Child, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::OnceLock;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_dialog::DialogExt;

use crate::cut::{find_binary, Running};
use crate::lenh::lenh_nhom;
use crate::minimax::models::{doi_file, dung_luong_trong, sha256_file};

/* ═══════════════════════════════════════════════════════════════════════════════════════════
   CATALOG — nguồn sự thật duy nhất về «model nào, ở đâu, nặng bao nhiêu, băm ra sao»
   ═══════════════════════════════════════════════════════════════════════════════════════════ */

/// JSON ghim trong binary: không tồn tại ca «app một đằng, catalog trên đĩa một nẻo».
const CATALOG_JSON: &str = include_str!("model_catalog/whisper.json");

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MucWhisper {
    pub id: String,
    /// Tên file khi hạ xuống kho — KHÔNG là một đường đi (test canh).
    pub file: String,
    pub label: String,
    pub url: String,
    pub size: u64,
    pub sha256: String,
    pub license: String,
    pub min_ram_gb: u32,
    pub compatible_with: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CatalogWhisper {
    pub default_id: String,
    pub artifacts: Vec<MucWhisper>,
}

/// Parse MỘT lần cho cả đời tiến trình. `expect`: JSON hỏng là bản build hỏng — chết sớm to tiếng.
pub fn catalog() -> &'static CatalogWhisper {
    static C: OnceLock<CatalogWhisper> = OnceLock::new();
    C.get_or_init(|| {
        let c: CatalogWhisper =
            serde_json::from_str(CATALOG_JSON).expect("model_catalog/whisper.json hỏng — bản build hỏng");
        assert!(
            c.artifacts.iter().any(|m| m.id == c.default_id),
            "whisper.json: defaultId không có trong artifacts"
        );
        c
    })
}

fn muc_theo_id(id: &str) -> Result<&'static MucWhisper, String> {
    catalog()
        .artifacts
        .iter()
        .find(|m| m.id == id)
        .ok_or_else(|| format!("\"{id}\" không có trong catalog model nghe."))
}

/* ═══════════════════════════════════════════════════════════════════════════════════════════
   KHO — chỗ để model, và luật chọn kho mặc định (§N3)
   ═══════════════════════════════════════════════════════════════════════════════════════════ */

/// Kho chung của máy (cạnh `SDCPP/`, `MiniMax-H3/`). `/Users/Shared` là quy ước macOS — bản
/// Windows đổi cùng lượt với `minimax/paths.rs::KHO_CHUNG`.
const KHO_CHUNG: &str = "/Users/Shared/AI_LIBRARY/SKY_Engine/Whisper";

/// Máy này có cây `AI_LIBRARY/SKY_Engine` không — hỏi thư mục CHA của kho, không hỏi kho.
fn co_kho_chung() -> bool {
    Path::new(KHO_CHUNG).parent().map(Path::is_dir).unwrap_or(false)
}

/// Cài đặt máy của bộ nghe — file riêng cạnh `minimax-settings.json`/`sdcpp-settings.json`, vì
/// ba kho là ba thứ và Đại ca có thể để chúng trên ba ổ.
#[derive(Default, Serialize, Deserialize)]
struct CaiDatWhisper {
    /// `None` = chưa chọn ⇒ `kho_mac_dinh_voi`.
    kho: Option<PathBuf>,
    /// Model Đại ca chọn dùng — `None` = `defaultId` của catalog.
    model: Option<String>,
}

fn duong_cai_dat(app: &AppHandle) -> Option<PathBuf> {
    let home = app.path().home_dir().ok()?;
    Some(home.join("Library/Application Support/SKY Engine/whisper-settings.json"))
}

fn doc_cai_dat(app: &AppHandle) -> CaiDatWhisper {
    duong_cai_dat(app)
        .and_then(|d| std::fs::read_to_string(d).ok())
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default()
}

/// Ghi ATOMIC (tmp + rename) — app chết giữa cú ghi không được để lại JSON cụt nuốt mất kho.
fn ghi_cai_dat(app: &AppHandle, cai_dat: &CaiDatWhisper) -> Result<(), String> {
    let duong = duong_cai_dat(app).ok_or_else(|| "Không lấy được thư mục cài đặt.".to_string())?;
    let cha = duong.parent().ok_or_else(|| "File cài đặt không có thư mục cha.".to_string())?;
    std::fs::create_dir_all(cha).map_err(|e| format!("Không tạo được thư mục cài đặt: {e}"))?;
    let tmp = duong.with_extension("json.tmp");
    let json = serde_json::to_string_pretty(cai_dat).map_err(|e| format!("serialize: {e}"))?;
    std::fs::write(&tmp, json).map_err(|e| format!("Không ghi được cài đặt: {e}"))?;
    std::fs::rename(&tmp, &duong).map_err(|e| format!("Không rename được cài đặt: {e}"))?;
    Ok(())
}

/// Kho CŨ (trước 04/09): `appDataDir/whisper-models`. Chỉ HỎI, không tạo.
fn kho_cu(app: &AppHandle) -> Option<PathBuf> {
    app.path().app_data_dir().ok().map(|g| g.join("whisper-models"))
}

/// Kho này đang giữ model nào của catalog không — câu hỏi «chỗ nào đang giữ của người dùng».
fn kho_co_model(kho: &Path) -> bool {
    catalog().artifacts.iter().any(|m| kho.join(&m.file).is_file())
}

/// Nhân THUẦN của phép chọn kho mặc định — §N3: kho chung chỉ thắng khi nó cũng có model, HOẶC
/// khi kho cũ cũng chẳng có gì. Tách ra để test đủ tổ hợp mà không sờ đĩa.
pub fn kho_mac_dinh_voi(co_kho_chung: bool, chung_co_model: bool, cu_co_model: bool, kho_cu: PathBuf) -> PathBuf {
    if co_kho_chung && (chung_co_model || !cu_co_model) {
        PathBuf::from(KHO_CHUNG)
    } else {
        kho_cu
    }
}

/// Kho ĐANG DÙNG — đường Đại ca chọn thắng; không thì mặc định theo §N3. Tạo thư mục nếu chưa có.
pub fn kho_model(app: &AppHandle) -> Option<PathBuf> {
    let cu = kho_cu(app);
    let kho = match doc_cai_dat(app).kho {
        Some(p) if p.is_absolute() => p,
        _ => kho_mac_dinh_voi(
            co_kho_chung(),
            kho_co_model(Path::new(KHO_CHUNG)),
            cu.as_deref().map(kho_co_model).unwrap_or(false),
            cu.unwrap_or_else(|| PathBuf::from(KHO_CHUNG)),
        ),
    };
    std::fs::create_dir_all(&kho).ok()?;
    Some(kho)
}

/* ═══════════════════════════════════════════════════════════════════════════════════════════
   TRẠNG THÁI
   ═══════════════════════════════════════════════════════════════════════════════════════════ */

/// Một model của catalog nhìn từ đĩa. `duong` chỉ có khi `da-cai` (có thể trỏ vào kho cũ).
#[derive(Serialize)]
pub struct TrangThaiModelNghe {
    id: String,
    ten: String,
    nhan: String,
    so_byte: u64,
    sha256: String,
    min_ram_gb: u32,
    /// `da-cai` · `chua-cai` · `dang-tai` (có `.part`) · `sai-co` (file có nhưng lệch byte).
    trang_thai: &'static str,
    duong: Option<String>,
    byte_co: u64,
}

#[derive(Serialize)]
pub struct TrangThaiNghe {
    /// Có binary whisper-cli không (nó ĐI THEO bản cài, luôn phải có).
    co_bo_nghe: bool,
    duong_bo_nghe: String,
    /// Kho đang dùng — hiện cho người dùng biết model sẽ nằm ở đâu trước khi họ bấm tải.
    kho_model: String,
    /// GIỮ cho chỗ gọi đời cũ (`CutSettingsSection`): [tên file, byte] của các model ĐÃ CÀI.
    model_co: Vec<(String, u64)>,
    /// `defaultId` của catalog.
    mac_dinh: String,
    /// Model Đại ca đã chọn (đã soát có trong catalog), `None` = dùng `mac_dinh`.
    model_chon: Option<String>,
    /// Đang tải hoặc dời — UI khoá xoá/đổi kho theo cờ này.
    dang_ban: bool,
    trong_byte: u64,
    models: Vec<TrangThaiModelNghe>,
}

fn dung_size(p: &Path, size: u64) -> bool {
    std::fs::metadata(p).map(|m| m.is_file() && m.len() == size).unwrap_or(false)
}

/// Khám MỘT model: kho hiện hành trước, kho cũ sau (fallback ĐỌC), rồi `.part`.
fn xet_model(kho: &Path, kho_cu: Option<&Path>, muc: &MucWhisper) -> TrangThaiModelNghe {
    let dich = kho.join(&muc.file);
    let (trang_thai, duong, byte_co): (&'static str, Option<PathBuf>, u64) = match std::fs::metadata(&dich) {
        Ok(m) if m.is_file() && m.len() == muc.size => ("da-cai", Some(dich), m.len()),
        // File có mặt nhưng lệch byte — KHÔNG được tính là đã cài (luật «file dở không bao giờ là đã cài»).
        Ok(m) if m.is_file() => ("sai-co", Some(dich), m.len()),
        _ => {
            let o_cu = kho_cu
                .filter(|c| *c != kho)
                .map(|c| c.join(&muc.file))
                .filter(|p| dung_size(p, muc.size));
            match o_cu {
                Some(p) => ("da-cai", Some(p), muc.size),
                None => {
                    let part = kho.join(format!("{}.part", muc.file));
                    match std::fs::metadata(&part) {
                        Ok(m) => ("dang-tai", None, m.len()),
                        Err(_) => ("chua-cai", None, 0),
                    }
                }
            }
        }
    };
    TrangThaiModelNghe {
        id: muc.id.clone(),
        ten: muc.file.clone(),
        nhan: muc.label.clone(),
        so_byte: muc.size,
        sha256: muc.sha256.clone(),
        min_ram_gb: muc.min_ram_gb,
        trang_thai,
        duong: duong.map(|p| p.to_string_lossy().into_owned()),
        byte_co,
    }
}

/// Bộ nghe đã sẵn sàng tới đâu — màn hình «Nghe ra chữ» và Trung tâm cấu hình cùng hỏi cái này.
#[tauri::command]
pub fn whisper_status(app: AppHandle) -> TrangThaiNghe {
    let bin = find_binary("whisper-cli");
    let kho = kho_model(&app);
    let cu = kho_cu(&app);
    let cai_dat = doc_cai_dat(&app);
    let models: Vec<TrangThaiModelNghe> = match kho.as_ref() {
        Some(kho) => catalog().artifacts.iter().map(|m| xet_model(kho, cu.as_deref(), m)).collect(),
        None => Vec::new(),
    };
    let model_co = models
        .iter()
        .filter(|m| m.trang_thai == "da-cai")
        .map(|m| (m.ten.clone(), m.so_byte))
        .collect();
    TrangThaiNghe {
        co_bo_nghe: bin.is_some(),
        duong_bo_nghe: bin.map(|p| p.to_string_lossy().into_owned()).unwrap_or_default(),
        kho_model: kho.as_ref().map(|p| p.to_string_lossy().into_owned()).unwrap_or_default(),
        model_co,
        mac_dinh: catalog().default_id.clone(),
        model_chon: cai_dat.model.filter(|id| muc_theo_id(id).is_ok()),
        dang_ban: DANG_BAN.load(Ordering::SeqCst),
        trong_byte: kho.as_deref().map(dung_luong_trong).unwrap_or(0),
        models,
    }
}

/* ═══════════════════════════════════════════════════════════════════════════════════════════
   TIẾN ĐỘ + CỬA BẬN
   ═══════════════════════════════════════════════════════════════════════════════════════════ */

/// Tiến độ chung của các việc dài trong module này, phát qua `phude-progress`.
/// `viec`: `tai-model` · `nghe` · `doi-kho`; `ket`: `xong` / `loi` ở nhịp cuối, `None` khi đang chạy —
/// store toàn app (`lib/modelRegistry.ts`) đọc hai trường này để biết việc nào bắt đầu/kết thúc.
#[derive(Clone, Serialize)]
struct TienDo {
    task_id: String,
    phan_tram: f64,
    chu: String,
    viec: &'static str,
    ket: Option<&'static str>,
}

fn phat_tien_do(app: &AppHandle, task_id: &str, phan_tram: f64, chu: String, viec: &'static str, ket: Option<&'static str>) {
    let _ = app.emit(
        "phude-progress",
        TienDo { task_id: task_id.to_string(), phan_tram, chu, viec, ket },
    );
}

/// MỘT việc chạm kho một lúc (tải · xoá · dời). Cờ ở tầng Rust vì đây là tầng cầm file.
static DANG_BAN: AtomicBool = AtomicBool::new(false);

/// Vé giữ cửa — nhả khi rơi khỏi scope, kể cả khi lỗi giữa chừng.
struct GiuBan;

fn giu_ban(viec: &str) -> Result<GiuBan, String> {
    if DANG_BAN.swap(true, Ordering::SeqCst) {
        return Err(format!("Bộ nghe đang bận (đang tải hoặc dời model) — đợi xong rồi {viec}."));
    }
    Ok(GiuBan)
}

impl Drop for GiuBan {
    fn drop(&mut self) {
        DANG_BAN.store(false, Ordering::SeqCst);
    }
}

/// Đăng ký/thu hồi tiến trình con vào sổ `cut::Running` — qua CHÍNH `Running::dang_ky`/`thu_hoi`
/// (một bản nghi thức, không chép; cửa dừng là `cut::giet`).
///
/// Viết một lần ở đây cho cả hai lệnh dưới (tải model · nghe ra chữ). MỘT critical section, và
/// cú huỷ ĐẾN SỚM (bấm Huỷ trước khi child kịp đăng ký) được đọc ngay trong đó: đó là cái sổ mộ
/// `cancelled` của `Running`, và bỏ nó là mở lại một tiến trình con không ai giết được.
///
/// Hàm này KHÔNG đụng bia mộ (R08, 24/09): người gọi mở chặng bằng `Running::mo_chang` TRƯỚC khi spawn. Bản cũ
/// `xoa_mo` ở đây — SAU spawn — nên cú Huỷ rơi vào khe «chặng trước xong → dòng ấy» bị chính nó xoá và whisper
/// nghe tới hết (dựng lại có kiểm soát: gate `check:cut:phude:huy`).
fn chay_va_theo_doi(
    app: &AppHandle,
    running: &Running,
    task_id: &str,
    mut child: Child,
    viec: &'static str,
    nhan_dong: impl FnMut(&str, &mut dyn FnMut(f64, String)),
) -> Result<String, String> {
    let stderr = child.stderr.take();
    // SỔ TIẾN TRÌNH TRÊN ĐĨA (HM-KT-25): curl bộ nghe LỜ SIGPIPE — đo 24/09, app chết giữa lượt tải
    // thì nó tải tiếp; và `RunEvent::Exit` không có dòng nào cho `phude`. Vé giữ tới cuối hàm.
    let _ve = crate::so_nhom::ghi(&child, viec, ""); // `viec` = "tai-model" | "nghe" — trùng khoá loại của sổ
    running.dang_ky(task_id, child)?;
    // CANH TREO (HM-AI-10): mỗi dòng stderr là một tiếng «còn sống»; dòng tiến độ đầu tiên
    // (`phat` bên dưới) đổi pha `khoi-dong` → `nghe`/`tai` — ngưỡng hai pha khác nhau
    // (`giamsat::nguong_cua`). Chỉ cảnh báo; vé rơi ở cuối hàm.
    let (loai_canh, pha_chay) = if viec == "nghe" { ("phude", "nghe") } else { ("model", "tai") };
    let canh = crate::giamsat::theo(loai_canh, task_id, "khoi-dong");

    // GIỮ PHẦN CUỐI của stderr, không phần đầu: câu lỗi thật luôn là dòng cuối, còn phần đầu là
    // banner. Cùng lý do đã ghi ở `do_am_luong_blocking`.
    const TRAN_CHU: usize = 8000;
    let mut chu = String::new();
    let mut nhan_dong = nhan_dong;
    if let Some(stderr) = stderr {
        let mut reader = BufReader::new(stderr);
        let mut buffer = Vec::new();
        loop {
            buffer.clear();
            // Đọc tới `\r` chứ không `\n`: curl vẽ thanh tiến độ bằng cách ghi đè MỘT dòng, và
            // đọc theo `\n` là ngồi im cho tới khi tải xong.
            let read = match reader.read_until(b'\r', &mut buffer) {
                Ok(n) => n,
                Err(_) => break,
            };
            if read == 0 {
                break;
            }
            let chunk = String::from_utf8_lossy(&buffer);
            for line in chunk.split(['\r', '\n']) {
                let line = line.trim();
                if line.is_empty() {
                    continue;
                }
                canh.co_tieng();
                let mut phat = |phan_tram: f64, cau: String| {
                    canh.co_tieng_pha(pha_chay);
                    phat_tien_do(app, task_id, phan_tram, cau, viec, None)
                };
                nhan_dong(line, &mut phat);
                chu.push_str(line);
                chu.push('\n');
                if chu.len() > TRAN_CHU {
                    chu = chu.split_off(chu.len() - TRAN_CHU);
                }
            }
        }
    }

    let mut child = running.thu_hoi(task_id)?;
    let status = child.wait().map_err(|e| format!("Tiến trình không kết thúc được: {e}"))?;
    if !status.success() {
        let cuoi: Vec<&str> = chu.lines().rev().take(4).collect();
        return Err(cuoi.into_iter().rev().collect::<Vec<_>>().join(" · "));
    }
    Ok(chu)
}

/* ═══════════════════════════════════════════════════════════════════════════════════════════
   LỆNH MODEL — tải · xoá · chọn · kho
   ═══════════════════════════════════════════════════════════════════════════════════════════ */

/// TẢI MODEL theo `id` catalog — `curl` vào file `.part`, so size rồi sha256, chỉ đổi tên khi khớp.
///
/// BA CHỐT, và cái thứ hai là cái đắt giá nhất:
///   · `--continue-at -` để một lượt tải đứt giữa chừng NỐI LẠI được thay vì bắt đầu lại;
///   · **size + sha256 kiểm TRƯỚC khi đổi tên**. Một file tải đứt vẫn là một file: nó có mặt, có
///     kích thước, và `whisper_status` sẽ báo «đã có model». Rồi whisper nạp nó và chết bằng một
///     câu lỗi không ai đọc được. Đuôi `.part` cộng phép kiểm là thứ chặn đúng chuyện đó;
///   · `.part` DÀI HƠN file thật là rác của một lượt lỗi — `--continue-at` nối vào nó sẽ hỏng
///     mãi, nên xoá trước khi bắt đầu.
#[tauri::command]
pub async fn whisper_tai_model(
    app: AppHandle,
    running: State<'_, Running>,
    task_id: String,
    id: String,
) -> Result<String, String> {
    let muc = muc_theo_id(&id)?;
    let kho = kho_model(&app).ok_or_else(|| "Không tìm được thư mục lưu model.".to_string())?;
    // Đã có (kể cả ở kho cũ) thì trả đường luôn — không tải lại nửa GiB.
    let da = xet_model(&kho, kho_cu(&app).as_deref(), muc);
    if da.trang_thai == "da-cai" {
        if let Some(d) = da.duong {
            return Ok(d);
        }
    }
    let ban = giu_ban("tải")?;
    let dang_tai = kho.join(format!("{}.part", muc.file));
    if std::fs::metadata(&dang_tai).map(|m| m.len() > muc.size).unwrap_or(false) {
        let _ = std::fs::remove_file(&dang_tai);
    }
    let dich = kho.join(&muc.file);
    phat_tien_do(&app, &task_id, 0.0, "Đang tải bộ nghe…".into(), "tai-model", None);
    let kq = tai_model_lo(&app, &running, &task_id, muc, &dang_tai, &dich).await;
    drop(ban);
    match &kq {
        Ok(_) => phat_tien_do(&app, &task_id, 100.0, "Đã tải bộ nghe.".into(), "tai-model", Some("xong")),
        Err(e) => phat_tien_do(&app, &task_id, 0.0, e.clone(), "tai-model", Some("loi")),
    }
    kq
}

async fn tai_model_lo(
    app: &AppHandle,
    running: &Running,
    task_id: &str,
    muc: &'static MucWhisper,
    dang_tai: &Path,
    dich: &Path,
) -> Result<String, String> {
    // Lượt tải là việc MỘT chặng: chặng mở, dọn bia mộ còn sót của lượt trước — TRƯỚC spawn (R08).
    running.mo_chang(task_id, false, None)?;
    // `/usr/bin/curl` tuyệt đối: GUI app nhận PATH cụt nên «curl» trần có thể không thấy gì (bẫy FFmpeg 15/08).
    // Nhóm tiến trình riêng (HM-KT-01 mũi 3): cửa dừng chung `cut::giet` của sổ `Running`
    // với tới cả nhóm; sổ tiến trình trên đĩa (HM-KT-25) dừng theo nhóm.
    let child = lenh_nhom("/usr/bin/curl")
        .args([
            "-L", "--fail", "--retry", "3", "--retry-delay", "2", "--continue-at", "-", "--progress-bar", "-o",
        ])
        .arg(dang_tai)
        .arg(&muc.url)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("Không chạy được curl: {e}"))?;

    let app_chay = app.clone();
    let running_chay = running.nhan_ban();
    let id = task_id.to_string();
    let ket_qua = tauri::async_runtime::spawn_blocking(move || {
        chay_va_theo_doi(&app_chay, &running_chay, &id, child, "tai-model", |line, phat| {
            // `--progress-bar` của curl in dạng `######    45.0%`.
            if let Some(vi_tri) = line.rfind('%') {
                let so: String = line[..vi_tri]
                    .chars()
                    .rev()
                    .take_while(|c| c.is_ascii_digit() || *c == '.')
                    .collect();
                if let Ok(pt) = so.chars().rev().collect::<String>().parse::<f64>() {
                    phat(pt, format!("Đang tải bộ nghe… {pt:.0}%"));
                }
            }
        })
    })
    .await
    .map_err(|e| format!("Lượt tải không khởi động được: {e}"))?;
    ket_qua?;

    // size TRƯỚC (rẻ), sha256 SAU (đắt) — cả hai trước khi đổi tên.
    let nhan = std::fs::metadata(dang_tai).map(|m| m.len()).unwrap_or(0);
    if nhan != muc.size {
        if nhan > muc.size {
            let _ = std::fs::remove_file(dang_tai);
        }
        return Err(format!("File tải về thiếu byte (đợi {}, nhận {nhan}) — bấm Tải lại để nối tiếp.", muc.size));
    }
    let thay = sha256_file(dang_tai)?;
    if !thay.eq_ignore_ascii_case(&muc.sha256) {
        let _ = std::fs::remove_file(dang_tai);
        return Err(format!(
            "File tải về không khớp sha256 (đợi {}, nhận {thay}) — đã xoá, bấm Tải lại.",
            muc.sha256
        ));
    }
    std::fs::rename(dang_tai, dich).map_err(|e| format!("Không đổi tên được file model: {e}"))?;
    Ok(dich.to_string_lossy().into_owned())
}

/// XOÁ một model — chỉ file trong catalog (+ `.part`), ở kho hiện hành VÀ kho cũ; không đụng file lạ.
/// Từ chối khi đang tải/dời. Xác nhận là việc của UI.
#[tauri::command]
pub fn whisper_xoa_model(app: AppHandle, id: String) -> Result<TrangThaiNghe, String> {
    let muc = muc_theo_id(&id)?;
    let ban = giu_ban("xoá")?;
    let kho = kho_model(&app).ok_or_else(|| "Không tìm được thư mục lưu model.".to_string())?;
    let mut cho = vec![kho.join(&muc.file), kho.join(format!("{}.part", muc.file))];
    if let Some(cu) = kho_cu(&app).filter(|c| *c != kho) {
        cho.push(cu.join(&muc.file));
    }
    for p in cho {
        if p.is_file() {
            std::fs::remove_file(&p).map_err(|e| format!("Không xoá được {}: {e}", p.display()))?;
        }
    }
    drop(ban);
    Ok(whisper_status(app))
}

/// CHỌN model dùng cho lượt nghe — chỉ nhận id có trong catalog; ghi vào `whisper-settings.json`.
#[tauri::command]
pub fn whisper_chon_model(app: AppHandle, id: String) -> Result<TrangThaiNghe, String> {
    muc_theo_id(&id)?;
    let mut cai_dat = doc_cai_dat(&app);
    cai_dat.model = Some(id);
    ghi_cai_dat(&app, &cai_dat)?;
    Ok(whisper_status(app))
}

/// Hộp thoại chọn thư mục kho — trả đường, CHƯA persist (UI xác nhận rồi gọi `whisper_dat_kho`).
#[tauri::command]
pub async fn whisper_chon_kho(app: AppHandle) -> Result<Option<PathBuf>, String> {
    // `blocking_pick_folder` cấm chạy trên main thread — spawn_blocking, đúng lệ MiniMax/SDCPP.
    let chon = tauri::async_runtime::spawn_blocking(move || app.dialog().file().blocking_pick_folder())
        .await
        .map_err(|e| format!("dialog: {e}"))?;
    Ok(chon.and_then(|p| p.into_path().ok()))
}

/// ĐỔI kho (`chuyen_file = false`: chỉ TRỎ) hoặc DỜI kho (`true`: chép → so size + sha256 → xoá
/// nguồn, tiến độ qua `phude-progress` task `whisper-doi-kho`). Từ chối khi bận hoặc thiếu chỗ.
/// Model đang nằm ở kho cũ (`appDataDir/whisper-models`) cũng được dời theo — đó chính là lý do
/// người dùng bấm «dời».
#[tauri::command]
pub async fn whisper_dat_kho(app: AppHandle, kho: String, chuyen_file: bool) -> Result<TrangThaiNghe, String> {
    let ban = giu_ban("đổi kho")?;
    let muon = PathBuf::from(&kho);
    if !muon.is_absolute() {
        return Err(format!("\"{kho}\" không phải đường tuyệt đối."));
    }
    std::fs::create_dir_all(&muon).map_err(|e| format!("Không tạo được kho: {e}"))?;
    // Soát quyền ghi THẬT bằng file thăm dò — metadata trên macOS (ổ ngoài, thư mục bị TCC che)
    // không đọc tin cậy được (bài học tri-state quyền ghi, audit 17/08).
    let tham_do = muon.join(".sky-write-probe");
    std::fs::write(&tham_do, b"probe").map_err(|e| format!("Kho không ghi được: {e}"))?;
    let _ = std::fs::remove_file(&tham_do);

    let hien = kho_model(&app).ok_or_else(|| "Không tìm được kho hiện tại.".to_string())?;
    if chuyen_file && muon != hien {
        let cu = kho_cu(&app).filter(|c| *c != hien);
        let mut viec: Vec<(PathBuf, PathBuf, &'static MucWhisper)> = Vec::new();
        for muc in &catalog().artifacts {
            let dich = muon.join(&muc.file);
            if dung_size(&dich, muc.size) {
                continue;
            }
            let nguon = [Some(hien.join(&muc.file)), cu.as_ref().map(|c| c.join(&muc.file))]
                .into_iter()
                .flatten()
                .find(|p| dung_size(p, muc.size));
            if let Some(n) = nguon {
                viec.push((n, dich, muc));
            }
        }
        let tong: u64 = viec.iter().map(|(_, _, m)| m.size).sum();
        // Lề 256 MiB cho metadata/journal của filesystem đích.
        const LE: u64 = 256 * 1024 * 1024;
        let trong = dung_luong_trong(&muon);
        if trong < tong.saturating_add(LE) {
            return Err(format!(
                "Ổ đích chỉ còn {} MB trống, cần {} MB để dời model.",
                trong / 1_000_000,
                tong.saturating_add(LE) / 1_000_000
            ));
        }
        let app_doi = app.clone();
        let kq = tauri::async_runtime::spawn_blocking(move || -> Result<(), String> {
            let mut da: u64 = 0;
            for (nguon, dich, muc) in &viec {
                let da_truoc = da;
                doi_file(nguon, dich, muc.size, Some(&muc.sha256), &mut |chep| {
                    let pt = (da_truoc.saturating_add(chep)) as f64 * 100.0 / tong.max(1) as f64;
                    phat_tien_do(&app_doi, "whisper-doi-kho", pt, format!("Đang dời {}… {pt:.0}%", muc.label), "doi-kho", None);
                })?;
                da = da.saturating_add(muc.size);
            }
            Ok(())
        })
        .await
        .map_err(|e| format!("Lượt dời không khởi động được: {e}"))?;
        if let Err(e) = kq {
            phat_tien_do(&app, "whisper-doi-kho", 0.0, e.clone(), "doi-kho", Some("loi"));
            return Err(e);
        }
        phat_tien_do(&app, "whisper-doi-kho", 100.0, "Đã dời model.".into(), "doi-kho", Some("xong"));
    }
    let mut cai_dat = doc_cai_dat(&app);
    cai_dat.kho = Some(muon);
    ghi_cai_dat(&app, &cai_dat)?;
    drop(ban);
    Ok(whisper_status(app))
}

/* ═══════════════════════════════════════════════════════════════════════════════════════════
   NGHE RA CHỮ
   ═══════════════════════════════════════════════════════════════════════════════════════════ */

/// NGHE RA CHỮ — chạy `whisper-cli` với argv do TS dựng, trả về stderr: ĐỦ các dòng `vad_segment_info`
/// (bảng đổi giờ VAD cho mốc từng từ, HM-FC-18) nối trước 8 000 ký tự cuối (số đo thời gian, câu lỗi).
///
/// Người gọi đọc file `.srt` bằng `read_text_file` sau đó: whisper ghi thẳng ra đĩa (`-osrt -of`),
/// và một file trên đĩa là thứ Đại ca còn giữ được cả khi app hỏng — đúng lý do `.srt` là định
/// dạng LÀM VIỆC.
///
/// `tiep_noi` (R08): lượt nghe là chặng SAU của việc «nghe ra chữ» (sau tách WAV + đo, hoặc là lượt thử lại) ⇒
/// không xoá bia mộ, gặp bia mộ thì trả «Cancelled» mà KHÔNG spawn whisper-cli — `Running::mo_chang`, gọi TRƯỚC spawn.
/// `luot` (R08, 25/09): mã lượt của việc — cú Huỷ mang đúng mã ấy đã tới thì không spawn.
#[tauri::command]
pub async fn nghe_ra_chu(
    app: AppHandle,
    running: State<'_, Running>,
    task_id: String,
    args: Vec<String>,
    tiep_noi: Option<bool>,
    luot: Option<String>,
) -> Result<String, String> {
    let bin = find_binary("whisper-cli").ok_or_else(|| {
        "Không tìm thấy bộ nghe (whisper-cli). Chạy: bash app/dong-goi-whisper.sh".to_string()
    })?;
    running.mo_chang(&task_id, tiep_noi.unwrap_or(false), luot.as_deref())?;
    // Nhóm riêng — cùng lẽ curl ở `tai_model_lo`.
    let child = lenh_nhom(bin)
        .args(&args)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("Không chạy được bộ nghe: {e}"))?;

    let app_chay = app.clone();
    let running_chay = running.nhan_ban();
    let id = task_id.clone();
    tauri::async_runtime::spawn_blocking(move || {
        // HM-FC-18: whisper.cpp v1.9.3 KHÔNG đổi giờ token về giờ gốc khi bật `--vad` — bảng đổi giờ chỉ
        // có trong stderr (`vad_segment_info: …`, mỗi khúc tiếng một dòng, in TRƯỚC lượt nghe). `chu` chỉ
        // giữ 8 000 ký tự CUỐI, băng lễ dài là mất đầu bảng ⇒ giữ riêng ĐỦ các dòng ấy, nối lên trước.
        let mut bang_vad = String::new();
        let duoi = chay_va_theo_doi(&app_chay, &running_chay, &id, child, "nghe", |line, phat| {
            if line.contains("vad_segment_info:") {
                bang_vad.push_str(line);
                bang_vad.push('\n');
            }
            // whisper-cli với `-pp` in `whisper_print_progress_callback: progress = 45%`.
            if let Some(vi_tri) = line.find("progress =") {
                let so: String = line[vi_tri + 10..]
                    .trim()
                    .chars()
                    .take_while(|c| c.is_ascii_digit())
                    .collect();
                if let Ok(pt) = so.parse::<f64>() {
                    phat(pt, format!("Đang nghe… {pt:.0}%"));
                }
            }
        })?;
        Ok(bang_vad + &duoi)
    })
    .await
    .map_err(|e| format!("Lượt nghe không khởi động được: {e}"))?
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Catalog nhúng phải parse được, mặc định là turbo, ba model đều có size + sha256 64 hex,
    /// tên file KHÔNG là đường đi, và KHÔNG có `large-v3` f16 3 GB (quyết định 3) hay PhoWhisper.
    #[test]
    fn catalog_ghim_du_ba_model_va_mac_dinh_turbo() {
        let c = catalog();
        assert_eq!(c.default_id, "ggml-large-v3-turbo-q5_0");
        assert_eq!(c.artifacts.len(), 3);
        for m in &c.artifacts {
            assert!(m.url.ends_with(&m.file), "{}: url phải kết bằng tên file", m.id);
            assert_eq!(m.sha256.len(), 64, "{}: sha256 phải 64 hex", m.id);
            assert!(m.sha256.chars().all(|c| c.is_ascii_hexdigit()));
            assert!(m.size > 0);
            assert!(!m.file.contains('/') && !m.file.contains('\\') && m.file.ends_with(".bin"));
            assert!(!m.file.to_ascii_lowercase().contains("phowhisper"));
            assert_ne!(m.file, "ggml-large-v3.bin", "không đưa bản f16 3 GB");
            assert!(m.min_ram_gb >= 1);
        }
        assert_eq!(muc_theo_id("ggml-large-v3-turbo-q5_0").unwrap().size, 574_041_195);
        assert!(muc_theo_id("../etc/passwd").is_err());
    }

    /// §N3 cho whisper — bản sao đủ tổ hợp của `paths::kho_chung_rong_khong_cuop_kho_cu_dang_co_model`.
    #[test]
    fn kho_chung_rong_khong_cuop_kho_cu_dang_co_model_whisper() {
        let cu = PathBuf::from("/tmp/sky-test/whisper-models");
        let chung = Path::new(KHO_CHUNG);
        // AI_LIBRARY có mặt nhưng TRỐNG, model nằm ở kho cũ → giữ kho cũ.
        assert_eq!(kho_mac_dinh_voi(true, false, true, cu.clone()), cu);
        // AI_LIBRARY có model → nó thắng, dù kho cũ có hay không.
        assert_eq!(kho_mac_dinh_voi(true, true, true, cu.clone()), chung);
        assert_eq!(kho_mac_dinh_voi(true, true, false, cu.clone()), chung);
        // Máy mới: cả hai trống → chỗ mới là đúng chỗ.
        assert_eq!(kho_mac_dinh_voi(true, false, false, cu.clone()), chung);
        // Không có AI_LIBRARY thì mọi đường về kho cũ.
        assert_eq!(kho_mac_dinh_voi(false, false, false, cu.clone()), cu);
        assert_eq!(kho_mac_dinh_voi(false, true, true, cu.clone()), cu);
    }

    fn muc_gia(size: u64) -> MucWhisper {
        MucWhisper {
            id: "gia".into(),
            file: "gia.bin".into(),
            label: "Giả".into(),
            url: "http://127.0.0.1:9/gia.bin".into(),
            size,
            sha256: "0".repeat(64),
            license: "MIT".into(),
            min_ram_gb: 1,
            compatible_with: "test".into(),
        }
    }

    /// Khám model: kho hiện hành trống nhưng kho cũ có đúng size ⇒ `da-cai` trỏ vào kho cũ (không
    /// tải lại); `.part` ⇒ `dang-tai`; file lệch byte ⇒ `sai-co` chứ KHÔNG là đã cài.
    #[test]
    fn xet_model_doc_kho_cu_va_part_va_sai_co() {
        let goc = std::env::temp_dir().join(format!("sky-phude-xet-{}", std::process::id()));
        let kho = goc.join("moi");
        let cu = goc.join("cu");
        std::fs::create_dir_all(&kho).unwrap();
        std::fs::create_dir_all(&cu).unwrap();
        let muc = muc_gia(5);

        assert_eq!(xet_model(&kho, Some(&cu), &muc).trang_thai, "chua-cai");

        std::fs::write(cu.join("gia.bin"), b"12345").unwrap();
        let tt = xet_model(&kho, Some(&cu), &muc);
        assert_eq!(tt.trang_thai, "da-cai");
        assert_eq!(tt.duong.as_deref(), Some(cu.join("gia.bin").to_string_lossy().as_ref()));

        std::fs::write(kho.join("gia.bin.part"), b"12").unwrap();
        std::fs::remove_file(cu.join("gia.bin")).unwrap();
        let tt = xet_model(&kho, Some(&cu), &muc);
        assert_eq!((tt.trang_thai, tt.byte_co), ("dang-tai", 2));

        std::fs::write(kho.join("gia.bin"), b"1234").unwrap();
        assert_eq!(xet_model(&kho, Some(&cu), &muc).trang_thai, "sai-co");

        let _ = std::fs::remove_dir_all(&goc);
    }

    /// Cửa bận: vé thứ hai bị từ chối khi vé đầu còn sống, và nhả khi vé đầu rơi.
    #[test]
    fn giu_ban_mot_viec_mot_luc() {
        let ve = giu_ban("thử").unwrap();
        assert!(giu_ban("thử").is_err());
        drop(ve);
        assert!(giu_ban("thử").is_ok());
    }
}
