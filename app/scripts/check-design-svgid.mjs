/**
 * KHÔNG ID SVG NÀO TRONG KHỐI DESIGN ĐƯỢC THIẾU `uid` — `npm run check:design:svgid`
 *
 * VÌ SAO CÓ FILE NÀY (audit 27–28/08). Cùng một doc design mount ở NHIỀU chỗ trong CÙNG document
 * HTML (khung xem chính, thumbnail filmstrip, bản dựng tĩnh). `url(#…)` của SVG/CSS tra id ĐẦU
 * TIÊN khớp trong document — trùng id giữa hai mount là mount thua cuộc dùng nhầm def của mount
 * kia, THƯỜNG KHÁC KHỔ hàng chục lần, và hỏng IM LẶNG (vụ `dclip-` 27/08, đo trên WKWebView).
 *
 * CHỐT LẠI 05/09 (thay khối canvas bằng Fabric.js): khung xem lẫn thumbnail lẫn file xuất nay vẽ
 * bằng canvas 2D — không còn `<linearGradient>`/`<clipPath>`/`<mask>`/`<filter>` trong document,
 * tức không còn `url(#…)` để mà tra nhầm. Tài liệu SVG duy nhất còn lại (vân ráp, `designGrainCuaSo`)
 * là tài liệu ĐỘC LẬP rasterise qua `Image` — id `f` của nó sống trong tài liệu riêng, không chạm
 * DOM. Luật vì thế đổi từ «11 id phải mang uid» thành «KHÔNG được có id/url(#) SVG nào trong
 * `components/DesignOverlay.tsx` + `components/design/**`, trừ khi mang `${uid}`». Phép hành vi
 * giữ nguyên (id nào có thì phải có uid); chỉ đường vẽ đổi nên số đếm mong đợi đổi.
 *
 * ĐỐI CHỨNG ÂM (luật lưới kiểm của kho): scanner chạy trên một mẩu MỒI có ba id thiếu uid + một `url(#`
 * thiếu uid; bắt hụt cái nào là scanner mù, đỏ trước khi tin kết quả thật. Tập thật RỖNG là
 * trạng thái mong đợi — không còn là dấu hiệu scanner lệch như bản cũ.
 *
 *   node scripts/check-design-svgid.mjs
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const FILES = [join(APP, 'src', 'components', 'DesignOverlay.tsx')];
const DIR = join(APP, 'src', 'components', 'design');
for (const f of readdirSync(DIR)) {
  const p = join(DIR, f);
  if (statSync(p).isFile() && /\.tsx?$/.test(f)) FILES.push(p);
}

/** Bỏ chú thích trước khi quét — một ví dụ id viết trong comment không được làm đỏ gate. */
const stripComments = (text) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');

/** Mọi chỗ ĐẶT id SVG hoặc THAM CHIẾU `url(#` — trả [{ chỗ, template }]. */
function idTemplatesOf(source) {
  const found = [];
  // Dạng 1: id={`…`} — thuộc tính JSX. (?<![-\w]) chặn data-measure-id và các data-*-id khác.
  for (const m of source.matchAll(/(?<![-\w])id=\{`([^`]*)`\}/g)) found.push({ where: `id={\`${m[1]}\`}`, tpl: m[1] });
  // Dạng 2: const gradId = `…` / const lineId = (i) => `…` — biến tên chứa "id"/"Id".
  for (const m of source.matchAll(/\b(?:const|let)\s+(\w*[iI]d\w*)\s*=\s*(?:\([^)]*\)\s*=>\s*)?`([^`]*)`/g)) {
    found.push({ where: `${m[1]} = \`${m[2]}\``, tpl: m[2] });
  }
  // Dạng 3: tham chiếu `url(#…)` trong chuỗi/template — phần sau dấu # tới dấu đóng ngoặc.
  for (const m of source.matchAll(/url\(#([^)]*)\)/g)) found.push({ where: `url(#${m[1]})`, tpl: m[1] });
  return found;
}

let failed = false;
const fail = (msg) => {
  failed = true;
  console.error(`✗ ${msg}`);
};

/* ── ĐỐI CHỨNG ÂM ─────────────────────────────────────────────────────────────────────────── */
const bait =
  'const gradId = `tgrad-${layer.id}${idSuffix}`;\n' +
  'const lineId = (i: number) => `titxt-${layer.id}-${i}`;\n' +
  'return <clipPath id={`sbclip-${layer.id}`} />;\n' +
  "style={{ clipPath: `url(#dclip-${g.base.id})` }}";
const baitHits = idTemplatesOf(bait);
if (baitHits.length !== 4 || baitHits.some((h) => h.tpl.includes('${uid}'))) {
  fail(`đối chứng âm hỏng: mồi 4 chỗ thiếu uid mà scanner bắt được ${baitHits.length} — regex mù, sửa scanner trước`);
} else {
  console.log('✓ đối chứng âm: scanner bắt đủ 4/4 chỗ mồi thiếu uid');
}

/* ── QUÉT THẬT ─────────────────────────────────────────────────────────────────────────── */
let tong = 0;
for (const file of FILES) {
  const src = stripComments(readFileSync(file, 'utf8'));
  const ids = idTemplatesOf(src);
  tong += ids.length;
  for (const h of ids) {
    if (!h.tpl.includes('${uid}')) {
      fail(`id/url(#) SVG thiếu \${uid} trong ${file.slice(APP.length + 1)}: ${h.where} — trùng chéo mount là def bị tra nhầm`);
    }
  }
}
if (!failed) {
  console.log(`✓ ${FILES.length} file khối design: ${tong} chỗ đặt/tra id SVG, không chỗ nào thiếu \${uid} (mong đợi 0 — canvas 2D không có url(#))`);
}

console.log(failed ? 'ĐỎ · check:design:svgid' : `ĐẠT · ${1 + FILES.length} phép thử · check:design:svgid`);
process.exit(failed ? 1 : 0);
