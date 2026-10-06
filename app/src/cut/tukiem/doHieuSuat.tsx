/**
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 * THƯỚC ĐO HIỆU SUẤT KHUNG XEM FAST CUT TRÊN BẢN CÀI — `?kichban=hieusuat` (17/09)
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 *
 * Người lái: `scripts/tukiem/chay-do-hieusuat.mjs --cut`. Đây là MŨI ĐO, không phải cổng: nó in
 * số, không phán đỏ/xanh — ngân sách chỉ được đặt SAU khi có số đo.
 *
 * Câu hỏi: từ INPUT (đầu đọc đổi) tới KHUNG ĐƯỢC TRÌNH trên màn mất bao lâu, và trong lúc phát
 * khung có rơi không — trên chính project thật của Boss (5 nguồn 4K dọc, B-roll vắt qua mối nối
 * nguồn), trong WKWebView của bản cài. jsdom không có đồng hồ video; Chromium không phải WebKit.
 *
 * MỌI THƯỚC ĐO ĐỀU ĐỨNG NGOÀI `VideoPlayer`: bọc prototype (`currentTime`, `play`, `texImage2D`,
 * `drawImage`, `getContext`) và gắn `requestVideoFrameCallback` RIÊNG lên khe hoạt động — mã sản
 * xuất không mang một dòng đo nào. Thước đo đổi thì mã đo đổi, không phải mã app.
 *
 * KHÔNG `console.log`; kết quả nộp qua `tu_kiem_ket_qua`.
 */
import React from 'react';
import { createRoot } from 'react-dom/client';

import { App } from '../../App';
import { setSourceAudioEnabled, sourceAudioDiagnostics } from '../services/sourceAudioPcm';
import { initUiScale } from '../../lib/uiScale';
import { useStore as useHostStore } from '../../store/useStore';
import { useStore } from '../store/useStore';
import { exactTimelineDuration, giayThuocTaiNguon } from '../core/segmentQueries';
import { parseProjectDocument } from '../services/projectSchema';
import { datGiuTieng, docGiuTieng } from '../services/sourceAudioPcm';
import { datCaoDoBo, datCheDoXacNhanDo, datKhoiDongBo } from '../components/VideoPlayer';
import { applyProjectDocument } from '../services/projectFile';
import { TRACK_LOP_PHU } from '../core/track';
import type { MusicTrack, OverlayItem, VideoSegment } from '../types';
import { engine, sourcePlaybackUrl } from '../engine';
import type { SourceRef } from '../engine/types';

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
  /** JSON dự án Fast Cut (định dạng lưu của app) — nguyên văn. */
  duAn: string;
  outputDir: string;
  /** CHẾ ĐỘ MỐI NỐI (R1, 17/09): hai file ngắn do người lái dựng bằng ffmpeg (testsrc2 có số khung + sine
   *  khác tần số). Có trường này thì kịch bản CHỈ đo mối nối trên project dựng tại chỗ — không nạp `duAn`. */
  r1?: { a: string; b: string };
  /** File nhạc (sine do runner dựng) cho bước H — nhạc nền vắt qua mối nối 4K. Vắng ⇒ bỏ bước H. */
  nhac?: string;
  /** URL nhịp tim của runner. */
  nhipTim?: string;
  /** Nút «giữ đường tiếng» (`datGiuTieng`, `services/sourceAudioPcm.ts`): `false` ⇒ cả lượt chạy không có nó — để `--moinoi` so XEN KẼ
   *  bật/tắt trên CÙNG một bản dựng. Vắng ⇒ mặc định của app (`GIU_TIENG_MAC_DINH`). */
  giuTieng?: boolean;
  /** KHỞI ĐỘNG BÒ của khe rỗi (`datKhoiDongBo`, `components/VideoPlayer.tsx`, 26/09): `false` ⇒ cả lượt mối nối đi đường cũ
   *  (`play()` sau lật) — để `--moinoi` so bật/tắt trên CÙNG một bản dựng. Vắng ⇒ mặc định của app (bật). */
  khoiDong?: boolean;
  /** XÁC NHẬN CHỖ ĐỖ (`datCheDoXacNhanDo`, sau 3.5): 0 cũ · 1 nhận theo danh tính · 2 + bấm phát vi mô (mặc định bản dựng). */
  doXacNhan?: 0 | 1 | 2;
  /** CAO ĐỘ LÚC BÒ (`datCaoDoBo`, sau 3.5): `false` ⇒ thẻ ẩn bò với cao độ cũ của nó (đối chứng). */
  caoDoBo?: boolean;
  /** Đường tiếng PCM của nguồn (`services/sourceAudioPcm.ts`): `false` ⇒ cả lượt phát tiếng qua thẻ media — nhánh
   *  đối chứng để `--moinoi` so bật/tắt trên CÙNG một bản dựng. Vắng ⇒ mặc định của app (bật). */
  pcmAudio?: boolean;
  /** Chứng minh xuất dải tiếng + sóng native (`run_cut` WAV → `probe_source` → `extract_waveform`) chạy SAU `doMoiNoi`
   *  trên chính file A. Tách khỏi phép đo mối nối: hỏng ở đây không được đánh đỏ lượt đo R1. */
  audioProof?: boolean;
  /** PHÁT DÀI QUA VÒNG 20 s của thẻ «giữ đường tiếng» (19/09 tối, gói A PRO-NEXT) — chạy SAU `doMoiNoi`, xem `doGiuTiengDai`. */
  giuTiengDai?: boolean;
  /** CHẾ ĐỘ GIỮ MỞ (P4, 17/09): nạp project, đưa playhead tới giây này rồi ĐỨNG YÊN — không đo,
   *  không nộp — để chụp màn hình nghiệm thu trực quan (waveform, mốc keyframe, phụ đề) trên
   *  chính bản cài. Chạy tay với SKY_SELFTEST_TIMEOUT_S lớn; đóng cửa sổ là xong. */
  giuMoAt?: number;
}

/* ── SỔ ĐẾM — mọi bộ đếm reset bằng `moiBuoc()` ───────────────────────────────────────────── */
const so = {
  ganCtActive: 0,
  ganCtActiveKhiSeeking: 0,
  ganCtBroll: 0,
  play: 0,
  texVideo: 0,
  texVideoMs: 0,
  drawVideo: 0,
  drawCanvas: 0,
  ctxWebgl2: 0,
  ctxLost: 0,
  storeCurrentTime: 0,
  measureText: 0,
  filterBlur: 0,
};
function moiBuoc(): void {
  for (const k of Object.keys(so) as (keyof typeof so)[]) so[k] = 0;
  khung.length = 0;
}
function chupSo(): typeof so {
  return { ...so };
}

/** Khung đã TRÌNH của khe hoạt động — ghi bởi rVFC riêng của thước đo. */
/* `ph` (N72 sửa review 19/09): đầu đọc của STORE lúc callback — giây timeline mới nhất mà máy phát đã ĐĂNG (đăng
   ~15 lần/giây ⇒ trễ tối đa ~70 ms). Chỉ để QUY một khe khung về đúng chỗ trên timeline (mối nối, mép B-roll…);
   bản cũ chỉ có `mt` của thẻ nên khe max của bước H không quy được về đâu cả. */
/* `lat` (19/09 tối, gói A PRO-NEXT): KHUNG LẬT VAI — không phải một callback rVFC mà là khung thẻ đang GIỮ (khung trình
   cuối của nó) lúc `data-video-role` của nó thành `active`, đóng dấu bằng nhịp rAF đầu tiên sau cú đổi (lượt vẽ đưa cú
   đổi lên màn). Thẻ rỗi đỗ ĐÚNG điểm vào đã trình khung điểm vào lúc còn ẩn (opacity 0 — WebKit vẫn trình khung, xem
   VideoPlayer «HAI KHE»); lúc nó lên vai, khung ấy HIỆN mà không có rVFC nào mới — thước chỉ đếm rVFC thì đếm nó là
   «bỏ». Cùng lý do, máy cũ (thẻ rỗi TIẾN ẩn) lúc lật hiện khung ẩn cuối — vd 12,067 ở X4 — và thước nay thấy đúng khung ấy. */
interface Khung { t: number; mt: number; pf: number; edt: number; el: number; moi: boolean; vai: string; src: string; ph: number; lat?: boolean }
let soThe = 0;
const maThe = new WeakMap<HTMLMediaElement, number>();
const khung: Khung[] = [];

/** Sổ sự kiện media của MỌI thẻ video (capture ở document) — trả lời «khe khựng rơi vào cú gì». */
interface SuKien { t: number; ev: string; el: number; vai: string; ct: number }
const suKien: SuKien[] = [];
/** NHỊP TIM (18/09): URL cổng HTTP cục bộ của runner — mỗi bước bắn một dòng; trang tự kiểm không có stdout. */
let urlNhipTim = '';
function nhip(chu: string): void {
  if (!urlNhipTim) return;
  try { void fetch(`${urlNhipTim}?${encodeURIComponent(chu)}`, { mode: 'no-cors', cache: 'no-store' }).catch(() => {}); } catch { /* chỉ là nhịp tim */ }
}
function idThe(el: HTMLMediaElement): number {
  if (!maThe.has(el)) maThe.set(el, ++soThe);
  return maThe.get(el)!;
}
/** `them`: sự kiện thêm cho riêng một chế độ (A/B N72 cần `volumechange`/`loadstart`/… của cả thẻ <audio>). */
function theoDoiSuKienMedia(them: string[] = []): void {
  for (const ev of ['play', 'pause', 'playing', 'seeking', 'seeked', 'waiting', 'stalled', 'loadedmetadata', 'emptied', 'canplay', ...them]) {
    document.addEventListener(ev, (e) => {
      const el = e.target;
      if (!(el instanceof HTMLMediaElement)) return;
      /* Thẻ «giữ đường tiếng» (ứng viên N72) có nhãn RIÊNG: nó vòng ⇒ `seeking` mỗi vòng — gộp vào 'audio' là bed «ngắt» giả. */
      const vai = el instanceof HTMLVideoElement ? (el.dataset.videoRole ?? (el.isConnected ? '?' : 'roi'))
        : (el as HTMLElement).dataset?.vaiTieng === 'giu-tieng' ? 'giutieng' : 'audio';
      suKien.push({ t: performance.now(), ev, el: idThe(el), vai, ct: Math.round(el.currentTime * 1000) / 1000 });
      if (suKien.length > 8000) suKien.splice(0, 2000);
    }, true);
  }
}

/* MỘT CHUỖI rVFC CHO MỖI THẺ, SUỐT ĐỜI THẺ (sửa 17/09 theo review R4).
   Bản đầu bám «thẻ đang active» và gắn chuỗi mới mỗi lần thẻ active đổi. Hai lỗi đo:
     (1) thẻ bị hoán ra rồi hoán vào lại (A→B→A, từ khi khe rỗi GIỮ nguồn) còn một callback cũ đang chờ —
         nó sống lại và chạy SONG SONG với chuỗi mới ⇒ đếm đôi (E2: 591 khung/8 s, trung vị 0 ms);
     (2) dò thẻ active bằng `setTimeout(100)` ⇒ sau hoán đổi có tới 100 ms KHÔNG ai nghe khung của thẻ
         mới — cộng thẳng vào «khoảng khung max ở mối nối».
   Nay mỗi `<video data-video-role>` có ĐÚNG một chuỗi (WeakSet), gắn ngay khi thẻ xuất hiện (kể cả lúc
   còn là khe rỗi), và mỗi khung ghi VAI của thẻ tại lúc callback. «Khung người dùng thấy» = khung có
   vai `active`; khoảng khung qua mối nối đo trên chuỗi gộp ấy, không có quãng mù. */
/** Sổ lật vai của máy phát (VideoPlayer đẩy vào `globalThis.__skyNhatKyLat` nếu có) — xem `latKheRoi`. */
const nhatKyLat: { t: number; [k: string]: unknown }[] = [];
(globalThis as { __skyNhatKyLat?: unknown[] }).__skyNhatKyLat = nhatKyLat;
/** Khung trình CUỐI của mỗi thẻ (rVFC) — khung mà thẻ đang giữ trên màn/đang giữ ẩn. */
const khungCuoiCua = new WeakMap<HTMLVideoElement, { t: number; mt: number }>();
function theoDoiKhungActive(): void {
  const daCoChuoi = new WeakSet<HTMLVideoElement>();
  /* KHUNG LẬT VAI — xem `Khung.lat`. Đóng dấu ở nhịp rAF kế (lượt vẽ mang cú đổi vai); nếu CHÍNH nhịp ấy thẻ đã trình
     một khung MỚI (rVFC cùng `now`) thì khung mới ấy là cái hiện — không thêm khung lật. */
  new MutationObserver((ds) => {
    for (const d of ds) {
      const el = d.target;
      if (!(el instanceof HTMLVideoElement) || el.dataset.videoRole !== 'active' || d.oldValue === 'active') continue;
      requestAnimationFrame((ts) => {
        const kc = khungCuoiCua.get(el);
        if (!kc || kc.t >= ts - 0.5 || el.dataset.videoRole !== 'active') return;
        khung.push({ t: ts, mt: kc.mt, pf: -1, edt: ts, el: idThe(el), moi: true, vai: 'active', src: (el.currentSrc || el.src).slice(-14), ph: useStore.getState().currentTime, lat: true });
      });
    }
  }).observe(document, { subtree: true, attributes: true, attributeOldValue: true, attributeFilter: ['data-video-role'] });
  const gan = (el: HTMLVideoElement): void => {
    if (daCoChuoi.has(el) || typeof (el as any).requestVideoFrameCallback !== 'function') return;
    daCoChuoi.add(el);
    const id = idThe(el);
    const rv = (el as any).requestVideoFrameCallback.bind(el) as (cb: (n: number, m: any) => void) => number;
    let mtTruoc = -1;
    const cb = (now: number, m: any): void => {
      const mt = m?.mediaTime ?? -1;
      khung.push({ t: now, mt, pf: m?.presentedFrames ?? -1, edt: m?.expectedDisplayTime ?? now, el: id, moi: mt !== mtTruoc, vai: el.dataset.videoRole ?? '?', src: (el.currentSrc || el.src).slice(-14), ph: useStore.getState().currentTime });
      khungCuoiCua.set(el, { t: now, mt });
      mtTruoc = mt;
      if (khung.length > 6000) khung.splice(0, 1500);
      if (el.isConnected) rv(cb); else daCoChuoi.delete(el);
    };
    rv(cb);
  };
  const lap = (): void => {
    document.querySelectorAll<HTMLVideoElement>('video[data-video-role]').forEach(gan);
    setTimeout(lap, 50);
  };
  lap();
}

function capThuocDo(): void {
  const moTa = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'currentTime')!;
  Object.defineProperty(HTMLMediaElement.prototype, 'currentTime', {
    configurable: true,
    get(this: HTMLMediaElement) { return moTa.get!.call(this); },
    set(this: HTMLMediaElement, v: number) {
      if (this instanceof HTMLVideoElement) {
        if (this.isConnected && (this as HTMLElement).dataset.videoRole === 'active') {
          so.ganCtActive += 1;
          if (this.seeking) so.ganCtActiveKhiSeeking += 1;
        } else if (!this.isConnected) so.ganCtBroll += 1;
      }
      moTa.set!.call(this, v);
    },
  });
  const gocPlay = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) {
    if (this instanceof HTMLVideoElement && this.isConnected && (this as HTMLElement).dataset.videoRole === 'active') so.play += 1;
    return gocPlay.call(this);
  };
  const glp = WebGL2RenderingContext.prototype as any;
  const gocTex = glp.texImage2D;
  glp.texImage2D = function (this: WebGL2RenderingContext, ...a: unknown[]) {
    const nguon = a[a.length - 1];
    const t0 = performance.now();
    const r = gocTex.apply(this, a);
    if (nguon instanceof HTMLVideoElement) {
      so.texVideo += 1;
      so.texVideoMs += performance.now() - t0;
    }
    return r;
  };
  const cp = CanvasRenderingContext2D.prototype as any;
  const gocDraw = cp.drawImage;
  cp.drawImage = function (this: CanvasRenderingContext2D, ...a: unknown[]) {
    if (a[0] instanceof HTMLVideoElement) so.drawVideo += 1;
    else if (a[0] instanceof HTMLCanvasElement) so.drawCanvas += 1;
    return gocDraw.apply(this, a);
  };
  const gocMeasure = cp.measureText;
  cp.measureText = function (this: CanvasRenderingContext2D, ...a: unknown[]) {
    so.measureText += 1;
    return gocMeasure.apply(this, a);
  };
  const moTaFilter = Object.getOwnPropertyDescriptor(CanvasRenderingContext2D.prototype, 'filter');
  if (moTaFilter?.set) {
    Object.defineProperty(CanvasRenderingContext2D.prototype, 'filter', {
      configurable: true,
      get(this: CanvasRenderingContext2D) { return moTaFilter.get!.call(this); },
      set(this: CanvasRenderingContext2D, v: string) {
        if (typeof v === 'string' && v.includes('blur')) so.filterBlur += 1;
        moTaFilter.set!.call(this, v);
      },
    });
  }
  const gocCtx = HTMLCanvasElement.prototype.getContext;
  (HTMLCanvasElement.prototype as any).getContext = function (this: HTMLCanvasElement, loai: string, ...a: unknown[]) {
    const r = (gocCtx as any).call(this, loai, ...a);
    if (loai === 'webgl2' && r && !(this as any).__daDem) {
      (this as any).__daDem = true;
      so.ctxWebgl2 += 1;
      this.addEventListener('webglcontextlost', () => { so.ctxLost += 1; });
    }
    return r;
  };
  let ctTruoc = -1;
  useStore.subscribe((s) => {
    if (s.currentTime !== ctTruoc) { ctTruoc = s.currentTime; so.storeCurrentTime += 1; }
  });
}

/** Khe rAF dài nhất + số nhịp + long task (nếu WebKit có) trong một cửa sổ đo. */
/* `nhip50` + `kheKhoang` (F19-02, 18/09): hai câu hỏi mà bản 17/09 không trả lời được.
   · `nhip50` = trung vị khoảng rAF ⇒ NHỊP MÀN (60 hay 120 Hz) — biên nhận 17/09 không ghi nó, mà
     không có nó thì «bỏ mấy khung» không quy ra BƯỚC hiển thị được (ở tốc độ r trên màn D Hz, một
     lượt vẽ hợp lệ nuốt r·F/D khung nguồn, không phải 1).
   · `kheKhoang` = từng quãng rAF > 30 ms kèm MỐC. Một quãng mù trùm lên mối nối nghĩa là các khung
     rơi vào đó KHÔNG QUAN SÁT ĐƯỢC — «bỏ 4 khung» lúc ấy là một con số không biết, không phải một
     con số xấu. Bản 17/09 chỉ có `kheMax` (một con số trần trụi, không mốc) nên đã đếm nhầm đúng
     kiểu ấy ở các lượt có cú chặn luồng chính 225–286 ms. */
function batDoKhe(): () => { kheMax: number; nhip: number; khe50: number; longTask: number[]; nhip50: number; kheKhoang: [number, number][] } {
  let dung = false;
  let truoc = -1;
  let kheMax = 0;
  let nhip = 0;
  let khe50 = 0;
  const buoc: number[] = [];
  const kheKhoang: [number, number][] = [];
  const longTask: number[] = [];
  let po: PerformanceObserver | null = null;
  try {
    po = new PerformanceObserver((ds) => { for (const e of ds.getEntries()) longTask.push(Math.round(e.duration)); });
    po.observe({ entryTypes: ['longtask'] });
  } catch { po = null; }
  const lap = (t: number) => {
    if (dung) return;
    nhip += 1;
    if (truoc >= 0) {
      const k = t - truoc;
      if (k > kheMax) kheMax = k;
      if (k > 50) khe50 += 1;
      if (buoc.length < 4000) buoc.push(k);
      if (k > 30 && kheKhoang.length < 400) kheKhoang.push([truoc, t]);
    }
    truoc = t;
    requestAnimationFrame(lap);
  };
  requestAnimationFrame(lap);
  return () => {
    dung = true;
    po?.disconnect();
    return { kheMax: Math.round(kheMax), nhip, khe50, longTask, nhip50: trungVi(buoc), kheKhoang };
  };
}

/**
 * SỔ KHUNG CỦA CHÍNH TRÌNH DUYỆT (F19-02, 18/09) — `getVideoPlaybackQuality()` trên mỗi thẻ.
 *
 * VÌ SAO CẦN: `boKhung` của thước đo này đếm bằng rVFC, mà rVFC chạy trên LUỒNG CHÍNH — trong một
 * cú chặn 225–286 ms nó không được gọi, nên mọi khung WebKit vẫn hợp thành trong quãng ấy bị thước
 * gọi là «rơi». `totalVideoFrames`/`droppedVideoFrames` do chính bộ hợp thành đếm, không qua luồng
 * chính: hiệu số của nó qua một lượt đo là ĐỐI CHỨNG cho `boKhung`. Thiếu API (không phải WebKit)
 * thì trả rỗng — một phép đo vắng thì nói là vắng.
 */
function chatLuongPhat(): Record<number, [number, number]> {
  const r: Record<number, [number, number]> = {};
  document.querySelectorAll<HTMLVideoElement>('video[data-video-role]').forEach((el) => {
    const f = (el as unknown as { getVideoPlaybackQuality?: () => { totalVideoFrames: number; droppedVideoFrames: number } }).getVideoPlaybackQuality;
    if (typeof f !== 'function') return;
    try {
      const q = f.call(el);
      r[idThe(el)] = [q.totalVideoFrames ?? -1, q.droppedVideoFrames ?? -1];
    } catch { /* thẻ chưa có phim */ }
  });
  return r;
}
function hieuChatLuong(truoc: Record<number, [number, number]>, sau: Record<number, [number, number]>): Record<string, [number, number]> {
  const r: Record<string, [number, number]> = {};
  for (const k of Object.keys(sau)) {
    const a = truoc[Number(k)] ?? [0, 0];
    const b = sau[Number(k)];
    r[`the${k}`] = [b[0] - a[0], b[1] - a[1]];
  }
  return r;
}

function trungVi(ds: number[]): number {
  if (!ds.length) return -1;
  const s = [...ds].sort((a, b) => a - b);
  return Math.round(s[Math.floor(s.length / 2)] * 10) / 10;
}
function p95(ds: number[]): number {
  if (!ds.length) return -1;
  const s = [...ds].sort((a, b) => a - b);
  return Math.round(s[Math.min(s.length - 1, Math.floor(s.length * 0.95))] * 10) / 10;
}

/** Đợi tới khi khe hoạt động không trình thêm khung mới trong `langMs` — trả khung trình CUỐI. */
async function doiLang(tuLuc: number, langMs = 400, hanMs = 6000): Promise<{ tCuoi: number; soKhung: number; mt: number }> {
  const t0 = performance.now();
  while (performance.now() - t0 < hanMs) {
    const sau = khung.filter((k) => k.t >= tuLuc && k.vai === 'active');
    const cuoi = sau[sau.length - 1];
    if (cuoi && performance.now() - cuoi.t > langMs) return { tCuoi: cuoi.t, soKhung: sau.length, mt: cuoi.mt };
    await ngu(16);
  }
  const sau = khung.filter((k) => k.t >= tuLuc && k.vai === 'active');
  const cuoi = sau[sau.length - 1];
  return { tCuoi: cuoi?.t ?? -1, soKhung: sau.length, mt: cuoi?.mt ?? -1 };
}

/**
 * TUA KHI DỪNG: đổi đầu đọc `tu → den` trong `giay` giây ở `hz` lần/giây — mô phỏng mousemove
 * của thước (Timeline gọi `setCurrentTime` mỗi mousemove, không gộp). Trả: khung trình được TRONG
 * lúc kéo (phản hồi thấy được), độ trễ từ input cuối tới khung cuối, và sổ đếm.
 */
async function doTua(tu: number, den: number, giay: number, hz = 120) {
  moiBuoc();
  const dungKhe = batDoKhe();
  const buoc = Math.round(giay * hz);
  const tBatDau = performance.now();
  const tInput: number[] = [];
  for (let k = 1; k <= buoc; k += 1) {
    useStore.getState().setCurrentTime(tu + ((den - tu) * k) / buoc);
    tInput.push(performance.now());
    await ngu(1000 / hz);
  }
  const tCuoiInput = tInput[tInput.length - 1];
  const trongKeo = khung.filter((k) => k.t >= tBatDau && k.t <= tCuoiInput && k.moi && k.vai === 'active');
  const lang = await doiLang(tCuoiInput - 1);
  const khe = dungKhe();
  const el = document.querySelector<HTMLVideoElement>('video[data-video-role="active"]');
  // Khoảng cách giữa hai khung trình liên tiếp trong lúc kéo — «mắt thấy» mượt hay giật.
  const khoang: number[] = [];
  for (let i = 1; i < trongKeo.length; i += 1) khoang.push(trongKeo[i].t - trongKeo[i - 1].t);
  return {
    tu, den, giay, hz, soInput: buoc,
    khungKhiKeo: trongKeo.length,
    khungMoiGiayKhiKeo: Math.round((trongKeo.length / giay) * 10) / 10,
    khoangKhungTrungVi: trungVi(khoang), khoangKhungP95: p95(khoang),
    doTreChotMs: lang.tCuoi >= 0 ? Math.round(lang.tCuoi - tCuoiInput) : null,
    mtCuoi: Math.round(lang.mt * 1000) / 1000,
    sourceTimeCuoi: el ? Math.round(el.currentTime * 1000) / 1000 : null,
    ...khe,
    dem: chupSo(),
  };
}

/* ── QUY KHE KHUNG VỀ MỐC (N72, sửa theo review đối kháng 19/09) ─────────────────────────────────────────────
   Bản trước chỉ ghi CON SỐ khe max của bước phát. Bước H phát 8 s từ mối nối − 4 s, mà trong cửa sổ ấy có HAI
   mốc: mối nối nguồn (343,1 s) VÀ mép cuối B-roll (344,4 s) — nên «H 218 ms» không quy được về đâu, và báo
   cáo làn đã đoán sai nguyên nhân («trạng thái phiên»). Nay mỗi bước phát ghi: sổ mốc trong cửa sổ, và cho
   mỗi khe ≥ 80 ms (≈ 2 khung 30 fps rơi): lúc xảy ra, đầu đọc store hai bên khe, mốc gần nhất (có dấu), thẻ
   hai bên, khe rAF dài nhất chồng lên nó (luồng chính/bộ hợp thành có đứng không) và sự kiện media quanh nó.
   Đối chứng DƯƠNG của phép quy: E1 (không nhạc) — khe max đã biết nằm ở mối nối (biên nhận 2.0: @4072 ms,
   thẻ 2 mt 0,067→0,1). Đối chứng ÂM: G (clip đầu, không mối nối, không lớp) — không được có khe ≥ 80 ms. */
const KHE_LON_MS = 80;
function mocTrongCuaSo(tu: number, den: number): { ten: string; t: number }[] {
  const st = useStore.getState();
  const ds: { ten: string; t: number }[] = [{ ten: 'phat', t: tu }];
  for (const g of st.segments) if (g.timelineStart > tu && g.timelineStart < den) ds.push({ ten: 'noi', t: g.timelineStart });
  for (const o of st.overlays) {
    const nhan = `${o.type}:${o.id.replace(/^ov_/, '').slice(0, 6)}`;
    const het = o.startTime + o.duration;
    if (o.startTime > tu && o.startTime < den) ds.push({ ten: `${nhan}+`, t: o.startTime });
    if (het > tu && het < den) ds.push({ ten: `${nhan}-`, t: het });
  }
  return ds.sort((a, b) => a.t - b.t).map((m) => ({ ten: m.ten, t: Math.round(m.t * 1000) / 1000 }));
}
/** Mốc gần `ph` nhất, dạng `ten@t(±ms)` — dấu = mốc − ph (dương: mốc ở SAU đầu đọc đã đăng). */
function ganMoc(ph: number, mocs: { ten: string; t: number }[]): string {
  let tot: { ten: string; t: number } | null = null;
  for (const m of mocs) if (!tot || Math.abs(m.t - ph) < Math.abs(tot.t - ph)) tot = m;
  if (!tot) return '?';
  const d = Math.round((tot.t - ph) * 1000);
  return `${tot.ten}@${tot.t}(${d >= 0 ? '+' : ''}${d})`;
}

/**
 * TRẠNG THÁI ĐẦU RA PCM THEO TỪNG NHỊP rAF (P01/E1, 25/09) — `sourceAudioDiagnostics()` mỗi khung vẽ, chỉ ghi lúc ĐỔI:
 * `state` (absent → suspended → running …) và `giong` (PCM có giọng đang lên lịch). Mốc tính từ `t0` của lượt phát.
 */
function batDoPcm(t0: number): () => { soNhip: number; doi: { t: number; state: string; giong: boolean; pending: number; windows: number }[] } {
  let dung = false;
  let soNhip = 0;
  let truoc = '';
  const doi: { t: number; state: string; giong: boolean; pending: number; windows: number }[] = [];
  const lap = () => {
    if (dung) return;
    soNhip += 1;
    const d = sourceAudioDiagnostics();
    const khoa = `${d.state}|${d.window !== null}`;
    if (khoa !== truoc && doi.length < 60) {
      truoc = khoa;
      doi.push({ t: Math.round(performance.now() - t0), state: d.state, giong: d.window !== null, pending: d.pending, windows: d.windows });
    }
    requestAnimationFrame(lap);
  };
  requestAnimationFrame(lap);
  return () => { dung = true; return { soNhip, doi }; };
}

/**
 * ĐẦU DÒ TRỄ BỘ HẸN GIỜ (P01/E1, 25/09) — chuỗi `setTimeout(5 ms)`: mỗi lượt đo nó tới MUỘN bao nhiêu so với hẹn. WKWebView
 * không bao giờ giao `longtask` (mọi biên nhận: `longTask: []`), nên đây là tín hiệu thay: một cú chặn luồng chính X ms
 * hiện thành một lượt trễ ≈ X. `ds50` = [lúc HẸN tính từ t0, ms trễ] của mọi lượt trễ > 50 ms — so thẳng với `audio`.
 */
function batDoTreTimer(t0: number): () => { soLan: number; treMax: number; treMaxLuc: number; tre50: number; ds50: [number, number][] } {
  let dung = false;
  let soLan = 0;
  let treMax = 0;
  let treMaxLuc = -1;
  let tre50 = 0;
  const ds50: [number, number][] = [];
  let hen = performance.now() + 5;
  const lap = () => {
    if (dung) return;
    const toi = performance.now();
    const tre = toi - hen;
    soLan += 1;
    if (tre > treMax) { treMax = tre; treMaxLuc = hen - t0; }
    if (tre > 50) { tre50 += 1; if (ds50.length < 30) ds50.push([Math.round(hen - t0), Math.round(tre)]); }
    hen = toi + 5;
    setTimeout(lap, 5);
  };
  setTimeout(lap, 5);
  return () => { dung = true; return { soLan, treMax: Math.round(treMax), treMaxLuc: Math.round(treMaxLuc), tre50, ds50 }; };
}

async function doPhat(tu: number, giay: number) {
  moiBuoc();
  nhip(`  doPhat seek ${tu}`);
  useStore.getState().setCurrentTime(tu);
  await ngu(800);
  nhip('  doPhat play');
  moiBuoc();
  const dungKhe = batDoKhe();
  const dungTg = bocThoiGian();
  const t0 = performance.now();
  const dungPcm = batDoPcm(t0);
  const dungTre = batDoTreTimer(t0);
  useStore.getState().setIsPlaying(true);
  await ngu(giay * 1000);
  nhip('  doPhat pause');
  useStore.getState().setIsPlaying(false);
  const t1 = performance.now();
  const khe = dungKhe();
  const pcmTrangThai = dungPcm();
  const treTimer = dungTre();
  // Lời gọi WebAudio của lượt (từ 900 ms trước PLAY — cùng cửa sổ `suKien`), mốc tính từ t0.
  const audio = nhatKyAudio.filter((k) => k.t >= t0 - 900 && k.t <= t1).map((k) => ({ ...k, t: Math.round(k.t - t0) })).slice(0, 60);
  const tatCa = khung.filter((k) => k.t >= t0 && k.t <= t1 && k.vai === 'active');
  const khungKheRoi = khung.filter((k) => k.t >= t0 && k.t <= t1 && k.vai !== 'active' && k.moi).length;
  const ds = tatCa.filter((k) => k.moi);
  // `presentedFrames` WKWebView không cấp (-1) — khung mới = mediaTime đổi; callback dư = trình lại cùng khung.
  const roi = tatCa.length - ds.length;
  const khoang: number[] = [];
  for (let i = 1; i < ds.length; i += 1) khoang.push(ds[i].t - ds[i - 1].t);
  const dem = chupSo();
  let iMax = -1;
  for (let i = 0; i < khoang.length; i += 1) if (iMax < 0 || khoang[i] > khoang[iMax]) iMax = i;
  const mocs = mocTrongCuaSo(tu, tu + giay);
  const r3 = (x: number) => Math.round(x * 1000) / 1000;
  const quyKhe = (i: number) => {
    const a = ds[i].t;
    const b = ds[i + 1].t;
    // khe rAF dài nhất CHỒNG lên khe khung: > ~50 ms ⇒ luồng chính (hay bộ hợp thành) cũng đứng trong lúc ấy
    let raf = 0;
    for (const [x, y] of khe.kheKhoang) if (x < b && y > a) raf = Math.max(raf, y - x);
    return {
      luc: Math.round(a - t0), ms: Math.round(b - a), ph: r3(ds[i].ph), phSau: r3(ds[i + 1].ph), moc: ganMoc(ds[i].ph, mocs),
      el: `${ds[i].el}→${ds[i + 1].el}`, mt: `${r3(ds[i].mt)}→${r3(ds[i + 1].mt)}`, rafChong: Math.round(raf),
      suKien: suKien.filter((k) => k.vai !== 'audio' && k.t >= a - 400 && k.t <= b + 100).map((k) => `${Math.round(k.t - t0)}:${k.ev}@${k.vai}#${k.el}(${k.ct})`).slice(0, 12),
    };
  };
  const kheMaxTai = iMax >= 0
    ? { ...quyKhe(iMax), elTruoc: ds[iMax].el, elSau: ds[iMax + 1].el, mtTruoc: ds[iMax].mt, mtSau: ds[iMax + 1].mt }
    : null;
  const kheLon = khoang.map((ms, i) => ({ ms, i })).filter((x) => x.ms >= KHE_LON_MS).sort((x, y) => y.ms - x.ms).slice(0, 6)
    .sort((x, y) => x.i - y.i).map((x) => quyKhe(x.i));
  /* KHUNG ĐẦU CỦA THẺ VÀO VAI (sau hoán đổi khe): `mt` = giây nguồn của khung ĐẦU TIÊN người xem thấy từ clip vào,
     `boDau` = mt − điểm vào của clip ấy (giây nguồn): > 0 nghĩa là bấy nhiêu giây đầu clip KHÔNG được chiếu, và thước
     (bám đồng hồ thẻ) nhảy tới trước giờ thật đúng chừng ấy. Không có hoán đổi (G) ⇒ null. */
  const iVao = ds.findIndex((k) => k.el !== ds[0]?.el);
  const segVao = useStore.getState().segments.filter((g) => g.timelineStart > tu && g.timelineStart < tu + giay).sort((a, b) => a.timelineStart - b.timelineStart)[0];
  const khungDauVao = iVao > 0
    ? {
      luc: Math.round(ds[iVao].t - t0), mt: r3(ds[iVao].mt), ph: r3(ds[iVao].ph), el: ds[iVao].el, kheTruocMs: Math.round(ds[iVao].t - ds[iVao - 1].t),
      diemVao: segVao ? r3(segVao.startTime) : null, boDau: segVao ? r3(ds[iVao].mt - segVao.startTime) : null,
    }
    : null;
  const suKienTrongLuot = suKien.filter((k) => k.t >= t0 - 900 && k.t <= t1).map((k) => ({ ...k, t: Math.round(k.t - t0) })).slice(0, 80);
  // Lời gọi media quanh khe dài nhất (−400 ms … +200 ms sau khe) — mốc tính từ t0 như `suKien`.
  const mediaQuanhKhe = iMax >= 0
    ? nhatKyMedia.filter((k) => k.t >= ds[iMax].t - 400 && k.t <= ds[iMax + 1].t + 200).map((k) => ({ ...k, t: Math.round(k.t - t0) })).slice(0, 120)
    : [];
  return {
    tu, giay, kheMaxTai, kheLon, soKheLon: khoang.filter((ms) => ms >= KHE_LON_MS).length, mocs, khungDauVao, khungKheRoi, suKien: suKienTrongLuot, mediaQuanhKhe, tg: dungTg(),
    audio, pcmTrangThai, treTimer, khungTrinh: ds.length, fpsTrinh: Math.round((ds.length / giay) * 10) / 10, callbackDu: roi, soThe: new Set(tatCa.map((k) => k.el)).size,
    theDangPhat: [...document.querySelectorAll('video')].filter((v) => !v.paused).length,
    khoangKhungTrungVi: trungVi(khoang), khoangKhungP95: p95(khoang), khoangKhungMax: khoang.length ? Math.round(Math.max(...khoang)) : -1,
    dauDocSau: Math.round(useStore.getState().currentTime * 100) / 100,
    ...khe,
    moiGiay: { texVideo: Math.round(dem.texVideo / giay), storeCurrentTime: Math.round(dem.storeCurrentTime / giay), play: Math.round(dem.play / giay), drawVideo: Math.round(dem.drawVideo / giay), drawCanvas: Math.round(dem.drawCanvas / giay), measureText: Math.round(dem.measureText / giay), filterBlur: Math.round(dem.filterBlur / giay), ganCtActive: Math.round(dem.ganCtActive / giay) },
    texVideoMsTrungBinh: dem.texVideo ? Math.round((dem.texVideoMs / dem.texVideo) * 100) / 100 : null,
    dem,
  };
}

/* ═══════════════════════════════════════════════════════════════════════════════════════════
 * R1 (review leader Codex 17/09) — ĐỘ ĐÚNG GIỜ CỦA MỐI NỐI, trên project dựng tại chỗ từ hai file ngắn.
 *   X1  A→A liền mạch (split cùng nguồn, giây nguồn nối tiếp)        — không được có gì xảy ra
 *   X2  A→A NHẢY (cùng nguồn, giây nguồn khác)                        — seek tại chỗ trên thẻ đang hiện
 *   X3  A→B nguồn MỚI, vào ở giây 0 của B                             — ca Boss gặp trên project thật
 *   X4  B→A, clip vào chạy 2× (khe rỗi GIỮ A từ trước)                — clip vào khác 1×
 *   X5  A→B, vào ở giây 5 của B (khe rỗi giữ B)                       — nguồn giữ, điểm vào khác 0
 * Mỗi mối nối: phát từ X − 2,5 s trong 4,5 s. Đọc từ sổ khung MỌI thẻ (mỗi khung mang vai + nguồn):
 *   `khe` = ms giữa khung cuối của clip ra và khung đầu NHÌN THẤY của clip vào;
 *   `lechVao` = giây nguồn của khung đầu nhìn thấy − điểm vào  (> 0 ⇒ BỎ khung đầu; đây là thứ R1 cấm);
 *   `khungAn` = số khung clip vào đã TIẾN qua điểm vào trong lúc còn ẩn.
 * Cuối: dừng GIỮA lúc khe rỗi đã bấm phát (X3) ⇒ nó phải dừng và đỗ lại đúng điểm vào; rồi seek +0,08 s
 * ngay sau một hoán đổi ⇒ thẻ mới phải nhận đúng cú seek ấy.
 * ═════════════════════════════════════════════════════════════════════════════════════════ */
async function doMoiNoi(r1: { a: string; b: string }) {
  /* MÀN CÓ ĐƯỢC VẼ KHÔNG — HỎI TRƯỚC, GHI VÀO BIÊN NHẬN (review 18/09; xem `doVeMan`).
     Lượt 18/09 19:20 nộp `khungThuaRa` 0/1/0 và `kheMs` 67/67/66 rồi đem so với biên nhận 17/09
     (rAF max 19–292 ms = máy ĐANG VẼ) — nhưng cả ba lượt ấy có `rafNhip` 0: màn khoá, bộ hợp
     thành ngủ. `khungThuaRa` định nghĩa là «khung đã cắt bỏ THỰC SỰ LÊN MÀN», đúng cái không thể
     xác lập khi màn không vẽ — nên lượt nào màn không vẽ thì biên nhận phải NÓI RA (`manMoiNoi`),
     không để người đọc đem so với lượt máy đang vẽ. */
  const manMoiNoi = await doVeMan();
  const nap = async (path: string) => {
    const ten = path.split('/').pop() || 'r1.mp4';
    const nguon = { path, name: ten, sizeBytes: 0 } as SourceRef;
    const [url, probe] = await Promise.all([sourcePlaybackUrl(nguon), engine.probe(nguon)]);
    return { nguon, url, probe, ten };
  };
  const A = await nap(r1.a);
  const B = await nap(r1.b);
  const st = useStore.getState();
  st.clearAll();
  st.setSourceRef(A.nguon);
  st.setProbe(A.probe);
  if (!A.url || !B.url) throw new Error('R1: không dựng được URL phát cho fixture');
  st.setVideoSource(A.url, A.ten, A.probe?.durationSec ?? 30);
  st.loadSourceClip(A.ten, A.probe?.durationSec ?? 30);
  const idB = useStore.getState().addSourceEntry(B.nguon) as string;
  useStore.getState().loadSourceClip(B.ten, B.probe?.durationSec ?? 30, { append: true, sourceId: idB });
  useStore.getState().updateSourceMedia(idB, { probe: B.probe, url: B.url });
  const fps = A.probe?.video?.fps ?? 30;
  const mk = (id: string, src: 'A' | 'B', vao: number, ra: number, tl: number, rate = 1): VideoSegment => ({
    id, startTime: vao, endTime: ra, timelineStart: tl, tag: id, isRetained: true, overlayIds: [], musicIds: [],
    ...(src === 'B' ? { sourceId: idB } : {}), ...(rate !== 1 ? { tocDo: { rate, giuCaoDo: true } } : {}),
  } as unknown as VideoSegment);
  const clip = [mk('S1', 'A', 2, 6, 0), mk('S2', 'A', 6, 9, 4), mk('S3', 'A', 20, 23, 7), mk('S4', 'B', 0, 4, 10), mk('S5', 'A', 12, 16, 14, 2), mk('S6', 'B', 5, 8, 16)];
  useStore.setState({ segments: clip, musicTracks: [], overlays: [], currentTime: 0 } as never);
  await ngu(1500);
  const moiNoi = [
    { ten: 'X1_cungNguonLienMach', tai: 4, vao: 6, rate: 1, doiThe: false },
    { ten: 'X2_cungNguonNhay', tai: 7, vao: 20, rate: 1, doiThe: false },
    { ten: 'X3_nguonMoiTuGiay0', tai: 10, vao: 0, rate: 1, doiThe: true },
    { ten: 'X4_veNguonGiu_2x', tai: 14, vao: 12, rate: 2, doiThe: true },
    { ten: 'X5_nguonGiuDiemVao5', tai: 16, vao: 5, rate: 1, doiThe: true },
  ];
  const fpsB = B.probe?.video?.fps ?? fps;
  const duoiTl = (s: VideoSegment) => s.timelineStart + (s.endTime - s.startTime) / (s.tocDo?.rate ?? 1);
  const kq: Record<string, unknown> = {
    fps, fpsB, nguon: [A.ten, B.ten],
    manHinh: manMoiNoi,
    // Cờ đọc-một-cái-biết-ngay cho người so bảng: lượt này có so được với lượt máy-đang-vẽ không.
    ...(manMoiNoi.ve ? {} : { soSanhDuoc: false, boQua: `màn hình KHÔNG được vẽ (${manMoiNoi.tick} nhịp rAF trong ${manMoiNoi.ms} ms) — `
      + '`khungThuaRa`/`boKhung` là số KHÔNG quan sát được (chúng đếm khung LÊN MÀN) và bị trả `null`; '
      + '`kheMs`/`somMs` còn đo được qua rVFC nhưng KHÔNG so thẳng được với biên nhận chụp lúc máy đang vẽ. '
      + 'Chạy lại khi màn hình MỞ KHOÁ.' }),
  };
  const samplePcm = () => {
    const samples: Array<ReturnType<typeof sourceAudioDiagnostics> & { timeline: number; expected: number | null; rate: number }> = [];
    const timer = setInterval(() => {
      const timeline = useStore.getState().currentTime;
      const seg = clip.find(c => timeline >= c.timelineStart && timeline < duoiTl(c));
      const rate = seg?.tocDo?.rate ?? 1;
      samples.push({ ...sourceAudioDiagnostics(), timeline, rate,
        expected: seg ? seg.startTime + (timeline - seg.timelineStart) * rate : null });
    }, 100);
    return () => { clearInterval(timer); return samples; };
  };
  for (const m of moiNoi) {
    // Clip RA / clip VÀO của chính mối nối này — mọi hằng số của hàng đo lấy từ đây, không chép tay.
    const clipRa = clip.find((c) => Math.abs(duoiTl(c) - m.tai) < 1e-6) ?? null;
    const clipVao = clip.find((c) => Math.abs(c.timelineStart - m.tai) < 1e-6 && c.id !== clipRa?.id) ?? null;
    const laB = (c: VideoSegment | null) => Boolean(c && (c as unknown as { sourceId?: string }).sourceId === idB);
    const probeVao = laB(clipVao) ? B.probe : A.probe;
    const fpsVao = probeVao?.video?.fps ?? fps;
    const startPtsVao = probeVao?.startTimeSec ?? 0;
    useStore.getState().setIsPlaying(false);
    useStore.getState().setCurrentTime(m.tai - 2.5);
    await ngu(1200);
    const dungKhe = batDoKhe();
    const dungTg = bocThoiGian();
    const clTruoc = chatLuongPhat();
    const t0 = performance.now();
    let tStore = -1; // lúc store vượt mốc
    const huy = useStore.subscribe((s2) => { if (tStore < 0 && s2.currentTime >= m.tai - 1e-6) tStore = performance.now(); });
    useStore.getState().setIsPlaying(true);
    const stopPcmSample = samplePcm();
    await ngu(4500);
    const pcmSamples = stopPcmSample();
    const giuTieng = docGiuTieng(); // đối chứng kích thích của ứng viên N72: bật thì PHẢI đang chạy ở cuối lượt
    useStore.getState().setIsPlaying(false);
    huy();
    const t1 = performance.now();
    const clSau = chatLuongPhat();
    const khe = dungKhe();
    const tat = khung.filter((k) => k.t >= t0 && k.t <= t1 && k.moi);
    /* `hien` = khung NGƯỜI XEM THẤY: rVFC của thẻ `active` + KHUNG LẬT VAI (xem `Khung.lat`, 19/09 tối). Định nghĩa cũ
       (chỉ rVFC) vẫn tính song song ở `theoRvfc` để so thẳng với biên nhận trước 19/09 tối. */
    const hien = tat.filter((k) => k.vai === 'active');
    // khung đầu NHÌN THẤY của clip vào: khung active đầu tiên có giây nguồn nằm trong [vao − 1 khung, vao + 1,5 s]
    // và đứng SAU một khung active của clip ra (giây nguồn gần mốc ra).
    /* Mối nối LIỀN MẠCH cùng nguồn (X1): khung CUỐI của clip ra (vao − 1 khung) cũng lọt cửa «−1,5 khung» ⇒ bản
       đầu luôn nhặt nó làm «khung đầu của clip vào» và báo bỏ 0 khung dù máy phát có bỏ 6,0–6,2 s (review 17/09).
       Cửa của X1 hẹp lại nửa khung; X2–X5 giữ 1,5 khung vì một cú seek được phép rơi vào khung CHỨA `vao`. */
    const lienMach = !m.doiThe && m.ten.startsWith('X1');
    /* ── KHUNG ĐẦU HỢP LỆ CỦA CLIP VÀO — định nghĩa lại (F19-02, 18/09) ────────────────────────
       Bản 17/09 chấm bằng `fps` của nguồn A cho MỌI mối nối và so thẳng với `m.vao`. Ba chỗ sai:
         (i) nguồn VÀO có thể khác fps (hai fixture cùng 30 nên trùng — nguồn 4K của Boss thì không);
         (ii) `m.vao` là một con số người viết, không phải một mốc khung: khung đầu THẬT của clip là
              k0 = floor((vào − startPts) × F_vào + ε), pts(k0) = startPts + k0/F_vào;
         (iii) cửa «hợp lệ» phải rộng đúng MỘT bước hiển thị: ở tốc độ r trên màn D Hz, một lượt vẽ
              nuốt r/D giây nguồn, nên khung hợp lệ nằm trong [pts(k0), pts(k0) + max(1/F_vào, r/D)).
       Sớm hơn pts(k0) ⇒ ĐÃ CHIẾU MỘT KHUNG ĐÃ CẮT BỎ (`somMs` âm — bản cũ `Math.max(0,…)` giấu đúng
       ca này: biên nhận `san` X4/X5 có lệch −17/−15 ms mà vẫn ghi «bỏ 0 khung»). Muộn hơn ⇒ bỏ BƯỚC. */
    /* NHỊP MÀN phải ĐO ĐƯỢC mới được dùng. Lượt 18/09 18:26 trên bản sân: `kheRafMax` = 0 và KHÔNG
       một mẫu rAF nào (biên nhận 17/09 cùng chỗ có 19 ms) — cửa sổ không được vẽ, rAF im, trong khi
       rVFC vẫn trả khung. Rơi thầm về 60 Hz ở đây là bịa một con số; và `muMs` tính từ các quãng rAF
       cũng thành 0 «sạch» trong khi thật ra KHÔNG CÓ phép đo nào. Nên: thiếu mẫu ⇒ trả `null`. */
    const rafDu = khe.nhip >= 10 && khe.nhip50 > 0;
    const D = rafDu ? 1000 / khe.nhip50 : 60;
    const k0 = Math.floor((m.vao - startPtsVao) * fpsVao + 1e-6);
    const ptsK0 = startPtsVao + k0 / fpsVao;
    const buocNguon = Math.max(1, (m.rate * fpsVao) / D); // số khung NGUỒN mà một lượt vẽ hợp lệ nuốt
    const cuaHopLe = Math.max(1 / fpsVao, m.rate / D);
    const trongVao = (k: Khung) => k.mt >= ptsK0 - (lienMach ? 0.5 : 1.5) / fpsVao && k.mt <= m.vao + 1.5;
    let iVao = -1;
    for (let i = 1; i < hien.length; i += 1) if (trongVao(hien[i]) && !trongVao(hien[i - 1])) { iVao = i; break; }
    if (iVao < 0 && !m.doiThe && m.ten.startsWith('X1')) { // liền mạch: không có bước nhảy — lấy khung đầu có mt ≥ vao
      iVao = hien.findIndex((k) => k.mt >= m.vao - 1e-3);
    }
    const dau = iVao > 0 ? hien[iVao] : null;
    const cuoiRa = iVao > 0 ? hien[iVao - 1] : null;
    const khoang: number[] = [];
    const khoangEdt: number[] = [];
    for (let i = 1; i < hien.length; i += 1) {
      khoang.push(hien[i].t - hien[i - 1].t);
      khoangEdt.push(hien[i].edt - hien[i - 1].edt);
    }
    const an = dau ? tat.filter((k) => k.vai !== 'active' && k.el === dau.el && k.t < dau.t && k.mt > m.vao + 1e-3) : [];
    /* VƯỢT MỐC RA: khung của thẻ ĐANG RA còn được TRÌNH sau khi đã qua `endTime` của clip ra — tức
       một khung KHÔNG thuộc bản dựng đã lên màn. Mối nối liền mạch (X1) có ra == vào nên không khung
       nào trước `dau` vượt được; mọi mối nối khác thì đây là con số bản 17/09 hoàn toàn không có. */
    const raNguon = clipRa ? clipRa.endTime : null;
    const khungThuaRa = dau && cuoiRa && raNguon !== null
      ? hien.filter((k) => k.t < dau.t && k.el === cuoiRa.el && k.mt >= raNguon - 1e-6).length
      : null;
    /* CỬA SỔ MÙ: quãng rAF > 30 ms trùm lên chính khoảng [khung ra cuối → khung vào đầu]. Có mù thì
       `boKhung`/`khungThuaRa` là số KHÔNG QUAN SÁT ĐƯỢC, không phải số xấu — phải nói ra. */
    const muMs = dau && cuoiRa && rafDu
      ? Math.round(khe.kheKhoang.reduce((s2, [u, v]) => s2 + Math.max(0, Math.min(v, dau.t) - Math.max(u, cuoiRa.t)), 0))
      : null;
    /* Cùng phép chấm, trên sổ CHỈ rVFC (định nghĩa trước 19/09 tối) — để thấy thước mới đổi đúng một điều. */
    const theoRvfc = (() => {
      const h = hien.filter((k) => !k.lat);
      let j = -1;
      for (let i = 1; i < h.length; i += 1) if (trongVao(h[i]) && !trongVao(h[i - 1])) { j = i; break; }
      if (j < 0 && lienMach) j = h.findIndex((k) => k.mt >= m.vao - 1e-3);
      const d0 = j > 0 ? h[j] : null;
      return d0 ? {
        hopLe: d0.mt >= ptsK0 - 1e-9 && d0.mt < ptsK0 + cuaHopLe,
        somMs: Math.round((d0.mt - ptsK0) * 1000),
        boKhung: rafDu ? Math.max(0, Math.round((d0.mt - m.vao) * fps)) : null,
        kheMs: Math.round(d0.t - h[j - 1].t),
      } : null;
    })();
    /* Khung THẤY ĐƯỢC kế sau khung đầu của clip vào — với khung lật vai, đó là lúc thẻ vào TIẾN lần đầu (khung điểm vào
       đứng bao lâu trên màn: độ trễ «đỗ-rồi-phát» của nền tảng, xem VideoPlayer «MỐI NỐI QUA KHE RỖI»). */
    const keSauDau = iVao > 0 && iVao + 1 < hien.length ? hien[iVao + 1] : null;
    /* CHUỖI khoảng khung từ khung ra cuối: [ra→đầu, đầu→kế, …] (6 khoảng) — thấy được cú đứng rơi vào ĐÂU (lúc lật, lúc
       phát, hay sau khi mở tiếng), và các lệnh chặn luồng chính quanh mốc (`cham`, bộ bọc chi tiết). */
    const chuoiSauLat = iVao > 0 ? hien.slice(iVao - 1, iVao + 6).map((k, i, a) => (i ? Math.round(k.t - a[i - 1].t) : 0)).slice(1) : null;
    /* SAU MỐC (sau 3.5, brief F1) — thứ trung vị/p95 giấu: hở tệ nhất của khung THẤY từ 100 ms trước mốc tới hết lượt (cú lật +
       clip vào lắng), và sai QUỸ ĐẠO đã lắng = giây timeline của khung (clip ra trước khung đầu vào, clip vào từ đó) − giờ tường,
       trừ mức nền đo trên clip ra [−1000, −100] ms ⇒ thời gian mất ở mối nối mà hình KHÔNG đuổi lại (âm = trễ giờ thật). Trung vị
       trên khung clip vào [+400, +1900] ms. `khungTho` = mọi callback rVFC (mọi thẻ) ±0,7–0,9 s quanh mốc: [ms, thẻ, vai, mt, lật]. */
    const sauMoc = (() => {
      if (tStore < 0 || iVao < 1 || !clipRa || !clipVao) return null;
      const tlCua = (k: Khung, c: VideoSegment) => giayThuocTaiNguon(c, k.mt);   // cùng hàm với thước (giữ đầu · ramp)
      const nen = hien.slice(0, iVao).filter((k) => k.t >= tStore - 1000 && k.t <= tStore - 100).map((k) => tlCua(k, clipRa) - k.t / 1000);
      const lang = hien.slice(iVao).filter((k) => k.t >= tStore + 400 && k.t <= tStore + 1900).map((k) => tlCua(k, clipVao) - k.t / 1000);
      let ho = -1;
      for (let i = 1; i < hien.length; i += 1) if (hien[i].t >= tStore - 100 && hien[i].t <= tStore + 1900) ho = Math.max(ho, hien[i].t - hien[i - 1].t);
      const giua = (ds: number[]) => [...ds].sort((a, b) => a - b)[Math.floor(ds.length / 2)]; // `trungVi` làm tròn 0,1 — quá thô ở đây
      return {
        hoMaxMs: Math.round(ho),
        saiLangMs: nen.length >= 5 && lang.length >= 5 ? Math.round((giua(lang) - giua(nen)) * 1000) : null,
        soKhung: [nen.length, lang.length],
      };
    })();
    const khungTho = tStore > 0
      ? khung.filter((k) => k.t >= tStore - 700 && k.t <= tStore + 900).map((k) => [Math.round(k.t - tStore), k.el, k.vai[0], Math.round(k.mt * 1e4) / 1e4, k.lat ? 1 : 0])
      : null;
    const mocCham = tStore > 0 ? tStore : t0 + 2500;
    const chamQuanhMoc = cham.filter((c) => c.t >= mocCham - 300 && c.t <= mocCham + 800 && c.ms >= 8)
      .map((c) => `${Math.round(c.t - mocCham)}+${c.ms}:${c.loai}@${c.vai}`).slice(0, 16);
    kq[m.ten] = {
      pcmSamples,
      tai: m.tai, vao: m.vao, rate: m.rate, ra: raNguon, fpsVao, ptsK0: Math.round(ptsK0 * 1e4) / 1e4,
      dauLaLat: dau ? Boolean(dau.lat) : null,
      chuoiSauLat, chamQuanhMoc, sauMoc, khungTho,
      // Mốc đổi vai (MutationObserver, bộ bọc chi tiết) + sổ lật của máy phát, quanh mốc — đủ để truy một cú lật SAI.
      doiVaiQuanhMoc: doiVai.filter((d) => d.t >= mocCham - 300 && d.t <= mocCham + 1500).map((d) => `${Math.round(d.t - mocCham)}:${d.el}→${d.vai}`),
      lat: nhatKyLat.filter((e) => e.t >= mocCham - 300 && e.t <= mocCham + 1500).map((e) => ({ ...e, t: Math.round(e.t - mocCham) })),
      giuDauMs: dau && keSauDau ? Math.round(keSauDau.t - dau.t) : null,
      theoRvfc,
      manHz: rafDu ? Math.round(D) : null, rafNhip: khe.nhip, // manHz null ⇒ mọi số theo BƯỚC dùng 60 Hz giả định
      // `kheMs` = GIỮ: số mili giây tường màn hình đứng im giữa khung ra cuối và khung vào đầu.
      kheMs: dau && cuoiRa ? Math.round(dau.t - cuoiRa.t) : null,
      kheEdtMs: dau && cuoiRa ? Math.round(dau.edt - cuoiRa.edt) : null,
      lechVaoMs: dau ? Math.round((dau.mt - m.vao) * 1000) : null,
      // ÂM = đã chiếu khung đã cắt bỏ. KHÔNG kẹp 0 nữa — xem khối trên.
      somMs: dau ? Math.round((dau.mt - ptsK0) * 1000) : null,
      treBuoc: dau ? Math.round(((dau.mt - ptsK0) * fpsVao / buocNguon) * 10) / 10 : null,
      hopLe: dau ? dau.mt >= ptsK0 - 1e-9 && dau.mt < ptsK0 + cuaHopLe : null,
      /* Hai số dưới đếm khung LÊN MÀN. Bộ hợp thành ngủ ⇒ không có «lên màn» nào để đếm, nên trả
         `null` chứ không trả 0 — một phép đo VẮNG phải nói là vắng (cùng luật đã áp cho `manHz`
         và `muMs`). `mu` = true cho cả hàng: cửa sổ quan sát mù hoàn toàn, không phải mù 0 ms. */
      khungThuaRa: rafDu ? khungThuaRa : null,
      giuTieng: { bat: giuTieng.bat, dangChay: giuTieng.dangChay },
      muMs, mu: rafDu ? (muMs === null ? null : muMs > 0) : true,
      // giữ nguyên tên + cách tính cũ ĐỂ SO với 6 biên nhận 17/09; `treBuoc`/`somMs` mới là số thật.
      boKhung: rafDu && dau ? Math.max(0, Math.round(((dau.mt - m.vao) * fps) / 1)) : null,
      khungAn: an.length, mtAnMax: an.length ? Math.round(Math.max(...an.map((k) => k.mt)) * 1000) / 1000 : null,
      doiThe: dau && cuoiRa ? dau.el !== cuoiRa.el : null,
      treStoreSoVoiKhungRaMs: cuoiRa && tStore > 0 ? Math.round(tStore - cuoiRa.t) : null,
      chatLuong: hieuChatLuong(clTruoc, clSau),
      khoangEdtMax: khoangEdt.length ? Math.round(Math.max(...khoangEdt)) : -1, khoangEdtP95: p95(khoangEdt),
      nhipManMs50: khe.nhip50,
      khoangKhungMax: khoang.length ? Math.round(Math.max(...khoang)) : -1, khoangKhungP95: p95(khoang),
      // khoảng khung lớn nhất rơi vào ĐÂU so với lúc store vượt mốc (âm = trước mối nối; ~−2 500 = lúc bấm phát)
      khoangKhungMaxLuc: (() => { let im = -1; for (let i = 0; i < khoang.length; i += 1) if (im < 0 || khoang[i] > khoang[im]) im = i; return im >= 0 && tStore > 0 ? Math.round(hien[im].t - tStore) : null; })(),
      // khoảng khung lớn nhất trong ±0,6 s quanh mối nối — con số của RIÊNG mối nối, không lẫn cú bấm phát đầu lượt
      khoangKhungMaxQuanhMoc: (() => { if (tStore < 0) return null; let m2 = -1; for (let i = 1; i < hien.length; i += 1) if (Math.abs(hien[i - 1].t - tStore) <= 600 || Math.abs(hien[i].t - tStore) <= 600) m2 = Math.max(m2, hien[i].t - hien[i - 1].t); return Math.round(m2); })(),
      kheRafMax: khe.kheMax, khe50: khe.khe50,
      tg: Object.fromEntries(Object.entries(dungTg()).filter(([k, v]) => !k.endsWith('#') && v >= 8)),
      suKien: suKien.filter((e) => e.t >= t0 + (m.tai - (m.tai - 2.5)) * 1000 - 1200 && e.t <= t0 + 2500 + 1500).map((e) => `${Math.round(e.t - t0)}:${e.ev}@${e.vai}#${e.el}(${e.ct})`).slice(0, 40),
      dauDocSau: Math.round(useStore.getState().currentTime * 1000) / 1000,
    };
  }
  /* ── X2 REPEATED, SOUND ON ↔ OFF ALTERNATING (N72) ──────────────────────────────────────────────────────────
     X2 (same-source jump = in-place seek on the playing element): the app takes 100 ms to `seeked` and ~300 ms more to
     show a frame; a BARE `<video>` element (`WS-FAST-CUT-TIENG.md` §3.3) seeking while playing shows a frame in 29–31 ms —
     but that bare element is MUTED or at volume 0. The question this measures in the app: the same jump, differing only
     in the viewer's speaker button. Six alternating runs. */
  {
    const nutLoa = [...document.querySelectorAll<HTMLButtonElement>('button[aria-pressed]')]
      .find((b) => b.nextElementSibling instanceof HTMLInputElement && (b.nextElementSibling as HTMLInputElement).type === 'range') ?? null;
    const dangCam = () => nutLoa?.getAttribute('aria-pressed') === 'true';
    const lap: Record<string, unknown>[] = [];
    for (let i = 0; i < 6 && nutLoa; i += 1) {
      const muonCam = i % 2 === 1;
      if (dangCam() !== muonCam) { nutLoa.click(); await ngu(300); }
      useStore.getState().setIsPlaying(false);
      useStore.getState().setCurrentTime(7 - 1.5);
      await ngu(1200);
      const tA = performance.now();
      let tS = -1;
      const huyS = useStore.subscribe((s2) => { if (tS < 0 && s2.currentTime >= 7 - 1e-6) tS = performance.now(); });
      useStore.getState().setIsPlaying(true);
      const stopPcmSample = samplePcm();
      await ngu(2500);
      const pcmSamples = stopPcmSample();
      useStore.getState().setIsPlaying(false);
      huyS();
      const hienL = khung.filter((k) => k.t >= tA && k.moi && k.vai === 'active');
      let mL = -1;
      for (let j = 1; j < hienL.length; j += 1) {
        if (tS > 0 && (Math.abs(hienL[j - 1].t - tS) <= 600 || Math.abs(hienL[j].t - tS) <= 600)) mL = Math.max(mL, hienL[j].t - hienL[j - 1].t);
      }
      const sk = suKien.filter((e) => e.t >= tA && e.vai === 'active' && (e.ev === 'seeking' || e.ev === 'seeked'));
      const eSeeking = sk.find((e) => e.ev === 'seeking');
      const eSeeked = eSeeking ? sk.find((e) => e.ev === 'seeked' && e.t >= eSeeking.t) : undefined;
      const khungSau = eSeeked ? hienL.find((k) => k.t > eSeeked.t && k.mt >= 20 - 0.05) : undefined;
      const iDen = hienL.findIndex((k) => k.mt >= 20 - 1.5 / 30 && k.mt <= 21.5);
      lap.push({
        pcmSamples,
        cam: dangCam(), khoangKhungMaxQuanhMoc: Math.round(mL),
        duong: iDen > 0 ? (hienL[iDen].lat ? 'lat' : eSeeking ? 'seek' : 'khac') : null,
        chuoi: iDen > 0 ? hienL.slice(iDen - 1, iDen + 5).map((k, i, a) => (i ? Math.round(k.t - a[i - 1].t) : 0)).slice(1) : null,
        cham: tS > 0 ? cham.filter((c) => c.t >= tS - 300 && c.t <= tS + 800 && c.ms >= 8).map((c) => `${Math.round(c.t - tS)}+${c.ms}:${c.loai}@${c.vai}`).slice(0, 10) : null,
        seekingToiSeekedMs: eSeeking && eSeeked ? Math.round(eSeeked.t - eSeeking.t) : null,
        seekedToiKhungMs: eSeeked && khungSau ? Math.round(khungSau.t - eSeeked.t) : null,
      });
    }
    if (nutLoa && dangCam()) { nutLoa.click(); await ngu(200); }
    kq.X2lapTiengCam = nutLoa ? lap : { loi: 'không tìm thấy nút loa của khung xem' };
  }
  kq.soLatDu = nhatKyLat.slice(0, 900); // sổ lật ĐẦY ĐỦ của cả lượt (giờ `performance.now` tuyệt đối) — cú lật · bò · từ chối · đường lui
  /* DỪNG GIỮA LÚC CHUẨN BỊ (X3): dừng khi còn ~0,05 s tới mối nối — sau cú bấm phát sớm, trước hoán đổi. */
  {
    useStore.getState().setIsPlaying(false);
    useStore.getState().setCurrentTime(10 - 1.2);
    await ngu(1500);
    let daDung = false;
    const huy = useStore.subscribe((s2) => { if (!daDung && s2.isPlaying && s2.currentTime >= 10 - 0.06) { daDung = true; useStore.getState().setIsPlaying(false); } });
    const t0 = performance.now();
    useStore.getState().setIsPlaying(true);
    await cho(() => daDung, 4000, 5);
    huy();
    await ngu(500);
    const sb = document.querySelector<HTMLVideoElement>('video[data-video-role="standby"]');
    kq.dungGiuaChung = {
      daDung, dauDoc: Math.round(useStore.getState().currentTime * 1000) / 1000,
      khePhatCuaKheRoi: suKien.filter((e) => e.t >= t0 && e.vai === 'standby' && (e.ev === 'play' || e.ev === 'pause')).map((e) => `${Math.round(e.t - t0)}:${e.ev}`),
      kheRoiDangDung: sb ? sb.paused : null, kheRoiO: sb ? Math.round(sb.currentTime * 1000) / 1000 : null,
    };
    /* SEEK NHỎ NGAY SAU HOÁN ĐỔI: phát qua X3, 120 ms sau khi store vượt mốc thì seek +0,08 s. */
    useStore.getState().setCurrentTime(10 - 1.0);
    await ngu(1200);
    let tVuot = -1;
    const huy2 = useStore.subscribe((s2) => { if (tVuot < 0 && s2.currentTime >= 10) tVuot = performance.now(); });
    const demTruoc = so.ganCtActive;
    useStore.getState().setIsPlaying(true);
    await cho(() => tVuot > 0, 4000, 5);
    await ngu(120);
    const dich = useStore.getState().currentTime + 0.08;
    const ganTruoc = so.ganCtActive;
    useStore.getState().setCurrentTime(dich);
    await ngu(400);
    useStore.getState().setIsPlaying(false);
    huy2();
    const act = document.querySelector<HTMLVideoElement>('video[data-video-role="active"]');
    kq.seekNhoSauHoanDoi = { dich: Math.round(dich * 1000) / 1000, ganCtTrongHoanDoi: ganTruoc - demTruoc, ganCtChoCuSeek: so.ganCtActive - ganTruoc, theO: act ? Math.round(act.currentTime * 1000) / 1000 : null };
  }
  return kq;
}

/**
 * PHÁT DÀI VƯỢT VÒNG 20 s CỦA THẺ «GIỮ ĐƯỜNG TIẾNG» (19/09 tối, feedback PRO-NEXT: «một lượt phát đủ dài để vượt vòng
 * 20 giây»). Chạy sau `doMoiNoi` (nguồn A đã nạp): một clip A[0,28)@0, phát 24 s từ 0,5 s, lấy mẫu thẻ im lặng mỗi 250 ms.
 * Báo: số lần thẻ VÒNG (giây của nó tụt từ > 15 về < 5), thẻ có chạy SUỐT không, khung hình có liền không (khoảng khung
 * max, bỏ 700 ms đầu), sự kiện của thẻ im lặng; rồi DỪNG và kiểm không còn thẻ tiếng nào phát (mồ côi).
 * Đối chứng âm: cùng bước với `--giutieng=0` ⇒ `dangChay` phải false suốt (thước thấy được «không chạy»).
 */
async function doGiuTiengDai(): Promise<Record<string, unknown>> {
  const st = useStore.getState();
  const mauA = st.segments.find((g) => !(g as unknown as { sourceId?: string }).sourceId && !g.isSource) ?? st.segments[0];
  if (!mauA) return { loi: 'không có clip A để dựng' };
  const clipA = { ...mauA, id: 'GT1', startTime: 0, endTime: 28, timelineStart: 0, tag: 'GT1', isRetained: true, overlayIds: [], musicIds: [] } as unknown as VideoSegment;
  delete (clipA as unknown as { tocDo?: unknown }).tocDo;
  useStore.setState({ segments: [clipA], musicTracks: [], overlays: [] } as never);
  useStore.getState().setIsPlaying(false);
  useStore.getState().setCurrentTime(0.5);
  await ngu(1500);
  const truoc = docGiuTieng();
  const mau: { t: number; ct: number; chay: boolean; hinh: number; pcm: ReturnType<typeof sourceAudioDiagnostics> }[] = [];
  const t0 = performance.now();
  useStore.getState().setIsPlaying(true);
  const id = window.setInterval(() => {
    const g = docGiuTieng();
    const v = document.querySelector<HTMLVideoElement>('video[data-video-role="active"]');
    mau.push({ t: Math.round(performance.now() - t0), ct: Math.round(g.ct * 100) / 100, chay: g.dangChay, hinh: v ? v.currentTime : -1, pcm: sourceAudioDiagnostics() });
  }, 250);
  await ngu(24_000);
  window.clearInterval(id);
  useStore.getState().setIsPlaying(false);
  const t1 = performance.now();
  await ngu(600);
  const sau = docGiuTieng();
  let vong = 0;
  for (let i = 1; i < mau.length; i += 1) if (mau[i - 1].ct > 15 && mau[i].ct < 5) vong += 1;
  const hien = khung.filter((k) => k.t >= t0 + 700 && k.t <= t1 && k.moi && k.vai === 'active');
  let kMax = 0;
  for (let i = 1; i < hien.length; i += 1) kMax = Math.max(kMax, hien[i].t - hien[i - 1].t);
  const conPhat = [...document.querySelectorAll('audio, video')].filter((e) => !(e as HTMLMediaElement).paused).length;
  return {
    pcmSamples: mau, pcmAfterStop: sourceAudioDiagnostics(),
    bat: truoc.bat, dai: Math.round(truoc.dai * 10) / 10,
    truocKhiPhat: { chay: truoc.dangChay },
    vongLap: vong,
    chaySuot: mau.filter((m) => m.t > 400).every((m) => m.chay),
    soMau: mau.length,
    hinhTien: mau.length ? Math.round((mau[mau.length - 1].hinh - mau[0].hinh) * 10) / 10 : null,
    khungHinh: { so: hien.length, khoangMaxMs: Math.round(kMax) },
    suKienGiuTieng: suKien.filter((e) => e.vai === 'giutieng' && e.t >= t0 && e.t <= t1 + 600).map((e) => `${Math.round(e.t - t0)}:${e.ev}(${e.ct})`).slice(0, 30),
    sauKhiDung: { chay: sau.dangChay, theMediaConPhatTrongDom: conPhat },
    mauDau: mau.slice(0, 3), mauQuanhVong: mau.filter((m) => m.ct < 1 || m.ct > 19).slice(0, 8),
  };
}

/**
 * MÀN HÌNH CÓ ĐANG VẼ KHÔNG — cửa đầu của `--moinoi`: đếm nhịp rAF trong ~400 ms.
 *
 * Màn khoá ⇒ cửa sổ không được vẽ ⇒ WebKit tắt rAF và bóp `setTimeout` của trang, và số đo độ trễ trên
 * một máy mà bộ hợp thành đang ngủ KHÔNG PHẢI số người dựng thấy (18/09: hai lượt cùng giờ ghi
 * `kheRafMax = 0`, `ioreg` báo màn khoá). Kết quả vào biên nhận để người đọc biết lượt ấy so được không.
 */
async function doVeMan(): Promise<{ tick: number; ms: number; ve: boolean }> {
  let tick = 0;
  let dung = false;
  const lap = () => { if (dung) return; tick += 1; requestAnimationFrame(lap); };
  requestAnimationFrame(lap);
  const t = performance.now();
  await ngu(400);
  dung = true;
  const ms = Math.round(performance.now() - t);
  // ≥ 5 nhịp trong quãng ấy = đang vẽ thật (60 Hz cho ~24). Quãng đo bị kéo dài (đồng hồ bị bóp)
  // mà vẫn không đủ nhịp thì càng chắc.
  return { tick, ms, ve: tick >= 5 };
}

/* ═══════════════════════════════════════════════════════════════════════════════════════════
 * BỘ BỌC CHI TIẾT — ai chặn luồng chính ĐÚNG lượt lật vai (`--moinoi`: `chamQuanhMoc`, `doiVaiQuanhMoc`)
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 * Ghi mọi lệnh media ≥ 2 ms theo thẻ (play/pause/load, đọc/ghi thuộc tính), mọi callback ≥ 4 ms (rAF · rVFC ·
 * timer · listener — nhãn là mã nguồn rút gọn, vì tên hàm đã bị minify), `texImage2D`/`drawImage`, và lúc
 * `data-video-role` đổi. Bọc TRƯỚC `createRoot` để listener gốc của React cũng đi qua đồng hồ. Không một dòng
 * nào của mã app bị sửa để đo: mọi thứ bọc từ ngoài prototype, như phần còn lại của file này.
 * ═════════════════════════════════════════════════════════════════════════════════════════ */
const NGUONG_GOI_MS = 2;
const NGUONG_CB_MS = 4;
interface Cham { t: number; ms: number; loai: string; vai: string }
/** Mọi lệnh/callback chậm hơn ngưỡng — `t` = lúc BẮT ĐẦU (performance.now). */
const cham: Cham[] = [];
const doanMa = new Map<string, string>();
/** Mỗi lần `data-video-role` đổi (MutationObserver ⇒ `t` là lúc microtask sau lượt commit). */
const doiVai: { t: number; el: number; vai: string }[] = [];
const nhanCb = new WeakMap<object, string>();
let chiTietDaBoc = false;
const r1 = (x: number) => Math.round(x * 10) / 10;

function vaiCua(el: unknown): string {
  if (el instanceof HTMLVideoElement) return `${el.dataset.videoRole ?? (el.isConnected ? '?' : 'roi')}#${idThe(el)}`;
  if (el instanceof HTMLMediaElement) return `${el.dataset.vaiTieng === 'giu-tieng' ? 'giutieng' : 'audio'}#${idThe(el)}`;
  if (el === window) return 'window';
  if (el === document) return 'document';
  if (el instanceof Element) return el.tagName.toLowerCase();
  return el ? (el as object).constructor?.name ?? '?' : '?';
}
/** Nhãn của một callback: mã nguồn đã rút gọn là thứ DUY NHẤT phân biệt được (tên hàm bị minify) —
 *  chỉ tính khi callback đã VƯỢT ngưỡng, nên không tốn gì ở đường thường. */
function nhanCuaCb(cb: unknown): string {
  if (typeof cb !== 'function' && (typeof cb !== 'object' || cb === null)) return '?';
  const co = nhanCb.get(cb as object);
  if (co) return co;
  const s = String(typeof cb === 'function' ? cb : (cb as { handleEvent?: unknown }).handleEvent ?? cb).replace(/\s+/g, ' ').slice(0, 220);
  let id = doanMa.get(s);
  if (!id) { id = `f${doanMa.size + 1}`; doanMa.set(s, id); }
  nhanCb.set(cb as object, id);
  return id;
}
function ghiCham(t: number, loai: string, vai: () => string, nguong: number): void {
  const ms = performance.now() - t;
  if (ms >= nguong && cham.length < 30000) cham.push({ t, ms: r1(ms), loai, vai: vai() });
}

function bocChiTiet(): void {
  if (chiTietDaBoc) return;
  chiTietDaBoc = true;
  const P = HTMLMediaElement.prototype as unknown as Record<string, (...a: unknown[]) => unknown>;
  for (const ten of ['play', 'pause', 'load']) {
    const goc = P[ten];
    P[ten] = function (this: HTMLMediaElement, ...a: unknown[]) {
      // `~p` = thẻ ĐANG DỪNG lúc bị gọi, `~r` = thẻ ĐANG CHẠY (play() lên thẻ đang chạy là một lệnh thừa về ngữ nghĩa).
      const trangThai = this.paused ? '~p' : '~r';
      const t = performance.now();
      try { return goc.apply(this, a); } finally { ghiCham(t, ten, () => `${vaiCua(this)}${trangThai}`, NGUONG_GOI_MS); }
    };
  }
  /* LÚC ĐỔI VAI (lượt commit hoán đổi khe) — `data-video-role` đổi trên thẻ nào, khi nào. Mốc này tách «khung
     mới chưa tới» khỏi «React chưa đổi vai». */
  new MutationObserver((ds) => {
    const t = performance.now();
    for (const d of ds) {
      const el = d.target;
      if (el instanceof HTMLVideoElement && doiVai.length < 4000) doiVai.push({ t, el: idThe(el), vai: el.dataset.videoRole ?? '?' });
    }
  }).observe(document, { subtree: true, attributes: true, attributeFilter: ['data-video-role'] });
  for (const ten of ['currentTime', 'muted', 'volume', 'playbackRate', 'preservesPitch']) {
    const mt = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, ten);
    if (!mt?.set || !mt.get) continue;
    Object.defineProperty(HTMLMediaElement.prototype, ten, {
      configurable: true,
      get(this: HTMLMediaElement) {
        const t = performance.now();
        try { return mt.get!.call(this); } finally { ghiCham(t, `get.${ten}`, () => vaiCua(this), NGUONG_GOI_MS); }
      },
      set(this: HTMLMediaElement, v: unknown) {
        const t = performance.now();
        try { mt.set!.call(this, v); } finally { ghiCham(t, `set.${ten}`, () => vaiCua(this), NGUONG_GOI_MS); }
      },
    });
  }
  for (const ten of ['readyState', 'paused', 'seeking', 'ended', 'networkState']) {
    const mt = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, ten);
    if (!mt?.get) continue;
    Object.defineProperty(HTMLMediaElement.prototype, ten, {
      configurable: true,
      get(this: HTMLMediaElement) {
        const t = performance.now();
        try { return mt.get!.call(this); } finally { ghiCham(t, `get.${ten}`, () => vaiCua(this), NGUONG_GOI_MS); }
      },
    });
  }
  const gl = WebGL2RenderingContext.prototype as unknown as Record<string, (...a: unknown[]) => unknown>;
  const gocTex = gl.texImage2D;
  gl.texImage2D = function (this: WebGL2RenderingContext, ...a: unknown[]) {
    const t = performance.now();
    try { return gocTex.apply(this, a); } finally { const n = a[a.length - 1]; ghiCham(t, 'gl.texImage2D', () => (n instanceof HTMLVideoElement ? vaiCua(n) : 'khac'), NGUONG_GOI_MS); }
  };
  const c2 = CanvasRenderingContext2D.prototype as unknown as Record<string, (...a: unknown[]) => unknown>;
  const gocDraw = c2.drawImage;
  c2.drawImage = function (this: CanvasRenderingContext2D, ...a: unknown[]) {
    const t = performance.now();
    try { return gocDraw.apply(this, a); } finally { ghiCham(t, 'drawImage', () => vaiCua(a[0]), NGUONG_GOI_MS); }
  };

  const gocRaf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = ((cb: FrameRequestCallback) => gocRaf((ts) => {
    const t = performance.now();
    try { cb(ts); } finally { ghiCham(t, 'raf', () => nhanCuaCb(cb), NGUONG_CB_MS); }
  })) as typeof window.requestAnimationFrame;
  const V = HTMLVideoElement.prototype as unknown as { requestVideoFrameCallback?: (cb: (n: number, m: unknown) => void) => number };
  const gocRv = V.requestVideoFrameCallback;
  if (typeof gocRv === 'function') {
    V.requestVideoFrameCallback = function (this: HTMLVideoElement, cb: (n: number, m: unknown) => void) {
      return gocRv.call(this, (n: number, m: unknown) => {
        const t = performance.now();
        try { cb(n, m); } finally { ghiCham(t, 'rvfc', () => `${vaiCua(this)}:${nhanCuaCb(cb)}`, NGUONG_CB_MS); }
      });
    };
  }
  const gocST = window.setTimeout.bind(window);
  window.setTimeout = ((cb: TimerHandler, ms?: number, ...a: unknown[]) => (typeof cb === 'function'
    ? gocST((...b: unknown[]) => {
      const t = performance.now();
      try { (cb as (...x: unknown[]) => void)(...b); } finally { ghiCham(t, 'timeout', () => nhanCuaCb(cb), NGUONG_CB_MS); }
    }, ms, ...a)
    : gocST(cb, ms, ...a))) as typeof window.setTimeout;
  const gocSI2 = window.setInterval.bind(window);
  window.setInterval = ((cb: TimerHandler, ms?: number, ...a: unknown[]) => (typeof cb === 'function'
    ? gocSI2((...b: unknown[]) => {
      const t = performance.now();
      try { (cb as (...x: unknown[]) => void)(...b); } finally { ghiCham(t, 'interval', () => nhanCuaCb(cb), NGUONG_CB_MS); }
    }, ms, ...a)
    : gocSI2(cb, ms, ...a))) as typeof window.setInterval;
  /* LISTENER: bọc lúc ĐĂNG KÝ (trước `createRoot` ⇒ gồm cả listener gốc của React và listener media
     không-uỷ-quyền React gắn thẳng lên <video>/<audio>). Bảng listener→bản bọc theo (loại, capture) để
     `removeEventListener` gỡ đúng thứ đã gắn. */
  const ET = EventTarget.prototype;
  const gocAdd = ET.addEventListener;
  const gocRem = ET.removeEventListener;
  const bang = new WeakMap<object, Map<string, EventListener>>();
  const khoa = (type: string, opt: unknown) => `${type}|${typeof opt === 'boolean' ? opt : Boolean((opt as AddEventListenerOptions | undefined)?.capture)}`;
  ET.addEventListener = function (this: EventTarget, type: string, listener: EventListenerOrEventListenerObject | null, opt?: boolean | AddEventListenerOptions) {
    if (!listener) return gocAdd.call(this, type, listener, opt);
    let m = bang.get(listener);
    if (!m) { m = new Map(); bang.set(listener, m); }
    const k = khoa(type, opt);
    let w = m.get(k);
    if (!w) {
      w = function (this: unknown, ev: Event) {
        const t = performance.now();
        try {
          return typeof listener === 'function' ? listener.call(this, ev) : listener.handleEvent(ev);
        } finally { ghiCham(t, `ev.${type}`, () => `${vaiCua(ev.currentTarget)}:${nhanCuaCb(listener)}`, NGUONG_CB_MS); }
      };
      m.set(k, w);
    }
    return gocAdd.call(this, type, w, opt);
  };
  ET.removeEventListener = function (this: EventTarget, type: string, listener: EventListenerOrEventListenerObject | null, opt?: boolean | EventListenerOptions) {
    const w = listener ? bang.get(listener)?.get(khoa(type, opt)) : undefined;
    return gocRem.call(this, type, w ?? listener, opt);
  };
}

/** Đồng hồ cộng dồn cho vài lối tốn thời gian ĐỒNG BỘ hay gặp khi mount lại workspace (17/09:
 *  quay lại Cut mất ~1 s trước khi thẻ video xuất hiện, chưa rõ ai). Bọc một lần, mỗi lượt đo
 *  lấy hiệu số. Mục có `#` là số lần gọi. */
const tg: Record<string, number> = {};
/** Nhật ký lời gọi media CÓ MỐC (24/09): cú nào chen giữa lúc thẻ ra dừng và thẻ vào `play()` ở khe mối nối — bảng
 *  cộng dồn `tg` chỉ cho tổng. Giữ 4 000 mục cuối; `doPhat` cắt đúng cửa sổ quanh khe dài nhất. */
const nhatKyMedia: { t: number; api: string; el: number; v: string; ms: number }[] = [];
const ghiMedia = (t: number, api: string, el: HTMLMediaElement, v: unknown) => {
  nhatKyMedia.push({ t, api, el: idThe(el), v: String(v), ms: Math.round((performance.now() - t) * 10) / 10 });
  if (nhatKyMedia.length > 4000) nhatKyMedia.splice(0, 1000);
};
const texCham: { luc: number; ms: number; video: boolean; w: number; h: number }[] = [];

/* ── ĐỒNG HỒ ĐẦU RA WEBAUDIO (P01/E1, 25/09) ─────────────────────────────────────────────────────────────────────────
   Giả thuyết dẫn đầu của cú khựng ~95 ms ở E1: lần dựng/`resume()` ĐẦU của ngữ cảnh PCM rơi đúng mối nối, lúc WebKit khởi
   phát thẻ vào. Bộ bọc 24/09 bọc mọi lời gọi media trừ chính cái constructor ấy. Nay mỗi lời gọi WebAudio có mốc + ms
   đồng bộ, `resume()`/`decodeAudioData` có thêm mốc LỜI HỨA xong, và mỗi ngữ cảnh ghi `statechange` — để biên nhận nói
   được cú khựng có TRÙNG lúc dựng/khởi đầu ra hay không. Mốc tuyệt đối (`performance.now()`); `doPhat` cắt cửa sổ của nó. */
const nhatKyAudio: { t: number; api: string; ms: number; v?: string }[] = [];
const ghiAudio = (t: number, api: string, v?: string): void => {
  const ms = Math.round((performance.now() - t) * 10) / 10;
  nhatKyAudio.push({ t, api, ms, ...(v !== undefined ? { v } : {}) });
  tg[`audio.${api}`] = (tg[`audio.${api}`] ?? 0) + ms;
  tg[`audio.${api}#`] = (tg[`audio.${api}#`] ?? 0) + 1;
  if (nhatKyAudio.length > 2000) nhatKyAudio.splice(0, 500);
};
let audioDaBoc = false;
/** Bọc MỘT lần, TRƯỚC `createRoot` (chưa ngữ cảnh nào kịp dựng) — `bocThoiGian` cũng gọi, vô hại. */
function bocAudio(): void {
  if (audioDaBoc) return;
  audioDaBoc = true;
  /** Chủ THẬT của phương thức trên chuỗi prototype (`resume` ở BaseAudioContext, `suspend`/`close` ở AudioContext). */
  const chuCua = (p: object | null, ten: string): Record<string, unknown> | null => {
    for (let o = p; o; o = Object.getPrototypeOf(o)) if (Object.prototype.hasOwnProperty.call(o, ten)) return o as Record<string, unknown>;
    return null;
  };
  const bocHua = (p: object | null, ten: string, nhan: string) => {
    const chu = chuCua(p, ten);
    const goc = chu?.[ten];
    if (!chu || typeof goc !== 'function') return;
    chu[ten] = function (this: BaseAudioContext, ...a: unknown[]) {
      const t = performance.now();
      const kq = (goc as (...x: unknown[]) => unknown).apply(this, a);
      ghiAudio(t, nhan, this.state);
      if (kq instanceof Promise) void kq.then(() => ghiAudio(performance.now(), `${nhan}.xong`, this.state), () => ghiAudio(performance.now(), `${nhan}.loi`, this.state));
      return kq;
    };
  };
  const Goc = window.AudioContext;
  if (typeof Goc === 'function') {
    class AudioContextDo extends Goc {
      constructor(...a: ConstructorParameters<typeof AudioContext>) {
        const t = performance.now();
        super(...a);
        ghiAudio(t, 'new', this.state);
        this.addEventListener('statechange', () => ghiAudio(performance.now(), 'statechange', this.state));
      }
    }
    window.AudioContext = AudioContextDo;
    bocHua(Goc.prototype, 'resume', 'resume');
    bocHua(Goc.prototype, 'suspend', 'suspend');
    bocHua(Goc.prototype, 'close', 'close');
  }
  const GocOff = window.OfflineAudioContext;
  if (typeof GocOff === 'function') {
    // Hai chữ ký (options | kênh, độ dài, tần số) — chuyển nguyên đối số, không chọn chữ ký nào.
    const CoTheDung = GocOff as unknown as new (...a: unknown[]) => OfflineAudioContext;
    class OfflineAudioContextDo extends CoTheDung {
      constructor(...a: unknown[]) {
        const t = performance.now();
        super(...a);
        ghiAudio(t, 'offline.new');
      }
    }
    window.OfflineAudioContext = OfflineAudioContextDo as unknown as typeof OfflineAudioContext;
    bocHua(GocOff.prototype, 'decodeAudioData', 'decode');
  }
  const nguon = (window as unknown as { AudioScheduledSourceNode?: { prototype: object } }).AudioScheduledSourceNode?.prototype
    ?? window.AudioBufferSourceNode?.prototype ?? null;
  const chuStart = chuCua(nguon, 'start');
  const gocStart = chuStart?.start;
  if (chuStart && typeof gocStart === 'function') {
    chuStart.start = function (this: AudioScheduledSourceNode, ...a: unknown[]) {
      const t = performance.now();
      try { return (gocStart as (...x: unknown[]) => unknown).apply(this, a); } finally { ghiAudio(t, 'node.start', a.map((x) => (typeof x === 'number' ? x.toFixed(3) : String(x))).join(',')); }
    };
  }
}

let tgDaBoc = false;
function bocThoiGian(): () => Record<string, number> {
  bocAudio();
  if (!tgDaBoc) {
    tgDaBoc = true;
    const boc = (obj: any, ten: string, nhan: string) => {
      const goc = obj[ten];
      if (typeof goc !== 'function') return;
      obj[ten] = function (this: unknown, ...a: unknown[]) {
        const t = performance.now();
        try { return goc.apply(this, a); } finally {
          tg[nhan] = (tg[nhan] ?? 0) + (performance.now() - t);
          tg[`${nhan}#`] = (tg[`${nhan}#`] ?? 0) + 1;
        }
      };
    };
    boc(JSON, 'stringify', 'jsonStringify'); boc(JSON, 'parse', 'jsonParse');
    boc(Storage.prototype, 'setItem', 'lsSet'); boc(Storage.prototype, 'getItem', 'lsGet');
    const c2 = CanvasRenderingContext2D.prototype as any;
    boc(c2, 'drawImage', 'drawImage'); boc(c2, 'getImageData', 'getImageData'); boc(c2, 'putImageData', 'putImageData');
    boc(HTMLCanvasElement.prototype, 'toDataURL', 'toDataURL'); boc(HTMLCanvasElement.prototype, 'getContext', 'getContext');
    boc(window, 'createImageBitmap', 'createImageBitmap');
    const gl = WebGL2RenderingContext.prototype as any;
    // từng cú texImage2D CHẬM (> 20 ms): lúc nào, bao lâu, nguồn là video hay không — tìm cú 1 s
    const gocTex = gl.texImage2D;
    gl.texImage2D = function (this: WebGL2RenderingContext, ...a: unknown[]) {
      const t = performance.now();
      try { return gocTex.apply(this, a); } finally {
        const ms = performance.now() - t;
        if (ms > 20) texCham.push({ luc: Math.round(t), ms: Math.round(ms), video: a[a.length - 1] instanceof HTMLVideoElement, w: (this.canvas as HTMLCanvasElement).width, h: (this.canvas as HTMLCanvasElement).height });
      }
    };
    for (const ten of ['compileShader', 'linkProgram', 'getProgramParameter', 'getShaderParameter', 'getShaderInfoLog', 'readPixels', 'finish', 'getError', 'texImage2D', 'texImage3D', 'useProgram', 'drawArrays', 'clear']) boc(gl, ten, `gl.${ten}`);
    // SETTER của thẻ media (17/09, R1): cú nghẽn 150–290 ms đúng mốc hoán đổi là của lệnh nào?
    for (const ten of ['muted', 'playbackRate', 'preservesPitch', 'volume']) {
      const mt = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, ten);
      if (!mt?.set) continue;
      Object.defineProperty(HTMLMediaElement.prototype, ten, {
        configurable: true, get: mt.get,
        set(this: HTMLMediaElement, v: unknown) {
          const t = performance.now();
          try { mt.set!.call(this, v); } finally {
            ghiMedia(t, `set.${ten}`, this, v);
            const ms = performance.now() - t;
            tg[`set.${ten}`] = (tg[`set.${ten}`] ?? 0) + ms;
            tg[`set.${ten}#`] = (tg[`set.${ten}#`] ?? 0) + 1;
            if (ms > 20) tg[`set.${ten}.max`] = Math.max(tg[`set.${ten}.max`] ?? 0, ms);
          }
        },
      });
    }
    boc(HTMLMediaElement.prototype, 'load', 'media.load');
    boc(HTMLMediaElement.prototype, 'play', 'media.play');
    boc(HTMLMediaElement.prototype, 'pause', 'media.pause');
    for (const ten of ['play', 'pause'] as const) {
      const goc = HTMLMediaElement.prototype[ten];
      (HTMLMediaElement.prototype as any)[ten] = function (this: HTMLMediaElement, ...a: unknown[]) {
        const t = performance.now();
        try { return (goc as any).apply(this, a); } finally { ghiMedia(t, ten, this, this.currentTime.toFixed(3)); }
      };
    }
    const ct = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'currentTime');
    if (ct?.set) {
      Object.defineProperty(HTMLMediaElement.prototype, 'currentTime', {
        configurable: true, get: ct.get,
        set(this: HTMLMediaElement, v: number) { const t = performance.now(); try { ct.set!.call(this, v); } finally { ghiMedia(t, 'set.currentTime', this, v); } },
      });
    }
  }
  const goc = { ...tg };
  return () => {
    const r: Record<string, number> = {};
    for (const k of Object.keys(tg)) { const d = tg[k] - (goc[k] ?? 0); if (d) r[k] = Math.round(d * 10) / 10; }
    return r;
  };
}

async function doQuayLai(dauDoc: number) {
  useStore.getState().setCurrentTime(dauDoc);
  await ngu(600);
  moiBuoc();
  useHostStore.getState().setWorkspace('retouch');
  await ngu(1200);
  const daoTruoc = { ctxLost: so.ctxLost };
  const t1 = performance.now();
  const dungKhe = batDoKhe();
  const dungTg = bocThoiGian();
  const dauTexCham = texCham.length;
  useHostStore.getState().setWorkspace('cut');
  const tMount = (await cho(() => document.querySelector('[data-lop-phu-ve]') !== null, 10000, 10)) ? performance.now() - t1 : null;
  const tMeta = (await cho(() => (document.querySelector<HTMLVideoElement>('video[data-video-role="active"]')?.readyState ?? 0) >= 2, 10000, 10)) ? performance.now() - t1 : null;
  const tKhung = (await cho(() => khung.some((k) => k.t >= t1 && k.vai === 'active'), 10000, 10)) ? performance.now() - t1 : null;
  const tBroll = (await cho(() => so.drawVideo + so.drawCanvas > 0, 6000, 10)) ? performance.now() - t1 : null;
  await ngu(500);
  return { dauDoc, tMountMs: tMount && Math.round(tMount), tMetaMs: tMeta && Math.round(tMeta), tKhungDauMs: tKhung && Math.round(tKhung), tBrollMs: tBroll && Math.round(tBroll), ctxWebgl2Moi: so.ctxWebgl2, ctxLostTrongLuot: so.ctxLost - daoTruoc.ctxLost, khe: dungKhe(), tg: dungTg(), texCham: texCham.slice(dauTexCham).map((x) => ({ ...x, luc: Math.round(x.luc - t1) })) };
}

/**
 * XUẤT DẢI TIẾNG + SÓNG NATIVE (`--audioproof`): một dải 2 s đặt ở giây 1 của file `nguon` → `run_cut` ghi WAV 3 s
 * (1 s im đầu) → `probe_source` → `extract_waveform`. Đạt khi file có byte, dài 3 s, sóng 1 000 ô/giây, 950 ô đầu
 * im tuyệt đối và phần sau có tiếng. File nằm trong sân tiếng và bị xoá kể cả khi hỏng. Hỏng ⇒ trả `loi`, KHÔNG
 * ném: phép này đứng riêng, không được đánh đỏ lượt đo mối nối chạy trước nó.
 */
async function chungMinhTiengNative(core: Awaited<ReturnType<typeof tauriCore>>, nguon: string): Promise<Record<string, unknown>> {
  const { planAudioTracks, audioTracksArgs } = await import('../services/audioTracksExport');
  const stage = await core.invoke<string>('stage_tieng_dir');
  const output = `${stage}/native-audio-proof-${Date.now()}.wav`;
  try {
    const plan = planAudioTracks([{ id: 'proof', title: 'Native audio proof', sourcePath: nguon,
      startTime: 1, duration: 2, volume: 1, isMuted: false, sourceOffsetSec: 0 } as MusicTrack]);
    const bytes = await core.invoke<number>('run_cut', { taskId: 'native-audio-proof', args: audioTracksArgs(plan, output) });
    const probe = JSON.parse(await core.invoke<string>('probe_source', { path: output }));
    const peaks = await core.invoke<{ min: number[]; max: number[]; hz: number }>('extract_waveform', { path: output, taskId: 'native-waveform-proof' });
    const silentPrefix = Math.max(...peaks.min.slice(0, 950).map(Math.abs), ...peaks.max.slice(0, 950).map(Math.abs));
    const activePeak = Math.max(...peaks.max.slice(1100));
    const dat = bytes > 44 && Math.abs(Number(probe.format?.duration) - 3) < 0.01 && peaks.hz === 1000 && silentPrefix < 0.00001 && activePeak > 0.01;
    return { dat, bytes, duration: Number(probe.format?.duration), audio: probe.streams?.[0], bins: peaks.min.length, hz: peaks.hz, silentPrefix, activePeak };
  } catch (e) {
    return { dat: false, loi: e instanceof Error ? e.message : String(e) };
  } finally {
    await core.invoke('discard_staged_tieng', { path: output }).catch(() => {});
  }
}

export async function chayDoHieuSuat(): Promise<void> {
  const core = await tauriCore();
  const nop = async (kq: unknown): Promise<void> => {
    try { await core.invoke('tu_kiem_ket_qua', { json: JSON.stringify(kq) }); } catch (e) { console.error('[hieusuat] không nộp được', e); }
  };
  const t0 = performance.now();
  const buoc: Record<string, unknown> = {};
  const loiCuaSo: string[] = [];
  try {
    const cauHinh = await core.invoke<{ fixtures: unknown }>('tu_kiem_cau_hinh');
    const fx = (Array.isArray(cauHinh.fixtures) ? (cauHinh.fixtures as NhanhDo[]) : [])[0];
    urlNhipTim = fx?.nhipTim ?? '';
    nhip('bat-dau');
    if (!fx?.duAn && !fx?.r1) throw new Error('SKY_SELFTEST_FIXTURE cần `duAn` hay `r1`');
    window.addEventListener('error', (e) => loiCuaSo.push(`error: ${e.message}`));
    window.addEventListener('unhandledrejection', (e) => loiCuaSo.push(`rejection: ${String((e as PromiseRejectionEvent).reason)}`));

    bocAudio(); // TRƯỚC `createRoot` và trước mọi `setSourceAudioEnabled` — không ngữ cảnh nào lọt khỏi sổ
    if (typeof fx.pcmAudio === 'boolean') setSourceAudioEnabled(fx.pcmAudio);
    if (typeof fx.giuTieng === 'boolean') datGiuTieng(fx.giuTieng);
    if (typeof fx.khoiDong === 'boolean') datKhoiDongBo(fx.khoiDong);
    if (fx.doXacNhan === 0 || fx.doXacNhan === 1 || fx.doXacNhan === 2) datCheDoXacNhanDo(fx.doXacNhan);
    if (typeof fx.caoDoBo === 'boolean') datCaoDoBo(fx.caoDoBo);
    capThuocDo();
    // Bộ bọc chi tiết TRƯỚC `createRoot` — để listener gốc của React cũng đi qua đồng hồ (xem `bocChiTiet`).
    if (fx.r1) bocChiTiet();
    theoDoiKhungActive();
    theoDoiSuKienMedia(fx.r1 ? ['loadstart', 'loadeddata', 'ended', 'volumechange', 'ratechange'] : []);
    const host = document.getElementById('root') ?? document.body.appendChild(document.createElement('div'));
    await danhThucCuaSo();
    initUiScale();
    createRoot(host).render(React.createElement(React.StrictMode, null, React.createElement(App)));
    buoc.mount = await cho(() => host.querySelectorAll('*').length >= 50, 20_000);
    await cho(() => document.documentElement.clientWidth > 0, 20_000);
    await ngu(800);
    useHostStore.getState().setWorkspace('cut');
    await cho(() => useHostStore.getState().workspace === 'cut', 5_000);
    // Cửa sổ 1 728×1 080 (điểm) — gần cỡ Boss dùng trên màn 3 456×2 234; 1 440×868 mặc định cho
    // khung xem 97×174 px, không đại diện cho cái mắt Boss nhìn.
    try { await core.invoke('tu_kiem_dat_co_cua_so', { rong: 1728, cao: 1080 }); } catch { /* không có quyền thì đo ở cỡ mặc định */ }
    await ngu(1_000);

    if (fx.r1) {
      nhip('R1');
      buoc.R1 = { ...(await doMoiNoi(fx.r1)), pcmAudio: sourceAudioDiagnostics(), doXacNhan: fx.doXacNhan ?? null, khoiDong: fx.khoiDong ?? null, caoDoBo: fx.caoDoBo ?? null };
      if (fx.giuTiengDai) {
        nhip('GIUTIENGDAI');
        buoc.giuTiengDai = await doGiuTiengDai();
      }
      if (fx.audioProof) {
        nhip('AUDIOPROOF');
        buoc.audioArtifacts = await chungMinhTiengNative(core, fx.r1.a);
      }
      buoc.loiCuaSo = loiCuaSo;
      nhip('nop');
      await nop({ buoc, giay: Math.round((performance.now() - t0) / 100) / 10, moiTruong: { url: location.href, win: [window.innerWidth, window.innerHeight], dpr: window.devicePixelRatio } });
      return;
    }

    /* ── NẠP PROJECT THẬT — đúng đường «Mở dự án» (parse + apply) ─────────────────────────── */
    const tNap = performance.now();
    const doc = parseProjectDocument(fx.duAn);
    const ketQuaNap = await applyProjectDocument(doc, { treatOutputDirAsProposal: true });
    const coNguon = await cho(() => useStore.getState().sources.length >= doc.sources.length && (document.querySelector<HTMLVideoElement>('video[data-video-role="active"]')?.readyState ?? 0) >= 2, 30_000, 100);
    buoc.nap = { ketQuaNap, coNguon, ms: Math.round(performance.now() - tNap), nguon: useStore.getState().sources.length, clip: useStore.getState().segments.length, lop: useStore.getState().overlays.length };
    if (!coNguon) throw new Error(`project không nạp xong sau 30 s (${ketQuaNap})`);
    await ngu(1500);
    if (typeof fx.giuMoAt === 'number') {
      useStore.getState().setCurrentTime(fx.giuMoAt);
      await new Promise<never>(() => { /* giữ mở cho tới khi bị đóng */ });
    }
    const st = useStore.getState();
    const dauDocTong = st.segments.reduce((s, g) => Math.max(s, g.timelineStart + exactTimelineDuration(g)), 0);
    const el = document.querySelector<HTMLVideoElement>('video[data-video-role="active"]');
    buoc.moiTruong = {
      dpr: window.devicePixelRatio, win: [window.innerWidth, window.innerHeight],
      video: el ? [el.videoWidth, el.videoHeight] : null,
      canvas: [...document.querySelectorAll('canvas')].map((c) => ({ w: c.width, h: c.height, css: [c.clientWidth, c.clientHeight], lopPhu: c.hasAttribute('data-lop-phu-ve') })),
      dauDocTong: Math.round(dauDocTong * 10) / 10,
      lop: st.overlays.map((o) => ({ id: o.id, type: o.type, start: Math.round(o.startTime * 10) / 10, dur: o.duration, lut: o.lutId ?? null })),
      moiNoi: st.segments.map((g) => Math.round(g.timelineStart * 10) / 10),
      rvfc: typeof (el as any)?.requestVideoFrameCallback === 'function',
    };
    const lopB = st.overlays.find((o) => o.type === 'video');
    const tamB = lopB ? lopB.startTime + 1 : 10;
    // Mối nối nguồn gần B-roll nhất SAU điểm đầu B-roll (ca Boss: B-roll vắt qua mối nối).
    const moiNoi = st.segments.map((g) => g.timelineStart).filter((t) => t > tamB).sort((a, b) => a - b)[0] ?? tamB + 5;

    /* ── A · ĐỐI CHỨNG: tua trong clip đầu, không lớp nào ──────────────────────────────────── */
    nhip('A_tuaDoiChung');
    buoc.A_tuaDoiChung = await doTua(20, 26, 2);
    /* ── B · tua TRONG B-roll, cùng nguồn ────────────────────────────────────────────────────── */
    nhip('B_tuaBroll');
    buoc.B_tuaBroll = await doTua(Math.max(0, moiNoi - 7), moiNoi - 1, 2);
    /* ── C · tua VẮT QUA mối nối nguồn, có B-roll ────────────────────────────────────────────── */
    nhip('C_tuaMoiNoi');
    buoc.C_tuaMoiNoi = await doTua(moiNoi - 3, moiNoi + 3, 2);
    /* ── E1 · phát 8 s qua mối nối nguồn với B-roll ──────────────────────────────────────────── */
    nhip('E1_phat');
    buoc.E1_phat = await doPhat(moiNoi - 4, 8);

    /* ── LỚP HIỆU CHỈNH vắt qua nhiều clip (màu + LUT) — ca P1 của brief ─────────────────────── */
    const adj: OverlayItem = {
      id: 'hs-adj', type: 'adjust', text: 'adj', startTime: Math.max(0, moiNoi - 15), duration: 30, positionX: 50, positionY: 50, opacity: 1,
      trackId: TRACK_LOP_PHU, mau: { phoiSang: 30, tuongPhan: 10 } as never, lutId: lopB?.lutId ?? 'film-luts/negative_new/kodak_portra_400', lutCuong: 0.8,
    } as OverlayItem;
    useStore.getState().addOverlay(adj);
    for (const g of useStore.getState().segments) {
      const dai = exactTimelineDuration(g);
      if (g.timelineStart < adj.startTime + adj.duration && g.timelineStart + dai > adj.startTime) useStore.getState().attachOverlayToSegment(g.id, 'hs-adj');
    }
    await ngu(1500);
    buoc.lopSauKhiThem = { canvas: document.querySelectorAll('canvas').length, lopHieuChinh: useStore.getState().overlays.filter((o) => o.type === 'adjust').length };
    nhip('B2_tuaBrollCoLop');
    buoc.B2_tuaBrollCoLop = await doTua(Math.max(0, moiNoi - 7), moiNoi - 1, 2);
    nhip('C2_tuaMoiNoiCoLop');
    buoc.C2_tuaMoiNoiCoLop = await doTua(moiNoi - 3, moiNoi + 3, 2);
    nhip('E2_phatCoLop');
    buoc.E2_phatCoLop = await doPhat(moiNoi - 4, 8);
    /* ── D · kéo NÚM của lớp hiệu chỉnh 2 s ở 120 Hz khi dừng ──────────────────────────────── */
    {
      useStore.getState().setCurrentTime(moiNoi - 2);
      await ngu(800);
      moiBuoc();
      const dungKhe = batDoKhe();
      const tA = performance.now();
      for (let k = 0; k < 240; k += 1) {
        useStore.getState().updateOverlay('hs-adj', { mau: { phoiSang: Math.round(30 + 40 * Math.sin(k / 20)), tuongPhan: 10 } as never });
        await ngu(8);
      }
      const tB = performance.now();
      buoc.D_keoNumLop = { giay: Math.round(tB - tA) / 1000, ...dungKhe(), dem: chupSo(), khungTrinh: khung.filter((k) => k.t >= tA && k.t <= tB && k.vai === 'active').length };
    }

    /* ── F · quay lại workspace ×3, đầu đọc đứng trong B-roll ─────────────────────────────── */
    const quayLai = [];
    for (let i = 0; i < 3; i += 1) { nhip(`F_quayLai #${i + 1}`); quayLai.push(await doQuayLai(moiNoi - 1)); }
    buoc.F_quayLai = quayLai;
    /* ── H · phát qua mối nối CÓ NHẠC NỀN vắt qua (17/09 đêm) ─────────────────────────────────────────────────
       Dự án mẫu của Boss không có dải nhạc nào vắt qua một mối nối nguồn, nên E1/E2 KHÔNG nói gì về tiếng. Mà luật
       của bed (`timelineNhay`: đồng hồ hình nhảy > 0,2 s giữa hai nhịp rAF ⇒ pause + seek lại, ~0,3 s câm) đọc
       thẳng đồng hồ của thẻ đang xem: mọi cú nghẽn luồng chính > 200 ms trong lúc hình vẫn chạy (cú `play()` của
       khe rỗi, tháo decoder 4K) là một cú «nhảy» giả. Đo trên `check:cut:phat:app` với file nhỏ: 1.7 lệch 0,34 s,
       1.8/1.9 lệch 0,45–0,62 s. Bước này đo đúng chuyện ấy trên nguồn 4K thật: đếm số lần bed BỊ NGẮT (pause /
       seeking sau giây đầu) và lệch bed ↔ thước lớn nhất. Runner khai file nhạc qua `nhac`; không khai thì bỏ bước. */
    if (fx.nhac) {
     const tienDo: string[] = [];
     buoc.H_tienDo = tienDo; // lượt đầu (17/09 23:39) treo cả trang 600 s ở bước này mà không ai biết ở đâu — nay ghi từng chặng + có trần giờ
     const buocH = async (): Promise<void> => {
      tienDo.push('bat-dau'); nhip('H bat-dau');
      const tenNhac = fx.nhac!.split('/').pop() || 'nhac.m4a';
      const refNhac: SourceRef = { path: fx.nhac!, name: tenNhac, sizeBytes: 0 } as SourceRef;
      const urlNhac = await sourcePlaybackUrl(refNhac).catch(() => null);
      tienDo.push(`url:${!!urlNhac}`);
      const daiNhac = 40; // runner dựng đúng 40 s — KHÔNG gọi `engine.probe` (nghi phạm số một của cú treo: chế độ tự kiểm không phải lúc nào cũng có sidecar trả lời)
      if (urlNhac && daiNhac > 0) {
        useStore.getState().deleteOverlay('hs-adj'); // đo như E1: không lớp hiệu chỉnh
        const batDauNhac = Math.max(0, moiNoi - 10);
        useStore.getState().addMusicTrack({
          id: 'hs-nhac', title: tenNhac, audioUrl: urlNhac, sourcePath: fx.nhac!, startTime: batDauNhac, duration: Math.min(daiNhac, 30),
          volume: 1, isMuted: false, sourceOffsetSec: 0, sourceDurationSec: daiNhac,
        } as never);
        tienDo.push('da-them-nhac'); nhip('H da-them-nhac');
        await ngu(1200);
        const mauBed: Array<{ t: number; ph: number; bed: number | null; dung: boolean | null }> = [];
        const layBed = (): HTMLAudioElement | null => [...document.querySelectorAll('audio')].find((a) => (a.currentSrc || a.src) === urlNhac) as HTMLAudioElement ?? null;
        const tH = performance.now();
        const idMau = window.setInterval(() => {
          const a = layBed();
          mauBed.push({ t: Math.round(performance.now() - tH), ph: Math.round(useStore.getState().currentTime * 1000) / 1000, bed: a ? Math.round(a.currentTime * 1000) / 1000 : null, dung: a ? a.paused : null });
        }, 50);
        tienDo.push('phat');
        const phat = await doPhat(moiNoi - 4, 8);
        window.clearInterval(idMau);
        tienDo.push('phat-xong'); nhip('H phat-xong');
        // sự kiện của RIÊNG dải nhạc đo (ct nhỏ: nó bắt đầu ở moiNoi − 10 ⇒ ct ≈ 6…14 s; tiếng tách của dự án có ct hàng trăm giây)
        const cuaBed = (phat.suKien as Array<{ t: number; ev: string; vai: string; ct: number }>).filter((e) => e.vai === 'audio' && e.ct < 40);
        const ngat = cuaBed.filter((e) => e.t > 600 && (e.ev === 'pause' || e.ev === 'seeking'));
        const dangChay = mauBed.filter((m) => m.bed !== null && m.dung === false && m.t > 1900 && m.ph > 0); // doPhat ngủ 800 ms + bed khởi động
        const lech = dangChay.map((m) => Math.abs((m.bed as number) - (m.ph - batDauNhac)));
        /* QUY LỆCH (N72, sửa review 19/09): lệch CÓ DẤU = bed − (thước − điểm vào dải); âm ⇒ bed đi SAU thước.
           `bedLechMaxTai` = mẫu có |lệch| lớn nhất nằm ở đâu trên timeline; `bedBac` = cho MỖI mốc trong cửa sổ (mối
           nối, mép B-roll): trung vị lệch có dấu trong quãng [−0,9; −0,1] s TRƯỚC mốc và [+0,3; +1,0] s SAU mốc (hai
           mốc H cách nhau 1,3 s ⇒ các quãng không vắt qua mốc kia) — `buoc` là bậc thước nhảy so với bed ĐÚNG ở mốc.
           ĐỐI CHỨNG ÂM: cùng phép bậc tại một điểm GIỮA clip (moiNoi − 1,3 s, không mốc nào) — phải ≈ 0.
           Công thức của `bedLechMaxS` GIỮ NGUYÊN để so thẳng với 2.0. */
        const coDau = dangChay.map((m) => ({ t: m.t, ph: m.ph, d: (m.bed as number) - (m.ph - batDauNhac) }));
        const tvDau = (a: number, b: number): number | null => {
          const xs = coDau.filter((m) => m.ph >= a && m.ph <= b).map((m) => m.d).sort((x, y) => x - y);
          return xs.length ? Math.round(xs[Math.floor(xs.length / 2)] * 1000) / 1000 : null;
        };
        const bac = (ten: string, x: number): { moc: string; truoc: number | null; sau: number | null; buoc: number | null } => {
          const truoc = tvDau(x - 0.9, x - 0.1);
          const sau = tvDau(x + 0.3, x + 1.0);
          return { moc: `${ten}@${Math.round(x * 1000) / 1000}`, truoc, sau, buoc: truoc !== null && sau !== null ? Math.round((sau - truoc) * 1000) / 1000 : null };
        };
        let iLech = -1;
        for (let i = 0; i < coDau.length; i += 1) if (iLech < 0 || Math.abs(coDau[i].d) > Math.abs(coDau[iLech].d)) iLech = i;
        buoc.H_phatCoNhac = {
          moiNoi, batDauNhac, khoangKhungMax: phat.khoangKhungMax, khoangKhungP95: phat.khoangKhungP95,
          kheMaxTai: phat.kheMaxTai, kheLon: phat.kheLon, soKheLon: phat.soKheLon, mocs: phat.mocs, khungDauVao: phat.khungDauVao, tg: phat.tg,
          audio: phat.audio, pcmTrangThai: phat.pcmTrangThai, treTimer: phat.treTimer,
          bedLechMaxTai: iLech >= 0 ? { t: coDau[iLech].t, ph: coDau[iLech].ph, coDau: Math.round(coDau[iLech].d * 1000) / 1000, moc: ganMoc(coDau[iLech].ph, phat.mocs) } : null,
          bedBac: [bac('doiChung', moiNoi - 1.3), ...phat.mocs.filter((m) => m.ten !== 'phat').map((m) => bac(m.ten, m.t))],
          bedSoLanNgat: ngat.length, bedNgat: ngat.map((e) => `${e.t}:${e.ev}@${e.ct}`),
          bedLechMaxS: lech.length ? Math.round(Math.max(...lech) * 1000) / 1000 : null,
          bedLechTrungViS: lech.length ? Math.round(lech.slice().sort((a, b) => a - b)[Math.floor(lech.length / 2)] * 1000) / 1000 : null,
          bedSuKien: cuaBed.map((e) => `${e.t}:${e.ev}@${e.ct}`).slice(0, 40),
          mauQuanhMoiNoi: mauBed.filter((m) => Math.abs(m.ph - moiNoi) < 0.9).filter((_, i) => i % 2 === 0).slice(0, 40),
        };
        // Previously the zoom harness omitted App and every music track. Exercise the actual
        // range input here, while the full project, waveforms and music are mounted and playing.
        const zoom = document.querySelector<HTMLInputElement>('input[data-zoom-slider]');
        if (zoom) {
          const originalZoom = useStore.getState().timelineZoom;
          const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
          const samples: { ms: number; value: number }[] = [];
          useStore.getState().setCurrentTime(moiNoi - 3);
          useStore.getState().setIsPlaying(true);
          await ngu(400);
          const lower = Number(zoom.min), upper = Number(zoom.max);
          const stopFrames = batDoKhe();
          for (let i = 0; i < 60; i++) {
            const value = Math.round(lower + (upper - lower) * (1 - Math.cos(i / 59 * Math.PI * 2)) / 2);
            const started = performance.now();
            setter.call(zoom, String(value));
            zoom.dispatchEvent(new Event('input', { bubbles: true }));
            await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
            samples.push({ ms: performance.now() - started, value: useStore.getState().timelineZoom });
            await ngu(16);
          }
          useStore.getState().setIsPlaying(false);
          const frames = stopFrames();
          buoc.zoomFullAppWithMusic = { input: 'real range input event to next rAF (not OS pointer latency)',
            samples: samples.length, distinctZooms: new Set(samples.map(v => v.value)).size,
            p95Ms: p95(samples.map(v => v.ms)), maxMs: Math.max(...samples.map(v => v.ms)),
            frameGapMaxMs: frames.kheMax, waveforms: document.querySelectorAll('[data-song-hang], [data-audio-bangsong]').length,
            musicTracks: useStore.getState().musicTracks.length };
          useStore.getState().setTimelineZoom(originalZoom);
        } else buoc.zoomFullAppWithMusic = { unavailable: 'Timeline zoom input is not mounted' };
        useStore.getState().deleteMusicTrack('hs-nhac');
        tienDo.push('xong');
      } else buoc.H_phatCoNhac = { loi: 'không nạp được file nhạc', url: !!urlNhac, daiNhac };
     };
     await Promise.race([buocH(), ngu(45_000).then(() => { tienDo.push('HET-45s'); })]);
    }

    /* ── G · phát đối chứng: clip đầu, không lớp ────────────────────────────────────────────── */
    nhip('G_phatDoiChung');
    buoc.G_phatDoiChung = await doPhat(20, 6);
  } catch (e) {
    buoc.loi = e instanceof Error ? `${e.message}\n${e.stack ?? ''}` : String(e);
  }
  buoc.loiCuaSo = loiCuaSo;
  nhip('nop');
  await nop({ buoc, giay: Math.round((performance.now() - t0) / 100) / 10, moiTruong: { url: location.href } });
}
