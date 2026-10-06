/**
 * KIỂM THAM SỐ yt-dlp — so từng phần tử argv với bảng mong đợi viết tay.
 *
 *   npx tsx scripts/download/check-args.ts
 *
 * Vì sao so CHÍNH XÁC chứ không so «có chứa»: một bộ args tương đương về nghĩa vẫn là một bộ args
 * chưa ai chạy thử. `-f bv*+ba/b` và `-f "bv*+ba/b"` khác nhau đúng hai ký tự và khác nhau hoàn
 * toàn về kết quả; `--sub-langs vi,en,ko` đứng trước hay sau `--convert-subs` thì cùng nghĩa,
 * nhưng nếu thứ tự đổi mà không ai đo lại thì lần sau không biết bảng nào là bảng đã đo.
 *
 * BA ĐỐI CHỨNG ÂM, theo luật lưới kiểm của kho («một phép thử không thể trượt thì tệ hơn không có»):
 *   · một phép so cố tình lệch phải ĐỎ — chứng minh bộ so sánh có răng;
 *   · mẫu số phải khác 0 — không có ca nào thì báo đỏ, không phải báo xanh;
 *   · phép «`--no-playlist` trong MỌI bộ» phải chạy trên đúng danh sách bộ args vừa sinh, không
 *     phải trên một danh sách viết tay thứ hai có thể quên cập nhật.
 */

import {
  ALWAYS_ARGS,
  buildDownloadArgs,
  buildProbeArgs,
  FILENAME_TEMPLATE,
  FILENAME_TEMPLATE_WITH_HEIGHT,
  FILENAME_TEMPLATE_WITH_HEIGHT_AND_ID,
  FILENAME_TEMPLATE_WITH_ID,
  YOUTUBE_CLIENT_ARGS,
} from '../../src/download/engine/ytdlpArgs';
import { DEFAULT_SETTINGS, type DownloadSettings } from '../../src/download/core/types';
import { REDACTED, redactArgs } from '../../src/download/core/redact';

const URL = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';
const DIR = '/Users/nguyenle/Downloads';
const FFMPEG = '/Applications/Retouch Engine.app/Contents/MacOS/ffmpeg';

const failures: string[] = [];
let checks = 0;

function check(label: string, ok: boolean, detail: string): void {
  checks += 1;
  console.log(`  ${ok ? '✓' : '✗'} ${label}${ok ? '' : ` — ${detail}`}`);
  if (!ok) failures.push(`${label}: ${detail}`);
}

function same(label: string, actual: readonly string[], expected: readonly string[]): void {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  check(label, a === e, `\n      nhận  ${a}\n      mong  ${e}`);
}

const settings = (patch: Partial<DownloadSettings> = {}): DownloadSettings => ({
  ...DEFAULT_SETTINGS,
  outputDir: DIR,
  ...patch,
});

/** Phần đầu chung của mọi lệnh tải trong file này. */
const HEAD = [...ALWAYS_ARGS, '--ffmpeg-location', FFMPEG];

/* Bộ chọn định dạng + xếp hạng cho macOS (18/08) — loại VP8/VP9 vì QuickTime không giải mã được,
   giữ av01 vì macOS mở được. Khai một chỗ để mọi bảng kỳ vọng dưới đây không lệch nhau. */
const SORT = ['-S', 'res,vcodec:h264,acodec:aac'];
/* `h` là CHUỖI chứ không phải số: `DownloadSettings.quality` là union chuỗi ('1080' | '720' |
   '480' | 'best' | 'audio'), và chính giá trị ấy được truyền thẳng vào đây. Khai `number` là
   sai từ đầu — chỉ không ai thấy vì `scripts/` chưa nằm trong tsconfig cho tới 23/08. */
const VSEL = (h?: string) =>
  h === undefined
    ? 'bv*[vcodec!^=?vp]+ba/b[vcodec!^=?vp]/bv*+ba/b'
    : `bv*[height<=${h}][vcodec!^=?vp]+ba/b[height<=${h}][vcodec!^=?vp]/bv*[height<=${h}]+ba/b[height<=${h}]/b`;
/** Phần đuôi chung: thư mục, mẫu tên, URL. */
const tail = (template = FILENAME_TEMPLATE, dir: string | null = DIR) =>
  dir ? ['-P', dir, '-o', template, URL] : ['-o', template, URL];

/** Mọi bộ args sinh ra trong lượt chạy này, để phép bất biến ở cuối soi lại. */
const everyArgSet: string[][] = [];
function build(
  item: { url: string; formatId?: string; formats?: Array<{ formatId: string; ext: string; vcodec?: string; acodec?: string }> },
  s: DownloadSettings,
): string[] {
  // Truyền `formats` TƯỜNG MINH (kể cả khi là undefined): chữ ký buildDownloadArgs bắt buộc key
  // này từ 24/08 — chính vì call site thật (runItem) từng quên nó mà fix DL-03 chết im 3 ngày.
  const args = buildDownloadArgs(
    { url: item.url, formatId: item.formatId, formats: item.formats },
    s,
    { ffmpegPath: FFMPEG },
  );
  everyArgSet.push(args);
  return args;
}

console.log('\nNĂM MỨC CHẤT LƯỢNG');

same(
  'Tốt nhất',
  build({ url: URL }, settings({ quality: 'best' })),
  [...HEAD, '-f', VSEL(), ...SORT, '--merge-output-format', 'mp4', ...tail()],
);

/* Mức KHÁC «Tốt nhất» mang ` [1080p]` trong tên (DL-11, 22/08): tải 480p xem thử rồi chọn 1080p
   phải ra file THỨ HAI, không phải «đã có sẵn, bỏ qua». Đo thật 22/08: yt-dlp in
   «… (4K Remaster) [1080p].mp4»; format chỉ tiếng (không height) in tên KHÔNG có hậu tố. */
for (const height of ['1080', '720', '480'] as const) {
  same(
    `${height}p`,
    build({ url: URL }, settings({ quality: height })),
    [
      ...HEAD,
      '-f',
      VSEL(height),
      ...SORT,
      '--merge-output-format',
      'mp4',
      ...tail(FILENAME_TEMPLATE_WITH_HEIGHT),
    ],
  );
}

same(
  '480p + mã video: khổ đứng TRƯỚC [id]',
  build({ url: URL }, settings({ quality: '480', idInFileName: true })),
  [...HEAD, '-f', VSEL('480'), ...SORT, '--merge-output-format', 'mp4', ...tail(FILENAME_TEMPLATE_WITH_HEIGHT_AND_ID)],
);

check(
  'Hậu tố khổ có dấu cách NẰM TRONG phần thay thế — thiếu height không để lại dấu cách thừa',
  FILENAME_TEMPLATE_WITH_HEIGHT === '%(title).80s%(height& [{}p]|)s.%(ext)s',
  `mẫu hiện là ${FILENAME_TEMPLATE_WITH_HEIGHT}`,
);

console.log('\nCHỈ ÂM THANH — BA ĐỊNH DẠNG');

for (const format of ['mp3', 'm4a', 'wav'] as const) {
  same(
    `Chỉ âm thanh · ${format}`,
    build({ url: URL }, settings({ quality: 'audio', audioFormat: format })),
    [...HEAD, '-f', 'ba/b', '-x', '--audio-format', format, '--audio-quality', '0', ...tail()],
  );
}

check(
  'Chỉ âm thanh KHÔNG mang --merge-output-format',
  !build({ url: URL }, settings({ quality: 'audio' })).includes('--merge-output-format'),
  'ghép container mp4 cho một file mp3 là bảo ffmpeg làm một việc vô nghĩa',
);

console.log('\nPHỤ ĐỀ');

same(
  'Phụ đề BẬT, tự sinh TẮT',
  build({ url: URL }, settings({ subtitles: true })),
  [
    ...HEAD,
    '-f',
    VSEL(),
    ...SORT,
    '--merge-output-format',
    'mp4',
    '--write-subs',
    '--sub-langs',
    'vi,en,ko',
    '--convert-subs',
    'srt',
    ...tail(),
  ],
);

same(
  'Phụ đề BẬT, tự sinh BẬT, đổi ngôn ngữ',
  build({ url: URL }, settings({ subtitles: true, autoSubtitles: true, subtitleLangs: 'vi' })),
  [
    ...HEAD,
    '-f',
    VSEL(),
    ...SORT,
    '--merge-output-format',
    'mp4',
    '--write-subs',
    '--write-auto-subs',
    '--sub-langs',
    'vi',
    '--convert-subs',
    'srt',
    ...tail(),
  ],
);

check(
  'Phụ đề TẮT thì không có cờ phụ đề nào',
  !build({ url: URL }, settings({ subtitles: false, autoSubtitles: true })).some((a) =>
    a.startsWith('--write-subs') || a.startsWith('--write-auto-subs') || a === '--sub-langs',
  ),
  'công tắc con còn bật khi công tắc cha đã tắt',
);

check(
  'Phụ đề LUÔN là file rời, không bao giờ nhúng',
  !build({ url: URL }, settings({ subtitles: true })).includes('--embed-subs'),
  'team dựng cần .srt kéo thẳng vào Premiere',
);

console.log('\nẢNH BÌA');

same(
  'Ảnh bìa BẬT',
  build({ url: URL }, settings({ thumbnail: true })),
  [...HEAD, '-f', VSEL(), ...SORT, '--merge-output-format', 'mp4', '--write-thumbnail', '--convert-thumbnails', 'jpg', ...tail()],
);

check(
  'Ảnh bìa luôn đổi sang jpg (DL-10) — .webp của YouTube không vào được Lightroom',
  (() => {
    const a = build({ url: URL }, settings({ thumbnail: true }));
    return a[a.indexOf('--convert-thumbnails') + 1] === 'jpg';
  })(),
  'thiếu --convert-thumbnails jpg ngay sau --write-thumbnail',
);

check(
  'Ảnh bìa TẮT',
  !build({ url: URL }, settings({ thumbnail: false })).includes('--write-thumbnail'),
  'cờ ảnh bìa xuất hiện khi công tắc đang tắt',
);

console.log('\nMÃ VIDEO TRONG TÊN FILE');

same(
  'Không mã video',
  build({ url: URL }, settings({ idInFileName: false })),
  [...HEAD, '-f', VSEL(), ...SORT, '--merge-output-format', 'mp4', ...tail(FILENAME_TEMPLATE)],
);

same(
  'Có mã video',
  build({ url: URL }, settings({ idInFileName: true })),
  [...HEAD, '-f', VSEL(), ...SORT, '--merge-output-format', 'mp4', ...tail(FILENAME_TEMPLATE_WITH_ID)],
);

console.log('\nĐỊNH DẠNG CỤ THỂ VÀ THƯ MỤC');

/* Chọn tay một format: không có bảng probe kèm theo thì KHÔNG đoán gì — `-f <id>` trần. Tên file
   mang khổ (DL-11) vì người đã chỉ tay một dòng là người sẽ tải cùng video ở dòng khác. */
same(
  'Chọn tay một format_id thì nó thắng mức chất lượng chung',
  build({ url: URL, formatId: '137' }, settings({ quality: '480' })),
  [...HEAD, '-f', '137', '--merge-output-format', 'mp4', ...tail(FILENAME_TEMPLATE_WITH_HEIGHT)],
);

/* DL-03 (22/08): dòng chỉ-hình (acodec=none) → ghép tiếng. Đo thật: `-f 160` trần ra mp4 CÂM;
   `160+ba` lấy opus → macOS vẫn câm; `160+ba[ext=m4a]` ra h264 + aac, QuickTime mở được. */
const FORMATS = [
  { formatId: '313', ext: 'webm', vcodec: 'vp9', acodec: 'none' },
  { formatId: '22', ext: 'mp4', vcodec: 'avc1', acodec: 'mp4a' },
  { formatId: '140', ext: 'm4a', vcodec: 'none', acodec: 'mp4a' },
  { formatId: '99', ext: 'mp4' },
];
same(
  'Format CHỈ HÌNH → <id>+ba[ext=m4a]/<id>+ba/<id>',
  build({ url: URL, formatId: '313', formats: FORMATS }, settings()),
  [...HEAD, '-f', '313+ba[ext=m4a]/313+ba/313', '--merge-output-format', 'mp4', ...tail(FILENAME_TEMPLATE_WITH_HEIGHT)],
);
same(
  'Format TRỘN SẴN → -f <id> trần',
  build({ url: URL, formatId: '22', formats: FORMATS }, settings()),
  [...HEAD, '-f', '22', '--merge-output-format', 'mp4', ...tail(FILENAME_TEMPLATE_WITH_HEIGHT)],
);
same(
  'Format CHỈ TIẾNG → -f <id> trần, không ghép',
  build({ url: URL, formatId: '140', formats: FORMATS }, settings()),
  [...HEAD, '-f', '140', '--merge-output-format', 'mp4', ...tail(FILENAME_TEMPLATE_WITH_HEIGHT)],
);
same(
  'Format KHÔNG KHAI codec (Instagram) → coi là trộn sẵn, -f <id> trần',
  build({ url: URL, formatId: '99', formats: FORMATS }, settings()),
  [...HEAD, '-f', '99', '--merge-output-format', 'mp4', ...tail(FILENAME_TEMPLATE_WITH_HEIGHT)],
);

/* CHỐT CHỮ KÝ (24/08): quên `formats` phải là LỖI BIÊN DỊCH, không phải một selector trần chạy
   im. Đây đúng vụ đã xảy ra: runItem (useStore.ts) gọi thiếu formats suốt 21→24/08, DL-03 chết
   im vì `Pick` giữ dấu `?` của trường optional. Khối dưới KHÔNG chạy — nó tồn tại để `npm run
   typecheck` (chân đầu của check:download) đỏ ngay nếu ai nới chữ ký về dạng quên-được. */
{
  const _chotChuKy = (): void => {
    // @ts-expect-error — thiếu key `formats` phải bị tsc bác; nới chữ ký là dòng này thành lỗi «unused directive»
    void buildDownloadArgs({ url: URL, formatId: '313' }, settings(), { ffmpegPath: FFMPEG });
  };
  void _chotChuKy;
}

same(
  'Chưa có thư mục đích thì KHÔNG có cờ -P rỗng',
  build({ url: URL }, settings({ outputDir: '' })),
  [...HEAD, '-f', VSEL(), ...SORT, '--merge-output-format', 'mp4', ...tail(FILENAME_TEMPLATE, null)],
);

check(
  'Đường dẫn đi qua -P, KHÔNG BAO GIỜ nối vào -o',
  (() => {
    const args = build({ url: URL }, settings({ outputDir: '/Volumes/Ổ ngoài/Tải về' }));
    const o = args[args.indexOf('-o') + 1];
    return args[args.indexOf('-P') + 1] === '/Volumes/Ổ ngoài/Tải về' && !o.includes('/');
  })(),
  'mẫu tên file mang đường dẫn — một thư mục có dấu % sẽ thành cú pháp mẫu tên',
);

console.log('\nTHƯ MỤC TẠM CỦA RIÊNG MỤC — để huỷ giữa chừng không để lại rác');

same(
  'Có thư mục tạm thì thêm -P temp:',
  buildDownloadArgs(
    { url: URL, formats: undefined },
    settings(),
    { ffmpegPath: FFMPEG, tempDir: `${DIR}/.retouch-download-tmp/task-abc` },
  ),
  [
    ...HEAD,
    '-f',
    VSEL(),
    ...SORT,
    '--merge-output-format',
    'mp4',
    '-P',
    DIR,
    '-P',
    `temp:${DIR}/.retouch-download-tmp/task-abc`,
    '-o',
    FILENAME_TEMPLATE,
    URL,
  ],
);

check(
  'Không truyền thư mục tạm thì KHÔNG có cờ temp: rỗng',
  !build({ url: URL }, settings()).some((a) => a.startsWith('temp:')),
  'một cờ temp: trỏ vào chuỗi rỗng đẩy file dở về thư mục làm việc của tiến trình',
);

console.log('\nLỆNH PROBE');

same(
  'Probe · mức Tốt nhất',
  buildProbeArgs(URL, 'best', { ffmpegPath: FFMPEG }),
  [
    '--dump-single-json',
    '--no-playlist',
    // 22/08: KHÔNG còn cọc client (xem YOUTUBE_CLIENT_ARGS) và KHÔNG `--no-warnings` — cảnh báo
    // của yt-dlp phải lọt ra để app nói được «YouTube đang hạn chế client này».
    '--flat-playlist',
    '--no-colors',
    '--socket-timeout',
    '15',
    '--ffmpeg-location',
    FFMPEG,
    // DL-C14 (12/09): probe hỏi CỠ CỦA ĐÚNG CÁI SẮP TẢI, nên nó mang cùng `-f`/`-S` với lệnh tải.
    '-f',
    VSEL(),
    ...SORT,
    URL,
  ],
);

same(
  'Probe · mức Chỉ âm thanh — cùng `-f ba/b` với lệnh tải, và KHÔNG `-x` (probe không đổi mã gì)',
  buildProbeArgs(URL, 'audio', { ffmpegPath: FFMPEG }),
  ['--dump-single-json', '--no-playlist', '--flat-playlist', '--no-colors', '--socket-timeout', '15',
   '--ffmpeg-location', FFMPEG, '-f', 'ba/b', URL],
);

check(
  'Probe KHÔNG tải nội dung (không có --no-simulate)',
  !buildProbeArgs(URL, 'best').includes('--no-simulate'),
  'probe mà tải thật là mỗi lần dán link tốn một lượt tải',
);

check(
  'Probe KHÔNG mang -x / --audio-format (chúng là bước hậu kỳ của lệnh TẢI)',
  !buildProbeArgs(URL, 'audio').some((a) => a === '-x' || a === '--audio-format'),
  'probe mang -x là mỗi lần dán link gọi ffmpeg vô ích',
);

/* ══ BẤT BIẾN DL-C14 — LỆNH PROBE HỎI ĐÚNG CÁI LỆNH TẢI SẼ LẤY ═══════════════════════════════
   Cột dung lượng của dòng hàng đợi in con số `filesize_approx` của lượt probe. Probe không mang
   `-f` thì con số ấy là cỡ của định dạng yt-dlp TỰ chọn: đo 12/09 trên aqz-KE-bpKQ, màn hình in
   722 647 490 B cho mọi mức trong khi mức 480p tải 38 478 640 B (sai 18,8 lần) và mức Chỉ âm
   thanh tải 10 202 210 B (sai 70,8 lần). Phép dưới đây so LÁT `-f`/`-S` của hai lệnh, từng byte. */
{
  const latChon = (args: readonly string[]): string[] => {
    const ra: string[] = [];
    for (let i = 0; i < args.length; i += 1) {
      if (args[i] === '-f' || args[i] === '-S') ra.push(args[i], args[i + 1]);
    }
    return ra;
  };
  const MUC = ['best', '1080', '720', '480', 'audio'] as const;
  for (const quality of MUC) {
    const dl = build({ url: URL }, settings({ quality }));
    const probe = buildProbeArgs(URL, quality, { ffmpegPath: FFMPEG });
    same(`probe và tải cùng bộ chọn định dạng · ${quality}`, latChon(probe), latChon(dl));
  }
  check(
    `Mẫu số khác 0 (${MUC.length} mức)`,
    MUC.length === 5,
    'thiếu mức nào là bất biến trên bỏ sót đúng mức ấy',
  );
}

console.log('\nCOOKIE TRÌNH DUYỆT (DL-09) — mặc định TẮT, và «tắt» phải là KHÔNG CÓ CỜ');

/* Phép thử đắt nhất của nhóm này là phép ĐẦU TIÊN: công tắc tắt thì argv phải giống hệt bản chưa
   có tính năng, từng byte. Một tính năng mặc-định-tắt mà vẫn để lại dấu vết trong lệnh là một
   tính năng đã bật với mọi người dùng chưa từng nghe nói đến nó. */
same(
  'TẮT (mặc định) → argv không đổi một byte so với trước khi có tính năng',
  build({ url: URL }, settings()),
  [...HEAD, '-f', VSEL(), ...SORT, '--merge-output-format', 'mp4', ...tail()],
);

check(
  'TẮT → không có cờ --cookies-from-browser ở bất kỳ đâu',
  !build({ url: URL }, settings({ cookieBrowser: 'off' })).includes('--cookies-from-browser'),
  'công tắc tắt mà vẫn truyền cờ — app đang cầm cookie của người chưa cho phép',
);

/* Ba trình duyệt, cùng một chỗ đứng trong lệnh: NGAY SAU `--ffmpeg-location`, TRƯỚC nhóm định
   dạng. Chốt vị trí bằng phép so từng phần tử chứ không bằng `includes`, vì cả file này tồn tại
   để trả lời câu «bộ args nào đã được đo» — một cờ đúng nghĩa mà đứng chỗ khác vẫn là một bộ chưa
   ai chạy thử. */
for (const browser of ['safari', 'chrome', 'firefox'] as const) {
  same(
    `BẬT · ${browser} → --cookies-from-browser ${browser} ngay sau --ffmpeg-location`,
    build({ url: URL }, settings({ cookieBrowser: browser })),
    [
      ...HEAD,
      '--cookies-from-browser',
      browser,
      '-f',
      VSEL(),
      ...SORT,
      '--merge-output-format',
      'mp4',
      ...tail(),
    ],
  );
}

check(
  'Giá trị truyền đi là TÊN TRÌNH DUYỆT CHỮ THƯỜNG, không bao giờ là chuỗi «off»',
  (() => {
    for (const b of ['off', 'safari', 'chrome', 'firefox'] as const) {
      const args = build({ url: URL }, settings({ cookieBrowser: b }));
      const i = args.indexOf('--cookies-from-browser');
      if (b === 'off') {
        if (i !== -1) return false;
        continue;
      }
      if (args[i + 1] !== b || args[i + 1] !== args[i + 1].toLowerCase()) return false;
    }
    return true;
  })(),
  '`--cookies-from-browser off` không phải trình duyệt nào — yt-dlp báo «unsupported browser» ở MỌI link',
);

check(
  'Chỉ truyền TÊN TRÌNH DUYỆT TRẦN — không hồ sơ, không keyring, không container',
  (() => {
    const args = build({ url: URL }, settings({ cookieBrowser: 'chrome' }));
    const v = args[args.indexOf('--cookies-from-browser') + 1];
    return !/[+:]/.test(v);
  })(),
  'cú pháp BROWSER[+KEYRING][:PROFILE][::CONTAINER] mở ra một ô gõ tự do app không kiểm được',
);

console.log('\nCOOKIE — LỆNH PROBE PHẢI MANG CÙNG CÔNG TẮC VỚI LỆNH TẢI');

same(
  'Probe KHÔNG cookie (mặc định) → không một cờ cookie nào',
  buildProbeArgs(URL, 'best', { ffmpegPath: FFMPEG }),
  ['--dump-single-json', '--no-playlist', '--flat-playlist', '--no-colors', '--socket-timeout', '15',
   '--ffmpeg-location', FFMPEG, '-f', VSEL(), ...SORT, URL],
);

same(
  'Probe CÓ cookie → cờ đứng TRƯỚC bộ chọn định dạng, vẫn trước URL',
  buildProbeArgs(URL, 'best', { ffmpegPath: FFMPEG }, 'safari'),
  ['--dump-single-json', '--no-playlist', '--flat-playlist', '--no-colors', '--socket-timeout', '15',
   '--ffmpeg-location', FFMPEG, '--cookies-from-browser', 'safari', '-f', VSEL(), ...SORT, URL],
);

/* BẤT BIẾN «CÙNG TÀI KHOẢN» — anh em sinh đôi của bất biến «cùng client YouTube» ở cuối file, và
   hỏng theo đúng một kiểu: probe dựng BẢNG FORMAT người dùng chỉ tay vào, lệnh tải thì tải theo
   `formatId` họ chỉ. Hai lệnh nhìn hai tài khoản khác nhau = hai bảng format khác nhau = một
   `-f 313` không tồn tại ở phía bên kia, báo «Requested format is not available» cho một link
   hoàn toàn lành. */
for (const browser of ['off', 'safari', 'chrome', 'firefox'] as const) {
  const dl = build({ url: URL }, settings({ cookieBrowser: browser }));
  const probe = buildProbeArgs(URL, 'best', { ffmpegPath: FFMPEG }, browser);
  const cookieOf = (args: readonly string[]) =>
    args.filter((a, i) => a === '--cookies-from-browser' || args[i - 1] === '--cookies-from-browser');
  same(`tải và đọc link mang CÙNG cờ cookie · ${browser}`, cookieOf(dl), cookieOf(probe));
}

console.log('\nBẤT BIẾN — --no-playlist TRONG MỌI BỘ ARGS, KHÔNG TRỪ CA NÀO');

/* Đây là phép thử quan trọng nhất của bản này. Nó soi `everyArgSet` — danh sách các bộ args THẬT
   vừa sinh ra ở trên — chứ không soi một bảng viết tay thứ hai, nên thêm một ca mới ở trên là tự
   động được phủ. Thiếu cờ này thì một link YouTube kèm `&list=` sẽ kéo về hai trăm video. */
check(
  `Mẫu số khác 0 (${everyArgSet.length} bộ args)`,
  everyArgSet.length >= 15,
  `chỉ sinh được ${everyArgSet.length} bộ — phép bất biến dưới đây gần như không kiểm gì`,
);

const missing = everyArgSet.filter((args) => !args.includes('--no-playlist'));
check(
  '--no-playlist có mặt trong mọi bộ args TẢI',
  missing.length === 0,
  `${missing.length} bộ thiếu cờ, ví dụ: ${JSON.stringify(missing[0] ?? [])}`,
);

check(
  '--no-playlist có mặt trong lệnh PROBE',
  buildProbeArgs(URL, 'best').includes('--no-playlist'),
  'probe không mang cờ thì một link kèm &list= trả về metadata của cả playlist',
);

check(
  '--no-overwrites có mặt trong mọi bộ args TẢI',
  everyArgSet.every((args) => args.includes('--no-overwrites')),
  'thiếu là app đè lên file người dùng đã có',
);

/* BẤT BIẾN NÀY ĐƯỢC NỚI CÓ CHỦ Ý 18/08 — đọc trước khi siết lại.
   Bản đầu cấm SẠCH mọi dấu vết playlist, kể cả `--playlist-items`. Nhưng chính `--playlist-items 1`
   mới là thứ THI HÀNH luật «một dòng = một video»: một bài báo có video nhúng làm extractor
   `Generic` trả về 6 mục và app tải cả 6. Nên nay: cho phép ĐÚNG cặp `--playlist-items 1`, và
   tiếp tục cấm mọi thứ ngụ ý tải NHIỀU mục (`-I`, khoảng như `1:5`, `%(playlist_index)s` trong
   khuôn tên, `--sleep-requests` — cờ chỉ có nghĩa khi duyệt hàng loạt). */
check(
  'Chỉ được phép --playlist-items 1; cấm -I / khoảng / %(playlist_index)s / --sleep-requests',
  everyArgSet.every((args) => {
    const i = args.indexOf('--playlist-items');
    const chiMotMuc = i === -1 || args[i + 1] === '1';
    return (
      chiMotMuc &&
      !args.includes('-I') &&
      !args.includes('--sleep-requests') &&
      !args.some((a) => a.includes('playlist_index'))
    );
  }),
  'app này tải ĐÚNG MỘT video mỗi dòng — mọi dấu vết của việc duyệt hàng loạt phải sạch',
);

check(
  'Mọi bộ args TẢI đều có --playlist-items 1',
  everyArgSet.every((args) => {
    const i = args.indexOf('--playlist-items');
    return i >= 0 && args[i + 1] === '1';
  }),
  'thiếu cờ là một trang nhiều media nhúng đẻ ra nhiều file cho một dòng hàng đợi',
);

check(
  'Không bộ args nào rò một GIÁ TRỊ cookie ngoài đúng bốn tên đã khai',
  everyArgSet.every((args) => {
    const i = args.indexOf('--cookies-from-browser');
    return i === -1 || ['safari', 'chrome', 'firefox'].includes(args[i + 1]);
  }),
  'một giá trị lạ đi vào cờ này là một chuỗi do người dùng gõ đi thẳng vào dòng lệnh',
);

/* Bộ CHE dùng chung với `core/redact.ts` — phép thử đầy đủ nằm ở `check:download:core`; ở đây
   kiểm đúng một điều mà chỉ file này chứng minh được: hàm che ăn được ARGV THẬT vừa sinh ra, chứ
   không chỉ ăn được một mảng viết tay trong test. */
{
  const withCookie = build({ url: URL }, settings({ cookieBrowser: 'safari' }));
  const masked = redactArgs(withCookie);
  check(
    'redactArgs che GIÁ TRỊ cookie trên một bộ argv THẬT, và không làm hỏng bộ gốc',
    masked[masked.indexOf('--cookies-from-browser') + 1] === REDACTED &&
      withCookie[withCookie.indexOf('--cookies-from-browser') + 1] === 'safari' &&
      masked.length === withCookie.length,
    `che ra: ${JSON.stringify(masked.slice(masked.indexOf('--cookies-from-browser'), masked.indexOf('--cookies-from-browser') + 2))}`,
  );
}

console.log('\nĐỐI CHỨNG ÂM — bộ so sánh phải có răng');

{
  const before = failures.length;
  const quiet = console.log;
  console.log = () => {};
  same('(cố tình lệch)', ['--a'], ['--b']);
  console.log = quiet;
  const caught = failures.length === before + 1;
  if (caught) failures.pop();
  checks -= 1;
  check(
    'Một phép so lệch phải bị bắt',
    caught,
    'bộ so sánh cho qua một cặp khác nhau — mọi phép thử ở trên đều vô nghĩa',
  );
}

/* ── BẤT BIẾN THỨ HAI: CLIENT YOUTUBE — TẢI và PROBE nhìn CÙNG một client (18/08, đổi 22/08) ──
   18/08 ép `mweb` vì client mặc định 403; 22/08 `mweb` chỉ còn 360p (GVS PO Token) còn mặc định
   của yt-dlp 2026.08.19 tải được 1080p thật — cọc bỏ, `YOUTUBE_CLIENT_ARGS` rỗng. Bất biến còn
   lại: CẢ HAI lệnh phải mang ĐÚNG cùng một bộ cờ client — bảng format người dùng thấy và file họ
   nhận phải đến từ một client. Và probe KHÔNG được nuốt cảnh báo nữa (DL-01). */
{
  const dl = build({ url: URL }, settings());
  const probe = buildProbeArgs(URL, 'best', { ffmpegPath: FFMPEG });
  const clientOf = (args: readonly string[]) =>
    args.filter((a, i) => a === '--extractor-args' || args[i - 1] === '--extractor-args');
  check(
    'tải và đọc link mang CÙNG bộ cờ client YouTube',
    JSON.stringify(clientOf(dl)) === JSON.stringify(clientOf(probe)) &&
      JSON.stringify(clientOf(dl)) === JSON.stringify([...YOUTUBE_CLIENT_ARGS]),
    `tải: ${clientOf(dl).join(' ')} · probe: ${clientOf(probe).join(' ')}`,
  );
  check(
    'KHÔNG còn cọc player_client=mweb ở bất kỳ lệnh nào (22/08: mweb = 360p)',
    !dl.some((a) => a.includes('player_client=mweb')) && !probe.some((a) => a.includes('player_client=mweb')),
    'cọc mweb quay lại — đọc lại ghi chú YOUTUBE_CLIENT_ARGS trước',
  );
  check(
    'Probe KHÔNG mang --no-warnings — cảnh báo của yt-dlp phải lọt ra dòng hàng đợi',
    !probe.includes('--no-warnings'),
    'cảnh báo bị nuốt là DL-01 sống âm thầm lần nữa',
  );
}


console.log(
  `\n${failures.length === 0 ? '✓ ĐẠT' : '✗ TRƯỢT'} — ${checks - failures.length}/${checks} phép thử\n`,
);
if (failures.length > 0) {
  for (const line of failures) console.error(`  ✗ ${line}`);
  process.exit(1);
}

