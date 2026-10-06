// Chạy một script đo qua vite ssrLoadModule để import.meta.env / asset imports sống.
//
// SỐ PHIÊN BẢN ĐỌC TỪ package.json, KHÔNG GHIM (sửa 23/08). Trước đây dòng `define` bên dưới ghim
// cứng '2.0.0'; `check:version` chỉ canh đúng NĂM chỗ khai trong `scripts/phien-ban.mjs` nên không
// với tới đây, và app lên 2.1.0 rồi mà mọi gate chạy qua cổng này vẫn thấy 2.0.0. Gate soi chip
// version (hay bất cứ thứ gì so số bản) sẽ xanh với một con số đã chết. Đọc từ package.json là
// một dòng, và package.json chính là nguồn đầu bảng mà phien-ban.mjs sửa đầu tiên.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import react from '@vitejs/plugin-react';
import { timKhoLut } from '../tim-kho-lut.mjs';
const { version } = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8'));
/* GỐC KHO LUT ĐI TÌM, ĐÚNG NHƯ `vite.config.ts` LÀM (31/08). `configFile: false` ở dòng dưới
   nghĩa là cổng này KHÔNG thừa hưởng `define` của cấu hình thật, nên mọi hằng biên dịch phải
   được khai lại ở đây — và `lutLibrary.ts` đọc `__LUT_DEFAULT_ROOT__` từ khi đường tuyệt đối
   nướng cứng bị gỡ. Thiếu dòng này thì nó rơi về đường lùi tương đối `'vendor/luts'` và mọi gate
   dựng `LutPanel` sẽ đo một đường kho KHÁC bản thật — đúng cái bẫy '2.0.0' của số phiên bản
   ngay bên trên, chỉ đổi biến. */
const server = await createServer({
  configFile: false, root: process.cwd(), logLevel: 'error',
  /* SEPARATE DEP CACHE (§C-35 of `docs/BAY-NATIVE.md`). This port sets `noDiscovery: true`, so it
     rarely writes to the cache — but «rarely» is not «never», and one line is far cheaper than chasing
     a falsely red gate. The dev build keeps the default cache. */
  cacheDir: process.env.SKY_VITE_CACHE || 'node_modules/.vite-gate',
  define: {
    __APP_VERSION__: JSON.stringify(version),
    __LUT_DEFAULT_ROOT__: JSON.stringify(timKhoLut(fileURLToPath(new URL('../..', import.meta.url)))),
  },
  plugins: [react()],
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true, include: [] },
  css: { postcss: {} },
  ssr: { noExternal: [] },
});
try {
  const mod = await server.ssrLoadModule('/' + process.argv[2]);
  await mod.main?.();
} finally { await server.close(); }

/*
 * THOÁT DỨT KHOÁT KHI main() ĐÃ XONG (thêm 23/08). Script chạy qua đây dựng cả một cây React
 * trong jsdom; vài cái để lại timer/observer sống, nên tiến trình KHÔNG tự tắt dù việc đã in
 * xong hết — `do-perf.ts` in đủ bảy dòng đo rồi treo tới khi cái đồng hồ tự sát 180 s của chính
 * nó nổ và thoát mã 2. Tức một lượt đo THÀNH CÔNG lại báo hỏng.
 *
 * Dòng này nằm SAU try/finally nên nó chỉ chạy trên đường THÀNH CÔNG: main() ném (check:retouch
 * ném khi có ✗) thì lỗi vẫn lan ra ngoài và node thoát khác 0 như cũ. Và vẫn tôn trọng
 * `process.exitCode` cho script nào đặt mã thay vì ném.
 */
process.exit(process.exitCode ?? 0);
