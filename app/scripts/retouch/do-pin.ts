/**
 * ════════════════════════════════════════════════════════════════════════════════════════════════
 * SỔ ĐIỂM DANH ĐỒNG HỒ — «app RẢNH thì còn cái gì đang chạy?» (mũi PIN, 30/08)
 * ════════════════════════════════════════════════════════════════════════════════════════════════
 *
 *   node scripts/retouch/run-vite.mjs scripts/retouch/do-pin.ts
 *
 * VÌ SAO ĐẾM CHỨ KHÔNG ĐO %CPU. Lệnh Đại ca ngày 30/08: *«gate thì ghim SỐ LƯỢNG timer/rAF đang
 * sống lúc rảnh (đếm được, tất định) chứ đừng gate theo %CPU»*. Lý do rất thực: %CPU của cùng một
 * bản mã đổi theo tải máy, theo nhiệt, theo việc Đại ca có đang mở Chrome hay không — một ngưỡng
 * cứng ở đó sẽ đỏ vì thời tiết. Còn «lúc app rảnh có bao nhiêu `setInterval` còn sống, và chúng
 * gõ bao nhiêu nhịp một giây» là một con số NGUYÊN, tất định, và nó là NGUYÊN NHÂN của %CPU chứ
 * không phải cái bóng của nó.
 *
 * ĐO CÁI GÌ, VÀ VÌ SAO ĐÚNG NĂM CỘT ẤY:
 *   · `interval`   — số `setInterval` còn sống. Mỗi cái là một lời hẹn VĨNH VIỄN: nó đánh thức
 *                    CPU đều đặn tới khi bị `clearInterval`, kể cả khi cửa sổ bị che.
 *   · `hẹn`        — số `setTimeout` CÒN TREO. Cột này bắt thứ mà cột `interval` mù: một chuỗi
 *                    `setTimeout` TỰ HẸN LẠI (đúng khuôn của vòng hỏi `/health`) luôn có đúng
 *                    một cái treo — đó là chữ ký nhận dạng của nó.
 *   · `rAF`        — số `requestAnimationFrame` treo sau khi mọi thứ đã lặng. Một cái lúc rảnh
 *                    = một vòng vẽ đang quay = 60 lần/giây đánh thức cả CPU lẫn GPU.
 *   · `nhịp/4s`    — số lần callback của MÃ APP chạy trong cửa sổ rảnh. Đây là con số tỉ lệ
 *                    thuận với điện: một hẹn 100 ms tốn gấp mười một hẹn 1 000 ms, dù cả hai
 *                    đều chỉ đếm là «một cái hẹn».
 *   · `ghi store` / `vẽ lại App` — CÔNG mà mỗi nhịp ấy kéo theo. Một vòng hỏi im lặng và một
 *                    vòng hỏi bắt cả cây React vẽ lại là hai chuyện hoàn toàn khác nhau, và
 *                    không cột nào ở trên phân biệt được chúng.
 *
 * VÌ SAO jsdom ĐỦ Ở ĐÂY (dù §I-bis 15/16 cấm đo HÌNH DẠNG bằng jsdom): `setInterval`/`setTimeout`
 * /`rAF` là hợp đồng của JS chứ không phải của layout engine — cây React quyết định gọi hay không
 * gọi chúng, và cây React ấy là THẬT ở đây.
 *
 * CÁI FILE NÀY KHÔNG ĐO **animation CSS** — jsdom không chạy cascade Tailwind nên
 * `animate-spin`/`animate-pulse` vô hình ở đây, và điều đó KHÔNG đổi. Cái đã đổi là chỗ trả lời:
 * từ 08/09 câu ấy có cổng riêng, `npm run check:animation`
 * (`scripts/tukiem/doAnimation.ts` + `scripts/tukiem/chay-do-animation.mjs`), đo bằng
 * `document.getAnimations()` trong CHROME THẬT — bốn phép ANI-00…ANI-03, đo được «0 animation
 * chạy» ở cả năm chỗ rảnh (retouch · retouch§design · cut · download · minimax).
 *
 * Dòng cũ ở đây ghi «soát BẰNG TAY ngày 30/08 — 16 `animate-spin` + 5 `animate-pulse`». Con số
 * ấy đã hết hạn trước khi ai kịp đọc lại: đếm ngày 08/09 ra 20 và 6. Năm chỗ mới vào trong mười
 * ngày, đúng thứ dòng cũ tự cảnh báo («ai thêm một spinner thường trực sẽ không bị ai chặn») —
 * nên đừng chép một con số đếm tay vào đây nữa, hãy để `check:animation` đếm.
 *
 * The rule this ledger guards is `WS-RETOUCH.md` §B11: health polling sleeps while the window is hidden,
 * and an unchanged health reply writes nothing to the store.
 */
import { realpathSync } from 'node:fs';
import { moMoiTruong } from '../cut/dom-that';
const { win } = moMoiTruong();
const g: any = globalThis;

/* ════════════════════════════════════════════════════════════════════════════════════════════════
 * SỔ GHI — cài TRƯỚC khi import React, vì effect chạy ngay lúc mount
 * ══════════════════════════════════════════════════════════════════════════════════════════════ */

export interface MucSo {
  loai: 'interval' | 'timeout' | 'raf';
  delay: number;
  /** Ai đã đặt cái hẹn này — xem `noiGoi()`. */
  noi: string;
}

const so = new Map<number, MucSo>();
let dem = 0;
/**
 * Nhịp theo NƠI ĐẶT HẸN, cộng ĐÚNG LÚC callback chạy.
 *
 * Không có sổ «tổng» riêng bên cạnh: tổng là phép cộng của sổ này, và một biến tổng chạy song
 * song chỉ là chỗ để hai con số lệch nhau.
 */
const nhipTheoNoi = new Map<string, number>();

/**
 * AI ĐÃ ĐẶT CÁI HẸN NÀY.
 *
 * BẪY ĐÃ TRẢ GIÁ (30/08, hai lượt đo mất trắng): dưới `run-vite.mjs` mã app KHÔNG chạy từ file —
 * `ssrLoadModule` nhét mỗi module vào một `eval`, nên mọi khung stack của `src/…` hiện ra là
 * `at eval (eval at runInlinedModule (…/vite/dist/node/module-runner.js), <anonymous>:12:9)`:
 * KHÔNG có chữ `src/` nào. Một máy đo lọc theo `src/` ở đây trả về 0 cho mọi màn — và số 0 ấy
 * trông y hệt một tin mừng.
 *
 * Nên phân biệt theo chiều NGƯỢC LẠI: `node_modules` được vite để cho Node nạp thật nên khung
 * của chúng CÓ đường dẫn thật. Khung không mang `node_modules` = mã app. Kèm 80 ký tự đầu của
 * chính callback, vì `<anonymous>:12:9` một mình thì không ai tra ra được chỗ nào.
 *
 * BẪY THỨ BA (đo 24/09) — HÌNH DẠNG KHUNG APP TUỲ ĐƯỜNG DẪN KHO CÓ DẤU CÁCH HAY KHÔNG. Vite gắn
 * `//# sourceURL=<đường tuyệt đối của module>` vào mỗi module nó eval, và V8 BỎ QUA một sourceURL
 * có khoảng trắng. Kho của Boss nằm dưới «App SKY Engine» ⇒ sourceURL bị bỏ ⇒ khung đọc
 * `<anonymous>:d:c` như hai bẫy trên. Chạy từ một cây KHÔNG dấu cách (worktree `/tmp/sky-lan…`) thì
 * V8 dùng sourceURL ⇒ khung đọc `at f (/private/tmp/…/app/src/x.ts:6:17)` — không `<anonymous>`, không
 * `node_modules` ⇒ `(không rõ)` ⇒ máy đo mù: PIN-00 đỏ «0 interval · 0 hẹn · 0 nhịp/4s» cùng ba đối
 * chứng dương, còn các phép chính xanh vì mù. Nên khung app có HAI hình, `laKhungApp` nhận cả hai.
 */
/** Gốc vite của lượt đo — `run-vite.mjs` dựng server với `root: process.cwd()`; vite trả `mod.id` theo đường THẬT. */
const GOC_VITE = realpathSync(process.cwd());
function laKhungApp(dong: string): boolean {
  if (/<anonymous>:\d+:\d+\)?$/.test(dong)) return true; // đường có dấu cách: sourceURL bị bỏ
  // Đường không dấu cách: vị trí là file thật dưới gốc vite, ngoài `node_modules`. `file://` là
  // module Node tự nạp (chính `run-vite.mjs`) — người lái, không phải mã app.
  const m = /\((\/[^()]*):\d+:\d+\)$|^at (\/[^()]*):\d+:\d+$/.exec(dong);
  const tep = m?.[1] ?? m?.[2];
  return tep !== undefined && tep.startsWith(`${GOC_VITE}/`) && !tep.includes('/node_modules/');
}
function noiGoi(cb: unknown): string {
  const raw = (new Error().stack ?? '').split('\n');
  // [0] "Error", [1] noiGoi, [2] bản bọc trong file này → người gọi thật bắt đầu từ [3].
  for (const line of raw.slice(3)) {
    /* HỎI «CÓ PHẢI MÃ APP» TRƯỚC, và thứ tự ấy là cả phép đo (bẫy thứ hai, cùng ngày): khung
       của mã app đọc nguyên văn là
         at eval (eval at runInlinedModule (file:///…/node_modules/vite/…/module-runner.js:1062:11), <anonymous>:12:9)
       — tức nó CHỨA chữ `node_modules`, của chính vite. Hỏi `node_modules` trước thì 100 % khung
       app bị dán nhãn «của vite» và bảng đo lại toàn số 0. Dấu hiệu thật của mã app là đuôi
       `<anonymous>:dòng:cột` (hoặc hình thứ hai của bẫy thứ ba); khung node_modules thật thì không. */
    if (laKhungApp(line.trim())) {
      const than = typeof cb === 'function' ? String(cb).replace(/\s+/g, ' ').slice(0, 90) : '';
      return `app · ${than}`;
    }
    const m = /\/(node_modules\/[^\s):]+)/.exec(line);
    if (m) return m[1];
  }
  return '(không rõ)';
}

/* HAI TẦNG ĐỒNG HỒ, VÀ VÌ SAO KHÔNG ĐƯỢC TRỎ CHÚNG VÀO NHAU (bẫy đã trả giá ngay lúc dựng file
   này): mã app gọi `window.setTimeout` ở chỗ này và `setTimeout` trần ở chỗ khác. Nếu cả hai bản
   bọc cùng gọi xuống `window.setTimeout` của jsdom thì SẬP NGĂN XẾP — jsdom, bên trong
   `timerInitializationSteps`, tự gọi `setTimeout` TOÀN CỤC để hẹn giờ thật, và cái ấy giờ là bản
   bọc của ta ⇒ vòng vô hạn. Nên: bản bọc của `window` gọi xuống jsdom, bản bọc toàn cục gọi
   xuống đồng hồ THẬT của Node. Hai đường, không cắt nhau. */
const jsdomSetInterval = win.setInterval.bind(win);
const jsdomClearInterval = win.clearInterval.bind(win);
const jsdomSetTimeout = win.setTimeout.bind(win);
const jsdomClearTimeout = win.clearTimeout.bind(win);
const nodeSetInterval: any = g.setInterval;
const nodeClearInterval: any = g.clearInterval;
const thatSetTimeout: any = g.setTimeout;
const nodeClearTimeout: any = g.clearTimeout;

/** id của ta → id thật, và chiều ngược lại. Một sổ chung cho cả hai tầng (id của ta là số tăng). */
const thatId2 = new Map<number, any>();
const huyCua = new Map<number, any>();

function boc(loai: 'interval' | 'timeout', dat: any, huy: any) {
  return (cb: any, delay = 0, ...rest: any[]) => {
    const id = ++dem;
    const muc: MucSo = { loai, delay, noi: noiGoi(cb) };
    so.set(id, muc);
    const goi = (...a: any[]) => {
      /* MỘT NHỊP LÀ MỘT NHỊP, dù nó đến từ `setInterval` hay từ một chuỗi `setTimeout` TỰ HẸN
         LẠI. Bẫy đã trả giá ngay lượt đo đầu (30/08): bản đầu chỉ cộng nhịp của các mục CÒN
         SỐNG trong sổ, mà một `setTimeout` bị xoá khỏi sổ ĐÚNG LÚC nó bắn — nên vòng hỏi
         `/health` của store (`startHealthWatch`, một chuỗi `setTimeout` tự hẹn lại 2 s) hiện ra
         là 0 nhịp/giây. Bảng đo nói app im lặng trong khi nó đang gõ cửa engine mỗi hai giây. */
      nhipTheoNoi.set(muc.noi, (nhipTheoNoi.get(muc.noi) ?? 0) + 1);
      if (loai === 'timeout') so.delete(id);
      if (typeof cb === 'function') cb(...a);
    };
    const thatId = dat(goi, delay, ...rest);
    thatId2.set(id, thatId);
    huyCua.set(id, huy);
    return id;
  };
}

function bocHuy(huyMacDinh: any) {
  return (id: any) => {
    const t = thatId2.get(id);
    if (t !== undefined) {
      so.delete(id);
      thatId2.delete(id);
      (huyCua.get(id) ?? huyMacDinh)(t);
      huyCua.delete(id);
      return;
    }
    huyMacDinh(id); // id lạ — vẫn phải huỷ thật
  };
}

win.setInterval = boc('interval', jsdomSetInterval, jsdomClearInterval);
win.setTimeout = boc('timeout', jsdomSetTimeout, jsdomClearTimeout);
win.clearInterval = bocHuy(jsdomClearInterval);
win.clearTimeout = bocHuy(jsdomClearTimeout);
g.setInterval = boc('interval', nodeSetInterval, nodeClearInterval);
g.setTimeout = boc('timeout', thatSetTimeout, nodeClearTimeout);
g.clearInterval = bocHuy(nodeClearInterval);
g.clearTimeout = bocHuy(nodeClearTimeout);

/* rAF có SỔ RIÊNG. Nó chạy trên lưng `setTimeout` (jsdom không có vòng vẽ), nhưng phải đếm riêng:
   một rAF treo lúc rảnh nói một câu khác hẳn một `setTimeout` treo — nó là vòng lặp vẽ. */
const soRaf = new Map<number, MucSo>();
let demRaf = 0;
g.window.requestAnimationFrame = (cb: any) => {
  const id = ++demRaf;
  const muc: MucSo = { loai: 'raf', delay: 16, noi: noiGoi(cb) };
  soRaf.set(id, muc);
  const t = thatSetTimeout(() => {
    soRaf.delete(id);
    rafTimer.delete(id);
    rafDaChay.push(muc);
    cb(performance.now());
  }, 0);
  rafTimer.set(id, t);
  return id;
};
const rafTimer = new Map<number, any>();
/** rAF đã bắn trong cửa sổ đo — dùng để đếm nhịp (một vòng lặp tự hẹn lại sinh ra hàng trăm mục). */
let rafDaChay: MucSo[] = [];
g.window.cancelAnimationFrame = (id: any) => {
  const t = rafTimer.get(id);
  if (t !== undefined) nodeClearTimeout(t);
  rafTimer.delete(id);
  soRaf.delete(id);
};
g.requestAnimationFrame = g.window.requestAnimationFrame;
g.cancelAnimationFrame = g.window.cancelAnimationFrame;

/* ── phần môi trường còn lại, giống check-uxui.ts ────────────────────────────────────────────── */
g.IS_REACT_ACT_ENVIRONMENT = true;
g.window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
g.matchMedia = g.window.matchMedia;
class RO { observe() {} unobserve() {} disconnect() {} }
g.window.ResizeObserver = RO; g.ResizeObserver = RO;
class IO { observe() {} unobserve() {} disconnect() {} }
g.window.IntersectionObserver = IO; g.IntersectionObserver = IO;
g.window.scrollTo = () => {};
g.window.HTMLCanvasElement.prototype.getContext = () => null;
g.localStorage = g.window.localStorage;
g.Image = g.window.Image;
g.URL.createObjectURL = () => 'blob:pin';
g.URL.revokeObjectURL = () => {};

/** Engine giả: trả lời rỗng hợp lệ NGAY, để cây React sống mà không cần mạng. */
let engineChet = false;
/** Bật/tắt «engine chết» — cắt `fetch` là cắt đúng thứ một engine chết cắt. */
export function datEngineChet(v: boolean): void { engineChet = v; }
/** Số bản engine giả khai ra. Đổi nó = `/health` trả một câu KHÁC (đối chứng cho phép so nội dung). */
let engineVersion = '0';
export function datEngineVersion(v: string): void { engineVersion = v; }
g.fetch = async (url: string) => {
  if (engineChet) throw new Error('engine offline (giả)');
  return {
    ok: true, status: 200, statusText: 'OK', headers: { get: () => null },
    blob: async () => ({ size: 0, type: 'image/jpeg' }),
    /* `/health` phải trả `ok: true`. Nếu không, `checkHealth` xếp engine vào 'degraded' và vòng
       hỏi siết xuống 2 s — bảng đo khi đó đo màn ENGINE HỎNG ở MỌI dòng, tức nó nói app khoẻ
       đang gõ cửa engine hai giây một lần. Màn engine hỏng có dòng riêng ở cuối bảng. */
    json: async () =>
      String(url).includes('/presets') ? { presets: [], dir: '/tmp' }
        : String(url).includes('/health') ? { ok: true, app: 'x', version: engineVersion, apiVersion: '0', missing: [], platform: 'test', features: [] }
          : {},
    text: async () => '', arrayBuffer: async () => new ArrayBuffer(0), body: null, url: String(url),
  };
};
g.window.fetch = g.fetch;

/* ════════════════════════════════════════════════════════════════════════════════════════════════
 * PHÉP ĐO
 * ══════════════════════════════════════════════════════════════════════════════════════════════ */

export const nghi = (ms: number) => new Promise((r) => thatSetTimeout(r, ms));

/** Che / bỏ che cửa sổ — jsdom để `visibilityState` là getter chỉ-đọc, phải định nghĩa đè. */
export function che(an: boolean): void {
  Object.defineProperty(win.document, 'visibilityState', { value: an ? 'hidden' : 'visible', configurable: true });
  Object.defineProperty(win.document, 'hidden', { value: an, configurable: true });
  win.document.dispatchEvent(new win.Event('visibilitychange'));
}

export interface BangDo {
  man: string;
  /** `setInterval` còn sống, do mã trong `src/` đặt. */
  interval: number;
  /** `setTimeout` CÒN TREO do mã trong `src/` đặt — chỗ trốn của các chuỗi tự-hẹn-lại. */
  hen: number;
  /** rAF còn treo — một cái lúc rảnh là một vòng vẽ đang quay. */
  raf: number;
  /** Số lần callback của `src/` chạy trong CỬA SỔ RẢNH 4 giây. */
  nhip4s: number;
  /** Số lượt store báo có thay đổi trong cửa sổ rảnh — mỗi lượt là một lần React phải nghĩ. */
  ghi4s: number;
  /**
   * Số lượt `health` ĐỔI THAM CHIẾU trong cửa sổ rảnh.
   *
   * Vì sao nó xứng một cột riêng: `health` nằm trong DANH SÁCH TRẮNG của `selectAppState`
   * (`App.tsx` › `selectAppState`), và chú thích ngay trên danh sách ấy nói thẳng — *«Thêm một khoá vào đây là
   * nhận rằng mỗi lần nó đổi thì cả cây vẽ lại»*. `useShallow` so THAM CHIẾU, nên một object
   * `{ok:true,…}` mới tinh mang nội dung y hệt cũng là một lượt vẽ lại TOÀN BỘ vỏ Retouch.
   * Con số này là số lần app vẽ lại cả cây trong lúc người dùng không làm gì.
   */
  veApp4s: number;
  chiTiet: { noi: string; loai: string; delay: number; nhip: number }[];
}

/** Lượt store báo có thay đổi trong cửa sổ rảnh, và lượt `health` đổi tham chiếu. */
let ghiStore = 0;
let veApp = 0;

/** Chỉ tính đồng hồ do MÃ APP đặt: React/jsdom/vite có nhịp riêng, không phải thứ mũi này sửa. */
const CUA_APP = (noi: string) => noi.startsWith('app · ');

/** Cửa sổ RẢNH — 4 giây, đủ để một vòng hỏi 2 s lộ ra đúng hai nhịp. */
const CUA_SO_MS = 4000;

/**
 * Điểm danh một màn: để yên `nghiMs` cho mọi thứ lắng, rồi đếm đồng hồ CÒN SỐNG, rồi đếm tiếp
 * số nhịp trong một cửa sổ RẢNH — không chạm gì vào app trong lúc ấy.
 */
export async function diemDanh(man: string, nghiMs = 1200, cuaSoMs = CUA_SO_MS): Promise<BangDo> {
  await nghi(nghiMs);
  nhipTheoNoi.clear();
  rafDaChay = [];
  ghiStore = 0;
  veApp = 0;
  await nghi(cuaSoMs);

  const song = [...so.values()].filter((m) => CUA_APP(m.noi));
  const gom = new Map<string, { noi: string; loai: string; delay: number; nhip: number }>();
  const them = (noi: string, loai: string, delay: number, nhip: number) => {
    const k = `${loai}|${noi}|${delay}`;
    const cu = gom.get(k);
    if (cu) cu.nhip += nhip;
    else gom.set(k, { noi, loai, delay, nhip });
  };
  for (const m of song) them(m.noi, `${m.loai} treo`, m.delay, 0);
  let nhip = 0;
  for (const [noi, n] of nhipTheoNoi) {
    if (!CUA_APP(noi)) continue;
    nhip += n;
    them(noi, 'nhịp', 0, n);
  }
  for (const m of rafDaChay) {
    if (!CUA_APP(m.noi)) continue;
    nhip += 1;
    them(m.noi, 'raf', 16, 1);
  }
  return {
    man,
    interval: song.filter((m) => m.loai === 'interval').length,
    hen: song.filter((m) => m.loai === 'timeout').length,
    raf: [...soRaf.values()].filter((m) => CUA_APP(m.noi)).length,
    nhip4s: nhip,
    ghi4s: ghiStore,
    veApp4s: veApp,
    chiTiet: [...gom.values()].sort((a, b) => b.nhip - a.nhip),
  };
}

/** Dựng <App> THẬT trong jsdom và cắm sổ ghi store. Dùng chung cho `do-pin` lẫn gate `check-pin`. */
export async function moApp(): Promise<{ act: any; useStore: any; st: () => any; host: HTMLElement }> {
  const React = await import('react');
  const { act } = React as any;
  const { createRoot } = await import('react-dom/client');
  const { useStore } = await import('../../src/store/useStore');
  const { App } = await import('../../src/App');

  const host: HTMLElement = win.document.createElement('div');
  win.document.body.appendChild(host);
  const root = createRoot(host);
  await act(async () => { root.render(React.createElement(App)); });
  const st = () => useStore.getState() as any;

  /* Sổ ghi store: mỗi lượt `set()` là một lượt React phải nghĩ; mỗi lượt `health` đổi THAM CHIẾU
     là một lượt cả vỏ Retouch vẽ lại (xem `veApp4s`). */
  let healthTruoc = st().health;
  useStore.subscribe((s: any) => {
    ghiStore += 1;
    if (s.health !== healthTruoc) { veApp += 1; healthTruoc = s.health; }
  });
  return { act, useStore, st, host };
}

/**
 * DỰNG MỘT COMPONENT LẺ trong cùng jsdom/cùng sổ ghi — dùng cho PIN-06.
 *
 * VÌ SAO CẦN: năm phép PIN-01…PIN-05 đều đo app RẢNH, mà mọi `setInterval` của kho chỉ SINH RA
 * khi có việc chạy (đồng hồ lượt render, poll job, dải tiến độ). Chúng chết trước khi cổng mở
 * mắt — đó là lý do cấu trúc khiến `check:pin` mù với cả lớp «nhịp lúc bị che», không phải sơ
 * suất. Muốn thấy lớp ấy thì phải DỰNG một chỗ đang-có-việc lên rồi mới che cửa sổ.
 *
 * Trả về hàm gỡ; gọi nó xong phải `await act` một nhịp cho effect dọn chạy hết.
 */
export async function moMot(element: any): Promise<() => Promise<void>> {
  const React = await import('react');
  const { act } = React as any;
  const { createRoot } = await import('react-dom/client');
  const host: HTMLElement = win.document.createElement('div');
  win.document.body.appendChild(host);
  const root = createRoot(host);
  await act(async () => { root.render(element); });
  return async () => {
    await act(async () => { root.unmount(); });
    host.remove();
  };
}

/**
 * ĐỐI CHỨNG ÂM DÙNG CHUNG — thả một mồi mỗi loại rồi đòi máy đo bắt được. Một máy đo không biết
 * sủa in ra toàn số 0, và số 0 ấy trông y hệt tin mừng.
 */
export const NGUONG_MOI = 16 + 8 + 100;

export async function doiChungAm(): Promise<BangDo> {
  const idI = win.setInterval(() => {}, 250);
  let idT: any = 0;
  const chuoi = () => { idT = win.setTimeout(chuoi, 500); }; // chuỗi tự hẹn lại, kiểu startHealthWatch
  chuoi();
  let songRaf = true;
  const vong = () => { if (songRaf) g.requestAnimationFrame(vong); };
  g.requestAnimationFrame(vong);
  const thu = await diemDanh('ĐỐI CHỨNG ÂM (mồi 1 interval + 1 chuỗi timeout + 1 vòng rAF)');
  songRaf = false;
  win.clearInterval(idI);
  win.clearTimeout(idT);
  await nghi(300);
  return thu;
}

export async function main(): Promise<void> {
  const { act, st } = await moApp();

  /* ── ĐỐI CHỨNG ÂM (luật lưới kiểm của kho) ────────────────────────────────────────────────── */
  {
    const thu = await doiChungAm();
    const bat = thu.interval >= 1 && thu.hen >= 1 && thu.nhip4s >= NGUONG_MOI;
    console.log(
      bat
        ? `  ✓ đối chứng âm: máy đo BẮT ĐƯỢC mồi — ${thu.interval} interval · ${thu.hen} hẹn · ${thu.nhip4s} nhịp/4s`
        : `  ✗ đối chứng âm: máy đo MÙ — ${thu.interval} interval · ${thu.hen} hẹn · ${thu.nhip4s} nhịp/4s`,
    );
    if (!bat) { process.exitCode = 1; throw new Error('máy đo không thấy chính cái mồi của mình'); }
  }

  const bang: BangDo[] = [];

  bang.push(await diemDanh('retouch · 0 ảnh (màn mời)'));
  /* MỘT DÒNG CÓ CỬA SỔ 35 GIÂY. Vòng hỏi lúc engine KHOẺ nhịp 30 s — cửa sổ 4 s không bao giờ
     thấy nó, và một bảng toàn số 0 sẽ nói app im lặng trong khi nó vẫn dậy hai lần mỗi phút và
     vẽ lại cả vỏ Retouch mỗi lần. */
  bang.push(await diemDanh('retouch · 0 ảnh — cửa sổ 35 s (bắt nhịp 30 s)', 600, 35_000));

  st().addPhotos(['/tmp/pin/IMG_0001.JPG', '/tmp/pin/IMG_0002.JPG', '/tmp/pin/IMG_0003.JPG']);
  await act(async () => {});
  st().selectPhoto(st().photoIds[0]);
  await act(async () => {});
  bang.push(await diemDanh('retouch · 3 ảnh, 1 đang mở'));

  for (const sec of ['portrait', 'bg', 'design', 'ai'] as const) {
    st().setSection(sec);
    await act(async () => {});
    bang.push(await diemDanh(`retouch · section ${sec}`, 600));
  }
  st().setSection('color');
  await act(async () => {});

  st().setWorkspace('cut');
  await act(async () => {});
  bang.push(await diemDanh('fast cut · rỗng'));

  st().setWorkspace('download');
  await act(async () => {});
  bang.push(await diemDanh('download · rỗng'));

  st().setWorkspace('retouch');
  await act(async () => {});

  /* CỬA SỔ BỊ CHE. Đây là màn đắt nhất trong đời thật mà không ai đo: người dùng để app mở rồi
     chuyển sang Chrome. Trên macOS, WKWebView bị che vẫn chạy `setTimeout` của app (nó chỉ ghìm
     nhịp, không dừng), nên mọi vòng hỏi ở đây vẫn tiêu điện — trên PIN. */
  che(true);
  await act(async () => {});
  bang.push(await diemDanh('retouch · CỬA SỔ BỊ CHE (hidden)'));
  che(false);
  await act(async () => {});

  /* ENGINE CHẾT THẬT, không phải một nhãn dán vào store: `setState({healthState})` bị chính vòng
     hỏi ghi đè ở nhịp sau, nên nó đo nhầm màn. Cắt `fetch` là cắt đúng thứ engine chết cắt. */
  engineChet = true;
  await act(async () => {});
  /* 31 GIÂY, KHÔNG PHẢI 1,2: chuỗi `setTimeout` của `startHealthWatch` chỉ đọc lại nhịp lúc nó
     BẮN. Cắt fetch xong mà đo ngay thì cái hẹn 30 s cũ vẫn đang treo và bảng ghi «0 nhịp» cho
     đúng cái màn ta muốn bắt. Phải đợi nó nổ một lần để chuỗi siết xuống nhịp 2 s. */
  bang.push(await diemDanh('retouch · ENGINE CHẾT (fetch ném)', 31_000));
  che(true);
  await act(async () => {});
  bang.push(await diemDanh('retouch · ENGINE CHẾT + cửa sổ bị che'));
  che(false);
  engineChet = false;

  /* ── in bảng ─────────────────────────────────────────────────────────────────────────────── */
  console.log('');
  console.log('┌─ SỔ ĐIỂM DANH ĐỒNG HỒ LÚC RẢNH (chỉ đếm đồng hồ do MÃ APP đặt) ─────────────────┐');
  console.log('  màn                                       interval  hẹn  rAF  nhịp/4s  ghi store  vẽ lại App');
  for (const b of bang) {
    console.log(
      `  ${b.man.padEnd(40)}  ${String(b.interval).padStart(6)}  ${String(b.hen).padStart(3)}  ${String(b.raf).padStart(3)}  ${String(b.nhip4s).padStart(7)}  ${String(b.ghi4s).padStart(9)}  ${String(b.veApp4s).padStart(10)}`,
    );
  }
  console.log('└───────────────────────────────────────────────────────────────────────────────┘');
  console.log('');
  for (const b of bang) {
    if (b.chiTiet.length === 0) continue;
    console.log(`· ${b.man}`);
    for (const c of b.chiTiet) {
      console.log(`    ${c.loai.padEnd(14)} ${String(c.delay).padStart(6)}ms  ${String(c.nhip).padStart(4)} nhịp/4s  ${c.noi}`);
    }
  }
}
