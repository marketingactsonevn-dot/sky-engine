#!/usr/bin/env node
/**
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 * GATE `check:cut:wmnen:app` — LÔ XOÁ WATERMARK CHẠY NỀN, ĐO TRONG BẢN `.app` THẬT (WM-02 · WM-03, 10/09)
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 *
 * Brief §6.2–6.3 đòi ba thứ mà không phép thử jsdom nào chứng minh được:
 *   ① đóng panel / đổi workspace chỉ đóng UI — lô vẫn chạy, và một CHIP nhỏ trên header kể tiếp;
 *   ② chip terminal tự ẩn sau **5 giây** tính từ trạng thái terminal (không sớm, không muộn);
 *   ③ model LaMa nhả khỏi RAM chậm nhất sau **90 giây** không việc, và lượt kế tự nạp lại.
 * «UI labels alone are not proof of background execution or memory release» — nên file này lái
 * CHÍNH bản `.app` đã ký với worker Python THẬT, qua đúng cơ chế `SKY_SELFTEST` của
 * `check:cut:bed:app` (xem đầu `chay-do-bed.mjs` vì sao phải là `.app`), và đọc thêm PID của
 * worker bằng `ps` từ BÊN NGOÀI webview: chữ «đã nhả» trong JSON chỉ được tin khi `ps -p` nói
 * tiến trình ấy đã biến mất.
 *
 * FIXTURE dựng tại chỗ bằng ffmpeg SIDECAR: 256×256 · mandelbrot (mọi khung đều ĐỘNG ⇒ mỗi khung
 * một lượt model ~0,7 s, đủ dài để đổi workspace GIỮA lô) · một «watermark» drawbox trắng@0.55 —
 * cùng khuôn với `nghiem_thu_lama_chay_that` bên Rust. Có tiếng sine để đường copy-audio chạy.
 *
 * CHẠY:
 *   SKY_APP_PATH="…/SKY Engine.app" node app/scripts/tukiem/chay-do-wmnen.mjs
 *   … --nhanh   bỏ pha chờ nhả model (tiết kiệm ~95 s khi chỉ sửa UI)
 *   … --giu     giữ sân tạm (fixture + JSON) để soi tay
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chanManHinhKhoa, docKetQua, kichHoatCuaSo } from './_manhinh.mjs';
import { chonBinary, giet, inBienNhan, kiemNhipMau, MA_KHONG_DO_DUOC, nhanNguoiChay, soHuu } from './_nguoilai.mjs';

chanManHinhKhoa('check:cut:wmnen:app'); // §L-13: màn khoá thì bản cài nộp kết quả RỖNG — dừng trước khi dựng gì

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const FFMPEG = join(APP, 'src-tauri', 'binaries', 'ffmpeg-aarch64-apple-darwin');
const SAN = join(process.env.TMPDIR ?? '/tmp', `sky-wmnen-${process.pid}`);
const GIU = process.argv.includes('--giu');
const NHANH = process.argv.includes('--nhanh');
/** Hạn cả lượt: nạp model ~3 s + lô 16 khung ~12 s + 5 s ẩn + (95 s chờ nhả) + dư. */
const HAN_GIAY = NHANH ? 90 : 200;

function chet(msg) {
  throw new Error(msg);
}

function timBinary() {
  // R09: SKY_APP_PATH thắng SKY_BED_BIN — chạy ĐÚNG bản cài được hỏi (`chonBinary`).
  try {
    return chonBinary('check:cut:wmnen:app', { bien: ['SKY_BED_BIN'],
      goiY: 'Gate này chỉ có nghĩa SAU `tauri build` (cùng cửa với check:cut:bed:app).\n'
        + '  Ví dụ: SKY_APP_PATH="/private/tmp/sky-build/app/src-tauri/target/release/bundle/macos/SKY Engine.app"' });
  } catch (e) { return chet(e.message); }
}

/** Biên nhận của lượt chạy (R09) — gán trong `main`, nối vào dòng tổng kết. */
let bn = null;

function dungFixture() {
  if (!existsSync(FFMPEG)) chet(`không có ffmpeg sidecar ${FFMPEG}`);
  const dich = join(SAN, 'wm-dong.mp4');
  const r = spawnSync(FFMPEG, [
    '-hide_banner', '-loglevel', 'error', '-y',
    '-f', 'lavfi', '-i', 'mandelbrot=size=256x256:rate=8', '-t', '2',
    '-f', 'lavfi', '-i', 'sine=frequency=440:duration=2',
    '-filter_complex', '[0:v]drawbox=x=150:y=150:w=60:h=40:color=white@0.55:t=fill[v]',
    '-map', '[v]', '-map', '1:a', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', dich,
  ], { encoding: 'utf8' });
  if (r.status !== 0) chet(`ffmpeg hỏng khi dựng fixture: ${r.stderr || r.error}`);
  return dich;
}

/** PID còn sống không — hỏi hệ điều hành, không hỏi app. `kill(pid, 0)` là phép dò tồn tại của
 *  POSIX lẫn Node-trên-Windows (không gửi tín hiệu nào); `ESRCH` = tiến trình đã biến mất. Không
 *  gọi `/bin/ps` để `check:windows` không phải ghi thêm một món nợ macOS-only cho gate này. */
function pidSong(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e?.code !== 'ESRCH';
  }
}

async function main() {
  const { bin, app } = timBinary();
  bn = inBienNhan('check:cut:wmnen:app', app ? 'ban-cai' : 'binary-dev', bin);
  mkdirSync(SAN, { recursive: true });
  console.log(`▸ binary   ${bin}`);
  if (!app) console.log('⚠ KHÔNG chạy trên bản .app (SKY_BED_BIN) — worker Python vẫn thật, bản build thì không');
  const fixture = dungFixture();
  console.log(`▸ fixture  ${fixture}`);
  const raJson = join(SAN, 'ket-qua-wmnen.json');
  rmSync(raJson, { force: true });

  let con = null;
  const loi = [];
  try {
    const env = {
      ...process.env,
      SKY_SELFTEST: '1',
      SKY_SELFTEST_OUT: raJson,
      SKY_SELFTEST_TRANG: '/index.html?kichban=wmnen',
      SKY_SELFTEST_FIXTURE: JSON.stringify([{ nhanh: 'wm', path: fixture, choNha: !NHANH }]),
      SKY_SELFTEST_TIMEOUT_S: String(HAN_GIAY - 10),
    };
    console.log(`▸ chạy     SKY_SELFTEST=1 SKY_SELFTEST_TRANG=/index.html?kichban=wmnen (hạn ${HAN_GIAY} s${NHANH ? ', --nhanh' : ''})`);
    con = soHuu(spawn(bin, [], { env, stdio: ['ignore', 'pipe', 'pipe'], detached: true }));
    con.stdout.on('data', (d) => loi.push(String(d)));
    con.stderr.on('data', (d) => loi.push(String(d)));
    const batDau = Date.now();
    let thoat = null;
    con.on('exit', (code) => { thoat = code; });
    let kichHoat = null;
    while (Date.now() - batDau < HAN_GIAY * 1000) {
      if (existsSync(raJson) || thoat !== null) break;
      // Cửa sổ đo phải được KÍCH HOẠT (khuôn `phat`, R09): cửa sổ bị che thì bộ hẹn giờ bị ghìm ⇒ ①c đọc nhầm «chậm».
      if ((kichHoat === null || kichHoat === 'chưa thấy app') && app && Date.now() - batDau > 1500) { kichHoat = kichHoatCuaSo(app); if (kichHoat !== 'chưa thấy app') console.log(`▸ kích hoạt cửa sổ: ${kichHoat}`); }
      await new Promise((r) => setTimeout(r, 300));
    }
    await new Promise((r) => setTimeout(r, 400));
    const kq = docKetQua(raJson, 'check:cut:wmnen:app', (k) => k.buoc, () => {
      console.error(loi.join(''));
      console.error(`  (chờ tối đa ${HAN_GIAY} s · mã thoát app: ${thoat})`);
    });
    const so = bang(kq, loi.join(''));
    if (so) process.exitCode = 1;
    else if (khongDo) process.exitCode = MA_KHONG_DO_DUOC;
  } finally {
    giet(con);
    if (!GIU) rmSync(SAN, { recursive: true, force: true });
    else console.log(`▸ giữ sân  ${SAN}`);
  }
}

/** Phán từng phép. Trả số ✗. */
/** ①c không đo được (cửa sổ bị ghìm quanh cú bấm) — mã thoát `MA_KHONG_DO_DUOC` nếu không còn phép nào đỏ. */
let khongDo = false;
function bang(kq, log) {
  let hong = 0;
  const P = (ten, ok, chiTiet = '') => {
    console.log(`  [${ok ? '✓' : '✗'}] ${ten}${chiTiet ? '  — ' + chiTiet : ''}`);
    if (!ok) hong += 1;
  };
  if (kq.loi && !kq.buoc) {
    console.error(log);
    P('kịch bản chạy được', false, kq.loi);
    return hong;
  }
  const b = kq.buoc ?? {};
  P('app mount được <App> thật trong WKWebView', b.mount === true, kq.moiTruong?.url ?? '');
  P('Rust nhận lô (watermark_run) và phát Queued', b.nhanLo === true, b.nhanLoLoi ?? '');
  P('worker LaMa THẬT được spawn: ModelReady mang PID', Number.isInteger(b.pidWorker) && b.pidWorker > 0, `pid ${b.pidWorker}`);
  P('①a chip «việc nền» hiện trên header khi panel ĐÓNG, pha chạy', b.chipChay === true, b.chipChayNhan ?? '');
  P('①b đổi sang workspace Retouch: lô VẪN chạy (Rust còn running) và chip VẪN đó', b.chipSauDoiWs === true && b.conChayRetouch === true);
  /* ①c chỉ phán khi trang được vẽ đủ nhịp quanh cú bấm (khuôn `phat`, R09): cửa sổ bị che ⇒ «không đo được», không ✗. */
  const nhip = Array.isArray(b.mauChip) ? kiemNhipMau(b.mauChip) : null;
  const chiTietC = `nút ${b.bamDuocNut ? 'có' : 'KHÔNG thấy'} · ${b.chipTreMs ?? '?'} ms · ws=${b.chipWs ?? '?'} · panel=${b.chipPanelMo ?? '?'} · chip ẩn=${b.chipAnKhiPanelMo ?? '?'}`;
  if (nhip && !nhip.du && b.bamChipMoLai !== true) {
    console.log(`  [⊘] ①c bấm chip — KHÔNG ĐO ĐƯỢC: ${nhip.lyDo} (${chiTietC})`);
    khongDo = true;
  } else {
    P('①c bấm THẬT vào nút chip: về Fast Cut + mở khung duyệt + chip tự ẩn trong ≤ 1 000 ms', b.bamChipMoLai === true && b.chipAnKhiPanelMo === true
      && Number.isFinite(b.chipTreMs) && b.chipTreMs <= 1000, chiTietC);
  }
  P('①d đóng panel (X) KHÔNG dừng lô — Rust vẫn running', b.dongPanelConChay === true);
  P('lô xong: mục done, bản sạch trong sân staging, KHÔNG failed', b.loXong === true, b.loXongChiTiet ?? '');
  P('② chip terminal: nhãn kết quả, tone xanh', b.chipXong === true, b.chipXongNhan ?? '');
  P(`② chip tự ẩn sau 5 s — đo ${b.anSauMs ?? '?'} ms (cho phép 4 500–6 500)`,
    Number.isFinite(b.anSauMs) && b.anSauMs >= 4500 && b.anSauMs <= 6500);
  P('③a ngay sau lô: Rust nói modelLoaded=true và PID worker còn sống (ps)', b.modelSauLo === true && b.pidSongSauLo === true);
  if (kq.choNha) {
    P(`③b sau ${b.choNhaGiay ?? '?'} s không việc: modelLoaded=false, ModelUnloaded đã phát`, b.modelNha === true);
    P('③b PID worker đã BIẾN MẤT khỏi ps (RAM model đã trả)', b.pidSongSauNha === false);
    P(`③b hỏi HỆ ĐIỀU HÀNH từ NGOÀI webview (kill(pid, 0)): pid ${b.pidWorker} đã chết?`, pidSong(b.pidWorker) === false);
    P('③c lô kế: ModelLoading + ModelReady với PID MỚI — tự nạp lại, không cần restart', b.napLai === true && b.pidWorker2 !== b.pidWorker, `pid ${b.pidWorker2}`);
  } else {
    console.log('  [·] ③b/③c bỏ qua (--nhanh)');
  }
  P('không tiến trình mồ côi: worker cuối đã bị kill_all lúc thoát', kq.pidCuoi ? pidSong(kq.pidCuoi) === false : true, `pid ${kq.pidCuoi}`);
  console.log(`\n${hong ? `✗ ${hong} phép đỏ` : khongDo ? '⊘ wmnen:app — ①c KHÔNG ĐO ĐƯỢC (cửa sổ bị ghìm), các phép khác xanh' : '✓ wmnen:app — lô nền, chip 5 s, nhả/nạp model: đủ bằng chứng trên .app'} · ${kq.giay ?? '?'} s${nhanNguoiChay(bn)}`);
  return hong;
}

main().catch((e) => {
  console.error(`✗ ${e.message}`);
  process.exitCode = 1;
});
