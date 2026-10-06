#!/usr/bin/env node
/**
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * GATE `check:design:cove:app` — CỌ TAB THIẾT KẾ, ĐO TRONG WEBVIEW CỦA BẢN CÀI (mũi R3-CỌ, 05/09)
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 *
 * VÌ SAO CÓ FILE NÀY khi đã có `check:design:cove:that` (Chrome). Lệnh vòng 3: «Tái hiện trong
 * bản CÀI 2.4» và «Không được coi việc khởi động lại dev server hay dựng lại cache phụ thuộc là
 * bằng chứng đã sửa lỗi của bản cài.» Chrome + vite dev KHÔNG có ba thứ mà bẫy §L nói là đủ để
 * lật ngược một kết luận: CSP của Tauri, asset protocol thật, bản build release. Với hồi quy này
 * thứ ba quan trọng nhất — bệnh nằm ở thứ tự DOM giữa cây React và canvas Fabric NẠP ĐỘNG, mà
 * trong bản dựng chunk Fabric là một file khác về vào một thời điểm khác.
 *
 * NÓ DÙNG LẠI NGUYÊN CƠ CHẾ `check:tukiem:app` (29/08): `SKY_SELFTEST=1` ⇒ app không mở giao
 * diện, nó lái webview `main` sang trang đo rồi nộp JSON qua `tu_kiem_ket_qua`. Khác đúng một
 * biến — `SKY_SELFTEST_TRANG=/index.html?kichban=cove` — vì thứ phải đo là `<App>` THẬT.
 *
 * KHÔNG DỰNG FIXTURE, KHÔNG SPAWN ENGINE: tài liệu đo là BLANK CANVAS (xem `chayBanCai()` trong
 * `src/tukiem/coveThat.ts`). Nên gate này nhẹ hơn hẳn `chay-tu-kiem.mjs` — không ffmpeg, không
 * file tạm nào ngoài một JSON.
 *
 * §K12 — CHẠY MỘT APP ĐÃ KÝ CÓ THỂ PHÁ SEAL. Chế độ tự kiểm không spawn Python nên nó không
 * chạm vào bundle; gate vẫn KIỂM LẠI bằng `codesign -v` trước và sau thay vì tin lời nhau.
 * §O — MÁY ĐẠI CA LÀ MÁY SẢN XUẤT: tiến trình app bị giết chắc chắn ở `finally`.
 *
 * DÙNG:
 *   SKY_APP_PATH="…/SKY Engine.app" npm run check:design:cove:app
 *   … --giu   giữ lại JSON để soi tay
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { chanManHinhKhoa, docKetQua } from './_manhinh.mjs';
import { chonBinary, giet, inBienNhan, nhanNguoiChay, soHuu } from './_nguoilai.mjs';

chanManHinhKhoa('check:design:cove:app'); // §L-13: màn khoá thì bản cài nộp kết quả RỖNG — dừng trước khi dựng gì

const GIU = process.argv.includes('--giu');
/** Hạn của NGƯỜI GỌI. Trong Rust có một hạn riêng, đặt thấp hơn — thắt lưng và dây đeo. */
const HAN_GIAY = Number(process.env.COVE_APP_HAN ?? 180);

function chet(msg) {
  console.error(`✗ ${msg}`);
  process.exit(1);
}

function timApp() {
  // R09: một cửa chọn binary (`chonBinary`) — `app` là ĐƯỜNG THẬT của bản cài được hỏi.
  try {
    return chonBinary('check:design:cove:app', { bien: [],
      goiY: 'Gate này chỉ có nghĩa SAU `tauri build` (cùng cửa với check:bundle).\n'
        + '  Ví dụ: SKY_APP_PATH="app/src-tauri/target/release/bundle/macos/SKY Engine.app"' });
  } catch (e) { return chet(e.message); }
}

/** Biên nhận của lượt chạy (R09) — gán trong `main`, nối vào dòng tổng kết. */
let bn = null;

const codesignXanh = (app) => {
  const r = spawnSync('codesign', ['-v', '--strict', app], { encoding: 'utf8' });
  return { ok: r.status === 0, out: (r.stderr || r.stdout || '').trim() };
};

async function main() {
  const { app, bin } = timApp();
  bn = inBienNhan('check:design:cove:app', app ? 'ban-cai' : 'binary-dev', bin);
  const san = mkdtempSync(join(tmpdir(), 'sky-cove-'));
  const raJson = join(san, 'ket-qua.json');
  let con = null;
  try {
    console.log(`▸ .app     ${app}`);
    const sealTruoc = codesignXanh(app);
    const env = {
      ...process.env,
      SKY_SELFTEST: '1',
      SKY_SELFTEST_OUT: raJson,
      SKY_SELFTEST_TRANG: '/index.html?kichban=cove',
      SKY_SELFTEST_TIMEOUT_S: String(Math.max(30, HAN_GIAY - 20)),
    };
    console.log(`▸ chạy     ${bin} (SKY_SELFTEST=1, trang ?kichban=cove, hạn ${HAN_GIAY} s)`);
    const log = [];
    con = soHuu(spawn(bin, [], { env, stdio: ['ignore', 'pipe', 'pipe'], detached: true }));
    con.stdout.on('data', (d) => log.push(String(d)));
    con.stderr.on('data', (d) => log.push(String(d)));

    const batDau = Date.now();
    let thoat = null;
    con.on('exit', (ma) => { thoat = ma; });
    while (Date.now() - batDau < HAN_GIAY * 1000) {
      if (existsSync(raJson) || thoat !== null) break;
      await new Promise((r) => setTimeout(r, 300));
    }
    // App ghi file rồi mới thoát (120 ms trong `tukiem.rs`) — đọc ngay có thể bắt được lúc
    // `rename` chưa xong trên một máy đang bận.
    await new Promise((r) => setTimeout(r, 400));
    const kq = docKetQua(raJson, 'check:design:cove:app', (k) => k.bang, () => {
      console.error(log.join(''));
      console.error(`  (chờ tối đa ${HAN_GIAY} s · mã thoát app: ${thoat})`);
    });
    const sealSau = codesignXanh(app);
    if (GIU) console.log(`▸ giữ lại  ${raJson}`);

    const mt = kq.moiTruong ?? {};
    console.log('');
    console.log('══ MÔI TRƯỜNG ĐO (trong webview của .app) ══════════════════════════════════════');
    console.log(`  engine           ${mt.webkit ? 'WebKit (WKWebView)' : 'KHÔNG PHẢI WebKit'}`);
    console.log(`  URL trang        ${mt.url}`);
    console.log(`  CSP thẻ meta     ${mt.cspMeta === null ? '(không có — Tauri gắn CSP bằng HEADER)' : mt.cspMeta}`);
    console.log(`  node trong cây   ${mt.node}`);
    console.log(`  canvas Fabric    ${mt.canvasFabric}   (0 = Fabric KHÔNG nạp ⇒ mọi hàng dưới nói về app khác)`);
    console.log(`  seal codesign    trước ${sealTruoc.ok ? 'XANH' : 'ĐỎ'} · sau ${sealSau.ok ? 'XANH' : 'ĐỎ'}`);
    console.log('');
    console.log('══ BẢNG PHÉP ══════════════════════════════════════════════════════════════════');
    const bang = Array.isArray(kq.bang) ? kq.bang : [];
    for (const h of bang) {
      const { phep, loi, ...con2 } = h;
      console.log(`  ${loi ? '✗' : '✓'} ${phep}`);
      console.log(`      ${JSON.stringify(con2)}`);
      if (loi) console.log(`      LỖI: ${loi}`);
    }
    console.log('');

    const hong = bang.filter((h) => h.loi);
    if (!kq.ok || hong.length) chet(`cọ tab Thiết kế ĐỎ trong bản cài — ${hong.length}/${bang.length} phép hỏng${kq.loi ? ` (${kq.loi})` : ''}`);
    if (!bang.length) chet('trang đo không nộp phép nào — xem stderr của app');
    if (!mt.canvasFabric) chet('Fabric KHÔNG nạp trong bản cài ⇒ `CanvasSky` chưa từng mount, bảng trên vô nghĩa');
    if (sealTruoc.ok && !sealSau.ok) chet(`seal codesign VỠ sau lượt chạy: ${sealSau.out}`);
    console.log(`✓ cọ tab Thiết kế XANH trong bản cài — ${bang.length} phép, ${kq.giay}s${nhanNguoiChay(bn)}`);
  } finally {
    giet(con);
    if (!GIU) { try { rmSync(san, { recursive: true, force: true }); } catch { /* kệ */ } }
  }
}

main().catch((e) => chet(String(e?.stack ?? e)));
