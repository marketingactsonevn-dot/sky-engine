/**
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 * ĐO TỐC ĐỘ INTERNET THẬT TRÊN BẢN `.app` — `?kichban=speedtest` (DL-01, gói D, 10/09)
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 *
 * Người lái: `scripts/tukiem/chay-do-speedtest.mjs` (gate `check:download:speedtest:app`). Brief
 * §7.4: «Phải kiểm trên app macOS/WKWebView đóng gói; chạy trong Chrome dev chưa đủ». Kịch bản
 * mount <App> thật, vào Download, và:
 *   1. idle: KHÔNG có iframe engine nào trong cây.
 *   2. bấm «Run test» THẬT ⇒ iframe `/speedtest.html` mọc, engine chạy qua CSP thật tới
 *      speed.cloudflare.com; pha đi latency → download → upload; xong ≤ 45 s với số > 0.
 *   3. iframe bị gỡ sau khi xong; resource-timing của TRANG CHÍNH không bị engine xoá (đếm trước/sau).
 *   4. «Test again» rồi Stop giữa chừng ⇒ iframe biến khỏi cây trong < 300 ms, pha cancelled.
 *   5. đổi workspace khi đang đo ⇒ iframe gỡ (dừng request thật); kết quả cũ giữ khi quay lại.
 *   6. ba lượt Run/Stop liền ⇒ đúng một iframe mỗi lượt, không iframe mồ côi.
 * Cần MẠNG: không mạng thì phép 2 đỏ — và đó là câu trả lời thật, không phải «bỏ qua».
 */
import React from 'react';
import { createRoot } from 'react-dom/client';

import { App } from '../App';
import { initUiScale } from '../lib/uiScale';
import { useStore as useHostStore } from '../store/useStore';
import { useSpeedtest } from '../download/speedtest/useSpeedtest';

async function tauriCore(): Promise<typeof import('@tauri-apps/api/core')> {
  return import(/* @vite-ignore */ '@tauri-apps/api/core');
}
const ngu = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
async function cho(dk: () => boolean, hanMs: number, buocMs = 100): Promise<boolean> {
  const t0 = performance.now();
  while (performance.now() - t0 < hanMs) {
    if (dk()) return true;
    await ngu(buocMs);
  }
  return dk();
}
async function danhThucCuaSo(): Promise<void> {
  try {
    const w = await import(/* @vite-ignore */ '@tauri-apps/api/window');
    const cs = w.getCurrentWindow();
    await cs.show();
    await cs.unminimize();
    await cs.setFocus();
  } catch {
    /* thiếu quyền thì chỉ mất một lời mời */
  }
}
const iframes = () => document.querySelectorAll('[data-download-speedtest-khung]').length;
const nutDo = (): HTMLButtonElement | null =>
  [...document.querySelectorAll<HTMLButtonElement>('[data-download-speedtest] button')].find((b) => /Run test|Stop|Test again/.test(b.textContent ?? '')) ?? null;
const pha = () => useSpeedtest.getState().phase;
const dangChay = () => ['latency', 'download', 'upload'].includes(pha());

export async function chayDoSpeedtest(): Promise<void> {
  const core = await tauriCore();
  const nop = async (kq: unknown): Promise<void> => {
    try {
      await core.invoke('tu_kiem_ket_qua', { json: JSON.stringify(kq) });
    } catch (e) {
      console.error('[SPEEDTEST] không nộp được kết quả', e);
    }
  };
  const t0 = performance.now();
  const buoc: Record<string, unknown> = {};
  try {
    const host = document.getElementById('root') ?? document.body.appendChild(document.createElement('div'));
    await danhThucCuaSo();
    initUiScale();
    const i18n = await import('../lib/i18n');
    i18n.setLang('en');
    createRoot(host).render(React.createElement(React.StrictMode, null, React.createElement(App)));
    buoc.mount = await cho(() => host.querySelectorAll('*').length >= 50, 20_000);
    await ngu(800);
    useHostStore.getState().setWorkspace('download');
    await cho(() => useHostStore.getState().workspace === 'download', 5_000);
    await ngu(800);

    /* 1 · idle */
    buoc.theCo = document.querySelector('[data-download-speedtest]') !== null;
    buoc.idleKhongIframe = iframes() === 0;
    buoc.idlePha = pha();
    buoc.idleBaGach = (document.querySelector('[data-download-speedtest]')?.textContent?.match(/—/g) ?? []).length === 3;
    const timingTruoc = performance.getEntriesByType('resource').length;

    /* 2 · chạy thật */
    const t1 = performance.now();
    nutDo()?.click();
    buoc.iframeMoc = await cho(() => iframes() === 1, 3_000, 50);
    buoc.iframeSrc = document.querySelector<HTMLIFrameElement>('[data-download-speedtest-khung]')?.src ?? null;
    const phaThay: string[] = [];
    const huy = useSpeedtest.subscribe((s) => {
      if (phaThay[phaThay.length - 1] !== s.phase) phaThay.push(s.phase);
    });
    buoc.thayDownload = await cho(() => pha() === 'download', 20_000, 50);
    buoc.nutLucChay = nutDo()?.textContent?.trim() ?? null;
    buoc.mauDownKhiChay = useSpeedtest.getState().mauDown.length;
    buoc.xong = await cho(() => !dangChay(), 46_000, 100);
    huy();
    buoc.giayLuot = Math.round((performance.now() - t1) / 100) / 10;
    const kq = useSpeedtest.getState();
    buoc.phaCuoi = kq.phase;
    buoc.phaThay = phaThay;
    buoc.ketQua = { down: kq.downloadMbps, up: kq.uploadMbps, ping: kq.pingMs, mauDown: kq.mauDown.length, mauUp: kq.mauUp.length, loi: kq.loi };
    buoc.iframeGoSauXong = await cho(() => iframes() === 0, 2_000, 50);
    buoc.timingTrangChinh = [timingTruoc, performance.getEntriesByType('resource').length];
    buoc.nutSauXong = nutDo()?.textContent?.trim() ?? null;
    buoc.dongTrangThai = document.querySelector('[data-download-speed-trangthai]')?.textContent ?? null;
    buoc.sparkline = document.querySelectorAll('[data-download-speedtest] [data-download-sparkline]').length;

    /* 4 · Test again rồi Stop giữa chừng */
    nutDo()?.click();
    await cho(() => iframes() === 1, 3_000, 50);
    await cho(() => pha() === 'download', 20_000, 50);
    const t2 = performance.now();
    nutDo()?.click();
    buoc.stopGoIframe = await cho(() => iframes() === 0, 1_000, 20);
    buoc.stopTreMs = Math.round(performance.now() - t2);
    buoc.stopPha = pha();
    buoc.stopNut = nutDo()?.textContent?.trim() ?? null;

    /* 5 · đổi workspace khi đang đo */
    nutDo()?.click();
    await cho(() => iframes() === 1 && pha() !== 'idle', 3_000, 50);
    useHostStore.getState().setWorkspace('retouch');
    buoc.roiWsGoIframe = await cho(() => iframes() === 0, 1_500, 50);
    buoc.roiWsPha = pha();
    useHostStore.getState().setWorkspace('download');
    await ngu(600);
    buoc.veWsTheCo = document.querySelector('[data-download-speedtest]') !== null;
    buoc.veWsGiuPha = pha() === 'cancelled';

    /* 6 · ba lượt Run/Stop liền */
    let toiDa = 0;
    for (let i = 0; i < 3; i += 1) {
      nutDo()?.click();
      await cho(() => iframes() >= 1, 3_000, 50);
      toiDa = Math.max(toiDa, iframes());
      await ngu(400);
      nutDo()?.click();
      await cho(() => iframes() === 0, 1_000, 20);
    }
    buoc.baLuotToiDaIframe = toiDa;
    buoc.baLuotConIframe = iframes();
  } catch (e) {
    buoc.loi = e instanceof Error ? `${e.message}\n${e.stack ?? ''}` : String(e);
  }
  await nop({ buoc, giay: Math.round((performance.now() - t0) / 100) / 10, moiTruong: { url: location.href } });
}
