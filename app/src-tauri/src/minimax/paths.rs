//! Đường dẫn kho model + ghép path AN TOÀN + cài đặt máy (model root, license).
//!
//! VÌ SAO GHÉP PATH PHẢI QUA MỘT CỬA: manifest là dữ liệu — dù ta tự sinh nó, luật phòng thủ
//! của audit 17/08 vẫn áp: một path `../…` lọt vào là curl GHI FILE RA NGOÀI kho model với
//! quyền của app. `ghep_an_toan` là cửa duy nhất biến «path tương đối trong manifest» thành
//! «đường tuyệt đối trên đĩa», và nó từ chối mọi thành phần không phải tên thư mục/file thường.

use serde::{Deserialize, Serialize};
use std::path::{Component, Path, PathBuf};

use super::types::LoiModel;

/// KHO CHUNG của máy — nơi Đại ca xếp mọi model AI (lệnh 28/08: «phần model AI của MiniMax cần
/// để trong AI_LIBRARY/SKY_Engine»). Đặt ở `/Users/Shared` chứ không trong home vì đó là kho
/// dùng chung cho cả máy, cạnh các kho model khác (ComfyUI · IMAGE · LLM · VIDEO…).
pub const KHO_CHUNG: &str = "/Users/Shared/AI_LIBRARY/SKY_Engine";

/// Kho model CŨ (trước 28/08) — nay thường là symlink trỏ sang `KHO_CHUNG`, nhưng trên máy của
/// người dùng đã tải model trước đợt dời kho thì nó là chỗ chứa THẬT của 268 GB.
pub fn kho_cu_mac_dinh(home: &Path) -> PathBuf {
    home.join("Library/Application Support/SKY Engine/Models/MiniMax-H3")
}

/// Kho này có model không — «có» nghĩa là thấy ít nhất một thư mục gói. Cố ý KHÔNG đo đủ/thiếu
/// (việc đó của `models::kham_goi`, và nó tốn hàng chục lần `stat`): câu hỏi ở đây chỉ là «chỗ
/// nào đang chứa của người dùng», và một thư mục `FL2VA/` dù dở dang cũng là câu trả lời «chỗ này».
fn kho_co_model(root: &Path) -> bool {
    root.join("FL2VA").is_dir() || root.join("Ref2VA").is_dir()
}

/// The DEFAULT model store folder on macOS (`WS-MINIMAX.md` §3.1). A PURE function of the given
/// `home`, so tests do not depend on the machine; callers take home from `app.path().home_dir()`.
pub fn kho_mac_dinh(home: &Path) -> PathBuf {
    let chung = Path::new(KHO_CHUNG).join("MiniMax-H3");
    let co_kho_chung = Path::new(KHO_CHUNG).is_dir();
    let chi_kho_cu_co_model = !kho_co_model(&chung) && kho_co_model(&kho_cu_mac_dinh(home));
    kho_mac_dinh_voi(home, co_kho_chung, chi_kho_cu_co_model)
}

/// Nhân THUẦN của `kho_mac_dinh` — tách ra để test được mọi nhánh mà không phụ thuộc đĩa.
///
/// VÌ SAO CÓ NHÁNH RƠI VỀ HOME: kho chung là chỗ của MÁY NÀY (Đại ca tự dựng cây AI_LIBRARY).
/// Máy khách chưa có thư mục đó thì app vẫn phải chạy, nên rơi về chỗ cũ trong Application
/// Support. Người dùng đổi chỗ để model trong Control Center thì đường đã chọn thắng cả hai —
/// nó nằm trong `minimax-settings.json`, xem `duong_cai_dat`.
///
/// VÌ SAO CÓ THÊM `chi_kho_cu_co_model` (mũi SĂN BUG 28/08): bản trước chọn kho CHỈ theo «thư mục
/// `/Users/Shared/AI_LIBRARY/SKY_Engine` có tồn tại không» — một câu hỏi về MỘT THƯ MỤC KHÔNG
/// LIÊN QUAN. Máy của một người đã tải xong 268 GB vào kho cũ, rồi một ngày thư mục AI_LIBRARY
/// mọc ra (cài thêm một công cụ khác, gắn một ổ có sẵn cây đó), là app im lặng đổi kho mặc định
/// sang một chỗ TRỐNG: hai thẻ model hiện «Chưa cài», nút mời tải lại 268 GB, và 268 GB cũ nằm
/// đó không ai trỏ tới. Không lỗi, không cảnh báo — đúng loại hỏng tệ nhất. Nay kho chung chỉ
/// thắng khi nó cũng có model, HOẶC khi kho cũ cũng chẳng có gì (máy mới — chỗ mới là đúng chỗ).
/// Luật: `docs/BAY-NATIVE.md` §N3.
pub fn kho_mac_dinh_voi(home: &Path, co_kho_chung: bool, chi_kho_cu_co_model: bool) -> PathBuf {
    if cfg!(target_os = "macos") {
        if co_kho_chung && !chi_kho_cu_co_model {
            return Path::new(KHO_CHUNG).join("MiniMax-H3");
        }
        kho_cu_mac_dinh(home)
    } else {
        // Windows HOÃN (lệnh 24/08) — nhánh này chỉ để crate build đủ nền, chưa là hợp đồng.
        home.join(".local/share/sky-engine/Models/MiniMax-H3")
    }
}

/// File cài đặt máy của MiniMax — nằm CẠNH kho mặc định chứ không trong kho: user đổi model
/// root sang ổ ngoài thì cài đặt (trong đó có chính cái root đó) phải còn ở máy để lần mở sau
/// biết đường tìm.
pub fn duong_cai_dat(home: &Path) -> PathBuf {
    if cfg!(target_os = "macos") {
        home.join("Library/Application Support/SKY Engine/minimax-settings.json")
    } else {
        home.join(".local/share/sky-engine/minimax-settings.json")
    }
}

/// Ghép `rel` (path tương đối từ manifest) vào dưới `root`. Từ chối: path rỗng, tuyệt đối,
/// chứa `..`/`.`, chứa backslash (kẻ giả dạng separator trên Windows), hay prefix ổ đĩa.
pub fn ghep_an_toan(root: &Path, rel: &str) -> Result<PathBuf, LoiModel> {
    let tu_choi = |ly_do: &str| Err(LoiModel::moi("BAD_PATH", format!("path manifest '{rel}' bị chặn: {ly_do}")));
    if rel.is_empty() {
        return tu_choi("rỗng");
    }
    if rel.contains('\\') {
        return tu_choi("chứa backslash");
    }
    let p = Path::new(rel);
    if p.is_absolute() {
        return tu_choi("path tuyệt đối");
    }
    // Soát theo CHUỖI trước: `components()` của Rust tự nuốt `./` ở giữa path (chuẩn hoá),
    // tức "FL2VA/./x" sẽ lọt qua vòng components — mà một manifest tử tế không bao giờ chứa
    // segment rỗng/`.`/`..`, nên thấy là chặn thẳng thay vì chuẩn hoá hộ.
    if rel.split('/').any(|seg| seg.is_empty() || seg == "." || seg == "..") {
        return tu_choi("chứa segment rỗng, ./ hoặc ../");
    }
    for c in p.components() {
        match c {
            Component::Normal(_) => {}
            _ => return tu_choi("chứa thành phần ../ ./ hoặc prefix"),
        }
    }
    Ok(root.join(p))
}

/// Path tương đối BÊN TRONG một gói: manifest ghi `FL2VA/vae/x.safetensors` — trong sân
/// `.downloads/FL2VA/` thì chỉ cần `vae/x.safetensors`. `model_index.json` (file gốc dùng
/// chung) giữ nguyên tên.
pub fn rel_trong_goi<'a>(prefix: &str, rel: &'a str) -> &'a str {
    rel.strip_prefix(&format!("{prefix}/")).unwrap_or(rel)
}

/// Đường `.part` của một file manifest: `<root>/.downloads/<prefix>/<rel-trong-gói>.part`.
/// One area per PACK, so «Cancel» deletes exactly one folder without touching the other pack.
pub fn duong_part(root: &Path, prefix: &str, rel: &str) -> Result<PathBuf, LoiModel> {
    let trong_goi = rel_trong_goi(prefix, rel);
    let p = ghep_an_toan(&root.join(".downloads").join(prefix), trong_goi)?;
    Ok(PathBuf::from(format!("{}.part", p.display())))
}

// ─────────────────────────────────────────────────────────────────────────────────────────────
// Cài đặt máy
// ─────────────────────────────────────────────────────────────────────────────────────────────

/// Cài đặt máy của Model Manager. Thiếu file/hỏng JSON đều về default — mất cài đặt chỉ là
/// quay về kho mặc định, không bao giờ là lý do app không mở.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", default)]
pub struct CaiDat {
    /// Kho model user tự chọn — `None` = dùng `kho_mac_dinh`.
    pub model_root: Option<PathBuf>,
    /// The licence revision the user HAS accepted. Compared EXACTLY with the current pin — never
    /// infer «accepted the old one, so the new one too».
    pub accepted_model_license_revision: Option<String>,
    /// The video output folder the user chose — `None` = `thu_muc_xuat_mac_dinh`. It shares a file
    /// with model_root because both are MACHINE configuration, read at app start.
    pub output_dir: Option<PathBuf>,
}

/// The DEFAULT video output folder — `~/Movies/SKY Engine/MiniMax/`.
pub fn thu_muc_xuat_mac_dinh(home: &Path) -> PathBuf {
    home.join("Movies/SKY Engine/MiniMax")
}

/// Thư mục xuất hiện hành = user chọn (nếu tuyệt đối) hoặc mặc định — cùng luật `kho_hien_hanh`.
pub fn thu_muc_xuat_hien_hanh(home: &Path, cai_dat: &CaiDat) -> PathBuf {
    match &cai_dat.output_dir {
        Some(p) if p.is_absolute() => p.clone(),
        _ => thu_muc_xuat_mac_dinh(home),
    }
}

/// SAFE output file name: `H3_YYYY-MM-DD_HHMMSS_<short-id>.mp4`.
///
/// VÌ SAO KHÔNG NHÉT PROMPT VÀO TÊN: prompt là văn bản tự do — dấu `/`, `..`, emoji, 500 ký tự —
/// mỗi thứ là một ca hỏng tên file riêng; thời điểm + id ngắn đã đủ tìm lại (prompt đầy đủ nằm
/// trong history). `gio` là chuỗi từ `gio_hien_tai()` («YYYY-MM-DD HH:MM:SS»); mọi ký tự khác
/// chữ số/`-` bị quy về `_`/bỏ, nên hàm KHÔNG THỂ sinh separator dù đầu vào có rác.
pub fn ten_file_xuat(gio: &str, id_ngan: &str) -> String {
    let (stamp, id) = mocgio_va_id(gio, id_ngan);
    format!("H3_{stamp}_{id}.mp4")
}

/// Tên file của một lượt PHÓNG TO (28/08, mũi UPSCALE): `H3_…_<id>_x2.mp4`.
///
/// Cùng phép lọc với `ten_file_xuat` — một hàm lọc, hai chỗ gọi, nên không có đường cho một
/// trong hai bản âm thầm nhận thêm một ký tự separator. Hậu tố `_x<mức>` là thứ DUY NHẤT khác:
/// trong thư mục xuất, bản gốc và bản đã phóng nằm cạnh nhau cùng một mốc giờ, và không có hậu
/// tố thì phải mở từng file mới biết cái nào là cái nào. `muc` đi qua `format!` như một số nên
/// không mang được ký tự lạ vào tên.
pub fn ten_file_phong_to(gio: &str, id_ngan: &str, muc: u32) -> String {
    let (stamp, id) = mocgio_va_id(gio, id_ngan);
    format!("H3_{stamp}_{id}_x{muc}.mp4")
}

/// Mốc giờ + id đã LỌC SẠCH — phần chung của hai hàm tên file ở trên.
fn mocgio_va_id(gio: &str, id_ngan: &str) -> (String, String) {
    let stamp: String = gio
        .chars()
        .filter(|c| *c != ':')
        .map(|c| if c == ' ' { '_' } else { c })
        .filter(|c| c.is_ascii_digit() || *c == '-' || *c == '_')
        .collect();
    let id: String = id_ngan.chars().filter(|c| c.is_ascii_alphanumeric()).collect();
    (stamp, id)
}

pub fn doc_cai_dat(duong: &Path) -> CaiDat {
    std::fs::read_to_string(duong)
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default()
}

/// Ghi ATOMIC (tmp + rename cùng thư mục) — app chết giữa cú ghi không được để lại JSON cụt
/// nuốt mất model root đã chọn (đúng khuôn check:phien:atomic của Retouch).
pub fn ghi_cai_dat(duong: &Path, cai_dat: &CaiDat) -> Result<(), LoiModel> {
    let cha = duong.parent().ok_or_else(|| LoiModel::moi("BAD_PATH", "file cài đặt không có thư mục cha"))?;
    std::fs::create_dir_all(cha).map_err(|e| LoiModel::moi("IO_ERROR", format!("không tạo được {}: {e}", cha.display())))?;
    let tmp = duong.with_extension("json.tmp");
    let json = serde_json::to_string_pretty(cai_dat).expect("CaiDat luôn serialize được");
    std::fs::write(&tmp, json).map_err(|e| LoiModel::moi("IO_ERROR", format!("không ghi được {}: {e}", tmp.display())))?;
    std::fs::rename(&tmp, duong).map_err(|e| LoiModel::moi("IO_ERROR", format!("không rename được cài đặt: {e}")))?;
    Ok(())
}

/// Kho model hiện hành = kho user chọn (nếu còn hợp lệ về hình thức) hoặc kho mặc định.
pub fn kho_hien_hanh(home: &Path, cai_dat: &CaiDat) -> PathBuf {
    match &cai_dat.model_root {
        Some(p) if p.is_absolute() => p.clone(),
        _ => kho_mac_dinh(home),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn kho_mac_dinh_dung_spec() {
        // Máy KHÔNG có kho chung: rơi về Application Support như trước 28/08. Gọi bản THUẦN
        // (`_voi`) chứ đừng gọi `kho_mac_dinh` — nó sờ đĩa thật, nên trên máy Đại ca (đã có
        // AI_LIBRARY) phép sẽ đỏ oan; chính chỗ này vấp 28/08.
        let root = kho_mac_dinh_voi(Path::new("/Users/thu"), false, false);
        #[cfg(target_os = "macos")]
        assert_eq!(root, Path::new("/Users/thu/Library/Application Support/SKY Engine/Models/MiniMax-H3"));
        // Máy CÓ kho chung (máy Đại ca) thì model nằm trong AI_LIBRARY, không đụng home.
        let chung = kho_mac_dinh_voi(Path::new("/Users/thu"), true, false);
        assert_eq!(chung, Path::new("/Users/Shared/AI_LIBRARY/SKY_Engine/MiniMax-H3"));
        let _ = root;
    }

    /// SĂN BUG 28/08 (mũi BUG-A, nghi phạm 1). Máy của một người đã tải xong 268 GB vào kho CŨ,
    /// rồi thư mục `/Users/Shared/AI_LIBRARY/SKY_Engine` mọc ra vì một lý do chẳng liên quan
    /// (cài thêm công cụ khác, gắn một ổ có sẵn cây đó). Bản trước chỉ hỏi «thư mục ấy có tồn
    /// tại không» nên kho mặc định nhảy sang chỗ TRỐNG: hai thẻ model hiện «Chưa cài» và app
    /// mời tải lại 268 GB, còn 268 GB cũ thì không ai trỏ tới nữa. Kho chung chỉ được thắng khi
    /// nó CÓ model, hoặc khi kho cũ cũng chẳng có gì.
    #[test]
    fn kho_chung_rong_khong_cuop_kho_cu_dang_co_model() {
        let home = Path::new("/Users/thu");
        let cu = kho_cu_mac_dinh(home);
        let chung = Path::new(KHO_CHUNG).join("MiniMax-H3");
        // AI_LIBRARY có mặt nhưng TRỐNG, model nằm ở kho cũ → phải giữ kho cũ.
        assert_eq!(kho_mac_dinh_voi(home, true, true), cu);
        // AI_LIBRARY có model → nó thắng (máy Đại ca sau đợt dời kho 28/08).
        assert_eq!(kho_mac_dinh_voi(home, true, false), chung);
        // Máy MỚI: chưa bên nào có gì, kho chung có mặt → chỗ mới là đúng chỗ.
        assert_eq!(kho_mac_dinh_voi(home, true, false), chung);
        // Không có AI_LIBRARY thì mọi đường đều về kho cũ, kể cả khi kho cũ trống.
        assert_eq!(kho_mac_dinh_voi(home, false, false), cu);
        assert_eq!(kho_mac_dinh_voi(home, false, true), cu);
    }

    /// `kho_co_model` là phép ĐO chứ không phải phỏng đoán: thư mục rỗng không phải là «có model».
    #[test]
    fn kho_co_model_do_bang_thu_muc_goi() {
        let d = std::env::temp_dir().join(format!("sky-mm-cokho-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&d);
        std::fs::create_dir_all(&d).unwrap();
        assert!(!kho_co_model(&d), "thư mục rỗng không phải kho có model");
        std::fs::create_dir_all(d.join("Ref2VA")).unwrap();
        assert!(kho_co_model(&d), "có thư mục gói là có model (dù dở dang)");
        let _ = std::fs::remove_dir_all(&d);
    }

    /// The three forbidden cases + backslash. A valid path passes through unchanged.
    #[test]
    fn ghep_an_toan_chan_duong_cam() {
        let root = Path::new("/kho");
        for xau in ["../escape", "FL2VA/../../escape", "/absolute/path", "", "a\\b", "./a", "FL2VA/./x"] {
            assert!(ghep_an_toan(root, xau).is_err(), "phải chặn '{xau}'");
        }
        assert_eq!(ghep_an_toan(root, "FL2VA/vae/x.st").unwrap(), Path::new("/kho/FL2VA/vae/x.st"));
    }

    #[test]
    fn duong_part_nam_trong_san_goi() {
        let root = Path::new("/kho");
        let p = duong_part(root, "FL2VA", "FL2VA/vae/x.st").unwrap();
        assert_eq!(p, Path::new("/kho/.downloads/FL2VA/vae/x.st.part"));
        // File gốc dùng chung vẫn vào sân của gói đang tải — cancel gói nào dọn sân gói đó.
        let p = duong_part(root, "FL2VA", "model_index.json").unwrap();
        assert_eq!(p, Path::new("/kho/.downloads/FL2VA/model_index.json.part"));
        assert!(duong_part(root, "FL2VA", "FL2VA/../x").is_err());
    }

    /// Round-trip of a path with spaces + Vietnamese; a broken JSON falls back to the default
    /// instead of blowing up.
    #[test]
    fn cai_dat_roundtrip_tieng_viet() {
        let dir = std::env::temp_dir().join(format!("sky-minimax-test-{}", std::process::id()));
        let duong = dir.join("minimax-settings.json");
        let cd = CaiDat {
            model_root: Some(PathBuf::from("/Volumes/AI Models/MiniMax H3 Việt Nam")),
            accepted_model_license_revision: Some(super::super::model_manifest::PINNED_REVISION.into()),
            // A parent folder WITH SPACES + VIETNAMESE must round-trip unchanged.
            output_dir: Some(PathBuf::from("/Users/thu/Phim Xuất/Video AI")),
        };
        ghi_cai_dat(&duong, &cd).unwrap();
        assert_eq!(doc_cai_dat(&duong), cd);
        assert_eq!(kho_hien_hanh(Path::new("/Users/x"), &cd), Path::new("/Volumes/AI Models/MiniMax H3 Việt Nam"));
        std::fs::write(&duong, "{cụt").unwrap();
        assert_eq!(doc_cai_dat(&duong), CaiDat::default());
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// Output folder — the default is right, an absolute override wins, a relative path counts as
    /// absent (never join it into an unpredictable write location).
    #[test]
    fn thu_muc_xuat_theo_cai_dat() {
        let home = Path::new("/Users/thu");
        assert_eq!(thu_muc_xuat_hien_hanh(home, &CaiDat::default()), Path::new("/Users/thu/Movies/SKY Engine/MiniMax"));
        let cd = CaiDat { output_dir: Some(PathBuf::from("/Volumes/Ổ Ngoài/Video Mới")), ..CaiDat::default() };
        assert_eq!(thu_muc_xuat_hien_hanh(home, &cd), Path::new("/Volumes/Ổ Ngoài/Video Mới"));
        let xau = CaiDat { output_dir: Some(PathBuf::from("relative/đường")), ..CaiDat::default() };
        assert_eq!(thu_muc_xuat_hien_hanh(home, &xau), thu_muc_xuat_mac_dinh(home));
    }

    /// Output file name — no prompt, no separator, even garbage input cannot produce `../`; two
    /// different ids give two different names (the collision guard).
    #[test]
    fn ten_file_xuat_an_toan() {
        assert_eq!(ten_file_xuat("2026-08-27 23:45:01", "a1b2c3"), "H3_2026-08-27_234501_a1b2c3.mp4");
        // Rác trong id (kẻ tấn công tưởng tượng): mọi ký tự ngoài [a-zA-Z0-9] bị lọc sạch.
        assert_eq!(ten_file_xuat("2026-08-27 23:45:01", "../x/../"), "H3_2026-08-27_234501_x.mp4");
        assert!(!ten_file_xuat("..// giờ lạ", "id").contains('/'));
        assert_ne!(ten_file_xuat("2026-08-27 23:45:01", "aaaaaa"), ten_file_xuat("2026-08-27 23:45:01", "bbbbbb"));
        // Bản PHÓNG TO: cùng phép lọc, thêm hậu tố mức — và KHÔNG đụng tên của bản gốc.
        assert_eq!(ten_file_phong_to("2026-08-27 23:45:01", "a1b2c3", 2), "H3_2026-08-27_234501_a1b2c3_x2.mp4");
        assert_eq!(ten_file_phong_to("2026-08-27 23:45:01", "a1b2c3", 4), "H3_2026-08-27_234501_a1b2c3_x4.mp4");
        assert_ne!(
            ten_file_phong_to("2026-08-27 23:45:01", "a1b2c3", 2),
            ten_file_xuat("2026-08-27 23:45:01", "a1b2c3")
        );
        assert!(!ten_file_phong_to("..// giờ lạ", "../x/../", 4).contains('/'));
    }
}
