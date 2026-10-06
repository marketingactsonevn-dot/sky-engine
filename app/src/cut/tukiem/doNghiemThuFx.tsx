/**
 * NGHIỆM THU LÀN FX TRÊN BẢN CÀI — `?kichban=nghiemthufx` (26/09, brief F3 + F2). Người lái:
 * `scripts/tukiem/chay-do-nghiemthu-fx.mjs`.
 *
 * Bốn khối, mỗi khối là thứ jsdom không trả lời được vì nó cần WKWebView THẬT hoặc lệnh Rust THẬT:
 *   A · RIPPLE — `BangThuocTinhClip` thật: bấm 0,5× khi nam châm tắt và clip kế nằm sát ⇒ dòng «Không đủ chỗ» + nút
 *       Ripple; bấm Ripple ⇒ A 0,5×, B dời đúng phần dôi, một bước undo; ⌘Z trả lại.
 *   B · BẢN CỨU — `openProject()` thật trên file dự án HỎNG của người lái (hộp chọn file thay bằng đường fixture — mọi
 *       thứ sau đó là đường của app: `read_text_file` Rust, toast lỗi, nút «Tạo bản cứu» trên toast, `save_text_file`
 *       Rust ghi tmp → fsync → rename cạnh bản gốc). Người lái đọc ĐĨA: bản gốc không đổi byte, bản cứu + báo cáo có.
 *   C · HỘP RENDER — `BulkRenderModal` thật: dòng «B-roll quá hết file» + nút «Sửa» (cắt về hết file, một bước undo);
 *       F2: nguồn 5.1 + tiếng B-roll bật (chưa hỏi ffprobe) ⇒ câu CHẶN cạnh nút; bấm ô «Hạ tiếng vòm về stereo» ⇒ hết chặn.
 *   D · FONT «script» — nạp HAI asset font qua giao thức của app, `document.fonts` nạp 400 + 700, vẽ «Phương»: 700 của
 *       họ app phải TRÙNG TỪNG ĐIỂM ẢNH với file Bold tĩnh vẽ ở 400 (không đậm giả, không instance biến thiên), 400 trùng
 *       file thường; rồi `sinhAss` → `nhungFontNeuCan` (fetch trong WKWebView) → `donSanPhuDe` (sân Rust) cho phụ đề
 *       thường + đậm — người lái đốt bằng libass của sidecar và so với mốc.
 *
 * Trang CHỈ đo; phán ở người lái. localStorage chụp trước / trả lại sau (thiết lập tự lưu — cùng lẽ `doMauGoi.tsx`).
 * Kết quả nộp qua `tu_kiem_ket_qua`.
 */
import React from 'react';
import { createRoot, type Root } from 'react-dom/client';

import { initUiScale } from '../../lib/uiScale';
import { ToastViewport } from '../../components/ToastViewport';
import { useStore as useHostStore } from '../../store/useStore';
import { useStore } from '../store/useStore';
import { BangThuocTinhClip } from '../components/BangThuocTinhClip';
import { BulkRenderModal } from '../components/BulkRenderModal';
import { FONT_SCRIPT_NHUNG } from '../components/thuocChu';
import { engine } from '../engine';
import { openProject } from '../services/projectFile';
import { sinhAss } from '../services/phuDeService';
import { donSanPhuDe, nhungFontNeuCan } from '../services/phuDeStage';
import { DEFAULT_RENDER_SETTINGS } from '../core/types';
import type { OverlayItem, VideoSegment } from '../types';

async function tauriCore(): Promise<typeof import('@tauri-apps/api/core')> {
  return import(/* @vite-ignore */ '@tauri-apps/api/core');
}
const ngu = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function cho(dk: () => boolean, hanMs: number, buocMs = 50): Promise<boolean> {
  const t0 = performance.now();
  while (performance.now() - t0 < hanMs) {
    if (dk()) return true;
    await ngu(buocMs);
  }
  return dk();
}
const loiChu = (e: unknown): string => (e instanceof Error ? `${e.message}\n${e.stack ?? ''}` : String(e));

function chupLocalStorage(): Map<string, string> | null {
  try {
    const m = new Map<string, string>();
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k !== null) m.set(k, localStorage.getItem(k) ?? '');
    }
    return m;
  } catch {
    return null;
  }
}
function traLocalStorage(anh: Map<string, string> | null): boolean {
  if (!anh) return false;
  try {
    const hienTai: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k !== null) hienTai.push(k);
    }
    for (const k of hienTai) if (!anh.has(k)) localStorage.removeItem(k);
    for (const [k, v] of anh) if (localStorage.getItem(k) !== v) localStorage.setItem(k, v);
    return true;
  } catch {
    return false;
  }
}

const st = () => useStore.getState();
const mount = (el: React.ReactElement): { root: Root; host: HTMLElement } => {
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  root.render(React.createElement(React.StrictMode, null, el));
  return { root, host };
};
const nutTheoChu = (goc: ParentNode, ...chu: string[]): HTMLButtonElement | null =>
  [...goc.querySelectorAll('button')].find((b) => chu.some((c) => (b.textContent ?? '').includes(c))) as HTMLButtonElement | undefined ?? null;

/* ── D · vẽ «Phương» và đếm ── */
function veChu(font: string): { px: Uint8ClampedArray; muc: number; khe: number } {
  const c = document.createElement('canvas');
  c.width = 640;
  c.height = 200;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.fillStyle = '#fff';
  ctx.font = font;
  ctx.fillText('Phương', 20, 140);
  const px = ctx.getImageData(0, 0, c.width, c.height).data;
  const cot = Array.from({ length: c.width }, (_, x) => {
    let s = 0;
    for (let y = 0; y < c.height; y++) if (px[(y * c.width + x) * 4] > 96) s++;
    return s;
  });
  let muc = 0;
  for (const s of cot) muc += s;
  const coMuc = cot.flatMap((s, x) => (s > 0 ? [x] : []));
  let khe = 0;
  let chay = 0;
  for (let x = coMuc[0] ?? 0; x <= (coMuc[coMuc.length - 1] ?? -1); x++) {
    if (cot[x] === 0) chay++;
    else { if (chay >= 2) khe++; chay = 0; }
  }
  return { px, muc, khe };
}
const trungDiemAnh = (a: Uint8ClampedArray, b: Uint8ClampedArray): boolean => a.length === b.length && a.every((v, i) => v === b[i]);

export async function chayDoNghiemThuFx(): Promise<void> {
  const core = await tauriCore();
  const buoc: Record<string, unknown> = {};
  const loiCuaSo: string[] = [];
  const t0 = performance.now();
  window.addEventListener('error', (e) => loiCuaSo.push(`error: ${e.message}`));
  window.addEventListener('unhandledrejection', (e) => loiCuaSo.push(`rejection: ${String((e as PromiseRejectionEvent).reason)}`));
  const anhLs = chupLocalStorage();
  try {
    const cauHinh = await core.invoke<{ fixtures: unknown }>('tu_kiem_cau_hinh');
    const fx = new Map((Array.isArray(cauHinh.fixtures) ? cauHinh.fixtures : []).map((f) => [(f as { nhanh: string }).nhanh, (f as { path: string }).path]));
    const [hong, nguon, broll] = [fx.get('hong'), fx.get('nguon'), fx.get('broll')];
    if (!hong || !nguon || !broll) throw new Error('SKY_SELFTEST_FIXTURE cần ba nhánh: hong · nguon · broll');
    initUiScale();
    const toast = mount(React.createElement(ToastViewport));

    /* ═══ A · RIPPLE ═══ */
    {
      const clip = (p: Partial<VideoSegment>): VideoSegment => ({ id: 'c', startTime: 0, endTime: 10, timelineStart: 0, tag: 'C', isRetained: true, ...p }) as VideoSegment;
      useStore.setState({ segments: [clip({ id: 'a' }), clip({ id: 'b', timelineStart: 10, startTime: 20, endTime: 25 })],
        selectedSegmentId: 'a', selectedSegmentIds: ['a'], sources: [], overlays: [], musicTracks: [], trackLinkage: false,
        videoDuration: 60, undoStack: [], redoStack: [] } as never);
      if (st().mainTrackMagnet) st().toggleMainTrackMagnet();
      const bang = mount(React.createElement(BangThuocTinhClip));
      await cho(() => !!bang.host.querySelector('[data-clip-nhom="tocdo"]'), 5_000);
      const nua = [...bang.host.querySelectorAll('[data-clip-nhom="tocdo"] button')].find((b) => (b.textContent ?? '').trim() === '0.5×') as HTMLButtonElement | undefined;
      const truoc = st().segments;
      nua?.click();
      await cho(() => !!bang.host.querySelector('[data-clip-toc-do-thieu-cho]'), 3_000);
      const dong = bang.host.querySelector('[data-clip-toc-do-thieu-cho]');
      buoc.ripple = {
        coNut05: !!nua, magnetTat: st().mainTrackMagnet === false,
        tuChoi: st().segments === truoc, dongThieuCho: dong?.textContent ?? null, coNutRipple: !!bang.host.querySelector('[data-clip-toc-do-ripple]'),
      };
      (bang.host.querySelector('[data-clip-toc-do-ripple]') as HTMLButtonElement | null)?.click();
      await cho(() => st().segments[0].tocDo?.rate === 0.5, 3_000);
      await ngu(200);
      Object.assign(buoc.ripple as object, {
        sau: { aRate: st().segments[0].tocDo?.rate ?? 1, bStart: st().segments[1].timelineStart, undo: st().undoStack.length,
          dongConLai: !!bang.host.querySelector('[data-clip-toc-do-thieu-cho]') },
      });
      st().undo();
      await ngu(200);
      Object.assign(buoc.ripple as object, { hoan: { aRate: st().segments[0].tocDo?.rate ?? 1, bStart: st().segments[1].timelineStart } });
      bang.root.unmount();
      bang.host.remove();
    }

    /* ═══ B · BẢN CỨU ═══ */
    {
      const ten = hong.split('/').pop() ?? hong;
      /* Hộp chọn file hệ thống không lái được ⇒ thay ĐÚNG một bước chọn bằng đường fixture; mọi bước sau là của app. */
      const e = engine as unknown as { pickProjectFile?: () => Promise<unknown> };
      const cu = e.pickProjectFile;
      e.pickProjectFile = async () => ({ path: hong, name: ten, sizeBytes: 1 });
      const soToastTruoc = useHostStore.getState().toasts.length;
      await openProject();
      e.pickProjectFile = cu;
      const coNut = await cho(() => !!nutTheoChu(toast.host, 'bản cứu', 'recovery copy'), 5_000);
      const toastLoi = useHostStore.getState().toasts.slice(soToastTruoc).map((t) => ({ tone: t.tone, text: t.text }));
      nutTheoChu(toast.host, 'bản cứu', 'recovery copy')?.click();
      const xong = await cho(() => useHostStore.getState().toasts.some((t) => /Recovery copy written|Đã ghi bản cứu/.test(t.text)), 8_000);
      buoc.banCuu = {
        coNut, toastLoi, xong,
        toastSau: useHostStore.getState().toasts.slice(soToastTruoc).map((t) => ({ tone: t.tone, text: t.text })),
        storeNguyen: st().segments.length === 2,
      };
    }

    /* ═══ C · HỘP RENDER: B-roll quá hết file + «Sửa»; F2 chặn tiếng vòm ═══ */
    {
      const ref = { path: nguon, name: nguon.split('/').pop() ?? 'nguon.mp4', sizeBytes: 1 };
      const probe = await engine.probe(ref);
      const url = core.convertFileSrc(nguon);
      const clipC = { id: 'cr1', tag: 'CANH_MOT', rawFileName: 'CANH_MOT.mp4', sourceId: 'S1', timelineStart: 0, startTime: 0, endTime: 5,
        isRetained: true, overlayIds: ['br-qua'] } as unknown as VideoSegment;
      const brQua: OverlayItem = { id: 'br-qua', type: 'video', filePath: broll, sourcePath: broll, contentUrl: core.convertFileSrc(broll), text: 'br',
        startTime: 0, duration: 4, sourceInSec: 0, sourceDurationSec: 2, positionX: 50, positionY: 50, opacity: 1 } as unknown as OverlayItem;
      useStore.setState({
        segments: [clipC], overlays: [brQua], musicTracks: [], sourceRef: ref, probe, videoUrl: url,
        sources: [{ id: 'S1', ref, probe, url }], selectedSegmentId: null, selectedSegmentIds: [],
        cutSettings: { ...DEFAULT_RENDER_SETTINGS, outputDir: '/tmp/sky-tukiem-fx-khong-ghi' }, cutConfirmed: true,
        ffmpegAvailable: true, isBulkRenderOpen: true, issues: [], undoStack: [], redoStack: [],
      } as never);
      const hop = mount(React.createElement(BulkRenderModal));
      const dong = () => document.querySelectorAll('[data-canh-bao="brollDungHinh"]');
      const nutSua = () => document.querySelector('[data-canh-bao-sua="brollDungHinh"]') as HTMLElement | null;
      await cho(() => dong().length > 0, 8_000);
      const truocSua = { soDong: dong().length, chu: dong()[0]?.textContent ?? null, coSua: !!nutSua() };
      nutSua()?.click();
      await cho(() => dong().length === 0, 3_000);
      const lop = () => st().overlays.find((o) => o.id === 'br-qua');
      const sauSua = { soDong: dong().length, doDai: lop()?.duration ?? null, undo: st().undoStack.length };
      st().undo();
      await cho(() => dong().length > 0, 3_000);
      buoc.brollSua = { truocSua, sauSua, hoan: { doDai: lop()?.duration ?? null, soDong: dong().length } };

      /* F2: nguồn 5.1 (probe dựng từ probe thật, đổi số kênh) + B-roll bật tiếng chưa hỏi ⇒ chặn; bấm ô hạ ⇒ mở. */
      const chu = () => (document.querySelector('[data-ly-do-chan]')?.textContent ?? '').trim();
      const probe51 = probe ? { ...probe, audio: { ...(probe.audio ?? { index: 1, codecType: 'audio', codecName: 'aac' }), channels: 6 } } : probe;
      useStore.setState({ probe: probe51, sources: [{ id: 'S1', ref, probe: probe51, url }],
        overlays: [{ ...brQua, duration: 2, tiengBroll: 0.5 } as OverlayItem] } as never);
      await cho(() => chu().startsWith('Surround sound cannot be kept') || chu().startsWith('Tiếng vòm không giữ được'), 5_000);
      const chan = chu();
      const oHa = [...document.querySelectorAll('input[type="checkbox"]')].find((i) =>
        /Downmix surround sound to stereo|Hạ tiếng vòm về stereo/.test(i.closest('label')?.textContent ?? '')) as HTMLInputElement | undefined;
      oHa?.click();
      await cho(() => !/Surround sound cannot be kept|Tiếng vòm không giữ được/.test(chu()), 3_000);
      buoc.vom = { chan, coO: !!oHa, haStereo: st().cutSettings.haStereo === true, sauBam: chu() };
      hop.root.unmount();
      hop.host.remove();
      useStore.setState({ isBulkRenderOpen: false } as never);
    }

    /* ═══ D · FONT «script» ═══ */
    {
      const tep = await Promise.all(['/fonts/DancingScript.ttf', '/fonts/DancingScript-Bold.ttf'].map(async (u) => {
        const r = await fetch(u);
        return { u, ok: r.ok, byte: r.ok ? (await r.arrayBuffer()).byteLength : 0 };
      }));
      await document.fonts.load(`400 96px "${FONT_SCRIPT_NHUNG}"`);
      await document.fonts.load(`700 96px "${FONT_SCRIPT_NHUNG}"`);
      const mat = [...document.fonts].filter((f) => f.family.replace(/["']/g, '') === FONT_SCRIPT_NHUNG).map((f) => ({ weight: f.weight, status: f.status }));
      const chiDam = new FontFace('SKYTuKiemDam', 'url(/fonts/DancingScript-Bold.ttf)');
      const chiThuong = new FontFace('SKYTuKiemThuong', 'url(/fonts/DancingScript.ttf)', { weight: '400 700' });
      await Promise.all([chiDam.load(), chiThuong.load()]);
      document.fonts.add(chiDam);
      document.fonts.add(chiThuong);
      const app700 = veChu(`700 96px "${FONT_SCRIPT_NHUNG}"`);
      const app400 = veChu(`400 96px "${FONT_SCRIPT_NHUNG}"`);
      const mocDam = veChu('400 96px "SKYTuKiemDam"');
      const mocThuong = veChu('400 96px "SKYTuKiemThuong"');
      const bienThien700 = veChu('700 96px "SKYTuKiemThuong"');
      buoc.font = {
        tep, mat,
        muc: { app400: app400.muc, app700: app700.muc, mocDam: mocDam.muc, bienThien700: bienThien700.muc },
        khe: { app400: app400.khe, app700: app700.khe },
        app700TrungTinh: trungDiemAnh(app700.px, mocDam.px),
        app400TrungThuong: trungDiemAnh(app400.px, mocThuong.px),
        app700KhacBienThien: !trungDiemAnh(app700.px, bienThien700.px),
      };
      /* Phụ đề: đường thật của sân `.ass` — font đọc bằng fetch trong WKWebView, ghi qua lệnh Rust. */
      const CUE = [{ batDau: 0, ketThuc: 2, chu: 'Phương' }];
      const khung = { rong: 1280, cao: 720 };
      const assThuong = await nhungFontNeuCan(sinhAss(CUE, { fontSize: 96, fontFamily: 'script' }, khung));
      const assDam = await nhungFontNeuCan(sinhAss(CUE, { fontSize: 96, fontFamily: 'script', bold: true }, khung));
      const khoa = `tukiem-fx-${Date.now()}`;
      buoc.phuDe = {
        thuong: await donSanPhuDe(`${khoa}-thuong`, assThuong),
        dam: await donSanPhuDe(`${khoa}-dam`, assDam),
        coHaiFont: [assThuong, assDam].every((a) => a.includes('\nfontname: DancingScript.ttf\n') && a.includes('\nfontname: DancingScript-Bold.ttf\n')),
      };
    }
    toast.root.unmount();
  } catch (e) {
    buoc.loi = loiChu(e);
  }
  /* Hẹn giờ tự lưu thiết lập 300 ms — chờ quá nó rồi mới trả localStorage. */
  await ngu(600);
  buoc.localStorageTraLai = traLocalStorage(anhLs);
  buoc.loiCuaSo = loiCuaSo;
  buoc.giay = Math.round((performance.now() - t0) / 100) / 10;
  try {
    await core.invoke('tu_kiem_ket_qua', { json: JSON.stringify({ ok: true, buoc, moiTruong: { url: location.href } }) });
  } catch (e) {
    console.error('[NGHIEMTHU-FX] không nộp được kết quả', e);
  }
}
