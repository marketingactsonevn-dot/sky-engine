//! GIAO THỨC `asset://` CỦA APP (25/09) — thay bộ phục vụ dựng sẵn của Tauri (`tauri::protocol::asset`, Apache-2.0/MIT),
//! CÙNG scope (`assetProtocol.scope` của `tauri.conf.json`), cùng header, cùng URL — `convertFileSrc` không đổi một chỗ gọi.
//!
//! VÌ SAO: bản dựng sẵn cắt MỖI phản hồi Range ở 1 000 KB. WKWebView đọc media qua scheme tuỳ biến theo từng khúc, và
//! một MẪU (khung) video lớn hơn một khúc thì không bao giờ giải mã được — thẻ `<video>` vẫn `loadeddata`, đồng hồ vẫn
//! chạy, nhưng mọi khung ĐEN (WebGL đọc 0, không rVFC) ⇒ khung xem «Chưa mở được bản xem trước». Đo 25/09 bằng một
//! WKWebView tối thiểu phục vụ đúng như Tauri: fixture 4K có khung I 1 148 984 và 1 592 417 B ⇒ đen ở trần 1 000 KB và
//! 512 KB, đúng hình ở trần 4 MB/100 MB; bản mã lại có khung I lớn nhất 877 KB ⇒ đúng hình ở 1 000 KB; 720p khung I
//! 335 KB ⇒ đen ở trần 256 KB. Nguồn 4K bitrate cao THẬT (khung I > 1 MB) dính y hệt — không riêng fixture.
//!
//! BA CHỖ KHÁC bản dựng sẵn, không chỗ nào khác:
//!   1. trần mỗi khúc `KHUC_TOI_DA` = 16 MiB (khung I 4K all-intra 600 Mb/s ~3 MB; một phản hồi vẫn có trần để một file
//!      500 MB không bị đọc trọn vào bộ nhớ);
//!   2. đọc file NGOÀI luồng chính (`register_asynchronous_uri_scheme_protocol` + `spawn_blocking`) — trên macOS callback
//!      của `WKURLSchemeHandler` chạy trên luồng chính; 16 MiB từ ổ ngoài (`/Volumes/**` nằm trong scope) không được
//!      làm đứng giao diện. NHƯNG `respond` phải quay về LUỒNG CHÍNH: WebKit huỷ task (`stopURLSchemeTask`, luồng chính)
//!      bất cứ lúc nào — tua/đổi thẻ — và phép kiểm «task còn sống» của wry chỉ không chạy đua khi `did*` cùng luồng với
//!      `stop`. Gọi từ luồng tokio ⇒ WebKit ném NSException vào khung `extern "C"` ⇒ «panic in a function that cannot
//!      unwind» ⇒ app SIGABRT (5/18 lượt đo E1 ngày 25/09, bản ứng viên 2.8; `DiagnosticReports/retouch-engine-*.ips`).
//!   3. `Access-Control-Allow-Origin`: bản dựng sẵn ghi origin CỐ ĐỊNH của cửa sổ; ở đây trả lại `Origin` của chính
//!      yêu cầu (chỉ webview của app gửi được yêu cầu `asset://`), thiếu thì origin mặc định của nền tảng — thẻ
//!      `crossOrigin="anonymous"` + WebGL cần header này.

use std::fs::File;
use std::io::{Read, Seek, SeekFrom, Write};

use tauri::http::{header::*, Method, Request, Response, StatusCode};
use tauri::utils::mime_type::MimeType;

/// Trần byte của MỘT phản hồi Range — xem đầu file.
pub const KHUC_TOI_DA: u64 = 16 * 1024 * 1024;

/// Origin mặc định khi yêu cầu không mang `Origin` (cùng công thức cửa sổ `tauri://localhost` của Tauri).
fn origin_mac_dinh() -> &'static str {
    if cfg!(windows) || cfg!(target_os = "android") { "http://tauri.localhost" } else { "tauri://localhost" }
}

/// Dựng phản hồi cho một yêu cầu `asset://…` — THUẦN theo (yêu cầu, luật scope, trần khúc) để test được không cần webview.
pub fn tra_loi(request: &Request<Vec<u8>>, cho_phep: &dyn Fn(&std::path::Path) -> bool, khuc_toi_da: u64) -> Response<Vec<u8>> {
    let origin = request
        .headers()
        .get("origin")
        .and_then(|v| v.to_str().ok())
        .filter(|s| !s.is_empty() && *s != "null")
        .unwrap_or(origin_mac_dinh())
        .to_string();
    match dung(request, cho_phep, khuc_toi_da, &origin) {
        Ok(r) => r,
        Err(e) => Response::builder()
            .status(StatusCode::INTERNAL_SERVER_ERROR)
            .header(CONTENT_TYPE, "text/plain")
            .header("Access-Control-Allow-Origin", &origin)
            .body(e.to_string().into_bytes())
            .unwrap_or_default(),
    }
}

fn dung(
    request: &Request<Vec<u8>>,
    cho_phep: &dyn Fn(&std::path::Path) -> bool,
    khuc_toi_da: u64,
    origin: &str,
) -> Result<Response<Vec<u8>>, Box<dyn std::error::Error>> {
    // Bỏ `/` đầu — cùng cách giải mã đường của bản dựng sẵn.
    let raw = request.uri().path().as_bytes();
    let path = percent_encoding::percent_decode(raw.get(1..).unwrap_or_default()).decode_utf8_lossy().to_string();
    let mut resp = Response::builder().header("Access-Control-Allow-Origin", origin);

    if tauri::path::SafePathBuf::new(path.clone().into()).is_err() || !cho_phep(std::path::Path::new(&path)) {
        return Ok(resp.status(StatusCode::FORBIDDEN).body(Vec::new())?);
    }
    let mut file = match File::open(&path) {
        Ok(f) => f,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(resp.status(StatusCode::NOT_FOUND).body(Vec::new())?),
        Err(e) if e.kind() == std::io::ErrorKind::PermissionDenied => return Ok(resp.status(StatusCode::FORBIDDEN).body(Vec::new())?),
        Err(e) => return Err(e.into()),
    };

    let len = file.metadata()?.len();
    let (mime, dau) = {
        let n = len.min(8192);
        let mut magic = Vec::with_capacity(n as usize);
        (&mut file).take(n).read_to_end(&mut magic)?;
        file.rewind()?;
        (MimeType::parse(&magic, &path), if len < 8192 { Some(magic) } else { None })
    };
    // `Content-Type` ghi ĐÚNG MỘT lần ở từng nhánh (bản dựng sẵn ghi mime rồi ghi thêm multipart ⇒ hai header).

    let range = request.headers().get("range").and_then(|r| r.to_str().ok()).map(str::to_string);
    let Some(range) = range else {
        if request.method() == Method::HEAD {
            return Ok(resp.header(CONTENT_TYPE, &mime).header(CONTENT_LENGTH, len).body(Vec::new())?);
        }
        let buf = match dau {
            Some(b) => b,
            None => {
                let mut b = Vec::with_capacity(len as usize);
                file.read_to_end(&mut b)?;
                b
            }
        };
        return Ok(resp.header(CONTENT_TYPE, &mime).header(CONTENT_LENGTH, len).body(buf)?);
    };

    resp = resp.header(ACCEPT_RANGES, "bytes").header(ACCESS_CONTROL_EXPOSE_HEADERS, "content-range");
    let khong_dap_ung = || {
        Response::builder()
            .status(StatusCode::RANGE_NOT_SATISFIABLE)
            .header(CONTENT_RANGE, format!("bytes */{len}"))
            .header("Access-Control-Allow-Origin", origin)
            .body(Vec::new())
    };
    let Ok(ranges) = http_range::HttpRange::parse(&range, len) else { return Ok(khong_dap_ung()?) };
    let cat = |start: u64, end: u64| start + (end - start).min(len - start).min(khuc_toi_da - 1);
    let hop_le: Vec<(u64, u64)> = ranges
        .iter()
        .map(|r| (r.start, r.start + r.length - 1))
        .filter(|&(s, e)| s < len && e < len && e >= s)
        .map(|(s, e)| (s, cat(s, e)))
        .collect();
    if hop_le.is_empty() {
        return Ok(khong_dap_ung()?);
    }
    let doc = |file: &mut File, s: u64, e: u64| -> std::io::Result<Vec<u8>> {
        let mut b = Vec::with_capacity((e + 1 - s) as usize);
        file.seek(SeekFrom::Start(s))?;
        file.take(e + 1 - s).read_to_end(&mut b)?;
        Ok(b)
    };

    if hop_le.len() == 1 {
        let (s, e) = hop_le[0];
        let buf = doc(&mut file, s, e)?;
        return Ok(resp
            .header(CONTENT_TYPE, &mime)
            .header(CONTENT_RANGE, format!("bytes {s}-{e}/{len}"))
            .header(CONTENT_LENGTH, e + 1 - s)
            .status(StatusCode::PARTIAL_CONTENT)
            .body(buf)?);
    }
    // Nhiều khúc ⇒ multipart/byteranges (webview hầu như không gửi, giữ cho đủ hợp đồng HTTP như bản dựng sẵn).
    let bien = format!(
        "skyasset{:x}",
        std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_nanos()).unwrap_or(0)
    );
    let mut buf = Vec::new();
    for (s, e) in hop_le {
        buf.write_all(format!("\r\n--{bien}\r\n{CONTENT_TYPE}: {mime}\r\n{CONTENT_RANGE}: bytes {s}-{e}/{len}\r\n\r\n").as_bytes())?;
        buf.extend_from_slice(&doc(&mut file, s, e)?);
    }
    buf.write_all(format!("\r\n--{bien}--\r\n").as_bytes())?;
    Ok(resp
        .header(CONTENT_TYPE, format!("multipart/byteranges; boundary={bien}"))
        .status(StatusCode::PARTIAL_CONTENT)
        .body(buf)?)
}

/// Đăng ký lên `Builder` — Tauri thấy scheme `asset` đã có chủ thì KHÔNG dựng bản của nó (`manager/webview.rs`).
pub fn dang_ky<R: tauri::Runtime>(b: tauri::Builder<R>) -> tauri::Builder<R> {
    b.register_asynchronous_uri_scheme_protocol("asset", |ctx, request, responder| {
        use tauri::Manager;
        let app = ctx.app_handle().clone();
        let scope = app.asset_protocol_scope();
        tauri::async_runtime::spawn_blocking(move || {
            let cho_phep = |p: &std::path::Path| scope.is_allowed(p);
            let phan_hoi = tra_loi(&request, &cho_phep, KHUC_TOI_DA);
            // Đọc xong ngoài luồng chính; trả lời TRÊN luồng chính (xem đầu file). Vòng sự kiện đã tắt ⇒ bỏ responder.
            let _ = app.run_on_main_thread(move || responder.respond(phan_hoi));
        });
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tep(ten: &str, n: usize) -> std::path::PathBuf {
        let p = std::env::temp_dir().join(format!("sky-asset-test-{}-{ten}", std::process::id()));
        let data: Vec<u8> = (0..n).map(|i| (i % 251) as u8).collect();
        std::fs::write(&p, data).unwrap();
        p
    }
    fn hoi(p: &std::path::Path, range: Option<&str>) -> Request<Vec<u8>> {
        let enc = percent_encoding::utf8_percent_encode(p.to_str().unwrap(), percent_encoding::NON_ALPHANUMERIC).to_string();
        let mut b = Request::builder().uri(format!("asset://localhost/{enc}")).header("origin", "tauri://localhost");
        if let Some(r) = range { b = b.header("range", r); }
        b.body(Vec::new()).unwrap()
    }
    const MO: &dyn Fn(&std::path::Path) -> bool = &|_| true;

    #[test]
    fn mau_lon_hon_1000kb_tra_du_mot_khuc() {
        // Khung I 1,59 MB của fixture 4K: phản hồi `bytes=0-` phải chở trọn 3 MB (≤ 16 MiB) trong MỘT khúc.
        let p = tep("lon", 3_000_000);
        let r = tra_loi(&hoi(&p, Some("bytes=0-")), MO, KHUC_TOI_DA);
        assert_eq!(r.status(), StatusCode::PARTIAL_CONTENT);
        assert_eq!(r.body().len(), 3_000_000);
        assert_eq!(r.headers()[CONTENT_RANGE], "bytes 0-2999999/3000000");
        // Đối chứng ĐỎ: trần cũ của Tauri (1 000 KB) cắt ở 1 024 000 — đúng cái WKWebView không giải mã nổi.
        let cu = tra_loi(&hoi(&p, Some("bytes=0-")), MO, 1000 * 1024);
        assert_eq!(cu.body().len(), 1_024_000);
        std::fs::remove_file(p).ok();
    }

    #[test]
    fn tran_khuc_van_giu_cho_file_lon() {
        let p = tep("tran", 40);
        let r = tra_loi(&hoi(&p, Some("bytes=5-")), MO, 16);
        assert_eq!(r.headers()[CONTENT_RANGE], "bytes 5-20/40");
        assert_eq!(r.body().len(), 16);
        std::fs::remove_file(p).ok();
    }

    #[test]
    fn range_dong_khong_range_va_head() {
        let p = tep("thuong", 10_000);
        let r = tra_loi(&hoi(&p, Some("bytes=0-1")), MO, KHUC_TOI_DA);
        assert_eq!((r.status(), r.body().len()), (StatusCode::PARTIAL_CONTENT, 2));
        assert_eq!(r.headers()[ACCEPT_RANGES], "bytes");
        assert_eq!(r.headers()["Access-Control-Allow-Origin"], "tauri://localhost");
        let r = tra_loi(&hoi(&p, None), MO, KHUC_TOI_DA);
        assert_eq!((r.status(), r.body().len()), (StatusCode::OK, 10_000));
        let r = tra_loi(&hoi(&p, Some("bytes=20000-")), MO, KHUC_TOI_DA);
        assert_eq!(r.status(), StatusCode::RANGE_NOT_SATISFIABLE);
        let r = tra_loi(&hoi(&p, Some("bytes=0-1,5-6")), MO, KHUC_TOI_DA);
        assert_eq!(r.status(), StatusCode::PARTIAL_CONTENT);
        assert!(r.headers()[CONTENT_TYPE].to_str().unwrap().starts_with("multipart/byteranges"));
        assert_eq!(r.headers().get_all(CONTENT_TYPE).iter().count(), 1);
        std::fs::remove_file(p).ok();
    }

    #[test]
    fn scope_va_file_mat() {
        let p = tep("scope", 100);
        let cam: &dyn Fn(&std::path::Path) -> bool = &|_| false;
        assert_eq!(tra_loi(&hoi(&p, Some("bytes=0-")), cam, KHUC_TOI_DA).status(), StatusCode::FORBIDDEN);
        std::fs::remove_file(&p).ok();
        assert_eq!(tra_loi(&hoi(&p, Some("bytes=0-")), MO, KHUC_TOI_DA).status(), StatusCode::NOT_FOUND);
    }
}
