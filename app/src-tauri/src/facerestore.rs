//! KHO TRỌNG SỐ PHỤC HỒI CHI TIẾT (RestoreFormer) — tải · xoá · dời · chọn kho (04/09).
//!
//! =================================================================================================
//! VÌ SAO MỘT FILE NỮA THAY VÌ THÊM MỘT DÒNG VÀO `esrgan.rs` / `depth.rs`
//! =================================================================================================
//! Cùng KHUÔN, khác SỔ — đúng câu mà `esrgan.rs` đã viết khi nó tách khỏi `sdcpp.rs`, và `depth.rs`
//! viết lại khi nó tách khỏi `esrgan.rs`. Kho phải dời được ĐỘC LẬP: SDCPP giữ 7 GB trọng số sinh
//! ảnh, ESRGAN 128 MB phóng to, DEPTH 99 MB chiều sâu, đây 292 MB phục hồi chi tiết — và Đại ca có
//! quyền để bốn thứ ấy trên bốn ổ. Dùng chung một trường `kho` là đổi một chỗ thì ba chỗ kia lặng
//! lẽ đi theo.
//!
//! Danh sách trắng có ĐÚNG MỘT file, nên `sanSang` là nhị phân thật — không có ca «thiếu một nửa
//! vẫn dùng được» mà thẻ Real-ESRGAN (`MO_TA_KHO.esrgan` bên `ModelKhoBlock.tsx`) phải xử lý.
//!
//! =================================================================================================
//! GIẤY TỜ — ĐÂY LÀ LÝ DO MODEL NÀY ĐƯỢC CHỌN, VÀ BA MODEL NỔI TIẾNG HƠN THÌ KHÔNG
//! =================================================================================================
//! Đọc từng file LICENSE ngày 04/09/2026, không tin badge trên trang chủ. App này bán được tiền:
//!
//!   · **CodeFormer** — S-Lab License 1.0: *«Redistribution and use for NON-COMMERCIAL purpose»*.
//!     Ứng viên mạnh nhất về chất lượng, và bị loại thẳng ở dòng đầu file giấy phép.
//!   · **GFPGAN v1.4** — badge ghi Apache-2.0, nhưng chính file LICENSE viết *«except for the
//!     third-party components listed below»*, và hai thứ bị loại trừ nằm TRONG bộ sinh của nó:
//!     StyleGAN2 (giấy phép NVIDIA §3.3 «only… non-commercially») và DFDNet (CC BY-NC-SA 4.0).
//!   · **GPEN** — repo gốc KHÔNG có file LICENSE nào. Không giấy phép = không có quyền dùng.
//!   · **RestoreFormer / RestoreFormer++** — **Apache-2.0 sạch**, không có khối «except», dòng dõi
//!     Taming-Transformer (MIT) + BasicSR (Apache-2.0), KHÔNG dùng StyleGAN2. ⇒ CHỌN.
//!
//! ⛔ **ĐỪNG thêm CodeFormer/GFPGAN/GPEN vào bảng dưới**, kể cả khi ai đó đo thấy chúng đẹp hơn —
//! cùng loại gate mà `depth.rs` dựng cho bản Base/Large, và có một `#[test]` canh đúng điều đó.
//!
//! =================================================================================================
//! XUẤT XỨ FILE ONNX — VÀ MỘT BẢN XUẤT ĐÃ BỊ LOẠI SAU KHI ĐO
//! =================================================================================================
//! Tác giả chỉ phát hành `.ckpt` (pickle PyTorch), mà venv engine CỐ Ý không có torch — cùng thế
//! khó của Real-ESRGAN và Depth Anything. File dưới đây là bản ONNX của
//! `manh-linh/face_enhancers_onnx` trên Hugging Face (thẻ khai MIT, kèm cả mã tiền/hậu xử lý tham
//! chiếu), SHA-256 **đã kiểm bằng `shasum -a 256` trên file tải về ngày 04/09/2026**.
//!
//! ⚠️ Bản `dnnagy/RestoreFormerPlusPlus` (298 068 930 B, sha `d589614d…`) trông đúng hơn trên giấy —
//! thẻ khai xuất từ đúng `RestoreFormer++.ckpt` của bản phát hành chính chủ, và SHA tải về KHỚP con
//! số thẻ ấy công bố — **nhưng nó HỎNG**: bộ lượng-tử-hoá vector bị bỏ lửng ngoài đồ thị, ảnh ra là
//! nhiễu cầu vồng, và đầu ra gần như KHÔNG phụ thuộc đầu vào (đo được: hai thang vào khác nhau cho
//! PSNR y hệt tới hai chữ số). **SHA khớp chỉ chứng minh «đúng file người ta định đưa», không chứng
//! minh «file ấy chạy»** — mọi bản xuất ONNX phải qua một lượt chạy trên ẢNH THẬT rồi mới được ghim.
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
//! **(3) `.dangtai` + `--continue-at`.** 292 MB là bộ NẶNG NHẤT trong bốn kho ONNX; một bộ tải phải
//! tải lại từ đầu khi mạng đứt là một bộ tải người ta không dám bấm lần hai.
//!
//! =================================================================================================
//! MÁY TẢI NAY Ở `kho_model.rs` — FILE NÀY CHỈ CÒN PHẦN RIÊNG (12/09, phát hiện C43)
//! =================================================================================================
//! Sổ tiến trình con, bia mộ §N6, vòng `curl --continue-at` ghi `.dangtai`, kiểm độ dài + SHA-256,
//! đổi tên nguyên tử, huỷ, dọn lúc thoát — tất cả sống MỘT LẦN ở `kho_model.rs`. Trước lượt gộp
//! chúng nằm ở BẢY file gần trùng byte (81–85 %), và cái hỏng là lượt sửa kế tiếp chỉ chạm sáu
//! trên bảy. Ở lại đây: bảng `TRONG_SO`, hằng riêng, `KhoFaceRestore` mà UI đọc, và mọi phép thử về
//! giấy phép/xuất xứ.

use std::path::{Path, PathBuf};

use serde::Serialize;
use tauri::{AppHandle, State};

use crate::kho_model::{self, HoModel, KetQuaHuy, So, TrongSo};

/// Kho model dùng chung của cả máy — PHẢI trùng TỪNG KÝ TỰ với hằng cùng tên ở engine Python và ở
/// tầng TS. Lệch một ký tự thì màn hình báo «đã có model» còn engine đi tìm ở thư mục khác, và
/// triệu chứng duy nhất là một câu lỗi vô nghĩa sau cú bấm.
const KHO_CHUNG: &str = "/Users/Shared/AI_LIBRARY/SKY_Engine/FaceRestore";

/// MỘT phần tử, và xem khối GIẤY TỜ ở đầu file về lý do nó phải mãi là một.
static TRONG_SO: [TrongSo; 1] = [TrongSo {
    ten: "restoreformer.onnx",
    byte: 292_022_041,
    sha256: "ca44c1c63642078c6f4daf5645421e6daa4a640440597af836e2d332982cf3d4",
    url: "https://huggingface.co/manh-linh/face_enhancers_onnx/resolve/main/restoreformer/restoreformer32.onnx",
}];

/// Sổ tay của họ — toàn bộ phần RIÊNG mà `kho_model` đọc. `static` chứ không `const`: bảng này
/// phải sống qua một `spawn_blocking`, và `&'static` là cách rẻ nhất để nói điều đó.
static HO: HoModel = HoModel {
    ten_ho: "facerestore",
    kho_chung: KHO_CHUNG,
    // **Tên file này là hợp đồng với engine Python** — `retouch/face_restore.py::kho()` đọc đúng
    // file này. Nằm NGOÀI kho: dời kho sang ổ ngoài thì đường tới kho vẫn phải còn ở máy.
    ten_cai_dat: "facerestore-settings.json",
    trong_so: &TRONG_SO,
    tong_byte: 292_022_041,
    // Biên an toàn dung lượng trống — cùng con số `esrgan.rs`/`depth.rs`. Bộ này lớn gấp ba
    // `depth` nhưng biên vẫn là 200 MB: nó là biên AN TOÀN sau khi đã trừ đúng số byte còn phải
    // tải, không phải một hệ số nhân theo cỡ bộ.
    bien_an_toan: 200_000_000,
    kenh_tai: "facerestore-tai",
    kenh_doi_kho: "facerestore-doi-kho",
};


#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct KhoFaceRestore {
    pub san_sang: bool,
    /// Tên file còn thiếu — rỗng khi đủ.
    pub thieu: Vec<String>,
    /// Kho đang tra, trả về để màn hình chỉ đúng chỗ cho Đại ca bỏ file vào.
    pub kho: String,
    pub tong_byte: u64,
}

/// Bản THUẦN của phép xét — nhận «file nào có mặt» làm ĐỐI SỐ (§N-bis-1: trong một `#[test]`,
/// mọi câu hỏi về thế giới bên ngoài phải là đối số). Bản mỏng bên dưới đi hỏi đĩa rồi gọi nó.
fn xet_kho(kho: &Path, co_file: &[bool]) -> KhoFaceRestore {
    let thieu = kho_model::thieu(&HO, co_file);
    KhoFaceRestore {
        san_sang: thieu.is_empty(),
        thieu,
        kho: kho.to_string_lossy().into_owned(),
        tong_byte: HO.tong_byte,
    }
}

#[tauri::command]
pub fn facerestore_kho_san_sang(app: AppHandle) -> KhoFaceRestore {
    let kho = kho_model::kho_dang_dung(&app, &HO);
    let co = kho_model::co_tren_dia(&kho, &HO);
    xet_kho(&kho, &co)
}

/// Hộp thoại chọn thư mục kho. Trả path đã chọn (CHƯA persist — UI xác nhận bằng `facerestore_dat_kho`),
/// `None` nếu Boss bấm Huỷ.
#[tauri::command]
pub async fn facerestore_chon_kho(app: AppHandle) -> Result<Option<PathBuf>, String> {
    kho_model::chon_kho(app).await
}

/// Đặt kho mới + persist, trả LUÔN trạng thái mới. KHÔNG dời file hộ — đổi kho là TRỎ sang chỗ
/// khác; muốn mang file theo thì đó là `facerestore_doi_kho(chuyen_file: true)`.
#[tauri::command]
pub fn facerestore_dat_kho(app: AppHandle, kho: String) -> Result<KhoFaceRestore, String> {
    kho_model::ghi_kho(&app, &HO, &kho)?;
    Ok(facerestore_kho_san_sang(app))
}

/// Mở kho trong Finder — tạo trước nếu chưa có để Finder không kêu «không tồn tại».
#[tauri::command]
pub fn facerestore_mo_kho(app: AppHandle) -> Result<(), String> {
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
pub async fn facerestore_xoa_trong_so(app: AppHandle, ten: String) -> Result<KhoFaceRestore, String> {
    tauri::async_runtime::spawn_blocking(move || {
        kho_model::xoa_trong_so(&app, &HO, &ten)?;
        Ok(facerestore_kho_san_sang(app))
    })
    .await
    .map_err(|e| format!("khong-xoa-duoc: {e}"))?
}

/// ĐỔI kho, tuỳ chọn DỜI file sang kho mới (chép → so size + sha256 → xoá nguồn). Không dời ⇒ chỉ
/// trỏ lại như `facerestore_dat_kho`. Từ chối khi kho cũ còn `.dangtai`.
#[tauri::command]
pub async fn facerestore_doi_kho(app: AppHandle, kho: String, chuyen_file: bool) -> Result<KhoFaceRestore, String> {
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
    facerestore_dat_kho(app, kho)
}

/// Sổ tải của họ này. Newtype riêng để Tauri `State` phân biệt bảy sổ — dùng chung một `State` là
/// cú Huỷ của họ này giết lượt tải của họ kia.
#[derive(Default)]
pub struct SoTaiFaceRestore(pub So);

/// Tải trọng số. File dở mang đuôi `.dangtai`; mạng đứt thì lần sau nối đúng byte. Chỉ sau khi
/// đúng CẢ kích thước LẪN SHA-256 mới đổi tên nguyên tử thành file engine nhìn thấy.
#[tauri::command]
pub async fn facerestore_tai_trong_so(
    app: AppHandle,
    so: State<'_, SoTaiFaceRestore>,
    id: String,
) -> Result<KhoFaceRestore, String> {
    kho_model::tai(app.clone(), &so.0, &HO, id).await?;
    Ok(facerestore_kho_san_sang(app))
}

/// Huỷ tải. File `.dangtai` được GIỮ để lần sau tiếp tục, không tải lại phần đã có.
/// Huỷ một id CHƯA có con thì cắm bia mộ — §N6, xem `kho_model.rs`.
#[tauri::command]
pub async fn facerestore_huy(so: State<'_, SoTaiFaceRestore>, id: String) -> Result<String, String> {
    // Hai chữ này là hợp đồng IPC của họ này, KHÔNG phải chữ chung — sdcpp trả bộ chữ khác.
    Ok(match kho_model::huy_roi_luong(&so.0, id).await? {
        KetQuaHuy::DaGiet => "da-giet".into(),
        KetQuaHuy::CamBiaMo => "da-cam-bia-mo".into(),
    })
}

/// App thoát: đóng sổ rồi giết mọi curl còn sống. Gọi từ `RunEvent::Exit`, cạnh `depth::dong_het`.
pub fn dong_het(app: &AppHandle) {
    use tauri::Manager;
    let Some(so) = app.try_state::<SoTaiFaceRestore>() else { return };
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

    /// CANH GIẤY TỜ, KHÔNG CANH MÃ — cùng loại gate mà `depth.rs` dựng cho bản Base/Large.
    /// CodeFormer (S-Lab 1.0), GFPGAN (StyleGAN2 + DFDNet phi thương mại) và GPEN (không giấy
    /// phép) đều CẤM ĐƯỜNG vào bảng này; lý do đầy đủ ở khối GIẤY TỜ đầu file. Bài test tồn tại để
    /// một lần thêm dòng «cho nét hơn» phải đi qua một cái gate đỏ trước khi ra bản phát hành.
    #[test]
    fn chi_model_sach_giay_to_duoc_vao_bang() {
        assert_eq!(TRONG_SO.len(), 1);
        for t in &TRONG_SO {
            let cam = ["codeformer", "gfpgan", "gpen"];
            let ten = t.ten.to_ascii_lowercase();
            let url = t.url.to_ascii_lowercase();
            for x in cam {
                assert!(!ten.contains(x) && !url.contains(x),
                        "{x} là model phi thương mại — xem khối GIẤY TỜ đầu file: {}", t.ten);
            }
            assert!(ten.contains("restoreformer"), "chỉ RestoreFormer: {}", t.ten);
        }
    }

    #[test]
    fn xet_kho_bao_dung_trang_thai() {
        let k = Path::new("/tmp/kho");
        assert!(xet_kho(k, &[true]).san_sang);
        assert!(xet_kho(k, &[true]).thieu.is_empty());
        assert!(!xet_kho(k, &[false]).san_sang);
        assert_eq!(xet_kho(k, &[false]).thieu, vec!["restoreformer.onnx"]);
        assert_eq!(xet_kho(k, &[false]).kho, "/tmp/kho");
    }

    /// Tên file cài đặt là HỢP ĐỒNG với engine Python. Đổi nó ở đây mà quên đổi bên Python là
    /// engine mất đường tới kho Boss vừa chọn — im lặng, không một câu lỗi nào. Phép thử này mới
    /// có từ lượt gộp 12/09: trước đó hằng ấy nằm trong một `fn` và không ai canh.
    #[test]
    fn ten_file_cai_dat_va_kho_chung_dung_hop_dong() {
        assert_eq!(HO.ten_cai_dat, "facerestore-settings.json");
        assert_eq!(HO.kho_chung, "/Users/Shared/AI_LIBRARY/SKY_Engine/FaceRestore");
        assert_eq!(HO.bien_an_toan, 200_000_000);
    }
}
