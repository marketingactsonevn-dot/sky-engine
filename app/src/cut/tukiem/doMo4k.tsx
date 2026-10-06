/**
 * NGUỒN 4K KHUNG LỚN TRONG TRÌNH PHÁT THẬT (25/09, nghiệm thu 2.7 — A1). Người lái: `scripts/tukiem/chay-do-mo4k.mjs`.
 *
 * Lỗi: một mẫu video lớn hơn một khúc phản hồi `asset://` (bản dựng sẵn của Tauri: 1 000 KB) thì WKWebView không giải
 * mã được — thẻ `<video>` vẫn `loadeddata`, nhưng không khung nào lên ⇒ khung xem «Chưa mở được bản xem trước»,
 * tua lúc dừng không trình khung. Sửa ở bộ phục vụ `asset://` của app (`src-tauri/src/giao_thuc_asset.rs`).
 *
 * MỘT biên nhận trên `<App>` THẬT (không sân khấu riêng): mở nguồn qua cửa thả file của app → khung đầu → tua TỚI và tua
 * LÙI lúc dừng, đọc MÃ KHUNG in trên chính pixel (dải 8 ô nhị phân của fixture) → B-roll 4K ghép lên sân khấu → đổi
 * workspace rồi quay lại. Trang CHỈ đo; phán ở người lái. Kết quả nộp qua `tu_kiem_ket_qua`.
 */
import React from 'react';
import { createRoot } from 'react-dom/client';

import { App } from '../../App';
import { initUiScale } from '../../lib/uiScale';
import { useStore as useHostStore } from '../../store/useStore';
import { useStore } from '../store/useStore';
import { loadSourcePathIntoCut } from '../host';
import { TRACK_LOP_PHU } from '../core/track';
import type { OverlayItem } from '../types';

async function tauriCore(): Promise<typeof import('@tauri-apps/api/core')> {
  return import(/* @vite-ignore */ '@tauri-apps/api/core');
}
async function cho(dk: () => boolean, hanMs: number, buocMs = 50): Promise<boolean> {
  const t0 = performance.now();
  while (performance.now() - t0 < hanMs) {
    if (dk()) return true;
    await new Promise((r) => setTimeout(r, buocMs));
  }
  return dk();
}
const ngu = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Dải mã khung của fixture: 8 ô × 240 px, cao 120 px, bắt đầu x = 1 920, y = 0 (khung 3 840×2 160). */
const MA = { x: 1920, y: 0, o: 240, cao: 120, soO: 8 } as const;

const theHinh = (): HTMLVideoElement | null => document.querySelector<HTMLVideoElement>('video[data-video-role="active"]');

/** Đọc từ PIXEL của thẻ đang trình: độ sáng TB (khung đen ⇒ ~0) và mã khung (−1 = không đọc được). */
function docKhung(): { luma: number; ma: number; ct: number } | null {
  const v = theHinh();
  if (!v || v.videoWidth < 16) return null;
  const c = document.createElement('canvas');
  c.width = MA.o * MA.soO;
  c.height = MA.cao;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  try {
    ctx.drawImage(v, MA.x, MA.y, c.width, c.height, 0, 0, c.width, c.height);
    let ma = 0;
    for (let k = 0; k < MA.soO; k += 1) {
      const d = ctx.getImageData(k * MA.o + MA.o / 2, MA.cao / 2, 1, 1).data;
      if ((d[0] + d[1] + d[2]) / 3 > 128) ma |= 1 << k;
    }
    const c2 = document.createElement('canvas');
    c2.width = 64;
    c2.height = 36;
    const x2 = c2.getContext('2d', { willReadFrequently: true });
    if (!x2) return null;
    x2.drawImage(v, 0, 0, 64, 36);
    const px = x2.getImageData(0, 0, 64, 36).data;
    let s = 0;
    for (let i = 0; i < px.length; i += 4) s += px[i] + px[i + 1] + px[i + 2];
    return { luma: Math.round(s / (px.length / 4) / 3), ma, ct: Math.round(v.currentTime * 1000) / 1000 };
  } catch {
    return null;
  }
}

/** Lớp phủ đã VẼ trên canvas sân khấu chưa (cùng phép đếm ô của `doFc2`). */
function soOLopPhu(): number {
  const cv = document.querySelector<HTMLCanvasElement>('[data-lop-phu-ve]');
  const ctx = cv?.getContext('2d');
  if (!cv || !ctx || cv.width < 16) return 0;
  let n = 0;
  for (let i = 1; i <= 19; i += 1) {
    for (let j = 1; j <= 19; j += 1) {
      const d = ctx.getImageData(Math.round((cv.width * i) / 20), Math.round((cv.height * j) / 20), 1, 1).data;
      if (d[3] > 40) n += 1;
    }
  }
  return n;
}

const chuKhongMo = (): boolean => {
  const chu = document.body.textContent ?? '';
  return chu.includes('Chưa mở được bản xem trước') || chu.includes('Preview unavailable');
};

export async function chayDoMo4k(): Promise<void> {
  const core = await tauriCore();
  const buoc: Record<string, unknown> = {};
  const loiCuaSo: string[] = [];
  const t0 = performance.now();
  window.addEventListener('error', (e) => loiCuaSo.push(`error: ${e.message}`));
  window.addEventListener('unhandledrejection', (e) => loiCuaSo.push(`rejection: ${String((e as PromiseRejectionEvent).reason)}`));
  try {
    const cauHinh = await core.invoke<{ fixtures: unknown }>('tu_kiem_cau_hinh');
    const fx = (Array.isArray(cauHinh.fixtures) ? cauHinh.fixtures : [])[0] as { path?: string } | undefined;
    if (!fx?.path) throw new Error('SKY_SELFTEST_FIXTURE cần `path`');

    const host = document.getElementById('root') ?? document.body.appendChild(document.createElement('div'));
    initUiScale();
    createRoot(host).render(React.createElement(React.StrictMode, null, React.createElement(App)));
    buoc.mount = await cho(() => host.querySelectorAll('*').length >= 50, 20_000);
    await ngu(800);
    useHostStore.getState().setWorkspace('cut');
    await cho(() => useHostStore.getState().workspace === 'cut', 5_000);
    await ngu(800);

    /* ── 1. mở qua cửa thả file của app → khung đầu (trần = trần «Chưa mở được» của chính trình phát, 8 s) ── */
    useStore.getState().clearAll();
    const tMo = performance.now();
    loadSourcePathIntoCut(fx.path);
    const coNguon = await cho(() => useStore.getState().sources.length > 0 && useStore.getState().probe !== null, 15_000, 100);
    if (!coNguon) throw new Error('fixture không vào được store Cut sau 15 s');
    useStore.getState().setSegments([{ id: 'c4k', startTime: 0, endTime: 2.9, timelineStart: 0, tag: 'A', isRetained: true }]);
    const coKhung = await cho(() => (docKhung()?.luma ?? 0) > 20, 9_000, 100);
    buoc.msKhungDau = coKhung ? Math.round(performance.now() - tMo) : null;
    buoc.khungDau = docKhung();
    buoc.chuKhongMo = chuKhongMo();

    /* ── 2. tua lúc DỪNG: tới rồi lùi, đợi tới đúng mã khung (trần 3 s như vế tua của gate xem thử) ── */
    const tua = async (giay: number) => {
      const mong = Math.round(giay * 30);
      useStore.getState().setCurrentTime(giay);
      const t = performance.now();
      const dung = await cho(() => docKhung()?.ma === mong, 3_000, 50);
      return { giay, mong, dung, ms: Math.round(performance.now() - t), khung: docKhung() };
    };
    await ngu(300);
    buoc.tuaToi = await tua(1.2);
    buoc.tuaLui = await tua(0.4);

    /* ── 3. B-roll 4K ghép lên sân khấu (lớp phủ vẽ được ≥ 8/361 ô, gắn vào clip) ── */
    const bro: OverlayItem = {
      id: 'br4k', type: 'video', contentUrl: core.convertFileSrc(fx.path), sourcePath: fx.path, text: 'broll-4k',
      startTime: 0, duration: 2.9, sourceInSec: 0, positionX: 50, positionY: 50, opacity: 1, heightPercent: 40, trackId: TRACK_LOP_PHU,
    };
    const tBr = performance.now();
    useStore.getState().addOverlay(bro);
    useStore.getState().attachOverlayToSegment('c4k', 'br4k');
    useStore.getState().setCurrentTime(1.0);
    const coBr = await cho(() => soOLopPhu() >= 8, 5_000, 100);
    buoc.brollMs = coBr ? Math.round(performance.now() - tBr) : null;
    buoc.brollO = soOLopPhu();

    /* ── 4. đổi workspace rồi quay lại: khung phải trình lại ── */
    useHostStore.getState().setWorkspace('retouch');
    await ngu(800);
    const tVe = performance.now();
    useHostStore.getState().setWorkspace('cut');
    const coLai = await cho(() => (docKhung()?.luma ?? 0) > 20, 9_000, 100);
    buoc.quayLaiMs = coLai ? Math.round(performance.now() - tVe) : null;
    buoc.quayLaiKhung = docKhung();
    buoc.chuKhongMoSau = chuKhongMo();
  } catch (e) {
    buoc.loi = String((e as Error)?.stack ?? e);
  }
  buoc.loiCuaSo = loiCuaSo;
  buoc.giay = Math.round((performance.now() - t0) / 100) / 10;
  try {
    await core.invoke('tu_kiem_ket_qua', { json: JSON.stringify({ ok: true, buoc, moiTruong: { url: location.href } }) });
  } catch (e) {
    console.error('[MO4K] không nộp được kết quả', e);
  }
}
