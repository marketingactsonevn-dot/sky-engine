#!/usr/bin/env node
/**
 * GATE `check:minimax:model-download` — proves RESUME with a local fixture, NO network, NO
 * weights. Fast (<10s) and offline, so it sits under check:tatca.
 *
 * Gate này soi HAI tầng:
 *   A. THE CURL ARG CONTRACT in Rust (minimax/download.rs) matches the pinned arg vector verbatim
 *      — separate args, `--continue-at -`, no shell. Đây là kiểu «contract check» quen
 *      của check:cut:ipc: đọc source như dữ liệu, khỏi cần build Rust trong gate Node.
 *   B. HÀNH VI RESUME THẬT với đúng arg vector đó + /usr/bin/curl thật + range-server giả:
 *        1. tải nửa chừng rồi GIẾT curl giữa transfer → .part cụt;
 *        2. chạy lại đúng lệnh → request thứ hai phải mang Range đúng offset;
 *        3. file cuối đủ 16 MiB, nội dung khớp fixture từng byte.
 *      (Logic sổ sách pause/cancel/verify của Rust đã có cargo test riêng — `cargo test
 *      minimax` — gate này không thay việc đó, nó canh phần curl-thật mà cargo test đơn vị
 *      không chạm tới trên CI thiếu mạng.)
 */
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, statSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { KICH_THUOC, taoFixture } from './fixtures/range-server.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const APP = resolve(HERE, '..', '..');
let loi = 0;
const fail = (m) => { console.error(`✗ ${m}`); loi += 1; };
const pass = (m) => console.log(`PASS ${m}`);

// ── A. Hợp đồng arg curl trong Rust ─────────────────────────────────────────
const rust = readFileSync(join(APP, 'src-tauri/src/minimax/download.rs'), 'utf8');
const ARGS_PLAN = '"-L", "--fail", "--retry", "3", "--retry-delay", "2", "--continue-at", "-", "--output"';
if (!rust.includes('lenh("/usr/bin/curl")')) fail('download.rs không spawn /usr/bin/curl qua lenh()');
if (!rust.includes(ARGS_PLAN)) fail('download.rs lệch arg vector Plan 04 Task 4 bước 3');
if (!loi) pass('MODEL_DL_CURL_CONTRACT');

// ── B. Resume thật với fixture ──────────────────────────────────────────────
const san = mkdtempSync(join(tmpdir(), 'sky-model-dl-'));
const part = join(san, 'f.bin.part');
const args = (url) => ['-L', '--fail', '--retry', '3', '--retry-delay', '2', '--continue-at', '-', '--output', part, url];

const server = spawn(process.execPath, [join(HERE, 'fixtures/range-server.mjs'), '0'], { stdio: ['ignore', 'pipe', 'inherit'] });
try {
  const port = await new Promise((ok, hong) => {
    let gom = '';
    const tre = setTimeout(() => hong(new Error('range-server không READY sau 10s')), 10_000);
    server.stdout.on('data', (d) => {
      gom += d;
      const m = gom.match(/RANGE_SERVER_READY (\d+)/);
      if (m) { clearTimeout(tre); ok(Number(m[1])); }
    });
  });
  const url = `http://127.0.0.1:${port}/f.bin`;
  const hits = [];
  server.stdout.on('data', (d) => {
    for (const m of String(d).matchAll(/HIT (\d+|full)/g)) hits.push(m[1]);
  });

  // 1. tải nửa chừng rồi giết: --limit-rate ghìm tốc độ để cú kill rơi GIỮA transfer.
  //    (limit-rate là phụ gia riêng của bước mô phỏng đứt — arg vector hợp đồng giữ nguyên.)
  const nua = spawn('/usr/bin/curl', ['--limit-rate', '8m', ...args(url)], { stdio: 'ignore' });
  await new Promise((ok) => setTimeout(ok, 700));
  nua.kill('SIGKILL');
  await new Promise((ok) => nua.on('exit', ok));
  if (!existsSync(part)) fail('.part không tồn tại sau cú đứt giữa chừng');
  const cut = statSync(part).size;
  if (!(cut > 0 && cut < KICH_THUOC)) fail(`.part phải cụt giữa chừng, đang ${cut}/${KICH_THUOC}`);
  else pass(`MODEL_DL_PART_CUT (${cut} byte)`);

  // 2. chạy lại ĐÚNG lệnh → curl tự nối bằng --continue-at -. Spawn ASYNC chứ không spawnSync:
  //    spawnSync chặn event loop là dòng «HIT» của server không bao giờ kịp về trước khi soi.
  const tiep = spawn('/usr/bin/curl', args(url), { stdio: 'ignore' });
  const ma = await new Promise((ok) => tiep.on('exit', ok));
  if (ma !== 0) fail(`curl resume thoát mã ${ma}`);
  await new Promise((ok) => setTimeout(ok, 300)); // cho chunk HIT cuối cùng kịp qua pipe
  const rangeHit = hits.find((h) => h !== 'full');
  if (!rangeHit) fail(`request resume không mang Range — hits: ${hits.join(',')}`);
  else if (Number(rangeHit) !== cut) fail(`Range resume ${rangeHit} ≠ offset .part ${cut}`);
  else pass(`MODEL_DL_RESUME_OFFSET (bytes=${rangeHit}-)`);

  // 3. đủ size + khớp fixture từng byte (so mẫu 4 KiB đầu/giữa/cuối — đọc trọn 16 MiB để so
  //    Buffer.equals cũng rẻ, làm luôn cho chắc).
  const xong = readFileSync(part);
  if (xong.length !== KICH_THUOC) fail(`file cuối ${xong.length} ≠ ${KICH_THUOC}`);
  else if (!xong.equals(taoFixture(KICH_THUOC))) fail('nội dung sau resume KHÔNG khớp fixture — nối sai offset?');
  else pass('MODEL_DL_CONTENT_EXACT');
} finally {
  server.kill();
  rmSync(san, { recursive: true, force: true });
}

if (loi) { console.error(`✗ check:minimax:model-download — ${loi} lỗi`); process.exit(1); }
console.log('✓ check:minimax:model-download — 4 phép');
// exit TƯỜNG MINH: pipe stdout của server con (đã kill) có thể còn giữ event loop sống —
// gate treo là check:tatca treo cả lượt, tệ hơn nhiều một cú exit thẳng.
process.exit(0);
