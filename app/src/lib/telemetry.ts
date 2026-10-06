/**
 * TELEMETRY LỖI TỰ NGUYỆN — PHẦN THUẦN (mục 15 của kế hoạch 5 phiên, 23/08).
 *
 * ════════════════════════════════════════════════════════════════════════════════════════════
 * FILE NÀY LÀ CÁI KHOÁ, KHÔNG PHẢI CÁI ỐNG
 * ════════════════════════════════════════════════════════════════════════════════════════════
 * App này chạy trong studio ảnh cưới. Thứ nằm trên đĩa của nó là ẢNH KHÁCH và TÊN KHÁCH — hai
 * thứ không được rời máy dù chỉ một byte, và không có «rò nhỏ» ở đây: một đường dẫn
 * `/Users/thu/Pictures/Cuoi Minh Anh - Quoc Bao 12-10/IMG_0417.CR2` đã nói ra tên chủ máy, tên
 * hai người khách, và ngày cưới của họ. Nút «Gửi log» (SH-11) hôm nay đóng gói NGUYÊN
 * `sessions/*.json`, tức nguyên bộ đường dẫn ấy — chấp nhận được khi CHÍNH Đại ca bấm nút và
 * nhìn thấy file .zip trên Desktop của mình, KHÔNG chấp nhận được cho một báo cáo mà app tự đề
 * nghị gửi đi.
 *
 * Nên tính năng này không phải «thêm một đường gửi», mà là «thêm một CỬA LỌC rồi mới cho đi qua»:
 *
 *   1. `locBaoCao()` dựng báo cáo từ một BẢN KHAI (`TRUONG_BAO_CAO`) — nó KHÔNG spread, không
 *      `{...dauVao}`, không `JSON.parse(JSON.stringify(store))`. Trường nào không có tên trong
 *      bản khai thì không có đường vào. Đây là lý do gate kiểm được «không có trường lạ lọt vào»:
 *      danh sách trường là DỮ LIỆU đọc được, không phải một hình dạng ngầm trong mã.
 *   2. `kiemBaoCao()` soát lại kết quả một lần nữa theo BỐN luật cấm (đường dẫn đầy đủ · byte ảnh
 *      · trường EXIF · khoá lạ). Hai lớp cho một việc là cố ý: lớp 1 chống lỗi thiết kế (ai đó
 *      thêm trường mới), lớp 2 chống lỗi nội dung (một trường HỢP LỆ mang một GIÁ TRỊ cấm — ví dụ
 *      `tomTat` vô tình nối cả đường dẫn vào câu).
 *
 * ════════════════════════════════════════════════════════════════════════════════════════════
 * HÀM THUẦN, KHÔNG I/O, KHÔNG REACT — luật dự án, và ở đây còn có một lý do riêng
 * ════════════════════════════════════════════════════════════════════════════════════════════
 * Cửa lọc mà không thử được thì không phải cửa. Mọi hàm dưới đây chạy được dưới `tsx` trần, nên
 * gate `check:telemetry` gọi thẳng chúng với dữ liệu bịa (kể cả ĐỐI CHỨNG ÂM: một báo cáo cố ý
 * bẩn phải bị `kiemBaoCao` bắt). Phần chạm đĩa/Rust nằm ở `telemetryGom.ts`; phần nhớ trạng thái
 * nằm ở `telemetryRunState.ts`.
 *
 * ════════════════════════════════════════════════════════════════════════════════════════════
 * KHÔNG CÓ ENDPOINT — VÀ ĐÓ LÀ TRẠNG THÁI MẶC ĐỊNH, KHÔNG PHẢI VIỆC CHƯA LÀM
 * ════════════════════════════════════════════════════════════════════════════════════════════
 * `ENDPOINT_BAO_CAO` là `null`. App **tuyệt đối không lặng lẽ gửi đi đâu**: đường «Gửi» rơi về
 * đúng cái nút «Gửi log» hôm nay — một file `.zip` trên Desktop kèm một dòng chỉ cách gửi Zalo
 * cho dev. Ngày nào có chỗ nhận thật thì đổi đúng hằng ấy, và `duongGui()` là chỗ DUY NHẤT trong
 * app đọc nó, nên không có nhánh thứ hai để quên.
 */

import { redactLine } from '../download/core/redact';

/* ══════════════════════════════════════════════════════════════════════════════════════════
   BỐN LOẠI SỰ CỐ — bốn thứ mà người dùng NHÌN THẤY app hỏng, không phải bốn chỗ trong mã
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/**
 * `engine-chet`     engine Python chết SAU khi đã READY (Rust phát `service-restarted`, SH-12).
 *                   Khác hẳn «engine không dậy nổi lúc mở app» — ca đó đã có câu + nút riêng
 *                   (`engineFailCopy.ts`) và người dùng chưa mất việc gì.
 * `webview-sap`     WebContent của WKWebView chết (jetsam vì ảnh 45 MP / canvas lớn) — Rust bắt
 *                   ở `on_web_content_process_terminate` (SH-09) rồi tự reload; cờ sống bên Rust
 *                   nên nó qua được cú reload, thứ mà mọi biến JS không qua được.
 * `lo-xuat-hong`    một lô xuất kết thúc ở `failed` khi chưa ghi hết — ảnh dở dang trên đĩa.
 * `ngoai-le-front`  ngoại lệ chưa bắt ở front (ErrorBoundary, `window.onerror`, promise trượt).
 */
export type LoaiSuCo = 'engine-chet' | 'webview-sap' | 'lo-xuat-hong' | 'ngoai-le-front';

/** Bốn loại, đọc được bằng vòng lặp — gate duyệt hết chứ không chép tay bốn dòng. */
export const LOAI_SU_CO: readonly LoaiSuCo[] = Object.freeze([
  'engine-chet',
  'webview-sap',
  'lo-xuat-hong',
  'ngoai-le-front',
]);

/**
 * Một sự cố vừa xảy ra. `chiTiet` CỐ Ý là bảng phẳng chỉ chứa số/chuỗi/bool: nó đi thẳng vào
 * báo cáo, và một object lồng nhau là chỗ để nguyên một `Photo` (có `path`, có `afterUrl` blob)
 * lọt vào mà không ai để ý.
 */
export interface SuCo {
  loai: LoaiSuCo;
  /** `Date.now()` lúc bắt được. */
  luc: number;
  chiTiet: Readonly<Record<string, string | number | boolean>>;
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   BẢN KHAI — MỌI TRƯỜNG ĐƯỢC PHÉP CÓ MẶT TRONG BÁO CÁO, VÀ VÌ SAO NÓ ĐƯỢC PHÉP
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/**
 * Bất biến riêng tư của mũi này: «mọi trường đưa vào báo cáo phải LIỆT KÊ ĐƯỢC và GIẢI THÍCH
 * ĐƯỢC». Bảng này là chỗ liệt kê, và câu bên phải là chỗ giải thích — nó không phải chú thích
 * trang trí: `moTaTruong()` in nó ra cho người dùng đọc ở nút «Xem báo cáo», nên một trường
 * thêm vào mà không viết nổi một câu lý do sẽ hiện ra một dòng trống trước mặt Đại ca.
 */
export const TRUONG_BAO_CAO: Readonly<Record<string, string>> = Object.freeze({
  phienBan: 'Số bản của app (ví dụ 2.1.0) — để dev biết lỗi này thuộc bản nào.',
  build: 'Dấu build (hash git + giờ dựng) — bốn file .dmg cùng một số bản vẫn phân biệt được.',
  loai: 'Loại sự cố: engine chết · webview sập · lô xuất hỏng · lỗi giao diện.',
  tomTat: 'Một câu tả sự cố, do app tự viết — không phải chữ của người dùng.',
  luc: 'Giờ xảy ra sự cố, dạng ISO (2026-08-23T21:40:00.000Z).',
  may: 'Thông tin MÁY: macOS mấy, chip gì, RAM bao nhiêu, đã cài Python 3.12 chưa. Không có tên máy, không có tên người.',
  soAnh: 'ĐẾM số ảnh đang mở trong phiên — một con số, không phải danh sách.',
  thuMuc: 'Tên THƯ MỤC CUỐI của các ảnh đang mở, đã bỏ hết phần trên (…/Buoi sang). Đủ để biết lô nào, không đủ để tìm ra máy ai.',
  chiTiet: 'Vài số liệu riêng của loại sự cố (mã thoát của engine, đã xuất mấy trên mấy, câu lỗi đã lọc).',
});

/** Tên trường, đọc được bằng vòng lặp. */
export const TEN_TRUONG_BAO_CAO: readonly string[] = Object.freeze(Object.keys(TRUONG_BAO_CAO));

/**
 * Bốn trường của khối `may`. Rust (`vongdoi::machine_info`) có thể một ngày nào đó khai thêm —
 * và đúng ngày ấy thì trường mới KHÔNG được tự động chảy vào báo cáo. Đây là chỗ chặn.
 */
export const TRUONG_MAY: readonly string[] = Object.freeze(['os', 'macos', 'chip', 'ram', 'python312']);

/**
 * Khoá `chiTiet` được phép, THEO TỪNG LOẠI sự cố.
 *
 * VÌ SAO CHIA THEO LOẠI chứ không một danh sách chung: một danh sách chung thì «mã thoát của
 * engine» cũng hợp lệ trong báo cáo lỗi giao diện, và cái sai đó không bao giờ đỏ. Chia theo
 * loại thì bản khai đọc như một mô tả nghiệp vụ: sự cố này thì dev cần biết đúng những gì.
 */
export const TRUONG_CHI_TIET: Readonly<Record<LoaiSuCo, readonly string[]>> = Object.freeze({
  'engine-chet': Object.freeze(['maThoat', 'daTungReady']),
  'webview-sap': Object.freeze(['daNapLai']),
  'lo-xuat-hong': Object.freeze(['daXong', 'tong', 'loi']),
  'ngoai-le-front': Object.freeze(['loi', 'nguon']),
});

/** Báo cáo sự cố — hình dạng CUỐI CÙNG, và là thứ duy nhất được ghi ra file. */
export interface BaoCaoSuCo {
  phienBan: string;
  build: string;
  loai: LoaiSuCo;
  tomTat: string;
  luc: string;
  may: Record<string, string>;
  soAnh: number;
  thuMuc: string[];
  chiTiet: Record<string, string | number | boolean>;
}

/** Những gì người gọi gom được trước khi lọc. Đường dẫn ở đây còn ĐẦY ĐỦ — lọc là việc của hàm. */
export interface DauVaoBaoCao {
  suCo: SuCo;
  phienBan: string;
  build: string;
  /** Bảng Rust trả về; khoá lạ bị bỏ, khoá thiếu thành `'—'`. */
  may: Readonly<Record<string, string>> | null;
  /** Đường dẫn ĐẦY ĐỦ của ảnh đang mở. Chỉ dùng để ĐẾM và để rút gọn ra tên thư mục. */
  duongAnh: readonly string[];
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   RÚT GỌN ĐƯỜNG DẪN
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/**
 * Thư mục HỆ ĐIỀU HÀNH — giống hệt nhau trên mọi máy, không mang một chữ nào của người dùng, và
 * là thứ dev thật sự cần đọc nguyên văn (`/Library/Frameworks/Python.framework/…` là câu trả lời
 * cho phân nửa số ca «engine không dậy»). Rút gọn chúng là mất chẩn đoán mà không mua được gì.
 *
 * `/Users` KHÔNG có trong danh sách này, và đó là toàn bộ ý nghĩa của nó.
 */
const TIEN_TO_HE_THONG: readonly string[] = Object.freeze([
  '/usr/',
  '/bin/',
  '/sbin/',
  '/etc/',
  '/opt/',
  '/System/',
  '/Library/',
  '/Applications/',
]);

/** Đoạn cuối có đuôi mở rộng ⇒ coi là TÊN FILE (giữ kèm thư mục cha), không thì là tên thư mục. */
function laTenFile(doan: string): boolean {
  return /\.[A-Za-z0-9]{1,8}$/.test(doan);
}

/**
 * `/Users/thu/Pictures/Cuoi Minh Anh/IMG_0417.CR2` → `…/Cuoi Minh Anh/IMG_0417.CR2`
 * `/Users/thu/Pictures/Cuoi Minh Anh`              → `…/Cuoi Minh Anh`
 *
 * LUẬT MỘT DÒNG: **giữ tên thư mục cuối, bỏ hết phần trên** — cộng thêm tên file khi đoạn cuối
 * là một file. Vì sao giữ tên file: hai ca hỏng khác nhau («tấm nào cũng hỏng» vs «đúng tấm
 * IMG_0417 hỏng») chỉ phân biệt được bằng tên file, và tên file do MÁY ẢNH đặt. Tên THƯ MỤC thì
 * do người đặt và hay mang tên khách — nên chỉ giữ đúng MỘT cấp, không hai.
 *
 * Đường của hệ điều hành đi ra nguyên văn (xem `TIEN_TO_HE_THONG`).
 */
export function rutGonDuong(duong: string): string {
  const d = duong.trim();
  if (d.length === 0) return d;
  if (TIEN_TO_HE_THONG.some((t) => d.startsWith(t))) return d;

  const doan = d.split(/[\\/]+/).filter((x) => x.length > 0);
  if (doan.length === 0) return d;
  if (doan.length === 1) return doan[0];

  const cuoi = doan[doan.length - 1];
  const giu = laTenFile(cuoi) ? doan.slice(-2) : doan.slice(-1);
  return `…/${giu.join('/')}`;
}

/** Chỉ tên THƯ MỤC chứa (không kèm tên file) — dùng cho trường `thuMuc` của báo cáo. */
export function thuMucCuaAnh(duong: string): string {
  const doan = duong.split(/[\\/]+/).filter((x) => x.length > 0);
  if (doan.length === 0) return '';
  const bo = laTenFile(doan[doan.length - 1]) ? 1 : 0;
  const ten = doan[doan.length - 1 - bo];
  return ten === undefined ? '' : ten;
}

/**
 * Đường dẫn tuyệt đối nằm GIỮA một câu văn xuôi (log của engine, câu lỗi của Python).
 *
 * BA QUYẾT ĐỊNH ĐÃ TRẢ GIÁ MỘT LẦN Ở GATE, ĐỪNG «DỌN» LẠI:
 *
 * 1. **Đoạn đường được phép chứa DẤU CÁCH.** Thư mục thật của studio tên là
 *    `Cuoi Minh Anh - Quoc Bao 12-10`. Một biểu thức cấm dấu cách sẽ khớp đúng `/Users/thuy`
 *    rồi dừng — và `rutGonDuong` của đoạn ấy trả `…/thuy`, tức **tên chủ máy vẫn còn trong log**.
 *    Đó không phải một khiếm khuyết thẩm mỹ, đó là đúng cú rò mà cả file này sinh ra để chặn.
 * 2. **Nhưng dừng ở `(` `)` `[` `]` `"` `'` `<` `>` `|`.** Không có mốc dừng nào thì
 *    `cannot open /a/b/c.CR2 (errno 13)` nuốt luôn `(errno 13)` vào «tên file», và dòng log mất
 *    đúng cái mã lỗi mà người ta mở log ra để đọc. Ngoặc gần như không bao giờ có trong tên thư
 *    mục ảnh; mà nếu có thì hậu quả là rút gọn SỚM hơn — an toàn hơn, không phải rò hơn.
 * 3. **Lookbehind chặn bốn thứ đứng trước:** `:` và `/` `\` (đang ở giữa một URL —
 *    `https://host/a/b` không phải đường dẫn máy, cắt nó là làm hỏng log Download), ký tự chữ số
 *    (`23/08/2026`, `engine.log/2`), và chính dấu `…` (một đường ĐÃ rút không được rút lần hai
 *    thành `……/`).
 *
 * Đánh đổi đã biết và CHẤP NHẬN: văn xuôi đứng ngay sau đường dẫn (không có ngoặc) bị dính vào
 * đoạn cuối, nên dòng log đọc hơi lạ. Riêng tư đi trước dễ đọc — và những trường CÓ CẤU TRÚC của
 * báo cáo (`thuMuc`, `chiTiet`) không đi đường này, chúng gọi thẳng `rutGonDuong`.
 */
const DUONG_TRONG_CHU = /(?<![:\w/\\…])(?:~|[A-Za-z]:)?(?:[/\\][^/\\\n"'<>|()[\]]+){2,}/g;

/**
 * Rút gọn MỌI đường dẫn nằm trong một chuỗi bất kỳ.
 *
 * Đây là hàm chạy trên log — nơi app KHÔNG kiểm soát nội dung (engine Python, yt-dlp, ffmpeg đều
 * in đường dẫn theo ý chúng). Nên nó phải rộng tay: thà rút gọn nhầm một dòng còn đọc được, hơn
 * là bỏ sót một dòng mang tên khách.
 */
export function rutGonTrongChuoi(s: string): string {
  return s.replace(DUONG_TRONG_CHU, (m) => {
    /* Khoảng trắng ĐUÔI thuộc về câu văn, không thuộc về đường dẫn — trả lại nguyên vẹn, không
       thì `«… (errno 13)»` mất mất dấu cách trước ngoặc và dòng log dính chữ. */
    const duoi = /\s+$/.exec(m)?.[0] ?? '';
    return rutGonDuong(m.slice(0, m.length - duoi.length)) + duoi;
  });
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   LỌC LOG VÀ LỌC PHIÊN
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/**
 * Một dòng log đi qua HAI cửa, theo đúng thứ tự này:
 *   1. `redactLine` (DL-09) — che cookie/token/header. Đã có, đã có gate, không viết lại.
 *   2. `rutGonTrongChuoi` — bỏ phần trên của mọi đường dẫn.
 *
 * Thứ tự quan trọng: `redactLine` thay giá trị bí mật bằng `[redacted]`, một chuỗi KHÔNG chứa
 * dấu `/`, nên nó không thể sinh ra đường dẫn mới cho bước 2 bỏ sót. Chạy ngược lại thì một
 * token dạng `/abc/def` đã bị cắt thành `…/def` trước khi `redactLine` kịp nhận ra nó.
 */
export function locDongLog(dong: string): string {
  return rutGonTrongChuoi(redactLine(dong));
}

/** Trần số dòng log mang theo — vài nghìn dòng cuối là đủ để đọc ra một cú chết. */
export const TRAN_DONG_LOG = 4000;

/** Lọc cả một file log; chỉ giữ `TRAN_DONG_LOG` dòng CUỐI (chỗ có cú chết). */
export function locNoiDungLog(text: string, tranDong = TRAN_DONG_LOG): string {
  const dong = text.split('\n');
  const cuoi = dong.length > tranDong ? dong.slice(dong.length - tranDong) : dong;
  return cuoi.map(locDongLog).join('\n');
}

/**
 * Khoá JSON bị VỨT THẲNG, không rút gọn — chúng không bao giờ có lý do nằm trong một báo cáo.
 *
 * Hôm nay `sessions/*.json` KHÔNG có khoá nào trong danh sách này (đã đối chiếu
 * `RetouchSessionDoc`: chỉ `path` · `params` · `rating` · `cull` · `buoiId`). Danh sách vẫn có
 * mặt vì phiên là một schema còn sống: ngày ai đó lưu thêm EXIF để khỏi đọc lại file, hoặc lưu
 * thumbnail base64 để mở app nhanh hơn, thì báo cáo KHÔNG được đổi tính chất theo — im lặng.
 */
const KHOA_CAM = /^(exif|makernote|maker_note|gps|gpsinfo|serial|serialnumber|bodyserial|lensserial|thumb|thumbnail|preview|anhBase64|base64|dataUrl)$/i;

/** Chuỗi mang BYTE ẢNH: `data:image/...;base64,...` hoặc một khối base64 dài lê thê. */
function laByteAnh(s: string): boolean {
  return /^data:/i.test(s) || (s.length > 512 && /^[A-Za-z0-9+/=\s]+$/.test(s));
}

/** Trông như một đường dẫn máy (có ít nhất một dấu tách và không phải URL). */
function laDuongDan(s: string): boolean {
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) return false; // http:, blob:, asset:, file: — không phải đường máy
  return /^(?:~|[A-Za-z]:)?[/\\]/.test(s) && /[/\\]/.test(s.slice(1));
}

function locGiaTri(v: unknown): unknown {
  if (typeof v === 'string') {
    if (laByteAnh(v)) return '[bỏ: dữ liệu ảnh]';
    if (laDuongDan(v)) return rutGonDuong(v);
    return rutGonTrongChuoi(v);
  }
  if (Array.isArray(v)) return v.map(locGiaTri);
  if (v !== null && typeof v === 'object') {
    const ra: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
      if (KHOA_CAM.test(k)) continue;
      ra[k] = locGiaTri(x);
    }
    return ra;
  }
  return v;
}

/**
 * Lọc nguyên một file phiên (`retouch-session.json`…): giữ TRỌN phần tham số — thứ dev thật sự
 * cần để dựng lại cú hỏng — và cắt sạch phần nhận dạng.
 *
 * VÌ SAO KHÔNG BỎ HẲN FILE PHIÊN CHO CHẮC: bỏ thì báo cáo chỉ còn một câu «lô xuất hỏng», và dev
 * không dựng lại được gì. `params` là 352 trường số của MỘT bộ thanh trượt — nó không nói gì về
 * khách cả. Cái nói ra là `path`, và đúng cái đó bị rút gọn.
 *
 * JSON hỏng ⇒ trả chuỗi rỗng: người gọi bỏ file đó khỏi gói. KHÔNG kèm nguyên văn text hỏng vào
 * báo cáo «cho dev tự nhìn» — một file cụt vẫn là một file có đủ đường dẫn ở nửa đầu.
 */
export function locPhienJson(text: string): string {
  let doc: unknown;
  try {
    doc = JSON.parse(text);
  } catch {
    return '';
  }
  return JSON.stringify(locGiaTri(doc), null, 1);
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   TÓM TẮT — một câu, tiếng Việt, do MÁY viết
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/**
 * VÌ SAO TÓM TẮT KHÔNG ĐI QUA `t()`: nó không phải chữ app nói với người dùng — nó là DỮ LIỆU
 * nằm trong file báo cáo, đọc bởi đúng một người (dev). Một câu đổi theo ngôn ngữ máy nghĩa là
 * hai máy cùng một bệnh gửi về hai câu khác nhau, không grep chung được. Dải báo trên màn hình
 * thì vẫn đi `t()` như mọi chữ khác của app.
 */
export function tomTatSuCo(suCo: SuCo): string {
  const c = suCo.chiTiet;
  switch (suCo.loai) {
    case 'engine-chet': {
      const ma = c.maThoat === undefined || c.maThoat === null ? '—' : String(c.maThoat);
      return `Engine Python chết sau khi đã chạy (mã thoát ${ma}); app đã tự khởi động lại engine.`;
    }
    case 'webview-sap':
      return 'WebContent của cửa sổ chết (hết RAM khi mở ảnh lớn); app đã tự nạp lại giao diện.';
    case 'lo-xuat-hong': {
      const xong = typeof c.daXong === 'number' ? c.daXong : 0;
      const tong = typeof c.tong === 'number' ? c.tong : 0;
      const loi = typeof c.loi === 'string' && c.loi.length > 0 ? ` — ${c.loi}` : '';
      return `Lô xuất hỏng giữa chừng: đã ghi ${xong}/${tong} ảnh${loi}.`;
    }
    case 'ngoai-le-front': {
      const loi = typeof c.loi === 'string' && c.loi.length > 0 ? c.loi : 'không rõ';
      const nguon = typeof c.nguon === 'string' && c.nguon.length > 0 ? ` (${c.nguon})` : '';
      return `Giao diện gặp lỗi chưa bắt${nguon}: ${loi}`;
    }
  }
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   DỰNG BÁO CÁO — CHỖ DUY NHẤT SINH RA MỘT `BaoCaoSuCo`
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/** Trần số tên thư mục mang theo. 300 ảnh của một buổi nằm trong 1–3 thư mục; 12 là rộng rãi. */
const TRAN_THU_MUC = 12;

/** Trần độ dài một câu lỗi mang theo — stack trace dài là chỗ đường dẫn trốn nhiều nhất. */
const TRAN_CAU_LOI = 300;

function locChiTiet(suCo: SuCo): Record<string, string | number | boolean> {
  const chophep = TRUONG_CHI_TIET[suCo.loai];
  const ra: Record<string, string | number | boolean> = {};
  for (const khoa of chophep) {
    const v = suCo.chiTiet[khoa];
    if (v === undefined) continue;
    if (typeof v === 'string') ra[khoa] = locDongLog(v).slice(0, TRAN_CAU_LOI);
    else if (typeof v === 'number' || typeof v === 'boolean') ra[khoa] = v;
    // Kiểu khác (object, mảng, hàm) rơi ra ngoài — không có nhánh nào nhận chúng.
  }
  return ra;
}

/**
 * Dựng báo cáo. **Không spread, không sao chép cả cụm** — mỗi trường một dòng, mỗi dòng một lý
 * do đã ghi ở `TRUONG_BAO_CAO`. Đây là hình dạng duy nhất được phép ghi ra đĩa.
 */
export function locBaoCao(dauVao: DauVaoBaoCao): BaoCaoSuCo {
  const may: Record<string, string> = {};
  for (const khoa of TRUONG_MAY) {
    const v = dauVao.may?.[khoa];
    may[khoa] = typeof v === 'string' && v.trim().length > 0 ? rutGonTrongChuoi(v.trim()) : '—';
  }

  const thuMuc: string[] = [];
  for (const p of dauVao.duongAnh) {
    const ten = thuMucCuaAnh(p);
    if (ten.length > 0 && !thuMuc.includes(ten)) thuMuc.push(ten);
    if (thuMuc.length >= TRAN_THU_MUC) break;
  }

  return {
    phienBan: dauVao.phienBan,
    build: dauVao.build,
    loai: dauVao.suCo.loai,
    tomTat: locDongLog(tomTatSuCo(dauVao.suCo)),
    luc: new Date(dauVao.suCo.luc).toISOString(),
    may,
    soAnh: dauVao.duongAnh.length,
    thuMuc,
    chiTiet: locChiTiet(dauVao.suCo),
  };
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   SOÁT LẠI — lớp thứ hai, và là lớp mà gate đọc
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/** Một chuỗi mang đường dẫn ĐẦY ĐỦ (chưa rút gọn) — luật cấm số 1. */
function conDuongDayDu(s: string): boolean {
  return rutGonTrongChuoi(s) !== s;
}

/**
 * Soát một báo cáo theo BỐN luật cấm. Trả DANH SÁCH VI PHẠM (rỗng = sạch) chứ không ném:
 * người gọi lúc chạy thật muốn biết ĐỦ chỗ hỏng để in ra, còn gate thì muốn so từng câu.
 *
 * Hàm này chạy CẢ LÚC THẬT, ngay trước khi ghi file — không chỉ trong gate. Một cửa lọc chỉ
 * được kiểm trong gate là một cửa lọc mở toang ở bản cài.
 */
export function kiemBaoCao(bc: unknown): string[] {
  const loi: string[] = [];
  if (bc === null || typeof bc !== 'object' || Array.isArray(bc)) return ['báo cáo không phải một object'];
  const o = bc as Record<string, unknown>;

  for (const k of Object.keys(o)) {
    if (!TEN_TRUONG_BAO_CAO.includes(k)) loi.push(`trường lạ: ${k}`);
  }
  for (const k of TEN_TRUONG_BAO_CAO) {
    if (!(k in o)) loi.push(`thiếu trường: ${k}`);
  }

  const loai = o.loai;
  if (typeof loai !== 'string' || !LOAI_SU_CO.includes(loai as LoaiSuCo)) {
    loi.push(`loại sự cố không hợp lệ: ${String(loai)}`);
  }
  if (o.may !== undefined) {
    if (o.may === null || typeof o.may !== 'object') loi.push('may phải là một bảng');
    else for (const k of Object.keys(o.may as object)) {
      if (!TRUONG_MAY.includes(k)) loi.push(`trường máy lạ: may.${k}`);
    }
  }
  if (o.chiTiet !== undefined && typeof loai === 'string' && LOAI_SU_CO.includes(loai as LoaiSuCo)) {
    if (o.chiTiet === null || typeof o.chiTiet !== 'object') loi.push('chiTiet phải là một bảng');
    else for (const k of Object.keys(o.chiTiet as object)) {
      if (!TRUONG_CHI_TIET[loai as LoaiSuCo].includes(k)) loi.push(`trường chi tiết lạ: chiTiet.${k}`);
    }
  }

  // Ba luật cấm còn lại quét MỌI chuỗi ở mọi độ sâu — kể cả trong `chiTiet` và `thuMuc`.
  const quet = (v: unknown, duong: string): void => {
    if (typeof v === 'string') {
      if (laByteAnh(v)) loi.push(`byte ảnh trong ${duong}`);
      if (conDuongDayDu(v)) loi.push(`đường dẫn đầy đủ trong ${duong}`);
      return;
    }
    if (Array.isArray(v)) {
      v.forEach((x, i) => quet(x, `${duong}[${i}]`));
      return;
    }
    if (v !== null && typeof v === 'object') {
      for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
        if (KHOA_CAM.test(k)) loi.push(`trường EXIF/ảnh trong ${duong}.${k}`);
        quet(x, `${duong}.${k}`);
      }
    }
  };
  quet(o, 'baoCao');

  return loi;
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   ĐƯỜNG GỬI · NHỚ «ĐỪNG HỎI NỮA» · TÊN GÓI
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/**
 * CHỖ NHẬN BÁO CÁO — `null` nghĩa là KHÔNG CÓ, và đó là mặc định.
 *
 * Đừng cắm một URL vào đây «cho đủ bộ»: bất biến của mũi này là app không bao giờ lặng lẽ gửi
 * dữ liệu đi đâu. Ngày có chỗ nhận thật thì cắm URL VÀ viết vào `docs/PHAT-HANH.md` nó nhận gì.
 */
export const ENDPOINT_BAO_CAO: string | null = null;

/** `'zip'` = ghi .zip trên Desktop rồi chỉ cách gửi Zalo (đường duy nhất hôm nay). */
export function duongGui(endpoint: string | null = ENDPOINT_BAO_CAO): 'endpoint' | 'zip' {
  return typeof endpoint === 'string' && endpoint.startsWith('https://') ? 'endpoint' : 'zip';
}

/** Khoá localStorage — cùng tiền tố `retouch.` với `retouch.ccLang`, `retouch.update.skipped`. */
export const KHOA_DUNG_HOI = 'retouch.suCo.dungHoi';

/**
 * Có được hỏi không. Hai điều kiện, KHÔNG hơn: có sự cố, và người dùng chưa bảo thôi.
 *
 * Không có nhịp «mỗi ngày một lần» như dải báo bản mới — một sự cố là chuyện VỪA xảy ra trước
 * mắt người dùng, im lặng vì «hôm nay hỏi rồi» là app giả vờ không thấy thứ họ vừa thấy.
 */
export function nenHoiSuCo(daTatHoi: boolean, coSuCo: boolean): boolean {
  return coSuCo && !daTatHoi;
}

/** `SKY-Engine-su-co-YYYYMMDD-HHMM` — cùng khuôn tên với gói log của SH-11, khác đúng một chữ. */
export function tenGoiBaoCao(luc: Date): string {
  const hai = (n: number) => String(n).padStart(2, '0');
  return (
    `SKY-Engine-su-co-${luc.getFullYear()}${hai(luc.getMonth() + 1)}${hai(luc.getDate())}` +
    `-${hai(luc.getHours())}${hai(luc.getMinutes())}`
  );
}

/** Bản khai dạng chữ — nút «Xem báo cáo» in nó cạnh nội dung, để «trường này là gì» có câu trả lời. */
export function moTaTruong(): string {
  return TEN_TRUONG_BAO_CAO.map((k) => `  ${k}: ${TRUONG_BAO_CAO[k]}`).join('\n');
}
