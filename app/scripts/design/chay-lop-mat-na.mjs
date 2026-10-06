#!/usr/bin/env node
/**
 * NGƯỜI LÁI `check:design:mask:that` — bàn đo PIXEL của mặt nạ lớp + hiệu ứng theo hình (HM-RT-29,
 * 24/09/2026) trong CHROME THẬT (`src/tukiem/lopMatNa.ts`, M1–M8). Cùng khuôn `chay-layer-pro.mjs`:
 * nối vào người lái sẵn có `scripts/retouch/chrome/chay-ban-can.mjs` (vite riêng cổng, hồ sơ Chrome
 * tạm, CDP, dọn sạch, luật ĐỎ «hàng nào mang khoá `loi`»).
 *
 * CỔNG RIÊNG của các bàn Thiết kế (5410/9410) — đặt PORT/CDP_PORT khác khi chạy song song một bàn khác.
 */
import { spawn } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const LAI = join(HERE, '..', 'retouch', 'chrome', 'chay-ban-can.mjs');
const DAU_DA_DO = 'BẢNG ĐO';
/* Đường nạp viết NGUYÊN VĂN trong chuỗi (không `${…}`) để `check:export-chet` thấy `chay` có người dùng. */
const BIEU = "(await import('/src/tukiem/lopMatNa.ts')).chay()";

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

/* Thử lại ĐÚNG MỘT LẦN khi bảng đo chưa hề chạy (vite gom dependency lần đầu) — `!daDo` giữ cho lần
   thử lại không che một cú đỏ thật (cùng luật `chay-layer-pro.mjs`). */
const lan1 = await chay();
if (lan1.ma === 0 || lan1.daDo) process.exit(lan1.ma);
console.error('  [lai] lượt chạy chết trước khi có bảng đo (vite gom dependency lần đầu?) — chạy lại một lần');
const lan2 = await chay();
process.exit(lan2.ma);
