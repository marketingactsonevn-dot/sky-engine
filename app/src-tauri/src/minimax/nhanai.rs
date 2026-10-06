//! NHÃN AI TRONG METADATA của mọi video MiniMax H3 vừa sinh (HM-AI-18).
//!
//! VÌ SAO: quyết định 32g của Boss — «video AI từ ảnh khách: gắn nhãn AI trong metadata» — và
//! §A-10 of `docs/BAY-RETOUCH.md`: người xem phải biết thứ nào máy vẽ ra. Cầu
//! Retouch → MiniMax (HM-AI-18) đưa ẢNH KHÁCH đã chỉnh vào F2V; nhưng app KHÔNG phân biệt được
//! một file Boss tự chọn ở ô «Khung đầu» có phải ảnh khách hay không, nên luật chỉ đúng khi áp cho
//! MỌI lượt sinh của h3. Nhãn nói đúng sự thật với cả T2V: video nào h3 ra cũng là video AI.
//!
//! LÀM GÌ: sau `done`, TRƯỚC khi báo lên UI, ghép lại (remux) file MP4 bằng ffmpeg đóng kèm với
//! `-c copy` + hai thẻ container (`comment`, `description` — IPTC Digital Source Type
//! `trainedAlgorithmicMedia`, từ vựng chuẩn cho «media do mô hình học máy sinh ra»). KHÔNG mã hoá
//! lại: gói hình/tiếng trùng MD5 với file h3 ghi (đo 24/09 trên video h3 thật duy nhất trên máy,
//! 474 KB: 17 ms, MD5 gói trùng). Gate `check:minimax:khungdau` chạy lại đúng phép đo ấy.
//!
//! VÌ SAO KHÔNG GẮN LÚC h3 GHI: h3 (pin `8974cc0`) tự `posix_spawnp` ffmpeg với argv cứng
//! (`h3_ffmpeg.c:675`, không `-metadata`), còn cửa shim trong `sky-h3-bridge` là binary C đóng gói
//! — thêm cờ ở đó là dựng lại + ký lại sidecar cho đúng một thẻ. Ghép lại sau `done` rẻ hơn và
//! nằm trọn ở Rust.
//!
//! BA LUẬT:
//!   1. **Ghi `.part` cùng thư mục rồi ĐỔI TÊN đè** (cùng ổ ⇒ `rename` nguyên tử): UI/Finder không
//!      bao giờ thấy một MP4 dở. Tên `.part` bắt đầu bằng dấu chấm (ẩn trong Finder) + pid + số đếm.
//!   2. **Hỏng thì GIỮ NGUYÊN video của h3** và ghi nhật ký — một thẻ metadata không được phép làm
//!      mất lượt render 15 phút (§N-ter: «Nothing was saved» là ca hỏng đắt nhất của workspace này).
//!   3. **Chạy khi sổ job CÒN giữ lượt** (gọi từ `sink_su_kien` trước `*job = None`): suốt vài chục
//!      ms ghép lại, `is_generating()`/`dang_ban()` vẫn nói «đang ghi file» — cửa thoát app và luật
//!      một-lượt-một-lúc che luôn khoảnh này.

use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};

/// Thẻ `comment` — câu người đọc (Finder «Thông tin», ffprobe, trình phát).
pub const NHAN_AI_COMMENT: &str = "AI-generated video — MiniMax H3 on this Mac (SKY Engine)";
/// Thẻ `description` — thuật ngữ IPTC cho máy đọc (DigitalSourceType).
pub const NHAN_AI_DESCRIPTION: &str = "IPTC digital source type: trainedAlgorithmicMedia";

/// Bộ đếm cho tên `.part` — hai lượt ghép liền nhau không được ghi chung một file dở.
static DEM: AtomicU64 = AtomicU64::new(0);

/// Argv ghép lại + gắn nhãn. Đường ra đứng CUỐI. Ghim vào
/// `scripts/minimax/fixtures/nhan_ai_argv.json` › `argv` (cargo test dưới).
pub fn doi_so_nhan_ai(vao: &Path, ra: &Path) -> Vec<String> {
    vec![
        "-hide_banner".into(),
        "-nostdin".into(),
        "-loglevel".into(),
        "error".into(),
        "-i".into(),
        vao.to_string_lossy().into_owned(),
        "-map".into(),
        "0".into(),
        "-c".into(),
        "copy".into(),
        "-map_metadata".into(),
        "0".into(),
        "-metadata".into(),
        format!("comment={NHAN_AI_COMMENT}"),
        "-metadata".into(),
        format!("description={NHAN_AI_DESCRIPTION}"),
        "-movflags".into(),
        "+faststart".into(),
        "-f".into(),
        "mp4".into(),
        ra.to_string_lossy().into_owned(),
    ]
}

/// Đường `.part` ẩn, CÙNG thư mục với video (để `rename` là nguyên tử).
fn duong_part(video: &Path) -> Result<PathBuf, String> {
    let dir = video.parent().ok_or("video không có thư mục cha")?;
    let ten = video.file_name().ok_or("video không có tên")?.to_string_lossy();
    let n = DEM.fetch_add(1, Ordering::Relaxed);
    Ok(dir.join(format!(".{ten}.nhanai-{}-{n}.part", std::process::id())))
}

/// Gắn nhãn AI vào `video` tại chỗ (ghép lại → `.part` → đổi tên đè). `Err` = video GIỮ NGUYÊN.
pub fn gan_nhan_ai(ffmpeg: &Path, video: &Path) -> Result<(), String> {
    if !video.is_file() {
        return Err(format!("{} không có trên đĩa", video.display()));
    }
    let part = duong_part(video)?;
    let ket = crate::lenh::lenh(ffmpeg)
        .args(doi_so_nhan_ai(video, &part))
        .output()
        .map_err(|e| format!("không chạy được ffmpeg: {e}"));
    let ket = match ket {
        Ok(k) => k,
        Err(e) => {
            let _ = std::fs::remove_file(&part);
            return Err(e);
        }
    };
    let co_file = std::fs::metadata(&part).map(|m| m.len() > 0).unwrap_or(false);
    if !ket.status.success() || !co_file {
        let _ = std::fs::remove_file(&part);
        return Err(format!(
            "ffmpeg không ghép lại được: {}",
            String::from_utf8_lossy(&ket.stderr).trim()
        ));
    }
    std::fs::rename(&part, video).map_err(|e| {
        let _ = std::fs::remove_file(&part);
        format!("không đổi tên được bản đã gắn nhãn: {e}")
    })
}

/// Cửa gọi từ `sink_su_kien` khi lượt sinh `done`: không bao giờ hỏng lượt, chỉ ghi nhật ký.
pub(crate) fn gan_nhan_ai_sau_done(ffmpeg: Option<PathBuf>, video: &Path) {
    let t0 = std::time::Instant::now();
    let Some(ff) = ffmpeg else {
        super::nhatky::ghi("SYS ", "nhãn AI: BỎ QUA — không tìm thấy ffmpeg");
        return;
    };
    match gan_nhan_ai(&ff, video) {
        Ok(()) => super::nhatky::ghi(
            "SYS ",
            &format!("nhãn AI: ĐÃ GHI ({} ms)", t0.elapsed().as_millis()),
        ),
        Err(e) => super::nhatky::ghi("SYS ", &format!("nhãn AI: HỎNG, giữ nguyên video — {e}")),
    }
}

/// Chốt MỘT lượt sinh theo event kết cục của nó — thân của `sink_su_kien` (tách 26/09, TAY-A24).
/// Sân preview hết vai; `Done` ⇒ nhãn AI (HM-AI-18) cho MỌI lượt: hàm không nhận mode
/// hay ảnh vào nào, nên T2V · F2V (ảnh khách hay không) · Reference · hàng chờ · «Tiếp cảnh» cùng
/// được gắn. Kết cục khác ⇒ xoá output dở (bridge có thể đã chết trước khi tự dọn; xoá file vắng
/// là no-op). `ffmpeg` chỉ được hỏi ở nhánh `Done`.
pub(crate) fn chot_ket_cuc(
    preview_dir: &Path,
    output_path: &Path,
    ev: &super::protocol::BridgeEvent,
    ffmpeg: impl FnOnce() -> Option<PathBuf>,
) {
    let _ = std::fs::remove_dir_all(preview_dir);
    if matches!(ev, super::protocol::BridgeEvent::Done { .. }) {
        gan_nhan_ai_sau_done(ffmpeg(), output_path);
    } else {
        let _ = std::fs::remove_file(output_path);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A24 bằng event giả + ffmpeg thật: `Done` ⇒ video mang nhãn AI (lượt T2V không ảnh vào nào);
    /// `Error`/`Cancelled` ⇒ output dở bị xoá, KHÔNG ai hỏi ffmpeg; sân preview luôn được dọn.
    #[test]
    fn chot_ket_cuc_done_gan_nhan_con_lai_xoa() {
        use super::super::protocol::BridgeEvent;
        let (Some(ff), Some(fp)) = (crate::cut::find_binary("ffmpeg"), crate::cut::find_binary("ffprobe")) else {
            eprintln!("bỏ qua chot_ket_cuc_done_gan_nhan_con_lai_xoa: máy này không có ffmpeg/ffprobe");
            return;
        };
        let d = san("chot");
        let dung = |ten: &str| {
            let v = d.join(ten);
            let ok = crate::lenh::lenh(&ff)
                .args(["-hide_banner", "-loglevel", "error", "-f", "lavfi", "-i", "testsrc=size=64x48:rate=24:duration=0.3"])
                .args(["-c:v", "mpeg4"])
                .arg(&v)
                .status()
                .unwrap()
                .success();
            assert!(ok);
            let p = d.join(format!("preview-{ten}"));
            std::fs::create_dir_all(&p).unwrap();
            (v, p)
        };
        let (v, p) = dung("H3_t2v.mp4");
        let done = BridgeEvent::Done {
            request_id: "g1".into(),
            output_path: v.to_string_lossy().into_owned(),
            width: 64,
            height: 48,
            frames: 7,
            fps: 24,
            seed: 7,
        };
        chot_ket_cuc(&p, &v, &done, || Some(ff.clone()));
        let o = crate::lenh::lenh(&fp)
            .args(["-v", "error", "-show_entries", "format_tags=description", "-of", "json"])
            .arg(&v)
            .output()
            .unwrap();
        assert!(String::from_utf8_lossy(&o.stdout).contains(NHAN_AI_DESCRIPTION), "Done ⇒ nhãn AI");
        assert!(!p.exists(), "sân preview phải được dọn");
        for (ten, ev) in [
            ("H3_loi.mp4", BridgeEvent::Error { request_id: "g2".into(), code: "BRIDGE_DIED".into(), message: String::new() }),
            ("H3_huy.mp4", BridgeEvent::Cancelled { request_id: "g3".into() }),
        ] {
            let (v, p) = dung(ten);
            chot_ket_cuc(&p, &v, &ev, || panic!("kết cục không phải Done mà hỏi ffmpeg"));
            assert!(!v.exists() && !p.exists(), "{ten}: output dở + sân preview phải bị xoá");
        }
        let _ = std::fs::remove_dir_all(&d);
    }

    fn dien(mau: &[serde_json::Value], vao: &str, ra: &str) -> Vec<String> {
        mau.iter()
            .map(|v| v.as_str().expect("fixture chỉ chứa chuỗi"))
            .map(|s| s.replace("{vao}", vao).replace("{ra}", ra))
            .collect()
    }

    /// MỘT NGUỒN: argv Rust dựng == argv gate JS chạy trên file thật.
    #[test]
    fn doi_so_khop_fixture() {
        let fx: serde_json::Value =
            serde_json::from_str(include_str!("../../../scripts/minimax/fixtures/nhan_ai_argv.json"))
                .expect("fixture nhan_ai_argv.json đọc được");
        let v = "/Phim/H3 cảnh 1.mp4";
        let r = "/Phim/.H3 cảnh 1.mp4.nhanai-1-0.part";
        assert_eq!(doi_so_nhan_ai(Path::new(v), Path::new(r)), dien(fx["argv"].as_array().unwrap(), v, r));
        assert_eq!(fx["comment"].as_str(), Some(NHAN_AI_COMMENT));
        assert_eq!(fx["description"].as_str(), Some(NHAN_AI_DESCRIPTION));
        let a = doi_so_nhan_ai(Path::new(v), Path::new(r));
        assert_eq!(a.last().map(String::as_str), Some(r), "đường ra đứng cuối");
        // Không mã hoá lại: `-c copy` phải có mặt.
        assert!(a.windows(2).any(|w| w[0] == "-c" && w[1] == "copy"));
    }

    #[test]
    fn part_cung_thu_muc_va_an() {
        let p = duong_part(Path::new("/a/b/H3_x.mp4")).unwrap();
        assert_eq!(p.parent(), Some(Path::new("/a/b")));
        assert!(p.file_name().unwrap().to_string_lossy().starts_with(".H3_x.mp4.nhanai-"));
    }

    fn san(ten: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("sky-nhanai-test-{}-{ten}", std::process::id()));
        let _ = std::fs::remove_dir_all(&d);
        std::fs::create_dir_all(&d).unwrap();
        d
    }

    fn md5_goi(ffmpeg: &Path, video: &Path) -> String {
        let o = crate::lenh::lenh(ffmpeg)
            .args(["-v", "error", "-i"])
            .arg(video)
            .args(["-map", "0", "-c", "copy", "-f", "md5", "-"])
            .output()
            .expect("chạy được ffmpeg");
        String::from_utf8_lossy(&o.stdout).trim().to_string()
    }

    /// Chạy THẬT: thẻ đọc lại được, gói hình/tiếng trùng MD5, không để `.part` nào.
    #[test]
    fn gan_that_giu_goi_va_co_the() {
        let (Some(ff), Some(fp)) = (crate::cut::find_binary("ffmpeg"), crate::cut::find_binary("ffprobe")) else {
            eprintln!("bỏ qua gan_that_giu_goi_va_co_the: máy này không có ffmpeg/ffprobe");
            return;
        };
        let d = san("that");
        let v = d.join("H3_thu.mp4");
        let ok = crate::lenh::lenh(&ff)
            .args(["-hide_banner", "-loglevel", "error", "-f", "lavfi", "-i", "testsrc=size=160x96:rate=24:duration=1"])
            .args(["-f", "lavfi", "-i", "sine=frequency=440:duration=1"])
            .args(["-c:v", "mpeg4", "-c:a", "aac", "-shortest"])
            .arg(&v)
            .status()
            .expect("dựng được clip thử")
            .success();
        assert!(ok, "dựng clip thử");
        let truoc = md5_goi(&ff, &v);
        gan_nhan_ai(&ff, &v).expect("gắn nhãn được");
        assert_eq!(md5_goi(&ff, &v), truoc, "gói hình/tiếng phải trùng MD5 — chỉ metadata đổi");
        let o = crate::lenh::lenh(&fp)
            .args(["-v", "error", "-show_entries", "format_tags=comment,description", "-of", "json"])
            .arg(&v)
            .output()
            .unwrap();
        let s = String::from_utf8_lossy(&o.stdout);
        assert!(s.contains(NHAN_AI_COMMENT), "thẻ comment đọc lại được: {s}");
        assert!(s.contains(NHAN_AI_DESCRIPTION), "thẻ description đọc lại được: {s}");
        let con_part = std::fs::read_dir(&d).unwrap().flatten()
            .any(|e| e.file_name().to_string_lossy().ends_with(".part"));
        assert!(!con_part, "không được để .part");
        let _ = std::fs::remove_dir_all(&d);
    }

    /// Hỏng thì video GIỮ NGUYÊN từng byte, không `.part` mồ côi.
    #[test]
    fn hong_thi_giu_nguyen() {
        let Some(ff) = crate::cut::find_binary("ffmpeg") else {
            eprintln!("bỏ qua hong_thi_giu_nguyen: máy này không có ffmpeg");
            return;
        };
        let d = san("hong");
        let v = d.join("H3_hong.mp4");
        std::fs::write(&v, b"khong phai mp4").unwrap();
        assert!(gan_nhan_ai(&ff, &v).is_err());
        assert_eq!(std::fs::read(&v).unwrap(), b"khong phai mp4");
        let con_part = std::fs::read_dir(&d).unwrap().flatten()
            .any(|e| e.file_name().to_string_lossy().ends_with(".part"));
        assert!(!con_part);
        assert!(gan_nhan_ai(&ff, &d.join("khong-co.mp4")).is_err(), "file vắng ⇒ Err, không panic");
        let _ = std::fs::remove_dir_all(&d);
    }
}
