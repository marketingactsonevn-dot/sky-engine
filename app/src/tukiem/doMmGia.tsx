/**
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 * MINIMAX KHÔNG SINH TRÊN BẢN `.app` — `?kichban=mmgia` (M1 + M2, 26/09)
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 *
 * Người lái: `scripts/tukiem/chay-do-mmgia.mjs`. LUẬT TUYỆT ĐỐI: không một lượt sinh video MiniMax
 * thật. Bridge là BẢN GIẢ do người lái dựng (script sh nói đúng dây JSONL, không nạp model), app chỉ
 * nhận nó khi băm khớp (`minimax.rs::chon_bridge`) và KHÔNG BAO GIỜ rơi về bridge thật; người lái
 * soi cây tiến trình suốt lượt. HOME là thư mục tạm của người lái ⇒ thư mục xuất, cài đặt, sổ lịch
 * sử/hàng chờ đều là của lượt này — không chạm dữ liệu của Boss.
 *
 *   0. danh tính: `minimax_status.bridgePath` = đúng bridge giả người lái đưa (đối chứng âm: giả vắng
 *      ⇒ engine «missing», Tạo ⇒ ENGINE_MISSING — trang dừng ở đây).
 *   1. nháp khung đầu/cuối/tham chiếu sống qua đổi tab, trả đúng chỗ (M1a).
 *   2. lượt T2V · F2V · Tham chiếu qua nút Tạo THẬT — người lái đọc lệnh bridge giả đã nhận và soi:
 *      đầu vào của tab không hoạt động KHÔNG lọt xuống (M1b).
 *   3. ngăn Thư viện là modal: tiêu điểm vào ngăn, ⌘Return bị nhả, ⌘. huỷ lượt đang chạy, Esc
 *      đóng và trả tiêu điểm (M1c).
 *   4. nút mờ khi thiếu khung đầu / thiếu gói Ref2VA, có câu + nút Config Hub (M1d).
 *   5. hàng chờ 3 mục, bridge giả CHẾT giữa mục 2 ⇒ 2 hỏng BRIDGE_DIED, 3 xong; Thử lại ⇒ 2 xong (M1e).
 *   6. phóng to nguồn XOAY có thẻ: Lanczos ×2 và AI ×2 (người lái ffprobe file ra), trần 4× trên
 *      nguồn 4K, huỷ lượt AI giữa chừng (M2).
 *
 * KHÔNG `console.log`; kết quả nộp qua `tu_kiem_ket_qua` (cùng lý do ở đầu `doCove.tsx`).
 */
import React from 'react';
import { createRoot } from 'react-dom/client';

import { App } from '../App';
import { initUiScale } from '../lib/uiScale';
import { useStore as useHostStore } from '../store/useStore';
import { useStore as useMm } from '../minimax/store/useStore';
import { engineStatus } from '../minimax/host';
import { refreshModelStatus } from '../minimax/services/modelService';
import { loadUpscaleAiStatus, probeUpscaleSource } from '../minimax/services/upscaleService';
import { chayHangCho, thuLaiMucHangCho } from '../minimax/services/hangChoService';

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

const q = <T extends HTMLElement>(sel: string): T | null => document.querySelector<T>(sel);
const nut = (label: string): HTMLButtonElement | null =>
  [...document.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.getAttribute('aria-label') === label) ?? null;
const nutChu = (chu: string): HTMLButtonElement | null =>
  [...document.querySelectorAll<HTMLButtonElement>('button')].find((b) => (b.textContent ?? '').trim() === chu) ?? null;
const coChu = (chu: string): boolean => (document.body.textContent ?? '').includes(chu);
const ten = (p: string): string => p.split('/').pop() ?? p;

function phim(key: string, code: string): void {
  const dich = (document.activeElement as HTMLElement | null) ?? document.body;
  dich.dispatchEvent(new KeyboardEvent('keydown', { key, code, metaKey: true, bubbles: true, cancelable: true }));
}

interface NhanhDo {
  nhanh: string;
  path: string;
}

export async function chayDoMmGia(): Promise<void> {
  const core = await tauriCore();
  const t0 = performance.now();
  const buoc: Record<string, unknown> = {};
  const nop = async (): Promise<void> => {
    try {
      await core.invoke('tu_kiem_ket_qua', {
        json: JSON.stringify({ buoc, giay: Math.round((performance.now() - t0) / 100) / 10, moiTruong: { url: location.href } }),
      });
    } catch (e) {
      console.error('[MMGIA] không nộp được kết quả', e);
    }
  };
  try {
    const cauHinh = await core.invoke<{ fixtures: unknown }>('tu_kiem_cau_hinh');
    const ds = Array.isArray(cauHinh.fixtures) ? (cauHinh.fixtures as NhanhDo[]) : [];
    const fx = (n: string): string => {
      const p = ds.find((d) => d.nhanh === n)?.path;
      if (!p) throw new Error(`SKY_SELFTEST_FIXTURE thiếu nhánh «${n}»`);
      return p;
    };
    const doiChung = ds.find((d) => d.nhanh === 'doichung')?.path ?? null;

    const host = document.getElementById('root') ?? document.body.appendChild(document.createElement('div'));
    initUiScale();
    const i18n = await import('../lib/i18n');
    i18n.setLang('en');
    createRoot(host).render(React.createElement(React.StrictMode, null, React.createElement(App)));
    buoc.mount = await cho(() => host.querySelectorAll('*').length >= 50, 20_000);
    await ngu(800);
    useHostStore.getState().setWorkspace('minimax');
    await cho(() => useHostStore.getState().workspace === 'minimax', 5_000);
    const mm = useMm;
    await cho(() => mm.getState().engineStatus !== 'unknown', 15_000);
    await refreshModelStatus();
    await ngu(600);

    /* ── 0 · danh tính bridge ── */
    const tt = await engineStatus();
    buoc.engine = mm.getState().engineStatus;
    buoc.bridgePath = tt.bridgePath ?? null;
    buoc.fl2va = mm.getState().fl2vaState;
    buoc.ref2va = mm.getState().ref2vaState;

    const bamTab = async (chu: string): Promise<void> => {
      const tab = [...(document.querySelector('[aria-label="Generation mode"]')?.querySelectorAll<HTMLButtonElement>('button') ?? [])]
        .find((b) => (b.textContent ?? '').trim() === chu);
      tab?.click();
      await ngu(250);
    };
    const tao = async (prompt: string, xong: (s: string) => boolean, han = 30_000): Promise<string> => {
      mm.getState().setPrompt(prompt);
      await ngu(150);
      const n = q<HTMLButtonElement>('[data-minimax-tao]');
      if (!n || n.disabled) return `nut-mo:${n ? 'disabled' : 'vang'}`;
      n.click();
      await cho(() => xong(mm.getState().genStatus), han, 100);
      const s = mm.getState();
      return `${s.genStatus}${s.genError ? ':' + s.genError : ''}`;
    };

    if (doiChung !== null) {
      /* ĐỐI CHỨNG ÂM: bridge giả VẮNG. App phải đóng cửa — không rơi về bridge thật. */
      await bamTab('T2V');
      buoc.doiChungTao = await tao('Đối chứng âm: bridge giả vắng, lượt này phải bị từ chối.', (s) => s === 'error' || s === 'completed');
      return;
    }

    /* ── 1 · nháp khung đầu/cuối/tham chiếu qua đổi tab (M1a) ── */
    const [dau, cuoi, ref] = [fx('dau'), fx('cuoi'), fx('ref')];
    await bamTab('F2V');
    mm.getState().setFirstFrame(dau);
    mm.getState().setLastFrame(cuoi);
    await bamTab('Reference');
    mm.getState().addReference('image', ten(ref), ref);
    await bamTab('T2V');
    const s1 = mm.getState();
    buoc.t2vTrong = s1.firstFramePath === null && s1.lastFramePath === null && s1.references.length === 0;
    await bamTab('Upscale');
    await bamTab('F2V');
    const s2 = mm.getState();
    buoc.f2vTraLai = s2.firstFramePath === dau && s2.lastFramePath === cuoi && s2.wantEndFrame && s2.references.length === 0;
    buoc.f2vHienTen = coChu(ten(dau)) && coChu(ten(cuoi));
    await bamTab('Reference');
    const s3 = mm.getState();
    buoc.refTraLai = s3.references.length === 1 && s3.references[0]?.path === ref && s3.firstFramePath === null;
    buoc.refHienTen = coChu(ten(ref));

    /* ── 2 · lượt thật qua nút Tạo, bridge giả (M1b) — người lái đọc lệnh bridge đã nhận ── */
    const xongHayHong = (s: string) => s === 'completed' || s === 'error';
    await bamTab('T2V');
    buoc.taoT2v = await tao('iso-t2v: một con thuyền gỗ trên vịnh lúc bình minh.', xongHayHong);
    await bamTab('F2V');
    buoc.taoF2v = await tao('iso-f2v: máy quay lướt chậm qua khung đầu.', xongHayHong);
    await bamTab('Reference');
    buoc.taoRef = await tao('iso-ref: nhân vật trong ảnh tham chiếu bước ra phố.', xongHayHong);
    buoc.outputSauTao = mm.getState().genOutputPath;

    /* ── 3 · ngăn Thư viện modal + ⌘. (M1c) ── */
    await bamTab('T2V');
    mm.getState().setPrompt('TREO-GIA: lượt này đứng chờ cú huỷ bằng bàn phím.');
    await ngu(150);
    q<HTMLButtonElement>('[data-minimax-tao]')?.click();
    buoc.treoChay = await cho(() => mm.getState().genStatus === 'generating', 10_000);
    const nutMo = q<HTMLButtonElement>('[data-minimax-footer-expand]');
    nutMo?.focus();
    nutMo?.click();
    const ngan = (): HTMLElement | null => q<HTMLElement>('[role="dialog"][aria-modal="true"][data-minimax-library-drawer]');
    buoc.nganMo = await cho(() => ngan() !== null, 3_000, 50);
    await ngu(200);
    buoc.tieuDiemTrongNgan = !!ngan()?.contains(document.activeElement);
    const soTaoTruoc = mm.getState().history.length;
    phim('Enter', 'Enter'); // ⌘Return — modal phải NHẢ phím Tạo
    await ngu(400);
    buoc.taoBiNha = mm.getState().genStatus === 'generating' && mm.getState().history.length === soTaoTruoc;
    phim('.', 'Period'); // ⌘. — ngoại lệ duy nhất: huỷ lượt đang chạy
    buoc.huyPhim = await cho(() => mm.getState().genStatus === 'cancelled', 10_000, 50);
    buoc.huyGenTrangThai = mm.getState().genStatus;
    (document.activeElement as HTMLElement | null)?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }));
    buoc.nganDong = await cho(() => ngan() === null, 3_000, 50);
    await ngu(100);
    buoc.tieuDiemVe = document.activeElement === nutMo;

    /* ── 4 · nút mờ + lý do (M1d) ── */
    await bamTab('F2V');
    const ketNut = (): { tat: boolean; hub: boolean; hangCho: boolean } => ({
      tat: q<HTMLButtonElement>('[data-minimax-tao]')?.disabled === true,
      hub: nutChu('Open Config Hub') !== null,
      hangCho: nut('Add to queue')?.disabled === true,
    });
    mm.getState().setFirstFrame(null);
    await ngu(200);
    buoc.thieuKhungDau = { ...ketNut(), cau: coChu('Choose a start frame.') || coChu('There is an end frame but no start frame.') };
    mm.getState().setFirstFrame(dau);
    await bamTab('Reference');
    mm.getState().setPackageState('ref2va', 'notInstalled');
    await ngu(200);
    buoc.thieuRef2va = { ...ketNut(), cau: coChu('This mode needs the Reference Pack (Ref2VA).') };
    await refreshModelStatus();
    await ngu(300);
    buoc.ref2vaTraLai = mm.getState().ref2vaState === 'ready' && q<HTMLButtonElement>('[data-minimax-tao]')?.disabled === false;

    /* ── 5 · hàng chờ + bridge chết giữa mục 2 (M1e) ── */
    await bamTab('T2V');
    for (const p of ['hang-1: sóng vỗ bờ đá.', 'hang-2 CHET-GIA: bridge giả chết giữa mục này.', 'hang-3: mây trôi qua núi.']) {
      mm.getState().setPrompt(p);
      await ngu(150);
      nut('Add to queue')?.click();
      await ngu(600);
    }
    buoc.hangSoMuc = mm.getState().hangCho?.items.length ?? 0;
    buoc.hangChay = (await chayHangCho(true)) ?? 'ok';
    const muc = () => mm.getState().hangCho?.items ?? [];
    const hetViec = () => muc().length === 3 && muc().every((m) => ['done', 'failed', 'cancelled', 'interrupted'].includes(m.state));
    buoc.hangXong = await cho(hetViec, 60_000, 200);
    buoc.hangKetCuc = muc().map((m) => `${m.state}${m.errorCode ? ':' + m.errorCode : ''}`);
    buoc.hangTuDung = mm.getState().hangCho?.running === false;
    const hong = muc().find((m) => m.state === 'failed');
    if (hong) {
      buoc.thuLai = (await thuLaiMucHangCho(hong.id)) ?? 'ok';
      if (mm.getState().hangCho?.running === false) await chayHangCho(true);
      buoc.thuLaiXong = await cho(() => muc().find((m) => m.id === hong.id)?.state === 'done', 30_000, 200);
      buoc.hangKetCucSau = muc().map((m) => m.state);
    }
    await cho(() => mm.getState().genStatus !== 'generating', 10_000);

    /* ── 6 · phóng to (M2) ── */
    await bamTab('Upscale');
    await loadUpscaleAiStatus();
    const phong = async (nguon: string, engine: 'lanczos' | 'ai', han: number): Promise<Record<string, unknown>> => {
      const st = mm.getState();
      st.setUpscaleEngine(engine);
      st.setUpscaleFactor(2);
      st.setUpscaleSource(nguon);
      await probeUpscaleSource(nguon);
      await cho(() => mm.getState().upscaleSourceWidth !== null, 15_000);
      const khoNguon = `${mm.getState().upscaleSourceWidth}×${mm.getState().upscaleSourceHeight}`;
      await ngu(200);
      const n = nut('Enlarge the video');
      const sang = n !== null && !n.disabled;
      n?.click();
      await cho(() => ['completed', 'error', 'cancelled'].includes(mm.getState().upStatus), han, 200);
      const s = mm.getState();
      return { khoNguon, sang, engine: s.upscaleEngine, trangThai: `${s.upStatus}${s.upError ? ':' + s.upError : ''}`, ra: s.upOutputPath, khoRa: `${s.upOutputWidth}×${s.upOutputHeight}` };
    };
    buoc.aiSan = { coModel: mm.getState().upscaleAiCoModel, coEngine: mm.getState().upscaleAiCoEngine };
    buoc.phongLanczos = await phong(fx('xoay'), 'lanczos', 60_000);
    buoc.phongAi = await phong(fx('xoay'), 'ai', 240_000);
    // Nguồn «đã sinh»: file ra của bridge giả ở bước 2 — app đã gắn nhãn AI-generated lúc chốt (nhanai.rs).
    // Phóng AI nó phải GIỮ nhãn sinh và nối câu tăng cường (A24/T10) — không một lượt sinh thật nào.
    if (typeof buoc.outputSauTao === 'string') buoc.phongAiSinh = await phong(buoc.outputSauTao, 'ai', 240_000);

    // Trần 4× trên nguồn 4K: 3840×2160 ×4 vượt 8192 ⇒ nút mờ + câu; ×2 = 7680×4320 (hevc) bấm được.
    mm.getState().setUpscaleEngine('lanczos');
    mm.getState().setUpscaleSource(fx('k4'));
    await probeUpscaleSource(fx('k4'));
    await cho(() => mm.getState().upscaleSourceWidth !== null, 15_000);
    mm.getState().setUpscaleFactor(4);
    await ngu(250);
    buoc.tran4x = { nguon: `${mm.getState().upscaleSourceWidth}×${mm.getState().upscaleSourceHeight}`, tat: nut('Enlarge the video')?.disabled === true, cau: coChu('4× would exceed 8192 px') };
    mm.getState().setUpscaleFactor(2);
    await ngu(250);
    buoc.tran2xSang = nut('Enlarge the video')?.disabled === false;

    // Huỷ lượt AI giữa chừng: đợi tiến độ đầu rồi bấm Stop.
    mm.getState().setUpscaleEngine('ai');
    mm.getState().setUpscaleSource(fx('huy'));
    await probeUpscaleSource(fx('huy'));
    await cho(() => mm.getState().upscaleSourceWidth !== null, 15_000);
    await ngu(200);
    nut('Enlarge the video')?.click();
    buoc.huyDaChay = await cho(() => mm.getState().upStatus === 'running' && (mm.getState().upPercent ?? 0) > 0, 120_000, 100);
    buoc.huyRa = mm.getState().upOutputPath;
    nutChu('Stop')?.click();
    buoc.huyXong = await cho(() => mm.getState().upStatus === 'cancelled', 20_000, 100);
    buoc.huyTrangThai = `${mm.getState().upStatus}${mm.getState().upError ? ':' + mm.getState().upError : ''}`;
    // Mốc giờ TƯỜNG (người lái so với mẫu cây tiến trình của nó) + 3 s để nó thấy cây đã sạch.
    buoc.huyLuc = Date.now();
    await ngu(3_000);
  } catch (e) {
    buoc.loi = e instanceof Error ? `${e.message}\n${e.stack ?? ''}` : String(e);
  } finally {
    await nop();
  }
}
