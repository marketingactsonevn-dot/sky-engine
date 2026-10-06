/**
 * `npm run check:anchor` — every section reference in code must point at a section that exists.
 *
 * Long comments end with an anchor such as «`docs/BAY-VA-BAT-BIEN.md` §K10» that says where to read on.
 * Anchors are text, so they drift silently: sections get renumbered, files get deleted, gates get renamed.
 * This gate reads the code trees (app/src, app/scripts, app/src-tauri/src, engine) and checks:
 *   1. Anchors into BAY-VA-BAT-BIEN.md that name the file, in either order («`docs/BAY-VA-BAT-BIEN.md` §I-bis
 *      item 9», «§L-1ter of `docs/BAY-VA-BAT-BIEN.md`»): top-level letter, sub-section ID, numbered item
 *      («§C-19», «§X item N» / «mục N») or quoted item title («mục «Title»»).
 *   2. Anchors into LUAT-GIAO-DIEN.md (symbol, letter+digit and numeric heading IDs).
 *   3. «trap #N … BAN-GIAO»: the handover no longer has a trap list (it moved to BAY-VA-BAT-BIEN.md §P), so
 *      every such citation is a broken reference.
 *   5. Every quoted `.md` name (two or more capitals) is a tracked file, or a deliberate entry in TRICH_CO_Y.
 *      Pointing at a deleted doc through a commit hash is not allowed: Git keeps only three sessions.
 *   6. Every quoted gate name (`check:…`, `do:…`) is a real package.json key, a named sub-gate, or sits in a
 *      sentence that says it was removed or renamed.
 *   7. Product code (app/src, app/src-tauri/src, engine/retouch, engine/server, engine/tools) never names the
 *      disposable folders `scratchpad-wf/` or `nguon-ngoai/`, not even in comments.
 * Anchors that do not name a file («§4», bare «bẫy #9») are not scanned: they point at many places and would only
 * produce false alarms. app/src-tauri/engine-payload/ is a byte copy of engine/ and is skipped.
 *
 * Negative controls (each must fail when broken): the heading parsers must find enough sections (per heading
 * shape for the UI file); known-good and known-bad sample anchors must be judged correctly; sample sentences for
 * rules 3, 5, 6 and 7 must be caught or passed as expected; a fake tree checks the rule-7 walker's scope; an
 * anchor split across two `//!` lines must still be seen; a scan that finds zero anchors fails.
 *
 *     node scripts/check-anchor.mjs
 */
import { spawnSync } from 'node:child_process';
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { timGit } from './tim-git.mjs';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const GOC = resolve(APP, '..');
// Two rule families. BAY: BAY-VA-BAT-BIEN.md is the index and the rules live in focused files; a citation that
// names a focused file must hit an ID of THAT file, while the index may route any ID. UI: LUAT-GIAO-DIEN.md holds
// the shared rules and LUAT-GIAO-DIEN-WS.md the workspace-specific ones; each citation must name the right file.
// A family member that does not exist (yet) is skipped.
const BAY_CHI_MUC = 'BAY-VA-BAT-BIEN';
const BAY_TEN = [BAY_CHI_MUC, 'BAY-CHUNG', 'BAY-RETOUCH', 'BAY-FAST-CUT', 'BAY-NATIVE'];
const UI_TEN = ['LUAT-GIAO-DIEN', 'LUAT-GIAO-DIEN-WS'];
const duongDoc = (ten) => join(GOC, 'docs', `${ten}.md`);

/** Cây mã được quét. `engine-payload` là bản sao nên không có mặt ở đây — xem chú thích đầu file. */
const VUNG = [
  join(APP, 'src'),
  join(APP, 'scripts'),
  join(APP, 'src-tauri', 'src'),
  join(GOC, 'engine'),
];
const DUOI = ['.ts', '.tsx', '.mjs', '.js', '.py', '.rs'];
const BO_QUA_THU_MUC = new Set(['node_modules', '.venv', '__pycache__', 'dist', 'target', '.git']);

let failed = false;
const fail = (msg) => {
  failed = true;
  console.error(`✗ ${msg}`);
};
const rel = (p) => relative(GOC, p).split('\\').join('/');

// ── 1. Đọc SỔ MỤC của file luật ────────────────────────────────────────────────────────────
//
// Ba thứ phải lấy ra, vì mã trích cả ba kiểu:
//   · mục cấp một   `## K · LUẬT ĐỆM…`            → chữ cái K
//   · mục cấp hai   `### K14 ·` / `### I-bis ·`   → định danh K14, I-bis, L-1ter…
//   · số thứ tự BÊN TRONG mỗi mục                 → «§C-19», «§I-bis mục 9»
//
// Số thứ tự đếm cả danh sách đánh số (`19. …`) lẫn hàng bảng mở đầu bằng số (`| 1 | …`), vì §A
// là một cái BẢNG mười hai bất biến còn §C là một danh sách hai mươi tám mục — hai hình thức
// khác nhau của cùng một thứ mà mã trích y như nhau.
const H2 = /^## ([A-Z](?:-[A-Za-z0-9]+)?) · /;
// Sub-section IDs may chain hyphen parts (`N-octies-5`, `N6-quater`, `L-1ter`) and sit at ### or ####.
const H3 = /^####? ([A-Z](?:[0-9]+)?(?:-[A-Za-z0-9]+)*) · /;
const SO_DANH_SACH = /^ {0,3}(\d{1,2})\. /;
const SO_BANG = /^\|\s*(\d{1,2})\s*\|/;

function docSoMuc(duongDan) {
  const mucCap1 = new Set();
  const mucCap2 = new Set();
  const soTrongMuc = new Map(); // định danh mục → Set(số thứ tự)
  let pham = null; // mục đang đứng trong; null = tiêu đề phụ không có định danh, số bị bỏ

  const them = (khoa, so) => {
    if (!khoa) return;
    if (!soTrongMuc.has(khoa)) soTrongMuc.set(khoa, new Set());
    soTrongMuc.get(khoa).add(so);
  };

  for (const dong of readFileSync(duongDan, 'utf8').split('\n')) {
    const m2 = H2.exec(dong);
    if (m2) {
      mucCap1.add(m2[1]);
      pham = m2[1];
      continue;
    }
    if (dong.startsWith('### ') || dong.startsWith('#### ')) {
      const m3 = H3.exec(dong);
      // Tiêu đề phụ KHÔNG có định danh (`### Cache và bộ nhớ`) đặt phạm vi về null: số thứ tự
      // dưới nó không thuộc về mục cha, và gán bừa cho cha là tự chế ra mục không tồn tại.
      pham = m3 ? m3[1] : null;
      if (m3) mucCap2.add(m3[1]);
      continue;
    }
    const ms = SO_DANH_SACH.exec(dong) ?? SO_BANG.exec(dong);
    if (ms) them(pham, Number(ms[1]));
  }
  return { mucCap1, mucCap2, soTrongMuc };
}

/** Chữ thường hoá + bỏ dấu nhấn markdown, để so tên mục trích trong mã với tên mục trong sổ. */
const phang = (s) => s.replace(/[*`]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();

const BO_BAY = new Map();
for (const ten of BAY_TEN) {
  if (!existsSync(duongDoc(ten))) continue;
  BO_BAY.set(ten, { ...docSoMuc(duongDoc(ten)), than: phang(readFileSync(duongDoc(ten), 'utf8')) });
}
const SO = { mucCap1: new Set(), mucCap2: new Set() }; // union over the family, for control 1 and the summary
for (const b of BO_BAY.values()) {
  for (const x of b.mucCap1) SO.mucCap1.add(x);
  for (const x of b.mucCap2) SO.mucCap2.add(x);
}

// Negative control 1: the rule family has well over ten top-level sections. Fewer means the heading pattern
// slipped, and then EVERY citation would be judged wrongly.
if (SO.mucCap1.size < 10) {
  fail(`the BAY rule files yield only ${SO.mucCap1.size} top-level sections — heading pattern broken?`);
}

/**
 * Chấm MỘT lời trích. Trả về null nếu đúng, hoặc câu giải thích nếu sai.
 *
 * `muc` là phần «mục N» hoặc «mục «Tên mục»» đi kèm, nếu có.
 */
function chamTrong(b, ref, mucSo, mucTen) {
  let pham = null;
  if (b.mucCap2.has(ref)) pham = ref;
  else if (b.mucCap1.has(ref)) pham = ref;
  else {
    const m = /^([A-Z])-(\d{1,2})$/.exec(ref);
    if (m && b.mucCap1.has(m[1])) {
      if (!b.soTrongMuc.get(m[1])?.has(Number(m[2]))) {
        return `«§${ref}» — mục §${m[1]} có thật nhưng KHÔNG có số thứ tự ${m[2]}`;
      }
      return null;
    }
    return `«§${ref}» — không có mục nào mang định danh đó`;
  }
  if (mucSo !== null && !b.soTrongMuc.get(pham)?.has(mucSo)) {
    return `«§${ref} mục ${mucSo}» — §${ref} có thật nhưng không có mục số ${mucSo}`;
  }
  if (mucTen !== null && !b.than.includes(phang(mucTen))) {
    return `«§${ref} mục «${mucTen}»» — không tìm thấy tên mục đó`;
  }
  return null;
}

function chamNeo(ref, mucSo, mucTen, ten = BAY_CHI_MUC) {
  // Neo thuần số («§9») là cái bẫy đã sập thật: `thumbnailService.ts` từng ghi «§9» khi ý là
  // §I-bis mục 9, và người đọc rơi đúng vào §I mục 9 — một nội dung khác hẳn.
  if (/^\d+$/.test(ref)) {
    return `«§${ref}» — file luật KHÔNG có mục cấp một nào là số; viết đủ kiểu «§I-bis mục ${ref}»`;
  }
  const ban = BO_BAY.get(ten);
  if (!ban) return `«§${ref}» — docs/${ten}.md does not exist`;
  const loi = chamTrong(ban, ref, mucSo, mucTen);
  if (loi === null) return null;
  const noiKhac = [...BO_BAY].filter(([t, b]) => t !== ten && chamTrong(b, ref, mucSo, mucTen) === null).map(([t]) => t);
  if (ten === BAY_CHI_MUC && noiKhac.length) return null; // the index routes to the file that holds it
  if (noiKhac.length) return `«§${ref}» is not in docs/${ten}.md but in docs/${noiKhac[0]}.md — cite the file that holds it`;
  return `${loi} (docs/${ten}.md)`;
}

// ── 2. Đối chứng âm 3+4: chấm thử sáu neo ĐÚNG và năm neo SAI ──────────────────────────────
//
// Vì sao phải có: một `chamNeo` lỡ trả null cho mọi thứ vẫn làm gate XANH suốt đời, và không ai
// biết. Neo mẫu lấy từ chính những chỗ mã đang trích, để chúng chết theo nếu file luật đổi thật.
const MAU_DUNG = [
  ['C', 19, null],
  ['K14', null, null],
  ['I-bis', 9, null],
  ['L-1ter', null, null],
  ['D', null, null],
  ['B', null, 'A slider goes mute when a field name is one letter off'],
  ['N-octies-5', null, null], // chained hyphen ID under ###
  ['N6-quater', null, null], // #### sub-section
  ['P', 16, null],
];
const MAU_SAI = [
  ['9', null, null], // neo thuần số — đúng cái bug 26/08
  ['Z', null, null], // mục cấp một không tồn tại
  ['C', 99, null], // số thứ tự vượt khung
  ['I-bis', 99, null], // mục cấp hai có thật, số thứ tự bịa
  ['B', null, 'một tên mục chưa ai từng viết'],
  ['N-octies-99', null, null], // chained ID that does not exist
];
for (const [ref, so, ten] of MAU_DUNG) {
  const loi = chamNeo(ref, so, ten);
  if (loi) fail(`đối chứng âm: neo MẪU ĐÚNG «§${ref}» bị chấm sai — ${loi}`);
}
for (const [ref, so, ten] of MAU_SAI) {
  if (chamNeo(ref, so, ten) === null) {
    fail(`đối chứng âm: neo MẪU SAI «§${ref}${so ? ` mục ${so}` : ''}» lại được chấm ĐÚNG`);
  }
}

// ── 3. The handover's numbered trap list is gone ─────────────────────────────────────────────
//
// BAN-GIAO.md used to carry a numbered list «Bẫy #1…15». It moved to BAY-VA-BAT-BIEN.md §P with the same
// numbers, so any «trap #N … BAN-GIAO» citation left in code is a broken reference (rule 3, see the scan below).

// ── 3-bis. Sổ mục của LUAT-GIAO-DIEN.md — khuôn tiêu đề KHÁC HẲN file luật engine ────────────
//
// VÌ SAO PHẢI CÓ NHÁNH RIÊNG, chứ không dùng lại `docSoMuc`. Bộ đọc ở trên viết cho đúng một
// khuôn — `## K · …` và `### K14 · …` — còn file giao diện tổ chức theo VẬT và theo MÀN nên tiêu
// đề của nó có BA hình: ký hiệu (`## §MAU ·` · `### §LOM ·` · `### §H ·`), chữ+số (`## A0 ·` ·
// `## B2 ·` · `## C5 ·` · `### Q12 ·` · `### A0.1 ·`), và số (`## 1. Chữ …` · `### 1.4 · …`).
//
// ĐO THẬT (10/09) thay vì đoán: ném file giao diện vào `docSoMuc` KHÔNG ra 0 mục — nó ra **11**,
// và đúng 11 cái `Q…` (`### Q12 · …` lọt qua `H3` vì khớp `[A-Z][0-9]+`). Ra 11 còn NGUY HƠN ra 0:
// gate trông như đang chạy, `soNeo` vẫn tăng, mà mọi neo ngoài họ `Q` — `§1` · `§4` · `§A0` ·
// `§MAU` · `§Đ` — đều bị chấm SAI thành «không có mục nào». Nửa đúng là loại hỏng khó thấy nhất.
//
// GIÁ CỦA VIỆC KHÔNG CÓ NHÁNH NÀY, đo được 09/09: một lượt đổi tên mục của file giao diện làm
// **20 lời trích trong mã** trỏ vào sáu mục không còn tồn tại (`§Q1` · `§Q2` · `§Q4` · `§P` ·
// `§6` · `§Colour`) mà 164 gate vẫn XANH — phải một mũi soát đọc TAY mới lòi ra. Đúng cái lớp
// lỗi mà cả file này sinh ra để chặn, chỉ khác file đích.
const H_UI_KY_HIEU = /^#{2,4}\s+§([A-ZĐ][A-Za-zĐ0-9-]*)\s*·/; //  ## §MAU ·   ### §LOM ·   ### §H ·
const H_UI_CHU_SO = /^#{2,4}\s+([A-Z]\d*(?:\.\d+)?)\s*·/; //      ## A0 ·  ## B2 ·  ### Q12 ·  ### A0.1 ·
const H_UI_SO = /^#{2,4}\s+(\d+(?:\.\d+)?)[.\s]\s*/; //           ## 1. Chữ …   ### 1.4 · …

function docSoMucUI(duongDan) {
  const muc = new Set();
  const theoHinh = { kyHieu: 0, chuSo: 0, so: 0 };
  for (const dong of readFileSync(duongDan, 'utf8').split('\n')) {
    let m;
    if ((m = H_UI_KY_HIEU.exec(dong))) theoHinh.kyHieu += 1;
    else if ((m = H_UI_CHU_SO.exec(dong))) theoHinh.chuSo += 1;
    else if ((m = H_UI_SO.exec(dong))) theoHinh.so += 1;
    if (m) muc.add(m[1]);
  }
  return { muc, theoHinh };
}
const BO_UI = new Map();
for (const ten of UI_TEN) if (existsSync(duongDoc(ten))) BO_UI.set(ten, docSoMucUI(duongDoc(ten)));
const SO_UI = new Set(); // union over the UI files: parser health and samples are judged on the family
const HINH_UI = { kyHieu: 0, chuSo: 0, so: 0 };
for (const b of BO_UI.values()) {
  for (const x of b.muc) SO_UI.add(x);
  for (const k of Object.keys(HINH_UI)) HINH_UI[k] += b.theoHinh[k];
}

// Đối chứng âm 5: file giao diện có trên hai chục mục mang định danh, và MỖI HÌNH DẠNG phải ra
// ít nhất vài cái.
//
// VÌ SAO PHẢI ĐẾM TỪNG HÌNH chứ không chỉ đếm TỔNG. Đo thật lúc dựng nhánh này (10/09): bẻ hỏng
// riêng `H_UI_SO` thì tổng vẫn 30+ mục — thừa sức vượt sàn 15 — nên đối chứng «parser hỏng»
// KHÔNG nổ. Gate vẫn đỏ, nhưng đỏ NHỜ MAY: tình cờ đang có mã trỏ vào `§3` và `§1.4`. Ngày nào
// không còn lời trích nào vào nhóm ấy thì một biểu thức chết vẫn cho gate XANH. Sàn theo từng
// hình canh CƠ CHẾ; sàn tổng chỉ canh KẾT QUẢ.
if (SO_UI.size < 15) {
  fail(`the UI rule files yield only ${SO_UI.size} section IDs — heading pattern broken?`);
}
for (const [ten, dem, sanDuoi] of [
  ['§ký hiệu — §MAU · §LOM · §H · §Đ · §S', HINH_UI.kyHieu, 4],
  ['chữ+số — A0 · B2 · C5 · Q12 · A0.1', HINH_UI.chuSo, 12],
  ['số — «## 1.» · «### 1.4»', HINH_UI.so, 8],
]) {
  if (dem < sanDuoi) {
    fail(
      `UI rule files: heading shape «${ten}» yields ${dem} sections (floor ${sanDuoi}) — ` +
        `một biểu thức heading đã trượt, và gate sẽ chấm SAI mà vẫn xanh`,
    );
  }
}

/** Chấm một neo trỏ vào file giao diện. Trả null nếu đúng, câu giải thích nếu sai. */
// A parent anchor («§4» when the file only has §4.1…§4.4) is valid.
const coMucUI = (muc, ref) => muc.has(ref) || [...muc].some((m) => m.startsWith(`${ref}.`));
function chamNeoUI(ref, ten = null) {
  if (ten === null) return coMucUI(SO_UI, ref) ? null : `«§${ref}» — no UI rule file has that ID`;
  const ban = BO_UI.get(ten);
  if (!ban) return `«§${ref}» — docs/${ten}.md does not exist`;
  if (coMucUI(ban.muc, ref)) return null;
  const khac = [...BO_UI].filter(([t, b]) => t !== ten && coMucUI(b.muc, ref)).map(([t]) => t);
  if (khac.length) return `«§${ref}» is not in docs/${ten}.md but in docs/${khac[0]}.md — cite the file that holds it`;
  return `«§${ref}» — không có mục nào mang định danh đó trong docs/${ten}.md`;
}

// Đối chứng âm 6+7: MƯỜI neo ĐÚNG (đủ cả ba hình) và BẢY neo SAI. Sáu trong bảy neo sai lấy
// nguyên từ đợt 09/09 — chúng là những mục CÓ THẬT cho tới hôm ấy, nên nếu bộ chấm quá lỏng thì
// chính chúng lọt qua lần thứ hai. Cái thứ bảy (`Z9`) canh chiều ngược: một định danh chưa bao
// giờ tồn tại.
const MAU_UI_DUNG = ['1', '1.4', '4', '4.3', 'A0', 'Q12', 'H', 'LOM', 'MAU', 'Đ'];
const MAU_UI_SAI = ['6', 'Q1', 'Q2', 'Q4', 'P', 'Colour', 'Z9'];
for (const ref of MAU_UI_DUNG) {
  const loi = chamNeoUI(ref);
  if (loi) fail(`đối chứng âm: neo MẪU ĐÚNG «§${ref}» của file giao diện bị chấm sai — ${loi}`);
}
for (const ref of MAU_UI_SAI) {
  if (chamNeoUI(ref) === null) {
    fail(`đối chứng âm: neo MẪU SAI «§${ref}» của file giao diện lại được chấm ĐÚNG`);
  }
}

// Negative control 1b: across the split rule files, an ID cited in its own file passes, the same ID cited in
// another focused file fails, and the index routes it. (Runs once the family has two focused files.)
{
  const tap = [...BO_BAY].filter(([t]) => t !== BAY_CHI_MUC);
  const rieng = (t2, b2) => [...b2.mucCap2].find((x) => !tap.some(([t, b]) => t !== t2 && b.mucCap2.has(x)));
  if (tap.length >= 2) {
    const [[t1], [t2, b2]] = tap;
    const id = rieng(t2, b2);
    if (!id) fail(`negative control 1b: docs/${t2}.md has no sub-section ID of its own`);
    else {
      if (chamNeo(id, null, null, t2) !== null) fail(`negative control 1b: «§${id}» of docs/${t2}.md is judged wrong in its own file`);
      if (chamNeo(id, null, null, t1) === null) fail(`negative control 1b: «§${id}» cited as docs/${t1}.md passes although it lives in docs/${t2}.md`);
      if (chamNeo(id, null, null, BAY_CHI_MUC) !== null) fail(`negative control 1b: the index does not route «§${id}»`);
    }
  }
  const tapUI = [...BO_UI];
  if (tapUI.length >= 2) {
    const [[u1, a1], [u2, a2]] = tapUI;
    const id = [...a2.muc].find((x) => !a1.muc.has(x) && !/^\d/.test(x));
    if (id && (chamNeoUI(id, u2) !== null || chamNeoUI(id, u1) === null)) {
      fail(`negative control 1b: UI anchor «§${id}» is not judged per file (${u1} / ${u2})`);
    }
  }
}

// ── 4. Duyệt cây mã ────────────────────────────────────────────────────────────────────────
function duyet(dir, out = [], duoi = DUOI) {
  for (const ten of readdirSync(dir)) {
    if (BO_QUA_THU_MUC.has(ten)) continue;
    const p = join(dir, ten);
    // KHÔNG đi theo liên kết mềm: worktree trỏ `engine/models`/`.venv` sang kho chính, và một liên
    // kết tự trỏ vào chính nó (ln -s lên một thư mục đã có) là vòng lặp ELOOP làm sập cả gate.
    const st = lstatSync(p);
    if (st.isSymbolicLink()) continue;
    if (st.isDirectory()) duyet(p, out, duoi);
    else if (duoi.some((d) => p.endsWith(d))) out.push(p);
  }
  return out;
}

/**
 * Trải file thành MỘT dòng, giữ được số dòng của từng ký tự.
 *
 * Bắt buộc phải trải: neo hay bị xuống dòng giữa chừng — `test_design_export.py` ghi «§B, mục»
 * ở cuối một dòng và ««Thanh trượt CÂM…»» ở dòng sau. Quét theo từng dòng là bỏ sót đúng những
 * lời trích dài, tức là bỏ sót đúng những lời trích có nhiều thông tin nhất.
 *
 * Dấu mở chú thích bị gọt (`//`, `///`, `//!`, `*`, `#`, `#:`) để «* §K10» không thành «* §K10»
 * dính dấu sao vào neo. `//!` (chú thích đầu module Rust) thêm 24/09: thiếu nó thì dấu `!` còn lại
 * chen giữa «của» và tên file, và một lời trích vắt qua hai dòng `//!` là VÔ HÌNH — đúng cách
 * «§K-10 của / BAY-VA-BAT-BIEN» của `minimax/phongto.rs` (ý là §I-bis mục 10) sống từ 28/08.
 */
function traiFile(noiDung) {
  let phang = '';
  const dongCua = [];
  for (const [i, dong] of noiDung.split('\n').entries()) {
    const sach = dong.replace(/^\s*(\/\/[/!]?|\/\*+|\*+\/?|#:?)\s?/, '') + ' ';
    for (let k = 0; k < sach.length; k += 1) dongCua.push(i + 1);
    phang += sach;
  }
  return { phang, dongCua };
}

/** `§I-bis mục 9` · `§C-19` · `§K14` · `§B, mục «Tên»` — phần định danh và phần mục đi kèm. */
const REF = String.raw`(?<ref>[A-Z](?:[A-Za-z0-9-]*[A-Za-z0-9])?|\d{1,2})`;
const MUC = String.raw`(?:[,:]?\s*(?:mục|item)\s*(?:(?<so>\d{1,2})(?!\d)|«(?<tenMuc>[^»]{3,80})»))?`;
const TEN_LUAT = String.raw`(?:docs/)?(?<ten>${BAY_TEN.join('|')})(?:\.md)?`;
// Chiều XUÔI: tên file rồi tới neo. `[^§\n]{0,12}` cho phép dấu nháy, ngoặc, dấu phẩy chen giữa
// — nhưng KHÔNG cho phép nhảy qua nửa câu để vơ lấy một «§» của file khác.
const XUOI = new RegExp(String.raw`${TEN_LUAT}[^§]{0,12}?§\s*${REF}${MUC}`, 'g');
// Chiều NGƯỢC: neo rồi tới «của/trong/ở» rồi tới tên file.
const NGUOC = new RegExp(String.raw`§\s*${REF}${MUC}\s*(?:của|trong|ở|nay ở|of|in)\s*[«"'\`]?${TEN_LUAT}`, 'g');
// Cùng hai chiều ấy, nhưng cho `LUAT-GIAO-DIEN.md`. Neo của file này KHÔNG mang phần «mục N»
// (nó dùng số mục lồng — `§1.4` — chứ không dùng «§1 mục 4»), nên phần `MUC` vắng mặt ở đây.
const TEN_UI = String.raw`(?:docs/)?(?<ten>LUAT-GIAO-DIEN(?:-WS)?)(?:\.md)?`;
const REF_UI = String.raw`(?<ref>[A-ZĐ][A-Za-zĐ0-9-]*(?:\.\d+)?|\d{1,2}(?:\.\d+)?)`;
const UI_XUOI = new RegExp(String.raw`${TEN_UI}[^§]{0,14}?§\s*${REF_UI}`, 'g');
const UI_NGUOC = new RegExp(String.raw`§\s*${REF_UI}\s*(?:của|trong|ở|nay ở|of|in)\s*[«"'\`]?${TEN_UI}`, 'g');

/** «bẫy #10 `BAN-GIAO.md`», «trap #5 — `docs/BAN-GIAO.md` §4»: both orders. Every hit is a broken reference. */
const BAY_XUOI = /(?:[Bb]ẫy|[Tt]rap)\s*#(\d{1,2})[^\n]{0,40}?BAN-GIAO/g;
const BAY_NGUOC = /BAN-GIAO[^\n]{0,40}?(?:[Bb]ẫy|[Tt]rap)\s*#(\d{1,2})/g;
// Negative control 3: both orders and both languages must be seen.
for (const cau of ['bẫy #9 của `docs/BAN-GIAO.md` §4', 'see `BAN-GIAO.md` §4, trap #12']) {
  const thay = [BAY_XUOI, BAY_NGUOC].reduce((n, bt) => { bt.lastIndex = 0; return n + [...cau.matchAll(bt)].length; }, 0);
  if (thay === 0) fail(`negative control 3: «${cau}» is not recognised as a BAN-GIAO trap citation`);
}

// Đối chứng âm 10 (24/09): nguyên văn lời trích sai của `minimax/phongto.rs` bản 28/08–24/09,
// vắt qua hai dòng `//!`, phải bị THẤY và bị chấm SAI. Bộ gọt bỏ sót `//!` là gate xanh với nó.
{
  const { phang } = traiFile('//! trượt (§K-10 của\n//! BAY-VA-BAT-BIEN — một file 206 MB không có `moov`');
  NGUOC.lastIndex = 0;
  const thay = [...phang.matchAll(NGUOC)];
  if (thay.length !== 1 || chamNeo(thay[0].groups.ref, null, null, thay[0].groups.ten) === null) {
    fail(`đối chứng âm: lời trích «§K-10» vắt qua hai dòng \`//!\` — thấy ${thay.length} (chờ 1, và phải bị chấm sai)`);
  }
}

let soNeo = 0;
let soNeoUI = 0;
let soBay = 0;
const soFile = new Set();

// The canonical docs cite BAY-VA-BAT-BIEN / LUAT-GIAO-DIEN sections and gate names the same way code does, so
// rules 1–3 and 6 read them too (README.md plus docs/*.md; docs/nguon-ngoai/ is disposable and not read).
const TAI_LIEU = [join(GOC, 'README.md'),
  ...readdirSync(join(GOC, 'docs')).filter((f) => f.endsWith('.md')).sort().map((f) => join(GOC, 'docs', f))];

for (const goc of [...VUNG, null]) {
  for (const p of goc === null ? TAI_LIEU : duyet(goc)) {
    // This file holds the negative-control samples; scanning it would flag its own samples.
    if (p === fileURLToPath(import.meta.url)) continue;
    const { phang: text, dongCua } = traiFile(readFileSync(p, 'utf8'));
    if (
      !text.includes('BAY-') &&
      !text.includes('BAN-GIAO') &&
      !text.includes('LUAT-GIAO-DIEN')
    ) {
      continue;
    }

    for (const bt of [XUOI, NGUOC]) {
      bt.lastIndex = 0;
      for (const m of text.matchAll(bt)) {
        soNeo += 1;
        soFile.add(p);
        const g = m.groups;
        const loi = chamNeo(g.ref, g.so ? Number(g.so) : null, g.tenMuc ?? null, g.ten);
        if (loi) fail(`${rel(p)}:${dongCua[m.index] ?? '?'} — ${loi}`);
      }
    }
    for (const bt of [UI_XUOI, UI_NGUOC]) {
      bt.lastIndex = 0;
      for (const m of text.matchAll(bt)) {
        soNeoUI += 1;
        soFile.add(p);
        const loi = chamNeoUI(m.groups.ref, m.groups.ten);
        if (loi) fail(`${rel(p)}:${dongCua[m.index] ?? '?'} — ${loi}`);
      }
    }
    for (const bt of [BAY_XUOI, BAY_NGUOC]) {
      bt.lastIndex = 0;
      for (const m of text.matchAll(bt)) {
        soBay += 1;
        soFile.add(p);
        fail(
          `${rel(p)}:${dongCua[m.index] ?? '?'} — «trap #${m[1]}» of BAN-GIAO: that list moved to ` +
            `§P-${m[1]} of docs/${[...BO_BAY].find(([t, b]) => t !== BAY_CHI_MUC && b.mucCap1.has('P'))?.[0] ?? BAY_CHI_MUC}.md — cite it there`,
        );
      }
    }
  }
}

// ── 5. TÊN FILE `.md` ĐƯỢC TRÍCH PHẢI CÓ THẬT ────────────────────────────────────────────────
//
// "Exists" means a Markdown file tracked by git in ANY folder (a bare `README.md` counts). A deleted doc
// cannot be cited at all — not even with a commit hash or a `git show` recipe, because Git keeps only three
// sessions; restate the rule in the comment or point at its current owner in docs/. The only exceptions are
// the deliberate entries of TRICH_CO_Y below.
//
// Only names with at least two consecutive capitals are checked (`APP-HIEN-TAI.md`, `SPEC_…_20260828.md`):
// lower-case names such as `flux2.md`/`kontext.md` are third-party docs, not files of this repository.
const DUOI_TEN = [...DUOI, '.sh', '.swift'];
const TEN_MD = /(?<![\w.-])([\w.-]*[A-Z]{2}[\w.-]*\.md)(?![\w-])/g;

/**
 * TRÍCH CÓ CHỦ Ý — mỗi dòng một lý do. `file` + `ten` phải khớp ĐÚNG một lần trích còn sống; dòng
 * nào không còn khớp gì là dòng MỒ CÔI và làm gate ĐỎ (bảng chỉ được co lại, không được mục ra).
 */
const TRICH_CO_Y = [
  { file: 'app/scripts/check-so.mjs', ten: 'KHONG-CO-THAT.md',
    ly_do: 'đối chứng âm của SO-5: chính gate cần một tên file KHÔNG tồn tại để chứng minh nó đỏ' },
  { file: 'app/scripts/check-so.mjs', ten: 'BAN-GIAO-CU.md',
    ly_do: 'đối chứng âm `--phachoi=so3`: tên file sổ giả tiêm vào để gate phải đỏ' },
];

const git = timGit();
const MD_CO_THAT = new Set();
if (git === null) {
  fail('không tìm thấy `git` chạy được — mục 5 cần `git ls-files` để biết file .md nào có thật');
} else {
  const r = spawnSync(git, ['ls-files', '-z', '--', '*.md'], { cwd: GOC, encoding: 'utf8', maxBuffer: 64 << 20 });
  for (const p of (r.stdout ?? '').split('\0')) if (p) MD_CO_THAT.add(p.slice(p.lastIndexOf('/') + 1));
  if (MD_CO_THAT.size < 10) fail(`\`git ls-files '*.md'\` chỉ ra ${MD_CO_THAT.size} file — lệnh đã hỏng?`);
}

/** Judge one file: returns `{ dong, ten }` for every cited `.md` name that is not a tracked file. */
function tenChet(noiDung) {
  const dong = noiDung.split('\n');
  const ra = [];
  for (const [i, chu] of dong.entries()) {
    TEN_MD.lastIndex = 0;
    for (const m of chu.matchAll(TEN_MD)) {
      if (MD_CO_THAT.has(m[1])) continue;
      ra.push({ dong: i + 1, ten: m[1] });
    }
  }
  return ra;
}

// Negative control 8: a dead name is caught, also when a `git show` recipe or a commit hash sits next to it
// (history is not a source); a real name and a lower-case third-party doc name are not.
if (MD_CO_THAT.size > 0) {
  const MAU = [
    ['xem `docs/KHONG-TON-TAI-ABC.md` §3', 1],
    ['xem `docs/KHONG-TON-TAI-ABC.md` §3 — `git show d34b8e1^:docs/KHONG-TON-TAI-ABC.md`', 2],
    ['sổ `KHONG-TON-TAI-ABC.md` xoá ở 1c102ce', 1],
    ['xem `docs/BAY-VA-BAT-BIEN.md` §C', 0],
    ['mẫu lệnh ở `docs/kontext.md` của sd.cpp', 0],
  ];
  for (const [cau, mongDoi] of MAU) {
    const bat = tenChet(cau).length;
    if (bat !== mongDoi) fail(`đối chứng âm mục 5: «${cau}» bắt ${bat} tên chết, mong ${mongDoi}`);
  }
}

let soTenMd = 0;
const choKhop = new Set();
for (const goc of VUNG) {
  for (const p of duyet(goc, [], DUOI_TEN)) {
    // Chính file này mang đối chứng âm và bảng trích có chủ ý của luật — quét nó là tự bắt mình.
    if (p === fileURLToPath(import.meta.url)) continue;
    const noiDung = readFileSync(p, 'utf8');
    TEN_MD.lastIndex = 0;
    soTenMd += [...noiDung.matchAll(TEN_MD)].length;
    for (const { dong, ten } of tenChet(noiDung)) {
      const f = rel(p);
      const coY = TRICH_CO_Y.findIndex((x) => x.file === f && x.ten === ten);
      if (coY >= 0) {
        choKhop.add(coY);
        continue;
      }
      fail(`${f}:${dong} — cites \`${ten}\` but no tracked .md file has that name; ` +
        'point at the current owner in docs/ (history is not a source: Git keeps three sessions)');
    }
  }
}
for (const [i, x] of TRICH_CO_Y.entries()) {
  if (!choKhop.has(i)) fail(`dòng MỒ CÔI trong bảng trích có chủ ý: ${x.file} · ${x.ten} — không còn lần trích nào, gỡ dòng này`);
}
if (soTenMd === 0) fail('không thấy MỘT tên file .md nào được trích trong cây mã — biểu thức quét đã hỏng?');

// ── 6. TÊN GATE ĐƯỢC TRÍCH PHẢI LÀ KHOÁ CÓ THẬT ──────────────────────────────────────────────
//
// `` `check:x` `` / `` `do:x` `` trong mã (chú thích lẫn chuỗi) phải là khoá của `app/package.json`.
// Ba lối thoát, mỗi lối một lý do:
//   · câu KỂ LỊCH SỬ trên cùng dòng/dòng kề («đã xoá», «hồi ấy tên», «đổi tên»…) — tên cũ là dữ kiện;
//   · GATE CON có tên: một bước trong thân của khoá cha (`check:i18n` chạy năm file, gọi tên từng file
//     là đúng) — `TEN_CON` ghi khoá cha + file mà thân nó phải còn gọi;
const PKG = JSON.parse(readFileSync(join(APP, 'package.json'), 'utf8')).scripts ?? {};
const TEN_CON = {
  'check:i18n:keys': ['check:i18n', 'check-i18n-keys.ts'],
  'check:i18n:vacham': ['check:i18n', 'check-i18n-vacham.ts'],
  'check:i18n:chinhta': ['check:i18n', 'check-i18n-chinhta.ts'],
};
const KE_LICH_SU = /đã (?:bị )?xoá|đã gỡ|bị xoá|hồi ấy|tên cũ|đổi tên|không còn khoá|\b(?:removed|deleted|renamed|formerly|old name|no longer exists)\b/i;
const TEN_GATE = /`((?:check|do):[a-z0-9][a-z0-9:-]*)`/g;
function khoaSong(ten) {
  if (ten in PKG) return true;
  const con = TEN_CON[ten];
  return !!con && (PKG[con[0]] ?? '').includes(con[1]);
}
function gateChet(noiDung) {
  const dong = noiDung.split('\n');
  const ra = [];
  for (const [i, chu] of dong.entries()) {
    TEN_GATE.lastIndex = 0;
    for (const m of chu.matchAll(TEN_GATE)) {
      if (khoaSong(m[1])) continue;
      if (KE_LICH_SU.test(chu) || KE_LICH_SU.test(dong[i - 1] ?? '') || KE_LICH_SU.test(dong[i + 1] ?? '')) continue;
      ra.push({ dong: i + 1, ten: m[1] });
    }
  }
  return ra;
}
// Đối chứng âm 9: khoá bịa bị bắt; khoá thật, gate con có tên, và câu kể lịch sử thì không.
for (const [cau, mongDoi] of [
  ['bù lại bằng cổng `check:khong-ton-tai-xyz`', 1],
  ['gate `check:anchor` canh', 0],
  ['bước `check:i18n:vacham` của cổng i18n', 0],
  ['`check:cu-xyz` đã bị XOÁ cùng lượt này', 0],
]) {
  const bat = gateChet(cau).length;
  if (bat !== mongDoi) fail(`đối chứng âm mục 6: «${cau}» bắt ${bat} tên gate chết, mong ${mongDoi}`);
}
let soTenGate = 0;
for (const goc of [...VUNG, null]) {
  for (const p of goc === null ? TAI_LIEU : duyet(goc, [], DUOI_TEN)) {
    if (p === fileURLToPath(import.meta.url)) continue;
    const noiDung = readFileSync(p, 'utf8');
    TEN_GATE.lastIndex = 0;
    soTenGate += [...noiDung.matchAll(TEN_GATE)].length;
    for (const { dong, ten } of gateChet(noiDung)) {
      fail(`${rel(p)}:${dong} — trích gate \`${ten}\` nhưng package.json không có khoá ấy — trỏ khoá thật, hoặc nói rõ là tên cũ/đã xoá`);
    }
  }
}
if (soTenGate < 50) fail(`chỉ thấy ${soTenGate} lần trích tên gate trong cây mã — biểu thức quét đã hỏng?`);

// ── 7. MÃ SẢN PHẨM KHÔNG TRỎ VÀO THƯ MỤC NHÁP ────────────────────────────────────────────────
//
// `scratchpad-wf/` (bàn đo, ghi chú làn) và `docs/nguon-ngoai/` (nguyên liệu, có thể bị xoá bất cứ lúc
// nào) không phải chỗ để mã sản phẩm trỏ vào. Sổ chính thức đã có người canh (`check:so` SO-2 cho
// `nguon-ngoai/`); mã sản phẩm thì chưa, và một câu «số đo + kịch bản ở `scratchpad-wf/…`» là lời hẹn
// «đọc tiếp ở đó» mà ngày thư mục bị dọn thì người đọc chỉ còn con trỏ chết — kết luận đo mất theo.
// Luật: trong năm cây sản phẩm dưới đây, CẢ chú thích, không một lần nhắc tên hai thư mục ấy (có hay
// không có dấu `/` theo sau — `REPO / "scratchpad-wf"` cũng là trỏ vào). Kết luận đo chép vào chính chú
// thích hoặc `docs/WS-*.md`; bàn đo cần giữ thì dời vào `engine/bench/` hay `app/scripts/`.
// Gate, test và bàn đo (`app/scripts/`, `engine/tests/`, `engine/bench/`) KHÔNG thuộc phạm vi: đó là chỗ
// của dụng cụ, và `check-i18n-mocoi.ts` phải gọi tên `docs/nguon-ngoai` mới loại được nó khỏi phép quét.
// Không có bảng «trích có chủ ý»: không lý do sản phẩm nào cần gọi tên thư mục nháp.
const VUNG_SAN_PHAM = ['app/src', 'app/src-tauri/src', 'engine/retouch', 'engine/server', 'engine/tools'];
/** Mọi đuôi CHỮ có mặt trong năm cây ấy (đo bằng `git ls-files`): mã, CSS, JSON, sổ nguồn `.md`/`.txt`. */
const DUOI_SAN_PHAM = [...DUOI_TEN, '.c', '.h', '.css', '.html', '.json', '.md', '.txt'];
const THU_MUC_NHAP = /(?<![\w-])(scratchpad-wf|nguon-ngoai)(?![\w-])/g;

/** Chấm MỘT nội dung: mảng `{ dong, chuoi }` của từng lần nhắc thư mục nháp. */
function troNhap(noiDung) {
  const ra = [];
  for (const [i, chu] of noiDung.split('\n').entries()) {
    THU_MUC_NHAP.lastIndex = 0;
    for (const m of chu.matchAll(THU_MUC_NHAP)) ra.push({ dong: i + 1, chuoi: m[1] });
  }
  return ra;
}

/** Quét năm cây sản phẩm dưới `goc` (kho thật, hoặc cây giả của đối chứng 12). */
function quetNhap(goc) {
  const thieuCay = [];
  const cham = [];
  let soFileQuet = 0;
  for (const cay of VUNG_SAN_PHAM) {
    const tuyetDoi = join(goc, cay);
    let laThuMuc = false;
    try {
      laThuMuc = lstatSync(tuyetDoi).isDirectory();
    } catch {
      laThuMuc = false;
    }
    if (!laThuMuc) {
      thieuCay.push(cay);
      continue;
    }
    for (const p of duyet(tuyetDoi, [], DUOI_SAN_PHAM)) {
      soFileQuet += 1;
      const f = relative(goc, p).split('\\').join('/');
      for (const { dong, chuoi } of troNhap(readFileSync(p, 'utf8'))) cham.push({ f, dong, chuoi });
    }
  }
  return { thieuCay, cham, soFileQuet };
}

// Đối chứng âm 11: bảy câu trỏ nháp (nháy ngược, đường `docs/…`, dấu «…», tên trần, `pathlib`, đầu dòng
// chú thích Rust/Python) phải bị bắt đúng số lần; ba câu sạch (tên na ná, số đo có ngày) thì không.
{
  const MAU_NHAP = [
    ['// đo ở `scratchpad-wf/2026-09/x/do.py`', 1],
    ['# xem docs/nguon-ngoai/specs/a.md', 1],
    [' * sổ ở `scratchpad-wf/…/hatang.md` mục C4', 1],
    ['//! bàn đo trong scratchpad-wf (chạy tay)', 1],
    ['CM.REPO / "scratchpad-wf" / "x"', 1],
    ['"""nguồn: nguon-ngoai/feedback, và scratchpad-wf/r5"""', 2],
    ['/*\n * dòng một\n * scratchpad-wf/x\n */', 1],
    ['const scratchpad = 1; // scratchpad-wfx, my-scratchpad-wf', 0],
    ['đo 24/09: 9,3 → 1,4 ms', 0],
    ['nguon-ngoai-cu và nguonngoai', 0],
  ];
  for (const [cau, mongDoi] of MAU_NHAP) {
    const bat = troNhap(cau);
    if (bat.length !== mongDoi) {
      fail(`đối chứng âm mục 7: «${cau.replace(/\n/g, '⏎')}» bắt ${bat.length} lần nhắc thư mục nháp, mong ${mongDoi}`);
    }
  }
  const nhieuDong = troNhap('/*\n * dòng một\n * scratchpad-wf/x\n */');
  if (nhieuDong[0]?.dong !== 3) fail(`đối chứng âm mục 7: lần nhắc ở dòng 3 bị ghi thành dòng ${nhieuDong[0]?.dong}`);
}

// Đối chứng âm 12: CÂY GIẢ ngoài kho. Đối chứng 11 chỉ thử biểu thức; cây giả thử cả người duyệt cây —
// đủ năm gốc, đúng đuôi, bỏ `node_modules`, không lấn sang gate/test. Mỗi gốc cài một chỗ phải bị bắt;
// thêm các chỗ cài NGOÀI phạm vi mà bắt phải là quét lấn.
{
  const cayGia = mkdtempSync(join(tmpdir(), 'sky-anchor-nhap-'));
  try {
    const CAI = [
      ['app/src/a.ts', '// số đo ở `scratchpad-wf/2026-09/x.md`\nexport const a = 1;\n', true],
      ['app/src/kieu.css', '/* docs/nguon-ngoai/specs/b.md */\n.a { color: red; }\n', true],
      ['app/src/sach.tsx', 'export const b = 2; // đo 24/09: 9,3 → 1,4 ms\n', false],
      ['app/src/node_modules/goi/c.js', '// scratchpad-wf/x\n', false],
      ['app/src/anh.png', 'scratchpad-wf/x', false],
      ['app/src-tauri/src/d.rs', 'fn d() {}\n//! bàn đo `scratchpad-wf/r5/do.py`\n', true],
      ['engine/retouch/e.py', '"""Nguồn: `docs/nguon-ngoai/feedback/f.md`."""\n', true],
      ['engine/server/f.py', 'x = 1\n# scratchpad-wf/2026-08/g.py\n', true],
      ['engine/tools/g.py', 'REPO = "."\nOUT = REPO + "/scratchpad-wf"\n', true],
      ['app/scripts/h.ts', '// scratchpad-wf/x — gate được phép\n', false],
      ['engine/tests/test_i.py', '# scratchpad-wf/x — test được phép\n', false],
    ];
    for (const [f, noiDung] of CAI) {
      mkdirSync(dirname(join(cayGia, f)), { recursive: true });
      writeFileSync(join(cayGia, f), noiDung);
    }
    const { thieuCay, cham } = quetNhap(cayGia);
    const mong = CAI.filter(([, , bat]) => bat).map(([f]) => f).sort().join(' · ');
    const thay = [...new Set(cham.map((c) => c.f))].sort().join(' · ');
    if (thieuCay.length || thay !== mong) {
      fail(`đối chứng âm mục 7 (cây giả): bắt «${thay || 'không file nào'}», mong «${mong}»` +
        (thieuCay.length ? ` — không thấy cây ${thieuCay.join(', ')}` : ''));
    }
  } finally {
    rmSync(cayGia, { recursive: true, force: true });
  }
}

// ── 7b. NO CODE POINTS INTO `docs/nguon-ngoai/` ──────────────────────────────────────────────
//
// Boss 2026-09-27: the specs and notes in `docs/nguon-ngoai/` will be deleted, so no code file anywhere — product
// code, gates, tests, benches, build scripts, hooks — may name a path inside that folder. Naming the folder itself
// (a gate that excludes it from a scan) is fine. The only paths allowed are the fake samples of the doc gates below;
// each must still exist (an orphan row fails), and none refers to a real file.
const CAY_MA_7B = ['app/src', 'app/scripts', 'app/src-tauri', 'app/native', 'engine', '.claude/hooks'];
const DUONG_NGOAI = /nguon-ngoai\/(?=[A-Za-z0-9_.-])/g;
const MAU_NGOAI_CO_Y = [
  { file: 'app/scripts/check-so.mjs', ly_do: 'negative control so2: an in-memory doc line that cites a fake spec path' },
  { file: 'app/scripts/retouch/check-i18n-mocoi.ts', ly_do: 'Q9 control: writes a fake spec into a temp yard OUTSIDE the repo' },
];
function duongNgoai(noiDung) {
  const ra = [];
  for (const [i, chu] of noiDung.split('\n').entries()) {
    DUONG_NGOAI.lastIndex = 0;
    if (DUONG_NGOAI.test(chu)) ra.push(i + 1);
  }
  return ra;
}
// Negative control 13: a path into the folder is caught; the bare folder name and look-alike names are not.
for (const [cau, mong] of [
  ['// see docs/nguon-ngoai/specs/2026-09-23-x.md', 1],
  ["BO_DUONG = ['docs/nguon-ngoai'];", 0],
  ['`docs/nguon-ngoai/` is disposable', 0],
  ['nguon-ngoai-cu/x', 0],
]) {
  if (duongNgoai(cau).length !== mong) fail(`negative control 13: «${cau}» → ${duongNgoai(cau).length} paths, expected ${mong}`);
}
{
  const gap = new Set();
  let soFile7b = 0;
  for (const cay of CAY_MA_7B) {
    let laThuMuc = false;
    try { laThuMuc = lstatSync(join(GOC, cay)).isDirectory(); } catch { laThuMuc = false; }
    if (!laThuMuc) { fail(`rule 7b: code tree \`${cay}\` is missing — CAY_MA_7B is stale?`); continue; }
    for (const p of duyet(join(GOC, cay), [], DUOI_SAN_PHAM)) {
      if (p === fileURLToPath(import.meta.url) || p.includes('engine-payload')) continue;
      soFile7b += 1;
      const f = rel(p);
      const dong = duongNgoai(readFileSync(p, 'utf8'));
      if (!dong.length) continue;
      const coY = MAU_NGOAI_CO_Y.findIndex((x) => x.file === f);
      if (coY >= 0) { gap.add(coY); continue; }
      for (const d of dong) fail(`${f}:${d} — names a path inside docs/nguon-ngoai/ (those files will be deleted) — copy the rule into the code or docs/`);
    }
  }
  for (const [i, x] of MAU_NGOAI_CO_Y.entries()) if (!gap.has(i)) fail(`rule 7b: orphan allow-list row ${x.file} — no fake sample left, remove the row`);
  if (soFile7b < 1000) fail(`rule 7b: only ${soFile7b} code files scanned — the walker is broken?`);
}

const NHAP = quetNhap(GOC);
for (const cay of NHAP.thieuCay) fail(`mục 7: cây sản phẩm \`${cay}\` không có — VUNG_SAN_PHAM đã lỗi thời?`);
if (NHAP.soFileQuet < 300) fail(`mục 7: chỉ quét được ${NHAP.soFileQuet} file mã sản phẩm — đường quét đã hỏng?`);
for (const { f, dong, chuoi } of NHAP.cham) {
  fail(`${f}:${dong} — mã sản phẩm nhắc thư mục nháp \`${chuoi}\` (bị dọn bất cứ lúc nào) — ` +
    'chép kết luận đo vào chú thích hoặc `docs/WS-*.md`, bàn đo cần giữ thì dời vào `engine/bench/`/`app/scripts/`');
}

// Đối chứng âm 2: quét sạch cả cây mà không thấy neo nào thì biểu thức đã hỏng, không phải mã đã sạch.
if (soNeo === 0) fail('không thấy MỘT lời trích §… nào của file luật — biểu thức quét đã hỏng?');
if (soNeoUI === 0) {
  fail('không thấy MỘT lời trích §… nào của LUAT-GIAO-DIEN — biểu thức quét đã hỏng?');
}

if (failed) process.exit(1);
const soMau = MAU_DUNG.length + MAU_SAI.length + MAU_UI_DUNG.length + MAU_UI_SAI.length;
console.log(
  `✓ Neo tài liệu: ${soNeo + soNeoUI + soMau} phép — ` +
    `${soNeo} neo «§…» của BAY-VA-BAT-BIEN + ${soNeoUI} neo «§…» của LUAT-GIAO-DIEN + ` +
    `0 lời trích «bẫy #N» của BAN-GIAO (danh sách đã dời sang §P), trong ${soFile.size} file, đều trỏ vào mục có thật ` +
    `(${SO.mucCap1.size} mục cấp một · ${SO.mucCap2.size} mục cấp hai · ` +
    `${SO_UI.size} mục của file giao diện); ` +
    `${MAU_DUNG.length + MAU_UI_DUNG.length} neo mẫu đúng + ` +
    `${MAU_SAI.length + MAU_UI_SAI.length} neo mẫu sai đều được chấm đúng chiều; ` +
    `${soTenMd} lần trích tên file .md đều trỏ file có thật ` +
    `(${TRICH_CO_Y.length} trích có chủ ý); ` +
    `${soTenGate} lần trích tên gate đều là khoá có thật, gate con có tên, hoặc câu kể lịch sử; ` +
    `${NHAP.soFileQuet} file mã sản phẩm không nhắc thư mục nháp (\`scratchpad-wf/\` · \`nguon-ngoai/\`).`,
);
