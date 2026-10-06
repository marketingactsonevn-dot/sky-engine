#!/usr/bin/env node
/**
 * GATE GHI-PHIÊN ATOMIC — `npm run check:phien:atomic` (mũi RB §6D, 28/08).
 *
 * VÌ SAO CÓ GATE NÀY. `save_text_file` nhánh `directory` (cut.rs) là cửa ghi DUY NHẤT của
 * `retouch-session.json` / `fastcut-session.json` — file tự-lưu mỗi ~1 s giữ trọn việc dở của
 * người dùng. Từ 19/08 nó ghi tmp-rồi-rename (app chết giữa cú ghi không phá bản cũ), 28/08
 * thêm dọn mảnh `.tmp-*` (kể cả xác pid của lần app chết trước). Nhưng «atomic» là thứ vỡ IM
 * LẶNG: ai đổi lại `std::fs::write(&path, …)` thẳng thì tsc xanh, cargo build xanh, app chạy
 * y hệt — chỉ khác là một cú kill đúng lúc sẽ nuốt trọn phiên 2000 ảnh. Gate này làm lá chắn:
 *
 *   1. KHỚP NGUỒN — cut.rs phải còn `ghi_atomic_vao_thu_muc`, nhánh directory của
 *      `save_text_file` phải đi QUA nó (không ghi thẳng), và phép thử phải còn là #[test]
 *      (mỗi chốt dưới đây đã được mutation chứng minh đỏ lúc dựng — sổ mũi RB 28/08:
 *      thay tmp+rename bằng ghi thẳng → test đỏ ở «không được phá bản phiên cũ»).
 *   2. CHẠY THẬT — `cargo test --lib session_writes_are_atomic` (5 khối assert: ghi thường
 *      sạch tmp · ghi đè trọn · quét xác pid cũ · không đụng họ file khác · ghi hỏng giữ bản cũ).
 *
 * Máy không có cargo → đỏ RÕ LỜI, không miễn im lặng (cùng luật với check:dondep).
 */
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const nguon = readFileSync(join(APP, 'src-tauri', 'src', 'cut.rs'), 'utf8');

let hong = 0;
const loi = (m) => {
  hong += 1;
  console.error(`  ✗ ${m}`);
};

/* ── 1. KHỚP NGUỒN ─────────────────────────────────────────────────────────────────────── */

const CHOT = [
  ['fn ghi_atomic_vao_thu_muc(', 'ghi_atomic_vao_thu_muc biến mất — cửa ghi phiên hết atomic/hết test được'],
  ['.tmp-', 'họ tên mảnh «.tmp-» biến mất — không còn dấu vết ghi hai bước'],
];
for (const [mau, cau] of CHOT) if (!nguon.includes(mau)) loi(cau);

// Thân hàm ghi_atomic phải còn ĐỦ ba bước: write vào tmp → rename → quét xác. Cắt ở `}` cột 0.
const thanGhi = (nguon.split('fn ghi_atomic_vao_thu_muc')[1] ?? '').split('\n}')[0];
for (const [mau, cau] of [
  ['std::fs::rename(&tmp, &path)', 'ghi_atomic không còn rename tmp→đích — cú kill giữa write lại nuốt phiên'],
  ['read_dir(dir)', 'ghi_atomic không còn quét xác .tmp-* của lần app chết trước (§6D-6)'],
]) {
  if (!thanGhi.includes(mau)) loi(cau);
}

// Nhánh directory của save_text_file phải đi QUA ghi_atomic — ghi thẳng là đường tắt cấm.
const thanSave = (nguon.split('pub async fn save_text_file')[1] ?? '').split('\n}')[0];
if (!thanSave.includes('ghi_atomic_vao_thu_muc(')) {
  loi('save_text_file nhánh directory không còn gọi ghi_atomic_vao_thu_muc — file phiên ghi thẳng');
}

// Phép thử phải còn là #[test] — đổi tên/xoá/#[ignore] đều bắt tại đây.
if (!/\[test\][\s\S]{0,200}fn session_writes_are_atomic_and_leave_no_tmp_corpses\(/.test(nguon)) {
  loi('phép thử «session_writes_are_atomic_and_leave_no_tmp_corpses» không còn là #[test] trong cut.rs');
}
/* BẢN DỰ PHÒNG `.prev` (HM-KT-04): phép thử một-thế-hệ phải còn là #[test], và cửa ghi phiên
   phía TS phải còn xin nó — mất `giuBanTruoc` là mất lưới ngã sang khi file phiên hỏng, im lặng.
   Đối chứng dương lúc dựng: bỏ điều kiện «bản cũ có nội dung» ⇒ phép thử đỏ ở «bản rỗng không
   được đè dự phòng». */
if (!/\[test\][\s\S]{0,200}fn session_prev_keeps_exactly_one_generation\(/.test(nguon)) {
  loi('phép thử «session_prev_keeps_exactly_one_generation» không còn là #[test] trong cut.rs');
}
if (!thanGhiBenPrev(nguon)) {
  loi('ghi_atomic_vao_thu_muc không còn giữ bản cũ thành `.prev` bằng liên kết cứng TRƯỚC rename (HM-KT-04)');
}
if (!/giuBanTruoc:\s*true/.test(readFileSync(join(APP, 'src', 'lib', 'sessionPersist.ts'), 'utf8'))) {
  loi('sessionPersist.saveSessionFile không còn xin `giuBanTruoc: true` — file phiên mất bản dự phòng');
}
function thanGhiBenPrev(src) {
  const than = (src.split('fn ghi_atomic_vao_thu_muc')[1] ?? '').split('\n}')[0];
  const link = than.indexOf('std::fs::hard_link(&path, &prev)');
  const rename = than.indexOf('std::fs::rename(&tmp, &path)');
  return link >= 0 && rename > link;
}

/* ── 2. CHẠY THẬT ──────────────────────────────────────────────────────────────────────── */

const env = { ...process.env, PATH: `${process.env.HOME}/.cargo/bin:${process.env.PATH}` };
// Lọc `session_` chạy CẢ hai phép thử cửa ghi phiên (atomic + dự phòng `.prev`), đòi ≥ 2 đạt.
const r = spawnSync('cargo', ['test', '--lib', 'session_'], {
  cwd: join(APP, 'src-tauri'),
  env,
  encoding: 'utf8',
  timeout: 10 * 60 * 1000,
});
const out = `${r.stdout ?? ''}${r.stderr ?? ''}`;
const ket = out.match(/test result: (ok|FAILED)\. (\d+) passed; (\d+) failed/);
if (r.error) {
  loi(`không chạy được cargo (${r.error.message}) — cài Rust rồi chạy lại, gate ghi-phiên không được miễn`);
} else if (!ket) {
  loi(`cargo test không in dòng kết quả — log cuối:\n${out.split('\n').slice(-15).join('\n')}`);
} else if (ket[1] !== 'ok' || Number(ket[3]) > 0 || Number(ket[2]) < 2) {
  loi(`cargo test session_ ĐỎ: ${ket[2]} đạt, ${ket[3]} trượt (cần ≥ 2: atomic + .prev)`);
} else {
  console.log(`  cargo test session_ (atomic + .prev): ${ket[2]} đạt`);
}

/* ── 3. «ĐỌC KHÔNG ĐƯỢC» KHÔNG ĐƯỢC GIẢ DẠNG «CHƯA CÓ PHIÊN» (12/09) ────────────────────
   Một `catch { return null }` phía TS từng nuốt mọi thất bại đọc — quyền bị đổi sau Migration
   Assistant, file bị iCloud đẩy lên mây, I/O lỗi — thành «chưa có phiên». Ba mạch khôi phục đi
   tiếp IM LẶNG: Boss mở app thấy trống trơn, kết luận mất sạch việc, trong khi ba file JSON vẫn
   nằm nguyên trên đĩa. Nặng nhất là nhánh Thiết kế: nó bật `restoreConcluded` ngay khi không có
   chữ, và từ giây đó cổng XOÁ bản lưu được mở.
   Gate này canh phía NGUỒN vì cả ba mạch chỉ gãy khi có một hệ thống file thật hỏng — thứ không
   dựng lại được trên máy đang chạy gate (và §O cấm chmod lên thư mục phiên của Boss). Lõi Rust
   thì ĐO ĐƯỢC và đã có `cargo test doc_file_phien_phan_biet_vang_mat_voi_doc_khong_duoc`. */
const BA_MACH = [
  ['src/store/designSessionPersist.ts', 'Thiết kế (mạch nguy hiểm nhất — nó mở cổng xoá bản lưu)'],
  ['src/store/useStore.ts', 'Retouch'],
  ['src/cut/services/sessionAutosave.ts', 'Fast Cut'],
  ['src/lib/buoiChupPersist.ts', 'Buổi chụp'],
];
for (const [f, ten] of BA_MACH) {
  const src = readFileSync(join(APP, f), 'utf8');
  if (!src.includes('docFilePhien(')) {
    loi(`${f} (${ten}) không gọi \`docFilePhien\` — nó đang dùng cửa chỉ-trả-chữ, tức «đọc không được» lại thành «chưa có phiên»`);
  } else if (!/if\s*\(loi\)/.test(src)) {
    /* Hỏi «có nhánh `if (loi)` không» trên CẢ FILE, đừng soi một cửa sổ N ký tự sau lời gọi:
       bản đầu tôi soi 400 ký tự và nó báo đỏ OAN chính file Thiết kế — ở đó giữa lời gọi và
       nhánh xử lý có một khối chú thích dài giải thích vì sao nhánh ấy tồn tại. Cổng đỏ oan dạy
       người ta bỏ qua cổng. */
    loi(`${f} (${ten}) gọi \`docFilePhien\` nhưng KHÔNG đọc trường \`loi\` ngay sau đó — lấy chữ mà bỏ lỗi là quay về đúng con bug cũ`);
  }
}
const tk = readFileSync(join(APP, 'src/store/designSessionPersist.ts'), 'utf8');
const sauLoi = tk.split('if (loi)')[1]?.split('}')[0] ?? '';
if (/restoreConcluded\s*=\s*true/.test(sauLoi)) {
  loi('designSessionPersist: nhánh «đọc không được» vẫn bật `restoreConcluded` — đó là cổng XOÁ bản lưu, phải để ĐÓNG');
}
const rs = readFileSync(join(APP, 'src-tauri', 'src', 'cut.rs'), 'utf8');
if (!/fn doc_file_phien_dong_bo\(/.test(rs) || !/ErrorKind::NotFound/.test(rs)) {
  loi('cut.rs mất `doc_file_phien_dong_bo` hoặc thôi phân biệt bằng `ErrorKind::NotFound` — không được soi chữ trong câu lỗi của hệ điều hành');
}

if (hong > 0) {
  console.error(`✗ check:phien:atomic — ${hong} lỗi`);
  process.exit(1);
}
console.log('✓ phien:atomic: 16 phép (điểm danh nguồn + cargo test thật + «đọc không được» ≠ «chưa có phiên» + dự phòng .prev)');
