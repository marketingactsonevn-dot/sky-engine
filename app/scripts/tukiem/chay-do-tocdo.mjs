#!/usr/bin/env node
/**
 * GATE `check:cut:tocdo:app` — TỐC ĐỘ CLIP TRÊN BẢN `.app` (FC-1, gói E, 10/09).
 * Lái bản `.app` đã ký qua `SKY_SELFTEST` với `?kichban=tocdo` (xem đầu `src/cut/tukiem/doTocDo.tsx`):
 * phát THẬT ở 2×/0,5× trong WKWebView, và cắt THẬT ở 2× qua IPC `run_cut` — file ra được ffprobe
 * từ ngoài webview.
 *   SKY_APP_PATH="…/SKY Engine.app" node app/scripts/tukiem/chay-do-tocdo.mjs [--giu]
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chanManHinhKhoa, docKetQua } from './_manhinh.mjs';
import { chonBinary, giet, inBienNhan, nhanNguoiChay, soHuu } from './_nguoilai.mjs';

chanManHinhKhoa('check:cut:tocdo:app'); // §L-13: màn khoá thì bản cài nộp kết quả RỖNG — dừng trước khi dựng gì

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const FFMPEG = join(APP, 'src-tauri', 'binaries', 'ffmpeg-aarch64-apple-darwin');
const FFPROBE = join(APP, 'src-tauri', 'binaries', 'ffprobe-aarch64-apple-darwin');
const SAN = join(process.env.TMPDIR ?? '/tmp', `sky-tocdo-${process.pid}`);
const GIU = process.argv.includes('--giu');
const HAN_GIAY = 120;

function chet(msg) { throw new Error(msg); }
function timBinary() {
  // R09: SKY_APP_PATH thắng SKY_BED_BIN — chạy ĐÚNG bản cài được hỏi (`chonBinary`).
  try {
    return chonBinary('check:cut:tocdo:app', { bien: ['SKY_BED_BIN'],
      goiY: 'gate này chỉ có nghĩa SAU `tauri build` (cùng cửa với check:cut:bed:app).' });
  } catch (e) { return chet(e.message); }
}
/** Biên nhận của lượt chạy (R09) — gán trong `main`, nối vào dòng tổng kết. */
let bn = null;
function dungFixture() {
  if (!existsSync(FFMPEG)) chet(`không có ffmpeg sidecar ${FFMPEG}`);
  const dich = join(SAN, 'nguon-4s.mp4');
  const r = spawnSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=size=320x240:rate=24:duration=4',
    '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000:duration=4', '-t', '4', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-movflags', '+faststart', dich], { encoding: 'utf8' });
  if (r.status !== 0) chet(`ffmpeg hỏng khi dựng fixture: ${r.stderr || r.error}`);
  return dich;
}
const doDai = (f, stream) => {
  const p = spawnSync(FFPROBE, ['-v', 'error', '-select_streams', `${stream}:0`, '-show_entries', 'stream=duration', '-of', 'csv=p=0', f], { encoding: 'utf8' });
  return Number(p.stdout.trim());
};

async function main() {
  const { bin, app } = timBinary();
  bn = inBienNhan('check:cut:tocdo:app', app ? 'ban-cai' : 'binary-dev', bin);
  mkdirSync(SAN, { recursive: true });
  const fixture = dungFixture();
  const outputDir = join(SAN, 'ra');
  mkdirSync(outputDir, { recursive: true });
  const raJson = join(SAN, 'ket-qua-tocdo.json');
  console.log(`▸ binary   ${bin}\n▸ fixture  ${fixture}`);
  let con = null;
  const loi = [];
  try {
    const env = { ...process.env, SKY_SELFTEST: '1', SKY_SELFTEST_OUT: raJson, SKY_SELFTEST_TRANG: '/index.html?kichban=tocdo',
      SKY_SELFTEST_FIXTURE: JSON.stringify([{ nhanh: 'tocdo', path: fixture, outputDir }]), SKY_SELFTEST_TIMEOUT_S: String(HAN_GIAY - 10) };
    console.log(`▸ chạy     SKY_SELFTEST=1 SKY_SELFTEST_TRANG=/index.html?kichban=tocdo (hạn ${HAN_GIAY} s)`);
    con = soHuu(spawn(bin, [], { env, stdio: ['ignore', 'pipe', 'pipe'], detached: true }));
    con.stdout.on('data', (d) => loi.push(String(d)));
    con.stderr.on('data', (d) => loi.push(String(d)));
    const batDau = Date.now();
    let thoat = null;
    con.on('exit', (code) => { thoat = code; });
    while (Date.now() - batDau < HAN_GIAY * 1000) {
      if (existsSync(raJson) || thoat !== null) break;
      await new Promise((r) => setTimeout(r, 300));
    }
    await new Promise((r) => setTimeout(r, 400));
    const kq = docKetQua(raJson, 'check:cut:tocdo:app', (k) => k.buoc, () => {
      console.error(loi.join(''));
      console.error(`  (chờ tối đa ${HAN_GIAY} s · mã thoát app: ${thoat})`);
    });
    if (bang(kq, loi.join(''))) process.exitCode = 1;
  } finally {
    giet(con);
    if (!GIU) rmSync(SAN, { recursive: true, force: true }); else console.log(`▸ giữ sân  ${SAN}`);
  }
}

function bang(kq, log) {
  let hong = 0;
  const P = (ten, ok, chiTiet = '') => { console.log(`  [${ok ? '✓' : '✗'}] ${ten}${chiTiet ? '  — ' + chiTiet : ''}`); if (!ok) hong += 1; };
  const b = kq.buoc ?? {};
  if (b.loi) { console.error(log); P('kịch bản chạy trọn (không ném)', false, String(b.loi).split('\n')[0]); }
  P('app mount được <App> thật trong WKWebView', b.mount === true, `${kq.moiTruong?.url ?? ''} · ${b.soPhanTu ?? '?'} phần tử${Array.isArray(b.loiCuaSo) && b.loiCuaSo.length ? ' · lỗi: ' + b.loiCuaSo.join(' | ') : ''}`);
  P(`fixture nạp qua ffprobe thật: ${b.doDaiNguon} s; có thẻ <video>`, b.doDaiNguon >= 3.9 && b.coVideo === true);
  console.log('  — 1 · đặt 2× ⇒ dữ liệu + thẻ + bảng clip');
  P('store: tocDo {2, giữ cao độ}; độ dài timeline = 2 s (nguồn 4 s / 2)', b.tocDoTrongStore?.rate === 2 && b.tocDoTrongStore?.giuCaoDo === true && b.doDaiTimeline === 2, JSON.stringify([b.tocDoTrongStore, b.doDaiTimeline]));
  P('thẻ clip mang nhãn «2×» + ENC (sẽ re-encode)', b.badge === '2×' && b.enc === true, `badge=${b.badge} enc=${b.enc}`);
  P('bảng clip có nhóm «Tốc độ», ô nhập ghi «2»', b.nhomTocDo === true && b.oNhap === '2', `nhóm=${b.nhomTocDo} ô=${b.oNhap}`);
  P('là một bước hoàn tác «Clip speed»', b.nhanHoanTac === 'Clip speed', String(b.nhanHoanTac));
  console.log('  — 2 · phát THẬT trong WKWebView');
  const p2 = b.phat2x ?? {};
  const tocThat = (p) => (p.giayThat > 0 ? p.dNguon / p.giayThat : NaN);
  const f2 = (x) => Number(x).toFixed(2);
  P(`2×: thẻ <video>.playbackRate = ${p2.rate}, preservesPitch = ${p2.giu}`, p2.rate === 2 && p2.giu === true);
  P(`2×: nguồn tiến ${f2(p2.dNguon)} s trong ${f2(p2.giayThat)} s thật ⇒ ${f2(tocThat(p2))}× (nhận 1,7…2,3)`, p2.chay === true && tocThat(p2) >= 1.7 && tocThat(p2) <= 2.3);
  P(`2×: thước tiến ${f2(p2.dTimeline)} s × 2 ≈ nguồn ${f2(p2.dNguon)} s — cùng một ánh xạ (lệch ≤ 0,2); ${p2.soSeek} cú seek`, Math.abs(p2.dTimeline * 2 - p2.dNguon) <= 0.2);
  if (Array.isArray(p2.mau)) console.log(`      mẫu 2×  ${p2.mau.join(' ')}`);
  const p05 = b.phat05x ?? {};
  P(`0,5×: playbackRate = ${p05.rate}; nguồn tiến ${f2(p05.dNguon)} s trong ${f2(p05.giayThat)} s thật ⇒ ${f2(tocThat(p05))}× (nhận 0,4…0,6)`, p05.rate === 0.5 && p05.chay === true && tocThat(p05) >= 0.4 && tocThat(p05) <= 0.6);
  P(`0,5×: thước tiến ${f2(p05.dTimeline)} s × 0,5 ≈ nguồn ${f2(p05.dNguon)} s (lệch ≤ 0,15); ${p05.soSeek} cú seek`, Math.abs(p05.dTimeline * 0.5 - p05.dNguon) <= 0.15);
  if (Array.isArray(p05.mau)) console.log(`      mẫu 0,5× ${p05.mau.join(' ')}`);
  const p2r = b.phat2xKhongGiu ?? {};
  P(`tắt giữ cao độ ⇒ preservesPitch = ${p2r.giu} (false), rate vẫn 2`, p2r.giu === false && p2r.rate === 2);
  P('về 1× ⇒ trường `tocDo` biến khỏi clip, nhãn 2× biến khỏi thẻ', b.ve1xXoaTruong === true && b.ve1xBadgeMat === true);
  console.log('  — 5 · cắt THẬT ở 2× qua IPC run_cut (ffmpeg sidecar trong .app)');
  const c = Array.isArray(b.cat) ? b.cat[0] : null;
  P('engine.run trả ok + đường file', !!c && c.ok === true && !!c.outputPath, JSON.stringify(c));
  const f = c?.outputPath && existsSync(c.outputPath) ? c.outputPath : null;
  const dv = f ? doDai(f, 'v') : NaN;
  const da = f ? doDai(f, 'a') : NaN;
  P(`file ra CÓ THẬT, ffprobe từ ngoài webview: hình ${dv.toFixed(2)} s · tiếng ${da.toFixed(2)} s (nguồn ${b.nguonGiay} s ở 2× ⇒ ≈ 2)`, f !== null && Math.abs(dv - b.nguonGiay / 2) < 0.15 && Math.abs(da - b.nguonGiay / 2) < 0.15, f ?? 'không thấy');
  console.log(`\n${hong ? `✗ ${hong} phép đỏ` : '✓ tocdo:app — phát 2×/0,5× thật, cắt 2× thật: đủ bằng chứng trên .app'} · ${kq.giay ?? '?'} s${nhanNguoiChay(bn)}`);
  return hong;
}
main().catch((e) => { console.error(`✗ ${e.message}`); process.exitCode = 1; });
