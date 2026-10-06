/**
 * GATE «CÚ HUỶ VỀ SỚM CỦA BA ĐƯỜNG XUẤT» — `npm run check:xuat:huyhop` (mũi QUÉT-HUỶ, 30/08).
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * ĐỊA CHỈ THỨ NĂM CỦA §N6 — ĐO TRƯỚC KHI VÁ
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Cùng một hình dạng bug đã lộ bốn lần (MiniMax · lô ⌘E · quét mặt album · hai lượt quét chồng
 * nhau). Chỗ thứ năm là `ExportDialog.start()`: suốt khúc chậm của nó — `engineFeatures()` một
 * lượt `/health`, `designLayerSupported()`, `khungXuat`, dựng-và-rasterise lớp design cho CẢ LÔ
 * — thì `starting = true` nhưng `job === null`, nên `running` false và MÀN HÌNH KHÔNG CÓ MỘT
 * ĐƯỜNG DỪNG NÀO. Nút duy nhất bấm được lúc ấy là `Cancel` ở chân màn cài đặt, và nó chỉ gọi
 * `onClose()`: hộp đóng lại, `start()` chạy tiếp ở nền, `POST /jobs` bay đi THẬT, rồi
 * `if (!liveRef.current) return;` BỎ RƠI một job engine đang nghiến máy mà không màn hình nào
 * theo dõi. Nút Dừng trên Header chỉ phục vụ lô ⌘E (`s.job`), không với tới job cục bộ này.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * BẢY PHÉP
 * ══════════════════════════════════════════════════════════════════════════════════════════
 *   HX-1  KHOẢNH ẤY CÓ THẬT: giữ van `/health`, bấm Xuất ⇒ hộp ở trạng thái «đang khởi động»
 *         mà CHƯA có job nào, và chưa một `POST /jobs` nào bay đi. (Phép dựng hiện trường.)
 *   HX-2  BẤM `Cancel` TRONG KHOẢNH ẤY = DỪNG THẬT: mở van cho khúc chậm chạy hết, và **KHÔNG
 *         một `POST /jobs` nào được gửi**. Chưa gửi gì thì đường huỷ đúng là đừng gửi.
 *   HX-3  ĐÓNG BẰNG DẤU × CŨNG LÀ DỪNG: sau khi hộp đóng thì trên toàn app không còn một nút
 *         nào với tới lô này (nút Dừng của Header chỉ nhìn `s.job`) — nên mọi đường ra khỏi
 *         hộp trong khoảnh này đều phải là một cú dừng, không phải một cú bỏ rơi.
 *   HX-4  DỪNG ĐÚNG LÚC `POST /jobs` ĐANG BAY: job đã tồn tại bên engine ⇒ phải có một
 *         `DELETE /jobs/{id}` ĐÚNG id ấy. Đây là cửa bia mộ số 2.
 *   HX-5  HỘP CHẾT GIỮA LÚC `POST` ĐANG BAY (đổi workspace là unmount cả cây Retouch): id về
 *         tay một component đã chết ⇒ vẫn phải `DELETE` nó. Một job không ai còn state để
 *         theo dõi là một job KHÔNG AI HUỶ ĐƯỢC NỮA.
 *   HX-6  CỜ «ĐANG CHẠY» PHẢI BẬT NGAY TỪ KHÚC CHẬM: `isDialogExportRunning()` là thứ khoá cửa
 *         đổi workspace và chặn lô thứ hai (gallery/album/⌘E). Bật nó chỉ khi `job` đã có là
 *         để hở đúng khoảnh đang bàn — và HX-5 là hậu quả trực tiếp của cái hở ấy.
 *   HX-7  BIA MỘ KHÔNG GIẾT LÔ SAU (bộ đếm lượt, không phải cờ boolean): huỷ một lượt rồi xuất
 *         lượt mới ⇒ lượt mới phải được gửi bình thường.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * HAI ĐỊA CHỈ NỮA, TÌM RA BẰNG LƯỢT GREP NGƯỢC (Luật 6) — CÙNG MỘT HÌNH DẠNG
 * ══════════════════════════════════════════════════════════════════════════════════════════
 *   HG-1  GALLERY, huỷ TRƯỚC khi gửi: `lib/galleryXuat.ts` phát `pha:'chuan-bi'` (nút Huỷ của
 *         `GalleryDialog` hiện từ giây ấy) rồi mới đi làm khúc chậm; `jobIdHienTai` chỉ có SAU
 *         `createJob`, nên `huyXuatGallery` gặp `id === null` và `return` câm. Đo trước khi vá:
 *         `POST /jobs` VẪN BAY và vòng poll chạy tới khi job XONG — người dùng bấm Huỷ và nhận
 *         về một gallery HOÀN CHỈNH.
 *   HG-2  GALLERY, huỷ đúng lúc `POST` đang bay ⇒ `DELETE` đúng id (cửa bia mộ số 2, trước
 *         đây KHÔNG hề có).
 *   HG-3  GALLERY, bia mộ không giết lô sau.
 *   HA-1  ALBUM, huỷ TRƯỚC khi gửi: `lib/albumExport.ts` hỏi `/health` rồi dựng payload tới 30
 *         trang trước `createJob`. Cửa số 2 ở đây ĐÃ CÓ SẴN (vòng `theoJob` đọc `huy` ngay nhịp
 *         đầu), nên phép này chỉ canh cửa số 1: chưa gửi gì thì đừng gửi.
 *
 * ĐỎ ĐƯỢC — CHẠY THẬT TRƯỚC KHI VÁ (lượt 30/08): 7 phép đỏ ở HX-2/HX-3/HX-4/HX-5/HX-6/HX-7 và
 * 4 phép đỏ ở HG-1/HG-2/HA-1. Phép nghịch để chạy lại: bỏ bia mộ ở `ExportDialog.start()` (trả
 * `Cancel` về `onClose` trần) ⇒ HX-2/HX-3 đỏ; bỏ nhánh `cancelJob` sau `createJob` ⇒ HX-5 đỏ;
 * trả `setDialogExportRunning(running)` ⇒ HX-6 đỏ; bỏ `chotHuy()` trước `createJob` của
 * `galleryXuat`/`albumExport` ⇒ HG-1/HA-1 đỏ.
 *
 * Chạy qua run-vite (hộp thoại nhập động `designRender`, thứ kéo theo asset/CSS):
 *   node scripts/retouch/run-vite.mjs scripts/retouch/check-huy-xuat-hop.ts
 */
import { moMoiTruong } from '../cut/dom-that';

const { win } = moMoiTruong();
const g: any = globalThis;
g.IS_REACT_ACT_ENVIRONMENT = true;
g.window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
g.matchMedia = g.window.matchMedia;
g.window.requestAnimationFrame = (cb: any) => setTimeout(() => cb(Date.now()), 0);
g.window.cancelAnimationFrame = (id: any) => clearTimeout(id);
g.requestAnimationFrame = g.window.requestAnimationFrame;
g.cancelAnimationFrame = g.window.cancelAnimationFrame;
class RO { observe(): void {} unobserve(): void {} disconnect(): void {} }
g.window.ResizeObserver = RO; g.ResizeObserver = RO;
class IO { observe(): void {} unobserve(): void {} disconnect(): void {} }
g.window.IntersectionObserver = IO; g.IntersectionObserver = IO;
g.window.scrollTo = () => {};
g.window.HTMLCanvasElement.prototype.getContext = () => null;
g.localStorage = g.window.localStorage;
g.Image = g.window.Image;
g.URL.createObjectURL = () => 'blob:huyxuathop';
g.URL.revokeObjectURL = () => {};
/* `galleryXuat.noiDuong` gọi `@tauri-apps/api/path.join` ⇒ `window.__TAURI_INTERNALS__.invoke`.
   Chỉ nối chuỗi — gate này đo THỨ TỰ lời gọi engine, không đo vỏ Tauri. Mọi lệnh khác trả null
   để không có lệnh nào lặng lẽ «thành công» ngoài ý muốn. */
let vanNoi: (() => void) | null = null;
g.window.__TAURI_INTERNALS__ = {
  invoke: async (cmd: string, args: any) => {
    if (cmd !== 'plugin:path|join') return null;
    // `vanNoi` là VAN THỨ TƯ: nó giữ `noiDuong` — khe `await` cuối cùng trước `POST /jobs` trên
    // đường gallery KHÔNG watermark, tức đúng chỗ mà cửa bia mộ trước `createJob` đang canh.
    if (vanNoi) await new Promise<void>((r) => (vanNoi = r));
    return (args?.paths ?? []).join('/');
  },
};

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail = ''): void => {
  if (ok) { passed += 1; console.log(`  ✓ ${name}${detail ? ` — ${detail}` : ''}`); }
  else { failed += 1; console.log(`  ✗ ${name}${detail ? ` — ${detail}` : ''}`); }
};

/* ── ENGINE GIẢ ────────────────────────────────────────────────────────────────────────────
   Hai VAN treo được (`vanHealth` ở `/health`, `vanPost` ở `POST /jobs`) và một cuốn SỔ mọi lời
   gọi. Van là thứ giữ khoảnh «chưa có job» mở đúng bằng ý muốn của gate — không phải một
   `setTimeout` hoping to run in time (a randomly red gate is worse than no gate: §P-9 of `docs/BAY-CHUNG.md`).
   Same pattern as `check-dung-xuat.ts`. */
interface LoiGoi { method: string; url: string }
const so: LoiGoi[] = [];
let vanHealth: (() => void) | null = null;
let vanPost: (() => void) | null = null;
/** Van thứ ba: `/render-size` — khe `await` THẬT bên trong khúc chuẩn bị của gallery có watermark. */
let vanKho: (() => void) | null = null;
let idKeTiep = 'hx-1';
/** Id đã nhận `DELETE` — engine giả chỉ khai `cancelled` cho ĐÚNG những job thật sự bị huỷ.
    Trả `cancelled` vô điều kiện là một engine giả tự xác nhận mọi giả thuyết của gate. */
const daHuyId = new Set<string>();

const traLoi = (data: unknown) => ({
  ok: true, status: 200, statusText: 'OK',
  headers: { get: () => 'application/json' },
  json: async () => data,
  text: async () => JSON.stringify(data),
  arrayBuffer: async () => new ArrayBuffer(0),
  blob: async () => ({ size: 0, type: 'image/jpeg' }),
  body: null,
  url: 'http://engine',
});

g.fetch = async (url: string, init?: RequestInit) => {
  const u = String(url);
  const method = (init?.method ?? 'GET').toUpperCase();
  so.push({ method, url: u });

  if (u.includes('/health')) {
    if (vanHealth) await new Promise<void>((r) => (vanHealth = r));
    return traLoi({ ok: true, version: '4.0.0', missing: [], features: ['tiff16', 'outName', 'exifOut', 'canvas', 'collage', 'jpegChroma', 'kenhXuat'] });
  }
  if (u.includes('/render-size')) {
    if (vanKho) await new Promise<void>((r) => (vanKho = r));
    return traLoi({ width: 1200, height: 800 });
  }
  if (u.includes('/jobs') && method === 'POST') {
    if (vanPost) await new Promise<void>((r) => (vanPost = r));
    return traLoi({ id: idKeTiep, state: 'queued', done: 0, total: 1, error: null, outputs: [] });
  }
  if (u.includes('/events')) return traLoi(null); // không thân ⇒ hộp rơi về vòng poll, đúng đường thật
  if (u.includes('/jobs/') && method === 'DELETE') {
    daHuyId.add(u.split('/jobs/')[1]!.split(/[?/]/)[0]!);
    return traLoi({ cancelled: true });
  }
  if (u.includes('/jobs/')) {
    const id = u.split('/jobs/')[1]!.split(/[?/]/)[0]!;
    const state = daHuyId.has(id) ? 'cancelled' : 'done';
    return traLoi({ id, state, done: 1, total: 1, error: null, outputs: [] });
  }
  return traLoi({});
};
g.window.fetch = g.fetch;

const dem = (method: string, phan: string): number =>
  so.filter((l) => l.method === method && l.url.includes(phan)).length;
const nghi = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

export async function main(): Promise<void> {
  console.log('\n═══ CÚ HUỶ VỀ SỚM CỦA HỘP THOẠI XUẤT (§N6, địa chỉ thứ năm)\n');

  const React = await import('react');
  const { act } = React as any;
  const { createRoot } = await import('react-dom/client');
  const { ExportDialog } = await import('../../src/components/ExportDialog');
  const { isDialogExportRunning } = await import('../../src/lib/exportRunState');
  const { translate, getLang } = await import('../../src/lib/i18n');
  const t = (s: string): string => translate(getLang(), s);

  /* Một COLLAGE trong lô ⇒ `start()` bắt buộc hỏi `/health` TƯƠI (`engineFeatures`) trước khi
     gửi job. Đó là khúc chậm rẻ nhất mở đúng khoảnh «đang khởi động, chưa có job» — cùng mẹo
     mà `check-dung-xuat.ts` dùng định dạng TIFF để mở khoảnh ấy bên đường ⌘E. */
  const anhGhep = {
    id: 'c1', path: '', name: 'Ghép',
    collage: () => ({ payload: { collage: { w: 100, h: 100, cells: [] } }, w: 100, h: 100 }),
  } as never;

  let daDong = 0;
  const moHop = async (root: any): Promise<void> => {
    await act(async () => {
      root.render(React.createElement(ExportDialog, {
        open: true,
        onClose: () => { daDong += 1; },
        photos: [anhGhep],
      } as never));
    });
  };
  /* TỪ 05/09 HỘP XUẤT ĐI QUA `DialogShell`, và vỏ ấy `createPortal` lên `document.body` — nên
     cái `host` mà gate `createRoot` vào là RỖNG. Mọi phép tìm nút phải hỏi gốc THẬT của hộp;
     `?? host` giữ đường lui để phép thử đỏ bằng «không tìm thấy nút» chứ không nổ vì null. */
  const goc = (host: HTMLElement): HTMLElement =>
    (win.document.body.querySelector('[role="dialog"][aria-modal="true"]') as HTMLElement | null) ?? host;
  const nutTheoChu = (host: HTMLElement, chu: string): HTMLButtonElement | undefined =>
    [...goc(host).querySelectorAll<HTMLButtonElement>('button')].find((b) => (b.textContent ?? '').trim() === chu);
  const nutTheoNhan = (host: HTMLElement, nhan: string): HTMLButtonElement | undefined =>
    [...goc(host).querySelectorAll<HTMLButtonElement>('button')].find((b) => (b.getAttribute('aria-label') ?? '') === nhan);

  /** Dựng hộp, bấm Xuất với van `/health` đang GIỮ ⇒ đứng yên giữa khúc chậm. */
  const vaoKhucCham = async (): Promise<{ host: HTMLElement; root: any }> => {
    const host: HTMLElement = win.document.createElement('div');
    win.document.body.appendChild(host);
    const root = createRoot(host);
    await moHop(root);
    await act(async () => { await nghi(30); }); // để effect dò cờ engine lúc mở chạy xong
    so.length = 0;
    vanHealth = () => {};
    const nutXuat = nutTheoChu(host, t('Export 1 photo'));
    if (!nutXuat) throw new Error('không tìm thấy nút Xuất trên màn cài đặt');
    await act(async () => { nutXuat.click(); });
    await act(async () => { await nghi(30); });
    return { host, root };
  };
  const dong = async (host: HTMLElement, root: any): Promise<void> => {
    await act(async () => { root.unmount(); });
    host.remove();
  };

  // ── HX-1 · Hiện trường ────────────────────────────────────────────────────────────────────
  console.log('─── HX-1. Khoảnh «đang khởi động, chưa có job» có thật');
  const { host: h1, root: r1 } = await vaoKhucCham();
  {
    check('khúc chậm đang giữ: đã hỏi /health, CHƯA gửi POST /jobs',
      dem('GET', '/health') >= 1 && dem('POST', '/jobs') === 0,
      `health=${dem('GET', '/health')} post=${dem('POST', '/jobs')}`);
    check('màn hình đang ở trạng thái khởi động («ĐANG BẮT ĐẦU…»)',
      (goc(h1).textContent ?? '').includes(t('Starting…')) || (goc(h1).textContent ?? '').includes(t('Building design…')),
      (goc(h1).textContent ?? '').slice(0, 0));
    check('cờ «hộp thoại đang chạy lô» BẬT ngay từ khúc chậm (HX-6)', isDialogExportRunning() === true);
  }

  // ── HX-2 · Bấm Cancel trong khoảnh ấy ────────────────────────────────────────────────────
  console.log('─── HX-2. Bấm «Huỷ» giữa khúc chậm ⇒ KHÔNG một POST /jobs nào bay đi');
  {
    const nutHuy = nutTheoChu(h1, t('Cancel'));
    check('màn cài đặt có nút «Huỷ» bấm được trong khúc chậm', !!nutHuy && !nutHuy.disabled);
    await act(async () => { nutHuy?.click(); });
    (vanHealth as unknown as () => void)?.();
    vanHealth = null;
    await act(async () => { await nghi(60); });
    check('KHÔNG một POST /jobs nào bay đi sau cú Huỷ', dem('POST', '/jobs') === 0, `${dem('POST', '/jobs')}`);
    check('cờ «đang chạy lô» đã tắt (không kẹt khoá cửa đổi workspace)', isDialogExportRunning() === false);
    await dong(h1, r1);
  }

  // ── HX-3 · Đóng bằng dấu × giữa khúc chậm ────────────────────────────────────────────────
  console.log('─── HX-3. Đóng hộp bằng dấu × giữa khúc chậm ⇒ cũng là một cú DỪNG');
  {
    const { host, root } = await vaoKhucCham();
    const nutX = nutTheoNhan(host, t('Close'));
    check('có dấu × bấm được', !!nutX);
    await act(async () => { nutX?.click(); });
    (vanHealth as unknown as () => void)?.();
    vanHealth = null;
    await act(async () => { await nghi(60); });
    check('đóng hộp giữa chừng KHÔNG để lại job mồ côi (0 POST /jobs)',
      dem('POST', '/jobs') === 0, `${dem('POST', '/jobs')}`);
    await dong(host, root);
  }

  // ── HX-4 · Dừng đúng lúc POST đang bay ───────────────────────────────────────────────────
  console.log('─── HX-4. Dừng đúng khoảnh `POST /jobs` đang bay (cửa bia mộ số 2)');
  {
    const host: HTMLElement = win.document.createElement('div');
    win.document.body.appendChild(host);
    const root = createRoot(host);
    await moHop(root);
    await act(async () => { await nghi(30); });
    so.length = 0;
    idKeTiep = 'hx-4';
    vanPost = () => {};
    await act(async () => { nutTheoChu(host, t('Export 1 photo'))?.click(); });
    await act(async () => { await nghi(40); });
    check('POST /jobs đã bay, id chưa về', dem('POST', '/jobs') === 1 && !(goc(host).textContent ?? '').includes(t('EXPORTING')));
    await act(async () => { nutTheoChu(host, t('Cancel'))?.click(); });
    (vanPost as unknown as () => void)?.();
    vanPost = null;
    await act(async () => { await nghi(80); });
    check('DELETE /jobs/hx-4 đã bay đi (lô dừng THẬT bên engine)', dem('DELETE', '/jobs/hx-4') >= 1, `${dem('DELETE', '/jobs/hx-4')}`);
    await dong(host, root);
  }

  // ── HX-5 · Hộp chết giữa lúc POST đang bay ───────────────────────────────────────────────
  console.log('─── HX-5. Hộp bị unmount giữa lúc POST đang bay (đổi workspace) ⇒ vẫn phải huỷ');
  {
    const host: HTMLElement = win.document.createElement('div');
    win.document.body.appendChild(host);
    const root = createRoot(host);
    await moHop(root);
    await act(async () => { await nghi(30); });
    so.length = 0;
    idKeTiep = 'hx-5';
    vanPost = () => {};
    await act(async () => { nutTheoChu(host, t('Export 1 photo'))?.click(); });
    await act(async () => { await nghi(40); });
    check('POST /jobs đã bay', dem('POST', '/jobs') === 1);
    await act(async () => { root.unmount(); });
    host.remove();
    (vanPost as unknown as () => void)?.();
    vanPost = null;
    await act(async () => { await nghi(80); });
    check('id về tay một component đã chết ⇒ DELETE /jobs/hx-5 vẫn bay đi (không bỏ rơi)',
      dem('DELETE', '/jobs/hx-5') >= 1, `${dem('DELETE', '/jobs/hx-5')}`);
    check('cờ «đang chạy lô» đã tắt sau khi hộp chết', isDialogExportRunning() === false);
  }

  // ── HX-7 · Bia mộ không giết lô sau ──────────────────────────────────────────────────────
  console.log('─── HX-7. Cú huỷ của lượt trước không được giết lượt sau (bộ đếm lượt)');
  {
    const { host, root } = await vaoKhucCham();
    await act(async () => { nutTheoChu(host, t('Cancel'))?.click(); });
    (vanHealth as unknown as () => void)?.();
    vanHealth = null;
    await act(async () => { await nghi(60); });
    // Lượt MỚI, không van nào giữ: phải chạy trọn.
    so.length = 0;
    idKeTiep = 'hx-7';
    await moHop(root); // hộp có thể đã đóng sau cú huỷ — mở lại đúng như người dùng làm
    await act(async () => { nutTheoChu(host, t('Export 1 photo'))?.click(); });
    await act(async () => { await nghi(80); });
    check('lượt mới vẫn được gửi đi bình thường', dem('POST', '/jobs') === 1, `POST=${dem('POST', '/jobs')}`);
    check('lượt mới KHÔNG bị bia mộ cũ huỷ (0 DELETE)', dem('DELETE', '/jobs/hx-7') === 0, `${dem('DELETE', '/jobs/hx-7')}`);
    await dong(host, root);
  }

  // ── HG · GALLERY GIAO KHÁCH ──────────────────────────────────────────────────────────────
  console.log('─── HG. Gallery giao khách: cú Huỷ giữa khúc chuẩn bị');
  {
    const { xuatGallery, huyXuatGallery } = await import('../../src/lib/galleryXuat');
    const anhGallery = [{ id: 'g1', path: '/tmp/hx/G1.JPG', name: 'G1.JPG', mp: 1, params: {} }];
    const yeuCau = {
      anh: anhGallery, tenKhach: 'Khach', ngayChup: '2026-08-30', buoiId: null,
      thuMucCha: '/tmp/hx', khoXem: 1200, loiNhan: '', choTaiBanNho: false,
      soToiDa: null, matKhau: '', watermark: null,
    } as never;

    /* HG-1 · Huỷ TRƯỚC khi gửi. Van giữ ở `/render-size` — khe `await` THẬT nằm SAU khi lô đã
       mở lượt và đã lên sổ «chuẩn bị» (khúc dựng lớp watermark), tức đúng khoảnh mà nút Huỷ đã
       hiện ra trên `GalleryDialog`. Giữ van ở `/health` thì không đúng chỗ: lượt chưa mở. */
    {
      so.length = 0;
      idKeTiep = 'hg-1';
      vanNoi = () => {};
      const chay = xuatGallery(yeuCau).then(() => 'xong').catch((e: Error) => e.message);
      await nghi(40);
      check('HG-1 lô đã mở lượt, đang ở khe await cuối trước khi gửi',
        dem('POST', '/jobs') === 0, `post=${dem('POST', '/jobs')}`);
      await huyXuatGallery();
      (vanNoi as unknown as () => void)?.();
      vanNoi = null;
      const kq = await chay;
      check('HG-1 bấm Huỷ ⇒ KHÔNG một POST /jobs nào bay đi', dem('POST', '/jobs') === 0, `${dem('POST', '/jobs')}`);
      check('HG-1 lô kết thúc bằng ĐÚNG lời «đã huỷ», không phải một lỗi lạ',
        kq === t('The gallery export was cancelled.'), String(kq));
    }

    /* HG-1b · Cùng cú Huỷ nhưng rơi vào khúc DỰNG LỚP WATERMARK (van `/render-size`) — khúc
       đắt nhất của cả lô, và là cửa bia mộ riêng của nó. */
    {
      so.length = 0;
      idKeTiep = 'hg-1b';
      vanKho = () => {};
      const coDau = { ...(yeuCau as object), watermark: { layers: [{ visible: true }] } } as never;
      const chay = xuatGallery(coDau).then(() => 'xong').catch((e: Error) => e.message);
      await nghi(40);
      check('HG-1b đang dựng lớp watermark, chưa gửi POST /jobs',
        dem('POST', '/render-size') >= 1 && dem('POST', '/jobs') === 0,
        `render-size=${dem('POST', '/render-size')} post=${dem('POST', '/jobs')}`);
      await huyXuatGallery();
      (vanKho as unknown as () => void)?.();
      vanKho = null;
      const kq = await chay;
      check('HG-1b bấm Huỷ giữa khúc dựng lớp ⇒ KHÔNG POST /jobs, và không rasterise nốt cả lô',
        dem('POST', '/jobs') === 0, `${dem('POST', '/jobs')}`);
      check('HG-1b kết thúc bằng ĐÚNG lời «đã huỷ»', kq === t('The gallery export was cancelled.'), String(kq));
    }

    /* HG-2 · Huỷ đúng lúc `POST /jobs` đang bay ⇒ job tồn tại bên engine ⇒ phải có DELETE. */
    {
      so.length = 0;
      idKeTiep = 'hg-2';
      vanPost = () => {};
      const chay = xuatGallery(yeuCau).then(() => 'xong').catch((e: Error) => e.message);
      await nghi(40);
      check('HG-2 POST /jobs đã bay, id chưa về', dem('POST', '/jobs') === 1, `${dem('POST', '/jobs')}`);
      await huyXuatGallery();
      (vanPost as unknown as () => void)?.();
      vanPost = null;
      await nghi(80);
      check('HG-2 DELETE /jobs/hg-2 đã bay đi (không bỏ rơi job engine)',
        dem('DELETE', '/jobs/hg-2') >= 1, `${dem('DELETE', '/jobs/hg-2')}`);
      await chay;
    }

    /* HG-3 · Bộ đếm lượt, không phải cờ: bia mộ của lượt vừa huỷ không được giết lượt mới. */
    {
      so.length = 0;
      idKeTiep = 'hg-3';
      const kq = await xuatGallery(yeuCau).then(() => 'xong').catch((e: Error) => e.message);
      check('HG-3 lượt mới vẫn được gửi đi bình thường (bia mộ cũ không giết nó)',
        dem('POST', '/jobs') === 1, `POST=${dem('POST', '/jobs')}`);
      check('HG-3 …và KHÔNG bị kết là «đã huỷ» — bộ đếm lượt, không phải một cờ boolean',
        kq !== t('The gallery export was cancelled.'), String(kq));
    }
  }

  // ── HA · XUẤT ALBUM ──────────────────────────────────────────────────────────────────────
  console.log('─── HA. Xuất album: cú Huỷ trước khi gửi job');
  {
    const { dungAlbum } = await import('../../src/lib/album');
    const { xuatAlbumJpg } = await import('../../src/lib/albumExport');
    const anhVao = Array.from({ length: 4 }, (_, i) => ({ photoId: `/a/${i}.jpg`, w: 5464, h: 8192 }));
    const al = dungAlbum({
      ten: 'Cuoi', buoiId: 'b1', kho: { rongCm: 30, caoCm: 45 }, khoId: '30x45',
      traiHaiTrang: false, soTrang: 2, anh: anhVao,
      mat: Object.fromEntries(anhVao.map((a) => [a.photoId, { x0: 0.4, y0: 0.18, x1: 0.56, y1: 0.42 }])),
    } as never);
    check('HA dựng được quyển 2 trang để đo', !!al);
    const nguon = Object.fromEntries(
      anhVao.map((a) => [a.photoId, { path: a.photoId, params: {}, srcW: a.w, srcH: a.h }]),
    ) as never;

    so.length = 0;
    idKeTiep = 'ha-1';
    vanHealth = () => {};
    const huy = { huy: false };
    const chay = xuatAlbumJpg(al as never, nguon, '/tmp/hx/trang', undefined, huy)
      .then(() => 'xong')
      .catch((e: Error) => e.message);
    await nghi(30);
    check('HA-1 đang ở khúc chậm: đã hỏi /health, chưa gửi POST /jobs',
      dem('GET', '/health') >= 1 && dem('POST', '/jobs') === 0);
    huy.huy = true; // đúng cái mà nút Huỷ của `AlbumExportDialog` làm
    (vanHealth as unknown as () => void)?.();
    vanHealth = null;
    const kq = await chay;
    check('HA-1 bấm Huỷ giữa khúc chậm ⇒ KHÔNG một POST /jobs nào bay đi',
      dem('POST', '/jobs') === 0, `${dem('POST', '/jobs')}`);
    check('HA-1 kết thúc bằng ĐÚNG lời «đã huỷ» — cùng câu với vòng theo job, một kết cục một lời',
      kq === t('Export cancelled.'), String(kq));
  }

  console.log(`\n${passed} ✓ · ${failed} ✗`);
  if (failed > 0) throw new Error(`check:xuat:huyhop ĐỎ — ${failed} phép hỏng`);
  console.log('✓ XANH: cú huỷ về sớm của CẢ BA đường xuất (hộp thoại · gallery · album) không còn rơi vào khoảng không.');
}
