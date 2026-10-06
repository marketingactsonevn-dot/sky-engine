/**
 * ĐƯỜNG KHÔ của `check:cut:khoahang:app` (B-T2, 25/09) — chạy CÙNG kịch bản `src/cut/tukiem/doKhoaHang.tsx` trên
 * jsdom (khuôn môi trường của `verify-track.ts` C2c) và ghi JSON kết quả, để người lái phán bằng CÙNG bảng phán mà
 * không dựng bản cài: `node scripts/tukiem/chay-do-khoahang.mjs --kho`.
 *
 * KHÔNG phải bằng chứng bản cài — jsdom không có con đường sự kiện của WebKit (nổi bọt thật, `setPointerCapture`
 * thật, portal, `<fieldset disabled>` chặn click do trình duyệt làm). Nó chứng minh hai điều: trang đo chạy trọn
 * không ném, và bảng phán của người lái ĐỎ trên mã cũ / XANH trên mã mới (đối chứng đỏ của chính người lái).
 *
 * Chạy: npx tsx scripts/tukiem/kho-khoahang.ts <đường-json-ra>
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

const ra = process.argv[2] || '/private/tmp/sky-khoahang/kho.json';
const { moMoiTruong } = await import('../cut/dom-that');
const { win } = moMoiTruong();
const g = globalThis as Record<string, unknown>;
g.IS_REACT_ACT_ENVIRONMENT = false;
win.HTMLMediaElement.prototype.pause = () => {};
win.HTMLMediaElement.prototype.load = () => {};
g.HTMLMediaElement = win.HTMLMediaElement;
g.KeyboardEvent = win.KeyboardEvent;
g.MouseEvent = win.MouseEvent;
win.Element.prototype.scrollTo = function scrollTo() {};
win.requestAnimationFrame = (cb: (t: number) => void) => setTimeout(() => cb(Date.now()), 0);
win.cancelAnimationFrame = (id: ReturnType<typeof setTimeout>) => clearTimeout(id);
g.requestAnimationFrame = win.requestAnimationFrame;
g.cancelAnimationFrame = win.cancelAnimationFrame;
Object.defineProperty(win.HTMLElement.prototype, 'clientWidth', { get: () => 1400, configurable: true });
Object.defineProperty(win.HTMLElement.prototype, 'clientHeight', { get: () => 240, configurable: true });

const { doKhoaHang } = await import('../../src/cut/tukiem/doKhoaHang');
const host = win.document.createElement('div');
win.document.body.appendChild(host);
let kq: unknown;
try {
  kq = await doKhoaHang(host);
} catch (e) {
  kq = { ok: false, loi: String(e instanceof Error ? e.stack || e.message : e), buoc: [] };
}
mkdirSync(dirname(ra), { recursive: true });
writeFileSync(ra, JSON.stringify(kq, null, 2));
console.log(`▸ đường khô (jsdom) ghi ${ra}`);
process.exit(0);
