/**
 * DỌN SÂN CHO MẶT NẠ TỰ DO (HM-FC-24) — vẽ «tấm che» ra PNG và hạ xuống sân caption.
 *
 * `rasterCheTuDo` (core/matNaTuDo.ts) là phép DUY NHẤT của hình học; khung xem vẽ nó lên canvas phủ
 * video, còn ở đây nó thành PNG cho `chuoiMatNaTuDo` (`engine/chuoiMatNa.ts`). Vẽ ở KHỔ NGUỒN của clip (probe) để mép
 * sắc đúng như khung xem thấy khi phóng to; khổ lệch (xoay, probe vắng) thì `scale=rw:rh` trong chuỗi
 * lọc kéo tấm về đúng khung thật — hình không méo vì toạ độ đã chuẩn hoá, chỉ dải mép dãn theo trục.
 *
 * KHÔNG LỆNH RUST MỚI, KHÔNG SÂN MỚI: mượn `stage_caption_png` (ghi byte PNG, trả đường) và người dọn
 * của nó (`clear_staged_captions` cuối lô) — một tấm che là một PNG như caption, sống đúng một lô.
 * Đường chỉ đi vào argv sau `-i`, không vào filtergraph, nên không vướng bẫy escape của `lut3d=file=`.
 */
import type { MatNa } from '../core/matNa';
import type { ProbeResult } from '../core/types';
import { rasterCheTuDo, rasterMatNaTuDo } from '../core/matNaTuDo';
import { stageCaptionPng } from './textRender';

/** Trần cạnh dài của tấm che: 4K vẽ đủ (≈ 0,3 s), lớn hơn thì co — `scale=rw:rh` phóng lại. */
export const CANH_TRAN_CHE = 4096;

/** Khổ vẽ tấm che cho một clip: khổ nguồn (co về trần), hay 1920×1080 khi probe không nói. */
export function khoTamChe(probe: ProbeResult | null | undefined): { w: number; h: number } {
  const w = probe?.video?.width;
  const h = probe?.video?.height;
  if (!w || !h || !Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) return { w: 1920, h: 1080 };
  const co = Math.min(1, CANH_TRAN_CHE / Math.max(w, h));
  return { w: Math.max(1, Math.round(w * co)), h: Math.max(1, Math.round(h * co)) };
}

/** Tấm xám 0..255 → byte PNG (RGBA xám, alpha 255) qua canvas của webview. */
async function pngTuMangXam(che: Uint8ClampedArray, w: number, h: number): Promise<Uint8Array> {
  const canvas: OffscreenCanvas | HTMLCanvasElement =
    typeof OffscreenCanvas === 'function' ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h });
  const ctx = canvas.getContext('2d') as OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D | null;
  if (!ctx) throw new Error('The browser refused a 2D canvas context.');
  const anh = ctx.createImageData(w, h);
  for (let i = 0, j = 0; i < che.length; i++, j += 4) {
    anh.data[j] = anh.data[j + 1] = anh.data[j + 2] = che[i];
    anh.data[j + 3] = 255;
  }
  ctx.putImageData(anh, 0, 0);
  const blob =
    'convertToBlob' in canvas
      ? await canvas.convertToBlob({ type: 'image/png' })
      : await new Promise<Blob | null>((resolve) => (canvas as HTMLCanvasElement).toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('The canvas produced no PNG.');
  return new Uint8Array(await blob.arrayBuffer());
}

/** Tấm che (255 = che đen, 0 = giữ hình — cho mặt nạ clip chính) → byte PNG. */
export async function pngTamChe(m: MatNa, w: number, h: number): Promise<Uint8Array> {
  return pngTuMangXam(rasterCheTuDo(m, w, h), w, h);
}

/** Tấm alpha (255 = giữ lớp, 0 = bỏ — cho mặt nạ tự do của lớp điều chỉnh & overlay) → byte PNG. */
async function pngTamAlpha(m: MatNa, w: number, h: number): Promise<Uint8Array> {
  return pngTuMangXam(rasterMatNaTuDo(m, w, h), w, h);
}

/**
 * Vẽ + hạ tấm che của một clip, trả đường PNG. Ném khi không vẽ/không ghi được — người gọi
 * (`stagePlanMatNaTuDo`) biến nó thành một câu trên hàng của clip.
 */
export async function donSanMatNaTuDo(m: MatNa, probe: ProbeResult | null | undefined): Promise<string> {
  const { w, h } = khoTamChe(probe);
  return stageCaptionPng(await pngTamChe(m, w, h));
}

/** Vẽ + hạ tấm alpha (255 = giữ) cho mặt nạ tự do trên lớp điều chỉnh / ảnh / B-roll. */
export async function donSanMatNaLopTuDo(m: MatNa, probe: ProbeResult | null | undefined): Promise<string> {
  const { w, h } = khoTamChe(probe);
  return stageCaptionPng(await pngTamAlpha(m, w, h));
}
