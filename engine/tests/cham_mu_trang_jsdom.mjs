#!/usr/bin/env node
/**
 * Lái TRANG CHẤM MÙ THẬT (index.html do `cham_mu.py dung` sinh) trong jsdom, nối với máy phục vụ THẬT —
 * ca 11 của `engine/tests/test_cham_mu.py` (gate `check:bench:chammu`). Không chạy riêng.
 *
 *   node cham_mu_trang_jsdom.mjs <url máy phục vụ> <thư mục app (để nạp jsdom)>
 *
 * Kịch bản (Boss bấm phím): bắt đầu → cặp 1 «←» rồi «→» (hai tiêu chí) → cặp 2 «↓ ↓» → các cặp sau «← ←»
 * → màn cuối → «Xem lại» → sửa tiêu chí đầu của cặp 1 thành «Phải hơn» bằng chuột → ⏎ tới cuối →
 * «Kết thúc và mở khoá». In MỘT dòng JSON cuối: số (cặp, tiêu chí) đã chấm + đã mở khoá chưa.
 *
 * jsdom không giải mã ảnh/tiếng: `play/pause/load` được thay bằng hàm rỗng TRƯỚC khi trang chạy — thứ
 * cần thử ở đây là máy trạng thái phiếu (phím → phiếu → máy → sổ), không phải điểm ảnh.
 */
import { createRequire } from 'node:module';

const [, , URL_MAY, APP] = process.argv;
const require = createRequire(`${APP}/package.json`);
const { JSDOM, VirtualConsole } = require('jsdom');

const loi = [];
const vc = new VirtualConsole();
vc.on('jsdomError', (e) => { if (!/Not implemented/.test(String(e.message))) loi.push(String(e.stack || e)); });
vc.on('error', (e) => loi.push(String(e)));

const html = await (await fetch(URL_MAY)).text();
const dom = new JSDOM(html, {
  url: URL_MAY,
  runScripts: 'dangerously',
  pretendToBeVisual: true,
  virtualConsole: vc,
  beforeParse(w) {
    w.fetch = (u, o) => fetch(new URL(u, URL_MAY), o);
    for (const m of ['play', 'pause', 'load']) w.HTMLMediaElement.prototype[m] = function () { return Promise.resolve(); };
  },
});
const w = dom.window;
const d = w.document;
const ngu = (ms) => new Promise((r) => setTimeout(r, ms));
const phim = (key) => w.dispatchEvent(new w.KeyboardEvent('keydown', { key, bubbles: true }));
async function cho(dk, ms = 5000) {
  const t = Date.now();
  while (!dk()) { if (Date.now() - t > ms) throw new Error('hết giờ chờ: ' + dk); await ngu(20); }
}

await cho(() => w.__chamMu);
const { S, CAP } = w.__chamMu;
if (!d.querySelector('#man-dau') || d.querySelector('#man-dau').classList.contains('an')) throw new Error('không có màn mở đầu');
d.querySelector('#nut-bat-dau').click();
await cho(() => !d.querySelector('#dock').classList.contains('an'));

for (let i = 0; i < CAP.length; i++) {
  await cho(() => S.i === i);
  const [a, b] = i === 0 ? ['ArrowLeft', 'ArrowRight'] : i === 1 ? ['ArrowDown', 'ArrowDown'] : ['ArrowLeft', 'ArrowLeft'];
  phim(a);
  phim(b);
  await ngu(260);          // tự sang cặp sau trễ 220 ms
}
await cho(() => !d.querySelector('#man-cuoi').classList.contains('an'));
if (!/Đã chấm đủ/.test(d.querySelector('#cuoi-tieu-de').textContent)) throw new Error('màn cuối không báo đủ');

d.querySelector('#nut-quay-lai').click();
await cho(() => S.i === 0 && d.querySelector('#man-cuoi').classList.contains('an'));
d.querySelector('#cac-tieu-chi .hang [data-chon="phai"]').click();   // sửa tiêu chí ĐẦU của cặp 1
await ngu(260);
for (let i = 1; i < CAP.length; i++) { await cho(() => S.i === i); phim('Enter'); }
await cho(() => !d.querySelector('#man-cuoi').classList.contains('an'));

const soPhieu = Object.values(S.phieu).reduce((n, p) => n + Object.keys(p).length, 0);
d.querySelector('#nut-ket-thuc').click();
await cho(() => d.querySelector('#cuoi-tieu-de').textContent === 'Đã mở khoá', 10000);
const moKhoa = d.querySelectorAll('#cuoi-noi-dung tbody tr').length > 0;
if (S.choLuu.length) throw new Error('còn phiếu chưa tới máy: ' + S.choLuu.length);
if (loi.length) throw new Error('lỗi trong trang:\n' + loi.join('\n'));
w.close();
console.log(JSON.stringify({ so_phieu: soPhieu, mo_khoa: moKhoa }));
