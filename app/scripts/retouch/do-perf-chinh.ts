/**
 * ĐO THĂM DÒ — MŨI P (28/08): «retouch tụt sau ~10–15 chỉnh thường» có phải việc SUPERLINEAR không?
 *
 *   node scripts/retouch/run-vite.mjs scripts/retouch/do-perf-chinh.ts
 *
 * KHÔNG PHẢI GATE — đây là cái cân. Nó dựng <App> thật + store thật trong jsdom, làm 0 → 5 → 10
 * → 15 chỉnh «thường» (commit color / portrait / reshape / LUT), và sau MỖI nấc đo lại CÙNG MỘT
 * cú kéo chuẩn (8 tick drag + 1 commit trên color.exposure) bằng các phép ĐẾM VIỆC:
 *
 *   · số request /preview của cú kéo chuẩn        (phải đứng yên theo số chỉnh đã làm)
 *   · số commit React của cả cây <App>            (Profiler — phải đứng yên)
 *   · số lượt ghi `photos` của store              (phải đứng yên)
 *   · tổng listener store bị gọi trong cú kéo     (số lượt notify × số subscriber — bậc phải yên)
 *   · kích thước ngăn xếp history (số bước, byte) (tuyến tính theo chỉnh, trần 80 — theo thiết kế)
 *   · byte serialize một lượt tự-lưu phiên        (phải đứng yên theo số chỉnh)
 *
 * Every number is a COUNT, not a clock reading (§P-9 of `docs/BAY-CHUNG.md`).
 */
import { moMoiTruong } from '../cut/dom-that';
const { win } = moMoiTruong();
const g: any = globalThis;
g.IS_REACT_ACT_ENVIRONMENT = true;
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
g.window.HTMLCanvasElement.prototype.getContext = () => null;
g.localStorage = g.window.localStorage;
g.Image = g.window.Image;

/* ── engine giả: /preview trả NGAY, chỉ đếm ─────────────────────────────────────────────── */
let demPreview = 0;
let demAnalyze = 0;
let byteBodyPreview = 0;
const taoResp = () => ({
  ok: true, status: 200, statusText: 'OK',
  headers: { get: () => null },
  blob: async () => ({ size: 9, type: 'image/jpeg' }),
  json: async () => ({}),
  text: async () => '',
  arrayBuffer: async () => new ArrayBuffer(0),
  body: null,
});
g.fetch = (url: any, init?: any) => {
  const u = String(url);
  if (u.includes('/preview')) {
    demPreview += 1;
    byteBodyPreview += init?.body ? String(init.body).length : 0;
  }
  if (u.includes('/analyze')) demAnalyze += 1;
  return Promise.resolve({
    ...taoResp(),
    json: async () => (u.includes('/presets') ? { presets: [], dir: '/tmp' } : {}),
  });
};
g.window.fetch = g.fetch;
let demUrl = 0;
g.URL.createObjectURL = () => `blob:perf/${(demUrl += 1)}`;
g.URL.revokeObjectURL = () => {};
win.URL.createObjectURL = g.URL.createObjectURL;
win.URL.revokeObjectURL = g.URL.revokeObjectURL;

const nghi = () => new Promise((r) => setTimeout(r, 0));
const nguMs = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function cho(dk: () => boolean, lan = 4000): Promise<boolean> {
  for (let i = 0; i < lan; i += 1) { if (dk()) return true; await nghi(); }
  return dk();
}

export async function main() {
  const React = await import('react');
  const { act } = React as any;
  const { createRoot } = await import('react-dom/client');
  const { useStore } = await import('../../src/store/useStore');
  const { buildRetouchSessionDoc } = await import('../../src/lib/sessionPersist');
  const { App } = await import('../../src/App');
  const st = () => useStore.getState() as any;

  /* Sổ ĐẾM store: mỗi set() gọi mọi listener — đếm cả hai để thấy tích của chúng. */
  let ghiPhotos = 0;
  let notify = 0;
  useStore.subscribe((a: any, b: any) => { notify += 1; if (a.photos !== b.photos) ghiPhotos += 1; });

  /* Profiler quanh <App>: đếm COMMIT của cả cây (không đo ms). */
  let commitApp = 0;
  const host: HTMLElement = win.document.createElement('div');
  win.document.body.appendChild(host);
  const root = createRoot(host);
  await act(async () => {
    root.render(
      React.createElement(
        (React as any).Profiler,
        { id: 'app', onRender: () => { commitApp += 1; } },
        React.createElement(App),
      ),
    );
  });

  st().addPhotos(Array.from({ length: 12 }, (_, k) => `/perf/IMG_${k}.JPG`));
  await cho(() => Object.values(st().photos).every((p: any) => p.thumbUrl != null));
  await act(async () => { st().selectPhoto(st().photoIds[0]); });
  await cho(() => st().previewState.phase === 'idle', 6000);
  await nguMs(50);

  /** Một «chỉnh thường»: commit một tham số rồi chờ preview lặng. */
  const motChinh = async (path: string, v: number) => {
    await act(async () => { st().setParam(path, v, 'commit'); });
    await cho(() => st().previewState.phase === 'idle', 6000);
    await nguMs(10);
  };
  const MIX: [string, (i: number) => number][] = [
    ['color.exposure', (i) => 0.1 + i * 0.02],
    ['skin.smooth', (i) => 0.3 + i * 0.02],
    ['reshape.face_l', (i) => 5 + i],
    ['color.lut_amount', (i) => 10 + i],
    ['color.contrast', (i) => 0.05 + i * 0.01],
  ];

  /** Cú kéo CHUẨN: 8 tick drag + 1 commit trên color.exposure — đo bằng đếm. */
  const keoChuan = async () => {
    // chờ mọi việc idle (analyze/prefetch) lặng hẳn trước khi lên cân
    await nguMs(1400);
    const p0 = demPreview; const c0 = commitApp; const g0 = ghiPhotos; const n0 = notify;
    for (let i = 0; i < 8; i += 1) {
      await act(async () => { st().setParam('color.exposure', 0.01 * i, 'drag'); });
      await nguMs(8);
    }
    await act(async () => { st().setParam('color.exposure', 0.09, 'commit'); });
    await cho(() => st().previewState.phase === 'idle', 6000);
    await nguMs(120); // vét nốt các flush/chain
    return { req: demPreview - p0, commit: commitApp - c0, ghi: ghiPhotos - g0, notify: notify - n0 };
  };

  const bang: any[] = [];
  let daChinh = 0;
  for (const nac of [0, 5, 10, 15]) {
    while (daChinh < nac) {
      const [path, f] = MIX[daChinh % MIX.length];
      await motChinh(path, f(daChinh));
      daChinh += 1;
    }
    const s = st();
    const doc = buildRetouchSessionDoc(s);
    const t0 = performance.now();
    const byteDoc = JSON.stringify(doc).length;
    const msDoc = performance.now() - t0;
    const kq = await keoChuan();
    bang.push({
      nac,
      ...kq,
      lichSuBuoc: s.history.length,
      lichSuByte: JSON.stringify(s.history).length,
      byteDoc,
      msDoc: Math.round(msDoc * 10) / 10,
      byteBody1Keo: 0,
    });
    console.log(
      `nấc ${String(nac).padStart(2)} chỉnh · kéo chuẩn: ${kq.req} req /preview · ${kq.commit} commit React · ` +
      `${kq.ghi} ghi photos · ${kq.notify} notify · history ${s.history.length} bước / ${JSON.stringify(s.history).length} B · doc tự-lưu ${byteDoc} B`,
    );
  }

  /* Kéo chuẩn trên nhóm ADAPT (reshape): phải là 0 request lúc kéo, 1 ở commit — mọi nấc. */
  {
    await nguMs(1400);
    const p0 = demPreview;
    for (let i = 0; i < 8; i += 1) {
      await act(async () => { st().setParam('reshape.face_l', i, 'drag'); });
      await nguMs(8);
    }
    const trongKeo = demPreview - p0;
    await act(async () => { st().setParam('reshape.face_l', 9, 'commit'); });
    await cho(() => st().previewState.phase === 'idle', 6000);
    await nguMs(120);
    console.log(`kéo ADAPT (reshape) ở nấc 15: ${trongKeo} req trong lúc kéo · ${demPreview - p0} req cả cú (kỳ vọng 0 · 1)`);
  }

  console.log('\nBẢNG:', JSON.stringify(bang, null, 1));
  await act(async () => { root.unmount(); });
  host.remove();
}
