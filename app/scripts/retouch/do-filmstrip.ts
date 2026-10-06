/**
 * ĐO CHI PHÍ RE-RENDER CỦA <Filmstrip> THẬT (PF-01/02/03) — KHÔNG PHẢI GATE, LÀ THƯỚC ĐO.
 *
 *   npm run do:filmstrip            (N=300 mặc định)
 *   N=600 npm run do:filmstrip      (đổi số ảnh)
 *
 * PHẢI ĐI QUA `run-vite.mjs`, không gọi thẳng `tsx`: file này chỉ `export { main }` chứ không tự
 * chạy, và chính run-vite là chỗ gọi `mod.main?.()`. Gọi `tsx do-filmstrip.ts` thoát mã 0 mà
 * KHÔNG in gì — đúng loại «xanh câm» khiến người đo tưởng máy hỏng (đã vấp thật lúc khai script
 * này 23/08). Đường qua vite còn cần cho `import.meta.env` và các asset import trong cây <App>.
 *
 * Mount Filmstrip thật với store thật trong jsdom rồi bấm giờ hai kịch bản: `newArray` (App dựng
 * mảng photos mới mỗi lượt render, đúng như App.tsx đang làm) và `sameArray_noMemo` (giữ nguyên
 * tham chiếu mảng). Chênh lệch giữa hai cột là phần Filmstrip/ThumbButton tự chuốc lấy vì không
 * bọc React.memo — đó là toàn bộ lý do file này tồn tại (số đo 21/08: N=300 → 19,5 ms / 15,9 ms).
 *
 * ĐỪNG ĐƯA VÀO `check:tatca`: nó in SỐ ĐO chứ không phán xanh/đỏ — số ms trong jsdom + React dev
 * lớn hơn WKWebView nhiều lần, chỉ TỈ LỆ trước/sau mới có nghĩa. Ngưỡng cứng ở đây sẽ đỏ theo tải
 * của máy chứ không theo chất lượng mã. Cùng lẽ với `do-perf.ts` bên cạnh — nên cả hai mang tiền
 * tố `do:` (đo), tách hẳn khỏi họ `check:`.
 */
import { readFileSync } from 'node:fs';
import { moMoiTruong } from '../cut/dom-that';
moMoiTruong();
// Đọc từ package.json thay vì ghim '2.0.0' (sửa 23/08): `check:version` chỉ canh năm chỗ khai
// trong phien-ban.mjs, không với tới đây — số ghim đã trôi một đời (app 2.1.0, file này 2.0.0).
(globalThis as any).__APP_VERSION__ = JSON.parse(
  readFileSync(new URL('../../package.json', import.meta.url), 'utf8'),
).version;
(globalThis as any).window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
(globalThis as any).window.requestAnimationFrame = (cb: any) => setTimeout(cb, 0);
(globalThis as any).window.cancelAnimationFrame = (id: any) => clearTimeout(id);
(globalThis as any).requestAnimationFrame = (globalThis as any).window.requestAnimationFrame;
(globalThis as any).cancelAnimationFrame = (globalThis as any).window.cancelAnimationFrame;
(globalThis as any).window.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
(globalThis as any).ResizeObserver = (globalThis as any).window.ResizeObserver;
(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

async function main() {
  const React = await import('react');
  const { act } = React;
  const { createRoot } = await import('react-dom/client');
  const { useStore, visiblePhotoIds } = await import('../../src/store/useStore');
  const { Filmstrip } = await import('../../src/components/Filmstrip');
  const N = Number(process.env.N ?? 300);
  const paths = Array.from({ length: N }, (_, i) => `/tmp/anh/IMG_${String(i).padStart(4, '0')}.JPG`);
  useStore.getState().addPhotos(paths);
  const s = useStore.getState();
  const photos = () => visiblePhotoIds(useStore.getState()).map((id) => useStore.getState().photos[id]).filter(Boolean);
  const host = document.createElement('div');
  document.body.appendChild(host);
  const root = createRoot(host);
  const onSelect = () => {};
  const render = (extra: any = {}) =>
    act(() => root.render(React.createElement(Filmstrip, { photos: photos(), photoId: s.photoIds[0], selectedIds: [], onSelect, ...extra })));
  await render();
  // warm
  for (let i = 0; i < 3; i++) await render();
  const K = 20;
  const t0 = performance.now();
  for (let i = 0; i < K; i++) await render();
  const per = (performance.now() - t0) / K;
  // Same array reference → what memo would give
  const stable = photos();
  const render2 = () => act(() => root.render(React.createElement(Filmstrip, { photos: stable, photoId: s.photoIds[0], selectedIds: [], onSelect })));
  await render2();
  const t1 = performance.now();
  for (let i = 0; i < K; i++) await render2();
  const per2 = (performance.now() - t1) / K;
  console.log(JSON.stringify({ N, thumbsInDom: host.querySelectorAll('[role="option"], button').length, msPerRerender_newArray: +per.toFixed(2), msPerRerender_sameArray_noMemo: +per2.toFixed(2) }));
}
export { main };
