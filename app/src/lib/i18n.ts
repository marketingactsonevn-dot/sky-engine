/**
 * I18N TOÀN APP — MỘT CÔNG TẮC, MỌI CHỮ. Ngôn ngữ chọn ở Control Center áp cho TOÀN BỘ chữ của app.
 *
 * ==========================================================================================
 * VÌ SAO KHOÁ TRA CỨU LÀ CHÍNH CÂU TIẾNG ANH, KHÔNG PHẢI `panel.color.title`
 * ==========================================================================================
 * App này KHÔNG viết JSX cho từng slider. Các panel tham số là những BẢNG khai báo (`RowDef` ở
 * `panels/Group.tsx`): mỗi hàng mang sẵn `label` / `title` / `hint` bằng tiếng Anh. Khoá tổng hợp
 * thì phải sửa cả nghìn dòng bảng, và mỗi hàng mới phải nhớ khai hai chỗ — kiểu gì cũng có hàng
 * hiện ra khoá thô "row.jaw_l".
 *
 * Lấy CHÍNH CÂU TIẾNG ANH làm khoá thì:
 *   · The app's source language is English ⇒ key and source text are one and cannot drift.
 *   · Thiếu bản dịch ⇒ rơi về tiếng Anh, tức là đúng bản gốc — KHÔNG BAO GIỜ hiện khoá thô.
 *   · Bọc ở CHỖ RENDER (`Group.tsx` dịch `def.title`, `row.label`, `row.hint`…) là phủ một phát
 *     hết các panel, không đụng vào một dòng bảng nào.
 *
 * Đánh đổi: hai chỗ khác nghĩa mà trùng chữ tiếng Anh thì dùng chung một bản dịch. Lối thoát là
 * đổi câu tiếng Anh cho khác đi; `check:i18n:vacham` đỏ khi một khoá được khai ở hơn một file từ
 * điển (ngưỡng 0) — mảnh spread sau thắng, nên trùng khoá là màn hình mượn chữ của vùng khác.
 *
 * ==========================================================================================
 * LỰA CHỌN NGÔN NGỮ SỐNG Ở ĐÂU
 * ==========================================================================================
 * `localStorage['retouch.ccLang']` — khoá cũ của Control Center, giữ nguyên để lựa chọn đã đặt không
 * mất khi nâng cấp. Đây là cấu hình của MÁY, không phải của ảnh: không vào preset, không vào store
 * zustand, không vào undo.
 *
 * State dùng `useSyncExternalStore` thay vì React Context: không phải bọc Provider quanh App, và
 * mọi component gọi `useLang()`/`useT()` đều tự vẽ lại khi bấm công tắc.
 */

import React from 'react';
import { VI_MANH_CUT } from './i18n.cut';
import { VI_MANH_DOWNLOAD } from './i18n.download';
import { VI_MANH_HUB } from './i18n.hub';
import { VI_MANH_MINIMAX } from './i18n.minimax';
import { VI_MANH_RETOUCH } from './i18n.retouch';
import { VI_MANH_SHELL } from './i18n.shell';

export type Lang = 'vi' | 'en';

/** Khoá localStorage — CỐ Ý trùng khoá cũ của Control Center. Đừng đổi. */
export const LANG_STORAGE_KEY = 'retouch.ccLang';

/* ══════════════════════════════════════════════════════════════════════════════════════════
   STATE NGOÀI REACT
   ══════════════════════════════════════════════════════════════════════════════════════════ */

function readStoredLang(): Lang {
  try {
    return window.localStorage.getItem(LANG_STORAGE_KEY) === 'en' ? 'en' : 'vi';
  } catch {
    /* localStorage bị cấm (private mode) — vẫn chạy, chỉ là không nhớ qua lần mở sau. */
    return 'vi';
  }
}

let currentLang: Lang = readStoredLang();
const listeners = new Set<() => void>();

/**
 * Cho trình duyệt / trình đọc màn hình biết trang đang ở ngôn ngữ nào.
 *
 * Tách thành hàm riêng và GỌI NGAY ở tầng module, không chỉ gọi trong `setLang()`. Trước bản vá
 * này `index.html` khai cứng `lang="en"` còn `setLang()` mới là chỗ sửa nó — mà `setLang()` chỉ
 * chạy khi người dùng BẤM công tắc. Nên lần mở app đầu tiên, giao diện tiếng Việt nằm trong một
 * tài liệu tự khai là tiếng Anh: đo được `document.documentElement.lang === "en"` trong khi mọi
 * chữ trên màn hình là tiếng Việt.
 *
 * Không phải chuyện thẩm mỹ. `lang` sai thì trình đọc màn hình phát âm tiếng Việt bằng bộ đọc
 * tiếng Anh, và Chrome đề nghị "dịch trang này sang tiếng Việt" một trang vốn đã là tiếng Việt.
 */
function syncDocumentLang(lang: Lang): void {
  try {
    document.documentElement.lang = lang;
  } catch { /* SSR/test không có document */ }
}

syncDocumentLang(currentLang);

export function getLang(): Lang {
  return currentLang;
}

export function setLang(next: Lang): void {
  if (next === currentLang) return;
  currentLang = next;
  try {
    window.localStorage.setItem(LANG_STORAGE_KEY, next);
  } catch { /* như trên — mất persist, không mất chức năng */ }
  syncDocumentLang(next);
  for (const fn of listeners) fn();
}

export function toggleLang(): void {
  setLang(currentLang === 'vi' ? 'en' : 'vi');
}

function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   TRA CỨU
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/**
 * Thay chỗ trống `{tên}` trong câu. Dùng cho những câu có số/tên file chen vào giữa — dịch cả
 * câu chứ không ghép mảnh, vì trật tự từ tiếng Việt và tiếng Anh khác nhau.
 */
function fill(text: string, vars?: Record<string, string | number>): string {
  if (!vars) return text;
  return text.replace(/\{(\w+)\}/g, (whole, key: string) =>
    key in vars ? String(vars[key]) : whole,
  );
}

/**
 * Dịch một câu tiếng Anh sang ngôn ngữ đang chọn.
 *
 * `lang === 'en'` ⇒ trả về chính nó (tiếng Anh LÀ bản gốc, không phải một bản dịch).
 * `lang === 'vi'` mà thiếu trong từ điển ⇒ cũng trả về chính nó: thà một câu tiếng Anh còn hơn
 * một khoảng trống hay một khoá thô.
 */
export function translate(lang: Lang, text: string, vars?: Record<string, string | number>): string {
  if (lang === 'en') return fill(text, vars);
  const vi = VI[text];
  if (vi !== undefined) return fill(vi, vars);
  for (const [shape, make] of VI_SHAPES) {
    const m = shape.exec(text);
    if (m) return fill(make(m), vars);
  }
  return fill(text, vars);
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   BẢN DỊCH THEO KHUÔN — lối thoát cho những câu ĐƯỢC GHÉP TRƯỚC khi tới `t()`
   ══════════════════════════════════════════════════════════════════════════════════════════
   Từ điển tra bằng khoá CHÍNH XÁC, và đó là điều đúng cho 99% câu trong app. Nhưng
   `ReshapePanel.tsx` dựng tooltip tầm với bằng template literal ngay trong bảng `RowDef`:

       function ipd(amp: number) { return `±${amp} IPD at full travel`; }

   nên thứ đến tay `t()` là `±0.11 IPD at full travel` — một chuỗi ĐÃ ghép, không phải khuôn
   `±{amp} IPD at full travel` mà từ điển đang giữ. Hai câu đó không bao giờ gặp nhau, và cả 20
   tooltip tầm với của tab Bóp mặt ra tiếng Anh dù bản dịch nằm sẵn ngay đó.

   Ba lựa chọn: (1) chép 20 con số thành 20 khoá chết — hỏng ngay lần đầu ai chỉnh một biên độ
   trong `reshape.py`; (2) sửa `ReshapePanel.tsx` cho nó gọi `t(khuôn, {amp})` — đúng nhất,
   nhưng file đó ngoài phạm vi sửa của đợt này; (3) cho từ điển nhận diện KHUÔN khi tra khoá
   chính xác trượt. Chọn (3): nó tự đúng với mọi biên độ mới, và chỉ chạy sau khi tra trực tiếp
   đã trượt nên không làm chậm hay che khuất một khoá thật nào.

   Giữ danh sách này NGẮN. Mỗi khuôn ở đây là một chỗ trong app đang ghép chữ trước khi dịch;
   khi file nguồn được phép sửa thì đường đúng vẫn là `t(khuôn, { biến })`.
   ══════════════════════════════════════════════════════════════════════════════════════════ */

const VI_SHAPES: ReadonlyArray<[RegExp, (m: RegExpExecArray) => string]> = [
  /* `ReshapePanel.ipd()` — biên độ dịch chuyển tính theo khoảng cách hai đồng tử. */
  [/^±([\d.]+) IPD at full travel$/, (m) => `±${m[1]} IPD khi kéo hết`],
  /* `ReshapePanel.scale()` — biên độ phóng/thu theo phần trăm. */
  [/^±([\d.]+)% scale at full travel$/, (m) => `±${m[1]}% tỉ lệ khi kéo hết`],
  /* `ReshapePanel.degrees()` — góc quay quanh một mốc giải phẫu. Tên mốc tự nó là một khoá
     trong từ điển ("the inner canthus" → "khoé mắt trong"), nên dịch lồng một lượt. */
  [/^±([\d.]+)° around (.+)$/, (m) => `±${m[1]}° quanh ${translate('vi', m[2])}`],
  /* Ba khuôn cho câu lỗi Rust của workspace Download MANG CHI TIẾT — «Could not start curl:
     connection refused» không tra được bằng khoá chính xác vì nửa sau là thông điệp hệ thống.
     Đường đúng dài hạn vẫn là t(khuôn, {e}) — nhưng chuỗi này sinh bên Rust, nơi không có t(). */
  [/^Could not start (yt-dlp|curl|the file): (.+)$/, (m) => `Không chạy được ${m[1] === 'the file' ? 'file' : m[1]}: ${m[2]}`],
  [/^(yt-dlp|curl) did not exit cleanly: (.+)$/, (m) => `${m[1]} không kết thúc gọn: ${m[2]}`],
  [/^yt-dlp stopped with code (-?\d+)$/, (m) => `yt-dlp dừng với mã ${m[1]}`],
  [/^The (probe|update|download) could not (?:run|start): (.+)$/, (m) =>
    `${m[1] === 'probe' ? 'Lượt đọc' : m[1] === 'update' ? 'Lượt cập nhật' : 'Lượt tải'} không chạy được: ${m[2]}`],
  [/^Could not open (Finder|the file): (.+)$/, (m) => `Không mở được ${m[1] === 'Finder' ? 'Finder' : 'file'}: ${m[2]}`],
  [/^The app data folder could not be created: (.+)$/, (m) => `Không tạo được thư mục dữ liệu: ${m[1]}`],
  [/^yt-dlp returned something that is not JSON: (.+)$/, (m) => `yt-dlp trả về thứ không phải JSON: ${m[1]}`],

  /**
   * HAI CÂU NỐI BẰNG « · » — dịch từng vế.
   *
   * Vài tooltip được GHÉP từ hai mẩu độc lập ngay lúc dựng bảng, ví dụ hàng «Cỡ mặt»:
   * `${scale(8)} · ${GLOBAL_NOTE}`. Cả hai vế đều dịch được, nhưng chuỗi ghép thì không khớp
   * khoá nào — nên trước bản vá này một tooltip ra tiếng Anh trong khi đúng hai nửa của nó đã
   * nằm sẵn trong từ điển.
   *
   * PHẢI ĐỨNG CUỐI danh sách: các khuôn ở trên neo `$` nên chúng không khớp chuỗi ghép, và luật
   * này thì khớp gần như mọi thứ có dấu « · ». Nó cũng chỉ chạy SAU khi tra khoá chính xác đã
   * trượt, nên những khoá thật có « · » trong tên ('HSL · Color Mixer', 'Segmentation · hair')
   * vẫn thắng. Vế nào không có bản dịch thì `translate` trả lại chính nó — ghép lại y nguyên,
   * không mất chữ nào.
   */
  [/^(.+?) · (.+)$/, (m) => `${translate('vi', m[1])} · ${translate('vi', m[2])}`],
];

/** Nhãn từ ENGINE — schema tuning trả về cặp `label`/`label_en`, `help`/`help_en` (tiếng Việt là
 *  trường không hậu tố). Đây là nguồn duy nhất cho tên núm; không chép lại vào từ điển dưới. */
export function pickEngineText(lang: Lang, vi: string | undefined, en: string | undefined): string {
  if (lang === 'en') return en || vi || '';
  return vi || en || '';
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   HOOK
   ══════════════════════════════════════════════════════════════════════════════════════════ */

export function useLang(): Lang {
  return React.useSyncExternalStore(subscribe, getLang, getLang);
}

export type TFunction = (text: string, vars?: Record<string, string | number>) => string;

/**
 * Hàm dịch gắn với ngôn ngữ hiện tại. Định danh của nó ĐỔI khi ngôn ngữ đổi — cố ý, để những
 * `React.useMemo` nào có `t` trong deps (bảng `RowDef` dựng bằng memo) được dựng lại.
 */
export function useT(): TFunction {
  const lang = useLang();
  return React.useMemo<TFunction>(() => (text, vars) => translate(lang, text, vars), [lang]);
}

/** Cho component cần cả hai: chữ và chính con chữ ngôn ngữ (nút công tắc, nhãn engine…). */
export function useI18n(): { lang: Lang; t: TFunction; setLang: (l: Lang) => void; toggle: () => void } {
  const lang = useLang();
  const t = useT();
  return React.useMemo(() => ({ lang, t, setLang, toggle: toggleLang }), [lang, t]);
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   TỪ ĐIỂN — KHOÁ LÀ CÂU TIẾNG ANH, GIÁ TRỊ LÀ CÂU TIẾNG VIỆT
   ══════════════════════════════════════════════════════════════════════════════════════════
   Xếp theo màn hình để tìm được bằng mắt. Câu nào chưa có ở đây thì hiện nguyên tiếng Anh —
   đó là trạng thái HỢP LỆ, không phải lỗi.
   ══════════════════════════════════════════════════════════════════════════════════════════ */

const VI: Record<string, string> = {
  /* ── PHỤ ĐỀ TỰ ĐỘNG (mũi F11, 31/08) ─────────────────────────────────────────────────── */
  Subtitles: 'Phụ đề',
  'Transcribe speech': 'Nghe ra chữ',
  'Listen again': 'Nghe lại',
  'Listening…': 'Đang nghe…',
  // Mũi F16 (31/08) — ô chọn ngôn ngữ nghe. «Tự đoán» đứng CUỐI: nó là lựa chọn dễ ra chữ lai
  // nhất trên clip ngắn, nên nó không được nằm ở chỗ mắt rơi vào đầu tiên.
  Vietnamese: 'Tiếng Việt',
  English: 'Tiếng Anh',
  'Auto-detect': 'Tự đoán',
  'The words are transcribed as spoken. Nothing is translated.':
    'Chép đúng lời nói, KHÔNG dịch.',
  'Replace everywhere': 'Thay tất cả',
  'heard as': 'nghe thành',
  'should be': 'đúng ra là',
  Replace: 'Thay',
  'No match.': 'Không khớp chỗ nào.',
  'Replaced {n} places.': 'Đã thay {n} chỗ.',
  'Heard {n} lines.': 'Nghe ra {n} dòng.',
  /* ── F13 (31/08): hàng phụ đề trên timeline + ba nút thiếu của bảng sửa tay ───────────── */
  'Jump the playhead to this line': 'Đưa đầu đọc tới dòng này',
  'Delete this line': 'Xoá dòng này',
  'Remove subtitles': 'Xoá phụ đề',
  '{n} lines': '{n} dòng',
  'Save .srt': 'Lưu .srt',
  'The app does not know where that file is on disk.':
    'App không biết file đó nằm ở đâu trên đĩa.',
  /* ── KIỂU CHỮ PHỤ ĐỀ (mũi F12, 31/08) ── «Sans»/«Serif»/«Script», «Text color»,
     «Outline width», «Outline color», «Drop shadow», «Align left/center/right» và «Font size
     (px on a 720-line frame)» DÙNG LẠI đúng khoá của panel caption overlay — cùng chữ trên màn
     hình cho cùng một việc, và một chỗ sửa cho cả hai panel. «Font» và «Alignment» cũng đã có
     sẵn trong từ điển (panel Design), nên mũi này chỉ thêm ĐÚNG MỘT chuỗi.
     08/09: chuỗi ấy nay sống ở mảnh `i18n.cut.ts` («Fonts checked for Vietnamese accents on this
     Mac…») — panel đã đổi lời, bản 31/08 nằm lại đây thành mồ côi và bị `check:i18n:mocoi` gỡ.
     Nó còn kéo theo một cái xác thứ hai: `verify-phude-nung` soi ĐÚNG câu cũ ấy nên vẫn xanh sau
     khi màn hình đổi chữ; phép thử nay lấy câu THẲNG từ panel rồi mới tra từ điển. */
  /* ── MŨI TEXT (29/08) · VẤN ĐỀ 10 — DỌN CHỮ GIẢI THÍCH THƯỜNG TRỰC ────────────────────────
     ĐOẠN RIÊNG CỦA MŨI TEXT. Không sửa dòng nào ngoài khối này.

     Gần như toàn bộ việc của mũi này KHÔNG sinh chuỗi mới: câu giải thích được DỜI nguyên văn
     từ một `<p>` thường trực vào chấm «?» (`components/ui/InfoDot.tsx`), nên khoá cũ và bản dịch
     cũ đi theo, không phải khai lại gì.

     Chỉ MỘT chỗ phải cắt đôi một câu, và đây là hai nửa đầu của nó: dải «H3 MEMORY» trước đây
     nhồi cả TRẠNG THÁI lẫn BÀI GIẢNG vào một dòng `truncate` — tức là nửa sau bị cắt cụt trên
     màn hình, không ai đọc được, mà vẫn chiếm chỗ. Nay trạng thái là hai chữ đọc lướt được, còn
     bài giảng (khoá cũ, đã có bản dịch) vào chấm «?» cạnh nó. */
  'Warm in RAM': 'Đang giữ trong RAM',
  'Not loaded': 'Chưa nạp',

  /* Bảng màu brand khi còn rỗng. LỜI CHỈ ĐƯỜNG CỦA MÀN RỖNG PHẢI Ở LẠI — nó nằm trong danh sách
     CẤM của mũi này — nên câu ngắn dưới đây thay chỗ đoạn 211 ký tự cũ, còn phần giảng («màu lưu
     ở đây có tên riêng, dùng được cho mọi ảnh, là bảng riêng của nhóm») vào chấm «?» cạnh tiêu
     đề. Hai cái tên nút mà câu cũ kể ra thì đang nằm ngay trên màn hình, dưới dạng hai cái nút. */
  'No colors yet — save one with the buttons above.':
    'Chưa có màu nào — lưu một màu bằng hai nút ở trên.',

  /* NHÃN CỦA BA CHẤM «?» — không phải chữ hiện trên màn, mà là tên cái chấm cho trình đọc màn
     hình đọc lên («nút Cập nhật, đã thu gọn»). Mười chấm giống hệt nhau trong một màn là mười
     nút không phân biệt được, nên chấm nào cũng phải có tên riêng — kể cả khi mắt thường chỉ
     thấy một dấu hỏi. */
  Stage: 'Khung xem',
  'Model folder': 'Thư mục model',

  /* ── P2-B · BUỔI CHỤP ──────────────────────────────────────────────────────────────────
     Vùng của mũi B (mục 7, phiên 2). Chèn ở ĐẦU từ điển theo ranh giới đã chốt — mũi A ghi ở
     CUỐI file, dưới sentinel «P2-A · KHUÔN XUẤT THEO KÊNH». Không sửa dòng nào ngoài khối này.
     «Shoot» dịch là «buổi chụp», không phải «buổi» trơn: thợ nói «buổi chụp của khách An-Bình». */
  Shoot: 'Buổi chụp',
  Shoots: 'Buổi chụp',
  'New shoot': 'Buổi mới',
  'New shoot…': 'Buổi mới…',
  'Edit shoot': 'Sửa buổi chụp',
  'Create shoot': 'Tạo buổi',
  'Delete shoot': 'Xoá buổi',
  'Untitled shoot': 'Buổi chưa đặt tên',
  'Recent shoots': 'Buổi gần đây',
  'All shoots…': 'Tất cả buổi…',
  'Edit this shoot…': 'Sửa buổi này…',
  'Close this shoot': 'Đóng buổi này',
  'Open this shoot': 'Mở buổi này',
  'Back to the shoot list': 'Về danh sách buổi',
  'Reopen the shoot folders': 'Mở lại thư mục của buổi',
  'Shoot folders': 'Thư mục của buổi',
  'Shoot date': 'Ngày chụp',
  'Group the photos of one client into a shoot': 'Gom ảnh của một khách thành một buổi chụp',
  Client: 'Khách',
  Status: 'Trạng thái',
  Note: 'Ghi chú',
  'Default preset': 'Preset mặc định',
  /* Ba trạng thái — đi qua `t(NHAN_TRANG_THAI[…])`, tức QUA BIẾN: gate `check-i18n-keys` không
     thấy chúng, nên ba dòng này là thứ duy nhất giữ cho chúng không lọt tiếng Anh. */
  'Not started': 'Chưa chỉnh',
  'In progress': 'Đang chỉnh',
  Delivered: 'Đã giao',
  'Search by client, date or note': 'Tìm theo tên khách, ngày hoặc ghi chú',
  'No shoot matches that.': 'Không có buổi nào khớp.',
  'No shoots yet. A shoot remembers the client, the date, your cull flags and where the photos go.':
    'Chưa có buổi nào. Một buổi chụp nhớ giúp tên khách, ngày chụp, cờ giữ/loại và chỗ ảnh sẽ xuất ra.',
  '{n} folders': '{n} thư mục',
  'e.g. An & Bình wedding': 'ví dụ: Cưới An & Bình',
  'e.g. bride wants brighter skin, deliver before Friday':
    'ví dụ: cô dâu muốn da sáng hơn, giao trước thứ Sáu',
  '«In progress» switches itself on as soon as one photo is edited.':
    '«Đang chỉnh» tự bật ngay khi có tấm đầu tiên được sửa.',
  'Offered as a one-click suggestion when you add photos to this shoot — never applied on its own.':
    'Chỉ được MỜI bằng một nút khi bạn thêm ảnh vào buổi này — không bao giờ tự áp.',
  '{n} photos already open will be tagged with this shoot.':
    '{n} ảnh đang mở sẽ được gắn nhãn buổi này.',
  'Delete the shoot «{name}»?': 'Xoá buổi «{name}»?',
  'Only the label goes. Not one photo file is touched, and the photos stay open in the session.':
    'Chỉ mất cái nhãn. Không một file ảnh nào bị đụng tới, và ảnh vẫn nằm nguyên trong phiên.',
  'Opened {n} photos from «{folder}».': 'Đã mở {n} ảnh từ «{folder}».',
  'Opened {n} photos.': 'Đã mở {n} ảnh.',
  'Make it a shoot': 'Gộp thành một buổi',
  '{n} photos joined «{shoot}».': '{n} ảnh đã vào buổi «{shoot}».',
  'Apply «{preset}»': 'Áp «{preset}»',
  'the file is not a saved shoot list': 'file này không phải sổ buổi chụp đã lưu',
  'Could not read the shoot list: {error}': 'Không đọc được sổ buổi chụp: {error}',

  /* ── Công tắc ngôn ngữ ─────────────────────────────────────────────────────────────── */
  'Switch to Vietnamese': 'Chuyển sang tiếng Việt',
  'Switch to English': 'Switch to English',

  /* ── Rail · tên section (cũng là tiêu đề panel bên phải) ───────────────────────────── */
  'Color Adjustments': 'Chỉnh màu',
  'Portrait Retouching': 'Chỉnh chân dung',
  Makeup: 'Trang điểm',
  'Facial Reshape': 'Bóp mặt',
  'Color LUT': 'LUT màu',
  'Background Adjustments': 'Chỉnh nền',
  'Crop & Rotate': 'Cắt & xoay',
  Design: 'Thiết kế',
  /* ── 01/08: tab AI + đường gióng thông minh. Các agent làm hai việc đó không được sửa file
        này (nhiều luồng chạy song song) nên chúng ghi lại chuỗi cần thêm; đây là chỗ gộp. ── */
  AI: 'AI',
  'Smart guides': 'Đường gióng thông minh',
  'Snap layers to the frame edges, the frame centre, and to other layers while dragging. Hold Alt during a drag to place freely without snapping.':
    'Hít layer vào mép khung, tâm khung và vào các layer khác khi kéo. Giữ Alt trong lúc kéo để đặt tự do, không bị hít.',
  Sections: 'Các mục',
  'No face detected in this photo': 'Ảnh này không tìm thấy khuôn mặt',

  /* ── Header ────────────────────────────────────────────────────────────────────────── */
  /* Hai khoá `… ({key})` GIỮ LẠI dù Header thôi dùng: một bản dịch mồ côi không tốn gì, còn xoá
     đi thì ngày ai đó nối được phím chuyển workspace lại phải viết lại. */
  'FastCut::Engine': 'FastCut::Engine',
  'Retouch::Engine': 'Retouch::Engine',
  'Undo ({key})': 'Hoàn tác ({key})',
  'Redo ({key})': 'Làm lại ({key})',
  'Open photos': 'Mở ảnh',
  /* 03/08 — nút thư mục phải NÓI CHỮ THƯ MỤC, và có thêm nút chọn từng file cạnh nó. */
  'Open a photo folder': 'Mở thư mục ảnh',
  'Open a photo folder — loads every photo inside ({key})':
    'Mở thư mục ảnh — nạp mọi ảnh bên trong ({key})',
  /* 'Add photos' đã có sẵn ở phần Filmstrip bên dưới — không khai lại kẻo giành quyền dịch. */
  'Add photos — pick individual files': 'Thêm ảnh — chọn từng file',
  /* 03/08 — hộp hỏi lại trước khi xoá mọi chỉnh sửa của ảnh đang mở. */
  'Clear every edit on this photo?': 'Xoá mọi chỉnh sửa trên ảnh này?',
  'Every slider and brush on the current photo goes back to its default. One Undo step brings it all back.':
    'Mọi thanh trượt và nét cọ của ảnh đang mở trở về mặc định. Một bước Hoàn tác là lấy lại được hết.',
  'Clear everything': 'Xoá hết',
  'Export settings': 'Thiết lập xuất ảnh',
  'Export settings ({key})': 'Thiết lập xuất ảnh ({key})',
  'Nothing to export yet — edit a photo, or select photos in the filmstrip':
    'Chưa có gì để xuất — chỉnh một ảnh, hoặc chọn ảnh ở dải phim',
  'Export {count} photo now ({key})': 'Xuất {count} ảnh ngay ({key})',
  'Export {count} photos now ({key})': 'Xuất {count} ảnh ngay ({key})',
  /* X8 (07/08): tooltip nút EXPORT phải NÓI RA khổ xuất đang có hiệu lực — nút này không mở hộp
     thoại nào, và mặc định 2560 px lặng lẽ thu nhỏ ảnh nếu không ai nói. `{size}` là «2560 px»
     hoặc nhãn «Chất lượng gốc» (cùng khoá 'Full quality' của ô «Khổ ảnh»). Hai khoá cũ ở trên
     GIỮ LẠI: bản dịch mồ côi không tốn gì, gỡ đi là ngày ai cần lại phải viết lại. */
  'Export {count} photo now ({key}) — {size}': 'Xuất {count} ảnh ngay ({key}) — {size}',
  'Export {count} photos now ({key}) — {size}': 'Xuất {count} ảnh ngay ({key}) — {size}',
  /* E2 (07/08 đêm): tooltip nói thêm ĐÍCH XUẤT — `{dest}` là «Desktop» (mặc định mới của
     engine khi chưa chọn thư mục) hoặc basename thư mục đã chọn. Câu «tấm đang mở» là ca
     rơi-về của luật đếm: §5.1 đếm 0 nhưng một tài liệu đang mở trên khung xem — nút xuất
     chính NÓ, và tooltip phải nói thẳng điều đó. Hai khoá không-{dest} ở trên GIỮ LẠI theo
     lệ bản-dịch-mồ-côi. */
  'Export {count} photo now ({key}) — {size} → {dest}': 'Xuất {count} ảnh ngay ({key}) — {size} → {dest}',
  'Export {count} photos now ({key}) — {size} → {dest}': 'Xuất {count} ảnh ngay ({key}) — {size} → {dest}',
  'Export the open photo now ({key}) — {size} → {dest}':
    'Xuất tấm đang mở ngay ({key}) — {size} → {dest}',
  /* Badge %  cạnh nút EXPORT — tiến độ thật của lô ⌘E (khung SSE `tick`). */
  'Exporting…': 'Đang xuất…',
  /* Nút Dừng ngay cạnh badge % (30/08). `Stop` và `Stopping…` đã có sẵn (nút Dừng của MiniMax),
     nên ở đây chỉ thêm câu tooltip nói rõ DỪNG CÁI GÌ — trên một thanh có nhiều thứ đang chạy
     thì «Dừng» trần là một câu hỏi chứ không phải một lời chỉ dẫn. */
  'Stop the export': 'Dừng lô xuất',
  'Open Control Center': 'Mở Control Center',
  'Control Center ({key})': 'Control Center ({key})',
  'Hide the face mesh': 'Ẩn lưới khuôn mặt',
  'Show the face mesh': 'Hiện lưới khuôn mặt',
  'Show the face mesh the AI is picking up': 'Hiện khung mặt AI đang bắt được',
  'Switch to the light theme': 'Chuyển sang nền sáng',
  'Switch to the dark theme': 'Chuyển sang nền tối',
  'Toggle light / dark': 'Đổi sáng / tối',
  'Clear all edits': 'Xoá mọi chỉnh sửa',
  'Clear all edits ({key})': 'Xoá mọi chỉnh sửa ({key})',
  /* ── Bảng lịch sử (I6) + phím tắt (I7) ─────────────────────────────────────────────── */
  History: 'Lịch sử',
  'History ({key})': 'Lịch sử ({key})',
  '{n} steps': '{n} bước',
  'No steps yet — every change you commit lands here.':
    'Chưa có bước nào — mỗi thay đổi bạn chốt sẽ hiện ở đây.',
  'Current step': 'Bước đang đứng',
  // 1–9 (22/08, UX-10): có CHÍN tab từ khi thêm AI (01/08), dòng này vẫn nói 1–8.
  'Keys: 1–9 tabs · , . photos · ⇧1–5 stars · P flag · hold \\ for the original':
    'Phím: 1–9 đổi tab · , . đổi ảnh · ⇧1–5 gắn sao · P cờ · giữ \\ để xem ảnh gốc',
  /* Nhãn của một bước. `Open photo` là mốc đầu tiên của mỗi ảnh — trạng thái TRƯỚC mọi chỉnh
     sửa, tức là chỗ để lùi về ảnh chưa động tới. */
  'Open photo': 'Mở ảnh',
  'AI edit': 'AI chỉnh',
  'Auto color': 'Tự động màu',
  'Reset {group}': 'Đặt lại {group}',
  'Subject: {name}': 'Chủ thể: {name}',
  'Preset {name}': 'Preset {name}',
  /* Tên nhóm tham số, dùng trong nhãn bước lịch sử (`Skin · Blemish amount`). Vài nhóm đã có
     khoá riêng ở phần panel bên dưới với tên DÀI hơn ('Blemish Removal', 'Skin Retouching');
     ở đây cố ý dùng tên NGẮN — một dòng bước dài 40 ký tự thì cắt mất phần quan trọng nhất là
     tên trường nằm ở cuối.
     CHỈ khai những khoá CHƯA có ở đâu khác trong từ điển này: `Color`, `Levels`, `Curves`,
     `Vignette`, `Calibration`, `Sharpening`, `Makeup`, `Background` đã có sẵn (phần panel), và
     một object literal có hai khoá trùng thì khoá SAU thắng — khai lại ở đây là lặng lẽ giành
     quyền dịch của chỗ kia. `HSL` cố ý không có: viết tắt thì tiếng Việt cũng là `HSL`, và
     `translate()` trả lại chính nó khi tra trượt. */
  Noise: 'Nhiễu',
  Blemish: 'Khuyết điểm',
  Wrinkle: 'Nếp nhăn',
  Skin: 'Da',
  Reshape: 'Bóp mặt',
  Crop: 'Cắt',

  'The export failed': 'Xuất ảnh thất bại',
  'click to dismiss': 'bấm để tắt',
  'Save preset': 'Lưu preset',

  /* ── Preset của từng tab + nút đặt lại tab (02/08) ─────────────────────────────────────
     Hai nút trên tiêu đề panel và mục «Preset» ở cuối mỗi tab. Chữ nói HẬU QUẢ chứ không nói
     tên hàm: "Đặt lại mọi thiết lập của tab này?" chứ không phải "resetSection". */
  'Save every setting in this tab as a named preset':
    'Lưu mọi thiết lập của tab này thành một preset có tên',
  'Name this preset': 'Đặt tên cho preset',
  'e.g. Warm studio': 'ví dụ: Studio tông ấm',
  /* `Cancel` KHÔNG khai lại ở đây — nó đã có ở phần hộp thoại Xuất ảnh bên dưới, và một object
     literal có hai khoá trùng thì khoá SAU thắng, tức khai lại là lặng lẽ giành quyền dịch của
     chỗ kia (đúng cái bẫy mà ghi chú ở phần tên nhóm tham số đã cảnh báo). */
  Save: 'Lưu',
  Delete: 'Xoá',
  'Reset this tab': 'Đặt lại tab này',
  'Reset tab': 'Đặt lại tab',
  'Reset every setting in this tab?': 'Đặt lại mọi thiết lập của tab này?',
  'Only this tab goes back to the app defaults. The other tabs are left alone.':
    'Chỉ tab này quay về mặc định gốc của app. Các tab khác giữ nguyên.',
  'Put every setting in this tab back to the app defaults':
    'Trả mọi thiết lập của tab này về mặc định gốc của app',
  'This tab is already at the app defaults': 'Tab này đang ở đúng mặc định gốc rồi',
  Presets: 'Preset',
  'The engine has no preset folder yet — restart the engine, then reload the page.':
    'Engine chưa có thư mục preset — khởi động lại engine rồi tải lại trang.',
  'Apply «{name}» to the photo on screen': 'Áp «{name}» cho ảnh đang mở',
  /* G4 — áp một preset cho cả lô ảnh đã chọn ở dải phim. Tiếng Việt không chia số ít/nhiều nên
     hai khoá «photo»/«photos» dùng chung một câu Việt, cùng lệ với 'Synced to {n} photo(s)'. */
  'Apply «{name}» to the {n} selected photos': 'Áp «{name}» cho {n} ảnh đã chọn',
  'The photo-stack button applies a preset to all {n} selected photos.':
    'Nút chồng ảnh sẽ áp preset cho cả {n} ảnh đang chọn.',
  'Preset «{name}» applied to {n} photo': 'Đã áp preset «{name}» cho {n} ảnh',
  'Preset «{name}» applied to {n} photos': 'Đã áp preset «{name}» cho {n} ảnh',
  'Delete this preset': 'Xoá preset này',
  'Delete preset «{name}»': 'Xoá preset «{name}»',
  'Delete preset «{name}»?': 'Xoá preset «{name}»?',
  'The file is removed from the app preset folder. This cannot be undone.':
    'File sẽ bị xoá khỏi thư mục preset của app. Không hoàn tác được.',
  'The engine is missing: {missing}': 'Engine đang thiếu: {missing}',
  'Cannot reach the retouch engine. Is the service running?':
    'Không kết nối được engine. Dịch vụ đã chạy chưa?',
  'Asking the engine…': 'Đang hỏi engine…',

  /* ── Viewer ────────────────────────────────────────────────────────────────────────── */
  'Analysing the face': 'Đang phân tích khuôn mặt',
  'Analysing the face…': 'Đang phân tích khuôn mặt…',
  'Rendering the preview': 'Đang dựng bản xem trước',
  'The preview failed': 'Dựng bản xem trước thất bại',
  "Couldn't read this photo": 'Không đọc được ảnh này',
  'The engine stopped answering': 'Engine ngừng trả lời',
  'No response after 8 seconds.': 'Không có phản hồi sau 8 giây.',
  'Choose photos to retouch, or start a new blank document.':
    'Chọn ảnh để chỉnh, hoặc bắt đầu một tài liệu trống.',
  'Drop photos here': 'Thả ảnh vào đây',
  'The photo before retouching': 'Ảnh trước khi chỉnh',
  'The photo after retouching': 'Ảnh sau khi chỉnh',
  'The photo as it came off the card': 'Ảnh nguyên gốc từ thẻ nhớ',
  'Both, either side of a divider you can drag':
    'Cả hai, hai bên một vạch chia kéo được',
  'The retouched result': 'Kết quả sau khi chỉnh',
  'Preview out of date': 'Bản xem trước đã cũ',
  'Enlarged from the {size}px preview — not original pixels':
    'Phóng to từ bản xem trước {size}px — không phải pixel gốc',
  /* ── Ô soi 1:1 (`POST /tile`) — ba trạng thái của badge góc dưới-phải ────────────────── */
  'Real pixels from the full-resolution render — the same pipeline the exported file goes through':
    'Pixel thật từ bản render khổ gốc — cùng chuỗi xử lý với file xuất ra',
  'LOADING 1:1…': 'ĐANG TẢI 1:1…',
  'The engine is rendering this photo at full resolution — the first tile of a new setting takes the longest':
    'Engine đang dựng ảnh này ở khổ gốc — ô đầu tiên của mỗi lần đổi thông số là lâu nhất',
  '1:1 UNAVAILABLE': 'KHÔNG LẤY ĐƯỢC 1:1',
  'Could not fetch real pixels — what you see is still the enlarged preview':
    'Không lấy được pixel thật — thứ đang hiện vẫn là bản xem trước phóng to',
  'Portrait steps are skipped': 'Các bước chân dung bị bỏ qua',
  'Choose photos': 'Chọn ảnh',
  'Choose a folder': 'Chọn thư mục',
  /* ── Màn khởi động §1 — hai nút mới + popover «Start from Blank» ──────────────────────
     «Choose Photos» viết hoa-đầu-từ (khác khoá cũ 'CHOOSE PHOTOS…' toàn hoa đã bỏ): nút giờ
     là chữ thường theo hệ chữ của Button, không còn `text-label` viết hoa.

     'Start from Blank' + 'Blank Canvas' CỐ Ý KHÔNG khai ở đây: luồng Blank Canvas (New Document)
     do một luồng khác dựng, và nó đã khai hai khoá đó cùng cả cụm hộp thoại ở khối «Màn khởi
     động + Blank Canvas» phía dưới, với chữ «Khung trống». Khai lại ở đây là hai khoá trùng, hai
     bản dịch đá nhau — nhường chữ cho chủ tính năng để «Khung trống» đồng nhất từ nút tới hộp
     thoại. */
  'Choose Photos': 'Chọn ảnh',
  Collage: 'Ghép ảnh',
  'Collage — coming soon, in development': 'Ghép ảnh — sắp có, đang phát triển',
  'Try again': 'Thử lại',
  'Skip this photo': 'Bỏ qua ảnh này',
  Retry: 'Thử lại',
  Original: 'Gốc',
  Split: 'Chia đôi',
  After: 'Sau',

  /* ── CompareSlider ─────────────────────────────────────────────────────────────────── */
  'Split position': 'Vị trí vạch chia',
  '{value} percent — original on the left, retouched on the right':
    '{value} phần trăm — ảnh gốc bên trái, ảnh đã chỉnh bên phải',

  /* ── ZoomControls ──────────────────────────────────────────────────────────────────── */
  'Zoom in': 'Phóng to',
  'Zoom out': 'Thu nhỏ',
  'Actual pixels — 1:1 against the original file, rendered through the export pipeline':
    'Pixel thật — 1:1 so với file gốc, dựng bằng đúng chuỗi của bản xuất',
  'Zoom {readout}. Go to actual pixels': 'Thu phóng {readout}. Về pixel thật',
  'Zoom level. 100% is fit to window': 'Mức thu phóng. 100% là vừa khung',
  'Fit to window': 'Vừa khung',
  'Fit to window (F)': 'Vừa khung (F)',

  /* ── Filmstrip ─────────────────────────────────────────────────────────────────────── */
  'Add photos': 'Thêm ảnh',
  'Filter photos': 'Lọc ảnh',
  'Sort photos': 'Sắp xếp ảnh',
  /* ── Filmstrip · popover lọc + sắp xếp + panel lưới (lệnh 03/08) ───────────────────────
     Tooltip hai nút vẫn là `Filter`/`Sort` — HAI khoá đó đã có sẵn ở khối «Từ vặt dùng khắp
     nơi» phía dưới, không khai lại kẻo giành quyền dịch.
     «Flagged» dịch theo họ chữ của nút cờ ngay trên dải («Flag photo» = «Đánh dấu ảnh»),
     «Edited» theo họ chữ của bộ chọn phạm vi xuất («Edited — {n}» = «Đã sửa — {n}») — mỗi khái
     niệm một chữ, người dùng lọc "đã sửa" phải thấy đúng chữ mà hộp thoại Xuất dùng để đếm. */
  /* ── Filmstrip · mũi F 27/08 «less chrome»: lọc + sắp gom sau một nút, sao gom sau một nút ──
     «Lọc & sắp xếp» dùng chữ của chính hai khoá gốc (`Filter photos`/`Sort photos`) rút gọn;
     hai đầu mục caps theo khuôn «REMOVE FROM THE APP» ngay dưới. Tooltip nút sao nói thẳng phím
     thật ⇧1–5 (§7) — cùng lối «LỜI + phím» của tooltip 5 sao. */
  'Filter & sort': 'Lọc & sắp xếp',
  'FILTER BY': 'LỌC THEO',
  'SORT BY': 'SẮP XẾP THEO',
  'Rating (⇧1–5)': 'Chấm sao (⇧1–5)',
  'Keep / Reject': 'Giữ / Loại',
  'All photos': 'Tất cả ảnh',
  'Rated (1 star or more)': 'Đã chấm sao (từ 1 sao)',
  Edited: 'Đã sửa',
  'Order added': 'Thứ tự nạp',
  'File name': 'Tên file',
  'Reverse order': 'Đảo chiều',
  'Showing {visible} of {total} photos': 'Đang hiện {visible}/{total} ảnh',
  'No photos match this filter — switch it back to “All photos” to see everything.':
    'Không ảnh nào khớp bộ lọc — chuyển về «Tất cả ảnh» để thấy đủ.',
  'Expand the filmstrip into a photo grid': 'Mở dải phim thành lưới ảnh',
  'Collapse the photo grid': 'Đóng lưới ảnh, về dải phim',
  'Photo library': 'Thư viện ảnh',
  'Rate {n} star': 'Chấm {n} sao',
  'Rate {n} stars': 'Chấm {n} sao',
  'Compare before / after': 'So sánh trước / sau',
  'Compare (B)': 'So sánh (B)',
  'cannot be read': 'không đọc được',
  '{name} — {reason}': '{name} — {reason}',

  /* ── CULL kiểu Lightroom (UX-11, 22/08) — dải phim · lưới · khung xem · bảng phím ─────────
     BA CHỮ CHỐT, và mọi chỗ khác phải theo:
       · «Giữ»  (pick)   — dùng lại khoá `Keep` đã có ở BackgroundPanel, cùng nghĩa;
       · «Loại» (reject) — KHÔNG phải «Bỏ» (đã là `SKIP` của Cut) và KHÔNG phải «Xoá»: người
         dùng studio phải đọc ra ngay rằng tấm ảnh vẫn còn, chỉ là không đi tiếp;
       · «Chưa xét»      — không phải «Chưa gắn cờ»: nó là một GIAI ĐOẠN của việc duyệt, không
         phải sự vắng mặt của một thao tác.
     Bốn tooltip dài ở dưới đều nhắc lại một câu: file trên đĩa không bị đụng tới. Đó là câu
     người dùng cần đọc TRƯỚC khi dám bấm X ba trăm lần, và nó phải nằm ngay tại chỗ bấm. */
  Reject: 'Loại',
  REJECT: 'LOẠI',
  'Not judged yet': 'Chưa xét',
  'Keep photo': 'Giữ ảnh này',
  'Keep (P)': 'Giữ (P)',
  'Reject photo': 'Loại ảnh này',
  'Reject (X)': 'Loại (X)',
  'Clear the flag': 'Gỡ cờ',
  'Marked to keep — it will be exported': 'Đã đánh dấu GIỮ — ảnh này sẽ được xuất',
  'Marked as a reject — the file on disk is untouched':
    'Đã đánh dấu LOẠI — file gốc trên đĩa không bị đụng tới',

  /* Lưới (phím G) */
  Grid: 'Lưới',
  'Show photos as a grid': 'Xem ảnh dạng lưới',
  'Show photos as a grid (G)': 'Xem ảnh dạng lưới (G)',
  'Back to the single photo view': 'Về khung xem một ảnh',
  'Back to the single photo view (G)': 'Về khung xem một ảnh (G)',
  'Grid ↔ single photo': 'Lưới ↔ một ảnh',
  'Smaller cells': 'Ô nhỏ lại',
  'Bigger cells': 'Ô to lên',

  /* Bảng phím tắt */
  Culling: 'Chọn lọc ảnh',
  'Applies to the selected photos, or to the open photo when nothing is selected. Flags are labels only — no file on disk is ever touched.':
    'Áp cho những ảnh ĐANG CHỌN; không chọn gì thì áp cho ảnh đang mở. Cờ chỉ là NHÃN — không một file nào trên đĩa bị đụng tới.',

  /* Hộp Xuất — «chỉ ảnh GIỮ» */
  '{n} of {total}': '{n} / {total}',
  'No photo in this batch is marked KEEP': 'Trong lô này chưa ảnh nào được đánh dấu GIỮ',
  'Leave out everything not marked KEEP — the files on disk are untouched either way':
    'Bỏ ra khỏi lô mọi ảnh không đánh dấu GIỮ — dù thế nào file gốc trên đĩa cũng không bị đụng tới',

  /* ── ExportDialog ──────────────────────────────────────────────────────────────────── */
  'The event stream dropped; falling back to polling':
    'Luồng sự kiện đứt; chuyển sang hỏi định kỳ',
  'OUTPUT FOLDER': 'THƯ MỤC XUẤT',
  'Save to': 'Lưu vào',
  /* Khoá cũ «Next to each photo, in a "retouched" subfolder» ĐÃ GỠ HẲN 07/08 đêm, KHÔNG theo
     lệ bản-dịch-mồ-côi: engine đổi mặc định null → ~/Desktop, câu đó nay là một LỜI HỨA SAI
     về nơi file sẽ nằm — ai nhặt lại nó là nhặt lại đúng cái sai. */
  'Desktop (default)': 'Desktop (mặc định)',
  Format: 'Định dạng',
  'Smaller files, lossy': 'File nhỏ hơn, có mất chất',
  'Lossless, several times larger': 'Không mất chất, nặng gấp nhiều lần',
  'JPEG quality': 'Chất lượng JPEG',
  '1 photo': '1 ảnh',
  '{count} photos': '{count} ảnh',
  '{mp} MP total': 'tổng {mp} MP',
  'The engine refused the job. Nothing was written.':
    'Engine từ chối tác vụ này. Chưa ghi gì cả.',
  Cancel: 'Huỷ',
  /* Nút chính CHÂN hộp Xuất viết câu thường (05/09, R-14 — luật Q2: HOA chỉ còn ở chip ≤ 2 từ và
     wordmark; nút XUẤT trên HEADER là khuôn co ngang đã chốt, không thuộc dòng này).
     06/09 v6: KHOÁ NGUỒN cũng viết câu thường. Trước đó chỉ bản Việt được sửa, còn khoá vẫn là
     «EXPORT 1 PHOTO» — nên bản Anh vẫn hét và `Button` vẫn nới tracking cho nó (T10). */
  'Starting…': 'Đang bắt đầu…',
  'Export 1 photo': 'Xuất 1 ảnh',
  'Export {count} photos': 'Xuất {count} ảnh',
  '~{time} left': 'còn ~{time}',
  'Waiting for the worker…': 'Đang chờ tiến trình xử lý…',
  'Rendering at full resolution…': 'Đang dựng ở độ phân giải đầy đủ…',
  'Nothing written yet.': 'Chưa ghi file nào.',
  'Wrote {n} photo · {size}': 'Đã ghi {n} ảnh · {size}',
  'Wrote {n} photos · {size}': 'Đã ghi {n} ảnh · {size}',
  /* «Stopping…» đã có ở đoạn Phóng to — cố ý KHÔNG khai lại (một khoá hai lần là TS1117). */
  Hide: 'Ẩn',
  'Choose…': 'Chọn…',
  'Export photos': 'Xuất ảnh',
  'Color · metadata · speed': 'Màu · thông tin file · tốc độ',
  'Time varies with photo size and active editing layers.':
    'Thời gian thay đổi theo khổ ảnh và các lớp chỉnh sửa đang dùng.',
  /* Ô thư mục xuất (03/08 · sửa 07/08 đêm): desktop có nút «Chọn…» mở hộp thoại HĐH thật, bản
     trình duyệt là ô gõ tay; nút «Desktop» đưa về mặc định — từ 07/08 mặc định của engine LÀ
     ~/Desktop, không còn «cạnh ảnh, thư mục con retouched». Khoá cũ "Type the output folder
     path…" đã GỠ cùng cái toast trỏ vào một ô nhập không tồn tại. */
  'Back to the default folder': 'Về thư mục mặc định',
  'This engine build cannot open a folder picker — type the path instead.':
    'Bản engine này chưa mở được hộp chọn thư mục — gõ đường dẫn vào ô thay thế.',
  /* Nhãn `stage` của khung SSE `tick` (07/08 đêm) — bảng id→khoá ở `EXPORT_STAGE_LABELS`
     (lib/api.ts); đây là vế Việt của từng khoá. Id thật engine phát là tiếng Việt mộc
     («nạp ảnh», «phân tích»…) — map để câu hiện có «Đang …» và để UI tiếng Anh có bản Anh. */
  'Loading the photo…': 'Đang nạp ảnh…',
  'Analyzing the photo…': 'Đang phân tích ảnh…',
  'Finding faces…': 'Đang dò mặt…',
  'Retouching…': 'Đang chỉnh ảnh…',
  'Rendering the background…': 'Đang đổ nền…',
  'Compositing the tiles…': 'Đang ghép ô…',
  /* Id ĐỘNG «ô k/N» của collage đi qua `exportTileStage` (lib/api.ts) rồi mới tới khoá này. */
  'Compositing tile {k}/{n}…': 'Đang ghép ô {k}/{n}…',
  'Compositing the design…': 'Đang ghép design…',
  'Writing the file…': 'Đang ghi file…',
  /* Toast của đường ⌘E (07/08 đêm — «mọi đường thoát sớm phải có LỜI», hết return câm). */
  'Nothing to export — open a photo, or select photos in the filmstrip.':
    'Chưa có gì để xuất — mở một ảnh, hoặc chọn ảnh ở dải phim.',
  'Nothing to export — the photos in this batch cannot be read.':
    'Không xuất được — những ảnh trong lô này không đọc được.',
  /* Bộ chọn PHẠM VI LÔ (03/08) — thay luật ngầm «đang chọn thì xuất ảnh chọn, không thì ảnh đã
     sửa» bằng ba nút nói thẳng. Option đếm 0 bị mờ, title nói lý do. */
  'Photos to export': 'Ảnh sẽ xuất',
  'Current photo': 'Ảnh đang mở',
  'No photo is open': 'Chưa mở ảnh nào',
  'Only the photo open in the viewer': 'Chỉ tấm ảnh đang mở trên khung xem',
  'Nothing is selected in the filmstrip': 'Chưa chọn ảnh nào ở dải phim',
  'The photos selected in the filmstrip': 'Những ảnh đang chọn ở dải phim',
  'No photo has been edited yet': 'Chưa có ảnh nào được chỉnh',
  'Every photo that has edits': 'Mọi ảnh đã có chỉnh sửa',
  'Path copied to clipboard.': 'Đã chép đường dẫn vào bộ nhớ tạm.',
  'Saved preset {name}': 'Đã lưu preset {name}',
  /* Đường xuất nhanh ⌘E + job (17/08 — vá i18n hai chiều: toast/lỗi đi qua từ điển). */
  'An export is already running — wait for it to finish, or cancel it first.':
    'Một lô xuất đang chạy — chờ nó xong, hoặc huỷ nó trước.',
  '{n} unreadable photos were left out of this export.':
    '{n} ảnh không đọc được đã bị bỏ khỏi lô xuất này.',
  'Exported {done}/{total} photos — {n} were skipped': 'Đã xuất {done}/{total} ảnh — {n} ảnh bị bỏ qua',
  'Exported {n} photos': 'Đã xuất {n} ảnh',
  'Exported 1 photo': 'Đã xuất 1 ảnh',
  'The export failed — open the Export dialog for details.':
    'Lô xuất hỏng — mở hộp thoại Xuất để xem chi tiết.',
  'This engine build cannot render canvas documents yet — restart the engine on the new build. Canvas documents were left out of this batch.':
    'Engine đang chạy chưa dựng được tài liệu canvas — khởi động lại engine bản mới. Tài liệu canvas đã bị bỏ khỏi lô này.',
  'This engine build has no design compositing route yet (it was not restarted after the update). Nothing was exported — open the Export dialog to choose: restart the engine, or export without design.':
    'Engine đang chạy chưa có đường ghép design (chưa khởi động lại sau khi cập nhật). Không xuất gì cả — mở hộp thoại Xuất để chọn: khởi động lại engine, hay xuất bản sạch.',
  '{name}: {reason} — exported without design': '{name}: {reason} — xuất không có design',
  'the frame size is unknown (this photo was never opened)':
    'chưa biết khổ khung (ảnh chưa mở lần nào)',
  /* Overlay canvas + bộ chọn màu (17/08 — aria/tooltip đi qua từ điển). */
  'Restart engine': 'Khởi động lại engine',
  'Restarting…': 'Đang khởi động lại…',
  'Drag to paint on the selected layer': 'Kéo chuột để vẽ lên layer đang chọn',
  'Draw around the flaw, then drag it onto clean skin': 'Khoanh vùng cần vá rồi kéo nó sang chỗ lành',
  'Drag on the photo to reshape': 'Kéo chuột trên ảnh để nắn',
  'Brush over leftover background to erase it': 'Rà chuột lên vùng nền tách sót để xoá kĩ hơn',
  'Alt + click a clean area to set the source': 'Alt + bấm chỗ da lành để đặt điểm nguồn',
  'Draw around the flaw, then drag the selection onto clean skin':
    'Khoanh quanh khuyết điểm, rồi kéo vùng chọn sang chỗ da lành',
  'Drag the selection onto clean skin · feather {pct}%':
    'Kéo vùng chọn sang chỗ da lành · hoà biên {pct}%',
  '{name} picker': 'Bảng chọn màu {name}',
  '{channel} channel, 0 to 255': 'Kênh {channel}, 0 đến 255',
  'Back to {hex}': 'Về lại {hex}',
  'Back to the colour this picker opened with · {hex}': 'Về lại màu lúc mở bảng · {hex}',
  'Gradient angle, {deg} degrees. 0 runs left to right, 90 runs top to bottom.':
    'Góc chuyển màu, {deg} độ. 0 chạy trái sang phải, 90 chạy trên xuống dưới.',
  'Reset the {name} wheel': 'Đặt lại bánh xe {name}',
  '{name} colour wheel. Neutral, at the centre.': 'Bánh xe màu {name}. Trung tính, ở tâm.',
  '{name} colour wheel. Hue {hue} degrees, saturation {sat} of 100.':
    'Bánh xe màu {name}. Sắc {hue} độ, độ bão hoà {sat}/100.',
  'Angle is hue, distance from the centre is saturation. Left and right arrows turn the hue, up and down change saturation, Home returns to the centre.':
    'Góc là sắc màu, khoảng cách từ tâm là độ bão hoà. Mũi tên trái/phải xoay sắc, lên/xuống đổi độ bão hoà, Home về tâm.',
  /* Tooltip của toast — cả toast là một nút tắt-sớm (ToastViewport.tsx, 02/08). */
  'Show all messages': 'Xem các thông báo',
  'Show fewer messages': 'Thu gọn thông báo',
  'Click to dismiss': 'Bấm để tắt thông báo',

  /* ── Khung nhóm tham số dùng chung (Group.tsx · ColorPanel tự vẽ lại y hệt) ────────── */
  'Show {title}': 'Hiện {title}',
  'Hide {title}': 'Ẩn {title}',
  'Show this group in the preview': 'Hiện nhóm này trong bản xem trước',
  'Hide this group from the preview — values are kept':
    'Ẩn nhóm này khỏi bản xem trước — giá trị vẫn được giữ',
  'Reset {title}': 'Đặt lại {title}',
  'Reset this group to its defaults': 'Đưa nhóm này về giá trị mặc định',
  'Brush {title}': 'Tô cục bộ {title}',
  'Paint where this group should apply — hold Alt to erase, [ ] to resize':
    'Tô lên vùng muốn áp nhóm này — giữ Alt để tô bớt, phím [ ] đổi cỡ cọ',
  /* Thanh công cụ cọ tô hiệu ứng — xem `BrushBar` trong panels/Group.tsx. «Thêm»/«Bớt» cố ý
     ngắn: chúng nằm trong một segmented control hẹp cạnh thanh cỡ cọ. Dùng «Subtract» chứ
     không phải «Erase» vì khoá `Erase` đã thuộc về cục tẩy của cọ vẽ Design («Tẩy») — hai
     việc khác nhau, và một khoá dịch chung sẽ kéo theo nhau khi sửa lời. `Brush size` và
     `Clear` thì tái dùng khoá có sẵn, không khai lại. */
  Add: 'Thêm',
  Subtract: 'Bớt',
  'Paint the effect in': 'Tô hiệu ứng VÀO vùng rà chuột',
  'Paint the effect out — same as holding Alt': 'Tô hiệu ứng RA KHỎI vùng rà — như giữ Alt',
  'Clear {n}': 'Xoá {n} nét',
  'Remove every stroke painted for this group': 'Xoá mọi nét đã tô cho riêng nhóm này',
  'Edit {label}': 'Sửa {label}',
  'Click to type an exact value': 'Bấm để gõ một giá trị chính xác',
  '{label} value': 'Giá trị {label}',
  '{label} left': '{label} bên trái',
  '{label} right': '{label} bên phải',
  'Unlink left and right': 'Bỏ khoá trái–phải',
  'Link left and right': 'Khoá trái–phải',
  'Linked — dragging one side moves both': 'Đang khoá — kéo một bên là cả hai cùng chạy',
  'Adjust each side separately': 'Chỉnh riêng từng bên',
  'Head tilted {deg}° — the two halves are best adjusted separately':
    'Đầu nghiêng {deg}° — nên chỉnh riêng hai bên',
  'This row does not declare which file types it accepts':
    'Hàng này chưa khai nhận loại file nào',
  "Desktop build only — the engine's import route takes images, not .{ext} files":
    'Chỉ có ở bản desktop — cổng nhập của engine nhận ảnh, không nhận file .{ext}',
  'Loading…': 'Đang tải…',
  'Saved into the preset — the 0.1 engine does not read this field yet':
    'Đã lưu vào preset — engine 0.1 chưa đọc trường này',
  'not wired to the engine yet': 'chưa nối vào engine',
  'Subject group': 'Nhóm chủ thể',
  'Reshape area': 'Vùng bóp mặt',

  /* ── Portrait ──────────────────────────────────────────────────────────────────────── */
  'Stray Hair Removal': 'Xoá tóc con',
  'Blemish Removal': 'Xoá khuyết điểm',
  'Freckles & Acne': 'Tàn nhang & mụn',
  'Face Mole Removal': 'Xoá nốt ruồi',
  'Off by default: a mole is how a face is recognised — removing it is the operator’s call, not the app’s':
    'Mặc định tắt: nốt ruồi là dấu nhận diện của một khuôn mặt — xoá hay không là quyền của người chỉnh, không phải của app',
  'Reduce Face Shine': 'Giảm bóng dầu',
  'Dark Circles': 'Quầng thâm',
  'Eye Bags': 'Bọng mắt',
  'Facial Wrinkles': 'Nếp nhăn trên mặt',
  'Forehead Wrinkles': 'Nhăn trán',
  'Eleven Lines': 'Nhăn chân mày (số 11)',
  'Eye Wrinkles': 'Nhăn đuôi mắt',
  'Nasal Wrinkles': 'Nhăn cánh mũi',
  'Smile Line': 'Nếp cười',
  'Cheek Wrinkles': 'Nhăn má',
  'Marionette Lines': 'Nhăn khoé miệng xuống cằm',
  'Perioral Wrinkles': 'Nhăn quanh miệng',
  'Neck Wrinkles': 'Nhăn cổ',
  'Skin Retouching': 'Xử lý da',
  'Frequency Separation': 'Tách tần số',
  'High Frequency': 'Tần số cao',
  'Low Frequency': 'Tần số thấp',
  'Textured Smoothing': 'Làm mịn giữ kết cấu',
  'Skin Softening': 'Làm mềm da',
  'Even (Dodge & Burn)': 'Đều màu (Dodge & Burn)',
  'Sculpt (Dodge & Burn)': 'Tạo khối (Dodge & Burn)',
  'Facial Features': 'Chi tiết khuôn mặt',
  'Facial Contours': 'Đường nét khuôn mặt',
  'Skin Texture': 'Kết cấu da',
  'Match Grain': 'Khớp hạt',
  'Only has an effect while something is being smoothed':
    'Chỉ có tác dụng khi đang có thứ gì đó được làm mịn',
  'Skin Tone': 'Tông da',
  'Unify Face Complexion': 'Đồng đều sắc da',
  'Skin Radiance': 'Độ rạng của da',
  'Rosy Complexion': 'Sắc hồng',

  /* BỐN THANH NỐI XONG 01/08, HIỆN Ở UI TỪ 02/08 — trước đó chúng bị giấu vì engine chưa đọc.
     Mấy câu tooltip đều dài, và cố ý: cả bốn đều làm ÍT hơn cái tên của chúng nghe có vẻ, và
     chỗ duy nhất nói được điều đó trước khi Đại ca kéo là tooltip. */
  'Unify Body Complexion': 'Đồng đều sắc da thân',
  'Pulls the neck, chest and shoulders onto the SAME skin tone as the retouched face. It shifts colour only — a body left darker than the face by the lighting stays darker. The face itself is never touched.':
    'Kéo sắc da cổ, ngực, vai về ĐÚNG tông của khuôn mặt đã retouch. Chỉ chỉnh SẮC — thân bị đèn để tối hơn mặt thì vẫn tối hơn. Da mặt không bị đụng tới.',
  'Nostril Cleanup': 'Làm sạch cánh mũi',
  'Cleans the skin AROUND the nostrils — dark specks, stray hairs, the greasy shadow in the crease. The nostril openings themselves stay black.':
    'Làm sạch vùng da QUANH hai lỗ mũi — chấm đen, sợi lạc, vệt bóng dầu ở rãnh cánh mũi. Hai lỗ mũi vẫn đen nguyên.',
  'Lip Wrinkles & Flakes': 'Vân & vảy môi',
  'Dry, flaky lips lose the flakes — the lip’s own lines stay. This is lip care, and it runs BEFORE any lipstick, so it never scrapes the color off.':
    'Môi khô hết bong vảy, vân môi thật vẫn còn. Đây là bước dưỡng môi và nó chạy TRƯỚC son, nên không bao giờ cạo mất lớp son.',
  'Grain Amount': 'Lượng hạt',
  /* Chữ hiện TRÊN thanh khi nó ở 0 — viết hoa cho khớp với các nhãn cùng loại trong app.
     Đây KHÔNG phải "tắt": tắt hạt là công tắc Khớp hạt. */
  AUTO: 'TỰ ĐỘNG',
  '0 = the engine measures the noise outside the skin and matches it. Above 0 you set the amount yourself and the engine stops guessing — it works even with no smoothing at all.':
    '0 = engine tự đo nhiễu vùng ngoài da rồi khớp lại. Trên 0 là Đại ca tự đặt lượng hạt và engine thôi đoán — chạy kể cả khi không làm mịn gì.',
  'Elderly F': 'Nữ lớn tuổi',
  'Elderly M': 'Nam lớn tuổi',

  /* ── Makeup ────────────────────────────────────────────────────────────────────────────
     Tab Makeup viết gốc bằng TIẾNG ANH (feedback vòng 2 · B.6), nên mục này là bản dịch chứ
     không phải bản gốc. Kể cả TÊN MÀU: "Brick Red" là khoá, "Đỏ gạch" là bản Việt — bảng màu
     mà nửa Anh nửa Việt thì công tắc ngôn ngữ hoá ra chỉ đổi được một nửa màn hình. */
  'Makeup area': 'Bộ phận trang điểm',
  Lips: 'Môi',
  Cheeks: 'Má',
  Brows: 'Mày',
  Hair: 'Tóc',
  Sculpt: 'Khối',
  /* SỬA 31/07 — Đại ca chỉ đích danh «Lens» và «Finish» là hai chỗ vẫn ra tiếng Anh khi app
     đang chạy tiếng Việt. Bản trước cố ý để chúng dịch thành CHÍNH NÓ với lý do "dân makeup nói
     nguyên chữ"; lý do đó không đứng vững khi cả hàng chip quanh nó đã là Môi · Má · Mắt · Mày ·
     Tóc · Khối, và một chữ Anh đứng giữa đọc ra như một ô bị bỏ quên.
       · «Lens» là chip bộ phận, và bộ phận đó là kính áp tròng ⇒ «Áp tròng» (hai âm tiết, vừa
         một chip, không ai hiểu nhầm sang lens máy ảnh).
       · «Finish» là hàng chọn chất son (Sheer Tint · Matte · Velvet · Gloss) ⇒ «Chất son», đúng
         chữ tiệm mỹ phẩm VN đang dùng.
     «LUT» thì GIỮ NGUYÊN thật: nó là chữ viết tắt, không phải một từ — dịch nó ra là làm mất
     khả năng tra cứu, y như tên các file .cube ở dưới. */
  Lens: 'Áp tròng',
  LUT: 'LUT',
  Finish: 'Chất son',
  Update: 'Cập nhật',
  'Turn off to compare with and without makeup — the engine skips the whole stage and every slider keeps its value':
    'Tắt để so có/không trang điểm — engine bỏ qua cả nhóm, mọi giá trị slider giữ nguyên',

  /* Tab chưa tới đợt. Hai khoá cũ của tab Mắt ("Eye makeup … lands in wave 4" và
     "Mascara: EyelashNet … work in progress") đã XOÁ 31/07 cùng lúc với chỗ giữ sẵn trong
     `MakeupPanel.tsx` — mascara nối xong engine, tab Mắt render UI thật; giữ khoá chết là
     nuôi một bản dịch không ai gọi tới. */

  /* Nhóm + hàng */
  Lipstick: 'Son môi',
  Blush: 'Má hồng',
  'Eyebrow Tint': 'Tô lông mày',
  Highlighter: 'Bắt sáng',
  Contour: 'Tạo khối',
  /* "Mascara" dịch thành CHÍNH NÓ — dân makeup VN nói "mascara" nguyên chữ, cùng lệ với
     Lens/LUT/Finish ở trên. Viết ra để lần sau không ai tưởng bị bỏ sót. */
  Mascara: 'Mascara',
  'Upper Lashes': 'Mi trên',
  'Lower Lashes': 'Mi dưới',
  'Darkens and thickens the real upper lashes on their own matte — no stamped-on lash sprite':
    'Làm đậm và dày chính hàng mi trên THẬT trên matte của nó — không dán sprite mi vẽ sẵn',
  'The first drag on a photo runs the lash model (~1.5 s per eye, once) — after that the sliders respond instantly.':
    'Lần kéo đầu trên một ảnh chạy model dò mi (~1,5 s mỗi mắt, MỘT lần) — các lần kéo sau slider phản hồi tức thì.',
  'Lower lashes ship OFF (0) — coating them is a deliberate look, not a portrait default':
    'Mi dưới mặc định TẮT (0) — chuốt mi dưới là look có chủ ý, không phải mặc định của ảnh chân dung',
  Coverage: 'Kiểu vùng',
  'Full lips': 'Full môi',
  'Inner lips': 'Lòng môi',
  'Sheer Tint': 'Son tint',
  Velvet: 'Nhung',
  Gloss: 'Bóng',
  'Ombre Spread': 'Độ lan',
  Shine: 'Độ bóng',
  'Edge Softness': 'Độ lan viền',
  'Even color across the whole lip': 'Phủ đều cả môi',
  'Korean ombre — dense at the core around the mouth line, fading out to the edge':
    'Son ombre Hàn — đậm từ lõi quanh khe miệng, tan dần ra viền',
  'Keeps the lip’s own gloss — the lightest finish':
    'Giữ nguyên độ bóng gốc của môi — nhẹ nhất',
  'Flat lipstick — highlights pulled down, under control':
    'Son lì — hạ highlight có kiểm soát',
  'Between a sheer tint and a matte': 'Nhung — giữa tint và matte',
  'Glossy lipstick — adds a skintone-style shine map':
    'Son bóng — thêm shine map kiểu skintone',
  'How far the ombre fades toward the lip line — this happens INSIDE the lip, and only means something for Inner lips':
    'Ombre tan ra viền tới đâu — chuyện xảy ra BÊN TRONG môi, chỉ có nghĩa với kiểu Lòng môi',
  'Dense core fading out to the rim. Not «Edge Softness» — that one is the lipstick edge bleeding OUTSIDE the lip.':
    'Lõi đậm tan dần ra mép. Không phải «Độ lan viền» — cái đó là mép son nhoè ra NGOÀI môi.',
  'Strength of the shine map behind the Gloss finish': 'Cường độ shine map của finish Gloss',
  '0 leaves the lips untouched. 100 is the "natural" ceiling (a rich professional tint) — the knob that raises that ceiling lives in Control Center':
    '0 là môi nguyên vẹn. 100 = trần "tự nhiên" (tint đậm chuyên nghiệp) — núm nới trần nằm trong Control Center',
  'The link button between the two rulers: drag one side and the other follows. The link lives in the UI — the engine only ever receives two numbers and knows nothing about it.':
    'Nút khoá giữa hai thước: kéo một bên là bên kia đi theo. Khoá sống ở UI — engine chỉ nhận hai số và không biết gì về nó.',
  '0 leaves the brows untouched. Lowers L* and shifts the hue on the brow mask — it darkens the hairs that are there, it does not draw new ones. Shared by both brows (§D.16)':
    '0 là mày nguyên vẹn. Tint hạ L* + dịch sắc trên mask mày — đậm sợi đã có, không vẽ thêm sợi mới. Chung cho cả hai bên (§D.16)',
  'The color added into the DODGE side of Sculpt — nose bridge, cheekbones, cupid’s bow, chin':
    'Sắc màu cộng vào phần DODGE của Sculpt — sống mũi, gò má, nhân trung, cằm',
  'The color added into the BURN side of Sculpt — cheek hollows, the sides of the nose, the jawline':
    'Sắc màu cộng vào phần BURN của Sculpt — hõm má, hai bên sống mũi, viền hàm',
  'These two share their region system with «Sculpt (Dodge & Burn)» on the Portrait tab — Sculpt decides WHERE the light and shadow fall, this decides what color they carry.':
    'Hai nhóm này dùng CHUNG hệ vùng với «Sculpt (Dodge & Burn)» của tab Portrait — Sculpt quyết định sáng-tối ở đâu, ở đây chỉ chọn sáng-tối đó mang sắc gì.',

  /* Khu màu */
  'Lip Color': 'Màu son',
  'Blush Color': 'Màu má',
  /* RT-07 (22/08): nhãn đi qua `label="Eyeshadow Color"` → `t(label)` trong ColorSection, thiếu khoá nên
     lạc tiếng Anh giữa «Màu son» / «Màu má». Kèm tooltip dài của hàng Eyeshadow trái/phải. */
  Eyeshadow: 'Phấn mắt',
  'Eyeshadow Color': 'Màu phấn mắt',
  'Two eyes, two numbers — on purpose. The eye further from the lens usually needs a little more to balance the perspective, and an eye half-covered by hair looks wrong if you match it to the other one.':
    'Hai mắt, hai con số — có chủ ý. Mắt xa ống kính thường cần thêm một chút để cân phối cảnh, và một mắt bị tóc che nửa sẽ trông sai nếu chỉnh bằng đúng mắt kia.',
  'Brow Color': 'Màu mày',
  'Highlighter Color': 'Màu bắt sáng',
  'Contour Color': 'Màu tạo khối',
  'Mascara Color': 'Màu mi',
  'Custom color': 'Màu tự chọn',
  'Brand palette': 'Bảng màu brand',
  'Add color': 'Thêm màu',
  'Save a brand color — named, and usable on every photo':
    'Lưu một màu của brand — có tên, dùng được cho mọi ảnh',
  'Edit {name}': 'Sửa màu {name}',
  'Rename or recolor': 'Sửa tên hoặc màu',
  'Delete {name}': 'Xoá màu {name}',
  'Remove from the brand palette': 'Xoá khỏi bảng brand',
  'Color name — e.g. {example}': 'Tên màu — vd: {example}',
  'Brand color name': 'Tên màu brand',
  'Save color': 'Lưu màu',
  'A brand color must have a name — the name is why this palette exists':
    'Màu brand phải có tên — tên là lý do bảng này tồn tại',

  /* Trích màu từ ảnh sản phẩm (B.4) */
  'From product photo': 'Từ ảnh sản phẩm',
  'Pick a product photo — the engine reads its colors and you name the ones you keep':
    'Chọn một ảnh sản phẩm — engine đọc màu ra, Đại ca đặt tên cho màu nào muốn giữ',
  'Uploading…': 'Đang tải lên…',
  'Reading colors…': 'Đang đọc màu…',
  'Pick a color to name and save': 'Chọn một màu để đặt tên và lưu',
  'Nothing to save': 'Không có gì để lưu',
  'Close the extracted colors': 'Đóng danh sách màu vừa trích',
  'The engine found no usable color: {note}': 'Engine không trích được màu nào dùng được: {note}',
  'The engine found no usable color in that photo.':
    'Engine không trích được màu nào dùng được từ ảnh đó.',
  'This engine build has no color extraction yet — restart the engine service and this button works.':
    'Bản engine đang chạy chưa có phần trích màu — khởi động lại dịch vụ engine là nút này chạy.',

  /* TÊN MÀU — bảng son · má · mày · bắt sáng · tạo khối */
  'Brick Red': 'Đỏ gạch',
  'Bright Red': 'Đỏ tươi',
  'Wine Red': 'Đỏ rượu',
  'Orange Red': 'Đỏ cam',
  Coral: 'Cam san hô',
  Peach: 'Cam đào',
  Rosewood: 'Hồng đất',
  'Fuchsia Pink': 'Hồng cánh sen',
  'Baby Pink': 'Hồng baby',
  'Mauve Pink': 'Hồng tím',
  Plum: 'Tím mận',
  'Pink Nude': 'Nude hồng',
  'Coffee Nude': 'Nude cà phê',
  'Chocolate Brown': 'Nâu socola',
  'Peach Pink': 'Hồng đào',
  'Coral Pink': 'Hồng san hô',
  'Sun Orange': 'Cam nắng',
  'Powder Pink': 'Hồng phấn',
  'Lotus Pink': 'Hồng sen',
  'Dusty Pink': 'Hồng khô',
  Terracotta: 'Nâu tây',
  Berry: 'Mận',
  'Cool Brown': 'Nâu lạnh',
  'Warm Brown': 'Nâu ấm',
  Auburn: 'Nâu tây đỏ',
  'Smoky Brown': 'Nâu khói',
  Chestnut: 'Nâu hạt dẻ',
  'Soft Black': 'Đen mềm',
  /* Bảng mi — "Soft Black" dùng lại khoá ở trên (hai bảng, một tên, hai hex là chuyện
     bình thường: tên là khoá dịch, không phải khoá màu). */
  'Brown Black': 'Nâu đen',
  Brown: 'Nâu',
  Champagne: 'Champagne',
  'Rose Quartz': 'Hồng ngọc',
  'Warm Gold': 'Vàng ấm',
  'Cool Silver': 'Bạc lạnh',
  'Warm Copper': 'Đồng ấm',
  Taupe: 'Taupe',
  'Deep Brown': 'Nâu trầm',
  'Smoke Grey': 'Xám khói',

  /* ── Tab TÓC và tab LENS — sống từ 02/08 ──────────────────────────────────────────────
     Hai tab này trước đây chỉ là một câu "đang làm". Nay có control thật, nên phần dịch phải
     có đủ: nhóm, hàng, tooltip, khu màu, và HAI BẢNG TÊN MÀU. */
  'Hair Color': 'Màu tóc',
  'Dyes the whole head one color while every strand, rim light and shadow stays — it changes the SHADE, not the brightness, so a dark head of hair stays dark':
    'Nhuộm cả mái một màu mà từng sợi, ánh viền và bóng đổ vẫn còn — nó đổi SẮC chứ không đổi độ sáng, nên tóc đen vẫn là tóc đen',
  'The first drag segments the hair on the FULL frame (~0.3 s, once per photo) — after that the slider responds in about 60 ms.':
    'Lần kéo đầu phải tách mái tóc trên KHUNG ĐẦY ĐỦ (~0,3 s, một lần mỗi ảnh) — sau đó thanh phản hồi khoảng 60 ms.',
  'No platinum or bleach blonde in this palette: the dye keeps the original brightness of the hair, so a light shade on dark hair comes out as a muted version of itself, never as blonde. Lifting dark hair needs a bleaching step the engine does not have.':
    'Bảng này không có bạch kim hay vàng bạch: phép nhuộm giữ nguyên độ sáng gốc của tóc, nên một màu sáng đánh lên tóc đen sẽ ra bản trầm của chính nó chứ không bao giờ ra vàng. Muốn nâng tóc đen lên phải có bước tẩy, và engine chưa có bước đó.',

  'Contact Lenses': 'Kính áp tròng',
  'Recolors the iris and keeps its real texture — the pupil and the catchlight are held out so neither picks up a tint':
    'Đổi màu mống mắt mà giữ nguyên vân mống thật — đồng tử và đốm bắt sáng được chừa ra nên không ăn màu',
  'The link button between the two rulers: drag one side and the other follows. The link lives in the UI — the engine only ever receives two numbers.':
    'Nút khoá giữa hai thước: kéo một bên là bên kia đi theo. Khoá sống ở UI — engine chỉ nhận hai con số.',
  'Limbal Ring': 'Vành mống mắt',
  'How DARK the ring around the edge of the iris is — its width follows the iris, so it holds at any image size. 0 reads as a flat colored disc; a real lens always has this ring':
    'Vành tối quanh mép mống mắt ĐẬM tới đâu — bề rộng đi theo mống nên đúng ở mọi cỡ ảnh. Để 0 thì mống mắt đọc ra như một đĩa màu dán; lens thật luôn có vành này',
  'Lens Color': 'Màu áp tròng',
  'Natural shades only — this is a studio portrait tab. The iris keeps its own fibres and its own gradient, so the eye still reads as an eye at 100%.':
    'Chỉ có màu tự nhiên — đây là tab ảnh chân dung studio. Mống mắt giữ nguyên vân và chuyển sáng của chính nó, nên kéo hết 100% mắt vẫn ra mắt.',

  /* Tên màu bảng TÓC (thuốc nhuộm salon) và bảng LENS. Vài tên trùng khoá với bảng son/mày ở
     trên — cố ý: tên là khoá DỊCH, không phải khoá màu, hai bảng dùng chung một tên là bình
     thường (xem ghi chú "Soft Black" phía trên). */
  'Chestnut Brown': 'Nâu hạt dẻ',
  'Dark Brown': 'Nâu đậm',
  'Ash Brown': 'Nâu tro',
  'Honey Brown': 'Nâu mật',
  Caramel: 'Caramel',
  'Olive Brown': 'Nâu ô-liu',
  'Copper Red': 'Đỏ đồng',
  'Ash Grey': 'Xám tro',
  'Blue Black': 'Đen ánh xanh',
  'Honey Amber': 'Hổ phách mật',
  'Olive Green': 'Xanh ô-liu',
  'Ocean Blue': 'Xanh biển',
  'Grey Blue': 'Xanh xám',
  'Stone Grey': 'Xám đá',

  /* ── G2 — chọn người để trang điểm riêng (dãy ảnh nhỏ đầu panel Makeup) ──────────────── */
  'Face to make up': 'Trang điểm cho ai',
  'One set of makeup for everyone in the photo': 'Một bộ trang điểm dùng cho mọi người trong ảnh',
  'Person {n} — has its own makeup': 'Người {n} — có bộ trang điểm riêng',
  'Person {n} — using the shared makeup': 'Người {n} — đang dùng bộ chung',
  'Editing person {n} only.': 'Đang chỉnh riêng người {n}.',
  'Person {n} is on the shared makeup — the first slider you move gives them their own.':
    'Người {n} đang dùng bộ chung — kéo thanh đầu tiên là họ có bộ riêng.',
  'Drop this person’s own set and put them back on the shared makeup':
    'Bỏ bộ riêng của người này, cho họ về lại bộ chung',
  'Back to shared': 'Về bộ chung',

  /* ── Reshape ───────────────────────────────────────────────────────────────────────── */
  'Head Pose': 'Tư thế đầu',
  'Up / Down': 'Ngẩng / Cúi',
  'Left / Right': 'Quay trái / phải',
  /* «Tilt» KHÔNG khai lại ở đây — nhãn một từ đó đã có ở khối «NHÃN MỘT TỪ» («Nghiêng»), và
     khoá trùng trong một object literal là lỗi biên dịch. Dưới tiêu đề nhóm «Tư thế đầu» thì
     «Nghiêng» đọc ra đúng nghĩa, y như «Nghiêng» dưới «Chân mày» là nghiêng chân mày. */
  'Face Shape': 'Dáng mặt',
  'Face Size': 'Cỡ mặt',
  'Jaw Length': 'Dài hàm',
  'Face Width': 'Rộng mặt',
  'Chin Taper': 'Thon cằm',
  'Chin Length': 'Dài cằm',
  'Chin Shape': 'Dáng cằm',
  'Double Chin': 'Cằm đôi',
  'Face Ratio': 'Tỉ lệ mặt',
  'Forehead Height': 'Cao trán',
  'Midface Length': 'Dài tầng giữa mặt',
  'Lower Face Length': 'Dài tầng dưới mặt',
  'Feature Spacing': 'Khoảng cách ngũ quan',

  /* ── Đợt 04/08/2026 — 11 hàng mới ở ba tab Chân mày · Mắt · Miệng ─────────────────────────
     BA KHOÁ ĐÃ XOÁ khỏi bảng này chứ không phải bị quên: `'Eye Distance'`, `'Mouth Position'`
     và `'mirrored to both eyes'`. Hai hàng đó nay mang nhãn `Distance` (đã tách thành cặp L/R,
     nên câu «áp gương cho cả hai mắt» thành sai chứ không chỉ thừa) và `Vertical`. Một khoá
     chết trong bảng này không gây lỗi gì — và đó đúng là vấn đề: nó nằm lại mãi, và người sau
     đọc thấy bản dịch thì tưởng hàng đó còn sống.

     `'Eyeball Size'` thì NGƯỢC LẠI: nó là khoá dịch TRƯỚC, hàng chưa có. Thanh «Cỡ mống mắt»
     nằm ở đợt 2 (chưa có `protect.IRIS_SCALES` thì nó kéo mà ảnh không đổi một pixel), nhưng
     nhãn đã chốt cùng 10 nhãn còn lại nên khai luôn ở đây — đợt 2 chỉ phải thêm một dòng bên
     `ReshapePanel.tsx`. */
  Thickness: 'Độ dày chân mày',
  'Arch Height': 'Độ cong vòm mày',
  'Eyeball Size': 'Cỡ mống mắt',
  'Inner Corner': 'Khoé mắt trong',
  'Outer Corner': 'Khoé mắt ngoài',
  'M-shaped Lips': 'Cung Cupid',
  /* «Vị trí dọc/ngang» chứ không «Dọc/Ngang» trần: hai hàng này đứng cạnh nhau trong nhóm
     Miệng, và hai nhãn một chữ cạnh nhau thì mắt đọc ra một cặp trục toạ độ chứ không ra «đây
     là chỗ dời cái miệng đi». Trùng nghĩa với `Position X`/`Position Y` của tab Nền là cố ý —
     cùng một việc thì nên đọc ra cùng một câu. */
  Vertical: 'Vị trí dọc',
  Horizontal: 'Vị trí ngang',

  'Nose Width': 'Rộng mũi',
  'Bridge Width': 'Rộng sống mũi',
  'Nose Length': 'Dài mũi',
  'Tip Size': 'Cỡ đầu mũi',
  'Tip Lift': 'Hếch đầu mũi',
  'Mouth Size': 'Cỡ miệng',
  'Mouth Width': 'Rộng miệng',
  'Upper Lip': 'Môi trên',
  'Lower Lip': 'Môi dưới',
  'Corner Lift': 'Nhấc khoé môi',
  'Moves the whole face at once — not a local control point':
    'Dịch chuyển cả khuôn mặt cùng lúc — không phải một điểm điều khiển cục bộ',
  'the inner brow anchor': 'điểm neo đầu chân mày',
  'the inner canthus': 'khoé mắt trong',
  /* Mốc quay của hàng «Nghiêng» nhóm Miệng — landmark 13, bờ môi trong ở đường giữa. Giữ chữ
     «stomion» trong ngoặc: nó là tên giải phẫu, và người tra cứu sẽ tra bằng chữ đó. */
  'the stomion': 'điểm giữa khe môi (stomion)',
  mirrored: 'áp gương hai bên',
  'up and outward': 'lên và ra ngoài',

  /* ── Vế THỨ HAI của tooltip 11 hàng mới: CHIỀU DƯƠNG ──────────────────────────────────────
     Khoá ở đây phải khớp NGUYÊN CÂU với các hằng `*_NOTE` đầu `ReshapePanel.tsx`; lệch một dấu
     phẩy là tooltip lặng lẽ ra tiếng Anh, không có gì đỏ lên. Chuỗi tới `t()` đã được ghép sẵn
     («±0.03 IPD at full travel · positive moves…») nên nó đi qua luật khuôn « · » ở đầu file:
     luật đó cắt đôi rồi dịch từng vế, và vế thứ hai chính là các khoá dưới đây. */
  'positive moves it away from the face midline': 'số dương đẩy ra xa đường giữa mặt',
  'one slider, both edges of the brow — ±0.032 IPD across the whole band':
    'một thanh, cả hai bờ chân mày — ±0.032 IPD tính trọn dải mày',
  'lifts the peak only — head and tail of the brow stay pinned at zero':
    'chỉ nhấc đỉnh vòm — đầu và đuôi mày ghim ở 0',
  'positive lengthens the eye opening': 'số dương kéo dài khe mi',
  'positive lifts the whole eye — this is the row that levels two eyes sitting at different heights':
    'số dương nhấc cả con mắt — đây là hàng để cân hai mắt lệch độ cao',
  'positive slides the mouth toward the subject left':
    'số dương trượt miệng về phía trái của người trong ảnh',
  'positive drops the corner on the subject right and lifts the one on the subject left':
    'số dương dìm khoé bên phải người và nhấc khoé bên trái người',
  'lifts the two peaks; the notch between them stays pinned, so the bow gets deeper':
    'nhấc hai đỉnh cung; chỗ khuyết giữa hai đỉnh ghim tại chỗ nên cung sâu thêm',
  '0 keeps the real face. 100 pulls fully onto the mirrored face; there is no negative side.':
    '0 là giữ nguyên mặt thật. 100 là kéo hẳn về nửa mặt gương; không có phía âm.',
  'Region X-ray': 'Soi vùng',
  'This slider has no effect on this face': 'Thanh này không tác động lên mặt này',

  /* ── Background ────────────────────────────────────────────────────────────────────── */
  'Separating subject…': 'Đang tách chủ thể…',
  'Backdrop Color': 'Màu phông',
  'Backdrop {sw}': 'Phông {sw}',
  'Remove & Replace': 'Xoá & thay nền',
  'Anything but Keep runs the matting model — a few seconds up to half a minute on the first frame of each photo, then cached':
    'Mọi lựa chọn khác "Giữ" đều chạy mô hình tách nền — từ vài giây tới nửa phút ở khung đầu của mỗi ảnh, sau đó dùng bộ nhớ đệm',
  'Background Image': 'Ảnh nền',
  'Position X': 'Vị trí ngang',
  'Position Y': 'Vị trí dọc',
  'Slides the backdrop sideways. In Cover mode this only moves within the overflow — zoom in first if nothing happens.':
    'Trượt phông sang ngang. Ở chế độ Cover chỉ trượt được trong phần tràn ra — không thấy gì thì phóng to lên trước.',
  'Edge Shift': 'Dịch mép cắt',
  'Spill Suppression': 'Khử ám màu nền',
  'Light Wrap': 'Ánh sáng viền',
  'Clean Backdrop': 'Làm sạch phông',
  'Flattens the creases of a cloth backdrop': 'Làm phẳng nếp nhăn của phông vải',
  'Unify Lighting': 'Đồng đều ánh sáng',
  'Color Banding Removal': 'Khử vệt chuyển màu',
  'Background Refinement': 'Tinh chỉnh nền',
  'Background Blur': 'Làm mờ nền',
  'Detail Brush': 'Cọ chi tiết',
  '{count} dabs': '{count} nét',
  'Brushing… drag on the photo': 'Đang tô… kéo trên ảnh',
  'Brush leftovers': 'Tô phần sót lại',
  'Brush size': 'Cỡ cọ',
  'Could not separate the subject in this photo.': 'Không tách được chủ thể trong ảnh này.',

  /* ── Crop ──────────────────────────────────────────────────────────────────────────── */
  'Person Auto Alignment': 'Tự canh theo người',
  'Subject Locate': 'Định vị chủ thể',
  'Centres the crop box on the person. Needs a crop smaller than the frame — it MOVES the box, and a full-frame box has nowhere to move to.':
    'Đưa khung cắt vào giữa người. Cần khung cắt nhỏ hơn khổ ảnh — nó DI CHUYỂN khung, mà khung full khổ thì không còn chỗ để dịch.',
  'Horizontal Eye Alignment': 'Canh ngang hai mắt',
  'Level the two eyes using the roll angle already measured on this face':
    'Canh ngang hai mắt bằng góc nghiêng đã đo sẵn trên khuôn mặt này',
  'No ratio lock — drag the crop box to any shape':
    'Không khoá tỉ lệ — kéo khung cắt thành hình bất kỳ',
  'Portrait — the tall Instagram frame': 'Dọc — khổ cao của Instagram',
  'The native frame of a full-frame sensor': 'Khổ gốc của cảm biến full-frame',
  'Portrait, native': 'Dọc, khổ gốc',
  'Vertical video': 'Video dọc',
  Orientation: 'Hướng ảnh',
  /* ── Crop · collage (03/08) — trên COLLAGE, chip tỉ lệ và nút hướng áp vào KHỔ CANVAS
     (`CollageDoc.w/h`), không vào crop ảnh; title phải nói đúng chuyện đó. Hai khoá hướng
     dùng kèm nhãn `Portrait`/`Landscape` đã có sẵn trong bảng — không khai lại. */
  'Resizes the canvas to {w}×{h}px': 'Đổi khổ canvas thành {w}×{h}px',
  'Turn the canvas upright — swap width and height':
    'Dựng canvas thẳng đứng — hoán bề ngang với bề dọc',
  'Lay the canvas on its side — swap width and height':
    'Đặt canvas nằm ngang — hoán bề ngang với bề dọc',
  'Rotate left': 'Xoay trái',
  'Rotate right': 'Xoay phải',
  'now {deg}°': 'đang {deg}°',
  'Flip horizontally': 'Lật ngang',
  'Mirror left to right': 'Lấy gương trái sang phải',
  'Flip vertically': 'Lật dọc',
  'Mirror top to bottom': 'Lấy gương trên xuống dưới',
  'Aspect Ratio': 'Tỉ lệ khung',
  'Crop rectangle': 'Khung cắt',
  'Aspect ratio': 'Tỉ lệ khung',
  'Confirm the crop and preview the result right here':
    'Chốt khung cắt và xem kết quả ngay tại đây',
  'Bring the crop box back to adjust it': 'Gọi lại khung cắt để chỉnh tiếp',
  'Apply crop': 'Áp dụng cắt',
  'Edit crop': 'Sửa khung cắt',
  'Full frame, no rotation, no flip, free ratio':
    'Full khổ, không xoay, không lật, tỉ lệ tự do',

  /* ── Thước góc (`AngleDial.tsx`) — ba chế độ ───────────────────────────────────────────
     `label` là tên nút cho trình đọc màn hình, `… angle` là tên của chính con thước bên dưới
     (hai thứ khác nhau: một cái chọn chế độ, một cái mang con số), `title` là câu rê chuột. */
  Straighten: 'Nắn thẳng',
  'Straighten angle': 'Góc nắn thẳng',
  'Vertical perspective': 'Phối cảnh dọc',
  'Vertical perspective angle': 'Góc phối cảnh dọc',
  'Horizontal perspective': 'Phối cảnh ngang',
  'Horizontal perspective angle': 'Góc phối cảnh ngang',
  'Level the horizon — rotates inside the frame':
    'Canh ngang đường chân trời — xoay bên trong khổ ảnh',
  'Pulls converging verticals upright — the tilted-up-at-a-building look':
    'Kéo thẳng những đường dọc đang chụm lại — kiểu ngửa máy chụp toà nhà',
  'Squares up a wall shot from off to one side':
    'Dựng vuông lại bức tường chụp lệch sang một bên',

  /* ── Color ─────────────────────────────────────────────────────────────────────────── */
  'White Balance': 'Cân bằng trắng',
  'Input Black': 'Đen đầu vào',
  'Input White': 'Trắng đầu vào',
  'Output Black': 'Đen đầu ra',
  'Output White': 'Trắng đầu ra',
  'Noise Reduction': 'Khử nhiễu',
  'Luminance Detail': 'Chi tiết sáng tối',
  'Color Detail': 'Chi tiết màu',
  'Highlight Priority': 'Ưu tiên vùng sáng',
  'Red Primary': 'Màu gốc đỏ',
  'Green Primary': 'Màu gốc lục',
  'Blue Primary': 'Màu gốc lam',
  'Shadow Split': 'Điểm chia vùng tối',
  'Midtone Split': 'Điểm chia trung gian',
  'Highlight Split': 'Điểm chia vùng sáng',
  'Upper midtones': 'Trung gian phía sáng',
  'Lower midtones — the strongest of the four': 'Trung gian phía tối — mạnh nhất trong bốn',
  'Shadow Tint': 'Ám màu vùng tối',
  'HSL · Color Mixer': 'HSL · Trộn màu',
  'Selective Color': 'Chọn màu riêng',

  /* ── Bốn nhãn ColorPanel TỰ VẼ (không đi qua bảng `RowDef`) ────────────────────────────
     `BandSwatches` / `ChoiceField` / `ValueSlider` của `ColorPanel.tsx` đều đã gọi `t()` sẵn
     bên trong — bốn nhãn này ra tiếng Anh CHỈ vì từ điển thiếu khoá, không phải vì chỗ render
     quên bọc. Đúng cái bẫy mà kiến trúc "khoá là câu tiếng Anh" tạo ra: không có gì gào lên
     khi thiếu, nó chỉ lặng lẽ rơi về bản gốc. */
  Band: 'Dải màu',
  Mode: 'Chế độ',
  Blending: 'Độ chồng lấn',
  Balance: 'Cân bằng',
  'How far the three masks overlap. At 0 the zones barely touch; at 100 midtones reach deep into both ends.':
    'Ba mặt nạ chồng lên nhau tới đâu. Ở 0 các vùng gần như không chạm nhau; ở 100 vùng trung gian ăn sâu vào cả hai đầu.',
  'Moves the crossover between Shadows and Highlights. Positive hands more of the frame to Highlights.':
    'Dời điểm giao giữa vùng tối và vùng sáng. Phía dương là giao thêm phần ảnh cho vùng sáng.',
  'Where this region ends. Dragging two splits together narrows the region instead of strengthening it.':
    'Vùng này kết thúc ở đâu. Kéo hai điểm chia sát lại là làm HẸP vùng chứ không phải làm mạnh nó.',
  'Green ↔ magenta, in the shadows only. Cuts off well below skin tone — it is not a second White Balance.':
    'Lục ↔ đỏ tía, CHỈ trong vùng tối. Tắt hẳn từ dưới tông da khá xa — nó không phải một cái Cân bằng trắng thứ hai.',
  'Rotates this primary ±25° around the grey axis. Neutrals stay put exactly — the matrix is row-normalised.':
    'Xoay màu gốc này ±25° quanh trục xám. Các màu trung tính đứng yên TUYỆT ĐỐI — ma trận đã chuẩn hoá theo hàng.',
  'Pushes this primary away from grey, or pulls it in':
    'Đẩy màu gốc này ra xa xám, hoặc kéo nó lại gần',
  'Color Grading': 'Phối màu',
  'Parametric Curve': 'Đường cong tham số',
  'Auto Color': 'Màu tự động',
  Reset: 'Đặt lại',
  'Curve channel': 'Kênh đường cong',
  'All three at once — brightness and contrast': 'Cả ba kênh cùng lúc — sáng và tương phản',
  'All three channels together — brightness and contrast':
    'Cả ba kênh cùng lúc — sáng và tương phản',
  'Back to the diagonal — this channel only':
    'Về đường chéo — chỉ kênh này',
  'Reset the {channel} curve': 'Đặt lại đường cong kênh {channel}',
  'Arrows nudge · Delete removes': 'Phím mũi tên dịch · Delete xoá',
  'Click to add': 'Bấm để thêm điểm',
  '{n} points': '{n} điểm',
  'In {in} · Out {out}': 'Vào {in} · Ra {out}',
  'Measures the photo and sets Temp, Tint and Exposure from it — sliders you have touched are left alone':
    'Đo ảnh rồi tự đặt Temp, Tint và Exposure — những thanh Đại ca đã vặn thì để nguyên',
  'Every wheel, plus Blending and Balance, back to default':
    'Mọi bánh xe màu, cùng Blending và Balance, về mặc định',
  'Relative scales what is already there; Absolute adds a fixed amount. Relative is the gentler of the two.':
    'Relative nhân lên cái đang có; Absolute cộng thêm một lượng cố định. Relative là bản nhẹ tay hơn.',
  'Choose .cube…': 'Chọn .cube…',
  'Cube LUT': 'Cube LUT',
  '{label} · Hue': '{label} · Sắc',
  '{label} · Saturation': '{label} · Độ bão hoà',

  /* ── LUT (B.7 — tab riêng dưới Reshape) ────────────────────────────────────────────────
     Tên các file `.cube` của kho KHÔNG dịch và không được vào bảng này: chúng là tên riêng của phim và
     của tác giả LUT ("Kodak Portra 400", "GB LUT Caramel"). Dịch tên riêng là làm mất khả năng
     tra cứu — Đại ca gõ "Portra" lên Google phải ra đúng cuộn phim ấy. */
  Looks: 'Bộ lọc màu',
  'Show all ({count})': 'Hiện tất cả ({count})',
  'Show fewer': 'Thu gọn',
  'The library has {count} .cube files in {groups} groups':
    'Kho có {count} file .cube, chia {groups} nhóm',
  /* Khoá cũ «None — original color» đã XOÁ 31/07 khuya cùng lượt B.5: hàng «Không dùng» trong
     lưới thay bằng Ô «Màu gốc» riêng nổi đầu danh sách — nhãn mới ngắn vì cả cái ô đã nói
     "đây là đường về", không cần lặp chữ "Không dùng" nữa. */
  'Original color': 'Màu gốc',
  'No LUT: the photo keeps the color the sliders above produced':
    'Không áp LUT: ảnh giữ nguyên màu do các thanh trượt phía trên tạo ra',
  Strength: 'Cường độ',
  'Dilutes the LUT against the image as it stood just before it — 100 is the look at full strength, 0 is no LUT at all. The Blackmagic-log sets (melanin) usually want 40–70 on a JPEG.':
    'Pha loãng LUT với chính tấm ảnh ngay TRƯỚC nó — 100 là look nguyên độ, 0 là không áp LUT. Bộ dựng trên log Blackmagic (melanin) trên ảnh JPEG thường vừa tay ở 40–70.',
  'Custom LUT': 'LUT riêng',
  'LUT file': 'File LUT',
  'Library: {path}': 'Kho LUT: {path}',
  /* Tên 11 nhóm trong «Show all» — đây là PHÂN LOẠI (loại phim), không phải tên riêng. */
  Seoul: 'Seoul',
  Melanin: 'Melanin',
  'Built for deep skin tones. Designed on Blackmagic log footage, so on a JPEG they land stronger than their author intended — the strength slider is the fix.':
    'Dựng riêng cho da nâu / da tối màu. Tác giả làm trên footage log của máy Blackmagic, nên áp lên JPEG chúng ăn mạnh hơn chủ đích gốc — thanh cường độ là chỗ chữa.',
  'Negative — New': 'Âm bản — bản mới',
  'Negative — Old': 'Âm bản — bản cũ',
  'Negative — Color': 'Âm bản — màu',
  'Color Slide': 'Phim đảo (slide)',
  'Black & White': 'Đen trắng',
  'Fujifilm X-Trans III': 'Fujifilm X-Trans III',
  'Print Film': 'Phim in rạp',
  'Instant — Pro': 'Chụp lấy liền — bản pro',
  'Instant — Consumer': 'Chụp lấy liền — bản phổ thông',

  /* ── Design · layer groups, free crop, engine background removal, stroke position, Color Panel
     The key is still the English sentence (the app's source language) — a missing translation
     falls back to it, so entries here only let Boss read the panel in Vietnamese. */
  Group: 'Nhóm',
  '{count} layers selected': 'Đang chọn {count} lớp',
  '{count} group(s)': '{count} nhóm',
  'Group the selected layers — they move together and can be folded away':
    'Gom các lớp đang chọn thành nhóm — kéo là cả nhóm đi theo, gấp lại được',
  'Drag to move the whole group': 'Kéo để dời cả nhóm',
  'Open the group': 'Mở nhóm',
  'Fold the group': 'Gấp nhóm',
  'Select every layer in this group': 'Chọn mọi lớp trong nhóm',
  'Ungroup (the layers stay)': 'Bỏ nhóm (lớp vẫn còn nguyên)',
  'Drag to resize the layer list': 'Kéo để nới danh sách lớp',
  'Drag to resize the layer list — double-click to reset':
    'Kéo để nới danh sách lớp — nhấp đúp về mặc định',
  'Remove background (engine)': 'Tách nền (engine)',
  'Removing the background…': 'Đang tách nền…',
  'Runs the same subject matting the Background tab uses (a few seconds to half a minute the first time)':
    'Chạy đúng bộ tách chủ thể mà tab Phông đang dùng (lần đầu mất từ vài giây tới nửa phút)',
  'The engine could not separate a subject in this image ({reason}).':
    'Engine không tách được chủ thể trong ảnh này ({reason}).',
  /* ── Design · text pill background · anchor pad · TikTok thumbnail · background-removal
     loading ─────────────────────────────────────────────────────────────────────────── */
  'Background pill': 'Nền viên nhộng',
  'Pill color': 'Màu nền',
  'Horizontal padding': 'Đệm ngang',
  'Vertical padding': 'Đệm dọc',
  'Pill opacity': 'Độ mờ nền',
  'TikTok thumbnail': 'Thumbnail TikTok',
  'Places the logo for a TikTok thumbnail — top-left under the tab bar, size S, clear of the TikTok UI':
    'Đặt logo cho thumbnail TikTok — góc trên-trái dưới thanh tab, cỡ S, né trọn UI TikTok',
  /* 02/08: hết ghim «15 giây» — matte đo 7,7–27,4 s tuỳ khổ ảnh, nói một con số là nói sai. */
  'First run on an image takes a few seconds to half a minute, depending on photo size; after that the matte is cached.':
    'Lần đầu với một ảnh mất từ vài giây tới nửa phút tuỳ khổ ảnh; sau đó matte đã cache, gần như tức thì.',
  'Free crop': 'Cắt tự do',
  'Done cropping': 'Xong cắt',
  'Reset crop': 'Bỏ cắt',
  'Restore the full image': 'Trả lại ảnh nguyên khổ',
  'Drag the edges or corners on the photo to crop this layer':
    'Kéo mép hoặc góc ngay trên ảnh để cắt lớp này',
  'Cropped to {w}% × {h}% of the original': 'Đã cắt còn {w}% × {h}% ảnh gốc',
  'Stroke position': 'Vị trí nét',
  'Curved text can only carry a centered or outside stroke.':
    'Chữ cong chỉ nhận nét chính giữa hoặc bên ngoài.',
  Inside: 'Bên trong',
  Center: 'Chính giữa',
  Outside: 'Bên ngoài',
  'Outline width': 'Độ dày nét chữ',
  'Text outline': 'Nét viền chữ',
  'Outline color': 'Màu nét chữ',
  Solid: 'Một màu',
  gradient: 'chuyển sắc',
  'Brand Blue': 'Xanh thương hiệu',
  'Brand Yellow': 'Vàng thương hiệu',
  'Gradient angle': 'Góc chuyển sắc',
  Spacing: 'Giãn cách',
  'Grid angle': 'Góc lưới',
  'Repeating watermark grid': 'Lưới watermark lặp',
  'Fine-tune size': 'Tinh chỉnh cỡ',
  'Standard size': 'Cỡ chuẩn',
  Margin: 'Lề',
  Rotation: 'Xoay',
  Blend: 'Hoà trộn',
  Curve: 'Uốn cong',
  Flip: 'Lật',
  Alignment: 'Căn lề',
  'Corner radius': 'Bo góc',
  'Border width': 'Độ dày viền',
  'Border color': 'Màu viền',
  Border: 'Viền',
  'Drop shadow': 'Đổ bóng',
  Reflection: 'Bóng nước',

  /* ── Design · Vietnamese for the older Design-tab keys ──────────────────────────────────
     The older keys of the Design tab (add layer, layer manager, per-type properties) need
     translations too, or the panel shows half English, half Vietnamese. The English source
     sentence stays the key (the app's source language). */
  'Brand Logo': 'Logo thương hiệu',
  'Upload a logo…': 'Tải logo lên…',
  'Add text': 'Thêm chữ',
  'Add an image': 'Thêm ảnh',
  'Add a shape': 'Thêm hình',
  'Add an emoji': 'Thêm emoji',
  'Apply to all photos': 'Áp cho mọi ảnh',
  'Copy this design to EVERY photo (independent copies — editing one photo changes only that photo)':
    'Chép thiết kế này sang MỌI ảnh (bản độc lập — sửa ảnh nào chỉ đổi ảnh đó)',
  'Temporarily hide the whole design': 'Tạm ẩn toàn bộ thiết kế',
  'Temporarily hide the whole design (nothing is lost)': 'Tạm ẩn toàn bộ thiết kế (không mất gì)',
  'Show the design again': 'Hiện lại thiết kế',
  "Copy this photo's design": 'Chép thiết kế của ảnh này',
  'Paste the design into this photo': 'Dán thiết kế vào ảnh này',
  'Paste the design (replaces every current layer)': 'Dán thiết kế (thay toàn bộ lớp hiện có)',
  'No design in the clipboard yet': 'Chưa có thiết kế nào trong clipboard',

  /* ── Design · file dự án .retouchdesign (02/08) ────────────────────────────────────────
     Lời lỗi của lib/projectFile.ts KHÔNG vào đây: chúng mang tên file động («x.retouchdesign
     is not…») nên không làm khoá tra được — cùng lệ message lỗi thô của engine. */
  'Save project file': 'Lưu file dự án',
  'Save this canvas as a self-contained .retouchdesign file — open it again with «Open photos» or by dropping it in':
    'Lưu canvas này thành file .retouchdesign tự đủ — mở lại bằng «Mở ảnh» hoặc kéo-thả file vào',
  'Project file saved — check your downloads folder.':
    'Đã lưu file dự án — xem trong thư mục tải về.',

  /* ── Design · F4 chép/dán style + F5 preset style (02/08) ──────────────────────────────
     «style» giữ nguyên không dịch — cùng lệ «blend»/«preset»: chữ nghề studio đã quen mồm,
     dịch thành «kiểu dáng» là bắt người dùng học lại một từ họ đã biết. */
  'Layer style': 'Style của layer',
  'Copy style': 'Chép style',
  'Paste style': 'Dán style',
  "Copy this layer's style — shadow, border, colour, blend, opacity (not content, position or size)":
    'Chép style của layer này — bóng, viền, màu, blend, độ mờ (không lấy nội dung, vị trí, cỡ)',
  'Paste the copied style onto every selected layer (Cmd/Ctrl+Z undoes)':
    'Dán style đã chép lên mọi layer đang chọn (Cmd/Ctrl+Z hoàn tác)',
  'No style copied yet — press Copy style on a layer first':
    'Chưa chép style nào — bấm «Chép style» ở một layer trước đã',
  'Preset name…': 'Tên preset…',
  'Save the current style as a named preset': 'Lưu style hiện tại thành preset có tên',
  'Save the current style as a named preset (same name overwrites, kept across sessions)':
    'Lưu style hiện tại thành preset có tên (trùng tên là đè, giữ qua các phiên)',
  'Apply style preset «{name}» to the selected layers': 'Áp preset style «{name}» cho các layer đang chọn',
  'No style presets yet — name this style and press +.':
    'Chưa có preset style nào — đặt tên cho style này rồi bấm +.',
  'No layers yet — add text, an image, a shape or an emoji above.':
    'Chưa có lớp nào — thêm chữ, ảnh, hình hoặc emoji ở trên.',
  'Open a photo to start designing.': 'Mở một ảnh để bắt đầu thiết kế.',
  /* ── Cọ vá và Nắn tay (02/08) ──────────────────────────────────────────────────────────
     ĐỢT NÀY VỪA BỎ CHỮ KHỎI 4 NÚT VÁ, nên tooltip thành manh mối DUY NHẤT để biết nút nào làm
     gì — mà tooltip lại đang tiếng Anh. Người dùng nhìn bốn cái băng dán giống hệt nhau, rê
     chuột ra một câu không đọc được. Bỏ chữ mà không dịch tooltip là làm giao diện tệ đi chứ
     không phải gọn đi.
     Riêng «Reshape by hand» còn tệ hơn: nó là chữ HIỆN TRÊN NÚT, 15 ký tự tiếng Anh nằm giữa
     tab Bóp mặt. */
  'Quick erase': 'Xoá nhanh',
  'AI erase': 'Xoá bằng AI',
  'Healing brush': 'Cọ vá theo mẫu',
  Patch: 'Vá mảng',
  /* Tooltip được GHÉP: `t(nhãn) — t(mô tả)` (PortraitPanel.tsx:643). Nên phải dịch riêng phần
     MÔ TẢ, không dịch cả câu đã ghép — bản đầu của tôi dịch câu ghép và ra tooltip nửa Việt nửa
     Anh: "Xoá nhanh — Spot Healing Brush. Brush over…". */
  'Spot Healing Brush. Brush over the flaw and the app patches it from the skin around it. Diffusion patch on a small crop — measured 0.2–4.5 ms.':
    'Quét lên khuyết điểm, app tự vá bằng vùng da xung quanh. Gần như tức thì (0,2–4,5 ms).',
  'Spot Healing Brush, generative. LaMa rebuilds what should have been there. Measured 2.1 s per stroke, plus 2.7 s the first time in a session.':
    'AI dựng lại phần đáng lẽ phải có ở đó. Khoảng 2,1 giây mỗi nét, nét đầu tiên trong phiên chậm thêm 2,7 giây.',
  'Alt+click a clean area to set the source, then brush. Texture comes from the source; brightness and colour are matched to where you brush.':
    'Giữ Alt bấm vào vùng da sạch để lấy mẫu, rồi quét. Kết cấu lấy từ mẫu; độ sáng và màu tự khớp theo chỗ đang quét.',
  'Draw around the flaw, then drag that selection onto clean skin. The region is refilled and the seam is blended away.':
    'Khoanh quanh khuyết điểm rồi kéo vùng khoanh sang chỗ da sạch. Vùng đó được lấp lại và làm mờ đường ghép.',
  /* ── Xoá vật thể nền (V4, đợt 6 — mode `nen`) — nút thứ năm của bộ heal ────────────────── */
  'Object eraser': 'Xoá vật thể nền',
  'Draw a loop around a background object — a power line, a passer-by — and AI repaints the backdrop behind it. Big areas take longer; the timer below counts the real seconds, and ⌘Z undoes it.':
    'Khoanh một vòng quanh vật thể trong phông — dây điện, người lạ — AI vẽ lại nền phía sau. Vùng to thì lâu hơn; đồng hồ bên dưới đếm giây thật, và ⌘Z rút lại được.',
  'Needs the engine build with large-area healing — this engine has not announced it.':
    'Cần bản engine có đường vá vùng lớn — engine đang chạy chưa công bố khả năng này.',
  'Draw a loop around the object — the amber region is exactly what the AI will repaint. Release to start; the timer above counts. ⌘Z, or ✕ on the stroke row, takes it back out.':
    'Khoanh một vòng quanh vật thể — vùng hổ phách chính là chỗ AI sẽ vẽ lại. Nhả chuột là bắt đầu; đồng hồ ở trên đếm. ⌘Z, hoặc ✕ trên dòng nét, rút nó ra khỏi ảnh.',
  /* Câu nói-thẳng preview↔xuất cho vùng AI vẽ lại cỡ lớn — số đo 26/08, xem PortraitPanel. */
  'On large AI-repainted areas, the exported photo can differ in fine detail and tone from this preview — the AI redraws the region at full size.':
    'Ở vùng AI vẽ lại cỡ lớn, ảnh xuất có thể khác đôi chút về chi tiết và tông so với xem trước — AI vẽ lại vùng đó ở đúng khổ gốc.',
  /* Hai câu trên LỚP VẼ (HealOverlay, nhánh lasso của nen). */
  'Draw a loop around the background object to erase it':
    'Khoanh một vòng quanh vật thể nền cần xoá',
  'Draw a loop around the object — release, and AI repaints what is inside':
    'Khoanh một vòng quanh vật thể — nhả chuột là AI vẽ lại phần bên trong',
  /* Nhãn dòng trong bảng nét — đi qua biến `t(HEAL_MODE_LABEL[mode])`, xem PortraitPanel. */
  Object: 'Vật thể',
  'Drag to resize the stroke list': 'Kéo để nới danh sách nét',
  'Drag to resize the stroke list — double-click to reset':
    'Kéo để nới danh sách nét — nhấp đúp để về mặc định',
  'Reshape by hand': 'Nắn tay',
  'Reshaping… drag on the photo': 'Đang nắn… kéo trên ảnh',
  'Free-hand reshaping. Nothing is protected — brush across an eye or a nostril and it moves. Every drag is saved as its own stroke.':
    'Nắn tay tự do. Không chừa gì cả — quét qua mắt hay cánh mũi là nó dịch theo. Mỗi lần kéo được lưu thành một nét riêng.',
  /* KHOÁ NÀY CHẾT — GIỮ LẠI LÀM BIA, xem hai khoá thay thế ở khối quét vét 02/08 cuối bảng.
     `ReshapePanel.tsx:448` viết tooltip là `${t('Reverse')} — ${t('Flips the tool: …')}`, tức
     `t()` chỉ bao giờ NHÌN THẤY từng nửa. Câu ghép ở đây không có ai đi hỏi, nên suốt từ hôm
     đặt vào tới giờ nó chưa dịch được lấy một lần. Bẫy này lặp lại y hệt ở tooltip bảy công cụ
     nắn tay (dòng 472 cùng file) — dịch câu ĐÃ GHÉP là khoá không bao giờ khớp. */
  'Double-click to rename': 'Nhấp đúp để đổi tên',

  /* ── Xoá ảnh khỏi app (02/08) ──────────────────────────────────────────────────────────
     Người soát bắt được: hộp xác nhận hiện TIẾNG ANH giữa giao diện tiếng Việt, và đó lại là
     hộp nguy hiểm nhất app — chỗ duy nhất người dùng bấm một cái là mất công đã chỉnh. Đọc
     không hiểu ở đúng chỗ đó thì hoặc họ không dám bấm, hoặc họ bấm bừa. */
  'Remove photo from the app': 'Xoá ảnh khỏi app',
  'Remove “{name}” from the app?': 'Xoá “{name}” khỏi app?',
  'It leaves the list and its edits are discarded. The original file on disk is not touched.':
    'Ảnh biến khỏi danh sách và mất phần đã chỉnh. File gốc trên đĩa vẫn còn nguyên.',
  Remove: 'Xoá',
  /* Hộp xoá ở FOOTER mang hai đường (03/08): tấm đang mở, hoặc cả lô. Bốn khoá số nhiều dưới
     đây đứng cạnh bốn khoá số ít ở trên — cùng câu, khác số lượng; ô lưới vẫn dùng bản số ít. */
  'Remove photos from the app': 'Xoá ảnh khỏi app',
  'They leave the list and their edits are discarded. The original files on disk are not touched.':
    'Ảnh biến khỏi danh sách và mất phần đã chỉnh. File gốc trên đĩa vẫn còn nguyên.',
  'Remove “{name}”': 'Xoá “{name}”',
  'Remove all photos': 'Xoá hết ảnh',
  'Remove selected': 'Xoá ảnh đang chọn',
  /* Tiêu đề caps của hộp xoá (03/08 — bản làm đẹp lần hai). Khoá viết HOA sẵn theo khuôn các
     đầu mục caps của ExportDialog («OUTPUT FOLDER»…): chuỗi caps là do NGƯỜI VIẾT chọn, không
     phải CSS `text-transform` — tiếng Việt upper-case bằng CSS dễ hỏng dấu ở vài font. */
  'REMOVE FROM THE APP': 'XOÁ KHỎI APP',
  /* 03/08 — ô đánh dấu chọn trên từng ô ảnh (dải phim + lưới thư viện). `Select {name}` KHÔNG
     khai lại: khối tab Design bên dưới đã có đúng khoá đó, và một object literal hai khoá trùng
     thì khoá SAU thắng — khai lại ở đây là lặng lẽ giành quyền dịch của chỗ kia. */
  'Deselect {name}': 'Bỏ chọn {name}',
  '{n} selected': 'đang chọn {n}',
  'Clear selection': 'Bỏ chọn hết',

  /* ── Thanh cọ kiểu Apple Pencil (01/08) ────────────────────────────────────────────────
     Sáu khoá đầu là của thanh cọ mới; phần còn lại là NỢ CÓ TRƯỚC — lứa chuỗi cũ của cụm vẽ
     trong panel Thiết kế chưa từng có bản Việt, và giờ chúng đứng ngay cạnh thanh cọ nên cái
     nửa Anh nửa Việt lộ hẳn ra: «Cỡ · Độ mờ đục · Edge softness». `barLabel()` bên
     `DesignOverlay` có bản dự phòng, nhưng dự phòng chỉ cứu được chuỗi do chính nó viết —
     mấy chuỗi cũ này đi thẳng qua `t()`. Vào từ điển là từ điển tự thắng, không phải sửa mã. */
  'Edge softness': 'Độ mềm biên',
  'Add a custom brush': 'Thêm một cọ tự đặt',
  /* «Delete» CỐ Ý KHÔNG vào đây. Nó là một từ dùng chung, mà nghĩa cần ở thanh cọ lại rất hẹp
     («Xoá cọ», không phải «Xoá»). Đưa vào từ điển là mọi chỗ khác trong app gọi `t('Delete')`
     về sau sẽ ra «Xoá cọ» — một quả mìn không ai nhìn thấy lúc gài. Chỗ đó dùng bản dự phòng
     của `barLabel()`, đúng việc bản dự phòng sinh ra để làm. */
  'Drawing — click to stop': 'Đang vẽ — bấm để dừng',
  'Hold Alt to flip brush ↔ eraser for one stroke · hold Shift for a straight line · Cmd/Ctrl+Z undoes a stroke':
    'Giữ Alt để đổi cọ ↔ tẩy cho một nét · giữ Shift để vẽ đường thẳng · Cmd/Ctrl+Z hoàn tác một nét',
  'Leave the brush — dragging on the photo moves layers again':
    'Rời cọ — kéo trên ảnh trở lại thành dời lớp',
  'Enter the brush — dragging on the photo paints on this layer':
    'Cầm cọ — kéo trên ảnh sẽ vẽ lên lớp này',
  'Brush color': 'Màu mực',
  'Brush opacity': 'Độ mờ đục',
  'Strokes: {count}': 'Số nét: {count}',
  /* Khoá «DEMO scaffold…» đã XOÁ 31/07 khuya — Đại ca confirm tab Design, banner gỡ khỏi UI. */
  Properties: 'Thuộc tính',
  'Select {name}': 'Chọn {name}',
  'Select layer {name} — Cmd or Shift-click adds it to the selection':
    'Chọn lớp {name} — Cmd hoặc Shift-click để cộng vào vùng chọn',
  'Drag to reorder layers': 'Kéo để đổi bậc lớp',
  'Hide the layer': 'Ẩn lớp',
  'Show the layer': 'Hiện lớp',
  'Lock the layer': 'Khoá lớp',
  'Lock the layer (cannot be dragged on the photo)': 'Khoá lớp (không kéo được trên ảnh)',
  'Unlock the layer': 'Mở khoá lớp',
  'Clip to the layer below': 'Cắt theo lớp dưới',
  'Clip to the layer below — this layer only shows inside the shape of the layer under it':
    'Cắt theo lớp dưới — lớp này chỉ hiện bên trong hình của lớp nằm dưới nó',
  'Release the clipping mask': 'Gỡ mặt nạ cắt',
  'Distribute horizontally': 'Chia đều ngang',
  'Distribute vertically': 'Chia đều dọc',
  'Needs 3 or more layers — Cmd/Shift-click in the list to select several; with fewer selected it spreads every visible layer':
    'Cần từ 3 lớp — Cmd/Shift-click trong danh sách để chọn nhiều; chọn ít hơn thì chia đều mọi lớp đang hiện',
  'relative to the photo frame': 'so với khung ảnh',
  'Hide the logo': 'Ẩn logo',
  'Show the logo': 'Hiện logo',
  'Delete the logo': 'Xoá logo',
  '{id} = {pct}% of the short edge': '{id} = {pct}% cạnh ngắn',
  'Anchor {name}': 'Neo {name}',
  watermark: 'watermark',
  /* Text */
  'Text content': 'Nội dung chữ',
  'Your headline': 'Tiêu đề của bạn',
  Font: 'Phông chữ',
  'Font size': 'Cỡ chữ',
  'The size is measured on a 720-line frame and scales with the exported resolution.':
    'Cỡ được tính trên khung cao 720 dòng và tự tăng theo độ phân giải file xuất.',
  'Line height': 'Giãn dòng',
  'Letter spacing': 'Giãn chữ',
  Style: 'Kiểu chữ',
  Bold: 'Đậm',
  Italic: 'Nghiêng',
  Underline: 'Gạch dưới',
  Strikethrough: 'Gạch ngang',
  UPPERCASE: 'VIẾT HOA',
  lowercase: 'viết thường',
  'Title Case': 'Hoa Đầu Từ',
  'Align left': 'Căn trái',
  'Align center': 'Căn giữa',
  'Align right': 'Căn phải',
  'Text color': 'Màu chữ',
  straight: 'thẳng',
  /* Shape · Emoji */
  'Fill color': 'Màu tô',
  'Line color': 'Màu nét',
  'Line width': 'Độ dày nét',
  'Emoji group': 'Nhóm emoji',
  Emoji: 'Emoji',
  'Change the shape — the layer keeps its position and colors':
    'Đổi hình — lớp giữ nguyên vị trí và màu',
  'Change the emoji — the layer keeps its position and size':
    'Đổi emoji — lớp giữ nguyên vị trí và cỡ',
  /* Hiệu ứng */
  'Offset X': 'Lệch X',
  'Offset Y': 'Lệch Y',
  Blur: 'Độ nhoè',
  'Shadow color': 'Màu bóng',
  'Shadow opacity': 'Độ đậm bóng',
  /* F9 Outer glow (02/08) — «quầng sáng» chứ không «phát sáng»: nó là một vầng quanh mép,
     không phải cả layer tự sáng lên. */
  'Outer glow': 'Quầng sáng',
  'Glow color': 'Màu quầng',
  'Glow size': 'Độ nở',
  'Glow opacity': 'Độ đậm quầng',
  'Reflection size': 'Cỡ bóng nước',
  'Reflection opacity': 'Độ đậm bóng nước',
  Gap: 'Khoảng hở',

  /* ── Design ────────────────────────────────────────────────────────────────────────── */
  'Layer Manager': 'Quản lý lớp',
  Layers: 'Lớp',
  'Add layer': 'Thêm lớp',
  'Delete layer': 'Xoá lớp',
  'Move up': 'Đưa lên trên',
  'Move down': 'Đưa xuống dưới',
  Opacity: 'Độ mờ đục',
  'Blend mode': 'Chế độ hoà trộn',
  Text: 'Chữ',
  Shape: 'Hình',
  Image: 'Ảnh',
  Logo: 'Logo',

  /* ── NHÃN MỘT TỪ CỦA BẢNG THAM SỐ ──────────────────────────────────────────────────────
     Đây là phần đông nhất và cũng là phần Đại ca nhìn nhiều nhất: tên từng thanh trượt. Chúng
     đến từ bảng `RowDef` của các panel và đi qua `translateGroupDef`.

     R / G / B / RGB KHÔNG dịch — chúng là tên kênh, không phải chữ. Dịch chúng là làm hỏng thứ
     duy nhất người sửa ảnh nào cũng đọc được, ở mọi phần mềm, mọi thứ tiếng. */
  Amount: 'Cường độ',
  Radius: 'Bán kính',
  Detail: 'Chi tiết',
  Masking: 'Che vùng phẳng',
  Luminance: 'Sáng tối',
  Color: 'Màu',
  Size: 'Cỡ',
  Width: 'Rộng',
  Height: 'Cao',
  Type: 'Kiểu',
  Channel: 'Kênh',
  Surface: 'Bề mặt',
  Texture: 'Kết cấu',
  Clarity: 'Độ trong',
  Glossiness: 'Độ bóng',
  Temperature: 'Nhiệt màu',
  Temp: 'Nhiệt màu',
  Tint: 'Sắc ám',
  Exposure: 'Phơi sáng',
  /**
   * «Cân sáng cục bộ» — CHỮ EM CHỌN, CHƯA ĐỐI CHIẾU BẢN TIẾNG VIỆT CỦA APPLE. Không dám khai đây
   * là chữ Apple dùng trong Photos tiếng Việt, vì em không kiểm chứng được.
   *
   * Vì sao không lấy chữ nào nghe "sang" hơn:
   *   · «Độ rực» ĐÃ LÀ Vibrance (ngay dưới đây). Hai hàng cùng tên trong một tab là hai hàng
   *     người dùng phải kéo thử mới biết cái nào ra cái nào.
   *   · «Độ rạng» thì đúng nghĩa gốc của chữ brilliance, nhưng nằm cạnh «Độ rực» chỉ khác một
   *     con chữ — đọc lướt trong danh sách 13 hàng là nhầm.
   *   · «Độ trong» ĐÃ LÀ Clarity, «Khử mờ sương» đã là Dehaze.
   * Nên chọn chữ nói VIỆC NÓ LÀM: nó cân lại độ sáng THEO TỪNG VÙNG (bán kính đo được 6–10% cạnh
   * dài) — nâng chỗ tối, ghì chỗ sáng. Chính chữ «cục bộ» là thứ phân biệt nó với Vùng sáng /
   * Vùng tối nằm ngay hai hàng dưới, vốn kéo cả ảnh theo một đường cong.
   */
  Brilliance: 'Cân sáng cục bộ',
  'Opens up dark areas and reins in bright ones by region, not by one global curve — detail comes back at both ends without flattening the photo':
    'Mở vùng tối và ghì vùng sáng THEO TỪNG VÙNG, không phải một đường cong cho cả ảnh — chi tiết về lại ở cả hai đầu mà ảnh không bị bẹt',
  Contrast: 'Tương phản',
  Highlights: 'Vùng sáng',
  Shadows: 'Vùng tối',
  Whites: 'Điểm trắng',
  Blacks: 'Điểm đen',
  White: 'Trắng',
  Black: 'Đen',
  Dehaze: 'Khử mờ sương',
  Hue: 'Sắc màu',
  /* «Độ gamma» chứ không để trần chữ «Gamma»: bản thân con chữ gamma là thuật ngữ phải giữ (nó
     là tên một phép luỹ thừa, đổi chữ là đổi nghĩa), nhưng thêm «Độ» ở trước là đủ để hàng này
     đọc thành một nhãn tiếng Việt thay vì một mẩu tiếng Anh sót lại. Tooltip của nó đã dịch đầy
     đủ ngay bên dưới. */
  Gamma: 'Độ gamma',
  Midpoint: 'Điểm giữa',
  Roundness: 'Độ tròn',
  Feather: 'Độ loe mép',
  Roughness: 'Độ thô hạt',
  Midtones: 'Trung gian',
  Lights: 'Trung gian sáng',
  Darks: 'Trung gian tối',
  Neutrals: 'Trung tính',
  Reds: 'Đỏ',
  Yellows: 'Vàng',
  Greens: 'Lục',
  Cyans: 'Lam ngọc',
  Blues: 'Lam',
  Magentas: 'Đỏ tía',
  Red: 'Đỏ',
  Orange: 'Cam',
  Yellow: 'Vàng',
  Green: 'Lục',
  Aqua: 'Lam ngọc',
  Blue: 'Lam',
  Purple: 'Tím',
  Magenta: 'Đỏ tía',
  Cyan: 'Lam ngọc',
  Relative: 'Tương đối',
  Absolute: 'Tuyệt đối',
  Global: 'Toàn ảnh',
  Film: 'Phim',
  Digital: 'Số',
  Mono: 'Đơn sắc',
  Background: 'Nền',
  /* 12/09 — khoá `Keep` KHÔNG còn khai ở đây: nhà của nó nay là `i18n.hub.ts` («Giữ lại»), và
     `check:i18n:vacham` cấm khai hai nơi. Ba người dùng CÙNG NGHĨA («giữ lại cái này») nên vẫn
     chia nhau một bản dịch: hàng chọn nền (`BackgroundPanel`), chip lọc cull của dải phim
     (`Filmstrip.filterFace`) và nút giữ model của Config Hub (`ModelCard`). Khoá `Kept` («Đã
     giữ») là một chữ KHÁC — nó là trạng thái đã xong, không phải nút. */
  Gradient: 'Chuyển sắc',
  File: 'File',
  Fit: 'Vừa khung',
  Fill: 'Lấp đầy',
  Cover: 'Phủ kín',
  Contain: 'Lọt trong',
  Stretch: 'Kéo giãn',
  Free: 'Tự do',
  Square: 'Vuông',
  Landscape: 'Ngang',
  Widescreen: 'Màn ảnh rộng',
  Acne: 'Mụn',
  Freckles: 'Tàn nhang',
  Female: 'Nữ',
  Male: 'Nam',
  Child: 'Trẻ em',
  Matte: 'Lì',
  /* «Satin» là một trong ba chất da (Lì · Lụa · Căng mọng) — bản trước để nguyên chữ Anh và
     Đại ca bắt được. «Lụa» là chữ ngành làm đẹp VN dùng cho đúng cái ánh mượt nửa-lì này, và nó
     giữ được nhịp một-từ của hai chất bên cạnh. */
  Satin: 'Lụa',
  Dewy: 'Căng mọng',
  Face: 'Mặt',
  Temple: 'Thái dương',
  Cheekbones: 'Gò má',
  Jaw: 'Hàm',
  'V-Shape': 'Dáng V',
  Chin: 'Cằm',
  Symmetry: 'Đối xứng',
  Symmetrize: 'Cân đối hoá',
  Eyebrows: 'Chân mày',
  'Eye Symmetry': 'Cân đối hai mắt',
  'Brow Length': 'Độ dài chân mày',
  'Length along the brow axis; keeps its centre and thickness.': 'Chỉnh độ dài theo trục chân mày, giữ tâm và độ dày.',
  'Balances the two eyelids while keeping iris shape. Reduced on turned faces.': 'Cân đối hai mí mắt, giữ hình mống mắt. Giảm tác động khi mặt quay nghiêng.',
  Eyes: 'Mắt',
  Nose: 'Mũi',
  Mouth: 'Miệng',
  Tilt: 'Nghiêng',
  /* THESE TWO LABELS ARE ADDED DESPITE AN OLD WARNING — recorded here with numbers. The warning:
     «this table is FLAT, so adding them would change the labels of rows used in other groups».
     Re-measured: `grep -rn "'Distance'\|'Position'" src/` outside this file = **0 hits** — no row
     in the seven panels uses exactly those two strings, so no label changes. (`Position X` /
     `Position Y` of the Background tab are DIFFERENT KEYS, looked up exactly, so untouched.)
     The claim that came with it — «four short labels have NO translation and show English» —
     contradicts this file: `Size`/`Width`/`Height`/`Tilt` are all translated just above. Leaving
     these two lines out would not «keep behaviour»; it would be a visible regression: the
     `brow_height` row, which reads «Cao», would read «Position» — an English word between «Độ dày
     chân mày» and «Nghiêng». */
  Distance: 'Khoảng cách',
  Position: 'Vị trí',

  /* ── Tên NHÓM tham số (tiêu đề gập/mở) ─────────────────────────────────────────────── */
  Tone: 'Tông',
  Presence: 'Độ hiện',
  /* «Levels» là tiêu đề nhóm, và nó ĐỨNG CẠNH «Curves → Đường cong», «Sharpening → Làm nét»,
     «Vignette → Tối góc». Để nguyên chữ Anh giữa hàng đó là lệch giọng chứ không phải giữ thuật
     ngữ. Nhóm này đặt điểm đen / điểm trắng / gamma trên thang 0..255 ⇒ «Mức sáng». */
  Levels: 'Mức sáng',
  Profile: 'Hồ sơ màu',
  Sharpening: 'Làm nét',
  Grain: 'Hạt phim',
  Vignette: 'Tối góc',
  Cleanup: 'Làm sạch',
  Edge: 'Mép cắt',
  Curves: 'Đường cong',
  Calibration: 'Hiệu chuẩn',

  /* ── Câu giải thích dài của bảng tham số (tooltip `title`) ─────────────────────────── */
  'Everything at or below this input level is crushed to pure black':
    'Mọi pixel ở mức này trở xuống bị ép về đen tuyền',
  'Everything at or above this input level is blown to pure white':
    'Mọi pixel ở mức này trở lên bị đẩy về trắng tinh',
  'Midtone pivot. Above 1.00 lifts the midtones, below 1.00 deepens them.':
    'Trục xoay vùng trung gian. Trên 1.00 là nâng trung gian lên, dưới 1.00 là dìm xuống.',
  'The darkest value the image is allowed to reach — lift it for a matte black':
    'Mức tối nhất mà ảnh được phép chạm tới — nâng lên để có sắc đen lì',
  'The brightest value the image is allowed to reach': 'Mức sáng nhất mà ảnh được phép chạm tới',
  'Strength. Runs on the lightness channel only, so it cannot produce coloured fringes.':
    'Cường độ. Chỉ chạy trên kênh sáng, nên không thể sinh viền màu.',
  'Width of the edge halo, as a fraction of the long edge — not pixels. 1.0 is one pixel at 1600px and scales up on export.':
    'Bề rộng quầng viền, tính theo TỈ LỆ cạnh dài chứ không phải pixel. 1.0 là một pixel ở khổ 1600px và giãn theo khi xuất.',
  'How much of the finest texture gets through. Low keeps only the large edges; high lets everything through, noise included.':
    'Bao nhiêu phần kết cấu mịn nhất lọt qua. Thấp là chỉ giữ cạnh lớn; cao là cho qua tất, kể cả nhiễu.',
  'Hides FLAT areas from sharpening. The single most important knob for portraits — without it, skin gets sharpened into grit.':
    'Giấu vùng PHẲNG khỏi bộ làm nét. Núm quan trọng nhất với ảnh chân dung — thiếu nó là da bị làm nét thành sạn.',
  'Flattens brightness noise while keeping edges. Runs BEFORE blemish detection, so grain is never mistaken for acne.':
    'San phẳng nhiễu sáng-tối mà vẫn giữ cạnh. Chạy TRƯỚC bước dò khuyết điểm, nên hạt nhiễu không bao giờ bị nhận nhầm là mụn.',
  'How much real texture survives. At 100 almost nothing is flattened.':
    'Bao nhiêu phần kết cấu thật còn sống. Ở 100 thì gần như không có gì bị san phẳng.',
  'Colour noise is the cheapest to remove and the worst to keep — the eye barely resolves fine colour detail, so this can go hard without costing anything':
    'Nhiễu MÀU là loại rẻ nhất để bỏ và tệ nhất để giữ — mắt gần như không phân giải nổi chi tiết màu mịn, nên có thể kéo mạnh mà không mất gì',
  'Keeps genuine colour edges from bleeding into each other':
    'Giữ cho các cạnh màu thật không lem vào nhau',
  'Three genuinely different textures, not three strengths of one':
    'Ba kết cấu KHÁC HẲN nhau, không phải ba mức mạnh yếu của cùng một thứ',
  'Film grain peaks in the midtones and fades at both ends, the way real emulsion behaves':
    'Hạt phim đậm nhất ở vùng trung gian và nhạt dần về hai đầu, đúng như nhũ phim thật',
  'Scales with the image, so grain looks the same size at fit-to-window whether you are viewing the 1600px proxy or the full export':
    'Giãn theo khổ ảnh, nên ở chế độ vừa khung hạt trông cùng cỡ dù đang xem bản proxy 1600px hay bản xuất đầy đủ',
  'Contrast of individual grains — soft and creamy, or hard and gritty':
    'Tương phản của từng hạt — mềm mượt, hay đanh và sạn',
  'Negative darkens the corners, positive lightens them. Positive is deliberately weaker — past 1.0 highlights burn out for good.':
    'Âm là tối bốn góc, dương là sáng bốn góc. Phía dương CỐ Ý yếu hơn — quá 1.0 là vùng sáng cháy vĩnh viễn.',
  'How far out the effect starts. At 0 it reaches all the way to the centre.':
    'Hiệu ứng bắt đầu từ đâu tính ra ngoài. Ở 0 thì nó với tới tận tâm ảnh.',
  'Negative follows the shape of the crop; positive pulls towards a circle. Exactly 0 is a true ellipse.':
    'Âm là bám theo dáng khung cắt; dương là kéo về hình tròn. Đúng 0 là một hình elip chuẩn.',
  'Width of the transition. Never reaches a hard edge — a hard edge on a smooth gradient is the most visible flaw a photo can have.':
    'Bề rộng vùng chuyển. Không bao giờ thành một mép cứng — một mép cứng trên nền chuyển mượt là khuyết điểm dễ thấy nhất của một tấm ảnh.',
  'Spares bright areas from being pulled down, so the darkening reads as less light reaching the corner rather than as a grey film over the picture':
    'Chừa vùng sáng ra, để cái tối góc đọc thành "ít sáng tới góc" chứ không thành một màng xám phủ lên ảnh',
  'Skin tones live here — the band almost every portrait edit goes through':
    'Tông da nằm ở đây — dải mà gần như mọi chỉnh sửa chân dung đều đi qua',
  'The other half of skin, and most warm light': 'Nửa còn lại của da, và phần lớn ánh sáng ấm',
  'Shifts only the pixels inside this band towards a neighbouring hue':
    'Chỉ đẩy những pixel nằm trong dải này về phía một sắc màu lân cận',
  'Colour strength of this band alone': 'Độ đậm màu của riêng dải này',
  'Brightness of this band alone — the safest of the three on skin':
    'Độ sáng của riêng dải này — an toàn nhất trong ba thứ khi đụng vào da',
  'Skin sits mostly in Reds and Yellows': 'Da nằm chủ yếu ở dải Đỏ và Vàng',
  'HSL cannot reach this — it has no hue to select by':
    'HSL không với tới được chỗ này — nó không có sắc màu nào để chọn',
  'Everything that is not clearly a colour. Where a global cast is fixed.':
    'Mọi thứ không rõ là màu gì. Đây là chỗ sửa một sắc ám phủ toàn ảnh.',
  'Negative removes cyan, which is the same as adding red':
    'Âm là bớt lam ngọc, cũng chính là thêm đỏ',
  'Negative removes magenta, which is the same as adding green':
    'Âm là bớt đỏ tía, cũng chính là thêm lục',
  'Negative removes yellow, which is the same as adding blue':
    'Âm là bớt vàng, cũng chính là thêm lam',
  'How dark this band prints — a pure multiply, so it does not shift hue':
    'Dải này in ra đậm tới đâu — phép nhân thuần, nên không làm lệch sắc màu',
  'Only the dark end. Mask reaches 1 at pure black and 0 at the crossover.':
    'Chỉ đầu tối. Mặt nạ bằng 1 ở đen tuyền và bằng 0 ở điểm giao.',
  'Peaks at the crossover point and falls to 0 at both ends — this is where skin lives.':
    'Mạnh nhất ở điểm giao và về 0 ở cả hai đầu — đây là chỗ da nằm.',
  'Only the bright end. The mirror image of Shadows.':
    'Chỉ đầu sáng. Ảnh gương của vùng tối.',
  'Every pixel equally, no mask. Three zone wheels set to the same hue do NOT add up to this.':
    'Mọi pixel như nhau, không mặt nạ. Ba bánh xe vùng cùng đặt một sắc KHÔNG cộng lại thành cái này.',
  'The top region. Weakest of the four, and that is geometry: the white point is pinned, so it has the least room to move.':
    'Vùng trên cùng. Yếu nhất trong bốn, và đó là hình học: điểm trắng bị ghim, nên nó còn ít chỗ để dịch nhất.',
  'The bottom region. Pinned at the black point, same as Highlights at the top.':
    'Vùng dưới cùng. Bị ghim ở điểm đen, y như vùng sáng bị ghim ở trên.',
  'Negative eats into the subject, taking the last sliver of the old backdrop with it. Positive grows outward.':
    'Âm là ăn vào chủ thể, kéo theo vệt nền cũ cuối cùng. Dương là nở ra ngoài.',
  'Softens the cut without moving it. Needed when the new backdrop is much sharper or blurrier than the old one.':
    'Làm mềm đường cắt mà không dịch nó. Cần khi phông mới nét hơn hoặc mờ hơn hẳn phông cũ.',
  'Removes the old backdrop colour bleeding into hair, by solving the blend equation backwards rather than desaturating':
    'Gỡ màu phông cũ lem vào tóc, bằng cách GIẢI NGƯỢC phương trình hoà trộn chứ không phải giảm bão hoà',
  'Lets light from the NEW backdrop spill onto the edge of the subject, the way it does in a real room. A bright backdrop wraps strongly, a dark one barely at all — because a dark backdrop has no light to give.':
    'Cho ánh sáng của phông MỚI hắt lên viền chủ thể, đúng như trong một căn phòng thật. Phông sáng thì hắt mạnh, phông tối thì gần như không — vì phông tối không có ánh sáng nào để cho.',
  'Slides the backdrop up and down — put its horizon below the subject’s shoulders without editing the file':
    'Trượt phông lên xuống — đưa đường chân trời của nó xuống dưới vai chủ thể mà không phải sửa file',
  'Extra zoom on top of the fit. Above 100 there is overflow to pan around in.':
    'Phóng thêm trên mức vừa khung. Trên 100 là có phần tràn ra để kéo qua lại.',

  /* ── Từ vặt dùng khắp nơi ──────────────────────────────────────────────────────────── */
  Undo: 'Hoàn tác',
  Redo: 'Làm lại',
  Workspace: 'Không gian làm việc',
  Rating: 'Chấm sao',
  Photos: 'Ảnh',
  Filter: 'Lọc',
  Sort: 'Sắp xếp',
  Close: 'Đóng',
  Done: 'Xong',
  Clear: 'Xoá hết',
  All: 'Tất cả',
  Linear: 'Tuyến tính',
  Quality: 'Chất lượng',
  left: 'trái',
  right: 'phải',
  estimated: 'ước tính',
  FIT: 'VỪA KHUNG',
  ORIGINAL: 'GỐC',
  SPLIT: 'CHIA ĐÔI',
  AFTER: 'SAU',
  /* ── Chế độ A/B (03/08) — nút thứ tư cạnh ba nút trên + hai chip nhãn trên khung ─────
     'A/B' dịch là chính nó: ký hiệu quen tay của dân ảnh, phiên ra chữ là dài dòng mà mất
     dạng nút. BEFORE dùng cho chip khung trái; khung phải dùng lại khoá AFTER sẵn có. */
  'A/B': 'A/B',
  BEFORE: 'TRƯỚC',
  'Side by side — before left, after right': 'Hai khung cạnh nhau — trước bên trái, sau bên phải',
  'NO FACE': 'KHÔNG CÓ MẶT',
  POLLING: 'ĐANG HỎI ĐỊNH KỲ',
  /* 'CHOOSE PHOTOS…' + 'Choose folder' đã GỠ 31/07: màn khởi động §1 thay hai nút cũ bằng
     «Choose Photos» + «Start from Blank» (khoá mới ở khối Viewer), không còn ai gọi hai khoá này. */
  'No photos yet — choose a folder to start.':
    'Chưa có ảnh nào — chọn một thư mục để bắt đầu.',

  /* ── Collage · canvas + panel (03/08) ──────────────────────────────────────────────────
     Chữ của khung xem collage (`CollageCanvas`) + section Collage trong tab Cắt (`CropPanel`).
     Khoá dùng chung ĐÃ CÓ SẴN thì không khai lại (khoá sau thắng khoá trước trong cùng một
     object literal — hai bản dịch cho một câu là hai chỗ để lệch): `Collage` `Border`
     `Border width` `Border color` `Corner radius` `Background` `Color` `Gradient` `Transparent`
     `From` `To` `Angle`. Nhãn preset bố cục (label trong `layoutCatalog`) cố ý KHÔNG dịch ở
     đợt này: bảng chọn đọc bằng GLYPH, chữ chỉ nằm trong title — thiếu thì rơi về tiếng Anh,
     đúng luật "không bao giờ hiện khoá thô". */
  /* Bốn nhóm của bảng bố cục — `LayoutPreset.group`. */
  Basic: 'Cơ bản',
  Grids: 'Lưới',
  Feature: 'Ô nhấn',
  Shapes: 'Hình cắt',
  /* Cảnh báo đổi bố cục ít ô hơn số ảnh đã rót (`tilesDropped`) — nằm trong title của nút. */
  '{n} photos will fall out': '{n} ảnh sẽ rơi ra',
  'Auto-centre faces in cells': 'Tự canh mặt vào giữa ô',
  'Saved into the document now — the centring itself arrives in a later pass':
    'Ghi vào tài liệu ngay — phần tự canh sẽ tới ở đợt sau',
  /* Chip cover/contain trên ô đang chọn — nhãn là ĐÍCH ĐẾN của cú bấm, không phải trạng thái. */
  'Whole photo': 'Thấy trọn ảnh',
  'Remove the photo from this cell': 'Bỏ ảnh khỏi ô này',
  'Drop a photo here from the filmstrip': 'Kéo ảnh từ dải phim thả vào đây',
  'Drag to move the photo in its cell · scroll to zoom · double-click to edit':
    'Kéo để dịch ảnh trong ô · lăn chuột để phóng · bấm đúp để mở ra chỉnh',
  /* Đợt sửa 03/08 chiều — ô rỗng mời hai đường vào (thả hoặc bấm chọn file), tay nắm góc để
     zoom, và một câu nói thật cho ô contain (kéo/lăn ở đó đã tắt, tooltip không được hứa). */
  'Drag & drop a photo here': 'Kéo thả ảnh vào đây',
  'or click to upload': 'hoặc bấm để tải ảnh lên',
  'Drag a corner to zoom': 'Kéo góc để phóng ảnh',
  'Whole photo is fixed — switch to Fill cell to move or zoom':
    'Thấy trọn ảnh là tư thế cố định — chuyển «Lấp đầy ô» nếu muốn kéo hay phóng',

  /* ── Blank Canvas · nút khởi động + hộp thoại New Document (§3) ─────────────────────────
     «Start from Blank» + «Blank Canvas» khai Ở ĐÂY theo thoả thuận với luồng §1 (xem chú thích
     khối «Màn khởi động §1» phía trên): chủ tính năng Blank Canvas giữ chữ để «Khung trống» đồng
     nhất từ nút tới hộp thoại. Khoá phổ thông (Size/Width/Height/White/Color/Background/Landscape/
     Square/Cancel) đã có sẵn trong bảng — chỉ thêm khoá RIÊNG của luồng này để không sinh trùng. */
  'Start from Blank': 'Tạo mới từ đầu',
  /* Tooltip của biến thể ICON (header + footer, 03/08): nút tròn không có nhãn chữ, nên
     tooltip phải nói luôn nó mở ra CÁI GÌ — «Tạo mới từ đầu» một mình không cho biết bấm vào
     sẽ được gì. */
  'Start from Blank — new canvas or collage': 'Tạo mới từ đầu — khung trống hoặc ghép ảnh',
  'Blank Canvas': 'Khung trống',
  'New Document': 'Tài liệu mới',
  Create: 'Tạo',
  Transparent: 'Trong suốt',
  Portrait: 'Đứng',
  'Feed portrait': 'Feed đứng',
  Story: 'Story',
  'Print A4': 'In A4',
  'This tool needs a photo': 'Công cụ này cần một tấm ảnh',

  /* ── Collage · tạo mới + xuất (03/08) ──────────────────────────────────────────────────
     Hộp thoại tạo collage (`CollageSetupDialog`) + hai câu của đường XUẤT collage (store
     `startExport` và hộp thoại Xuất — hai đường một câu, lệch chữ là hai lời giải thích cho
     một sự cố). Khoá dùng chung ĐÃ CÓ SẴN thì không khai lại (khoá sau thắng khoá trước):
     `Collage` `Size` `Width` `Height` `Create` `Cancel` `Close` `Feed portrait` `Square`
     `Story`, và bốn tên nhóm bố cục `Basic` `Grids` `Feature` `Shapes` của khối «Collage ·
     canvas + panel» phía trên. Nhãn từng preset bố cục theo đúng chốt của khối đó: KHÔNG dịch
     đợt này, rơi về tiếng Anh. Nhãn khổ «10×15 cm»/«20×30 cm» là số đo, không cần khoá. */
  'New Collage': 'Ghép ảnh mới',
  /* Chip khổ MẶC ĐỊNH khi thư viện có ảnh (câu 8) — «đầu tiên» là ảnh đầu thư viện, không
     phải ảnh đang mở, nên KHÔNG dùng lại khoá 'Match photo' («Bằng ảnh đang mở») của New
     Document: hai chip lấy khổ từ hai chỗ khác nhau, đội chung một chữ là nói dối một trong hai. */
  Layout: 'Bố cục',
  /* 19 tên bố cục của `lib/layoutCatalog.ts` (RT-07, 22/08) — đi qua `t(l.label)` ở
     CollageSetupDialog nên script quét t('…') tĩnh không thấy; giao diện Việt hiện toàn chữ Anh
     suốt từ 03/08. Tên ngắn vì chip trong lưới bố cục rộng ~110px. */
  'Two side by side': 'Hai ô ngang',
  'Two stacked': 'Hai ô dọc',
  'One third · two thirds': 'Một phần ba · hai phần ba',
  'Two triangles': 'Hai tam giác',
  'Slanted split': 'Chia chéo',
  'Slanted split (reverse)': 'Chia chéo (ngược)',
  'Three columns': 'Ba cột',
  'Three rows': 'Ba hàng',
  'Big top + two': 'Ô lớn trên + hai',
  'Big left + two': 'Ô lớn trái + hai',
  'Grid 2×2': 'Lưới 2×2',
  'Grid 3×2': 'Lưới 3×2',
  'Grid 3×3': 'Lưới 3×3',
  'Feature left + two': 'Ảnh chính trái + hai',
  'Feature top + three': 'Ảnh chính trên + ba',
  'Center + corners': 'Giữa + bốn góc',
  'Four triangles': 'Bốn tam giác',
  'Circle on cover': 'Vòng tròn trên bìa',
  'Circle grid 2×2': 'Lưới tròn 2×2',
  '{n} tiles': '{n} ô',
  'Fill the {n} selected photos into the tiles': 'Rót {n} ảnh đang chọn vào ô',
  /* Đường xuất — engine cũ không cờ 'collage': collage bị nhấc khỏi lô KÈM LỜI (toast ở đường
     nhanh, callout trong hộp thoại), ảnh thật vẫn xuất. */
  'This engine build cannot render collages — restart the engine on the current build. The collage was left out of this batch.':
    'Bản engine đang chạy chưa dựng được collage — khởi động lại engine bản mới. Tấm ghép bị để ngoài lô này.',
  /* Dòng số dưới ô «Khổ ảnh». Tấm ghép KHÔNG chịu luật `maxLongEdge` của ảnh thường (engine cố
     ý không `_fit_export` cho collage), nên nó phải tự nói khổ file của mình — nếu không, chọn
     «Chất lượng gốc» mà dòng trên hiện «2560 px» là hộp thoại nói một đằng file ra một nẻo.
     Giọng MÔ TẢ, không doạ: chỉ là số đo, không phải cảnh báo. */
  'Collage: {w}×{h} px': 'Tấm ghép: {w}×{h} px',
  '{n} collages · largest {w}×{h} px': '{n} tấm ghép · lớn nhất {w}×{h} px',
  'For a collage, the canvas grows until no tile has to be downsampled.':
    'Với tấm ghép, khung lớn lên vừa đủ để không ô nào bị giảm mẫu.',
  /* ── Canvas «Tạo mới từ đầu» trong lô xuất (07/08) — soi gương đúng bộ khoá collage ở trên:
     engine cũ không cờ 'canvas' thì tài liệu bị nhấc khỏi lô KÈM LỜI, và dòng số dưới ô «Khổ
     ảnh» phải tự nói khổ file của canvas (nó xuất ở đúng spec w×h, không chịu `maxLongEdge`). */
  'This engine build cannot render canvas documents — restart the engine on the current build. The canvas was left out of this batch.':
    'Bản engine đang chạy chưa dựng được tài liệu canvas — khởi động lại engine bản mới. Tài liệu canvas bị để ngoài lô này.',
  'Nothing was exported — this batch only had canvases or collages that are still empty, or that this engine build cannot render.':
    'Không xuất gì cả — lô này chỉ có những canvas/tấm ghép còn rỗng, hoặc engine đang chạy chưa dựng được chúng.',
  'Canvas: {w}×{h} px': 'Canvas: {w}×{h} px',
  '{n} canvases · largest {w}×{h} px': '{n} canvas · lớn nhất {w}×{h} px',

  /* ── Export (tiếp) ─────────────────────────────────────────────────────────────────── */
  EXPORT: 'XUẤT',
  EXPORTING: 'ĐANG XUẤT',
  CANCELLED: 'ĐÃ HUỶ',
  Export: 'Xuất ảnh',
  Exporting: 'Đang xuất ảnh',
  /* Ô "Hậu tố tên file" đã nhường chỗ cho KHUÔN TÊN FILE (H4). Giữ khoá cũ: nó không tốn gì và
     `sizeLine`/tooltip nào còn nhắc tới hậu tố vẫn dịch được. */
  'Filename template': 'Khuôn tên file',
  /* ── Export · TIFF 16-bit + JPEG 4:4:4 (vùng E engine 22/08 — chuỗi mới của ExportDialog.tsx,
     gộp từ /tmp/i18n-ENAPP.json vì i18n.ts chỉ một tay giữ) ──────────────────────────────── */
  '16-bit lossless for print and retouching, very large files': '16-bit không mất, cho in ấn và chỉnh tiếp — file rất nặng',
  '16-bit LZW with sRGB profile — for print labs and further editing. Transparent photos are still written as PNG.':
    'TIFF 16-bit nén LZW kèm profile sRGB — cho lab in và chỉnh tiếp. Ảnh trong suốt vẫn ghi PNG.',
  'Color detail': 'Chi tiết màu',
  Auto: 'Tự động',
  '4:2:0 — color halved, about 25% smaller files.': '4:2:0 — kênh màu thu một nửa, file nhẹ hơn khoảng 25%.',
  '4:4:4 — full color, print quality.': '4:4:4 — giữ trọn màu, chất lượng in.',
  'Auto — 4:4:4 at quality 90 and above, 4:2:0 below.': 'Tự động — 4:4:4 khi chất lượng từ 90, 4:2:0 dưới mức đó.',
  'JPEG 4:4:4 — print quality': 'JPEG 4:4:4 — chất lượng in',
  'This engine cannot write 16-bit TIFF — exporting as JPEG instead.': 'Engine này chưa ghi được TIFF 16-bit — xuất JPEG thay.',
  /* ── Hộp thoại New Document · nhóm khổ dựng sẵn (H1) ───────────────────────────────── */
  Social: 'Mạng xã hội',
  'Print · 300 DPI': 'Khổ in · 300 DPI',
  'ID photo · 300 DPI': 'Ảnh thẻ · 300 DPI',
  Yours: 'Của bạn',
  'Facebook cover': 'Bìa Facebook',
  'Web banner': 'Banner web',
  /* `Print A4` đã có khoá ở phần New Document bên dưới — không khai lại (khoá sau thắng khoá
     trước trong cùng một object literal, và hai bản dịch cho một câu là hai chỗ để lệch). */
  'Save this size': 'Lưu khổ này',
  'Delete this size': 'Xoá khổ này',
  /* Tooltip ô DPI (H1) — hiện khi đơn vị là mm/inch; "px/mm/in/DPI" là ký hiệu đo, không dịch. */
  'DPI decides how many pixels one mm or inch becomes — 300 is the photo-lab standard.':
    'DPI quyết định một mm hay inch thành bao nhiêu pixel — 300 là chuẩn lab ảnh.',
  'Insert {token}': 'Chèn {token}',
  'Customer name': 'Tên khách',
  '…and {n} more': '…và {n} ảnh nữa',
  'Save this template': 'Lưu khuôn này',
  'Delete this template': 'Xoá khuôn này',
  /* Rào khuôn tên chỉ còn cho ENGINE CŨ — không có cờ 'outName' ở /health.features; engine mới
     đọc tên riêng từng ảnh nên mọi khuôn đều hợp lệ. Giọng warn, không phải error: khuôn của
     người dùng không sai, engine chỉ chưa được khởi động lại. Hai khoá error dài cũ đã GỠ 03/08. */
  'This engine build only adds a suffix after the original name, so the template must start with {name} and cannot use {seq}. Restarting the engine on the current build lifts this.':
    'Bản engine đang chạy chỉ thêm được hậu tố sau tên gốc, nên khuôn phải mở đầu bằng {name} và không dùng {seq}. Khởi động lại engine bản mới là hết giới hạn này.',
  'Back to {name}_retouched': 'Về khuôn {name}_retouched',

  'Open folder': 'Mở thư mục',
  'Retry the {n} unfinished': 'Chạy lại {n} ảnh còn dở',
  'Exported {n} photo · {size}': 'Đã xuất {n} ảnh · {size}',
  'Exported {n} photos · {size}': 'Đã xuất {n} ảnh · {size}',
  'The job stopped after {done} of {total}.': 'Tác vụ dừng sau {done}/{total} ảnh.',
  'Cancelled after {done} of {total}. The photos already written are complete and were left in place.':
    'Đã huỷ sau {done}/{total} ảnh. Những ảnh đã ghi đều hoàn chỉnh và được giữ nguyên.',
  /* Hai câu THOÁT HIỂM của lô xuất (03/08 tối). Chúng chỉ hiện khi app không xác nhận nổi trạng
     thái thật của job — nên phải nói ĐÚNG hai điều người dùng cần: chuyện gì đã xảy ra, và ảnh
     đã ghi có còn không. Xem `ExportDialog.stop()` / `useStore.cancelExport()`. */
  'The engine no longer knows about this job — it was most likely restarted. Whatever had already been written is still on disk.':
    'Engine không còn biết tác vụ này — nhiều khả năng nó vừa khởi động lại. Những ảnh đã ghi vẫn nằm nguyên trên đĩa.',
  'Could not reach the engine to confirm the cancel. Anything already written was left on disk.':
    'Không hỏi được engine để xác nhận lệnh huỷ. Những ảnh đã ghi vẫn được giữ nguyên trên đĩa.',
  /* X2 phía hộp thoại (07/08) — bản VI phải TRÙNG TỪNG CHỮ với câu `failLostContact` trong
     `useStore.startExport`: hai nút xuất, một sự cố, một lời giải thích. */
  'Lost contact with the engine — the job may still be running. Check the engine, then try again.':
    'Mất liên lạc với engine — job có thể vẫn đang chạy. Kiểm tra engine rồi thử lại.',
  /* X3 phía hộp thoại (07/08): một ảnh hỏng không giết lô nữa — engine kê từng ảnh bị bỏ qua
     kèm câu lỗi tiếng Việt mộc của chính nó (hiện NGUYÊN VĂN, không dịch lại). */
  'These photos were skipped — the rest of the batch was exported:':
    'Những ảnh này bị bỏ qua — phần còn lại của lô vẫn được xuất:',
  'Retry the {n} skipped': 'Thử lại {n} ảnh bị bỏ qua',
  'No photos in this batch. Select photos in the filmstrip, or edit one first.':
    'Lô này chưa có ảnh nào. Chọn ảnh ở dải phim, hoặc chỉnh một ảnh trước.',
  /* Ước tính thời gian nay tính theo megapixel THẬT của lô (0.18–0.76 s/MP, quy từ các bản đo
     trên ảnh demo 44.8 MP — xem `SECONDS_PER_MP_*` ở ExportDialog). Bốn khoá «8–34 giây» /
     «8–16 giây» đã GỠ 03/08: một con số đo trên ảnh demo là một lời doạ với lô ảnh 12 MP của
     người khác, và một ước tính sai dạy người dùng bỏ qua mọi ước tính về sau. */
  'Rendering at full resolution — the app is still running.':
    'Đang dựng ở độ phân giải đầy đủ — app vẫn đang chạy.',

  /* ── Design lúc XUẤT (đợt 31/07 — chữa "ảnh xuất không có design") ──────────────────────
     Hai công tắc trong hộp thoại Xuất + mọi câu app phải nói khi đường design không đi được.
     Cả cụm này tồn tại vì một lý do: app KHÔNG được xuất ra ảnh thiếu logo trong im lặng. */
  'Image size': 'Khổ ảnh',
  Medium: 'Vừa',
  Large: 'Lớn',
  'Full quality': 'Chất lượng gốc',
  'Original resolution': 'Giữ nguyên khổ ảnh gốc',
  'original resolution': 'khổ gốc',
  photo: 'ảnh',
  /* Callout «Chất lượng gốc» nói bằng số THẬT của lô (avgMp + estimateBytes), giọng trung tính
     — khoá cũ hardcode «44.8 MP / 9.3 MB» của ảnh demo như một lời cảnh báo đỏ cho MỌI lô, kể
     cả lô 12 MP; đã GỠ 03/08. Thiếu meta thì dùng câu chung, không bịa số. */
  'The design layer is built at the original size as well.':
    'Lớp design cũng được dựng ở đúng khổ gốc.',
  'Include design': 'Kèm design',
  'Fast export': 'Xuất nhanh',
  'Processes straight at the export size — measured 10–20× faster. Differences stay below what the eye can see; Full quality always uses the original path.':
    'Xử lý thẳng ở khổ xuất — đo được nhanh 10–20 lần. Khác biệt nằm dưới ngưỡng mắt thấy; Khổ gốc luôn đi đường đầy đủ như cũ.',
  'Every photo in this batch has design layers': 'Mọi ảnh trong lô đều có lớp design',
  '{n} of {total} photos have design layers': '{n}/{total} ảnh có lớp design',
  'This engine does not have the design route yet — it is running Python from before the design export landed. Nothing was exported.':
    'Engine đang chạy chưa có đường ghép design — nó đang chạy bản Python trước khi đường xuất design vào. KHÔNG có ảnh nào được xuất.',
  'Restart the engine to load it, or turn "Include design" off to export clean photos.':
    'Khởi động lại engine để nạp, hoặc tắt «Kèm design» để xuất bản sạch.',
  'Export without design': 'Xuất bản sạch (không design)',
  'These photos will be exported without their design layer:':
    'Những ảnh này sẽ xuất mà KHÔNG có lớp design:',
  'Building design layer {done}/{total}…': 'Đang dựng lớp design {done}/{total}…',
  'Building design…': 'Đang dựng design…', // câu thường như ba nhãn kia của nút chân hộp Xuất (R-14)
  'Stopping. The worker only checks between photos, so the one being written now will still finish and be saved.':
    'Đang dừng. Tiến trình chỉ kiểm cờ huỷ GIỮA hai ảnh, nên ảnh đang ghi vẫn chạy nốt và được lưu.',
  'Some photos use a transparent background. Those will be written as PNG regardless — JPEG cannot carry transparency.':
    'Một số ảnh dùng nền trong suốt. Những ảnh đó vẫn sẽ được ghi thành PNG — JPEG không mang được kênh trong suốt.',

  /* ── Câu dài của Background / Crop / Curve ─────────────────────────────────────────── */
  'Runs once per photo, then it is instant. A few seconds to half a minute, depending on photo size.':
    'Chỉ chạy một lần cho mỗi ảnh, sau đó là tức thì. Từ vài giây tới nửa phút tuỳ khổ ảnh.',
  'Second pass after the cutout: brush over edges and gaps where a sliver of old background survived. The engine re-checks the brushed area against the real backdrop and erases only what matches it — the subject is safe even if you brush across it. Undo removes a whole stroke.':
    'Lượt hai sau khi tách nền: rà cọ lên mép và khe còn sót một vệt nền cũ. Engine đối chiếu vùng vừa rà với phông thật và chỉ xoá đúng phần khớp — quét lấn vào chủ thể vẫn an toàn. Undo lùi trọn một nét.',
  'Remove every brush stroke': 'Xoá toàn bộ nét cọ',
  'Pick a file to replace the background. Until then the original backdrop is kept.':
    'Chọn một file để thay nền. Chưa chọn thì phông gốc được giữ nguyên.',
  'The subject is cut out with a real alpha channel on export. Choose PNG as the export format — JPEG cannot carry transparency. The preview below still shows the original backdrop, because a preview frame has no alpha channel to show it in.':
    'Khi xuất, chủ thể được tách bằng kênh alpha thật. Hãy chọn định dạng PNG — JPEG không mang được kênh trong suốt. Khung xem trước vẫn hiện phông gốc, vì một khung xem trước không có kênh alpha để hiện.',
  'Quarter turn anticlockwise — no resampling, so no loss of detail':
    'Xoay một phần tư ngược chiều kim đồng hồ — không lấy mẫu lại, nên không mất chi tiết',
  'Quarter turn clockwise — no resampling, so no loss of detail':
    'Xoay một phần tư theo chiều kim đồng hồ — không lấy mẫu lại, nên không mất chi tiết',
  'Reset crop & rotate': 'Đặt lại cắt & xoay',
  'The {channel} channel alone — this is where colour casts are put in and taken out':
    'Riêng kênh {channel} — đây là chỗ thêm vào và gỡ ra một sắc ám',
  'Tone curve, {channel} channel, {n} points. Click to add a point, drag to move, double-click to remove.':
    'Đường cong tông, kênh {channel}, {n} điểm. Bấm để thêm điểm, kéo để dịch, double-click để xoá.',

  /* ── Bộ chọn màu · bánh xe màu · thước góc · histogram ─────────────────────────────── */
  Angle: 'Góc',
  'Angle mode': 'Chế độ góc',
  From: 'Từ',
  To: 'Đến',
  Spread: 'Độ loe',
  Before: 'Trước',
  Avg: 'TB',
  'Studio backdrops': 'Phông studio',
  'Gradient spread': 'Độ loe chuyển sắc',
  'Tone distribution of the current image': 'Phân bố tông của ảnh đang mở',
  /* Ba trạng thái của biểu đồ khi CHƯA vẽ được. Chúng nằm trong một biểu thức ba ngôi chứ không
     phải một thuộc tính, nên đợt rà i18n trước trượt qua cả ba. */
  'No image open': 'Chưa mở ảnh nào',
  'Reading pixels…': 'Đang đọc pixel…',
  'Cannot read this image': 'Không đọc được ảnh này',
  /* Câu rê chuột MẶC ĐỊNH của `RulerStrip` — chỉ hiện ở những thước mà người gọi không truyền
     `title` riêng. */
  'Drag sideways — flick for momentum. Double-click returns to default.':
    'Kéo ngang — hất tay để nó trôi tiếp. Nhấp đúp để về mặc định.',
  'Hue, 0 to 360 degrees': 'Sắc màu, 0 đến 360 độ',
  'Hue in degrees, wraps at 360': 'Sắc màu tính bằng độ, quay vòng ở 360',
  'Saturation, 0 to 100': 'Độ bão hoà, 0 đến 100',
  'Brightness, 0 to 100': 'Độ sáng, 0 đến 100',
  'Left–right is saturation, up–down is brightness':
    'Trái–phải là độ bão hoà, trên–dưới là độ sáng',
  'Type 3 or 6 hex digits, with or without the #':
    'Gõ 3 hoặc 6 ký tự hex, có hay không có dấu # đều được',
  'Hue, saturation and luminance back to default': 'Đưa sắc, bão hoà và độ sáng về mặc định',
  'Hue° · Saturation · Luminance': 'Sắc° · Bão hoà · Độ sáng',
  'Angle is hue, distance from the centre is saturation. Double-click to return to the centre.':
    'Góc là sắc màu, khoảng cách tới tâm là độ bão hoà. Double-click để về tâm.',
  'Lifts or drops this zone on its own — additive, so it can lift pure black':
    'Nâng hoặc dìm riêng vùng này — phép cộng, nên nó nâng được cả đen tuyền',
  'Drag to set the direction the gradient runs. Hold shift to snap to 15°.':
    'Kéo để đặt hướng chuyển sắc. Giữ Shift để bắt nấc 15°.',
  'Degrees. 0 runs left to right, 90 runs top to bottom.':
    'Độ. 0 là chạy từ trái sang phải, 90 là từ trên xuống dưới.',
  'Below 100 the falloff is tighter and both ends saturate; above 100 it is gentler than the frame':
    'Dưới 100 thì chuyển gấp hơn và hai đầu bị bão hoà; trên 100 thì mềm hơn khổ ảnh',
  'Drag the scale — the marker stays put. Double-click to level.':
    'Kéo cái thước — vạch dấu đứng yên. Double-click để về ngang bằng.',

  /* ── Lớp phủ khuôn mặt ─────────────────────────────────────────────────────────────── */
  CONTOURS: 'ĐƯỜNG VIỀN',
  DETECTION: 'NHẬN DIỆN',
  'CONTROL POINTS': 'ĐIỂM ĐIỀU KHIỂN',
  /* Nhãn mười lớp phủ — bảng gốc ở `FaceOverlay.tsx` (file đang bị workflow khác khoá, nên ở
     đây chỉ DỊCH, không sửa bảng). `hint` của chúng vốn đã là tiếng Việt nên không có mặt. */
  'Face boundary': 'Đường bao khuôn mặt',
  'Visible skin boundary': 'Biên da nhìn thấy',
  Hairline: 'Chân tóc',
  'Face frame (skin-aware)': 'Khung mặt (bám da)',
  'Mesh 478': 'Lưới 478',
  'Key frame — skeleton (160)': 'Khung điểm chính — bộ xương (160)',
  'Key frame — part mesh': 'Khung điểm chính — lưới bộ phận',
  'Face regions (30)': 'Vùng khuôn mặt (30)',
  Tesselation: 'Lưới tam giác',
  'Bounding box': 'Hộp bao',
  Segmentation: 'Tách nền',
  'Moving points': 'Điểm đang dời',
  'Support points': 'Điểm giữ hình',
  'Anchor ring': 'Vòng neo',
  /* Lứa nhãn lớp phủ THÊM SAU đợt dịch đầu — bảng gốc vẫn ở `FaceOverlay.tsx`, vẫn do luồng
     khác giữ, nên ở đây CHỈ dịch. Chúng hiện ra ở «CHÚ GIẢI LỚP PHỦ» và ở hàng nút bật/tắt lớp
     (`OverlayControls.tsx` render `t(def.label)`), tức là chữ Đại ca nhìn thấy thật. */
  'Key skeleton': 'Bộ xương điểm chính',
  'Key points (160)': 'Điểm chính (160)',
  'Key part mesh': 'Lưới bộ phận điểm chính',
  'Iris (no-deform)': 'Mống mắt (không bóp)',
  'Segmentation · hair': 'Tách nền · tóc',
  'Segmentation · body': 'Tách nền · thân',
  Moving: 'Đang dời',
  Support: 'Giữ hình',
  Anchor: 'Neo',
  'Slider reach': 'Tầm với của thanh',
  'Points in reach': 'Điểm trong tầm với',
  'Dead slider': 'Thanh không tác dụng',
  /* Ba nhãn NỬA ANH NỬA VIỆT trong bảng đó — dịch nốt chữ «Region» để một hàng không đọc thành
     hai thứ tiếng. */
  'Region — khung': 'Vùng — khung',
  'Region — bộ phận': 'Vùng — bộ phận',
  'Region — vùng da': 'Vùng — vùng da',
  'Anatomical oval': 'Oval giải phẫu',
  '478 mesh points': '478 điểm lưới',
  'Feature contours (FACEMESH)': 'Viền ngũ quan (FACEMESH)',
  OVERLAY: 'LỚP PHỦ',
  'no data yet': 'chưa có dữ liệu',

  /* ══════════════════════════════════════════════════════════════════════════════════════════
     QUÉT VÉT 02/08 — mở lần lượt chín tab ở chế độ tiếng Việt rồi gom mọi chữ hiện trên màn hình
     ══════════════════════════════════════════════════════════════════════════════════════════
     CÁCH TÌM RA, ghi lại để lần sau khỏi mò: chạy `t()` ngược. Rút mọi chuỗi đi qua `t(...)`
     trong `app/src` (kể cả `label`/`title`/`hint` khai trong bảng `RowDef` — `Group.tsx` dịch
     chúng lúc render) rồi trừ đi danh sách khoá của bảng này. Đọc bằng mắt trên màn hình chỉ bắt
     được chữ ĐANG hiện; cách này bắt cả những câu chỉ hiện khi rê chuột hay khi bật một chế độ.
     Ra 172 chuỗi chưa có bản Việt, khối dưới đây phủ những chuỗi thật sự hiện ra cho người dùng.

     BỐN THỨ CỐ Ý KHÔNG DỊCH, đừng ai "sửa nốt" chúng:
       · Tên LUT và tên phim (Fuji Superia 400, Kodak Portra…) — tên riêng của sản phẩm.
       · Tên font (Helvetica Neue, Futura…) — dịch là không tra ra font trong máy nữa.
       · JPG · PNG · RGB · Hex · 2560 px — ký hiệu, không phải chữ.
       · «Cut» / «Retouch» trên header — tên hai không gian làm việc, tức tên riêng.

     BA THỨ NẰM NGOÀI TẦM CỦA BẢNG NÀY (chuỗi KHÔNG đi qua `t()`, phải sửa ở file nguồn — đã
     ghi vào báo cáo): hai ô «Linear / Radial» + tooltip của bộ chọn chuyển sắc
     (`ColorPickerPopover.tsx`), ba nhãn bánh xe màu ghép bằng template literal
     (`ColorWheel.tsx`), sáu nhãn tay nắm khung cắt (`CropOverlay.tsx`).
     ══════════════════════════════════════════════════════════════════════════════════════════ */

  /* ── Chỉnh nền · năm ô chọn nền ────────────────────────────────────────────────────────
     «Cutout» là câu tiếng Anh MỚI, thay cho «None». Lý do đầy đủ ở đầu `BackgroundPanel.tsx`:
     'None' còn được ba chỗ khác dùng đúng nghĩa "chưa chọn", mà ở đây nó lại có nghĩa "cắt rời
     chủ thể, nền thành trong suốt" — hai nghĩa không thể chung một bản dịch. */
  Cutout: 'Bỏ nền',
  'Leave the backdrop that was there when the photo was taken':
    'Để nguyên tấm phông đã có sẵn lúc chụp',
  'One flat colour behind the subject': 'Một màu phẳng phía sau người',
  'Two colours fading into each other behind the subject':
    'Hai màu loang dần vào nhau phía sau người',
  'A photo of your own behind the subject': 'Lấy một tấm ảnh của bạn làm phông phía sau người',
  'No backdrop at all — the subject is cut out and everything behind it becomes transparent. Export as PNG to keep it that way':
    'Không có phông nào cả — người được cắt rời, toàn bộ phía sau thành trong suốt. Phải xuất ra PNG mới giữ được như thế',

  /* ── Chỉnh nền · nhóm xoá phông (bốn thanh này chưa từng có bản Việt) ────────────────── */
  'Depth Falloff': 'Mờ theo xa gần',
  'Background Grain': 'Hạt nền',
  'Bokeh Shape': 'Dạng bokeh',
  'Highlight Bloom': 'Loé vùng sáng',
  'Opens the aperture behind the subject. The subject stays sharp — the engine cuts it out at hair level first, then blurs only what is behind. Runs AFTER a replacement, so it blurs the NEW backdrop too. The lower half of this slider is deliberately gentle: half the travel covers a third of the maximum radius, so the settings you actually use in a studio get most of the steps.':
    'Mở khẩu phía sau người. Người vẫn nét — app cắt rời tới từng sợi tóc trước, rồi mới làm mờ phần sau lưng. Chạy SAU khi thay nền, nên nó làm mờ cả tấm phông MỚI. Nửa dưới thanh này cố ý đi chậm: nửa đường đầu chỉ chạy được một phần ba độ mờ tối đa, để những mức hay dùng trong studio có nhiều nấc chỉnh nhất.',
  'How much the blur follows real distance. At 0 everything behind the subject blurs by the same amount — the look of a blur layer pasted on. At 100 the engine reads a depth map of the scene and gives a wall right behind the shoulder less blur than a tree ten metres back, the way a lens does. Costs one depth pass per photo (about a quarter of a second), then it is cached. Falls back to even blur if the depth model is missing.':
    'Độ mờ bám theo khoảng cách thật đến đâu. Ở 0, mọi thứ sau lưng người mờ đều như nhau — trông đúng kiểu dán một lớp mờ lên. Ở 100, app đọc bản đồ chiều sâu của cảnh: bức tường ngay sau vai mờ ít hơn cái cây cách mười mét, giống hệt ống kính thật. Tốn một lượt đo chiều sâu cho mỗi ảnh (khoảng một phần tư giây) rồi nhớ lại. Thiếu mô hình chiều sâu thì tự quay về mờ đều.',
  'Puts grain back into the part that was blurred. Blur wipes the backdrop perfectly clean while skin and clothing keep their grain, and that mismatch is the loudest composite giveaway there is — louder than an edge, because an edge can be blamed on the lighting. The default of 15 was measured, not picked: on five studio frames it lands the grain right on what those photos already had. Shot at high ISO? Push it up. 100 is about 6/255, just past the noisiest a studio frame gets.':
    'Trả hạt lại cho phần vừa bị làm mờ. Làm mờ khiến phông sạch bong trong khi da và áo vẫn còn hạt — chênh nhau chỗ đó là dấu "ảnh ghép" lộ nhất, lộ hơn cả đường viền, vì đường viền còn đổ cho ánh sáng được. Mức mặc định 15 là đo ra chứ không phải chọn bừa: trên năm khung studio, nó đặt hạt đúng bằng hạt vốn có của chính mấy tấm đó. Chụp ISO cao thì kéo lên. 100 là khoảng 6/255, vừa quá mức nhiễu nhất mà một khung studio có.',
  'Left is a soft gaussian falloff, right is a round aperture disc. Only tells them apart on bright points — fairy lights, sun through leaves. A studio backdrop has none, so 0 is the cheap and honest default.':
    'Bên trái là vệt mờ toả mềm, bên phải là đĩa tròn của lá khẩu. Chỉ phân biệt được ở những chấm sáng — đèn nháy, nắng lọt qua tán lá. Phông studio không có chấm nào như thế, nên để 0 vừa rẻ vừa đúng.',
  'How much a small bright spot keeps its brightness as it spreads. Plain averaging dilutes it to grey; a real lens adds up light instead.':
    'Một chấm sáng nhỏ giữ được bao nhiêu độ sáng khi nó loang ra. Lấy trung bình thường thì chấm sáng nhạt thành xám; ống kính thật thì cộng dồn ánh sáng.',
  /* «Slides the backdrop up and down…» KHÔNG có ở đây: nó đã nằm sẵn trong khối Background phía
     trên. Máy quét của tôi báo thiếu vì trong mã nguồn câu đó viết dấu nháy bằng escape
     `’` — chuỗi rút ra bằng regex khác chuỗi lúc chạy đúng một ký tự. Ghi lại để người sau
     đọc kết quả quét đừng tin tuyệt đối: khoá nào có `\uXXXX` thì phải đối chiếu lại bằng tay. */

  /* ── Chân dung · cụm cọ vá (nhóm này hiện ra ngay khi mở tab, chưa có chữ Việt nào) ──── */
  Healing: 'Cọ vá',
  Strokes: 'Danh sách nét',
  '{count} strokes': '{count} nét',
  'Working… {t}': 'Đang chạy… {t}',
  'Source at {x}%, {y}%': 'Lấy mẫu ở {x}%, {y}%',
  'No source yet — Alt+click a clean area on the photo':
    'Chưa lấy mẫu — giữ Alt và bấm vào một vùng da sạch trên ảnh',
  'Forget this source and pick another': 'Bỏ mẫu này để lấy mẫu khác',
  'Draw a closed shape around the flaw, then drag inside it onto clean skin. Esc clears the shape.':
    'Khoanh kín quanh khuyết điểm, rồi kéo từ bên trong vùng khoanh sang chỗ da sạch. Bấm Esc để xoá vùng khoanh.',
  'Remove every healing stroke': 'Xoá sạch mọi nét vá',
  /* Ba khoá dưới dùng chung cho cả danh sách nét vá lẫn danh sách nét nắn tay. */
  'Turn this stroke off': 'Tắt nét này',
  'Turn this stroke back on': 'Bật lại nét này',
  'Delete this stroke': 'Xoá hẳn nét này',

  /* ── Bóp mặt · bảy công cụ nắn tay + bốn núm cọ ──────────────────────────────────────────
     TÊN VÀ MÔ TẢ ĐỂ RIÊNG, KHÔNG GỘP. `ReshapePanel.tsx:472` dựng tooltip bằng
     `${t(m.label)} — ${t(m.title)}`, nên `t()` chỉ nhìn thấy từng nửa; một khoá viết sẵn cả câu
     ghép thì không bao giờ có ai đi hỏi tới. Đây đúng là cái bẫy đã làm hỏng khoá
     «Reverse — Flips the tool…» ở khối «Cọ vá và Nắn tay» phía trên. */
  Reverse: 'Đảo chiều',
  'Flips the tool: Push smears backwards, Bloat shrinks, Twirl spins the other way. Does nothing to Smooth or Erase':
    'Lật ngược công cụ: Đẩy thì miết ngược lại, Phồng thành xẹp, Xoáy quay chiều kia. Không ảnh hưởng Làm mượt và Tẩy',
  Push: 'Đẩy',
  'Smears the image along the drag, like a finger on clay. Holding still does nothing — there is no drag to follow':
    'Miết ảnh theo hướng kéo, như miết ngón tay trên đất sét. Giữ yên thì không xảy ra gì — không có cú kéo nào để bám theo',
  Bloat: 'Phồng',
  'Swells the brush area outward from its centre': 'Nở vùng cọ ra ngoài, tính từ tâm cọ',
  Pucker: 'Xẹp',
  'Draws the brush area inward — the exact opposite of Bloat':
    'Hút vùng cọ vào trong — ngược hẳn với Phồng',
  'Twirl CW': 'Xoáy phải',
  'Spins the brush area clockwise': 'Quay vùng cọ theo chiều kim đồng hồ',
  'Twirl CCW': 'Xoáy trái',
  'Spins the brush area counter-clockwise': 'Quay vùng cọ ngược chiều kim đồng hồ',
  Smooth: 'Làm mượt',
  'Evens out reshaping you already made — it relaxes the warp, it does not blur the photo. Only affects strokes drawn before it':
    'San đều phần đã nắn — nó nới lỏng phép bóp chứ KHÔNG làm mờ ảnh. Chỉ tác động lên những nét vẽ trước nó',
  Erase: 'Tẩy',
  'Takes the brush area back to unwarped, with a soft edge. Only undoes hand strokes drawn before it, never the sliders':
    'Đưa vùng cọ về nguyên trạng chưa bóp, biên mềm. Chỉ gỡ được những nét tay vẽ trước nó, không bao giờ đụng tới các thanh trượt',
  Flow: 'Nhịp ra',
  'Hand strokes': 'Nét nắn tay',
  stamps: 'dấu',
  'Every hand stroke is listed below the sliders': 'Mọi nét nắn tay đều được liệt kê dưới các thanh trượt',
  'Remove every hand-reshape stroke': 'Xoá sạch mọi nét nắn tay',
  'Brush radius as a percentage of the long edge — so a preset gives the same result on a 1600px preview and a 45MP export':
    'Bán kính cọ tính theo phần trăm cạnh dài — nhờ vậy một preset cho ra cùng một kết quả trên bản xem trước 1600px và bản xuất 45MP',
  'How hard one stamp pushes. Direction lives in the tool and in Reverse, not in this number':
    'Một dấu đẩy mạnh tới đâu. Chiều nằm ở công cụ và ở nút Đảo chiều, không nằm ở con số này',
  'Push follows the drag, so holding still adds nothing. Flow applies to the other six tools':
    'Đẩy đi theo cú kéo, nên giữ yên thì không cộng thêm gì. Nhịp ra chỉ áp cho sáu công cụ còn lại',
  'Stamps released per second while you hold the button still — 100 is 20 per second. Keep holding and the effect keeps building':
    'Số dấu nhả ra mỗi giây khi giữ yên nút chuột — 100 là 20 dấu một giây. Càng giữ lâu hiệu ứng càng chồng dày',
  'Gap between two stamps along the drag, in brush radii. Above 1.00 the stamps stop touching and the stroke turns lumpy — Smooth is the cure':
    'Khoảng cách giữa hai dấu dọc theo cú kéo, tính bằng bán kính cọ. Trên 1.00 thì các dấu rời nhau ra và nét trở nên lổn nhổn — chữa bằng Làm mượt',

  /* ── Thiết kế · bảy ô màu còn sót trong bảng màu ────────────────────────────────────────
     `DesignColorList.tsx` gọi `t(c.name)` — tên màu ĐI QUA từ điển hẳn hoi, chỉ là bảng 19 màu
     mới dịch được 12. Hệ quả trên màn hình là một bảng màu nửa Việt nửa Anh: «Đỏ tươi · Cam san
     hô · Cream · Amber · Teal». Máy quét chuỗi của tôi KHÔNG bắt được lứa này (nó tìm
     `t('chuỗi')` và các khoá `label:`, còn ở đây tên nằm ở trường `name:` rồi mới truyền vào
     `t()` dưới dạng biến) — chỉ có mắt nhìn màn hình mới thấy. Ghi lại để lần sau quét cả hai
     đường: đọc mã VÀ đọc màn hình, thiếu đường nào cũng lọt. */
  Cream: 'Kem',
  Amber: 'Vàng hổ phách',
  'Leaf Green': 'Xanh lá',
  Teal: 'Xanh mòng két',
  'Sky Blue': 'Xanh da trời',
  'Deep Blue': 'Xanh thẫm',
  Navy: 'Xanh navy',

  /* ── Trang điểm · thẻ tính năng chưa làm ────────────────────────────────────────────────
     Hai khoá này là NHÃN CỦA MỘT CHỖ CÒN TRỐNG, không phải một nút chạy được. Vẫn phải dịch:
     người dùng đọc không hiểu thì không phân biệt được "tính năng chưa làm" với "nút bị hỏng". */

  /* ── Bộ lọc màu (LUT) ──────────────────────────────────────────────────────────────────── */
  'Drag to resize the look list': 'Kéo để nới danh sách bộ lọc',
  'Drag to resize the look list — double-click to reset':
    'Kéo để nới danh sách bộ lọc — nhấp đúp để về mặc định',

  /* ── Thiết kế · KHO TÀI NGUYÊN. Cả cụm này chưa có một chữ Việt nào: tiêu đề, hai nút thêm,
     câu hướng dẫn khi kho rỗng — người dùng mở tab Thiết kế ra là gặp ngay một mảng tiếng Anh
     nằm giữa phần còn lại đã Việt hoá. ──────────────────────────────────────────────────── */
  'Asset library': 'Kho tài nguyên',
  'Open the asset library': 'Mở kho tài nguyên',
  'Fold the asset library away': 'Thu gọn kho tài nguyên',
  'Add image…': 'Thêm ảnh…',
  'Add logo…': 'Thêm logo…',
  'Add selected layer': 'Thêm lớp đang chọn',
  'Save the selected layer in the library': 'Cất lớp đang chọn vào kho',
  'Select a layer first': 'Chọn một lớp trước đã',
  'Only text, image and logo layers go into the library':
    'Chỉ lớp chữ, lớp ảnh và lớp logo mới cất vào kho được',
  'The library stores the PATH to the original file, never a copy — drop files here to add them.':
    'Kho chỉ giữ ĐƯỜNG DẪN tới file gốc, không bao giờ giữ bản sao — thả file vào đây là thêm được.',
  'The library is empty — add a logo, an image or the selected text layer to reuse it on other photos.':
    'Kho đang rỗng — thêm một logo, một tấm ảnh hoặc lớp chữ đang chọn để dùng lại cho những ảnh khác.',
  'Search by name or tag': 'Tìm theo tên hoặc thẻ',
  'Show every asset': 'Hiện tất cả',
  'Nothing matches that filter.': 'Không có mục nào khớp bộ lọc.',
  '{tag} — {count} in the library. Picking several tags narrows down.':
    '{tag} — có {count} mục trong kho. Chọn nhiều thẻ thì lọc hẹp lại.',
  'Edit tags': 'Sửa thẻ',
  'Tags, separated by commas': 'Các thẻ, cách nhau bằng dấu phẩy',
  'Add «{name}» to this photo': 'Đặt «{name}» lên ảnh này',
  'Remove from the library': 'Bỏ khỏi kho',
  'Remove from the library (the file on disk is not touched)':
    'Bỏ khỏi kho (file trên đĩa không bị đụng tới)',
  'This entry stays in the library until you delete it — nothing is removed for you.':
    'Mục này nằm trong kho tới khi bạn tự xoá — app không tự dọn giúp.',
  'Drop a PNG, JPG, WEBP or SVG file': 'Thả vào một file PNG, JPG, WEBP hoặc SVG',
  'Click to switch between Image and Logo': 'Bấm để đổi qua lại giữa Ảnh và Logo',
  'File not found — it was renamed, moved or deleted':
    'Không tìm thấy file — nó đã bị đổi tên, dời chỗ hoặc xoá',
  'The file is not at that path any more — locate it first':
    'File không còn ở đường dẫn đó nữa — chỉ lại chỗ của nó trước đã',
  'Cannot reach the engine to read this file': 'Không gọi được engine để đọc file này',
  'Could not check this file — the engine did not answer. The file may well be fine.':
    'Chưa kiểm được file này — engine không trả lời. Rất có thể file vẫn tốt.',
  'Locate the file…': 'Chỉ lại chỗ file…',
  'Check again': 'Kiểm lại',
  'This dev build can only read a 512px JPEG copy through the engine — no transparency, not export sharpness. The desktop build reads the original file.':
    'Bản chạy thử này chỉ đọc được một bản sao JPEG 512px qua engine — không có trong suốt, không đủ nét để xuất. Bản cài trên máy thì đọc thẳng file gốc.',

  /* ── Thiết kế · lớp vẽ tay ─────────────────────────────────────────────────────────────── */
  Paint: 'Lớp vẽ',
  Draw: 'Vẽ',
  'Add a paint layer and start drawing': 'Thêm một lớp vẽ rồi bắt đầu vẽ',
  'Add a blank paint layer and switch to the brush': 'Thêm một lớp vẽ trống và chuyển sang cọ',
  'Rename layer': 'Đổi tên lớp',
  'Add a custom brush — a copy of the pen you are holding':
    'Thêm một cọ tự đặt — bản sao của cây bút đang cầm',
  'Delete this brush': 'Xoá cọ này',
  'Delete this brush — the built-in pens cannot be deleted':
    'Xoá cọ này — mấy cây bút dựng sẵn thì không xoá được',
  'Erase every stroke on this layer — the layer itself stays':
    'Xoá sạch mọi nét trên lớp này — bản thân lớp vẫn còn',
  'A paint layer cannot be a clipping base (brush strokes have no fill) — move this layer above a shape, image or text layer':
    'Lớp vẽ không làm nền cắt được (nét cọ không có phần đặc ruột) — dời lớp này lên trên một lớp hình, lớp ảnh hoặc lớp chữ',
  /* Hai từ dưới ghép vào câu ngay sau: `t('This layer is {state} …', { state: t('locked') })`. */
  locked: 'đang khoá',
  hidden: 'đang ẩn',
  'This layer is {state} — nothing will be drawn until you change that':
    'Lớp này {state} — chưa gỡ ra thì vẽ gì cũng không hiện',
  'This paint layer is locked — unlock it to draw': 'Lớp vẽ này đang khoá — mở khoá rồi mới vẽ được',
  'This paint layer is hidden — show it to draw': 'Lớp vẽ này đang ẩn — cho hiện lại rồi mới vẽ được',

  /* ── Thiết kế · sáu nút căn lớp theo khung ảnh ───────────────────────────────────────── */
  'Align to the left edge': 'Căn sát mép trái',
  'Center horizontally': 'Căn giữa theo chiều ngang',
  'Align to the right edge': 'Căn sát mép phải',
  'Align to the top edge': 'Căn sát mép trên',
  'Center vertically': 'Căn giữa theo chiều dọc',
  'Align to the bottom edge': 'Căn sát mép dưới',

  /* ── Thiết kế · tám nhóm emoji ────────────────────────────────────────────────────────── */
  Smileys: 'Mặt cười',
  'People & gestures': 'Người & cử chỉ',
  'Hearts & symbols': 'Trái tim & ký hiệu',
  Nature: 'Thiên nhiên',
  'Food & drink': 'Đồ ăn & thức uống',
  Activities: 'Hoạt động',
  'Travel & places': 'Đi lại & địa danh',
  'Objects & party': 'Đồ vật & tiệc tùng',

  /* ── Khung xem ─────────────────────────────────────────────────────────────────────────
     Dấu `\\` trong khoá là MỘT gạch chéo ngược thật (tên phím) — viết đôi vì đây là chuỗi JS. */
  'The photo as it came off the card — or just hold \\ to peek':
    'Tấm ảnh y như lúc lấy từ thẻ nhớ ra — hoặc chỉ cần giữ phím \\ để liếc nhanh',

  /* ── Bảng phím tắt `?` (Đợt 9 · ShortcutsOverlay.tsx) ──────────────────────────────────
     Nhãn của bảng phải nói HÀNH VI thật của handler, không nói lại tên phím: phím đã nằm trong
     chip ngay cạnh. Bốn từ vặt cuối (scroll/drag/draw/arrows) được GHÉP vào chip phím
     (`⌘ + cuộn`, `Alt + kéo`) — đổi chữ ở đây là chip đổi theo, không phải sửa component.
     `Control Center` và `⌘`/`Esc` không có khoá: tên riêng và ký hiệu thì hai thứ tiếng như
     nhau, `translate()` trả lại chính nó. */
  'Keyboard shortcuts': 'Phím tắt',
  Viewer: 'Xem ảnh',
  Filmstrip: 'Dải phim',
  'Export now': 'Xuất ngay',
  'Export dialog': 'Hộp thoại xuất ảnh',
  'Switch tabs, in rail order': 'Đổi tab, đúng thứ tự thanh công cụ',
  'History panel': 'Bảng lịch sử',
  'Close the open dialog or panel': 'Đóng hộp thoại / bảng đang mở',
  'This shortcut sheet': 'Chính bảng phím tắt này',
  'Hold to peek at the original': 'Giữ để liếc ảnh gốc',
  'Rate 1–5 stars': 'Gắn 1–5 sao',
  'Group the selected layers': 'Gom nhóm các layer đang chọn',
  Deselect: 'Bỏ chọn',
  Scroll: 'Cuộn',
  scroll: 'cuộn',
  drag: 'kéo',
  draw: 'vẽ',
  arrows: 'mũi tên',

  /* ══════════════════════════════════════════════════════════════════════════════════════
     ⛔ TAB AI › MẪU ẢNH (Higgsfield) — KHỐI 58 DÒNG NÀY ĐÃ GỠ NGÀY 31/08
     ══════════════════════════════════════════════════════════════════════════════════════
     Chúng là nhãn DỮ LIỆU của sổ mẫu Higgsfield: tên ba mẫu, tám không khí, năm bảng màu, năm
     loại nhãn khuyến mãi, và tên tham số enum của model. Cả sổ mẫu (`ASSET_TEMPLATES` trong
     `lib/ai.ts`) lẫn màn hình đọc nó (`TemplatesTab` trong `AiPanel.tsx`) đã ra khỏi cây cùng
     lượt, theo lệnh Đại ca — nên đây là 58 dòng từ điển cho một màn hình không tồn tại, đúng
     thứ mà chính khối chú thích cũ ở đây từng cảnh báo về sáu khoá «tông sáng» hồi 05/08.

     `check:i18n:keys` canh chiều ngược lại (khoá được gọi mà thiếu bản dịch); nó KHÔNG bắt được
     bản dịch thừa, nên khối này phải gỡ bằng tay và bia mộ ở lại để lượt sau khỏi thêm lại.
     ══════════════════════════════════════════════════════════════════════════════════════ */

  /* ══════════════════════════════════════════════════════════════════════════════════════
     FASTCUT::ENGINE — WORKSPACE CUT (gộp 15/08/2026)
     ══════════════════════════════════════════════════════════════════════════════════════
     Mọi chuỗi giao diện của `src/cut/**` — thanh pipeline, sân khấu, sidebar, timeline, hộp
     render, hộp nhập CSV, bảng phím tắt, header, Control Center, lỗi kiểm CSV (`core/validate.ts`).
     Keys = the VERBATIM English sentences of FastCut 1.6, so a diff against
     `App Cut Video Engine/src` stays readable.

     CỐ Ý KHÔNG có ở đây: `SPLIT` (đã có 'CHIA ĐÔI' — đúng nghĩa cho cả tách clip), `Undo`/`Redo`/
     `Zoom in`/`Zoom out`/`CANCELLED`/`Click to dismiss` (đã có), NO_FFMPEG / REC / CAPCUT / tên
     phím / timecode / tỉ lệ khung (không phải chữ để dịch), 'Text Overlay' (dữ liệu dự án, không
     phải chrome), lý do đổi tên file của `core/naming.ts` và ghi chú kế hoạch của
     `services/mediaExportService.ts` (gate TS đối chiếu nguyên văn tiếng Anh — dịch là gate đỏ).

     NHÃN CAPS TIẾNG VIỆT KHÔNG DÙNG GẠCH DƯỚI (đồng bộ UI 15/08): FastCut viết nhãn kiểu
     START_RENDER; bên Retouch mọi nhãn caps tiếng Việt viết bằng dấu cách («CÂN BẰNG TRẮNG»,
     «CHIA ĐÔI»). Khoá tiếng Anh giữ nguyên gạch dưới (định danh của FastCut, không phải chữ để
     dịch), giá trị tiếng Việt thì «BẮT ĐẦU RENDER», «MỞ VIDEO»… — trừ CONTROL_CENTER và NO_FFMPEG là
     tên riêng. */

  /* ── Cut · Thân workspace — sidebar, «đã ghi gì chưa», màn lỗi, UI_ZOOM ─── */
  'Saving {fileName}...': 'Đang lưu {fileName}...',
  '{fileName} could not be saved. Copy the list by hand.': 'Không lưu được {fileName}. Chép danh sách bằng tay.',
  'Interface crashed': 'Giao diện bị sập',
  'The interface stopped rendering.': 'Giao diện đã ngừng vẽ.',
  '{count} clip(s) were already written and are still on disk - the crash did not remove them.': '{count} clip đã được ghi và vẫn còn trên đĩa - sự cố này không xoá chúng.',
  'Nothing has been written to disk and no clip has been exported.': 'Chưa ghi gì lên đĩa và chưa xuất clip nào.',
  'Your cut list is still in memory ({count} clips) - save it before reloading.': 'Danh sách cắt vẫn còn trong bộ nhớ ({count} clip) - lưu lại trước khi tải lại.',
  'Your cut list is still in memory - save it before reloading.': 'Danh sách cắt vẫn còn trong bộ nhớ - lưu lại trước khi tải lại.',
  'Write the current cut list to a JSON file': 'Ghi danh sách cắt hiện tại ra file JSON',
  SAVE_CUT_LIST: 'LƯU DANH SÁCH CẮT',
  'Rebuild the interface from the state still in memory': 'Dựng lại giao diện từ trạng thái còn trong bộ nhớ',
  TRY_AGAIN: 'THỬ LẠI',
  'Reload the application - anything unsaved is lost': 'Tải lại ứng dụng - mọi thứ chưa lưu sẽ mất',
  RELOAD: 'TẢI LẠI',
  'Resize sidebar': 'Đổi cỡ sidebar',
  'Keyboard shortcuts (press ?)': 'Phím tắt (bấm ?)',
  'Show keyboard shortcuts': 'Hiện phím tắt',
  'Collapse the sidebar': 'Thu gọn sidebar',
  'Writing files now': 'Đang ghi file',
  'Nothing written yet': 'Chưa ghi gì',
  '{done} of {total} clip(s) written so far. The render dialog has the STOP button.': 'Đã ghi {done}/{total} clip. Nút DỪNG nằm trong hộp thoại render.',
  '{count} file(s) written to': 'Đã ghi {count} file vào',
  '{count} clip(s) have changed since. Render again and only those are written again.': '{count} clip đã thay đổi từ lúc đó. Render lại thì chỉ những clip này được ghi lại.',
  'Every clip on the timeline matches a file in that folder.': 'Mọi clip trên timeline đều khớp với một file trong thư mục đó.',
  'The {count} clip(s) on the timeline are a plan. Trim them, reorder them, add music — nothing touches the disk until RENDER.': '{count} clip trên timeline mới chỉ là kế hoạch. Cắt tỉa, sắp xếp lại, thêm nhạc — không gì đụng tới đĩa cho tới khi RENDER.',
  'The timeline is a plan. Nothing touches the disk until RENDER.': 'Timeline mới chỉ là kế hoạch. Không gì đụng tới đĩa cho tới khi RENDER.',
  'There is a cut list but no master video behind it - nothing can be cut until LOAD_VIDEO opens one.': 'Có danh sách cắt nhưng không có video gốc phía sau - chưa cắt được gì cho tới khi MỞ VIDEO mở một video.',
  'The master is loaded but its length could not be read, so no timecode can be checked against it.': 'Đã nạp video gốc nhưng không đọc được độ dài, nên không đối chiếu được timecode nào.',
  'NO DURATION': 'KHÔNG RÕ ĐỘ DÀI',
  'NO SOURCE': 'KHÔNG CÓ NGUỒN',
  WAITING: 'ĐANG CHỜ',
  'QUEUE:': 'HÀNG ĐỢI:',
  'SOURCE:': 'NGUỒN:',
  NULL: 'TRỐNG',
  'LENGTH:': 'ĐỘ DÀI:',
  UNKNOWN: 'KHÔNG RÕ',
  'Log needs attention': 'Nhật ký quay cần xem lại',
  'About this log': 'Về nhật ký quay này',
  '{count} row(s) skipped': 'Bỏ qua {count} dòng',
  '{count} error(s)': '{count} lỗi',
  '{count} warning(s)': '{count} cảnh báo',
  'A section header spans the rows inside it, so exporting one would write that footage a second time.': 'Một dòng tiêu đề mục bao trùm các dòng bên trong nó, nên xuất nó là ghi đoạn phim đó thêm một lần nữa.',
  '{count} section header(s) left unticked': '{count} dòng tiêu đề mục để không tick',
  'Ends past the end of the source': 'Kết thúc quá cuối video gốc',
  'Clip name': 'Tên clip',
  GROUP: 'NHÓM',
  '1 clip runs past the end of the source: {requested}s requested, {available}s available. Trim it or load the right master.': '1 clip chạy quá cuối video gốc: yêu cầu {requested}s, có {available}s. Cắt tỉa nó hoặc nạp đúng video gốc.',
  '{count} clips run past the end of the source: {requested}s requested, {available}s available. Trim them or load the right master.': '{count} clip chạy quá cuối video gốc: yêu cầu {requested}s, có {available}s. Cắt tỉa chúng hoặc nạp đúng video gốc.',
  '1 section header is queued. Each contains its own child rows, so that footage is exported twice.': '1 dòng tiêu đề mục đang trong hàng đợi. Nó chứa các dòng con của mình, nên đoạn phim đó bị xuất hai lần.',
  '{count} section headers are queued. Each contains its own child rows, so that footage is exported twice.': '{count} dòng tiêu đề mục đang trong hàng đợi. Mỗi dòng chứa các dòng con của mình, nên đoạn phim đó bị xuất hai lần.',
  UI_ZOOM: 'ZOOM GIAO DIỆN',
  'Expand the sidebar': 'Mở rộng sidebar',
  'Resize timeline': 'Đổi cỡ timeline',

  /* ── Cut · Thanh pipeline (SOURCE · LOG · CUSTOM · RENDER) ─── */
  'Load the master video first - there is nothing to cut from.': 'Mở video gốc trước - chưa có gì để cắt.',
  SOURCE: 'NGUỒN',
  '{name} · length not known yet': '{name} · chưa rõ độ dài',
  'Open the long video you want to cut up': 'Mở video dài bạn muốn cắt',
  '{name} is on the timeline as one bar. It is untouched — nothing is ever written back to it.': '{name} nằm trên timeline dưới dạng một thanh. Video gốc không bị đụng tới — không bao giờ có gì được ghi ngược lại vào nó.',
  LOAD_VIDEO: 'MỞ VIDEO',
  LOG: 'NHẬT KÝ',
  Skipped: 'Đã bỏ qua',
  'the log': 'nhật ký quay',
  'Open the video first': 'Mở video trước',
  'You skipped the log and cut {count} clip(s) by hand. You can still import one, but it replaces your clips with the log\'s — UNDO brings yours back. Nothing has been written to disk either way.': 'Bạn đã bỏ qua nhật ký quay và cắt {count} clip bằng tay. Vẫn có thể nhập nhật ký, nhưng nó sẽ thay toàn bộ clip của bạn bằng clip trong nhật ký — HOÀN TÁC sẽ lấy lại clip của bạn. Dù thế nào cũng chưa có gì được ghi ra đĩa.',
  '{count} clip(s) planned from {log}, {keep} ticked to keep{errors}. These are marks on the timeline, not files — nothing has been cut.': '{count} clip dự kiến từ {log}, {keep} clip đánh dấu GIỮ{errors}. Đây chỉ là các mốc trên timeline, không phải file — chưa cắt gì cả.',
  ', {count} row(s) need fixing': ', {count} dòng cần sửa',
  'Open the video first — the log is a list of timecodes and there is nothing to measure them against yet.': 'Mở video trước — nhật ký quay là danh sách timecode và hiện chưa có gì để đối chiếu.',
  'Two ways to get clips, and you only need one. With a shooting log, import it here and the whole video splits into clips in one go — the fast route. Without one, skip this step and cut by hand in CUSTOM. Neither writes a file.': 'Có hai cách để có clip, và bạn chỉ cần một. Nếu có nhật ký quay, nhập tại đây và cả video sẽ tách thành clip trong một lần — đường nhanh. Nếu không có, bỏ qua bước này và cắt bằng tay ở TUỲ CHỈNH. Cả hai đều không ghi file.',
  CUSTOM: 'TUỲ CHỈNH',
  Optional: 'Tuỳ chọn',
  '{overlays} overlay(s), {tracks} music track(s) attached': 'Đã gắn {overlays} lớp phủ, {tracks} nhạc nền',
  'No log needed. Park the playhead where a clip should end and press SPLIT on the timeline; drag a clip edge to move where it starts or ends; rename each piece with the pencil beside its name — once it is split it is a clip, not the master. Nothing is written to disk.': 'Không cần nhật ký. Đặt đầu phát tại chỗ clip nên kết thúc rồi bấm CHIA ĐÔI trên timeline; kéo mép clip để dời điểm bắt đầu hoặc kết thúc; đổi tên từng đoạn bằng cây bút cạnh tên — đã tách xong thì nó là clip, không còn là video gốc. Chưa có gì được ghi ra đĩa.',
  'Open the video first — there is nothing to cut up yet.': 'Mở video trước — chưa có gì để cắt.',
  '{overlays} overlay(s) and {tracks} music track(s) are attached, and you can still split, rename, trim, reorder or delete clips on the timeline. All of it is applied when you render, not before.': 'Đã gắn {overlays} lớp phủ và {tracks} nhạc nền, và bạn vẫn có thể tách, đổi tên, cắt tỉa, sắp xếp lại hoặc xoá clip trên timeline. Tất cả chỉ được áp dụng khi render, không phải trước đó.',
  'Optional. On the timeline below: press SPLIT to cut the clip under the playhead in two, drag a clip edge to make it longer or shorter, rename a clip with the pencil beside its name, drag it to reorder it or delete it — and drop music on the Audio track or an image on the Overlay track. Still nothing written.': 'Tuỳ chọn. Trên timeline bên dưới: bấm CHIA ĐÔI để cắt đôi clip dưới đầu phát, kéo mép clip để kéo dài hoặc rút ngắn, đổi tên clip bằng cây bút cạnh tên, kéo để sắp xếp lại hoặc xoá — và thả nhạc vào track Audio hoặc ảnh vào track Lớp phủ. Vẫn chưa ghi gì.',
  RENDER: 'RENDER',
  'No clips yet — nothing to write': 'Chưa có clip — không có gì để ghi',
  'Writing files now — {done} of {total} done': 'Đang ghi file — xong {done}/{total}',
  'Save a script and run it where FFmpeg is installed': 'Lưu script rồi chạy trên máy có cài FFmpeg',
  '{count} file(s) in {folder}': '{count} file trong {folder}',
  'the output folder': 'thư mục xuất',
  'a folder you choose': 'thư mục bạn chọn',
  'Nothing to write yet: the timeline has no clips on it. Import a shooting log, or press SPLIT on the timeline to cut them by hand — then come back here, because this is the only step that writes a file.': 'Chưa có gì để ghi: timeline chưa có clip nào. Nhập nhật ký quay, hoặc bấm CHIA ĐÔI trên timeline để cắt bằng tay — rồi quay lại đây, vì đây là bước duy nhất ghi file.',
  'Writing files now: {done} of {total} clip(s) done. STOP is at the top of the window, beside RENDERING, and inside the render dialog.': 'Đang ghi file: xong {done}/{total} clip. Nút DỪNG nằm ở đầu cửa sổ, cạnh ĐANG RENDER, và trong hộp thoại render.',
  'This build cannot run FFmpeg. Open this step and use EXPORT_SCRIPT in the render dialog to save the cuts as a file, then run it on a machine that has FFmpeg.': 'Bản build này không chạy được FFmpeg. Mở bước này và dùng XUẤT SCRIPT trong hộp thoại render để lưu các đoạn cắt thành file, rồi chạy trên máy có FFmpeg.',
  'Finished: {count} file(s) are in {folder}. Everything on the timeline matches what is on disk.': 'Xong: {count} file đang nằm trong {folder}. Mọi thứ trên timeline khớp với những gì trên đĩa.',
  EXPORT_SCRIPT: 'XUẤT SCRIPT',
  or: 'hoặc',
  'Cut pipeline': 'Quy trình cắt',

  /* ── Cut · Hộp thoại RENDER ─── */
  'Nothing is marked KEEP, so there is nothing to write. Tick at least one clip on the timeline, or import the shooting log.': 'Chưa có clip nào được đánh dấu GIỮ nên không có gì để ghi. Tick ít nhất một clip trên timeline, hoặc nhập nhật ký quay.',
  'The imported log has blocking issues. Read them above and tick the box to export the clips that can still be cut.': 'Nhật ký quay vừa nhập có lỗi chặn. Đọc các lỗi ở trên rồi tick ô để xuất những clip vẫn cắt được.',
  'Check the filenames on the right first. Confirming only accepts the list - nothing is written yet.': 'Kiểm tra tên file ở cột phải trước. Xác nhận chỉ là chấp nhận danh sách - chưa ghi gì cả.',
  'This build cannot cut video.': 'Bản build này không cắt được video.',
  'This build cannot write into a folder you choose. Use EXPORT_SCRIPT and run the file next to the source video.': 'Bản build này không ghi được vào thư mục bạn chọn. Dùng XUẤT SCRIPT và chạy file đó cạnh video gốc.',
  '{count} clip(s) are ready and have nowhere to go yet. Choose the folder to write them into.': '{count} clip đã sẵn sàng nhưng chưa có chỗ để ghi. Chọn thư mục xuất cho chúng.',
  '{count} clip(s) changed since the last cut. Only those are written again - the rest keep the files they have.': '{count} clip đã đổi kể từ lần cắt trước. Chỉ những clip đó được ghi lại - phần còn lại giữ nguyên file đang có.',
  '{count} clip(s) into {dir}': '{count} clip vào {dir}',
  'this clip is set to FRAME EXACT': 'clip này được đặt CHÍNH XÁC TỪNG KHUNG',
  'Stopping. The clip being written right now is killed and its half-finished file is discarded; every clip already finished stays on disk. Press CUT again to carry on from where it stopped.': 'Đang dừng. Clip đang ghi dở bị ngắt và file dở dang bị bỏ; mọi clip đã xong vẫn nằm trên đĩa. Bấm CẮT lần nữa để tiếp tục từ chỗ dừng.',
  'Stop the batch and kill the clip being written. Finished clips are kept.': 'Dừng cả đợt và ngắt clip đang ghi. Các clip đã xong được giữ lại.',
  STOP: 'DỪNG',
  'Load a source video first.': 'Tải video gốc trước.',
  'Nothing to export - no clip is marked KEEP.': 'Không có gì để xuất - chưa có clip nào được đánh dấu GIỮ.',
  'Cannot retry these clips on their own: their names only avoid a collision because the whole batch is present ({changed}). Run the full batch instead, or fix the duplicate names in column F.': 'Không thể thử lại riêng các clip này: tên của chúng chỉ tránh được trùng khi có đủ cả đợt ({changed}). Hãy chạy lại cả đợt, hoặc sửa tên trùng ở cột F.',
  'manifest.json still describes the previous run - re-run the whole batch if it has to list these clips.': 'manifest.json vẫn mô tả lần chạy trước - chạy lại cả đợt nếu cần nó liệt kê các clip này.',
  'manifest.json could NOT be written: {error} Use SAVE MANIFEST.JSON below.': 'KHÔNG ghi được manifest.json: {error} Dùng LƯU MANIFEST.JSON bên dưới.',
  '{path} written beside them.': 'Đã ghi {path} bên cạnh các clip.',
  'A plain-English log of this run is at {path} - send that file if anything looks wrong.': 'Nhật ký lần chạy này nằm ở {path} - gửi file đó nếu có gì bất thường.',
  'The run log could NOT be written: {error}': 'KHÔNG ghi được nhật ký chạy: {error}',
  'The render stopped early: {error} {succeeded} clip(s) are finished and correct in {dir}; {remaining} still need cutting. Use CUT_REMAINING below - the finished clips are not touched.': 'Render dừng sớm: {error} {succeeded} clip đã xong và đúng trong {dir}; {remaining} clip còn cần cắt. Dùng CẮT PHẦN CÒN LẠI bên dưới - các clip đã xong không bị đụng tới.',
  'Stopped. {succeeded} clip(s) are finished and correct on disk{failedPart}, {notRun} were never started. Nothing finished has been lost. Press CUT to carry on with the rest.': 'Đã dừng. {succeeded} clip đã xong và đúng trên đĩa{failedPart}, {notRun} clip chưa từng bắt đầu. Không mất clip nào đã xong. Bấm CẮT để tiếp tục phần còn lại.',
  ', {failed} failed': ', {failed} clip lỗi',
  'No clip was written. {error}': 'Không clip nào được ghi. {error}',
  'FFmpeg produced no output.': 'FFmpeg không tạo ra file nào.',
  'No clip was written.': 'Không clip nào được ghi.',
  '{succeeded} clip(s) written to {dir} in {wall}. {failed} failed - each red row below says which clip and why, and RETRY_FAILED re-cuts only those.': 'Đã ghi {succeeded} clip vào {dir} trong {wall}. {failed} clip lỗi - mỗi hàng đỏ bên dưới cho biết clip nào và vì sao, và THỬ LẠI CLIP LỖI chỉ cắt lại những clip đó.',
  '{succeeded} clip(s) written to {dir} in {wall}.': 'Đã ghi {succeeded} clip vào {dir} trong {wall}.',
  'Run it to write {count} clip(s); it has to sit next to the source video.': 'Chạy nó để ghi {count} clip; file phải nằm cạnh video gốc.',
  '{count} clip(s) carry overlays or music: the script performs the cuts only, so those are not burned in. Use the desktop app for that.': '{count} clip có lớp phủ hoặc nhạc nền: script chỉ cắt, không ghép chúng vào hình. Dùng app desktop cho việc đó.',
  'Export video': 'Xuất video',
  'Cut mode': 'Chế độ cắt',
  'Exact frame': 'Chính xác từng khung',
  Advanced: 'Nâng cao',
  'Output files ({count})': 'File xuất ({count})',
  'About this action': 'Về thao tác này',
  'Export script': 'Xuất script',
  'Close (keep rendering)': 'Đóng (vẫn tiếp tục render)',
  'Retry failed': 'Thử lại clip lỗi',
  'Render remaining': 'Render phần còn lại',
  'Stop render': 'Dừng render',
  'Confirm list': 'Xác nhận danh sách',
  'Choose folder': 'Chọn thư mục',
  'Render all again': 'Render lại toàn bộ',
  'Render changed': 'Render phần đã đổi',
  'Render again': 'Render lại',
  Render: 'Render',
  'This build cannot cut. Save the cuts as a script and run it where FFmpeg is': 'Bản build này không cắt được. Lưu các điểm cắt thành script rồi chạy ở máy có FFmpeg',
  'Close bulk export dialog': 'Đóng hộp thoại xuất hàng loạt',
  CUT_CONFIG: 'CẤU HÌNH CẮT',
  'FAST COPY': 'SAO CHÉP NHANH',
  'All {count} clip(s) in about {duration}.': 'Toàn bộ {count} clip trong khoảng {duration}.',
  'Bit-for-bit identical to the master - nothing is re-compressed. Clips may start up to one keyframe early; the end is exact.': 'Giống hệt video gốc từng bit - không nén lại gì. Clip có thể bắt đầu sớm tối đa một keyframe; điểm kết thúc chính xác.',
  'FRAME EXACT': 'CHÍNH XÁC TỪNG KHUNG',
  'The whole picture is re-compressed, so quality drops a generation. Only needed when a cut must land on an exact frame.': 'Toàn bộ hình được nén lại nên chất lượng giảm một bậc. Chỉ cần khi vết cắt phải rơi đúng một khung hình.',
  /* Ô CHỌN BỘ NÉN trong hộp thoại render (mũi ENCODER, 31/08). «Tự động» KHÔNG dịch thành
     «Auto» ở chiều ngược lại: khoá tiếng Anh mang sẵn «(H.264)» vì đo được auto ≡ h264 — xem
     LUA_CHON_BO_NEN trong BulkRenderModal.tsx. */
  'ENCODER:': 'BỘ NÉN:',
  'Automatic (H.264)': 'Tự động (H.264)',
  'HEVC / H.265': 'HEVC / H.265',
  'H.264 (identical to Automatic)': 'H.264 (y hệt Tự động)',
  'ProRes 422 HQ (older setting)': 'ProRes 422 HQ (thiết lập cũ)',
  'Every clip in this batch goes through {name} on this machine.': 'Mọi clip của đợt này đi qua {name} trên máy này.',
  'HEVC writes a file roughly a third smaller at the same quality, but older players and some editing software cannot open it. Automatic means H.264, which every machine can play. Changing this marks every clip already cut as out of date, because the files on disk were written by the other one.': 'HEVC cho file nhỏ hơn khoảng một phần ba ở cùng chất lượng, nhưng máy phát đời cũ và một số phần mềm dựng không mở được. Tự động nghĩa là H.264 - máy nào cũng phát được. Đổi ô này là mọi clip đã cắt bị đánh dấu lỗi thời, vì file trên đĩa được ghi bằng bộ nén kia.',
  /* NẤC CHẤT LƯỢNG trong hộp thoại render (mũi F9, 31/08). Ba nhãn CỐ Ý không mang con số CRF:
     người đọc là thợ ảnh cưới, con số nằm ở dòng hint bên dưới nơi nó là bằng chứng chứ không
     phải câu hỏi. Chỉ nhãn «Tuỳ chỉnh» mang số, vì nó là giá trị ngoài ba nấc và không còn cách
     nào khác để nói ra. Xem NAC_CHAT_LUONG trong BulkRenderModal.tsx. */
  'Client delivery - sharpest, biggest file': 'Giao khách - nét nhất, file to nhất',
  'Balanced - the default': 'Cân bằng - mặc định',
  'Light for web - smallest file': 'Nhẹ cho web - file nhỏ nhất',
  'Custom - CRF {crf}': 'Tuỳ chỉnh - CRF {crf}',
  'No video chip in play: {name} takes this as {flag} {value}, the real CRF scale - lower is sharper and heavier.': 'Không có chip hình: {name} nhận nấc này thành {flag} {value}, đúng thang CRF - số càng nhỏ càng nét và càng nặng.',
  "{name} does not understand CRF. This step becomes {flag} {value} on the chip's own scale, which still changes the file but is not the same number as CRF.": '{name} không hiểu CRF. Nấc này thành {flag} {value} theo thang riêng của chip - vẫn đổi file ra, nhưng không phải cùng một con số với CRF.',
  'ProRes 422 HQ writes at one fixed level of its own, so this dial does not reach it. Pick Automatic or HEVC to use it.': 'ProRes 422 HQ ghi ở một mức cố định riêng, nên ô này không chạm tới nó. Chọn Tự động hoặc HEVC thì mới dùng được.',
  'Measured on this machine, one 6-second 720x1280 clip through the software path: client delivery 1858 KB, balanced 1458 KB, light for web 724 KB. Changing this marks every clip already cut as out of date, because the files on disk were written at the other level.': 'Đo trên chính máy này, một clip 6 giây 720x1280 đi đường phần mềm: giao khách 1858 KB, cân bằng 1458 KB, nhẹ cho web 724 KB. Đổi ô này là mọi clip đã cắt bị đánh dấu lỗi thời, vì file trên đĩa được ghi ở nấc kia.',
  'Same as source': 'Giống nguồn',
  '1 clip': '1 clip',
  '2 clips': '2 clip',
  '4 clips': '4 clip',
  'Write manifest.json': 'Ghi manifest.json',
  'Carries the part, product and detail columns beside the clips.': 'Mang theo các cột part, product và detail bên cạnh clip.',
  'Measure keyframe drift': 'Đo độ lệch keyframe',
  'One extra probe per copied clip. Shows how early each cut really starts, on the clip in the timeline and in the manifest.': 'Thêm một lần dò cho mỗi clip sao chép. Cho biết mỗi vết cắt thực sự bắt đầu sớm bao nhiêu, hiện trên clip trong timeline và trong manifest.',
  'Overwrite existing files': 'Ghi đè file đã có',
  'On (recommended): cutting again really replaces the clips in the folder.': 'Bật (khuyên dùng): cắt lại sẽ thay thế thật sự các clip trong thư mục.',
  'Prefix names with 01_, 02_ ...': 'Thêm tiền tố 01_, 02_ ... vào tên',
  'Column F names are already complete; this only adds playback order.': 'Tên ở cột F đã đầy đủ; tuỳ chọn này chỉ thêm thứ tự phát.',
  'With overwrite off, a clip whose file is already in the folder is NOT written - and this machine\'s FFmpeg reports that as a success, so the row will go green anyway. Leave it on unless the folder is empty.': 'Tắt ghi đè thì clip nào đã có file trong thư mục sẽ KHÔNG được ghi - và FFmpeg trên máy này báo đó là thành công, nên hàng vẫn xanh. Cứ để bật trừ khi thư mục trống.',
  'Choose where the clips are written': 'Chọn nơi ghi các clip',
  'This build cannot write into a folder you choose - click to see why': 'Bản build này không ghi được vào thư mục bạn chọn - bấm để xem lý do',
  'No source video is loaded. The cut points mean nothing without the file they point into - load the master first.': 'Chưa tải video gốc. Các điểm cắt vô nghĩa nếu không có file mà chúng trỏ tới - tải video gốc trước.',
  'has not been probed, so its length is unknown and out points cannot be checked against it. The cut will still be attempted.': 'chưa được dò thông tin nên chưa biết độ dài, và không kiểm tra được điểm ra theo nó. Vẫn sẽ thử cắt.',
  '{count} of {total} clip(s) will be RE-ENCODED, not copied': '{count} / {total} clip sẽ bị NÉN LẠI, không sao chép',
  '{count} clip(s): {reason}': '{count} clip: {reason}',
  'Some add-ins will not be in the clips': 'Một số phần thêm sẽ không có trong clip',
  'No clip is marked KEEP.': 'Chưa có clip nào được đánh dấu GIỮ.',
  CUTTING: 'ĐANG CẮT',
  DONE: 'XONG',
  ERROR: 'LỖI',
  'Cut this clip again (overwrites any partial file)': 'Cắt lại clip này (ghi đè file dở dang nếu có)',
  'Retry {name}': 'Thử lại {name}',
  QUEUED: 'ĐANG CHỜ',
  'Stream copy - the source bytes, untouched': 'Sao chép luồng - đúng byte của nguồn, không đụng tới',
  'Re-encoded - {reason}': 'Nén lại - {reason}',
  'set to FRAME EXACT': 'đặt CHÍNH XÁC TỪNG KHUNG',
  COPY: 'SAO CHÉP',
  'RE-ENC': 'NÉN LẠI',
  'This clip is muted on the timeline, so it is written without the source audio': 'Clip này bị tắt tiếng trên timeline nên được ghi không kèm âm thanh nguồn',
  MUTED: 'TẮT TIẾNG',
  '{count} add-in(s) burned into this clip': '{count} phần thêm được ghép vào clip này',
  'renamed: {reasons}': 'đã đổi tên: {reasons}',
  '{count} KEEP row(s) cannot be exported': '{count} hàng GIỮ không xuất được',
  '{log} runs to {logEnd}, but {source} is only {sourceLen} long. {pastEnd} of its {total} rows start after the video ends, so they cannot be cut from this file. Is this the right master for this log?': '{log} kéo dài tới {logEnd}, nhưng {source} chỉ dài {sourceLen}. {pastEnd} / {total} hàng bắt đầu sau khi video kết thúc nên không cắt được từ file này. Đây có đúng là video gốc của nhật ký này không?',
  'This log': 'Nhật ký này',
  '+{count} more': '+{count} nữa',
  '{count} clip(s) end after the source does': '{count} clip kết thúc sau khi nguồn đã hết',
  'The source is {duration} long. Those cuts stop at the end of the file, so the clips will be shorter than the log says.': 'Nguồn dài {duration}. Các vết cắt đó dừng ở cuối file nên clip sẽ ngắn hơn nhật ký ghi.',
  '{count} blocking issue(s) in the imported log': '{count} lỗi chặn trong nhật ký đã nhập',
  'I have read these - export the clips that can be cut': 'Tôi đã đọc - xuất những clip cắt được',
  '- about {duration} left': '- còn khoảng {duration}',
  '{percent}% done. Stopping keeps every finished clip and deletes only the half-written one. Closing this dialog does not stop the batch.': 'Xong {percent}%. Dừng sẽ giữ mọi clip đã xong và chỉ xoá clip đang ghi dở. Đóng hộp thoại này không dừng đợt cắt.',
  '{speed}x realtime': '{speed}x thời gian thực',
  '- {gb} GB written': '- đã ghi {gb} GB',
  '({copied} copied, {reencoded} re-encoded).': '({copied} sao chép, {reencoded} nén lại).',
  'That is disk speed - the clips are the master\'s own bytes. Nothing can cut faster than this, because nothing is being decoded.': 'Đó là tốc độ ổ đĩa - clip là đúng byte của video gốc. Không gì cắt nhanh hơn thế, vì không phải giải mã gì.',
  'The video chip could not be used': 'Không dùng được chip video',
  '({count} clips)': '({count} clip)',
  '{count} clip(s) failed - everything else was written': '{count} clip lỗi - còn lại đã ghi hết',
  'RETRY_FAILED below cuts only these - the finished clips are not touched.': 'THỬ LẠI CLIP LỖI bên dưới chỉ cắt những clip này - các clip đã xong không bị đụng tới.',
  '{count} name(s) had to be changed to be legal on disk. Hover a row to see why.': '{count} tên phải đổi để hợp lệ trên đĩa. Rê chuột lên hàng để xem lý do.',
  'A copy is already beside the clips. This saves another one wherever you choose.': 'Đã có một bản cạnh các clip. Nút này lưu thêm một bản ở nơi bạn chọn.',
  'Save the manifest again': 'Lưu lại manifest',
  'Already written to {path}. This saves another copy wherever you choose.': 'Đã ghi vào {path}. Nút này lưu thêm một bản ở nơi bạn chọn.',
  'Save the plain-English log of this run': 'Lưu nhật ký lần chạy này',
  'Save a script that performs exactly these cuts on any machine with FFmpeg': 'Lưu script thực hiện đúng các vết cắt này trên bất kỳ máy nào có FFmpeg',
  '{label} build - it can check and name everything, but only FFmpeg can cut.': 'Bản build {label} - kiểm tra và đặt tên được mọi thứ, nhưng chỉ FFmpeg mới cắt được.',
  CLOSE: 'ĐÓNG',
  'Cut only the clips that failed or never started - the finished ones are left untouched': 'Chỉ cắt các clip lỗi hoặc chưa bắt đầu - clip đã xong không bị đụng tới',
  RETRY_FAILED: 'THỬ LẠI CLIP LỖI',
  CUT_REMAINING: 'CẮT PHẦN CÒN LẠI',
  'Accept this cut list and move on to cutting': 'Chấp nhận danh sách cắt này và chuyển sang cắt',
  CONFIRM_LIST: 'XÁC NHẬN DANH SÁCH',
  'Cut all {count} clip(s) again, not just the changed ones. Needed when a partial re-run would change filenames, or when a file was deleted outside the app.': 'Cắt lại toàn bộ {count} clip, không chỉ những clip đã đổi. Cần khi chạy lại một phần sẽ làm đổi tên file, hoặc khi có file bị xoá ngoài app.',
  'Re-cut only the clips that changed since the last cut - a re-trim, a split, a rename, or an added overlay. The rest keep the files they already have.': 'Chỉ cắt lại các clip đã đổi kể từ lần cắt trước - cắt tỉa lại, tách, đổi tên hoặc thêm lớp phủ. Phần còn lại giữ nguyên file đang có.',
  'Write {count} clip(s) into {dir}': 'Ghi {count} clip vào {dir}',
  CUT: 'CẮT',

  /* ── Cut · Hộp nhập CSV ─── */
  'This file is not UTF-8, so it was read as {encoding} (Excel\'s plain "CSV (Comma delimited)" export). Check the accented names below character by character - if any look wrong, re-export from Excel as "CSV UTF-8".': 'Tệp này không phải UTF-8 nên đã được đọc theo {encoding} (kiểu xuất "CSV (Comma delimited)" thường của Excel). Soát kỹ từng ký tự các tên có dấu bên dưới - nếu thấy sai, xuất lại từ Excel dạng "CSV UTF-8".',
  'The file is neither UTF-8 nor a code page this browser can decode. Some characters have been replaced. Re-export from Excel as "CSV UTF-8".': 'Tệp không phải UTF-8 và cũng không thuộc bảng mã nào trình duyệt này giải mã được. Một số ký tự đã bị thay thế. Xuất lại từ Excel dạng "CSV UTF-8".',
  'Row {row}': 'Hàng {row}',
  '{label} starts after the video ends': '{label} bắt đầu sau khi video đã kết thúc',
  'Starts at {start} but the loaded video is only {duration} long.': 'Bắt đầu tại {start} nhưng video đang tải chỉ dài {duration}.',
  'Nothing can be cut here. Check the timecode, or the wrong source may be loaded.': 'Không có gì để cắt ở đây. Kiểm tra lại timecode, hoặc có thể đã tải nhầm video gốc.',
  '{label} runs past the end of the video': '{label} chạy quá điểm kết thúc của video',
  'Ends at {end} but the loaded video is only {duration} long.': 'Kết thúc tại {end} nhưng video đang tải chỉ dài {duration}.',
  'The clip will stop at {duration} and be shorter than the log says.': 'Clip sẽ dừng ở {duration} và ngắn hơn so với nhật ký quay.',
  'Paste the log or upload the CSV to see what will be imported.': 'Dán nhật ký quay hoặc tải lên tệp CSV để xem những gì sẽ được nhập.',
  'Grouping rows are imported but left unticked so their footage is not exported twice.': 'Các hàng nhóm được nhập nhưng để bỏ tick để cảnh quay của chúng không bị xuất hai lần.',
  'The decoded text contains replacement characters (U+FFFD), so some accented characters were already lost before the app saw them.': 'Văn bản giải mã có chứa ký tự thay thế (U+FFFD), nghĩa là một số ký tự có dấu đã mất trước khi app đọc tới.',
  '{name} is empty - nothing was read from it.': '{name} trống - không đọc được gì từ tệp này.',
  'Could not read {name}: {error}': 'Không đọc được {name}: {error}',
  'Close CSV import': 'Đóng hộp nhập CSV',
  'Empty the paste area and the preview so you can start over. Nothing on the timeline is touched.': 'Xoá trống ô dán và phần xem trước để làm lại từ đầu. Timeline không bị đụng tới.',
  'File could not be read': 'Không đọc được tệp',
  'Encoding warning': 'Cảnh báo bảng mã',
  'Log contents': 'Nội dung nhật ký quay',
  'Timecodes as H:MM:SS, MM:SS or plain seconds': 'Timecode dạng H:MM:SS, MM:SS hoặc số giây',
  'ROWS READ': 'HÀNG ĐÃ ĐỌC',
  IMPORTED: 'ĐÃ NHẬP',
  'TO EXPORT': 'SẼ XUẤT',
  'GROUP ROWS': 'HÀNG NHÓM',
  SKIPPED: 'BỎ QUA',
  'This log and this video are not the same recording': 'Nhật ký quay này và video này không cùng một buổi quay',
  'The log': 'Nhật ký quay',
  'describes a shoot that runs to': 'mô tả một buổi quay kéo dài tới',
  ', but': ', nhưng',
  'the video that is loaded': 'video đang tải',
  'is only': 'chỉ dài có',
  'long.': 'mà thôi.',
  '{pastEnd} of the {total} clip(s) in this log start after the video ends, so there is nothing to cut for them.': '{pastEnd} trong {total} clip của nhật ký này bắt đầu sau khi video đã kết thúc, nên không có gì để cắt cho chúng.',
  'You can still import: {cuttable} clip(s) will be cut and the other {pastEnd} will be left out, and the render screen will say the same thing again before it writes anything. If that is not what you expect, either this is the wrong log for this video, or the video is a shorter export than the one the log was written against.': 'Vẫn có thể nhập: {cuttable} clip sẽ được cắt và {pastEnd} clip còn lại bị bỏ ra, và màn hình render sẽ nhắc lại điều này trước khi ghi bất cứ gì. Nếu không đúng ý bạn, thì hoặc đây là nhầm nhật ký cho video này, hoặc video là bản xuất ngắn hơn bản mà nhật ký được ghi theo.',
  '{count} row(s) skipped - these will NOT be cut': '{count} hàng bị bỏ qua - các hàng này sẽ KHÔNG được cắt',
  'Row {row}:': 'Hàng {row}:',
  '{count} row(s) wanted a file name another row already has': '{count} hàng muốn dùng tên tệp mà hàng khác đã có',
  'A suffix was added so nothing is overwritten, and these are the names that will be written. If two rows describe the same clip by mistake, fix column F in the spreadsheet and import again.': 'Đã thêm hậu tố để không ghi đè gì, và đây là các tên sẽ được ghi. Nếu hai hàng vô tình mô tả cùng một clip, sửa cột F trong bảng tính rồi nhập lại.',
  '{errors} error(s), {warnings} warning(s), {notes} note(s)': '{errors} lỗi, {warnings} cảnh báo, {notes} ghi chú',
  error: 'lỗi',
  warning: 'cảnh báo',
  info: 'ghi chú',
  'No source video loaded yet, so timecodes have not been checked against the real file length. Load the merged video and re-check before rendering.': 'Chưa tải video gốc nên timecode chưa được đối chiếu với độ dài thật của tệp. Tải video đã ghép rồi kiểm tra lại trước khi render.',
  'The extension follows the master, which is not loaded yet (shown as .???)': 'Phần mở rộng theo video gốc, mà video gốc chưa được tải (hiển thị là .???)',
  ROW: 'HÀNG',
  START: 'BẮT ĐẦU',
  END: 'KẾT THÚC',
  LENGTH: 'ĐỘ DÀI',
  PART: 'PHẦN',
  'OUTPUT FILE': 'TỆP XUẤT',
  'A section header that contains other rows. Left unticked so its footage is not exported twice.': 'Hàng tiêu đề mục chứa các hàng khác. Để bỏ tick để cảnh quay của nó không bị xuất hai lần.',
  '[group]': '[nhóm]',
  'changed: {reasons}': 'đã đổi: {reasons}',
  'not exported - {reason}': 'không xuất - {reason}',
  'not exported (unticked)': 'không xuất (bỏ tick)',
  'APPLY replaces the {clips} clip(s) already on the timeline, and detaches the {addIns} overlay/music attachment(s) on them.': 'ÁP DỤNG sẽ thay thế {clips} clip đang có trên timeline, và gỡ {addIns} lớp phủ/nhạc nền đang gắn trên chúng.',
  'APPLY replaces the {clips} clip(s) already on the timeline.': 'ÁP DỤNG sẽ thay thế {clips} clip đang có trên timeline.',
  'Clips you made by splitting are lost.': 'Các clip bạn tạo bằng cách tách sẽ mất.',
  'The app also forgets which clips are already written, so the next cut offers all of them again.': 'App cũng sẽ quên clip nào đã ghi ra đĩa, nên lần cắt tới sẽ đề xuất lại toàn bộ.',
  'Undo (⌘Z) puts it back.': 'Hoàn tác (⌘Z) sẽ khôi phục lại.',
  CANCEL: 'HUỶ',
  'No rows could be read from the log': 'Không đọc được hàng nào từ nhật ký quay',
  'Import {rows} row(s); {ticked} ticked for export': 'Nhập {rows} hàng; {ticked} hàng được tick để xuất',

  /* ── Cut · Bảng phím tắt ─── */
  Tools: 'Công cụ',
  'Selection tool': 'Công cụ chọn',
  'Main track magnet': 'Nam châm track chính',
  'Auto snapping': 'Tự động bắt dính',
  'Track linkage': 'Liên kết track',
  Playback: 'Phát',
  'Play / pause': 'Phát / tạm dừng',
  'Play forward': 'Phát tiến',
  Stop: 'Dừng',
  'Run backwards': 'Chạy lùi',
  Navigation: 'Điều hướng',
  'Previous frame': 'Khung hình trước',
  'Next frame': 'Khung hình sau',
  'Back 10 frames': 'Lùi 10 khung hình',
  'Forward 10 frames': 'Tiến 10 khung hình',
  'Previous cut point': 'Điểm cắt trước',
  'Next cut point': 'Điểm cắt sau',
  'First frame': 'Khung hình đầu',
  'Last frame': 'Khung hình cuối',
  Editing: 'Chỉnh sửa',
  'Split at playhead': 'Chia tại đầu phát',
  'Toggle KEEP': 'Bật / tắt GIỮ',
  'Delete selected item': 'Xoá mục đang chọn',
  'Show / hide history': 'Hiện / ẩn lịch sử',
  'Split the clip under the playhead': 'Tách clip dưới đầu phát',
  'Mark every clip KEEP': 'Đánh dấu GIỮ cho mọi clip',
  View: 'Hiển thị',
  'Fit timeline': 'Vừa timeline',
  'Make the whole interface larger': 'Phóng to toàn bộ giao diện',
  'Make the whole interface smaller': 'Thu nhỏ toàn bộ giao diện',
  Help: 'Trợ giúp',
  'Click a shortcut, then press the new key combination.': 'Bấm vào phím tắt rồi nhấn tổ hợp mới.',
  'Reset all': 'Đặt lại tất cả',
  'Search actions or keys': 'Tìm thao tác hoặc phím',
  'Search keyboard shortcuts': 'Tìm phím tắt',
  Unassigned: 'Chưa gán',
  'Press keys…': 'Nhấn phím…',
  'Reset this shortcut': 'Đặt lại phím tắt này',
  'Change shortcut for {action}': 'Đổi phím tắt cho {action}',
  'Reset {action}': 'Đặt lại {action}',
  '{key} is used by {action}.': '{key} đang được dùng cho {action}.',
  'No shortcuts found.': 'Không tìm thấy phím tắt.',
  /* ── Bảng phím tắt DÙNG CHUNG bốn workspace (07/09) ────────────────────────────────────────
     Tên NHÓM dịch theo việc nhóm ấy làm, không theo từ điển: «Culling» là bước lọc-bỏ ảnh nên
     ra «Lọc ảnh», không phải «Loại bỏ»; «Queue» của Download là HÀNG ĐỢI tải. */
  'All shortcuts': 'Tất cả phím tắt',
  'Fixed keys': 'Phím cố định',
  'This key cannot be rebound.': 'Phím này không gán lại được.',
  Tip: 'Mẹo',
  'Click any shortcut, then press the new key combination.': 'Bấm vào phím tắt bất kỳ rồi nhấn tổ hợp mới.',
  '{n} shortcuts': '{n} phím tắt',
  '{n} of them you have changed.': 'Trong đó {n} phím bạn đã đổi.',
  'All of them are still at their defaults.': 'Tất cả còn ở mặc định.',
  'Open the shortcut sheet': 'Mở bảng phím tắt',
  'Every shortcut this workspace listens to, plus the ones that work everywhere in the app. Click a shortcut in the sheet, then press the new key combination.': 'Mọi phím tắt workspace này nghe, cộng những phím dùng được ở khắp app. Bấm một phím tắt trong bảng rồi nhấn tổ hợp mới.',
  /* Tên nhóm */
  App: 'Ứng dụng',
  Interface: 'Giao diện',
  Clipboard: 'Bộ nhớ tạm',
  Engine: 'Engine',
  Library: 'Thư viện',
  /* Dòng phím — phạm vi CHUNG */
  'Go to Fast Cut': 'Sang Fast Cut',
  'Go to Retouch': 'Sang Retouch',
  'Go to Download': 'Sang Download',
  'Go to MiniMax': 'Sang MiniMax',
  'Escape is the cancel key of every listener in the app, so it is never rebound.': 'Escape là phím huỷ của mọi chỗ nghe phím trong app, nên không bao giờ gán lại.',
  /* Dòng phím — Retouch */
  'Previous photo': 'Ảnh trước',
  'Next photo': 'Ảnh sau',
  'It is a HOLD, not a press: the viewer watches keydown and keyup of the same physical key.': 'Đây là GIỮ, không phải bấm: khung xem theo dõi cả lúc nhấn xuống lẫn lúc nhả cùng một phím.',
  'Rate 1–5 stars, Shift+0 clears': 'Chấm 1–5 sao, Shift+0 để xoá',
  /* Dòng phím — Download */
  'Jump to the link box': 'Nhảy tới ô link',
  'Start every waiting item': 'Chạy mọi mục đang chờ',
  'Stop everything': 'Dừng tất cả',
  'Clear the finished items': 'Dọn các mục đã xong',
  'Remove the selected item': 'Bỏ mục đang chọn',
  'Start the selected item': 'Chạy mục đang chọn',
  'Cancel the selected item': 'Huỷ mục đang chọn',
  'Previous item': 'Mục trước',
  'Next item': 'Mục sau',
  'Take the link from the clipboard': 'Lấy link từ bộ nhớ tạm',
  'No link in the clipboard — copy a video link first.': 'Bộ nhớ tạm không có link — chép một link video trước đã.',
  'Raw log': 'Log thô',
  /* Từ chối tổ hợp không dùng được, ngay lúc gán (08/09, audit §4.7). */
  '{key} cannot be used here.': 'Không dùng được tổ hợp {key}.',
  'macOS keeps this combination for itself — the app never sees it.':
    'macOS giữ tổ hợp này cho riêng nó — app không bao giờ nhận được.',
  'That key already has a fixed job in this workspace.':
    'Phím này đã có một việc cố định trong workspace này.',
  /* Dòng phím — MiniMax */
  'Jump to the prompt box': 'Nhảy tới ô mô tả',
  'Cancel the run': 'Huỷ lượt chạy',
  'Open the finished video': 'Mở video đã xong',
  'Release memory': 'Nhả bộ nhớ',
  'Open the library drawer': 'Mở ngăn thư viện',
  'No source loaded': 'Chưa nạp video gốc',

  /* ── Cut · Sân khấu video ─── */
  'Loading was aborted.': 'Tải bị hủy giữa chừng.',
  'A network error interrupted the file.': 'Lỗi mạng làm gián đoạn việc đọc file.',
  'The browser could not decode this video.': 'Trình duyệt không giải mã được video này.',
  'This container or codec is not supported by the browser.': 'Trình duyệt không hỗ trợ container hoặc codec này.',
  'Unknown media error.': 'Lỗi media không xác định.',
  'SOURCE ERROR — {error} FFmpeg can still cut it; the preview cannot show it.': 'LỖI NGUỒN — {error} FFmpeg vẫn cắt được; chỉ là bản xem trước không hiện được.',
  'the browser refused this file.': 'trình duyệt từ chối file này.',
  'NO METADATA AFTER 20S — the preview cannot decode this container (ProRes, DNxHR and 10-bit 4:2:2 never decode in a browser). Cutting is unaffected.': 'KHÔNG CÓ METADATA SAU 20S — bản xem trước không giải mã được container này (ProRes, DNxHR và 10-bit 4:2:2 không bao giờ giải mã được trong trình duyệt). Việc cắt không bị ảnh hưởng.',
  'DURATION UNKNOWN — this container reports no length (fragmented MP4 / MKV). Probe the source so the timeline and the cut list have a real length.': 'CHƯA RÕ THỜI LƯỢNG — container này không báo độ dài (MP4 phân mảnh / MKV). Dò video gốc để timeline và danh sách cắt có độ dài thật.',
  'This source': 'Nguồn này',
  'Opening {name}. The first frame appears here in a moment.': 'Đang mở {name}. Khung hình đầu tiên sẽ hiện ở đây trong giây lát.',
  'the master': 'video gốc',
  'Log loaded - press LOAD_VIDEO to preview the master': 'Đã nạp nhật ký quay - bấm MỞ VIDEO để xem trước video gốc',
  'Press LOAD_VIDEO to open the master': 'Bấm MỞ VIDEO để mở video gốc',
  'Cannot be decoded by the browser preview — the cut still runs FFmpeg': 'Bản xem trước của trình duyệt không giải mã được — vẫn cắt được bằng FFmpeg',
  'Opening the master…': 'Đang mở video gốc…',
  'Log loaded — press LOAD_VIDEO to preview the master': 'Đã nạp nhật ký quay — bấm MỞ VIDEO để xem trước video gốc',
  'Show the file at its real shape': 'Hiện file đúng khổ thật của nó',
  'Frame the preview as {label}': 'Đóng khung bản xem trước theo {label}',
  CONTAIN: 'VỪA KHUNG',
  COVER: 'PHỦ KHUNG',
  'Framing is a viewing aid only — the export keeps the source geometry.': 'Khung chỉ để hỗ trợ xem — file xuất vẫn giữ nguyên kích thước video gốc.',
  'Zoom the preview out': 'Thu nhỏ bản xem trước',
  'Zoom the preview in': 'Phóng to bản xem trước',
  'Reset zoom and pan': 'Đặt lại zoom và vị trí kéo',
  RESET: 'ĐẶT LẠI',
  'Unmute preview': 'Bật tiếng bản xem trước',
  'Mute preview': 'Tắt tiếng bản xem trước',
  'Preview volume': 'Âm lượng bản xem trước',
  'Play / pause (Space)': 'Phát / tạm dừng (Space)',
  PAUSE: 'TẠM DỪNG',
  PLAY: 'PHÁT',

  /* ── Cut · Timeline ─── */
  /* Đổi hợp đồng MOVED 21/08 (burn-theo-giao): overlay kéo khỏi clip chủ VẪN được nung vào mọi
     clip nó đè — ba câu «Moved off… will not be exported» đời cũ đã thành lời nói dối, thay bằng
     ba câu dưới (hết caller thì dọn luôn bản cũ, đừng để hai nghĩa cùng sống trong từ điển). */
  'Moved off clip {owner}. It is still burned into every exported clip it overlaps; click to hand its linkage to {clip}.': 'Đã kéo khỏi clip {owner}. Nó vẫn được in vào mọi clip xuất mà nó đè lên; bấm để chuyển liên kết sang {clip}.',
  'Moved off clip {owner}, so it no longer follows any clip when the timeline moves. It is still burned into every exported clip it overlaps.': 'Đã kéo khỏi clip {owner} nên không còn đi theo clip nào khi timeline xê dịch. Nó vẫn được in vào mọi clip xuất mà nó đè lên.',
  'Moved off clip {owner} - still burned into the clips it overlaps, but it follows no clip when the timeline moves': 'Đã kéo khỏi clip {owner} — vẫn được in vào những clip nó đè lên, nhưng không đi theo clip nào khi timeline xê dịch',
  'Not attached to any clip yet, so it will not be exported. Click to attach it to {clip}.': 'Chưa gắn vào clip nào, nên sẽ không được xuất. Bấm để gắn vào {clip}.',
  'Not attached to any clip, so it will not be exported. Drag it over a clip on the video track first.': 'Chưa gắn vào clip nào, nên sẽ không được xuất. Kéo nó lên một clip trên track video trước.',
  'Re-attach this item to the clip under it': 'Gắn lại mục này vào clip bên dưới',
  'Attach this item to a clip': 'Gắn mục này vào một clip',
  MOVED: 'ĐÃ DỜI',
  NO_CLIP: 'CHƯA GẮN',
  'Overlay item': 'Mục lớp phủ',
  'Overlay Item': 'Mục lớp phủ',
  '{start} for {duration}s': '{start} trong {duration}s',
  'Not attached to a clip - it will not be exported': 'Chưa gắn vào clip - sẽ không được xuất',
  'Drag to move, drag an edge to trim, Escape to cancel': 'Kéo để di chuyển, kéo mép để cắt tỉa, Escape để huỷ',
  // DẢI SÓNG ÂM THẬT trên lane nhạc (mũi F1, 30/08) và trên THẺ CLIP (mũi F13, 31/08).
  // Mỗi nguyên nhân MỘT câu — nếp §I-9. Câu gộp cũ («dài hơn 10 phút, HOẶC chính là file video»)
  // đã bỏ: nó đúng cho hai lý do và im lặng cho hai lý do còn lại, nên người đọc không biết mình
  // đang chờ một thứ sắp tới hay một thứ không bao giờ tới.
  'This file has no audio track, so there is no waveform to draw.':
    'File này không có luồng âm thanh, nên không có sóng để vẽ.',
  'No waveform in browser: this file is longer than 30 minutes.':
    'Không vẽ sóng trên trình duyệt: file này dài hơn 30 phút.',
  'No waveform: this file is over 1 GB, and reading it whole would stall the app.':
    'Không vẽ sóng: file này nặng hơn 1 GB, đọc trọn nó sẽ làm app đứng.',
  'Audio export requires the desktop app.': 'Xuất âm thanh cần dùng bản cài desktop.',
  'Stop audio export': 'Dừng xuất âm thanh',
  'Audio tracks exported': 'Đã xuất các dải âm thanh',
  'Export audio tracks (WAV)': 'Xuất các dải âm thanh (WAV)',
  'Export audio tracks as a 48 kHz stereo float WAV, including gaps and tails. Embedded video audio is excluded.':
    'Xuất các dải ở hàng Audio thành WAV stereo float 48 kHz, giữ khoảng trống và phần đuôi. Không gồm tiếng còn nằm trong video.',
  'Could not read the waveform of this file': 'Không đọc được sóng âm của file này',
  'Reading the waveform...': 'Đang đọc sóng âm...',

  /* ── Cut · Tắt tiếng clip + Tách âm thanh (mũi F13, 31/08 — việc ③ của Đại ca) ───
     «Tách âm thanh» dùng đúng chữ CapCut tiếng Việt đang dùng, vì đó là thao tác Đại ca gọi tên
     khi giao việc và người dựng nào cũng đã quen tay với nó ở app kia. */
  'Mute this clip': 'Tắt tiếng clip này',
  'Unmute this clip': 'Bật lại tiếng clip này',
  'Detach audio': 'Tách âm thanh',
  'Mute {tag}': 'Tắt tiếng {tag}',
  'Unmute {tag}': 'Bật lại tiếng {tag}',
  'MUTED: this clip is written with -an, so the exported file has no audio at all. Click to bring its sound back.':
    'ĐANG TẮT TIẾNG: clip này được ghi kèm -an, nên file xuất ra không có tiếng nào cả. Bấm để trả tiếng lại.',
  'Mute this clip: the exported file is written without the source audio (-an). Only this clip is affected.':
    'Tắt tiếng clip này: file xuất ra được ghi không kèm tiếng gốc (-an). Chỉ clip này bị ảnh hưởng.',
  'Only a real clip can have its audio detached. Turn the master bar into a clip first.':
    'Chỉ clip thật mới tách được tiếng. Hãy biến thanh master thành clip trước đã.',
  'The video for {tag} is not loaded, so its audio cannot be detached.':
    'Video của {tag} chưa được nạp, nên không tách được tiếng của nó.',
  '{tag} has no audio track, so there is nothing to detach.':
    '{tag} không có luồng âm thanh, nên không có gì để tách.',
  'The audio of {tag} is already on the audio track.':
    'Tiếng của {tag} đã nằm trên lane âm thanh rồi.',
  /* ── Cut · Tiếng tách ra có HÀNG RIÊNG trên lane Audio (mũi TIẾNG, 31/08 — lỗi ②③) ────
     «Đã tách tiếng» viết HOA vì nó là một huy hiệu trên thẻ clip, cùng nếp với MUTED/KEEP. Câu
     dài nói ĐỦ BA điều người dựng cần biết ngay lúc ấy: tiếng đi đâu, ở đó làm được gì, và clip
     giờ ra sao — vì đây chính là ba câu hỏi Đại ca đặt ra khi báo lỗi. */
  'AUDIO DETACHED': 'ĐÃ TÁCH TIẾNG',
  "Audio detached: this clip's sound now lives on the audio track below, where it can be moved and trimmed on its own. The clip itself is silent.":
    'Đã tách tiếng: tiếng của clip này giờ nằm trên lane âm thanh phía dưới, ở đó dời được và tỉa được riêng. Bản thân clip đã câm.',
  'The original sound of this clip, moved down here. The clip itself is muted.':
    'Tiếng gốc của clip này, đã dời xuống đây. Bản thân clip đã bị tắt tiếng.',
  /* ── Cut · Khử ồn theo clip (mũi F4, 31/08 — thứ Đại ca nêu ĐẦU danh sách) ───────────
     «Khử ồn» chứ không «giảm nhiễu»: người dựng gọi cái này là ồn (tiếng gió, ồn sân lễ), còn
     «nhiễu» trong tiếng Việt dựng phim thường là hạt trên HÌNH. Bốn nấc viết HOA vì chúng nằm
     trong một SegmentedControl, cùng nếp với FAST COPY / FRAME EXACT. */
  'Noise reduction': 'Khử ồn',
  'Wind, air-con, the generator outside. Start at MEDIUM: too strong kills the room and the voice starts to sound like a phone call.':
    'Tiếng gió, điều hoà, máy phát ngoài sân. Bắt đầu từ VỪA: khử mạnh quá là mất tiếng vọng của phòng, và giọng nói bắt đầu nghe như qua điện thoại.',
  /* `OFF` và `Original` KHÔNG khai lại ở đây — cả hai đã có mục riêng trong từ điển (`OFF: 'TẮT'`
     ở khối mũi C, `Original: 'Gốc'` ở khối so sánh trước/sau) và khai lần hai là `tsc` đỏ ngay
     tại đây (TS1117). Đúng cái đánh đổi đã ghi ở đầu file: hai chỗ khác nghĩa mà trùng chữ tiếng
     Anh thì dùng chung một bản dịch. */
  LIGHT: 'NHẸ',
  MEDIUM: 'VỪA',
  STRONG: 'MẠNH',
  'This clip is muted': 'Clip này đang tắt tiếng',
  'The exported file carries no source audio at all, so there is nothing for the noise reduction to work on. Unmute the clip to hear it.':
    'File xuất ra không có tiếng gốc nào cả, nên khử ồn không có gì để làm việc. Bật lại tiếng clip thì mới nghe được.',
  'will be re-encoded': 'sẽ nén lại',
  /* ── Cut · Per-clip stabilisation ─────────────────────────────────────────────────────
     «Chống rung» chứ không «ổn định hình»: người quay gọi cái này là chống rung, và nút trên
     máy quay của họ cũng ghi thế. `OFF` · `LIGHT` · `MEDIUM` · `STRONG` KHÔNG khai lại ở đây —
     cả bốn đã có mục riêng trong từ điển (khối khử ồn ngay trên), và từ điển này là MỘT object
     literal nên khai lần hai là `tsc` đỏ ngay tại đây (TS1117).
     HAI CÂU GIÁ viết ĐỦ chứ không rút gọn: cả hai đều là thứ Đại ca chỉ phát hiện SAU khi
     render nếu ở đây nói cụt — một cái mất thời gian, một cái mất mép hình. */
  Stabilise: 'Chống rung',
  'For handheld shots that wobble. This reads the whole clip once to measure the camera path, then cuts - so this clip takes about 4.6x as long as a normal one.':
    'Cho những cú cầm tay bị rung. App phải xem hết clip này một lượt để đo đường đi của máy quay rồi mới cắt — nên clip này lâu gấp khoảng 4,6 lần một clip thường.',
  'The edges of the picture': 'Mép hình',
  'Rendering...': 'Đang dựng...',
  /* ── Cut · Chuẩn âm lượng cả băng (mũi F5, 31/08 — «hết cảnh mỗi bản giao một mức to nhỏ
     khác nhau») ────────────────────────────────────────────────────────────────────────────
     «Cân tiếng» chứ không «chuẩn hoá âm lượng» trên nhãn chặng: nó phải đọc được trong một
     liếc mắt trên một dòng đang chạy. Câu giải thích thì viết đủ, vì đó là chỗ nói ra CÁI GIÁ
     (một lượt đọc hết băng) — thứ mà giấu đi là để người chờ giao băng tưởng app treo. */
  'Normalise loudness across the whole reel': 'Chuẩn âm lượng cho cả băng',
  'Two passes: one listens to the whole reel to measure it, the second sets the level. Only merged reels are levelled - separate clips are left alone on purpose.':
    'Hai lượt: lượt đầu nghe hết băng để đo, lượt sau mới nắn theo số đo. Chỉ băng đã nối (nhóm gộp) mới được cân — clip rời thì cố ý để nguyên.',
  '-14 LUFS - YouTube, Facebook, TikTok': '−14 LUFS — YouTube, Facebook, TikTok',
  '-23 LUFS - broadcast (EBU R128)': '−23 LUFS — phát sóng (EBU R128)',
  Denoised: 'Đã khử ồn',
  'This build cannot render a preview clip.': 'Bản dựng này không tạo được mẩu nghe thử.',
  'The preview clip could not be made': 'Không tạo được mẩu nghe thử',
  /* ── Cut · Per-clip colour LUT ───────────────────────────────────────────────────────
     «Màu» chứ không «LUT» trên nhãn khối: người dựng nói «cân màu clip này», còn «LUT» là chữ
     của kỹ thuật — nó vẫn xuất hiện trong câu giải thích và trong tooltip của thẻ clip, chỗ mà
     độ chính xác đáng giá hơn sự quen tai.
     TÊN LUT CỦA KHO KHÔNG vào bảng này: chúng là tên riêng của phim và của tác giả bộ LUT, và nhãn
     được SUY bằng `lutLabel()` chứ không đi qua `t()` — cùng luật đã ghi ở khối LUT của Retouch
     phía trên. `Strength`, `Show fewer`, `Show all ({count})` và `Original` cũng KHÔNG khai lại
     ở đây: cả bốn đã có mục riêng trong từ điển, và từ điển này là MỘT object literal nên khai
     lần hai là `tsc` đỏ ngay tại đây (TS1117). */
  Colour: 'Màu',
  'No colour yet': 'Chưa cân màu',
  'Remove colour': 'Bỏ màu clip này',
  'Search {count} colours': 'Tìm trong {count} màu',
  'No colour matches that.': 'Không có màu nào khớp.',
  'With colour': 'Đã cân màu',
  'The colour swatch could not be made': 'Không dựng được ô mẫu màu',
  'Colour LUT "{name}" at {strength}%. Set it in the clip panel on the right.':
    'LUT màu "{name}" ở mức {strength}%. Chỉnh ở bảng clip bên phải.',
  'Drag to move the moment this overlay appears': 'Kéo để đổi thời điểm lớp phủ này xuất hiện',
  /* Ô phụ đề trên timeline (mũi F14) — ba câu RIÊNG chứ không mượn của lớp phủ: đối tượng ở
     đây là MỘT DÒNG THOẠI, và người dựng phải đọc ra ngay là mình đang dời câu chứ không phải
     dời cả clip. */
  'Drag to move this line, drag an edge to change how long it shows': 'Kéo để dời cả câu, kéo mép để câu hiện lâu hơn hay ngắn lại',
  'Drag to change when this line appears': 'Kéo để đổi lúc câu này hiện ra',
  'Drag to change when this line disappears': 'Kéo để đổi lúc câu này biến mất',
  'Drag to move the moment this overlay disappears': 'Kéo để đổi thời điểm lớp phủ này biến mất',
  'Delete this overlay': 'Xoá lớp phủ này',

  /* ── Cut · Overlay Inspector (21/08) ───
     OVERLAY / Text / Image / Opacity KHÔNG khai lại ở đây — bốn khoá đó đã sống ở khối Design
     phía trên (Opacity = «Độ mờ đục») và từ điển này là MỘT object literal: khai lần hai là
     TS1117. Inspector dùng chung bản dịch cũ. */
  'Double-click the text on the picture to edit it; drag a corner handle to resize.': 'Nháy đúp vào chữ trên khung hình để sửa; kéo tay nắm ở góc để đổi cỡ.',

  /* ── Gộp cuối phiên 3 (23/08): EXIF khi giao khách · lô gallery · gate gộp ─── */
  'As shot': 'Như máy chụp',
  'Camera info': 'Thông tin máy ảnh',
  'Camera info in the file': 'Thông tin máy ảnh trong file',
  'Camera info is stripped from gallery photos: no maker note, no body or lens serial number, no GPS. Capture date and exposure settings stay.': 'Ảnh trong gallery đã gỡ thông tin máy: không còn ghi chú riêng của hãng, không số seri thân máy hay ống kính, không GPS. Ngày chụp và thông số phơi sáng vẫn giữ.',
  'Cleaned': 'Đã dọn',
  'Copies the whole EXIF block of the source photo — camera serial number included.': 'Chép nguyên khối EXIF của ảnh gốc — kể cả số seri máy ảnh.',
  'Drops everything except the colour profile and the orientation flag.': 'Bỏ hết, chỉ giữ hồ sơ màu và cờ hướng ảnh.',
  'Every channel keeps the full EXIF of the source photo, camera serial number included. Change it per channel in “Edit template…”.': 'Mọi kênh đang giữ nguyên EXIF của ảnh gốc, kể cả số seri máy ảnh. Đổi riêng từng kênh trong «Sửa khuôn…».',
  'Keeps the capture date, exposure and lens; drops the maker note, the body and lens serial number and GPS.': 'Giữ ngày chụp, thông số phơi sáng và ống kính; bỏ ghi chú riêng của hãng, số seri thân máy và ống kính, và GPS.',
  'Stripped': 'Bỏ sạch',
  'This engine build cannot strip camera info — every channel will carry the camera model and serial number. Restart the engine.': 'Bản engine này chưa gỡ được thông tin máy ảnh — mọi kênh sẽ mang theo đời máy và số seri. Hãy khởi động lại engine.',
  'This engine build copies the full EXIF of the source photo, camera serial number included. Restart the engine to be able to drop it.': 'Bản engine này chép nguyên EXIF của ảnh gốc, kể cả số seri máy ảnh. Khởi động lại engine để gỡ được.',
  'This engine build still copies camera info (model, serial number) into the gallery photos. Restart the engine to strip it.': 'Bản engine này vẫn chép thông tin máy ảnh (đời máy, số seri) vào ảnh gallery. Khởi động lại engine để gỡ.',
  'no camera info': 'không kèm thông tin máy',
  'no metadata': 'không kèm dữ liệu ẩn',
  '{n} of {total} channels drop the camera info (maker note, body and lens serial number, GPS). Change it per channel in “Edit template…”.': '{n}/{total} kênh đã gỡ thông tin máy ảnh (ghi chú riêng của hãng, số seri thân máy và ống kính, GPS). Đổi riêng từng kênh trong «Sửa khuôn…».',


  /* ── Cut · Nhiều nguồn (21/08) ─── */
  'Up to {max} sources - {n} video(s) were left out.': 'Tối đa {max} nguồn — {n} video phải bỏ lại.',
  'Adding a source turns off log mode - the CSV clips stay, but no more logs can be imported while several sources are open.': 'Thêm nguồn sẽ tắt chế độ log — clip từ CSV giữ nguyên, nhưng không nhập thêm log được khi đang mở nhiều nguồn.',
  'A CSV log matches ONE source - {n} sources are open, so cut by hand in CUSTOM.': 'Nhật ký CSV chỉ khớp MỘT nguồn — đang mở {n} nguồn, cắt bằng tay ở bước CUSTOM.',
  'A CSV log matches ONE source - {n} are open': 'Log CSV chỉ khớp MỘT nguồn — đang mở {n}',
  REMOVE: 'GỠ',
  'Join clips from different sources into ONE file. They will be normalised and re-encoded so the joins stay playable.': 'Nối clip từ nhiều nguồn thành MỘT file. Các clip sẽ được chuẩn hoá và nén lại để hình, tiếng không hỏng ở điểm nối.',
  'Merge every video clip and full source on the track into ONE exported file': 'Gộp mọi clip video và toàn bộ nguồn trên timeline thành MỘT file xuất',
  'MERGE ALL needs the real length of {name} - wait for the source to finish loading.': 'GỘP TẤT CẢ cần độ dài thật của {name} — hãy đợi nguồn tải xong.',
  'Source {name} was not found at {path} - pick it again with LOAD_VIDEO.': 'Không thấy nguồn {name} ở {path} — bấm LOAD_VIDEO chọn lại.',
  'SPLIT needs the real length of {name} - the probe has not come back yet. Wait a moment, then cut.': 'SPLIT cần độ dài thật của {name} — probe chưa về. Đợi một nhịp rồi hãy cắt.',
  'MUTED - it is neither previewed nor mixed into the clip. Plays {window} of the file when unmuted.': 'ĐÃ TẮT TIẾNG - không xem trước và không trộn vào clip. Phát đoạn {window} của file khi bật tiếng lại.',
  'Plays {window} of the file, at {volume}% volume': 'Phát đoạn {window} của file, âm lượng {volume}%',
  'On the timeline at {time}': 'Trên timeline tại {time}',
  'Drag to skip further into the music file before it starts playing': 'Kéo để bỏ qua thêm phần đầu file nhạc trước khi bắt đầu phát',
  'Drag to change how much of the music file plays': 'Kéo để đổi độ dài phần file nhạc được phát',
  'Volume for {name}': 'Âm lượng của {name}',
  MUTE: 'TẮT',
  'Delete this track': 'Xoá track này',
  'In:': 'Vào:',
  'Fade in for {name}': 'Fade vào của {name}',
  'How long the music takes to reach full volume': 'Thời gian nhạc tăng dần tới âm lượng đầy đủ',
  'Out:': 'Ra:',
  'Fade out for {name}': 'Fade ra của {name}',
  'How long the music takes to fade to silence at the end': 'Thời gian nhạc giảm dần về im lặng ở cuối',
  'unknown error': 'lỗi không rõ',
  'Added to "{clip}", which is set to SKIP - it will not be exported until you tick KEEP on that clip.': 'Đã thêm vào "{clip}", clip này đang đặt BỎ - sẽ không được xuất cho tới khi bạn tích GIỮ trên clip đó.',
  'Could not read the length of {name}. Placed at {seconds}s - drag its right edge to set the real length.': 'Không đọc được độ dài của {name}. Đã đặt {seconds}s - kéo mép phải để đặt độ dài thật.',
  'Could not open the audio picker: {error}': 'Không mở được hộp chọn file âm thanh: {error}',
  'Could not read {name} as an image, so it was not added.': 'Không đọc được {name} dưới dạng ảnh, nên chưa thêm.',
  'Could not open the image picker: {error}': 'Không mở được hộp chọn ảnh: {error}',
  // ── Cột tuỳ chọn Download (20/08) ──
  'subtitles': 'phụ đề',
  'cover image': 'ảnh bìa',
  'video ID': 'mã video',
  'off': 'tắt',
  /* CHỮ THƯỜNG, đứng cùng «tắt» và «trống» (mũi B, 29/08). Ba nhóm gập trong cột Tuỳ chọn tải
     dùng chung một ô tóm tắt ở cuối hàng tiêu đề; đo được ở cả hai cỡ cửa sổ thì hai ô viết
     thường («tắt», «trống») còn ô giữa viết hoa («Tự động»), tức ba mảnh cùng loại mà mắt
     đọc ra ba giọng. Chúng là MẢNH TRẠNG THÁI chứ không phải câu, nên luật là chữ thường —
     và cả khoá tiếng Anh cũng đổi theo để hai ngôn ngữ không lệch nhau ở đúng chỗ này. */
  'automatic': 'tự động',
  // ── Màu clip + phím tắt B/A (20/08) ──
  'CLIP COLOUR': 'MÀU CLIP',
  'No colour': 'Bỏ màu',
  'Pink': 'Hồng',
  'Grey': 'Xám',
  'Recolor clip': 'Đổi màu clip',
  'Select tool': 'Công cụ chọn',
  'Blade tool': 'Công cụ dao cắt',
  'SELECT (A): click to pick a clip, drag to move it.': 'CHỌN (A): bấm để chọn clip, kéo để dời clip.',
  // Lời hứa của nút DAO CẮT viết lại 30/08: câu cũ chỉ nói được MỘT việc («cắt tại điểm bấm») và
  // không hề nhắc thanh REC, nên hai việc còn lại — nam châm hít vào REC, và kéo REC trong lúc
  // vẫn cầm dao — không có chỗ nào nói ra. Người dùng phải đọc được luật trước khi bấm.
  'BLADE (B): click a clip to cut it there. Within 8 px of the REC line the cut snaps exactly onto it. Drag REC on the ruler, or hold Alt to drag it over a clip. Escape or A goes back to the arrow.':
    'DAO CẮT (B): bấm vào clip là cắt ngay tại điểm bấm. Cách thanh REC trong 8 px thì nhát cắt hít đúng vào REC. Kéo REC ở hàng thước, hoặc giữ Alt để kéo REC ngay trên clip. Escape hoặc A quay về mũi tên.',
  // ── Giải phóng dung lượng + phiên canvas (20/08) ──
  'Design session restored: {n} images or logos lost their source file.': 'Đã khôi phục phiên thiết kế — {n} ảnh/logo không còn ở chỗ cũ.',
  'What the app has left behind. Your photos, presets and AI models are never touched.': 'Những gì app để lại. Ảnh, preset và model AI của Đại ca không bao giờ bị đụng tới.',
  'Rescan': 'Quét lại',
  'Measuring…': 'Đang đo…',
  'Confirm, free {size}': 'Xác nhận xoá {size}',
  'kept': 'giữ lại',
  'Freed {size}.': 'Đã giải phóng {size}.',
  'Could not free that: {error}': 'Không dọn được: {error}',
  'Reclaimable right now: {size}': 'Có thể giải phóng ngay: {size}',
  'Engine image cache (RAM)': 'Bộ nhớ đệm ảnh của engine (RAM)',
  'Frees held sessions. The open photo re-renders in about a second.': 'Nhả các phiên đang giữ. Ảnh đang mở render lại khoảng 1 giây.',
  'Temporary design layers': 'Lớp thiết kế tạm',
  'Rebuilt on the next export — the source of truth is the design document.': 'Lần xuất sau tự dựng lại — nguồn chân lý là tài liệu thiết kế, không phải tấm PNG này.',
  'Embedded browser cache': 'Cache trình duyệt nhúng',
  'Only web assets the app itself re-downloads.': 'Chỉ là tài nguyên web mà chính app tự tải lại.',
  'Fast Cut staging folders': 'Thư mục tạm Fast Cut',
  'Only folders older than 24 hours — a render running right now is left alone.': 'Chỉ thư mục cũ hơn 24 giờ — lượt render đang chạy được để yên.',
  'Download temp folder': 'Thư mục tạm Download',
  'MiniMax temporary previews': 'Preview tạm MiniMax',
  'Orphaned preview frames older than 24 hours. Model packs and finished videos are never touched.':
    'Khung preview mồ côi quá 24 giờ. Gói model và video hoàn thành không bao giờ bị đụng tới.',
  'The hidden .retouch-download-tmp folder left in your download folder.': 'Thư mục ẩn .retouch-download-tmp nằm lại trong thư mục tải về.',
  'Imported photos': 'Ảnh đã nhập',
  'These are original photos your presets point at. Open the folder and choose yourself.': 'Đây là ảnh GỐC mà preset đang trỏ tới. Muốn dọn thì mở thư mục và tự chọn.',
  'Shared library': 'Kho chung',
  'Cleaned by its own sweep tool with a dry run, never by a delete button.': 'Dọn bằng công cụ quét riêng của nó (có chạy thử trước), không bao giờ bằng một nút xoá.',
  'Presets and knob table': 'Preset và bảng núm',
  'Your own work. Never removed by this screen.': 'Công sức của Đại ca. Màn hình này không bao giờ xoá.',
  'App settings': 'Thiết lập app',
  'Holds your API key and chosen output folders — kept on purpose.': 'Chứa khoá API và thư mục lưu đã chọn — cố ý giữ lại.',
  'Split the clip under the playhead in two': 'Tách đôi clip dưới đầu phát',
  // ── MERGE nhóm gộp (19/08) ──
  MERGE: 'GỘP',
  UNMERGE: 'GỠ GỘP',
  MERGED: 'ĐÃ GỘP',
  'Join the selected clips into ONE exported file, in timeline order': 'Nối các clip đang chọn thành MỘT file xuất, theo thứ tự trên timeline',
  'Cmd-click (Ctrl on Windows) two or more clips, or Shift-click to take a whole run': 'Bấm ⌘ (Ctrl trên Windows) vào từ hai clip trở lên, hoặc Shift-click để chọn cả dải',
  'Merge all sources': 'Gộp tất cả nguồn',
  '{name} luminance': 'Độ sáng kênh {name}',
  'Break this merge group apart - each clip goes back to its own file': 'Tháo nhóm gộp này - mỗi clip trở lại một file riêng',
  'In a merge group: clips with this badge are cut and joined into ONE file, in timeline order. Select one and press UNMERGE to split them apart again.': 'Thuộc nhóm gộp: các clip mang huy hiệu này được cắt rồi nối thành MỘT file, theo thứ tự timeline. Chọn một clip và bấm GỠ GỘP để tháo ra.',
  'This row is a merged group: the clips are cut and joined into one file, in timeline order': 'Hàng này là nhóm gộp: các clip được cắt rồi nối thành một file, theo thứ tự timeline',
  'Import a cut list first - there is no clip to split': 'Nhập danh sách cắt trước - chưa có clip nào để tách',
  'Move the playhead inside a clip to split it. It is over a gap, or too close to a clip edge.': 'Đưa đầu phát vào trong một clip để tách. Nó đang ở khoảng trống, hoặc quá sát mép clip.',
  'Delete the selected clip or layer': 'Xoá clip hoặc lớp đang chọn',
  DELETE: 'XOÁ',
  'Keep or skip every clip in the cut list. Section headers and the source bar are never ticked - exporting either would write the same footage twice.': 'Giữ hoặc bỏ qua mọi clip trong danh sách cắt. Tiêu đề mục và thanh video gốc không bao giờ được tích - xuất chúng sẽ ghi cùng một đoạn phim hai lần.',
  Magnet: 'Nam châm',
  MAGNET: 'NAM CHÂM',
  Snap: 'Bắt dính',
  SNAP: 'BẮT DÍNH',
  Linkage: 'Liên kết',
  LINKAGE: 'LIÊN KẾT',
  'Fit the whole source in view': 'Vừa toàn bộ video gốc trong khung nhìn',
  'Timeline zoom': 'Thu phóng timeline',
  '{px} px per second': '{px} px mỗi giây',
  TRACKS: 'TRACK',
  Overlay: 'Lớp phủ',
  'Add text or an image over the clip at the playhead. That clip is re-encoded instead of copied.': 'Thêm chữ hoặc ảnh lên clip tại đầu phát. Clip đó sẽ được nén lại thay vì sao chép luồng.',
  'Add an overlay': 'Thêm lớp phủ',
  '+ Text': '+ Chữ',
  '+ Image': '+ Ảnh',
  Video: 'Video',
  Audio: 'Âm thanh',
  'Add a music file under the clip at the playhead. That clip is re-encoded instead of copied.': 'Thêm file nhạc dưới clip tại đầu phát. Clip đó sẽ được nén lại thay vì sao chép luồng.',
  'Add an audio file': 'Thêm file âm thanh',

  /* ── Cut · Thẻ clip trên timeline ─── */
  'set to frame-exact': 'đặt chính xác từng khung',
  'it carries an overlay and music': 'clip có lớp phủ và nhạc nền',
  'it carries an overlay or caption': 'clip có lớp phủ hoặc chú thích',
  'it carries music': 'clip có nhạc nền',
  'CSV row {row}': 'Dòng CSV {row}',
  'Product: {product}': 'Sản phẩm: {product}',
  'Output name: {name}': 'Tên file xuất: {name}',
  'Source video on the track. Length is still being measured.': 'Video gốc đang nằm trên track. Đang đo độ dài.',
  'Source {start} - {end} ({duration})': 'Nguồn {start} - {end} ({duration})',
  'Section header covering row(s) {rows} — excluded from export by default': 'Tiêu đề mục bao các dòng {rows} — mặc định loại khỏi bản xuất',
  'Re-encoded, not copied ({reason}). Slower, and only this clip is affected.': 'Nén lại, không sao chép luồng ({reason}). Chậm hơn, và chỉ ảnh hưởng clip này.',
  'A stream copy starts {drift}s before the requested in-point (the previous keyframe).': 'Sao chép luồng bắt đầu sớm {drift}s trước điểm vào yêu cầu (keyframe liền trước).',
  'Included in the export': 'Có trong bản xuất',
  'Excluded from the export': 'Loại khỏi bản xuất',
  'Use H:MM:SS or H:MM:SS.ss': 'Nhập dạng H:MM:SS hoặc H:MM:SS.ss',
  'Out must be at least {min}s after in': 'Điểm ra phải sau điểm vào ít nhất {min}s',
  'Past the end of the source ({end})': 'Vượt quá cuối video gốc ({end})',
  'Drag to move this clip\'s in-point in the source.': 'Kéo để dời điểm vào của clip này trong video gốc.',
  'Drag to move this clip\'s out-point in the source.': 'Kéo để dời điểm ra của clip này trong video gốc.',
  'It can go anywhere in the master, including outside the span the CSV row described.': 'Có thể đặt bất kỳ đâu trong video gốc, kể cả ngoài khoảng mà dòng CSV mô tả.',
  'MAGNET is on, so this clip keeps its place and every clip after it slides to stay butted up.': 'NAM CHÂM đang bật, nên clip này giữ nguyên chỗ và mọi clip phía sau trượt theo để vẫn sát nhau.',
  'MAGNET is off, so only this clip changes; the others stay where they are.': 'NAM CHÂM đang tắt, nên chỉ clip này thay đổi; các clip khác giữ nguyên chỗ.',
  'Escape cancels.': 'Escape để huỷ.',
  MASTER: 'GỐC',
  'WARNING: this is a section header covering row(s) {rows}. It is queued for export, so that footage will be written twice - once here and once by the rows inside it. Click to untick.': 'CẢNH BÁO: đây là tiêu đề mục bao các dòng {rows}. Nó đang được xếp để xuất, nên đoạn đoạn phim đó sẽ bị ghi hai lần - một lần ở đây và một lần bởi các dòng bên trong. Bấm để bỏ chọn.',
  'A section header containing other rows. Exporting it would write the same footage twice - clicking KEEP will ask you to confirm.': 'Tiêu đề mục chứa các dòng khác. Xuất nó sẽ ghi cùng một đoạn đoạn phim hai lần - bấm GIỮ sẽ hỏi xác nhận.',
  KEEP: 'GIỮ',
  SKIP: 'BỎ',
  'Section header covering row(s) {rows}. Excluded from the export by default so its children\'s footage is not written twice.': 'Tiêu đề mục bao các dòng {rows}. Mặc định loại khỏi bản xuất để đoạn phim của các dòng con không bị ghi hai lần.',
  'This clip has add-ins or is set to frame-exact, so it is re-encoded instead of copied. Slower, and only this clip is affected.': 'Clip này có phần thêm vào hoặc đặt chính xác từng khung, nên được nén lại thay vì sao chép luồng. Chậm hơn, và chỉ ảnh hưởng clip này.',
  ENC: 'NÉN',
  'A stream copy starts {drift}s before the requested in-point (the previous keyframe). Switch this clip to frame-exact if that matters.': 'Sao chép luồng bắt đầu sớm {drift}s trước điểm vào yêu cầu (keyframe liền trước). Chuyển clip này sang chính xác từng khung nếu điều đó quan trọng.',
  'Remove {tag} from the timeline': 'Gỡ {tag} khỏi timeline',
  'Remove this clip from the timeline': 'Gỡ clip này khỏi timeline',
  'Rename {tag}': 'Đổi tên {tag}',
  'Rename this step': 'Đổi tên bước này',
  'Step name': 'Tên bước',
  MEASURING: 'ĐANG ĐO',
  'Length {length}s. Click to type this clip\'s in and out points in the source.': 'Dài {length}s. Bấm để nhập điểm vào và ra của clip này trong video gốc.',
  'Not in this video': 'Không có trong video này',
  'This clip starts at {start}, but {name} is only {length} long. There is no footage here to trim. Load the master this log was written for, or delete the row.': 'Clip này bắt đầu tại {start}, nhưng {name} chỉ dài {length}. Không có đoạn phim ở đây để cắt tỉa. Nạp đúng video gốc mà nhật ký này được viết cho, hoặc xoá dòng này.',
  'the loaded video': 'video đang nạp',
  OK: 'OK',
  'Export this section header?': 'Xuất tiêu đề mục này?',
  'It covers row(s) {rows}, which are exported as clips of their own. Keeping it writes that footage a second time, under its own filename.': 'Nó bao các dòng {rows}, vốn đã được xuất thành clip riêng. Giữ nó sẽ ghi đoạn đoạn phim đó thêm lần nữa, dưới tên file riêng.',
  'KEEP ANYWAY': 'VẪN GIỮ',
  'Source in / out': 'Điểm vào / ra nguồn',
  'Source in-point': 'Điểm vào nguồn',
  'Source out-point': 'Điểm ra nguồn',
  'How this clip is cut': 'Cách cắt clip này',
  'Measured: a copy of this clip starts {drift}s early.': 'Đã đo: bản sao chép luồng của clip này bắt đầu sớm {drift}s.',
  DEFAULT: 'MẶC ĐỊNH',
  'Use the batch setting in the render dialog.': 'Dùng thiết lập chung trong hộp thoại render.',
  'Lossless and fast, but the cut can only begin on a keyframe, so it may open slightly early.': 'Không mất chất lượng và nhanh, nhưng vết cắt chỉ bắt đầu được tại keyframe, nên có thể mở sớm một chút.',
  EXACT: 'CHÍNH XÁC',
  'Re-encodes this clip only, so the in-point is exact. Slower, and quality drops slightly.': 'Chỉ nén lại clip này, nên điểm vào chính xác. Chậm hơn, và chất lượng giảm nhẹ.',
  'APPLY TRIM': 'ÁP DỤNG CẮT TỈA',

  /* ── Cut · Header, chip NO_FFMPEG, lý do chặn render, nạp nguồn ─── */
  'FFmpeg is missing: clips cannot be cut until FFmpeg is installed. You can still build the cut list and save a script.': 'Thiếu FFmpeg: không cắt được clip cho tới khi cài FFmpeg. Vẫn có thể dựng danh sách cắt và lưu script.',
  'Install it, make sure it is on the PATH, then restart the app.': 'Cài FFmpeg, đảm bảo nó có trong PATH, rồi khởi động lại app.',
  'This build cannot run FFmpeg. Use EXPORT_SCRIPT and run the file on a machine with FFmpeg, or open the desktop app.': 'Bản build này không chạy được FFmpeg. Dùng XUẤT SCRIPT rồi chạy file đó trên máy có FFmpeg, hoặc mở app desktop.',
  'No clip is marked KEEP. Import a shooting log or tick at least one clip.': 'Chưa có clip nào đánh dấu GIỮ. Nhập nhật ký quay (CSV) hoặc tích ít nhất một clip.',
  'Choose an output folder first - the folder button in this bar, or CONTROL_CENTER.': 'Chọn thư mục xuất trước - nút thư mục trên thanh này, hoặc CONTROL_CENTER.',
  'FFmpeg is missing - clips cannot be cut until FFmpeg is installed': 'Thiếu FFmpeg - không cắt được clip cho tới khi cài FFmpeg',
  'unknown size': 'không rõ dung lượng',
  '{name} is too large for this build ({size}). Open the desktop app.': '{name} quá lớn với bản build này ({size}). Mở app desktop.',
  'Could not read {name}. The file may be unreadable or still copying.': 'Không đọc được {name}. File có thể hỏng hoặc đang được sao chép dở.',
  '{name} is on the timeline, but its length is not known yet - timecodes cannot be checked against it.': '{name} đã lên timeline nhưng chưa biết độ dài - chưa đối chiếu được timecode với nó.',
  'No preview for this format - FFmpeg can still cut {name}.': 'Định dạng này không xem trước được - FFmpeg vẫn cắt được {name}.',
  '{name} is now the source for the {count} clip(s) already on the timeline. No source bar is drawn over an imported cut list.': '{name} giờ là nguồn cho {count} clip đã có trên timeline. Không vẽ thanh nguồn đè lên danh sách cắt đã nhập.',
  '{name} loaded. Clips will be saved to {folder}.': 'Đã nạp {name}. Clip sẽ lưu vào {folder}.',
  'Could not open the video: {error}': 'Không mở được video: {error}',
  'Output folder: {folder}': 'Thư mục xuất: {folder}',
  'Could not open the folder picker: {error}': 'Không mở được hộp chọn thư mục: {error}',
  'Output folder: {folder} - click to change': 'Thư mục xuất: {folder} - bấm để đổi',
  'Choose the folder the clips are written into': 'Chọn thư mục ghi các clip',
  'Choose output folder': 'Chọn thư mục xuất',
  'Clear the current project?': 'Xoá dự án hiện tại?',
  'The source, the cut list and every add-in on the timeline are removed. Files already written stay on disk.': 'Video gốc, danh sách cắt và mọi thành phần thêm trên timeline sẽ bị gỡ. File đã ghi vẫn còn trên đĩa.',
  'Clear project': 'Xoá dự án',
  'Clear the current project': 'Xoá dự án hiện tại',
  'Stop the render. Clips already written stay; the half-written one is discarded.': 'Dừng render. Clip đã ghi xong vẫn giữ; clip đang ghi dở bị bỏ.',
  'Stop the render': 'Dừng render',
  'Show render progress': 'Xem tiến độ render',
  'Start render': 'Bắt đầu render',
  START_RENDER: 'BẮT ĐẦU RENDER',

  /* ── Cut · Kiểm nhật ký quay (core/validate.ts) ─── */
  'No rows could be read': 'Không đọc được dòng nào',
  'Row {row} "{part}" does not line up with its own steps': 'Dòng {row} "{part}" không khớp với các bước bên trong nó',
  'This row ends at {rowEnd}, but the steps inside it run to {stepsEnd} - a {mismatch} mismatch.': 'Dòng này kết thúc ở {rowEnd}, nhưng các bước bên trong kéo dài tới {stepsEnd} - lệch {mismatch}.',
  'Grouping rows are not exported, so the output is unaffected. Worth fixing in the CSV though.': 'Dòng nhóm không được xuất nên kết quả không bị ảnh hưởng. Dù vậy nên sửa lại trong CSV.',
  'Nothing selected to export': 'Chưa chọn gì để xuất',
  'Every row is currently unticked.': 'Mọi dòng hiện đều chưa được tích.',
  'Tick at least one clip in the list.': 'Tích ít nhất một clip trong danh sách.',
  'Row {row} is only {seconds} seconds long': 'Dòng {row} chỉ dài {seconds} giây',
  'Unusually short - normally a typo in the timecode.': 'Ngắn bất thường - thường do gõ nhầm timecode.',
  '{gap} gap between rows {first} and {second}': 'Hở {gap} giữa dòng {first} và dòng {second}',
  'Nothing covers {from} to {to}.': 'Không có dòng nào phủ đoạn {from} đến {to}.',
  'Fine if that footage is meant to be dropped. Otherwise the log may be missing a step.': 'Không sao nếu đoạn đó cố ý bị bỏ. Nếu không, nhật ký quay có thể đang thiếu một bước.',
  'Rows {first} and {second} overlap by {overlap}': 'Dòng {first} và dòng {second} chồng lên nhau {overlap}',
  'The first ends at {firstEnd} but the next starts at {nextStart}.': 'Dòng trước kết thúc ở {firstEnd} nhưng dòng sau bắt đầu từ {nextStart}.',
  'The same footage will appear in two clips. Fix it if that was not intended.': 'Cùng một đoạn đoạn phim sẽ xuất hiện trong hai clip. Sửa lại nếu không cố ý.',
  'Row {row} starts after the video ends': 'Dòng {row} bắt đầu sau khi video đã kết thúc',
  'Starts at {start} but the video is only {length} long.': 'Bắt đầu ở {start} nhưng video chỉ dài {length}.',
  'This clip cannot be exported. Check the timecode, or the wrong video may be loaded.': 'Không thể xuất clip này. Kiểm tra timecode, hoặc có thể đã nạp nhầm video.',
  'Row {row} runs past the end of the video': 'Dòng {row} chạy quá điểm kết thúc video',
  'Ends at {end} but the video is only {length} long.': 'Kết thúc ở {end} nhưng video chỉ dài {length}.',
  'Will cut to the end of the video ({length}).': 'Sẽ cắt tới hết video ({length}).',
  'Total output is {ratio}x the length of the source': 'Tổng thời lượng xuất gấp {ratio} lần video gốc',
  'Exporting {covered} from a {length} source.': 'Đang xuất {covered} từ video gốc dài {length}.',
  'Usually caused by having both a grouping row and its steps ticked.': 'Thường do tích cả dòng nhóm lẫn các bước bên trong nó.',
  'The output folder is too deep for the clips to be written': 'Thư mục xuất quá sâu, không ghi được clip',
  'Pick a folder nearer the top of the drive, then import again.': 'Chọn thư mục gần gốc ổ đĩa hơn rồi nhập lại.',
  '{count} of {total} filenames had to be shortened to fit the folder': '{count}/{total} tên file phải rút ngắn cho vừa thư mục',
  'Windows counts the folder, the separators and the filename together and stops at 260 characters. These names no longer match the shooting log exactly.': 'Windows tính gộp thư mục, dấu phân cách và tên file, giới hạn 260 ký tự. Các tên này không còn khớp chính xác với nhật ký quay.',
  'Fine if the delivery only has to be findable. If the names must match the log, choose a folder with a shorter path.': 'Không sao nếu chỉ cần tìm được file giao. Nếu tên phải khớp nhật ký quay, chọn thư mục có đường dẫn ngắn hơn.',
  '{count} of {total} filenames were cleaned up': '{count}/{total} tên file đã được làm sạch',
  'Open Details on any clip to see the exact filename it will be given.': 'Mở Chi tiết ở bất kỳ clip nào để xem tên file chính xác sẽ được đặt.',
  'Row {row} has the same filename as another row': 'Dòng {row} trùng tên file với một dòng khác',
  'Cleaned name: {name}': 'Tên sau khi làm sạch: {name}',
  'A numeric suffix was added so the two clips do not overwrite each other.': 'Đã thêm hậu tố số để hai clip không ghi đè lên nhau.',

  /* ── Cut · Đọc nhật ký quay (core/csv.ts) — thêm 24/08 ──────────────────────────────────────
     Cùng khuôn với khối validate.ts ngay trên: csv.ts dịch bằng `tr()` = `translate(getLang(),…)`
     NGAY LÚC DỰNG chuỗi, vì `csvService` trộn issue của hai file vào MỘT mảng rồi vẽ thô —
     trước 24/08 csv.ts không dịch gì và báo cáo nhập CSV lẫn tiếng Anh giữa tiếng Việt. */
  'Delimiter is not a comma': 'Dấu ngăn cột không phải dấu phẩy',
  'This file separates columns with "{delim}".': 'File này ngăn cột bằng "{delim}".',
  'Detected automatically and read correctly.': 'Đã tự nhận diện và đọc đúng.',
  'End time ({end}) is not after start time ({start})': 'Điểm kết thúc ({end}) không nằm sau điểm bắt đầu ({start})',
  'Row {row} has no filename': 'Dòng {row} chưa có tên file',
  'Will number the clip instead.': 'Sẽ đánh số clip thay cho tên.',

  /* ── Cut · Mục «Workspace Cut» trong Control Center ─── */
  'Output folder': 'Thư mục xuất',
  'Snap while dragging': 'Bắt dính khi kéo',
  'Fast copy': 'Sao chép nhanh',
  'Frame exact': 'Chính xác từng khung',
  'Fast copy - identical quality': 'Sao chép nhanh - chất lượng y hệt',
  'Frame exact - re-encodes': 'Chính xác từng khung - nén lại',
  'Write manifest.json alongside the clips': 'Ghi manifest.json cạnh các clip',
  'Overwrite files that already exist': 'Ghi đè file đã có',
  'Checking…': 'Đang kiểm…',
  STATUS: 'TRẠNG THÁI',
  FOUND: 'CÓ',
  'FFmpeg was not found.': 'Không tìm thấy FFmpeg.',
  'Install it and make sure it is on your PATH, then restart the app. On macOS:': 'Cài nó, chắc chắn nó nằm trên PATH, rồi mở lại app. Trên macOS:',
  'This build validates and plans the cut; the desktop build performs it.': 'Bản này chỉ kiểm và lập kế hoạch cắt; bản desktop mới cắt thật.',
  System: 'Hệ thống',
  BUILD: 'BẢN DỰNG',
  ENGINE: 'ENGINE',
  YES: 'CÓ',
  NO: 'KHÔNG',
  // Đổi 15/08 khi Cut có file dự án `.fastcut.json` (⌘S) — câu cũ nói cut list không lưu được.

  /* ── Cut · chỗ NỐI hai workspace (App.tsx, màn crash CutWorkspace) — thêm sau review 15/08 ─── */
  'A render batch is still writing clips — stop it or let it finish before switching workspace.':
    'Một lô render đang ghi clip — dừng nó hoặc chờ xong rồi mới đổi workspace.',
  'Go back to the Retouch workspace without reloading - the Retouch session is untouched':
    'Về workspace Retouch mà không tải lại - phiên Retouch còn nguyên',
  BACK_TO_RETOUCH: 'VỀ RETOUCH',

  /* ── Cut · BẢNG LỊCH SỬ (CutHistoryPanel, phím H) — thêm 15/08 sau khi gộp ──────────────────
     Nhãn của một bước = khoá i18n ghi trong `HistoryEntry.historyLabel` của store Cut, dịch lúc
     VẼ. `History` / `History ({key})` / `{n} steps` / `Current step` / `No steps yet…` / `Close` /
     `Clear project` DÙNG LẠI bản của Retouch ở trên — không khai lại. Thuật ngữ theo từ điển Cut:
     clip = clip, trim = cắt tỉa, split = tách, keep/skip = giữ/bỏ, overlay = lớp phủ, music = nhạc
     nền, magnet = nam châm. */
  'Keys: ⌘Z undo · ⌘⇧Z redo · H this panel · ? all shortcuts':
    'Phím: ⌘Z hoàn tác · ⌘⇧Z làm lại · H bảng này · ? mọi phím tắt',
  'Empty project': 'Dự án trống',
  'Load video': 'Mở video',
  Edit: 'Chỉnh sửa',
  'Replace clip list': 'Thay danh sách clip',
  'Trim clip': 'Cắt tỉa clip',
  'Move clip': 'Di chuyển clip',
  'Rename clip': 'Đổi tên clip',
  'Edit clip': 'Sửa clip',
  'Split clip': 'Tách clip',
  'Delete clip': 'Xoá clip',
  'Keep / skip clip': 'Giữ / bỏ clip',
  'Keep all clips': 'Giữ mọi clip',
  'Skip all clips': 'Bỏ mọi clip',
  'Set cut mode': 'Đặt chế độ cắt',
  'Magnet on': 'Bật nam châm',
  'Import log': 'Nhập nhật ký quay',
  'Delete left of playhead': 'Xoá bên trái đầu phát',
  'Delete right of playhead': 'Xoá bên phải đầu phát',
  'Add overlay': 'Thêm lớp phủ',
  'Move overlay': 'Di chuyển lớp phủ',
  'Trim overlay': 'Cắt tỉa lớp phủ',
  'Edit overlay': 'Sửa lớp phủ',
  'Delete overlay': 'Xoá lớp phủ',
  'Attach overlay': 'Gắn lớp phủ vào clip',
  'Add music': 'Thêm nhạc nền',
  'Move music': 'Di chuyển nhạc nền',
  'Trim music': 'Cắt tỉa nhạc nền',
  'Edit music': 'Sửa nhạc nền',
  'Delete music': 'Xoá nhạc nền',
  'Attach music': 'Gắn nhạc nền vào clip',
  /* Labels added AFTER the history table (§P-8 of `docs/BAY-CHUNG.md` — a new dimension means
     re-checking the old readers): merge clips, resize / rotate overlay (FC-12). A missing key shows an
     English line in the H table. */
  'Merge clips': 'Gộp clip',
  'Unmerge clips': 'Gỡ gộp clip',
  'Resize overlay': 'Đổi cỡ lớp phủ',
  'Rotate overlay': 'Xoay lớp phủ',

  /* ── Cut · FILE DỰ ÁN `.fastcut.json` — mở/lưu (15/08, `src/cut/services/projectFile.ts`) ─── */
  'Open project': 'Mở dự án',
  'Save project': 'Lưu dự án',
  'Open a Fast Cut project ({key})': 'Mở một dự án Fast Cut ({key})',
  'Save the project to a .fastcut.json file ({key})': 'Lưu dự án ra file .fastcut.json ({key})',
  'Replace the current project?': 'Thay dự án đang mở?',
  'The clips on the timeline are replaced by the project you open. Save first if you want to keep them.':
    'Các clip trên timeline sẽ bị thay bằng dự án được mở. Muốn giữ thì lưu trước.',
  'Nothing to save yet - load a video or import a log first.': 'Chưa có gì để lưu - nạp video hoặc nhập nhật ký quay trước.',
  'Project saved to {path}': 'Đã lưu dự án vào {path}',
  'Project {name} was downloaded by the browser.': 'Trình duyệt đã tải xuống dự án {name}.',
  'Could not save the project: {error}': 'Không lưu được dự án: {error}',
  'A render batch is still writing clips - stop it or let it finish before opening a project.':
    'Một lô render đang ghi clip - dừng nó hoặc chờ xong rồi mới mở dự án.',
  'Could not open {name}: {error}': 'Không mở được {name}: {error}',
  'Could not open the project: {error}': 'Không mở được dự án: {error}',
  'Project {name} opened - {count} clip(s)': 'Đã mở dự án {name} - {count} clip',
  'Project {name} opened - {count} clip(s). No source video is recorded in it - pick one with LOAD_VIDEO.':
    'Đã mở dự án {name} - {count} clip. File không ghi video nguồn - chọn một video bằng MỞ VIDEO.',
  'Project {name} opened - {count} clip(s). Source not found at {path} - pick it again with LOAD_VIDEO.':
    'Đã mở dự án {name} - {count} clip. Không thấy video nguồn ở {path} - chọn lại bằng MỞ VIDEO.',
  // Lý do từ chối lúc mở — ghép vào «Không mở được {name}: {error}», nên viết THƯỜNG, không hoa đầu.
  'the file is not valid JSON': 'file không phải JSON hợp lệ',
  'the file does not contain a project': 'file không chứa một dự án',
  'the file is not a Fast Cut project (.fastcut.json)': 'file không phải dự án Fast Cut (.fastcut.json)',
  'it was saved by a newer version of Fast Cut (format {version}) - update the app to open it':
    'file được lưu bởi bản Fast Cut mới hơn (định dạng {version}) - cập nhật app để mở',
  '{field} is not a list': '{field} không phải một danh sách',
  'entry #{n} of {field} is not something this app can read': 'dòng #{n} của {field} không đọc được',
  'the recorded source video is not valid': 'video nguồn ghi trong file không hợp lệ',
  /* ── Tự lưu phiên làm việc (18/08) — Retouch (`lib/sessionPersist.ts` + store) và Fast Cut
     (`cut/services/sessionAutosave.ts`). Khôi phục thành công phía Retouch KHÔNG toast (ảnh tự
     hiện là đủ lời); Cut toast một câu vì restoreSource có ba kết cục cần nói rõ. ─── */
  'Could not restore the last session: {error}': 'Không khôi phục được phiên làm việc trước: {error}',
  // Ghép vào câu trên như các lý do từ chối của dự án — viết THƯỜNG, không hoa đầu.
  'the file is not a saved session': 'file không phải một phiên đã lưu',
  'Last session restored - {count} clip(s)': 'Đã khôi phục phiên làm việc trước - {count} clip',
  'Last session restored - {count} clip(s). No source video is recorded in it - pick one with LOAD_VIDEO.':
    'Đã khôi phục phiên làm việc trước - {count} clip. Phiên không ghi video nguồn - chọn một video bằng MỞ VIDEO.',
  'Last session restored - {count} clip(s). Source not found at {path} - pick it again with LOAD_VIDEO.':
    'Đã khôi phục phiên làm việc trước - {count} clip. Không thấy video nguồn ở {path} - chọn lại bằng MỞ VIDEO.',
  // Bảng phím tắt — nhóm «Project»
  Project: 'Dự án',
  'A render batch is still writing clips - stop it or let it finish before opening another video.':
    'Một lô render còn đang ghi clip — dừng nó hoặc chờ xong rồi hãy mở video khác.',
  'A render batch is still writing clips - stop it or let it finish before importing a log.':
    'Một lô render còn đang ghi clip — dừng nó hoặc chờ xong rồi hãy nhập nhật ký.',
  'A render batch is still writing clips - stop it or let it finish before clearing the project.':
    'Một lô render còn đang ghi clip — dừng nó hoặc chờ xong rồi hãy xoá dự án.',
  'The source changed while the batch was writing - the finished files belong to the previous master and the plan was not marked as cut.':
    'Nguồn đã đổi trong lúc lô đang ghi — các file vừa xong thuộc về master TRƯỚC, và kế hoạch hiện tại không bị đóng dấu «đã cắt».',

  /* ══════════════════════════════════════════════════════════════════════════════════════════
     WORKSPACE DOWNLOAD — DOWNLOAD::ENGINE (16/08). Xếp theo vùng của thân: header/toggle · thanh
     nhập · hàng đợi · dòng · cột tuỳ chọn · dải tổng · Control Center · câu lỗi tiếng người.
     ══════════════════════════════════════════════════════════════════════════════════════════ */
  'Download::Engine': 'Download::Engine',
  'A download is still running — stop it or let it finish before switching workspace.':
    'Đang có video tải dở — dừng nó hoặc chờ xong rồi hãy đổi workspace.',

  // ── Header: hai nút lớn ───────────────────────────────────────────────────────────────
  DOWNLOAD_ALL: 'TẢI TẤT CẢ',
  'Download every item that is ready — links still being read join in as they finish':
    'Tải mọi mục đã sẵn sàng — link còn đang đọc sẽ tự vào hàng khi đọc xong',
  'Stop the batch — running items are killed and their half-written files deleted; finished files stay':
    'Dừng cả lô — mục đang chạy bị ngắt và file tải dở bị xoá; file đã xong giữ nguyên',
  'yt-dlp is missing — downloads are unavailable': 'Thiếu yt-dlp — không tải được gì',

  // ── Thanh nhập link ───────────────────────────────────────────────────────────────────
  'Paste video links here — one per line. Drop a link from the browser anywhere in this window.':
    'Dán link video vào đây — mỗi dòng một video. Kéo link từ trình duyệt thả vào bất cứ đâu trong cửa sổ cũng được.',
  'Video links to download': 'Link video cần tải',
  'Add the typed link to the queue (Enter does the same)': 'Thêm link vừa gõ vào hàng đợi (Enter cũng được)',
  'Already in the list — every link pasted is a duplicate.': 'Đã có trong danh sách — mọi link vừa dán đều trùng.',
  '{count} duplicate link(s) skipped.': 'Bỏ qua {count} link trùng.',
  'No link found — a link starts with http:// or https://.': 'Không thấy link nào — link bắt đầu bằng http:// hoặc https://.',

  // ── Hàng đợi: thẻ + trạng thái rỗng + gợi ý clipboard ─────────────────────────────────
  'Download queue': 'Hàng đợi tải',
  'Clear finished items': 'Dọn các mục đã xong',
  'Remove the finished items from the list — files on disk are not touched': 'Xoá mục đã xong khỏi danh sách — file trên đĩa không bị đụng',
  'Nothing has finished yet': 'Chưa có mục nào xong',
  'Remove every finished item from the list?': 'Xoá mọi mục đã xong khỏi danh sách?',
  'Only the list changes — the downloaded files stay on disk.': 'Chỉ danh sách đổi — file đã tải vẫn nằm trên đĩa.',
  'Clear finished': 'Dọn mục đã xong',
  'Keep them': 'Giữ lại',
  'Paste links into the box above — one video per line — or drop a link from the browser anywhere in this window.':
    'Dán link vào ô phía trên — mỗi dòng một video — hoặc kéo link từ trình duyệt thả vào bất cứ đâu trong cửa sổ.',
  'The app downloads single videos. A playlist or channel link is refused with a note, never downloaded.':
    'App tải từng video một. Link playlist hoặc kênh sẽ bị từ chối kèm lời giải thích, không bao giờ tự tải.',
  'There is a link on the clipboard': 'Có một link trong clipboard',
  'Add it': 'Thêm vào',
  Ignore: 'Bỏ qua',
  'Hide this suggestion — the same link is not asked about again': 'Ẩn gợi ý này — cùng link đó sẽ không bị hỏi lại',

  // ── Một dòng trong hàng đợi ───────────────────────────────────────────────────────────
  /* READY · WAITING · DONE · CANCELLED đã có sẵn trong từ điển (bên Cut) với đúng nghĩa cần —
     không khai lại: hai bản dịch cho một khoá là một chỗ để lệch. */
  MERGING: 'ĐANG GHÉP',
  CONVERTING: 'ĐANG CHUYỂN MÃ',
  FAILED: 'LỖI',
  SUBS: 'PHỤ ĐỀ',
  /* KHÔNG dùng khoá `COVER` — nó đã là 'PHỦ KHUNG' (chế độ fit video của Cut). */
  'Download just this item': 'Tải riêng mục này',
  'Download this item': 'Tải mục này',
  'Remove this item from the list': 'Xoá mục này khỏi danh sách',
  'Remove from the list': 'Xoá khỏi danh sách',
  'Remove from the list — the file on disk stays': 'Xoá khỏi danh sách — file trên đĩa giữ nguyên',
  'Take this item out of the download line': 'Rút mục này khỏi hàng chờ tải',
  'Waiting for one of the {max} lanes — click to take it out of line': 'Đang chờ một trong {max} làn tải — bấm để rút khỏi hàng',
  'Cancel this download': 'Huỷ lượt tải này',
  'Cancel — the half-written file is deleted': 'Huỷ — file tải dở bị xoá',
  'Open the downloaded file': 'Mở file vừa tải',
  'Show the file in Finder': 'Hiện file trong Finder',
  'Show in Finder': 'Hiện trong Finder',
  'The file path could not be read back — open the save folder yourself': 'Không đọc lại được đường dẫn file — mở thư mục lưu bằng tay vậy',
  'Try this item again': 'Thử lại mục này',
  'A file with this name already existed — kept as it was, nothing downloaded.':
    'File cùng tên đã có sẵn — giữ nguyên file cũ, không tải gì.',
  'Show the raw log': 'Xem log thô',
  'Raw yt-dlp log': 'Log thô của yt-dlp',
  'Download progress': 'Tiến độ tải',
  'Downloading — no percentage available': 'Đang tải — nguồn không cho biết phần trăm',
  '{clock} left': 'còn {clock}',
  'Guessed from the address — the probe will confirm it': 'Đoán từ địa chỉ — lượt đọc sẽ xác nhận lại',
  'Follows the quality level on the right': 'Theo mức chất lượng ở cột bên phải',
  'Locked when this item started — changing the level applies to items that have not begun':
    'Chốt lúc mục này bắt đầu — đổi mức chỉ áp cho các mục chưa chạy',

  // ── Cột tuỳ chọn ──────────────────────────────────────────────────────────────────────
  'Download options': 'Tuỳ chọn tải',
  Extras: 'Kèm theo',
  Formats: 'Định dạng',
  'Recent downloads': 'Đã tải gần đây',
  'Mac Downloads folder': 'Thư mục Tải về của máy',
  Automatic: 'Tự động',
  Empty: 'Trống',
  'Saved as separate .srt files': 'Lưu thành file .srt riêng',
  'Used when the platform has no authored captions': 'Dùng khi nền tảng không có phụ đề chính thức',
  'Prevents videos with the same title from colliding': 'Tránh trùng tên khi hai video có cùng tiêu đề',
  QUALITY: 'CHẤT LƯỢNG',
  'Audio only': 'Chỉ lấy âm thanh',
  'Video quality level': 'Mức chất lượng hình',
  Best: 'Tốt nhất',
  'Highest quality the source offers': 'Cao nhất mà nguồn có',
  'Plays everywhere': 'Mở được ở mọi nơi',
  'Best quality per megabyte': 'Chất lượng tốt nhất trên mỗi MB',
  'Uncompressed — for editing': 'Không nén — để dựng',
  'The app remembers this folder. An existing file is never overwritten.':
    'App nhớ thư mục này. File đã có sẵn không bao giờ bị ghi đè.',
  'Change…': 'Đổi…',
  'Download subtitles': 'Tải phụ đề',
  'Include auto-generated subtitles': 'Kèm phụ đề tự sinh',
  'Subtitle languages': 'Ngôn ngữ phụ đề',
  'Comma-separated codes, e.g. vi,en,ko': 'Mã ngăn bằng dấu phẩy, ví dụ vi,en,ko',
  'Also save the cover image': 'Lưu cả ảnh bìa',
  'The thumbnail lands next to the video file': 'Ảnh bìa nằm cạnh file video',
  'Add the video ID to file names': 'Thêm mã video vào tên file',
  'Click a queue item to see the formats it offers.': 'Bấm một mục trong hàng đợi để xem các định dạng nó có.',
  'This item has not been read yet — the formats appear once the probe finishes.':
    'Mục này chưa đọc xong — danh sách định dạng sẽ hiện khi lượt đọc kết thúc.',
  'Automatic — follow the quality level': 'Tự động — theo mức chất lượng',
  'The safe default: yt-dlp picks the best match': 'Mặc định an toàn: yt-dlp tự chọn bản khớp nhất',

  // ── Dải tổng ──────────────────────────────────────────────────────────────────────────
  'Downloading now — at most {max} run at once, the rest wait in line':
    'Đang tải — tối đa {max} mục cùng lúc, phần còn lại xếp hàng',
  'Overall progress': 'Tiến độ cả lô',
  'Overall progress — no percentage available': 'Tiến độ cả lô — nguồn không cho biết phần trăm',

  // ── Control Center ────────────────────────────────────────────────────────────────────
  'Suggest links from the clipboard': 'Gợi ý link từ clipboard',
  'RELEASED:': 'PHÁT HÀNH:',
  'not found': 'không tìm thấy',
  unknown: 'không rõ',
  '{days} day(s) ago': '{days} ngày trước',
  'Platforms change monthly; a yt-dlp this old will eventually stop reading YouTube. Update when convenient — downloads keep working meanwhile.':
    'Các nền tảng đổi hằng tháng; bản yt-dlp cũ cỡ này rồi sẽ đọc YouTube không nổi. Rảnh thì cập nhật — trong lúc đó vẫn tải bình thường.',
  'Update yt-dlp': 'Cập nhật yt-dlp',
  'Updating…': 'Đang cập nhật…',
  'Fetch the newest yt-dlp into the app data folder. The bundled copy stays as a fallback — a failed update changes nothing.':
    'Tải bản yt-dlp mới nhất về thư mục dữ liệu của app. Bản đóng gói kèm vẫn còn làm đường lui — cập nhật hỏng thì không đổi gì.',
  'Update progress': 'Tiến độ cập nhật',
  'Updating — no percentage available': 'Đang cập nhật — chưa rõ phần trăm',
  'yt-dlp updated to {version}.': 'Đã cập nhật yt-dlp lên bản {version}.',

  // ── Câu lỗi tiếng người (`core/explainError.ts`) + câu từ Rust ────────────────────────
  'This link is a playlist or a channel. The app downloads single videos — open the playlist, copy each video link, then paste them here.':
    'Link này là playlist hoặc kênh. App chỉ tải từng video — mở playlist, copy link từng video rồi dán lại vào đây.',
  'That is not a video file - drop an mp4/mov/mkv, or use the SOURCE button.':
    'Đây không phải file video — thả mp4/mov/mkv, hoặc dùng nút SOURCE.',
  /* Nhắc khi móc kéo-thả bên Rust không cài được — xem `nhacKeoThaMotFile` ở CutWorkspace và đầu
     `src-tauri/src/keotha.rs`. Câu này chỉ hiện trên một bản hỏng, nên nó phải nói ĐỦ hai vế:
     chuyện gì đang xảy ra, và làm gì bây giờ. */
  'Drag-and-drop can only take 1 video on this build - use the SOURCE button to open several at once.':
    'Kéo-thả trên bản này chỉ nhận được 1 video — dùng nút NGUỒN để mở nhiều video một lúc.',
  'TikTok is temporarily blocking automated downloads — wait a minute and try again.':
    'TikTok đang tạm chặn tải tự động — chờ một phút rồi thử lại.',
  'The video may have been removed or needs a signed-in account — open the link in a browser to check.':
    'Video có thể đã bị gỡ hoặc cần tài khoản đăng nhập — mở link trong trình duyệt để kiểm.',
  'The save folder is gone — pick another folder.': 'Không tìm thấy thư mục lưu — chọn lại thư mục khác.',
  'macOS is blocking writes into this folder — allow the app in System Settings → Privacy & Security → Files & Folders, or pick another folder.':
    'macOS đang chặn ghi vào thư mục này — cấp quyền cho app trong System Settings → Privacy & Security → Files & Folders, hoặc chọn thư mục khác.',
  'The video is gone — it may have been removed, or the link is wrong.':
    'Video không còn nữa — có thể đã bị gỡ, hoặc link sai.',
  'The site blocks this video in your region.': 'Trang này chặn video ở khu vực của bạn.',
  'The video is age-restricted, and the app cannot sign in to confirm an age.':
    'Video giới hạn độ tuổi, mà app không đăng nhập để xác nhận tuổi được.',
  'This is a live or upcoming stream — try again after it has ended.':
    'Đây là livestream hoặc buổi phát chưa diễn ra — chờ nó kết thúc rồi thử lại.',
  'yt-dlp could not find a video at this link.': 'yt-dlp không tìm thấy video nào ở link này.',
  'The source has no file at the chosen quality — pick another level or a specific format.':
    'Nguồn không có bản nào ở mức chất lượng đã chọn — chọn mức khác hoặc một định dạng cụ thể.',
  'The connection failed — check the network and try again.': 'Kết nối thất bại — kiểm tra mạng rồi thử lại.',
  'The site is rate-limiting downloads — wait a few minutes and try again.':
    'Trang đang chặn bớt lượt tải — chờ vài phút rồi thử lại.',
  'The site refused the request (403) — updating yt-dlp in the Control Center usually fixes this.':
    'Trang từ chối yêu cầu (403) — cập nhật yt-dlp trong Trung tâm cấu hình thường là hết.',
  'The disk is full — free some space and try again.': 'Đĩa đầy — dọn bớt chỗ rồi thử lại.',
  'The app cannot write into the chosen folder — pick another one.':
    'App không ghi được vào thư mục đã chọn — chọn thư mục khác.',
  'Converting the audio failed — try M4A or WAV; if it keeps happening, update the app.':
    'Chuyển mã âm thanh thất bại — thử M4A hoặc WAV; nếu lặp lại, hãy cập nhật app.',
  'The download failed — open the log on this row for the raw details.':
    'Lượt tải thất bại — mở log ngay trên dòng này để xem chi tiết thô.',
  'yt-dlp was not found. The installer must bundle it — run: bash app/dong-goi-ytdlp.sh and rebuild.':
    'Không tìm thấy yt-dlp. Bản cài phải mang theo nó — chạy: bash app/dong-goi-ytdlp.sh rồi dựng lại.',
  'yt-dlp could not read this link.': 'yt-dlp không đọc được link này.',
  'Fetching the new build failed — check the network and try again. The current copy is untouched.':
    'Tải bản mới thất bại — kiểm tra mạng rồi thử lại. Bản đang dùng vẫn còn nguyên.',
  'The downloaded file would not run, so it was discarded. The current copy is untouched.':
    'File tải về không chạy được nên đã bị bỏ. Bản đang dùng vẫn còn nguyên.',
  'The file is no longer there — it may have been moved or deleted.':
    'File không còn ở chỗ cũ — có thể nó đã bị di chuyển hoặc xoá.',
  'yt-dlp cannot run on this machine — reinstall the app, or update yt-dlp in the Control Center.':
    'yt-dlp không chạy được trên máy này — cài lại app, hoặc cập nhật yt-dlp trong Trung tâm cấu hình.',
  'The app data folder could not be found.': 'Không tìm được thư mục dữ liệu của app.',
  'Could not mark the file executable: {e}': 'Không đặt được quyền chạy cho file: {e}',
  'Could not replace the old copy: {e}': 'Không thay được bản cũ: {e}',
  'macOS only.': 'Chỉ có trên macOS.',
  Cancelled: 'Đã huỷ',

  /* ══════════════════════════════════════════════════════════════════════════════════════════
     ĐỢT 22/08 (UX-10) — khoá quét ra bằng gate `check:i18n` (scripts/retouch/check-i18n-keys.ts):
     63 lời gọi t() ở cả ba workspace chưa có mục VI. Từ nay gate đỏ khi thêm t('…') mà quên từ điển.
     ══════════════════════════════════════════════════════════════════════════════════════════ */
  // Header / App / Viewer (Retouch)
  'missing {list}': 'thiếu {list}',
  'Loading {n} photos…': 'Đang nạp {n} ảnh…',
  'An export is still running — wait for it to finish or cancel it before restarting the engine.':
    'Đang xuất lô — chờ xong hoặc huỷ lô trước khi khởi động lại engine.',
  'The engine did not come back — open Control Center for the reason.':
    'Engine không lên lại — mở Trung tâm cấu hình để xem lý do.',
  'The engine crashed (code {code}) and was restarted — the photo on stage is being rebuilt.':
    'Engine đã sập (mã {code}) và được khởi động lại — ảnh đang mở sẽ được dựng lại.',
  'Engine not responding — the preview cannot update': 'Engine không phản hồi — bản xem trước không cập nhật được',
  'The engine process is not answering — it may have been killed (out of memory, model crash). Restart it from here or from Control Center.':
    'Tiến trình engine không trả lời — có thể đã bị giết (hết RAM, model sập). Khởi động lại ở đây hoặc từ Trung tâm cấu hình.',
  'Nothing to compare yet — open a photo first': 'Chưa có gì để so — mở một ảnh trước',
  'Nothing to compare yet — the preview is still rendering': 'Chưa có gì để so — bản xem trước đang dựng',
  'Nothing to compare yet — the preview failed. Press Retry.': 'Chưa có gì để so — bản xem trước hỏng. Bấm Thử lại.',
  'No photos found there — the folder (and two levels of subfolders) has no JPG/PNG/TIFF/HEIC files.':
    'Không thấy ảnh — thư mục (và hai tầng thư mục con) không có file JPG/PNG/TIFF/HEIC.',
  'Top level had no photos — gathered {n} photos from {m} subfolders.':
    'Tầng ngoài không có ảnh — đã gom {n} ảnh từ {m} thư mục con.',
  'That folder holds more than 2000 photos — only the first 2000 were loaded. Open a subfolder for the rest.':
    'Thư mục có hơn 2000 ảnh — chỉ nạp 2000 ảnh đầu. Mở thư mục con để lấy phần còn lại.',
  'Export folder «{dir}» no longer exists — exports go to Desktop until you pick another.':
    'Thư mục xuất «{dir}» không còn — ảnh sẽ xuất ra Desktop cho tới khi bạn chọn thư mục khác.',
  // Xuất (RT-11)
  // REL 27/08 — chống ghi-đè chéo lô: engine đếm « (2)» khi thư mục ra đã có file trùng tên.
  '{n} renamed with “ (2)” — the folder already had files with those names':
    '{n} file mang tên « (2)» vì thư mục đã có file trùng tên — không file nào bị đè',
  // Đuôi danh sách tên-cuối trong hộp Xuất (UX 27/08) — «…and {n} more» sẵn có nói «ảnh nữa»,
  // ở đây đếm FILE (một ảnh × 5 kênh là 5 file), dùng chung là đếm sai đơn vị trước mặt người dùng.
  '…and {n} more files': '…và {n} file nữa',
  // Dải phim: chọn dải / chọn tất cả (UX-06)
  'Select all visible photos (⌘A)': 'Chọn tất cả ảnh đang hiện (⌘A)',
  'Select all visible photos': 'Chọn tất cả ảnh đang hiện',
  'Select all {n}': 'Chọn tất cả {n}',
  click: 'bấm',
  // Chép / dán chỉnh sửa (RT-09)
  'Copy edits': 'Chép chỉnh sửa',
  'Copy edits… (⌘⇧C)': 'Chép chỉnh sửa… (⌘⇧C)',
  'Paste edits': 'Dán chỉnh sửa',
  'Paste edits to selected photos': 'Dán chỉnh sửa lên ảnh đã chọn',
  'Paste copied edits onto the selected photos (⌘⇧V)': 'Dán chỉnh sửa đã chép lên các ảnh đã chọn (⌘⇧V)',
  'Paste to {n}': 'Dán cho {n}',
  'Copy {n} tabs': 'Chép {n} tab',
  '{n} changed': '{n} đã đổi',
  'At defaults — pasting resets this tab': 'Đang ở mặc định — dán sẽ đặt lại tab này',
  'Pick the tabs to copy from {name}. Paste onto the selected photos with ⌘⇧V.':
    'Chọn các tab muốn chép từ {name}. Dán lên các ảnh đã chọn bằng ⌘⇧V.',
  'Open a photo first — there is nothing to copy.': 'Mở một ảnh trước — chưa có gì để chép.',
  'Heal, liquify and background spot strokes, and per-face makeup tweaks never travel — they belong to one photo.':
    'Nét vá, nét bóp và chấm nền, cùng tinh chỉnh trang điểm từng mặt không bao giờ đi theo — chúng thuộc về một ảnh.',
  'Copied edits from {name} ({n} tabs) — select photos and press ⌘⇧V':
    'Đã chép chỉnh sửa từ {name} ({n} tab) — chọn ảnh rồi bấm ⌘⇧V',
  'Nothing to paste — copy edits first (⌘⇧C).': 'Chưa có gì để dán — chép chỉnh sửa trước (⌘⇧C).',
  'Selected photos already match the copied edits.': 'Các ảnh đã chọn đã đúng với chỉnh sửa vừa chép.',
  'Pasted edits to 1 photo': 'Đã dán chỉnh sửa cho 1 ảnh',
  'Pasted edits to {n} photos': 'Đã dán chỉnh sửa cho {n} ảnh',
  // Đồng bộ cả lô (V5 đợt 6, 25/08) — «chép y hệt thanh trượt», Đại ca chốt KHÔNG khớp tông da,
  // nên cả tooltip lẫn toast phải mang câu nói thẳng «ảnh chụp khác điều kiện sáng sẽ vẫn lệch».
  'Sync edits': 'Đồng bộ chỉnh sửa',
  'Sync all {n}': 'Đồng bộ cả {n}',
  'Copy the exact slider values onto every photo shown on the filmstrip — photos shot under different lighting will still look different.':
    'Chép y hệt bộ số thanh trượt lên mọi ảnh đang hiện trên dải phim — ảnh chụp khác điều kiện sáng sẽ vẫn lệch.',
  'Synced edits to {n} photos — photos shot under different lighting will still look different.':
    'Đã đồng bộ chỉnh sửa cho {n} ảnh — ảnh chụp khác điều kiện sáng sẽ vẫn lệch.',
  'Every photo on the filmstrip already matches the copied edits.':
    'Mọi ảnh trên dải phim đã đúng với chỉnh sửa vừa chép.',
  '{label} → {n} photos': '{label} → {n} ảnh',
  // Chân dung
  'Switch the subject group? Your portrait sliders will be reset.': 'Đổi nhóm chủ thể? Các thanh chân dung sẽ được đặt lại.',
  'Blemish, wrinkle, skin and tone go back to the preset for this group. Healing strokes, liquify, brush masks, crop and colour are kept.':
    'Khuyết điểm, nếp nhăn, da và tông về preset của nhóm này. Nét vá, bóp mặt, mặt nạ cọ, cắt và màu được giữ.',
  Switch: 'Đổi',
  // Fast Cut
  'Use whole videos': 'Dùng nguyên video',
  'Use the whole video as one clip': 'Dùng nguyên video làm một clip',
  '{count} loaded video(s) have not been cut and will not be written: {names}. Split them on the timeline, or use each one whole as a single clip.':
    '{count} video đã nạp chưa được cắt và sẽ không được ghi: {names}. Cắt chúng trên timeline, hoặc dùng nguyên mỗi video làm một clip.',
  'System fonts, so the clip looks the same on this Mac as in the preview.':
    'Font hệ thống, để clip trên máy này trông y như bản xem trước.',
  Sans: 'Sans',
  Serif: 'Serif',
  Script: 'Viết tay',
  'A rounded box behind the text. Turn it off for bare lettering on the picture.':
    'Hộp bo góc sau chữ. Tắt để chữ trần trên hình.',
  'Capped at {percent}% - a wide image may not be wider than {width}% of the frame.':
    'Kẹp ở {percent}% — ảnh ngang không được rộng quá {width}% khung.',
  // Download
  'This stream has no audio — the app merges the best audio track into it when downloading':
    'Luồng này không có tiếng — app sẽ ghép luồng tiếng tốt nhất vào khi tải',
  'NO AUDIO · merged': 'KHÔNG TIẾNG · ghép',
  'AUDIO ONLY': 'CHỈ TIẾNG',
  '{count} file(s)': '{count} file',
  empty: 'trống',
  'Open in Fast Cut': 'Mở trong Fast Cut',
  'Open in Fast Cut — the file becomes the cut source': 'Mở trong Fast Cut — file thành nguồn cắt',
  'yt-dlp printed {n} warning(s) — open the log on this row to read them':
    'yt-dlp in {n} cảnh báo — mở log ở hàng này để đọc',
  '{n} WARNING(S)': '{n} CẢNH BÁO',
  'Only the list is cleared — files on disk stay': 'Chỉ xoá danh sách — file trên đĩa vẫn còn',
  'Clear the list': 'Xoá danh sách',
  // --- Gộp 22/08 (soát tổng): cặp dịch các vùng ghi ở /tmp/i18n-*.json ---
  // Retouch (A1)
  'The engine is not responding.':
    'Engine không phản hồi.',
  // Fast Cut (B1)
  'Add source':
    'Thêm nguồn',
  'Remove source':
    'Gỡ nguồn',
  'Use whole video':
    'Dùng trọn video',
  'Placed on the master bar. It will be burned into the clips you cut from it - split or trim the master to make them.':
    'Đã đặt lên thanh master. Nó sẽ được nung vào các clip cắt ra từ đây — bấm SPLIT hoặc kéo mép master để tạo clip.',
  'Using {name} whole needs its real length - the probe has not come back yet. Wait a moment, then try again.':
    'Dùng trọn {name} cần độ dài thật của nó — probe chưa về. Đợi một lát rồi thử lại.',
  // Fast Cut (B2)
  // Fast Cut — V6 «xem lại trước khi ghi» (đợt 6, 25/08; mũi V6 nộp qua i18n-v6-xemtruoc.json,
  // mũi V5 gom — luật một-người-giữ-i18n)
  'Preview as the exported files: only ticked clips, in the exact export order':
    'Xem như file sẽ ra: chỉ các clip được tick, đúng thứ tự file sẽ ghi',
  'Exit export preview - back to where you were':
    'Thoát xem như file ra - trở lại đúng chỗ đang dựng',
  'Nothing to preview - no clip is ticked KEEP, so the render would write no file.':
    'Không có gì để xem thử - chưa clip nào được tick GIỮ, bấm render cũng không ra file nào.',
  // Fast Cut — V7 «quét chuyển động» (đợt 6, 25/08; mũi V7 nộp qua i18n-v7-quet.json, V5 gom)
  'Motion scan': 'Quét chuyển động',
  'Scanning {name}…': 'Đang quét {name}…',
  'The scan was cancelled — scene picking is unchanged.': 'Đã huỷ quét — cách chọn cảnh giữ nguyên như cũ.',
  'The scan failed: {error}': 'Quét thất bại: {error}',
  'No file paths are available to scan. Reload the sources from disk.':
    'Không có đường dẫn file nào để quét. Nạp lại nguồn từ đĩa.',
  // Download (C)
  'This video is DRM-protected — it cannot be downloaded.':
    'Video có DRM — không tải được.',
  'ffmpeg is missing, so the file could not be merged — reinstall the app.':
    'Thiếu ffmpeg nên không ghép được file — cài lại app.',
  'The site is having trouble right now (server error) — wait a bit and try again.':
    'Trang đang lỗi (lỗi máy chủ) — đợi một lát rồi thử lại.',
  // Shell / engine (D)
  'Python 3.12 is not installed — run «CAI PYTHON 3.12.pkg» from the installer disk':
    'Chưa cài Python 3.12 — mở file «CAI PYTHON 3.12.pkg» trong bộ cài rồi mở lại app',
  'Open Python installer':
    'Mở bộ cài Python',
  'Engine files are missing from this build':
    'Bản cài thiếu thư mục engine',
  'No Python for the engine — run engine/bootstrap.py':
    'Không có Python cho engine — chạy engine/bootstrap.py',
  'Engine exited with code {code} before it was ready — see engine-stderr.log':
    'Engine thoát mã {code} trước khi sẵn sàng — xem engine-stderr.log',
  'Engine was killed before it was ready — see engine-stderr.log':
    'Engine bị giết trước khi sẵn sàng — xem engine-stderr.log',
  'Engine crashed twice in a minute — see engine-stderr.log':
    'Engine chết hai lần trong một phút — xem engine-stderr.log',
  'Could not start the engine process':
    'Không khởi chạy được tiến trình engine',
  'engine offline':
    'engine chưa dậy',

  /* ══════════════════════════════════════════════════════════════════════════════════════
     FAST CUT (viền/bóng/xoay overlay) · Ô MẪU LUT · COOKIE TRÌNH DUYỆT (Download) · TỰ BÁO BẢN MỚI
     ══════════════════════════════════════════════════════════════════════════════════════
     ⚠ Bốn khoá cookie cuối đi qua `t(item.error)` — BIẾN, nên `check:i18n:keys` KHÔNG bắt: thiếu
     chúng thì gate vẫn xanh mà người dùng đọc tiếng Anh. Đừng bỏ sót.
     Chữ của «Kiểm tra bản mới» / `UpdateBanner.tsx` đi `t()`/`translate()` như mọi chữ khác (không
     có bảng chữ riêng trong `lib/updates.ts`).
     ══════════════════════════════════════════════════════════════════════════════════════ */
  /* ── M1 · Fast Cut: viền / bóng chữ / xoay overlay ───── */
  'Drag the round handle above the frame, or type an angle. Hold Shift for 15° steps.':
    'Kéo nút tròn phía trên khung, hoặc gõ số độ. Giữ Shift để đi từng nấc 15°.',
  'Drag to rotate; hold Shift for 15° steps.': 'Kéo để xoay; giữ Shift để đi nấc 15°.',
  'A soft shadow behind the letters. Use it when the picture behind is busy.':
    'Một vệt bóng mềm sau chữ. Dùng khi nền phía sau rối, chữ khó đọc.',

  /* ── M2 · LUT: rê chuột xem look trên cả khung ───── */
  'Hover to preview this look on the whole photo': 'Rê chuột để xem look này trên cả khung ảnh',

  /* ── M3 · Download: cookie trình duyệt (9 khoá literal + 4 khoá đi qua biến) ───── */
  'Use browser cookies': 'Dùng cookie trình duyệt',
  'Off': 'Tắt',
  'The app downloads public videos only': 'App chỉ tải video công khai',
  'The app reads the login cookies of that browser so it can download videos that need an account. The cookies stay on this Mac — they are handed to yt-dlp only, and never written to the log.':
    'App sẽ đọc cookie đăng nhập của trình duyệt đó để tải được video cần đăng nhập. Cookie KHÔNG rời khỏi máy này — nó chỉ được truyền cho yt-dlp, và không bao giờ được ghi vào log.',
  'Safari keeps its cookies in a folder macOS protects. Allow Retouch Engine in System Settings → Privacy & Security → Full Disk Access, then reopen the app.':
    'Safari để cookie trong một thư mục macOS bảo vệ. Hãy cấp quyền cho Retouch Engine ở System Settings → Privacy & Security → Full Disk Access, rồi mở lại app.',
  'Chrome encrypts its cookies, so macOS may ask for your login password once to unlock the keychain. Closing Chrome first makes the read more reliable.':
    'Chrome mã hoá cookie của nó, nên macOS có thể hỏi mật khẩu đăng nhập máy một lần để mở keychain. Đóng Chrome trước khi tải thì việc đọc chắc ăn hơn.',
  'Open the Download settings': 'Mở cài đặt Download',
  'This video needs a signed-in account — turn on browser cookies in the Download settings, then try this item again.':
    'Video này cần tài khoản đã đăng nhập — bật cookie trình duyệt trong cài đặt Download, rồi thử lại mục này.',
  'This video needs a signed-in account, and the browser cookies did not open it — sign in to that site in the chosen browser, then try this item again.':
    'Video này cần tài khoản đã đăng nhập, và cookie trình duyệt vẫn không mở được — hãy đăng nhập trang đó bằng trình duyệt đã chọn, rồi thử lại mục này.',
  'macOS is blocking the app from reading Safari cookies — allow Retouch Engine in System Settings → Privacy & Security → Full Disk Access, then reopen the app.':
    'macOS đang chặn app đọc cookie của Safari — cấp quyền cho Retouch Engine ở System Settings → Privacy & Security → Full Disk Access, rồi mở lại app.',
  'The app could not read cookies from that browser — check it is installed and has been opened at least once, or pick another browser in the Download settings.':
    'App không đọc được cookie của trình duyệt đó — kiểm tra xem nó đã được cài và đã mở ít nhất một lần chưa, hoặc chọn trình duyệt khác trong cài đặt Download.',

  /* ── M3-bis · Download: ĐÃ RƠI VỀ TẢI KHÔNG COOKIE (29/08) ─────────────────────────────
     Hai khoá của cú chữa «cookie hỏng không được giết lượt tải». Cả hai đều là DÒNG NHẮC, không
     phải câu lỗi — bản dịch phải giữ đúng giọng ấy: việc đã xong, đây là chuyện cần biết. */
  'Could not read {browser} cookies, so this item was downloaded without them. Public videos are fine; anything needing a signed-in account will still fail until you fix or turn off that setting.':
    'Không đọc được cookie của {browser}, nên mục này đã tải mà KHÔNG dùng cookie. Video công khai thì không sao; những video cần tài khoản đăng nhập sẽ vẫn trượt cho tới khi Đại ca sửa hoặc tắt cài đặt đó.',
  'The app tried to read {browser} cookies on this Mac and could not — check that browser is installed and has been opened at least once. Downloads still run, just without cookies.':
    'App đã thử đọc cookie của {browser} trên máy này và không đọc được — kiểm tra xem trình duyệt đó đã cài và đã mở ít nhất một lần chưa. Việc tải vẫn chạy, chỉ là không có cookie.',

  /* ── M5 · Tự báo bản mới (SH-10 phần 3) — gộp từ `STR_UPDATE` của lib/updates.ts, 27/08 ──
     `{nhan}` là ngày dựng («25/08») hoặc số phiên bản — xem `nhanBanMoi()`. Trật tự từ hai
     thứ tiếng KHÁC NHAU có chủ đích (EN mở đầu bằng version, VI bằng nhãn ngày) — dịch cả
     câu, không ghép mảnh, đúng hợp đồng `fill()` ở đầu file. */
  'Version {version} is out ({nhan})': 'Có bản {nhan} ({version})',
  'Release notes': 'Xem ghi chú',
  Download: 'Tải về',
  'Open the download page for {version} in your browser — the app does NOT download or install anything by itself.':
    'Mở trang tải bản {version} bằng trình duyệt — app KHÔNG tự tải và KHÔNG tự cài.',
  'Skip this version': 'Bỏ qua bản này',
  'Stop reminding me about {version}. Later releases are still announced, and “Check for updates” in the Control Center still works any time.':
    'Không nhắc về bản {version} nữa. Bản phát hành sau vẫn được báo, và nút «Kiểm tra bản mới» trong Control Center vẫn hỏi được bất cứ lúc nào.',
  Dismiss: 'Đóng dải báo',
  'Check for updates': 'Kiểm tra bản mới',
  'Ask the server whether a newer SKY Engine exists. One request, nothing is downloaded.':
    'Hỏi máy chủ xem đã có bản SKY Engine mới hơn bản đang chạy chưa. Chỉ một lần hỏi, không tải gì.',
  'Asking the server…': 'Đang hỏi máy chủ…',
  'You are on the latest build.': 'Đang chạy bản mới nhất.',
  'No update location is configured — the app makes no network request (see docs/PHAT-HANH.md).':
    'Chưa cấu hình chỗ kiểm bản mới — app không hỏi mạng (xem docs/PHAT-HANH.md).',
  'Version {version} is out ({nhan}) — see the strip at the top of the window.':
    'Có bản {nhan} ({version}) — xem dải báo trên đầu cửa sổ.',
  'Version {version} is out, but it needs macOS {minMacos} or newer.':
    'Có bản {version} nhưng nó cần macOS {minMacos} trở lên.',
  'Could not reach the server — {e}': 'Không hỏi được máy chủ — {e}',

  /* ── P2-A · KHUÔN XUẤT THEO KÊNH ─────────────────────────────────────────────────────
     Mục 6 phiên 2 (23/08). Hộp thoại Xuất + `KhuonXuatDialog`. Khối này nằm CUỐI từ điển
     theo ranh giới hai mũi: mũi B ghi ở ĐẦU, mũi A ghi ở đây — cửa sổ hai người cùng ghi
     một file hẹp nhất có thể. */
  'Export templates': 'Khuôn xuất',
  'Edit templates…': 'Sửa khuôn…',
  'One file per photo': 'Một file mỗi ảnh',
  '{n} channels': '{n} kênh',
  '{files} files': '{files} file',
  '{done} of {total} files': '{done}/{total} file',
  '{photos} photos × {channels} channels = {files} files':
    '{photos} ảnh × {channels} kênh = {files} file',
  '(export folder itself)': '(ngay trong thư mục xuất)',
  'The template this session remembered is no longer on this machine — exporting one file per photo instead.':
    'Khuôn mà phiên này nhớ không còn trên máy — lô sẽ xuất một file mỗi ảnh như thường.',
  'This set includes a print channel, so every photo is processed at {px} px — the whole batch costs more than a web-only set. Adding a channel is never free.':
    'Bộ này có kênh in nên mọi ảnh phải chạy ở {px} px — cả lô đắt hơn một bộ chỉ có kênh web. Thêm một kênh không bao giờ là miễn phí.',
  'One channel keeps the original size, so the batch runs at full resolution and Fast export is off.':
    'Có một kênh giữ khổ gốc, nên cả lô chạy ở khổ gốc và «Xuất nhanh» tự tắt.',
  '{files} files will be written. Check the folder has room.':
    'Sẽ ghi ra {files} file. Kiểm tra ổ còn chỗ.',
  'Collages and canvases ignore the channels — each is written once, into the export folder itself.':
    'Tấm ghép và canvas không đi theo kênh — mỗi cái chỉ ghi một lần, thẳng vào thư mục xuất.',
  'Size, format and quality now come from each channel of the template.':
    'Khổ, định dạng và chất lượng nay lấy từ từng kênh của khuôn.',

  /* Hộp «Sửa khuôn» */
  'This is one of the built-in templates. The first edit copies it — the original always stays as it is.':
    'Đây là một khuôn dựng sẵn. Sửa lần đầu là app tự nhân bản — bản gốc luôn còn nguyên.',
  'BUILT-IN': 'DỰNG SẴN',
  'New template': 'Khuôn mới',
  'New channel': 'Kênh mới',
  'Template name': 'Tên khuôn',
  'Channel name': 'Tên kênh',
  'Add channel': 'Thêm kênh',
  'Remove this channel': 'Bỏ kênh này',
  'Pick a template on the left, or make a new one.': 'Chọn một khuôn bên trái, hoặc tạo khuôn mới.',
  'This template has no channel yet — it would export nothing.':
    'Khuôn này chưa có kênh nào — bấm Xuất sẽ không ra file nào.',
  'A built-in template cannot be deleted — duplicate it instead.':
    'Khuôn dựng sẵn không xoá được — nhân bản ra rồi sửa bản sao.',
  'A template holds at most {n} channels, and the store at most {m}.':
    'Một khuôn chứa tối đa {n} kênh, và cả kho tối đa {m} kênh.',
  'At most {n} templates.': 'Tối đa {n} khuôn.',
  Duplicate: 'Nhân bản',
  Subfolder: 'Thư mục con',
  'One level under the export folder. Empty = straight into it.':
    'Một tầng dưới thư mục xuất. Để trống = ghi thẳng vào đó.',
  'Long edge': 'Cạnh dài',
  'Pixels on the LONG side. Empty = keep the original size.':
    'Số pixel của cạnh DÀI. Để trống = giữ khổ gốc.',
  Fitting: 'Cách vừa khung',
  'Only matters once an aspect ratio is set.': 'Chỉ có nghĩa khi đã chọn một tỉ lệ khung.',
  'Crop — centred on the faces when the photo has any.':
    'Cắt — canh theo khuôn mặt nếu ảnh có mặt.',
  'Fit inside — nothing is cropped, the gap becomes a border.':
    'Lồng vừa — không cắt gì, phần thừa thành viền.',
  'Border colour': 'Màu viền',
  '1–100. JPEG only.': '1–100. Chỉ có nghĩa với JPG.',
  'Keep the frame': 'Giữ nguyên',
  '1:1': '1:1',
  '4:5': '4:5',
  '9:16': '9:16',
  '2:3': '2:3',
  '3:2': '3:2',
  'Watermark: {n} layers from the Design tab': 'Watermark: {n} lớp lấy từ tab Thiết kế',
  'No watermark on this channel.': 'Kênh này không có watermark.',
  'Use this batch’s design': 'Lấy thiết kế của lô này',
  'Copies that design onto this channel — it then rides along on every photo of the batch, redrawn at each channel’s own size.':
    'Chép thiết kế đó sang kênh này — từ đó nó đi theo mọi ảnh của lô, vẽ lại ở đúng khổ của từng kênh.',
  'No photo in this batch has a design yet — make one in the Design tab first.':
    'Chưa ảnh nào trong lô có thiết kế — dựng một cái ở tab Thiết kế trước đã.',

  /* ══ KHỐI B · ALBUM IN (mục 9, phiên 3) — chỉ mũi B thêm khoá dưới dòng này ══
     Khoá ĐÃ CÓ trong bảng và cố ý KHÔNG khai lại ở đây (một object không có hai khoá cùng tên):
     `Photos` `Selected` `Custom` `Cancel` `Undo` `Redo` `Close` `Output folder` `Choose…`
     `Open folder` `Two side by side` `Two stacked` `Three columns` `Big left + two`
     `Big top + two` `Grid 2×2` — nhãn bố cục dùng chung với bảng bố cục collage, một khái niệm
     một bản dịch. */
  Album: 'Album',
  Albums: 'Album',
  'New Album': 'Album mới',
  'Album name': 'Tên album',
  Kept: 'Đã giữ',
  'Whole library': 'Cả thư viện',
  'Kept photos are what the client picked — that is the album, in order.':
    'Ảnh GIỮ chính là ảnh khách đã chọn — đó là quyển album, theo đúng thứ tự.',
  'Page size': 'Khổ trang',
  'Width (cm)': 'Rộng (cm)',
  'Height (cm)': 'Cao (cm)',
  'Spread (two pages wide)': 'Trải hai trang',
  'One layout covers both open pages. The fold has no bleed.':
    'Một bố cục phủ cả hai trang mở ra. Nếp gấp giữa không có tràn lề.',
  Pages: 'Số trang',
  'Bleed (mm)': 'Tràn lề (mm)',
  'Safe margin (mm)': 'Lề an toàn (mm)',
  'No photos in that group yet.': 'Nhóm này chưa có ảnh nào.',
  '{n} photos do not fit on {p} pages — a page holds at most {max} cells.':
    '{n} ảnh không xếp vừa {p} trang — mỗi trang tối đa {max} ô.',
  'Create album': 'Dựng album',
  Back: 'Quay lại',
  'Trim and safe-margin guides': 'Đường thành phẩm và lề an toàn',
  'Fit faces': 'Canh mặt',
  /* Nút Dừng cạnh thanh tiến độ quét mặt (30/08). `Stop` và `Stopping…` đã có sẵn (nút Dừng của
     MiniMax / của lô xuất ⌘E) — cố ý KHÔNG khai lại, một khoá hai lần là TS1117. Ở đây chỉ thêm
     câu tooltip nói rõ DỪNG CÁI GÌ: màn album có thể có lô xuất đang chạy trên header cùng lúc,
     nên «Dừng» trần là một câu hỏi chứ không phải một lời chỉ dẫn. */
  'Stop fitting faces': 'Dừng canh mặt',
  'Export album': 'Xuất album',
  'Add page': 'Thêm trang',
  'Duplicate page': 'Nhân đôi trang',
  'Delete page': 'Xoá trang',
  'Page layout': 'Bố cục trang',
  'No albums yet': 'Chưa có album nào',
  'All albums': 'Tất cả album',
  Open: 'Mở',
  'Delete album': 'Xoá album',
  '{p} pages · {n} photos': '{p} trang · {n} ảnh',
  'Choose a folder…': 'Chọn một thư mục…',
  'Multi-page PDF': 'PDF nhiều trang',
  'Page JPEGs are always written, PDF or not.':
    'JPG từng trang luôn được ghi, có làm PDF hay không.',
  'Crop marks (mm)': 'Dấu cắt xén (mm)',
  '0 = none. A white band this wide is added round each page, with the trim marks in it.':
    '0 = không vẽ. Mỗi trang được viền thêm một dải trắng rộng bấy nhiêu, dấu cắt nằm trong dải đó.',
  '{n} empty pages are skipped.': 'Bỏ qua {n} trang rỗng.',
  '{n} cells are still empty.': 'Còn {n} ô chưa có ảnh.',
  '{n} photos are no longer in the library — those cells print empty.':
    '{n} ảnh không còn trong thư viện — những ô đó in ra trống.',
  'Page {n} of {total}': 'Trang {n}/{total}',
  'Building the PDF…': 'Đang ghép PDF…',
  '{n} pages · PDF {mb} MB': '{n} trang · PDF {mb} MB',
  '{n} page JPEGs written.': 'Đã ghi {n} file JPG trang.',
  /* Nhãn bố cục RIÊNG của album — bốn mẫu collage chưa có. */
  'One photo, full page': 'Một ảnh tràn trang',
  'One photo with margin': 'Một ảnh chừa lề',
  'Big left, tall right': 'Lớn trái, dọc phải',
  'Four columns': 'Bốn cột',
  'Big top + three': 'Lớn trên + ba',
  /* Câu LỖI / TOAST của luồng album. Chúng đi qua `translate(getLang(), …)` trong store và trong
     `albumExport.ts`, mà gate `check:i18n` KHÔNG quét được dạng đó (biểu thức của gate là
     `translate\(\s*[^,()]+,` — «getLang()» có ngoặc nên không khớp). Nên phải khai TAY ở đây và
     nhớ điều đó khi thêm câu mới: gate xanh KHÔNG chứng minh khối này đủ. */
  'That album is no longer on disk.': 'Album này không còn trên đĩa.',
  '{n} photos in this album are no longer in the library — those cells are empty.':
    '{n} ảnh của album không còn trong thư viện — những ô đó đang trống.',
  'This engine build cannot render album pages — restart the engine on the current build.':
    'Bản engine này chưa dựng được trang album — khởi động lại engine bằng bản hiện hành.',
  'Every page in this album is still empty — nothing to export.':
    'Mọi trang trong album đều còn trống — không có gì để xuất.',
  'The engine did not write these pages: {list}. The PDF was not built.':
    'Engine không ghi được những trang này: {list}. Chưa ghép PDF.',
  'Export cancelled.': 'Đã huỷ lượt xuất.',
  'The engine restarted while the album was exporting.':
    'Engine khởi động lại giữa lúc đang xuất album.',
  'Album export {state}.': 'Lượt xuất album: {state}.',
  'This engine build cannot write album PDFs yet — restart the engine on the current build. The page JPEGs are already on disk.':
    'Bản engine này chưa ghi được PDF album — khởi động lại engine bằng bản hiện hành. File JPG từng trang đã nằm trên đĩa rồi.',
  'Page size mismatch: {px} px over {mm} mm is {got} DPI, not {want}.':
    'Khổ trang không khớp: {px} px trên {mm} mm ra {got} DPI, không phải {want}.',
  /* Lý do từ chối của `parseAlbumDoc` (lib/album.ts) — ném khoá TIẾNG ANH, `ToastViewport`
     dịch lúc VẼ qua `t(row.text)`; câu thứ ba ('the file is not valid JSON') dùng lại khoá
     của Fast Cut ở trên. Gate `check:i18n` soi riêng chuỗi `throw` của album.ts (24/08). */
  'the file is not a saved album': 'file này không phải một album đã lưu',
  'the album has no readable page': 'album không còn trang nào đọc được',
  /* aria-label của ô trống trên trang album (`AlbumCell.tsx`) — chữ chỉ trình đọc màn hình
     đọc, nhưng chuẩn «toàn bộ giao diện tiếng Việt» không trừ VoiceOver ra. */
  'Empty cell': 'Ô trống',
  /* ══ HẾT KHỐI B ══ */

  /* ══ KHỐI C · HIGHLIGHT — chỉ mũi C thêm khoá dưới dòng này ══ */
  'Build highlight': 'Dựng highlight',
  Music: 'Nhạc',
  Track: 'Bản nhạc',
  'Beat detection': 'Dò nhịp',
  'Working…': 'Đang chạy…',
  Confidence: 'Độ tin cậy',
  'Phase offset (s)': 'Lệch pha (giây)',
  Length: 'Độ dài',
  Scenes: 'Số cảnh',
  'Footage to draw from': 'Tư liệu để chọn',
  '{seconds}s across {count} clips': '{seconds}s trong {count} clip',
  'Not enough footage for {count} distinct scenes — {reused} of them reuse a clip.':
    'Không đủ tư liệu cho {count} cảnh khác nhau — {reused} cảnh phải lấy lại từ đoạn đã dùng.',
  'There is no usable footage on the timeline yet. Load a video first.':
    'Trên timeline chưa có tư liệu nào dùng được. Nạp video trước đã.',
  'Could not place a single scene — the footage is shorter than one beat.':
    'Không đặt nổi một cảnh nào — tư liệu ngắn hơn một nhịp.',
  'Could not read that audio file. Has it been moved or renamed?':
    'Không đọc được file nhạc đó. File có bị chuyển chỗ hay đổi tên không?',
  'This build could not decode that audio format. Try an MP3, M4A or WAV.':
    'Bản này không giải mã được định dạng nhạc đó. Thử MP3, M4A hoặc WAV.',
  'That track is longer than 10 minutes. Trim it, or pick a shorter one.':
    'Bản nhạc dài quá 10 phút. Cắt bớt, hoặc chọn bản ngắn hơn.',
  'The engine is not answering, so beats cannot be detected. Fast Cut still works.':
    'Engine không trả lời nên không dò được nhịp. Fast Cut vẫn chạy bình thường.',
  'This engine build has no beat detection. Update the engine to use it.':
    'Bản engine này chưa có phần dò nhịp. Cập nhật engine để dùng.',
  'Beat detection failed: {error}': 'Dò nhịp hỏng: {error}',
  '{count} beat slots had no clip long enough — the timeline has that many gaps.':
    'Có {count} khe nhịp không đoạn nào đủ dài — timeline sẽ hở đúng ngần ấy chỗ.',

  /* ══ KHỐI A · GALLERY GIAO KHÁCH (mục 8, phiên 3) — chỉ mũi A thêm khoá dưới dòng này ══ */
  'Hand over to the client': 'Giao khách',
  'Hand over to the client…': 'Giao khách…',
  'Load the client’s picks': 'Nạp lựa chọn của khách',
  'Load the client’s picks…': 'Nạp lựa chọn của khách…',
  'Building the gallery… {done}/{total}': 'Đang dựng gallery… {done}/{total}',
  'Which photos': 'Ảnh nào',
  Selected: 'Đang chọn',
  'On the filmstrip': 'Đang bày trên dải phim',
  'This shoot': 'Cả buổi',
  'Choose where the gallery folder goes': 'Chọn chỗ đặt thư mục gallery',
  'Choose where the gallery folder goes first.': 'Chọn chỗ đặt thư mục gallery trước đã.',
  'A folder named “Gallery <client> <date>” is created inside it.':
    'Bên trong nó sẽ có một thư mục tên «Gallery <tên khách> <ngày>».',
  'Preview size': 'Khổ ảnh xem',
  light: 'bản nhẹ',
  'Message for the client': 'Lời nhắn cho khách',
  'e.g. Pick the shots you love, we retouch those.':
    'ví dụ: Anh chị chọn những tấm ưng ý, bên em chỉnh những tấm đó nhé.',
  'Let the client download the preview files': 'Cho khách tải ảnh xem về máy',
  'Limit how many they can pick': 'Giới hạn số tấm khách được chọn',
  'Watermark the preview photos': 'Đóng dấu chìm lên ảnh xem',
  'Ask for a password': 'Hỏi mật khẩu trước khi xem',
  'This only keeps a stray click out — anyone who opens the folder still sees the photos.':
    'Đây chỉ là tấm rèm cho người mở nhầm — ai mở thư mục vẫn thấy ảnh.',
  '{n} photos · about {mb} MB · about {phut} min': '{n} tấm · khoảng {mb} MB · khoảng {phut} phút',
  'This batch is empty.': 'Lô này không có tấm nào.',
  '{n} photos are left out — this app cannot read them right now (is the engine running?).':
    '{n} tấm bị bỏ ra ngoài — lúc này app chưa đọc được chúng (engine đã chạy chưa?).',
  'Build the gallery': 'Dựng gallery',
  'Getting ready…': 'Đang chuẩn bị…',
  'Writing the web page…': 'Đang ghi trang web…',
  '{done} of {total} photos': '{done}/{total} tấm',
  '{n} photos could not be read and were left out.': '{n} tấm không đọc được nên bị bỏ ra ngoài.',
  'Give the client the whole folder. Open index.html on a computer — Chrome or Safari.':
    'Gửi khách CẢ thư mục. Mở index.html trên máy tính — Chrome hay Safari đều được.',
  'Open the folder': 'Mở thư mục',
  'The client gallery is ready — {n} photos.': 'Gallery giao khách đã xong — {n} tấm.',
  'A client gallery is already being exported.': 'Đang có một lô gallery chạy dở.',
  'No photo to hand over — pick photos, or open a shoot first.':
    'Không có tấm nào để giao — chọn ảnh, hoặc mở một buổi trước đã.',
  'This engine build cannot write two sizes in one pass yet (it was not restarted after the update). Restart the engine, then try again.':
    'Bản engine này chưa ghi được hai khổ trong một lượt (nó chưa khởi động lại sau khi cập nhật). Khởi động lại engine rồi thử lại.',
  'This engine build cannot name the exported files (it was not restarted after the update). Restart the engine, then try again.':
    'Bản engine này chưa đặt được tên file xuất (nó chưa khởi động lại sau khi cập nhật). Khởi động lại engine rồi thử lại.',
  'The engine wrote no photo — nothing was handed over.':
    'Engine không ghi được tấm nào — chưa có gì được giao cả.',
  'The gallery export was cancelled.': 'Đã huỷ lượt xuất gallery.',
  'The gallery folder is written, but this app could not remember it — loading the client’s picks back will not work.':
    'Thư mục gallery đã ghi xong, nhưng app không nhớ được nó — chiều nạp lựa chọn của khách sẽ không chạy.',
  'Client gallery': 'Gallery giao khách',
  'the export failed': 'lô xuất hỏng',
  'Pick the file the client sent…': 'Chọn file khách gửi…',
  '…or paste the short code': '…hoặc dán mã ngắn',
  'It looks like {sample}': 'Nó trông như {sample}',
  'Check this': 'Kiểm tra',
  'Client selection': 'Lựa chọn của khách',
  Gallery: 'Gallery',
  'The client picked': 'Khách chọn',
  'Will be flagged Keep': 'Sẽ gắn cờ GIỮ',
  'No longer in the library': 'Không còn trong thư viện',
  'Numbers this gallery does not have': 'Số không có trong gallery này',
  Notes: 'Ghi chú',
  'none — a short code carries no notes': 'không có — mã ngắn không mang ghi chú',
  'None of those photos are in the library right now.':
    'Không tấm nào trong số đó đang có trong thư viện.',
  'Flag them Keep': 'Gắn cờ GIỮ',
  '{n} photos are now flagged Keep.': 'Đã gắn cờ GIỮ cho {n} tấm.',
  '{n} of them are no longer in the library.': '{n} tấm trong số đó không còn trong thư viện.',
  'No gallery here matches that selection ({n} galleries on file). Open the shoot it belongs to, then try again.':
    'Không gallery nào ở đây khớp với lựa chọn này (app đang nhớ {n} gallery). Mở buổi của nó rồi thử lại.',
  'This build cannot read files from disk — paste the short code instead.':
    'Bản này không đọc được file từ đĩa — dán mã ngắn vào ô bên dưới.',
  'there is nothing to read — the file or the code is empty':
    'không có gì để đọc — file hoặc mã đang rỗng',
  'that looks like a short code but it is missing a part — it should look like {sample}':
    'trông giống mã ngắn nhưng thiếu một phần — nó phải có dạng {sample}',
  'the code has a part this app cannot read: {part}':
    'trong mã có một đoạn app không đọc được: {part}',
  'this is neither a selection file nor a short code — paste the {prefix}… line, or pick the .json file the client sent':
    'đây không phải file lựa chọn, cũng không phải mã ngắn — dán dòng {prefix}… , hoặc chọn file .json khách gửi',
  'this JSON file is not a client selection': 'file JSON này không phải lựa chọn của khách',
  'the file is not a saved client gallery': 'file này không phải một gallery giao khách đã lưu',

  /* ── TELEMETRY LỖI TỰ NGUYỆN (mục 15, 23/08) — dải báo `SuCoBanner.tsx` ──────────────────
     Chữ ở đây phải nói ĐỦ ba điều trong một dòng người dùng đọc lướt: có chuyện vừa hỏng · app
     hỏi chứ không tự làm · thứ sẽ đi là một file trên Desktop chứ không phải một cú gửi lên
     mạng. Câu «app KHÔNG tự gửi» lặp lại ở tooltip nút Gửi và ở trong chính file .zip — ba chỗ
     cùng một lời hứa là cố ý, vì đây là lời hứa mà người dùng phải tin mới bấm được. */
  'View report': 'Xem báo cáo',
  Send: 'Gửi',
  'Do not ask again': 'Đừng hỏi nữa',
  'The report is written as a .zip on your Desktop. The app sends nothing by itself.':
    'Báo cáo được ghi thành một file .zip trên Desktop. App không tự gửi gì cả.',
  'Never offer to report a crash again. Turn it back on in the Control Center.':
    'Không hỏi về sự cố nữa. Bật lại được trong Trung tâm cấu hình.',
  'Nothing leaves this machine: the report is a .zip on your Desktop, and you decide whether to send it.':
    'Không gì rời khỏi máy này: báo cáo là một file .zip trên Desktop, gửi hay không là do Đại ca.',
  'Files in the report': 'Các file trong báo cáo',
  'What each field means': 'Từng trường nghĩa là gì',
  'Preparing the report…': 'Đang gom báo cáo…',
  'Report saved to {path} — send that .zip to the developer over Zalo.':
    'Đã ghi báo cáo: {path} — kéo file .zip đó vào Zalo gửi cho người viết app.',
  'Could not write the report — {e}': 'Không ghi được báo cáo — {e}',
  /* ── Strings merged from the bug-fix lanes; each `// i18n-<lane>.json` line below names its lane ── */
  // i18n-cutrender.json
  // Mũi SCRIPT 29/08: script CẮT ĐƯỢC nhóm gộp rồi (xem engine/nhomGop.ts). Chỉ còn từ chối
  // đúng ca nguồn `web:` — handle của trình duyệt, không shell nào mở được.
  'The script cannot open the sources behind these merged groups: {names}. Those pieces came from a file picked in the browser, which has no path a shell can open. Render with the desktop app.': 'Script không mở được nguồn của các nhóm gộp này: {names}. Các mảnh đó đến từ file chọn trong trình duyệt, không có đường dẫn nào shell mở được. Hãy render bằng app desktop.',
  // i18n-download.json
  'Fast Cut cannot open this format': 'Fast Cut không nhận định dạng này',
  /* ══ CONTROL CENTER · CHỮ CỦA KHUNG (gộp 27/08, mũi C2 — bảng `STR` 219 dòng của
     `ControlCenter.tsx` dọn về đây, file đó hết bảng chữ cục bộ) ══════════════════════════════
     CHỈ chữ của KHUNG drawer: tiêu đề, nút, callout, tooltip. Tên/giải thích NÚM vẫn đến từ
     schema hai thứ tiếng của engine (`label_en`/`help_en` trong `tuning.py`) — không một tên
     núm nào được chép vào đây. Khoá ĐÃ CÓ sẵn trong từ điển và cố ý KHÔNG khai lại (một object
     không có hai khoá cùng tên): `Try again` · `Restart engine` · `Restarting…` · `Save`. */
  'Engines, knobs, and what is not built yet': 'Engine, núm vặn và những gì chưa có',
  '{k} knobs · {g} groups': '{k} núm · {g} nhóm',
  'Open every group': 'Mở mọi nhóm',
  'Close every group': 'Đóng mọi nhóm',
  "Show every knob's explanation at once": 'Hiện lời giải thích của mọi núm',
  'Close Control Center': 'Đóng Control Center',
  'Search groups, engines or knobs…': 'Tìm nhóm, engine hoặc núm…',
  'No group matches “{q}”.': 'Không có nhóm nào khớp “{q}”.',
  'Could not read the knob table from the engine.': 'Không đọc được bảng núm từ engine.',
  '1 value was clamped to its valid range by the engine.':
    '1 giá trị đã bị engine kẹp về khoảng hợp lệ.',
  '{n} values were clamped to their valid range by the engine.':
    '{n} giá trị đã bị engine kẹp về khoảng hợp lệ.',
  'The engine did not accept these values. Nothing was written.':
    'Engine không nhận bộ giá trị này. Chưa có gì được ghi.',
  'Saved. The preview is being rebuilt with the new parameters.':
    'Đã lưu. Preview đang được dựng lại với tham số mới.',
  'Unsaved changes to the engine parameters.': 'Có thay đổi tham số engine chưa lưu.',
  'Save and close': 'Lưu và đóng',
  'Restore defaults': 'Khôi phục mặc định',
  'Confirm — restore defaults': 'Chắc chắn — khôi phục mặc định',
  "Delete the tuning file and go back to the engine's own defaults":
    'Xoá file cấu hình và quay về mặc định gốc của engine',
  'The engine is back on the installed build.': 'Engine đã dậy lại với bản đang cài.',
  'The engine did not come back — check the log and try again.':
    'Engine không dậy lại được — xem log rồi thử lần nữa.',
  'Stop the Python engine and start it again — use after updating the app so the engine picks up new code. Takes a few seconds; the photo on stage stays put.':
    'Tắt engine Python rồi mở lại — dùng sau khi cập nhật app để engine nạp mã mới. Mất vài giây; ảnh đang xem giữ nguyên, khung mới dựng lại khi engine dậy.',
  'An export is running — restarting would kill the batch. Wait for it to finish or cancel it first.':
    'Đang xuất ảnh — khởi động lại sẽ giết lô đang chạy. Đợi xuất xong hoặc huỷ lô trước.',
  'Open log folder': 'Mở thư mục log',
  'Collect logs to send': 'Gom log để gửi',
  'Zip engine.log + engine-stderr.log + session files + machine info onto the Desktop — attach that file when reporting a bug':
    'Gom engine.log + engine-stderr.log + phiên làm việc + thông tin máy thành một file .zip trên Desktop — gửi file đó khi báo lỗi',
  'Collecting logs…': 'Đang gom log…',
  'Logs collected: {p}': 'Đã gom log: {p}',
  'Could not collect logs — {e}': 'Không gom được log — {e}',
  'Ask before sending a crash report': 'Hỏi trước khi gửi báo cáo sự cố',
  'Crash report prompt is OFF': 'Đang TẮT hỏi báo cáo sự cố',
  'The app asks “send a report to the developer?” after a crash. Click to turn that prompt off.':
    'App đang hỏi «gửi báo cáo cho người viết app?» mỗi khi có sự cố. Bấm để tắt hẳn lời hỏi đó.',
  'The crash report prompt is off. Click to turn it back on — the app still never sends anything by itself, it only asks.':
    'Đã tắt lời hỏi báo cáo sự cố. Bấm để bật lại — app vẫn KHÔNG bao giờ tự gửi gì, chỉ hỏi.',
  'build {b}': 'build {b}',
  SAVING: 'ĐANG LƯU',
  SAVED: 'ĐÃ LƯU',
  UNSAVED: 'CHƯA LƯU',
  '{n} EDITED': '{n} ĐÃ VẶN',
  '1 knob in this group differs from its default': '1 núm trong nhóm này khác mặc định',
  '{n} knobs in this group differ from their defaults': '{n} núm trong nhóm này khác mặc định',
  ' — double-click to restore the default': ' — double-click để về mặc định',
  'Restore the default for {label}': 'Về mặc định cho {label}',
  'Restore the default ({v})': 'Về mặc định ({v})',
  'What {label} does': '{label} làm gì',
  '{v} IPD ≈ {px} px on this photo': '{v} IPD ≈ {px} px trên ảnh này',
  'The low bound is above the high bound. The engine clamps each number into its own range but never reorders the pair, so this leaves the skin mask empty.':
    'Cận dưới đang lớn hơn cận trên. Engine chỉ kẹp từng số vào khoảng của nó chứ không đảo lại thứ tự, nên cặp này làm mặt nạ da rỗng im lặng.',
  '{label} — value {i} of {n}': '{label} — giá trị {i}/{n}',
  'Toggle the diagnostic layers drawn over the face: face frame, anatomical oval, landmarks. Changes what you see on the canvas, never the exported pixels.':
    'Bật/tắt các lớp vẽ đè khi soi khuôn mặt: khung mặt, oval giải phẫu, landmark. Ảnh hưởng phần hiển thị kiểm tra trên canvas, không đổi pixel ảnh xuất.',
  'NOT WIRED': 'CHƯA NỐI',
  'The engine does not read this knob yet — turning it changes nothing in the image. It sits here so wiring it up is a flip, not a rebuild.':
    'Núm này chưa được engine đọc — vặn không đổi gì trên ảnh. Nó nằm đây để ngày nối chỉ việc bật, không phải dựng lại.',
  'Higher: ': 'Tăng lên: ',
  'Lower: ': 'Giảm xuống: ',
  Model: 'Model',

  /* ── KHU CÀI ĐẶT AI — CHỮ SỐNG SÓT SAU KHI KHU ẤY BỊ GỠ (mũi TAB-AI 30/08 → dọn 08/09) ─────
     `components/AiSettings.tsx` và `lib/aiProviders.ts` KHÔNG CÒN (biên lai `check:ai:noimay`:
     «bốn file đã xoá»), nên `AI_PROVIDERS` lẫn bảng `CAU_THIEU` cũng biến mất theo. Mười lăm
     dòng từ điển phục vụ riêng hai bảng ấy — tám nhãn/mô tả nhà cung cấp + bảy câu «thiếu gì» —
     vẫn sống thêm hơn một tuần sau đó, vì chúng đi qua `t(biến)`: `check:i18n` chỉ soi chiều
     mã → từ điển nên KHÔNG cổng nào nhìn thấy chúng. 08/09 `check:i18n:mocoi` (chiều ngược) lôi
     cả mười lăm ra và xoá.
     Khu cài đặt AI quay lại thì khai khoá ở mảnh `i18n.<vùng>.ts`, đừng đắp tiếp vào literal
     này — và khai TRƯỚC khi có người đọc là gate mới đỏ ngay. */
  Provider: 'Nhà cung cấp',

  'This group has no knobs yet — its parameters are still constants in code, or the engine is not wired up.':
    'Nhóm này chưa có núm nào để vặn — tham số của nó còn nằm trong mã, hoặc engine chưa được nối.',
  'FILE MISSING': 'THIẾU FILE',
  /* Bốn nhãn + bốn tooltip trạng thái nhóm đi QUA BIẾN (`STATUS_LABEL_EN`/`STATUS_TITLE_EN`
     trong `ControlCenter.tsx`) — gate check-i18n-keys không thấy chúng, nên tám dòng dưới là
     thứ duy nhất giữ cho chúng không lọt tiếng Anh (cùng lẽ với ba trạng thái buổi chụp ở đầu
     từ điển). */
  PARTIAL: 'MỘT PHẦN',
  SUSPENDED: 'ĐANG TREO',
  'NOT BUILT': 'CHƯA CÓ',
  PLANNED: 'DỰ KIẾN',
  'Runs, but does not yet cover everything the group name implies':
    'Có chạy nhưng chưa phủ hết ý nghĩa của nhóm',
  'Model and code are in place; the call site is switched off on purpose':
    'Model và mã đã có, tầng gọi bị tắt có chủ ý',
  'No backend yet — the slot is kept so wiring it up is a flip, not a rebuild':
    'Chưa có backend — chỗ này giữ sẵn để ngày nối chỉ việc bật',
  'Not built and not certainly needed — one line so nobody has to ask again':
    'Chưa có và chưa chắc cần — giữ một dòng để khỏi phải hỏi lại',

  /* ══ THƯ VIỆN CHUNG (gộp 27/08, mũi C2) — cửa duyệt thư viện ảnh AI đã gỡ 04/09; khoá còn lại ở đây
     là khoá màn khác đang đọc (`check:i18n:mocoi` ngưỡng 0). ═══
     Khoá ĐÃ CÓ sẵn và cố ý KHÔNG khai lại: `Close` · `All` · `Kept` · `KEEP` (Fast Cut đặt,
     cùng nghĩa GIỮ) · `Save` · `Cancel` · `Delete`. Hai cụm «trùng chữ Anh, khác nghĩa» xử theo
     đúng đánh đổi khai ở đầu file — ĐỔI CÂU TIẾNG ANH cho khác đi, bản Việt giữ NGUYÊN TỪNG CHỮ:
     · huy hiệu 'TRANSPARENT' (TRONG SUỐT) ↔ nhãn trường 'TRANSPARENT BACKGROUND' (NỀN TRONG SUỐT);
     · bộ lọc 'KEPT' (ĐÃ GIỮ) ↔ trạng thái nút 'KEEPING' (ĐANG GIỮ) ↔ huy hiệu 'KEEP' (GIỮ). */
  Reload: 'Nạp lại',
  TEMPLATE: 'MẪU',
  KEPT: 'ĐÃ GIỮ',
  MODEL: 'MODEL',
  PIXELS: 'KÍCH THƯỚC',
  DATE: 'NGÀY',
  TAGS: 'THẺ',
  BATCH: 'LÔ',
  No: 'Không',
  Rename: 'Đổi tên',

  // i18n-retouch-gallery.json — gom bổ sung bởi mũi soát cuối (mũi i18n kết thúc trước khi file này xuất hiện)
  'Nothing was exported. The name template «{template}» needs the engine to name each photo (it has {seq}, or does not start with {name}) — the running engine is an older build that can only add a suffix after the original name. Edit it in the “Filename template” box, or restart the engine on the new build.':
    'Không xuất ảnh nào. Khuôn tên file «{template}» cần engine đặt tên theo từng ảnh (có {seq}, hoặc không mở đầu bằng {name}) — engine đang chạy là bản cũ chỉ thêm được hậu tố sau tên gốc. Sửa khuôn ở ô «Khuôn tên file», hoặc khởi động lại engine bản mới.',

  /* ══ WORKSPACE MINIMAX — MINIMAX cột trái (ModeTabs · PromptPanel · FrameInputs ·
     ReferenceTray · GenerateControls). Mũi cột phải + khung thêm khoá của họ ở ĐOẠN RIÊNG
     bên dưới — hai mũi không giẫm dòng nhau.
     Khoá ĐÃ CÓ sẵn và cố ý KHÔNG khai lại: 'Choose…' · 'Change…' · QUALITY · 'ASPECT RATIO' ·
     'Move up' · 'Move down' · Image · Video · Audio · Custom · Remove. ═══════════════════════ */
  'Generation mode': 'Chế độ tạo video',
  'T2V': 'T2V',
  'Text to video — prompt only': 'Chữ thành video — chỉ cần prompt',
  'Start Frame': 'Frame đầu',
  'Start + End': 'Đầu + Cuối',
  Reference: 'Tham chiếu',
  'The video follows ordered reference media': 'Video bám theo danh sách tham chiếu có thứ tự',
  PROMPT: 'CÂU LỆNH',
  'Describe the video — subject, motion, camera, lighting…':
    'Tả video bạn muốn — chủ thể, chuyển động, góc máy, ánh sáng…',
  'No image chosen': 'Chưa chọn ảnh',
  'Remove the start frame': 'Bỏ ảnh frame đầu',
  'Remove the end frame': 'Bỏ ảnh frame cuối',
  REFERENCES: 'THAM CHIẾU',
  'Video + Audio': 'Video + tiếng',
  /* Bốn nhãn LOẠI trên thẻ tham chiếu — caps vì là huy hiệu, không phải câu. */
  IMAGE: 'ẢNH',
  VIDEO: 'VIDEO',
  AUDIO: 'ÂM THANH',
  'VIDEO+AUDIO': 'VIDEO+TIẾNG',
  /* «Picture {n}» GIỮ TIẾNG ANH ở cả hai ngôn ngữ: nó là TOKEN thứ tự của engine h3 — prompt
     gọi đích danh «Picture 1» — dịch nó là cắt đứt sợi dây giữa thẻ và chữ trong prompt. */
  'Picture {n}': 'Picture {n}',
  'No references yet. Order matters — the prompt can call out Picture 1, Picture 2…':
    'Chưa có tham chiếu nào. Thứ tự có nghĩa — prompt gọi được đích danh Picture 1, Picture 2…',
  'Remove {name}': 'Bỏ {name}',
  'Only the desktop app can pick this file type': 'Loại file này chỉ chọn được ở bản desktop',
  'Native output: {w} × {h} px': 'Kích thước ra thật: {w} × {h} px',
  DURATION: 'ĐỘ DÀI',
  '{frames} frames · {sec} at {fps} fps': '{frames} frame · {sec} ở {fps} fps',
  'Seconds, 1–15': 'Số giây, 1–15',
  'Duration must be between 1 and 15 seconds.': 'Độ dài phải trong khoảng 1–15 giây.',
  Draft: 'Nháp',
  Balanced: 'Cân bằng',
  High: 'Cao',
  'A quick pass to test the prompt.': 'Một lượt nhanh để thử prompt.',
  'The validated default — speed and fidelity in balance.':
    'Mặc định đã kiểm chứng — cân giữa tốc độ và độ nét.',
  'Slowest, highest fidelity.': 'Chậm nhất, nét nhất.',
  // ── MiniMax · mũi SETUP 30/08: cảnh báo đoạn dài + bốn câu khung vẽ trong + trần tham chiếu.
  // Câu cảnh báo CỐ Ý không mang con số phút: chưa ai đo đường cong ấy trên máy này (xem
  // `minimax/core/presets.ts` mục LONG_CLIP_WARN_FRAMES). Nó nói xu hướng + lối đi vòng có sẵn.
  'Long clips get expensive fast. For anything longer, render several {n}-frame scenes and join them in Fast Cut.':
    'Đoạn càng dài càng đắt lên rất nhanh. Dài hơn nữa thì nên dựng vài cảnh {n} khung rồi nối lại bằng Fast Cut.',
  // Một TỪ, không một câu: nó nối vào sau hint đếm khung, và mặc định app là 10 giây nên gần
  // như ai cũng thấy nó — chỗ này là chỗ đắt nhất màn hình về ký tự (xem `check:chu`).
  'gets costly fast': 'đắt lên nhanh',
  'The engine takes at most {max} references — remove some.':
    'Engine chỉ nhận tối đa {max} tham chiếu — bớt bớt đi.',
  'Set both internal render sides, or neither.':
    'Đặt cả hai cạnh của khung vẽ trong, hoặc không đặt cạnh nào.',
  'Each internal render side must be a multiple of 32 pixels, at least 32.':
    'Mỗi cạnh của khung vẽ trong phải là bội của 32 pixel và không nhỏ hơn 32.',
  'The internal render canvas cannot be larger than the output size.':
    'Khung vẽ trong không được lớn hơn khung ra.',
  'The internal render canvas must match the output aspect ratio exactly.':
    'Khung vẽ trong phải đúng CHẰN CHẶN tỉ lệ của khung ra.',
  MEMORY: 'BỘ NHỚ',
  Fast: 'Nhanh',
  'Low Memory': 'Ít RAM',
  /* The two RAM-mode descriptions — settled UI copy; the translation keeps each clause's meaning. */
  'Keeps the model in RAM so the next generate starts faster. Recommended for 96 GB+ machines.':
    'Giữ model trong RAM để lượt tạo sau khởi động nhanh hơn. Khuyên dùng cho máy từ 96 GB.',
  'Uses less RAM, renders slower. For machines running other AI apps or with less RAM.':
    'Dùng ít RAM hơn, đổi lại render chậm hơn. Dành cho máy đang chạy nhiều app AI hoặc ít RAM.',
  SEED: 'SEED',
  Random: 'Ngẫu nhiên',
  'Same seed, same settings — same video. Leave empty for random.':
    'Cùng seed, cùng thiết lập — ra lại đúng video đó. Để trống là ngẫu nhiên.',
  'Seed must be digits only, up to 19.': 'Seed chỉ nhận chữ số, tối đa 19 ký tự.',
  'Write a prompt first.': 'Viết câu lệnh trước đã.', // cùng từ với nhãn ô «Câu lệnh» (05/09, R-13)
  'Choose a start frame.': 'Chọn ảnh frame đầu.',
  'There is an end frame but no start frame.': 'Có frame cuối mà chưa có frame đầu.',
  'Add at least one reference.': 'Thêm ít nhất một tham chiếu.',
  'Start/end frames and references cannot mix in one request.':
    'Frame đầu/cuối và tham chiếu không đi chung trong một lượt.',
  'The output size is outside the engine limits.': 'Kích thước ra nằm ngoài giới hạn của engine.',
  'Core Video Pack (FL2VA)': 'Gói video lõi (FL2VA)',
  'Reference Pack (Ref2VA)': 'Gói tham chiếu (Ref2VA)',
  /* Chỉ đường ĐỔI 28/08 (điểm 1): tab «Models» giữa thân đã về Control Center — «Settings» ở
     đây là nút bánh răng trên header, cùng chữ mà ba workspace kia đang dùng. */
  /* 11/09: câu này gọi ĐÚNG TÊN cái nút ngay bên cạnh nó. Từ 10/09 callout có một nút thật ghi
     «Mở Trung tâm cấu hình», mà câu bên dưới vẫn nói «mở Thiết lập» — hai cái tên cho một nơi,
     trong một khối ba dòng, bắt người dùng tự đoán chúng có phải một không. */
  'This mode needs the {pack}.':
    'Chế độ này cần {pack}.',
  'Generate the video': 'Tạo video',
  'GENERATE': 'TẠO VIDEO',
  /* ══ HẾT ĐOẠN MINIMAX cột trái ═══════════════════════════════════════════════════════════ */

  /* ══ WORKSPACE MINIMAX — MINIMAX cột phải + khung (MiniMaxWorkspace · PreviewPanel ·
     ModelPanel · HistoryPanel · LibraryPanel · MemoryStatus · SettingsPanel · toggle workspace
     trong Header). Khoá ĐÃ CÓ sẵn hoặc do đoạn cột trái khai, cố ý KHÔNG khai
     lại: Cancel · 'Try again' · Retry · 'Working…' · Open · 'Open folder' · 'Change…' · History ·
     QUALITY · LENGTH · STATUS · PROMPT · SEED · Draft · Balanced · High · Reference ·
     'Start Frame' · Create · Cancelled · 'Checking…' · 'Download progress' · 'OUTPUT FOLDER'.
     ══════════════════════════════════════════════════════════════════════════════════════ */
  /* Tooltip segment thứ tư của toggle — tên riêng, giữ nguyên ở cả hai ngôn ngữ như ba cái cũ. */
  'MiniMax::Engine': 'MiniMax::Engine',
  /* — Khung workspace: cột trái + (trước 28/08) bốn tab phụ cột phải —
       BA KHOÁ CỦA THANH TAB PHỤ GIỮ LẠI DÙ THÂN KHÔNG CÒN THANH ẤY (điểm 1 + điểm 9 đã dọn nó):
       `verify-ui-shell` canh việc thanh KHÔNG mọc lại bằng chính `aria-label` của nó, nên khoá
       phải còn để phép ấy tra được. Xoá khoá là làm câm cái gate đang giữ cửa. */
  'Secondary panels': 'Các panel phụ',
  Models: 'Model',
  'Every finished run and its settings': 'Mọi lượt đã xong cùng đầy đủ thiết lập',
  'Finished videos': 'Video đã xuất',
  Settings: 'Thiết lập',
  /* — PreviewPanel: sáu trạng thái sân khấu — */
  Preview: 'Xem trước',
  'No video yet': 'Chưa có video nào',
  /* Câu chỉ đường CŨ (cột Create còn ở bên trái) — bản thay thế «on the right» nằm ở ĐOẠN
     MŨI LAYOUT cuối file, khai cùng chỗ với các khoá khác của điểm 6/8/9. Giữ dòng này để
     không giẫm lên vùng của mũi khác; nó không còn call site nào. */
  'Preview frame of the video being generated': 'Khung hình xem trước của video đang tạo',
  'Generation progress': 'Tiến độ tạo video',
  'CANCELLING…': 'ĐANG HUỶ…',
  'Waiting for the engine to stop — the half-made output will be removed.':
    'Đang chờ engine dừng — phần video làm dở sẽ bị dọn.',
  'Stop this run — the half-made output is deleted, nothing is kept':
    'Dừng lượt này — phần làm dở bị xoá, không giữ lại gì',
  'Video ready': 'Video đã xong',
  'Open file': 'Mở file',
  'Clear the stage and set up the next video': 'Dọn sân khấu, chuẩn bị video tiếp theo',
  'New video': 'Video mới',
  /* Four human-readable error sentences — the raw code lives only in the tooltip. */
  'The engine could not finish this video. Nothing was saved.':
    'Engine không hoàn thành được video này. Chưa có gì được lưu.',
  /* Cùng cớ đổi chỉ đường như câu «This mode needs the {pack}…» ở đoạn cột trái (điểm 1). */
  'The model for this mode is not installed yet. Open Config Hub to download it.':
    'Model cho chế độ này chưa cài. Mở Trung tâm cấu hình để tải.',
  'The video rendered but could not be written to disk — check the output folder.':
    'Video đã render nhưng không ghi được xuống đĩa — kiểm tra thư mục xuất.',
  'Something went wrong — the video was not created.':
    'Có lỗi xảy ra — video chưa được tạo.',
  /* ── MŨI BUG-A 28/08 — bốn câu lỗi MỚI, mỗi câu cho một VIỆC PHẢI LÀM khác nhau ────────────
     Trước đợt săn bug này cả bốn ca đều rơi xuống câu chung «Có lỗi xảy ra», và bốn ca ấy đòi
     bốn hành động không liên quan gì nhau: cài lại app · chạy lại lượt · tải lại gói model ·
     đổi tham số. Xem bảng mã trong `PreviewPanel.tsx` — mã thô vẫn ở tooltip. */
  'The model files are incomplete or damaged — re-download the pack in Settings.':
    'File model thiếu hoặc hỏng — tải lại gói trong Thiết lập.',
  'The MiniMax engine is not installed in this build — reinstall the app.':
    'Bản cài này chưa có engine MiniMax — cài lại app.',
  'The engine stopped unexpectedly. Nothing was saved — try the run again.':
    'Engine dừng đột ngột. Chưa có gì được lưu — chạy lại lượt này.',
  'The engine refused these settings — change the mode or the size and try again.':
    'Engine từ chối bộ tham số này — đổi chế độ hoặc kích thước rồi thử lại.',
  'This run was stopped and its half-made output removed. Nothing was saved.':
    'Lượt này đã dừng và phần làm dở đã bị dọn. Chưa có gì được lưu.',
  'Start over': 'Làm lại từ đầu',
  /* — ModelPanel: hai thẻ gói, bảy trạng thái — */
  'Core Video Pack': 'Gói video lõi',
  'Reference Pack': 'Gói tham chiếu',
  'Text to Video · Start Frame · Start + End': 'Chữ thành video · Frame đầu · Đầu + Cuối',
  'Image · Video · Audio references': 'Tham chiếu ảnh · video · âm thanh',
  'Not installed': 'Chưa cài',
  Downloading: 'Đang tải',
  Paused: 'Tạm dừng',
  'Verifying…': 'Đang xác minh…',
  Installed: 'Đã cài',
  Error: 'Lỗi',
  'Verifying the downloaded files': 'Đang xác minh các file đã tải',
  DOWNLOAD: 'TẢI VỀ',
  Pause: 'Tạm dừng',
  'Stops the download and removes the partial files': 'Dừng tải và dọn các file dang dở',
  /* — ModelPanel: real measurements, human-readable errors, disk warning, licence gate — */
  'about {eta} left': 'còn khoảng {eta}',
  'file {done}/{total}': 'file {done}/{total}',
  'Could not read the model store — restart the app or pick the model folder again in Settings.':
    'Không đọc được kho model — mở lại app hoặc chọn lại thư mục model trong Thiết lập.',
  'The downloaded files failed verification — press Retry to re-check and repair this pack.':
    'File đã tải không qua được bước xác minh — bấm Thử lại để kiểm và vá gói này.',
  'The download stopped before finishing — press Retry to continue from where it left off.':
    'Lượt tải dừng giữa chừng — bấm Thử lại để tiếp tục từ chỗ đang dở.',
  'The disk is full — free up space, then press Retry to continue.':
    'Đĩa đã đầy — dọn bớt chỗ rồi bấm Thử lại để tiếp tục.',
  'Low disk space: after this pack the drive would drop below the 400 GB safety margin. You can still continue.':
    'Đĩa sắp chật: tải xong gói này, đĩa sẽ tụt dưới mốc an toàn 400 GB. Bạn vẫn có thể tải tiếp.',
  'Not now': 'Để sau',
  /* — HistoryPanel: bảng lượt đã xong — */
  'Text to Video': 'Chữ thành video',
  random: 'ngẫu nhiên',
  Completed: 'Hoàn thành',
  'Use again': 'Dùng lại',
  'No videos generated yet — every finished run lands here with its full settings.':
    'Chưa tạo video nào — mỗi lượt xong sẽ nằm ở đây cùng đầy đủ thiết lập.',
  MODE: 'CHẾ ĐỘ',
  SIZE: 'KÍCH THƯỚC',
  /* — LibraryPanel: thẻ video — */
  Folder: 'Thư mục',
  'The library is empty — every finished video is kept here for replay and reuse.':
    'Thư viện đang trống — mỗi video hoàn thành sẽ nằm ở đây để xem lại và dùng lại.',
  /* — MemoryStatus: RAM strip + Release Memory (final wording) — */
  /* «0 GB» ĐÃ RỜI KHỎI CÂU (mũi H3 28/08): con số RAM nay là số ĐO THẬT, hiện trong ngoặc ở
     nhánh «đã nạp». Giữ một hằng «0 GB» trong câu là giữ lại đúng lời nói dối Đại ca đã bắt. */
  'Weights not loaded — nothing in RAM. The model loads on the first Generate and stays for faster follow-ups.':
    'Chưa nạp weights — không có gì trong RAM. Model nạp ở lượt TẠO VIDEO đầu và ở lại cho các lượt sau nhanh hơn.',
  'A video is being generated — stop it first, then release the memory.':
    'Đang tạo video — dừng lượt đó trước, rồi hãy giải phóng RAM.',
  'Nothing is loaded, so there is nothing to release. After a real run this frees the model RAM without restarting the app.':
    'Chưa nạp gì nên chưa có gì để giải phóng. Sau một lượt chạy thật, nút này trả lại RAM của model mà không phải mở lại app.',
  'Release Memory': 'Giải phóng RAM',
  /* — MemoryStatus + PreviewPanel: wired to the real runtime — */
  'The model is warm in RAM — the next generate starts faster. Release it to get the RAM back.':
    'Model đang ấm trong RAM — lượt tạo sau khởi động nhanh hơn. Giải phóng để lấy lại RAM.',
  'Frees the model RAM without restarting the app — the next generate reloads it.':
    'Trả lại RAM của model mà không phải mở lại app — lượt tạo sau sẽ nạp lại.',
  'Reveals the finished video in Finder.': 'Hiện video vừa xong trong Finder.',
  'Opens the MiniMax output folder in Finder.': 'Mở thư mục xuất MiniMax trong Finder.',
  /* — SettingsPanel: hai đường dẫn placeholder — */
  'MODEL LOCATION': 'CHỖ ĐỂ MODEL',
  'Model packs live outside the app, so an app update never re-downloads 144 GB.':
    'Gói model nằm ngoài app, nên cập nhật app không bao giờ phải tải lại 144 GB.',
  'Finished videos are written here and listed in the Library.':
    'Video hoàn thành được ghi vào đây và liệt kê trong Thư viện.',
  /* — SettingsPanel: the live model-location row — */
  'Available in the desktop app.': 'Chỉ dùng được trong bản desktop.',
  /* ĐỔI CÂU 28/08 (mũi SĂN BUG): «tạm dừng hoặc huỷ» nay SAI — Tạm dừng không còn là lối ra,
     vì gói đang tạm dừng vẫn giữ `.part` trong kho cũ (`docs/BAY-NATIVE.md` §N2). */
  'A model pack is still unfinished — finish it or press Cancel before moving the model folder.':
    'Còn một gói model tải dở — tải xong hoặc bấm Huỷ trước khi dời thư mục model.',
  'That folder cannot be used — pick one on a writable drive.':
    'Không dùng được thư mục đó — chọn một thư mục trên ổ ghi được.',
  /* — SdcppKhoBlock: kho trọng số của đường «Sinh ảnh» trong tab AI (31/08). Câu chữ đi theo
       đúng khuôn cụm model-root của MiniMax ngay trên, để hai cụm đọc như một. — */
  'Change': 'Đổi',
  'Missing in this folder:': 'Thiếu trong thư mục này:',
  'This build has no image engine (sd-cli).': 'Bản dựng này chưa có engine sinh ảnh (sd-cli).',
  'AI IMAGE ENGINE': 'ENGINE SINH ẢNH AI',
  bundled: 'đóng kèm app',
  'Generation defaults': 'Mặc định sinh ảnh',
  Steps: 'Số bước',
  steps: 'bước',
  'Prompt adherence': 'Độ bám câu lệnh',
  'Seed (-1 = random)': 'Seed (−1 = ngẫu nhiên)',
  /* — Persistent History/Library + output folder + confirmed delete — */
  'Copy this run’s prompt, mode, quality, size, length, memory mode and seed back into the controls':
    'Chép prompt, chế độ, chất lượng, kích thước, độ dài, chế độ RAM và seed của lượt này về lại cụm điều khiển',
  'File missing': 'Mất file',
  'This file is no longer on disk.': 'File này không còn trên đĩa.',
  'Remove this entry from history — the file is already gone.':
    'Gỡ dòng này khỏi lịch sử — file vốn đã không còn.',
  // `Remove` đã có ở khối Retouch (dòng ~1565, 'Xoá') — dùng chung, không khai lần hai.
  Reuse: 'Dùng lại',
  'Delete this video from disk?': 'Xoá video này khỏi đĩa?',
  'Only this generated video is deleted. Source files and models are never touched.':
    'Chỉ video đã tạo này bị xoá. File nguồn và model không bao giờ bị đụng tới.',
  'Delete video': 'Xoá video',
  'Deletes this video file — asks first, names the file.':
    'Xoá file video này — hỏi trước, nêu rõ tên file.',
  'This video is still being rendered — cancel the run instead.':
    'Video này đang được render — hãy bấm Huỷ lượt chạy thay vì xoá.',
  'Could not delete the file — check Finder permissions.':
    'Không xoá được file — kiểm tra quyền trong Finder.',
  'Pick a different folder for finished videos — the app remembers it across restarts.':
    'Chọn thư mục khác cho video hoàn thành — app nhớ lựa chọn này qua các lần mở.',
  /* ══ HẾT ĐOẠN MINIMAX cột phải + khung ═══════════════════════════════════════════════════ */

  /* ══ WORKSPACE MINIMAX — MŨI LAYOUT (điểm 6 · 8 · 9 trong 12 điểm sửa của Đại ca, 28/08):
     khung xem giữ tỉ lệ · cột Create sang phải · History+Library xuống dải đáy.
     Vùng: PreviewPanel · MiniMaxFooter · MiniMaxWorkspace.
     Khoá ĐÃ CÓ nên cố ý KHÔNG khai lại: Library · History · Close · Completed · 'Finished
     videos' · 'Every finished run and its settings' · 'File missing' · 'Available in the
     desktop app.' · 'This file is no longer on disk.' · 'Reveals the finished video in
     Finder.' · 'Copy this video’s prompt back into the prompt box' · 'Text to Video' ·
     'Start Frame' · Reference · 'The library is empty…' · 'No videos generated yet…'.
     ══════════════════════════════════════════════════════════════════════════════════════ */
  /* — PreviewPanel: khung giữ tỉ lệ (điểm 6) + câu chỉ đường theo bố cục mới (điểm 8) — */
  'Pick a mode on the right, describe the video, then press Generate — the result plays here.':
    'Chọn chế độ ở cột phải, tả video bạn muốn, rồi bấm TẠO VIDEO — kết quả phát ở đây.',
  'The real pixel size this aspect produces': 'Kích thước pixel THẬT mà tỉ lệ này cho ra',
  'The stage keeps the aspect you picked — nothing here moves when a run starts.':
    'Khung xem giữ đúng tỉ lệ bạn chọn — bắt đầu tạo video thì không có gì ở đây xê dịch.',
  /* — MiniMaxFooter: dải đáy + ngăn mở rộng (điểm 9) — */
  'Finished work': 'Việc đã xong',
  'Open the full Library': 'Mở trọn Thư viện',
  'Open the full History': 'Mở trọn Lịch sử',
  'Close — Esc also works': 'Đóng — bấm Esc cũng được',
  /* ══ HẾT ĐOẠN MŨI LAYOUT ═════════════════════════════════════════════════════════════════ */

  /* ══ WORKSPACE MINIMAX — MŨI HEADER (điểm 4 «Export tách khỏi Generate» + điểm 10 «icon
     MiniMax trong switcher» trong 12 điểm sửa của Đại ca, 28/08).
     Vùng: minimax/components/ExportBar.tsx · Header.tsx (segment thứ tư).
     Khoá ĐÃ CÓ nên cố ý KHÔNG khai lại: EXPORT (dòng ~2117, «XUẤT») · 'OUTPUT FOLDER' ·
     'Change…' · 'Open folder' · 'Available in the desktop app.' · 'Opens the MiniMax output
     folder in Finder.' · 'Pick a different folder for finished videos — the app remembers it
     across restarts.' · 'MiniMax::Engine'.
     KHÔNG dùng lại khoá 'Export settings' của Retouch: bản VI của nó là «Thiết lập xuất ẢNH»,
     mà workspace này xuất VIDEO — dùng chung là câu dịch nói sai loại tệp.
     ══════════════════════════════════════════════════════════════════════════════════════ */
  'Video export settings': 'Thiết lập xuất video',
  'Video export settings — where finished videos are written, and what Export hands out':
    'Thiết lập xuất video — video hoàn thành ghi vào đâu, và nút XUẤT trao ra cái gì',
  'Nothing to export yet — generate a video first; Export then hands the finished file to Finder.':
    'Chưa có gì để xuất — hãy tạo một video trước; XUẤT sẽ trao file hoàn thành cho Finder.',
  'Every finished video was moved or deleted outside SKY — there is nothing left to hand out.':
    'Mọi video đã tạo đều bị dời hoặc xoá ngoài SKY — không còn gì để trao ra.',
  'Show {file} in Finder — the newest finished video, ready to drag into another app.':
    'Hiện {file} trong Finder — video mới nhất đã xong, kéo thẳng sang app khác được.',
  'Export shows the newest finished video ({file}) in Finder. The file itself stays in this folder.':
    'XUẤT hiện video mới nhất ({file}) trong Finder. Bản thân file vẫn nằm nguyên trong thư mục này.',
  'Finished videos are written here. Export then shows the newest one in Finder.':
    'Video hoàn thành được ghi vào đây. Nút XUẤT hiện cái mới nhất trong Finder.',
  /* ══ HẾT ĐOẠN MŨI HEADER ═════════════════════════════════════════════════════════════════ */

  /* ══ MŨI CC · CONTROL CENTER THEO WORKSPACE (28/08, điểm 1 của 12 điểm sửa) ═══════════════
     Chỉ mũi CC thêm khoá dưới dòng này — mỗi mũi một đoạn riêng, không giẫm dòng nhau. */
  /* ══ HẾT ĐOẠN MŨI CC ═════════════════════════════════════════════════════════════════════ */

  /* ══ WORKSPACE MINIMAX — MŨI RÁP (28/08): khoá VI của bốn mũi sửa UI mà không mũi nào kịp
     khai trước lúc dừng. Vùng: ModeTabs (điểm 3+5) · FrameInputs (điểm 3) · UpscalePanel
     (điểm 5) · GenerateControls (điểm 5 + điểm 7) · MediaThumb (điểm 2).
     Khoá ĐÃ CÓ nên cố ý KHÔNG khai lại: T2V · Reference · 'START FRAME' · 'END FRAME' ·
     'No image chosen' · 'Choose…' · 'Change…' · DURATION.
     ══════════════════════════════════════════════════════════════════════════════════════ */
  /* — ModeTabs: hai tab mới. «F2V» GIỮ NGUYÊN ở cả hai ngôn ngữ, cùng lẽ với «T2V» đã có: nó
       là TÊN chế độ của model, không phải câu tiếng người. — */
  'F2V': 'F2V',
  'Frame to video — starts from one image, with an optional end frame':
    'Frame thành video — mở đầu từ một ảnh, thêm ảnh kết thúc nếu muốn',
  /* «Upscale» thì DỊCH: khác «T2V/F2V», đây là một việc chứ không phải tên chế độ model. */
  Upscale: 'Phóng to',
  /* — FrameInputs: công tắc khung cuối (thay cho tab «Start + End» cũ) — */
  'Add an end frame': 'Thêm ảnh frame cuối',
  'The video will land on this second image instead of ending wherever the model takes it':
    'Video sẽ kết thúc đúng ở tấm ảnh thứ hai này, thay vì dừng ở chỗ model tự đi tới',
  /* — UpscalePanel: hai ô nhập. HAI KHOÁ ĐÃ CHẾT vì mode này nay chạy thật (mũi UPSCALE
       28/08) — 'Upscale is not connected…' và 'Each side gets {n} times longer.' đã bị GỠ
       HẲN chứ không để lại: một câu «chưa nối engine» nằm trong từ điển là một câu chờ ngày
       ai đó dán lại vào UI. Câu mới nằm ở đoạn MŨI UPSCALE cuối file. — */
  'No video chosen': 'Chưa chọn video',
  'Remove the source video': 'Bỏ video nguồn',
  SCALE: 'MỨC PHÓNG',
  /* — GenerateControls: ô nhập độ dài tuỳ ý (điểm 7) — */
  seconds: 'giây',
  '{frames} frames': '{frames} frame',
  'Between {min} and {max} seconds.': 'Từ {min} đến {max} giây.',
  /* — MediaThumb: alt của ô xem trước (điểm 2). Chỉ máy đọc màn hình nghe thấy. — */
  'Chosen file': 'File đã chọn',
  /* ══ HẾT ĐOẠN MŨI RÁP ════════════════════════════════════════════════════════════════════ */

  /* ══ WORKSPACE MINIMAX — MŨI FOOTER (28/08, việc mới của Đại ca: «footer Thư viện/Lịch sử
     cần design rõ đẹp như của bên retouch»).
     Vùng: MiniMaxFooter.tsx · LibraryPanel.tsx · HistoryPanel.tsx.
     Khoá ĐÃ CÓ nên cố ý KHÔNG khai lại: Library · History · Close · 'Finished work' ·
     'Finished videos' · 'Every finished run and its settings' · 'File missing' · 'File not
     found — it was moved or deleted outside SKY.' · Open · Folder · Reuse · Delete · Remove ·
     'Use again' · 'Delete this video from disk?' · 'Delete video' · Cancel · 'Only this
     generated video is deleted…' · 'Deletes this video file — asks first, names the file.' ·
     'Remove this entry from history — the file is already gone.' · 'Copy this run’s prompt,
     mode, quality, size, length, memory mode and seed back into the controls' · 'Reveals the
     finished video in Finder.' · 'Opens the MiniMax output folder in Finder.' · 'Available in
     the desktop app.' · 'This file is no longer on disk.' · 'This video is still being
     rendered — cancel the run instead.' · 'Could not delete the file — check Finder
     permissions.' · 'Open the full Library' · 'Open the full History' · 'Close — Esc also
     works' · 'The library is empty…' · 'No videos generated yet…'.
     ══════════════════════════════════════════════════════════════════════════════════════ */
  /* — Hàng đầu của dải: câu nói NẤC ĐANG CHỌN là gì (số đếm đã có chip riêng) — */
  'Finished videos, newest first.': 'Video đã xong, mới nhất trước.',
  'Every finished run and its settings, newest first.':
    'Mọi lượt chạy đã xong cùng thiết lập của nó, mới nhất trước.',
  /* — Thẻ ma: trạng thái rỗng có LỜI CHỈ ĐƯỜNG, không phải một lời than — */
  'No finished videos yet': 'Chưa có video nào xong',
  'No runs yet': 'Chưa có lượt chạy nào',
  /* — Lý do nút «dùng lại tham số» mờ: bản ghi lượt chạy không tra được (file sửa tay, hoặc
       history đã bị dọn mà video vẫn còn) — nói thẳng thay vì để một nút chết không lý do — */
  'This video has no saved run to restore.': 'Video này không còn bản ghi lượt chạy để khôi phục.',
  /* ══ HẾT ĐOẠN MŨI FOOTER ═════════════════════════════════════════════════════════════════ */

  /* ══ MŨI UPDATE (28/08) — KHỐI «ENGINE» TRONG CONFIG HUB CỦA CẢ BỐN WORKSPACE ═════════════
     Lệnh Đại ca: «đều cần có nút update engine như của bên download… app có thể check xem
     engine có version mới chưa… nếu update xong thì cũng cần có báo cáo là đã download… nếu
     update làm cần restart app thì cũng cần hiện yêu cầu restart».
     Vùng: components/EngineBlock.tsx · components/MiniMaxEngineBlock.tsx · lib/useKiemBanApp.ts
     · ControlCenter.tsx (thẻ RETOUCH::ENGINE) · cut/CutSettingsSection · download/DownloadSettingsSection.
     Khoá ĐÃ CÓ nên cố ý KHÔNG khai lại: ENGINE · STATUS · FOUND · READY · 'Checking…' ·
     'not found' · unknown · 'Updating…' · 'Update progress' · 'Updating — no percentage
     available' · 'Update yt-dlp' · 'RELEASED:' · '{days} day(s) ago' · 'Restart engine' ·
     'Restarting…' · 'You are on the latest build.' · 'Could not reach the server — {e}' ·
     'Version {version} is out, but it needs macOS {minMacos} or newer.' · 'No update location
     is configured — …'.
     ══════════════════════════════════════════════════════════════════════════════════════ */
  /* — Khối dùng chung — */
  'checking…': 'đang hỏi…',
  'This engine ships inside the app — it updates with the app installer, not over the network.':
    'Engine này nằm trong bản cài — nó cập nhật theo bản cài app, không tải qua mạng.',
  'Ask the engine’s own release page whether a newer build exists. One request, nothing is downloaded.':
    'Hỏi trang phát hành của chính engine xem đã có bản mới chưa. Một lượt hỏi, không tải gì.',
  'Ask the update server whether a newer SKY Engine installer exists. One request, nothing is downloaded.':
    'Hỏi máy chủ cập nhật xem đã có bản cài SKY Engine mới chưa. Một lượt hỏi, không tải gì.',
  'Check for a new engine': 'Kiểm tra bản engine mới',
  'Check for a new app build': 'Kiểm tra bản app mới',
  'Update engine': 'Cập nhật engine',
  'Restart required': 'Cần khởi động lại',
  'The new build is on disk, but the copy in memory is still the old one. Restart before the next run.':
    'Bản mới đã nằm trên đĩa, nhưng bản đang chạy trong bộ nhớ vẫn là bản cũ. Khởi động lại trước lượt chạy tới.',
  /* — Download / yt-dlp: engine DUY NHẤT tải nóng được — */
  'Ask the yt-dlp release page which build is newest. One request, nothing is downloaded.':
    'Hỏi trang phát hành yt-dlp xem bản nào mới nhất. Một lượt hỏi, không tải gì.',
  /* Khoá gọi ĐÚNG TÊN nút bên cạnh: chỗ gọi đè `updateLabel` thành «Update yt-dlp», nên bản Anh
     cũ («press Update engine») chỉ vào một nút không tồn tại. Sửa 28/08 tối lúc ráp ba mũi. */
  'yt-dlp {version} is out — press Update yt-dlp to fetch it.':
    'Đã có yt-dlp {version} — bấm Cập nhật yt-dlp để tải về.',
  'You are on the latest yt-dlp ({version}).': 'Đang dùng yt-dlp mới nhất ({version}).',
  /* Báo cáo sau tải — ba con số Đại ca cần: bản nào · bao nhiêu MB · ghi vào đâu. */
  'Downloaded yt-dlp {version} — {mb} MB written to {path}. It takes effect on the next download; no restart needed.':
    'Đã tải xong yt-dlp {version} — {mb} MB, ghi vào {path}. Có hiệu lực ngay ở lượt tải kế tiếp; không cần khởi động lại.',
  /* — Ba engine đi theo bản cài — */
  'SKY Engine {version} is out — install the new build to update this engine.':
    'Đã có SKY Engine {version} — cài bản mới để cập nhật engine này.',
  'MiniMax H3 runtime (sky-h3-bridge)': 'Runtime MiniMax H3 (sky-h3-bridge)',
  'ENGINE:': 'ENGINE:',
  'Retouch engine (Python + models)': 'Engine chỉnh ảnh (Python + model)',
  'API:': 'API:',
  'After installing the new build, restart the engine so it stops running the code that is still in memory.':
    'Sau khi cài bản mới, hãy khởi động lại engine để nó thôi chạy đoạn mã còn nằm trong bộ nhớ.',
  /* ══ HẾT ĐOẠN MŨI UPDATE ═════════════════════════════════════════════════════════════════ */

  /* ══ MŨI DỌN (28/08) — SỰ THẬT VỀ RUNTIME H3 TRONG CONFIG HUB ═════════════════════════════
     Đại ca báo «Runtime H3: không tìm thấy» ở bản dev. Truy ra: chữ ấy chỉ mọc khi UI KHÔNG HỎI
     ĐƯỢC vỏ native (bản web `npm run dev`) — không phải engine thiếu. Ba khoá dưới đây là hai
     câu nói đúng sự thật ấy + nhãn thay cho «not found». Vùng: components/MiniMaxEngineBlock.tsx.
     Chỉ mũi DỌN thêm khoá dưới dòng này. ══════════════════════════════════════════════════ */
  /* «chỉ có ở bản cài», KHÔNG phải «chỉ có trong bản cài» (mũi B, 29/08). Câu cũ cần 122 px
     trong một ô 117 px của `StatRow` (nhãn `MiniMax H3 runtime (sky-h3-bridge)` là `shrink-0`
     nên nó ăn hết hàng) — đo trên Chrome thật ở Config Hub MiniMax, cả 1512×950 lẫn 1280×800.
     Bốn chữ cái rút đi trả lại 20 px; nghĩa không đổi. `StatRow` nay cũng gắn `title` nên kể
     cả khi một bản dịch tương lai lại dài ra thì chữ vẫn đọc lại được. */
  'installed app only': 'chỉ có ở bản cài',
  'The app could not read the runtime status. The message below is what the native side said.':
    'App không đọc được trạng thái runtime. Câu bên dưới là nguyên văn lời phía native trả về.',
  /* ══ HẾT ĐOẠN MŨI DỌN ════════════════════════════════════════════════════════════════════ */

  /* ══ MŨI UPSCALE (28/08) — mode «Phóng to» nối đường THẬT bằng ffmpeg đóng kèm.
     Vùng: UpscalePanel.tsx · UpscaleStage.tsx · GenerateControls.tsx (nhánh upscale) ·
     LibraryPanel.tsx · ModeTabs.tsx.
     Khoá ĐÃ CÓ nên cố ý KHÔNG khai lại: 'SOURCE VIDEO' · 'No video chosen' · 'Remove the
     source video' · SCALE · 'Choose…' · 'Change…' · Cancel · 'CANCELLING…' · 'Open file' ·
     'Open folder' · 'Try again' · 'Start over' · 'Video ready' · Cancelled · 'Available in
     the desktop app.' · 'Reveals the finished video in Finder.' · 'Opens the MiniMax output
     folder in Finder.' · 'This run was stopped and its half-made output removed. Nothing was
     saved.' · 'Waiting for the engine to stop — the half-made output will be removed.' ·
     'Stop this run — the half-made output is deleted, nothing is kept'.

     LƯU Ý DỊCH: KHÔNG dịch «Upscale/Enlarge» thành «Nâng cấp AI» hay bất cứ chữ nào gợi ý có
     mô hình dựng thêm chi tiết. Đây là nội suy ảnh; cả mũi này viết ra để câu đó đúng.
     ══════════════════════════════════════════════════════════════════════════════════════ */
  'Enlarge a finished video — image scaling, not AI':
    'Phóng to một video đã xong — nội suy ảnh, không phải AI',
  'This enlarges the picture with an image algorithm (Lanczos + light sharpening). It is not AI — no new detail is invented.':
    'Việc này phóng to hình bằng thuật toán ảnh (Lanczos + làm nét nhẹ). KHÔNG phải AI — không có chi tiết mới nào được dựng thêm.',
  'Reading the video…': 'Đang đọc video…',
  'Could not read this video — pick another file.': 'Không đọc được video này — chọn file khác.',
  'Pick a video to see the size it will come out at.': 'Chọn một video để biết nó sẽ ra khổ bao nhiêu.',
  '{sw} × {sh} px → {dw} × {dh} px': '{sw} × {sh} px → {dw} × {dh} px',
  '{f}× would exceed {max} px on one side — pick a smaller step.':
    '{f}× sẽ vượt {max} px ở một cạnh — chọn mức nhỏ hơn.',
  'Pick from the library': 'Lấy từ Thư viện',
  /* — Nút hành động của tab Phóng to — */
  'Enlarge the video': 'Phóng to video',
  'Choose a video to enlarge.': 'Chọn một video để phóng to.',
  'A video is being generated right now — wait for it to finish.':
    'Đang có một video được tạo — đợi nó xong đã.',
  'A video is being enlarged right now — wait for it to finish.':
    'Đang có một video được phóng to — đợi nó xong đã.',
  /* «Stop» đã có ở đoạn Fast Cut — cố ý KHÔNG khai lại (một khoá hai lần là TS1117). */
  'Stopping…': 'Đang dừng…',
  /* — Sân khấu của tab Phóng to — */
  Enlarge: 'Phóng to',
  'Enlarging…': 'Đang phóng to…',
  'Not AI': 'Không phải AI',
  'Nothing enlarged yet': 'Chưa phóng to gì',
  'Pick a video on the right, choose 2× or 4×, then press Enlarge — the result plays here.':
    'Chọn một video ở cột phải, chọn 2× hay 4×, rồi bấm PHÓNG TO — kết quả phát ngay ở đây.',
  'Enlarging keeps the length and the sound; only the picture gets bigger.':
    'Phóng to giữ nguyên thời lượng và tiếng; chỉ phần hình to lên.',
  'Working — length of the source is unknown': 'Đang chạy — chưa đọc được thời lượng của bản gốc',
  'Enlarging progress': 'Tiến độ phóng to',
  'The real pixel size this run produces': 'Khổ pixel thật mà lượt này sẽ ra',
  'Enlarge another': 'Phóng to cái khác',
  'Clear the stage and set up the next one': 'Dọn sân khấu và chuẩn bị lượt tiếp theo',
  /* — Câu lỗi của nhánh phóng to (mã thô nằm ở tooltip) — */
  'Something else is already running — wait for it to finish.':
    'Đang có việc khác chạy — đợi nó xong đã.',
  'The source video is no longer on disk.': 'Video nguồn không còn trên đĩa.',
  'This scale is too large for the source video.': 'Mức phóng này quá lớn so với video nguồn.',
  'The output folder could not be written to — check it in Settings.':
    'Không ghi được vào thư mục xuất — kiểm tra lại trong Thiết lập.',
  'The video could not be enlarged. Nothing was saved.':
    'Không phóng to được video này. Không có gì được lưu.',
  /* — Thẻ Thư viện: phân biệt bản phóng to với video H3 sinh ra — */
  'Enlarged with an image algorithm — not AI.': 'Phóng to bằng thuật toán ảnh — không phải AI.',
  /* ══ HẾT ĐOẠN MŨI UPSCALE ════════════════════════════════════════════════════════════════ */

  /* ══ MŨI WM-UI (28/08) — XOÁ WATERMARK TRONG FAST CUT: hộp thoại + khối tham số nâng cao
     trong Config Hub. Mỗi mũi một ĐOẠN RIÊNG, không giẫm dòng nhau.

     BA CHỖ CỐ Ý GIỮ NGUYÊN CHỮ: «X» · «Y» · «W» · «H» là nhãn toạ độ, và dịch chúng thành
     «Ngang/Dọc/Rộng/Cao» trong một hàng bốn ô 60 px là đổi bốn ký tự lấy bốn từ bị cắt cụt. ══ */
  /* KHOÁ NÀY CỐ Ý KHÁC CÂU TIẾNG ANH của nút «Remove watermark» bên Retouch (dòng ~4232, nghĩa
     là «bỏ lớp thiết kế khỏi một kênh in»). Từ điển này lấy CHÍNH CÂU TIẾNG ANH làm khoá, nên hai
     chỗ khác nghĩa mà trùng chữ sẽ dùng chung một bản dịch — cách chữa mà đầu file đã ghi sẵn là
     ĐỔI CÂU TIẾNG ANH cho khác đi, và đây là lần đầu app phải dùng tới nó. */
  'REMOVE WATERMARK': 'XOÁ WATERMARK',
  'Watermark cleanup runs FFmpeg over the file on disk, which the browser build cannot do.':
    'Xoá watermark phải chạy FFmpeg trên file nằm trên đĩa — bản trình duyệt không làm được.',

  /* — Bước 1: chọn clip — */
  Clips: 'Clip',
  'Select all': 'Chọn tất cả',
  SELECTED: 'ĐÃ CHỌN',
  'Load one or more videos with SOURCE first — this tool cleans the files you already have on the timeline.':
    'Nạp một hoặc nhiều video bằng nút SOURCE trước — công cụ này xoá watermark trên chính những file đang có trên timeline.',

  /* — Bước 2: duyệt — */
  'CONFIRM ALL': 'XÁC NHẬN TẤT CẢ',
  'Watermark region {index}': 'Vùng watermark {index}',
  ADJUSTED: 'ĐÃ CHỈNH',
  '{percent}% sure': 'chắc {percent}%',
  'Nothing steady enough was found near the edges of this clip.':
    'Không tìm thấy vệt nào đứng đủ yên ở dải biên của clip này.',
  'This clip could not be scanned.': 'Không dò được clip này.',
  CONFIRM: 'XÁC NHẬN',
  'There is no region to confirm on this clip yet.': 'Clip này chưa có vùng nào để xác nhận.',
  ADJUST: 'CHỈNH LẠI',
  'Drag the box to move it, or its corners to resize it. Arrow keys nudge; hold Alt to resize.':
    'Kéo hộp để dời, kéo góc để đổi cỡ. Phím mũi tên nhích từng pixel; giữ Alt để đổi cỡ.',
  'DRAW A BOX': 'VẼ MỘT HỘP',
  DRAW: 'VẼ VÙNG',
  CLEAN: 'XOÁ',
  'Scanning…': 'Đang dò…',
  Skip: 'Bỏ qua',
  'Put a box near the bottom-right corner and drag it onto the watermark':
    'Đặt một hộp gần góc dưới-phải rồi kéo nó lên đúng chỗ watermark',
  '{count} clip(s) still have no region — they were left out.':
    '{count} clip vẫn chưa có vùng nào — đã bỏ chúng lại.',

  /* — Bước 3: xuất — */
  Output: 'Xuất ra',

  /* — Bước 4: hàng đợi — */
  Queue: 'Hàng đợi',
  QUEUE: 'HÀNG ĐỢI',
  RETRY: 'THỬ LẠI',
  'Run the failed and cancelled items again': 'Chạy lại các mục hỏng và đã huỷ',
  'Stop the batch. Files already written stay; the half-written one is discarded.':
    'Dừng lô. File đã ghi xong vẫn còn; file đang ghi dở bị bỏ.',
  CLEAR: 'DỌN',
  'Clear the finished rows from this list. The files stay on disk.':
    'Dọn các dòng đã xong khỏi bảng này. File vẫn nằm trên đĩa.',
  WORKING: 'ĐANG CHẠY',
  'Run this clip again': 'Chạy lại clip này',
  'Stop this clip': 'Dừng clip này',
  'Cancel {name}': 'Huỷ {name}',
  '{done} done · {failed} failed · {left} left': '{done} xong · {failed} hỏng · {left} còn lại',

  /* — Config Hub: advanced parameters block — */
  'Watermark cleanup': 'Xoá watermark',
  'Detection threshold': 'Ngưỡng dò',
  '0-100. Higher catches fainter overlays and also more still scenery.':
    '0-100. Cao thì bắt được watermark mờ hơn, nhưng cũng nhặt thêm cảnh đứng yên.',
  'Frames sampled': 'Số khung lấy mẫu',
  '3-48. More frames prove a logo is really still; each one is an FFmpeg call.':
    '3-48. Nhiều khung thì chắc chắn hơn rằng logo đứng yên thật; mỗi khung là một lần gọi FFmpeg.',
  'Analysis width (px)': 'Bề rộng lưới phân tích (px)',
  '80-960. The grid the scan runs on, not the output size.':
    '80-960. Đây là lưới để dò, không phải khổ file ra.',
  'Edge band (%)': 'Dải biên (%)',
  'How far in from each edge a region may sit. Gemini / Flow put theirs in a corner.':
    'Vùng được phép nằm sâu vào trong bao nhiêu tính từ mỗi mép. Gemini / Flow đặt watermark ở góc.',
  /* KÝ HIỆU «‰» THAY CHO CHỮ «phần nghìn» (mũi B, 29/08). Nhãn cũ cần 158 px trong ô 154 px
     của `<Field>` — bốn pixel, đủ để nuốt chữ cuối, đo trên Chrome thật ở Config Hub của Cut
     tại CẢ HAI cỡ cửa sổ. Không phải ai cũng đọc quen «‰», nên đơn vị được nói đủ chữ trong
     chấm «?» ngay cạnh nhãn; và hàng ngay dưới đã là «Vùng lớn nhất (%)», nên cặp ‰/% đọc
     ra thành một cặp đơn vị chứ không thành một ký hiệu lạ đứng một mình. */
  'Smallest region (‰)': 'Vùng nhỏ nhất (‰)',
  '‰ is thousandths of the frame. Below this share of it a region is noise, not a logo.':
    '‰ là phần nghìn của khung hình. Nhỏ hơn tỉ lệ này thì vùng đó là nhiễu, không phải logo.',
  'Largest region (%)': 'Vùng lớn nhất (%)',
  'Above this share of the frame it is the background, and removing it removes the video.':
    'Lớn hơn tỉ lệ này của khung thì đó là cái nền, và xoá nó là xoá luôn video.',
  'Regions per clip': 'Số vùng mỗi clip',
  '1-8. Raise it only when a clip really carries more than one mark.':
    '1-8. Chỉ nâng lên khi clip thật sự mang nhiều hơn một watermark.',
  'Mask padding (px)': 'Nở mặt nạ (px)',
  'Grows the mask outwards. The anti-aliased halo around the letters lives here.':
    'Nở mặt nạ ra ngoài. Quầng khử răng cưa quanh chữ nằm ở đúng khoảng này.',
  'Cleanup strength': 'Cường độ xoá',
  '0-100. Extra smoothing inside the region. 0 is the measured-clean default.':
    '0-100. Làm mượt thêm bên trong vùng. 0 là mặc định đã đo là sạch.',
  'How far the smoothing reaches past the region. Only used when strength is above 0.':
    'Phần làm mượt trùm ra ngoài vùng bao nhiêu. Chỉ có tác dụng khi cường độ lớn hơn 0.',
  'Output quality': 'Chất lượng file ra',
  '1-100, higher is better. Only the cleaned copy is re-encoded.':
    '1-100, cao là tốt. Chỉ bản đã xoá watermark mới bị mã lại.',
  'Keep the original audio': 'Giữ nguyên tiếng gốc',
  'Use a fixed region instead of detection': 'Dùng một vùng cố định thay cho máy dò',
  X: 'X',
  Y: 'Y',
  W: 'W',
  H: 'H',
  'Reset watermark settings': 'Đưa tham số watermark về mặc định',
  'Put every watermark setting back to the value the engine was measured with':
    'Đưa mọi tham số watermark về đúng bộ số mà engine đã được đo',
  /* ══ HẾT ĐOẠN MŨI WM-UI ═══════════════════════════════════════════════════════════════════ */

  /* ══ MŨI FC-UX (28/08) — ĐẠI CA BÁO HAI VẤN ĐỀ TRÊN BẢN CÀI 3.3, ĐOẠN NÀY LÀ CHỮ CỦA CẢ HAI:
       (5) «Dựng highlight» + «Xoá watermark» dời từ cột Phiên sang khu điều khiển TIMELINE,
           cạnh «Bỏ chọn tất cả» — hai nhãn nút + hai tooltip NÓI VIỆC (không nói tên).
       (6) Hộp thoại ba bước thay bằng CHẾ ĐỘ TRÊN KHUNG XEM TRƯỚC — một nút chính, một nút bỏ
           qua clip, một thanh dạo clip.
     Đoạn riêng của mũi này, không giẫm vào đoạn WM-UI ở trên. ══════════════════════════════ */
  'Pick a music track, measure its beat, then lay a draft cut of your best clips on that beat. The result is real clips on the timeline that you keep editing - not a rendered file - and the whole build is one undo step.':
    'Chọn một bản nhạc, đo nhịp của nó, rồi rải một bản cắt nháp gồm những đoạn hay nhất lên đúng nhịp ấy. Kết quả là clip THẬT trên timeline để sửa tiếp — không phải một file đã render — và cả lượt dựng gói trong ĐÚNG MỘT bước hoàn tác.',
  'Load a video with SOURCE first - there is no file to scan.':
    'Nạp video bằng nút SOURCE trước — chưa có file nào để dò.',
  'Scan the SELECTED clips for the Gemini / Flow watermark and show the region right on the preview. With nothing selected it scans every loaded source.':
    'Dò watermark của Gemini / Flow trên những clip ĐANG CHỌN rồi hiện vùng ngay trên khung xem trước. Không chọn clip nào thì dò mọi nguồn đã nạp.',
  'Leave watermark mode': 'Thoát chế độ xoá watermark',
  'Previous clip': 'Clip trước',
  'Next clip': 'Clip sau',
  'Leave this clip alone. Its file is not touched.':
    'Để yên clip này. File của nó không bị đụng tới.',
  /* Khoá «Cleaned copies go to {dir}…» ĐÃ XOÁ (mũi FC-LUỒNG 29/08): câu ấy hứa ghi file vào
     thư mục người dùng ngay ở bước CONFIRM — luồng mới không làm thế nữa, và một câu hứa sai
     không được phép sống tiếp trong bảng chữ. */
  /* ══ HẾT ĐOẠN MŨI FC-UX ═══════════════════════════════════════════════════════════════════ */

  /* ══ MŨI B4 (28/08) — KHUÔN CO NGANG CỦA HEADER, sửa bug B-4 «nút XUẤT rơi ra ngoài cửa sổ»
     Đúng MỘT khoá mới: nhãn của nút «…» gom cụm phụ lại khi thanh hẹp. Mọi dòng trong menu ấy
     dùng lại NGUYÊN các khoá đã có của chính sáu nút đó (`Open a photo folder`, `Add photos`,
     `Open Control Center`, `Show/Hide the face mesh`, `Switch to …`) — đó là điểm của khuôn
     `MucHeader`: một nhãn khả truy cập gánh cả hai hình dạng, nên menu không đẻ thêm bộ chữ thứ
     hai để dịch lệch. ═══════════════════════════════════════════════════════════════════════ */
  'More actions': 'Thêm hành động',
  /* ══ HẾT ĐOẠN MŨI B4 ═════════════════════════════════════════════════════════════════════ */

  /* ══ MŨI MM-UI (28/08) — VẤN ĐỀ 7 + 8 CỦA ĐẠI CA TRÊN BẢN CÀI THẬT ════════════════════════
     (7) «giữa preview đang hiện chữ nội bộ của engine» — sáu câu đầu là DANH SÁCH TRẮNG mã
         phase → câu người của `PreviewPanel.BANG_PHA`, cộng ba mẩu của dòng nhỏ dưới thanh
         tiến trình. Chúng cố ý tả VIỆC ĐANG XẢY RA VỚI VIDEO, không tả kiến trúc model: đó là
         cả điểm của đợt sửa. Ba khoá cũ `Denoising…` · `Decoding frames…` · `Preparing the
         model…` GIỮ NGUYÊN ở đoạn MiniMax phía trên — chúng không còn call site nhưng
         `Decoding frames…` là bằng chứng của một nhánh chết (mã `decode` không tồn tại trong
         engine thật), và xoá khoá là xoá luôn dấu vết bài học §N5.
     (8) «thẻ video trong Thư viện/Lịch sử quá to» — không sinh khoá mới nào cho lưới
         thumbnail: bốn hành động, câu rỗng, câu «File missing» và mọi tooltip đều DÙNG LẠI
         nguyên khoá cũ của bảng/thẻ đã thay. Thêm chữ mới cho một thứ chỉ đổi hình dạng là hai
         bộ chữ cho một nghĩa. Ba khoá `SEED` · `random` · `Completed` nay còn được ghép vào câu
         `chiTiet` của thẻ Lịch sử — cùng khoá, chỗ mới. ═══════════════════════════════════ */
  /* SÁU CÂU NGƯỜI phủ ĐỦ 14 mã pha của engine (sửa 29/08 — bản đầu chỉ phủ 8, để `denoise
     enqueue` 73,0% và `video VAE decode` 23,4% rơi về câu chung, tức 96,4% lượt chạy chỉ hiện
     «Đang tạo video…»). `Making your video…` nay CHỈ còn là lưới an toàn cho mã lạ. */
  'Making your video…': 'Đang tạo video…',
  'Getting things ready…': 'Đang chuẩn bị…',
  'Reading your description…': 'Đang đọc mô tả của bạn…',
  'Drawing the picture…': 'Đang dựng hình…',
  'Adding the sound…': 'Đang thêm tiếng…',
  /* Pha dài THỨ HAI (23,4%). Phải khác câu của denoise — gộp hai pha dài nhất vào một câu là để
     màn hình đứng yên một chữ suốt gần trọn lượt chạy, vẫn đúng cái Đại ca phàn nàn. */
  'Turning it into real frames…': 'Đang dựng thành khung hình thật…',
  'Saving the video file…': 'Đang lưu file video…',
  /* Dòng nhỏ dưới thanh tiến trình. «cho bước này» ĐÃ BỎ (29/08): mũi H3 đổi `genPercent` sang
     phần trăm CẢ LƯỢT, nên bốn chữ ấy từ đúng thành sai — xem khối đồng hồ trong PreviewPanel. */
  '{t} elapsed': 'đã chạy {t}',
  'about {t} left': 'còn ~{t}',
  /* Tooltip mang MÃ THÔ của engine — chỗ «chuyển tới» của thứ vừa dọn khỏi giữa khung. */
  'Engine step: {ma}': 'Bước engine: {ma}',
  /* ══ HẾT ĐOẠN MŨI MM-UI ══════════════════════════════════════════════════════════════════ */

  /* ══ MŨI FC-STATE (28/08) — bốn vấn đề trạng thái của Fast Cut trên bản cài 3.3 ═══════════
     Đúng MỘT khoá mới cho cả mũi. Ba hộp bật ra của thẻ clip chỉ ĐỔI CHỖ ĐẶT (portal + lật khi
     hết chỗ), không đổi một chữ nào; luật «xoá clip = xoá khỏi dự án» không nói gì ra màn hình
     ngoài những câu `removeSource`/`clearAll` đã có. Khoá mới duy nhất là CỬA CỐ Ý mới mở ở menu
     chuột phải cho bộ nhập điểm vào/ra — trước đó cửa duy nhất là một mục tiêu 12×18 px. */
  'Type in and out points...': 'Nhập điểm vào / ra…',
  /* ══ HẾT ĐOẠN MŨI FC-STATE ═══════════════════════════════════════════════════════════════ */

  /* ══ MŨI TEXT2 (29/08) — vấn đề 10 đợt 2: «text giải thích vẫn còn hiện rất nhiều» ═════════
     Đợt 1 dời chữ vào chấm «?»; đợt này RÚT các dòng thường trực còn lại về TRẠNG THÁI NGẮN.
     Khoá cũ dài hơn của cùng một chỗ (ví dụ «Have a shooting log? This is the fast route»,
     «{name} added as source #{n}…», «Estimated output duration ({seconds}s)») hết call site
     nhưng GIỮ NGUYÊN trong từ điển theo lệ đã có ở mũi MM-UI — xoá khoá là xoá dấu vết. */
  /* — PipelineBar: dòng dưới tên bước = trạng thái ngắn; câu đầy đủ ở tooltip + chấm «?» — */
  '{n} sources open': 'Đang mở {n} nguồn',
  '{count} clip(s) cut by hand': '{count} clip cắt tay',
  '{count} clip(s)': '{count} clip',
  'Have a log? The fast route': 'Có nhật ký quay? Đường nhanh',
  'No log? Cut it by hand': 'Không có log? Cắt tay',
  'Split · trim · rename · music': 'Tách · tỉa · đổi tên · nhạc',
  /* — Toast nạp nguồn: thêm nhiều file là MỘT câu tổng, không N cặp toast chồng nhau — */
  '{name} - source #{n}': '{name} — nguồn #{n}',
  '{n} sources open - cut them by hand in CUSTOM.': 'Đang mở {n} nguồn — cắt tay ở bước CUSTOM.',
  /* — Hai dòng «tự lưu» + dòng thời lượng: giữ ranh giới mất-dữ-liệu, bỏ phần giảng — */
  'Defaults save themselves. The cut list does not - press ⌘S to save it as a project.':
    'Mặc định tự lưu. Danh sách cắt thì không — bấm ⌘S để lưu thành dự án.',
  /* — Dải rỗng MiniMaxFooter: lời mời «tả video…» đã đứng giữa khung xem cùng màn — */
  'Every finished file lands here.': 'File làm xong sẽ về đây.',
  'Every finished run is logged here, ready to reuse.':
    'Lượt chạy xong được ghi ở đây, sẵn sàng dùng lại.',
  /* — Hint «Độ lan viền» của son: phần phân biệt ở lại, phần giảng landmark lên tooltip — */
  'The lipstick edge bleeds softly past the lip instead of stopping dead on the landmark line. Feathering is measured in IPD so it holds its proportion at any image size.':
    'Mép son nhoè nhẹ ra ngoài môi thay vì cắt đúng đường landmark. Feather đo theo IPD nên giữ nguyên tỉ lệ trên mọi cỡ ảnh.',
  'Bleeds OUTSIDE the lip — 0 a knife edge, 100 the widest.':
    'Nhoè ra NGOÀI môi — 0 là mép dao, 100 lan rộng nhất.',
  /* — Màn rỗng preset + ghi chú bản xem thử H3: giữ ý, bớt lời — */
  'No presets yet — set the sliders, then press Save at the top.':
    'Chưa có preset — chỉnh thanh trượt rồi bấm Lưu ở đầu tab.',
  'This browser preview cannot see the H3 runtime — only the installed SKY Engine app can. Nothing is missing on disk.':
    'Bản xem thử trình duyệt không thấy được runtime H3 — chỉ bản SKY Engine đã cài thấy. Trên đĩa không thiếu gì.',
  /* ══ HẾT ĐOẠN MŨI TEXT2 ══════════════════════════════════════════════════════════════════ */

  /* ══ MŨI FC-LUỒNG (29/08) — LUỒNG XOÁ WATERMARK MỚI: XEM TRONG APP TRƯỚC, RENDER SAU ═══════
     Bấm CONFIRM không ghi file ra thư mục người dùng nữa: bản sạch vào sân xem trước của app
     rồi THAY vào nguồn trên timeline (undo trả lại bản gốc); START_RENDER mới ghi file thật.
     Kèm: hộp dò xoá được (✕ / phím Delete) + kéo vẽ hộp mới, và các câu bít ngõ-cụt-im-lặng
     của điều tra «bấm CONFIRM mà không có gì xảy ra». ═══════════════════════════════════════ */
  'There is nothing to clean yet - no clip in this batch has a confirmed region.':
    'Chưa có gì để xoá — không clip nào trong lô có vùng đã xác nhận.',
  '{count} clip(s) were rejected by the engine - see the reasons in the queue below.':
    'Engine từ chối {count} clip — lý do từng clip nằm ở bảng hàng đợi bên dưới.',
  'The watermark engine refused the batch: {error}':
    'Engine xoá watermark từ chối cả lô: {error}',
  'Delete region {index}': 'Xoá vùng {index}',
  'Delete this box - the picture under it is left untouched.':
    'Xoá hộp này — phần hình dưới hộp không bị đụng tới.',
  'Clean {count} clip(s) and swap them into the timeline':
    'Làm sạch {count} clip rồi thay thẳng vào timeline',
  'About watermark cleanup': 'Về việc xoá watermark',
  '{count} clip(s) cleaned - the timeline now plays the cleaned copies. Undo restores the originals; START_RENDER writes the real files.':
    '{count} clip đã sạch watermark — timeline đang phát bản sạch. Hoàn tác trả lại bản gốc; START_RENDER mới ghi file thật.',
  '{count} clip(s) could not be cleaned - open REMOVE WATERMARK to read why and retry.':
    '{count} clip không làm sạch được — mở XOÁ WATERMARK để đọc lý do và thử lại.',
  /* ══ HẾT ĐOẠN MŨI FC-LUỒNG ═══════════════════════════════════════════════════════════════ */

  /* ══ MŨI FC-PREVIEW (29/08) — KHUNG XEM TRƯỚC CỦA LUỒNG WATERMARK KHÔNG ĐƯỢC IM LẶNG ═══════
     Ba câu, và cả ba đều tồn tại vì một ô đen câm không phân biệt được với «app hỏng»: đang mở
     khung hình · đang dò · trình duyệt không giải mã nổi file này. Xem căn nguyên 3 trong
     docstring của `WatermarkStage.tsx`. */
  'Opening the frame...': 'Đang mở khung hình…',
  'Scanning for the watermark...': 'Đang dò watermark…',
  'No preview for this file - the browser cannot decode it. The cleanup itself runs FFmpeg and does not need one.':
    'Không xem trước được file này — trình duyệt không giải mã nổi. Lượt xoá watermark chạy bằng FFmpeg nên vẫn làm được bình thường.',
  /* ══ HẾT ĐOẠN MŨI FC-PREVIEW ═════════════════════════════════════════════════════════════ */

  /* ══ MŨI WM-UI (29/08) — DẢI ĐIỀU KHIỂN RIÊNG DƯỚI KHUNG XEM CỦA CHẾ ĐỘ WATERMARK ══════════
     Đại ca báo trên bản cài 3.7 THẬT: «nút play với thanh chạy video nó nằm trên canvas như vậy
     sẽ rất khó nhìn khó xem». `<video controls>` (bộ điều khiển do trình duyệt vẽ, và vẽ BÊN
     TRONG hộp video) bị bỏ; ba chuỗi dưới đây là chữ của dải thay thế. Chúng phải qua t() vì đây
     là chữ người dùng đọc — kể cả `aria-label`, thứ trình đọc màn hình đọc lên. */
  Play: 'Phát',
  /* `Pause` KHÔNG khai lại ở đây: khoá ấy đã có từ đoạn ModelPanel (cùng file, «Tạm dừng») và
     hai lần khai cùng một khoá trong một object literal là lỗi TS — chưa kể hai bản dịch có thể
     trôi ra khỏi nhau. Cùng một chữ tiếng Anh thì dùng chung một dòng. */
  'Scrub this clip': 'Tua clip này',
  /* ══ HẾT ĐOẠN MŨI WM-UI ══════════════════════════════════════════════════════════════════ */

  /* ══ RÁP 29/08 — hai câu `note` sinh từ Rust (`watermark.rs`, mũi CHẤT-LƯỢNG) ══════════════
     Chúng đi qua IPC dưới dạng nguyên văn tiếng Anh rồi hiện ở Callout `khongThay` của
     `WatermarkStage`. Khoá là CHÍNH CÂU RUST — đổi câu bên Rust thì phải đổi khoá ở đây,
     và chiều ngược lại; lệch nhau thì chỉ mất bản dịch (rơi về tiếng Anh), không vỡ gì. */
  'Nothing was certain enough to mark automatically. Open the suggestions or draw the region by hand.':
    'Chưa có vùng nào đủ chắc để tự đánh dấu. Mở phần gợi ý hoặc tự khoanh vùng bằng tay.',
  'No steady corner overlay stood out from the moving picture. Draw the region by hand if you can see one.':
    'Không thấy lớp phủ nào đứng yên nổi bật trên hình chuyển động. Nếu Đại ca nhìn thấy watermark thì tự khoanh vùng bằng tay.',

  /* ══ MŨI FC-SIDEBAR (29/08) — CỘT PHẢI THEO NGỮ CẢNH ══════════════════════════════════════
     Đại ca dùng bản cài 3.5 THẬT: «bên side bar đâu cần phải lúc nào cũng hiện ra mất cái này…
     nên bên side bar có thể add thêm các bảng điều chỉnh của watermark hay highlight build khi
     đc chọn sẽ hợp lý hơn». Cột nay có NĂM nội dung thay cho một cột trạng thái thường trực, và
     đoạn này là chữ của cả năm. Bốn nhãn ngắn ở đầu là TÊN NGỮ CẢNH trên đầu cột — giữ nguyên
     tiếng Anh những chữ đã là tên riêng của chức năng trong app (Watermark, Highlight, Clip),
     dịch cái duy nhất là danh từ chung (PROJECT). ══════════════════════════════════════════ */
  WATERMARK: 'WATERMARK',
  HIGHLIGHT: 'HIGHLIGHT',
  CLIP: 'CLIP',
  PROJECT: 'DỰ ÁN',

  /* — Bảng tóm tắt dự án (`BangTomTatDuAn`): năm hàng thay cho bốn khối trải dài — */
  'OUTPUT LENGTH:': 'DÀI RA:',
  'WRITTEN:': 'ĐÃ GHI:',
  '{done}/{total}': '{done}/{total}',
  NONE: 'CHƯA CÓ',
  'About what is on disk': 'Về những gì đã ghi ra đĩa',
  'RENDER writes them into the output folder — nowhere else.':
    'START_RENDER ghi chúng vào thư mục xuất — không ghi đi đâu khác.',

  /* — Bảng thuộc tính clip (`BangThuocTinhClip`): chỗ ở mới của việc đổi tên clip — */
  Clip: 'Clip',
  'IN:': 'VÀO:',
  'OUT:': 'RA:',
  'DURATION:': 'DÀI:',
  'PRODUCT:': 'SẢN PHẨM:',
  'Keep in export': 'Giữ khi xuất',
  Language: 'Ngôn ngữ',
  'Section header': 'Dòng tiêu đề',
  'The master is {length} long, so everything after that is a frozen frame. Trim this clip or load the right master.':
    'Master chỉ dài {length}, nên mọi thứ sau mốc đó là hình đóng băng. Cắt bớt clip này hoặc nạp đúng master.',

  /* — Khe cắm watermark (`BangWatermark`): tham số xoá đang có hiệu lực, chỉ đọc — */
  Watermark: 'Watermark',
  FAST: 'NHANH',
  'STRENGTH:': 'ĐỘ MẠNH:',
  'PADDING:': 'ĐỆM:',

  /* — Khe cắm highlight (`BangHighlight`): tư liệu mà lượt dựng sắp ăn vào — */
  Highlight: 'Highlight',
  'SCOPE:': 'PHẠM VI:',
  /* ══ HẾT ĐOẠN MŨI FC-SIDEBAR ══════════════════════════════════════════════════════════════ */

  /* ══ MŨI SIDEBAR-ĐẸP (29/08) — BÀY LẠI CỘT PHẢI CHO CÓ THỨ BẬC ════════════════════════════
     Đại ca xem bản FC-SIDEBAR rồi báo: «bên side bar tôi ko nói bỏ hết thông tin, nhưng là thông
     tin trùng nhau thì gom lại sao cho gọn nhưng vẫn ĐẸP, làm app sao cho ĐẸP».

     ĐOẠN NÀY KHÔNG XOÁ MỘT KHOÁ NÀO CỦA ĐOẠN TRÊN — mọi khoá cũ ở lại nguyên vẹn theo lệ đã có
     (xoá khoá là xoá dấu vết). Chữ mới dưới đây là chữ của cách BÀY mới:

       · nhãn dải chỉ số: chữ THƯỜNG, câu ngắn. Đây là điểm chính — rừng nhãn HOA 11 px («HÀNG
         ĐỢI:», «DÀI RA:», «TƯ LIỆU:», «VÀO:», «RA:») là thứ Đại ca chỉ mặt là chưa đẹp. Caps ở
         lại đúng một chỗ trong cột: cái nhãn trên đầu cột nói cột đang là gì.
       · câu có CHỦ NGỮ thay cho cặp nhãn–giá trị, ở đúng chỗ mà hai mảnh rời bắt người đọc phải
         tự ghép («ĐÃ GHI:» + «CHƯA CÓ» ⇒ «Chưa ghi file nào lên đĩa»).
       · dòng phụ của tiêu đề: gộp các sự thật NGỮ CẢNH từng là hàng bảng riêng.
     ══════════════════════════════════════════════════════════════════════════════════════ */

  /* — Thẻ «Dự án»: dòng phụ gộp «có mấy nguồn» + «master dài bao nhiêu» — */
  'No master video loaded yet': 'Chưa nạp video gốc',
  '{count} source(s) open · original runs {length}': 'Đang mở {count} nguồn · gốc dài {length}',
  '{count} source(s) open · length could not be read':
    'Đang mở {count} nguồn · không đọc được độ dài',
  /* Nhánh không có nguồn nào đang mở mà vẫn có nhật ký + độ dài — nhập nhật ký trước khi chọn
     master là ca thường ngày, và độ dài master không được biến mất ở ca ấy. */
  'Original runs {length}': 'Gốc dài {length}',
  'Length could not be read': 'Không đọc được độ dài',

  /* — Nhãn dải chỉ số: chữ thường, không phải NHÃN: viết hoa — */
  'runtime out': 'thời lượng sẽ ra',

  /* — Sự thật về đĩa, viết thành câu có chủ ngữ — */
  'Nothing written to disk yet': 'Chưa ghi file nào lên đĩa',
  '{count} file(s) written to disk': 'Đã ghi {count} file lên đĩa',
  'Writing {done} of {total} clip(s)': 'Đang ghi {done}/{total} clip',

  /* — Khối gập giữ hai chuỗi dài nhất của dự án — */
  Paths: 'Đường dẫn',
  'Master file': 'File gốc',
  /* «Output folder» ĐÃ CÓ SẴN ở đoạn Retouch phía trên (cùng nghĩa, cùng bản dịch) — khai lại ở
     đây là một khoá trùng trong cùng một object literal, TypeScript đỏ. Dùng lại khoá cũ. */
  'Not chosen yet': 'Chưa chọn',

  /* — Khe highlight: tiêu đề là danh tính, dòng phụ là phạm vi viết thành câu — */
  'Selected clips': 'Clip đang chọn',
  'The build eats only what is selected on the track':
    'Lượt dựng chỉ ăn vào phần đang chọn trên track',
  'Nothing is selected, so the build eats the whole track':
    'Không chọn gì, nên lượt dựng ăn cả track',
  'clips in': 'clip đưa vào',
  'material length': 'tổng thời lượng',

  /* — Khe watermark: tiêu đề là cách xoá, dòng phụ nói vì sao bảng này không sửa được — */
  'clips running': 'clip đang chạy',
  strength: 'độ mạnh',
  'Fast pass': 'Bản nhanh',
  'Quality pass': 'Bản chất lượng',

  /* — Khe clip: ba mốc thành một dải ba ô — */
  in: 'vào',
  out: 'ra',
  length: 'dài',

  /* — Khe overlay: tiêu đề rơi về danh từ chung khi overlay chưa có chữ / chưa có tên file — */
  'Text overlay': 'Lớp phủ chữ',
  'Image overlay': 'Lớp phủ ảnh',
  /* ══ HẾT ĐOẠN MŨI SIDEBAR-ĐẸP ═════════════════════════════════════════════════════════════ */
  /* ══ ĐOẠN MŨI HL-UX + HL-NHAC (29/08/2026) ════════════════════════════════════════════════
     «Dựng highlight» bỏ pop-up: dải hành động tại chỗ (`HighlightBar`) + tham số sâu ở Config
     Hub. Kèm đó là chữ của hợp đồng nhạc mới — MỘT file, nhạc LIỀN MẠCH, chỉ fade ở hai đầu.
     Đoạn RIÊNG cho mũi này (luật «đoạn riêng mỗi mũi»), đứng cuối để hai mũi song song không
     sửa cùng một vùng dòng.                                                                   */
  /* «BUILD HIGHLIGHT» đã có khoá sẵn (nhãn nút trên thanh timeline) và `BUILD` cũng đã có
     («BẢN DỰNG», khối render) — nhãn nút chính của dải vì thế mang tên RIÊNG: một khoá dùng
     lại với nghĩa khác là chỗ mà bản VI của hai màn hình bắt đầu cãi nhau. */
  Details: 'Chi tiết',
  Range: 'Đoạn nhạc',
  Scan: 'Quét',
  In: 'Vào',
  'Music range and build details': 'Khoảng nhạc và chi tiết dựng',
  '{count} windows scored': 'Đã chấm {count} cửa sổ',
  'Choose music': 'Chọn nhạc',
  'Pick the track the cuts will follow': 'Chọn bài nhạc mà các cú cắt sẽ bám theo',
  'Remove this music track': 'Gỡ bài nhạc này',
  'Music In': 'Nhạc vào',
  Out: 'Ra',
  'Detecting beats…': 'Đang dò nhịp…',
  'BPM by hand: {bpm}': 'BPM gõ tay: {bpm}',
  'Full track': 'Trọn bài',
  'Selected range': 'Đoạn đã chọn',
  'All footage': 'Toàn bộ tư liệu',
  Seconds: 'Giây',
  'Score the footage by motion and brightness before picking scenes':
    'Chấm điểm tư liệu theo chuyển động và độ sáng trước khi chọn cảnh',
  'About Build Highlight': 'Về Dựng highlight',
  'Scenes are cut on the music’s beat and joined into ONE file; the music runs unbroken underneath it, fading once at each end.':
    'Cảnh được cắt đúng nhịp nhạc rồi ghép thành MỘT file; nhạc chạy liền mạch bên dưới, chỉ fade một lần ở mỗi đầu.',
  'Music is optional. Without it, the app scans the footage first, ranks the stronger visual moments, and joins them into ONE file.':
    'Không bắt buộc có nhạc. Khi không có nhạc, app sẽ quét tư liệu trước, xếp hạng những khoảnh khắc hình ảnh tốt hơn rồi ghép thành MỘT file.',
  'The draft is real clips — trim, reorder or delete them on the timeline afterwards. One undo takes the whole build back.':
    'Bản nháp là clip THẬT — cắt, đổi chỗ hay xoá tiếp trên timeline như thường. Một lần hoàn tác là trả lại cả lượt dựng.',
  'Building replaces the {count} clips on the timeline.':
    'Dựng sẽ thay {count} clip đang có trên timeline.',
  'Footage to draw from: {seconds}s across {count} clips.':
    'Tư liệu để lấy: {seconds}s trên {count} clip.',
  'The selected music range needs at least four beat markers.':
    'Đoạn nhạc đã chọn cần ít nhất bốn mốc nhịp.',
  'The footage is not ready to build yet.': 'Tư liệu chưa sẵn sàng để dựng.',
  'Close the highlight tool': 'Đóng công cụ dựng highlight',
  'No steady beat was found in this track. Type a BPM by hand in the Config Hub to build anyway.':
    'Không tìm thấy nhịp ổn định trong bài này. Gõ tay BPM trong Config Hub để vẫn dựng được.',
  '{count} clips laid on the beat, {seconds}s in total — one file, music unbroken. Press UNDO once to take it back.':
    '{count} clip đã rải đúng nhịp, tổng {seconds}s — một file, nhạc liền mạch. Bấm HOÀN TÁC một lần là về như cũ.',
  '{count} highlight clips selected from the footage scan, {seconds}s in one file. Press UNDO once to take it back.':
    'Đã chọn {count} clip highlight từ lượt quét tư liệu, tổng {seconds}s trong một file. Bấm HOÀN TÁC một lần là về như cũ.',

  /* — Config Hub: bốn tham số sâu của Dựng highlight — */
  'Build Highlight': 'Dựng highlight',
  'Default reel length': 'Độ dài reel mặc định',
  'Custom duration (s)': 'Thời lượng tuỳ chỉnh (giây)',
  'Exact target duration for the highlight. The final cut lands on the nearest beat.':
    'Thời lượng đích chính xác của highlight. Điểm kết thúc sẽ rơi vào nhịp gần nhất.',
  '0 lets the engine detect the tempo. Type a number only when it guesses wrong - a wedding track with rubato, or an intro with no drums.':
    '0 là để engine tự dò tempo. Chỉ gõ số khi máy đoán sai — bài cưới có rubato, hay đoạn intro không trống.',
  'Nudges the whole beat grid earlier or later. It moves the grid; it does not rebuild it, so a track that speeds up keeps its own timing.':
    'Dời cả lưới nhịp sớm hay muộn hơn. Nó DỜI lưới chứ không dựng lại, nên bài có đoạn nhanh dần vẫn giữ đúng nhịp riêng của nó.',
  'Music volume': 'Âm lượng nhạc',
  '0-1. The bed is mixed over the clips original sound, not in place of it.':
    '0–1. Nhạc nền trộn ĐÈ lên tiếng gốc của clip, không thay thế tiếng gốc.',
  'Fade in (s)': 'Fade vào (giây)',
  'Applied once, at the very start of the reel - never at a cut.':
    'Chỉ áp MỘT lần, ở đúng đầu reel — không bao giờ ở một cú cắt.',
  'Fade out (s)': 'Fade ra (giây)',
  'Applied once, where the track is cut at the end of the reel. This is the only place the music is ever cut.':
    'Chỉ áp MỘT lần, ở chỗ bài nhạc bị cắt tại cuối reel. Đây là chỗ DUY NHẤT nhạc bị cắt.',
  'Put every Build Highlight setting back to its default':
    'Đưa mọi thiết lập Dựng highlight về giá trị mặc định',
  'Reset Build Highlight settings': 'Đặt lại thiết lập Dựng highlight',
  'Technical details': 'Chi tiết kỹ thuật',
  Transcript: 'Chép lời',
  'Render and waveform': 'Render và sóng âm',
  /* ══ HẾT ĐOẠN MŨI HL-UX + HL-NHAC ═════════════════════════════════════════════════════════ */

  /* ══ ĐOẠN MŨI ĐẦU-TRANG (29/08/2026) — DẢI BƯỚC + THANH CÔNG CỤ TIMELINE ═══════════════════
     Lệnh Đại ca: «thông tin trùng nhau thì gom lại sao cho gọn nhưng vẫn ĐẸP». Bốn khoá, và cả
     bốn đều sinh ra từ chỗ TRÙNG chứ không phải từ chức năng mới:

       · câu dài của bước 1 (khoá ngay dưới đây) thay cho một câu NGẮN BẰNG ĐÚNG câu trên chip,
         tức là dải hướng dẫn đang chép lại nguyên văn thẻ nằm trên nó 20 px — xem lý lẽ đầy đủ
         ở chỗ gọi trong `PipelineBar.tsx`;
       · hai khoá «… route · open the video first» thay cho MỘT câu «Open the video first» từng
         được viết y hệt trên cả thẻ NHẬT KÝ lẫn thẻ TUỲ CHỈNH — hai ô xám giống nhau nằm cạnh
         nhau. Câu cũ GIỮ NGUYÊN trong từ điển theo lệ đã có (xoá khoá là xoá dấu vết) và vẫn
         còn call site ở `instruction` của hai bước ấy;
       · khoá «About step {label}» là nhãn của chấm «?» mới trên dải hướng dẫn — nhãn phải mang
         TÊN BƯỚC, vì `InfoDot` đòi mỗi chấm một nhãn phân biệt được (mười cái «?» giống hệt
         nhau là mười nút không ai chọn nổi bằng trình đọc màn hình).                          */
  /* CÂU CỦA DẢI HƯỚNG DẪN Ở BƯỚC 1, và bản VI PHẢI MỞ ĐẦU BẰNG ĐÚNG chuỗi
     «Mở video dài bạn muốn cắt» — gate `check:uxui` (UX-06) đếm chuỗi ấy ≥2 lần trên màn Cut
     rỗng (một trên chip, một ở đây), còn `check:chu` đòi nó đứng thường trực. Sửa vế đầu của
     bản dịch này là làm đỏ cả hai gate cùng lúc. */
  'Open the long video you want to cut up — it lands on the timeline as one bar, and nothing is ever written back to it.':
    'Mở video dài bạn muốn cắt — nó lên timeline thành một thanh, và không bao giờ bị ghi đè.',
  'Log route · open the video first': 'Đường nhật ký · mở video trước',
  'Hand-cut route · open the video first': 'Đường cắt tay · mở video trước',
  /* ══ HẾT ĐOẠN MŨI ĐẦU-TRANG ═══════════════════════════════════════════════════════════════ */

  /* ══ ĐOẠN MŨI C (29/08/2026) — THẺ «BẢO TRÌ & NHẬT KÝ» CỦA CONFIG HUB ══════════════════════
     Bốn khoá, và cả bốn sinh ra từ việc ĐẶT TÊN cho thứ trước đây không có tên: năm icon trần ở
     chân drawer (khởi động lại engine · mở thư mục log · gom log · công tắc lời hỏi báo cáo sự
     cố · kiểm bản mới). Chúng dọn vào một thẻ có tiêu đề trong vùng cuộn; mọi `aria-label` và
     `title` của năm hành động GIỮ NGUYÊN khoá cũ (chúng đã có bản dịch, và bốn gate đang tra
     nút bằng `aria-label`), nên ở đây chỉ còn tên thẻ, câu chấm «?» của thẻ, và cặp chip trạng
     thái BẬT/TẮT của công tắc.

     «BẬT»/«TẮT» viết HOA vì chúng đi trong `<Chip size="micro">` — token `text-label-xs` là
     token viết-hoa (0.06em). Viết thường ở đây là tự tạo lại đúng lỗi mà mũi này vừa dọn. */
  'Engine restart, the log folder, the bug-report bundle, the crash-report prompt and the manual update check. None of these touch your photos, your edits or the knob table.':
    'Khởi động lại engine, thư mục log, gói log để báo lỗi, lời hỏi báo cáo sự cố và lượt kiểm bản mới. Không mục nào ở đây đụng tới ảnh, tới chỉnh sửa hay tới bảng núm.',
  ON: 'BẬT',
  OFF: 'TẮT',
  /* ══ HẾT ĐOẠN MŨI C ═══════════════════════════════════════════════════════════════════════ */

  /* ══ ĐOẠN MŨI UX-THAO-TÁC (30/08/2026) — ĐI TỪ LUỒNG TAY, KHÔNG TỪ THẨM MỸ ════════════════
     MỘT khoá, cho MỘT ngõ cụt đo được: mở 56 ảnh, chưa chọn và chưa chỉnh tấm nào, bấm «Thiết
     lập xuất ảnh» → hộp thoại nói «0 ảnh» và tắt nút chính, trong khi nút XUẤT trên header cách
     đó 40 px lại hứa «Xuất 1 ảnh ngay». Callout vàng nay mang luôn đường ra ấy thành một nút.
     Nhãn là một MỆNH LỆNH ngắn («Xuất ảnh đang mở»), cùng khuôn với ba nhãn phạm vi ngay trên
     nó — không lặp lại từ «Ảnh đang mở» của segmented, vì đây là HÀNH ĐỘNG chứ không phải một
     lựa chọn nữa trong danh sách. */
  'Export the open photo': 'Xuất ảnh đang mở',
  /* ══ HẾT ĐOẠN MŨI UX-THAO-TÁC ═════════════════════════════════════════════════════════════ */

  /* ══ CÁC MẢNH THEO VÙNG (04/09/2026) — spread ở CUỐI nên khoá trong mảnh THẮNG khoá cũ ═══
     Từ nay KHÔNG thêm khoá thẳng vào literal này nữa: mỗi vùng ghi vào mảnh của mình
     (`i18n.cut.ts` · `i18n.hub.ts` · `i18n.retouch.ts` · `i18n.shell.ts`) để hai mũi thi công
     song song không ghi đè lẫn nhau. `check:i18n` đọc khoá từ cả gốc lẫn mảnh. */
  ...VI_MANH_CUT,
  ...VI_MANH_DOWNLOAD,
  ...VI_MANH_HUB,
  ...VI_MANH_MINIMAX,
  ...VI_MANH_RETOUCH,
  ...VI_MANH_SHELL,
};
