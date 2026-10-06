#!/usr/bin/env node
/**
 * GATE DỌN DẸP DUNG LƯỢNG — `npm run check:dondep` (REL 27/08).
 *
 * VÌ SAO CÓ GATE NÀY. `storage_report` / `storage_purge` (src-tauri/src/dondep.rs) là cặp lệnh
 * ĐO và XOÁ ĐỆ QUY duy nhất mà webview gọi được — mọi module khác của app chỉ GHI file. Trước
 * 27/08 chúng có unit test nhưng KHÔNG có gate: một sửa đổi làm test lặng lẽ biến mất (đổi tên,
 * xoá, `#[ignore]`) hay tháo lá chắn symlink sẽ không làm đỏ một đèn nào của `check:tatca` —
 * đúng loại vỡ im lặng mà một lệnh xoá không được phép có.
 *
 * GATE LÀM HAI VIỆC, việc nào hỏng cũng đỏ:
 *
 *   1. KHỚP NGUỒN — dondep.rs phải còn nguyên các CHỐT AN TOÀN đã chứng minh bằng mutation
 *      (mỗi mẫu dưới đây từng được phá thử cho test đỏ rồi vá lại, sổ REL 27/08):
 *        · khoá JS → `resolve_purge_target` (enum đóng, không nhận path từ webview);
 *        · lá chắn symlink `file_type()` ở CẢ HAI hàm liệt kê sân tạm;
 *        · đủ 12 phép thử điểm danh theo TÊN — mất một cái là gate đỏ ngay tại đây,
 *          không cần đợi cargo.
 *
 *   2. CHẠY THẬT — `cargo test --lib dondep` (~2 s khi target/ đã ấm): whitelist gốc được dọn,
 *      vùng cấm, symlink/traversal, «đo không xoá», thiếu path → fail-safe, lỗi giữa chừng
 *      không xoá lố. Số phép ĐẠT phải ≥ SAN_PHEP — «12 hôm nay, 11 ngày mai» là có phép câm.
 *
 * Máy không có cargo (dev front-end thuần) → đỏ RÕ LỜI chứ không bỏ qua im lặng: gate của một
 * lệnh xoá mà tự miễn cho mình là không có gate.
 */
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = join(APP, 'src-tauri', 'src', 'dondep.rs');
const SAN_PHEP = 12; // mốc 27/08 — chỉ được TĂNG; giảm là có phép thử biến mất

const nguon = readFileSync(SRC, 'utf8');
let hong = 0;
const loi = (m) => {
  hong += 1;
  console.error(`  ✗ ${m}`);
};

/* ── 1. KHỚP NGUỒN ─────────────────────────────────────────────────────────────────────── */

// Chốt cấu trúc: mỗi mẫu là một lá chắn có thật, mất là mất luôn tầng bảo vệ tương ứng.
const CHOT = [
  ['enum PurgeTarget', 'enum PurgeTarget biến mất — khoá JS hết được giải qua một cửa'],
  ['fn resolve_purge_target(', 'resolve_purge_target biến mất — bước «khoá → đường dẫn» hết test được'],
  ['.retouch-download-tmp', 'tên cố định .retouch-download-tmp biến mất — downloadTemp hết bị đóng đinh'],
];
for (const [mau, cau] of CHOT) if (!nguon.includes(mau)) loi(cau);

// storage_purge phải đi QUA resolve_purge_target — đường tắt nào khác là một rm -rf mới.
// Cắt thân hàm ở dấu `}` đầu cột 0 (hàm Rust top-level đóng ở đó); không cắt thì phần test
// phía sau cũng chứa chuỗi này và phép kiểm thành vô nghĩa.
const thanPurge = (nguon.split('pub async fn storage_purge')[1] ?? '').split('\n}')[0];
if (!thanPurge.includes('resolve_purge_target(')) {
  loi('storage_purge không còn gọi resolve_purge_target — lệnh xoá đi đường tắt');
}

// Lá chắn symlink phải đứng ở CẢ HAI hàm liệt kê (cutStaging + downloadTemp).
const soLaChan = nguon.split('entry.file_type().is_ok_and(|t| t.is_dir())').length - 1;
if (soLaChan < 2) {
  loi(`lá chắn symlink file_type() chỉ còn ${soLaChan}/2 chỗ — xem chú thích REL 27/08 trong dondep.rs`);
}

// Điểm danh phép thử theo TÊN — đổi tên/xoá/quên #[test] đều bị bắt tại đây.
const PHEP = [
  'khoa_duoc_don_khong_bao_gio_tro_vao_vung_cam',
  'khoa_la_va_khoa_chi_do_tra_err',
  'purge_engine_design_don_dung_va_khong_dung_presets',
  'purge_download_temp_khong_dung_file_nguoi_dung',
  'du_gia_de_don_hai_chieu',
  'symlink_trong_san_tam_bi_bo_qua',
  'symlink_scene_splitter_khong_vao_danh_sach_cut',
  'do_va_liet_ke_khong_xoa_gi',
  'thieu_hoac_di_dang_fail_safe_khong_no_pham_vi',
  'moi_muc_tieu_nam_trong_goc_cho_phep',
  'loi_giua_chung_khong_xoa_lo',
  'measure_dem_dung_byte_va_file',
];
for (const ten of PHEP) {
  if (!new RegExp(`\\[test\\][\\s\\S]{0,40}fn ${ten}\\(`).test(nguon)) {
    loi(`phép thử «${ten}» không còn là #[test] trong dondep.rs`);
  }
}
if (nguon.includes('#[ignore]')) loi('dondep.rs có #[ignore] — phép thử bị tắt tiếng');

/* ── 2. CHẠY THẬT ──────────────────────────────────────────────────────────────────────── */

const env = { ...process.env, PATH: `${process.env.HOME}/.cargo/bin:${process.env.PATH}` };
const r = spawnSync('cargo', ['test', '--lib', 'dondep'], {
  cwd: join(APP, 'src-tauri'),
  env,
  encoding: 'utf8',
  timeout: 10 * 60 * 1000,
});
const out = `${r.stdout ?? ''}${r.stderr ?? ''}`;
const ket = out.match(/test result: (ok|FAILED)\. (\d+) passed; (\d+) failed/);
if (r.error) {
  loi(`không chạy được cargo (${r.error.message}) — cài Rust rồi chạy lại, gate xoá không được miễn`);
} else if (!ket) {
  loi(`cargo test không in dòng kết quả — log cuối:\n${out.split('\n').slice(-15).join('\n')}`);
} else {
  const [, , dat, truot] = ket;
  if (Number(truot) > 0 || ket[1] !== 'ok') loi(`cargo test dondep ĐỎ: ${dat} đạt, ${truot} trượt`);
  else if (Number(dat) < SAN_PHEP) loi(`cargo chỉ chạy ${dat}/${SAN_PHEP} phép — có phép câm`);
  else console.log(`  cargo test dondep: ${dat} đạt (sàn ${SAN_PHEP})`);
}

if (hong > 0) {
  console.error(`✗ check:dondep — ${hong} lỗi`);
  process.exit(1);
}
console.log(`✓ dondep: ${PHEP.length + CHOT.length + 2} phép (điểm danh nguồn + cargo test thật)`);
