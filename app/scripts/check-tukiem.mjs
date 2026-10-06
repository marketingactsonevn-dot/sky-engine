#!/usr/bin/env node
/**
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * GHIM HỢP ĐỒNG CỦA CHẾ ĐỘ TỰ KIỂM — `check:tukiem` (mũi APP-THẬT, 29/08/2026)
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * Phép đo THẬT nằm ở `check:tukiem:app`, và nó cần một bản `.app` đã build — nên nó được MIỄN
 * khỏi `check:tatca` (cùng lý lẽ vật lý với `check:bundle`). Một gate được miễn là một gate có
 * thể mục ruỗng hàng tuần mà không ai biết: đúng cái bệnh mà đầu `check-tatca.mjs` gọi tên là
 * «gate mồ côi».
 *
 * File này là cái chống mục ruỗng ấy, và nó chạy trong ~50 ms không cần gì cả. Nó KHÔNG đo
 * video — nó canh cho ĐƯỜNG ĐO còn nguyên: tên biến môi trường, đường dẫn trang, luật CSP,
 * và ba hằng số mà trang tự kiểm CHÉP từ mã thật.
 *
 * BA HẰNG SỐ CHÉP LÀ CHỖ NGUY HIỂM NHẤT. `tu-kiem.js` cố ý không import gì từ `src/` (nó phải
 * là một file tĩnh trong `public/`, không qua bundler — xem đầu `tu-kiem.html`), nên nó giữ bản
 * CHÉP của `SAN_MOI_GIAY`, `sampleFrames` và `mocKhungDaiDien`. Một bản chép không có gate là
 * một bản chép sẽ lệch; và khi nó lệch, gate `check:tukiem:app` vẫn xanh trong lúc đo một thứ
 * KHÁC với thứ app đang làm. Đó là dạng nói dối tệ nhất mà một phép đo có thể mắc.
 */
import { readFileSync, readdirSync, existsSync, lstatSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MIEN_TRU } from './cong-cha-mien-tru.mjs';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const GOC = resolve(APP, '..');
const doc = (p) => readFileSync(p, 'utf8');

let so = 0;
const loi = [];
function P(ten, ok, chiTiet = '') {
  so++;
  if (!ok) loi.push(`${ten}${chiTiet ? `\n      ${chiTiet}` : ''}`);
}

/* ── Bốn file phải có mặt. Thiếu một cái là mọi phép dưới vô nghĩa, nên dừng sớm. ───────────── */
const F = {
  rs: join(APP, 'src-tauri/src/tukiem.rs'),
  lib: join(APP, 'src-tauri/src/lib.rs'),
  html: join(APP, 'public/tu-kiem.html'),
  js: join(APP, 'public/tu-kiem.js'),
  chay: join(APP, 'scripts/tukiem/chay-tu-kiem.mjs'),
  conf: join(APP, 'src-tauri/tauri.conf.json'),
  wm: join(APP, 'src/cut/core/watermark.ts'),
  thamso: join(APP, 'src-tauri/src/watermark/thamso.rs'),
  bay: join(GOC, 'docs/BAY-NATIVE.md'), // §L (installed build) lives in the native rule file
  phathanh: join(GOC, 'docs/PHAT-HANH.md'),
};
for (const [ten, p] of Object.entries(F)) {
  if (!existsSync(p)) {
    console.error(`✗ thiếu ${ten}: ${p}`);
    process.exit(1);
  }
}
const rs = doc(F.rs), lib = doc(F.lib), html = doc(F.html), js = doc(F.js);
const chay = doc(F.chay), wm = doc(F.wm), thamso = doc(F.thamso);
const conf = JSON.parse(doc(F.conf));

/* ── 1 · BA BIẾN MÔI TRƯỜNG LÀ HỢP ĐỒNG BA BÊN ──────────────────────────────────────────────
   Rust đọc chúng, script chạy đặt chúng, sổ phát hành dạy người ta gõ chúng. Một cái tên gõ
   lệch ở bất cứ bên nào KHÔNG gây lỗi — nó chỉ làm app mở lên như bình thường rồi gate ngồi chờ
   hết giờ, tức một chẩn đoán sai hoàn toàn. Nên ba bên phải khớp từng ký tự. */
const BIEN = ['SKY_SELFTEST', 'SKY_SELFTEST_OUT', 'SKY_SELFTEST_FIXTURE', 'SKY_SELFTEST_TIMEOUT_S'];
for (const b of BIEN) {
  P(`${b} có trong tukiem.rs`, rs.includes(`"${b}"`), 'hằng số trong tukiem.rs phải ghi đúng tên');
  P(`${b} có trong chay-tu-kiem.mjs`, chay.includes(b));
}
/* HỒ SƠ BỀN (B-T1, 25/09): tên biến là hợp đồng hai bên — Rust đọc (`tukiem.rs` BIEN_HO_SO), người lái hai-lượt
   đặt. Gõ lệch một ký tự thì Rust rơi về `p<pid>`: lượt 2 mở một hồ sơ TRẮNG và «khôi phục» không có gì để nói. */
{
  const gopben = existsSync(join(APP, 'scripts/tukiem/chay-do-gopben.mjs')) ? doc(join(APP, 'scripts/tukiem/chay-do-gopben.mjs')) : '';
  P('SKY_SELFTEST_HO_SO có trong tukiem.rs (hằng BIEN_HO_SO)', rs.includes('"SKY_SELFTEST_HO_SO"'));
  P('lib.rs đưa SKY_SELFTEST_HO_SO vào cach_ly_ho_so (trước khi Tauri dựng webview)', /cach_ly_ho_so\([\s\S]{0,200}BIEN_HO_SO/.test(lib));
  P('chay-do-gopben.mjs đặt SKY_SELFTEST_HO_SO cho CẢ HAI lượt', /SKY_SELFTEST_HO_SO:\s*token/.test(gopben) && /pha:\s*1[\s\S]*pha:\s*2/.test(gopben));
}
P('PHAT-HANH.md dạy bước chạy tự kiểm', doc(F.phathanh).includes('SKY_SELFTEST'),
  'sổ phát hành phải nhắc bước này, không thì nó bị bỏ đúng lúc cần nhất');
P('BAY-NATIVE.md §L có mục về phép kiểm này', /§?L-6|L-6 ·/.test(doc(F.bay)) && doc(F.bay).includes('SKY_SELFTEST'),
  'đời sau phải tra được cách kiểm này ở §L');

/* ── 2 · TRANG ĐO PHẢI SỐNG ĐƯỢC DƯỚI CSP THẬT ─────────────────────────────────────────────
   `script-src 'self'` ⇒ script NỘI TUYẾN bị chặn CÂM, và triệu chứng là «hết giờ». Đây là bẫy
   sẵn sàng ăn người sau nhất trong cả mũi này, nên nó có một phép riêng. */
// Bỏ chú thích HTML TRƯỚC khi soi — chính khối chú thích đầu `tu-kiem.html` viết chữ `<script>`
// để cấm nó, và regex thì không biết đọc: bản đầu của phép này báo đỏ vì đúng câu cấm ấy.
const thanHtml = html.replace(/<!--[\s\S]*?-->/g, '');
const inline = /<script(?![^>]*\bsrc=)[^>]*>[\s\S]*?\S[\s\S]*?<\/script>/i.test(thanHtml);
P('tu-kiem.html KHÔNG có script nội tuyến (CSP script-src \'self\')', !inline,
  'CSP thật chặn inline script — mã phải nằm ở tu-kiem.js');
P('tu-kiem.html nạp /tu-kiem.js', html.includes('src="/tu-kiem.js"'));
const csp = conf.app?.security?.csp || '';
P('CSP còn `script-src \'self\'`', /script-src[^;]*'self'/.test(csp), csp);
P('CSP cho media qua asset protocol', /media-src[^;]*asset:/.test(csp), csp);
P('CSP cho connect tới asset protocol (fetch range)', /connect-src[^;]*asset:/.test(csp), csp);

/* ── 3 · BA HẰNG SỐ CHÉP — xem khối đầu file cho lý do đây là chỗ nguy hiểm nhất ────────────── */
const sanTs = /export const SAN_MOI_GIAY = ([\d.]+);/.exec(wm);
const sanJs = /const SAN_MOI_GIAY = ([\d.]+);/.exec(js);
P('SAN_MOI_GIAY khớp giữa core/watermark.ts và tu-kiem.js',
  !!sanTs && !!sanJs && sanTs[1] === sanJs[1], `ts=${sanTs?.[1]} js=${sanJs?.[1]}`);

const sfTs = /sampleFrames: (\d+),/.exec(wm);
const sfRs = /pub const SO_KHUNG_MAC_DINH: u32 = (\d+);/.exec(thamso);
const sfJs = /const SAMPLE_FRAMES = (\d+);/.exec(js);
P('sampleFrames khớp giữa TS · Rust · tu-kiem.js',
  !!sfTs && !!sfRs && !!sfJs && sfTs[1] === sfRs[1] && sfRs[1] === sfJs[1],
  `ts=${sfTs?.[1]} rs=${sfRs?.[1]} js=${sfJs?.[1]}`);

/** Thân `mocKhungDaiDien` so bằng CHỮ đã chuẩn hoá (bỏ kiểu TS, bỏ dấu cách, `1_000_000`→`1e6`):
    so bằng mắt là thứ đã hỏng ở mọi bản chép khác trong kho này. */
const chuanHoa = (s) => s
  .replace(/:\s*number/g, '')
  .replace(/1_000_000/g, '1e6')
  .replace(/\s+/g, '');
const thanTs = /export function mocKhungDaiDien[\s\S]*?\n}/.exec(wm);
const thanJs = /function mocKhungDaiDien[\s\S]*?\n}/.exec(js);
P('mocKhungDaiDien: bản chép trong tu-kiem.js khớp bản gốc trong core/watermark.ts',
  !!thanTs && !!thanJs
  && chuanHoa(thanTs[0].replace('export function', 'function')) === chuanHoa(thanJs[0]),
  'sửa bên watermark.ts thì phải chép sang tu-kiem.js — hai bản lệch là phép đo nói dối');

/* ── 4 · ĐƯỜNG ĐO CÒN NỐI ────────────────────────────────────────────────────────────────── */
P('lib.rs khai `mod tukiem;`', /^mod tukiem;$/m.test(lib));
P('lib.rs đăng ký tu_kiem_cau_hinh', lib.includes('tukiem::tu_kiem_cau_hinh'));
P('lib.rs đăng ký tu_kiem_ket_qua', lib.includes('tukiem::tu_kiem_ket_qua'));
P('setup vào nhánh tự kiểm rồi `return` TRƯỚC khi spawn engine Python (§K12)',
  /if tukiem::bat\(\)\s*\{[\s\S]{0,400}?return Ok\(\(\)\);[\s\S]{0,80}?\}\s*\n\s*spawn\(/.test(lib),
  'nhánh tự kiểm phải đứng trước `spawn(` và phải return — không thì engine ghi __pycache__ vào bundle');
P('tu_kiem_ket_qua tự khoá khi tắt chế độ', /pub fn tu_kiem_ket_qua[\s\S]{0,200}?if !bat\(\)/.test(rs),
  'lệnh này kết thúc bằng process::exit — nó phải từ chối khi SKY_SELFTEST tắt');
P('trang đo là đường tuyệt đối .html', /const TRANG: &str = "\/tu-kiem\.html";/.test(rs));
P('tu-kiem.js lấy invoke qua __TAURI_INTERNALS__', js.includes('__TAURI_INTERNALS__'),
  'withGlobalTauri tắt, nên @tauri-apps/api không có ở trang tĩnh này');
P('tu-kiem.js dùng convertFileSrc (đo ĐÚNG asset protocol)', js.includes('convertFileSrc'));
P('tu-kiem.js giữ preload="metadata" như app (§I-bis-9)', /preload = 'metadata'/.test(js),
  'nâng lên `auto` là làm phép đo xanh vì một lý do KHÁC lý do cần chứng minh');
P('tu-kiem.js dùng rVFC làm trọng tài (§L-5 điều 3)', js.includes('requestVideoFrameCallback'));
P('tu-kiem.js tô nền hồng trước drawImage (tách «khung đen» khỏi «không có khung»)',
  js.includes("'#ff00ff'"));

/* ── 4-bis · MÓC KÉO-THẢ ĐI QUA CHẾ ĐỘ TỰ KIỂM (29/08) ─────────────────────────────────────
   Bản 3.8 phát hành với móc `performDragOperation:` KHÔNG cài được, và không gate nào đỏ: cú
   kéo thật của Finder thì máy không dựng được, còn `cargo test` thì không dựng nổi webview.
   Chỗ DUY NHẤT đo được là bên trong bản `.app` đang chạy — tức chế độ tự kiểm. Ba dây nối phải
   còn nguyên, và mỗi dây đứt là một kiểu «xanh mà không đo gì»:

     · `cai_moc_paths` phải đứng TRƯỚC nhánh `if tukiem::bat()`. Đứng sau là chế độ tự kiểm chạy
       một `setup` KHÁC bản thật, tức phép đo nói về một app không tồn tại — đúng bẫy §L.
     · `tu-kiem.js` phải HỎI trạng thái, không thì trường `mocKeoTha` trống và phép dưới đây so
       `undefined === true` … vốn cũng đỏ, nhưng đỏ vì lý do sai.
     · `chay-tu-kiem.mjs` phải có phép khẳng định — thiếu nó thì trạng thái được in ra cho vui. */
const viTriMoc = lib.indexOf('keotha::cai_moc_paths');
const viTriBat = lib.indexOf('if tukiem::bat()');
P('lib.rs vẫn gọi keotha::cai_moc_paths trong setup', viTriMoc >= 0);
P('cai_moc_paths đứng TRƯỚC nhánh tự kiểm (tự kiểm phải chạy đúng setup của bản thật)',
  viTriMoc >= 0 && viTriBat >= 0 && viTriMoc < viTriBat,
  `vị trí cai_moc_paths=${viTriMoc}, if tukiem::bat()=${viTriBat}`);
P('lib.rs đăng ký drag_moc_trang_thai', lib.includes('keotha::drag_moc_trang_thai'));
P('tu-kiem.js hỏi trạng thái móc kéo-thả', js.includes("'drag_moc_trang_thai'"),
  'không hỏi thì `mocKeoTha` trống và phép của check:tukiem:app mất đối tượng đo');
P('tu-kiem.js nộp trường mocKeoTha trong kết quả', /\bmocKeoTha,/.test(js));
P('chay-tu-kiem.mjs có phép «móc kéo-thả ĐÃ CÀI»', chay.includes('móc kéo-thả ĐÃ CÀI'),
  'trạng thái được in ra mà không ai phán thì gate vẫn xanh trên một bản hỏng');

/* ── 5 · NĂM NHÁNH, VÀ HAI TRONG SỐ ĐÓ PHẢI LÀ ĐỐI CHỨNG ÂM ────────────────────────────────
   Một bảng số mà mọi nhánh đều xanh không chứng minh được gì: nó không phân biệt được bản sửa
   với bản chưa sửa. `truoc` (không mồi) và `moc0` (mồi vào số 0 trên file edit list) là hai ca
   ĐÃ ĐO ĐƯỢC là không có khung — chúng phải còn trong danh sách. */
const dsNhanh = [...chay.matchAll(/\{ nhanh: '([^']+)', fixture: '([^']+)', mong: '([^']+)' \}/g)]
  .map((m) => ({ nhanh: m[1], fixture: m[2], mong: m[3] }));
P('chay-tu-kiem.mjs khai đủ 5 nhánh', dsNhanh.length === 5, `đang có ${dsNhanh.length}`);
P('có đối chứng âm `truoc` (mã bản 3.5, không mồi)',
  dsNhanh.some((n) => n.nhanh === 'truoc' && n.mong === 'khong-khung'));
P('có đối chứng âm `moc0-editlist` (cái lỗ SAN_MOI_GIAY sinh ra để vá)',
  dsNhanh.some((n) => n.nhanh.startsWith('moc0') && n.fixture === 'editlist' && n.mong === 'khong-khung'));
P('có nhánh `sau` đo đúng mã đang chạy', dsNhanh.some((n) => n.nhanh === 'sau' && n.mong === 'co-khung-sang'));
P('có nhánh `san-editlist` chứng minh bản vá', dsNhanh.some((n) => n.nhanh.startsWith('san') && n.mong.startsWith('co-khung')));
P('có nhánh `cors` đo chuyện canvas nhiễm qua asset protocol', dsNhanh.some((n) => n.nhanh.includes('cors')));
/* Mỗi tên nhánh phải mang ít nhất một CỜ mà `tu-kiem.js` thật sự hiểu — `CO()` so theo cờ nối
   bằng gạch ngang, nên một tên gõ sai KHÔNG báo lỗi, nó lặng lẽ rơi vào nhánh mặc định `sau`.
   Đó đúng là cái bẫy đã ăn một dòng đối chứng giả ở harness ngày 29/08. */
const CO_HIEU = ['truoc', 'moc0', 'san', 'cors', 'sau', 'editlist'];
for (const n of dsNhanh) {
  P(`nhánh «${n.nhanh}» chỉ gồm cờ mà tu-kiem.js hiểu`,
    n.nhanh.split('-').every((c) => CO_HIEU.includes(c)),
    `cờ lạ sẽ rơi im lặng vào nhánh mặc định — cờ hiểu được: ${CO_HIEU.join(', ')}`);
}

/* ── 6 · GATE NẶNG PHẢI ĐƯỢC MIỄN CÓ SỔ, KHÔNG PHẢI BỊ QUÊN ────────────────────────────────── */
const pkg = JSON.parse(doc(join(APP, 'package.json')));
P('package.json có script check:tukiem:app', !!pkg.scripts['check:tukiem:app']);
P('package.json có script check:tukiem', !!pkg.scripts['check:tukiem']);
P('check:tukiem:app nằm trong MIEN_TRU của check:tatca (cần .app đã build)',
  'check:tukiem:app' in MIEN_TRU,
  'không khai miễn trừ thì check:tatca gọi nó khi chưa có .app và báo đỏ oan');

/* ── 7 · §L-13 — NGƯỜI LÁI BẢN CÀI KHÔNG ĐƯỢC ĐỌC MỘT KẾT QUẢ RỖNG THÀNH «XANH» ──────────────────
   Màn khoá thì WebKit không vẽ và trang đo nộp kết quả RỖNG trông như một lượt xong; bảng không có
   hàng nào thì không có phép nào ĐỎ. Hai hàng rào ở `scripts/tukiem/_manhinh.mjs`, và MỖI
   `scripts/tukiem/chay-*.mjs` có `SKY_SELFTEST` phải dùng cả hai, không ngoại lệ:
     (a) `chanManHinhKhoa(` TRƯỚC lời `spawn(` đầu tiên — hỏi hệ điều hành trước khi dựng app;
     (b) đọc JSON kết quả qua `docKetQua(raJson, …)`, không `readFileSync(raJson` tay — thiếu file,
         file rỗng, `{}`/`[]` hay phần số đo rỗng ⇒ «CHƯA ĐO», thoát ≠ 0. */
const coChanManHinh = (ma) => {
  const i = ma.indexOf('chanManHinhKhoa(');
  const iSpawn = ma.search(/\bspawn(?:Sync)?\(/);
  return ma.includes("from './_manhinh.mjs'") && i > 0 && (iSpawn < 0 || i < iSpawn);
};
const docQuaHangRao = (ma) => /\bdocKetQua\(\s*raJson\b/.test(ma) && !/readFileSync\(\s*raJson\b/.test(ma);
P('đối chứng §L-13 (a): người lái KHÔNG hỏi màn khoá thì bị bắt',
  !coChanManHinh("import { spawn } from 'node:child_process';\nspawn('x');")
    && coChanManHinh("import { chanManHinhKhoa } from './_manhinh.mjs';\nchanManHinhKhoa('x');\nspawn('x');"));
P('đối chứng §L-13 (b): người lái tự `JSON.parse(readFileSync(raJson…))` thì bị bắt',
  !docQuaHangRao("const kq = JSON.parse(readFileSync(raJson, 'utf8'));")
    && !docQuaHangRao("docKetQua(raJson, 'x', (k) => k.bang);\nconst tho = readFileSync(raJson, 'utf8');")
    && docQuaHangRao("const kq = docKetQua(raJson, 'x', (k) => k.bang);"));
{
  const TK = join(APP, 'scripts/tukiem');
  let soNguoiLai = 0;
  for (const ten of readdirSync(TK).filter((t) => /^chay-.*\.mjs$/.test(t)).sort()) {
    const ma = doc(join(TK, ten));
    if (!ma.includes('SKY_SELFTEST')) continue;
    soNguoiLai += 1;
    P(`${ten}: hỏi màn khoá (\`chanManHinhKhoa\`) trước khi spawn bản cài (§L-13 a)`, coChanManHinh(ma),
      "thêm `import { chanManHinhKhoa } from './_manhinh.mjs';` và gọi nó trước mọi spawn");
    P(`${ten}: đọc kết quả qua \`docKetQua(raJson, …)\` (§L-13 b)`, docQuaHangRao(ma),
      'thay `JSON.parse(readFileSync(raJson…))` bằng `docKetQua(raJson, <khoá>, (k) => <phần số đo>, <in chẩn đoán>)`');
  }
  P('tìm thấy người lái bản cài để soát (≥ 15)', soNguoiLai >= 15, `chỉ thấy ${soNguoiLai}`);
}
/* (b) CHẠY THẬT trên file giả — không cần dựng app: mọi dạng «rỗng» phải ném `ChuaDo`, và một kết
   quả có số phải đi qua. Đây là đối chứng đỏ của chính hàng rào (bản người lái cũ `JSON.parse` tay
   cho `{"ok":true}` thoát 0 — đo 23/09 bằng một app giả trên `chay-do-hieusuat.mjs`). */
{
  const { docKetQua, ChuaDo } = await import('./tukiem/_manhinh.mjs');
  const san = mkdtempSync(join(tmpdir(), 'sky-check-tukiem-'));
  try {
    const f = join(san, 'kq.json');
    const thu = (noiDung, laySo = (k) => k.bang) => {
      rmSync(f, { force: true });
      if (noiDung !== null) writeFileSync(f, noiDung);
      try {
        docKetQua(f, 'thu', laySo);
        return 'qua';
      } catch (e) {
        return e instanceof ChuaDo && e.message.startsWith('CHƯA ĐO — thu:') ? 'chua-do' : `lỗi lạ: ${e}`;
      }
    };
    const RONG = [
      ['thiếu file', null], ['file 0 byte', ''], ['chỉ khoảng trắng', ' \n'], ['không phải JSON', '{ok:'],
      ['null', 'null'], ['{}', '{}'], ['[]', '[]'], ['ok mà không bảng', '{"ok":true}'],
      ['bảng rỗng', '{"ok":true,"bang":[]}'], ['trang báo hỏng, không số', '{"ok":false,"loi":"het-gio"}'],
    ];
    for (const [ten, nd] of RONG) {
      const ra = thu(nd);
      P(`docKetQua: «${ten}» ⇒ CHƯA ĐO`, ra === 'chua-do', `nhận ${ra}`);
    }
    P('docKetQua: số đo = 0 (vd. `soSuKien`) ⇒ CHƯA ĐO', thu('{"ok":true,"soSuKien":0}', (k) => k.soSuKien) === 'chua-do');
    P('docKetQua: kết quả CÓ số đo ⇒ đi qua (đối chứng dương)', thu('{"ok":true,"bang":[{"phep":"a"}]}') === 'qua');
    P('docKetQua: trang báo hỏng NHƯNG có số ⇒ đi qua để bảng phán ĐỎ', thu('{"ok":false,"loi":"x","bang":[{"phep":"a","loi":"y"}]}') === 'qua');
  } finally {
    rmSync(san, { recursive: true, force: true });
  }
}

/* ── 8 · §C-45/§C-51 — BÀN ĐO CHẠM MEDIA PHẢI MOUNT DƯỚI StrictMode, HOẶC GHI VÌ SAO KHÔNG ───────
   `main.tsx` wraps `<App>` in `React.StrictMode`, so in the REAL app every ref goes through mount →
   unmount → mount. A bench that mounts `<VideoPlayer>`/`<AudioBed>`/`<video>`/`<audio>` outside
   StrictMode measures a lifecycle the app never runs, and bugs that appear only after a ref is
   detached stay hidden.
   Luật: mọi file dưới `scripts/` và mọi thư mục `tukiem/` của `src/` có `createRoot`/`root.render` VÀ chạm media
   (mã đã bóc chú thích) phải có `StrictMode` trong mã, hoặc một dòng `KHÔNG StrictMode: <lý do>`
   (lý do phải cụ thể — vd. `doPB.tsx` CÂN ms dựng bằng `<Profiler>`, mà StrictMode dev nhân đôi số ấy).
   Không có bảng nợ: mọi bàn đo chạm media đều đã bọc hoặc đã ghi lý do (23/09). */
const bocChuThich = (t) => t.replace(/\/\*[\s\S]*?\*\//g, ' ').split('\n').map((d) => d.replace(/(^|[^:'"`])\/\/.*$/, '$1')).join('\n');
const CHAM_MEDIA = /VideoPlayer|AudioBed|<video|<audio|createElement\(\s*['"](?:video|audio)['"]\s*\)/;
const CO_STRICT = /createElement\(\s*(?:React\d?\.)?StrictMode|<(?:React\.)?StrictMode/;
/** `null` = không phải bàn đo chạm media; `true` = thiếu StrictMode và không ghi lý do. */
function banDoThieuStrict(tho) {
  const ma = bocChuThich(tho);
  if (!/createRoot\(|root\.render\(/.test(ma) || !CHAM_MEDIA.test(ma)) return null;
  return !CO_STRICT.test(ma) && !/KHÔNG StrictMode:/.test(tho);
}
P('đối chứng §C-45: bàn đo mount VideoPlayer không StrictMode thì bị bắt; có StrictMode / có lý do thì tha',
  banDoThieuStrict('const r = createRoot(h); r.render(createElement(VideoPlayer));') === true
    && banDoThieuStrict('const r = createRoot(h); r.render(createElement(React.StrictMode, null, createElement(VideoPlayer)));') === false
    && banDoThieuStrict('// KHÔNG StrictMode: đếm lượt render\nconst r = createRoot(h); r.render(createElement(VideoPlayer));') === false
    && banDoThieuStrict('/* <video> trong lời kể */ const r = createRoot(h); r.render(createElement(Panel));') === null);
{
  const moi = (d, ra = []) => {
    for (const t of readdirSync(d)) {
      if (t === 'node_modules') continue;
      const p = join(d, t);
      const st = lstatSync(p);
      if (st.isSymbolicLink()) continue;
      if (st.isDirectory()) moi(p, ra);
      else if (/\.(tsx?|mjs|js)$/.test(t)) ra.push(p);
    }
    return ra;
  };
  const ds = [...moi(join(APP, 'scripts')), ...moi(join(APP, 'src')).filter((f) => /[\\/]tukiem[\\/]/.test(f))];
  let soBanDo = 0;
  for (const f of ds) {
    const rel = relative(APP, f).split('\\').join('/');
    const thieu = banDoThieuStrict(doc(f));
    if (thieu === null) continue;
    soBanDo += 1;
    P(`${rel}: bàn đo chạm media mount dưới StrictMode (hoặc ghi \`KHÔNG StrictMode: <lý do>\`)`, !thieu,
      'bọc cây trong React.StrictMode như main.tsx, hoặc ghi một dòng lý do cụ thể (vd. bàn CÂN ms dựng bằng <Profiler>)');
  }
  /* Máy quét phải THẤY việc: bộ lọc hỏng (đổi thư mục, regex trượt) thì vòng trên xanh vì không soi gì. */
  P('tìm thấy bàn đo chạm media để soát (≥ 15)', soBanDo >= 15, `chỉ thấy ${soBanDo}`);
}

/* ── 9 · R09 — NGƯỜI LÁI NÓI THẬT NÓ ĐÃ LÁI CÁI GÌ (24/09) ────────────────────────────────────
   Bằng chứng 2.6 ghi `veanh`/`doinguon` «xanh trên bản cài» trong lúc chúng chạy binary debug + vite 5174 dù
   `SKY_APP_PATH` đã đặt; `phat` phán ✗ trên 67 mốc/29 s của một cửa sổ không được kích hoạt; `thumb` đọc
   `parseFloat('100%')` thành 100 px; `keotay` ⑦ đọc «thẻ `<video>` câm» thành lỗi khi đường PCM cầm tiếng. Mỗi hàng
   rào ở `scripts/tukiem/_nguoilai.mjs`; mục này chạy CHÍNH các hàm phán trên dữ liệu dựng tay — kể cả con số hỏng
   thật của 2.6 — và dựng từng người lái trang-dev với một `.app` GIẢ để đòi `⊘ KHÔNG PHẢI BẢN CÀI` mã 4. */
{
  const TK = join(APP, 'scripts/tukiem');
  const NL = await import('./tukiem/_nguoilai.mjs');
  const { spawnSync } = await import('node:child_process');

  /* (a) Mọi người lái lấy trang đo từ vite 5174 phải qua `nguoiLaiTrangDev` TRƯỚC `chanManHinhKhoa`/fetch/spawn. */
  const TRANG_DEV = /localhost:5174\/scripts\/tukiem\//;
  const dsDev = readdirSync(TK).filter((t) => /^chay-.*\.mjs$/.test(t) && TRANG_DEV.test(doc(join(TK, t)))).sort();
  P('R09 (a): tìm thấy người lái trang-dev để soát (≥ 5)', dsDev.length >= 5, `chỉ thấy ${dsDev.join(', ')}`);
  for (const ten of dsDev) {
    const ma = doc(join(TK, ten));
    const i = ma.indexOf('nguoiLaiTrangDev(');
    const truocHet = [ma.indexOf('chanManHinhKhoa('), ma.search(/\bfetch\(/), ma.search(/\bspawn(?:Sync)?\(/)].filter((x) => x >= 0);
    P(`${ten}: gọi nguoiLaiTrangDev TRƯỚC chanManHinhKhoa/fetch/spawn (SKY_APP_PATH ⇒ ⊘ KHÔNG PHẢI BẢN CÀI)`,
      ma.includes("from './_nguoilai.mjs'") && i > 0 && truocHet.every((x) => i < x),
      'người lái trang-dev mà lờ SKY_APP_PATH là đọc số DEV thành số bản cài — lỗi bằng chứng 2.6');
    P(`${ten}: in biên nhận (inBienNhan) và nối nhãn người chạy vào dòng tổng kết`, /\binBienNhan\(/.test(ma) && /nhanNguoiChay\(bn\)/.test(ma));
  }

  /* (b) CHẠY THẬT từng người lái trang-dev với một `.app` GIẢ — không vite, không dựng gì: phải thoát mã 4 kèm dấu. */
  const san = mkdtempSync(join(tmpdir(), 'sky-check-nguoilai-'));
  try {
    const gia = join(san, 'Gia SKY.app');
    const binGia = join(gia, 'Contents/MacOS/retouch-engine');
    await import('node:fs').then((fs) => {
      fs.mkdirSync(dirname(binGia), { recursive: true });
      fs.writeFileSync(binGia, '#!/bin/sh\nexit 0\n', { mode: 0o755 });
      fs.writeFileSync(join(gia, 'Contents/Info.plist'), '<plist><dict><key>CFBundleIdentifier</key><string>com.actsone.retouchengine</string>'
        + '<key>CFBundleShortVersionString</key><string>9.9.9</string><key>CFBundleVersion</key><string>9990900</string></dict></plist>');
    });
    const chay = (ten, env) => {
      const r = spawnSync(process.execPath, [join(TK, ten)], { encoding: 'utf8', timeout: 30_000,
        env: { ...process.env, SKY_APP_PATH: '', SKY_DOMAT_BIN: '', ...env } });
      return { ma: r.status, ra: `${r.stdout}${r.stderr}` };
    };
    for (const ten of dsDev) {
      const r = chay(ten, { SKY_APP_PATH: gia });
      P(`${ten}: SKY_APP_PATH=<.app giả> ⇒ thoát ${NL.MA_KHONG_PHAI_BAN_CAI} + «${NL.DAU_KHONG_PHAI_BAN_CAI}» + biên nhận 9.9.9 (không ✓/✗)`,
        r.ma === NL.MA_KHONG_PHAI_BAN_CAI && r.ra.includes(NL.DAU_KHONG_PHAI_BAN_CAI) && r.ra.includes('9.9.9 (build 9990900)')
          && !/^\s*[✓✗] /m.test(r.ra), `mã ${r.ma}: ${r.ra.trim().split('\n').slice(-2).join(' | ').slice(0, 300)}`);
    }
    if (dsDev.includes('chay-do-mat.mjs')) {
      const r = chay('chay-do-mat.mjs', { SKY_DOMAT_BIN: binGia });
      P('chay-do-mat.mjs: SKY_DOMAT_BIN trỏ vào binary của một .app ⇒ cũng ⊘ KHÔNG PHẢI BẢN CÀI mã 4',
        r.ma === NL.MA_KHONG_PHAI_BAN_CAI && r.ra.includes(NL.DAU_KHONG_PHAI_BAN_CAI), `mã ${r.ma}`);
    }

    /* (c) `chonBinary`: SKY_APP_PATH THẮNG biến binary riêng còn sót trong môi trường. */
    const cu = { a: process.env.SKY_APP_PATH, t: process.env.SKY_THUMB_BIN };
    const binDev = join(san, 'retouch-engine-dev');
    writeFileSync(binDev, 'x');
    try {
      process.env.SKY_APP_PATH = gia;
      process.env.SKY_THUMB_BIN = binDev;
      const inGoc = console.log;
      console.log = () => {}; // `chonBinary` in câu «bỏ qua SKY_THUMB_BIN» — đúng việc của nó, không phải của lượt gate này
      let a;
      try { a = NL.chonBinary('thu', { bien: ['SKY_THUMB_BIN'] }); } finally { console.log = inGoc; }
      delete process.env.SKY_APP_PATH;
      const b = NL.chonBinary('thu', { bien: ['SKY_THUMB_BIN'] });
      // `app`/`bin` là ĐƯỜNG THẬT (sân tạm dưới `/var` → `/private/var`, như `/tmp` → `/private/tmp` của LaunchServices).
      P('chonBinary: có SKY_APP_PATH ⇒ binary của .app theo ĐƯỜNG THẬT (loại ban-cai), bỏ SKY_THUMB_BIN; không có ⇒ binary dev (binary-dev)',
        a.bin === realpathSync(binGia) && a.app === realpathSync(gia) && a.loai === 'ban-cai' && b.bin === binDev && b.loai === 'binary-dev',
        JSON.stringify({ a, b }));
    } finally {
      if (cu.a === undefined) delete process.env.SKY_APP_PATH; else process.env.SKY_APP_PATH = cu.a;
      if (cu.t === undefined) delete process.env.SKY_THUMB_BIN; else process.env.SKY_THUMB_BIN = cu.t;
    }
  } finally {
    rmSync(san, { recursive: true, force: true });
  }

  /* (d) `phat`: kích hoạt cửa sổ + đối chứng nhịp TRƯỚC khi phán; trang ghi rAF/ẩn ở MỖI mốc. */
  const phat = doc(join(TK, 'chay-do-phat.mjs'));
  const trangPhat = doc(join(APP, 'src/cut/tukiem/doPhat.tsx'));
  P('chay-do-phat.mjs: kích hoạt cửa sổ (kichHoatCuaSo) và chạy kiemNhip(kq) TRƯỚC phan(kq)',
    /kichHoatCuaSo\(app\)/.test(phat) && phat.indexOf('kiemNhip(kq);') > 0 && phat.indexOf('kiemNhip(kq);') < phat.indexOf('return phan(kq);'));
  P('chay-do-phat.mjs: «không đo được» thoát mã riêng (MA_KHONG_DO_DUOC), không phải 1', /instanceof KhongDoDuoc[\s\S]{0,120}MA_KHONG_DO_DUOC/.test(phat));
  P('doPhat.tsx: mỗi mốc ghi raf · an · focus', /raf: nhipRaf,/.test(trangPhat) && /an: document\.visibilityState === 'hidden'/.test(trangPhat));
  const mocDeu = (n, giay, rafMoiGiay = 60, an = false) => Array.from({ length: n }, (_, i) => {
    const t = Math.round((i * giay * 1000) / (n - 1));
    return { t, raf: Math.round((t / 1000) * rafMoiGiay), an };
  });
  const moc26 = NL.kiemNhipMau(mocDeu(67, 29));
  P(`kiemNhipMau: lượt 2.6 thật (67 mốc/29 s) ⇒ KHÔNG ĐỦ — ${moc26.lyDo}`, !moc26.du && /mốc thưa/.test(moc26.lyDo));
  P('kiemNhipMau: 291 mốc/29 s + rAF 60/s ⇒ đủ (đối chứng dương)', NL.kiemNhipMau(mocDeu(291, 29)).du);
  P('kiemNhipMau: mốc dày mà rAF đứng (cửa sổ bị che) ⇒ KHÔNG ĐỦ', !NL.kiemNhipMau(mocDeu(291, 29, 0)).du);
  P('kiemNhipMau: mốc lúc trang ẨN ⇒ KHÔNG ĐỦ', !NL.kiemNhipMau(mocDeu(291, 29, 60, true)).du);
  P('kiemNhipMau: trang cũ không ghi rAF ⇒ KHÔNG ĐỦ', !NL.kiemNhipMau(mocDeu(291, 29).map(({ t }) => ({ t }))).du);

  /* (e) `thumb`: thước là hộp THẬT, có đối chứng ô dọc. */
  const trangThumb = doc(join(APP, 'src/cut/tukiem/doThumb.tsx'));
  P('doThumb.tsx: đo ô ảnh bằng getBoundingClientRect, không parseFloat(img.style.*)',
    /img\.getBoundingClientRect\(\)/.test(bocChuThich(trangThumb)) && !/parseFloat\(img\.style\./.test(bocChuThich(trangThumb)));
  P('chay-do-thumb.mjs: có đối chứng ô dọc (kiemODoc)', /kiemODoc\(kq\.pha1\)/.test(doc(join(TK, 'chay-do-thumb.mjs'))));
  P('kiemODoc: thước chữ CSS (ô dọc đo ra 1,0) ⇒ ĐỎ', !NL.kiemODoc([{ tiLeNguon: 0.5625, tiLeO: 1 }, { tiLeNguon: 1.778, tiLeO: 1 }]).ok);
  P('kiemODoc: ô dọc 0,562 / nguồn 0,5625 ⇒ xanh (đối chứng dương)', NL.kiemODoc([{ tiLeNguon: 0.5625, tiLeO: 0.562 }, { tiLeNguon: 1.778, tiLeO: 1.777 }]).ok);
  P('kiemODoc: không có ô dọc nào ⇒ ĐỎ (không có đối chứng)', !NL.kiemODoc([{ tiLeNguon: 1.778, tiLeO: 1.777 }]).ok);
  /* `thumb` ④ (25/09): khung có bị XÉN không — số 2.7 thật là đối chứng đỏ. */
  P('chay-do-thumb.mjs: phán xén khung qua kiemXenO', /kiemXenO\(kq\.pha1\)/.test(doc(join(TK, 'chay-do-thumb.mjs'))));
  const o27 = [
    { ten: 'hinh5', giay: 2, tiLeO: 99 / 62, objectFit: 'cover', naturalW: 160, naturalH: 90, tiLeNguon: 1.778 },
    { ten: 'hinh2', giay: 0.5, tiLeO: 24.75 / 62, objectFit: 'cover', naturalW: 90, naturalH: 160, tiLeNguon: 0.5625 },
  ];
  const x27 = NL.kiemXenO(o27);
  P(`kiemXenO: ô 2.7 thật (99×62 · 25×62, cover) ⇒ ĐỎ — ${x27.lyDo}`, !x27.ok && x27.hong.length === 2);
  P('kiemXenO: ô đúng tỉ lệ + contain (110×62 · 35×62) ⇒ xanh (đối chứng dương)', NL.kiemXenO([
    { ten: 'hinh5', giay: 4, tiLeO: 110.22 / 62, objectFit: 'contain', naturalW: 160, naturalH: 90, tiLeNguon: 1.778 },
    { ten: 'hinh2', giay: 1, tiLeO: 34.88 / 62, objectFit: 'contain', naturalW: 90, naturalH: 160, tiLeNguon: 0.5625 },
  ]).ok);
  P('kiemXenO: hộp đúng tỉ lệ mà ảnh GIÃN (fill, ảnh 1:1) ⇒ ĐỎ',
    !NL.kiemXenO([{ ten: 'x', giay: 0, tiLeO: 1.778, objectFit: 'fill', naturalW: 90, naturalH: 90, tiLeNguon: 1 }]).ok);
  P('kiemXenO: contain một ảnh chụp MÉO so nguồn ⇒ ĐỎ',
    !NL.kiemXenO([{ ten: 'x', giay: 0, tiLeO: 1.778, objectFit: 'contain', naturalW: 160, naturalH: 90, tiLeNguon: 0.5625 }]).ok);
  P('kiemXenO: không ô nào giải mã ⇒ ĐỎ (không có gì để phán)',
    !NL.kiemXenO([{ ten: 'x', giay: 0, tiLeO: 1.778, objectFit: 'contain', naturalW: 0, naturalH: 0, tiLeNguon: 1.778 }]).ok);

  /* (f) `keotay` ⑦: chủ tiếng THẬT ở mỗi mẫu. */
  P('doKeoTay.tsx: mỗi mẫu ghi pcmOwns (sourceAudioDiagnostics)', /pcmOwns: d\.state === 'running' && d\.window !== null/.test(doc(join(APP, 'src/cut/tukiem/doKeoTay.tsx'))));
  P('chay-do-keotay.mjs: ⑦ phán qua phanChuTieng', /phanChuTieng\(phaTrenC1, phaTrenC2\)/.test(doc(join(TK, 'chay-do-keotay.mjs'))));
  const pha = (ten, n, m) => ({ ten, mau: Array.from({ length: n }, () => ({ ...m })) });
  const c1 = [pha('cuaSoCu-sau', 14, { videoMuted: true, pcmOwns: false })];
  const pcmCam = NL.phanChuTieng(c1, [pha('cuaSoMoi-sau', 14, { videoMuted: true, pcmOwns: true })]);
  const phepCu = [pha('cuaSoMoi-sau', 14, { videoMuted: true, pcmOwns: true })].every((x) => x.mau.at(-1).videoMuted === false);
  P('phanChuTieng: C2 thẻ câm + PCM cầm tiếng ⇒ xanh (phép cũ «thẻ phải mở» đỏ OAN ở đúng ca này)', pcmCam.phan === 'xanh' && phepCu === false, pcmCam.lyDo);
  P('phanChuTieng: C2 thẻ mở, PCM không ⇒ xanh', NL.phanChuTieng(c1, [pha('cuaSoMoi-sau', 14, { videoMuted: false, pcmOwns: false })]).phan === 'xanh');
  P('phanChuTieng: C2 thẻ câm + PCM không ⇒ ĐỎ «THIẾU tiếng gốc»',
    /THIẾU/.test(NL.phanChuTieng(c1, [pha('cuaSoMoi-sau', 3, { videoMuted: true, pcmOwns: false })]).lyDo));
  P('phanChuTieng: C2 thẻ mở + PCM cầm ⇒ ĐỎ «ĐÔI tiếng gốc»',
    /ĐÔI/.test(NL.phanChuTieng(c1, [pha('cuaSoMoi-sau', 3, { videoMuted: false, pcmOwns: true })]).lyDo));
  P('phanChuTieng: C1 (đã tách) PCM cầm tiếng ⇒ ĐỎ «tiếng gốc lọt ra»',
    NL.phanChuTieng([pha('chungCa-sau', 2, { videoMuted: true, pcmOwns: true })], []).phan === 'do');
  P('phanChuTieng: mẫu không ghi pcmOwns ⇒ «không đo được», không phải ✗',
    NL.phanChuTieng(c1, [pha('cuaSoMoi-sau', 3, { videoMuted: true })]).phan === 'khong-do-duoc');

  /* (g) MỌI người lái bản cài (R09, 24–25/09) chọn binary qua `chonBinary` (SKY_APP_PATH thắng, đường thật) + in biên
     nhận + nhãn người chạy ở dòng tổng kết. Người lái trang vite dev (`doinguon` · `veanh` · `keogian` · `mat` · `nut`)
     đi `nguoiLaiTrangDev` — khối (a); `xemthu-khop` có hợp đồng riêng. Thêm một người lái bản cài ⇒ thêm vào đây. */
  for (const ten of ['chay-do-phat.mjs', 'chay-do-thumb.mjs', 'chay-do-keotay.mjs', 'chay-do-bed.mjs', 'chay-do-dltailai.mjs',
    'chay-do-mmbocuc.mjs', 'chay-do-speedtest.mjs', 'chay-do-tocdo.mjs', 'chay-do-tocdo-ramp.mjs', 'chay-do-wmnen.mjs', 'chay-do-nhip.mjs',
    'chay-do-nguon.mjs', 'chay-do-cove.mjs', 'chay-do-crop.mjs', 'chay-do-fc2.mjs', 'chay-do-matna.mjs',
    'chay-do-hieusuat.mjs', 'chay-do-khoahang.mjs', 'chay-tu-kiem.mjs', 'chay-do-mo4k.mjs', 'chay-do-gopben.mjs', 'chay-do-maugoi.mjs',
    'chay-do-chuai.mjs', 'chay-do-nghiemthu.mjs', 'chay-do-mmgia.mjs', 'chay-do-nghiemthu-fx.mjs']) {
    const ma = doc(join(TK, ten));
    P(`${ten}: chọn binary qua chonBinary + in biên nhận + nhãn người chạy`,
      /chonBinary\(/.test(ma) && /\binBienNhan\(/.test(ma) && /nhanNguoiChay\(bn\)/.test(ma));
  }
}

/* ── 10 · SỞ HỮU TIẾN TRÌNH (25/09) — NGƯỜI LÁI CHẾT KIỂU GÌ CŨNG KHÔNG ĐỂ CON MỒ CÔI ──────────────
   Lượt 05:43 (24→25/09) để lại một app mồ côi 61 phút; chiều 25/09 giết một lượt `check:cut:mo4k:app` lại để `SKY Engine.app`
   sống với PPID 1. Người lái chỉ giết con trong `finally`, mà `finally` không chạy khi chính node bị giết (SIGALRM của
   `alarm` trong `nang.sh`, Ctrl-C, SIGTERM) hay khi nó `process.exit` giữa `try`. Một chủ: `_nguoilai.mjs` (`soHuu`/`giet`).
   Luật trên MỌI `scripts/tukiem/chay-*.mjs` (mã đã bóc chú thích):
     (a) mọi lời sinh KHÔNG đồng bộ (`spawn`/`fork`/`exec`/`execFile`) là `soHuu(spawn(…, { …, detached: true }))` —
         nhóm tiến trình riêng, đăng ký để `exit`/SIGINT/SIGTERM/SIGHUP/SIGALRM giết cả nhóm. `spawnSync` ngoài luật
         (người lái đứng chờ nó xong, chết theo thì nó cũng hết);
     (b) không `.kill(` tay một con nào — `giet(con[, tin])` giết cả NHÓM (con của app/engine đi cùng);
     (c) `soHuu`/`giet` dùng thì phải import từ `./_nguoilai.mjs` (thiếu là ReferenceError ở đúng đường ra hiếm chạy).
   Ngoại lệ ghi ở `NGOAI_LE_SO_HUU` (file + chuỗi trong lời gọi + lý do); dòng ngoại lệ không còn khớp gì là mồ côi ⇒ đỏ.
   KHÔNG BAO GIỜ giết theo tên hay bundle ID: app Boss đang mở có cùng bundle ID. */
{
  const TK = join(APP, 'scripts/tukiem');
  /** Ngoại lệ có lý do — 25/09: không có. Mẫu: `{ file: 'chay-x.mjs', mau: '<chuỗi trong lời gọi>', lyDo: '…' }`. */
  const NGOAI_LE_SO_HUU = [];
  /** Đoạn `(…)` của một lời gọi bắt đầu ở `ma[i] === '('` — bỏ qua chuỗi '…' "…" `…` để ngoặc trong chuỗi không đếm. */
  const doanGoi = (ma, i) => {
    let sau = 0;
    for (let j = i; j < ma.length; j += 1) {
      const c = ma[j];
      if (c === '"' || c === "'" || c === '`') {
        for (j += 1; j < ma.length && ma[j] !== c; j += ma[j] === '\\' ? 2 : 1);
        continue;
      }
      if (c === '(') sau += 1;
      else if (c === ')' && (sau -= 1) === 0) return ma.slice(i, j + 1);
    }
    return ma.slice(i);
  };
  /** Các vi phạm sở hữu của một người lái; `ngoaiLe` = các dòng NGOAI_LE_SO_HUU của file ấy (dòng dùng tới bị đánh dấu). */
  const loiSoHuu = (tho, ngoaiLe = []) => {
    // Chú thích khối thành khoảng trắng GIỮ dòng — số dòng báo lỗi trỏ đúng file.
    const ma = bocChuThich(tho.replace(/\/\*[\s\S]*?\*\//g, (k) => k.replace(/[^\n]/g, ' ')));
    const ra = [];
    const tha = (goi) => {
      const nl = ngoaiLe.find((x) => goi.includes(x.mau));
      if (nl) nl.daDung = true;
      return Boolean(nl);
    };
    for (const m of ma.matchAll(/(?<![\w$.])(spawn|fork|exec|execFile)\(/g)) {
      const goi = `${m[1]}${doanGoi(ma, m.index + m[1].length)}`;
      const dong = ma.slice(0, m.index).split('\n').length;
      if (tha(goi)) continue;
      if (!/soHuu\(\s*$/.test(ma.slice(Math.max(0, m.index - 24), m.index))) ra.push(`dòng ${dong}: \`${m[1]}(\` không bọc \`soHuu(…)\``);
      if (!/\bdetached:\s*true\b/.test(goi)) ra.push(`dòng ${dong}: \`${m[1]}(\` thiếu \`detached: true\` (không có nhóm riêng để giết)`);
    }
    for (const m of ma.matchAll(/([\w$]+)\.kill\(/g)) {
      if (m[1] === 'process' || tha(ma.slice(m.index, ma.indexOf('\n', m.index)))) continue;
      ra.push(`dòng ${ma.slice(0, m.index).split('\n').length}: \`${m[1]}.kill(\` tay — dùng \`giet(${m[1]})\` (giết cả nhóm)`);
    }
    const nhap = /import\s*\{([^}]*)\}\s*from\s*'\.\/_nguoilai\.mjs'/.exec(ma)?.[1].split(',').map((x) => x.trim()) ?? [];
    for (const ten of ['soHuu', 'giet']) {
      if (new RegExp(`\\b${ten}\\(`).test(ma) && !nhap.includes(ten)) ra.push(`dùng \`${ten}(\` mà không import từ './_nguoilai.mjs'`);
    }
    return ra;
  };
  const NHAP = "import { giet, soHuu } from './_nguoilai.mjs';\n";
  P('đối chứng sở hữu: `con = spawn(bin, …)` + `con.kill(\'SIGKILL\')` trong finally (khuôn cũ) thì bị bắt — cả hai chỗ',
    loiSoHuu("import { spawn } from 'node:child_process';\ncon = spawn(bin, [], { env, stdio: ['ignore', 'pipe', 'pipe'] });\n"
      + "try {} finally { if (con && con.exitCode === null) { try { con.kill('SIGKILL'); } catch { /* đã chết */ } } }").length === 3);
  P('đối chứng sở hữu: bọc soHuu mà QUÊN detached thì bị bắt; ngoặc trong chuỗi không đánh lừa',
    loiSoHuu(`${NHAP}con = soHuu(spawn(bin, ['(', ")"], { env }));`).some((x) => /detached/.test(x)));
  P('đối chứng sở hữu: dùng soHuu mà không import thì bị bắt',
    loiSoHuu("con = soHuu(spawn(bin, [], { env, detached: true }));").some((x) => /không import/.test(x)));
  P('đối chứng sở hữu: khuôn đúng (soHuu + detached + giet) · spawnSync · `/x/.exec(` · `process.kill(pid, 0)` ⇒ sạch (đối chứng dương)',
    loiSoHuu(`${NHAP}con = soHuu(spawn(bin, [], {\n  env,\n  detached: true,\n}), 'SIGTERM');\nspawnSync(bin, ['-v']);\n/a/.exec(s);\nprocess.kill(pid, 0);\ngiet(con);`).length === 0);
  P('đối chứng sở hữu: lời sinh CÓ tên trong ngoại lệ ⇒ tha, và dòng ngoại lệ được đánh dấu đã dùng',
    (() => { const nl = [{ mau: 'giuLai', lyDo: 'thử' }]; return loiSoHuu("spawn(giuLai, []);", nl).length === 0 && nl[0].daDung === true; })());
  let soNguoiLai = 0;
  for (const ten of readdirSync(TK).filter((t) => /^chay-.*\.mjs$/.test(t)).sort()) {
    const tho = doc(join(TK, ten));
    const ngoaiLe = NGOAI_LE_SO_HUU.filter((x) => x.file === ten);
    const ds = loiSoHuu(tho, ngoaiLe);
    if (/(?<![\w$.])(spawn|fork|exec|execFile)\(/.test(bocChuThich(tho))) soNguoiLai += 1;
    P(`${ten}: mọi con sinh không đồng bộ qua soHuu + detached, giết qua giet`, ds.length === 0, ds.join(' · '));
  }
  P('tìm thấy người lái sinh con để soát (≥ 25)', soNguoiLai >= 25, `chỉ thấy ${soNguoiLai}`);
  for (const x of NGOAI_LE_SO_HUU) P(`NGOAI_LE_SO_HUU còn khớp: ${x.file} «${x.mau}»`, x.daDung === true, 'dòng ngoại lệ mồ côi — xoá nó');
  /* Người lái Chrome dùng chung: `animation`/`pb-chrome` giết nó bằng SIGTERM để NÓ kịp giết Chrome (nhóm riêng) — thiếu
     `soHuu` ở đó thì SIGTERM giết node ngay, Chrome headless mồ côi. */
  const banCan = doc(join(APP, 'scripts/retouch/chrome/chay-ban-can.mjs'));
  P('chay-ban-can.mjs (con của animation/pb-chrome): Chrome qua soHuu + detached, dọn qua giet',
    /soHuu\(spawn\(CHROME,[\s\S]{0,200}detached: true/.test(banCan) && /giet\(chrome\)/.test(banCan));
}

/* ── 11 · HỒ SƠ TỰ KIỂM DÙNG MỘT LẦN (C2, 26/09) — XOÁ CÁI CỦA MÌNH, KHÔNG ĐỤNG CÁI CHƯA CHỨNG MINH ─────────────────
   607 thư mục `…selftest.p<pid>` (~1 GB) dồn lại vì không người lái nào xoá. `_nguoilai.mjs` nay xoá hồ sơ PID của con
   `soHuu` lúc người lái thoát (xong / huỷ; ✗ thì GIỮ làm bằng chứng) và `donHoSoCu` dọn đống cũ khi CHỦ + NGHỈ chứng minh
   được. Chạy THẬT trong một `HOME` giả: người lái giả sinh một con dựng hồ sơ PID đúng như app, rồi thoát ba kiểu. */
{
  const NL = await import('./tukiem/_nguoilai.mjs');
  const { spawnSync } = await import('node:child_process');
  const fs = await import('node:fs');
  const ID = conf.identifier;
  const san = mkdtempSync(join(tmpdir(), 'sky-check-hoso-'));
  try {
    const AS = join(san, 'Library/Application Support');
    fs.mkdirSync(AS, { recursive: true });
    const chet = () => spawnSync(process.execPath, ['-e', '']).pid; // pid của một con đã gặt ⇒ không còn sống
    const cu = Date.now() / 1000 - 3 * 86400;
    const dung = (ten, muc = { sessions: { 'x.json': '{}' } }, gia = true) => {
      const d = join(AS, ten);
      for (const [m, files] of Object.entries(muc)) {
        fs.mkdirSync(join(d, m), { recursive: true });
        for (const [f, nd] of Object.entries(files)) fs.writeFileSync(join(d, m, f), nd);
      }
      if (gia) for (const p of [...fs.readdirSync(d, { recursive: true }).map((x) => join(d, x)), d]) fs.utimesSync(p, cu, cu);
      return d;
    };
    const tuoi = dung(`${ID}.selftest.p${chet()}`);
    const song = dung(`${ID}.selftest.p${process.pid}`);
    const moi = dung(`${ID}.selftest.p${chet()}`, undefined, false);
    const la = dung(`${ID}.selftest.p${chet()}`, { sessions: {}, 'cua-Boss': { 'a.txt': 'x' } });
    const chung = dung(`${ID}.selftest.gopben-7f3a`);
    const that = dung(ID);
    const conSong = dung(`${ID}.selftest.p${chet()}`, { 'tien-trinh': { '1.json': JSON.stringify({ pid: process.pid }) } });
    const lienKet = join(AS, `${ID}.selftest.p${chet()}`);
    fs.symlinkSync(tuoi, lienKet);
    const xem = NL.donHoSoCu({ thuMuc: AS, xoa: false });
    const lyDo = (d) => xem.giu.find((g) => g.duong === d)?.lyDo ?? '';
    P('hồ sơ (đối chứng dương): PID chết · chỉ thứ app dựng · 3 ngày không sửa ⇒ được xoá', xem.xoa.includes(tuoi), JSON.stringify(xem));
    P('hồ sơ: pid ĐANG SỐNG ⇒ giữ', /đang sống/.test(lyDo(song)), lyDo(song));
    P('hồ sơ: sửa trong 24 h (bằng chứng lượt đỏ / lượt đang chạy) ⇒ giữ', /< 24 h/.test(lyDo(moi)), lyDo(moi));
    P('hồ sơ: có mục app không dựng ⇒ giữ (tên khớp chưa đủ)', /không dựng/.test(lyDo(la)), lyDo(la));
    P('hồ sơ: con trong tien-trinh/ còn sống ⇒ giữ', /tien-trinh/.test(lyDo(conSong)), lyDo(conSong));
    P('hồ sơ: symlink ⇒ giữ, không theo', /không phải thư mục thật/.test(lyDo(lienKet)), lyDo(lienKet));
    P('hồ sơ: hồ sơ CHUNG SKY_SELFTEST_HO_SO ⇒ giữ', /CHUNG/.test(lyDo(chung)), lyDo(chung));
    P('hồ sơ: hồ sơ app THẬT không vào danh sách nào', ![...xem.xoa, ...xem.giu.map((g) => g.duong)].includes(that));
    P('hồ sơ: `xoa: false` chỉ liệt kê', existsSync(tuoi));

    /* Người lái giả: con dựng `…selftest.p<pid của nó>` (đúng tên app dựng) + đụng hồ sơ CHUNG, rồi người lái thoát `kieu`. */
    const nl = new URL('./tukiem/_nguoilai.mjs', import.meta.url).href;
    const CON = `const f = require('node:fs'), p = require('node:path'), [as, id] = process.argv.slice(1);
      f.mkdirSync(p.join(as, id + '.selftest.p' + process.pid, 'sessions'), { recursive: true });
      f.mkdirSync(p.join(as, id + '.selftest.gopben-lai', 'sessions'), { recursive: true });
      setTimeout(() => {}, 30_000);`;
    const lai = (kieu) => {
      const ma = `import { spawn } from 'node:child_process'; import { existsSync } from 'node:fs'; import { join } from 'node:path';
        const { soHuu } = await import(${JSON.stringify(nl)});
        const as = ${JSON.stringify(AS)};
        const con = soHuu(spawn(process.execPath, ['-e', ${JSON.stringify(CON)}, as, ${JSON.stringify(ID)}], { detached: true, stdio: 'ignore' }));
        for (let i = 0; i < 300 && !existsSync(join(as, '${ID}.selftest.p' + con.pid)); i += 1) await new Promise((r) => setTimeout(r, 10));
        console.log('PID=' + con.pid);
        if (${JSON.stringify(kieu)} === 'huy') process.kill(process.pid, 'SIGTERM');
        else process.exit(${JSON.stringify(kieu)} === 'do' ? 1 : 0);
        await new Promise((r) => setTimeout(r, 5000));`;
      const r = spawnSync(process.execPath, ['--input-type=module', '-e', ma], { env: { ...process.env, HOME: san }, encoding: 'utf8', timeout: 20_000 });
      const pid = /PID=(\d+)/.exec(r.stdout)?.[1];
      return { r, pid, duong: join(AS, `${ID}.selftest.p${pid}`) };
    };
    for (const [kieu, maMong, conLai] of [['xong', 0, false], ['huy', 130, false], ['do', 1, true]]) {
      const { r, pid, duong } = lai(kieu);
      P(`người lái thoát «${kieu}» (mã ${maMong}): hồ sơ PID của con ${conLai ? 'GIỮ làm bằng chứng + in đường' : 'đã xoá'}`,
        Boolean(pid) && r.status === maMong && existsSync(duong) === conLai && (!conLai || r.stdout.includes(duong)),
        `mã ${r.status} · pid ${pid} · còn ${existsSync(duong)} · ${r.stdout.trim()} ${r.stderr.trim().slice(0, 300)}`);
    }
    P('người lái thoát: hồ sơ CHUNG (SKY_SELFTEST_HO_SO) sống qua mọi lượt', existsSync(join(AS, `${ID}.selftest.gopben-lai`)));
    P('người lái thoát: đống cũ `donHoSoCu` dọn cái chứng minh được, giữ phần còn lại', !existsSync(tuoi) && existsSync(song) && existsSync(moi) && existsSync(la) && existsSync(that));
  } finally {
    rmSync(san, { recursive: true, force: true });
  }
}

/* ── Kết ───────────────────────────────────────────────────────────────────────────────────── */
if (loi.length) {
  for (const l of loi) console.error(`  ✗ ${l}`);
  console.error(`\ncheck:tukiem — ${so} phép thử · ${loi.length} ✗`);
  process.exit(1);
}
console.log(`✓ check:tukiem — ${so} phép thử · 0 ✗`);
