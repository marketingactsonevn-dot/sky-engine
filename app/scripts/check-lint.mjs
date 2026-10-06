#!/usr/bin/env node
/**
 * CỔNG `check:lint` — LUẬT HOOKS CHO CẢ BỐN WORKSPACE + TẦNG TĨNH CỦA `scripts/`
 *
 * Câu hỏi nó canh ở `src/`, đúng một câu: «có `useMemo`/`useCallback`/`useEffect` nào kê mảng phụ
 * thuộc khác với thứ thân nó thật sự đọc không?» Một mảng thiếu là một closure đọc GIÁ TRỊ CŨ —
 * không chậm, không đỏ, không ai biết, cho tới ngày màn hình kể một chuyện mà file ra không kể.
 *
 * Ở `scripts/` (gate + bàn đo) nó canh hai câu khác, vì `tsc` không đọc `.mjs/.js`: biến/import
 * thừa và tên chưa khai (`no-unused-vars`, `no-undef`), cộng luật §C-40 — không `process.exit()`
 * trong `try` có `finally`. Bộ luật ở `eslint.config.js`.
 *
 * Trước 12/09 câu hỏi ấy không có máy nào trả lời được trên 503 file `.ts/.tsx` của `src/`.
 * Lượt chạy đầu tiên đếm 24 chỗ / 16 file, trong đó có một con bug ĐANG SỐNG:
 * `VideoPlayer.tsx` ghi ô `overlaysRef` theo `[overlays]` thay vì `[lopHienThi]`, nên ẩn một
 * HÀNG lớp phủ (đổi `tracks`, không đổi `overlays`) là khung xem trước và hit-test tiếp tục kể
 * chuyện hàng đã ẩn. Một phép regex trong `scripts/cut/verify-track.ts` xanh suốt trên đúng file
 * ấy — nó đo dòng chữ có mặt, không đo cái chạy.
 *
 * VÌ SAO CỔNG NÀY GỌI ĐỐI CHỨNG DƯƠNG MỖI LƯỢT (chứ không chỉ lúc dựng). Kho này có bốn cách
 * để một cổng lint lặng lẽ hoá câm mà vẫn in màu xanh: ai đó đổi `files:` trong
 * `eslint.config.js`, ai đó hạ hai luật xuống `warn`, ai đó tắt
 * `reportUnusedDisableDirectives`, hoặc `eslint` biến mất khỏi `node_modules` sau một lượt
 * `npm ci`. Cả bốn đều cho `exit 0` trên một kho sạch. Nên trước khi soát `src`, cổng bẻ một
 * bản CHÉP của một file Fast Cut thật ở thư mục tạm và ĐÒI thấy đỏ. Giá: ~1 giây.
 *
 * KHÔNG BAO GIỜ CHẠY `--fix` Ở ĐÂY. Gợi ý của eslint cho `exhaustive-deps` là gợi ý MÁY, và ở
 * hai chỗ trong kho (`CutWorkspace.tsx`, `SegmentCard.tsx`) nghe theo nó là dựng lại đúng con
 * bug ResizeObserver đã trả giá một lần.
 *
 * CHẠY: `npm run check:lint`.
 */
import { spawnSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const ESLINT = join(APP, 'node_modules', 'eslint', 'bin', 'eslint.js');

/* ── 1 · ĐỐI CHỨNG DƯƠNG ────────────────────────────────────────────────────────────────────
   Bàn đo phải chứng minh nó biết ĐỎ trước khi ai được tin lời nó nói XANH. Chín phép, xem
   `scripts/lint-doi-chung.mjs`. */
const dc = spawnSync(process.execPath, [join(APP, 'scripts', 'lint-doi-chung.mjs')], {
  cwd: APP,
  encoding: 'utf8',
});
process.stdout.write(dc.stdout ?? '');
if (dc.status !== 0) {
  process.stderr.write(dc.stderr ?? '');
  console.log('\n✗ ĐỐI CHỨNG DƯƠNG ĐỎ — bàn đo không nhìn thấy con bug nó sinh ra để canh.');
  console.log('  Đừng tin lượt soát bên dưới. Xem `eslint.config.js` và `lint-doi-chung.mjs`.');
  process.exit(1);
}

/* ── 2 · SOÁT CẢ `src` LẪN `scripts` ─────────────────────────────────────────────────────────
   `--max-warnings 0`: bộ luật không khai cái nào ở mức `warn`, nhưng cờ này là hàng rào cho
   ngày có người hạ một luật xuống `warn` để cho qua một lượt. */
const t0 = Date.now();
const ra = spawnSync(process.execPath, [ESLINT, 'src', 'scripts', '--max-warnings', '0', '-f', 'json'], {
  cwd: APP,
  encoding: 'utf8',
  maxBuffer: 64 * 1024 * 1024,
});

let bang = [];
try {
  bang = JSON.parse(ra.stdout || '[]');
} catch {
  process.stderr.write(ra.stdout ?? '');
  process.stderr.write(ra.stderr ?? '');
  console.log('\n✗ eslint không trả JSON — cổng gãy, không phải kho đỏ.');
  process.exit(1);
}

const soFile = bang.length;
const soFileScripts = bang.filter((f) => f.filePath.startsWith(join(APP, 'scripts') + '/')).length;
const loi = bang.flatMap((f) =>
  f.messages.map((m) => ({
    file: f.filePath.replace(APP + '/', ''),
    dong: m.line,
    luat: m.ruleId ?? 'chỉ-thị-thừa',
    loi: m.message,
  })),
);

/* SỐ PHÉP THỬ là số file × ba câu hỏi mỗi file (hai luật của vùng ấy + soát chỉ thị bịt miệng),
   cộng số phép đối chứng dương tự khai. Đây là CẬN DƯỚI, đúng nếp `check-tatca.mjs` — một file
   4 220 dòng vẫn chỉ tính ba phép. */
const phepDoiChung = Number(/✓ (\d+) phép thử — bàn đo có mắt/.exec(dc.stdout ?? '')?.[1] ?? 0);
const soPhep = soFile * 3 + phepDoiChung;

if (loi.length > 0) {
  for (const x of loi) console.log(`  ✗ ${x.file}:${x.dong}  [${x.luat}] ${x.loi}`);
  console.log(
    `\n✗ ${loi.length} chỗ / ${new Set(loi.map((x) => x.file)).size} file — lint không cho qua.`,
  );
  console.log('  KHÔNG chạy `--fix`. Với luật hooks, mỗi chỗ chọn một trong ba, và ghi lý do:');
  console.log('    · thêm đúng cái deps thân hàm đọc  · bọc nguồn deps cho tham chiếu ổn định');
  console.log('    · chuyển sang ô ref (khi cửa của cha đổi danh tính mỗi lượt render)');
  console.log('  Bịt miệng bằng `eslint-disable` chỉ còn 0 suất: kho đã dùng hết 3/3.');
  process.exit(1);
}

console.log(
  `  ✓ ${soFile - soFileScripts} file src/ (2 luật hooks) + ${soFileScripts} file scripts/ ` +
    '(biến thừa · tên chưa khai · §C-40) sạch, kể cả soát chỉ thị bịt miệng',
);
console.log(
  `\n✓ ${soPhep} phép thử — check:lint xanh (${((Date.now() - t0) / 1000).toFixed(1).replace('.', ',')} s soát)`,
);
