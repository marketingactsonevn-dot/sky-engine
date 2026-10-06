//! KÉO-THẢ NHIỀU FILE (mũi D3, 27/08 · CHỮA 29/08) — móc `performDragOperation:` của LỚP THẬT mà
//! wry dựng webview bằng, để gom ĐỦ N đường dẫn khi thả nhiều file cùng lúc từ Finder.
//!
//! =================================================================================================
//! VÌ SAO PHẢI MÓC — chuỗi bằng chứng 27/08
//! =================================================================================================
//! Triệu chứng: kéo 3 video từ Finder vào workspace Cut → chỉ MỘT nguồn được nạp. Đã loại trừ
//! từng tầng:
//!   • JS sạch: bơm thẳng payload `paths: [a, b, c]` vào `dropRouter` → đủ 3 nguồn.
//!   • Tauri chỉ chuyển tiếp: `tauri-runtime-wry` 2.11.4 map `DragDropEvent::Drop { paths }` của
//!     wry sang sự kiện `tauri://drag-drop` nguyên vẹn, không cắt gọt.
//!   • Thủ phạm nằm ở `collect_paths` của wry 0.55.1 (`src/wkwebview/drag_drop.rs`): nó đọc
//!     `propertyListForType:NSFilenamesPboardType` — type ĐÃ DEPRECATED từ macOS 10.14, ngày nay
//!     chỉ còn là bản "tổng hợp lại" từ các pasteboard item hiện đại. Đo trên chính máy này
//!     (macOS 27.0):
//!       – CÙNG tiến trình: writer `writeObjects:` 3 file-URL → NSFilenamesPboardType trả đủ 3,
//!         NHƯNG console in `sandbox_extension_consume failed` ×3 — tức bản tổng hợp phải "tiêu"
//!         sandbox extension của TỪNG item.
//!       – KHÁC tiến trình (Finder là nguồn kéo thật): mỗi item mang một sandbox extension
//!         riêng, và bản tổng hợp legacy chỉ gom được phần nó tiêu được — thực tế smoke test
//!         27/08 của Đại ca: thả 3 file, `paths` về đúng 1.
//!     wry bản dev mới nhất (đã soi 27/08) VẪN dùng nguyên NSFilenamesPboardType — không có bản
//!     nâng cấp nào để trèo lên, và luật mũi là KHÔNG fork wry.
//!
//! Chỗ vá DUY NHẤT hợp lệ là ngay TRONG callback `NSDraggingDestination` — phép đo 20/08 (doc
//! `cut::source_ref_for_path` + `drag_text` trong `lib.rs`) đã chốt: NGOÀI callback đó, mọi tiến
//! trình — kể cả chính app SAU khi cú thả kết thúc — đọc file-flavor của drag pasteboard đều
//! nhận `(null)`. Vì thế lệnh `drag_paths` dưới đây KHÔNG đọc pasteboard (đó là ngõ cụt
//! `dropped_paths` cũ mà gate `check-drop.mjs` phép 4 vẫn canh); nó chỉ mở KHO mà cái móc đã
//! chất sẵn từ bên trong callback.
//!
//! =================================================================================================
//! BẢN 3.8 CHẠY MÀ MÓC KHÔNG CÀI ĐƯỢC — CĂN NGUYÊN, VÀ VÌ SAO SO TÊN LỚP LÀ SAI TỪ ĐẦU *(29/08)*
//! =================================================================================================
//! Bản cài 3.8 in ra stderr ngay lúc khởi động:
//!
//! ```text
//! [retouch] keotha: không thấy lớp WryWebView — bỏ móc, thả nhiều file rơi về đường wry cũ
//! ```
//!
//! Mã 27/08 tra lớp bằng `AnyClass::get(c"WryWebView")`, tin rằng `define_class!` của wry đăng ký
//! đúng chuỗi ấy. **Nó không.** `objc2` 0.6.4 sinh tên lớp bằng `__define_class_name!`, và khi
//! `define_class!` KHÔNG khai `#[name = …]` (wry không khai) thì tên là
//! `module_path!() ++ "::" ++ tên struct ++ CARGO_PKG_VERSION`. Đọc thẳng từ binary đã ký:
//!
//! ```text
//! $ strings -a "SKY Engine.app/Contents/MacOS/retouch-engine" | grep WryWebView
//! wry::wkwebview::class::wry_web_view::WryWebView0.55.1      ← TÊN THẬT
//! wry::wkwebview::class::wry_web_view_parent::WryWebViewParent0.55.1
//! WryWebView                                                  ← chuỗi của CHÍNH MÃ NÀY
//! ```
//!
//! Tức móc **chưa từng cài được, kể cả bản dev** — dòng «lường trước» 27/08 («cài trượt thì chỉ
//! log») hoá ra là nhánh DUY NHẤT từng chạy, và cả tính năng chết câm suốt hai ngày. Ba bài học
//! đóng đinh ở đây:
//!
//!   1. **Tên lớp do `define_class!` sinh KHÔNG phải tên struct.** Nó mang cả đường module lẫn số
//!      bản của crate — nghĩa là chép chuỗi `wry::…::WryWebView0.55.1` vào đây cũng chỉ là dời cái
//!      bẫy sang lần `cargo update` kế tiếp.
//!   2. **Đừng hỏi tên. Hỏi CHÍNH ĐỐI TƯỢNG.** Tauri đưa được con trỏ webview thật
//!      (`WebviewWindow::with_webview` → `PlatformWebview::inner()`), nên lớp cần móc lấy được từ
//!      `object_getClass` của chính nó, rồi leo cây cha tới lớp ĐẦU TIÊN tự khai
//!      `performDragOperation:`. Đường này không có một chuỗi tên nào của wry, nên nó sống qua đổi
//!      tên, đổi module, đổi số bản.
//!   3. **Một dòng stderr KHÔNG phải một cách báo lỗi.** Xem `TRANG_THAI` + `drag_moc_trang_thai`
//!      bên dưới và phép `check:tukiem:app` «móc kéo-thả ĐÃ CÀI».
//!
//! =================================================================================================
//! CƠ CHẾ
//! =================================================================================================
//! `cai_moc_paths(app)` (gọi một lần trong `setup`, TRƯỚC cả nhánh tự kiểm — tauri 2.11.5
//! `app.rs::setup` dựng cửa sổ TRƯỚC khi chạy closure của mình, nên webview `main` đã có thật):
//!
//!   tim_lop_can_moc  ─ `object_getClass(webview)` → leo cây cha, dừng ở lớp ĐẦU TIÊN có
//!                      `performDragOperation:` trong DANH SÁCH RIÊNG của nó (không phải kế thừa)
//!                    ─ đòi lớp ấy là hậu duệ THỰC SỰ của `WKWebView`; chạm tới `WKWebView` mà
//!                      chưa thấy ai khai thì wry đã bỏ override → báo hỏng, KHÔNG móc lớp của
//!                      Apple.
//!
//!   moc_perform_drag ─ đọc `draggingPasteboard` của cú thả bằng đường HIỆN ĐẠI: từng
//!                      `NSPasteboardItem` một, type `public.file-url` — mỗi item tự mang
//!                      sandbox extension của nó nên không dính bẫy bản tổng hợp legacy
//!                    ─ RỖNG thì đọc nốt đường legacy (`NSFilenamesPboardType`, đúng đường wry
//!                      sắp tự đi) — xem mục 3.9 ngay dưới cho lý do
//!                    ─ chất danh sách vào KHO (đè, mỗi cú thả một kho mới)
//!                    ─ gọi IMP GỐC của wry: mọi hành vi cũ (event Enter/Drop, trả YES/NO)
//!                      giữ nguyên từng bit.
//!
//! Frontend (`src/lib/dropRouter.ts`) nhận sự kiện Tauri rồi hỏi `drag_paths` — VÔ ĐIỀU KIỆN, kể
//! cả khi wry đưa về `paths: []`; kho dài hơn thì dùng kho, không thì giữ nguyên.
//!
//! =================================================================================================
//! BẢN 3.9: MÓC CÀI ĐƯỢC RỒI, MÀ THẢ 3 FILE LẠI RA «ĐÂY KHÔNG PHẢI FILE VIDEO» *(chữa 30/08)*
//! =================================================================================================
//! Móc 29/08 cài được thật (bản cài in đúng dòng «đã móc … trên lớp wry::wkwebview…»), nhưng cú
//! thả THẬT vẫn hỏng — và hỏng nặng hơn trước: 3 file .mp4 vào Fast Cut ra câu «That is not a
//! video file». Căn nguyên nằm ở PHÍA JS chứ không ở đây, và nó truy được bằng chính mã: câu ấy
//! nổ ở đúng một chỗ (`CutWorkspace`, nhánh `!keep.length`), `keep` rỗng ⇒ `names` rỗng ⇒
//! `paths` và `files` cùng rỗng — mà đường duy nhất giao một payload như thế là nhánh `dragText`
//! của `initNative`. Tức **wry đưa về `paths: []`**, `dropRouter` chỉ hỏi kho khi
//! `paths.length > 0`, nên cú thả FILE bị định tuyến thành cú thả CHỮ và cái kho đầy ba đường dẫn
//! nằm đó không ai mở.
//!
//! Hai bài học, và cả hai đều là bài học về HÌNH DẠNG chứ không về một dòng mã:
//!
//!   4. **Đừng để cái nguồn tin mình vừa chứng minh là sai giữ quyền phủ quyết.** Cả mũi này tồn
//!      tại vì danh sách của wry không đáng tin; vậy mà bản 3.9 vẫn để chính danh sách ấy quyết
//!      định có nên hỏi kho hay không. Một `if` là đủ để vô hiệu hoá toàn bộ mũi.
//!   5. **Lưới đỡ phải nằm ở nơi còn quyền đọc.** Kho nay là câu trả lời DUY NHẤT cho «cú thả này
//!      có file không», nên một kho rỗng đắt hơn hẳn trước. Vì thế `gom_tu_pasteboard` đọc nốt
//!      đường legacy khi đường hiện đại về rỗng: bên trong callback thì cả hai đường đều đọc
//!      được, còn ngoài callback thì không đường nào đọc được nữa.
//!
//! Vì sao KHO là lấy-là-xoá (`take`): sự kiện drag-drop tới JS SAU khi móc đã ghi kho (hook chạy
//! trong `performDragOperation:`, wry emit event từ trong đó), nên mỗi cú thả đọc đúng kho của
//! mình; `take` bảo đảm không cú thả nào mượn được kho của cú trước — đúng bài học `changeCount`
//! của `drag_text`.

use std::sync::Mutex;

use serde::Serialize;
use tauri::{AppHandle, Manager};

/// Kho của MỘT cú thả: móc ghi (đè), `drag_paths` lấy-và-xoá. `None` = chưa có cú thả nào
/// (hoặc móc chưa cài) — JS coi là "không có gì hơn" và dùng nguyên danh sách của wry.
static KHO_PATHS: Mutex<Option<Vec<String>>> = Mutex::new(None);

/// Khoá cho MỌI test đụng `KHO_PATHS` / `IMP_GOC`. `cargo test` chạy các test của một crate
/// song song TRONG MỘT tiến trình, nên hai test cùng ghi một `static` là một gate đỏ ngẫu nhiên —
/// loại tệ nhất, vì nó dạy người ta chạy lại cho tới khi xanh. Khoá bị nhiễm độc (một test khác
/// panic) vẫn dùng tiếp: cái cần bảo vệ là THỨ TỰ, không phải dữ liệu.
#[cfg(test)]
static KHOA_TEST: Mutex<()> = Mutex::new(());

/// Móc đã cài được hay chưa, và vì sao không. `None` = `cai_moc_paths` chưa chạy lần nào.
///
/// ĐÂY LÀ VẾ CHỮA BÀI HỌC 3 Ở ĐẦU FILE. Trước 29/08 câu trả lời ấy chỉ tồn tại dưới dạng một dòng
/// `eprintln!` — mà stderr của một app GUI mở bằng Finder đi vào hư không, nên tính năng hỏng suốt
/// hai ngày mà không gate nào đỏ và không người dùng nào được báo. Nay nó là DỮ LIỆU: lệnh
/// `drag_moc_trang_thai` đọc được từ giao diện (một dòng nhắc cho Đại ca) và từ trang tự kiểm
/// (phép khẳng định của `check:tukiem:app`).
static TRANG_THAI: Mutex<Option<TrangThaiMoc>> = Mutex::new(None);

/// Trạng thái cài móc, đúng ba trường vì đúng ba câu người đọc cần: cài được không, cài lên lớp
/// nào (để lần sau wry đổi tên thì biết ngay tên mới), và nếu không thì vì sao.
#[derive(Serialize, Clone, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct TrangThaiMoc {
    pub da_cai: bool,
    /// Tên ObjC THẬT của lớp đã móc — `null` khi không móc được.
    pub lop: Option<String>,
    /// Câu giải thích khi `daCai = false`. Luôn `null` khi đã cài.
    pub ly_do: Option<String>,
}

impl TrangThaiMoc {
    fn xong(lop: String) -> Self {
        Self { da_cai: true, lop: Some(lop), ly_do: None }
    }
    fn hong(ly_do: impl Into<String>) -> Self {
        Self { da_cai: false, lop: None, ly_do: Some(ly_do.into()) }
    }
}

/// Ghi trạng thái + in stderr MỘT lần. stderr vẫn giữ (nó là thứ đọc được khi chạy binary bằng
/// tay, đúng cách bug này bị bắt), nhưng nó không còn là đường DUY NHẤT nữa.
fn ghi_trang_thai(tt: TrangThaiMoc) {
    if tt.da_cai {
        eprintln!(
            "[retouch] keotha: đã móc performDragOperation: trên lớp {} — thả nhiều file gom đủ N đường dẫn",
            tt.lop.as_deref().unwrap_or("?")
        );
    } else {
        eprintln!(
            "[retouch] keotha: KHÔNG cài được móc ({}) — thả nhiều file rơi về đường wry cũ (chỉ 1 file)",
            tt.ly_do.as_deref().unwrap_or("?")
        );
    }
    if let Ok(mut o) = TRANG_THAI.lock() {
        *o = Some(tt);
    }
}

/// Danh sách đường dẫn ĐẦY ĐỦ của cú thả vừa rồi — hoặc `None` nếu không có gì tốt hơn danh
/// sách wry đã đưa. Gọi từ `dropRouter.initNative` ngay sau sự kiện `tauri://drag-drop` có path.
#[tauri::command]
pub fn drag_paths() -> Option<Vec<String>> {
    KHO_PATHS
        .lock()
        .ok()?
        .take()
        .filter(|paths| !paths.is_empty())
}

/// Móc có cài được không. Giao diện hỏi câu này để biết có phải nói với Đại ca rằng bản này chỉ
/// nhận được một file mỗi cú thả — xem `dropRouter.ts::mocKeoThaDaCai`.
#[tauri::command]
pub fn drag_moc_trang_thai() -> TrangThaiMoc {
    TRANG_THAI
        .lock()
        .ok()
        .and_then(|o| o.clone())
        .unwrap_or_else(|| TrangThaiMoc::hong("cai_moc_paths chưa chạy"))
}

/// `file://…` → đường dẫn tuyệt đối. Hàm THUẦN — toàn bộ phần phân giải tách khỏi ObjC để test
/// được bằng `cargo test` (phiên kéo thật của Finder không dựng được bằng máy, xem đầu
/// `scripts/check-drop.mjs`).
///
/// Luật, theo đúng thứ Finder ghi lên item `public.file-url`:
///   • chỉ nhận scheme `file`, host rỗng hoặc `localhost` — mọi thứ khác trả `None` (một item
///     lạ bị bỏ thì kho NGẮN đi, và JS tự rơi về danh sách wry — hỏng một cách an toàn);
///   • giải %XX theo BYTE rồi mới ghép UTF-8: tên file tiếng Việt là nhiều byte một ký tự,
///     giải theo ký tự là ra rác; chuỗi byte không phải UTF-8 hợp lệ → `None`;
///   • cắt dấu `/` cuối (URL thư mục của Finder luôn có) — engine nhận path, không nhận URL.
// Hệ khác: chỉ test dùng tới hàm này (thân móc là macOS-only) — không phải mã chết thật.
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
pub(crate) fn duong_dan_tu_file_url(url: &str) -> Option<String> {
    let phan_sau = url.strip_prefix("file://")?;
    // Host nằm trước dấu '/' đầu tiên. Không có '/' nào thì không có path — loại.
    let bat_dau_path = phan_sau.find('/')?;
    let host = &phan_sau[..bat_dau_path];
    if !(host.is_empty() || host.eq_ignore_ascii_case("localhost")) {
        return None;
    }
    let ma_hoa = &phan_sau[bat_dau_path..];
    let mut bytes = Vec::with_capacity(ma_hoa.len());
    let mut chuoi = ma_hoa.bytes();
    while let Some(b) = chuoi.next() {
        if b == b'%' {
            // %XX thiếu chữ số hay không phải hex là URL hỏng — None chứ đừng đoán.
            let cao = (chuoi.next()? as char).to_digit(16)?;
            let thap = (chuoi.next()? as char).to_digit(16)?;
            bytes.push((cao * 16 + thap) as u8);
        } else {
            bytes.push(b);
        }
    }
    let mut path = String::from_utf8(bytes).ok()?;
    while path.len() > 1 && path.ends_with('/') {
        path.pop();
    }
    Some(path)
}

/// Cài móc. Gọi MỘT lần từ `setup`, và không panic bất kể chuyện gì: cài trượt thì app chạy y như
/// trước khi có mũi này (thả nhiều file lại chỉ vào một), còn panic trong setup là app không mở
/// được. Khác 27/08 ở chỗ: cài trượt nay để lại DẤU đọc được bằng máy (`TRANG_THAI`), nên nó
/// không thể trượt im lặng lần nữa.
pub(crate) fn cai_moc_paths(app: &AppHandle) {
    let Some(cua_so) = app.get_webview_window("main") else {
        ghi_trang_thai(TrangThaiMoc::hong("không thấy cửa sổ `main` — setup gọi quá sớm?"));
        return;
    };
    // `with_webview` chạy NGAY TẠI CHỖ khi người gọi đang ở main thread (tauri-runtime-wry
    // `send_user_message` rẽ nhánh theo `ThreadId`), mà `setup` thì luôn ở main thread — nên
    // `TRANG_THAI` đã có câu trả lời trước khi hàm này trả về, và nhánh tự kiểm ngay sau đó đọc
    // được. Nếu Tauri đổi chuyện đó thì đường ghi vẫn đúng, chỉ trễ vài mili giây.
    if let Err(e) = cua_so.with_webview(|pw| {
        // SAFETY: `inner()` trả con trỏ webview NSView mà runtime đang giữ sống; closure này chạy
        // trên main thread (hợp đồng của `with_webview`), đúng nơi AppKit cho phép đụng vào nó.
        ghi_trang_thai(unsafe { moc::cai_tu_webview(pw.inner()) });
    }) {
        ghi_trang_thai(TrangThaiMoc::hong(format!("with_webview hỏng: {e}")));
    }
}

#[cfg(target_os = "macos")]
mod moc {
    //! Phần ObjC — chỉ macOS. Mọi thứ ở đây chạy trên MAIN THREAD (AppKit giao
    //! `performDragOperation:` ở đó), nên khoá `KHO_PATHS` không bao giờ tranh nhau với chính nó.
    use std::ffi::c_void;
    use std::sync::OnceLock;

    use objc2::msg_send;
    use objc2::runtime::{AnyClass, AnyObject, Bool, Imp, Sel};
    use objc2::sel;
    use objc2_app_kit::{NSPasteboard, NSPasteboardTypeFileURL};

    use super::{duong_dan_tu_file_url, TrangThaiMoc, KHO_PATHS};

    /// Chữ ký thật của `- (BOOL)performDragOperation:(id<NSDraggingInfo>)sender`.
    type PerformDragFn = unsafe extern "C-unwind" fn(*mut AnyObject, Sel, *mut AnyObject) -> Bool;

    /// IMP gốc của wry — set đúng MỘT lần trước khi hoán, và móc chỉ chạy sau khi hoán,
    /// nên `get()` trong móc không bao giờ trống.
    static IMP_GOC: OnceLock<PerformDragFn> = OnceLock::new();

    /// Lớp của Apple mà webview của wry PHẢI là hậu duệ. Tên này là API công khai của WebKit —
    /// nó ổn định theo cách tên do `define_class!` sinh ra thì không (xem đầu file).
    const LOP_GOC_APPLE: &std::ffi::CStr = c"WKWebView";

    /// Lớp ĐẦU TIÊN trên cây cha (kể cả `bat_dau`) tự khai `performDragOperation:` trong danh
    /// sách method RIÊNG của nó, với điều kiện lớp ấy còn nằm DƯỚI `WKWebView`.
    ///
    /// Vì sao leo cây thay vì móc thẳng lớp của đối tượng: lớp trực tiếp của một NSObject có thể
    /// là một lớp do RUNTIME dựng (KVO gắn `NSKVONotifying_…` khi có ai `addObserver:`), và lớp
    /// ấy không có IMP nào để hoán. Lớp tự khai method mới là lớp có IMP thật.
    ///
    /// Vì sao `instance_methods()` (danh sách riêng) chứ không `instance_method()` (tra cả cây
    /// cha): hàm sau trả về method KẾ THỪA, nên vòng lặp sẽ dừng ngay ở lớp con đầu tiên và hoán
    /// nhầm IMP của cha — tức móc lên `WKWebView` của Apple cho MỌI webview trong tiến trình.
    ///
    /// Chạm tới chính `WKWebView` là DỪNG VÀ BÁO LỖI, không phải «thôi thì móc tạm»: móc lên lớp
    /// của Apple là đổi hành vi kéo-thả của mọi webview, để chữa một triệu chứng mà nguyên nhân
    /// (wry bỏ override) chưa ai đọc.
    fn tim_lop_can_moc(
        bat_dau: &'static AnyClass,
        sel: Sel,
    ) -> Result<&'static AnyClass, String> {
        let Some(goc) = AnyClass::get(LOP_GOC_APPLE) else {
            return Err("không thấy lớp WKWebView của hệ".into());
        };
        let mut hien_tai = Some(bat_dau);
        let mut duong_di: Vec<String> = Vec::new();
        while let Some(lop) = hien_tai {
            if std::ptr::eq(lop, goc) {
                return Err(format!(
                    "leo tới WKWebView của Apple mà không lớp nào tự khai {sel} (đã qua: {}) \
                     — wry đã bỏ override; KHÔNG móc lớp của hệ",
                    duong_di.join(" → ")
                ));
            }
            duong_di.push(lop.name().to_string_lossy().into_owned());
            if lop.instance_methods().iter().any(|m| m.name() == sel) {
                return Ok(lop);
            }
            hien_tai = lop.superclass();
        }
        Err(format!(
            "hết cây cha mà không gặp WKWebView (đã qua: {}) — đối tượng này không phải webview",
            duong_di.join(" → ")
        ))
    }

    /// Cài móc từ CON TRỎ WEBVIEW THẬT của Tauri (`PlatformWebview::inner()`).
    ///
    /// # Safety
    /// `inner` phải là con trỏ tới đối tượng webview mà runtime đang giữ sống, và lời gọi phải ở
    /// main thread — cả hai đều là hợp đồng của `with_webview`.
    pub(super) unsafe fn cai_tu_webview(inner: *mut c_void) -> TrangThaiMoc {
        if inner.is_null() {
            return TrangThaiMoc::hong("PlatformWebview::inner() trả con trỏ rỗng");
        }
        // SAFETY: người gọi bảo đảm `inner` là một đối tượng ObjC còn sống (xem doc).
        let obj: &AnyObject = unsafe { &*(inner as *mut AnyObject) };
        let sel = sel!(performDragOperation:);
        let lop = match tim_lop_can_moc(obj.class(), sel) {
            Ok(l) => l,
            Err(e) => {
                liet_ke_ung_vien();
                return TrangThaiMoc::hong(e);
            }
        };
        // SAFETY: `lop` vừa được `tim_lop_can_moc` khẳng định là lớp TỰ KHAI `sel` và nằm dưới
        // WKWebView — đúng hai điều kiện mà `cai_len_lop` đòi ở người gọi.
        match unsafe { cai_len_lop(lop, sel) } {
            Ok(ten) => TrangThaiMoc::xong(ten),
            Err(e) => TrangThaiMoc::hong(e),
        }
    }

    /// Hoán IMP `sel` của MỘT lớp đã chọn sang móc, giữ IMP gốc lại để gọi tiếp.
    ///
    /// Tách khỏi `cai_tu_webview` vì một lý do NGHIỆM THU, không phải vì gọn: có seam này thì
    /// `cargo test` dựng được một lớp thật, cài móc lên nó, rồi **gửi thật** `performDragOperation:`
    /// qua runtime ObjC (xem `tests_macos::tha_that_qua_perform_drag_operation_gom_du_ba_path`).
    /// Một dòng log «đã móc» KHÔNG phải nghiệm thu — phép thử phải đi qua thân móc.
    ///
    /// # Safety
    /// `lop` phải TỰ KHAI `sel` trong danh sách method riêng của nó (không phải kế thừa): hoán một
    /// `Method` kế thừa là hoán IMP của lớp CHA, tức của mọi lớp anh em.
    pub(super) unsafe fn cai_len_lop(lop: &AnyClass, sel: Sel) -> Result<String, String> {
        let ten = lop.name().to_string_lossy().into_owned();
        let Some(phuong_thuc) = lop.instance_method(sel) else {
            // Không thể xảy ra (người gọi vừa tìm thấy nó trong danh sách riêng) — nhưng «không
            // thể xảy ra» chính là câu đã viết cho nhánh 27/08.
            return Err(format!("{ten} khai {sel:?} mà không lấy được Method"));
        };
        // SAFETY: transmute giữa hai kiểu con trỏ hàm; chữ ký ObjC của method này cố định
        // (id, SEL, id) -> BOOL từ thời NSView có kéo-thả.
        let goc: PerformDragFn =
            unsafe { std::mem::transmute::<Imp, PerformDragFn>(phuong_thuc.implementation()) };
        if IMP_GOC.set(goc).is_err() {
            // Đã móc rồi (setup không chạy hai lần, nhưng cửa sổ thứ hai thì có thể) — móc lần nữa
            // là bọc móc vào chính nó, tức mỗi cú thả gọi hai lượt đọc pasteboard.
            return Ok(ten);
        }
        // SAFETY: móc giữ nguyên chữ ký và LUÔN gọi IMP gốc — hành vi wry không đổi một bit,
        // chỉ thêm một lượt đọc pasteboard ngay trước.
        unsafe {
            phuong_thuc
                .set_implementation(std::mem::transmute::<PerformDragFn, Imp>(moc_perform_drag));
        }
        Ok(ten)
    }

    /// In ra mọi lớp đã đăng ký trông giống webview, để lần hỏng SAU chẩn đoán được trong MỘT
    /// lượt chạy thay vì một buổi soi `strings`. Chỉ chạy ở nhánh hỏng: `objc_copyClassList` cấp
    /// phát một mảng vài chục nghìn con trỏ.
    fn liet_ke_ung_vien() {
        let goc = AnyClass::get(LOP_GOC_APPLE);
        let mut hau_due = Vec::new();
        let mut ten_giong = Vec::new();
        for lop in AnyClass::classes().iter() {
            let ten = lop.name().to_string_lossy().into_owned();
            if ten.contains("WebView") || ten.contains("Wry") {
                ten_giong.push(ten.clone());
            }
            if let Some(g) = goc {
                let mut cha = lop.superclass();
                while let Some(c) = cha {
                    if std::ptr::eq(c, g) {
                        hau_due.push(ten);
                        break;
                    }
                    cha = c.superclass();
                }
            }
        }
        eprintln!("[retouch] keotha: hậu duệ của WKWebView đang đăng ký: {hau_due:?}");
        eprintln!("[retouch] keotha: lớp có tên giống webview: {ten_giong:?}");
    }

    /// Thân móc — chạy đúng lúc AppKit giao cú thả, TRƯỚC wry: đây là thời điểm duy nhất
    /// file-flavor của drag pasteboard còn đọc được (phép đo 20/08).
    unsafe extern "C-unwind" fn moc_perform_drag(
        this: *mut AnyObject,
        sel: Sel,
        drag_info: *mut AnyObject,
    ) -> Bool {
        let paths = gom_paths(drag_info);
        // Đè kho VÔ ĐIỀU KIỆN — kể cả rỗng (cú kéo link chẳng hạn): kho cũ của cú thả trước
        // không được sống sót sang cú này.
        if let Ok(mut kho) = KHO_PATHS.lock() {
            *kho = Some(paths);
        }
        let goc = *IMP_GOC.get().expect("moc_perform_drag chỉ được cài sau khi IMP_GOC đã set");
        // SAFETY: gọi lại đúng IMP wry đã đăng ký, đúng receiver/selector/tham số vừa nhận.
        unsafe { goc(this, sel, drag_info) }
    }

    /// Gom path từ `draggingPasteboard` bằng đường HIỆN ĐẠI: từng `NSPasteboardItem`, type
    /// `public.file-url`. KHÔNG đụng `NSFilenamesPboardType` — chính bản tổng hợp legacy đó là
    /// thứ trả 1/3 phần tử (xem doc đầu file).
    unsafe fn gom_paths(drag_info: *mut AnyObject) -> Vec<String> {
        if drag_info.is_null() {
            return Vec::new();
        }
        // SAFETY: `drag_info` là id<NSDraggingInfo> AppKit vừa giao; `draggingPasteboard` là
        // method bắt buộc của protocol, trả NSPasteboard* autoreleased — chỉ dùng trong khung
        // gọi này, không giữ lại.
        let pb: *mut NSPasteboard = unsafe { msg_send![&*drag_info, draggingPasteboard] };
        if pb.is_null() {
            return Vec::new();
        }
        gom_tu_pasteboard(unsafe { &*pb })
    }

    /// Vế đọc-pasteboard tách riêng để test được bằng `cargo test` trên một pasteboard THẬT
    /// (xem test `gom_tu_pasteboard_du_ba_item` — phiên kéo của Finder không dựng được bằng
    /// máy, nhưng phần «từng item một, đọc public.file-url» thì dựng được nguyên xi).
    pub(super) fn gom_tu_pasteboard(pb: &NSPasteboard) -> Vec<String> {
        let hien_dai = gom_hien_dai(pb);
        if !hien_dai.is_empty() {
            return hien_dai;
        }
        // KHO RỖNG THÌ THỬ NỐT ĐƯỜNG LEGACY — thêm 30/08, và nó KHÔNG mâu thuẫn với doc đầu file.
        // Đường legacy vẫn là đường SAI để đi trước (nó là thứ trả 1/N), nhưng từ 30/08 phía JS
        // coi KHO là câu trả lời DUY NHẤT cho câu hỏi «cú thả này có file không» — nên một kho
        // rỗng nay đắt hơn hẳn trước: nó biến một cú thả file thành một cú thả «chữ». Đọc thêm
        // một lượt ở ĐÂY, bên trong callback, làm cho kho không bao giờ NGHÈO HƠN danh sách mà
        // wry sắp tự đọc — «không bao giờ tệ hơn hiện trạng» thành một bất biến của mã, không
        // còn là một câu hứa trong chú thích.
        gom_legacy(pb)
    }

    /// Đường HIỆN ĐẠI: từng `NSPasteboardItem`, type `public.file-url`.
    fn gom_hien_dai(pb: &NSPasteboard) -> Vec<String> {
        // SAFETY: đọc `static` do AppKit xuất — bất biến suốt vòng đời tiến trình (cùng lẽ với
        // `drag_text` trong lib.rs).
        let kieu_file_url = unsafe { NSPasteboardTypeFileURL };
        let mut ket_qua = Vec::new();
        // (mọi *method* của objc2 0.6 đều safe — cùng ghi chú trong doc `drag_text`)
        if let Some(items) = pb.pasteboardItems() {
            for item in &items {
                let Some(url) = item.stringForType(kieu_file_url) else {
                    continue; // item không phải file (chữ, ảnh promise…) — bỏ, không phải lỗi
                };
                if let Some(path) = duong_dan_tu_file_url(&url.to_string()) {
                    ket_qua.push(path);
                }
            }
        }
        ket_qua
    }

    /// Đường LEGACY (`NSFilenamesPboardType`) — CHỈ dùng làm lưới đỡ khi đường hiện đại về rỗng.
    /// Đây đúng đường mà `wry::wkwebview::drag_drop::collect_paths` đi; đọc lại nó ở đây là để
    /// kho luôn ≥ danh sách của wry, không phải để thay đường hiện đại.
    ///
    /// Khác wry ở một chỗ đáng tiền: wry `.unwrap()` hai lần (type có mặt mà property list về
    /// `nil` là PANIC bên trong một callback ObjC). Ở đây mọi bước đều là `Option` — một cú thả
    /// lạ làm app im lặng rơi về đường cũ, không làm app chết.
    #[allow(deprecated)] // NSFilenamesPboardType: đã bỏ từ macOS 10.14, cố ý dùng làm lưới đỡ.
    fn gom_legacy(pb: &NSPasteboard) -> Vec<String> {
        use objc2_app_kit::NSFilenamesPboardType;
        use objc2_foundation::{NSArray, NSString};

        // SAFETY: `static` của AppKit, bất biến suốt vòng đời tiến trình.
        let kieu = unsafe { NSFilenamesPboardType };
        if pb
            .availableTypeFromArray(&NSArray::arrayWithObject(kieu))
            .is_none()
        {
            return Vec::new();
        }
        let Some(pl) = pb.propertyListForType(kieu) else {
            return Vec::new();
        };
        let Ok(mang) = pl.downcast::<NSArray>() else {
            return Vec::new();
        };
        let mut ket_qua = Vec::new();
        for phan_tu in mang.iter() {
            if let Ok(s) = phan_tu.downcast::<NSString>() {
                ket_qua.push(s.to_string());
            }
        }
        ket_qua
    }

    /// ĐỐI CHỨNG CỦA CHÍNH CÁI BUG 29/08, chạy được bằng `cargo test` (không cần bản cài).
    ///
    /// Dựng hai lớp THẬT trong runtime — một «WryWebView giả» là hậu duệ `WKWebView` tự khai
    /// `performDragOperation:`, và một lớp con của nó KHÔNG khai gì (đóng vai `NSKVONotifying_…`)
    /// — rồi đòi ba điều:
    ///   1. bắt đầu từ lớp con phải leo QUA nó và dừng ở lớp TỰ KHAI (nếu dừng sớm thì
    ///      `set_implementation` sẽ hoán một Method kế thừa, tức hoán IMP của lớp cha);
    ///   2. `WKWebView` của Apple thì bị TỪ CHỐI — nhánh «không móc lớp của hệ»;
    ///   3. một lớp ngoài cây WKWebView (NSObject) cũng bị từ chối.
    ///
    /// Không dựng INSTANCE nào: `tim_lop_can_moc` chỉ cần cây lớp, mà `[[WKWebView alloc] init]`
    /// trong một cargo test không có run loop là một cách hỏng không liên quan gì tới thứ đang đo.
    #[cfg(test)]
    mod tests_lop {
        use objc2::runtime::{AnyClass, AnyObject, Bool, ClassBuilder, Sel};
        use objc2::sel;

        use super::tim_lop_can_moc;

        // Nhận receiver bằng CON TRỎ chứ không `&AnyObject`: `MethodImplementation` chỉ hiện
        // thực cho một lifetime CỤ THỂ, nên bản `&` ép ra một hàm bậc cao (`for<'a>`) mà trait
        // không khớp — lỗi «implementation is not general enough».
        extern "C-unwind" fn khong_lam_gi(_this: *mut AnyObject, _sel: Sel, _info: *mut AnyObject) -> Bool {
            Bool::NO
        }

        #[test]
        fn tim_dung_lop_tu_khai_va_tu_choi_lop_cua_he() {
            let sel = sel!(performDragOperation:);
            let goc = AnyClass::get(c"WKWebView").expect("WebKit phải nạp được trong test này");

            // «WryWebView giả»: hậu duệ WKWebView, TỰ KHAI performDragOperation:.
            let mut b = ClassBuilder::new(c"SkyTestWryLikeWebView", goc)
                .expect("tên lớp test phải chưa ai dùng");
            // SAFETY: đúng chữ ký (id, SEL, id) -> BOOL của `performDragOperation:`.
            unsafe {
                b.add_method(
                    sel,
                    khong_lam_gi as extern "C-unwind" fn(*mut AnyObject, Sel, *mut AnyObject) -> Bool,
                )
            };
            let gia = b.register();

            // Lớp con KHÔNG khai gì — đóng vai lớp `NSKVONotifying_…` mà runtime chen vào.
            let con = ClassBuilder::new(c"SkyTestKVOLikeWebView", gia)
                .expect("tên lớp test phải chưa ai dùng")
                .register();

            let tim = tim_lop_can_moc(con, sel).expect("phải tìm ra lớp tự khai");
            assert_eq!(
                tim.name(),
                c"SkyTestWryLikeWebView",
                "phải leo QUA lớp con không khai và dừng ở lớp tự khai"
            );

            assert!(
                tim_lop_can_moc(goc, sel).is_err(),
                "WKWebView của Apple phải bị TỪ CHỐI, không được móc"
            );
            let nsobject = AnyClass::get(c"NSObject").expect("NSObject luôn có");
            assert!(
                tim_lop_can_moc(nsobject, sel).is_err(),
                "lớp ngoài cây WKWebView phải bị từ chối"
            );
        }
    }
}

/// Hệ khác chưa có bản cài nào (xem `drag_text`): không có AppKit thì không có gì để móc —
/// module RỖNG cùng tên là song sinh của bản macOS ở trên, để `cai_moc_paths()` compile
/// trên mọi hệ. `drag_paths` khi đó luôn trả `None` và JS dùng nguyên danh sách của wry —
/// không cần nhánh riêng ở frontend.
#[cfg(not(target_os = "macos"))]
mod moc {
    use std::ffi::c_void;

    use super::TrangThaiMoc;

    /// # Safety
    /// Không đụng gì tới `inner` — chữ ký `unsafe` chỉ để song sinh với bản macOS.
    pub(super) unsafe fn cai_tu_webview(_inner: *mut c_void) -> TrangThaiMoc {
        TrangThaiMoc::hong("hệ này không phải macOS — không có NSDraggingDestination để móc")
    }
}

/// TEST ObjC THẬT (chỉ macOS): dựng một pasteboard thật với BA item `public.file-url` riêng —
/// đúng hình dạng Finder ghi lên drag pasteboard khi kéo 3 file — và đòi `gom_tu_pasteboard`
/// trả đủ 3. Đây là phần lớn nhất của cú thả còn dựng được bằng máy (phiên kéo của Finder thì
/// không — dòng nghiệm thu mắt người nằm ở báo cáo mũi); đối chứng đỏ: thay thân hàm bằng
/// đường NSFilenamesPboardType kiểu wry thì ca «item thiếu file-url» dưới đây vẫn xanh nhưng
/// bản chất fix biến mất — nên test ghim vào ĐƯỜNG ĐỌC, không chỉ vào kết quả.
#[cfg(all(test, target_os = "macos"))]
mod tests_macos {
    use std::ptr::null_mut;
    use std::sync::atomic::{AtomicBool, AtomicPtr, Ordering};

    use objc2::msg_send;
    use objc2::rc::Retained;
    use objc2::runtime::{AnyClass, AnyObject, Bool, ClassBuilder, ProtocolObject, Sel};
    use objc2::sel;
    use objc2_app_kit::{NSPasteboard, NSPasteboardItem, NSPasteboardTypeFileURL, NSPasteboardWriting};
    use objc2_foundation::{NSArray, NSString};

    /// Dựng một pasteboard mang đúng hình dạng Finder ghi khi kéo N file: mỗi file MỘT
    /// `NSPasteboardItem` với `public.file-url` của riêng nó.
    fn pasteboard_ba_file() -> Retained<NSPasteboard> {
        let pb = NSPasteboard::pasteboardWithUniqueName();
        pb.clearContents();
        let items: Vec<Retained<ProtocolObject<dyn NSPasteboardWriting>>> = [
            "file:///tmp/tha-that-1.mp4",
            "file:///tmp/tha%20that%202.mp4",
            "file:///tmp/th%E1%BA%A3-that-3.mp4",
        ]
        .iter()
        .map(|u| {
            let item = NSPasteboardItem::new();
            // SAFETY: đọc `static` AppKit xuất, bất biến.
            assert!(item.setString_forType(&NSString::from_str(u), unsafe { NSPasteboardTypeFileURL }));
            ProtocolObject::from_retained(item)
        })
        .collect();
        assert!(pb.writeObjects(&NSArray::from_retained_slice(&items)));
        pb
    }

    /// Pasteboard mà lớp «drag info» giả sẽ trả về. Một `static` thay vì một ivar: test này
    /// chạy MỘT mình dưới `KHOA_TEST`, còn `ClassBuilder::add_ivar` + đường đọc ivar là hai
    /// API đổi theo bản objc2 — không đáng đánh cược một phép nghiệm thu vào đó.
    static PB_GIA: AtomicPtr<NSPasteboard> = AtomicPtr::new(null_mut());
    /// IMP gốc có được gọi lại không. Móc mà nuốt cú thả là wry mất luôn sự kiện `tauri://drag-drop`.
    static GOC_DA_CHAY: AtomicBool = AtomicBool::new(false);

    extern "C-unwind" fn dragging_pasteboard_gia(_this: *mut AnyObject, _sel: Sel) -> *mut NSPasteboard {
        PB_GIA.load(Ordering::SeqCst)
    }

    extern "C-unwind" fn perform_drag_goc_gia(
        _this: *mut AnyObject,
        _sel: Sel,
        _info: *mut AnyObject,
    ) -> Bool {
        GOC_DA_CHAY.store(true, Ordering::SeqCst);
        Bool::YES
    }

    /// ĐÂY LÀ PHÉP BỊT LỖ NGHIỆM THU CỦA BẢN 3.9 (30/08).
    ///
    /// Lượt trước cả «nghiệm thu» của cái móc là một dòng log «đã móc thành công»: không phép thử
    /// nào đi qua THÂN móc, vì phiên kéo thật của Finder không dựng được bằng máy. Nhưng phiên kéo
    /// không phải thứ duy nhất dựng được — `performDragOperation:` thì dựng được nguyên xi: một
    /// lớp tự khai selector ấy, một `NSPasteboard` thật với 3 item `public.file-url`, một đối
    /// tượng «drag info» trả về pasteboard đó, và MỘT lời gọi qua runtime ObjC.
    ///
    /// Ba khẳng định, và cả ba đều ĐỎ ĐƯỢC:
    ///   1. kho nhận ĐỦ 3 đường dẫn (rỗng thân `gom_tu_pasteboard` ⇒ đỏ);
    ///   2. IMP gốc VẪN chạy (bỏ lời gọi `goc(...)` cuối `moc_perform_drag` ⇒ đỏ — và trên bản
    ///      thật đó là cú làm wry không bao giờ phát `tauri://drag-drop`);
    ///   3. kho là LẤY-LÀ-XOÁ nên cú thả sau không mượn được kho cú trước.
    #[test]
    fn tha_that_qua_perform_drag_operation_gom_du_ba_path() {
        let _khoa = super::KHOA_TEST.lock().unwrap_or_else(|e| e.into_inner());
        let sel = sel!(performDragOperation:);
        let nsobject = AnyClass::get(c"NSObject").expect("NSObject luôn có");

        // Lớp ĐÍCH — đóng vai `WryWebView`: tự khai `performDragOperation:`.
        let mut b = ClassBuilder::new(c"SkyTestDropTarget", nsobject).expect("tên lớp test phải chưa ai dùng");
        // SAFETY: đúng chữ ký (id, SEL, id) -> BOOL của `performDragOperation:`.
        unsafe {
            b.add_method(
                sel,
                perform_drag_goc_gia as extern "C-unwind" fn(*mut AnyObject, Sel, *mut AnyObject) -> Bool,
            )
        };
        let dich = b.register();

        // Lớp DRAG INFO — chỉ cần đúng một method mà móc hỏi tới.
        let mut b2 = ClassBuilder::new(c"SkyTestDragInfo", nsobject).expect("tên lớp test phải chưa ai dùng");
        // SAFETY: đúng chữ ký (id, SEL) -> NSPasteboard* của `draggingPasteboard`.
        unsafe {
            b2.add_method(
                sel!(draggingPasteboard),
                dragging_pasteboard_gia as extern "C-unwind" fn(*mut AnyObject, Sel) -> *mut NSPasteboard,
            )
        };
        let lop_info = b2.register();

        // SAFETY: `dich` vừa được dựng và TỰ KHAI `sel` — đúng hợp đồng của `cai_len_lop`.
        let ten = unsafe { super::moc::cai_len_lop(dich, sel) }.expect("phải cài được móc lên lớp test");
        assert_eq!(ten, "SkyTestDropTarget");

        let pb = pasteboard_ba_file();
        PB_GIA.store(Retained::as_ptr(&pb).cast_mut(), Ordering::SeqCst);
        GOC_DA_CHAY.store(false, Ordering::SeqCst);
        *super::KHO_PATHS.lock().unwrap() = None;

        // SAFETY: hai đối tượng NSObject vừa `new`, gửi đúng selector mà lớp của chúng khai.
        unsafe {
            let info: *mut AnyObject = msg_send![lop_info, new];
            let muc_tieu: *mut AnyObject = msg_send![dich, new];
            let ket: Bool = msg_send![muc_tieu, performDragOperation: info];
            assert!(ket.as_bool(), "móc phải trả nguyên giá trị của IMP gốc");
        }

        assert!(GOC_DA_CHAY.load(Ordering::SeqCst), "móc PHẢI gọi lại IMP gốc — nếu không wry mất cú thả");
        assert_eq!(
            super::drag_paths(),
            Some(vec![
                "/tmp/tha-that-1.mp4".to_string(),
                "/tmp/tha that 2.mp4".to_string(),
                "/tmp/thả-that-3.mp4".to_string(),
            ]),
            "một cú `performDragOperation:` THẬT với 3 item file-url phải chất đủ 3 đường dẫn vào kho",
        );
        assert_eq!(super::drag_paths(), None, "kho là lấy-là-xoá: cú thả sau không mượn được kho cú trước");
        PB_GIA.store(null_mut(), Ordering::SeqCst);
    }

    #[test]
    fn gom_tu_pasteboard_du_ba_item_va_bo_item_khong_phai_file() {
        let pb = NSPasteboard::pasteboardWithUniqueName();
        pb.clearContents();
        // Ba file + một item CHỮ (kéo lẫn một đoạn text) — item chữ phải bị bỏ qua êm.
        let urls = [
            "file:///tmp/keotha%20test%201.mp4",
            "file:///tmp/keotha2.mov",
            "file:///tmp/kh%C3%B4ng%20d%E1%BA%A5u.mp4",
        ];
        let mut items: Vec<objc2::rc::Retained<ProtocolObject<dyn NSPasteboardWriting>>> = urls
            .iter()
            .map(|u| {
                let item = NSPasteboardItem::new();
                // SAFETY: đọc `static` AppKit xuất, bất biến (cùng lẽ với thân hàm chính).
                assert!(item.setString_forType(&NSString::from_str(u), unsafe { NSPasteboardTypeFileURL }));
                ProtocolObject::from_retained(item)
            })
            .collect();
        let item_chu = NSPasteboardItem::new();
        assert!(item_chu.setString_forType(
            &NSString::from_str("chỉ là một câu chữ"),
            unsafe { objc2_app_kit::NSPasteboardTypeString },
        ));
        items.push(ProtocolObject::from_retained(item_chu));
        assert!(pb.writeObjects(&NSArray::from_retained_slice(&items)), "writeObjects phải ăn");

        assert_eq!(
            super::moc::gom_tu_pasteboard(&pb),
            vec![
                "/tmp/keotha test 1.mp4".to_string(),
                "/tmp/keotha2.mov".to_string(),
                "/tmp/không dấu.mp4".to_string(),
            ],
            "phải đủ 3 path theo đúng thứ tự item, item chữ bị bỏ qua"
        );
    }
}

#[cfg(test)]
mod tests {
    use super::duong_dan_tu_file_url;

    /// Ca thẳng: URL Finder chuẩn, không mã hoá gì.
    #[test]
    fn giai_url_thang() {
        assert_eq!(
            duong_dan_tu_file_url("file:///Users/a/video.mp4").as_deref(),
            Some("/Users/a/video.mp4")
        );
    }

    /// Tên file tiếng Việt + khoảng trắng — đúng loại tên trong thư mục của Đại ca. %XX phải
    /// giải theo BYTE rồi mới ghép UTF-8: "ễ" là 3 byte (%E1%BB%85).
    #[test]
    fn giai_url_tieng_viet_va_khoang_trang() {
        assert_eq!(
            duong_dan_tu_file_url("file:///Users/nguy%E1%BB%85n/vi%20deo%201.mov").as_deref(),
            Some("/Users/nguyễn/vi deo 1.mov")
        );
    }

    /// Dạng có host `localhost` — hợp lệ theo RFC 8089 và từng gặp ở pasteboard cũ.
    #[test]
    fn giai_url_co_localhost() {
        assert_eq!(
            duong_dan_tu_file_url("file://localhost/Users/a/b.mp4").as_deref(),
            Some("/Users/a/b.mp4")
        );
    }

    /// URL thư mục của Finder mang dấu '/' cuối — engine cần path, không cần dấu đó.
    #[test]
    fn giai_url_thu_muc_cat_gach_cuoi() {
        assert_eq!(
            duong_dan_tu_file_url("file:///Users/a/Folder/").as_deref(),
            Some("/Users/a/Folder")
        );
    }

    /// Ba ca phải bị LOẠI (trả None) — loại là kho ngắn đi và JS rơi về danh sách wry, không
    /// bao giờ được đoán bừa ra một path:
    ///   • scheme khác `file` (một item link lẫn trong cú kéo)
    ///   • host lạ (file trên máy khác — app này không với tới)
    ///   • %XX hỏng (không phải hex / thiếu chữ số)
    #[test]
    fn loai_scheme_khac_host_la_va_phan_tram_hong() {
        assert_eq!(duong_dan_tu_file_url("https://youtube.com/watch?v=x"), None);
        assert_eq!(duong_dan_tu_file_url("file://maykhac.local/Users/a/b.mp4"), None);
        assert_eq!(duong_dan_tu_file_url("file:///Users/a/%GZ.mp4"), None);
        assert_eq!(duong_dan_tu_file_url("file:///Users/a/%E"), None);
    }

    /// Byte giải ra không phải UTF-8 hợp lệ → None (đường dẫn macOS luôn là UTF-8; thứ khác là
    /// dữ liệu hỏng, đừng nhét vào engine).
    #[test]
    fn loai_byte_khong_phai_utf8() {
        assert_eq!(duong_dan_tu_file_url("file:///Users/a/%FF%FE.mp4"), None);
    }

    /// Hợp đồng của `drag_paths` với dropRouter, đủ ba vế — GỘP MỘT test vì cả ba dùng chung
    /// `KHO_PATHS` toàn cục mà cargo chạy test song song, tách ra là hai test giẫm kho của nhau:
    ///   1. lấy-là-xoá: lần đọc thứ hai trống — cú thả sau không mượn được kho cú trước;
    ///   2. kho RỖNG (cú kéo link) trả None chứ không phải Some([]) — JS chỉ kiểm null, một
    ///      mảng rỗng sẽ đè mất danh sách wry;
    ///   3. chưa ai ghi kho (móc không cài được) cũng là None.
    #[test]
    fn kho_lay_la_xoa_va_rong_tra_none() {
        let _khoa = super::KHOA_TEST.lock().unwrap_or_else(|e| e.into_inner());
        *super::KHO_PATHS.lock().unwrap() = Some(vec!["/a.mp4".into(), "/b.mp4".into()]);
        assert_eq!(
            super::drag_paths(),
            Some(vec!["/a.mp4".to_string(), "/b.mp4".to_string()])
        );
        assert_eq!(super::drag_paths(), None, "lần hai phải trống");

        *super::KHO_PATHS.lock().unwrap() = Some(Vec::new());
        assert_eq!(super::drag_paths(), None, "kho rỗng phải là None, không phải Some([])");
        assert_eq!(super::drag_paths(), None, "kho chưa ghi cũng là None");
    }

    /// Chưa gọi `cai_moc_paths` thì trạng thái phải là ĐỎ có lý do, KHÔNG phải một `Option` mà
    /// giao diện dễ đọc nhầm thành «ổn». Đây là vế bảo đảm nhánh «không cài được» luôn nói ra
    /// được — bài học 3 ở đầu file.
    #[test]
    fn trang_thai_mac_dinh_la_chua_cai() {
        let tt = super::drag_moc_trang_thai();
        assert!(!tt.da_cai || tt.lop.is_some(), "đã cài thì phải khai tên lớp");
        if !tt.da_cai {
            assert!(tt.ly_do.is_some(), "chưa cài thì phải có lý do đọc được");
        }
    }
}
