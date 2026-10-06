/**
 * GATE `check:cut:scope` (SCOPE-FC, 24/09) — bảng scope CHUNG gắn vào khung xem Fast Cut.
 *
 *   A · KHỔ CHỤP: `khoChupScope` = bề ngang mẫu của scope (320), giữ tỉ lệ, không phóng to, cùng phép làm
 *       tròn với `Scopes.docMau` (bản chép vào tới đó là 1:1 — không lấy mẫu lần hai).
 *   B · `<BangScopeKhungXem>` dưới StrictMode, `layKhung` + `<video>` giả: ĐÓNG = 0 việc · mở khi dừng = ĐÚNG
 *       một lượt chụp (chép → PNG → URL → scope đọc) · ĐANG PHÁT = 0 lượt chụp dù thước chạy và thẻ bắn
 *       `seeked`, 0 lượt render nhờ memo, bảng mờ + «Cập nhật khi dừng» · 'cho' ⇒ đợi khung trình
 *       (`seeked` / rVFC) · MỘT lượt mã bay một lúc (tua dồn 6 khung ⇒ 1 + 1) · URL không rò · kéo núm /
 *       mất hình / không đọc được đều nói ra · không nút điểm đo, không đếm «người đo».
 *   C · `<VideoPlayer>` thật + store thật: nút trên hàng công cụ khung xem, cột bên phải sân khấu + ô đệm
 *       dưới nó (PLAY giữ trục giữa hình), chụp đúng thẻ `<video>` đang hoạt động khi không có lớp màu,
 *       đang phát ⇒ 0 lượt chụp, đóng ⇒ cột và ô đệm biến mất.
 *   D · CẤU TRÚC (IDENTITY file ra): file khung xem không import store Fast Cut / con dấu / argv / dịch vụ
 *       xuất; không file nào của đường xuất import nó; `layKhungScope` đi qua CHÍNH `LopXemThuMau.ve` của
 *       vòng vẽ, ghi `giayDaVeRef`, chặn khi đang phát; `VideoPlayer` không nhắc `useScopeStore`.
 *
 * jsdom không có canvas/`toBlob`/`URL.createObjectURL` thật: các vật GIẢ dưới mang pixel theo URL và ĐẾM
 * lời gọi (khuôn `check:retouch:scope`). Real-browser pixels and performance are not measured here
 * (see WS-FAST-CUT-XUAT.md §4.6, SCOPE-FC).
 *
 * Chạy: npx tsx scripts/cut/verify-scope-khung-xem.ts   (npm run check:cut:scope)
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { moMoiTruong, bamTrai } from './dom-that';

const { win } = moMoiTruong();
const g: any = globalThis;

let passed = 0;
let failed = 0;
function check(ten: string, ok: boolean, chiTiet = ''): void {
  if (ok) { passed += 1; console.log(`  ✓ ${ten}`); } else { failed += 1; console.log(`  ✗ ${ten}${chiTiet ? ` — ${chiTiet}` : ''}`); }
}

/* ── VẬT GIẢ ─────────────────────────────────────────────────────────────────────────────────── */
const dem = { image: 0, getImageData: 0, toBlob: 0, taoUrl: 0, huyUrl: 0, drawImage: 0 };
/** Pixel theo URL (ảnh `blob:` do `toBlob` giả đẻ ra) — `<img>` giả nạp từ đây. */
const khoAnh = new Map<string, { w: number; h: number; data: Uint8ClampedArray }>();
const urlSong = new Set<string>();
const anhDangCho: AnhGia[] = [];
class AnhGia {
  onload: null | (() => void) = null;
  onerror: null | (() => void) = null;
  crossOrigin: string | null = null;
  naturalWidth = 0;
  naturalHeight = 0;
  url = '';
  constructor() { dem.image += 1; }
  set src(v: string) {
    this.url = v;
    const a = khoAnh.get(v);
    if (a) { this.naturalWidth = a.w; this.naturalHeight = a.h; }
    anhDangCho.push(this);
  }
  banGiao(): void {
    if (khoAnh.has(this.url)) this.onload?.();
    else this.onerror?.();
  }
}
g.Image = AnhGia;
win.Image = AnhGia as any;
class ImageDataGia { constructor(public data: Uint8ClampedArray, public width: number, public height: number) {} }
g.ImageData = ImageDataGia;

/** Nguồn khung giả: `<video>` / canvas nào mang `__mau` thì drawImage chép màu ấy. */
type NguonGia = { __mau?: [number, number, number]; __ten?: string };
/** Nguồn cuối cùng mỗi canvas nhận — `toBlob` giả đẻ ảnh đặc màu ấy, đúng khổ canvas. */
const nguonCua = new WeakMap<object, { mau: [number, number, number] | null; anh: AnhGia | null; ten: string }>();
const lichSuVe: string[] = [];
const ctxCua = new WeakMap<object, any>();
const mucDo = (w: number, h: number, mau: [number, number, number]) => {
  const d = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i += 1) { d[i * 4] = mau[0]; d[i * 4 + 1] = mau[1]; d[i * 4 + 2] = mau[2]; d[i * 4 + 3] = 255; }
  return d;
};
win.HTMLCanvasElement.prototype.getContext = function getContext(this: HTMLCanvasElement, kieu: string) {
  if (kieu !== '2d') return null;
  /* Chỉ canvas RỜI (chép khung, đọc mẫu, tô off-screen) và canvas của bảng scope — mọi canvas khác trong DOM
     (lớp overlay của khung xem…) giữ luật của `dom-that`: `null`. */
  if (this.isConnected && !this.hasAttribute('data-scope-canvas')) return null;
  let c = ctxCua.get(this);
  if (!c) {
    const canvas = this;
    c = new Proxy({}, {
      get(_t, ten: string) {
        if (ten === 'canvas') return canvas;
        if (ten === 'drawImage') {
          return (nguon: any) => {
            dem.drawImage += 1;
            const ng = nguon as NguonGia;
            if (nguon instanceof AnhGia) nguonCua.set(canvas, { mau: null, anh: nguon, ten: 'anh' });
            else {
              nguonCua.set(canvas, { mau: ng.__mau ?? null, anh: null, ten: ng.__ten ?? '?' });
              /* Chỉ ghi nguồn KHUNG (video / canvas màu mang tên) — tấm off-screen của bảng scope không tính. */
              if (ng.__ten) lichSuVe.push(ng.__ten);
            }
          };
        }
        if (ten === 'getImageData') {
          return (_x: number, _y: number, w: number, h: number) => {
            dem.getImageData += 1;
            const n = nguonCua.get(canvas);
            const a = n?.anh ? khoAnh.get(n.anh.url) : null;
            if (!a) throw new Error('canvas trống');
            const out = new Uint8ClampedArray(w * h * 4);
            out.set(a.data.subarray(0, Math.min(a.data.length, out.length)));
            return { data: out, width: w, height: h };
          };
        }
        if (ten === 'measureText') return () => ({ width: 10, actualBoundingBoxAscent: 8, actualBoundingBoxDescent: 2 });
        return () => undefined;
      },
      set() { return true; },
    });
    ctxCua.set(this, c);
  }
  return c;
} as any;

/** `toBlob` giả: hoãn tới khi gate thả (để thử «một lượt mã bay một lúc»), đẻ ảnh đặc màu của nguồn. */
const blobDangCho: Array<() => void> = [];
let tuThaBlob = true;
win.HTMLCanvasElement.prototype.toBlob = function toBlob(this: HTMLCanvasElement, cb: (b: Blob | null) => void, loai?: string) {
  dem.toBlob += 1;
  const n = nguonCua.get(this);
  const w = this.width;
  const h = this.height;
  const loaiAnh = loai ?? '';
  const tha = () => {
    if (!n?.mau || loaiAnh !== 'image/png') { cb(null); return; }
    const b = new win.Blob(['x'], { type: loaiAnh });
    (b as any).__px = { w, h, data: mucDo(w, h, n.mau) };
    cb(b);
  };
  if (tuThaBlob) setTimeout(tha, 0);
  else blobDangCho.push(tha);
};
let soUrl = 0;
const URLgoc = g.URL;
URLgoc.createObjectURL = (b: any) => {
  dem.taoUrl += 1;
  soUrl += 1;
  const u = `blob:scope-fc/${soUrl}`;
  if (b?.__px) khoAnh.set(u, b.__px);
  urlSong.add(u);
  return u;
};
URLgoc.revokeObjectURL = (u: string) => {
  dem.huyUrl += 1;
  urlSong.delete(u);
  khoAnh.delete(u);
};

const ngu = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main(): Promise<void> {
  console.log('\n═══ check:cut:scope — bảng scope trên khung xem Fast Cut (SCOPE-FC)\n');
  const React = await import('react');
  const { act } = React;
  const { createRoot } = await import('react-dom/client');
  const { setLang } = await import('../../src/lib/i18n');
  const sc = await import('../../src/lib/scope');
  const mod = await import('../../src/cut/components/ScopeKhungXem');
  const { useScopeStore } = await import('../../src/store/useScopeStore');
  const st = () => useScopeStore.getState();
  setLang('en');

  /** Nạp mọi `<img>` giả đang chờ (bảng scope giải mã URL khung). */
  const napAnh = async (): Promise<number> => {
    let so = 0;
    await act(async () => {
      for (let vong = 0; vong < 8 && anhDangCho.length > 0; vong += 1) for (const im of anhDangCho.splice(0)) { so += 1; im.banGiao(); }
    });
    return so;
  };
  /** Cho vi tác vụ + `toBlob` (setTimeout 0) + nạp ảnh chạy hết. */
  const lang = async () => {
    for (let i = 0; i < 3; i += 1) {
      await act(async () => { await ngu(2); });
      await napAnh();
    }
  };

  /* ── A ───────────────────────────────────────────────────────────────────────────────────── */
  console.log('A · khổ chụp');
  const k = mod.khoChupScope;
  check('A1 1920×1080 ⇒ 320×180', JSON.stringify(k(1920, 1080)) === '{"w":320,"h":180}', JSON.stringify(k(1920, 1080)));
  check('A2 1080×1920 (dọc — studio quay dọc) ⇒ 320×569', JSON.stringify(k(1080, 1920)) === '{"w":320,"h":569}', JSON.stringify(k(1080, 1920)));
  check('A3 khung nhỏ hơn 320 không bị phóng to: 200×100 ⇒ 200×100', JSON.stringify(k(200, 100)) === '{"w":200,"h":100}');
  check('A4 khổ hỏng ⇒ null (0, âm, NaN, ∞)', [k(0, 10), k(10, 0), k(-5, 5), k(NaN, 5), k(Infinity, 5)].every((x) => x === null));
  /* Cùng phép làm tròn với `Scopes.docMau` — bản chép vào tới đó là khổ 1:1. */
  let lechDocMau = 0;
  for (const [W, H] of [[3840, 2160], [2160, 3840], [1920, 1080], [1280, 720], [720, 1280], [1440, 1080], [4096, 2160], [640, 480], [321, 999], [333, 777], [319, 200], [1000, 1]]) {
    const r = k(W, H)!;
    const scale = Math.min(1, sc.SCOPE_SAMPLE_WIDTH / r.w);
    if (Math.round(r.w * scale) !== r.w || Math.round(r.h * scale) !== r.h) lechDocMau += 1;
    const s2 = Math.min(1, sc.SCOPE_SAMPLE_WIDTH / W);
    if (Math.round(W * s2) !== r.w || Math.max(1, Math.round(H * s2)) !== r.h) lechDocMau += 1;
  }
  check('A5 12 khổ nguồn: khổ chụp = khổ `docMau` lấy mẫu, và `docMau` đọc lại 1:1 (0 lệch)', lechDocMau === 0, String(lechDocMau));

  /* ── B ───────────────────────────────────────────────────────────────────────────────────── */
  console.log('B · <BangScopeKhungXem> + vật giả, StrictMode');
  const video = win.document.createElement('video') as HTMLVideoElement & NguonGia;
  video.__mau = [255, 0, 0];
  video.__ten = 'video';
  const videoRef = { current: video };
  let traVe: 'khung' | 'cho' | 'hong' = 'khung';
  const goiLay: boolean[] = [];
  const layKhung = (tuKhungTrinh: boolean) => {
    goiLay.push(tuKhungTrinh);
    if (traVe === 'cho') return 'cho' as const;
    if (traVe === 'hong') return null;
    return { nguon: video as unknown as CanvasImageSource, rong: 1920, cao: 1080 };
  };
  let soRender = 0;
  const host = win.document.createElement('div');
  win.document.body.appendChild(host);
  const root = createRoot(host);
  const ve = async (khoa: string | null, lyDoGiu: any) => {
    await act(async () => {
      root.render(
        React.createElement(
          React.StrictMode,
          null,
          /* Profiler bọc RIÊNG bảng: ô đệm không memo (nó rẻ — một phép đọc cờ) nên không được tính vào. */
          React.createElement(
            React.Profiler,
            { id: 'scope', onRender: () => { soRender += 1; } },
            React.createElement(mod.BangScopeKhungXem, { khoa, lyDoGiu, layKhung, videoRef }),
          ),
          React.createElement(mod.DemCotScope),
        ),
      );
    });
  };
  const bang = () => host.querySelector('[data-cut-scope]') as HTMLElement | null;
  const scopeTT = () => host.querySelector('[data-scope]')?.getAttribute('data-scope-trang-thai') ?? null;
  const canvasScope = () => host.querySelector('[data-scope-canvas]') as HTMLCanvasElement | null;
  const nhanCho = () => host.querySelector('[data-scope-cho]')?.textContent ?? null;
  const moc = () => ({ ...dem, lay: goiLay.length });
  const hieu = (a: ReturnType<typeof moc>) => ({ lay: goiLay.length - a.lay, toBlob: dem.toBlob - a.toBlob, taoUrl: dem.taoUrl - a.taoUrl, drawImage: dem.drawImage - a.drawImage, image: dem.image - a.image });

  check('B0 mặc định: bảng Fast Cut ĐÓNG, cờ riêng với bảng Retouch', st().moCut === false && st().mo === false);
  let m = moc();
  for (let i = 0; i < 10; i += 1) await ve(`k${i}`, null);
  await lang();
  check('B1 đóng ⇒ 0 phần tử (cột + ô đệm), 10 khoá khung ⇒ 0 layKhung · 0 drawImage · 0 toBlob · 0 Image', bang() === null && host.querySelector('[data-cut-scope-dem]') === null && JSON.stringify(hieu(m)) === JSON.stringify({ lay: 0, toBlob: 0, taoUrl: 0, drawImage: 0, image: 0 }), JSON.stringify(hieu(m)));

  m = moc();
  await act(async () => { st().datMoCut(true); });
  await lang();
  const h2 = hieu(m);
  check('B2 mở khi đang dừng ⇒ cột + ô đệm; ĐÚNG 1 layKhung · 1 toBlob (StrictMode lượt effect thứ nhất tự huỷ trước vi tác vụ)', bang() !== null && host.querySelector('[data-cut-scope-dem]') !== null && h2.lay === 1 && h2.toBlob === 1 && h2.taoUrl === 1, JSON.stringify(h2));
  check('B2 lượt đầu gọi layKhung(false) — chưa có bằng chứng khung trình', goiLay[goiLay.length - 1] === false);
  const tam = [...urlSong].pop()!;
  check('B2 chép ở khổ 320×180 rồi mã PNG', khoAnh.get(tam)?.w === 320 && khoAnh.get(tam)?.h === 180, JSON.stringify({ w: khoAnh.get(tam)?.w, h: khoAnh.get(tam)?.h }));
  check('B2 bảng scope đọc xong URL khung (ready, đếm ≥ 1 lượt)', scopeTT() === 'ready' && Number(canvasScope()?.dataset.soLanDem) >= 1, `${scopeTT()} ${canvasScope()?.dataset.soLanDem}`);
  check('B2 không nút điểm đo, không bảng số, không «người đo» (lớp dấu Retouch không bật theo)', host.querySelector('[data-scope-them]') === null && host.querySelector('[data-scope-bang]') === null && st().soNguoiDo === 0, String(st().soNguoiDo));
  check('B2 không mờ, không nhãn giữ', nhanCho() === null && !canvasScope()?.className.includes('opacity-40'));

  console.log('B3 · ĐANG PHÁT: khoá null ⇒ 0 việc');
  m = moc();
  const r0 = soRender;
  await ve(null, 'phat');
  const rSauPhat = soRender;
  for (let i = 0; i < 30; i += 1) {
    await ve(null, 'phat');
    video.dispatchEvent(new win.Event('seeked'));
    video.dispatchEvent(new win.Event('loadeddata'));
  }
  await lang();
  const h3 = hieu(m);
  check('B3 30 nhịp thước + 60 sự kiện thẻ ⇒ 0 layKhung · 0 drawImage · 0 toBlob · 0 Image', JSON.stringify(h3) === JSON.stringify({ lay: 0, toBlob: 0, taoUrl: 0, drawImage: 0, image: 0 }), JSON.stringify(h3));
  /* Profiler của React vẫn gọi `onRender` mỗi lượt CHA của nó render (kể cả khi con memo bỏ qua), nên số
     lượt render của bảng không đếm được từ ngoài — canh bằng kiểu: memo so nông, bốn prop đứng yên lúc phát
     (khoá null + `layKhungScope` useCallback([]) + ref — khối D). */
  const laMemo = (c: any) => c?.$$typeof === Symbol.for('react.memo') && c.compare == null;
  check('B3 bảng, nút, ô đệm đều React.memo so nông (đang phát: prop đứng yên ⇒ không render theo thước)', laMemo(mod.BangScopeKhungXem) && laMemo(mod.NutScopeKhungXem) && laMemo(mod.DemCotScope) && soRender >= rSauPhat && rSauPhat > r0, `${r0} → ${rSauPhat} → ${soRender}`);
  check('B3 giữ khung cũ (ready), mờ đi, nói «Updates when paused»', scopeTT() === 'ready' && nhanCho() === 'Updates when paused' && !!canvasScope()?.className.includes('opacity-40'), `${scopeTT()} ${nhanCho()}`);

  console.log('B4 · dừng lại ⇒ đúng một lượt chụp');
  m = moc();
  await ve('k-dung', null);
  await lang();
  const h4 = hieu(m);
  check('B4 dừng ⇒ 1 layKhung · 1 toBlob, nhãn giữ biến mất', h4.lay === 1 && h4.toBlob === 1 && nhanCho() === null, JSON.stringify(h4));

  console.log('B5 · chưa có khung (đang tua) ⇒ đợi `seeked`');
  traVe = 'cho';
  m = moc();
  await ve('k-tua', null);
  await lang();
  const h5a = hieu(m);
  check('B5 layKhung trả \'cho\' ⇒ 0 drawImage · 0 toBlob', h5a.lay === 1 && h5a.toBlob === 0 && h5a.drawImage === 0, JSON.stringify(h5a));
  traVe = 'khung';
  await act(async () => { video.dispatchEvent(new win.Event('seeked')); });
  await lang();
  const h5b = hieu(m);
  check('B5 `seeked` tới ⇒ chụp (không rVFC — nhánh sự kiện)', h5b.lay === 2 && h5b.toBlob === 1, JSON.stringify(h5b));

  console.log('B6 · MỘT lượt mã bay một lúc');
  tuThaBlob = false;
  m = moc();
  for (let i = 0; i < 6; i += 1) await act(async () => { video.dispatchEvent(new win.Event('seeked')); });
  await act(async () => { await ngu(2); });
  const h6a = hieu(m);
  check('B6 6 khung dồn khi lượt đầu chưa mã xong ⇒ 1 toBlob đang bay, 1 lượt layKhung', h6a.toBlob === 1 && h6a.lay === 1, JSON.stringify(h6a));
  await act(async () => { blobDangCho.shift()?.(); });
  await act(async () => { await ngu(2); });
  const h6b = hieu(m);
  check('B6 thả lượt đầu ⇒ đúng MỘT lượt chụp lại (khung mới nhất), không phải 5', h6b.toBlob === 2 && h6b.lay === 2, JSON.stringify(h6b));
  await act(async () => { blobDangCho.shift()?.(); });
  tuThaBlob = true;
  await lang();
  check('B6 sau khi thả: không còn gì chờ', blobDangCho.length === 0 && scopeTT() === 'ready');

  console.log('B7 · rVFC: khung TRÌNH ra ⇒ layKhung(true)');
  const henRvfc: Array<(now: number) => void> = [];
  let huyRvfc = 0;
  (video as any).requestVideoFrameCallback = (cb: any) => { henRvfc.push(cb); return henRvfc.length; };
  (video as any).cancelVideoFrameCallback = () => { huyRvfc += 1; };
  m = moc();
  await ve('k-rvfc', null);
  await lang();
  check('B7 có rVFC ⇒ hẹn một khung, KHÔNG nghe `seeked`', henRvfc.length >= 1);
  await act(async () => { video.dispatchEvent(new win.Event('seeked')); });
  await lang();
  const h7a = hieu(m);
  check('B7 `seeked` không còn gây chụp khi có rVFC (1 lượt đầu)', h7a.lay === 1, JSON.stringify(h7a));
  await act(async () => { henRvfc[henRvfc.length - 1](0); });
  await lang();
  check('B7 khung trình ⇒ layKhung(true) + hẹn khung kế', goiLay[goiLay.length - 1] === true && hieu(m).toBlob === 2, JSON.stringify(hieu(m)));
  const huyTruoc = huyRvfc;
  await ve(null, 'phat');
  check('B7 bấm phát ⇒ huỷ hẹn rVFC', huyRvfc > huyTruoc);
  delete (video as any).requestVideoFrameCallback;
  delete (video as any).cancelVideoFrameCallback;

  console.log('B8 · nói ra ba trạng thái giữ');
  await ve(null, 'keo');
  check('B8 đang kéo núm màu ⇒ «Updates on release», mờ', nhanCho() === 'Updates on release' && !!canvasScope()?.className.includes('opacity-40'));
  await ve(null, 'trong');
  await lang();
  check('B8 mất hình ⇒ bỏ khung cũ, giữa ô nói «No frame to measure»', scopeTT() === 'loading' && (bang()?.textContent ?? '').includes('No frame to measure'), `${scopeTT()}`);
  traVe = 'hong';
  await ve('k-hong', null);
  await lang();
  check('B8 layKhung không đọc được ⇒ «This frame cannot be read»', (bang()?.textContent ?? '').includes('This frame cannot be read'));
  traVe = 'khung';
  await ve('k-lai', null);
  await lang();
  check('B8 khung đọc được lại ⇒ hết báo lỗi, ready', !(bang()?.textContent ?? '').includes('This frame cannot be read') && scopeTT() === 'ready');

  console.log('B10 · bảng `.cube` về muộn: lớp màu vẽ lại cùng khung ⇒ chụp lại');
  m = moc();
  await act(async () => { mod.baoKhungXemVeLai(); });
  await lang();
  check('B10 đang dừng: báo vẽ lại ⇒ đúng 1 lượt chụp (khoá không đổi)', hieu(m).toBlob === 1 && hieu(m).lay === 1, JSON.stringify(hieu(m)));
  await ve(null, 'phat');
  m = moc();
  await act(async () => { mod.baoKhungXemVeLai(); });
  await lang();
  check('B10 đang phát: báo vẽ lại ⇒ 0 lượt chụp (không ai nghe)', hieu(m).toBlob === 0 && hieu(m).lay === 0, JSON.stringify(hieu(m)));
  await ve('k-lai-2', null);
  await lang();

  console.log('B9 · URL không rò');
  for (let i = 0; i < 12; i += 1) { await ve(`k-url-${i}`, null); await lang(); }
  check('B9 12 lượt chụp ⇒ URL còn sống ≤ 2', urlSong.size <= 2, String(urlSong.size));
  await act(async () => { st().themDiem(0.5, 0.5); });
  check('B9 điểm đo Retouch trong store ⇒ bảng Fast Cut vẫn không bảng số', host.querySelector('[data-scope-bang]') === null);
  await act(async () => { st().xoaHetDiem(); });
  await act(async () => { setLang('vi'); });
  await ve(null, 'phat');
  check('B9 tiếng Việt: «Cập nhật khi dừng»', nhanCho() === 'Cập nhật khi dừng', String(nhanCho()));
  await act(async () => { setLang('en'); });
  await act(async () => { st().datMoCut(false); });
  check('B9 đóng ⇒ 0 phần tử, 0 URL sống', bang() === null && urlSong.size === 0, String(urlSong.size));
  await act(async () => { root.unmount(); });

  /* ── C ───────────────────────────────────────────────────────────────────────────────────── */
  console.log('C · <VideoPlayer> thật');
  const STAGE_W = 900;
  const STAGE_H = 460;
  const rectGoc = win.Element.prototype.getBoundingClientRect;
  win.Element.prototype.getBoundingClientRect = function (this: HTMLElement) {
    if (this.hasAttribute?.('data-stage-area')) return { left: 0, top: 0, x: 0, y: 0, right: STAGE_W, bottom: STAGE_H, width: STAGE_W, height: STAGE_H, toJSON() {} };
    return rectGoc.call(this);
  };
  /* jsdom không phát media: `play()` trả Promise như trình duyệt (VideoPlayer gọi `.catch` trên nó). */
  win.HTMLMediaElement.prototype.play = function play() { return Promise.resolve(); };
  win.HTMLMediaElement.prototype.pause = function pause() {};
  win.HTMLMediaElement.prototype.load = function load() {};
  /* jsdom không có WebGL ⇒ lớp màu không bao giờ dựng. Mục C6 cần CHÍNH đường có lớp màu: thay `LopXemThuMau.mo`
     bằng lớp giả đếm lượt `ve` (đối tượng lớp là của module thật — VideoPlayer gọi đúng hàm tĩnh này). */
  const xm = await import('../../src/cut/components/xemThuMau');
  let soVeMau = 0;
  const lopGia = { dangSong: true, datThongSo() {}, huy() {}, ve() { soVeMau += 1; return true; } };
  const moGoc = xm.LopXemThuMau.mo;
  (xm.LopXemThuMau as any).mo = () => lopGia;
  const { useStore } = await import('../../src/cut/store/useStore');
  const { VideoPlayer } = await import('../../src/cut/components/VideoPlayer');
  const A = { path: '/tmp/nguon-scope.mp4', name: 'nguon-scope.mp4', sizeBytes: 111 };
  await act(async () => {
    const s = useStore.getState();
    s.clearAll();
    s.setIsPlaying(false);
    s.setSourceRef(A);
    s.loadSourceClip(A.name, 100);
  });
  const hostV = win.document.createElement('div');
  win.document.body.appendChild(hostV);
  const rootV = createRoot(hostV);
  await act(async () => { rootV.render(React.createElement(React.StrictMode, null, React.createElement(VideoPlayer))); });
  const nut = () => hostV.querySelector('[data-cut-scope-nut]') as HTMLButtonElement | null;
  check('C1 nút scope có mặt trên hàng công cụ khung xem, chưa có hình ⇒ khoá', !!nut() && nut()!.disabled === true && nut()!.getAttribute('aria-pressed') === 'false');
  await act(async () => { useStore.getState().setVideoSource('blob:http://localhost/V-scope', A.name, 100); useStore.getState().setCurrentTime(2); });
  check('C1 có hình ⇒ bấm được, có tên', nut()!.disabled === false && (nut()!.getAttribute('aria-label') ?? '') === 'Scopes');
  m = moc();
  lichSuVe.length = 0;
  await act(async () => { bamTrai(win, nut()!); });
  await lang();
  const cot = hostV.querySelector('[data-cut-scope]') as HTMLElement | null;
  const sanKhau = hostV.querySelector('[data-stage-area]') as HTMLElement | null;
  check('C2 bấm ⇒ cờ moCut, nút lõm, cột scope CẠNH sân khấu (cùng cha), ô đệm ở hàng điều khiển', st().moCut && nut()!.getAttribute('aria-pressed') === 'true' && !!cot && !!sanKhau && cot.parentElement === sanKhau.parentElement && !!hostV.querySelector('[data-cut-scope-dem]'));
  check('C2 sân khấu mang `min-w-0` (co được khi cột mở)', !!sanKhau?.className.split(/\s+/).includes('min-w-0'));
  check('C2 cột và ô đệm cùng MỘT hằng bề ngang', (cot?.className ?? '').includes('w-64') && (hostV.querySelector('[data-cut-scope-dem]')?.className ?? '') === 'w-64 shrink-0');
  const hC2 = hieu(m);
  check('C3 thẻ <video> jsdom chưa có khung (readyState 0) ⇒ \'cho\' ⇒ 0 chụp', hC2.toBlob === 0, JSON.stringify(hC2));
  const theHoatDong = hostV.querySelector('video[data-video-role="active"]') as (HTMLVideoElement & NguonGia) | null;
  check('C3 có thẻ <video> hoạt động', !!theHoatDong);
  if (theHoatDong) {
    Object.defineProperty(theHoatDong, 'readyState', { configurable: true, get: () => 4 });
    Object.defineProperty(theHoatDong, 'videoWidth', { configurable: true, get: () => 1080 });
    Object.defineProperty(theHoatDong, 'videoHeight', { configurable: true, get: () => 1920 });
    theHoatDong.__mau = [0, 0, 255];
    theHoatDong.__ten = 'video-that';
    await act(async () => { theHoatDong.dispatchEvent(new win.Event('seeked')); });
    await lang();
    const hC3 = hieu(m);
    const uMoi = [...urlSong].pop();
    check('C3 khung trình ⇒ 1 lượt chụp từ ĐÚNG thẻ hoạt động (không lớp màu ⇒ thẻ trần), khổ 320×569', hC3.toBlob === 1 && lichSuVe.includes('video-that') && khoAnh.get(uMoi ?? '')?.w === 320 && khoAnh.get(uMoi ?? '')?.h === 569, JSON.stringify({ ...hC3, ve: lichSuVe, kho: uMoi ? [khoAnh.get(uMoi)?.w, khoAnh.get(uMoi)?.h] : null }));
    check('C3 bảng đọc xong khung', hostV.querySelector('[data-scope]')?.getAttribute('data-scope-trang-thai') === 'ready');

    m = moc();
    await act(async () => { useStore.getState().setIsPlaying(true); });
    for (let i = 0; i < 20; i += 1) {
      await act(async () => {
        useStore.getState().setCurrentTime(2 + i * 0.04);
        theHoatDong.dispatchEvent(new win.Event('seeked'));
      });
    }
    await lang();
    const hC4 = hieu(m);
    check('C4 ĐANG PHÁT: 20 nhịp thước + 20 `seeked` ⇒ 0 layKhung-chụp · 0 toBlob', hC4.toBlob === 0 && hC4.drawImage === 0, JSON.stringify(hC4));
    check('C4 bảng nói «Updates when paused»', (hostV.querySelector('[data-scope-cho]')?.textContent ?? '') === 'Updates when paused');
    m = moc();
    await act(async () => { useStore.getState().setIsPlaying(false); });
    await lang();
    check('C4 dừng ⇒ chụp lại đúng một lượt', hieu(m).toBlob === 1, JSON.stringify(hieu(m)));
  }
  if (theHoatDong) {
    console.log('C6 · clip CÓ màu ⇒ chụp qua CHÍNH lớp màu của khung xem, không phải thẻ trần');
    await act(async () => {
      for (const sg of useStore.getState().segments) useStore.getState().updateSegment(sg.id, { mau: { phoiSang: 20 } });
    });
    await act(async () => { await ngu(40); });
    const canvasMau = hostV.querySelector('canvas[data-xemthu-mau]') as (HTMLCanvasElement & NguonGia) | null;
    check('C6 lớp màu (giả) dựng, canvas màu gắn vào khung xem', !!canvasMau);
    if (canvasMau) {
      canvasMau.__mau = [0, 255, 0];
      canvasMau.__ten = 'canvas-mau';
      canvasMau.width = 1080;
      canvasMau.height = 1920;
      m = moc();
      const veTruoc = soVeMau;
      lichSuVe.length = 0;
      await act(async () => { useStore.getState().setCurrentTime(3); });
      await act(async () => { theHoatDong.dispatchEvent(new win.Event('seeked')); });
      await lang();
      check('C6 chụp ⇒ `LopXemThuMau.ve` chạy cho lượt chụp, nguồn chép là canvas màu (không phải thẻ <video>)', soVeMau > veTruoc && lichSuVe.length > 0 && lichSuVe.every((x) => x === 'canvas-mau') && hieu(m).toBlob >= 1, JSON.stringify({ ve: soVeMau - veTruoc, nguon: lichSuVe, ...hieu(m) }));
    }
  }
  await act(async () => { bamTrai(win, nut()!); });
  check('C5 bấm lần nữa ⇒ đóng: không cột, không ô đệm', !st().moCut && !hostV.querySelector('[data-cut-scope]') && !hostV.querySelector('[data-cut-scope-dem]'));
  (xm.LopXemThuMau as any).mo = moGoc;
  await act(async () => { rootV.unmount(); });
  win.Element.prototype.getBoundingClientRect = rectGoc;

  /* ── D ───────────────────────────────────────────────────────────────────────────────────── */
  console.log('D · cấu trúc');
  const SRC = fileURLToPath(new URL('../../src', import.meta.url));
  const tep = readFileSync(join(SRC, 'cut/components/ScopeKhungXem.tsx'), 'utf8');
  const importCua = (s: string) => [...s.matchAll(/^import[^'"]*['"]([^'"]+)['"]/gm)].map((x) => x[1]);
  const imp = importCua(tep);
  check('D1 ScopeKhungXem không import store Fast Cut / con dấu / argv / dịch vụ / engine', imp.every((p) => !/store\/useStore|fingerprint|ffmpegArgs|\/services\/|\/engine\/|\/core\//.test(p)), imp.join(', '));
  const tatCa: string[] = [];
  const di = (dir: string) => { for (const ten of readdirSync(dir)) { const p = join(dir, ten); if (statSync(p).isDirectory()) di(p); else if (/\.tsx?$/.test(ten)) tatCa.push(p); } };
  di(SRC);
  const nguoiDung = tatCa.filter((p) => /ScopeKhungXem['"]/.test(readFileSync(p, 'utf8'))).map((p) => relative(SRC, p)).sort();
  check('D2 chỉ VideoPlayer dùng ScopeKhungXem — không file nào của đường xuất', JSON.stringify(nguoiDung) === JSON.stringify(['cut/components/VideoPlayer.tsx']), nguoiDung.join(', '));
  const vp = readFileSync(join(SRC, 'cut/components/VideoPlayer.tsx'), 'utf8');
  const than = /const layKhungScope = useCallback\(([\s\S]*?)\n {2}\}, \[\]\);/.exec(vp)?.[1] ?? '';
  check('D3 layKhungScope: chặn khi ĐANG PHÁT', /useStore\.getState\(\)\.isPlaying[^\n]*return 'cho'/.test(than));
  check('D3 layKhungScope: có lớp màu ⇒ vẽ qua CHÍNH `lopMauRef.current.ve` rồi trả `canvasMauChung`', /const l = lopMauRef\.current;[\s\S]*l\.ve\(v\)[\s\S]*nguon: canvasMauChung/.test(than));
  check('D3 layKhungScope: ghi `giayDaVeRef` như vòng vẽ (vòng khỏi vẽ lại cùng khung)', /giayDaVeRef\.current = v\.currentTime/.test(than));
  check('D3 layKhungScope: giữ cửa «chưa trình khung» của vòng màu cho lượt không phải rVFC', /!tuKhungTrinh && usesFrameCallbackRef\.current && !khungDaTrinhRef\.current/.test(than));
  check('D4 khoá chụp null khi phát / kéo núm / mất hình', /const lyDoGiuScope: LyDoGiuScope = !videoUrl \|\| loadState === 'error' \? 'trong' : isPlaying \? 'phat' : numKeo \? 'keo' : null;/.test(vp) && /const khoaScope = lyDoGiuScope \? null :/.test(vp));
  check('D5 VideoPlayer không nhắc `useScopeStore` (cờ bảng đọc trong file khung xem)', !/useScopeStore/.test(vp));
  check('D6 bảng `.cube` vừa nạp ⇒ `day()` rồi `baoKhungXemVeLai()` (khung xem đổi mà khoá không đổi)', /day\(\);\s*\n\s*baoKhungXemVeLai\(\);/.test(vp));

  console.log(`\n${failed ? '✗' : '✓'} check:cut:scope — ${passed}/${passed + failed} phép`);
  if (failed > 0) throw new Error(`check:cut:scope ĐỎ — ${failed} ca hỏng`);
}

main().then(
  () => process.exit(0),
  (e) => { console.error(e); process.exit(1); },
);
