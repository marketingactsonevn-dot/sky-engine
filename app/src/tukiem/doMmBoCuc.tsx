/**
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 * BỐ CỤC MINIMAX + PHÓNG TO THẬT TRÊN BẢN `.app` — `?kichban=mmbocuc` (gói C, 10/09)
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 *
 * Người lái: `scripts/tukiem/chay-do-mmbocuc.mjs` (gate `check:minimax:bocuc:app`). Brief §5.3:
 * «Kiểm app native với model/fixture khả dụng… không đánh dấu cả MiniMax hoàn tất chỉ từ screenshot».
 * Kịch bản mount CẢ `<App>` thật dưới StrictMode, vào MiniMax, và đo bằng TOẠ ĐỘ THẬT của WKWebView
 * — thứ jsdom không có — cộng một lượt PHÓNG TO chạy ffmpeg sidecar thật.
 *
 *   1. ba vùng đúng chỗ: preview trái · Create phải (cột 280–360 theo token) · dải đáy dưới cả hai;
 *      không cuộn ngang tầng trang.
 *   2. draft sống qua BỐN tab và cột Create KHÔNG remount: cùng node DOM, cùng textarea, prompt ·
 *      seed · aspect · duration · preset · memory không đổi.
 *   3. thiếu model ⇒ callout có NÚT mở Config Hub (không chỉ chữ), bấm là Control Center mở.
 *   4. Upscale: fixture 320×240 ×2 qua ffmpeg thật ⇒ file ra 640×480 — ĐỌC LẠI bằng `<video>` qua
 *      asset protocol (metadata giải mã thật, không tin store); thẻ mọc ở dải đáy.
 *   5. cửa sổ 1 024×640 (lệnh Rust `tu_kiem_dat_co_cua_so`): Create ≥ 280 và không cắt control,
 *      không cuộn ngang, dải đáy về 96 (`h-shell-strip-ngan`); trả lại 1 440×900.
 *
 * DỌN SAU MÌNH — đây là máy của Boss: file phóng to bị xoá qua `deleteOutput`, bản ghi rút khỏi sổ,
 * và `minimax-history.json` được TRẢ LẠI nguyên văn như trước khi chạy.
 *
 * KHÔNG `console.log`; kết quả nộp qua `tu_kiem_ket_qua` (cùng lý do ở đầu `doCove.tsx`).
 */
import React from 'react';
import { createRoot } from 'react-dom/client';

import { App } from '../App';
import { initUiScale } from '../lib/uiScale';
import { clearSessionFile, loadSessionFile, saveSessionFile } from '../lib/sessionPersist';
import { useStore as useHostStore } from '../store/useStore';
import { useStore as useMm } from '../minimax/store/useStore';
import { HISTORY_FILE_NAME } from '../minimax/core/history';
import { deleteOutput, toFileSrc } from '../minimax/host';
import { refreshModelStatus } from '../minimax/services/modelService';
import { probeUpscaleSource } from '../minimax/services/upscaleService';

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

interface NhanhDo {
  nhanh: string;
  path: string;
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

const q = <T extends HTMLElement>(sel: string): T | null => document.querySelector<T>(sel);
const nut = (label: string): HTMLButtonElement | null =>
  [...document.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.getAttribute('aria-label') === label) ?? null;
const nutChu = (chu: string): HTMLButtonElement | null =>
  [...document.querySelectorAll<HTMLButtonElement>('button')].find((b) => (b.textContent ?? '').trim() === chu) ?? null;
const khongCuonNgang = (): boolean => document.documentElement.scrollWidth <= document.documentElement.clientWidth;

/** Đọc metadata THẬT của một file video qua asset protocol — bằng chứng file có và giải mã được. */
async function docVideo(path: string): Promise<{ w: number; h: number; giay: number } | null> {
  const src = await toFileSrc(path);
  return new Promise((r) => {
    const v = document.createElement('video');
    v.preload = 'metadata';
    v.muted = true;
    v.style.position = 'fixed';
    v.style.left = '-9999px';
    v.onloadedmetadata = () => {
      r({ w: v.videoWidth, h: v.videoHeight, giay: Math.round(v.duration * 100) / 100 });
      v.remove();
    };
    v.onerror = () => {
      r(null);
      v.remove();
    };
    document.body.appendChild(v);
    v.src = src;
    setTimeout(() => {
      if (document.body.contains(v)) {
        r(null);
        v.remove();
      }
    }, 10_000);
  });
}

export async function chayDoMmBoCuc(): Promise<void> {
  const core = await tauriCore();
  const nop = async (kq: unknown): Promise<void> => {
    try {
      await core.invoke('tu_kiem_ket_qua', { json: JSON.stringify(kq) });
    } catch (e) {
      console.error('[MMBOCUC] không nộp được kết quả', e);
    }
  };
  const t0 = performance.now();
  const buoc: Record<string, unknown> = {};
  let lichSuTruoc: string | null | undefined;
  let fileRa: string | null = null;
  try {
    const cauHinh = await core.invoke<{ fixtures: unknown }>('tu_kiem_cau_hinh');
    const ds = Array.isArray(cauHinh.fixtures) ? (cauHinh.fixtures as NhanhDo[]) : [];
    const fx = ds[0];
    if (!fx?.path) throw new Error('SKY_SELFTEST_FIXTURE cần `path` (video nguồn để phóng to)');

    /* Sổ lịch sử MiniMax của Boss — chụp trước, trả lại sau. */
    lichSuTruoc = await loadSessionFile(HISTORY_FILE_NAME);

    const host = document.getElementById('root') ?? document.body.appendChild(document.createElement('div'));
    await danhThucCuaSo();
    initUiScale();
    const i18n = await import('../lib/i18n');
    i18n.setLang('en');
    createRoot(host).render(React.createElement(React.StrictMode, null, React.createElement(App)));
    buoc.mount = await cho(() => host.querySelectorAll('*').length >= 50, 20_000);
    await cho(() => document.documentElement.clientWidth > 0, 20_000);
    await ngu(800);

    useHostStore.getState().setWorkspace('minimax');
    await cho(() => useHostStore.getState().workspace === 'minimax', 5_000);
    await ngu(1_000);
    const mm = useMm;
    await cho(() => mm.getState().engineStatus !== 'unknown', 15_000, 100);
    buoc.engine = mm.getState().engineStatus;

    /* ── 1. ba vùng — toạ độ thật ── */
    const preview = [...document.querySelectorAll<HTMLElement>('[data-minimax-preview-frame]')][0] ?? null;
    const create = q<HTMLElement>('[data-minimax-create-column]');
    const footer = q<HTMLElement>('[data-minimax-footer]');
    const rp = preview?.getBoundingClientRect();
    const rc = create?.getBoundingClientRect();
    const rf = footer?.getBoundingClientRect();
    buoc.baVungCo = !!rp && !!rc && !!rf;
    buoc.createBenPhai = !!rp && !!rc && rc.left >= rp.right;
    buoc.footerDuoi = !!rc && !!rf && !!rp && rf.top >= rc.bottom - 1 && rf.top >= rp.bottom - 1;
    buoc.createRong = rc ? Math.round(rc.width) : null;
    buoc.createTrongKhoang = !!rc && rc.width >= 280 && rc.width <= 360.5;
    buoc.previewRongHonCreate = !!rp && !!rc && rp.width > rc.width;
    buoc.khongCuonNgangRong = khongCuonNgang();
    buoc.soTab = document.querySelector('[aria-label="Generation mode"]')?.querySelectorAll('button').length ?? 0;
    buoc.ramDuoiPreview = (() => {
      const ram = [...document.querySelectorAll<HTMLElement>('button')].find((b) => (b.textContent ?? '').includes('Release Memory'));
      const r = ram?.getBoundingClientRect();
      return !!r && !!rp && !!rf && r.top >= rp.bottom - 1 && r.bottom <= rf.top + 1;
    })();

    /* ── 2. draft sống qua bốn tab, không remount ── */
    const st = mm.getState();
    st.setModeTab('t2v');
    st.setPrompt('Một chiếc thuyền gỗ lướt trên vịnh lúc bình minh, máy quay bay chậm.');
    st.setSeed('4242');
    st.setAspect('9:16');
    st.setDurationSec(7);
    st.setPreset('draft');
    await ngu(150);
    const create0 = q<HTMLElement>('[data-minimax-create-column]');
    const tabNut = () => [...(document.querySelector('[aria-label="Generation mode"]')?.querySelectorAll<HTMLButtonElement>('button') ?? [])];
    const bamTab = async (chu: string) => {
      tabNut().find((b) => (b.textContent ?? '').trim() === chu)?.click();
      await ngu(200);
    };
    const giuDraft = () => {
      const s = mm.getState();
      return s.prompt.startsWith('Một chiếc thuyền') && s.seed === '4242' && s.aspect === '9:16' && s.durationSec === 7 && s.preset === 'draft';
    };
    const ket: Record<string, boolean> = {};
    let vangOUpscale = false;
    for (const tab of ['F2V', 'Reference', 'Upscale', 'T2V']) {
      await bamTab(tab);
      ket[tab] = giuDraft() && q('[data-minimax-create-column]') === create0;
      // Tab Upscale KHÔNG đọc prompt ⇒ ô prompt phải VẮNG ở đó (brief §2), nhưng chữ vẫn còn.
      if (tab === 'Upscale') vangOUpscale = q('#minimax-prompt') === null;
    }
    buoc.draftQuaBonTab = Object.values(ket).every(Boolean);
    buoc.draftChiTiet = ket;
    /* ═══ Ô PROMPT: CÙNG NODE giữa BA TAB CÓ PROMPT, và VẮNG ở tab Upscale ═══════════════════
       Bản 10/09 đòi cùng một node sau vòng BỐN tab. Từ 11/09 ô prompt TỰ GÁC CỬA ở tab Upscale
       (`PromptPanel` trả null): tab ấy không đọc prompt — `startUpscale` chỉ gửi đường nguồn và
       hệ số — và brief §2 nói thẳng «một control chỉ xuất hiện khi có handler thật». Nên phép cũ
       đo nhầm thứ: nó bắt một ô KHÔNG có việc gì phải ở lại.
       Thứ thật sự phải giữ, và nay được đo tách làm hai: (1) giữa ba tab CÓ prompt thì ô là CÙNG
       một node — form không remount; (2) đi vòng qua Upscale rồi quay lại thì CHỮ ĐÃ GÕ còn
       nguyên (`draftQuaBonTab` ngay trên đã canh, vì `giuDraft` đọc `s.prompt`). */
    buoc.promptVangOUpscale = vangOUpscale;
    /* MỐC ĐO LẤY LẠI TẠI ĐÂY, không dùng `oPrompt0` của đầu kịch bản: vòng bốn tab ở trên có đi
       qua Upscale, nơi ô prompt CỐ Ý vắng mặt, nên node cũ đã chết một cách hợp lệ. So với một
       node đã chết là phép đo tự đỏ mà không nói được gì. */
    const oPromptMoc = q<HTMLTextAreaElement>('#minimax-prompt');
    await bamTab('F2V');
    const oPromptF2V = q<HTMLTextAreaElement>('#minimax-prompt');
    await bamTab('Reference');
    const oPromptRef = q<HTMLTextAreaElement>('#minimax-prompt');
    await bamTab('T2V');
    buoc.cungTextarea =
      oPromptMoc !== null && oPromptF2V === oPromptMoc && oPromptRef === oPromptMoc && q<HTMLTextAreaElement>('#minimax-prompt') === oPromptMoc;
    buoc.textareaCoChu = (q<HTMLTextAreaElement>('#minimax-prompt')?.value ?? '').startsWith('Một chiếc thuyền');

    /* ── 3. thiếu model ⇒ nút mở Config Hub ── */
    mm.getState().setPackageState('fl2va', 'notInstalled');
    await ngu(200);
    const nutHub = nutChu('Open Config Hub');
    buoc.thieuModelCoNut = nutHub !== null && (document.body.textContent ?? '').includes('This mode needs the');
    useHostStore.getState().setControlCenterOpen(false);
    nutHub?.click();
    buoc.nutHubMoControlCenter = await cho(() => useHostStore.getState().isControlCenterOpen === true, 2_000, 50);
    useHostStore.getState().setControlCenterOpen(false);
    await refreshModelStatus();
    await ngu(200);
    buoc.modelTraLai = mm.getState().fl2vaState === 'ready';

    /* ── 4. Upscale ffmpeg THẬT ── */
    await bamTab('Upscale');
    mm.getState().setUpscaleSource(fx.path);
    await probeUpscaleSource(fx.path);
    buoc.probe = await cho(() => mm.getState().upscaleSourceWidth !== null, 15_000, 100);
    buoc.nguon = `${mm.getState().upscaleSourceWidth}×${mm.getState().upscaleSourceHeight}`;
    const nutTo = nut('Enlarge the video');
    buoc.nutToSang = nutTo !== null && !nutTo.disabled;
    nutTo?.click();
    buoc.dangPhong = await cho(() => mm.getState().upStatus === 'running', 5_000, 50);
    buoc.phongXong = await cho(() => mm.getState().upStatus === 'completed', 90_000, 200);
    buoc.upTrangThai = `${mm.getState().upStatus}${mm.getState().upError ? ':' + mm.getState().upError : ''}`;
    fileRa = mm.getState().upOutputPath;
    buoc.fileRa = fileRa;
    buoc.khoRa = `${mm.getState().upOutputWidth}×${mm.getState().upOutputHeight}`;
    const meta = fileRa ? await docVideo(fileRa) : null;
    buoc.docLaiFile = meta;
    buoc.docLaiDung = meta !== null && meta.w === 640 && meta.h === 480 && meta.giay >= 1.5;
    await ngu(400);
    const the = [...document.querySelectorAll<HTMLElement>('[data-minimax-strip-card]')];
    const tenRa = fileRa?.split('/').pop() ?? '∅';
    buoc.theDaiDay = the.some((c) => (c.textContent ?? '').includes(tenRa));
    buoc.stageKetQua = (document.body.textContent ?? '').includes('Open file') || q('[data-minimax-upscale-stage]') !== null;

    /* ── 5. cửa sổ 1 024×640 — Create không cắt, không cuộn ngang, dải đáy ngắn ── */
    await core.invoke('tu_kiem_dat_co_cua_so', { rong: 1024, cao: 640 });
    await cho(() => document.documentElement.clientWidth <= 1030, 5_000, 50);
    await ngu(600);
    const c2 = q<HTMLElement>('[data-minimax-create-column]');
    const f2 = q<HTMLElement>('[data-minimax-footer]');
    buoc.hepClient = [document.documentElement.clientWidth, document.documentElement.clientHeight];
    buoc.hepCreateRong = c2 ? Math.round(c2.getBoundingClientRect().width) : null;
    buoc.hepCreateKhongCat = !!c2 && c2.getBoundingClientRect().width >= 280 && c2.scrollWidth <= c2.clientWidth + 1;
    buoc.hepTabKhongCat = (() => {
      const tabs = q<HTMLElement>('[aria-label="Generation mode"]');
      return !!tabs && tabs.scrollWidth <= tabs.clientWidth + 1;
    })();
    buoc.hepKhongCuonNgang = khongCuonNgang();
    buoc.hepFooterCao = f2 ? Math.round(f2.getBoundingClientRect().height) : null;
    buoc.hepFooterNgan = !!f2 && f2.getBoundingClientRect().height <= 100 && f2.className.includes('h-shell-strip-ngan');
    buoc.hepTheGon = the.length === 0 || document.querySelector('[data-minimax-strip-card][data-gon]') !== null;
    await core.invoke('tu_kiem_dat_co_cua_so', { rong: 1440, cao: 900 });
    await cho(() => document.documentElement.clientWidth >= 1400, 5_000, 50);
    await ngu(400);
    buoc.rongLaiFooterDay = (q<HTMLElement>('[data-minimax-footer]')?.className ?? '').includes('h-shell-strip') && !(q<HTMLElement>('[data-minimax-footer]')?.className ?? '').includes('ngan');
  } catch (e) {
    buoc.loi = e instanceof Error ? `${e.message}\n${e.stack ?? ''}` : String(e);
  } finally {
    /* ── DỌN: file phóng to + bản ghi + trả sổ lịch sử ── */
    try {
      if (fileRa) {
        await deleteOutput(fileRa);
        const cuoi = useMm.getState().upscales.find((u) => u.outputPath === fileRa);
        if (cuoi) useMm.getState().removeUpscaleItem(cuoi.id);
        buoc.daXoaFile = true;
      }
      if (lichSuTruoc === null) await clearSessionFile(HISTORY_FILE_NAME);
      else if (typeof lichSuTruoc === 'string') await saveSessionFile(HISTORY_FILE_NAME, lichSuTruoc);
      buoc.traLichSu = true;
    } catch (e) {
      buoc.donLoi = String(e);
    }
  }
  await nop({ buoc, giay: Math.round((performance.now() - t0) / 100) / 10, moiTruong: { url: location.href } });
}
