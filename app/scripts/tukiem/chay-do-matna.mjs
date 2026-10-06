#!/usr/bin/env node
/**
 * GATE `check:cut:matna:app` — MẶT NẠ CLIP TRÊN BẢN `.app` (FC-4 nửa hai, 11/09).
 *
 * Gate jsdom `check:cut:matna` đã chứng minh ĐƯỜNG XUẤT cắt đúng pixel. Cái nó KHÔNG chứng minh
 * được là LỚP VẼ XEM THỬ — jsdom không có `CanvasRenderingContext2D`, nên `ellipse()`,
 * `roundRect()` và `fill('evenodd')` chỉ chạy thật ở đây.
 *
 * File này lái bản `.app` đã ký (xem đầu `chay-do-bed.mjs` vì sao phải là `.app`), rồi ĐỌC LẠI
 * bằng ffmpeg từ NGOÀI webview cái file mà chính lượt ấy vừa cắt ra. Hai đầu — pixel của lớp phủ
 * trong app, và pixel của file trên đĩa — phải nói CÙNG một câu.
 *
 *   SKY_APP_PATH="…/SKY Engine.app" node app/scripts/tukiem/chay-do-matna.mjs [--giu]
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chanManHinhKhoa, docKetQua } from './_manhinh.mjs';
import { chonBinary, giet, inBienNhan, nhanNguoiChay, soHuu } from './_nguoilai.mjs';

chanManHinhKhoa('check:cut:matna:app'); // §L-13: màn khoá thì bản cài nộp kết quả RỖNG — dừng trước khi dựng gì

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const FFMPEG = join(APP, 'src-tauri', 'binaries', 'ffmpeg-aarch64-apple-darwin');
const SAN = join(process.env.TMPDIR ?? '/tmp', `sky-matna-${process.pid}`);
const GIU = process.argv.includes('--giu');
const HAN_GIAY = 120;

function chet(msg) { throw new Error(msg); }
function timBinary() {
  // R09: chọn binary qua `chonBinary` (một chủ với mọi người lái bản cài) — chỉ nhận SKY_APP_PATH.
  try {
    return chonBinary('check:cut:matna:app', { bien: [], goiY: 'gate này chỉ có nghĩa SAU `tauri build`.' });
  } catch (e) { return chet(e.message); }
}

/** Biên nhận của lượt chạy (R09) — gán trong `main`, nối vào dòng tổng kết. */
let bn = null;
function dungFixture() {
  if (!existsSync(FFMPEG)) chet(`không có ffmpeg sidecar ${FFMPEG}`);
  const dich = join(SAN, 'nguon-4s.mp4');
  /* NGUỒN TRẮNG PHẲNG: mọi pixel sáng như nhau, nên «đen hay không» đọc được bằng một con số,
     không phải bằng một cú so ảnh. Cùng khuôn fixture với gate jsdom. */
  const r = spawnSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-y',
    '-f', 'lavfi', '-i', 'color=c=white:size=320x240:rate=24:duration=4',
    '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000:duration=4',
    '-t', '4', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-movflags', '+faststart', dich], { encoding: 'utf8' });
  if (r.status !== 0) chet(`ffmpeg hỏng khi dựng fixture: ${r.stderr || r.error}`);
  return dich;
}
/** Đọc một pixel (thang xám 0…255) của khung đầu tiên trong `file`, tại tỉ lệ (x, y). */
function doPixel(file, tiLeX, tiLeY, rong = 320, cao = 240) {
  const x = Math.min(rong - 1, Math.round(rong * tiLeX));
  const y = Math.min(cao - 1, Math.round(cao * tiLeY));
  /* `format=gray` PHẢI đứng TRƯỚC `crop` (đo 11/09): với `yuv420p`, một ô cắt 1×1 làm mặt chroma
     ra 0×0 và ffmpeg từ chối cả đồ thị — «Invalid too big or non positive size for width '0'».
     Đổi sang một mặt xám trước thì không còn chroma để chia. */
  const r = spawnSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-i', file,
    '-vf', `format=gray,crop=1:1:${x}:${y}`, '-frames:v', '1', '-f', 'rawvideo', '-'], { encoding: 'buffer' });
  if (r.status !== 0 || !r.stdout?.length) return null;
  return r.stdout[0];
}

async function main() {
  const { bin, app } = timBinary();
  bn = inBienNhan('check:cut:matna:app', app ? 'ban-cai' : 'binary-dev', bin);
  mkdirSync(SAN, { recursive: true });
  const fixture = dungFixture();
  const outputDir = join(SAN, 'ra');
  mkdirSync(outputDir, { recursive: true });
  const raJson = join(SAN, 'ket-qua-matna.json');
  console.log(`▸ binary   ${bin}\n▸ fixture  ${fixture}`);
  let con = null;
  const loi = [];
  try {
    const env = { ...process.env, SKY_SELFTEST: '1', SKY_SELFTEST_OUT: raJson, SKY_SELFTEST_TRANG: '/index.html?kichban=matna',
      SKY_SELFTEST_FIXTURE: JSON.stringify([{ nhanh: 'matna', path: fixture, outputDir }]), SKY_SELFTEST_TIMEOUT_S: String(HAN_GIAY - 10) };
    console.log(`▸ chạy     SKY_SELFTEST=1 …?kichban=matna (hạn ${HAN_GIAY} s)`);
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
    const kq = docKetQua(raJson, 'check:cut:matna:app', (k) => k.buoc, () => {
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
  P('app mount được <App> thật trong WKWebView', b.mount === true, kq.moiTruong?.url ?? '');
  P('khung xem có LỚP PHỦ 2D thật để đọc pixel', b.coLopPhu === true);
  P('mặt nạ vào store + bảng clip có nhóm «Mặt nạ»', b.matNaTrongStore?.hinh === 'elip' && b.nhomBang === true, JSON.stringify(b.matNaTrongStore));

  const mo = (v) => (Array.isArray(v) ? `rgba(${v.join(',')})` : String(v));
  const trong = (v) => Array.isArray(v) && v[3] < 40;
  const den = (v) => Array.isArray(v) && v[3] > 200 && v[0] < 40 && v[1] < 40 && v[2] < 40;
  const e = b.veElip ?? {};
  const dao = b.veDao ?? {};
  const go = b.veGo ?? {};
  /* PHÁN MÔI TRƯỜNG TRƯỚC — không nới một ngưỡng pixel nào bên dưới. Webview không vẽ
     (cửa sổ bị che/ẩn, desktop đang có người dùng) thì MỌI phép pixel đọc ra «0 ô đen» y như lỗi app. */
  const mt = b.moiTruongVe ?? {};
  const cvMt = mt.canvas ?? {};
  const vanMacDinh = cvMt.w === 300 && cvMt.h === 150 && (cvMt.cw !== 300 || cvMt.ch !== 150);
  P(`webview VẼ trong lúc đo (nhịp rAF trong 0,9 s: ${mt.nhipRaf ?? '—'} ≥ 5 · ${mt.hienThi ?? '?'} · focus ${mt.coFocus})${(mt.nhipRaf ?? 0) < 5 ? ' — MÔI TRƯỜNG: cửa sổ bị che/ẩn, các phép pixel dưới đây VÔ NGHĨA; chạy lại khi desktop rảnh' : ''}`,
    (mt.nhipRaf ?? 0) >= 5, JSON.stringify(mt));
  P(`canvas lớp phủ ĐÃ được vòng vẽ đặt khổ (backing ${cvMt.w}×${cvMt.h} · hộp ${cvMt.cw}×${cvMt.ch})${vanMacDinh ? ' — vòng vẽ CHƯA từng chạy: còn nguyên 300×150 mặc định' : ''}`,
    !!mt.canvas && !vanMacDinh, JSON.stringify(cvMt));
  console.log('  — 1 · lớp phủ 2D THẬT trong app: mặt nạ elip');
  P(`TÂM khung KHÔNG bị đè (hình gốc hiện qua): ${mo(e.tam)}`, trong(e.tam));
  P(`lưới 9×9: ${e.den}/${e.o} ô bị BÔI ĐEN (phần ngoài elip)`, (e.den ?? 0) >= 20, `đen ${e.den} · hở ${e.ho}`);
  console.log('  — 2 · ĐẢO: tâm và rìa đổi vai');
  P(`tâm NAY bị bôi đen: ${mo(dao.tam)}`, den(dao.tam));
  P(`lưới 9×9: số ô đen ĐỔI (${e.den} → ${dao.den}) và vẫn còn ô hở ở rìa`, (dao.den ?? 0) > 0 && (dao.den ?? 99) < (e.den ?? 0) && (dao.ho ?? 0) > 0, `đen ${dao.den} · hở ${dao.ho}`);
  console.log('  — 3 · gỡ mặt nạ ⇒ lớp phủ sạch trơn');
  P(`không còn ô đen nào (${go.den}/${go.o}) và tâm hở`, (go.den ?? 99) === 0 && trong(go.tam), `đen ${go.den} · hở ${go.ho}`);
  P('trường `matNa` biến khỏi clip', b.truongDaXoa === true);

  console.log('  — 4 · CẮT THẬT qua IPC run_cut, đọc lại file bằng ffmpeg từ NGOÀI webview');
  const c = Array.isArray(b.cat) ? b.cat[0] : null;
  P('engine.run trả ok + đường file', !!c && c.ok === true && !!c.outputPath, JSON.stringify(c));
  const f = c?.outputPath && existsSync(c.outputPath) ? c.outputPath : null;
  const pTam = f ? doPixel(f, 0.5, 0.5) : null;
  const pNgoai = f ? doPixel(f, 0.9, 0.5) : null;
  P(`file ra: TÂM giữ hình (${pTam}) và 90 % thành đen (${pNgoai}) — CÙNG câu với lớp phủ trong app`,
    pTam !== null && pTam > 180 && pNgoai !== null && pNgoai < 40, `${pTam} / ${pNgoai}`);
  console.log(`\n${hong ? `✗ ${hong} phép đỏ` : '✓ matna:app — lớp vẽ xem thử và file ra nói cùng một câu'} · ${kq.giay ?? '?'} s${nhanNguoiChay(bn)}`);
  return hong;
}
main().catch((e) => { console.error(`✗ ${e.message}`); process.exitCode = 1; });
