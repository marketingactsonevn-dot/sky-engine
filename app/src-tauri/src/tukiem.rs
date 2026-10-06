//! CHẾ ĐỘ TỰ KIỂM — đo TRONG webview của CHÍNH bản `.app` đã ký (mũi APP-THẬT, 29/08/2026).
//!
//! =================================================================================================
//! VÌ SAO FILE NÀY TỒN TẠI — MỘT MÓN NỢ ĐO ĐẠC, KHÔNG PHẢI MỘT TÍNH NĂNG
//! =================================================================================================
//! Ngày 29/08 bug «khung xem watermark đen tuyền» được truy ra căn nguyên WebKit và được sửa. Bản
//! sửa ấy đã được đo trên một WKWebView **tự dựng** (`app/scripts/webkit/wk_harness_media.swift`
//! + một trang đo một lượt, chạy song song Chrome/WebKit) và ăn: luma 0 → 90,28, khung có sau
//! 92 ms. Nhưng harness tự dựng KHÔNG phải bản cài, và nó thiếu đúng ba thứ mà bản cài có:
//!
//!   1. **CSP thật** của Tauri (`tauri.conf.json → app.security.csp`). Harness không có CSP nào cả.
//!      Một `media-src` thiếu một token là khung xem trước chết câm — và chết theo kiểu KHÁC hẳn
//!      cái đã sửa.
//!   2. **Asset protocol thật** (`asset://localhost/…` do `convertFileSrc` sinh ra), không phải một
//!      custom scheme tự viết. Cùng *hình dạng* (có `Range:`) không có nghĩa là cùng *hành vi*:
//!      header CORS, MIME, và chuyện canvas có bị «nhiễm» (tainted) hay không đều do nó quyết.
//!   3. **Bản build release** — không devtools, không dev server, `dist/` đã minify.
//!
//! Đây đúng hình dạng bẫy §L «bản cài không phải bản dev» trong `docs/BAY-NATIVE.md`: bốn lần
//! trước cái bẫy ấy ăn tiền vì **binary**, lần thứ năm (§L-5) vì **engine trình duyệt**, và lần này
//! nó còn một chỗ nấp nữa là **vỏ Tauri**. Nên phép đo phải chạy được BÊN TRONG cái vỏ ấy.
//!
//! =================================================================================================
//! HỢP ĐỒNG — BỐN BIẾN MÔI TRƯỜNG, MỘT FILE JSON, RỒI TỰ THOÁT
//! =================================================================================================
//!   SKY_SELFTEST=1              bật chế độ. KHÔNG bật thì file này không chạy một dòng nào.
//!   SKY_SELFTEST_OUT=<đường>    nơi ghi JSON kết quả. THIẾU = từ chối chạy (xem `khoi_dong`).
//!   SKY_SELFTEST_FIXTURE=<json> danh sách nhánh đo, JSON: [{"nhanh":"sau","path":"/…/a.mp4"},…]
//!   SKY_SELFTEST_TIMEOUT_S=<n>  hạn giờ, mặc định 90 s. Hết hạn ⇒ ghi JSON `«het-gio»` rồi thoát 3.
//!
//! Người gọi: `app/scripts/tukiem/chay-tu-kiem.mjs` (gate `check:tukiem:app`).
//!
//! =================================================================================================
//! BA QUYẾT ĐỊNH THIẾT KẾ, MỖI CÁI TRẢ MỘT CÁI GIÁ ĐÃ BIẾT TRƯỚC
//! =================================================================================================
//! **(A) KHÔNG spawn engine Python, KHÔNG `cut::on_startup`.** Chế độ này đo webview. Engine
//! Python là 1,3 GB đọc đĩa + vài giây khởi động, và nó là thứ ghi `__pycache__` **vào trong
//! bundle** — cú phá seal codesign đã trả giá ngày 21/08 (§K12). Một phép đo mà bản thân nó làm
//! hỏng bản cài đang đo là một phép đo vô dụng. Nên nhánh tự kiểm `return` NGAY trong `setup`.
//! (Đã kiểm bằng `codesign -v` sau lượt chạy đầu tiên — xem `docs/BAY-NATIVE.md` §L-6.)
//!
//! ⚠ **SỬA 29/08 — MỘT NGOẠI LỆ, VÀ NÓ CÓ LÝ DO NGƯỢC HẲN.** Câu này trước đây còn vế «KHÔNG móc
//! kéo-thả». Vế ấy đã SAI về hướng: `keotha::cai_moc_paths` chỉ hoán một IMP **trong bộ nhớ** —
//! không đọc đĩa, không spawn gì, không chạm bundle — nên nó không nằm trong họ nguy hiểm mà mục
//! (A) canh. Và loại nó ra chính là thứ khiến bản 3.8 ra lò với móc kéo-thả **không cài được**
//! mà không gate nào đỏ: chế độ tự kiểm chạy một `setup` KHÁC với bản thật thì nó không còn đo
//! bản thật nữa, đúng cái bẫy §L mà cả file này sinh ra để chặn. Nay lời gọi ấy đứng **trước**
//! nhánh `if tukiem::bat()` trong `lib.rs`, và `check:tukiem:app` có một phép khẳng định nó.
//!
//! **(B) `navigate()` cửa sổ CÓ SẴN, không dựng cửa sổ mới.** Sổ quyền
//! (`capabilities/default.json`) khai đúng một cửa sổ tên `main`; một cửa sổ thứ hai là một dòng
//! quyền thứ hai phải nhớ đồng bộ mãi mãi. Và cái ta cần đo là webview mà Đại ca thật sự nhìn —
//! cùng cửa sổ, cùng CSP, cùng asset protocol. URL lấy TỪ CHÍNH cửa sổ ấy rồi chỉ thay `path`, nên
//! một lệnh chạy đúng ở cả hai đời: `tauri://localhost/tu-kiem.html` trong bản cài,
//! `http://localhost:5174/tu-kiem.html` khi `npm run desktop`. Không có chuỗi URL chép cứng nào.
//!
//! **(C) HẠN GIỜ LÀ BẮT BUỘC, và nó nằm ở Rust chứ không ở người gọi.** Một trang đo treo là một
//! app treo, và §O nói thẳng: máy Đại ca là máy sản xuất, không được để tiến trình nền tự sống.
//! Người gọi cũng có hạn giờ của nó (thắt lưng + dây đeo), nhưng cái ở đây mới là cái luôn chạy —
//! kể cả khi ai đó gõ tay `SKY_SELFTEST=1 open …`.

use std::io::Write;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;

use serde::Serialize;
use tauri::{AppHandle, Manager};

/// Bật chế độ. Tên biến này là HỢP ĐỒNG — `check:tukiem` soát nó có mặt đủ ở ba nơi (file này,
/// script chạy, và sổ `PHAT-HANH.md`), vì một cái tên gõ lệch là một gate im lặng xanh.
pub const BIEN_BAT: &str = "SKY_SELFTEST";
/// Nơi ghi JSON. Không có giá trị mặc định — xem `khoi_dong` cho lý do.
pub const BIEN_RA: &str = "SKY_SELFTEST_OUT";
/// Danh sách nhánh đo (JSON). Trang tự kiểm hỏi lại qua lệnh `tu_kiem_cau_hinh`.
pub const BIEN_FIXTURE: &str = "SKY_SELFTEST_FIXTURE";
/// Hạn giờ tính bằng giây.
pub const BIEN_HAN: &str = "SKY_SELFTEST_TIMEOUT_S";
/// TRANG ĐO, ghi đè `TRANG` mặc định. Đường TUYỆT ĐỐI, cho phép kèm query
/// (ví dụ `/index.html?kichban=bed`).
///
/// VÌ SAO CÓ CỬA NÀY (04/09 tối, mũi BED-APP). Trang tĩnh `/tu-kiem.html` cố ý KHÔNG import gì
/// từ `src/` — nó đo `<video>` trần dưới CSP thật. Nhưng món nợ mới lại nằm ở chỗ ngược lại:
/// «dải tiếng tách ra không kêu / kêu sai chỗ» chỉ tái hiện được khi **VideoPlayer thật + store
/// thật** chạy trong **WKWebView thật**, tức phải nạp CHÍNH `index.html` của app. Một biến môi
/// trường rẻ hơn hẳn việc chép nửa `AudioBed` sang một trang tĩnh thứ hai — và một bản chép là
/// thứ sẽ lệch rồi nói dối, đúng bài học của ba hằng số mà `check:tukiem` đang phải canh.
pub const BIEN_TRANG: &str = "SKY_SELFTEST_TRANG";
/// HỒ SƠ TỰ KIỂM BỀN QUA HAI LẦN MỞ (B-T1, 25/09). Mặc định mỗi tiến trình tự kiểm có app-data RIÊNG
/// (`…selftest.p<pid>`) — đúng cho mọi bàn đo một lượt, nhưng nó làm KHÔNG THỂ hỏi câu «tắt app rồi mở lại
/// thì còn không»: lần mở thứ hai là một pid khác, tức một hồ sơ trắng. Đặt biến này (chữ thường, số, `-`;
/// 1–40 ký tự) thì hai lần mở cùng giá trị dùng CHUNG `…selftest.<giá trị>` — vẫn tách khỏi hồ sơ thật của
/// Boss, và người lái (`chay-do-gopben.mjs`) tự xoá nó sau lượt đo. Giá trị không hợp lệ ⇒ rơi về `p<pid>`
/// (không bao giờ là hồ sơ thật, không bao giờ là một đường dẫn tuỳ ý).
pub const BIEN_HO_SO: &str = "SKY_SELFTEST_HO_SO";

/// 90 s: một nhánh đo mất ~4 s (bốn mốc đọc pixel + hạn chốt sổ), năm nhánh là ~20 s, cộng thời
/// gian mở cửa sổ và nạp `dist/`. Gấp ba lần chỗ cần là để một máy đang bận không biến thành một
/// gate đỏ oan — nhưng vẫn đủ ngắn để «app treo» không bao giờ thành «máy treo».
const HAN_MAC_DINH_GIAY: u64 = 90;
/// Sàn 60 s ĐÓNG ĐINH LÚC BIÊN DỊCH. Trước 29/08 câu này là một `assert!` trong `#[test]` —
/// clippy `assertions_on_constants` gọi tên đúng: một phép thử so hai hằng số chỉ chạy khi ai
/// đó chạy test, còn ở đây nó làm ĐỎ BẢN BUILD ngay khi có người hạ hạn xuống cho gate nhanh
/// hơn. Phép thử `han_mac_dinh_du_dai` bên dưới nay đo đường THẬT (`han_giay()`), không đo hằng.
const _: () = assert!(HAN_MAC_DINH_GIAY >= 60);

/// Trang đo. Nằm ở `app/public/` nên Vite chép NGUYÊN VĂN sang `dist/` — không qua bundler, không
/// đổi tên theo hash. Đó là điều kiện để đường dẫn này đúng trong bản cài.
const TRANG: &str = "/tu-kiem.html";

/// Chốt một-lần cho đường ghi: hạn giờ và trang đo có thể về đích cùng lúc.
static DA_GHI: AtomicBool = AtomicBool::new(false);

/// Chế độ tự kiểm có được bật không. Đọc biến môi trường MỖI LẦN GỌI chứ không memo hoá: nó chỉ
/// được gọi vài lần lúc khởi động, và một `OnceLock` ở đây chỉ làm khó phép thử.
pub fn bat() -> bool {
    matches!(std::env::var(BIEN_BAT).as_deref(), Ok("1") | Ok("true"))
}

/// Cấu hình mà trang đo hỏi lại. Một chuyến IPC thay vì nhét vào URL: query string đi qua asset
/// protocol là một biến số nữa trong một phép đo vốn đã có ba biến số.
#[derive(Serialize, Clone)]
pub struct CauHinh {
    /// Danh sách nhánh, nguyên văn JSON của `SKY_SELFTEST_FIXTURE`. Trang tự hiểu lấy.
    pub fixtures: serde_json::Value,
    pub han_giay: u64,
    /// Số bản của chính binary đang chạy — để JSON kết quả tự khai nó đo bản nào, đừng bắt người
    /// đọc suy ra từ ngày giờ file.
    pub ban: String,
    /// `true` khi đây là bản build release. Cả phép đo tồn tại là vì bản release khác bản dev.
    pub release: bool,
}

fn han_giay() -> u64 {
    std::env::var(BIEN_HAN)
        .ok()
        .and_then(|s| s.parse::<u64>().ok())
        .filter(|n| *n > 0)
        .unwrap_or(HAN_MAC_DINH_GIAY)
}

/// Ghi JSON xuống `SKY_SELFTEST_OUT` rồi hẹn thoát. Trả `false` nếu ai đó đã ghi trước.
///
/// Ghi qua file TẠM rồi `rename` — người gọi đang `poll` file này, và một file JSON đọc được một
/// nửa là một lỗi phân tích trông giống hệt một phép đo hỏng.
fn ghi_va_thoat(noi_dung: &str, ma_thoat: i32) -> bool {
    if DA_GHI.swap(true, Ordering::SeqCst) {
        return false;
    }
    let dich = match std::env::var(BIEN_RA) {
        Ok(p) if !p.trim().is_empty() => std::path::PathBuf::from(p),
        _ => {
            eprintln!("[tukiem] {BIEN_RA} trống — không biết ghi đi đâu");
            std::process::exit(2);
        }
    };
    let tam = dich.with_extension("phanviet");
    let ok = (|| -> std::io::Result<()> {
        if let Some(cha) = dich.parent() {
            std::fs::create_dir_all(cha)?;
        }
        let mut f = std::fs::File::create(&tam)?;
        f.write_all(noi_dung.as_bytes())?;
        f.sync_all()?;
        std::fs::rename(&tam, &dich)
    })();
    if let Err(e) = ok {
        eprintln!("[tukiem] không ghi được {}: {e}", dich.display());
        std::process::exit(2);
    }
    eprintln!("[tukiem] đã ghi {} ({} byte)", dich.display(), noi_dung.len());
    // Thoát ở một luồng khác sau một nhịp ngắn: lệnh IPC gọi hàm này còn phải trả lời webview,
    // và `process::exit` ngay trong thân lệnh là cắt ngang chính chuyến gọi ấy. 120 ms là dư.
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_millis(120));
        std::process::exit(ma_thoat);
    });
    true
}

/// Trang đo hỏi: tôi phải đo những nhánh nào?
#[tauri::command]
pub fn tu_kiem_cau_hinh() -> CauHinh {
    let fixtures = std::env::var(BIEN_FIXTURE)
        .ok()
        .and_then(|s| serde_json::from_str::<serde_json::Value>(&s).ok())
        .unwrap_or(serde_json::Value::Array(vec![]));
    CauHinh {
        fixtures,
        han_giay: han_giay(),
        ban: env!("CARGO_PKG_VERSION").to_string(),
        release: !cfg!(debug_assertions),
    }
}

/// Trang đo nộp kết quả. Đây là đường DUY NHẤT dữ liệu ra khỏi webview — không stdout, không log:
/// stdout của một app GUI trên macOS đi vào hư không khi mở bằng `open`, và người gọi thì cần một
/// file để `JSON.parse`.
///
/// CỔNG `bat()` Ở ĐẦU HÀM KHÔNG PHẢI THỪA. Lệnh này được `generate_handler!` đăng ký trong MỌI
/// bản build (xem chú thích tại chỗ đăng ký trong `lib.rs`), tức là ở bản Đại ca dùng nó cũng có
/// mặt — và thân hàm thì kết thúc bằng `process::exit`. Không có dòng này thì một lỗi gõ phím
/// trong giao diện là app tắt ngóm không một lời giải thích.
/// Đặt cỡ cửa sổ chính (CSS px) — CHỈ trong chế độ tự kiểm (gói B/C, 10/09). Kịch bản responsive
/// cần nhìn app ở 1 024×640 THẬT: `w-shell-panel-fluid` là clamp theo bề ngang thân và `useShellNgan`
/// đo chiều cao gốc — jsdom không có bố cục, còn sổ quyền webview (`capabilities/`) cố ý KHÔNG cấp
/// `core:window:allow-set-size` cho JS. Ngoài chế độ tự kiểm lệnh này từ chối, như `tu_kiem_ket_qua`.
#[tauri::command]
pub fn tu_kiem_dat_co_cua_so(app: AppHandle, rong: f64, cao: f64) -> Result<(), String> {
    if !bat() {
        return Err("tu_kiem_dat_co_cua_so bị gọi ngoài chế độ tự kiểm — bỏ qua".to_string());
    }
    let Some(cua_so) = app.get_webview_window("main") else {
        return Err("không có cửa sổ main".to_string());
    };
    cua_so
        .set_size(tauri::LogicalSize::new(rong, cao))
        .map_err(|e| format!("set_size: {e}"))
}

#[tauri::command]
pub fn tu_kiem_ket_qua(json: String) -> bool {
    if !bat() {
        eprintln!("[tukiem] tu_kiem_ket_qua bị gọi ngoài chế độ tự kiểm — bỏ qua");
        return false;
    }
    ghi_va_thoat(&json, 0)
}

/// Tên hồ sơ bền hợp lệ (`BIEN_HO_SO`) hay `None`. Chỉ `[a-z0-9-]`, 1–40 ký tự, không mở đầu bằng `-`:
/// giá trị đi thẳng vào `identifier` (thành TÊN THƯ MỤC dưới Application Support), nên `/`, `..`, dấu chấm
/// hay chữ hoa đều bị từ chối chứ không «làm sạch» — một tên bị sửa lặng lẽ là hai lần mở trỏ hai hồ sơ khác.
pub fn ten_ho_so(tho: Option<&str>) -> Option<String> {
    let t = tho?.trim();
    let hop_le = (1..=40).contains(&t.len())
        && !t.starts_with('-')
        && t.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-');
    hop_le.then(|| t.to_string())
}

/// Cách ly tự lưu native VÀ localStorage của bàn đo, trước khi Tauri dựng webview.
/// `setup` là quá muộn: main.tsx đã có thể chạy các init/autosave trên hồ sơ thật.
/// Mỗi process dùng app-data riêng; WebKit dùng kho tạm, không đọc/ghi lịch sử người dùng.
/// `ho_so` (giá trị thô của `BIEN_HO_SO`) hợp lệ ⇒ app-data `…selftest.<ho_so>` DÙNG CHUNG giữa các lần mở
/// — đường duy nhất để một bàn đo hỏi «mở lại app thì còn không» (xem `BIEN_HO_SO`).
pub fn cach_ly_ho_so(
    config: &mut tauri::utils::config::Config,
    tu_kiem: bool,
    pid: u32,
    ho_so: Option<&str>,
) {
    if !tu_kiem {
        return;
    }
    config.identifier = match ten_ho_so(ho_so) {
        Some(ten) => format!("{}.selftest.{ten}", config.identifier),
        None => format!("{}.selftest.p{pid}", config.identifier),
    };
    for cua_so in &mut config.app.windows {
        cua_so.incognito = true;
    }
}

/// Vào chế độ tự kiểm: lái webview `main` sang trang đo và lên dây cót hạn giờ.
///
/// Gọi từ `setup` và CHỈ khi `bat()`. Trả `Err` là để `setup` dừng khởi động — một chế độ tự kiểm
/// hỏng nửa chừng mà vẫn mở ra app bình thường là cái bẫy tệ nhất có thể có ở đây: gate sẽ chờ
/// một file không bao giờ tới, rồi đổ cho hạn giờ.
pub fn khoi_dong(app: &AppHandle) -> Result<(), String> {
    // `SKY_SELFTEST_OUT` được đòi NGAY, không đợi tới lúc có kết quả: hỏng đường ghi mà phát hiện
    // sau 90 giây đo là 90 giây vứt đi, và thông báo lỗi thì lại nằm ở chỗ không liên quan.
    let ra = std::env::var(BIEN_RA).unwrap_or_default();
    if ra.trim().is_empty() {
        return Err(format!("{BIEN_BAT}=1 nhưng {BIEN_RA} trống — không biết ghi kết quả đi đâu"));
    }
    let cua_so = app
        .get_webview_window("main")
        .ok_or_else(|| "không thấy cửa sổ `main`".to_string())?;
    // URL lấy từ chính cửa sổ rồi thay `path` — xem quyết định (B) ở đầu file. `tauri://localhost`
    // trong bản cài, `http://localhost:5174` khi chạy dev; không chỗ nào chép cứng.
    let mut url = cua_so.url().map_err(|e| format!("không đọc được URL cửa sổ: {e}"))?;
    // TRANG mặc định là `/tu-kiem.html`; `SKY_SELFTEST_TRANG` ghi đè được, kể cả kèm query.
    // Cắt tay chứ không `Url::join`: `join` nuốt mất phần `path` gốc theo luật khác nhau tuỳ
    // chuỗi có dấu `/` đầu hay không, còn ở đây ta muốn đúng một luật — thay path, thay query.
    let trang_env = std::env::var(BIEN_TRANG).unwrap_or_default();
    let trang = if trang_env.trim().is_empty() { TRANG } else { trang_env.trim() };
    if !trang.starts_with('/') {
        return Err(format!("{BIEN_TRANG}={trang:?} phải là đường TUYỆT ĐỐI bắt đầu bằng `/`"));
    }
    match trang.split_once('?') {
        Some((duong, hoi)) => {
            url.set_path(duong);
            url.set_query(Some(hoi));
        }
        None => {
            url.set_path(trang);
            url.set_query(None);
        }
    }
    eprintln!("[tukiem] lái webview sang {url}");
    cua_so
        .navigate(url)
        .map_err(|e| format!("không lái được webview sang trang tự kiểm: {e}"))?;
    // CỬA SỔ ĐO LUÔN NỔI (25/09): WebKit bóp hẹn giờ/rAF của cửa sổ bị CHE — lượt ma trận Retouch 25/09 có một cú kéo
    // 1,5 s kéo dài 49 s thật vì cửa sổ đo nằm dưới cửa sổ khác (app Boss cùng bundle ID đang mở ⇒ người lái không được
    // kích hoạt nó). Chỉ ở chế độ tự kiểm; hỏng thì thôi — cổng «đồng hồ bị bóp» của từng trang vẫn bắt và khai ⊘.
    let _ = cua_so.set_always_on_top(true);
    // …và NHẬP MỌI SPACE, kể cả Space của một app toàn màn hình (25/09): Boss làm việc ở Space khác thì cửa sổ nổi vẫn
    // «ẩn» với WebKit (`visibilityState = hidden`, rAF 0) — lượt ramp/E1/ma trận ⊘ hết. Chỉ chế độ tự kiểm.
    let _ = cua_so.set_visible_on_all_workspaces(true);
    // …và HIỆN nó từ phía Rust (26/09): cửa sổ `main` khai `visible: false`, còn lời `show()` của trang tự kiểm bị ACL
    // chặn («plugin:window|show not allowed by ACL» — biên nhận b30). Có lúc lượt kích hoạt của người lái đủ đưa nó ra;
    // đêm 25→26/09 (Stage Manager bật) thì không: cửa sổ nổi 1440×900 nằm NGOÀI màn (CGWindowList không có onscreen),
    // WebKit coi trang ẩn — ma trận treo tới hạn, ramp ⊘ «rAF 0/s». Chỉ chế độ tự kiểm; hỏng thì các cổng «bị bóp» vẫn bắt.
    let _ = cua_so.show();
    let _ = cua_so.unminimize();
    let _ = cua_so.set_focus();
    #[cfg(target_os = "macos")]
    if let Ok(ns) = cua_so.ns_window() {
        use objc2_app_kit::{NSWindow, NSWindowCollectionBehavior};
        // SAFETY: `ns_window()` trả con trỏ NSWindow sống của cửa sổ `main`; `khoi_dong` chạy trong `setup` (luồng chính).
        let w = unsafe { &*(ns as *const NSWindow) };
        w.setCollectionBehavior(
            w.collectionBehavior()
                | NSWindowCollectionBehavior::CanJoinAllSpaces
                | NSWindowCollectionBehavior::FullScreenAuxiliary,
        );
    }

    // HẠN GIỜ (quyết định C). Luồng thường, không async: nó phải sống kể cả khi vòng lặp sự kiện
    // của webview kẹt — đó chính là ca nó sinh ra để bắt.
    let han = han_giay();
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_secs(han));
        let json = serde_json::json!({
            "ok": false,
            "loi": "het-gio",
            "hanGiay": han,
            "ghiChu": "trang tự kiểm không nộp kết quả trong hạn — xem stderr của app"
        })
        .to_string();
        // Mã thoát 3 để người gọi phân biệt «đo xong mà đỏ» (0 + JSON đỏ) với «không đo được».
        ghi_va_thoat(&json, 3);
    });
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ho_so_thuong_khong_doi_va_tu_kiem_cach_ly_tung_luot() {
        let mut config =
            tauri::utils::config::Config { identifier: "com.actsone.retouchengine".into(), ..Default::default() };
        config.app.windows = vec![tauri::utils::config::WindowConfig::default()];
        let goc = serde_json::to_value(&config).unwrap();
        cach_ly_ho_so(&mut config, false, 10, None);
        assert_eq!(serde_json::to_value(&config).unwrap(), goc);
        // Hồ sơ bền KHÔNG được mở cửa nào cho lượt chạy thường.
        cach_ly_ho_so(&mut config, false, 10, Some("gopben-1"));
        assert_eq!(serde_json::to_value(&config).unwrap(), goc);
        let mut khac = config.clone();
        cach_ly_ho_so(&mut config, true, 10, None);
        cach_ly_ho_so(&mut khac, true, 11, None);
        assert_ne!(config.identifier, "com.actsone.retouchengine");
        assert_ne!(config.identifier, khac.identifier);
        assert!(config.app.windows.iter().all(|w| w.incognito));
    }

    /// B-T1: hai lần mở (hai pid) cùng `BIEN_HO_SO` ⇒ CÙNG app-data, vẫn khác hồ sơ thật; tên rác ⇒ về `p<pid>`.
    #[test]
    fn ho_so_ben_dung_chung_giua_hai_lan_mo() {
        let goc = || {
            let mut c =
                tauri::utils::config::Config { identifier: "com.actsone.retouchengine".into(), ..Default::default() };
            c.app.windows = vec![tauri::utils::config::WindowConfig::default()];
            c
        };
        let (mut lan1, mut lan2) = (goc(), goc());
        cach_ly_ho_so(&mut lan1, true, 101, Some("gopben-7f3a"));
        cach_ly_ho_so(&mut lan2, true, 202, Some("gopben-7f3a"));
        assert_eq!(lan1.identifier, "com.actsone.retouchengine.selftest.gopben-7f3a");
        assert_eq!(lan1.identifier, lan2.identifier, "hai lần mở cùng hồ sơ phải trỏ cùng app-data");
        assert!(lan1.app.windows.iter().all(|w| w.incognito));
        let qua_dai = "a".repeat(41);
        for rac in ["", "   ", "../x", "a/b", "A", "x.y", "-x", "é", qua_dai.as_str()] {
            let mut c = goc();
            cach_ly_ho_so(&mut c, true, 7, Some(rac));
            assert_eq!(
                c.identifier, "com.actsone.retouchengine.selftest.p7",
                "tên rác {rac:?} phải rơi về p<pid>"
            );
        }
        assert_eq!(ten_ho_so(Some(" ab-9 ")).as_deref(), Some("ab-9"));
    }

    /// Hạn giờ mặc định phải là một số dương và đủ dài hơn tổng thời gian năm nhánh đo (~20 s).
    /// Đây là phép canh một cú «tối ưu» tương lai hạ nó xuống cho gate nhanh hơn rồi đẻ ra một
    /// gate đỏ chớp nháy — thứ tệ hơn hẳn một gate chậm.
    ///
    /// Phép thử đi qua `han_giay()` — ĐƯỜNG THẬT mà app đọc — chứ không so thẳng hằng số: một
    /// `assert!` giữa hai hằng là mã chết lúc chạy (clippy `assertions_on_constants`), và sàn 60 s
    /// nay đã đóng đinh lúc biên dịch ở chỗ khai hằng. Cái còn đáng đo là: KHÔNG có biến môi
    /// trường thì đường thật rơi về đúng mặc định, và ba giá trị rác không kéo được hạn xuống 0.
    #[test]
    fn han_mac_dinh_du_dai() {
        std::env::remove_var(BIEN_HAN);
        assert!(han_giay() >= 60, "hạn mặc định phải ≥ 60 s, đang là {}", han_giay());
        for rac in ["0", "-5", "khong-phai-so", ""] {
            std::env::set_var(BIEN_HAN, rac);
            assert_eq!(han_giay(), HAN_MAC_DINH_GIAY, "giá trị rác {rac:?} phải rơi về mặc định");
        }
        std::env::remove_var(BIEN_HAN);
    }

    /// `bat()` chỉ đúng với "1"/"true". Một biến còn sót giá trị "0" trong shell của Đại ca mà bật
    /// được chế độ tự kiểm là app không mở lên được — nên nhánh này đóng đinh.
    #[test]
    fn bat_chi_voi_1_hoac_true() {
        for (gt, mong) in [("1", true), ("true", true), ("0", false), ("", false), ("yes", false)] {
            std::env::set_var(BIEN_BAT, gt);
            assert_eq!(bat(), mong, "giá trị {gt:?}");
        }
        std::env::remove_var(BIEN_BAT);
        assert!(!bat(), "không có biến thì phải tắt");
    }

    /// Trang đo phải là một đường dẫn TUYỆT ĐỐI bắt đầu bằng `/`: `Url::set_path` với chuỗi tương
    /// đối lặng lẽ nối vào path hiện có, và trong bản cài path hiện có là `/index.html`.
    #[test]
    fn trang_la_duong_tuyet_doi() {
        assert!(TRANG.starts_with('/'), "TRANG phải bắt đầu bằng `/`, đang là {TRANG}");
        assert!(TRANG.ends_with(".html"));
    }
}
