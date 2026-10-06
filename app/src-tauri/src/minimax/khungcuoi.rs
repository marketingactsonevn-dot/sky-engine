//! «TIẾP CẢNH» — trích KHUNG CUỐI THẬT của một video MiniMax làm khung đầu F2V cho lượt kế
//! (HM-AI-01).
//!
//! Tham khảo Pixelle-Video (Apache-2.0) `pixelle_video/pipelines/asset_based.py:710-738` (ý
//! tưởng: khung cuối cảnh N là ảnh đầu cảnh N+1) và `:963-1030` (cách lấy khung). Ý tưởng giữ,
//! ARGV VIẾT LẠI — vì argv của Pixelle KHÔNG lấy khung cuối:
//!
//! ══════════════════════════════════════════════════════════════════════════════════════════
//! `-sseof -0.15 … -frames:v 1` LẤY KHUNG ĐẦU TIÊN CÓ pts ≥ dur − 0,15 s, KHÔNG PHẢI KHUNG CUỐI
//! ══════════════════════════════════════════════════════════════════════════════════════════
//! Đo 24/09 bằng ffmpeg đóng kèm (8.1.2) trên video h3 THẬT duy nhất có trên máy
//! (`H3_2026-08-29_215130_01872a.mp4`, 960×960, 124 khung, 24 fps, luồng tiếng dài hơn hình
//! 8 ms): argv Pixelle ra đúng khung **n = 121 (thứ ba tính từ cuối)**, PSNR với khung N−1 =
//! 36,9 dB. Trên bốn clip tổng hợp cùng bộ mã với h3 (libx264 fast crf 18): 15,9–19,9 dB.
//! Argv dưới đây: **∞ dB (trùng từng điểm ảnh) trên cả năm**. Gate `check:minimax:khungcuoi`
//! chạy lại đúng phép đo ấy mỗi lượt, kèm argv Pixelle làm đối chứng đỏ.
//!
//! VÌ SAO ĐÚNG: `-sseof -0.5` lùi 0,5 s trước EOF, giải mã tới hết; `-f image2 -update 1` ghi ĐÈ
//! một file duy nhất với mỗi khung ⇒ thứ còn lại trên đĩa là khung giải mã CUỐI CÙNG. Không có
//! `-frames:v 1` — chính nó là thứ dừng ở khung đầu tiên. `-f image2 -c:v png` phải nói tường
//! minh vì đuôi `.part` làm ffmpeg không tự chọn được muxer.
//!
//! ĐƯỜNG DỰ PHÒNG khi đường chính ra RỖNG (đo được trên một MPEG-TS có B-frame: `-sseof` thoát 0
//! mà không ghi file nào). Đặc tả gợi ý `-ss max(dur − 0,5, 0)` ĐẶT TRƯỚC `-i`; đo trên chính file
//! ấy thì `-ss` trước `-i` cũng thoát 0 và RỖNG (seek đầu vào hỏng cùng cách với `-sseof`). Đặt
//! `-ss` SAU `-i` (seek phía ĐẦU RA: giải mã từ đầu, bỏ khung trước mốc) thì ra ∞ dB. Giá: giải mã
//! trọn file — clip MiniMax dài ≤ 10 s, đo 124 khung 1344×768: 83 ms, ngang đường chính.
//! Không đo được thời lượng ⇒ mốc 0 ⇒ giải mã hết, khung cuối vẫn thắng nhờ `-update 1`.
//!
//! CHẠY QUA `cut::spawn_and_track` như lượt phóng to (không spawn trần): vòng đọc stderr, dọn file
//! cụt, «thoát 0 chưa chứng minh có file» đều đã có phép thử ở đó. Việc chỉ ~80 ms nên KHÔNG vào
//! sổ job của `MiniMaxRuntime` và không có nút huỷ; ffmpeg tự thoát khi hết 0,5 s hình.
//!
//! FILE RA nằm ở sân tạm `$TMPDIR/sky-h3-khungcuoi/` — cùng lệ ảnh xem trước `sky-h3-preview`:
//! không phải sản phẩm giao khách, không được lẫn vào thư mục xuất. Ghi `.<số>.png.part` rồi
//! ĐỔI TÊN — ô «Khung đầu» không bao giờ thấy một PNG dở.

use std::path::{Path, PathBuf};
use std::process::Child;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};

use super::types::LoiModel;

/// Lùi bao nhiêu giây trước EOF — đủ chứa ≥ 1 GOP ngắn ở 24 fps; khung trước mốc bị bỏ nên số
/// này chỉ đổi GIÁ giải mã, không đổi kết quả.
pub const LUI_GIAY: f64 = 0.5;

/// Bộ đếm cho tên `.part` — hai cú bấm liền nhau trên cùng một video không được ghi chung một file dở.
static DEM: AtomicU64 = AtomicU64::new(0);

/// Argv ĐƯỜNG CHÍNH. Đường ra đứng CUỐI (`spawn_and_track` đọc phần tử cuối làm output).
/// Ghim vào `scripts/minimax/fixtures/khung_cuoi_argv.json` › `chinh` (cargo test dưới).
pub fn doi_so_khung_cuoi(video: &Path, ra: &Path) -> Vec<String> {
    vec![
        "-hide_banner".into(),
        "-nostdin".into(),
        "-loglevel".into(),
        "error".into(),
        "-sseof".into(),
        format!("-{LUI_GIAY}"),
        "-i".into(),
        video.to_string_lossy().into_owned(),
        "-f".into(),
        "image2".into(),
        "-update".into(),
        "1".into(),
        "-c:v".into(),
        "png".into(),
        ra.to_string_lossy().into_owned(),
    ]
}

/// Argv ĐƯỜNG DỰ PHÒNG — `-ss` SAU `-i` (seek phía đầu ra, xem đầu file vì sao không đặt trước).
/// Ghim vào fixture › `duPhong`.
pub fn doi_so_khung_cuoi_du_phong(video: &Path, ra: &Path, tu_giay: f64) -> Vec<String> {
    vec![
        "-hide_banner".into(),
        "-nostdin".into(),
        "-loglevel".into(),
        "error".into(),
        "-i".into(),
        video.to_string_lossy().into_owned(),
        "-ss".into(),
        format!("{tu_giay:.3}"),
        "-f".into(),
        "image2".into(),
        "-update".into(),
        "1".into(),
        "-c:v".into(),
        "png".into(),
        ra.to_string_lossy().into_owned(),
    ]
}

/// Mốc bắt đầu của đường dự phòng: `max(dur − 0,5, 0)`; thời lượng 0 (không đo được) ⇒ 0.
pub fn moc_du_phong(duration_us: u64) -> f64 {
    (duration_us as f64 / 1_000_000.0 - LUI_GIAY).max(0.0)
}

/// Phần tên file an toàn từ tên video — chỉ chữ/số/`-`/`_`, tối đa 80 ký tự. Tên video do Rust
/// bốc (`H3_…`) nhưng lệnh nhận path từ JS, nên không tin nó.
pub fn ten_an_toan(video: &Path) -> String {
    let goc = video.file_stem().map(|s| s.to_string_lossy().into_owned()).unwrap_or_default();
    let sach: String = goc
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() || c == '-' || c == '_' { c } else { '_' })
        .take(80)
        .collect();
    if sach.is_empty() { "video".to_string() } else { sach }
}

/// Chạy MỘT bộ argv qua `spawn_and_track`. `Ok(byte)` chỉ khi ffmpeg thoát 0 VÀ file ra có mặt
/// (hàm chung đã kiểm «thoát 0 mà không ghi»).
fn chay(args: &[String]) -> Result<u64, String> {
    let o: Arc<Mutex<Option<Child>>> = Arc::new(Mutex::new(None));
    let o_dang_ky = Arc::clone(&o);
    let o_lay_lai = Arc::clone(&o);
    crate::cut::spawn_and_track(
        args,
        |_, _| {},
        move |child| {
            *o_dang_ky.lock().map_err(|_| "internal lock error".to_string())? = Some(child);
            Ok(())
        },
        move || {
            o_lay_lai
                .lock()
                .map_err(|_| "internal lock error".to_string())?
                .take()
                .ok_or_else(|| "Cancelled".to_string())
        },
    )
}

/// Trích khung cuối của `video` vào thư mục `san`. Trả đường PNG cuối cùng (đã đổi tên).
/// Tách khỏi lệnh IPC để cargo test chạy được trên file thật mà không cần `AppHandle`.
pub fn trich_khung_cuoi(video: &Path, san: &Path) -> Result<PathBuf, String> {
    std::fs::create_dir_all(san).map_err(|e| format!("không tạo được sân tạm {}: {e}", san.display()))?;
    let ten = ten_an_toan(video);
    let so = DEM.fetch_add(1, Ordering::SeqCst);
    let dich = san.join(format!("khungcuoi-{ten}.png"));
    let part = san.join(format!("khungcuoi-{ten}.{}-{so}.png.part", std::process::id()));
    // `.part` sót của một lần chết giữa chừng: xoá trước, để `spawn_and_track` không so nhầm
    // «file cũ» và để ffmpeg (không `-y`) không từ chối ghi.
    let _ = std::fs::remove_file(&part);

    let chinh = chay(&doi_so_khung_cuoi(video, &part));
    let ket_qua = match chinh {
        Ok(byte) if byte > 0 => Ok(byte),
        loi_chinh => {
            // Đường chính ra RỖNG hoặc hỏng ⇒ đường dự phòng. Thời lượng đo bằng ĐÚNG phép khám
            // nguồn của app (`probe_source_blocking` + `doc_anh_chup`), không ffprobe thứ hai.
            let _ = std::fs::remove_file(&part);
            let dur_us = crate::cut::probe_source_blocking(video.to_string_lossy().into_owned())
                .ok()
                .and_then(|json| super::phongto::doc_anh_chup(&json).ok())
                .map(|n| n.duration_us)
                .unwrap_or(0);
            match chay(&doi_so_khung_cuoi_du_phong(video, &part, moc_du_phong(dur_us))) {
                Ok(byte) if byte > 0 => Ok(byte),
                Ok(_) => Err("ffmpeg ghi ra một file rỗng".to_string()),
                Err(loi_du_phong) => Err(format!(
                    "đường chính: {} · đường dự phòng: {loi_du_phong}",
                    match loi_chinh {
                        Ok(_) => "file rỗng".to_string(),
                        Err(e) => e,
                    }
                )),
            }
        }
    };
    if let Err(e) = ket_qua {
        let _ = std::fs::remove_file(&part);
        return Err(e);
    }
    std::fs::rename(&part, &dich).map_err(|e| {
        let _ = std::fs::remove_file(&part);
        format!("không đổi tên được {}: {e}", part.display())
    })?;
    Ok(dich)
}

/// Sân tạm của nhánh này — cùng lệ `sky-h3-preview` của `minimax.rs`.
fn san_tam() -> PathBuf {
    std::env::temp_dir().join("sky-h3-khungcuoi")
}

/// Trích khung cuối THẬT của một video đã xong → đường PNG ở sân tạm. KHÔNG tự bấm sinh: phía
/// TS chỉ đặt PNG làm khung đầu F2V, Boss bấm Generate khi muốn.
///
/// `async` + `spawn_blocking`: ffmpeg là tiến trình con, không được chạy trên luồng webview
/// (bài học `probe_source` — lệnh đồng bộ làm đơ cả cửa sổ).
#[tauri::command]
pub async fn minimax_extract_last_frame(path: String) -> Result<String, LoiModel> {
    let video = PathBuf::from(&path);
    if !video.is_absolute() {
        return Err(LoiModel::moi("BAD_PATH", format!("'{path}' không phải đường tuyệt đối")));
    }
    if !video.is_file() {
        return Err(LoiModel::moi("SOURCE_NOT_FOUND", format!("{path} không còn trên đĩa")));
    }
    let png = tauri::async_runtime::spawn_blocking(move || trich_khung_cuoi(&video, &san_tam()))
        .await
        .map_err(|e| LoiModel::moi("IO_ERROR", format!("không chạy được ffmpeg: {e}")))?
        .map_err(|e| LoiModel::moi("EXTRACT_FAILED", e))?;
    Ok(png.to_string_lossy().into_owned())
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Điền chỗ trống của fixture — cùng phép gate JS làm.
    fn dien(mau: &[serde_json::Value], video: &str, ra: &str, tu: &str) -> Vec<String> {
        mau.iter()
            .map(|v| v.as_str().expect("fixture chỉ chứa chuỗi"))
            .map(|s| s.replace("{video}", video).replace("{ra}", ra).replace("{tu}", tu))
            .collect()
    }

    /// MỘT NGUỒN: argv Rust dựng == argv gate JS chạy trên file thật. Lệch một chữ là đỏ ở đây,
    /// trước khi kịp lệch giữa «đo được» và «app chạy».
    #[test]
    fn doi_so_khop_fixture() {
        let fx: serde_json::Value =
            serde_json::from_str(include_str!("../../../scripts/minimax/fixtures/khung_cuoi_argv.json"))
                .expect("fixture khung_cuoi_argv.json đọc được");
        let v = "/Phim/cảnh 1.mp4";
        let r = "/tmp/khungcuoi-x.png.part";
        assert_eq!(
            doi_so_khung_cuoi(Path::new(v), Path::new(r)),
            dien(fx["chinh"].as_array().unwrap(), v, r, "")
        );
        assert_eq!(
            doi_so_khung_cuoi_du_phong(Path::new(v), Path::new(r), 4.675),
            dien(fx["duPhong"].as_array().unwrap(), v, r, "4.675")
        );
        assert_eq!(fx["luiGiay"].as_f64(), Some(LUI_GIAY));
        // Đường ra đứng CUỐI ở cả hai — hợp đồng của `spawn_and_track`.
        assert_eq!(doi_so_khung_cuoi(Path::new(v), Path::new(r)).last().map(String::as_str), Some(r));
        // Không bao giờ `-frames:v 1`: chính nó là thứ dừng ở khung ĐẦU sau mốc (lỗi của Pixelle).
        assert!(!doi_so_khung_cuoi(Path::new(v), Path::new(r)).iter().any(|a| a == "-frames:v"));
    }

    #[test]
    fn moc_du_phong_kep_duoi_0() {
        assert_eq!(moc_du_phong(0), 0.0);
        assert_eq!(moc_du_phong(300_000), 0.0);
        assert!((moc_du_phong(5_175_000) - 4.675).abs() < 1e-9);
    }

    #[test]
    fn ten_an_toan_loc_ky_tu() {
        assert_eq!(ten_an_toan(Path::new("/a/H3_2026-08-29_215130_01872a.mp4")), "H3_2026-08-29_215130_01872a");
        assert_eq!(ten_an_toan(Path::new("/a/cảnh ../x.mp4")), "x");
        assert_eq!(ten_an_toan(Path::new("/a/cảnh 1.mp4")), "c_nh_1");
        assert_eq!(ten_an_toan(Path::new("/")), "video");
    }

    /// CHẠY THẬT trên clip 24 fps dựng bằng ffmpeg: PNG trích ra phải TRÙNG khung N−1 (select),
    /// và đường chính lẫn đường dự phòng đều qua đúng `spawn_and_track`. Không có ffmpeg ⇒ BỎ QUA
    /// CÓ NÓI RÕ (lệ `phong_to_chay_that…`).
    #[test]
    fn trich_that_trung_khung_cuoi() {
        let Some(ffmpeg) = crate::cut::find_binary("ffmpeg") else {
            eprintln!("bỏ qua trich_that_trung_khung_cuoi: máy này không có ffmpeg");
            return;
        };
        let san = std::env::temp_dir().join(format!("sky khung cuối {}", std::process::id()));
        let _ = std::fs::remove_dir_all(&san);
        std::fs::create_dir_all(&san).expect("tạo được sân test");
        let chay_ff = |args: &[&str]| {
            crate::lenh::lenh(&ffmpeg)
                .args(args)
                .stdin(std::process::Stdio::null())
                .stdout(std::process::Stdio::null())
                .stderr(std::process::Stdio::null())
                .status()
                .expect("chạy được ffmpeg")
                .success()
        };
        let nguon = san.join("cảnh có dấu.mp4");
        let nguon_s = nguon.to_string_lossy().into_owned();
        assert!(chay_ff(&[
            "-hide_banner", "-loglevel", "error", "-y",
            "-f", "lavfi", "-i", "testsrc2=size=320x240:rate=24",
            "-frames:v", "30", "-pix_fmt", "yuv420p", &nguon_s,
        ]));
        let ref_png = san.join("ref.png");
        assert!(chay_ff(&[
            "-hide_banner", "-loglevel", "error", "-y", "-i", &nguon_s,
            "-vf", "select=eq(n\\,29)", "-fps_mode", "passthrough", "-frames:v", "1",
            &ref_png.to_string_lossy(),
        ]));
        let ref_bytes = giai_ma_rgb(&ffmpeg, &ref_png);

        let png = trich_khung_cuoi(&nguon, &san.join("ra")).expect("trích được khung cuối");
        assert!(png.is_file() && png.extension().is_some_and(|e| e == "png"));
        assert_eq!(giai_ma_rgb(&ffmpeg, &png), ref_bytes, "PNG phải trùng khung N−1 từng byte RGB");
        // Không còn `.part` nào sót.
        let sot: Vec<_> = std::fs::read_dir(san.join("ra"))
            .unwrap()
            .filter_map(Result::ok)
            .filter(|e| e.file_name().to_string_lossy().ends_with(".part"))
            .collect();
        assert!(sot.is_empty(), "còn file .part sót");

        // Đường dự phòng chạy riêng (đo từ mốc 0 = giải mã hết) cũng ra đúng khung cuối.
        let part = san.join("dp.png.part");
        let byte = chay(&doi_so_khung_cuoi_du_phong(&nguon, &part, 0.0)).expect("dự phòng chạy được");
        assert!(byte > 0);
        assert_eq!(giai_ma_rgb(&ffmpeg, &part), ref_bytes);

        let _ = std::fs::remove_dir_all(&san);
    }

    /// Giải PNG về RGB thô để so từng byte (hai PNG cùng ảnh có thể khác byte nén).
    fn giai_ma_rgb(ffmpeg: &Path, png: &Path) -> Vec<u8> {
        let out = crate::lenh::lenh(ffmpeg)
            .args(["-hide_banner", "-loglevel", "error", "-f", "png_pipe", "-i"])
            .arg(png)
            .args(["-f", "rawvideo", "-pix_fmt", "rgb24", "-"])
            .stdin(std::process::Stdio::null())
            .output()
            .expect("giải mã được PNG");
        assert!(out.status.success() && !out.stdout.is_empty(), "không giải được {}", png.display());
        out.stdout
    }
}
