import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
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
    // Gộp stderr vào stdout: gate đỏ hay in lý do ra stderr, tách hai luồng là log lộn xộn.
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const ms = Date.now() - t;
  const out = `${r.stdout ?? ''}${r.stderr ?? ''}`;
  const xanh = r.status === 0;
  const laBoQua = xanh && RE_BO_QUA.test(bo(out));
  const phep = laBoQua ? 0 : demPhep(out, xanh);
  const motPhan = [...bo(out).matchAll(RE_BO_QUA_MOT_PHAN)].map((m) => m[0]);
  ketQua.push({ ten, xanh, boQua: laBoQua, phep, ms, out, motPhan });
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

console.log(`\n${'═'.repeat(78)}`);
const doHet = do_.length;
console.log(
  `${doHet === 0 ? '✓ TẤT CẢ XANH' : '✗ CÓ GATE ĐỎ'} — ` +
    `${DANH_SACH.length} gate · ${tongPhep} phép thử · ${do_.length} ✗ · ${boQua.length} ⊘   (${giay(tongMs)})`,
);
if (do_.length > 0) console.log(`  Đỏ: ${do_.map((k) => k.ten).join(' · ')}`);
for (const k of boQua) console.log(`  ⊘ bỏ qua: ${k.ten} — ${bo(k.out).match(RE_BO_QUA_DONG)?.[0] ?? ''}`);
for (const k of ketQua) for (const d of k.motPhan) console.log(`  ⊘ ${k.ten}: ${d}`);
for (const [ten, vi] of Object.entries(MIEN_TRU)) {
  console.log(`  ⊘ miễn trừ: ${ten} — ${vi}`);
}

process.exit(doHet === 0 ? 0 : 1);
