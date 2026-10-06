/**
 * GATE I18N CHO KHOÁ `t('…')` TĨNH (UX-10, 22/08).
 *
 *   npx tsx scripts/retouch/check-i18n-keys.ts
 *
 * Quét mọi `t('…')`, `t("…")`, `translate(<lang>, '…')` có chuỗi literal trong `src/` (cả ba
 * workspace), tra từ điển VI; khoá nào KHÔNG có trong từ điển là ĐỎ — kể cả khi `translate()`
 * trả về chính nó (vì từ điển có mục cố ý giữ nguyên chữ: `File: 'File'`, nên phải tra KHOÁ
 * chứ không so kết quả). Đợt 22/08 quét ra 22 khoá trống (RENDER, Video, Logo, «CLIP {n} /
 * {total}», «Preset {name}»…) — lọt suốt vì không có máy canh.
 *
 * Khoá cố ý giữ tiếng Anh/brand thì khai TRONG từ điển với giá trị bằng chính nó (cách đã có),
 * không khai ngoại lệ ở đây — một danh sách trắng trong gate là chỗ để lỗi trốn.
 *
 * Đối chứng âm: không quét ra khoá nào thì biểu thức gate đã hỏng → đỏ.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(HERE, '..', '..', 'src');
const ROOT = resolve(HERE, '..', '..', '..');

function viKeys(): Set<string> {
  // 04/09: từ điển = `i18n.ts` + các mảnh `i18n.<vùng>.ts` (spread ở cuối) — đọc hết.
  const src = readdirSync(join(SRC, 'lib'))
    .filter((f) => /^i18n(\.[a-z-]+)?\.ts$/.test(f))
    .map((f) => readFileSync(join(SRC, 'lib', f), 'utf8'))
    .join('\n');
  const keys = new Set<string>();
  for (const m of src.matchAll(/^ {2}(?:'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)"|([A-Za-z_][\w]*)):/gm)) {
    keys.add(unescape(m[1] ?? m[2] ?? m[3]));
  }
  return keys;
}

function unescape(raw: string): string {
  return raw
    .replace(/\\'/g, "'")
    .replace(/\\"/g, '"')
    .replace(/\\n/g, '\n')
    .replace(/\\\\/g, '\\')
    .replace(/\\u([0-9a-fA-F]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
}

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...walk(p));
    else if (/\.tsx?$/.test(p)) out.push(p);
  }
  return out;
}

const KEYS = viKeys();
// `t('…')` / `translate(x, '…')` — literal một dòng; template string không xét (đó là lỗi kiểu khác).
const PATTERNS = [
  /(?<![\w.])t\(\s*'((?:[^'\\]|\\.)+)'/g,
  /(?<![\w.])t\(\s*"((?:[^"\\]|\\.)+)"/g,
  /\btranslate\(\s*[^,()]+,\s*'((?:[^'\\]|\\.)+)'/g,
  /\btranslate\(\s*[^,()]+,\s*"((?:[^"\\]|\\.)+)"/g,
  /* `tr('…')` — vỏ bọc `translate(getLang(), …)` của validate.ts / csv.ts (dạy gate 24/08).
     Biểu thức `translate\(` ở trên KHÔNG khớp lời gọi thật vì «getLang()» có ngoặc — đúng lỗ
     mà chú thích khối album trong `i18n.ts` mô tả; trước đây các khoá này phải khai tay và
     không máy nào canh. Lookbehind chặn `attr(`/`x.tr(` khớp nhầm. */
  /(?<![\w.])tr\(\s*'((?:[^'\\]|\\.)+)'/g,
  /(?<![\w.])tr\(\s*"((?:[^"\\]|\\.)+)"/g,
];

let total = 0;
const bad: string[] = [];
for (const file of walk(SRC)) {
  if (file.endsWith(join('lib', 'i18n.ts'))) continue;
  const text = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^[ \t]*\/\/.*$/gm, '');
  for (const re of PATTERNS) {
    for (const m of text.matchAll(re)) {
      const key = unescape(m[1]);
      total += 1;
      if (!KEYS.has(key)) {
        const line = text.slice(0, m.index).split('\n').length;
        bad.push(`✗ ${relative(ROOT, file)}:~${line} — chưa có trong từ điển VI: «${key.slice(0, 100)}»`);
      }
    }
  }
}

/* ── SEAM CHUỖI RỜI — chuỗi tiếng Anh nằm NGOÀI mọi lời gọi dịch nhưng được dịch lúc render
   qua `t(biến)`, nên phải TRÙNG TỪNG CHỮ với một khoá từ điển (thêm 24/08):
   1. `selectOutputFolder` (mediaExportService.ts) trả `reason` cho toast/Callout — từng lệch
      chữ với khoá VI (một biến thể thứ ba của cùng một câu) và hiện tiếng Anh suốt.
   2. `parseAlbumDoc` (lib/album.ts) `throw new Error('…')` — ToastViewport dịch `e.message`
      lúc vẽ; 2/3 câu từng thiếu khoá. Lệch một chữ là rơi về tiếng Anh mà không máy nào kêu. */
{
  const mes = readFileSync(join(SRC, 'cut', 'services', 'mediaExportService.ts'), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '').replace(/^[ \t]*\/\/.*$/gm, '');
  const seam = /status:\s*'unsupported',\s*reason:\s*((?:'(?:[^'\\]|\\.)*'(?:\s*\+\s*)?)+)/.exec(mes);
  if (!seam) {
    bad.push('✗ app/src/cut/services/mediaExportService.ts — không tìm thấy `reason` của nhánh unsupported; cập nhật biểu thức seam của gate');
  } else {
    const sentence = [...seam[1].matchAll(/'((?:[^'\\]|\\.)*)'/g)].map((m) => unescape(m[1])).join('');
    if (!KEYS.has(sentence)) {
      bad.push(`✗ app/src/cut/services/mediaExportService.ts — reason 'unsupported' lệch khỏi từ điển VI: «${sentence.slice(0, 110)}»`);
    }
  }
  const album = readFileSync(join(SRC, 'lib', 'album.ts'), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '').replace(/^[ \t]*\/\/.*$/gm, '');
  for (const m of album.matchAll(/throw new Error\(\s*'((?:[^'\\]|\\.)+)'\s*\)/g)) {
    const key = unescape(m[1]);
    if (!KEYS.has(key)) {
      const line = album.slice(0, m.index).split('\n').length;
      bad.push(`✗ app/src/lib/album.ts:~${line} — câu \`throw\` chưa có trong từ điển VI: «${key.slice(0, 110)}»`);
    }
  }
}

if (total === 0) {
  console.log('✗ không quét ra khoá t() nào — biểu thức của gate này đã hỏng');
  process.exit(1);
}
if (bad.length > 0) {
  for (const b of bad) console.log(b);
  console.log(`✗ i18n khoá tĩnh: ${bad.length}/${total} khoá chưa có bản VI`);
  process.exit(1);
}
console.log(`✓ i18n khoá tĩnh: ${total} lời gọi t()/translate() đều có mục trong từ điển VI.`);
