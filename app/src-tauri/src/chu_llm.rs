//! CHỮ & NHÃN BẰNG MÔ HÌNH NGÔN NGỮ LOCAL — CỬA SẴN SÀNG (lát 1) + LỆNH SINH (lát 2, 24/09).
//!
//! =================================================================================================
//! NỐI KHO, KHÔNG ĐẺ KHO
//! =================================================================================================
//! Mô hình chữ là `Qwen3-4B-Instruct-2507-Q4_K_M.gguf` — CHÍNH file thứ hai trong danh sách trắng
//! của Sinh ảnh (`sdcpp.rs`, text encoder của FLUX.2-klein; Apache-2.0, 2 497 281 120 B). Hỏi «có
//! mấy vật cùng mang sự thật này?» thì câu trả lời phải là MỘT: không họ `HoModel` thứ mười, không
//! bảng `TRONG_SO` thứ hai, không kho thứ hai. Kho, tên, số byte đều đọc qua `sdcpp::kho_chu` /
//! `sdcpp::trong_so_chu`; Boss dời kho Sinh ảnh thì đường chữ đi theo, xoá bộ Sinh ảnh thì đường
//! chữ báo «thiếu model» — đúng sự thật, không cần đồng bộ gì.
//!
//! =================================================================================================
//! VÌ SAO CHỈ CÓ LỆNH HỎI, CHƯA CÓ LỆNH SINH
//! =================================================================================================
//! Bộ chạy là sidecar llama.cpp dựng từ nguồn ghim theo khuôn `app/dong-goi-sdcpp.sh`. Kho chưa có
//! nguồn lẫn binary của nó (quyết định 32h: nối kho model, không tải), nên bản cài này KHÔNG có nó. Viết lệnh sinh mà không có
//! bộ chạy để đo là viết cờ dòng lệnh theo trí nhớ — đúng loại mã «đọc thì đúng, chạy thì sai»
//! mà luật «đo trước khi sửa» cấm. Nên lát 1 chỉ có cửa HỎI: UI vẽ nút ở trạng thái thật (luật
//! KHÔNG NÚT GIẢ) — thiếu bộ chạy thì nói thiếu bộ chạy, thiếu model thì nói thiếu model.
//!
//! `CO_DUONG_SINH` là cái chốt cho điều đó: kể cả khi ai đó thả một `llama-server` vào
//! `binaries/`, bản dựng CHƯA có đường gọi nó thì `co_engine` vẫn `false` — nếu không, nút sáng
//! lên mà bấm không làm gì. Kế hoạch lát 1 là «lật chốt CÙNG lượt thêm lệnh sinh»; lát 2 (24/09)
//! thêm lệnh sinh nhưng bộ chạy đóng kèm chưa có ⇒ chốt GIỮ tắt (khối dưới).
//!
//! =================================================================================================
//! LÁT 2 (24/09, HM-AI-20) — LỆNH SINH CÓ, BỘ CHẠY ĐÓNG KÈM CHƯA
//! =================================================================================================
//! Có: `llm_sinh` (một lượt = spawn `llama-server` đứng đầu nhóm riêng → đợi `/health` → MỘT
//! `POST /v1/chat/completions` ép `response_format: json_schema` + trần token + trần byte + hạn giờ →
//! dừng cả nhóm) và `llm_huy` (bia mộ cho khe «đã nhận, chưa spawn» + giết cả nhóm). Đo thật 24/09
//! với MỘT `llama-server` có sẵn trên máy (bản của LM Studio, chỉ dùng làm bộ chạy ĐO, không đóng kèm,
//! không bao giờ được app tự tìm tới) + đúng file Qwen3-4B của kho Sinh ảnh: nạp được, trả JSON đúng
//! schema — tức lời «model chữ = dòng Qwen của kho Sinh ảnh» nay là SỐ ĐO chứ không còn là suy đoán.
//!
//! =================================================================================================
//! LÁT 2b (26/09, TAY-B8) — BỘ CHẠY GHIM ĐÓNG KÈM, CHỐT BẬT
//! =================================================================================================
//! `app/dong-goi-llama.sh` dựng `llama-server` từ ggml-org/llama.cpp tag b11191 (sổ ghim
//! `binaries/llama-server.lock.json`: commit, cây nguồn, sha256; Metal nhúng, tĩnh, minos 13.3) —
//! KHÔNG dùng binary của LM Studio. `externalBin` đóng nó vào `Contents/MacOS/llama-server`,
//! `check:bundle` so `--version` của bản trong .app với sổ. Chốt LẬT sau khi hợp đồng qua từ ĐÚNG
//! đường đóng gói (phép `sinh_that_neu_co_bo_chay_thu`, Qwen3-4B thật, 26/09 trên .app sân riêng):
//! nạp 0,41–1,17 s (lượt đầu sau dựng ~1 s, sau đó ~0,43 s) · sinh 0,26–0,68 s/lượt (28–71 token) ·
//! RSS đỉnh 2,78–2,81 GiB · huỷ giữa nạp về sau 53–71 ms, giữa sinh 17–28 ms, cả nhóm chết, không mồ
//! côi (6 lượt phép, 5 từ trong .app). Nút vẫn chỉ sáng khi bộ chạy CÓ MẶT (`co_engine` = chốt ∧
//! `tim_bo_chay()`) — bản dựng thiếu sidecar vẫn nói «chưa có bộ chạy».
//!
//! Vì sao một tiến trình MỖI LƯỢT, không giữ server sống: nút gợi ý chữ là việc thưa (vài lượt một
//! buổi), nạp model đo được vài giây, còn một server sống suốt phiên là 2,5 GB RAM ngồi không cạnh
//! h3 của MiniMax (luật 32(d): sinh AI xếp sau render). Lô nhãn 3 000 ảnh (lát sau) mới cần giữ
//! server — lúc đó đổi vòng đời, không đổi hợp đồng.

use std::io::{Read, Write};
use std::net::{SocketAddr, TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::process::{Child, Stdio};
use std::sync::Mutex;
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager, State};

use crate::sdcpp;

/// Bản dựng được phép gọi bộ chạy chữ chưa. Lát 2 (24/09) giữ `false` tới khi có `llama-server` dựng từ
/// NGUỒN GHIM cho bản cài; lát 2b (26/09) lật sau khi sidecar ghim qua hợp đồng từ trong .app (khối đầu
/// file). Phép `lat_2b_chot_bat_cung_sidecar_ghim` buộc chốt đi cùng dòng `externalBin`.
const CO_DUONG_SINH: bool = true;

/// Tên sidecar ghim cho lát 2: `llama-server` nạp model MỘT lần rồi phục vụ cả lô (nhãn cho
/// 3 000 ảnh không thể nạp lại 2,5 GB mỗi ảnh).
const TEN_BO_CHAY: &str = "llama-server";

/// Tiền tố tên model chữ — PHẢI trùng `TIEN_TO_MODEL_CHU` ở `src/lib/llm/hopDong.ts` (gate
/// `check:vlm:json` so hai chuỗi). Chỉ phép thử `model_chu_la_dong_qwen` đọc nó.
#[cfg(test)]
const TIEN_TO_MODEL_CHU: &str = "Qwen3-4B-Instruct";

/// CHỈ bộ chạy ghim: cạnh file chạy (bản cài: `Contents/MacOS/llama-server`) hoặc `binaries/` (dev).
/// KHÔNG `find_binary` — nó rơi về PATH/Homebrew, tức một `llama-server` lạ bản (hoặc của LM Studio)
/// lọt vào đường chữ mà không ai ghim nó (TAY-B8).
fn tim_bo_chay() -> Option<PathBuf> {
    let exe = std::env::consts::EXE_SUFFIX;
    let canh_exe = std::env::current_exe().ok().and_then(|e| e.parent().map(|d| d.join(format!("{TEN_BO_CHAY}{exe}"))));
    let dev = Path::new(env!("CARGO_MANIFEST_DIR")).join("binaries").join(format!("{TEN_BO_CHAY}-{}{exe}", env!("SKY_TARGET")));
    canh_exe.into_iter().chain([dev]).find(|p| p.is_file())
}

/// Hình dạng PHẢI trùng `LlmSanSang` ở `src/lib/llm/hopDong.ts` (gate `check:vlm:json` so tên trường).
#[derive(Serialize, Clone, Debug)]
pub struct LlmSanSang {
    pub san_sang: bool,
    pub co_engine: bool,
    pub co_model: bool,
    pub model: String,
    pub model_byte: u64,
    pub kho: String,
}

/// Bản THUẦN của phép xét — mọi câu hỏi về thế giới là đối số (§N-bis-1).
fn xet_llm(kho: &Path, co_engine: bool, co_model: bool) -> LlmSanSang {
    let ts = sdcpp::trong_so_chu();
    LlmSanSang {
        san_sang: co_engine && co_model,
        co_engine,
        co_model,
        model: ts.ten.to_string(),
        model_byte: ts.byte,
        kho: kho.to_string_lossy().into_owned(),
    }
}

/// ASYNC + `spawn_blocking`: một lệnh `fn` chạy trên luồng chính, và `metadata` trên kho nằm ở ổ
/// ngoài là I/O đĩa (`check:rust:khuon` RK-01/RK-03 giữ trần chỉ được hạ).
#[tauri::command]
pub async fn llm_san_sang(app: AppHandle) -> Result<LlmSanSang, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let kho = sdcpp::kho_chu(&app);
        let ts = sdcpp::trong_so_chu();
        // Đúng tên mà sai độ dài vẫn là thiếu — cùng luật `sdcpp_kho_san_sang` (file tải cụt).
        let co_model = std::fs::metadata(kho.join(ts.ten))
            .map(|m| m.is_file() && m.len() == ts.byte)
            .unwrap_or(false);
        let co_engine = CO_DUONG_SINH && tim_bo_chay().is_some();
        xet_llm(&kho, co_engine, co_model)
    })
    .await
    .map_err(|e| format!("khong-hoi-duoc: {e}"))
}

/* ================================================================================================
 * LÁT 2 — LỆNH SINH
 * ============================================================================================== */

/// Trần token của MỘT lượt — ô chữ cần 3 × 60 ký tự; 512 là dư cho cả nhãn theo lô nhỏ. Kẹp ở
/// Rust, không tin số từ webview.
pub const TRAN_TOKEN: u32 = 512;
/// Trần byte của câu trả lời HTTP đọc vào — một server hỏng không được đổ vô hạn vào RAM app.
pub const TRAN_BYTE_TRA_LOI: u64 = 256 * 1024;
/// Hạn nạp model (tới khi `/health` = 200) và hạn một lượt sinh.
pub const HAN_NAP: Duration = Duration::from_secs(120);
pub const HAN_SINH: Duration = Duration::from_secs(90);
/// Loại việc trong sổ tiến trình (`so_nhom`) — TERM trước (server buông GPU gọn), KILL sau.
const LOAI_VIEC: &str = "llm-chu";

/// Yêu cầu từ webview — khuôn trùng `YeuCauLlm` ở `src/lib/llm/hopDong.ts`.
#[derive(Deserialize, Debug, Clone)]
pub struct YeuCauLlm {
    /// Lời hệ thống (vai + luật).
    pub he: String,
    /// Lời người dùng (dữ kiện + yêu cầu).
    pub nguoi: String,
    /// JSON schema — llama.cpp dịch thành grammar; TS VẪN kiểm cứng sau khi parse.
    pub schema: serde_json::Value,
    pub toi_da_token: u32,
}

/// Kết quả — khuôn trùng `KetQuaLlm` ở `hopDong.ts`. `noi_dung` là chữ THÔ: TS parse + kiểm.
#[derive(Serialize, Debug, Clone, PartialEq)]
pub struct KetQuaLlm {
    pub noi_dung: String,
    /// `stop` = xong tự nhiên; `length` = chạm trần token (JSON có thể cụt — TS sẽ từ chối).
    pub ly_do_dung: String,
    pub so_token: u64,
    pub ms_nap: u64,
    pub ms_sinh: u64,
}

/// Đối số của bộ chạy. `--host 127.0.0.1` CỨNG — không bao giờ mở cổng ra mạng; `-np 1` một khe;
/// `--no-webui` không phục vụ trang web nào.
pub fn doi_so_bo_chay(model: &Path, cong: u16) -> Vec<String> {
    vec![
        "-m".into(),
        model.to_string_lossy().into_owned(),
        "--host".into(),
        "127.0.0.1".into(),
        "--port".into(),
        cong.to_string(),
        "-c".into(),
        "2048".into(),
        "-ngl".into(),
        "99".into(),
        "-np".into(),
        "1".into(),
        "--no-webui".into(),
    ]
}

/// Thân `POST /v1/chat/completions`. Trần token KẸP ở đây (1..=TRAN_TOKEN).
pub fn than_yeu_cau(yc: &YeuCauLlm) -> serde_json::Value {
    serde_json::json!({
        "messages": [
            { "role": "system", "content": yc.he },
            { "role": "user", "content": yc.nguoi },
        ],
        "response_format": { "type": "json_schema", "json_schema": { "name": "sky", "schema": yc.schema } },
        "max_tokens": yc.toi_da_token.clamp(1, TRAN_TOKEN),
        "temperature": 0.7,
        "stream": false,
    })
}

/// Câu trả lời của `/v1/chat/completions` → `(nội dung, lý do dừng, số token)`.
pub fn doc_tra_loi(than: &str) -> Result<(String, String, u64), String> {
    let v: serde_json::Value = serde_json::from_str(than).map_err(|e| format!("tra-loi-hong: {e}"))?;
    if let Some(loi) = v.get("error") {
        return Err(format!("bo-chay-tu-choi: {loi}"));
    }
    let c = v.get("choices").and_then(|c| c.get(0)).ok_or("tra-loi-hong: thiếu choices")?;
    let noi_dung = c
        .get("message")
        .and_then(|m| m.get("content"))
        .and_then(|x| x.as_str())
        .ok_or("tra-loi-hong: thiếu message.content")?
        .to_string();
    let ly_do = c.get("finish_reason").and_then(|x| x.as_str()).unwrap_or("").to_string();
    let so_token = v.get("usage").and_then(|u| u.get("completion_tokens")).and_then(|x| x.as_u64()).unwrap_or(0);
    Ok((noi_dung, ly_do, so_token))
}

/// Tách một câu trả lời HTTP/1.1 thô (`Connection: close`) thành `(mã, thân)`. Hiểu cả
/// `Transfer-Encoding: chunked`. THUẦN — phép thử dán byte tay.
pub fn tach_http(tho: &[u8]) -> Result<(u16, Vec<u8>), String> {
    let het_dau = tho.windows(4).position(|w| w == b"\r\n\r\n").ok_or("http-hong: thiếu đầu")?;
    let dau = String::from_utf8_lossy(&tho[..het_dau]);
    let ma = dau
        .lines()
        .next()
        .and_then(|l| l.split_whitespace().nth(1))
        .and_then(|m| m.parse::<u16>().ok())
        .ok_or("http-hong: dòng trạng thái")?;
    let than = &tho[het_dau + 4..];
    let chunked = dau.lines().any(|l| {
        let l = l.to_ascii_lowercase();
        l.starts_with("transfer-encoding:") && l.contains("chunked")
    });
    if !chunked {
        return Ok((ma, than.to_vec()));
    }
    let mut ra = Vec::new();
    let mut i = 0;
    loop {
        let het = than[i..].windows(2).position(|w| w == b"\r\n").ok_or("http-hong: chunk")? + i;
        let co = String::from_utf8_lossy(&than[i..het]);
        let n = usize::from_str_radix(co.split(';').next().unwrap_or("").trim(), 16).map_err(|_| "http-hong: cỡ chunk")?;
        if n == 0 {
            return Ok((ma, ra));
        }
        let dau_du_lieu = het + 2;
        let cuoi = dau_du_lieu.checked_add(n).filter(|c| *c <= than.len()).ok_or("http-hong: chunk cụt")?;
        ra.extend_from_slice(&than[dau_du_lieu..cuoi]);
        i = cuoi + 2;
    }
}

/// Một yêu cầu HTTP tới bộ chạy trên 127.0.0.1. Đọc tối đa `TRAN_BYTE_TRA_LOI`. `khoa` = khoá của lượt
/// (`khoa_mot_luot`) gửi ở `Authorization: Bearer`; `None` chỉ dành cho đối chứng âm của phép thử.
fn http(cong: u16, khoa: Option<&str>, phuong_thuc: &str, duong: &str, than: Option<&str>, han: Duration) -> Result<(u16, Vec<u8>), String> {
    let dia_chi = SocketAddr::from(([127, 0, 0, 1], cong));
    let mut s = TcpStream::connect_timeout(&dia_chi, Duration::from_secs(2)).map_err(|e| format!("ket-noi: {e}"))?;
    s.set_read_timeout(Some(han)).map_err(|e| e.to_string())?;
    s.set_write_timeout(Some(Duration::from_secs(10))).map_err(|e| e.to_string())?;
    let than = than.unwrap_or("");
    let xac_thuc = khoa.map(|k| format!("Authorization: Bearer {k}\r\n")).unwrap_or_default();
    let yc = format!(
        "{phuong_thuc} {duong} HTTP/1.1\r\nHost: 127.0.0.1:{cong}\r\n{xac_thuc}Connection: close\r\nContent-Type: application/json\r\nContent-Length: {}\r\n\r\n{than}",
        than.len()
    );
    s.write_all(yc.as_bytes()).map_err(|e| format!("ghi: {e}"))?;
    let mut tho = Vec::new();
    s.take(TRAN_BYTE_TRA_LOI).read_to_end(&mut tho).map_err(|e| format!("doc: {e}"))?;
    tach_http(&tho)
}

/// Một cổng trống trên 127.0.0.1 (hỏi OS rồi nhả). Khe đua nhỏ: một tiến trình khác chiếm đúng
/// cổng ấy trong vài ms ⇒ bộ chạy không bind được ⇒ lượt hỏng CÓ LỜI, không treo.
fn cong_trong() -> Result<u16, String> {
    TcpListener::bind("127.0.0.1:0")
        .and_then(|l| l.local_addr())
        .map(|a| a.port())
        .map_err(|e| format!("khong-co-cong: {e}"))
}

/// Khoá xác thực của MỘT lượt cho cổng loopback (L1, 27/09): 32 byte `/dev/urandom` → 64 hex, mới mỗi lần spawn.
/// Bộ chạy nhận nó qua env `LLAMA_API_KEY` — KHÔNG qua argv (`ps` của tài khoản khác đọc được argv, không đọc
/// được env) — và từ chối 401 mọi `POST` không mang nó: một tiến trình khác trên máy dò trúng cổng cũng không
/// sinh chữ được. Khoá không vào lời lỗi, không vào sổ tiến trình, không in ra đâu.
fn khoa_mot_luot() -> Result<String, String> {
    let mut b = [0u8; 32];
    std::fs::File::open("/dev/urandom")
        .and_then(|mut f| f.read_exact(&mut b))
        .map_err(|e| format!("khong-tao-duoc-khoa: {e}"))?;
    Ok(b.iter().map(|x| format!("{x:02x}")).collect())
}

/// Sổ MỘT lượt sinh — cùng khuôn bia mộ của `minimax/phongto.rs`: cú Huỷ tới trong khe «đã nhận,
/// chưa spawn» cắm `huy`; chỗ đăng ký con đọc thấy thì giết ngay.
#[derive(Default)]
pub struct SoLlm(Mutex<LuotLlm>);

#[derive(Default)]
pub struct LuotLlm {
    dang: bool,
    huy: bool,
    con: Option<Child>,
}

/// Hạ cờ `dang` ở MỌI đường thoát của `sinh_voi` (và dừng con nếu còn).
struct GacLuot<'a>(&'a SoLlm);
impl Drop for GacLuot<'_> {
    fn drop(&mut self) {
        let con = self.0 .0.lock().ok().and_then(|mut l| {
            l.dang = false;
            l.con.take()
        });
        if let Some(mut c) = con {
            let _ = crate::lenh::dung_nhom(&mut c, crate::lenh::HAN_TERM_MAC_DINH);
        }
    }
}

fn da_huy(so: &SoLlm) -> bool {
    so.0.lock().map(|l| l.huy).unwrap_or(true)
}

/// Thân THUẦN-THEO-ĐỐI-SỐ của một lượt: đường bộ chạy + model truyền vào (phép thử đưa bộ chạy giả).
pub fn sinh_voi(so: &SoLlm, bo_chay: &Path, model: &Path, yc: &YeuCauLlm, han_nap: Duration) -> Result<KetQuaLlm, String> {
    {
        let mut l = so.0.lock().map_err(|_| "so-llm-poisoned")?;
        if l.dang {
            return Err("llm-ban:dang-chay".into());
        }
        l.dang = true;
        l.huy = false;
    }
    let _gac = GacLuot(so);
    let cong = cong_trong()?;
    let khoa = khoa_mot_luot()?;
    let t0 = Instant::now();
    let mut cmd = crate::lenh::lenh_nhom(bo_chay);
    // MÔI TRƯỜNG RỖNG (review 26/09): bộ chạy ghim không được đổi hành vi theo máy. b11191 đọc `LLAMA_ARG_*`/
    // `LLAMA_API_KEY` từ env và config.ini ở `/etc/llama.cpp/` + `${XDG_CONFIG_HOME:-$HOME/.config}/llama.cpp/`
    // (`common/arg.cpp` `common_params_apply_system_config`) — một `api-key` ở đó ⇒ mọi lượt 401. Bản ĐÓNG KÈM
    // mang bản vá ghim `binaries/llama-server.patch` (27/09) bỏ hẳn lời đọc config.ini ấy (kể cả /etc — cần root,
    // không cờ nào tắt); `/var/empty` giữ lại cho bộ chạy dev chưa vá trong `binaries/`. Env chỉ còn khoá của lượt.
    cmd.args(doi_so_bo_chay(model, cong))
        .env_clear()
        .env("XDG_CONFIG_HOME", "/var/empty")
        .env("LLAMA_API_KEY", &khoa)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::piped());
    let mut child = cmd.spawn().map_err(|e| format!("khong-chay-duoc-bo-chay: {e}"))?;
    let _ve = crate::so_nhom::ghi(&child, LOAI_VIEC, &model.to_string_lossy());
    // stderr của bộ chạy phải có người hút (ống đầy = server đứng); giữ ĐUÔI để câu lỗi nói được gì.
    let duoi = child.stderr.take().map(|mut e| {
        std::thread::spawn(move || {
            let mut buf = Vec::new();
            let mut khoi = [0u8; 8192];
            while let Ok(n) = e.read(&mut khoi) {
                if n == 0 {
                    break;
                }
                buf.extend_from_slice(&khoi[..n]);
                if buf.len() > 16 * 1024 {
                    buf.drain(..buf.len() - 8 * 1024);
                }
            }
            String::from_utf8_lossy(&buf).into_owned()
        })
    });
    {
        let mut l = so.0.lock().map_err(|_| "so-llm-poisoned")?;
        if l.huy {
            drop(l);
            let _ = crate::lenh::dung_nhom(&mut child, Duration::ZERO);
            return Err("Cancelled".into());
        }
        l.con = Some(child);
    }
    let cau_duoi = move |d: Option<std::thread::JoinHandle<String>>| -> String {
        d.and_then(|h| h.join().ok()).map(|s| s.trim().lines().rev().take(3).collect::<Vec<_>>().join(" | ")).unwrap_or_default()
    };

    // Đợi nạp: 200 = xong; 503 = đang nạp; kết nối hỏng = chưa lắng nghe. Con chết giữa chừng
    // (model không hợp bộ chạy) ⇒ câu lỗi mang đuôi stderr, KHÔNG đợi hết hạn.
    let han = t0 + han_nap;
    loop {
        if da_huy(so) {
            return Err("Cancelled".into());
        }
        let chet = so
            .0
            .lock()
            .ok()
            .and_then(|mut l| l.con.as_mut().map(|c| matches!(c.try_wait(), Ok(Some(_)))))
            .unwrap_or(true);
        if chet {
            let d = so.0.lock().ok().and_then(|mut l| l.con.take());
            drop(d);
            return Err(format!("bo-chay-chet-khi-nap: {}", cau_duoi(duoi)));
        }
        if let Ok((200, _)) = http(cong, Some(&khoa), "GET", "/health", None, Duration::from_secs(2)) {
            break;
        }
        if Instant::now() >= han {
            return Err("het-han-nap".into());
        }
        std::thread::sleep(Duration::from_millis(100));
    }
    let ms_nap = t0.elapsed().as_millis() as u64;

    let t1 = Instant::now();
    let than = than_yeu_cau(yc).to_string();
    let kq = http(cong, Some(&khoa), "POST", "/v1/chat/completions", Some(&than), HAN_SINH);
    if da_huy(so) {
        return Err("Cancelled".into());
    }
    let (ma, tra_loi) = kq?;
    if ma != 200 {
        return Err(format!("bo-chay-tra-{ma}: {}", String::from_utf8_lossy(&tra_loi).chars().take(300).collect::<String>()));
    }
    let (noi_dung, ly_do_dung, so_token) = doc_tra_loi(&String::from_utf8_lossy(&tra_loi))?;
    Ok(KetQuaLlm { noi_dung, ly_do_dung, so_token, ms_nap, ms_sinh: t1.elapsed().as_millis() as u64 })
}

/// Sinh MỘT lượt chữ. Lỗi là MÃ ngắn (`chua-co-bo-chay` · `thieu-model` · `llm-ban:…` · `Cancelled`
/// · `bo-chay-…`) — TS dịch thành câu.
#[tauri::command]
pub async fn llm_sinh(app: AppHandle, yeu_cau: YeuCauLlm) -> Result<KetQuaLlm, String> {
    tauri::async_runtime::spawn_blocking(move || {
        if app.state::<crate::minimax::MiniMaxRuntime>().is_generating() {
            return Err("llm-ban:minimax".to_string());
        }
        let tt = {
            let kho = sdcpp::kho_chu(&app);
            let ts = sdcpp::trong_so_chu();
            let co_model = std::fs::metadata(kho.join(ts.ten)).map(|m| m.is_file() && m.len() == ts.byte).unwrap_or(false);
            (kho.join(ts.ten), co_model)
        };
        let Some(bo_chay) = tim_bo_chay().filter(|_| CO_DUONG_SINH) else {
            return Err("chua-co-bo-chay".to_string());
        };
        if !tt.1 {
            return Err("thieu-model".to_string());
        }
        let so = app.state::<SoLlm>();
        sinh_voi(&so, &bo_chay, &tt.0, &yeu_cau, HAN_NAP)
    })
    .await
    .map_err(|e| format!("khong-chay-duoc: {e}"))?
}

/// Huỷ lượt đang chạy: cắm bia mộ + dừng cả nhóm (ngoài luồng chính). Không có lượt ⇒ `Ok` suông —
/// cú huỷ muộn sau khi lượt đã xong là chuyện thường, không phải lỗi.
#[tauri::command]
pub async fn llm_huy(so: State<'_, SoLlm>) -> Result<(), String> {
    let con = {
        let mut l = so.0.lock().map_err(|_| "so-llm-poisoned")?;
        if !l.dang {
            return Ok(());
        }
        l.huy = true;
        l.con.take()
    };
    if let Some(mut c) = con {
        tauri::async_runtime::spawn_blocking(move || {
            let _ = crate::lenh::dung_nhom(&mut c, Duration::ZERO);
        })
        .await
        .map_err(|e| e.to_string())?;
    }
    Ok(())
}

/// Thoát app: không để một `llama-server` 2,5 GB nào sống sót. Gọi từ `RunEvent::Exit`.
pub fn dong_het(app: &AppHandle) {
    let Some(so) = app.try_state::<SoLlm>() else { return };
    let con = so.0.lock().ok().and_then(|mut l| {
        l.huy = true;
        l.con.take()
    });
    if let Some(mut c) = con {
        let _ = crate::lenh::dung_nhom(&mut c, Duration::ZERO);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn model_chu_la_dong_qwen() {
        let ts = sdcpp::trong_so_chu();
        assert!(ts.ten.starts_with(TIEN_TO_MODEL_CHU), "{}", ts.ten);
        assert!(ts.ten.ends_with(".gguf"));
        assert!(ts.url.ends_with(ts.ten), "URL phải trỏ đúng file: {}", ts.url);
    }

    #[test]
    fn thieu_mot_trong_hai_thi_khong_san_sang() {
        let kho = Path::new("/kho");
        assert!(!xet_llm(kho, false, true).san_sang);
        assert!(!xet_llm(kho, true, false).san_sang);
        assert!(!xet_llm(kho, false, false).san_sang);
        let du = xet_llm(kho, true, true);
        assert!(du.san_sang);
        assert_eq!(du.kho, "/kho");
        assert_eq!(du.model_byte, sdcpp::trong_so_chu().byte);
    }

    /// Lát 2b: chốt BẬT chỉ cùng sidecar ghim — `externalBin` đóng `binaries/llama-server` và sổ ghim có
    /// mặt. Ai gỡ sidecar khỏi bản cài mà quên chốt ⇒ phép này đỏ (không nút sáng trỏ vào khoảng không).
    #[test]
    fn lat_2b_chot_bat_cung_sidecar_ghim() {
        // Khẳng định lúc BIÊN DỊCH (clippy `assertions_on_constants` bắt bản `assert!` lúc chạy).
        const _CHOT_BAT: () = assert!(CO_DUONG_SINH);
        assert!(include_str!("../tauri.conf.json").contains("\"binaries/llama-server\""), "chốt bật mà externalBin không đóng llama-server");
        assert!(include_str!("../binaries/llama-server.lock.json").contains("\"commit\""), "chốt bật mà thiếu sổ ghim");
        assert_eq!(TEN_BO_CHAY, "llama-server");
        let _lenh_sinh: fn(&SoLlm, &Path, &Path, &YeuCauLlm, Duration) -> Result<KetQuaLlm, String> = sinh_voi;
        assert!(!xet_llm(Path::new("/k"), false, true).san_sang, "không có bộ chạy ⇒ không sẵn sàng");
    }

    fn yc(token: u32) -> YeuCauLlm {
        YeuCauLlm { he: "hệ".into(), nguoi: "người".into(), schema: serde_json::json!({"type": "object"}), toi_da_token: token }
    }

    #[test]
    fn than_yeu_cau_ep_schema_va_kep_token() {
        let v = than_yeu_cau(&yc(10_000));
        assert_eq!(v["max_tokens"], TRAN_TOKEN);
        assert_eq!(than_yeu_cau(&yc(0))["max_tokens"], 1);
        assert_eq!(v["response_format"]["type"], "json_schema");
        assert_eq!(v["response_format"]["json_schema"]["schema"]["type"], "object");
        assert_eq!(v["messages"][0]["role"], "system");
        assert_eq!(v["messages"][1]["content"], "người");
        assert_eq!(v["stream"], false);
    }

    #[test]
    fn doi_so_chi_nghe_127_va_mot_khe() {
        let a = doi_so_bo_chay(Path::new("/m.gguf"), 18_481).join(" ");
        assert!(a.contains("-m /m.gguf") && a.contains("--host 127.0.0.1") && a.contains("--port 18481"));
        assert!(a.contains("-np 1") && a.contains("--no-webui") && !a.contains("0.0.0.0"));
    }

    #[test]
    fn doc_tra_loi_ba_ca() {
        let ok = r#"{"choices":[{"message":{"content":"{\"goiY\":[\"a\"]}"},"finish_reason":"stop"}],"usage":{"completion_tokens":7}}"#;
        assert_eq!(doc_tra_loi(ok).unwrap(), (r#"{"goiY":["a"]}"#.to_string(), "stop".to_string(), 7));
        assert!(doc_tra_loi(r#"{"error":{"message":"x"}}"#).unwrap_err().starts_with("bo-chay-tu-choi"));
        assert!(doc_tra_loi(r#"{"choices":[]}"#).is_err());
    }

    #[test]
    fn tach_http_thuong_va_chunked() {
        let thuong = b"HTTP/1.1 200 OK\r\nContent-Length: 2\r\n\r\n{}";
        assert_eq!(tach_http(thuong).unwrap(), (200, b"{}".to_vec()));
        let chunked = b"HTTP/1.1 503 Service Unavailable\r\nTransfer-Encoding: chunked\r\n\r\n3\r\nabc\r\n2;x=1\r\nde\r\n0\r\n\r\n";
        assert_eq!(tach_http(chunked).unwrap(), (503, b"abcde".to_vec()));
        assert!(tach_http(b"HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\n\r\nff\r\nab").is_err(), "chunk cụt phải là lỗi");
        assert!(tach_http(b"rac").is_err());
    }

    /// Cú huỷ sau `tre` — đúng thân `llm_huy` (bia mộ + giết cả nhóm); trả pid con đã giết.
    #[cfg(unix)]
    fn huy_sau(so: std::sync::Arc<SoLlm>, tre: Duration) -> std::thread::JoinHandle<Option<u32>> {
        std::thread::spawn(move || {
            std::thread::sleep(tre);
            let con = {
                let mut l = so.0.lock().unwrap();
                l.huy = true;
                l.con.take()
            };
            con.map(|mut c| {
                let pid = c.id();
                crate::lenh::dung_nhom(&mut c, Duration::ZERO);
                pid
            })
        })
    }

    /// HUỶ TRONG LÚC NẠP — bộ chạy giả `/bin/sleep` không bao giờ `/health`: cú huỷ phải về
    /// `Cancelled` nhanh, cả nhóm chết, sổ nhả cờ (lượt sau nhận được).
    #[cfg(unix)]
    #[test]
    fn huy_khi_dang_nap_giet_ca_nhom() {
        let so = std::sync::Arc::new(SoLlm::default());
        let huy = huy_sau(so.clone(), Duration::from_millis(300));
        let t0 = Instant::now();
        // `/bin/sleep` nhận `-m …` làm đối số lạ và thoát NGAY ⇒ dùng `sh -c` bọc để nó sống.
        let dir = std::env::temp_dir().join(format!("sky-llm-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let gia = dir.join("llama-gia.sh");
        std::fs::write(&gia, "#!/bin/sh\nsleep 30 &\nwait\n").unwrap();
        std::fs::set_permissions(&gia, std::os::unix::fs::PermissionsExt::from_mode(0o755)).unwrap();
        let kq = sinh_voi(&so, &gia, Path::new("/khong-can.gguf"), &yc(8), Duration::from_secs(20));
        let pid = huy.join().unwrap().expect("lượt phải đã đăng ký con trước cú huỷ");
        assert_eq!(kq, Err("Cancelled".to_string()));
        assert!(t0.elapsed() < Duration::from_secs(5), "huỷ phải về nhanh, không đợi hết hạn nạp");
        assert!(!crate::lenh::nhom_con_song(pid), "cháu `sleep` còn sống sau huỷ");
        assert!(!so.0.lock().unwrap().dang, "sổ phải nhả cờ");
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// BỘ CHẠY CHẾT KHI NẠP (model không hợp) ⇒ lỗi có lời NGAY, không đợi hết hạn.
    #[cfg(unix)]
    #[test]
    fn bo_chay_chet_khi_nap_bao_ngay() {
        let so = SoLlm::default();
        let dir = std::env::temp_dir().join(format!("sky-llm-chet-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let gia = dir.join("llama-chet.sh");
        std::fs::write(&gia, "#!/bin/sh\necho 'error loading model: unknown architecture' >&2\nexit 1\n").unwrap();
        std::fs::set_permissions(&gia, std::os::unix::fs::PermissionsExt::from_mode(0o755)).unwrap();
        let t0 = Instant::now();
        let kq = sinh_voi(&so, &gia, Path::new("/m.gguf"), &yc(8), Duration::from_secs(20));
        let loi = kq.unwrap_err();
        assert!(loi.starts_with("bo-chay-chet-khi-nap") && loi.contains("unknown architecture"), "{loi}");
        assert!(t0.elapsed() < Duration::from_secs(5));
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// MÔI TRƯỜNG RỖNG — bộ chạy giả ghi `env` của nó rồi chết: chỉ còn `XDG_CONFIG_HOME=/var/empty` + khoá của lượt
    /// `LLAMA_API_KEY` (không HOME, không `LLAMA_*` thừa hưởng của app). Bỏ `env_clear` ⇒ HOME/PATH của cargo lọt vào ⇒
    /// đỏ; bỏ khoá ⇒ đỏ; khoá không đổi giữa hai lượt ⇒ đỏ. Không in giá trị khoá ở đâu cả.
    #[cfg(unix)]
    #[test]
    fn bo_chay_nhan_moi_truong_rong() {
        let dir = std::env::temp_dir().join(format!("sky-llm-env-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let gia = dir.join("llama-env.sh");
        let ra = dir.join("env.txt");
        std::fs::write(&gia, format!("#!/bin/sh\n/usr/bin/env > '{}'\nexit 1\n", ra.display())).unwrap();
        std::fs::set_permissions(&gia, std::os::unix::fs::PermissionsExt::from_mode(0o755)).unwrap();
        let mut khoa = Vec::new();
        for _ in 0..2 {
            let _ = sinh_voi(&SoLlm::default(), &gia, Path::new("/m.gguf"), &yc(8), Duration::from_secs(20));
            let env = std::fs::read_to_string(&ra).unwrap();
            // `/bin/sh` tự đặt PWD · SHLVL · `_` — không phải của app. Chỉ so/in TÊN biến: env của app có thể mang token.
            let mut ten: Vec<&str> = env.lines().filter_map(|l| l.split('=').next()).filter(|k| !["PWD", "SHLVL", "_"].contains(k)).collect();
            ten.sort_unstable();
            assert_eq!(ten, ["LLAMA_API_KEY", "XDG_CONFIG_HOME"]);
            assert!(env.lines().any(|l| l == "XDG_CONFIG_HOME=/var/empty"));
            let k = env.lines().find_map(|l| l.strip_prefix("LLAMA_API_KEY=")).unwrap_or("").to_string();
            assert!(k.len() == 64 && k.bytes().all(|b| b.is_ascii_hexdigit()), "khoá phải là 64 hex (không in giá trị)");
            khoa.push(k);
        }
        assert!(khoa[0] != khoa[1], "khoá phải MỚI mỗi lượt spawn");
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// Yêu cầu tới bộ chạy MANG khoá của lượt ở `Authorization: Bearer` — máy chủ giả một kết nối ghi lại byte nhận.
    /// Bỏ dòng `Authorization` trong `http` ⇒ đỏ; `None` (đối chứng âm) ⇒ không có dòng ấy.
    #[test]
    fn http_gui_khoa_bearer() {
        for (khoa, phai_co) in [(Some("k-thu-123"), true), (None, false)] {
            let nghe = TcpListener::bind("127.0.0.1:0").unwrap();
            let cong = nghe.local_addr().unwrap().port();
            let chu = std::thread::spawn(move || {
                let (mut s, _) = nghe.accept().unwrap();
                s.set_read_timeout(Some(Duration::from_secs(5))).unwrap();
                let mut nhan = Vec::new();
                let mut khoi = [0u8; 4096];
                // Đọc tới hết thân (`{}` = 2 byte sau dòng trống) rồi mới trả lời.
                while !nhan.windows(4).any(|w| w == b"\r\n\r\n") || !nhan.ends_with(b"{}") {
                    let n = s.read(&mut khoi).unwrap();
                    if n == 0 {
                        break;
                    }
                    nhan.extend_from_slice(&khoi[..n]);
                }
                s.write_all(b"HTTP/1.1 200 OK\r\nContent-Length: 2\r\nConnection: close\r\n\r\n{}").unwrap();
                String::from_utf8(nhan).unwrap()
            });
            let kq = http(cong, khoa, "POST", "/v1/chat/completions", Some("{}"), Duration::from_secs(5));
            let yeu_cau = chu.join().unwrap();
            assert_eq!(kq.unwrap(), (200, b"{}".to_vec()));
            assert_eq!(yeu_cau.contains("\r\nAuthorization: Bearer k-thu-123\r\n"), phai_co, "{yeu_cau}");
            assert_eq!(yeu_cau.contains("Authorization"), phai_co, "{yeu_cau}");
        }
    }

    /// SINH + HUỶ THẬT — chỉ khi `SKY_LLAMA_SERVER_THU` trỏ một `llama-server` (bản dựng của
    /// `app/dong-goi-llama.sh`, ở `binaries/` hoặc `Contents/MacOS/` của một .app). Không có ⇒ in «bỏ
    /// qua», không giả vờ xanh. Chạy `--test-threads=1`: hai server 2,5 GB song song là số đo bẩn.
    ///   · 3 lượt sinh liền (mỗi lượt MỘT tiến trình — đúng vòng đời của app): JSON đúng schema.
    ///   · khoá loopback: không khoá / sai khoá ⇒ 401, đúng khoá ⇒ 200 (bộ chạy thật ĐÒI khoá).
    ///   · huỷ giữa lúc NẠP và giữa lúc SINH (lượt dài 512 token): về `Cancelled`, cả nhóm chết,
    ///   lượt sinh bị CẮT (không đợi xong), sổ nhả cờ.
    #[cfg(unix)]
    #[test]
    fn sinh_that_neu_co_bo_chay_thu() {
        let Ok(bo_chay) = std::env::var("SKY_LLAMA_SERVER_THU") else {
            eprintln!("bỏ qua sinh_that_neu_co_bo_chay_thu: không có SKY_LLAMA_SERVER_THU");
            return;
        };
        let bo_chay = PathBuf::from(bo_chay);
        let model = PathBuf::from(std::env::var("SKY_LLM_MODEL_THU").unwrap_or_else(|_| {
            "/Users/Shared/AI_LIBRARY/SKY_Engine/SDCPP/Qwen3-4B-Instruct-2507-Q4_K_M.gguf".into()
        }));
        let so = std::sync::Arc::new(SoLlm::default());
        // maxLength 61 = `TRAN_SCHEMA_GOI_Y_CHU` của hopDong.ts (trần hiển thị 60 + 1: chuỗi bị ép đóng lộ ra).
        let schema = serde_json::json!({"type":"object","properties":{"goiY":{"type":"array","minItems":1,"maxItems":3,"items":{"type":"string","minLength":1,"maxLength":61}}},"required":["goiY"],"additionalProperties":false});
        let y = YeuCauLlm { he: "Viết 3 tiêu đề video cưới ngắn bằng tiếng Việt. Chỉ trả JSON {\"goiY\": [...]}.".into(), nguoi: "Dâu: Ngọc Lan. Rể: Minh Khang.".into(), schema, toi_da_token: 200 };
        let mut ms_nap = 0;
        for i in 1..=3 {
            let kq = sinh_voi(&so, &bo_chay, &model, &y, HAN_NAP).expect("sinh thật hỏng");
            eprintln!("sinh thật {i}: nạp {} ms · sinh {} ms · {} token · dừng {} · {}", kq.ms_nap, kq.ms_sinh, kq.so_token, kq.ly_do_dung, kq.noi_dung);
            let v: serde_json::Value = serde_json::from_str(&kq.noi_dung).expect("không phải JSON");
            let ds = v["goiY"].as_array().expect("thiếu goiY");
            assert!(!ds.is_empty() && ds.len() <= 3);
            assert!(!so.0.lock().unwrap().dang);
            ms_nap = ms_nap.max(kq.ms_nap);
        }
        // XÁC THỰC LOOPBACK trên CHÍNH bộ chạy (L1, 27/09): spawn đúng như `sinh_voi` (env rỗng + khoá của lượt), đợi
        // `/health` (công khai), rồi hỏi KHÔNG khoá / SAI khoá ⇒ 401, ĐÚNG khoá ⇒ 200. Không in khoá.
        {
            let cong = cong_trong().unwrap();
            let khoa = khoa_mot_luot().unwrap();
            let mut con = crate::lenh::lenh_nhom(&bo_chay)
                .args(doi_so_bo_chay(&model, cong))
                .env_clear()
                .env("XDG_CONFIG_HOME", "/var/empty")
                .env("LLAMA_API_KEY", &khoa)
                .stdin(Stdio::null())
                .stdout(Stdio::null())
                .stderr(Stdio::null())
                .spawn()
                .unwrap();
            let han = Instant::now() + HAN_NAP;
            while !matches!(http(cong, None, "GET", "/health", None, Duration::from_secs(2)), Ok((200, _))) {
                assert!(Instant::now() < han, "hết hạn nạp (xác thực)");
                std::thread::sleep(Duration::from_millis(100));
            }
            let than = than_yeu_cau(&y).to_string();
            let hoi = |k: Option<&str>| http(cong, k, "POST", "/v1/chat/completions", Some(&than), HAN_SINH).map(|x| x.0);
            let (khong, sai, dung) = (hoi(None), hoi(Some("sai-khoa")), hoi(Some(&khoa)));
            let _ = crate::lenh::dung_nhom(&mut con, Duration::ZERO);
            eprintln!("xác thực loopback: không khoá {khong:?} · sai khoá {sai:?} · đúng khoá {dung:?}");
            assert_eq!((khong, sai, dung), (Ok(401), Ok(401), Ok(200)));
        }
        // Lượt DÀI chắc chắn chạm trần token (~3,5 s): đếm số. Hai cách hỏng đã đo 26/09 — «viết đoạn văn»
        // tự dừng sớm (cú huỷ rơi vào lượt đã xong), `minLength: 4000` thì bộ chạy từ chối grammar (400).
        let dai = YeuCauLlm { he: "Chỉ trả JSON.".into(), nguoi: "Liệt kê mọi số nguyên từ 1 đến 3000 vào mảng x.".into(), schema: serde_json::json!({"type":"object","properties":{"x":{"type":"array","items":{"type":"integer"}}},"required":["x"]}), toi_da_token: TRAN_TOKEN };
        for (pha, tre) in [("nạp", Duration::from_millis(150)), ("sinh", Duration::from_millis(ms_nap + 300))] {
            let huy = huy_sau(so.clone(), tre);
            let t0 = Instant::now();
            let kq = sinh_voi(&so, &bo_chay, &model, &dai, HAN_NAP);
            let ms = t0.elapsed().as_millis();
            let pid = huy.join().unwrap();
            eprintln!("huỷ thật giữa {pha} (sau {} ms): về sau {ms} ms · {kq:?}", tre.as_millis());
            let pid = pid.expect("lượt phải đã đăng ký con trước cú huỷ");
            assert_eq!(kq, Err("Cancelled".to_string()), "huỷ giữa {pha}");
            assert!(!crate::lenh::nhom_con_song(pid), "nhóm bộ chạy còn sống sau huỷ giữa {pha}");
            assert!(ms < tre.as_millis() + 1_000, "huỷ giữa {pha} phải cắt ngay, về sau {ms} ms");
            assert!(!so.0.lock().unwrap().dang);
        }
    }
}
