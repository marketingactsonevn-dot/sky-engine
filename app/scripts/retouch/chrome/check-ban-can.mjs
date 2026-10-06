#!/usr/bin/env node
/**
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * GHIM HỢP ĐỒNG CỦA BÀN CÂN `do:chrome` — `check:bancan` (mũi BÀN-CÂN, 30/08/2026)
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * VÌ SAO CÓ FILE NÀY. Ngày 30/08, `ban-can.tsx` dựng `<App>` thật nhưng KHÔNG nhập
 * `src/index.css`. Nó không đỏ, không cảnh báo, không thiếu một dòng nào trong bảng — nó chỉ in
 * ra số của một app KHÔNG CÓ BỐ CỤC. Cùng lệnh, cùng cửa sổ 1512×945: không CSS → 53 lượt vẽ +
 * «Maximum update depth» ⇒ màn lỗi; có CSS → 4 lượt vẽ, hội tụ ngay. Hai mũi suýt đi tới hai
 * kết luận sai ngược nhau, và cả một bảng đo (§5-ĐO.1) phải rút lại.
 *
 * Bài học: MỘT MÁY ĐO KHÔNG CÓ MÁY CANH LÀ MỘT MÁY ĐO SẼ TRÔI. `do:chrome` không phải gate (số
 * của nó trôi theo tải máy — xem §5-ĐO), nên nó không có ai canh; file này là cái canh ấy, và
 * nó chạy trong ~50 ms không cần Chrome, không cần vite, không cần gì cả.
 *
 * NÓ KHÔNG ĐO GÌ. Nó chỉ canh cho ĐƯỜNG ĐO còn nguyên, đúng bốn câu hỏi:
 *   1. Bàn cân có nạp ĐỦ mọi CSS mà `main.tsx` nạp không — đọc từ CHÍNH `main.tsx` chứ không
 *      giữ một danh sách chép tay (danh sách chép tay là thứ đẻ ra sai lệch). Thêm một file CSS
 *      thứ hai vào app mà quên bàn cân ⇒ gate này đỏ ngay hôm ấy.
 *   2. Đối chứng âm của bàn cân (`tuKiemCSS`) còn sống và còn được GỌI — nó là thứ làm cho việc
 *      gỡ dòng nhập CSS thành một cú ĐỎ ngay lập tức thay vì một bảng số đẹp mà sai.
 *   3. Bốn tên mà `tuKiemCSS` thăm dò có thật trong `src/index.css` — một phép thử thăm dò một
 *      class không tồn tại là một phép thử luôn xanh.
 *   4. Hai selector `data-*` mà bàn cân CHÉP từ `VideoPlayer.tsx` chưa lệch — cùng hạng nguy
 *      hiểm với ba hằng số chép của `check:tukiem`.
 */
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const doc = (p) => readFileSync(p, 'utf8');

let so = 0;
const loi = [];
function P(ten, ok, chiTiet = '') {
  so += 1;
  if (!ok) loi.push(`${ten}${chiTiet ? `\n      ${chiTiet}` : ''}`);
}

/* ── Bốn file phải có mặt; thiếu một cái là mọi phép dưới vô nghĩa. ─────────────────────────── */
const F = {
  ban: join(APP, 'scripts/retouch/chrome/ban-can.tsx'),
  lai: join(APP, 'scripts/retouch/chrome/chay-ban-can.mjs'),
  html: join(APP, 'do-chrome.html'),
  main: join(APP, 'src/main.tsx'),
  css: join(APP, 'src/index.css'),
  player: join(APP, 'src/cut/components/VideoPlayer.tsx'),
};
for (const [ten, p] of Object.entries(F)) {
  P(`file ${ten} có mặt (${p.replace(APP, 'app')})`, existsSync(p));
}
if (loi.length) {
  for (const l of loi) console.error(`  ✗ ${l}`);
  console.error(`\ncheck:bancan — ${so} phép thử · ${loi.length} ✗`);
  process.exit(1);
}
const ban = doc(F.ban);
const lai = doc(F.lai);
const html = doc(F.html);
const main = doc(F.main);
const css = doc(F.css);
const player = doc(F.player);

/**
 * BỎ CHÚ THÍCH TRƯỚC KHI SOÁT — cái bẫy đã cắn ngay lượt thử đầu của chính gate này.
 *
 * Bản đầu tìm `import '…css'` trên mã THÔ. Đối chứng âm của gate (bình luận dòng nhập CSS lại
 * rồi chạy) vẫn XANH, vì `// import '../../../src/index.css';` khớp y hệt dòng thật. Một gate
 * mà một dấu `//` đủ để qua mặt thì nó canh chữ chứ không canh mã. Mọi phép soi cấu trúc dưới
 * đây chạy trên bản ĐÃ BỎ chú thích; `[^:'"`]` trước `//` để không nuốt nhầm `http://`.
 */
const boChuThich = (ma) =>
  ma.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/[^\n]*/gm, '$1');
const banMa = boChuThich(ban);
const mainMa = boChuThich(main);

/* ── 1 · BÀN CÂN NẠP ĐỦ MỌI CSS CỦA `main.tsx` ─────────────────────────────────────────────
   So bằng ĐƯỜNG DẪN ĐÃ GIẢI, không bằng chuỗi: `main.tsx` viết `'./index.css'` còn bàn cân
   viết `'../../../src/index.css'` — hai chuỗi khác nhau chỉ cùng một file. */
/* Neo vào ĐẦU DÒNG (`^…$` với cờ `m`), không tìm giữa dòng: cái bẫy thứ hai của gate này là
   chính câu báo lỗi của `tuKiemCSS` — nó chứa chuỗi «import "../../../src/index.css"» trong một
   string, và một phép tìm giữa dòng đọc câu ấy thành một lời nhập thật. Một dòng `import` thật
   luôn đứng một mình ở cột 0. */
const nhapCss = (mã, thuMuc) =>
  [...mã.matchAll(/^[ \t]*import\s+['"]([^'"]+\.css)['"];?[ \t]*$/gm)].map((m) =>
    resolve(thuMuc, m[1]),
  );
const cssApp = nhapCss(mainMa, dirname(F.main));
const cssBan = nhapCss(banMa, dirname(F.ban));

P('main.tsx có nhập ít nhất một stylesheet', cssApp.length > 0,
  'không nhập cái nào thì phép đối chiếu dưới đây thành rỗng và luôn xanh — vô nghĩa');
for (const p of cssApp) {
  P(`bàn cân nhập ${p.replace(APP, 'app')} — đúng file app thật nhập`, cssBan.includes(p),
    'một bàn cân thiếu CSS của app là một bàn cân ĐO MỘT APP KHÁC (§5-ĐO.2)');
}

/* ── 2 · ĐỐI CHỨNG ÂM CỦA CHÍNH BÀN CÂN CÒN SỐNG VÀ CÒN ĐƯỢC GỌI ───────────────────────────
   Có hàm mà không ai gọi thì nó là mã chết, và một đối chứng âm chết còn tệ hơn không có:
   nó làm người đọc yên tâm. */
P('ban-can.tsx định nghĩa `tuKiemCSS()`', /function\s+tuKiemCSS\s*\(/.test(banMa));
P('`tuKiemCSS()` NÉM khi CSS không sống (không chỉ cảnh báo)',
  /function\s+tuKiemCSS[\s\S]*?throw new Error\(/.test(banMa),
  'cảnh báo suông sẽ bị cuộn qua và bảng số sai vẫn được trích');
const thanDungBan = banMa.slice(banMa.indexOf('async function dungBan'));
P('`dungBan()` GỌI `tuKiemCSS()` trước khi dựng cây', /tuKiemCSS\s*\(\s*\)/.test(thanDungBan),
  'một đối chứng âm không ai gọi là một đối chứng âm không tồn tại');
P('ban-can.tsx gọi `initUiScale()` như main.tsx (nó ghi font-size của <html> ⇒ là bố cục)',
  /initUiScale\s*\(\s*\)/.test(banMa) && /initUiScale/.test(mainMa));

/* ── 3 · BỐN TÊN THĂM DÒ CÓ THẬT TRONG `src/index.css` ──────────────────────────────────────
   Thăm dò một class không tồn tại là một phép thử luôn xanh — đúng hình dạng «bản chép lệch»
   mà `check:tukiem` canh cho trang tự kiểm. */
const THAM_DO = [
  ['--color-canvas', /--color-canvas\s*:/, 'token @theme của chính src/index.css'],
  ['h-app-shell', /@utility\s+h-app-shell\b/, '@utility viết tay — chỉ file này có'],
];
for (const [ten, re, vi] of THAM_DO) {
  P(`\`${ten}\` có thật trong src/index.css (${vi})`, re.test(css));
  P(`tuKiemCSS thăm dò \`${ten}\``, banMa.includes(ten));
}
P('tuKiemCSS thăm dò `flex` và `overflow-hidden` (hai trụ bố cục của §5-ĐO.2)',
  /thu\('flex'\)/.test(banMa) && /thu\('overflow-hidden'\)/.test(banMa));
P('tuKiemCSS đọc overflowX chứ không đọc shorthand `overflow`',
  /overflowX/.test(banMa) && !/cs\.overflow\b/.test(banMa),
  'getComputedStyle(...).overflow là chuỗi gộp hay đổi mặt — so bằng nó là so một thứ trôi');

/* ── 4 · HAI SELECTOR CHÉP TỪ `VideoPlayer.tsx` CHƯA LỆCH ───────────────────────────────────
   Đối chứng hình học của bàn cân đứng trên đúng hai `data-*` này. Đổi tên chúng trong
   VideoPlayer mà quên bàn cân ⇒ đối chứng in «(khong-thay)» và không ai để ý. */
for (const sel of ['data-stage-area', 'data-overlay-stage']) {
  P(`\`${sel}\` còn trong VideoPlayer.tsx`, player.includes(sel));
  P(`đối chứng hình học của bàn cân dùng \`${sel}\``, banMa.includes(`[${sel}]`));
}
P('ban-can.tsx có hàm `hinhHoc()` và bảng đo in hàng `hinh-hoc-fastcut`',
  /function\s+hinhHoc\s*\(/.test(banMa) && banMa.includes('hinh-hoc-fastcut'));

/* ── 5 · ĐƯỜNG CHẠY CỦA NGƯỜI LÁI CÒN NỐI ĐÚNG ─────────────────────────────────────────────── */
P('do-chrome.html nạp đúng module bàn cân', boChuThich(html).includes('/scripts/retouch/chrome/ban-can.tsx'));
P('người lái mở đúng do-chrome.html', lai.includes('do-chrome.html'));
/* Một máy đo không đỏ được thì cái tự kiểm bên trong nó chỉ là trang trí: người lái BẮT mọi
   ngoại lệ thành một hàng `loi` trong bảng, nên nếu nó vẫn `exit 0` thì «BÀN CÂN KHÔNG CÓ CSS»
   trôi qua như một lượt chạy thành công. */
P('người lái thoát ĐỎ khi bảng có hàng `loi`',
  /hangLoi[\s\S]{0,400}throw new Error/.test(boChuThich(lai)),
  'không có cửa này thì `npm run do:chrome` báo xanh cho một lượt đo đã hỏng');
const pkg = JSON.parse(doc(join(APP, 'package.json')));
P('package.json có script do:chrome', !!pkg.scripts['do:chrome']);
P('package.json có script check:bancan', !!pkg.scripts['check:bancan']);

/* ── Kết ───────────────────────────────────────────────────────────────────────────────────── */
if (loi.length) {
  for (const l of loi) console.error(`  ✗ ${l}`);
  console.error(`\ncheck:bancan — ${so} phép thử · ${loi.length} ✗`);
  process.exit(1);
}
console.log(`✓ check:bancan — ${so} phép thử · 0 ✗`);
