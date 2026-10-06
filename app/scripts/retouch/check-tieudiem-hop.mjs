#!/usr/bin/env node
/**
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * GATE `check:hop:tieudiem` — TAB THẬT TRONG BỐN POPUP, CHROME THẬT (ASTRA-AUD-007 mục C, 06/09)
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 *
 * WHY THIS FILE EXISTS. A check that fires `new KeyboardEvent('keydown', {key:'Tab'})` asks the wrong
 * question: a SYNTHETIC event carries no browser default action, focus never moves, and all it measures
 * is «did the app's handler call preventDefault». The user's question is different: «after Tabbing to
 * the end of the dialog, is focus still inside it». With real keys the answer before the fix was NO —
 * pin the «?» dot at the foot of the Export dialog and press Tab: step 1 «Huỷ», step 2 «Xuất 2 ảnh»,
 * STEP 3 LANDS ON THE BACKGROUND.
 *
 * Nên gate này gõ phím qua `Input.dispatchKeyEvent` của CDP — đúng đường một cú gõ thật đi, CÓ
 * hành vi mặc định — rồi đọc `document.activeElement` sau TỪNG nhịp. «Xanh» ở đây nghĩa là chuỗi
 * Tab thật vẫn nằm trong tấm hộp, không phải nghĩa một handler đã chạy.
 *
 * ĐỐI CHỨNG ĐỎ (bắt buộc, phép cuối): cùng máy đo ấy chạy trên một MODAL GIẢ tự dựng trong trang
 * — `role="dialog" aria-modal="true"` nhưng KHÔNG có bẫy nào. Nó PHẢI thoát ra nền. Nếu nó cũng
 * «xanh» thì máy đo đang mù và cả gate vô nghĩa — đúng cái bệnh của phép cũ, và phép này là thứ
 * duy nhất phát hiện được nó từ bên trong.
 *
 * BỐN POPUP, không thiếu cái nào:
 *   xuat · taomoi · collage   → Retouch, mở bằng NÚT THẬT (`chup-man.html?hop=`)
 *   render (Xuất video)       → Fast Cut, mở bằng fixture store vì nút thật đọc
 *                               `engine.capabilities.canCut` — cờ chỉ bật trong bản Tauri; xem
 *                               khối `hop === 'render'` của `chup-man.html`.
 *
 * §O — MÁY ĐẠI CA LÀ MÁY SẢN XUẤT: vite + Chrome bị giết theo NHÓM tiến trình ở `finally`.
 * Cổng RIÊNG (5209/9349) để chạy song song với các gate Chrome khác.
 */
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { platform, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chonCongMangRoi } from '../cong-mang.mjs';
import { moViteBanDo } from '../vite-ban-do.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const APP = resolve(HERE, '..', '..');
let PORT = Number(process.env.PORT ?? 5209);
let CDP = Number(process.env.CDP_PORT ?? 9349);
const CHROME_THEO_HE = {
  darwin: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  win32: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  linux: '/usr/bin/google-chrome',
};
const CHROME = process.env.CHROME_BIN ?? CHROME_THEO_HE[platform()] ?? 'google-chrome';

/** Bốn popup: [khoá hộp, workspace, có mở được bằng nút thật không]. */
const BON_HOP = [
  ['xuat', 'retouch'],
  ['taomoi', 'retouch'],
  ['collage', 'retouch'],
  ['render', 'cut'],
];

const ket = [];
const ghi = (ok, ten, chi = '') => {
  ket.push({ ok, ten, chi });
  console.log(`  ${ok ? '✓' : '✗'} ${ten}${chi ? ` — ${chi}` : ''}`);
};

const nghi = (ms) => new Promise((r) => setTimeout(r, ms));
async function cho(hoi, hanMs, ten) {
  const het = Date.now() + hanMs;
  let cuoi = '';
  while (Date.now() < het) {
    try { if (await hoi()) return true; } catch (e) { cuoi = String(e).slice(0, 200); }
    await nghi(250);
  }
  throw new Error(`Chờ quá ${hanMs} ms: ${ten} ${cuoi}`);
}

/* ══════════════════════════════════════════════════════════════════════════════════════════════
   PHẦN TĨNH — AI ĐƯỢC KHAI «GIỮ TIÊU ĐIỂM»
   ══════════════════════════════════════════════════════════════════════════════════════════════
   Luật của bản vá: chỉ lớp TỰ quản một vòng Tab mới được lấy phím Tab của hộp bên dưới, và trong
   app hiện đúng một lớp như thế — chính `DialogShell`. Phép này canh để lần sau không ai thêm
   `useNganXep(open, esc, true)` cho một popover không có bẫy: làm thế là mở lại đúng cái cửa mà
   mũi này vừa đóng, và không một phép trình duyệt nào ở dưới bắt được (popover ấy có thể chưa
   nằm trong bốn hộp đang đo). */
function kiemTinh() {
  const nguon = join(APP, 'src', 'components', 'ui');
  const shell = readFileSync(join(nguon, 'DialogShell.tsx'), 'utf8');
  ghi(
    /NGAN_XEP\.push\(\{\s*the:\s*tieuDeId,\s*giuTieuDiem:\s*true\s*\}\)/.test(shell),
    'tĩnh · DialogShell đẩy thẻ GIỮ TIÊU ĐIỂM',
  );
  ghi(
    /if \(dinhGiuTieuDiem\(\)\?\.the !== tieuDeId\) return;/.test(shell)
      && /if \(dinhSo\(\)\?\.the !== tieuDeId\) return;/.test(shell),
    'tĩnh · Tab hỏi dinhGiuTieuDiem, Escape vẫn hỏi đỉnh sổ',
  );
  const goiKhac = [];
  for (const f of ['InfoDot.tsx', 'ConfirmPopover.tsx', '../ColorPickerPopover.tsx']) {
    const s = readFileSync(join(nguon, f), 'utf8');
    for (const m of s.matchAll(/useNganXep\(([^;]*?)\)\s*;/gs)) goiKhac.push([f, m[1]]);
  }
  const thua = goiKhac.filter(([, arg]) => arg.split(',').length > 2);
  ghi(
    goiKhac.length === 3 && thua.length === 0,
    'tĩnh · ba lớp popover KHÔNG khai giữ tiêu điểm',
    `${goiKhac.length} lời gọi, ${thua.length} khai thừa`,
  );
}

async function main() {
  kiemTinh();

  const donDep = [];
  try {
    /* 12/09 — dựng qua `scripts/vite-ban-do.mjs` thay cho `spawn('npx', ['vite'…])`:
       (a) KHÔNG canh file. Một cú lưu file BẤT KỲ trong kho làm vite bắt trang nạp lại GIỮA lúc
           đo, mục tiêu CDP biến mất và lượt chạy chết — con bug đã dựng lại được (xem file ấy).
       (b) KHÔNG đẻ tiến trình con, nên không có gì để rò trên máy sản xuất của Boss (§O).
       (c) A SEPARATE DEP CACHE PER PORT (§C-35 of `docs/BAY-NATIVE.md`): without its own
           `SKY_VITE_CACHE` a driver shares `node_modules/.vite` with the open dev build.
       (d) Cổng mạng hỏi hệ chứ không nướng cứng 5209. */
    const may = await moViteBanDo({ goc: APP, congUaThich: PORT });
    PORT = may.cong;
    donDep.push(may.dong);
    CDP = await chonCongMangRoi(CDP);
    await cho(async () => (await fetch(`http://localhost:${PORT}/scripts/chup-man.html`)).ok, 180_000, 'vite lên');

    const hoSo = mkdtempSync(join(tmpdir(), 'tieudiem-hop-'));
    donDep.push(() => rmSync(hoSo, { recursive: true, force: true }));
    const chrome = spawn(CHROME, [
      `--remote-debugging-port=${CDP}`, `--user-data-dir=${hoSo}`,
      '--no-first-run', '--no-default-browser-check', '--disable-extensions',
      '--disable-background-networking', '--disable-component-update', '--disable-sync',
      '--mute-audio', '--hide-scrollbars', '--headless=new', '--window-size=1200,820',
      'about:blank',
    ], { stdio: ['ignore', 'ignore', 'ignore'], detached: true });
    donDep.push(() => { try { process.kill(-chrome.pid, 'SIGKILL'); } catch { chrome.kill('SIGKILL'); } });

    let muc = null;
    await cho(async () => {
      const ds = await (await fetch(`http://127.0.0.1:${CDP}/json/list`)).json();
      muc = ds.find((x) => x.type === 'page');
      return Boolean(muc?.webSocketDebuggerUrl);
    }, 60_000, 'Chrome mở');

    const ws = new WebSocket(muc.webSocketDebuggerUrl);
    donDep.push(() => ws.close());
    await new Promise((ok, thoi) => {
      ws.addEventListener('open', ok, { once: true });
      ws.addEventListener('error', () => thoi(new Error('CDP không mở')), { once: true });
    });
    let idLenh = 0;
    const dangCho = new Map();
    ws.addEventListener('message', (e) => {
      const m = JSON.parse(e.data);
      if (m.id && dangCho.has(m.id)) { dangCho.get(m.id)(m); dangCho.delete(m.id); }
    });
    /* LỖI GIAO THỨC CDP PHẢI NÓI THẬT (12/09, mũi L) — gói `{id, error:{…}}` mà trả thẳng thì
       chỗ gọi chết bằng `TypeError: … reading 'result'`, một câu không nói gì về nguyên nhân.
       Xem `chrome/chay-ban-can.mjs` cùng ngày: thủ phạm thật là «Inspected target navigated or
       closed» mà phải cắm log tay mới thấy. */
    const goi = (method, params = {}) => new Promise((ok, thoi) => {
      const id = ++idLenh;
      dangCho.set(id, (m) => {
        if (m.error) thoi(new Error(`CDP ${method} lỗi: ${JSON.stringify(m.error)}`));
        else ok(m);
      });
      ws.send(JSON.stringify({ id, method, params }));
    });
    const danh = async (bieu) => {
      const r = await goi('Runtime.evaluate', { expression: bieu, returnByValue: true, awaitPromise: true });
      if (r.result?.exceptionDetails) {
        throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 300));
      }
      return r.result?.result?.value;
    };
    const json = async (bieu) => JSON.parse(await danh(bieu));

    await goi('Page.enable');
    await goi('Runtime.enable');
    await goi('Emulation.setDeviceMetricsOverride', { width: 1024, height: 700, deviceScaleFactor: 1, mobile: false });

    /* MỘT NHỊP PHÍM THẬT. `rawKeyDown` + `keyUp` với mã phím gốc là đúng cặp Chrome dịch thành
       «người dùng vừa gõ» — có hành vi mặc định, nên Tab DI CHUYỂN tiêu điểm. Đây là điểm khác
       duy nhất mà cũng là toàn bộ giá trị của gate này so với phép cũ. */
    const phim = async (key, shift = false) => {
      const ma = key === 'Tab' ? 9 : 27;
      const chung = { key, code: key, windowsVirtualKeyCode: ma, nativeVirtualKeyCode: ma, modifiers: shift ? 8 : 0 };
      await goi('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...chung });
      await goi('Input.dispatchKeyEvent', { type: 'keyUp', ...chung });
      await nghi(40);
    };

    /**
     * Mở một hộp, THỬ LẠI tối đa ba lượt.
     *
     * Không phải để che một lỗi thật: lượt chạm đầu tiên vào một cây module mới (hoặc lượt sau
     * khi `package.json` đổi, thứ xoá cache tối ưu dependency của vite) làm vite BẮT trang nạp
     * lại giữa chừng — cú `.click()` của trang chụp rơi vào một header chưa dựng xong và trang
     * tự treo biển `LOI:khong-thay-nut-…`. Đó là một lượt phải bỏ, không phải một kết quả. Cùng
     * lẽ với khối «THỬ LẠI ĐÚNG MỘT LẦN» của `scripts/design/chay-cove-that.mjs`; hết ba lượt
     * vẫn hỏng thì để nó ném, vì lúc ấy nó là lỗi thật.
     */
    const moHop = async (hop, man) => {
      const url = `http://localhost:${PORT}/scripts/chup-man.html?man=${man}&theme=dark&w=1024&h=700&seed=2&hop=${hop}`;
      let cuoi = null;
      for (let lan = 1; lan <= 3; lan += 1) {
        await goi('Page.navigate', { url });
        try {
          await cho(async () => {
            const s = String(await danh('document.title'));
            if (s.startsWith('LOI:')) throw new Error(s);
            return s.startsWith('XONG:');
          }, lan === 1 ? 45_000 : 90_000, `mở hộp ${hop}`);
          return;
        } catch (e) {
          cuoi = e;
          console.log(`    … lượt ${lan} hỏng (${String(e).slice(0, 60)}) — mở lại`);
          await nghi(1500);
        }
      }
      throw cuoi;
    };

    /* Đọc trạng thái sau MỖI nhịp: tiêu điểm còn trong tấm hộp không, và nó đang ở đâu. */
    const DOC = `(() => {
      const f = document.querySelector('iframe'); const d = f.contentDocument;
      const tam = d.querySelector('[role="dialog"][aria-modal="true"]');
      const a = d.activeElement;
      return JSON.stringify({
        coHop: Boolean(tam),
        trongHop: Boolean(tam && a && tam.contains(a)),
        ten: !a ? 'null' : (a.getAttribute('aria-label') || (a.textContent||'').trim().slice(0,24) || a.tagName),
      });
    })()`;

    /** Gõ `soNhip` nhịp Tab, trả về nhịp ĐẦU TIÊN tiêu điểm ra khỏi hộp (null = không lần nào). */
    const diTab = async (soNhip, shift = false) => {
      for (let i = 1; i <= soNhip; i += 1) {
        await phim('Tab', shift);
        const s = await json(DOC);
        if (!s.trongHop) return { nhip: i, ten: s.ten };
      }
      return null;
    };

    /* HÂM MÁY: nạp app một lượt để vite gom xong dependency TRƯỚC khi đo. Lượt gom ấy bắt trang
       nạp lại giữa chừng, và một lần nạp lại giữa chừng là một phép đo phải bỏ. */
    await goi('Page.navigate', { url: `http://localhost:${PORT}/` });
    await cho(async () => Boolean(await danh('document.querySelector("header") !== null')), 120_000, 'app lên lần đầu');
    await nghi(1500);

    for (const [hop, man] of BON_HOP) {
      console.log(`\n▸ ${hop}`);
      await moHop(hop, man);

      /* 1+2 · VÒNG TAB HAI CHIỀU. Đi 2×số-nút+2 nhịp: đủ để vòng qua mép hộp HAI lần, tức phép
         này không thể xanh nhờ «chưa đi tới mép». */
      const cb = await json(`(() => {
        const f = document.querySelector('iframe'); const d = f.contentDocument; const w = f.contentWindow;
        const tam = d.querySelector('[role="dialog"][aria-modal="true"]');
        if (!tam) return JSON.stringify({ loi: 'khong-co-hop' });
        const SEL = 'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';
        const nut = Array.from(tam.querySelectorAll(SEL)).filter(n => n.getClientRects().length > 0);
        const cham = Array.from(tam.querySelectorAll('button[aria-label]'))
          .filter(b => /about|ước|về |vì sao|why|estimate/i.test(b.getAttribute('aria-label')));
        w.focus(); nut[0].focus();
        return JSON.stringify({ soNut: nut.length, soCham: cham.length });
      })()`);
      if (cb.loi) { ghi(false, `${hop} · mở được hộp`, cb.loi); continue; }
      ghi(true, `${hop} · mở được hộp`, `${cb.soNut} control · ${cb.soCham} chấm «?»`);

      /* §4.1 (audit Astra, 08/09) — «nhìn một lượt phải biết xuất cái gì, ĐI ĐÂU, chất lượng gì».
         Ba vế đầu đã có ở dòng chân từ trước; NƠI ĐẾN thì nằm trong thân, mà thân cuộn ở 1024×700
         nên nó trôi khỏi tầm mắt đúng lúc người ta sắp bấm nút. Phép này ghim nó Ở CHÂN — chỗ
         không bao giờ cuộn đi. Chỉ hỏi hộp Xuất ảnh: ba hộp kia không có nơi đến. */
      if (hop === 'xuat') {
        const chan = await json(`(() => {
          const f = document.querySelector('iframe'); const d = f.contentDocument;
          const tam = d.querySelector('[role="dialog"][aria-modal="true"]');
          const foot = tam && tam.lastElementChild;
          return JSON.stringify({ chu: foot ? (foot.textContent || '').replace(/\\s+/g, ' ').trim() : '' });
        })()`);
        ghi(/→/.test(chan.chu), 'xuat · dòng chân nói NƠI ĐẾN (§4.1)', chan.chu.slice(0, 110));
      }

      /* ══════════════════════════════════════════════════════════════════════════════════
         §4.3 (audit Astra, 08/09) — «footer hành động luôn tiếp cận được, không che trường cuối»
         ══════════════════════════════════════════════════════════════════════════════════
         Phép «Tab không thoát khỏi hộp» ở dưới trả lời một câu KHÁC: nó chứng minh tiêu điểm
         không rơi ra nền, chứ không chứng minh người dùng ĐI TỚI ĐƯỢC nút chính. Một hộp bẫy
         tiêu điểm hoàn hảo mà nút Xuất nằm dưới một mép cắt vẫn là một hộp không dùng được bằng
         bàn phím. Hai phép dưới đây hỏi đúng hai câu ấy, ở 1024×700 — cỡ cửa sổ nhỏ nhất app
         cho phép, tức cỡ mà mép cắt xuất hiện.

         Cách đo: cuộn THÂN xuống đáy (chỗ dễ bị che nhất), rồi so mép dưới của control cuối
         trong thân với mép TRÊN của chân hộp. Chồng nhau = chân đang che.

         HAI CÁI BẪY ĐÃ ĐẠP PHẢI Ở LƯỢT CHẠY ĐẦU, ghi lại vì cả hai đều làm gate ĐỎ OAN:

         (1) Khi thân KHÔNG cuộn, bản đầu lấy control cuối trong CẢ TẤM HỘP — mà phần tử cuối
             cùng của cả tấm hộp chính là nút trong CHÂN. Thành ra phép so trở thành «chân có
             che chính nó không», và câu trả lời luôn là CÓ. Hộp Xuất ảnh đỏ vì đúng lỗi này,
             không phải vì app sai. Nay `trongThan` loại thẳng mọi thứ nằm trong `chan`.

         (2) «Thân không cuộn ⇒ không có gì để che ⇒ xanh» là một phép thử tự bào chữa: nó xanh
             đúng ở cái ca không hỏi được gì. Nếu ở 1024×700 thân chưa cuộn thì BÓP chiều cao
             khung xuống 520 px cho tới khi nó cuộn — rồi mới hỏi. Chỉ khi bóp hết cỡ mà vẫn
             không cuộn thì mới nhận là ca rỗng, và nói rõ ra là ca rỗng. */
      const che = await json(`(() => {
        const f = document.querySelector('iframe'); const d = f.contentDocument;
        const tam = d.querySelector('[role="dialog"][aria-modal="true"]');
        if (!tam) return JSON.stringify({ loi: 'khong-co-hop' });
        const SEL = 'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';
        const timCuon = () => Array.from(tam.querySelectorAll('*'))
          .filter(e => { const cs = getComputedStyle(e); return /auto|scroll/.test(cs.overflowY) && e.scrollHeight > e.clientHeight + 4; })
          .sort((a, b) => b.clientHeight - a.clientHeight)[0];
        // Chân = phần tử con CUỐI của tấm hộp; thân = vùng cuộn lớn nhất trong hộp.
        const chan = tam.lastElementChild;
        const caoCu = f.style.height;
        let vungCuon = timCuon();
        let daBop = 0;
        /* Bẫy (2): chưa cuộn thì bóp khung cho tới khi cuộn — ca rỗng không trả lời được gì. */
        for (const cao of [560, 520, 460]) {
          if (vungCuon) break;
          f.style.height = cao + 'px';
          void f.getBoundingClientRect().height;   // ép bố cục lại ngay, không đợi khung sau
          daBop = cao;
          vungCuon = timCuon();
        }
        if (vungCuon) vungCuon.scrollTop = vungCuon.scrollHeight;
        /* Bẫy (1): loại mọi thứ nằm TRONG chân — nếu không, «control cuối của thân» chính là nút
           của chân, và phép so hoá ra «chân có che chính nó không» (luôn CÓ). */
        const trongThan = Array.from((vungCuon || tam).querySelectorAll(SEL))
          .filter(n => n.getClientRects().length > 0 && !(chan && chan.contains(n)));
        const cuoi = trongThan[trongThan.length - 1];
        const rC = cuoi ? cuoi.getBoundingClientRect() : null;
        const rF = chan ? chan.getBoundingClientRect() : null;
        // Nút CHÍNH của chân: nút cuối cùng trong chân (Tạo / Xuất / Dựng).
        const nutChinh = chan ? Array.from(chan.querySelectorAll('button')).pop() : null;
        const ra = {
          coVungCuon: !!vungCuon,
          daBop,
          cuoiDay: rC ? Math.round(rC.bottom) : null,
          chanDinh: rF ? Math.round(rF.top) : null,
          che: !!(rC && rF && rC.bottom > rF.top + 1),
          nutChinh: nutChinh ? (nutChinh.textContent || '').trim().slice(0, 24) : null,
        };
        f.style.height = caoCu;                    // TRẢ LẠI cỡ khung — còn 40 phép chạy sau đây
        return JSON.stringify(ra);
      })()`);
      if (!che.loi) {
        const oCo = che.daBop ? ` (bóp khung còn ${che.daBop}px cho thân chịu cuộn)` : '';
        ghi(!che.che, `${hop} · chân hộp KHÔNG che control cuối của thân (§4.3)`,
          che.coVungCuon
            ? `control cuối đáy ${che.cuoiDay} · chân đỉnh ${che.chanDinh}${oCo}`
            : 'thân KHÔNG cuộn kể cả khi bóp còn 460px — ca rỗng, phép này không hỏi được gì');
        ghi(!!che.nutChinh, `${hop} · chân có nút chính đọc được tên`, String(che.nutChinh));

        /* ĐỐI CHỨNG ĐỎ CỦA CHÍNH PHÉP §4.3 — một phép chỉ biết xanh là một phép không canh gì.
           Hai lần đỏ lúc dựng phép này đều là đỏ OAN (máy đo sai), nên chúng KHÔNG chứng minh
           được nó bắt được ca che THẬT. Nên tự dựng một ca che: bơm chiều cao chân lên 260 px để
           nó trùm lên thân, hỏi lại, rồi trả chân về cũ. Không lật sang `che` = phép này mù. */
        if (hop === 'xuat') {
          const doi = await json(`(() => {
            const f = document.querySelector('iframe'); const d = f.contentDocument;
            const tam = d.querySelector('[role="dialog"][aria-modal="true"]');
            if (!tam) return JSON.stringify({ loi: 'khong-co-hop' });
            const chan = tam.lastElementChild;
            const SEL = 'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';
            const cuOn = chan.style.cssText;
            chan.style.cssText = cuOn + ';position:fixed;left:0;right:0;bottom:0;height:260px;z-index:99';
            void chan.getBoundingClientRect().height;
            const than = Array.from(tam.querySelectorAll(SEL))
              .filter(n => n.getClientRects().length > 0 && !chan.contains(n));
            const cuoi = than[than.length - 1];
            const rC = cuoi ? cuoi.getBoundingClientRect() : null;
            const rF = chan.getBoundingClientRect();
            const che = !!(rC && rC.bottom > rF.top + 1);
            chan.style.cssText = cuOn;             // TRẢ CHÂN VỀ CŨ, không để lại vết
            return JSON.stringify({ che });
          })()`);
          ghi(doi.che === true, `${hop} · đối chứng đỏ §4.3 — chân cao 260px PHẢI bị bắt là che`,
            doi.che === true ? 'phép có mắt: dựng ca che thì nó đỏ' : 'PHÉP MÙ — dựng ca che mà vẫn xanh');
        }
      }

      let ra = await diTab(cb.soNut * 2 + 2);
      ghi(!ra, `${hop} · vòng Tab giữ trong hộp`, ra ? `THOÁT ở nhịp ${ra.nhip} → ${ra.ten}` : `${cb.soNut * 2 + 2} nhịp`);

      await danh(`(() => { const f=document.querySelector('iframe'); const d=f.contentDocument; const w=f.contentWindow;
        const tam=d.querySelector('[role="dialog"][aria-modal="true"]');
        const SEL='a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';
        w.focus(); tam.querySelector(SEL).focus(); return 1; })()`);
      ra = await diTab(cb.soNut + 2, true);
      ghi(!ra, `${hop} · vòng Shift+Tab giữ trong hộp`, ra ? `THOÁT ở nhịp ${ra.nhip} → ${ra.ten}` : `${cb.soNut + 2} nhịp`);

      /* 3 · TIÊU ĐIỂM ĐANG Ở NGOÀI (người dùng vừa bấm scrim) — một nhịp Tab phải KÉO VỀ hộp. */
      const coNgoai = await json(`(() => {
        const f = document.querySelector('iframe'); const d = f.contentDocument; const w = f.contentWindow;
        const tam = d.querySelector('[role="dialog"][aria-modal="true"]');
        const ngoai = Array.from(d.querySelectorAll('button')).find(b => !tam.contains(b) && b.getClientRects().length > 0);
        if (ngoai) { w.focus(); ngoai.focus(); }
        return JSON.stringify({ co: Boolean(ngoai) });
      })()`);
      if (coNgoai.co) {
        await phim('Tab');
        const s = await json(DOC);
        ghi(s.trongHop, `${hop} · Tab từ nền kéo về hộp`, s.ten);
      } else {
        ghi(false, `${hop} · Tab từ nền kéo về hộp`, 'không tìm được nút nền để đứng');
      }

      /* 4+5 · TOOLTIP GHIM — ĐÚNG CA CỦA ASTRA-AUD-007. Ghim chấm «?» CUỐI hộp rồi đi hết vòng.
         Trước bản vá, ca này thoát ra nền ở nhịp 3. */
      if (cb.soCham > 0) {
        const gh = await json(`(async () => {
          const f = document.querySelector('iframe'); const d = f.contentDocument; const w = f.contentWindow;
          const tam = d.querySelector('[role="dialog"][aria-modal="true"]');
          const cham = Array.from(tam.querySelectorAll('button[aria-label]'))
            .filter(b => /about|ước|về |vì sao|why|estimate/i.test(b.getAttribute('aria-label')));
          const dot = cham[cham.length - 1];
          dot.click(); w.focus(); dot.focus();
          await new Promise(r => setTimeout(r, 120));
          return JSON.stringify({ ten: dot.getAttribute('aria-label'), moTooltip: Boolean(d.querySelector('[role="tooltip"]')) });
        })()`);
        ghi(gh.moTooltip, `${hop} · ghim chấm «?» mở tooltip`, gh.ten);
        ra = await diTab(cb.soNut + 3);
        ghi(!ra, `${hop} · tooltip ghim · Tab giữ trong hộp`, ra ? `THOÁT ở nhịp ${ra.nhip} → ${ra.ten}` : `${cb.soNut + 3} nhịp`);

        const gh2 = await json(`(async () => {
          const f = document.querySelector('iframe'); const d = f.contentDocument; const w = f.contentWindow;
          const tam = d.querySelector('[role="dialog"][aria-modal="true"]');
          const cham = Array.from(tam.querySelectorAll('button[aria-label]'))
            .filter(b => /about|ước|về |vì sao|why|estimate/i.test(b.getAttribute('aria-label')));
          const dot = cham[cham.length - 1];
          dot.click(); w.focus(); dot.focus();
          await new Promise(r => setTimeout(r, 120));
          return JSON.stringify({ moTooltip: Boolean(d.querySelector('[role="tooltip"]')) });
        })()`);
        ra = gh2.moTooltip ? await diTab(cb.soNut + 3, true) : { nhip: 0, ten: 'không ghim lại được' };
        ghi(!ra, `${hop} · tooltip ghim · Shift+Tab giữ trong hộp`, ra ? `THOÁT ở nhịp ${ra.nhip} → ${ra.ten}` : `${cb.soNut + 3} nhịp`);
      } else {
        ghi(true, `${hop} · không có chấm «?» — ca tooltip không áp dụng`);
      }

      /* 6 · ESCAPE VẪN ĐÓNG HỘP. Bản vá đụng vào sổ ngăn xếp; phép này canh nó không đụng Escape. */
      await danh(`(() => { const f=document.querySelector('iframe'); const w=f.contentWindow; const d=f.contentDocument;
        const tam=d.querySelector('[role="dialog"][aria-modal="true"]');
        const SEL='a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';
        w.focus(); tam.querySelector(SEL).focus(); return 1; })()`);
      await phim('Escape'); // tầng 1 nuốt tooltip nếu còn ghim
      await phim('Escape');
      const sauEsc = await json(DOC);
      ghi(!sauEsc.coHop, `${hop} · Escape đóng hộp`, sauEsc.coHop ? 'hộp còn mở' : '');
    }

    /* ══════════════════════════════════════════════════════════════════════════════════════════
       LỚP CHỈ-NHẬN-ESCAPE ĐANG MỞ: POPOVER MÀU TRONG «TÀI LIỆU MỚI»
       ══════════════════════════════════════════════════════════════════════════════════════════
       Đây là ca tách riêng khỏi tooltip vì nó KHÔNG tự bỏ ghim khi mất tiêu điểm — nó ở lại
       trong sổ suốt lượt đo, nên nó hỏi thẳng câu của bản vá: một lớp không giữ tiêu điểm mà
       đứng đỉnh sổ thì hộp CÓ còn bẫy Tab không. And the two-level Escape must stay intact: the
       first press closes the colour panel and the dialog stays; only the second closes the dialog. */
    console.log('\n▸ taomoi · popover màu (lớp chỉ-nhận-Escape)');
    await moHop('taomoi', 'retouch');
    const mau = await json(`(async () => {
      const f = document.querySelector('iframe'); const d = f.contentDocument; const w = f.contentWindow;
      const doi = (ms) => new Promise(r => setTimeout(r, ms));
      const tam = d.querySelector('[role="dialog"][aria-modal="true"]');
      const bam = (el) => { el.dispatchEvent(new w.MouseEvent('mousedown',{bubbles:true})); el.dispatchEvent(new w.MouseEvent('mouseup',{bubbles:true})); el.click(); };
      const nutMau = Array.from(tam.querySelectorAll('button')).find(b => /^m[àa]u$/i.test((b.textContent||'').trim()));
      if (!nutMau) return JSON.stringify({ loi: 'khong-thay-nut-Mau' });
      bam(nutMau); await doi(250);
      const mo = Array.from(tam.querySelectorAll('button')).find(b => /#/.test(b.textContent||'') || /^m[àa]u\\s/i.test(b.getAttribute('aria-label')||''));
      if (!mo) return JSON.stringify({ loi: 'khong-thay-nut-mo-bang-mau' });
      bam(mo); await doi(350);
      const SEL='a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';
      const nut = Array.from(tam.querySelectorAll(SEL)).filter(n => n.getClientRects().length>0);
      w.focus(); nut[nut.length-1].focus();
      return JSON.stringify({ soHopThoai: tam.ownerDocument.querySelectorAll('[role="dialog"]').length, soNut: nut.length });
    })()`);
    if (mau.loi) {
      ghi(false, 'taomoi · mở được popover màu', mau.loi);
    } else {
      ghi(mau.soHopThoai > 1, 'taomoi · mở được popover màu', `${mau.soHopThoai} role=dialog · ${mau.soNut} control`);
      const raMau = await diTab(6);
      ghi(!raMau, 'taomoi · popover màu mở · Tab ở phần tử CUỐI vẫn trong hộp', raMau ? `THOÁT ở nhịp ${raMau.nhip} → ${raMau.ten}` : '6 nhịp');
      await phim('Escape');
      const t1 = await json(`(() => {
        const d = document.querySelector('iframe').contentDocument;
        return JSON.stringify({ coHop: Boolean(d.querySelector('[role="dialog"][aria-modal="true"]')), soHopThoai: d.querySelectorAll('[role="dialog"]').length });
      })()`);
      ghi(t1.coHop && t1.soHopThoai === 1, 'taomoi · Escape tầng 1 đóng popover, hộp còn', `còn ${t1.soHopThoai} role=dialog`);
      await phim('Escape');
      const t2 = await json(DOC);
      ghi(!t2.coHop, 'taomoi · Escape tầng 2 đóng hộp');
    }

    /* ══════════════════════════════════════════════════════════════════════════════════════════
       CONFIRMPOPOVER — ESCAPE ĐÓNG VÀ TRẢ TIÊU ĐIỂM VỀ NÚT CHÂM NGÒI
       ══════════════════════════════════════════════════════════════════════════════════════════
       Hộp xác nhận «Xoá mọi chỉnh sửa» trên header Retouch: đặt tiêu điểm vào nút Huỷ lúc mở, và
       nút ấy BỊ GỠ lúc đóng — nếu vỏ không trả, tiêu điểm rơi về `<body>` và cú Tab kế tiếp bắt
       đầu lại từ đầu tài liệu. */
    console.log('\n▸ ConfirmPopover (header Retouch)');
    await goi('Page.navigate', { url: `http://localhost:${PORT}/scripts/chup-man.html?man=retouch&theme=dark&w=1024&h=700&seed=2` });
    await cho(async () => String(await danh('document.title')).startsWith('XONG:'), 60_000, 'màn Retouch');
    const xn = await json(`(async () => {
      const f = document.querySelector('iframe'); const d = f.contentDocument; const w = f.contentWindow;
      const doi = (ms) => new Promise(r => setTimeout(r, ms));
      const nut = Array.from(d.querySelectorAll('button')).find(b =>
        /xo[áa] m[ọo]i ch[ỉi]nh s[ửu]a|clear all edits/i.test(b.getAttribute('aria-label') || b.title || (b.textContent||'')));
      if (!nut) return JSON.stringify({ loi: 'khong-thay-nut-xoa' });
      w.focus(); nut.focus(); nut.click(); await doi(300);
      const hop = nut.closest('div.relative');
      return JSON.stringify({ moRoi: Boolean(hop && hop.querySelector('button + button')), tenNut: (nut.textContent||'').trim().slice(0,20) });
    })()`);
    if (xn.loi) {
      ghi(false, 'ConfirmPopover · mở được hộp xác nhận', xn.loi);
    } else {
      ghi(xn.moRoi, 'ConfirmPopover · mở được hộp xác nhận', xn.tenNut);
      await phim('Escape');
      const sau = await json(`(() => {
        const d = document.querySelector('iframe').contentDocument;
        const a = d.activeElement;
        const nut = Array.from(d.querySelectorAll('button')).find(b =>
          /xo[áa] m[ọo]i ch[ỉi]nh s[ửu]a|clear all edits/i.test(b.getAttribute('aria-label') || b.title || (b.textContent||'')));
        return JSON.stringify({ veNut: a === nut, laBody: a === d.body, ten: !a ? 'null' : (a.getAttribute('aria-label') || (a.textContent||'').trim().slice(0,24) || a.tagName) });
      })()`);
      ghi(sau.veNut, 'ConfirmPopover · Escape trả tiêu điểm về nút châm ngòi', sau.ten);
    }

    /* ══════════════════════════════════════════════════════════════════════════════════════════
       ĐỐI CHỨNG ĐỎ — MÁY ĐO CÓ NHÌN THẤY MỘT CÚ THOÁT KHÔNG
       ══════════════════════════════════════════════════════════════════════════════════════════
       Dựng một modal GIẢ ngay trong trang: khai đủ `role="dialog" aria-modal="true"`, có ba nút,
       KHÔNG có bẫy nào. Cùng máy đo, cùng phím thật. Nó PHẢI thoát. Nếu nó không thoát thì mọi
       dấu ✓ ở trên là dấu của một máy đo mù — đúng cái bẫy mà phép cũ ở
       `r5/hethongthoai/kiem-tieudiem.mjs` đã sập vào. */
    console.log('\n▸ đối chứng đỏ');
    await danh(`(() => {
      const f = document.querySelector('iframe'); const d = f.contentDocument; const w = f.contentWindow;
      d.querySelectorAll('[role="dialog"]').forEach(x => x.remove());
      const gia = d.createElement('div');
      gia.setAttribute('role', 'dialog'); gia.setAttribute('aria-modal', 'true');
      gia.id = 'modal-gia';
      gia.style.cssText = 'position:fixed;left:40px;top:40px;width:300px;height:200px;background:#fff;z-index:999';
      gia.innerHTML = '<button>gia-1</button><button>gia-2</button><button>gia-3</button>';
      d.body.appendChild(gia);
      w.focus(); gia.querySelector('button').focus();
      return 1;
    })()`);
    const raGia = await diTab(6);
    ghi(Boolean(raGia), 'đối chứng đỏ · modal KHÔNG bẫy thì Tab PHẢI ra nền',
      raGia ? `thoát ở nhịp ${raGia.nhip} → ${raGia.ten}` : 'không thoát ⇒ MÁY ĐO MÙ');
  } finally {
    for (const f of donDep.reverse()) { try { f(); } catch { /* dọn tới cùng */ } }
  }
}

await main().catch((e) => { ghi(false, 'gate chạy tới cùng', String(e).slice(0, 200)); });

const do_ = ket.filter((x) => !x.ok);
console.log(`\n${do_.length === 0 ? '✓' : '✗'} check:hop:tieudiem — ${ket.length} phép, ${do_.length} ✗`);
if (do_.length > 0) {
  for (const x of do_) console.log(`   ✗ ${x.ten}${x.chi ? ` — ${x.chi}` : ''}`);
  process.exitCode = 1;
}
