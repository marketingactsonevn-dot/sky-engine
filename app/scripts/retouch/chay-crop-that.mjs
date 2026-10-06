#!/usr/bin/env node
/**
 * NGƯỜI LÁI CỦA GATE `check:retouch:crop:that` — mười dòng nối `src/tukiem/cropCo.ts` vào người
 * lái Chrome đã có (`scripts/retouch/chrome/chay-ban-can.mjs`). Anh em sinh đôi của
 * `scripts/design/chay-cove-that.mjs`, và CỐ Ý dùng lại nguyên người lái ấy: vite dev riêng cổng,
 * hồ sơ Chrome tạm, `--headless=new`, CDP trần, giết theo NHÓM tiến trình ở `finally` (§O), và
 * luật ĐỎ «hàng nào mang khoá `loi` là cả lượt chạy hỏng».
 *
 * VÌ SAO CÓ GATE NÀY khi đã có `check:retouch:crop:app` (bản cài): bản cài phải chạy trong hạn
 * giờ của `tukiem.rs`, nên bảng ở đó giữ ba phép tiêu biểu. Ở đây không có hạn ấy, nên chạy ĐỦ
 * sáu phép biến đổi × ba cỡ giao diện × năm cây cọ + Undo/Redo + đối chứng đỏ — xem `cropCo.chay`.
 * Hai gate hỏi cùng một câu trên cùng một hàm; không gate nào được phép thay gate kia.
 *
 * `N=2 NCLIP=1`: bàn cân mặc định dựng 300 ảnh + 200 clip để ĐO ĐỘ MƯỢT. Gate này hỏi một câu
 * hình học — hai tấm ảnh là đủ. CỔNG RIÊNG (5196/9330) để chạy song song với hai gate Chrome kia.
 */
import { spawn } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const LAI = join(HERE, 'chrome', 'chay-ban-can.mjs');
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
        PORT: process.env.PORT ?? '5196',
        CDP_PORT: process.env.CDP_PORT ?? '9330',
        DO_CHROME_BIEU: "(await import('/src/tukiem/cropCo.ts')).chay()",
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
 * THỬ LẠI ĐÚNG MỘT LẦN, VÀ CHỈ KHI BẢNG ĐO CHƯA HỀ CHẠY — cùng lý do (và cùng chốt `!daDo`) với
 * `chay-cove-that.mjs`: lần đầu chạm một module mới, vite dừng lại gom dependency rồi BẮT trang
 * nạp lại, và ngữ cảnh `Runtime.evaluate` đang bay bị huỷ. Đó là một lượt phải bỏ, không phải
 * một kết quả. Hàng `loi` nào cũng đi SAU khi bảng đã in, nên phép thử lại này không che được
 * một cú đỏ thật.
 */
const lan1 = await chay();
if (lan1.ma === 0 || lan1.daDo) process.exit(lan1.ma);
console.error('  [lai] lượt chạy chết trước khi có bảng đo (vite gom dependency lần đầu?) — chạy lại một lần');
const lan2 = await chay();
process.exit(lan2.ma);
