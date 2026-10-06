/**
 * BÀN ĐO HM-RT-02 — bảng scope trên CHROME THẬT: `<Viewer>` thật + `<Histogram>` thật (nút scope,
 * `<Scopes>`, lớp dấu điểm đo), dưới StrictMode. jsdom của `check:retouch:scope` canh VÒNG ĐỜI và CÔNG;
 * bàn này trả lời hai câu chỉ trình duyệt thật trả lời được: (1) mỗi khung `/preview` bảng scope MỞ tốn
 * thêm bao nhiêu ms trên luồng chính (giải mã + đọc bản 320 px + đếm + tô + đọc điểm đo), so với lượt đọc
 * pixel của chính biểu đồ; (2) giao diện nằm đúng chỗ (ảnh chụp bằng Browser pane).
 *
 * Ảnh: một tấm JPEG 1600 px q88 4:2:0 — đúng khổ và kiểu nén của tấm xem thử engine trả — người đo đặt ở
 * `_do-scope-proxy.jpg` cạnh file này (KHÔNG commit: ảnh khách). Mỗi lượt dựng `blob:` MỚI từ cùng byte ⇒
 * trình duyệt phải giải mã lại, đúng như mỗi khung `/preview`. Engine bị chặn (cổng 9).
 * Chạy: vite dev cổng riêng (kho gom ngoài `node_modules` dùng chung), mở
 * `/scripts/retouch/chrome/do-scope.html`, gọi `window.__BS.chay(n)` (trả JSON, cũng in vào `#ket-qua`).
 * Browser pane chạy ẩn thì rAF đứng — vì thế bàn chờ bằng đồng hồ. Chỉ vite dev phục vụ; không vào bản cài.
 */
import '../../../src/index.css';

import React from 'react';
import { createRoot } from 'react-dom/client';

import { Viewer } from '../../../src/components/Viewer';
import { Histogram } from '../../../src/components/panels/Histogram';
import { setBaseUrl } from '../../../src/lib/api';
import { initUiScale } from '../../../src/lib/uiScale';
import { useScopeStore } from '../../../src/store/useScopeStore';
import type { KieuScope } from '../../../src/lib/scope';
import type { ViewMode } from '../../../src/lib/types';

setBaseUrl('http://127.0.0.1:9');
initUiScale();

/* ── ĐẾM + ĐO GIỜ lượt đọc pixel (cả biểu đồ lẫn scope) — cài TRƯỚC khi mount ─────────────────── */
const congDoc = { lan: 0, ms: 0 };
const docThat = CanvasRenderingContext2D.prototype.getImageData;
const veThat = CanvasRenderingContext2D.prototype.drawImage;
CanvasRenderingContext2D.prototype.getImageData = function doc(this: CanvasRenderingContext2D, ...a: any[]) {
  const t0 = performance.now();
  const kq = (docThat as any).apply(this, a);
  congDoc.lan += 1;
  congDoc.ms += performance.now() - t0;
  return kq;
} as typeof docThat;
CanvasRenderingContext2D.prototype.drawImage = function ve(this: CanvasRenderingContext2D, ...a: any[]) {
  /* drawImage của một `<img>` chưa giải mã LÀ lượt giải mã — tính vào công đọc. */
  const t0 = performance.now();
  const kq = (veThat as any).apply(this, a);
  if (a[0] instanceof HTMLImageElement) congDoc.ms += performance.now() - t0;
  return kq;
} as typeof veThat;

let datNgoai: ((u: string | null) => void) | null = null;

function Ban(): React.ReactElement {
  const [after, setAfter] = React.useState<string | null>(null);
  const [mode, setMode] = React.useState<ViewMode>('after');
  const [zoom, setZoom] = React.useState(1);
  const [pan, setPan] = React.useState({ x: 0, y: 0 });
  React.useEffect(() => { datNgoai = setAfter; return () => { datNgoai = null; }; }, []);
  return (
    <div className="flex h-screen w-screen bg-canvas text-ink">
      <div id="san-khau" className="relative min-w-0 flex-1">
        <Viewer
          beforeUrl={after}
          afterUrl={after}
          viewMode={mode}
          onViewModeChange={setMode}
          zoom={zoom}
          onZoomChange={setZoom}
          pan={pan}
          onPanChange={setPan}
          comparable
          className="h-full w-full"
        />
      </div>
      <div id="cot-panel" className="w-[360px] shrink-0 overflow-y-auto bg-surface p-5">
        <Histogram src={after} />
        <pre id="ket-qua" className="mt-4 text-mono-sm whitespace-pre-wrap text-ink-soft" />
      </div>
    </div>
  );
}

const ngu = (ms: number) => new Promise<void>((ok) => setTimeout(ok, ms));
/* KHÔNG chờ bằng rAF: Browser pane chạy ẩn thì rAF đứng hẳn (đo 24/09) — số đo lấy từ `dataset` của từng
   lượt (ms của CHÍNH phép tính), không phụ thuộc nhịp khung, nên chờ bằng đồng hồ là đủ. */
const haiKhung = () => ngu(30);
const canvasScope = () => document.querySelector('[data-scope-canvas]') as HTMLCanvasElement | null;
const trungVi = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : NaN; };

let byteAnh: ArrayBuffer | null = null;
const urlCu: string[] = [];
async function khungMoi(): Promise<string> {
  byteAnh ??= await (await fetch('/scripts/retouch/chrome/_do-scope-proxy.jpg')).arrayBuffer();
  const url = URL.createObjectURL(new Blob([byteAnh], { type: 'image/jpeg' }));
  urlCu.push(url);
  while (urlCu.length > 4) URL.revokeObjectURL(urlCu.shift()!);
  return url;
}

/** Một lượt: bơm N khung mới, chờ mỗi khung đọc xong, trả trung vị công đọc + dataset của scope. */
async function mot(ten: string, n: number): Promise<Record<string, number | string>> {
  const doc: number[] = [];
  const dem: number[] = [];
  const to: number[] = [];
  const diem: number[] = [];
  const docPx: number[] = [];
  for (let i = 0; i < n; i += 1) {
    const lan0 = Number(canvasScope()?.dataset.soLanDem ?? 0);
    const cd0 = { ...congDoc };
    datNgoai?.(await khungMoi());
    const t0 = performance.now();
    const coScope = !!canvasScope();
    /* Biểu đồ: 1 lượt đọc; scope mở: +1 (+ điểm đo). Chờ đủ số lượt đọc rồi thêm một nhịp. */
    while (performance.now() - t0 < 4000) {
      const du = coScope ? Number(canvasScope()?.dataset.soLanDem ?? 0) > lan0 && congDoc.lan > cd0.lan + 1 : congDoc.lan > cd0.lan;
      if (du) break;
      await ngu(5);
    }
    await ngu(60);
    await haiKhung();
    doc.push(congDoc.ms - cd0.ms);
    const c = canvasScope();
    if (c) {
      dem.push(Number(c.dataset.msDem));
      to.push(Number(c.dataset.msTo));
      docPx.push(Number(c.dataset.msDocPixel));
      if (c.dataset.msDiem) diem.push(Number(c.dataset.msDiem));
    }
  }
  return {
    ten,
    msDocPixelTong: +trungVi(doc).toFixed(2),
    msScopeDocPixel: +trungVi(docPx).toFixed(2),
    msScopeDem: +trungVi(dem).toFixed(2),
    msScopeTo: +trungVi(to).toFixed(2),
    msScopeDiem: diem.length ? +trungVi(diem).toFixed(2) : 0,
  };
}

const BS = {
  async chay(n = 15): Promise<unknown> {
    const st = useScopeStore.getState();
    const kq: unknown[] = [];
    st.datMo(false);
    await haiKhung();
    await mot('khoi', 3);
    kq.push(await mot('dong', n));
    st.datMo(true);
    await haiKhung();
    for (const k of ['hs', 'lab', 'wave', 'parade'] as KieuScope[]) {
      st.datKieu(k);
      await haiKhung();
      kq.push(await mot(`mo-${k}`, n));
    }
    st.datKieu('hs');
    st.themDiem(0.46, 0.33);
    st.themDiem(0.52, 0.36);
    st.themDiem(0.3, 0.7);
    st.themDiem(0.8, 0.2);
    await haiKhung();
    kq.push(await mot('mo-hs-4diem', n));
    const out = { ua: navigator.userAgent, dpr: devicePixelRatio, kq };
    const pre = document.getElementById('ket-qua');
    if (pre) pre.textContent = JSON.stringify(out, null, 1);
    return out;
  },
  async anh(): Promise<void> { datNgoai?.(await khungMoi()); await ngu(300); },
  store: useScopeStore,
};
(window as unknown as { __BS: typeof BS }).__BS = BS;

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <Ban />
  </React.StrictMode>,
);
