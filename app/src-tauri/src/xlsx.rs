//! READING A `.xlsx` SHOOTING LOG — the `read_log_xlsx` command.
//!
//! Một việc duy nhất: sheet ĐẦU → các hàng → mọi ô thành CHUỖI đúng như Excel «Lưu thành CSV»
//! sẽ ghi. Phía TS ghép các hàng ấy thành CSV rồi đi ĐÚNG đường `parseCsv` + schema cột — không
//! có nhánh nhập thứ hai, nên mọi luật cột/lỗi/xem trước của CSV áp nguyên cho XLSX.
//!
//! VÌ SAO Ô SỐ / GIỜ PHẢI ĐỔI Ở ĐÂY, THEO KIỂU EXCEL: nhật ký quay ghi mốc `0:01:23` — Excel lưu
//! nó là một số serial (phần ngày) chứ không phải chữ. Trả số thô là `0.000960648…` tới cột
//! START, và `parseTimecode` từ chối cả hàng. Số nguyên cũng vậy: `12` mà thành `12.0` là một
//! tên file khác. Bộ đổi ô nằm trong `o_thanh_chuoi` và có test cargo cho từng ca.
//!
//! HAI CỬA VÀO — đường dẫn HOẶC byte: `<input type="file">` trong webview không lộ đường dẫn,
//! nên importer đưa BYTE; picker native (đã có đường) đưa đường. Cùng một bộ đổi ô cho cả hai.

use std::io::Cursor;
use std::path::Path;

use calamine::{open_workbook_auto, Data, Range, Reader, Xlsx};

/// Trần byte của một file nhật ký — cùng cỡ với `read_text_file` bên cut.rs; một .xlsx 50 MB
/// không phải nhật ký quay, và calamine bung cả sheet vào RAM.
const MAX_XLSX_BYTES: usize = 50 * 1024 * 1024;

#[tauri::command]
pub async fn read_log_xlsx(
    path: Option<String>,
    bytes: Option<Vec<u8>>,
) -> Result<Vec<Vec<String>>, String> {
    tauri::async_runtime::spawn_blocking(move || match (path, bytes) {
        (Some(p), _) => doc_xlsx_duong(Path::new(&p)),
        (None, Some(b)) => doc_xlsx_bytes(b),
        (None, None) => Err("No spreadsheet was given: pass a path or the file bytes.".to_string()),
    })
    .await
    .map_err(|e| format!("The spreadsheet could not be read: {e}"))?
}

fn doc_xlsx_duong(path: &Path) -> Result<Vec<Vec<String>>, String> {
    // TRẦN PHẢI GÁC CẢ HAI CỬA. Trước 12/09 chỉ cửa byte có trần: picker native đi thẳng vào
    // `open_workbook_auto`, mà calamine bung cả sheet vào RAM — một .xlsx vài trăm MB là app
    // phình RAM rồi bị macOS giết, không một dòng nào nói vì sao. `stat` một lần trước khi mở,
    // đúng khuôn `read_text_file_capped` bên cut.rs, và trả ĐÚNG câu của cửa byte để hai cửa
    // nói một câu duy nhất.
    let meta = std::fs::metadata(path)
        .map_err(|e| format!("The spreadsheet could not be opened: {e}"))?;
    if !meta.is_file() {
        return Err("The spreadsheet could not be opened: not a file.".to_string());
    }
    if meta.len() > MAX_XLSX_BYTES as u64 {
        return Err(cau_qua_tran(meta.len()));
    }
    let mut wb = open_workbook_auto(path)
        .map_err(|e| format!("The spreadsheet could not be opened: {e}"))?;
    let range = wb
        .worksheet_range_at(0)
        .ok_or_else(|| "The workbook has no sheet.".to_string())?
        .map_err(|e| format!("The first sheet could not be read: {e}"))?;
    Ok(hang_tu_range(&range))
}

/// MỘT câu từ chối cho CẢ HAI cửa — hai cửa nói khác nhau là hai luật khác nhau trong mắt Boss.
fn cau_qua_tran(byte: u64) -> String {
    format!(
        "The spreadsheet is {} MB; the importer reads up to 50 MB.",
        byte / (1024 * 1024)
    )
}

fn doc_xlsx_bytes(bytes: Vec<u8>) -> Result<Vec<Vec<String>>, String> {
    if bytes.len() > MAX_XLSX_BYTES {
        return Err(cau_qua_tran(bytes.len() as u64));
    }
    let mut wb: Xlsx<_> = Xlsx::new(Cursor::new(bytes))
        .map_err(|e| format!("The spreadsheet could not be opened: {e}"))?;
    let range = wb
        .worksheet_range_at(0)
        .ok_or_else(|| "The workbook has no sheet.".to_string())?
        .map_err(|e| format!("The first sheet could not be read: {e}"))?;
    Ok(hang_tu_range(&range))
}

/// Range → hàng chuỗi, ĐỆM lại các hàng/cột trống ở đầu sheet.
///
/// calamine cắt range từ ô có dữ liệu đầu tiên; Excel «Lưu thành CSV» thì không — nó ghi từ A1.
/// Không đệm là một nhật ký có cột A trống (ai đó chèn cột) bị dịch một cột, và «cột theo vị trí
/// A–F» của schema chỉ sai chỗ một cách im lặng.
fn hang_tu_range(range: &Range<Data>) -> Vec<Vec<String>> {
    let (hang_dau, cot_dau) = range.start().unwrap_or((0, 0));
    let mut out: Vec<Vec<String>> = Vec::with_capacity(range.height() + hang_dau as usize);
    for _ in 0..hang_dau {
        out.push(Vec::new());
    }
    for row in range.rows() {
        let mut hang: Vec<String> = Vec::with_capacity(row.len() + cot_dau as usize);
        for _ in 0..cot_dau {
            hang.push(String::new());
        }
        hang.extend(row.iter().map(o_thanh_chuoi));
        out.push(hang);
    }
    out
}

/// Một ô → chuỗi, theo đúng thứ Excel ghi ra CSV.
pub fn o_thanh_chuoi(o: &Data) -> String {
    match o {
        Data::Empty => String::new(),
        Data::String(s) => s.clone(),
        Data::Int(i) => i.to_string(),
        Data::Float(f) => so_thanh_chuoi(*f),
        Data::Bool(b) => if *b { "TRUE" } else { "FALSE" }.to_string(),
        Data::Error(e) => e.to_string(),
        Data::DateTime(dt) => {
            let v = dt.as_f64();
            if dt.is_duration() || v < 1.0 {
                gio_tu_ngay(v)
            } else {
                ngay_gio_tu_serial(v)
            }
        }
        Data::DateTimeIso(s) | Data::DurationIso(s) => s.clone(),
    }
}

/// `3.0` → `3`, `2.5` → `2.5`. Số nguyên không được mang `.0`: nó thành tên file.
fn so_thanh_chuoi(f: f64) -> String {
    if f.is_finite() && f.fract() == 0.0 && f.abs() < 1e15 {
        format!("{}", f as i64)
    } else {
        format!("{f}")
    }
}

/// Phần ngày (hay khoảng thời gian `[h]:mm:ss`) → `H:MM:SS`, làm tròn tới giây như Excel hiện.
fn gio_tu_ngay(v: f64) -> String {
    let tong = (v * 86_400.0).round().max(0.0) as u64;
    format!("{}:{:02}:{:02}", tong / 3600, (tong % 3600) / 60, tong % 60)
}

/// Serial Excel (hệ 1900) → `YYYY-MM-DD` (+ ` H:MM:SS` khi có phần giờ). Không kéo chrono: phép
/// «ngày dân sự từ số ngày» của Howard Hinnant, đã quen thuộc và không có ngoại lệ nào.
fn ngay_gio_tu_serial(v: f64) -> String {
    let ngay = v.floor();
    let phan_gio = v - ngay;
    // Serial 60 là ngày 29/02/1900 không tồn tại (lỗi Lotus); từ 61 trở đi mốc là 30/12/1899.
    let so_ngay = ngay as i64 - if ngay >= 61.0 { 25_569 } else { 25_568 }; // ngày kể từ 1970-01-01
    let (y, m, d) = ngay_dan_su(so_ngay);
    let mut s = format!("{y:04}-{m:02}-{d:02}");
    if phan_gio > 1e-9 {
        s.push(' ');
        s.push_str(&gio_tu_ngay(phan_gio));
    }
    s
}

fn ngay_dan_su(z: i64) -> (i64, u32, u32) {
    let z = z + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let y = yoe + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = (doy - (153 * mp + 2) / 5 + 1) as u32;
    let m = if mp < 10 { mp + 3 } else { mp - 9 } as u32;
    (if m <= 2 { y + 1 } else { y }, m, d)
}

#[cfg(test)]
mod tests {
    use super::*;
    use calamine::ExcelDateTime;

    #[test]
    fn so_nguyen_khong_mang_cham_khong() {
        assert_eq!(o_thanh_chuoi(&Data::Float(3.0)), "3");
        assert_eq!(o_thanh_chuoi(&Data::Float(12.0)), "12");
        assert_eq!(o_thanh_chuoi(&Data::Int(7)), "7");
        assert_eq!(o_thanh_chuoi(&Data::Float(2.5)), "2.5");
        assert_eq!(o_thanh_chuoi(&Data::Float(-0.25)), "-0.25");
    }

    #[test]
    fn gio_trong_ngay_thanh_h_mm_ss() {
        // 0:01:23 = 83 s / 86 400.
        let o = Data::DateTime(ExcelDateTime::new(83.0 / 86_400.0, calamine::ExcelDateTimeType::TimeDelta, false));
        assert_eq!(o_thanh_chuoi(&o), "0:01:23");
        // 1:01:03 lưu dạng giờ trong ngày (DateTime, phần ngày = 0).
        let o = Data::DateTime(ExcelDateTime::new(3663.0 / 86_400.0, calamine::ExcelDateTimeType::DateTime, false));
        assert_eq!(o_thanh_chuoi(&o), "1:01:03");
        // Khoảng [h]:mm:ss vượt 24 giờ vẫn giữ số giờ.
        let o = Data::DateTime(ExcelDateTime::new(1.5, calamine::ExcelDateTimeType::TimeDelta, false));
        assert_eq!(o_thanh_chuoi(&o), "36:00:00");
    }

    #[test]
    fn ngay_thanh_yyyy_mm_dd() {
        // Serial 45900 = 2025-08-31 (Excel hệ 1900).
        let o = Data::DateTime(ExcelDateTime::new(45_900.0, calamine::ExcelDateTimeType::DateTime, false));
        assert_eq!(o_thanh_chuoi(&o), "2025-08-31");
        let o = Data::DateTime(ExcelDateTime::new(45_900.5, calamine::ExcelDateTimeType::DateTime, false));
        assert_eq!(o_thanh_chuoi(&o), "2025-08-31 12:00:00");
        // Serial 1 = 1900-01-01 (trước lỗi Lotus).
        let o = Data::DateTime(ExcelDateTime::new(1.0, calamine::ExcelDateTimeType::DateTime, false));
        assert_eq!(o_thanh_chuoi(&o), "1900-01-01");
    }

    #[test]
    fn chuoi_bool_rong_giu_nguyen_kieu_excel() {
        assert_eq!(o_thanh_chuoi(&Data::String("Thoa kem".into())), "Thoa kem");
        assert_eq!(o_thanh_chuoi(&Data::Bool(true)), "TRUE");
        assert_eq!(o_thanh_chuoi(&Data::Empty), "");
    }

    #[test]
    fn byte_rac_bao_loi_doc_duoc() {
        let loi = doc_xlsx_bytes(b"khong phai zip".to_vec()).unwrap_err();
        assert!(loi.starts_with("The spreadsheet could not be opened"), "{loi}");
    }

    /// Trần 50 MB phải gác CẢ HAI cửa. Cửa byte đã có phép của nó; đây là cửa ĐƯỜNG DẪN —
    /// picker native. File thưa (`set_len`) nên phép này không tốn đĩa thật.
    #[test]
    fn cua_duong_dan_cung_bi_tran_chan() {
        let thu_muc = std::env::temp_dir().join("sky-xlsx-tran-duong");
        let _ = std::fs::create_dir_all(&thu_muc);
        let duong = thu_muc.join("nhat-ky-qua-kho.xlsx");
        let f = std::fs::File::create(&duong).expect("tạo file tạm");
        f.set_len(MAX_XLSX_BYTES as u64 + 1).expect("set_len");
        drop(f);
        let loi = doc_xlsx_duong(&duong).unwrap_err();
        let _ = std::fs::remove_file(&duong);
        assert!(loi.contains("50 MB"), "câu từ chối phải nói trần: {loi}");
    }

    /// Đối chứng dương của chính phép trên: file NHỎ vẫn đi qua trần và chết ở tầng calamine —
    /// nếu không có dòng này thì một hàm luôn trả lỗi cũng làm phép trên xanh.
    #[test]
    fn cua_duong_dan_file_nho_van_qua_tran() {
        let thu_muc = std::env::temp_dir().join("sky-xlsx-tran-duong");
        let _ = std::fs::create_dir_all(&thu_muc);
        let duong = thu_muc.join("nhat-ky-nho.xlsx");
        std::fs::write(&duong, b"khong phai zip").expect("ghi file tạm");
        let loi = doc_xlsx_duong(&duong).unwrap_err();
        let _ = std::fs::remove_file(&duong);
        assert!(loi.starts_with("The spreadsheet could not be opened"), "{loi}");
    }
}
