//! KHO MODEL CHIỀU SÂU (Depth Anything V2 Small) — tải · xoá · dời · chọn kho (04/09).
//!
//! =================================================================================================
//! VÌ SAO MỘT FILE NỮA THAY VÌ THÊM MỘT DÒNG VÀO `esrgan.rs`
//! =================================================================================================
//! Cùng KHUÔN, khác SỔ — đúng câu mà `esrgan.rs` đã viết khi nó tách khỏi `sdcpp.rs`. Kho phải dời
//! được ĐỘC LẬP: SDCPP giữ 7 GB trọng số sinh ảnh, ESRGAN 128 MB trọng số phóng to, đây 99 MB
//! trọng số chiều sâu, và Đại ca có quyền để ba thứ ấy trên ba ổ. Dùng chung một trường `kho` là
//! đổi một chỗ thì hai chỗ kia lặng lẽ đi theo.
//!
//! =================================================================================================
//! KHÁC `esrgan.rs` ĐÚNG MỘT ĐIỀU CÓ NGHĨA: DANH SÁCH TRẮNG CHỈ CÓ **MỘT** FILE
//! =================================================================================================
//! Và đó không phải vì tiện: **chỉ bản Small mới sạch giấy tờ**. `depth-anything/Depth-Anything-V2-Small`
//! là **Apache-2.0**; hai người anh của nó (`-Base`, `-Large`) là **CC-BY-NC-4.0 — CẤM THƯƠNG MẠI**.
//! App này bán được, nên hai file kia không bao giờ được có tên trong bảng dưới, kể cả khi ai đó
//! thấy chúng đo PSNR cao hơn. Ghi ở đây vì đây là chỗ một người sau sẽ mở ra để «thêm bản Large».
//!
//! Vì chỉ một file nên `sanSang` là nhị phân thật — không có ca «thiếu một nửa vẫn dùng được» mà
//! thẻ Real-ESRGAN (`MO_TA_KHO.esrgan` bên `ModelKhoBlock.tsx`) phải xử lý.
//!
//! =================================================================================================
//! BA THỨ CHÉP NGUYÊN TỪ `esrgan.rs`, MỖI THỨ MỘT LÝ DO ĐÃ TRẢ GIÁ
//! =================================================================================================
//! **(1) DANH SÁCH TRẮNG GHIM Ở TẦNG RUST.** Webview không truyền URL/tên/hash vào — giao diện
//! không thể biến bộ tải model thành một lệnh tải file tuỳ ý với quyền của app.
//!
//! **(2) SỔ GHI TRƯỚC KHI SPAWN, KHÔNG PHẢI SAU (§N6).** Repo đã vá BẢY bản sao của cùng một lỗi:
//! sổ ghi SAU việc chậm ⇒ cú huỷ về sớm không có chỗ cắm bia mộ ⇒ tiến trình chạy tiếp tới hết.
//!
//! **(3) `.dangtai` + `--continue-at`.** Đường mạng của Đại ca có lúc đứt, và một bộ tải phải tải
//! lại từ đầu là một bộ tải người ta không dám bấm lần hai.
//!
//! =================================================================================================
//! XUẤT XỨ TRỌNG SỐ — CÙNG THẾ KHÓ CỦA REAL-ESRGAN
//! =================================================================================================
//! Nguồn gốc chỉ phát hành `depth_anything_v2_vits.pth` (pickle PyTorch), mà venv engine CỐ Ý không
//! có torch. File dưới đây là bản ONNX của `onnx-community/depth-anything-v2-small` trên Hugging
//! Face — **Apache-2.0**, khai `base_model: depth-anything/Depth-Anything-V2-Small`, khổ vào động.
//! SHA-256 lấy từ trường `lfs.oid` của HF tree API và **đã kiểm khớp bằng `shasum -a 256` trên file
//! tải về ngày 04/09/2026** — không chép từ README.
//!
//! =================================================================================================
//! MÁY TẢI NAY Ở `kho_model.rs` — FILE NÀY CHỈ CÒN PHẦN RIÊNG (12/09, phát hiện C43)
//! =================================================================================================
//! Sổ tiến trình con, bia mộ §N6, vòng `curl --continue-at` ghi `.dangtai`, kiểm độ dài + SHA-256,
//! đổi tên nguyên tử, huỷ, dọn lúc thoát — tất cả sống MỘT LẦN ở `kho_model.rs`. Trước lượt gộp
//! chúng nằm ở BẢY file gần trùng byte (81–85 %), và cái hỏng là lượt sửa kế tiếp chỉ chạm sáu
//! trên bảy. Ở lại đây: bảng `TRONG_SO`, hằng riêng, `KhoDepth` mà UI đọc, và mọi phép thử về
//! giấy phép/xuất xứ.

use std::path::{Path, PathBuf};

use serde::Serialize;
use tauri::{AppHandle, State};

use crate::kho_model::{self, HoModel, KetQuaHuy, So, TrongSo};

/// Kho model dùng chung của cả máy — PHẢI trùng TỪNG KÝ TỰ với hằng cùng tên ở engine Python và ở
/// tầng TS. Lệch một ký tự thì màn hình báo «đã có model» còn engine đi tìm ở thư mục khác, và
/// triệu chứng duy nhất là một câu lỗi vô nghĩa sau cú bấm.
const KHO_CHUNG: &str = "/Users/Shared/AI_LIBRARY/SKY_Engine/DEPTH";

/// MỘT phần tử, và xem khối đầu file về lý do nó phải mãi là một.
static TRONG_SO: [TrongSo; 1] = [TrongSo {
    ten: "depth_anything_v2_vits.onnx",
    byte: 99_060_839,
    sha256: "afb6a5c28f3b6bf1618c6e43f02073ef9dfdc70e937502d51603e57b0a1df10c",
    url: "https://huggingface.co/onnx-community/depth-anything-v2-small/resolve/main/onnx/model.onnx",
}];

/// Sổ tay của họ — toàn bộ phần RIÊNG mà `kho_model` đọc. `static` chứ không `const`: bảng này
/// phải sống qua một `spawn_blocking`, và `&'static` là cách rẻ nhất để nói điều đó.
static HO: HoModel = HoModel {
    ten_ho: "depth",
    kho_chung: KHO_CHUNG,
    // **Tên file này là hợp đồng với engine Python** — nó đọc đúng file này để biết kho ở đâu.
    // Nằm NGOÀI kho: dời kho sang ổ ngoài thì đường tới kho vẫn phải còn ở máy.
    ten_cai_dat: "depth-settings.json",
    trong_so: &TRONG_SO,
    tong_byte: 99_060_839,
    // Biên an toàn dung lượng trống — cùng con số `esrgan.rs`, cùng lý do: đòi 5 GB trống cho
    // 99 MB là từ chối oan một ổ ngoài gần đầy nhưng vẫn thừa chỗ.
    bien_an_toan: 200_000_000,
    kenh_tai: "depth-tai",
    kenh_doi_kho: "depth-doi-kho",
};


#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct KhoDepth {
    pub san_sang: bool,
    /// Tên file còn thiếu — rỗng khi đủ.
    pub thieu: Vec<String>,
    /// Kho đang tra, trả về để màn hình chỉ đúng chỗ cho Đại ca bỏ file vào.
    pub kho: String,
    pub tong_byte: u64,
}

/// Bản THUẦN của phép xét — nhận «file nào có mặt» làm ĐỐI SỐ (§N-bis-1: trong một `#[test]`,
/// mọi câu hỏi về thế giới bên ngoài phải là đối số). Bản mỏng bên dưới đi hỏi đĩa rồi gọi nó.
fn xet_kho(kho: &Path, co_file: &[bool]) -> KhoDepth {
    let thieu = kho_model::thieu(&HO, co_file);
    KhoDepth {
        san_sang: thieu.is_empty(),
        thieu,
        kho: kho.to_string_lossy().into_owned(),
        tong_byte: HO.tong_byte,
    }
}

/// Tên file BẢN ĐI KÈM APP. `bootstrap.MODEL_SPECS` đã tải chính model này cho `background.py`
/// (làm mờ nền theo chiều sâu) từ 01/08 — nó nằm trong `engine/models/`, TRÙNG TỪNG BYTE với file
/// của kho chung (sha256 afb6a5c2…, kiểm 04/09), chỉ khác cái tên.
const TEN_BAN_DI_KEM: &str = "depth_anything_v2_small.onnx";

/// Bản đi kèm app có mặt và đủ độ dài không. Thiếu `engine_dir` (bản web/thử) ⇒ `false`, không nổ.
fn co_ban_di_kem(app: &AppHandle) -> bool {
    crate::engine_dir(app)
        .map(|d| d.join("models").join(TEN_BAN_DI_KEM))
        .and_then(|p| std::fs::metadata(p).ok())
        .map(|m| m.is_file() && m.len() == TRONG_SO[0].byte)
        .unwrap_or(false)
}

#[tauri::command]
pub fn depth_kho_san_sang(app: AppHandle) -> KhoDepth {
    let kho = kho_model::kho_dang_dung(&app, &HO);
    let mut co = kho_model::co_tren_dia(&kho, &HO);
    /* KHÔNG MỜI TẢI THỨ ĐÃ CÓ (04/09). Trước hôm ấy thẻ model báo THIẾU và mời Boss tải 99 MB
       trong khi đúng file ấy đã nằm trong bản cài — `relight.py` nay cũng rơi về bản đi kèm, nên
       hai tầng phải trả lời GIỐNG NHAU, nếu không màn hình nói một đằng engine chạy một nẻo.
       ⚠️ Đây là CHỖ RIÊNG của họ depth: sáu họ kia không có bản đi kèm app, nên nhánh này KHÔNG
       được rút vào `kho_model` — rút nó là bắt sáu họ mang một cửa luôn đóng. */
    co[0] = co[0] || co_ban_di_kem(&app);
    xet_kho(&kho, &co)
}

/// Hộp thoại chọn thư mục kho. Trả path đã chọn (CHƯA persist — UI xác nhận bằng `depth_dat_kho`),
/// `None` nếu Boss bấm Huỷ.
#[tauri::command]
pub async fn depth_chon_kho(app: AppHandle) -> Result<Option<PathBuf>, String> {
    kho_model::chon_kho(app).await
}

/// Đặt kho mới + persist, trả LUÔN trạng thái mới. KHÔNG dời file hộ — đổi kho là TRỎ sang chỗ
/// khác; muốn mang file theo thì đó là `depth_doi_kho(chuyen_file: true)`.
#[tauri::command]
pub fn depth_dat_kho(app: AppHandle, kho: String) -> Result<KhoDepth, String> {
    kho_model::ghi_kho(&app, &HO, &kho)?;
    Ok(depth_kho_san_sang(app))
}

/// Mở kho trong Finder — tạo trước nếu chưa có để Finder không kêu «không tồn tại».
#[tauri::command]
pub fn depth_mo_kho(app: AppHandle) -> Result<(), String> {
    kho_model::mo_kho(&app, &HO)
}

/// XOÁ file trọng số đã cài. Chỉ nhận đúng tên trong danh sách trắng — không bao giờ xoá file lạ
/// trong kho, kể cả khi webview xin — và xoá cả bản `.dangtai` cùng tên.
///
/// ASYNC + `spawn_blocking` (12/09): một `#[tauri::command]` khai `fn` chạy TRÊN LUỒNG CHÍNH, và
/// `remove_file` trên một file trọng số vài trăm MB (ổ ngoài, ổ mạng, kho đang bị Spotlight soi)
/// là một cú chặn dài — cửa sổ đứng hình, không vẽ, không nhận chuột. Cổng `check:rust:khuon`
/// RK-01 đếm đúng lớp này và giữ một cái TRẦN chỉ được hạ.
#[tauri::command]
pub async fn depth_xoa_trong_so(app: AppHandle, ten: String) -> Result<KhoDepth, String> {
    tauri::async_runtime::spawn_blocking(move || {
        kho_model::xoa_trong_so(&app, &HO, &ten)?;
        Ok(depth_kho_san_sang(app))
    })
    .await
    .map_err(|e| format!("khong-xoa-duoc: {e}"))?
}

/// ĐỔI kho, tuỳ chọn DỜI file sang kho mới (chép → so size + sha256 → xoá nguồn). Không dời ⇒ chỉ
/// trỏ lại như `depth_dat_kho`. Từ chối khi kho cũ còn `.dangtai`.
#[tauri::command]
pub async fn depth_doi_kho(app: AppHandle, kho: String, chuyen_file: bool) -> Result<KhoDepth, String> {
    let cu = kho_model::kho_dang_dung(&app, &HO);
    let moi = PathBuf::from(&kho);
    if !moi.is_absolute() {
        return Err(format!("duong-khong-tuyet-doi: {kho}"));
    }
    /* CÙNG THƯ MỤC VẬT LÝ QUA HAI CÁI TÊN ⇒ KHÔNG CÓ GÌ ĐỂ DỜI (ASTRA-AUD-002, 06/09).
       `cu != moi` là phép so CHUỖI: `/Users/Shared/AI_LIBRARY/…` và
       `/System/Volumes/Data/Users/Shared/AI_LIBRARY/…` khác nhau từng ký tự mà cùng `st_dev`/
       `st_ino` — bộ chọn thư mục của macOS trả về cái nào là chuyện của macOS. Vào vòng dời với
       hai tên ấy là `doi_file` chép model đè lên chính nó rồi xoá nốt. `cung_thuc_the` hỏi
       filesystem thay vì đọc chữ; `doi_file` vẫn gác lại cửa này cho từng file. */
    if chuyen_file && !crate::minimax::models::cung_thuc_the(&cu, &moi) {
        kho_model::doi_kho_chuyen(app.clone(), &HO, cu, moi).await?;
    }
    depth_dat_kho(app, kho)
}

/// Sổ tải của họ này. Newtype riêng để Tauri `State` phân biệt bảy sổ — dùng chung một `State` là
/// cú Huỷ của họ này giết lượt tải của họ kia.
#[derive(Default)]
pub struct SoTaiDepth(pub So);

/// Tải trọng số. File dở mang đuôi `.dangtai`; mạng đứt thì lần sau nối đúng byte. Chỉ sau khi
/// đúng CẢ kích thước LẪN SHA-256 mới đổi tên nguyên tử thành file engine nhìn thấy.
#[tauri::command]
pub async fn depth_tai_trong_so(
    app: AppHandle,
    so: State<'_, SoTaiDepth>,
    id: String,
) -> Result<KhoDepth, String> {
    kho_model::tai(app.clone(), &so.0, &HO, id).await?;
    Ok(depth_kho_san_sang(app))
}

/// Huỷ tải. File `.dangtai` được GIỮ để lần sau tiếp tục, không tải lại phần đã có.
/// Huỷ một id CHƯA có con thì cắm bia mộ — §N6, xem `kho_model.rs`.
#[tauri::command]
pub async fn depth_huy(so: State<'_, SoTaiDepth>, id: String) -> Result<String, String> {
    // Hai chữ này là hợp đồng IPC của họ này, KHÔNG phải chữ chung — sdcpp trả bộ chữ khác.
    Ok(match kho_model::huy_roi_luong(&so.0, id).await? {
        KetQuaHuy::DaGiet => "da-giet".into(),
        KetQuaHuy::CamBiaMo => "da-cam-bia-mo".into(),
    })
}

/// App thoát: đóng sổ rồi giết mọi curl còn sống. Gọi từ `RunEvent::Exit`, cạnh `esrgan::dong_het`.
pub fn dong_het(app: &AppHandle) {
    use tauri::Manager;
    let Some(so) = app.try_state::<SoTaiDepth>() else { return };
    kho_model::dong_het(&so.0);
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Bảng danh sách trắng phải TỰ NHẤT QUÁN: `HO.tong_byte` là con số UI hiện trước khi tải,
    /// lệch tổng thật thì thanh tiến độ về 103% hoặc đứng ở 97%.
    #[test]
    fn tong_byte_khop_bang() {
        assert_eq!(HO.tong_byte, TRONG_SO.iter().map(|t| t.byte).sum::<u64>());
    }

    #[test]
    fn sha256_dung_dinh_dang() {
        for t in &TRONG_SO {
            assert_eq!(t.sha256.len(), 64, "{}", t.ten);
            assert!(t.sha256.chars().all(|c| c.is_ascii_hexdigit() && !c.is_ascii_uppercase()),
                    "{} phải là 64 hex thường", t.ten);
        }
    }

    /// CANH GIẤY TỜ, không canh mã: bảng chỉ được chứa bản **Small**. Hai người anh `-Base` và
    /// `-Large` là CC-BY-NC (cấm thương mại) — xem khối đầu file. Bài test này tồn tại để một
    /// lần thêm dòng «cho nét hơn» phải đi qua một cái gate đỏ trước khi đi ra bản phát hành.
    #[test]
    fn chi_ban_small_duoc_vao_bang() {
        assert_eq!(TRONG_SO.len(), 1);
        for t in &TRONG_SO {
            assert!(t.ten.contains("vits"), "chỉ bản Small (ViT-S): {}", t.ten);
            assert!(t.url.contains("depth-anything-v2-small"), "URL phải là bản Small: {}", t.url);
        }
    }

    #[test]
    fn xet_kho_bao_dung_trang_thai() {
        let k = Path::new("/tmp/kho");
        assert!(xet_kho(k, &[true]).san_sang);
        assert!(xet_kho(k, &[true]).thieu.is_empty());
        assert!(!xet_kho(k, &[false]).san_sang);
        assert_eq!(xet_kho(k, &[false]).thieu, vec!["depth_anything_v2_vits.onnx"]);
        assert_eq!(xet_kho(k, &[false]).kho, "/tmp/kho");
    }

    /// Tên file cài đặt là HỢP ĐỒNG với engine Python. Đổi nó ở đây mà quên đổi bên Python là
    /// engine mất đường tới kho Boss vừa chọn — im lặng, không một câu lỗi nào. Phép thử này mới
    /// có từ lượt gộp 12/09: trước đó hằng ấy nằm trong một `fn` và không ai canh.
    #[test]
    fn ten_file_cai_dat_va_kho_chung_dung_hop_dong() {
        assert_eq!(HO.ten_cai_dat, "depth-settings.json");
        assert_eq!(HO.kho_chung, "/Users/Shared/AI_LIBRARY/SKY_Engine/DEPTH");
        assert_eq!(HO.bien_an_toan, 200_000_000);
    }
}
