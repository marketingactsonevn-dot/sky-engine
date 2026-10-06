#!/usr/bin/env node
/**
 * NGƯỜI LÁI `check:design:psd:that` — bàn đo PIXEL của lượt nhập PSD (HM-RT-36) trong CHROME THẬT
 * (`src/tukiem/nhapPsd.ts`, N1–N5). Cùng khuôn `chay-lop-mat-na.mjs`: nối vào người lái sẵn có
 * `scripts/retouch/chrome/chay-ban-can.mjs` (vite riêng cổng, hồ sơ Chrome tạm, CDP, dọn sạch, luật ĐỎ «hàng nào
 * mang khoá `loi`»).
 *
 *   npm run check:design:psd:that
 *   PSD_THAT=<file danh sách đường dẫn .psd> node scripts/design/chay-nhap-psd.mjs   (bàn đo N4 trên PSD thật)
 *
 * N4 chép tạm các PSD thật vào `public/__psd_do/` (git bỏ qua `app/public/__*`) để vite phục vụ, và XOÁ ở `finally`
 * — file của người khác (Photoshop/Apple) không bao giờ vào kho.
 *
 * CỔNG RIÊNG của các bàn Thiết kế (5410/9410) — đặt PORT/CDP_PORT khác khi chạy song song một bàn khác.
 */
import { spawn } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const APP = resolve(HERE, '..', '..');
const LAI = join(HERE, '..', 'retouch', 'chrome', 'chay-ban-can.mjs');
const DAU_DA_DO = 'BẢNG ĐO';
const TAM = join(APP, 'public', '__psd_do');

const psdThat = [];
if (process.env.PSD_THAT) {
  mkdirSync(TAM, { recursive: true });
  const ds = readFileSync(process.env.PSD_THAT, 'utf8').split('\n').filter(Boolean);
  ds.forEach((f, i) => {
    const ten = `${String(i).padStart(3, '0')}-${basename(f).replace(/[^\w.@-]/g, '_')}`;
    copyFileSync(f, join(TAM, ten));
    psdThat.push(ten);
  });
}
const tuyChon = JSON.stringify({ psdThat, boN5: process.env.PSD_BO_N5 === '1' });

function chay() {
  return new Promise((xong) => {
    let daDo = false;
    const con = spawn(process.execPath, [LAI], {
      cwd: APP,
      stdio: ['inherit', 'pipe', 'pipe'],
      env: {
        ...process.env,
        N: process.env.N ?? '2',
        NCLIP: process.env.NCLIP ?? '1',
        PORT: process.env.PORT ?? '5410',
        CDP_PORT: process.env.CDP_PORT ?? '9410',
        /* Đường nạp viết NGUYÊN VĂN (không `${…}`) để `check:export-chet` thấy `chay` có người dùng. */
        DO_CHROME_BIEU: `(await import('/src/tukiem/nhapPsd.ts')).chay(${tuyChon})`,
      },
    });
    const nhin = (dong, ra) => {
      if (String(dong).includes(DAU_DA_DO)) daDo = true;
      ra.write(dong);
    };
    con.stdout.on('data', (d) => nhin(d, process.stdout));
    con.stderr.on('data', (d) => nhin(d, process.stderr));
    con.on('exit', (ma) => xong({ ma: ma ?? 1, daDo }));
  });
}

let ma = 1;
try {
  /* Thử lại ĐÚNG MỘT LẦN khi bảng đo chưa hề chạy (vite gom dependency lần đầu) — `!daDo` giữ cho lần thử lại
     không che một cú đỏ thật (cùng luật `chay-layer-pro.mjs`). */
  const lan1 = await chay();
  ma = lan1.ma;
  if (lan1.ma !== 0 && !lan1.daDo) {
    console.error('  [lai] lượt chạy chết trước khi có bảng đo (vite gom dependency lần đầu?) — chạy lại một lần');
    ma = (await chay()).ma;
  }
} finally {
  if (psdThat.length) rmSync(TAM, { recursive: true, force: true });
}
process.exit(ma);
