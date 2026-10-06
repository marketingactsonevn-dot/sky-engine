/**
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 * MẶT NẠ CLIP TRÊN BẢN `.app` — `?kichban=matna` (FC-4 nửa hai, 11/09)
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 *
 * Người lái: `scripts/tukiem/chay-do-matna.mjs` (gate `check:cut:matna:app`). Gate jsdom
 * `check:cut:matna` đã chứng minh ĐƯỜNG XUẤT cắt đúng pixel (render thật, bốn hình). Thứ nó KHÔNG
 * chứng minh được — và là thứ yêu cầu gốc đòi bằng đúng một câu, «preview không được nói dối file
 * ra» — là LỚP VẼ XEM THỬ: một `CanvasRenderingContext2D` thật, `ellipse()`/`roundRect()` thật,
 * `fill('evenodd')` thật. jsdom không có 2D context, nên câu ấy chỉ trả lời được ở đây.
 *
 * Kịch bản mount `<App>` thật dưới StrictMode trong WKWebView, nạp fixture qua đúng cửa thả file,
 * đặt một mặt nạ elip, rồi ĐỌC PIXEL của lớp phủ:
 *   · TÂM khung  ⇒ alpha ≈ 0   (không có gì đè lên — hình gốc hiện qua);
 *   · 90 % bề ngang ⇒ alpha ≈ 255 và màu ĐEN (bị mặt nạ bỏ đi).
 * Rồi ĐẢO mặt nạ và đòi hai con số đổi chỗ cho nhau.
 *
 * Cuối cùng nó cắt THẬT một file với CHÍNH mặt nạ ấy qua IPC `run_cut`; người lái trích một khung
 * bằng ffmpeg từ NGOÀI webview và đọc lại đúng hai điểm ấy. Hai đầu phải nói cùng một câu — đó là
 * cả lý do gate này tồn tại.
 *
 * KHÔNG `console.log`; kết quả nộp qua `tu_kiem_ket_qua`.
 */
import React from 'react';
import { createRoot } from 'react-dom/client';

import { App } from '../../App';
import { initUiScale } from '../../lib/uiScale';
import { useStore as useHostStore } from '../../store/useStore';
import { useStore } from '../store/useStore';
import { engine } from '../engine';
import { loadSourcePathIntoCut } from '../host';
import type { SourceRef } from '../engine/types';
import { DEFAULT_RENDER_SETTINGS } from '../core/types';
import type { MatNa } from '../core/matNa';

async function tauriCore(): Promise<typeof import('@tauri-apps/api/core')> {
  return import(/* @vite-ignore */ '@tauri-apps/api/core');
}
const ngu = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
async function cho(dk: () => boolean, hanMs: number, buocMs = 50): Promise<boolean> {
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
interface NhanhDo {
  path: string;
  outputDir: string;
}

/**
 * ĐỌC LỚP PHỦ 2D: một điểm ở TÂM, và một LƯỚI 9×9 phủ cả mặt.
 *
 * VÌ SAO LÀ LƯỚI CHỨ KHÔNG PHẢI «điểm ở 90 % bề ngang»: khung hình nằm GIỮA sân khấu và có viền
 * đen hai bên (hay trên dưới) tuỳ tỉ lệ nguồn so với tỉ lệ sân. Một điểm chọn theo tỉ lệ CANVAS
 * có thể rơi ra ngoài khung — chỗ mặt nạ vốn không vẽ gì — và phép thử sẽ đỏ vì hình học của sân
 * khấu chứ không vì mặt nạ. Đếm trên lưới thì kết luận không phụ thuộc tỉ lệ: có mặt nạ elip thì
 * PHẢI có một mảng ô bị bôi đen, và TÂM thì luôn nằm trong elip.
 */
function doLopPhu(): { tam: [number, number, number, number]; den: number; ho: number; o: number } | null {
  const canvas = document.querySelector<HTMLCanvasElement>('[data-lop-phu-ve]');
  if (!canvas || canvas.width < 16 || canvas.height < 16) return null;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const diem = (tx: number, ty: number): [number, number, number, number] => {
    const x = Math.min(canvas.width - 1, Math.max(0, Math.round(canvas.width * tx)));
    const y = Math.min(canvas.height - 1, Math.max(0, Math.round(canvas.height * ty)));
    const d = ctx.getImageData(x, y, 1, 1).data;
    return [d[0], d[1], d[2], d[3]];
  };
  let den = 0;
  let ho = 0;
  let o = 0;
  for (let i = 1; i <= 9; i += 1) {
    for (let j = 1; j <= 9; j += 1) {
      const p = diem(i / 10, j / 10);
      o += 1;
      if (p[3] > 200 && p[0] < 40 && p[1] < 40 && p[2] < 40) den += 1;
      else if (p[3] < 40) ho += 1;
    }
  }
  return { tam: diem(0.5, 0.5), den, ho, o };
}

export async function chayDoMatNa(): Promise<void> {
  const core = await tauriCore();
  const nop = async (kq: unknown): Promise<void> => {
    try {
      await core.invoke('tu_kiem_ket_qua', { json: JSON.stringify(kq) });
    } catch (e) {
      console.error('[MATNA] không nộp được kết quả', e);
    }
  };
  const t0 = performance.now();
  const buoc: Record<string, unknown> = {};
  const loiCuaSo: string[] = [];
  try {
    const cauHinh = await core.invoke<{ fixtures: unknown }>('tu_kiem_cau_hinh');
    const ds = Array.isArray(cauHinh.fixtures) ? (cauHinh.fixtures as NhanhDo[]) : [];
    const fx = ds[0];
    if (!fx?.path || !fx.outputDir) throw new Error('SKY_SELFTEST_FIXTURE cần `path` + `outputDir`');

    window.addEventListener('error', (e) => loiCuaSo.push(`error: ${e.message}`));
    window.addEventListener('unhandledrejection', (e) => loiCuaSo.push(`rejection: ${String((e as PromiseRejectionEvent).reason)}`));

    const host = document.getElementById('root') ?? document.body.appendChild(document.createElement('div'));
    await danhThucCuaSo();
    initUiScale();
    createRoot(host).render(React.createElement(React.StrictMode, null, React.createElement(App)));
    buoc.mount = await cho(() => host.querySelectorAll('*').length >= 50, 20_000);
    await cho(() => document.documentElement.clientWidth > 0, 20_000);
    await ngu(800);
    useHostStore.getState().setWorkspace('cut');
    await cho(() => useHostStore.getState().workspace === 'cut', 5_000);
    await ngu(1_200);

    useStore.getState().clearAll();
    loadSourcePathIntoCut(fx.path);
    const coNguon = await cho(() => useStore.getState().sources.length > 0 && useStore.getState().probe !== null, 15_000, 150);
    if (!coNguon) throw new Error(`fixture không vào được store Cut sau 15 s (lỗi: ${loiCuaSo.join(' | ') || 'không'})`);
    const ref: SourceRef | null = useStore.getState().sourceRef;
    const probe = useStore.getState().probe;
    const d = probe?.durationSec ?? 0;
    if (!ref || !(d > 0)) throw new Error('store thiếu nguồn hoặc độ dài');
    const cuoi = Math.min(4, d);
    useStore.getState().setSegments([{ id: 'clipA', startTime: 0, endTime: cuoi, timelineStart: 0, tag: 'A', isRetained: true }]);
    useStore.getState().setSelectedSegmentId('clipA');
    await ngu(600);
    buoc.coLopPhu = document.querySelector('[data-lop-phu-ve]') !== null;

    /* ── 1 · MẶT NẠ ELIP: tâm hở, 90 % bề ngang bị bôi đen ── */
    const elip: MatNa = { hinh: 'elip', x: 0.5, y: 0.5, rong: 0.25, cao: 0.25, feather: 0 };
    /* BẰNG CHỨNG MÔI TRƯỜNG (17/09): gate này đỏ ba lần (kể cả trên DMG 1.7) rồi xanh trên một
       desktop yên — cùng khung giờ `fc2:app` báo 0 nhịp rAF. Vòng vẽ lớp phủ chỉ vẽ MỘT lần đồng bộ rồi
       sống bằng rAF; webview bị che/ẩn thì rAF đứng và canvas giữ nguyên 300×150 trong suốt — đọc ra y
       hệt «app không vẽ mặt nạ». Đếm nhịp rAF + chụp hình học canvas để người lái phán ĐÚNG bệnh. */
    let nhipRaf = 0;
    let demRaf = true;
    const demNhip = (): void => { if (!demRaf) return; nhipRaf += 1; requestAnimationFrame(demNhip); };
    requestAnimationFrame(demNhip);
    useStore.getState().setSegmentMatNa('clipA', elip);
    await ngu(900);
    demRaf = false;
    {
      const cv = document.querySelector<HTMLCanvasElement>('[data-lop-phu-ve]');
      buoc.moiTruongVe = {
        nhipRaf, hienThi: document.visibilityState, coFocus: document.hasFocus(),
        canvas: cv ? { w: cv.width, h: cv.height, cw: cv.clientWidth, ch: cv.clientHeight, khungHinh: cv.getAttribute('data-khung-hinh') } : null,
      };
    }
    buoc.matNaTrongStore = useStore.getState().segments[0]?.matNa;
    buoc.nhomBang = document.querySelector('[data-clip-nhom="matna"]') !== null;
    buoc.veElip = doLopPhu();

    /* ── 2 · ĐẢO: hai con số đổi chỗ ── */
    useStore.getState().setSegmentMatNa('clipA', { ...elip, dao: true });
    await ngu(900);
    buoc.veDao = doLopPhu();

    /* ── 3 · GỠ: lớp phủ sạch trơn ── */
    useStore.getState().setSegmentMatNa('clipA', null);
    await ngu(900);
    buoc.veGo = doLopPhu();
    buoc.truongDaXoa = useStore.getState().segments[0]?.matNa === undefined;

    /* ── 4 · CẮT THẬT với CHÍNH mặt nạ ấy ── */
    useStore.getState().setSegmentMatNa('clipA', elip);
    await ngu(300);
    const kq = await engine.run({
      source: ref,
      probe,
      settings: { ...DEFAULT_RENDER_SETTINGS, outputDir: fx.outputDir, overwrite: true, mode: 'precise', encoder: 'h264', quality: 26 },
      tasks: [{ id: 'tmask', outputName: 'matna.mp4', start: 0, end: cuoi, mode: 'precise', addIns: { matNa: elip } }],
    });
    buoc.cat = kq.map((o) => ({ ok: o.ok, outputPath: o.outputPath ?? null, loi: o.errorMessage ?? null }));
  } catch (e) {
    buoc.loi = e instanceof Error ? `${e.message}\n${e.stack ?? ''}` : String(e);
  }
  buoc.loiCuaSo = loiCuaSo;
  await nop({ buoc, giay: Math.round((performance.now() - t0) / 100) / 10, moiTruong: { url: location.href } });
}
