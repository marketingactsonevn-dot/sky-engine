/**
 * KÝ TỰ NÀO XML NUỐT ĐƯỢC — MỘT NGUỒN CHÂN LÝ DUY NHẤT.
 *
 * ==============================================================================================
 * SỰ CỐ FILE NÀY SINH RA ĐỂ CHỮA (02/08)
 * ==============================================================================================
 * Đại ca dán một tiêu đề từ Word vào lớp chữ. Word đặt Shift+Enter thành U+000B (vertical tab).
 * Trên màn hình nó vô hình; lúc XUẤT thì `designRender.ts` gói cây DOM vào một tài liệu SVG, và
 * XML 1.0 CẤM ký tự đó — trình duyệt từ chối rasterise, cả lô ảnh không ra file nào, kèm một
 * câu lỗi đoán mò. Một ký tự vô hình, dán từ Word, không có cách nào thấy trên màn hình.
 *
 * Nên chuyện "ký tự nào hợp lệ" phải có ĐÚNG MỘT chỗ khai, và cả hai cửa đều đi qua đây:
 *   • cửa VÀO  (`design.ts` / `useDesignStore.ts`) — dọn ngay lúc chữ vào store, xem `sanitizeForXml`;
 *   • cửa RA   (`designRender.ts`) — chà lần cuối trên markup đã serialize, xem `scrubXmlMarkup`.
 *
 * ==============================================================================================
 * VÌ SAO HAI HÀM CHỨ KHÔNG MỘT
 * ==============================================================================================
 * Hai cửa có QUYỀN khác nhau, không phải hai bản sao của một việc:
 *
 *   VÀO  được phép ĐOÁN Ý người soạn. U+000B/U+000C/U+0085/U+2028/U+2029 ở Word, Outlook, PDF
 *        đều LÀ dấu xuống dòng — người ta bấm Shift+Enter chứ không cố dán một ký tự điều khiển.
 *        Đổi chúng thành `\n` thật thì `white-space: pre` của overlay vẽ ra đúng chỗ ngắt dòng
 *        NGAY TRÊN MÀN HÌNH: người dùng thấy đúng thứ mình soạn ở Word, và ảnh xuất khớp màn
 *        hình. Xoá âm thầm thì hai chữ dính vào nhau; để nguyên thì nổ lúc xuất.
 *
 *   RA   KHÔNG được bịa nội dung. Tới đó thì U+0085/U+2028/U+2029 là ký tự HỢP LỆ của XML 1.0
 *        (chỉ C0 ngoài \t \n \r là cấm), mà CSS lại KHÔNG coi chúng là dấu ngắt dòng — đổi ở
 *        cửa ra là ảnh xuất ngắt dòng ở chỗ màn hình không ngắt. Nên cửa ra chỉ XOÁ đúng những
 *        mã XML thật sự cấm, không đụng gì khác. Nó là chốt chặn cho dữ liệu lọt qua cửa vào
 *        (bản cũ còn trong RAM, project file người khác sinh ra), không phải nơi sửa chữ.
 *
 * ==============================================================================================
 * BA BẪY ĐÃ TRẢ GIÁ
 * ==============================================================================================
 * 1. ĐỪNG DÁN KÝ TỰ THẬT VÀO MÃ NGUỒN. Mọi mã ở đây viết dạng `\uXXXX`: một U+000B nằm trong
 *    file .ts là thứ không ai nhìn thấy khi review, và chính nó là con bọ đang chữa.
 * 2. KHÔNG DÙNG LOOKBEHIND để bắt nửa cặp surrogate mồ côi. WKWebView của bản Tauri trên macOS
 *    cũ không có `(?<!…)` và sẽ ném SyntaxError NGAY LÚC NẠP MODULE — tức app trắng màn hình,
 *    một lỗi nặng hơn hẳn lỗi đang chữa. Cách né: cho regex khớp CẶP HỢP LỆ TRƯỚC (nó nuốt hai
 *    ký tự nên nửa sau không còn cơ hội khớp một mình), rồi mới tới nhánh một-ký-tự.
 * 3. EMOJI KHÔNG ĐƯỢC SUY SUYỂN. ❤️ (VS16) và 👨‍👩‍👧‍👦 (ZWJ) là cặp surrogate hợp lệ + ký tự nối;
 *    quét sai một nhịp là gia đình bốn người rụng mất hai. Nhánh cặp-hợp-lệ ở trên lo đúng việc
 *    đó — cả hai chuỗi đi qua hai hàm này ra NGUYÊN VĂN.
 */

/**
 * Một lượt quét, hai loại việc. Thứ tự nhánh là QUAN TRỌNG, đừng đảo:
 *   1. `[\uD800-\uDBFF][\uDC00-\uDFFF]` — cặp surrogate HỢP LỆ (mọi emoji ngoài BMP). Khớp
 *      trước để nuốt trọn hai ký tự ⇒ nửa sau không bị nhánh 2 tưởng là mồ côi. Bắt được thì
 *      GIỮ NGUYÊN — xem nhánh `m[0].length === 2` trong `scrub`.
 *   2. Phần còn lại là thứ phải xử: C0 cấm, hai ký tự "không phải ký tự" U+FFFE/U+FFFF, và mọi
 *      nửa cặp surrogate đứng một mình (đã lọt qua nhánh 1 nghĩa là mồ côi thật).
 *
 * `\t` `\n` `\r` (U+0009/000A/000D) KHÔNG có trong danh sách — đó đúng là ba mã duy nhất XML 1.0
 * cho phép trong vùng C0, và chữ nhiều dòng sống nhờ chúng.
 */
const SCAN_SOFT =
  /[\uD800-\uDBFF][\uDC00-\uDFFF]|[\u0000-\u0008\u000B\u000C\u000E-\u001F\u0085\u2028\u2029\uD800-\uDFFF\uFFFE\uFFFF]/g;

/** Bản cửa RA: y hệt, trừ U+0085/U+2028/U+2029 — chúng hợp lệ với XML nên không đụng tới. */
const SCAN_STRICT =
  /[\uD800-\uDBFF][\uDC00-\uDFFF]|[\u0000-\u0008\u000B\u000C\u000E-\u001F\uD800-\uDFFF\uFFFE\uFFFF]/g;

/** Năm mã mà Word/Outlook/PDF dùng làm dấu xuống dòng — chỉ cửa VÀO mới đổi chúng. */
const AS_LINE_BREAK = '\u000B\u000C\u0085\u2028\u2029';

/**
 * Chạy một lượt quét và CHỈ dựng chuỗi mới khi thật sự có gì để sửa.
 *
 * Trả NGUYÊN THAM CHIẾU khi chuỗi đã sạch, và đó không phải tiết kiệm vụn vặt: hàm này nằm trên
 * đường ghi store (mỗi phím gõ) lẫn đường xuất file. Trả object mới cho một chuỗi không đổi là
 * bắt React vẽ lại cả lớp design cho mỗi ký tự.
 */
function scrub(s: string, scan: RegExp, breaksToNewline: boolean): string {
  scan.lastIndex = 0;
  let out: string | null = null;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = scan.exec(s)) !== null) {
    // Cặp surrogate hợp lệ — nhánh 1. Không phải lỗi, chỉ đi ngang qua.
    if (m[0].length === 2) continue;
    if (out === null) out = '';
    out += s.slice(last, m.index);
    if (breaksToNewline && AS_LINE_BREAK.includes(m[0])) out += '\n';
    last = m.index + m[0].length;
  }
  return out === null ? s : out + s.slice(last);
}

/**
 * CỬA VÀO — dọn một chuỗi người dùng vừa gõ/dán trước khi nó vào store.
 *
 * Hệ quả người dùng thấy: dán tiêu đề từ Word có Shift+Enter, chỗ ngắt dòng hiện ra thành xuống
 * dòng THẬT ngay trên ảnh (trước: nhìn như một dòng liền, rồi cả lô không xuất được file nào).
 * Chuỗi sạch sẵn trả nguyên tham chiếu.
 */
export function sanitizeForXml(s: string): string {
  return scrub(s, SCAN_SOFT, true);
}

/**
 * CỬA RA — chốt chặn cuối trên markup đã serialize, chỉ XOÁ mã XML cấm, không đổi gì khác.
 *
 * Sau khi cửa vào làm việc thì đường này gần như luôn trả nguyên tham chiếu. Nó ở lại cho dữ
 * liệu chưa đi qua cửa vào: doc còn trong RAM từ bản trước khi sửa, project file do bản khác
 * sinh ra, và những nguồn chưa lường được. Giá đo trên chuỗi markup 29 MB: ~50 ms, so với vài
 * giây rasterise + `toBlob` là số lẻ.
 */
export function scrubXmlMarkup(s: string): string {
  return scrub(s, SCAN_STRICT, false);
}

/* Cố ý KHÔNG có `hasBadXmlChars()`: cả hai hàm trên đã trả nguyên tham chiếu khi chuỗi sạch, nên
   `sanitize(s) !== s` chính là phép hỏi đó, cùng một lượt quét, không thêm hàm nào để lệch nhau. */
