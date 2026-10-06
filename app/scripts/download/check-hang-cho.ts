/**
 * GATE HÀNG CHỜ DOWNLOAD — CA BIÊN (mũi A, 26/08).
 *
 * VÌ SAO PHẢI CÓ. `check:download:core` đã canh rất kỹ các HÀM THUẦN (tách link, câu lỗi, che bí
 * mật, máy trạng thái tự-thử-lại) — 156 phép. Nhưng thứ chưa ai canh là **CÁI BƠM**: hai vòng
 * điều phối `probePump`/`downloadPump` trong `store/useStore.ts`, nơi trần 3 làn probe và 3 làn
 * tải được giữ, nơi một mục chết phải rời làn cho mục sau, và nơi lệnh Dừng phải với tới mọi
 * thứ đang chạy. Chú thích trong chính file ấy kể ba race đã bị soi ra bằng mắt (vượt trần 3,
 * tải ma, chạy đúp) — bằng mắt, tức là lần sau không có gì bắt lại.
 *
 * CÁCH LÀM: KHÔNG mock module. Cắt đúng cái cửa mà `@tauri-apps/api/core` đi qua —
 * `window.__TAURI_INTERNALS__.invoke` — nên toàn bộ đường dây của app (store → engine/native.ts →
 * invoke) chạy THẬT tới sát mép IPC, chỉ có yt-dlp là giả. Cùng khuôn `scripts/shell/verify-shell.ts`.
 *
 * NĂM CA ĐẠI CA ĐẶT HÀNG, mỗi ca một mục:
 *   A · 20 link dán một lúc     — trần 3 làn probe và 3 làn tải KHÔNG được vượt, và cả 20 phải xong
 *   B · link chết               — mục lỗi có câu tiếng người, và KHÔNG chặn 19 mục còn lại
 *   C · mạng rớt giữa chừng     — lỗi thoáng qua tự thử lại đúng cửa `ready`, không kẹt «ĐANG CHỜ»
 *   D · ổ đầy / thư mục biến mất — câu đúng bệnh, thư mục tự lùi về mặc định, lô chạy tiếp
 *   E · Dừng tất cả giữa lô     — không mục nào sống sót, cờ lô hạ, hàng chờ rỗng
 *
 * CA F THÊM 29/08 — COOKIE HỎNG KHÔNG ĐƯỢC GIẾT LƯỢT TẢI. Bản 3.7 trên máy Đại ca: cài đặt cookie
 * trỏ Firefox (giá trị còn lại từ một phiên cũ), máy không cài Firefox, yt-dlp chết ở bước đọc
 * cookie TRƯỚC khi chạm tới video → cả hai mục FAILED, hàng đợi 0/2, dù hai link đều công khai.
 * Ca F diễn lại đúng cái đó bằng một yt-dlp giả biết nhìn `--cookies-from-browser` trong args.
 *
 * Chạy: npx tsx scripts/download/check-hang-cho.ts   (nằm trong npm run check:download)
 */

import { JSDOM } from 'jsdom';

/* Cửa IPC phải có mặt TRƯỚC khi nạp store: `native.isTauri()` đọc `window.__TAURI_INTERNALS__`,
   và `initNative` chỉ chạy một lần. */
const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/' });
const g: any = globalThis;
g.window = dom.window;
g.document = dom.window.document;
Object.defineProperty(g, 'navigator', { value: dom.window.navigator, configurable: true });
g.localStorage = dom.window.localStorage;
if (!g.crypto?.randomUUID) g.crypto = { randomUUID: () => `id-${Math.random().toString(36).slice(2)}` };

const failures: string[] = [];
let checks = 0;
const check = (label: string, ok: boolean, detail = '') => {
  checks += 1;
  console.log(`  ${ok ? '✓' : '✗'} ${label}${ok ? '' : ` — ${detail}`}`);
  if (!ok) failures.push(label);
};

/* ══════════════════════════════════════════════════════════════════════════════════════════
   YT-DLP GIẢ — một bàn điều khiển cho cả năm mục
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/** Kịch bản của MỘT link, tra theo url. Thiếu khoá = link ngoan. */
interface KichBan {
  probeNem?: string;
  /** CA F: lượt chạy nào MANG `--cookies-from-browser` thì hỏng với dòng này — probe lẫn tải. Lượt
   *  không mang cookie chạy bình thường. Đúng cách yt-dlp thật cư xử khi trình duyệt không có. */
  cookieHong?: string;
  /** `runDownload` trả `success:false` với dòng lỗi này (yt-dlp thoát khác 0). */
  taiHong?: string;
  /** `runDownload` REJECT — cửa khác hẳn: mất mạng, không spawn được. */
  taiNem?: string;
  /** CA G: lượt tải TREO cho tới khi gate tự tay thả — để dàn được thứ tự callback. */
  taiTreo?: boolean;
}
const kichBan = new Map<string, KichBan>();

/** Trần thật sự chạm tới — con số duy nhất chứng minh cái bơm giữ làn. */
const dinh = { probe: 0, tai: 0 };
let dangProbe = 0;
let dangTai = 0;
/** Thư mục ghi được không — mục D lật cờ này. */
let thuMucGhiDuoc: 'ok' | 'missing' | 'denied' | 'readonly' | 'full' = 'ok';
let thuMucMacDinh: string | null = '/Users/x/Downloads';
/** Các task đã bị `cancel_download` gọi tới — mục E soi. */
const daHuy: string[] = [];
/** CA F đếm TỪNG LƯỢT SPAWN, tách theo có/không cookie — «tải được rồi» chưa đủ, còn phải chứng
 *  minh app chỉ thử lại ĐÚNG MỘT LẦN và lượt thử lại ấy thật sự đã bỏ cờ cookie đi. */
const dem = { probeCookie: 0, probeKhong: 0, taiCookie: 0, taiKhong: 0 };

/* CA G — SỔ CỦA TỪNG LƯỢT SPAWN. `taskId` mà app gửi xuống chính là danh tính của lượt; gate giữ
   cần gạt để thả từng lượt đúng thứ tự mình muốn, và ghi lại thư mục tạm mỗi lượt xin. */
const luotTreo: { taskId: string; tempDir: string; args: unknown; tha: (kq: unknown) => void }[] = [];
const donTempDir: string[] = [];

/** Nhường một vòng cho microtask + timer 0 ms trôi hết. */
const nhip = (lan = 3) =>
  new Promise<void>((r) => {
    let con = lan;
    const buoc = () => (con-- > 0 ? setTimeout(buoc, 0) : r());
    buoc();
  });

/** Lượt chạy này có mang cookie không — đọc THẲNG từ args, đúng thứ Rust sẽ đưa cho yt-dlp. */
function coCookie(args: unknown): boolean {
  const mang = Array.isArray(args) ? (args as string[]) : [];
  return mang.includes('--cookies-from-browser');
}

function urlTuArgs(args: unknown): string {
  const mang = Array.isArray(args) ? (args as string[]) : [];
  return mang.find((a) => typeof a === 'string' && a.startsWith('http')) ?? '';
}

g.window.__TAURI_INTERNALS__ = {
  invoke: async (cmd: string, arg: any) => {
    switch (cmd) {
      case 'ytdlp_status':
        return { ok: true, path: '/x/yt-dlp', version: '2026.08.01', ageDays: 1, stale: false, hasJsRuntime: true };
      case 'ffmpeg_location':
        return '/x/ffmpeg';
      case 'default_download_dir':
        return thuMucMacDinh;
      case 'dir_is_writable':
        return thuMucGhiDuoc;
      case 'cleanup_temp':
        donTempDir.push(String(arg?.dir ?? arg?.tempDir ?? ''));
        return null;
      case 'cancel_download':
        daHuy.push(String(arg?.taskId));
        return null;

      case 'probe_url': {
        const url = urlTuArgs(arg?.args);
        if (coCookie(arg?.args)) dem.probeCookie += 1; else dem.probeKhong += 1;
        dangProbe += 1;
        dinh.probe = Math.max(dinh.probe, dangProbe);
        try {
          await nhip(1);
          const kb = kichBan.get(url);
          if (kb?.probeNem) throw new Error(kb.probeNem);
          if (kb?.cookieHong && coCookie(arg?.args)) throw new Error(kb.cookieHong);
          return {
            isPlaylist: false,
            extractorKey: 'Youtube',
            title: `phim ${url.slice(-2)}`,
            durationSec: 30,
            uploader: 'ai do',
            thumbnailUrl: null,
            estimatedBytes: 1_000_000,
            formats: [{ formatId: '22', ext: 'mp4', height: 720, vcodec: 'h264', acodec: 'aac' }],
            warnings: [],
          };
        } finally {
          dangProbe -= 1;
        }
      }

      case 'run_download': {
        const url = urlTuArgs(arg?.args);
        if (coCookie(arg?.args)) dem.taiCookie += 1; else dem.taiKhong += 1;
        dangTai += 1;
        dinh.tai = Math.max(dinh.tai, dangTai);
        try {
          await nhip(1);
          const kb = kichBan.get(url);
          if (kb?.taiTreo) {
            return await new Promise((tha) => {
              luotTreo.push({ taskId: String(arg?.taskId), tempDir: String(arg?.tempDir ?? ''), args: arg?.args, tha });
            });
          }
          if (kb?.taiNem) throw new Error(kb.taiNem);
          if (kb?.cookieHong && coCookie(arg?.args)) {
            return { success: false, outputPath: null, skippedExisting: false, errorLine: kb.cookieHong, logTail: [kb.cookieHong] };
          }
          if (kb?.taiHong) {
            return { success: false, outputPath: null, skippedExisting: false, errorLine: kb.taiHong, logTail: [kb.taiHong] };
          }
          return {
            success: true,
            outputPath: `/Users/x/Downloads/${url.slice(-2)}.mp4`,
            skippedExisting: false,
            errorLine: null,
            logTail: ['[download] 100%'],
          };
        } finally {
          dangTai -= 1;
        }
      }

      /* Lịch sử tải ghi ra đĩa qua plugin-fs; gate không cần nó, và trả rỗng để `recordDownload`
         không ném ra một unhandled rejection giữa bảng kết quả. */
      default:
        return null;
    }
  },
  transformCallback: (cb: unknown) => cb,
};

/* ══════════════════════════════════════════════════════════════════════════════════════════ */

/** Một dòng lỗi cookie THÔ (không phải câu đã dịch) cho ca F-4. */
const COOKIES_UNREADABLE_RAW = 'ERROR: unable to load cookies from chrome: database is locked';

async function main() {
  console.log('\n═══ HÀNG CHỜ DOWNLOAD: 20 link · link chết · mạng rớt · ổ đầy · Dừng giữa lô · tải lại (DL-02)\n');

  const { useStore } = await import('../../src/download/store/useStore');
  const { MAX_CONCURRENT_DOWNLOADS } = await import('../../src/download/core/types');
  const { isDownloadQueueRunning } = await import('../../src/download/services/queueRunState');
  const { COOKIES_UNREADABLE, NEEDS_SIGN_IN_COOKIES_ON, OUTPUT_DIR_GONE, OUTPUT_DIR_READONLY, OUTPUT_DIR_FULL } =
    await import('../../src/download/core/explainError');
  const S = () => useStore.getState();

  /** Đợi tới khi mọi mục đã ngã ngũ (hoặc hết kiên nhẫn) — không `sleep` mù. */
  const choNgaNgu = async (soVong = 400) => {
    for (let i = 0; i < soVong; i += 1) {
      const con = S().items.some(
        (x) => x.state === 'queued' || x.state === 'probing' || x.state === 'downloading' || x.state === 'merging',
      );
      if (!con && S().waitingIds.length === 0) return;
      await nhip(1);
    }
  };

  const donBan = () => {
    useStore.setState({ items: [], waitingIds: [], batchArmed: false, selectedId: null });
    kichBan.clear();
    daHuy.length = 0;
    luotTreo.length = 0;
    donTempDir.length = 0;
    dinh.probe = 0;
    dinh.tai = 0;
    thuMucGhiDuoc = 'ok';
    dem.probeCookie = 0;
    dem.probeKhong = 0;
    dem.taiCookie = 0;
    dem.taiKhong = 0;
    // Cookie là thiết lập CHUNG và nó sống qua các mục — không hạ về `off` là ca sau thừa hưởng
    // cookie của ca trước và mọi con số ở dưới nói dối.
    useStore.setState({ cookieUnreadable: null });
    S().setSettings({ cookieBrowser: 'off' });
  };

  S().setSettings({ outputDir: '/Users/x/Videos' });

  // ── A · HAI MƯƠI LINK DÁN MỘT LÚC ───────────────────────────────────────────────────────
  console.log('─── A. 20 link dán một lúc');
  donBan();
  const links = Array.from({ length: 20 }, (_, i) => `https://youtu.be/v${String(i).padStart(2, '0')}`);
  const them = S().addUrls(links.join('\n'));
  check('nhận đủ 20 link, 0 trùng', them.added === 20 && them.duplicates === 0, JSON.stringify(them));
  await choNgaNgu();
  check('cả 20 probe xong ⇒ ready', S().items.filter((i) => i.state === 'ready').length === 20,
    JSON.stringify(S().items.map((i) => i.state)));
  check('trần 3 làn PROBE không bị vượt', dinh.probe <= 3, `đỉnh ${dinh.probe}`);

  dinh.tai = 0;
  S().startAll();
  check('đang tải ⇒ isDownloadQueueRunning() = true (vỏ app chặn đổi workspace)', isDownloadQueueRunning());
  await choNgaNgu();
  check('cả 20 tải xong ⇒ done', S().items.filter((i) => i.state === 'done').length === 20,
    JSON.stringify(S().items.map((i) => i.state)));
  check(
    `trần ${MAX_CONCURRENT_DOWNLOADS} làn TẢI không bị vượt`,
    dinh.tai <= MAX_CONCURRENT_DOWNLOADS,
    `đỉnh ${dinh.tai}`,
  );
  check('làn tải thật sự được dùng hết (không phải chạy tuần tự một mình)', dinh.tai === MAX_CONCURRENT_DOWNLOADS, `đỉnh ${dinh.tai}`);
  check('lô cạn ⇒ cờ batchArmed TỰ HẠ', S().batchArmed === false);
  check('hết việc ⇒ isDownloadQueueRunning() = false', isDownloadQueueRunning() === false);

  // ── B · LINK CHẾT GIỮA LÔ ────────────────────────────────────────────────────────────────
  console.log('\n─── B. một link chết giữa 20 link');
  donBan();
  kichBan.set('https://youtu.be/v07', { probeNem: 'ERROR: Video unavailable' });
  kichBan.set('https://youtu.be/v13', { taiHong: 'ERROR: HTTP Error 403: Forbidden' });
  S().addUrls(links.join('\n'));
  await choNgaNgu();
  const chet = S().items.find((i) => i.url.endsWith('v07'))!;
  check('link chết ở PROBE ⇒ failed', chet.state === 'failed', chet.state);
  check(
    'câu lỗi là tiếng người, không phải dòng thô của yt-dlp',
    typeof chet.error === 'string' && chet.error.length > 0 && !chet.error.includes('ERROR:'),
    JSON.stringify(chet.error),
  );
  check('log thô vẫn giữ để bấm «Xem log»', (chet.logTail ?? []).some((l) => l.includes('Video unavailable')));
  check('19 link còn lại vẫn ready — một link chết KHÔNG chặn lô',
    S().items.filter((i) => i.state === 'ready').length === 19,
    `${S().items.filter((i) => i.state === 'ready').length}`);

  S().startAll();
  await choNgaNgu();
  const c403 = S().items.find((i) => i.url.endsWith('v13'))!;
  check('link 403 ⇒ failed với câu chỉ đúng đường (nhắc cập nhật yt-dlp)',
    c403.state === 'failed' && /403/.test(c403.error ?? ''), JSON.stringify(c403.error));
  check('18 link ngoan vẫn done', S().items.filter((i) => i.state === 'done').length === 18,
    `${S().items.filter((i) => i.state === 'done').length}`);
  check('mục failed KHÔNG giữ lô mở mãi (batchArmed đã hạ)', S().batchArmed === false);

  // ── C · MẠNG RỚT GIỮA CHỪNG ──────────────────────────────────────────────────────────────
  console.log('\n─── C. mạng rớt giữa chừng (lỗi thoáng qua ⇒ tự thử lại)');
  donBan();
  /* «Unexpected response» là một trong ba mẫu mà `settleDownloadFailure` coi là THOÁNG QUA. Bẫy
     mà bản 20/08 dính: mục về `queued` (cửa của làn PROBE) thay vì `ready` (cửa của làn TẢI) và
     kẹt chip «ĐANG CHỜ» vô hạn — mục này canh đúng chỗ ấy. */
  kichBan.set('https://youtu.be/v00', { taiHong: 'ERROR: Unexpected response from server' });
  S().addUrls('https://youtu.be/v00');
  await choNgaNgu();
  const { settleDownloadFailure } = await import('../../src/download/store/useStore');
  const idRot = S().items[0].id;
  S().startAll();
  await nhip(6);
  // Không đợi RETRY_DELAY_MS thật (5 s) — gọi thẳng bộ kết sổ với giãn cách 0 ms, đúng cửa mà
  // `check-core.ts` vẫn dùng để diễn lại máy trạng thái này.
  settleDownloadFailure(idRot, 'ERROR: Unexpected response from server', ['tho'], 0);
  await nhip(4);
  const sauRot = S().items.find((i) => i.id === idRot)!;
  check(
    'mục nghỉ giữa hai lượt về đúng cửa `ready`/`downloading`/`done` — KHÔNG kẹt ở `queued`',
    sauRot.state !== 'queued',
    `state = ${sauRot.state}`,
  );
  await choNgaNgu();
  check('cuối cùng vẫn ngã ngũ, không treo', ['done', 'failed', 'ready'].includes(S().items[0].state), S().items[0].state);

  /* Nửa còn lại của «mạng rớt»: cửa REJECT, không phải cửa `success:false`. yt-dlp không chạy nổi
     (mất mạng ngay lúc spawn, tiến trình chết) thì `runDownload` NÉM — nhánh `catch` của `runItem`
     là đường hoàn toàn khác nhánh `settleDownloadFailure`, và nó cũng phải kết sổ tử tế chứ không
     để mục treo ở `downloading` mãi mãi. */
  donBan();
  kichBan.set('https://youtu.be/v03', { taiNem: 'Network is unreachable' });
  S().addUrls('https://youtu.be/v03');
  await choNgaNgu();
  S().startAll();
  await choNgaNgu();
  const nem = S().items[0];
  check('runDownload NÉM ⇒ mục kết sổ failed, không treo ở downloading', nem.state === 'failed', nem.state);
  check('có câu lỗi tiếng người kèm log thô', !!nem.error && (nem.logTail ?? []).some((l) => /unreachable/i.test(l)),
    JSON.stringify({ error: nem.error, logTail: nem.logTail }));
  check('cờ lô hạ, không kẹt «đang chạy»', S().batchArmed === false && isDownloadQueueRunning() === false);

  // ── D · Ổ ĐẦY / THƯ MỤC BIẾN MẤT ─────────────────────────────────────────────────────────
  console.log('\n─── D. ổ đầy · thư mục đích biến mất giữa chừng');
  donBan();
  kichBan.set('https://youtu.be/v01', { taiHong: 'ERROR: unable to write data: No space left on device' });
  S().addUrls('https://youtu.be/v01');
  await choNgaNgu();
  S().startAll();
  await choNgaNgu();
  const day = S().items[0];
  check('ổ đầy ⇒ failed', day.state === 'failed', day.state);
  check('câu lỗi nói ĐÚNG bệnh «đĩa đầy»', /full|đầy/i.test(day.error ?? ''), JSON.stringify(day.error));

  donBan();
  S().setSettings({ outputDir: '/Volumes/OCoNgoai/clip' });
  S().addUrls('https://youtu.be/v02');
  await choNgaNgu();
  thuMucGhiDuoc = 'missing'; // rút ổ ngoài ngay trước khi bấm Tải
  S().startAll();
  await choNgaNgu();
  const mat = S().items[0];
  check('thư mục biến mất ⇒ failed với câu OUTPUT_DIR_GONE', mat.state === 'failed' && mat.error === OUTPUT_DIR_GONE,
    JSON.stringify(mat.error));
  check('thiết lập tự lùi về thư mục mặc định — mục sau không lỗi y hệt',
    S().settings.outputDir === thuMucMacDinh, S().settings.outputDir);
  check('bản chụp thiết lập của mục lỗi được trả về null (không nói dối về lượt sau)', mat.settings === null);
  /* 17/09 — probe ghi phân loại BỆNH (Rust `phan_loai_loi_ghi`): ổ CHỈ ĐỌC (DMG đang mount, thẻ
     khoá) và ổ ĐẦY là hai câu khác nhau, và chỉ «biến mất»/«chỉ đọc» mới đáng tự lùi về thư mục
     mặc định — ổ đầy hay bị cấm ghi thì lùi cũng chẳng giúp gì (mặc định có thể chính là ổ ấy). */
  donBan();
  S().setSettings({ outputDir: '/Volumes/SKY Engine 1.7/clip' });
  S().addUrls('https://youtu.be/v04');
  await choNgaNgu();
  thuMucGhiDuoc = 'readonly';
  S().startAll();
  await choNgaNgu();
  const chiDoc = S().items[0];
  check('ổ chỉ đọc ⇒ failed với câu OUTPUT_DIR_READONLY (không phải «biến mất»)',
    chiDoc.state === 'failed' && chiDoc.error === OUTPUT_DIR_READONLY, JSON.stringify(chiDoc.error));
  check('chỉ đọc: thiết lập tự lùi về thư mục mặc định', S().settings.outputDir === thuMucMacDinh, S().settings.outputDir);
  donBan();
  S().setSettings({ outputDir: '/Volumes/OCoNgoai/clip' });
  S().addUrls('https://youtu.be/v05');
  await choNgaNgu();
  thuMucGhiDuoc = 'full';
  S().startAll();
  await choNgaNgu();
  const oDay = S().items[0];
  check('ổ đầy (probe) ⇒ failed với câu OUTPUT_DIR_FULL', oDay.state === 'failed' && oDay.error === OUTPUT_DIR_FULL,
    JSON.stringify(oDay.error));
  check('ổ đầy: KHÔNG tự lùi thư mục (lùi không chữa được bệnh)', S().settings.outputDir === '/Volumes/OCoNgoai/clip',
    S().settings.outputDir);
  thuMucGhiDuoc = 'ok';
  S().setSettings({ outputDir: '/Users/x/Videos' });

  // ── E · DỪNG TẤT CẢ GIỮA LÔ ──────────────────────────────────────────────────────────────
  console.log('\n─── E. Dừng tất cả giữa lô');
  donBan();
  S().addUrls(links.join('\n'));
  await choNgaNgu();
  S().startAll();
  await nhip(2); // đủ để ba làn đầu vào `downloading`, phần còn lại đứng ở `waitingIds`
  /* GHI TÊN những mục ĐANG CHẠY tại đúng khoảnh khắc bấm Dừng. Không thể khẳng định «sau Dừng
     không mục nào done» một cách trần trụi: mục xong TRƯỚC cú bấm là done hợp lệ, và giây thứ
     mấy chúng xong thì tuỳ máy. Bất biến thật là hẹp hơn và đúng hơn — mục đang chạy LÚC ẤY
     không được lặng lẽ về đích sau lưng người vừa bấm Dừng. */
  const dangChayIds = S().items.filter((i) => i.state === 'downloading' || i.state === 'merging').map((i) => i.id);
  check('có mục đang chạy thật trước khi bấm Dừng', dangChayIds.length > 0, `${dangChayIds.length}`);
  const conChoTruocDung = S().waitingIds.length;
  S().stopAll();
  check('Dừng ⇒ cờ lô hạ ngay', S().batchArmed === false);
  check(`Dừng ⇒ hàng chờ rỗng ngay (${conChoTruocDung} mục đang đứng chờ bị rút, không mục nào lẻn vào làn sau)`,
    S().waitingIds.length === 0, `${S().waitingIds.length}`);
  check('Dừng ⇒ mọi mục đang chạy chuyển sang cancelled', S().items.every((i) => i.state !== 'downloading' && i.state !== 'merging'),
    JSON.stringify(S().items.map((i) => i.state)));
  await nhip(2); // `cancelDownload` là promise (dynamic import + invoke) — cho nó tới nơi rồi mới soi
  check('Dừng ⇒ lệnh giết đã tới Rust cho từng mục đang chạy', daHuy.length >= dangChayIds.length,
    `${daHuy.length} lệnh cho ${dangChayIds.length} mục`);
  await nhip(10);
  const songLai = S().items.filter((i) => dangChayIds.includes(i.id) && i.state !== 'cancelled');
  check('mục ĐANG CHẠY lúc bấm Dừng không được tự về đích sau đó',
    songLai.length === 0, JSON.stringify(songLai.map((i) => `${i.url.slice(-3)}=${i.state}`)));
  check('mục đang ĐỨNG CHỜ lúc bấm Dừng không tự khởi động sau đó',
    S().items.every((i) => i.state !== 'downloading' && i.state !== 'merging'),
    JSON.stringify(S().items.map((i) => i.state)));
  check('Dừng rồi ⇒ isDownloadQueueRunning() = false, vỏ app cho đổi workspace', isDownloadQueueRunning() === false);

  // ── F · COOKIE HỎNG: BỎ COOKIE, KHÔNG BỎ LƯỢT TẢI (29/08) ───────────────────────────────
  console.log('\n─── F. Cookie trỏ một trình duyệt đọc không được');
  {
    /* Chuỗi NGUYÊN VĂN yt-dlp 2026.08.19 in trên máy Đại ca — chép lại từ lần tái hiện, không
       viết lại cho gọn: gate này chỉ có giá trị khi nó ăn đúng thứ yt-dlp thật nhả ra. */
    const LOI_FIREFOX =
      `ERROR: could not find firefox cookies database in '/Users/nguyenle/Library/Application Support/Firefox/Profiles'`;

    // F-1 · CA CỦA ĐẠI CA: hai link công khai, cookie trỏ Firefox không có trên máy.
    donBan();
    S().setSettings({ cookieBrowser: 'firefox' });
    const a = 'https://youtu.be/ff01';
    const b = 'https://youtu.be/ff02';
    kichBan.set(a, { cookieHong: LOI_FIREFOX });
    kichBan.set(b, { cookieHong: LOI_FIREFOX });
    S().addUrls(`${a}\n${b}`);
    await choNgaNgu();
    check('probe KHÔNG chết vì cookie — cả hai mục ready', S().items.filter((i) => i.state === 'ready').length === 2,
      JSON.stringify(S().items.map((i) => `${i.state}:${i.error ?? ''}`)));
    check('probe đã thử cookie trước rồi mới bỏ (2 lượt có cookie + 2 lượt không, đúng 1 lần thử lại mỗi mục)',
      dem.probeCookie === 2 && dem.probeKhong === 2, JSON.stringify(dem));

    S().startAll();
    await choNgaNgu();
    check('CẢ HAI MỤC TẢI ĐƯỢC THẬT (bản 3.7: cả hai FAILED, hàng đợi 0/2)',
      S().items.filter((i) => i.state === 'done').length === 2,
      JSON.stringify(S().items.map((i) => `${i.state}:${i.error ?? ''}`)));
    check('lệnh tải cũng thử cookie đúng một lần rồi bỏ (2 có cookie + 2 không)',
      dem.taiCookie === 2 && dem.taiKhong === 2, JSON.stringify(dem));
    check('mỗi dòng mang dấu «đã rơi về» kèm TÊN trình duyệt — người dùng biết vì sao, không đoán',
      S().items.every((i) => i.cookieFallback === 'firefox'),
      JSON.stringify(S().items.map((i) => i.cookieFallback)));
    check('chip COOKIE trên dòng nói THẬT: bản chụp của lượt đã chạy là `off`, không phải FIREFOX',
      S().items.every((i) => i.settings?.cookieBrowser === 'off'),
      JSON.stringify(S().items.map((i) => i.settings?.cookieBrowser)));
    check('cụm cài đặt có bằng chứng để cảnh báo (`cookieUnreadable` = firefox)',
      S().cookieUnreadable === 'firefox', String(S().cookieUnreadable));
    check('thiết lập KHÔNG bị app tự đổi sau lưng — Đại ca cài Firefox xong là dùng lại được ngay',
      S().settings.cookieBrowser === 'firefox', S().settings.cookieBrowser);

    // F-2 · ĐỐI CHỨNG: link chết thật thì vẫn phải FAILED — rơi về không được nuốt lỗi thật.
    donBan();
    S().setSettings({ cookieBrowser: 'firefox' });
    const c = 'https://youtu.be/ff03';
    kichBan.set(c, { cookieHong: LOI_FIREFOX, taiHong: 'ERROR: [youtube] ff03: Video unavailable' });
    S().addUrls(c);
    await choNgaNgu();
    S().startAll();
    await choNgaNgu();
    check('video chết THẬT vẫn FAILED sau khi bỏ cookie (rơi về không được che lỗi thật)',
      S().items[0]?.state === 'failed', String(S().items[0]?.state));
    check('…và câu lỗi nói về VIDEO, không nói về cookie',
      S().items[0]?.error === 'The video is gone — it may have been removed, or the link is wrong.',
      String(S().items[0]?.error));

    // F-3 · ĐỐI CHỨNG: cookie ĐỌC ĐƯỢC mà video vẫn đòi tài khoản → KHÔNG rơi về, và giữ đúng
    //       câu «đã bật mà vẫn trượt». Chạy lại không cookie ở đây chỉ tốn mạng và đổi câu đúng
    //       lấy câu sai — đó là lý do `isCookieReadFailure` loại nhóm «cần đăng nhập» ra.
    donBan();
    S().setSettings({ cookieBrowser: 'chrome' });
    const d = 'https://youtu.be/ff04';
    kichBan.set(d, { taiHong: "ERROR: [youtube] ff04: Private video. Sign in if you've been granted access" });
    S().addUrls(d);
    await choNgaNgu();
    S().startAll();
    await choNgaNgu();
    check('«video cần đăng nhập» KHÔNG kích hoạt rơi về — chỉ 1 lượt tải, và lượt ấy có cookie',
      dem.taiCookie === 1 && dem.taiKhong === 0, JSON.stringify(dem));
    check('…và giữ nguyên câu «đã bật cookie mà vẫn trượt»',
      S().items[0]?.error === NEEDS_SIGN_IN_COOKIES_ON, String(S().items[0]?.error));
    check('…không có dấu «đã rơi về» nào bị dựng lên', S().items[0]?.cookieFallback === undefined);

    // F-4 · CHỐT CHỐNG VÒNG LẶP: cookie đang TẮT mà yt-dlp vẫn nhả một lỗi cookie (đĩa hỏng, bản
    //       yt-dlp lạ) → tuyệt đối không được thử lại, vì lượt sau y hệt lượt trước.
    donBan();
    const e = 'https://youtu.be/ff05';
    kichBan.set(e, { taiHong: COOKIES_UNREADABLE_RAW });
    S().addUrls(e);
    await choNgaNgu();
    S().startAll();
    await choNgaNgu();
    check('cookie đang TẮT + lỗi cookie ⇒ KHÔNG thử lại (đúng 1 lượt tải, không vòng lặp)',
      dem.taiKhong === 1 && dem.taiCookie === 0, JSON.stringify(dem));
    check('…và mục FAILED với câu «đọc cookie không được»',
      S().items[0]?.state === 'failed' && S().items[0]?.error === COOKIES_UNREADABLE,
      `${S().items[0]?.state}:${S().items[0]?.error}`);
  }

  /* ══════════════════════════════════════════════════════════════════════════════════════
     CA G · HUỶ RỒI THỬ LẠI — KẾT QUẢ LƯỢT CŨ KHÔNG ĐƯỢC CHẠM LƯỢT MỚI (08/09, audit Astra R2-001)
     ══════════════════════════════════════════════════════════════════════════════════════
     Đây là thao tác UI cho phép: một mục đang tải, bấm Huỷ, rồi bấm Tải lại NGAY — trước khi
     yt-dlp của lượt cũ kịp thoát. Trước 08/09 mọi thứ khoá bằng `item.id`, nên khi kết quả lượt
     A về muộn nó chỉ bị chặn bởi một phép `state === 'cancelled'`; lượt B đang `downloading` thì
     phép ấy cho qua, và A ghi đè dòng của B rồi xoá luôn thư mục tạm B đang dùng.

     Gate dàn ĐÚNG thứ tự ấy: treo lượt A → Huỷ → Thử lại (B cũng treo) → thả A → xem B có bị
     đụng không. Ba con số phải đúng cùng lúc, vì mỗi con số bắt một nửa của lỗi:
       ① B vẫn `downloading` sau khi A trả về  ② hai lượt xin HAI thư mục tạm khác nhau
       ③ lệnh dọn của A không nhắm vào thư mục của B
     ĐỐI CHỨNG ở cuối: thả nốt B thì dòng PHẢI thành `done` — nếu không, gate chỉ đang chứng minh
     «không có gì chạy cả». */
  console.log('\nG · huỷ rồi thử lại: kết quả lượt cũ không chạm lượt mới');
  {
    donBan();
    const g1 = 'https://youtu.be/gg01';
    kichBan.set(g1, { taiTreo: true });
    S().addUrls(g1);
    S().startAll();
    await choNgaNgu();
    check('G-1 · lượt A đang tải và đang treo', S().items[0]?.state === 'downloading' && luotTreo.length === 1,
      `${S().items[0]?.state} treo=${luotTreo.length}`);
    const luotA = luotTreo[0];

    S().cancelItem(S().items[0].id);
    await choNgaNgu();
    check('G-2 · Huỷ ⇒ mục cancelled', S().items[0]?.state === 'cancelled', String(S().items[0]?.state));

    S().startItem(S().items[0].id);
    await choNgaNgu();
    check('G-3 · Thử lại ⇒ mục tải lại, và đây là một lượt spawn MỚI',
      S().items[0]?.state === 'downloading' && luotTreo.length === 2,
      `${S().items[0]?.state} treo=${luotTreo.length}`);
    const luotB = luotTreo[1];

    check('G-4 · hai lượt mang HAI danh tính khác nhau', luotA.taskId !== luotB.taskId,
      `${luotA.taskId} vs ${luotB.taskId}`);
    check('G-5 · hai lượt dùng HAI thư mục tạm khác nhau', luotA.tempDir !== luotB.tempDir,
      `${luotA.tempDir} vs ${luotB.tempDir}`);

    // Giờ mới thả lượt A — kết quả về muộn, đúng lúc B đang chạy.
    luotA.tha({ success: false, outputPath: null, skippedExisting: false, errorLine: 'ERROR: cũ', logTail: ['cũ'] });
    await choNgaNgu();
    check('G-6 · kết quả lượt CŨ KHÔNG đánh đổ lượt mới (mục vẫn đang tải)',
      S().items[0]?.state === 'downloading', String(S().items[0]?.state));
    check('G-7 · lệnh dọn của lượt cũ KHÔNG nhắm vào thư mục lượt mới',
      !donTempDir.includes(luotB.tempDir), JSON.stringify(donTempDir));

    // ĐỐI CHỨNG: thả B thì mục phải xong. Không có phép này thì sáu phép trên có thể xanh chỉ vì
    // đường tải đã chết hẳn.
    luotB.tha({ success: true, outputPath: '/Users/x/Downloads/gg01.mp4', skippedExisting: false, errorLine: null, logTail: ['100%'] });
    await choNgaNgu();
    check('G-8 · ĐỐI CHỨNG — thả lượt mới thì mục XONG (đường tải còn sống)',
      S().items[0]?.state === 'done', String(S().items[0]?.state));
  }


  /* ═══════════════════════════════════════════════════════════════════════════════════════
     CA H · TẢI LẠI (DL-02, 10/09 gói B) — MỘT LƯỢT MỚI TRÊN CÙNG DÒNG, FILE CŨ KHÔNG BỊ ĐỤNG
     ═══════════════════════════════════════════════════════════════════════════════════════
     Ca chính của brief §4.4: tải MP3 → xong → «Tải lại» chọn Video → có file video mà không dán
     lại link. Gate đi ĐÚNG đường store (`redownloadItem`), và đòi năm điều cùng lúc:
       ① lượt 2 là một SPAWN mới với taskId KHÁC lượt 1 (attempt riêng, R2-001)
       ② argv lượt 2 KHÔNG còn `-x`/`--audio-format` của MP3, KHÔNG còn `-f <id chỉ-tiếng>`
       ③ `lanTruoc` giữ đường file lượt 1; lịch sử vẫn có lượt 1
       ④ bấm ĐÚP `redownloadItem` ⇒ vẫn đúng MỘT spawn mới
       ⑤ bảng format cũ (> 30 phút) ⇒ probe lại TRƯỚC khi tải, và lượt tải vẫn tự nối
     Ba đối chứng: lượt 2 lỗi thì `lanTruoc` còn nguyên; mục KHÔNG done thì `redownloadItem` là
     no-op; mục đang chạy lượt 2 thì «Huỷ» vẫn với tới (đi qua cùng máy huỷ). */
  console.log('\nH · tải lại (DL-02): lượt mới cùng dòng, file cũ giữ, không bấm đúp ra hai lượt');
  {
    donBan();
    const argvCua = new Map<string, unknown>();
    const h1 = 'https://youtu.be/hh01';
    kichBan.set(h1, { taiTreo: true });
    S().setSettings({ quality: 'audio', audioFormat: 'mp3' });
    S().addUrls(h1);
    await choNgaNgu();
    const id = S().items[0].id;
    S().startItem(id);
    await choNgaNgu();
    check('H-0 · lượt 1 (MP3) đang chạy và treo', S().items[0]?.state === 'downloading' && luotTreo.length === 1);
    const luot1 = luotTreo[0];
    argvCua.set(luot1.taskId, luot1.args);
    luot1.tha({ success: true, outputPath: '/Users/x/Downloads/hh01.mp3', skippedExisting: false, errorLine: null, logTail: ['100%'] });
    await choNgaNgu();
    check('H-1 · lượt 1 xong, file .mp3, bản chụp là audio', S().items[0]?.state === 'done'
      && S().items[0]?.outputPath === '/Users/x/Downloads/hh01.mp3' && S().items[0]?.settings?.quality === 'audio');
    check('H-1b · argv lượt 1 mang `-x` (đường MP3 thật sự chạy)', (luot1.args as string[]).includes('-x'));

    const okTaiLai = S().redownloadItem(id, { quality: 'best', audioFormat: 'mp3', outputDir: '/Users/x/Videos' });
    // BẤM ĐÚP — cú thứ hai phải là no-op vì mục đã rời `done` ngay trong cú đầu.
    const okDup = S().redownloadItem(id, { quality: 'best', audioFormat: 'mp3', outputDir: '/Users/x/Videos' });
    await choNgaNgu();
    check('H-2 · cú đầu nhận, cú đúp bị từ chối', okTaiLai === true && okDup === false, `${okTaiLai}/${okDup}`);
    check('H-3 · vẫn ĐÚNG MỘT dòng, đang tải lượt 2, và chỉ CÓ MỘT spawn mới', S().items.length === 1
      && S().items[0]?.state === 'downloading' && luotTreo.length === 2, `items=${S().items.length} treo=${luotTreo.length}`);
    const luot2 = luotTreo[1];
    check('H-4 · lượt 2 mang taskId KHÁC lượt 1 (attempt riêng)', luot2.taskId !== luot1.taskId, `${luot1.taskId} vs ${luot2.taskId}`);
    check('H-5 · thư mục tạm lượt 2 nằm trong thư mục ĐÍCH MỚI (/Users/x/Videos)', luot2.tempDir.startsWith('/Users/x/Videos/'), luot2.tempDir);
    const a2 = luot2.args as string[];
    check('H-6 · argv lượt 2 KHÔNG còn `-x`/`--audio-format` (Audio → Video)', !a2.includes('-x') && !a2.includes('--audio-format'), a2.join(' '));
    check('H-7 · argv lượt 2 chọn HÌNH (selector có bestvideo), không phải selector tiếng', a2.some((x, i) => x === '-f' && /bestvideo|bv/.test(a2[i + 1] ?? '')), a2.join(' '));
    check('H-8 · bản chụp lượt 2 = bộ chọn vừa xác nhận (best · /Users/x/Videos), KHÔNG phải thiết lập chung (audio)',
      S().items[0]?.settings?.quality === 'best' && S().items[0]?.settings?.outputDir === '/Users/x/Videos' && S().settings.quality === 'audio');
    check('H-9 · `lanTruoc` giữ đường file lượt 1 + nhãn MP3', S().items[0]?.lanTruoc?.outputPath === '/Users/x/Downloads/hh01.mp3' && S().items[0]?.lanTruoc?.nhan === 'MP3',
      JSON.stringify(S().items[0]?.lanTruoc));
    check('H-10 · cùng URL, không thêm dòng mới (không đi qua addUrls/dedupe)', S().items.filter((i) => i.url === h1).length === 1);

    // Lượt 2 LỖI: thành phẩm lượt 1 không được mất dấu.
    luot2.tha({ success: false, outputPath: null, skippedExisting: false, errorLine: 'ERROR: 403', logTail: ['403'] });
    await choNgaNgu();
    check('H-11 · lượt 2 lỗi ⇒ failed, `lanTruoc` VẪN trỏ file lượt 1', S().items[0]?.state === 'failed' && S().items[0]?.lanTruoc?.outputPath === '/Users/x/Downloads/hh01.mp3');
    check('H-12 · lệnh dọn chỉ nhắm thư mục tạm của lượt 2, không có lệnh nào nhắm file lượt 1',
      donTempDir.every((d) => d.startsWith('/Users/x/Videos/') || d.startsWith('/Users/x/Downloads/.retouch')) && !donTempDir.includes('/Users/x/Downloads/hh01.mp3'), JSON.stringify(donTempDir));

    // «Thử lại» sau lỗi vẫn tôn trọng bộ chọn tải lại (best), không tụt về thiết lập chung (audio).
    S().startItem(id);
    await choNgaNgu();
    const luot3 = luotTreo[2];
    check('H-13 · Thử lại ⇒ lượt 3, vẫn theo bộ chọn tải lại (không `-x`)', !!luot3 && !(luot3.args as string[]).includes('-x') && S().items[0]?.settings?.quality === 'best');
    // Huỷ với tới lượt 2/3 như mọi lượt khác.
    S().cancelItem(id);
    await choNgaNgu();
    check('H-14 · Huỷ giữa lượt tải lại ⇒ cancelled, lệnh giết tới Rust', S().items[0]?.state === 'cancelled' && daHuy.includes(luot3.taskId));
    luot3.tha({ success: false, outputPath: null, skippedExisting: false, errorLine: 'Cancelled', logTail: [] });
    await choNgaNgu();

    // ĐỐI CHỨNG: redownload trên mục KHÔNG done là no-op.
    check('H-15 · đối chứng — mục cancelled: redownloadItem là no-op', S().redownloadItem(id, { quality: '720', audioFormat: 'mp3', outputDir: '/Users/x/Videos' }) === false
      && S().items[0]?.state === 'cancelled');

    /* ⑤ BẢNG FORMAT CŨ ⇒ PROBE LẠI, và FORMAT CHỈ-TIẾNG ĐÃ CHỈ TAY ⇒ XOÁ KHI SANG VIDEO. Dựng một
       mục: người dùng chỉ tay #140 (m4a) rồi tải; rồi bảng format «già» 31 phút. */
    donBan();
    const h2 = 'https://youtu.be/hh02';
    S().setSettings({ quality: 'audio', audioFormat: 'mp3' });
    S().addUrls(h2);
    await choNgaNgu();
    useStore.setState((s: any) => ({
      items: s.items.map((i: any) => ({ ...i, formatId: '140', formats: [
        { formatId: '140', ext: 'm4a', tbr: 129, vcodec: 'none', acodec: 'mp4a' },
        { formatId: '22', ext: 'mp4', height: 720, tbr: 1500, vcodec: 'avc1', acodec: 'mp4a' },
      ] })),
    }));
    S().startItem(S().items[0].id);
    await choNgaNgu();
    check('H-16 · mục thứ hai đã done với format chỉ tay #140', S().items[0]?.state === 'done' && S().items[0]?.formatId === '140');
    const probeTruoc = dem.probeCookie + dem.probeKhong;
    useStore.setState((s: any) => ({ items: s.items.map((i: any) => ({ ...i, probedAt: Date.now() - 31 * 60_000 })) }));
    const okCu = S().redownloadItem(S().items[0].id, { quality: '720', audioFormat: 'mp3', outputDir: '/Users/x/Videos' });
    check('H-16b · sang Video ⇒ formatId chỉ-tiếng #140 bị xoá NGAY, `lanTruoc` ghi nhãn «#140» của lượt cũ',
      S().items[0]?.formatId === undefined && S().items[0]?.lanTruoc?.nhan === '#140', JSON.stringify({ f: S().items[0]?.formatId, l: S().items[0]?.lanTruoc }));
    await nhip(1);
    const trangThaiNgay = S().items[0]?.state;
    await choNgaNgu();
    check('H-17 · bảng format cũ > 30 phút ⇒ đi qua probe lại (queued/probing) rồi tự tải', okCu === true
      && ['queued', 'probing'].includes(trangThaiNgay ?? '') && dem.probeCookie + dem.probeKhong === probeTruoc + 1 && S().items[0]?.state === 'done',
      `ngay=${trangThaiNgay} probe=${dem.probeCookie + dem.probeKhong - probeTruoc} cuối=${S().items[0]?.state}`);
    check('H-18 · …và bản chụp lượt tải-sau-probe vẫn là 720p (bộ chọn không rơi mất qua probe)', S().items[0]?.settings?.quality === '720');
    check('H-19 · `probedAt` được làm mới sau probe', typeof S().items[0]?.probedAt === 'number' && Date.now() - (S().items[0]!.probedAt as number) < 60_000);
    const aCu = (luotTreo[luotTreo.length - 1]?.args ?? []) as string[];
    check('H-20 · argv lượt sau probe không có `-f 140` (format cũ không sống lại qua probe)', !aCu.some((x, i) => x === '-f' && (aCu[i + 1] ?? '').startsWith('140')), aCu.join(' '));
  }

  donBan();
  thuMucMacDinh = '/Users/x/Downloads';
  S().setSettings({ outputDir: '' });
  S().addUrls('https://youtu.be/first-use-default');
  await choNgaNgu();
  S().startAll();
  await choNgaNgu();
  check('I-01 · lần tải đầu chờ lấy thư mục mặc định trước khi ghi',
    S().items[0]?.state === 'done' && S().items[0]?.settings?.outputDir === thuMucMacDinh);

  console.log('');
  if (failures.length > 0) {
    console.log(`✗ TRƯỢT — ${checks - failures.length}/${checks} phép thử`);
    for (const f of failures) console.log(`   · ${f}`);
    process.exitCode = 1;
    return;
  }
  console.log(`✓ ĐẠT — ${checks}/${checks} phép thử: hàng chờ giữ trần làn, mục chết không chặn lô, Dừng với tới tất cả, cookie hỏng không giết lượt tải.`);
}

main().then(
  () => process.exit(process.exitCode ?? 0),
  (e) => {
    console.error(e);
    process.exit(1);
  },
);
