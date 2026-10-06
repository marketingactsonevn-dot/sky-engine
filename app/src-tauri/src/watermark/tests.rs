//! Bộ test của mũi xoá watermark.
//!
//! Chia làm hai nhóm và CỐ Ý để lộ ranh giới:
//!   · nhóm THUẦN — `doc_anh_chup`, `ten_an_toan`, máy trạng thái hàng đợi. Không đụng đĩa,
//!     chạy trong mili-giây, chạy được trên máy không có ffmpeg.
//!   · nhóm CHẠY THẬT — dựng một clip có watermark giả lập bằng chính ffmpeg sidecar rồi cho
//!     ĐƯỜNG SẢN XUẤT chạy trên nó: `do_mot_clip` → `dung_muc` → `chay_mot_muc`. Máy không có
//!     ffmpeg thì BỎ QUA CÓ NÓI RÕ, cùng lệ với `phongto::phong_to_chay_that`.
//!
//! ══════════════════════════════════════════════════════════════════════════════════════════
//! MỘT KHOÁ CHO CẢ NHÓM ĐỤNG SỔ — VÌ SAO
//! ══════════════════════════════════════════════════════════════════════════════════════════
//! Sổ hàng đợi là singleton TOÀN TIẾN TRÌNH (xem «SỔ HÀNG ĐỢI LÀ SINGLETON» ở đầu
//! `watermark.rs`), mà `cargo test` chạy các `#[test]` SONG SONG trong MỘT tiến trình. Hai test cùng nhét mục vào
//! một sổ là hai test cùng đọc rác của nhau — và cái tệ hơn là nó chỉ đỏ thỉnh thoảng. Mọi test
//! chạm sổ phải giữ `KHOA_SO` từ đầu tới cuối, và phải DỌN SỔ khi vào (không phải khi ra: một
//! test panic giữa chừng không chạy nổi phần dọn của chính nó).

use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::{Arc, Mutex, MutexGuard};

use super::*;
use crate::watermark::dovung::Vung;

static KHOA_SO: Mutex<()> = Mutex::new(());

/// Giữ khoá + dọn sổ. `PoisonError` được gỡ chứ không lan: một test trước panic trong khi giữ
/// khoá không được làm mọi test sau «failed to lock» — chúng vẫn phải chạy và tự nói mình đúng
/// hay sai.
fn muon_so() -> MutexGuard<'static, ()> {
    let g = KHOA_SO.lock().unwrap_or_else(|e| e.into_inner());
    let mut s = so().0.lock().unwrap_or_else(|e| e.into_inner());
    s.muc.clear();
    s.cancelled.clear();
    s.children.clear();
    s.closed = false;
    s.co_tho = false;
    g
}

fn muc_gia(id: &str, tt: TrangThai) -> Muc {
    Muc {
        clip_id: id.to_string(),
        nguon: PathBuf::from("/a/n.mp4"),
        ra: PathBuf::from("/b/r.mp4"),
        vung: vec![VungCoLyLich {
            vung: Vung { x: 1, y: 1, w: 10, h: 10 },
            confidence: 0.9,
            auto: true,
        }],
        xoa: ThamSoXoa::default(),
        duong_dep: None,
        trang_thai: tt,
        loi: None,
        bytes: 0,
        tong_us: 1_000_000,
        out_us: 0,
    }
}

fn nap(muc: Vec<Muc>) {
    let mut s = so().0.lock().unwrap_or_else(|e| e.into_inner());
    s.muc = muc;
}

fn trang_thai_cua(id: &str) -> Option<TrangThai> {
    let s = so().0.lock().unwrap_or_else(|e| e.into_inner());
    s.muc.iter().find(|m| m.clip_id == id).map(|m| m.trang_thai)
}

/// `watermark_cancel` là lệnh `async` (HM-KT-01 mũi 3) — phép thử đi qua ĐÚNG lệnh ấy,
/// chặn tới khi nó xong như lời `invoke` phía JS.
fn huy_dong_bo(clip_id: Option<String>) -> Result<(), String> {
    tauri::async_runtime::block_on(watermark_cancel(clip_id))
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   NHÓM THUẦN
   ══════════════════════════════════════════════════════════════════════════════════════════ */

#[test]
fn doc_anh_chup_lay_dung_luong_hinh() {
    let json = r#"{
        "streams":[
          {"codec_type":"audio","codec_name":"aac"},
          {"codec_type":"video","codec_name":"h264","width":1280,"height":720}
        ],
        "format":{"duration":"3.000000"}
    }"#;
    let a = doc_anh_chup(json).expect("JSON hợp lệ");
    assert_eq!((a.width, a.height), (1280, 720));
    assert_eq!(a.duration_us, 3_000_000);
    assert_eq!(a.audio_codec.as_deref(), Some("aac"));
}

#[test]
fn doc_anh_chup_bo_qua_anh_bia() {
    // mp4 có bìa: luồng video ĐẦU TIÊN là bìa 300×300. Lấy nhầm nó là dựng mặt nạ 300×300 cho
    // một video 1080p, và `removelogo` sẽ nói về mặt nạ chứ không nói về cái bìa.
    let json = r#"{
        "streams":[
          {"codec_type":"video","codec_name":"mjpeg","width":300,"height":300,
           "disposition":{"attached_pic":1}},
          {"codec_type":"video","codec_name":"h264","width":1920,"height":1080}
        ],
        "format":{"duration":"12.5"}
    }"#;
    let a = doc_anh_chup(json).expect("JSON hợp lệ");
    assert_eq!((a.width, a.height), (1920, 1080));
}

#[test]
fn doc_anh_chup_cac_ca_thieu() {
    // Không thời lượng → 0, và 0 là tín hiệu «thanh không xác định», KHÔNG phải lỗi.
    let a = doc_anh_chup(r#"{"streams":[{"codec_type":"video","width":64,"height":64}],"format":{}}"#)
        .expect("thiếu duration vẫn đọc được");
    assert_eq!(a.duration_us, 0);
    assert_eq!(a.audio_codec, None);
    // Chỉ có tiếng, hoặc khổ 0, hoặc không phải JSON → lỗi có câu.
    assert!(doc_anh_chup(r#"{"streams":[{"codec_type":"audio","codec_name":"aac"}]}"#).is_err());
    assert!(doc_anh_chup(r#"{"streams":[{"codec_type":"video","width":0,"height":0}]}"#).is_err());
    assert!(doc_anh_chup("khong phai json").is_err());
}

/// `clipId` tới TỪ JS và đi thẳng vào một tên file trong sân tạm. Phải không có đường nào ra
/// khỏi sân ấy.
#[test]
fn ten_an_toan_chan_duong_thoat_san() {
    assert_eq!(ten_an_toan("wm-1_a"), "wm-1_a");
    assert_eq!(ten_an_toan("../../etc/passwd"), "______etc_passwd");
    assert_eq!(ten_an_toan("a/b\\c"), "a_b_c");
    assert_eq!(ten_an_toan(""), "mask");
    assert_eq!(ten_an_toan("   "), "___");
    assert!(ten_an_toan(&"x".repeat(400)).len() <= 64);
    // Đường ghép ra PHẢI còn nằm trong sân — đây mới là điều thật sự cần đúng.
    for xau in ["../../../tmp/x", "/etc/hosts", "..", "a\0b"] {
        let p = san_mat_na().join(format!("{}.pgm", ten_an_toan(xau)));
        assert_eq!(p.parent(), Some(san_mat_na().as_path()), "{xau} thoát ra khỏi sân: {p:?}");
    }
}

/// MŨI FC-LUỒNG (29/08) — hậu tố bản sạch phải BÓC được, không phình qua các lượt xoá lặp.
/// Đối chứng chéo: hằng `HAU_TO_SACH` phải khớp đúng chuỗi mà `duong_ra_khong_va_cham` gắn —
/// hai bản trôi nhau là lượt hai ra tên «… - no watermark - no watermark».
#[test]
fn ten_goc_khong_hau_to_boc_dung_va_khop_doiso() {
    assert_eq!(ten_goc_khong_hau_to("a.mp4"), "a.mp4");
    assert_eq!(ten_goc_khong_hau_to("a - no watermark.mp4"), "a.mp4");
    assert_eq!(ten_goc_khong_hau_to("a - no watermark (2).mp4"), "a.mp4");
    // Hậu tố nằm GIỮA tên thật (người dùng tự đặt) thì KHÔNG được bóc.
    assert_eq!(ten_goc_khong_hau_to("a - no watermark b.mp4"), "a - no watermark b.mp4");
    // Tên chỉ gồm đúng hậu tố: giữ nguyên, không được ra tên rỗng.
    assert_eq!(ten_goc_khong_hau_to(" - no watermark.mp4"), " - no watermark.mp4");
    // Đối chứng với doiso: đường ra thật phải chứa đúng hằng này.
    let san = std::env::temp_dir().join(format!("wm-hau-to-{}", std::process::id()));
    std::fs::create_dir_all(&san).expect("mở sân");
    let ra = doiso::duong_ra_khong_va_cham(&san, "clip.mp4").expect("đường ra");
    let ten = ra.file_name().unwrap().to_string_lossy().into_owned();
    assert!(ten.contains(HAU_TO_SACH), "doiso đổi hậu tố mà hằng chưa theo: {ten}");
    assert_eq!(ten_goc_khong_hau_to(&ten), "clip.mp4");
    let _ = std::fs::remove_dir_all(&san);
}

/// MŨI FC-LUỒNG (29/08) — `staging: true` phải ghi vào SÂN XEM TRƯỚC của app, thắng cả
/// `output_dir` lẫn `output_path`; và lượt xoá thứ hai (nguồn đã là bản sạch) không phình tên.
#[test]
fn chot_duong_ra_staging_vao_san_va_khong_phinh_ten() {
    // Giữ khoá chung: test này và `discard_staged_chi_xoa_trong_san` cùng đụng MỘT sân
    // (`san_xem_truoc` là theo-pid, mà cargo test chạy song song trong MỘT tiến trình).
    let _g = muon_so();
    let yc = |staging: bool, dir: Option<&str>| YeuCauMuc {
        clip_id: None,
        source_path: "/videos/mascara-1.mp4".into(),
        output_path: None,
        output_dir: dir.map(str::to_string),
        regions: vec![],
        staging,
    };
    let nguon = Path::new("/videos/mascara-1.mp4");
    // «Thư mục của người dùng» dựng từ temp của HỆ — không nướng cứng một đường /Users kiểu
    // macOS vào test (luật check:windows: mã nguồn không được giả định hệ file Unix).
    let thu_muc_nguoi_dung = std::env::temp_dir().join(format!("wm-nguoi-dung-{}", std::process::id()));
    let dir_str = thu_muc_nguoi_dung.to_string_lossy().into_owned();

    let ra = chot_duong_ra(&yc(true, Some(&dir_str)), nguon).expect("đường staging");
    assert_eq!(ra.parent(), Some(san_xem_truoc().as_path()), "staging phải nằm TRONG sân app: {ra:?}");

    // KHÔNG staging thì hợp đồng cũ giữ nguyên từng chữ: đi vào output_dir.
    let cu = chot_duong_ra(&yc(false, Some(&dir_str)), nguon).expect("đường cũ");
    assert_eq!(cu.parent(), Some(thu_muc_nguoi_dung.as_path()), "{cu:?}");

    // Lượt hai: nguồn đã mang hậu tố (bản sạch của lượt một) — tên ra không được phình.
    let nguon2 = san_xem_truoc().join("mascara-1 - no watermark.mp4");
    let ra2 = chot_duong_ra(&yc(true, None), &nguon2).expect("đường lượt hai");
    let ten2 = ra2.file_name().unwrap().to_string_lossy().into_owned();
    assert!(
        !ten2.contains(" - no watermark - no watermark"),
        "tên phình hậu tố qua các lượt: {ten2}"
    );
    let _ = std::fs::remove_dir_all(san_xem_truoc());
}

/// MŨI FC-LUỒNG (29/08) — lệnh xoá file staging chỉ được đụng file NẰM TRONG sân.
/// Chiều «không xoá» quan trọng hơn chiều «xoá»: `paths` là chuỗi từ JS.
#[test]
fn discard_staged_chi_xoa_trong_san() {
    let _g = muon_so(); // cùng lý do với `chot_duong_ra_staging_vao_san_va_khong_phinh_ten`
    let san = san_xem_truoc();
    std::fs::create_dir_all(&san).expect("mở sân");
    let trong_san = san.join("sach.mp4");
    std::fs::write(&trong_san, b"x").expect("ghi file trong sân");

    let ngoai_san = std::env::temp_dir().join(format!("wm-ngoai-san-{}.mp4", std::process::id()));
    std::fs::write(&ngoai_san, b"x").expect("ghi file ngoài sân");
    // Đường lách bằng `..`: chuỗi TRỎ VÀO file ngoài sân nhưng mở đầu bằng sân.
    let lach = format!("{}/../{}", san.display(), ngoai_san.file_name().unwrap().to_string_lossy());

    let dem = watermark_discard_staged(vec![
        trong_san.to_string_lossy().into_owned(),
        ngoai_san.to_string_lossy().into_owned(),
        lach,
    ])
    .expect("lệnh chạy");

    assert_eq!(dem, 1, "chỉ đúng MỘT file (trong sân) được xoá");
    assert!(!trong_san.exists(), "file trong sân phải bị xoá");
    assert!(ngoai_san.exists(), "file NGOÀI sân không được đụng tới");
    let _ = std::fs::remove_file(&ngoai_san);
    let _ = std::fs::remove_dir_all(&san);
}

#[test]
fn hang_doi_boc_dung_thu_tu_va_danh_dau_running() {
    let _g = muon_so();
    nap(vec![
        muc_gia("a", TrangThai::Done),
        muc_gia("b", TrangThai::Pending),
        muc_gia("c", TrangThai::Pending),
    ]);
    let m = boc_muc().expect("phải bốc được b");
    assert_eq!(m.clip_id, "b");
    assert_eq!(trang_thai_cua("b"), Some(TrangThai::Running));
    let m = boc_muc().expect("phải bốc được c");
    assert_eq!(m.clip_id, "c");
    // Hết Pending.
    assert!(boc_muc().is_none());
}

#[test]
fn huy_muc_dang_cho_doi_thanh_cancelled_ngay() {
    let _g = muon_so();
    nap(vec![muc_gia("a", TrangThai::Pending), muc_gia("b", TrangThai::Pending)]);
    huy_dong_bo(Some("a".into())).expect("huỷ được");
    assert_eq!(trang_thai_cua("a"), Some(TrangThai::Cancelled));
    assert_eq!(trang_thai_cua("b"), Some(TrangThai::Pending), "chỉ huỷ đúng mục được chỉ");
    // Thợ không bốc mục đã huỷ nữa.
    assert_eq!(boc_muc().map(|m| m.clip_id), Some("b".to_string()));
}

#[test]
fn huy_ca_lo_cham_moi_muc_con_song() {
    let _g = muon_so();
    nap(vec![
        muc_gia("a", TrangThai::Done),
        muc_gia("b", TrangThai::Pending),
        muc_gia("c", TrangThai::Running),
        muc_gia("d", TrangThai::Failed),
    ]);
    huy_dong_bo(None).expect("huỷ cả lô");
    assert_eq!(trang_thai_cua("a"), Some(TrangThai::Done), "mục đã xong không được đổi");
    assert_eq!(trang_thai_cua("b"), Some(TrangThai::Cancelled));
    // Mục ĐANG CHẠY giữ nguyên Running: chỉ luồng chạy mới biết ffmpeg đã kịp ghi được gì, và
    // chỉ nó mới được chốt. Nhưng bia mộ phải đã có tên nó.
    assert_eq!(trang_thai_cua("c"), Some(TrangThai::Running));
    let s = so().0.lock().unwrap_or_else(|e| e.into_inner());
    assert!(s.cancelled.contains("c"), "mục đang chạy phải có bia mộ");
    assert!(!s.cancelled.contains("a"), "mục đã xong không cần bia mộ");
    assert!(!s.cancelled.contains("d"), "mục đã hỏng không cần bia mộ");
}

/// Bia mộ đặt TRƯỚC khi child kịp đăng ký thì `boc_muc` phải thấy — đây là khe µs mà sổ một
/// khoá sinh ra để bịt.
#[test]
fn bia_mo_den_som_thi_muc_khong_duoc_chay() {
    let _g = muon_so();
    nap(vec![muc_gia("a", TrangThai::Pending), muc_gia("b", TrangThai::Pending)]);
    {
        let mut s = so().0.lock().unwrap_or_else(|e| e.into_inner());
        s.cancelled.insert("a".to_string());
    }
    // Lượt bốc đầu gặp bia mộ của "a": đổi nó sang Cancelled và trả None (vòng ngoài gọi lại).
    assert!(boc_muc().is_none());
    assert_eq!(trang_thai_cua("a"), Some(TrangThai::Cancelled));
    assert_eq!(boc_muc().map(|m| m.clip_id), Some("b".to_string()));
}

#[test]
fn thu_lai_hoi_sinh_muc_hong_va_xoa_bia_mo() {
    let _g = muon_so();
    nap(vec![
        muc_gia("a", TrangThai::Failed),
        muc_gia("b", TrangThai::Done),
        muc_gia("c", TrangThai::Cancelled),
    ]);
    {
        let mut s = so().0.lock().unwrap_or_else(|e| e.into_inner());
        s.muc[0].loi = Some("nổ".into());
        s.cancelled.insert("c".to_string());
    }
    danh_dau_thu_lai(None).expect("thử lại được");
    assert_eq!(trang_thai_cua("a"), Some(TrangThai::Pending));
    assert_eq!(trang_thai_cua("b"), Some(TrangThai::Done), "mục đã xong KHÔNG chạy lại");
    assert_eq!(trang_thai_cua("c"), Some(TrangThai::Pending), "mục đã huỷ cũng thử lại được");
    let s = so().0.lock().unwrap_or_else(|e| e.into_inner());
    assert!(s.muc[0].loi.is_none(), "câu lỗi cũ phải xoá");
    assert!(
        s.cancelled.is_empty(),
        "bia mộ của lượt trước còn thì mục vừa hồi sinh bị giết oan lúc đăng ký"
    );
    drop(s);
    // Chỉ định đích danh thì chỉ mục ấy hồi sinh.
    nap(vec![muc_gia("x", TrangThai::Failed), muc_gia("y", TrangThai::Failed)]);
    danh_dau_thu_lai(Some(vec!["x".into()])).expect("thử lại một mục");
    assert_eq!(trang_thai_cua("x"), Some(TrangThai::Pending));
    assert_eq!(trang_thai_cua("y"), Some(TrangThai::Failed));
}

#[test]
fn don_hang_giu_lai_muc_con_song() {
    let _g = muon_so();
    nap(vec![
        muc_gia("a", TrangThai::Done),
        muc_gia("b", TrangThai::Running),
        muc_gia("c", TrangThai::Failed),
        muc_gia("d", TrangThai::Pending),
    ]);
    let ra = watermark_clear_finished().expect("dọn được");
    let con: Vec<&str> = ra.items.iter().map(|m| m.clip_id.as_str()).collect();
    assert_eq!(con, vec!["b", "d"], "xoá một hàng còn ffmpeg sống là mất đường huỷ nó");
}

#[test]
fn anh_chup_hang_doi_bay_du_truong_cho_ui() {
    let _g = muon_so();
    nap(vec![muc_gia("a", TrangThai::Running)]);
    let ra = watermark_queue_status().expect("chụp được");
    assert_eq!(ra.items.len(), 1);
    let m = &ra.items[0];
    assert_eq!(m.status, TrangThai::Running);
    assert_eq!(m.total_us, 1_000_000);
    assert_eq!(m.regions.len(), 1);
    assert!(m.regions[0].auto, "cờ auto/thủ-công phải đi suốt đường ống (spec §8.2)");
    // Sự kiện ra JSON đúng khuôn tagged mà TS sẽ switch trên đó.
    let j = serde_json::to_string(&SuKien::Progress {
        clip_id: "a".into(),
        out_us: 5,
        total_us: 10,
        speed: Some("2x".into()),
    })
    .expect("serialise được");
    assert!(j.contains("\"type\":\"progress\""), "{j}");
    assert!(j.contains("\"clipId\":\"a\""), "camelCase: {j}");
    let j = serde_json::to_string(&SuKien::Finished { done: 1, failed: 2, cancelled: 3 }).unwrap();
    assert!(j.contains("\"type\":\"finished\""), "{j}");
}

#[test]
fn chot_muc_khong_de_len_ca_da_huy() {
    let _g = muon_so();
    nap(vec![muc_gia("a", TrangThai::Cancelled)]);
    // `kill_all` đã đặt Cancelled; luồng chạy về sau KHÔNG được đè Failed lên.
    assert!(!chot_muc("a", TrangThai::Failed, Some("nổ".into()), 0));
    assert_eq!(trang_thai_cua("a"), Some(TrangThai::Cancelled));
    // Mục không tồn tại cũng không panic.
    assert!(!chot_muc("khong-co", TrangThai::Done, None, 1));
}

#[test]
fn kill_all_dong_so_va_huy_moi_muc_con_song() {
    let _g = muon_so();
    nap(vec![
        muc_gia("a", TrangThai::Pending),
        muc_gia("b", TrangThai::Running),
        muc_gia("c", TrangThai::Done),
    ]);
    assert!(is_busy(), "có mục Running thì phải báo bận");
    kill_all();
    assert_eq!(trang_thai_cua("a"), Some(TrangThai::Cancelled));
    assert_eq!(trang_thai_cua("b"), Some(TrangThai::Cancelled));
    assert_eq!(trang_thai_cua("c"), Some(TrangThai::Done));
    assert!(!is_busy());
    let s = so().0.lock().unwrap_or_else(|e| e.into_inner());
    assert!(s.closed, "sổ phải ĐÓNG — register đến muộn phải tự giết child");
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   NHÓM CHẠY THẬT
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/// CHÂN con dấu mà fixture VẼ RA — hình vuông bao trọn ngôi sao, đích để so bbox máy dò.
///
/// ĐỔI 29/08 đợt 2 (luật «bằng chứng sparkle» trong `dovung`). Trước đợt này fixture vẽ một
/// hộp chữ nhật 260×60 đặt tuỳ ý ở góc dưới phải — thứ KHÔNG tồn tại trên video Đại ca gửi.
/// Luật mới chỉ cho TỰ BẬT thứ có bằng chứng sparkle, nên fixture phải là CON DẤU THẬT:
///
///   · CHỖ: tâm cách mép phải & mép dưới đúng 16,7% cạnh ngắn → (1160, 600) trên 1280×720.
///   · CỠ: chân sao = 6,9% cạnh ngắn = 49,7 px → làm tròn 50×50, tức x=1135, y=575.
///   · DÁNG: sao 4 cánh (xem `dung_fixture`) chứ không phải khối chữ nhật.
///
/// Đo 29/08 trên chính fixture này (bàn đo `SKY_WM_DO`): khuôn astroid khớp q cao, máy dò trả
/// hộp 68×68 @ (1128, 564) điểm 0,97 — TRÙM trọn con dấu, đúng cách `tim_sparkle_gemini` nở
/// hộp 15% cho quầng khử răng cưa rồi lượng tử hoá về lưới 4 px/ô. Vì thế phép so bbox bên
/// dưới tách hai ngưỡng: GỐC lệch ≤ 12 px, KHỔ nở ≤ 24 px, và hộp phải TRÙM hết con dấu.
const WM: Vung = Vung { x: 1135, y: 575, w: 50, h: 50 };
const KHO: (u32, u32) = (1280, 720);

/// ffmpeg dùng để DỰNG FIXTURE — ưu tiên sidecar đóng gói của repo.
///
/// Đây là scaffolding của test, KHÔNG phải đường sản xuất (đường sản xuất vẫn đi qua
/// `cut::find_binary` như app thật). Ưu tiên sidecar để fixture ra GIỐNG NHAU trên mọi máy:
/// bản ffmpeg trên PATH mỗi máy mỗi khác (bản Homebrew của máy dev còn build thiếu cả
/// `drawtext` — đo 28/08: «No such filter: drawtext»), mà con dấu giả lập sai một chút là
/// điểm khuôn astroid đổi theo. Con dấu nay vẽ bằng `drawbox` thuần — có ở MỌI bản ffmpeg —
/// nên máy không có sidecar vẫn dựng được đúng cái đó qua `find_binary`.
fn ffmpeg_fixture() -> Option<PathBuf> {
    let sc = Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("binaries")
        .join(if cfg!(target_os = "windows") { "ffmpeg.exe" } else { "ffmpeg-aarch64-apple-darwin" });
    if sc.is_file() {
        return Some(sc);
    }
    crate::cut::find_binary("ffmpeg")
}

/// «Sản phẩm» ĐỨNG YÊN trong cảnh (mũi CHẤT-LƯỢNG 29/08): một khối ĐẶC bất động ở dải biên
/// trái, lửng giữa trục dọc — đúng hình dạng cái chai mascara đứng im hàng giây trong 4 video
/// thật của Đại ca đã lừa thuật «cạnh bền» chấm 3 hộp trên một video 1 watermark. Nó là NỘI
/// DUNG CẢNH nên có mặt ở CẢ bản sạch lẫn bản watermark: máy dò không được tự bật hộp cho nó
/// ở bất kỳ bản nào.
const VAT_DAC: Vung = Vung { x: 90, y: 250, w: 140, h: 220 };

/// Dựng một clip có watermark GIẢ LẬP: nền mandelbrot (động toàn khung, không có mảng tĩnh nào
/// để thuật toán ăn may) + «sản phẩm» đặc đứng yên (VAT_DAC — nội dung cảnh, có ở mọi bản)
/// + CON DẤU SPARKLE ở đúng chỗ/đúng cỡ Gemini đóng + một tone 440 Hz.
///
/// Con dấu là ngôi sao 4 cánh dựng bằng HAI THANH bắt chéo, trắng@0.85, chân sao đúng `WM`.
/// Hai thanh chứ không phải một astroid `geq`: `drawbox` có ở mọi bản ffmpeg, còn `geq` thì
/// tuỳ build — mà đây là fixture, nó phải dựng được ở mọi máy chạy gate. Đo 29/08 cho thấy
/// khuôn astroid của `tim_sparkle_gemini` bắt hình chữ thập này đúng như bắt sao thật (viền
/// sáng ở vành, tâm và ngoài tối), nên đường TỰ BẬT được đi thật chứ không đi giả.
///
/// `-y` chứ không `-n`: đây là fixture của test, ghi đè bản cũ là đúng.
fn dung_fixture(ffmpeg: &Path, ra: &Path, co_watermark: bool, giay: u32) -> bool {
    let nen = format!("mandelbrot=size={}x{}:rate=25", KHO.0, KHO.1);
    // «Sản phẩm»: thân xám đặc + nắp sáng — vật ĐẶC che hẳn nền, viền cạnh bền rất mạnh.
    let vat = format!(
        "drawbox=x={}:y={}:w={}:h={}:color=gray@1.0:t=fill,\
         drawbox=x={}:y={}:w={}:h=40:color=white@1.0:t=fill",
        VAT_DAC.x, VAT_DAC.y, VAT_DAC.w, VAT_DAC.h,
        VAT_DAC.x + 30, VAT_DAC.y, VAT_DAC.w - 60,
    );
    // CON DẤU: sao 4 cánh = thanh dọc + thanh ngang bắt chéo giữa `WM`, bán trong suốt và
    // tĩnh theo thời gian — đúng ba tính chất mà `dovung` đọc (cạnh bền, lửng lơ, nép góc).
    // Bề dày cánh 28% chân sao: đủ mảnh để giữa hai cánh còn thấy nền (vành «trong» của khuôn
    // astroid phải tối), đủ dày để nén h264 không nuốt mất.
    let day = (WM.w * 28 / 100).max(4);
    let dau = format!(
        "drawbox=x={}:y={}:w={day}:h={}:color=white@0.85:t=fill,\
         drawbox=x={}:y={}:w={}:h={day}:color=white@0.85:t=fill",
        WM.x + (WM.w - day) / 2,
        WM.y,
        WM.h,
        WM.x,
        WM.y + (WM.h - day) / 2,
        WM.w,
    );
    let loc = if co_watermark {
        format!("[0:v]{vat},{dau}[v]")
    } else {
        format!("[0:v]{vat}[v]")
    };
    crate::lenh::lenh(ffmpeg)
        .args([
            "-hide_banner", "-loglevel", "error", "-y",
            "-f", "lavfi", "-i", &nen,
            "-t", &giay.to_string(),
            "-f", "lavfi", "-i", &format!("sine=frequency=440:duration={giay}"),
            "-filter_complex", &loc,
            "-map", "[v]", "-map", "1:a",
            "-c:v", "h264_videotoolbox", "-q:v", "80", "-pix_fmt", "yuv420p",
            "-c:a", "aac", "-b:a", "96k", "-shortest",
        ])
        .arg(ra)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status()
        .map(|s| s.success())
        .unwrap_or(false)
        && ra.is_file()
}

/// Một khung xám ở khổ GỐC, giây `t`, đọc thẳng byte — cùng đường mà `dovung` dùng.
fn khung_xam_goc(ffmpeg: &Path, f: &Path, t: f64) -> Option<Vec<u8>> {
    let out = crate::lenh::lenh(ffmpeg)
        .args(["-hide_banner", "-loglevel", "error", "-ss"])
        .arg(format!("{t:.3}"))
        .args(["-i"])
        .arg(f)
        .args(["-frames:v", "1", "-vf", "format=gray", "-f", "rawvideo", "-pix_fmt", "gray", "-"])
        .stdin(Stdio::null())
        .stderr(Stdio::null())
        .output()
        .ok()?;
    let can = (KHO.0 * KHO.1) as usize;
    (out.stdout.len() == can).then_some(out.stdout)
}

/// Sai lệch trung bình giữa hai khung, chỉ trong hình chữ nhật `v`.
fn lech_trong_vung(a: &[u8], b: &[u8], v: Vung) -> f64 {
    let w = KHO.0 as usize;
    let mut s = 0f64;
    let mut n = 0usize;
    for y in v.y..(v.y + v.h) {
        for x in v.x..(v.x + v.w) {
            let i = (y as usize) * w + x as usize;
            s += f64::from(a[i]).abs_diff_eq(f64::from(b[i]));
            n += 1;
        }
    }
    if n == 0 {
        0.0
    } else {
        s / n as f64
    }
}

/// `f64` không có `abs_diff`; đặt tên cho phép trừ-lấy-trị-tuyệt-đối để dòng trên đọc được.
trait AbsDiff {
    fn abs_diff_eq(self, k: f64) -> f64;
}
impl AbsDiff for f64 {
    fn abs_diff_eq(self, k: f64) -> f64 {
        (self - k).abs()
    }
}

/// Có tiến trình ffmpeg nào còn sống mà dòng lệnh của nó nhắc tới `dau` không.
///
/// Đây là phép nghiệm thu «không tiến trình mồ côi»: `pgrep -f` soi ĐÚNG dòng lệnh, nên nó chỉ
/// bắt ffmpeg CỦA TEST NÀY (sân tạm mang pid), không bắt nhầm một ffmpeg của người dùng.
#[cfg(unix)]
fn con_ffmpeg_song(dau: &str) -> bool {
    std::process::Command::new("pgrep")
        .args(["-f", dau])
        .stdin(Stdio::null())
        .output()
        .map(|o| !String::from_utf8_lossy(&o.stdout).trim().is_empty())
        .unwrap_or(false)
}
#[cfg(not(unix))]
fn con_ffmpeg_song(_dau: &str) -> bool {
    false
}

/**
 * NGHIỆM THU CHẠY THẬT — một `#[test]` chứ không phải bốn, vì cả bốn phép dùng CHUNG một bộ
 * fixture nặng (dựng 4 clip mandelbrot mất ~8 s) và vì chúng phải chạy NỐI TIẾP: cả bốn đều
 * đụng sổ hàng đợi singleton.
 *
 * (a) DÒ VÙNG → so bbox máy tìm với bbox fixture VẼ RA, báo sai số px.
 * (b) XOÁ     → ffprobe: file ra hợp lệ, ĐÚNG thời lượng, CÒN TIẾNG.
 * (c) SẠCH    → so pixel vùng watermark TRƯỚC/SAU với một bản SẠCH cùng nguồn lavfi.
 * (d) LÔ 3 + HUỶ giữa chừng → không tiến trình mồ côi, không file rác, trạng thái đúng.
 *
 * Đường đi là ĐƯỜNG SẢN XUẤT: `do_mot_clip` (đúng hàm lệnh IPC gọi), `dung_muc` (đúng hàm
 * `watermark_run` gọi), `vong_tho_voi` + `chay_mot_muc` (đúng vòng mà thợ chạy). Không có một
 * bộ đối số nào được dựng lại bằng tay trong test này.
 */
#[test]
fn nghiem_thu_chay_that() {
    let _g = muon_so();
    // Đường SẢN XUẤT dùng `find_binary` (y như app). Fixture thì dựng bằng `ffmpeg_fixture`,
    // vì bản trên PATH của máy dev mỗi máy mỗi khác — xem chú thích ở hàm ấy.
    if crate::cut::find_binary("ffmpeg").is_none() {
        eprintln!("BỎ QUA nghiem_thu_chay_that: máy này không có ffmpeg (PATH lẫn sidecar)");
        return;
    }
    let Some(ffmpeg) = ffmpeg_fixture() else {
        eprintln!("BỎ QUA nghiem_thu_chay_that: không có ffmpeg nào dựng nổi fixture");
        return;
    };

    let san = std::env::temp_dir().join(format!("sky-wm-that-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&san);
    std::fs::create_dir_all(&san).expect("tạo được sân test");
    let ra_dir = san.join("ra");
    std::fs::create_dir_all(&ra_dir).expect("tạo được thư mục ra");

    let co_wm = san.join("co watermark.mp4");
    let sach = san.join("sach.mp4");
    assert!(dung_fixture(&ffmpeg, &co_wm, true, 3), "không dựng được clip có watermark");
    assert!(dung_fixture(&ffmpeg, &sach, false, 3), "không dựng được clip sạch đối chiếu");

    /* ── (a) DÒ VÙNG ─────────────────────────────────────────────────────────────────── */
    let kq = do_mot_clip(&co_wm.to_string_lossy(), &ThamSoDo::default());
    let KetQuaDoClip::Ok(kq) = kq else {
        panic!("lượt dò phải chạy được: {kq:?}");
    };
    assert_eq!((kq.width, kq.height), KHO);
    assert!(kq.frames_analysed >= 10, "phải phân tích được ≥10 khung, được {}", kq.frames_analysed);
    assert!(!kq.regions.is_empty(), "KHÔNG dò ra vùng nào — {:?}", kq.note);

    let v = kq.regions[0].vung;
    let e = |a: u32, b: u32| (a as i64 - b as i64).abs();
    let (ex, ey, ew, eh) = (e(v.x, WM.x), e(v.y, WM.y), e(v.w, WM.w), e(v.h, WM.h));
    eprintln!(
        "[a] bbox máy dò {v:?} · fixture vẽ {WM:?} · sai số x={ex}px y={ey}px w={ew}px h={eh}px \
         · tin cậy {:.3} · auto={}",
        kq.regions[0].confidence, kq.regions[0].auto
    );
    // Lưới phân tích 320 px cho một nguồn 1280 px → mỗi ô lưới là 4 px nguồn. 12 px là ba ô:
    // đủ rộng cho làm-tròn-ra-ngoài + quầng khử răng cưa của drawbox, đủ chặt để một bbox lệch
    // hẳn (bắt nhầm cả dải dưới) làm test đỏ.
    assert!(ex <= 12 && ey <= 12, "gốc bbox lệch quá: x={ex} y={ey}");
    // KHỔ nới hơn GỐC (24 px = sáu ô) vì máy dò CỐ TÌNH nở hộp: `tim_sparkle_gemini` cộng 15%
    // quanh bán kính sao rồi lượng tử về lưới 4 px/ô, `luoi_ve_nguon` lại làm tròn RA NGOÀI cả
    // bốn phía — thà nở thừa vào nền còn hơn để sót một viền sáng trên file ra. Đo 29/08 trên
    // fixture này: con dấu 50×50 → hộp 68×68, tức nở 18 px. Cái nới này KHÔNG làm test lỏng
    // tay, vì hai phép ngay dưới chặn cả hai đầu: hộp phải TRÙM hết con dấu (không sót), và
    // không được phình quá gấp đôi chân sao (không nuốt cả dải dưới).
    assert!(ew <= 24 && eh <= 24, "khổ bbox nở quá: w={ew} h={eh}");
    let trum = v.x <= WM.x && v.y <= WM.y && v.x + v.w >= WM.x + WM.w && v.y + v.h >= WM.y + WM.h;
    assert!(trum, "hộp máy dò KHÔNG trùm hết con dấu — xoá xong còn sót viền: {v:?} vs {WM:?}");
    assert!(
        v.w <= WM.w * 2 && v.h <= WM.h * 2,
        "hộp phình quá gấp đôi con dấu (nuốt cả mảng nền): {v:?} vs {WM:?}"
    );
    assert!(kq.regions[0].confidence > 0.5, "tin cậy quá thấp: {}", kq.regions[0].confidence);
    assert!(kq.regions[0].auto, "vùng máy dò phải mang cờ auto (spec §8.2)");

    // ĐÚNG MỘT HỘP TỰ BẬT (mũi CHẤT-LƯỢNG 29/08). Fixture nay có VAT_DAC — cái «chai mascara»
    // đứng yên ở dải biên — và bản 3.4 mà Đại ca test đã tự bật hộp cho đúng loại vật thể ấy
    // (3 hộp trên video 1 watermark). Vật đặc được phép nằm trong `suggestions`, KHÔNG được
    // nằm trong `regions`.
    //
    // CHỨNG MINH ĐỎ ĐƯỢC: đảo `c_dong` trong `cham_diem` về `1 − trong/vành` (công thức trước
    // 29/08) là VAT_DAC leo lên ≥ 0,70 và dòng regions.len() == 1 đỏ ngay.
    eprintln!(
        "[a] regions = {} · suggestions = {}",
        kq.regions.len(),
        kq.suggestions.len()
    );
    assert_eq!(
        kq.regions.len(),
        1,
        "một watermark phải ra ĐÚNG một hộp tự bật, không kèm hộp sản phẩm: {:?}",
        kq.regions
    );
    let de_len_vat_dac = |v: &Vung| {
        let x0 = v.x.max(VAT_DAC.x);
        let y0 = v.y.max(VAT_DAC.y);
        let x1 = (v.x + v.w).min(VAT_DAC.x + VAT_DAC.w);
        let y1 = (v.y + v.h).min(VAT_DAC.y + VAT_DAC.h);
        x1 > x0 && y1 > y0
    };
    assert!(
        !kq.regions.iter().any(|r| de_len_vat_dac(&r.vung)),
        "vật đặc đứng yên bị tự bật thành watermark: {:?}",
        kq.regions
    );

    // Clip SẠCH không được bịa ra watermark — dương tính giả là bệnh tệ hơn âm tính giả ở đây
    // (nó xoá một mảng hình người dùng không hề muốn đụng). VAT_DAC có mặt ở bản sạch, nên
    // phép này nay còn canh thêm: vật đặc không được tự bật ngay cả khi KHÔNG có watermark nào.
    let kq_sach = do_mot_clip(&sach.to_string_lossy(), &ThamSoDo::default());
    if let KetQuaDoClip::Ok(k) = &kq_sach {
        eprintln!("[a] clip SẠCH → {} vùng (kỳ vọng 0) · {} gợi ý", k.regions.len(), k.suggestions.len());
        assert!(k.regions.is_empty(), "bịa ra watermark trên clip sạch: {:?}", k.regions);
        assert!(k.note.is_some(), "không tìm thấy gì thì phải có một câu nói vì sao");
    } else {
        panic!("dò clip sạch phải chạy được: {kq_sach:?}");
    }

    /* ── (b) XOÁ ─────────────────────────────────────────────────────────────────────── */
    let yc = YeuCauMuc {
        clip_id: Some("that-1".into()),
        source_path: co_wm.to_string_lossy().into_owned(),
        output_path: None,
        output_dir: Some(ra_dir.to_string_lossy().into_owned()),
        regions: kq.regions.clone(),
        staging: false,
    };
    let m = dung_muc(&yc, ThamSoXoa::default(), None).expect("mục phải dựng được");
    assert!(
        m.ra.to_string_lossy().contains("no watermark"),
        "tên file ra phải đọc được (spec §9): {:?}",
        m.ra
    );
    nap(vec![m.clone()]);
    let mut su_kien: Vec<SuKien> = Vec::new();
    vong_tho_voi(&mut |ev| su_kien.push(ev));

    assert_eq!(trang_thai_cua("that-1"), Some(TrangThai::Done), "sự kiện: {su_kien:?}");
    assert!(m.ra.is_file(), "không có file ra");
    let co_tien_do = su_kien
        .iter()
        .any(|e| matches!(e, SuKien::Progress { out_us, .. } if *out_us > 0));
    assert!(co_tien_do, "không nhận được dòng time= nào — thanh tiến độ sẽ đứng im cả lượt");

    // Chụp lại ARGV + mặt nạ THẬT của lượt vừa chạy, TRƯỚC khi phần (d) ghi đè chúng.
    let argv_that = args_da_chay();
    let matna_that = matna_da_dung();

    let j_nguon = crate::cut::probe_source_blocking(co_wm.to_string_lossy().into_owned())
        .expect("ffprobe đọc được nguồn");
    let a_nguon = doc_anh_chup(&j_nguon).expect("JSON nguồn");
    let j_ra = crate::cut::probe_source_blocking(m.ra.to_string_lossy().into_owned())
        .expect("ffprobe đọc được BẢN RA — nếu đây đỏ thì file ra là rác");
    let a_ra = doc_anh_chup(&j_ra).expect("JSON bản ra");
    let lech_us = a_ra.duration_us.abs_diff(a_nguon.duration_us);
    eprintln!(
        "[b] khổ ra {}×{} · thời lượng nguồn {} µs / ra {} µs (lệch {lech_us}) · tiếng ra {:?}",
        a_ra.width, a_ra.height, a_nguon.duration_us, a_ra.duration_us, a_ra.audio_codec
    );
    assert_eq!((a_ra.width, a_ra.height), KHO, "xoá watermark KHÔNG được đổi khổ");
    assert!(lech_us < 150_000, "thời lượng đổi {lech_us} µs");
    assert!(a_ra.audio_codec.is_some(), "MẤT TIẾNG — spec §8.1 đòi giữ nguyên tiếng gốc");
    assert_eq!(
        a_ra.audio_codec.as_deref(),
        a_nguon.audio_codec.as_deref(),
        "tiếng phải đi NGUYÊN (-c:a copy), không mã lại"
    );

    /* ── (c) ĐO SẠCH ─────────────────────────────────────────────────────────────────── */
    // Bản SẠCH là chân lý: cùng nguồn lavfi tất định, chỉ khác đúng cái watermark. Nên
    // |trước − sạch| là «watermark làm lệch bao nhiêu», và |sau − sạch| là «còn sót bao nhiêu».
    let mut truoc_tong = 0.0;
    let mut sau_tong = 0.0;
    let mut n = 0;
    for t in [0.5f64, 1.5, 2.5] {
        let (Some(g_sach), Some(g_truoc), Some(g_sau)) = (
            khung_xam_goc(&ffmpeg, &sach, t),
            khung_xam_goc(&ffmpeg, &co_wm, t),
            khung_xam_goc(&ffmpeg, &m.ra, t),
        ) else {
            continue;
        };
        let a = lech_trong_vung(&g_truoc, &g_sach, WM);
        let b = lech_trong_vung(&g_sau, &g_sach, WM);
        eprintln!("[c] t={t}s  |có wm − sạch| = {a:6.2}   |đã xoá − sạch| = {b:6.2}");
        truoc_tong += a;
        sau_tong += b;
        n += 1;
    }
    assert!(n >= 2, "không đọc nổi khung để đo — chỉ đo được {n} mốc");
    let giam = 100.0 * (1.0 - sau_tong / truoc_tong.max(1e-9));
    eprintln!(
        "[c] TỔNG: trước {:.2} → sau {:.2} — sai lệch trong vùng giảm {giam:.1}%",
        truoc_tong / n as f64,
        sau_tong / n as f64
    );
    assert!(giam > 70.0, "chỉ giảm {giam:.1}% — chưa gọi là đã xoá");

    /* ── (e) THAM SỐ NÂNG CAO: cường độ + feather CHẠY THẬT ──────────────────────────── */
    //
    // Nhánh `strength > 0` dựng một `-filter_complex` có split/crop/gblur/overlay — khác hẳn
    // nhánh `-vf` thẳng của đường mặc định. Kiểm bằng test đối số THÔI là chưa đủ: một nhãn
    // luồng sai hay một `-map` thiếu chỉ lộ ra khi ffmpeg thật đọc đồ thị, và cái lộ ra sẽ là
    // «mất tiếng» — âm thầm, trên đúng cái nút mà Config Hub sắp bày ra.
    let yc_manh = YeuCauMuc {
        clip_id: Some("that-manh".into()),
        source_path: co_wm.to_string_lossy().into_owned(),
        output_path: None,
        output_dir: Some(ra_dir.to_string_lossy().into_owned()),
        regions: kq.regions.clone(),
        staging: false,
    };
    let m_manh = dung_muc(
        &yc_manh,
        ThamSoXoa { strength: 50, feather_px: 6, ..Default::default() },
        None,
    )
    .expect("mục cường độ dựng được");
    nap(vec![m_manh.clone()]);
    let mut ev_manh: Vec<SuKien> = Vec::new();
    vong_tho_voi(&mut |e| ev_manh.push(e));
    assert_eq!(
        trang_thai_cua("that-manh"),
        Some(TrangThai::Done),
        "nhánh cường độ/feather không chạy nổi: {ev_manh:?}"
    );
    let a_manh = crate::cut::probe_source_blocking(m_manh.ra.to_string_lossy().into_owned())
        .ok()
        .and_then(|j| doc_anh_chup(&j).ok())
        .expect("ffprobe đọc được bản ra của nhánh cường độ");
    eprintln!(
        "[e] cường độ 50 + feather 6 → {}×{} · tiếng {:?}",
        a_manh.width, a_manh.height, a_manh.audio_codec
    );
    assert_eq!((a_manh.width, a_manh.height), KHO);
    assert!(
        a_manh.audio_codec.is_some(),
        "MẤT TIẾNG ở nhánh -filter_complex — thiếu `-map 0:a?`"
    );

    /* ── (d) LÔ 3 CLIP + HUỶ GIỮA CHỪNG ──────────────────────────────────────────────── */
    let mut lo = Vec::new();
    for i in 0..3 {
        let n_src = san.join(format!("lo{i}.mp4"));
        // Clip dài hơn để cú huỷ chắc chắn rơi vào GIỮA một lượt mã lại chứ không phải sau nó.
        assert!(dung_fixture(&ffmpeg, &n_src, true, 8), "dựng clip lô {i}");
        let yc = YeuCauMuc {
            clip_id: Some(format!("lo-{i}")),
            source_path: n_src.to_string_lossy().into_owned(),
            output_path: None,
            output_dir: Some(ra_dir.to_string_lossy().into_owned()),
            regions: vec![VungCoLyLich { vung: WM, confidence: 1.0, auto: false }],
            staging: false,
        };
        lo.push(dung_muc(&yc, ThamSoXoa::default(), None).expect("mục lô dựng được"));
    }
    let duong_ra_lo: Vec<PathBuf> = lo.iter().map(|m| m.ra.clone()).collect();
    nap(lo);

    let tho = std::thread::spawn(|| {
        let mut ev: Vec<SuKien> = Vec::new();
        vong_tho_voi(&mut |e| ev.push(e));
        ev
    });
    // Đợi tới khi mục ĐẦU đã thật sự chạy (có child trong sổ), rồi huỷ CẢ LÔ.
    let mut cho = 0;
    while cho < 400 {
        let dang = so().0.lock().map(|s| !s.children.is_empty()).unwrap_or(false);
        if dang {
            break;
        }
        std::thread::sleep(std::time::Duration::from_millis(25));
        cho += 1;
    }
    assert!(cho < 400, "sau 10 s vẫn chưa có ffmpeg nào chạy — lô không khởi động");
    std::thread::sleep(std::time::Duration::from_millis(400)); // để nó ghi được một ít
    huy_dong_bo(None).expect("huỷ cả lô");
    let ev = tho.join().expect("luồng thợ phải về");

    let chup = watermark_queue_status().expect("chụp được hàng");
    for m in &chup.items {
        eprintln!("[d] {} → {:?} {}", m.clip_id, m.status, m.error.as_deref().unwrap_or(""));
        assert_ne!(m.status, TrangThai::Running, "còn mục treo ở Running sau khi thợ đã về");
        assert_ne!(m.status, TrangThai::Pending, "còn mục treo ở Pending sau khi huỷ cả lô");
    }
    let so_huy = chup.items.iter().filter(|m| m.status == TrangThai::Cancelled).count();
    assert!(so_huy >= 2, "huỷ cả lô mà chỉ {so_huy} mục Cancelled: {:?}", chup.items);
    assert!(
        ev.iter().any(|e| matches!(e, SuKien::Cancelled { .. })),
        "phải phát ít nhất một sự kiện cancelled: {ev:?}"
    );

    // KHÔNG TIẾN TRÌNH MỒ CÔI: pgrep theo đường sân (mang pid, chỉ của test này).
    let dau = san.to_string_lossy().into_owned();
    let mut con = false;
    for _ in 0..20 {
        con = con_ffmpeg_song(&dau);
        if !con {
            break;
        }
        std::thread::sleep(std::time::Duration::from_millis(50));
    }
    assert!(!con, "còn ffmpeg mồ côi sau cú huỷ (pgrep -f {dau})");

    // KHÔNG FILE RÁC: file ra CỤT của mục bị huỷ phải đã bị `spawn_and_track` dọn; mặt nạ PGM
    // của cả ba mục cũng phải sạch.
    for p in &duong_ra_lo {
        if p.exists() {
            let ok = crate::cut::probe_source_blocking(p.to_string_lossy().into_owned()).is_ok();
            assert!(ok, "để lại một file CỤT ffprobe không mở nổi: {p:?}");
        }
    }
    let mat_na_sot: Vec<String> = std::fs::read_dir(san_mat_na())
        .map(|d| {
            d.filter_map(Result::ok)
                .map(|e| e.file_name().to_string_lossy().into_owned())
                .filter(|n| n.ends_with(".pgm"))
                .collect()
        })
        .unwrap_or_default();
    assert!(mat_na_sot.is_empty(), "mặt nạ PGM còn sót trong sân tạm: {mat_na_sot:?}");
    eprintln!("[d] sạch: không ffmpeg mồ côi, không file cụt, không mặt nạ sót");

    /* ── BẰNG CHỨNG cho gate `check:cut:watermark` ───────────────────────────────────── */
    //
    // Vì sao Rust ghi ra file thay vì gate TS tự đo lại: bộ đối số ffmpeg là thứ DUY NHẤT
    // quyết định file ra, và nó được dựng bởi `doiso::doi_so_xoa`. Một gate TS chép lại bộ cờ
    // ấy bằng JavaScript là một bản chép, và một bản chép là một bản sẽ trôi (đúng lời cảnh
    // báo ở đầu `verify-render-that.ts`). Ở đây Rust ghi ra ARGV THẬT nó vừa chạy; gate TS
    // phát lại chính argv ấy trên ffmpeg SIDECAR — thứ mà cargo test trên máy dev không chạm
    // tới, vì `find_binary` trong một unit test rơi về bản trên PATH.
    if let Ok(dir) = std::env::var("SKY_WATERMARK_EVIDENCE_DIR") {
        let dir = PathBuf::from(dir);
        let _ = std::fs::create_dir_all(&dir);
        let bc = serde_json::json!({
            "detect": {
                "expected": { "x": WM.x, "y": WM.y, "w": WM.w, "h": WM.h },
                "found": { "x": v.x, "y": v.y, "w": v.w, "h": v.h },
                "errorPx": { "x": ex, "y": ey, "w": ew, "h": eh },
                "confidence": kq.regions[0].confidence,
                "auto": kq.regions[0].auto,
                "framesAnalysed": kq.frames_analysed,
                "cleanClipRegions": 0,
            },
            "remove": {
                "argv": argv_that,
                "maskFile": "mat-na.pgm",
                "sourceDurationUs": a_nguon.duration_us,
                "outDurationUs": a_ra.duration_us,
                "outWidth": a_ra.width,
                "outHeight": a_ra.height,
                "sourceAudioCodec": a_nguon.audio_codec,
                "outAudioCodec": a_ra.audio_codec,
            },
            "clean": {
                "beforeMeanAbsErr": truoc_tong / n as f64,
                "afterMeanAbsErr": sau_tong / n as f64,
                "reductionPercent": giam,
            },
            "batch": {
                "cancelled": so_huy,
                "orphanFfmpeg": false,
                "leftoverMasks": mat_na_sot.len(),
            },
            "fixtures": {
                "watermarked": co_wm.to_string_lossy(),
                "clean": sach.to_string_lossy(),
                "cleaned": m.ra.to_string_lossy(),
            },
        });
        let _ = std::fs::write(
            dir.join("bang-chung.json"),
            serde_json::to_string_pretty(&bc).unwrap_or_default(),
        );
        let _ = std::fs::write(dir.join("mat-na.pgm"), &matna_that);
        // Fixture GIỮ LẠI để gate phát lại argv trên sidecar — chỉ khi có env này.
        eprintln!("[bc] bằng chứng ghi vào {}", dir.display());
        let _ = std::fs::remove_dir_all(san_mat_na());
        return;
    }

    let _ = std::fs::remove_dir_all(&san);
    let _ = std::fs::remove_dir_all(san_mat_na());
}

/// ARGV mà lượt xoá vừa chạy, do `chay_mot_muc` cất lại. Xem `ARGV_CUOI`.
fn args_da_chay() -> Vec<String> {
    super::ARGV_CUOI.lock().map(|v| v.clone()).unwrap_or_default()
}

/// BYTE của mặt nạ PGM mà lượt ấy đã dùng (file gốc đã bị dọn). Xem `MATNA_CUOI`.
fn matna_da_dung() -> Vec<u8> {
    super::MATNA_CUOI.lock().map(|v| v.clone()).unwrap_or_default()
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   BÀN ĐO NGOÀI GATE — chạy tay trên video THẬT của Đại ca (mũi CHẤT-LƯỢNG 29/08)
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/// Chạy `do_mot_clip` (ĐÚNG đường sản xuất) trên các file kể trong env `SKY_WM_DO`
/// (phân tách bằng `:`), in bbox + điểm + thời gian dò. `#[ignore]` nên gate không đụng;
/// đây là bàn đo để tái hiện lỗi «3 hộp trên video 1 watermark» và đo tốc độ dò:
///
///   SKY_WM_DO="/đường/1.mp4:/đường/2.mp4" cargo test --lib watermark::tests::do_tay_video_ngoai -- --ignored --nocapture
#[test]
#[ignore]
fn do_tay_video_ngoai() {
    let Ok(danh_sach) = std::env::var("SKY_WM_DO") else {
        eprintln!("đặt SKY_WM_DO=/đường/a.mp4:/đường/b.mp4 rồi chạy lại");
        return;
    };
    for duong in danh_sach.split(':').filter(|s| !s.is_empty()) {
        let t0 = std::time::Instant::now();
        let kq = do_mot_clip(duong, &ThamSoDo::default());
        let mat = t0.elapsed();
        match kq {
            KetQuaDoClip::Ok(k) => {
                eprintln!(
                    "\n== {duong}\n   {}x{} · {} khung · dò mất {:.0} ms",
                    k.width, k.height, k.frames_analysed, mat.as_secs_f64() * 1000.0
                );
                for r in &k.regions {
                    eprintln!("   HỘP  {:?}  tin cậy {:.2}", r.vung, r.confidence);
                }
                for r in &k.suggestions {
                    eprintln!("   gợi ý {:?}  tin cậy {:.2}", r.vung, r.confidence);
                }
                if let Some(n) = &k.note {
                    eprintln!("   note: {n}");
                }
            }
            KetQuaDoClip::Error { message, .. } => eprintln!("== {duong}\n   LỖI: {message}"),
        }
    }
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   NGHIỆM THU ĐƯỜNG «ĐẸP» — LaMa chạy THẬT qua engine Python (mũi CHẤT-LƯỢNG 29/08)
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/// Đường «Đẹp» trên MÁY DEV: engine/ cạnh repo + venv + model. Máy không đủ đồ → None và test
/// BỎ QUA CÓ NÓI RÕ (cùng lệ ffmpeg_fixture) — gate trên máy CI trần không đòi 208 MB model.
fn duong_dep_dev() -> Option<lama::DuongDep> {
    let engine = Path::new(env!("CARGO_MANIFEST_DIR")).parent()?.parent()?.join("engine");
    let python = engine.join(".venv").join("bin").join("python");
    let script = engine.join("tools").join("wm_lama.py");
    let model = engine.join("models").join("lama_fp32.onnx");
    if !(python.is_file() && script.is_file() && model.is_file()) {
        return None;
    }
    Some(lama::DuongDep { python, script, ffmpeg: crate::cut::find_binary("ffmpeg")? })
}

/// Clip fixture NHỎ cho đường LaMa: 256×256, nền tuỳ chọn, watermark drawbox trắng@0.55 tại
/// (150,150,60,40) khi `co_wm`, tiếng sine aac. Nhỏ và ít khung vì mỗi khung LaMa là ~1 s CPU
/// — fixture to là gate chậm thêm từng ấy.
fn dung_clip_nho(ffmpeg: &Path, ra: &Path, nen: &str, co_wm: bool, giay: u32) -> bool {
    let loc = if co_wm {
        "[0:v]drawbox=x=150:y=150:w=60:h=40:color=white@0.55:t=fill[v]"
    } else {
        "[0:v]null[v]"
    };
    crate::lenh::lenh(ffmpeg)
        .args([
            "-hide_banner", "-loglevel", "error", "-y",
            "-f", "lavfi", "-i", nen,
            "-t", &giay.to_string(),
            "-f", "lavfi", "-i", &format!("sine=frequency=440:duration={giay}"),
            "-filter_complex", loc,
            "-map", "[v]", "-map", "1:a",
            "-c:v", "h264_videotoolbox", "-q:v", "80", "-pix_fmt", "yuv420p",
            "-c:a", "aac", "-b:a", "64k", "-shortest",
        ])
        .arg(ra)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status()
        .map(|s| s.success())
        .unwrap_or(false)
        && ra.is_file()
}

/// Khung xám khổ 256×256 tại giây `t` — bản nhỏ của `khung_xam_goc` (hàm kia đóng đinh KHO).
fn khung_xam_256(ffmpeg: &Path, f: &Path, t: f64) -> Option<Vec<u8>> {
    let out = crate::lenh::lenh(ffmpeg)
        .args(["-hide_banner", "-loglevel", "error", "-ss"])
        .arg(format!("{t:.3}"))
        .args(["-i"])
        .arg(f)
        .args(["-frames:v", "1", "-vf", "format=gray", "-f", "rawvideo", "-pix_fmt", "gray", "-"])
        .stdin(Stdio::null())
        .stderr(Stdio::null())
        .output()
        .ok()?;
    (out.stdout.len() == 256 * 256).then_some(out.stdout)
}

/// (i) LaMa chạy TRỌN một clip tĩnh: Done, còn tiếng, đúng thời lượng, vùng watermark SẠCH hơn
///     hẳn, không `.part` sót lại.
/// (ii) HUỶ GIỮA một lượt LaMa trên clip động: Cancelled, KHÔNG python/ffmpeg mồ côi (luật §O
///      — script chỉ được nối ffmpeg con qua pipe, cú SIGKILL phải kéo cả nhà đi theo),
///      không file ra, không `.part`.
#[test]
fn nghiem_thu_lama_chay_that() {
    let _g = muon_so();
    let Some(dd) = duong_dep_dev() else {
        eprintln!("BỎ QUA nghiem_thu_lama_chay_that: máy này không có engine/.venv + model LaMa");
        return;
    };
    let Some(ffmpeg) = ffmpeg_fixture() else {
        eprintln!("BỎ QUA nghiem_thu_lama_chay_that: không có ffmpeg dựng fixture");
        return;
    };
    let san = std::env::temp_dir().join(format!("sky-wm-lama-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&san);
    std::fs::create_dir_all(&san).expect("tạo sân");
    let ra_dir = san.join("ra");
    std::fs::create_dir_all(&ra_dir).expect("tạo thư mục ra");

    /* ── (i) chạy trọn trên clip TĨNH (nền phẳng → 1 lượt model + dán lại, gate không chậm) ── */
    let nguon = san.join("tinh.mp4");
    let sach = san.join("tinh sach.mp4");
    assert!(dung_clip_nho(&ffmpeg, &nguon, "color=c=0x707070:size=256x256:rate=8", true, 1));
    assert!(dung_clip_nho(&ffmpeg, &sach, "color=c=0x707070:size=256x256:rate=8", false, 1));

    let wm = Vung { x: 150, y: 150, w: 60, h: 40 };
    let yc = YeuCauMuc {
        clip_id: Some("lama-1".into()),
        source_path: nguon.to_string_lossy().into_owned(),
        output_path: None,
        output_dir: Some(ra_dir.to_string_lossy().into_owned()),
        regions: vec![VungCoLyLich { vung: wm, confidence: 1.0, auto: false }],
        staging: false,
    };
    // Nói THẲNG nấc Đẹp, không mượn `default()`: từ 06/09 mặc định là Nhanh, và phép thử này đo
    // ĐỊNH TUYẾN («Đẹp + máy có engine ⇒ đi LaMa») chứ không đo mặc định là gì — mặc định có
    // phép riêng ở `thamso.rs`. Buộc hai thứ vào nhau là mỗi lần Boss đổi mặc định lại đỏ một
    // phép chẳng liên quan.
    let m = dung_muc(
        &yc,
        ThamSoXoa { method: PhuongPhapXoa::Quality, ..Default::default() },
        Some(&dd),
    )
    .expect("mục dựng được");
    assert!(m.duong_dep.is_some(), "method=quality + máy có engine thì mục phải đi đường Đẹp");
    // Đối chứng routing: chọn Fast thì KHÔNG mang đường Đẹp dù máy có. `default()` nay LÀ Fast,
    // nên dòng này canh luôn cả mặc định mới.
    let m_fast = dung_muc(&yc, ThamSoXoa::default(), Some(&dd)).expect("mục fast dựng được");
    assert!(m_fast.duong_dep.is_none(), "method=fast không được đi đường LaMa");

    nap(vec![m.clone()]);
    let mut ev: Vec<SuKien> = Vec::new();
    vong_tho_voi(&mut |e| ev.push(e));
    assert_eq!(trang_thai_cua("lama-1"), Some(TrangThai::Done), "sự kiện: {ev:?}");
    assert!(m.ra.is_file(), "không có file ra");
    assert!(
        ev.iter().any(|e| matches!(e, SuKien::Progress { out_us, .. } if *out_us > 0)),
        "script phải phát time= cho thanh tiến độ: {ev:?}"
    );
    assert!(
        !lama::duong_part(&m.ra).exists(),
        "file .part phải biến mất sau khi đổi tên thành phẩm"
    );

    let j = crate::cut::probe_source_blocking(m.ra.to_string_lossy().into_owned())
        .expect("ffprobe mở được bản ra — đỏ ở đây là file rác");
    let anh_ra = doc_anh_chup(&j).expect("JSON bản ra");
    assert_eq!((anh_ra.width, anh_ra.height), (256, 256), "LaMa không được đổi khổ");
    assert!(anh_ra.audio_codec.is_some(), "MẤT TIẾNG trên đường Đẹp — spec §8.1");
    let lech_us = anh_ra.duration_us.abs_diff(1_000_000);
    assert!(lech_us < 300_000, "thời lượng lệch {lech_us} µs so với 1 s");

    // Vùng watermark phải SẠCH: |đã xoá − sạch| nhỏ hơn hẳn |có wm − sạch|.
    let (Some(g_sach), Some(g_truoc), Some(g_sau)) = (
        khung_xam_256(&ffmpeg, &sach, 0.5),
        khung_xam_256(&ffmpeg, &nguon, 0.5),
        khung_xam_256(&ffmpeg, &m.ra, 0.5),
    ) else {
        panic!("không đọc nổi khung để đo");
    };
    let do_vung = |a: &[u8], b: &[u8]| {
        let mut s = 0f64;
        for y in wm.y..(wm.y + wm.h) {
            for x in wm.x..(wm.x + wm.w) {
                let i = (y * 256 + x) as usize;
                s += (f64::from(a[i]) - f64::from(b[i])).abs();
            }
        }
        s / f64::from(wm.w * wm.h)
    };
    let truoc = do_vung(&g_truoc, &g_sach);
    let sau = do_vung(&g_sau, &g_sach);
    let giam = 100.0 * (1.0 - sau / truoc.max(1e-9));
    eprintln!("[lama] |có wm − sạch| = {truoc:.2} → |LaMa − sạch| = {sau:.2} (giảm {giam:.1}%)");
    assert!(giam > 70.0, "LaMa chỉ giảm {giam:.1}% — chưa gọi là đã xoá");

    /* ── (ii) HUỶ giữa lượt LaMa trên clip ĐỘNG — luật §O: không ai được sống sót ── */
    let dong = san.join("dong.mp4");
    // mandelbrot: mọi khung đều động → mỗi khung một lượt model ~1 s — đủ chậm để cú huỷ rơi
    // vào GIỮA lượt vá, không phải sau nó.
    assert!(dung_clip_nho(&ffmpeg, &dong, "mandelbrot=size=256x256:rate=8", true, 4));
    let yc2 = YeuCauMuc {
        clip_id: Some("lama-huy".into()),
        source_path: dong.to_string_lossy().into_owned(),
        output_path: None,
        output_dir: Some(ra_dir.to_string_lossy().into_owned()),
        regions: vec![VungCoLyLich { vung: wm, confidence: 1.0, auto: false }],
        staging: false,
    };
    // Ca huỷ PHẢI đi đường Đẹp: nó đo «chém giữa chừng thì không để lại tiến trình mồ côi», mà
    // muốn chém giữa chừng thì lượt chạy phải đủ dài để còn cái mà chém. Mặc định từ 06/09 là
    // Nhanh (~0,4 s cho clip này) — mượn `default()` ở đây là mục xong trước khi huỷ kịp gọi.
    let m2 = dung_muc(
        &yc2,
        ThamSoXoa { method: PhuongPhapXoa::Quality, ..Default::default() },
        Some(&dd),
    )
    .expect("mục huỷ dựng được");
    nap(vec![m2.clone()]);
    let tho = std::thread::spawn(|| {
        let mut ev: Vec<SuKien> = Vec::new();
        vong_tho_voi(&mut |e| ev.push(e));
        ev
    });
    let mut cho = 0;
    while cho < 400 {
        if so().0.lock().map(|s| !s.children.is_empty()).unwrap_or(false) {
            break;
        }
        std::thread::sleep(std::time::Duration::from_millis(25));
        cho += 1;
    }
    assert!(cho < 400, "python không được spawn sau 10 s");
    // Cho script kịp nạp model và đẻ hai ffmpeg con qua pipe rồi mới chém.
    std::thread::sleep(std::time::Duration::from_millis(3_000));
    huy_dong_bo(None).expect("huỷ được");
    let ev2 = tho.join().expect("thợ về");
    assert_eq!(trang_thai_cua("lama-huy"), Some(TrangThai::Cancelled), "sự kiện: {ev2:?}");

    // KHÔNG MỒ CÔI: pgrep theo đường sân bắt cả python (argv có --input trong sân) lẫn ffmpeg
    // con của nó (argv có đường clip trong sân).
    let dau = san.to_string_lossy().into_owned();
    let mut con = true;
    for _ in 0..40 {
        con = con_ffmpeg_song(&dau);
        if !con {
            break;
        }
        std::thread::sleep(std::time::Duration::from_millis(100));
    }
    assert!(!con, "còn tiến trình mồ côi của đường LaMa sau cú huỷ (pgrep -f {dau})");
    assert!(!m2.ra.exists(), "cú huỷ để lại file ra cụt: {:?}", m2.ra);
    assert!(!lama::duong_part(&m2.ra).exists(), "cú huỷ để lại .part: {:?}", m2.ra);
    // Cú huỷ giết worker ⇒ sổ KHÔNG còn worker rảnh, model KHÔNG còn trong RAM.
    assert!(
        so().0.lock().map(|s| s.tho_lama.is_none() && !model_dang_nap(&s)).unwrap_or(false),
        "sau cú huỷ worker phải chết theo — không có model nào «đang nạp» sau lưng"
    );

    let _ = std::fs::remove_dir_all(&san);
}

/// WORKER BỀN (WM-01 ②) + NHẢ MODEL (WM-03) — chạy trên engine THẬT, đo trên tiến trình THẬT.
///
/// (iii) HAI clip trong MỘT lô ⇒ đúng MỘT `ModelReady` (spawn một lần), `so_viec == 2`, và
///       PID worker sống nguyên qua cả hai — «không nạp lại model giữa các clip» là bằng chứng
///       tiến trình, không phải một cờ.
/// (iv)  Hết lô ⇒ đồng hồ (truyền 1 s thay vì 90 s) giết worker: `ModelUnloaded`, PID biến mất
///       khỏi `ps`, `model_loaded == false`.
/// (v)   Lô kế sau khi nhả ⇒ `ModelLoading` + `ModelReady` LẦN NỮA với PID KHÁC — tự nạp lại,
///       không cần restart app.
/// (vi)  Lô mới tới TRƯỚC hạn ⇒ đồng hồ cũ thôi (thế hệ đổi), worker KHÔNG bị giết giữa chừng.
#[test]
fn worker_lama_ben_va_nha_model() {
    let _g = muon_so();
    let Some(dd) = duong_dep_dev() else {
        eprintln!("BỎ QUA worker_lama_ben_va_nha_model: máy này không có engine/.venv + model LaMa");
        return;
    };
    let Some(ffmpeg) = ffmpeg_fixture() else {
        eprintln!("BỎ QUA worker_lama_ben_va_nha_model: không có ffmpeg dựng fixture");
        return;
    };
    let san = std::env::temp_dir().join(format!("sky-wm-ben-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&san);
    std::fs::create_dir_all(&san).expect("tạo sân");
    let ra_dir = san.join("ra");
    std::fs::create_dir_all(&ra_dir).expect("tạo thư mục ra");
    let wm = Vung { x: 150, y: 150, w: 60, h: 40 };
    let xoa = ThamSoXoa { method: PhuongPhapXoa::Quality, ..Default::default() };
    let muc_cho = |ten: &str| {
        let f = san.join(format!("{ten}.mp4"));
        assert!(dung_clip_nho(&ffmpeg, &f, "color=c=0x707070:size=256x256:rate=8", true, 1));
        dung_muc(
            &YeuCauMuc {
                clip_id: Some(ten.into()),
                source_path: f.to_string_lossy().into_owned(),
                output_path: None,
                output_dir: Some(ra_dir.to_string_lossy().into_owned()),
                regions: vec![VungCoLyLich { vung: wm, confidence: 1.0, auto: false }],
                staging: false,
            },
            xoa,
            Some(&dd),
        )
        .expect("mục dựng được")
    };
    let pid_song = |pid: u32| {
        std::process::Command::new("ps").args(["-p", &pid.to_string()]).output()
            .map(|o| o.status.success()).unwrap_or(false)
    };
    let pid_trong_so = || so().0.lock().ok().and_then(|s| s.tho_lama.as_ref().map(|t| t.pid));

    /* ── (iii) hai clip, một worker ── */
    nap(vec![muc_cho("ben-a"), muc_cho("ben-b")]);
    let mut ev: Vec<SuKien> = Vec::new();
    vong_tho_voi(&mut |e| ev.push(e));
    assert_eq!(trang_thai_cua("ben-a"), Some(TrangThai::Done), "{ev:?}");
    assert_eq!(trang_thai_cua("ben-b"), Some(TrangThai::Done), "{ev:?}");
    let so_ready = ev.iter().filter(|e| matches!(e, SuKien::ModelReady { .. })).count();
    let so_loading = ev.iter().filter(|e| matches!(e, SuKien::ModelLoading {})).count();
    assert_eq!((so_loading, so_ready), (1, 1), "hai clip phải dùng chung MỘT lần nạp: {ev:?}");
    let pid1 = pid_trong_so().expect("hết lô thì worker phải về sổ, còn sống");
    assert!(pid_song(pid1), "worker pid {pid1} phải còn sống sau lô");
    let so_viec = so().0.lock().ok().and_then(|s| s.tho_lama.as_ref().map(|t| t.so_viec)).unwrap_or(0);
    assert_eq!(so_viec, 2, "worker phải đếm đủ 2 việc — bằng chứng không spawn lại");
    assert!(so().0.lock().map(|s| model_dang_nap(&s)).unwrap_or(false), "model_loaded phải true");
    let pid_ready = ev.iter().find_map(|e| if let SuKien::ModelReady { pid, .. } = e { Some(*pid) } else { None });
    assert_eq!(pid_ready, Some(pid1), "PID trong ModelReady phải là PID worker thật");

    /* ── (vi) lô mới tới TRƯỚC hạn: đồng hồ cũ phải thôi ── */
    let ev_dh: Arc<Mutex<Vec<SuKien>>> = Arc::new(Mutex::new(Vec::new()));
    let sink = Arc::clone(&ev_dh);
    dong_ho_nha_model(std::time::Duration::from_millis(1500), move |e| sink.lock().unwrap().push(e));
    std::thread::sleep(std::time::Duration::from_millis(300));
    // «Lô mới»: đổi thế hệ y như khoi_dong_tho, rồi chạy thêm một clip trên chính worker ấy.
    if let Ok(mut s) = so().0.lock() { s.the_he_tho = s.the_he_tho.wrapping_add(1); }
    nap(vec![muc_cho("ben-c")]);
    let mut ev3: Vec<SuKien> = Vec::new();
    vong_tho_voi(&mut |e| ev3.push(e));
    std::thread::sleep(std::time::Duration::from_millis(1800)); // qua hạn 1,5 s của đồng hồ CŨ
    assert_eq!(trang_thai_cua("ben-c"), Some(TrangThai::Done), "{ev3:?}");
    assert!(ev3.iter().all(|e| !matches!(e, SuKien::ModelLoading {})), "ben-c phải dùng lại worker cũ: {ev3:?}");
    assert!(ev_dh.lock().unwrap().is_empty(), "đồng hồ CŨ đã bị lô mới vô hiệu, không được phát ModelUnloaded");
    assert_eq!(pid_trong_so(), Some(pid1), "worker vẫn là pid {pid1}, không bị đồng hồ cũ giết");

    /* ── (iv) hết việc ⇒ nhả sau hạn ── */
    let ev_dh2: Arc<Mutex<Vec<SuKien>>> = Arc::new(Mutex::new(Vec::new()));
    let sink2 = Arc::clone(&ev_dh2);
    dong_ho_nha_model(std::time::Duration::from_millis(1000), move |e| sink2.lock().unwrap().push(e));
    let mut cho = 0;
    while cho < 120 && pid_trong_so().is_some() {
        std::thread::sleep(std::time::Duration::from_millis(50));
        cho += 1;
    }
    assert!(pid_trong_so().is_none(), "sau 1 s không việc worker phải rời sổ (đợi {} ms)", cho * 50);
    let mut con = true;
    for _ in 0..40 {
        con = pid_song(pid1);
        if !con { break; }
        std::thread::sleep(std::time::Duration::from_millis(50));
    }
    assert!(!con, "pid {pid1} vẫn sống sau khi nhả — RAM model chưa được trả");
    assert!(matches!(ev_dh2.lock().unwrap().as_slice(), [SuKien::ModelUnloaded {}]), "phải phát đúng một ModelUnloaded");
    assert!(!so().0.lock().map(|s| model_dang_nap(&s)).unwrap_or(true), "model_loaded phải false sau khi nhả");

    /* ── (v) lô kế tự nạp lại, PID mới ── */
    nap(vec![muc_cho("ben-d")]);
    let mut ev4: Vec<SuKien> = Vec::new();
    vong_tho_voi(&mut |e| ev4.push(e));
    assert_eq!(trang_thai_cua("ben-d"), Some(TrangThai::Done), "{ev4:?}");
    let pid2 = ev4.iter().find_map(|e| if let SuKien::ModelReady { pid, .. } = e { Some(*pid) } else { None })
        .expect("sau khi nhả, lô kế phải nạp lại (ModelReady): {ev4:?}");
    assert!(ev4.iter().any(|e| matches!(e, SuKien::ModelLoading {})), "phải có ModelLoading trước ModelReady");
    assert_ne!(pid2, pid1, "worker nạp lại phải là tiến trình MỚI");
    assert!(pid_song(pid2), "worker mới phải sống");

    // dọn: giết worker còn lại cho sạch máy
    if let Ok(mut s) = so().0.lock() { drop(s.tho_lama.take()); }
    let _ = std::fs::remove_dir_all(&san);
}
