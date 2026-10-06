#!/usr/bin/env node
/**
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * NGƯỜI LÁI GATE `check:design:covedom` — CỌ TAB THIẾT KẾ, ĐO TRÊN CÂY MOUNT Y HỆT `main.tsx`
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 *
 * VÌ SAO CÓ GATE THỨ TƯ CHO CỌ, KHI ĐÃ CÓ `cove:that` (Chrome) · `cove:app` (bản cài) ·
 * `check:retouch:cove` (jsdom) · `check:retouch:nhipve`. Vì cả bốn cùng mù đúng một chỗ, và Boss
 * đã trả giá bằng một buổi sáng: 08/09 cọ tab Thiết kế KHÔNG VẼ ĐƯỢC trên cả ba loại tài liệu
 * trong khi bốn gate trên XANH hết.
 *
 *   · KHÔNG BÀN ĐO NÀO MOUNT `<App>` DƯỚI `React.StrictMode`. `main.tsx` thì có. StrictMode của
 *     bản DEV chạy mount → cleanup → mount, và LƯỢT DỌN ấy là thứ đã giết mặt vẽ: `CanvasSky`
 *     dọn bằng `host.replaceChildren()`, bốc luôn lớp DOM của React (mặt vẽ · gióng · pill · ô
 *     sửa chữ) ra khỏi cây; React chỉ nhớ node chứ không theo dõi DOM nên không cắm lại.
 *     Tổ hợp «React DEV + StrictMode» — đúng thứ `npm run desktop` chạy mỗi ngày — chưa từng có
 *     gate nào đi qua: bàn Chrome là React dev NHƯNG không StrictMode, gate bản cài có
 *     StrictMode NHƯNG trên React release (nơi StrictMode không nhân đôi effect).
 *   · VÀ CẢ BỐN CHẤM ĐIỂM BẰNG STORE, KHÔNG BẰNG PIXEL: «hit-test trúng mặt vẽ · 1 nét · 1 bước
 *     undo · lệch < 1 %» vẫn đúng được khi màn hình trắng trơn. Câu Boss hỏi là câu về màn hình.
 *
 * Gate này vá đúng hai chỗ ấy: bàn dựng bằng `?nghiemngat=1` (xem `ban-can.tsx`), và bảng phép
 * hỏi PIXEL trên canvas Fabric, kèm ĐỐI CHỨNG DƯƠNG cùng lượt (`src/tukiem/coveDom.ts`).
 *
 * VÌ SAO KHÔNG DỰNG NGƯỜI LÁI THỨ HAI: `scripts/retouch/chrome/chay-ban-can.mjs` đã lo trọn phần
 * khó (vite riêng cổng, hồ sơ Chrome tạm, CDP trần, dọn theo §O, luật ĐỎ «hàng nào mang khoá
 * `loi`»). File này chỉ là mấy dòng nối — cùng cách `chay-cove-that.mjs` đã làm — cộng một tầng
 * canh TĨNH giữ cho chính cái bàn không lặng lẽ mù trở lại.
 *
 * CỔNG RIÊNG (5196/9333) để chạy song song được với `do:chrome` và `cove:that`.
 */
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const APP = resolve(HERE, '..', '..');
const LAI = join(APP, 'scripts', 'retouch', 'chrome', 'chay-ban-can.mjs');
/** Dấu hiệu «bảng đo ĐÃ chạy» — người lái in đúng chuỗi này ngay trước khi in bảng. */
const DAU_DA_DO = 'BẢNG ĐO';

/* ══ TẦNG CANH TĨNH — GIỮ CHO BÀN ĐO KHÔNG MÙ TRỞ LẠI ═══════════════════════════════════════
   Gate động bên dưới chỉ có nghĩa khi bàn dựng ĐÚNG hình dạng của app thật. Ba câu này rẻ, chạy
   trước khi tốn một giây nào của Chrome, và mỗi câu chỉ tên đúng thứ đã hỏng lần trước. */
function boChuThich(ma) {
  return ma.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/^[ \t]*\/\/.*$/gm, ' ');
}

function canhTinh() {
  const doc = (p) => boChuThich(readFileSync(join(APP, p), 'utf8'));
  const main = doc('src/main.tsx');
  const ban = doc('scripts/retouch/chrome/ban-can.tsx');
  const sky = doc('src/components/design/CanvasSky.tsx');
  const lai = doc('scripts/retouch/chrome/chay-ban-can.mjs');
  const xau = [];

  /* 0. MẮT XÍCH ĐƯA `nghiemngat=1` TỚI TRANG — thêm sau lượt phản biện 08/09.
        Ba câu dưới đây canh `main.tsx` và `ban-can.tsx`; nhưng thứ THẬT SỰ dán tham số vào URL
        lại nằm ở `chay-ban-can.mjs`, một file DÙNG CHUNG cho mọi mũi Chrome và ngoài tầm canh cũ.
        Dựng lại được: bỏ đúng dòng nối `DO_CHROME_QUERY` ⇒ bàn mount TRẦN ⇒ gate báo 3/3 XANH
        trong khi lỗi COVE nằm nguyên trong mã. Đây là belt; dây thắt thật là phép ĐẾM LƯỢT DỌN
        chạy trong trang (`ban-can.tsx` → `window.__SO_LUOT_DON__` → `coveDom.kiemTraTienDe`). */
  if (!/DO_CHROME_QUERY/.test(lai) || !/const truyVan[^\n]*\$\{them\}/.test(lai)) {
    xau.push('chay-ban-can.mjs không còn nối `DO_CHROME_QUERY` vào URL bàn cân — `nghiemngat=1` không tới trang, bàn mount TRẦN và gate này xanh giả');
  }

  /* 1. Tiền đề của cả gate: app THẬT mount dưới StrictMode. Ngày nào `main.tsx` bỏ StrictMode thì
        gate này không còn đo đúng thứ nó tưởng — phải đỏ để người sửa biết, không được im. */
  if (!/StrictMode/.test(main)) {
    xau.push('src/main.tsx KHÔNG còn mount <App> trong React.StrictMode — tiền đề của gate này mất, xem lại cả bàn đo');
  }
  /* 2. Bàn đo có dựng được đúng hình dạng ấy không. */
  if (!/nghiemngat/.test(ban) || !/StrictMode/.test(ban) || !/ErrorBoundary/.test(ban)) {
    xau.push('ban-can.tsx mất nhánh `?nghiemngat=1` (StrictMode + ErrorBoundary) — bàn đo lại mount một cây khác app thật');
  }
  /* 3. Tripwire chỉ đích danh bản hồi quy: quét sạch con của một node REACT trong lượt dọn.
        Phép ĐỘNG bên dưới mới là phép quyết định; câu này chỉ để lỗi cũ không quay lại lặng lẽ
        qua một đường khác (copy-paste sang component design thứ ba chẳng hạn). */
  if (/hostRef|host\b/.test(sky) && /host\.replaceChildren\s*\(/.test(sky)) {
    xau.push('CanvasSky.tsx lại dọn bằng `host.replaceChildren()` — host là node của React, quét sạch nó là bốc mất mặt vẽ (xem khối chú thích ở lượt dọn)');
  }
  return xau;
}

function chay() {
  return new Promise((xong) => {
    let daDo = false;
    const con = spawn(process.execPath, [LAI], {
      cwd: APP,
      stdio: ['inherit', 'pipe', 'pipe'],
      env: {
        ...process.env,
        /* Hai ảnh là đủ: gate này hỏi hình học + pixel, không đo độ mượt. */
        N: process.env.N ?? '2',
        NCLIP: process.env.NCLIP ?? '1',
        PORT: process.env.PORT ?? '5196',
        CDP_PORT: process.env.CDP_PORT ?? '9333',
        DO_CHROME_QUERY: 'nghiemngat=1',
        DO_CHROME_BIEU: "(await import('/src/tukiem/coveDom.ts')).chay()",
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

const hong = canhTinh();
if (hong.length) {
  console.error('✗ canh tĩnh của bàn đo ĐỎ — chưa chạy Chrome:');
  for (const h of hong) console.error(`  · ${h}`);
  process.exit(1);
}
console.log('✓ canh tĩnh: main.tsx mount dưới StrictMode · bàn đo dựng được đúng hình dạng ấy · CanvasSky không quét sạch host');

/* THỬ LẠI ĐÚNG MỘT LẦN, VÀ CHỈ KHI BẢNG ĐO CHƯA HỀ CHẠY — cùng lý lẽ `chay-cove-that.mjs`: lần
   đầu chạm một module mới, vite dừng lại gom dependency rồi BẮT trang nạp lại, và ngữ cảnh
   `Runtime.evaluate` đang bay bị huỷ. Đó là một lượt phải bỏ, không phải một kết quả. Điều kiện
   `!daDo` giữ cho phép thử lại này KHÔNG BAO GIỜ che được một cú đỏ thật. */
const lan1 = await chay();
if (lan1.ma === 0 || lan1.daDo) process.exit(lan1.ma);
console.error('  [lai] lượt chạy chết trước khi có bảng đo (vite gom dependency lần đầu?) — chạy lại một lần');
const lan2 = await chay();
process.exit(lan2.ma);
