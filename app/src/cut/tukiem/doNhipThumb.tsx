/**
 * ═════════════════════════════════════════════════════════════════════════════════════════════
 * MILI-GIÂY ĐI ĐÂU TRONG MỘT LƯỢT LẤP DẢI FILMSTRIP — ĐO TRONG WKWEBVIEW THẬT (mũi DO-1, 09/09)
 * ═════════════════════════════════════════════════════════════════════════════════════════════
 *
 * Boss: «tốc độ load các filmstrip khá chậm và có tạo cảm giác giật lag». Trang này KHÔNG sửa gì
 * và KHÔNG phán gì — nó chỉ chia một lượt `requestThumb` → ô ảnh hiện trên màn thành từng CHẶNG
 * rồi đếm mili-giây của từng chặng.
 *
 * ───────────────────────────────────────────────────────────────────────────────────────────────
 * LUẬT SỐ MỘT: KHÔNG SỬA MỘT DÒNG NÀO CỦA `thumbnailService.ts`
 * ───────────────────────────────────────────────────────────────────────────────────────────────
 * Putting `performance.now()` inside the service measures a MODIFIED service, and that measurement
 * dies with the next edit (`docs/BAY-FAST-CUT.md` §C-47 — a ruler built from the formula of the
 * thing measured). So every sensor here stands OUTSIDE, on the APIs the service has to call:
 *
 *   chặng                     cảm biến (không đụng mã service)
 *   ───────────────────────── ────────────────────────────────────────────────────────────────
 *   nạp/khởi động `<video>`   sự kiện `loadstart` → `loadedmetadata`, bắt ở pha CAPTURE trên
 *                             `document` (sự kiện media không nổi bọt, nhưng capture vẫn đi qua)
 *   gán `currentTime`         bọc setter `HTMLMediaElement.prototype.currentTime`
 *   chờ `seeked`              sự kiện `seeked`, cũng bắt ở pha capture
 *   `drawImage`               bọc `CanvasRenderingContext2D.prototype.drawImage`
 *   `getImageData`            bọc `CanvasRenderingContext2D.prototype.getImageData` — đây là
 *                             phép ĐỌC NGƯỢC pixel từ GPU của `veKhung`, và nó là chặng mà không
 *                             ai đoán ra vì nó không có tên trong bản vẽ
 *   mã hoá JPEG               bọc `HTMLCanvasElement.prototype.toBlob` (gọi → callback)
 *   tạo objectURL             bọc `URL.createObjectURL`
 *   React commit              `MutationObserver` — `<img data-filmstrip-o>` xuất hiện với ĐÚNG
 *                             cái blob: URL vừa tạo
 *   trình duyệt vẽ ảnh        sự kiện `load` của chính `<img>` ấy (capture trên `document`)
 *
 * Số lần `drawImage` giữa hai lần `createObjectURL` chính là số vòng của vòng lặp thử trong
 * `chayHangCho` — tức đếm được cả những nhịp `setTimeout(…, 60)` mà không cần đọc biến trong đó.
 *
 * ───────────────────────────────────────────────────────────────────────────────────────────────
 * ĐỐI CHỨNG DƯƠNG — RA 0 Ở ĐÂY THÌ CẢ LƯỢT ĐO BỊ VỨT
 * ───────────────────────────────────────────────────────────────────────────────────────────────
 *   DC1 does `requestAnimationFrame` fire (`docs/BAY-NATIVE.md` §C-39). If not ⇒ the window is
 *       not composited ⇒ every «painted to screen» figure is garbage, and the page must SAY so
 *       instead of printing numbers.
 *   DC2 did every sensor catch something: `drawImage` · `toBlob` · `createObjectURL` · `seeked` must
 *       all be > 0. A 0 means the patch did not take (the service kept an old reference).
 *   DC3 is the seek REAL (`docs/BAY-FAST-CUT.md` §C-46): jsdom answers at once, WebKit does not —
 *       so at least one `seeked` must fire AFTER the assignment, with `seeking === true` right after it.
 *   DC4 thước có đo được một khoảng đã biết trước không: đốt 150 ms bằng vòng bận rồi đọc lại.
 *   DC5 `MutationObserver` có thấy ô ảnh lên DOM không.
 *   DC6 (cho câu ③) cú zoom có thật sự đổi mật độ ô không — không đổi thì con số «bỏ giữa chừng»
 *       bằng 0 là vô nghĩa, không phải tin mừng.
 */
import React from 'react';
import { createRoot } from 'react-dom/client';

import { Timeline } from '../components/Timeline/Timeline';
import { engine, sourcePlaybackUrl } from '../engine';
import type { SourceRef } from '../engine/types';
import { useStore } from '../store/useStore';
import { exactTimelineDuration } from '../core/segmentQueries';

const ngu = (ms: number): Promise<void> => new Promise((r) => { setTimeout(r, ms); });

async function tauriCore(): Promise<typeof import('@tauri-apps/api/core')> {
  return import(/* @vite-ignore */ '@tauri-apps/api/core');
}

interface NhanhDo { nhanh: string; path: string }

/* ═══════════════════════════════════════════════════════════════════════════════════════════════
 * SỔ SỰ KIỆN
 * ═══════════════════════════════════════════════════════════════════════════════════════════════ */

/**
 * Một sự kiện. `c` là ID CANVAS — có nó mới lọc được canvas của thumbnail khỏi canvas của SÓNG ÂM
 * và của thước: bản vá `drawImage`/`getImageData` là bản vá TOÀN CỤC, nên lượt đo đầu tiên đã đếm
 * nhầm cả tiền vẽ sóng âm vào tiền chụp ô ảnh (getImageData ra 44% — con số của người khác).
 */
interface Su { t: number; k: string; a?: number; b?: number; c?: number; s?: string }

const so: Su[] = [];
const TRAN_SU = 60_000;

function ghi(k: string, a?: number, b?: number, s?: string, c?: number): void {
  if (so.length >= TRAN_SU) return;
  so.push({ t: performance.now(), k, a, b, c, s });
}

/** ID cho từng canvas — xem chú thích của `Su.c`. */
const canvasDaThay = new Map<HTMLCanvasElement, number>();
let soCanvas = 0;
function idCanvas(c: HTMLCanvasElement): number {
  let id = canvasDaThay.get(c);
  if (id === undefined) { soCanvas += 1; id = soCanvas; canvasDaThay.set(c, id); }
  return id;
}

let daCam = false;
const dem = { dr: 0, gi: 0, tb: 0, url: 0, sk: 0, ct: 0, dom: 0, imgload: 0 };
/** Phần tử video nào đã thấy — để đếm SỐ THẺ `<video>` thợ thật sự tồn tại (câu ②). */
const videoDaThay = new Map<HTMLVideoElement, number>();
let soVideo = 0;
/** Did the latest `currentTime` assignment turn `seeking` on — control for `docs/BAY-FAST-CUT.md` §C-46. */
let seekingSauGan = 0;
let ganTong = 0;

function idVideo(v: HTMLVideoElement): number {
  let id = videoDaThay.get(v);
  if (id === undefined) {
    soVideo += 1;
    id = soVideo;
    videoDaThay.set(v, id);
    const ngoaiMan = (v.getAttribute('style') || '').includes('-9999px');
    ghi('vid', id, ngoaiMan ? 1 : 0);
  }
  return id;
}

function camCamBien(): void {
  if (daCam) return;
  daCam = true;

  /* ── media: loadstart / loadedmetadata / seeked, bắt ở pha CAPTURE ────────────────────────── */
  const media = (k: string) => (e: Event) => {
    const t = e.target as HTMLElement | null;
    if (!t || t.tagName !== 'VIDEO') return;
    const v = t as HTMLVideoElement;
    if (k === 'sk') dem.sk += 1;
    ghi(k, idVideo(v), Math.round(v.currentTime * 1000));
  };
  camQuanSat(document.documentElement);
  document.addEventListener('loadstart', media('ls'), true);
  document.addEventListener('loadedmetadata', media('lm'), true);
  document.addEventListener('seeked', media('sk'), true);
  document.addEventListener('error', media('er'), true);

  /* ── `<img>` của dải: sự kiện `load` (không nổi bọt — capture) ────────────────────────────── */
  document.addEventListener(
    'load',
    (e) => {
      const t = e.target as HTMLElement | null;
      if (!t || t.tagName !== 'IMG') return;
      const img = t as HTMLImageElement;
      if (!img.hasAttribute('data-filmstrip-o')) return;
      dem.imgload += 1;
      ghi('il', img.naturalWidth, img.naturalHeight, img.getAttribute('src') || '');
    },
    true,
  );

  /* ── setter `currentTime` — cú GÁN, chứ không phải sự kiện `seeking` (có thể bị gộp) ──────── */
  const dCt = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'currentTime');
  if (dCt?.set && dCt.get) {
    const getGoc = dCt.get;
    const setGoc = dCt.set;
    Object.defineProperty(HTMLMediaElement.prototype, 'currentTime', {
      configurable: true,
      enumerable: dCt.enumerable,
      get(this: HTMLMediaElement) { return getGoc.call(this); },
      set(this: HTMLMediaElement, v: number) {
        const truoc = getGoc.call(this) as number;
        setGoc.call(this, v);
        if (this.tagName === 'VIDEO') {
          dem.ct += 1;
          ganTong += 1;
          if ((this as HTMLVideoElement).seeking) seekingSauGan += 1;
          const vv = this as HTMLVideoElement;
          ghi('ct', idVideo(vv), Math.round(v * 1000), `${Math.round(truoc * 1000)}|${vv.duration}|${vv.readyState}`);
        }
      },
    });
  }

  /* ── canvas: drawImage · getImageData · toBlob ────────────────────────────────────────────── */
  const P = CanvasRenderingContext2D.prototype as unknown as Record<string, unknown>;
  const veGoc = P.drawImage as (...a: unknown[]) => unknown;
  P.drawImage = function (this: CanvasRenderingContext2D, ...a: unknown[]) {
    const t0 = performance.now();
    const r = veGoc.apply(this, a);
    const ms = performance.now() - t0;
    dem.dr += 1;
    ghi('dr', ms, this.canvas.width * this.canvas.height, undefined, idCanvas(this.canvas));
    return r;
  };
  const layGoc = P.getImageData as (...a: unknown[]) => unknown;
  P.getImageData = function (this: CanvasRenderingContext2D, ...a: unknown[]) {
    const t0 = performance.now();
    const r = layGoc.apply(this, a);
    dem.gi += 1;
    ghi('gi', performance.now() - t0, undefined, undefined, idCanvas(this.canvas));
    return r;
  };
  const tbGoc = HTMLCanvasElement.prototype.toBlob;
  HTMLCanvasElement.prototype.toBlob = function (
    this: HTMLCanvasElement,
    cb: BlobCallback,
    type?: string,
    q?: unknown,
  ) {
    const t0 = performance.now();
    ghi('tb0', this.width * this.height, undefined, undefined, idCanvas(this));
    return tbGoc.call(
      this,
      (b: Blob | null) => {
        dem.tb += 1;
        ghi('tb1', performance.now() - t0, b ? b.size : -1, undefined, idCanvas(this));
        cb(b);
      },
      type,
      q as number,
    );
  };

  /* ── objectURL ────────────────────────────────────────────────────────────────────────────── */
  const taoGoc = URL.createObjectURL.bind(URL);
  const nhaGoc = URL.revokeObjectURL.bind(URL);
  URL.createObjectURL = (b: Blob | MediaSource): string => {
    const t0 = performance.now();
    const u = taoGoc(b as Blob);
    dem.url += 1;
    ghi('u+', performance.now() - t0, (b as Blob).size ?? -1, u);
    return u;
  };
  URL.revokeObjectURL = (u: string): void => {
    ghi('u-', 0, 0, u);
    nhaGoc(u);
  };
}

/**
 * MutationObserver — ô ảnh và ô CHỜ lên/rời DOM.
 *
 * BẬT TỪ ĐẦU TRÊN `documentElement`, KHÔNG đợi có host. Lượt đo đầu tiên bật nó sau khi zoom đã
 * đứng yên, nên những ô lên DOM trong lúc chờ ấy chỉ có sự kiện `load` mà KHÔNG có sự kiện «lên
 * DOM» — và khi cùng blob: URL ấy được một ô khác đeo lại ở pha sau, phép trừ ra số ÂM
 * (img_load = −888 ms/ô). Một cây thước bật muộn hơn vật nó đo thì nó đo cái khác.
 */
function camQuanSat(host: Node): MutationObserver {
  const quan = new MutationObserver((ds) => {
    for (const m of ds) {
      for (const n of Array.from(m.addedNodes)) {
        if (!(n instanceof HTMLElement)) continue;
        const cac = n.matches?.('[data-filmstrip-o],[data-filmstrip-cho]')
          ? [n]
          : Array.from(n.querySelectorAll?.('[data-filmstrip-o],[data-filmstrip-cho]') ?? []);
        for (const e of cac as HTMLElement[]) {
          const cho = e.hasAttribute('data-filmstrip-cho');
          if (cho) ghi('cho+', 0, 0, e.getAttribute('data-filmstrip-cho') || '');
          else { dem.dom += 1; ghi('dom+', 0, 0, e.getAttribute('src') || ''); }
        }
      }
      for (const n of Array.from(m.removedNodes)) {
        if (!(n instanceof HTMLElement)) continue;
        const cac = n.matches?.('[data-filmstrip-o],[data-filmstrip-cho]')
          ? [n]
          : Array.from(n.querySelectorAll?.('[data-filmstrip-o],[data-filmstrip-cho]') ?? []);
        for (const e of cac as HTMLElement[]) {
          if (e.hasAttribute('data-filmstrip-cho')) ghi('cho-', 0, 0, e.getAttribute('data-filmstrip-cho') || '');
          else ghi('dom-', 0, 0, e.getAttribute('src') || '');
        }
      }
      if (m.type === 'attributes' && m.target instanceof HTMLElement) {
        const e = m.target;
        if (e.hasAttribute('data-filmstrip-o')) { dem.dom += 1; ghi('dom+', 0, 0, e.getAttribute('src') || ''); }
      }
    }
  });
  quan.observe(host, { childList: true, subtree: true, attributes: true, attributeFilter: ['src'] });
  return quan;
}

/* ═══════════════════════════════════════════════════════════════════════════════════════════════
 * GHÉP SỔ THÀNH TỪNG LƯỢT
 * ═══════════════════════════════════════════════════════════════════════════════════════════════
 * Hàng chờ là MỘT LUỒNG (`dangChay` + `await` tuần tự trong `chayHangCho`), nên các sự kiện của
 * một ô nằm liền khối giữa hai cú gán `currentTime`. Phép ghép dưới đây KHÔNG giả định điều ấy —
 * nó ĐO nó: `chongLan` đếm số lượt có cú gán mới trước khi lượt trước đóng.
 */

interface Luot {
  pha: number;
  tCt: number;
  dich: number;
  video: number;
  /** `video.duration` và `readyState` NGAY LÚC GÁN — hai số duy nhất giải thích được một lượt hỏng. */
  dai: number;
  readyState: number;
  tSk: number | null;
  drs: number[];
  dr_t: number[];
  gis: number[];
  tTb0: number | null;
  tbMs: number | null;
  bytes: number | null;
  tUrl: number | null;
  urlMs: number | null;
  url: string | null;
  tDom: number | null;
  tImg: number | null;
  napMs: number | null;
}

function ghepLuot(): {
  luot: Luot[];
  chongLan: number;
  nap: { ms: number; t: number }[];
  canvasThumb: number | null;
  soCanvasKhac: number;
  workerIds: number[];
} {
  /* CANVAS NÀO LÀ CANVAS CỦA THUMBNAIL: cái duy nhất gọi `toBlob`. `layCanvas` hâm nóng bằng một
     `toBlob` ngay lúc tạo, nên nó tự khai danh tính ở sự kiện đầu tiên của chính nó. Mọi canvas
     khác (sóng âm, thước) bị loại — nếu không thì `getImageData` của người khác đội lốt của ta. */
  let canvasThumb: number | null = null;
  for (const e of so) if (e.k === 'tb0' && e.c !== undefined) { canvasThumb = e.c; break; }
  const canvasKhac = new Set<number>();
  for (const e of so) if ((e.k === 'dr' || e.k === 'gi') && e.c !== undefined && e.c !== canvasThumb) canvasKhac.add(e.c);

  /* VIDEO NÀO LÀ WORKER: cái nằm ngoài màn (`left:-9999px`, xem `taoWorker`). Một `<video>` khác
     của app mà seek thì đó là việc của người khác, không phải của hàng chờ ô ảnh. */
  const workerIds: number[] = [];
  for (const e of so) if (e.k === 'vid' && e.b === 1 && e.a !== undefined) workerIds.push(e.a);
  const laWorker = new Set(workerIds);

  const ra: Luot[] = [];
  const nap: { ms: number; t: number }[] = [];
  let cur: Luot | null = null;
  let tLs: number | null = null;
  let phaHt = 0;

  for (const e of so) {
    switch (e.k) {
      case 'pha': phaHt = e.a ?? 0; break;
      case 'ls': if (laWorker.has(e.a ?? -1)) tLs = e.t; break;
      case 'lm':
        if (tLs !== null && laWorker.has(e.a ?? -1)) { nap.push({ ms: e.t - tLs, t: e.t }); tLs = null; }
        break;
      case 'ct': {
        if (!laWorker.has(e.a ?? -1)) break;
        const napGan = nap.length ? nap[nap.length - 1] : null;
        const phu = (e.s ?? '').split('|');
        cur = {
          pha: phaHt,
          tCt: e.t,
          dich: (e.b ?? 0) / 1000,
          video: e.a ?? 0,
          dai: Number(phu[1]),
          readyState: Number(phu[2]),
          tSk: null,
          drs: [],
          dr_t: [],
          gis: [],
          tTb0: null,
          tbMs: null,
          bytes: null,
          tUrl: null,
          urlMs: null,
          url: null,
          tDom: null,
          tImg: null,
          napMs: napGan && e.t - napGan.t < 50 ? napGan.ms : null,
        };
        ra.push(cur);
        break;
      }
      case 'sk': if (cur && cur.tSk === null && laWorker.has(e.a ?? -1)) cur.tSk = e.t; break;
      /* `ghi` đóng dấu lúc hàm ĐÃ CHẠY XONG, nên mốc của `drawImage` phải trừ ngược chính nó ra.
         Không trừ thì `treo_js_sau_seeked` (= mốc vẽ đầu − mốc `seeked`) NUỐT LUÔN tiền vẽ, và
         lượt đo trước đã in ra đúng cặp số song sinh 1001/1002 ms vì thế — hai chặng, một sự thật. */
      case 'dr': if (cur && e.c === canvasThumb) { cur.drs.push(e.a ?? 0); cur.dr_t.push(e.t - (e.a ?? 0)); } break;
      case 'gi': if (cur && e.c === canvasThumb) cur.gis.push(e.a ?? 0); break;
      case 'tb0': if (cur && cur.tTb0 === null && e.c === canvasThumb) cur.tTb0 = e.t; break;
      case 'tb1': if (cur && cur.tbMs === null && e.c === canvasThumb) { cur.tbMs = e.a ?? 0; cur.bytes = e.b ?? -1; } break;
      case 'u+':
        if (cur && cur.tUrl === null) { cur.tUrl = e.t; cur.urlMs = e.a ?? 0; cur.url = e.s ?? null; }
        break;
      default: break;
    }
  }

  /* CHỒNG LẤN THẬT SỰ, KHÔNG PHẢI «LƯỢT TRƯỚC HỎNG». Lượt đo đầu đếm mọi lượt không ra ảnh là
     chồng lấn và ra 50 — sai hẳn câu hỏi. Chồng lấn là: cú gán `currentTime` KẾ TIẾP xảy ra
     TRƯỚC khi `seeked` của lượt này bắn. Đó mới là hai cú seek cùng bay. */
  let chongLan = 0;
  for (let i = 0; i + 1 < ra.length; i += 1) {
    const a = ra[i];
    const b = ra[i + 1];
    if (a.tSk !== null && b.tCt < a.tSk) chongLan += 1;
  }

  const theoUrl = new Map<string, Luot>();
  for (const l of ra) if (l.url) theoUrl.set(l.url, l);
  for (const e of so) {
    if (e.k === 'dom+' && e.s) { const l = theoUrl.get(e.s); if (l && l.tDom === null) l.tDom = e.t; }
    if (e.k === 'il' && e.s) { const l = theoUrl.get(e.s); if (l && l.tImg === null) l.tImg = e.t; }
  }
  return { luot: ra, chongLan, nap, canvasThumb, soCanvasKhac: canvasKhac.size, workerIds };
}

const tong = (a: number[]): number => a.reduce((x, y) => x + y, 0);
/* TRUNG VỊ ĐỨNG CẠNH TRUNG BÌNH, KHÔNG THAY NÓ. Lượt đo đầu có MỘT ô tốn 1.000 ms `drawImage`
   (cú vẽ đầu tiên sau khi mount) và một mình nó kéo trung bình của cả pha lên gấp mười. Trung
   bình trả lời «cả lượt lấp dải tốn bao nhiêu», trung vị trả lời «một ô BÌNH THƯỜNG tốn bao
   nhiêu» — Boss cảm nhận cái thứ hai, hoá đơn thời gian là cái thứ nhất. */
const giua = (a: number[]): number => {
  if (!a.length) return 0;
  const b = [...a].sort((x, y) => x - y);
  return b[Math.floor(b.length / 2)];
};
const lam = (n: number, c = 1): number => Math.round(n * 10 ** c) / 10 ** c;

function bangChang(luot: Luot[]): Record<string, unknown> {
  const xong = luot.filter((l) => l.tUrl !== null);
  if (!xong.length) return { soLuot: luot.length, soXong: 0 };

  const nap = tong(xong.map((l) => l.napMs ?? 0));
  const seek = tong(xong.map((l) => (l.tSk !== null ? l.tSk - l.tCt : 0)));
  // Khe từ lúc `seeked` bắn tới lúc `drawImage` đầu tiên chạy: chi phí của chính JS/microtask.
  const treoJs = tong(xong.map((l) => (l.tSk !== null && l.dr_t.length ? Math.max(0, l.dr_t[0] - l.tSk) : 0)));
  const ve = tong(xong.map((l) => tong(l.drs)));
  const doc = tong(xong.map((l) => tong(l.gis)));
  // Vòng thử lại: khoảng cách giữa cú vẽ đầu và cú vẽ cuối, TRỪ đi chính tiền vẽ/đọc trong đó.
  const thuLai = tong(xong.map((l) => {
    if (l.dr_t.length < 2) return 0;
    const span = l.dr_t[l.dr_t.length - 1] - l.dr_t[0];
    return Math.max(0, span - (tong(l.drs) + tong(l.gis)));
  }));
  const jpeg = tong(xong.map((l) => l.tbMs ?? 0));
  const url = tong(xong.map((l) => l.urlMs ?? 0));
  const coDom = xong.filter((l) => l.tDom !== null);
  const commit = tong(coDom.map((l) => (l.tDom as number) - (l.tUrl as number)));
  const coImg = xong.filter((l) => l.tDom !== null && l.tImg !== null);
  const veMan = tong(coImg.map((l) => (l.tImg as number) - (l.tDom as number)));

  const tongLuot = tong(xong.map((l) => (l.tUrl as number) - l.tCt));
  const dauCuoi = Math.max(...xong.map((l) => l.tUrl as number)) - Math.min(...xong.map((l) => l.tCt));
  const chang: Record<string, number> = {
    nap_worker: nap,
    seek_giai_ma: seek,
    treo_js_sau_seeked: treoJs,
    drawImage: ve,
    getImageData: doc,
    ngu_60ms_thu_lai: thuLai,
    toBlob_jpeg: jpeg,
    createObjectURL: url,
    react_commit: commit,
    img_load: veMan,
  };
  const tongChang = tong(Object.values(chang));
  const pt: Record<string, string> = {};
  for (const [k, v] of Object.entries(chang)) {
    pt[k] = `${lam(v)} ms (${lam((v / Math.max(1, tongChang)) * 100)}%)`;
  }
  const moiO = (f: (l: Luot) => number): number[] => xong.map(f);
  const trungVi = {
    seek_giai_ma: lam(giua(moiO((l) => (l.tSk !== null ? l.tSk - l.tCt : 0))), 2),
    treo_js_sau_seeked: lam(giua(moiO((l) => (l.tSk !== null && l.dr_t.length ? Math.max(0, l.dr_t[0] - l.tSk) : 0))), 2),
    drawImage: lam(giua(moiO((l) => tong(l.drs))), 2),
    getImageData: lam(giua(moiO((l) => tong(l.gis))), 2),
    toBlob_jpeg: lam(giua(moiO((l) => l.tbMs ?? 0)), 2),
    react_commit: lam(giua(coDom.map((l) => (l.tDom as number) - (l.tUrl as number))), 2),
    img_load: lam(giua(coImg.map((l) => (l.tImg as number) - (l.tDom as number))), 2),
    tong_mot_o: lam(giua(moiO((l) => (l.tUrl as number) - l.tCt)), 2),
  };
  /* LƯỢT HỎNG — cú seek đã bay mà không ra ảnh. Ghi kèm `duration`/`readyState` lúc gán, vì đó là
     hai số duy nhất phân biệt «đích nằm ngoài phim» với «chưa có metadata» với «đã huỷ». */
  const hong = luot.filter((l) => l.tUrl === null).slice(0, 12).map((l) => ({
    giay: lam(l.dich, 2), dai: l.dai, readyState: l.readyState,
    coSeeked: l.tSk !== null, soVe: l.drs.length,
  }));
  return {
    soLuot: luot.length,
    soXong: xong.length,
    soHong: luot.length - xong.length,
    trungVi,
    hongMau: hong,
    msTrungBinhMotO: lam(tongLuot / xong.length),
    msTuGanCurrentTimeToiCreateObjectURL_tong: lam(tongLuot),
    msTuODauToiOCuoi_dongHoTuong: lam(dauCuoi),
    khe_ho_ngoai_chang: lam(dauCuoi - tongChang),
    chang_ms: Object.fromEntries(Object.entries(chang).map(([k, v]) => [k, lam(v)])),
    chang_phan_tram: pt,
    trungBinhMoiO: {
      nap_worker: lam(nap / xong.length, 2),
      seek_giai_ma: lam(seek / xong.length, 2),
      treo_js_sau_seeked: lam(treoJs / xong.length, 2),
      drawImage: lam(ve / xong.length, 2),
      getImageData: lam(doc / xong.length, 2),
      ngu_60ms_thu_lai: lam(thuLai / xong.length, 2),
      toBlob_jpeg: lam(jpeg / xong.length, 2),
      createObjectURL: lam(url / xong.length, 3),
      react_commit: lam(commit / Math.max(1, coDom.length), 2),
      img_load: lam(veMan / Math.max(1, coImg.length), 2),
    },
    soLanVeKhungMoiO: {
      trungBinh: lam(tong(xong.map((l) => l.drs.length)) / xong.length, 2),
      phanBo: (() => {
        const m: Record<string, number> = {};
        for (const l of xong) m[String(l.drs.length)] = (m[String(l.drs.length)] ?? 0) + 1;
        return m;
      })(),
    },
    bytesJpegTrungBinh: lam(tong(xong.map((l) => l.bytes ?? 0)) / xong.length),
    soODaLenDom: coDom.length,
    soODaVeXong: coImg.length,
    /* CÚ ĐẮT NHẤT, KHÔNG PHẢI TRUNG BÌNH. Một cú `drawImage` 1.000 ms giữa 119 cú 0 ms là ĐÚNG cái
       Boss gọi là «giật»: trung bình không thấy nó, trung vị càng không, chỉ danh sách này thấy. */
    cuChamNhat: {
      drawImage: [...xong.flatMap((l) => l.drs)].sort((a, b) => b - a).slice(0, 8).map((x) => lam(x, 1)),
      getImageData: [...xong.flatMap((l) => l.gis)].sort((a, b) => b - a).slice(0, 8).map((x) => lam(x, 1)),
      seek: xong.map((l) => (l.tSk !== null ? l.tSk - l.tCt : 0)).sort((a, b) => b - a).slice(0, 8).map((x) => lam(x, 1)),
      toBlob: xong.map((l) => l.tbMs ?? 0).sort((a, b) => b - a).slice(0, 8).map((x) => lam(x, 1)),
      tong_mot_o: xong.map((l) => (l.tUrl as number) - l.tCt).sort((a, b) => b - a).slice(0, 8).map((x) => lam(x, 1)),
    },
    soCuTrenNguong: {
      drawImage_tren_50ms: xong.flatMap((l) => l.drs).filter((x) => x > 50).length,
      getImageData_tren_50ms: xong.flatMap((l) => l.gis).filter((x) => x > 50).length,
      seek_tren_100ms: xong.filter((l) => l.tSk !== null && l.tSk - l.tCt > 100).length,
      mot_o_tren_200ms: xong.filter((l) => (l.tUrl as number) - l.tCt > 200).length,
    },
  };
}

/* ═══════════════════════════════════════════════════════════════════════════════════════════════
 * DÀN CẢNH + BA PHA
 * ═══════════════════════════════════════════════════════════════════════════════════════════════ */

async function doThat(): Promise<Record<string, unknown>> {
  camCamBien();

  const core = await tauriCore();
  const cauHinh = await core.invoke<{ fixtures?: unknown }>('tu_kiem_cau_hinh');
  const ds = (Array.isArray(cauHinh?.fixtures) ? cauHinh.fixtures : []) as NhanhDo[];
  const hinh = ds.filter((f) => f.nhanh?.startsWith('hinh')).sort((a, b) => a.nhanh.localeCompare(b.nhanh));
  if (hinh.length < 1) return { ok: false, loi: 'cần ít nhất 1 nhánh `hinh*`' };

  /* ── 1 · NẠP NGUỒN QUA ĐÚNG ĐƯỜNG APP NẠP ───────────────────────────────────────────────── */
  useStore.getState().clearAll();
  const nguonKhai: Record<string, unknown>[] = [];
  for (let i = 0; i < hinh.length; i += 1) {
    const p = hinh[i].path;
    const ten = p.split('/').pop() || `nguon-${i}.mp4`;
    const ref: SourceRef = { path: p, name: ten, sizeBytes: 0 } as SourceRef;
    const [url, probe] = await Promise.all([
      sourcePlaybackUrl(ref).catch(() => null),
      engine.probe(ref).catch(() => null),
    ]);
    if (!url) return { ok: false, loi: `không dựng được URL phát cho ${p}` };
    const dai = probe?.durationSec ?? 0;
    if (!(dai > 0)) return { ok: false, loi: `ffprobe không trả độ dài cho ${p}` };
    if (i === 0) {
      useStore.getState().setSourceRef(ref);
      useStore.getState().setProbe(probe);
      useStore.getState().setVideoSource(url, ten, dai);
      useStore.getState().loadSourceClip(ten, dai);
    } else {
      const id = useStore.getState().addSourceEntry(ref);
      if (!id) return { ok: false, loi: `addSourceEntry từ chối ${p}` };
      useStore.getState().loadSourceClip(ten, dai, { append: true, sourceId: id });
      useStore.getState().updateSourceMedia(id, { probe, url });
    }
    nguonKhai.push({
      ten,
      khung: `${probe?.video?.width ?? 0}×${probe?.video?.height ?? 0}`,
      dai: lam(dai, 2),
    });
  }

  /* ── 2 · CẮT MỖI THANH THÀNH BỐN CLIP ────────────────────────────────────────────────────── */
  for (let vong = 0; vong < 2; vong += 1) {
    const bars = useStore.getState().segments.filter((s) => !s.isGroup);
    for (const s of bars) {
      const dai = exactTimelineDuration(s);
      if (dai < 4) continue;
      useStore.getState().splitSegmentAt(s.id, s.timelineStart + dai / 2);
    }
  }
  const soClip = useStore.getState().segments.length;

  /* ── 3 · MOUNT `<Timeline>` THẬT ─────────────────────────────────────────────────────────── */
  const tMount = performance.now();
  const host = document.getElementById('root') || document.body.appendChild(document.createElement('div'));
  host.style.width = '1400px';
  host.style.height = '420px';
  /* BẤM GIỜ PHA 1 TRƯỚC KHI MOUNT. Lượt đo trước bấm sau khi zoom đã đứng yên và ra «pha 1: không
     lượt nào ra ảnh» — vì cả lượt lấp dải lần đầu đã chạy xong trong 3,9 giây chờ zoom. Cái Boss
     nhìn thấy là ĐÚNG khoảng ấy, nên nó phải nằm TRONG pha 1. */
  ghi('pha', 1);
  createRoot(host).render(React.createElement(Timeline));
  for (let i = 0; i < 200 && host.querySelectorAll('*').length < 20; i += 1) await ngu(10);

  /* Luật «tự vừa khung» ghi đè zoom một nhịp sau khi tư liệu vào — đặt lại tới khi nó đứng yên
     (đúng bài học của `doThumb`: một lượt chạy về zoom 90 và ra 0 ô ảnh). */
  const datZoom = async (z: number): Promise<void> => {
    for (let i = 0; i < 12; i += 1) {
      if (useStore.getState().timelineZoom !== z) useStore.getState().setTimelineZoom(z);
      await ngu(200);
      if (useStore.getState().timelineZoom === z && i >= 3) break;
    }
  };
  await ngu(1500);
  await datZoom(120);

  const demO = (): number => host.querySelectorAll('[data-filmstrip-o],[data-filmstrip-cho]').length;

  /* ── POSITIVE CONTROL DC1 · rAF (`docs/BAY-NATIVE.md` §C-39) ─────────────────────────── */
  const rafDem = await new Promise<number>((res) => {
    let n = 0;
    const h = (): void => { n += 1; requestAnimationFrame(h); };
    requestAnimationFrame(h);
    setTimeout(() => res(n), 500);
  });

  /* ── ĐỐI CHỨNG DƯƠNG DC4 · thước đo được một khoảng đã biết ───────────────────────────────── */
  const tBurn = performance.now();
  { const het = tBurn + 150; while (performance.now() < het) { /* đốt */ } }
  const dcBurn = lam(performance.now() - tBurn, 2);

  /* ── PHA 1 · LẤP DẢI LẦN ĐẦU ─────────────────────────────────────────────────────────────── */
  const t1 = tMount;
  // Đợi tới khi hàng chờ lặng: không có `createObjectURL` mới trong 2 giây liên tiếp.
  let cuoiUrl = dem.url;
  let lang = 0;
  for (let i = 0; i < 240 && lang < 8; i += 1) {
    await ngu(250);
    if (dem.url !== cuoiUrl) { cuoiUrl = dem.url; lang = 0; } else lang += 1;
  }
  const t1Het = performance.now();
  const oPha1 = demO();

  /* ── PHA 2 · ZOOM VÀO MỘT BÁT ĐỘ (pps ×2 ⇒ Δzoom = ln2/ln1.055 ≈ 13) ─────────────────────── */
  ghi('pha', 2);
  const domTruocZoom = dem.dom;
  const urlTruocZoom = dem.url;
  const t2 = performance.now();
  await datZoom(133);
  cuoiUrl = dem.url; lang = 0;
  for (let i = 0; i < 240 && lang < 8; i += 1) {
    await ngu(250);
    if (dem.url !== cuoiUrl) { cuoiUrl = dem.url; lang = 0; } else lang += 1;
  }
  const t2Het = performance.now();
  const oPha2 = demO();

  /* ── PHA 3 · CUỘN NGANG NHIỀU NHỊP LIÊN TIẾP (đúng thao tác của Boss) ────────────────────── */
  ghi('pha', 3);
  const cuon = host.querySelector<HTMLElement>('.cut-scroll')
    ?? host.querySelector<HTMLElement>('.overflow-x-auto');
  const t3 = performance.now();
  let soNhipCuon = 0;
  if (cuon) {
    const buoc = Math.max(400, Math.floor(cuon.clientWidth * 0.6));
    for (let i = 0; i < 6; i += 1) {
      const truoc = cuon.scrollLeft;
      cuon.scrollLeft = truoc + buoc;
      soNhipCuon += 1;
      await ngu(220);
      if (cuon.scrollLeft <= truoc + 1) break;
    }
  }
  cuoiUrl = dem.url; lang = 0;
  for (let i = 0; i < 200 && lang < 8; i += 1) {
    await ngu(250);
    if (dem.url !== cuoiUrl) { cuoiUrl = dem.url; lang = 0; } else lang += 1;
  }
  const t3Het = performance.now();

  /* ── GHÉP SỔ ─────────────────────────────────────────────────────────────────────────────── */
  const { luot, chongLan, nap, canvasThumb, soCanvasKhac, workerIds } = ghepLuot();
  const theoPha = (n: number): Luot[] => luot.filter((l) => l.pha === n);

  /* Câu ③ — ô CHỜ mount rồi rời DOM khi CHƯA có ảnh, và có quay lại không. */
  const choMo = new Map<string, number>();
  let choBoGiua = 0;
  let choXinLai = 0;
  const daBo = new Set<string>();
  for (const e of so) {
    if (e.k === 'cho+') {
      const k = e.s ?? '';
      choMo.set(k, (choMo.get(k) ?? 0) + 1);
      if (daBo.has(k)) choXinLai += 1;
    } else if (e.k === 'cho-') {
      const k = e.s ?? '';
      const n = (choMo.get(k) ?? 0) - 1;
      if (n <= 0) choMo.delete(k); else choMo.set(k, n);
      choBoGiua += 1;
      daBo.add(k);
    }
  }
  /* Giải mã PHÍ: blob: URL tạo ra rồi không bao giờ có `<img>` nào đeo. */
  const urlLenDom = new Set(so.filter((e) => e.k === 'dom+' && e.s).map((e) => e.s as string));
  const urlTao = so.filter((e) => e.k === 'u+' && e.s).map((e) => e.s as string);
  const giaiMaPhi = urlTao.filter((u) => !urlLenDom.has(u)).length;
  const urlNha = so.filter((e) => e.k === 'u-').length;

  return {
    ok: true,
    ban: 'DO-1-mili-giay-di-dau',
    nguon: nguonKhai,
    soClip,
    soThe: host.querySelectorAll('[data-seg-id]').length,
    zoomCuoi: useStore.getState().timelineZoom,
    coCuon: Boolean(cuon),

    /* ── ĐỐI CHỨNG DƯƠNG ── */
    doiChungDuong: {
      DC1_raf_500ms: rafDem,
      DC1_ket: rafDem > 5 ? 'CỬA SỔ CÓ COMPOSITE — số «vẽ lên màn» dùng được'
        : 'rAF KHÔNG BẮN (bẫy #39) — mọi số về nhịp vẽ phải vứt',
      DC2_cam_bien: { ...dem },
      DC2_ket: dem.dr > 0 && dem.tb > 0 && dem.url > 0 && dem.sk > 0
        ? 'mọi cảm biến có số' : 'CÓ CẢM BIẾN RA 0 — vứt cả lượt',
      DC3_seeking_bat_sau_gan: `${seekingSauGan}/${ganTong}`,
      DC3_ket: dem.sk > 0 && seekingSauGan > 0
        ? 'cú seek là THẬT (không phải jsdom trả lời hộ — bẫy #46)'
        : 'KHÔNG có cú seek thật nào — vứt cả lượt',
      DC4_dot_150ms_do_lai: dcBurn,
      DC5_mutation_thay_o: dem.dom,
      DC6_so_o_truoc_sau_zoom: { truoc: oPha1, sau: oPha2 },
      DC6_ket: oPha2 !== oPha1 ? 'zoom ĐÃ đổi mật độ ô — câu ③ có nghĩa'
        : 'ZOOM KHÔNG ĐỔI SỐ Ô — mọi con số «bỏ giữa chừng» ở dưới vô nghĩa',
    },

    /* ── ① CHẶNG NÀO BAO NHIÊU PHẦN TRĂM ── */
    pha1_lap_dai_lan_dau: {
      giay_dong_ho_tuong: lam((t1Het - t1) / 1000, 2),
      ...bangChang(theoPha(1)),
    },
    pha2_zoom_vao_mot_bat_do: {
      giay_dong_ho_tuong: lam((t2Het - t2) / 1000, 2),
      o_moi_phai_giai_ma: dem.url - urlTruocZoom,
      o_moi_len_dom: dem.dom - domTruocZoom,
      ...bangChang(theoPha(2)),
    },
    pha3_cuon_ngang: {
      giay_dong_ho_tuong: lam((t3Het - t3) / 1000, 2),
      soNhipCuon,
      ...bangChang(theoPha(3)),
    },
    tat_ca_cac_pha: bangChang(luot),

    /* ═══ CÚ 1 GIÂY DÍNH VÀO CÁI GÌ ═══════════════════════════════════════════════════════════
       Trung vị `drawImage` là 0 ms, nhưng BẢY ô tốn ~1000 ms mỗi ô trong ĐÚNG MỘT cú vẽ — và bảy
       ô ấy ăn hết gần sáu phần mười toàn bộ ngân sách. Một con số đúng 1.000 ms lặp lại thì không
       phải «máy chậm», nó là một cái HẸN GIỜ. Bảng dưới hỏi thẳng: cú đắt ấy có phải LƯỢT ĐẦU
       TIÊN của một thẻ `<video>` VỪA ĐƯỢC DỰNG LẠI không (`layWorker` huỷ và dựng lại phần tử mỗi
       lần đổi URL nguồn). */
    cuMotGiay: (() => {
      const thuTu = new Map<number, number>();
      const ds = luot.map((l) => {
        const i = (thuTu.get(l.video) ?? 0);
        thuTu.set(l.video, i + 1);
        return { l, thuTuTrongVideo: i };
      });
      const dat = ds.filter((x) => Math.max(0, ...x.l.drs) > 200);
      let chuyenNguon = 0;
      for (let i = 1; i < luot.length; i += 1) if (luot[i].video !== luot[i - 1].video) chuyenNguon += 1;
      return {
        soLuotDatTren200ms: dat.length,
        soLanDoiTheVideoGiuaHaiLuot: chuyenNguon,
        /* Câu trả lời nằm ở cột `thuTuTrongVideo`: 0 nghĩa là ô ĐẦU của một phần tử mới. */
        datChiTiet: dat.map((x) => ({
          pha: x.l.pha,
          video: x.l.video,
          thuTuTrongVideo: x.thuTuTrongVideo,
          giay: lam(x.l.dich, 2),
          veMax: lam(Math.max(0, ...x.l.drs), 1),
          napMs: lam(x.l.napMs ?? 0, 1),
          seekMs: x.l.tSk !== null ? lam(x.l.tSk - x.l.tCt, 1) : null,
        })),
        /* Đối chứng ngược: lượt ĐẦU của mỗi phần tử video tốn bao nhiêu, so với lượt thứ hai. */
        luotDauMoiVideo: ds.filter((x) => x.thuTuTrongVideo === 0).map((x) => ({
          video: x.l.video, veMax: lam(Math.max(0, ...x.l.drs), 1),
          tong: x.l.tUrl !== null ? lam(x.l.tUrl - x.l.tCt, 1) : null,
        })),
        luotHaiMoiVideo: ds.filter((x) => x.thuTuTrongVideo === 1).map((x) => ({
          video: x.l.video, veMax: lam(Math.max(0, ...x.l.drs), 1),
          tong: x.l.tUrl !== null ? lam(x.l.tUrl - x.l.tCt, 1) : null,
        })),
      };
    })(),

    /* ── ② TUẦN TỰ HAY SONG SONG, MẤY THẺ `<video>` ── */
    hangDoi: {
      soTheVideoDaTonTai: soVideo,
      soTheVideoThoNgoaiMan: workerIds.length,
      soCanvas: soCanvas,
      canvasCuaThumbnail: canvasThumb,
      soCanvasKhacDaLoaiKhoiSoDo: soCanvasKhac,
      soLuotChongLan: chongLan,
      ket: chongLan === 0
        ? 'TUẦN TỰ — không cú seek nào bay khi cú trước chưa về đích'
        : `CÓ CHỒNG LẤN ${chongLan} lượt`,
      soLanNapLaiWorker: nap.length,
      msNapLaiWorker_tong: lam(tong(nap.map((n) => n.ms))),
      msNapLaiWorker_trungBinh: nap.length ? lam(tong(nap.map((n) => n.ms)) / nap.length, 2) : 0,
    },

    /* ── ③ BỎ GIỮA CHỪNG / XIN LẠI ── */
    boGiuaChung: {
      o_cho_roi_dom_khi_chua_co_anh: choBoGiua,
      o_cho_quay_lai_sau_khi_da_roi: choXinLai,
      giai_ma_phi_url_khong_ai_deo: giaiMaPhi,
      url_tao: dem.url,
      url_nha: urlNha,
    },

    /* Mẫu thô để soi tay — 3 lượt đầu của mỗi pha. */
    mauTho: [1, 2, 3].flatMap((p) => theoPha(p).slice(0, 3).map((l) => ({
      pha: p,
      giay: lam(l.dich, 2),
      nap: lam(l.napMs ?? 0, 1),
      seek: l.tSk !== null ? lam(l.tSk - l.tCt, 1) : null,
      soVe: l.drs.length,
      ve: lam(tong(l.drs), 2),
      doc: lam(tong(l.gis), 2),
      jpeg: lam(l.tbMs ?? 0, 1),
      commit: l.tDom !== null && l.tUrl !== null ? lam(l.tDom - l.tUrl, 1) : null,
      img: l.tImg !== null && l.tDom !== null ? lam(l.tImg - l.tDom, 1) : null,
      tong: l.tUrl !== null ? lam(l.tUrl - l.tCt, 1) : null,
    }))),
    soSuKien: so.length,
  };
}

export async function chayDoNhip(): Promise<void> {
  let kq: Record<string, unknown>;
  try {
    kq = await doThat();
  } catch (e) {
    kq = { ok: false, loi: String(e instanceof Error ? `${e.message}\n${e.stack}` : e) };
  }
  try {
    const core = await tauriCore();
    await core.invoke('tu_kiem_ket_qua', { json: JSON.stringify(kq) });
  } catch {
    // Không nộp được thì hạn giờ của `tukiem.rs` lo phần còn lại.
  }
}
