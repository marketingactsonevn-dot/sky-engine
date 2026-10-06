/**
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 * TỐC ĐỘ CLIP TRÊN BẢN `.app` — `?kichban=tocdo` (FC-1, gói E, 10/09)
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 *
 * Người lái: `scripts/tukiem/chay-do-tocdo.mjs` (gate `check:cut:tocdo:app`). Hai thứ jsdom không
 * chứng minh được: (1) `<video>` của WKWebView THẬT phát ở `playbackRate` của clip và thước timeline
 * chạy đúng gấp đôi/một nửa thời gian thật; (2) lượt cắt THẬT qua `engine.run` (IPC `run_cut` của
 * Rust, ffmpeg sidecar) ra file 2 s từ clip 4 s ở 2× — người lái ffprobe file ấy từ NGOÀI webview.
 *
 * Mount <App> thật (StrictMode), vào Fast Cut, nạp fixture 4 s theo đúng đường `napNguon` của
 * `doPhat.tsx`, đặt một clip 0→4 s, rồi:
 *   1. `setSegmentTocDo(2×)` ⇒ thẻ clip mang nhãn `2×` + ENC; bảng clip có nhóm «Tốc độ», ô nhập «2».
 *   2. phát từ 0 trong ~1,2 s thật ⇒ playhead tiến ≈ 2,4 s; `video.playbackRate === 2`, `preservesPitch`.
 *   3. đổi 0,5× ⇒ phát 1,2 s ⇒ tiến ≈ 0,6 s; `playbackRate === 0.5`.
 *   4. tắt giữ cao độ ⇒ `preservesPitch === false`.
 *   5. `engine.run` một task 0→4 s ở 2× vào thư mục sân của người lái ⇒ file ra; người lái đo 2,0 s.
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
import { segmentDuration } from '../core/segmentQueries';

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
  nhanh: string;
  path: string;
  outputDir: string;
}
const video = (): (HTMLVideoElement & { preservesPitch?: boolean }) | null =>
  document.querySelector<HTMLVideoElement>('video[data-video-role="active"]');

/**
 * Phát từ 0, chờ thẻ video qua 0,3 s NGUỒN (hết trễ khởi động của WKWebView), rồi đo trong `msThat`
 * mili-giây thật: NGUỒN tiến bao nhiêu (`dNguon`, theo `video.currentTime`) và PLAYHEAD timeline tiến
 * bao nhiêu (`dTimeline`, theo store). Hai bất biến của FC-1: `dNguon / giâyThật ≈ rate` (thẻ video
 * thật sự phát nhanh/chậm) và `dTimeline × rate ≈ dNguon` (thước và nguồn đi qua CÙNG một ánh xạ).
 */
async function phatVaDo(msThat: number): Promise<{ dNguon: number; dTimeline: number; giayThat: number; rate: number | null; giu: boolean | null; chay: boolean; soSeek: number; mau: string[] }> {
  const st = useStore.getState();
  st.setIsPlaying(false);
  st.setCurrentTime(0);
  await ngu(300);
  st.setIsPlaying(true);
  const chay = await cho(() => { const v = video(); return !!v && !v.paused && v.currentTime > 0.3; }, 6_000, 20);
  /* Qua 0,3 s chưa chắc là ĐANG PHÁT: cú nhích khung đầu (`FIRST_FRAME_NUDGE_SEC`) cũng đưa
     currentTime lên 0,25…0,36 rồi thẻ đứng ~0,2–0,5 s để WKWebView đệm lại sau seek (đo 10/09:
     mẫu 100 ms cho thấy nguồn đứng yên 5 mẫu liền ở 0,5×). Chỉ mở cửa sổ đo khi nguồn đã TRÔI
     thêm 0,15 s so với mốc và không còn seeking — từ đó tốc độ đo được là tốc độ phát thật. */
  const moc = video()?.currentTime ?? 0;
  await cho(() => { const v = video(); return !!v && !v.seeking && v.currentTime > moc + 0.15; }, 6_000, 20);
  /* …và vẫn chưa đủ (lượt 6, 10/09): sau cú nhích thứ hai thẻ lại đứng ~300 ms rồi mới chạy. Đòi
     CHUYỂN ĐỘNG LIÊN TỤC: ba lượt dò 50 ms liền nhau đều thấy nguồn tiến ≥ 15 ms (0,5× × 50 ms =
     25 ms) và không seeking — đó mới là «đang phát», và cửa sổ đo mở ngay sau đó. */
  let truoc = video()?.currentTime ?? 0;
  let lienTiep = 0;
  await cho(() => {
    const v = video();
    if (!v || v.seeking) { lienTiep = 0; return false; }
    const ct = v.currentTime;
    lienTiep = ct - truoc > 0.015 ? lienTiep + 1 : 0;
    truoc = ct;
    return lienTiep >= 3;
  }, 6_000, 50);
  const v0 = video();
  let soSeek = 0;
  const demSeek = () => { soSeek += 1; };
  v0?.addEventListener('seeking', demSeek);
  const src0 = v0?.currentTime ?? 0;
  const tl0 = useStore.getState().currentTime;
  const t0 = performance.now();
  // mẫu 100 ms: [ms, nguồn, thước, rate, paused/seeking] — bằng chứng thô khi phép đo đỏ
  const mau: string[] = [];
  const nhip = setInterval(() => {
    const vv = video();
    mau.push(`${Math.round(performance.now() - t0)}:${vv?.currentTime.toFixed(2)}/${useStore.getState().currentTime.toFixed(2)}/${vv?.playbackRate}${vv?.paused ? 'P' : ''}${vv?.seeking ? 'S' : ''}`);
  }, 100);
  await ngu(msThat);
  clearInterval(nhip);
  v0?.removeEventListener('seeking', demSeek);
  const v = video();
  const src1 = v?.currentTime ?? 0;
  const tl1 = useStore.getState().currentTime;
  const giayThat = (performance.now() - t0) / 1000;
  const rate = v ? v.playbackRate : null;
  const giu = v ? (v.preservesPitch ?? null) : null;
  useStore.getState().setIsPlaying(false);
  await ngu(200);
  const r = (x: number) => Math.round(x * 1000) / 1000;
  return { dNguon: r(src1 - src0), dTimeline: r(tl1 - tl0), giayThat: r(giayThat), rate, giu, chay, soSeek, mau };
}

export async function chayDoTocDo(): Promise<void> {
  const core = await tauriCore();
  const nop = async (kq: unknown): Promise<void> => {
    try {
      await core.invoke('tu_kiem_ket_qua', { json: JSON.stringify(kq) });
    } catch (e) {
      console.error('[TOCDO] không nộp được kết quả', e);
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

    /* ── sổ lỗi cửa sổ: mount hỏng thì phải NÓI vì sao, không chỉ «false» ── */
    window.addEventListener('error', (e) => loiCuaSo.push(`error: ${e.message} @ ${String((e.error as Error | undefined)?.stack ?? '').split('\n').slice(0, 6).join(' ⏎ ')}`));
    window.addEventListener('unhandledrejection', (e) => loiCuaSo.push(`rejection: ${String((e as PromiseRejectionEvent).reason)}`));

    /* ── mount <App> THẬT, dưới StrictMode như main.tsx (cùng khuôn doWmNen) ── */
    const host = document.getElementById('root') ?? document.body.appendChild(document.createElement('div'));
    await danhThucCuaSo();
    initUiScale();
    createRoot(host).render(React.createElement(React.StrictMode, null, React.createElement(App)));
    buoc.mount = await cho(() => host.querySelectorAll('*').length >= 50, 20_000);
    await cho(() => document.documentElement.clientWidth > 0, 20_000);
    await ngu(800);
    buoc.soPhanTu = host.querySelectorAll('*').length;
    useHostStore.getState().setWorkspace('cut');
    await cho(() => useHostStore.getState().workspace === 'cut', 5_000);
    await ngu(1_200);

    /* ── nạp fixture qua ĐÚNG cửa thả file của app (`loadSourcePathIntoCut`, như doWmNen) ── */
    useStore.getState().clearAll();
    loadSourcePathIntoCut(fx.path);
    const coNguon = await cho(() => useStore.getState().sources.length > 0 && useStore.getState().probe !== null, 15_000, 150);
    if (!coNguon) throw new Error(`fixture không vào được store Cut sau 15 s (lỗi cửa sổ: ${loiCuaSo.join(' | ') || 'không'})`);
    const probe = useStore.getState().probe;
    const ref: SourceRef | null = useStore.getState().sourceRef;
    if (!ref) throw new Error('store không có sourceRef sau khi nạp');
    const d = probe?.durationSec ?? 0;
    buoc.doDaiNguon = Math.round(d * 100) / 100;
    await ngu(400);
    const cuoi = Math.min(4, d);
    useStore.getState().setSegments([{ id: 'clipA', startTime: 0, endTime: cuoi, timelineStart: 0, tag: 'A', isRetained: true }]);
    useStore.getState().setSelectedSegmentId('clipA');
    // Thẻ clip chỉ vẽ huy hiệu khi rộng ≥ 300 px (`BAC_DU_PX`): 2 s × 40 px/s mặc định = 80 px là quá hẹp.
    useStore.getState().setTimelineZoom(200);
    await ngu(400);
    buoc.coVideo = video() !== null;

    /* ── 1. đặt 2× ⇒ thẻ + bảng clip ── */
    useStore.getState().setSegmentTocDo('clipA', { rate: 2, giuCaoDo: true });
    await ngu(300);
    const seg = () => useStore.getState().segments.find((s) => s.id === 'clipA');
    buoc.tocDoTrongStore = seg()?.tocDo;
    buoc.doDaiTimeline = seg() ? Math.round(segmentDuration(seg()!) * 100) / 100 : null;
    buoc.badge = document.querySelector('[data-clip-tocdo]')?.textContent?.trim() ?? null;
    buoc.enc = document.querySelector('[data-clip-senen], [data-clip-dangnen]') !== null;
    buoc.nhomTocDo = document.querySelector('[data-clip-nhom="tocdo"]') !== null;
    buoc.oNhap = (document.querySelector<HTMLInputElement>('[data-clip-toc-do]')?.value ?? null);
    buoc.nhanHoanTac = useStore.getState().historyLabel;

    /* ── 2. phát ở 2× ── */
    const p2 = await phatVaDo(1_200);
    buoc.phat2x = p2;
    /* ── 3. 0,5× ── */
    useStore.getState().setSegmentTocDo('clipA', { rate: 0.5, giuCaoDo: true });
    await ngu(200);
    const p05 = await phatVaDo(1_200);
    buoc.phat05x = p05;
    /* ── 4. tắt giữ cao độ ── */
    useStore.getState().setSegmentTocDo('clipA', { rate: 2, giuCaoDo: false });
    await ngu(200);
    const p2r = await phatVaDo(700);
    buoc.phat2xKhongGiu = p2r;
    /* ── 1× ⇒ trường biến mất ── */
    useStore.getState().setSegmentTocDo('clipA', { rate: 1, giuCaoDo: true });
    await ngu(200);
    buoc.ve1xXoaTruong = seg()?.tocDo === undefined;
    buoc.ve1xBadgeMat = document.querySelector('[data-clip-tocdo]') === null;

    /* ── 5. cắt THẬT qua engine.run ở 2× ── */
    const kq = await engine.run({
      source: ref,
      probe,
      settings: { ...DEFAULT_RENDER_SETTINGS, outputDir: fx.outputDir, overwrite: true, mode: 'precise', encoder: 'h264', quality: 26 },
      tasks: [{ id: 't2x', outputName: 'tocdo-2x.mp4', start: 0, end: cuoi, mode: 'precise', addIns: { tocDo: { rate: 2, giuCaoDo: true } } }],
    });
    buoc.cat = kq.map((o) => ({ ok: o.ok, outputPath: o.outputPath ?? null, ms: o.elapsedMs, loi: o.errorMessage ?? null }));
    buoc.nguonGiay = cuoi;
  } catch (e) {
    buoc.loi = e instanceof Error ? `${e.message}\n${e.stack ?? ''}` : String(e);
  }
  buoc.loiCuaSo = loiCuaSo;
  await nop({ buoc, giay: Math.round((performance.now() - t0) / 100) / 10, moiTruong: { url: location.href } });
}
