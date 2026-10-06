/**
 * NGƯỜI LÁI BÀN CÂN «MƯỢT» — dựng vite, mở CHROME THẬT, chạy `BC.chay()`, in bảng, dọn sạch.
 *
 *   npm run do:chrome                       (N=300 ảnh · NCLIP=200 clip)
 *   N=2000 NCLIP=500 npm run do:chrome      (lô lớn)
 *   DO_CHROME_HIEN=1 npm run do:chrome      (mở cửa sổ thật để nhìn tận mắt)
 *
 * ============================================================================================
 * VÌ SAO PHẢI CÓ NGƯỜI LÁI, KHÔNG TỰ MỞ TAY
 * ============================================================================================
 * 1. LẶP LẠI ĐƯỢC. Một bảng đo chỉ có nghĩa khi lần sau chạy lại được đúng như thế. «Mở Chrome
 *    rồi gõ vào console» không phải một phép đo, đó là một giai thoại.
 * 2. §O — MÁY ĐẠI CA LÀ MÁY SẢN XUẤT. Chrome ở đây chạy trong một hồ sơ TẠM (`--user-data-dir`
 *    trong thư mục tạm), không đụng hồ sơ thật, và bị giết ở `finally` dù bảng đo có ném hay
 *    không. Cuối lượt `pgrep -f do-chrome-profile` phải sạch.
 * 3. TAB PHẢI Ở TRƯỚC MẶT. Chrome BÓP `requestAnimationFrame` của tab bị ẩn xuống ~1 Hz — cả
 *    phép đo «input tới khung hình kế» khi đó đo nhịp bóp chứ không đo app. Headless mới
 *    (`--headless=new`) không có khái niệm «tab bị che», nên nó là môi trường ỔN ĐỊNH HƠN một
 *    cửa sổ thật nằm sau cửa sổ khác. Cần nhìn tận mắt thì đặt `DO_CHROME_HIEN=1`.
 *
 * KHÔNG DÙNG puppeteer/playwright: một dependency 300 MB để mở một WebSocket là không đáng, và
 * Node 24 đã có sẵn `WebSocket` toàn cục. Giao thức dưới đây là CDP trần, đúng bốn lệnh.
 */
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { platform, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chonCongMangRoi } from '../../cong-mang.mjs';
import { giet, soHuu } from '../../tukiem/_nguoilai.mjs';
import { moViteBanDo } from '../../vite-ban-do.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const APP = resolve(HERE, '..', '..', '..');
const PORT = Number(process.env.PORT ?? 5199);
/**
 * Chrome ở đâu — THEO HỆ, không nướng cứng một đường của macOS.
 *
 * Windows đang HOÃN (24/08) nhưng một thước đo thì không có lý do gì để chết ngay dòng đầu khi
 * ai đó mở nó trên máy khác: `CHROME_BIN` đè được, và mặc định của mỗi hệ là đường cài đặt
 * chuẩn của hệ ấy.
 */
const CHROME_THEO_HE = {
  darwin: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  win32: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  linux: '/usr/bin/google-chrome',
};
const CHROME = process.env.CHROME_BIN ?? CHROME_THEO_HE[platform()] ?? 'google-chrome';

const nghi = (ms) => new Promise((r) => setTimeout(r, ms));

/** Chờ tới khi `hoi()` trả true, tối đa `hanMs`. Không bao giờ chờ mù theo đồng hồ. */
async function cho(hoi, hanMs, ten) {
  const het = Date.now() + hanMs;
  while (Date.now() < het) {
    try {
      if (await hoi()) return true;
    } catch {
      /* chưa lên — thử lại */
    }
    await nghi(200);
  }
  throw new Error(`Chờ quá ${hanMs} ms: ${ten}`);
}

async function main() {
  const donDep = [];
  try {
    /* ── 1 · vite dev RIÊNG một cổng ────────────────────────────────────────────────────────
       ĐỊA CHỈ PHẢI LÀ `localhost`, KHÔNG PHẢI `127.0.0.1`: vite 6 chỉ nghe trên `[::1]` (IPv6)
       khi không có `--host`, nên `127.0.0.1` trả ECONNREFUSED trong khi server chạy hoàn hảo —
       nửa giờ đã mất vì đúng chỗ này, ghi lại để lần sau khỏi dò.
       Cổng riêng (5199) chứ không 5174: Đại ca có thể đang mở app ở 5174 để làm việc.

       12/09 — KHÔNG CÒN `spawn('npx', ['vite'…])`. Ba người lái Chrome chép tay cùng một khối ấy,
       và cả ba cùng mang hai lỗi: (a) vite CLI vẫn canh file, nên một cú lưu file của người khác
       bắt trang nạp lại giữa bảng đo và lượt chạy chết (xem `scripts/vite-ban-do.mjs` — con bug
       đã dựng lại được); (b) `npx` đẻ ra `vite` làm tiến trình con nên phải `detached` + giết
       theo NHÓM, giết hụt một lần là một tiến trình ôm cổng nằm lại trên máy sản xuất (§O).
       Nay vite chạy TRONG tiến trình này: không canh file, không con nào để rò, cổng hỏi hệ. */
    const { cong: PORT_THAT, dong: dongVite } = await moViteBanDo({ goc: APP, congUaThich: PORT });
    donDep.push(dongVite);
    await cho(
      async () => (await fetch(`http://localhost:${PORT_THAT}/do-chrome.html`)).ok,
      120_000,
      'vite dev lên',
    );

    /* ── 2 · Chrome, hồ sơ tạm, cổng gỡ lỗi ──────────────────────────────────────────────── */
    const hoSo = mkdtempSync(join(tmpdir(), 'do-chrome-profile-'));
    donDep.push(() => rmSync(hoSo, { recursive: true, force: true }));
    const cdpPort = await chonCongMangRoi(Number(process.env.CDP_PORT ?? 9333));
    const co = [
      `--remote-debugging-port=${cdpPort}`,
      `--user-data-dir=${hoSo}`,
      '--no-first-run',
      '--no-default-browser-check',
      /* Tắt mọi thứ có thể chen một tác vụ dài vào giữa bảng đo và bị tính oan cho app. */
      '--disable-extensions',
      '--disable-background-networking',
      '--disable-component-update',
      '--disable-sync',
      '--mute-audio',
      /* KHÔNG CÓ AI ĐỂ BẤM CHUỘT. Mặc định Chrome bắt một cử chỉ người dùng trước khi cho
         `video.play()` chạy, nên trong harness lời gọi ấy bị TỪ CHỐI ÂM THẦM: đồng hồ đứng ở 0
         và mọi phép đo về phát trở thành phép đo về một khung hình tĩnh. Đã ăn tiền đúng một lần
         (lượt P-B đầu trong Chrome: `daPhatThat: false`). Tắt cửa ấy — ở đây nó không canh gì cả. */
      '--autoplay-policy=no-user-gesture-required',
      /* Cỡ cửa sổ ĐỔI ĐƯỢC: một lỗi bố cục dao động (đo được 30/08 ở `VideoPlayer`) chỉ nổ ở
         một vài bề rộng, nên «có nổ không» phải hỏi được ở nhiều cỡ chứ không một cỡ. */
      `--window-size=${process.env.WIN ?? '1440,900'}`,
    ];
    if (!process.env.DO_CHROME_HIEN) co.push('--headless=new');
    /* `DO_CHROME_QUERY` — thêm tham số cho TRANG bàn cân (không phải cho người lái). Một mũi đo
       có thể cần bàn dựng khác một chỗ mà vẫn là CÙNG cái bàn: `nghiemngat=1` bọc `<App>` trong
       `StrictMode` + `ErrorBoundary` y như `main.tsx` (gate `check:design:covedom`). Không đặt
       thì chuỗi truy vấn không đổi một ký tự ⇒ `do:chrome` đo y hệt hôm qua. */
    const them = process.env.DO_CHROME_QUERY ? `&${process.env.DO_CHROME_QUERY}` : '';
    const truyVan = `?N=${Number(process.env.N ?? 300)}&NCLIP=${Number(process.env.NCLIP ?? 200)}${them}`;
    /* SỞ HỮU (25/09, `tukiem/_nguoilai.mjs`): Chrome ở nhóm tiến trình RIÊNG nên chết theo node không tự xảy ra. `finally`
       không chạy khi node bị giết bằng tín hiệu (Ctrl-C, SIGTERM từ người lái cha `tukiem/chay-do-animation.mjs` ·
       `chay-do-pb-chrome.mjs`, `alarm`) — `soHuu` bắt các tín hiệu ấy và giết nhóm Chrome trước khi thoát. */
    const chrome = soHuu(spawn(CHROME, [...co, `http://localhost:${PORT_THAT}/do-chrome.html${truyVan}`], {
      stdio: ['ignore', 'ignore', 'ignore'],
      detached: true,
    }));
    donDep.push(() => giet(chrome));

    let muc = null;
    await cho(
      async () => {
        const ds = await (await fetch(`http://127.0.0.1:${cdpPort}/json/list`)).json();
        muc = ds.find((d) => d.type === 'page' && d.url.includes('do-chrome.html'));
        return Boolean(muc?.webSocketDebuggerUrl);
      },
      30_000,
      'Chrome mở trang bàn cân',
    );

    /* ── 3 · CDP: một WebSocket, một lệnh `Runtime.evaluate` ─────────────────────────────── */
    const ws = new WebSocket(muc.webSocketDebuggerUrl);
    donDep.push(() => ws.close());
    await new Promise((ok, thoi) => {
      ws.addEventListener('open', ok, { once: true });
      ws.addEventListener('error', () => thoi(new Error('WebSocket CDP không mở được')), { once: true });
    });

    let idLenh = 0;
    const dangCho = new Map();
    ws.addEventListener('message', (e) => {
      const m = JSON.parse(e.data);
      if (m.id && dangCho.has(m.id)) {
        dangCho.get(m.id)(m);
        dangCho.delete(m.id);
      }
      /* In THẲNG mọi `console.log` của trang: bảng đo hiện dần ra terminal thay vì đợi tới cuối,
         nên một cú treo ở thao tác thứ tư vẫn để lại ba dòng đầu làm bằng chứng. */
      if (m.method === 'Runtime.consoleAPICalled') {
        const s = (m.params.args ?? []).map((a) => a.value ?? a.description ?? '').join(' ');
        if (s.startsWith('BC ')) console.log(s.slice(3));
        /* LỖI CỦA TRANG PHẢI RA TERMINAL. Một ngoại lệ lúc mount làm React gỡ sạch cây và bảng
           đo in toàn số 0 mà vẫn trông như đã chạy — bài học đã trả giá hai lần ở `do-muot.ts`. */
        else if (m.params.type === 'error') console.error('  [trang] ' + s.slice(0, 400));
      }
      if (m.method === 'Runtime.exceptionThrown') {
        const d = m.params.exceptionDetails;
        console.error('  [nem] ' + (d.exception?.description ?? d.text ?? '').slice(0, 600));
      }
    });
    /* LỖI GIAO THỨC CDP PHẢI NÓI THẬT (12/09, mũi L).
       Trước: `goi` trả thẳng cái gói CDP, kể cả gói `{id, error:{…}}`. Chỗ gọi đọc
       `kq.result.result.value` liền chết bằng `TypeError: Cannot read properties of undefined
       (reading 'result')` — một câu KHÔNG nói gì về nguyên nhân. Nguyên nhân thật hôm ấy là
       `{"code":-32000,"message":"Inspected target navigated or closed"}`, và phải cắm log tay mới
       thấy. Một máy đo mà lời kêu cứu của nó vô nghĩa thì mỗi lần đỏ là một buổi truy. */
    const goi = (method, params = {}) =>
      new Promise((ok, thoi) => {
        const id = ++idLenh;
        dangCho.set(id, (m) => {
          if (m.error) thoi(new Error(`CDP ${method} lỗi: ${JSON.stringify(m.error)}`));
          else ok(m);
        });
        ws.send(JSON.stringify({ id, method, params }));
      });

    await goi('Runtime.enable');
    /* Trang có thể chưa nạp xong module lúc CDP nối được — chờ `BC` xuất hiện. */
    await cho(
      async () => {
        const r = await goi('Runtime.evaluate', { expression: 'typeof BC', returnByValue: true });
        return r.result?.result?.value === 'object';
      },
      30_000,
      'module bàn cân nạp xong',
    );

    /* PHÉP SOI HẸP: `DO_CHROME_BIEU='...'` chạy một biểu thức của riêng mình trên cùng cái bàn
       (`b` = bàn đã dựng sẵn: `b.st()` store Retouch, `b.cs()` store Cut, `b.host` gốc DOM), thay vì cả bảng. Đây là cách một mũi
       đo ĐI TÌM nguyên nhân: «đổi workspace một lần thì những khoá nào đổi» là ba giây, không
       phải ba phút. */
    const than = process.env.DO_CHROME_BIEU
      ? `(async () => { const b = await BC.dungBan(); return await (${process.env.DO_CHROME_BIEU}); })()`
      : 'BC.chay()';
    const bieu = `${than}.then(r => JSON.stringify(r ?? null)).catch(e => JSON.stringify([{ loi: String(e && e.stack || e) }]))`;
    /* MỘT LẦN NẠP LẠI KHI VITE TỰ TỐI ƯU LẠI DEPENDENCY GIỮA CHỪNG.
       Lần đầu chạm một dependency chưa gom (`react-dom/client` chẳng hạn), vite dừng lại gom rồi
       BẮT trang nạp lại — `import()` đang bay lúc đó chết với «Failed to fetch dynamically
       imported module». Đó không phải lỗi của app và cũng không phải một con số; nó chỉ là một
       lượt chạy phải bỏ. Thử lại ĐÚNG MỘT LẦN sau khi nạp lại trang. */
    const chayThu = async () => {
      const kq = await goi('Runtime.evaluate', {
        expression: bieu,
        awaitPromise: true,
        returnByValue: true,
        timeout: 600_000,
      });
      if (kq.result?.exceptionDetails) {
        throw new Error(JSON.stringify(kq.result.exceptionDetails).slice(0, 2000));
      }
      return kq.result.result.value;
    };
    let tho = await chayThu();
    if (String(tho).includes('Failed to fetch dynamically imported module')) {
      console.error('  [lai] vite vua tối ưu lại dependency — nạp lại trang và đo lại');
      await goi('Page.enable');
      await goi('Page.reload', { ignoreCache: false });
      await cho(
        async () => {
          const rr = await goi('Runtime.evaluate', { expression: 'typeof BC', returnByValue: true });
          return rr.result?.result?.value === 'object';
        },
        60_000,
        'module bàn cân nạp lại xong',
      );
      tho = await chayThu();
    }
    const bang = JSON.parse(tho);
    console.log('\n─── BẢNG ĐO (Chrome thật) ───');
    if (Array.isArray(bang)) console.table(bang);
    else console.log(JSON.stringify(bang, null, 1));
    /* MỘT LƯỢT ĐO HỎNG PHẢI THOÁT KHÁC KHÔNG (mũi BÀN-CÂN, 30/08).
       Trước: biểu thức trên bắt mọi ngoại lệ thành một hàng `{loi:…}` rồi người lái vẫn `exit 0`.
       Nghĩa là bàn cân tự kiểm ra «KHÔNG CÓ CSS» mà `npm run do:chrome` vẫn báo thành công — một
       máy đo không đỏ được thì cái tự kiểm bên trong nó cũng chỉ là trang trí. Nay hàng nào mang
       khoá `loi` là cả lượt chạy đỏ. */
    const hangLoi = Array.isArray(bang) ? bang.filter((h) => h && h.loi) : bang?.loi ? [bang] : [];
    if (hangLoi.length > 0) {
      throw new Error(`bàn cân hỏng ${hangLoi.length} chỗ — xem hàng \`loi\` ở bảng trên`);
    }
    return bang;
  } finally {
    for (const f of donDep.reverse()) {
      try {
        f();
      } catch {
        /* dọn thì không được phép ném */
      }
    }
  }
}

main().then(
  () => process.exit(0),
  (e) => {
    console.error(String(e?.stack ?? e));
    process.exit(1);
  },
);
