/**
 * GATE VA CHẠM TỪ ĐIỂN — «MỘT KHOÁ, MỘT NHÀ» (mũi i18n-VC, 12/09).
 *
 *   npx tsx scripts/retouch/check-i18n-vacham.ts
 *
 * ─── BỆNH ────────────────────────────────────────────────────────────────────────────────────
 * Từ điển VI được ghép bằng `{ ...gốc, ...VI_MANH_CUT, ...VI_MANH_DOWNLOAD, ...VI_MANH_HUB,
 * ...VI_MANH_RETOUCH, ...VI_MANH_SHELL }` (`i18n.ts:5606-5611`). Spread sau THẮNG. Nên sáu file
 * cùng quyền khai MỘT khoá và không ai phân xử: Boss sửa một chữ trong `i18n.ts`, ba cổng i18n
 * đều XANH, mà màn hình không đổi một ly vì một mảnh đang đè lên. Đo 12/09 trước khi dọn: 77
 * khoá bị khai ở hơn một file (34 khác chữ — tức 34 bản dịch trong `i18n.ts` là mã chết và màn
 * hình đang mượn chữ của vùng khác; 43 trùng chữ — chưa nói dối nhưng đã lên đạn).
 *
 * ─── BẤT BIẾN GATE NÀY ĐÓNG ──────────────────────────────────────────────────────────────────
 * MỘT khoá chỉ được khai ở ĐÚNG MỘT trong sáu file từ điển. Không phân hạng «khác chữ thì đỏ,
 * trùng chữ thì tha»: 43 ca trùng chữ hôm nay chính là 43 quả mìn cho ngày mai (sửa bản ở
 * `i18n.ts`, mảnh vẫn đè, cổng vẫn xanh). Muốn hai nghĩa thì đặt HAI KHOÁ (đúng lối thoát đã
 * ghi ở `i18n.ts:22`); muốn đổi chữ thì xoá dòng cũ. Ngưỡng 0 — SÀN, chỉ được giữ.
 *
 * ─── VÌ SAO SO GIÁ TRỊ LÚC CHẠY, KHÔNG SO BẰNG REGEX ─────────────────────────────────────────
 * Bàn đo mà đo một vũ trụ khác vũ trụ app đang chạy thì tự nó là cái bẫy tiếp theo. Gate này
 * dựng LẠI ĐÚNG sáu vật mà `translate()` dùng:
 *   · năm mảnh: `import` thẳng — chính object app chạy;
 *   · từ điển gốc: bóc nguyên literal `const VI = {…}` của `i18n.ts` (bỏ năm dòng spread), ghi
 *     ra một module tạm rồi `import` — tức là để TRÌNH BIÊN DỊCH đọc nó, không phải regex.
 * `RE_KHOA` (chung với `check-i18n-keys.ts`, xem bẫy 3 của `check-i18n-mocoi.ts`) vẫn được giữ,
 * nhưng KHÔNG dùng để lấy giá trị — chỉ để ĐỐI CHỨNG: tập khoá regex bóc ra phải TRÙNG KHÍT tập
 * khoá lúc chạy. Lệch một khoá là đỏ, vì lúc ấy ba cổng i18n kia đang đọc một từ điển ma.
 *
 * ─── ĐỐI CHỨNG CHẠY MỖI LƯỢT (một cổng chỉ biết xanh là một cổng mù) ─────────────────────────
 *   1. bóc ra 0 khoá / thiếu file từ điển / không thấy literal gốc ⇒ đỏ;
 *   2. tập khoá regex ≠ tập khoá lúc chạy ở BẤT KỲ file nào ⇒ đỏ;
 *   3. ĐỐI CHỨNG ÂM: tiêm một khoá trùng giả vào bản sao của hai vật rồi chạy lại đúng hàm dò —
 *      không bắt được ⇒ đỏ;
 *   4. `RE_KHOA` lệch khỏi `check-i18n-keys.ts` ⇒ đỏ.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { docSauVat } from './tudien-luc-chay';

const HERE = dirname(fileURLToPath(import.meta.url));
const APP = resolve(HERE, '..', '..');
const LIB = join(APP, 'src', 'lib');

/** Số khoá được khai ở hơn một file từ điển. SÀN — xem chú thích đầu file trước khi nghĩ đến việc nâng. */
const SAN_VA_CHAM = 0;

/* Cùng biểu thức trích khoá với `check-i18n-keys.ts:32` — xem bẫy 3 của `check-i18n-mocoi.ts`. */
const RE_KHOA = /^ {2}(?:'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)"|([A-Za-z_][\w]*)):/gm;

/** Cùng chuỗi phép với `check-i18n-keys.ts:38`. */
function boThoat(raw: string): string {
  return raw
    .replace(/\\'/g, "'")
    .replace(/\\"/g, '"')
    .replace(/\\n/g, '\n')
    .replace(/\\\\/g, '\\')
    .replace(/\\u([0-9a-fA-F]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
}

const loi: string[] = [];

/* ── 1. TẬP KHOÁ THEO REGEX (bàn đo tĩnh — chỉ để đối chứng) ──────────────────────────────── */
const tenTuDien = readdirSync(LIB).filter((f) => /^i18n(\.[a-z-]+)?\.ts$/.test(f)).sort();
if (tenTuDien.length < 6) {
  console.log(`✗ chỉ thấy ${tenTuDien.length} file từ điển trong src/lib — phép duyệt của gate đã hỏng`);
  process.exit(1);
}

/** file → Map<khoá, dòng khai> theo regex. `i18n.ts` bóc riêng để loại năm dòng spread. */
const khoaTheoRegex = new Map<string, Map<string, number>>();
/* Khối bóc literal gốc + dựng sáu vật lúc chạy nằm ở `tudien-luc-chay.ts` — MỘT chỗ cho cả hai
   cổng i18n mới (trước 12/09 mỗi cổng chép một bản). */
const { thanLiteral, moLiteral, nguonGoc, tuDien: SAU_VAT } = await docSauVat('vacham');

for (const ten of tenTuDien) {
  const txt = ten === 'i18n.ts' ? thanLiteral : readFileSync(join(LIB, ten), 'utf8');
  const m = new Map<string, number>();
  const buDong = ten === 'i18n.ts' ? nguonGoc.slice(0, moLiteral).split('\n').length : 0;
  for (const k of txt.matchAll(RE_KHOA)) {
    m.set(boThoat(k[1] ?? k[2] ?? k[3]), txt.slice(0, k.index).split('\n').length + buDong);
  }
  khoaTheoRegex.set(ten, m);
}

/* ── 2. SÁU VẬT LÚC CHẠY — dựng ở `tudien-luc-chay.ts`, ĐÚNG thứ tự spread của `i18n.ts`
   (gốc trước, rồi năm mảnh; vật SAU thắng vật trước). */
const NHA = SAU_VAT;

/* ── 2b. HAI BÀN ĐO PHẢI ĐẾM CÙNG MỘT BỘ FILE (HM-AI-01) ─────────────────────────────
   Bàn tĩnh tự DUYỆT `src/lib/i18n*.ts`; bàn lúc chạy là danh sách DỰNG TAY ở `tudien-luc-chay.ts`.
   Đo 24/09 khi thêm mảnh `i18n.minimax.ts`: có file trên đĩa + import/spread trong `i18n.ts` mà
   QUÊN danh sách dựng tay ⇒ gate vẫn XANH («6 file từ điển») — mảnh thứ bảy bị bỏ ngoài phép dò
   va chạm, lọt êm. Nay lệch một file ở bất kỳ chiều nào là ĐỎ. */
{
  const tenLucChay = new Set(NHA.map(([ten]) => ten));
  const thieuLucChay = tenTuDien.filter((ten) => !tenLucChay.has(ten));
  const thuaLucChay = [...tenLucChay].filter((ten) => !tenTuDien.includes(ten));
  if (thieuLucChay.length > 0 || thuaLucChay.length > 0) {
    loi.push(
      `✗ hai bàn đo đếm hai bộ file từ điển khác nhau — trên đĩa mà thiếu trong \`tudien-luc-chay.ts\`: `
      + `${thieuLucChay.join(', ') || '(không)'}; có trong danh sách mà không thấy trên đĩa: ${thuaLucChay.join(', ') || '(không)'}. `
      + 'Thêm mảnh là chạm ba chỗ cùng lượt: import + spread trong i18n.ts, và danh sách ở tudien-luc-chay.ts.',
    );
  }
}

/* ── 3. ĐỐI CHỨNG: bàn đo tĩnh phải khớp vũ trụ lúc chạy ──────────────────────────────────── */
for (const [ten, vat] of NHA) {
  const tinh = khoaTheoRegex.get(ten);
  if (!tinh) {
    loi.push(`✗ ${ten} — không bóc được khoá bằng regex; hai bàn đo của gate đã lệch nhau`);
    continue;
  }
  const chay = new Set(Object.keys(vat));
  const thieu = [...chay].filter((k) => !tinh.has(k));
  const thua = [...tinh.keys()].filter((k) => !chay.has(k));
  if (thieu.length > 0 || thua.length > 0) {
    loi.push(
      `✗ ${ten} — tập khoá regex (${tinh.size}) lệch tập khoá lúc chạy (${chay.size}): `
      + `regex trượt ${thieu.length} khoá${thieu.length ? ` (vd «${thieu[0].slice(0, 60)}»)` : ''}, `
      + `bịa thêm ${thua.length} khoá${thua.length ? ` (vd «${thua[0].slice(0, 60)}»)` : ''}. `
      + 'Ba cổng i18n kia đang đọc một từ điển ma — sửa RE_KHOA trước khi làm gì khác.',
    );
  }
}
if (khoaTheoRegex.get('i18n.ts')!.size === 0) {
  loi.push('✗ không bóc ra khoá nào từ literal gốc i18n.ts — biểu thức trích của gate đã hỏng');
}
{
  const nguon = readFileSync(join(HERE, 'check-i18n-keys.ts'), 'utf8');
  if (!nguon.includes(`/${RE_KHOA.source}/${RE_KHOA.flags}`)) {
    loi.push('✗ RE_KHOA đã lệch khỏi `check-i18n-keys.ts` — hai cổng sẽ hiểu «khoá» khác nhau; đồng bộ lại');
  }
}

/* ── 4. PHÉP DÒ VA CHẠM ───────────────────────────────────────────────────────────────────── */
type Ca = { khoa: string; nha: Array<[string, string]>; khacChu: boolean };

function doVaCham(nha: Array<[string, Record<string, string>]>): Ca[] {
  const noKhai = new Map<string, Array<[string, string]>>();
  for (const [ten, vat] of nha) {
    for (const [k, v] of Object.entries(vat)) {
      const ds = noKhai.get(k);
      if (ds) ds.push([ten, v]);
      else noKhai.set(k, [[ten, v]]);
    }
  }
  const ra: Ca[] = [];
  for (const [khoa, ds] of noKhai) {
    if (ds.length < 2) continue;
    ra.push({ khoa, nha: ds, khacChu: new Set(ds.map(([, v]) => v)).size > 1 });
  }
  return ra;
}

/* ĐỐI CHỨNG ÂM: tiêm một khoá trùng giả vào BẢN SAO rồi chạy lại chính hàm trên. Khoá được ghép
   lúc chạy để chính file này (nằm trong cây quét của các cổng khác) không tự thoả mãn phép thử. */
{
  const bia = ['KHOA', 'TRUNG', 'GIA', 'CUA', 'GATE', 'VACHAM'].join('-');
  const tiem = doVaCham([
    ['giả-A', { ...SAU_VAT[0][1], [bia]: 'một' }],
    ['giả-B', { ...SAU_VAT[1][1], [bia]: 'hai' }],
    ['giả-C', { ...SAU_VAT[5][1], [bia]: 'hai' }],
  ]).filter((c) => c.khoa === bia);
  if (tiem.length !== 1 || tiem[0].nha.length !== 3 || !tiem[0].khacChu) {
    loi.push('✗ đối chứng âm trượt: tiêm một khoá trùng giả mà phép dò không bắt đủ — gate này đang xanh mù');
  }
}

const ca = doVaCham(NHA);
const khacChu = ca.filter((c) => c.khacChu);
const trungChu = ca.filter((c) => !c.khacChu);

if (ca.length > SAN_VA_CHAM) {
  for (const c of [...khacChu, ...trungChu].slice(0, 60)) {
    const thang = c.nha[c.nha.length - 1];
    const noi = c.nha
      .map(([ten, v]) => `${ten}:${khoaTheoRegex.get(ten)?.get(c.khoa) ?? '?'}=«${v.slice(0, 40)}»`)
      .join('  ·  ');
    loi.push(
      `✗ «${c.khoa.slice(0, 60)}» khai ở ${c.nha.length} file `
      + `(${c.khacChu ? 'KHÁC CHỮ — màn hình đang mượn chữ của vùng khác' : 'trùng chữ'}) `
      + `⇒ ${thang[0]} thắng  |  ${noi}`,
    );
  }
  if (ca.length > 60) loi.push(`  … và ${ca.length - 60} khoá nữa`);
  loi.push(
    `✗ va chạm từ điển: ${ca.length} khoá khai ở hơn một file `
    + `(${khacChu.length} khác chữ · ${trungChu.length} trùng chữ) — sàn ${SAN_VA_CHAM}. `
    + 'Hai nghĩa thì hai khoá; đổi chữ thì xoá dòng cũ.',
  );
}

if (loi.length > 0) {
  for (const b of loi) console.log(b);
  process.exit(1);
}
const tongKhoa = new Set(NHA.flatMap(([, v]) => Object.keys(v))).size;
console.log(
  `✓ va chạm từ điển: ${tongKhoa} phép — mỗi khoá chỉ có MỘT nhà `
  + `(${NHA.length} file từ điển, ${NHA.map(([, v]) => Object.keys(v).length).reduce((a, b) => a + b, 0)} dòng khai).`,
);
