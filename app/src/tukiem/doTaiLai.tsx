/**
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 * TẢI LẠI TRÊN BẢN `.app` THẬT — `?kichban=dltailai` (DL-02 + bố cục ba vùng, 10/09, gói B)
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 *
 * Driver: `scripts/tukiem/chay-do-dltailai.mjs` (gate `check:download:tailai:app`). Rule: test real
 * downloads inside the packaged app — a web dev build or a mocked test is not native evidence. So
 * this scenario mounts the WHOLE real `<App>` under StrictMode (`docs/BAY-CHUNG.md` §C-51),
 * enters Download and follows the user's EXACT path — paste a link, wait for it to be read, download,
 * press ↻ on the DONE row, pick Video in the dialog, press «Bắt đầu tải lại» — with the REAL yt-dlp +
 * the REAL ffmpeg sidecar inside the installed build.
 *
 * NGUỒN là một file mp4 do người lái phục vụ qua HTTP trên 127.0.0.1 (dựng bằng chính ffmpeg
 * sidecar): yt-dlp coi link thẳng tới media là «direct link» qua extractor generic — không mạng
 * ngoài, không phụ thuộc YouTube đổi luật, mà vẫn là đường spawn/probe/tải/chuyển-mã thật.
 *
 * Ca chính của brief: MP3 → xong → tải lại thành VIDEO. Người lái kiểm từ NGOÀI webview: cả hai
 * file có trên đĩa, file mp3 cũ KHÔNG bị đụng (mtime/size y nguyên), file mới là mp4.
 *
 * KHÔNG `console.log`; kết quả nộp qua `tu_kiem_ket_qua` (cùng lý do ở đầu `doCove.tsx`).
 */
import React from 'react';
import { createRoot } from 'react-dom/client';

import { App } from '../App';
import { initUiScale } from '../lib/uiScale';
import { useStore as useHostStore } from '../store/useStore';
import { useStore as useDownloadStore } from '../download/store/useStore';
import { clearSessionFile, loadSessionFile, saveSessionFile } from '../lib/sessionPersist';
import { DOWNLOAD_HISTORY_FILE } from '../download/services/historyService';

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
  url: string;
  outputDir: string;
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

const nut = (label: string): HTMLButtonElement | null =>
  [...document.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.getAttribute('aria-label') === label) ?? null;
const nutChu = (chu: string): HTMLButtonElement | null =>
  [...document.querySelectorAll<HTMLButtonElement>('button')].find((b) => (b.textContent ?? '').trim() === chu) ?? null;

export async function chayDoTaiLai(): Promise<void> {
  const core = await tauriCore();
  const nop = async (kq: unknown): Promise<void> => {
    try {
      await core.invoke('tu_kiem_ket_qua', { json: JSON.stringify(kq) });
    } catch (e) {
      console.error('[DLTAILAI] không nộp được kết quả', e);
    }
  };
  const t0 = performance.now();
  const buoc: Record<string, unknown> = {};
  let lichSuTruoc: string | null | undefined;
  try {
    const cauHinh = await core.invoke<{ fixtures: unknown }>('tu_kiem_cau_hinh');
    const ds = Array.isArray(cauHinh.fixtures) ? (cauHinh.fixtures as NhanhDo[]) : [];
    const fx = ds[0];
    if (!fx?.url || !fx.outputDir) throw new Error('SKY_SELFTEST_FIXTURE cần `url` + `outputDir`');
    /* SỔ LỊCH SỬ TẢI CỦA BOSS — chụp trước, trả lại y nguyên ở cuối: bản `.app` này dùng đúng
       appDataDir thật, và hai lượt tải của gate không được để lại hai dòng rác trong sổ ấy. */
    lichSuTruoc = await loadSessionFile(DOWNLOAD_HISTORY_FILE);

    /* ── mount <App> THẬT, dưới StrictMode như main.tsx; khoá tiếng Anh để so nhãn nút ── */
    const host = document.getElementById('root') ?? document.body.appendChild(document.createElement('div'));
    await danhThucCuaSo();
    initUiScale();
    const i18n = await import('../lib/i18n');
    i18n.setLang('en');
    createRoot(host).render(React.createElement(React.StrictMode, null, React.createElement(App)));
    buoc.mount = await cho(() => host.querySelectorAll('*').length >= 50, 20_000);
    await cho(() => document.documentElement.clientWidth > 0, 20_000);
    await ngu(800);

    /* ── vào Download ── */
    useHostStore.getState().setWorkspace('download');
    await cho(() => useHostStore.getState().workspace === 'download', 5_000);
    await ngu(1_000);
    const dl = useDownloadStore;
    /* `initNative` hỏi yt-dlp bất đồng bộ lúc workspace mount — chờ câu trả lời, không đọc lúc chưa có. */
    await cho(() => dl.getState().ytdlp !== null, 15_000, 100);
    buoc.ytdlp = dl.getState().ytdlp?.ok === true;
    if (!buoc.ytdlp) buoc.ytdlpChiTiet = JSON.stringify(dl.getState().ytdlp);

    /* ── bố cục hai vùng: ô link · cột tuỳ chọn; KHÔNG rail (lệnh Boss 10/09 tối); màn rỗng KHÔNG
          có dải bento / dải tổng (§4.2) ── */
    buoc.khongRail = document.querySelector('[data-download-rail]') === null;
    buoc.thanRong = Math.round(document.querySelector<HTMLElement>('[data-drop-zone="download"] main')?.offsetWidth ?? 0);
    buoc.rongChiRongMotChieu = document.documentElement.scrollWidth <= document.documentElement.clientWidth;
    buoc.rongTomTatKhiRong = document.querySelector('[data-download-tomtat]') === null;
    buoc.rongTongKhiRong = document.querySelector('[data-download-tong]') === null;
    buoc.rongTieuDe = (document.body.textContent ?? '').includes('Paste a link to start');
    buoc.rongKhongNutDung = nutChu('Stop all') === null;
    buoc.rongKhongNutTaiHet = nutChu('DOWNLOAD_ALL') === null && [...document.querySelectorAll('button')].every((b) => !(b.textContent ?? '').includes('Download all'));

    /* ── thiết lập: thư mục sân + MP3 ── */
    dl.getState().setSettings({ outputDir: fx.outputDir, quality: 'audio', audioFormat: 'mp3', subtitles: false, thumbnail: false });

    /* ── dán link (đúng cửa `addUrls` của paste/drop) → đọc → ready ── */
    const them = dl.getState().addUrls(fx.url);
    buoc.themLink = them.added === 1;
    const id = dl.getState().items[0]?.id;
    if (!id) throw new Error('không có mục sau addUrls');
    // React vẽ lại sau `addUrls` ở nhịp kế — chờ DOM, không đọc trong cùng tick.
    buoc.tomTatSauThem = await cho(() => document.querySelector('[data-download-tomtat]') !== null, 3_000, 50);
    const oBento = (id: string) => document.querySelector<HTMLElement>(`[data-download-tomtat] [data-tile="${id}"]`);
    const soBento = (id: string) => (oBento(id)?.querySelector('[data-tile-so]')?.textContent ?? '').trim();
    buoc.bentoBonO = ['cho', 'tai', 'xong', 'tocdo'].every((id) => oBento(id) !== null);
    buoc.bentoChoRong = Math.round(oBento('cho')?.getBoundingClientRect().height ?? 0);
    buoc.ready = await cho(() => dl.getState().items[0]?.state === 'ready', 60_000, 200);
    if (!buoc.ready) buoc.readyLoi = `${dl.getState().items[0]?.state}: ${dl.getState().items[0]?.error ?? ''}`;
    buoc.nutTaiHetKhiReady = nutChu('DOWNLOAD_ALL') !== null || [...document.querySelectorAll('button')].some((b) => (b.textContent ?? '').includes('Download all'));

    /* ── tải lượt 1 (MP3) qua nút trên dòng ── */
    nut('Download this item')?.click();
    buoc.dangTai = await cho(() => ['downloading', 'merging'].includes(dl.getState().items[0]?.state ?? ''), 10_000, 50);
    await ngu(150);
    buoc.bentoDangTai = soBento('tai');
    buoc.tongKhiTai = await cho(() => document.querySelector('[data-download-tong]') !== null, 5_000, 50);
    buoc.nutDungKhiTai = nutChu('Stop all') !== null;
    buoc.xong1 = await cho(() => dl.getState().items[0]?.state === 'done', 120_000, 200);
    const m1 = dl.getState().items[0];
    buoc.xong1ChiTiet = `${m1?.state}${m1?.error ? ':' + m1.error : ''}`;
    buoc.file1 = m1?.outputPath ?? null;
    buoc.file1LaMp3 = /\.mp3$/i.test(m1?.outputPath ?? '');
    buoc.chip1 = m1?.settings?.quality === 'audio';
    await ngu(300);
    buoc.tongAnSauXong = document.querySelector('[data-download-tong]') === null;
    buoc.bentoSauXong = { cho: soBento('cho'), tai: soBento('tai'), xong: soBento('xong'), tocdo: soBento('tocdo') };
    buoc.lichSuCo = dl.getState().history.length >= 1;

    /* ── DL-02: bấm ↻ trên dòng DONE → hộp → chọn Best (Video) → Bắt đầu tải lại ── */
    const nutTaiLai = nut('Re-download');
    buoc.nutTaiLaiCo = nutTaiLai !== null;
    nutTaiLai?.click();
    buoc.hopMo = await cho(() => document.querySelector('[data-download-tailai]') !== null, 3_000, 50);
    const hop = document.querySelector<HTMLElement>('[data-download-tailai]');
    /* Thang chọn HÌNH trong hộp: nút «Best». */
    const best = [...(hop?.querySelectorAll<HTMLButtonElement>('button') ?? [])].find((b) => (b.textContent ?? '').trim() === 'Best') ?? null;
    buoc.hopCoBest = best !== null;
    best?.click();
    await ngu(100);
    const batDau = [...(hop?.querySelectorAll<HTMLButtonElement>('button') ?? [])].find((b) => (b.textContent ?? '').includes('Start the re-download')) ?? null;
    buoc.hopCoBatDau = batDau !== null;
    batDau?.click();
    /* bấm ĐÚP — cú thứ hai không được tạo lượt thứ hai */
    batDau?.click();
    buoc.roiDone = await cho(() => dl.getState().items[0]?.state !== 'done', 3_000, 50);
    buoc.hopDong = await cho(() => document.querySelector('[data-download-tailai]') === null, 3_000, 50);
    buoc.vanMotMuc = dl.getState().items.length === 1;
    buoc.xong2 = await cho(() => dl.getState().items[0]?.state === 'done', 120_000, 200);
    const m2 = dl.getState().items[0];
    buoc.xong2ChiTiet = `${m2?.state}${m2?.error ? ':' + m2.error : ''}`;
    buoc.file2 = m2?.outputPath ?? null;
    buoc.file2LaMp4 = /\.(mp4|mkv|webm|mov)$/i.test(m2?.outputPath ?? '');
    buoc.file2KhacFile1 = !!m2?.outputPath && m2.outputPath !== m1?.outputPath;
    buoc.chip2 = m2?.settings?.quality === 'best';
    buoc.lanTruocGhi = m2?.lanTruoc?.outputPath === m1?.outputPath;
    buoc.lichSuHaiMuc = dl.getState().history.length >= 2;
    buoc.dongLanTruoc = (document.body.textContent ?? '').includes('Kept from the last run');

    /* ── lịch sử ngay trong cột tuỳ chọn: file lượt 2 có mặt ở «Recent downloads» ── */
    buoc.lichSuCoFile2 = (document.querySelector('[data-download-recent]')?.textContent ?? '').includes(m2?.title ?? '∅');
    buoc.hangDoiConMuc = dl.getState().items.length === 1 && nut('Re-download') !== null;

    /* ── cửa sổ 1 024×640 THẬT (lệnh Rust của chế độ tự kiểm): không cuộn ngang, cột tuỳ chọn
          ≥ 280 không cắt, bốn ô bento vẫn đủ trong vùng giữa ── */
    await core.invoke('tu_kiem_dat_co_cua_so', { rong: 1024, cao: 640 });
    await cho(() => document.documentElement.clientWidth <= 1030, 5_000, 50);
    await ngu(600);
    buoc.hepClient = [document.documentElement.clientWidth, document.documentElement.clientHeight];
    const bentoHep = document.querySelector<HTMLElement>('[data-download-tomtat]');
    buoc.hepBentoKhongCat = !!bentoHep && bentoHep.scrollWidth <= bentoHep.clientWidth + 1 && ['cho', 'tai', 'xong', 'tocdo'].every((id) => (oBento(id)?.getBoundingClientRect().width ?? 0) > 100);
    buoc.hepKhongCuonNgang = document.documentElement.scrollWidth <= document.documentElement.clientWidth;
    const cotTuyChon = [...document.querySelectorAll<HTMLElement>('[data-drop-zone="download"] main > *')].pop() ?? null;
    buoc.hepCotRong = cotTuyChon ? Math.round(cotTuyChon.getBoundingClientRect().width) : null;
    buoc.hepCotKhongCat = !!cotTuyChon && cotTuyChon.getBoundingClientRect().width >= 280 && cotTuyChon.scrollWidth <= cotTuyChon.clientWidth + 1;
    await core.invoke('tu_kiem_dat_co_cua_so', { rong: 1440, cao: 900 });
    await cho(() => document.documentElement.clientWidth >= 1400, 5_000, 50);
    await ngu(400);
    buoc.rongLai = document.documentElement.clientWidth >= 1400;
  } catch (e) {
    buoc.loi = e instanceof Error ? `${e.message}\n${e.stack ?? ''}` : String(e);
  } finally {
    try {
      if (lichSuTruoc === null) await clearSessionFile(DOWNLOAD_HISTORY_FILE);
      else if (typeof lichSuTruoc === 'string') await saveSessionFile(DOWNLOAD_HISTORY_FILE, lichSuTruoc);
      buoc.traLichSu = true;
    } catch (e) {
      buoc.donLoi = String(e);
    }
  }
  await nop({ buoc, giay: Math.round((performance.now() - t0) / 100) / 10, moiTruong: { url: location.href } });
}
