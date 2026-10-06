/**
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 * LÔ XOÁ WATERMARK CHẠY NỀN — `?kichban=wmnen` (WM-02 · WM-03, 10/09)
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 *
 * Driver: `scripts/tukiem/chay-do-wmnen.mjs` (gate `check:cut:wmnen:app`). Same door as `doCove`:
 * mounts the WHOLE real `<App>` under `StrictMode` (`docs/BAY-CHUNG.md` §C-51 — a bench without
 * StrictMode is blind), because what is measured is the HEADER CHIP — an app-level object that
 * survives workspace switches.
 *
 * KỊCH BẢN:
 *   1. vào Fast Cut, nạp fixture, gửi lô Quality (LaMa) qua `chayXoaWatermark` — không dò, không
 *      bấm nút: thứ đo là hành vi NỀN, không phải khung duyệt.
 *   2. chip «Xóa watermark · 0/1» phải hiện khi panel ĐÓNG (mặc định đóng).
 *   3. đổi sang Retouch: Rust vẫn `running`, chip vẫn đó.
 *   4. bấm chip: về Cut + panel mở + chip TỰ ẨN (panel mở thì chip thừa).
 *   5. đóng panel bằng `dongWatermark` (= nút X): lô vẫn `running`.
 *   6. lô xong: chip đổi sang «Đã xóa watermark», đo mili-giây tới lúc nó biến mất — brief đòi 5 s.
 *   7. WM-03: `watermark_model_status` nói loaded+alive+pid; (nếu `choNha`) chờ tới khi Rust nhả —
 *      loaded=false, PID chết — rồi gửi lô thứ hai: phải có ModelLoading/ModelReady với PID MỚI.
 *
 * KHÔNG `console.log`; kết quả nộp qua `tu_kiem_ket_qua` (cùng lý do ở đầu `doCove.tsx`).
 */
import React from 'react';
import { createRoot } from 'react-dom/client';

import { App } from '../../App';
import { initUiScale } from '../../lib/uiScale';
import { useStore as useHostStore } from '../../store/useStore';
import { useStore as useCutStore } from '../store/useStore';
import { useCongCu } from '../store/congCu';
import { loadSourcePathIntoCut } from '../host';
import { DAU_SAN_XEM_TRUOC, MAC_DINH_XOA, type AnhChupHangCho } from '../core/watermark';
import {
  chayXoaWatermark,
  dongBoHangCho,
  hangChoWatermark,
  onWatermarkChange,
  trangThaiModelWatermark,
} from '../services/watermarkService';

async function tauriCore(): Promise<typeof import('@tauri-apps/api/core')> {
  return import(/* @vite-ignore */ '@tauri-apps/api/core');
}
const ngu = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** Chờ tới khi `dk()` đúng, tối đa `hanMs`. Trả `true` nếu kịp. */
async function cho(dk: () => boolean, hanMs: number, buocMs = 100): Promise<boolean> {
  const t0 = performance.now();
  while (performance.now() - t0 < hanMs) {
    if (dk()) return true;
    await ngu(buocMs);
  }
  return dk();
}

interface NhanhDo {
  nhanh: string;
  path: string;
  choNha?: boolean;
}

function chip(pha?: 'chay' | 'xong'): HTMLElement | null {
  const sel = pha ? `[data-tien-trinh-nen="watermark"][data-pha="${pha}"]` : '[data-tien-trinh-nen="watermark"]';
  return document.querySelector<HTMLElement>(sel);
}

/**
 * BẤM THẬT vào NÚT của chip (25/09). `chip()` trả khối bọc `[data-tien-trinh-nen]`; `onClick` nằm ở `<button>` CON
 * — `.click()` trên khối bọc không chạm nút (sự kiện không đi xuống con) nên ①c đỏ dù app đúng (nghiệm thu 2.7). Đi
 * đủ chuỗi con trỏ tại tâm nút như một cú bấm chuột.
 */
function bamThat(el: HTMLElement | null): boolean {
  const nut = el?.matches('button') ? el : el?.querySelector<HTMLButtonElement>('button') ?? null;
  if (!nut) return false;
  const r = nut.getBoundingClientRect();
  const o = { bubbles: true, cancelable: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, button: 0 };
  nut.dispatchEvent(new PointerEvent('pointerdown', { ...o, pointerId: 1, isPrimary: true }));
  nut.dispatchEvent(new MouseEvent('mousedown', o));
  nut.dispatchEvent(new PointerEvent('pointerup', { ...o, pointerId: 1, isPrimary: true }));
  nut.dispatchEvent(new MouseEvent('mouseup', o));
  nut.dispatchEvent(new MouseEvent('click', o));
  return true;
}

/** Mốc nhịp của trang (khuôn `doPhat`): người lái chấm `kiemNhipMau` TRƯỚC khi phán — cửa sổ bị ghìm ⇒ «không đo được». */
let demRaf = 0;
function batDemRaf(): void {
  const vong = () => { demRaf += 1; requestAnimationFrame(vong); };
  requestAnimationFrame(vong);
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

export async function chayDoWmNen(): Promise<void> {
  const core = await tauriCore();
  const nop = async (kq: unknown): Promise<void> => {
    try {
      await core.invoke('tu_kiem_ket_qua', { json: JSON.stringify(kq) });
    } catch (e) {
      console.error('[WMNEN] không nộp được kết quả', e);
    }
  };
  const t0 = performance.now();
  const buoc: Record<string, unknown> = {};
  let choNha = false;
  let pidCuoi: number | null = null;
  try {
    const cauHinh = await core.invoke<{ fixtures: unknown }>('tu_kiem_cau_hinh');
    const ds = Array.isArray(cauHinh.fixtures) ? (cauHinh.fixtures as NhanhDo[]) : [];
    const fixture = ds[0];
    if (!fixture?.path) throw new Error('SKY_SELFTEST_FIXTURE không có nhánh nào có `path`');
    choNha = fixture.choNha === true;

    /* ── mount <App> THẬT, dưới StrictMode như main.tsx ── */
    const host = document.getElementById('root') ?? document.body.appendChild(document.createElement('div'));
    await danhThucCuaSo();
    initUiScale();
    createRoot(host).render(React.createElement(React.StrictMode, null, React.createElement(App)));
    buoc.mount = await cho(() => host.querySelectorAll('*').length >= 50, 20_000);
    await cho(() => document.documentElement.clientWidth > 0, 20_000);
    await ngu(800);

    /* ── vào Fast Cut, nạp fixture ── */
    useHostStore.getState().setWorkspace('cut');
    await cho(() => useHostStore.getState().workspace === 'cut', 5_000);
    await ngu(1_200); // CutWorkspace mount + cắm tai nghe watermark
    loadSourcePathIntoCut(fixture.path);
    const coNguon = await cho(() => useCutStore.getState().sources.length > 0, 15_000, 150);
    if (!coNguon) throw new Error('fixture không vào được store Cut sau 15 s');
    const nguon = useCutStore.getState().sources[0];

    /* ── sổ sự kiện ── */
    const suKien: string[] = [];
    let pidWorker: number | null = null;
    let pidWorker2: number | null = null;
    let thayLoading = 0;
    let thayReady = 0;
    let anh: AnhChupHangCho = hangChoWatermark();
    onWatermarkChange((a) => {
      anh = a;
      if (a.modelLoading) thayLoading += 1;
      if (a.modelPid && a.modelPid !== pidWorker && a.modelPid !== pidWorker2) {
        thayReady += 1;
        if (pidWorker === null) pidWorker = a.modelPid;
        else pidWorker2 = a.modelPid;
      }
    });

    /* ── 1. gửi lô Quality ── */
    const guiLo = async (clipId: string) =>
      chayXoaWatermark(
        [{ clipId, sourcePath: fixture.path, staging: true, regions: [{ x: 150, y: 150, w: 60, h: 40, confidence: 1, auto: false }] }],
        { ...MAC_DINH_XOA, method: 'quality' },
      );
    let nhan: Awaited<ReturnType<typeof guiLo>>;
    try {
      nhan = await guiLo(nguon.id);
      buoc.nhanLo = nhan.accepted.length === 1 && nhan.rejected.length === 0;
      if (!buoc.nhanLo) buoc.nhanLoLoi = JSON.stringify(nhan.rejected);
    } catch (e) {
      buoc.nhanLo = false;
      buoc.nhanLoLoi = String(e);
      throw e;
    }

    /* ── 2. chip hiện khi panel ĐÓNG ── */
    buoc.chipChay = await cho(() => chip('chay') !== null, 10_000);
    buoc.chipChayNhan = chip('chay')?.textContent ?? null;
    suKien.push(`chip:${buoc.chipChayNhan}`);
    await cho(() => pidWorker !== null, 15_000);
    buoc.pidWorker = pidWorker;

    /* ── 3. đổi workspace: lô vẫn chạy, chip vẫn đó ── */
    useHostStore.getState().setWorkspace('retouch');
    await ngu(600);
    await dongBoHangCho();
    buoc.conChayRetouch = hangChoWatermark().running || hangChoWatermark().items.some((m) => m.status === 'running' || m.status === 'pending');
    buoc.chipSauDoiWs = chip('chay') !== null;

    /* ── 4. bấm chip: về Cut + mở panel + chip tự ẩn — bấm THẬT vào nút, đo độ trễ, ghi mốc nhịp quanh cú bấm ── */
    batDemRaf();
    const mauChip: Array<{ t: number; raf: number; an: boolean; focus: boolean }> = [];
    const tChip = performance.now();
    const hen = window.setInterval(() => {
      mauChip.push({ t: Math.round(performance.now() - tChip), raf: demRaf, an: document.visibilityState === 'hidden', focus: document.hasFocus() });
    }, 100);
    buoc.bamDuocNut = bamThat(chip());
    const moKip = await cho(() => useHostStore.getState().workspace === 'cut' && useCongCu.getState().watermarkMo === true && chip() === null, 1_500);
    const treMs = Math.round(performance.now() - tChip);
    buoc.chipTreMs = treMs;
    await ngu(Math.max(0, 1_200 - treMs));
    window.clearInterval(hen);
    buoc.mauChip = mauChip;
    buoc.chipWs = useHostStore.getState().workspace;
    buoc.chipPanelMo = useCongCu.getState().watermarkMo;
    buoc.bamChipMoLai = moKip && buoc.chipWs === 'cut' && buoc.chipPanelMo === true;
    buoc.chipAnKhiPanelMo = chip() === null;

    /* ── 5. đóng panel (X) — lô KHÔNG dừng ── */
    useCongCu.getState().dongWatermark();
    await ngu(400);
    await dongBoHangCho();
    const a5 = hangChoWatermark();
    buoc.dongPanelConChay = a5.running || a5.items.some((m) => m.status === 'running' || m.status === 'pending');
    buoc.chipHienLaiSauDong = chip() !== null;

    /* ── 6. chờ lô xong, đo 5 s ẩn ── */
    const xong = await cho(() => {
      const a = anh;
      return !a.running && a.items.length > 0 && a.items.every((m) => m.status !== 'running' && m.status !== 'pending');
    }, 120_000, 100);
    const tXong = performance.now();
    const mucs = anh.items;
    buoc.loXong = xong && mucs.length === 1 && mucs[0].status === 'done' && mucs[0].outputPath.includes(DAU_SAN_XEM_TRUOC);
    buoc.loXongChiTiet = mucs.map((m) => `${m.clipId}:${m.status}${m.error ? ':' + m.error : ''}`).join(' · ');
    buoc.chipXong = await cho(() => chip('xong') !== null, 3_000, 50);
    buoc.chipXongNhan = chip('xong')?.textContent ?? null;
    const tThayXong = performance.now();
    const daAn = await cho(() => chip() === null, 9_000, 50);
    buoc.anSauMs = daAn ? Math.round(performance.now() - tThayXong) : null;
    buoc.treTuTerminalToiChipXong = Math.round(tThayXong - tXong);

    /* ── 7. WM-03 ── */
    const tt1 = await trangThaiModelWatermark();
    buoc.modelSauLo = tt1.loaded === true && tt1.pid === pidWorker;
    buoc.pidSongSauLo = tt1.alive === true;
    if (choNha) {
      const tNha0 = performance.now();
      // Trần của brief là 90 s; Rust hẹn NHA_MODEL_SAU = 90 s. Chờ tới 100 s, hỏi mỗi 2 s.
      let tt2 = tt1;
      /* Hỏi Rust mỗi 2 s tới 100 s (trần brief 90 s + dư). Lượt đầu 10/09 viết
         `await cho(…) || (async () => …)()` — vế phải là một Promise CHƯA await, luôn truthy,
         pha chờ bị nhảy qua và gate đỏ ở «sau 0 s». Đúng bài «gate đỏ trước, tin sau». */
      const nha = await (async () => {
        while (performance.now() - tNha0 < 100_000) {
          tt2 = await trangThaiModelWatermark();
          if (!tt2.loaded) return true;
          await ngu(2_000);
        }
        return false;
      })();
      buoc.choNhaGiay = Math.round((performance.now() - tNha0) / 1000);
      buoc.modelNha = nha === true && !anh.modelLoaded;
      buoc.pidSongSauNha = tt2.alive;
      /* lô kế phải tự nạp lại */
      thayLoading = 0;
      const truoc = thayReady;
      const nhan2 = await guiLo(`${nguon.id}#2`);
      buoc.nhanLo2 = nhan2.accepted.length === 1;
      const xong2 = await cho(() => {
        const a = anh;
        const m = a.items.find((x) => x.clipId === `${nguon.id}#2`);
        return !!m && (m.status === 'done' || m.status === 'failed' || m.status === 'cancelled');
      }, 120_000, 100);
      buoc.napLai = xong2 && thayLoading > 0 && thayReady > truoc && pidWorker2 !== null;
      buoc.pidWorker2 = pidWorker2;
      buoc.lo2Status = anh.items.find((x) => x.clipId === `${nguon.id}#2`)?.status ?? null;
    }
    const ttCuoi = await trangThaiModelWatermark();
    pidCuoi = ttCuoi.pid ?? pidWorker2 ?? pidWorker;

    await nop({
      ok: true,
      choNha,
      buoc,
      suKien,
      pidCuoi,
      giay: Math.round((performance.now() - t0) / 100) / 10,
      moiTruong: {
        url: location.href,
        webkit: /AppleWebKit/.test(navigator.userAgent) && !/Chrome/.test(navigator.userAgent),
      },
    });
  } catch (e) {
    await nop({ ok: false, loi: String(e), choNha, buoc, pidCuoi, giay: Math.round((performance.now() - t0) / 100) / 10 });
  }
}
