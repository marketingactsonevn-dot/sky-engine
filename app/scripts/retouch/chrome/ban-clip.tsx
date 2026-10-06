/**
 * BÀN ĐO VIEW-01 (18/09) — cảnh báo cháy / bết trên CHROME THẬT.
 *
 * jsdom không giải mã JPEG, không có canvas 2D, không layout: gate `check:clip` canh được VÒNG ĐỜI và
 * CÔNG nhưng mù với ba thứ chỉ trình duyệt thật trả lời được — (1) bộ giải mã JPEG của trình duyệt có
 * cho ra cùng số pixel chạm biên như `cv2` không (ngưỡng 254 / 1 đo bằng cv2), (2) lớp phủ có NẰM ĐÚNG
 * lên vùng trắng / đen của ảnh ở mọi mức zoom / pan / vạch chia không, (3) một lượt tính tốn bao nhiêu ms.
 *
 * Dựng `<Viewer>` THẬT (nhận ảnh qua prop — đúng lý do file ấy «không đăng ký store») cạnh `<Histogram>`
 * THẬT, dưới StrictMode. Ảnh do người lái bơm vào bằng base64 → `blob:` — cùng loại URL app thật dùng.
 * Engine bị chặn (cổng 9): bàn này không được châm tải lên máy đang sản xuất (§O).
 */
import '../../../src/index.css';

import React from 'react';
import { createRoot } from 'react-dom/client';

import { Viewer } from '../../../src/components/Viewer';
import { Histogram } from '../../../src/components/panels/Histogram';
import { setBaseUrl } from '../../../src/lib/api';
import { initUiScale } from '../../../src/lib/uiScale';
import { useCanhBaoClipStore } from '../../../src/store/useCanhBaoClipStore';
import type { ViewMode } from '../../../src/lib/types';

setBaseUrl('http://127.0.0.1:9');
initUiScale();

/* ── ĐẾM CÔNG — cài TRƯỚC khi mount ────────────────────────────────────────────────────────── */
const dem = { image: 0, docLon: 0, docNho: 0 };
const AnhThat = window.Image;
window.Image = new Proxy(AnhThat, { construct(t, a) { dem.image += 1; return new (t as any)(...a); } }) as typeof Image;
const docThat = CanvasRenderingContext2D.prototype.getImageData;
CanvasRenderingContext2D.prototype.getImageData = function doc(this: CanvasRenderingContext2D, ...a: any[]) {
  /* `Histogram` đọc bản ≤ 320 px; lớp cảnh báo đọc KHỔ TỰ NHIÊN của tấm xem thử ⇒ tách được theo bề rộng. */
  if (Number(a[2]) > 320) dem.docLon += 1; else dem.docNho += 1;
  return (docThat as any).apply(this, a);
} as typeof docThat;

interface TrangThai { before: string | null; after: string | null; viewMode: ViewMode; zoom: number; pan: { x: number; y: number } }
let datNgoai: ((f: (t: TrangThai) => TrangThai) => void) | null = null;

function Ban(): React.ReactElement {
  const [tt, setTt] = React.useState<TrangThai>({ before: null, after: null, viewMode: 'after', zoom: 1, pan: { x: 0, y: 0 } });
  React.useEffect(() => { datNgoai = setTt; return () => { datNgoai = null; }; }, []);
  return (
    <div className="flex h-screen w-screen bg-canvas text-ink">
      <div id="san-khau" className="relative min-w-0 flex-1">
        <Viewer
          beforeUrl={tt.before}
          afterUrl={tt.after}
          viewMode={tt.viewMode}
          onViewModeChange={(m) => setTt((c) => ({ ...c, viewMode: m }))}
          zoom={tt.zoom}
          onZoomChange={(z) => setTt((c) => ({ ...c, zoom: z }))}
          pan={tt.pan}
          onPanChange={(p) => setTt((c) => ({ ...c, pan: p }))}
          comparable
          className="h-full w-full"
        />
      </div>
      <div id="cot-panel" className="w-[360px] shrink-0 bg-surface p-5">
        <Histogram src={tt.after ?? tt.before} />
      </div>
    </div>
  );
}

const khoUrl = new Map<string, string>();
const haiKhung = () => new Promise<void>((ok) => requestAnimationFrame(() => requestAnimationFrame(() => ok())));
const ngu = (ms: number) => new Promise<void>((ok) => setTimeout(ok, ms));
const lop = () => document.querySelector('canvas[data-canh-bao-clip]') as HTMLCanvasElement | null;
const anhSau = () => document.querySelector('#san-khau img.absolute.inset-0') as HTMLImageElement | null;
const hop = (r: DOMRect | undefined) => (r ? { x: r.x, y: r.y, w: r.width, h: r.height } : null);

const BC = {
  dem,
  /** base64 JPEG → `blob:` (đúng loại URL của app thật). */
  nap(ten: string, b64: string): string {
    const bin = atob(b64);
    const buf = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) buf[i] = bin.charCodeAt(i);
    const url = URL.createObjectURL(new Blob([buf], { type: 'image/jpeg' }));
    khoUrl.set(ten, url);
    return url;
  },
  async dat(p: Partial<{ before: string; after: string; viewMode: ViewMode; zoom: number; pan: { x: number; y: number } }>): Promise<void> {
    datNgoai?.((c) => ({
      ...c,
      ...(p.before !== undefined ? { before: khoUrl.get(p.before) ?? null } : {}),
      ...(p.after !== undefined ? { after: khoUrl.get(p.after) ?? null } : {}),
      ...(p.viewMode ? { viewMode: p.viewMode } : {}),
      ...(p.zoom ? { zoom: p.zoom } : {}),
      ...(p.pan ? { pan: p.pan } : {}),
    }));
    await haiKhung();
  },
  async co(ben: 'hi' | 'lo', bat: boolean): Promise<void> { useCanhBaoClipStore.getState().datClip(ben, bat); await haiKhung(); },
  async zebra(bat: boolean): Promise<void> { useCanhBaoClipStore.getState().datZebra(bat); await haiKhung(); },
  /** Bấm NÚT THẬT trên biểu đồ (không gọi store) — đường của người dùng. */
  async bam(ben: 'hi' | 'lo' | 'zebra'): Promise<boolean> {
    const n = document.querySelector(`[data-clip-nut="${ben}"]`) as HTMLButtonElement | null;
    n?.click();
    await haiKhung();
    return !!n;
  },
  /** Chờ lớp phủ vẽ xong cho trạng thái hiện tại (hoặc xác nhận nó vắng mặt), rồi chụp số. */
  async doi(mongCo: boolean, hanMs = 4000): Promise<Record<string, unknown>> {
    const t0 = performance.now();
    const lanTruoc = Number(lop()?.dataset.soLanVe ?? 0);
    while (performance.now() - t0 < hanMs) {
      const c = lop();
      if (!mongCo && !c) break;
      if (mongCo && c && c.dataset.canhBaoClip === 'hien' && Number(c.dataset.soLanVe ?? 0) >= Math.max(1, lanTruoc)) break;
      await ngu(20);
    }
    await ngu(120); // cho Histogram đo xong src mới + một khung paint
    await haiKhung();
    const c = lop();
    const a = anhSau();
    const nut = (b: string) => document.querySelector(`[data-clip-nut="${b}"]`) as HTMLElement | null;
    return {
      coLop: !!c,
      hien: c?.dataset.canhBaoClip ?? null,
      soHi: c ? Number(c.dataset.soHi) : null,
      soLo: c ? Number(c.dataset.soLo) : null,
      msDocPixel: c ? Number(c.dataset.msDocPixel) : null,
      msPhanLoai: c ? Number(c.dataset.msPhanLoai) : null,
      soLanVe: c ? Number(c.dataset.soLanVe) : null,
      khoLop: c ? [c.width, c.height] : null,
      khoAnh: a ? [a.naturalWidth, a.naturalHeight] : null,
      hopLop: hop(c?.getBoundingClientRect()),
      hopAnh: hop(a?.getBoundingClientRect()),
      clipLop: c?.style.clipPath ?? null,
      clipAnh: a?.style.clipPath ?? null,
      denHi: nut('hi')?.dataset.clipDen ?? null,
      denLo: nut('lo')?.dataset.clipDen ?? null,
      lomHi: nut('hi')?.getAttribute('aria-pressed') ?? null,
      lomLo: nut('lo')?.getAttribute('aria-pressed') ?? null,
      coNutZebra: !!nut('zebra'),
      dem: { ...dem },
    };
  },
  hopChup(): Record<string, unknown> {
    return {
      sanKhau: hop(document.getElementById('san-khau')?.getBoundingClientRect()),
      bieuDo: hop(document.querySelector('#cot-panel canvas')?.parentElement?.getBoundingClientRect()),
      dpr: window.devicePixelRatio,
    };
  },
};
(window as unknown as { BC: typeof BC }).BC = BC;

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <Ban />
  </React.StrictMode>,
);
