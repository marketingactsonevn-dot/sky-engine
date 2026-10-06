#!/usr/bin/env node
/**
 * NGƯỜI LÁI `check:cut:mo4k:app` (25/09, nghiệm thu 2.7 — A1): nguồn 4K có MẪU lớn hơn 1 000 KB trong trình phát THẬT.
 *
 *   SKY_APP_PATH="…/SKY Engine.app" node app/scripts/tukiem/chay-do-mo4k.mjs [--giu]
 *
 * Dựng fixture 4K 3 s có dải MÃ KHUNG (8 ô nhị phân, x 1 920 · y 0 · ô 240×120) và CHẮC CHẮN có khung I > 1 024 000 B
 * — đúng tính chất làm bản 2.7 đen khung (khúc Range 1 000 KB của asset protocol dựng sẵn). Fixture thiếu tính chất ấy
 * thì DỪNG («fixture không còn là đối chứng»), không phán. Trang đo: `src/cut/tukiem/doMo4k.tsx` (`?kichban=mo4k`).
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chanManHinhKhoa, docKetQua, kichHoatCuaSo } from './_manhinh.mjs';
import { chonBinary, giet, inBienNhan, nhanNguoiChay, soHuu } from './_nguoilai.mjs';

const GATE = 'check:cut:mo4k:app';
chanManHinhKhoa(GATE);

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const FFMPEG = join(APP, 'src-tauri', 'binaries', 'ffmpeg-aarch64-apple-darwin');
const FFPROBE = join(APP, 'src-tauri', 'binaries', 'ffprobe-aarch64-apple-darwin');
const SAN = join(process.env.TMPDIR ?? '/tmp', `sky-mo4k-${process.pid}`);
const GIU = process.argv.includes('--giu');
const HAN_GIAY = 120;
/** Khúc Range của asset protocol dựng sẵn (Tauri 2) — fixture PHẢI có ít nhất một mẫu lớn hơn nó. */
const KHUC_CU = 1000 * 1024;

function chet(msg) { throw new Error(msg); }
let bn = null;

function dungFixture() {
  const dich = join(SAN, 'nguon4k-khunglon.mp4');
  const dai = `color=c=black:s=1920x120:r=30:d=3,format=gray,geq=lum='if(mod(floor(N/pow(2,floor(X/240))),2),235,16)',format=yuv420p[ma]`;
  const r = spawnSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=size=3840x2160:rate=30:duration=3',
    // Nhiễu TĨNH (`allf=u`, cùng mẫu mọi khung) cho khung I cỡ nguồn 4K bitrate cao thật (~1–3 MB); testsrc2 trơn ra 418 KB.
    '-filter_complex', `[0:v]noise=alls=8:allf=u[n];${dai};[n][ma]overlay=1920:0,format=yuv420p[ra]`, '-map', '[ra]', '-c:v', 'libx264', '-preset', 'medium', '-crf', '18',
    '-g', '30', '-t', '3', '-movflags', '+faststart', dich], { encoding: 'utf8' });
  if (r.status !== 0) chet(`ffmpeg hỏng khi dựng fixture: ${r.stderr || r.error}`);
  const p = spawnSync(FFPROBE, ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'packet=size', '-of', 'csv=p=0', dich], { encoding: 'utf8' });
  const lonNhat = Math.max(...p.stdout.split('\n').map(Number).filter(Number.isFinite));
  if (!(lonNhat > KHUC_CU)) chet(`fixture không còn là đối chứng: mẫu lớn nhất ${lonNhat} B ≤ ${KHUC_CU} B`);
  return { dich, lonNhat };
}

async function main() {
  let dat;
  try { dat = chonBinary(GATE, { bien: ['SKY_BED_BIN'], goiY: 'gate này chỉ có nghĩa SAU `tauri build`.' }); } catch (e) { return chet(e.message); }
  const { bin, app } = dat;
  bn = inBienNhan(GATE, app ? 'ban-cai' : 'binary-dev', bin);
  mkdirSync(SAN, { recursive: true });
  const { dich: fixture, lonNhat } = dungFixture();
  const raJson = join(SAN, 'ket-qua-mo4k.json');
  console.log(`▸ fixture  ${fixture} · mẫu lớn nhất ${lonNhat} B (> khúc cũ ${KHUC_CU} B)`);
  let con = null;
  const log = [];
  try {
    const env = { ...process.env, SKY_SELFTEST: '1', SKY_SELFTEST_OUT: raJson, SKY_SELFTEST_TRANG: '/index.html?kichban=mo4k',
      SKY_SELFTEST_FIXTURE: JSON.stringify([{ nhanh: 'mo4k', path: fixture }]), SKY_SELFTEST_TIMEOUT_S: String(HAN_GIAY - 10) };
    con = soHuu(spawn(bin, [], { env, stdio: ['ignore', 'pipe', 'pipe'], detached: true }));
    con.stdout.on('data', (d) => log.push(String(d)));
    con.stderr.on('data', (d) => log.push(String(d)));
    const batDau = Date.now();
    let thoat = null;
    let kichHoat = null;
    con.on('exit', (code) => { thoat = code; });
    while (Date.now() - batDau < HAN_GIAY * 1000) {
      if (existsSync(raJson) || thoat !== null) break;
      if ((kichHoat === null || kichHoat === 'chưa thấy app') && app && Date.now() - batDau > 1500) { kichHoat = kichHoatCuaSo(app); if (kichHoat !== 'chưa thấy app') console.log(`▸ kích hoạt cửa sổ: ${kichHoat}`); }
      await new Promise((r) => setTimeout(r, 300));
    }
    await new Promise((r) => setTimeout(r, 400));
    const kq = docKetQua(raJson, GATE, (k) => k.buoc, () => { console.error(log.join('')); console.error(`  (mã thoát app: ${thoat})`); });
    if (bang(kq)) process.exitCode = 1;
  } finally {
    giet(con);
    if (!GIU) rmSync(SAN, { recursive: true, force: true }); else console.log(`▸ giữ sân  ${SAN}`);
  }
}

function bang(kq) {
  let hong = 0;
  const P = (ten, ok, chiTiet = '') => { console.log(`  [${ok ? '✓' : '✗'}] ${ten}${chiTiet ? '  — ' + chiTiet : ''}`); if (!ok) hong += 1; };
  const b = kq.buoc ?? {};
  const k = (x) => (x ? `mã ${x.ma} · sáng ${x.luma} · t ${x.ct}` : 'không đọc được');
  if (b.loi) P('kịch bản chạy trọn (không ném)', false, String(b.loi).split('\n')[0]);
  P('app mount được <App> thật', b.mount === true, Array.isArray(b.loiCuaSo) && b.loiCuaSo.length ? `lỗi: ${b.loiCuaSo.join(' | ')}` : '');
  P('mở nguồn 4K khung lớn: khung đầu TRÌNH trước trần «Chưa mở được» (8 s) của trình phát', Number.isFinite(b.msKhungDau) && b.msKhungDau < 8000,
    `${b.msKhungDau ?? '—'} ms · ${k(b.khungDau)}`);
  P('không hiện «Chưa mở được bản xem trước»', b.chuKhongMo === false && b.chuKhongMoSau === false);
  for (const [ten, t] of [['tua TỚI lúc dừng', b.tuaToi], ['tua LÙI lúc dừng', b.tuaLui]]) {
    P(`${ten} ${t?.giay ?? '?'} s: đúng khung (mã ${t?.mong ?? '?'})`, t?.dung === true, `${t?.ms ?? '?'} ms · ${k(t?.khung)}`);
  }
  P('B-roll 4K ghép lên sân khấu (lớp phủ vẽ ≥ 8/361 ô)', Number.isFinite(b.brollMs), `${b.brollMs ?? '—'} ms · ${b.brollO ?? 0} ô`);
  P('đổi workspace rồi quay lại: khung trình lại', Number.isFinite(b.quayLaiMs), `${b.quayLaiMs ?? '—'} ms · ${k(b.quayLaiKhung)}`);
  console.log(`\n${hong ? `✗ ${hong} phép đỏ` : '✓ mo4k:app — nguồn 4K khung lớn mở, tua tới/lùi đúng khung, B-roll, quay lại'} · ${b.giay ?? '?'} s${nhanNguoiChay(bn)}`);
  return hong;
}

main().catch((e) => { console.error(`✗ ${GATE}: ${e.message}`); process.exitCode = 1; });
