#!/usr/bin/env node
/**
 * NGƯỜI LÁI CỦA PHÉP ĐO P-B TRONG CHROME — cùng khuôn với `scripts/design/chay-cove-that.mjs`:
 * mượn trọn người lái Chrome đã có (`scripts/retouch/chrome/chay-ban-can.mjs`) và chỉ đưa cho nó
 * một biểu thức để chạy trong trang.
 *
 * ═══ VÌ SAO PHÉP ĐO NÀY KHÔNG CHẠY ĐƯỢC TRONG BẢN `.app` ═════════════════════════════════════
 * The first attempt inside the `.app` returned ALL ZEROS — even `rafDung`, which cannot be 0 when the
 * page itself runs a `requestAnimationFrame` loop. Căn nguyên: chế độ tự kiểm
 * KHÔNG hiện cửa sổ, và WKWebView treo cả `requestAnimationFrame` LẪN
 * `requestVideoFrameCallback` cho trang không được composite. rVFC chính là thứ đăng playhead
 * vào store (`VideoPlayer` › `PUBLISH_INTERVAL_MS`, nhịp 66 ms). Không composite ⇒ không nhịp ⇒ không commit.
 * Những số 0 ấy nói về CÁI CỬA SỔ, không nói gì về cái app — đọc chúng như một kết luận về
 * `VideoPlayer` là tự lừa mình.
 *
 * Chrome `--headless=new` có compositor thật, nên cả hai nhịp đều chạy. Và hai câu hỏi P-B là
 * câu hỏi về LUỒNG ĐIỀU KHIỂN JS của chính mã ta viết — «vòng có tự hẹn lại khi dừng không», «một
 * giây phát thì store bị ghi mấy lần» — chứ không phải câu hỏi về engine. Chỗ đo đúng là đây.
 *
 * ═══ FILE NGUỒN ══════════════════════════════════════════════════════════════════════════════
 * Dùng file THẬT trong `Asset Use For Testing` (Boss chỉ định). Mặc định lấy bản 1080p ~104 MB
 * chứ KHÔNG lấy bản 4K 636 MB: headless Chrome giải mã 4K bằng phần mềm, và một trình giải mã
 * không theo kịp thời gian thực sẽ trình ÍT khung hơn ⇒ ít rVFC hơn ⇒ số commit ĐẸP GIẢ. Kết quả
 * có kèm `khungHinh` (videoWidth×videoHeight) để đọc lại được điều kiện đo. Đổi bằng `PB_VIDEO=`.
 *
 * Vite chỉ phục vụ trong gốc `app/`, còn thư mục tài sản nằm NGOÀI nó — nên đặt một LIÊN KẾT MỀM
 * trong `public/` rồi xoá ở `finally`. Xoá cả ở đầu lượt: một lượt trước chết giữa chừng không
 * được để lại rác trong `public/` (rác ở đó sẽ chui vào bản cài).
 */
import { spawn } from 'node:child_process';
import { existsSync, readdirSync, rmSync, statSync, symlinkSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { soHuu } from './_nguoilai.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const APP = resolve(HERE, '..', '..');
const LAI = join(APP, 'scripts', 'retouch', 'chrome', 'chay-ban-can.mjs');
const KHO = resolve(APP, '..', 'Asset Use For Testing');
const LIEN_KET = join(APP, 'public', '_pb_test.mp4');
const DAU_DA_DO = 'BẢNG ĐO';

function chonVideo() {
  if (process.env.PB_VIDEO) {
    const p = resolve(process.env.PB_VIDEO);
    if (!existsSync(p)) throw new Error(`PB_VIDEO không tồn tại: ${p}`);
    return p;
  }
  if (!existsSync(KHO)) throw new Error(`không thấy thư mục tài sản: ${KHO}`);
  const uu = join(KHO, 'Test Video00002.mp4');
  if (existsSync(uu)) return uu;
  const ds = readdirSync(KHO)
    .filter((f) => f.toLowerCase().endsWith('.mp4'))
    .map((f) => ({ p: join(KHO, f), b: statSync(join(KHO, f)).size }))
    .sort((a, b) => b.b - a.b);
  if (!ds.length) throw new Error(`không có .mp4 nào trong ${KHO}`);
  return ds[0].p;
}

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
        NCLIP: process.env.NCLIP ?? '0',
        PORT: process.env.PORT ?? '5198',
        CDP_PORT: process.env.CDP_PORT ?? '9332',
        DO_CHROME_BIEU: "(await import('/src/cut/tukiem/doPB.tsx')).chayPBChrome()",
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

const don = () => { try { rmSync(LIEN_KET, { force: true }); } catch { /* rác cũ, kệ */ } };

don();
const video = chonVideo();
console.log(`▸ nguồn  ${video} (${(statSync(video).size / 1048576).toFixed(1)} MB)`);
symlinkSync(video, LIEN_KET);
// Đường tín hiệu (`soHuu` ⇒ `process.exit(130)`) không qua `finally` dưới — liên kết vẫn phải đi khỏi `public/`.
process.on('exit', don);
/* `process.exit()` TRONG `try` thì `finally` KHÔNG chạy — đã ăn tiền ngay lượt đầu: liên kết mềm
   ở lại trong `public/`, tức là ở lại trong BẢN CÀI. Nên tính mã thoát trước, dọn, rồi mới thoát. */
let ma = 1;
try {
  const lan1 = await chay();
  if (lan1.ma === 0 || lan1.daDo) {
    ma = lan1.ma;
  } else {
    console.error('  [lai] lượt chạy chết trước khi có bảng đo (vite gom dependency lần đầu?) — chạy lại một lần');
    ma = (await chay()).ma;
  }
} finally {
  don();
}
process.exit(ma);
