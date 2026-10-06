/**
 * HỢP ĐỒNG IPC GIỮA WORKSPACE MINIMAX (TS) VÀ TẦNG RUST — `npm run check:minimax:ipc`.
 *
 * Chép khuôn `scripts/download/check-invoke-contract.mjs`, cùng loại lỗi nó bắt: frontend gọi
 * `invoke('x')` bằng MỘT CHUỖI, Rust đăng ký bằng một dòng khác — không gì ràng buộc lúc biên
 * dịch, thiếu một dòng là build xanh hết và người dùng nhận «command not found» lúc bấm. The gate
 * proves every command used by host.ts is registered.
 *
 * Phép thử:
 *   1. `invoke(` in src/minimax lives ONLY in host.ts (one door — the same invariant as the Download workspace);
 *   2. mọi lệnh host.ts gọi đều được đăng ký trong `generate_handler![]` của lib.rs;
 *   3. tên event mà host.ts listen phải được emit trong src-tauri/src/minimax*.
 *
 * Thiếu vế Rust (lib.rs / minimax.rs / src-tauri/src/minimax/) là ĐỎ, không bao giờ «bỏ qua»:
 * tầng Rust của MiniMax là mã đang chạy trong bản cài, mất nó là app hỏng.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const MINIMAX_SRC = join(APP, 'src', 'minimax');
const HOST_TS = join(MINIMAX_SRC, 'host.ts');
const LIB_RS = join(APP, 'src-tauri', 'src', 'lib.rs');
const MINIMAX_RS = join(APP, 'src-tauri', 'src', 'minimax.rs');
const MINIMAX_DIR_RS = join(APP, 'src-tauri', 'src', 'minimax');

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(ts|tsx)$/.test(name)) out.push(p);
  }
  return out;
}

// Bỏ chú thích `// …` TRƯỚC khi đọc tên lệnh — một dòng bị comment ra vẫn còn chữ lệnh (bài
// học đối chứng âm của script gốc bên Cut). CHÚ Ý CÁI BẪY ĐÃ SẬP THẬT ở chính gate này (28/08):
// tên event `minimax://model-download` CHỨA `//` — strip ngây thơ cắt cụt chuỗi giữa dòng và
// regex hằng số trôi qua nhiều dòng. Vì thế: tên LỆNH đọc từ bản strip (lệnh không chứa //),
// còn GIÁ TRỊ HẰNG EVENT đọc từ bản THÔ.
const stripLineComments = (text) => text.replace(/\/\/[^\n]*/g, '');

let failed = false;
const fail = (msg) => {
  failed = true;
  console.error(`✗ ${msg}`);
};

/* ── 1 · MỘT CỬA: invoke( chỉ trong host.ts ─────────────────────────────────────────────────── */
for (const file of walk(MINIMAX_SRC)) {
  if (file === HOST_TS) continue;
  if (/\binvoke(?:<[^>]*>)?\(/.test(stripLineComments(readFileSync(file, 'utf8')))) {
    fail(`${file.slice(APP.length + 1)} gọi invoke() trực tiếp — mọi lệnh MiniMax phải đi qua src/minimax/host.ts`);
  }
}

const hostRaw = readFileSync(HOST_TS, 'utf8');
const hostSrc = stripLineComments(hostRaw);
const invoked = new Set([...hostSrc.matchAll(/invoke(?:<[^>]*>)?\(\s*'([a-z_]+)'/g)].map((m) => m[1]));
const listened = new Set([...hostSrc.matchAll(/listen\(\s*([A-Z_]+|'[^'\n]+')/g)].map((m) => m[1]));
// Event khai bằng hằng MODEL_DOWNLOAD_EVENT — đọc giá trị hằng từ NGUỒN THÔ (xem bẫy `//` trên).
const eventNames = new Set();
for (const ten of listened) {
  if (ten.startsWith("'")) eventNames.add(ten.slice(1, -1));
  else {
    const m = hostRaw.match(new RegExp(`const ${ten} = '([^'\\n]+)'`));
    if (m) eventNames.add(m[1]);
    else fail(`không đọc được giá trị hằng event ${ten} trong host.ts`);
  }
}

if (invoked.size === 0) fail('không tìm thấy một invoke() nào trong host.ts — regex hỏng hay file trống?');
if (eventNames.size === 0) fail('không tìm thấy một listen() nào trong host.ts');

const lib = readFileSync(LIB_RS, 'utf8');

/* ── 2 · Mọi lệnh host.ts gọi phải nằm trong generate_handler! ─────────────────────────────── */
/* BẮT KHỐI SAU KHI ĐÃ LỘT CHÚ THÍCH — sửa 29/08, và đây là một lỗi ĐÃ CẮN THẬT.
   `[\s\S]*?` là non-greedy: nó dừng ở dấu `]` ĐẦU TIÊN. Ngày 29/08 mũi TỰ KIỂM thêm vào giữa
   danh sách lệnh một dòng chú thích có chữ `#[cfg]`, và dấu `]` trong CHÚ THÍCH ấy cắt cụt khối
   ngay tại đó: bảng lệnh đọc ra RỖNG, rồi mọi `invoke()` của front end bị báo là «lib.rs không
   đăng ký» — 30 câu sai sự thật cùng lúc, trong khi lib.rs đăng ký đủ cả. Lột chú thích TRƯỚC
   khi bắt khối là chỗ duy nhất chữa được cả họ lỗi ấy, không riêng chữ `#[cfg]`.
   (Ý định lột chú thích vốn đã có ở đây từ đầu — nó chỉ chạy MUỘN một bước.) */
const handlerBlock = stripLineComments(lib).match(/generate_handler!\[([\s\S]*?)\]/);
const registered = new Set(
  handlerBlock
    ? [...stripLineComments(handlerBlock[1]).matchAll(/([a-z_:]*minimax[a-z_:]*)/g)]
        .map((m) => m[1].split('::').pop())
    : [],
);
for (const name of invoked) {
  if (!registered.has(name)) fail(`host.ts gọi invoke('${name}') nhưng generate_handler! trong lib.rs không đăng ký lệnh này`);
}

/* ── 3 · Event listen phải được emit bên Rust ──────────────────────────────────────────────── */
const rustFiles = [];
if (existsSync(MINIMAX_RS)) rustFiles.push(MINIMAX_RS);
if (existsSync(MINIMAX_DIR_RS)) {
  for (const name of readdirSync(MINIMAX_DIR_RS)) {
    if (name.endsWith('.rs')) rustFiles.push(join(MINIMAX_DIR_RS, name));
  }
}
const rustSrc = rustFiles.map((p) => readFileSync(p, 'utf8')).join('\n');
for (const ev of eventNames) {
  if (!rustSrc.includes(`"${ev}"`)) {
    fail(`host.ts listen('${ev}') nhưng không thấy chuỗi "${ev}" trong src-tauri/src/minimax*`);
  }
}

if (failed) process.exit(1);
console.log(
  `✓ Hợp đồng IPC MiniMax khớp: ${invoked.size} lệnh invoke đều có trong generate_handler!; ` +
    `${eventNames.size} event listen ↔ emit; invoke() chỉ nằm trong host.ts.`,
);
