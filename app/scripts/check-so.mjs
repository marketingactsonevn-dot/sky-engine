#!/usr/bin/env node
/**
 * `check:so` — the canonical docs (`docs/*.md`) must not contradict the repository.
 *
 * Every fact has one owner; this gate checks the copies and the references.
 *   SO-1  Only TRANG-THAI.md states the current full-suite count («N gates · M tests»). Any other line
 *         carrying such a count needs a version or date anchor and no "current"-type wording (SO-1b:
 *         the same for a bare «N gates»).
 *   SO-2  `docs/nguon-ngoai/` is disposable input: a doc line naming it must describe the folder as
 *         such, never cite it as a source of truth. No symlinks inside docs/.
 *   SO-3  Exactly one handover file (BAN-GIAO*.md).
 *   SO-4  Machine counts written in the docs (`check:*` keys, MIEN_TRU exemptions, `:app` keys) match
 *         the live files; only TRANG-THAI.md may state them as current.
 *   SO-5  Every docs file named inside the docs (`docs/<name>.md`) exists.
 *   SO-6  Registered countable claims (file counts, fingerprint cells, leaf gates) match their command.
 *   SO-7  Every MIEN_TRU key (not run by check:tatca) has an `npm run <key>` line in PHAT-HANH.md.
 *   SO-8  Markdown tables are not broken: every row has the header's cell count.
 *   SO-9  Per-gate and full-suite counts in TRANG-THAI.md / WS-*.md match `moc-cong-cha.json`.
 *   SO-10 The «Last updated» date in the first 12 lines is not older than the file's last commit
 *         (today when the file is dirty); an optional «~N lines» stays within 10 %.
 *   SO-11 A `<!-- muc-luc … -->` block is the generated table of contents of the ##/### headings.
 *   SO-12 Every «WS-….md §N» citation in the docs or in code points at an existing numbered heading.
 *
 * `--mucluc` rebuilds only the TOC blocks, «~N lines» and dates (SO-10/11). `--vasua` (`npm run
 * so:vasua`) also copies counts from `moc-cong-cha.json`; run it only right after your own green
 * `check:tatca`, because that file records the last run even when it failed.
 *
 * Failure messages never contain «<number> phép»: check-tatca.mjs counts a gate's tests as the largest
 * `(\d+)\s*phép` in its output, so a quoted stale count would inflate the suite total.
 *
 * Negative controls: `node scripts/check-so.mjs --phachoi=so1` (so1b, so2 … so12) injects one violation
 * into an in-memory copy of the docs (the disk is untouched) and requires that rule to fail.
 */
import { readdirSync, readFileSync, writeFileSync, lstatSync, existsSync } from 'node:fs';
import { execFileSync, execSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MIEN_TRU } from './cong-cha-mien-tru.mjs';
import { timGit } from './tim-git.mjs';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const KHO = resolve(APP, '..');
const DOCS = join(KHO, 'docs');

const phachoi = (process.argv.find((a) => a.startsWith('--phachoi=')) ?? '').split('=')[1] ?? '';
const vaSua = process.argv.includes('--vasua'); // đếm lại rồi GHI ĐÈ con số vào sổ
/* `--mucluc` (24/09): CHỈ ghi phần vô hại — khối mục lục (SO-11), «~N dòng» và ngày «Cập nhật cuối» (SO-10).
   `--vasua` còn chép số từ `moc-cong-cha.json`, file do lượt `check:tatca` CUỐI ghi kể cả lượt ĐỎ của phiên khác,
   nên `PHAT-HANH.md` chỉ cho chạy nó ngay sau lượt cổng cha xanh của chính mình. Dựng lại mục lục sau khi thêm một
   tiêu đề không được phải đợi cổng cha — nên hai phần tách hai cờ. */
const chiMucLuc = process.argv.includes('--mucluc');
const vaSuaSo = vaSua || chiMucLuc; // cờ của riêng SO-10 và SO-11
/* SO-9 so sổ với `moc-cong-cha.json`, file `check:tatca` ghi SAU vòng gate. Trong vòng ấy cổng cha
   đặt `SKY_SO9_HOAN=1` (mốc trên đĩa lúc đó là của lượt TRƯỚC) rồi gọi lại `--chi-so9` khi mốc của
   chính lượt ấy đã ghi. */
const hoanSo9 = process.env.SKY_SO9_HOAN === '1' && !process.argv.includes('--chi-so9');
const chiSo9 = process.argv.includes('--chi-so9');

/**
 * THAY SỐ, GIỮ KHOẢNG TRẮNG — MỘT chỗ cho mọi lượt `--vasua`. Các khuôn bắt số dạng `(\d[\d\s.]*)`
 * nuốt cả dấu cách sau con số, nên thay thẳng nhóm bắt biến «35 phép» thành «41phép». Lỗi này đã được
 * sửa một lần ở mốc cổng cha (SO-1) bằng một lambda tại chỗ, nhưng ba chỗ thay số còn lại (SO-4 · SO-6 ·
 * SO-9) vẫn chép cách cũ ⇒ lượt `so:vasua` 13/09 đêm để lại 6 chỗ «NNphép» trong hai sổ. Nay cả bốn gọi hàm này.
 */
function thaySo(khop, nhom, moi) {
  return khop.replace(nhom, nhom.replace(/^[\d.\s]*\d/, String(moi)));
}

const do_ = [];
let phep = 0;
const hong = (ma, noi, cau) => do_.push(`${ma} · ${noi} — ${cau}`);
/* File nào cần ghi lại khi chạy `--vasua`. Khai ở ĐÂY, trước mọi luật, vì SO-4 (luật đầu tiên
   biết sửa) đứng trên khối SO-6 nơi nó từng được khai — và `const` thì không được dùng trước khai. */
const suaLai = new Map();

/* ── đọc sổ ─────────────────────────────────────────────────────────────────────────────────── */
const tenFile = readdirSync(DOCS)
  .filter((f) => f.endsWith('.md'))
  .sort();
const so = new Map(tenFile.map((f) => [f, readFileSync(join(DOCS, f), 'utf8').split('\n')]));

/* Nhánh phá hoại tiêm câu vi phạm vào bản sao trong bộ nhớ — đĩa không bị đụng. */
const TIEM = {
  so1: ['PHAT-HANH.md', 'Mốc hiện hành của cổng cha: 999 gate · 99 999 phép · 0 ✗ · 1,0 s.'],
  so2: ['PHAT-HANH.md', 'Đặc tả còn hiệu lực ở `docs/nguon-ngoai/specs/ban-goc.md`, đọc ở đó.'],
  so3: null, // xử lý riêng: thêm một tên file bàn giao thứ hai vào danh sách
  so4: ['TRANG-THAI.md', '`package.json` khai **1** khoá `check:*` và có **1** miễn trừ.'],
  // A describing word does not excuse a path into the folder (built by joining so no source line holds the path).
  so2b: ['PHAT-HANH.md', ['Disposable raw material: `docs/nguon-ngoai', '/specs/mau.md`.'].join('')],
  so5: ['PHAT-HANH.md', 'Xem thêm `docs/KHONG-CO-THAT.md` để biết chi tiết.'],
  // A bare name (no docs/ prefix); built by joining so check-anchor's scan of this file does not see a dead name.
  so5b: ['PHAT-HANH.md', ['See `KHONG-CO-THAT', '-B.md` for details.'].join('')],
  so6: ['PHAT-HANH.md', 'Cây mã hiện có 1 file TS/TSX dưới `app/src` (câu này chỉ sống trong bộ nhớ, xem TIEM).'],
  so7: null, // xử lý riêng: bịt một dòng lệnh đang có trong PHAT-HANH để một khoá miễn trừ hoá mồ côi
  so1b: ['BO-CAI-WINDOWS.md', 'Gate cha nay là **56 gate lá**, cứ thế mà tin.'],
  so8: null, // xử lý riêng: cắt bớt ô của một hàng trong bảng dòng thời gian phát hành
  so10: null, // xử lý riêng: lùi ngày «Cập nhật cuối» của một sổ về 01/01/2020 trong bộ nhớ
  so9: null, // xử lý riêng: dựng một sổ mốc GIẢ trong bộ nhớ (xem khối SO-9)
  so11: null, // xử lý riêng: thêm một tiêu đề giả vào TRANG-THAI trong bộ nhớ (xem khối SO-11)
  so12: null, // xử lý riêng: thêm một lời trích WS trỏ mục không có vào TRANG-THAI (xem khối SO-12)
  so13: null, // xử lý riêng: thêm một lời trích «PHAT-HANH.md §99» vào TRANG-THAI (xem khối SO-13)
};
// Where the injected sentence lands: the control must fail at THAT line, not merely somewhere.
let noiTiem = null;
if (TIEM[phachoi]) {
  const [f, cau] = TIEM[phachoi];
  so.get(f).push(cau);
  noiTiem = `${f}:${so.get(f).length}`;
}
if (phachoi === 'so3') tenFile.push('BAN-GIAO-CU.md');
if (phachoi === 'so8') {
  // Drop one cell from the first data row of the first table in BAN-GIAO.md.
  const ds = so.get('BAN-GIAO.md');
  const i = ds.findIndex((d) => /^\|[\s:|-]+\|$/.test(d.trim())) + 1;
  const o = ds[i].split('|');
  ds[i] = o.slice(0, -2).join('|') + '|';
}
if (phachoi === 'so7') {
  const ds = so.get('PHAT-HANH.md');
  for (let i = 0; i < ds.length; i++) ds[i] = ds[i].replace('npm run check:cut:matna:app', 'npm run check:GIA');
}

const moiDong = function* () {
  for (const [f, ds] of so) for (let i = 0; i < ds.length; i++) yield [f, i + 1, ds[i]];
};

/* ── SO-1 · con số cổng cha chỉ có MỘT chủ ──────────────────────────────────────────────────── */
const RE_MOC = /(\d[\d.,\s]*)\s*gates?[^·\n]{0,12}·\s*([\d.,\s]+?)\s*(?:phép|tests?\b|checks?\b)/g;
const TU_HIEN_TAI = [
  'hiện hành', 'HIỆN HÀNH', 'Cập nhật cuối', 'cập nhật cuối', 'hôm nay', 'nay là',
  'current', 'Current', 'CURRENT', 'Last updated', 'last updated', 'today', 'Today',
];
// A version label («1.4»), a day/month date («11/09») or an ISO date («2026-09-11»).
const RE_NEO = /\b\d\.\d(\.\d)?\b|\b[0-3]?\d\/[01]?\d\b|\b\d{4}-\d{2}-\d{2}\b/;
const soSach = (s) => s.replace(/[.,\s]/g, '');

const nguon = [];
for (const [f, d, s] of moiDong()) {
  if (f !== 'TRANG-THAI.md') continue;
  for (const m of s.matchAll(RE_MOC)) nguon.push({ d, gate: soSach(m[1]), phep: soSach(m[2]) });
}
phep++;
if (nguon.length === 0) {
  hong('SO-1', 'TRANG-THAI.md', 'không tìm thấy dòng «N gate · M phép» nào — sổ mất chủ sở hữu của con số cổng cha');
} else if (new Set(nguon.map((n) => `${n.gate}/${n.phep}`)).size > 1) {
  hong('SO-1', 'TRANG-THAI.md', `chính file chủ cũng khai ${nguon.length} cặp số khác nhau: ${nguon.map((n) => `dòng ${n.d}: ${n.gate}/${n.phep}`).join(' · ')}`);
}
const chuan = nguon[0] ? `${nguon[0].gate}/${nguon[0].phep}` : null;

for (const [f, d, s] of moiDong()) {
  if (f === 'TRANG-THAI.md') continue;
  for (const m of s.matchAll(RE_MOC)) {
    phep++;
    if (chuan && `${soSach(m[1])}/${soSach(m[2])}` === chuan) continue; // đang đồng ý, không cãi
    const tu = TU_HIEN_TAI.find((t) => s.includes(t));
    if (tu) {
      hong('SO-1', `${f}:${d}`, `khai «${soSach(m[1])} gate · ${soSach(m[2])} phép» kèm chữ «${tu}» — chỉ TRANG-THAI.md được nói con số HIỆN HÀNH (nay là ${chuan?.replace('/', ' gate · ')} phép)`);
    } else if (!RE_NEO.test(s)) {
      hong('SO-1', `${f}:${d}`, `con số cổng cha «${soSach(m[1])} gate · ${soSach(m[2])} phép» không có neo lịch sử — thêm nhãn bản (1.4) hoặc ngày (11/09) ngay trên dòng ấy`);
    }
  }
}

/* SO-1b · khuôn «N gate» TRẦN (không kèm «M phép»). `BO-CAI-WINDOWS.md` khai «check:tatca nay là
   56 gate lá» (mốc 28/08) và «nay 96 gate lá» (29/08) — hai câu tự nhận là HIỆN TẠI, cách nhau 15
   ngày và 119 gate, mà SO-1 không thấy vì nó đòi có chữ «phép» trên cùng dòng. Ở đây chỉ đỏ khi
   dòng có từ chỉ hiện tại: con số gate CŨ có neo ngày là lịch sử hợp lệ, không phải lời nói dối. */
const RE_GATE_TRAN = /(\d[\d.,\s]*)\s*(?:leaf\s+)?gates?(?:\s*lá)?\b/g;
for (const [f, d, s] of moiDong()) {
  if (f === 'TRANG-THAI.md') continue;
  const tu = TU_HIEN_TAI.find((t) => s.includes(t));
  if (!tu) continue;
  for (const m of s.matchAll(RE_GATE_TRAN)) {
    phep++;
    if (chuan && soSach(m[1]) === chuan.split('/')[0]) continue;
    hong('SO-1', `${f}:${d}`, `khai «${soSach(m[1])} gate» kèm chữ «${tu}» — chỉ TRANG-THAI.md được nói con số gate HIỆN HÀNH (nay là ${chuan?.split('/')[0]})`);
  }
}

/* ── SO-2 · luật nguon-ngoai ────────────────────────────────────────────────────────────────── */
const DAU_MO_TA = [
  'nguyên liệu', 'NGUYÊN LIỆU', 'có thể bị xoá', 'bị xoá bất cứ lúc nào', 'xoá bất cứ lúc nào',
  'đừng trỏ', 'KHÔNG BAO GIỜ', 'không được là lời', 'là **sai', 'LUẬT CỨNG', 'Vì sao thành luật',
  'KHÔNG\nphải chỗ để trỏ', 'phải chỗ để trỏ', 'grep -rn "nguon-ngoai"', 'do AI khác',
  'sai luật', 'dùng-rồi-bỏ', 'nằm trong `docs/nguon-ngoai/`',
  'raw material', 'disposable', 'may be deleted', 'can be deleted', 'never cite', 'not a source',
  'must not point', 'input material',
];
// A PATH into the folder («docs/nguon-ngoai/specs/…») is never allowed, even beside a describing word: the files
// there are deleted when Boss decides, and a doc that names one keeps pointing at nothing.
const RE_DUONG_NGOAI = /nguon-ngoai\/[A-Za-z0-9_.-]/;
for (const [f, d, s] of moiDong()) {
  if (!s.includes('nguon-ngoai')) continue;
  phep++;
  if (RE_DUONG_NGOAI.test(s)) {
    hong('SO-2', `${f}:${d}`, 'ghi một ĐƯỜNG DẪN vào trong `nguon-ngoai/` — file ở đó sẽ bị xoá; chép kết luận vào sổ, chỉ được nhắc tên thư mục');
    continue;
  }
  if (DAU_MO_TA.some((t) => s.includes(t))) continue;
  hong('SO-2', `${f}:${d}`, 'nhắc `nguon-ngoai/` như một nguồn sự thật sống — chỉ được MÔ TẢ thư mục ấy (kèm «disposable»/«raw material»/«nguyên liệu»); lịch sử Git không phải nguồn');
}

/* ── SO-3 · một file bàn giao ───────────────────────────────────────────────────────────────── */
phep++;
const banGiao = tenFile.filter((f) => /^BAN-GIAO/.test(f));
if (banGiao.length !== 1) {
  hong('SO-3', 'docs/', `có ${banGiao.length} file bàn giao (${banGiao.join(', ') || 'không có cái nào'}) — luật docs 05/09 đòi ĐÚNG MỘT, nén lịch sử mỗi phiên thay vì đẻ file mới`);
}

/* ── SO-4 · con số máy móc phải khớp máy móc ────────────────────────────────────────────────── */
const pkg = JSON.parse(readFileSync(join(APP, 'package.json'), 'utf8'));
const soKhoaCheck = Object.keys(pkg.scripts).filter((k) => k.startsWith('check')).length;

const khoaMienTru = Object.keys(MIEN_TRU);
const soMienTru = khoaMienTru.length;
const soMienTruApp = khoaMienTru.filter((k) => k.endsWith(':app')).length;

const KHAI = [
  { re: /khai\s+\*\*(\d[\d\s.]*)\*\*\s*khoá\s*`check:\*`/g, that: soKhoaCheck, ten: 'số khoá `check:*` trong package.json' },
  /* Bản đầu viết `\*\*(\d+)\*\*` và TRƯỢT câu «**24 miễn trừ**» — ở đó dấu đậm ôm cả chữ, không
     ôm riêng con số. Đúng con bug SO-4 sinh ra để bắt, mà cổng lại mù. Nới dấu đậm thành tuỳ chọn. */
  { re: /\*?\*?(\d+)\*?\*?\s*miễn trừ/g, that: soMienTru, ten: 'số khoá MIEN_TRU (cong-cha-mien-tru.mjs)' },
  { re: /Miễn trừ\s*—\s*\*?\*?(\d+)\*?\*?\s*khoá/g, that: soMienTru, ten: 'số khoá MIEN_TRU (cong-cha-mien-tru.mjs)' },
  { re: /\*\*(\d+)\*\*\s*khoá đuôi\s*`?:app`?/g, that: soMienTruApp, ten: 'số khoá MIEN_TRU đuôi `:app`' },
  { re: /declares\s+\*\*(\d[\d\s.,]*)\*\*\s*`check:\*`\s*keys/g, that: soKhoaCheck, ten: 'số khoá `check:*` trong package.json' },
  { re: /\*?\*?(\d+)\*?\*?\s*exemptions?\b/g, that: soMienTru, ten: 'số khoá MIEN_TRU (cong-cha-mien-tru.mjs)' },
  { re: /Exemptions\s*—\s*\*?\*?(\d+)\*?\*?\s*keys/g, that: soMienTru, ten: 'số khoá MIEN_TRU (cong-cha-mien-tru.mjs)' },
  { re: /\*\*(\d+)\*\*\s*`?:app`?[- ]suffixed keys/g, that: soMienTruApp, ten: 'số khoá MIEN_TRU đuôi `:app`' },
];
/* Cùng LUẬT MỘT CHỦ như SO-1: `TRANG-THAI.md` khai con số máy móc thì phải ĐÚNG con số máy đếm
   được lúc chạy; mọi file khác được phép chép lại một con số CŨ (sổ DMG, sổ phát hành đầy ắp số
   của các bản trước) miễn là nó không tự nhận là hiện tại. Bản đầu tôi bắt luôn cả số lịch sử và
   nó đỏ ba chỗ oan — «11 miễn trừ» ở mốc bản 2.7 là SỰ THẬT của ngày ấy. */
for (const [f, d, s] of moiDong()) {
  for (const k of KHAI) {
    for (const m of s.matchAll(k.re)) {
      phep++;
      const khai = Number(soSach(m[1]));
      if (khai === k.that) continue;
      if (f === 'TRANG-THAI.md') {
        /* Chủ sở hữu thì SỬA ĐƯỢC bằng máy — cùng nết với SO-6/SO-9, để `so:vasua` là MỘT lệnh
           chữa hết chứ không phải một lệnh chữa hai phần ba rồi bắt người gõ nốt phần ba. */
        if (vaSua) {
          so.get(f)[d - 1] = so.get(f)[d - 1].replace(m[0], thaySo(m[0], m[1], k.that));
          suaLai.set(f, true);
          continue;
        }
        hong('SO-4', `${f}:${d}`, `sổ khai ${khai}, máy đếm ${k.that} — ${k.ten}`);
      } else {
        const tu = TU_HIEN_TAI.find((t) => s.includes(t));
        if (tu) hong('SO-4', `${f}:${d}`, `khai ${khai} (máy đếm ${k.that}) kèm chữ «${tu}» — ${k.ten} chỉ TRANG-THAI.md được nói HIỆN HÀNH`);
      }
    }
  }
}

/* ── SO-5 · every doc name mentioned in the docs exists ────────────────────────────────────────
   A `docs/…` name must be a file in docs/. A bare upper-case name (`TRANG-THAI.md`, `README.md`) must be a docs
   file or a tracked Markdown file anywhere in the repository. There is no history escape: Git keeps three
   sessions, so a deleted doc is simply not cited. */
const RE_TEN_MD = /(?:docs\/)([A-Z][A-Z0-9-]*\.md)/g;
const RE_TEN_TRAN = /(?<![\w./-])([A-Z][A-Z0-9_-]*[A-Z][A-Z0-9_-]*\.md)(?![\w-])/g;
const mdCoThat = new Set(tenFile);
{
  const g = timGit();
  try {
    if (g) for (const p of execFileSync(g, ['ls-files', '--', '*.md'], { cwd: KHO, encoding: 'utf8' }).split('\n')) if (p) mdCoThat.add(p.slice(p.lastIndexOf('/') + 1));
  } catch { /* no git (build yard): only docs/ names count */ }
}
for (const [f, d, s] of moiDong()) {
  for (const m of s.matchAll(RE_TEN_MD)) {
    phep++;
    if (!existsSync(join(DOCS, m[1]))) hong('SO-5', `${f}:${d}`, `trỏ tới \`docs/${m[1]}\` — file ấy không có trên đĩa`);
  }
  for (const m of s.matchAll(RE_TEN_TRAN)) {
    phep++;
    if (!mdCoThat.has(m[1])) hong('SO-5', `${f}:${d}`, `nhắc \`${m[1]}\` — không có file .md nào mang tên ấy trong kho`);
  }
}

/* ── SO-6 · con số ĐẾM ĐƯỢC trong sổ phải khớp lệnh đếm ────────────────────────────────────────
   Sổ có cả tá câu kiểu «469 file TS/TSX», «scripts/ 212 file», «33 file dưới app/src/download/».
   Mỗi con số ấy là một lời hứa về thứ máy đếm được trong một giây — và cả tá đã lệch, có chỗ lệch
   13 file. Ba file WS còn mở đầu bằng «mọi đường dẫn đã kiểm bằng find/ls trong chính lượt viết
   file này», một câu ĐÚNG lúc viết và SAI mãi về sau vì không mang ngày.

   Sổ đăng ký dưới đây là hợp đồng: mỗi mục gắn một KHUÔN CÂU trong sổ với một LỆNH ĐẾM. Thêm một
   câu đếm mới vào sổ thì thêm một mục vào đây — nếu không, con số ấy lại tự do trôi.
   `npm run so:vasua` đếm lại rồi ghi đè con số vào sổ, nên không ai phải cộng nhẩm.
   Khoá ấy CỐ Ý không mang tiền tố `check:` — cổng cha tự nhặt mọi khoá `check:*`, và một lệnh GHI
   ĐÈ SỔ chạy giữa lượt kiểm là thứ không được phép tồn tại. */
const dem = (lenh) => Number(execSync(lenh, { cwd: KHO, encoding: 'utf8' }).trim());
const SO_DANG_KY = [
  { ten: 'file TS/TSX dưới app/src', lenh: "find app/src -type f \\( -name '*.ts' -o -name '*.tsx' \\) | wc -l",
    khuon: /(\d[\d\s.,]*)\s*(?:file TS\/TSX|TS\/TSX files?)/g },
  { ten: 'file dưới app/scripts', lenh: 'find app/scripts -type f | wc -l',
    /* Hai dấu cách trở lên: đây là hàng trong CÂY THƯ MỤC của DOC-TRUOC («scripts/      212 file»).
       Bản đầu tôi viết `[^\n]{0,12}?` và nó vừa trượt hàng ấy (khoảng trắng dài 14) vừa bắt nhầm
       «app/scripts/cut/ (50 file» của một mục khác — một khuôn quá lỏng đếm nhầm hai lần. */
    khuon: /scripts\/\s{2,}(\d[\d\s.,]*)\s*files?\b/g },
  { ten: 'file .rs dưới app/src-tauri', lenh: "find app/src-tauri -name '*.rs' -not -path '*/target/*' | wc -l",
    khuon: /(\d[\d\s.,]*)\s*(?:file Rust|Rust files?)/g },
  { ten: 'file dưới app/src/download', lenh: 'find app/src/download -type f | wc -l',
    khuon: /(\d[\d\s.,]*)\s*files?\*{0,2}\s*(?:dưới|under|in) `?app\/src\/download/g },
  { ten: 'file dưới app/src/minimax', lenh: 'find app/src/minimax -type f | wc -l',
    khuon: /(\d[\d\s.,]*)\s*files?\*{0,2}\s*(?:dưới|under|in) `?app\/src\/minimax/g },
  { ten: 'mục trong app/scripts/cut', lenh: 'ls app/scripts/cut | wc -l',
    khuon: /`?app\/scripts\/cut\/`?\s*\((\d[\d\s.,]*)\s*(?:file|entries|entry)/g },
  /* §K15 — cái bẫy đắt nhất của Fast Cut. MỘT sự thật («con dấu clip có mấy ô») từng sống ở BỐN
     chỗ với BỐN con số: mã 22 · WS-FAST-CUT 21 · BAN-GIAO 20 · chú thích fingerprint.ts 19.
     Chủ sở hữu là `SO_O` trong verify-con-dau.ts; sổ chỉ được chép lại và phải chép đúng. */
  { ten: 'số ô của con dấu clip (SO_O trong verify-con-dau.ts)',
    lenh: "grep -o 'SO_O = [0-9]*' app/scripts/cut/verify-con-dau.ts | grep -o '[0-9]*'",
    khuon: /`?SO_O`?\s*=\s*(\d+)|check:cut:condau[^\n]{0,24}?(\d+)\s*(?:ô|cells?\b)|(\d+)\s*Ô\s*—\s*bảng|(\d+)\s*fingerprint cells?\b/g },
  { ten: 'số file đọc con dấu (SO_FILE_DOC trong verify-con-dau.ts)',
    lenh: "grep -o 'SO_FILE_DOC = [0-9]*' app/scripts/cut/verify-con-dau.ts | grep -o '[0-9]*'",
    khuon: /`?SO_FILE_DOC`?\s*=\s*(\d+)|(\d+)\s*file đọc(?:\s*con dấu)?\b|(\d+)\s*fingerprint[- ]reader files?\b/g },
  /* Leaf count of a bundle copied into the docs. No doc states it today; the entry guards any future copy. The
     owner is the bundle's own `npm run check:` chain in package.json. */
  { ten: 'gate lá trong cụm check:minimax',
    lenh: "node -p \"require('./app/package.json').scripts['check:minimax'].match(/npm run check:/g).length\"",
    khuon: /`?check:minimax`?\s*(?:gom|bundles|runs)\s*\*{0,2}(\d+)\s*(?:gate lá|leaf gates?)/g },
  /* KHÔNG đăng ký «số file .md trong docs»: câu duy nhất mang con số ấy trong sổ là câu QUÁ KHỨ
     («dời khỏi `docs/` để về đúng 10 file luật»), và --vasua viết đè lên nó sẽ biến một câu sử
     đúng thành một câu sai. Con số hiện tại nằm ở SO-3 và ở chính lệnh `ls docs/*.md`. */
];
for (const k of SO_DANG_KY) {
  const that = dem(k.lenh);
  for (const [f, ds] of so) {
    for (let i = 0; i < ds.length; i++) {
      const s = ds[i];
      for (const m of s.matchAll(k.khuon)) {
        phep++;
        const bat = m.slice(1).find((x) => x !== undefined);
        if (bat === undefined) continue;
        if (Number(soSach(bat)) === that) continue;
        if (vaSua) {
          ds[i] = ds[i].replace(m[0], thaySo(m[0], bat, that));
          suaLai.set(f, true);
        } else {
          hong('SO-6', `${f}:${i + 1}`, `sổ khai ${soSach(bat)}, lệnh đếm ra ${that} — ${k.ten} (\`${k.lenh}\`). Chạy \`npm run so:vasua\` để sổ tự đếm lại`);
        }
      }
    }
  }
}

/* ── SO-7 · không gate MỒ CÔI ────────────────────────────────────────────────────────────────
   Một khoá trong `MIEN_TRU` là một gate cổng cha KHÔNG chạy. Nếu không có dòng lệnh nào trong sổ
   phát hành bảo người ta chạy nó, thì nó không được ai chạy — bao giờ. Nó có thể đỏ hàng tuần mà
   không ai biết; đúng câu mà chính đầu `check-tatca.mjs` viết về `check:retouch:lutthumbs`.

   Đo 12/09: 25 khoá miễn trừ, **8 khoá mồ côi** — trong đó có `check:cut:doinguon:app`, cái canh
   con bug 09/09 «kéo 16 nguồn vào rồi bấm phát: đứng 34 217 ms, 4/16 nguồn lên hình, isPlaying
   vẫn true», và có cả `check:cut:fc2:app` vừa sinh tối 11/09.

   Luật: miễn trừ khỏi cổng cha thì phải có LỊCH CHẠY TAY trong `PHAT-HANH.md`. Không có lịch là đỏ. */
{
  // The release docs: the default procedure and, when present, its recovery/setup companion.
  const doc = ['PHAT-HANH', 'PHAT-HANH-SU-CO'].map((x) => `${x}.md`).filter((f) => so.has(f)).map((f) => so.get(f).join('\n')).join('\n');
  const moCoi = khoaMienTru.filter(
    (k) => !new RegExp('npm run ' + k.replace(/:/g, ':') + '(?![a-z:-])').test(doc),
  );
  phep += khoaMienTru.length;
  for (const k of moCoi) {
    hong('SO-7', 'PHAT-HANH.md', `\`${k}\` nằm trong MIEN_TRU (cổng cha KHÔNG chạy nó) mà sổ phát hành không có dòng \`npm run ${k}\` — gate mồ côi, đỏ bao lâu cũng không ai biết. Thêm nó vào §4 hoặc §4.1 kèm câu «chạy khi đợt đụng vào gì»`);
  }
}

/* ── SO-8 · bảng markdown không được GÃY ─────────────────────────────────────────────────────
   Bảng dòng thời gian phát hành của `BAN-GIAO.md` gãy đúng như thế này: một hàng có **4 ô** trên
   bảng **6 cột**, rồi một DÒNG TRỐNG ngay dưới. Trong markdown, dòng trống kết thúc bảng — nên hai
   bản mới nhất (1.3 và 1.4) rơi hẳn ra ngoài: 1.3 thành DÒNG TIÊU ĐỀ của một bảng thứ hai, và
   1.4 — chính dòng mang nhãn «← BẢN ĐANG PHÁT HÀNH» — thành ô dữ liệu duy nhất dưới cái tiêu đề ấy.
   Người đọc thấy một cái bảng và tin nó; cái gãy không kêu tiếng nào. Đây là luật «màn hình không
   được nói dối» áp cho trang giấy.

   Luật: trong một bảng, mọi hàng phải có đúng số ô của hàng tiêu đề. Đếm dấu `|` ngoài mã nháy
   ngược và ngoài ký tự thoát `\|`. */
/* Đếm ô phải BỎ QUA mọi dấu `|` nằm trong mã nháy ngược. Bản đầu tôi bật/tắt một cờ theo từng
   dấu nháy — và nó báo ĐỎ OAN ngay hàng «Tools» của `WS-FAST-CUT.md`, hàng có 13 dấu nháy (số LẺ)
   vì chính dấu nháy là nội dung: `` ` `` viết phím backtick. Cờ lệch pha, dấu `|` cuối hàng bị
   nuốt, gate tố một cái bảng hoàn toàn lành. Một cổng đỏ oan tệ hơn không có cổng — nó dạy người
   ta bỏ qua nó. Markdown đóng mã theo ĐỘ DÀI CHUỖI NHÁY, nên phải đếm theo chuỗi. */
const demO = (dong) => {
  let n = 0;
  let i = 0;
  while (i < dong.length) {
    const c = dong[i];
    if (c === '`') {
      let dai = 0;
      while (dong[i + dai] === '`') dai++;
      // tìm chuỗi nháy ĐÚNG BẰNG độ dài ấy để đóng; không có thì coi như chữ thường
      let j = i + dai;
      let dong_ = -1;
      while (j < dong.length) {
        if (dong[j] === '`') {
          let d2 = 0;
          while (dong[j + d2] === '`') d2++;
          if (d2 === dai) { dong_ = j + d2; break; }
          j += d2;
        } else j++;
      }
      i = dong_ === -1 ? i + dai : dong_;
      continue;
    }
    if (c === '|' && dong[i - 1] !== '\\') n++;
    i++;
  }
  return n;
};
for (const [f, ds] of so) {
  let dauBang = -1;
  let soO = 0;
  for (let i = 0; i < ds.length; i++) {
    const dong = ds[i].trim();
    const laHang = dong.startsWith('|') && dong.endsWith('|');
    if (!laHang) { dauBang = -1; continue; }
    if (dauBang === -1) {           // hàng đầu tiên = tiêu đề
      dauBang = i; soO = demO(ds[i]); continue;
    }
    if (/^\|[\s:|-]+\|$/.test(dong)) continue; // hàng gạch ngang
    phep++;
    const n = demO(ds[i]);
    if (n !== soO) {
      hong('SO-8', `${f}:${i + 1}`, `hàng có ${n - 1} ô, bảng mở ở dòng ${dauBang + 1} có ${soO - 1} cột — bảng GÃY, markdown sẽ hất phần dưới ra ngoài mà không kêu`);
    }
  }
}

/* ── SO-9 · số phép của TỪNG GATE trong sổ phải khớp lượt chạy thật ───────────────────────────
   `TRANG-THAI.md` liệt kê «check:cut:track 39 phép», «check:cut:duongcong 34 phép»… Mỗi con số
   ấy là một bản chép tay và chúng trôi ngay lượt sau: đo 12/09 ra 83 và 69. Người đọc sổ tin con
   số cũ rồi kết luận sai về độ phủ của cổng — và tệ hơn, một gate BỊ THU HẸP (ai đó xoá phép)
   cũng trông y như một gate được mở rộng, vì chẳng có mốc nào để so.

   `check:tatca` nay ghi lại chính con số nó vừa đo vào `scripts/moc-cong-cha.json`. Luật này đối
   chiếu sổ với mốc ấy — và CHỈ ở `TRANG-THAI.md`, đúng luật MỘT CHỦ như SO-1/SO-4: các file khác
   đầy con số của những bản trước, đó là lịch sử chứ không phải lời nói dối.
   `npm run so:vasua` chép số từ mốc vào sổ, nên không ai phải gõ tay.
   Không có file mốc (kho vừa clone, chưa ai chạy cổng cha) ⇒ luật này NGHỈ, không đỏ oan.
   Trong vòng gate của `check:tatca` (`SKY_SO9_HOAN=1`) luật này cũng NGHỈ — cổng cha gọi riêng
   `--chi-so9` sau khi đã ghi mốc của chính lượt ấy. */
{
  const duongMoc = join(APP, 'scripts', 'moc-cong-cha.json');
  /* Nhánh đối chứng dựng một SỔ MỐC GIẢ trong bộ nhớ (đĩa không bị đụng): nó khai `check:cut:track`
     có 1 phép, trong khi sổ ghi con số thật. Nhờ thế luật này tự chứng minh được là mình có mắt
     kể cả trên một kho vừa clone, nơi chưa ai chạy cổng cha lần nào. */
  const mocGia = phachoi === 'so9'
    ? { luc: '1970-01-01T00:00:00.000Z', gate: 1, phep: 1, do: 0, giay: 0, moiGate: { 'check:cut:track': 1 } }
    : null;
  if (mocGia || (!hoanSo9 && existsSync(duongMoc))) {
    const moc = mocGia ?? JSON.parse(readFileSync(duongMoc, 'utf8'));
    /* Only TRANG-THAI.md and the WS-*.md files describe the present, so only their counts must match the last
       full-suite run; counts elsewhere carry a version or date anchor (SO-1). */
    const SO_TRA_CUU = ['TRANG-THAI.md', ...tenFile.filter((f) => f.startsWith('WS-'))];
    const RE_GATE_PHEP = /`(check:[a-z0-9:-]+)`[^|\n]{0,40}?\*{0,2}(\d[\d\s.,]*)\s*(?:phép|tests?\b|checks?\b)/g;
    for (const f of SO_TRA_CUU) {
      const ds = so.get(f);
      if (!ds) continue;
      for (let i = 0; i < ds.length; i++) {
        for (const m of [...ds[i].matchAll(RE_GATE_PHEP)]) {
          const that = moc.moiGate?.[m[1]];
          if (that === undefined) continue; // gate miễn trừ / chưa chạy lượt ấy — không có gì để so
          /* CHỈ SO Ở GATE KHAI ĐÚNG MỘT CON SỐ. Nhiều gate in vài con số «N phép» (tổng đầu bài,
             một khối con, số mẫu đã so); cổng cha cộng con LỚN NHẤT để ra tổng, còn sổ chép con
             ĐẦU BÀI — hai đại lượng khác nhau, và cả hai đều đúng theo nghĩa của mình. Bản đầu
             của luật này so thẳng và đòi sửa `check:cut:daykeo` từ 18 thành 826: một cổng như thế
             không canh sổ, nó làm hỏng sổ. Sổ mốc của lượt chạy CŨ không có trường `motCon` ⇒
             luật này nghỉ hẳn phần từng-gate, chỉ còn canh mốc cổng cha ngay dưới. */
          if (!Array.isArray(moc.motCon) || !moc.motCon.includes(m[1])) continue;
          phep++;
          if (Number(soSach(m[2])) === that) continue;
          if (vaSua) {
            ds[i] = ds[i].replace(m[0], thaySo(m[0], m[2], that));
            suaLai.set(f, true);
          } else {
            hong('SO-9', `${f}:${i + 1}`, `\`${m[1]}\` sổ ghi «${soSach(m[2])}», lượt chạy ${moc.luc?.slice(0, 10)} đo «${that}» — chạy \`npm run so:vasua\``);
          }
        }
      }
    }
    const ds = so.get('TRANG-THAI.md');
    /* Con số ĐẦU BẢNG (gate · phép của cả cổng cha) cũng lấy từ mốc — nó là cái SO-1 bắt mọi
       file khác không được nói, nên chính chủ sở hữu phải nói ĐÚNG. */
    for (let i = 0; i < ds.length; i++) {
      for (const m of [...ds[i].matchAll(RE_MOC)]) {
        phep++;
        if (soSach(m[1]) === String(moc.gate) && soSach(m[2]) === String(moc.phep)) continue;
        if (vaSua) {
          // Giữ khoảng trắng đuôi — xem `thaySo` (bài «175 gate» → «187gate» của chính chỗ này).
          ds[i] = ds[i].replace(m[0], thaySo(thaySo(m[0], m[1], moc.gate), m[2], moc.phep));
          suaLai.set('TRANG-THAI.md', true);
        } else {
          hong('SO-9', `TRANG-THAI.md:${i + 1}`, `mốc cổng cha sổ ghi «${soSach(m[1])} gate / ${soSach(m[2])}», lượt chạy ${moc.luc?.slice(0, 10)} đo «${moc.gate} gate / ${moc.phep}» — chạy \`npm run so:vasua\``);
        }
      }
    }
  }
}

/* ── SO-10 · «Cập nhật cuối» không được cũ hơn lần sửa thật (14/09) ────────────────────────────────
   ĐO 14/09: 12/12 sổ ghi ngày cũ hơn commit cuối chạm chính nó — `BAN-GIAO.md` và `TRANG-THAI.md` khai
   08/09 trong khi sửa tới 14/09; `BAN-GIAO.md` còn khai «~890 dòng» khi dài 1 436. Dòng ngày là một bản
   CHÉP TAY của thứ git biết sẵn, và chín commit sửa sổ đêm 13/09 không commit nào chạm tới nó — cùng
   khuôn «có mấy vật mang sự thật này» mà file này sinh ra để chữa.
   Luật: ngày ở dòng «Cập nhật cuối» (trong 12 dòng đầu) ≥ ngày commit cuối chạm file; file đang sửa dở
   (git thấy bẩn) ⇒ ≥ HÔM NAY. «~N dòng» trên cùng dòng lệch số dòng thật quá 10 % ⇒ đỏ (chỉ con số có
   dấu «~» — con số không dấu ở đó là lịch sử, ví dụ «2 924 → 2 348 dòng» của một lượt lọc).
   `--vasua` ghi ngày HÔM NAY (chính cú ghi làm file bẩn) và số dòng thật. Không có git (sân build) ⇒ nghỉ.
   `git` lấy qua `timGit()`: `git` trần trên máy chưa nhận điều khoản Xcode là vỏ thoát 69, và luật
   này từng lặng lẽ nghỉ ở đó — `--phachoi=so10` trượt chính đối chứng của nó. */
{
  const gitBin = timGit();
  let coGit = gitBin !== null;
  try {
    if (coGit) execFileSync(gitBin, ['rev-parse', '--is-inside-work-tree'], { cwd: KHO, stdio: 'ignore' });
  } catch {
    coGit = false;
  }
  if (coGit) {
    const homNay = new Date();
    const soNgay = (d, m, y) => y * 10000 + m * 100 + d;
    const homNaySo = soNgay(homNay.getDate(), homNay.getMonth() + 1, homNay.getFullYear());
    const vietNgay = (n) => `${String(n % 100).padStart(2, '0')}/${String(Math.floor(n / 100) % 100).padStart(2, '0')}/${Math.floor(n / 10000)}`;
    const vietIso = (n) => `${Math.floor(n / 10000)}-${String(Math.floor(n / 100) % 100).padStart(2, '0')}-${String(n % 100).padStart(2, '0')}`;
    const nhomNghin = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
    // The freshness line: «Last updated: 2026-09-27» (English docs) or «Cập nhật cuối: 27/09/2026».
    const DONG_NGAY = /Cập nhật cuối|Last updated/i;
    const RE_NGAY = /(\d{2})\/(\d{2})\/(\d{4})|(\d{4})-(\d{2})-(\d{2})/;
    if (phachoi === 'so10') {
      const ds = so.get('WS-MINIMAX.md');
      const k = ds.findIndex((d, j) => j < 12 && DONG_NGAY.test(d));
      ds[k] = ds[k].replace(RE_NGAY, (x) => (x.includes('/') ? '01/01/2020' : '2020-01-01'));
    }
    for (const f of tenFile) {
      const ds = so.get(f);
      if (!ds) continue; // tên chỉ sống trong bộ nhớ (đối chứng `so3` thêm một file bàn giao giả)
      phep++;
      const k = ds.findIndex((d, j) => j < 12 && DONG_NGAY.test(d));
      if (k < 0) {
        hong('SO-10', f, 'không có dòng «Last updated» trong 12 dòng đầu — người đọc không biết sổ này tươi tới đâu');
        continue;
      }
      const m = RE_NGAY.exec(ds[k]);
      const khai = !m ? 0 : m[1] ? soNgay(Number(m[1]), Number(m[2]), Number(m[3])) : soNgay(Number(m[6]), Number(m[5]), Number(m[4]));
      const git = (...doi) => execFileSync(gitBin, doi, { cwd: KHO, encoding: 'utf8' }).trim();
      const cuoiCommit = Number(git('log', '-1', '--format=%cd', '--date=format-local:%Y%m%d', '--', `docs/${f}`) || 0);
      const ban = git('status', '--porcelain', '--', `docs/${f}`) !== '';
      const canTu = Math.max(cuoiCommit, ban ? homNaySo : 0);
      if (khai < canTu) {
        if (vaSuaSo) {
          ds[k] = m ? ds[k].replace(m[0], m[1] ? vietNgay(homNaySo) : vietIso(homNaySo)) : ds[k];
          suaLai.set(f, true);
        } else {
          hong('SO-10', `${f}:${k + 1}`, `«Last updated» ghi ${m ? m[0] : '(không có ngày)'} nhưng file ${ban ? 'đang có sửa chưa commit' : `được commit sửa ngày ${vietNgay(cuoiCommit)}`} — chạy \`node scripts/check-so.mjs --mucluc\``);
        }
      }
      phep++;
      const dong = /~(\d[\d ,]*\d|\d)\s*(dòng|lines)/.exec(ds[k]);
      if (dong) {
        const khaiDong = Number(dong[1].replace(/[\s,]/g, ''));
        const that = ds.length - (ds[ds.length - 1] === '' ? 1 : 0);
        if (Math.abs(khaiDong - that) > that * 0.1) {
          if (vaSuaSo) {
            ds[k] = ds[k].replace(dong[0], dong[2] === 'lines' ? `~${that} lines` : `~${nhomNghin(that)} dòng`);
            suaLai.set(f, true);
          } else {
            hong('SO-10', `${f}:${k + 1}`, `khai «~${dong[1]} dòng», file thật dài ${that} dòng (lệch quá 10 %) — chạy \`node scripts/check-so.mjs --mucluc\``);
          }
        }
      }
    }
  }
}

/* ── SO-11 · mục lục đầu sổ phải khớp tiêu đề thật (24/09) ────────────────────────────────────
   Boss 24/09: sổ dài hàng trăm KB, agent mới phải đọc đúng mục chứ không đọc cả file — nên các sổ lớn
   có mục lục ở đầu. Mục lục chép tay là VẬT THỨ HAI mang cùng sự thật với tiêu đề, và sẽ lệch ở lần
   đổi tên mục đầu tiên. Nên nó do MÁY sinh từ tiêu đề `##`/`###`, nằm giữa hai dấu mốc dưới đây;
   `--mucluc` (hoặc `--vasua`) dựng lại, cổng thường chỉ so. Sổ nào không có dấu mốc thì luật này không đụng. */
const MOC_MUC_LUC = '<!-- muc-luc';
const HET_MUC_LUC = '<!-- /muc-luc -->';
function sinhMucLuc(f, ds) {
  const sach = (s) => {
    const t = s.replace(/\*\*|`/g, '').replace(/\s+/g, ' ').trim();
    return t.length > 90 ? `${t.slice(0, 89).trimEnd()}…` : t;
  };
  const muc = [];
  let rao = false;
  let trongKhoi = false;
  for (const d of ds) {
    if (d.startsWith(MOC_MUC_LUC)) { trongKhoi = true; continue; }
    if (d === HET_MUC_LUC) { trongKhoi = false; continue; }
    if (trongKhoi) continue;
    if (/^\s*(```|~~~)/.test(d)) { rao = !rao; continue; }
    if (rao) continue;
    const m = /^(##|###) (.+)$/.exec(d);
    if (m) muc.push(`${m[1] === '##' ? '- ' : '  - '}${sach(m[2])}`);
  }
  return [
    `${MOC_MUC_LUC}: generated from the ## / ### headings — rebuild with \`node app/scripts/check-so.mjs --mucluc\`, do not edit by hand -->`,
    `**Contents** — read the section you need, not the whole file. Line numbers: \`grep -n '^## \\|^### ' docs/${f}\``,
    '',
    ...muc,
    HET_MUC_LUC,
  ];
}
if (phachoi === 'so11') {
  const ds = so.get('TRANG-THAI.md');
  ds.push('', '## 99 · MỤC GIẢ CHỈ SỐNG TRONG BỘ NHỚ');
}
for (const [f, ds] of so) {
  const dau = ds.findIndex((d) => d.startsWith(MOC_MUC_LUC));
  if (dau === -1) continue;
  const het = ds.indexOf(HET_MUC_LUC, dau);
  phep++;
  if (het === -1) { hong('SO-11', `${f}:${dau + 1}`, 'mục lục mở mà không đóng — thiếu dòng «<!-- /muc-luc -->»'); continue; }
  const moi = sinhMucLuc(f, ds);
  if (moi.join('\n') !== ds.slice(dau, het + 1).join('\n')) {
    if (vaSuaSo) {
      ds.splice(dau, het + 1 - dau, ...moi);
      suaLai.set(f, true);
    } else {
      hong('SO-11', `${f}:${dau + 1}`, 'mục lục đầu sổ lệch tiêu đề thật — chạy `node scripts/check-so.mjs --mucluc`, đừng sửa tay');
    }
  }
}

/* ── SO-12 · lời trích «WS-….md §N» phải trỏ tiêu đề có thật (24/09) ─────────────────────────
   Boss 24/09 cho tách Fast Cut và Retouch thành nhóm file (`WS-FAST-CUT*.md`, `WS-RETOUCH*.md`) và
   nén cả bốn workspace; lượt ấy đổi ~200 lời trích «WS-… §N» trong mã và sổ. `check:anchor` chỉ chấm
   neo của `BAY-VA-BAT-BIEN.md` và `LUAT-GIAO-DIEN.md`, nên một mục WS bị đổi số hay dời file sẽ để lại
   lời trích trỏ vào mục không có — gãy câm, đúng lớp lỗi file này sinh ra để chữa. Luật: mỗi lời trích
   gồm tên một file WS (có hoặc không đuôi md) rồi §N, kể cả chuỗi «§N, §M» liền sau, trong sổ và trong mã phải trỏ một
   tiêu đề `##`/`###`/`####` có số ấy trong đúng file ấy. */
{
  const RE_TD = /^#{2,4} (?:§)?([\dA-Z][\w.-]*?)\.? ·/;
  const RE_NEO_WS = /(WS-(?:FAST-CUT|RETOUCH|MINIMAX|DOWNLOAD)(?:-[A-Z]+)?)(?:\.md)?`?\)?\*{0,2}\s{0,2}(?:mục\s|section\s)?§\s?(\d+(?:\.\d+)*|B\d+)((?:\s*(?:,|·|và|and|\/|\+|–|—)\s*§\s?\d+(?:\.\d+)*)*)/g;
  // Ghép chuỗi để chính dòng mã này không khớp khuôn khi SO-12 quét `app/scripts/`.
  if (phachoi === 'so12') so.get('TRANG-THAI.md').push(['Xem `WS-FAST-CUT-XUAT.md` §', '99 (câu này chỉ sống trong bộ nhớ).'].join(''));
  const mucWs = new Map();
  for (const [f, ds] of so) {
    if (!f.startsWith('WS-')) continue;
    const ids = new Set();
    for (const d of ds) { const m = RE_TD.exec(d); if (m) ids.add(m[1]); }
    mucWs.set(f.replace(/\.md$/, ''), ids);
  }
  const soi = (noi, dong) => {
    for (const m of dong.matchAll(RE_NEO_WS)) {
      const ids = mucWs.get(m[1]);
      const cacSo = [m[2], ...[...(m[3] ?? '').matchAll(/§\s?(\d+(?:\.\d+)*)/g)].map((x) => x[1])];
      for (const s of cacSo) {
        phep++;
        if (!ids) { hong('SO-12', noi, `trích \`${m[1]}.md\` §${s} nhưng file ấy không có trong docs/`); continue; }
        if (!ids.has(s)) hong('SO-12', noi, `trích \`${m[1]}.md\` §${s} nhưng file ấy không có tiêu đề mang số ấy — mục đã đổi số hay dời file?`);
      }
    }
  };
  for (const [f, ds] of so) {
    for (let i = 0; i < ds.length; i++) if (ds[i].includes('WS-')) soi(`${f}:${i + 1}`, ds[i]);
  }
  const gitWs = timGit();
  if (gitWs) {
    let dsMa = [];
    try {
      dsMa = execFileSync(gitWs, ['ls-files', '-co', '--exclude-standard', 'app/src', 'app/scripts', 'app/src-tauri/src', 'engine'],
        { cwd: KHO, encoding: 'utf8', maxBuffer: 64 << 20 }).split('\n')
        .filter((f) => /\.(ts|tsx|mjs|js|py|rs|sh)$/.test(f) && !f.includes('engine-payload') && !f.includes('node_modules'));
    } catch { dsMa = []; }
    for (const f of dsMa) {
      let t;
      try { t = readFileSync(join(KHO, f), 'utf8'); } catch { continue; }
      if (!t.includes('WS-')) continue;
      const ds = t.split('\n');
      for (let i = 0; i < ds.length; i++) if (ds[i].includes('WS-')) soi(`${f}:${i + 1}`, ds[i]);
    }
  }
}

/* ── SO-13 · «TRANG-THAI.md §4.11»-style citations of the other numbered docs ───────────────────
   SO-12 covers the WS files and check-anchor covers BAY-VA-BAT-BIEN / LUAT-GIAO-DIEN. The remaining docs with
   numbered sections are cited the same way («PHAT-HANH.md §5-bis», «BAN-GIAO.md §2», «USER-CAN-KIEM-TRA-BANG-TAY.md
   §E»); when a section is removed or renumbered, those citations break silently. Rule: in the docs and in code,
   a citation that names one of these files and is followed by §ID (also «§A, §B» chains) must match a
   `##`/`###`/`####` heading ID of that file, or be the parent of one («§4» when only «§4.1» exists). */
{
  const DOC_SO = ['TRANG-THAI', 'PHAT-HANH-SU-CO', 'PHAT-HANH', 'BAN-GIAO', 'BO-CAI-WINDOWS', 'USER-CAN-KIEM-TRA-BANG-TAY', 'DOC-TRUOC'];
  // «## 4 · Title», «### 4.11 · Title», and the dotted style «## 3. Title» / «### 3.1 Title» of BO-CAI-WINDOWS.
  const RE_TD13 = /^#{2,4} (?:§)?([\dA-Z][\w.-]*?)\.?(?: ·| )/;
  const ID13 = String.raw`(\d+(?:\.\d+)*(?:-bis)?|[A-Z](?:-?\d+)?)(?![\w-])`;
  const RE_NEO13 = new RegExp(String.raw`(${DOC_SO.join('|')})(?:\.md)?\`?\)?\*{0,2}\s{0,2}(?:mục\s|section\s)?§\s?${ID13}((?:\s*(?:,|·|và|and|\/|\+|–|—)\s*§\s?(?:\d+(?:\.\d+)*(?:-bis)?|[A-Z](?:-?\d+)?))*)`, 'g');
  if (phachoi === 'so13') {
    so.get('TRANG-THAI.md').push(['See `PHAT-HANH', '.md` §99 (this sentence lives only in memory).'].join(''));
    noiTiem = `TRANG-THAI.md:${so.get('TRANG-THAI.md').length}`;
  }
  const muc13 = new Map();
  for (const [f, ds] of so) {
    const ten = f.replace(/\.md$/, '');
    if (!DOC_SO.includes(ten)) continue;
    const ids = new Set();
    for (const d of ds) { const m = RE_TD13.exec(d); if (m) ids.add(m[1]); }
    muc13.set(ten, ids);
  }
  const coMuc = (ids, s) => ids.has(s) || [...ids].some((x) => x.startsWith(`${s}.`) || x.startsWith(`${s}-`));
  const soi13 = (noi, dong) => {
    for (const m of dong.matchAll(RE_NEO13)) {
      const ids = muc13.get(m[1]);
      const cacSo = [m[2], ...[...(m[3] ?? '').matchAll(/§\s?(\d+(?:\.\d+)*(?:-bis)?|[A-Z](?:-?\d+)?)/g)].map((x) => x[1])];
      for (const s of cacSo) {
        phep++;
        if (!ids) { hong('SO-13', noi, `trích \`${m[1]}.md\` §${s} nhưng file ấy không có trong docs/`); continue; }
        if (!coMuc(ids, s)) hong('SO-13', noi, `trích \`${m[1]}.md\` §${s} nhưng file ấy không có tiêu đề mang số ấy — mục đã bỏ hay đổi số?`);
      }
    }
  };
  for (const [f, ds] of so) for (let i = 0; i < ds.length; i++) if (DOC_SO.some((t) => ds[i].includes(t))) soi13(`${f}:${i + 1}`, ds[i]);
  const git13 = timGit();
  if (git13) {
    let dsMa = [];
    try {
      dsMa = execFileSync(git13, ['ls-files', '-co', '--exclude-standard', 'app/src', 'app/scripts', 'app/src-tauri/src', 'engine', 'README.md'],
        { cwd: KHO, encoding: 'utf8', maxBuffer: 64 << 20 }).split('\n')
        .filter((f) => /\.(ts|tsx|mjs|js|py|rs|sh|md)$/.test(f) && !f.includes('engine-payload') && !f.includes('node_modules'));
    } catch { dsMa = []; }
    for (const f of dsMa) {
      if (f === 'app/scripts/check-so.mjs' || f === 'app/scripts/check-anchor.mjs') continue; // negative-control samples
      let t;
      try { t = readFileSync(join(KHO, f), 'utf8'); } catch { continue; }
      if (!DOC_SO.some((x) => t.includes(x))) continue;
      const ds = t.split('\n');
      for (let i = 0; i < ds.length; i++) if (DOC_SO.some((x) => ds[i].includes(x))) soi13(`${f}:${i + 1}`, ds[i]);
    }
  }
}

/* ── SO-2b · không symlink vào nguon-ngoai ──────────────────────────────────────────────────── */
phep++;
for (const f of readdirSync(DOCS)) {
  if (lstatSync(join(DOCS, f)).isSymbolicLink()) {
    hong('SO-2', `docs/${f}`, 'là symlink — luật cứng 10/09 cấm symlink trong docs (nhất là trỏ vào nguon-ngoai)');
  }
}

if (vaSuaSo && suaLai.size) {
  for (const f of suaLai.keys()) writeFileSync(join(DOCS, f), so.get(f).join('\n'));
  console.log(`↻ ${vaSua ? '--vasua: đã đếm lại và ghi con số' : '--mucluc: đã dựng lại mục lục / số dòng / ngày'} vào ${suaLai.size} file sổ (${[...suaLai.keys()].join(', ')})`);
}

/* ── kết ────────────────────────────────────────────────────────────────────────────────────── */
if (chiSo9) {
  const do9 = do_.filter((x) => x.startsWith('SO-9'));
  if (do9.length) {
    console.error(`✗ check:so SO-9 — sổ lệch mốc cổng cha ở ${do9.length} chỗ:`);
    for (const x of do9) console.error(`   ${x}`);
    process.exit(1);
  }
  console.log('✓ check:so SO-9 — sổ TRANG-THAI khớp mốc cổng cha trên đĩa');
  process.exit(0);
}
if (phachoi) {
  const maDoi = phachoi.toUpperCase().replace(/^SO(\d+)B?$/, 'SO-$1'); // so1b cũng mang mã SO-1
  const truotDung = do_.some((x) => x.startsWith(maDoi) && (noiTiem === null || x.includes(` ${noiTiem} `)));
  if (!truotDung) {
    console.error(`✗ ĐỐI CHỨNG --phachoi=${phachoi} KHÔNG làm cổng đỏ ở luật ấy — cổng này MÙ với con bug nó sinh ra để canh`);
    console.error(do_.length ? `  (có đỏ chỗ khác: ${do_.join(' | ')})` : '  (không đỏ chỗ nào)');
    process.exit(1);
  }
  console.log(`✓ đối chứng --phachoi=${phachoi}: cổng ĐỎ đúng luật ấy — ${do_.filter((x) => x.startsWith(maDoi) && (noiTiem === null || x.includes(` ${noiTiem} `))).join(' | ')}`);
  process.exit(0);
}

if (do_.length) {
  console.error(`✗ check:so — sổ nói dối ${do_.length} chỗ (${phep} phép):`);
  for (const x of do_) console.error(`   ${x}`);
  console.error('\nMỗi dòng trên là một chỗ người đọc sổ sẽ tin một điều KHÔNG ĐÚNG. Sửa sổ, đừng nới cổng.');
  process.exit(1);
}
console.log(`✓ check:so — ${phep} phép · ${so.size} file sổ: con số cổng cha có đúng MỘT chủ, nguon-ngoai không bị trích làm nguồn, số máy móc khớp máy`);
