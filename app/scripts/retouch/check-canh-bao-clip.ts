/**
 * GATE `check:clip` (VIEW-01) — cảnh báo cháy / bết: phép phân loại, lớp phủ, hai tam giác.
 *
 *   A · PHÉP TÍNH THUẦN (`lib/canhBaoClip.ts`): mặt nạ ĐÚNG TỪNG PIXEL trên ảnh tổng hợp có vùng 255 / 0
 *       biết trước · ĐỐI CHỨNG TỐT: dốc 2…253 không chạm biên ⇒ mặt nạ RỖNG · chỉ-cháy / chỉ-bết · pha
 *       sọc zebra · ngưỡng 254 / 1 (đỏ bão hoà 254 là cháy; một kênh bằng 0 KHÔNG phải bết) · tỉ lệ từ bin thô.
 *   B · LỚP PHỦ `<LopCanhBaoClip>` dưới StrictMode (§C-45 of `docs/BAY-CHUNG.md`): cờ TẮT ⇒ 0 canvas,
 *       0 `Image()`, 0 `getContext`, 0 `getImageData`, 0 rAF, 0 setInterval,
 *       0 fetch qua 10 lần đổi `afterUrl` · bật ⇒ MỘT lượt đọc pixel cho mỗi `afterUrl`, bật thêm bên kia
 *       KHÔNG đọc lại · đổi ảnh ⇒ ẩn NGAY rồi hiện mặt nạ của ảnh mới · QUAY LẠI ảnh cũ ⇒ đúng mặt nạ cũ ·
 *       sửa trên cùng ảnh ⇒ giữ mặt nạ cũ tới khi có mới (không nhấp nháy) · `clipLeft` vào `clip-path` ·
 *       đang kéo màu (LUT) ⇒ ẩn, xong ⇒ hiện · ảnh không nạp được ⇒ ẩn, không ném.
 *   C · HAI TAM GIÁC trên `<Histogram>`: đèn đọc từ bin thô (KHÔNG thêm lượt `getImageData` nào) · bấm đổi
 *       store thật + `aria-pressed` · nút zebra chỉ hiện khi lớp phủ bật · chưa đo được ⇒ không có nút.
 * jsdom không có canvas thật: `Image` / 2D context ở đây là vật GIẢ mang pixel của bảng `khoAnh` và ĐẾM lời
 * gọi — gate canh VÒNG ĐỜI, CỬA HIỂN THỊ và CÔNG; pixel của trình duyệt thật do `evidence/T7` (Chrome) canh.
 */
import { moMoiTruong, bamTrai } from '../cut/dom-that';

const { win } = moMoiTruong();
const g: any = globalThis;
g.IS_REACT_ACT_ENVIRONMENT = true;

const dem = { image: 0, getContext: 0, getImageData: 0, putImageData: 0, raf: 0, interval: 0, fetch: 0, fetchLut: 0 };
const rafThat = win.requestAnimationFrame?.bind(win);
win.requestAnimationFrame = (cb: any) => { dem.raf += 1; return rafThat ? rafThat(cb) : setTimeout(() => cb(performance.now()), 0); };
g.requestAnimationFrame = win.requestAnimationFrame;
const intervalThat = g.setInterval;
g.setInterval = (...a: any[]) => { dem.interval += 1; return intervalThat(...a); };
win.setInterval = g.setInterval;

/** Bảng ảnh giả: URL → pixel RGBA. URL vắng mặt ⇒ `<img>` giả báo LỖI. */
const khoAnh = new Map<string, { w: number; h: number; data: Uint8ClampedArray }>();
/**
 * LƯỢT NẠP ẢNH LÀ MỘT BƯỚC CÓ CHỦ, KHÔNG PHẢI MỘT CÁI ĐỒNG HỒ (sửa 18/09 — §N-septies-3).
 *
 * `image.src = …` chỉ XẾP HÀNG vào đây; ca nào muốn khung mới về thì gọi `napAnh()`. Ca nào đang
 * soi đúng cái khoảnh khắc «ngay sau render, ảnh mới CHƯA load» thì KHÔNG gọi — và điều ấy đúng ở
 * MỌI lượt chạy, trên máy rảnh lẫn máy bận.
 *
 * NGUỒN PHI TẤT ĐỊNH ĐÃ GỠ (đo 18/09: 8 lượt song song ⇒ 2 ĐỎ; ép bằng harness ⇒ 3 ✗ mọi lượt):
 * bản trước bắn `onload` bằng `setTimeout(…, 0)`. Node kẹp nó lên 1 ms và cho nổ ở pha *timers*;
 * còn `await act(async …)` của React 19 xả nốt việc bằng `enqueueTask` → `timers.setImmediate`
 * (pha *check*) rồi `resolve` → microtask → dòng `check(...)` chạy NGAY. Giữa lúc effect đặt `src`
 * và lúc `act` đóng lại chỉ có ĐÚNG MỘT pha timers: máy rảnh thì chưa đủ 1 ms, đồng hồ chưa nổ,
 * cổng xanh; một lượt GC hay một lõi đang bận đẩy quá 1 ms thì đồng hồ nổ TRONG lòng `act`, ảnh
 * «chưa load» đã load, và đúng ba phép «ngay sau render» đỏ. Một cái đệm giấu tên, y như bẫy
 * `setTimeout(50)` của `check:uxui`. Bỏ hẳn đồng hồ là bỏ hẳn cuộc đua — không nới trần, không retry.
 */
const anhDangCho: AnhGia[] = [];
class AnhGia {
  onload: null | (() => void) = null;
  onerror: null | (() => void) = null;
  crossOrigin: string | null = null;
  naturalWidth = 0;
  naturalHeight = 0;
  url = '';
  private coTrongKho = false;
  constructor() { dem.image += 1; }
  set src(v: string) {
    this.url = v;
    const a = khoAnh.get(v);
    if (a) { this.naturalWidth = a.w; this.naturalHeight = a.h; }
    this.coTrongKho = !!a;
    anhDangCho.push(this);
  }
  /** Bàn giao khung (hoặc lỗi). Handler đã bị lượt dọn gỡ về `null` ⇒ rơi vào khoảng không, đúng như trình duyệt. */
  banGiao(): void {
    if (this.coTrongKho) this.onload?.();
    else this.onerror?.();
  }
}
g.Image = AnhGia;
win.Image = AnhGia as any;
/* Đường CHÍNH của lớp phủ trong trình duyệt là `new ImageData(buffer…)`; jsdom không có nên dựng một cái tối thiểu. */
class ImageDataGia { constructor(public data: Uint8ClampedArray, public width: number, public height: number) {} }
g.ImageData = ImageDataGia;

const ctxCua = new WeakMap<object, any>();
win.HTMLCanvasElement.prototype.getContext = function getContext(this: HTMLCanvasElement, kieu: string) {
  if (kieu !== '2d') return null;
  dem.getContext += 1;
  let c = ctxCua.get(this);
  if (!c) {
    const canvas = this as any;
    let dangVe: { data: Uint8ClampedArray } | null = null;
    c = new Proxy({}, {
      get(_t, ten: string) {
        if (ten === 'drawImage') return (img: AnhGia) => { dangVe = khoAnh.get(img.url) ?? null; };
        if (ten === 'getImageData') return () => { dem.getImageData += 1; if (!dangVe) throw new Error('canvas trống'); return { data: new Uint8ClampedArray(dangVe.data) }; };
        if (ten === 'createImageData') return (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h });
        if (ten === 'putImageData') return (anh: { data: Uint8ClampedArray }) => { dem.putImageData += 1; canvas.matNaGia = new Uint8ClampedArray(anh.data); };
        return () => undefined;
      },
      set() { return true; },
    });
    ctxCua.set(this, c);
  }
  return c;
} as any;

g.fetch = (url: any) => {
  dem.fetch += 1;
  if (!String(url).includes('/preview-lut')) return Promise.resolve({ ok: true, status: 200, headers: { get: () => null }, json: async () => ({}), text: async () => '' });
  dem.fetchLut += 1;
  return Promise.resolve({
    ok: true, status: 200, statusText: 'OK',
    headers: { get: (h: string) => (String(h).toLowerCase() === 'x-retouch-meta' ? JSON.stringify({ n: 33, ms: 1 }) : null) },
    arrayBuffer: async () => new ArrayBuffer(33 * 33 * 33 * 3),
  });
};
win.fetch = g.fetch;

let passed = 0;
let failed = 0;
function check(ten: string, ok: boolean, chiTiet = ''): void {
  if (ok) { passed += 1; console.log(`  ✓ ${ten}`); } else { failed += 1; console.log(`  ✗ ${ten}${chiTiet ? ` — ${chiTiet}` : ''}`); }
}
const ngu = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function cho(dk: () => boolean, hanMs = 2000): Promise<boolean> {
  const t0 = Date.now();
  while (Date.now() - t0 < hanMs) { if (dk()) return true; await ngu(5); }
  return dk();
}

/** Ảnh tổng hợp: nền dốc KHÔNG chạm biên + các ô chữ nhật màu đặc. */
function taoAnh(w: number, h: number, o: Array<{ x: number; y: number; w: number; h: number; rgb: [number, number, number] }>): Uint8ClampedArray {
  const d = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) {
    const i = (y * w + x) * 4;
    const v = 2 + Math.round((x / Math.max(1, w - 1)) * 251); // 2…253: sát biên mà CHƯA chạm
    d[i] = v; d[i + 1] = v; d[i + 2] = v; d[i + 3] = 255;
  }
  for (const r of o) for (let y = r.y; y < r.y + r.h; y += 1) for (let x = r.x; x < r.x + r.w; x += 1) {
    const i = (y * w + x) * 4;
    d[i] = r.rgb[0]; d[i + 1] = r.rgb[1]; d[i + 2] = r.rgb[2];
  }
  return d;
}
const trongO = (x: number, y: number, r: { x: number; y: number; w: number; h: number }) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h;

async function main(): Promise<void> {
  const cb = await import('../../src/lib/canhBaoClip');
  const W = 40;
  const H = 30;
  const O_TRANG = { x: 4, y: 3, w: 10, h: 8, rgb: [255, 255, 255] as [number, number, number] };
  const O_DEN = { x: 22, y: 15, w: 12, h: 9, rgb: [0, 0, 0] as [number, number, number] };
  const anhClip = taoAnh(W, H, [O_TRANG, O_DEN]);
  const anhSach = taoAnh(W, H, []);

  console.log('A · phép phân loại thuần');
  {
    const k = cb.phanLoaiClip(anhClip, W, H, { hi: true, lo: true });
    let sai = 0;
    for (let y = 0; y < H; y += 1) for (let x = 0; x < W; x += 1) {
      const i = (y * W + x) * 4;
      const mong = trongO(x, y, O_TRANG) ? [...cb.MAU_CLIP_HI, 255] : trongO(x, y, O_DEN) ? [...cb.MAU_CLIP_LO, 255] : [0, 0, 0, 0];
      if (mong.some((v, c) => k.matNa[i + c] !== v)) sai += 1;
    }
    check('A1 ô 255 tô ĐỎ, ô 0 tô LAM, mọi pixel khác trong suốt — đúng TỪNG pixel', sai === 0, `${sai} pixel sai`);
    check('A1 số đếm = diện tích hai ô', k.soHi === O_TRANG.w * O_TRANG.h && k.soLo === O_DEN.w * O_DEN.h, `hi=${k.soHi} lo=${k.soLo}`);
    const s = cb.phanLoaiClip(anhSach, W, H, { hi: true, lo: true });
    check('A2 ĐỐI CHỨNG TỐT: dốc 2…253 (sát biên, chưa chạm) ⇒ mặt nạ RỖNG, đếm 0', s.soHi === 0 && s.soLo === 0 && s.matNa.every((v) => v === 0));
    const chiHi = cb.phanLoaiClip(anhClip, W, H, { hi: true, lo: false });
    const chiLo = cb.phanLoaiClip(anhClip, W, H, { hi: false, lo: true });
    check('A3 chỉ-cháy không tô ô đen; chỉ-bết không tô ô trắng', chiHi.soLo === 0 && chiHi.soHi === 80 && chiLo.soHi === 0 && chiLo.soLo === 108
      && chiHi.matNa[((O_DEN.y + 1) * W + O_DEN.x + 1) * 4 + 3] === 0 && chiLo.matNa[((O_TRANG.y + 1) * W + O_TRANG.x + 1) * 4 + 3] === 0);
    const tat = cb.phanLoaiClip(anhClip, W, H, { hi: false, lo: false });
    check('A3 cả hai tắt ⇒ mặt nạ rỗng', tat.soHi === 0 && tat.soLo === 0 && tat.matNa.every((v) => v === 0));
    const z = cb.phanLoaiClip(anhClip, W, H, { hi: true, lo: true, zebra: true });
    let saiPha = 0;
    let soTo = 0;
    for (let y = 0; y < H; y += 1) for (let x = 0; x < W; x += 1) {
      const a = z.matNa[(y * W + x) * 4 + 3];
      const trongVung = trongO(x, y, O_TRANG) || trongO(x, y, O_DEN);
      const mong = trongVung && (x + y) % cb.ZEBRA_CHU_KY < cb.ZEBRA_CHU_KY / 2 ? 255 : 0;
      if (a !== mong) saiPha += 1;
      if (a) soTo += 1;
    }
    check('A4 zebra: chỉ tô nửa chu kỳ chéo (x+y), khe hở trong suốt; SỐ ĐẾM không đổi so với mảng đặc', saiPha === 0 && soTo > 0 && soTo < 188 && z.soHi === 80 && z.soLo === 108, `saiPha=${saiPha} soTo=${soTo}`);
    const mot = (rgb: number[]) => cb.phanLoaiClip(new Uint8ClampedArray([...rgb, 255]), 1, 1, { hi: true, lo: true });
    check('A5 ngưỡng trần 254: (253,253,253) KHÔNG · (254,10,10) CÓ (đỏ bão hoà sau JPEG về 254, đo 18/09)', mot([253, 253, 253]).soHi === 0 && mot([254, 10, 10]).soHi === 1);
    check('A5 ngưỡng sàn 1: (1,1,1) CÓ · (2,1,1) KHÔNG · (200,0,0) KHÔNG (một kênh 0 là màu bão hoà, không phải bết)', mot([1, 1, 1]).soLo === 1 && mot([2, 1, 1]).soLo === 0 && mot([200, 0, 0]).soLo === 0);
    const bins = [0, 1, 2].map(() => new Array<number>(256).fill(0));
    bins[0][255] = 30; bins[0][254] = 10; bins[0][253] = 999; bins[1][0] = 5; bins[1][1] = 5; bins[1][2] = 999; bins[2][128] = 1000;
    const tl = cb.tiLeClip(bins, 10000, 40, 7);
    check('A6 tỉ lệ: cháy / bết = số ĐẾM theo định nghĩa của lớp phủ; màu kênh từ bin THÔ 254+255 — bin 253 đứng ngoài', tl.hi === 0.004 && tl.lo === 0.0007 && tl.hiKenh[0] === 0.004 && tl.hiKenh[1] === 0 && tl.hiKenh[2] === 0, JSON.stringify(tl));
    const den = (hi: number, lo: number, k: [number, number, number]) => cb.denClip({ hi, lo, hiKenh: k });
    check('A6 đèn: sàn 0,02 % — 0,4 % bật, 0,01 % không; bết không có màu kênh (luôn là cả ba)', den(0.004, 0.0001, [0.004, 0, 0]).hi === 'rgb(232,60,60)' && den(0.004, 0.0001, [0.004, 0, 0]).lo === undefined && den(0.0001, 0.004, [0, 0, 0]).hi === undefined && den(0.0001, 0.004, [0, 0, 0]).lo === null);
    check('A6 màu đèn cháy: đủ ba kênh ⇒ null (mực) · đỏ + lục ⇒ vàng · cháy rải rác không kênh nào riêng vượt sàn ⇒ null', den(0.01, 0, [0.01, 0.01, 0.01]).hi === null && den(0.01, 0, [0.01, 0.01, 0]).hi === 'rgb(228,186,40)' && den(0.0003, 0, [0.0001, 0.0001, 0.0001]).hi === null);
    check('A6 MỘT định nghĩa: `laChay` / `laBet` là thứ cả lớp phủ lẫn đèn gọi', cb.laChay(254, 0, 0) && !cb.laChay(253, 253, 253) && cb.laBet(1, 0, 1) && !cb.laBet(0, 0, 2));
  }

  const React = await import('react');
  const { createRoot } = await import('react-dom/client');
  const { act } = await import('react');
  const { setBaseUrl } = await import('../../src/lib/api');
  const lk = await import('../../src/lib/lutKeo');
  const { LopCanhBaoClip } = await import('../../src/components/LopCanhBaoClip');
  const { Histogram } = await import('../../src/components/panels/Histogram');
  const { useCanhBaoClipStore } = await import('../../src/store/useCanhBaoClipStore');
  setBaseUrl('http://127.0.0.1:9');
  const st = () => useCanhBaoClipStore.getState();

  const A = 'blob:clip/A-after-1';
  const A2 = 'blob:clip/A-after-2';
  const AB = 'blob:clip/A-before';
  const B = 'blob:clip/B-after-1';
  const BB = 'blob:clip/B-before';
  khoAnh.set(A, { w: W, h: H, data: anhClip });
  khoAnh.set(A2, { w: W, h: H, data: taoAnh(W, H, [O_TRANG]) }); // cùng ảnh A sau một cú sửa: hết bết, còn cháy
  khoAnh.set(B, { w: W, h: H, data: anhSach });
  for (let i = 0; i < 10; i += 1) khoAnh.set(`blob:clip/tat-${i}`, { w: W, h: H, data: anhClip });

  const host = win.document.createElement('div');
  win.document.body.appendChild(host);
  const root = createRoot(host);
  const ve = async (afterUrl: string | null, beforeUrl: string | null, clipLeft = 0) => {
    await act(async () => {
      root.render(React.createElement(React.StrictMode, null, React.createElement(LopCanhBaoClip, { afterUrl, beforeUrl, clipLeft })));
    });
  };
  /**
   * BÀN GIAO mọi lượt nạp ảnh đang chờ, TRONG `act` ⇒ React commit xong mới trả về. Trả số ảnh đã giao.
   * StrictMode mount đôi để lại một ảnh đã bị lượt dọn huỷ — nó cũng nằm trong hàng và cũng được giao,
   * rơi vào khoảng không. Vòng `while` để phòng một `onload` xin tiếp lượt nạp mới ngay trong lượt ấy.
   */
  const napAnh = async (): Promise<number> => {
    let so = 0;
    await act(async () => {
      for (let vong = 0; vong < 8 && anhDangCho.length > 0; vong += 1) {
        for (const im of anhDangCho.splice(0)) { so += 1; im.banGiao(); }
      }
    });
    return so;
  };
  const canvas = () => host.querySelector('canvas') as (HTMLCanvasElement & { matNaGia?: Uint8ClampedArray }) | null;
  const alphaTai = (x: number, y: number) => canvas()?.matNaGia?.[(y * W + x) * 4 + 3] ?? -1;
  const doTai = (x: number, y: number) => canvas()?.matNaGia?.[(y * W + x) * 4] ?? -1;

  console.log('B1 · cờ TẮT (mặc định): không mount gì, không tốn gì — 10 lần đổi afterUrl');
  check('mặc định cả ba cờ TẮT', st().hi === false && st().lo === false && st().zebra === false);
  const moc = { ...dem };
  for (let i = 0; i < 10; i += 1) { await ve(`blob:clip/tat-${i}`, AB); await act(async () => { await ngu(5); }); }
  check('0 canvas trong DOM', host.querySelectorAll('canvas').length === 0 && host.innerHTML === '', host.innerHTML.slice(0, 80));
  check('0 `Image()` · 0 `getContext` · 0 `getImageData` · 0 `putImageData`', dem.image === moc.image && dem.getContext === moc.getContext && dem.getImageData === moc.getImageData && dem.putImageData === moc.putImageData, JSON.stringify(dem));
  check('0 rAF · 0 setInterval · 0 fetch (không việc nền, không lời gọi engine)', dem.raf === moc.raf && dem.interval === moc.interval && dem.fetch === moc.fetch, JSON.stringify(dem));

  console.log('B2 · bật CHÁY trên ảnh có vùng chạm biên');
  await ve(A, AB, 37);
  await act(async () => { st().datClip('hi', true); });
  check('bật cờ ⇒ lớp mount và XIN nạp ảnh, nhưng khung chưa về thì còn ẨN', canvas() !== null && canvas()?.style.visibility === 'hidden' && anhDangCho.length > 0, `cho=${anhDangCho.length} vis=${canvas()?.style.visibility}`);
  await napAnh();
  check('canvas mount, HIỆN sau khi vẽ xong, `aria-hidden`, không bắt chuột', canvas()?.style.visibility === 'visible' && canvas()?.getAttribute('aria-hidden') === 'true' && /pointer-events-none/.test(canvas()?.className ?? ''));
  check('ĐÚNG MỘT lượt đọc pixel cho afterUrl này (StrictMode mount đôi không nhân đôi công)', dem.getImageData - moc.getImageData === 1, `getImageData=${dem.getImageData - moc.getImageData}`);
  check('mặt nạ: ô trắng ĐỎ đặc, ô đen (cờ bết đang tắt) trong suốt, nền trong suốt', alphaTai(5, 4) === 255 && doTai(5, 4) === 255 && alphaTai(23, 16) === 0 && alphaTai(0, 0) === 0);
  check('số pixel cháy trên móc `data-so-hi` = diện tích ô', canvas()?.dataset.soHi === '80' && canvas()?.dataset.soLo === '0', `${canvas()?.dataset.soHi}/${canvas()?.dataset.soLo}`);
  check('`clipLeft` = 37 ⇒ `clip-path: inset(0 0 0 37%)` — cùng vạch chia với ảnh after', canvas()?.style.clipPath === 'inset(0 0 0 37%)', canvas()?.style.clipPath);
  check('backing của canvas = khổ tự nhiên của tấm xem thử', canvas()?.width === W && canvas()?.height === H);

  console.log('B3 · bật thêm BẾT, rồi ZEBRA: phân loại lại, KHÔNG đọc pixel lại');
  const docTruoc = dem.getImageData;
  const anhTruoc = dem.image;
  await act(async () => { st().datClip('lo', true); await cho(() => canvas()?.dataset.soLo === '108'); });
  check('ô đen nay tô LAM; không `Image()` mới, không `getImageData` mới', alphaTai(23, 16) === 255 && doTai(23, 16) === cb.MAU_CLIP_LO[0] && dem.getImageData === docTruoc && dem.image === anhTruoc, JSON.stringify(dem));
  await act(async () => { st().datZebra(true); await cho(() => alphaTai(O_TRANG.x + 4, O_TRANG.y + 5) === 0); });
  // (4+4 + 3+5) % 16 = 0 ⇒ tô; (8+8+...)… lấy hai điểm khác pha trong ô trắng
  const phaTo = (x: number, y: number) => (x + y) % cb.ZEBRA_CHU_KY < cb.ZEBRA_CHU_KY / 2;
  const d1: [number, number] = [O_TRANG.x, O_TRANG.y]; // 4+3 = 7 ⇒ tô
  const d2: [number, number] = [O_TRANG.x + 4, O_TRANG.y + 5]; // 8+8 = 16 ⇒ 0 ⇒ tô?  (tính bằng hàm, không bằng miệng)
  check('zebra: pixel trong ô trắng tô / hở đúng pha (x+y); vẫn không đọc pixel lại',
    alphaTai(...d1) === (phaTo(...d1) ? 255 : 0) && alphaTai(...d2) === (phaTo(...d2) ? 255 : 0) && alphaTai(O_TRANG.x + 5, O_TRANG.y + 4) === (phaTo(O_TRANG.x + 5, O_TRANG.y + 4) ? 255 : 0) && dem.getImageData === docTruoc);
  await act(async () => { st().datZebra(false); await ngu(10); });

  console.log('B4 · SỬA trên cùng ảnh (afterUrl đổi, beforeUrl giữ): giữ mặt nạ cũ tới khi có mặt nạ mới');
  await ve(A2, AB, 37);
  check('ngay sau render (ảnh mới CHƯA load): canvas VẪN hiện — không nhấp nháy theo nhịp khung',
    anhDangCho.length === 1 && canvas()?.style.visibility === 'visible' && canvas()?.dataset.soLo === '108',
    `cho=${anhDangCho.length} vis=${canvas()?.style.visibility} soLo=${canvas()?.dataset.soLo}`);
  await napAnh();
  check('khung mới về ⇒ mặt nạ MỚI (hết bết, còn cháy), thêm đúng một lượt đọc pixel', canvas()?.dataset.soHi === '80' && alphaTai(23, 16) === 0 && dem.getImageData === docTruoc + 1, JSON.stringify(dem));

  console.log('B5 · ĐỔI ẢNH rồi QUAY LẠI');
  await ve(B, BB, 0);
  check('đổi ảnh: canvas ẨN NGAY trong lượt render ấy — mặt nạ ảnh A không nằm trên ảnh B dù một khung', anhDangCho.length === 1 && canvas()?.style.visibility === 'hidden', `cho=${anhDangCho.length} vis=${canvas()?.style.visibility}`);
  await napAnh();
  check('ĐỐI CHỨNG TỐT: ảnh B không chạm biên ⇒ mặt nạ rỗng (0 / 0), lớp hiện mà không tô gì', canvas()?.dataset.soHi === '0' && canvas()?.dataset.soLo === '0' && (canvas()?.matNaGia?.every((v) => v === 0) ?? false));
  await ve(A, AB, 0);
  check('quay lại ảnh A: lại ẨN NGAY…', anhDangCho.length === 1 && canvas()?.style.visibility === 'hidden', `cho=${anhDangCho.length} vis=${canvas()?.style.visibility}`);
  await napAnh();
  check('…rồi đúng mặt nạ của A (80 cháy + 108 bết), cờ vẫn bật qua cả hai lần đổi ảnh', canvas()?.dataset.soHi === '80' && canvas()?.dataset.soLo === '108' && alphaTai(5, 4) === 255 && alphaTai(23, 16) === 255 && st().hi && st().lo);

  console.log('B6 · đang KÉO MÀU (lớp LUT vẽ đè, afterUrl là khung cũ): ẩn; kéo xong: hiện');
  await act(async () => {
    lk.xinLutKeo({ photoId: 'p', nenAfterUrl: A, nenBeforeUrl: AB, heSo: 1, cu: { color: { exposure: 0.4 } }, moi: { color: { exposure: 0.9 } }, khiHong: () => {} });
    await cho(() => lk.docLutKeo() !== null);
    await ngu(10);
  });
  check('có bản ghi LUT cho ĐÚNG afterUrl đang hiện ⇒ lớp cảnh báo ẨN (không nói về một khung người dùng không thấy)', lk.docLutKeo() !== null && canvas()?.style.visibility === 'hidden', `lut=${lk.docLutKeo() !== null} vis=${canvas()?.style.visibility}`);
  await act(async () => { lk.xoaLutKeo(); await ngu(10); });
  check('xoá LUT (khung nét đã về) ⇒ hiện lại', canvas()?.style.visibility === 'visible');

  console.log('B7 · ảnh KHÔNG nạp được: ẩn, không ném');
  await ve('blob:clip/KHONG-CO', 'blob:clip/KHONG-CO-before', 0);
  await napAnh();
  check('lớp vẫn mount nhưng ẨN; không có ngoại lệ nào thoát ra', canvas() !== null && canvas()?.style.visibility === 'hidden');

  console.log('B8 · TẮT lại: tháo sạch, và lại không tốn gì');
  await ve(A, AB, 0);
  await napAnh();
  check('nạp lại được sau một lượt hỏng ⇒ lớp HIỆN', canvas()?.dataset.canhBaoClip === 'hien', String(canvas()?.dataset.canhBaoClip));
  await act(async () => { st().datClip('hi', false); st().datClip('lo', false); await ngu(10); });
  check('cả hai cờ tắt ⇒ canvas bị THÁO khỏi DOM', host.querySelectorAll('canvas').length === 0);
  const moc2 = { ...dem };
  for (let i = 0; i < 10; i += 1) { await ve(`blob:clip/tat-${i}`, AB); await act(async () => { await ngu(5); }); }
  check('10 lần đổi afterUrl nữa: 0 Image · 0 getContext · 0 getImageData · 0 rAF · 0 setInterval · 0 fetch',
    dem.image === moc2.image && dem.getContext === moc2.getContext && dem.getImageData === moc2.getImageData && dem.raf === moc2.raf && dem.interval === moc2.interval && dem.fetch === moc2.fetch, JSON.stringify({ truoc: moc2, sau: dem }));
  await act(async () => { root.unmount(); });

  console.log('C · hai tam giác trên <Histogram>');
  const hostH = win.document.createElement('div');
  win.document.body.appendChild(hostH);
  const rootH = createRoot(hostH);
  const veH = async (src: string | null) => { await act(async () => { rootH.render(React.createElement(React.StrictMode, null, React.createElement(Histogram, { src }))); }); };
  const nut = (ben: string) => hostH.querySelector(`[data-clip-nut="${ben}"]`) as HTMLButtonElement | null;
  await veH(null);
  check('C1 chưa mở ảnh ⇒ KHÔNG có nút nào (không có số thì không có đèn)', nut('hi') === null && nut('lo') === null);
  const docH0 = dem.getImageData;
  khoAnh.set('blob:clip/H-chay', { w: W, h: H, data: taoAnh(W, H, [O_TRANG]) });
  await veH('blob:clip/H-chay');
  await napAnh();
  check('C2 ảnh chỉ CHÁY: đèn phải SÁNG, đèn trái TẮT; cả hai nút chưa lõm', nut('hi')?.dataset.clipDen === 'sang' && nut('lo')?.dataset.clipDen === 'tat' && nut('hi')?.getAttribute('aria-pressed') === 'false' && nut('lo')?.getAttribute('aria-pressed') === 'false');
  check('C2 đèn KHÔNG tốn thêm lượt đọc pixel nào: vẫn đúng MỘT `getImageData` cho một src', dem.getImageData - docH0 === 1, `getImageData=${dem.getImageData - docH0}`);
  /* Nhãn đi qua `t()` ở CẢ HAI tiếng: bản Việt (mặc định) phải KHÁC khoá Anh — khoá mồ côi sẽ rơi về nguyên câu Anh. */
  const i18n = await import('../../src/lib/i18n');
  check('C2 (VI) nút có tên đã dịch + title nói thật «ảnh đầu ra đang hiển thị» / «RAW»',
    i18n.getLang() === 'vi' && nut('hi')?.getAttribute('aria-label') === 'Cảnh báo vùng cháy' && nut('lo')?.getAttribute('aria-label') === 'Cảnh báo vùng bết'
    && /ảnh đầu ra đang hiển thị/.test(nut('hi')?.title ?? '') && /RAW/.test(nut('hi')?.title ?? '') && /RAW/.test(nut('lo')?.title ?? ''), `${i18n.getLang()} · ${nut('hi')?.getAttribute('aria-label')}`);
  await act(async () => { i18n.setLang('en'); await ngu(5); });
  check('C2 (EN) «Highlight clipping warning» + title nói «displayed output» / «RAW»',
    nut('hi')?.getAttribute('aria-label') === 'Highlight clipping warning' && /displayed output/.test(nut('hi')?.title ?? '') && /RAW/.test(nut('hi')?.title ?? '') && /displayed output/.test(nut('lo')?.title ?? ''));
  await act(async () => { i18n.setLang('vi'); await ngu(5); });
  check('C2 nút zebra CHƯA hiện khi lớp phủ tắt', nut('zebra') === null);
  await act(async () => { bamTrai(win, nut('hi')!); await ngu(5); });
  check('C3 bấm tam giác phải ⇒ store.hi = true, `aria-pressed` = true, nút zebra hiện ra', st().hi === true && st().lo === false && nut('hi')?.getAttribute('aria-pressed') === 'true' && nut('zebra') !== null);
  await act(async () => { bamTrai(win, nut('zebra')!); await ngu(5); });
  check('C3 bấm zebra ⇒ store.zebra = true', st().zebra === true && nut('zebra')?.getAttribute('aria-pressed') === 'true');
  await act(async () => { bamTrai(win, nut('lo')!); await ngu(5); });
  check('C3 bấm tam giác trái ⇒ store.lo = true (hai bên độc lập)', st().lo === true && st().hi === true);
  await act(async () => { bamTrai(win, nut('hi')!); bamTrai(win, nut('lo')!); await ngu(5); });
  check('C3 bấm lại cả hai ⇒ tắt hết, nút zebra biến mất', st().hi === false && st().lo === false && nut('zebra') === null);
  await veH(B);
  await napAnh();
  check('C4 ĐỐI CHỨNG TỐT: ảnh không chạm biên ⇒ hai đèn đều TẮT (nút vẫn có để bật lớp phủ)', nut('hi')?.dataset.clipDen === 'tat' && nut('lo')?.dataset.clipDen === 'tat');
  await veH(A);
  await napAnh();
  check('C4 ảnh có cả cháy lẫn bết ⇒ hai đèn cùng SÁNG', nut('hi')?.dataset.clipDen === 'sang' && nut('lo')?.dataset.clipDen === 'sang');
  /* LỖI ĐÃ BẮT ĐƯỢC TRÊN CHROME THẬT (18/09, `evidence/T7/chrome-truoc-sua-den-bet`): bản đầu bật đèn bết theo
     TỪNG kênh từ bin 0 — bộ ô màu ICC (đỏ / lục / lam bão hoà, KHÔNG một pixel đen) sáng đèn bết trong khi lớp
     phủ tô 0 pixel. Ô đỏ (254,0,0) + ô lam (0,0,254) dưới đây có G = B = 0 / R = G = 0 trên cả ô. */
  khoAnh.set('blob:clip/H-baohoa', { w: W, h: H, data: taoAnh(W, H, [{ ...O_TRANG, rgb: [254, 0, 0] }, { ...O_DEN, rgb: [0, 0, 120] }]) });
  await veH('blob:clip/H-baohoa');
  await napAnh();
  const maCuaDen = nut('hi')?.querySelector('path')?.getAttribute('fill');
  check('C5 màu BÃO HOÀ (một kênh = 0) KHÔNG phải bết: đèn trái TẮT — đúng như lớp phủ tô 0 pixel lam', nut('lo')?.dataset.clipDen === 'tat'
    && cb.phanLoaiClip(khoAnh.get('blob:clip/H-baohoa')!.data, W, H, { hi: true, lo: true }).soLo === 0);
  check('C5 …còn ô đỏ 254 là một kênh CHÁY: đèn phải sáng MÀU ĐỎ (kênh nào đang mất)', nut('hi')?.dataset.clipDen === 'sang' && maCuaDen === 'rgb(232,60,60)', String(maCuaDen));
  await act(async () => { rootH.unmount(); });

  console.log(`\n${passed} ✓ · ${failed} ✗`);
  if (failed > 0) throw new Error(`check:clip ĐỎ — ${failed} ca hỏng`);
}
await main();
