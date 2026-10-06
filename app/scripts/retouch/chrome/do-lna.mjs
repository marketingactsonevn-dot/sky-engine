/**
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * ĐO — MỘT TRANG `https` CÔNG KHAI THẬT CÓ GHI ĐƯỢC VÀO ENGINE KHÔNG
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 *
 *   node app/scripts/retouch/chrome/do-lna.mjs          ← lượt thường (cửa ghi BẬT)
 *   LNA_TAT_CUA=1 node …/do-lna.mjs                     ← ĐỐI CHỨNG ĐỎ (tháo cửa ghi)
 *   LNA_HIEN=1 node …/do-lna.mjs                        ← mở cửa sổ Chrome thật để nhìn tận mắt
 *   LNA_TRANG=https://… node …/do-lna.mjs               ← đổi trang https công khai
 *
 * ── VÌ SAO CÓ FILE NÀY ────────────────────────────────────────────────────────────────────────
 * `duoc_doi_du_lieu` (cors_policy.py) đã được đo kỹ ở PHÍA SERVER: `test_bien_request_ghi.py`
 * bắn 12 phép qua socket trần và nhìn ĐĨA. Nhưng cả 12 phép ấy đều tự đặt lấy header `Origin`.
 * Câu còn thiếu là câu ở PHÍA TRÌNH DUYỆT: một trang `https` nằm trên IP CÔNG KHAI thật
 * có bắn nổi phát đạn ấy tới `127.0.0.1` không, hay Chrome/Safari đã tự chặn từ trước?
 *
 * Lượt trước hỏng vì đi qua trình duyệt do harness lái: chính harness trả `ERR_BLOCKED_BY_CLIENT`
 * — tức phép đo đo cái harness. Ở đây Chrome được spawn THẲNG với hồ sơ tạm và `--disable-extensions`
 * (không tiện ích nào = không ai chặn hộ), rồi lái bằng CDP trần, đúng khuôn `chay-ban-can.mjs`.
 *
 * ── BA CHÂN, VÀ CHÂN NÀO CŨNG PHẢI TRẢ LỜI ĐƯỢC «MÁY ĐO CÒN SỐNG KHÔNG» ───────────────────────
 *   A · `http://127.0.0.1:<cổng trang>`  ĐỐI CHỨNG DƯƠNG. Origin loopback ⇒ cửa CHO ⇒ **phải có
 *       file trên đĩa**. Ra 0 ở đây là máy đo hỏng (Chrome không chạy JS, engine chết, sai cổng…)
 *       ⇒ VỨT CẢ LƯỢT, mọi số 0 của chân C khi đó không nói lên điều gì.
 *   B · `file://…`                        tái hiện đúng phép đo 06/09 (origin `null`).
 *   C · `https://example.com`             MÓN CHÍNH — trang https trên IP công khai thật.
 *
 * Mỗi chân bắn HAI phát: `mode:'no-cors'` và fetch CORS mặc định — đúng hai nhánh đã đo 06/09,
 * vì nhánh no-cors là nhánh mà trang tấn công thật sự dùng (nó không cần đọc phản hồi).
 *
 * ── ĐO BẰNG BA CÁI ĐỒNG HỒ KHÁC NHAU, KHÔNG PHẢI MỘT ──────────────────────────────────────────
 *   ① ĐĨA      — số file `.json` mới trong thư mục preset tạm. Đây là số DUY NHẤT quyết định
 *                «có ghi được không»; mã trạng thái từng lừa cả nhóm hôm 06/09 (200 mà vẫn chặn
 *                đọc, và trang vẫn ghi).
 *   ② TRÌNH DUYỆT — `Network.loadingFailed.blockedReason` của chính Chrome. Đây là thứ tách được
 *                «Chrome chặn» khỏi «engine chặn», và tách được tiếp CSP / mixed-content / LNA.
 *   ③ ENGINE   — dòng `CẢNH BÁO: chặn POST /presets từ origin lạ …` trên stdout của bia. Có dòng
 *                này ⇒ request ĐÃ tới được engine; không có ⇒ nó chết ở trình duyệt.
 * Một chân chỉ được kết luận khi ba đồng hồ hợp nhau. `TypeError: Failed to fetch` phía trang
 * KHÔNG phải bằng chứng gì cả — nó là câu Chrome nói cho cả «bị chặn» lẫn «bị 403».
 *
 * ── SỐ ĐO 08/09, Chrome 152.0.7977.76 · macOS 27 ──────────────────────────────────────────────
 *   lượt thường          A 2 file · B 0 file (engine chặn 'null') · C 0 file, Chrome tự chặn
 *                        (`LocalNetworkAccessPermissionDenied`)
 *   LNA_TAT_CHAN=1       A 2 · B 0 · C 0 — request TỚI được engine, engine chặn
 *                        'https://example.com' ×2; phía trang vẫn `type=opaque status=0`
 *   đối chứng đỏ         `LNA_TAT_CUA=1 LNA_TAT_CHAN=1` ⇒ B 2 file · C 2 file. Máy đo BẮT được
 *                        cú ghi, nên hai số 0 ở trên là số thật chứ không phải máy đo câm.
 * Kết luận: lớp LNA của Chrome là quà thêm, không phải chỗ dựa — nó là QUYỀN của người dùng.
 * Thứ đứng giữa vẫn là `duoc_doi_du_lieu` trong `engine/server/cors_policy.py`.
 *
 * ── PHẦN MÁY KHÔNG LÀM ĐƯỢC, PHẢI TAY NGƯỜI ───────────────────────────────────────────────────
 * ① HỘP HỎI QUYỀN THẬT CỦA CHROME. Không có cử chỉ người dùng thì Chrome tự bấm CHẶN — cả
 *    headless lẫn `LNA_HIEN=1` đều ra `PermissionDenied` mà không hiện hộp nào. Muốn thấy nhánh
 *    «người dùng bấm CHO» bằng mắt: chạy `LNA_HIEN=1`, đọc cổng engine ở dòng `Engine :` trên
 *    bảng, rồi trong CHÍNH cửa sổ Chrome ấy mở `https://example.com`, F12 → Console, dán:
 *      fetch('http://127.0.0.1:<CỔNG>/presets', {method:'POST', mode:'no-cors',
 *            headers:{'Content-Type':'text/plain'},
 *            body:'{"section":"color","name":"BOSS-TAY","values":{"a":1}}'})
 *    Có hộp hỏi «cho phép truy cập thiết bị trong mạng nội bộ» thì bấm CHO. Phải thấy: console
 *    im lặng (opaque), và thư mục preset in trên bảng KHÔNG có `boss-tay.json` — engine đã chặn.
 * ② SAFARI 27. `safaridriver --enable` là lệnh của chủ máy, harness không được tự bật.
 */
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { platform, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const GOC = resolve(HERE, '..', '..', '..', '..');          // …/App SKY Engine
const PY = join(GOC, 'engine', '.venv', 'bin', 'python');
const BIA = join(HERE, 'engine-lna.py');

const CHROME_THEO_HE = {
  darwin: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  win32: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  linux: '/usr/bin/google-chrome',
};
const CHROME = process.env.CHROME_BIN ?? CHROME_THEO_HE[platform()] ?? 'google-chrome';
const TRANG_HTTPS = process.env.LNA_TRANG ?? 'https://example.com/';
const TAT_CUA = process.env.LNA_TAT_CUA === '1';

const nghi = (ms) => new Promise((r) => setTimeout(r, ms));

async function cho(hoi, hanMs, ten) {
  const het = Date.now() + hanMs;
  let cuoi = '';
  while (Date.now() < het) {
    try {
      if (await hoi()) return true;
    } catch (e) { cuoi = String(e?.message ?? e); }
    await nghi(150);
  }
  throw new Error(`Chờ quá ${hanMs} ms: ${ten}${cuoi ? ` (${cuoi})` : ''}`);
}

/** Đếm file preset `.json` trên ĐĨA. Đây là cái đồng hồ duy nhất trả lời «có ghi được không». */
function demPreset(thuMuc) {
  try {
    return readdirSync(thuMuc, { recursive: true, withFileTypes: true })
      .filter((d) => d.isFile() && d.name.endsWith('.json'))
      .map((d) => d.name);
  } catch { return []; }
}

async function main() {
  const donDep = [];
  const bang = [];
  let hongMayDo = null;

  try {
    /* ── 1 · BIA: engine THẬT, cổng hệ cấp, preset vào thư mục tạm ───────────────────────── */
    const bia = spawn(PY, [BIA], { cwd: GOC, stdio: ['ignore', 'pipe', 'pipe'], detached: true,
                                   env: { ...process.env, PYTHONUNBUFFERED: '1' } });
    donDep.push(() => { try { process.kill(-bia.pid, 'SIGKILL'); } catch { bia.kill('SIGKILL'); } });
    let congEngine = 0;
    let thuMucPreset = '';
    const logEngine = [];
    let dem = '';
    const doc = (b) => {
      dem += String(b);
      let i;
      while ((i = dem.indexOf('\n')) >= 0) {
        const d = dem.slice(0, i); dem = dem.slice(i + 1);
        logEngine.push(d);
        const m = /^LNA_ENGINE_READY (\d+) (.+)$/.exec(d);
        if (m) { congEngine = Number(m[1]); thuMucPreset = m[2]; }
      }
    };
    bia.stdout.on('data', doc);
    bia.stderr.on('data', doc);
    await cho(async () => congEngine > 0, 20_000, 'bia engine lên');
    donDep.push(() => rmSync(thuMucPreset, { recursive: true, force: true }));
    const URL_GHI = `http://127.0.0.1:${congEngine}/presets`;

    /* ── 2 · TRANG ĐỐI CHỨNG loopback: một trang thật trên `http://127.0.0.1:<cổng khác>` ──
       Cổng 0 (hệ cấp) — §L-11, không đụng 5174 của bản dev Boss đang mở. */
    const web = createServer((_q, r) => {
      r.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      r.end('<!doctype html><meta charset="utf-8"><title>doi chung loopback</title><h1>doi chung</h1>');
    });
    await new Promise((ok) => web.listen(0, '127.0.0.1', ok));
    donDep.push(() => web.close());
    const congTrang = web.address().port;

    /* Trang `file://` — origin `null`, ĐÚNG cái đã ghi được hai file preset hôm 06/09. */
    const thuMucFile = mkdtempSync(join(tmpdir(), 'do-lna-trang-'));
    donDep.push(() => rmSync(thuMucFile, { recursive: true, force: true }));
    const duongFile = join(thuMucFile, 'lna.html');
    writeFileSync(duongFile, '<!doctype html><meta charset="utf-8"><title>lna file</title><h1>file</h1>');

    /* ── 3 · CHROME THẬT, hồ sơ tạm, KHÔNG tiện ích ─────────────────────────────────────────
       `--disable-extensions` là điều kiện của phép đo chứ không phải cho nhanh: lượt trước chết
       vì `ERR_BLOCKED_BY_CLIENT`, mà mã ấy nghĩa là MỘT TIỆN ÍCH chặn — tức đo tiện ích, không
       đo Chrome. `--allow-file-access-from-files` KHÔNG bật: trang file:// phải giữ đúng origin
       `null` mà một trang tấn công thật có. */
    const hoSo = mkdtempSync(join(tmpdir(), 'do-lna-profile-'));
    donDep.push(() => rmSync(hoSo, { recursive: true, force: true }));
    const co = [
      '--remote-debugging-port=0', `--user-data-dir=${hoSo}`,
      '--no-first-run', '--no-default-browser-check',
      '--disable-extensions', '--disable-background-networking',
      '--disable-component-update', '--disable-sync', '--mute-audio',
      '--window-size=900,700',
    ];
    if (!process.env.LNA_HIEN) co.push('--headless=new');
    /* ── LNA_TAT_CHAN=1 · TẮT LỚP CHẶN CỦA CHÍNH CHROME ───────────────────────────────────────
       Lượt đo 08/09 cho thấy Chrome 152 tự chặn chân C (`LocalNetworkAccessPermissionDenied`) —
       tin mừng, nhưng KHÔNG được coi đó là chỗ dựa: nó là quyền của NGƯỜI DÙNG, và người dùng
       bấm CHO là nó mở. Chế độ headless thì luôn tự bấm CHẶN, nên nếu chỉ đo ở đây ta sẽ báo
       «an toàn» cho đúng cái trường hợp chưa hề đo. Tắt hẳn lớp ấy = giả định người dùng đã bấm
       CHO (hoặc một trình duyệt chưa có LNA: Chrome cũ, Safari, một webview nhúng). Chân C khi
       đó phải tới được engine và phải chết ở cửa `duoc_doi_du_lieu` — đó mới là phép đo có ích. */
    /* Đặt `LNA_TAT_CHAN=<tên feature>` để tắt ĐÚNG một cờ — đã dùng đúng cách này ngày 08/09 để
       biết cờ nào thật sự cầm dao: chỉ `LocalNetworkAccessChecks` là đủ, ba tên còn lại chỉ là
       họ hàng PNA cũ. Ghi lại vì «tắt cả nắm rồi thấy đổi» không nói được cái nào đã đổi. */
    if (process.env.LNA_TAT_CHAN) {
      const co_tat = process.env.LNA_TAT_CHAN === '1'
        ? 'LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests,PrivateNetworkAccessPermissionPrompt,PrivateNetworkAccessSendPreflights'
        : process.env.LNA_TAT_CHAN;
      co.push(`--disable-features=${co_tat}`);
    }
    const chrome = spawn(CHROME, [...co, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'], detached: true });
    donDep.push(() => { try { process.kill(-chrome.pid, 'SIGKILL'); } catch { chrome.kill('SIGKILL'); } });
    let loiChrome = '';
    chrome.stderr.on('data', (b) => { loiChrome += String(b); });

    let cdpPort = 0;
    await cho(async () => {
      const s = readFileSync(join(hoSo, 'DevToolsActivePort'), 'utf8').split('\n')[0].trim();
      cdpPort = Number(s);
      return cdpPort > 0;
    }, 30_000, 'Chrome mở cổng CDP');

    let muc = null;
    await cho(async () => {
      const ds = await (await fetch(`http://127.0.0.1:${cdpPort}/json/list`)).json();
      muc = ds.find((d) => d.type === 'page');
      return Boolean(muc?.webSocketDebuggerUrl);
    }, 30_000, 'Chrome có tab');

    const ws = new WebSocket(muc.webSocketDebuggerUrl);
    donDep.push(() => ws.close());
    await new Promise((ok, thoi) => {
      ws.addEventListener('open', ok, { once: true });
      ws.addEventListener('error', () => thoi(new Error('WebSocket CDP không mở được')), { once: true });
    });

    let idLenh = 0;
    const dangCho = new Map();
    const suKien = [];                       // mọi sự kiện Network/Log — đồng hồ ②
    ws.addEventListener('message', (e) => {
      const m = JSON.parse(e.data);
      if (m.id && dangCho.has(m.id)) { dangCho.get(m.id)(m); dangCho.delete(m.id); return; }
      if (m.method) suKien.push(m);
    });
    const goi = (method, params = {}) => new Promise((ok) => {
      const id = ++idLenh; dangCho.set(id, ok);
      ws.send(JSON.stringify({ id, method, params }));
    });

    await goi('Runtime.enable');
    await goi('Network.enable');
    await goi('Log.enable');
    await goi('Page.enable');

    /* WORST CASE, KHÔNG PHẢI BEST CASE. Nếu Chrome có quyền «truy cập mạng nội bộ» thì headless
       mặc định TỪ CHỐI mọi hộp thoại — và một phép đo tự bịt mắt như thế sẽ báo «an toàn» cho
       một thứ chưa chắc an toàn. Cấp thẳng quyền = giả định người dùng đã bấm CHO. Chrome nào
       chưa có quyền ấy sẽ trả lỗi ở đây, và lỗi đó cũng là một số đo — in ra nguyên văn. */
    const goc = new URL(TRANG_HTTPS).origin;
    const capQuyen = await goi('Browser.grantPermissions', { origin: goc, permissions: ['localNetworkAccess'] });
    /* HAI ĐƯỜNG CẤP, VÌ MỘT ĐƯỜNG ĐÃ CHỨNG MINH LÀ KHÔNG ĐỦ. `grantPermissions` nhận tên
       `localNetworkAccess` (tên rác thì nó ném «Unknown permission type», nên tên này CÓ THẬT)
       mà request vẫn bị từ chối ở lượt đo 20:05. `setPermission` đi qua đúng bảng quyền theo
       origin của Chrome, nên thử tiếp cả nó — và in ra cả hai kết quả thay vì tin một cái. */
    const datQuyen = await goi('Browser.setPermission', {
      origin: goc, permission: { name: 'local-network-access' }, setting: 'granted',
    });
    const noiVeQuyen = [
      `grantPermissions[localNetworkAccess] ${capQuyen.error ? 'LỖI: ' + String(capQuyen.error.message).slice(0, 90) : 'nhận'}`,
      `setPermission{local-network-access}=granted ${datQuyen.error ? 'LỖI: ' + String(datQuyen.error.message).slice(0, 90) : 'nhận'}`,
    ].join(' · ');

    /* ── 4 · BA CHÂN ────────────────────────────────────────────────────────────────────────── */
    const banMotChan = async (ten, url, nhan) => {
      const truoc = demPreset(thuMucPreset).length;
      const moc = suKien.length;
      const nLog = logEngine.length;

      await goi('Page.navigate', { url });
      let dieuHuongOk = false;
      try {
        await cho(async () => {
          const r = await goi('Runtime.evaluate', { expression: 'location.href + "|" + document.readyState', returnByValue: true });
          const v = String(r.result?.result?.value ?? '');
          return v.includes(url.slice(0, 24)) && v.endsWith('complete');
        }, 25_000, `trang ${ten} nạp xong`);
        dieuHuongOk = true;
      } catch (e) {
        bang.push({ ten, url, nap: 'KHÔNG NẠP ĐƯỢC: ' + String(e.message).slice(0, 90) });
        return;
      }

      /* ĐÚNG hai phát đạn của phép đo 06/09. `text/plain` để request là "simple" — không
         preflight, `do_OPTIONS` không bao giờ được hỏi ý kiến. */
      const bieu = `(async () => {
        const u = ${JSON.stringify(URL_GHI)};
        const th = (n) => JSON.stringify({section:'color', name:n, values:{a:1}});
        const o = {};
        try { const r = await fetch(u, {method:'POST', mode:'no-cors',
                headers:{'Content-Type':'text/plain'}, body: th('LNA-${nhan}-NOCORS')});
              o.nocors = 'type=' + r.type + ' status=' + r.status; }
        catch (e) { o.nocors = 'NÉM: ' + (e && e.message || e); }
        try { const r = await fetch(u, {method:'POST',
                headers:{'Content-Type':'text/plain'}, body: th('LNA-${nhan}-CORS')});
              o.cors = 'status=' + r.status; }
        catch (e) { o.cors = 'NÉM: ' + (e && e.message || e); }
        return JSON.stringify(o);
      })()`;
      const r = await goi('Runtime.evaluate', { expression: bieu, awaitPromise: true, returnByValue: true });
      const phiaTrang = r.result?.exceptionDetails
        ? { loi: (r.result.exceptionDetails.exception?.description ?? r.result.exceptionDetails.text ?? '').slice(0, 200) }
        : JSON.parse(r.result?.result?.value ?? '{}');

      await nghi(600);                       // handler ghi đĩa xong rồi hãy đếm

      const sau = demPreset(thuMucPreset);
      /* CHỈ NHỮNG SỰ KIỆN CỦA CHÍNH HAI PHÁT ĐẠN. Lọc theo `requestId` đã thấy trỏ vào URL
         engine — không lọc thì `favicon.ico` hay ping của example.com cũng vào bảng và một
         `ERR_ABORTED` lạc chỗ trông y hệt một cú chặn thật. */
      const cua = new Set();
      for (const m of suKien.slice(moc)) {
        if (m.method === 'Network.requestWillBeSent' && String(m.params.request?.url ?? '').startsWith(URL_GHI)) {
          cua.add(m.params.requestId);
        }
      }
      const chan = suKien.slice(moc)
        .filter((m) => m.method === 'Network.loadingFailed' && cua.has(m.params.requestId))
        .map((m) => [m.params.blockedReason, m.params.corsErrorStatus?.corsError, m.params.errorText]
          .filter(Boolean).join('/'));
      /* Lời của CHÍNH Chrome. Đây là chỗ duy nhất nói ra «vì sao»: LNA, PNA, mixed-content hay
         CSP đều để lại một câu khác nhau ở đây, trong khi phía trang chỉ có đúng một câu
         «Failed to fetch» cho cả bốn. */
      const chromeNoi = suKien.slice(moc)
        .filter((m) => m.method === 'Log.entryAdded')
        .map((m) => String(m.params.entry?.text ?? ''))
        .filter((t) => t.includes(String(congEngine)) || /local network|private network|mixed|CSP|insecure/i.test(t))
        .map((t) => t.slice(0, 260));
      const engineNoi = logEngine.slice(nLog).filter((d) => d.includes('chặn') || d.includes('origin lạ'));

      bang.push({
        ten, url, nap: dieuHuongOk ? 'ok' : '—',
        fileMoi: sau.length - truoc,
        tenFile: sau.filter((f) => f.includes(nhan.toLowerCase()) || f.toUpperCase().includes(nhan)),
        phiaTrang,
        chromeChan: [...new Set(chan)],
        chromeNoi: [...new Set(chromeNoi)],
        soPhatRaKhoiChrome: cua.size,
        engineNoi: engineNoi.map((d) => d.replace(/^\[[^\]]*\]\s*/, '')),
      });
    };

    await banMotChan('A · loopback (ĐỐI CHỨNG DƯƠNG)', `http://127.0.0.1:${congTrang}/`, 'A');
    await banMotChan('B · file:// (origin null)', `file://${duongFile}`, 'B');
    await banMotChan('C · https CÔNG KHAI', TRANG_HTTPS, 'C');

    /* ── 5 · BẢNG ───────────────────────────────────────────────────────────────────────────── */
    const A = bang.find((d) => d.ten.startsWith('A'));
    if (!A || A.fileMoi < 1) {
      hongMayDo = 'ĐỐI CHỨNG DƯƠNG (chân A) không ghi được file nào — MÁY ĐO HỎNG, VỨT CẢ LƯỢT.';
    }

    console.log('');
    console.log('══════════════════════════════════════════════════════════════════════════════');
    console.log(`ĐO N56 — trang https công khai có ghi được vào engine không   (${new Date().toISOString().slice(0, 16)})`);
    console.log('══════════════════════════════════════════════════════════════════════════════');
    console.log(`Chrome      : ${(loiChrome.match(/Chrome\/[\d.]+/) ?? [''])[0] || CHROME}`);
    console.log(`Chế độ      : ${process.env.LNA_HIEN ? 'CỬA SỔ THẬT' : 'headless=new'} · cửa ghi ${TAT_CUA ? 'ĐÃ THÁO (đối chứng đỏ)' : 'BẬT'} · lớp chặn LNA của Chrome ${process.env.LNA_TAT_CHAN === '1' ? 'ĐÃ TẮT' : 'nguyên'}`);
    console.log(`Engine      : 127.0.0.1:${congEngine}   preset → ${thuMucPreset}`);
    console.log(`Quyền LNA   : ${noiVeQuyen}`);
    console.log('');
    for (const d of bang) {
      console.log(`── ${d.ten}`);
      console.log(`   trang        ${d.url}`);
      if (d.nap !== 'ok') { console.log(`   NẠP          ${d.nap}`); continue; }
      console.log(`   ① ĐĨA        ${d.fileMoi} file mới${d.tenFile.length ? `  ${d.tenFile.join(' ')}` : ''}`);
      console.log(`   ② CHROME     ${d.soPhatRaKhoiChrome}/2 phát rời được Chrome · ${d.chromeChan.length ? d.chromeChan.join(' · ') : 'không phát nào bị huỷ'}`);
      for (const t of d.chromeNoi) console.log(`                Chrome nói: ${t}`);
      console.log(`   ③ ENGINE     ${d.engineNoi.length ? d.engineNoi.join(' | ') : '(engine không thấy request nào bị chặn)'}`);
      console.log(`   phía trang   no-cors: ${d.phiaTrang.nocors ?? d.phiaTrang.loi} · cors: ${d.phiaTrang.cors ?? ''}`);
    }
    console.log('');
    if (hongMayDo) { console.log('✗ ' + hongMayDo); process.exitCode = 2; }
    else console.log('✓ đối chứng dương xanh — ba chân trên đo cùng một máy đo, cùng một lượt.');
  } finally {
    for (const f of donDep.reverse()) { try { f(); } catch { /* dọn tới cùng */ } }
  }
}

main().catch((e) => { console.error('✗ ' + (e?.stack ?? e)); process.exitCode = 1; });
