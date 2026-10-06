#!/usr/bin/env node
/**
 * NGƯỜI LÁI CỦA GATE `check:design:gioihan` — mười dòng nối `src/tukiem/gioiHanDesign.ts` vào
 * người lái Chrome đã có (`scripts/retouch/chrome/chay-ban-can.mjs`). Cùng khuôn với
 * `chay-cove-that.mjs`, và cùng lý do: cái sẵn có đã lo trọn phần khó và phần dễ sai — vite dev
 * riêng cổng (`strictPort`, không cướp 5174 của Boss), hồ sơ Chrome TẠM, `--headless=new`, CDP
 * trần, in `console.log` của trang ra terminal, giết theo NHÓM tiến trình ở `finally` (§O), và
 * luật ĐỎ «hàng nào mang khoá `loi` là cả lượt chạy hỏng». Chép lại 200 dòng ấy là dựng một bản
 * sẽ lệch — đúng thứ `check:bancan` sinh ra để chặn.
 *
 * BÀN ĐO NÀY CANH CÁI GÌ:
 *   · D1 — chia dải: bóng/quầng thò qua đường ghép có bị `skipOffscreen` cull không.
 *     ĐỐI CHỨNG ĐỎ chạy ngay trong lượt (bản sao vòng lặp dải, bật lại cull): 336 px ở ca nhẹ,
 *     11 102 px maxΔ 230 ở ca nặng. Có bản sửa: 0.
 *   · D2 — `opacity < 1` + sơn chồng: khung xem (có cache) vs đường xuất (không cache) có ra
 *     hai ảnh khác nhau không. ĐỐI CHỨNG ĐỎ: 3 587…12 480 px. Có bản sửa: 0.
 *     Kèm hàng D2.8 canh chính bản sửa KHÔNG mua một vết mờ nào ở khổ 5000×5000.
 *   · D3 — baseline chữ Fabric vs line-box CSS: KHÔNG sửa, chỉ ghi số (bước dòng khớp 0,01 px;
 *     độ dời dọc hằng số đổi cả DẤU theo phông: −5,43 % → +4,83 % cỡ chữ).
 *
 * `N=2 NCLIP=1`: bàn cân mặc định dựng 300 ảnh + 200 clip để ĐO ĐỘ MƯỢT. Gate này không đo mượt,
 * nó hỏi câu về pixel của lớp design — hai tấm ảnh là đủ. CỔNG RIÊNG (5198/9332) để chạy được
 * song song với `do:chrome` và với `check:design:cove:that` (5197/9331).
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
        PORT: process.env.PORT ?? '5198',
        CDP_PORT: process.env.CDP_PORT ?? '9332',
        DO_CHROME_BIEU: "(await import('/src/tukiem/gioiHanDesign.ts')).chay()",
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
 * THỬ LẠI ĐÚNG MỘT LẦN, VÀ CHỈ KHI BẢNG ĐO CHƯA HỀ CHẠY — cùng lý do đã ghi ở `chay-cove-that.mjs`:
 * lần đầu chạm một module mới, vite dừng lại gom dependency rồi BẮT trang nạp lại, ngữ cảnh
 * `Runtime.evaluate` đang bay bị huỷ. Đó là một lượt phải bỏ, không phải một kết quả. Điều kiện
 * `!daDo` giữ cho phép thử lại này KHÔNG BAO GIỜ che được một cú đỏ thật: hàng `loi` nào cũng đi
 * sau khi bảng đã in.
 */
const lan1 = await chay();
if (lan1.ma === 0 || lan1.daDo) process.exit(lan1.ma);
console.error('  [lai] lượt chạy chết trước khi có bảng đo (vite gom dependency lần đầu?) — chạy lại một lần');
const lan2 = await chay();
process.exit(lan2.ma);
