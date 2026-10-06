/**
 * TÁCH MỘT KHỐI CHỮ THÀNH DANH SÁCH LINK, VÀ BỎ TRÙNG.
 *
 * Hàm thuần, không I/O. Đây là cửa vào duy nhất của mọi đường thêm link — gõ tay, dán một link, dán
 * năm mươi link, kéo-thả từ Chrome, gợi ý từ clipboard — nên luật «bỏ trùng» chỉ tồn tại ở một chỗ.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * BỎ TRÙNG PHẢI SO BẰNG «CÙNG MỘT VIDEO», KHÔNG PHẢI «CÙNG MỘT CHUỖI»
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Ba chuỗi dưới đây là BA CHUỖI KHÁC NHAU và MỘT video:
 *
 *   https://www.youtube.com/watch?v=dQw4w9WgXcQ
 *   https://youtu.be/dQw4w9WgXcQ?si=AbCdEf
 *   https://m.youtube.com/watch?v=dQw4w9WgXcQ&list=PL123&index=4&t=42s
 *
 * Nút Share của YouTube đẻ ra dạng thứ hai, và dán link từ một playlist đang mở đẻ ra dạng thứ ba.
 * Một phép so chuỗi thô sẽ cho ba dòng, ba lượt probe, ba file trùng nội dung khác tên — và người
 * dùng không hề bấm sai gì. Nên khoá so trùng là một KHOÁ CHUẨN HOÁ (`canonicalKey`), còn chuỗi đưa
 * cho yt-dlp thì giữ NGUYÊN VĂN người dùng dán: chuẩn hoá để so là an toàn, chuẩn hoá rồi đem đi
 * tải là tự ý sửa đầu vào của người khác.
 *
 * `&list=` được bỏ khỏi KHOÁ chứ không bỏ khỏi URL, vì `--no-playlist` (có mặt trong mọi lệnh) đã
 * lo phần «đừng tải hai trăm video» rồi — xem `ytdlpArgs.ts`.
 */

/** Tham số chỉ phục vụ theo dõi/vị trí, không đổi việc «đây là video nào». */
const NOISE_PARAMS: ReadonlySet<string> = new Set([
  'si', // YouTube / Spotify share token
  'feature',
  'app',
  'list',
  'index',
  'start_radio',
  'pp',
  't', // mốc thời gian trong link
  'time_continue',
  'fbclid',
  'igshid',
  'igsh',
  'share_id',
  'share_link_id',
  'share_app_id',
  'is_from_webapp',
  'sender_device',
  'ref',
  'ref_src',
  'ref_url',
  's', // twitter/x share
]);

const NOISE_PREFIXES = ['utm_'];

function isNoise(name: string): boolean {
  const lower = name.toLowerCase();
  return NOISE_PARAMS.has(lower) || NOISE_PREFIXES.some((p) => lower.startsWith(p));
}

/**
 * Khoá «đây là video nào». Chỉ dùng để SO TRÙNG, không bao giờ gửi đi đâu.
 *
 * Chuỗi không parse được thành URL vẫn có khoá — chính nó, đã trim và hạ chữ thường — để hai dòng
 * rác giống hệt nhau không thành hai mục.
 */
export function canonicalKey(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return trimmed.toLowerCase();
  }

  let host = url.hostname.toLowerCase();
  if (host.startsWith('www.')) host = host.slice(4);
  // `m.` và `vm.`/`vt.` là cùng một trang ở khổ khác. Bỏ đi thì link mobile và link desktop của
  // cùng một video gộp làm một, đúng ý người dùng.
  host = host.replace(/^(m|mobile|vm|vt)\./, '');

  // YouTube có mã video 11 ký tự và mọi thứ khác trong URL chỉ là hoàn cảnh. Bắt riêng nó ở đây là
  // đáng, vì đó là nguồn đẻ ra biến thể nhiều nhất trong ngày làm việc thật.
  if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    const v = url.searchParams.get('v');
    if (v) return `youtube:${v}`;
    const shorts = /^\/(shorts|live|embed)\/([^/]+)/.exec(url.pathname);
    if (shorts) return `youtube:${shorts[2]}`;
  }
  if (host === 'youtu.be') {
    const id = url.pathname.replace(/^\//, '').split('/')[0];
    if (id) return `youtube:${id}`;
  }

  const params = [...url.searchParams.entries()]
    .filter(([name]) => !isNoise(name))
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([name, value]) => `${name}=${value}`)
    .join('&');

  // Bỏ dấu `/` cuối và bỏ fragment: `…/video/123` và `…/video/123/#top` là một chỗ.
  const path = url.pathname.replace(/\/+$/, '');
  return `${host}${path}${params ? `?${params}` : ''}`.toLowerCase();
}

export interface ParseUrlsResult {
  /** Link mới, đúng thứ tự xuất hiện trong khối chữ, đã bỏ trùng cả trong khối lẫn với danh sách. */
  urls: string[];
  /** Số token là link hợp lệ nhưng đã có rồi (trong khối hoặc trong danh sách). Để báo cho người dùng. */
  duplicates: number;
  /** Số token trông như link (`http…`) nhưng không parse được. Không tính dòng chữ thường. */
  malformed: number;
}

/**
 * Tách khối chữ thành danh sách link mới.
 *
 * @param text     Khối chữ vừa dán / thả / gõ.
 * @param existing Các URL ĐÃ CÓ trong hàng đợi. Bắt buộc truyền — «bỏ trùng» mà chỉ so trong khối
 *                 vừa dán thì dán lại lần hai vẫn ra thêm một dòng, đúng cái §3.6 cấm.
 *
 * Tách theo xuống dòng, khoảng trắng và dấu phẩy — ba thứ ngăn cách mà một khối chữ chép từ Zalo,
 * từ Excel hay từ ghi chú có thể mang. Chỉ giữ token bắt đầu bằng `http`, nên một dòng chú thích
 * tiếng Việt nằm lẫn giữa các link bị bỏ im lặng chứ không thành một mục lỗi.
 */
export function parseUrls(text: string, existing: readonly string[] = []): ParseUrlsResult {
  const seen = new Set(existing.map(canonicalKey));
  const urls: string[] = [];
  let duplicates = 0;
  let malformed = 0;

  // Dấu phẩy, mọi khoảng trắng (kể cả tab và xuống dòng), và dấu chấm phẩy — một khối chép từ ô
  // Excel hay dùng chấm phẩy ở máy đặt locale Việt.
  for (const token of text.split(/[\s,;]+/)) {
    const candidate = token.trim();
    if (!candidate) continue;
    // Chỉ `http`/`https`. `ftp:`, `magnet:` hay một đường dẫn file không phải việc của app này, và
    // đoán bừa thì yt-dlp sẽ báo một lỗi khó hiểu thay cho một dòng bị bỏ qua yên lặng.
    if (!/^https?:\/\//i.test(candidate)) continue;

    let key: string;
    try {
      // Chỉ để chắc chắn nó là URL thật; giá trị trả về không dùng.
      new URL(candidate);
      key = canonicalKey(candidate);
    } catch {
      malformed += 1;
      continue;
    }

    if (seen.has(key)) {
      duplicates += 1;
      continue;
    }
    seen.add(key);
    urls.push(candidate);
  }

  return { urls, duplicates, malformed };
}

/**
 * Một chuỗi có phải link đơn lẻ đáng đem đi hỏi người dùng không — dùng cho gợi ý từ clipboard.
 *
 * Chặt hơn `parseUrls`: clipboard hay chứa cả một đoạn văn có link trong đó, và tự ý moi link ra
 * khỏi một đoạn văn người dùng vừa copy để làm việc khác là đoán mò. Chỉ nhận khi TOÀN BỘ nội dung
 * clipboard đúng bằng một link.
 */
export function isLoneUrl(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed || /[\s]/.test(trimmed)) return false;
  if (!/^https?:\/\//i.test(trimmed)) return false;
  try {
    new URL(trimmed);
    return true;
  } catch {
    return false;
  }
}
