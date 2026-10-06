//! Thanh tra kho model: gói nào đã cài, thiếu gì, đĩa còn bao nhiêu, cần thêm bao nhiêu.
//!
//! RULE ONE: a partial file NEVER counts as installed. Here that means every conclusion is measured
//! from the REAL DISK at the time of asking — no trust in caches or old state. The metadata file
//! `.sky-verified.json` is only a reference note, never evidence.

use std::path::{Path, PathBuf};

use super::model_manifest::{self, ManifestPackage};
use super::paths;
use super::types::{DownloadEstimate, ModelPackageId, ModelPackageState, PackageStatus};
use crate::lenh::lenh;

/// Result of the layout probe via the `h3` CLI. Split three ways because «could not run the probe»
/// is NOT «the probe says the layout is broken»: a machine that lost its build cache must not make
/// an intact 144 GB model store show as Invalid.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ProbeKq {
    /// h3 --info thoát 0 — layout đọc được.
    Hop,
    /// h3 chạy được nhưng thoát ≠ 0 — layout hỏng thật (MODEL_LAYOUT_INVALID…).
    Hong,
    /// Không tìm thấy/không chạy được binary h3 — size-check vẫn là thẩm quyền cuối.
    KhongCo,
}

/// The pinned, built and verified `h3` binary. Env `SKY_H3_BIN` overrides it for tests/other machines.
pub fn duong_h3(home: &Path) -> PathBuf {
    match std::env::var("SKY_H3_BIN") {
        Ok(p) if !p.is_empty() => PathBuf::from(p),
        _ => home.join("Library/Caches/SKYEngine/h3-metal/src/h3"),
    }
}

/// Run `h3 --info -d <root>` and read ONLY the exit status (h3's human-readable text is not a
/// stable API).
pub fn probe_h3(h3: &Path, root: &Path) -> ProbeKq {
    if !h3.is_file() {
        return ProbeKq::KhongCo;
    }
    match lenh(h3).args(["--info", "-d"]).arg(root).output() {
        Ok(out) if out.status.success() => ProbeKq::Hop,
        Ok(_) => ProbeKq::Hong,
        Err(_) => ProbeKq::KhongCo,
    }
}

/// Khám MỘT gói theo manifest — thuần đo đĩa, KHÔNG probe (probe đắt: h3 phải mở checkpoint).
/// `Verifying` không sinh ra ở đây: nó là trạng thái ĐỘNG do downloader phát trong lúc chạy.
pub fn kham_goi(root: &Path, id: ModelPackageId) -> PackageStatus {
    let goi = model_manifest::goi(id);
    kham_goi_theo(root, goi)
}

/// Thân khám tách theo `&ManifestPackage` để test dùng manifest giả nhỏ (không cần 144 GB).
pub fn kham_goi_theo(root: &Path, goi: &ManifestPackage) -> PackageStatus {
    let mut verified: u64 = 0;
    let mut partial: u64 = 0;
    let mut done: usize = 0;
    let mut lech_size = false;

    for f in &goi.files {
        let final_path = match paths::ghep_an_toan(root, &f.path) {
            Ok(p) => p,
            Err(_) => {
                // Manifest hỏng tới mức có path cấm thì cả gói là Invalid — không tải gì thêm.
                lech_size = true;
                continue;
            }
        };
        match std::fs::metadata(&final_path) {
            Ok(m) if m.is_file() && m.len() == f.size => {
                verified += f.size;
                done += 1;
            }
            Ok(m) if m.is_file() => {
                // File final TỒN TẠI nhưng sai size — hoặc đĩa hỏng hoặc ai đó ghi đè tay.
                lech_size = true;
                let _ = m;
            }
            _ => {}
        }
        if let Ok(p) = paths::duong_part(root, &goi.prefix, &f.path) {
            if let Ok(m) = std::fs::metadata(&p) {
                partial += m.len();
            }
        }
    }

    let state = if lech_size {
        ModelPackageState::Invalid
    } else if done == goi.files.len() {
        ModelPackageState::Installed
    } else if done > 0 || partial > 0 {
        ModelPackageState::Partial
    } else {
        ModelPackageState::NotInstalled
    };

    PackageStatus {
        state,
        total_bytes: goi.total_bytes,
        verified_bytes: verified,
        partial_bytes: partial,
        files_total: goi.files.len(),
        files_done: done,
    }
}

/// Inspect + probe: promote to a FINAL `Installed` only when the probe is quiet. Takes the probe as a
/// closure so tests can inject a fake result — «sizes right but probe Hong» must give `Invalid`.
pub fn kham_goi_chot(root: &Path, goi: &ManifestPackage, probe: impl FnOnce() -> ProbeKq) -> PackageStatus {
    let mut st = kham_goi_theo(root, goi);
    if st.state == ModelPackageState::Installed && probe() == ProbeKq::Hong {
        st.state = ModelPackageState::Invalid;
    }
    st
}

/// Byte TRỐNG khả dụng tại filesystem chứa `path` (leo lên tổ tiên gần nhất còn tồn tại —
/// kho model có thể chưa được tạo). `f_bavail` (phần user thường dùng được) chứ không
/// `f_bfree`: con số nói với user phải là con số user thật sự ghi được.
/// SHA-256 của một file bằng `/usr/bin/shasum` (cùng cách `sdcpp.rs` đã dùng — không kéo thêm crate
/// băm vào build). Trả chữ thường để so `eq_ignore_ascii_case` phía gọi vẫn đúng.
pub fn sha256_file(path: &Path) -> Result<String, String> {
    let ra = lenh("/usr/bin/shasum")
        .args(["-a", "256"])
        .arg(path)
        .output()
        .map_err(|e| format!("khong-kiem-duoc-sha256: {e}"))?;
    if !ra.status.success() {
        return Err("khong-kiem-duoc-sha256".into());
    }
    Ok(String::from_utf8_lossy(&ra.stdout)
        .split_whitespace()
        .next()
        .unwrap_or_default()
        .to_ascii_lowercase())
}

/// HAI ĐƯỜNG DẪN CÓ TRỎ VỀ CÙNG MỘT FILE/THƯ MỤC VẬT LÝ KHÔNG — ASTRA-AUD-002, 06/09/2026.
///
/// ══════════════════════════════════════════════════════════════════════════════════════════
/// VÌ SAO SO CHUỖI ĐƯỜNG DẪN LÀ KHÔNG ĐỦ, VÀ CÁI GIÁ LÀ MẤT MODEL
/// ══════════════════════════════════════════════════════════════════════════════════════════
/// Trên chính máy này, `/Users/Shared/AI_LIBRARY/SKY_Engine/SDCPP` và
/// `/System/Volumes/Data/Users/Shared/AI_LIBRARY/SKY_Engine/SDCPP` có CÙNG `st_dev`/`st_ino` —
/// một thư mục, hai tên (firmlink của APFS). Bộ chọn thư mục của macOS trả về tên nào là
/// chuyện của macOS. Với phép so `nguon == dich` cũ, hai tên ấy là «hai chỗ khác nhau», nên
/// `doi_file` chép model ra `<dich>.dangdoi`, `rename` bản chép ĐÈ LÊN CHÍNH NGUỒN, rồi
/// `remove_file(nguon)` xoá nốt cái vừa ghi: model biến mất, và cả size lẫn sha256 đều khớp
/// suốt dọc đường nên không phép kiểm nào kêu. Symlink thư mục và volume không phân biệt hoa
/// thường cho đúng hình dạng lỗi ấy.
///
/// `metadata` (đi theo symlink) là câu trả lời đúng: nó hỏi FILESYSTEM chứ không đọc chữ.
/// Hardlink cũng được trả lời đúng — cùng inode ⇒ cùng file ⇒ không có gì để dời.
/// Đích CHƯA TỒN TẠI thì không có inode để so; lúc ấy nó thật sự là một chỗ khác, và nhánh
/// `canonicalize` chỉ còn để trả lời cho các nền không phải unix.
pub fn cung_thuc_the(a: &Path, b: &Path) -> bool {
    if a == b {
        return true;
    }
    #[cfg(unix)]
    {
        use std::os::unix::fs::MetadataExt;
        if let (Ok(ma), Ok(mb)) = (std::fs::metadata(a), std::fs::metadata(b)) {
            return ma.dev() == mb.dev() && ma.ino() == mb.ino();
        }
    }
    match (std::fs::canonicalize(a), std::fs::canonicalize(b)) {
        (Ok(ca), Ok(cb)) => ca == cb,
        _ => false,
    }
}

/// DỜI một file model sang thư mục khác: chép theo khối 8 MB (báo tiến độ bằng số byte đã chép),
/// so kích thước (+ sha256 khi catalog có), rồi mới xoá nguồn. Chép rồi xoá thay vì `rename` vì
/// gốc mới thường nằm trên ổ khác (`/Users/Shared/AI_LIBRARY` ↔ ổ ngoài) — `rename` xuyên ổ thất bại.
/// Sai kích thước/sha ⇒ xoá bản chép dở, GIỮ nguồn, trả lỗi: không bao giờ mất model đang dùng được.
///
/// CỬA ĐẦU TIÊN LÀ DANH TÍNH, KHÔNG PHẢI TÊN (`cung_thuc_the`, xem chú thích ở trên): nguồn và
/// đích cùng một file vật lý thì việc đúng là KHÔNG LÀM GÌ, vì mọi thao tác từ đây trở xuống đều
/// tự ăn mất chính model. Cửa ấy được gác HAI LẦN — một lần trước khi chép, một lần ngay trước
/// `remove_file` — vì bước xoá là bước không hoàn tác được.
pub fn doi_file(
    nguon: &Path,
    dich: &Path,
    size: u64,
    sha256: Option<&str>,
    tien_do: &mut dyn FnMut(u64),
) -> Result<(), String> {
    use std::io::{Read, Write};
    if cung_thuc_the(nguon, dich) {
        return Ok(());
    }
    if let Some(cha) = dich.parent() {
        std::fs::create_dir_all(cha).map_err(|e| format!("khong-tao-duoc-thu-muc-dich: {e}"))?;
    }
    // Thư mục đích vừa được tạo ⇒ hỏi lại danh tính một lượt: `create_dir_all` có thể vừa hiện
    // thực hoá đúng thư mục đang chứa nguồn dưới một cái tên khác.
    if cung_thuc_the(nguon, dich) {
        return Ok(());
    }
    let tam = dich.with_extension(match dich.extension().and_then(|e| e.to_str()) {
        Some(duoi) => format!("{duoi}.dangdoi"),
        None => "dangdoi".to_string(),
    });
    // File tạm trùng nguồn thì `File::create` cắt cụt chính model trước khi đọc được byte nào.
    // Không có đường sửa an toàn ở đây — dừng và giữ nguyên mọi thứ.
    if cung_thuc_the(nguon, &tam) {
        return Err("dich-trung-file-tam: đổi tên file nguồn rồi dời lại".into());
    }
    let mut vao = std::fs::File::open(nguon).map_err(|e| format!("khong-mo-duoc-nguon: {e}"))?;
    let mut ra = std::fs::File::create(&tam).map_err(|e| format!("khong-ghi-duoc-dich: {e}"))?;
    let mut dem = vec![0u8; 8 * 1024 * 1024];
    let mut da: u64 = 0;
    loop {
        let n = vao.read(&mut dem).map_err(|e| format!("loi-doc-nguon: {e}"))?;
        if n == 0 {
            break;
        }
        ra.write_all(&dem[..n]).map_err(|e| format!("loi-ghi-dich: {e}"))?;
        da = da.saturating_add(n as u64);
        tien_do(da);
    }
    ra.flush().map_err(|e| format!("loi-ghi-dich: {e}"))?;
    drop(ra);
    let chep = std::fs::metadata(&tam).map(|m| m.len()).unwrap_or(0);
    if size > 0 && chep != size {
        let _ = std::fs::remove_file(&tam);
        return Err(format!("chép thiếu byte (đợi {size}, được {chep}) — giữ nguyên file cũ"));
    }
    if let Some(mong) = sha256 {
        if !mong.is_empty() {
            let thay = sha256_file(&tam)?;
            if !thay.eq_ignore_ascii_case(mong) {
                let _ = std::fs::remove_file(&tam);
                return Err("bản chép không khớp sha256 — giữ nguyên file cũ".into());
            }
        }
    }
    std::fs::rename(&tam, dich).map_err(|e| format!("khong-doi-ten-duoc-dich: {e}"))?;
    /* CỬA THỨ HAI, NGAY TRƯỚC BƯỚC KHÔNG HOÀN TÁC ĐƯỢC (ASTRA-AUD-002). `rename` vừa xong; nếu
       vì bất cứ lẽ gì đích hoá ra CHÍNH là nguồn (một tên thứ hai của cùng thư mục mà cửa trên
       chưa thấy vì lúc ấy đích chưa tồn tại), thì cái đang nằm ở `nguon` bây giờ là BẢN CHÉP ĐÃ
       KIỂM — xoá nó là xoá model. Giữ nguyên và báo xong: file đã ở đúng chỗ người dùng chọn. */
    if cung_thuc_the(nguon, dich) {
        return Ok(());
    }
    std::fs::remove_file(nguon).map_err(|e| format!("da-chep-xong-nhung-khong-xoa-duoc-nguon: {e}"))?;
    Ok(())
}

pub fn dung_luong_trong(path: &Path) -> u64 {
    let mut p = path;
    let ton_tai = loop {
        if p.exists() {
            break p;
        }
        match p.parent() {
            Some(cha) => p = cha,
            None => return 0,
        }
    };
    #[cfg(unix)]
    {
        use std::ffi::CString;
        use std::os::unix::ffi::OsStrExt;
        let Ok(c) = CString::new(ton_tai.as_os_str().as_bytes()) else { return 0 };
        let mut vfs: libc::statvfs = unsafe { std::mem::zeroed() };
        // SAFETY: c trỏ chuỗi NUL hợp lệ, vfs là bộ nhớ của ta — hợp đồng statvfs(3) đủ.
        if unsafe { libc::statvfs(c.as_ptr(), &mut vfs) } != 0 {
            return 0;
        }
        (vfs.f_bavail as u64).saturating_mul(vfs.f_frsize as u64)
    }
    #[cfg(not(unix))]
    {
        0
    }
}

/// Disk warning threshold for Boss's machine: below 400 GiB free after the download ⇒ warn — ONLY
/// a warning; the user still decides.
const NGUONG_CANH_BAO: u64 = 400 * 1024 * 1024 * 1024;
/// Temporary margin for filesystem metadata/journal — `.part` is renamed in place on the same
/// drive, so another 144 GB is NOT added; only a small cautious margin is kept.
const LE_TAM: u64 = 2 * 1024 * 1024 * 1024;

/// Ước tính «cần thêm bao nhiêu» từ ảnh chụp gói + đĩa trống hiện tại.
pub fn uoc_luong(goi: &PackageStatus, free_now: u64) -> DownloadEstimate {
    let da_co = goi.verified_bytes.saturating_add(goi.partial_bytes);
    let can_them = goi.total_bytes.saturating_sub(da_co).saturating_add(LE_TAM);
    let free_after = free_now.saturating_sub(can_them);
    DownloadEstimate {
        package_total_bytes: goi.total_bytes,
        already_present_bytes: da_co,
        additional_bytes_required: can_them,
        free_bytes_now: free_now,
        free_bytes_after: free_after,
        warning: free_after < NGUONG_CANH_BAO,
    }
}

/// Verification note — a REFERENCE cache, never evidence in place of measuring the disk.
pub fn ghi_dau_xac_minh(root: &Path, packages: &[&str]) {
    let json = serde_json::json!({
        "repo": model_manifest::REPO,
        "revision": model_manifest::PINNED_REVISION,
        "verifiedAt": thoi_gian_iso(),
        "packages": packages,
    });
    let _ = std::fs::write(root.join(".sky-verified.json"), json.to_string());
}

/// ISO-8601 UTC không kéo thêm crate thời gian: epoch giây là đủ cho một ghi chú tham khảo.
fn thoi_gian_iso() -> String {
    let giay = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    format!("epoch:{giay}")
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;
    use std::fs;

    /// Manifest giả 3 file nhỏ — đủ khuôn thật (có model_index.json gốc + file trong gói).
    pub(crate) fn goi_gia(dir_tien_to: &str) -> ManifestPackage {
        ManifestPackage {
            prefix: dir_tien_to.to_string(),
            files: vec![
                super::super::model_manifest::ManifestFile {
                    path: "model_index.json".into(),
                    size: 10,
                    url: "http://127.0.0.1:9/model_index.json".into(),
                },
                super::super::model_manifest::ManifestFile {
                    path: format!("{dir_tien_to}/a.bin"),
                    size: 100,
                    url: "http://127.0.0.1:9/a.bin".into(),
                },
                super::super::model_manifest::ManifestFile {
                    path: format!("{dir_tien_to}/vae/b.bin"),
                    size: 200,
                    url: "http://127.0.0.1:9/b.bin".into(),
                },
            ],
            total_bytes: 310,
        }
    }

    pub(crate) fn san_tam(ten: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("sky-mm-{}-{}", ten, std::process::id()));
        let _ = fs::remove_dir_all(&d);
        fs::create_dir_all(&d).unwrap();
        d
    }

    #[test]
    fn kham_goi_bon_trang_thai() {
        let root = san_tam("kham");
        let goi = goi_gia("FL2VA");
        // Trống → NotInstalled.
        assert_eq!(kham_goi_theo(&root, &goi).state, ModelPackageState::NotInstalled);
        // Một .part → Partial, partial_bytes đếm đúng.
        let part = root.join(".downloads/FL2VA/a.bin.part");
        fs::create_dir_all(part.parent().unwrap()).unwrap();
        fs::write(&part, vec![0u8; 40]).unwrap();
        let st = kham_goi_theo(&root, &goi);
        assert_eq!((st.state, st.partial_bytes), (ModelPackageState::Partial, 40));
        // Đủ file đúng size → Installed; file dở .part không được tính vào verified.
        fs::write(root.join("model_index.json"), vec![1u8; 10]).unwrap();
        fs::create_dir_all(root.join("FL2VA/vae")).unwrap();
        fs::write(root.join("FL2VA/a.bin"), vec![1u8; 100]).unwrap();
        fs::write(root.join("FL2VA/vae/b.bin"), vec![1u8; 200]).unwrap();
        let st = kham_goi_theo(&root, &goi);
        assert_eq!((st.state, st.verified_bytes, st.files_done), (ModelPackageState::Installed, 310, 3));
        // Final sai size → Invalid, không phải Installed thiếu.
        fs::write(root.join("FL2VA/a.bin"), vec![1u8; 99]).unwrap();
        assert_eq!(kham_goi_theo(&root, &goi).state, ModelPackageState::Invalid);
        let _ = fs::remove_dir_all(&root);
    }

    /// Every size right but the h3 probe complains → Invalid. Probe KhongCo keeps Installed (size
    /// is the final authority when h3 is absent).
    #[test]
    fn size_dung_chua_du_probe_hong_la_invalid() {
        let root = san_tam("probe");
        let goi = goi_gia("FL2VA");
        std::fs::write(root.join("model_index.json"), vec![1u8; 10]).unwrap();
        fs::create_dir_all(root.join("FL2VA/vae")).unwrap();
        fs::write(root.join("FL2VA/a.bin"), vec![1u8; 100]).unwrap();
        fs::write(root.join("FL2VA/vae/b.bin"), vec![1u8; 200]).unwrap();
        assert_eq!(kham_goi_chot(&root, &goi, || ProbeKq::Hong).state, ModelPackageState::Invalid);
        assert_eq!(kham_goi_chot(&root, &goi, || ProbeKq::Hop).state, ModelPackageState::Installed);
        assert_eq!(kham_goi_chot(&root, &goi, || ProbeKq::KhongCo).state, ModelPackageState::Installed);
        let _ = fs::remove_dir_all(&root);
    }

    /// Needed = the missing rest (+ a small margin), not the whole pack.
    #[test]
    fn uoc_luong_tru_phan_da_co() {
        let gb: u64 = 1_000_000_000;
        let st = PackageStatus {
            state: ModelPackageState::Partial,
            total_bytes: 144 * gb,
            verified_bytes: 20 * gb,
            partial_bytes: 10 * gb,
            files_total: 82,
            files_done: 12,
        };
        let e = uoc_luong(&st, 500 * gb);
        assert_eq!(e.already_present_bytes, 30 * gb);
        assert_eq!(e.additional_bytes_required, 114 * gb + super::LE_TAM);
        assert_eq!(e.free_bytes_after, 500 * gb - e.additional_bytes_required);
        // 386 GB sau tải < 400 GiB → phải cảnh báo (chỉ cảnh báo, không chặn).
        assert!(e.warning);
        let e2 = uoc_luong(&st, 560 * gb);
        assert!(!e2.warning, "560 GB trống → sau tải còn ~446 GB > 400 GiB? 446e9 > 429e9 → không cảnh báo");
    }

    #[test]
    fn dung_luong_trong_do_duoc_va_leo_len_cha() {
        let free = dung_luong_trong(Path::new("/tmp"));
        assert!(free > 0, "máy dev phải còn đĩa trống");
        let sau = dung_luong_trong(Path::new("/tmp/khong/he/ton/tai/sky"));
        assert!(sau > 0, "path chưa tồn tại phải leo lên cha mà đo");
    }
}

#[cfg(test)]
mod doi_file_tests {
    use super::*;

    #[test]
    fn doi_file_chep_roi_xoa_nguon_va_bao_tien_do() {
        let dir = std::env::temp_dir().join(format!("sky-doi-file-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let nguon = dir.join("a.bin");
        let dich = dir.join("kho-moi").join("a.bin");
        std::fs::write(&nguon, vec![7u8; 3000]).unwrap();
        let mut moc = Vec::new();
        doi_file(&nguon, &dich, 3000, None, &mut |n| moc.push(n)).unwrap();
        assert!(!nguon.exists(), "nguồn phải bị xoá sau khi chép đủ");
        assert_eq!(std::fs::metadata(&dich).unwrap().len(), 3000);
        assert_eq!(moc.last().copied(), Some(3000));
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn doi_file_sai_kich_thuoc_giu_nguon() {
        let dir = std::env::temp_dir().join(format!("sky-doi-file-sai-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let nguon = dir.join("b.bin");
        let dich = dir.join("kho-moi").join("b.bin");
        std::fs::write(&nguon, vec![1u8; 100]).unwrap();
        let kq = doi_file(&nguon, &dich, 999, None, &mut |_| {});
        assert!(kq.is_err());
        assert!(nguon.exists(), "sai kích thước thì KHÔNG được xoá nguồn");
        assert!(!dich.exists() && !dir.join("kho-moi").join("b.bin.dangdoi").exists());
        let _ = std::fs::remove_dir_all(&dir);
    }

    /* ══════════════════════════════════════════════════════════════════════════════════════
       ASTRA-AUD-002 — DỜI TỚI CÙNG THƯ MỤC VẬT LÝ QUA MỘT TÊN KHÁC
       ══════════════════════════════════════════════════════════════════════════════════════
       Fixture, KHÔNG đụng kho model thật: một thư mục tạm + một symlink trỏ vào chính nó, đúng
       hình dạng của firmlink `/Users/Shared/…` ↔ `/System/Volumes/Data/Users/Shared/…` mà audit
       đã đo trên máy này. `doi_file_cu` bên dưới là BẢN SAO Y NGUYÊN thân hàm trước 06/09 — nó
       tồn tại để phép thử tự chứng minh mình bắt được lỗi, chứ không phải xanh vì không có gì
       xảy ra. Xoá nó chỉ khi lỗi này không còn cách nào quay lại. */

    /// Bản TRƯỚC KHI SỬA — chỉ so chuỗi đường dẫn. Dùng làm ĐỐI CHỨNG ĐỎ, không phải mã sản xuất.
    fn doi_file_cu(nguon: &Path, dich: &Path) -> Result<(), String> {
        if nguon == dich {
            return Ok(());
        }
        if let Some(cha) = dich.parent() {
            std::fs::create_dir_all(cha).map_err(|e| e.to_string())?;
        }
        let tam = dich.with_extension(match dich.extension().and_then(|e| e.to_str()) {
            Some(duoi) => format!("{duoi}.dangdoi"),
            None => "dangdoi".to_string(),
        });
        std::fs::copy(nguon, &tam).map_err(|e| e.to_string())?;
        std::fs::rename(&tam, dich).map_err(|e| e.to_string())?;
        std::fs::remove_file(nguon).map_err(|e| e.to_string())?;
        Ok(())
    }

    /// `<tmp>/sky-aud002-<pid>-<nhan>/{kho, kho-alias -> kho}` + `kho/m.bin` 4096 byte.
    fn san_alias(nhan: &str) -> (std::path::PathBuf, std::path::PathBuf, std::path::PathBuf) {
        let dir = std::env::temp_dir().join(format!("sky-aud002-{}-{nhan}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let kho = dir.join("kho");
        std::fs::create_dir_all(&kho).unwrap();
        let alias = dir.join("kho-alias");
        #[cfg(unix)]
        std::os::unix::fs::symlink(&kho, &alias).unwrap();
        let m = kho.join("m.bin");
        std::fs::write(&m, vec![42u8; 4096]).unwrap();
        (dir, kho, alias)
    }

    #[test]
    fn cung_thuc_the_nhan_ra_thu_muc_qua_symlink() {
        let (dir, kho, alias) = san_alias("nhandien");
        assert!(cung_thuc_the(&kho, &alias), "symlink thư mục phải là CÙNG thư mục");
        assert!(cung_thuc_the(&kho.join("m.bin"), &alias.join("m.bin")), "cùng file qua hai tên");
        assert!(!cung_thuc_the(&kho.join("m.bin"), &dir.join("khac").join("m.bin")), "đích chưa tồn tại ⇒ khác");
        std::fs::create_dir_all(dir.join("khac")).unwrap();
        std::fs::write(dir.join("khac").join("m.bin"), vec![42u8; 4096]).unwrap();
        assert!(
            !cung_thuc_the(&kho.join("m.bin"), &dir.join("khac").join("m.bin")),
            "hai file khác nhau dù NỘI DUNG y hệt ⇒ vẫn phải là khác (size/sha không nói được danh tính)"
        );
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn doi_file_qua_alias_giu_nguyen_model() {
        let (dir, kho, alias) = san_alias("giu");
        let nguon = kho.join("m.bin");
        let dich = alias.join("m.bin");
        let truoc = std::fs::read(&nguon).unwrap();

        doi_file(&nguon, &dich, 4096, None, &mut |_| {}).expect("dời tới chính nó phải là no-op, không phải lỗi");

        assert!(nguon.exists(), "MODEL PHẢI CÒN — đây chính là ASTRA-AUD-002");
        assert_eq!(std::fs::read(&nguon).unwrap(), truoc, "byte của model không được đổi");
        assert!(!kho.join("m.bin.dangdoi").exists(), "không được để lại file tạm");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn doi_chung_do_ban_cu_xoa_mat_model() {
        let (dir, kho, alias) = san_alias("dochung");
        let nguon = kho.join("m.bin");
        // Bản cũ chạy trót lọt (Ok) và để lại một thư mục KHÔNG còn model.
        let kq = doi_file_cu(&nguon, &alias.join("m.bin"));
        assert!(
            kq.is_ok() && !nguon.exists(),
            "ĐỐI CHỨNG ĐỎ hỏng: bản cũ phải xoá mất model thì phép trên mới có nghĩa (kq={kq:?}, còn={})",
            nguon.exists()
        );
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn doi_file_tren_volume_khong_phan_biet_hoa_thuong() {
        let (dir, kho, _alias) = san_alias("hoathuong");
        let nguon = kho.join("m.bin");
        let hoa = kho.join("M.BIN");
        // Chỉ có nghĩa trên filesystem KHÔNG phân biệt hoa thường (APFS mặc định của macOS).
        if !hoa.exists() {
            let _ = std::fs::remove_dir_all(&dir);
            return;
        }
        doi_file(&nguon, &hoa, 4096, None, &mut |_| {}).expect("cùng file qua hai cách viết ⇒ no-op");
        assert!(nguon.exists() && std::fs::metadata(&nguon).unwrap().len() == 4096);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn doi_file_sang_thu_muc_that_khac_van_dời_duoc() {
        // Hồi quy: cửa danh tính KHÔNG được chặn thao tác dời hợp lệ.
        let (dir, kho, _alias) = san_alias("thatkhac");
        let nguon = kho.join("m.bin");
        let dich = dir.join("kho-that-khac").join("m.bin");
        doi_file(&nguon, &dich, 4096, None, &mut |_| {}).unwrap();
        assert!(!nguon.exists(), "dời thật thì nguồn phải đi");
        assert_eq!(std::fs::metadata(&dich).unwrap().len(), 4096);
        let _ = std::fs::remove_dir_all(&dir);
    }
}
