//! KHO TRỌNG SỐ CHỌN VÙNG (SAM 2.1 tiny) — tải · xoá · dời · chọn kho (04/09 chiều).
//!
//! =================================================================================================
//! CÙNG KHUÔN `yolox.rs`, VÀ SỔ VẪN PHẢI RIÊNG
//! =================================================================================================
//! Đúng lý do `esrgan.rs` đã viết khi nó tách khỏi `sdcpp.rs`, rồi `yolox.rs` chép lại: kho là thứ
//! Đại ca **dời được độc lập**. SDCPP giữ 7 GB trọng số sinh ảnh, ESRGAN 128 MB, YOLOX 36 MB, bộ
//! này 149 MB — và bốn thứ ấy có quyền nằm trên bốn ổ. Dùng chung một trường `kho` là đổi một chỗ
//! thì ba chỗ kia lặng lẽ đi theo. Đổi lại: mọi bài học §N6 phải được CHÉP chứ không rút gọn —
//! danh sách trắng ghim ở Rust, sổ ghi TRƯỚC khi spawn, `.dangtai` + `--continue-at`, kiểm SHA-256
//! trước khi đổi tên nguyên tử.
//!
//! =================================================================================================
//! BA CHỖ KHÁC `yolox.rs`, MỖI CHỖ MỘT LÝ DO
//! =================================================================================================
//! **(1) BỐN FILE, KHÔNG PHẢI MỘT — nên có ca «thiếu một nửa» thật.** `.onnx_data` là *external
//! data* của ONNX: tên nó nằm CỨNG bên trong `.onnx`, hai file phải cùng thư mục và KHÔNG được đổi
//! tên. `yolox.rs` một file nên trạng thái thẻ là nhị phân; ở đây tải đứt giữa chừng để lại encoder
//! đủ và decoder cụt, và một thẻ báo «đã cài» lúc ấy là một lời nói dối mà triệu chứng sẽ là một
//! câu lỗi ONNX ở tận trong engine. `xet_kho` đòi ĐỦ BỐN, và có hẳn một `#[test]` cho ca 3/4.
//!
//! **(2) URL GHIM THEO SHA COMMIT, không phải nhánh `main`.** Trọng số YOLOX lấy từ một *release*
//! GitHub — thứ bất biến theo định nghĩa. Ở đây nguồn là một repo Hugging Face, và `main` là một
//! nhánh DI ĐỘNG: chủ repo xuất lại bằng một opset khác là mọi `sha256` dưới đây sai hết, người
//! dùng bấm Tải, chờ 149 MB, rồi nhận «sai-bam» không lý do nào đọc được. Ghim commit thì hoặc
//! đúng file cũ, hoặc 404 ngay từ byte đầu. `cargo test` canh cả hai vế.
//!
//! **(3) BIÊN AN TOÀN 200 MB** như ESRGAN, không phải 100 MB như YOLOX — cùng bậc dung lượng thì
//! cùng biên.
//!
//! =================================================================================================
//! XUẤT XỨ & GIẤY PHÉP — GHI ĐÚNG, KỂ CẢ KHI NÓ KHÔNG CÒN LÀ CHẶN
//! =================================================================================================
//! Đại ca chốt 04/09: app KHÔNG thương mại ⇒ giấy phép hết là cửa đóng. Nhưng thẻ model KHAI giấy
//! phép để nói thật, nên ghi cho đúng: **SAM 2.1 của Meta là Apache-2.0** (cả mã lẫn trọng số);
//! bản ONNX ở đây là `onnx-community/sam2.1-hiera-tiny-ONNX`, một bản CHUYỂN ĐỊNH DẠNG của trọng
//! số ấy, và thẻ model của nó **không khai giấy phép riêng** — khác ca YOLOX vốn lấy từ release
//! chính thức của chính repo gốc. Không dùng bản ONNX nào của các repo bọc SAM có mã AGPL/GPL
//! (Ultralytics `SAM`, `FastSAM`): chốt «không thương mại» KHÔNG gỡ ràng buộc AGPL.
//!
//! SHA-256 đo bằng `shasum -a 256` trên bốn file tải về ngày 04/09/2026.
//!
//! =================================================================================================
//! MÁY TẢI NAY Ở `kho_model.rs` — FILE NÀY CHỈ CÒN PHẦN RIÊNG (12/09, phát hiện C43)
//! =================================================================================================
//! Sổ tiến trình con, bia mộ §N6, vòng `curl --continue-at` ghi `.dangtai`, kiểm độ dài + SHA-256,
//! đổi tên nguyên tử, huỷ, dọn lúc thoát — tất cả sống MỘT LẦN ở `kho_model.rs`. Trước lượt gộp
//! chúng nằm ở BẢY file gần trùng byte (81–85 %), và cái hỏng là lượt sửa kế tiếp chỉ chạm sáu
//! trên bảy. Ở lại đây: bảng `TRONG_SO`, hằng riêng, `KhoSam` mà UI đọc, và mọi phép thử về
//! giấy phép/xuất xứ.

use std::path::{Path, PathBuf};

use serde::Serialize;
use tauri::{AppHandle, State};

use crate::kho_model::{self, HoModel, KetQuaHuy, So, TrongSo};

/// Kho model dùng chung của cả máy — PHẢI trùng TỪNG KÝ TỰ với hằng cùng tên ở engine Python và ở
/// tầng TS. Lệch một ký tự thì màn hình báo «đã có model» còn engine đi tìm ở thư mục khác, và
/// triệu chứng duy nhất là một câu lỗi vô nghĩa sau cú bấm.
const KHO_CHUNG: &str = "/Users/Shared/AI_LIBRARY/SKY_Engine/SAM2";

/// **BỐN file, và KHÔNG được đổi tên.** `.onnx_data` là *external data* của ONNX: tên file ấy
/// nằm CỨNG bên trong `.onnx`, nên một cái tên «đẹp hơn» là ORT nạp xong đồ thị rồi không tìm
/// thấy trọng số. Hai cặp phải nằm CÙNG THƯ MỤC. Xem khối «BỐN FILE» ở
/// `engine/retouch/segment_anything.py`.
///
/// URL ghim theo **SHA COMMIT** của repo Hugging Face, không phải `main`: `main` là một nhánh
/// di động, và một bản xuất lại (quantize khác, opset khác) sẽ làm mọi `sha256` dưới đây sai
/// hết — người dùng bấm Tải, chờ 149 MB, rồi nhận «sai-bam» không lý do. Ghim commit thì hoặc
/// đúng file cũ, hoặc 404 ngay từ byte đầu.
static TRONG_SO: [TrongSo; 4] = [
    TrongSo {
        ten: "vision_encoder.onnx",
        byte: 354_238,
        sha256: "4f30aacd3aaefbca81a0b7fe4c1fc96345570ea0a6f80ced599493d1b3be2e8c",
        url: "https://huggingface.co/onnx-community/sam2.1-hiera-tiny-ONNX/resolve/814a066640debee5a91e70aa401fb8e17e030503/onnx/vision_encoder.onnx",
    },
    TrongSo {
        ten: "vision_encoder.onnx_data",
        byte: 134_084_864,
        sha256: "e83df9866a5afe68ea7f0f721f18f65137fc3acbf0da1c74e946d363e09c69cc",
        url: "https://huggingface.co/onnx-community/sam2.1-hiera-tiny-ONNX/resolve/814a066640debee5a91e70aa401fb8e17e030503/onnx/vision_encoder.onnx_data",
    },
    TrongSo {
        ten: "prompt_encoder_mask_decoder.onnx",
        byte: 213_114,
        sha256: "874414704c5d686db7d206a35f6e15d26563d50c8c4468fccc6739bd7e491dcf",
        url: "https://huggingface.co/onnx-community/sam2.1-hiera-tiny-ONNX/resolve/814a066640debee5a91e70aa401fb8e17e030503/onnx/prompt_encoder_mask_decoder.onnx",
    },
    TrongSo {
        ten: "prompt_encoder_mask_decoder.onnx_data",
        byte: 20_958_208,
        sha256: "e9874d900dd4134ed60eab1e97910327c2419e0b2954485d8fd6e7f1a1470f47",
        url: "https://huggingface.co/onnx-community/sam2.1-hiera-tiny-ONNX/resolve/814a066640debee5a91e70aa401fb8e17e030503/onnx/prompt_encoder_mask_decoder.onnx_data",
    },
];

/// Sổ tay của họ — toàn bộ phần RIÊNG mà `kho_model` đọc. `static` chứ không `const`: bảng này
/// phải sống qua một `spawn_blocking`, và `&'static` là cách rẻ nhất để nói điều đó.
static HO: HoModel = HoModel {
    ten_ho: "sam",
    kho_chung: KHO_CHUNG,
    // **Tên file này là hợp đồng với engine Python** — `retouch/segment_anything.py` đọc đúng
    // file này để biết Boss đã dời kho đi đâu.
    ten_cai_dat: "sam-settings.json",
    trong_so: &TRONG_SO,
    tong_byte: 155_610_424,
    // Biên an toàn dung lượng trống — 200 MB như ESRGAN, vì bộ này cùng bậc dung lượng (149 MB
    // so với 128 MB) chứ không phải bậc 36 MB của YOLOX.
    bien_an_toan: 200_000_000,
    kenh_tai: "sam-tai",
    kenh_doi_kho: "sam-doi-kho",
};


#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct KhoSam {
    pub san_sang: bool,
    /// Tên file còn thiếu — để câu trên màn hình nói được «thiếu cái nào».
    pub thieu: Vec<String>,
    /// Kho đang tra, trả về để màn hình chỉ đúng chỗ cho Đại ca bỏ file vào.
    pub kho: String,
    pub tong_byte: u64,
}

/// Bản THUẦN của phép xét — nhận «file nào có mặt» làm ĐỐI SỐ (§N-bis-1: trong một `#[test]`,
/// mọi câu hỏi về thế giới bên ngoài phải là đối số). Bản mỏng bên dưới đi hỏi đĩa rồi gọi nó.
fn xet_kho(kho: &Path, co_file: &[bool]) -> KhoSam {
    let thieu = kho_model::thieu(&HO, co_file);
    KhoSam {
        san_sang: thieu.is_empty(),
        thieu,
        kho: kho.to_string_lossy().into_owned(),
        tong_byte: HO.tong_byte,
    }
}

#[tauri::command]
pub fn sam_kho_san_sang(app: AppHandle) -> KhoSam {
    let kho = kho_model::kho_dang_dung(&app, &HO);
    let co = kho_model::co_tren_dia(&kho, &HO);
    xet_kho(&kho, &co)
}

/// Hộp thoại chọn thư mục kho. Trả path đã chọn (CHƯA persist — UI xác nhận bằng `sam_dat_kho`),
/// `None` nếu Boss bấm Huỷ.
#[tauri::command]
pub async fn sam_chon_kho(app: AppHandle) -> Result<Option<PathBuf>, String> {
    kho_model::chon_kho(app).await
}

/// Đặt kho mới + persist, trả LUÔN trạng thái mới. KHÔNG dời file hộ — đổi kho là TRỎ sang chỗ
/// khác; muốn mang file theo thì đó là `sam_doi_kho(chuyen_file: true)`.
#[tauri::command]
pub fn sam_dat_kho(app: AppHandle, kho: String) -> Result<KhoSam, String> {
    kho_model::ghi_kho(&app, &HO, &kho)?;
    Ok(sam_kho_san_sang(app))
}

/// Mở kho trong Finder — tạo trước nếu chưa có để Finder không kêu «không tồn tại».
#[tauri::command]
pub fn sam_mo_kho(app: AppHandle) -> Result<(), String> {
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
pub async fn sam_xoa_trong_so(app: AppHandle, ten: String) -> Result<KhoSam, String> {
    tauri::async_runtime::spawn_blocking(move || {
        kho_model::xoa_trong_so(&app, &HO, &ten)?;
        Ok(sam_kho_san_sang(app))
    })
    .await
    .map_err(|e| format!("khong-xoa-duoc: {e}"))?
}

/// ĐỔI kho, tuỳ chọn DỜI file sang kho mới (chép → so size + sha256 → xoá nguồn). Không dời ⇒ chỉ
/// trỏ lại như `sam_dat_kho`. Từ chối khi kho cũ còn `.dangtai`.
#[tauri::command]
pub async fn sam_doi_kho(app: AppHandle, kho: String, chuyen_file: bool) -> Result<KhoSam, String> {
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
    sam_dat_kho(app, kho)
}

/// Sổ tải của họ này. Newtype riêng để Tauri `State` phân biệt bảy sổ — dùng chung một `State` là
/// cú Huỷ của họ này giết lượt tải của họ kia.
#[derive(Default)]
pub struct SoTaiSam(pub So);

/// Tải trọng số. File dở mang đuôi `.dangtai`; mạng đứt thì lần sau nối đúng byte. Chỉ sau khi
/// đúng CẢ kích thước LẪN SHA-256 mới đổi tên nguyên tử thành file engine nhìn thấy.
#[tauri::command]
pub async fn sam_tai_trong_so(
    app: AppHandle,
    so: State<'_, SoTaiSam>,
    id: String,
) -> Result<KhoSam, String> {
    kho_model::tai(app.clone(), &so.0, &HO, id).await?;
    Ok(sam_kho_san_sang(app))
}

/// Huỷ tải. File `.dangtai` được GIỮ để lần sau tiếp tục, không tải lại phần đã có.
/// Huỷ một id CHƯA có con thì cắm bia mộ — §N6, xem `kho_model.rs`.
#[tauri::command]
pub async fn sam_huy(so: State<'_, SoTaiSam>, id: String) -> Result<String, String> {
    // Hai chữ này là hợp đồng IPC của họ này, KHÔNG phải chữ chung — sdcpp trả bộ chữ khác.
    Ok(match kho_model::huy_roi_luong(&so.0, id).await? {
        KetQuaHuy::DaGiet => "da-giet".into(),
        KetQuaHuy::CamBiaMo => "da-cam-bia-mo".into(),
    })
}

/// App thoát: đóng sổ rồi giết mọi curl còn sống. Gọi từ `RunEvent::Exit`, cạnh `gdino::dong_het`.
pub fn dong_het(app: &AppHandle) {
    use tauri::Manager;
    let Some(so) = app.try_state::<SoTaiSam>() else { return };
    kho_model::dong_het(&so.0);
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Bảng danh sách trắng phải TỰ NHẤT QUÁN: `HO.tong_byte` là con số UI hiện trước khi tải,
    /// và nếu nó lệch tổng thật thì thanh tiến độ về 103% hoặc đứng ở 97%.
    #[test]
    fn tong_byte_khop_bang() {
        assert_eq!(HO.tong_byte, TRONG_SO.iter().map(|t| t.byte).sum::<u64>());
    }

    #[test]
    fn sha256_dung_dinh_dang() {
        for t in &TRONG_SO {
            assert_eq!(t.sha256.len(), 64, "{}", t.ten);
            assert!(
                t.sha256.chars().all(|c| c.is_ascii_hexdigit() && !c.is_ascii_uppercase()),
                "{} phải là 64 hex thường",
                t.ten
            );
        }
    }

    /// XUẤT XỨ PHẢI KIỂM ĐƯỢC BẰNG MÁY, không chỉ nằm trong một khối chú thích. Hai điều:
    /// URL phải trỏ về đúng repo ONNX của SAM 2.1 (trọng số gốc Apache-2.0 của Meta), và nó
    /// phải ghim một SHA COMMIT chứ không phải nhánh `main` — `main` di động thì mọi `sha256`
    /// ở trên có ngày sai hết mà không ai đổi một dòng mã nào.
    #[test]
    fn url_ghim_dung_nguon_va_dung_commit() {
        for t in &TRONG_SO {
            assert!(
                t.url.starts_with(
                    "https://huggingface.co/onnx-community/sam2.1-hiera-tiny-ONNX/resolve/"),
                "{} phải tải từ bản xuất ONNX của SAM 2.1 tiny, đang trỏ {}",
                t.ten, t.url
            );
            let sau = t.url
                .split("/resolve/")
                .nth(1)
                .and_then(|r| r.split('/').next())
                .unwrap_or("");
            assert_eq!(sau.len(), 40, "{} phải ghim SHA commit 40 hex, đang là «{sau}»", t.ten);
            assert!(
                sau.chars().all(|c| c.is_ascii_hexdigit()),
                "{} ghim «{sau}» không phải hex — nhánh di động là bẫy sai-bam", t.ten
            );
        }
    }

    /// Cặp `.onnx` ↔ `.onnx_data` phải ĐỦ ĐÔI. Tên `_data` nằm cứng trong `.onnx`, nên thiếu
    /// một nửa là ORT nạp xong đồ thị rồi chết vì không thấy trọng số — và bảng này là chỗ duy
    /// nhất chặn được việc ai đó «dọn cho gọn» một dòng.
    #[test]
    fn du_doi_onnx_va_external_data() {
        for t in &TRONG_SO {
            if let Some(goc) = t.ten.strip_suffix(".onnx_data") {
                let doi = format!("{goc}.onnx");
                assert!(
                    TRONG_SO.iter().any(|x| x.ten == doi),
                    "{} không có đồ thị {doi} đi kèm", t.ten
                );
            }
        }
        assert_eq!(TRONG_SO.iter().filter(|t| t.ten.ends_with(".onnx_data")).count(), 2);
    }

    /// `thieu` phải phản ánh ĐÚNG file nào có — đây là thứ tab AI dựa vào để không vẽ nút giả.
    #[test]
    fn xet_kho_bao_dung_trang_thai() {
        let k = Path::new("/tmp/kho");
        assert!(xet_kho(k, &[true; 4]).san_sang);
        assert!(xet_kho(k, &[true; 4]).thieu.is_empty());
        assert!(!xet_kho(k, &[false; 4]).san_sang);
        assert_eq!(xet_kho(k, &[false; 4]).thieu.len(), 4);
        assert_eq!(xet_kho(k, &[false; 4]).kho, "/tmp/kho");
        // BA TRÊN BỐN VẪN LÀ CHƯA DÙNG ĐƯỢC — đây là ca mà `yolox.rs` không có, và là ca duy
        // nhất khiến thẻ model có thể nói dối «đã cài».
        let mot_nua = xet_kho(k, &[true, true, true, false]);
        assert!(!mot_nua.san_sang);
        assert_eq!(mot_nua.thieu, vec!["prompt_encoder_mask_decoder.onnx_data"]);
    }

    /// Tên file cài đặt là HỢP ĐỒNG với engine Python. Đổi nó ở đây mà quên đổi bên Python là
    /// engine mất đường tới kho Boss vừa chọn — im lặng, không một câu lỗi nào. Phép thử này mới
    /// có từ lượt gộp 12/09: trước đó hằng ấy nằm trong một `fn` và không ai canh.
    #[test]
    fn ten_file_cai_dat_va_kho_chung_dung_hop_dong() {
        assert_eq!(HO.ten_cai_dat, "sam-settings.json");
        assert_eq!(HO.kho_chung, "/Users/Shared/AI_LIBRARY/SKY_Engine/SAM2");
        assert_eq!(HO.bien_an_toan, 200_000_000);
    }
}
