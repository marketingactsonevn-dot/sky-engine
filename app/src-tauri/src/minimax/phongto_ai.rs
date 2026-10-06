//! PHÓNG TO VIDEO BẰNG AI — nhánh thứ hai của mode «Upscale» (HM-AI-30, 24/09).
//!
//! ══════════════════════════════════════════════════════════════════════════════════════════
//! ĐƯỜNG CŨ KHÔNG ĐỔI MỘT CHỮ — ĐÂY LÀ MỘT LỰA CHỌN THỨ HAI, CÓ TÊN THẬT CỦA NÓ
//! ══════════════════════════════════════════════════════════════════════════════════════════
//! `phongto.rs` vẫn là Lanczos + unsharp của ffmpeg, «KHÔNG phải AI», mặc định của mọi yêu cầu
//! không nói gì (`AskPhongTo.engine` vắng ⇒ `lanczos`). Nhánh ở đây chỉ chạy khi UI xin ĐÚNG
//! `"ai"`, và nó là AI thật: Real-ESRGAN compact `realesr-general-x4v3` (BSD-3) chạy trên từng khung
//! bằng ONNX Runtime trong engine Python (`engine/retouch/phong_to_video.py`), dùng lại ĐÚNG vòng
//! ô của phóng to ảnh Retouch.
//!
//! ══════════════════════════════════════════════════════════════════════════════════════════
//! AI GIỮ GÌ CỦA ĐƯỜNG CŨ
//! ══════════════════════════════════════════════════════════════════════════════════════════
//!   · SỔ JOB + BIA MỘ + HUỶ + SỰ KIỆN: y hệt — `chay` nhận đúng ba closure mà
//!     `cut::spawn_and_track` nhận, nên `phongto.rs` rẽ nhánh MỘT dòng, không có sổ thứ hai.
//!   · HỢP ĐỒNG FILE RA: bộ mã theo khổ (`bo_ma_hinh`), tag `hvc1`, `-q:v 75`, yuv420p, xử tiếng
//!     (`xu_tieng`), `+faststart`, `-n` — đọc từ CÙNG các hàm của `phongto.rs`.
//!   · Khác một chỗ có chủ đích: encoder ghi vào đường TẠM `.<tên>.dangghi` và chỉ đổi tên khi
//!     tiến trình Python thoát 0 — vì ở đây có HAI tầng tiến trình, và một app chết giữa chừng
//!     (không ai dọn) để lại file cụt mang tên thật là bẫy §I-bis mục 10.
//!
//! ══════════════════════════════════════════════════════════════════════════════════════════
//! HUỶ = GIẾT CẢ NHÓM
//! ══════════════════════════════════════════════════════════════════════════════════════════
//! Python đẻ hai ffmpeg (giải mã ra rgb24, mã hoá từ rgb24). `Child::kill` chỉ trúng Python; hai
//! cháu sống tiếp — encoder thấy EOF và GHI ĐUÔI một file cụt hợp lệ. Nên Python đứng đầu nhóm
//! riêng (`lenh::lenh_nhom`), mọi đường dừng đi qua `lenh::dung_nhom(…, ZERO)` (HUỶ = GIẾT, không
//! TERM — cùng hợp đồng ffmpeg của `cut.rs`), và stdin là DÂY SINH TỬ: app chết kiểu gì thì kernel
//! đóng ống, Python giết cả nhóm (xem đầu `phong_to_video.py`). Sổ `so_nhom` ghi thêm một vé để
//! lần mở app sau quét được ca «cả Python cũng không kịp chạy».

use std::io::{BufRead, BufReader, Read};
use std::path::{Path, PathBuf};
use std::process::{Child, Stdio};
use std::time::{Duration, Instant};

use serde::Serialize;
use tauri::AppHandle;

use super::phongto::{bo_ma_hinh, XuTieng};

/// Loại việc trong sổ tiến trình (`so_nhom`) — nằm trong danh sách «HUỶ = GIẾT» của `han_term`.
pub const LOAI_VIEC: &str = "phong-to-ai";

/* ══════════════════════════════════════════════════════════════════════════════════════════
   ĐỌC THÊM TỪ FFPROBE — nhịp khung và ma trận màu (đường Lanczos không cần hai thứ này)
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/// Luồng hình đầu tiên KHÔNG phải ảnh bìa — cùng luật `doc_anh_chup`.
fn luong_hinh(goc: &serde_json::Value) -> Option<&serde_json::Value> {
    goc.get("streams")?.as_array()?.iter().find(|s| {
        s.get("codec_type").and_then(|v| v.as_str()) == Some("video")
            && s.get("disposition").and_then(|d| d.get("attached_pic")).and_then(|v| v.as_i64()) != Some(1)
    })
}

fn phan_so(s: &str) -> Option<(u32, u32)> {
    let (a, b) = s.split_once('/')?;
    let (a, b) = (a.trim().parse::<u32>().ok()?, b.trim().parse::<u32>().ok()?);
    (a > 0 && b > 0).then_some((a, b))
}

/// Nhịp khung của luồng hình, dạng `(tử, mẫu)`. Khung rgb24 thô KHÔNG mang dấu thời gian, nên
/// encoder phải được nói nhịp — sai nhịp là video ra dài/ngắn hơn tiếng. `r_frame_rate` trước
/// (nhịp danh định, đúng cho CFR — h3 xuất 24/1), `avg_frame_rate` sau; `0/0` ⇒ `None` ⇒ TỪ CHỐI
/// nhánh AI (không đoán 25).
pub fn doc_nhip_hinh(json: &str) -> Option<(u32, u32)> {
    let goc: serde_json::Value = serde_json::from_str(json).ok()?;
    let s = luong_hinh(&goc)?;
    ["r_frame_rate", "avg_frame_rate"]
        .iter()
        .find_map(|k| s.get(*k).and_then(|v| v.as_str()).and_then(phan_so))
}

/// Ma trận YUV↔RGB cho cả hai lượt đổi (giải mã ra rgb24, mã hoá lại yuv420p). ĐÚNG MỘT ma trận
/// cho cả hai chiều là điều kiện để màu không trôi: nguồn h3 KHÔNG gắn thẻ màu (đo 24/09:
/// `color_space=unknown`) ⇒ bt601 cả đi lẫn về, file ra cũng không gắn thẻ — y như nguồn. Nguồn
/// gắn `bt709` ⇒ bt709 hai chiều + gắn thẻ bt709 cho file ra.
pub fn ma_tran_mau(json: &str) -> &'static str {
    let goc: Option<serde_json::Value> = serde_json::from_str(json).ok();
    let cs = goc.as_ref().and_then(luong_hinh).and_then(|s| s.get("color_space")).and_then(|v| v.as_str());
    if cs == Some("bt709") {
        "bt709"
    } else {
        "bt601"
    }
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   NHÃN «AI-enhanced» TRONG METADATA (TAY-D18 T10 + TAY-A24, 26/09)
   ══════════════════════════════════════════════════════════════════════════════════════════
   Mọi file ra của nhánh AI mang nhãn TĂNG CƯỜNG bằng AI — KHÁC nhãn «AI-generated» của video h3
   (`nhanai.rs`). IPTC `compositeWithTrainedAlgorithmicMedia` («enhancement using a Generative AI
   model»), không phải `algorithmicallyEnhanced` («without changing the main content… sharpening»):
   Real-ESRGAN là mạng huấn luyện kiểu GAN, nó VẼ THÊM kết cấu chứ không chỉ làm nét.
   Lanczos KHÔNG mang nhãn này (không phải AI) — nó chép nguyên metadata của nguồn như mọi lượt
   ffmpeg một đầu vào.

   Vì sao phải dựng ở đây chứ không để ffmpeg tự chép: đầu vào 0 của bộ mã là khung rgb24 THÔ (không
   metadata), nên trước 26/09 một video h3 phóng AI RƠI MẤT nhãn «AI-generated» (A24: nhãn sinh
   phải theo MỌI file sinh ra). Nguồn mang đúng nhãn h3 ⇒ file ra giữ nhãn sinh VÀ nối câu tăng
   cường; nguồn khác ⇒ chỉ nhãn tăng cường. Từ 26/09 (M2) mọi thẻ khác của nguồn đi theo
   (`-map_metadata 1` ở `doi_so_ma`), và `comment` của nguồn — bất kể là của ai — được giữ ở đầu
   câu nhãn thay vì bị đè mất. */

/// Câu người đọc của file phóng AI (`comment`).
pub const NHAN_TANG_CUONG_COMMENT: &str = "AI-enhanced video — Real-ESRGAN upscale on this Mac (SKY Engine)";
/// Thuật ngữ IPTC cho máy đọc (`description`).
pub const NHAN_TANG_CUONG_DESCRIPTION: &str = "IPTC digital source type: compositeWithTrainedAlgorithmicMedia";

/// `(comment, description)` cho file ra, đọc thẻ `comment`/`description` của nguồn từ JSON ffprobe.
/// comment = `<comment nguồn> · <câu tăng cường>` (không nhân đôi câu khi phóng lại một file đã
/// phóng); description = nhãn SINH của h3 nếu nguồn mang nó, không thì thuật ngữ tăng cường.
pub fn nhan_tang_cuong(json_nguon: &str) -> (String, &'static str) {
    let goc: Option<serde_json::Value> = serde_json::from_str(json_nguon).ok();
    let the = |k: &str| {
        goc.as_ref()
            .and_then(|g| g.get("format")?.get("tags")?.get(k)?.as_str().map(str::trim).map(str::to_owned))
            .filter(|s| !s.is_empty())
    };
    let comment = match the("comment") {
        Some(c) if c.contains(NHAN_TANG_CUONG_COMMENT) => c,
        Some(c) => format!("{c} · {NHAN_TANG_CUONG_COMMENT}"),
        None => NHAN_TANG_CUONG_COMMENT.to_string(),
    };
    if the("description").as_deref() == Some(super::nhanai::NHAN_AI_DESCRIPTION) {
        (comment, super::nhanai::NHAN_AI_DESCRIPTION)
    } else {
        (comment, NHAN_TANG_CUONG_DESCRIPTION)
    }
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   HAI BỘ ĐỐI SỐ FFMPEG — hàm THUẦN, có test; Python chỉ chạy chúng, không tự dựng
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/// Giải mã nguồn ra rgb24 thô trên stdout, ĐÚNG khổ HIỂN THỊ mà `phongto::doc_anh_chup` báo:
///   (không `-noautorotate`)  ffmpeg tự xoay khung theo ma trận hiển thị, nên clip điện thoại dọc
///                    (lưu 1920×1080 + xoay 90°) ra khung 1080×1920 — đúng khổ Python đọc. Bản trước
///                    26/09 tắt tự xoay: khung ra theo khổ LƯU, file ra (khung thô, không ma trận)
///                    nằm ngang — mất chiều của nguồn.
///   `-fps_mode passthrough`  không nhân/bỏ khung — số khung ra = số khung vào.
pub fn doi_so_giai(nguon: &Path, ma_tran: &str) -> Vec<String> {
    vec![
        "-hide_banner".into(),
        "-nostdin".into(),
        "-loglevel".into(),
        "error".into(),
        "-i".into(),
        nguon.to_string_lossy().into_owned(),
        "-map".into(),
        "0:v:0".into(),
        "-fps_mode".into(),
        "passthrough".into(),
        "-vf".into(),
        format!("scale=in_color_matrix={ma_tran},format=rgb24"),
        "-f".into(),
        "rawvideo".into(),
        "-pix_fmt".into(),
        "rgb24".into(),
        "pipe:1".into(),
    ]
}

/// Mã hoá khung rgb24 (stdin) + tiếng của nguồn thành mp4 ở đường TẠM. Cùng từng cờ chất lượng với
/// `phongto::doi_so_phong_to` (bảng lý do ở đó), khác ba chỗ:
///   · KHÔNG `-nostdin` — stdin CHÍNH LÀ luồng hình;
///   · `-f mp4` tường minh — đuôi `.dangghi` không nói định dạng;
///   · hai đầu vào: `0` = khung thô, `1` = nguồn — LUÔN có (26/09, M2): tiếng (`-map 1:a:0` khi có)
///     và THẺ của nguồn (`-map_metadata 1`: title, ngày quay, thẻ nguồn…). Trước đó nguồn câm không
///     vào lệnh, nguồn có tiếng thì thẻ vẫn lấy theo đầu vào 0 (khung thô, không thẻ) ⇒ mất sạch;
///   · `nhan` = `(comment, description)` của `nhan_tang_cuong` — nhãn «AI-enhanced», đè lên đúng
///     hai thẻ ấy của nguồn (comment của nguồn đã được nối vào câu nhãn).
#[allow(clippy::too_many_arguments)]
pub fn doi_so_ma(
    nguon: &Path,
    tam: &Path,
    w: u32,
    h: u32,
    nhip: (u32, u32),
    tieng: XuTieng,
    ma_tran: &str,
    nhan: (&str, &str),
) -> Vec<String> {
    let (ma, tag) = bo_ma_hinh(w, h);
    let mut a: Vec<String> = vec![
        "-hide_banner".into(),
        "-loglevel".into(),
        "error".into(),
        "-n".into(),
        "-f".into(),
        "rawvideo".into(),
        "-pix_fmt".into(),
        "rgb24".into(),
        "-s".into(),
        format!("{w}x{h}"),
        "-framerate".into(),
        format!("{}/{}", nhip.0, nhip.1),
        "-i".into(),
        "pipe:0".into(),
        "-i".into(),
        nguon.to_string_lossy().into_owned(),
        "-map".into(),
        "0:v:0".into(),
    ];
    if tieng != XuTieng::Khong {
        a.push("-map".into());
        a.push("1:a:0".into());
    }
    a.extend([
        "-map_metadata".into(),
        "1".into(),
        "-vf".into(),
        format!("scale=out_color_matrix={ma_tran}:out_range=tv,format=yuv420p"),
        "-c:v".into(),
        ma.into(),
        "-q:v".into(),
        "75".into(),
        "-pix_fmt".into(),
        "yuv420p".into(),
    ]);
    if let Some(tag) = tag {
        a.push("-tag:v".into());
        a.push(tag.into());
    }
    if ma_tran == "bt709" {
        for (k, v) in [("-colorspace", "bt709"), ("-color_primaries", "bt709"), ("-color_trc", "bt709")] {
            a.push(k.into());
            a.push(v.into());
        }
    }
    match tieng {
        XuTieng::Khong => a.push("-an".into()),
        XuTieng::Chep => a.extend(["-c:a".into(), "copy".into()]),
        XuTieng::MaLai => a.extend(["-c:a".into(), "aac".into(), "-b:a".into(), "192k".into()]),
    }
    a.extend([
        "-metadata".into(),
        format!("comment={}", nhan.0),
        "-metadata".into(),
        format!("description={}", nhan.1),
    ]);
    a.extend(["-movflags".into(), "+faststart".into(), "-f".into(), "mp4".into()]);
    a.push(tam.to_string_lossy().into_owned());
    a
}

/// Đường TẠM cạnh đường thật: `.<tên>.dangghi` — ẩn trong Finder, không bao giờ trùng một file
/// giao hàng, và `minimax_delete_output`/Thư viện không nhìn thấy nó.
pub fn duong_tam(ra: &Path) -> PathBuf {
    let ten = ra.file_name().map(|t| t.to_string_lossy().into_owned()).unwrap_or_default();
    ra.with_file_name(format!(".{ten}.dangghi"))
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   NĂNG LỰC — UI hỏi trước khi bày lựa chọn «AI» (luật KHÔNG NÚT GIẢ)
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/// Hình dạng PHẢI trùng `MiniMaxUpscaleAiStatus` ở `src/minimax/host.ts`.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NangLucAi {
    /// Có file `realesr-general-x4v3.onnx` đúng độ dài trong kho Real-ESRGAN.
    pub co_model: bool,
    /// Có thư mục engine + trình thông dịch Python (bản cài thiếu payload ⇒ `false`).
    pub co_engine: bool,
    pub model: String,
    pub duong_model: String,
    pub byte: u64,
}

/// Việc cần để chạy một lượt AI — dựng MỘT lần trong `minimax_upscale_start`.
pub struct ChayAi {
    pub python: PathBuf,
    pub engine: PathBuf,
    pub spec: String,
    pub tam: PathBuf,
    pub ra: PathBuf,
    /// µs cho MỘT khung — tiến độ quy về đúng đơn vị `out_us` của đường ffmpeg.
    pub us_moi_khung: f64,
}

pub fn tim_python(app: &AppHandle) -> Option<(PathBuf, PathBuf)> {
    let engine = crate::engine_dir(app)?;
    let python = crate::interpreter(&engine)?;
    Some((python, engine))
}

#[tauri::command]
pub async fn minimax_upscale_ai_san_sang(app: AppHandle) -> Result<NangLucAi, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let (duong, co_model) = crate::esrgan::model_video(&app);
        NangLucAi {
            co_model,
            co_engine: tim_python(&app).is_some(),
            model: crate::esrgan::TEN_MODEL_VIDEO.to_string(),
            duong_model: duong.to_string_lossy().into_owned(),
            byte: 4_866_417,
        }
    })
    .await
    .map_err(|e| format!("khong-hoi-duoc: {e}"))
}

/// Spec JSON cho `python -m retouch.phong_to_video --spec …` — khoá PHẢI trùng `chay()` bên Python.
pub fn dung_spec(ffmpeg: &Path, giai: &[String], ma: &[String], w_nguon: u32, h_nguon: u32, muc: u32, model: &Path) -> String {
    serde_json::json!({
        "ffmpeg": ffmpeg.to_string_lossy(),
        "giai": giai,
        "ma": ma,
        "rong": w_nguon,
        "cao": h_nguon,
        "muc": muc,
        "model": model.to_string_lossy(),
    })
    .to_string()
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   CHẠY — cùng khuôn ba closure với `cut::spawn_and_track`
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/// Dòng tiến độ của Python: `{"khung": n, …}` ⇒ `Some(n)`. Dòng cuối `{"xong": true, …}` ⇒ `None`.
pub fn doc_dong_khung(dong: &str) -> Option<u64> {
    let v: serde_json::Value = serde_json::from_str(dong.trim()).ok()?;
    if v.get("xong").is_some() {
        return None;
    }
    v.get("khung")?.as_u64()
}

/// Chạy một lượt AI tới hết. `Ok(bytes)` = file THẬT đã mang tên thật; `Err("Cancelled")` = huỷ
/// (cùng chữ với `spawn_and_track`); lỗi khác = câu cuối của Python (tiếng người) + mã thoát.
/// Mọi đường KHÔNG-Ok đều xoá file tạm.
pub fn chay(
    viec: &ChayAi,
    mut on_progress: impl FnMut(u64, Option<String>),
    register: impl FnOnce(Child) -> Result<(), String>,
    reclaim: impl FnOnce() -> Result<Child, String>,
) -> Result<u64, String> {
    let _ = std::fs::remove_file(&viec.tam); // tàn dư của một lượt chết trước (không ai dọn)
    let mut cmd = crate::lenh::lenh_nhom(&viec.python);
    cmd.args(["-m", "retouch.phong_to_video", "--spec", &viec.spec])
        .current_dir(&viec.engine)
        .env("PYTHONUNBUFFERED", "1")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    let mut child = cmd.spawn().map_err(|e| format!("không chạy được {}: {e}", viec.python.display()))?;
    let ve = crate::so_nhom::ghi(&child, LOAI_VIEC, &viec.ra.to_string_lossy());
    let stdout = child.stdout.take();
    let stderr = child.stderr.take();
    // stdin ở LẠI trong `Child`: đầu ghi của dây sinh tử sống đúng bằng đời của `Child`.
    if let Err(e) = register(child) {
        let _ = std::fs::remove_file(&viec.tam); // bia mộ: con đã bị giết ngay lúc đăng ký
        return Err(e);
    }

    let loi = std::thread::spawn(move || {
        let mut s = String::new();
        if let Some(mut e) = stderr {
            let _ = e.read_to_string(&mut s);
        }
        s
    });
    let t0 = Instant::now();
    if let Some(out) = stdout {
        for dong in BufReader::new(out).lines() {
            let Ok(dong) = dong else { break };
            if let Some(n) = doc_dong_khung(&dong) {
                let out_us = (n as f64 * viec.us_moi_khung) as u64;
                let giay = t0.elapsed().as_secs_f64();
                let toc_do = (giay > 0.0).then(|| format!("{:.2}x", out_us as f64 / 1e6 / giay));
                on_progress(out_us, toc_do);
            } else if dong.contains("\"xong\"") {
                // Số đo của lượt (ms/khung, RAM đỉnh, EP) — vào log app, là nguyên liệu của lượt
                // đo HM-AI-30 khi trọng số có trên máy.
                eprintln!("[minimax] phóng to AI xong: {dong}");
            }
        }
    }

    let ket = match reclaim() {
        Ok(mut child) => {
            let tt = child.wait();
            // Quét cháu còn sót (Python thoát vì lỗi mà ffmpeg chưa kịp đi) — cả nhóm phải sạch.
            let _ = crate::lenh::dung_nhom(&mut child, Duration::ZERO);
            match tt {
                Ok(st) if st.success() => Ok(()),
                Ok(st) => {
                    let cau = loi.join().unwrap_or_default();
                    Err(format!("{} (mã {})", cau.trim().lines().last().unwrap_or("phóng to AI hỏng"), st.code().unwrap_or(-1)))
                }
                Err(e) => Err(format!("không đợi được tiến trình phóng to AI: {e}")),
            }
        }
        Err(e) => Err(e),
    };
    drop(ve);
    match ket {
        Ok(()) => {
            let len = std::fs::metadata(&viec.tam).map(|m| m.len()).unwrap_or(0);
            if len == 0 {
                let _ = std::fs::remove_file(&viec.tam);
                return Err("phóng to AI không ghi được file ra".into());
            }
            if viec.ra.exists() {
                let _ = std::fs::remove_file(&viec.tam);
                return Err(format!("{} đã có — không ghi đè", viec.ra.display()));
            }
            std::fs::rename(&viec.tam, &viec.ra).map_err(|e| {
                let _ = std::fs::remove_file(&viec.tam);
                format!("không đổi tên được file ra: {e}")
            })?;
            Ok(len)
        }
        Err(e) => {
            let _ = std::fs::remove_file(&viec.tam);
            Err(e)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const PROBE_H3: &str = r#"{"streams":[
        {"codec_type":"video","codec_name":"h264","width":960,"height":960,"r_frame_rate":"24/1","avg_frame_rate":"24/1","color_space":"unknown"},
        {"codec_type":"audio","codec_name":"aac","r_frame_rate":"0/0"}],
        "format":{"duration":"5.166667"}}"#;

    #[test]
    fn doc_nhip_va_ma_tran_tu_ffprobe() {
        assert_eq!(doc_nhip_hinh(PROBE_H3), Some((24, 1)));
        assert_eq!(ma_tran_mau(PROBE_H3), "bt601");
        let bia = r#"{"streams":[{"codec_type":"video","disposition":{"attached_pic":1},"r_frame_rate":"90000/1"},
            {"codec_type":"video","r_frame_rate":"0/0","avg_frame_rate":"30000/1001","color_space":"bt709"}]}"#;
        assert_eq!(doc_nhip_hinh(bia), Some((30000, 1001)), "bỏ ảnh bìa, 0/0 rơi về avg");
        assert_eq!(ma_tran_mau(bia), "bt709");
        assert_eq!(doc_nhip_hinh(r#"{"streams":[{"codec_type":"video","r_frame_rate":"0/0"}]}"#), None);
        assert_eq!(doc_nhip_hinh("không phải json"), None);
    }

    #[test]
    fn doi_so_ma_giu_hop_dong_file_ra() {
        let a = doi_so_ma(Path::new("/n.mp4"), Path::new("/d/.x.mp4.dangghi"), 2688, 1536, (24, 1), XuTieng::Chep, "bt601", (NHAN_TANG_CUONG_COMMENT, NHAN_TANG_CUONG_DESCRIPTION));
        assert!(!a.iter().any(|x| x == "-nostdin"), "stdin là luồng hình");
        assert!(a.iter().any(|x| x == "-n") && !a.iter().any(|x| x == "-y"), "không bao giờ đè");
        assert_eq!(a.last().map(String::as_str), Some("/d/.x.mp4.dangghi"));
        let s = a.join(" ");
        assert!(s.contains("-s 2688x1536 -framerate 24/1 -i pipe:0 -i /n.mp4 -map 0:v:0 -map 1:a:0"));
        assert!(s.contains("-c:v h264_videotoolbox -q:v 75 -pix_fmt yuv420p"));
        assert!(s.contains("-c:a copy") && s.contains("-movflags +faststart -f mp4"));
        assert!(!s.contains("hvc1") && !s.contains("-colorspace"));
        // Khổ vượt trần h264 ⇒ hevc + hvc1 (cùng `bo_ma_hinh`); nguồn câm ⇒ không đầu vào thứ hai.
        let b = doi_so_ma(Path::new("/n.mp4"), Path::new("/t"), 5376, 3072, (30000, 1001), XuTieng::Khong, "bt709", (NHAN_TANG_CUONG_COMMENT, NHAN_TANG_CUONG_DESCRIPTION));
        let s = b.join(" ");
        assert!(s.contains("hevc_videotoolbox") && s.contains("-tag:v hvc1"));
        // Nguồn câm vẫn là đầu vào 1 — để lấy THẺ (M2) — nhưng không map tiếng nào.
        assert!(s.contains("-an") && !s.contains("1:a:0") && b.iter().filter(|x| *x == "-i").count() == 2);
        assert!(s.contains("-i /n.mp4 -map 0:v:0 -map_metadata 1"), "{s}");
        assert!(s.contains("-colorspace bt709") && s.contains("out_color_matrix=bt709"));
        let c = doi_so_ma(Path::new("/n.mp4"), Path::new("/t"), 640, 480, (24, 1), XuTieng::MaLai, "bt601", (NHAN_TANG_CUONG_COMMENT, NHAN_TANG_CUONG_DESCRIPTION));
        assert!(c.join(" ").contains("-c:a aac -b:a 192k"));
    }

    #[test]
    fn doi_so_giai_ra_rgb24_dung_khung() {
        let a = doi_so_giai(Path::new("/n.mp4"), "bt601").join(" ");
        // Tự xoay BẬT (M2): khung ra theo khổ HIỂN THỊ — đúng khổ `doc_anh_chup` đưa Python.
        assert!(a.contains("-nostdin") && !a.contains("-noautorotate"));
        assert!(a.contains("-map 0:v:0 -fps_mode passthrough"));
        assert!(a.contains("in_color_matrix=bt601") && a.ends_with("-f rawvideo -pix_fmt rgb24 pipe:1"));
    }

    /// Bản ghi vàng mà `engine/tests/test_phong_to_video.py` đọc để chạy Python với ĐÚNG argv của
    /// Rust — một sự thật, hai tầng kiểm. Đổi hàm dựng mà quên fixture là phép này đỏ.
    #[test]
    fn doi_so_khop_fixture_cua_bo_kiem_python() {
        let fixture = include_str!("../../../../engine/tests/phong_to_ai_argv.json");
        let v: serde_json::Value = serde_json::from_str(fixture).expect("fixture hỏng");
        let giai = doi_so_giai(Path::new("@NGUON@"), "bt601");
        let ma = doi_so_ma(Path::new("@NGUON@"), Path::new("@TAM@"), 192, 128, (24, 1), XuTieng::Chep, "bt601", (NHAN_TANG_CUONG_COMMENT, NHAN_TANG_CUONG_DESCRIPTION));
        assert_eq!(v["giai"], serde_json::json!(giai));
        assert_eq!(v["ma"], serde_json::json!(ma));
    }

    /// T10 + A24: nguồn thường ⇒ nhãn tăng cường; nguồn h3 (mang nhãn sinh) ⇒ GIỮ nhãn sinh và nối
    /// câu tăng cường; JSON hỏng ⇒ vẫn nhãn tăng cường (file ra của nhánh AI không bao giờ trần).
    #[test]
    fn nhan_tang_cuong_theo_nguon() {
        let (c, d) = nhan_tang_cuong(PROBE_H3);
        assert_eq!((c.as_str(), d), (NHAN_TANG_CUONG_COMMENT, NHAN_TANG_CUONG_DESCRIPTION));
        let h3 = format!(
            r#"{{"streams":[],"format":{{"tags":{{"comment":"{}","description":"{}"}}}}}}"#,
            crate::minimax::nhanai::NHAN_AI_COMMENT,
            crate::minimax::nhanai::NHAN_AI_DESCRIPTION
        );
        let (c, d) = nhan_tang_cuong(&h3);
        assert!(c.starts_with(crate::minimax::nhanai::NHAN_AI_COMMENT) && c.ends_with(NHAN_TANG_CUONG_COMMENT), "{c}");
        assert_eq!(d, crate::minimax::nhanai::NHAN_AI_DESCRIPTION, "video sinh phóng AI vẫn là video sinh");
        assert_eq!(nhan_tang_cuong("rác").1, NHAN_TANG_CUONG_DESCRIPTION);
        // M2: comment của một nguồn THƯỜNG không bị đè mất — đứng đầu câu nhãn; phóng lại một file đã
        // phóng không nhân đôi câu tăng cường.
        let thuong = r#"{"format":{"tags":{"comment":"Quay ở Đà Lạt","title":"t"}}}"#;
        assert_eq!(nhan_tang_cuong(thuong), (format!("Quay ở Đà Lạt · {NHAN_TANG_CUONG_COMMENT}"), NHAN_TANG_CUONG_DESCRIPTION));
        let lan2 = format!(r#"{{"format":{{"tags":{{"comment":"Quay ở Đà Lạt · {NHAN_TANG_CUONG_COMMENT}"}}}}}}"#);
        assert_eq!(nhan_tang_cuong(&lan2).0, format!("Quay ở Đà Lạt · {NHAN_TANG_CUONG_COMMENT}"));
        let a = doi_so_ma(Path::new("/n.mp4"), Path::new("/t"), 64, 64, (24, 1), XuTieng::Khong, "bt601", (&c, d)).join(" ");
        assert!(a.contains(&format!("-metadata comment={c} -metadata description={d} -movflags")), "{a}");
        // Lanczos KHÔNG phải AI ⇒ không một thẻ nào do app dựng (nó chép metadata nguồn như mọi lượt).
        let l = crate::minimax::phongto::doi_so_phong_to(Path::new("/n.mp4"), Path::new("/r.mp4"), 64, 64, XuTieng::Chep);
        assert!(!l.iter().any(|x| x == "-metadata" || x.contains("AI-enhanced")), "{l:?}");
    }

    /// Chạy THẬT (ffmpeg đóng kèm): Lanczos của một video h3 GIỮ nhãn «AI-generated» của nguồn và
    /// KHÔNG thêm «AI-enhanced». Đối chứng: bỏ thẻ ở nguồn ⇒ file ra không có nhãn nào.
    #[test]
    fn lanczos_giu_nhan_sinh_cua_nguon_khong_them_nhan_tang_cuong() {
        let (Some(ff), Some(fp)) = (crate::cut::find_binary("ffmpeg"), crate::cut::find_binary("ffprobe")) else {
            eprintln!("bỏ qua: máy này không có ffmpeg/ffprobe");
            return;
        };
        let dir = std::env::temp_dir().join(format!("sky-phongto-nhan-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let the = |p: &Path| {
            let o = crate::lenh::lenh(&fp)
                .args(["-v", "error", "-show_entries", "format_tags=comment,description", "-of", "json"])
                .arg(p)
                .output()
                .unwrap();
            String::from_utf8_lossy(&o.stdout).into_owned()
        };
        for (ten, gan) in [("h3", true), ("thuong", false)] {
            let nguon = dir.join(format!("{ten}.mp4"));
            let mut c = crate::lenh::lenh(&ff);
            c.args(["-hide_banner", "-loglevel", "error", "-f", "lavfi", "-i", "testsrc=size=64x48:rate=24:duration=0.5"])
                .args(["-c:v", "mpeg4"]);
            if gan {
                c.args(["-metadata", &format!("comment={}", crate::minimax::nhanai::NHAN_AI_COMMENT)])
                    .args(["-metadata", &format!("description={}", crate::minimax::nhanai::NHAN_AI_DESCRIPTION)]);
            }
            assert!(c.arg(&nguon).status().unwrap().success());
            let ra = dir.join(format!("{ten}_x2.mp4"));
            let mut a = crate::minimax::phongto::doi_so_phong_to(&nguon, &ra, 128, 96, XuTieng::Khong);
            // `-c:v mpeg4` thay bộ VideoToolbox: phép này canh METADATA, không canh bộ mã.
            let i = a.iter().position(|x| x == "-c:v").unwrap();
            a[i + 1] = "mpeg4".into();
            let ok = crate::lenh::lenh(&ff).args(&a).status().unwrap().success();
            assert!(ok, "ffmpeg Lanczos chạy được");
            let s = the(&ra);
            assert!(!s.contains("AI-enhanced"), "Lanczos không được mang nhãn AI: {s}");
            assert_eq!(s.contains(crate::minimax::nhanai::NHAN_AI_DESCRIPTION), gan, "{ten}: {s}");
        }
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn duong_tam_an_va_canh_duong_that() {
        assert_eq!(duong_tam(Path::new("/x/H3_a_x2.mp4")), PathBuf::from("/x/.H3_a_x2.mp4.dangghi"));
    }

    #[test]
    fn dong_tien_do_va_dong_cuoi() {
        assert_eq!(doc_dong_khung(r#"{"khung": 7, "ms": 12.5}"#), Some(7));
        assert_eq!(doc_dong_khung(r#"{"xong": true, "khung": 9}"#), None);
        assert_eq!(doc_dong_khung("rác"), None);
    }

    /// ĐO TAY VỚI MODEL THẬT (TAY-B7, 26/09) — ĐÚNG `chay` + Python + `realesr-general-x4v3.onnx` trên
    /// một video CÓ SẴN (không sinh gì), rồi Lanczos cùng mức trên cùng nguồn để so. `SKY_AI_HUY_SAU=n`
    /// ⇒ ca Huỷ sau khung n: phải `Cancelled`, không `.dangghi`, không file ra, cả nhóm đã chết.
    /// Không đặt `SKY_AI_NGUON` ⇒ phép tự nói «bỏ qua» (không đánh dấu ignore — gate upscale cấm tắt tiếng).
    ///   SKY_AI_NGUON=<mp4> SKY_AI_RA=<thư mục trống> [SKY_AI_MUC=2] [SKY_AI_HUY_SAU=n]
    ///   [SKY_AI_MODEL=<onnx>] cargo test --lib do_tay_phong_ai_that -- --nocapture
    #[cfg(unix)]
    #[test]
    fn do_tay_phong_ai_that() {
        use crate::minimax::phongto::{doc_anh_chup, doi_so_phong_to, kho_ra, xu_tieng};
        use std::sync::{Arc, Mutex};
        let bien = |k: &str| std::env::var(k).ok();
        let Some(nguon) = bien("SKY_AI_NGUON").map(PathBuf::from) else {
            eprintln!("bỏ qua do_tay_phong_ai_that: chưa đặt SKY_AI_NGUON (phép đo tay, model thật)");
            return;
        };
        let dir = PathBuf::from(bien("SKY_AI_RA").expect("SKY_AI_RA"));
        let muc: u32 = bien("SKY_AI_MUC").map_or(2, |s| s.parse().unwrap());
        let huy_sau: Option<usize> = bien("SKY_AI_HUY_SAU").map(|s| s.parse().unwrap());
        let model = PathBuf::from(bien("SKY_AI_MODEL").unwrap_or_else(|| {
            format!("/Users/Shared/AI_LIBRARY/SKY_Engine/ESRGAN/{}", crate::esrgan::TEN_MODEL_VIDEO)
        }));
        let engine = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../engine");
        let ff = crate::cut::find_binary("ffmpeg").expect("ffmpeg");
        let json = crate::cut::probe_source_blocking(nguon.to_string_lossy().into_owned()).unwrap();
        let nhin = doc_anh_chup(&json).unwrap();
        let (w, h) = kho_ra(nhin.width, nhin.height, muc).expect("khổ ra trong trần");
        let nhip = doc_nhip_hinh(&json).expect("nhịp khung");
        let ma_tran = ma_tran_mau(&json);
        let tieng = xu_tieng(nhin.audio_codec.as_deref());
        let ra = dir.join(format!("ai_x{muc}.mp4"));
        let tam = duong_tam(&ra);
        let (nhan, mo_ta) = nhan_tang_cuong(&json);
        let ma = doi_so_ma(&nguon, &tam, w, h, nhip, tieng, ma_tran, (&nhan, mo_ta));
        let viec = ChayAi {
            spec: dung_spec(&ff, &doi_so_giai(&nguon, ma_tran), &ma, nhin.width, nhin.height, muc, &model),
            python: engine.join(".venv/bin/python"),
            engine,
            tam: tam.clone(),
            ra: ra.clone(),
            us_moi_khung: 1_000_000.0 * f64::from(nhip.1) / f64::from(nhip.0),
        };
        let so: Arc<Mutex<Option<Child>>> = Arc::new(Mutex::new(None));
        let (so_dk, so_lai, so_huy) = (so.clone(), so.clone(), so.clone());
        let pgid = Arc::new(Mutex::new(0u32));
        let pgid_dk = pgid.clone();
        let (tx, rx) = std::sync::mpsc::channel::<()>();
        let huy_luong = std::thread::spawn(move || {
            if rx.recv().is_ok() {
                if let Some(mut c) = so_huy.lock().unwrap().take() {
                    crate::lenh::dung_nhom(&mut c, Duration::ZERO);
                }
            }
        });
        let mut khung = 0usize;
        let t0 = Instant::now();
        let kq = chay(
            &viec,
            |_, _| {
                khung += 1;
                if Some(khung) == huy_sau {
                    let _ = tx.send(());
                }
            },
            move |c| {
                *pgid_dk.lock().unwrap() = c.id();
                *so_dk.lock().unwrap() = Some(c);
                Ok(())
            },
            move || so_lai.lock().unwrap().take().ok_or_else(|| "Cancelled".to_string()),
        );
        let giay_ai = t0.elapsed().as_secs_f64();
        drop(tx);
        huy_luong.join().unwrap();
        let pg = *pgid.lock().unwrap();
        std::thread::sleep(Duration::from_millis(300)); // cho kernel gặt cháu trước khi hỏi nhóm
        let con_song = pg > 1 && crate::lenh::nhom_con_song(pg);
        eprintln!(
            "[do] {{\"ca\":\"{}\",\"ket\":{:?},\"khung_bao\":{khung},\"giay_ai\":{giay_ai:.2},\"kho_ra\":\"{w}x{h}\",\"con_dangghi\":{},\"con_file_ra\":{},\"nhom_con_song\":{con_song}}}",
            if huy_sau.is_some() { "huy" } else { "chay" },
            kq,
            tam.exists(),
            ra.exists()
        );
        assert!(!tam.exists(), ".dangghi phải không còn");
        assert!(!con_song, "không tiến trình mồ côi");
        if huy_sau.is_some() {
            assert_eq!(kq, Err("Cancelled".to_string()));
            assert!(!ra.exists());
            return;
        }
        assert!(kq.is_ok(), "{kq:?}");
        let lz = dir.join(format!("lanczos_x{muc}.mp4"));
        let t1 = Instant::now();
        let ok = crate::lenh::lenh(&ff).args(doi_so_phong_to(&nguon, &lz, w, h, tieng)).status().unwrap().success();
        eprintln!("[do] {{\"ca\":\"lanczos\",\"ok\":{ok},\"giay\":{:.2}}}", t1.elapsed().as_secs_f64());
        assert!(ok);
    }

    /// HUỶ GIẾT CẢ NHÓM — con đẻ cháu, huỷ giữa chừng: cả nhóm phải sạch, file tạm không còn.
    /// Dựng bằng `sh` đứng thay Python (không cần venv/model): nó đẻ một `sleep` cháu, in một dòng
    /// tiến độ rồi treo — đúng hình dạng của lượt AI đang nghiền.
    #[cfg(unix)]
    #[test]
    fn huy_giet_ca_chau_va_xoa_file_tam() {
        use std::sync::{Arc, Mutex};
        let dir = std::env::temp_dir().join(format!("sky-phongto-ai-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let ra = dir.join("ra.mp4");
        let tam = duong_tam(&ra);
        let script = dir.join("gia.sh");
        std::fs::write(
            &script,
            format!("#!/bin/sh\n: > '{}'\nsleep 30 &\necho '{{\"khung\": 1}}'\nwait\n", tam.display()),
        )
        .unwrap();
        std::fs::set_permissions(&script, std::os::unix::fs::PermissionsExt::from_mode(0o755)).unwrap();
        // Script đứng thay `python`: nó nhận `-m retouch.phong_to_video --spec ''` làm đối số và bỏ qua.
        let viec = ChayAi {
            python: script.clone(),
            engine: dir.clone(),
            spec: String::new(),
            tam: tam.clone(),
            ra: ra.clone(),
            us_moi_khung: 41_666.0,
        };
        let so: Arc<Mutex<Option<Child>>> = Arc::new(Mutex::new(None));
        let (so_dk, so_lai, so_huy) = (so.clone(), so.clone(), so.clone());
        let pgid = Arc::new(Mutex::new(0u32));
        let pgid_dk = pgid.clone();
        // Huỷ ĐÚNG sau dòng tiến độ đầu tiên (kênh, không đồng hồ): lượt đầu 24/09 dùng «đợi 200 ms»
        // và đỏ oan — exec lần đầu một script vừa ghi trên macOS có lúc chậm hơn thế.
        let (tx, rx) = std::sync::mpsc::channel::<()>();
        let huy_luong = std::thread::spawn(move || {
            let _ = rx.recv_timeout(Duration::from_secs(20));
            if let Some(mut c) = so_huy.lock().unwrap().take() {
                crate::lenh::dung_nhom(&mut c, Duration::ZERO);
            }
        });
        let mut tien_do = 0;
        let kq = chay(
            &viec,
            |_, _| {
                tien_do += 1;
                let _ = tx.send(());
            },
            move |c| {
                *pgid_dk.lock().unwrap() = c.id();
                *so_dk.lock().unwrap() = Some(c);
                Ok(())
            },
            move || so_lai.lock().unwrap().take().ok_or_else(|| "Cancelled".to_string()),
        );
        huy_luong.join().unwrap();
        assert_eq!(kq, Err("Cancelled".to_string()));
        assert_eq!(tien_do, 1, "dòng tiến độ phải tới trước cú huỷ");
        let pg = *pgid.lock().unwrap();
        assert!(pg > 1 && !crate::lenh::nhom_con_song(pg), "cháu `sleep` còn sống sau huỷ");
        assert!(!tam.exists() && !ra.exists(), "file tạm/ra phải không còn");
        let _ = std::fs::remove_dir_all(&dir);
    }
}
