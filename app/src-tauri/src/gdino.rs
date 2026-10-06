//! KHO TRỌNG SỐ DÒ THEO MÔ TẢ (Grounding DINO tiny) — tải · xoá · dời · chọn kho (05/09).
//!
//! =================================================================================================
//! CÙNG KHUÔN `sam.rs`, VÀ SỔ VẪN PHẢI RIÊNG
//! =================================================================================================
//! Đúng lý do `esrgan.rs` đã viết khi tách khỏi `sdcpp.rs`, rồi `yolox.rs` và `sam.rs` chép lại:
//! kho là thứ Đại ca **dời được độc lập**. Bộ này 719 MB — to nhất trong các kho Retouch, và là
//! thứ đầu tiên người ta muốn đẩy sang ổ ngoài. Dùng chung một trường `kho` với YOLOX là dời cái
//! này thì cái kia lặng lẽ đi theo. Đổi lại: mọi bài học §N6 được CHÉP chứ không rút gọn — danh
//! sách trắng ghim ở Rust, sổ ghi TRƯỚC khi spawn, `.dangtai` + `--continue-at`, kiểm SHA-256
//! trước khi đổi tên nguyên tử.
//!
//! =================================================================================================
//! HAI FILE, KHÔNG PHẢI MỘT — VÀ FILE THỨ HAI KHÔNG PHẢI TRỌNG SỐ
//! =================================================================================================
//! `vocab.txt` (231 KB) là bảng chữ của BERT: engine Python tự tokenize câu Đại ca gõ bằng chính
//! file này (`retouch/ground.py`, WordPiece viết tay — không kéo `tokenizers` vào venv). Thiếu nó
//! thì model 719 MB vô dụng, nên nó nằm trong danh sách trắng như một trọng số, kiểm SHA-256 như
//! một trọng số, và `xet_kho` đòi ĐỦ HAI — cùng lý do `sam.rs` đòi đủ bốn.
//!
//! =================================================================================================
//! URL GHIM THEO SHA COMMIT — cùng lý do `sam.rs`
//! =================================================================================================
//! Nguồn là repo Hugging Face `onnx-community/grounding-dino-tiny-ONNX`; `main` là nhánh DI ĐỘNG.
//! Ghim commit `ff690b0a…` thì hoặc đúng file cũ, hoặc 404 ngay từ byte đầu — không có ca tải 719 MB
//! rồi nhận «sai-bam». `cargo test` canh cả hai vế. Tên file LOCAL đặt lại (`grounding_dino_tiny.onnx`
//! thay cho `onnx/model.onnx`): trong một kho chung, một file tên `model.onnx` là file không ai biết
//! của ai. Cột `url` và cột `ten` tách nhau chính là để làm việc này.
//!
//! =================================================================================================
//! XUẤT XỨ & GIẤY PHÉP — GHI ĐÚNG, KỂ CẢ KHI NÓ KHÔNG CÒN LÀ CHẶN
//! =================================================================================================
//! Grounding DINO của IDEA-Research là Apache-2.0 (mã lẫn trọng số `grounding-dino-tiny`); bản ONNX
//! ở đây là bản chuyển định dạng của `onnx-community` và thẻ model của họ KHAI Apache-2.0 — khác ca
//! SAM, thẻ ONNX không khai. Hai ứng viên khác đã đo và loại (xem `retouch/ground.py`): OWLv2 (chậm
//! hơn 1,6 lần, thẻ ONNX không khai giấy phép) và YOLO-World (AGPL/GPL — chốt «không thương mại»
//! KHÔNG gỡ ràng buộc AGPL).
//!
//! SHA-256 đo bằng `shasum -a 256` trên hai file tải về ngày 05/09/2026, và khớp `lfs.sha256` mà
//! API Hugging Face khai cho `model.onnx`.
//!
//! =================================================================================================
//! MÁY TẢI NAY Ở `kho_model.rs` — FILE NÀY CHỈ CÒN PHẦN RIÊNG (12/09, phát hiện C43)
//! =================================================================================================
//! Sổ tiến trình con, bia mộ §N6, vòng `curl --continue-at` ghi `.dangtai`, kiểm độ dài + SHA-256,
//! đổi tên nguyên tử, huỷ, dọn lúc thoát — tất cả sống MỘT LẦN ở `kho_model.rs`. Trước lượt gộp
//! chúng nằm ở BẢY file gần trùng byte (81–85 %), và cái hỏng là lượt sửa kế tiếp chỉ chạm sáu
//! trên bảy. Ở lại đây: bảng `TRONG_SO`, hằng riêng, `KhoGdino` mà UI đọc, và mọi phép thử về
//! giấy phép/xuất xứ.

use std::path::{Path, PathBuf};

use serde::Serialize;
use tauri::{AppHandle, State};

use crate::kho_model::{self, HoModel, KetQuaHuy, So, TrongSo};

/// Kho model dùng chung của cả máy — PHẢI trùng TỪNG KÝ TỰ với hằng cùng tên ở engine Python và ở
/// tầng TS. Lệch một ký tự thì màn hình báo «đã có model» còn engine đi tìm ở thư mục khác, và
/// triệu chứng duy nhất là một câu lỗi vô nghĩa sau cú bấm.
const KHO_CHUNG: &str = "/Users/Shared/AI_LIBRARY/SKY_Engine/GDINO";

/// **MỘT model, không có cỡ để chọn.** Bản int8 (204 MB) cùng repo đã đo: CHẬM HƠN fp32 trên ORT
/// arm64 (1,4 s so với 1,2 s) và điểm tụt — nhỏ hơn trên đĩa không đổi được gì. Xem
/// `engine/retouch/ground.py`.
static TRONG_SO: [TrongSo; 2] = [
    TrongSo {
        ten: "grounding_dino_tiny.onnx",
        byte: 718_761_381,
        sha256: "267c8b00d269dc2dda0d8592812d3027abd5fb59f1cabf8e3d56f8fdf07f68ec",
        url: "https://huggingface.co/onnx-community/grounding-dino-tiny-ONNX/resolve/ff690b0a8050566c290287545bd059350f3e9096/onnx/model.onnx",
    },
    TrongSo {
        ten: "vocab.txt",
        byte: 231_508,
        sha256: "07eced375cec144d27c900241f3e339478dec958f92fddbc551f295c992038a3",
        url: "https://huggingface.co/onnx-community/grounding-dino-tiny-ONNX/resolve/ff690b0a8050566c290287545bd059350f3e9096/vocab.txt",
    },
];

/// Sổ tay của họ — toàn bộ phần RIÊNG mà `kho_model` đọc. `static` chứ không `const`: bảng này
/// phải sống qua một `spawn_blocking`, và `&'static` là cách rẻ nhất để nói điều đó.
static HO: HoModel = HoModel {
    ten_ho: "gdino",
    kho_chung: KHO_CHUNG,
    // **Tên file này là hợp đồng với engine Python** — `retouch/ground.py` đọc đúng file này.
    ten_cai_dat: "gdino-settings.json",
    trong_so: &TRONG_SO,
    tong_byte: 718_992_889,
    // Biên an toàn dung lượng trống: 500 MB — bộ này 719 MB, cùng bậc với ESRGAN+SAM cộng lại;
    // biên 200 MB của chúng là quá chật cho một `.dangtai` 700 MB đang lớn dần.
    bien_an_toan: 500_000_000,
    kenh_tai: "gdino-tai",
    kenh_doi_kho: "gdino-doi-kho",
};


#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct KhoGdino {
    pub san_sang: bool,
    pub thieu: Vec<String>,
    pub kho: String,
    pub tong_byte: u64,
}

/// Bản THUẦN của phép xét — nhận «file nào có mặt» làm ĐỐI SỐ (§N-bis-1: trong một `#[test]`,
/// mọi câu hỏi về thế giới bên ngoài phải là đối số). Bản mỏng bên dưới đi hỏi đĩa rồi gọi nó.
fn xet_kho(kho: &Path, co_file: &[bool]) -> KhoGdino {
    let thieu = kho_model::thieu(&HO, co_file);
    KhoGdino {
        san_sang: thieu.is_empty(),
        thieu,
        kho: kho.to_string_lossy().into_owned(),
        tong_byte: HO.tong_byte,
    }
}

#[tauri::command]
pub fn gdino_kho_san_sang(app: AppHandle) -> KhoGdino {
    let kho = kho_model::kho_dang_dung(&app, &HO);
    let co = kho_model::co_tren_dia(&kho, &HO);
    xet_kho(&kho, &co)
}

/// Hộp thoại chọn thư mục kho. Trả path đã chọn (CHƯA persist — UI xác nhận bằng `gdino_dat_kho`),
/// `None` nếu Boss bấm Huỷ.
#[tauri::command]
pub async fn gdino_chon_kho(app: AppHandle) -> Result<Option<PathBuf>, String> {
    kho_model::chon_kho(app).await
}

/// Đặt kho mới + persist, trả LUÔN trạng thái mới. KHÔNG dời file hộ — đổi kho là TRỎ sang chỗ
/// khác; muốn mang file theo thì đó là `gdino_doi_kho(chuyen_file: true)`.
#[tauri::command]
pub fn gdino_dat_kho(app: AppHandle, kho: String) -> Result<KhoGdino, String> {
    kho_model::ghi_kho(&app, &HO, &kho)?;
    Ok(gdino_kho_san_sang(app))
}

/// Mở kho trong Finder — tạo trước nếu chưa có để Finder không kêu «không tồn tại».
#[tauri::command]
pub fn gdino_mo_kho(app: AppHandle) -> Result<(), String> {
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
pub async fn gdino_xoa_trong_so(app: AppHandle, ten: String) -> Result<KhoGdino, String> {
    tauri::async_runtime::spawn_blocking(move || {
        kho_model::xoa_trong_so(&app, &HO, &ten)?;
        Ok(gdino_kho_san_sang(app))
    })
    .await
    .map_err(|e| format!("khong-xoa-duoc: {e}"))?
}

/// ĐỔI kho, tuỳ chọn DỜI file sang kho mới (chép → so size + sha256 → xoá nguồn). Không dời ⇒ chỉ
/// trỏ lại như `gdino_dat_kho`. Từ chối khi kho cũ còn `.dangtai`.
#[tauri::command]
pub async fn gdino_doi_kho(app: AppHandle, kho: String, chuyen_file: bool) -> Result<KhoGdino, String> {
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
    gdino_dat_kho(app, kho)
}

/// Sổ tải của họ này. Newtype riêng để Tauri `State` phân biệt bảy sổ — dùng chung một `State` là
/// cú Huỷ của họ này giết lượt tải của họ kia.
#[derive(Default)]
pub struct SoTaiGdino(pub So);

/// Tải trọng số. File dở mang đuôi `.dangtai`; mạng đứt thì lần sau nối đúng byte. Chỉ sau khi
/// đúng CẢ kích thước LẪN SHA-256 mới đổi tên nguyên tử thành file engine nhìn thấy.
#[tauri::command]
pub async fn gdino_tai_trong_so(
    app: AppHandle,
    so: State<'_, SoTaiGdino>,
    id: String,
) -> Result<KhoGdino, String> {
    kho_model::tai(app.clone(), &so.0, &HO, id).await?;
    Ok(gdino_kho_san_sang(app))
}

/// Huỷ tải. File `.dangtai` được GIỮ để lần sau tiếp tục, không tải lại phần đã có.
/// Huỷ một id CHƯA có con thì cắm bia mộ — §N6, xem `kho_model.rs`.
#[tauri::command]
pub async fn gdino_huy(so: State<'_, SoTaiGdino>, id: String) -> Result<String, String> {
    // Hai chữ này là hợp đồng IPC của họ này, KHÔNG phải chữ chung — sdcpp trả bộ chữ khác.
    Ok(match kho_model::huy_roi_luong(&so.0, id).await? {
        KetQuaHuy::DaGiet => "da-giet".into(),
        KetQuaHuy::CamBiaMo => "da-cam-bia-mo".into(),
    })
}

/// App thoát: đóng sổ rồi giết mọi curl còn sống. Gọi từ `RunEvent::Exit`, cạnh `sam::dong_het`.
pub fn dong_het(app: &AppHandle) {
    use tauri::Manager;
    let Some(so) = app.try_state::<SoTaiGdino>() else { return };
    kho_model::dong_het(&so.0);
}

/// Chỉ phép thử `url_ghim_dung_nguon_va_dung_commit` đọc — bản lib không dùng, nên phải khai
/// `cfg(test)` để `clippy -D warnings` không đỏ vì một hằng chết.
#[cfg(test)]
const NGUON: &str =
    "https://huggingface.co/onnx-community/grounding-dino-tiny-ONNX/resolve/ff690b0a8050566c290287545bd059350f3e9096/";


#[cfg(test)]
mod tests {
    use super::*;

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

    /// XUẤT XỨ KIỂM ĐƯỢC BẰNG MÁY: đúng repo ONNX của Grounding DINO tiny (Apache-2.0), ghim SHA
    /// COMMIT chứ không phải nhánh `main`, và KHÔNG trỏ về Ultralytics/YOLO-World (AGPL/GPL).
    #[test]
    fn url_ghim_dung_nguon_va_dung_commit() {
        for t in &TRONG_SO {
            assert!(t.url.starts_with(NGUON), "{} phải tải từ {NGUON}, đang trỏ {}", t.ten, t.url);
            let sau = t.url
                .split("/resolve/")
                .nth(1)
                .and_then(|r| r.split('/').next())
                .unwrap_or("");
            assert_eq!(sau.len(), 40, "{} phải ghim SHA commit 40 hex, đang là «{sau}»", t.ten);
            assert!(sau.chars().all(|c| c.is_ascii_hexdigit()), "{} ghim «{sau}» không phải hex", t.ten);
            let thap = t.url.to_ascii_lowercase();
            assert!(
                !thap.contains("ultralytics") && !thap.contains("yolo"),
                "{} trỏ về một bản YOLO-World — AGPL/GPL, xem đầu file", t.ten
            );
        }
    }

    /// `vocab.txt` PHẢI đứng trong bảng — thiếu nó model 719 MB vô dụng, và tên phải đúng cái
    /// mà `retouch/ground.py::TEN_VOCAB` đọc.
    #[test]
    fn co_du_model_va_vocab() {
        assert!(TRONG_SO.iter().any(|t| t.ten == "grounding_dino_tiny.onnx"));
        assert!(TRONG_SO.iter().any(|t| t.ten == "vocab.txt"));
    }

    /// `thieu` phải phản ánh ĐÚNG file nào có — đây là thứ tab AI dựa vào để không vẽ nút giả.
    /// MỘT TRÊN HAI VẪN LÀ CHƯA DÙNG ĐƯỢC.
    #[test]
    fn xet_kho_bao_dung_trang_thai() {
        let k = Path::new("/tmp/kho");
        assert!(xet_kho(k, &[true; 2]).san_sang);
        assert!(xet_kho(k, &[true; 2]).thieu.is_empty());
        assert!(!xet_kho(k, &[false; 2]).san_sang);
        assert_eq!(xet_kho(k, &[false; 2]).thieu.len(), 2);
        assert_eq!(xet_kho(k, &[false; 2]).kho, "/tmp/kho");
        let mot_nua = xet_kho(k, &[true, false]);
        assert!(!mot_nua.san_sang);
        assert_eq!(mot_nua.thieu, vec!["vocab.txt"]);
    }

    /// Tên file cài đặt là HỢP ĐỒNG với engine Python. Đổi nó ở đây mà quên đổi bên Python là
    /// engine mất đường tới kho Boss vừa chọn — im lặng, không một câu lỗi nào. Phép thử này mới
    /// có từ lượt gộp 12/09: trước đó hằng ấy nằm trong một `fn` và không ai canh.
    #[test]
    fn ten_file_cai_dat_va_kho_chung_dung_hop_dong() {
        assert_eq!(HO.ten_cai_dat, "gdino-settings.json");
        assert_eq!(HO.kho_chung, "/Users/Shared/AI_LIBRARY/SKY_Engine/GDINO");
        assert_eq!(HO.bien_an_toan, 500_000_000);
    }
}
