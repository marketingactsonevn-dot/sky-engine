#!/usr/bin/env node
/**
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * NGƯỜI LÁI MŨI SỬA-1 · «cú vẽ đầu tốn một giây vì cái gì» (09/09)
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 *
 * Dùng lại fixture của `chay-do-mat.mjs` (/private/tmp/sky-domat) — cùng năm nguồn, cùng khổ, nên
 * số của mũi này so thẳng được với cột «drawImage+getImageData» trong bảng của DO-3.
 *
 * ⚠ CHỈ CHẠY ĐƯỢC KHI `npm run desktop` (vite 5174) ĐANG SỐNG — trang đo do dev server phục vụ. Số đo là số DEV;
 *   có `SKY_APP_PATH` thì người lái trả `⊘ KHÔNG PHẢI BẢN CÀI` (mã 4) chứ không đo (R09, `_nguoilai.mjs`).
 * ⚠ BẪY #44: mở trang này bằng trình duyệt thường thì không có `tu_kiem_cau_hinh` — phải là binary.
 *
 * DÙNG: node app/scripts/tukiem/chay-do-veanh.mjs
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chanManHinhKhoa, docKetQua } from './_manhinh.mjs';
import { giet, inBienNhan, nguoiLaiTrangDev, nhanNguoiChay, soHuu } from './_nguoilai.mjs';

/* R09 (24/09): trang đo này CHỈ vite dev phục vụ — có `SKY_APP_PATH` (hay binary của một `.app`) ⇒ `⊘ KHÔNG PHẢI
   BẢN CÀI` mã 4, không bao giờ ✓/✗ của bản cài. Lượt 2.6 từng đọc số DEV thành số bản cài vì người lái lờ biến ấy. */
const BIN_DEV = nguoiLaiTrangDev('check:cut:veanh:app', { trang: '/scripts/tukiem/do-veanh.html', bien: [] });
/** Biên nhận của lượt chạy (R09) — gán trong `main`, nối vào dòng tổng kết. */
let bn = null;
chanManHinhKhoa('check:cut:veanh:app'); // §L-13: màn khoá thì bản cài nộp kết quả RỖNG — dừng trước khi dựng gì

const APP_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const GIU = process.argv.includes('--giu');
const FFMPEG = join(APP_DIR, 'src-tauri/binaries/ffmpeg-aarch64-apple-darwin');
const SAN = '/private/tmp/sky-domat';
const HAN_GIAY = Number(process.env.SKY_VEANH_TIMEOUT_S || 300);

const NGUON = [
  { nhanh: 'a-4k', w: 3840, h: 2160, giay: 20 },
  { nhanh: 'b-1080', w: 1920, h: 1080, giay: 20 },
  { nhanh: 'c-doc', w: 1080, h: 1920, giay: 20 },
  { nhanh: 'd-720', w: 1280, h: 720, giay: 20 },
  { nhanh: 'e-1080', w: 1920, h: 1080, giay: 20 },
];

function chet(msg) { throw new Error(msg); }

function dungFixture() {
  mkdirSync(SAN, { recursive: true });
  return NGUON.map((n) => {
    const dich = join(SAN, `${n.nhanh}-${n.w}x${n.h}.mp4`);
    if (!existsSync(dich)) {
      const r = spawnSync(FFMPEG, [
        '-y', '-hide_banner', '-loglevel', 'error',
        '-f', 'lavfi', '-i', `testsrc2=s=${n.w}x${n.h}:r=30:d=${n.giay}`,
        '-c:v', 'h264_videotoolbox', '-b:v', n.w >= 3840 ? '24M' : '8M',
        '-pix_fmt', 'yuv420p', '-g', '30', '-movflags', '+faststart',
        '-t', String(n.giay), dich,
      ], { encoding: 'utf8' });
      if (r.status !== 0) chet(`ffmpeg hỏng khi dựng ${n.nhanh}: ${r.stderr || r.error}`);
    }
    return { nhanh: n.nhanh, path: dich, tiLe: n.w / n.h };
  });
}

async function chacVite() {
  const r = await fetch('http://localhost:5174/scripts/tukiem/do-veanh.html').catch(() => null);
  if (!r || !r.ok) chet('vite 5174 không phục vụ /scripts/tukiem/do-veanh.html — cần `npm run desktop`');
}

function tb(a) { return a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0; }

function bang(kq) {
  if (!kq.ok) {
    console.error(JSON.stringify(kq, null, 2).slice(0, 4000));
    chet(`trang đo báo hỏng: ${kq.loi}`);
  }
  const m = kq.moiTruong;
  console.log('\n══ MÔI TRƯỜNG ═════════════════════════════════════════════════════════════════');
  console.log(`  bản ${m.ban} · release=${m.release} · màn ${m.man} · dpr ${m.dpr} · visibility=${m.hien}`);

  console.log('\n══ TỪNG LƯỢT (ms) ═════════════════════════════════════════════════════════════');
  console.log('  cánh tay           nguồn     meta  dữliệu    seek   nhường     VẼ    đọc   rs   vẽ lần 2');
  for (const l of kq.luot) {
    console.log(`  ${l.canhTay.padEnd(18)} ${l.nguon.padEnd(8)} ${String(l.meta).padStart(6)} ${String(l.duLieu).padStart(7)} ${String(l.seek).padStart(6)} ${String(l.nhuong).padStart(8)} ${String(l.ve).padStart(6)} ${String(l.doc).padStart(6)} ${String(l.sanSang).padStart(4)} ${String(l.veLan2).padStart(10)}`);
  }

  const nhom = new Map();
  for (const l of kq.luot) {
    if (!nhom.has(l.canhTay)) nhom.set(l.canhTay, []);
    nhom.get(l.canhTay).push(l);
  }
  console.log('\n══ TRUNG BÌNH THEO CÁNH TAY ═══════════════════════════════════════════════════');
  console.log('  cánh tay              n   dữliệu   nhường    VẼ lần đầu    đọc   vẽ lần 2   TỔNG CHẶN LUỒNG');
  const tong = new Map();
  for (const [ten, ds] of nhom) {
    const dl = tb(ds.map((x) => x.duLieu));
    const nh = tb(ds.map((x) => x.nhuong));
    const ve = tb(ds.map((x) => x.ve));
    const doc = tb(ds.map((x) => x.doc));
    const v2 = tb(ds.map((x) => x.veLan2));
    /* TỔNG CHẶN LUỒNG = nhường + vẽ. Cú chờ `dữ liệu` KHÔNG cộng vào đây và đó là chủ ý: nó là
       một `await` trên sự kiện, luồng chính rảnh trong lúc ấy (rAF vẫn chạy). Cột `dữliệu` in
       riêng để không ai đọc nhầm là nó biến mất. */
    tong.set(ten, nh + ve);
    console.log(`  ${ten.padEnd(20)} ${String(ds.length).padStart(2)} ${dl.toFixed(1).padStart(8)} ${nh.toFixed(1).padStart(8)} ${ve.toFixed(1).padStart(13)} ${doc.toFixed(1).padStart(6)} ${v2.toFixed(1).padStart(10)} ${(nh + ve).toFixed(1).padStart(18)}`);
  }

  /* ── PHÁN ─────────────────────────────────────────────────────────────────────────────── */
  const phep = [];
  const P = (ten, ok, chiTiet = '') => phep.push({ ten, ok, chiTiet });
  const a0 = tong.get('A0-hiennay') ?? 0;
  P(`ĐỐI CHỨNG DƯƠNG — A0 dựng lại được cú đắt (${a0.toFixed(0)} ms)`, a0 > 200,
    'A0 KHÔNG đắt ⇒ máy đo không dựng lại được hiện tượng ⇒ VỨT CẢ LƯỢT, đừng sửa gì');
  const v2 = tb(kq.luot.map((x) => x.veLan2));
  P(`ĐỐI CHỨNG NGƯỢC — cú vẽ THỨ HAI rẻ (${v2.toFixed(1)} ms)`, v2 < 100,
    'cú vẽ thứ hai cũng đắt ⇒ cái đắt không phải «lần đầu» ⇒ kết luận của cả mũi sai');
  for (const [ten, t] of tong) {
    if (ten === 'A0-hiennay') continue;
    const loi = a0 > 0 ? (1 - t / a0) * 100 : 0;
    console.log(`  ⇒ ${ten} so với A0: ${t.toFixed(1)} vs ${a0.toFixed(1)} ms (${loi >= 0 ? '−' : '+'}${Math.abs(loi).toFixed(0)} %)`);
  }

  console.log('\n══ PHÁN ═══════════════════════════════════════════════════════════════════════');
  let do_ = 0;
  for (const x of phep) {
    console.log(`  ${x.ok ? '✓' : '✗'} ${x.ten}${x.ok ? '' : ` — ${x.chiTiet}`}`);
    if (!x.ok) do_ += 1;
  }
  console.log(`\ndo-veanh — ${phep.length} phép · ${do_} ✗${nhanNguoiChay(bn)}`);
  return do_;
}

async function main() {
  await chacVite();
  const bin = BIN_DEV;
  if (!existsSync(bin)) chet(`không thấy binary ${bin}`);
  bn = inBienNhan('check:cut:veanh:app', 'dev-vite', bin);
  const fixtures = dungFixture();
  const raJson = join(SAN, 'ket-qua-veanh.json');
  rmSync(raJson, { force: true });
  let con = null;
  try {
    const env = {
      ...process.env,
      SKY_SELFTEST: '1',
      SKY_SELFTEST_OUT: raJson,
      SKY_SELFTEST_TRANG: '/scripts/tukiem/do-veanh.html',
      SKY_SELFTEST_FIXTURE: JSON.stringify(fixtures),
      SKY_SELFTEST_TIMEOUT_S: String(Math.max(120, HAN_GIAY - 20)),
    };
    console.log(`▸ chạy     /scripts/tukiem/do-veanh.html (hạn ${HAN_GIAY} s)`);
    const log = [];
    con = soHuu(spawn(bin, [], { env, stdio: ['ignore', 'pipe', 'pipe'], detached: true }));
    con.stdout.on('data', (x) => log.push(String(x)));
    con.stderr.on('data', (x) => log.push(String(x)));
    let thoat = null;
    con.on('exit', (code) => { thoat = code; });
    const batDau = Date.now();
    while (Date.now() - batDau < HAN_GIAY * 1000) {
      if (existsSync(raJson) || thoat !== null) break;
      await new Promise((r) => setTimeout(r, 300));
    }
    await new Promise((r) => setTimeout(r, 600));
    return bang(docKetQua(raJson, 'check:cut:veanh:app', (k) => k.luot, () => {
      console.error(log.join('').slice(-4000));
      console.error(`  (chờ tối đa ${HAN_GIAY} s · mã thoát app: ${thoat})`);
    }));
  } finally {
    giet(con);
    if (!GIU) rmSync(raJson, { force: true });
  }
}

main().then((n) => { process.exitCode = n > 0 ? 1 : 0; }).catch((e) => {
  console.error(`\n✗ ${e.message}`);
  process.exitCode = 2;
});
