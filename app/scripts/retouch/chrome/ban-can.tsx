/**
 * BÀN CÂN «MƯỢT» TRÊN CHROME THẬT — mũi MƯỢT, 30/08.
 *
 *   Terminal:  npm run do:chrome           (dựng vite dev + in đường dẫn)
 *   Trình duyệt: mở http://localhost:5174/do-chrome.html rồi gọi `await BC.chay()`
 *
 * ============================================================================================
 * VÌ SAO PHẢI CÓ FILE NÀY KHI ĐÃ CÓ `do:muot` VÀ `do:perf`
 * ============================================================================================
 * Hai thước cũ chạy trong jsdom. jsdom KHÔNG chạy layout và KHÔNG paint (§I-bis 15/16): mọi
 * `getBoundingClientRect()` trả 0, `offsetWidth` trả 0, và không có một khung hình nào được vẽ.
 * Nghĩa là ba thứ mà lệnh «chạy mượt hơn nữa» nói tới thì jsdom mù hoàn toàn:
 *
 *   · ĐỘ TRỄ TỪ INPUT TỚI KHUNG HÌNH KẾ — cần có paint mới đo được.
 *   · LAYOUT THRASH (đọc/ghi DOM xen kẽ) — cần một engine layout thật mới sinh ra được.
 *   · KHUNG RƠI — cần một vòng lặp khung hình thật mới rơi được.
 *
 * Nên hai thước cũ VẪN ĐÚNG việc của chúng (đếm commit, đếm set(), đếm blob) và ở lại. Cái này
 * đo thứ chúng không thấy. Số của cả ba đều là ĐẾM VIỆC, không phải giây — xem khối «BÁO CÁI GÌ».
 *
 * ============================================================================================
 * BÁO CÁI GÌ, VÀ VÌ SAO KHÔNG BÁO GIÂY
 * ============================================================================================
 * Máy Đại ca là máy sản xuất: nó có thể đang chạy engine, đang xuất một lô 200 ảnh, đang tải một
 * model. A hard millisecond threshold goes red with machine load, not with code quality (§P-9 of
 * `docs/BAY-CHUNG.md`).
 * Nên mỗi thao tác báo:
 *
 *   veLai        số commit React của CẢ CÂY trong thao tác          ← đếm, so được trước/sau
 *   nodeDung     số node DOM bị chạm (thêm/bớt) trong thao tác      ← đếm, qua MutationObserver
 *   khungRoi     số khung > 32 ms trong thao tác                    ← đếm
 *   chanMs       tổng blockingDuration của LoAF (long animation frame)
 *   taskDaiNhat  tác vụ dài nhất (ms) — in ra để không giấu đuôi
 *   msTrungVi    độ trễ input → khung hình kế, TRUNG VỊ             ← in kèm, KHÔNG phải gate
 *
 * `veLai` / `nodeDung` / `khungRoi` là những con số một cú sửa đúng phải kéo xuống. `msTrungVi`
 * đi kèm để thấy cú sửa có chạm tới thứ người dùng cảm nhận không, nhưng nó KHÔNG bao giờ là
 * điều kiện đỏ/xanh.
 *
 * ============================================================================================
 * ENGINE GIẢ — VÀ VÌ SAO ĐIỀU ĐÓ KHÔNG LÀM PHÉP ĐO NÓI DỐI
 * ============================================================================================
 * `fetch` bị chặn ở đây: `/thumb` và `/preview` trả một JPEG 8×8 THẬT (để trình duyệt vẫn phải
 * giải mã và bố trí ảnh thật), mọi cửa khác trả `{}`. Ta đang đo PHẦN APP — dựng lại DOM, ghi
 * store, selector, layout — chứ không đo libjpeg của engine Python. Chặn engine còn là điều kiện
 * của §O: bàn cân này không được phép châm một tải giả nào lên máy đang sản xuất.
 *
 * ============================================================================================
 * BÀN CÂN PHẢI NẠP ĐÚNG NHỮNG GÌ `main.tsx` NẠP — SỬA 30/08, MŨI BÀN-CÂN
 * ============================================================================================
 * Bản đầu của file này KHÔNG nhập `src/index.css`. Nó vẫn dựng `<App>` thật, vẫn đếm đúng
 * commit React và khoá store — nhưng MỌI class Tailwind là chữ suông: không `flex`, không
 * `min-h-0`, không `overflow-hidden`, không `h-app-shell`. Tức nó đo MỘT APP KHÁC.
 *
 * Cái giá đã hiện ra bằng số, cùng lệnh, cùng cửa sổ 1512×945 (§5-ĐO.2 của sổ tình trạng app cũ — nghỉ 05/09, đã bỏ):
 * không CSS → 53 lượt vẽ + «Maximum update depth» ⇒ màn lỗi; có CSS → 4 lượt vẽ, hội tụ ngay.
 * Hai người suýt đi tới hai kết luận sai ngược nhau về cùng một đoạn mã.
 *
 * Nên từ đây bàn cân nạp ĐÚNG HAI THỨ DÍNH BỐ CỤC mà `main.tsx` nạp, không hơn không kém:
 *   1. `src/index.css` — stylesheet DUY NHẤT của app (`grep -rn "\.css'" app/src` ra đúng một
 *      dòng: `main.tsx:12`). Nhập TĨNH, ở ngay dưới đây, để style vào DOM trước cả `dungBan()`.
 *   2. `initUiScale()` — nó ghi `font-size` của `<html>`, tức nó là một thứ BỐ CỤC, và
 *      `main.tsx` gọi nó TRƯỚC lượt vẽ đầu. Hồ sơ Chrome của người lái là hồ sơ tạm nên
 *      localStorage rỗng và cỡ về 1 — nhưng gọi nó vẫn đúng hơn là giả định nó bằng 1.
 *
 * BA THỨ CÒN LẠI CỦA `main.tsx` CỐ Ý KHÔNG GỌI, và đây là lý do — `initDropRouter`,
 * `initFlushOnClose`, `initSuCo` chỉ gắn listener cho các cú THẢ FILE / ĐÓNG CỬA SỔ / báo sự
 * cố. Không cái nào chạm layout, không cái nào chạy trong một thao tác đo, và `initSuCo` còn
 * ghi sổ sự cố xuống localStorage — bàn cân không được để lại vết. `initCutSettings` /
 * `initDownloadSettings` cũng bỏ: chúng chỉ PHỤC HỒI thiết lập từ localStorage (rỗng ở hồ sơ
 * tạm ⇒ không phục hồi gì) rồi đăng ký một mạch tự-lưu; giữ chúng ngoài bàn cân để bảng đo
 * không lẫn công ghi đĩa của phiên người dùng vào số của thao tác.
 *
 * ĐỐI CHỨNG ÂM CHO CHÍNH BÀN CÂN: `tuKiemCSS()` ngay dưới NÉM nếu stylesheet không sống. Gỡ
 * dòng nhập CSS ⇒ `do:chrome` chết ngay dòng đầu thay vì in một bảng số đẹp mà sai. Cái đó còn
 * được canh TĨNH bởi gate `npm run check:bancan` (đối chiếu thẳng với `main.tsx`).
 */

/* ── CSS CỦA APP THẬT — xem khối «BÀN CÂN PHẢI NẠP ĐÚNG…» ngay trên. Nhập tĩnh nên vite dev
      chèn <style> lúc nạp module, tức TRƯỚC mọi phép đo. Nó không đi qua `window.fetch` nên
      việc nó đứng trên engine giả không phải một cái bẫy. ───────────────────────────────── */
import '../../../src/index.css';

/* ── ENGINE GIẢ: phải cài TRƯỚC khi import store/App (module nào cũng có thể gọi lúc nạp) ──── */

/** JPEG 8×8 xám thật — đủ để trình duyệt giải mã và bố trí như một tấm ảnh, nặng 631 byte base64. */
const JPEG_8x8 =
  '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAAIAAgBAREA/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/9oACAEBAAA/APn+v//Z';

function jpegBlob(): Blob {
  const bin = atob(JPEG_8x8);
  const buf = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) buf[i] = bin.charCodeAt(i);
  return new Blob([buf], { type: 'image/jpeg' });
}

let demFetch = 0;
const goc = window.fetch.bind(window);
window.fetch = (async (url: RequestInfo | URL, init?: RequestInit) => {
  const u = String(typeof url === 'string' ? url : (url as Request).url ?? url);
  /* Tài nguyên của chính vite (module, css, font) phải đi thật, không thì trang không nạp nổi. */
  if (u.startsWith('/') && !u.includes('/thumb') && !u.includes('/preview')) {
    if (!/\/(tuning|presets|analyze|job|health)/.test(u)) return goc(url as never, init);
  }
  demFetch += 1;
  const b = jpegBlob();
  return {
    ok: true,
    status: 200,
    statusText: 'OK',
    headers: { get: () => null },
    blob: async () => b,
    /* `/presets` phải trả ĐÚNG HÌNH: `{}` làm <PresetSection> ném lúc mount và cả cây biến mất —
       bàn cân khi đó in toàn số 0 mà vẫn trông như đã chạy (bài học của `do-muot.ts`). */
    json: async () => (u.includes('/presets') ? { presets: [], dir: '/tmp' } : {}),
    text: async () => '',
    arrayBuffer: async () => b.arrayBuffer(),
    body: null,
    url: u,
  } as unknown as Response;
}) as typeof window.fetch;

/* ── ĐO ĐẠC ────────────────────────────────────────────────────────────────────────────── */

let veLai = 0;
let msReact = 0;
/* SỔ KHOÁ STORE — «thao tác này làm store đổi những trường nào, mỗi trường bao nhiêu lần».
   Không có nó thì `veLai = 28` là một con số không truy được: 28 lượt vẽ VÌ CÁI GÌ? Sổ này
   biến câu hỏi ấy thành một danh sách tên khoá xếp theo số lần, đọc được trong một giây. */
const khoa = new Map<string, number>();
/* PHA CỦA COMMIT — React nói thẳng `nested-update` cho một commit sinh ra bởi `setState` gọi từ
   trong layout-effect/render của commit trước. Không có cột này thì «2 commit cho một cú ghi
   store» là một con số không truy được; có nó thì nó chỉ luôn vào đúng thủ phạm. */
const pha = new Map<string, number>();
/* MS CỦA TỪNG COMMIT, theo thứ tự — `pha` đếm ĐƯỢC BAO NHIÊU commit, cột này nói MỖI CÁI ĐẮT BAO
   NHIÊU. Không có nó thì «4 commit cho một cú đổi workspace» vẫn là một con số không truy được:
   4 commit rẻ và 1 commit đắt + 3 commit rẻ là hai bệnh khác nhau và hai cách chữa khác nhau.
   Mũi MƯỢT-2 (30/08) thêm cột này vì đúng câu hỏi ấy là chỗ rẽ của cả mũi. */
const phaMs: string[] = [];
let nodeDung = 0;
let khungRoi = 0;
let chanMs = 0;
let taskDaiNhat = 0;

const mo = new MutationObserver((recs) => {
  for (const r of recs) nodeDung += r.addedNodes.length + r.removedNodes.length + (r.type === 'attributes' ? 1 : 0);
});

/* LoAF (long animation frame) nói được thứ `longtask` không nói: bao nhiêu ms của khung ấy là
   CHẶN (blockingDuration). Chrome 123+. Rơi về `longtask` nếu trình duyệt chưa có. */
try {
  new PerformanceObserver((l) => {
    for (const e of l.getEntries() as PerformanceEntry[]) {
      const b = (e as unknown as { blockingDuration?: number }).blockingDuration ?? 0;
      chanMs += b;
      if (e.duration > taskDaiNhat) taskDaiNhat = e.duration;
    }
  }).observe({ type: 'long-animation-frame', buffered: false } as PerformanceObserverInit);
} catch {
  new PerformanceObserver((l) => {
    for (const e of l.getEntries()) {
      chanMs += Math.max(0, e.duration - 50);
      if (e.duration > taskDaiNhat) taskDaiNhat = e.duration;
    }
  }).observe({ type: 'longtask', buffered: false } as PerformanceObserverInit);
}

/** Chờ tới SAU khi khung hình kế đã vẽ xong. rAF cho lúc-sắp-vẽ, `setTimeout(0)` cho lúc-đã-vẽ. */
const sauKhiVe = (): Promise<number> =>
  new Promise((r) => requestAnimationFrame(() => setTimeout(() => r(performance.now()), 0)));

const nghi = (ms = 0): Promise<void> => new Promise((r) => setTimeout(r, ms));

function reset(): void {
  veLai = 0;
  msReact = 0;
  khoa.clear();
  pha.clear();
  phaMs.length = 0;
  nodeDung = 0;
  khungRoi = 0;
  chanMs = 0;
  taskDaiNhat = 0;
}

/** Đếm khung rơi trong lúc `viec` chạy: mỗi khoảng giữa hai rAF > 32 ms là một khung bị nuốt. */
async function demKhung<T>(viec: () => Promise<T>): Promise<T> {
  let truoc = performance.now();
  let chay = true;
  const buoc = (now: number): void => {
    if (now - truoc > 32) khungRoi += 1;
    truoc = now;
    if (chay) requestAnimationFrame(buoc);
  };
  requestAnimationFrame(buoc);
  try {
    return await viec();
  } finally {
    chay = false;
  }
}

type Hang = Record<string, unknown>;
const bang: Hang[] = [];
function ghi(row: Hang): void {
  bang.push(row);
  console.log('BC ' + JSON.stringify(row));
}

/**
 * ĐO MỘT THAO TÁC KÉO — `lan` bước, mỗi bước một khung hình, y như tay người kéo chuột.
 *
 * `am` bước làm nóng trước khi bấm giờ: lượt đầu của bất kỳ cây React nào cũng dựng thêm node,
 * gộp nó vào số đo là đổ tội cho thao tác thứ hai trở đi.
 */
async function keo(
  nhan: string,
  lan: number,
  viec: (i: number) => void,
  am = 8,
  them: Hang = {},
  /* `nghiGiua` > 0 cho những thao tác KHÔNG PHẢI kéo: đổi workspace, mở hộp thoại. Bắn chúng
     mỗi khung một cú không mô phỏng ai — nó chỉ đo sức chịu của React. Nghỉ giữa hai cú là để
     cây mới thở xong rồi mới bấm giờ cú kế. */
  nghiGiua = 0,
): Promise<void> {
  for (let i = 0; i < am; i += 1) {
    viec(i);
    await sauKhiVe();
    if (nghiGiua) await nghi(nghiGiua);
  }
  await nghi(80);
  reset();
  const mau: number[] = [];
  await demKhung(async () => {
    for (let i = 0; i < lan; i += 1) {
      const t0 = performance.now();
      viec(i);
      const t1 = await sauKhiVe();
      mau.push(t1 - t0);
      if (nghiGiua) await nghi(nghiGiua);
    }
  });
  const sx = [...mau].sort((a, b) => a - b);
  ghi({
    do: nhan,
    buoc: lan,
    veLai,
    veLaiMoiBuoc: +(veLai / lan).toFixed(2),
    nodeDung,
    nodeMoiBuoc: +(nodeDung / lan).toFixed(1),
    khungRoi,
    chanMs: +chanMs.toFixed(0),
    taskDaiNhat: +taskDaiNhat.toFixed(1),
    msTrungVi: +sx[Math.floor(sx.length / 2)].toFixed(2),
    msP90: +sx[Math.min(sx.length - 1, Math.floor(sx.length * 0.9))].toFixed(2),
    msReactMoiBuoc: +(msReact / lan).toFixed(2),
    pha: [...pha.entries()].map(([k, n]) => `${k}×${n}`).join(' '),
    phaMs: phaMs.join(' '),
    khoa: [...khoa.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, n]) => `${k}×${n}`).join(' '),
    ...them,
  });
}

/* ── TỰ KIỂM CỦA CHÍNH MÁY ĐO ─────────────────────────────────────────────────────────── */

/**
 * «STYLESHEET CÓ SỐNG KHÔNG» — HỎI BẰNG BỐN TÍNH CHẤT ĐÃ TÍNH, KHÔNG PHẢI BẰNG NIỀM TIN.
 *
 * VÌ SAO KHÔNG CHỈ NHÌN `document.styleSheets.length`: một `<style>` rỗng, một lượt HMR trượt,
 * một file CSS khác của ai đó — cả ba đều làm con số ấy > 0 trong khi app vẫn không có bố cục.
 * Câu hỏi đúng là «class Tailwind có ĐANG ĂN không», và nó chỉ trả lời được bằng
 * `getComputedStyle` trên một phần tử thật.
 *
 * BỐN PHÉP, MỖI PHÉP MỘT CÂU KHÁC NHAU:
 *   · `--color-canvas` — token của `@theme` trong CHÍNH `src/index.css`. Có nó nghĩa là đúng
 *     FILE của app đã nạp, chứ không phải một bản Tailwind nào khác.
 *   · `.flex` ⇒ `display:flex` (mặc định `block`) — trụ bố cục thứ nhất.
 *   · `.overflow-hidden` ⇒ `overflow:hidden` (mặc định `visible`) — chính cái cắt vòng lặp
 *     bố cục của `VideoPlayer` (§5-ĐO.2). Đọc `overflowX`/`overflowY` chứ không đọc shorthand:
 *     `getComputedStyle(...).overflow` là chuỗi gộp, so bằng nó là so một thứ hay đổi mặt.
 *   · `.h-app-shell` ⇒ một chiều cao px thật (mặc định `0px`) — `@utility` viết TAY trong
 *     `index.css`, tức phép này đỏ ngay cả khi ai đó nạp nhầm một `index.css` khác không có nó.
 *
 * NÉM chứ không cảnh báo: một bàn cân không CSS vẫn in ra một bảng số trông rất đẹp, và một
 * bảng số sai thì tệ hơn hẳn không có bảng nào. Đây cũng là ĐỐI CHỨNG ÂM của chính máy đo —
 * gỡ dòng `import '../../../src/index.css'` ở đầu file là `do:chrome` phải ĐỎ.
 */
function tuKiemCSS(): Record<string, string> {
  const token = getComputedStyle(document.documentElement).getPropertyValue('--color-canvas').trim();
  const thu = (cls: string): CSSStyleDeclaration => {
    const el = document.createElement('div');
    el.className = cls;
    /* `position:fixed` + đẩy ra ngoài màn: phần tử thăm dò không được chen vào bố cục của app
       (nó sẽ tự làm hỏng chính số đo mà nó đi kiểm). */
    el.style.position = 'fixed';
    el.style.left = '-9999px';
    el.style.top = '0';
    document.body.appendChild(el);
    const cs = getComputedStyle(el);
    /* Đọc HẾT những gì cần TRƯỚC khi gỡ: `getComputedStyle` của một phần tử đã rời cây trả rỗng. */
    const chup = {
      display: cs.display,
      overflowX: cs.overflowX,
      height: cs.height,
    } as unknown as CSSStyleDeclaration;
    el.remove();
    return chup;
  };
  const f = thu('flex');
  const o = thu('overflow-hidden');
  const h = thu('h-app-shell');
  const kq = {
    token,
    flex: f.display,
    overflowHidden: o.overflowX,
    appShell: h.height,
  };
  const thieu: string[] = [];
  if (!token) thieu.push('--color-canvas rỗng (token @theme của src/index.css)');
  if (kq.flex !== 'flex') thieu.push(`.flex ⇒ display:${kq.flex}`);
  if (kq.overflowHidden !== 'hidden') thieu.push(`.overflow-hidden ⇒ overflow-x:${kq.overflowHidden}`);
  if (!/^\d+(\.\d+)?px$/.test(kq.appShell) || parseFloat(kq.appShell) < 1) {
    thieu.push(`.h-app-shell ⇒ height:${kq.appShell}`);
  }
  if (thieu.length > 0) {
    throw new Error(
      'BÀN CÂN KHÔNG CÓ CSS — mọi số dính bố cục sẽ là số của một app khác. ' +
        'Kiểm dòng nhập src/index.css ở đầu ban-can.tsx (đừng viết lại nó thành một chuỗi ' +
        'trong câu này — gate check:bancan đọc dòng nhập bằng neo đầu dòng). Hỏng: ' +
        thieu.join(' · '),
    );
  }
  return kq;
}

/**
 * ĐỐI CHỨNG HÌNH HỌC — «bàn cân có đứng cùng một bố cục với app thật không».
 *
 * Tự kiểm ở trên chỉ nói stylesheet SỐNG. Nó không nói bàn cân dựng ra ĐÚNG cái app kia dựng.
 * Câu ấy chỉ có một cách trả lời: đo một hình đã có số ghi trong sổ và so từng pixel. Sổ ghi
 * (§5-ĐO.2, đo trên app thật ở 1512×945): vùng sân khấu Fast Cut **1436×220**, hộp khung
 * **118×210**. Hai selector dưới đây là hai `data-*` viết tay trong `VideoPlayer.tsx` — gate
 * `check:bancan` canh cho chúng không lệch khỏi mã thật.
 */
function hinhHoc(host: HTMLElement): Hang {
  const doHop = (sel: string): string => {
    const el = host.querySelector<HTMLElement>(sel);
    if (!el) return '(khong-thay)';
    const r = el.getBoundingClientRect();
    return `${Math.round(r.width)}x${Math.round(r.height)}`;
  };
  return {
    cuaSo: `${window.innerWidth}x${window.innerHeight}`,
    vungSanKhau: doHop('[data-stage-area]'),
    hopKhung: doHop('[data-overlay-stage]'),
  };
}

/* ── BÀN: BỐI CẢNH DỰNG MỘT LẦN, DÙNG CHO CẢ BẢNG ĐO LẪN MỌI PHÉP SOI ─────────────────── */

const A = { path: '/tmp/nguon-A.mp4', name: 'nguon-A.mp4', sizeBytes: 111 };

type Kho = Record<string, (...a: never[]) => unknown>;

interface Ban {
  /** Chính hai store — phép soi cần `setState` để tạm thay một action bằng bản rỗng. */
  useStore: typeof import('../../../src/store/useStore')['useStore'];
  useCut: typeof import('../../../src/cut/store/useStore')['useStore'];
  host: HTMLElement;
  st: () => Kho;
  cs: () => Kho;
  segs: { id: string }[];
  N: number;
  NCLIP: number;
  /** Kết quả bốn phép tự kiểm CSS — in ra bảng để người đọc thấy bàn cân có bố cục thật. */
  css: Record<string, string>;
}

let ban: Ban | null = null;

/**
 * Dựng App thật + 300 ảnh + một track NCLIP clip, ĐÚNG MỘT LẦN.
 *
 * Tách khỏi `chay()` vì bàn cân này là một CÔNG CỤ, không phải một lượt chạy dùng một lần: một
 * phép soi hẹp («đổi workspace MỘT lần thì bao nhiêu commit, và vì cái gì») phải chạy được trong
 * ba giây thay vì đợi cả bảng. `DO_CHROME_BIEU=…` của người lái gọi thẳng vào đây.
 */
async function dungBan(): Promise<Ban> {
  if (ban) return ban;
  /* CSS TRƯỚC MỌI THỨ KHÁC. Nếu stylesheet không sống thì đo tiếp là đo một app khác — ném ở
     đây, trước khi có một con số nào ra đời. Kết quả bốn phép được ghi vào hàng «0 boi-canh» để
     người đọc bảng thấy tận mắt bàn cân đã có CSS, không phải tin lời. */
  const css = tuKiemCSS();
  const React = await import('react');
  const { createRoot } = await import('react-dom/client');
  /* Cỡ giao diện áp TRƯỚC lượt vẽ đầu — y như `main.tsx`; nó ghi `font-size` của <html> nên nó
     là bố cục, không phải thiết lập. */
  const { initUiScale } = await import('../../../src/lib/uiScale');
  initUiScale();
  const { useStore } = await import('../../../src/store/useStore');
  const { App } = await import('../../../src/App');
  const { useStore: useCut } = await import('../../../src/cut/store/useStore');

  const q = new URLSearchParams(location.search);
  const N = Number(q.get('N') ?? 300);
  const NCLIP = Number(q.get('NCLIP') ?? 200);
  const host = document.getElementById('root')!;
  const root = createRoot(host);

  const onRender = (_id: string, p: string, a: number): void => {
    veLai += 1;
    msReact += a;
    pha.set(p, (pha.get(p) ?? 0) + 1);
    /* Trần 40 mục: một thao tác 60 bước × 2 commit sinh 120 số thì cột này thành một bức tường
       chữ không ai đọc. Bốn mươi đủ kể câu chuyện của mọi thao tác đang đo. */
    if (phaMs.length < 40) phaMs.push(`${p.slice(0, 1)}${a.toFixed(1)}`);
  };
  /* ══ MẶC ĐỊNH KHÔNG StrictMode — VÀ MỘT CỬA `?nghiemngat=1` ĐỂ CÓ (sửa 08/09) ═══════════════
     Lý do cũ vẫn đúng cho phép đo MƯỢT: StrictMode vẽ hai lần mỗi commit trong dev và `veLai`
     sẽ nói dối gấp đôi. Nhưng câu «bỏ nó đi là GẦN bản cài hơn» đã để lọt một lỗi tốn cả buổi:
     `main.tsx` BỌC `<App>` trong `StrictMode` + `ErrorBoundary`, và StrictMode của bản DEV cố ý
     chạy mount → cleanup → mount. Lượt DỌN ấy là thứ duy nhất phơi ra được lớp lỗi «effect dọn
     dẹp ăn mất node của React» — và nó đã giết mặt vẽ của tab Thiết kế (`CanvasSky` gọi
     `host.replaceChildren()`), tức Boss mở `npm run desktop` là cọ chết, trong khi CẢ BA gate cọ
     vẫn xanh vì không gate nào mount qua StrictMode.
     Nên: mặc định giữ nguyên từng chữ (bảng `do:chrome` không đổi một con số), còn
     `?nghiemngat=1` dựng ĐÚNG hình dạng `main.tsx` cho gate `check:design:covedom`. */
  const than = React.createElement(React.Profiler, { id: 'app', onRender }, React.createElement(App));
  /* ══ CHỨNG CỚ CHẠY THẬT CHO TIỀN ĐỀ CỦA `check:design:covedom` (phản biện 08/09) ═══════════
     Cả sức mạnh của gate ấy nằm ở MỘT câu: «cây này đã đi qua một lượt DỌN của StrictMode bản
     DEV». Trước lượt phản biện, câu ấy chỉ được canh bằng CHỮ — `chay-cove-dom.mjs` đọc
     `main.tsx` và `ban-can.tsx` bằng regex. Nhưng mắt xích thật sự đưa `nghiemngat=1` tới trang
     nằm ở `chay-ban-can.mjs`, một file DÙNG CHUNG và KHÔNG nằm trong tầm canh ấy. Dựng lại được:
     bỏ đúng một dòng nối `DO_CHROME_QUERY` vào URL ⇒ bàn mount TRẦN ⇒ lượt dọn không chạy ⇒ gate
     báo 3/3 XANH trên đúng cái lỗi nó sinh ra để bắt, số đo đẹp y hệt lượt sạch.
     Nên đếm bằng HÀNH VI chứ không bằng chữ: một component tí hon SỐNG TRONG CHÍNH cây
     StrictMode, cleanup của nó cộng một. React dev + StrictMode ⇒ ≥ 1. Không StrictMode ⇒ 0.
     StrictMode trên bản React release (nơi effect không nhân đôi) ⇒ 0. `src/tukiem/coveDom.ts`
     đọc số này và ĐỎ khi nó bằng 0 — máy đo tự khai mình mù, thay vì im lặng báo xanh. */
  (window as unknown as { __SO_LUOT_DON__?: number }).__SO_LUOT_DON__ = 0;
  const DemLuotDon = (): null => {
    React.useLayoutEffect(
      () => () => {
        const w = window as unknown as { __SO_LUOT_DON__?: number };
        w.__SO_LUOT_DON__ = (w.__SO_LUOT_DON__ ?? 0) + 1;
      },
      [],
    );
    return null;
  };
  if (q.get('nghiemngat') === '1') {
    const { ErrorBoundary } = await import('../../../src/components/ErrorBoundary');
    root.render(
      React.createElement(
        React.StrictMode,
        null,
        React.createElement(React.Fragment, null, React.createElement(DemLuotDon), React.createElement(ErrorBoundary, null, than)),
      ),
    );
  } else {
    root.render(than);
  }
  /* CHỜ FONT XONG RỒI MỚI ĐO. Inter nhúng trong app dùng `font-display: block`, tức trình duyệt
     giữ chữ vô hình cho tới khi file về; một cú đo rơi vào khoảnh ấy là đo một bố cục chưa có
     mặt chữ, và mọi bề rộng nhãn sẽ đổi ngay sau đó. `fonts.ready` là cửa đúng cho câu hỏi này;
     `nghi(1500)` bên dưới vẫn giữ nguyên cho phần cây React tự lắng. */
  try {
    await document.fonts.ready;
  } catch {
    /* trình duyệt không có Font Loading API — chỉ mất một điều kiện chờ, không mất phép đo */
  }
  await nghi(1500);
  if (host.querySelectorAll('*').length < 50) throw new Error('App khong mount duoc');
  mo.observe(host, { childList: true, subtree: true, attributes: true });

  /* Cả HAI store vào MỘT sổ khoá: một cú đổi workspace chạm cả hai, và tách sổ ra thì không thấy
     được bên nào đang kéo bên nào. Tiền tố `cut.` để hai khoá trùng tên không lẫn. */
  const soDoi = (truoc: Record<string, unknown>, sau: Record<string, unknown>, tien = ''): void => {
    for (const k of Object.keys(sau)) {
      if (truoc[k] !== sau[k]) khoa.set(tien + k, (khoa.get(tien + k) ?? 0) + 1);
    }
  };
  useStore.subscribe((a, b) => soDoi(b as never, a as never));
  useCut.subscribe((a, b) => soDoi(b as never, a as never, 'cut.'));

  const st = (): Kho => useStore.getState() as unknown as Kho;
  const cs = (): Kho => useCut.getState() as unknown as Kho;

  /* ---- lô ảnh + chờ thumbnail về hết ----------------------------------------------------- */
  const paths = Array.from({ length: N }, (_, i) => `/tmp/anh/IMG_${String(i).padStart(4, '0')}.JPG`);
  st().addPhotos(paths as never);
  for (let i = 0; i < 900; i += 1) {
    const ps = useStore.getState().photos as Record<string, { thumbUrl?: string | null }>;
    if (Object.values(ps).every((p) => p.thumbUrl != null)) break;
    await nghi(20);
  }
  const ids = useStore.getState().photoIds;
  st().selectPhoto(ids[0] as never);
  await nghi(500);

  /* ---- track Cut: một nguồn + NCLIP clip ------------------------------------------------
     Dựng NGAY BÂY GIỜ chứ không đợi tới phép đo số 5: cú `setState` dựng track là 200 thẻ mới
     mount, và nhét nó vào giữa bảng đo là đổ công dựng track lên đầu thao tác đứng cạnh nó. */
  const CLIP = 4;
  cs().setSourceRef(A as never);
  cs().setProbe({ durationSec: NCLIP * CLIP, startTimeSec: 0, sizeBytes: 1, formatName: 'mov,mp4', bitrateBps: 0, streams: [] } as never);
  cs().loadSourceClip(A.name as never, (NCLIP * CLIP) as never);
  await nghi(200);
  const sourceId = (useCut.getState().sources[0] as { id: string }).id;
  const segs = Array.from({ length: NCLIP }, (_, i) => ({
    id: `seg-${i}`, tag: `Clip ${String(i + 1).padStart(3, '0')}`, product: '-',
    startTime: i * CLIP, endTime: i * CLIP + CLIP, timelineStart: i * CLIP,
    isRetained: true, color: '#4f46e5', sourceId, overlayIds: [], musicIds: [],
  }));
  useCut.setState({ segments: segs as never, undoStack: [], redoStack: [] });
  await nghi(300);

  ban = { useStore, useCut, host, st, cs, segs, N, NCLIP, css };
  return ban;
}

/* ── BẢNG ĐO ĐẦY ĐỦ ────────────────────────────────────────────────────────────────────── */

async function chay(): Promise<Hang[]> {
  const b = await dungBan();
  const { host, st, cs, segs, N, NCLIP, css } = b;
  ghi({ do: '0 boi-canh', N, NCLIP, node: host.querySelectorAll('*').length, fetch: demFetch, ...css });

  /* ---- 1 · KÉO THANH TRƯỢT RETOUCH ------------------------------------------------------- */
  st().setWorkspace('retouch' as never);
  st().setSection?.('color' as never);
  await nghi(400);
  await keo('1 keo-slider', 60, (i) => st().setParam('color.exposure' as never, (((i % 40) - 20) / 20) as never, 'drag' as never));

  /* ---- 2 · CUỘN THƯ VIỆN ẢNH -------------------------------------------------------------
     Cuộn THẬT trên phần tử cuộn thật, không phải một `setState` giả: chỉ cú cuộn thật mới sinh
     ra layout + paint + giải mã ảnh — đúng ba thứ jsdom mù. */
  st().setGridMode?.(true as never);
  await nghi(600);
  /* Ô CUỘN CAO NHẤT, không phải ô cuộn ĐẦU TIÊN. Bản đầu lấy `find` và vớ phải một danh sách
     phụ cao 890 px trong khi lưới 300 ảnh cao mấy nghìn — bảng đo khi ấy báo «cuộn thư viện: 0
     lượt vẽ» rất đẹp mà đo nhầm thứ. Lấy max cũng ghi luôn `caoPx` ra bảng để lần sau nhìn con
     số là biết đã cuộn đúng cái gì. */
  const oCuon =
    [...host.querySelectorAll<HTMLElement>('*')]
      .filter((e) => e.scrollHeight > e.clientHeight + 200 && e.clientHeight > 200)
      .sort((x, y) => y.scrollHeight - x.scrollHeight)[0] ?? null;
  if (oCuon) {
    const tam = Math.max(1, oCuon.scrollHeight - oCuon.clientHeight);
    /* GHI RA CHÍNH CÁI ĐÃ CUỘN (`oCls`, `caoPx`), đừng chỉ ghi kết quả. Lượt đo 30/08 trả về
       «0 lượt vẽ» rất đẹp trên một ô cao 890 px — trong khi lưới 300 ảnh thì phải cao hơn thế
       nhiều. Con số 0 ấy có thể đúng (lưới ảo hoá thật sự không dựng lại gì khi cuộn) mà cũng
       có thể là đo nhầm ô; hàng đo phải mang đủ dấu vết để người đọc tự phán, chứ không bắt họ
       tin. Ai cần chắc chắn thì soi bằng `DO_CHROME_BIEU` rồi đối chiếu `oCls` ở đây. */
    await keo('2 cuon-thu-vien', 60, (i) => { oCuon.scrollTop = (i * 149) % tam; }, 8, {
      caoPx: oCuon.scrollHeight,
      oCls: String(oCuon.className || '(khong-class)').slice(0, 60),
    });
  } else ghi({ do: '2 cuon-thu-vien', loi: 'khong thay o cuon' });
  st().setGridMode?.(false as never);
  await nghi(400);

  /* ---- 3 · MỞ/ĐÓNG CONFIG HUB ------------------------------------------------------------ */
  await keo('3 config-hub', 20, (i) => st().setControlCenterOpen(((i % 2) === 0) as never), 4);
  st().setControlCenterOpen(false as never);
  await nghi(300);

  /* ---- 4 · CHUYỂN WORKSPACE --------------------------------------------------------------
     NHỊP NGƯỜI THẬT, không phải mỗi khung một cú: đổi workspace là gỡ cả cây này dựng cả cây kia,
     và bắn 12 cú liên tiếp mỗi khung một cú không phải thao tác của ai — nó chỉ đo được sức chịu
     của React chứ không đo được cái Đại ca cảm thấy. `nghiGiua` cho cây mới thở xong rồi mới bấm
     giờ cú sau. */
  await keo('4 doi-workspace', 8, (i) => st().setWorkspace(((i % 2) === 0 ? 'cut' : 'retouch') as never), 2, {}, 350);
  st().setWorkspace('cut' as never);
  await nghi(900);
  /* CÂY CHẾT THÌ NÓI RA, ĐỪNG IN SỐ 0.
     Ngày 30/08 chính bàn cân này in «kéo clip: 0 commit, 0 node» ba lượt liền và trông y hệt một
     kết quả tuyệt vời — sự thật là cây Cut đã sập («Maximum update depth exceeded» trong
     `VideoPlayer`) và không còn gì để vẽ lại. Một bảng đo phải đỏ được; số 0 im lặng là thứ tệ
     hơn không đo. Đếm thẻ clip là phép thử rẻ nhất nói lên «Cut có thật sự đứng dậy không». */
  const theMounted = host.querySelectorAll('[data-seg-id]').length;
  ghi({ do: '· ban-do-cut', NCLIP, theMounted, node: host.querySelectorAll('*').length });
  /* ĐỐI CHỨNG HÌNH HỌC, in NGAY TRONG BẢNG chứ không để ở một lệnh soi riêng: câu «bàn cân này
     có đứng cùng bố cục với app thật không» phải trả lời được bởi người ĐỌC bảng, không phải
     bởi người chạy bảng. Số đối chiếu nằm ở §5-ĐO.2 (app thật, 1512×945: vùng 1436×220, hộp
     118×210) — xem `hinhHoc()`. */
  ghi({ do: '· hinh-hoc-fastcut', ...hinhHoc(host) });
  if (theMounted === 0) {
    ghi({ do: '!! CUT SAP', ghiChu: `da nap ${NCLIP} clip ma khong the nao mounted — moi so do Cut ben duoi la RAC` });
  }

  /* ---- 5 · KÉO CLIP TRÊN TIMELINE -------------------------------------------------------- */
  const giua = segs[Math.floor(NCLIP / 2)].id;
  cs().beginSegmentDrag(giua as never);
  await keo('5 keo-clip', 60, (i) => cs().updateSegmentDrag((i * 3) as never, (Math.floor(NCLIP / 2) + (i % 7) - 3) as never));
  cs().endSegmentDrag(false as never);
  await nghi(300);

  /* ---- 5b · RÊ PLAYHEAD (scrub) ---------------------------------------------------------- */
  await keo('5b scrub-playhead', 60, (i) => cs().setCurrentTime(((i % 120) * 0.5) as never));

  /* ---- 6 · KÉO HỘP WATERMARK -------------------------------------------------------------
     Đường THẬT của cú kéo: `WatermarkStage` bắn `pointermove` vào chính hộp. Không có màn hình
     watermark mở thì BỎ QUA chứ không giả một con số. */
  const hop = host.querySelector<HTMLElement>('[data-wm-region]');
  if (hop) {
    const r = hop.getBoundingClientRect();
    hop.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 1, clientX: r.left + 5, clientY: r.top + 5 }));
    await keo('6 keo-watermark', 40, (i) => {
      hop.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerId: 1, clientX: r.left + 5 + (i % 40), clientY: r.top + 5 + (i % 40) }));
    });
    hop.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 1 }));
  } else ghi({ do: '6 keo-watermark', bo_qua: 'man hinh watermark khong mo' });

  st().setWorkspace('retouch' as never);
  return bang;
}

/* CỬA CHO PHÉP SOI — xem `dungBan()`. `DO_CHROME_BIEU` của người lái gọi vào đây. */
const g = window as unknown as { BC: Record<string, unknown> };
g.BC = {
  chay,
  bang,
  /* Hai cái này ra cửa soi để câu «bàn cân có cùng bố cục với app thật không» hỏi được RIÊNG,
     trong ba giây, không phải chạy cả bảng — xem `hinhHoc()` và `tuKiemCSS()`. */
  hinhHoc,
  tuKiemCSS,
  keo,
  ghi,
  reset,
  nghi,
  sauKhiVe,
  demKhung,
  dungBan,
  dem: (): Hang => ({ veLai, msReact, nodeDung, khungRoi, chanMs, taskDaiNhat, pha: [...pha.entries()], phaMs: [...phaMs], khoa: [...khoa.entries()] }),
};
console.log('BC san sang — goi `await BC.chay()`');
