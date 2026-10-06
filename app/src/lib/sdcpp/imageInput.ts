/** N30 image-input preparation. Output is a NEW working-resolution image; source is never overwritten. */
import type { LocalMaskStroke } from '../types';
export type ImageInputMode = 'restyle' | 'masked' | 'expand';
export interface ImageInputPlan { width: number; height: number; x: number; y: number; imageWidth: number; imageHeight: number }
export function planImageInput(width: number, height: number, edge: 512 | 1024, mode: ImageInputMode, expansion = .25): ImageInputPlan {
  if (!(width > 0 && height > 0 && Number.isFinite(width + height))) throw new Error('Invalid input image size');
  const border = mode === 'expand' ? Math.max(.1, Math.min(.5, expansion)) : 0;
  const scale = Math.min(1, edge / (Math.max(width, height) * (1 + border * 2)));
  const iw = Math.max(1, Math.round(width * scale)), ih = Math.max(1, Math.round(height * scale));
  return alignPlan(iw, ih, edge, border);
}
/** Canvas for an image already scaled to `iw × ih`: 64-aligned, min 256, image centred (mirror padding). */
function alignPlan(iw: number, ih: number, edge: 512 | 1024, border = 0): ImageInputPlan {
  const aligned = (n: number) => Math.min(edge, Math.max(256, Math.ceil(n / 64) * 64));
  const w = aligned(iw * (1 + border * 2)), h = aligned(ih * (1 + border * 2));
  return { width: w, height: h, x: Math.floor((w - iw) / 2), y: Math.floor((h - ih) / 2), imageWidth: iw, imageHeight: ih };
}
function mirror(p: number, n: number): number { if (n < 2) return 0; const period = 2 * n - 2; const v = ((p % period) + period) % period; return v < n ? v : period - v; }
export function mirrorPad(source: Uint8ClampedArray, p: ImageInputPlan): Uint8ClampedArray {
  if (source.length !== p.imageWidth * p.imageHeight * 4) throw new Error('Input pixels do not match plan');
  const out = new Uint8ClampedArray(p.width * p.height * 4);
  for (let y = 0; y < p.height; y++) for (let x = 0; x < p.width; x++) {
    const a = (mirror(y - p.y, p.imageHeight) * p.imageWidth + mirror(x - p.x, p.imageWidth)) * 4;
    out.set(source.subarray(a, a + 4), (y * p.width + x) * 4);
  }
  return out;
}
/** Exact identity at mask==0, including alpha. The VAE's outside leakage never enters output. */
export function compositeImageInput(base: Uint8ClampedArray, generated: Uint8ClampedArray, mask: Uint8ClampedArray): Uint8ClampedArray {
  if (base.length !== generated.length || base.length !== mask.length * 4) throw new Error('Composite dimensions differ');
  const out = new Uint8ClampedArray(base);
  for (let i = 0; i < mask.length; i++) if (mask[i]) {
    const a = mask[i] / 255;
    for (let c = 0; c < 4; c++) out[i * 4 + c] = Math.round(base[i * 4 + c] * (1 - a) + generated[i * 4 + c] * a);
  }
  return out;
}
export function imageInputMask(p: ImageInputPlan, mode: ImageInputMode, strokes: readonly LocalMaskStroke[]): Uint8ClampedArray {
  const mask = new Uint8ClampedArray(p.width * p.height);
  if (mode === 'restyle') { mask.fill(255); return mask; }
  if (mode === 'expand') {
    mask.fill(255);
    for (let y = p.y; y < p.y + p.imageHeight; y++) mask.fill(0, y * p.width + p.x, y * p.width + p.x + p.imageWidth);
    return mask;
  }
  // Add and erase are separate unions, matching the existing AI brush contract.
  const add = new Uint8ClampedArray(mask.length), erase = new Uint8ClampedArray(mask.length);
  for (const s of strokes) {
    if (s.enabled === false || s.points.length < 2 || s.points.length % 2 || !Number.isFinite(s.radius) || s.radius <= 0 || !s.points.every(Number.isFinite)) continue;
    const dst = s.erase ? erase : add;
    const r = Math.max(.5, s.radius * Math.max(p.imageWidth, p.imageHeight));
    for (let k = 0; k < s.points.length; k += 2) {
      const ax = p.x + s.points[k] * p.imageWidth, ay = p.y + s.points[k + 1] * p.imageHeight;
      const bx = k + 3 < s.points.length ? p.x + s.points[k + 2] * p.imageWidth : ax;
      const by = k + 3 < s.points.length ? p.y + s.points[k + 3] * p.imageHeight : ay;
      const dx = bx - ax, dy = by - ay, len = dx * dx + dy * dy;
      for (let y = Math.max(p.y, Math.floor(Math.min(ay, by) - r)); y < Math.min(p.y + p.imageHeight, Math.ceil(Math.max(ay, by) + r)); y++)
        for (let x = Math.max(p.x, Math.floor(Math.min(ax, bx) - r)); x < Math.min(p.x + p.imageWidth, Math.ceil(Math.max(ax, bx) + r)); x++) {
          const t = len ? Math.max(0, Math.min(1, ((x + .5 - ax) * dx + (y + .5 - ay) * dy) / len)) : 0;
          const distance = Math.hypot(x + .5 - ax - t * dx, y + .5 - ay - t * dy);
          const a = Math.round(Math.max(0, Math.min(1, r + .5 - distance)) * 255);
          dst[y * p.width + x] = Math.max(dst[y * p.width + x], a);
        }
    }
  }
  for (let i = 0; i < mask.length; i++) mask[i] = Math.round(add[i] * (1 - erase[i] / 255));
  if (!mask.some(x => x > 0)) throw new Error('Paint a region first.');
  return mask;
}
function maskRgba(mask: Uint8ClampedArray): Uint8ClampedArray {
  const rgba = new Uint8ClampedArray(mask.length * 4);
  for (let i = 0; i < mask.length; i++) { rgba[i * 4] = rgba[i * 4 + 1] = rgba[i * 4 + 2] = mask[i]; rgba[i * 4 + 3] = 255; }
  return rgba;
}
function canvas(w: number, h: number) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
async function image(blob: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(blob);
  try { const img = new Image(); img.src = url; await img.decode(); return img; }
  finally { URL.revokeObjectURL(url); }
}
async function png(data: Uint8ClampedArray, w: number, h: number): Promise<Uint8Array> {
  const c = canvas(w, h); c.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(data), w, h), 0, 0);
  const blob = await new Promise<Blob>((ok, no) => c.toBlob(b => b ? ok(b) : no(new Error('PNG encoding failed')), 'image/png'));
  c.width = c.height = 1;
  return new Uint8Array(await blob.arrayBuffer());
}
export async function prepareImageInput(blob: Blob, mode: ImageInputMode, edge: 512 | 1024, strokes: readonly LocalMaskStroke[], expansion: number) {
  const src = await image(blob), p = planImageInput(src.naturalWidth, src.naturalHeight, edge, mode, expansion);
  const c = canvas(p.imageWidth, p.imageHeight), ctx = c.getContext('2d')!;
  ctx.drawImage(src, 0, 0, p.imageWidth, p.imageHeight);
  const base = mirrorPad(ctx.getImageData(0, 0, p.imageWidth, p.imageHeight).data, p);
  c.width = c.height = 1;
  const mask = imageInputMask(p, mode, strokes);
  return { plan: p, input: await png(base, p.width, p.height), mask: mode === 'restyle' ? null : await png(maskRgba(mask), p.width, p.height),
    async composite(generated: Blob): Promise<Uint8Array> {
      const got = await image(generated);
      if (got.naturalWidth !== p.width || got.naturalHeight !== p.height) throw new Error('Generated image dimensions differ');
      const out = canvas(p.width, p.height), cx = out.getContext('2d')!; cx.drawImage(got, 0, 0);
      const bytes = compositeImageInput(base, cx.getImageData(0, 0, p.width, p.height).data, mask);
      out.width = out.height = 1;
      return png(bytes, p.width, p.height);
    },
  };
}

/* ═══ HM-AI-09 · «Thay vùng tô» ở KHỔ GỐC ═══════════════════════════════════════════════════════════
   Engine cắt HỘP quanh mặt nạ ở khổ gốc và thu về ≤ edge (`POST /ai/hop`); app chỉ đệm + vẽ mặt nạ ở
   khổ làm việc bằng ĐÚNG `imageInputMask` của đường cũ; engine ghép về khổ gốc (`POST /ai/ghep`,
   `engine/retouch/ai_ghep.py`). Webview không bao giờ cầm pixel khổ gốc (bẫy C-26). */

/** Hộp engine đã cắt, px khổ gốc của khung đầy đủ (`X-Retouch-Meta` của `/ai/hop`). */
export interface HopVung {
  frameWidth: number; frameHeight: number;
  x: number; y: number; w: number; h: number;
  /** Khổ ảnh hộp engine gửi về (≤ edge). App đặt khung làm việc theo ĐÚNG hai số này. */
  imageWidth: number; imageHeight: number;
}

/**
 * Params cho khung ĐẦY ĐỦ: bỏ cắt/xoay/lật/phối cảnh để khung cùng hệ toạ độ với nét cọ AI (nét vẽ khi
 * `aiImageFullFrame` bật). Một chỗ cho cả đường cũ (`/preview`) lẫn đường khổ gốc (`/ai/hop`, `/ai/ghep`).
 */
export function paramsKhungDay(params: unknown, fullFrame = true): Record<string, unknown> {
  const p = JSON.parse(JSON.stringify(params ?? {})) as Record<string, unknown>;
  if (fullFrame) p.crop = { ...(p.crop as object | undefined), rect: [0, 0, 1, 1], angle: 0, quarter_turns: 0,
    flip_h: false, flip_v: false, perspective_v: 0, perspective_h: 0, eye_alignment: false, subject_locate: false };
  return p;
}

/** Nét cọ (chuẩn hoá theo khung đầy đủ, bán kính theo cạnh dài khung) → chuẩn hoá theo HỘP. */
export function strokesInBox(strokes: readonly LocalMaskStroke[], hop: HopVung): LocalMaskStroke[] {
  const W = hop.frameWidth, H = hop.frameHeight, k = Math.max(W, H) / Math.max(hop.w, hop.h);
  return strokes.map(s => ({ ...s, radius: s.radius * k,
    points: s.points.map((v, i) => (i % 2 ? (v * H - hop.y) / hop.h : (v * W - hop.x) / hop.w)) }));
}

/** Kế hoạch khung làm việc cho ảnh hộp engine trả về — ném nếu ảnh không đúng khổ engine khai. */
export function planBoxInput(hop: HopVung, edge: 512 | 1024, gotWidth: number, gotHeight: number): ImageInputPlan {
  if (gotWidth !== hop.imageWidth || gotHeight !== hop.imageHeight || gotWidth > edge || gotHeight > edge || gotWidth < 1 || gotHeight < 1)
    throw new Error('Box image does not match the engine plan');
  return alignPlan(gotWidth, gotHeight, edge);
}

export async function prepareBoxInput(blob: Blob, edge: 512 | 1024, strokes: readonly LocalMaskStroke[], hop: HopVung) {
  const src = await image(blob), p = planBoxInput(hop, edge, src.naturalWidth, src.naturalHeight);
  const c = canvas(p.imageWidth, p.imageHeight), ctx = c.getContext('2d')!;
  ctx.drawImage(src, 0, 0);
  const base = mirrorPad(ctx.getImageData(0, 0, p.imageWidth, p.imageHeight).data, p);
  c.width = c.height = 1;
  const mask = imageInputMask(p, 'masked', strokesInBox(strokes, hop));
  return { plan: p, input: await png(base, p.width, p.height), mask: await png(maskRgba(mask), p.width, p.height) };
}
