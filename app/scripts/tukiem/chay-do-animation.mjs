#!/usr/bin/env node
/**
 * NGƯỜI LÁI CỦA GATE `check:animation` — mười dòng nối `scripts/tukiem/doAnimation.ts` vào người
 * lái Chrome đã có (`scripts/retouch/chrome/chay-ban-can.mjs`), đúng khuôn
 * `scripts/design/chay-cove-that.mjs`.
 *
 * VÌ SAO KHÔNG DỰNG NGƯỜI LÁI THỨ HAI: cái sẵn có đã lo trọn phần khó và phần dễ sai — vite dev
 * riêng cổng (`strictPort`, không cướp 5174 của Boss), hồ sơ Chrome TẠM, `--headless=new`, CDP
 * trần, in `console.log` của trang ra terminal, giết theo NHÓM tiến trình ở `finally` (§O), và
 * luật ĐỎ «hàng nào mang khoá `loi` là cả lượt chạy hỏng». Chép lại 200 dòng ấy là dựng một bản
 * sẽ lệch — đúng thứ `check:bancan` sinh ra để chặn.
 *
 * VÌ SAO PHẢI LÀ CHROME, KHÔNG PHẢI jsdom: `check:pin` đo timer/rAF trong jsdom và tự khai vùng
 * mù ở đầu `scripts/retouch/do-pin.ts` — jsdom không chạy cascade Tailwind, nên `animate-spin`
 * và `animate-pulse` vô hình ở đó. `document.getAnimations()` chỉ có câu trả lời thật trong một
 * engine có cascade + compositor. And NOT measured inside the `.app`: the WKWebView of an uncomposited
 * window stalls both rAF and rVFC, and every number then describes THE WINDOW (§C-39 of `docs/BAY-NATIVE.md`).
 *
 * `N=1 NCLIP=1`: bàn cân mặc định dựng 300 ảnh + 200 clip để đo ĐỘ MƯỢT. Gate này hỏi một câu
 * đếm — «lúc rảnh còn cái gì đang quay» — và câu ấy không cần một lô lớn; mỗi giây không dựng là
 * một giây gate chạy nhanh hơn. NCLIP=1 chứ không 0 để timeline Fast Cut vẫn có một thẻ thật mà
 * mount (một workspace rỗng thì «im» một cách vô nghĩa — xem cột `node` của ANI-01).
 *
 * CỔNG RIÊNG 5195/9329: đang có người dùng 5196/9330 (`chay-crop-that`), 5197/9331
 * (`chay-cove-that`), 5198/9332 (`chay-do-pb-chrome`), 5199/9333 (`chay-ban-can`), 5209/9349
 * (`check-tieudiem-hop`). Cổng riêng để gate này chạy song song được với cả năm.
 *
 * KHÔNG chép phần liên kết mềm trong `public/` của `chay-do-pb-chrome.mjs`: gate này không cần
 * một file tài sản nào, và một dòng dọn dẹp thừa là một cửa cho rác chui vào bản cài.
 */
import { spawn } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { soHuu } from './_nguoilai.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const APP = resolve(HERE, '..', '..');
const LAI = join(APP, 'scripts', 'retouch', 'chrome', 'chay-ban-can.mjs');
/** Dấu hiệu «bảng đo ĐÃ chạy» — người lái in đúng chuỗi này ngay trước khi in bảng. */
const DAU_DA_DO = 'BẢNG ĐO';

function chay() {
  return new Promise((xong) => {
    let daDo = false;
    /* SỞ HỮU (25/09): `detached` + `soHuu` ⇒ người lái này chết kiểu gì (Ctrl-C, SIGTERM, `alarm`) cũng kéo con theo. Tín
       hiệu dọn là SIGTERM, KHÔNG SIGKILL: con là một người lái node giữ Chrome ở nhóm RIÊNG, phải để nó kịp giết Chrome. */
    const con = soHuu(spawn(process.execPath, [LAI], {
      cwd: APP,
      stdio: ['inherit', 'pipe', 'pipe'],
      detached: true,
      env: {
        ...process.env,
        N: process.env.N ?? '1',
        NCLIP: process.env.NCLIP ?? '1',
        PORT: process.env.PORT ?? '5195',
        CDP_PORT: process.env.CDP_PORT ?? '9329',
        DO_CHROME_BIEU: "(await import('/scripts/tukiem/doAnimation.ts')).chay()",
      },
    }), 'SIGTERM');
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
 * THỬ LẠI TỚI BA LẦN, VÀ CHỈ KHI BẢNG ĐO CHƯA HỀ CHẠY.
 *
 * HAI THỨ GIẾT MỘT LƯỢT CHẠY TRƯỚC KHI NÓ KỊP LÀ MỘT KẾT QUẢ, và cả hai đều không phải câu trả
 * lời về app:
 *   · lần đầu chạm một module mới, vite dừng lại gom dependency rồi BẮT trang nạp lại — `import()`
 *     đang bay chết với «Failed to fetch dynamically imported module»;
 *   · BẤT KỲ AI LƯU MỘT FILE TRONG `app/` giữa lượt chạy, vite bắn full-reload, và CDP trả thẳng
 *     `{"error":{"code":-32000,"message":"Inspected target navigated or closed"}}` — người lái
 *     chết ở `kq.result` là undefined. Đo được đúng chuyện này lúc 01:36 ngày 08/09: hai lượt
 *     liên tiếp chết vì một agent khác đang ghi `scripts/check-ghi-nguon.mjs` cùng lúc, còn lượt
 *     thứ ba (không ai ghi gì) in bảng đầy đủ. Một cổng đỏ vì có người bấm ⌘S là một cổng không
 *     ai tin, và người ta sẽ gỡ nó ra khỏi `check:tatca` chứ không sửa mã.
 *
 * Điều kiện `!daDo` là cái chốt giữ cho phép thử lại này KHÔNG BAO GIỜ che được một cú đỏ thật:
 * người lái in `BẢNG ĐO` TRƯỚC khi ném vì hàng `loi`, nên một lượt đã đỏ thì `daDo === true` và
 * mã thoát của nó đi thẳng ra ngoài, không được chạy lại lần nào.
 */
const TOI_DA = 3;
let ma = 1;
for (let i = 1; i <= TOI_DA; i += 1) {
  const luot = await chay();
  ma = luot.ma;
  if (luot.ma === 0 || luot.daDo) break;
  if (i < TOI_DA) {
    console.error(
      `  [lai] lượt ${i}/${TOI_DA} chết TRƯỚC khi có bảng đo (vite gom dependency, hoặc ai đó vừa`
      + ' lưu một file trong app/ ⇒ full-reload) — chạy lại',
    );
  } else {
    console.error(`  [lai] ${TOI_DA} lượt liền không ra nổi bảng đo — đây là hỏng THẬT, không phải nhiễu`);
  }
}
process.exit(ma);
