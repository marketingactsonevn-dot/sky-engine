//! GIỌNG ĐỌC TIẾNG VIỆT CHO VIDEO QUẢNG CÁO (HM-AI-21) — lời gõ → một FILE WAV MỚI trong thư
//! mục dự án → lane Audio (qua đúng đường «thêm file âm thanh» sẵn có của timeline).
//!
//! =================================================================================================
//! BỘ CHẠY: GIỌNG CỦA CHÍNH MÁY MAC — KHÔNG TẢI GÌ, KHÔNG MODEL MỚI
//! =================================================================================================
//! Đo 24/09 trên máy Boss: macOS có sẵn bốn giọng tiếng Việt — hai giọng «Linh» (bản gọn) và hai
//! giọng neural chất lượng «nâng cao» (`com.apple.ttsbundle.gryphon-neural_vi-VN-*`, 48 kHz). Không
//! đường nào khác chạy được hôm nay mà không tải: Piper `vi_VN` cần espeak-ng (không có trên máy),
//! sherpa-onnx chưa cài, edge-tts là dịch vụ mạng không chính thức (LGPL-3) — trái quyết định 32(h).
//!
//! Chỉ `AVSpeechSynthesizer` đọc được giọng neural; `/usr/bin/say` chỉ thấy Linh. Không có binary mới:
//! `/usr/bin/osascript -l JavaScript` chạy kịch bản `giong_doc/giong_doc.jxa.js` (nhúng bằng
//! `include_str!`, gate `check:tts:vi` chạy CHÍNH file ấy) — out-of-process, nên một lỗi AVFoundation
//! không kéo sập app, và cú Huỷ là giết một nhóm tiến trình như mọi việc nền khác.
//!
//! =================================================================================================
//! GIẤY PHÉP — LỜI KHAI, ĐỌC TRÊN ĐĨA 24/09
//! =================================================================================================
//! Thoả thuận giấy phép macOS (`/Library/Documentation/License.lpdf/…/English.lproj/License.html`,
//! mục «F. Voices; Live Captions»): giọng hệ thống dùng được «to create your own original content and
//! projects for your personal, non-commercial use»; cấm «recording, publishing or redistribution … in
//! a profit, non-profit, public sharing or commercial context». Video quảng cáo gói chụp là bối cảnh
//! thương mại. Boss 04/09: «app này không thương mại nên không cần cân nhắc các phần bản quyền» — nên
//! không chặn, nhưng hộp thoại NÓI RA điều khoản này (chấm «?»), và lượt quyết thương mại sau phải
//! đọc lại dòng này.
//!
//! =================================================================================================
//! HỢP ĐỒNG
//! =================================================================================================
//! · Webview KHÔNG đưa đường chạy/kịch bản: chỉ lời (qua STDIN của con — một lời mở đầu «-» không bị
//!   đọc thành tuỳ chọn), mã giọng (ký tự `[A-Za-z0-9._-]`), hệ số tốc độ (kẹp) và đích.
//! · Đích: đường TUYỆT ĐỐI, tên `giong-doc-*.wav` (TS đặt tên — `core/giongDoc.ts`), không `..`.
//! · File chỉ mang tên thật khi con thoát 0, có khung âm, và file dài hơn phần đầu WAV: con ghi vào
//!   `<tên>.dangtao.wav` rồi Rust đổi tên — một WAV cụt vì Huỷ/lỗi không bao giờ nằm ở tên thật.
//! · Con vào sổ `cut::Running` (Huỷ = `cancel_cut`, thoát app = `kill_all`, hộp «thoát giữa việc?»
//!   thấy nó) và sổ tiến trình trên đĩa (`so_nhom`, loại «giong-doc»).

use std::io::{Read, Write};
use std::path::{Component, Path, PathBuf};
use std::process::{Child, Stdio};
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};
use tauri::State;

use crate::cut::{giet, Running};
use crate::lenh::lenh_nhom;

/// Kịch bản JXA — MỘT file cho app, gate và bàn đo.
const JXA: &str = include_str!("giong_doc/giong_doc.jxa.js");

/// Đường tuyệt đối: không đi qua PATH, không ai thay được bằng một `osascript` khác.
const OSASCRIPT: &str = "/usr/bin/osascript";

/// Trần ký tự của MỘT lời — PHẢI trùng `TRAN_KY_TU_LOI` ở `app/src/cut/core/giongDoc.ts` (gate so).
/// 4 000 ký tự ≈ 5–6 phút đọc: dư cho một kịch bản quảng cáo, chặn một cú dán nhầm cả tài liệu.
pub const TRAN_KY_TU: usize = 4000;

/// Kẹp hệ số tốc độ — PHẢI trùng `TOC_DO_MIN`/`TOC_DO_MAX` ở `core/giongDoc.ts`.
pub const TOC_DO_MIN: f64 = 0.5;
pub const TOC_DO_MAX: f64 = 1.5;

/// Hỏi danh sách giọng: đo 24/09 0,29 s. Mười lăm giây là «treo», không phải «chậm».
const HAN_DANH_SACH: Duration = Duration::from_secs(15);
const NHIP_KIEM: Duration = Duration::from_millis(20);

/// Phần đầu của một WAV PCM — file không dài hơn thế là không có mẫu âm nào.
const DAU_WAV_BYTE: u64 = 44;

/// Một giọng tiếng Việt máy có — hình dạng trùng `GiongMay` bên TS.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct GiongMay {
    pub id: String,
    pub ten: String,
    pub ngon_ngu: String,
    /// 1 mặc định · 2 nâng cao · 3 cao cấp (`AVSpeechSynthesisVoiceQuality`).
    pub chat_luong: u8,
}

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct DanhSachGiong {
    /// Máy này chạy được bộ đọc không (macOS có `osascript`).
    pub ho_tro: bool,
    pub giong: Vec<GiongMay>,
}

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct KetQuaGiongDoc {
    pub duong: String,
    pub khung: u64,
    pub tan_so: u32,
}

#[derive(Deserialize)]
struct DauRaDanhSach {
    giong: Vec<GiongMay>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct DauRaTao {
    khung: u64,
    tan_so: u32,
}

/// Yêu cầu đã kiểm — thứ duy nhất được phép đi tới chỗ spawn.
#[derive(Debug, PartialEq)]
struct YeuCau {
    loi: String,
    giong: String,
    toc_do: f64,
    dich: PathBuf,
}

/// Mã giọng chỉ gồm `[A-Za-z0-9._-]` — đủ cho mọi mã `com.apple.…` đo được, và không mang được một
/// dấu cách/ngoặc nào vào argv của kịch bản.
fn giong_hop_le(id: &str) -> bool {
    !id.is_empty() && id.len() <= 200 && id.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'.' || b == b'_' || b == b'-')
}

/// Đích hợp lệ: tuyệt đối, không `..`, tên `giong-doc-*.wav`.
fn dich_hop_le(dich: &Path) -> bool {
    if !dich.is_absolute() || dich.components().any(|c| matches!(c, Component::ParentDir)) {
        return false;
    }
    let Some(ten) = dich.file_name().and_then(|t| t.to_str()) else { return false };
    ten.starts_with("giong-doc-") && ten.ends_with(".wav") && !ten.ends_with(".dangtao.wav") && ten.len() > "giong-doc-.wav".len()
}

/// Kiểm THUẦN (§N-bis-1: mọi câu hỏi về thế giới là đối số). Lời rỗng/quá trần, mã giọng lạ, tốc độ
/// không phải số, đích ngoài khuôn ⇒ từ chối bằng MÃ để TS chọn câu.
fn kiem_yeu_cau(loi: &str, giong: &str, toc_do: f64, dich: &str) -> Result<YeuCau, String> {
    let loi = loi.trim();
    if loi.is_empty() {
        return Err("loi-rong".into());
    }
    let n = loi.chars().count();
    if n > TRAN_KY_TU {
        return Err(format!("loi-qua-dai:{n}"));
    }
    if !giong_hop_le(giong) {
        return Err("giong-khong-hop-le".into());
    }
    if !toc_do.is_finite() {
        return Err("toc-do-khong-hop-le".into());
    }
    let dich = PathBuf::from(dich);
    if !dich_hop_le(&dich) {
        return Err("dich-khong-hop-le".into());
    }
    Ok(YeuCau { loi: loi.to_string(), giong: giong.to_string(), toc_do: toc_do.clamp(TOC_DO_MIN, TOC_DO_MAX), dich })
}

/// `…/giong-doc-x.wav` → `…/giong-doc-x.dangtao.wav`. Đuôi `.wav` giữ ở cuối vì AVAudioFile chọn
/// khuôn file theo đuôi.
fn duong_tam(dich: &Path) -> PathBuf {
    let ten = dich.file_name().and_then(|t| t.to_str()).unwrap_or("giong-doc-x.wav");
    let goc = ten.strip_suffix(".wav").unwrap_or(ten);
    dich.with_file_name(format!("{goc}.dangtao.wav"))
}

/// Kết quả đọc phần đầu một WAV: chỗ hai ô cỡ và giá trị ĐÚNG của chúng.
#[derive(Debug, PartialEq)]
struct SuaWav {
    /// Giá trị đúng của ô cỡ RIFF (byte 4..8).
    riff: u32,
    /// Vị trí ô cỡ của khúc `data`.
    o_data: usize,
    data: u32,
    /// Hai ô đang sai (file chưa được `close`) — cần ghi lại.
    can_va: bool,
}

fn u32le(b: &[u8], o: usize) -> Option<u32> {
    b.get(o..o + 4).map(|x| u32::from_le_bytes([x[0], x[1], x[2], x[3]]))
}

/// THUẦN: đọc khúc RIFF trong `dau` (đoạn đầu file), đối chiếu với số khung kịch bản báo.
///
/// Vì sao có: trên macOS < 15 `AVAudioFile` không có `close`, JXA không nhả đối tượng khi gán null, nên
/// file ra mang ô cỡ RIFF/data của lúc MỞ (đo 24/09 khi chưa gọi `close`: RIFF 4 088, data 0). ffmpeg đọc
/// tới EOF nên vẫn phát; `<audio>` của webview và máy đo độ dài thì tin ô cỡ. Mẫu âm đã nằm trọn trên đĩa
/// (đo: cỡ file = 4 096 + khung × 3) — chỉ phần đầu nói sai, nên VÁ phần đầu là đủ.
fn sua_dau_wav(dau: &[u8], dai_file: u64, khung: u64) -> Result<SuaWav, String> {
    if dau.get(0..4) != Some(b"RIFF") || dau.get(8..12) != Some(b"WAVE") {
        return Err("wav-hong".into());
    }
    let mut o = 12usize;
    let mut can_khung: Option<u64> = None;
    loop {
        let id = dau.get(o..o + 4).ok_or("wav-hong")?;
        let n = u32le(dau, o + 4).ok_or("wav-hong")? as usize;
        if id == b"fmt " {
            let kenh = dau.get(o + 10..o + 12).map(|x| u16::from_le_bytes([x[0], x[1]])).ok_or("wav-hong")?;
            let bit = dau.get(o + 22..o + 24).map(|x| u16::from_le_bytes([x[0], x[1]])).ok_or("wav-hong")?;
            can_khung = Some(u64::from(kenh) * u64::from(bit) / 8);
        }
        if id == b"data" {
            let khoi = can_khung.filter(|k| *k > 0).ok_or("wav-hong")?;
            let dau_du_lieu = (o + 8) as u64;
            let co = dai_file.checked_sub(dau_du_lieu).ok_or("wav-hong")?;
            let can = khung * khoi;
            if co < can {
                return Err("khong-ghi-du".into());
            }
            if co > can || dai_file > u64::from(u32::MAX) {
                return Err("wav-hong".into());
            }
            let riff = (dai_file - 8) as u32;
            let data = can as u32;
            let can_va = u32le(dau, 4) != Some(riff) || u32le(dau, o + 4) != Some(data);
            return Ok(SuaWav { riff, o_data: o + 4, data, can_va });
        }
        o = o.checked_add(8 + n + (n & 1)).ok_or("wav-hong")?;
    }
}

/// Đọc đầu file, vá hai ô cỡ nếu sai. Mẫu âm không bị đụng.
fn va_dau_wav(tep: &Path, khung: u64) -> Result<(), String> {
    use std::io::{Seek, SeekFrom};
    let mut f = std::fs::OpenOptions::new().read(true).write(true).open(tep).map_err(|e| format!("khong-ghi-duoc: {e}"))?;
    let dai = f.metadata().map_err(|e| format!("khong-ghi-duoc: {e}"))?.len();
    let mut dau = vec![0u8; dai.min(65_536) as usize];
    f.read_exact(&mut dau).map_err(|e| format!("khong-ghi-duoc: {e}"))?;
    let sua = sua_dau_wav(&dau, dai, khung)?;
    if sua.can_va {
        let ghi = |f: &mut std::fs::File, o: u64, v: u32| -> std::io::Result<()> {
            f.seek(SeekFrom::Start(o))?;
            f.write_all(&v.to_le_bytes())
        };
        ghi(&mut f, 4, sua.riff).and_then(|_| ghi(&mut f, sua.o_data as u64, sua.data)).map_err(|e| format!("khong-ghi-duoc: {e}"))?;
        f.sync_all().map_err(|e| format!("khong-ghi-duoc: {e}"))?;
    }
    Ok(())
}

/// Mã thoát của kịch bản → mã lỗi cho TS (bảng ở đầu `giong_doc.jxa.js`).
fn ma_loi(code: Option<i32>, stderr: &str) -> String {
    match code {
        Some(2) => "khong-co-giong".into(),
        Some(3) => "khong-co-khung".into(),
        Some(4) => "khong-ghi-duoc".into(),
        Some(5) => "loi-rong".into(),
        _ => {
            let cuoi = stderr.lines().rev().find(|d| !d.trim().is_empty()).unwrap_or("").trim();
            format!("bo-doc-hong: {}", cuoi.chars().take(300).collect::<String>())
        }
    }
}

fn doc_danh_sach(stdout: &str) -> Result<Vec<GiongMay>, String> {
    let ra: DauRaDanhSach = serde_json::from_str(stdout.trim()).map_err(|e| format!("bo-doc-hong: {e}"))?;
    Ok(ra.giong.into_iter().filter(|g| g.ngon_ngu.starts_with("vi") && giong_hop_le(&g.id)).collect())
}

fn doc_ket_qua(stdout: &str) -> Result<DauRaTao, String> {
    serde_json::from_str(stdout.trim()).map_err(|e| format!("bo-doc-hong: {e}"))
}

fn doc_het(r: Option<impl Read + Send + 'static>) -> std::thread::JoinHandle<String> {
    std::thread::spawn(move || {
        let mut s = String::new();
        if let Some(mut r) = r {
            let _ = r.read_to_string(&mut s);
        }
        s
    })
}

/// Hỏi danh sách giọng — việc NGẮN có hạn giờ. Vào sổ tiến trình trên đĩa như mọi con khác.
fn hoi_danh_sach_blocking() -> Result<Vec<GiongMay>, String> {
    let mut child = lenh_nhom(OSASCRIPT)
        .args(["-l", "JavaScript", "-e", JXA, "danh-sach"])
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("bo-doc-hong: {e}"))?;
    let _ve = crate::so_nhom::ghi(&child, "giong-doc", "");
    let out = doc_het(child.stdout.take());
    let err = doc_het(child.stderr.take());
    let han = Instant::now() + HAN_DANH_SACH;
    let status = loop {
        match child.try_wait() {
            Ok(Some(s)) => break s,
            Ok(None) if Instant::now() < han => std::thread::sleep(NHIP_KIEM),
            Ok(None) => {
                giet(&mut child);
                return Err("bo-doc-treo".into());
            }
            Err(e) => {
                giet(&mut child);
                return Err(format!("bo-doc-hong: {e}"));
            }
        }
    };
    let stdout = out.join().unwrap_or_default();
    let stderr = err.join().unwrap_or_default();
    if !status.success() {
        return Err(ma_loi(status.code(), &stderr));
    }
    doc_danh_sach(&stdout)
}

/// Danh sách giọng tiếng Việt của máy. Ngoài macOS: `hoTro: false` (không lỗi — nút nói lý do).
#[tauri::command]
pub async fn giong_doc_danh_sach() -> Result<DanhSachGiong, String> {
    if !cfg!(target_os = "macos") || !Path::new(OSASCRIPT).is_file() {
        return Ok(DanhSachGiong { ho_tro: false, giong: Vec::new() });
    }
    let giong = tauri::async_runtime::spawn_blocking(hoi_danh_sach_blocking)
        .await
        .map_err(|e| format!("bo-doc-hong: {e}"))??;
    Ok(DanhSachGiong { ho_tro: true, giong })
}

/// Thân chặn của `giong_doc_tao` — spawn, đưa lời qua STDIN, đợi, đổi tên. Nhận sổ làm đối số để
/// phép thử `#[ignore]` chạy được nó mà không cần `AppHandle`.
fn tao_blocking(so: &Running, task_id: &str, yc: &YeuCau) -> Result<KetQuaGiongDoc, String> {
    if let Some(cha) = yc.dich.parent() {
        std::fs::create_dir_all(cha).map_err(|e| format!("khong-ghi-duoc: {e}"))?;
    }
    let tam = duong_tam(&yc.dich);
    let _ = std::fs::remove_file(&tam);

    let toc = format!("{:.3}", yc.toc_do);
    let mut child: Child = lenh_nhom(OSASCRIPT)
        .args(["-l", "JavaScript", "-e", JXA, "tao", yc.giong.as_str(), toc.as_str()])
        .arg(&tam)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("bo-doc-hong: {e}"))?;
    let _ve = crate::so_nhom::ghi(&child, "giong-doc", &yc.dich.to_string_lossy());

    // Lời vào STDIN rồi ĐÓNG — kịch bản đọc tới EOF trước khi bắt đầu đọc thành tiếng. Trần 4 000 ký
    // tự ≈ 12 KB UTF-8, dưới bộ đệm ống 64 KB: ghi xong không cần đợi con đọc.
    if let Some(mut vao) = child.stdin.take() {
        let _ = vao.write_all(yc.loi.as_bytes());
    }
    let out = doc_het(child.stdout.take());
    let err = doc_het(child.stderr.take());

    if let Err(e) = so.dang_ky(task_id, child) {
        // Cú Huỷ tới trước — `dang_ky` đã giết và gặt con.
        let _ = out.join();
        let _ = err.join();
        let _ = std::fs::remove_file(&tam);
        return Err(e);
    }
    // Hai ống đóng khi con thoát (hoặc bị giết) — đọc hết rồi mới thu hồi, cùng nhịp `chay_va_theo_doi`.
    let stdout = out.join().unwrap_or_default();
    let stderr = err.join().unwrap_or_default();
    let status = match so.thu_hoi(task_id) {
        Ok(mut c) => c.wait().map_err(|e| format!("bo-doc-hong: {e}")),
        Err(e) => Err(e), // «Cancelled»: `cancel_cut` đã mang con đi giết
    };
    let status = match status {
        Ok(s) => s,
        Err(e) => {
            let _ = std::fs::remove_file(&tam);
            return Err(e);
        }
    };
    if !status.success() {
        let _ = std::fs::remove_file(&tam);
        return Err(ma_loi(status.code(), &stderr));
    }
    let kq = match doc_ket_qua(&stdout) {
        Ok(k) if k.khung > 0 && k.tan_so > 0 => k,
        Ok(_) => {
            let _ = std::fs::remove_file(&tam);
            return Err("khong-co-khung".into());
        }
        Err(e) => {
            let _ = std::fs::remove_file(&tam);
            return Err(e);
        }
    };
    let byte = std::fs::metadata(&tam).map(|m| m.len()).unwrap_or(0);
    if byte <= DAU_WAV_BYTE {
        let _ = std::fs::remove_file(&tam);
        return Err("khong-co-khung".into());
    }
    // Phần đầu phải nói ĐÚNG số mẫu trước khi file mang tên thật (xem `sua_dau_wav`).
    if let Err(e) = va_dau_wav(&tam, kq.khung) {
        let _ = std::fs::remove_file(&tam);
        return Err(e);
    }
    std::fs::rename(&tam, &yc.dich).map_err(|e| {
        let _ = std::fs::remove_file(&tam);
        format!("khong-ghi-duoc: {e}")
    })?;
    Ok(KetQuaGiongDoc { duong: yc.dich.to_string_lossy().into_owned(), khung: kq.khung, tan_so: kq.tan_so })
}

/// Đọc lời thành một FILE WAV MỚI ở `dich`. Huỷ bằng `cancel_cut(taskId)` — cùng sổ, cùng nút.
#[tauri::command]
pub async fn giong_doc_tao(
    running: State<'_, Running>,
    task_id: String,
    loi: String,
    giong: String,
    toc_do: f64,
    dich: String,
) -> Result<KetQuaGiongDoc, String> {
    if !cfg!(target_os = "macos") {
        return Err("khong-ho-tro".into());
    }
    let yc = kiem_yeu_cau(&loi, &giong, toc_do, &dich)?;
    let so = running.nhan_ban();
    // Dọn bia mộ ở ĐẦU lệnh (khuôn `run_cut`): một cú Huỷ tới sau dòng này vẫn giết được lượt này.
    so.xoa_mo(&task_id);
    tauri::async_runtime::spawn_blocking(move || tao_blocking(&so, &task_id, &yc))
        .await
        .map_err(|e| format!("bo-doc-hong: {e}"))?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn kiem_yeu_cau_tu_choi_bang_ma() {
        let d = "/tmp/du-an/giong-doc/giong-doc-xin-chao-0a1b2c3d.wav";
        assert_eq!(kiem_yeu_cau("   \n ", "a", 1.0, d).unwrap_err(), "loi-rong");
        let dai = "a".repeat(TRAN_KY_TU + 1);
        assert_eq!(kiem_yeu_cau(&dai, "a", 1.0, d).unwrap_err(), format!("loi-qua-dai:{}", TRAN_KY_TU + 1));
        // Đếm KÝ TỰ, không đếm byte: 4 000 chữ «ệ» (3 byte UTF-8 mỗi chữ) vẫn lọt.
        assert!(kiem_yeu_cau(&"ệ".repeat(TRAN_KY_TU), "a", 1.0, d).is_ok());
        for xau in ["", "a b", "a;rm", "a\"b", "$(x)", "vi/../x"] {
            assert_eq!(kiem_yeu_cau("x", xau, 1.0, d).unwrap_err(), "giong-khong-hop-le", "{xau}");
        }
        assert_eq!(kiem_yeu_cau("x", "a", f64::NAN, d).unwrap_err(), "toc-do-khong-hop-le");
        for xau in [
            "giong-doc-x.wav",                          // tương đối
            "/tmp/../etc/giong-doc-x.wav",              // có ..
            "/tmp/x.wav",                               // sai tên
            "/tmp/giong-doc-x.mp3",                     // sai đuôi
            "/tmp/giong-doc-x.dangtao.wav",             // đè lên file tạm
            "/tmp/giong-doc-.wav",                      // không có thân
        ] {
            assert_eq!(kiem_yeu_cau("x", "a", 1.0, xau).unwrap_err(), "dich-khong-hop-le", "{xau}");
        }
        let ok = kiem_yeu_cau("  Xin chào  ", "com.apple.voice.compact.vi-VN.Linh", 9.0, d).unwrap();
        assert_eq!(ok.loi, "Xin chào");
        assert_eq!(ok.toc_do, TOC_DO_MAX, "tốc độ bị kẹp");
        assert_eq!(kiem_yeu_cau("x", "a", 0.1, d).unwrap().toc_do, TOC_DO_MIN);
    }

    #[test]
    fn duong_tam_giu_duoi_wav_cung_thu_muc() {
        let d = Path::new("/a/b/giong-doc-x-12345678.wav");
        assert_eq!(duong_tam(d), PathBuf::from("/a/b/giong-doc-x-12345678.dangtao.wav"));
    }

    #[test]
    fn ma_loi_theo_ma_thoat() {
        assert_eq!(ma_loi(Some(2), ""), "khong-co-giong");
        assert_eq!(ma_loi(Some(3), ""), "khong-co-khung");
        assert_eq!(ma_loi(Some(4), ""), "khong-ghi-duoc");
        assert_eq!(ma_loi(Some(5), ""), "loi-rong");
        assert_eq!(ma_loi(Some(1), "dong 1\nexecution error: X\n\n"), "bo-doc-hong: execution error: X");
        assert_eq!(ma_loi(None, ""), "bo-doc-hong: ");
    }

    #[test]
    fn doc_danh_sach_loc_tieng_viet_va_ma_la() {
        let s = r#"{"giong":[
            {"id":"com.apple.voice.compact.vi-VN.Linh","ten":"Linh","ngonNgu":"vi-VN","chatLuong":1},
            {"id":"x y","ten":"Lạ","ngonNgu":"vi-VN","chatLuong":2},
            {"id":"com.apple.voice.compact.en-US.Samantha","ten":"Samantha","ngonNgu":"en-US","chatLuong":1}
        ],"tocDoChuan":0.5}"#;
        let ds = doc_danh_sach(s).unwrap();
        assert_eq!(ds.len(), 1);
        assert_eq!(ds[0].ten, "Linh");
        assert!(doc_danh_sach("khong phai json").unwrap_err().starts_with("bo-doc-hong"));
    }

    /// Dựng phần đầu WAV giống AVAudioFile (JUNK 28 byte + fmt 16 + FLLR đệm tới 4 096 + data).
    fn dau_gia(riff: u32, data: u32) -> Vec<u8> {
        let mut b = Vec::new();
        b.extend_from_slice(b"RIFF");
        b.extend_from_slice(&riff.to_le_bytes());
        b.extend_from_slice(b"WAVEJUNK");
        b.extend_from_slice(&28u32.to_le_bytes());
        b.extend_from_slice(&[0u8; 28]);
        b.extend_from_slice(b"fmt ");
        b.extend_from_slice(&16u32.to_le_bytes());
        b.extend_from_slice(&1u16.to_le_bytes()); // PCM
        b.extend_from_slice(&1u16.to_le_bytes()); // mono
        b.extend_from_slice(&48_000u32.to_le_bytes());
        b.extend_from_slice(&144_000u32.to_le_bytes());
        b.extend_from_slice(&3u16.to_le_bytes());
        b.extend_from_slice(&24u16.to_le_bytes());
        let fllr = 4096 - b.len() - 8 - 8;
        b.extend_from_slice(b"FLLR");
        b.extend_from_slice(&(fllr as u32).to_le_bytes());
        b.extend(std::iter::repeat(0u8).take(fllr));
        b.extend_from_slice(b"data");
        b.extend_from_slice(&data.to_le_bytes());
        assert_eq!(b.len(), 4096);
        b
    }

    /// Ca đo 24/09 (không `close`): RIFF 4 088, data 0 ⇒ phải vá thành đúng số mẫu; file đã đóng đúng
    /// ⇒ không đụng; thiếu mẫu ⇒ «khong-ghi-du»; không phải WAV ⇒ «wav-hong».
    #[test]
    fn sua_dau_wav_vi_ca_chua_close() {
        let khung = 1000u64;
        let dai = 4096 + khung * 3;
        let hong = dau_gia(4088, 0);
        let s = sua_dau_wav(&hong, dai, khung).unwrap();
        assert_eq!(s, SuaWav { riff: (dai - 8) as u32, o_data: 4092, data: 3000, can_va: true });
        let dung = dau_gia((dai - 8) as u32, 3000);
        assert!(!sua_dau_wav(&dung, dai, khung).unwrap().can_va, "file đã close: không vá");
        assert_eq!(sua_dau_wav(&hong, dai - 3, khung).unwrap_err(), "khong-ghi-du");
        assert_eq!(sua_dau_wav(&hong, dai + 3, khung).unwrap_err(), "wav-hong");
        assert_eq!(sua_dau_wav(b"RIFX\0\0\0\0WAVE", 12, 1).unwrap_err(), "wav-hong");
        assert_eq!(sua_dau_wav(&hong[..40], dai, khung).unwrap_err(), "wav-hong", "đầu cụt không làm hoảng");
    }

    /// Kịch bản nhúng phải còn đủ hai chế độ và bảng mã thoát mà `ma_loi` đọc — đổi một bên là lệch.
    #[test]
    fn kich_ban_nhung_du_hop_dong() {
        for can in ["'danh-sach'", "'tao'", "bao(2,", "bao(3,", "bao(4,", "bao(5,", "bao(64,", "docStdin()"] {
            assert!(JXA.contains(can), "giong_doc.jxa.js thiếu «{can}»");
        }
    }

    /// Chạy THẬT trên máy có giọng Linh: file ra đúng tên, không còn file tạm; Huỷ trước khi đăng ký
    /// ⇒ «Cancelled» và không có file nào. `cargo test giong_doc -- --ignored`.
    #[test]
    #[ignore = "chạy osascript thật — cần macOS có giọng Linh"]
    fn tao_that_tren_may() {
        let thu_muc = std::env::temp_dir().join(format!("sky-giong-doc-{}", std::process::id()));
        let dich = thu_muc.join("giong-doc-xin-chao-00000000.wav");
        let yc = kiem_yeu_cau("Xin chào, nghệ thuật chụp ảnh cưới.", "com.apple.voice.compact.vi-VN.Linh", 1.0, dich.to_str().unwrap()).unwrap();
        let so = Running::default();
        let kq = tao_blocking(&so, "t1", &yc).unwrap();
        assert!(kq.khung > 0 && kq.tan_so > 0);
        assert!(dich.is_file() && !duong_tam(&dich).exists());
        let b = std::fs::read(&dich).unwrap();
        let s = sua_dau_wav(&b, b.len() as u64, kq.khung).unwrap();
        assert!(!s.can_va, "file ra phải có phần đầu đúng số mẫu");
        // Dựng lại ĐÚNG ca đo được khi chưa `close` (RIFF 4 088, data 0) trên chính file thật, rồi vá:
        // phải ra trùng từng byte với file đã đóng đúng.
        let hong = thu_muc.join("giong-doc-hong-00000000.wav");
        let mut b2 = b.clone();
        b2[4..8].copy_from_slice(&4088u32.to_le_bytes());
        let o = s.o_data;
        b2[o..o + 4].copy_from_slice(&0u32.to_le_bytes());
        std::fs::write(&hong, &b2).unwrap();
        va_dau_wav(&hong, kq.khung).unwrap();
        assert_eq!(std::fs::read(&hong).unwrap(), b, "vá xong phải trùng file đóng đúng");

        let dich2 = thu_muc.join("giong-doc-huy-00000000.wav");
        let yc2 = kiem_yeu_cau("Xin chào", "com.apple.voice.compact.vi-VN.Linh", 1.0, dich2.to_str().unwrap()).unwrap();
        so.rut_de_huy("t2", None).unwrap(); // cú Huỷ tới TRƯỚC khi con kịp đăng ký
        assert_eq!(tao_blocking(&so, "t2", &yc2).unwrap_err(), "Cancelled");
        assert!(!dich2.exists() && !duong_tam(&dich2).exists());

        // Huỷ GIỮA CHỪNG, đúng đường `cancel_cut`: rút con khỏi sổ rồi giết nhóm ⇒ «Cancelled», không file nào.
        let dich3 = thu_muc.join("giong-doc-giua-chung-00000000.wav");
        let dai = "Người nghệ sĩ nhiếp ảnh ghi lại những khoảnh khắc ngọt ngào nhất của ngày cưới. ".repeat(30);
        let yc3 = kiem_yeu_cau(&dai, "com.apple.voice.compact.vi-VN.Linh", 1.0, dich3.to_str().unwrap()).unwrap();
        let so3 = so.nhan_ban();
        let luong = std::thread::spawn(move || tao_blocking(&so3, "t3", &yc3));
        let bat_dau = Instant::now();
        let con = loop {
            if let Some(c) = so.rut_de_huy("t3", None).unwrap() {
                break c;
            }
            // Chưa kịp đăng ký thì `rut_de_huy` đã cắm bia mộ — gỡ để vòng sau bắt được con thật.
            so.xoa_mo("t3");
            assert!(bat_dau.elapsed() < Duration::from_secs(10), "con không bao giờ vào sổ");
            std::thread::sleep(Duration::from_millis(20));
        };
        let mut con = con;
        std::thread::sleep(Duration::from_millis(200)); // cho nó ghi dở một ít
        giet(&mut con);
        assert_eq!(luong.join().unwrap().unwrap_err(), "Cancelled");
        assert!(!dich3.exists() && !duong_tam(&dich3).exists(), "huỷ giữa chừng không để lại file");
        let _ = std::fs::remove_dir_all(&thu_muc);
    }
}
