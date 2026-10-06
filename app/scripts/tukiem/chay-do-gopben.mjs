#!/usr/bin/env node
/**
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * GATE `check:design:gopben:app` — GỘP / NHẬP / TẮT-MỞ LẠI APP, DỮ LIỆU THIẾT KẾ CÒN KHÔNG (B-T1, 25/09/2026)
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 *
 * Câu hỏi của brief nghiệm thu 2.7 §3.B T1: hạ độ mờ 50 % → gộp → hoàn tác → gộp → THOÁT → MỞ LẠI → xuất; lặp lại
 * với ảnh tách nền, PSD nhập và `.retouchdesign`; tài sản bền, gộp giữ hình, đúng một hoàn tác, ảnh nhúng hỏng
 * không được báo thành công, gộp bị từ chối không đổi tài liệu. Bàn Chrome (P11 của `check:design:layerpro:that`)
 * chứng minh LOGIC trang; gate này là câu trả lời của BẢN CÀI: engine Python ĐÓNG GÓI THẬT, giao thức `asset:`
 * thật, IPC Rust thật (`doc_file_phien`, `read_text_file`), và HAI TIẾN TRÌNH app nối nhau trên CÙNG một hồ sơ.
 *
 * CÁCH CHẠY MỘT LƯỢT (mỗi lượt = một tiến trình app, `SKY_SELFTEST=1`, trang `/index.html?kichban=gopben`):
 *   1. Sân tạm `/private/tmp/sky-gopben-*` (trong phạm vi `asset:`), trong đó `home/` là HOME của ENGINE — nên
 *      `imported/` của engine nằm TRONG sân, không đụng `~/Library/Application Support/RetouchEngine` thật.
 *   2. Hồ sơ tự kiểm BỀN: `SKY_SELFTEST_HO_SO=gopben-<ngẫu nhiên>` ⇒ app-data `…selftest.gopben-<…>` dùng chung cho
 *      hai lượt (tukiem.rs `BIEN_HO_SO`). Phải CHƯA có trước lượt 1; xoá ở `finally` (chỉ đúng tên ấy).
 *   3. Mỗi lượt một engine mới: shim `.venv/bin/python` TRONG `.app` (`PYTHONDONTWRITEBYTECODE=1` — không ghi gì
 *      vào bundle, §K12), `--parent-watch` + stdin ống: người lái chết là engine chết. URL qua `SKY_SELFTEST_FIXTURE`.
 *   4. Lượt 1 nộp bảng + MỐC (đường dẫn file, ảnh dựng trước khi thoát, file dự án đã lưu). GIỮA HAI LƯỢT người lái
 *      ghi mốc + hai file `.retouchdesign` (lành · ảnh nhúng hỏng) vào sân, và GHI ĐÈ file ảnh của lớp «sẽ hỏng»
 *      bằng byte rác — lượt 2 phải báo hỏng chứ không «xuất xong».
 *   5. Lượt 2 (tiến trình mới) để `<App>` tự khôi phục rồi soi.
 *
 * §K12: `codesign -v --strict` trước và sau. §O: app + engine bị giết chắc chắn ở `finally`; hồ sơ + sân bị xoá
 * (`--giu` giữ sân để soi, hồ sơ vẫn xoá).
 *
 * DÙNG:
 *   SKY_APP_PATH="…/SKY Engine.app" npm run check:design:gopben:app
 *   … -- --giu          giữ sân tạm (JSON, log, file xuất) để soi tay
 *   node scripts/tukiem/chay-do-gopben.mjs --kho
 *                       ĐƯỜNG KHÔ: dựng sân + PSD + hồ sơ + fixture hai lượt, chạy phần «giữa hai lượt» trên một mốc
 *                       giả, in kế hoạch, dọn sạch — KHÔNG mở app, không mở engine (chứng minh người lái không cần máy).
 * Mã thoát: 0 xanh · 1 đỏ · 3 có hàng KHÔNG ĐO ĐƯỢC (⊘, vd. thiếu model tách nền) · 2 người lái ném.
 */
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chanManHinhKhoa, docKetQua, kichHoatCuaSo } from './_manhinh.mjs';
import { DAU_KHONG_DO_DUOC, MA_KHONG_DO_DUOC, chonBinary, giet, inBienNhan, nhanNguoiChay, soHuu } from './_nguoilai.mjs';

const GATE = 'check:design:gopben:app';
const KHO = process.argv.includes('--kho');
if (!KHO) chanManHinhKhoa(GATE); // §L-13: màn khoá thì bản cài nộp kết quả RỖNG — dừng trước khi dựng gì

const HERE = dirname(fileURLToPath(import.meta.url));
const APP_DIR = resolve(HERE, '../..');
const GIU = process.argv.includes('--giu');
/** Hạn MỖI LƯỢT của người gọi (lượt 1 gồm BiRefNet ~9–30 s + lượt xuất). Rust có hạn riêng thấp hơn. */
const HAN_GIAY = Number(process.env.GOPBEN_APP_HAN ?? 420);
const BUNDLE_ID = 'com.actsone.retouchengine';
/** Cùng luật `tukiem.rs::ten_ho_so` — sai là Rust lặng lẽ rơi về `p<pid>` và lượt 2 mở một hồ sơ trắng. */
const RE_HO_SO = /^[a-z0-9][a-z0-9-]{0,39}$/;

function chet(msg, ma = 1) {
  console.error(`✗ ${msg}`);
  process.exit(ma);
}

/** Lỗi phán «ĐỎ» ném ra trong `try` — `process.exit` ở đó sẽ bỏ qua `finally` (§C-40) và để lại hồ sơ + app. */
class Do extends Error {}

/** Biên nhận của lượt chạy (R09) — gán trong `main`, nối vào dòng tổng kết. */
let bn = null;

const codesignXanh = (app) => {
  const r = spawnSync('codesign', ['-v', '--strict', app], { encoding: 'utf8' });
  return { ok: r.status === 0, out: (r.stderr || r.stdout || '').trim() };
};

/** Các thư mục Tauri đặt theo `identifier` — xoá ĐÚNG tên hồ sơ bền, không gì khác. */
function thuMucHoSo(idHoSo) {
  return ['Application Support', 'Caches', 'Logs', 'WebKit', 'HTTPStorages'].map((d) => join(homedir(), 'Library', d, idHoSo));
}

function xoaHoSo(idHoSo) {
  if (!new RegExp(`^${BUNDLE_ID.replace(/\./g, '\\.')}\\.selftest\\.gopben-[a-f0-9]+$`).test(idHoSo)) {
    console.error(`  (không xoá hồ sơ lạ tên: ${idHoSo})`);
    return;
  }
  for (const d of thuMucHoSo(idHoSo)) if (existsSync(d)) rmSync(d, { recursive: true, force: true });
}

/** Ghi PSD mẫu (một chủ: `src/tukiem/gopBenPsd.ts`) qua `tsx`. */
function sinhPsd(ra) {
  const tsx = join(APP_DIR, 'node_modules', '.bin', 'tsx');
  const r = spawnSync(tsx, [join(HERE, 'sinh-psd-gopben.mts'), ra], { cwd: APP_DIR, encoding: 'utf8', timeout: 60_000 });
  if (r.status !== 0 || !existsSync(ra)) throw new Error(`không dựng được PSD mẫu: ${r.stderr || r.stdout}`);
  return r.stdout.trim();
}

/** Engine ĐÓNG GÓI của chính `.app` — HOME tạm (imported/ trong sân), dây sinh tử stdin. */
function chayEngine(app, home, logFile) {
  const engineDir = join(app, 'Contents', 'Resources', 'engine');
  const py = join(engineDir, '.venv', 'bin', 'python');
  if (!existsSync(py)) throw new Error(`bản cài không có engine đóng gói: ${py}`);
  const log = [];
  const con = soHuu(spawn(py, ['-m', 'server.serve', '--bind', '127.0.0.1', '--port', '0', '--parent-watch'], {
    cwd: engineDir,
    env: { ...process.env, HOME: home, PYTHONUNBUFFERED: '1' },
    stdio: ['pipe', 'pipe', 'pipe'],
    detached: true,
  }));
  const url = new Promise((ok, loi) => {
    let dem = '';
    con.stdout.on('data', (d) => {
      dem += String(d);
      log.push(String(d));
      const m = /RETOUCH_SERVICE_READY (http:\/\/\S+)/.exec(dem);
      if (m) ok(m[1]);
    });
    con.stderr.on('data', (d) => log.push(String(d)));
    con.on('exit', (code) => loi(new Error(`engine thoát sớm (${code})`)));
    setTimeout(() => loi(new Error('engine không sẵn sàng sau 120 s')), 120_000).unref();
  });
  const dung = async () => {
    try { con.stdin.end(); } catch { /* đã đóng */ }
    giet(con, 'SIGTERM');
    for (let i = 0; i < 50 && con.exitCode === null && con.signalCode === null; i += 1) await new Promise((r) => setTimeout(r, 100));
    giet(con);
    writeFileSync(logFile, log.join(''));
  };
  return { con, url, dung };
}

/** Việc GIỮA HAI LƯỢT — tách riêng để đường khô chạy được nó trên mốc giả. */
function giuaHaiLuot(moc, san) {
  if (!moc || typeof moc !== 'object') throw new Error('lượt 1 không nộp mốc');
  /* Thiếu file dự án (DA2 của lượt 1 đỏ) KHÔNG chặn lượt 2: ghi file rỗng ⇒ DA4/DA5 của lượt 2 đỏ đúng chỗ,
     các chặng còn lại vẫn được đo. Thiếu/lệch file «sẽ hỏng» thì DỪNG — đó là chỗ người lái GHI ĐÈ. */
  if (!moc.duAnText || !moc.duAnHongText) console.error('  (lượt 1 không nộp file dự án — lượt 2 sẽ đỏ ở DA4/DA5)');
  const hong = moc.duongDan?.hong;
  /* Chỉ ghi đè một file NẰM TRONG SÂN (imported/ của engine HOME tạm) — không bao giờ một đường dẫn ngoài. */
  if (typeof hong !== 'string' || !realpathSync(hong).startsWith(`${realpathSync(san)}/`)) {
    throw new Error(`file «sẽ hỏng» không nằm trong sân: ${String(hong)}`);
  }
  const duongMoc = join(san, 'moc-luot1.json');
  const duAn = join(san, 'gopben.retouchdesign');
  const duAnHong = join(san, 'gopben-hong.retouchdesign');
  writeFileSync(duongMoc, JSON.stringify(moc));
  writeFileSync(duAn, moc.duAnText ?? '');
  writeFileSync(duAnHong, moc.duAnHongText ?? '');
  writeFileSync(hong, 'day khong phai anh PNG — nguoi lai B-T1 ghi de giua hai luot');
  return { moc: duongMoc, duAn, duAnHong };
}

function inBang(ten, kq) {
  console.log('');
  console.log(`══ ${ten} ══════════════════════════════════════════════════════════════════════`);
  const mt = kq.moiTruong ?? {};
  console.log(`  webview ${mt.webkit ? 'WebKit' : 'KHÔNG PHẢI WebKit'} · bản ${mt.ban ?? '?'} release ${String(mt.release)} · cửa sổ ${mt.moiCuaSo ?? '?'} · engine ${String(mt.engineOk)} · ${kq.giay ?? '?'} s`);
  if (Array.isArray(kq.loiCuaSo) && kq.loiCuaSo.length) console.log(`  lỗi cửa sổ: ${kq.loiCuaSo.slice(0, 4).join(' | ')}`);
  for (const h of Array.isArray(kq.bang) ? kq.bang : []) {
    const { phep, loi, khongDo, ...con } = h;
    console.log(`  ${loi ? '✗' : khongDo ? '⊘' : '✓'} ${phep}`);
    console.log(`      ${JSON.stringify(con)}`);
    if (loi) console.log(`      LỖI: ${loi}`);
    if (khongDo) console.log(`      KHÔNG ĐO ĐƯỢC: ${khongDo}`);
  }
}

async function chayLuot({ pha, bin, san, token, fixture, nhipTim, log }) {
  const raJson = join(san, `ket-qua-luot${pha}.json`);
  const env = {
    ...process.env,
    SKY_SELFTEST: '1',
    SKY_SELFTEST_OUT: raJson,
    SKY_SELFTEST_TRANG: '/index.html?kichban=gopben',
    SKY_SELFTEST_TIMEOUT_S: String(Math.max(60, HAN_GIAY - 30)),
    SKY_SELFTEST_FIXTURE: JSON.stringify([fixture]),
    SKY_SELFTEST_HO_SO: token,
  };
  console.log(`▸ lượt ${pha}  ${bin} (hồ sơ ${token}, hạn ${HAN_GIAY} s)`);
  const con = soHuu(spawn(bin, [], { env, stdio: ['ignore', 'pipe', 'pipe'], detached: true }));
  con.stdout.on('data', (d) => log.push(String(d)));
  con.stderr.on('data', (d) => log.push(String(d)));
  let thoat = null;
  con.on('exit', (ma) => { thoat = ma; });
  const t0 = Date.now();
  try {
    while (Date.now() - t0 < HAN_GIAY * 1000) {
      if (existsSync(raJson) || thoat !== null) break;
      await new Promise((r) => setTimeout(r, 300));
    }
    await new Promise((r) => setTimeout(r, 400)); // app ghi rồi mới thoát (120 ms) — đừng đọc lúc `rename` dở
    return docKetQua(raJson, `${GATE} lượt ${pha}`, (k) => k.bang, () => {
      console.error(log.join('').slice(-4000));
      console.error(`── nhịp tim (${nhipTim.length} dòng, 15 cuối) ──\n${nhipTim.slice(-15).join('\n')}`);
      console.error(`  (chờ tối đa ${HAN_GIAY} s · mã thoát app: ${thoat})`);
    });
  } finally {
    giet(con);
    /* Chờ tiến trình app thật sự chết trước lượt sau — hai bản cùng hồ sơ là hai người ghi một file phiên. */
    for (let i = 0; i < 50 && con.exitCode === null && con.signalCode === null; i += 1) await new Promise((r) => setTimeout(r, 100));
  }
}

async function main() {
  const token = `gopben-${randomBytes(4).toString('hex')}`;
  if (!RE_HO_SO.test(token)) chet(`tên hồ sơ ${token} không qua luật của tukiem.rs`, 2);
  const idHoSo = `${BUNDLE_ID}.selftest.${token}`;
  /** Sân tạm — dựng SAU mọi phép chặn sớm (một `chet` trước `try` không được để lại thư mục mồ côi). */
  const dungSan = () => {
    const s = realpathSync(mkdtempSync('/private/tmp/sky-gopben-'));
    mkdirSync(join(s, 'xuat'), { recursive: true });
    mkdirSync(join(s, 'home'), { recursive: true });
    return { san: s, home: join(s, 'home'), psd: join(s, 'gopben-mau.psd') };
  };

  if (KHO) {
    const { san, home, psd } = dungSan();
    /* ── ĐƯỜNG KHÔ ─────────────────────────────────────────────────────────────────────────────── */
    try {
      console.log(`▸ [khô] sân ${san}`);
      console.log(`▸ [khô] PSD ${sinhPsd(psd)}`);
      const hoiApp = process.env.SKY_APP_PATH;
      if (hoiApp && existsSync(hoiApp)) {
        const { app, bin, loai } = chonBinary(GATE, { bien: [] });
        bn = inBienNhan(GATE, loai, bin, 'ĐƯỜNG KHÔ — không chạy');
        const py = join(app, 'Contents', 'Resources', 'engine', '.venv', 'bin', 'python');
        console.log(`▸ [khô] engine đóng gói ${existsSync(py) ? 'CÓ' : 'KHÔNG CÓ'}: ${py}`);
      } else {
        console.log('▸ [khô] không có SKY_APP_PATH — bỏ phần biên nhận/engine (đường khô không cần bản cài)');
      }
      console.log(`▸ [khô] hồ sơ ${idHoSo} · đã có sẵn: ${thuMucHoSo(idHoSo).filter(existsSync).length} thư mục`);
      const fx1 = { nhanh: 'gopben', pha: 1, engineUrl: 'http://127.0.0.1:<cổng engine lượt 1>', thuMuc: san, khongCo: join(san, 'khong-co-file-nay.png'), xuat: join(san, 'xuat'), psd };
      console.log(`▸ [khô] fixture lượt 1 ${JSON.stringify(fx1)}`);
      /* «Giữa hai lượt» chạy THẬT trên một mốc giả: file «sẽ hỏng» nằm trong sân. */
      const gia = join(home, 'Library', 'Application Support', 'RetouchEngine', 'imported', 'gopben-se-hong.png');
      mkdirSync(dirname(gia), { recursive: true });
      writeFileSync(gia, Buffer.from('89504e470d0a1a0a', 'hex'));
      const ra = giuaHaiLuot({ duongDan: { hong: gia }, duAnText: '{"version":1}', duAnHongText: '{"version":1,"hong":1}' }, san);
      const bi = readFileSync(gia, 'utf8').startsWith('day khong phai anh');
      console.log(`▸ [khô] giữa hai lượt: ${JSON.stringify(ra)} · file «sẽ hỏng» bị ghi đè ${bi ? 'ĐÚNG' : 'SAI'}`);
      /* Đối chứng: một file NGOÀI sân (cạnh sân, tự dựng rồi xoá) phải bị từ chối ghi đè. */
      const ngoai = join(dirname(san), `${token}-ngoai-san.png`);
      writeFileSync(ngoai, 'x');
      let chan = false;
      try { giuaHaiLuot({ duongDan: { hong: ngoai }, duAnText: 'x', duAnHongText: 'y' }, san); } catch { chan = true; }
      const ngoaiNguyen = readFileSync(ngoai, 'utf8') === 'x';
      rmSync(ngoai, { force: true });
      chan &&= ngoaiNguyen;
      console.log(`▸ [khô] từ chối ghi đè file NGOÀI sân: ${chan ? 'ĐÚNG' : 'SAI'}`);
      console.log(`▸ [khô] fixture lượt 2 ${JSON.stringify({ ...fx1, pha: 2, engineUrl: '<cổng engine lượt 2>', psd: undefined, ...ra })}`);
      if (!bi || !chan) throw new Do('đường khô: phần giữa hai lượt sai');
      console.log(`✓ [khô] ${GATE}: người lái dựng đủ sân/PSD/hồ sơ/fixture — chưa mở app nào`);
    } finally {
      rmSync(san, { recursive: true, force: true });
    }
    return;
  }

  /* ── ĐƯỜNG THẬT ──────────────────────────────────────────────────────────────────────────────── */
  let chon;
  try {
    chon = chonBinary(GATE, { bien: [], goiY: 'Gate này chỉ có nghĩa SAU `tauri build` và cần engine ĐÓNG GÓI trong .app.\n'
      + '  Ví dụ: SKY_APP_PATH="app/src-tauri/target/release/bundle/macos/SKY Engine.app"' });
  } catch (e) { return chet(e.message); }
  const { app, bin, loai } = chon;
  bn = inBienNhan(GATE, loai, bin);
  if (loai !== 'ban-cai' || !app) return chet('gate này chỉ chạy BẢN CÀI (.app): engine của repo ghi `imported/` vào engine/config của kho');
  const hoSoCo = thuMucHoSo(idHoSo).filter(existsSync);
  if (hoSoCo.length) return chet(`hồ sơ ${idHoSo} đã tồn tại TRƯỚC lượt 1 (${hoSoCo.join(', ')}) — không phải một lần mở đầu`);
  const { san, home, psd } = dungSan();

  const nhipTim = [];
  const tNhip0 = Date.now();
  let kichHoat = null;
  const mayNhip = createServer((req, res) => {
    nhipTim.push(`+${((Date.now() - tNhip0) / 1000).toFixed(1).padStart(6)} s  ${decodeURIComponent((req.url || '').split('?')[1] || '')}`);
    if (kichHoat === null) { kichHoat = kichHoatCuaSo(app); nhipTim.push(`        kích hoạt cửa sổ: ${kichHoat}`); }
    res.writeHead(204, { 'Access-Control-Allow-Origin': '*' });
    res.end();
  });
  await new Promise((r) => mayNhip.listen(0, '127.0.0.1', r));
  const urlNhip = `http://127.0.0.1:${mayNhip.address().port}/nhip`;

  let engine = null;
  const log = [];
  const fxChung = { nhanh: 'gopben', thuMuc: san, khongCo: join(san, 'khong-co-file-nay.png'), xuat: join(san, 'xuat'), nhipTim: urlNhip };
  try {
    console.log(`▸ .app     ${app}`);
    console.log(`▸ sân      ${san}`);
    console.log(`▸ PSD      ${sinhPsd(psd)}`);
    const sealTruoc = codesignXanh(app);

    /* LƯỢT 1 */
    engine = chayEngine(app, home, join(san, 'engine-luot1.log'));
    const url1 = await engine.url;
    console.log(`▸ engine 1 ${url1} (HOME=${home})`);
    const kq1 = await chayLuot({ pha: 1, bin, san, token, fixture: { ...fxChung, pha: 1, engineUrl: url1, psd }, nhipTim, log });
    await engine.dung();
    engine = null;
    inBang('LƯỢT 1 — mở lần đầu trên hồ sơ trắng', kq1);

    /* GIỮA HAI LƯỢT */
    const phien = join(homedir(), 'Library', 'Application Support', idHoSo, 'sessions', 'design-session.json');
    console.log(`▸ phiên    ${existsSync(phien) ? `${readFileSync(phien).length} B` : 'KHÔNG CÓ'} ${phien}`);
    const ra = giuaHaiLuot(kq1.moc, san);

    /* LƯỢT 2 — tiến trình app MỚI + engine MỚI, cùng hồ sơ */
    engine = chayEngine(app, home, join(san, 'engine-luot2.log'));
    const url2 = await engine.url;
    console.log(`▸ engine 2 ${url2}`);
    const kq2 = await chayLuot({ pha: 2, bin, san, token, fixture: { ...fxChung, pha: 2, engineUrl: url2, ...ra }, nhipTim, log });
    await engine.dung();
    engine = null;
    inBang('LƯỢT 2 — tiến trình mới, cùng hồ sơ', kq2);

    const sealSau = codesignXanh(app);
    console.log('');
    console.log(`  seal codesign    trước ${sealTruoc.ok ? 'XANH' : 'ĐỎ'} · sau ${sealSau.ok ? 'XANH' : 'ĐỎ'}`);
    if (GIU) {
      writeFileSync(join(san, 'app.log'), `${log.join('')}\n── nhịp tim ──\n${nhipTim.join('\n')}\n`);
      console.log(`▸ giữ lại  ${san}`);
    }

    const bang = [...(kq1.bang ?? []), ...(kq2.bang ?? [])];
    const hong = bang.filter((h) => h.loi);
    const khongDo = bang.filter((h) => !h.loi && h.khongDo);
    if (sealTruoc.ok && !sealSau.ok) throw new Do(`seal codesign VỠ sau lượt chạy: ${sealSau.out}`);
    if (!kq1.ok || !kq2.ok || hong.length) throw new Do(`B-T1 ĐỎ trong bản cài — ${hong.length}/${bang.length} phép hỏng${kq1.loi || kq2.loi ? ` (${kq1.loi ?? kq2.loi})` : ''}${nhanNguoiChay(bn)}`);
    if (khongDo.length) {
      console.log(`${DAU_KHONG_DO_DUOC} ${GATE}: ${khongDo.length} phép không đo được (${khongDo.map((h) => h.khongDo).join(' | ')}) — ${bang.length - khongDo.length} phép còn lại xanh${nhanNguoiChay(bn)}`);
      process.exitCode = MA_KHONG_DO_DUOC;
      return;
    }
    console.log(`✓ B-T1 XANH trong bản cài — ${bang.length} phép qua hai tiến trình (${kq1.giay} s + ${kq2.giay} s)${nhanNguoiChay(bn)}`);
  } finally {
    if (engine) await engine.dung();
    mayNhip.close();
    xoaHoSo(idHoSo);
    if (!GIU) rmSync(san, { recursive: true, force: true });
  }
}

main().catch((e) => (e instanceof Do ? chet(e.message, 1) : chet(String(e?.stack ?? e), 2)));
