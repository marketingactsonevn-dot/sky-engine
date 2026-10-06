#!/usr/bin/env node
/**
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * CHẠY CHẾ ĐỘ TỰ KIỂM TRÊN MỘT BẢN `.app` ĐÃ KÝ — gate `check:tukiem:app` (mũi APP-THẬT, 29/08)
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * VÌ SAO CÓ FILE NÀY. Bản sửa «khung xem watermark đen tuyền» (29/08) được chứng minh trên một
 * WKWebView TỰ DỰNG. Bản CÀI có ba thứ mà harness tự dựng không có — CSP của Tauri, asset
 * protocol thật, bản build release — và bẫy §L nói thẳng rằng ba thứ ấy đủ để lật ngược một kết
 * luận. File này là đường để phép đo ấy chạy được LÂU DÀI, không phải một lần thủ công rồi thôi.
 *
 * NÓ LÀM ĐÚNG SÁU VIỆC:
 *   1. tìm bản `.app` (biến `SKY_APP_PATH`, cùng cửa với `check:bundle` và `make-dmg.sh`);
 *   2. dựng hai fixture bằng SIDECAR ffmpeg CỦA KHO (không phải ffmpeg của máy — xem ghi chú ở
 *      `FFMPEG` bên dưới), rồi chép ra một bản RIÊNG cho mỗi nhánh;
 *   3. chạy binary trong `.app` với `SKY_SELFTEST=1` + đường ghi kết quả;
 *   4. chờ file JSON, có hạn giờ của riêng nó (Rust cũng có một cái — thắt lưng và dây đeo);
 *   5. in bảng số, và in cạnh nó cột của harness WKWebView tự dựng để so được bằng mắt;
 *   6. phán XANH/ĐỎ theo `PHEP` — danh sách phép thử ngay dưới, mỗi phép một câu VÌ SAO.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * BA CÁI BẪY ĐÃ BIẾT TRƯỚC, VÀ CHỖ CHÚNG ĐƯỢC CHẶN
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * · §K12 — CHẠY MỘT APP ĐÃ KÝ CÓ THỂ PHÁ SEAL của nó (Python ghi `__pycache__` vào trong
 *   bundle). Chế độ tự kiểm KHÔNG spawn engine Python (`tukiem.rs` quyết định A), nên nó không
 *   chạm vào bundle — và script này KIỂM LẠI bằng `codesign -v` sau lượt chạy thay vì tin lời
 *   nhau. Đỏ ở đó là một phát hiện thật, không phải nhiễu.
 * · §O — MÁY ĐẠI CA LÀ MÁY SẢN XUẤT. Tiến trình app được giết chắc chắn ở `finally`, kể cả khi
 *   script bị ném giữa chừng; hết hạn là `SIGKILL` chứ không phải hy vọng. Script bị GIẾT (Ctrl-C,
 *   SIGTERM, `alarm`) thì `finally` không chạy — app sinh `detached` + `soHuu` (`_nguoilai.mjs`),
 *   đường tín hiệu giết cả nhóm của nó (25/09).
 * · FIXTURE DÙNG CHUNG MỘT ĐƯỜNG DẪN = media cache của nhánh trước mồi hộ nhánh sau, tức tự bịa
 *   ra kết quả dương giả cho đúng cái nhánh đang cần chứng minh. Nên: mỗi nhánh một file.
 *
 * DÙNG:
 *   SKY_APP_PATH="…/SKY Engine.app" node app/scripts/tukiem/chay-tu-kiem.mjs
 *   … --giu   giữ lại thư mục tạm (fixture + JSON) để soi tay
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, copyFileSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { chanManHinhKhoa, docKetQua } from './_manhinh.mjs';
import { chonBinary, giet, inBienNhan, nhanNguoiChay, soHuu } from './_nguoilai.mjs';

chanManHinhKhoa('check:tukiem:app'); // §L-13: màn khoá thì bản cài nộp kết quả RỖNG — dừng trước khi dựng gì

const APP_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const GIU = process.argv.includes('--giu');

/* ffmpeg/ffprobe SIDECAR CỦA KHO, không phải của máy: đó là binary mà app thật sự chạy, và bộ
   encoder của nó đổi theo BẢN — tới 31/08 KHÔNG có libx264 (chỉ `h264_videotoolbox`), bản GPL v3
   nay thì có — một chi tiết đủ để một lệnh chép từ nơi khác về chết ngay dòng đầu. Cùng lý lẽ
   với `dung-fixture.sh` của harness. */
const FFMPEG = join(APP_DIR, 'src-tauri/binaries/ffmpeg-aarch64-apple-darwin');
const FFPROBE = join(APP_DIR, 'src-tauri/binaries/ffprobe-aarch64-apple-darwin');

/**
 * NĂM NHÁNH. `fixture` là 'den' (giây đầu đen, `start_time` 0) hay 'editlist' (`start_time`
 * 0,166 — clip điện thoại quay dọc). Mô tả đầy đủ từng nhánh ở đầu `app/public/tu-kiem.js`.
 *
 * `mong` là KỲ VỌNG, và hai nhánh kỳ vọng KHÔNG có khung là cố ý:
 *   · `truoc` là ĐỐI CHỨNG ÂM — nó xanh nghĩa là phép đo không phân biệt được bản sửa với bản
 *     chưa sửa, tức cả bảng số vô giá trị.
 *   · `moc0` là CÁI LỖ mà `SAN_MOI_GIAY` sinh ra để vá. Ngày nào nó tự có khung thì hằng số ấy
 *     mất căn cứ và phải ĐO LẠI (§B), chứ không phải mừng.
 */
const NHANH = [
  { nhanh: 'truoc', fixture: 'den', mong: 'khong-khung' },
  { nhanh: 'sau', fixture: 'den', mong: 'co-khung-sang' },
  { nhanh: 'moc0-editlist', fixture: 'editlist', mong: 'khong-khung' },
  { nhanh: 'san-editlist', fixture: 'editlist', mong: 'co-khung' },
  { nhanh: 'sau-cors', fixture: 'den', mong: 'co-khung-sang' },
];

/** Reference column: numbers MEASURED once on a self-built WKWebView harness.
    The printed table puts both columns side by side — that is the whole point. */
const HARNESS = {
  truoc: 'rs 1 · KHÔNG khung · hồng 1,000',
  sau: 'rs 4 · luma 90,28 / cực 254',
  'moc0-editlist': 'rs 4 · seeked · KHÔNG khung',
  'san-editlist': 'rs 4 · CÓ khung',
  'sau-cors': '(harness không có nhánh này — CORS chỉ tồn tại ở asset protocol thật)',
};

const HAN_GIAY = Number(process.env.SKY_SELFTEST_TIMEOUT_S || 120);

/**
 * ⚠ NÉM, KHÔNG `process.exit`. Bẫy đã trả giá ngay trong lượt dựng gate này (29/08): bản đầu gọi
 * `process.exit(1)` từ bên trong khối `try`, mà `process.exit` KHÔNG chạy `finally` — nên mỗi lần
 * gate ĐỎ là một sân tạm mang hai fixture 1080×1920 nằm lại trong `/var/folders`, và một tiến
 * trình app có thể không bị `SIGKILL`. Đúng cái §O cấm, và nó chỉ lộ ra ở nhánh đỏ — nhánh mà
 * người viết gate ít chạy nhất. Ném lên `main().catch` là đường DUY NHẤT đi qua `finally`.
 */
function chet(msg) {
  throw new Error(msg);
}

function ff(args, ten) {
  const r = spawnSync(FFMPEG, args, { encoding: 'utf8' });
  if (r.status !== 0) chet(`ffmpeg hỏng khi dựng ${ten}: ${r.stderr || r.error}`);
}

/** Builds the two fixtures with exactly the shapes and numbers of the harness measurement — only the same
    fixture makes the two columns comparable. 6 s is DELIBERATE: `mocKhungDaiDien(6 s, 12 samples)` = 3.25 s,
    well inside the BRIGHT part. */
function dungFixture(thuMuc) {
  const den = join(thuMuc, 'fixture-1s-den.mp4');
  const editlist = join(thuMuc, 'fixture-editlist.mp4');
  ff([
    '-y', '-hide_banner', '-loglevel', 'error',
    '-f', 'lavfi', '-i', 'color=c=black:s=1080x1920:r=30:d=1',
    '-f', 'lavfi', '-i', 'color=c=0x505050:s=1080x1920:r=30:d=5',
    '-filter_complex',
    '[1:v]drawbox=x=800:y=1700:w=61:h=61:color=white@1.0:t=fill[b];[0:v][b]concat=n=2:v=1:a=0[v]',
    '-map', '[v]', '-c:v', 'h264_videotoolbox', '-b:v', '4M', '-pix_fmt', 'yuv420p',
    '-g', '30', '-movflags', '+faststart', den,
  ], 'fixture-1s-den.mp4');
  ff(['-y', '-hide_banner', '-loglevel', 'error', '-itsoffset', '0.166', '-i', den,
    '-c', 'copy', '-movflags', '+faststart', editlist], 'fixture-editlist.mp4');

  // ĐỐI CHỨNG: `start_time` của bản edit list PHẢI khác 0. Nếu ffmpeg đổi hành vi và nó về 0 thì
  // nhánh `moc0-editlist` lặng lẽ đo một thứ khác, và bảng số nói dối mà không ai biết.
  const st = spawnSync(FFPROBE, ['-v', 'error', '-select_streams', 'v:0',
    '-show_entries', 'stream=start_time', '-of', 'csv=p=0', editlist], { encoding: 'utf8' });
  const stNum = Number(String(st.stdout).trim());
  if (!(stNum > 0.05)) {
    chet(`fixture edit list có start_time = ${st.stdout.trim()} (cần > 0,05) — nhánh moc0 sẽ đo sai`);
  }
  return { den, editlist, startTime: stNum };
}

function timApp() {
  // R09: chọn binary qua `chonBinary` (một chủ với mọi người lái bản cài) — chỉ nhận SKY_APP_PATH; `app` là ĐƯỜNG THẬT.
  try {
    return chonBinary('check:tukiem:app', { bien: [],
      goiY: 'gate này chỉ có nghĩa SAU `tauri build` (cùng cửa với check:bundle).\n'
        + '  Ví dụ: SKY_APP_PATH="/private/tmp/sky-build/app/src-tauri/target/release/bundle/macos/SKY Engine.app"' });
  } catch (e) { return chet(e.message); }
}

/** Biên nhận của lượt chạy (R09) — gán trong `main`, nối vào dòng tổng kết. */
let bn = null;

function codesignXanh(app) {
  const r = spawnSync('codesign', ['-v', '--strict', app], { encoding: 'utf8' });
  return { ok: r.status === 0, out: (r.stderr || r.stdout || '').trim() };
}

async function main() {
  const { app, bin } = timApp();
  bn = inBienNhan('check:tukiem:app', app ? 'ban-cai' : 'binary-dev', bin);
  const san = mkdtempSync(join(tmpdir(), 'sky-tukiem-'));
  const raJson = join(san, 'ket-qua.json');
  let con = null;

  try {
    console.log(`▸ .app     ${app}`);
    console.log(`▸ sân tạm  ${san}`);

    // Seal TRƯỚC khi chạy — để một seal vốn đã vỡ từ trước không bị đổ oan cho lượt chạy này.
    const sealTruoc = codesignXanh(app);

    const fx = dungFixture(san);
    console.log(`▸ fixture  6 s · 1080×1920 · giây đầu đen · edit list start_time=${fx.startTime}`);

    // MỖI NHÁNH MỘT FILE — xem bẫy thứ ba ở đầu file.
    const dsFixture = NHANH.map(({ nhanh, fixture }) => {
      const dich = join(san, `fx-${nhanh}.mp4`);
      copyFileSync(fixture === 'den' ? fx.den : fx.editlist, dich);
      return { nhanh, path: dich };
    });

    const env = {
      ...process.env,
      SKY_SELFTEST: '1',
      SKY_SELFTEST_OUT: raJson,
      SKY_SELFTEST_FIXTURE: JSON.stringify(dsFixture),
      SKY_SELFTEST_TIMEOUT_S: String(Math.max(30, HAN_GIAY - 20)),
    };

    console.log(`▸ chạy     ${bin} (SKY_SELFTEST=1, hạn ${HAN_GIAY} s)`);
    const loi = [];
    con = soHuu(spawn(bin, [], { env, stdio: ['ignore', 'pipe', 'pipe'], detached: true }));
    con.stdout.on('data', (d) => loi.push(String(d)));
    con.stderr.on('data', (d) => loi.push(String(d)));

    const batDau = Date.now();
    let thoat = null;
    con.on('exit', (code) => { thoat = code; });
    while (Date.now() - batDau < HAN_GIAY * 1000) {
      if (existsSync(raJson)) break;
      if (thoat !== null) break;
      await new Promise((r) => setTimeout(r, 300));
    }
    // Nhịp nghỉ: app ghi file rồi mới thoát (120 ms trong `tukiem.rs`) — đọc ngay là có thể bắt
    // được lúc `rename` chưa xong trên một máy đang bận.
    await new Promise((r) => setTimeout(r, 400));

    const kq = docKetQua(raJson, 'check:tukiem:app', (k) => k.nhanh, () => {
      console.error(loi.join(''));
      console.error(`  (chờ tối đa ${HAN_GIAY} s · mã thoát app: ${thoat})`);
    });
    if (GIU) console.log(`▸ giữ lại  ${raJson}`);

    const sealSau = codesignXanh(app);

    bang(kq, { thoat, sealTruoc, sealSau, log: loi.join('') });
  } finally {
    // §O: không để một tiến trình app nào sống sót qua lượt chạy này, dù script chết kiểu gì.
    giet(con);
    if (!GIU) { try { rmSync(san, { recursive: true, force: true }); } catch { /* kệ */ } }
  }
}

function bang(kq, phu) {
  const phep = [];
  const P = (ten, ok, chiTiet) => phep.push({ ten, ok, chiTiet });

  if (!kq.ok) {
    console.error(JSON.stringify(kq, null, 2));
    /* stderr của app đi kèm NGAY ở nhánh này (06/09). Trước đây nó chỉ được in khi bảng số dựng
       xong rồi mới có phép đỏ — tức đúng ca «không đo được gì» thì lại không in gì, và hai lượt
       chẩn đoán sai vừa rồi đều bắt đầu từ chỗ đó. Dòng `[tukiem] lái webview sang …` một mình nó
       đã tách được «app không khởi động nổi» khỏi «trang đo chạy rồi mà kẹt». */
    console.error('\n── stderr của app ──\n' + phu.log);
    chet(`chế độ tự kiểm báo hỏng: ${kq.loi}`);
  }

  const mt = kq.moiTruong || {};
  console.log('');
  console.log('══ MÔI TRƯỜNG ĐO (trong webview của .app) ══════════════════════════════════════');
  console.log(`  bản              ${kq.ban}   release=${kq.release}   ${kq.giay}s`);
  console.log(`  engine           ${mt.webkit ? 'WebKit (WKWebView)' : 'KHÔNG PHẢI WebKit'}`);
  console.log(`  URL trang        ${mt.url}`);
  console.log(`  src mẫu          ${mt.srcMau}`);
  console.log(`  fetch(asset)     ${JSON.stringify(mt.fetchAsset)}`);
  console.log(`  canvas đọc được  ${mt.canvasDocDuoc}`);
  console.log(`  blob: dựng được  ${mt.blobUrlDuoc}`);
  console.log(`  CSP thẻ meta     ${mt.cspMeta === null ? '(không có — Tauri gắn CSP bằng HEADER)' : mt.cspMeta}`);
  const moc = kq.mocKeoTha || {};
  console.log(`  móc kéo-thả      ${moc.daCai ? `ĐÃ CÀI trên lớp ${moc.lop}` : `KHÔNG CÀI ĐƯỢC — ${moc.lyDo}`}`);

  console.log('');
  console.log('══ BẢNG SỐ · webview trong .app  ↔  WKWebView tự dựng ══════════════════════════');
  console.log('  nhánh            | rs | ct    | hồng  | luma   | cực | rVFC  | harness 29/08');
  console.log('  -----------------|----|-------|-------|--------|-----|-------|---------------');
  for (const n of kq.nhanh) {
    const rvfc = n.rvfcBan ? `${n.rvfcBan.t}ms` : (n.rvfcCo ? 'im' : 'KHÔNG');
    const luma = n.luma === null ? (n.loiDoc || '?') : n.luma.toFixed(2);
    console.log(`  ${n.nhanh.padEnd(16)} | ${String(n.rsCuoi).padEnd(2)} | ${String(n.ctCuoi).padEnd(5)} `
      + `| ${n.hongConLai === null ? '  ?  ' : String(n.hongConLai).padEnd(5)} | ${String(luma).padEnd(6)} `
      + `| ${String(n.lumaCuc ?? '?').padEnd(3)} | ${rvfc.padEnd(5)} | ${HARNESS[n.nhanh] || ''}`);
  }
  console.log('');

  const byName = Object.fromEntries(kq.nhanh.map((n) => [n.nhanh, n]));

  /* ── PHÉP THỬ ────────────────────────────────────────────────────────────────────────────── */

  // A. Đo ĐÚNG CHỖ. Một `file://` hay `http://localhost:5174` ở đây nghĩa là cả bảng số nói về
  //    một app khác — đây là phép quan trọng nhất và nó phải đứng đầu.
  const gt = (kq.nhanh[0] || {}).giaoThuc;
  P('đi qua asset protocol thật (không phải file:// / dev server)',
    gt === 'asset:' || gt === 'http:' && String(mt.srcMau).includes('asset.localhost'),
    `giao thức = ${gt}, src = ${mt.srcMau}`);
  P('chạy trong WKWebView, không phải Chrome', mt.webkit === true, `ua = ${mt.ua}`);
  P('là bản build release', kq.release === true, `release = ${kq.release}`);

  // B. CSP không chặn phép đo. Nếu chặn thì đó là phát hiện đáng giá — và nó phải làm gate ĐỎ
  //    chứ không phải làm bảng số trống một cách im lặng.
  P('CSP/asset protocol không làm canvas nhiễm (getImageData đọc được)',
    mt.canvasDocDuoc === true && kq.nhanh.every((n) => !String(n.loiDoc || '').startsWith('read:')),
    kq.nhanh.map((n) => `${n.nhanh}:${n.loiDoc || 'ok'}`).join(' · '));
  P('connect-src cho fetch range lên asset protocol',
    !!(mt.fetchAsset && (mt.fetchAsset.status === 206 || mt.fetchAsset.status === 200)),
    JSON.stringify(mt.fetchAsset));

  // C. CHÍNH MÓN NỢ. `requestVideoFrameCallback` là trọng tài (§L-5 điều 3), `hongConLai` là ô
  //    duy nhất tách «khung đen» khỏi «không có khung».
  P('rVFC có mặt trong webview của .app', kq.nhanh.every((n) => n.rvfcCo === true),
    kq.nhanh.map((n) => `${n.nhanh}:${n.rvfcCo}`).join(' '));

  for (const { nhanh, mong } of NHANH) {
    const n = byName[nhanh];
    if (!n) { P(`nhánh ${nhanh} có chạy`, false, 'thiếu trong kết quả'); continue; }
    const co = n.hongConLai === 0;
    if (mong === 'khong-khung') {
      P(`[đối chứng] ${nhanh}: KHÔNG có khung — bệnh tái hiện được`, co === false,
        `hồng còn lại = ${n.hongConLai}, rVFC ${n.rvfcBan ? 'BẮN' : 'im'}`);
    } else {
      P(`${nhanh}: CÓ khung thật`, co === true, `hồng còn lại = ${n.hongConLai}`);
      P(`${nhanh}: rVFC bắn (khung ĐÃ được trình ra)`, !!n.rvfcBan, JSON.stringify(n.rvfcBan));
      P(`${nhanh}: readyState 4`, n.rsCuoi === 4, `rs = ${n.rsCuoi}`);
      if (mong === 'co-khung-sang') {
        P(`${nhanh}: khung KHÔNG đen (luma > 1)`, typeof n.luma === 'number' && n.luma > 1,
          `luma = ${n.luma}`);
      }
    }
  }

  /* C-bis. MÓC KÉO-THẢ ĐÃ CÀI (29/08) — phép này sinh ra từ một bug đã ra tới tay Đại ca.
     Bản 3.8 phát hành với móc `performDragOperation:` KHÔNG cài được: `keotha.rs` tra lớp bằng
     tên `WryWebView`, mà `define_class!` của objc2 0.6.4 đăng ký tên
     `wry::wkwebview::class::wry_web_view::WryWebView0.55.1`. Cả tính năng «thả nhiều video» chết
     câm, và KHÔNG MỘT GATE NÀO đỏ — vì `cargo test` không dựng nổi một webview, còn cú kéo thật
     của Finder thì máy không dựng được. Phép dưới đây là chỗ trống ấy được lấp: nó chạy trong
     bản `.app` thật, hỏi chính mã đã chạy `setup`, và đỏ ngay giây thứ nhất nếu móc trượt.

     NÓ KHÔNG THAY MỘT CÚ KÉO THẬT: nó khẳng định móc ĐÃ ĐƯỢC CÀI LÊN ĐÚNG LỚP, không khẳng định
     Finder giao đủ N path (phần ấy `cargo test` đo trên pasteboard thật, và mắt người đo nốt).
     Tên lớp được IN RA để lần wry nâng cấp sau, người đọc thấy ngay tên mới thay vì đoán. */
  P('móc kéo-thả ĐÃ CÀI trong bản .app (thả nhiều file gom đủ N path)',
    moc.daCai === true,
    moc.daCai ? `lớp = ${moc.lop}` : `lý do = ${moc.lyDo} — thả nhiều video sẽ chỉ vào MỘT`);
  P('móc cài lên lớp của wry, KHÔNG phải WKWebView của Apple',
    moc.daCai === true && typeof moc.lop === 'string' && moc.lop !== 'WKWebView',
    `lớp = ${moc.lop}`);

  // D. §K12 — lượt chạy này không được phá seal của chính bản .app đang đo.
  P('codesign của .app còn nguyên sau lượt chạy (§K12)',
    phu.sealSau.ok || !phu.sealTruoc.ok,
    phu.sealTruoc.ok ? `trước: xanh · sau: ${phu.sealSau.ok ? 'xanh' : phu.sealSau.out}`
      : `seal ĐÃ vỡ từ trước lượt chạy (${phu.sealTruoc.out}) — không đổ cho phép đo này`);
  P('app tự thoát (không để tiến trình mồ côi, §O)', phu.thoat === 0 || phu.thoat === null,
    `mã thoát = ${phu.thoat}`);

  let do_ = 0;
  for (const p of phep) {
    console.log(`  ${p.ok ? '✓' : '✗'} ${p.ten}${p.ok ? '' : `\n      ${p.chiTiet}`}`);
    if (!p.ok) do_++;
  }
  console.log('');
  console.log(`check:tukiem:app — ${phep.length} phép thử · ${do_} ✗${nhanNguoiChay(bn)}`);
  if (do_) {
    console.error('\n── stderr của app ──\n' + phu.log);
    // `process.exitCode`, KHÔNG `process.exit` — xem chú thích ở `chet()`: thoát ngay tại đây là
    // bỏ qua `finally` của `main`, tức bỏ lại sân tạm và (tệ hơn) một tiến trình app còn sống.
    process.exitCode = 1;
  }
}

main().catch((e) => {
  console.error(`✗ ${e && e.message ? e.message : e}`);
  process.exitCode = 1;
});
