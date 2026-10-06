/**
 * GATE I18N CHO NHÃN ĐI QUA BIẾN (RT-07, 22/08).
 *
 *   npx tsx scripts/retouch/check-i18n-labels.ts
 *
 * Script quét `t('…')` tĩnh không thấy những nhãn khai trong BẢNG DỮ LIỆU rồi mới đi qua `t(biến)`:
 * `label: 'Grid 2×2'` ở layoutCatalog, `hint: '…'` trong hàng slider của panel, `label="Eyeshadow
 * Color"` trên ColorSection. 19 tên bố cục Collage + 2 nhãn Makeup lọt tiếng Anh suốt từ 03/08 vì
 * thế. Gate này quét đúng ba khuôn ấy trong `lib/layoutCatalog.ts` + `components/panels/*.tsx`,
 * tra `translate('vi', …)`; chuỗi nào trả về chính nó là ĐỎ.
 *
 * 12/09 — VÒNG QUÉT THỨ TƯ: `aria-label` / `title` / `placeholder` trên TOÀN cây `src` (mọi file
 * .tsx, trừ `src/tukiem`). Xem khối «NHÃN KHẢ TRUY CẬP TRÊN TOÀN CÂY src» ở cuối file. Đây là
 * nới BỀ QUÉT — siết cổng, không phải nới ngưỡng.
 *
 * Đối chứng âm: không quét ra nhãn nào thì chính biểu thức của gate đã hỏng → đỏ.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { translate } from '../../src/lib/i18n';

/**
 * Tập KHOÁ của từ điển VI — đọc từ mã nguồn `i18n.ts` (từ điển không export), vì một số khoá cố ý
 * giữ nguyên chữ (`Mascara: 'Mascara'`, `File: 'File'`) và `translate()` trả về đúng chữ đó —
 * không phân biệt được với «thiếu khoá» nếu chỉ so kết quả.
 */
function viKeys(): Set<string> {
  // 04/09: từ điển = `i18n.ts` + các mảnh `i18n.<vùng>.ts` (spread ở cuối) — đọc hết.
  const src = readdirSync(join(SRC_FOR_KEYS, 'lib'))
    .filter((f) => /^i18n(\.[a-z-]+)?\.ts$/.test(f))
    .map((f) => readFileSync(join(SRC_FOR_KEYS, 'lib', f), 'utf8'))
    .join('\n');
  const keys = new Set<string>();
  for (const m of src.matchAll(/^ {2}(?:'((?:[^'\\]|\\.)*)'|([A-Za-z_][\w]*)):/gm)) {
    keys.add((m[1] ?? m[2]).replace(/\\'/g, "'"));
  }
  return keys;
}

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(HERE, '..', '..', 'src');
const SRC_FOR_KEYS = SRC;
const KEYS = viKeys();
const ROOT = resolve(HERE, '..', '..', '..');

const files = [
  join(SRC, 'lib', 'layoutCatalog.ts'),
  ...readdirSync(join(SRC, 'components', 'panels'))
    .filter((n) => n.endsWith('.tsx'))
    .map((n) => join(SRC, 'components', 'panels', n)),
  /* BẢNG PHÍM TẮT (thêm 22/08, đợt soát) — nhãn phím khai trong một MẢNG DỮ LIỆU rồi vẽ bằng
     `t(d.nhan)` / `t(d.nhom)`, tức QUA BIẾN: script quét `t('…')` tĩnh không thấy một dòng nào,
     và gate này trước đây chỉ soi layoutCatalog + panels.
     Hệ quả đã suýt xảy ra: khoá «Rotate the overlay in 15° steps» của FC-12 thiếu bản VI thì bảng
     hiện một dòng tiếng Anh giữa các dòng tiếng Việt mà KHÔNG máy nào kêu. Bảng phím tắt lại đúng
     là nơi duy nhất người dùng đọc được «có gì bấm được», nên nó là chỗ ít được phép lọt nhất.

     07/09 — HAI FILE thay vì một, và cổng mạnh lên chứ không yếu đi. Bảng phím nay dùng chung
     cho cả bốn workspace: `lib/phimTat/dangKy.ts` giữ nhãn của «chung» · Retouch · Download ·
     MiniMax, còn `cut/shortcuts/shortcutBindings.ts` vẫn là sổ gốc của Fast Cut (bảng chung đọc
     nó qua adapter — xem docstring file ấy). Trước đây chỉ 34 dòng Fast Cut được canh; nay là cả
     bốn phạm vi. `ShortcutsDialog.tsx` đã xoá, nên trỏ vào nó là gate chết vì ENOENT. */
  join(SRC, 'cut', 'shortcuts', 'shortcutBindings.ts'),
  join(SRC, 'lib', 'phimTat', 'dangKy.ts'),
];

/**
 * Bảy khuôn: `label` / `hint` / `title` / `what` / `nhan` / `nhom` / `ghiChu` trong object
 * literal, và `label="…"` trên JSX.
 *
 * `what` là tên trường của bảng phím tắt Fast Cut đời cũ; `nhan`/`nhom`/`ghiChu` là ba trường
 * của sổ phím dùng chung (07/09). Thêm tên trường vào đây thay vì đặt riêng một vòng quét cho
 * từng file: mọi bảng dữ liệu sau này chỉ cần dùng lại một trong bảy tên ấy là tự động được canh.
 */
const PATTERNS = [
  /\b(label|hint|title|what|nhan|nhom|ghiChu):\s*'((?:[^'\\]|\\.)+)'/g,
  /\b(label|hint|title|what|nhan|nhom|ghiChu):\s*"((?:[^"\\]|\\.)+)"/g,
  /\blabel="([^"]+)"/g,
];

let total = 0;
let bad = 0;
for (const file of files) {
  // Cắt chú thích: «Higgsfield» trong một ghi chú JSX không phải nhãn.
  const text = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^[ \t]*\/\/.*$/gm, '');
  for (const re of PATTERNS) {
    for (const m of text.matchAll(re)) {
      // `\u2019` trong mã nguồn là ’ trong khoá từ điển.
      const raw = (m[2] ?? m[1]).replace(/\\'/g, "'").replace(/\\u([0-9a-fA-F]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
      // Bỏ chuỗi không phải chữ người đọc: đường dẫn tham số, ký hiệu, số, một chữ cái.
      if (/^[a-z_]+(\.[a-z_]+)+$/.test(raw) || raw.length < 3 || /^[\d\s×:·+\-–—%]+$/.test(raw)) continue;
      // Ký hiệu kỹ thuật viết hoa ngắn («RGB», «LUT», «HSL») không cần dịch.
      if (/^[A-Z0-9]{2,4}$/.test(raw)) continue;
      total += 1;
      if (!KEYS.has(raw) && translate('vi', raw) === raw) {
        bad += 1;
        const line = text.slice(0, m.index).split('\n').length;
        console.log(`✗ ${relative(ROOT, file)}:${line} — chưa có bản VI: «${raw.slice(0, 90)}»`);
      }
    }
  }
}

/* ── NHÃN LỊCH SỬ CỦA FAST CUT (thêm 24/08) ──────────────────────────────────────────────────
   `CutHistoryPanel` vẽ `t(label)` với nhãn đi qua THAM SỐ của `recordHistory(…, 'Label')` /
   `beginHistoryTransaction('Label')` — quét t() tĩnh không thấy, nên bốn nhãn sinh SAU bảng
   lịch sử (Merge/Unmerge clips, Resize/Rotate overlay) đã lọt tiếng Anh giữa bảng tiếng Việt.
   Quét mọi file `src/cut`: beginHistoryTransaction lấy literal thẳng; recordHistory có lời
   gọi xuống dòng nên không bắt theo dòng được — lấy literal VIẾT HOA đầu tiên (kèm `,`/`)`
   theo sau, vì nhãn là một tham số) trong 400 ký tự sau tên hàm. Nhãn đi qua BIẾN thì bỏ
   qua: literal gốc của biến đã nằm ở một call site khác và bị chính vòng quét này soi. */
function walk(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...walk(p));
    else if (/\.tsx?$/.test(p)) out.push(p);
  }
  return out;
}

let historyTotal = 0;
for (const file of walk(join(SRC, 'cut'))) {
  const text = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^[ \t]*\/\/.*$/gm, '');
  const found: Array<[string, number]> = [];
  for (const m of text.matchAll(/\bbeginHistoryTransaction\(\s*'((?:[^'\\]|\\.)+)'/g)) {
    found.push([m[1].replace(/\\'/g, "'"), m.index ?? 0]);
  }
  for (const m of text.matchAll(/\brecordHistory\(/g)) {
    const windowText = text.slice(m.index, (m.index ?? 0) + 400);
    const lit = /'([A-Z][A-Za-z /]+)'\s*[,)]/.exec(windowText);
    if (lit) found.push([lit[1], m.index ?? 0]);
  }
  for (const [raw, idx] of found) {
    historyTotal += 1;
    if (!KEYS.has(raw) && translate('vi', raw) === raw) {
      bad += 1;
      const line = text.slice(0, idx).split('\n').length;
      console.log(`✗ ${relative(ROOT, file)}:~${line} — nhãn lịch sử chưa có bản VI: «${raw.slice(0, 90)}»`);
    }
  }
}
if (historyTotal === 0) {
  console.log('✗ không quét ra nhãn lịch sử nào trong src/cut — biểu thức của gate này đã hỏng');
  process.exit(1);
}
total += historyTotal;

/* ══ NHÃN KHẢ TRUY CẬP TRÊN TOÀN CÂY `src` (mũi i18n-NHAN, 12/09) ═════════════════════════════
   Ba vòng quét ở trên chỉ soi BỐN đường ghi tay (layoutCatalog · components/panels · hai sổ
   phím tắt) — nên `aria-label` / `title` / `placeholder` viết thẳng chuỗi ở bất cứ đâu khác đều
   lọt. Đo 12/09: 5 chuỗi tiếng Anh (ColorPickerPopover ×4 · CropOverlay ×2, trong đó MỘT là
   `title` NHÌN THẤY ĐƯỢC ở khung xem trước chuyển sắc — Boss rê chuột là đọc tiếng Anh giữa một
   app tiếng Việt) và 5 chuỗi tiếng VIỆT gõ cứng (HealOverlay ×3 · MaskOverlay ×2 — bật tiếng
   Anh thì máy đọc màn hình vẫn đọc tiếng Việt). Đây là SIẾT cổng: nới BỀ QUÉT, không nới ngưỡng.

   PHÉP: cắt biểu thức của thuộc tính (cân ngoặc, bỏ qua chuỗi), rồi chỉ lấy literal nằm ở VỊ TRÍ
   GIÁ TRỊ — ngay sau `{`, `?` hoặc `:`. Không lấy toán hạng so sánh (`x === 'orphan'`), không lấy
   tên class, không lấy tham số của `t(…)`. Với template literal thì chỉ xét PHẦN CHỮ TĨNH (ngoài
   `${…}`): một câu ghép như «Crop box, ${w} by ${h}…» phải thành `t('… {w} … {h} …', vars)` thì
   bản Việt mới đặt lại được thứ tự.

   HAI HẠNG, theo thẻ mang thuộc tính (xem `theBaoNgoai`): thẻ DOM viết thường ⇒ luật CỨNG, chuỗi
   phải nằm trong `t()`; thẻ component viết hoa ⇒ luật MỀM, chuỗi chỉ cần là khoá có bản VI (vì
   component tự dịch — `Group.tsx:274`). Bản gate đầu tiên chỉ có luật mềm và ĐÃ TRƯỢT đối chứng
   đỏ 12/09: nó tha `title={… ? 'Gradient preview' : …}` trên một `<div>` chỉ vì chữ ấy tình cờ
   có trong từ điển — trong khi lúc chạy nó ra nguyên văn tiếng Anh.
   ─────────────────────────────────────────────────────────────────────────────────────────── */

/** Bảng miễn trừ CÓ NGÀY VÀ CÓ LÝ DO. Danh sách này chỉ được ngắn đi. */
const MIEN_TRU = new Map<string, string>([
  ['Control Center', '12/09 — tên riêng cố ý giữ nguyên ở bản VI, VÀ là selector của '
    + '`scripts/chup-man.html` (check:tieudiem). Dịch nó là làm mù một cổng; muốn dịch thì phải '
    + 'chuyển selector sang neo `data-hub-ws` TRƯỚC, ở một mũi riêng.'],
  ['SKY Engine', '12/09 — tên sản phẩm.'],
  ['FastCut::Engine', '12/09 — tên sản phẩm (thanh trạng thái Fast Cut).'],
]);

const THUOC_TINH = /\b(aria-label|title|placeholder)=/g;

/** Cắt chú thích mà GIỮ NGUYÊN số dòng — dòng đỏ phải chỉ đúng dòng trong file thật. */
function catChuThichGiuDong(text: string): string {
  return text
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/^([ \t]*)\/\/.*$/gm, (_m, dau: string) => dau);
}

/** Cắt khối `{…}` cân ngoặc, bỏ qua mọi thứ nằm trong chuỗi. */
function catKhoi(text: string, i: number): string {
  let sau = 0;
  let trong: string | null = null;
  for (let j = i; j < text.length; j += 1) {
    const c = text[j];
    if (trong) {
      if (c === '\\') { j += 1; continue; }
      if (c === trong) trong = null;
      continue;
    }
    if (c === "'" || c === '"' || c === '`') { trong = c; continue; }
    if (c === '{') sau += 1;
    else if (c === '}') { sau -= 1; if (sau === 0) return text.slice(i, j + 1); }
  }
  return text.slice(i);
}

/**
 * Che RUỘT của mọi lời gọi `t(…)` / `tr(…)` / `translate(…)` bằng khoảng trắng (cân ngoặc, bỏ
 * qua chuỗi). Không có bước này thì `t(n === 1 ? 'Rate {n} star' : 'Rate {n} stars', { n })` bị
 * kết oan: hai literal ấy đứng sau `?` và `:` nên lọt đúng khuôn «vị trí giá trị».
 */
function cheLoiGoiDich(bieu: string): string {
  const ra = bieu.split('');
  const re = /(?<![\w.])(?:t|tr|translate)\(/g;
  for (const g of bieu.matchAll(re)) {
    let sau = 0;
    let trong: string | null = null;
    for (let j = (g.index ?? 0) + g[0].length - 1; j < bieu.length; j += 1) {
      const c = bieu[j];
      if (trong) {
        if (c === '\\') { ra[j] = ' '; j += 1; if (j < ra.length) ra[j] = ' '; continue; }
        if (c === trong) trong = null;
        ra[j] = ' ';
        continue;
      }
      if (c === "'" || c === '"' || c === '`') { trong = c; ra[j] = ' '; continue; }
      if (c === '(') { sau += 1; if (sau > 1) ra[j] = ' '; continue; }
      if (c === ')') { sau -= 1; if (sau === 0) break; ra[j] = ' '; continue; }
      if (sau >= 1) ra[j] = ' ';
    }
  }
  return ra.join('');
}

/**
 * Tên thẻ JSX mà thuộc tính này đứng trên. Thẻ viết THƯỜNG (`div` `button` `input`) là phần tử
 * DOM thật: chuỗi ở đó đi thẳng ra trình duyệt, nên luật là CỨNG — phải nằm trong `t()`. Thẻ
 * viết HOA là một component: nó có thể tự dịch (`Group.tsx:274` làm đúng thế với `def.title`),
 * nên ở đó luật MỀM hơn — chuỗi chỉ cần là một khoá có bản VI trong từ điển.
 */
function theBaoNgoai(text: string, i: number): string {
  for (let j = i; j >= 0; j -= 1) {
    if (text[j] !== '<') continue;
    const m = /^<\s*([A-Za-z][\w.]*)/.exec(text.slice(j, j + 40));
    if (m) return m[1];
  }
  return '';
}

function boThoatNhan(raw: string): string {
  return raw
    .replace(/\\n/g, '\n')
    .replace(/\\'/g, "'")
    .replace(/\\"/g, '"')
    .replace(/\\u([0-9a-fA-F]{4})/g, (_m, h: string) => String.fromCharCode(parseInt(h, 16)));
}

/** Literal ở VỊ TRÍ GIÁ TRỊ trong biểu thức của một thuộc tính. */
function ungVienTrong(bieu: string): string[] {
  const ra: string[] = [];
  let truoc = '{';
  let j = 0;
  while (j < bieu.length) {
    const c = bieu[j];
    if (c === ' ' || c === '\n' || c === '\t' || c === '\r') { j += 1; continue; }
    if (c === "'" || c === '"' || c === '`') {
      let k = j + 1;
      let noi = '';
      while (k < bieu.length && bieu[k] !== c) {
        if (bieu[k] === '\\') { noi += bieu[k] + bieu[k + 1]; k += 2; continue; }
        noi += bieu[k];
        k += 1;
      }
      if ('{?:'.includes(truoc)) {
        if (c === '`') for (const phan of noi.split(/\$\{(?:[^{}]|\{[^{}]*\})*\}/)) ra.push(phan);
        else ra.push(noi);
      }
      truoc = c;
      j = k + 1;
      continue;
    }
    truoc = c;
    j += 1;
  }
  return ra;
}

function laChuNguoiDoc(raw: string): boolean {
  if (!/[A-Za-zÀ-ỹ]{3}/.test(raw)) return false;             // không có từ nào ⇒ không phải chữ
  if (!/[a-zà-ỹ]/.test(raw) && !/\s/.test(raw)) return false; // «SHA256:», «BUSY» — ký hiệu kỹ thuật
  return true;
}

let soThuocTinh = 0;
for (const file of walk(SRC)) {
  if (file.includes(join(SRC, 'tukiem'))) continue;
  if (!file.endsWith('.tsx')) continue;
  const text = catChuThichGiuDong(readFileSync(file, 'utf8'));
  for (const m of text.matchAll(THUOC_TINH)) {
    const i = (m.index ?? 0) + m[0].length;
    let bieu: string;
    if (text[i] === '{') bieu = catKhoi(text, i);
    else if (text[i] === '"' || text[i] === "'") {
      const q = text[i];
      let j = i + 1;
      while (j < text.length && text[j] !== q) { if (text[j] === '\\') j += 1; j += 1; }
      bieu = text.slice(i, j + 1);
    } else continue;
    soThuocTinh += 1;
    const the = theBaoNgoai(text, m.index ?? 0);
    const domThat = /^[a-z]/.test(the);
    for (const tho of ungVienTrong(cheLoiGoiDich(bieu))) {
      const raw = boThoatNhan(tho).trim();
      if (!laChuNguoiDoc(raw)) continue;
      if (MIEN_TRU.has(raw)) continue;
      if (!domThat && (KEYS.has(raw) || translate('vi', raw) !== raw)) continue;
      /* CÓ bản VI trong từ điển KHÔNG cứu được ca này: chuỗi không đi qua `t()` thì lúc chạy nó
         ra nguyên văn, bản dịch nằm đó vô ích. Đối chứng đỏ 12/09 đã bắt đúng cái lỗ ấy — bản
         gate đầu tiên tha `title={… ? 'Gradient preview' : …}` chỉ vì chữ ấy có trong từ điển.
         Vì thế vòng quét này hỏi MỘT câu duy nhất: literal có nằm trong `t(`/`tr(` không. */
      bad += 1;
      const line = text.slice(0, m.index).split('\n').length;
      console.log(
        `✗ ${relative(ROOT, file)}:${line} — <${the || '?'}> ${m[1]} `
        + `${domThat ? 'viết thẳng chuỗi, chưa đi qua t()' : 'chưa có bản VI trong từ điển'}: «${raw.slice(0, 90)}»`,
      );
    }
  }
}
if (soThuocTinh === 0) {
  console.log('✗ không quét ra thuộc tính aria-label/title/placeholder nào — biểu thức của gate này đã hỏng');
  process.exit(1);
}
/* Đối chứng âm, chạy mỗi lượt: một chuỗi thô bịa PHẢI bị bắt (ghép lúc chạy để chính file gate
   không tự thoả mãn phép thử); và một chuỗi đã có bản VI phải KHÔNG bị bắt. */
{
  const bia = ['Drag', 'the', 'imaginary', 'handle', 'RT07'].join(' ');
  const am = ungVienTrong(cheLoiGoiDich(`{\`${bia}\`}`)).filter((x) => laChuNguoiDoc(x));
  if (am.length !== 1) {
    console.log('✗ đối chứng âm trượt: một aria-label thô bịa không bị bắt — vòng quét thuộc tính đang xanh mù');
    process.exit(1);
  }
  /* Đối chứng dương: chuỗi NẰM TRONG `t(` phải đi qua êm — nếu không, gate kết oan cả app. */
  const duong = ungVienTrong(cheLoiGoiDich(`{t(x === 1 ? '${bia}' : '${bia} 2')}`)).filter((x) => laChuNguoiDoc(x));
  if (duong.length !== 0) {
    console.log('✗ đối chứng dương trượt: chuỗi trong một `t(… ? … : …)` vẫn bị bắt — vòng quét thuộc tính đang bắt oan');
    process.exit(1);
  }
}
total += soThuocTinh;

if (total === 0) {
  console.log('✗ không quét ra nhãn nào — biểu thức của gate này đã hỏng');
  process.exit(1);
}
if (bad > 0) {
  console.log(`✗ ${bad}/${total} nhãn qua biến chưa có bản VI`);
  process.exit(1);
}
console.log(
  `✓ i18n nhãn qua biến: ${total} nhãn — layoutCatalog + panels + bảng phím tắt + ${historyTotal} nhãn lịch sử Fast Cut `
  + `+ ${soThuocTinh} thuộc tính aria-label/title/placeholder trên toàn cây src — đều có bản VI.`,
);
