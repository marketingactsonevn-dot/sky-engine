/**
 * NGƯỜI LÁI BÀN ĐO «NĂM CẢNH HỘP XUẤT» — dựng vite, mở CHROME THẬT ở ĐÚNG
 * 1024×700, chạy từng cảnh, chụp một tấm ảnh cho mỗi cảnh, in bảng, dọn sạch.
 *
 *   node scripts/retouch/chrome/chay-do-xuat.mjs
 *   WIN=1440,900 node scripts/retouch/chrome/chay-do-xuat.mjs     (cỡ khác)
 *   DO_XUAT_HIEN=1 node scripts/retouch/chrome/chay-do-xuat.mjs   (mở cửa sổ thật để nhìn)
 *
 * ================================================================================================
 * VÌ SAO 1024×700 LÀ MỘT CON SỐ CHỨ KHÔNG PHẢI MỘT GU
 * ================================================================================================
 * `max-h-dialog` = `92vh / --ui-zoom` (src/index.css). Ở cửa sổ 700px cao, trần của MỌI hộp
 * thoại là 644px. Đó là con số mà chú thích trong `ExportDialog.tsx` đã hai lần lấy làm mốc
 * («634 vừa · 648 > trần 644 phải cuộn»). 1024×700 is the smallest window every dialog must fit,
 * with a pinned footer (`LUAT-GIAO-DIEN.md` §Q13). So this bench measures the threshold the
 * dialogs were designed against, not an arbitrary size.
 *
 * KHUNG NHÌN ÉP BẰNG `Emulation.setDeviceMetricsOverride`, KHÔNG PHẢI BẰNG `--window-size`:
 * cờ dòng lệnh đặt cỡ CỬA SỔ, còn thứ `92vh` đọc là cỡ KHUNG NHÌN — hai số ấy lệch nhau đúng
 * bằng phần vỏ trình duyệt, và ở chế độ có cửa sổ thật (`DO_XUAT_HIEN=1`) phần vỏ ấy là ~87px.
 * Một bàn đo báo «vừa khít 644» trên một khung nhìn 613 là một bàn đo nói dối. Số khung nhìn
 * THẬT được in ra ở hàng `dc-css` để không ai phải tin lời.
 *
 * KHÔNG dùng puppeteer/playwright — cùng lý do với `chay-ban-can.mjs`: CDP trần, năm lệnh.
 */
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { platform, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chonCongMangRoi } from '../../cong-mang.mjs';
import { moViteBanDo } from '../../vite-ban-do.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const APP = resolve(HERE, '..', '..', '..');
let PORT = Number(process.env.PORT ?? 5198);
const CHROME_THEO_HE = {
  darwin: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  win32: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  linux: '/usr/bin/google-chrome',
};
const CHROME = process.env.CHROME_BIN ?? CHROME_THEO_HE[platform()] ?? 'google-chrome';
const [RONG, CAO] = (process.env.WIN ?? '1024,700').split(',').map(Number);
/** Nơi để lại ảnh màn cho mắt Boss. Không vào repo: đây là bằng chứng của MỘT lượt đo. */
const KHO_ANH = process.env.ANH_RA ?? join(tmpdir(), 'n57-nam-canh');

const nghi = (ms) => new Promise((r) => setTimeout(r, ms));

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
    /* ── 1 · vite dev RIÊNG một cổng (5198, không đụng 5174 của Boss hay 5199 của bàn cân) ──
       12/09 — dựng qua `scripts/vite-ban-do.mjs`: KHÔNG canh file (một cú lưu file của người khác
       bắt trang nạp lại GIỮA bảng đo và lượt chạy chết — con bug đã dựng lại được), KHÔNG đẻ tiến
       trình con để mà rò, kho gom riêng theo cổng, và cổng mạng hỏi hệ chứ không nướng cứng. */
    const may = await moViteBanDo({ goc: APP, congUaThich: PORT });
    PORT = may.cong;
    donDep.push(may.dong);
    await cho(
      async () => (await fetch(`http://localhost:${PORT}/do-xuat.html`)).ok,
      120_000,
      'vite dev lên',
    );

    /* ── 2 · Chrome, hồ sơ TẠM, cổng gỡ lỗi ─────────────────────────────────────────────── */
    const hoSo = mkdtempSync(join(tmpdir(), 'do-xuat-profile-'));
    donDep.push(() => rmSync(hoSo, { recursive: true, force: true }));
    const cdpPort = await chonCongMangRoi(Number(process.env.CDP_PORT ?? 9334));
    const co = [
      `--remote-debugging-port=${cdpPort}`,
      `--user-data-dir=${hoSo}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-extensions',
      '--disable-background-networking',
      '--disable-component-update',
      '--disable-sync',
      '--mute-audio',
      `--window-size=${RONG},${CAO}`,
      /* Ánh xạ 1:1 điểm ảnh: bàn đo in ra px CSS, và một DPR khác 1 làm ảnh chụp lệch với số. */
      '--force-device-scale-factor=1',
    ];
    if (!process.env.DO_XUAT_HIEN) co.push('--headless=new');
    const chrome = spawn(CHROME, [...co, `http://localhost:${PORT}/do-xuat.html`], {
      stdio: ['ignore', 'ignore', 'ignore'],
      detached: true,
    });
    donDep.push(() => { try { process.kill(-chrome.pid, 'SIGKILL'); } catch { chrome.kill('SIGKILL'); } });

    let muc = null;
    await cho(
      async () => {
        const ds = await (await fetch(`http://127.0.0.1:${cdpPort}/json/list`)).json();
        muc = ds.find((d) => d.type === 'page' && d.url.includes('do-xuat.html'));
        return Boolean(muc?.webSocketDebuggerUrl);
      },
      30_000,
      'Chrome mở trang bàn đo',
    );

    /* ── 3 · CDP ────────────────────────────────────────────────────────────────────────── */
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
      if (m.id && dangCho.has(m.id)) { dangCho.get(m.id)(m); dangCho.delete(m.id); }
      /* LỖI CỦA TRANG PHẢI RA TERMINAL: một ngoại lệ lúc mount làm React gỡ sạch cây và bảng
         đo in toàn số 0 mà vẫn trông như đã chạy. */
      if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
        console.error('  [trang] ' + (m.params.args ?? []).map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 400));
      }
      if (m.method === 'Runtime.exceptionThrown') {
        const d = m.params.exceptionDetails;
        console.error('  [nem] ' + (d.exception?.description ?? d.text ?? '').slice(0, 600));
      }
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

    await goi('Runtime.enable');
    await goi('Page.enable');
    /* KHUNG NHÌN ÉP CHÍNH XÁC — xem khối chú thích đầu file. */
    await goi('Emulation.setDeviceMetricsOverride', {
      width: RONG, height: CAO, deviceScaleFactor: 1, mobile: false,
    });
    await cho(
      async () => {
        const r = await goi('Runtime.evaluate', { expression: 'typeof XB', returnByValue: true });
        return r.result?.result?.value === 'object';
      },
      60_000,
      'module bàn đo nạp xong',
    );

    const chayBieu = async (bieu) => {
      const kq = await goi('Runtime.evaluate', {
        expression: `(${bieu}).then(r => JSON.stringify(r ?? null))`,
        awaitPromise: true, returnByValue: true, timeout: 120_000,
      });
      if (kq.result?.exceptionDetails) {
        throw new Error(JSON.stringify(kq.result.exceptionDetails.exception?.description
          ?? kq.result.exceptionDetails).slice(0, 1200));
      }
      return JSON.parse(kq.result.result.value);
    };

    mkdirSync(KHO_ANH, { recursive: true });
    const bang = [];
    bang.push(await chayBieu('XB.dcCss()'));
    const soCanh = (await goi('Runtime.evaluate', { expression: 'XB.soCanh', returnByValue: true }))
      .result.result.value;
    for (let i = 0; i < soCanh; i += 1) {
      const hang = await chayBieu(`XB.canhSo(${i})`);
      bang.push(hang);
      const anh = await goi('Page.captureScreenshot', { format: 'png' });
      const ten = join(KHO_ANH, `${String(i + 1).padStart(2, '0')}-${hang.ca}-${hang.lang}.png`);
      writeFileSync(ten, Buffer.from(anh.result.data, 'base64'));
    }
    bang.push(...(await chayBieu('XB.doiChung()')));

    console.log(`\n─── BẢNG ĐO · Chrome thật · khung nhìn ${RONG}×${CAO} ───`);
    console.table(bang);

    /* ── SOI HAI CẢNH CÀI ĐẶT: cột nào đẩy chiều cao, nhãn nào bị cắt bao nhiêu ──────────── */
    for (const i of (process.env.SOI ?? '0,2').split(',').map(Number)) {
      const hang = await chayBieu(`XB.canhSo(${i})`);
      const ct = await chayBieu('Promise.resolve(XB.soi())');
      console.log(`\n─── SOI cảnh «${hang.ca}» (${hang.lang}) ───`);
      console.log(`  cao tự nhiên: trái ${ct.traiTuNhien} px · phải ${ct.phaiTuNhien} px` +
        `  ⇒ cột đẩy chiều cao: ${ct.traiTuNhien >= ct.phaiTuNhien ? 'TRÁI' : 'PHẢI'}`);
      console.table(ct.cat);
    }

    /* ── VẾ ĐỎ DUY NHẤT: chữ bị cắt mà KHÔNG rê chuột đọc lại được ───────────────────────────
       Xem khối «ĐÚNG MỘT VẾ ĐƯỢC PHÉP ĐỎ» ở đầu `ban-xuat.tsx`. Chiều cao/cuộn CỐ Ý không gác:
       chúng nằm trong bảng để đọc, vì mọi cách làm chúng xanh đều là bỏ bớt hàng — việc của mắt
       Boss, không phải của một ngưỡng tôi tự phong. */
    const cam = bang.filter((h) => (h.catCam ?? 0) > 0);
    if (cam.length > 0) {
      console.error('\n✗ NHÃN CÂM (bị cắt, không title để rê chuột đọc lại):');
      for (const h of cam) console.error(`    ${h.ca} [${h.lang}] × ${h.catCam} — ${h.catAi}`);
      throw new Error(`${cam.length} cảnh có nhãn câm — chữ mất hẳn, không phải chỉ mất chỗ`);
    }
    console.log('\n✓ không nhãn nào bị cắt mà mất luôn chữ (mọi chỗ cắt đều có title)');
    console.log(`ảnh màn: ${KHO_ANH}`);
    return bang;
  } finally {
    for (const f of donDep.reverse()) {
      try { f(); } catch { /* dọn thì không được phép ném */ }
    }
  }
}

main().then(
  () => process.exit(0),
  (e) => { console.error(String(e?.stack ?? e)); process.exit(1); },
);
