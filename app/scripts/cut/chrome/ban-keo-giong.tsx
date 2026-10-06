/**
 * TRANG ĐO «KÉO LỚP PHỦ: KHUNG/GIÂY» — phía trình duyệt của `do-keo-giong.ts` (HM-FC-05).
 *
 * Không phải màn hình sản phẩm. Gắn `VideoPlayer` THẬT (cùng `index.css`) với ba lớp chữ, đếm khung bằng rAF trong
 * lúc người lái (CDP `Input.dispatchMouseEvent`, sự kiện chuột THẬT của Chrome) kéo thân một lớp qua lại quanh tâm
 * khung. Hai chế độ cùng bàn: giữ ⌘ (đường không hít — đúng đường cũ) và không giữ (hít + vạch gióng).
 */
import React from 'react';
import { createRoot } from 'react-dom/client';
import '../../../src/index.css';
import { VideoPlayer } from '../../../src/cut/components/VideoPlayer';
import { useStore } from '../../../src/cut/store/useStore';

const s = useStore.getState();
s.clearAll();
s.setSourceRef({ path: '/tmp/nguon-do.mp4', name: 'nguon-do.mp4', sizeBytes: 1 });
s.loadSourceClip('nguon-do.mp4', 100);
s.setCurrentTime(1);
s.addOverlay({ id: 'ten', type: 'text', text: 'Hà My & Minh Quân', startTime: 0, duration: 10, positionX: 45, positionY: 70, fontSize: 40, color: '#ffffff', opacity: 1 });
s.addOverlay({ id: 'ngay', type: 'text', text: '24 · 09 · 2026', startTime: 0, duration: 10, positionX: 30, positionY: 20, fontSize: 32, color: '#ffffff', opacity: 1 });
s.addOverlay({ id: 'noi', type: 'text', text: 'Đà Lạt', startTime: 0, duration: 10, positionX: 70, positionY: 40, fontSize: 32, color: '#ffffff', opacity: 1 });
s.setSelectedOverlayId(null);

createRoot(document.getElementById('goc')!).render(
  React.createElement(React.StrictMode, null, React.createElement(VideoPlayer)),
);

let moc: number[] = [];
let dem = false;
const vong = (t: number) => {
  if (dem) moc.push(t);
  requestAnimationFrame(vong);
};
requestAnimationFrame(vong);

(window as unknown as { BKG: object }).BKG = {
  /** Toạ độ CLIENT của tâm lớp «ten» + khổ khung — null khi stage chưa đo xong. */
  san() {
    const st = document.querySelector('[data-overlay-stage]') as HTMLElement | null;
    if (!st) return null;
    const r = st.getBoundingClientRect();
    if (r.width < 50) return null;
    const ov = useStore.getState().overlays.find((o) => o.id === 'ten')!;
    return { x: r.left + (ov.positionX / 100) * r.width, y: r.top + (ov.positionY / 100) * r.height, w: r.width, h: r.height, left: r.left };
  },
  datLai() {
    useStore.getState().updateOverlay('ten', { positionX: 45, positionY: 70 });
    return true;
  },
  batDem() {
    moc = [];
    dem = true;
    return true;
  },
  dungDem() {
    dem = false;
    const kc = moc.slice(1).map((t, i) => t - moc[i]).sort((a, b) => a - b);
    const tong = moc.length > 1 ? moc[moc.length - 1] - moc[0] : 0;
    const vach = document.querySelector('[data-giong-khung="doc"]') as HTMLElement | null;
    return {
      khung: moc.length,
      fps: tong > 0 ? ((moc.length - 1) * 1000) / tong : 0,
      p50: kc[Math.floor(kc.length * 0.5)] ?? 0,
      p95: kc[Math.floor(kc.length * 0.95)] ?? 0,
      max: kc[kc.length - 1] ?? 0,
      tren20: kc.filter((x) => x > 20).length,
      positionX: useStore.getState().overlays.find((o) => o.id === 'ten')!.positionX,
      coVach: Boolean(vach),
    };
  },
};
