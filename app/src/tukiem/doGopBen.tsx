/**
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * B-T1 TRONG BẢN CÀI — `?kichban=gopben` (25/09/2026). Lõi đo ở `gopBen.ts`; file này chỉ dựng MÔI TRƯỜNG THẬT.
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 *
 * Người lái (`scripts/tukiem/chay-do-gopben.mjs`, gate `check:design:gopben:app`) mở bản cài HAI lần với cùng
 * `SKY_SELFTEST_HO_SO` (hồ sơ tự kiểm bền, dùng một lần rồi xoá) và mỗi lần một engine Python ĐÓNG GÓI trong chính
 * `.app` ấy (HOME tạm ⇒ `imported/` nằm trong sân tạm, không đụng dữ liệu thật của Boss). Chế độ tự kiểm không tự
 * spawn engine (`tukiem.rs` quyết định A — seal codesign), nên người lái spawn đúng shim của payload và đưa URL
 * qua `SKY_SELFTEST_FIXTURE`, cùng khuôn `rthieusuat`.
 *
 * MOUNT `<App>` THẬT (StrictMode như `main.tsx`): lượt 2 phải khôi phục phiên bằng ĐÚNG effect mount của App
 * (`initRetouchSessionPersistence` → `initDesignSessionPersistence`) — không gọi tay một hàm khôi phục nào.
 *
 * MÔI TRƯỜNG: `convertFileSrc` thật · `docFilePhien` thật (app-data của hồ sơ) · `docDuongDan` (asset:) · Rust
 * `read_text_file` qua `pick.droppedPaths` · `setBaseUrl` sang cổng chết cho ca «engine vắng» · `startExport` thật
 * ra thư mục tạm · `cutoutViaEngine` thật. `fetch` chỉ được BỌC ĐẾM lượt `POST /import`, không chặn gì.
 */
import React from 'react';
import { createRoot } from 'react-dom/client';

import { App } from '../App';
import { cutoutViaEngine } from '../components/panels/DesignPanel';
import { isJobTerminal, prepareMatte, setBaseUrl } from '../lib/api';
import { droppedPaths } from '../lib/pick';
import { docDuongDan } from '../lib/psd/nhapPsd';
import { DESIGN_SESSION_FILE } from '../lib/designSession';
import { docFilePhien } from '../lib/sessionPersist';
import { initUiScale } from '../lib/uiScale';
import { retouchRestoreDone, useStore } from '../store/useStore';
import { gopBenPha1, gopBenPha2, type KetQuaXuat, type MocGopBen, type MoiTruongGopBen } from './gopBen';

interface NhanhGopBen {
  nhanh: 'gopben';
  pha: 1 | 2;
  engineUrl: string;
  /** Sân tạm của người lái (trong phạm vi `asset:` — `/private/tmp/**`) — nơi lượt xuất ghi file. */
  thuMuc: string;
  /** Đường dẫn trong sân mà KHÔNG có file (người lái cấp — trang không tự ghép đường dẫn). */
  khongCo: string;
  /** Thư mục xuất trong sân. */
  xuat: string;
  /** Lượt 1: file `.psd` mẫu trên đĩa. */
  psd?: string;
  /** Lượt 2: JSON mốc của lượt 1 (người lái ghi), file dự án đã lưu và bản hỏng của nó. */
  moc?: string;
  duAn?: string;
  duAnHong?: string;
  nhipTim?: string;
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

let urlNhip = '';
function nhip(chu: string): void {
  if (!urlNhip) return;
  try {
    void fetch(`${urlNhip}?${encodeURIComponent(chu)}`, { mode: 'no-cors', cache: 'no-store' }).catch(() => undefined);
  } catch {
    /* chỉ là nhịp tim */
  }
}

/** Mời cửa sổ ra trước — CÓ HẠN (một promise IPC treo không ném gì để bắt; bài học `rthieusuat` 18/09). */
async function danhThucCuaSo(hanMs = 8000): Promise<string> {
  const t0 = performance.now();
  try {
    const xong = (async () => {
      const w = await import(/* @vite-ignore */ '@tauri-apps/api/window');
      const cs = w.getCurrentWindow();
      await cs.show();
      await cs.unminimize();
      await cs.setFocus();
      return 'ok';
    })();
    return `${await Promise.race([xong, ngu(hanMs).then(() => 'HẾT HẠN')])} ${Math.round(performance.now() - t0)} ms`;
  } catch (e) {
    return `hỏng (${e instanceof Error ? e.message : String(e)})`;
  }
}

/** Bọc `fetch` để ĐẾM `POST …/import` — không đổi request, không đổi response. */
function demImport(): () => number {
  let n = 0;
  const goc = window.fetch.bind(window);
  window.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
    const u = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (/\/import(?:\?|$)/.test(u) && (init?.method ?? 'GET').toUpperCase() === 'POST') n += 1;
    return goc(input, init);
  }) as typeof window.fetch;
  return () => n;
}

export async function chayDoGopBen(): Promise<void> {
  const core = await import(/* @vite-ignore */ '@tauri-apps/api/core');
  const nop = async (kq: unknown): Promise<void> => {
    try {
      await core.invoke('tu_kiem_ket_qua', { json: JSON.stringify(kq) });
    } catch (e) {
      console.error('[gopben] không nộp được kết quả', e);
    }
  };
  const t0 = performance.now();
  const loiCuaSo: string[] = [];
  const moiTruong: Record<string, unknown> = { url: location.href, webkit: /AppleWebKit/.test(navigator.userAgent) && !/Chrome/.test(navigator.userAgent) };
  try {
    const cauHinh = await core.invoke<{ fixtures: unknown; ban: string; release: boolean }>('tu_kiem_cau_hinh');
    moiTruong.ban = cauHinh.ban;
    moiTruong.release = cauHinh.release;
    const fx = (Array.isArray(cauHinh.fixtures) ? (cauHinh.fixtures as NhanhGopBen[]) : []).find((f) => f.nhanh === 'gopben');
    if (!fx?.engineUrl || !fx.khongCo || !fx.xuat || (fx.pha !== 1 && fx.pha !== 2)) throw new Error('SKY_SELFTEST_FIXTURE cần {nhanh:"gopben", pha, engineUrl, khongCo, xuat}');
    urlNhip = fx.nhipTim ?? '';
    window.addEventListener('error', (e) => {
      loiCuaSo.push(`error: ${e.message}`);
      nhip(`LỖI CỬA SỔ: ${e.message}`);
    });
    window.addEventListener('unhandledrejection', (e) => {
      loiCuaSo.push(`rejection: ${String((e as PromiseRejectionEvent).reason)}`);
      nhip(`REJECTION: ${String((e as PromiseRejectionEvent).reason)}`);
    });
    nhip(`trang chạy · lượt ${fx.pha}`);
    setBaseUrl(fx.engineUrl);
    const soImport = demImport();

    const host = document.getElementById('root') ?? document.body.appendChild(document.createElement('div'));
    moiTruong.moiCuaSo = await danhThucCuaSo();
    initUiScale();
    createRoot(host).render(React.createElement(React.StrictMode, null, React.createElement(App)));
    moiTruong.mount = await cho(() => host.querySelectorAll('*').length >= 50, 20_000);
    nhip(`mount ${String(moiTruong.mount)}`);
    moiTruong.engineOk = await cho(() => ['ok', 'degraded'].includes(String(useStore.getState().healthState)), 90_000, 200);
    nhip(`engine ${String(moiTruong.engineOk)} (${String(useStore.getState().healthState)})`);
    if (!moiTruong.engineOk) throw new Error(`engine đóng gói không sẵn sàng (${String(useStore.getState().healthState)})`);
    /* Khôi phục phiên do CHÍNH effect mount của <App> chạy — ở đây chỉ chờ cổng Retouch mở (cổng design đứng sau nó). */
    await Promise.race([retouchRestoreDone, ngu(30_000)]);
    await ngu(600);

    const moi: MoiTruongGopBen = {
      ten: 'ban-cai',
      hoSoMoi: fx.pha === 1,
      duongKhongCo: fx.khongCo,
      convertFileSrc: (p) => core.convertFileSrc(p),
      docPhien: async () => (await docFilePhien(DESIGN_SESSION_FILE)).text,
      docTep: (p) => docDuongDan(p),
      moTepDuAn: async (p) => (await droppedPaths([p])).projects[0] ?? null,
      engineVang: (vang) => setBaseUrl(vang ? 'http://127.0.0.1:9' : fx.engineUrl),
      tachNen: (src) => cutoutViaEngine(src),
      /* CÙNG câu hỏi `/matte` mà `cutoutViaEngine` hỏi đầu tiên: `ready:false` ⇒ ⊘ «engine không tách được», mọi hỏng
         sau đó ⇒ ✗. Khác đường dẫn với lượt import bên trong `cutoutViaEngine` (cache matte theo đường dẫn) nên
         BiRefNet chạy thêm MỘT lượt trên ảnh 512×384 — model đã nạp, vài giây trong hạn 420 s. */
      sanSangTachNen: async (p) => {
        const s = await prepareMatte(p);
        return s.ready ? null : s.reason || 'matte-not-ready';
      },
      soImport,
      nhip,
      xuat: async (ids): Promise<KetQuaXuat> => {
        const s = useStore.getState();
        s.setOutputDir(fx.xuat);
        s.setExportSettings({ format: 'png', size: 'medium', withDesign: true });
        const jobCu = useStore.getState().job;
        await s.startExport(ids);
        /* `startExport` từ chối sớm (lô rỗng, đang có lô khác) ⇒ không có job mới — trả ngay, không ngồi chờ hạn.
           Lỗi ném TRƯỚC khi có job (design dựng hỏng…) ⇒ `state: 'failed'`, `id` rỗng — cũng là trạng thái cuối. */
        if (useStore.getState().job !== jobCu) {
          await cho(() => {
            const j = useStore.getState().job;
            return !!j && isJobTerminal(j.state);
          }, 180_000, 200);
        }
        const j = useStore.getState().job;
        const cuoi = j && j !== jobCu ? j : null;
        return {
          trangThai: cuoi?.state ?? 'khong-co-job',
          loi: cuoi?.error ?? null,
          outputs: (cuoi?.outputs ?? []).map((o) => ({ output: o.output, width: o.width, height: o.height })),
        };
      },
    };

    if (fx.pha === 1) {
      if (!fx.psd) throw new Error('lượt 1 cần `psd`');
      const { bang, moc } = await gopBenPha1(moi, { psd: fx.psd });
      nhip('lượt 1 xong — nộp');
      await nop({ ok: bang.every((h) => !h.loi), pha: 1, giay: Math.round((performance.now() - t0) / 100) / 10, moiTruong, loiCuaSo, bang, moc });
    } else {
      if (!fx.moc || !fx.duAn || !fx.duAnHong) throw new Error('lượt 2 cần `moc`, `duAn`, `duAnHong`');
      const moc = (await (await fetch(core.convertFileSrc(fx.moc))).json()) as MocGopBen;
      const bang = await gopBenPha2(moi, { moc, duAn: fx.duAn, duAnHong: fx.duAnHong });
      nhip('lượt 2 xong — nộp');
      await nop({ ok: bang.every((h) => !h.loi), pha: 2, giay: Math.round((performance.now() - t0) / 100) / 10, moiTruong, loiCuaSo, bang });
    }
  } catch (e) {
    nhip(`NÉM: ${e instanceof Error ? e.message : String(e)}`);
    await nop({ ok: false, loi: String(e instanceof Error ? (e.stack ?? e.message) : e), moiTruong, loiCuaSo });
  }
}
