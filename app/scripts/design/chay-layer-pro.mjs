#!/usr/bin/env node
/**
 * NGƯỜI LÁI `check:design:layerpro:that` — bàn đo PIXEL của bảng Layer chuyên nghiệp (LAYER-PRO,
 * 24/09/2026) trong CHROME THẬT. Chỉ là mấy dòng nối vào người lái sẵn có
 * `scripts/retouch/chrome/chay-ban-can.mjs` (vite riêng cổng, hồ sơ Chrome tạm, CDP, dọn sạch, luật
 * ĐỎ «hàng nào mang khoá `loi`») — cùng cách `chay-gioihan.mjs` đã làm.
 *
 *   npm run check:design:layerpro:that                  (P1–P8, `src/tukiem/layerPro.ts`)
 *   LAYERPRO_BIEU=vantay node scripts/design/chay-layer-pro.mjs
 *        (vân tay IDENTITY xuyên phiên bản, `src/tukiem/layerProVanTay.ts` — chép file ấy sang một
 *         bản mã cũ rồi chạy cùng lệnh để so từng dòng)
 *
 * CỔNG RIÊNG (5410/9410) để chạy song song được với các bàn Chrome khác.
 */
import { spawn } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const LAI = join(HERE, '..', 'retouch', 'chrome', 'chay-ban-can.mjs');
const DAU_DA_DO = 'BẢNG ĐO';
/* Đường nạp viết NGUYÊN VĂN trong chuỗi (không `${…}`) để `check:export-chet` thấy `chay` có người dùng. */
const BIEU = process.env.LAYERPRO_BIEU === 'vantay'
  ? "(await import('/src/tukiem/layerProVanTay.ts')).chay()"
  : "(await import('/src/tukiem/layerPro.ts')).chay()";

function chay() {
  return new Promise((xong) => {
    let daDo = false;
    const con = spawn(process.execPath, [LAI], {
      cwd: resolve(HERE, '..', '..'),
      stdio: ['inherit', 'pipe', 'pipe'],
      env: {
        ...process.env,
        N: process.env.N ?? '2',
        NCLIP: process.env.NCLIP ?? '1',
        PORT: process.env.PORT ?? '5410',
        CDP_PORT: process.env.CDP_PORT ?? '9410',
        DO_CHROME_BIEU: BIEU,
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

/* Thử lại ĐÚNG MỘT LẦN khi bảng đo chưa hề chạy (vite gom dependency lần đầu rồi nạp lại trang) —
   cùng luật `chay-gioihan.mjs`: điều kiện `!daDo` giữ cho lần thử lại không che một cú đỏ thật. */
const lan1 = await chay();
if (lan1.ma === 0 || lan1.daDo) process.exit(lan1.ma);
console.error('  [lai] lượt chạy chết trước khi có bảng đo (vite gom dependency lần đầu?) — chạy lại một lần');
const lan2 = await chay();
process.exit(lan2.ma);
