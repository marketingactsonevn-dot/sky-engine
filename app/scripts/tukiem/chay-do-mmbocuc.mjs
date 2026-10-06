#!/usr/bin/env node
/**
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 * GATE `check:minimax:bocuc:app` — BỐ CỤC MINIMAX + PHÓNG TO THẬT, ĐO TRONG BẢN `.app` (gói C, 10/09)
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 *
 * Brief §5.3: «Kiểm app native với model/fixture khả dụng. Nếu không thể chạy một model, ghi rõ
 * nhánh chưa kiểm». Gate này lái bản `.app` đã ký qua `SKY_SELFTEST` với kịch bản
 * `?kichban=mmbocuc` (xem đầu `src/tukiem/doMmBoCuc.tsx`): ba vùng đo bằng toạ độ thật, draft qua
 * bốn tab, nút mở Config Hub khi thiếu model, PHÓNG TO qua ffmpeg sidecar thật (đọc lại file bằng
 * `<video>`), và cửa sổ 1 024×640 thật. Nhánh sinh video bằng h3 (T2V/F2V/Reference) KHÔNG nằm
 * trong gate này — đó là `check:minimax:gen-that` (chạy tay, GPU + 268 GB).
 *
 * CHẠY:
 *   SKY_APP_PATH="…/SKY Engine.app" node app/scripts/tukiem/chay-do-mmbocuc.mjs [--giu]
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chanManHinhKhoa, docKetQua } from './_manhinh.mjs';
import { chonBinary, giet, inBienNhan, nhanNguoiChay, soHuu } from './_nguoilai.mjs';

chanManHinhKhoa('check:minimax:bocuc:app'); // §L-13: màn khoá thì bản cài nộp kết quả RỖNG — dừng trước khi dựng gì

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const FFMPEG = join(APP, 'src-tauri', 'binaries', 'ffmpeg-aarch64-apple-darwin');
const SAN = join(process.env.TMPDIR ?? '/tmp', `sky-mmbocuc-${process.pid}`);
const GIU = process.argv.includes('--giu');
const HAN_GIAY = 150;

function chet(msg) {
  throw new Error(msg);
}

function timBinary() {
  // R09: SKY_APP_PATH thắng SKY_BED_BIN — chạy ĐÚNG bản cài được hỏi (`chonBinary`).
  try {
    return chonBinary('check:minimax:bocuc:app', { bien: ['SKY_BED_BIN'],
      goiY: 'gate này chỉ có nghĩa SAU `tauri build` (cùng cửa với check:cut:bed:app).\n'
        + '  Ví dụ: SKY_APP_PATH="/private/tmp/sky-build/app/src-tauri/target/release/bundle/macos/SKY Engine.app"' });
  } catch (e) { return chet(e.message); }
}

/** Biên nhận của lượt chạy (R09) — gán trong `main`, nối vào dòng tổng kết. */
let bn = null;

function dungFixture() {
  if (!existsSync(FFMPEG)) chet(`không có ffmpeg sidecar ${FFMPEG}`);
  const dich = join(SAN, 'nguon-phong-to.mp4');
  const r = spawnSync(FFMPEG, [
    '-hide_banner', '-loglevel', 'error', '-y',
    '-f', 'lavfi', '-i', 'testsrc2=size=320x240:rate=12', '-t', '2',
    '-f', 'lavfi', '-i', 'sine=frequency=440:duration=2',
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', '-movflags', '+faststart', dich,
  ], { encoding: 'utf8' });
  if (r.status !== 0) chet(`ffmpeg hỏng khi dựng fixture: ${r.stderr || r.error}`);
  return dich;
}

async function main() {
  const { bin, app } = timBinary();
  bn = inBienNhan('check:minimax:bocuc:app', app ? 'ban-cai' : 'binary-dev', bin);
  mkdirSync(SAN, { recursive: true });
  console.log(`▸ binary   ${bin}`);
  if (!app) console.log('⚠ KHÔNG chạy trên bản .app (SKY_BED_BIN) — ffmpeg vẫn thật, bản build thì không');
  const fixture = dungFixture();
  console.log(`▸ fixture  ${fixture}`);
  const raJson = join(SAN, 'ket-qua-mmbocuc.json');

  let con = null;
  const loi = [];
  try {
    const env = {
      ...process.env,
      SKY_SELFTEST: '1',
      SKY_SELFTEST_OUT: raJson,
      SKY_SELFTEST_TRANG: '/index.html?kichban=mmbocuc',
      SKY_SELFTEST_FIXTURE: JSON.stringify([{ nhanh: 'mm', path: fixture }]),
      SKY_SELFTEST_TIMEOUT_S: String(HAN_GIAY - 10),
    };
    console.log(`▸ chạy     SKY_SELFTEST=1 SKY_SELFTEST_TRANG=/index.html?kichban=mmbocuc (hạn ${HAN_GIAY} s)`);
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
    const kq = docKetQua(raJson, 'check:minimax:bocuc:app', (k) => k.buoc, () => {
      console.error(loi.join(''));
      console.error(`  (chờ tối đa ${HAN_GIAY} s · mã thoát app: ${thoat})`);
    });
    const so = bang(kq, loi.join(''));
    if (so) process.exitCode = 1;
  } finally {
    giet(con);
    if (!GIU) rmSync(SAN, { recursive: true, force: true });
    else console.log(`▸ giữ sân  ${SAN}`);
  }
}

function bang(kq, log) {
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
  P('engine h3-metal trả lời trạng thái', b.engine === 'ready' || b.engine === 'missing', `engine=${b.engine}`);

  console.log('  — 1 · ba vùng (§5.1) — toạ độ thật');
  P('preview · Create · dải đáy đều có mặt', b.baVungCo === true);
  P('Create đứng BÊN PHẢI preview (x của Create ≥ mép phải preview)', b.createBenPhai === true);
  P('dải đáy nằm DƯỚI cả hai cột', b.footerDuoi === true);
  P(`Create rộng ${b.createRong} px — trong 280…360 (token «w-shell-panel-fluid»)`, b.createTrongKhoang === true);
  P('preview rộng hơn Create (preview là trọng tâm)', b.previewRongHonCreate === true);
  P('dải RAM + Release Memory nằm dưới preview, trên dải đáy', b.ramDuoiPreview === true);
  P('không cuộn ngang tầng trang (rộng)', b.khongCuonNgangRong === true);
  P('đúng 4 tab mode', b.soTab === 4, `tabs=${b.soTab}`);

  console.log('  — 2 · draft qua bốn tab, không remount');
  P('prompt · seed · aspect · duration · preset giữ nguyên qua F2V → Reference → Upscale → T2V, cùng node cột Create', b.draftQuaBonTab === true, JSON.stringify(b.draftChiTiet));
  P('ô prompt VẮNG ở tab Phóng to — nó không có handler nào ở đó (brief §2)', b.promptVangOUpscale === true);
  P('ô prompt là CÙNG một node qua ba tab CÓ prompt (T2V · F2V · Tham chiếu) — form không remount', b.cungTextarea === true);
  P('…và vẫn mang chữ đã gõ', b.textareaCoChu === true);

  console.log('  — 3 · thiếu model ⇒ hành động thật');
  P('gói FL2VA vắng ⇒ callout có NÚT «Open Config Hub»', b.thieuModelCoNut === true);
  P('bấm nút ⇒ Control Center mở', b.nutHubMoControlCenter === true);
  P('trả lại trạng thái model thật (FL2VA ready trên máy này)', b.modelTraLai === true);

  console.log('  — 4 · Upscale = ffmpeg sidecar THẬT');
  P(`ffprobe đọc nguồn ${b.nguon}`, b.probe === true && b.nguon === '320×240');
  P('nút «Enlarge» sáng khi đủ điều kiện', b.nutToSang === true);
  P('bấm ⇒ running ⇒ completed', b.dangPhong === true && b.phongXong === true, b.upTrangThai ?? '');
  P(`Rust khai khổ ra ${b.khoRa}`, b.khoRa === '640×480');
  P('ĐỌC LẠI file qua asset protocol: 640×480, ≥ 1,5 s (bằng chứng file thật, không phải nhãn)', b.docLaiDung === true, JSON.stringify(b.docLaiFile));
  P('thẻ mọc ở dải đáy với đúng tên file', b.theDaiDay === true, b.fileRa ?? '');
  P('sân khấu chuyển sang kết quả (có «Open file»)', b.stageKetQua === true);

  console.log('  — 5 · cửa sổ 1 024×640 thật');
  P(`client ${JSON.stringify(b.hepClient)} — Create ${b.hepCreateRong} px ≥ 280 và không cắt control (scrollWidth ≤ clientWidth)`, b.hepCreateKhongCat === true);
  P('hàng tab mode không cắt', b.hepTabKhongCat === true);
  P('không cuộn ngang tầng trang (hẹp)', b.hepKhongCuonNgang === true);
  P(`dải đáy về bản ngắn (${b.hepFooterCao} px, h-shell-strip-ngan)`, b.hepFooterNgan === true);
  P('thẻ dải đáy ở bản gọn khi ngắn', b.hepTheGon === true);
  P('trả 1 440×900 ⇒ dải đáy về bản đầy', b.rongLaiFooterDay === true);

  console.log('  — dọn sau mình');
  P('file phóng to đã bị XOÁ (không để rác trong thư mục xuất của Boss)', b.daXoaFile === true && (!b.fileRa || !existsSync(b.fileRa)), b.donLoi ?? '');
  P('minimax-history.json được trả lại như trước', b.traLichSu === true);

  console.log(`\n${hong ? `✗ ${hong} phép đỏ` : '✓ minimax:bocuc:app — ba vùng, draft, Config Hub, ffmpeg thật, 1 024×640: đủ bằng chứng trên .app'} · ${kq.giay ?? '?'} s${nhanNguoiChay(bn)}`);
  return hong;
}

main().catch((e) => {
  console.error(`✗ ${e.message}`);
  process.exitCode = 1;
});
