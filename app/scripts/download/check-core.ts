/**
 * KIỂM PHẦN LÕI — tách link, bỏ trùng, bảng tra nguồn, và bộ định dạng số.
 *
 *   npx tsx scripts/download/check-core.ts
 *
 * Ba nhóm này là chỗ một lỗi im lặng nhất: tách sai thì người dùng dán năm link thấy ba dòng và
 * nghĩ mình dán thiếu; bảng nguồn sai thì chip in nhầm tên mà không có gì báo; định dạng số sai thì
 * `NaN MB` hoặc một ô trống hiện lên giữa danh sách.
 */

import { canonicalKey, isLoneUrl, parseUrls } from '../../src/download/core/parseUrls';
import { isGenericExtractor, sourceOf, sourceOfExtractor } from '../../src/download/core/sources';
import { describeFormat, formatBytes, formatClock, formatSpeed, shortenUrl } from '../../src/download/core/format';
import {
  COOKIES_NEED_FULL_DISK_ACCESS,
  COOKIES_UNREADABLE,
  COOKIE_SETTING_ERRORS,
  explainDownloadError,
  GENERIC_DOWNLOAD_ERROR,
  isCookieReadFailure,
  NEEDS_SIGN_IN_COOKIES_OFF,
  NEEDS_SIGN_IN_COOKIES_ON,
  YTDLP_CANNOT_RUN,
} from '../../src/download/core/explainError';
import { REDACTED, redactArgs, redactLine, redactLines } from '../../src/lib/redact';
import type { QueueItem } from '../../src/download/core/types';
import { compareFormats, isAudioOnlyFormat, isVideoOnlyFormat } from '../../src/download/core/formatKind';
import { labelForPostStage, stateForStage } from '../../src/download/core/stage';
import { countWarnings, warningLines } from '../../src/download/core/logLines';
import { isVideoFile } from '../../src/download/core/videoFile';
import { chonCuaMuc, nhanChon, nhanChonCuaMuc } from '../../src/download/core/nhanChon';
import { HISTORY_LIMIT, parseHistory, pushHistory } from '../../src/download/services/historyService';

const failures: string[] = [];
let checks = 0;

function check(label: string, ok: boolean, detail = ''): void {
  checks += 1;
  console.log(`  ${ok ? '✓' : '✗'} ${label}${ok ? '' : ` — ${detail}`}`);
  if (!ok) failures.push(`${label}: ${detail}`);
}

function eq<T>(label: string, actual: T, expected: T): void {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  check(label, a === e, `nhận ${a}, mong ${e}`);
}

/* ══════════════════════════════════════════════════════════════════════════════════════════ */
console.log('\nTÁCH KHỐI CHỮ THÀNH LINK');

eq(
  'Xuống dòng',
  parseUrls('https://a.com/1\nhttps://b.com/2').urls,
  ['https://a.com/1', 'https://b.com/2'],
);

eq(
  'Dấu phẩy và khoảng trắng lẫn lộn',
  parseUrls('https://a.com/1, https://b.com/2\thttps://c.com/3').urls,
  ['https://a.com/1', 'https://b.com/2', 'https://c.com/3'],
);

eq(
  'Dấu chấm phẩy (khối chép từ ô Excel)',
  parseUrls('https://a.com/1;https://b.com/2').urls,
  ['https://a.com/1', 'https://b.com/2'],
);

eq(
  'Dòng rác bị bỏ im lặng, không thành mục lỗi',
  parseUrls('Link sếp gửi hôm nay:\nhttps://a.com/1\ncảm ơn nhé').urls,
  ['https://a.com/1'],
);

eq(
  'Chuỗi không phải http bị bỏ',
  parseUrls('ftp://a.com/1 magnet:?xt=x /Users/me/phim.mp4 https://a.com/2').urls,
  ['https://a.com/2'],
);

eq('Khối rỗng', parseUrls('   \n\n  ').urls, []);

/* ══════════════════════════════════════════════════════════════════════════════════════════ */
console.log('\nBỎ TRÙNG');

{
  const r = parseUrls('https://a.com/1\nhttps://a.com/1\nhttps://a.com/2');
  eq('Trùng NGAY TRONG khối vừa dán', r.urls, ['https://a.com/1', 'https://a.com/2']);
  eq('Đếm được số dòng trùng', r.duplicates, 1);
}

{
  const r = parseUrls('https://a.com/1\nhttps://a.com/2', ['https://a.com/1']);
  eq('Trùng với link ĐÃ CÓ trong hàng đợi', r.urls, ['https://a.com/2']);
  eq('Đếm đúng', r.duplicates, 1);
}

{
  // Ba chuỗi khác nhau, một video. Đây là ca thật: nút Share của YouTube, và link copy từ một
  // playlist đang mở.
  const block = [
    'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    'https://youtu.be/dQw4w9WgXcQ?si=AbCdEf',
    'https://m.youtube.com/watch?v=dQw4w9WgXcQ&list=PL123&index=4&t=42s',
  ].join('\n');
  const r = parseUrls(block);
  eq('Ba biến thể YouTube gộp thành MỘT mục', r.urls.length, 1);
  eq('Giữ NGUYÊN VĂN chuỗi người dùng dán đầu tiên', r.urls[0], 'https://www.youtube.com/watch?v=dQw4w9WgXcQ');
}

eq(
  'Link kèm ?si= trùng với link không kèm',
  parseUrls('https://youtu.be/abc123?si=XYZ', ['https://youtu.be/abc123']).urls,
  [],
);

eq(
  'Link kèm &list= trùng với link không kèm',
  parseUrls('https://www.youtube.com/watch?v=abc&list=PL9', ['https://www.youtube.com/watch?v=abc']).urls,
  [],
);

eq(
  'utm_* không làm hai link thành hai mục',
  parseUrls('https://vimeo.com/12345?utm_source=fb&utm_campaign=x', ['https://vimeo.com/12345']).urls,
  [],
);

eq(
  'HAI video KHÁC NHAU thì KHÔNG bị gộp',
  parseUrls('https://youtu.be/aaaaaaaaaaa\nhttps://youtu.be/bbbbbbbbbbb').urls.length,
  2,
);

eq('YouTube Shorts và watch?v= cùng mã là một', canonicalKey('https://youtube.com/shorts/abc123'), canonicalKey('https://www.youtube.com/watch?v=abc123'));

eq(
  'Dấu / cuối và fragment không tạo mục thứ hai',
  parseUrls('https://tiktok.com/@a/video/123/#top', ['https://tiktok.com/@a/video/123']).urls,
  [],
);

/* ══════════════════════════════════════════════════════════════════════════════════════════ */
console.log('\nBẢNG TRA NGUỒN — TẦNG 1');

const HOSTS: ReadonlyArray<readonly [string, string]> = [
  ['https://www.youtube.com/watch?v=x', 'youtube'],
  ['https://youtu.be/x', 'youtube'],
  ['https://m.youtube.com/watch?v=x', 'youtube'],
  ['https://www.tiktok.com/@a/video/1', 'tiktok'],
  ['https://vm.tiktok.com/ZS123/', 'tiktok'],
  ['https://vt.tiktok.com/ZS123/', 'tiktok'],
  ['https://www.facebook.com/watch?v=1', 'facebook'],
  ['https://fb.watch/abc/', 'facebook'],
  ['https://fb.com/x/videos/1', 'facebook'],
  ['https://www.instagram.com/reel/x/', 'instagram'],
  ['https://instagr.am/p/x/', 'instagram'],
  ['https://x.com/a/status/1', 'x'],
  ['https://twitter.com/a/status/1', 'x'],
  ['https://vimeo.com/12345', 'vimeo'],
  ['https://www.douyin.com/video/1', 'douyin'],
  ['https://v.douyin.com/abc/', 'douyin'],
  ['https://www.iesdouyin.com/share/video/1', 'douyin'],
  ['https://www.xiaohongshu.com/explore/1', 'xiaohongshu'],
  ['https://xhslink.com/abc', 'xiaohongshu'],
  ['https://www.bilibili.com/video/BV1', 'bilibili'],
  ['https://b23.tv/abc', 'bilibili'],
];

for (const [url, expected] of HOSTS) {
  eq(url.replace(/^https:\/\//, ''), sourceOf(url), expected);
}

console.log('\n  — hostname lạ và hostname giả mạo —');
eq('Trang lạ ra web', sourceOf('https://vtv.vn/video/abc'), 'web');
eq('Chuỗi rác ra web, không ném lỗi', sourceOf('không phải link'), 'web');
eq('Chuỗi rỗng ra web', sourceOf(''), 'web');
eq('youtube.com.kẻ-giả-mạo.net KHÔNG được nhận là YouTube', sourceOf('https://youtube.com.evil.net/x'), 'web');
eq('notyoutube.com KHÔNG được nhận là YouTube', sourceOf('https://notyoutube.com/x'), 'web');

console.log('\nNGUỒN THẬT — TẦNG 2 (extractor_key)');
eq('Youtube', sourceOfExtractor('Youtube'), 'youtube');
eq('youtube:tab (có hậu tố)', sourceOfExtractor('youtube:tab'), 'youtube');
eq('BiliBili (khác hoa thường)', sourceOfExtractor('BiliBili'), 'bilibili');
eq('twitter:card', sourceOfExtractor('twitter:card'), 'x');
eq('Generic vẫn là một trang tải được', sourceOfExtractor('Generic'), 'web');
eq('Extractor lạ ra web chứ không null', sourceOfExtractor('SomeNewSite'), 'web');
eq('Không có extractor thì trả null (chưa probe xong)', sourceOfExtractor(undefined), null);
eq('Nhận ra đường mò generic', isGenericExtractor('Generic'), true);
eq('Youtube không phải đường mò', isGenericExtractor('Youtube'), false);

/* ══════════════════════════════════════════════════════════════════════════════════════════ */
console.log('\nGỢI Ý TỪ CLIPBOARD — chỉ nhận link ĐƠN LẺ');
eq('Một link trần', isLoneUrl('https://youtu.be/x'), true);
eq('Link có khoảng trắng hai đầu vẫn nhận', isLoneUrl('  https://youtu.be/x \n'), true);
eq('Một đoạn văn CÓ link thì KHÔNG tự moi ra', isLoneUrl('xem cái này https://youtu.be/x nhé'), false);
eq('Chữ thường không phải link', isLoneUrl('ghi chú họp thứ ba'), false);
eq('Clipboard rỗng', isLoneUrl(''), false);

/* ══════════════════════════════════════════════════════════════════════════════════════════ */
console.log('\nĐỊNH DẠNG SỐ');
eq('byte', formatBytes(512), '512 B');
eq('KB', formatBytes(45_200), '45.2 KB');
eq('MB', formatBytes(45_200_000), '45.2 MB');
eq('MB ba chữ số bỏ phần thập phân', formatBytes(987_400_000), '987 MB');
eq('GB', formatBytes(2_500_000_000), '2.5 GB');
eq('Không biết dung lượng thì ra gạch, KHÔNG ra NaN', formatBytes(undefined), '—');
eq('Số âm cũng ra gạch', formatBytes(-1), '—');
eq('Tốc độ', formatSpeed(4_100_000), '4.1 MB/s');
eq('Tốc độ 0 ra gạch', formatSpeed(0), '—');
eq('Dưới một phút in giây', formatClock(48), '48s');
eq('Phút:giây', formatClock(125), '2:05');
eq('Giờ:phút:giây', formatClock(3750), '1:02:30');
eq('Không biết thời gian', formatClock(undefined), '—');
eq('Rút gọn URL cắt Ở GIỮA', shortenUrl('https://www.tiktok.com/@nguoidung/video/7412345678901234567', 32), 'tiktok.com/@nguo…345678901234567');
eq('Rút gọn đúng độ dài yêu cầu', shortenUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ&feature=share', 30).length, 30);
eq('URL ngắn giữ nguyên', shortenUrl('https://youtu.be/x'), 'youtu.be/x');

/* ══════════════════════════════════════════════════════════════════════════════════════════ */
console.log('\nCÂU LỖI TIẾNG NGƯỜI — explainDownloadError');

eq(
  'Private video',
  explainDownloadError("ERROR: [youtube] abc: Private video. Sign in if you've been granted access"),
  NEEDS_SIGN_IN_COOKIES_OFF,
);
eq(
  'Video unavailable',
  explainDownloadError('ERROR: [youtube] abc: Video unavailable'),
  'The video is gone — it may have been removed, or the link is wrong.',
);
eq(
  'HTTP 404',
  explainDownloadError('ERROR: unable to download video data: HTTP Error 404: Not Found'),
  'The video is gone — it may have been removed, or the link is wrong.',
);
// HỒI QUY — mẫu `not found` trần từng nuốt câu «thiếu cả bộ tải» và báo «video biến mất».
eq(
  'Rust «yt-dlp was not found…» đi qua NGUYÊN VĂN, không bị đoán thành video 404',
  explainDownloadError('yt-dlp was not found. The installer must bundle it — run: bash app/dong-goi-ytdlp.sh and rebuild.'),
  'yt-dlp was not found. The installer must bundle it — run: bash app/dong-goi-ytdlp.sh and rebuild.',
);
// HỒI QUY — EACCES lúc spawn từng khớp `permission denied` và khuyên nhầm «chọn thư mục khác».
eq(
  'Lỗi spawn EACCES ra câu về CHÍNH yt-dlp, không phải về thư mục',
  explainDownloadError('Could not start yt-dlp: Permission denied (os error 13)'),
  YTDLP_CANNOT_RUN,
);
eq(
  'Không ghi được vào thư mục — dạng thật của yt-dlp',
  explainDownloadError("ERROR: unable to open for writing: [Errno 13] Permission denied: '/Volumes/X/a.mp4'"),
  'The app cannot write into the chosen folder — pick another one.',
);
eq(
  'Chuyển mã audio gãy (thiếu encoder) ra câu chỉ đường M4A/WAV',
  explainDownloadError('ERROR: Postprocessing: audio conversion failed: Error selecting an encoder'),
  'Converting the audio failed — try M4A or WAV; if it keeps happening, update the app.',
);
eq('Chuỗi lạ ra câu chốt, không ra chuỗi thô', explainDownloadError('some weird stack trace'), GENERIC_DOWNLOAD_ERROR);

/* HAI PHÉP THỬ NÀY VỪA ĐƯỢC GỠ RA KHỎI THÂN HÀM `eq()` (22/08, mũi DL-09).
   Chúng bị dán nhầm vào GIỮA `eq()` — giữa hai dòng `JSON.stringify` và dòng `check(label, …)` —
   nên MỖI lời gọi `eq()` trong cả file lại chạy lại chúng một lần. Hậu quả không phải là một phép
   thử đỏ: cả hai vẫn xanh, nhưng MẪU SỐ của gate phồng lên (mỗi `eq` đếm 3 phép thay vì 1), và
   con số «N/N phép thử» — thứ duy nhất báo cáo dùng để chứng minh gate có chạy — thành một con số
   không đọc được. Đúng cái bẫy luật lưới kiểm của kho gọi tên: một phép thử không thể trượt thì tệ hơn không
   có, và ở đây là hàng trăm bản sao của một phép thử không thể trượt. */
check(
  'TikTok WAF trả trang rỗng → câu «đang tạm chặn», KHÔNG phải «không tìm thấy video»',
  explainDownloadError('ERROR: [TikTok] 123: Unable to extract universal data for rehydration') ===
    'TikTok is temporarily blocking automated downloads — wait a minute and try again.',
  'mẫu universal data phải đứng TRƯỚC mẫu unable to extract chung, không thì bị nuốt — sai bệnh',
);
check(
  'Facebook «Cannot parse data» → câu «có thể đã gỡ / cần đăng nhập»',
  explainDownloadError('ERROR: [facebook] 456: Cannot parse data') ===
    'The video may have been removed or needs a signed-in account — open the link in a browser to check.',
  'rơi về câu chung «mở log ra xem» là bắt người dùng tự chẩn một bệnh app đã biết',
);

/* DL-04 (22/08): bảy câu NGUYÊN VĂN của yt-dlp năm nay — trước đây 7/7 rơi về câu chung. */
console.log('\n  — mẫu lỗi 2026 (DL-04) —');
/* Câu «cần đăng nhập» đổi 22/08 (DL-09): bản cũ nói «app chỉ tải video công khai», một câu từ hôm
   nay là NÓI DỐI — app tải được, chỉ là chưa được trao cookie. Hằng thay cho chuỗi để phép thử và
   câu thật không bao giờ lệch. */
const LOGIN = NEEDS_SIGN_IN_COOKIES_OFF;
eq('YouTube bot-check (nháy CONG ’) → cần đăng nhập',
  explainDownloadError("ERROR: [youtube] abc: Sign in to confirm you’re not a bot. Use --cookies-from-browser or --cookies for the authentication."), LOGIN);
eq('Instagram «You need to log in» → cần đăng nhập',
  explainDownloadError('ERROR: [Instagram] abc: You need to log in to access this content'), LOGIN);
eq('Instagram «empty media response» → cần đăng nhập',
  explainDownloadError('ERROR: [Instagram] abc: Instagram sent an empty media response. Check if this post is accessible in your browser without being logged-in'), LOGIN);
eq('DRM → câu riêng, không «mở log»',
  explainDownloadError('ERROR: [youtube] abc: This video is DRM protected'), 'This video is DRM-protected — it cannot be downloaded.');
eq('Geo «uploader has not made this video available in your country»',
  explainDownloadError('ERROR: [youtube] abc: The uploader has not made this video available in your country'), 'The site blocks this video in your region.');
eq('ffmpeg not found → cài lại app',
  explainDownloadError('ERROR: Postprocessing: ffmpeg not found. Please install or provide the path using --ffmpeg-location'), 'ffmpeg is missing, so the file could not be merged — reinstall the app.');
eq('HTTP 503 → lỗi phía trang, thử lại sau (KHÔNG phải «cập nhật yt-dlp» của 403)',
  explainDownloadError('ERROR: unable to download video data: HTTP Error 503: Service Unavailable'), 'The site is having trouble right now (server error) — wait a bit and try again.');
eq('HTTP 403 vẫn ra câu 403 (5xx không nuốt nhầm)',
  explainDownloadError('ERROR: unable to download video data: HTTP Error 403: Forbidden'), 'The site refused the request (403) — updating yt-dlp in the Control Center usually fixes this.');
{
  const seven = [
    "ERROR: [youtube] abc: Sign in to confirm you’re not a bot",
    'ERROR: [youtube] abc: This video is DRM protected',
    'ERROR: [Instagram] abc: You need to log in to access this content',
    'ERROR: [Instagram] abc: Instagram sent an empty media response',
    'ERROR: [youtube] abc: The uploader has not made this video available in your country',
    'ERROR: Postprocessing: ffmpeg not found',
    'ERROR: unable to download video data: HTTP Error 503: Service Unavailable',
  ];
  const generic = seven.filter((c) => explainDownloadError(c) === GENERIC_DOWNLOAD_ERROR).length;
  check(`Bảy câu lỗi 2026: 0/${seven.length} rơi về câu chung`, generic === 0, `${generic} câu vẫn ra câu chung`);
}

console.log('\n  — lỗi TLS, quá hạn và lỗi thoáng qua đường truyền —');
{
  const { isTransientDownloadError } = await import('../../src/download/core/explainError');
  eq(
    'TLS handshake failure (SSLError / curl 35) → câu lỗi TLS riêng',
    explainDownloadError('ERROR: [generic] missav: Unable to download webpage: [SSL: UNEXPECTED_EOF_WHILE_READING] EOF occurred in violation of protocol'),
    'The site failed a secure (TLS) handshake — the provider may be blocked, misconfigured, or unreachable on this network.',
  );
  eq(
    'TLS certificate failure → câu lỗi TLS và KHÔNG tự thử lại vô ích',
    explainDownloadError('ERROR: Unable to download webpage: [SSL: CERTIFICATE_VERIFY_FAILED] certificate verify failed') +
      '|' +
      String(isTransientDownloadError('ERROR: [SSL: CERTIFICATE_VERIFY_FAILED] certificate verify failed')),
    'The site failed a secure (TLS) handshake — the provider may be blocked, misconfigured, or unreachable on this network.|false',
  );
  eq(
    'Probe / socket timeout → câu quá hạn riêng',
    explainDownloadError('Probe timed out after 140s — the site did not finish responding in time.'),
    'The site timed out — the server is too slow or not responding on this network; try again later.',
  );
  eq(
    'HTTP 504 Gateway Time-out vẫn vào nhánh lỗi 5xx (không bị timeout chung nuốt)',
    explainDownloadError('ERROR: unable to download video data: HTTP Error 504: Gateway Time-out'),
    'The site is having trouble right now (server error) — wait a bit and try again.',
  );
  check(
    'Lỗi đường truyền thoáng qua (connection reset / read timed out / TLS EOF / 503) được tự thử lại',
    isTransientDownloadError('Connection reset by peer') &&
      isTransientDownloadError('Read timed out.') &&
      isTransientDownloadError('EOF occurred in violation of protocol') &&
      isTransientDownloadError('HTTP Error 503: Service Unavailable'),
  );
}

/* ══════════════════════════════════════════════════════════════════════════════════════════ */
console.log('\nCOOKIE TRÌNH DUYỆT (DL-09) — bốn câu lỗi, và THỨ TỰ ƯU TIÊN giữa chúng');

/* Ca «cần đăng nhập» có HAI câu, chọn theo lượt chạy vừa rồi có cookie hay không. Mời người dùng
   bật một công tắc HỌ ĐÃ BẬT là lời khuyên tệ nhất trong cả bảng: nó bảo họ làm sai một việc họ
   làm đúng, và không có gì trên màn hình cải chính. */
eq('Cần đăng nhập · cookie ĐANG TẮT → câu MỜI bật công tắc',
  explainDownloadError("ERROR: [youtube] abc: Sign in to confirm you're not a bot", false),
  NEEDS_SIGN_IN_COOKIES_OFF);
eq('Cần đăng nhập · cookie ĐÃ BẬT → câu trỏ sang TRÌNH DUYỆT, không mời bật lại',
  explainDownloadError("ERROR: [youtube] abc: Sign in to confirm you're not a bot", true),
  NEEDS_SIGN_IN_COOKIES_ON);
eq('Thiếu tham số thứ hai = coi như cookie tắt (mọi chỗ gọi cũ giữ nguyên hành vi)',
  explainDownloadError("ERROR: [youtube] abc: Sign in to confirm you're not a bot"),
  NEEDS_SIGN_IN_COOKIES_OFF);

/* TCC chặn Safari — chuỗi NGUYÊN VĂN yt-dlp in khi chưa cấp Full Disk Access. Phép thử này canh
   một thứ dễ vỡ: câu ấy CÓ chữ «cookies», mà mẫu «cần đăng nhập» cũng bắt chữ `cookies-from-browser`
   — đảo thứ tự hai mẫu là app chỉ người dùng đi bật công tắc thay vì đi cấp quyền. */
eq('Safari + chưa cấp Full Disk Access → câu chỉ đúng đường System Settings',
  explainDownloadError("ERROR: Unable to load cookies from safari: [Errno 1] Operation not permitted: '/Users/me/Library/Cookies/Cookies.binarycookies'"),
  COOKIES_NEED_FULL_DISK_ACCESS);
eq('…kể cả khi cookie đang BẬT (cờ không được kéo nó về câu đăng nhập)',
  explainDownloadError('ERROR: PermissionError: [Errno 1] Operation not permitted while reading the safari cookie database', true),
  COOKIES_NEED_FULL_DISK_ACCESS);

eq('Chưa cài / chưa mở trình duyệt → câu «đọc không được», KHÔNG phải câu quyền',
  explainDownloadError('ERROR: could not find firefox cookies database in "/Users/me/Library/Application Support/Firefox"'),
  COOKIES_UNREADABLE);
eq('Chrome đang khoá cơ sở dữ liệu cookie',
  explainDownloadError('ERROR: chrome cookies database is locked'),
  COOKIES_UNREADABLE);
eq('Keychain từ chối chìa giải mã',
  explainDownloadError('ERROR: Failed to decrypt cookie value'),
  COOKIES_UNREADABLE);

/* ĐỐI CHỨNG: hai mẫu cookie mới KHÔNG được nuốt các ca cũ. Lỗi ghi file mang «[Errno 13] Permission
   denied» chỉ khác «[Errno 1]» đúng một chữ số — đó là lý do mẫu bắt `errno 1]` chứ không `errno 1`. */
eq('Lỗi GHI FILE (Errno 13) KHÔNG bị đọc thành lỗi quyền cookie',
  explainDownloadError("ERROR: unable to open for writing: [Errno 13] Permission denied: '/Volumes/X/a.mp4'"),
  'The app cannot write into the chosen folder — pick another one.');
eq('Gợi ý «Use --cookies-from-browser» của yt-dlp vẫn là ca CẦN ĐĂNG NHẬP, không phải ca đọc-không-được',
  explainDownloadError('ERROR: [youtube] abc: Sign in to confirm you are not a bot. Use --cookies-from-browser or --cookies for the authentication.'),
  NEEDS_SIGN_IN_COOKIES_OFF);

/* ══════════════════════════════════════════════════════════════════════════════════════════
   `isCookieReadFailure` — CÁI CÔNG TẮC QUYẾT ĐỊNH «BỎ COOKIE CHẠY TIẾP» (29/08)
   ══════════════════════════════════════════════════════════════════════════════════════════
   Bệnh 3.7: cookie trỏ Firefox trên máy không cài Firefox → CẢ HAI mục FAILED, hàng đợi 0/2, dù
   hai link đều là video công khai. Hàm này là chỗ store hỏi «có phải bộ máy cookie hỏng không» để
   chạy lại KHÔNG cookie. Sai một chiều nào cũng đắt:
     · trả `false` nhầm cho một lỗi cookie → Đại ca lại nhận FAILED cứng, đúng con bug hôm nay
     · trả `true` nhầm cho «video cần đăng nhập» → thêm một lượt mạng vô ích, rồi trả về một câu
       lỗi SAI BỆNH (mất luôn lời khuyên «đăng nhập trang đó trong trình duyệt đã chọn») */
check('Firefox chưa cài → ĐÚNG là lỗi bộ máy cookie (ca của Đại ca, chuỗi nguyên văn yt-dlp 2026.08.19)',
  isCookieReadFailure(`ERROR: could not find firefox cookies database in '/Users/nguyenle/Library/Application Support/Firefox/Profiles'`));
check('Chrome chưa có hồ sơ → lỗi bộ máy cookie',
  isCookieReadFailure('ERROR: could not find chrome cookies database in "/Users/me/Library/Application Support/Google/Chrome"'));
check('Safari bị TCC chặn → lỗi bộ máy cookie (rơi về được, không phải đứng chờ cấp quyền mới tải được gì)',
  isCookieReadFailure("ERROR: [Errno 1] Operation not permitted: '/Users/me/Library/Containers/com.apple.Safari/Data/Library/Cookies/Cookies.binarycookies'"));
check('Cookie DB đang khoá → lỗi bộ máy cookie', isCookieReadFailure('ERROR: chrome cookies database is locked'));
check('Keychain từ chối giải mã → lỗi bộ máy cookie', isCookieReadFailure('ERROR: Failed to decrypt cookie value'));

check('«Cần đăng nhập» KHÔNG phải lỗi bộ máy cookie — chạy lại không cookie chỉ tệ hơn',
  !isCookieReadFailure("ERROR: [youtube] abc: Private video. Sign in if you've been granted access"));
check('Gợi ý «Use --cookies-from-browser» của yt-dlp cũng KHÔNG phải (nó là ca cần đăng nhập)',
  !isCookieReadFailure('ERROR: [youtube] abc: Sign in to confirm you are not a bot. Use --cookies-from-browser for the authentication.'));
check('Video biến mất KHÔNG phải lỗi cookie', !isCookieReadFailure('ERROR: [youtube] abc: Video unavailable'));
check('403 KHÔNG phải lỗi cookie', !isCookieReadFailure('ERROR: unable to download video data: HTTP Error 403: Forbidden'));
check('Lỗi ghi file (Errno 13) KHÔNG phải lỗi cookie', !isCookieReadFailure("ERROR: unable to open for writing: [Errno 13] Permission denied: '/Volumes/X/a.mp4'"));
check('Chuỗi rỗng KHÔNG phải lỗi cookie (outcome.errorLine có thể vắng)', !isCookieReadFailure(''));

check('Ba câu mọc nút «Mở cài đặt» — và câu «đã bật mà vẫn trượt» KHÔNG nằm trong đó',
  COOKIE_SETTING_ERRORS.size === 3 &&
    COOKIE_SETTING_ERRORS.has(NEEDS_SIGN_IN_COOKIES_OFF) &&
    COOKIE_SETTING_ERRORS.has(COOKIES_NEED_FULL_DISK_ACCESS) &&
    COOKIE_SETTING_ERRORS.has(COOKIES_UNREADABLE) &&
    !COOKIE_SETTING_ERRORS.has(NEEDS_SIGN_IN_COOKIES_ON),
  `tập hiện có ${COOKIE_SETTING_ERRORS.size} câu`);

/* ══════════════════════════════════════════════════════════════════════════════════════════ */
console.log('\nCHE BÍ MẬT TRONG LOG (DL-09) — cookie không bao giờ được nằm trong một dòng log');

eq('redactArgs che giá trị sau --cookies-from-browser',
  redactArgs(['--no-playlist', '--cookies-from-browser', 'safari', 'https://x/y']),
  ['--no-playlist', '--cookies-from-browser', REDACTED, 'https://x/y']);
eq('redactArgs che cả dạng --cờ=giá-trị',
  redactArgs(['--cookies-from-browser=chrome:Profile 2']),
  [`--cookies-from-browser=${REDACTED}`]);
eq('redactArgs che --add-header (chỗ một Cookie: … đi lọt được)',
  redactArgs(['--add-header', 'Cookie: SID=abc123']),
  ['--add-header', REDACTED]);
{
  const src = ['--cookies-from-browser', 'safari'];
  redactArgs(src);
  eq('redactArgs KHÔNG sửa mảng gốc — nó có thể là chính argv sắp chạy', src, ['--cookies-from-browser', 'safari']);
}

eq('Dòng log nhắc lại cờ cookie → giá trị bị che, phần còn lại nguyên vẹn',
  redactLine('[debug] Command-line args: --cookies-from-browser safari --no-playlist'),
  `[debug] Command-line args: --cookies-from-browser ${REDACTED} --no-playlist`);
eq('Token phiên trong URL bị che, còn id video thì KHÔNG (log phải còn đọc được để chẩn bệnh)',
  redactLine('ERROR: unable to download https://r1.googlevideo.com/videoplayback?id=abc123&sig=SECRET7&pot=TOK9'),
  `ERROR: unable to download https://r1.googlevideo.com/videoplayback?id=abc123&sig=${REDACTED}&pot=${REDACTED}`);
eq('Header Cookie in nguyên dòng → che TỚI HẾT DÒNG (cookie không có dấu kết thúc đáng tin)',
  redactLine('Cookie: SID=abc; HSID=def, other=1'),
  `Cookie: ${REDACTED}`);
eq('Dòng log sạch đi ra y nguyên từng ký tự',
  redactLine('[download] 100% of 12.34MiB in 00:00:03 at 3.5MiB/s'),
  '[download] 100% of 12.34MiB in 00:00:03 at 3.5MiB/s');
eq('Cảnh báo của yt-dlp KHÔNG bị che nhầm — chip «⚠ N» phải còn đếm được',
  redactLine('WARNING: [youtube] x: mweb client https formats require a GVS PO Token which was not provided.'),
  'WARNING: [youtube] x: mweb client https formats require a GVS PO Token which was not provided.');
eq('redactLines: undefined vào thì undefined ra (không dựng log rỗng cho nút «Xem log»)',
  redactLines(undefined), undefined);
eq('redactLines che từng dòng',
  redactLines(['a', '--cookies-from-browser firefox']),
  ['a', `--cookies-from-browser ${REDACTED}`]);

check('MỘT DÒNG VỪA NHẮC CỜ VỪA KÈM URL CÓ TOKEN — cả hai phải bị che, không chỉ cái đầu',
  (() => {
    const out = redactLine('ERROR: --cookies-from-browser safari failed for https://a/b?token=SECRET&v=xyz');
    return !out.includes('safari') && !out.includes('SECRET') && out.includes('v=xyz');
  })(),
  'ba phép thay chạy nối tiếp chính là để ca này không lọt');

/* ══════════════════════════════════════════════════════════════════════════════════════════ */
console.log('\nLOẠI FORMAT — chỉ hình / chỉ tiếng / trộn sẵn (DL-03)');
eq('acodec=none là chỉ hình', isVideoOnlyFormat({ vcodec: 'vp9', acodec: 'none' }), true);
eq('vcodec=none là chỉ tiếng', isAudioOnlyFormat({ vcodec: 'none', acodec: 'mp4a' }), true);
eq('KHÔNG KHAI codec (Instagram) KHÔNG phải chỉ hình', isVideoOnlyFormat({}), false);
eq('KHÔNG KHAI codec KHÔNG phải chỉ tiếng', isAudioOnlyFormat({}), false);
{
  // Bản cũ xếp thuần theo height: 313 (2160, câm) đứng đầu. Nay trộn sẵn trước, rồi chỉ hình, rồi chỉ tiếng.
  const rows = [
    { formatId: '313', height: 2160, tbr: 9000, vcodec: 'vp9', acodec: 'none' },
    { formatId: '140', tbr: 129, vcodec: 'none', acodec: 'mp4a' },
    { formatId: '18', height: 360, tbr: 500, vcodec: 'avc1', acodec: 'mp4a' },
    { formatId: '22', height: 720, tbr: 1500, vcodec: 'avc1', acodec: 'mp4a' },
    { formatId: '137', height: 1080, tbr: 4000, vcodec: 'avc1', acodec: 'none' },
    { formatId: '99', height: 1080, tbr: 2000 },
  ];
  eq('Thứ tự bảng: trộn sẵn (720 → 360, không khai codec xếp theo khổ) → chỉ hình (2160 → 1080) → chỉ tiếng',
    [...rows].sort(compareFormats).map((r) => r.formatId), ['99', '22', '18', '313', '137', '140']);
}
eq('Đuôi file hình cho Fast Cut', ['a.mp4', 'b.MOV', 'c.mkv'].map(isVideoFile), [true, true, true]);
eq('Đuôi file tiếng / ảnh KHÔNG vào Fast Cut', ['a.mp3', 'b.m4a', 'c.wav', 'd.jpg'].map(isVideoFile), [false, false, false, false]);
// .webm CỐ Ý ngoài danh sách (khớp VIDEO_DROP_EXT của Cut) — nhưng nó là file HÌNH, nên tooltip
// của nút «Mở trong Fast Cut» phải nói theo định dạng, không gọi nó là audio (pin ở check-row).
eq('.webm ngoài danh sách của Fast Cut (đồng bộ VIDEO_DROP_EXT)', isVideoFile('vp9.webm'), false);

/* ══════════════════════════════════════════════════════════════════════════════════════════ */
console.log('\nGIAI ĐOẠN → TRẠNG THÁI + NHÃN (DL-07)');
eq("'converting' (lưới VP9→H.264) đẩy máy sang merging", stateForStage('converting', 'downloading'), 'merging');
eq("'postprocessing' → merging", stateForStage('postprocessing', 'downloading'), 'merging');
eq("'merging' → merging", stateForStage('merging', 'downloading'), 'merging');
eq("'downloading' giữ nguyên trạng thái hiện thời", stateForStage('downloading', 'downloading'), 'downloading');
eq('Giai đoạn lạ GIỮ trạng thái, không đoán', stateForStage('something-new', 'merging'), 'merging');
eq("Nhãn 'converting' là CONVERTING, không phải MERGING", labelForPostStage('converting'), 'CONVERTING');
eq("Nhãn 'postprocessing' là CONVERTING", labelForPostStage('postprocessing'), 'CONVERTING');
eq("Nhãn 'merging' là MERGING", labelForPostStage('merging'), 'MERGING');
eq('Không có stage → MERGING (đường lui an toàn)', labelForPostStage(undefined), 'MERGING');

/* ══════════════════════════════════════════════════════════════════════════════════════════ */
console.log('\nĐẾM CẢNH BÁO TRONG LOG (DL-05)');
{
  const log = [
    '[youtube] x: Downloading webpage',
    'WARNING: [youtube] x: mweb client https formats require a GVS PO Token which was not provided.',
    '  WARNING: [youtube] x: Some formats skipped',
    'ERROR: boom',
    'warning: chữ thường không tính',
  ];
  eq('Đếm đúng dòng WARNING: (kể cả thụt đầu dòng)', countWarnings(log), 2);
  eq('Không log → 0', countWarnings(undefined), 0);
  eq('warningLines chỉ giữ dòng WARNING:', warningLines(log).length, 2);
}

/* ══════════════════════════════════════════════════════════════════════════════════════════ */
console.log('\nLỊCH SỬ TẢI — hàm thuần (DL-12)');
{
  const a = { title: 'A', url: 'u1', outputPath: '/x/a.mp4', at: 1 };
  const b = { title: 'B', url: 'u2', outputPath: '/x/b.mp4', at: 2 };
  eq('Mục mới lên ĐẦU', pushHistory([a], b).map((e) => e.outputPath), ['/x/b.mp4', '/x/a.mp4']);
  eq('Cùng đường dẫn thì thay chỗ, không nhân đôi', pushHistory([a, b], { ...a, at: 9 }).map((e) => e.at), [9, 2]);
  const many = Array.from({ length: HISTORY_LIMIT + 5 }, (_, i) => ({ ...a, outputPath: `/x/${i}.mp4` }));
  eq(`Cắt ở ${HISTORY_LIMIT}`, pushHistory(many, b).length, HISTORY_LIMIT);
  eq('File rỗng/không có → []', parseHistory(null), []);
  eq('JSON hỏng → [], không ném', parseHistory('{oops'), []);
  eq('Bỏ mục thiếu outputPath, giữ mục đủ', parseHistory(JSON.stringify({ version: 1, entries: [{ title: 'x' }, a] })).length, 1);
  eq('Mục thiếu title lấy đường dẫn làm title', parseHistory(JSON.stringify({ entries: [{ outputPath: '/p.mp4' }] }))[0].title, '/p.mp4');
}

console.log('\nDESCRIBE FORMAT — không từ tiếng Anh trần');
eq('Dòng có hình', describeFormat({ ext: 'mp4', height: 1080, fps: 60, filesize: 120_000_000 }), '1080p60 · mp4 · 120 MB');
eq('Dòng chỉ-tiếng KHÔNG mang chữ «audio»', describeFormat({ ext: 'm4a', vcodec: 'none', acodec: 'mp4a', filesize: 12_000_000 }), 'm4a · 12.0 MB');
eq('Ước lượng mang dấu ~', describeFormat({ ext: 'mp4', height: 720, filesizeApprox: 80_000_000 }), '720p · mp4 · ~80.0 MB');

/* ══════════════════════════════════════════════════════════════════════════════════════════ */
console.log('\nMÁY TRẠNG THÁI TỰ-THỬ-LẠI — audit 20/08: retry phải đi lại đúng cửa của downloadPump');
{
  // Store chạy được trong node thuần (mọi import Tauri của engine/native là dynamic), chỉ cần
  // vá `window` cho setTimeout/clearTimeout — import ĐỘNG để cú vá đứng trước lúc nạp module.
  (globalThis as unknown as { window: unknown }).window = globalThis;
  const { useStore, settleDownloadFailure } = await import('../../src/download/store/useStore');
  const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

  const mk = (over: Partial<QueueItem>): QueueItem => ({
    id: 'x',
    url: 'https://www.tiktok.com/@a/video/1',
    source: 'tiktok',
    state: 'ready',
    percent: null,
    settings: null,
    formats: [], // đã probe xong — đúng tiền đề của mọi cú retry-tải (nó vừa tải dở cơ mà)
    ...over,
  });
  const TRANSIENT = 'ERROR: [TikTok] 1: Unable to extract universal data for rehydration';

  // ── Lỗi thoáng qua lượt 1: trạm nghỉ phải là 'ready' (cửa downloadPump), không phải 'queued'
  //    (cửa probePump — không ai gọi sau retry, item kẹt «ĐANG CHỜ» vô hạn ở bản trước audit). ──
  useStore.setState({ items: [mk({ id: 'r1', state: 'downloading' })], waitingIds: [], batchArmed: false });
  settleDownloadFailure('r1', TRANSIENT, undefined, 20);
  {
    const it = useStore.getState().items[0];
    check(
      'Lượt 1 → nghỉ ở ready + retryCount=1, không rơi vào queued mồ côi',
      it.state === 'ready' && it.retryCount === 1,
      `nhận state=${it.state}, retryCount=${it.retryCount}`,
    );
  }
  await sleep(80);
  {
    // Hết giãn cách, hẹn giờ enqueue + downloadPump → runItem chiếm chỗ ĐỒNG BỘ ('downloading');
    // trong node không có Tauri nên nó sẽ failed ngay sau đó — cả hai đều chứng minh item ĐÃ ĐƯỢC
    // BƠM NHẶT, hết kẹt. Chỉ 'ready'/'queued' đứng yên mới là bệnh cũ.
    const it = useStore.getState().items[0];
    check(
      'Hết giãn cách: bơm tải tự nhặt lại item (rời ready), không cần người bấm',
      it.state !== 'ready' && it.state !== 'queued',
      `item vẫn đứng ở ${it.state} — kẹt như trước fix`,
    );
  }

  // ── Quá trần 2 lượt: failed thật với câu đúng bệnh, không thử nữa. ──
  useStore.setState({ items: [mk({ id: 'r2', state: 'downloading', retryCount: 2 })], waitingIds: [] });
  settleDownloadFailure('r2', TRANSIENT, undefined, 20);
  {
    const it = useStore.getState().items[0];
    check(
      'Quá trần 2 lượt → failed thật, câu lỗi tiếng người của explainDownloadError',
      it.state === 'failed' && it.error !== undefined,
      `nhận state=${it.state}`,
    );
  }

  // ── Lỗi KHÔNG thoáng qua: failed ngay từ lượt đầu, không đốt 10 giây của người dùng. ──
  useStore.setState({ items: [mk({ id: 'r3', state: 'downloading' })], waitingIds: [] });
  settleDownloadFailure('r3', 'ERROR: [youtube] abc: Video unavailable', undefined, 20);
  {
    const it = useStore.getState().items[0];
    check(
      'Lỗi thường → failed ngay, không tự thử',
      it.state === 'failed' && it.retryCount === undefined,
      `nhận state=${it.state}, retryCount=${it.retryCount}`,
    );
  }

  // ── «Thử lại» TAY xoá sổ đếm (audit 20/08): trần 2 lượt là cho MỖI lần người dùng đụng tay —
  //    không reset thì mục từng chạm trần mất auto-retry vĩnh viễn. ──
  useStore.setState({ items: [mk({ id: 'r4', state: 'failed', retryCount: 2 })], waitingIds: [], batchArmed: false });
  useStore.getState().startItem('r4');
  {
    const it = useStore.getState().items[0];
    check(
      'startItem trên mục failed reset retryCount về trống',
      it.retryCount === undefined,
      `retryCount vẫn là ${it.retryCount}`,
    );
  }

  // Dọn store cho sạch trước khi script kết sổ — mấy lượt runItem giả trên còn promise treo.
  useStore.setState({ items: [], waitingIds: [], batchArmed: false });
  await sleep(50);
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   NHÃN LỰA CHỌN (DL-C14, 12/09) — MỘT LUẬT, BA NGƯỜI ĐỌC

   Chip chất lượng trên dòng · nhãn «lượt trước» của hộp Tải lại · cột dung lượng. Trước 12/09 luật
   này nằm ở hai bản chép tay; nay ở `core/nhanChon.ts`. Thứ tự ưu tiên phải là: format chỉ tay >
   bản chụp của mục > bộ Tải lại > thiết lập chung.
   ══════════════════════════════════════════════════════════════════════════════════════════ */
console.log('\nNHÃN LỰA CHỌN — cái mục này SẼ tải');
{
  const chung = { quality: '1080', audioFormat: 'mp3' } as const;
  const muc = (patch: Record<string, unknown> = {}) =>
    ({ formatId: undefined, settings: null, taiLai: undefined, ...patch }) as Parameters<typeof nhanChonCuaMuc>[0];

  eq('mức chung 1080 ⇒ «1080p»', nhanChonCuaMuc(muc(), chung), '1080p');
  eq('mức chung «best» ⇒ «MAX»', nhanChonCuaMuc(muc(), { quality: 'best', audioFormat: 'mp3' }), 'MAX');
  eq('mức chung «audio» ⇒ tên định dạng tiếng VIẾT HOA',
    nhanChonCuaMuc(muc(), { quality: 'audio', audioFormat: 'm4a' }), 'M4A');
  eq('BẢN CHỤP thắng thiết lập chung (§3.5 — mục đang chạy giữ mức của nó)',
    nhanChonCuaMuc(muc({ settings: { quality: '480', audioFormat: 'mp3' } }), chung), '480p');
  eq('bộ TẢI LẠI thắng thiết lập chung khi mục chưa chạy (DL-02)',
    nhanChonCuaMuc(muc({ taiLai: { quality: '720', audioFormat: 'mp3' } }), chung), '720p');
  eq('bản chụp thắng cả bộ tải lại',
    nhanChonCuaMuc(muc({ settings: { quality: '480', audioFormat: 'mp3' }, taiLai: { quality: '720', audioFormat: 'mp3' } }), chung),
    '480p');
  eq('FORMAT CHỈ TAY thắng tất cả', nhanChonCuaMuc(muc({ formatId: '135', settings: { quality: '480', audioFormat: 'mp3' } }), chung), '#135');
  eq('chonCuaMuc trả đúng ba mảnh cho lệnh probe',
    JSON.stringify(chonCuaMuc(muc({ taiLai: { quality: 'audio', audioFormat: 'wav' } }), chung)),
    JSON.stringify({ formatId: undefined, quality: 'audio', audioFormat: 'wav' }));

  /* Bất biến của KHOÁ: hai lựa chọn cho cùng một nhãn thì phải cho cùng một lệnh tải. Phép thử là
     phép ĐẢO — mọi cặp mức KHÁC nhau phải cho nhãn KHÁC nhau, không được đụng nhau. */
  const nhan = (['best', '1080', '720', '480', 'audio'] as const).map((q) => nhanChon(undefined, q, 'mp3'));
  eq(`5 mức ⇒ 5 nhãn khác nhau (${nhan.join(' · ')})`, new Set(nhan).size, 5);
  const nhanTieng = (['mp3', 'm4a', 'wav'] as const).map((a) => nhanChon(undefined, 'audio', a));
  eq(`3 định dạng tiếng ⇒ 3 nhãn khác nhau (${nhanTieng.join(' · ')})`, new Set(nhanTieng).size, 3);
}

/* ══════════════════════════════════════════════════════════════════════════════════════════ */
console.log('\nĐỐI CHỨNG ÂM');
{
  const before = failures.length;
  const quiet = console.log;
  console.log = () => {};
  eq('(cố tình lệch)', 1, 2);
  console.log = quiet;
  const caught = failures.length === before + 1;
  if (caught) failures.pop();
  checks -= 1;
  check('Một phép so lệch phải bị bắt', caught, 'bộ so sánh không có răng');
}

console.log(`\n${failures.length === 0 ? '✓ ĐẠT' : '✗ TRƯỢT'} — ${checks - failures.length}/${checks} phép thử\n`);
if (failures.length > 0) {
  for (const line of failures) console.error(`  ✗ ${line}`);
  process.exit(1);
}
