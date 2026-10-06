#!/usr/bin/env node
/**
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * NGHIỆM THU GOM TRÊN BẢN CÀI — `?kichban=nghiemthu` (lô sau 3.5, 26/09, làn AC · TRANG-THAI §4.10)
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 *
 * MỘT lượt native cho những ca của sáu lô nghiệm thu mà không bàn đo sẵn có nào trả lời trên bản cài (danh sách ca và
 * vì sao: đầu `src/tukiem/doNghiemThu.tsx`). Bốn pha, mỗi pha một (hoặc hai) tiến trình app + engine ĐÓNG GÓI của chính
 * `.app`, HOME của engine là sân tạm `/private/tmp/sky-nghiemthu-*` (trong phạm vi `asset:`):
 *   vochung  app cũng chạy với HOME tạm ⇒ «Collect logs to send» ghi .zip vào `<sân>/home/Desktop`, không vào Desktop
 *            thật (Finder sẽ HIỆN gói — hành vi của sản phẩm, `open -R`). Người lái mở gói: có engine.log, không lộ HOME.
 *   album    hồ sơ tự kiểm `p<pid>`; người lái biến `sessions/album/index.json` thành THƯ MỤC khi trang xin (K10) — chỉ
 *            trong thư mục `…selftest.*` (từ chối mọi đường khác). PDF: đọc byte, tìm `/ICCBased` + `/OutputIntents`,
 *            giải nén dòng hồ sơ và so sha256 với file `.icc` nguồn (Generic CMYK của hệ, chỉ đọc).
 *   dlhuy    nguồn loopback BÓP BĂNG THÔNG (~256 KB/s, mp4 dựng bằng ffmpeg sidecar) — không mạng ngoài. Một file «đã có
 *            từ trước» cắm sẵn trong thư mục đích. Sau huỷ: kết nối đóng, không `.part`, không thư mục `task-*`, file cũ nguyên.
 *   mocoi    H30 qua cơ chế chung `so_nhom.rs`: tải yt-dlp (loopback) → SIGKILL ĐÚNG pid app → yt-dlp mồ côi (ppid 1) →
 *            mở lại cùng hồ sơ `nt-mc-<hex>` → hộp «Still running from last time» → «Stop all» ⇒ pgrep trống, sổ sạch.
 *   retouch  hồ sơ BỀN `nt-rt-<hex>` cho hai tiến trình nối nhau (lượt 2 = mở lại). Ảnh: bản thu nhỏ (sips) của hai tấm
 *            cùng buổi `demo_train_9/10` (cặp của `test_khop_tong.py`) — không đụng file gốc.
 *
 * CHẠY (trong khoá máy, sau `cho-ranh.sh`):
 *   SKY_APP_PATH="…/SKY Engine.app" node app/scripts/tukiem/chay-do-nghiemthu.mjs [--chi=vochung,album,dlhuy,mocoi,retouch]
 *     [--updates=<updates.json cạnh DMG>]   dấu build phải trùng `build` của file ấy (không có ⇒ chỉ so bốn workspace với nhau)
 *     [--ra=<file.json>]                     ghi toàn bộ bảng
 *     [--giu]                                giữ sân tạm
 * Mã thoát: 0 xanh · 1 đỏ · 3 chỉ còn ⊘ (không đo được) · 2 người lái ném.
 */
import { spawn, spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import {
  copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';
import { chanManHinhKhoa, docKetQua, kichHoatCuaSo } from './_manhinh.mjs';
import { DAU_KHONG_DO_DUOC, MA_KHONG_DO_DUOC, chonBinary, giet, inBienNhan, nhanNguoiChay, soHuu } from './_nguoilai.mjs';

const GATE = 'check:nghiemthu:app';
const HERE = dirname(fileURLToPath(import.meta.url));
const APP_DIR = resolve(HERE, '../..');
const REPO = resolve(APP_DIR, '..');
const ARG = (k) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? null;
const GIU = process.argv.includes('--giu');
const CHI = (ARG('chi') ?? 'vochung,album,dlhuy,mocoi,retouch').split(',');
const ID_APP = JSON.parse(readFileSync(join(APP_DIR, 'src-tauri/tauri.conf.json'), 'utf8')).identifier;
const FFMPEG = join(APP_DIR, 'src-tauri/binaries/ffmpeg-aarch64-apple-darwin');
const ICC = '/System/Library/ColorSync/Profiles/Generic CMYK Profile.icc';
const DEMO = join(REPO, 'Demo', 'Ảnh Raw demo');
const sha = (f) => createHash('sha256').update(readFileSync(f)).digest('hex');

chanManHinhKhoa(GATE); // §L-13: màn khoá thì bản cài nộp kết quả RỖNG

/** Lỗi phán ĐỎ ném trong `try` (không `process.exit` ở đó — `finally` phải dọn). */
class Do extends Error {}

/* ── ENGINE ĐÓNG GÓI của chính `.app` (cùng khuôn `chay-do-gopben.mjs`): HOME tạm, dây sinh tử stdin ── */
// ponytail: chép ~25 dòng của gopben thay vì tách module chung — hai người lái, một khuôn; tách khi có người thứ ba.
function chayEngine(app, home, logFile) {
  const engineDir = join(app, 'Contents', 'Resources', 'engine');
  const py = join(engineDir, '.venv', 'bin', 'python');
  if (!existsSync(py)) throw new Error(`bản cài không có engine đóng gói: ${py}`);
  const log = [];
  const con = soHuu(spawn(py, ['-m', 'server.serve', '--bind', '127.0.0.1', '--port', '0', '--parent-watch'], {
    cwd: engineDir, env: { ...process.env, HOME: home, PYTHONUNBUFFERED: '1', PYTHONDONTWRITEBYTECODE: '1' },
    stdio: ['pipe', 'pipe', 'pipe'], detached: true,
  }));
  const url = new Promise((ok, loi) => {
    let dem = '';
    con.stdout.on('data', (d) => { dem += String(d); log.push(String(d)); const m = /RETOUCH_SERVICE_READY (http:\/\/\S+)/.exec(dem); if (m) ok(m[1]); });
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
  return { url, dung };
}

/* ── MÁY CHỦ CỦA NGƯỜI LÁI: nhịp tim · việc ngoài webview · nguồn tải loopback bóp băng thông ── */
function dungMayChu(ctx) {
  const nhipTim = [];
  const t0 = Date.now();
  const luotTai = [];   // { nhan, t, byte, dong }
  const mocHuy = {};    // nhan → { t, mo }
  const srv = createServer((req, res) => {
    const u = new URL(req.url ?? '/', 'http://x');
    if (u.pathname === '/nhip') {
      nhipTim.push(`+${((Date.now() - t0) / 1000).toFixed(1).padStart(6)} s  ${decodeURIComponent(u.search.slice(1))}`);
      if (ctx.kichHoat === null) { ctx.kichHoat = kichHoatCuaSo(ctx.app); nhipTim.push(`        kích hoạt cửa sổ: ${ctx.kichHoat}`); }
      res.writeHead(204, { 'Access-Control-Allow-Origin': '*' }).end();
      return;
    }
    if (u.pathname === '/lam') {
      let ra;
      try { ra = lamViec(ctx, u.searchParams, luotTai, mocHuy); } catch (e) { ra = { ok: false, loi: String(e.message ?? e) }; }
      res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }).end(JSON.stringify(ra));
      return;
    }
    /* Mọi đường `*.mp4` phục vụ CÙNG clip: tên file là tiêu đề yt-dlp đọc ra (ca Q7 cần một tên dài). */
    if (u.pathname.endsWith('.mp4') && ctx.clip) {
      const size = statSync(ctx.clip).size;
      res.setHeader('Content-Type', 'video/mp4');
      res.setHeader('Accept-Ranges', 'bytes');
      let start = 0; let end = size - 1; let ma = 200;
      const m = /bytes=(\d+)-(\d*)/.exec(req.headers.range ?? '');
      if (m) { start = Number(m[1]); if (m[2]) end = Number(m[2]); ma = 206; res.setHeader('Content-Range', `bytes ${start}-${end}/${size}`); }
      res.setHeader('Content-Length', String(end - start + 1));
      if (req.method === 'HEAD') { res.writeHead(ma).end(); return; }
      const luot = { nhan: u.searchParams.get('luot') ?? '?', t: Date.now(), byte: 0, dong: null };
      luotTai.push(luot);
      res.writeHead(ma);
      const buf = readFileSync(ctx.clip).subarray(start, end + 1);
      let i = 0;
      /* ~256 KB/s: 64 KB mỗi 250 ms — lượt tải sống hàng chục giây, đủ để bấm huỷ GIỮA lúc tải. */
      const hen = setInterval(() => {
        if (i >= buf.length) { clearInterval(hen); res.end(); return; }
        const khuc = buf.subarray(i, i + 65536); i += khuc.length; luot.byte += khuc.length; res.write(khuc);
      }, 250);
      res.on('close', () => { clearInterval(hen); luot.dong = Date.now(); });
      return;
    }
    res.writeHead(404).end();
  });
  return new Promise((ok) => srv.listen(0, '127.0.0.1', () => ok({ srv, goc: `http://127.0.0.1:${srv.address().port}`, nhipTim })));
}

/** Việc ngoài webview. Mọi đường ghi bị trói vào thư mục mà người lái đã biết là của lượt này. */
function lamViec(ctx, q, luotTai, mocHuy) {
  const viec = q.get('viec');
  if (viec === 'chimuc-hong' || viec === 'chimuc-lanh') {
    const thuMuc = q.get('thuMuc') ?? '';
    /* CHỈ trong hồ sơ tự kiểm — không bao giờ app-data thật của Boss. */
    const hopLe = new RegExp(`/Library/Application Support/${ID_APP.replace(/\./g, '\\.')}\\.selftest\\.[a-z0-9-]+/sessions/album$`).test(thuMuc);
    if (!hopLe) return { ok: false, loi: `từ chối: không phải thư mục album của hồ sơ tự kiểm (${thuMuc})` };
    const chiMuc = join(thuMuc, 'index.json');
    if (viec === 'chimuc-hong') {
      rmSync(chiMuc, { force: true });
      mkdirSync(chiMuc);
      return { ok: statSync(chiMuc).isDirectory(), viec };
    }
    if (existsSync(chiMuc) && statSync(chiMuc).isDirectory()) rmSync(chiMuc, { recursive: true });
    return { ok: !existsSync(chiMuc) || statSync(chiMuc).isFile(), viec };
  }
  if (viec === 'moc-huy') {
    const nhan = q.get('nhan');
    const mo = luotTai.filter((l) => l.nhan === nhan && l.dong === null);
    mocHuy[nhan] = { t: Date.now(), mo };
    /* ĐỐI CHỨNG của thước «sau huỷ»: ngay lúc đang tải, chính phép quét ấy PHẢI thấy thư mục `task-*` — không thấy thì
       thước mù và «không còn task-*» sau huỷ không chứng minh gì. */
    const tmpRoot = join(ctx.outputDir, '.retouch-download-tmp');
    const taskLucTai = existsSync(tmpRoot) ? readdirSync(tmpRoot).filter((t) => t.startsWith('task-')).length : 0;
    return { ok: mo.length > 0 && taskLucTai > 0, soKetNoiMo: mo.length, byteDaGui: mo.reduce((s, l) => s + l.byte, 0), taskLucTai };
  }
  if (viec === 'sau-huy') {
    const nhan = q.get('nhan');
    const moc = mocHuy[nhan];
    const dongSau = (moc?.mo ?? []).map((l) => (l.dong === null ? null : l.dong - moc.t));
    const le = [];
    const quet = (d) => { for (const t of readdirSync(d, { withFileTypes: true })) { const p = join(d, t.name); if (t.isDirectory()) quet(p); else le.push(p); } };
    quet(ctx.outputDir);
    const part = le.filter((p) => /\.(part|ytdl)$|\.part-Frag/.test(p));
    const tmpRoot = join(ctx.outputDir, '.retouch-download-tmp');
    const task = existsSync(tmpRoot) ? readdirSync(tmpRoot).filter((t) => t.startsWith('task-')) : [];
    const ra = le.filter((p) => !p.includes('/.retouch-download-tmp/') && basename(p) !== basename(ctx.cam.duong));
    const cam = existsSync(ctx.cam.duong) ? statSync(ctx.cam.duong) : null;
    const camNguyen = !!cam && cam.size === ctx.cam.size && cam.mtimeMs === ctx.cam.mtimeMs && sha(ctx.cam.duong) === ctx.cam.sha;
    const conSong = pgrep(`luot=${nhan}`);
    const ok = dongSau.length > 0 && dongSau.every((ms) => ms !== null && ms <= 1500) && !part.length && !task.length && !ra.length && camNguyen && !conSong.length;
    return { ok, ketNoiDongSauMs: dongSau, part: part.map((p) => basename(p)), task, fileMoi: ra.map((p) => basename(p)), fileCuNguyen: camNguyen, tienTrinhConSong: conSong.length };
  }
  if (viec === 'giet-app') {
    /* H30: giết ĐÚNG pid app (SIGKILL, không cả nhóm) sau khi trả lời — con yt-dlp phải sống tiếp làm mồ côi. */
    const pid = ctx.appPid;
    ctx.mocoi = { pidApp: pid, conTruoc: pgrep('luot=mocoi') };
    ctx.daGietApp = true;
    setTimeout(() => { try { process.kill(pid, 'SIGKILL'); } catch { /* đã chết */ } }, 300);
    return { ok: !!pid, pidApp: pid, conTruoc: ctx.mocoi.conTruoc };
  }
  if (viec === 'sau-mocoi') {
    const con = pgrep('luot=mocoi');
    const tt = join(homedir(), 'Library/Application Support', `${ID_APP}.selftest.${ctx.hoSoMoCoi}`, 'tien-trinh');
    const soBanGhi = existsSync(tt) ? readdirSync(tt).length : 0;
    return { ok: con.length === 0 && soBanGhi === 0, conSong: con.length, soBanGhi };
  }
  return { ok: false, loi: `việc lạ: ${viec}` };
}

/** pid các tiến trình có `mau` trong dòng lệnh (yt-dlp mang URL có `luot=…`) — chỉ ĐỌC. */
function pgrep(mau) {
  const r = spawnSync('/usr/bin/pgrep', ['-f', mau], { encoding: 'utf8' });
  return String(r.stdout || '').trim().split('\n').filter(Boolean).map(Number).filter((p) => p !== process.pid);
}

/* ── MỘT TIẾN TRÌNH APP ── */
async function chayApp({ bin, app, san, ten, fixture, han, env = {}, ctx, log }) {
  const raJson = join(san, `ket-qua-${ten}.json`);
  ctx.kichHoat = null;
  const con = soHuu(spawn(bin, [], {
    env: { ...process.env, ...env, SKY_SELFTEST: '1', SKY_SELFTEST_OUT: raJson, SKY_SELFTEST_TRANG: '/index.html?kichban=nghiemthu',
      SKY_SELFTEST_TIMEOUT_S: String(han - 15), SKY_SELFTEST_FIXTURE: JSON.stringify([fixture]) },
    stdio: ['ignore', 'pipe', 'pipe'], detached: true,
  }));
  con.stdout.on('data', (d) => log.push(String(d)));
  con.stderr.on('data', (d) => log.push(String(d)));
  ctx.appPid = con.pid;
  ctx.daGietApp = false;
  let thoat = null;
  con.on('exit', (m, tin) => { thoat = m ?? tin; });
  const t0 = Date.now();
  try {
    while (Date.now() - t0 < han * 1000 && !existsSync(raJson) && thoat === null) await new Promise((r) => setTimeout(r, 300));
    await new Promise((r) => setTimeout(r, 400));
    /* H30 lượt 1: người lái CỐ Ý giết app — không có file kết quả là đúng; hàng của lượt này do người lái ghi. */
    if (ctx.daGietApp && !existsSync(raJson)) return { bang: [], moiTruong: { mount: true, cuaSo: 'bị giết (H30)', engineOk: false }, giay: Math.round((Date.now() - t0) / 1000) };
    return docKetQua(raJson, `${GATE} ${ten}`, (k) => k.bang, () => {
      console.error(log.join('').slice(-3000));
      console.error(`── nhịp tim (15 cuối) ──\n${ctx.nhipTim.slice(-15).join('\n')}`);
      console.error(`  (chờ tối đa ${han} s · mã thoát app: ${thoat})`);
    });
  } finally {
    giet(con);
    for (let i = 0; i < 50 && con.exitCode === null && con.signalCode === null; i += 1) await new Promise((r) => setTimeout(r, 100));
  }
}

/* ── PDF: tìm /ICCBased · /OutputIntents, giải nén dòng hồ sơ /N 4, so sha256 với file nguồn ── */
function docPdf(duong) {
  const b = readFileSync(duong);
  const s = b.toString('latin1');
  const ra = { byte: b.length, iccBased: (s.match(/\/ICCBased/g) ?? []).length, outputIntents: s.includes('/OutputIntents'), gtsPdfx: s.includes('/GTS_PDFX'), trang: (s.match(/\/Type \/Page\b/g) ?? []).length, hoSo: [] };
  const re = /(\d+) 0 obj\s*<<([^]*?)>>\s*stream\r?\n/g;
  let m;
  while ((m = re.exec(s))) {
    const dict = m[2];
    if (!/\/N [134]\b/.test(dict) || /\/Subtype \/Image/.test(dict)) continue;
    const dai = Number((/\/Length (\d+)/.exec(dict) ?? [])[1]);
    const bat = m.index + m[0].length;
    let raw = b.subarray(bat, bat + dai);
    if (/\/FlateDecode/.test(dict)) { try { raw = inflateSync(raw); } catch { continue; } }
    if (raw.length < 128 || raw.subarray(36, 40).toString('latin1') !== 'acsp') continue;
    ra.hoSo.push({ n: Number((/\/N (\d)/.exec(dict) ?? [])[1]), lop: raw.subarray(12, 16).toString('latin1'), khongGian: raw.subarray(16, 20).toString('latin1').trim(), sha: createHash('sha256').update(raw).digest('hex') });
  }
  return ra;
}

/* ── PHÁN MỘT BẢNG ── */
function inBang(ten, kq, them = []) {
  console.log(`\n══ ${ten} ══════════════════════════════════════════════════════════════════════`);
  const mt = kq.moiTruong ?? {};
  console.log(`  mount ${String(mt.mount)} · cửa sổ ${mt.cuaSo ?? '?'} · engine ${String(mt.engineOk)} · ${kq.giay ?? '?'} s${kq.loi ? ` · TRANG NÉM: ${String(kq.loi).split('\n')[0]}` : ''}`);
  const bang = [...(kq.bang ?? []), ...them];
  if (kq.loi) bang.push({ phep: 'kịch bản chạy trọn (không ném)', loi: String(kq.loi).split('\n').slice(0, 3).join(' | ') });
  for (const h of bang) {
    const { phep, loi, khongDo, ...con } = h;
    console.log(`  ${loi ? '✗' : khongDo ? '⊘' : '✓'} ${phep}`);
    console.log(`      ${JSON.stringify(con).slice(0, 600)}`);
    if (loi) console.log(`      LỖI: ${loi}`);
    if (khongDo) console.log(`      KHÔNG ĐO ĐƯỢC: ${khongDo}`);
  }
  return bang;
}

/** Ảnh thu nhỏ (sips, cạnh dài `canh` px) của Demo — file gốc chỉ được ĐỌC. */
function thuNho(ten, dich, canh = 2000) {
  const goc = readdirSync(DEMO).find((f) => f.startsWith(`${ten}.`) && /\.jpe?g$/i.test(f));
  if (!goc) throw new Error(`không có ${ten} trong ${DEMO}`);
  const ra = join(dich, `${ten}.jpg`);
  const r = spawnSync('/usr/bin/sips', ['-Z', String(canh), join(DEMO, goc), '--out', ra], { encoding: 'utf8' });
  if (r.status !== 0 || !existsSync(ra)) throw new Error(`sips hỏng: ${r.stderr}`);
  return ra;
}

async function main() {
  let chon;
  try {
    chon = chonBinary(GATE, { bien: [], goiY: 'Cần engine ĐÓNG GÓI trong .app. Ví dụ: SKY_APP_PATH="/private/tmp/sky-build-AC/app/src-tauri/target/release/bundle/macos/SKY Engine.app"' });
  } catch (e) { console.error(`✗ ${e.message}`); process.exit(2); }
  const { app, bin, loai } = chon;
  const bn = inBienNhan(GATE, loai, bin);
  if (loai !== 'ban-cai') { console.error('✗ chỉ chạy BẢN CÀI (.app) — engine đóng gói + trang build'); process.exit(2); }
  const san = realpathSync(mkdtempSync('/private/tmp/sky-nghiemthu-'));
  const home = join(san, 'home');
  mkdirSync(join(home, 'Desktop'), { recursive: true });
  const ctx = { app, kichHoat: null, nhipTim: [], clip: null, outputDir: null, cam: null };
  const may = await dungMayChu(ctx);
  ctx.nhipTim = may.nhipTim;
  const urlNhip = `${may.goc}/nhip`;
  const urlLam = `${may.goc}/lam`;
  const tatCa = [];
  const log = [];
  let engine = null;
  const hoSoBen = `nt-rt-${randomBytes(4).toString('hex')}`;
  const hoSoMoCoi = `nt-mc-${randomBytes(4).toString('hex')}`;
  let pidApp1 = null;
  const idHoSoBen = `${ID_APP}.selftest.${hoSoBen}`;
  console.log(`▸ sân      ${san}\n▸ pha      ${CHI.join(', ')}`);
  try {
    const moEngine = async (ten) => { engine = chayEngine(app, home, join(san, `engine-${ten}.log`)); const u = await engine.url; console.log(`▸ engine ${ten} ${u} (HOME=${home})`); return u; };
    const dongEngine = async () => { if (engine) await engine.dung(); engine = null; };

    if (CHI.includes('vochung')) {
      const u = await moEngine('vochung');
      const kq = await chayApp({ bin, app, san, ten: 'vochung', ctx, log, han: 240, env: { HOME: home }, fixture: { nhanh: 'vochung', engineUrl: u, nhipTim: urlNhip } });
      await dongEngine();
      const them = [];
      const zips = readdirSync(join(home, 'Desktop')).filter((f) => f.endsWith('.zip'));
      if (!zips.length) them.push({ phep: 'người lái: .zip gom log nằm trên Desktop của HOME tạm', loi: `không có .zip trong ${join(home, 'Desktop')}` });
      else {
        const z = join(home, 'Desktop', zips[0]);
        const ds = spawnSync('/usr/bin/unzip', ['-Z1', z], { encoding: 'utf8' }).stdout.trim().split('\n');
        const giai = join(san, 'zip-giai');
        mkdirSync(giai, { recursive: true });
        spawnSync('/usr/bin/unzip', ['-q', '-o', z, '-d', giai]);
        const vanBan = [];
        const quet = (d) => { for (const t of readdirSync(d, { withFileTypes: true })) { const p = join(d, t.name); if (t.isDirectory()) quet(p); else vanBan.push(readFileSync(p, 'latin1')); } };
        quet(giai);
        const loHome = vanBan.some((t) => t.includes(home));
        const coLog = ds.some((f) => /(^|\/)engine\.log$/.test(f));
        them.push({ phep: 'người lái: gói log có engine.log, không lộ đường HOME thô (che thành ~)', zip: zips[0], soMuc: ds.length, mau: ds.slice(0, 8), coLog, loHome,
          ...(!coLog ? { loi: 'gói không có engine.log' } : loHome ? { loi: `gói chứa đường HOME thô ${home}` } : {}) });
      }
      /* Dấu build so với updates.json (bản RC/DMG) — không có file thì so bốn workspace với nhau (trang đã so với Rust). */
      const upd = ARG('updates');
      const buildRust = (kq.bang ?? []).find((h) => String(h.phep).startsWith('app_build_info'))?.build;
      if (upd) {
        const u2 = JSON.parse(readFileSync(upd, 'utf8'));
        them.push({ phep: `người lái: dấu build = updates.json (${basename(dirname(upd))})`, build: buildRust, updates: u2.build, version: u2.version,
          ...(buildRust !== u2.build ? { loi: `«${buildRust}» ≠ «${u2.build}»` } : {}) });
      } else them.push({ phep: 'người lái: dấu build so updates.json', khongDo: 'không có --updates (bản sân không có updates.json) — trang đã so bốn workspace với app_build_info', build: buildRust });
      tatCa.push(...inBang('VỎ CHUNG — About ×4 · Config Hub 1 024×700 · gom log', kq, them));
    }

    if (CHI.includes('album')) {
      const anhDir = join(san, 'anh-album');
      mkdirSync(anhDir, { recursive: true });
      const anh = ['demo_train_1', 'demo_train_2', 'demo_train_4', 'demo_train_5'].map((t) => thuNho(t, anhDir, 1600));
      const u = await moEngine('album');
      const kq = await chayApp({ bin, app, san, ten: 'album', ctx, log, han: 360, fixture: { nhanh: 'album', engineUrl: u, nhipTim: urlNhip, lenh: urlLam, anh, xuat: join(san, 'album-xuat'), icc: ICC } });
      await dongEngine();
      const them = [];
      const tim = (goc) => { const ra = []; const q = (d) => { if (!existsSync(d)) return; for (const t of readdirSync(d, { withFileTypes: true })) { const p = join(d, t.name); if (t.isDirectory()) q(p); else if (p.endsWith('.pdf')) ra.push(p); } }; q(goc); return ra; };
      const [pdfCo] = tim(join(san, 'album-xuat', 'co-icc'));
      const [pdfKhong] = tim(join(san, 'album-xuat', 'khong-icc'));
      const shaIcc = sha(ICC);
      if (!pdfCo) them.push({ phep: 'người lái: PDF có hồ sơ in', loi: 'không thấy file PDF' });
      else {
        const d = docPdf(pdfCo);
        const khop = d.hoSo.find((h) => h.sha === shaIcc);
        them.push({ phep: 'người lái: PDF CÓ hồ sơ — /ICCBased trên ảnh, /OutputIntents GTS_PDFX, dòng hồ sơ = file .icc nguồn (sha256)', ...d, shaNguon: shaIcc.slice(0, 12), hoSo: d.hoSo.map((h) => ({ ...h, sha: h.sha.slice(0, 12) })),
          ...(d.iccBased < 1 ? { loi: 'không có /ICCBased' } : !d.outputIntents || !d.gtsPdfx ? { loi: 'thiếu /OutputIntents GTS_PDFX' } : !khop ? { loi: 'không dòng hồ sơ nào trùng file .icc nguồn' } : khop.n !== 4 || khop.lop !== 'prtr' ? { loi: `hồ sơ nhúng /N ${khop.n} lớp ${khop.lop}` } : {}) });
      }
      if (!pdfKhong) them.push({ phep: 'người lái: đối chứng PDF không hồ sơ', loi: 'không thấy file PDF' });
      else {
        const d = docPdf(pdfKhong);
        them.push({ phep: 'người lái: đối chứng — PDF KHÔNG chọn hồ sơ thì không /OutputIntents, không hồ sơ CMYK', ...d, hoSo: d.hoSo.map((h) => ({ ...h, sha: h.sha.slice(0, 12) })),
          ...(d.outputIntents || d.hoSo.some((h) => h.n === 4) ? { loi: 'đối chứng mang hồ sơ in — thước không phân biệt được' } : {}) });
      }
      tatCa.push(...inBang('THIẾT KẾ · ALBUM — K10 · K11 · T9', kq, them));
    }

    if (CHI.includes('dlhuy')) {
      const nguon = join(san, 'nguon');
      mkdirSync(nguon, { recursive: true });
      ctx.clip = join(nguon, 'clip.mp4');
      const r = spawnSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=30', '-t', '30',
        '-f', 'lavfi', '-i', 'sine=frequency=440:duration=30', '-c:v', 'libx264', '-b:v', '2M', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', '-movflags', '+faststart', ctx.clip], { encoding: 'utf8' });
      if (r.status !== 0) throw new Error(`ffmpeg dựng nguồn hỏng: ${r.stderr}`);
      ctx.outputDir = join(san, 'tai-ve');
      mkdirSync(ctx.outputDir, { recursive: true });
      const cam = join(ctx.outputDir, 'da-co-tu-truoc.mp4');
      copyFileSync(ctx.clip, cam);
      ctx.cam = { duong: cam, size: statSync(cam).size, mtimeMs: statSync(cam).mtimeMs, sha: sha(cam) };
      const kq = await chayApp({ bin, app, san, ten: 'dlhuy', ctx, log, han: 240, fixture: { nhanh: 'dlhuy', nhipTim: urlNhip, lenh: urlLam, url: `${may.goc}/clip.mp4`, outputDir: ctx.outputDir } });
      /* `sau-huy` do trang gọi đã phán kết nối/.part/task/file cũ — ghi lại phán ấy thành hàng của người lái. */
      const them = (kq.bang ?? []).filter((h) => h.ngoai).map((h) => ({ phep: `người lái: sau «${String(h.phep).split(':')[0]}» — kết nối đóng ≤ 1,5 s, không .part/task-*, không file mới, file cũ nguyên, yt-dlp không sót`, ...h.ngoai, ...(h.ngoai.ok ? {} : { loi: 'xem các trường' }) }));
      tatCa.push(...inBang('DOWNLOAD — huỷ giữa lúc tải · Stop all', kq, them));
    }

    if (CHI.includes('mocoi')) {
      /* H30 qua cơ chế chung `so_nhom.rs`: tải yt-dlp → SIGKILL pid app → mở lại cùng hồ sơ → hộp mồ côi → «Stop all». */
      if (!ctx.clip) {
        const nguon = join(san, 'nguon');
        mkdirSync(nguon, { recursive: true });
        ctx.clip = join(nguon, 'clip.mp4');
        const r = spawnSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=30', '-t', '30',
          '-f', 'lavfi', '-i', 'sine=frequency=440:duration=30', '-c:v', 'libx264', '-b:v', '2M', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', '-movflags', '+faststart', ctx.clip], { encoding: 'utf8' });
        if (r.status !== 0) throw new Error(`ffmpeg dựng nguồn hỏng: ${r.stderr}`);
      }
      const outMc = join(san, 'tai-ve-mocoi');
      mkdirSync(outMc, { recursive: true });
      ctx.hoSoMoCoi = hoSoMoCoi;
      if (!pgrep('luot=mocoi').length) {
        const kq1 = await chayApp({ bin, app, san, ten: 'mocoi-1', ctx, log, han: 150, env: { SKY_SELFTEST_HO_SO: hoSoMoCoi }, fixture: { nhanh: 'mocoi', pha: 1, nhipTim: urlNhip, lenh: urlLam, url: `${may.goc}/clip.mp4`, outputDir: outMc } });
        pidApp1 = ctx.mocoi?.pidApp ?? null;
        await new Promise((r) => setTimeout(r, 1500));
        const con = pgrep('luot=mocoi');
        const ppid = con.map((p) => String(spawnSync('/bin/ps', ['-o', 'ppid=', '-p', String(p)], { encoding: 'utf8' }).stdout).trim());
        const them = [{ phep: 'người lái: SIGKILL pid app giữa lúc tải ⇒ yt-dlp còn sống, cha là launchd (ppid 1) — ca mồ côi DỰNG ĐƯỢC',
          daGiet: ctx.daGietApp, pidApp: pidApp1, con, ppid, ...(!ctx.daGietApp ? { loi: 'trang không xin giết app (không vào đang tải?)' } : !con.length ? { khongDo: 'yt-dlp chết theo app — không có mồ côi để kiểm' } : ppid.some((x) => x !== '1') ? { loi: `ppid ${ppid}` } : {}) }];
        tatCa.push(...inBang('H30 lượt 1 — app chết giữa lúc tải', kq1, them));
        if (con.length) {
          const kq2 = await chayApp({ bin, app, san, ten: 'mocoi-2', ctx, log, han: 120, env: { SKY_SELFTEST_HO_SO: hoSoMoCoi }, fixture: { nhanh: 'mocoi', pha: 2, nhipTim: urlNhip, lenh: urlLam } });
          tatCa.push(...inBang('H30 lượt 2 — mở lại cùng hồ sơ', kq2));
        }
      } else tatCa.push({ phep: 'H30', loi: 'đã có tiến trình luot=mocoi trước lượt — không chạy (tránh bắn nhầm)' });
    }

    if (CHI.includes('retouch')) {
      const anhDir = join(san, 'anh-retouch');
      mkdirSync(anhDir, { recursive: true });
      const anh = [thuNho('demo_train_10', anhDir), thuNho('demo_train_9', anhDir)];
      const xuat = join(san, 'rt-xuat');
      mkdirSync(xuat, { recursive: true });
      const thuMucHoSo = ['Application Support', 'Caches', 'Logs', 'WebKit', 'HTTPStorages'].map((d) => join(homedir(), 'Library', d, idHoSoBen));
      if (thuMucHoSo.some(existsSync)) throw new Error(`hồ sơ ${idHoSoBen} đã tồn tại trước lượt 1`);
      const u1 = await moEngine('retouch-1');
      const kq1 = await chayApp({ bin, app, san, ten: 'retouch-1', ctx, log, han: 480, env: { SKY_SELFTEST_HO_SO: hoSoBen }, fixture: { nhanh: 'retouch', pha: 1, engineUrl: u1, nhipTim: urlNhip, anh, xuat } });
      await dongEngine();
      const b1 = inBang('RETOUCH lượt 1 — khớp tông · ⌘Z · ⇧⌘Z · A→B→A · ⌘E', kq1);
      tatCa.push(...b1);
      if (kq1.moc?.chuKy) {
        const u2 = await moEngine('retouch-2');
        const kq2 = await chayApp({ bin, app, san, ten: 'retouch-2', ctx, log, han: 300, env: { SKY_SELFTEST_HO_SO: hoSoBen }, fixture: { nhanh: 'retouch', pha: 2, engineUrl: u2, nhipTim: urlNhip, anh, moc: kq1.moc } });
        await dongEngine();
        tatCa.push(...inBang('RETOUCH lượt 2 — mở lại (tiến trình mới, cùng hồ sơ)', kq2));
      } else tatCa.push({ phep: 'RETOUCH lượt 2 — mở lại', loi: 'lượt 1 không nộp mốc khung chốt — không mở lại' });
    }
  } finally {
    if (engine) await engine.dung();
    may.srv.close();
    /* H30: nhóm của app lượt 1 (yt-dlp mồ côi nếu «Stop all» hỏng) — chỉ nhóm do chính người lái đẻ ra. */
    if (pidApp1) { try { process.kill(-pidApp1, 'SIGKILL'); } catch { /* nhóm đã hết */ } }
    for (const id of [idHoSoBen, `${ID_APP}.selftest.${hoSoMoCoi}`]) {
      for (const d of ['Application Support', 'Caches', 'Logs', 'WebKit', 'HTTPStorages'].map((x) => join(homedir(), 'Library', x, id))) {
        if (/\.selftest\.nt-(rt|mc)-[a-f0-9]{8}$/.test(d) && existsSync(d)) rmSync(d, { recursive: true, force: true });
      }
    }
    const raFile = ARG('ra');
    if (raFile) writeFileSync(raFile, JSON.stringify({ bienNhan: bn, pha: CHI, bang: tatCa, nhipTim: ctx.nhipTim }, null, 1));
    if (GIU) { writeFileSync(join(san, 'app.log'), log.join('')); console.log(`▸ giữ sân ${san}`); } else rmSync(san, { recursive: true, force: true });
  }
  const hong = tatCa.filter((h) => h.loi);
  const khongDo = tatCa.filter((h) => !h.loi && h.khongDo);
  if (hong.length) throw new Do(`${hong.length}/${tatCa.length} phép ĐỎ${nhanNguoiChay(bn)}`);
  if (khongDo.length) {
    console.log(`${DAU_KHONG_DO_DUOC} ${GATE}: ${khongDo.length} phép không đo được — ${tatCa.length - khongDo.length} phép còn lại xanh${nhanNguoiChay(bn)}`);
    process.exitCode = MA_KHONG_DO_DUOC;
    return;
  }
  console.log(`✓ ${GATE} XANH — ${tatCa.length} phép (${CHI.join(', ')})${nhanNguoiChay(bn)}`);
}

main().catch((e) => { console.error(`✗ ${e instanceof Do ? e.message : String(e?.stack ?? e)}`); process.exitCode = e instanceof Do ? 1 : 2; });
