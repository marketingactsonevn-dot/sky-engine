/**
 * ĐO RE-RENDER CỦA <App> THẬT (PF-01/02/03, RT-02) — chạy qua `run-vite.mjs` (cần import.meta.env).
 *
 *   npm run do:perf                                                   (N=100 mặc định, N=… để đổi)
 *   node scripts/retouch/run-vite.mjs scripts/retouch/do-perf.ts      (y hệt, đường dài)
 *
 * `npm run do:perf -- --check` (HM-KT-11): chấm thêm SỐ ĐẾM (không chấm ms) theo bảng ngân sách — xem cuối file.
 *
 * KHÔNG PHẢI GATE — đây là THƯỚC ĐO, nên mang tiền tố `do:` chứ không phải `check:`, và
 * `check:tatca` cố ý không gọi (xem lý do đầy đủ ở đầu `do-filmstrip.ts`: số ms jsdom phụ thuộc
 * tải máy, ngưỡng cứng ở đây sẽ đỏ oan).
 *
 * Đếm bằng React.Profiler bọc <App> (số commit) + một counter trong ThumbButton là không chạm được
 * từ ngoài, nên đếm số NODE thumbnail được reconcile gián tiếp qua thời gian; thêm Profiler đếm
 * commit cho mỗi loại ghi store. Số in ra là jsdom + React dev: tuyệt đối lớn hơn WKWebView, tỉ lệ
 * trước/sau là thứ có nghĩa.
 */
import { moMoiTruong } from '../cut/dom-that';
moMoiTruong();
const g: any = globalThis;
g.IS_REACT_ACT_ENVIRONMENT = false;
setTimeout(() => { console.log('TIMEOUT'); process.exit(2); }, Number(process.env.PERF_TIMEOUT_MS ?? 180000)).unref?.();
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
g.fetch = async () => { throw new Error('no network'); };
g.window.fetch = g.fetch;
g.window.HTMLCanvasElement.prototype.getContext = () => null;
g.localStorage = g.window.localStorage;
g.Image = g.window.Image;
g.URL.createObjectURL = () => `blob:x/${Math.random()}`;
g.URL.revokeObjectURL = () => {};

export async function main() {
  const React = await import('react');
  const tick = () => new Promise((r) => setTimeout(r, 0));
  const act = async (fn: any) => { await fn(); await tick(); };
  const { createRoot } = await import('react-dom/client');
  const { useStore } = await import('../../src/store/useStore');
  const { App } = await import('../../src/App');
  const N = Number(process.env.N ?? 100);
  const host = document.createElement('div');
  document.body.appendChild(host);
  const root = createRoot(host);
  let commits = 0;
  let appActual = 0; // tổng actualDuration của các commit (ms)
  let writes = 0; // số lần store phát thay đổi (mỗi set() có đổi)
  const changedKeys = new Map<string, number>();
  useStore.subscribe((a: any, b: any) => {
    writes += 1;
    for (const k of Object.keys(a)) if (a[k] !== b[k]) changedKeys.set(k, (changedKeys.get(k) ?? 0) + 1);
  });
  const onRender = (_id: string, _phase: string, actual: number) => { commits += 1; appActual += actual; };
  await act(async () =>
    root.render(React.createElement(React.Profiler, { id: 'app', onRender }, React.createElement(App))),
  );
  await act(async () => { useStore.getState().addPhotos(Array.from({ length: N }, (_, i) => `/tmp/anh/IMG_${i}.JPG`)); });
  await act(async () => { useStore.getState().selectPhoto(useStore.getState().photoIds[0]); });
  await act(async () => { useStore.getState().setSection?.('color' as any); });
  const st = useStore.getState();
  const nodes = host.querySelectorAll('*').length;
  const K = 60;
  const out: Record<string, unknown>[] = [];
  const run = async (label: string, fn: (i: number) => void) => {
    for (let i = 0; i < 5; i++) await act(async () => fn(i));
    commits = 0; appActual = 0; writes = 0; changedKeys.clear();
    const t0 = performance.now();
    for (let i = 0; i < K; i++) await act(async () => fn(i));
    const wall = (performance.now() - t0) / K;
    const row = { label, N, domNodes: nodes, storeWrites: +(writes / K).toFixed(2), keys: [...changedKeys.keys()].join(','), commitsPerWrite: +(commits / K).toFixed(2), msActualPerWrite: +(appActual / K).toFixed(2), msWallPerWrite: +wall.toFixed(2) };
    out.push(row);
    console.log(JSON.stringify(row));
  };
  await run('setParam color.exposure drag', (i) => st.setParam('color.exposure' as any, (i % 20) / 10 as any, 'drag'));
  await run('setZoom', (i) => st.setZoom(1 + (i % 10) / 10));
  await run('_setPreviewState rendering/idle', (i) => st._setPreviewState(i % 2 ? { phase: 'rendering', since: 0 } as any : { phase: 'idle' } as any));
  await run('setHoverSlider', (i) => st.setHoverSlider(i % 2 ? ['skin.smooth'] : []));
  await run('pushToast+dismiss', () => { const id = st.pushToast('ok', 'x'); st.dismissToast(id); });
  /* Một khung preview «về»: _applyAfter + idle. Trước PF-03 là 2 set() rời = 2 commit. */
  await run('frame: _applyAfter(settle)', (i) => {
    st._setPreviewState({ phase: 'rendering', since: 0 } as any);
    st._applyAfter(st.photoId!, `blob:x/${i}`, 1, 100, true);
  });
  await run('setPan (ViewerPan only)', (i) => st.setPan({ x: i, y: i }));
  if (process.argv.includes('--check')) await chamNganSach(out);
  return out;
}

/**
 * `--check` (HM-KT-11): chấm hai SỐ ĐẾM mỗi dòng (lần ghi store, commit mỗi lần ghi) theo bảng `retouchReact`
 * của `scripts/tukiem/nganSach.mjs` — vượt thì thoát 1. KHÔNG chấm ms: số jsdom phụ thuộc tải (lẽ ở đầu file). Nhãn
 * dòng đo đổi thì bảng báo «thiếu» (đỏ) chứ không lặng lẽ xanh.
 */
const KHOA_DONG: Record<string, string> = {
  // `setParam … drag` không có khoá: số của nó trôi theo đồng hồ debounce — lý do ở bảng `retouchReact`.
  setZoom: 'zoom', '_setPreviewState rendering/idle': 'trangThaiXemThu',
  setHoverSlider: 'hoverThanh', 'pushToast+dismiss': 'toast', 'frame: _applyAfter(settle)': 'khungVe',
  'setPan (ViewerPan only)': 'pan',
};
async function chamNganSach(out: Record<string, unknown>[]) {
  // @ts-expect-error — module .mjs không khai kiểu; chỉ dùng hai hàm thuần.
  const ns = await import('../tukiem/nganSach.mjs');
  const buoc: Record<string, unknown> = {};
  for (const r of out) {
    const k = KHOA_DONG[String(r.label)];
    if (k) buoc[k] = { storeWrites: r.storeWrites, commitsPerWrite: r.commitsPerWrite };
  }
  if (ns.inBangNganSach(ns.danhGia({ buoc }, 'retouchReact'), 'retouchReact')) process.exitCode = 1;
}
