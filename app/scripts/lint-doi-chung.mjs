#!/usr/bin/env node
/**
 * ĐỐI CHỨNG DƯƠNG CHO CỔNG `check:lint` — «bàn đo này có mắt không?»
 *
 * VÌ SAO CÓ FILE NÀY. Một cổng xanh không chứng minh được gì cả cho tới khi có người chứng minh
 * nó biết ĐỎ. Kho này đã trả giá đúng kiểu ấy ba lần (§3 TRANG-THAI): một phép regex trong
 * `verify-track.ts` xanh suốt nhiều tháng trên chính file đang mang con bug nó sinh ra để canh.
 * Cho nên `eslint.config.js` không được nhận là «đã dựng» nếu chưa có file này chạy xanh.
 *
 * CÁCH LÀM — KHÔNG ĐỤNG MỘT BYTE NÀO CỦA KHO. Đề xuất gốc định xoá một biến khỏi mảng deps của
 * `Timeline.tsx` rồi trả lại; làm thế là sửa file thật hai lần và để lại một cửa sổ mà nếu
 * tiến trình chết giữa chừng thì kho mang bug. Ở đây ta CHÉP file sang thư mục tạm, bẻ ở BẢN
 * CHÉP, chạy eslint trên bản chép, rồi xoá thư mục tạm. Kho luôn sạch.
 *
 * BA PHÉP:
 *   1. Bản CHÉP NGUYÊN VẸN phải XANH (exit 0) — nếu đỏ thì bàn đo đang kêu vì chuyện khác,
 *      mọi kết luận sau đó vô nghĩa.
 *   2. Bản BẺ (xoá đúng một biến khỏi mảng deps) phải ĐỎ (exit 1) — và phải đỏ ĐÚNG luật
 *      `react-hooks/exhaustive-deps`, ĐÚNG dòng mảng deps, ĐÚNG tên biến đã xoá.
 *   3. Bản BỊT MIỆNG THỪA (thêm một `eslint-disable-next-line react-hooks/exhaustive-deps` ở
 *      chỗ vốn không có lỗi) phải ĐỎ — đây là phép canh riêng cho cờ
 *      `reportUnusedDisableDirectives`, thứ dễ bị tắt nhất khi ai đó vội.
 *   4. Vùng `scripts/`: bản chép NGUYÊN VẸN của một gate `.mjs` thật phải XANH; cấy một import
 *      thừa ⇒ ĐỎ đúng `no-unused-vars`; cấy `process.exit()` vào một `try` có `finally` ⇒ ĐỎ
 *      đúng luật §C-40 của kho.
 *
 * CHẠY: `node scripts/lint-doi-chung.mjs` (trong thư mục app/).
 */
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** File thật dùng làm khuôn. Chọn `zoom.ts`-hàng xóm thì quá nhỏ; chọn một thành phần Fast Cut
 *  thật để chứng minh cổng có quét tới `src/cut/`. */
const KHUON = 'src/cut/components/Timeline/Timeline.tsx';

/** Biến sẽ bị xoá khỏi mảng deps ở bản bẻ. Phải là biến CÓ THẬT trong một mảng deps của khuôn. */
const BIEN = 'pixelsPerSecond';

/** Khuôn cho vùng `scripts/`: một gate `.mjs` thật, có `import … from 'node:path'` để cấy thêm. */
const KHUON_MJS = 'scripts/check-cum.mjs';

let soLoi = 0;
let soPhep = 0;
const dat = (ten, dieuKien, chiTiet) => {
  soPhep++;
  if (dieuKien) {
    console.log(`  ✓ ${ten}`);
  } else {
    soLoi++;
    console.log(`  ✗ ${ten}\n      ${chiTiet}`);
  }
};

/** Chạy eslint trên MỘT file trong sân tạm, trả về { ma, thongDiep[] }. */
function chay(sanPath, tenFile) {
  const r = spawnSync(
    process.execPath,
    [join(APP, 'node_modules', 'eslint', 'bin', 'eslint.js'), tenFile, '--max-warnings', '0', '-f', 'json'],
    { cwd: sanPath, encoding: 'utf8' },
  );
  let ds = [];
  try {
    ds = JSON.parse(r.stdout || '[]').flatMap((x) =>
      x.messages.map((m) => ({ dong: m.line, luat: m.ruleId, loi: m.message })),
    );
  } catch {
    /* Bàn soát in ra thứ không phải JSON = cổng gãy; để `ma` nói chuyện.
       (Đừng mở chú thích này bằng chữ «eslint» — `/* eslint …` là một CHỈ THỊ cấu hình, và
       chính cổng mới bắt được nó ở lượt thử mở rộng sang `scripts/` ngày 12/09.) */
  }
  return { ma: r.status, ds, tho: (r.stdout || '') + (r.stderr || '') };
}

const san = mkdtempSync(join(tmpdir(), 'sky-lint-doichung-'));
try {
  /* Sân tạm cần: file khuôn (giữ nguyên đường dẫn tương đối để config `files` khớp), cấu hình
     eslint, và node_modules — dùng symlink cho node_modules để khỏi chép 500 MB. */
  mkdirSync(join(san, dirname(KHUON)), { recursive: true });
  mkdirSync(join(san, dirname(KHUON_MJS)), { recursive: true });
  const goc = readFileSync(join(APP, KHUON), 'utf8');
  cpSync(join(APP, 'eslint.config.js'), join(san, 'eslint.config.js'));
  spawnSync('ln', ['-s', join(APP, 'node_modules'), join(san, 'node_modules')]);
  writeFileSync(join(san, 'package.json'), JSON.stringify({ name: 'doi-chung', type: 'module' }));

  console.log('ĐỐI CHỨNG DƯƠNG CHO check:lint');
  console.log(`  khuôn: ${KHUON}  ·  sân tạm: ${san}`);

  /* ── PHÉP 1: bản nguyên vẹn phải XANH ─────────────────────────────────────────────── */
  writeFileSync(join(san, KHUON), goc);
  const p1 = chay(san, KHUON);
  dat('1 · bản chép NGUYÊN VẸN xanh (exit 0)', p1.ma === 0, `exit=${p1.ma}; ${JSON.stringify(p1.ds.slice(0, 3))}`);

  /* ── PHÉP 2: bẻ đúng một mảng deps → phải ĐỎ ───────────────────────────────────────── */
  /* Tìm mảng deps CHỨA biến: khuôn `}, [... pixelsPerSecond ...]);` cuối một useMemo/useCallback. */
  const reDeps = new RegExp(`\\n(\\s*)\\},\\s*\\[([^\\]]*\\b${BIEN}\\b[^\\]]*)\\]\\);`);
  const khop = goc.match(reDeps);
  if (!khop) {
    soLoi++;
    console.log(`  ✗ 2 · không tìm thấy mảng deps nào chứa '${BIEN}' trong khuôn — sửa hằng BIEN`);
  } else {
    const depsCu = khop[2];
    const depsMoi = depsCu
      .split(',')
      .map((s) => s.trim())
      .filter((s) => s && s !== BIEN)
      .join(', ');
    const be = goc.replace(reDeps, `\n${khop[1]}}, [${depsMoi}]);`);
    dat('2a · bản bẻ KHÁC bản gốc', be !== goc, 'thay thế không ăn');
    /* Dòng mảng deps trong bản bẻ — đếm từ vị trí khớp, cộng 1 vì khuôn bắt đầu bằng '\n'. */
    const dongDeps = be.slice(0, be.indexOf(`}, [${depsMoi}]);`)).split('\n').length;
    writeFileSync(join(san, KHUON), be);
    const p2 = chay(san, KHUON);
    dat('2b · bản bẻ ĐỎ (exit 1)', p2.ma === 1, `exit=${p2.ma}; ${p2.tho.slice(0, 400)}`);
    const dung = p2.ds.find(
      (m) => m.luat === 'react-hooks/exhaustive-deps' && m.loi.includes(BIEN),
    );
    dat(
      `2c · đỏ ĐÚNG luật exhaustive-deps và ĐÚNG tên biến '${BIEN}'`,
      Boolean(dung),
      JSON.stringify(p2.ds.slice(0, 5)),
    );
    dat(
      `2d · đỏ ĐÚNG dòng mảng deps (${dongDeps})`,
      dung ? dung.dong === dongDeps : false,
      `cổng báo dòng ${dung ? dung.dong : '—'}, mảng deps ở dòng ${dongDeps}`,
    );
  }

  /* ── PHÉP 3: chú thích bịt miệng THỪA → phải ĐỎ (canh reportUnusedDisableDirectives) ── */
  const be3 = goc.replace(
    /\nexport /,
    '\n// eslint-disable-next-line react-hooks/exhaustive-deps\nexport ',
  );
  dat('3a · cấy được một chỉ thị bịt miệng thừa', be3 !== goc, 'không tìm thấy chỗ cấy');
  writeFileSync(join(san, KHUON), be3);
  const p3 = chay(san, KHUON);
  dat('3b · chỉ thị bịt miệng THỪA làm cổng ĐỎ', p3.ma === 1, `exit=${p3.ma}`);
  dat(
    '3c · đỏ đúng vì «Unused eslint-disable directive»',
    p3.ds.some((m) => /Unused eslint-disable directive/i.test(m.loi)),
    JSON.stringify(p3.ds.slice(0, 5)),
  );

  /* ── PHÉP 4: vùng scripts/ — import thừa và exit trong try/finally phải ĐỎ ──────────── */
  const gocMjs = readFileSync(join(APP, KHUON_MJS), 'utf8');
  writeFileSync(join(san, KHUON_MJS), gocMjs);
  const p4 = chay(san, KHUON_MJS);
  dat('4a · gate .mjs chép NGUYÊN VẸN xanh (exit 0)', p4.ma === 0, `exit=${p4.ma}; ${JSON.stringify(p4.ds.slice(0, 3))}`);

  const thua = gocMjs.replace(/\nimport /, "\nimport { tmpdir as _khongDung } from 'node:os';\nimport ");
  writeFileSync(join(san, KHUON_MJS), thua);
  const p5 = chay(san, KHUON_MJS);
  dat(
    '4b · import thừa làm cổng ĐỎ đúng no-unused-vars',
    thua !== gocMjs && p5.ma === 1 && p5.ds.some((m) => m.luat === 'no-unused-vars' && m.loi.includes('_khongDung')),
    JSON.stringify(p5.ds.slice(0, 5)),
  );

  const exitTrong = `${gocMjs}\ntry {\n  process.exit(3);\n} finally {\n  console.log('không bao giờ in');\n}\n`;
  writeFileSync(join(san, KHUON_MJS), exitTrong);
  const p6 = chay(san, KHUON_MJS);
  dat(
    '4c · process.exit() trong try có finally làm cổng ĐỎ đúng luật §C-40',
    p6.ma === 1 && p6.ds.some((m) => m.luat === 'sky/khong-exit-trong-try-finally'),
    JSON.stringify(p6.ds.slice(0, 5)),
  );
} finally {
  rmSync(san, { recursive: true, force: true });
}

console.log(soLoi === 0 ? `\n✓ ${soPhep} phép thử — bàn đo có mắt` : `\n✗ ${soLoi}/${soPhep} phép thử đỏ`);
process.exit(soLoi === 0 ? 0 : 1);
