/**
 * BỘ VẼ CỦA LƯỢT NHẬP PSD (HM-RT-36) — phần cần CANVAS THẬT của `BoVePsd` (`lib/psd/psdSangDesign.ts`).
 *
 *   · `anh`   RGBA thẳng → PNG → `blob:` (cùng dạng src của mọi ảnh chèn trong phiên; lưu file dự án thì
 *             `projectFile.embedAssets` nhúng thành data: như mọi lớp ảnh khác).
 *   · `matNa` kênh phủ → PNG ĐEN có alpha = kênh → `data:` (nền raster của mặt nạ HM-RT-29 phải là data: — nó
 *             đi thẳng vào doc/file dự án, `embedAssets` không nhúng hộ).
 *   · `duong` đường vector Photoshop (bản ghi `vmsk`, đã quy ra px khung ở `docPsd`) → Path2D (bézier bậc ba,
 *             tô «nonzero» như `PSDVector.raster` của Compositor) → độ phủ 0..255 trong hộp.
 *
 * Mã hoá PNG dùng `OffscreenCanvas.convertToBlob` khi có (không chặn luồng vẽ), rơi về `<canvas>.toBlob`.
 */
import type { HopPsd, MatNaVector } from '../../lib/psd/docPsd';
import type { BoVePsd } from '../../lib/psd/psdSangDesign';
import { getLang, translate } from '../../lib/i18n';

type Ctx2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

/** Câu lỗi theo ngôn ngữ giao diện lúc ném — rơi vào ô `{loi}` của câu «không nhập được» (`nhapPsd.cauLoiPsd`).
 *  Khoá tiếng Anh, bản VI ở `i18n.retouch.ts` (khối HM-RT-36). */
const tr = (text: string, vars?: Record<string, string | number>): string => translate(getLang(), text, vars);

function taoCanvas(w: number, h: number): { ctx: Ctx2D; png: () => Promise<Blob> } {
  if (typeof OffscreenCanvas !== 'undefined') {
    const oc = new OffscreenCanvas(w, h);
    const ctx = oc.getContext('2d');
    if (ctx) return { ctx, png: () => oc.convertToBlob({ type: 'image/png' }) };
  }
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error(tr('Could not open a {w}×{h} canvas to build a PSD layer.', { w, h }));
  return {
    ctx,
    png: () =>
      new Promise<Blob>((ok, hong) => c.toBlob((b) => (b ? ok(b) : hong(new Error(tr('PNG encoding failed.')))), 'image/png')),
  };
}

function blobSangData(b: Blob): Promise<string> {
  return new Promise((ok, hong) => {
    const r = new FileReader();
    r.onload = () => ok(r.result as string);
    r.onerror = () => hong(r.error ?? new Error('FileReader'));
    r.readAsDataURL(b);
  });
}

async function maHoaAnh(rgba: Uint8ClampedArray, w: number, h: number): Promise<string> {
  const { ctx, png } = taoCanvas(w, h);
  ctx.putImageData(new ImageData(rgba as Uint8ClampedArray<ArrayBuffer>, w, h), 0, 0);
  return URL.createObjectURL(await png());
}

async function maHoaMatNa(phu: Uint8Array, w: number, h: number): Promise<string> {
  const n = w * h;
  const rgba = new Uint8ClampedArray(n * 4);
  for (let i = 0; i < n; i++) rgba[4 * i + 3] = phu[i];
  const { ctx, png } = taoCanvas(w, h);
  ctx.putImageData(new ImageData(rgba, w, h), 0, 0);
  return blobSangData(await png());
}

/** Đường vector → Path2D trong hệ khung PSD. Đường mở cũng tô như đường kín (Photoshop tô cả hai). */
export function path2dCua(v: MatNaVector): Path2D {
  const p = new Path2D();
  for (const d of v.duong) {
    const nut = d.nut;
    if (nut.length === 0) continue;
    p.moveTo(nut[0].neo.x, nut[0].neo.y);
    for (let i = 1; i <= nut.length; i++) {
      if (i === nut.length && !d.kin && nut.length > 1) break;
      const a = nut[i - 1];
      const b = nut[i % nut.length];
      p.bezierCurveTo(a.ra.x, a.ra.y, b.vao.x, b.vao.y, b.neo.x, b.neo.y);
    }
    p.closePath();
  }
  return p;
}

function veDuong(v: MatNaVector, hop: HopPsd): Uint8Array {
  const c = document.createElement('canvas');
  c.width = hop.w;
  c.height = hop.h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error(tr('Could not open a {w}×{h} canvas to build a PSD layer.', { w: hop.w, h: hop.h }));
  ctx.translate(-hop.x, -hop.y);
  ctx.fillStyle = '#000000';
  ctx.fill(path2dCua(v), 'nonzero');
  const d = ctx.getImageData(0, 0, hop.w, hop.h).data;
  const out = new Uint8Array(hop.w * hop.h);
  for (let i = 0; i < out.length; i++) out[i] = d[4 * i + 3];
  return out;
}

/** Bộ vẽ thật — canvas của WebView. */
export const BO_VE_PSD: BoVePsd = { anh: maHoaAnh, matNa: maHoaMatNa, duong: veDuong };
