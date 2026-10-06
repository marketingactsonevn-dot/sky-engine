#!/usr/bin/env node
/**
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * GATE `check:cut:xemthu:khop:app` — «XEM THỬ ≡ FILE RA» TRONG WKWebView CỦA BẢN CÀI (R10, 24/09)
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 *
 * Biến thể bản cài của gate Chrome `check:cut:xemthu:khop` (`scripts/cut/chrome/do-xemthu-khop.ts`). CÙNG ma trận ca
 * (`caXemThuKhop.ts` › `maTranCa`/`canhCuaCa`), CÙNG vế file ra + CÙNG thước + CÙNG ngưỡng (`khopXuat.ts`); chỉ vế xem
 * thử đổi chỗ: `SKY_SELFTEST=1` ⇒ bản cài lái webview `main` sang `/index.html?kichban=xemthukhop`
 * (`src/cut/tukiem/doXemThuKhop.ts`), dựng cảnh bằng `SanKhauKhop` (cùng file gate Chrome dùng), hạ khung thành PNG qua
 * `stage_caption_png` rồi nộp đường file. Người lái giải mã PNG bằng ffmpeg và phán — trang không phán gì.
 *
 * Ca chạy: mọi ca của ma trận TRỪ họ hiệu ứng thử (`hieuung`/`hieuungTk` — hiệu ứng thử chỉ đăng ký ở phía gate, không vào
 * gói bản cài) + vế TUA LÚC DỪNG (`tuaDung`, `<video>` thật qua asset protocol + VideoToolbox). Họ hoà trộn: bộ ghép CSS
 * không có cửa chụp trong WKWebView ⇒ ⊘ MỘT PHẦN từng ca. Đối chứng đỏ (`pha`) của từng ca là tính chất của NGƯỠNG — gate
 * Chrome chạy nó mỗi lượt; ở đây không nhân đôi.
 *
 * KHÔNG ĐO ĐƯỢC ≠ ĐỎ: màn khoá ⇒ ⊘ BỎ QUA trước khi dựng gì (§L-13); trang ẩn hay rAF < 20/giây cả lượt ⇒ `⊘ KHÔNG ĐO
 * ĐƯỢC —` mã 3 (`kiemNhipMau`). Mỗi lượt in biên nhận (loại người chạy + danh tính binary/bản dựng).
 *
 * `--chrome` = ĐỐI CHỨNG NGƯỜI LÁI: cùng trang `?kichban=xemthukhop` nhưng chạy trong Chrome headless trên vite dev
 * (PORT/CDP_PORT), cầu IPC giả (`__TAURI_INTERNALS__`) do chính file này phục vụ. Chứng minh trang + cấu hình + người lái
 * chạy trọn đường; KẾT QUẢ LÀ CỦA CHROME, KHÔNG BAO GIỜ là bằng chứng bản cài (nhãn người chạy nói rõ).
 *
 * DÙNG:
 *   SKY_APP_PATH="…/SKY Engine.app" npm run check:cut:xemthu:khop:app
 *   PORT=5475 CDP_PORT=9475 npm run check:cut:xemthu:khop:app -- --chrome     (đối chứng người lái, không phải bản cài)
 *   … --giu   giữ sân /private/tmp/sky-xemthu-khop-app để soi tay
 */
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { createReadStream, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { platform, tmpdir } from 'node:os';
import { join } from 'node:path';
import { chanManHinhKhoa, docKetQua, kichHoatCuaSo } from './_manhinh.mjs';
import { chonBinary, giet, inBienNhan, KhongDoDuoc, kiemNhipMau, MA_KHONG_DO_DUOC, nhanNguoiChay, soHuu } from './_nguoilai.mjs';
import { boQuaMotPhan } from '../hop-dong-bo-qua.mjs';

const GATE = 'check:cut:xemthu:khop:app';
const CHROME_DOI_CHUNG = process.argv.includes('--chrome');
const GIU = process.argv.includes('--giu');
if (!CHROME_DOI_CHUNG) chanManHinhKhoa(GATE); // §L-13: màn khoá thì bản cài nộp kết quả RỖNG — dừng trước khi dựng gì

/* Nạp SAU hàng rào màn khoá: vế Node dùng chung với gate Chrome (tsx chạy file này). */
const { GIAY_DO, canhCuaCa, giayCuaCa, lutCuaCa, maTranCa } = await import('../cut/chrome/caXemThuKhop.ts');
const K = await import('../cut/chrome/khopXuat.ts');
const { setLutRoot, lutFilePath } = await import('../../src/lib/lutLibrary.ts');
const { timKhoLut } = await import('../tim-kho-lut.mjs');

/* `/private/tmp` chứ không `os.tmpdir()`: phạm vi asset protocol khai `/private/tmp/**` TƯỜNG MINH. */
const SAN = '/private/tmp/sky-xemthu-khop-app';
const HAN_GIAY = Number(process.env.SKY_XEMTHU_TIMEOUT_S || 600);
const HO_HIEU_UNG_THU = new Set(['hieuung', 'hieuungTk']);

let soPhep = 0;
let soDo = 0;
function P(ten, ok, chiTiet = '') {
  soPhep += 1;
  if (!ok) soDo += 1;
  console.log(`  ${ok ? '✓' : '✗'} ${ten}${chiTiet && !ok ? ` — ${chiTiet}` : ''}`);
}
const vn = (x, so = 2) => (Number.isFinite(x) ? x.toFixed(so).replace('.', ',') : '∞');

/** Dựng sân + cấu hình trang + vế FILE RA của mọi ca. Trả danh sách việc để phán. */
async function dungSan() {
  rmSync(SAN, { recursive: true, force: true });
  mkdirSync(SAN, { recursive: true });
  setLutRoot(timKhoLut(K.APP));
  const coChanDung = await K.dungNguon(SAN);
  if (!coChanDung) boQuaMotPhan(`không có ảnh chân dung (${K.CHAN_DUNG}); nửa trái là mảng da tổng hợp`);
  await K.dungNguonR10(SAN);

  const tatCa = maTranCa().filter((ca) => !HO_HIEU_UNG_THU.has(ca.ho));
  const thieuLut = [...new Set(tatCa.flatMap(lutCuaCa))].filter((id) => !existsSync(lutFilePath(id)));
  if (thieuLut.length) boQuaMotPhan(`kho LUT thiếu ${thieuLut.join(', ')}: bỏ các ca dùng chúng`);
  const maTran = tatCa.filter((ca) => !lutCuaCa(ca).some((id) => thieuLut.includes(id)));

  const cubes = {};
  for (const id of [...new Set(maTran.flatMap(lutCuaCa))]) {
    const dich = join(SAN, `cube_${Object.keys(cubes).length + 1}.cube`);
    writeFileSync(dich, readFileSync(lutFilePath(id)));
    cubes[id] = dich;
  }
  const khung = { nguon: { file: join(SAN, 'nguon.rgb'), w: K.W, h: K.H } };
  const tenBroll = async (b) => {
    const ten = `${b.nho ? 'brollNho' : 'broll'}@${Math.round(b.giayNguon * 1000)}`;
    if (!khung[ten]) {
      const kho = b.nho ? { w: 640, h: 360 } : { w: K.W, h: K.H };
      khung[ten] = { file: await K.khungTai(SAN, b.nho ? 'brollNho444.mp4' : 'broll444.mp4', b.giayNguon, kho), ...kho };
    }
    return ten;
  };
  const thu = `scale=${K.W}:${K.H}:flags=bilinear,`;
  const viec = [];
  const ca = [];
  for (const c of maTran) {
    const la4k = c.kho === '4k';
    if (la4k && !khung.nguon4k) khung.nguon4k = { file: await K.khungTai(SAN, 'nguon4k.mp4', GIAY_DO, K.KHO_4K), ...K.KHO_4K };
    const canh = canhCuaCa(c);
    let that;
    if (c.ho === 'san') that = join(SAN, 'nguon.rgb');
    else if (c.ten === '4k-san') {
      that = join(SAN, 'r104k_san.rgb');
      await K.ff(K.SIDECAR, ['-y', '-loglevel', 'error', '-i', join(SAN, 'nguon4k.mp4'), '-vf', `select='eq(n,${Math.round(GIAY_DO * K.FPS)})',${thu}format=rgb24`, '-frames:v', '1', '-f', 'rawvideo', that]);
    } else if (K.HO_R10.has(c.ho)) {
      that = (await K.thatCuaCaR10(c, SAN, la4k
        ? { vao: 'nguon4k.mp4', kho: K.KHO_4K, thu, hau: '4k' }
        : { vao: 'nguon444.mp4', broll: 'broll444.mp4', brollNho: 'brollNho444.mp4' }))?.ra;
    } else {
      that = (await K.thatCuaCa(c, SAN, 'nguon444.mp4', ''))?.ra;
    }
    if (!that) { P(`${c.ten}: đường xuất dựng được mắt lọc`, false); continue; }
    ca.push({ ten: c.ten, canh, nen: la4k ? 'nguon4k' : 'nguon', broll: await Promise.all(canh.broll.map(tenBroll)), ...(c.ten === '4k-san' || c.ho === 'san' ? { epTangMau: true } : {}) });
    viec.push({ loai: 'anh', ca: c, that });
  }

  /* TUA LÚC DỪNG: tới từ phía TRƯỚC và lùi từ phía SAU, như vế ⑪ của gate Chrome. */
  const video = {};
  const tua = [];
  for (const c of maTran.filter((x) => x.tuaDung)) {
    const la4k = c.kho === '4k';
    if (la4k) video['the:clip4k'] = join(SAN, 'tua4k.mp4');
    else Object.assign(video, { 'the:clip': join(SAN, 'tua.mp4'), 'the:broll': join(SAN, 'brollTua.mp4'), 'the:brollNho': join(SAN, 'brollNhoTua.mp4') });
    const t = await K.thatCuaCaR10(c, SAN, la4k
      ? { vao: 'tua4k.mp4', kho: K.KHO_4K, thu, hau: '4kv' }
      : { vao: 'tua.mp4', broll: 'brollTua.mp4', brollNho: 'brollNhoTua.mp4', hau: 'v' });
    if (!t) continue;
    const canh = canhCuaCa(c);
    const giay = giayCuaCa(c);
    // 4K cũng tua HAI hướng (25/09): tua lùi lúc dừng là đường người dựng dùng nhiều nhất trên nguồn nặng.
    for (const huong of ['truoc', 'sau']) {
      const tu = (g) => (huong === 'truoc' ? Math.max(0, g - 0.4) : g + 0.5);
      const the = la4k ? 'the:clip4k' : 'the:clip';
      tua.push({
        ten: `${c.ten}:${huong}`, canh, nen: the,
        broll: canh.broll.map((b) => (b.nho ? 'the:brollNho' : 'the:broll')),
        tua: [{ the, giay, tu: tu(giay) }, ...canh.broll.map((b) => ({ the: b.nho ? 'the:brollNho' : 'the:broll', giay: b.giayNguon, tu: tu(b.giayNguon) }))],
      });
      viec.push({ loai: 'tua', ca: c, that: t.ra, huong });
    }
  }
  const cauHinh = join(SAN, 'cauhinh.json');
  writeFileSync(cauHinh, JSON.stringify({ w: K.W, h: K.H, khung, video, cubes, ca, tua }));
  return { cauHinh, viec };
}

/* ── NGƯỜI CHẠY 1: BẢN CÀI ─────────────────────────────────────────────────────────────────────── */
async function chayBanCai(bin, app, cauHinh, raJson) {
  const env = {
    ...process.env,
    SKY_SELFTEST: '1',
    SKY_SELFTEST_OUT: raJson,
    SKY_SELFTEST_TRANG: '/index.html?kichban=xemthukhop',
    SKY_SELFTEST_FIXTURE: JSON.stringify([{ nhanh: 'cauhinh', path: cauHinh }]),
    SKY_SELFTEST_TIMEOUT_S: String(Math.max(120, HAN_GIAY - 20)),
  };
  console.log(`▸ chạy     SKY_SELFTEST_TRANG=/index.html?kichban=xemthukhop (hạn ${HAN_GIAY} s)`);
  const log = [];
  const con = soHuu(spawn(bin, [], { env, stdio: ['ignore', 'pipe', 'pipe'], detached: true }));
  con.stdout.on('data', (d) => log.push(String(d)));
  con.stderr.on('data', (d) => log.push(String(d)));
  let thoat = null;
  con.on('exit', (code) => { thoat = code; });
  try {
    const batDau = Date.now();
    let kichHoat = null;
    while (Date.now() - batDau < HAN_GIAY * 1000) {
      if (existsSync(raJson) || thoat !== null) break;
      if (kichHoat === null && app && Date.now() - batDau > 1500) { kichHoat = kichHoatCuaSo(app); console.log(`▸ kích hoạt cửa sổ: ${kichHoat}`); }
      await new Promise((r) => setTimeout(r, 300));
    }
    await new Promise((r) => setTimeout(r, 500));
    return docKetQua(raJson, GATE, (k) => k.ca, () => {
      console.error(log.join('').slice(-4000));
      console.error(`  (chờ tối đa ${HAN_GIAY} s · mã thoát app: ${thoat})`);
    });
  } finally {
    giet(con);
  }
}

/* ── NGƯỜI CHẠY 2: ĐỐI CHỨNG CHROME (`--chrome`) ────────────────────────────────────────────────────
   Cùng trang, trên vite dev, qua một cầu IPC giả: `tu_kiem_cau_hinh` · `stage_caption_png` · `tu_kiem_ket_qua`, và
   `convertFileSrc` ⇒ máy phục vụ file có Range (thẻ `<video>` tua được). Mọi lệnh khác trả `null`. */
async function chayChrome(cauHinh, raJson, donDep) {
  const { moViteBanDo } = await import('../vite-ban-do.mjs');
  const { chonCongMangRoi } = await import('../cong-mang.mjs');
  const chup = join(SAN, 'chup');
  mkdirSync(chup, { recursive: true });
  let soChup = 0;
  const fixtures = [{ nhanh: 'cauhinh', path: cauHinh }];
  const may = createServer((req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Headers', '*');
    if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return; }
    const url = new URL(req.url, 'http://x');
    if (url.pathname === '/tep') {
      const p = url.searchParams.get('p') ?? '';
      if (!p.startsWith(SAN) || !existsSync(p)) { res.writeHead(404); res.end(); return; }
      const co = statSync(p).size;
      const m = /bytes=(\d*)-(\d*)/.exec(req.headers.range ?? '');
      const loai = p.endsWith('.mp4') ? 'video/mp4' : p.endsWith('.json') ? 'application/json' : 'application/octet-stream';
      if (m) {
        const dau = m[1] ? Number(m[1]) : 0;
        const cuoi = m[2] ? Math.min(Number(m[2]), co - 1) : co - 1;
        res.writeHead(206, { 'Content-Type': loai, 'Accept-Ranges': 'bytes', 'Content-Range': `bytes ${dau}-${cuoi}/${co}`, 'Content-Length': cuoi - dau + 1 });
        createReadStream(p, { start: dau, end: cuoi }).pipe(res);
      } else {
        res.writeHead(200, { 'Content-Type': loai, 'Accept-Ranges': 'bytes', 'Content-Length': co });
        createReadStream(p).pipe(res);
      }
      return;
    }
    const lenh = decodeURIComponent(url.pathname.replace(/^\/ipc\//, ''));
    const than = [];
    req.on('data', (d) => than.push(d));
    req.on('end', () => {
      let args = {};
      try { args = JSON.parse(Buffer.concat(than).toString('utf8') || '{}'); } catch { /* lệnh không thân */ }
      let ra = null;
      if (lenh === 'tu_kiem_cau_hinh') ra = { fixtures };
      else if (lenh === 'stage_caption_png') {
        ra = join(chup, `caption-${String((soChup += 1)).padStart(6, '0')}.png`);
        writeFileSync(ra, Buffer.from(args.bytes ?? []));
      } else if (lenh === 'tu_kiem_ket_qua') writeFileSync(raJson, String(args.json ?? ''));
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(ra));
    });
  });
  await new Promise((ok) => may.listen(0, '127.0.0.1', ok));
  donDep.push(() => { may.close(); may.closeAllConnections?.(); });
  const cau = `http://127.0.0.1:${may.address().port}`;
  const { cong, dong } = await moViteBanDo({ goc: K.APP, congUaThich: Number(process.env.PORT ?? 5475) });
  donDep.push(dong);
  const CHROME = process.env.CHROME_BIN ?? { darwin: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', linux: '/usr/bin/google-chrome' }[platform()] ?? '';
  if (!CHROME || !existsSync(CHROME)) throw new Error('không tìm thấy Chrome (đặt CHROME_BIN)');
  const hoSo = mkdtempSync(join(tmpdir(), 'xemthu-app-chrome-'));
  donDep.push(() => rmSync(hoSo, { recursive: true, force: true }));
  const cdp = await chonCongMangRoi(Number(process.env.CDP_PORT ?? 9475));
  const chrome = soHuu(spawn(CHROME, [`--remote-debugging-port=${cdp}`, `--user-data-dir=${hoSo}`, '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--disable-background-networking', '--disable-component-update', '--disable-sync', '--mute-audio',
    '--force-device-scale-factor=1', '--window-size=1400,900', '--headless=new', 'about:blank'], { stdio: 'ignore', detached: true }));
  donDep.push(() => giet(chrome));
  let ws = null;
  for (let i = 0; i < 100 && !ws; i += 1) {
    try {
      const ds = await (await fetch(`http://127.0.0.1:${cdp}/json/list`)).json();
      const trang = ds.find((d) => d.type === 'page');
      if (trang?.webSocketDebuggerUrl) ws = new WebSocket(trang.webSocketDebuggerUrl);
    } catch { /* chưa lên */ }
    if (!ws) await new Promise((r) => setTimeout(r, 200));
  }
  if (!ws) throw new Error('Chrome không mở CDP');
  donDep.push(() => ws.close());
  await new Promise((ok, thoi) => { ws.addEventListener('open', ok, { once: true }); ws.addEventListener('error', thoi, { once: true }); });
  let id = 0;
  const goi = (method, params = {}) => new Promise((ok) => {
    const n = (id += 1);
    const nghe = (e) => { const m = JSON.parse(String(e.data)); if (m.id === n) { ws.removeEventListener('message', nghe); ok(m); } };
    ws.addEventListener('message', nghe);
    ws.send(JSON.stringify({ id: n, method, params }));
  });
  const shim = `(() => { const B = ${JSON.stringify(cau)}; let n = 0;
    window.__TAURI_INTERNALS__ = {
      metadata: { currentWindow: { label: 'main' }, currentWebview: { windowLabel: 'main', label: 'main' } },
      transformCallback: (cb, once) => { const k = ++n; window['_' + k] = (x) => { if (once) delete window['_' + k]; if (cb) cb(x); }; return k; },
      unregisterCallback: (k) => { delete window['_' + k]; },
      invoke: async (cmd, args) => { const r = await fetch(B + '/ipc/' + encodeURIComponent(cmd), { method: 'POST', body: JSON.stringify(args || {}) }); const t = await r.text(); return t ? JSON.parse(t) : null; },
      convertFileSrc: (p) => B + '/tep?p=' + encodeURIComponent(p),
    };
    window.__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener: () => {} };
  })();`;
  await goi('Page.enable');
  await goi('Page.addScriptToEvaluateOnNewDocument', { source: shim });
  await goi('Page.navigate', { url: `http://localhost:${cong}/index.html?kichban=xemthukhop` });
  const batDau = Date.now();
  while (Date.now() - batDau < HAN_GIAY * 1000 && !existsSync(raJson)) await new Promise((r) => setTimeout(r, 300));
  await new Promise((r) => setTimeout(r, 300));
  return docKetQua(raJson, GATE, (k) => k.ca);
}

/** PNG của trang → RGB24 (khổ đo) bằng sidecar; trả đường file. */
async function rgbTuPng(png, ten) {
  const ra = join(SAN, `xem_${ten.replace(/\W/g, '_')}.rgb`);
  await K.ff(K.SIDECAR, ['-y', '-loglevel', 'error', '-i', png, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', ra]);
  return ra;
}

async function phan(kq, viec) {
  if (!kq.ok) throw new Error(`trang đo báo hỏng: ${kq.loi}`);
  console.log(`▸ GPU      ${kq.gpu}`);
  /* ĐỐI CHỨNG NHỊP: cả lượt là MỘT pha — rAF phải có nhịp, trang không được ẩn. */
  const n = kq.nhip ?? {};
  const nhip = kiemNhipMau([{ t: 0, raf: 0, an: false }, { t: n.ms ?? 0, raf: n.raf ?? 0, an: (n.lanAn ?? 0) > 0 }], { mocMoiGiay: 0, rafMoiGiay: 20 });
  console.log(`▸ nhịp     ${vn(nhip.rafMoiGiay ?? Number.NaN, 1)} rAF/s trong ${vn(nhip.giay, 1)} s · ẩn ${n.lanAn ?? '?'} nhịp · hiển thị ${n.hienThi ?? '?'} · tiêu điểm ${n.coFocus ?? '?'}`);
  if (!nhip.du) throw new KhongDoDuoc(GATE, `${nhip.lyDo} — WebKit không vẽ đều (màn khoá / cửa sổ bị che / không được kích hoạt)`);

  const theoTen = new Map(kq.ca.map((c) => [c.ten, c]));
  const theoTua = new Map((kq.tua ?? []).map((c) => [c.ten, c]));
  let san4k = Number.NaN;
  console.log('\n══ VẾ ẢNH (khung nguồn = đúng byte ffmpeg giải mã) ═════════════════════════════════════════');
  for (const v of viec.filter((x) => x.loai === 'anh')) {
    const r = theoTen.get(v.ca.ten);
    if (!r) { P(`${v.ca.ten}: trang có nộp khung`, false); continue; }
    if (r.boQua) { boQuaMotPhan(`${v.ca.ten}: ${r.boQua}`); continue; }
    const xem = await rgbTuPng(r.png, v.ca.ten);
    const so = await K.doKhop(xem, v.that);
    const la4k = v.ca.kho === '4k';
    if (v.ca.ten === '4k-san') {
      san4k = so.min;
      P(`4K san (chỉ phép co 3:1) ${vn(so.min)} dB · SSIM-Y ${vn(so.ssimY, 4)} ≥ ${vn(K.NGUONG_1080_SAN, 1)}`, so.min >= K.NGUONG_1080_SAN);
      continue;
    }
    if (la4k) {
      P(`4K ${v.ca.ten.padEnd(26)} ${vn(so.min)} dB · SSIM-Y ${vn(so.ssimY, 4)} — sàn − ${K.NGUONG_1080_DUOI_SAN} = ${vn(san4k - K.NGUONG_1080_DUOI_SAN, 1)}`,
        so.min >= san4k - K.NGUONG_1080_DUOI_SAN);
      continue;
    }
    const mt = K.MIEN_TRU_CA[v.ca.ten];
    const ng = mt ? { db: mt.db, ssim: mt.ssim ?? K.NGUONG_HO[v.ca.ho].ssim } : K.NGUONG_HO[v.ca.ho];
    const cuBaoHoa = !K.HO_R10.has(v.ca.ho);
    P(`${v.ca.ten.padEnd(30)} ${vn(so.min)} dB (r ${vn(so.r)} · g ${vn(so.g)} · b ${vn(so.b)}) · SSIM-Y ${vn(so.ssimY, 4)} · bão hoà ${vn(so.baoHoa.min)}`,
      so.min >= ng.db && so.ssimY >= ng.ssim && (!cuBaoHoa || so.baoHoa.min >= K.NGUONG_BAO_HOA) && (r.loiBroll ?? 0) === 0,
      `ngưỡng họ ${v.ca.ho}: ${vn(ng.db, 1)} dB · SSIM ${vn(ng.ssim, 3)}${cuBaoHoa ? ` · bão hoà ${vn(K.NGUONG_BAO_HOA, 1)}` : ''}${r.loiBroll ? ` · MauBroll báo ${r.loiBroll} lỗi` : ''}`);
  }
  console.log('\n══ TUA LÚC DỪNG (<video> thật qua asset protocol, mã khung) ═══════════════════════════════════');
  for (const v of viec.filter((x) => x.loai === 'tua')) {
    const r = theoTua.get(`${v.ca.ten}:${v.huong}`);
    if (!r) { P(`${v.ca.ten} ${v.huong}: trang có nộp khung`, false); continue; }
    if (r.boQua) { boQuaMotPhan(`tua ${v.ca.ten}: ${r.boQua}`); continue; }
    const xem = await rgbTuPng(r.png, `tua_${v.ca.ten}_${v.huong}`);
    const buf = new Uint8Array(readFileSync(xem));
    const so = await K.doKhop(xem, v.that);
    const ys = v.ca.kho === '4k' ? [K.DAI_MA.yClip] : [K.DAI_MA.yClip, K.DAI_MA.yBroll];
    const mThat = ys.map((y) => K.docMaFile(v.that, y));
    const mXem = ys.map((y) => K.docMa(buf, y));
    const khop = mThat.map((m, i) => (m === null ? null : mXem[i] === m));
    const ngDb = v.ca.kho === '4k' ? san4k - K.NGUONG_1080_DUOI_SAN
      : v.ca.ho === 'broll' || v.ca.ho === 'hoaTron' ? Math.min(K.NGUONG_HO[v.ca.ho].db, K.NGUONG_VIDEO_DB) : K.NGUONG_VIDEO_DB;
    P(`tua ${v.huong === 'truoc' ? 'TỚI' : 'LÙI'} ${v.ca.ten.padEnd(24)} mã ${mXem.map((m) => m ?? '—').join('/')} ↔ ${mThat.map((m) => m ?? '—').join('/')} · ${vn(so.min)} dB · rVFC ${(r.rvfc ?? []).map((x) => (x ? 'có' : 'KHÔNG')).join('/')}`,
      khop.some((x) => x !== null) && khop.every((x) => x !== false) && so.min >= ngDb,
      `mã khung phải đọc được và trùng file ra; vùng tự nhiên ≥ ${vn(ngDb, 1)} dB`);
  }
}

async function main() {
  const t0 = Date.now();
  if (!existsSync(K.SIDECAR)) {
    console.log('⊘ BỎ QUA — chưa có sidecar ffmpeg (vế file ra phải do CHÍNH binary đóng gói dựng)');
    return 0;
  }
  let bin = null;
  let app = null;
  if (CHROME_DOI_CHUNG) {
    console.log('▸ người chạy ĐỐI CHỨNG CHROME (Chrome headless · vite dev · cầu IPC giả) — KHÔNG phải bằng chứng bản cài');
  } else {
    const chon = chonBinary(GATE, { bien: ['SKY_XEMTHU_BIN'], goiY: 'Dev: SKY_XEMTHU_BIN="app/src-tauri/target/debug/retouch-engine" (cần dev server); đối chứng người lái: -- --chrome' });
    bin = chon.bin;
    app = chon.app;
    bn = inBienNhan(GATE, chon.loai, bin);
  }
  console.log('▸ dựng sân (nguồn · B-roll · 4K · mã khung) + vế FILE RA của mọi ca …');
  const { cauHinh, viec } = await dungSan();
  const raJson = join(SAN, 'ket-qua.json');
  const donDep = [];
  try {
    const kq = CHROME_DOI_CHUNG ? await chayChrome(cauHinh, raJson, donDep) : await chayBanCai(bin, app, cauHinh, raJson);
    await phan(kq, viec);
  } finally {
    for (const f of donDep.reverse()) { try { await f(); } catch { /* dọn không được phép ném */ } }
    if (!GIU) rmSync(SAN, { recursive: true, force: true });
  }
  const nhan = CHROME_DOI_CHUNG ? ' · ĐỐI CHỨNG CHROME (không phải bản cài)' : nhanNguoiChay(bn);
  console.log(`\n${GATE} — ${soPhep} phép · ${soDo} ✗ · ${vn((Date.now() - t0) / 1000, 1)} s${nhan}`);
  return soDo;
}

/** Biên nhận của lượt chạy (R09/R10) — gán trong `main`. */
let bn = null;

main()
  .then((n) => { process.exitCode = n > 0 ? 1 : 0; })
  .catch((e) => {
    if (e instanceof KhongDoDuoc) { console.log(e.message); process.exitCode = MA_KHONG_DO_DUOC; return; }
    console.error(`\n✗ ${e?.name === 'ChuaDo' ? e.message : (e.stack ?? e)}`);
    process.exitCode = 2;
  });
