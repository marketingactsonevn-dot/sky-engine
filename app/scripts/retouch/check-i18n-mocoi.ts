/**
 * GATE I18N CHIỀU NGƯỢC — KHOÁ TỪ ĐIỂN KHÔNG CÒN NGƯỜI ĐỌC.
 *
 *   npx tsx scripts/retouch/check-i18n-mocoi.ts
 *
 * `check-i18n-keys.ts` hỏi chiều MÃ → TỪ ĐIỂN: «lời gọi `t('…')` nào chưa có bản VI?». Chiều
 * ngược lại — «khoá nào trong từ điển không còn ai đọc?» — thì KHÔNG máy nào hỏi, và
 * `docs/BAY-CHUNG.md` §C-30 mục d đã tự thú đúng câu ấy. Hậu quả đo được sáng 08/09: 544
 * trong 4 684 khoá của năm file từ điển không xuất hiện ở BẤT KỲ đâu trên cây mã. Đó là chữ của
 * các bản dựng đời trước nằm lại sau mỗi lần sửa lời — «Control Center» sau khi màn ấy đổi tên
 * thành Config Hub, «LOAD_VIDEO» sau khi nút đổi chữ thành «Open video» — kéo `i18n.ts` lên
 * 6 269 dòng và bắt người sau phải lội cả rác lẫn chữ đang sống để tìm một câu.
 *
 * ─── VÌ SAO PHẢI QUÉT CHUỖI CHỨ KHÔNG BẮT `t('…')` ───────────────────────────────────────────
 * 647 nhãn của app đi qua `t(biến)` (bảng nhãn trong `layoutCatalog.ts`, `panels/*.tsx`,
 * `phimTat/dangKy.ts`, `shortcutBindings.ts`), Rust và Python cũng ném câu tiếng Anh lên cho
 * ToastViewport dịch lúc vẽ. Bắt theo `t('…')` là kết oan cả đám ấy. Vì thế gate này hỏi câu
 * NHẸ nhất mà vẫn đúng: chuỗi khoá có xuất hiện Ở ĐÂU trên cây mã không? Sai số của phép này
 * chỉ nghiêng về phía GIỮ (khoá được nhắc trong docs/comment vẫn coi là còn người đọc) — đúng
 * chiều an toàn, vì xoá nhầm một khoá là chữ Việt lặng lẽ thành tiếng Anh mà không cổng nào kêu.
 * TRỪ `docs/nguon-ngoai/` (Q9, Boss 24/09 — siết): nguyên liệu có thể bị xoá bất cứ lúc nào nên
 * không bao giờ là người đọc; lý do và đối chứng ở `BO_DUONG` bên dưới.
 *
 * ─── BA CÁI BẪY ĐÃ SẬP THẬT LÚC DỰNG GATE NÀY (08/09) ────────────────────────────────────────
 * Bản quét thô «so từng dòng» kết oan 8 khoá ĐANG SỐNG. Ba phép chuẩn hoá dưới đây chặn đúng ba
 * kiểu ấy, và không được bỏ cái nào:
 *   1. NỐI CHUỖI. `mediaExportService.ts:387` viết `'…button ' +` xuống dòng `'on the timeline…'`
 *      — cả câu không nằm trên một dòng nào. `noiMoi()` dán `' + '` lại trước khi quét.
 *      Rust cũng vậy: `watermark.rs:444` cắt dòng bằng `\` cuối dòng.
 *   2. THOÁT KÝ TỰ. `Viewer.tsx:2097` viết `hold \\ to peek` cho khoá `hold \ to peek`;
 *      `BackgroundPanel.tsx:288` viết `subject’s` cho khoá `subject’s`. Corpus vì thế được
 *      chạy qua ĐÚNG `boThoat()` mà `check-i18n-keys.ts` dùng để đọc khoá — hai bên cùng một
 *      dạng chuẩn thì mới so được.
 *   3. HAI GATE BẤT ĐỒNG VỀ «KHOÁ LÀ GÌ». Nếu gate này trích khoá bằng một biểu thức khác
 *      `check-i18n-keys.ts`, hai cổng sẽ cãi nhau vào một ngày không ai nhớ vì sao. Phép thử
 *      «cùng biểu thức» dưới đây khoá chuyện đó lại: sửa một bên là đỏ ngay.
 *
 * ─── NGƯỠNG ──────────────────────────────────────────────────────────────────────────────────
 * `SAN_MO_COI = 0`. Lượt 08/09 xoá sạch 544 khoá đo được, nên số sàn là 0 và chỉ được GIỮ.
 * Tăng ngưỡng để lấy màu xanh là mở lại đúng cái cửa đã để rác đọng suốt từ tháng 8.
 *
 * Đối chứng âm chạy MỖI LƯỢT (một cổng chỉ biết xanh là một cổng mù): quét ra 0 khoá, 0 file
 * hoặc corpus rỗng ⇒ đỏ; một khoá bịa chắc chắn không có mà phép tìm bảo «có» ⇒ đỏ; không khoá
 * nào tìm thấy người đọc ⇒ đỏ. Đối chứng DƯƠNG cho các đường loại trừ cũng chạy mỗi lượt, trên
 * một SÂN TẠM ngoài kho: khoá chỉ nằm trong một file của `docs/nguon-ngoai/` (hay của bất kỳ
 * đường nào trong `BO_DUONG`) phải ra MỒ CÔI (đỏ), và cùng sân ấy mà không loại gì thì khoá ấy
 * phải được thấy — xem `doiChungBoDuong()`.
 */
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const APP = resolve(HERE, '..', '..');
const ROOT = resolve(APP, '..');
const LIB = join(APP, 'src', 'lib');

/** Số khoá mồ côi được phép còn lại. XEM chú thích đầu file trước khi nghĩ đến việc nâng nó. */
const SAN_MO_COI = 0;

/* Cùng biểu thức trích khoá với `check-i18n-keys.ts:32` — xem bẫy 3 ở đầu file. */
const RE_KHOA = /^ {2}(?:'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)"|([A-Za-z_][\w]*)):/gm;

/** Cùng chuỗi phép với `check-i18n-keys.ts:38` — đổi một bên là hai cổng hiểu khoá khác nhau. */
function boThoat(raw: string): string {
  return raw
    .replace(/\\'/g, "'")
    .replace(/\\"/g, '"')
    .replace(/\\n/g, '\n')
    .replace(/\\\\/g, '\\')
    .replace(/\\u([0-9a-fA-F]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
}

/**
 * Dán lại chuỗi bị cắt làm nhiều dòng TRƯỚC khi quét — bẫy 1 ở đầu file.
 * `'a ' +\n  'b'` ⇒ `'a b'` · `"a " +\n  "b"` ⇒ `"a b"` · Rust `"a \`↵`   b"` ⇒ `"a b"`.
 */
function noiMoi(text: string): string {
  return text
    .replace(/'\s*\+\s*'/g, '')
    .replace(/"\s*\+\s*"/g, '')
    .replace(/\\\n\s*/g, '');
}

/**
 * Thư mục KHÔNG quét. Ba nhóm, mỗi nhóm một lý do:
 *  · sinh ra chứ không phải mã: `node_modules` `target` `dist` `build` `__pycache__` `coverage`;
 *  · drafts and junk — `scratchpad-wf` `_RAC_TONG_HOP` `tmp` `Demo` `vendor` `releases`…:
 *    this is about correctness, not tidiness. A draft report can copy a list of orphan keys
 *    verbatim; scanning it would let the report «hide» the very junk it reports. Drafts are not readers.
 */
// 19/09 tối — HAI thư mục từng «đọc hộ» hai khoá mồ côi (khoá «có» và nhãn «tiếng:» — KHÔNG viết nguyên văn ở đây:
// file này nằm trong cây quét và sẽ tự làm người đọc), nên gate XANH GIẢ ở kho chính mà ĐỎ ở một
// worktree sạch CÙNG commit: `engine-payload` (gói engine SINH RA bởi `dong-goi-engine.sh` — 1,3 GB site-packages Python,
// cùng loại với `dist`/`target`) và `.agents` (skill của công cụ ngoài, không theo dõi git). Phép khớp là CHUỖI CON, nên
// bất kỳ chữ nào trong mã bên thứ ba cũng tính là «người đọc».
const BO_THU_MUC = new Set([
  'node_modules', 'target', 'dist', 'build', '.git', '__pycache__', '.venv', 'venv', 'coverage', 'engine-payload',
  '.claude', '.agents', 'scratchpad-wf', '_RAC_TONG_HOP', 'tmp', 'vendor', 'Demo',
  'releases', 'Asset Use For Testing', 'logo public',
]);

/*
 * Đường KHÔNG quét, viết TƯƠNG ĐỐI với gốc cây — để `doiChungBoDuong()` dựng lại ĐÚNG bảng này
 * trên sân tạm (một bảng chép tay thứ hai cho phép thử là bảng sẽ lệch).
 *  · `engine/bench/corpus` — 135 MB dump SỐ của bench: không một chữ giao diện nào, mà đọc hết
 *    thì gate lâu gấp bảy.
 *  · `docs/nguon-ngoai` — Q9 (Boss 24/09: loại khỏi phạm vi quét — SIẾT, không nới). Nguyên liệu
 *    (feedback/audit/report/spec) bị Boss xoá bất cứ lúc nào, nên không bao giờ là người đọc.
 *    Bẫy đã sập thật: 10/09 xoá một spec trong đó là `check:i18n` đỏ ngay — chín chuỗi HOA chết
 *    đã sống ký sinh vào đúng file ấy. Và thư mục này bị `.gitignore` giấu khỏi
 *    git ⇒ quét nó là lặp lại cái bẫy 19/09 ở trên: xanh ở kho chính, đỏ ở worktree sạch cùng
 *    commit. Đo lúc siết (24/09): 0 khoá chỉ sống nhờ thư mục này — ở worktree (4 516 khoá, 21
 *    file) lẫn kho chính (4 443 khoá, 28 file gồm 6 spec chưa theo dõi) ⇒ siết không đỏ khoá nào.
 */
const BO_DUONG: readonly string[] = ['engine/bench/corpus', 'docs/nguon-ngoai'];

const DUOI = /\.(ts|tsx|js|jsx|mjs|cjs|rs|py|md|json|html|css|toml|txt|ya?ml|sh)$/;

const tenTuDien = readdirSync(LIB).filter((f) => /^i18n(\.[a-z-]+)?\.ts$/.test(f)).sort();
const duongTuDien = new Set(tenTuDien.map((f) => join(LIB, f)));

/** khoá → nơi khai (file từ điển + dòng), để dòng đỏ chỉ thẳng vào chỗ phải xoá. */
const KHOA = new Map<string, { file: string; dong: number }>();
for (const ten of tenTuDien) {
  const txt = readFileSync(join(LIB, ten), 'utf8');
  for (const m of txt.matchAll(RE_KHOA)) {
    const k = boThoat(m[1] ?? m[2] ?? m[3]);
    if (!KHOA.has(k)) KHOA.set(k, { file: ten, dong: txt.slice(0, m.index).split('\n').length });
  }
}

/** Duyệt cây từ `goc` ⇒ các DÒNG khác nhau, số file đã đọc, và những đường của `boDuong` đã gặp và bỏ. */
function quetCay(goc: string, boDuong: readonly string[], boFile: ReadonlySet<string>) {
  const boTuyetDoi = boDuong.map((d) => join(goc, d));
  const dong = new Set<string>();
  const daBo: string[] = [];
  let soFile = 0;
  const quet = (thuMuc: string): void => {
    for (const ten of readdirSync(thuMuc)) {
      if (BO_THU_MUC.has(ten)) continue;
      const p = join(thuMuc, ten);
      let st;
      try {
        st = statSync(p);
      } catch {
        continue; // symlink gãy: bỏ qua, không phải việc của gate này
      }
      if (st.isDirectory()) {
        const i = boTuyetDoi.indexOf(p);
        if (i < 0) quet(p);
        else daBo.push(boDuong[i]);
        continue;
      }
      if (!DUOI.test(p) || boFile.has(p) || ten === 'package-lock.json') continue;
      soFile += 1;
      const txt = readFileSync(p, 'utf8');
      const noi = noiMoi(txt);
      // Ba dạng cùng lúc: nguyên bản (khoá có `\n` thoát vẫn khớp), đã nối mối, đã bỏ thoát.
      for (const l of txt.split('\n')) dong.add(l);
      for (const l of noi.split('\n')) dong.add(l);
      for (const l of boThoat(noi).split('\n')) dong.add(l);
    }
  };
  quet(goc);
  return { dong, soFile, daBo };
}

/** Bộ dòng ⇒ phép hỏi «khoá này có người đọc không?». */
function taoPhepTim(dong: ReadonlySet<string>): (k: string) => boolean {
  /*
   * Gom theo DÒNG rồi mới dán: 20 MB thay vì 157 MB, và trùng lặp giữa các file bị loại một lần.
   *
   * Dán bằng NUL chứ KHÔNG bằng `\n` — và đây là một cái bẫy đã sập thật lúc dựng gate (08/09).
   * Nối bằng `\n` thì hai dòng KHÔNG liên quan, chỉ tình cờ đứng cạnh nhau trong Set, ghép thành
   * một chuỗi mà không file nào có; thêm đúng MỘT file mới vào cây là thứ tự Set đổi và số khoá
   * mồ côi nhảy 544 ⇢ 546 — tức hai khoá từng được tha nhờ một cú ghép ngẫu nhiên. NUL không bao
   * giờ nằm trong khoá từ điển, nên mối dán không bao giờ tạo ra kết quả khớp giả.
   */
  const corpus = [...dong].join('\u0000');

  /* Bộ lọc nhanh: mọi chuỗi trong ngoặc nháy của corpus. Khoá nào nằm gọn trong một literal thì
     tra Set là xong — 3 936/4 684 khoá đi lối này, phần còn lại mới phải dò cả 20 MB (8 giây thay
     vì 18). Chỉ là bộ TĂNG TỐC: trả lời «có» thì tin, trả lời «không» thì vẫn dò tiếp. */
  const literal = new Set<string>();
  for (const m of corpus.matchAll(/'((?:[^'\\\n\0]|\\.)*)'|"((?:[^"\\\n\0]|\\.)*)"|`([^`\n\0]*)`/g)) {
    literal.add(m[1] ?? m[2] ?? m[3]);
  }

  return (k) => {
    if (literal.has(k)) return true;
    if (corpus.includes(k)) return true;
    // Khoá mang xuống dòng thật: trong nguồn nó là hai ký tự `\n`, corpus giữ cả dạng nguyên bản.
    return k.includes('\n') && corpus.includes(k.replace(/\n/g, '\\n'));
  };
}

/*
 * ── ĐỐI CHỨNG DƯƠNG CHO PHÉP LOẠI ĐƯỜNG, chạy mỗi lượt (Q9) ─────────────────────────────────
 * Sân tạm NGOÀI kho (kho không bị đụng một byte). `app/src/` nhận một file mang khoá đối chứng;
 * mỗi file của `PHAI_BO` nhận một khoá riêng. Ba điều phải cùng đúng:
 *   1. khoá ở `app/src/` được thấy — phép tìm trên sân còn mắt;
 *   2. khoá chỉ sống nhờ một file của `PHAI_BO` ⇒ MỒ CÔI — đúng câu Q9 đòi;
 *   3. cùng sân mà KHÔNG loại gì ⇒ khoá ấy lại được thấy — tức (2) ra mồ côi là NHỜ phép loại,
 *      không phải vì sân dựng hỏng.
 * `PHAI_BO` = một spec nằm sâu trong `docs/nguon-ngoai/` (viết CỨNG — đây là ĐẶC TẢ của Q9, không
 * lấy từ bảng: bỏ dòng ấy khỏi `BO_DUONG`, tức trở về mã trước Q9, là (2) đỏ ngay) + một file cho
 * mỗi đường của `BO_DUONG` (canh CƠ CHẾ loại đường cho mọi dòng của bảng).
 * Khoá được GHÉP lúc chạy — cùng lý do với khoá bịa ở dưới.
 */
function doiChungBoDuong(): { phep: number; loi: string[] } {
  const PHAI_BO = [
    'docs/nguon-ngoai/specs/2026-09-23-de-xuat.md',
    ...BO_DUONG.map((d, i) => `${d}/loai-${i}.md`),
  ];
  const san = mkdtempSync(join(tmpdir(), 'sky-i18n-mocoi-'));
  const loiSan: string[] = [];
  let phep = 0;
  try {
    const khoa = (duoi: string) => ['KHOA', 'SAN', 'TAM', 'Q9', duoi].join('-');
    const viet = (rel: string, noiDung: string) => {
      const p = join(san, rel);
      mkdirSync(dirname(p), { recursive: true });
      writeFileSync(p, noiDung);
    };
    viet('app/src/goi.ts', `t('${khoa('SONG')}');\n`);
    PHAI_BO.forEach((rel, i) => viet(rel, `Nhãn «${khoa(`BO${i}`)}» chép từ màn hình.\n`));
    const coLoai = taoPhepTim(quetCay(san, BO_DUONG, new Set()).dong);
    const khongLoai = taoPhepTim(quetCay(san, [], new Set()).dong);
    phep += 1;
    if (!coLoai(khoa('SONG'))) loiSan.push('✗ sân tạm: khoá có người đọc ở `app/src/` mà phép tìm bảo «không» — phép tìm đã mù');
    PHAI_BO.forEach((rel, i) => {
      phep += 2;
      if (coLoai(khoa(`BO${i}`))) {
        loiSan.push(`✗ sân tạm: khoá chỉ sống nhờ \`${rel}\` mà gate coi là «có người đọc» — đường ấy phải nằm ngoài phạm vi quét (BO_DUONG; Q9 Boss 24/09 cho docs/nguon-ngoai)`);
      }
      if (!khongLoai(khoa(`BO${i}`))) {
        loiSan.push(`✗ sân tạm: không loại gì mà vẫn không thấy khoá trong \`${rel}\` — sân dựng hỏng, phép loại chưa được thử`);
      }
    });
  } finally {
    rmSync(san, { recursive: true, force: true });
  }
  return { phep, loi: loiSan };
}

const cay = quetCay(ROOT, BO_DUONG, duongTuDien);
const coNguoiDoc = taoPhepTim(cay.dong);

const loi: string[] = [];
const sanTam = doiChungBoDuong();
loi.push(...sanTam.loi);

/* ── ĐỐI CHỨNG ÂM, chạy mỗi lượt ───────────────────────────────────────────────────────────── */
if (KHOA.size === 0) loi.push('✗ không trích ra khoá nào từ từ điển — biểu thức trích của gate đã hỏng');
if (cay.soFile === 0 || cay.dong.size === 0) loi.push(`✗ quét ra ${cay.soFile} file / ${cay.dong.size} dòng — phép duyệt cây của gate đã hỏng`);
/* Khoá bịa phải được GHÉP lúc chạy: viết thẳng ra thì chính file này nằm trong cây quét và
   phép thử tự bắt được chuỗi của mình — đối chứng âm hoá ra tự thoả mãn (sập thật 08/09). */
if (coNguoiDoc(['KHOA', 'BIA', 'KHONG', 'CO', 'TRONG', 'CAY', 'MA', 'N54'].join('-'))) {
  loi.push('✗ phép tìm bảo một khoá bịa là «có người đọc» — gate này đang xanh mù');
}
{
  const nguon = readFileSync(join(HERE, 'check-i18n-keys.ts'), 'utf8');
  if (!nguon.includes(`/${RE_KHOA.source}/${RE_KHOA.flags}`)) {
    loi.push('✗ biểu thức trích khoá đã lệch khỏi `check-i18n-keys.ts` — hai cổng sẽ hiểu «khoá» khác nhau; đồng bộ lại RE_KHOA');
  }
}

const moCoi: string[] = [];
let coDoc = 0;
for (const [k, o] of KHOA) {
  if (coNguoiDoc(k)) {
    coDoc += 1;
    continue;
  }
  moCoi.push(`✗ app/src/lib/${o.file}:${o.dong} — khoá không còn ai đọc: «${k.slice(0, 100)}»`);
}
if (coDoc === 0) loi.push('✗ không khoá nào tìm thấy người đọc — corpus của gate đã hỏng');

if (moCoi.length > SAN_MO_COI) {
  for (const b of moCoi.slice(0, 40)) console.log(b);
  if (moCoi.length > 40) console.log(`  … và ${moCoi.length - 40} khoá nữa`);
  loi.push(`✗ i18n mồ côi: ${moCoi.length} khoá trong từ điển không còn người đọc (sàn ${SAN_MO_COI})`);
}

if (loi.length > 0) {
  for (const b of loi) console.log(b);
  process.exit(1);
}
console.log(
  `✓ i18n mồ côi: ${KHOA.size + sanTam.phep} phép — mọi khoá từ điển đều có người đọc `
  + `(${KHOA.size} khoá · ${tenTuDien.length} file từ điển, quét ${cay.soFile} file / ${cay.dong.size} dòng khác nhau; `
  + `không quét: ${cay.daBo.length > 0 ? cay.daBo.join(', ') : '—'}; sân tạm ${sanTam.phep} đối chứng: `
  + `khoá chỉ sống nhờ ${BO_DUONG.join(' hoặc ')} ⇒ mồ côi).`,
);
