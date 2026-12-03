/**
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 * THƯỚC ĐO HIỆU SUẤT RETOUCH TRÊN BẢN CÀI — `?kichban=rthieusuat` (17/09)
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 *
 * Người lái: `scripts/tukiem/chay-do-hieusuat.mjs --retouch`. MŨI ĐO, không phải cổng.
 *
 * Câu hỏi: kéo một thanh trượt trên công thức THẬT của Boss (ảnh 44,8 MP, màu + LUT + mụn + da +
 * bóp mặt) thì mắt thấy bao nhiêu khung trong lúc kéo, khung đầu về sau bao lâu, buông tay bao
 * lâu thì chốt — đo TỪ `setParam` TỚI `afterUrl` đổi trên chính `<img>` của Viewer, trong
 * WKWebView của bản cài, với engine Python THẬT. Số của engine (`lastRenderMs`) ghi kèm để tách
 * phần app/truyền tải khỏi phần tính.
 *
 * Chế độ tự kiểm KHÔNG spawn engine (tukiem.rs) — người lái tự chạy engine của repo và đưa URL
 * qua fixture; trang gọi `setBaseUrl` TRƯỚC khi mount để mọi `baseUrl()` đều trỏ về đó.
 */
import React from 'react';
import { createRoot } from 'react-dom/client';

import { App } from '../App';
import { initUiScale } from '../lib/uiScale';
import { setBaseUrl } from '../lib/api';
import { useStore } from '../store/useStore';
import { parseRetouchSessionDoc } from '../lib/sessionPersist';
import { docLutKeo, theoDoiLutKeo } from '../lib/lutKeo';
import { docSoDoPreview, laKhungTam } from '../retouch/preview/usePreviewScheduler';
import { defaultParams, mergeParams, type ParamPath, type SectionId } from '../lib/types';
import { getLang, translate } from '../lib/i18n';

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
/**
 * Mời cửa sổ ra trước. CÓ HẠN, và hạn ấy là bắt buộc (CORE-01, 18/09): ba lượt native 03:29–03:54
 * treo ở ĐÂY — nhịp tim dừng ngay sau `trang chạy`, tức trước dòng `mount …` kế tiếp — và người lái
 * ngồi hết 410 s rồi 480 s mà không có một chữ nào nói vì sao. `try/catch` KHÔNG bắt được ca này:
 * lỗi duy nhất có thể xảy ra là một promise IPC KHÔNG BAO GIỜ resolve (cửa sổ không được phép hiện:
 * màn khoá / máy ngủ / `sandbox_extension_issue_file_to_process failed` như trong `native-C1.out`),
 * và một promise treo thì không ném gì để mà bắt. Đua với đồng hồ, rồi ĐI TIẾP: lời mời hỏng chỉ
 * làm phép đo ít tin cậy hơn — và cửa «đồng hồ có bị bóp không» ngay sau đó bắt đúng ca ấy và ném
 * ra với tên nguyên nhân. Treo thì KHÔNG đo được gì cả.
 */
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
    const ra = await Promise.race([xong, ngu(hanMs).then(() => 'HẾT HẠN')]);
    return `${ra} ${Math.round(performance.now() - t0)} ms`;
  } catch (e) {
    return `hỏng (${e instanceof Error ? e.message : String(e)}) ${Math.round(performance.now() - t0)} ms`;
  }
}
interface NhanhDo {
  engineUrl: string;
  /** Phiên Retouch (định dạng `RetouchSessionDoc`) — ảnh + công thức thật. */
  phien: unknown;
  anhB: string;
  /** CORE-01 (18/09): chạy KỊCH BẢN DÀI (3 ảnh · ~50 thao tác trộn · A→B→C→A · undo/redo) thay cho năm cú kéo. */
  dai?: boolean;
  anhC?: string;
  /** URL nhịp tim của người lái (cùng cơ chế với thước đo Fast Cut): trang bắn một dòng mỗi bước để lượt treo không mù. */
  nhipTim?: string;
  /** B1 (19/09): công tắc tầng tương tác cho cả lượt (`--tuongtac=` của người lái) — '0' = đối chứng khổ nét. */
  tuongTac?: string;
  /** 25/09 (giật slider 2.8): MA TRẬN trên phiên THẬT của Boss (`--matran` của người lái) — xem `kichBanMaTran`. */
  matran?: boolean;
  /** 25/09: CHỈNH TĂNG DẦN từ công thức bản 6 trắng (`--tangdan`) — xem `kichBanTangDan`. */
  tangdan?: boolean;
  /** 25/09 (`--tangdan`): công thức ĐÍCH của ảnh A (bản lưu của Boss) — phiên nạp ảnh A ở công thức trắng bản 6. */
  dich?: unknown;
  /** Làn RP 26/09 (`--ondinh`, TAY-A11): pha rảnh ≥ 120 s cuối ma trận — xem `kiemOnDinh`. */
  ondinh?: boolean;
  /** Làn RP 26/09 (`--dongkep`, TAY-A18): dòng kẹp gọn + nút gợi ý câu lệnh xoá vật trên trang — xem `kiemDongKep`. */
  dongkep?: boolean;
}

/* ── SỔ REQUEST (CORE-01, 18/09) — nghe `fetch` của chính trang: mỗi `/preview` ghi giờ đi/về + meta engine khai
   (ms · lamaPending · khongDoi · cacheHit · từng-bước `buoc` khi engine chạy `RETOUCH_DO_BUOC=1`), mỗi `/lama-wait`
   ghi đã ngủ bao lâu. Store chỉ giữ `lastRenderMs` của khung CUỐI nên trước đây không tách được «khung chốt» khỏi
   «khung ghép LaMa», cũng không thấy các lượt hỏi-lại vô ích. Chỉ ĐỌC header — không clone, không đụng thân. */
interface Goi {
  /** B1 (19/09): thêm `am` (`/lam-am-tuong-tac`), `an` (`/analyze`), `khac` (mọi route engine khác) — để A→B→A nói
   *  được «engine đang làm gì» lúc đổi ảnh, không chỉ `/preview`. */
  loai: 'preview' | 'cho' | 'am' | 'an' | 'lut' | 'khac'; t0: number; t1: number; duong?: string;
  gui?: { chot?: boolean; lamaPoll?: boolean; khongDem?: boolean };
  meta?: Record<string, unknown>; byte?: number; loi?: string;
  /* 25/09 (ma trận): GIÁ TRỊ của thanh đang kéo mang trong thân yêu cầu (nối khung hiện ↔ lúc nhập), ẢNH của yêu cầu
     (khung của ảnh cũ không được đè ảnh mới), khổ/tầng xin, trạng thái HTTP, và THÂN THÔ của yêu cầu CHỐT (dựng lại
     đúng khung ấy để so byte với khung đang hiện). */
  gtKeo?: number | null; anh?: string; maxSize?: number; tuongTacGui?: number; trangThai?: number; than?: string;
}
const goi: Goi[] = [];
function theoDoiFetch(): void {
  const goc = window.fetch.bind(window);
  /* Lượt dựng lại để KIỂM khung đúng (ma trận 25/09) đi đường gốc — không lẫn vào sổ yêu cầu của app. */
  (window as unknown as { __fetchGoc?: typeof fetch }).__fetchGoc = goc;
  window.fetch = (async (vao: RequestInfo | URL, init?: RequestInit) => {
    const u = String(typeof vao === 'string' || vao instanceof URL ? vao : vao.url);
    const laPreview = /\/preview(\?|$)/.test(u);
    const laCho = u.includes('/lama-wait');
    const laEngine = /^https?:\/\/127\.0\.0\.1:\d+\//.test(u) && !u.includes('/nhip');
    if (!laPreview && !laCho && !laEngine) return goc(vao, init);
    const laLut = u.includes('/preview-lut');
    const loai: Goi['loai'] = laPreview ? 'preview' : laCho ? 'cho' : laLut ? 'lut' : u.includes('/lam-am-tuong-tac') ? 'am' : u.includes('/analyze') ? 'an' : 'khac';
    const muc: Goi = { loai, t0: performance.now(), t1: -1, ...(loai === 'khac' ? { duong: u.replace(/^https?:\/\/[^/]+/, '').slice(0, 40) } : {}) };
    if ((laPreview || laLut) && typeof init?.body === 'string') {
      try {
        const b = JSON.parse(init.body) as Record<string, unknown>;
        if (laPreview) muc.gui = { chot: b.chot === true, lamaPoll: b.lamaPoll === true, khongDem: b.khongDem === true };
        if (keoDuong) muc.gtKeo = soTai(b.params, keoDuong);
        if (typeof b.path === 'string') muc.anh = b.path;
        if (typeof b.maxSize === 'number') muc.maxSize = b.maxSize;
        if (typeof b.tuongTac === 'number') muc.tuongTacGui = b.tuongTac;
        if (laPreview && b.chot === true) muc.than = init.body;
      } catch { /* thân lạ: bỏ */ }
    }
    goi.push(muc);
    try {
      const tra = await goc(vao, init);
      muc.t1 = performance.now();
      const h = tra.headers.get('X-Retouch-Meta');
      if (h) { try { muc.meta = JSON.parse(h) as Record<string, unknown>; } catch { /* meta hỏng: bỏ */ } }
      muc.byte = Number(tra.headers.get('Content-Length') ?? -1);
      muc.trangThai = tra.status;
      return tra;
    } catch (e) {
      muc.t1 = performance.now();
      muc.loi = e instanceof Error ? e.name : String(e);
      throw e;
    }
  }) as typeof window.fetch;
}
/** Đường tham số đang bị kéo (ma trận 25/09) — `theoDoiFetch` đọc giá trị của nó trong thân mỗi `/preview` · `/preview-lut`. */
let keoDuong: string | null = null;
function soTai(goc: unknown, duong: string): number | null {
  let x: unknown = goc;
  for (const k of duong.split('.')) { if (!x || typeof x !== 'object') return null; x = (x as Record<string, unknown>)[k]; }
  return typeof x === 'number' ? x : null;
}
/** Các request rơi trong [tu, den] — dạng gọn cho JSON kết quả, giờ tính từ `moc`. */
function goiTrong(tu: number, den: number, moc: number): unknown[] {
  return goi.filter((g) => g.t0 >= tu && g.t0 <= den).map((g) => ({
    loai: g.loai, diMs: Math.round(g.t0 - moc), veMs: g.t1 >= 0 ? Math.round(g.t1 - moc) : null, ...(g.gui ?? {}), ...(g.loi ? { loi: g.loi } : {}),
    ...(g.duong ? { duong: g.duong } : {}),
    ...(g.loai === 'preview' ? {
      engineMs: g.meta?.ms ?? null, lamaPending: g.meta?.lamaPending ?? null, khongDoi: g.meta?.khongDoi ?? null, byte: g.byte ?? null,
      cacheHit: g.meta?.cacheHit ?? null, portraitHit: g.meta?.portraitHit ?? null, lamaMoc: g.meta?.lamaMoc ?? null,
      ...(g.meta?.buoc ? { buoc: g.meta.buoc, msRender: g.meta.msRender, msJpeg: g.meta.msJpeg } : {}),
    } : {}),
  }));
}

/* NHỊP TIM (18/09): trang tự kiểm không có stdout — lượt native 03:31 treo 410 s mà không ai biết ở bước nào. Trang
   bắn một dòng mỗi bước về máy nhịp của người lái (`fx.nhipTim`), người lái LUÔN ghi chúng vào file .log cạnh kết quả. */
let urlNhipTim = '';
function nhip(chu: string): void {
  if (!urlNhipTim) return;
  try { void fetch(`${urlNhipTim}?${encodeURIComponent(chu)}`, { mode: 'no-cors', cache: 'no-store' }).catch(() => {}); } catch { /* chỉ là nhịp tim */ }
}

/**
 * BA NHỊP «TÔI CÒN SỐNG KHÔNG», bắn ngay sau một bước đáng ngờ (CORE-01 phần 2, 18/09).
 *
 * Lượt native 19:28 chết đúng sau `render(<App>)` và im 415 s — nhịp tim nói được CHỖ nhưng chưa nói
 * được KIỂU chết, mà ba kiểu đòi ba cách chữa khác hẳn nhau:
 *   · `vi:` (microtask) im  ⇒ LUỒNG CHÍNH BỊ CHẶN (vòng lặp vô hạn / render loop) — lỗi của mã.
 *   · `vi:` có, `hen:` (setTimeout 0) im ⇒ ĐỒNG HỒ BỊ ĐÓNG BĂNG: WebKit treo trang vì cửa sổ không
 *     hiện (đúng lượt này `cs.show()` bị ACL từ chối) — lỗi của môi trường/quyền, mã không sai.
 *   · Cả ba có ⇒ bước sau mới là chỗ chết.
 * Kèm `hienThi`/`coFocus`/`khoCuaSo`: một cửa sổ 0×0 hoặc `hidden` là lời khai thẳng, khỏi đoán.
 */
function nhipSong(moc: string): void {
  nhip(`${moc} · hiện ${document.visibilityState} · focus ${document.hasFocus()} · cửa sổ ${window.innerWidth}×${window.innerHeight}`);
  queueMicrotask(() => nhip(`${moc} · vi: luồng chính CÒN CHẠY`));
  setTimeout(() => nhip(`${moc} · hen: setTimeout CÒN CHẠY`), 0);
  requestAnimationFrame(() => nhip(`${moc} · raf: khung vẽ CÒN CHẠY`));
}

/** Sổ áp khung: mỗi lần `afterUrl` của ảnh đang chọn đổi = một khung MỚI lên `<img>`. `tam` (B1) = khung TƯƠNG TÁC. */
interface Ap { t: number; engineMs: number | null; tVe: number; lut?: true; tam?: boolean }
/** Lệnh VẼ đã xong trên màn: `lut` = lớp kéo màu vẽ thành công (đếm `data-so-lan-ve`), `anh` = `<img>` after đã decode + một rAF.
 *  `tam` (B1, 19/09): khung ẢNH vừa vẽ là khung TẠM (khung tương tác) hay khung NÉT — gắn theo blob URL. */
interface Ve { t: number; loai: 'lut' | 'anh'; tam?: boolean;
  /* 25/09: `sau` = ảnh vừa vẽ ĐÚNG là `afterUrl` của ảnh đang chọn (không phải ảnh Trước / B′ / thumbnail); `lopLut` = lệnh vẽ
     đến từ LỚP KÉO MÀU thật (`data-lop-lut-keo`), không phải lớp cảnh báo cháy sáng cũng đếm `data-so-lan-ve`. */
  sau?: boolean; lopLut?: boolean; src?: string }
const ve: Ve[] = [];
/** Làn RP (26/09, R3 · `sangB` hai mode): ms từ `t` tới lần VẼ THẬT đầu tiên của ảnh After sau mốc `dauVe` — dấu `t` của
 *  sổ `ve` (rAF sau `decode`), không phải lúc vòng `cho(…, 30)` nhìn thấy nó. Đo bằng giờ thăm dò làm `sangB` nhảy hai
 *  mode 61–64 ↔ 92–95 ms (đúng một nhịp thăm dò 30 ms, chốt 54–71 < khung) trong khi engine vẽ B 17–30 ms ở cả 13 vết. */
function msVeDau(dauVe: number, t: number): number {
  const v = ve.slice(dauVe).find((x) => x.loai === 'anh' && x.sau);
  return (v ? v.t : performance.now()) - t;
}
const ap: Ap[] = [];
const dispatch: number[] = [];
function theoDoiStore(): void {
  let urlTruoc: string | null | undefined;
  let phaTruoc = '';
  useStore.subscribe((s) => {
    const p = s.photoId ? s.photos[s.photoId] : null;
    const url = p?.afterUrl;
    if (url && url !== urlTruoc) {
      const t = performance.now();
      const muc: Ap = { t, engineMs: (p as any)?.lastRenderMs ?? null, tVe: -1, tam: laKhungTam(url) };
      ap.push(muc);
      requestAnimationFrame(() => { muc.tVe = performance.now(); });
    }
    urlTruoc = url;
    const pha = s.previewState.phase;
    if (pha === 'rendering' && phaTruoc !== 'rendering') dispatch.push(performance.now());
    phaTruoc = pha;
  });
  /* VẼ XONG (R4, review 17/09): thông báo store/LUT chỉ nói «có dữ liệu mới», không nói «đã lên màn».
     Lớp kéo màu tăng `data-so-lan-ve` SAU một lệnh vẽ thành công; ảnh `after` được coi là lên màn khi
     `<img>` mang đúng `src` mới đã `decode()` xong + một rAF. Vẫn chưa phải bằng chứng compositor đã trình,
     nhưng không còn đếm những thứ chưa hề được vẽ. */
  const quanSat = new MutationObserver((ds) => {
    for (const d of ds) {
      const el = d.target as HTMLElement;
      if (d.attributeName === 'data-so-lan-ve') ve.push({ t: performance.now(), loai: 'lut', lopLut: el.hasAttribute('data-lop-lut-keo') });
      else if (d.attributeName === 'src' && el instanceof HTMLImageElement && el.alt && el.src.startsWith('blob:')) {
        const src = el.src;
        const tam = laKhungTam(src);
        const st0 = useStore.getState();
        const sau = !!st0.photoId && st0.photos[st0.photoId]?.afterUrl === src;
        void el.decode().catch(() => {}).then(() => requestAnimationFrame(() => { if (el.src === src) ve.push({ t: performance.now(), loai: 'anh', tam, sau, src }); }));
      }
    }
  });
  quanSat.observe(document.documentElement, { subtree: true, attributes: true, attributeFilter: ['data-so-lan-ve', 'src'] });
  // Khung LUT kéo màu (17/09): một LUT mới lên canvas cũng là một khung mới trước mắt.
  let lutTruoc = docLutKeo();
  theoDoiLutKeo(() => {
    const l = docLutKeo();
    if (l && l !== lutTruoc) {
      const muc: Ap = { t: performance.now(), engineMs: l.engineMs, tVe: -1, lut: true };
      ap.push(muc);
      requestAnimationFrame(() => { muc.tVe = performance.now(); });
    }
    lutTruoc = l;
  });
}
function batDoKhe(): () => { kheMax: number; nhip: number; khe50: number } {
  let dung = false; let truoc = -1; let kheMax = 0; let nhip = 0; let khe50 = 0;
  const lap = (t: number) => {
    if (dung) return;
    nhip += 1;
    if (truoc >= 0) { const k = t - truoc; if (k > kheMax) kheMax = k; if (k > 50) khe50 += 1; }
    truoc = t; requestAnimationFrame(lap);
  };
  requestAnimationFrame(lap);
  return () => { dung = true; return { kheMax: Math.round(kheMax), nhip, khe50 }; };
}
const trungVi = (ds: number[]) => { if (!ds.length) return -1; const s = [...ds].sort((a, b) => a - b); return Math.round(s[Math.floor(s.length / 2)]); };
/** Phân vị kiểu «nearest-rank» (B1): p95 của 13 khoảng là khoảng lớn thứ 13 — không nội suy, không làm đẹp số. */
const phanVi = (ds: number[], q: number) => { if (!ds.length) return -1; const s = [...ds].sort((a, b) => a - b); return Math.round(s[Math.min(s.length - 1, Math.ceil(q * s.length) - 1)]); };

/**
 * Đợi tới khi ĐÃ CHỐT THẬT: scheduler idle · KHÔNG còn «đang vá» · không có khung mới trong `langMs`.
 *
 * SỬA 18/09 (CORE-01 · C, cùng loại với F19-03): bản 1.9 chỉ hỏi «idle + 900 ms lặng». Lượt hỏi-lại LaMa không bật
 * `rendering`, nên khung GHÉP về sau > 900 ms bị bỏ sót — `retouch-1.9-san-restore.json` tự tố: K2_da có
 * `engineMs=[522,401]` với `veDauMs=29`, tức khung ghép của K1 rơi 29 ms VÀO cú kéo K2; chốt thật của ca Restore
 * ~3,5 s chứ không phải 2,55 s. Nay `previewRefining` (store) nói thẳng «khung đang hiện còn là bản tạm», thước đo
 * chờ đúng cờ ấy. Hết `hanMs` mà chưa chốt ⇒ đếm vào `chotHetHan` — con số chốt của lượt ấy KHÔNG đáng tin.
 */
let chotHetHan = 0;
async function doiChot(langMs = 900, hanMs = 20000): Promise<number> {
  const t0 = performance.now();
  while (performance.now() - t0 < hanMs) {
    const cuoi = ap[ap.length - 1];
    const st = useStore.getState();
    const yen = st.previewState.phase === 'idle' && !st.previewRefining;
    if (yen && (!cuoi || performance.now() - cuoi.t > langMs)) return cuoi?.tVe ?? -1;
    await ngu(30);
  }
  chotHetHan += 1;
  const st = useStore.getState();
  nhip(`doiChot HẾT HẠN ${hanMs} ms — pha ${st.previewState.phase} · đang vá ${st.previewRefining}`);
  return ap[ap.length - 1]?.tVe ?? -1;
}

/** KÉO một thanh 2 s ở 120 Hz rồi buông — đúng nhịp `<input type=range>` của Slider. */
async function keo(duong: ParamPath, tu: number, den: number, giay = 2, hz = 120) {
  nhip(`kéo ${duong} ${tu}→${den}`);
  await doiChot(600, 8000);
  const dauAp = ap.length;
  const dauVe = ve.length;
  const dauDispatch = dispatch.length;
  const dungKhe = batDoKhe();
  const buoc = Math.round(giay * hz);
  const tBatDau = performance.now();
  for (let k = 1; k <= buoc; k += 1) {
    useStore.getState().setParam(duong, (tu + ((den - tu) * k) / buoc) as never, 'drag');
    await ngu(1000 / hz);
  }
  const tBuong = performance.now();
  useStore.getState().setParam(duong, den as never, 'commit');
  const tChot = await doiChot();
  const khe = dungKhe();
  const moi = ap.slice(dauAp);
  const khiKeo = moi.filter((a) => a.t <= tBuong);
  const khoang: number[] = [];
  for (let i = 1; i < khiKeo.length; i += 1) khoang.push(khiKeo[i].t - khiKeo[i - 1].t);
  const sauBuong = moi.filter((a) => a.t > tBuong);
  const tCuoi = performance.now();
  /* B1 (19/09) — NHỊP ẢNH ĐÃ VẼ THẬT trong lúc kéo: mọi khung ẢNH (`<img>` after decode xong + một rAF) có t ≤ buông,
     khoảng nối tiếp tính TỪ LÚC BẮT ĐẦU KÉO (khoảng đầu = độ trễ khung đầu), rồi p50/p95/max. Mỗi khung mang cờ tạm/nét
     — khung tạm mà không có khung NÉT theo sau khi buông là lỗi (`cuoiLaNet`). Không đếm lệnh xin, không đếm nấc thanh. */
  const veAnh = ve.slice(dauVe).filter((v) => v.loai === 'anh');
  const veAnhKeo = veAnh.filter((v) => v.t <= tBuong);
  const khoangVe: number[] = [];
  for (let i = 0; i < veAnhKeo.length; i += 1) khoangVe.push(veAnhKeo[i].t - (i === 0 ? tBatDau : veAnhKeo[i - 1].t));
  const khoangGiua = khoangVe.slice(1);
  const veCuoi = veAnh[veAnh.length - 1];
  const nhipVe = {
    soKhung: veAnhKeo.length, soTam: veAnhKeo.filter((v) => v.tam).length, soNet: veAnhKeo.filter((v) => !v.tam).length,
    dauMs: khoangVe[0] !== undefined ? Math.round(khoangVe[0]) : null,
    khoangP50: phanVi(khoangGiua, 0.5), khoangP95: phanVi(khoangGiua, 0.95),
    khoangMax: khoangGiua.length ? Math.round(Math.max(...khoangGiua)) : -1,
    /* Khoảng lớn nhất KỂ CẢ khung đầu và đoạn từ khung cuối tới lúc buông — không để «đuôi im» trốn khỏi số. */
    lungMax: veAnhKeo.length ? Math.round(Math.max(...khoangVe, tBuong - veAnhKeo[veAnhKeo.length - 1].t)) : Math.round(tBuong - tBatDau),
    khung: veAnhKeo.map((v) => [Math.round(v.t - tBatDau), v.tam ? 1 : 0]),
    cuoiLaNet: veCuoi ? !veCuoi.tam : null,
    dangTinhSauChot: useStore.getState().previewRefining,
  };
  return {
    duong, tu, den, giay, soInput: buoc, nhipVe,
    /* CORE-01: TÁCH «khung chốt» (khung nét ĐẦU sau buông — có thể còn là bản tạm chờ LaMa) khỏi «chốt thật»
       (`doTreChotMs`: khung CUỐI, sau khi hết «đang vá»). `request` = sổ mọi `/preview` + `/lama-wait` từ lúc buông. */
    doTreKhungChotMs: sauBuong[0] ? Math.round(sauBuong[0].tVe - tBuong) : null,
    request: goiTrong(tBuong, tCuoi, tBuong),
    /* `giay` là thời lượng DANH NGHĨA; timer WKWebView kẹp `ngu(1000/120)` lên ~12 ms nên cú kéo
       thật dài hơn (~2,7–2,9 s cho 2 s danh nghĩa). Soát report 17/09: chia cho số danh nghĩa làm
       tốc độ khung đội lên ~40 %. `khungMoiGiayKhiKeo` giữ nguyên nghĩa cũ để so được với các lượt
       trước; số ĐÚNG là `khungMoiGiayThuc`. */
    giayThuc: Math.round(tBuong - tBatDau) / 1000,
    khungMoiGiayThuc: Math.round((khiKeo.length / ((tBuong - tBatDau) / 1000)) * 10) / 10,
    khungKhiKeo: khiKeo.length, khungMoiGiayKhiKeo: Math.round((khiKeo.length / giay) * 10) / 10,
    khungLutKhiKeo: khiKeo.filter((a) => a.lut).length,
    // VẼ XONG trong lúc kéo (lut = lớp kéo màu vẽ thành công, anh = <img> after decode xong) — số ĐÁNG TIN hơn `khungKhiKeo`
    veXongKhiKeo: ve.slice(dauVe).filter((v) => v.t <= tBuong).length,
    veXongMoiGiay: Math.round((ve.slice(dauVe).filter((v) => v.t <= tBuong).length / ((tBuong - tBatDau) / 1000)) * 10) / 10,
    veDauMs: (() => { const v = ve.slice(dauVe)[0]; return v ? Math.round(v.t - tBatDau) : null; })(),
    veCuoiSauBuongMs: (() => { const v = ve.slice(dauVe).filter((x) => x.t > tBuong).pop(); return v ? Math.round(v.t - tBuong) : null; })(),
    doTreKhungDauMs: khiKeo[0] ? Math.round(khiKeo[0].tVe - tBatDau) : null,
    khoangKhungTrungViMs: trungVi(khoang),
    khungSauBuong: sauBuong.length,
    doTreChotMs: tChot >= 0 ? Math.round(tChot - tBuong) : null,
    engineMs: moi.map((a) => a.engineMs), engineMsTrungVi: trungVi(moi.map((a) => a.engineMs ?? 0)),
    soDispatch: dispatch.length - dauDispatch,
    ...khe,
  };
}

export async function chayDoRetouchHieuSuat(): Promise<void> {
  const core = await tauriCore();
  const nop = async (kq: unknown): Promise<void> => {
    try { await core.invoke('tu_kiem_ket_qua', { json: JSON.stringify(kq) }); } catch (e) { console.error('[rthieusuat] không nộp được', e); }
  };
  const t0 = performance.now();
  const buoc: Record<string, unknown> = {};
  const loiCuaSo: string[] = [];
  try {
    const cauHinh = await core.invoke<{ fixtures: unknown }>('tu_kiem_cau_hinh');
    const fx = (Array.isArray(cauHinh.fixtures) ? (cauHinh.fixtures as NhanhDo[]) : [])[0];
    if (!fx?.engineUrl || !fx.phien) throw new Error('SKY_SELFTEST_FIXTURE cần `engineUrl` + `phien`');
    urlNhipTim = fx.nhipTim ?? '';
    window.addEventListener('error', (e) => { loiCuaSo.push(`error: ${e.message}`); nhip(`LỖI CỬA SỔ: ${e.message}`); });
    window.addEventListener('unhandledrejection', (e) => { loiCuaSo.push(`rejection: ${String((e as PromiseRejectionEvent).reason)}`); nhip(`REJECTION: ${String((e as PromiseRejectionEvent).reason)}`); });
    nhip('trang chạy');
    setBaseUrl(fx.engineUrl);
    theoDoiStore();
    theoDoiFetch();

    /* B1: `--tuongtac=<tỉ lệ|0>` của người lái ⇒ công tắc tầng tương tác cho CẢ lượt đo (0 = đối chứng: kéo sống khổ nét
       như 2.1). Ghi TRƯỚC khi mount — bộ điều phối đọc công tắc ở mỗi lần dựng job. */
    if (typeof fx.tuongTac === 'string') {
      try { window.localStorage.setItem('retouch.tuongTac', fx.tuongTac); } catch { /* không localStorage: mặc định */ }
    }
    const host = document.getElementById('root') ?? document.body.appendChild(document.createElement('div'));
    /* Một dòng nhịp tim TRƯỚC mỗi bước có thể treo, không phải sau: dòng «sau» không bao giờ tới ở
       đúng cái lượt ta cần đọc. Ba lượt native 18/09 chết giữa `trang chạy` và `mount …`; từ nay
       khoảng ấy có ba mốc riêng. */
    nhip('mời cửa sổ');
    buoc.moiCuaSo = await danhThucCuaSo();
    nhipSong(`sau mời cửa sổ (${String(buoc.moiCuaSo)})`);
    initUiScale();
    createRoot(host).render(React.createElement(React.StrictMode, null, React.createElement(App)));
    nhipSong('sau render <App>');
    buoc.mount = await cho(() => host.querySelectorAll('*').length >= 50, 20_000);
    await cho(() => document.documentElement.clientWidth > 0, 20_000);
    await ngu(800);
    /* ĐỒNG HỒ CÓ BỊ BÓP KHÔNG — đo TRƯỚC khi đo bất cứ gì khác. Cửa sổ bị che/ẩn thì WebKit kẹp `setTimeout` lên tới
       1 s và ngừng rAF: cú kéo 240 bước «2 giây» thành 4 phút, cả lượt hết giờ mà không một con số nào có nghĩa.
       Bị bóp ⇒ NÉM NGAY với tên nguyên nhân, không ngồi hết 7 phút. */
    {
      const t = performance.now();
      for (let k = 0; k < 20; k += 1) await ngu(10);
      const moiBuoc = (performance.now() - t) / 20;
      let raf = false;
      requestAnimationFrame(() => { raf = true; });
      await ngu(250);
      buoc.dongHo = { ngu10Ms: Math.round(moiBuoc * 10) / 10, rafSong: raf, hienThi: document.visibilityState, coFocus: document.hasFocus() };
      nhip(`mount ${String(buoc.mount)} · đồng hồ ${JSON.stringify(buoc.dongHo)}`);
      if (moiBuoc > 60 || !raf) throw new Error(`đồng hồ của trang bị bóp (ngu(10) = ${Math.round(moiBuoc)} ms · rAF ${raf}) — cửa sổ bị che/ẩn, số đo vô nghĩa`);
    }
    useStore.getState().setWorkspace('retouch');
    const tEngine = performance.now();
    buoc.engineOk = await cho(() => ['ok', 'degraded'].includes(useStore.getState().healthState as string), 60_000, 100);
    buoc.engineMs = Math.round(performance.now() - tEngine);
    nhip(`engine ${String(buoc.engineOk)} sau ${String(buoc.engineMs)} ms`);
    if (!buoc.engineOk) throw new Error(`engine không sẵn sàng (${useStore.getState().healthState})`);

    /* ── NẠP PHIÊN THẬT (ảnh + công thức) — đúng đường khôi phục phiên ─────────────────────── */
    /* Qua CHÍNH cửa đọc phiên của app (`parseRetouchSessionDoc` → `mergeParams`), không đưa JSON thô thẳng
       vào `restoreSession`: phiên mẫu ghi trước khi có nhánh `bw` (Đen trắng) nên thiếu nó, và bản thô làm
       `isIdentityParams` ném — ca người dùng thật không bao giờ gặp vì app luôn đi qua cửa đọc. */
    useStore.getState().restoreSession(parseRetouchSessionDoc(JSON.stringify(fx.phien)));
    const anhA = useStore.getState().photoId ?? useStore.getState().photoIds[0];
    if (!anhA) throw new Error('phiên không có ảnh');
    useStore.getState().selectPhoto(anhA);
    useStore.getState().setSection('color');
    const tDau = performance.now();
    const coBefore = await cho(() => !!useStore.getState().photos[anhA]?.beforeUrl, 60_000, 100);
    const tBefore = performance.now() - tDau;
    const coAfter = await cho(() => ap.length > 0, 90_000, 100);
    const tAfter = performance.now() - tDau;
    await doiChot(1200, 30000);
    const p = useStore.getState().photos[anhA] as any;
    buoc.nap = { coBefore, coAfter, beforeMs: Math.round(tBefore), khungDauMs: Math.round(tAfter), engineMsKhungDau: ap[0]?.engineMs ?? null, soKhungTrongNap: ap.length, kichThuoc: [p?.width ?? null, p?.height ?? null], previewNonce: useStore.getState().previewNonce, dpr: window.devicePixelRatio, win: [window.innerWidth, window.innerHeight],
      /* CORE-01b (19/09): thứ tự chuỗi là DỮ LIỆU của công thức — biên lai phải tự nói nó đo thứ tự nào
         (phiên Boss lưu trước khi có trường ⇒ 1; `--phienban=2` của người lái đóng dấu bản sao ⇒ 2). */
      phienBan: p?.params?.pipeline_version ?? null,
      /* 19/09 (người sửa lane CORE): các thanh GIẢM NẾP store thật sự cầm — `--nep=…` của người lái phải hiện ở đây,
         không thì biên lai «chip Nữ» là đo phiên nếp 0 mà tưởng đã chạm lớp LaMa nếp. */
      nep: p?.params?.wrinkle ?? null };
    nhip(`nạp ${JSON.stringify(buoc.nap)}`);
    if (!coAfter) throw new Error('không có khung xem thử nào sau 90 s');

    if (fx.matran || fx.tangdan) {
      if (fx.tangdan) await kichBanTangDan(fx, anhA, buoc);
      else await kichBanMaTran(fx, anhA, buoc);
      buoc.chotHetHan = chotHetHan;
      buoc.loiCuaSo = loiCuaSo;
      await nop({ buoc, giay: Math.round((performance.now() - t0) / 100) / 10, moiTruong: { url: location.href } });
      return;
    }
    if (fx.dai) {
      await kichBanDai(fx, anhA, buoc);
      buoc.chotHetHan = chotHetHan;
      buoc.loiCuaSo = loiCuaSo;
      await nop({ buoc, giay: Math.round((performance.now() - t0) / 100) / 10, moiTruong: { url: location.href } });
      return;
    }

    /* ── KÉO: màu (đứng đầu chuỗi) · da (giữa) · bóp mặt (đuôi) · màu lần 2 ────────────────── */
    buoc.K1_mau = await keo('color.exposure', -0.2, 0.6);
    buoc.K2_da = await keo('skin.textured_smoothing', 31, 70);
    buoc.K3_bopMat = await keo('reshape.jaw_l' as ParamPath, 85, 40);
    buoc.K4_mauLan2 = await keo('color.temperature', 23, -10);
    buoc.K5_mauNhe = await keo('color.contrast', 46, 20, 1);

    /* ── A → B → A: đổi ảnh có công thức khác ───────────────────────────────────────────────── */
    {
      nhip('A→B→A');
      await doiChot(600, 8000);
      useStore.getState().addPhotos([fx.anhB]);
      const idB = fx.anhB;
      const tB = performance.now();
      useStore.getState().selectPhoto(idB);
      const dauApB = ap.length;
      const coB = await cho(() => ap.length > dauApB, 60_000, 50);
      const tBHien = performance.now() - tB;
      await doiChot(800, 20000);
      const tA = performance.now();
      const dauApA = ap.length;
      useStore.getState().selectPhoto(anhA);
      const ngayCoAnhA = !!useStore.getState().photos[anhA]?.afterUrl;
      const coA = await cho(() => ap.length > dauApA, 60_000, 50);
      const tAHien = performance.now() - tA;
      const tAChot = await doiChot(800, 20000);
      buoc.ABA = { coB, tBHienMs: Math.round(tBHien), ngayCoAnhACu: ngayCoAnhA, coA, tAKhungMoiMs: Math.round(tAHien), tAChotMs: tAChot >= 0 ? Math.round(tAChot - tA) : null, engineMsA: ap.slice(dauApA).map((a) => a.engineMs),
        /* B1 (19/09): mọi request engine từ 3 s TRƯỚC khi đổi sang B tới lúc khung đầu của B hiện (+0,3 s), giờ tính từ lúc đổi. */
        requestB: goiTrong(tB - 3000, tB + tBHien + 300, tB) };
    }
  } catch (e) {
    buoc.loi = e instanceof Error ? `${e.message}\n${e.stack ?? ''}` : String(e);
    nhip(`NÉM: ${String(buoc.loi).split('\n')[0]}`);
  }
  nhip('nộp kết quả');
  buoc.chotHetHan = chotHetHan;
  buoc.loiCuaSo = loiCuaSo;
  await nop({ buoc, giay: Math.round((performance.now() - t0) / 100) / 10, moiTruong: { url: location.href } });
}

/* ═══════════════════════════════════════════════════════════════════════════════════════════════════════════
 * KỊCH BẢN DÀI DÙNG CHUNG (CORE-01 · G, 18/09) — `chay-do-hieusuat.mjs --retouch --dai`
 * ═══════════════════════════════════════════════════════════════════════════════════════════════════════════
 * Bằng chứng brief đòi: MỘT chuỗi ~50 thao tác trộn (màu · chân dung · bóp mặt · hình học · vá tay) trên BA ảnh
 * thật — trong đó ảnh A là tấm 44,8 MP gốc RAW của phiên Boss — có quay lại ảnh (A→B→C→A→B), undo/redo; báo độ trễ
 * thao tác ĐẦU so với CUỐI, độ trễ chốt THẬT, và bộ nhớ lớn lên bao nhiêu BYTE (sổ `/cache` của engine lấy tại mỗi
 * chặng; RSS do người lái lấy mỗi giây, ghép theo `Date.now()`).
 *
 * Mỗi thao tác đo: `phanHoiDauMs` = từ lúc chạm tới LỆNH VẼ đầu tiên xong (lớp LUT vẽ / `<img>` decode + 1 rAF);
 * `khungChotMs` = khung nét đầu sau buông; `chotMs` = chốt THẬT (idle + hết «đang vá» + 500 ms lặng); `tam` = có
 * khung tạm chờ LaMa; `request` = sổ engine của đúng thao tác ấy. Không phải bằng chứng compositor đã trình khung.
 */
interface Sua { ten: string; loai: 'keo' | 'chot' | 'lichsu'; duong?: ParamPath; tu?: number; den?: unknown }
async function motSua(sua: Sua, lam: () => Promise<number>): Promise<Record<string, unknown>> {
  await doiChot(400, 15000);
  const dauAp = ap.length; const dauVe = ve.length;
  const t0 = performance.now();
  const tBuong = await lam(); // trả mốc BUÔNG (= t0 với thao tác bấm/nhập)
  const tChot = await doiChot(500, 25000);
  const tCuoi = performance.now();
  const moi = ap.slice(dauAp);
  const veMoi = ve.slice(dauVe);
  const sauBuong = moi.filter((a) => a.t >= tBuong);
  const rq = goiTrong(t0, tCuoi, tBuong) as Array<Record<string, unknown>>;
  return {
    ...sua,
    phanHoiDauMs: veMoi[0] ? Math.round(veMoi[0].t - t0) : null,
    khungChotMs: sauBuong[0] ? Math.round(sauBuong[0].tVe - tBuong) : null,
    chotMs: moi.length && tChot >= 0 ? Math.round(tChot - tBuong) : null,
    khungMoi: moi.length, tam: rq.some((r) => r.lamaPending === true),
    hoiVoIch: rq.filter((r) => r.khongDoi === true).length,
    request: rq,
  };
}
async function kichBanDai(fx: NhanhDo, anhA: string, buoc: Record<string, unknown>): Promise<void> {
  const st = () => useStore.getState();
  const chang: unknown[] = [];
  const chup = async (ten: string): Promise<void> => {
    let so: Record<string, unknown> | null = null;
    try { so = await (await fetch(`${fx.engineUrl}/cache`)).json() as Record<string, unknown>; } catch { /* sổ hỏng một nhịp thì thôi */ }
    chang.push({
      ten, luc: Date.now(), giay: Math.round(performance.now() / 100) / 10, soSua: sua.length,
      engine: so ? { sessions: so.sessions, bytesHeld: so.bytesHeld, portraitBytes: so.portraitBytes, geomBytes: so.geomBytes, omemoBytes: so.omemoBytes, lamaBytes: so.lamaBytes, mmapLiveBytes: so.mmapLiveBytes, evictions: so.evictions, ngoai: so.ngoai ?? so.ngoaiSession ?? null } : null,
      app: { soDo: docSoDoPreview(), lichSu: st().history.length, anhCoPreview: Object.values(st().photos).filter((p) => p.afterUrl || p.beforeUrl).length, soAp: ap.length, soGoi: goi.length },
    });
  };
  const sua: Record<string, unknown>[] = [];
  const gt = (duong: string): number => {
    const p = st().photoId ? (st().photos[st().photoId as string].params as unknown as Record<string, Record<string, unknown>>) : null;
    const [nhom, khoa] = duong.split('.');
    return Number(p?.[nhom]?.[khoa] ?? 0);
  };
  /** Kéo NGẮN 0,6 s ở 60 Hz rồi buông — nhóm màu đi đường LUT, nhóm còn lại đi đúng đường của nó. */
  const keoNgan = (duong: ParamPath, delta: number) => async (): Promise<number> => {
    const tu = gt(duong); const den = tu + delta; const n = 36;
    for (let k = 1; k <= n; k += 1) { st().setParam(duong, (tu + ((den - tu) * k) / n) as never, 'drag'); await ngu(1000 / 60); }
    const tBuong = performance.now();
    st().setParam(duong, den as never, 'commit');
    return tBuong;
  };
  const chot = (duong: ParamPath, giaTri: unknown) => async (): Promise<number> => { const t = performance.now(); st().setParam(duong, giaTri as never, 'commit'); return t; };
  const chotDelta = (duong: ParamPath, delta: number) => async (): Promise<number> => { const t = performance.now(); st().setParam(duong, (gt(duong) + delta) as never, 'commit'); return t; };
  const va = (x: number, y: number) => async (): Promise<number> => {
    const p = st().photos[st().photoId as string].params as unknown as { heal: { strokes: unknown[] } };
    const t = performance.now();
    st().setParam('heal.strokes' as ParamPath, [...p.heal.strokes, { mode: 'quick', radius: 0.012, points: [x, y, x + 0.01, y + 0.004], enabled: true }] as never, 'commit');
    return t;
  };
  const lichSu = (ve_: 'undo' | 'redo') => async (): Promise<number> => { const t = performance.now(); st()[ve_](); return t; };
  const lam = async (ten: string, loai: Sua['loai'], f: () => Promise<number>): Promise<void> => {
    nhip(`${sua.length + 1}:${ten}`);
    sua.push({ anh: (st().photoId ?? '').split('/').pop(), ...(await motSua({ ten, loai }, f)) });
  };
  /** Một vòng 8 thao tác TRỘN — màu (kéo LUT) · chân dung · màu · bóp mặt · hình học · màu · vá tay · chân dung. */
  const vong = async (nhan: string, dau: number): Promise<void> => {
    await lam(`${nhan} màu:exposure kéo`, 'keo', keoNgan('color.exposure', 0.12 * dau));
    await lam(`${nhan} da:textured_smoothing`, 'chot', chotDelta('skin.textured_smoothing', 9 * dau));
    await lam(`${nhan} màu:temperature kéo`, 'keo', keoNgan('color.temperature', -8 * dau));
    await lam(`${nhan} bóp mặt:jaw_l`, 'chot', chotDelta('reshape.jaw_l' as ParamPath, -10 * dau));
    await lam(`${nhan} hình học:crop.angle`, 'chot', chotDelta('crop.angle', 1.5 * dau));
    await lam(`${nhan} màu:contrast kéo`, 'keo', keoNgan('color.contrast', 10 * dau));
    await lam(`${nhan} vá tay (quick)`, 'chot', va(0.42 + 0.03 * dau, 0.62));
    await lam(`${nhan} mụn:blemish_amount`, 'chot', chotDelta('blemish.blemish_amount', 8 * dau));
  };
  const sang = async (id: string, ten: string): Promise<void> => {
    await doiChot(400, 15000);
    nhip(`sang ${ten}`);
    const coSan = !!st().photos[id]?.afterUrl;
    const dauAp = ap.length; const t = performance.now();
    st().selectPhoto(id);
    const co = await cho(() => ap.length > dauAp || (!!st().photos[id]?.afterUrl && st().previewState.phase === 'idle'), 90_000, 30);
    const tKhung = performance.now() - t;
    const tChot = await doiChot(600, 40000);
    quayLai.push({ sang: ten, giuKhungCu: coSan, co, khungMoiMs: Math.round(tKhung), chotMs: tChot >= 0 && ap.length > dauAp ? Math.round(tChot - t) : null, request: goiTrong(t, performance.now(), t) });
  };
  const quayLai: unknown[] = [];

  if (!fx.anhC) throw new Error('kịch bản dài cần `anhC`');
  st().addPhotos([fx.anhB, fx.anhC]);
  await chup('sau nạp A');
  await vong('A1', 1); await vong('A2', -1);                       // 16 · ảnh A (44,8 MP, công thức Boss)
  await chup('sau 16 thao tác trên A');
  await sang(fx.anhB, 'B');
  await vong('B1', 1);                                             // 8
  await lam('B màu:saturation kéo', 'keo', keoNgan('color.saturation' as ParamPath, 12));
  await lam('B nếp nhăn:forehead', 'chot', chot('wrinkle.forehead' as ParamPath, 45)); // LaMa trạm wrinkle — AI nặng, đo riêng
  await chup('sau B');
  await sang(fx.anhC, 'C');
  await vong('C1', 1);                                             // 8
  await chup('sau C');
  await sang(anhA, 'A (quay lại)');
  await vong('A3', 1);                                             // 8
  for (let k = 0; k < 4; k += 1) await lam(`A undo #${k + 1}`, 'lichsu', lichSu('undo'));
  for (let k = 0; k < 4; k += 1) await lam(`A redo #${k + 1}`, 'lichsu', lichSu('redo'));
  await chup('sau quay lại A + undo/redo');
  await sang(fx.anhB, 'B (quay lại)');
  await lam('B cuối màu:exposure kéo', 'keo', keoNgan('color.exposure', -0.1));
  await sang(anhA, 'A (quay lại lần 2)');
  await lam('A cuối màu:exposure kéo', 'keo', keoNgan('color.exposure', 0.1));
  await lam('A cuối da:textured_smoothing', 'chot', chotDelta('skin.textured_smoothing', 5));
  await chup('cuối');

  const so = (ds: Array<number | null>): number[] => ds.filter((x): x is number => typeof x === 'number');
  const nhom = (loc: (s: Record<string, unknown>) => boolean) => {
    const d = sua.filter(loc);
    const dau = d.slice(0, 5); const cuoi = d.slice(-5);
    const tv = (ds: Record<string, unknown>[], k: string) => trungVi(so(ds.map((x) => x[k] as number | null)));
    return { n: d.length, phanHoiDau5: tv(dau, 'phanHoiDauMs'), phanHoiCuoi5: tv(cuoi, 'phanHoiDauMs'), chotDau5: tv(dau, 'chotMs'), chotCuoi5: tv(cuoi, 'chotMs'), chotTrungVi: tv(d, 'chotMs'), chotMax: Math.max(-1, ...so(d.map((x) => x.chotMs as number | null))) };
  };
  buoc.dai = {
    soSua: sua.length, anh: [anhA, fx.anhB, fx.anhC].map((x) => x.split('/').pop()),
    tomTat: {
      tatCa: nhom(() => true),
      anhA: nhom((s) => s.anh === anhA.split('/').pop()),
      mauKeo: nhom((s) => s.loai === 'keo'),
      chotKhongTam: nhom((s) => s.loai !== 'keo' && s.tam === false),
      coKhungTam: nhom((s) => s.tam === true),
      hoiVoIchTong: sua.reduce((a, s) => a + Number(s.hoiVoIch ?? 0), 0),
    },
    quayLai, chang, sua,
  };
}

/* ═══════════════════════════════════════════════════════════════════════════════════════════════════════════
 * MA TRẬN GIẬT SLIDER (25/09 — feedback Retouch 2.8) — `chay-do-hieusuat.mjs --retouch --matran|--tangdan --phien=…`
 * ═══════════════════════════════════════════════════════════════════════════════════════════════════════════
 * Khối việc THẬT: phiên Boss lưu 08:55 (ảnh 8192×5464, công thức bản 6: nền trắng `mode=color`, makeup, reshape…),
 * engine ĐÓNG GÓI của `.app` đang đo (người lái). Mỗi cú kéo đi qua CHÍNH thanh trên màn (`[data-param]`): thước
 * (`RulerStrip`) nhận PointerEvent, thanh `<input type=range>` nhận `input` + `pointerup` — đúng tay cầm React của
 * người dùng, không gọi `setParam` hộ. Mỗi cú kéo đo:
 *   · `dieuKhien`  nhập → thanh đổi (aria đổi + 1 rAF) — luồng chính có theo kịp tay không;
 *   · `khungDau`   bắt đầu kéo → khung ẢNH đầu tiên mang một giá trị của cú kéo này (LUT hoặc `<img>` after);
 *   · `treKhung`   mỗi khung hiện trong lúc kéo: lúc hiện − lúc NHẬP đúng giá trị khung ấy mang (gắn qua thân yêu cầu);
 *   · `chot`       buông → khung CUỐI hiện; khung ấy có mang giá trị cuối không, và byte của nó TRÙNG byte một lượt
 *                  dựng lại đúng thân yêu cầu chốt (đúng ≠ chỉ nhanh);
 *   · `khe`        khe rAF lớn nhất + độ trễ hẹn giờ 5 ms (thay long-task, WebKit không phát).
 * Không phải bằng chứng compositor đã trình khung; không phải đo tay người.
 */
const phanVi2 = (ds: number[], q: number) => (ds.length ? phanVi(ds, q) : null);
function tomSo(ds: number[]): { n: number; p50: number | null; p95: number | null; max: number | null } {
  return { n: ds.length, p50: phanVi2(ds, 0.5), p95: phanVi2(ds, 0.95), max: ds.length ? Math.round(Math.max(...ds)) : null };
}
function batDoTreLuong(): () => { max: number; n50: number } {
  let dung = false; let max = 0; let n50 = 0; let ky = performance.now();
  const lap = () => {
    if (dung) return;
    const now = performance.now();
    const tre = now - ky - 5;
    if (tre > max) max = tre;
    if (tre > 50) n50 += 1;
    ky = now;
    setTimeout(lap, 5);
  };
  setTimeout(lap, 5);
  return () => { dung = true; return { max: Math.round(max), n50 }; };
}
const MUC_THANH: Record<string, SectionId> = { color: 'color', makeup: 'makeup', reshape: 'reshape', background: 'bg', skin: 'portrait' };
async function timThanh(duong: string): Promise<HTMLElement | null> {
  const nhom = duong.split('.')[0];
  const muc = MUC_THANH[nhom];
  if (muc && useStore.getState().section !== muc) useStore.getState().setSection(muc);
  let hang: HTMLElement | null = null;
  await cho(() => { hang = document.querySelector<HTMLElement>(`[data-param="${duong}"]`); return !!hang; }, 3000, 50);
  if (!hang) return null;
  (hang as HTMLElement).scrollIntoView({ block: 'center' });
  return (hang as HTMLElement).querySelector<HTMLElement>('[aria-valuenow], input[type="range"]');
}
const gtHien = (duong: string): number => {
  const st = useStore.getState();
  return soTai(st.photoId ? st.photos[st.photoId].params : null, duong) ?? 0;
};
async function bam(b: ArrayBuffer): Promise<string> {
  const h = await crypto.subtle.digest('SHA-256', b);
  return Array.from(new Uint8Array(h).slice(0, 8)).map((x) => x.toString(16).padStart(2, '0')).join('');
}
/** Sai khác trung bình (0–255) của hai ảnh thu về 256 px — chỉ đọc khi byte không trùng. */
async function lechAnh(a: Blob, b: Blob): Promise<number | null> {
  try {
    const [ia, ib] = await Promise.all([createImageBitmap(a), createImageBitmap(b)]);
    const w = 256; const h = Math.max(1, Math.round((256 * ia.height) / ia.width));
    const doc = (im: ImageBitmap) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d', { willReadFrequently: true }); if (!x) return null; x.drawImage(im, 0, 0, w, h); return x.getImageData(0, 0, w, h).data; };
    const da = doc(ia); const db = doc(ib);
    if (!da || !db) return null;
    let tong = 0;
    for (let i = 0; i < da.length; i += 4) tong += Math.abs(da[i] - db[i]) + Math.abs(da[i + 1] - db[i + 1]) + Math.abs(da[i + 2] - db[i + 2]);
    return Math.round((tong / ((da.length / 4) * 3)) * 100) / 100;
  } catch { return null; }
}
/**
 * KHUNG ĐANG HIỆN CÓ ĐÚNG KHÔNG — sau khi chốt: `afterUrl` đang trên `<img>` so byte với một lượt dựng lại ĐÚNG thân yêu cầu
 * chốt cuối của ảnh ấy (engine thật, `fetch` gốc không qua sổ). Không có yêu cầu chốt nào ⇒ `null` (không đo được, không ✓).
 */
async function kiemKhungDung(engineUrl: string, tuT: number): Promise<Record<string, unknown>> {
  const st = useStore.getState();
  const id = st.photoId;
  const url = id ? st.photos[id]?.afterUrl : null;
  const chot = [...goi].reverse().find((g) => g.loai === 'preview' && g.than && g.anh === id && g.t0 >= tuT && !g.loi);
  if (!url || !chot?.than) return { dung: null, lyDo: !url ? 'không có afterUrl' : 'không có yêu cầu chốt' };
  try {
    const hien = await (await fetch(url)).blob();
    const goc = (window as unknown as { __fetchGoc?: typeof fetch }).__fetchGoc ?? fetch;
    const ra = await goc(`${engineUrl}/preview`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: chot.than });
    const lai = await ra.blob();
    const [h1, h2] = await Promise.all([bam(await hien.arrayBuffer()), bam(await lai.arrayBuffer())]);
    const trung = h1 === h2;
    return { dung: trung ? true : null, trungByte: trung, lech: trung ? 0 : await lechAnh(hien, lai), hien: h1, dungLai: h2, byte: [hien.size, lai.size] };
  } catch (e) {
    return { dung: null, lyDo: String(e).slice(0, 120) };
  }
}

interface KetQuaKeo { [k: string]: unknown }
/**
 * MỘT CÚ KÉO THẬT trên thanh của `duong`, từ giá trị hiện tại tới `den`, `giay` giây ở `hz` — rồi buông và chờ chốt.
 * Không tìm thấy thanh trên màn (nhóm gập / tab con) ⇒ kéo qua `setParam` và GHI RÕ `nguonNhap: 'store'`.
 */
async function keoThat(engineUrl: string, duong: string, den: number, giay = 1.5, hz = 60, choChot = true): Promise<KetQuaKeo> {
  if (choChot) await doiChot(600, 15000);
  const el = await timThanh(duong);
  const tu = gtHien(duong);
  const nguonNhap = !el ? 'store' : el instanceof HTMLInputElement ? 'range' : 'thuoc';
  nhip(`kéo thật ${duong} ${tu}→${den} (${nguonNhap})`);
  keoDuong = duong;
  const dauVe = ve.length; const dauGoi = goi.length;
  const dungKhe = batDoKhe(); const dungTre = batDoTreLuong();
  const nhap: Array<{ t: number; v: number }> = [];
  const dk: Array<{ tMut: number; tVe: number }> = [];
  const mo = el ? new MutationObserver(() => { const t = performance.now(); requestAnimationFrame(() => dk.push({ tMut: t, tVe: performance.now() })); }) : null;
  mo?.observe(el as HTMLElement, { attributes: true, attributeFilter: ['aria-valuenow', 'aria-valuetext'] });
  const n = Math.max(2, Math.round(giay * hz));
  /* BỊ BÓP (25/09): cửa sổ bị che/ẩn thì WebKit kẹp hẹn giờ — cú kéo 1,5 s thành 49 s và mọi số trễ vô nghĩa. Ghi số lần
     ẩn + tỉ lệ thời gian thật/danh nghĩa; người lái khai cú kéo ấy ⊘ (không đo được), không tính vào tổng. */
  let soLanAn = 0;
  const khiAn = () => { if (document.visibilityState !== 'visible') soLanAn += 1; };
  document.addEventListener('visibilitychange', khiAn);
  const tBatDau = performance.now();
  const ghiNhap = (t: number) => { const v = gtHien(duong); if (!nhap.length || nhap[nhap.length - 1].v !== v) nhap.push({ t, v }); };
  if (el && nguonNhap === 'thuoc') {
    const lo = Number(el.getAttribute('aria-valuemin')); const hi = Number(el.getAttribute('aria-valuemax'));
    const pxu = Math.min(40, Math.max(0.9, 300 / (hi - lo)));
    const r = el.getBoundingClientRect(); const x0 = r.left + r.width / 2; const y = r.top + r.height / 2;
    const su = (loai: string, x: number) => el.dispatchEvent(new PointerEvent(loai, { bubbles: true, cancelable: true, pointerId: 7, pointerType: 'mouse', isPrimary: true, buttons: loai === 'pointerup' ? 0 : 1, clientX: x, clientY: y, movementX: 0 } as PointerEventInit));
    su('pointerdown', x0);
    for (let k = 1; k <= n; k += 1) { const t = performance.now(); su('pointermove', x0 + ((den - tu) * pxu * k) / n); ghiNhap(t); await ngu(1000 / hz); }
    await ngu(40);
    su('pointerup', x0 + (den - tu) * pxu);
  } else if (el instanceof HTMLInputElement) {
    const dat = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 7, pointerType: 'mouse', isPrimary: true, buttons: 1 }));
    for (let k = 1; k <= n; k += 1) {
      const t = performance.now();
      dat?.call(el, String(tu + ((den - tu) * k) / n));
      el.dispatchEvent(new Event('input', { bubbles: true }));
      ghiNhap(t); await ngu(1000 / hz);
    }
    el.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 7, pointerType: 'mouse', isPrimary: true, buttons: 0 }));
  } else {
    for (let k = 1; k <= n; k += 1) { const t = performance.now(); useStore.getState().setParam(duong as ParamPath, (tu + ((den - tu) * k) / n) as never, 'drag'); ghiNhap(t); await ngu(1000 / hz); }
    useStore.getState().setParam(duong as ParamPath, den as never, 'commit');
  }
  const tBuong = performance.now();
  const giaTriCuoi = gtHien(duong);
  const tChot = await doiChot(700, 30000);
  const khe = dungKhe(); const tre = dungTre();
  mo?.disconnect();
  document.removeEventListener('visibilitychange', khiAn);
  keoDuong = null;
  const tiLeThoiGian = (tBuong - tBatDau) / (giay * 1000);
  const biBop = soLanAn > 0 || tiLeThoiGian > 1.6 || tre.n50 > 3;
  const tCuoi = performance.now();
  // Mỗi khung HIỆN (after thật / lớp LUT thật) ↔ yêu cầu xong GẦN NHẤT cùng loại trước lúc hiện ↔ lúc NHẬP giá trị ấy.
  const khung = ve.slice(dauVe).filter((v) => (v.loai === 'anh' ? v.sau : v.lopLut));
  const goiMoi = goi.slice(dauGoi);
  const nguonCua = (v: Ve): Goi | undefined => {
    const loai = v.loai === 'lut' ? 'lut' : 'preview';
    for (let i = goiMoi.length - 1; i >= 0; i -= 1) { const g = goiMoi[i]; if (g.loai === loai && g.t1 >= 0 && g.t1 <= v.t && !g.loi && !g.gui?.khongDem) return g; }
    return undefined;
  };
  const lucNhap = (v: number | null | undefined): number | null => {
    if (v === null || v === undefined) return null;
    let best: { t: number; d: number } | null = null;
    for (const x of nhap) { const d = Math.abs(x.v - v); if (!best || d < best.d - 1e-9) best = { t: x.t, d }; }
    return best && best.d <= Math.abs(den - tu) / n + 1e-6 ? best.t : null;
  };
  /* TÁCH TRỄ (feedback sau 3.3 §A1, 26/09): mỗi khung hiện = `cho` (nhập → app GỬI yêu cầu mang giá trị ấy: xếp hàng/lịch
     của app) + `engine` (meta.ms — engine tự đo từ lúc nhận, gồm chờ khoá + dựng + JPEG) + `mang` (phần còn lại tới lúc có
     header: HTTP/luồng máy chủ) + `ve` (header → khung trên màn: đọc thân, blob, decode, rAF). Cộng lại = `tre`. */
  const gan = khung.map((v) => {
    const g = nguonCua(v); const tn = lucNhap(g?.gtKeo);
    const eng = Number(g?.meta?.ms);
    return { t: v.t, loai: v.loai, tam: !!v.tam, gt: g?.gtKeo ?? null, tre: tn !== null ? v.t - tn : null, tier: v.loai === 'lut' ? 'lut' : v.tam ? 'tam' : 'net',
      cho: g && tn !== null ? g.t0 - tn : null, eng: Number.isFinite(eng) ? eng : null,
      mang: g && Number.isFinite(eng) ? g.t1 - g.t0 - eng : null, veMs: g ? v.t - g.t1 : null, m: g?.meta };
  });
  const trongKeo = gan.filter((x) => x.t <= tBuong + 1 && x.gt !== null && x.gt !== tu);
  const khoang: number[] = [];
  for (let i = 1; i < trongKeo.length; i += 1) khoang.push(trongKeo[i].t - trongKeo[i - 1].t);
  const cuoi = gan[gan.length - 1];
  const dkTre: number[] = [];
  for (const x of nhap) { const m = dk.find((d) => d.tMut >= x.t); if (m) dkTre.push(m.tVe - x.t); }
  const preview = goiMoi.filter((g) => g.loai === 'preview');
  const lut = goiMoi.filter((g) => g.loai === 'lut');
  let dongThoi = 0; let dongThoiMax = 0;
  for (const e of goiMoi.filter((g) => g.loai === 'preview' || g.loai === 'lut').flatMap((g) => [{ t: g.t0, d: 1 }, { t: g.t1 < 0 ? tCuoi : g.t1, d: -1 }]).sort((a, b) => a.t - b.t || a.d - b.d)) {
    dongThoi += e.d; dongThoiMax = Math.max(dongThoiMax, dongThoi);
  }
  const buocTong: Record<string, number> = {};
  for (const g of preview) {
    const b = g.meta?.buoc as Record<string, number> | undefined;
    if (b) for (const [k, v] of Object.entries(b)) buocTong[k] = Math.round((buocTong[k] ?? 0) + v);
  }
  const msEngine = preview.map((g) => Number(g.meta?.ms)).filter((x) => Number.isFinite(x));
  const kiem = await kiemKhungDung(engineUrl, tBatDau);
  const r: KetQuaKeo = {
    duong, tu, den, giaTriCuoi, nguonNhap, soNhap: nhap.length, giayThuc: Math.round(tBuong - tBatDau) / 1000,
    biBop, boBop: { soLanAn, tiLeThoiGian: Math.round(tiLeThoiGian * 100) / 100, treLuong50: tre.n50 },
    dieuKhien: tomSo(dkTre),
    khungDauMs: trongKeo[0] ? Math.round(trongKeo[0].t - tBatDau) : null,
    /* Làn R2 (26/09): khung đầu = (bắt đầu kéo → giá trị thanh ĐỔI lần đầu: bước thanh × tốc độ kéo tổng hợp) + (giá trị đổi
       → khung hiện: app + engine + mạng + vẽ). Hai phần tách riêng — phần đầu không phải việc của engine. */
    nhapDauMs: (() => { const x = nhap.find((y) => y.v !== tu); return x ? Math.round(x.t - tBatDau) : null; })(),
    khungDauSauNhapMs: (() => { const x = nhap.find((y) => y.v !== tu); return trongKeo[0] && x ? Math.round(trongKeo[0].t - x.t) : null; })(),
    treKhung: tomSo(trongKeo.map((x) => x.tre).filter((x): x is number => x !== null)),
    khoangKhung: tomSo(khoang), soKhung: trongKeo.length,
    tang: { lut: trongKeo.filter((x) => x.tier === 'lut').length, tam: trongKeo.filter((x) => x.tier === 'tam').length, net: trongKeo.filter((x) => x.tier === 'net').length },
    lungMaxMs: Math.round(Math.max(trongKeo[0] ? trongKeo[0].t - tBatDau : tBuong - tBatDau, ...khoang, trongKeo.length ? tBuong - trongKeo[trongKeo.length - 1].t : 0)),
    chot: { khungCuoiMs: cuoi && cuoi.t > tBuong ? Math.round(cuoi.t - tBuong) : null, boDoiMs: tChot >= 0 ? Math.round(tChot - tBuong) : null, cuoiMangGiaTri: cuoi?.gt ?? null, cuoiDungGiaTri: cuoi ? cuoi.gt === giaTriCuoi : null, cuoiTang: cuoi?.tier ?? null, ...kiem },
    khe: { ...khe, treLuongMax: tre.max, treLuong50: tre.n50 },
    hangDoi: { preview: preview.length, lut: lut.length, loi: goiMoi.filter((g) => g.loi).length, abort: goiMoi.filter((g) => g.loi === 'AbortError').length, huy: goiMoi.filter((g) => g.trangThai === 409 || (g.duong ?? '').includes('preview-huy')).length, dongThoiMax, khongDoi: preview.filter((g) => g.meta?.khongDoi === true).length, matte: [...new Set(preview.map((g) => String(g.meta?.matte ?? '-')))], tuongTac: preview.filter((g) => Number(g.meta?.tuongTac) > 0).length,
      /* Sau 3.0 §1: tách «app không xin» khỏi «engine từ chối» — xin = thân có `tuongTac`, rơi = xin mà meta 0 (+ lý do
         engine), lamAm = lượt làm ấm tầng tương tác trong cửa sổ cú kéo. */
      tuongTacXin: preview.filter((g) => typeof g.tuongTacGui === 'number').length,
      tuongTacRoi: preview.filter((g) => typeof g.tuongTacGui === 'number' && Number(g.meta?.tuongTac) === 0).length,
      tuongTacLyDo: preview.reduce<Record<string, number>>((acc, g) => { const l = g.meta?.tuongTacLyDo; if (typeof l === 'string') acc[l] = (acc[l] ?? 0) + 1; return acc; }, {}),
      lamAm: goiMoi.filter((g) => g.loai === 'am').length },
    engine: { n: msEngine.length, p50: phanVi2(msEngine, 0.5), p95: phanVi2(msEngine, 0.95), max: msEngine.length ? Math.max(...msEngine) : null, buocTong, khoXin: [...new Set(preview.map((g) => g.maxSize))], kho: [...new Set(preview.map((g) => (g.meta ? `${String(g.meta.width ?? '?')}x${String(g.meta.height ?? '?')}` : '?')))] },
    tach: {
      cho: tomSo(trongKeo.map((x) => x.cho).filter((x): x is number => x !== null)),
      engine: tomSo(trongKeo.map((x) => x.eng).filter((x): x is number => x !== null)),
      mang: tomSo(trongKeo.map((x) => x.mang).filter((x): x is number => x !== null)),
      ve: tomSo(trongKeo.map((x) => x.veMs).filter((x): x is number => x !== null)),
    },
    /* [t, tầng, giá trị, trễ, chờ, engine, mạng, vẽ] — bốn cột cuối xem `tach` (26/09). */
    khungTho: gan.map((x) => [Math.round(x.t - tBatDau), x.tier, x.gt, x.tre === null ? null : Math.round(x.tre),
      ...[x.cho, x.eng, x.mang, x.veMs].map((y) => (y === null ? null : Math.round(y)))]),
    /* Làn RP 26/09 (R3): HAI khung đầu đã đổi giá trị — engine tự khai từng bước (`buoc`), CPU của luồng (`msCpu` ≈ `msRender`
       ⇒ tự làm việc; ≪ ⇒ đứng chờ khoá/GIL), lượt tự làm ấm đang bay (`tuAm`) và yêu cầu đồng thời (`dongThoi`) — tách «Da
       lạnh / sửa đầu sau đổi ảnh / phơi sáng khung cháy» thành việc thật hay tranh với làm ấm. */
    dauKhung: trongKeo.slice(0, 2).map((x) => ({ gt: x.gt, tier: x.tier, ...Object.fromEntries(['buoc', 'msRender', 'msCpu', 'msJpeg', 'tuAm', 'dongThoi', 'tachTam']
      .filter((k) => x.m?.[k] !== undefined).map((k) => [k, x.m?.[k]])) })),
  };
  nhip(`  → điều khiển p95 ${String((r.dieuKhien as { p95: number | null }).p95)} · khung ${String(r.soKhung)} · trễ khung p95 ${String((r.treKhung as { p95: number | null }).p95)} · chốt ${JSON.stringify(r.chot).slice(0, 160)}`);
  return r;
}

interface DinhNghiaKeo { ten: string; duong: string; delta: number }
const KEO_MA_TRAN: DinhNghiaKeo[] = [
  { ten: 'nhietDo', duong: 'color.temperature', delta: 25 },
  { ten: 'phoiSang', duong: 'color.exposure', delta: 0.5 },
  { ten: 'son', duong: 'makeup.lips.amount', delta: 25 },
  { ten: 'mui', duong: 'reshape.nose_width', delta: -30 },
  /* N73 (26/09 sau 3.4): thanh Da đo native theo dạng mới (khung tạm từ neo «trước da») — Bóp mặt là `mui` ở trên. */
  { ten: 'da', duong: 'skin.textured_smoothing', delta: 20 },
];
/** Mỗi thanh: kéo đi (LẠNH — lần đầu nhóm ấy đổi) rồi kéo về đúng số đã lưu (ẤM) — công thức cuối trùng công thức nạp. */
async function haiLuot(engineUrl: string, d: DinhNghiaKeo): Promise<Record<string, unknown>> {
  const goc = gtHien(d.duong);
  const lanh = await keoThat(engineUrl, d.duong, goc + d.delta);
  const am = await keoThat(engineUrl, d.duong, goc);
  return { lanh, am };
}
/**
 * SỔ RAM THEO CHỦ tại một chặng (feedback sau 3.3 §A3, 26/09): `GET /cache` của engine — `phys_footprint` của chính tiến
 * trình (cột «Bộ nhớ» của Activity Monitor), byte phiên/ô memo/ô ngoài phiên, model nào đang nạp. RSS theo thời gian do
 * người lái lấy (`boNho`); hai sổ ghép theo `t` (Date.now()). Engine cũ không có `footprintBytes` ⇒ null (không bịa).
 */
async function mocRam(engineUrl: string, nhan: string): Promise<Record<string, unknown>> {
  const mb = (x: unknown) => (typeof x === 'number' ? Math.round(x / 2 ** 20) : null);
  try {
    const goc = (window as unknown as { __fetchGoc?: typeof fetch }).__fetchGoc ?? fetch;
    const c = await (await goc(`${engineUrl}/cache`)).json() as Record<string, unknown>;
    const ngoai = (c.ngoaiPhien ?? {}) as Record<string, number>;
    const r = { nhan, t: Date.now(), footprintMB: mb(c.footprintBytes), phien: c.sessions, bytesHeldMB: mb(c.bytesHeld),
      omemoMB: mb(c.omemoBytes), portraitMB: mb(c.portraitBytes), ngoaiPhienMB: Object.fromEntries(Object.entries(ngoai).map(([k, v]) => [k, mb(v)])),
      modelNap: ((c.modelAi ?? []) as Array<{ ten: string; napSan: boolean }>).filter((m) => m.napSan).map((m) => m.ten), order: c.order };
    nhip(`RAM ${nhan}: footprint ${String(r.footprintMB)} MB · phiên ${String(r.phien)} · model ${r.modelNap.join(',')}`);
    return r;
  } catch (e) { return { nhan, loi: String(e).slice(0, 120) }; }
}
/**
 * TAY-A18 TRÊN TRANG NATIVE (làn RP 26/09, R4) — phép kiểm DOM, không đoán bằng ảnh chụp:
 *  (1) kẹp DẢI: `reshape.face_l` = 150 (ngoài ±100) ⇒ engine áp 100 và báo ⇒ dòng gọn «Trái: yêu cầu 150 · áp dụng 100»
 *      (`[data-ghi-chu-hang]`, chuỗi lấy từ CHÍNH bảng dịch) dưới hàng Mặt; đối chứng: hoàn tác ⇒ khung nét mới ⇒ dòng mất;
 *  (2) nút «Xoá vật: gợi ý câu lệnh» (tab AI): KHÔNG có ở chế độ «Chữ thành ảnh» (đối chứng), CÓ ở «Thay vùng tô»; bấm ⇒ ô
 *      câu lệnh nhận câu gợi ý sửa được, và KHÔNG một yêu cầu mạng nào đi trong 500 ms sau cú bấm (không sinh ảnh/video).
 * Trả mọi thứ về như cũ (hoàn tác, chế độ, câu lệnh, tab).
 */
async function kiemDongKep(): Promise<Record<string, unknown>> {
  const st = () => useStore.getState();
  const tr = (x: string, v?: Record<string, string | number>) => translate(getLang(), x, v);
  const dong = () => [...document.querySelectorAll('[data-ghi-chu-hang]')].map((e) => e.textContent ?? '');
  const r: Record<string, unknown> = {};
  const tab0 = st().section;
  await doiChot(600, 15000);
  st().setSection('reshape');
  st().toggleGroupOpen('reshape.face', true);
  const mong = tr('Left: requested {yeuCau} · applied {apDung}', { yeuCau: '150', apDung: '100' });
  st().setParam('reshape.face_l' as ParamPath, 150 as never, 'commit');
  await doiChot(900, 60000);
  const co = await cho(() => dong().some((x) => x.includes(mong)), 5000, 50);
  const thay = dong().filter((x) => x.includes(mong)).slice(0, 2);
  st().undo();
  await doiChot(900, 60000);
  const het = await cho(() => !dong().some((x) => x.includes(mong)), 5000, 50);
  r.kepDai = { mong, co, thay, hoanTacHetDong: het };

  st().setSection('ai');
  const chon = () => [...document.querySelectorAll('select')].find((e) => [...e.options].some((o) => o.value === 'masked'));
  const nut = () => [...document.querySelectorAll('button')].find((b) => (b.textContent ?? '').trim() === tr('Remove object: suggest a prompt'));
  const o = () => document.getElementById('sky-sinh-prompt') as HTMLTextAreaElement | null;
  const datGt = (e: HTMLSelectElement | HTMLTextAreaElement | null | undefined, v: string, su: 'change' | 'input') => {
    if (!e) return;
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e), 'value')?.set?.call(e, v);
    e.dispatchEvent(new Event(su, { bubbles: true }));
  };
  await cho(() => !!chon(), 5000, 50);
  const che0 = chon()?.value ?? null;
  datGt(chon(), 'text', 'change');
  await ngu(200);
  const nutKhiChu = !!nut();
  datGt(chon(), 'masked', 'change');
  const coNut = await cho(() => !!nut(), 3000, 50);
  const cu = o()?.value ?? '';
  const dauGoi = goi.length;
  const tBam = performance.now();
  nut()?.click();
  await cho(() => (o()?.value ?? '') !== cu, 2000, 20);
  await ngu(500);
  const moi = o()?.value ?? '';
  const guiDi = goi.slice(dauGoi).filter((g) => g.t0 >= tBam).map((g) => g.duong ?? g.loai);
  datGt(o(), cu, 'input');
  datGt(chon(), che0 ?? 'text', 'change');
  st().setSection(tab0);
  r.goiY = { nutKhiChu, coNut, cheDoMask: chon() ? 'có' : 'không', cauMoi: moi.slice(0, 80), doi: moi !== cu && moi.length > 0, guiDi };
  r.dung = co && het && !nutKhiChu && coNut && moi !== cu && moi.length > 0 && guiDi.length === 0;
  nhip(`A18: dòng kẹp ${co ? 'CÓ' : 'KHÔNG'} · hoàn tác mất ${het} · nút gợi ý ${coNut ? 'CÓ' : 'KHÔNG'} (chế độ chữ: ${nutKhiChu}) · yêu cầu sau bấm ${guiDi.length}`);
  return r;
}

/**
 * TAY-A11 NATIVE (làn RP 26/09, R4) — MỘT cửa sổ rảnh thật ≥ 120 s trên engine đóng gói (không cờ rút ngắn). Ảnh HIỆN suốt
 * lúc rảnh = A (tấm 8192×5464 của Boss — riêng phiên của nó đã vượt 480 MB ⇒ nhánh «vượt» được thử thật); B (và ảnh ủ trước)
 * là ảnh không hiện. Không thao tác; chỉ đọc `/cache` mỗi 5 s (route ấy KHÔNG chạm mốc rảnh) tới khi engine ghi lượt dọn.
 * Kiểm: (a) cửa sổ rảnh thật = từ `/preview` cuối của trang tới lúc dọn ≥ 120 s; (b) phiên của A còn đủ; (c) phiên ảnh khác
 * bị đuổi khi sổ vượt ngân sách, không phiên nào của A; (d) báo trung thực — `vuotDoAnhDangMo` ⇔ byte > trần, vượt thì trong
 * sổ chỉ còn phiên của A, và byte khai = byte sổ đo lại; (e) quay lại B (đã bị đuổi) ⇒ dựng lại, khung chốt trùng byte lượt
 * dựng lại (`kiemKhungDung`), phiên B có lại trong sổ.
 */
async function kiemOnDinh(engineUrl: string, anhHien: string, anhVe: string,
  sang: (id: string) => Promise<Record<string, unknown>>): Promise<Record<string, unknown>> {
  const st = () => useStore.getState();
  const goc = (window as unknown as { __fetchGoc?: typeof fetch }).__fetchGoc ?? fetch;
  const cache = async () => (await (await goc(`${engineUrl}/cache`)).json()) as Record<string, any>;
  const cua = (id: string) => `${id.split('/').pop() ?? id}@`;
  const sangHien = st().photoId === anhHien ? null : await sang(anhHien);
  await doiChot(900, 60000);
  const truoc = await cache();
  const t0 = Date.now();
  nhip('A11: rảnh ≥ 120 s — không thao tác, chỉ đọc /cache');
  let sau = truoc;
  while (Date.now() - t0 < 300_000) {
    await ngu(5000);
    sau = await cache();
    if ((sau.phienOnDinh?.onDinh?.luc ?? 0) >= t0) break;
  }
  const od = sau.phienOnDinh?.onDinh ?? null;
  const preview = goi.filter((g) => g.loai === 'preview' && g.t1 > 0);
  const cuoi = preview.length ? preview[preview.length - 1].t1 : null;
  const cuoiEpoch = cuoi === null ? null : Date.now() - (performance.now() - cuoi);
  const order0: string[] = truoc.order ?? [];
  const order1: string[] = sau.order ?? [];
  const cuaHien = order0.filter((k) => k.startsWith(cua(anhHien)));
  const conKhac = order1.filter((k) => !k.startsWith(cua(anhHien)));
  const r: Record<string, unknown> = {
    anhHien: anhHien.split('/').pop(), sangHien, dangHienDung: st().photoId === anhHien, coLuotDon: !!od && od.luc >= t0,
    ranhGiay: od && cuoiEpoch !== null ? Math.round((od.luc - cuoiEpoch) / 100) / 10 : null,
    truoc: { order: order0, bytesMB: Math.round((truoc.bytesHeld ?? 0) / 2 ** 20), footprintMB: Math.round((truoc.footprintBytes ?? 0) / 2 ** 20) },
    onDinh: od && { ...od, bytesMB: Math.round(od.bytes / 2 ** 20), tranMB: Math.round(od.tran / 2 ** 20), truocMB: Math.round(od.truocBytes / 2 ** 20) },
    sau: { order: order1, bytes: sau.bytesHeld, footprintMB: Math.round((sau.footprintBytes ?? 0) / 2 ** 20) },
  };
  const giuHien = cuaHien.length > 0 && cuaHien.every((k) => order1.includes(k));
  const duoiDung = !!od && (od.truocBytes <= od.tran || (od.phienDuoi ?? []).length > 0)
    && (od.phienDuoi ?? []).every((k: string) => !k.startsWith(cua(anhHien)));
  const trungThuc = !!od && od.vuotDoAnhDangMo === (od.bytes > od.tran) && (!od.vuotDoAnhDangMo || conKhac.length === 0)
    && od.bytes === (sau.bytesHeld ?? -1);
  r.kiem = { giuHien, duoiDung, trungThuc, conKhac };
  const ve = await sang(anhVe);
  const sauVe = await cache();
  r.ve = { ...ve, orderSau: sauVe.order, coPhienVe: (sauVe.order ?? []).some((k: string) => k.startsWith(cua(anhVe))) };
  r.dung = !!r.coLuotDon && (r.ranhGiay as number) >= 120 && r.dangHienDung === true && giuHien && duoiDung && trungThuc
    && ve.dung === true && ve.trungByte === true;
  nhip(`A11: rảnh ${String(r.ranhGiay)} s · giữ ảnh hiện ${giuHien} · đuổi ${JSON.stringify(od?.phienDuoi ?? null)} · vượt ${String(od?.vuotDoAnhDangMo)} · về ${String(ve.khungMs)} ms trùng byte ${String(ve.trungByte)}`);
  return r;
}

async function kichBanMaTran(fx: NhanhDo, anhA: string, buoc: Record<string, unknown>): Promise<void> {
  const st = () => useStore.getState();
  const mt: Record<string, unknown> = {};
  buoc.matran = mt;
  const ram: Array<Record<string, unknown>> = [];
  mt.ramMoc = ram;
  ram.push(await mocRam(fx.engineUrl, 'mo-anh'));
  const nen0 = (st().photos[anhA].params as unknown as { background: Record<string, unknown> }).background;
  mt.congThuc = { phienBan: st().photos[anhA].params.pipeline_version, nen: { mode: nen0.mode, edge_shift: nen0.edge_shift } };
  // M1 — công thức ĐÚNG như Boss lưu (nền trắng).
  const m1: Record<string, unknown> = {};
  mt.M1_nenTrang = m1;
  for (const d of KEO_MA_TRAN) m1[d.ten] = await haiLuot(fx.engineUrl, d);
  ram.push(await mocRam(fx.engineUrl, 'sau-M1'));
  // M2 — ĐỐI CHỨNG CHẨN ĐOÁN: cùng công thức, nền `keep` (không phải cách sửa). Trả lại `color` rồi mới đi tiếp.
  {
    await doiChot(600, 15000);
    st().setParam('background.mode' as ParamPath, 'keep' as never, 'commit');
    await doiChot(900, 60000);
    const m2: Record<string, unknown> = {};
    mt.M2_nenGiu = m2;
    for (const d of KEO_MA_TRAN) m2[d.ten] = await haiLuot(fx.engineUrl, d);
    st().setParam('background.mode' as ParamPath, 'color' as never, 'commit');
    await doiChot(900, 60000);
  }
  ram.push(await mocRam(fx.engineUrl, 'sau-M2'));
  // M4 — A → B → A: khung của A phải tự về ĐÚNG (hiệu ứng hiện lại, khung của B không đè), kéo lại, undo/redo.
  {
    const sang = async (id: string): Promise<Record<string, unknown>> => {
      await doiChot(600, 15000);
      const t = performance.now(); const dauVe = ve.length; const dauGoi = goi.length;
      st().selectPhoto(id);
      const co = await cho(() => ve.slice(dauVe).some((v) => v.loai === 'anh' && v.sau), 90_000, 30);
      const tKhung = msVeDau(dauVe, t);
      const tChot = await doiChot(800, 60000);
      const lac = goi.slice(dauGoi).filter((g) => g.loai === 'preview' && g.anh && g.anh !== id && g.t1 >= 0 && g.t1 > t).length;
      return { anh: id.split('/').pop(), co, khungMs: Math.round(tKhung), chotMs: tChot >= 0 ? Math.round(tChot - t) : null, yeuCauAnhKhacVeSau: lac, ...(await kiemKhungDung(fx.engineUrl, t)) };
    };
    const m4: Record<string, unknown> = {};
    mt.M4_doiAnh = m4;
    m4.sangB = await sang(fx.anhB);
    ram.push(await mocRam(fx.engineUrl, 'sang-B'));
    m4.veA = await sang(anhA);
    ram.push(await mocRam(fx.engineUrl, 've-A'));
    m4.keoLai = await keoThat(fx.engineUrl, 'color.temperature', gtHien('color.temperature') + 15);
    /* Sau 3.0 §1: engine giữ MỘT phiên tương tác — B đã chiếm ghế. Cú kéo Makeup đầu tiên của A sau A→B→A phải có
       khung tạm (app làm ấm lại A), không rơi cả cú về khung nét. */
    await doiChot(600, 15000);
    m4.keoSonSauVe = await keoThat(fx.engineUrl, 'makeup.lips.amount', gtHien('makeup.lips.amount') + 20);
    /* Sau 3.0 §1 (bản 3.2): đổi sang B rồi kéo Makeup NGAY khi khung đầu của B về — phiên nháp của B chưa có (ghế thuộc A,
       lần rảnh 500 ms của app chưa tới). Engine tự làm ấm ở luồng nền ⇒ quãng khung nét phải CÓ HẠN (đọc `khungTho`). */
    {
      await doiChot(600, 15000);
      const dauVe = ve.length;
      st().selectPhoto(fx.anhB);
      await cho(() => ve.slice(dauVe).some((v) => v.loai === 'anh' && v.sau), 90_000, 30);
      m4.keoSonNgayB = await keoThat(fx.engineUrl, 'makeup.lips.amount', gtHien('makeup.lips.amount') + 25, 3, 60, false);
    }
    const lichSu = async (ve_: 'undo' | 'redo'): Promise<Record<string, unknown>> => {
      await doiChot(600, 15000);
      const t = performance.now(); const dauVe = ve.length;
      st()[ve_]();
      await cho(() => ve.slice(dauVe).some((v) => v.loai === 'anh' && v.sau), 30_000, 20);
      const tKhung = msVeDau(dauVe, t);
      const tChot = await doiChot(700, 30000);
      return { ve: ve_, khungMs: Math.round(tKhung), chotMs: tChot >= 0 ? Math.round(tChot - t) : null, nhietDo: gtHien('color.temperature'), ...(await kiemKhungDung(fx.engineUrl, t)) };
    };
    m4.lichSu = [await lichSu('undo'), await lichSu('redo'), await lichSu('undo')];
    if (fx.dongkep) mt.A18 = await kiemDongKep();
    if (fx.ondinh) mt.A11 = await kiemOnDinh(fx.engineUrl, anhA, fx.anhB, sang);   // hiện A lúc rảnh, rồi về B
  }
  ram.push(await mocRam(fx.engineUrl, 'sau-M4'));
  /* ĐƯỜNG NHẢ RAM có sẵn của app (nút «Dọn RAM» = `POST /cache/drop`: vứt phiên + nhả model rảnh), rồi rảnh 5 s — CUỐI
     ma trận, sau mọi phép kiểm khung. `bytes`/`modelBytes` là con số engine tự đo lúc nhả. */
  try {
    const goc = (window as unknown as { __fetchGoc?: typeof fetch }).__fetchGoc ?? fetch;
    const d = await (await goc(`${fx.engineUrl}/cache/drop`, { method: 'POST' })).json() as Record<string, unknown>;
    ram.push({ ...(await mocRam(fx.engineUrl, 'don-ram')), phienNha: d.sessionsDropped, byteNhaMB: typeof d.bytes === 'number' ? Math.round(d.bytes / 2 ** 20) : null,
      modelNha: d.modelsReleased, modelByteMB: typeof d.modelBytes === 'number' ? Math.round(d.modelBytes / 2 ** 20) : null });
  } catch (e) { ram.push({ nhan: 'don-ram', loi: String(e).slice(0, 120) }); }
  await ngu(5000);
  ram.push(await mocRam(fx.engineUrl, 'ranh-5s'));
}

/** Mọi lá KHÁC mặc định của công thức đích (mảng = một lá), theo thứ tự khoá — mỗi lá là MỘT lần chỉnh có chốt. */
function laKhacMacDinh(dich: unknown): Array<[string, unknown]> {
  const mac = defaultParams() as unknown as Record<string, unknown>;
  const dat = mergeParams(dich) as unknown as Record<string, unknown>;
  const ra: Array<[string, unknown]> = [];
  const di = (a: unknown, b: unknown, duong: string) => {
    if (a && b && typeof a === 'object' && typeof b === 'object' && !Array.isArray(a) && !Array.isArray(b)) {
      for (const k of Object.keys(b as object)) di((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k], duong ? `${duong}.${k}` : k);
      return;
    }
    if (duong === 'pipeline_version') return;
    if (JSON.stringify(a) !== JSON.stringify(b)) ra.push([duong, b]);
  };
  di(mac, dat, '');
  return ra;
}
async function kichBanTangDan(fx: NhanhDo, anhA: string, buoc: Record<string, unknown>): Promise<void> {
  const st = () => useStore.getState();
  if (!fx.dich) throw new Error('--tangdan cần `dich` (công thức Boss lưu)');
  const la = laKhacMacDinh(fx.dich);
  const td: Record<string, unknown> = { soLa: la.length, phienBanDau: st().photos[anhA].params.pipeline_version };
  buoc.tangdan = td;
  const chinh: unknown[] = [];
  const mau: Record<string, unknown> = {};
  const MOC = new Set([5, 15, 30]);
  const tamNhiet = { ten: 'nhietDo', duong: 'color.temperature', delta: 25 };
  for (let i = 0; i < la.length; i += 1) {
    const [duong, gt] = la[i];
    await doiChot(500, 20000);
    const t = performance.now(); const dauVe = ve.length;
    st().setParam(duong as ParamPath, gt as never, 'commit');
    await cho(() => ve.slice(dauVe).some((v) => v.loai === 'anh' && v.sau), 60_000, 20);
    const tKhung = msVeDau(dauVe, t);
    const tChot = await doiChot(700, 60000);
    chinh.push({ i: i + 1, duong, khungMs: Math.round(tKhung), chotMs: tChot >= 0 ? Math.round(tChot - t) : null });
    nhip(`chỉnh ${i + 1}/${la.length} ${duong} · khung ${Math.round(tKhung)} ms`);
    if (MOC.has(i + 1)) mau[`sau${i + 1}`] = await haiLuot(fx.engineUrl, tamNhiet);
  }
  mau.cuoi = await haiLuot(fx.engineUrl, tamNhiet);
  const khac = laKhacMacDinh(st().photos[anhA].params);
  td.chinh = chinh;
  td.mau = mau;
  /* Công thức cuối phải TRÙNG công thức đích (thì mới so được với ma trận nạp thẳng). */
  td.trungDich = JSON.stringify(khac) === JSON.stringify(la);
  td.lichSu = st().history.length;
}
