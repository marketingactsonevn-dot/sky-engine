/**
 * THƯỚC ĐO «RETOUCH CHẠY MƯỢT» (mũi 2, 26/08) — KHÔNG PHẢI GATE, LÀ THƯỚC ĐO.
 *
 *   npm run do:muot                  (N=300 mặc định)
 *   N=2000 npm run do:muot           (lô lớn)
 *
 * Bảy con số Đại ca hỏi, đo trên <App> THẬT trong jsdom (không phải mô hình):
 *
 *   A · mở thư mục → lưới ảnh hiện          (addPhotos + commit đầu tiên)
 *   B · mở một ảnh ra khung xem             (selectPhoto → commit)
 *   C · kéo slider liên tục 3 giây          (số lượt vẽ + ms mỗi khung)
 *   D · đổi tab                             (setSection)
 *   E · bật/tắt lưới cull                   (setStripFilter 'pick' ↔ 'all')
 *   F · lấp đầy dải phim N thumbnail        (loadThumbs, engine giả trả blob ngay)
 *   G · RAM heap sau khi lấp đầy N thumbnail
 *
 * VÌ SAO Ở ĐÂY CHỨ KHÔNG PHẢI TRONG TRÌNH DUYỆT: số tuyệt đối của jsdom + React dev LỚN HƠN
 * WKWebView nhiều lần — thứ có nghĩa là TỈ LỆ trước/sau và ĐỘ DỐC theo N. Chính vì thế file này
 * mang tiền tố `do:` (đo) chứ không `check:` và `check:tatca` cố ý không gọi: một ngưỡng cứng ở
 * đây sẽ đỏ theo tải máy chứ không theo chất lượng mã (cùng lẽ với `do-perf.ts`, `do-filmstrip.ts`).
 *
 * ENGINE GIẢ, KHÔNG PHẢI MẠNG THẬT: `apiThumb`/`apiPreview` bị chặn ở tầng `lib/api` bằng một
 * Blob rỗng trả về ngay. Ta đang đo phần APP (dựng lại DOM, ghi store, selector), không đo libjpeg.
 */
import { moMoiTruong } from '../cut/dom-that';
moMoiTruong();
const g: any = globalThis;
g.IS_REACT_ACT_ENVIRONMENT = false;
setTimeout(() => { console.log('TIMEOUT'); process.exit(2); }, Number(process.env.PERF_TIMEOUT_MS ?? 600000)).unref?.();
g.window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
g.matchMedia = g.window.matchMedia;
g.window.requestAnimationFrame = (cb: any) => setTimeout(() => cb(performance.now()), 0);
g.window.cancelAnimationFrame = (id: any) => clearTimeout(id);
g.requestAnimationFrame = g.window.requestAnimationFrame;
g.cancelAnimationFrame = g.window.cancelAnimationFrame;
class RO { observe() {} unobserve() {} disconnect() {} }
g.window.ResizeObserver = RO; g.ResizeObserver = RO;
class IO { observe() {} unobserve() {} disconnect() {} }
g.window.IntersectionObserver = IO; g.IntersectionObserver = IO;
g.window.scrollTo = () => {};
/* CỔNG CHẶN `/thumb`. Phép đo A («mở thư mục → lưới hiện») phải KHÔNG có thumbnail trong đó, nếu
   không A nuốt trọn F và bảng đo nói dối: fetch giả trả ngay trong cùng một lượt macrotask, nên
   `addPhotos` + một tick là đã lấp xong cả 300 ô. Giữ cổng đóng lúc đo A, mở lúc đo F. */
let moCong: () => void = () => {};
let congThumb: Promise<void> = new Promise((r) => { moCong = r; });

/* ENGINE GIẢ Ở TẦNG `fetch`: `/thumb` trả một Blob rỗng, mọi cửa khác trả `{}`. Chặn ở đây
   chứ không vá module `lib/api` vì binding của ESM chỉ đọc — gán đè không tới nơi. */
g.fetch = async (url: string) => (String(url).includes('/thumb') ? await congThumb : undefined) ?? ({
  ok: true, status: 200, statusText: 'OK',
  headers: { get: () => null },
  blob: async () => ({ size: 0, type: 'image/jpeg' }),
  /* `/presets` phải trả đúng HÌNH (`{presets:[]}`): `{}` làm <PresetSection> ném ngay lúc mount
     và cả cây App biến mất — bảng đo khi đó toàn số 0 mà vẫn trông như đã chạy. */
  json: async () => (String(url).includes('/presets') ? { presets: [], dir: '/tmp' } : {}),
  text: async () => '',
  arrayBuffer: async () => new ArrayBuffer(0),
  body: null,
  url: String(url),
});
g.window.fetch = g.fetch;
g.window.HTMLCanvasElement.prototype.getContext = () => null;
g.localStorage = g.window.localStorage;
g.Image = g.window.Image;

/* Đếm objectURL sống — con số duy nhất nói được «blob có nhả không» mà không cần DevTools. */
let urlsCreated = 0;
let urlsRevoked = 0;
g.URL.createObjectURL = () => { urlsCreated += 1; return `blob:x/${urlsCreated}`; };
g.URL.revokeObjectURL = () => { urlsRevoked += 1; };

const tick = () => new Promise((r) => setTimeout(r, 0));
const act = async (fn: any) => { await fn(); await tick(); };

function heapMB(): number {
  return +(process.memoryUsage().heapUsed / 1048576).toFixed(1);
}

export async function main() {
  const React = await import('react');
  const { createRoot } = await import('react-dom/client');

  const { useStore } = await import('../../src/store/useStore');
  const { App } = await import('../../src/App');
  const N = Number(process.env.N ?? 300);

  const host = document.createElement('div');
  document.body.appendChild(host);
  const root = createRoot(host);

  let commits = 0;
  let actual = 0;
  const onRender = (_id: string, _phase: string, a: number) => { commits += 1; actual += a; };
  const reset = () => { commits = 0; actual = 0; };

  const heap0 = heapMB();
  await act(async () =>
    root.render(React.createElement(React.Profiler, { id: 'app', onRender }, React.createElement(App))),
  );

  /* CÂY CHẾT THÌ DỪNG NGAY. Một lỗi lúc mount (ví dụ `/presets` trả sai hình) làm React gỡ sạch
     cây; mọi phép đo sau đó vẫn in ra số — toàn 0 — và trông y hệt một bảng đo thành công. */
  if (host.querySelectorAll('*').length < 50) {
    throw new Error(`App khong mount duoc: chi ${host.querySelectorAll('*').length} node`);
  }

  const rows: Record<string, unknown>[] = [];
  const ghi = (row: Record<string, unknown>) => { rows.push(row); console.log(JSON.stringify(row)); };

  /**
   * ĐO MỘT THAO TÁC LẶP LẠI, BÁO TRUNG VỊ CHỨ KHÔNG BÁO TRUNG BÌNH.
   *
   * Một lượt GC của V8 rơi vào giữa vòng đo đội trung bình lên gấp đôi — và đó chính là thứ làm
   * hai lượt chạy liền nhau chênh 2× ở bản đầu của file này. Trung vị bỏ qua cú nhảy đó; `p90`
   * in kèm để không giấu mất phần đuôi (nếu đuôi mới là chỗ người dùng thấy giật thì nó phải
   * hiện ra chứ không bị trung vị nuốt). `am` = số lượt chạy nóng máy trước khi bấm giờ.
   */
  const doLap = async (nhan: string, lan: number, viec: (i: number) => void, am = 5, them: Record<string, unknown> = {}) => {
    for (let i = 0; i < am; i += 1) await act(async () => viec(i));
    reset();
    const mau: number[] = [];
    for (let i = 0; i < lan; i += 1) {
      const t0 = performance.now();
      await act(async () => viec(i));
      mau.push(performance.now() - t0);
    }
    const sx = [...mau].sort((a, b) => a - b);
    ghi({
      do: nhan, N,
      msTrungVi: +sx[Math.floor(sx.length / 2)].toFixed(2),
      msP90: +sx[Math.min(sx.length - 1, Math.floor(sx.length * 0.9))].toFixed(2),
      veLaiMoiLuot: +(commits / lan).toFixed(2),
      msReactMoiLuot: +(actual / lan).toFixed(2),
      ...them,
    });
  };

  const paths = Array.from({ length: N }, (_, i) => `/tmp/anh/IMG_${String(i).padStart(4, '0')}.JPG`);

  /* ---- A · mở thư mục → lưới hiện -------------------------------------------------------
     ĐO ĐÚNG PHA ĐỒNG BỘ + LƯỢT VẼ ĐẦU. `addPhotos` bắn `void loadThumbs()` rồi trả về ngay, nên
     nếu đo tới lúc «xong hết» thì con số này nuốt luôn phép đo F và không ai biết cái nào chậm. */
  reset();
  let t = performance.now();
  await act(async () => { useStore.getState().addPhotos(paths); });
  ghi({ do: 'A mo-thu-muc', N, ms: +(performance.now() - t).toFixed(1), commits, msReact: +actual.toFixed(1), domNodes: host.querySelectorAll('*').length });

  /* ---- F · lấp đầy N thumbnail (mở cổng `/thumb`, `addPhotos` đã châm ngòi từ A) ---------- */
  reset();
  const created0 = urlsCreated;
  t = performance.now();
  moCong();
  /* Chờ tới khi mọi ảnh có `thumbUrl` (chuỗi rỗng = đã thử và hỏng, cũng tính là xong). */
  for (let i = 0; i < 20000; i++) {
    const ps: any = useStore.getState().photos;
    if (Object.values(ps).every((p: any) => p.thumbUrl != null)) break;
    await tick();
  }
  const msThumbs = performance.now() - t;
  const coThumb = Object.values(useStore.getState().photos).filter((p: any) => p.thumbUrl).length;
  if (process.env.SOI) {
    const xau = Object.values(useStore.getState().photos).filter((p: any) => !p.thumbUrl);
    console.log('SOI thieu-thumb', xau.length, JSON.stringify(xau.slice(0, 5).map((p: any) => ({ name: p.name, thumbUrl: p.thumbUrl, error: p.error }))));
  }
  ghi({ do: 'F lap-thumbnail', N, ms: +msThumbs.toFixed(1), msMoiAnh: +(msThumbs / Math.max(1, N)).toFixed(2), coThumb, veLai: commits, msReact: +actual.toFixed(1), blobTao: urlsCreated - created0 });

  /* ---- B · mở một ảnh ra khung xem -------------------------------------------------------
     Đo pha ĐỒNG BỘ (store + vẽ lại), không tính thời gian engine giải mã 45 MP — engine bị chặn.
     Con số này là «phần app tự chuốc» mỗi lần bấm sang ảnh khác. */
  const ids = useStore.getState().photoIds;
  reset();
  t = performance.now();
  await act(async () => { useStore.getState().selectPhoto(ids[0]); });
  const msOpen1 = performance.now() - t;
  reset();
  t = performance.now();
  await act(async () => { useStore.getState().selectPhoto(ids[1]); });
  ghi({ do: 'B mo-anh', N, msLanDau: +msOpen1.toFixed(1), msDoiAnh: +(performance.now() - t).toFixed(1), commits, msReact: +actual.toFixed(1) });

  /* ---- C · kéo slider liên tục 3 giây (180 khung @60 Hz) -------------------------------- */
  const st = useStore.getState();
  await doLap('C keo-slider-3s', 180, (i) => st.setParam('color.exposure' as any, ((i % 40) - 20) / 20 as any, 'drag'));

  /* ---- D · đổi tab ----------------------------------------------------------------------- */
  const tabs = ['color', 'portrait', 'makeup', 'reshape', 'lut'];
  await doLap('D doi-tab', 20, (i) => useStore.getState().setSection?.(tabs[i % tabs.length] as any));

  /* ---- E · bật/tắt lưới cull ------------------------------------------------------------- */
  /* Cho một nửa lô mang cờ để bộ lọc thật sự phải làm việc (lọc rỗng là phép đo dối). */
  await act(async () => { useStore.getState().setCull?.(ids.filter((_, i) => i % 2 === 0), 'pick' as any); });
  await doLap('E loc-cull', 10, (i) => useStore.getState().setStripFilter?.((i % 2 ? 'pick' : 'all') as any), 4);
  await act(async () => useStore.getState().setStripFilter?.('all' as any));

  /* ---- H · ⌘A CHỌN CẢ LÔ rồi bật/tắt lọc -------------------------------------------------
     Đây là ca mà `selectedIds.includes()` trong vòng lặp N ô của dải phim tính O(N²): lô 2000
     ảnh đang chọn cho bốn triệu phép so MỖI lượt vẽ. Không có bước ⌘A thì `selectedIds` rỗng và
     phép đo không bao giờ chạm tới nó. */
  await act(async () => useStore.getState().selectAllVisible?.());
  await doLap('H chonhet+loc', 10, (i) => useStore.getState().setStripFilter?.((i % 2 ? 'pick' : 'all') as any), 4, { dangChon: useStore.getState().selectedIds.length });
  await act(async () => { useStore.getState().setStripFilter?.('all' as any); useStore.getState().clearSelection?.(); });

  /* ---- I · bật panel lưới (nút mũi tên ở dải phim) --------------------------------------
     KHÁC chế độ lưới G: đây là tấm kính `LibraryPanel` phủ tạm lên khung xem, và nó dựng THẲNG
     N ô (không ảo hoá như `GridView`). Đo riêng để biết mở nó với lô lớn có treo không. */
  await doLap('I panel-luoi', 6, (i) => useStore.getState().setStripExpanded?.(i % 2 === 0), 2);
  await act(async () => useStore.getState().setStripExpanded?.(false));

  /* ---- J · bật chế độ lưới G (GridView, có ảo hoá) --------------------------------------- */
  await doLap('J che-do-luoi', 6, (i) => useStore.getState().setGridMode?.(i % 2 === 0), 2);
  await act(async () => useStore.getState().setGridMode?.(false));

  /* ---- G · RAM + blob còn sống ----------------------------------------------------------- */
  g.gc?.();
  ghi({ do: 'G ram', N, heapMB: heapMB(), tangMB: +(heapMB() - heap0).toFixed(1), domNodes: host.querySelectorAll('*').length, blobTao: urlsCreated, blobNha: urlsRevoked, blobSong: urlsCreated - urlsRevoked });

  return rows;
}
