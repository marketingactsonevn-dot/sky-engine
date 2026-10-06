//! KHO TRỌNG SỐ PHÓNG TO AI (Real-ESRGAN) — tải · xoá · dời · chọn kho (04/09).
//!
//! =================================================================================================
//! VÌ SAO CÓ FILE NÀY THAY VÌ THÊM MỘT NHÁNH VÀO `sdcpp.rs`
//! =================================================================================================
//! Hình dạng thì giống hệt (danh sách trắng ghim ở Rust, curl `--continue-at`, kiểm SHA-256, đổi
//! tên nguyên tử, bia mộ §N6), nhưng **kho là một thứ khác và phải dời được độc lập**: SDCPP giữ
//! 7 GB trọng số sinh ảnh, ESRGAN giữ 128 MB trọng số phóng to, và Đại ca có quyền để chúng trên
//! hai ổ. Dùng chung một trường `kho` là đổi một chỗ thì chỗ kia lặng lẽ đi theo — đúng câu mà
//! `sdcpp.rs` đã viết khi nó tách khỏi `minimax-settings.json`. Nên: cùng KHUÔN, khác SỔ.
//!
//! =================================================================================================
//! BA THỨ CHÉP NGUYÊN TỪ `sdcpp.rs`, VÀ MỖI THỨ CÓ MỘT LÝ DO ĐÃ TRẢ GIÁ
//! =================================================================================================
//!
//! **(1) DANH SÁCH TRẮNG GHIM Ở TẦNG RUST.** Webview không truyền URL/tên/hash vào. Như vậy giao
//! diện không thể biến bộ tải model thành một lệnh tải file tuỳ ý với quyền của app.
//!
//! **(2) SỔ GHI TRƯỚC KHI SPAWN, KHÔNG PHẢI SAU (§N6).** Repo đã vá BẢY bản sao của cùng một lỗi:
//! sổ ghi SAU việc chậm ⇒ cú huỷ về sớm không có chỗ cắm bia mộ ⇒ tiến trình chạy tiếp tới hết.
//! Ở đây việc chậm là `create_dir_all` + đo dung lượng trống trên một ổ ngoài đang ngủ.
//!
//! **(3) `.dangtai` + `--continue-at`.** 64 MB không lớn, nhưng đường mạng của Đại ca thì có lúc
//! đứt, và một bộ tải phải tải lại từ đầu là một bộ tải người ta không dám bấm lần hai.
//!
//! =================================================================================================
//! XUẤT XỨ TRỌNG SỐ — NÓI THẲNG VÌ NÓ KHÔNG PHẢI NGUỒN HIỂN NHIÊN
//! =================================================================================================
//! `xinntao/Real-ESRGAN` (nguồn gốc, BSD-3-Clause) chỉ phát hành `.pth` — pickle của PyTorch, mà
//! venv engine CỐ Ý không có torch (`bootstrap.py`: *«KHÔNG cài torch: model đã được chuyển sang
//! .onnx một lần… app chỉ cần runtime»*). Nên hai file dưới đây là bản ONNX xuất 1:1 từ đúng hai
//! `.pth` ấy, opset 17, khổ vào động: `SceneWorks/real-esrgan-onnx` trên Hugging Face,
//! BSD-3-Clause. Cùng lệ với LaMa của repo này (`Carve/LaMa-ONNX`, cũng là bản xuất lại của bên
//! thứ ba). SHA-256 dưới đây lấy từ trường `lfs.oid` của HF tree API và **đã kiểm khớp bằng
//! `shasum -a 256` trên file tải về ngày 04/09/2026** — không phải chép từ README.
//!
//! =================================================================================================
//! MÁY TẢI NAY Ở `kho_model.rs` — FILE NÀY CHỈ CÒN PHẦN RIÊNG (12/09, phát hiện C43)
//! =================================================================================================
//! Sổ tiến trình con, bia mộ §N6, vòng `curl --continue-at` ghi `.dangtai`, kiểm độ dài + SHA-256,
//! đổi tên nguyên tử, huỷ, dọn lúc thoát — tất cả sống MỘT LẦN ở `kho_model.rs`. Trước lượt gộp
//! chúng nằm ở BẢY file gần trùng byte (81–85 %), và cái hỏng là lượt sửa kế tiếp chỉ chạm sáu
//! trên bảy. Ở lại đây: bảng `TRONG_SO`, hằng riêng, `KhoEsrgan` mà UI đọc, và mọi phép thử về
//! giấy phép/xuất xứ.

use std::path::{Path, PathBuf};

use serde::Serialize;
use tauri::{AppHandle, State};

use crate::kho_model::{self, HoModel, KetQuaHuy, So, TrongSo};

/// Kho model dùng chung của cả máy — PHẢI trùng TỪNG KÝ TỰ với hằng cùng tên ở engine Python và ở
/// tầng TS. Lệch một ký tự thì màn hình báo «đã có model» còn engine đi tìm ở thư mục khác, và
/// triệu chứng duy nhất là một câu lỗi vô nghĩa sau cú bấm.
const KHO_CHUNG: &str = "/Users/Shared/AI_LIBRARY/SKY_Engine/ESRGAN";


static TRONG_SO: [TrongSo; 3] = [
    TrongSo {
        ten: "real_esrgan_x2.onnx",
        byte: 67_073_434,
        sha256: "7115ba92e8a1bfa63d68558ef006ef3d91273a068d321b1439f8bb1c9179002c",
        url: "https://huggingface.co/SceneWorks/real-esrgan-onnx/resolve/main/real_esrgan_x2.onnx",
    },
    TrongSo {
        ten: "real_esrgan_x4.onnx",
        byte: 67_051_616,
        sha256: "5c586662929cbc686c1a5c38d9c060dbdb4ea5863a1f7672b8c0761e6b89c033",
        url: "https://huggingface.co/SceneWorks/real-esrgan-onnx/resolve/main/real_esrgan_x4.onnx",
    },
    // PHÓNG TO VIDEO CỦA MINIMAX (HM-AI-30, 24/09) — Real-ESRGAN COMPACT (SRVGGNetCompact),
    // `realesr-general-x4v3` của chính `xinntao/Real-ESRGAN` v0.2.5.0 (BSD-3-Clause), bản xuất
    // ONNX `CoderViking/realesr-general-x4v3-onnx`: NCHW, RGB 0..1, khổ vào động, ra ×4, không kẹp
    // trong đồ thị. Vì sao cùng HỌ này chứ không họ thứ mười: cùng kiến trúc gia đình, cùng hợp
    // đồng vào/ra, cùng kho — «có mấy vật cùng mang sự thật "trọng số Real-ESRGAN ở đâu"?» phải
    // là MỘT. Số byte + SHA-256 đọc từ HF tree API (`lfs.oid`) ngày 24/09/2026, KHỚP bảng
    // `models/manifest.toml` của Concat (nguồn thứ hai độc lập), và **đã kiểm khớp bằng
    // `shasum -a 256` trên file tải về ngày 26/09/2026** (4 866 417 B, `1940a93e…f112`). Dù vậy
    // `kho_model::tai` vẫn kiểm cả độ dài lẫn SHA-256 trước khi đổi tên, nên một con số sai là lượt
    // tải bị TỪ CHỐI, không phải một file sai được nhận.
    TrongSo {
        ten: "realesr-general-x4v3.onnx",
        byte: 4_866_417,
        sha256: "1940a93ee08283a0a7286183186357b1688fe9fa8ede74604b424586aaddf112",
        url: "https://huggingface.co/CoderViking/realesr-general-x4v3-onnx/resolve/main/realesr-general-x4v3.onnx",
    },
];
/// TỈ LỆ PHÓNG TO mà mỗi file trong `TRONG_SO` mở khoá — cột thứ năm của bảng, tách ra thành
/// một mảng SONG SONG khi máy tải rút về `kho_model` (12/09): sáu họ kia không có khái niệm này,
/// nên nhét nó vào `TrongSo` dùng chung là bắt sáu họ mang một trường luôn vô nghĩa.
///
/// ⚠️ PHẢI CÙNG THỨ TỰ VÀ CÙNG ĐỘ DÀI với `TRONG_SO` — `xet_kho` zip hai bảng theo chỉ số. Có
/// `#[test]` canh đúng điều đó, vì một mảng lệch một ô là UI vẽ nút ×2 cho file ×4.
///
/// `None` = file KHÔNG mở khoá tỉ lệ ẢNH nào (model video compact của MiniMax, HM-AI-30): nó phục vụ
/// `phong_to_video.py`, và hộp thoại Xuất ảnh không được vẽ một nút ×4 thứ hai cho nó.
static TY_LE: [Option<u32>; 3] = [Some(2), Some(4), None];

/// Tên file trọng số của đường PHÓNG TO VIDEO (MiniMax). PHẢI trùng `TEN_FILE_VIDEO` ở
/// `engine/retouch/phong_to_video.py` và dòng thứ ba của `DANH_SACH_TRANG` ở `lib/esrgan/model.ts`.
pub const TEN_MODEL_VIDEO: &str = "realesr-general-x4v3.onnx";

/// Sổ tay của họ — toàn bộ phần RIÊNG mà `kho_model` đọc. `static` chứ không `const`: bảng này
/// phải sống qua một `spawn_blocking`, và `&'static` là cách rẻ nhất để nói điều đó.
static HO: HoModel = HoModel {
    ten_ho: "esrgan",
    kho_chung: KHO_CHUNG,
    // File RIÊNG, cạnh `sdcpp-settings.json` — xem khối đầu file về việc vì sao không dùng chung.
    // **Tên file này là hợp đồng với engine Python**: nó đọc đúng file này để biết kho ở đâu.
    ten_cai_dat: "esrgan-settings.json",
    trong_so: &TRONG_SO,
    tong_byte: 138_991_467,
    // Biên an toàn dung lượng trống. Nhỏ hơn hẳn biên 5 GB của sdcpp vì bộ này nhỏ hơn 50 lần —
    // đòi 5 GB trống cho 128 MB là từ chối oan một ổ ngoài gần đầy nhưng vẫn thừa chỗ.
    bien_an_toan: 200_000_000,
    kenh_tai: "esrgan-tai",
    kenh_doi_kho: "esrgan-doi-kho",
};


#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct KhoEsrgan {
    /// Có ĐỦ cả ba file (ảnh ×2, ảnh ×4, video compact). Từng phần dùng được riêng — xem `ty_le`, `video`.
    pub san_sang: bool,
    /// Những tỉ lệ CÓ trọng số — hộp thoại Xuất vẽ đúng bấy nhiêu nút. Một file cũng dùng được:
    /// tải xong ×4 mà chưa tải ×2 thì ×4 phải bấm được ngay, không bắt chờ cho đủ bộ.
    pub ty_le: Vec<u32>,
    /// Tên file còn thiếu — để câu lỗi nói được «thiếu cái nào», không chỉ «thiếu».
    pub thieu: Vec<String>,
    /// Kho đang tra, trả về để màn hình chỉ đúng chỗ cho Đại ca bỏ file vào.
    pub kho: String,
    /// Tổng byte của bộ đủ — UI hiện «133 MB» mà không phải gõ lại con số ở tầng JS.
    pub tong_byte: u64,
    /// Có model phóng to VIDEO (compact) chưa — mở khoá lựa chọn «AI» ở tab Phóng to của MiniMax.
    pub video: bool,
}

/// Bản THUẦN của phép xét — nhận «file nào có mặt» làm ĐỐI SỐ (§N-bis-1: trong một `#[test]`,
/// mọi câu hỏi về thế giới bên ngoài phải là đối số). Bản mỏng bên dưới đi hỏi đĩa rồi gọi nó.
fn xet_kho(kho: &Path, co_file: &[bool]) -> KhoEsrgan {
    let thieu = kho_model::thieu(&HO, co_file);
    let ty_le: Vec<u32> = TY_LE
        .iter()
        .zip(co_file.iter().copied())
        .filter_map(|(t, co)| if co { *t } else { None })
        .collect();
    let video = TRONG_SO
        .iter()
        .zip(co_file.iter().copied())
        .any(|(m, co)| co && m.ten == TEN_MODEL_VIDEO);
    KhoEsrgan {
        san_sang: thieu.is_empty(),
        ty_le,
        thieu,
        kho: kho.to_string_lossy().into_owned(),
        tong_byte: HO.tong_byte,
        video,
    }
}

/// Đường model phóng to video + nó có TRÊN ĐĨA ĐÚNG ĐỘ DÀI chưa (file tải cụt mang đúng tên vẫn là
/// thiếu — cùng luật `llm_san_sang`). Người đọc: `minimax::phongto_ai` (trước khi spawn, và lệnh
/// hỏi năng lực của tab Phóng to).
pub fn model_video(app: &AppHandle) -> (PathBuf, bool) {
    let kho = kho_model::kho_dang_dung(app, &HO);
    let duong = kho.join(TEN_MODEL_VIDEO);
    let dung = TRONG_SO
        .iter()
        .find(|m| m.ten == TEN_MODEL_VIDEO)
        .is_some_and(|m| std::fs::metadata(&duong).map(|x| x.is_file() && x.len() == m.byte).unwrap_or(false));
    (duong, dung)
}

#[tauri::command]
pub fn esrgan_kho_san_sang(app: AppHandle) -> KhoEsrgan {
    let kho = kho_model::kho_dang_dung(&app, &HO);
    let co = kho_model::co_tren_dia(&kho, &HO);
    xet_kho(&kho, &co)
}

/// Hộp thoại chọn thư mục kho. Trả path đã chọn (CHƯA persist — UI xác nhận bằng `esrgan_dat_kho`),
/// `None` nếu Boss bấm Huỷ.
#[tauri::command]
pub async fn esrgan_chon_kho(app: AppHandle) -> Result<Option<PathBuf>, String> {
    kho_model::chon_kho(app).await
}

/// Đặt kho mới + persist, trả LUÔN trạng thái mới. KHÔNG dời file hộ — đổi kho là TRỎ sang chỗ
/// khác; muốn mang file theo thì đó là `esrgan_doi_kho(chuyen_file: true)`.
#[tauri::command]
pub fn esrgan_dat_kho(app: AppHandle, kho: String) -> Result<KhoEsrgan, String> {
    kho_model::ghi_kho(&app, &HO, &kho)?;
    Ok(esrgan_kho_san_sang(app))
}

/// Mở kho trong Finder — tạo trước nếu chưa có để Finder không kêu «không tồn tại».
#[tauri::command]
pub fn esrgan_mo_kho(app: AppHandle) -> Result<(), String> {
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
pub async fn esrgan_xoa_trong_so(app: AppHandle, ten: String) -> Result<KhoEsrgan, String> {
    tauri::async_runtime::spawn_blocking(move || {
        kho_model::xoa_trong_so(&app, &HO, &ten)?;
        Ok(esrgan_kho_san_sang(app))
    })
    .await
    .map_err(|e| format!("khong-xoa-duoc: {e}"))?
}

/// ĐỔI kho, tuỳ chọn DỜI file sang kho mới (chép → so size + sha256 → xoá nguồn). Không dời ⇒ chỉ
/// trỏ lại như `esrgan_dat_kho`. Từ chối khi kho cũ còn `.dangtai`.
#[tauri::command]
pub async fn esrgan_doi_kho(app: AppHandle, kho: String, chuyen_file: bool) -> Result<KhoEsrgan, String> {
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
    esrgan_dat_kho(app, kho)
}

/// Sổ tải của họ này. Newtype riêng để Tauri `State` phân biệt bảy sổ — dùng chung một `State` là
/// cú Huỷ của họ này giết lượt tải của họ kia.
#[derive(Default)]
pub struct SoTaiEsrgan(pub So);

/// Tải trọng số. File dở mang đuôi `.dangtai`; mạng đứt thì lần sau nối đúng byte. Chỉ sau khi
/// đúng CẢ kích thước LẪN SHA-256 mới đổi tên nguyên tử thành file engine nhìn thấy.
#[tauri::command]
pub async fn esrgan_tai_trong_so(
    app: AppHandle,
    so: State<'_, SoTaiEsrgan>,
    id: String,
) -> Result<KhoEsrgan, String> {
    kho_model::tai(app.clone(), &so.0, &HO, id).await?;
    Ok(esrgan_kho_san_sang(app))
}

/// Huỷ tải. File `.dangtai` được GIỮ để lần sau tiếp tục, không tải lại phần đã có.
/// Huỷ một id CHƯA có con thì cắm bia mộ — §N6, xem `kho_model.rs`.
#[tauri::command]
pub async fn esrgan_huy(so: State<'_, SoTaiEsrgan>, id: String) -> Result<String, String> {
    // Hai chữ này là hợp đồng IPC của họ này, KHÔNG phải chữ chung — sdcpp trả bộ chữ khác.
    Ok(match kho_model::huy_roi_luong(&so.0, id).await? {
        KetQuaHuy::DaGiet => "da-giet".into(),
        KetQuaHuy::CamBiaMo => "da-cam-bia-mo".into(),
    })
}

/// App thoát: đóng sổ rồi giết mọi curl còn sống. Gọi từ `RunEvent::Exit`, cạnh `sdcpp::dong_het`.
pub fn dong_het(app: &AppHandle) {
    use tauri::Manager;
    let Some(so) = app.try_state::<SoTaiEsrgan>() else { return };
    kho_model::dong_het(&so.0);
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Bảng danh sách trắng phải TỰ NHẤT QUÁN: tổng byte khai riêng (`HO.tong_byte`) là con số
    /// UI hiện trước khi tải, và nếu nó lệch tổng thật thì thanh tiến độ về 103% hoặc đứng ở 97%.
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

    /// `ty_le` phải phản ánh ĐÚNG file nào có — đây là thứ hộp thoại Xuất dựa vào để không vẽ
    /// nút giả, nên nó được kiểm ở cả bốn tổ hợp chứ không chỉ ca «đủ bộ».
    #[test]
    fn xet_kho_bao_dung_ty_le() {
        let k = Path::new("/tmp/kho");
        assert_eq!(xet_kho(k, &[true, true, true]).ty_le, vec![2, 4]);
        assert!(xet_kho(k, &[true, true, true]).san_sang);
        assert!(xet_kho(k, &[true, true, true]).video);
        assert_eq!(xet_kho(k, &[false, true, false]).ty_le, vec![4]);
        assert_eq!(
            xet_kho(k, &[false, true, true]).thieu,
            vec!["real_esrgan_x2.onnx"]
        );
        assert!(!xet_kho(k, &[false, true, true]).san_sang);
        assert_eq!(xet_kho(k, &[true, false, false]).ty_le, vec![2]);
        assert!(xet_kho(k, &[false, false, false]).ty_le.is_empty());
        assert_eq!(xet_kho(k, &[false, false, false]).thieu.len(), 3);
        // Model video KHÔNG mở khoá tỉ lệ ảnh nào — và thiếu nó thì bộ «đủ» chưa đủ (máy đã có hai
        // file ảnh từ 04/09 sẽ thấy đúng một dòng thiếu: file compact).
        let chi_video = xet_kho(k, &[false, false, true]);
        assert!(chi_video.ty_le.is_empty() && chi_video.video);
        let cu = xet_kho(k, &[true, true, false]);
        assert_eq!(cu.ty_le, vec![2, 4]);
        assert!(!cu.video && !cu.san_sang);
        assert_eq!(cu.thieu, vec![TEN_MODEL_VIDEO]);
    }

    /// Dòng compact phải đúng số đã đối chiếu hai nguồn (HF tree API + manifest Concat, 24/09) và
    /// giấy phép BSD-3 của chính Real-ESRGAN. Đổi một chữ số là lượt tải bị `kho_model` từ chối.
    #[test]
    fn dong_model_video_dung_so_doi_chieu() {
        let m = TRONG_SO.iter().find(|m| m.ten == TEN_MODEL_VIDEO).expect("thiếu dòng compact");
        assert_eq!(m.byte, 4_866_417);
        assert_eq!(m.sha256, "1940a93ee08283a0a7286183186357b1688fe9fa8ede74604b424586aaddf112");
        assert!(m.url.starts_with("https://huggingface.co/CoderViking/realesr-general-x4v3-onnx/"));
        assert!(m.url.ends_with(TEN_MODEL_VIDEO));
    }

    /// Tên file cài đặt là HỢP ĐỒNG với engine Python. Đổi nó ở đây mà quên đổi bên Python là
    /// engine mất đường tới kho Boss vừa chọn — im lặng, không một câu lỗi nào. Phép thử này mới
    /// có từ lượt gộp 12/09: trước đó hằng ấy nằm trong một `fn` và không ai canh.
    #[test]
    fn ten_file_cai_dat_va_kho_chung_dung_hop_dong() {
        assert_eq!(HO.ten_cai_dat, "esrgan-settings.json");
        assert_eq!(HO.kho_chung, "/Users/Shared/AI_LIBRARY/SKY_Engine/ESRGAN");
        assert_eq!(HO.bien_an_toan, 200_000_000);
    }

    /// `TY_LE` là mảng SONG SONG với `TRONG_SO` — lệch một ô là UI vẽ nút ×2 cho file ×4, và
    /// không một phép thử nào khác bắt được vì cả hai bảng vẫn «đúng» một mình.
    #[test]
    fn ty_le_song_song_voi_bang_trong_so() {
        assert_eq!(TY_LE.len(), TRONG_SO.len());
        for (t, ty) in TRONG_SO.iter().zip(TY_LE.iter()) {
            match ty {
                Some(ty) => assert!(t.ten.starts_with(&format!("real_esrgan_x{ty}")), "{} không khớp tỉ lệ ×{ty}", t.ten),
                None => assert_eq!(t.ten, TEN_MODEL_VIDEO, "chỉ model video được phép không mở khoá tỉ lệ ảnh"),
            }
        }
    }
}
