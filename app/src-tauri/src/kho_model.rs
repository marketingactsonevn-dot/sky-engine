//! MÁY TẢI MODEL DÙNG CHUNG — một sự thật cho bảy họ (12/09, phát hiện C43).
//!
//! =================================================================================================
//! VÌ SAO FILE NÀY TỒN TẠI: «CÓ MẤY VẬT CÙNG MANG SỰ THẬT NÀY?» = 7
//! =================================================================================================
//! Trước lượt 12/09, câu trả lời cho «một model được tải, kiểm băm và công nhận THẾ NÀO» nằm ở
//! BẢY chỗ: `depth.rs` · `esrgan.rs` · `facerestore.rs` · `gdino.rs` · `sam.rs` · `yolox.rs` và
//! phần tải của `sdcpp.rs`. Đo bằng diff sau khi chuẩn hoá tên riêng: 81–85 % trùng nhau, và thân
//! `*_dat_kho` của sáu họ trùng nhau TỪNG KÝ TỰ trừ chú thích (đo lại 12/09 bằng `diff`, 0 dòng
//! lệch với yolox ở depth · esrgan · facerestore · sam).
//!
//! The risk was never a wrong copy — it is the NEXT edit touching six of seven: «a recurring bug
//! is an architecture bug», the pattern paid for with the three-door `isMuted` flag
//! (`docs/BAY-FAST-CUT.md` §C-48). `check:rust:khuon` RK-02 keeps a CEILING on that count, and
//! the ceiling may only go DOWN.
//!
//! =================================================================================================
//! CÁI GÌ RÚT VÀO ĐÂY, CÁI GÌ Ở LẠI FILE HỌ
//! =================================================================================================
//! **VÀO ĐÂY (phần CHUNG):** đọc/ghi file cài đặt kho · dò file trọng số trên đĩa · hộp thoại chọn
//! thư mục · mở Finder · xoá trọng số · dời kho có kiểm · sổ tiến trình con + bia mộ (§N6) · vòng
//! `curl --continue-at` ghi `.dangtai` · kiểm độ dài + SHA-256 · đổi tên nguyên tử · huỷ · dọn lúc
//! thoát.
//!
//! **Ở LẠI FILE HỌ (phần RIÊNG):** bảng `TRONG_SO` (danh sách trắng ghim ở tầng Rust — webview
//! KHÔNG BAO GIỜ truyền URL/tên/hash vào) · hằng kho chung · tên file cài đặt (hợp đồng với engine
//! Python) · biên an toàn dung lượng · tên kênh sự kiện · struct `Kho*` trả cho UI và hàm thuần
//! `xet_kho` dựng nó · mọi phép thử về giấy phép và xuất xứ trọng số.
//!
//! Đó là lý do `HoModel` là một BẢNG dữ liệu chứ không phải một trait: bảy họ khác nhau ở DỮ LIỆU,
//! không khác nhau ở hành vi. Ép chúng vào một trait là mời người sau ghi đè một bước của vòng tải.
//!
//! =================================================================================================
//! BỐN BẤT BIẾN ĐÃ TRẢ GIÁ — GỘP KHÔNG ĐƯỢC LÀM MẤT CÁI NÀO
//! =================================================================================================
//! **(1) DANH SÁCH TRẮNG GHIM Ở TẦNG RUST.** Không nhận URL/tên/hash từ webview; nếu không, giao
//! diện biến bộ tải model thành một lệnh tải file tuỳ ý mang quyền của app.
//!
//! **(2) SỔ GHI TRƯỚC KHI SPAWN, KHÔNG PHẢI SAU (§N6).** `dang_ky_con` tra bia mộ và ghi con trong
//! CÙNG một critical section. Repo đã vá BẢY bản sao của cùng một lỗi: sổ ghi SAU việc chậm ⇒ cú
//! huỷ về sớm không có chỗ cắm bia mộ ⇒ tiến trình chạy tiếp tới hết.
//!
//! **(3) `.dangtai` + `--continue-at`.** Một bộ tải phải tải lại từ đầu là một bộ tải người ta
//! không dám bấm lần hai.
//!
//! **(4) KIỂM SHA-256 TRƯỚC KHI ĐỔI TÊN, VÀ CỬA HUỶ THẮNG TRƯỚC `rename`.** File chỉ được mang
//! tên engine nhìn thấy sau khi đúng CẢ độ dài LẪN băm. Một `.onnx` tải cụt vẫn `is_file()` — và
//! triệu chứng duy nhất sẽ là một câu lỗi ONNX ở tận trong engine, nhiều phút sau cú bấm.
//!
//! =================================================================================================
//! NĂM MÃ LỖI LÀ MỘT HỢP ĐỒNG VỚI MÀN HÌNH (C41)
//! =================================================================================================
//! `thieu-dung-luong:{trong}:{con_lai}` · `sai-bam: {ten}` · `thieu-byte:{ten}:{nhan}:{byte}` ·
//! `tai-that-bai: {ten}` · `khong-chay-duoc-curl: {e}`. `app/src/lib/model/loiTaiCopy.ts` đọc đúng
//! năm tiền tố này để chọn câu nói cho người dùng, và `check:model:loitai` canh cả hai đầu. Đổi
//! một chữ ở đây là đổi cả câu trên màn hình — sửa kèm bảng bên TS, đừng sửa một đầu.
//!
//! **KHÔNG gộp `minimax/download.rs` vào đây**: nó resume `.part` theo hợp đồng khác («thoát thì
//! dừng tử tế») và có đường đo đĩa riêng. Hai máy khác nhau, không phải hai bản sao.

use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::process::{Child, Stdio};
use std::sync::{Arc, Mutex, MutexGuard};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_dialog::DialogExt;

use crate::lenh::{dung_nhom, lenh, lenh_nhom, ConNhom, HAN_TERM_MAC_DINH};

/// Một file trọng số trong danh sách trắng.
pub struct TrongSo {
    pub ten: &'static str,
    pub byte: u64,
    pub sha256: &'static str,
    pub url: &'static str,
}

/// SỔ TAY CỦA MỘT HỌ MODEL — toàn bộ phần RIÊNG, dưới dạng dữ liệu.
///
/// `&'static` khắp nơi có chủ ý: bảng này phải sống qua một `spawn_blocking`, và một `static HO`
/// trong file họ vừa làm được điều đó vừa giữ danh sách trắng ở tầng Rust (bất biến 1).
pub struct HoModel {
    /// Tên họ trong thông điệp lỗi/log. Không lên màn hình.
    pub ten_ho: &'static str,
    /// Kho mặc định của cả máy — PHẢI trùng TỪNG KÝ TỰ với hằng cùng tên bên engine Python và
    /// bên TS. Lệch một ký tự thì màn hình báo «đã có model» còn engine đi tìm ở thư mục khác.
    pub kho_chung: &'static str,
    /// Tên file cài đặt trong `~/Library/Application Support/SKY Engine/`. **Hợp đồng với engine
    /// Python** — nó đọc đúng file này để biết Boss đã dời kho đi đâu.
    pub ten_cai_dat: &'static str,
    pub trong_so: &'static [TrongSo],
    /// Tổng byte của bộ đủ. Phép thử `tong_byte_khop_bang` của mỗi họ canh nó khớp bảng.
    pub tong_byte: u64,
    /// Biên an toàn dung lượng trống, cộng thêm vào số byte CÒN PHẢI TẢI trước khi cho tải.
    pub bien_an_toan: u64,
    /// Kênh sự kiện tiến độ tải, ví dụ `yolox-tai`.
    pub kenh_tai: &'static str,
    /// Kênh sự kiện tiến độ dời kho, ví dụ `yolox-doi-kho`.
    pub kenh_doi_kho: &'static str,
}

/// Cài đặt máy của một kho — đúng MỘT trường, và tên trường là hợp đồng JSON với engine Python.
#[derive(Default, Serialize, Deserialize)]
struct CaiDatKho {
    /// `None` = chưa chọn ⇒ rơi về `HoModel::kho_chung`.
    kho: Option<PathBuf>,
}

fn duong_cai_dat(app: &AppHandle, ho: &HoModel) -> Option<PathBuf> {
    let home = app.path().home_dir().ok()?;
    Some(home.join("Library/Application Support/SKY Engine").join(ho.ten_cai_dat))
}

/// Kho ĐANG DÙNG — MỘT CỬA DUY NHẤT. Đọc thẳng `kho_chung` ở chỗ thứ hai là đúng cái bẫy
/// `sdcpp.rs` đã sập: một đường báo «đã có model», một đường đi tìm chỗ khác.
pub fn kho_dang_dung(app: &AppHandle, ho: &HoModel) -> PathBuf {
    duong_cai_dat(app, ho)
        .and_then(|d| std::fs::read_to_string(d).ok())
        .and_then(|s| serde_json::from_str::<CaiDatKho>(&s).ok())
        .and_then(|c| c.kho)
        .unwrap_or_else(|| PathBuf::from(ho.kho_chung))
}

/// File nào CÓ MẶT VÀ ĐỦ ĐỘ DÀI trong kho. Có đúng tên nhưng SAI ĐỘ DÀI vẫn là thiếu: chỉ hỏi
/// `is_file` thì một file tải cụt làm nút sáng lên, rồi cú bấm chết bằng một câu lỗi ONNX không ai
/// đọc ra, nhiều phút sau.
pub fn co_tren_dia(kho: &Path, ho: &HoModel) -> Vec<bool> {
    ho.trong_so
        .iter()
        .map(|t| {
            std::fs::metadata(kho.join(t.ten))
                .map(|m| m.is_file() && m.len() == t.byte)
                .unwrap_or(false)
        })
        .collect()
}

/// Tên những file còn thiếu — để câu trên màn hình nói được «thiếu cái nào», không chỉ «thiếu».
pub fn thieu(ho: &HoModel, co_file: &[bool]) -> Vec<String> {
    ho.trong_so
        .iter()
        .zip(co_file.iter().copied())
        .filter(|(_, co)| !co)
        .map(|(t, _)| t.ten.to_string())
        .collect()
}

/// Hộp thoại chọn thư mục kho. Trả path đã chọn (CHƯA persist — UI xác nhận bằng `*_dat_kho`),
/// `None` nếu Boss bấm Huỷ.
pub async fn chon_kho(app: AppHandle) -> Result<Option<PathBuf>, String> {
    // `blocking_pick_folder` cấm chạy trên main thread — spawn_blocking, đúng lệ sdcpp/esrgan.
    let chon = tauri::async_runtime::spawn_blocking(move || app.dialog().file().blocking_pick_folder())
        .await
        .map_err(|e| format!("dialog: {e}"))?;
    Ok(chon.and_then(|p| p.into_path().ok()))
}

/// ĐẶT kho mới + persist. KHÔNG dời file hộ — đổi kho là TRỎ sang chỗ khác; muốn mang file theo
/// thì đó là `doi_kho_chuyen`.
pub fn ghi_kho(app: &AppHandle, ho: &HoModel, kho: &str) -> Result<(), String> {
    let muon = PathBuf::from(kho);
    if !muon.is_absolute() {
        return Err(format!("duong-khong-tuyet-doi: {kho}"));
    }
    std::fs::create_dir_all(&muon).map_err(|e| format!("khong-tao-duoc-kho: {e}"))?;
    // Soát quyền ghi THẬT bằng file thăm dò — metadata trên macOS (ổ ngoài, thư mục bị TCC che)
    // không đọc tin cậy được (bài học tri-state quyền ghi, audit 17/08).
    let tham_do = muon.join(".sky-write-probe");
    std::fs::write(&tham_do, b"probe").map_err(|e| format!("kho-khong-ghi-duoc: {e}"))?;
    let _ = std::fs::remove_file(&tham_do);

    let duong = duong_cai_dat(app, ho).ok_or_else(|| "khong-lay-duoc-home".to_string())?;
    let cha = duong.parent().ok_or_else(|| "cai-dat-khong-co-thu-muc-cha".to_string())?;
    std::fs::create_dir_all(cha).map_err(|e| format!("khong-tao-duoc-thu-muc-cai-dat: {e}"))?;
    // Ghi ATOMIC (tmp + rename cùng thư mục): app chết giữa cú ghi không được để lại JSON cụt —
    // và engine Python đọc CHÍNH file này, nên một JSON cụt là engine mất luôn đường tới kho.
    let tmp = duong.with_extension("json.tmp");
    let json = serde_json::to_string_pretty(&CaiDatKho { kho: Some(muon) })
        .map_err(|e| format!("serialize: {e}"))?;
    std::fs::write(&tmp, json).map_err(|e| format!("khong-ghi-duoc-cai-dat: {e}"))?;
    std::fs::rename(&tmp, &duong).map_err(|e| format!("khong-rename-duoc-cai-dat: {e}"))?;
    Ok(())
}

/// Mở kho trong Finder — tạo trước nếu chưa có để Finder không kêu «không tồn tại».
pub fn mo_kho(app: &AppHandle, ho: &HoModel) -> Result<(), String> {
    let kho = kho_dang_dung(app, ho);
    std::fs::create_dir_all(&kho).map_err(|e| format!("khong-tao-duoc-kho: {e}"))?;
    #[cfg(target_os = "macos")]
    {
        lenh("/usr/bin/open")
            .arg(&kho)
            .spawn()
            .map_err(|e| format!("khong-mo-duoc-finder: {e}"))?;
    }
    Ok(())
}

/// Trong kho còn file `.dangtai` là đang tải (hoặc tạm dừng) — xoá/dời lúc này là hỏng bộ tải.
pub fn kho_dang_tai_do(kho: &Path, ho: &HoModel) -> bool {
    ho.trong_so.iter().any(|t| kho.join(format!("{}.dangtai", t.ten)).exists())
}

/// XOÁ một file trọng số đã cài. Chỉ nhận đúng tên trong danh sách trắng — không bao giờ xoá file
/// lạ trong kho, kể cả khi webview xin — và xoá cả bản `.dangtai` cùng tên.
///
/// ⚠️ CỬA «ĐANG TẢI DỞ» SIẾT LẠI KHI GỘP (12/09): sáu họ từ chối khi kho còn BẤT CỨ `.dangtai`
/// nào; `sdcpp.rs` trước đây chỉ từ chối khi CHÍNH file ấy có `.dangtai`, tức xoá được file B
/// giữa lúc A đang tải — mà `A.dangtai` và `B` nằm cùng kho, cùng một lượt tải đang chạy. Lấy bản
/// CHẶT hơn cho cả bảy: luật kho chỉ cho SIẾT, không cho nới.
pub fn xoa_trong_so(app: &AppHandle, ho: &HoModel, ten: &str) -> Result<(), String> {
    if !ho.trong_so.iter().any(|t| t.ten == ten) {
        return Err(format!("khong-phai-file-trong-so: {ten}"));
    }
    let kho = kho_dang_dung(app, ho);
    if kho_dang_tai_do(&kho, ho) {
        return Err("dang-tai-do: tải xong hoặc huỷ tải trước khi xoá".into());
    }
    for f in [kho.join(ten), kho.join(format!("{ten}.dangtai"))] {
        if f.exists() {
            std::fs::remove_file(&f).map_err(|e| format!("khong-xoa-duoc {}: {e}", f.display()))?;
        }
    }
    Ok(())
}

/// Tiến độ dời kho — kênh riêng (`*-doi-kho`) để UI không lẫn với `*-tai`.
#[derive(Clone, Serialize)]
struct TienDoDoiKho {
    #[serde(rename = "phanTram")]
    phan_tram: f64,
    chu: String,
}

/// DỜI file sang kho mới: chép → so size + sha256 → xoá nguồn. Chỉ phần DỜI; việc trỏ lại cài đặt
/// vẫn do `ghi_kho` làm sau, ở file họ, để `*_doi_kho` giữ nguyên hợp đồng cũ với UI.
pub async fn doi_kho_chuyen(
    app: AppHandle,
    ho: &'static HoModel,
    cu: PathBuf,
    moi: PathBuf,
) -> Result<(), String> {
    if kho_dang_tai_do(&cu, ho) {
        return Err("dang-tai-do: tải xong hoặc huỷ tải trước khi dời kho".into());
    }
    tauri::async_runtime::spawn_blocking(move || -> Result<(), String> {
        let viec: Vec<&TrongSo> = ho.trong_so.iter().filter(|t| cu.join(t.ten).is_file()).collect();
        let tong: u64 = viec.iter().map(|t| t.byte).sum();
        let mut da: u64 = 0;
        for t in viec {
            let da_truoc = da;
            // Dùng lại `minimax::models::doi_file` — chép theo khối 8 MB, kiểm size + sha256 ở
            // đích RỒI mới xoá nguồn. Viết bản thứ hai của phép «dời có kiểm» là hẹn ngày một
            // trong hai bản quên bước kiểm.
            crate::minimax::models::doi_file(
                &cu.join(t.ten),
                &moi.join(t.ten),
                t.byte,
                Some(t.sha256),
                &mut |chep| {
                    let pt = (da_truoc.saturating_add(chep)) as f64 * 100.0 / tong.max(1) as f64;
                    let _ = app.emit(
                        ho.kenh_doi_kho,
                        TienDoDoiKho { phan_tram: pt, chu: format!("Đang dời {}… {pt:.0}%", t.ten) },
                    );
                },
            )?;
            da = da.saturating_add(t.byte);
        }
        Ok(())
    })
    .await
    .map_err(|e| format!("doi-kho-hong: {e}"))?
}

// ═════════════════════════════════════════════════════════════════════════════════════════════
// TẢI — SỔ CHẠY + BIA MỘ (§N6)
// ═════════════════════════════════════════════════════════════════════════════════════════════

/// VÌ SAO KHÔNG CHỈ GIỮ SỔ Ở JS: bia mộ bên JS chặn được cú bấm thứ hai, nhưng **không giết được
/// một tiến trình con** — chỉ tầng Rust cầm `Child`. Và ngược lại, sổ chỉ ở Rust thì UI không
/// khoá được nút lúc chưa có id. Hai tầng, hai việc khác nhau, không phải bản sao của nhau.
#[derive(Default)]
pub struct SoRust {
    /// Tiến trình con đang sống, theo id lượt — mỗi đứa có NGƯỜI TRÔNG (`lenh::ConNhom`, HM-KT-01):
    /// `thu_cho`/`cho` thấy con thoát là quét nhóm ngay, và một con rơi khỏi sổ mà chưa dừng
    /// (sổ bị drain, lỗi giữa chừng) thì `Drop` dừng nó.
    pub con: HashMap<String, ConNhom>,
    /// **BIA MỘ** — id đã bị huỷ khi CHƯA có con nào để giết. Cửa chốt ngay trước spawn đọc tập
    /// này; thiếu nó thì cú huỷ rơi vào quãng «tạo thư mục + đo ổ» biến mất không dấu vết.
    pub mo: HashSet<String>,
    /// App đang thoát ⇒ không nhận lượt mới nào nữa.
    pub dong: bool,
}

/// Sổ của MỘT họ. Mỗi họ bọc nó trong một newtype riêng để Tauri `State` phân biệt được bảy sổ —
/// dùng chung một `State` là cú Huỷ của họ này giết lượt tải của họ kia.
#[derive(Default, Clone)]
pub struct So(pub Arc<Mutex<SoRust>>);

impl So {
    pub fn arc(&self) -> Arc<Mutex<SoRust>> {
        self.0.clone()
    }
    pub fn khoa(&self) -> Result<MutexGuard<'_, SoRust>, String> {
        self.0.lock().map_err(|_| "so-hong".to_string())
    }
}

/// Giết một lượt chưa vào sổ (khe sau spawn). **Cả NHÓM, có hạn, có kiểm** — `lenh::dung_nhom`:
/// TERM cả nhóm → hỏi mỗi 5 ms tới `HAN_TERM_MAC_DINH` (120 ms, đúng con số bản `kill_group` cũ
/// ngủ CỨNG) → KILL nhóm nếu còn ai → `kill` + `wait` (bắt buộc: bỏ `wait` là để lại zombie giữ
/// slot pid). Con TRONG sổ thì dừng bằng `ConNhom::dung` — cùng thân hàm.
///
/// HM-KT-01: trước đó thân này là `kill_group` + `kill` + `wait`, và vì curl KHÔNG có nhóm
/// riêng nên cả hai lượt `/bin/kill` trả «No such process» — đo 20 lượt curl thật: trung vị
/// 133,0 ms, toàn bộ là giấc ngủ suông 120 ms + hai spawn (bẫy N-sexies-6). Số sau sửa ở
/// `huy_roi_luong`.
pub fn giet(c: &mut Child) {
    dung_nhom(c, HAN_TERM_MAC_DINH);
}

/// Tra mộ và ghi con trong MỘT critical section — cú Huỷ không lọt vào khe giữa spawn và insert.
/// `loai`/`chi_tiet` đi vào sổ tiến trình trên đĩa (HM-KT-25) qua `ConNhom::nhan`.
pub fn dang_ky_con(led: &Arc<Mutex<SoRust>>, id: &str, mut child: Child, loai: &str, chi_tiet: &str) -> Result<(), String> {
    let mut l = led.lock().map_err(|_| "so-hong".to_string())?;
    if l.dong || l.mo.remove(id) {
        drop(l);
        giet(&mut child);
        return Err("da-huy".into());
    }
    l.con.insert(id.to_string(), ConNhom::nhan(child, HAN_TERM_MAC_DINH, loai, chi_tiet));
    Ok(())
}

pub fn bam_sha256(path: &Path) -> Result<String, String> {
    // `/usr/bin/shasum` như `minimax::models` — không kéo một crate băm vào build chỉ để kiểm một
    // file. Khi mở lại Windows: xem dòng DA_XET tương ứng ở `check-windows-nguon.mjs`.
    let ra = lenh("/usr/bin/shasum")
        .args(["-a", "256"])
        .arg(path)
        .output()
        .map_err(|e| format!("khong-kiem-duoc-sha256: {e}"))?;
    if !ra.status.success() {
        return Err("khong-kiem-duoc-sha256".into());
    }
    Ok(String::from_utf8_lossy(&ra.stdout)
        .split_whitespace()
        .next()
        .unwrap_or_default()
        .to_ascii_lowercase())
}

/// Nhịp tải gửi cho UI. Tiến độ lấy từ ĐỘ DÀI FILE THẬT trên đĩa, không đọc chữ của curl — một bộ
/// đọc chữ tiến độ là một hợp đồng thứ hai phải nuôi.
#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct TienDoTai {
    id: String,
    trang_thai: String,
    file: String,
    da_tai: u64,
    tong: u64,
    file_da_tai: u64,
    file_tong: u64,
}

fn phat_tai(
    app: &AppHandle,
    ho: &HoModel,
    id: &str,
    trang_thai: &str,
    muc: &TrongSo,
    da_xong: u64,
    file_da_tai: u64,
) {
    let _ = app.emit(
        ho.kenh_tai,
        TienDoTai {
            id: id.to_string(),
            trang_thai: trang_thai.to_string(),
            file: muc.ten.to_string(),
            da_tai: da_xong.saturating_add(file_da_tai.min(muc.byte)),
            tong: ho.tong_byte,
            file_da_tai,
            file_tong: muc.byte,
        },
    );
}

/// SỐ BYTE CÒN PHẢI TẢI — hàm THUẦN, nhận «đích dài bao nhiêu, part dài bao nhiêu» làm đối số
/// (§N-bis-1: trong một `#[test]`, mọi câu hỏi về thế giới bên ngoài phải là đối số).
///
/// Vì sao tách: con số này là VẾ TRÁI của cửa «đủ chỗ chưa», và cửa ấy sinh ra mã lỗi
/// `thieu-dung-luong` — câu trên màn hình nói «đĩa đầy» hay không phụ thuộc thẳng vào nó.
pub fn con_lai_phai_tai(ho: &HoModel, dich_len: &[Option<u64>], part_len: &[u64]) -> u64 {
    let mut con_lai = 0u64;
    for (i, muc) in ho.trong_so.iter().enumerate() {
        if dich_len.get(i).copied().flatten() == Some(muc.byte) {
            continue;
        }
        let p = part_len.get(i).copied().unwrap_or(0);
        con_lai = con_lai.saturating_add(muc.byte.saturating_sub(p.min(muc.byte)));
    }
    con_lai
}

/// TẢI cả bộ trọng số. File dở mang đuôi `.dangtai`; mạng đứt thì lần sau nối đúng byte. Chỉ sau
/// khi đúng CẢ kích thước LẪN SHA-256 mới đổi tên nguyên tử thành file engine nhìn thấy.
///
/// NĂM MÃ LỖI ra khỏi hàm này là hợp đồng với `loiTaiCopy.ts` — xem khối đầu file.
pub async fn tai(app: AppHandle, so: &So, ho: &'static HoModel, id: String) -> Result<(), String> {
    let kho = kho_dang_dung(&app, ho);
    std::fs::create_dir_all(&kho).map_err(|e| format!("khong-tao-duoc-kho: {e}"))?;

    let dich_len: Vec<Option<u64>> = ho
        .trong_so
        .iter()
        .map(|m| std::fs::metadata(kho.join(m.ten)).map(|x| x.len()).ok())
        .collect();
    let part_len: Vec<u64> = ho
        .trong_so
        .iter()
        .map(|m| {
            std::fs::metadata(kho.join(format!("{}.dangtai", m.ten)))
                .map(|x| x.len())
                .unwrap_or(0)
        })
        .collect();
    let con_lai = con_lai_phai_tai(ho, &dich_len, &part_len);
    let trong = crate::minimax::models::dung_luong_trong(&kho);
    if trong < con_lai.saturating_add(ho.bien_an_toan) {
        return Err(format!("thieu-dung-luong:{trong}:{con_lai}"));
    }

    let led = so.arc();
    let app_tai = app.clone();
    let id_tai = id.clone();
    let ket_qua = tauri::async_runtime::spawn_blocking(move || -> Result<(), String> {
        let mut da_xong = 0u64;
        for muc in ho.trong_so {
            let dich = kho.join(muc.ten);
            if std::fs::metadata(&dich).map(|m| m.len()).ok() == Some(muc.byte) {
                da_xong = da_xong.saturating_add(muc.byte);
                continue;
            }
            // Cửa chốt trước mỗi file: cú Huỷ lúc không có curl để giết sẽ để lại bia mộ.
            {
                let mut l = led.lock().map_err(|_| "so-hong".to_string())?;
                if l.dong || l.mo.remove(&id_tai) {
                    return Err("da-huy".into());
                }
            }

            let part = kho.join(format!("{}.dangtai", muc.ten));
            // `.dangtai` DÀI HƠN file thật = rác của một lượt hỏng (hoặc URL đổi). `--continue-at`
            // trên nó sẽ xin một dải byte không tồn tại và curl trả 416 khó đọc — xoá, tải lại.
            if std::fs::metadata(&part).map(|m| m.len()).unwrap_or(0) > muc.byte {
                let _ = std::fs::remove_file(&part);
            }
            let file_dau = std::fs::metadata(&part).map(|m| m.len()).unwrap_or(0);
            phat_tai(&app_tai, ho, &id_tai, "dang-tai", muc, da_xong, file_dau);

            let child = lenh_curl(&part, muc.url)
                .spawn()
                .map_err(|e| format!("khong-chay-duoc-curl: {e}"))?;
            dang_ky_con(&led, &id_tai, child, "tai-model", &part.to_string_lossy())?;
            // CANH TREO (HM-AI-10): «có tiếng» = `.dangtai` LỚN LÊN. curl không có
            // `--speed-limit`, nên mạng rớt giữa chừng là một curl sống mà đứng im tới hạn TCP của
            // hệ điều hành — đúng ca «ổ mạng rớt» của đặc tả. Chỉ cảnh báo; vé rơi hết file này.
            let canh = crate::giamsat::theo("model", &id_tai, "tai");
            let mut byte_truoc = file_dau;

            loop {
                let file_da_tai = std::fs::metadata(&part).map(|m| m.len()).unwrap_or(0);
                if file_da_tai != byte_truoc {
                    byte_truoc = file_da_tai;
                    canh.co_tieng();
                }
                phat_tai(&app_tai, ho, &id_tai, "dang-tai", muc, da_xong, file_da_tai);
                let da_thoat = {
                    let mut l = led.lock().map_err(|_| "so-hong".to_string())?;
                    let Some(c) = l.con.get_mut(&id_tai) else { return Err("da-huy".into()) };
                    c.thu_cho().map_err(|e| format!("wait: {e}"))?
                };
                if let Some(status) = da_thoat {
                    let mut l = led.lock().map_err(|_| "so-hong".to_string())?;
                    l.con.remove(&id_tai);
                    if !status.success() {
                        return Err(format!("tai-that-bai: {}", muc.ten));
                    }
                    break;
                }
                std::thread::sleep(std::time::Duration::from_millis(250));
            }

            let nhan = std::fs::metadata(&part).map(|m| m.len()).unwrap_or(0);
            if nhan != muc.byte {
                if nhan > muc.byte {
                    let _ = std::fs::remove_file(&part);
                }
                return Err(format!("thieu-byte:{}:{nhan}:{}", muc.ten, muc.byte));
            }
            phat_tai(&app_tai, ho, &id_tai, "dang-kiem", muc, da_xong, nhan);
            if bam_sha256(&part)? != muc.sha256 {
                // XOÁ bản tải dở: băm sai nghĩa là byte trên đĩa không phải model này, nối tiếp
                // vào nó chỉ sinh thêm rác. Hệ quả người dùng phải thấy: lần bấm sau tải LẠI TỪ
                // ĐẦU, không phải «tiếp tục từ chỗ đang dở» — `loiTaiCopy.ts` nói đúng câu ấy.
                let _ = std::fs::remove_file(&part);
                return Err(format!("sai-bam: {}", muc.ten));
            }
            // Huỷ trong lúc băm vẫn phải thắng TRƯỚC khi file được công nhận.
            {
                let mut l = led.lock().map_err(|_| "so-hong".to_string())?;
                if l.dong || l.mo.remove(&id_tai) {
                    return Err("da-huy".into());
                }
            }
            if dich.exists() {
                std::fs::remove_file(&dich).map_err(|e| format!("khong-xoa-duoc-file-sai: {e}"))?;
            }
            std::fs::rename(&part, &dich).map_err(|e| format!("khong-doi-ten-duoc: {e}"))?;
            da_xong = da_xong.saturating_add(muc.byte);
            phat_tai(&app_tai, ho, &id_tai, "xong-file", muc, da_xong.saturating_sub(muc.byte), muc.byte);
        }
        Ok(())
    })
    .await
    // Mã lỗi mang TÊN HỌ: bảy họ nay dùng chung một máy tải, nên một `join` hỏng mà chỉ nói
    // «join» là một câu lỗi không chỉ được về file nào. `join:` không nằm trong năm mã hợp đồng
    // với `loiTaiCopy.ts`, nên thêm tên họ vào đây không đổi câu nào trên màn hình.
    .map_err(|e| format!("join {}: {e}", ho.ten_ho))?;

    // Không để mộ của lượt cũ giết oan lần bấm kế tiếp.
    if let Ok(mut l) = so.khoa() {
        l.con.remove(&id);
        l.mo.remove(&id);
    }
    ket_qua
}

/// Lệnh `curl` tải MỘT file trọng số, CHƯA spawn — tách ra (HM-KT-01) để máy đo cú Huỷ đẻ
/// curl qua ĐÚNG cấu hình của `tai` thay vì một bản chép cho tiện (cùng lệ `sdcpp::lenh_sd_cli`).
fn lenh_curl(part: &Path, url: &str) -> std::process::Command {
    // NHÓM RIÊNG (HM-KT-01 mũi 1, đóng N-sexies-6 CÙNG LƯỢT với chỗ dừng theo nhóm).
    let mut cmd = lenh_nhom("/usr/bin/curl");
    cmd.args([
        "-L", "--fail", "--retry", "3", "--retry-delay", "2",
        "--continue-at", "-", "--output",
    ])
    .arg(part)
    .arg(url)
    .stdin(Stdio::null())
    .stdout(Stdio::null())
    .stderr(Stdio::null());
    cmd
}

/// Việc mà cú Huỷ đã LÀM ĐƯỢC. Hai họ đang trả hai bộ chữ khác nhau ra IPC (`da-giet` /
/// `da-cam-bia-mo` cho sáu họ, `giet-tien-trinh` / `cam-bia-mo` cho sdcpp) — enum này giữ phần
/// QUYẾT ĐỊNH ở một chỗ mà không đụng vào hợp đồng chữ của từng họ.
pub enum KetQuaHuy {
    DaGiet,
    CamBiaMo,
}

/// HUỶ, NHƯNG RỜI LUỒNG CHÍNH (12/09, phát hiện C42 — đây là ca DUY NHẤT đo được là dài).
///
/// ĐO ĐƯỢC, có đối chứng dương (`sleep(120 ms)` → 128,5 ms trên cùng đồng hồ), 9 lượt lấy trung
/// vị, trên máy đo 12/09:
///
/// ```text
///   ① *_kho_san_sang  1 read_to_string + 4 metadata →   0,019 ms
///   ② *_dat_kho       create_dir+probe+write+rename →   0,194 ms
///   ③ *_mo_kho        create_dir + spawn            →   1,326 ms
///   ④ *_huy (CÓ con)  kill_group + kill + wait      → 131,636 ms  ⟵ 7,9 KHUNG HÌNH
///   ⑤ *_huy (chưa có) chỉ cắm bia mộ                →   0,000 ms
/// ```
///
/// **24/09 (HM-KT-01) — ④ đo lại sau khi dừng qua `ConNhom::dung`** (curl + sd-cli có nhóm riêng,
/// TERM nhóm → hỏi 5 ms → KILL nếu còn → kiểm): curl thật 20 lượt (`do_huy_curl_that`) trung vị
/// **7,6 ms** (5,9–8,8; trước 133,0); sd-cli thật trong pha nạp 20 lượt (`sdcpp::do_huy_sd_cli_that`)
/// **7,6 ms** (lớn nhất 8,5; trước 134,4). VẪN giữ cửa `async` này: ca con lờ TERM chặn tới 120 ms
/// + 250 ms hạn kiểm, và đó vẫn là 22 khung nếu chạy trên luồng chính.
///
/// ④ không cần một ổ SMB đã rớt để tái hiện — nó dài **theo thiết kế**: `lenh::kill_group` ngủ
/// CỨNG 120 ms giữa TERM và KILL, cộng hai lượt spawn `/bin/kill` và một `wait()`. Một
/// `#[tauri::command]` khai `fn` chạy THẲNG trên luồng chính của wry, nên mỗi cú bấm Huỷ là
/// ~8 khung hình rơi: nút không kịp đổi trạng thái, thanh tiến độ của lô render đang chạy đứng
/// theo, và trông y như app treo đúng lúc người dùng vừa xin nó dừng.
///
/// Nên bảy lệnh `*_huy` đi qua CỬA NÀY. Ba phép ① ② ③ ở lại đồng bộ và được ghi NỢ kèm số: dưới
/// 16,7 ms (một khung 60 fps) tới 880 lần, và ca «ổ ngoài đã rớt» làm chúng dài thì **chưa dựng
/// lại được** trên máy đo (`mount | grep smb` rỗng) — luật kho: chưa dựng lại được là điều kiện
/// DỪNG, không phải lý do đổi 50 chữ ký.
pub async fn huy_roi_luong(so: &So, id: String) -> Result<KetQuaHuy, String> {
    let so = so.clone();
    tauri::async_runtime::spawn_blocking(move || huy(&so, id))
        .await
        .map_err(|e| format!("huy-hong: {e}"))?
}

/// Cú bấm Huỷ — thân ĐỒNG BỘ. Gọi thẳng nó từ một `#[tauri::command]` khai `fn` là treo luồng
/// chính 131 ms; đường đúng là `huy_roi_luong`. **Đường «chưa có gì để giết» mới là đường quan trọng**: suốt quãng tạo thư mục và
/// đo ổ chưa có pid nào, mà đó lại chính là quãng Boss hay bấm Huỷ nhất (màn hình đang câm).
/// Giết NGOÀI khoá — kill+wait có thể lâu, giữ khoá là chặn cả cú huỷ kế tiếp.
pub fn huy(so: &So, id: String) -> Result<KetQuaHuy, String> {
    let mut con = {
        let mut l = so.khoa()?;
        match l.con.remove(&id) {
            Some(c) => Some(c),
            None => {
                l.mo.insert(id);
                None
            }
        }
    };
    match con.as_mut() {
        Some(c) => {
            let k = c.dung();
            // Một dòng nhật ký cho mỗi cú Huỷ có con — hiếm, và là bằng chứng duy nhất khi Boss
            // hỏi «bấm Huỷ rồi mà quạt vẫn chạy»: nhóm không sạch thì dòng này nói thẳng.
            eprintln!(
                "[kho_model] huỷ: {:?} sau {:.1} ms{}",
                k.cach,
                k.ms,
                if k.sach { "" } else { " — NHÓM CHƯA SẠCH, còn tiến trình sống" }
            );
            Ok(KetQuaHuy::DaGiet)
        }
        None => Ok(KetQuaHuy::CamBiaMo),
    }
}

/// App thoát: đóng sổ rồi giết mọi tiến trình còn sống. Gọi từ `RunEvent::Exit`.
pub fn dong_het(so: &So) {
    let Ok(mut l) = so.0.lock() else { return };
    l.dong = true;
    for (_, mut c) in l.con.drain() {
        c.dung();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    static TRONG_SO_GIA: [TrongSo; 2] = [
        TrongSo { ten: "a.onnx", byte: 100, sha256: "aa", url: "https://x/a" },
        TrongSo { ten: "b.onnx", byte: 200, sha256: "bb", url: "https://x/b" },
    ];
    static HO_GIA: HoModel = HoModel {
        ten_ho: "gia",
        kho_chung: "/tmp/kho-gia",
        ten_cai_dat: "gia-settings.json",
        trong_so: &TRONG_SO_GIA,
        tong_byte: 300,
        bien_an_toan: 1_000,
        kenh_tai: "gia-tai",
        kenh_doi_kho: "gia-doi-kho",
    };

    /// Máy chủ HTTP NHỎ GIỌT trên `127.0.0.1` cho máy đo dưới: trả đầu 200 hứa 100 MB rồi nhỏ 1 KB
    /// mỗi 50 ms tới khi curl đi (ghi vào ống hỏng ⇒ luồng tự về). Không ra mạng, không đầy đĩa.
    fn may_chu_nho_giot() -> String {
        use std::io::{Read, Write};
        let nghe = std::net::TcpListener::bind("127.0.0.1:0").expect("bind 127.0.0.1");
        let cong = nghe.local_addr().unwrap().port();
        std::thread::spawn(move || {
            for mut ket_noi in nghe.incoming().flatten() {
                std::thread::spawn(move || {
                    let mut yeu_cau = [0u8; 1024];
                    let _ = ket_noi.read(&mut yeu_cau);
                    let dau = "HTTP/1.1 200 OK\r\nContent-Length: 100000000\r\n\r\n";
                    if ket_noi.write_all(dau.as_bytes()).is_err() {
                        return;
                    }
                    let giot = [0u8; 1024];
                    while ket_noi.write_all(&giot).is_ok() {
                        std::thread::sleep(std::time::Duration::from_millis(50));
                    }
                });
            }
        });
        format!("http://127.0.0.1:{cong}/nho-giot.bin")
    }

    /// MÁY ĐO cú Huỷ khi CÓ curl (HM-KT-01) — không phải gate: `cargo test do_huy_curl_that
    /// -- --ignored --nocapture`. curl THẬT, đẻ qua ĐÚNG `lenh_curl` của `tai`, tải từ một máy chủ nhỏ
    /// giọt trên `127.0.0.1` (không ra mạng); chờ 300 ms cho nó chạy hẳn rồi đo `giet`. Sau mỗi lượt:
    /// pid đã gặt (ESRCH) và `pgrep -f <đuôi riêng>` = 0. `SKY_DO_LUOT` (20).
    ///
    /// ⚠️ Bẫy đo (HM-KT-25 tìm ra và sửa): bản đầu đọc `file:///dev/zero --limit-rate 2M` —
    /// `--limit-rate` KHÔNG hãm giao thức `file://`, mỗi lượt ghi hàng trăm MB vào thư mục tạm trong
    /// 300 ms (một bàn đo cùng khuôn ghi 37 GB trong 22 s). Máy chủ nhỏ giọt ghi vài KB mỗi lượt.
    #[test]
    #[ignore]
    fn do_huy_curl_that() {
        let luot: usize = std::env::var("SKY_DO_LUOT").ok().and_then(|v| v.parse().ok()).unwrap_or(20);
        let tmp = std::env::temp_dir().join(format!("sky-do-huy-curl-{}", std::process::id()));
        std::fs::create_dir_all(&tmp).unwrap();
        let url = may_chu_nho_giot();
        let mut ms = Vec::new();
        let mut byte_toi_da = 0u64;
        for i in 0..luot {
            let part = tmp.join(format!("do-huy-{i}.dangtai"));
            let mut child = lenh_curl(&part, &url).spawn().expect("spawn curl");
            let pid = child.id();
            std::thread::sleep(std::time::Duration::from_millis(300));
            assert!(matches!(child.try_wait(), Ok(None)), "curl phải còn đang chạy trước cú Huỷ");
            let t0 = std::time::Instant::now();
            giet(&mut child);
            ms.push(t0.elapsed().as_secs_f64() * 1000.0);
            let con = unsafe { libc::kill(pid as libc::pid_t, 0) } == 0;
            let pg = std::process::Command::new("/usr/bin/pgrep")
                .arg("-f")
                .arg(part.to_string_lossy().as_ref())
                .output()
                .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string())
                .unwrap_or_default();
            assert!(!con && pg.is_empty(), "lượt {i}: curl còn sống (pid {pid}, pgrep «{pg}»)");
            byte_toi_da = byte_toi_da.max(std::fs::metadata(&part).map(|m| m.len()).unwrap_or(0));
            let _ = std::fs::remove_file(&part);
        }
        let _ = std::fs::remove_dir_all(&tmp);
        ms.sort_by(|a, b| a.partial_cmp(b).unwrap());
        println!(
            "giet(curl) {luot} lượt: trung vị {:.3} ms · nhỏ nhất {:.3} · lớn nhất {:.3} · 0 pid sống · \
             `.dangtai` lớn nhất {byte_toi_da} byte",
            ms[ms.len() / 2], ms[0], ms[ms.len() - 1]
        );
    }

    #[test]
    fn thieu_bao_dung_ten_file() {
        assert_eq!(thieu(&HO_GIA, &[true, true]), Vec::<String>::new());
        assert_eq!(thieu(&HO_GIA, &[true, false]), vec!["b.onnx".to_string()]);
        assert_eq!(thieu(&HO_GIA, &[false, false]), vec!["a.onnx".to_string(), "b.onnx".to_string()]);
    }

    /// Cửa «đủ chỗ chưa» phải trừ ĐÚNG phần đã nằm trong `.dangtai`, nếu không một lượt tải dở
    /// 90 % vẫn bị từ chối vì đòi đủ chỗ cho 100 %.
    #[test]
    fn con_lai_tru_phan_da_tai() {
        // Chưa có gì ⇒ phải tải cả bộ.
        assert_eq!(con_lai_phai_tai(&HO_GIA, &[None, None], &[0, 0]), 300);
        // File a đã xong ⇒ chỉ còn b.
        assert_eq!(con_lai_phai_tai(&HO_GIA, &[Some(100), None], &[0, 0]), 200);
        // b đã tải dở 150/200 ⇒ còn 50.
        assert_eq!(con_lai_phai_tai(&HO_GIA, &[Some(100), None], &[0, 150]), 50);
        // `.dangtai` dài hơn file thật (rác) ⇒ kẹp về 0, KHÔNG được ra số âm cuộn vòng.
        assert_eq!(con_lai_phai_tai(&HO_GIA, &[Some(100), None], &[0, 9_999]), 0);
        // Đích SAI ĐỘ DÀI vẫn phải tải lại đủ — không được coi là xong.
        assert_eq!(con_lai_phai_tai(&HO_GIA, &[Some(7), None], &[0, 0]), 300);
    }
}
