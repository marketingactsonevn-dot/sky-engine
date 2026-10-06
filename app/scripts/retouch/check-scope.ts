/**
 * GATE `check:retouch:scope` (HM-RT-02) — bảng scope: phép đếm, vòng đời, điểm đo, lớp dấu.
 *
 *   A · PHÉP TÍNH THUẦN (`lib/scope.ts`): Lab D50 đúng mốc Lindbloom (đỏ sRGB 54,29 / 80,81 / 69,89) ·
 *       HSL khứ hồi · vạch da H-S DỰNG LẠI từ ma trận YIQ (không tin hằng số) · ĐỐI CHỨNG DƯƠNG dải hue
 *       biết trước ⇒ vết rơi đúng bin (±1) ở cả hai kiểu vectorscope · cụm da xoay hue +10° ⇒ tâm cụm
 *       lệch vạch da đúng ~10° · dạng sóng / parade đúng hàng từng cột · ô điểm đo · thang đậm.
 *   B · `<Histogram>` + `<Scopes>` dưới StrictMode (§C-45 of `docs/BAY-CHUNG.md`): bảng ĐÓNG ⇒ 10 lần đổi src chỉ tốn đúng
 *       lượt đọc của biểu đồ, 0 `[data-scope]` · mở ⇒ +1 `getImageData` mỗi src · đổi cách xem ⇒ 0 giải mã
 *       lại · điểm đo đọc đúng số ở khổ tự nhiên · đang kéo màu ⇒ đứng yên + nói ra · đóng ⇒ về 0.
 *   C · `<LopDiemDoMau>`: không có bảng mở ⇒ null · có ⇒ dấu đặt đúng chỗ · bấm đặt / Esc / kéo dời ·
 *       tối đa 4.
 *   D · CẤU TRÚC: store scope chỉ được năm file đọc (thêm khung xem Fast Cut, SCOPE-FC) ⇒ không đường nào tới công thức / engine / bản xuất
 *       (IDENTITY theo cấu trúc) · Viewer gắn lớp dấu trong hộp hình học.
 * jsdom không có canvas thật: `Image` / 2D context là vật GIẢ mang pixel của bảng `khoAnh` và ĐẾM lời gọi
 * (khuôn `check:clip`). Real-browser pixels and performance are not measured here (see WS-RETOUCH-ANH.md §5.1, HM-RT-02).
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { moMoiTruong, bamTrai } from '../cut/dom-that';

const { win } = moMoiTruong();
const g: any = globalThis;
g.IS_REACT_ACT_ENVIRONMENT = true;

const dem = { image: 0, getImageData: 0, getImageDataNho: 0, raf: 0, interval: 0 };
const rafThat = win.requestAnimationFrame?.bind(win);
win.requestAnimationFrame = (cb: any) => { dem.raf += 1; return rafThat ? rafThat(cb) : setTimeout(() => cb(performance.now()), 0); };
g.requestAnimationFrame = win.requestAnimationFrame;
const intervalThat = g.setInterval;
g.setInterval = (...a: any[]) => { dem.interval += 1; return intervalThat(...a); };
win.setInterval = g.setInterval;

/** Bảng ảnh giả: URL → pixel RGBA. URL vắng ⇒ `<img>` giả báo LỖI. */
const khoAnh = new Map<string, { w: number; h: number; data: Uint8ClampedArray }>();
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
  banGiao(): void {
    if (this.coTrongKho) this.onload?.();
    else this.onerror?.();
  }
}
g.Image = AnhGia;
win.Image = AnhGia as any;
class ImageDataGia { constructor(public data: Uint8ClampedArray, public width: number, public height: number) {} }
g.ImageData = ImageDataGia;

/** Context 2D giả: `drawImage` nhớ ảnh + ô nguồn (dạng 5 hoặc 9 đối số, tỉ lệ 1:1), `getImageData` cắt đúng ô. */
const ctxCua = new WeakMap<object, any>();
win.HTMLCanvasElement.prototype.getContext = function getContext(this: HTMLCanvasElement, kieu: string) {
  if (kieu !== '2d') return null;
  let c = ctxCua.get(this);
  if (!c) {
    let nguon: { a: { w: number; h: number; data: Uint8ClampedArray }; sx: number; sy: number } | null = null;
    c = new Proxy({}, {
      get(_t, ten: string) {
        if (ten === 'drawImage') {
          return (img: any, ...so: number[]) => {
            const a = img instanceof AnhGia ? khoAnh.get(img.url) ?? null : null;
            nguon = a ? { a, sx: so.length >= 8 ? so[0] : 0, sy: so.length >= 8 ? so[1] : 0 } : null;
          };
        }
        if (ten === 'getImageData') {
          return (x: number, y: number, w: number, h: number) => {
            dem.getImageData += 1;
            if (w * h <= 32 * 32) dem.getImageDataNho += 1;
            if (!nguon) throw new Error('canvas trống');
            const { a, sx, sy } = nguon;
            const out = new Uint8ClampedArray(w * h * 4);
            for (let yy = 0; yy < h; yy += 1) for (let xx = 0; xx < w; xx += 1) {
              const si = ((sy + y + yy) * a.w + (sx + x + xx)) * 4;
              out.set(a.data.subarray(si, si + 4), (yy * w + xx) * 4);
            }
            return { data: out, width: w, height: h };
          };
        }
        return () => undefined;
      },
      set() { return true; },
    });
    ctxCua.set(this, c);
  }
  return c;
} as any;

g.fetch = (url: any) => {
  if (!String(url).includes('/preview-lut')) return Promise.resolve({ ok: true, status: 200, headers: { get: () => null }, json: async () => ({}), text: async () => '' });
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

/** Ảnh tổng hợp W×H từ một hàm màu theo pixel. */
function taoAnh(w: number, h: number, mau: (x: number, y: number) => [number, number, number]): Uint8ClampedArray {
  const d = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) {
    const [r, gg, b] = mau(x, y);
    const i = (y * w + x) * 4;
    d[i] = Math.round(r); d[i + 1] = Math.round(gg); d[i + 2] = Math.round(b); d[i + 3] = 255;
  }
  return d;
}

/** Tâm cụm (góc trung bình tròn có trọng số) của các bin vectorscope ngoài vòng r ≥ rMin. */
function gocTamCum(sc: typeof import('../../src/lib/scope'), bin: { dem: Uint32Array }, rMin = 0.08): number {
  const n = sc.O_VECTOR;
  let sx = 0;
  let sy = 0;
  for (let hang = 0; hang < n; hang += 1) for (let cot = 0; cot < n; cot += 1) {
    const c = bin.dem[hang * n + cot];
    if (!c) continue;
    const x = ((cot + 0.5) / n) * 2 - 1;
    const y = 1 - ((hang + 0.5) / n) * 2;
    if (Math.hypot(x, y) < rMin) continue;
    const r = Math.hypot(x, y);
    sx += (c * x) / r;
    sy += (c * y) / r;
  }
  return sc.gocDo(sx, sy);
}

async function main(): Promise<void> {
  const sc = await import('../../src/lib/scope');

  console.log('A · phép tính thuần');
  {
    const [L, a, b] = sc.rgbSangLab(255, 0, 0);
    check('A1 Lab D50 của đỏ sRGB = (54,29 · 80,81 · 69,89) — mốc Lindbloom/Photoshop, lệch ≤ 0,05', Math.abs(L - 54.29) < 0.05 && Math.abs(a - 80.81) < 0.05 && Math.abs(b - 69.89) < 0.05, `${L.toFixed(3)} ${a.toFixed(3)} ${b.toFixed(3)}`);
    const trang = sc.rgbSangLab(255, 255, 255);
    const xam = sc.rgbSangLab(128, 128, 128);
    check('A1 trắng ⇒ (100, 0, 0); xám 128 ⇒ a = b = 0 tuyệt đối (hàng ma trận cộng đúng điểm trắng D50)', Math.abs(trang[0] - 100) < 1e-3 && Math.abs(trang[1]) < 1e-3 && Math.abs(trang[2]) < 1e-3 && Math.abs(xam[1]) < 1e-3 && Math.abs(xam[2]) < 1e-3, JSON.stringify({ trang, xam }));
    let saiHsl = 0;
    for (let h = 0; h < 360; h += 7) for (const s of [0.2, 0.6, 1]) for (const l of [0.3, 0.5, 0.7]) {
      const [r, gg, bb] = sc.hslSangRgb(h, s, l);
      const [h2, s2, l2] = sc.rgbSangHsl(r, gg, bb);
      if (Math.abs(sc.lechGoc(h2, h)) > 0.01 || Math.abs(s2 - s) > 1e-6 || Math.abs(l2 - l) > 1e-6) saiHsl += 1;
    }
    check('A2 HSL khứ hồi đúng trên 468 mẫu (hue, bão hoà, sáng)', saiHsl === 0, `${saiHsl} mẫu sai`);
    /* YIQ: Q = 0,211R − 0,523G + 0,312B = 0 với R = 1, B = 0 ⇒ G = 0,211/0,523 — màu trên trục +I. */
    const gI = 0.211 / 0.523;
    const hueI = sc.rgbSangHsl(255, gI * 255, 0)[0];
    check('A3 vạch da H-S = hue HSL của trục +I (YIQ) — dựng lại, lệch ≤ 0,1°', Math.abs(sc.lechGoc(hueI, sc.GOC_DA_HS)) <= 0.1, `YIQ ${hueI.toFixed(3)}° · hằng ${sc.GOC_DA_HS.toFixed(3)}°`);
    const v = 0.5;
    const gSkin = v * 0.5 + (v - v * 0.5) * (sc.GOC_DA_HS / 60);
    const labSkin = sc.rgbSangLab(v * 255, gSkin * 255, v * 0.5 * 255);
    const hueLab = sc.gocDo(labSkin[1], labSkin[2]);
    check('A3 vạch da Lab = h_ab của màu «50 % bão hoà + 50 % sáng trên vạch da HSV» (định nghĩa RT), lệch ≤ 1°', Math.abs(sc.lechGoc(hueLab, sc.GOC_DA_LAB)) <= 1, `${hueLab.toFixed(2)}° · hằng ${sc.GOC_DA_LAB.toFixed(2)}°`);

    /* ĐỐI CHỨNG DƯƠNG — 12 ô hue biết trước (S = 1, L = 0,5), mỗi ô 10×10 px, + 1 ô xám. */
    const HUE = Array.from({ length: 12 }, (_, i) => i * 30);
    const W = 130;
    const H = 10;
    const dai = taoAnh(W, H, (x) => (x >= 120 ? [128, 128, 128] : sc.hslSangRgb(HUE[Math.floor(x / 10)], 1, 0.5)));
    for (const kieu of ['hs', 'lab'] as const) {
      const bin = sc.demScope(kieu, dai, W, H);
      let lech = 0;
      let dung = 0;
      const chiTiet: string[] = [];
      for (const hue of HUE) {
        const [r, gg, b] = sc.hslSangRgb(hue, 1, 0.5);
        const [x, y] = sc.toaDoVector(kieu, Math.round(r), Math.round(gg), Math.round(b));
        const [cot, hang] = sc.binVector(x, y);
        /* Cộng mọi bin trong ±1 quanh chỗ mong đợi: phải đủ 100 px của ô. */
        let tong = 0;
        for (let dh = -1; dh <= 1; dh += 1) for (let dc = -1; dc <= 1; dc += 1) {
          const hh = hang + dh;
          const cc = cot + dc;
          if (hh >= 0 && hh < sc.O_VECTOR && cc >= 0 && cc < sc.O_VECTOR) tong += bin.dem[hh * sc.O_VECTOR + cc];
        }
        if (tong === 100) dung += 1;
        else { lech += 1; chiTiet.push(`${hue}°:${tong}`); }
      }
      const tam = bin.dem[(sc.O_VECTOR / 2) * sc.O_VECTOR + sc.O_VECTOR / 2];
      check(`A4 ${kieu}: 12 ô hue biết trước rơi ĐÚNG bin (±1) — đủ 100 px mỗi ô`, dung === 12, chiTiet.join(' '));
      check(`A4 ${kieu}: ô xám (trung tính) rơi đúng TÂM; tổng đếm = số pixel`, tam === 100 && bin.dem.reduce((s, c) => s + c, 0) === W * H, `tam=${tam}`);
    }
    const hs0 = sc.demScope('hs', dai, W, H);
    const [cDo, hDo] = sc.binVector(1, 0);
    check('A4 hs: đỏ (hue 0°, S 1) nằm ở MÉP PHẢI, giữa chiều cao — đúng hướng quy ước', hs0.dem[hDo * sc.O_VECTOR + cDo] === 100 || hs0.dem[(hDo - 1) * sc.O_VECTOR + cDo] === 100, `bin (${cDo},${hDo})`);

    /* CỤM DA: 40×40 px hue quanh vạch da (±6°), S 0,35…0,6, L 0,45…0,7. */
    const taoDa = (xoay: number) => taoAnh(40, 40, (x, y) => sc.hslSangRgb(sc.GOC_DA_HS + xoay + ((x % 13) - 6), 0.35 + (y / 39) * 0.25, 0.45 + ((x * 7 + y) % 26) / 100));
    const gocGoc = gocTamCum(sc, sc.demScope('hs', taoDa(0), 40, 40));
    const gocXoay = gocTamCum(sc, sc.demScope('hs', taoDa(10), 40, 40));
    check('A5 hs: cụm da nằm TRÊN vạch da (lệch ≤ 1,5°)', Math.abs(sc.lechGoc(gocGoc, sc.GOC_DA_HS)) <= 1.5, `${gocGoc.toFixed(2)}°`);
    check('A5 hs: xoay hue +10° ⇒ tâm cụm lệch vạch da +10° (±1°)', Math.abs(sc.lechGoc(gocXoay, sc.GOC_DA_HS) - 10) <= 1, `${sc.lechGoc(gocXoay, sc.GOC_DA_HS).toFixed(2)}°`);
    const labGoc = gocTamCum(sc, sc.demScope('lab', taoDa(0), 40, 40), 0.03);
    const labXoay = gocTamCum(sc, sc.demScope('lab', taoDa(10), 40, 40), 0.03);
    const dLab = sc.lechGoc(labXoay, labGoc);
    check('A5 lab: cụm da gần vạch da Lab (≤ 6°) và xoay +10° đẩy tâm cụm CÙNG chiều 6–16°', Math.abs(sc.lechGoc(labGoc, sc.GOC_DA_LAB)) <= 6 && dLab >= 6 && dLab <= 16, `goc ${labGoc.toFixed(1)}° · lệch ${dLab.toFixed(1)}°`);

    /* DẠNG SÓNG: ba dải đứng đen | xám 128 | trắng, + một cột đỏ thuần. */
    const Ws = 31;
    const Hs = 8;
    const song = taoAnh(Ws, Hs, (x) => (x === 30 ? [255, 0, 0] : x < 10 ? [0, 0, 0] : x < 20 ? [128, 128, 128] : [255, 255, 255]));
    const bw = sc.demScope('wave', song, Ws, Hs);
    const hangCua = (v: number) => 255 - v;
    const dungCot = (x: number, v: number) => bw.dem[hangCua(v) * Ws + x] === Hs;
    const yDo = (218 * 255 + 512) >> 10;
    check('A6 dạng sóng: mỗi cột dồn đủ số pixel vào ĐÚNG hàng (đen → đáy, 128 → giữa, trắng → đỉnh)', dungCot(0, 0) && dungCot(15, 128) && dungCot(25, 255) && bw.rong === Ws && bw.cao === 256);
    check(`A6 dạng sóng: đỏ thuần ⇒ Y′ Rec.709 = ${yDo} (0,2126 × 255)`, dungCot(30, yDo) && yDo === 54);
    const pd = sc.demScope('parade', taoAnh(30, 4, () => [255, 0, 0]), 30, 4);
    const rk = pd.rongKenh;
    let paradeDung = rk === 10 && pd.rong === 30;
    for (let c = 0; c < rk; c += 1) {
      paradeDung &&= pd.dem[0 * pd.rong + c] === 12 && pd.dem[255 * pd.rong + rk + c] === 12 && pd.dem[255 * pd.rong + 2 * rk + c] === 12;
    }
    check('A7 parade: ảnh đỏ ⇒ dải R dồn ở ĐỈNH, dải G và B dồn ở ĐÁY, mỗi dải ⅓ bề ngang', paradeDung, `rk=${rk}`);

    const o1 = sc.oDiemDo(0.5, 0.5, 1600, 1067);
    const oMep = sc.oDiemDo(0, 1, 1600, 1067);
    check('A8 ô điểm đo: cạnh = 1,2 % cạnh dài (19 px ở 1600), kẹp trong ảnh ở mép', o1.w === 19 && o1.h === 19 && oMep.x0 === 0 && oMep.y0 === 1067 - 19, JSON.stringify({ o1, oMep }));
    const so = sc.soDoTuPixel(new Uint8ClampedArray([200, 150, 120, 255, 220, 170, 140, 255]));
    check('A8 số đo = trung bình RGB rồi mới đổi Lab; xám ⇒ hue null (góc vô nghĩa)', so.rgb[0] === 210 && so.rgb[1] === 160 && so.rgb[2] === 130 && so.soPx === 2 && so.hue !== null && sc.soDoTuPixel(new Uint8ClampedArray([90, 90, 90, 255])).hue === null);
    check('A9 thang đậm: 0 ⇒ 0 · một pixel giữa 100 000 vẫn ≥ 0,2 (có ≠ không) · đỉnh ⇒ 1', sc.doDam(0, 10) === 0 && sc.doDam(1, 100000) >= 0.2 && sc.doDam(100000, 100000) === 1);

    /* HIỆU NĂNG (ghi số, trần thô 25 ms chỉ bắt hồi quy lớn — không phải thước chính; số Chrome ở ghi chú). */
    for (const [w, h] of [[320, 213], [512, 341]] as const) {
      const nhieu = taoAnh(w, h, (x, y) => [(x * 37 + y * 11) % 256, (x * 13 + y * 29) % 256, (x * 7 + y * 53) % 256]);
      const kq: string[] = [];
      let tran = 0;
      for (const kieu of sc.KIEU_SCOPE) {
        sc.demScope(kieu, nhieu, w, h);
        const ms: number[] = [];
        for (let i = 0; i < 15; i += 1) { const t0 = performance.now(); sc.demScope(kieu, nhieu, w, h); ms.push(performance.now() - t0); }
        ms.sort((p, q) => p - q);
        const trungVi = ms[7];
        tran = Math.max(tran, trungVi);
        kq.push(`${kieu} ${trungVi.toFixed(2)}`);
      }
      check(`A10 đếm ${w}×${h} (Node, trung vị 15 lượt, ms): ${kq.join(' · ')}`, tran < 25, `max ${tran.toFixed(2)} ms`);
    }
  }

  const React = await import('react');
  const { createRoot } = await import('react-dom/client');
  const { act } = await import('react');
  const { setBaseUrl } = await import('../../src/lib/api');
  const lk = await import('../../src/lib/lutKeo');
  const { Histogram } = await import('../../src/components/panels/Histogram');
  const { LopDiemDoMau } = await import('../../src/components/scope/LopDiemDoMau');
  const { useScopeStore } = await import('../../src/store/useScopeStore');
  const { getLang, setLang } = await import('../../src/lib/i18n');
  setBaseUrl('http://127.0.0.1:9');
  const st = () => useScopeStore.getState();

  const napAnh = async (): Promise<number> => {
    let so = 0;
    await act(async () => {
      for (let vong = 0; vong < 8 && anhDangCho.length > 0; vong += 1) {
        for (const im of anhDangCho.splice(0)) { so += 1; im.banGiao(); }
      }
    });
    return so;
  };

  /* Ảnh 40×30: nửa trái ĐỎ thuần, nửa phải LAM thuần. */
  const W = 40;
  const H = 30;
  const anhHaiNua = taoAnh(W, H, (x) => (x < 20 ? [255, 0, 0] : [0, 0, 255]));
  for (let i = 0; i < 16; i += 1) khoAnh.set(`blob:scope/${i}`, { w: W, h: H, data: anhHaiNua });

  const host = win.document.createElement('div');
  win.document.body.appendChild(host);
  const root = createRoot(host);
  const ve = async (src: string | null) => {
    await act(async () => {
      root.render(React.createElement(React.StrictMode, null, React.createElement(Histogram, { src })));
    });
  };
  const bang = () => host.querySelector('[data-scope]') as HTMLElement | null;
  const nutScope = () => host.querySelector('[data-scope-nut]') as HTMLButtonElement | null;
  const canvasScope = () => host.querySelector('[data-scope-canvas]') as HTMLCanvasElement | null;

  console.log('B1 · bảng ĐÓNG (mặc định): chỉ biểu đồ đọc pixel — 10 lần đổi src');
  check('mặc định: đóng, cách xem Vector (H-S), 0 điểm, không ai đang đo', st().mo === false && st().kieu === 'hs' && st().diem.length === 0 && st().soNguoiDo === 0);
  await ve(null);
  check('chưa có ảnh ⇒ không có nút scope', nutScope() === null);
  const moc = { ...dem };
  for (let i = 0; i < 10; i += 1) { await ve(`blob:scope/${i}`); await napAnh(); }
  check('0 `[data-scope]` trong DOM', bang() === null);
  check('10 src ⇒ ĐÚNG 10 `getImageData` (một lượt của biểu đồ mỗi src) — bảng đóng tốn 0', dem.getImageData - moc.getImageData === 10, `getImageData=${dem.getImageData - moc.getImageData}`);
  check('0 rAF · 0 setInterval', dem.raf === moc.raf && dem.interval === moc.interval);
  check('nút scope có mặt, chưa lõm, có tên', nutScope() !== null && nutScope()?.getAttribute('aria-pressed') === 'false' && (nutScope()?.getAttribute('aria-label') ?? '') !== '');

  console.log('B2 · bấm nút ⇒ mở: +1 lượt đọc cho src đang hiện');
  const moc2 = { ...dem };
  await act(async () => { bamTrai(win, nutScope()!); });
  check('store.mo = true, nút LÕM (`aria-pressed`), bảng mount', st().mo === true && nutScope()?.getAttribute('aria-pressed') === 'true' && bang() !== null);
  check('StrictMode mount–tháo–mount ⇒ đếm người đo đúng 1', st().soNguoiDo === 1, String(st().soNguoiDo));
  await napAnh();
  check('bảng đọc xong: trạng thái ready, ĐÚNG +1 `getImageData` (biểu đồ không đọc lại)', bang()?.dataset.scopeTrangThai === 'ready' && dem.getImageData - moc2.getImageData === 1, `${bang()?.dataset.scopeTrangThai} +${dem.getImageData - moc2.getImageData}`);
  check('đếm một lượt, cách xem hs, lưới vectorscope + vạch da vẽ', canvasScope()?.dataset.kieu === 'hs' && Number(canvasScope()?.dataset.soLanDem) >= 1 && host.querySelector('[data-scope-luoi="hs"]') !== null && host.querySelector('[data-scope-vach-da]') !== null);

  console.log('B3 · đổi src khi bảng mở: +2 mỗi src (biểu đồ 1 + scope 1)');
  const moc3 = { ...dem };
  for (let i = 10; i < 15; i += 1) { await ve(`blob:scope/${i}`); await napAnh(); }
  check('5 src ⇒ 10 `getImageData`', dem.getImageData - moc3.getImageData === 10, `+${dem.getImageData - moc3.getImageData}`);

  console.log('B4 · đổi cách xem: đếm lại từ pixel đã giữ, KHÔNG giải mã lại');
  const moc4 = { ...dem };
  const lanDem0 = Number(canvasScope()?.dataset.soLanDem);
  for (const k of ['lab', 'wave', 'parade', 'hs'] as const) {
    await act(async () => { st().datKieu(k); });
    check(`cách xem ${k}: canvas đếm lại (kieu=${k}), lưới đúng loại`, canvasScope()?.dataset.kieu === k && host.querySelector(`[data-scope-luoi="${k}"]`) !== null);
  }
  check('4 lần đổi cách xem ⇒ 0 `Image()` · 0 `getImageData`; đếm đúng 4 lượt', dem.image === moc4.image && dem.getImageData === moc4.getImageData && Number(canvasScope()?.dataset.soLanDem) - lanDem0 === 4, JSON.stringify({ image: dem.image - moc4.image, doc: dem.getImageData - moc4.getImageData, lan: Number(canvasScope()?.dataset.soLanDem) - lanDem0 }));
  await act(async () => { bamTrai(win, host.querySelectorAll('[data-scope] button[aria-pressed]')[2] as HTMLElement); });
  check('bấm đoạn thứ ba của thanh chọn ⇒ store.kieu = wave (UI đi đúng store)', st().kieu === 'wave', st().kieu);
  await act(async () => { st().datKieu('hs'); });

  console.log('B5 · điểm đo: đọc ở khổ tự nhiên, bảng số đúng');
  const moc5 = { ...dem };
  await act(async () => { st().themDiem(0.25, 0.5); st().themDiem(0.75, 0.5); });
  const hang = (id: number) => host.querySelector(`[data-scope-diem="${id}"]`) as HTMLElement | null;
  check('hai điểm ⇒ đúng 2 `getImageData` NHỎ (ô ≤ 32²), 0 giải mã', dem.getImageDataNho - moc5.getImageDataNho === 2 && dem.getImageData - moc5.getImageData === 2 && dem.image === moc5.image, JSON.stringify({ nho: dem.getImageDataNho - moc5.getImageDataNho, image: dem.image - moc5.image }));
  const chu1 = hang(1)?.textContent ?? '';
  const chu2 = hang(2)?.textContent ?? '';
  check('điểm 1 (nửa đỏ) đọc 255 0 0 · L 54 a 81 b 70 · h 41°', /255 0 0/.test(chu1) && /54 81 70/.test(chu1) && /41°/.test(chu1), chu1);
  check('điểm 2 (nửa lam) đọc 0 0 255 · L 30 a 68 b −112 (Lindbloom D50: 29,57 · 68,30 · −112,03) · h 301°', /0 0 255/.test(chu2) && /30 68 -112/.test(chu2) && /301°/.test(chu2), chu2);
  check('vị trí hai điểm vẽ lên vectorscope', host.querySelectorAll('[data-scope-diem-vector]').length === 2);
  const moc5b = { ...dem };
  await act(async () => { st().doiDiem(1, 0.9, 0.5); });
  check('dời điểm 1 sang nửa lam ⇒ đọc lại (2 ô nhỏ), số đổi thành 0 0 255', /0 0 255/.test(hang(1)?.textContent ?? '') && dem.getImageDataNho - moc5b.getImageDataNho === 2, hang(1)?.textContent ?? '');
  await act(async () => { bamTrai(win, host.querySelector('[data-scope-xoa="2"]')!); });
  check('nút × của hàng 2 ⇒ xoá đúng điểm 2', st().diem.length === 1 && st().diem[0].id === 1 && hang(2) === null);
  await act(async () => { st().doiDiem(1, 0.25, 0.5); });

  console.log('B6 · đang KÉO MÀU (lớp LUT vẽ đè, src là khung cũ): đứng yên + nói ra');
  const moc6 = { ...dem };
  await act(async () => {
    lk.xinLutKeo({ photoId: 'p', nenAfterUrl: 'blob:scope/14', nenBeforeUrl: 'blob:scope/b', heSo: 1, cu: { color: { exposure: 0.4 } }, moi: { color: { exposure: 0.9 } }, khiHong: () => {} });
    await cho(() => lk.docLutKeo() !== null);
    await ngu(10);
  });
  check('LUT cho ĐÚNG src đang đo ⇒ nhãn «cập nhật khi buông» hiện, canvas mờ, 0 lượt đọc pixel', host.querySelector('[data-scope-cho]') !== null && /opacity-40/.test(canvasScope()?.className ?? '') && dem.getImageData === moc6.getImageData);
  await act(async () => { lk.xoaLutKeo(); await ngu(10); });
  check('xoá LUT ⇒ hết nhãn, hết mờ', host.querySelector('[data-scope-cho]') === null && !/opacity-40/.test(canvasScope()?.className ?? ''));

  console.log('B7 · ảnh không nạp được: nói ra, không ném');
  await ve('blob:scope/KHONG-CO');
  await napAnh();
  check('trạng thái blocked + câu «không đọc được»', bang()?.dataset.scopeTrangThai === 'blocked');
  await ve('blob:scope/14');
  await napAnh();
  check('nạp lại được ⇒ ready', bang()?.dataset.scopeTrangThai === 'ready');

  console.log('B8 · (VI) chữ đã dịch');
  const langGoc = getLang();
  await act(async () => { setLang('vi'); });
  check('nút scope + nhãn «Đo trên bản xem» + đoạn Độ sáng bằng tiếng Việt', (nutScope()?.getAttribute('aria-label') ?? '') === 'Scope' && /Đo trên bản xem/.test(bang()?.textContent ?? '') && /Độ sáng/.test(bang()?.textContent ?? ''), bang()?.textContent?.slice(0, 120));
  await act(async () => { setLang(langGoc); });

  console.log('B9 · đóng ⇒ tháo sạch, về 0');
  await act(async () => { bamTrai(win, nutScope()!); });
  check('bảng tháo, đếm người đo về 0, chế độ đặt tắt', bang() === null && st().soNguoiDo === 0 && st().dangThem === false);
  const moc9 = { ...dem };
  for (let i = 0; i < 10; i += 1) { await ve(`blob:scope/${i}`); await napAnh(); }
  check('10 src nữa ⇒ lại đúng 10 `getImageData` của biểu đồ', dem.getImageData - moc9.getImageData === 10, `+${dem.getImageData - moc9.getImageData}`);
  await act(async () => { root.unmount(); });

  console.log('C · lớp dấu trên khung xem');
  await act(async () => { st().xoaHetDiem(); st().themDiem(0.25, 0.5); st().themDiem(0.75, 0.25); });
  const hostC = win.document.createElement('div');
  win.document.body.appendChild(hostC);
  const rootC = createRoot(hostC);
  const HOP = { left: 100, top: 50, drawW: 400, drawH: 300 };
  const veC = async () => { await act(async () => { rootC.render(React.createElement(React.StrictMode, null, React.createElement(LopDiemDoMau, HOP))); }); };
  await veC();
  check('C1 có điểm mà KHÔNG có bảng scope nào mở ⇒ lớp trả null (0 phần tử)', hostC.innerHTML === '', hostC.innerHTML.slice(0, 80));
  await act(async () => { st().vao(); });
  const lop = () => hostC.querySelector('[data-diem-do-lop]') as HTMLElement | null;
  const dau = (id: number) => hostC.querySelector(`[data-diem-do="${id}"]`) as HTMLElement | null;
  const r = Math.max(6, (sc.CO_DIEM_DO * 400) / 2);
  check('C2 có người đo ⇒ lớp nằm ĐÚNG hộp hình học (left/top/drawW/drawH)', lop()?.style.left === '100px' && lop()?.style.top === '50px' && lop()?.style.width === '400px' && lop()?.style.height === '300px');
  check('C2 dấu 1 đặt ĐÚNG (0,25 · 0,5) trừ bán kính ô; dấu 2 đúng (0,75 · 0,25); cả hai chặn pan', dau(1)?.style.left === `${100 - r}px` && dau(1)?.style.top === `${150 - r}px` && dau(2)?.style.left === `${300 - r}px` && dau(2)?.style.top === `${75 - r}px` && dau(1)?.hasAttribute('data-stops-pan') === true, `${dau(1)?.style.left} ${dau(1)?.style.top} r=${r}`);
  /* Hộp đo: jsdom không layout — cài `getBoundingClientRect` cho lớp đúng bằng hộp màn giả định. */
  const rectGoc = win.Element.prototype.getBoundingClientRect;
  win.Element.prototype.getBoundingClientRect = function (this: Element) {
    if (this.hasAttribute('data-diem-do-lop')) return { left: 100, top: 50, width: 400, height: 300, right: 500, bottom: 350, x: 100, y: 50, toJSON() {} };
    return rectGoc.call(this);
  };
  await act(async () => { st().datDangThem(true); });
  const dat = () => hostC.querySelector('[data-diem-do-dat]') as HTMLElement | null;
  check('C3 chế độ đặt ⇒ tấm phủ bắt chuột, con trỏ chữ thập, chặn pan', dat() !== null && /cursor-crosshair/.test(dat()!.className) && dat()!.hasAttribute('data-stops-pan'));
  await act(async () => { bamTrai(win, dat()!, { clientX: 100 + 0.5 * 400, clientY: 50 + 0.8 * 300 }); });
  const d3 = st().diem.find((d) => d.id === 3);
  check('C3 bấm tại (0,5 · 0,8) của hộp ⇒ điểm 3 đúng toạ độ, chế độ đặt TỰ TẮT', !!d3 && Math.abs(d3.x - 0.5) < 1e-9 && Math.abs(d3.y - 0.8) < 1e-9 && st().dangThem === false && dat() === null, JSON.stringify(d3));
  await act(async () => { st().datDangThem(true); });
  await act(async () => { win.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape' })); });
  check('C4 Esc ⇒ huỷ chế độ đặt, không thêm điểm', st().dangThem === false && st().diem.length === 3);
  const d = win.document;
  await act(async () => {
    const el = dau(1)!;
    el.dispatchEvent(new win.PointerEvent('pointerdown', { bubbles: true, button: 0, pointerId: 7, clientX: 200, clientY: 200 }));
    el.dispatchEvent(new win.PointerEvent('pointermove', { bubbles: true, pointerId: 7, clientX: 100 + 0.1 * 400, clientY: 50 + 0.9 * 300 }));
    el.dispatchEvent(new win.PointerEvent('pointerup', { bubbles: true, pointerId: 7, clientX: 100 + 0.1 * 400, clientY: 50 + 0.9 * 300 }));
  });
  const d1 = st().diem.find((q) => q.id === 1);
  check('C5 kéo dấu 1 ⇒ toạ độ đổi theo tay (0,1 · 0,9), dấu khác đứng yên', !!d1 && Math.abs(d1.x - 0.1) < 1e-9 && Math.abs(d1.y - 0.9) < 1e-9 && st().diem.find((q) => q.id === 2)?.x === 0.75, JSON.stringify(st().diem));
  await act(async () => {
    dau(2)!.dispatchEvent(new win.PointerEvent('pointermove', { bubbles: true, pointerId: 7, clientX: 110, clientY: 60 }));
  });
  check('C5 di chuột KHÔNG bấm trên dấu ⇒ không dời gì', st().diem.find((q) => q.id === 2)?.x === 0.75);
  await act(async () => { st().themDiem(0.1, 0.1); st().themDiem(0.2, 0.2); });
  await act(async () => { st().datDangThem(true); });
  check('C6 tối đa 4 điểm: thêm lần thứ năm bị bỏ; bật chế độ đặt khi đã đủ ⇒ không bật', st().diem.length === 4 && st().dangThem === false);
  await act(async () => { st().xoaDiem(2); st().themDiem(0.3, 0.3); });
  check('C6 số hiệu điền chỗ trống nhỏ nhất (xoá 2 rồi thêm ⇒ lại là 2)', st().diem.map((q) => q.id).join(',') === '1,2,3,4');
  win.Element.prototype.getBoundingClientRect = rectGoc;
  await act(async () => { st().ra(); });
  check('C7 người đo rời đi ⇒ lớp dấu biến mất (0 phần tử)', hostC.innerHTML === '');
  await act(async () => { rootC.unmount(); st().xoaHetDiem(); });
  void d;

  console.log('D · cấu trúc: store scope không chảy vào công thức / engine / bản xuất');
  const SRC = fileURLToPath(new URL('../../src', import.meta.url));
  const tatCa: string[] = [];
  const di = (dir: string) => { for (const ten of readdirSync(dir)) { const p = join(dir, ten); if (statSync(p).isDirectory()) di(p); else if (/\.tsx?$/.test(ten)) tatCa.push(p); } };
  di(SRC);
  const docStore = tatCa.filter((p) => /useScopeStore/.test(readFileSync(p, 'utf8'))).map((p) => relative(SRC, p)).sort();
  /* SCOPE-FC (24/09): file thứ năm là khung xem Fast Cut — nút + cột bảng + phần chụp khung đang dừng. Nó
     cũng chỉ đọc số (không store Fast Cut, không con dấu/argv): gate `check:cut:scope` khối D canh phía ấy. */
  const choPhep = ['components/panels/Histogram.tsx', 'components/scope/LopDiemDoMau.tsx', 'components/scope/Scopes.tsx', 'cut/components/ScopeKhungXem.tsx', 'store/useScopeStore.ts'];
  check('D1 chỉ năm file nhắc `useScopeStore` (store + nút + bảng + lớp dấu + khung xem Fast Cut) — không api / params / scheduler / xuất', JSON.stringify(docStore) === JSON.stringify(choPhep), docStore.join(', '));
  const docLib = tatCa.filter((p) => /lib\/scope['"]/.test(readFileSync(p, 'utf8'))).map((p) => relative(SRC, p)).sort();
  check('D1 `lib/scope` chỉ được dụng cụ đọc số import', docLib.every((p) => p.startsWith('components/scope/') || p === 'store/useScopeStore.ts' || p === 'cut/components/ScopeKhungXem.tsx'), docLib.join(', '));
  const viewer = readFileSync(join(SRC, 'components/Viewer.tsx'), 'utf8');
  check('D2 Viewer gắn `<LopDiemDoMau>` bằng đúng bốn số của hộp hình học', /<LopDiemDoMau left=\{geometry\.left\} top=\{geometry\.top\} drawW=\{geometry\.drawW\} drawH=\{geometry\.drawH\} \/>/.test(viewer));

  console.log(`\n${failed ? '✗' : '✓'} check:retouch:scope — ${passed}/${passed + failed} phép`);
  if (failed > 0) throw new Error(`check:retouch:scope ĐỎ — ${failed} ca hỏng`);
}

await main();
