#!/usr/bin/env node
/**
 * GATE `check:minimax:model-manifest`.
 *
 * Soát manifest ĐÃ CHECK-IN (không mạng, <1s — được phép nằm dưới check:tatca):
 *   1. repo/revision đúng chuỗi pin — downloader Rust dựng URL từ manifest, một revision lạ
 *      là tải một checkpoint KHÁC với cái engine đã verify.
 *   2. tổng dung lượng mỗi gói trong khoảng 100–180 GB — chặn hai tai nạn ngược chiều: manifest
 *      rỗng/cụt (generator gãy giữa chừng) và manifest phình (dính thư mục Diffusers gốc,
 *      chính là phần biến 288 GB thành 498 GB).
 *   3. mọi path thuộc đúng gói của nó hoặc là model_index.json gốc; CẤM tiền tố Diffusers gốc.
 *   4. không path trùng, không path tuyệt đối, không `..` — phía Rust cũng chặn (paths.rs)
 *      nhưng gate bắt sớm ngay khi ai đó tái sinh manifest sai.
 *   5. URL đúng host chính thức + đúng revision pin — chống một manifest bị sửa tay trỏ đi
 *      mirror lạ.
 *   6. ĐỒNG BỘ RUST: chuỗi pin trong model_manifest.rs phải bằng chuỗi ở đây — hai nguồn lệch
 *      là downloader verify một đằng, manifest tải một nẻo.
 *   7. ĐĂNG KÝ IPC: mọi lệnh minimax_* mà src/minimax/host.ts invoke phải có mặt
 *      trong generate_handler! của lib.rs — quên đăng ký là gate xanh hết nhưng chạy thì
 *      «command not found» (đúng vết xe dondep 20/08).
 */
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const REPO = 'MiniMaxAI/MiniMax-H3';
const REVISION = '42ed227ee7df40d41602854ae760620d6eb651fe';
const GB = 1e9;

let loi = 0;
const fail = (msg) => { console.error(`✗ ${msg}`); loi += 1; };
const pass = (msg) => console.log(`PASS ${msg}`);

const m = JSON.parse(readFileSync(join(APP, 'src/minimax/core/modelManifest.generated.json'), 'utf8'));

// ── 1. repo + revision pin ───────────────────────────────────────────────────
if (m.repo !== REPO) fail(`repo '${m.repo}' ≠ '${REPO}'`);
if (m.revision !== REVISION) fail(`revision '${m.revision}' ≠ pin '${REVISION}'`);
if (!loi) pass('MODEL_MANIFEST_PIN');

// ── 2–5. từng gói ────────────────────────────────────────────────────────────
const CAM_GOC = ['text_encoder/', 'transformer/', 'transformer_ref/', 'vae/', 'audio_vae/'];
for (const [id, goi] of Object.entries(m.packages)) {
  const prefix = { fl2va: 'FL2VA', ref2va: 'Ref2VA' }[id];
  if (!prefix) { fail(`gói lạ '${id}' — V1 chỉ có fl2va/ref2va`); continue; }
  if (goi.prefix !== prefix) fail(`${id}: prefix '${goi.prefix}' ≠ '${prefix}'`);
  if (!(goi.totalBytes > 100 * GB && goi.totalBytes < 180 * GB))
    fail(`${id}: totalBytes ${goi.totalBytes} ngoài khoảng 100–180 GB`);
  let tong = 0;
  const daThay = new Set();
  for (const f of goi.files) {
    tong += f.size;
    if (daThay.has(f.path)) fail(`${id}: path trùng '${f.path}'`);
    daThay.add(f.path);
    const hopLe = f.path === 'model_index.json' || f.path.startsWith(`${prefix}/`);
    if (!hopLe) fail(`${id}: path lạc gói '${f.path}'`);
    if (f.path.startsWith('/') || f.path.split('/').includes('..'))
      fail(`${id}: path nguy hiểm '${f.path}'`);
    for (const cam of CAM_GOC)
      if (f.path.startsWith(cam)) fail(`${id}: dính thư mục Diffusers gốc '${f.path}'`);
    const urlDung = `https://huggingface.co/${REPO}/resolve/${REVISION}/`;
    if (!f.url.startsWith(urlDung)) fail(`${id}: URL sai nguồn/revision '${f.url}'`);
    if (!(Number.isInteger(f.size) && f.size > 0)) fail(`${id}: size hỏng ở '${f.path}'`);
  }
  if (tong !== goi.totalBytes) fail(`${id}: totalBytes ${goi.totalBytes} ≠ tổng size ${tong}`);
}
if (!loi) pass('MODEL_MANIFEST_PACKAGES');

// ── 6. đồng bộ chuỗi pin với Rust ────────────────────────────────────────────
const rustSrc = readFileSync(join(APP, 'src-tauri/src/minimax/model_manifest.rs'), 'utf8');
if (!rustSrc.includes(REVISION)) fail('model_manifest.rs không chứa chuỗi revision pin');
if (!rustSrc.includes('modelManifest.generated.json'))
  fail('model_manifest.rs không include manifest generated');
if (!loi) pass('MODEL_MANIFEST_RUST_SYNC');

// ── 7. IPC host.ts ↔ generate_handler! ──────────────────────────────────────
const libRs = readFileSync(join(APP, 'src-tauri/src/lib.rs'), 'utf8');
/* BẮT KHỐI SAU KHI ĐÃ LỘT CHÚ THÍCH — sửa 29/08, và đây là một lỗi ĐÃ CẮN THẬT.
   `[\s\S]*?` là non-greedy: nó dừng ở dấu `]` ĐẦU TIÊN. Ngày 29/08 mũi TỰ KIỂM thêm vào giữa
   danh sách lệnh một dòng chú thích có chữ `#[cfg]`, và dấu `]` trong CHÚ THÍCH ấy cắt cụt khối
   ngay tại đó: bảng lệnh đọc ra RỖNG, rồi mọi `invoke()` của front end bị báo là «lib.rs không
   đăng ký» — 30 câu sai sự thật cùng lúc, trong khi lib.rs đăng ký đủ cả. Lột chú thích TRƯỚC
   khi bắt khối là chỗ duy nhất chữa được cả họ lỗi ấy, không riêng chữ `#[cfg]`.
   (Ý định lột chú thích vốn đã có ở đây từ đầu — nó chỉ chạy MUỘN một bước.) */
const handler = libRs.replace(/\/\/[^\n]*/g, '').match(/generate_handler!\[([\s\S]*?)\]/)?.[1] ?? '';
const daDangKy = new Set(
  [...handler.matchAll(/([a-z_][a-z0-9_:]*)\s*,?\s*(?:\n|$)/g)]
    .map((x) => x[1].split('::').pop()),
);
const BAT_BUOC = [
  'minimax_model_status', 'minimax_choose_model_root', 'minimax_set_model_root',
  'minimax_download_package', 'minimax_pause_download', 'minimax_resume_download',
  'minimax_cancel_download', 'minimax_accept_model_license', 'minimax_open_model_folder',
];
for (const cmd of BAT_BUOC)
  if (!daDangKy.has(cmd)) fail(`lệnh '${cmd}' chưa đăng ký trong generate_handler!`);
const hostPath = join(APP, 'src/minimax/host.ts');
if (existsSync(hostPath)) {
  const host = readFileSync(hostPath, 'utf8');
  for (const [, cmd] of host.matchAll(/invoke[^'"`]*['"`](minimax_[a-z_]+)['"`]/g))
    if (!daDangKy.has(cmd)) fail(`host.ts gọi '${cmd}' nhưng generate_handler! không có`);
}
if (!loi) pass('MODEL_MANIFEST_IPC_REGISTERED');

if (loi) { console.error(`✗ check:minimax:model-manifest — ${loi} lỗi`); process.exit(1); }
console.log('✓ check:minimax:model-manifest — 4 phép');
