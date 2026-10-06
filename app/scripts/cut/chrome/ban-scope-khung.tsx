/**
 * TRANG ĐO «BẢNG SCOPE TRÊN KHUNG XEM FAST CUT» (SCOPE-FC, 24/09) — phía trình duyệt của `do-scope-khung.ts`.
 *
 * Không phải màn hình sản phẩm. Gắn `VideoPlayer` THẬT (cùng `index.css`) với một clip tổng hợp 1080×1920 H.264
 * (`_do-scope-khung.mp4`, người lái đẻ bằng ffmpeg lavfi rồi xoá — không commit) và đo năm câu jsdom không trả
 * lời được: (1) một lượt chụp khung đang dừng tốn bao nhiêu ms trên luồng chính (chép 320 px + mã PNG + giải mã
 * + đếm + tô); (2) tua dồn 60 bước lúc dừng: bao nhiêu lượt chụp, luồng chính bận thêm bao nhiêu so với bảng
 * đóng; (3) ĐANG PHÁT: 0 lượt chụp, nhịp khung như bảng đóng; (4) PNG không mất mát — bản scope đọc trùng từng
 * byte bản chép; (5) clip có màu ⇒ scope đọc khung ĐÃ chỉnh (sáng hơn khung trần).
 */
import React from 'react';
import { createRoot } from 'react-dom/client';
import '../../../src/index.css';
import { VideoPlayer } from '../../../src/cut/components/VideoPlayer';
import { useStore } from '../../../src/cut/store/useStore';
import { useScopeStore } from '../../../src/store/useScopeStore';

const CLIP = '/scripts/cut/chrome/_do-scope-khung.mp4';
const s = useStore.getState();
s.clearAll();
s.setSourceRef({ path: '/tmp/do-scope.mp4', name: 'do-scope.mp4', sizeBytes: 1 });
s.loadSourceClip('do-scope.mp4', 8);
s.setVideoSource(CLIP, 'do-scope.mp4', 8);
s.setCurrentTime(1);

createRoot(document.getElementById('goc')!).render(React.createElement(React.StrictMode, null, React.createElement(VideoPlayer)));

/* ── ĐO: bọc drawImage (nguồn khung → canvas chép), toBlob (wall), createObjectURL (URL khung mới nhất) ── */
const so = { chup: 0, msChep: [] as number[], msMa: [] as number[], urlCuoi: '' as string, pxMaCuoi: null as Uint8ClampedArray | null };
const veThat = CanvasRenderingContext2D.prototype.drawImage;
CanvasRenderingContext2D.prototype.drawImage = function ve(this: CanvasRenderingContext2D, ...a: any[]) {
  const t0 = performance.now();
  const kq = (veThat as any).apply(this, a);
  const laKhung = a[0] instanceof HTMLVideoElement || (a[0] instanceof HTMLCanvasElement && a[0].hasAttribute('data-xemthu-mau'));
  if (laKhung && this.canvas.width <= 320) {
    so.chup += 1;
    so.msChep.push(performance.now() - t0);
  }
  return kq;
} as typeof veThat;
const blobThat = HTMLCanvasElement.prototype.toBlob;
HTMLCanvasElement.prototype.toBlob = function toBlob(this: HTMLCanvasElement, cb: BlobCallback, ...a: any[]) {
  /* Pixel CHÍNH canvas đem mã (đọc lại trước khi mã — chỉ bàn đo làm, app không đọc) ⇒ phép (4) so PNG với nó. */
  if (doPng) so.pxMaCuoi = this.getContext('2d')!.getImageData(0, 0, this.width, this.height).data;
  const t0 = performance.now();
  return blobThat.call(this, (b) => { so.msMa.push(performance.now() - t0); cb(b); }, ...a);
} as typeof blobThat;
let doPng = false;
const taoThat = URL.createObjectURL;
URL.createObjectURL = (b: Blob | MediaSource) => {
  const u = taoThat(b);
  if (b instanceof Blob && b.type === 'image/png') so.urlCuoi = u;
  return u;
};

/* Tác vụ dài + nhịp khung. */
let banDai = 0;
let soDai = 0;
try {
  new PerformanceObserver((ds) => { for (const e of ds.getEntries()) { banDai += e.duration; soDai += 1; } }).observe({ type: 'longtask', buffered: false });
} catch { /* không có longtask API */ }
let moc: number[] = [];
let dem = false;
const vong = (t: number) => { if (dem) moc.push(t); requestAnimationFrame(vong); };
requestAnimationFrame(vong);
const nghi = (ms: number) => new Promise((r) => setTimeout(r, ms));
const canvasScope = () => document.querySelector('[data-scope-canvas]') as HTMLCanvasElement | null;
const tv = (a: number[]) => (a.length ? [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)] : NaN);
const p95 = (a: number[]) => (a.length ? [...a].sort((x, y) => x - y)[Math.floor(a.length * 0.95)] : NaN);
async function choDem(truoc: number, hanMs = 3000): Promise<boolean> {
  const het = performance.now() + hanMs;
  while (performance.now() < het) {
    if (Number(canvasScope()?.dataset.soLanDem ?? 0) > truoc) return true;
    await nghi(4);
  }
  return false;
}
function video(): HTMLVideoElement | null {
  return document.querySelector('video[data-video-role="active"]') as HTMLVideoElement | null;
}
async function choKhung(): Promise<void> {
  for (let i = 0; i < 400; i += 1) {
    const v = video();
    if (v && v.readyState >= 2 && !v.seeking) return;
    await nghi(10);
  }
}
/** Trung bình luma của một ảnh (URL) ở khổ tự nhiên. */
async function luma(url: string): Promise<{ w: number; h: number; y: number; data: Uint8ClampedArray }> {
  const im = new Image();
  im.src = url;
  await im.decode();
  const c = document.createElement('canvas');
  c.width = im.naturalWidth;
  c.height = im.naturalHeight;
  const x = c.getContext('2d', { willReadFrequently: true })!;
  x.drawImage(im, 0, 0);
  const d = x.getImageData(0, 0, c.width, c.height).data;
  let t = 0;
  for (let i = 0; i < d.length; i += 4) t += 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
  return { w: c.width, h: c.height, y: t / (d.length / 4), data: d };
}

(window as unknown as { BSK: object }).BSK = {
  san: async () => { await choKhung(); return !!video(); },
  mo: (b: boolean) => { useScopeStore.getState().datMoCut(b); return b; },
  kieu: (k: 'hs' | 'lab' | 'wave' | 'parade') => { useScopeStore.getState().datKieu(k); return k; },
  /** (1) N lượt tua lúc dừng, mỗi lượt đợi scope đếm xong: công từng khâu. */
  async motLuot(n: number) {
    useScopeStore.getState().datMoCut(true);
    await nghi(300);
    const kq: Array<{ chep: number; ma: number; docPixel: number; dem: number; to: number; tuong: number }> = [];
    for (let i = 0; i < n; i += 1) {
      const truoc = Number(canvasScope()?.dataset.soLanDem ?? 0);
      const c0 = so.msChep.length;
      const m0 = so.msMa.length;
      const t0 = performance.now();
      useStore.getState().setCurrentTime(0.5 + ((i * 0.37) % 6));
      const ok = await choDem(truoc);
      const cv = canvasScope();
      if (!ok || !cv) continue;
      kq.push({
        chep: so.msChep.slice(c0).reduce((a, b) => a + b, 0),
        ma: so.msMa.slice(m0).reduce((a, b) => a + b, 0),
        docPixel: Number(cv.dataset.msDocPixel),
        dem: Number(cv.dataset.msDem),
        to: Number(cv.dataset.msTo),
        tuong: performance.now() - t0,
      });
      await nghi(60);
    }
    const cot = (k: keyof (typeof kq)[number]) => [tv(kq.map((x) => x[k])), p95(kq.map((x) => x[k]))];
    return { n: kq.length, kieu: canvasScope()?.dataset.kieu, chep: cot('chep'), ma: cot('ma'), docPixel: cot('docPixel'), dem: cot('dem'), to: cot('to'), tuong: cot('tuong') };
  },
  /** (2) Tua dồn: 60 bước cách 16 ms lúc dừng. */
  async tuaDon(moBang: boolean) {
    useScopeStore.getState().datMoCut(moBang);
    await nghi(400);
    const c0 = so.chup;
    banDai = 0; soDai = 0; moc = []; dem = true;
    for (let i = 0; i < 60; i += 1) {
      useStore.getState().setCurrentTime(1 + i * 0.05);
      await nghi(16);
    }
    await nghi(600);
    dem = false;
    const kc = moc.slice(1).map((t, i) => t - moc[i]);
    return { moBang, chup: so.chup - c0, banDaiMs: Math.round(banDai), soTacVuDai: soDai, p50: tv(kc), p95: p95(kc), max: Math.max(...kc) };
  },
  /** (3) Phát 3 s. */
  async phat(moBang: boolean) {
    useScopeStore.getState().datMoCut(moBang);
    useStore.getState().setCurrentTime(0.2);
    await nghi(400);
    const c0 = so.chup;
    const m0 = so.msMa.length;
    banDai = 0; soDai = 0; moc = []; dem = true;
    useStore.getState().setIsPlaying(true);
    await nghi(3000);
    /* Đếm TRƯỚC khi dừng: lượt chụp khi dừng là đúng hợp đồng («cập nhật khi dừng»), không phải lượt chụp lúc phát. */
    const chupKhiPhat = so.chup - c0;
    const maKhiPhat = so.msMa.length - m0;
    const nhan = document.querySelector('[data-scope-cho]')?.textContent ?? null;
    useStore.getState().setIsPlaying(false);
    dem = false;
    const kc = moc.slice(1).map((t, i) => t - moc[i]);
    const c1 = so.chup;
    await nghi(500);
    return { moBang, chupKhiPhat, maKhiPhat, chupSauKhiDung: so.chup - c1, p50: tv(kc), p95: p95(kc), khung: kc.length, banDaiMs: Math.round(banDai), nhanLucPhat: nhan };
  },
  /** (4) PNG không mất mát: chép khung đang dừng ở 320 px TRỰC TIẾP, so với ảnh mà scope đọc. (5) màu. */
  async chatLuong() {
    useScopeStore.getState().datMoCut(true);
    doPng = true;
    useStore.getState().setCurrentTime(2.3);
    await nghi(800);
    await choKhung();
    await nghi(300);
    const v = video()!;
    const anhScope = await luma(so.urlCuoi);
    const c = document.createElement('canvas');
    c.width = anhScope.w;
    c.height = anhScope.h;
    const x = c.getContext('2d', { willReadFrequently: true })!;
    (veThat as any).call(x, v, 0, 0, c.width, c.height);
    const truc = x.getImageData(0, 0, c.width, c.height).data;
    /* (4a) PNG: pixel canvas đem mã ↔ pixel ảnh scope giải mã — phải trùng từng byte. (4b) Cùng khung chép lại
       qua canvas CPU (`willReadFrequently`): lệch ≤ 1 là hai đường đổi YUV→RGB (GPU ↔ CPU) làm tròn khác nhau,
       không phải PNG — ghi để lượt sau không đọc nhầm. */
    let lechPng = -1;
    if (so.pxMaCuoi && so.pxMaCuoi.length === anhScope.data.length) {
      lechPng = 0;
      for (let i = 0; i < anhScope.data.length; i += 1) lechPng = Math.max(lechPng, Math.abs(so.pxMaCuoi[i] - anhScope.data[i]));
    }
    doPng = false;
    let lechMax = 0;
    for (let i = 0; i < truc.length; i += 1) lechMax = Math.max(lechMax, Math.abs(truc[i] - anhScope.data[i]));
    /* (5) Bật màu cho mọi clip (+40 phơi sáng) ⇒ khung chụp phải qua lớp màu và sáng hơn. */
    const truocMau = so.chup;
    for (const sg of useStore.getState().segments) useStore.getState().updateSegment(sg.id, { mau: { phoiSang: 40 } });
    await nghi(1200);
    const coLopMau = !!document.querySelector('canvas[data-xemthu-mau]');
    const anhMau = await luma(so.urlCuoi);
    for (const sg of useStore.getState().segments) useStore.getState().updateSegment(sg.id, { mau: undefined });
    await nghi(600);
    return { kho: [anhScope.w, anhScope.h], lechPng, lechMaxPng: lechMax, lumaTran: Math.round(anhScope.y * 10) / 10, lumaCoMau: Math.round(anhMau.y * 10) / 10, coLopMau, chupSauDoiMau: so.chup - truocMau };
  },
};
