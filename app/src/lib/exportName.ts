/**
 * EXPORT FILE-NAME PATTERN — Boss decision H4 (`docs/BAY-RETOUCH.md` §M1): the user sets
 * the name pattern and it is saved for later batches, instead of a fixed `_retouched` suffix.
 *
 * ============================================================================================
 * MỘT SỰ THẬT PHẢI NÓI TRƯỚC: ENGINE HÔM NAY CHỈ ĐẶT ĐƯỢC HẬU TỐ
 * ============================================================================================
 * `engine/retouch/pipeline.py:1282` dựng tên file bằng đúng một dòng:
 *
 *     dst = out_dir / f"{src.stem}{suffix}.{fmt}"
 *
 * và `suffix` là cài đặt của CẢ JOB (`render_file(photo, settings)` — `settings` là một dict
 * chung, `photo` không mang tên riêng). Nghĩa là với engine đang chạy:
 *
 *   · MỌI tên file BẮT BUỘC bắt đầu bằng tên gốc của ảnh.
 *   · MỌI ảnh trong một lô BẮT BUỘC dùng chung một đuôi thêm vào.
 *
 * Nên module này chia khuôn làm hai loại, và nói thẳng loại nào chạy được hôm nay:
 *
 *   DIỄN ĐƯỢC THÀNH HẬU TỐ   khuôn bắt đầu bằng `{name}` và không có `{seq}`
 *                            → `templateTail()` trả về phần đuôi, gửi thẳng vào `settings.suffix`,
 *                              CHẠY THẬT hôm nay, không cần đụng engine.
 *   CHƯA CHẠY ĐƯỢC           khuôn bỏ `{name}` (đặt tên hoàn toàn mới) hoặc dùng `{seq}` (mỗi ảnh
 *                            một tên khác) → `templateTail()` trả `null`, và màn hình Xuất phải
 *                            TỪ CHỐI kèm lý do thay vì xuất ra một mớ tên khác với bản xem trước.
 *
 * Cửa đó ĐÃ MỞ (02/08): engine đọc `photo["outName"]` trong `render_file` và công bố cờ
 * 'outName' ở `/health.features`. Với engine CÓ cờ, mọi khuôn đều hợp lệ và `templateTail()`
 * chỉ còn là đường tính SUFFIX DỰ PHÒNG — không bao giờ gửi suffix rỗng, vì một engine cũ bỏ
 * qua outName sẽ dựng tên bằng chính suffix, và suffix rỗng khi outputDir là thư mục ảnh nghĩa
 * là ĐÈ ảnh gốc. Với engine KHÔNG cờ, mô tả «hàng rào» ở trên vẫn đúng nguyên văn.
 *
 * ============================================================================================
 * LƯU Ở LOCALSTORAGE, KHÔNG LƯU VÀO PRESET
 * ============================================================================================
 * Cùng lẽ với `lib/i18n.ts` giữ lựa chọn ngôn ngữ: khuôn tên là cấu hình của MÁY và của THÓI QUEN
 * làm việc, không phải thuộc tính của tấm ảnh. Nhét nó vào preset ảnh là một preset chép sang máy
 * khác lại đổi cách đặt tên file ở máy đó.
 */

/* ══════════════════════════════════════════════════════════════════════════════════════════
   TOKEN
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/**
 * Năm chỗ trống, cố ý ÍT.
 *
 *   {name}      tên gốc của file, không đuôi mở rộng — `IMG_4821`
 *   {customer}  tên khách, gõ ở màn hình Xuất
 *   {date}      ngày xuất, `YYYYMMDD` — xếp thư mục theo tên là tự đúng thứ tự thời gian
 *   {time}      giờ xuất, `HHmm` — cho hai lô cùng ngày không đè nhau
 *   {seq}       số thứ tự trong lô, ba chữ số bắt đầu từ 001
 *
 * KHÔNG có token thư mục, không có token tuỳ ý theo EXIF: mỗi token là một lời hứa phải giữ ở
 * cả hai đầu (app dựng bản xem trước, engine đặt tên thật), và một token không ai dùng vẫn là
 * một chỗ để hai đầu lệch nhau.
 */
export const NAME_TOKENS = ['{name}', '{customer}', '{date}', '{time}', '{seq}'] as const;

/** Bằng ĐÚNG hành vi cũ (`suffix = '_retouched'`) — mặc định không được đổi tên file của ai. */
export const DEFAULT_NAME_TEMPLATE = '{name}_retouched';

export interface NameContext {
  /** Tên file gốc KHÔNG đuôi mở rộng. */
  stem: string;
  customer: string;
  /** Mốc thời gian của cả lô — một `new Date()` cho mọi ảnh, không phải mỗi ảnh một lần đọc
   *  đồng hồ: một lô chạy qua nửa đêm mà mỗi ảnh tự lấy ngày là lô đó nằm ở hai thư mục ngày. */
  at: Date;
  /** Vị trí trong lô, tính từ 0. `{seq}` in ra `index + 1`. */
  index: number;
}

function pad(n: number, width: number): string {
  return String(n).padStart(width, '0');
}

/**
 * Ký tự cấm trong tên file trên Windows/macOS, cộng ký tự điều khiển.
 *
 * Bỏ TẠI ĐÂY chứ không hy vọng engine từ chối — nó sẽ không từ chối: một dấu `/` lọt vào tên là
 * `cv2.imwrite` ghi sang thư mục khác (hoặc im lặng không ghi gì), đúng kiểu hỏng không có tiếng
 * động. Dấu chấm ở đầu cũng bỏ: `.tên` là file ẩn trên macOS.
 */
export function sanitizeFileName(raw: string): string {
  return raw
    .replace(/[\\/:*?"<>|]/g, '')
    // Dải ký tự điều khiển nằm trong regex là CỐ Ý — tên file mang \n thì Finder in ra một dòng
    // cụt còn ffmpeg nhận một đường dẫn khác hẳn.
    .replace(/[\u0000-\u001f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\.+/, '');
}

/** Thay token trong khuôn rồi lọc ký tự cấm. Token viết sai (`{ten}`) giữ NGUYÊN — người dùng
 *  nhìn thấy nó nằm trong bản xem trước và tự sửa, còn xoá lặng lẽ thì họ tưởng mình gõ đúng. */
export function renderTemplate(template: string, ctx: NameContext): string {
  const y = ctx.at.getFullYear();
  const date = `${y}${pad(ctx.at.getMonth() + 1, 2)}${pad(ctx.at.getDate(), 2)}`;
  const time = `${pad(ctx.at.getHours(), 2)}${pad(ctx.at.getMinutes(), 2)}`;
  const filled = template
    .replace(/\{name\}/g, ctx.stem)
    .replace(/\{customer\}/g, ctx.customer)
    .replace(/\{date\}/g, date)
    .replace(/\{time\}/g, time)
    .replace(/\{seq\}/g, pad(ctx.index + 1, 3));
  return sanitizeFileName(filled);
}

/**
 * Phần ĐUÔI mà engine hôm nay đặt được, hoặc `null` nếu khuôn này vượt quá khả năng của nó.
 *
 * Điều kiện, cả hai đều bắt buộc và cả hai đều đến từ `f"{src.stem}{suffix}"`:
 *   1. khuôn phải MỞ ĐẦU bằng `{name}` — engine luôn viết tên gốc trước;
 *   2. khuôn không được chứa `{seq}` — `suffix` là của cả job, mà `{seq}` đổi theo từng ảnh;
 *   3. `{name}` chỉ được xuất hiện một lần (ở đầu) — phần đuôi không nhắc lại tên gốc được.
 *
 * `null` KHÔNG có nghĩa "khuôn sai". Nó có nghĩa "engine đang chạy chưa làm được", và màn hình
 * Xuất phải nói đúng câu đó.
 */
export function templateTail(template: string, ctx: Omit<NameContext, 'stem' | 'index'>): string | null {
  if (!template.startsWith('{name}')) return null;
  const tail = template.slice('{name}'.length);
  if (tail.includes('{name}')) return null;
  if (tail.includes('{seq}')) return null;
  return renderTemplate(tail, { ...ctx, stem: '', index: 0 });
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   KHUÔN ĐÃ LƯU — localStorage
   ══════════════════════════════════════════════════════════════════════════════════════════ */

export interface SavedTemplate {
  id: string;
  pattern: string;
}

const KEY_LIST = 'retouch.exportNameTemplates';
const KEY_LAST = 'retouch.exportNameLast';
const KEY_CUSTOMER = 'retouch.exportCustomer';

/** Trần 12 khuôn: đây là một dải chip nằm ngang trong hộp thoại, không phải một thư viện. */
const MAX_SAVED = 12;

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    /* localStorage bị cấm, hoặc JSON hỏng vì một bản cũ ghi khác. Không có gì để cứu — trả về
       mặc định, đừng để một dòng rác trong bộ nhớ trình duyệt làm hỏng cả màn hình Xuất. */
    return fallback;
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* mất persist, không mất chức năng — cùng cách xử của `lib/i18n.ts` */
  }
}

export function loadSavedTemplates(): SavedTemplate[] {
  const list = readJson<SavedTemplate[]>(KEY_LIST, []);
  return Array.isArray(list)
    ? list.filter((x) => x && typeof x.id === 'string' && typeof x.pattern === 'string')
    : [];
}

/** Thêm một khuôn. Trùng `pattern` thì KHÔNG thêm bản sao — dải chip đầy hai cái giống hệt nhau
 *  là dải chip không ai đọc. Trả về danh sách mới để người gọi ghi thẳng vào state. */
export function saveTemplate(pattern: string): SavedTemplate[] {
  const clean = pattern.trim();
  if (!clean) return loadSavedTemplates();
  const list = loadSavedTemplates();
  if (list.some((x) => x.pattern === clean)) return list;
  const next = [...list, { id: Math.random().toString(36).slice(2, 10), pattern: clean }].slice(-MAX_SAVED);
  writeJson(KEY_LIST, next);
  return next;
}

export function removeTemplate(id: string): SavedTemplate[] {
  const next = loadSavedTemplates().filter((x) => x.id !== id);
  writeJson(KEY_LIST, next);
  return next;
}

/** Khuôn dùng lần gần nhất — "lô sau dùng lại" của H4 nghĩa là mở app lên đã có sẵn nó. */
export function loadLastTemplate(): string {
  const raw = readJson<string>(KEY_LAST, DEFAULT_NAME_TEMPLATE);
  return typeof raw === 'string' && raw.length > 0 ? raw : DEFAULT_NAME_TEMPLATE;
}

export function storeLastTemplate(pattern: string): void {
  writeJson(KEY_LAST, pattern);
}

/** Tên khách của lô gần nhất. Nhớ lại vì một buổi chụp thường xuất nhiều lô cho CÙNG một khách. */
export function loadCustomer(): string {
  const raw = readJson<string>(KEY_CUSTOMER, '');
  return typeof raw === 'string' ? raw : '';
}

export function storeCustomer(name: string): void {
  writeJson(KEY_CUSTOMER, name);
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   TIỆN ÍCH
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/** `/a/b/IMG_1.JPG` → `IMG_1`. Cùng phép của `Path.stem` bên Python, để bản xem trước không nói
 *  một đằng engine đặt một nẻo. */
export function stemOf(path: string): string {
  const base = path.split(/[\\/]/).pop() ?? path;
  const dot = base.lastIndexOf('.');
  return dot > 0 ? base.slice(0, dot) : base;
}
