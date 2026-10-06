/**
 * NGƯỜI LÁI BÀN ĐO VIEW-01 (18/09) — cảnh báo cháy / bết trên CHROME THẬT. Khuôn của `chay-ban-can.mjs`:
 * vite TRONG tiến trình (không canh file), Chrome hồ sơ tạm + headless, CDP trần, dọn sạch ở `finally`.
 *
 *   cd engine && .venv/bin/python ../app/scripts/retouch/chrome/clip-fixture.py <FIX>     (một lần)
 *   cd app && node scripts/retouch/chrome/chay-do-clip.mjs <FIX> <RA>                      (npm run do:clip -- <FIX> <RA>)
 *
 * <FIX> = thư mục có `fixtures.json` + các JPEG xem thử thật; <RA> = nơi ghi ảnh chụp PNG + `do-clip.json`.
 * Mỗi bước chụp CÙNG một khung hình sân khấu nên mọi cặp tắt/bật là cặp ảnh CÙNG CỠ, CÙNG TOẠ ĐỘ.
 *
 * PHÁN (đỏ thì thoát khác 0):
 *   · Chrome đếm số pixel chạm biên LỆCH cv2 ≤ 2 % trên mọi tấm (ngưỡng 254 / 1 đo bằng cv2 phải đứng được
 *     trong bộ giải mã của trình duyệt) · ĐỐI CHỨNG TỐT ≤ 0,2 % pixel · tấm hạ sáng = 0 cháy
 *   · hộp lớp phủ TRÙNG hộp ảnh after (≤ 0,5 px) ở fit, ở 1:1 + pan, ở vạch chia; `clip-path` trùng
 *   · quay lại ảnh cũ ⇒ đúng con số cũ · AdobeRGB qua đường được hỗ trợ ≈ sRGB (≤ 0,1 % khung) và KHÁC
 *     hẳn phép đếm ngây thơ trên pixel thô (đối chứng âm của chính cặp ảnh)
 *   · cờ TẮT: 10 lần đổi afterUrl ⇒ 0 lượt đọc pixel khổ lớn, không canvas; ĐỐI CHỨNG DƯƠNG: cờ BẬT, cùng
 *     10 lần ⇒ đúng 10 lượt (máy đếm không câm)
 */
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { platform, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chonCongMangRoi } from '../../cong-mang.mjs';
import { moViteBanDo } from '../../vite-ban-do.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const APP = resolve(HERE, '..', '..', '..');
const [FIX, RA] = process.argv.slice(2);
if (!FIX || !RA) {
  console.error('dùng: node scripts/retouch/chrome/chay-do-clip.mjs <thư mục fixture> <thư mục ra>');
  process.exit(2);
}
const CHROME_THEO_HE = {
  darwin: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  win32: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  linux: '/usr/bin/google-chrome',
};
const CHROME = process.env.CHROME_BIN ?? CHROME_THEO_HE[platform()] ?? 'google-chrome';
const TRANG = 'scripts/retouch/chrome/do-clip.html';
const nghi = (ms) => new Promise((r) => setTimeout(r, ms));

async function cho(hoi, hanMs, ten) {
  const het = Date.now() + hanMs;
  while (Date.now() < het) {
    try { if (await hoi()) return true; } catch { /* chưa lên — thử lại */ }
    await nghi(200);
  }
  throw new Error(`Chờ quá ${hanMs} ms: ${ten}`);
}

async function main() {
  const donDep = [];
  const phep = [];
  const P = (ten, ok, chiTiet = '') => { phep.push({ ten, ok, chiTiet }); console.log(`  ${ok ? '✓' : '✗'} ${ten}${chiTiet ? ` — ${chiTiet}` : ''}`); };
  try {
    mkdirSync(RA, { recursive: true });
    const fx = JSON.parse(readFileSync(join(FIX, 'fixtures.json'), 'utf8'));
    const { cong, dong } = await moViteBanDo({ goc: APP, congUaThich: Number(process.env.PORT ?? 5197) });
    donDep.push(dong);
    await cho(async () => (await fetch(`http://localhost:${cong}/${TRANG}`)).ok, 120_000, 'vite dev lên');

    const hoSo = mkdtempSync(join(tmpdir(), 'do-clip-profile-'));
    donDep.push(() => rmSync(hoSo, { recursive: true, force: true }));
    const cdpPort = await chonCongMangRoi(Number(process.env.CDP_PORT ?? 9341));
    const co = [
      `--remote-debugging-port=${cdpPort}`, `--user-data-dir=${hoSo}`, '--no-first-run', '--no-default-browser-check',
      '--disable-extensions', '--disable-background-networking', '--disable-component-update', '--disable-sync', '--mute-audio',
      '--force-device-scale-factor=1', `--window-size=${process.env.WIN ?? '1440,900'}`,
    ];
    if (!process.env.DO_CHROME_HIEN) co.push('--headless=new');
    const chrome = spawn(CHROME, [...co, `http://localhost:${cong}/${TRANG}`], { stdio: ['ignore', 'ignore', 'ignore'], detached: true });
    donDep.push(() => { try { process.kill(-chrome.pid, 'SIGKILL'); } catch { chrome.kill('SIGKILL'); } });

    let muc = null;
    await cho(async () => {
      const ds = await (await fetch(`http://127.0.0.1:${cdpPort}/json/list`)).json();
      muc = ds.find((d) => d.type === 'page' && d.url.includes('do-clip.html'));
      return Boolean(muc?.webSocketDebuggerUrl);
    }, 30_000, 'Chrome mở trang bàn đo');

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
      if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
        console.error('  [trang] ' + (m.params.args ?? []).map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 400));
      }
      if (m.method === 'Runtime.exceptionThrown') console.error('  [nem] ' + (m.params.exceptionDetails.exception?.description ?? '').slice(0, 600));
    });
    const goi = (method, params = {}) => new Promise((ok, thoi) => {
      const id = ++idLenh;
      dangCho.set(id, (m) => (m.error ? thoi(new Error(`CDP ${method} lỗi: ${JSON.stringify(m.error)}`)) : ok(m)));
      ws.send(JSON.stringify({ id, method, params }));
    });
    const tinh = async (bieu) => {
      const kq = await goi('Runtime.evaluate', { expression: `(async () => (${bieu}))().then((r) => JSON.stringify(r ?? null))`, awaitPromise: true, returnByValue: true, timeout: 60_000 });
      if (kq.result?.exceptionDetails) throw new Error(JSON.stringify(kq.result.exceptionDetails).slice(0, 1500));
      return JSON.parse(kq.result.result.value);
    };
    await goi('Runtime.enable');
    await goi('Page.enable');
    const choBC = () => cho(async () => (await goi('Runtime.evaluate', { expression: 'typeof BC', returnByValue: true })).result?.result?.value === 'object', 60_000, 'module bàn đo nạp xong');
    await choBC();
    /* Vite gom dependency lần đầu ⇒ trang tự nạp lại một lần; chờ yên rồi mới bơm ảnh. */
    await nghi(1500);
    await choBC();

    for (const ten of Object.keys(fx)) {
      if (!fx[ten].byte) continue;
      const b64 = readFileSync(join(FIX, `${ten}.jpg`)).toString('base64');
      await tinh(`BC.nap(${JSON.stringify(ten)}, ${JSON.stringify(b64)}) && true`);
    }
    const hopChup = await tinh('BC.hopChup()');
    const chup = async (ten, vung) => {
      const h = vung ?? hopChup.sanKhau;
      const r = await goi('Page.captureScreenshot', { format: 'png', clip: { x: h.x, y: h.y, width: h.w, height: h.h, scale: 1 }, captureBeyondViewport: false });
      writeFileSync(join(RA, `${ten}.png`), Buffer.from(r.result.data, 'base64'));
    };
    const chupCap = async (ten) => { await chup(`${ten}--khung-xem`); await chup(`${ten}--bieu-do`, (await tinh('BC.hopChup()')).bieuDo); };
    const so = {};
    const gan = (a, b, dung = 0.5) => a && b && Math.abs(a.x - b.x) <= dung && Math.abs(a.y - b.y) <= dung && Math.abs(a.w - b.w) <= dung && Math.abs(a.h - b.h) <= dung;
    const lech = (a, b) => (b === 0 ? (a === 0 ? 0 : 1) : Math.abs(a - b) / b);

    console.log('① ảnh phông trắng CHÁY — tắt → bật (bấm NÚT THẬT) → zebra');
    await tinh(`BC.dat({ before: 'p1_chay', after: 'p1_chay', viewMode: 'after', zoom: 1, pan: { x: 0, y: 0 } })`);
    so.tat = await tinh('BC.doi(false)');
    await chupCap('01-chay-TAT');
    P('cờ tắt: không có lớp phủ trong DOM, 0 lượt đọc pixel khổ lớn', so.tat.coLop === false && so.tat.dem.docLon === 0, JSON.stringify(so.tat.dem));
    P('đèn PHẢI sáng (ảnh có phông cháy), đèn TRÁI tắt, hai nút chưa lõm', so.tat.denHi === 'sang' && so.tat.denLo === 'tat' && so.tat.lomHi === 'false');
    await tinh(`BC.bam('hi')`);
    so.bat = await tinh('BC.doi(true)');
    await chupCap('02-chay-BAT');
    P(`Chrome đếm ${so.bat.soHi} px cháy · cv2 đếm ${fx.p1_chay.cv2_soHi} (lệch ${(lech(so.bat.soHi, fx.p1_chay.cv2_soHi) * 100).toFixed(2)} %)`, lech(so.bat.soHi, fx.p1_chay.cv2_soHi) <= 0.02);
    P('hộp lớp phủ TRÙNG hộp ảnh after ở fit; khổ mặt nạ = khổ tấm xem thử', gan(so.bat.hopLop, so.bat.hopAnh) && String(so.bat.khoLop) === String(so.bat.khoAnh), JSON.stringify([so.bat.hopLop, so.bat.hopAnh]));
    P('nút phải LÕM (`aria-pressed`), nút zebra hiện ra', so.bat.lomHi === 'true' && so.bat.coNutZebra === true);
    await tinh(`BC.bam('zebra')`);
    so.zebra = await tinh('BC.doi(true)');
    await chupCap('03-chay-ZEBRA');
    P('zebra: cùng số đếm, không đọc pixel lại (docLon không tăng)', so.zebra.soHi === so.bat.soHi && so.zebra.dem.docLon === so.bat.dem.docLon, JSON.stringify(so.zebra.dem));
    await tinh(`BC.bam('zebra')`);

    console.log('② 1:1 + pan — cặp tắt/bật CÙNG khung');
    const zoom11 = so.bat.khoAnh[0] / so.bat.hopAnh.w; // 1 px ảnh = 1 px màn
    await tinh(`BC.dat({ zoom: ${zoom11}, pan: { x: 120, y: 330 } })`);
    so.zoomBat = await tinh('BC.doi(true)');
    await chup('04-zoom11-BAT--khung-xem');
    P(`1:1 (zoom ${zoom11.toFixed(3)}) + pan: hộp lớp phủ vẫn TRÙNG hộp ảnh, ảnh hiện đúng khổ tự nhiên`, gan(so.zoomBat.hopLop, so.zoomBat.hopAnh) && Math.abs(so.zoomBat.hopAnh.w - so.bat.khoAnh[0]) < 1, JSON.stringify(so.zoomBat.hopAnh));
    await tinh(`BC.co('hi', false)`);
    await tinh('BC.doi(false)');
    await chup('04-zoom11-TAT--khung-xem');
    await tinh(`BC.co('hi', true)`);

    console.log('③ vạch chia (split)');
    await tinh(`BC.dat({ viewMode: 'split', zoom: 1, pan: { x: 0, y: 0 } })`);
    so.split = await tinh('BC.doi(true)');
    await chup('05-split-BAT--khung-xem');
    P(`split: clip-path lớp phủ = clip-path ảnh after (${so.split.clipAnh})`, !!so.split.clipLop && so.split.clipLop === so.split.clipAnh && so.split.clipLop !== 'inset(0px 0px 0px 0%)', `${so.split.clipLop} vs ${so.split.clipAnh}`);
    await tinh(`BC.dat({ viewMode: 'after' })`);

    console.log('④ cùng ảnh, công thức khác: ép BẾT · hạ sáng');
    await tinh(`BC.co('lo', true)`);
    await tinh(`BC.dat({ after: 'p1_bet' })`);
    so.bet = await tinh('BC.doi(true)');
    await chupCap('06-bet-BAT');
    P(`ép bết: Chrome ${so.bet.soLo} px bết · cv2 ${fx.p1_bet.cv2_soLo} (lệch ${(lech(so.bet.soLo, fx.p1_bet.cv2_soLo) * 100).toFixed(2)} %) · 0 cháy`, lech(so.bet.soLo, fx.p1_bet.cv2_soLo) <= 0.02 && so.bet.soHi === 0 && so.bet.denLo === 'sang' && so.bet.denHi === 'tat');
    await tinh(`BC.dat({ after: 'p1_hacuu' })`);
    so.hacuu = await tinh('BC.doi(true)');
    await chupCap('07-hacuu-BAT');
    P('hạ sáng −1 EV: ĐẦU RA hết cháy ⇒ 0 px đỏ, đèn phải tắt (nhãn nói «ảnh đầu ra», không nói RAW)', so.hacuu.soHi === 0 && so.hacuu.denHi === 'tat', `soHi=${so.hacuu.soHi}`);
    /* ĐÈN VÀ LỚP PHỦ LÀ MỘT SỰ THẬT: bản đầu (đèn bết theo TỪNG kênh) ĐỎ đúng phép này — 17 px bết mà đèn sáng. */
    P(`…và ${so.hacuu.soLo} px bết / ${fx.p1_hacuu.kho[0] * fx.p1_hacuu.kho[1]} ⇒ đèn TRÁI tắt (một kênh bằng 0 không phải bết)`, so.hacuu.soLo < 100 && so.hacuu.denLo === 'tat', `denLo=${so.hacuu.denLo}`);

    console.log('⑤ ĐỐI CHỨNG TỐT → quay lại ảnh cũ');
    await tinh(`BC.dat({ before: 'p2_doichung', after: 'p2_doichung' })`);
    so.doichung = await tinh('BC.doi(true)');
    await chupCap('08-doichung-BAT');
    const px2 = fx.p2_doichung.kho[0] * fx.p2_doichung.kho[1];
    P(`đối chứng tốt: ${so.doichung.soHi} px cháy = ${((so.doichung.soHi / px2) * 100).toFixed(3)} % khung (≤ 0,2 %), 0 bết — lớp phủ gần như trống`, so.doichung.soHi / px2 <= 0.002 && so.doichung.soLo <= 50);
    await tinh(`BC.co('hi', false)`); await tinh(`BC.co('lo', false)`);
    await tinh('BC.doi(false)');
    await chup('08-doichung-TAT--khung-xem');
    await tinh(`BC.co('hi', true)`);
    await tinh(`BC.dat({ before: 'p1_chay', after: 'p1_chay' })`);
    so.quaylai = await tinh('BC.doi(true)');
    await chup('09-quaylai-BAT--khung-xem');
    P(`quay lại ảnh đầu: đúng ${so.quaylai.soHi} px như lượt ① (${so.bat.soHi})`, so.quaylai.soHi === so.bat.soHi && gan(so.quaylai.hopLop, so.quaylai.hopAnh));

    console.log('⑥ đầu vào KHÔNG-sRGB qua đường được hỗ trợ (core.imread → sRGB → /preview)');
    await tinh(`BC.dat({ before: 'icc_adobergb', after: 'icc_adobergb' })`);
    so.adobe = await tinh('BC.doi(true)');
    await chup('10-icc-adobergb-BAT--khung-xem');
    await tinh(`BC.dat({ before: 'icc_srgb', after: 'icc_srgb' })`);
    so.srgb = await tinh('BC.doi(true)');
    await chup('10-icc-srgb-BAT--khung-xem');
    const pxIcc = fx.icc_srgb.kho[0] * fx.icc_srgb.kho[1];
    P(`AdobeRGB ${so.adobe.soHi} px ≈ sRGB ${so.srgb.soHi} px (lệch ${(Math.abs(so.adobe.soHi - so.srgb.soHi) / pxIcc * 100).toFixed(3)} % khung ≤ 0,1 %)`, Math.abs(so.adobe.soHi - so.srgb.soHi) / pxIcc <= 0.001);
    P('bộ ô màu bão hoà, 0 pixel đen: lớp phủ tô 0 px lam VÀ đèn trái tắt', so.adobe.soLo === 0 && so.adobe.denLo === 'tat' && so.srgb.denLo === 'tat', `denLo=${so.adobe.denLo}/${so.srgb.denLo}`);
    P(`…và KHÁC hẳn phép đếm ngây thơ trên pixel thô AdobeRGB (${fx.icc_doi_chung.adobergb_pixelTho_soHi254} px) — cặp ảnh này phân biệt được «có quản lý màu» với «vứt ICC»`, Math.abs(so.adobe.soHi - fx.icc_doi_chung.adobergb_pixelTho_soHi254) / pxIcc > 0.1);

    console.log('⑦ KHÔNG VIỆC NỀN KHI TẮT — 10 lần đổi afterUrl, và đối chứng dương khi bật');
    const ds = ['p1_chay', 'p1_bet', 'p1_hacuu', 'p1_chay', 'p1_bet', 'p1_hacuu', 'p1_chay', 'p1_bet', 'p1_hacuu', 'p1_chay'];
    await tinh(`BC.dat({ before: 'p1_chay', after: 'p1_hacuu' })`);
    await tinh('BC.doi(true)');
    const batTruoc = (await tinh('BC.doi(true)')).dem;
    for (const t of ds) { await tinh(`BC.dat({ after: '${t}' })`); await tinh('BC.doi(true)'); }
    const batSau = (await tinh('BC.doi(true)')).dem;
    P(`ĐỐI CHỨNG DƯƠNG (cờ bật): 10 lần đổi ⇒ ${batSau.docLon - batTruoc.docLon} lượt đọc pixel khổ lớn (máy đếm không câm)`, batSau.docLon - batTruoc.docLon === 10);
    await tinh(`BC.co('hi', false)`); await tinh(`BC.co('lo', false)`);
    await tinh(`BC.dat({ after: 'p1_hacuu' })`);
    const tatTruoc = (await tinh('BC.doi(false)')).dem;
    for (const t of ds) { await tinh(`BC.dat({ after: '${t}' })`); await tinh('BC.doi(false)'); }
    so.tat10 = await tinh('BC.doi(false)');
    const tatSau = so.tat10.dem;
    P(`cờ TẮT: 10 lần đổi ⇒ ${tatSau.docLon - tatTruoc.docLon} lượt đọc khổ lớn, không canvas lớp phủ`, tatSau.docLon - tatTruoc.docLon === 0 && so.tat10.coLop === false);
    P(`…và số \`Image()\` khi tắt (${tatSau.image - tatTruoc.image}) ít hơn khi bật (${batSau.image - batTruoc.image}) đúng 10 — phần còn lại là của Histogram / LopLutKeo, có từ trước`, (batSau.image - batTruoc.image) - (tatSau.image - tatTruoc.image) === 10, JSON.stringify({ bat: batSau.image - batTruoc.image, tat: tatSau.image - tatTruoc.image }));

    const ms = [so.bat, so.zoomBat, so.bet, so.hacuu, so.doichung, so.quaylai].map((x) => ({ doc: x.msDocPixel, phanLoai: x.msPhanLoai }));
    so.msTungLuot = ms;
    console.log(`\n  công mỗi lượt (ms, ${ms.length} mẫu, ảnh ${fx.p1_chay.kho.join('×')}): đọc pixel ${ms.map((m) => m.doc).join(' · ')} | phân loại + vẽ ${ms.map((m) => m.phanLoai).join(' · ')}`);
    writeFileSync(join(RA, 'do-clip.json'), JSON.stringify({ chrome: CHROME, cuaSo: process.env.WIN ?? '1440,900', hopChup, fixtures: fx, so, phep }, null, 1));
    const do_ = phep.filter((x) => !x.ok).length;
    console.log(`\ndo-clip — ${phep.length} phép · ${do_} ✗`);
    return do_;
  } finally {
    for (const f of donDep.reverse()) { try { await f(); } catch { /* dọn thì không được phép ném */ } }
  }
}

main().then((n) => process.exit(n > 0 ? 1 : 0), (e) => { console.error(`\n✗ ${e.stack ?? e}`); process.exit(2); });
