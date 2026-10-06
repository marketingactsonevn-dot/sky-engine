//! AI-TAB RUST WIRING — connects `sd-cli` to the UI.
//!
//! =================================================================================================
//! VÌ SAO FILE NÀY TỒN TẠI
//! =================================================================================================
//! Nối `sd-cli` vào giao diện: bộ đọc tiến độ (`lib/sdcpp/tiendo.ts`), sổ chạy + bia mộ
//! (`lib/sdcpp/soChay.ts`) và danh sách trắng model (`lib/sdcpp/model.ts`) sống ở tầng JS; file
//! này là cái dây giữa chúng và tiến trình thật — spawn, huỷ, và tải trọng số qua máy tải chung
//! `kho_model::tai` theo bảng `TRONG_SO` dưới đây.
//!
//! =================================================================================================
//! BA QUYẾT ĐỊNH, MỖI CÁI CÓ MỘT LÝ DO ĐÃ TRẢ GIÁ
//! =================================================================================================
//!
//! **(1) Rust KHÔNG PHÂN TÍCH TIẾN ĐỘ — nó chở KHỐI BYTE THÔ về JS.**
//! `lib/sdcpp/tiendo.ts` đã là bộ đọc `\r` có 13 phép canh, gồm cả hai cái bẫy đắt nhất (engine
//! kết dòng bằng `\r` nên readline ngồi chờ tới hết lượt; và bước 0 câm trong lúc nạp ~7 GB nên
//! «đang nạp» phải là TRẠNG THÁI RIÊNG chứ không phải 0 %). Viết lại mẫu dò ấy bằng Rust là đẻ
//! **bản sao thứ hai của một hợp đồng** — hai chỗ để sửa, và cái sai sẽ chỉ hiện ra dưới dạng
//! «thanh chạy sai», thứ không bộ kiểm nào bắt. Nên ở đây `emit` nguyên khối byte; JS nuôi thẳng
//! khối ấy vào `BoDocTienDo.nap()`. Một hợp đồng, một chỗ sửa.
//!
//! **(2) Đọc stdout theo KHỐI, không theo dòng.** `BufRead::read_line` dừng ở `\n`, mà engine chỉ
//! in `\n` ở bước CUỐI (`src/core/util.cpp:526-533`). Đọc theo dòng ở tầng Rust là vô hiệu hoá
//! trọn bộ đọc `\r` ở tầng JS — thanh sẽ đứng im rồi nhảy phắt lên 100 %. Nên: `read(&mut buf)`.
//!
//! **(3) §N6 — SỔ GHI TRƯỚC KHI SPAWN, KHÔNG PHẢI SAU.** Repo đã vá **BẢY** bản sao của cùng một
//! lỗi (`docs/BAY-NATIVE.md` §N6). Hình dạng: sổ được ghi SAU việc chậm, nên cú huỷ về sớm
//! không có chỗ cắm bia mộ, và «Đại ca bấm Cancel, GPU vẫn đốt pin trọn 15 phút».
//!
//! Đường sinh ảnh có một khoảng lặng **dài bất thường** giữa lúc bấm và lúc có gì để giết:
//!
//! ```text
//! [A] xét model + dựng sân tạm      ← sờ đĩa
//! [B] spawn sd-cli                  ← mới có pid
//! [C] sd-cli NẠP ~7 GB TRỌNG SỐ     ← hàng chục giây, engine CÂM
//! [D] bước 1 in dòng tiến độ đầu
//! ```
//!
//! (Rào ```text` chứ không thụt bốn dấu cách: khối thụt trong tài liệu Rust mặc định là **mã
//! Rust**, nên rustdoc đem bảng vẽ này đi biên dịch và `cargo test --doc` đỏ từ 31/08 tới nay —
//! đỏ suốt bảy bản cài mà không ai đọc tới, vì dòng tổng của doctest nằm tách hẳn dưới dòng tổng
//! của test thường.)
//!
//! Nên cú huỷ rơi vào [A] (sổ chưa có con) để lại một **bia mộ** (`kho_model::huy` → `CamBiaMo`)
//! mà cửa chốt ngay trước [B] đọc được. Không có bia mộ thì cú huỷ ấy biến mất không dấu vết và
//! `sd-cli` chạy tiếp tới hết — đúng bản sao thứ tám mà mọi thứ ở đây tồn tại để chặn.
//!
//! Khe µs «bấm Huỷ đúng lúc spawn đang bay» đóng bằng cách y hệt `cut::run_cut`: việc tra mộ và
//! việc đăng ký con nằm trong **MỘT** critical section; nếu mộ đã cắm trong khe ấy thì con vừa
//! đẻ bị giết ngay, ngoài khoá (kill+wait có thể lâu, giữ khoá là chặn cả cú huỷ kế tiếp). Việc
//! ấy làm ở ĐÚNG MỘT chỗ — `kho_model::dang_ky_con`, gọi qua `nhan_con` (HM-AI-23: bản chép
//! tay trước đó quên mất lệnh giết).

use std::io::Read;
use std::path::{Path, PathBuf};
use std::process::{Child, ChildStdout, Command, Stdio};
use std::sync::{Arc, Mutex};

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_dialog::DialogExt;

use crate::kho_model::{self, HoModel, KetQuaHuy, So, SoRust, TrongSo};
use crate::lenh::lenh;

/// Kho model dùng chung của cả máy — PHẢI trùng `KHO_CHUNG` ở `src/lib/sdcpp/model.ts`.
/// Gate `check:sdcpp:day` so hai chuỗi này từng chữ: lệch một ký tự thì UI báo «đã có model» còn
/// Rust đi tìm ở thư mục khác, và triệu chứng duy nhất là một câu lỗi vô nghĩa sau 30 giây chờ.
const KHO_CHUNG: &str = "/Users/Shared/AI_LIBRARY/SKY_Engine/SDCPP";

/// SỔ TAY CỦA HỌ SDCPP — phần RIÊNG mà `kho_model` đọc (12/09, gộp C43).
///
/// VÌ SAO CÓ FILE CÀI ĐẶT RIÊNG, KHÔNG DÙNG CHUNG `minimax-settings.json`: hai kho là hai thứ
/// (MiniMax giữ 268 GB gói video, SDCPP giữ 7 GB trọng số ảnh) và Boss có thể muốn để chúng trên
/// hai ổ. Dùng chung một trường là đổi một chỗ thì chỗ kia lặng lẽ đi theo.
///
/// **Tên file cài đặt là hợp đồng** — nằm cạnh cài đặt MiniMax, KHÔNG trong kho: Boss dời kho
/// sang ổ ngoài thì đường tới kho ấy vẫn phải còn ở máy để lần mở sau tìm được.
static HO: HoModel = HoModel {
    ten_ho: "sdcpp",
    kho_chung: KHO_CHUNG,
    ten_cai_dat: "sdcpp-settings.json",
    trong_so: &TRONG_SO,
    tong_byte: 6_966_031_438,
    bien_an_toan: 5_000_000_000,
    kenh_tai: "sdcpp-tai",
    kenh_doi_kho: "sdcpp-doi-kho",
};

const BA_FILE: [&str; 3] = [
    "flux-2-klein-4b-Q8_0.gguf",
    "Qwen3-4B-Instruct-2507-Q4_K_M.gguf",
    "flux2_ae.safetensors",
];

/// Danh sách trắng được ghim lại ở tầng Rust vì đây là tầng trực tiếp chạm mạng và đĩa.
/// Không nhận URL/tên/hash từ webview: như vậy giao diện không thể biến bộ tải model thành một
/// lệnh tải file tuỳ ý với quyền của app. Kiểu `TrongSo` nay dùng chung với sáu họ kia
/// (`kho_model.rs`); `static` chứ không `const` vì bảng phải sống qua một `spawn_blocking`.
static TRONG_SO: [TrongSo; 3] = [
    TrongSo {
        ten: "flux-2-klein-4b-Q8_0.gguf",
        byte: 4_300_629_440,
        sha256: "0bba6951258ec8f92d51114a8fa13e66828297bfff58a738f52729b3ef66fa28",
        url: "https://huggingface.co/leejet/FLUX.2-klein-4B-GGUF/resolve/main/flux-2-klein-4b-Q8_0.gguf",
    },
    TrongSo {
        ten: "Qwen3-4B-Instruct-2507-Q4_K_M.gguf",
        byte: 2_497_281_120,
        sha256: "3605803b982cb64aead44f6c1b2ae36e3acdb41d8e46c8a94c6533bc4c67e597",
        url: "https://huggingface.co/unsloth/Qwen3-4B-Instruct-2507-GGUF/resolve/main/Qwen3-4B-Instruct-2507-Q4_K_M.gguf",
    },
    TrongSo {
        ten: "flux2_ae.safetensors",
        byte: 168_120_878,
        sha256: "ca70d2202afe6415bdbcb8793ba8cd99fd159cfe6192381504d6c4d3036e0f04",
        url: "https://huggingface.co/black-forest-labs/FLUX.2-klein-4B/resolve/main/vae/diffusion_pytorch_model.safetensors",
    },
];

/// HM-AI-20 · MODEL CHỮ DÙNG CHUNG: file Qwen3-4B ở trên cũng là mô hình chữ của `chu_llm.rs`.
/// Một file, một kho, một dòng danh sách trắng — `chu_llm` hỏi qua hai hàm này, không chép
/// tên/byte/kho sang bảng thứ hai (phép thử `model_chu_la_dong_qwen` bên `chu_llm` canh chỉ số).
pub(crate) fn trong_so_chu() -> &'static TrongSo {
    &TRONG_SO[1]
}

pub(crate) fn kho_chu(app: &AppHandle) -> PathBuf {
    kho_model::kho_dang_dung(app, &HO)
}


/// Khổ ảnh mặc định. **Đại ca đã chốt 1024 trước, đo ngưỡng RAM rồi mới nâng** — nên đây là trần
/// chứ không phải gợi ý: SeedVR2 đã dạy một lần rằng vượt ngưỡng RAM là **sập cả app**, không
/// phải một câu lỗi đỏ. Ai nâng số này phải đo lại trước, không đoán.
const KHO_TOI_DA: u32 = 1024;
const KHO_TOI_THIEU: u32 = 256;

/// Trần số bước. `sd-cli` nhận số lớn tuỳ ý; trần ở đây để một cú gõ nhầm («40» thành «400»)
/// không thành một lượt chạy nửa tiếng mà Đại ca tưởng là treo máy.
const BUOC_TOI_DA: u32 = 50;

/// Khoảng «độ bám câu lệnh» (`--cfg-scale`). `sd-cli` mặc định 7.0 cho họ SD cũ, nhưng FLUX.2
/// chưng cất chỉ cần quanh 1; trần 20 là chỗ ảnh đã cháy hẳn — để rộng hơn chỉ là mời gõ nhầm.
const CFG_TOI_THIEU: f32 = 1.0;
const CFG_TOI_DA: f32 = 20.0;

/// Tên file DEV mà Tauri yêu cầu trong `src-tauri/binaries/`. Khi đóng gói, Tauri v2
/// bỏ target triple và đặt nó cạnh app executable với tên trơn `sd-cli`.
fn ten_sidecar() -> String {
    format!("sd-cli-{}{}", env!("SKY_TARGET"), std::env::consts::EXE_SUFFIX)
}

/// Tìm `sd-cli`: dùng cùng phép tìm sidecar đã được Fast Cut/MiniMax chứng minh,
/// sau đó mới rơi về tên có target triple của bản dev.
///
/// Bản 5.8 đã đóng đúng `Contents/MacOS/sd-cli`, nhưng hàm cũ lại tìm
/// `Contents/MacOS/sd-cli-aarch64-apple-darwin`, nên Config Hub báo thiếu engine giả.
fn tim_sd_cli() -> Option<PathBuf> {
    if let Some(packaged) = crate::cut::find_binary("sd-cli") {
        return Some(packaged);
    }
    let ten = ten_sidecar();
    let dev = Path::new(env!("CARGO_MANIFEST_DIR")).join("binaries").join(&ten);
    dev.is_file().then_some(dev)
}

/// ⛔ LUẬT APP: KHÔNG NÚT GIẢ. Nút bấm được phải làm việc thật; **chưa có trọng số thì nói thẳng
/// «chưa có model»** chứ đừng để nút im lặng. Kiểu này là câu trả lời cho đúng luật ấy — UI hỏi
/// trước khi vẽ nút, và khi thiếu thì nó có **tên file còn thiếu** để nói cho ra chuyện, không
/// phải một chữ `false` trần.
#[derive(Serialize, Clone)]
pub struct KhoSanSang {
    /// Đủ cả ba file **và** có sidecar ⇒ nút được phép bấm.
    pub san_sang: bool,
    /// Có `sd-cli` trong bản dựng này không. Tách khỏi `thieu` vì hai thứ này hỏng theo hai cách
    /// khác nhau: thiếu model thì Đại ca tải được, thiếu sidecar thì phải dựng lại bản cài.
    pub co_engine: bool,
    /// Đường engine THỰC mà lệnh sinh ảnh sẽ chạy. Config Hub hiện nó để phân
    /// biệt «đã đóng kèm» với một binary trùng tên từ PATH.
    pub engine_path: String,
    /// Revision sd.cpp đã ghim lúc build; không gọi mạng, không đoán từ tên file.
    pub engine_build: String,
    /// Tên những file còn thiếu — để câu lỗi nói được «thiếu cái nào», không chỉ «thiếu».
    pub thieu: Vec<String>,
    /// Kho đang tra, trả về để màn hình chỉ đúng chỗ cho Đại ca bỏ file vào.
    pub kho: String,
}

/// Bản THUẦN của phép xét — nhận «file nào có mặt» làm ĐỐI SỐ (§N-bis-1: trong một `#[test]`,
/// mọi câu hỏi về thế giới bên ngoài phải là đối số). Bản mỏng bên dưới đi hỏi đĩa rồi gọi nó.
fn xet_kho(kho: &Path, co_engine: bool, co_file: [bool; 3]) -> KhoSanSang {
    let thieu: Vec<String> = BA_FILE
        .iter()
        .zip(co_file)
        .filter(|(_, co)| !co)
        .map(|(ten, _)| (*ten).to_string())
        .collect();
    KhoSanSang {
        san_sang: co_engine && thieu.is_empty(),
        co_engine,
        engine_path: String::new(),
        engine_build: if co_engine {
            include_str!("../../vendor/sdcpp/PINNED_COMMIT.txt").trim().to_string()
        } else {
            String::new()
        },
        thieu,
        kho: kho.to_string_lossy().into_owned(),
    }
}

#[tauri::command]
pub fn sdcpp_kho_san_sang(app: AppHandle) -> KhoSanSang {
    let kho = kho_model::kho_dang_dung(&app, &HO);
    let engine = tim_sd_cli();
    // Có đúng tên nhưng sai độ dài vẫn là thiếu. Nếu chỉ hỏi `is_file`, một file tải cụt sẽ làm
    // nút Sinh sáng lên rồi engine chết sau quãng nạp dài bằng một câu lỗi khó hiểu.
    let co = std::array::from_fn(|i| {
        std::fs::metadata(kho.join(TRONG_SO[i].ten))
            .map(|m| m.is_file() && m.len() == TRONG_SO[i].byte)
            .unwrap_or(false)
    });
    let mut trang_thai = xet_kho(&kho, engine.is_some(), co);
    trang_thai.engine_path = engine
        .map(|p| p.to_string_lossy().into_owned())
        .unwrap_or_default();
    trang_thai
}

/// Hộp thoại chọn thư mục kho. Trả path đã chọn (CHƯA persist — UI xác nhận bằng `sdcpp_dat_kho`),
/// `None` nếu Đại ca bấm Huỷ. Cùng khuôn `minimax_choose_model_root`.
#[tauri::command]
pub async fn sdcpp_chon_kho(app: AppHandle) -> Result<Option<PathBuf>, String> {
    kho_model::chon_kho(app).await
}

/// Đặt kho mới + persist, trả LUÔN trạng thái mới (khỏi một roundtrip). KHÔNG dời file hộ:
/// đổi kho là TRỎ sang chỗ khác, không phải một cuộc di cư 7 GB.
#[tauri::command]
pub fn sdcpp_dat_kho(app: AppHandle, kho: String) -> Result<KhoSanSang, String> {
    kho_model::ghi_kho(&app, &HO, &kho)?;
    Ok(sdcpp_kho_san_sang(app))
}

/// XOÁ một file trọng số đã cài (04/09, §5.4 «Xoá…» trong ModelCard). Chỉ nhận đúng ba tên trong
/// danh sách trắng — không bao giờ xoá file lạ trong kho — và xoá cả bản `.dangtai` cùng tên.
/// ASYNC + `spawn_blocking` (12/09): một `#[tauri::command]` khai `fn` chạy TRÊN LUỒNG CHÍNH, và
/// `remove_file` trên một file 4,3 GB (ổ ngoài, ổ mạng, kho đang bị Spotlight soi) là một cú chặn
/// dài — cửa sổ đứng hình, không vẽ, không nhận chuột. Cổng `check:rust:khuon` RK-01 đếm đúng lớp
/// này và giữ một cái TRẦN chỉ được hạ.
///
/// ⚠️ CỬA «ĐANG TẢI DỞ» SIẾT LẠI KHI GỘP: bản cũ của file này chỉ từ chối khi CHÍNH file ấy có
/// `.dangtai`, tức xoá được VAE giữa lúc bản diffusion 4,3 GB đang tải. `kho_model::xoa_trong_so`
/// lấy bản chặt của sáu họ kia — còn bất cứ `.dangtai` nào trong kho là từ chối.
#[tauri::command]
pub async fn sdcpp_xoa_trong_so(app: AppHandle, ten: String) -> Result<KhoSanSang, String> {
    tauri::async_runtime::spawn_blocking(move || {
        kho_model::xoa_trong_so(&app, &HO, &ten)?;
        Ok(sdcpp_kho_san_sang(app))
    })
    .await
    .map_err(|e| format!("khong-xoa-duoc: {e}"))?
}

/// ĐỔI kho, tuỳ chọn DỜI ba file sang kho mới (chép → so size + sha256 → xoá nguồn, tiến độ qua
/// `sdcpp-doi-kho`). Không dời ⇒ chỉ trỏ lại như `sdcpp_dat_kho`. Từ chối khi kho cũ còn `.dangtai`.
#[tauri::command]
pub async fn sdcpp_doi_kho(app: AppHandle, kho: String, chuyen_file: bool) -> Result<KhoSanSang, String> {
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
    sdcpp_dat_kho(app, kho)
}

/// Mở kho trong Finder — tạo trước nếu chưa có để Finder không kêu «không tồn tại».
#[tauri::command]
pub fn sdcpp_mo_kho(app: AppHandle) -> Result<(), String> {
    let kho = kho_model::kho_dang_dung(&app, &HO);
    std::fs::create_dir_all(&kho).map_err(|e| format!("khong-tao-duoc-kho: {e}"))?;
    #[cfg(target_os = "macos")]
    {
        crate::lenh::lenh("/usr/bin/open")
            .arg(&kho)
            .spawn()
            .map_err(|e| format!("khong-mo-duoc-finder: {e}"))?;
    }
    Ok(())
}

/// Đơn đặt hàng một tấm ảnh, sau khi đã kẹp về khoảng hợp lệ.
struct DonHang {
    prompt: String,
    rong: u32,
    cao: u32,
    buoc: u32,
    seed: i64,
    cfg: f32,
    ra: PathBuf,
    anh_vao: Option<PathBuf>,
    mat_na: Option<PathBuf>,
    suc_doi: f32,
}

/// Kẹp một khổ về `[256, 1024]` **và bội số 64**. Bội số 64 không phải làm đẹp: kiến trúc
/// latent chia không gian cho 8 rồi patch 2×2, nên một khổ lẻ hoặc bị engine tự làm tròn (ảnh
/// ra khác khổ đã hứa trên màn hình) hoặc làm nó chết giữa chừng bằng một câu lỗi hình học mà
/// không ai đọc ra là do khổ.
fn kep_kho(x: u32) -> u32 {
    let x = x.clamp(KHO_TOI_THIEU, KHO_TOI_DA);
    (x / 64).max(4) * 64
}

/// Dựng vector tham số cho `sd-cli`. THUẦN, tách khỏi việc spawn để gate soi được từng chữ.
///
/// Ba cờ dưới đây là **hợp đồng thật của `sd-cli` cho họ FLUX.2**, đã chạy ra ảnh thật lúc 06:22
/// ngày 31/08 (256×256, 4 bước, 5,86 s): text encoder đi qua `--llm` chứ **không** phải `--t5xxl`
/// như mọi ví dụ FLUX.1 trên mạng, và `--vae` nhận file đã đổi tên `flux2_ae.safetensors`.
/// Chép mẫu FLUX.1 vào đây là một câu lỗi «không nạp được text encoder» sau 30 giây chờ.
///
/// `--batch-count 1` là **MỘT CHỐT, không phải mặc định tiện tay**: `main.cpp:491` ghi ảnh
/// theo từng `idx`, nên với `--batch-count N` huỷ ở tấm 3 của lô 4 để lại hai tấm dở trên đĩa.
/// Lô N bản = chạy N lượt, mỗi lượt một tiến trình — cú huỷ khi ấy giết đúng một tấm, và những
/// tấm đã xong là **tài sản thật** của Đại ca chứ không phải rác phải dọn.
fn dung_args(kho: &Path, don: &DonHang) -> Vec<String> {
    let mut args = vec![
        "-M".into(),
        "img_gen".into(),
        "--diffusion-model".into(),
        kho.join(BA_FILE[0]).to_string_lossy().into_owned(),
        "--llm".into(),
        kho.join(BA_FILE[1]).to_string_lossy().into_owned(),
        "--vae".into(),
        kho.join(BA_FILE[2]).to_string_lossy().into_owned(),
        "-p".into(),
        don.prompt.clone(),
        "-W".into(),
        don.rong.to_string(),
        "-H".into(),
        don.cao.to_string(),
        "--steps".into(),
        don.buoc.to_string(),
        "--seed".into(),
        don.seed.to_string(),
        // «Độ bám câu lệnh». Cờ THẬT của `sd-cli` (`--cfg-scale <float>`, mặc định 7.0) — bày ra
        // vì luật «không nút giả» cấm cả chiều ngược lại: một núm engine hiểu mà UI giấu đi là
        // Đại ca phải mở dòng lệnh mới chỉnh được thứ app đã có sẵn đường chỉnh.
        "--cfg-scale".into(),
        format!("{:.2}", don.cfg),
        "--batch-count".into(),
        "1".into(),
        "-o".into(),
        don.ra.to_string_lossy().into_owned(),
    ];
    if let Some(ref input) = don.anh_vao {
        args.extend(["-i".into(), input.to_string_lossy().into_owned(),
            "--strength".into(), format!("{:.2}", don.suc_doi)]);
        if let Some(ref mask) = don.mat_na { args.extend(["--mask".into(), mask.to_string_lossy().into_owned()]); }
    }
    args
}

/// SỔ CHẠY của tầng Rust — bản song sinh của `SoChayAi` bên JS, và nó phải ở CẢ HAI TẦNG.
///
/// VÌ SAO KHÔNG CHỈ GIỮ SỔ Ở JS: bia mộ bên JS chặn được cú bấm thứ hai, nhưng **không giết được
/// một tiến trình con** — chỉ tầng Rust cầm `Child`. Và ngược lại, sổ chỉ ở Rust thì UI không
/// khoá được nút lúc chưa có id. Hai tầng, hai việc khác nhau, không phải bản sao của nhau.
#[derive(Default)]
pub struct SoChay(pub So);


/// Khối byte thô từ stdout, chở về cho `BoDocTienDo.nap()` bên JS — xem quyết định (1) đầu file.
#[derive(Serialize, Clone)]
struct KhoiTienDo {
    id: String,
    khoi: String,
}

/// Sân tạm của tiến trình này. Dùng lại sân của `aive` để tấm ảnh vừa sinh đi thẳng vào đường
/// «Giữ / Bỏ» đã có sẵn, thay vì đẻ một đường kết quả thứ hai phải tự dọn.
fn san_tam() -> PathBuf {
    crate::aive::san_tam()
}

/// Tải bộ trọng số 6,97 GB. File dở mang đuôi `.dangtai`; mạng đứt thì lần sau nối đúng byte.
/// Chỉ sau khi đúng cả kích thước lẫn SHA-256 mới đổi tên nguyên tử thành file engine nhìn thấy.
#[tauri::command]
pub async fn sdcpp_tai_trong_so(
    app: AppHandle,
    so: State<'_, SoChay>,
    id: String,
) -> Result<KhoSanSang, String> {
    // MỘT SỔ CHO CẢ HAI VIỆC: `curl` tải model và `sd-cli` sinh ảnh dùng chung `SoChay`, nên một
    // cú Huỷ đóng được cả hai mà không cần hai bia mộ. Đó là lý do `kho_model::tai` nhận `&So`
    // chứ không tự giữ sổ riêng.
    kho_model::tai(app.clone(), &so.0, &HO, id).await?;
    Ok(sdcpp_kho_san_sang(app))
}

const PNG_MAGIC: &[u8] = b"\x89PNG\r\n\x1a\n";

fn png_size(bytes: &[u8]) -> Result<(u32, u32), String> {
    if bytes.len() < 33 || bytes.len() > 8 * 1024 * 1024 || !bytes.starts_with(PNG_MAGIC)
        || &bytes[12..16] != b"IHDR" { return Err("invalid-bounded-png".into()); }
    let w = u32::from_be_bytes(bytes[16..20].try_into().unwrap());
    let h = u32::from_be_bytes(bytes[20..24].try_into().unwrap());
    if !(256..=1024).contains(&w) || !(256..=1024).contains(&h) || w % 64 != 0 || h % 64 != 0 {
        return Err("invalid-png-dimensions".into());
    }
    Ok((w, h))
}

/// Stage only bounded PNG pixels in our owned directory; no arbitrary destination path.
#[tauri::command]
pub async fn sdcpp_stage_png(bytes: Vec<u8>) -> Result<String, String> {
    png_size(&bytes)?;
    tauri::async_runtime::spawn_blocking(move || {
        use std::sync::atomic::{AtomicU64, Ordering};
        static SEQ: AtomicU64 = AtomicU64::new(0);
        let dir = san_tam(); std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
        let p = dir.join(format!("sky-ai-input-{}-{}.png", std::process::id(), SEQ.fetch_add(1, Ordering::Relaxed)));
        use std::io::Write;
        let mut file = std::fs::OpenOptions::new().write(true).create_new(true).open(&p).map_err(|e| e.to_string())?;
        if let Err(e) = file.write_all(&bytes) { let _ = std::fs::remove_file(&p); return Err(e.to_string()); }
        Ok(p.to_string_lossy().into_owned())
    }).await.map_err(|e| e.to_string())?
}

fn doc_png_tu_san(staged: &str) -> Result<PathBuf, String> {
    let san = san_tam();
    let san_that = san.canonicalize().unwrap_or(san);
    let p = PathBuf::from(staged)
        .canonicalize()
        .map_err(|_| "anh-tam-khong-con".to_string())?;
    let ten_hop_le = p
        .file_name()
        .and_then(|x| x.to_str())
        .is_some_and(|x| x.starts_with("sky-ai-"));
    let la_png = p
        .extension()
        .and_then(|x| x.to_str())
        .is_some_and(|x| x.eq_ignore_ascii_case("png"));
    if !p.starts_with(&san_that) || !ten_hop_le || !la_png {
        return Err("anh-tam-khong-hop-le".into());
    }
    let bytes = std::fs::read(&p).map_err(|e| format!("khong-doc-duoc-anh-tam: {e}"))?;
    if !bytes.starts_with(PNG_MAGIC) {
        return Err("anh-tam-khong-phai-png".into());
    }
    Ok(p)
}

/// «Giữ bản này» cho ảnh sinh: người dùng tự chọn nơi lưu; bản tạm chỉ bị xoá sau khi bản thật
/// đã ghi xong. Bấm Huỷ hộp thoại trả `None` và giữ nguyên tấm đang xem.
#[tauri::command]
pub async fn sdcpp_luu_anh(app: AppHandle, staged: String) -> Result<Option<String>, String> {
    let p = doc_png_tu_san(&staged)?;
    let chon = tauri::async_runtime::spawn_blocking(move || {
        app.dialog()
            .file()
            .set_file_name("SKY-AI.png")
            .add_filter("PNG", &["png"])
            .blocking_save_file()
    })
    .await
    .map_err(|e| format!("dialog: {e}"))?;
    let Some(chon) = chon else { return Ok(None) };
    let dich = chon
        .into_path()
        .map_err(|e| format!("duong-luu-khong-hop-le: {e}"))?;
    if dich == p {
        return Err("khong-duoc-luu-de-len-ban-tam".into());
    }
    tauri::async_runtime::spawn_blocking(move || {
        let tmp = dich.with_extension("png.sky-saving");
        let kq = (|| -> Result<(), String> {
            std::fs::copy(&p, &tmp).map_err(|e| format!("khong-ghi-duoc-anh: {e}"))?;
            std::fs::rename(&tmp, &dich).map_err(|e| format!("khong-chot-duoc-anh: {e}"))?;
            let _ = std::fs::remove_file(&p);
            Ok(())
        })();
        if kq.is_err() {
            let _ = std::fs::remove_file(&tmp);
        }
        kq.map(|_| Some(dich.to_string_lossy().into_owned()))
    })
    .await
    .map_err(|e| format!("join: {e}"))?
}

/// Lệnh chạy `sd-cli`, CHƯA spawn — tách ra để phép thử đẻ một tiến trình giả qua ĐÚNG cấu hình
/// này (cùng ống, cùng nhóm) thay vì một bản chép cho tiện.
///
/// **NHÓM RIÊNG (HM-AI-23).** Con trong sổ dừng qua `lenh::ConNhom::dung` / `kho_model::giet`
/// (HM-KT-01: `killpg` TERM → hỏi 5 ms → KILL nhóm → kiểm) — chỉ với tới cháu khi `pid` cũng là
/// một pgid. Thiếu `process_group(0)` thì tín hiệu nhóm trả ESRCH và một đứa cháu (nếu sd-cli đời
/// sau có đẻ) sống tiếp (N-sexies-6: thêm nhóm CÙNG LƯỢT với chỗ dừng theo nhóm).
/// Giá phải trả: Ctrl-C ở terminal dev không còn tới sd-cli — việc dọn lúc thoát vẫn là
/// `dong_het` ở `RunEvent::Exit`.
///
/// **stderr ĐỂ ỐNG, KHÔNG ĐỌC — đã đo, 24/09.** Một ống không ai đọc là cái bẫy «đầy thì tắc
/// ghi, trông y như treo», nên phải có số: ống trên macOS chứa 65 536 byte (đo bằng ghi không
/// chặn tới khi đầy); sd-cli ghi vào stderr đúng khối `ggml_metal_*` lúc khởi tạo GPU + dòng
/// `[ERROR]` — 1 462 byte một lượt 1024×1024 · 8 bước, 1 534 byte một lượt lỗi (thiếu model).
/// Mọi dòng `[INFO]`/tiến độ đi stdout. Cách trần 43 lần ⇒ để nguyên; đổi bản sd-cli thì đo lại.
fn lenh_sd_cli(sd: &Path, args: &[String]) -> Command {
    let mut cmd = lenh(sd);
    cmd.args(args)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    #[cfg(unix)]
    {
        use std::os::unix::process::CommandExt;
        cmd.process_group(0);
    }
    cmd
}

/// Nhận đứa con vừa đẻ: rút ống stdout rồi vào sổ QUA `kho_model::dang_ky_con` — tra mộ + ghi con
/// trong MỘT critical section, và nếu cú Huỷ (hoặc app đang thoát) đã tới trong khe µs sau spawn
/// thì GIẾT con ngay (ngoài khoá) rồi mới trả `da-huy`.
///
/// ⚠️ ĐỪNG CHÉP TAY LẠI KHỐI NÀY (HM-AI-23). Trước HM-AI-23 ở đây là một bản chép tay của
/// `dang_ky_con` thiếu đúng một dòng — nhánh `da-huy` trả lỗi mà không giết ai, vì
/// `std::process::Child` rơi khỏi phạm vi thì tiến trình vẫn sống. Đo trên sd-cli thật (20 lượt,
/// `do_huy_sd_cli_that`): con mồ côi sống thêm trung vị 45,3 ms (lớn nhất 56,3 ms) rồi chết vì
/// SIGPIPE ở lần ghi đầu vào ống đã đóng — may, không phải thiết kế — và không ai `wait` nên nó
/// nằm lại thành zombie tới khi app thoát. Hai bản của một sự thật ⇒ bản thứ hai quên một dòng;
/// `check:sdcpp:day` nay đỏ nếu `sdcpp.rs` tự `con.insert` lần nữa.
fn nhan_con(led: &Arc<Mutex<SoRust>>, id: &str, mut child: Child) -> Result<ChildStdout, String> {
    let Some(ra_stdout) = child.stdout.take() else {
        kho_model::giet(&mut child);
        return Err("khong-doc-duoc-stdout".to_string());
    };
    kho_model::dang_ky_con(led, id, child, "sinh-anh", "")?;
    Ok(ra_stdout)
}

/// Sinh MỘT tấm ảnh. Trả về đường dẫn file ảnh trên đĩa.
///
/// `id` do JS cấp (nó đã mở sổ `SoChayAi` trước khi gọi), nên cú huỷ có thể về **trước cả khi
/// lệnh này chạy dòng đầu tiên** — và về đúng chỗ, vì hai tầng dùng chung một id.
// 9 tham số vì mỗi tham số là một ô Đại ca chỉnh được trong tab AI (prompt, khổ, steps, cfg, seed…);
// gom thành struct là thêm một lớp serde không mua được gì ở đây.
#[allow(clippy::too_many_arguments)]
#[tauri::command]
pub async fn sdcpp_sinh_anh(
    app: AppHandle,
    so: State<'_, SoChay>,
    id: String,
    prompt: String,
    rong: u32,
    cao: u32,
    buoc: u32,
    seed: i64,
    cfg: f32,
    anh_vao: Option<String>,
    mat_na: Option<String>,
    suc_doi: Option<f32>,
) -> Result<String, String> {
    let prompt = prompt.trim().to_string();
    if prompt.is_empty() {
        return Err("prompt-trong".into());
    }
    let kho = kho_model::kho_dang_dung(&app, &HO);
    let kho_tt = sdcpp_kho_san_sang(app.clone());
    if !kho_tt.san_sang {
        // KHÔNG NÚT GIẢ: mã lỗi có chữ, JS dịch sang EN+VI. Im lặng ở đây là nút chết.
        return Err(if kho_tt.co_engine { "thieu-model".into() } else { "thieu-engine".to_string() });
    }
    let Some(sd) = tim_sd_cli() else { return Err("thieu-engine".into()) };

    let san = san_tam();
    std::fs::create_dir_all(&san).map_err(|e| format!("san-tam: {e}"))?;
    let ra = san.join(format!("sky-ai-{}.png", id.replace(['/', '.'], "_")));

    let input = anh_vao.as_deref().map(doc_png_tu_san).transpose()?;
    let mask = mat_na.as_deref().map(doc_png_tu_san).transpose()?;
    if mask.is_some() && input.is_none() { return Err("mask-without-input".into()); }
    for path in input.iter().chain(mask.iter()) {
        let bytes = std::fs::read(path).map_err(|e| e.to_string())?;
        if png_size(&bytes)? != (kep_kho(rong), kep_kho(cao)) { return Err("input-size-mismatch".into()); }
    }
    let strength = suc_doi.unwrap_or(0.75);
    if input.is_some() && (![0.25_f32, 0.5, 0.75, 1.0].contains(&strength) || buoc != 4) {
        return Err("image-input-requires-four-strength-levels-and-four-steps".into());
    }
    let don = DonHang {
        anh_vao: input, mat_na: mask, suc_doi: strength,
        prompt,
        rong: kep_kho(rong),
        cao: kep_kho(cao),
        buoc: buoc.clamp(1, BUOC_TOI_DA),
        seed,
        // `f32::clamp` PANIC nếu giá trị là NaN — và JS gửi được NaN qua JSON dưới dạng `null`
        // rồi serde dựng thành 0.0, nhưng một ô nhập trống hoặc một phép chia lỗi bên UI thì
        // không. Chốt NaN về sàn trước khi kẹp, đừng để một ô nhập làm sập lệnh.
        cfg: if cfg.is_nan() { CFG_TOI_THIEU } else { cfg.clamp(CFG_TOI_THIEU, CFG_TOI_DA) },
        ra: ra.clone(),
    };
    let args = dung_args(&kho, &don);

    let led = so.0.arc();
    let id_spawn = id.clone();
    let id_tiendo = id.clone();
    let ra_xong = ra.clone();

    // §N6, CỬA CHỐT SỐ MỘT — trước cả khi spawn. Cú huỷ rơi vào [A] đã cắm mộ ở đây rồi.
    {
        let mut l = led.lock().map_err(|_| "so-hong".to_string())?;
        if l.dong {
            return Err("dang-thoat".into());
        }
        if l.mo.remove(&id) {
            return Err("da-huy".into());
        }
    }

    tauri::async_runtime::spawn_blocking(move || {
        let child = lenh_sd_cli(&sd, &args)
            .spawn()
            .map_err(|e| format!("spawn: {e}"))?;
        let mut ra_stdout = nhan_con(&led, &id_spawn, child)?;
        // CANH TREO (HM-AI-10): mỗi khối stdout là một tiếng «còn sống». Rust không đọc
        // tiến độ sd-cli (quyết định (1) đầu file) nên cả lượt là MỘT pha — ngưỡng ở
        // `giamsat::nguong_cua`. Vé rơi ở cuối closure này = rút khỏi sổ canh.
        let canh = crate::giamsat::theo("sdcpp", &id_spawn, "sinh-anh");

        // ĐỌC THEO KHỐI, KHÔNG THEO DÒNG — quyết định (2) đầu file. `read_line` ở đây sẽ ngồi
        // chờ tới hết lượt vì engine kết mỗi bước bằng `\r`, và thanh tiến độ sẽ đứng im.
        let mut dem = [0u8; 4096];
        loop {
            match ra_stdout.read(&mut dem) {
                Ok(0) => break,
                Ok(n) => {
                    canh.co_tieng();
                    let khoi = String::from_utf8_lossy(&dem[..n]).into_owned();
                    let _ = app.emit("sdcpp-tiendo", KhoiTienDo { id: id_tiendo.clone(), khoi });
                }
                Err(_) => break,
            }
        }

        // Rút con khỏi sổ TRƯỚC khi `wait()`: giữ nó trong sổ suốt lúc chờ là để một cú huỷ về
        // muộn `kill` một pid đã thoát — trên máy bận, pid ấy có thể đã thuộc về ai khác.
        let mut con = {
            let mut l = led.lock().map_err(|_| "so-hong".to_string())?;
            l.mo.remove(&id_spawn);
            l.con.remove(&id_spawn)
        };
        let ma = match con.as_mut() {
            Some(c) => c.cho().map_err(|e| format!("wait: {e}"))?,
            // Không còn trong sổ ⇒ cú huỷ đã lấy nó đi và đã giết. Không phải lỗi.
            None => return Err("da-huy".to_string()),
        };
        if !ma.success() {
            return Err(format!("sd-cli-thoat-{}", ma.code().unwrap_or(-1)));
        }
        // Thoát 0 mà không có file là một ca THẬT (đĩa đầy, đường ghi sai) — và nó phải đỏ ở đây
        // chứ không phải hiện ra dưới dạng một khung ảnh trống trên màn hình.
        if !ra_xong.is_file() {
            return Err("khong-co-file-ra".to_string());
        }
        Ok(ra_xong.to_string_lossy().into_owned())
    })
    .await
    .map_err(|e| format!("join: {e}"))?
}

/// Cú bấm Huỷ. Trả về việc đã làm, để màn hình nói đúng chuyện chứ không đoán.
///
/// Hai đường huỷ của luật 2 (đầu `lib/sdcpp/soChay.ts`), và **đường «chưa có gì để giết» mới là đường quan trọng**:
/// suốt [A]→[C] chưa có pid nào, mà đó lại chính là quãng Đại ca hay bấm Huỷ nhất (màn hình đang
/// câm vì engine nạp 7 GB, trông y như treo).
#[tauri::command]
pub async fn sdcpp_huy(so: State<'_, SoChay>, id: String) -> Result<String, String> {
    // Hai chữ này là hợp đồng IPC RIÊNG của sdcpp — sáu họ Retouch trả `da-giet`/`da-cam-bia-mo`.
    // `kho_model::huy` trả về QUYẾT ĐỊNH (enum), không trả chữ, đúng để không hoà hai hợp đồng.
    //
    // ASYNC (12/09, C42): ở đây con bị giết có thể là `sd-cli` đang giữ ~7 GB RAM, và `giet()` đo
    // được 131,6 ms — 7,9 khung hình. Lệnh đồng bộ là ngần ấy khung rơi ngay khi người dùng bấm
    // Huỷ, tức đúng lúc họ đang nhìn chằm chằm vào nút. Xem bảng đo ở `kho_model::huy_roi_luong`
    // (HM-KT-01; đo 24/09: nay 7,6 ms trung vị — vẫn async vì ca con lờ TERM chặn tới 370 ms).
    Ok(match kho_model::huy_roi_luong(&so.0, id).await? {
        KetQuaHuy::DaGiet => "giet-tien-trinh".into(),
        KetQuaHuy::CamBiaMo => "cam-bia-mo".into(),
    })
}

/// Gọi ở `RunEvent::Exit` — §O: không để một `sd-cli` nào sống sót sau khi app tắt. Một tiến
/// trình mồ côi ở đây không im lặng như một tiến trình mồ côi thường: nó đang giữ ~7 GB RAM và
/// đốt GPU, và Đại ca sẽ thấy quạt chạy hết công suất sau khi đã đóng app.
pub fn dong_het(app: &AppHandle) {
    let Some(so) = app.try_state::<SoChay>() else { return };
    kho_model::dong_het(&so.0);
}

#[cfg(test)]
mod tests {
    use super::*;

    /// KHÔNG NÚT GIẢ: thiếu bất cứ thứ gì cũng phải NÓI ĐƯỢC thiếu cái nào.
    #[test]
    fn xet_kho_noi_ro_thieu_cai_nao() {
        let k = Path::new("/kho");
        let du = xet_kho(k, true, [true, true, true]);
        assert!(du.san_sang && du.thieu.is_empty());
        // Kho trả về phải là kho ĐANG DÙNG, không phải hằng mặc định: từ 31/08 Đại ca đổi được
        // chỗ để model trong Config Hub, và một màn hình chỉ sai chỗ là một cuốc đi tìm vô ích.
        assert_eq!(du.kho, "/kho");

        let thieu_vae = xet_kho(k, true, [true, true, false]);
        assert!(!thieu_vae.san_sang);
        assert_eq!(thieu_vae.thieu, vec![BA_FILE[2].to_string()]);

        // Đủ model nhưng thiếu sidecar là một ca KHÁC — Đại ca không tải được cái này.
        let khong_engine = xet_kho(k, false, [true, true, true]);
        assert!(!khong_engine.san_sang && !khong_engine.co_engine);
        assert!(khong_engine.thieu.is_empty(), "thiếu engine không phải thiếu model");
    }

    /// Khổ phải nằm trong `[256, 1024]` và là bội số 64 — xem chú thích `kep_kho`.
    #[test]
    fn kep_kho_giu_tran_1024_va_boi_so_64() {
        assert_eq!(kep_kho(1024), 1024);
        assert_eq!(kep_kho(4096), 1024, "trần 1024: Đại ca chốt đo ngưỡng RAM trước đã");
        assert_eq!(kep_kho(1), 256, "sàn 256");
        assert_eq!(kep_kho(1000), 960, "làm tròn XUỐNG bội 64, không vượt trần");
        for x in [256u32, 300, 777, 1023, 1024] {
            assert_eq!(kep_kho(x) % 64, 0, "khổ {x} phải ra bội số 64");
        }
    }

    /// Ba cờ FLUX.2 là HỢP ĐỒNG THẬT của sd-cli — phép này đỏ nếu ai đó chép mẫu FLUX.1 vào.
    #[test]
    fn dung_args_giu_hop_dong_flux2() {
        let mut don = DonHang {
            prompt: "a red apple".into(),
            rong: 512,
            cao: 512,
            buoc: 4,
            seed: 42,
            cfg: 1.5,
            ra: PathBuf::from("/tmp/x.png"),
            anh_vao: None, mat_na: None, suc_doi: 0.75,
        };
        let a = dung_args(Path::new("/kho"), &don);

        // «Độ bám câu lệnh» phải đi ra thành ĐÚNG cờ `--cfg-scale` của sd-cli. Một núm trên màn
        // hình không nối tới cờ nào là một nút giả — luật của nhà, và phép này là cái canh nó.
        let c = a.iter().position(|x| x == "--cfg-scale").expect("phải có --cfg-scale");
        assert_eq!(a[c + 1], "1.50");

        assert!(a.contains(&"--llm".to_string()), "FLUX.2 đi qua --llm");
        assert!(!a.contains(&"--t5xxl".to_string()), "--t5xxl là mẫu FLUX.1, sai họ model");
        assert!(a.contains(&"/kho/flux2_ae.safetensors".to_string()), "VAE phải là tên ĐÃ ĐỔI");

        // batch-count MUST be 1, or a cancel leaves a half-written image on disk.
        let i = a.iter().position(|x| x == "--batch-count").expect("phải có --batch-count");
        assert_eq!(a[i + 1], "1", "batch-count khác 1 ⇒ huỷ giữa lô để lại tấm dở (§12.5)");

        // Prompt của Đại ca không được lọt vào một cờ nào khác ngoài -p.
        let p = a.iter().position(|x| x == "-p").expect("phải có -p");
        assert_eq!(a[p + 1], "a red apple");
        assert!(!a.iter().any(|x| x == "-i" || x == "--mask" || x == "--strength"));
        don.anh_vao = Some(PathBuf::from("/tmp/input.png"));
        don.mat_na = Some(PathBuf::from("/tmp/mask.png"));
        let image = dung_args(Path::new("/kho"), &don);
        for (flag, value) in [("-i", "/tmp/input.png"), ("--mask", "/tmp/mask.png"), ("--strength", "0.75")] {
            let at = image.iter().position(|x| x == flag).unwrap();
            assert_eq!(image[at + 1], value);
        }
    }

    #[test]
    fn png_input_is_bounded_and_aligned() {
        let mut bytes = vec![0; 33];
        bytes[..8].copy_from_slice(PNG_MAGIC);
        bytes[12..16].copy_from_slice(b"IHDR");
        bytes[16..20].copy_from_slice(&512u32.to_be_bytes());
        bytes[20..24].copy_from_slice(&320u32.to_be_bytes());
        assert_eq!(png_size(&bytes).unwrap(), (512, 320));
        bytes[16..20].copy_from_slice(&513u32.to_be_bytes());
        assert!(png_size(&bytes).is_err());
        bytes[16..20].copy_from_slice(&2048u32.to_be_bytes());
        assert!(png_size(&bytes).is_err());
        assert!(png_size(b"not PNG").is_err());
        assert!(png_size(&vec![0; 8 * 1024 * 1024 + 1]).is_err());
    }

    /// §N6 — HAI ĐƯỜNG HUỶ. Đường «chưa có gì để giết» phải để lại BIA MỘ, không phải im lặng.
    ///
    /// Phép này đo đúng cái khoảnh đã đẻ ra bảy bản sao trong repo: huỷ về TRƯỚC khi có pid.
    #[test]
    fn huy_truoc_khi_spawn_cam_bia_mo_va_bia_mo_chan_spawn() {
        let so = SoRust::default();
        let led = Arc::new(Mutex::new(so));

        // Cú huỷ về ở [A]: chưa có con nào ⇒ cắm mộ.
        {
            let mut l = led.lock().unwrap();
            assert!(l.con.remove("luot-1").is_none(), "chưa spawn thì không có con");
            l.mo.insert("luot-1".to_string());
        }

        // Cửa chốt trước spawn phải ĐỌC ĐƯỢC bia mộ ấy và từ chối đi tiếp.
        let bi_chan = {
            let mut l = led.lock().unwrap();
            l.mo.remove("luot-1")
        };
        assert!(bi_chan, "bia mộ phải chặn spawn — thiếu dòng này là bản sao thứ tám của §N6");

        // Và mộ phải được RÚT sau khi dùng: lượt sau cùng id không được chết oan.
        let luot_sau = {
            let mut l = led.lock().unwrap();
            l.mo.remove("luot-1")
        };
        assert!(!luot_sau, "mộ dùng xong phải rút, không thì lượt thử lại bị giết oan");
    }

    /// Tiến trình `pid` còn sống sau tối đa `han` không. Hỏi LẶP bằng `kill(pid, 0)`: cháu bị giết
    /// thì launchd thu xác nó sau một nhịp, nên hỏi đúng một lần ngay sau cú giết là đo đồng hồ.
    #[cfg(unix)]
    fn con_song_sau(pid: i32, han: std::time::Duration) -> bool {
        let t = std::time::Instant::now();
        loop {
            // SAFETY: tín hiệu 0 chỉ HỎI pid còn không, không gửi gì.
            if unsafe { libc::kill(pid, 0) } != 0 {
                return false;
            }
            if t.elapsed() >= han {
                return true;
            }
            std::thread::sleep(std::time::Duration::from_millis(10));
        }
    }

    /// Chờ tiến trình giả ghi pid của cháu ra file — giữ khoảnh mở bằng TÍN HIỆU THẬT, không bằng
    /// một `sleep` hy vọng chạy kịp (nếp `Van` của `check:sdcpp:huy`).
    #[cfg(unix)]
    fn cho_pid(file: &Path) -> Option<i32> {
        let t = std::time::Instant::now();
        while t.elapsed() < std::time::Duration::from_secs(5) {
            if let Some(pid) = std::fs::read_to_string(file).ok().and_then(|s| s.trim().parse().ok()) {
                return Some(pid);
            }
            std::thread::sleep(std::time::Duration::from_millis(5));
        }
        None
    }

    /// HM-AI-23 — KHE µs SAU SPAWN (§N6 luật 2 · N-sexies-6).
    ///
    /// Cú Huỷ (hoặc app đang thoát) rơi ĐÚNG khe giữa `spawn` và lúc con vào sổ. Trước HM-AI-23 nhánh
    /// ấy trả `da-huy` mà KHÔNG giết ai: `std::process::Child` rơi khỏi phạm vi thì tiến trình vẫn
    /// sống — `sd-cli` chết được chỉ nhờ SIGPIPE ở lần ghi đầu tiên vào ống đã đóng.
    ///
    /// Tiến trình giả đi qua ĐÚNG `lenh_sd_cli` (cùng ống, cùng nhóm) và đẻ một CHÁU, để phép thử
    /// canh cả hai vế: con phải chết (`nhan_con` → `kho_model::dang_ky_con` → `giet`), và cháu phải
    /// chết theo — chỉ đúng khi chỗ spawn dựng NHÓM RIÊNG, vì `kill_group` bắn vào `-pid`.
    #[cfg(unix)]
    #[test]
    fn huy_sau_spawn_truoc_dang_ky_giet_ca_con_lan_chau() {
        for kich_ban in ["bia-mo", "dang-thoat"] {
            let san = std::env::temp_dir()
                .join(format!("sky-sdcpp-khe-{}-{kich_ban}", std::process::id()));
            let _ = std::fs::remove_dir_all(&san);
            std::fs::create_dir_all(&san).unwrap();
            let file_chau = san.join("chau.pid");
            let script = format!("sleep 30 & echo $! > '{}'; wait", file_chau.display());
            let mut child = lenh_sd_cli(Path::new("/bin/sh"), &["-c".to_string(), script])
                .spawn()
                .expect("spawn tiến trình giả");
            let con = child.id() as i32;
            let Some(chau) = cho_pid(&file_chau) else {
                kho_model::giet(&mut child);
                panic!("[{kich_ban}] tiến trình giả không ghi pid cháu trong 5 s");
            };

            let led = Arc::new(Mutex::new(SoRust::default()));
            {
                let mut l = led.lock().unwrap();
                if kich_ban == "bia-mo" {
                    l.mo.insert("luot-khe".to_string());
                } else {
                    l.dong = true;
                }
            }
            let kq = nhan_con(&led, "luot-khe", child);
            let han = std::time::Duration::from_secs(2);
            let con_song = con_song_sau(con, han);
            let chau_song = con_song_sau(chau, han);
            // Dọn TRƯỚC khi assert: một phép thử đỏ cũng không được để lại tiến trình (§O).
            for (pid, song) in [(con, con_song), (chau, chau_song)] {
                if song {
                    // SAFETY: pid vừa được hỏi là còn sống, và là con/cháu của chính phép thử này.
                    unsafe { libc::kill(pid, libc::SIGKILL) };
                }
            }
            let _ = std::fs::remove_dir_all(&san);

            assert_eq!(kq.err().as_deref(), Some("da-huy"), "[{kich_ban}] cú huỷ phải thắng");
            assert!(!con_song, "[{kich_ban}] con vừa đẻ còn SỐNG sau `da-huy` — khe HM-AI-23 mở lại");
            assert!(
                !chau_song,
                "[{kich_ban}] cháu còn SỐNG — chỗ spawn thiếu `process_group(0)` nên `kill_group` \
                 bắn vào một nhóm không tồn tại (N-sexies-6)"
            );
            let l = led.lock().unwrap();
            assert!(l.con.is_empty(), "[{kich_ban}] con đã giết không được nằm lại trong sổ");
            assert!(l.mo.is_empty(), "[{kich_ban}] mộ dùng xong phải rút");
        }
    }

    /// MÁY ĐO cho HM-AI-23, không phải gate — `#[ignore]` vì nó spawn `sd-cli` THẬT và nạp
    /// trọng số thật. Chạy tay (`SKY_DO_LUOT` mặc định 20):
    /// `cargo test do_huy_sd_cli_that -- --ignored --nocapture`
    ///
    /// Hai phép, cả hai trên đúng `lenh_sd_cli` + `nhan_con` + `dung_args` của đường thật:
    ///   ① KHE SAU SPAWN — đẻ, cắm mộ, `nhan_con`; rồi đo tiến trình còn sống bao lâu tính từ lúc
    ///      spawn, thu xác bằng `waitpid(WNOHANG)` để thấy nó chết vì tín hiệu gì.
    ///   ② HUỶ TRONG PHA NẠP — đẻ + đăng ký, chờ 1 s (engine đang nạp trọng số), `kho_model::huy`;
    ///      đo thời gian huỷ, rồi đếm pid còn sống + `pgrep -f` đường sd-cli.
    #[cfg(unix)]
    #[test]
    #[ignore = "máy đo, spawn sd-cli thật + nạp ~7 GB — chạy tay khi cần số"]
    fn do_huy_sd_cli_that() {
        use std::time::{Duration, Instant};
        let Some(sd) = tim_sd_cli() else {
            eprintln!("bỏ qua: chưa có sidecar sd-cli");
            return;
        };
        let kho = PathBuf::from(std::env::var("SKY_SDCPP_KHO").unwrap_or_else(|_| KHO_CHUNG.into()));
        if !BA_FILE.iter().all(|f| kho.join(f).is_file()) {
            eprintln!("bỏ qua: kho {} thiếu trọng số", kho.display());
            return;
        }
        let luot: usize = std::env::var("SKY_DO_LUOT").ok().and_then(|s| s.parse().ok()).unwrap_or(20);
        let san = std::env::temp_dir().join(format!("sky-sdcpp-do-{}", std::process::id()));
        std::fs::create_dir_all(&san).unwrap();
        let don = DonHang {
            prompt: "a red apple".into(),
            rong: 256,
            cao: 256,
            buoc: 4,
            seed: 42,
            cfg: 1.0,
            ra: san.join("ra.png"),
            anh_vao: None,
            mat_na: None,
            suc_doi: 0.75,
        };
        let args = dung_args(&kho, &don);
        let trung_vi = |v: &mut Vec<f64>| {
            v.sort_by(|a, b| a.total_cmp(b));
            v[v.len() / 2]
        };

        // ① KHE SAU SPAWN
        let (mut nhan_ms, mut chet_ms, mut ly_do) = (Vec::new(), Vec::new(), Vec::new());
        for _ in 0..luot {
            let led = Arc::new(Mutex::new(SoRust::default()));
            let t0 = Instant::now();
            let child = lenh_sd_cli(&sd, &args).spawn().expect("spawn sd-cli");
            let pid = child.id() as i32;
            led.lock().unwrap().mo.insert("khe".to_string());
            let kq = nhan_con(&led, "khe", child);
            nhan_ms.push(t0.elapsed().as_secs_f64() * 1e3);
            assert_eq!(kq.err().as_deref(), Some("da-huy"));
            let (ms, why) = loop {
                let mut st = 0;
                // SAFETY: `pid` là con của chính phép đo; WNOHANG không chặn.
                let r = unsafe { libc::waitpid(pid, &mut st, libc::WNOHANG) };
                let ms = t0.elapsed().as_secs_f64() * 1e3;
                if r == pid {
                    break (ms, if libc::WIFSIGNALED(st) {
                        format!("tín hiệu {}", libc::WTERMSIG(st))
                    } else {
                        format!("thoát {}", libc::WEXITSTATUS(st))
                    });
                }
                if r < 0 {
                    // ECHILD: đã có người thu xác — tức `nhan_con` đã giết + `wait` trước khi trả.
                    break (ms, "đã thu xác trong nhan_con".to_string());
                }
                if t0.elapsed() > Duration::from_secs(120) {
                    // SAFETY: con của chính phép đo, còn chạy sau 120 s.
                    unsafe {
                        libc::kill(pid, libc::SIGKILL);
                        libc::waitpid(pid, &mut st, 0);
                    }
                    break (ms, "SỐNG > 120 s, phép đo tự giết".to_string());
                }
                std::thread::sleep(Duration::from_millis(2));
            };
            chet_ms.push(ms);
            ly_do.push(why);
        }
        ly_do.sort();
        ly_do.dedup();
        eprintln!(
            "[đo ①] {luot} lượt · nhan_con trung vị {:.1} ms · chết sau spawn trung vị {:.1} ms, \
             lớn nhất {:.1} ms · lý do: {ly_do:?}",
            trung_vi(&mut nhan_ms),
            trung_vi(&mut chet_ms.clone()),
            chet_ms.iter().cloned().fold(0.0, f64::max),
        );

        // ② HUỶ TRONG PHA NẠP
        let so = So::default();
        let (mut huy_ms, mut pids) = (Vec::new(), Vec::new());
        for i in 0..luot {
            let id = format!("nap-{i}");
            let child = lenh_sd_cli(&sd, &args).spawn().expect("spawn sd-cli");
            pids.push(child.id() as i32);
            // Giữ đầu đọc stdout tới SAU cú huỷ: nhả sớm là sd-cli chết vì SIGPIPE, không vì huỷ.
            let ra = nhan_con(&so.arc(), &id, child).expect("đăng ký sd-cli");
            std::thread::sleep(Duration::from_secs(1));
            let t = Instant::now();
            assert!(matches!(kho_model::huy(&so, id), Ok(KetQuaHuy::DaGiet)));
            huy_ms.push(t.elapsed().as_secs_f64() * 1e3);
            drop(ra);
        }
        let con_song = pids.iter().filter(|p| con_song_sau(**p, Duration::from_millis(500))).count();
        let pgrep = std::process::Command::new("/usr/bin/pgrep")
            .arg("-f")
            .arg(&sd)
            .output()
            .map(|o| String::from_utf8_lossy(&o.stdout).lines().count())
            .unwrap_or(usize::MAX);
        eprintln!(
            "[đo ②] {luot} lần huỷ trong pha nạp · huy trung vị {:.1} ms, lớn nhất {:.1} ms · \
             pid còn sống {con_song} · pgrep -f sd-cli {pgrep}",
            trung_vi(&mut huy_ms.clone()),
            huy_ms.iter().cloned().fold(0.0, f64::max),
        );
        let _ = std::fs::remove_dir_all(&san);
        assert_eq!(con_song, 0, "huỷ trong pha nạp phải để lại 0 sd-cli");
    }

    /// MÁY ĐO CANH TREO TRÊN sd-cli THẬT (HM-AI-10) — đối chứng dương + âm của đặc tả:
    ///   ① lượt 512² · 8 bước, vòng đọc y hệt `sdcpp_sinh_anh` (mỗi khối stdout một `co_tieng`),
    ///      sổ canh RIÊNG với bảng ngắn 3 / 6 s và nhịp 1 s thật. Thấy khối đầu tiên thì SIGSTOP cả
    ///      nhóm ⇒ phải lên `nghi` rồi `nang` đúng hạn (≤ ngưỡng + nhịp + 1 khối); SIGCONT ⇒ `ok`;
    ///      lượt chạy nốt ra ảnh (canh KHÔNG giết).
    ///   ② lượt 1024² · 4 bước với BẢNG THẬT (`nguong_cua`) ⇒ 0 sự kiện.
    /// Tiến trình thử tự dọn (KILL nhóm) kể cả khi đỏ.
    #[cfg(unix)]
    #[test]
    #[ignore = "máy đo, spawn sd-cli thật + nạp ~7 GB — chạy tay khi cần số"]
    fn do_canh_treo_sd_cli_that() {
        use crate::giamsat::{MucIm, Nguong, SoCanh, SuKienCanh};
        use std::sync::mpsc;
        use std::time::{Duration, Instant};
        let Some(sd) = tim_sd_cli() else {
            eprintln!("bỏ qua: chưa có sidecar sd-cli");
            return;
        };
        let kho = PathBuf::from(std::env::var("SKY_SDCPP_KHO").unwrap_or_else(|_| KHO_CHUNG.into()));
        if !BA_FILE.iter().all(|f| kho.join(f).is_file()) {
            eprintln!("bỏ qua: kho {} thiếu trọng số", kho.display());
            return;
        }
        let san = std::env::temp_dir().join(format!("sky-sdcpp-canh-{}", std::process::id()));
        std::fs::create_dir_all(&san).unwrap();
        fn bang_ngan(_: &str, _: &str) -> Nguong {
            Nguong { nghi: Duration::from_secs(3), nang: Duration::from_secs(6) }
        }
        let chay = |kho_anh: u32, buoc: u32, bang: fn(&str, &str) -> Nguong, dung: bool| -> (Vec<(f64, MucIm)>, bool, f64) {
            let (tx, rx) = mpsc::channel::<SuKienCanh>();
            let tx = Mutex::new(tx);
            let so = SoCanh::moi(Box::new(move |e| { let _ = tx.lock().unwrap().send(e); }), bang, crate::giamsat::NHIP);
            let ra = san.join(format!("ra-{kho_anh}.png"));
            let don = DonHang {
                prompt: "a bride in a white dress".into(), rong: kho_anh, cao: kho_anh, buoc, seed: 7, cfg: 1.0,
                ra: ra.clone(), anh_vao: None, mat_na: None, suc_doi: 0.75,
            };
            let mut child = lenh_sd_cli(&sd, &dung_args(&kho, &don)).spawn().expect("spawn sd-cli");
            let pid = child.id() as libc::pid_t;
            let mut out = child.stdout.take().unwrap();
            let t0 = Instant::now();
            let (tx_khoi, rx_khoi) = mpsc::channel::<()>();
            let ve = so.theo("sdcpp", "do", "sinh-anh");
            let doc = std::thread::spawn(move || {
                let mut dem = [0u8; 4096];
                while let Ok(n) = out.read(&mut dem) {
                    if n == 0 { break; }
                    ve.co_tieng();
                    let _ = tx_khoi.send(());
                }
            });
            let mut su_kien = Vec::new();
            if dung {
                let _ = rx_khoi.recv_timeout(Duration::from_secs(60));
                std::thread::sleep(Duration::from_millis(200));
                unsafe { libc::killpg(pid, libc::SIGSTOP) };
                let t_stop = Instant::now();
                while t_stop.elapsed() < Duration::from_secs(9) {
                    if let Ok(e) = rx.recv_timeout(Duration::from_millis(50)) {
                        su_kien.push((t_stop.elapsed().as_secs_f64(), e.muc));
                        if e.muc == MucIm::Nang { break; }
                    }
                }
                unsafe { libc::killpg(pid, libc::SIGCONT) };
                let t_cont = Instant::now();
                while t_cont.elapsed() < Duration::from_secs(3) {
                    if let Ok(e) = rx.recv_timeout(Duration::from_millis(50)) {
                        su_kien.push((t_cont.elapsed().as_secs_f64(), e.muc));
                        if e.muc == MucIm::Ok { break; }
                    }
                }
            }
            let han = Instant::now() + Duration::from_secs(300);
            let ma = loop {
                if let Ok(Some(st)) = child.try_wait() { break Some(st); }
                if Instant::now() > han { break None; }
                std::thread::sleep(Duration::from_millis(50));
            };
            if ma.is_none() {
                unsafe { libc::killpg(pid, libc::SIGKILL) };
                let _ = child.wait();
            }
            let _ = doc.join();
            su_kien.extend(rx.try_iter().map(|e| (-1.0, e.muc)));
            let ok = ma.is_some_and(|m| m.success()) && ra.is_file();
            (su_kien, ok, t0.elapsed().as_secs_f64())
        };
        let (sk1, ok1, s1) = chay(512, 8, bang_ngan, true);
        eprintln!("[đo ①] SIGSTOP sd-cli thật (bảng 3/6 s): {sk1:?} · lượt ra ảnh {ok1} · {s1:.1} s");
        let (sk2, ok2, s2) = chay(1024, 4, crate::giamsat::nguong_cua, false);
        eprintln!("[đo ②] lượt trơn 1024² · 4 bước, BẢNG THẬT: {} sự kiện · ra ảnh {ok2} · {s2:.1} s", sk2.len());
        let _ = std::fs::remove_dir_all(&san);
        let t_nghi = sk1.iter().find(|x| x.1 == MucIm::Nghi).map(|x| x.0);
        let t_nang = sk1.iter().find(|x| x.1 == MucIm::Nang).map(|x| x.0);
        assert!(t_nghi.is_some_and(|t| (2.0..=4.5).contains(&t)), "nghi phải tới trong 3 s ± nhịp: {sk1:?}");
        assert!(t_nang.is_some_and(|t| (5.0..=7.5).contains(&t)), "nặng phải tới trong 6 s ± nhịp: {sk1:?}");
        assert!(sk1.iter().any(|x| x.1 == MucIm::Ok), "SIGCONT phải về ok: {sk1:?}");
        assert!(ok1, "canh KHÔNG được giết: lượt bị SIGSTOP vẫn phải ra ảnh");
        assert!(sk2.is_empty() && ok2, "lượt trơn với bảng thật phải 0 sự kiện: {sk2:?}");
    }
}
