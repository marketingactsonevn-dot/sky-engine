#!/usr/bin/env node
/**
 * NGƯỜI LÁI MŨI DO-3b — giá của một cú ĐỔI NGUỒN, và ba cách xếp việc.
 * Dùng lại fixture của `chay-do-mat.mjs` (dựng sẵn ở /private/tmp/sky-domat).
 * ⚠ Cần `npm run desktop` (vite 5174) đang chạy. Số đo là số DEV (binary debug + trang vite) — có `SKY_APP_PATH` thì
 *   người lái trả `⊘ KHÔNG PHẢI BẢN CÀI` (mã 4) chứ không đo (R09, `_nguoilai.mjs`).
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chanManHinhKhoa, docKetQua } from './_manhinh.mjs';
import { giet, inBienNhan, nguoiLaiTrangDev, nhanNguoiChay, soHuu } from './_nguoilai.mjs';

/* R09 (24/09): trang đo này CHỈ vite dev phục vụ — có `SKY_APP_PATH` (hay binary của một `.app`) ⇒ `⊘ KHÔNG PHẢI
   BẢN CÀI` mã 4, không bao giờ ✓/✗ của bản cài. Lượt 2.6 từng đọc số DEV thành số bản cài vì người lái lờ biến ấy. */
const BIN_DEV = nguoiLaiTrangDev('check:cut:doinguon:app', { trang: '/scripts/tukiem/do-doi-nguon.html', bien: ['SKY_DN_BIN'] });
/** Biên nhận của lượt chạy (R09) — gán trong `main`, nối vào dòng tổng kết. */
let bn = null;
chanManHinhKhoa('check:cut:doinguon:app'); // §L-13: màn khoá thì bản cài nộp kết quả RỖNG — dừng trước khi dựng gì

const APP_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const FFMPEG = join(APP_DIR, 'src-tauri/binaries/ffmpeg-aarch64-apple-darwin');
const SAN = '/private/tmp/sky-domat';
const HAN_GIAY = Number(process.env.SKY_DN_TIMEOUT_S || 300);

const NGUON = [
  { nhanh: 'a-4k', w: 3840, h: 2160, giay: 20 },
  { nhanh: 'b-1080', w: 1920, h: 1080, giay: 20 },
  { nhanh: 'c-doc', w: 1080, h: 1920, giay: 20 },
  { nhanh: 'd-720', w: 1280, h: 720, giay: 20 },
  { nhanh: 'e-1080', w: 1920, h: 1080, giay: 20 },
];

function chet(m) { throw new Error(m); }

function fixture() {
  mkdirSync(SAN, { recursive: true });
  return NGUON.map((n) => {
    const dich = join(SAN, `${n.nhanh}-${n.w}x${n.h}.mp4`);
    if (!existsSync(dich)) {
      const r = spawnSync(FFMPEG, ['-y', '-hide_banner', '-loglevel', 'error',
        '-f', 'lavfi', '-i', `testsrc2=s=${n.w}x${n.h}:r=30:d=${n.giay}`,
        '-c:v', 'h264_videotoolbox', '-b:v', n.w >= 3840 ? '24M' : '8M',
        '-pix_fmt', 'yuv420p', '-g', '30', '-movflags', '+faststart',
        '-t', String(n.giay), dich], { encoding: 'utf8' });
      if (r.status !== 0) chet(`ffmpeg hỏng ${n.nhanh}: ${r.stderr}`);
    }
    return { nhanh: n.nhanh, path: dich, tiLe: n.w / n.h };
  });
}

async function main() {
  const r = await fetch('http://localhost:5174/scripts/tukiem/do-doi-nguon.html').catch(() => null);
  if (!r || !r.ok) chet('vite 5174 không phục vụ trang đo — `npm run desktop` phải đang chạy');
  const bin = BIN_DEV;
  if (!existsSync(bin)) chet(`không thấy binary ${bin}`);
  bn = inBienNhan('check:cut:doinguon:app', 'dev-vite', bin);
  const fx = fixture();
  const raJson = join(SAN, 'ket-qua-dn.json');
  rmSync(raJson, { force: true });
  let con = null;
  try {
    con = soHuu(spawn(bin, [], {
      env: {
        ...process.env,
        SKY_SELFTEST: '1',
        SKY_SELFTEST_OUT: raJson,
        SKY_SELFTEST_TRANG: '/scripts/tukiem/do-doi-nguon.html',
        SKY_SELFTEST_FIXTURE: JSON.stringify(fx),
        SKY_SELFTEST_TIMEOUT_S: String(Math.max(120, HAN_GIAY - 20)),
      },
      stdio: ['ignore', 'pipe', 'pipe'],
      detached: true,
    }));
    const log = [];
    con.stdout.on('data', (x) => log.push(String(x)));
    con.stderr.on('data', (x) => log.push(String(x)));
    let thoat = null;
    con.on('exit', (code) => { thoat = code; });
    const t0 = Date.now();
    while (Date.now() - t0 < HAN_GIAY * 1000) {
      if (existsSync(raJson) || thoat !== null) break;
      await new Promise((res) => setTimeout(res, 300));
    }
    await new Promise((res) => setTimeout(res, 600));
    const kq = docKetQua(raJson, 'check:cut:doinguon:app', (k) => k.lat, () => {
      console.error(log.join('').slice(-3000));
      console.error(`  (chờ tối đa ${HAN_GIAY} s · mã thoát app: ${thoat})`);
    });
    if (!kq.ok) chet(`trang đo hỏng: ${kq.loi}`);

    console.log('\n══ NGƯỠNG NHƯỜNG NHỊP — vẽ SAU `seeked` bao lâu thì hết đứng (ms) ══════════');
    console.log('  nhường  nguồn     meta   seek1   VẼ1     ĐỌC1    seek2  vẽ2   đọc2  dọn');
    for (const l of kq.lat) {
      const nh = l.bienThe.replace('nhuong-', '').padEnd(7);
      console.log(`  ${nh} ${l.nhanh.padEnd(9)} ${String(l.meta).padEnd(6)} ${String(l.seek1).padEnd(7)} ${String(l.ve1).padEnd(7)} ${String(l.doc1).padEnd(7)} ${String(l.seek2).padEnd(6)} ${String(l.ve2).padEnd(5)} ${String(l.doc2).padEnd(5)} ${l.don}`);
    }
    const nhomNhuong = new Map();
    for (const l of kq.lat) {
      const k = Number(l.bienThe.replace('nhuong-', ''));
      if (!nhomNhuong.has(k)) nhomNhuong.set(k, []);
      nhomNhuong.get(k).push(l);
    }
    console.log('\n  nhường (ms)   VẼ1 tối đa   VẼ1 trung bình   số lượt đứng > 300 ms');
    for (const [k, ds] of [...nhomNhuong.entries()].sort((x, y) => x[0] - y[0])) {
      const max = Math.max(...ds.map((l) => l.ve1));
      const tb1 = ds.reduce((s, l) => s + l.ve1, 0) / ds.length;
      const dung = ds.filter((l) => l.ve1 > 300).length;
      console.log(`  ${String(k).padEnd(13)} ${String(max.toFixed(0)).padEnd(12)} ${String(tb1.toFixed(0)).padEnd(16)} ${dung}/${ds.length}`);
    }

    console.log(`\n══ ${kq.soViec} ô, ${kq.soNguon} nguồn XEN KẼ — SÁU cách xếp việc ═══════════════`);
    console.log(`  (đúng = ${kq.soKhungMongDoi} khung KHÁC NHAU; ít hơn nghĩa là có ô chụp trùng khung)`);
    console.log('  cách                                             tổng      phần tử  khung khác  khe chặn dài nhất');
    const dong = (t2, x) => console.log(`  ${t2.padEnd(48)} ${String(`${x.ms} ms`).padEnd(9)} ${String(x.soLanDungPhanTuMoi).padEnd(8)} ${String(`${x.soKhungKhac}/${kq.soKhungMongDoi}`).padEnd(11)} ${x.kheChanMax} ms`);
    dong('A  · phần tử MỚI mỗi cú đổi nguồn, vẽ NGAY ← HIỆN NAY', kq.a);
    dong(`A' · như A nhưng NHƯỜNG ${kq.nhuongMs} ms trước khi vẽ`, kq.aP);
    dong('B  · bể phần tử (mỗi nguồn một cái), vẽ NGAY', kq.b);
    dong(`B' · bể phần tử + NHƯỜNG ${kq.nhuongMs} ms`, kq.bP);
    dong('C  · một phần tử, GOM việc theo nguồn, vẽ NGAY', kq.c);
    dong(`C' · gom theo nguồn + NHƯỜNG ${kq.nhuongMs} ms`, kq.cP);
    console.log(`\n  ⇒ so với A (${kq.a.ms} ms): A' ${(kq.a.ms / kq.aP.ms).toFixed(2)}× · B ${(kq.a.ms / kq.b.ms).toFixed(2)}× · B' ${(kq.a.ms / kq.bP.ms).toFixed(2)}× · C ${(kq.a.ms / kq.c.ms).toFixed(2)}× · C' ${(kq.a.ms / kq.cP.ms).toFixed(2)}×`);

    const phep = [];
    const P = (t2, ok, ct = '') => phep.push({ t: t2, ok, ct });
    const nhuong0 = nhomNhuong.get(0) || [];
    const nhuong100 = nhomNhuong.get(100) || [];
    P(`đối chứng: KHÔNG nhường thì CÓ đứng (${nhuong0.filter((l) => l.ve1 > 300).length}/${nhuong0.length} lượt > 300 ms)`,
      nhuong0.filter((l) => l.ve1 > 300).length > 0,
      'không lượt nào đứng ⇒ mâu thuẫn với DO-3 ⇒ ĐIỀU TRA, đừng nộp');
    P(`nhường ${kq.nhuongMs} ms thì HẾT đứng (${nhuong100.filter((l) => l.ve1 > 300).length}/${nhuong100.length} lượt > 300 ms)`,
      nhuong100.filter((l) => l.ve1 > 300).length === 0);
    P('A chậm hơn hẳn mọi cách còn lại', kq.a.ms > kq.aP.ms * 1.3 && kq.a.ms > kq.b.ms * 1.3);
    P(`cách nhanh nhất KHÔNG chụp trùng khung (${kq.cP.soKhungKhac}/${kq.soKhungMongDoi})`,
      kq.cP.soKhungKhac >= kq.soKhungMongDoi,
      'nhanh mà chụp trùng thì nhanh vì làm sai — KHÔNG được nộp là một bản sửa');
    console.log('');
    let do_ = 0;
    for (const x of phep) { console.log(`  ${x.ok ? '✓' : '✗'} ${x.t}${x.ok ? '' : ` — ${x.ct}`}`); if (!x.ok) do_ += 1; }
    console.log(`\ndo-doi-nguon — ${phep.length} phép · ${do_} ✗${nhanNguoiChay(bn)}`);
    return do_;
  } finally {
    giet(con);
    rmSync(raJson, { force: true });
  }
}

main().then((n) => { process.exitCode = n > 0 ? 1 : 0; })
  .catch((e) => { console.error(`\n✗ ${e.message}`); process.exitCode = 2; });
