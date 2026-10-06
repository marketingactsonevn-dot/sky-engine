/**
 * TRANG ĐO «XEM THỬ ≡ FILE RA» — phía trình duyệt của gate `check:cut:xemthu:khop` (HM-FC-02 + HM-KT-03).
 *
 * Không phải màn hình sản phẩm: chỉ vite dev phục vụ `do-xemthu-khop.html`; `vite build` chỉ đóng gói
 * `index.html` nên file này KHÔNG vào bản cài. Người lái: `do-xemthu-khop.ts` (CDP trần, không puppeteer).
 *
 * ĐO CHÍNH `LopXemThuMau` CỦA APP — không một dòng shader nào chép sang đây. `ve()` của lớp ấy nhận cả
 * `<canvas>` lẫn `<video>` chính là để bàn đo đo được đúng đường đang chạy (chú thích `ve` trong
 * `xemThuMau.ts`); một «đường vẽ dành cho phép đo» là một phép đo không nói gì về app.
 *
 * Hai nguồn khung, hai câu hỏi:
 *   · `ve`      — khung NGUỒN là đúng byte RGB mà ffmpeg giải mã (người lái bơm vào) ⇒ lệch còn lại là
 *                 lệch của SHADER. Đây là vế mang ngưỡng.
 *   · `veVideo` — khung là thẻ `<video>` của cùng file mp4, Chrome tự giải mã ⇒ lệch = shader + BỘ GIẢI
 *                 MÃ. Chrome giải mã khác VideoToolbox của WKWebView, nên vế này chỉ in SÀN, và câu trả lời
 *                 thật cho bản cài là biến thể `:app` (chưa dựng — xem đầu `do-xemthu-khop.ts`).
 *
 * `phachoi` (chỉ trang đo): ĐẢO THỨ TỰ LUT ↔ MÀU — vẽ tầng «da + LUT» trước, rồi chín núm màu lên kết
 * quả ấy — bằng HAI lớp `LopXemThuMau` thật nối nhau. Đó là đúng cái lỗi mà khối «THỨ TỰ LÀ BẤT BIẾN»
 * của `xemThuMau.ts` cấm; gate phải thấy nó, không thì gate mù.
 */
/* ĐẦU TIÊN: hiệu ứng thử (HM-KT-07) phải vào sổ trước khi `LopXemThuMau.mo()` dịch shader của sổ. */
import './hieuUngDo';
import { LopXemThuMau, docCube, type CubeDaDoc, type NguonKhung, type ThongSoXemThu } from '../../../src/cut/components/xemThuMau';
import { SanKhauKhop, canvasTuRgb, tuaDungThe, type CanhVe } from '../../../src/cut/tukiem/sanKhauKhop';
import type { CanhXemThu } from './caXemThuKhop';

const cubes = new Map<string, CubeDaDoc | null>();
const canvasA = document.createElement('canvas');
const canvasB = document.createElement('canvas');
const lopA = LopXemThuMau.mo(canvasA);
const lopB = LopXemThuMau.mo(canvasB);
let nguon: HTMLCanvasElement | null = null;
let video: HTMLVideoElement | null = null;

function base64Tu(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

function bytesTu(b64: string): Uint8Array {
  const s = atob(b64);
  const ra = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i += 1) ra[i] = s.charCodeAt(i);
  return ra;
}

/**
 * Đọc bộ đệm vẽ của một lớp NGAY sau lượt vẽ (context mở với `preserveDrawingBuffer: false` — đúng như
 * app — nên phải đọc trong cùng tác vụ). Trả RGB24 hàng TRÊN trước: `readPixels` trả hàng dưới trước.
 */
function docRgb(canvas: HTMLCanvasElement): Uint8Array {
  const gl = canvas.getContext('webgl2') as WebGL2RenderingContext;
  const w = canvas.width;
  const h = canvas.height;
  const rgba = new Uint8Array(w * h * 4);
  gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
  const rgb = new Uint8Array(w * h * 3);
  for (let y = 0; y < h; y += 1) {
    const nguonHang = (h - 1 - y) * w * 4;
    const dichHang = y * w * 3;
    for (let x = 0; x < w; x += 1) {
      rgb[dichHang + x * 3] = rgba[nguonHang + x * 4];
      rgb[dichHang + x * 3 + 1] = rgba[nguonHang + x * 4 + 1];
      rgb[dichHang + x * 3 + 2] = rgba[nguonHang + x * 4 + 2];
    }
  }
  return rgb;
}

function veMot(lop: LopXemThuMau, ts: ThongSoXemThu, khung: NguonKhung, cao: number): void {
  lop.datThongSo(ts, ts.lut ? (cubes.get(ts.lut.id) ?? null) : null, cubes);
  if (!lop.ve(khung, cao)) throw new Error('LopXemThuMau.ve trả false — khung chưa sẵn hay lớp đã huỷ');
}

/** Vẽ một ca lên khung `khung`; `phachoi` đảo LUT ↔ màu. Trả RGB24 của lượt ra màn. */
function veCa(ts: ThongSoXemThu, khung: NguonKhung, cao: number, phachoi: boolean): Uint8Array {
  if (!lopA || !lopB) throw new Error('không có WebGL2');
  if (phachoi && ts.mau && ts.lut) {
    veMot(lopA, { mau: null, da: ts.da, lut: ts.lut }, khung, cao);
    veMot(lopB, { mau: ts.mau, da: null, lut: null }, canvasA, cao);
    return docRgb(canvasB);
  }
  veMot(lopA, ts, khung, cao);
  return docRgb(canvasA);
}

/* ── NĂM HỌ R10: sân khấu ghép bằng CHÍNH các lớp của app (`src/cut/tukiem/sanKhauKhop.ts`) ──────────────────── */
let san: SanKhauKhop | null = null;
/** Khung nguồn đặt tên: canvas mang đúng byte RGB (vế ảnh) hay `<video>` đã tua (vế tua lúc dừng). */
const khungTen = new Map<string, { khung: NguonKhung; w: number; h: number }>();

const KHOP = {
  moi(): { webgl2: boolean; renderer: string } {
    const gl = canvasA.getContext('webgl2') as WebGL2RenderingContext | null;
    const ext = gl?.getExtension('WEBGL_debug_renderer_info');
    return { webgl2: !!lopA && !!lopB, renderer: gl && ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : '?' };
  },
  /** Khung nguồn: RGB24 hàng trên trước, đúng byte ffmpeg giải mã. */
  napNguon(b64: string, w: number, h: number): boolean {
    const rgb = bytesTu(b64);
    if (rgb.length !== w * h * 3) throw new Error(`khung nguồn ${rgb.length} byte ≠ ${w}×${h}×3`);
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const x = c.getContext('2d') as CanvasRenderingContext2D;
    const anh = x.createImageData(w, h);
    for (let i = 0, j = 0; i < rgb.length; i += 3, j += 4) {
      anh.data[j] = rgb[i];
      anh.data[j + 1] = rgb[i + 1];
      anh.data[j + 2] = rgb[i + 2];
      anh.data[j + 3] = 255;
    }
    x.putImageData(anh, 0, 0);
    nguon = c;
    return true;
  },
  /** Đọc `.cube` bằng CHÍNH `docCube` của app. Trả cạnh lưới, hay `null` khi app không đọc được. */
  napCube(id: string, van: string): number | null {
    const c = docCube(van);
    cubes.set(id, c);
    return c?.co ?? null;
  },
  ve(ts: ThongSoXemThu, phachoi = false): string {
    if (!nguon) throw new Error('chưa nạp khung nguồn');
    return base64Tu(veCa(ts, nguon, nguon.height, phachoi));
  },
  /**
   * CÔNG MỘT LƯỢT VẼ (ms) ở khổ 1280×720 — khuôn bàn đo 04/09: 5 lượt làm nóng, rồi 7 vòng × `lan` lượt
   * liền, mỗi vòng kết bằng một `readPixels` 1 px để ÉP GPU làm xong (không có nó là đo tốc độ XẾP HÀNG
   * lệnh, không phải tốc độ vẽ). Trả TRUNG VỊ của 7 vòng — một vòng đơn lẻ nhiễu tới ±30 %.
   */
  doCong(ts: ThongSoXemThu, lan = 60): number {
    if (!nguon || !lopA) throw new Error('chưa nạp khung nguồn');
    const gl = canvasA.getContext('webgl2') as WebGL2RenderingContext;
    const px = new Uint8Array(4);
    lopA.datThongSo(ts, ts.lut ? (cubes.get(ts.lut.id) ?? null) : null, cubes);
    for (let i = 0; i < 5; i += 1) lopA.ve(nguon, nguon.height);
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    const vong: number[] = [];
    for (let v = 0; v < 7; v += 1) {
      const t0 = performance.now();
      for (let i = 0; i < lan; i += 1) lopA.ve(nguon, nguon.height);
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      vong.push((performance.now() - t0) / lan);
    }
    return vong.sort((a, b) => a - b)[3];
  },
  async napVideo(b64: string): Promise<{ w: number; h: number; dai: number }> {
    const v = document.createElement('video');
    v.muted = true;
    v.playsInline = true;
    v.preload = 'auto';
    v.style.cssText = 'position:fixed;left:0;top:0;width:320px;height:180px';
    document.body.appendChild(v);
    const bytes = bytesTu(b64);
    v.src = URL.createObjectURL(new Blob([bytes.buffer as ArrayBuffer], { type: 'video/mp4' }));
    await new Promise<void>((ok, thoi) => {
      v.addEventListener('loadeddata', () => ok(), { once: true });
      v.addEventListener('error', () => thoi(new Error(`<video> không giải mã được: ${v.error?.code} ${v.error?.message ?? ''}`)), { once: true });
    });
    video = v;
    return { w: v.videoWidth, h: v.videoHeight, dai: v.duration };
  },
  /**
   * Khung ở giây `giay` qua `<video>` thật: seek, chờ `requestVideoFrameCallback` (khung THẬT đã lên),
   * rồi vẽ. `rvfc: false` = callback không về trong 3 s (Chrome headless có lúc không trình khung) và
   * ta rơi về `seeked` + `readyState ≥ 2` — in ra chứ không giấu.
   */
  async veVideo(ts: ThongSoXemThu, giay: number): Promise<{ b64: string; rvfc: boolean; mediaTime: number | null }> {
    const v = video;
    if (!v) throw new Error('chưa nạp video');
    /* Seek tới CHÍNH giây đang đứng không trình khung mới ⇒ rVFC không bao giờ về. Dời đi một khung trước. */
    if (Math.abs(v.currentTime - giay) < 0.02) {
      const roi = new Promise<void>((ok) => v.addEventListener('seeked', () => ok(), { once: true }));
      v.currentTime = giay > 0.5 ? giay - 0.5 : giay + 0.5;
      await roi;
    }
    let mediaTime: number | null = null;
    let rvfc = false;
    const khung = new Promise<void>((ok) => {
      const hen = setTimeout(ok, 3000);
      v.requestVideoFrameCallback((_bay, meta) => {
        clearTimeout(hen);
        rvfc = true;
        mediaTime = meta.mediaTime;
        ok();
      });
    });
    const daSeek = new Promise<void>((ok) => v.addEventListener('seeked', () => ok(), { once: true }));
    v.currentTime = giay;
    await daSeek;
    await khung;
    for (let i = 0; i < 50 && (v.readyState < 2 || v.seeking); i += 1) await new Promise((r) => setTimeout(r, 20));
    return { b64: base64Tu(veCa(ts, v, v.videoHeight, false)), rvfc, mediaTime };
  },
};

/** API của năm họ R10 — gộp vào `window.KHOP`. */
const KHOP_R10 = {
  moSan(w: number, h: number): boolean {
    if (!san) san = new SanKhauKhop(document.body);
    san.datKho(w, h);
    return san.songDuoc;
  },
  /** Khung nguồn đặt tên từ RGB24 (hàng trên trước). */
  napKhung(ten: string, b64: string, w: number, h: number): boolean {
    const rgb = bytesTu(b64);
    if (rgb.length !== w * h * 3) throw new Error(`khung ${ten}: ${rgb.length} byte ≠ ${w}×${h}×3`);
    khungTen.set(ten, { khung: canvasTuRgb(rgb, w, h), w, h });
    return true;
  },
  /** Nạp cube cho LopXemThuMau (đã có ở `cubes`) VÀ cho `MauBroll` của sân khấu. */
  chiaCubeChoBroll(): number {
    if (!san) throw new Error('chưa moSan');
    for (const [id, c] of cubes) san.napCubeBroll(id, c);
    return cubes.size;
  },
  async napTheVideo(ten: string, b64: string): Promise<{ w: number; h: number; dai: number }> {
    const v = document.createElement('video');
    v.muted = true;
    v.playsInline = true;
    v.preload = 'auto';
    v.style.cssText = 'position:fixed;left:0;top:800px;width:160px;height:90px';
    document.body.appendChild(v);
    v.src = URL.createObjectURL(new Blob([bytesTu(b64).buffer as ArrayBuffer], { type: 'video/mp4' }));
    await new Promise<void>((ok, thoi) => {
      v.addEventListener('loadeddata', () => ok(), { once: true });
      v.addEventListener('error', () => thoi(new Error(`<video> ${ten} không giải mã được: ${v.error?.code} ${v.error?.message ?? ''}`)), { once: true });
    });
    khungTen.set(ten, { khung: v, w: v.videoWidth, h: v.videoHeight });
    return { w: v.videoWidth, h: v.videoHeight, dai: v.duration };
  },
  /** TUA LÚC DỪNG thẻ `ten` tới `giay` (qua `tuGiay`), chờ `seeked` + rVFC — như khung xem khi đang dừng. */
  async tuaDung(ten: string, giay: number, tuGiay: number): Promise<{ rvfc: boolean; mediaTime: number | null }> {
    const k = khungTen.get(ten);
    if (!k || !(k.khung instanceof HTMLVideoElement)) throw new Error(`không có thẻ video ${ten}`);
    return tuaDungThe(k.khung, giay, tuGiay);
  },
  /**
   * Vẽ một CẢNH (`canhCuaCa`) với nền `tenNen` và khung B-roll `tenBroll[i]` theo thứ tự B-roll của cảnh. Trả RGB24
   * ghép Normal + số tầng hoà trộn (`> 0` ⇒ người lái phải CHỤP MÀN, `b64` khi ấy không phải đường app).
   */
  veCanh(canh: CanhXemThu, tenNen: string, tenBroll: string[], epTangMau = false): { b64: string; soTang: number; coMau: boolean; loiBroll: number } {
    if (!san) throw new Error('chưa moSan');
    const nen = khungTen.get(tenNen);
    if (!nen) throw new Error(`không có khung nền ${tenNen}`);
    const ve: CanhVe = {
      now: canh.now,
      thongSo: canh.thongSo,
      clipMatNa: canh.clipMatNa,
      broll: canh.broll.map((b, i) => {
        const k = khungTen.get(tenBroll[i] ?? '');
        if (!k) throw new Error(`không có khung B-roll ${tenBroll[i]}`);
        return { ov: b.ov, khung: k.khung, w: k.w, h: k.h };
      }),
    };
    const r = san.ve(ve, nen.khung, nen.h, cubes, epTangMau);
    return { b64: base64Tu(san.docRgb()), soTang: r.soTang, coMau: r.coMau, loiBroll: san.loiBroll };
  },
  hopSan(): { x: number; y: number; w: number; h: number } {
    if (!san) throw new Error('chưa moSan');
    return san.hopTrenTrang();
  },
};
Object.assign(KHOP, KHOP_R10);

declare global {
  interface Window {
    KHOP?: typeof KHOP & typeof KHOP_R10;
  }
}
window.KHOP = KHOP as typeof KHOP & typeof KHOP_R10;
