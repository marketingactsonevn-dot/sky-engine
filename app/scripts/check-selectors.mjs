/**
 * GATE SELECTOR ZUSTAND — chặn cái lỗi đã làm SẬP Fast Cut trên bản cài 20/08.
 *
 * CHUYỆN ĐÃ XẢY RA: một selector viết thế này lọt vào SegmentCard
 *
 *     const thumbSrc = useStore((st) =>
 *       st.sourceRef?.path && st.videoUrl ? { url: st.videoUrl, path: st.sourceRef.path } : null,
 *     );
 *
 * zustand so kết quả selector bằng THAM CHIẾU. Object literal ở trên được dựng MỚI mỗi lần
 * selector chạy, nên lần so nào cũng ra «đã đổi» → component re-render → selector chạy lại →
 * vô hạn. React ném lỗi #185 «Maximum update depth exceeded» và cả workspace Fast Cut chết
 * ngay khi có clip đầu tiên trên timeline.
 *
 * VÌ SAO CẦN GATE CHỨ KHÔNG CHỈ CẦN NHỚ: `tsc` xanh, mọi gate khác xanh, và trên máy dev nó
 * chỉ nổ khi có đủ dữ liệu để component ấy render — hôm đó phép thử đi đường tắt nên không
 * chạm tới. Thứ vỡ im lặng thì phải có máy canh, không thể trông vào trí nhớ.
 *
 * PHÉP THỬ: mọi lời gọi `useStore(...)` / `useDesignStore(...)` mà thân selector trả thẳng
 * object hoặc mảng dựng tại chỗ đều ĐỎ, trừ khi bọc `useShallow` (cách zustand khuyên dùng).
 * Bắt được hai dạng:
 *     useStore((s) => ({ ... }))          ← trả thẳng
 *     useStore((s) => { ... return { … } })  ← trả trong thân hàm
 *
 * MỞ RỘNG 22/08 (PF-06) — ba lỗ của bản đầu:
 *   (a) selector trả MẢNG MỚI qua `.filter()/.map()/.slice()/.concat()/Object.keys|values|entries()`
 *       hay `[...x]` — cùng cơ chế vô hạn render, bản đầu chỉ bắt `[`/`{` literal. Tha khi đuôi
 *       biểu thức quy về nguyên thuỷ: `.length`, `.join(`, `.some(`, `.every(`, `.includes(`,
 *       `.indexOf(`, `.find(` (trả phần tử có sẵn trong store), `.at(`, `.has(`, `.size`.
 *   (b) `useHealStore`/`useToolStore` nằm ngoài tầm quét.
 *   (c) `useStore()` TRẦN (đăng ký cả store — mọi lượt ghi đều vẽ lại, và đọc một trường object
 *       rồi destructure là cùng lỗi #185 khi kèm `useShallow` sai chỗ) — đỏ ngoài chú thích.
 * Ba mẫu đối chứng trong `MAU_DOI_CHUNG` phải cho ra đúng đỏ/xanh thì gate mới được chạy.
 *
 * ĐỐI CHỨNG ÂM: nếu không quét thấy lời gọi selector nào thì chính phép thử này đã hỏng —
 * báo đỏ thay vì im lặng cho qua (luật mẫu-số-0 của repo).
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(HERE, '..', 'src');

let failed = false;
const fail = (msg) => {
  console.log(`✗ ${msg}`);
  failed = true;
};

function walk(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...walk(p));
    else if (/\.tsx?$/.test(p)) out.push(p);
  }
  return out;
}

const rel = (p) => relative(resolve(HERE, '..', '..'), p);

/** Cắt chú thích để một ví dụ trong docstring không bị tính là mã thật. */
function stripComments(src) {
  return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^[ \t]*\/\/.*$/gm, '');
}

/**
 * Đọc từ dấu mở ngoặc của lời gọi tới dấu đóng khớp — cần cân ngoặc chứ không thể regex, vì
 * thân selector chứa đủ loại ngoặc lồng nhau.
 */
function docThanGoi(text, tuViTri) {
  let sau = 0;
  for (let i = tuViTri; i < text.length && i < tuViTri + 4000; i++) {
    const c = text[i];
    if (c === '(') sau += 1;
    else if (c === ')') {
      sau -= 1;
      if (sau === 0) return text.slice(tuViTri, i + 1);
    }
  }
  return text.slice(tuViTri, tuViTri + 4000);
}

/* MỞ RỘNG 23/08 (soát phiên 3) — `useAlbumStore` là store zustand THỨ NĂM, dựng cùng phiên với
   màn Album. Nó nằm ngoài regex này từ lúc ra đời, nghĩa là 12 selector của `AlbumScreen` chưa
   từng bị canh một lần nào; hôm nay cả 12 đều nguyên thuỷ, nhưng một gate không quét tới thì
   cái sai đầu tiên sẽ vào bằng cửa đó. Thêm tên vào đây là toàn bộ việc phải làm — phần còn
   lại của gate không biết tên store nào cả. */
const HOOKS = /\b(useStore|useDesignStore|useHealStore|useToolStore|useAlbumStore)\s*\(/g;

/** Phép truy cập/gọi CUỐI CÙNG của chuỗi quy về nguyên thuỷ/phần tử có sẵn — mảng mới ở giữa chuỗi không còn là kết quả. */
const AN_TOAN = new Set(['length', 'size', 'join', 'some', 'every', 'includes', 'indexOf', 'find', 'findIndex', 'at', 'has', 'get']);
function duoiAnToan(bieuThuc) {
  // Bỏ đuôi `, )` của lời gọi nhiều dòng và `?? x` ở cuối.
  const sach = bieuThuc.replace(/[\s,)]+$/, '').replace(/\?\?[^.]*$/, '');
  // Chỉ đếm `.x` ở ĐỘ SÂU NGOẶC 0 — `.map((x) => x.length)` có `.length` nhưng nằm trong callback,
  // kết quả vẫn là mảng mới.
  let cuoi = null;
  let sau = 0;
  for (let i = 0; i < sach.length; i++) {
    const c = sach[i];
    if (c === '(' || c === '[' || c === '{') sau += 1;
    else if (c === ')' || c === ']' || c === '}') sau -= 1;
    else if (c === '.' && sau === 0) {
      const m = /^\.(\w+)/.exec(sach.slice(i));
      if (m) cuoi = m[1];
    }
  }
  return cuoi !== null && AN_TOAN.has(cuoi);
}

/**
 * Phân loại MỘT lời gọi hook: 'bo-qua' (không phải selector) · 'xanh' · hoặc chuỗi lý do đỏ.
 * Tách thành hàm để tự kiểm bằng mẫu đối chứng bên dưới.
 */
function xetLoiGoi(than) {
  // Bọc useShallow là đã khai báo rõ ý định so nông — bỏ qua.
  if (/\buseShallow\s*\(/.test(than)) return 'bo-qua';
  // (c) `useStore()` TRẦN: không selector — đăng ký cả store.
  if (/^\(\s*\)$/.test(than.trim())) return 'gọi trần không có selector — đăng ký CẢ store, mọi lượt ghi đều vẽ lại; đưa selector vào';
  // `useStore.getState()` / truyền một selector đặt tên (`useStore(selectFoo)`) không xét ở đây.
  if (!/=>/.test(than)) return 'bo-qua';

  const traThang = /=>\s*\(\s*[{[]/.test(than);
  const traTrongThan = /\breturn\s*\{[^}]*:/.test(than) || /\breturn\s*\[/.test(than);
  // `? {` / `: {` — object literal nằm trong biểu thức ba ngôi, đúng khuôn đã làm sập app.
  const thanMuiTen = than.replace(/=>\s*\{[\s\S]*/, '');
  const traTrongBaNgoi = /[?:]\s*\{\s*\w+\s*:/.test(thanMuiTen);
  if (traThang || traTrongThan || traTrongBaNgoi) {
    return 'trả về object/mảng dựng tại chỗ mà không có useShallow';
  }
  // (a) mảng MỚI từ phép biến đổi — chỉ xét selector dạng biểu thức (không có thân `{`),
  // và chỉ khi đuôi biểu thức KHÔNG quy về nguyên thuỷ.
  const bieuThuc = /=>\s*\{/.test(than) ? null : than.replace(/^[\s\S]*?=>/, '').trim();
  if (bieuThuc !== null) {
    const sinhMang = /\.(filter|map|slice|concat|flat|flatMap|sort|reverse)\s*\(|Object\.(keys|values|entries)\s*\(|\[\s*\.\.\./.test(bieuThuc);
    if (sinhMang && !duoiAnToan(bieuThuc)) {
      return 'trả về MẢNG MỚI từ .filter/.map/.slice/Object.keys… mà không có useShallow (cùng cơ chế #185); thu về nguyên thuỷ (.length/.join/.some…) hoặc bọc useShallow';
    }
  }
  return 'xanh';
}

/* ── MẪU ĐỐI CHỨNG — gate phải tự phân loại đúng trước khi được quét mã thật ─────────────── */
const MAU_DOI_CHUNG = [
  ['((s) => s.photoIds.filter((id) => s.photos[id].flagged))', 'do'],
  ['((s) => s.ids.length)', 'xanh'],
  ['((s) => s.ids.filter((x) => x > 1).length)', 'xanh'],
  ['((s) => s.ids.map((x) => x.name).join(","))', 'xanh'],
  ['((s) => s.ids.map((x) => x.length))', 'do'],
  ['(\n    (s) => s.segments.filter((seg) => seg.isRetained).length,\n  )', 'xanh'],
  ['((s) => [...s.ids])', 'do'],
  ['((s) => Object.keys(s.docs))', 'do'],
  ['((s) => ({ a: s.a }))', 'do'],
  ['()', 'do'],
  ['((s) => s.toasts)', 'xanh'],
  ['(useShallow((s) => ({ a: s.a })))', 'bo-qua'],
];
for (const [mau, mong] of MAU_DOI_CHUNG) {
  const ra = xetLoiGoi(mau);
  const loai = ra === 'xanh' || ra === 'bo-qua' ? ra : 'do';
  if (loai !== mong) fail(`mẫu đối chứng «${mau}» ra ${loai}, mong ${mong} — biểu thức gate hỏng`);
}
if (failed) process.exit(1);

const files = walk(SRC);
let soSelector = 0;

for (const p of files) {
  const text = stripComments(readFileSync(p, 'utf8'));
  for (const m of text.matchAll(HOOKS)) {
    const than = docThanGoi(text, m.index + m[0].length - 1);
    const ra = xetLoiGoi(than);
    if (ra === 'bo-qua') continue;
    soSelector += 1;
    if (ra !== 'xanh') {
      const dong = text.slice(0, m.index).split('\n').length;
      fail(
        `${rel(p)}:${dong} — selector ${m[1]} ${ra}. zustand so bằng tham chiếu ⇒ render vô hạn ` +
          `(React #185, đã làm sập Fast Cut 20/08).`,
      );
    }
  }
}

if (soSelector === 0) {
  fail('không quét thấy selector useStore nào — biểu thức của gate này đã hỏng');
}

if (failed) process.exit(1);
console.log(`✓ Selector: ${soSelector} lời gọi useStore/useDesignStore/useHealStore/useToolStore/useAlbumStore, không cái nào trả object/mảng dựng tại chỗ, không gọi trần.`);
