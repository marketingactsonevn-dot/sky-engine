#!/usr/bin/env node
/**
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 * GATE `check:download:tailai:app` — TẢI LẠI (DL-02) + BỐ CỤC BA VÙNG, ĐO TRONG BẢN `.app` THẬT (10/09)
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 *
 * Brief §4.5: «Kiểm download thật trong app đóng gói; web dev hoặc test mock không thay bằng
 * chứng native». File này lái CHÍNH bản `.app` đã ký qua cơ chế `SKY_SELFTEST` (xem đầu
 * `chay-do-bed.mjs`), với yt-dlp + ffmpeg sidecar THẬT, và kiểm KẾT QUẢ TRÊN ĐĨA từ bên ngoài
 * webview: file mp3 lượt 1 còn nguyên (size + mtime), file video lượt 2 là một file khác.
 *
 * NGUỒN: một mp4 2 s dựng bằng ffmpeg sidecar, phục vụ qua HTTP trên 127.0.0.1 bằng chính node
 * này (HEAD + GET + Content-Length — đủ cho extractor generic của yt-dlp nhận «direct link»).
 * Không mạng ngoài, không YouTube — cái được đo là đường spawn/probe/tải/chuyển-mã của app.
 *
 * CHẠY:
 *   SKY_APP_PATH="…/SKY Engine.app" node app/scripts/tukiem/chay-do-dltailai.mjs
 *   … --giu   giữ sân tạm (fixture + file tải + JSON) để soi tay
 */
import { spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, rmSync, statSync, createReadStream } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chanManHinhKhoa, docKetQua } from './_manhinh.mjs';
import { chonBinary, giet, inBienNhan, nhanNguoiChay, soHuu } from './_nguoilai.mjs';

chanManHinhKhoa('check:download:tailai:app'); // §L-13: màn khoá thì bản cài nộp kết quả RỖNG — dừng trước khi dựng gì

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const FFMPEG = join(APP, 'src-tauri', 'binaries', 'ffmpeg-aarch64-apple-darwin');
const SAN = join(process.env.TMPDIR ?? '/tmp', `sky-dltailai-${process.pid}`);
const GIU = process.argv.includes('--giu');
/** Hạn cả lượt: mount ~3 s + probe ~3 s + tải+mp3 ~5 s + tải lại ~5 s + dư. */
const HAN_GIAY = 150;

function chet(msg) {
  throw new Error(msg);
}

function timBinary() {
  // R09: SKY_APP_PATH thắng SKY_BED_BIN — chạy ĐÚNG bản cài được hỏi (`chonBinary`).
  try {
    return chonBinary('check:download:tailai:app', { bien: ['SKY_BED_BIN'],
      goiY: 'gate này chỉ có nghĩa SAU `tauri build` (cùng cửa với check:cut:bed:app).\n'
        + '  Ví dụ: SKY_APP_PATH="/private/tmp/sky-build/app/src-tauri/target/release/bundle/macos/SKY Engine.app"' });
  } catch (e) { return chet(e.message); }
}

/** Biên nhận của lượt chạy (R09) — gán trong `main`, nối vào dòng tổng kết. */
let bn = null;

function dungFixture() {
  if (!existsSync(FFMPEG)) chet(`không có ffmpeg sidecar ${FFMPEG}`);
  const dich = join(SAN, 'nguon', 'clip-tai-lai.mp4');
  mkdirSync(dirname(dich), { recursive: true });
  const r = spawnSync(FFMPEG, [
    '-hide_banner', '-loglevel', 'error', '-y',
    '-f', 'lavfi', '-i', 'testsrc2=size=320x240:rate=12', '-t', '2',
    '-f', 'lavfi', '-i', 'sine=frequency=440:duration=2',
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', '-movflags', '+faststart', dich,
  ], { encoding: 'utf8' });
  if (r.status !== 0) chet(`ffmpeg hỏng khi dựng fixture: ${r.stderr || r.error}`);
  return dich;
}

/** HTTP tĩnh tối giản: HEAD/GET một file, có Content-Length + Content-Type để yt-dlp nhận direct link. */
function moServer(file) {
  const size = statSync(file).size;
  const luot = { head: 0, get: 0 };
  const server = createServer((req, res) => {
    if (!(req.url ?? '').startsWith('/clip-tai-lai.mp4')) {
      res.writeHead(404).end();
      return;
    }
    res.setHeader('Content-Type', 'video/mp4');
    res.setHeader('Accept-Ranges', 'bytes');
    const range = req.headers.range;
    let start = 0;
    let end = size - 1;
    let status = 200;
    if (range) {
      const m = /bytes=(\d+)-(\d*)/.exec(range);
      if (m) {
        start = Number(m[1]);
        if (m[2]) end = Number(m[2]);
        status = 206;
        res.setHeader('Content-Range', `bytes ${start}-${end}/${size}`);
      }
    }
    res.setHeader('Content-Length', String(end - start + 1));
    if (req.method === 'HEAD') {
      luot.head += 1;
      res.writeHead(status).end();
      return;
    }
    luot.get += 1;
    res.writeHead(status);
    createReadStream(file, { start, end }).pipe(res);
  });
  return new Promise((r) => server.listen(0, '127.0.0.1', () => r({ server, port: server.address().port, luot })));
}

async function main() {
  const { bin, app } = timBinary();
  bn = inBienNhan('check:download:tailai:app', app ? 'ban-cai' : 'binary-dev', bin);
  mkdirSync(SAN, { recursive: true });
  console.log(`▸ binary   ${bin}`);
  if (!app) console.log('⚠ KHÔNG chạy trên bản .app (SKY_BED_BIN) — yt-dlp vẫn thật, bản build thì không');
  const fixture = dungFixture();
  const { server, port, luot } = await moServer(fixture);
  const url = `http://127.0.0.1:${port}/clip-tai-lai.mp4`;
  const outputDir = join(SAN, 'tai-ve');
  mkdirSync(outputDir, { recursive: true });
  console.log(`▸ nguồn    ${url}  (${statSync(fixture).size} B)`);
  console.log(`▸ đích     ${outputDir}`);
  const raJson = join(SAN, 'ket-qua-dltailai.json');

  let con = null;
  const loi = [];
  try {
    const env = {
      ...process.env,
      SKY_SELFTEST: '1',
      SKY_SELFTEST_OUT: raJson,
      SKY_SELFTEST_TRANG: '/index.html?kichban=dltailai',
      SKY_SELFTEST_FIXTURE: JSON.stringify([{ nhanh: 'dl', url, outputDir }]),
      SKY_SELFTEST_TIMEOUT_S: String(HAN_GIAY - 10),
    };
    console.log(`▸ chạy     SKY_SELFTEST=1 SKY_SELFTEST_TRANG=/index.html?kichban=dltailai (hạn ${HAN_GIAY} s)`);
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
    const kq = docKetQua(raJson, 'check:download:tailai:app', (k) => k.buoc, () => {
      console.error(loi.join(''));
      console.error(`  (chờ tối đa ${HAN_GIAY} s · mã thoát app: ${thoat})`);
    });
    const so = bang(kq, loi.join(''), luot);
    if (so) process.exitCode = 1;
  } finally {
    server.close();
    giet(con);
    if (!GIU) rmSync(SAN, { recursive: true, force: true });
    else console.log(`▸ giữ sân  ${SAN}`);
  }
}

/** Phán từng phép. Trả số ✗. */
function bang(kq, log, luot) {
  let hong = 0;
  const P = (ten, ok, chiTiet = '') => {
    console.log(`  [${ok ? '✓' : '✗'}] ${ten}${chiTiet ? '  — ' + chiTiet : ''}`);
    if (!ok) hong += 1;
  };
  const b = kq.buoc ?? {};
  if (b.loi) {
    console.error(log);
    P('kịch bản chạy trọn (không ném)', false, String(b.loi).split('\n')[0]);
  }
  P('app mount được <App> thật trong WKWebView', b.mount === true, kq.moiTruong?.url ?? '');
  P('yt-dlp sidecar trong bản cài trả lời ok', b.ytdlp === true, b.ytdlpChiTiet ?? '');

  console.log('  — bố cục ba vùng (§4.1 · §4.2)');
  P(`KHÔNG còn rail trái (lệnh Boss 10/09 tối) — thân rộng ${b.thanRong} px`, b.khongRail === true);
  P('không sinh cuộn ngang ở tầng trang', b.rongChiRongMotChieu === true);
  P('màn rỗng: KHÔNG dải tóm tắt, KHÔNG dải tổng, KHÔNG «Stop all», KHÔNG «Download all»',
    b.rongTomTatKhiRong === true && b.rongTongKhiRong === true && b.rongKhongNutDung === true && b.rongKhongNutTaiHet === true);
  P('màn rỗng: tiêu đề «Paste a link to start»', b.rongTieuDe === true);

  console.log('  — lượt 1: MP3 qua yt-dlp + ffmpeg thật');
  P('dán link vào hàng đợi', b.themLink === true);
  P('có mục ⇒ dải bento mọc, đủ bốn ô Đang chờ · Đang tải · Đã tải · Tốc độ tải', b.tomTatSauThem === true && b.bentoBonO === true);
  P(`ô bento cao ${b.bentoChoRong} px — số to, đọc từ xa (≥ 56)`, Number.isFinite(b.bentoChoRong) && b.bentoChoRong >= 56);
  P('yt-dlp đọc link 127.0.0.1 ⇒ ready', b.ready === true, b.readyLoi ?? '');
  P(`server nhận ${luot.head} HEAD + ${luot.get} GET — yt-dlp thật đã gõ cửa`, luot.head + luot.get >= 2);
  P('có mục ready ⇒ header có «Download all»', b.nutTaiHetKhiReady === true);
  P('đang tải ⇒ dải tổng mọc + «Stop all» hiện', b.dangTai === true && b.tongKhiTai === true && b.nutDungKhiTai === true);
  P('ô «Đang tải» đếm 1 lúc đang tải (số thật từ store)', b.bentoDangTai === '1', String(b.bentoDangTai));
  P('lượt 1 xong', b.xong1 === true, b.xong1ChiTiet ?? '');
  P('file lượt 1 là .mp3 (ffmpeg sidecar chuyển mã)', b.file1LaMp3 === true, b.file1 ?? '');
  const f1 = b.file1 && existsSync(b.file1) ? statSync(b.file1) : null;
  P('file .mp3 CÓ THẬT trên đĩa (đo từ ngoài webview)', f1 !== null && f1.size > 0, f1 ? `${f1.size} B` : 'không thấy');
  P('hết việc ⇒ dải tổng tự ẩn', b.tongAnSauXong === true);
  P('bento sau lượt 1: chờ 0 · tải 0 · xong 1 · tốc độ «—»', JSON.stringify(b.bentoSauXong) === JSON.stringify({ cho: '0', tai: '0', xong: '1', tocdo: '—' }), JSON.stringify(b.bentoSauXong));
  P('lịch sử ghi lượt 1', b.lichSuCo === true);

  console.log('  — DL-02: ↻ trên dòng DONE → Video → tải lại');
  P('dòng DONE có nút «Re-download»', b.nutTaiLaiCo === true);
  P('bấm ↻ ⇒ hộp mở, có thang «Best» và nút «Start the re-download»', b.hopMo === true && b.hopCoBest === true && b.hopCoBatDau === true);
  P('xác nhận (bấm ĐÚP) ⇒ mục rời done, hộp đóng, vẫn ĐÚNG MỘT mục', b.roiDone === true && b.hopDong === true && b.vanMotMuc === true);
  P('lượt 2 xong', b.xong2 === true, b.xong2ChiTiet ?? '');
  P('file lượt 2 là VIDEO, khác đường dẫn lượt 1', b.file2LaMp4 === true && b.file2KhacFile1 === true, b.file2 ?? '');
  const f2 = b.file2 && existsSync(b.file2) ? statSync(b.file2) : null;
  P('file video CÓ THẬT trên đĩa', f2 !== null && f2.size > 0, f2 ? `${f2.size} B` : 'không thấy');
  const f1sau = b.file1 && existsSync(b.file1) ? statSync(b.file1) : null;
  P('file .mp3 lượt 1 KHÔNG bị đụng (còn đó, cùng size, cùng mtime)',
    f1 !== null && f1sau !== null && f1sau.size === f1.size && f1sau.mtimeMs === f1.mtimeMs);
  P('chip chất lượng đọc đúng bản chụp từng lượt (audio → best)', b.chip1 === true && b.chip2 === true);
  P('dòng ghi «Kept from the last run» trỏ về file lượt 1', b.lanTruocGhi === true && b.dongLanTruoc === true);
  P('lịch sử có CẢ HAI lượt', b.lichSuHaiMuc === true);

  console.log('  — lịch sử ngay trong cột tuỳ chọn');
  P('«Recent downloads» có tên file lượt 2; hàng đợi + nút ↻ vẫn đó', b.lichSuCoFile2 === true && b.hangDoiConMuc === true);
  console.log('  — cửa sổ 1 024×640 thật');
  P(`client ${JSON.stringify(b.hepClient)} — bốn ô bento vẫn đủ, không cắt`, b.hepBentoKhongCat === true);
  P('không cuộn ngang tầng trang (hẹp)', b.hepKhongCuonNgang === true);
  P(`cột tuỳ chọn ${b.hepCotRong} px ≥ 280 và không cắt control`, b.hepCotKhongCat === true);
  P('trả 1 440×900', b.rongLai === true);
  console.log('  — dọn sau mình');
  P('download-history.json của Boss được trả lại như trước', b.traLichSu === true, b.donLoi ?? '');
  console.log(`\n${hong ? `✗ ${hong} phép đỏ` : '✓ tailai:app — DL-02 + bento + 1 024×640: đủ bằng chứng trên .app'} · ${kq.giay ?? '?'} s${nhanNguoiChay(bn)}`);
  return hong;
}

main().catch((e) => {
  console.error(`✗ ${e.message}`);
  process.exitCode = 1;
});
