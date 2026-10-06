//! KHO TRỌNG SỐ DÒ VẬT THỂ (YOLOX) — tải · xoá · dời · chọn kho (04/09; gộp máy tải 12/09).
//!
//! =================================================================================================
//! FILE NÀY CHỈ CÒN PHẦN RIÊNG CỦA HỌ YOLOX
//! =================================================================================================
//! Máy tải — sổ tiến trình con, bia mộ §N6, vòng `curl --continue-at` ghi `.dangtai`, kiểm độ dài
//! + SHA-256, đổi tên nguyên tử, huỷ, dọn lúc thoát — nay sống MỘT LẦN ở `kho_model.rs`. Trước
//! 12/09 nó nằm ở bảy chỗ (81–85 % trùng nhau), và cái hỏng là lượt sửa kế tiếp chỉ chạm sáu trên
//! bảy. Xem khối đầu `kho_model.rs`.
//!
//! Ở LẠI ĐÂY: bảng `TRONG_SO` (danh sách trắng ghim ở tầng Rust — webview KHÔNG truyền URL/tên/
//! hash vào), kho chung, tên file cài đặt (hợp đồng với `retouch/detect.py::kho()`), biên an toàn,
//! `KhoYolox` mà UI đọc, và phép thử GIẤY PHÉP.
//!
//! =================================================================================================
//! VÌ SAO MỘT KHO RIÊNG THAY VÌ DÙNG CHUNG KHO CỦA `esrgan.rs`
//! =================================================================================================
//! Cùng KHUÔN, khác SỔ: kho là thứ Boss **dời được độc lập**. SDCPP giữ 7 GB trọng số sinh ảnh,
//! ESRGAN 128 MB, bộ này 36 MB, và ba thứ ấy có quyền nằm trên ba ổ. Dùng chung một trường `kho`
//! là đổi một chỗ thì hai chỗ kia lặng lẽ đi theo.
//!
//! =================================================================================================
//! XUẤT XỨ TRỌNG SỐ — VÀ VÌ SAO **KHÔNG** PHẢI YOLOv8/v11 CỦA ULTRALYTICS
//! =================================================================================================
//! Cái tên «YOLO» hôm nay hầu hết trỏ về `ultralytics`. Chúng là **AGPL-3.0**: dùng trong một app
//! đóng gói BÁN RA buộc phát hành toàn bộ mã nguồn app theo cùng giấy phép, trừ khi mua giấy phép
//! thương mại. App này bán ra ⇒ **cửa đóng**, không có mẹo nào lách. YOLOv6 cũng GPL.
//!
//! Nên: **YOLOX** của Megvii — **Apache-2.0** cho cả mã lẫn trọng số — và file dưới đây là
//! **release CHÍNH THỨC của chính repo ấy**, không phải một bản xuất lại của bên thứ ba như ca
//! Real-ESRGAN. SHA-256 đo bằng `shasum -a 256` trên file tải về ngày 04/09/2026.

use std::path::{Path, PathBuf};

use serde::Serialize;
use tauri::{AppHandle, State};

use crate::kho_model::{self, HoModel, KetQuaHuy, So, TrongSo};

/// Kho model dùng chung của cả máy — PHẢI trùng TỪNG KÝ TỰ với `KHO_CHUNG` ở
/// `engine/retouch/detect.py` và `app/src/lib/yolox/model.ts`. Lệch một ký tự thì màn hình báo
/// «đã có model» còn engine đi tìm ở thư mục khác, và triệu chứng duy nhất là một câu lỗi vô
/// nghĩa sau khi Boss đã bấm «Dò vật thể».
const KHO_CHUNG: &str = "/Users/Shared/AI_LIBRARY/SKY_Engine/YOLOX";

/// **MỘT file, không có cỡ để chọn.** Ba cỡ (`s` · `tiny` · `nano`) đều tải được từ cùng release,
/// nhưng bày cả ba là bắt Boss trả lời một câu hỏi kỹ thuật mà ta đã có số đo để trả lời hộ:
/// `yolox_s` chạy 45 ms trên CPU máy này — dưới ngưỡng cảm nhận — trong khi `tiny` đổi 25 ms lấy
/// độ chính xác thấp hơn hẳn trên vật NHỎ ở nền, mà vật nhỏ ở nền chính là ca việc này sinh ra
/// để giải. Xem khối cùng tên ở `engine/retouch/detect.py`.
static TRONG_SO: [TrongSo; 1] = [TrongSo {
    ten: "yolox_s.onnx",
    byte: 35_858_002,
    sha256: "c5c2d13e59ae883e6af3b45daea64af4833a4951c92d116ec270d9ddbe998063",
    url: "https://github.com/Megvii-BaseDetection/YOLOX/releases/download/0.1.1rc0/yolox_s.onnx",
}];

/// Sổ tay của họ — phần RIÊNG mà `kho_model` đọc. `static` chứ không `const`: bảng này phải sống
/// qua một `spawn_blocking`, và `&'static` là cách rẻ nhất để nói điều đó.
static HO: HoModel = HoModel {
    ten_ho: "yolox",
    kho_chung: KHO_CHUNG,
    // **Tên file này là hợp đồng với engine Python** — `retouch/detect.py::kho()` đọc đúng nó để
    // biết Boss đã dời kho đi đâu. Nằm NGOÀI kho: dời kho sang ổ ngoài thì đường tới kho vẫn phải
    // còn ở máy để lần mở sau tìm được.
    ten_cai_dat: "yolox-settings.json",
    trong_so: &TRONG_SO,
    tong_byte: 35_858_002,
    // Biên an toàn dung lượng trống. Nhỏ hơn biên 200 MB của ESRGAN vì bộ này nhỏ hơn ~4 lần —
    // đòi nhiều hơn là từ chối oan một ổ ngoài gần đầy nhưng vẫn thừa chỗ.
    bien_an_toan: 100_000_000,
    kenh_tai: "yolox-tai",
    kenh_doi_kho: "yolox-doi-kho",
};

/// ⛔ LUẬT APP: KHÔNG NÚT GIẢ. UI hỏi trước khi vẽ nút «Dò vật thể», và khi thiếu thì nó có TÊN
/// FILE còn thiếu để nói cho ra chuyện, không phải một chữ `false` trần.
#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct KhoYolox {
    pub san_sang: bool,
    /// Tên file còn thiếu — để câu trên màn hình nói được «thiếu cái nào».
    pub thieu: Vec<String>,
    /// Kho đang tra, trả về để màn hình chỉ đúng chỗ cho Boss bỏ file vào.
    pub kho: String,
    pub tong_byte: u64,
}

/// Bản THUẦN của phép xét — nhận «file nào có mặt» làm ĐỐI SỐ (§N-bis-1: trong một `#[test]`,
/// mọi câu hỏi về thế giới bên ngoài phải là đối số). Bản mỏng bên dưới đi hỏi đĩa rồi gọi nó.
fn xet_kho(kho: &Path, co_file: &[bool]) -> KhoYolox {
    let thieu = kho_model::thieu(&HO, co_file);
    KhoYolox {
        san_sang: thieu.is_empty(),
        thieu,
        kho: kho.to_string_lossy().into_owned(),
        tong_byte: HO.tong_byte,
    }
}

#[tauri::command]
pub fn yolox_kho_san_sang(app: AppHandle) -> KhoYolox {
    let kho = kho_model::kho_dang_dung(&app, &HO);
    let co = kho_model::co_tren_dia(&kho, &HO);
    xet_kho(&kho, &co)
}

/// Hộp thoại chọn thư mục kho. Trả path đã chọn (CHƯA persist — UI xác nhận bằng `yolox_dat_kho`),
/// `None` nếu Boss bấm Huỷ.
#[tauri::command]
pub async fn yolox_chon_kho(app: AppHandle) -> Result<Option<PathBuf>, String> {
    kho_model::chon_kho(app).await
}

/// Đặt kho mới + persist, trả LUÔN trạng thái mới. KHÔNG dời file hộ — đổi kho là TRỎ sang chỗ
/// khác; muốn mang file theo thì đó là `yolox_doi_kho(chuyen_file: true)`.
#[tauri::command]
pub fn yolox_dat_kho(app: AppHandle, kho: String) -> Result<KhoYolox, String> {
    kho_model::ghi_kho(&app, &HO, &kho)?;
    Ok(yolox_kho_san_sang(app))
}

/// Mở kho trong Finder — tạo trước nếu chưa có để Finder không kêu «không tồn tại».
#[tauri::command]
pub fn yolox_mo_kho(app: AppHandle) -> Result<(), String> {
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
pub async fn yolox_xoa_trong_so(app: AppHandle, ten: String) -> Result<KhoYolox, String> {
    tauri::async_runtime::spawn_blocking(move || {
        kho_model::xoa_trong_so(&app, &HO, &ten)?;
        Ok(yolox_kho_san_sang(app))
    })
    .await
    .map_err(|e| format!("khong-xoa-duoc: {e}"))?
}

/// ĐỔI kho, tuỳ chọn DỜI file sang kho mới (chép → so size + sha256 → xoá nguồn). Không dời ⇒ chỉ
/// trỏ lại như `yolox_dat_kho`. Từ chối khi kho cũ còn `.dangtai`.
#[tauri::command]
pub async fn yolox_doi_kho(app: AppHandle, kho: String, chuyen_file: bool) -> Result<KhoYolox, String> {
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
    yolox_dat_kho(app, kho)
}

/// Sổ tải của họ này. Newtype riêng để Tauri `State` phân biệt bảy sổ — dùng chung một `State` là
/// cú Huỷ của họ này giết lượt tải của họ kia.
#[derive(Default)]
pub struct SoTaiYolox(pub So);

/// Tải trọng số 36 MB. File dở mang đuôi `.dangtai`; mạng đứt thì lần sau nối đúng byte.
#[tauri::command]
pub async fn yolox_tai_trong_so(
    app: AppHandle,
    so: State<'_, SoTaiYolox>,
    id: String,
) -> Result<KhoYolox, String> {
    kho_model::tai(app.clone(), &so.0, &HO, id).await?;
    Ok(yolox_kho_san_sang(app))
}

/// Huỷ tải. File `.dangtai` được GIỮ để lần sau tiếp tục, không tải lại phần đã có.
/// Huỷ một id CHƯA có con thì cắm bia mộ — §N6, xem `kho_model.rs`.
#[tauri::command]
pub async fn yolox_huy(so: State<'_, SoTaiYolox>, id: String) -> Result<String, String> {
    // Hai chữ này là hợp đồng IPC của họ này, KHÔNG phải chữ chung — sdcpp trả bộ chữ khác.
    Ok(match kho_model::huy_roi_luong(&so.0, id).await? {
        KetQuaHuy::DaGiet => "da-giet".into(),
        KetQuaHuy::CamBiaMo => "da-cam-bia-mo".into(),
    })
}

/// App thoát: đóng sổ rồi giết mọi curl còn sống. Gọi từ `RunEvent::Exit`, cạnh `esrgan::dong_het`.
pub fn dong_het(app: &AppHandle) {
    use tauri::Manager;
    let Some(so) = app.try_state::<SoTaiYolox>() else { return };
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

    /// GIẤY PHÉP LÀ CHẶN CỨNG, và nó phải kiểm được bằng máy chứ không chỉ nằm trong một khối
    /// chú thích: URL trọng số phải trỏ về repo YOLOX (Apache-2.0) của Megvii. Ngày ai đó «tiện
    /// tay» đổi sang một bản Ultralytics là ngày app dính AGPL-3.0 mà không ai đọc lại đầu file.
    #[test]
    fn url_tro_ve_nguon_apache() {
        for t in &TRONG_SO {
            assert!(
                t.url.starts_with("https://github.com/Megvii-BaseDetection/YOLOX/releases/"),
                "{} phải tải từ release CHÍNH THỨC của YOLOX (Apache-2.0), đang trỏ {}",
                t.ten, t.url
            );
            assert!(
                !t.url.to_ascii_lowercase().contains("ultralytics"),
                "{} trỏ về Ultralytics — YOLOv8/v11 là AGPL-3.0, cấm cửa với app bán ra",
                t.ten
            );
        }
    }

    /// `thieu` phải phản ánh ĐÚNG file nào có — đây là thứ tab AI dựa vào để không vẽ nút giả.
    #[test]
    fn xet_kho_bao_dung_trang_thai() {
        let k = Path::new("/tmp/kho");
        assert!(xet_kho(k, &[true]).san_sang);
        assert!(xet_kho(k, &[true]).thieu.is_empty());
        assert!(!xet_kho(k, &[false]).san_sang);
        assert_eq!(xet_kho(k, &[false]).thieu, vec!["yolox_s.onnx"]);
        assert_eq!(xet_kho(k, &[false]).kho, "/tmp/kho");
    }

    /// Tên file cài đặt là HỢP ĐỒNG với `retouch/detect.py::kho()`. Đổi nó ở đây mà quên đổi bên
    /// Python là engine mất đường tới kho Boss vừa chọn, im lặng, không một câu lỗi nào.
    #[test]
    fn ten_file_cai_dat_dung_hop_dong() {
        assert_eq!(HO.ten_cai_dat, "yolox-settings.json");
        assert_eq!(HO.kho_chung, "/Users/Shared/AI_LIBRARY/SKY_Engine/YOLOX");
    }
}
