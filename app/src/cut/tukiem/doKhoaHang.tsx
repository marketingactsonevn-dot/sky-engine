/**
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 * KHOÁ HÀNG TIẾNG + HÀNG LỚP PHỦ — `?kichban=khoahang` (B-T2, 25/09)
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 *
 * Người lái: `scripts/tukiem/chay-do-khoahang.mjs` (gate `check:cut:khoahang:app`). Bản jsdom của CÙNG
 * kịch bản (đường khô, không phải bằng chứng bản cài): `scripts/tukiem/kho-khoahang.ts`.
 *
 * WHY A REAL WEBVIEW. `check:cut:track` (C2b · C2c · C2d) already asserts the STORE door and the DOM tree on
 * jsdom. What jsdom cannot answer is real WebKit's EVENT PATH: React 19 listens at the root, `pointerdown`
 * bubbles through `overflow-hidden`, `setPointerCapture`, a `<fieldset>`'s `disabled` blocking clicks, the
 * context-menu portal. This page mounts the REAL `<Timeline>` + `<BangNhac>` + `<OverlayInspector>` (under
 * StrictMode — `docs/BAY-CHUNG.md` §C-51) with the REAL `useKeyboardShortcuts` hook, then FIRES
 * pointer/keyboard/contextmenu at the element actually drawn. Lock and unlock go through the REAL lock button
 * of the lane panel (`BangHang`), not `setState`.
 *
 * BA PHA — mỗi bước ghi: lát state trước/sau (`doi`), số bước undo thêm, redo trước/sau.
 *   ĐC+ (`dc.*`) · hàng MỞ: kéo thân lớp phủ / dải, tỉa mép lớp phủ, kéo tay fade, phím Delete PHẢI ăn (+1 undo),
 *        rồi ⌘Z trả lại. Đỏ ở đây = MÁY ĐO không lái được webview ⇒ người lái phán «không đo được», không phải ✗.
 *   KHOÁ (`khoa.*`) · hai hàng khoá bằng nút thật, gieo MỘT bước redo, rồi mọi cửa: kéo thân, kéo DỌC, tỉa, nút
 *        Xoá trên thẻ, phím Delete, mũi tên, nút mốc + nút Xoá của bảng Lớp phủ, ⌥-bấm sóng (mốc âm lượng), loa,
 *        menu chuột phải (Xoá + hai ô fade), bảng Nhạc, dựng lại highlight. Phải: không đổi, undo +0, redo GIỮ.
 *   MỞ LẠI (`mo.*`) · mở khoá bằng nút thật ⇒ tay nắm về, kéo/xoá ăn lại (+1 undo).
 *
 * «Dựng lại highlight» là LỜI GỌI STORE (`thayBanDungHighlight`), đúng hàm `BangHighlight` gọi — nút thật cần nhịp
 * phách của engine, mà chế độ tự kiểm không bật engine (tukiem.rs mục A). Người lái in rõ nhãn ấy.
 *
 * MIẾNG ĐỆM POINTER CAPTURE — cùng lẽ `doKeoTay.tsx`: `PointerEvent` dựng tay mang `pointerId` không phải con trỏ
 * đang hoạt động, WebKit ném `NotFoundError` ở `setPointerCapture` và cú kéo chết ở dòng đầu — tức một hàng KHOÁ
 * «đứng yên» vì lý do sai. Bọc ba hàm capture bằng try/catch trong lượt đo; `soLoiCapture` được nộp ra, và pha ĐC+
 * là bằng chứng cú kéo thật sự tới handler.
 *
 * KHÔNG `console.log`; kết quả nộp qua `tu_kiem_ket_qua`. KHÔNG import tĩnh `@tauri-apps/*` — `doKhoaHang` chạy
 * được cả trên jsdom cho đường khô.
 */
import React from 'react';
import { createRoot, type Root } from 'react-dom/client';

import { Timeline } from '../components/Timeline/Timeline';
import { BangNhac } from '../components/BangNhac';
import { OverlayInspector } from '../components/OverlayInspector';
import { useKeyboardShortcuts } from '../hooks/useKeyboardShortcuts';
import { useStore } from '../store/useStore';
import { TRACK_CHINH, TRACK_LOP_PHU, TRACK_TIENG, sapLaiTheoTrack } from '../core/track';
import type { MusicTrack, OverlayItem, Track, VideoSegment } from '../types';

const ngu = (ms: number): Promise<void> => new Promise((r) => { setTimeout(r, ms); });

/** Một bước đo — người lái phán theo `ve`. */
export interface BuocKhoaHang {
  ten: string;
  ve: 'dc' | 'khoa' | 'mo';
  doi: boolean;
  undo: number;
  redoTruoc: number;
  redoSau: number;
  loi: string | null;
  /** Có phần tử để bắn vào không (tay nắm/nút có mặt) — `false` ở hàng khoá là ĐÚNG, không phải lỗi đo. */
  coDich: boolean;
  truoc: string;
  sau: string;
}

/** Ảnh DOM của thẻ lớp phủ + khối nhạc + hai bảng + menu, ở một vế. */
export interface DomKhoaHang {
  lop: { coThe: boolean; tia: number; khoaIcon: boolean; dataKhoa: boolean; nut: number; coGrab: boolean };
  nhac: { coThe: boolean; tia: number; fade: number; khoaIcon: boolean; loaTat: boolean | null };
  bangLop: { coBang: boolean; fieldsetTat: boolean | null; mocTat: boolean | null; xoaTat: boolean | null };
  bangNhac: { coBang: boolean; fieldsetTat: boolean | null };
  menu: { coMenu: boolean; xoaTat: boolean | null; fadeTat: boolean | null };
}

export interface KetQuaKhoaHang {
  ok: boolean;
  loi?: string;
  moiTruong: { webkit: boolean; soLoiCapture: number; pps: number | null; rongLop: number | null };
  khoaQuaUi: { ov1: boolean; au1: boolean };
  moQuaUi: { ov1: boolean; au1: boolean };
  dom: { khoa: DomKhoaHang | null; mo: DomKhoaHang | null };
  highlight: { traVe: unknown; ghiChu: string };
  buoc: BuocKhoaHang[];
}

/* ─── MIẾNG ĐỆM POINTER CAPTURE — xem khối đầu file ───────────────────────────────────────── */
let soLoiCapture = 0;
function damPointerCapture(): () => void {
  const proto = Element.prototype as unknown as {
    setPointerCapture: (id: number) => void;
    releasePointerCapture: (id: number) => void;
    hasPointerCapture: (id: number) => boolean;
  };
  const set = proto.setPointerCapture;
  const nha = proto.releasePointerCapture;
  const co = proto.hasPointerCapture;
  proto.setPointerCapture = function (id: number) { try { set.call(this, id); } catch { soLoiCapture++; } };
  proto.releasePointerCapture = function (id: number) { try { nha.call(this, id); } catch { soLoiCapture++; } };
  proto.hasPointerCapture = function (id: number) { try { return co.call(this, id); } catch { soLoiCapture++; return false; } };
  return () => {
    proto.setPointerCapture = set;
    proto.releasePointerCapture = nha;
    proto.hasPointerCapture = co;
  };
}

/* ─── SỰ KIỆN THẬT ──────────────────────────────────────────────────────────────────────────── */
function pe(loai: string, x: number, y: number, nut: number, them: { altKey?: boolean; button?: number } = {}): PointerEvent {
  return new PointerEvent(loai, {
    bubbles: true, cancelable: true, composed: true,
    pointerId: 1, pointerType: 'mouse', isPrimary: true,
    clientX: x, clientY: y, buttons: nut, button: them.button ?? 0, altKey: them.altKey ?? false,
  });
}

/** Tâm-trái của phần tử (40 px vào trong, hay nửa bề rộng nếu hẹp hơn) — chỗ tay người nắm thân thẻ. */
function diemNam(el: Element): { x: number; y: number } {
  const r = el.getBoundingClientRect();
  return { x: r.left + Math.min(40, r.width / 2), y: r.top + r.height / 2 };
}

/** Kéo bằng chuỗi pointer thật: down tại `el`, 6 move, up — move/up bắn vào CHÍNH `el` (listener nằm ở phần tử
 *  nhận pointerdown, xem `beginPointerDrag`). */
async function keo(el: Element, dx: number, dy = 0, them: { altKey?: boolean } = {}): Promise<void> {
  const { x, y } = diemNam(el);
  el.dispatchEvent(pe('pointerdown', x, y, 1, them));
  for (let i = 1; i <= 6; i += 1) {
    el.dispatchEvent(pe('pointermove', x + (dx * i) / 6, y + (dy * i) / 6, 1, them));
    await ngu(0);
  }
  el.dispatchEvent(pe('pointerup', x + dx, y + dy, 0, them));
  await ngu(0);
}

/** Menu/hộp nổi còn mở thì hook phím NUỐT phím (`isDialogOpen`) — một phím «không ăn» lúc ấy là không ăn vì lý do sai. */
const conHopNoi = (): boolean => !!document.querySelector('[data-nhac-menu-xoa], [data-bang-hang-menu], [role="dialog"]');

/** Bắn một phím vào `body` (nổi bọt tới listener `window` của hook phím). Trả `false` khi còn hộp nổi mở — bước ấy
 *  không đo được phím, người lái đọc `coDich = false` ở một bước PHẢI có đích là ✗. */
function phim(key: string, code = key): boolean {
  if (key !== 'Escape' && conHopNoi()) return false;
  document.body.dispatchEvent(new KeyboardEvent('keydown', { key, code, bubbles: true, cancelable: true }));
  document.body.dispatchEvent(new KeyboardEvent('keyup', { key, code, bubbles: true, cancelable: true }));
  return true;
}

function chuotPhai(el: Element): void {
  const { x, y } = diemNam(el);
  el.dispatchEvent(pe('pointerdown', x, y, 2, { button: 2 }));
  el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 2, buttons: 2 }));
  el.dispatchEvent(pe('pointerup', x, y, 0, { button: 2 }));
}

/* ─── DÀN CẢNH ──────────────────────────────────────────────────────────────────────────────── */
const BED: MusicTrack = {
  id: 'bed-1', title: 'khoa.wav', audioUrl: 'blob:khoa-hang', sourcePath: '/private/tmp/sky-khoahang/khoa.wav',
  startTime: 2, duration: 10, sourceOffsetSec: 0, sourceDurationSec: 60, volume: 0.8, isMuted: false,
  fadeInSec: 0, fadeOutSec: 0,
};
const LOP: OverlayItem = {
  id: 'ov-1', type: 'text', text: 'khoá', startTime: 2, duration: 10, positionX: 50, positionY: 50, opacity: 1,
};
const LOP2: OverlayItem = {
  id: 'ov-9', type: 'text', text: 'hàng 2', startTime: 14, duration: 4, positionX: 50, positionY: 30, opacity: 1, trackId: 'ov2',
};
const TRACKS: Track[] = [
  { id: TRACK_CHINH, kind: 'main' },
  { id: TRACK_LOP_PHU, kind: 'overlay' },
  { id: 'ov2', kind: 'overlay' },
  { id: TRACK_TIENG, kind: 'audio' },
];

function PhimTat(): null {
  const ref = React.useRef<HTMLElement | null>(null);
  useKeyboardShortcuts({ enabled: true, timelinePaneRef: ref });
  return null;
}

/**
 * CHẠY KỊCH BẢN trong `host` (đã gắn vào document). Không đụng Tauri — trả kết quả để người gọi nộp.
 * `lamTuoi(ms)` chờ React vẽ xong sau một cú ghi store (WebKit: một nhịp hẹn giờ là đủ; jsdom cũng thế).
 */
export async function doKhoaHang(host: HTMLElement): Promise<KetQuaKhoaHang> {
  const st = () => useStore.getState();
  const lamTuoi = async (): Promise<void> => { await ngu(16); await ngu(16); };
  const ket: KetQuaKhoaHang = {
    ok: true,
    moiTruong: { webkit: /AppleWebKit/.test(navigator.userAgent) && !/Chrome|jsdom/.test(navigator.userAgent), soLoiCapture: 0, pps: null, rongLop: null },
    khoaQuaUi: { ov1: false, au1: false },
    moQuaUi: { ov1: true, au1: true },
    dom: { khoa: null, mo: null },
    highlight: { traVe: null, ghiChu: 'lời gọi store thayBanDungHighlight (đúng hàm BangHighlight gọi) — nút thật cần engine' },
    buoc: [],
  };

  /* ── 1 · DỰNG STORE qua cửa app (nguồn + probe), rồi mount ────────────────────────────────── */
  st().clearAll();
  st().setSourceRef({ path: '/private/tmp/sky-khoahang/v.mp4', name: 'v.mp4', sizeBytes: 1 } as never);
  st().setProbe({ durationSec: 20, startTimeSec: 0, sizeBytes: 1, formatName: 'mov,mp4', bitrateBps: 0, streams: [] } as never);
  const nguonId = st().sources[0]?.id;
  const clipNen = {
    id: 'c0', tag: 'C0', startTime: 0, endTime: 20, timelineStart: 0, isRetained: true, isSource: false,
    overlayIds: ['ov-1', 'ov-9'], musicIds: ['bed-1'], ...(nguonId ? { sourceId: nguonId } : {}),
  } as unknown as VideoSegment;
  const datCanh = (): void => {
    useStore.setState({
      segments: [clipNen], musicTracks: [{ ...BED }], overlays: sapLaiTheoTrack([{ ...LOP }, { ...LOP2 }], TRACKS),
      tracks: TRACKS.map((t) => ({ ...t })), selectedMusicTrackId: null, selectedOverlayId: null, undoStack: [], redoStack: [],
    } as never);
    /* Đầu phát NẰM TRONG lớp phủ (giây 5 ∈ [2, 12)): nút mốc của bảng Lớp phủ tắt khi đầu phát ở ngoài lớp — đo nó
       ở giây 0 là đo một nút tắt vì lý do KHÁC khoá (đường khô 25/09 đã bắt đúng chỗ này). */
    st().setCurrentTime(5);
  };
  datCanh();

  host.style.width = '1400px';
  const root: Root = createRoot(host);
  root.render(
    React.createElement(React.StrictMode, null,
      React.createElement('div', { style: { width: '1400px', display: 'flex', gap: '8px' } },
        React.createElement('div', { style: { width: '1060px', height: '720px' }, key: 't' }, React.createElement(Timeline)),
        React.createElement('div', { style: { width: '320px' }, key: 'b' },
          React.createElement(BangNhac), React.createElement(OverlayInspector)),
      ),
      React.createElement(PhimTat),
    ),
  );
  for (let i = 0; i < 200 && host.querySelectorAll('*').length < 20; i += 1) await ngu(10);
  for (let i = 0; i < 4 && st().timelineZoom !== 100; i += 1) { st().setTimelineZoom(100); await lamTuoi(); }
  await ngu(200);

  const the = (): HTMLElement | null => host.querySelector<HTMLElement>('[data-overlay-id="ov-1"]');
  const khoi = (): HTMLElement | null => host.querySelector<HTMLElement>('[data-music-id="bed-1"]');
  const lop = (): OverlayItem | undefined => st().overlays.find((o) => o.id === 'ov-1');
  const nhac = (): MusicTrack | undefined => st().musicTracks.find((m) => m.id === 'bed-1');
  const docLop = (): unknown => {
    const o = lop();
    return [o?.startTime, o?.duration, o?.trackId ?? null, o?.positionX, o?.positionY, o?.duongCong ?? null, st().overlays.map((x) => x.id)];
  };
  const docNhac = (): unknown => {
    const m = nhac();
    return [m?.startTime, m?.duration, m?.sourceOffsetSec, m?.fadeInSec, m?.fadeOutSec, m?.isMuted, m?.volume, m?.duongCong ?? null, st().musicTracks.map((x) => x.id)];
  };
  const theEl = the();
  if (!theEl || !khoi()) {
    return { ...ket, ok: false, loi: `không thấy thẻ lớp phủ (${!!theEl}) / khối nhạc (${!!khoi()}) trên thước` };
  }
  const rongLop = parseFloat(theEl.style.width);
  ket.moiTruong.rongLop = rongLop;
  const pps = rongLop / LOP.duration;
  ket.moiTruong.pps = Number(pps.toFixed(3));

  const buoc = async (
    ten: string, ve: BuocKhoaHang['ve'], doc: () => unknown,
    lam: () => Promise<boolean> | boolean,
  ): Promise<void> => {
    const truoc = JSON.stringify(doc());
    const u0 = st().undoStack.length;
    const r0 = st().redoStack.length;
    let loi: string | null = null;
    let coDich = true;
    try { coDich = await lam(); } catch (e) { loi = String(e instanceof Error ? e.message : e).slice(0, 160); }
    await lamTuoi();
    const sau = JSON.stringify(doc());
    ket.buoc.push({
      ten, ve, doi: truoc !== sau, undo: st().undoStack.length - u0, redoTruoc: r0, redoSau: st().redoStack.length,
      loi, coDich, truoc: truoc.slice(0, 240), sau: sau.slice(0, 240),
    });
  };
  const traLai = async (): Promise<void> => { st().undo(); await lamTuoi(); };
  const tia = (el: Element | null, ben: 'trai' | 'phai'): HTMLElement | null => {
    const ds = el ? [...el.querySelectorAll<HTMLElement>('.cursor-ew-resize')] : [];
    return (ben === 'trai' ? ds[0] : ds[ds.length - 1]) ?? null;
  };
  const chonLop = async (): Promise<void> => { st().setSelectedMusicTrackId(null); st().setSelectedOverlayId('ov-1'); await lamTuoi(); };
  const chonNhac = async (): Promise<void> => { st().setSelectedOverlayId(null); st().setSelectedMusicTrackId('bed-1'); await lamTuoi(); };
  const boChon = async (): Promise<void> => { st().setSelectedOverlayId(null); st().setSelectedMusicTrackId(null); await lamTuoi(); };

  /** Đóng menu nổi: Escape, rồi (nếu còn) một cú nhấn ra ngoài — không để hộp nào nuốt phím của bước sau. */
  const dongHopNoi = async (): Promise<void> => {
    for (let i = 0; i < 3 && conHopNoi(); i += 1) {
      phim('Escape');
      await lamTuoi();
      if (!conHopNoi()) break;
      document.body.dispatchEvent(pe('pointerdown', 1, 1, 1));
      document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, clientX: 1, clientY: 1 }));
      document.body.dispatchEvent(pe('pointerup', 1, 1, 0));
      await lamTuoi();
    }
  };

  /** Nút khoá THẬT trong bảng hàng: mở bảng, bấm ổ khoá của hàng, đóng bảng. */
  const bamKhoa = async (kind: 'overlay' | 'audio', id: string): Promise<boolean> => {
    const mo = host.querySelector<HTMLElement>(`[data-bang-hang-mo="${kind}"]`);
    if (!mo) return false;
    mo.click();
    await lamTuoi();
    const nut = document.querySelector<HTMLElement>(`[data-bang-hang-khoa="${id}"]`);
    if (!nut) return false;
    nut.click();
    await lamTuoi();
    if (document.querySelector(`[data-bang-hang-menu="${kind}"]`)) { mo.click(); await lamTuoi(); }
    return true;
  };
  const hangKhoa = (id: string): boolean => st().tracks.find((t) => t.id === id)?.locked === true;

  /** Ảnh DOM ở một vế — chọn lớp phủ để có bảng Lớp phủ, chọn nhạc để có bảng Nhạc, mở menu chuột phải. */
  const anhDom = async (): Promise<DomKhoaHang> => {
    await boChon();
    const t = the();
    const k = khoi();
    const dom: DomKhoaHang = {
      lop: {
        coThe: !!t,
        tia: t?.querySelectorAll('.cursor-ew-resize').length ?? -1,
        khoaIcon: !!t?.querySelector('[data-khoa-hang]'),
        dataKhoa: t?.getAttribute('data-overlay-khoa') === '1',
        nut: t?.querySelectorAll('[data-overlay-xoa]').length ?? -1,
        coGrab: !!t?.className.includes('cursor-grab'),
      },
      nhac: {
        coThe: !!k,
        tia: k?.querySelectorAll('.cursor-ew-resize').length ?? -1,
        fade: k?.querySelectorAll('[data-fade-handle]').length ?? -1,
        khoaIcon: !!k?.querySelector('[data-khoa-hang]'),
        loaTat: (k?.querySelector('[data-audio-cam]') as HTMLButtonElement | null)?.disabled ?? null,
      },
      bangLop: { coBang: false, fieldsetTat: null, mocTat: null, xoaTat: null },
      bangNhac: { coBang: false, fieldsetTat: null },
      menu: { coMenu: false, xoaTat: null, fadeTat: null },
    };
    await chonLop();
    const bl = document.querySelector<HTMLElement>('[data-overlay-inspector]');
    const fsLop = bl?.querySelector<HTMLFieldSetElement>('fieldset[data-overlay-fieldset]') ?? null;
    const moc = bl?.querySelector<HTMLButtonElement>('[data-overlay-moc="x"]') ?? null;
    const xoaLop = bl?.querySelector<HTMLButtonElement>('[data-overlay-inspector-xoa]') ?? null;
    dom.bangLop = {
      coBang: !!bl,
      fieldsetTat: fsLop ? fsLop.disabled : null,
      mocTat: moc ? moc.matches(':disabled') : null,
      xoaTat: xoaLop ? xoaLop.matches(':disabled') : null,
    };
    await chonNhac();
    const fsNhac = document.querySelector<HTMLFieldSetElement>('fieldset[data-nhac-fieldset]');
    dom.bangNhac = { coBang: !!fsNhac, fieldsetTat: fsNhac ? fsNhac.disabled : null };
    const k2 = khoi();
    if (k2) {
      chuotPhai(k2);
      await lamTuoi();
      const xoa = document.querySelector<HTMLButtonElement>('[data-nhac-menu-xoa]');
      const fade = [...document.querySelectorAll<HTMLSelectElement>('[data-nhac-fade-menu]')];
      dom.menu = { coMenu: !!xoa, xoaTat: xoa ? xoa.disabled : null, fadeTat: fade.length === 2 ? fade.every((f) => f.disabled) : null };
      await dongHopNoi();
    }
    await boChon();
    return dom;
  };

  /* ── 2 · ĐỐI CHỨNG DƯƠNG — hàng MỞ: mọi cử chỉ phải ĂN (máy đo lái được webview) ─────────────── */
  await buoc('dc.lop.keoThan', 'dc', docLop, async () => { const t = the(); if (!t) return false; await keo(t, 3 * pps); return true; });
  await traLai();
  await buoc('dc.nhac.keoThan', 'dc', docNhac, async () => {
    const k = khoi(); if (!k) return false; await keo(k.querySelector('[data-audio-bangsong]') ?? k, 3 * pps); return true;
  });
  await traLai();
  await buoc('dc.lop.tiaPhai', 'dc', docLop, async () => { const h = tia(the(), 'phai'); if (!h) return false; await keo(h, 2 * pps); return true; });
  await traLai();
  await buoc('dc.nhac.fadeVao', 'dc', docNhac, async () => {
    const h = khoi()?.querySelector('[data-fade-handle]'); if (!h) return false; await keo(h, 1 * pps); return true;
  });
  await traLai();
  await buoc('dc.phim.delete', 'dc', docLop, async () => { await chonLop(); return phim('Delete'); });
  await traLai();
  await boChon();

  /* ── 3 · KHOÁ bằng nút thật, gieo một bước redo, ảnh DOM ─────────────────────────────────── */
  await bamKhoa('overlay', TRACK_LOP_PHU);
  await bamKhoa('audio', TRACK_TIENG);
  ket.khoaQuaUi = { ov1: hangKhoa(TRACK_LOP_PHU), au1: hangKhoa(TRACK_TIENG) };
  ket.dom.khoa = await anhDom();
  st().pushHistory('seed');
  st().undo();
  await lamTuoi();

  /* ── 4 · MỌI CỬA trên hàng KHOÁ ──────────────────────────────────────────────────────────── */
  await buoc('khoa.lop.keoThan', 'khoa', docLop, async () => { const t = the(); if (!t) return false; await keo(t, 3 * pps); return true; });
  await buoc('khoa.lop.keoDoc', 'khoa', docLop, async () => { const t = the(); if (!t) return false; await keo(t, 0, 44); return true; });
  await buoc('khoa.lop.tiaPhai', 'khoa', docLop, async () => {
    const h = tia(the(), 'phai');
    if (h) { await keo(h, 2 * pps); return true; }
    const t = the(); if (!t) return false;
    // Không còn tay nắm: bấm đúng mép phải của thẻ (chỗ tay nắm từng đứng) và kéo — thân thẻ nhận, không tỉa.
    const r = t.getBoundingClientRect();
    t.dispatchEvent(pe('pointerdown', r.right - 3, r.top + r.height / 2, 1));
    for (let i = 1; i <= 6; i += 1) { t.dispatchEvent(pe('pointermove', r.right - 3 + (2 * pps * i) / 6, r.top + r.height / 2, 1)); await ngu(0); }
    t.dispatchEvent(pe('pointerup', r.right - 3 + 2 * pps, r.top + r.height / 2, 0));
    return false;
  });
  await buoc('khoa.lop.nutXoaThe', 'khoa', docLop, async () => {
    const nut = the()?.querySelector<HTMLButtonElement>('[data-overlay-xoa]');
    if (!nut) return false;
    nut.click();
    return true;
  });
  await buoc('khoa.lop.phimDelete', 'khoa', docLop, async () => { await chonLop(); return phim('Delete'); });
  await buoc('khoa.lop.muiTen', 'khoa', docLop, async () => { await chonLop(); return phim('ArrowRight'); });
  await buoc('khoa.bangLop.nutMoc', 'khoa', docLop, async () => {
    await chonLop();
    const moc = document.querySelector<HTMLButtonElement>('[data-overlay-inspector] [data-overlay-moc="x"]');
    if (!moc) return false;
    moc.click();
    return true;
  });
  await buoc('khoa.bangLop.nutXoa', 'khoa', docLop, async () => {
    await chonLop();
    const xoa = document.querySelector<HTMLButtonElement>('[data-overlay-inspector-xoa]');
    if (!xoa) return false;
    xoa.click();
    return true;
  });
  await boChon();
  await buoc('khoa.nhac.keoThan', 'khoa', docNhac, async () => {
    const k = khoi(); if (!k) return false; await keo(k.querySelector('[data-audio-bangsong]') ?? k, 3 * pps); return true;
  });
  await buoc('khoa.nhac.tiaPhai', 'khoa', docNhac, async () => {
    const h = tia(khoi(), 'phai'); if (!h) return false; await keo(h, 2 * pps); return true;
  });
  await buoc('khoa.nhac.fadeVao', 'khoa', docNhac, async () => {
    const h = khoi()?.querySelector('[data-fade-handle]'); if (!h) return false; await keo(h, 1 * pps); return true;
  });
  await buoc('khoa.nhac.mocAlt', 'khoa', docNhac, async () => {
    const b = khoi()?.querySelector('[data-audio-bangsong]'); if (!b) return false; await keo(b, 0, 10, { altKey: true }); return true;
  });
  await buoc('khoa.nhac.loa', 'khoa', docNhac, async () => {
    const loa = khoi()?.querySelector<HTMLButtonElement>('[data-audio-cam]'); if (!loa) return false; loa.click(); return true;
  });
  await buoc('khoa.nhac.menuXoa', 'khoa', docNhac, async () => {
    const k = khoi(); if (!k) return false;
    chuotPhai(k);
    await lamTuoi();
    const xoa = document.querySelector<HTMLButtonElement>('[data-nhac-menu-xoa]');
    xoa?.click();
    await lamTuoi();
    await dongHopNoi();
    return !!xoa;
  });
  await buoc('khoa.nhac.phimDelete', 'khoa', docNhac, async () => { await chonNhac(); return phim('Delete'); });
  await buoc('khoa.bangNhac.nutXoa', 'khoa', docNhac, async () => {
    await chonNhac();
    const xoa = document.querySelector<HTMLButtonElement>('button[data-nhac-xoa]');
    if (!xoa) return false;
    xoa.click();
    return true;
  });
  await boChon();
  await buoc('khoa.highlight.dungLai', 'khoa', () => [docNhac(), st().segments.map((s) => s.id)], () => {
    ket.highlight.traVe = st().thayBanDungHighlight({
      bedCu: 'bed-1',
      clips: [{ ...clipNen, id: 'h1', endTime: 5 } as VideoSegment, { ...clipNen, id: 'h2', startTime: 5, timelineStart: 5 } as VideoSegment],
      bed: { ...BED, id: 'bed-hl', startTime: 0 },
    });
    return true;
  });

  /* ── 5 · MỞ KHOÁ bằng nút thật ⇒ tay nắm về, cử chỉ ăn lại ───────────────────────────────── */
  await bamKhoa('overlay', TRACK_LOP_PHU);
  await bamKhoa('audio', TRACK_TIENG);
  ket.moQuaUi = { ov1: hangKhoa(TRACK_LOP_PHU), au1: hangKhoa(TRACK_TIENG) };
  ket.dom.mo = await anhDom();
  await buoc('mo.lop.keoThan', 'mo', docLop, async () => { const t = the(); if (!t) return false; await keo(t, 3 * pps); return true; });
  await buoc('mo.lop.keoDoc', 'mo', docLop, async () => { const t = the(); if (!t) return false; await keo(t, 0, 44); return true; });
  await buoc('mo.nhac.keoThan', 'mo', docNhac, async () => {
    const k = khoi(); if (!k) return false; await keo(k.querySelector('[data-audio-bangsong]') ?? k, 3 * pps); return true;
  });
  await buoc('mo.lop.phimDelete', 'mo', docLop, async () => { await chonLop(); return phim('Delete'); });

  ket.moiTruong.soLoiCapture = soLoiCapture;
  root.unmount();
  return ket;
}

/** Đường vào của `?kichban=khoahang` — nộp kết quả qua Tauri. */
export async function chayDoKhoaHang(): Promise<void> {
  const core = await import(/* @vite-ignore */ '@tauri-apps/api/core');
  const nop = async (kq: unknown): Promise<void> => {
    try { await core.invoke('tu_kiem_ket_qua', { json: JSON.stringify(kq) }); } catch { /* không còn cửa nào để báo */ }
  };
  const nhaDam = damPointerCapture();
  try {
    const host = document.getElementById('root') || document.body.appendChild(document.createElement('div'));
    await nop(await doKhoaHang(host));
  } catch (e) {
    await nop({ ok: false, loi: String(e instanceof Error ? e.stack || e.message : e), buoc: [] });
  } finally {
    nhaDam();
  }
}
