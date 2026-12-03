import { alphaMatNaLop, rasterAlphaMatNaLop } from '../core/matNaLop';
import { matNaCuaClip, type MatNa } from '../core/matNa';
import { coMoc } from '../core/duongCong';
/**
 * Captions, rasterised by the browser instead of by FFmpeg.
 *
 * `drawtext` is an *optional* FFmpeg filter — it exists only in builds configured with libfreetype,
 * and the binary this studio runs is not one of them. Measured on the machine, not assumed:
 * `ffmpeg -filters` (8.1.2, Homebrew) lists `overlay`, `amix`, `volume` and `afade`, and does not
 * list `drawtext`. Handing a drawtext chain to that build fails the whole clip with "No such
 * filter", so a cosmetic caption would cost a real cut.
 *
 * Drawing the caption here and compositing the result with `overlay` fixes three things at once:
 *
 *   • It works on every FFmpeg build, because `overlay` is not optional.
 *   • Vietnamese diacritics come out correct. The browser already has the fonts and already shapes
 *     the glyphs, while drawtext needs an explicit `fontfile=` pointing at a face that actually
 *     carries ế and ữ — and the one certain to is a macOS Supplemental font a trimmed install can
 *     be missing, in which case the clip fails rather than the caption.
 *   • Nothing has to be escaped. A filtergraph unescapes an option value *twice*, so a product name
 *     containing `:` or `'` needed four backslashes to survive, and getting the count wrong aborted
 *     the render instead of degrading the caption. A file path carries none of that risk.
 *
 * The pixels are drawn to match `VideoPlayer`'s preview — same 600-weight sans-serif, same dark
 * pill behind the text — so what the operator positioned is what lands in the file. drawtext could
 * not draw the pill at all, so the two never agreed before.
 *
 * Functions only, deliberately: a module that also exported a component would make Vite Fast
 * Refresh full-reload the page on every edit, taking the in-memory cut list with it.
 */

import type { RenderedTextAddIn } from '../engine/ffmpegArgs';
import type { TextAddIn } from '../engine/types';
import {
  CAPTION_LINE_HEIGHT_RATIO,
  CAPTION_PAD_X_RATIO,
  CAPTION_PAD_Y_RATIO,
  REFERENCE_FRAME_HEIGHT,
  captionFontCss,
  captionInkBleed,
  captionLines,
  boTriChuCua,
  captionStyleOf,
  rotatedSize,
  rotationOf,
  scaledStrokeWidth,
} from '../components/overlayStage';
import { paintCaption } from '../components/captionPaint';
// Ghi chú «không nung được» lên thẳng hộp Xuất video ⇒ dịch tại chỗ (05/09 đêm, rà C-11).
import { getLang, translate } from '../../lib/i18n';
import type { CaptionCanvasContext } from '../components/captionPaint';
import type { CaptionAlign, CaptionFontFamily } from '../types';

/**
 * `VideoPlayer` draws its caption pill with 14 px of horizontal and 6 px of vertical padding at the
 * 24 px default size. Kept as ratios rather than pixels so a 4K burn-in gets a pill in proportion
 * to its text instead of a hairline of padding round enormous glyphs.
 */
// FC-06 (22/08): ba tỉ lệ + luật tách dòng sống ở overlayStage.ts để preview và file ra cùng một
// hình học; ở đây chỉ đặt tên lại cho mã bên dưới không đổi.
const PAD_X_RATIO = CAPTION_PAD_X_RATIO;
const PAD_Y_RATIO = CAPTION_PAD_Y_RATIO;
const LINE_HEIGHT_RATIO = CAPTION_LINE_HEIGHT_RATIO;

// FC-11 (22/08): màu/độ mờ pill, bật/tắt pill và họ chữ đi theo từng caption — cùng
// `captionStyleOf`/`pillFillCss`/`captionFontCss` mà VideoPlayer vẽ preview. Hằng PILL_FILL
// `rgba(15, 23, 42, 0.75)` cũ giờ là DEFAULT_PILL_COLOR/OPACITY của overlayStage.

/**
 * A caption bigger than this in either direction is refused rather than allocated.
 *
 * A canvas the browser cannot back returns a blank bitmap instead of throwing, which would burn an
 * invisible overlay into 31 clips and look like the feature simply does not work.
 */
const MAX_EDGE_PX = 4096;

/** What to draw. Sizes are in preview units; `scale` converts them to output pixels. */
export interface CaptionSpec {
  matNa?: MatNa;
  text: string;
  /** As authored against the 720-line preview frame. */
  fontSize: number;
  /** `#rrggbb`, or any CSS colour the canvas accepts. */
  color: string;
  /** 0–1. Baked into the PNG, so the filter graph needs no opacity pass of its own. */
  opacity: number;
  /** Preview units → output pixels. From `captionPixelScale`. */
  scale?: number;
  /** FC-11 — vắng = pill slate-900 75%, sans (hành vi lịch sử). */
  pill?: boolean;
  pillColor?: string;
  pillOpacity?: number;
  fontFamily?: CaptionFontFamily;
  /**
   * FC-11 lát 3 + FC-12 xoay — vắng = không viền, không bóng, canh giữa, không xoay.
   *
   * `strokeWidth` khai theo khung chuẩn 720 y như `fontSize`, nên `scale` nhân cho cả hai: viền
   * dày 4px trên preview thì trên bản 4K cũng dày đúng bấy nhiêu phần khung.
   */
  strokeWidth?: number;
  strokeColor?: string;
  shadow?: boolean;
  align?: CaptionAlign;
  /** Độ, thuận chiều kim đồng hồ. PNG được vẽ SẴN nghiêng — xem `renderCaptionPng`. */
  rotationDeg?: number;
  /** HỘP CHỮ (HM-FC-19) — px@720 + tự co; vắng ⇒ đúng đường vẽ cũ, PNG trùng byte. */
  hopRong?: number;
  tuCo?: 1 | 2 | 3;
}

/**
 * Preview units → output pixels.
 *
 * The preview draws against a 720-line reference, so a caption rasterised there would come out a
 * third too small burned into a 1080p master and less than half the size on 4K. The old drawtext
 * path multiplied `fontsize` by this same figure; rasterising at the final size instead means the
 * glyphs are drawn crisp rather than a small bitmap being scaled up by the filter graph.
 *
 * Khung chuẩn ấy là `REFERENCE_FRAME_HEIGHT` của `overlayStage` — CHÍNH cái stage đặt ra hợp đồng
 * «fontSize là px trên khung 720 dòng». File này từng khai lại một hằng `PREVIEW_REFERENCE_HEIGHT
 * = 720` của riêng mình dù đã import sáu ký hiệu khác từ đúng module ấy (nối lại 26/08): hai bản
 * chép của một con số là hai chỗ để đổi khung chuẩn xong preview và file ra vẽ chữ hai cỡ.
 */
function captionPixelScale(frameHeight?: number | null): number {
  if (!frameHeight || !Number.isFinite(frameHeight) || frameHeight <= 0) return 1;
  return frameHeight / REFERENCE_FRAME_HEIGHT;
}

/**
 * Draws one caption onto a transparent canvas and returns the PNG bytes.
 *
 * Throws rather than returning an empty buffer: an empty PNG is a file FFmpeg opens happily and
 * composites as nothing, which is the silent-failure shape this pipeline keeps paying for.
 */
export async function renderCaptionPng(spec: CaptionSpec): Promise<Uint8Array> {
  let lines = splitLines(spec.text);
  if (lines.length === 0) throw new Error('Caption is empty, so there is nothing to rasterise.');

  // Metrics read before the webview has settled its font list come back wrong, and the PNG is sized
  // from them — so a caption would be clipped at its right edge for the first render of a session.
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    await document.fonts.ready.catch(() => undefined);
  }

  /* HỘP CHỮ (HM-FC-19): chỗ ngắt dòng + cỡ đã co đến từ CÙNG `boTriChuCua` mà khung xem gọi — quyết
     trên khung 720, ở đây chỉ nhân tỉ lệ. Cỡ KHÔNG làm tròn về px nguyên như nhánh cũ: làm tròn lên
     nửa px ở cỡ đã co là chữ rộng hơn hộp một chút mà khung xem không có. Không hộp ⇒ `null` ⇒ mọi
     dòng dưới đây y như trước (PNG trùng byte — gate `check:cut:chuhop` khối IDENTITY). */
  const boTri = boTriChuCua(spec, spec.text, spec.fontSize);
  if (boTri) lines = boTri.dong;
  /** Bề rộng vùng chữ / cỡ chữ — hộp co giãn CÙNG nhịp chữ trong vòng co-về-trần bên dưới. */
  const tiLeRongHop = boTri ? boTri.rongNoiDung / boTri.co : null;

  const style = captionStyleOf(spec);
  const scale = spec.scale ?? 1;
  const rotationDeg = rotationOf(spec);
  let fontSize = boTri ? Math.max(1, boTri.co * scale) : Math.max(1, Math.round(spec.fontSize * scale));
  let font = captionFontCss(fontSize, style.fontFamily);
  /* Font nội dung NHÚNG (`FONT_SCRIPT_NHUNG`) chỉ nạp khi có người hỏi — `fonts.ready` ở trên không đợi một mặt
     chưa ai dùng, và canvas vẽ trước lúc nạp xong là vẽ bằng font rơi (PNG sai mặt chữ, sai cỡ). */
  if (typeof document !== 'undefined' && document.fonts?.load) await document.fonts.load(font).catch(() => undefined);
  // Viền + bóng là mực NGOÀI thân chữ; đệm phải nới thêm bấy nhiêu hoặc PNG cắt cụt mất nét
  // ngoài cùng (xem `captionInkBleed`). Không viền, không bóng ⇒ bleed 0 ⇒ đúng hai số cũ.
  let strokeWidthPx = scaledStrokeWidth(style.strokeWidth, scale);
  let bleed = captionInkBleed(fontSize, strokeWidthPx, style.shadow);
  /* Hộp chữ: đệm KHÔNG làm tròn từng bên, chỉ làm tròn TỔNG (`doKhoi`) — cỡ đã co là số lẻ, và
     «ceil(chữ) + 2·round(đệm)» cộng dồn tới 2 px so với khung chọn (đo 24/09: 1,5 px ở 3/10 tên
     khách, gate khối J). Không hộp ⇒ đúng phép làm tròn cũ (PNG trùng byte). */
  const lamTronDem = (v: number) => (boTri ? v : Math.round(v));
  let padX = lamTronDem(fontSize * PAD_X_RATIO + bleed);
  let padY = lamTronDem(fontSize * PAD_Y_RATIO + bleed);

  const canvas = createCanvas(1, 1);
  let ctx = context2d(canvas);
  ctx.font = font;

  const doKhoi = () => {
    const textWidth =
      tiLeRongHop !== null ? tiLeRongHop * fontSize : Math.max(...lines.map((line) => ctx.measureText(line).width));
    const blockHeight = fontSize + (lines.length - 1) * fontSize * LINE_HEIGHT_RATIO;
    if (boTri) return { width: Math.ceil(textWidth + padX * 2), height: Math.ceil(blockHeight + padY * 2) };
    return {
      width: Math.ceil(textWidth) + padX * 2,
      height: Math.ceil(blockHeight) + padY * 2,
    };
  };
  let { width, height } = doKhoi();
  /* KHUNG ẢNH THẬT SỰ PHẢI CẤP = hộp chữ ĐÃ XOAY (FC-12 xoay). `rotatedSize` là đúng công thức
     `rotw()/roth()` của bộ lọc rotate FFmpeg, và nó nở ĐỐI XỨNG quanh tâm — nhờ thế tâm PNG vẫn
     là tâm caption và `centreExpr` bên ffmpegArgs không phải biết gì về góc xoay. Trần 4096 đo
     trên kích thước này, không trên hộp chưa xoay: caption 4000px nghiêng 45° mới là cái làm
     trình duyệt trả về bitmap trắng. */
  let vung = rotatedSize(width, height, rotationDeg);
  /* CHỮ TO HƠN KHUNG THÌ CO VỀ VỪA KHUNG, KHÔNG NÉM (21/08). Từ khi tay nắm trên stage cho kéo cỡ
     chữ tới 200 px@720, một caption dài trên nguồn 4K (scale 3×) có thể rasterise quá 4096 px —
     ném ở đây là clip ấy báo lỗi thay vì có chữ, mà người dựng chỉ thấy «render hỏng». Chữ rộng
     hơn khung thì đằng nào cũng không hiện trọn, nên co đều về vừa trần là hành vi đúng hơn lỗi.
     Kích thước tuyến tính theo fontSize, co một lượt là đủ; vòng while chỉ đỡ sai số làm tròn. */
  let lanCo = 0;
  while ((vung.w > MAX_EDGE_PX || vung.h > MAX_EDGE_PX) && lanCo < 4 && fontSize > 1) {
    const heSo = Math.min(MAX_EDGE_PX / vung.w, MAX_EDGE_PX / vung.h) * 0.98;
    fontSize = Math.max(1, Math.floor(fontSize * heSo));
    font = captionFontCss(fontSize, style.fontFamily);
    // Viền co CÙNG nhịp với chữ, không thì caption bị co lại sẽ mọc một cái viền dày bất thường.
    strokeWidthPx *= heSo;
    bleed = captionInkBleed(fontSize, strokeWidthPx, style.shadow);
    padX = lamTronDem(fontSize * PAD_X_RATIO + bleed);
    padY = lamTronDem(fontSize * PAD_Y_RATIO + bleed);
    ctx.font = font;
    ({ width, height } = doKhoi());
    vung = rotatedSize(width, height, rotationDeg);
    lanCo += 1;
  }
  if (vung.w > MAX_EDGE_PX || vung.h > MAX_EDGE_PX) {
    throw new Error(`Caption rasterises to ${Math.ceil(vung.w)}×${Math.ceil(vung.h)}px, which is larger than a frame.`);
  }

  const canvasW = Math.max(1, Math.ceil(vung.w));
  const canvasH = Math.max(1, Math.ceil(vung.h));
  canvas.width = canvasW;
  canvas.height = canvasH;
  // Resizing a canvas resets its 2D state, so everything set above has to be set again.
  ctx = context2d(canvas);
  ctx.font = font;

  // The canvas starts fully transparent; only the pill and the glyphs are ever painted, which is
  // what gives `overlay` an alpha channel to composite against.
  ctx.globalAlpha = clamp01(spec.opacity);

  /* XOAY Ở ĐÂY, KHÔNG Ở FFMPEG (chữ). PNG này được vẽ tại ĐÚNG độ phân giải file ra, nên đưa nó
     qua bộ lọc `rotate` là bắt những nét chữ vừa vẽ sắc phải nội suy thêm một lần nữa — mờ đúng
     cái mà cả đường rasterise-trong-trình-duyệt sinh ra để tránh. Xoay ngay lúc vẽ thì glyph
     được raster THẲNG vào lưới pixel nghiêng, sắc như chữ không xoay, và ffmpegArgs không phải
     thêm một mắt xích nào cho caption (argv của clip chỉ có chữ không đổi một byte).
     Ảnh overlay đi đường khác — xem `overlayRotateFilter` bên ffmpegArgs.ts và lý do ở đó. */
  if (rotationDeg !== 0) {
    ctx.translate(canvasW / 2, canvasH / 2);
    ctx.rotate((rotationDeg * Math.PI) / 180);
    ctx.translate(-width / 2, -height / 2);
  }

  const mask = matNaCuaClip(spec.matNa);
  let paintCtx = ctx;
  const local = mask ? createCanvas(width, height) : null;
  if (local) { paintCtx = context2d(local); paintCtx.font = font; }
  paintCaption(paintCtx as unknown as CaptionCanvasContext, {
    lines,
    fontSizePx: fontSize,
    strokeWidthPx,
    style,
    box: { x: 0, y: 0, w: width, h: height },
    padY,
    ...(tiLeRongHop !== null ? { beRongNoiDung: width - padX * 2 } : {}),
  });

  if (local && mask) {
    const pixels = paintCtx.getImageData(0, 0, width, height);
    if (mask.hinh === 'tuDo') {
      const alpha = rasterAlphaMatNaLop(mask, width, height);
      for (let k = 0; k < alpha.length; k++) {
        const i = k * 4 + 3;
        pixels.data[i] = Math.round((pixels.data[i] * alpha[k]) / 255);
      }
    } else {
      for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
        const i = (y * width + x) * 4 + 3;
        pixels.data[i] *= alphaMatNaLop(mask, x / width, y / height);
      }
    }
    paintCtx.putImageData(pixels, 0, 0);
    ctx.drawImage(local, 0, 0);
  }

  return toPngBytes(canvas);
}

/**
 * Hands the PNG to the Rust side, which writes it to a temp file and returns the path.
 *
 * FFmpeg opens paths. A `blob:` or `data:` URL is not one, and neither is anything else the browser
 * can produce on its own — which is the same wall the overlay-image picker hit before `pick_media`
 * existed.
 */
export async function stageCaptionPng(bytes: Uint8Array): Promise<string> {
  const { invoke } = await import(/* @vite-ignore */ '@tauri-apps/api/core');
  // Tauri JSON-encodes command arguments, and `JSON.stringify(new Uint8Array([1]))` is `{"0":1}` —
  // an object, which serde will not read back as a `Vec<u8>`. A plain array is what survives.
  return invoke<string>('stage_caption_png', { bytes: Array.from(bytes) });
}

/**
 * Deletes this session's staged caption PNGs. Call once a batch has finished.
 *
 * Returns how many files were removed. Cheap to call when nothing was ever staged — the command
 * reports zero rather than failing on a directory that was never created.
 */
export async function clearStagedCaptions(): Promise<number> {
  const { invoke } = await import(/* @vite-ignore */ '@tauri-apps/api/core');
  return invoke<number>('clear_staged_captions');
}

export interface RasterisedCaptions {
  /** Ready to hand to `buildCutArgs` as `addIns.text`. */
  captions: RenderedTextAddIn[];
  /** Captions that will NOT reach the file, each with the reason, in plain English. */
  notes: string[];
}

/**
 * Rasterises and stages every caption on one clip.
 *
 * A caption that cannot be drawn is dropped with a reason rather than taking the clip down with it:
 * losing a real cut to a cosmetic overlay is the trade this pipeline has already refused once. The
 * reasons come back so the queue can show them on the row, instead of the operator discovering a
 * folder of clips with no captions on them.
 */
export async function rasteriseCaptions(
  items: readonly TextAddIn[] | null | undefined,
  frameHeight?: number | null,
): Promise<RasterisedCaptions> {
  const captions: RenderedTextAddIn[] = [];
  const notes: string[] = [];
  if (!items?.length) return { captions, notes };

  const scale = captionPixelScale(frameHeight);

  for (const item of items) {
    if (splitLines(item.text).length === 0) continue; // Unfinished, not failed.

    try {
      const bytes = await renderCaptionPng({
        text: item.text,
        fontSize: item.fontSize,
        color: item.color,
        opacity: item.opacity,
        scale,
        pill: item.pill,
        pillColor: item.pillColor,
        pillOpacity: item.pillOpacity,
        fontFamily: item.fontFamily,
        // FC-11 lát 3 + FC-12 xoay: viền/bóng/canh lề/góc xoay đi thẳng vào PNG — argv không biết
        // tới chúng, nên clip nào không dùng vẫn cho ra đúng dãy tham số cũ.
        strokeWidth: item.strokeWidth,
        strokeColor: item.strokeColor,
        shadow: item.shadow,
        align: item.align,
        rotationDeg: item.rotationDeg,
        matNa: item.matNa,
        hopRong: item.hopRong,
        tuCo: item.tuCo,
      });
      /* CỠ ĐỘNG (HM-FC-33): `planAddIns` cần khổ tấm PNG để dựng hộp `pad` cố định. Đọc từ CHÍNH
         byte sắp ghi ra đĩa (IHDR), không từ số học hộp chữ ở trên — file là thứ ffmpeg mở. Chỉ
         ghi khi kênh cỡ có mốc: caption khác giữ nguyên hình dạng `RenderedTextAddIn` cũ. */
      const kho = coMoc(item.duongCong?.co) ? khoAnhPng(bytes) : null;
      captions.push({ ...item, pngPath: await stageCaptionPng(bytes), ...(kho ? { pngKho: kho } : {}) });
    } catch (error) {
      notes.push(translate(getLang(), 'Caption "{text}" is not burned in: {reason}', { text: shorten(item.text), reason: describe(error) }));
    }
  }

  return { captions, notes };
}

/**
 * KHỔ của một PNG, đọc từ khối IHDR — `null` khi byte không phải PNG.
 *
 * Tám byte chữ ký, rồi khối đầu tiên BẮT BUỘC là IHDR (độ dài 4 byte · tên 4 byte · rộng · cao,
 * số nguyên không dấu big-endian — PNG spec §11.2.2). Không giải mã gì: 24 byte là đủ.
 */
export function khoAnhPng(bytes: Uint8Array): { w: number; h: number } | null {
  const CHU_KY = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (bytes.length < 24 || CHU_KY.some((b, i) => bytes[i] !== b)) return null;
  if (String.fromCharCode(bytes[12], bytes[13], bytes[14], bytes[15]) !== 'IHDR') return null;
  const u32 = (o: number) => ((bytes[o] << 24) >>> 0) + (bytes[o + 1] << 16) + (bytes[o + 2] << 8) + bytes[o + 3];
  const w = u32(16);
  const h = u32(20);
  return w > 0 && h > 0 ? { w, h } : null;
}

// ─────────────────────────────────────────────────────────────────────────────

type AnyCanvas = OffscreenCanvas | HTMLCanvasElement;

function createCanvas(width: number, height: number): AnyCanvas {
  if (typeof OffscreenCanvas === 'function') return new OffscreenCanvas(width, height);
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    return canvas;
  }
  throw new Error('This build has no canvas, so captions cannot be rendered.');
}

type AnyContext2d = OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D;

function context2d(canvas: AnyCanvas): AnyContext2d {
  const ctx = canvas.getContext('2d') as AnyContext2d | null;
  if (!ctx) throw new Error('The browser refused a 2D canvas context.');
  return ctx;
}

async function toPngBytes(canvas: AnyCanvas): Promise<Uint8Array> {
  const blob =
    'convertToBlob' in canvas
      ? await canvas.convertToBlob({ type: 'image/png' })
      : await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));

  if (!blob) throw new Error('The canvas produced no PNG.');
  return new Uint8Array(await blob.arrayBuffer());
}

/** Blank lines are dropped; a caption that is only whitespace yields none at all. */
function splitLines(text: string): string[] {
  return captionLines(text);
}

function clamp01(value: number): number {
  return Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 1;
}

function shorten(value: string, max = 24): string {
  const clean = (value ?? '').replace(/\s+/g, ' ').trim();
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

function describe(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === 'string') return error;
  return 'the caption could not be rendered';
}
