//! MẶT NẠ + ĐỐI SỐ FFMPEG của lượt xoá. Hàm THUẦN, có test — đây là chỗ chất lượng file ra
//! được quyết, và là chỗ một cờ sai không nổ mà chỉ ra một video hơi khác.
//!
//! ══════════════════════════════════════════════════════════════════════════════════════════
//! VÌ SAO `removelogo` CHỨ KHÔNG PHẢI `delogo` — ĐO 28/08, KHÔNG PHẢI SỞ THÍCH
//! ══════════════════════════════════════════════════════════════════════════════════════════
//!
//! Bộ lọc ai cũng nhắc cho việc này là `delogo=x:y:w:h`. **Bản ffmpeg mà app ĐÓNG GÓI hồi 28/08
//! không có nó** (31/08 đã đổi — xem ⚠ cuối đoạn). Đo thẳng trên sidecar hôm ấy:
//!
//! ```text
//! src-tauri/binaries/ffmpeg-aarch64-apple-darwin -filters | grep delogo   → KHÔNG CÓ
//! .../ffmpeg -version → configure có `--enable-version3`, KHÔNG có `--enable-gpl`
//! ```
//!
//! ⚠ HÀNG RÀO ```text Ở TRÊN LÀ BẮT BUỘC, không phải trang trí — và nó đã tốn một lượt gate đỏ.
//! Một khối THỤT BỐN DẤU CÁCH sau một dòng trống trong `//!` là **một doctest Rust** dưới mắt
//! rustdoc: nó đem hai dòng shell trên đi biên dịch như mã Rust và `cargo test` đỏ ở
//! «Doc-tests», dù `cargo test --lib` xanh sạch. Bẫy này chỉ lộ ra khi chạy `cargo test` TRỌN
//! (mũi RÁP 28/08 chiều bắt được). Viết khối lệnh/số đo trong doc thì fence `text`, đừng thụt.
//! `vf_delogo.c` là mã GPL; bản build LGPL/version3 của ta hồi ấy không chở nó. Bản Homebrew trên máy
//! dev thì CÓ (nó là build GPL) — nghĩa là nếu viết theo `delogo`, mọi thứ chạy ngon trong lúc
//! phát triển và chết ở đúng cái máy đã cài từ .dmg. Đây chính xác là vết xe «cái sai sẽ là cái
//! không ai chạy thường xuyên» mà `probe_source_blocking` được gom lại để tránh.
//! ⚠ ĐẢO CHIỀU 31/08: sidecar nay là bản GPL v3 đầy đủ và CÓ `delogo` — khối đo ở trên là hồ sơ
//! 28/08. Mã VẪN đi `removelogo` vì chất lượng, không vì thiếu bộ lọc: §L-9 của `docs/BAY-NATIVE.md`.
//!
//! `removelogo` thì CÓ trong cả hai bản (đã chạy thử ra file thật). Nó nhận một **mặt nạ PGM**
//! cùng khổ với video: pixel khác 0 là logo, và nó nội suy chỗ ấy từ các pixel NGOÀI mặt nạ.
//! Ba cái lợi kèm theo, không phải nước đôi:
//!   · NHIỀU watermark trong MỘT mặt nạ — không phải nối chuỗi n bộ lọc như `delogo`;
//!   · mặt nạ là file ta tự ghi bằng Rust (P5, vài chục dòng), không thêm một dependency nào;
//!   · hình dạng bất kỳ trong tương lai (không chỉ chữ nhật) mà hợp đồng không phải đổi.
//!
//! Đo sạch trên fixture (mandelbrot 1280×720 + hộp trắng@0.55, so với bản SẠCH cùng nguồn lavfi):
//!     |có watermark − sạch| trong vùng = 47,9…56,4     |đã xoá − sạch| = 1,4…8,3
//! tức còn 3–15% sai lệch cũ. Con số này được gate `check:cut:watermark` đo lại mỗi lượt chạy.
//!
//! ══════════════════════════════════════════════════════════════════════════════════════════
//! VÌ SAO PHẢI MÃ LẠI HÌNH (và tiếng thì KHÔNG)
//! ══════════════════════════════════════════════════════════════════════════════════════════
//! Removing a watermark edits every pixel of every frame — there is no `-c:v copy` path. But the
//! AUDIO STREAM is not touched by a single byte, so it goes straight through `-c:a copy`: the
//! original audio is preserved. Only when the audio codec does not fit in mp4 is it re-encoded to
//! aac.

use std::path::{Path, PathBuf};

use super::dovung::Vung;
use super::thamso::ThamSoXoa;

/// Bộ mã hình dùng cho file ra.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum BoMa {
    /// Đường MẶC ĐỊNH trên máy cài từ .dmg. Đo `-encoders` 28/08: ffmpeg đóng kèm KHÔNG có
    /// libx264, VideoToolbox là thứ duy nhất có mặt; bản GPL v3 từ 31/08 có cả hai và VideoToolbox
    /// vẫn thắng vì đứng TRƯỚC trong `tu_danh_sach`.
    VideoToolbox,
    /// Máy dùng ffmpeg trên PATH (Homebrew) — libx264 chất lượng cao hơn ở cùng dung lượng.
    X264,
    /// Lưới cuối: một ffmpeg không có cả hai. Chất lượng kém nhưng RA FILE, hơn là nổ.
    Mpeg4,
}

impl BoMa {
    /// Chọn theo danh sách `ffmpeg -encoders` đã đọc được. Hàm THUẦN để test được — phần đọc
    /// danh sách nằm ở `super::chon_bo_ma`.
    pub fn tu_danh_sach(liet_ke: &str) -> BoMa {
        let co = |ten: &str| {
            liet_ke.lines().any(|d| {
                let mut f = d.split_whitespace();
                matches!((f.next(), f.next()), (Some(_), Some(t)) if t == ten)
            })
        };
        // VideoToolbox đi TRƯỚC: trên máy Apple Silicon nó nhanh gấp 2,5 lần libx264 ở chất
        // lượng mắt không phân biệt được (con số của `hw_encoders` trong cut.rs), và nó là đường
        // người dùng thật đi trên bản đóng gói (tới 31/08 là bộ DUY NHẤT có mặt; bản GPL v3 nay có
        // cả libx264, nhưng thứ tự này giữ VideoToolbox thắng).
        if co("h264_videotoolbox") {
            BoMa::VideoToolbox
        } else if co("libx264") {
            BoMa::X264
        } else {
            BoMa::Mpeg4
        }
    }

    /// Tên bộ mã cho argv ffmpeg. `pub` từ 29/08: đường «Đẹp» (`lama.rs`) chuyển tên này cho
    /// script Python để pha encode cuối dùng ĐÚNG bộ mã mà đường «Nhanh» dùng — hai đường
    /// không được cho hai chất lượng khác nhau ở cùng một máy.
    pub fn ten(self) -> &'static str {
        match self {
            BoMa::VideoToolbox => "h264_videotoolbox",
            BoMa::X264 => "libx264",
            BoMa::Mpeg4 => "mpeg4",
        }
    }
}

/// Cách xử luồng tiếng.
///
/// Bản sao có chủ đích của `minimax::phongto::XuTieng` (cùng danh sách codec, cùng lý lẽ). Hai
/// bản vì mũi này thi công SONG SONG với một workflow đang sửa `minimax/*` — kéo `use` sang đó
/// là buộc hai mũi vào nhau ở đúng lúc không nên. Khi cả hai mũi đã hạ cánh thì gộp về một chỗ
/// (đúng khuôn `lenh.rs` 27/08 đã gộp ba bản `command()`), và cái test dưới cuối file này là
/// thứ giữ cho hai bản chưa gộp không kể hai chuyện khác nhau.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum XuTieng {
    /// Nguồn câm — `-an`.
    Khong,
    /// The codec fits in mp4 — COPIED AS IS, not one byte touched.
    Chep,
    /// Không chở được trong mp4 — mã sang aac 192k.
    MaLai,
}

pub fn xu_tieng(codec: Option<&str>, giu_tieng: bool) -> XuTieng {
    if !giu_tieng {
        return XuTieng::Khong;
    }
    match codec {
        None => XuTieng::Khong,
        Some("aac" | "mp3" | "alac") => XuTieng::Chep,
        Some(_) => XuTieng::MaLai,
    }
}

/// Ghi MẶT NẠ PGM nhị phân (P5) cho `removelogo`: khổ ĐÚNG bằng khổ video, các vùng là 255,
/// còn lại 0.
///
/// Vì sao P5 chứ không P2 (ASCII): một mặt nạ 3840×2160 ở P2 là ~30 MB chữ số phải ghi và phải
/// parse; P5 là đúng 8,3 MB byte thô, ghi một phát.
///
/// Trả về số pixel đã bật — 0 nghĩa là mặt nạ rỗng, và người gọi PHẢI coi đó là lỗi thay vì
/// chạy một lượt mã lại 3 phút không xoá gì.
pub fn viet_mat_na(duong: &Path, w: u32, h: u32, vung: &[Vung]) -> Result<u64, String> {
    if w == 0 || h == 0 {
        return Err("Cannot build a watermark mask for a zero-sized video.".into());
    }
    let (wu, hu) = (w as usize, h as usize);
    let mut px = vec![0u8; wu * hu];
    let mut bat: u64 = 0;
    for v in vung {
        let x1 = (v.x.saturating_add(v.w)).min(w) as usize;
        let y1 = (v.y.saturating_add(v.h)).min(h) as usize;
        let x0 = (v.x as usize).min(x1);
        let y0 = (v.y as usize).min(y1);
        for y in y0..y1 {
            let hang = y * wu;
            for x in x0..x1 {
                if px[hang + x] == 0 {
                    bat += 1;
                }
                px[hang + x] = 255;
            }
        }
    }
    if bat == 0 {
        return Err("The watermark mask is empty — no region to remove.".into());
    }
    if let Some(cha) = duong.parent() {
        std::fs::create_dir_all(cha)
            .map_err(|e| format!("Could not create the mask folder {}: {e}", cha.display()))?;
    }
    let mut noi_dung = format!("P5\n{w} {h}\n255\n").into_bytes();
    noi_dung.extend_from_slice(&px);
    std::fs::write(duong, &noi_dung)
        .map_err(|e| format!("Could not write the watermark mask {}: {e}", duong.display()))?;
    Ok(bat)
}

/// Thoát một CHUỖI GIÁ TRỊ trong đồ thị bộ lọc của ffmpeg.
///
/// Đường dẫn mặt nạ nằm trong `removelogo=filename=…`, và ffmpeg cắt đồ thị theo `:` `,` `;`
/// `[` `]`. Một thư mục tạm trên Windows là `C:\Users\…` — có `:` VÀ `\` ngay trong ba ký tự
/// đầu. Không thoát là đồ thị vỡ với một câu lỗi không liên quan gì tới watermark.
///
/// `\` phải đi TRƯỚC trong danh sách, nếu không nó thoát lại chính dấu thoát vừa thêm.
pub fn thoat_loc(s: &str) -> String {
    let mut ra = String::with_capacity(s.len() + 8);
    for c in s.chars() {
        if matches!(c, '\\' | '\'' | ':' | ',' | ';' | '[' | ']' | '=') {
            ra.push('\\');
        }
        ra.push(c);
    }
    ra
}

/// Chuỗi bộ lọc của lượt xoá + nhãn luồng ra (`None` = dùng `-vf`, không cần `-filter_complex`).
#[derive(Debug, Clone, PartialEq)]
pub struct ChuoiLoc {
    pub graph: String,
    /// `Some(nhãn)` khi đồ thị có nhánh (làm mượt) và phải `-map` tường minh.
    pub nhan_ra: Option<String>,
}

/// Dựng chuỗi bộ lọc.
///
/// `strength == 0` (mặc định) → CHỈ `removelogo`, một chuỗi thẳng đi qua `-vf`. Đó là đường đã
/// đo sạch 85–97% và là đường mà 99% lượt chạy sẽ đi.
///
/// `strength > 0` → thêm, CHO TỪNG VÙNG, một mảng `crop → gblur → overlay` trùm rộng hơn vùng
/// `feather_px` px. Vì sao không lặp `removelogo` cho «mạnh hơn»: `removelogo` nội suy từ các
/// pixel NGOÀI mặt nạ, nên lượt hai đọc đúng bấy nhiêu pixel biên và cho đúng bấy nhiêu kết
/// quả — một nút bấm không làm gì. Cái thật sự còn sót sau nội suy là nền phẳng lộ liễu giữa
/// một nền có hạt, và thứ chữa nó là làm mượt có kiểm soát.
pub fn chuoi_loc(mat_na: &Path, vung: &[Vung], w: u32, h: u32, ts: &ThamSoXoa) -> ChuoiLoc {
    let goc = format!("removelogo=filename={}", thoat_loc(&mat_na.to_string_lossy()));
    let sigma = ts.sigma();
    if sigma <= 0.0 || vung.is_empty() {
        return ChuoiLoc { graph: goc, nhan_ra: None };
    }

    let mut phan: Vec<String> = Vec::new();
    let mut hien_tai = "wmbase".to_string();
    phan.push(format!("[0:v]{goc}[{hien_tai}]"));
    for (i, v) in vung.iter().enumerate() {
        let Some(m) = v.no_va_kep(ts.feather_px, w, h) else { continue };
        let b = format!("wmb{i}");
        let p = format!("wmp{i}");
        let q = format!("wmq{i}");
        let o = format!("wmo{i}");
        phan.push(format!("[{hien_tai}]split=2[{b}][{p}]"));
        phan.push(format!(
            "[{p}]crop={}:{}:{}:{},gblur=sigma={sigma:.2}[{q}]",
            m.w, m.h, m.x, m.y
        ));
        phan.push(format!("[{b}][{q}]overlay=x={}:y={}[{o}]", m.x, m.y));
        hien_tai = o;
    }
    ChuoiLoc { graph: phan.join(";"), nhan_ra: Some(hien_tai) }
}

/// BỘ ĐỐI SỐ FFMPEG của MỘT lượt xoá. Đường ra đứng CUỐI — `cut::spawn_and_track` đọc phần tử
/// cuối làm output path (nó cần biết để tạo thư mục cha và để so «file có đổi không»).
///
/// Vì sao từng cờ:
///   `-nostdin`               ffmpeg không được cướp stdin của app.
///   `-loglevel error -stats` ĐÚNG bộ mà `buildCutArgs` đã chứng minh là có dòng `time=` — đó
///                            là nguồn DUY NHẤT của thanh tiến độ (xem `spawn_and_track`).
///   `-n`                     NEVER overwrite: Rust picks the output path and has made sure it
///                            does not exist; a collision here is abnormal.
///   `-c:a copy`              the original audio passes through unchanged — see `xu_tieng`.
///   `-pix_fmt yuv420p`       ra yuv444 thì QuickTime/Preview không mở.
///   `-movflags +faststart`   index lên đầu file — cùng quyết định đã đo của Fast Cut
///                            (`docs/BAY-FAST-CUT.md` §I-bis mục 13).
/// Chín tham số, và gom chúng vào một struct sẽ KHÔNG làm hàm này dễ hiểu hơn: cả chín đều là
/// dữ liệu độc lập của một lượt chạy (hai đường dẫn, mặt nạ, vùng, khổ, tham số, cách xử tiếng,
/// bộ mã), và một struct trung gian chỉ thêm một chỗ nữa để điền thiếu một trường. Cùng lẽ với
/// `#[allow]` ở `minimax/download.rs`.
#[allow(clippy::too_many_arguments)]
pub fn doi_so_xoa(
    nguon: &Path,
    ra: &Path,
    mat_na: &Path,
    vung: &[Vung],
    w: u32,
    h: u32,
    ts: &ThamSoXoa,
    tieng: XuTieng,
    ma: BoMa,
) -> Vec<String> {
    let loc = chuoi_loc(mat_na, vung, w, h, ts);
    let mut a: Vec<String> = vec![
        "-hide_banner".into(),
        "-nostdin".into(),
        "-loglevel".into(),
        "error".into(),
        "-stats".into(),
        "-n".into(),
        "-i".into(),
        nguon.to_string_lossy().into_owned(),
    ];
    match &loc.nhan_ra {
        None => {
            a.push("-vf".into());
            a.push(loc.graph.clone());
        }
        Some(nhan) => {
            a.push("-filter_complex".into());
            a.push(loc.graph.clone());
            a.push("-map".into());
            a.push(format!("[{nhan}]"));
            // Luồng tiếng KHÔNG đi qua đồ thị, nên phải map tay từ file vào. `?` để một nguồn
            // câm không làm cả lượt nổ vì «stream không tồn tại».
            if tieng != XuTieng::Khong {
                a.push("-map".into());
                a.push("0:a?".into());
            }
        }
    }
    a.push("-c:v".into());
    a.push(ma.ten().into());
    match ma {
        // VideoToolbox không có CRF — thang 1–100, CAO là tốt.
        BoMa::VideoToolbox => {
            a.push("-q:v".into());
            a.push(ts.quality.to_string());
        }
        // Đổi về CRF theo ĐÚNG phép của `ffmpegArgs.ts` (q = 100 − crf×1,4) để hai đường mã
        // trong app không cho hai chất lượng khác nhau ở cùng một con số trên thanh trượt.
        BoMa::X264 => {
            let crf = ((100.0 - f32::from(ts.quality)) / 1.4).round().clamp(0.0, 51.0) as u32;
            a.push("-crf".into());
            a.push(crf.to_string());
            a.push("-preset".into());
            a.push("medium".into());
        }
        BoMa::Mpeg4 => {
            // mpeg4 dùng thang qscale 1–31, THẤP là tốt — ngược chiều hai bộ trên.
            let q = ((100 - u32::from(ts.quality)) * 30 / 100 + 1).clamp(1, 31);
            a.push("-q:v".into());
            a.push(q.to_string());
        }
    }
    a.push("-pix_fmt".into());
    a.push("yuv420p".into());
    match tieng {
        XuTieng::Khong => a.push("-an".into()),
        XuTieng::Chep => {
            a.push("-c:a".into());
            a.push("copy".into());
        }
        XuTieng::MaLai => {
            a.push("-c:a".into());
            a.push("aac".into());
            a.push("-b:a".into());
            a.push("192k".into());
        }
    }
    a.push("-movflags".into());
    a.push("+faststart".into());
    a.push(ra.to_string_lossy().into_owned());
    a
}

/// Đường ra chưa va chạm cho một clip nguồn: `<tên gốc> - no watermark.mp4`, và nếu đã có thì
/// `… (2).mp4`, `… (3).mp4`…
///
/// Never overwrite by default, and keep output file names understandable.
/// Trần 999 lượt thử để một thư mục hỏng không thành vòng lặp vô hạn.
pub fn duong_ra_khong_va_cham(thu_muc: &Path, ten_nguon: &str) -> Result<PathBuf, String> {
    let goc = Path::new(ten_nguon)
        .file_stem()
        .map(|s| s.to_string_lossy().into_owned())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "clip".to_string());
    let dau = thu_muc.join(format!("{goc} - no watermark.mp4"));
    if !dau.exists() {
        return Ok(dau);
    }
    for i in 2..=999u32 {
        let p = thu_muc.join(format!("{goc} - no watermark ({i}).mp4"));
        if !p.exists() {
            return Ok(p);
        }
    }
    Err(format!("Too many cleaned copies of {goc} are already in that folder."))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn ts() -> ThamSoXoa {
        ThamSoXoa::default()
    }

    #[test]
    fn bo_ma_uu_tien_videotoolbox_roi_x264() {
        let ca_hai = " V....D h264_videotoolbox  VideoToolbox\n V..... libx264  H.264\n";
        assert_eq!(BoMa::tu_danh_sach(ca_hai), BoMa::VideoToolbox);
        assert_eq!(BoMa::tu_danh_sach(" V..... libx264  H.264\n"), BoMa::X264);
        assert_eq!(BoMa::tu_danh_sach(""), BoMa::Mpeg4);
        // Tên chỉ khớp khi là TRƯỜNG THỨ HAI — «libx264rgb» hay một dòng mô tả có chữ libx264
        // trong phần chữ không được tính (vết xe `hw_encoders_in`).
        assert_eq!(
            BoMa::tu_danh_sach(" V..... libx264rgb  H.264 rgb\n"),
            BoMa::Mpeg4,
            "libx264rgb KHÔNG phải libx264"
        );
    }

    #[test]
    fn xu_tieng_chon_dung_nhanh() {
        assert_eq!(xu_tieng(None, true), XuTieng::Khong);
        assert_eq!(xu_tieng(Some("aac"), true), XuTieng::Chep);
        assert_eq!(xu_tieng(Some("mp3"), true), XuTieng::Chep);
        assert_eq!(xu_tieng(Some("opus"), true), XuTieng::MaLai);
        assert_eq!(xu_tieng(Some("pcm_s16le"), true), XuTieng::MaLai);
        // Người dùng tắt tiếng ở Config Hub — mọi codec đều thành `-an`.
        assert_eq!(xu_tieng(Some("aac"), false), XuTieng::Khong);
    }

    /// Danh sách codec «chép thẳng được» ở đây phải TRÙNG với bản của `minimax::phongto` — hai
    /// bản chưa gộp thì ít nhất phải kể cùng một chuyện (xem chú thích ở `enum XuTieng`).
    #[test]
    fn danh_sach_codec_trung_ban_phong_to() {
        for c in ["aac", "mp3", "alac"] {
            assert_eq!(xu_tieng(Some(c), true), XuTieng::Chep, "{c} phải chép được");
            assert_eq!(
                crate::minimax::phongto::xu_tieng(Some(c)),
                crate::minimax::phongto::XuTieng::Chep,
                "{c}: hai bản XuTieng đã trôi khỏi nhau — gộp lại đi"
            );
        }
        for c in ["opus", "vorbis", "pcm_s16le"] {
            assert_eq!(xu_tieng(Some(c), true), XuTieng::MaLai, "{c} phải mã lại");
            assert_eq!(
                crate::minimax::phongto::xu_tieng(Some(c)),
                crate::minimax::phongto::XuTieng::MaLai,
                "{c}: hai bản XuTieng đã trôi khỏi nhau — gộp lại đi"
            );
        }
    }

    #[test]
    fn thoat_loc_lo_duong_windows_va_dau_hai_cham() {
        assert_eq!(thoat_loc("C:\\Users\\a\\m.pgm"), "C\\:\\\\Users\\\\a\\\\m.pgm");
        assert_eq!(thoat_loc("/tmp/a,b/m.pgm"), "/tmp/a\\,b/m.pgm");
        assert_eq!(thoat_loc("/tmp/[x]/m.pgm"), "/tmp/\\[x\\]/m.pgm");
        assert_eq!(thoat_loc("/tmp/a'b"), "/tmp/a\\'b");
        // Đường thường không bị đụng.
        assert_eq!(thoat_loc("/var/t/m.pgm"), "/var/t/m.pgm");
    }

    #[test]
    fn mat_na_ghi_dung_header_va_dung_o_pixel() {
        let san = std::env::temp_dir().join(format!("sky-wm-mask-test-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&san);
        let f = san.join("m.pgm");
        let bat = viet_mat_na(&f, 20, 10, &[Vung { x: 2, y: 3, w: 4, h: 2 }]).expect("ghi được");
        assert_eq!(bat, 8, "4×2 = 8 pixel");
        let b = std::fs::read(&f).expect("đọc lại được");
        assert!(b.starts_with(b"P5\n20 10\n255\n"), "header P5 sai");
        let than = &b[b"P5\n20 10\n255\n".len()..];
        assert_eq!(than.len(), 200);
        assert_eq!(than[3 * 20 + 2], 255, "trong vùng phải là 255");
        assert_eq!(than[3 * 20 + 6], 0, "ngoài vùng phải là 0");
        assert_eq!(than[0], 0);

        // HAI vùng trong MỘT mặt nạ — chồng lấn không đếm hai lần.
        let bat = viet_mat_na(
            &f,
            20,
            10,
            &[Vung { x: 0, y: 0, w: 4, h: 4 }, Vung { x: 2, y: 2, w: 4, h: 4 }],
        )
        .expect("ghi được");
        assert_eq!(bat, 16 + 16 - 4, "phần chồng chỉ đếm một lần");

        // Vùng tràn ra ngoài khung bị kẹp, không panic.
        let bat = viet_mat_na(&f, 20, 10, &[Vung { x: 18, y: 8, w: 999, h: 999 }]).expect("kẹp");
        assert_eq!(bat, 2 * 2);

        // Mặt nạ RỖNG là lỗi — không được chạy một lượt mã lại không xoá gì.
        assert!(viet_mat_na(&f, 20, 10, &[]).is_err());
        assert!(viet_mat_na(&f, 0, 10, &[Vung { x: 0, y: 0, w: 1, h: 1 }]).is_err());
        let _ = std::fs::remove_dir_all(&san);
    }

    #[test]
    fn chuoi_loc_mac_dinh_la_mot_chuoi_thang() {
        let l = chuoi_loc(Path::new("/t/m.pgm"), &[Vung { x: 1, y: 1, w: 4, h: 4 }], 100, 100, &ts());
        assert_eq!(l.graph, "removelogo=filename=/t/m.pgm");
        assert!(l.nhan_ra.is_none(), "mặc định KHÔNG cần -filter_complex");
    }

    #[test]
    fn chuoi_loc_co_cuong_do_them_mang_lam_muot_moi_vung() {
        let t = ThamSoXoa { strength: 50, feather_px: 6, ..ts() };
        let vung = [Vung { x: 20, y: 20, w: 30, h: 10 }, Vung { x: 60, y: 60, w: 10, h: 10 }];
        let l = chuoi_loc(Path::new("/t/m.pgm"), &vung, 100, 100, &t);
        let g = &l.graph;
        assert_eq!(l.nhan_ra.as_deref(), Some("wmo1"), "nhãn ra phải là mảng CUỐI: {g}");
        assert!(g.starts_with("[0:v]removelogo=filename=/t/m.pgm[wmbase]"), "{g}");
        // Mảng trùm RỘNG hơn vùng đúng feather_px và bị KẸP vào khung.
        assert!(g.contains("crop=42:22:14:14"), "vùng 1 nở 6 px mỗi phía: {g}");
        assert!(g.contains("overlay=x=14:y=14"), "{g}");
        assert!(g.contains("crop=22:22:54:54"), "vùng 2: {g}");
        assert!(g.contains("gblur=sigma=4.00"), "cường độ 50 → sigma 4: {g}");
        // Mỗi vùng đúng một bộ split/crop/overlay.
        assert_eq!(g.matches("split=2").count(), 2);
        assert_eq!(g.matches("overlay=").count(), 2);
    }

    #[test]
    fn doi_so_dung_khuon_va_duong_ra_dung_cuoi() {
        let a = doi_so_xoa(
            Path::new("/a/nguồn có dấu.mp4"),
            Path::new("/b/ra.mp4"),
            Path::new("/t/m.pgm"),
            &[Vung { x: 10, y: 10, w: 20, h: 20 }],
            1280,
            720,
            &ts(),
            XuTieng::Chep,
            BoMa::VideoToolbox,
        );
        assert_eq!(a.last().map(String::as_str), Some("/b/ra.mp4"), "spawn_and_track đọc phần tử CUỐI");
        let s = a.join(" ");
        assert!(s.contains("-stats"), "thiếu -stats là thanh tiến độ đứng im cả lượt: {s}");
        assert!(s.contains("-n "), "phải có -n (không bao giờ đè): {s}");
        assert!(s.contains("-vf removelogo=filename=/t/m.pgm"), "{s}");
        assert!(s.contains("-c:a copy"), "tiếng gốc phải đi NGUYÊN: {s}");
        assert!(s.contains("-c:v h264_videotoolbox -q:v 80"), "{s}");
        assert!(s.contains("-movflags +faststart"), "{s}");
        assert!(!s.contains("-filter_complex"), "mặc định không cần đồ thị nhánh: {s}");
        // Đường dẫn có dấu đi NGUYÊN một phần tử argv — không nối chuỗi, không thoát shell.
        assert!(a.contains(&"/a/nguồn có dấu.mp4".to_string()));
    }

    #[test]
    fn doi_so_nhanh_lam_muot_phai_map_ca_hinh_lan_tieng() {
        let t = ThamSoXoa { strength: 60, ..ts() };
        let a = doi_so_xoa(
            Path::new("/a/n.mp4"),
            Path::new("/b/ra.mp4"),
            Path::new("/t/m.pgm"),
            &[Vung { x: 10, y: 10, w: 20, h: 20 }],
            1280,
            720,
            &t,
            XuTieng::Chep,
            BoMa::VideoToolbox,
        );
        let s = a.join(" ");
        assert!(s.contains("-filter_complex"), "{s}");
        assert!(s.contains("-map [wmo0]"), "{s}");
        // KHÔNG map tiếng là mất tiếng — đúng cái bẫy của -filter_complex.
        assert!(s.contains("-map 0:a?"), "quên map tiếng khi dùng filter_complex: {s}");
        // Nguồn câm thì không map tiếng (tránh «stream không tồn tại»).
        let b = doi_so_xoa(
            Path::new("/a/n.mp4"),
            Path::new("/b/ra.mp4"),
            Path::new("/t/m.pgm"),
            &[Vung { x: 10, y: 10, w: 20, h: 20 }],
            1280,
            720,
            &t,
            XuTieng::Khong,
            BoMa::VideoToolbox,
        );
        let s = b.join(" ");
        assert!(!s.contains("-map 0:a?"), "{s}");
        assert!(s.contains("-an"), "{s}");
    }

    #[test]
    fn chat_luong_doi_dung_cho_tung_bo_ma() {
        let mk = |ma, q| {
            doi_so_xoa(
                Path::new("/a/n.mp4"),
                Path::new("/b/r.mp4"),
                Path::new("/t/m.pgm"),
                &[Vung { x: 1, y: 1, w: 4, h: 4 }],
                640,
                360,
                &ThamSoXoa { quality: q, ..ts() },
                XuTieng::Chep,
                ma,
            )
            .join(" ")
        };
        assert!(mk(BoMa::VideoToolbox, 80).contains("-q:v 80"));
        // 100 − 80 = 20 ÷ 1,4 = 14,28 → 14 (đúng phép của ffmpegArgs.ts).
        assert!(mk(BoMa::X264, 80).contains("-crf 14"), "{}", mk(BoMa::X264, 80));
        assert!(mk(BoMa::X264, 100).contains("-crf 0"));
        // mpeg4 ngược chiều: chất lượng cao → qscale THẤP.
        let a = mk(BoMa::Mpeg4, 100);
        let b = mk(BoMa::Mpeg4, 1);
        assert!(a.contains("-q:v 1"), "{a}");
        assert!(b.contains("-q:v 30") || b.contains("-q:v 31"), "{b}");
    }

    #[test]
    fn duong_ra_tranh_va_cham() {
        let san = std::env::temp_dir().join(format!("sky-wm-out-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&san);
        std::fs::create_dir_all(&san).expect("tạo sân");
        let p1 = duong_ra_khong_va_cham(&san, "clip 01.mp4").expect("đường đầu");
        assert_eq!(p1.file_name().unwrap().to_string_lossy(), "clip 01 - no watermark.mp4");
        std::fs::write(&p1, b"x").expect("chiếm chỗ");
        let p2 = duong_ra_khong_va_cham(&san, "clip 01.mp4").expect("đường hai");
        assert_eq!(p2.file_name().unwrap().to_string_lossy(), "clip 01 - no watermark (2).mp4");
        assert_ne!(p1, p2, "KHÔNG được trả lại đường đang có file — đó là ghi đè");
        // Tên nguồn quái đản không làm nổ.
        let p = duong_ra_khong_va_cham(&san, "").expect("tên rỗng vẫn ra đường");
        assert!(p.to_string_lossy().contains("clip - no watermark"));
        let _ = std::fs::remove_dir_all(&san);
    }
}
