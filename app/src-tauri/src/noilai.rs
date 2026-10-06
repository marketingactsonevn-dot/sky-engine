//! NỐI LẠI NGUỒN MẤT THEO THƯ MỤC — phần native (HM-FC-04).
//!
//! Mở một `.fastcut.json` mà ổ ngoài đã đổi tên, hay dự án chép sang máy khác: mọi đường dẫn trong
//! file trỏ vào hư không. Người dựng chọn MỘT thư mục, app tìm lại từng file trong đó.
//!
//! =================================================================================================
//! CHIA VIỆC: RUST CHỈ ĐI BỘ VÀ BÁO TÊN — QUYẾT ĐỊNH «FILE NÀO LÀ FILE NÀO» Ở PHÍA TS
//! =================================================================================================
//! File này làm đúng hai việc webview không tự làm được: hỏi đĩa file nào còn/mất
//! (`loc_file_thieu`), và đi bộ một cây thư mục để nhặt những file có TÊN đang cần tìm
//! (`tim_file_theo_ten`) — kèm dung lượng của chúng. Nó KHÔNG chọn ứng viên: luật khớp
//! (tên → dung lượng → thời lượng → hỏi người dùng) sống MỘT chỗ ở `app/src/cut/core/noiLaiNguon.ts`,
//! thuần, gate node gọi được, và thời lượng thì đo bằng chính `probe_source` app đang dùng — không
//! một phép ffprobe thứ hai với bộ cờ hơi khác (cùng lý do `probe_source_blocking` là `pub(crate)`).
//!
//! =================================================================================================
//! THAM KHẢO — Concat (AGPL-3.0) `src/crates/concat/src/panes/relink.rs:54-140`, HỌC Ý, VIẾT LẠI
//! =================================================================================================
//! Bản ấy: chọn thư mục, duyệt bằng một ngăn xếp, dựng chỉ mục tên → đường «first-match-wins», khớp
//! CHỈ theo tên. Bốn chỗ bản này làm khác, và mỗi chỗ là một lỗi có thật của cách kia:
//!   1. **Không «first-match-wins».** Hai máy quay cùng đặt `C0001.MP4`; lấy file gặp trước là nối
//!      nhầm máy im lặng (chú thích «closest to root» của bản ấy cũng sai — ngăn xếp là DFS). Ở đây
//!      MỌI file trùng tên đều được trả về, và người gọi quyết bằng dung lượng/thời lượng/hỏi.
//!   2. **Không theo symlink thư mục.** `path.is_dir()` đi theo symlink, nên một liên kết trỏ ngược
//!      lên cha là vòng lặp vô tận. `DirEntry::file_type()` KHÔNG đi theo; symlink trỏ tới FILE thì
//!      vẫn nhận (hỏi `metadata` đã đi theo), symlink trỏ tới thư mục thì bỏ.
//!   3. **Có trần và có huỷ.** Chọn nhầm `/` hay một ổ mạng 2 triệu file thì bản kia treo luồng
//!      giao diện tới khi xong. Ở đây: `spawn_blocking` (lệnh chạm đĩa phải async — gate
//!      `check:rust:khuon`), trần `TRAN_MUC_QUET` mục, và cú Huỷ đi qua sổ `cut::Running` như mọi
//!      việc dài khác của Fast Cut (`cancel_cut(taskId)`, không lệnh huỷ riêng để mà lệch).
//!   4. **Bỏ mục ẩn** (`.Spotlight-V100`, `.Trashes`, `._C0001.MP4` của exFAT…) — `._C0001.MP4` là
//!      cái bẫy cụ thể: cùng đuôi, gần cùng tên, 4 KB rác AppleDouble.
//!
//! So tên KHÔNG phân biệt hoa/thường: ổ exFAT/FAT của thẻ máy quay hay đổi hoa thường khi chép qua
//! công cụ khác, còn điều kiện dung lượng (bắt buộc với nguồn chính) mới là thứ chặn nhầm. Dạng
//! Unicode (NFC/NFD — tên tiếng Việt trên ổ HFS+ cũ) thì phía TS gửi SẴN cả hai dạng, vì std không
//! có phép chuẩn hoá, và thêm một crate chỉ cho việc ấy là thêm một phụ thuộc phải ghim theo bản cài.

use std::collections::HashMap;
use std::path::{Path, PathBuf};

use serde::Serialize;
use tauri::State;

use crate::cut::Running;

/// Trần số MỤC (file + thư mục) một lượt quét chịu đi qua. Chọn nhầm cả ổ hệ thống là vài triệu
/// mục; 200 000 là dư cho mọi ổ footage của một studio (đo 24/09: 50 000 mục ≈ vài trăm ms trên
/// SSD — xem `noilai_do_thoi_gian_50k`) mà vẫn chặn được cú chọn nhầm trước khi người dùng nghĩ
/// app treo. Chạm trần thì trả những gì đã thấy + cờ `chamTran` để hộp thoại nói ra.
pub const TRAN_MUC_QUET: u64 = 200_000;

/// Hỏi sổ huỷ sau mỗi chừng này mục — một lần khoá Mutex mỗi 256 mục là không đo ra được giá, mà
/// cú Huỷ vẫn ăn trong vài ms.
const NHIP_HOI_HUY: u64 = 256;

/// Một file trong thư mục quét có tên trùng một tên đang tìm.
#[derive(Serialize, Debug, Clone, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct UngVien {
    /// ĐÚNG chuỗi tên phía TS đã gửi mà file này khớp (không phải tên trên đĩa) — người gọi tra
    /// ngược bằng nó, không phải tự so hoa/thường lần hai.
    ten: String,
    duong: String,
    size_bytes: u64,
}

/// Kết quả một lượt quét.
#[derive(Serialize, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct KetQuaQuet {
    ung_vien: Vec<UngVien>,
    /// Số mục (file + thư mục, không kể mục ẩn) đã đi qua.
    so_muc: u64,
    /// Dừng vì chạm `TRAN_MUC_QUET` — kết quả THIẾU, hộp thoại phải nói thế.
    cham_tran: bool,
    /// Dừng vì cú Huỷ.
    da_huy: bool,
    /// Thư mục không mở được (quyền, ổ rớt giữa chừng) — bỏ qua, đếm để nói ra.
    so_thu_muc_loi: u64,
}

fn la_muc_an(ten: &str) -> bool {
    ten.starts_with('.')
}

/// Đi bộ `goc`, nhặt mọi file có tên (không phân biệt hoa/thường) nằm trong `ten`.
///
/// Thuần theo nghĩa test được: không `AppHandle`, không sổ — `huy` là một câu hỏi, `tran` là một
/// con số. Ngăn xếp, không đệ quy: cây sâu 10 000 tầng (có thật trên ổ hỏng) không được làm tràn
/// stack của luồng blocking.
pub(crate) fn quet_ten(goc: &Path, ten: &[String], tran: u64, huy: &dyn Fn() -> bool) -> KetQuaQuet {
    // tên-thường → các chuỗi gốc đã gửi (hai chuỗi khác nhau có thể cùng một dạng thường).
    let mut can: HashMap<String, Vec<&String>> = HashMap::new();
    for t in ten {
        can.entry(t.to_lowercase()).or_default().push(t);
    }

    let mut kq = KetQuaQuet::default();
    if can.is_empty() {
        return kq;
    }

    let mut ngan: Vec<PathBuf> = vec![goc.to_path_buf()];
    'di: while let Some(thu_muc) = ngan.pop() {
        let Ok(muc) = std::fs::read_dir(&thu_muc) else {
            kq.so_thu_muc_loi += 1;
            continue;
        };
        for m in muc.flatten() {
            let ten_tren_dia = m.file_name();
            let ten_tren_dia = ten_tren_dia.to_string_lossy();
            if la_muc_an(&ten_tren_dia) {
                continue;
            }
            kq.so_muc += 1;
            if kq.so_muc > tran {
                kq.so_muc = tran;
                kq.cham_tran = true;
                break 'di;
            }
            if kq.so_muc % NHIP_HOI_HUY == 0 && huy() {
                kq.da_huy = true;
                break 'di;
            }
            let Ok(kieu) = m.file_type() else { continue };
            if kieu.is_dir() {
                ngan.push(m.path());
                continue;
            }
            // Chỉ hỏi dung lượng khi TÊN đã trúng: một `stat` cho mỗi file của cả ổ là phần lớn
            // thời gian quét, và 99,9 % file không phải thứ ta tìm.
            let Some(goc_gui) = can.get(&ten_tren_dia.to_lowercase()) else { continue };
            let duong = m.path();
            // `metadata` (không phải `symlink_metadata`) ĐI THEO symlink: symlink trỏ tới file thì
            // nhận với dung lượng của file thật; trỏ tới thư mục / trỏ vào hư không thì bỏ.
            let Ok(meta) = std::fs::metadata(&duong) else { continue };
            if !meta.is_file() {
                continue;
            }
            for t in goc_gui {
                kq.ung_vien.push(UngVien {
                    ten: (*t).clone(),
                    duong: duong.to_string_lossy().into_owned(),
                    size_bytes: meta.len(),
                });
            }
        }
    }
    kq
}

/// Quét `thu_muc` tìm các file mang một trong các `ten`. Huỷ bằng `cancel_cut(task_id)`.
///
/// `async` + `spawn_blocking`: đi bộ một ổ ngoài là việc chặn hàng giây (luật `check:rust:khuon`
/// RK-01/RK-03 — lệnh đồng bộ chạm đĩa chạy trên LUỒNG CHÍNH của webview). Việc này không có tiến
/// trình con nào để giết, nên nó tự hỏi SỔ MỘ của `Running` giữa chừng: `cancel_cut` không thấy
/// child thì ghi tên vào sổ mộ, và `Running::da_huy` đọc đúng sổ ấy.
#[tauri::command]
pub async fn tim_file_theo_ten(
    running: State<'_, Running>,
    task_id: String,
    thu_muc: String,
    ten: Vec<String>,
) -> Result<KetQuaQuet, String> {
    let so = running.nhan_ban();
    so.xoa_mo(&task_id);
    tauri::async_runtime::spawn_blocking(move || {
        let goc = PathBuf::from(&thu_muc);
        if !goc.is_dir() {
            return Err(format!("{} is not a folder.", goc.display()));
        }
        let kq = quet_ten(&goc, &ten, TRAN_MUC_QUET, &|| so.da_huy(&task_id));
        // Dọn tên khỏi sổ mộ: cú Huỷ đã được tiêu, không được giết oan lượt sau cùng tên.
        so.xoa_mo(&task_id);
        Ok(kq)
    })
    .await
    .map_err(|e| format!("The folder scan could not be started: {e}"))?
}

/// Những đường nào trong `duong` KHÔNG còn là một file — cửa hỏi «dự án này thiếu gì» lúc mở.
///
/// Lỗi của chính lệnh (không dựng được luồng) trả danh sách RỖNG, tức «không thiếu gì»: mở dự án
/// đi đúng đường cũ, không một hộp thoại nào hiện ra vì một câu hỏi không trả lời được.
#[tauri::command]
pub async fn loc_file_thieu(duong: Vec<String>) -> Vec<String> {
    tauri::async_runtime::spawn_blocking(move || {
        duong.into_iter().filter(|p| !Path::new(p).is_file()).collect()
    })
    .await
    .unwrap_or_default()
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::cell::Cell;
    use std::fs;

    fn san(tag: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("sky-noilai-{}-{tag}", std::process::id()));
        let _ = fs::remove_dir_all(&d);
        fs::create_dir_all(&d).unwrap();
        d
    }

    fn ghi(p: &Path, so_byte: usize) {
        fs::create_dir_all(p.parent().unwrap()).unwrap();
        fs::write(p, vec![7u8; so_byte]).unwrap();
    }

    fn khong_huy() -> bool {
        false
    }

    /// Fixture của đặc tả: ba nguồn dời sang thư mục mới + MỘT file trùng tên khác dung lượng
    /// (máy quay B). Rust phải trả CẢ HAI ứng viên của tên trùng — chọn là việc của TS; trả một
    /// cái (first-match-wins) là đúng lỗi của Concat.
    #[test]
    fn noilai_tra_moi_ung_vien_trung_ten_kem_dung_luong() {
        let d = san("fixture");
        ghi(&d.join("ngay-cuoi/cam-A/C0001.MP4"), 3000);
        ghi(&d.join("ngay-cuoi/cam-A/C0002.MP4"), 2000);
        ghi(&d.join("ngay-cuoi/nhac/nen.mp3"), 500);
        ghi(&d.join("ngay-cuoi/cam-B/C0001.MP4"), 3100); // cùng tên, khác máy
        ghi(&d.join("khac/khong-lien-quan.mov"), 10);

        let ten = vec!["C0001.MP4".to_string(), "C0002.MP4".to_string(), "nen.mp3".to_string()];
        let kq = quet_ten(&d, &ten, TRAN_MUC_QUET, &khong_huy);
        assert!(!kq.cham_tran && !kq.da_huy);
        assert_eq!(kq.so_thu_muc_loi, 0);
        let mut c1: Vec<u64> = kq
            .ung_vien
            .iter()
            .filter(|u| u.ten == "C0001.MP4")
            .map(|u| u.size_bytes)
            .collect();
        c1.sort();
        assert_eq!(c1, vec![3000, 3100], "tên trùng phải ra ĐỦ hai ứng viên, kèm dung lượng thật");
        assert_eq!(kq.ung_vien.iter().filter(|u| u.ten == "C0002.MP4").count(), 1);
        assert_eq!(kq.ung_vien.iter().filter(|u| u.ten == "nen.mp3").count(), 1);
        assert_eq!(kq.ung_vien.len(), 4, "file không được hỏi tới không được lọt ra");
        // 3 thư mục cấp 1-2 (ngay-cuoi, khac, cam-A, cam-B, nhac) + 5 file = 10 mục.
        assert_eq!(kq.so_muc, 10);
        let _ = fs::remove_dir_all(&d);
    }

    /// HỢP ĐỒNG HAI PHÍA — cùng fixture `scripts/cut/fixtures/noi-lai-nguon.json` mà gate TS
    /// (`check:cut:relink`) dùng làm «đầu ra của Rust». Rust dựng `dia` thật trên đĩa, quét, và
    /// phải ra ĐÚNG `ungVien` — lệch là luật khớp phía TS đang được thử trên một đầu vào mà Rust
    /// không bao giờ sinh ra.
    #[test]
    fn noilai_fixture_khop_hop_dong_ts() {
        let fx: serde_json::Value =
            serde_json::from_str(include_str!("../../scripts/cut/fixtures/noi-lai-nguon.json"))
                .expect("fixture noi-lai-nguon.json đọc được");
        let d = san("hopdong");
        for f in fx["dia"].as_array().expect("dia là mảng") {
            let duong = f["duong"].as_str().unwrap();
            ghi(&d.join(duong), f["size"].as_u64().unwrap() as usize);
        }
        let ten: Vec<String> = fx["tenGui"]
            .as_array()
            .unwrap()
            .iter()
            .map(|x| x.as_str().unwrap().to_string())
            .collect();
        let kq = quet_ten(&d, &ten, TRAN_MUC_QUET, &khong_huy);
        assert!(!kq.cham_tran && !kq.da_huy && kq.so_thu_muc_loi == 0);
        assert_eq!(kq.so_muc, fx["soMuc"].as_u64().unwrap(), "số mục (bỏ mục ẩn) lệch fixture");

        let goc = format!("{}/", d.to_string_lossy());
        let mut thay: Vec<(String, String, u64)> = kq
            .ung_vien
            .iter()
            .map(|u| {
                (
                    u.duong.strip_prefix(&goc).expect("ứng viên nằm trong thư mục quét").to_string(),
                    u.ten.clone(),
                    u.size_bytes,
                )
            })
            .collect();
        thay.sort();
        let mut mong: Vec<(String, String, u64)> = fx["ungVien"]
            .as_array()
            .unwrap()
            .iter()
            .map(|u| {
                (
                    u["duong"].as_str().unwrap().to_string(),
                    u["ten"].as_str().unwrap().to_string(),
                    u["sizeBytes"].as_u64().unwrap(),
                )
            })
            .collect();
        mong.sort();
        assert_eq!(thay, mong);
        let _ = fs::remove_dir_all(&d);
    }

    #[test]
    fn noilai_khong_phan_biet_hoa_thuong_va_bo_muc_an() {
        let d = san("hoathuong");
        ghi(&d.join("the/c0001.mp4"), 42); // thẻ exFAT chép qua công cụ khác: chữ thường
        ghi(&d.join("the/._C0001.MP4"), 4096); // rác AppleDouble — bẫy cụ thể
        ghi(&d.join(".Trashes/C0001.MP4"), 42); // thư mục ẩn: không vào
        let kq = quet_ten(&d, &["C0001.MP4".to_string()], TRAN_MUC_QUET, &khong_huy);
        assert_eq!(kq.ung_vien.len(), 1);
        assert!(kq.ung_vien[0].duong.ends_with("the/c0001.mp4"));
        assert_eq!(kq.ung_vien[0].ten, "C0001.MP4", "trả lại ĐÚNG chuỗi đã gửi");
        let _ = fs::remove_dir_all(&d);
    }

    #[cfg(unix)]
    #[test]
    fn noilai_khong_theo_symlink_thu_muc_nhung_nhan_symlink_file() {
        let d = san("symlink");
        ghi(&d.join("a/that.mov"), 77);
        // Vòng: a/vong → d. Đi theo nó là quét mãi (tới trần) — phép này sẽ ra cham_tran.
        std::os::unix::fs::symlink(&d, d.join("a/vong")).unwrap();
        std::os::unix::fs::symlink(d.join("a/that.mov"), d.join("lienket.mov")).unwrap();
        let kq = quet_ten(
            &d,
            &["that.mov".to_string(), "lienket.mov".to_string()],
            1_000,
            &khong_huy,
        );
        assert!(!kq.cham_tran, "đi theo symlink thư mục ⇒ vòng lặp tới trần");
        assert_eq!(kq.ung_vien.len(), 2);
        let lk = kq.ung_vien.iter().find(|u| u.ten == "lienket.mov").unwrap();
        assert_eq!(lk.size_bytes, 77, "symlink tới file mang dung lượng của file thật");
        let _ = fs::remove_dir_all(&d);
    }

    #[test]
    fn noilai_cham_tran_va_huy_dung_giua_chung() {
        let d = san("tran");
        for i in 0..600 {
            ghi(&d.join(format!("f{i}.bin")), 1);
        }
        let kq = quet_ten(&d, &["f1.bin".to_string()], 100, &khong_huy);
        assert!(kq.cham_tran);
        assert_eq!(kq.so_muc, 100);

        let hoi = Cell::new(0u32);
        let huy = || {
            hoi.set(hoi.get() + 1);
            true
        };
        let kq = quet_ten(&d, &["f1.bin".to_string()], TRAN_MUC_QUET, &huy);
        assert!(kq.da_huy);
        assert_eq!(hoi.get(), 1, "hỏi sổ huỷ theo nhịp, không mỗi mục");
        assert_eq!(kq.so_muc, NHIP_HOI_HUY);
        let _ = fs::remove_dir_all(&d);
    }

    #[test]
    fn noilai_running_da_huy_doc_so_mo_cua_cancel() {
        let so = Running::default();
        assert!(!so.da_huy("q1"));
        // `cancel_cut` khi chưa có child ghi sổ mộ — mô phỏng bằng chính cửa công khai của sổ.
        so.ghi_mo("q1");
        assert!(so.da_huy("q1"));
        assert!(!so.da_huy("q2"), "sổ mộ theo từng task, không huỷ lây");
        so.xoa_mo("q1");
        assert!(!so.da_huy("q1"));
    }

    /// Đo, không phải kiểm: `cargo test --lib noilai_do_thoi_gian -- --ignored --nocapture`.
    /// 50 000 file trong 250 thư mục, 3 tên cần tìm.
    #[test]
    #[ignore]
    fn noilai_do_thoi_gian_50k() {
        let d = san("do50k");
        for t in 0..250 {
            let thu = d.join(format!("the{t:03}"));
            fs::create_dir_all(&thu).unwrap();
            for i in 0..200 {
                fs::write(thu.join(format!("C{i:04}.MP4")), b"x").unwrap();
            }
        }
        let ten = vec!["C0001.MP4".to_string(), "C0150.MP4".to_string(), "nen.mp3".to_string()];
        let mut lan = Vec::new();
        for _ in 0..7 {
            let t0 = std::time::Instant::now();
            let kq = quet_ten(&d, &ten, TRAN_MUC_QUET, &khong_huy);
            lan.push(t0.elapsed().as_secs_f64() * 1000.0);
            assert_eq!(kq.so_muc, 50_250);
            assert_eq!(kq.ung_vien.len(), 500);
        }
        lan.sort_by(|a, b| a.partial_cmp(b).unwrap());
        println!("noilai 50 250 muc: trung vi {:.1} ms (min {:.1}, max {:.1})", lan[3], lan[0], lan[6]);
        let _ = fs::remove_dir_all(&d);
    }
}
