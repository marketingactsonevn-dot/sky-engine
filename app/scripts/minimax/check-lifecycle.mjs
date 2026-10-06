/**
 * GATE `check:minimax:lifecycle` — vòng đời sky-h3-bridge THẬT, không cần model.
 *
 * Spawn đúng binary sẽ ship, nói chuyện JSONL qua stdin/stdout như Tauri sẽ nói:
 *   ready → probe (root không tồn tại) = MODEL_LAYOUT_INVALID → status loaded:false
 *   → generate params hỏng = INVALID_PARAMS → cancel không job = NO_ACTIVE_JOB
 *   → shutdown = thoát mã 0. Thêm ca EOF: đóng stdin là bridge tự thoát (không mồ côi, §8.6).
 *
 * WHERE THE BINARY COMES FROM: the staged src-tauri/binaries/sky-h3-bridge-aarch64-apple-darwin (built
 * by dong-goi-h3.sh); if not staged, it is built from native/h3-bridge when the h3 build cache exists.
 * With neither → an EXPLICIT SKIP (like check:cut:args:sidecar) — that machine never ran dong-goi-h3.sh,
 * and a false red helps nobody.
 *
 * CA 4 THÊM 28/08 (mũi DỌN) — PROBE TRÊN KHO MODEL THẬT. Ba ca đầu cố ý chạy KHÔNG CẦN model,
 * nên tới hôm nay chưa phép máy nào từng thấy một layout model ĐÚNG: mọi phép đều nhìn nhánh
 * hỏng (`MODEL_LAYOUT_INVALID`). Đó là gate câm một nửa — một thay đổi làm `h3_load_dir` từ
 * chối MỌI kho vẫn xanh trọn ba ca. Nay máy Đại ca đã có đủ hai gói (FL2VA + Ref2VA, đo 28/08)
 * nên ca 4 hỏi chính kho ấy và đòi nhánh THÀNH CÔNG: device thật + modelBytes > 0 + probe
 * KHÔNG giữ context. Máy chưa có kho → BỎ QUA CÓ NÓI RÕ, cùng lệ với binary ở trên.
 * Kho đọc theo ĐÚNG luật Rust (`paths.rs::kho_hien_hanh`): `minimax-settings.json` → `modelRoot`
 * (serde camelCase), không có thì `kho_mac_dinh` — kho chung `KHO_CHUNG/MiniMax-H3` thắng trừ khi
 * CHỈ kho cũ có gói.
 *
 * SỬA 26/09 — ca 4 đã «⊘ BỎ QUA MỘT PHẦN» oan từ 28/08: bản cũ chỉ xét kho cũ trong Application
 * Support và đọc khoá `model_root` (Rust ghi `modelRoot`), còn máy dựng để 268 GB ở kho chung ⇒ ca
 * này không bao giờ chạy. Luật chọn kho là mã Rust nên JS phải CHÉP; `KHO_CHUNG` đọc thẳng từ
 * paths.rs, và các dòng neo `NEO_LUAT` đỏ ngay khi Rust đổi luật mà bản chép chưa theo. Bộ dò
 * được diễn trên fixture thư mục tạm (không weight nào, không bridge) TRƯỚC ca 4 — ca 4 vẫn chỉ
 * xanh khi bridge thật đọc được kho thật.
 */
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { homedir, tmpdir } from 'node:os';
import { boQuaCaGate, boQuaMotPhan } from '../hop-dong-bo-qua.mjs';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const STAGED = join(APP, 'src-tauri', 'binaries', 'sky-h3-bridge-aarch64-apple-darwin');
const LOCAL = join(APP, 'native', 'h3-bridge', 'sky-h3-bridge');
const CACHE = join(homedir(), 'Library', 'Caches', 'SKYEngine', 'h3-metal', 'src');

function timBinary() {
  if (existsSync(STAGED)) return STAGED;
  if (existsSync(LOCAL)) return LOCAL;
  if (existsSync(join(CACHE, 'libh3.a'))) {
    console.log('… chưa có bridge — build từ native/h3-bridge (cache Plan 02 còn nguyên)');
    execFileSync('make', ['-C', join(APP, 'native', 'h3-bridge')], { stdio: 'inherit' });
    if (existsSync(LOCAL)) return LOCAL;
  }
  return null;
}

const BIN = timBinary();
if (BIN === null) {
  boQuaCaGate(
    'check:minimax:lifecycle — chưa có sky-h3-bridge và cache h3-metal (~/Library/Caches/SKYEngine/h3-metal) ' +
      'cũng chưa build: chạy `bash app/dong-goi-h3.sh`.',
  );
}

/** Chạy MỘT phiên bridge: bơm các dòng request, gom event stdout, trả {events, code}. */
function phien(requests, { dongStdinSom = false, timeoutMs = 15000 } = {}) {
  return new Promise((resolvePhien, reject) => {
    const child = spawn(BIN, [], { stdio: ['pipe', 'pipe', 'pipe'] });
    const events = [];
    let dem = '';
    let stderrText = '';
    const dongHo = setTimeout(() => {
      child.kill('SIGKILL');
      reject(new Error(`bridge không thoát trong ${timeoutMs}ms; events=${JSON.stringify(events)}\nstderr=${stderrText}`));
    }, timeoutMs);
    child.stdout.on('data', (d) => {
      dem += d.toString('utf8');
      let i;
      while ((i = dem.indexOf('\n')) >= 0) {
        const dong = dem.slice(0, i).trim();
        dem = dem.slice(i + 1);
        if (dong.length > 0) events.push(JSON.parse(dong)); // dòng không phải JSON = protocol gãy → throw là ĐÚNG
      }
    });
    child.stderr.on('data', (d) => {
      stderrText += d.toString('utf8');
    });
    child.on('close', (code) => {
      clearTimeout(dongHo);
      resolvePhien({ events, code });
    });
    child.on('error', (e) => {
      clearTimeout(dongHo);
      reject(e);
    });
    for (const r of requests) child.stdin.write(`${JSON.stringify(r)}\n`);
    if (dongStdinSom || true) child.stdin.end(); // mọi ca đều đóng stdin sau khi bơm — shutdown/EOF là đường thoát
  });
}

let checks = 0;
const failures = [];
function check(ten, ok, chiTiet = '') {
  checks += 1;
  if (ok) console.log(`  ✓ ${ten}`);
  else {
    failures.push(ten);
    console.error(`  ✗ ${ten}${chiTiet ? ` — ${chiTiet}` : ''}`);
  }
}

console.log(`bridge: ${BIN}\n`);

/* ── Case 1: standard lifecycle without a model ─────────────────────────────────────────────── */
{
  const { events, code } = await phien([
    { v: 1, id: 'p1', cmd: 'probe', modelRoot: '/definitely/not/here' },
    { v: 1, id: 's1', cmd: 'status' },
    { v: 1, id: 'g1', cmd: 'generate', modelRoot: '/m', prompt: 'fox', outputPath: '/tmp/sky-h3-gate.mp4',
      params: { width: 865, height: 480, frames: 56, steps: 20 } },
    { v: 1, id: 'c1', cmd: 'cancel' },
    { v: 1, id: 'q1', cmd: 'shutdown' },
  ]);
  check('thoát mã 0 sau shutdown', code === 0, `code=${code}`);
  check('event đầu tiên là ready', events[0]?.type === 'ready', JSON.stringify(events[0]));
  check('ready khai h3Version 0.1.0-dev (pin Plan 02)', events[0]?.h3Version === '0.1.0-dev');
  check('ready chưa probe device (device="unprobed" — app launch không load gì)', events[0]?.device === 'unprobed');
  const p1 = events.find((e) => e.requestId === 'p1');
  check('probe root ma → error MODEL_LAYOUT_INVALID', p1?.type === 'error' && p1?.code === 'MODEL_LAYOUT_INVALID', JSON.stringify(p1));
  const s1 = events.find((e) => e.requestId === 's1');
  check('status nói loaded:false (probe không giữ context)', s1?.type === 'status' && s1?.loaded === false, JSON.stringify(s1));
  const g1 = events.find((e) => e.requestId === 'g1');
  check('generate width lệch bội 32 bị chặn TRƯỚC engine', g1?.type === 'error' && g1?.code === 'INVALID_PARAMS', JSON.stringify(g1));
  const c1 = events.find((e) => e.requestId === 'c1');
  check('cancel khi không có job → NO_ACTIVE_JOB', c1?.type === 'error' && c1?.code === 'NO_ACTIVE_JOB', JSON.stringify(c1));
  check('mọi event mang v:1', events.every((e) => e.v === 1));
}

/* ── Ca 2: EOF stdin = thoát tử tế (Tauri chết thì bridge không thành mồ côi) ─────────────── */
{
  const { events, code } = await phien([], { dongStdinSom: true });
  check('EOF stdin → bridge tự thoát mã 0', code === 0, `code=${code}`);
  check('phiên EOF vẫn chào ready trước khi thoát', events[0]?.type === 'ready');
}

/* ── Ca 3: khuôn hỏng không giết phiên — bridge trả error rồi sống tiếp ────────────────────── */
{
  const { events, code } = await phien([
    { id: 'thieu-v', cmd: 'status' },
    { v: 1, id: 'la', cmd: 'frobnicate' },
    { v: 1, id: 's2', cmd: 'status' },
    { v: 1, id: 'q2', cmd: 'shutdown' },
  ]);
  check('thoát 0 sau chuỗi request hỏng', code === 0, `code=${code}`);
  const loi = events.filter((e) => e.type === 'error' && e.code === 'BAD_REQUEST');
  check('thiếu v + cmd lạ → hai error BAD_REQUEST', loi.length === 2, JSON.stringify(loi));
  const s2 = events.find((e) => e.requestId === 's2');
  check('sau lỗi khuôn bridge vẫn trả lời status', s2?.type === 'status', JSON.stringify(s2));
}

/* ── Bộ dò kho — BẢN CHÉP của `paths.rs` (kho_hien_hanh → kho_mac_dinh → kho_mac_dinh_voi) ──── */
const PATHS_RS = readFileSync(join(APP, 'src-tauri', 'src', 'minimax', 'paths.rs'), 'utf8');
const KHO_CHUNG = PATHS_RS.match(/pub const KHO_CHUNG: &str = "([^"]+)";/)?.[1] ?? null;
/** Những dòng Rust mà bản chép dưới đây dựa vào — đổi một dòng là phải đổi `khoHienHanh`. */
const NEO_LUAT = [
  'root.join("FL2VA").is_dir() || root.join("Ref2VA").is_dir()',
  'let chi_kho_cu_co_model = !kho_co_model(&chung) && kho_co_model(&kho_cu_mac_dinh(home));',
  'if co_kho_chung && !chi_kho_cu_co_model {',
  'home.join("Library/Application Support/SKY Engine/Models/MiniMax-H3")',
  'home.join("Library/Application Support/SKY Engine/minimax-settings.json")',
  'Some(p) if p.is_absolute() => p.clone(),',
  '#[serde(rename_all = "camelCase", default)]',
];

const laThuMuc = (p) => existsSync(p) && statSync(p).isDirectory();

function khoHienHanh(home, khoChung) {
  const coModel = (root) => laThuMuc(join(root, 'FL2VA')) || laThuMuc(join(root, 'Ref2VA'));
  let caiDat = {};
  try {
    caiDat = JSON.parse(readFileSync(join(home, 'Library/Application Support/SKY Engine/minimax-settings.json'), 'utf8'));
  } catch {
    /* Thiếu/hỏng ⇒ mặc định — y như `doc_cai_dat`. */
  }
  if (typeof caiDat?.modelRoot === 'string' && caiDat.modelRoot.startsWith('/')) return caiDat.modelRoot;
  const khoCu = join(home, 'Library/Application Support/SKY Engine/Models/MiniMax-H3');
  const chung = join(khoChung, 'MiniMax-H3');
  const chiKhoCuCoModel = !coModel(chung) && coModel(khoCu);
  return laThuMuc(khoChung) && !chiKhoCuCoModel ? chung : khoCu;
}

{
  check('paths.rs còn khai KHO_CHUNG (bộ dò đọc thẳng hằng ấy)', KHO_CHUNG !== null);
  const lech = NEO_LUAT.filter((d) => !PATHS_RS.includes(d));
  check('paths.rs còn đúng các dòng luật mà bộ dò chép (lệch ⇒ sửa `khoHienHanh` cùng lượt)', lech.length === 0, lech.join(' | '));

  /* FIXTURE: năm máy giả trong thư mục tạm — chỉ thư mục, KHÔNG weight, không bridge. */
  const goc = mkdtempSync(join(tmpdir(), 'sky-mm-kho-'));
  try {
    const may = (ten, { chung = null, cu = [], caiDat = null } = {}) => {
      const home = join(goc, ten, 'home');
      const khoChung = join(goc, ten, 'Shared', 'AI_LIBRARY', 'SKY_Engine');
      const sky = join(home, 'Library/Application Support/SKY Engine');
      mkdirSync(sky, { recursive: true });
      if (chung !== null) {
        mkdirSync(khoChung, { recursive: true });
        for (const g of chung) mkdirSync(join(khoChung, 'MiniMax-H3', g), { recursive: true });
      }
      for (const g of cu) mkdirSync(join(sky, 'Models/MiniMax-H3', g), { recursive: true });
      if (caiDat !== null) writeFileSync(join(sky, 'minimax-settings.json'), JSON.stringify(caiDat));
      return { home, khoChung, khoCu: join(sky, 'Models/MiniMax-H3') };
    };
    const a = may('chi-kho-chung', { chung: ['FL2VA', 'Ref2VA'] });
    check('fixture: gói CHỈ nằm ở kho chung (không cài đặt, không kho cũ) ⇒ chọn kho chung — ca bản cũ bỏ lỡ',
      khoHienHanh(a.home, a.khoChung) === join(a.khoChung, 'MiniMax-H3'), khoHienHanh(a.home, a.khoChung));
    const b = may('chi-kho-cu-co-goi', { chung: [], cu: ['FL2VA', 'Ref2VA'] });
    check('fixture: kho chung có mà TRỐNG, kho cũ có gói ⇒ giữ kho cũ (§N3 — không bỏ rơi 268 GB)',
      khoHienHanh(b.home, b.khoChung) === b.khoCu, khoHienHanh(b.home, b.khoChung));
    const c = may('may-moi');
    check('fixture: máy mới không có kho chung ⇒ kho cũ trong Application Support',
      khoHienHanh(c.home, c.khoChung) === c.khoCu, khoHienHanh(c.home, c.khoChung));
    const d = may('cai-dat', { chung: ['FL2VA', 'Ref2VA'], caiDat: { modelRoot: '/Volumes/Ngoai/MiniMax-H3' } });
    check('fixture: `modelRoot` trong cài đặt máy thắng cả hai kho', khoHienHanh(d.home, d.khoChung) === '/Volumes/Ngoai/MiniMax-H3');
    const e = may('khoa-snake', { chung: ['FL2VA', 'Ref2VA'], caiDat: { model_root: '/Volumes/Ngoai/MiniMax-H3' } });
    check('đối chứng: khoá `model_root` (bản cũ đọc khoá này) KHÔNG phải khoá Rust ghi ⇒ bị bỏ qua',
      khoHienHanh(e.home, e.khoChung) === join(e.khoChung, 'MiniMax-H3'), khoHienHanh(e.home, e.khoChung));
  } finally {
    rmSync(goc, { recursive: true, force: true });
  }
}

/* ── Ca 4: KHO MODEL THẬT (nếu máy này có) — nhánh THÀNH CÔNG của h3_load_dir ─────────────── */
{
  const kho = khoHienHanh(homedir(), KHO_CHUNG ?? '');
  /* «Có kho» = có CẢ HAI thư mục gói. Một gói lẻ là kho tải dở: probe có thể đúng hoặc sai tuỳ
     gói nào thiếu, và một phép có hai câu trả lời đúng là một phép vô nghĩa. */
  const duGoi = existsSync(join(kho, 'FL2VA')) && existsSync(join(kho, 'Ref2VA'));
  if (!duGoi) {
    console.log('');
    boQuaMotPhan(`ca 4 (kho model thật): ${kho} chưa đủ FL2VA + Ref2VA — tải xong hai gói thì ca này tự chạy.`);
  } else {
    console.log(`\nca 4 — kho model THẬT: ${kho}`);
    const { events, code } = await phien([
      { v: 1, id: 'r1', cmd: 'probe', modelRoot: kho },
      { v: 1, id: 'r2', cmd: 'status' },
      { v: 1, id: 'q4', cmd: 'shutdown' },
    ], { timeoutMs: 120000 });
    check('thoát mã 0 sau probe kho thật', code === 0, `code=${code}`);
    const r1 = events.find((e) => e.requestId === 'r1');
    check('probe kho THẬT → status, KHÔNG phải MODEL_LAYOUT_INVALID', r1?.type === 'status', JSON.stringify(r1));
    check('probe kho thật khai modelBytes > 0 (đọc được metadata weight)',
      typeof r1?.modelBytes === 'number' && r1.modelBytes > 0, JSON.stringify(r1));
    check('probe kho thật khai device THẬT (không còn "unprobed")',
      typeof r1?.device === 'string' && r1.device.length > 0 && r1.device !== 'unprobed', JSON.stringify(r1));
    check('probe KHÔNG giữ context kể cả khi kho hợp lệ (loaded:false — §8.2)',
      r1?.loaded === false, JSON.stringify(r1));
    const r2 = events.find((e) => e.requestId === 'r2');
    check('status sau probe kho thật vẫn loaded:false', r2?.type === 'status' && r2?.loaded === false, JSON.stringify(r2));
  }
}

console.log(`\n${failures.length === 0 ? '✓ ĐẠT' : '✗ TRƯỢT'} — ${checks - failures.length}/${checks} phép thử`);
if (failures.length > 0) process.exit(1);
console.log('PASS MINIMAX_BRIDGE_LIFECYCLE');
