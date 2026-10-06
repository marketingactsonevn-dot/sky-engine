#!/usr/bin/env node
/**
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * DOCTEST CỦA RUST PHẢI BIÊN DỊCH ĐƯỢC — gate `check:rust:doc` (06/09)
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * VÌ SAO CÓ FILE NÀY — một nợ đỏ SUỐT BẢY BẢN CÀI mà không ai thấy.
 *
 * Ngày 31/08 một bảng vẽ được thêm vào đầu `sdcpp.rs` dưới dạng khối THỤT BỐN DẤU CÁCH:
 *
 *   //!     [A] xét model + dựng sân tạm      ← sờ đĩa
 *
 * Trong tài liệu Rust, khối thụt mặc định là **mã Rust**, nên `cargo test` đem bảng vẽ ấy đi biên
 * dịch và đỏ ngay ở ký tự `←`. Từ hôm đó tới 06/09, `cargo test` LUÔN đỏ — qua các bản 2.1 · 2.2 ·
 * 2.3 · 2.4 · 2.5 · 2.6 · 2.7 — mà sổ phát hành vẫn ghi «phải XANH TOÀN BỘ».
 *
 * VÌ SAO NÓ TRỐN ĐƯỢC LÂU THẾ, và đây mới là phần đáng nhớ:
 *   · `cargo test` in **nhiều dòng tổng**, mỗi đích một dòng. Dòng của unit test («274 passed»)
 *     nằm cách dòng của doctest («0 passed; 1 failed») một quãng, nên mắt đọc log dừng ở dòng đẹp.
 *   · HAI gate duy nhất có gọi cargo (`check:phien:atomic`, `check:dondep`) đều gọi kèm `--lib` +
 *     một tên phép thử ⇒ **doctest không nằm trong tầm của bất kỳ gate nào**.
 *   · Người chạy tay thì đọc mã thoát; mã thoát đỏ nhưng lẫn giữa hàng trăm dòng biên dịch.
 *
 * Bài học chung: **một đích kiểm không có gate soi thì nó đỏ bao lâu cũng được.** Gate này lấp
 * đúng khoảng ấy — nó không thay `cargo test` đầy đủ ở bước ① của sổ phát hành, nó chỉ bảo đảm
 * cái nhánh HAY BỊ BỎ QUÊN nhất luôn có người hỏi tới.
 *
 * Nhanh: hiện không còn doctest nào biên dịch được (mọi bảng vẽ đã rào ```text`), nên lượt chạy
 * chỉ tốn thời gian cargo dựng cây phụ thuộc — và nếu ai đó thêm một khối thụt mới, gate đỏ ngay.
 */
import { spawnSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const env = { ...process.env, PATH: `${process.env.HOME}/.cargo/bin:${process.env.PATH}` };

const r = spawnSync('cargo', ['test', '--doc'], {
  cwd: join(APP, 'src-tauri'),
  env,
  encoding: 'utf8',
  timeout: 15 * 60 * 1000,
});
const out = `${r.stdout ?? ''}${r.stderr ?? ''}`;

if (r.error) {
  console.error(`✗ check:rust:doc — không chạy được cargo (${r.error.message})`);
  process.exit(1);
}

/* Đọc DÒNG TỔNG chứ không đọc mã thoát: mã thoát đỏ cũng có thể vì cargo không tải được kho, và
   hai ca ấy cần hai câu trả lời khác nhau. Không có dòng tổng nào = cargo chưa chạy tới nơi. */
const ket = out.match(/test result: (ok|FAILED)\. (\d+) passed; (\d+) failed/);
if (!ket) {
  console.error('✗ check:rust:doc — cargo không in dòng kết quả doctest; 15 dòng cuối:');
  console.error(out.split('\n').slice(-15).join('\n'));
  process.exit(1);
}
if (ket[1] !== 'ok' || Number(ket[3]) > 0) {
  console.error(`✗ check:rust:doc — doctest ĐỎ: ${ket[2]} đạt, ${ket[3]} trượt`);
  console.error(out.split('\n').slice(-40).join('\n'));
  console.error('\nGần như luôn là một khối vẽ THỤT trong `//!` bị hiểu thành mã Rust — rào nó');
  console.error('bằng ```text thay vì thụt bốn dấu cách.');
  process.exit(1);
}
console.log(`✓ check:rust:doc — doctest biên dịch sạch (${ket[2]} đạt, ${ket[3]} trượt)`);
