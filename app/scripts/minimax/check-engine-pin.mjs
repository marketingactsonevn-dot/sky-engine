/**
 * GATE `check:minimax:engine-pin` — «refuse pin drift» + the h3 engine build prerequisites.
 *
 * Two contract PASS lines: H3_PIN_UNCHANGED + H3_ENGINE_PREREQUISITE.
 *   · The pin is NAILED INTO THE GATE (not only file-vs-file): upgrading the engine must be a
 *     DELIBERATE edit in both PINNED_COMMIT.txt and here, plus a gate + benchmark rerun — that is
 *     what «refuse drift» means.
 *   · The build prerequisites are read from the REPORT in the repo (BUILD-VERIFICATION.txt):
 *     offline, runnable on a machine that never built; if the build cache exists, its real
 *     products (libh3.a/h3.h) are checked too.
 */
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const VENDOR = join(APP, 'vendor', 'h3-metal');
const CACHE = join(homedir(), 'Library', 'Caches', 'SKYEngine', 'h3-metal', 'src');

/** Baseline pin of the h3-metal engine — VERBATIM. */
const PIN = '8974cc055ea9c02fcd14cc27dfda3e1027c05153';

let hong = [];
const soi = (ten, ok, chiTiet = '') => {
  if (ok) console.log(`  ✓ ${ten}`);
  else {
    hong.push(ten);
    console.error(`  ✗ ${ten}${chiTiet ? ` — ${chiTiet}` : ''}`);
  }
};

/* ── 1 · Pin không trôi ────────────────────────────────────────────────────────────────────── */
const pinFile = readFileSync(join(VENDOR, 'PINNED_COMMIT.txt'), 'utf8').trim();
soi('PINNED_COMMIT.txt đúng pin baseline', pinFile === PIN, `file ghi ${pinFile}`);

const buildInfo = readFileSync(join(VENDOR, 'BUILD-INFO.txt'), 'utf8');
soi('BUILD-INFO.txt ghi đúng commit pin', buildInfo.includes(`H3_COMMIT=${PIN}`));
soi('BUILD-INFO.txt xác nhận arm64', /ARCH=arm64/.test(buildInfo));

// Bridge build metadata records the exact upstream commit; it exists after the first dong-goi-h3.sh
// run and must carry the same pin.
const bridgeInfoPath = join(VENDOR, 'BRIDGE-BUILD-INFO.txt');
if (existsSync(bridgeInfoPath)) {
  soi(
    'BRIDGE-BUILD-INFO.txt cùng pin với engine',
    readFileSync(bridgeInfoPath, 'utf8').includes(`H3_COMMIT=${PIN}`),
  );
} else {
  console.log('  · chưa có BRIDGE-BUILD-INFO.txt (chưa chạy dong-goi-h3.sh sau Plan 05) — sẽ soi khi có');
}

if (hong.length > 0) {
  console.error('\n✗ TRƯỢT — pin engine đã trôi hoặc hồ sơ build lệch');
  process.exit(1);
}
console.log('PASS H3_PIN_UNCHANGED');

/* ── 2 · Engine build prerequisites — the verification report in the repo ─────────────────── */
const bienBan = readFileSync(join(VENDOR, 'BUILD-VERIFICATION.txt'), 'utf8');
soi('Biên bản Plan 02 ghi nhận make test thoát 0', /Mã thoát:\s*0/.test(bienBan));
soi('Biên bản Plan 02 ghi nhận 1768 checks upstream xanh', bienBan.includes('ok: 1768 checks'));
soi('Biên bản ghi đúng commit pin', bienBan.includes(PIN));

// Cache build còn trên máy này thì soi thêm sản phẩm thật (reuse, không clone bản thứ hai).
if (existsSync(CACHE)) {
  soi('cache có libh3.a (bridge relink từ đây)', existsSync(join(CACHE, 'libh3.a')));
  soi('cache có h3.h (public API)', existsSync(join(CACHE, 'h3.h')));
  soi('cache có h3_shaders.metal (tài nguyên runtime)', existsSync(join(CACHE, 'h3_shaders.metal')));
} else {
  console.log('  · cache Plan 02 không có trên máy này — biên bản trong repo là bằng chứng đủ');
}

if (hong.length > 0) {
  console.error('\n✗ TRƯỢT — tiền đề Plan 02 không còn nguyên');
  process.exit(1);
}
console.log('PASS H3_ENGINE_PREREQUISITE');
