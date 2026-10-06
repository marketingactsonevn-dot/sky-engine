#!/usr/bin/env node
/**
 * EXPORT CHẾT — `npm run check:export-chet` (23/09).
 *
 * VÌ SAO CÓ FILE NÀY. `tsconfig` bật `noUnusedLocals`, nên một hàm/hằng KHÔNG export mà không ai
 * dùng là tsc đỏ ngay. Chữ `export` tắt đúng phép đó: một khi đã export, tsc coi như «có thể có
 * người dùng ở đâu đó» và im. Đợt kiểm kê 23/09 đếm ~45 export chết thật (không file nào import,
 * chính file khai cũng không dùng) — nhiều cái đeo chú thích «GIỮ» với lý do đã sai, vài cái là
 * bản sao TS của luật Rust mà chỉ gate đọc. Dọn xong mà không có máy canh thì chúng mọc lại.
 *
 * ĐỊNH NGHĨA «CHẾT» — CẢ HAI VẾ:
 *   (a) không module nào nhập tên ấy từ module khai nó (`import { x }`, `import * as M` rồi `M.x`,
 *       `const { x } = await import(…)`, `(await import(…)).x`, re-export `export { x } from`);
 *   (b) chính file khai cũng không dùng tên ấy ở chỗ nào khác (mã đã bóc chú thích).
 * Export chỉ «thừa chữ export» (vế b còn dùng) KHÔNG bị bắt — nó là mã sống, dọn chữ `export` là
 * việc thẩm mỹ, không phải việc của gate này.
 *
 * QUÉT: mọi `.ts/.tsx` dưới `src/` là NƠI KHAI; mọi `.ts/.tsx/.mjs/.js` dưới `src/` + `scripts/` là
 * NƠI DÙNG. Nhập theo đường tương đối, theo `/src/…` (người lái nạp trang đo bằng chuỗi) và theo
 * `@/…` đều được giải về file.
 *
 * NGOẠI LỆ PHẢI CÓ TÊN VÀ LÝ DO (`GIU`): thứ được đọc bằng VĂN BẢN chứ không bằng `import` (test
 * engine parse `types.ts`), module nạp bằng `ssrLoadModule`. Dòng nào không còn khớp một export
 * chết là dòng MỒ CÔI ⇒ đỏ — bảng chỉ được co, không được mục.
 *
 * ĐỐI CHỨNG ĐỎ mỗi lượt: một cây mã giả có một export chết, một export chỉ-thừa-chữ, một export
 * được nhập qua namespace, một qua `await import` — bộ dò phải bắt ĐÚNG một cái.
 *
 *     node scripts/check-export-chet.mjs
 */
import { lstatSync, readdirSync, readFileSync, existsSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = join(APP, 'src');

/**
 * Export được phép «chết» trong mắt gate — mỗi dòng: file (tương đối `app/`), tên, lý do.
 * Lý do phải nói AI đọc nó và đọc BẰNG GÌ.
 */
const GIU = [
  { file: 'src/lib/facemeshConnections.ts', ten: 'FACEMESH_FACE_OVAL',
    ly_do: 'engine/tests/test_landmark_coverage.py đọc bảng cạnh bằng văn bản (thứ tự vòng oval của lớp 2)' },
  { file: 'src/lib/types.ts', ten: 'PIPELINE_VERSION_VA_MUN_TRUOC_MAU',
    ly_do: 'engine/tests/test_phien_ban_xu_ly.py đọc hằng bằng văn bản để so với params.py' },
  { file: 'src/lib/types.ts', ten: 'PIPELINE_VERSION_PHUC_HOI_TRUOC_MAU',
    ly_do: 'engine/tests/test_phien_ban_xu_ly.py đọc hằng bằng văn bản để so với params.py' },
  { file: 'src/lib/types.ts', ten: 'PIPELINE_VERSION_FACE_SIZE_LOCAL',
    ly_do: 'engine/tests/test_phien_ban_xu_ly.py đọc hằng bằng văn bản để so với params.py' },
  { file: 'src/lib/types.ts', ten: 'PIPELINE_VERSION_HEADPOSE_CANONICAL',
    ly_do: 'engine/tests/test_phien_ban_xu_ly.py đọc hằng bằng văn bản để so với params.py' },
  { file: 'src/cut/services/songService.ts', ten: 'demLuotGiaiMa',
    ly_do: 'scripts/cut/verify-song.ts (check:cut:song) gọi nó qua import động của service để đếm lượt giải mã' },
];

const BO_QUA_THU_MUC = new Set(['node_modules', 'dist', 'target', '.git']);
function moiFile(dir, duoi, ra = []) {
  for (const ten of readdirSync(dir)) {
    if (BO_QUA_THU_MUC.has(ten)) continue;
    const p = join(dir, ten);
    const st = lstatSync(p);
    if (st.isSymbolicLink()) continue;
    if (st.isDirectory()) moiFile(p, duoi, ra);
    else if (duoi.some((d) => ten.endsWith(d)) && !ten.endsWith('.d.ts')) ra.push(p);
  }
  return ra;
}

/** Bóc chú thích, GIỮ chuỗi (đường import nằm trong chuỗi). Thô nhưng đủ cho việc tìm tên. */
function bocChuThich(s) {
  return s
    .replace(/\/\*[\s\S]*?\*\//g, (k) => k.replace(/[^\n]/g, ' '))
    .split('\n')
    .map((d) => d.replace(/(^|[^:'"`\\])\/\/.*$/, '$1'))
    .join('\n');
}

const DUOI_GIAI = ['', '.ts', '.tsx', '.mjs', '.js', '/index.ts', '/index.tsx'];
function giai(tuFile, spec) {
  let goc;
  if (spec.startsWith('.')) goc = resolve(dirname(tuFile), spec);
  else if (spec.startsWith('/src/')) goc = join(APP, spec);
  else if (spec.startsWith('@/')) goc = join(SRC, spec.slice(2));
  else return null;
  goc = goc.replace(/\?.*$/, '');
  for (const d of DUOI_GIAI) {
    const p = goc + d;
    if (existsSync(p) && !lstatSync(p).isDirectory()) return p;
  }
  return null;
}

/** Các tên một file KHAI export: `{ ten, dong }`. */
function khaiExport(ma) {
  const ra = [];
  const dongCua = (i) => ma.slice(0, i).split('\n').length;
  const RE = /^export\s+(?:declare\s+)?(?:default\s+)?(?:async\s+)?(?:abstract\s+)?(?:const|let|var|function\*?|class|interface|type|enum)\s+([A-Za-z_$][\w$]*)/gm;
  for (const m of ma.matchAll(RE)) ra.push({ ten: m[1], dong: dongCua(m.index) });
  // `export { a, b as c }` (không `from`) — tên XUẤT RA là vế sau `as`.
  for (const m of ma.matchAll(/^export\s+(?:type\s+)?\{([^}]*)\}\s*(?!from)[;\n]/gm)) {
    for (const phan of m[1].split(',')) {
      const t = phan.trim().replace(/^type\s+/, '');
      if (!t) continue;
      const ten = t.includes(' as ') ? t.split(' as ')[1].trim() : t;
      ra.push({ ten, dong: dongCua(m.index), laTen: true });
    }
  }
  return ra;
}

/** Ghi mọi lần DÙNG tên từ module khác: Map<fileĐích, Set<tên>> + Set file bị nhập `*`. */
function ghiNhap(tuFile, ma, dung, dungHet, giaiFn) {
  const them = (dich, ten) => {
    if (!dich) return;
    if (!dung.has(dich)) dung.set(dich, new Set());
    dung.get(dich).add(ten);
  };
  const tenTrongNgoac = (khoi) => khoi.split(',').map((x) => x.trim().replace(/^type\s+/, ''))
    .filter(Boolean).map((x) => x.split(/\s+as\s+|:\s*/)[0].trim());
  // import X, { a, b as c } from '…'  ·  import type { … } from '…'  ·  export { a } from '…'
  for (const m of ma.matchAll(/(?:import|export)\s+(?:type\s+)?([\w$]+\s*,\s*)?(?:\{([^}]*)\}|\*\s+as\s+([\w$]+)|([\w$]+))?\s*from\s*['"]([^'"]+)['"]/g)) {
    const dich = giaiFn(tuFile, m[5]);
    if (!dich) continue;
    if (m[1] || m[4]) them(dich, 'default');
    if (m[2]) for (const t of tenTrongNgoac(m[2])) them(dich, t);
    if (m[3]) {
      for (const u of ma.matchAll(new RegExp(`\\b${m[3]}\\.([\\w$]+)`, 'g'))) them(dich, u[1]);
      // Namespace đưa đi như một GIÁ TRỊ (`cua: cuaSam`, `f(M)`) — bên nhận dùng tên nào thì máy quét
      // không lần theo được, nên coi như dùng hết (bảng mô tả của `ModelKhoBlock` là ca này).
      if (new RegExp(`(?<![\\w$.])${m[3]}(?![\\w$]|\\s*\\.)`).test(ma.replace(m[0], ''))) dungHet.add(dich);
    }
  }
  // export * from '…' — mọi tên của đích coi như được dùng tiếp (người dùng thật đứng sau barrel).
  for (const m of ma.matchAll(/export\s+\*\s+from\s*['"]([^'"]+)['"]/g)) {
    const dich = giaiFn(tuFile, m[1]);
    if (dich) dungHet.add(dich);
  }
  // const { a, b: c } = await import('…')  ·  const M = await import('…'); M.x  ·  (await import('…')).x
  // M cũng có thể được GÁN sau (`let M = null; try { M = await import('…') } catch …` — khuôn bàn đo muốn
  // báo «nạp hỏng» thay vì chết) và được bóc tiếp (`const { a } = M`).
  for (const m of ma.matchAll(/(?:(?:const|let|var)\s+\{([^}]*)\}|(?<![\w$.])([\w$]+))\s*=\s*await\s+import\(\s*['"]([^'"]+)['"]\s*\)/g)) {
    const dich = giaiFn(tuFile, m[3]);
    if (!dich) continue;
    if (m[1]) for (const t of tenTrongNgoac(m[1])) them(dich, t);
    if (m[2]) {
      for (const u of ma.matchAll(new RegExp(`\\b${m[2]}\\.([\\w$]+)`, 'g'))) them(dich, u[1]);
      for (const u of ma.matchAll(new RegExp(`(?:const|let|var)\\s+\\{([^}]*)\\}\\s*=\\s*${m[2]}\\s*[;\\n]`, 'g'))) {
        for (const t of tenTrongNgoac(u[1])) them(dich, t);
      }
    }
  }
  for (const m of ma.matchAll(/import\(\s*['"]([^'"]+)['"]\s*\)\s*\)?\s*\.\s*([\w$]+)/g)) {
    them(giaiFn(tuFile, m[1]), m[2]);
  }
  // import('…').then((M) => M.x) / .then(({ a }) => …)
  for (const m of ma.matchAll(/import\(\s*['"]([^'"]+)['"]\s*\)\s*\.then\(\s*\(?\s*(?:\{([^}]*)\}|([\w$]+))/g)) {
    const dich = giaiFn(tuFile, m[1]);
    if (!dich) continue;
    if (m[2]) for (const t of tenTrongNgoac(m[2])) them(dich, t);
    if (m[3]) for (const u of ma.matchAll(new RegExp(`\\b${m[3]}\\.([\\w$]+)`, 'g'))) them(dich, u[1]);
  }
  // ssrLoadModule('/src/…') — người gọi nhận cả module; coi như dùng hết.
  for (const m of ma.matchAll(/ssrLoadModule\(\s*['"`]([^'"`]+)['"`]/g)) {
    const dich = giaiFn(tuFile, m[1]);
    if (dich) dungHet.add(dich);
  }
}

/** Tên có được DÙNG trong chính file khai không (ngoài dòng khai). */
function dungTaiCho(ma, ten, dongKhai) {
  const dong = ma.split('\n');
  // `(?<!\w\.)` loại truy cập thuộc tính `obj.ten`, nhưng GIỮ `...ten` (spread) và `ten.x`.
  const re = new RegExp(`(?<![\\w$])(?<![\\w$]\\.)${ten.replace(/\$/g, '\\$')}(?![\\w$])`);
  return dong.some((d, i) => i + 1 !== dongKhai && re.test(d));
}

/** Chạy trên một «cây» { đường → nội dung } — dùng cho cả cây thật lẫn đối chứng. */
function timChet(cay, noiKhai, giaiFn = giai) {
  const dung = new Map();
  const dungHet = new Set();
  const maSach = new Map();
  for (const [p, tho] of cay) {
    const ma = bocChuThich(tho);
    maSach.set(p, ma);
    ghiNhap(p, ma, dung, dungHet, giaiFn);
  }
  const chet = [];
  for (const p of noiKhai) {
    if (dungHet.has(p)) continue;
    const ma = maSach.get(p);
    const daDung = dung.get(p) ?? new Set();
    for (const { ten, dong, laTen } of khaiExport(ma)) {
      if (daDung.has(ten)) continue;
      // `export { x }` gom lại một tên đã khai ở chỗ khác trong file — tên ấy được chấm ở chỗ khai.
      if (laTen) continue;
      if (dungTaiCho(ma, ten, dong)) continue;
      chet.push({ file: p, ten, dong });
    }
  }
  return chet;
}

let failed = false;
const fail = (m) => { failed = true; console.error(`✗ ${m}`); };

/* ── Đối chứng đỏ ─────────────────────────────────────────────────────────────────────────── */
{
  const A = join(APP, '__doi_chung__', 'a.ts');
  const B = join(APP, '__doi_chung__', 'b.ts');
  const cay = new Map([
    [A, [
      'export const CHET = 1;',
      'export const THUA_CHU = 2;',
      'export function goiNs() { return THUA_CHU; }',
      'export const QUA_AWAIT = 3;',
      '/* export const TRONG_CHU_THICH = 4; */',
      'export const QUA_GAN_SAU = 5;',
      'export const QUA_BOC_TIEP = 6;',
    ].join('\n')],
    [B, [
      "import * as M from './a';",
      'M.goiNs();',
      "const { QUA_AWAIT } = await import('./a');",
      'void QUA_AWAIT;',
      'let N = null;',
      "try { N = await import('./a'); } catch { N = null; }",
      'void N.QUA_GAN_SAU;',
      "const K = await import('./a');",
      'const { QUA_BOC_TIEP } = K;',
      'void QUA_BOC_TIEP;',
    ].join('\n')],
  ]);
  const giaiGia = (_tu, spec) => (spec === './a' ? A : null);
  const kq = timChet(cay, [A], giaiGia).map((x) => x.ten);
  if (kq.length !== 1 || kq[0] !== 'CHET') {
    fail(`đối chứng đỏ: bộ dò trên cây giả bắt [${kq.join(', ')}], chờ đúng [CHET] — bàn đo hỏng, vứt cả lượt`);
  }
}

/* ── Cây thật ─────────────────────────────────────────────────────────────────────────────── */
const noiKhai = moiFile(SRC, ['.ts', '.tsx']);
const noiDung = [...noiKhai, ...moiFile(join(APP, 'scripts'), ['.ts', '.tsx', '.mjs', '.js'])];
const cay = new Map(noiDung.map((p) => [p, readFileSync(p, 'utf8')]));
const chet = timChet(cay, noiKhai);

const rel = (p) => relative(APP, p).split('\\').join('/');
const bang = GIU;
const daKhop = new Set();
for (const c of chet) {
  const i = bang.findIndex((x) => x.file === rel(c.file) && x.ten === c.ten);
  if (i >= 0) { daKhop.add(i); continue; }
  fail(`${rel(c.file)}:${c.dong} — export \`${c.ten}\` không ai nhập, chính file cũng không dùng — xoá nó (hoặc bỏ chữ export nếu còn dùng)`);
}
for (const [i, x] of bang.entries()) {
  if (!daKhop.has(i)) fail(`dòng MỒ CÔI: ${x.file} · ${x.ten} không còn là export chết — gỡ dòng này khỏi bảng`);
}
if (noiKhai.length < 300) fail(`chỉ thấy ${noiKhai.length} file khai dưới src/ — bộ duyệt cây đã hỏng?`);

if (failed) process.exit(1);
console.log(`✓ check:export-chet — ${noiKhai.length} file khai · ${cay.size} file quét · 0 export chết ngoài bảng ` +
  `(${GIU.length} giữ có lý do) · đối chứng đỏ đạt`);
