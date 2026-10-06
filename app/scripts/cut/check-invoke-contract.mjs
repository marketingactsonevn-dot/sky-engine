/**
 * HỢP ĐỒNG IPC GIỮA WORKSPACE CUT (TS) VÀ `cut.rs` (Rust) — kiểm bằng chữ, không cần cargo.
 *
 * Vì sao có: frontend gọi `invoke('run_cut', …)` bằng MỘT CHUỖI, Rust đăng ký `cut::run_cut` trong
 * `generate_handler![]` — hai bên không có gì ràng buộc nhau lúc biên dịch. Khi gộp hai app (15/08),
 * `run()` của FastCut bị bỏ và 12 lệnh phải chép tay sang `lib.rs` của host; thiếu một dòng là app
 * vẫn build xanh, tsc xanh, cargo xanh, và người dùng bấm START_RENDER nhận «command not found» lúc
 * chạy. Đây là loại lỗi CHỈ bắt được bằng cách đọc cả hai file và so tên — nên script này làm đúng
 * việc đó, và chạy trong `npm run check:cut`.
 *
 * Ba phép thử, đủ đối chứng âm (luật lưới kiểm của kho: một phép thử không thể trượt thì tệ hơn không có):
 *   1. mọi tên `invoke('x')` trong `src/cut/**` phải có `cut::x` HOẶC `watermark::x` trong
 *      `generate_handler!` của lib.rs;
 *   2. mọi lệnh đã đăng ký phải là `pub fn x` / `pub async fn x` trong ĐÚNG file của module nó
 *      (đăng ký một hàm không tồn tại là lỗi cargo, nhưng đăng ký hàm PRIVATE cũng là lỗi cargo —
 *      phép này chỉ để thông báo sớm hơn cargo);
 *   3. mọi tên `listen('ev')` trong `src/cut/**` phải được emit trong module tương ứng.
 * Tập rỗng ở bất kỳ vế nào ⇒ ĐỎ (mẫu số 0 là dạng số 1 của luật lưới kiểm).
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * 28/08 · HAI MODULE, KHÔNG CÒN MỘT (mũi WM-UI)
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Workspace Cut nay gọi hai module Rust: `cut.rs` (cắt) và `watermark.rs` + `watermark/` (xoá
 * watermark). Bản đầu của gate này ghim chết chuỗi `cut::` vào regex, nên sáu lệnh
 * `watermark::*` được đăng ký ĐÀNG HOÀNG trong lib.rs vẫn bị báo là «lib.rs không đăng ký
 * cut::watermark_detect» — một câu SAI SỰ THẬT, đúng loại câu làm người sửa đi tìm nhầm chỗ.
 * Nay bảng `MODULE` bên dưới là chỗ duy nhất khai «module nào, file nào»; thêm module thứ ba thì
 * thêm một dòng ở đó chứ không sửa regex.
 *
 * BẪY `//` TRONG TÊN EVENT — đã sập thật ở gate MiniMax 28/08 và chép sang đây để không sập lần
 * hai: `watermark://queue` CHỨA `//`, nên bản `stripLineComments` cắt cụt nó giữa dòng. Vì thế
 * tên LỆNH đọc từ bản đã strip (lệnh không bao giờ chứa `//`), còn GIÁ TRỊ HẰNG EVENT đọc từ
 * nguồn THÔ.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const CUT_SRC = join(APP, 'src', 'cut');
const LIB_RS = join(APP, 'src-tauri', 'src', 'lib.rs');

/**
 * MODULE RUST mà workspace Cut được phép gọi → file khai hàm của nó. Thêm module thì thêm MỘT
 * dòng ở đây; không có chỗ thứ hai nào ghim tên module nữa.
 */
const MODULE = {
  waveform: join(APP, 'src-tauri', 'src', 'waveform.rs'),
  cut: join(APP, 'src-tauri', 'src', 'cut.rs'),
  watermark: join(APP, 'src-tauri', 'src', 'watermark.rs'),
  // 31/08 — module thứ BA: bộ nghe của mũi phụ đề. Nó chạy whisper-cli và curl (không phải
  // ffmpeg) nên có file riêng, nhưng mượn sổ `cut::Running` để dùng chung nút Huỷ.
  phude: join(APP, 'src-tauri', 'src', 'phude.rs'),
  // 04/09 — module thứ TƯ: đọc nhật ký quay .xlsx (calamine), một lệnh `read_log_xlsx`.
  xlsx: join(APP, 'src-tauri', 'src', 'xlsx.rs'),
  /* 04/09 tối — module thứ NĂM: cửa tự kiểm chạy TRONG app thật (`tu_kiem_cau_hinh`,
     `tu_kiem_ket_qua`). Nó sinh ra vì gate jsdom ba lần nói xanh trong khi tiếng vẫn câm trên máy
     Đại ca — xem `docs/BAY-NATIVE.md` §L-10. Kịch bản đo sống ở `src/cut/tukiem/`, tức TRONG
     vùng gate này quét, nên không khai ở đây là gate báo «lib.rs không đăng ký» một câu sai sự thật. */
  tukiem: join(APP, 'src-tauri', 'src', 'tukiem.rs'),
  /* 24/09 — module thứ SÁU (HM-FC-04): nối lại nguồn mất khi mở dự án — hỏi file nào còn/mất và
     quét thư mục nhặt file theo tên. Mượn sổ `cut::Running` để Huỷ qua `cancel_cut`. */
  noilai: join(APP, 'src-tauri', 'src', 'noilai.rs'),
  /* 24/09 — module thứ BẢY (HM-AI-21): giọng đọc tiếng Việt — hỏi giọng của máy + đọc lời ra WAV qua
     osascript. Mượn sổ `cut::Running` để Huỷ qua `cancel_cut`. */
  giong_doc: join(APP, 'src-tauri', 'src', 'giong_doc.rs'),
  /* Module thứ TÁM: chữ bằng LLM local (`llm_san_sang` / `llm_sinh` / `llm_huy`) — kịch bản tự kiểm
     `src/cut/tukiem/doChuAi.tsx` gọi nó từ TRONG vùng gate này quét. */
  chu_llm: join(APP, 'src-tauri', 'src', 'chu_llm.rs'),
};

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(ts|tsx)$/.test(name)) out.push(p);
  }
  return out;
}

// Bỏ chú thích `// …` TRƯỚC khi đọc tên: một dòng bị comment ra vẫn còn chữ `cut::x` — đối chứng âm
// đầu tiên của chính script này (comment một dòng đăng ký) đã lọt vì thiếu bước này.
const stripLineComments = (text) => text.replace(/\/\/[^\n]*/g, '');

let failed = false;
const fail = (msg) => {
  failed = true;
  console.error(`✗ ${msg}`);
};

const tsRaw = walk(CUT_SRC).map((p) => readFileSync(p, 'utf8')).join('\n');
const tsSources = stripLineComments(tsRaw);
const invoked = new Set([...tsSources.matchAll(/invoke(?:<[^>]*>)?\(\s*'([a-z_]+)'/g)].map((m) => m[1]));
/* Tên event đọc từ NGUỒN THÔ và cho phép `:` `/` — xem bẫy `//` ở đầu file. `listen(HẰNG, …)`
   thì lấy giá trị hằng khai trong chính cây TS. */
const listened = new Set([...tsRaw.matchAll(/listen(?:<[^>]*>)?\(\s*'([a-z:/-]+)'/g)].map((m) => m[1]));
for (const m of tsRaw.matchAll(/listen(?:<[^>]*>)?\(\s*([A-Z][A-Z0-9_]*)\s*,/g)) {
  const hang = tsRaw.match(new RegExp(`${m[1]} = '([^'\\n]+)'`));
  if (hang) listened.add(hang[1]);
  else fail(`listen(${m[1]}) nhưng không đọc được giá trị hằng ${m[1]} trong src/cut`);
}

const lib = readFileSync(LIB_RS, 'utf8');
/* BẮT KHỐI SAU KHI ĐÃ LỘT CHÚ THÍCH — sửa 29/08, và đây là một lỗi ĐÃ CẮN THẬT.
   `[\s\S]*?` là non-greedy: nó dừng ở dấu `]` ĐẦU TIÊN. Ngày 29/08 mũi TỰ KIỂM thêm vào giữa
   danh sách lệnh một dòng chú thích có chữ `#[cfg]`, và dấu `]` trong CHÚ THÍCH ấy cắt cụt khối
   ngay tại đó: bảng lệnh đọc ra RỖNG, rồi mọi `invoke()` của front end bị báo là «lib.rs không
   đăng ký» — 30 câu sai sự thật cùng lúc, trong khi lib.rs đăng ký đủ cả. Lột chú thích TRƯỚC
   khi bắt khối là chỗ duy nhất chữa được cả họ lỗi ấy, không riêng chữ `#[cfg]`.
   (Ý định lột chú thích vốn đã có ở đây từ đầu — nó chỉ chạy MUỘN một bước.) */
const handlerBlock = stripLineComments(lib).match(/generate_handler!\[([\s\S]*?)\]/);
/** lệnh → module đã đăng ký nó. Map chứ không Set: phép 2 phải soi ĐÚNG file của module. */
const registered = new Map(
  handlerBlock
    // Tên module lấy TỪ BẢNG `MODULE` ở trên, không gõ lại vào regex: 31/08 thêm module thứ ba
    // (`phude`) và bản cũ ghim chết `(cut|watermark)` ở đây sẽ báo «lib.rs không đăng ký» cho ba
    // lệnh đã đăng ký đàng hoàng — đúng câu sai sự thật mà chú thích 28/08 ở trên vừa kể.
    ? [...stripLineComments(handlerBlock[1]).matchAll(new RegExp(`\\b(${Object.keys(MODULE).join('|')})::([a-z_]+)`, 'g'))].map((m) => [m[2], m[1]])
    : [],
);

/** module → { pubFns, emitted } */
const rust = {};
for (const [ten, duong] of Object.entries(MODULE)) {
  const raw = readFileSync(duong, 'utf8');
  const emitted = new Set([...raw.matchAll(/emit\(\s*"([a-z:/-]+)"/g)].map((m) => m[1]));
  /* Kênh khai bằng HẰNG (`pub const KENH: &str = "watermark://queue";` rồi `app.emit(KENH, …)`)
     — đọc giá trị hằng, và chỉ nhận khi hằng ấy THẬT SỰ được emit. Nếu chỉ nhận mọi hằng &str
     thì một chuỗi bất kỳ trong file cũng thành «đã emit», và phép 3 hết răng. */
  for (const m of raw.matchAll(/const\s+([A-Z][A-Z0-9_]*)\s*:\s*&str\s*=\s*"([^"]+)"/g)) {
    if (new RegExp(`emit\\(\\s*${m[1]}\\b`).test(raw)) emitted.add(m[2]);
  }
  rust[ten] = {
    pubFns: new Set([...raw.matchAll(/^pub (?:async )?fn ([a-z_]+)\(/gm)].map((m) => m[1])),
    emitted,
  };
}
const emitted = new Set(Object.values(rust).flatMap((r) => [...r.emitted]));

if (invoked.size === 0) fail('không tìm thấy một invoke() nào trong src/cut — regex hỏng hay cây trống?');
if (registered.size === 0) fail('không tìm thấy cut::*/watermark::* nào trong generate_handler! của lib.rs');
if (listened.size === 0) fail('không tìm thấy một listen() nào trong src/cut');
for (const [ten, r] of Object.entries(rust)) {
  if (r.pubFns.size === 0) fail(`không đọc được 'pub fn' nào trong module ${ten} — regex hỏng hay file trống?`);
}
/* Đối chứng âm cho phép 3: mũi watermark PHẢI có ít nhất một kênh khai bằng hằng. Không có nghĩa
   là vòng đọc hằng ở trên đã hỏng, và phép 3 sẽ xanh vì không có gì để so. */
if (rust.watermark.emitted.size === 0) fail('watermark.rs không khai kênh sự kiện nào — vòng đọc hằng &str đã hỏng?');

for (const name of invoked) {
  if (!registered.has(name)) {
    fail(`frontend gọi invoke('${name}') nhưng lib.rs không đăng ký ${Object.keys(MODULE).map((m) => `${m}::${name}`).join(' hay ')}`);
  }
}
for (const [name, mod] of registered) {
  if (!rust[mod].pubFns.has(name)) {
    fail(`lib.rs đăng ký ${mod}::${name} nhưng ${mod}.rs không có 'pub fn ${name}'`);
  }
  if (!invoked.has(name)) console.warn(`  ⚠ ${mod}::${name} được đăng ký nhưng không có invoke() nào gọi — dư, không phải lỗi`);
}
for (const ev of listened) {
  if (!emitted.has(ev)) fail(`frontend listen('${ev}') nhưng không module Rust nào emit("${ev}")`);
}

if (failed) process.exit(1);
const soPubFn = Object.values(rust).reduce((a, r) => a + r.pubFns.size, 0);
console.log(
  `✓ Hợp đồng IPC khớp: ${invoked.size} lệnh invoke ↔ ${registered.size} lệnh đăng ký ↔ ${soPubFn} pub fn ` +
    `(${Object.keys(MODULE).length} module); ${listened.size} sự kiện listen ↔ emit.`,
);
