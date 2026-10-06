#!/usr/bin/env node
/**
 * MỘT CỔNG GỌI HẾT MỌI CỔNG — `npm run check:tatca`
 *
 * VÌ SAO CÓ FILE NÀY. Trước khi có nó, các gate chỉ được gom thành vài cụm rời (`check:anh`,
 * `check:cut`, `check:download`…), không cụm nào là cha của tất cả: một gate sinh ra mà không cụm
 * nào gọi có thể đỏ hàng tuần không ai biết, và cổng dựng bản cài chỉ canh một workspace.
 *
 * CHỐNG MỒ CÔI BẰNG CẤU TRÚC, KHÔNG BẰNG DANH SÁCH TAY. File này ĐỌC `package.json`, lấy MỌI script
 * `check:*`, bỏ cụm gộp (thân lệnh có `npm run`), bỏ các khoá trong `MIEN_TRU`/`TRUNG` (bảng ở
 * `cong-cha-mien-tru.mjs`, một chủ cho cả `check:so` và `check:cum`), rồi chạy phần còn lại — tức
 * MỌI GATE LÁ. Thêm một gate vào package.json là nó tự nằm dưới cổng này. Không chép tay con số
 * nào về các bảng ấy vào chú thích: số dòng miễn trừ và số gate được IN RA mỗi lượt chạy.
 *
 * CON SỐ CUỐI: «n gate · m phép thử · x ✗ · k ⊘».
 *   n = số gate lá trong danh sách.
 *   m = CẬN DƯỚI của số phép thử: con số gate tự khai («93 phép thử», «165 ✓»), không có thì đếm
 *       dấu ✓ nó in. Cận dưới vì nhiều gate gộp hàng trăm phép vào MỘT dòng ✓. Đây là số để so
 *       giữa hai lượt — «hôm nay ít hơn hôm qua» là có gate câm — không phải số để khoe.
 *   x = số gate ĐỎ (mã thoát ≠ 0) — cùng với SO-9 ở cuối lượt, là thứ quyết định mã thoát.
 *   k = số gate BỎ QUA theo hợp đồng `hop-dong-bo-qua.mjs` (thiếu điều kiện tiên quyết vật lý):
 *       không phải xanh, không phải đỏ, không cộng phép, liệt kê tên ở cuối lượt.
 *
 * SỔ MỐC VÀ SO-9. Mỗi lượt TRỌN ghi số vừa đo vào `scripts/moc-cong-cha.json`; luật SO-9 của
 * `check:so` đối chiếu sổ `TRANG-THAI.md` với mốc ấy. Vì thế `check:so` trong vòng lặp chạy với
 * `SKY_SO9_HOAN=1` (bỏ SO-9 — mốc trên đĩa lúc ấy là của lượt TRƯỚC), và SO-9 chạy riêng SAU khi
 * mốc của CHÍNH lượt này đã ghi.
 *
 * CHẠY HẾT RỒI MỚI BÁO, không dừng ở cái đỏ đầu tiên: biết cả ba chỗ hỏng trong một lượt đáng
 * giá hơn tiết kiệm hai phút.
 */
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MIEN_TRU, TRUNG } from './cong-cha-mien-tru.mjs';
import { RE_BO_QUA, RE_BO_QUA_MOT_PHAN } from './hop-dong-bo-qua.mjs';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(readFileSync(join(APP, 'package.json'), 'utf8'));

/** Chính nó — phải trừ ra, không thì cổng gọi lại cổng vô tận. */
const TU_MINH = 'check:tatca';

/** Thân lệnh có `npm run` ⇒ đây là CỤM GỘP, không phải gate lá: bỏ qua, chạy các lá của nó. */
const laCumGop = (cmd) => /\bnpm run\b/.test(cmd);

const tenGate = Object.keys(pkg.scripts)
  .filter((t) => t.startsWith('check:'))
  .filter((t) => t !== TU_MINH)
  .filter((t) => !laCumGop(pkg.scripts[t]))
  .filter((t) => !(t in MIEN_TRU))
  .filter((t) => !(t in TRUNG));

/*
 * `typecheck` không mang tiền tố check: nhưng nó LÀ gate (cả check:cut lẫn check:download đều mở
 * đầu bằng nó). Đưa lên đầu hàng vì nó đỏ là mọi gate sau đều vô nghĩa — người đọc log thấy ngay
 * dòng đầu tiên thay vì lội bốn phút.
 */
const DANH_SACH = ['typecheck', ...tenGate];

const bo = (s) => s.replace(/\u001b\[[0-9;]*m/g, ''); // bỏ mã màu để regex không trượt
/** Cả dòng «⊘ BỎ QUA — lý do» để in lại ở cuối lượt. */
const RE_BO_QUA_DONG = /^⊘ BỎ QUA —.*$/m;

/**
 * Xem chú thích đầu file, mục «m».
 *
 * `[ \t]*` CHỨ KHÔNG PHẢI `\s*` — và đây là một cái bẫy đã sập thật lúc dựng cổng này (23/08):
 * `\s` ăn cả XUỐNG DÒNG, nên "…tổng 66 666 666 byte\n  ✓ xong" khớp thành «66666666 ✓» và
 * check:retouch báo 66 666 666 666 666 phép. Con số vô lý thì còn nhận ra được; con số hơi sai
 * thì không. Dấu tự khai phải nằm CÙNG MỘT DÒNG với con số của nó.
 */
/* Gate có tự khai ĐÚNG MỘT con số «N phép» không? Nhiều gate in vài con số (tổng đầu bài, số
   phép của một khối con, số mẫu đã so…), và `demPhep` lấy con LỚN NHẤT để cộng vào tổng cổng cha.
   Con số ấy KHÁC con số mà sổ tài liệu chép — sổ chép con số ĐẦU BÀI. Ví dụ `check:cut:daykeo`
   in 18 (đầu bài) · 482 · 826; cổng cha cộng 826, sổ ghi 18, và cả hai đều đúng theo nghĩa của
   mình. Luật SO-9 của `check:so` vì thế CHỈ được so ở những gate khai đúng một con số. */
function motConSo(out) {
  // Bỏ số 0: «0 phép trượt» / «0 phép đỏ» là câu về CÁI ĐỎ, không bao giờ là con số đầu bài.
  const con = new Set(
    [...bo(out).matchAll(/(\d+)[ \t]*phép/gi)].map((m) => Number(m[1])).filter((n) => n > 0),
  );
  return con.size === 1;
}

function demPhep(out, xanh) {
  const s = bo(out);
  const tuKhai = [...s.matchAll(/(\d+)[ \t]*phép/gi)].map((m) => Number(m[1]));
  if (tuKhai.length > 0) return Math.max(...tuKhai);
  const dauTich = [...s.matchAll(/(\d+)[ \t]*✓/g)].map((m) => Number(m[1]));
  if (dauTich.length > 0) return Math.max(...dauTich);
  const dong = s.split('\n').filter((l) => l.includes('✓')).length;
  // Gate xanh mà không in dấu nào (tsc im lặng khi sạch) vẫn là một phép đã qua.
  return dong > 0 ? dong : xanh ? 1 : 0;
}

/** Dòng ✓ cuối cùng — biên lai một dòng của gate xanh, thay cho việc đổ cả trang log. */
function bienLai(out) {
  const dong = bo(out)
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.includes('✓') && l.length > 2);
  return dong.length > 0 ? dong[dong.length - 1] : '(im lặng — tsc sạch thì không in gì)';
}

const giay = (ms) => (ms / 1000).toFixed(1).replace('.', ',') + ' s';

console.log(`▸ check:tatca — ${DANH_SACH.length} gate lá, chạy tuần tự, chạy hết rồi mới báo.\n`);

const ketQua = [];
const batDau = Date.now();

for (const [i, ten] of DANH_SACH.entries()) {
  const nhan = `[${String(i + 1).padStart(2)}/${DANH_SACH.length}] ${ten}`;
  process.stdout.write(`${nhan.padEnd(34)} … `);
  const t = Date.now();
  const r = spawnSync('npm', ['run', '--silent', ten], {
    cwd: APP,
    encoding: 'utf8',
    // SO-9 hoãn tới sau khi sổ mốc của lượt này được ghi — xem chú thích đầu file.
    env: { ...process.env, SKY_SO9_HOAN: '1' },
    // Gộp stderr vào stdout: gate đỏ hay in lý do ra stderr, tách hai luồng là log lộn xộn.
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const ms = Date.now() - t;
  const out = `${r.stdout ?? ''}${r.stderr ?? ''}`;
  const xanh = r.status === 0;
  const laBoQua = xanh && RE_BO_QUA.test(bo(out));
  const phep = laBoQua ? 0 : demPhep(out, xanh);
  const motPhan = [...bo(out).matchAll(RE_BO_QUA_MOT_PHAN)].map((m) => m[0]);
  ketQua.push({ ten, xanh, boQua: laBoQua, phep, ms, out, motPhan, motCon: motConSo(out) });
  console.log(
    laBoQua
      ? `⊘ BỎ QUA · ${giay(ms)}   ${bo(out).match(RE_BO_QUA_DONG)?.[0].slice(0, 80) ?? ''}`
      : xanh
        ? `✓ ${String(phep).padStart(4)} phép · ${giay(ms).padStart(7)}   ${bienLai(out).slice(0, 72)}`
        : `✗ ĐỎ (mã ${r.status}) · ${giay(ms)}`,
  );
}

const do_ = ketQua.filter((k) => !k.xanh);
const boQua = ketQua.filter((k) => k.boQua);

// Gate đỏ: đổ NGUYÊN VĂN output của nó ở cuối, sau khi mọi gate đã chạy — người sửa cần chi tiết,
// và cần nó nằm ở chỗ dễ tìm (cuối log) chứ không lẫn giữa bốn phút biên lai xanh.
for (const k of do_) {
  console.log(`\n${'─'.repeat(78)}\n✗ ${k.ten} — nguyên văn:\n`);
  console.log(k.out.trimEnd());
}

const tongPhep = ketQua.reduce((a, k) => a + k.phep, 0);
const tongMs = Date.now() - batDau;

/* ── SỔ MỐC — con số trong tài liệu có một CHỦ SỞ HỮU máy đọc được ───────────────────────────
   Mỗi lượt chạy ĐẦY ĐỦ ghi lại chính con số nó vừa đo. `check:so` luật SO-9 đối chiếu
   `TRANG-THAI.md` với file này, và `npm run so:vasua` chép số vào sổ — không ai gõ tay.
   Chỉ ghi khi chạy TRỌN danh sách: một lượt lọc bớt gate sẽ sinh ra một sổ mốc nói dối.
   Gate BỎ QUA không vào `moiGate`: nó không đo gì, và SO-9 bỏ qua gate vắng mặt trong mốc. */
let ghiMoc = false;
try {
  const soMoc = {
    luc: new Date().toISOString(),
    gate: DANH_SACH.length,
    phep: tongPhep,
    do: do_.length,
    boQua: boQua.map((k) => k.ten),
    giay: Number((tongMs / 1000).toFixed(1)),
    moiGate: Object.fromEntries(ketQua.filter((k) => !k.boQua).map((k) => [k.ten, k.phep])),
    /* Chỉ những gate KHAI ĐÚNG MỘT con số mới được `check:so` đem đối chiếu với sổ — xem
       `motConSo`. Thiếu trường này (sổ mốc của lượt chạy cũ) thì SO-9 chỉ canh mốc cổng cha. */
    motCon: ketQua.filter((k) => k.motCon && !k.boQua).map((k) => k.ten),
  };
  writeFileSync(join(APP, 'scripts', 'moc-cong-cha.json'), `${JSON.stringify(soMoc, null, 1)}\n`);
  ghiMoc = true;
} catch (e) {
  // Không ghi được sổ mốc KHÔNG được làm đỏ một lượt gate đã xanh: nó là ghi chép, không phải phép thử.
  console.log(`  ↳ (không ghi được sổ mốc: ${e.message})`);
}

/* SO-9 chạy SAU khi mốc của chính lượt này đã nằm trên đĩa — nếu chạy trong vòng lặp, nó so sổ
   với mốc của lượt TRƯỚC (có khi đỏ, có khi của phiên khác). Đỏ ở đây là đỏ của cả cổng. */
let so9 = null;
if (ghiMoc) {
  const r = spawnSync('node', [join(APP, 'scripts', 'check-so.mjs'), '--chi-so9'], {
    cwd: APP,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  so9 = { xanh: r.status === 0, out: `${r.stdout ?? ''}${r.stderr ?? ''}` };
  if (!so9.xanh) {
    console.log(`\n${'─'.repeat(78)}\n✗ check:so SO-9 (sổ ↔ mốc vừa ghi) — nguyên văn:\n`);
    console.log(so9.out.trimEnd());
  }
}

console.log(`\n${'═'.repeat(78)}`);
const doHet = do_.length + (so9 && !so9.xanh ? 1 : 0);
console.log(
  `${doHet === 0 ? '✓ TẤT CẢ XANH' : '✗ CÓ GATE ĐỎ'} — ` +
    `${DANH_SACH.length} gate · ${tongPhep} phép thử · ${do_.length} ✗ · ${boQua.length} ⊘   (${giay(tongMs)})`,
);
if (do_.length > 0) console.log(`  Đỏ: ${do_.map((k) => k.ten).join(' · ')}`);
if (so9) console.log(`  ${so9.xanh ? '✓' : '✗'} SO-9: sổ TRANG-THAI ↔ mốc vừa ghi${so9.xanh ? '' : ' — chạy `npm run so:vasua` (chỉ khi lượt này xanh)'}`);
if (ghiMoc) console.log('  ↳ đã ghi `scripts/moc-cong-cha.json` — `npm run so:vasua` chép số này vào sổ');
for (const k of boQua) console.log(`  ⊘ bỏ qua: ${k.ten} — ${bo(k.out).match(RE_BO_QUA_DONG)?.[0] ?? ''}`);
for (const k of ketQua) for (const d of k.motPhan) console.log(`  ⊘ ${k.ten}: ${d}`);
for (const [ten, vi] of Object.entries(MIEN_TRU)) {
  console.log(`  ⊘ miễn trừ: ${ten} — ${vi}`);
}

process.exit(doHet === 0 ? 0 : 1);
