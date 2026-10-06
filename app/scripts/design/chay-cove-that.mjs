#!/usr/bin/env node
/**
 * NGƯỜI LÁI CỦA GATE `check:design:cove:that` — mười dòng nối `scripts/design/cove-that.ts` vào
 * người lái Chrome đã có (`scripts/retouch/chrome/chay-ban-can.mjs`).
 *
 * VÌ SAO KHÔNG DỰNG NGƯỜI LÁI THỨ HAI: cái sẵn có đã lo trọn phần khó và phần dễ sai — vite dev
 * riêng cổng (`strictPort`, không cướp 5174 của Đại ca), hồ sơ Chrome TẠM, `--headless=new`,
 * CDP trần, in `console.log` của trang ra terminal, giết theo NHÓM tiến trình ở `finally` (§O),
 * và luật ĐỎ «hàng nào mang khoá `loi` là cả lượt chạy hỏng». Chép lại 200 dòng ấy là dựng một
 * bản sẽ lệch — đúng thứ `check:bancan` sinh ra để chặn.
 *
 * `N=2 NCLIP=1`: bàn cân mặc định dựng 300 ảnh + 200 clip để ĐO ĐỘ MƯỢT. Gate này không đo mượt,
 * nó hỏi một câu hình học — hai tấm ảnh là đủ, và mỗi giây không dựng là một giây gate chạy
 * nhanh hơn. CỔNG RIÊNG (5197/9331) để chạy được song song với `do:chrome`.
 */
import { spawn } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const LAI = join(HERE, '..', 'retouch', 'chrome', 'chay-ban-can.mjs');
/** Dấu hiệu «bảng đo ĐÃ chạy» — người lái in đúng chuỗi này ngay trước khi in bảng. */
const DAU_DA_DO = 'BẢNG ĐO';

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
        PORT: process.env.PORT ?? '5197',
        CDP_PORT: process.env.CDP_PORT ?? '9331',
        DO_CHROME_BIEU: "(await import('/src/tukiem/coveThat.ts')).chay()",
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

/**
 * THỬ LẠI ĐÚNG MỘT LẦN, VÀ CHỈ KHI BẢNG ĐO CHƯA HỀ CHẠY.
 *
 * Lần đầu chạm một module mới, vite dừng lại gom dependency rồi BẮT trang nạp lại — ngữ cảnh
 * `Runtime.evaluate` đang bay bị huỷ và người lái chết trước khi in được dòng nào. Đó là một
 * lượt chạy phải bỏ, không phải một kết quả. Điều kiện `!daDo` là cái chốt giữ cho phép thử lại
 * này KHÔNG BAO GIỜ che được một cú đỏ thật: hàng `loi` nào cũng đi sau khi bảng đã in.
 */
const lan1 = await chay();
if (lan1.ma === 0 || lan1.daDo) process.exit(lan1.ma);
console.error('  [lai] lượt chạy chết trước khi có bảng đo (vite gom dependency lần đầu?) — chạy lại một lần');
const lan2 = await chay();
process.exit(lan2.ma);
