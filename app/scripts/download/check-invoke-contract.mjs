/**
 * HỢP ĐỒNG IPC GIỮA WORKSPACE DOWNLOAD (TS) VÀ `download.rs` (Rust) — chép khuôn
 * `scripts/cut/check-invoke-contract.mjs`, vì đúng loại lỗi nó bắt đã xảy ra một lần khi gộp
 * FastCut: frontend gọi `invoke('x')` bằng MỘT CHUỖI, Rust đăng ký `download::x` — không gì ràng
 * buộc hai bên lúc biên dịch, thiếu một dòng là build xanh hết và người dùng nhận «command not
 * found» lúc bấm.
 *
 * Three checks with negative controls (an empty set on either side ⇒ RED; a zero denominator proves nothing):
 *   1. mọi `invoke('x')` trong `src/download/**` có `download::x` trong `generate_handler!`;
 *   2. mọi `download::x` đã đăng ký là `pub fn x` trong download.rs;
 *   3. mọi `listen('ev')` trong `src/download/**` có `emit("ev"` trong download.rs.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const DOWNLOAD_SRC = join(APP, 'src', 'download');
const LIB_RS = join(APP, 'src-tauri', 'src', 'lib.rs');
const DOWNLOAD_RS = join(APP, 'src-tauri', 'src', 'download.rs');

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(ts|tsx)$/.test(name)) out.push(p);
  }
  return out;
}

// Bỏ chú thích `// …` TRƯỚC khi đọc tên — một dòng bị comment ra vẫn còn chữ `download::x`; đối
// chứng âm đầu tiên của script gốc bên Cut đã lọt vì thiếu bước này.
const stripLineComments = (text) => text.replace(/\/\/[^\n]*/g, '');

const tsSources = walk(DOWNLOAD_SRC).map((p) => readFileSync(p, 'utf8')).join('\n');
const invoked = new Set(
  [...stripLineComments(tsSources).matchAll(/invoke(?:<[^>]*>)?\(\s*'([a-z_]+)'/g)].map((m) => m[1]),
);
const listened = new Set(
  [...stripLineComments(tsSources).matchAll(/listen(?:<[^>]*>)?\(\s*'([a-z-]+)'/g)].map((m) => m[1]),
);

const lib = readFileSync(LIB_RS, 'utf8');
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
    ? [...stripLineComments(handlerBlock[1]).matchAll(/download::([a-z_]+)/g)].map((m) => m[1])
    : [],
);

const downloadRs = readFileSync(DOWNLOAD_RS, 'utf8');
const pubFns = new Set([...downloadRs.matchAll(/^pub (?:async )?fn ([a-z_]+)\(/gm)].map((m) => m[1]));
const emitted = new Set([...downloadRs.matchAll(/emit\(\s*"([a-z-]+)"/g)].map((m) => m[1]));

let failed = false;
const fail = (msg) => {
  failed = true;
  console.error(`✗ ${msg}`);
};

if (invoked.size === 0) fail('không tìm thấy một invoke() nào trong src/download — regex hỏng hay cây trống?');
if (registered.size === 0) fail('không tìm thấy download::* nào trong generate_handler! của lib.rs');
if (listened.size === 0) fail('không tìm thấy một listen() nào trong src/download');

for (const name of invoked) {
  if (!registered.has(name)) fail(`frontend gọi invoke('${name}') nhưng lib.rs không đăng ký download::${name}`);
}
for (const name of registered) {
  if (!pubFns.has(name)) fail(`lib.rs đăng ký download::${name} nhưng download.rs không có 'pub fn ${name}'`);
  if (!invoked.has(name))
    console.warn(`  ⚠ download::${name} được đăng ký nhưng không có invoke() nào gọi — dư, không phải lỗi`);
}
for (const ev of listened) {
  if (!emitted.has(ev)) fail(`frontend listen('${ev}') nhưng download.rs không emit("${ev}")`);
}

/* BẤT BIẾN DL-02 «MỘT NGƯỜI DỰNG LỆNH» (24/08): mọi cú spawn yt-dlp phải đi qua
   `ytdlp_command(app)` — nơi DUY NHẤT gắn ba biến `_PYI_*` của cơ chế bung sẵn. Một spawn trần
   `command(&path)` trả nguyên giá 7,5–8,9 s + bung lại ~140 file mỗi lượt (đo trong doc DL-02
   của chính download.rs); `ytdlp_status_blocking` đã dính đúng bẫy này từ 16/08 tới 24/08 vì nó
   viết TRƯỚC khi DL-02 ra đời. Soi theo THÂN HÀM: hàm nào cầm kết quả `find_ytdlp` mà spawn
   không qua ytdlp_command là đỏ. (`pyi_build_home` và `update_ytdlp` được miễn CÓ CHỦ ĐÍCH:
   một bên đang tự nghiệm thu thư mục bung, một bên đang nghiệm thu binary MỚI chưa có home.) */
{
  const thanHam = (ten) => {
    const moc = downloadRs.indexOf(`fn ${ten}(`);
    if (moc < 0) return null;
    const ketThuc = downloadRs.indexOf('\nfn ', moc + 1);
    return downloadRs.slice(moc, ketThuc < 0 ? undefined : ketThuc);
  };
  const statusBody = thanHam('ytdlp_status_blocking');
  if (statusBody === null) {
    fail('không tìm thấy ytdlp_status_blocking trong download.rs — tên hàm đổi thì cập nhật phép thử này');
  } else {
    if (/command\(&(?:path|binary)\)/.test(stripLineComments(statusBody))) {
      fail('ytdlp_status_blocking spawn trần command(&path) — phải đi qua ytdlp_command(app) để hưởng _PYI_* (DL-02)');
    }
    if (!statusBody.includes('ytdlp_command(')) {
      fail('ytdlp_status_blocking không gọi ytdlp_command( — lượt --version của chip trạng thái mất env bung sẵn');
    }
  }
}

/* ONE-DOOR INVARIANT: `invoke(` may appear only in engine/native.ts. A component that calls it
   directly turns the gate red, not a warning. */
for (const file of walk(DOWNLOAD_SRC)) {
  if (file.endsWith(join('engine', 'native.ts'))) continue;
  if (/\binvoke(?:<[^>]*>)?\(/.test(stripLineComments(readFileSync(file, 'utf8')))) {
    fail(`${file.slice(APP.length + 1)} gọi invoke() trực tiếp — mọi lệnh phải đi qua engine/native.ts`);
  }
}

if (failed) process.exit(1);
console.log(
  `✓ Hợp đồng IPC khớp: ${invoked.size} lệnh invoke ↔ ${registered.size} lệnh đăng ký ↔ ${pubFns.size} pub fn; ` +
    `${listened.size} sự kiện listen ↔ emit; invoke() chỉ nằm trong engine/native.ts.`,
);
