/**
 * HÌNH HỌC OVERLAY TRÊN STAGE — hàm THUẦN, không React, không canvas (Mũi M3, 21/08).
 *
 * VÌ SAO TÁCH RA: bản cũ tính hit-rect ở TRONG vòng vẽ canvas (`measureText` thật) và nhét vào
 * một ref; hit-test của cú nhấn, con trỏ 'move' và double-click mỗi nơi tự chép lại một vòng for.
 * Hậu quả đã đo trên máy Đại ca: chữ mặc định 24px@720 trên stage ~250px cao vẽ ra ~8px, không có
 * khung chọn, không có tay nắm — người dựng KHÔNG CÓ CÁCH đổi kích thước chữ/ảnh trực tiếp, và
 * không thấy gì để mà nháy đúp. Muốn vẽ khung chọn + tay nắm bằng DOM (để gate jsdom bấm được,
 * vì jsdom không có 2D context) thì hình học phải sống ở một chỗ không phụ thuộc canvas: đây.
 *
 * HỢP ĐỒNG MODEL GIỮ NGUYÊN (export đang sửa ở mũi M2, KHÔNG đổi semantics):
 *   - `fontSize`      = px trên KHUNG CHUẨN 720 DÒNG (textRender scale theo chiều cao file ra).
 *   - `heightPercent` = chiều cao ảnh tính theo % chiều cao khung; trần bề ngang theo ĐỜI LUẬT
 *                       của lớp (35 % khung ở đời 1, 400 % ở đời 2 — xem `core/coKhungHinh.ts`).
 *   - `positionX/Y`   = tâm overlay, % của khung hình (không phải của stage).
 */
import type { CaptionAlign, CaptionFontFamily, OverlayItem } from '../types';
import { giaTriKenh } from '../core/duongCong';
import { CO_MAC_DINH_PHAN_TRAM, coPhuKhung, kichThuocKhungHinh, laCoDong, laDoi2, tranCoCua } from '../core/coKhungHinh';
import { CO_CHU_DU_PHONG, coChuDinh, heSoCoChu } from '../core/coChu';
import { HOP_RONG_MIN, boTriTrongHop, hopRongCua, tuCoCua } from '../core/chuHop';
import type { BoTriHop } from '../core/chuHop';
import { FONT_SCRIPT_NHUNG, doRongChu, phienThuocChu } from './thuocChu';
// Placeholder «Nhập chữ» cho lớp chữ chưa gõ (`chuStageCua`, C-04) — cùng từ điển với ô Nội dung.
import { getLang, translate } from '../../lib/i18n';

/** Khung tham chiếu mà `fontSize` được khai — cùng số 720 của textRender/ffmpegArgs. */
export const REFERENCE_FRAME_HEIGHT = 720;

/**
 * CỠ CHỮ MẶC ĐỊNH KHI TẠO: 40px@720 ≈ 5,6% chiều cao khung — đủ thấy để bấm vào. Số 24 cũ
 * (3,3%) là «hạt bụi» trên stage laptop. Overlay CŨ đã ghi 24 vẫn giữ 24 (đây là giá trị lúc
 * tạo, không phải fallback); fallback khi `fontSize` undefined vẫn là 24 ở cả preview lẫn export
 * để hai đầu không lệch nhau.
 */
export const DEFAULT_TEXT_FONT_SIZE = 40;
/** Fallback lịch sử khi overlay chữ không mang fontSize — KHÔNG đổi, export cũng dùng 24. Một chủ
    ở `core/coChu.ts` (HM-FC-33): exporter đọc cùng hằng qua `coChuTinh`, không chép số 24 thứ hai. */
export const FALLBACK_TEXT_FONT_SIZE = CO_CHU_DU_PHONG;
/** Sàn/trần cỡ chữ (px@720) cho cả slider lẫn tay nắm — 200px@720 ≈ 28% khung, đủ cho tít lớn. */
export const FONT_SIZE_MIN = 12;
export const FONT_SIZE_MAX = 200;

/** Cỡ ảnh mặc định lịch sử — MỘT chủ ở `core/coKhungHinh.ts`, preview và exporter cùng đọc. */
export const DEFAULT_IMAGE_HEIGHT_PERCENT = CO_MAC_DINH_PHAN_TRAM;
export const IMAGE_HEIGHT_MIN = 5;
/** Trần SLIDER của lớp ĐỜI 1 (logo) — thang cũ, giữ nguyên để dự án cũ không đổi cảm giác núm. */
export const IMAGE_HEIGHT_MAX = 60;

/** Thang slider mặc định của đời 2 khi chưa biết tỉ lệ file, và sàn thang khi đã biết (4× khung). */
export const THANG_DOI_2 = 400;

/**
 * Trần slider/tay nắm theo đời luật của lớp: đời 1 là thang 60 lịch sử; đời 2 cỡ ĐỘNG là trần cao
 * của hộp `pad` (400 %); đời 2 cỡ TĨNH là trần cao kỹ thuật (2 000 %) — trần HIỆU DỤNG thật do
 * `imageHeightCeiling` tính từ tỉ lệ file.
 */
export function tranSliderCo(ov: { luatCo?: number } | null | undefined, coDong = false): number {
  return laDoi2(ov) ? tranCoCua(ov, coDong).cao : IMAGE_HEIGHT_MAX;
}

/**
 * HÌNH HỌC CAPTION — MỘT NGUỒN SỰ THẬT cho preview (VideoPlayer/overlayBox) và exporter
 * (services/textRender.ts) — FC-06, 22/08.
 *
 * Bản cũ: exporter tách caption theo \n, xếp dòng với LINE_HEIGHT 1,35 và đệm theo TỈ LỆ cỡ chữ
 * (14/24, 6/24); còn preview `fillText(ov.text)` MỘT dòng (canvas 2D đổi mọi \n thành khoảng
 * trắng) với đệm hằng 14/6 px stage. Caption «Cô dâu⏎Chú rể» trên stage là một dòng dài nằm gọn,
 * file ra là hai dòng, dòng dưới tràn mép — người dựng chỉ biết sau khi render. Từ nay cả hai đầu
 * đọc ba hàm dưới đây.
 */
export const CAPTION_LINE_HEIGHT_RATIO = 1.35;
export const CAPTION_PAD_X_RATIO = 14 / 24;
export const CAPTION_PAD_Y_RATIO = 6 / 24;
export const CAPTION_CORNER_RATIO = 6 / 24;

/** Các dòng của caption — bỏ dòng trống, cùng luật `splitLines` của textRender. */
export function captionLines(text: string | undefined | null): string[] {
  return (text ?? '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== '');
}

/**
 * Đệm pill theo cỡ chữ (px cùng đơn vị với `fontSizePx`).
 *
 * FC-11 lát 3 (22/08): thêm `bleed` — số px mà MỰC tràn ra ngoài thân chữ vì viền và bóng
 * (xem `captionInkBleed`). Phải cộng vào đệm chứ không kệ nó: PNG caption được cắt ĐÚNG bằng
 * hộp này, nên nửa viền ngoài và cả vệt bóng sẽ bị xén cụt ở mép ảnh — ở preview thì không (canvas
 * là cả khung hình), thành ra preview đẹp mà file ra sứt viền. Vắng `bleed` (mặc định 0) trả về
 * đúng hai số của hôm nay, nên caption không viền/không bóng giữ nguyên từng pixel.
 */
export function captionPad(fontSizePx: number, bleed = 0): { padX: number; padY: number } {
  const extra = Math.max(0, bleed);
  return {
    padX: fontSizePx * CAPTION_PAD_X_RATIO + extra,
    padY: fontSizePx * CAPTION_PAD_Y_RATIO + extra,
  };
}

/** Chiều cao khối chữ nhiều dòng (chưa tính đệm): dòng đầu 1 em, mỗi dòng thêm 1,35 em. */
export function captionBlockHeight(fontSizePx: number, lineCount: number): number {
  return fontSizePx + Math.max(0, lineCount - 1) * fontSizePx * CAPTION_LINE_HEIGHT_RATIO;
}

/*
 * KIỂU CHỮ CAPTION (FC-11, 22/08) — một nguồn sự thật cho preview và rasteriser.
 *
 * Font: theo luật §G2 không đóng .ttf vào app — dùng font HỆ THỐNG qua generic family, kê vài
 * tên macOS phổ biến phía trước để canvas/WKWebView và canvas rasterise chọn CÙNG một mặt chữ
 * (cả hai cùng chạy trong một webview, cùng bảng font máy, nên preview = file ra). Script dùng
 * weight 400: các mặt chữ viết tay (Snell Roundhand, Apple Chancery) không có bản 600, để 600
 * là trình duyệt tự «bôi đậm» giả, nét lem.
 */
/** Họ «script» CỦA MÁY — lối lùi sau font nhúng (phụ đề libass cũng đọc font nhúng từ lane FA 26/09). */
export const STACK_SCRIPT_MAY = '"Snell Roundhand", "Apple Chancery", "Brush Script MT", "Segoe Script", cursive';
/** Họ «script» của chữ lên hình mở bằng font NHÚNG `FONT_SCRIPT_NHUNG` (TAY-A24, xem `thuocChu.ts`). */
export const CAPTION_FONT_STACKS: Record<CaptionFontFamily, string> = {
  sans: '-apple-system, "Helvetica Neue", Helvetica, Arial, sans-serif',
  serif: 'Georgia, "Times New Roman", Times, serif',
  script: `"${FONT_SCRIPT_NHUNG}", ${STACK_SCRIPT_MAY}`,
};
export const CAPTION_FONT_FAMILIES: readonly CaptionFontFamily[] = ['sans', 'serif', 'script'];
export const DEFAULT_CAPTION_FONT: CaptionFontFamily = 'sans';
export const DEFAULT_TEXT_COLOR = '#ffffff';
/** Slate-900 — cùng màu `rgba(15, 23, 42, 0.75)` preview và textRender từng đóng cứng. */
export const DEFAULT_PILL_COLOR = '#0f172a';
export const DEFAULT_PILL_OPACITY = 0.75;

/**
 * Ô màu nhanh của Inspector (FC-11). Chữ: trắng/đen/vàng/hồng/xanh — bộ mà clip cưới/beauty hay
 * dùng; pill: tối/trắng/đỏ/xanh navy. Mỗi ô là một hex, không phải token UI — đây là màu LÊN
 * HÌNH, không phải màu giao diện, nên không đi qua index.css.
 */
export const CAPTION_TEXT_PRESETS: readonly string[] = ['#ffffff', '#111111', '#fde047', '#fb7185', '#7dd3fc', '#bef264'];
export const CAPTION_PILL_PRESETS: readonly string[] = ['#0f172a', '#ffffff', '#be123c', '#1d4ed8', '#047857'];

/*
 * VIỀN · BÓNG · CANH LỀ (FC-11 lát 3, 22/08) — ba thứ studio ảnh cưới hỏi ngay khi TẮT pill.
 *
 * Bỏ pill đi thì chữ trắng nằm trên váy trắng, chữ đen nằm trên tóc: không đọc được. Nghề dựng
 * clip cưới xử lý đúng hai cách — kẻ VIỀN quanh chữ (stroke) hoặc thả một vệt BÓNG mềm phía sau
 * (drop shadow). Cả hai đây đều là mực nằm NGOÀI thân chữ, nên `captionInkBleed` phải nới hộp ra
 * bấy nhiêu, không thì PNG cắt cụt (xem `captionPad`).
 */
/** Bề dày viền, px trên KHUNG CHUẨN 720 — cùng đơn vị `fontSize`, nên xuất 4K viền cũng dày theo. */
export const STROKE_WIDTH_MIN = 0;
export const STROKE_WIDTH_MAX = 12;
export const DEFAULT_STROKE_COLOR = '#000000';
/** Đen / trắng / slate-900 / đỏ — bộ viền hay đi kèm bốn màu chữ đầu của `CAPTION_TEXT_PRESETS`. */
export const CAPTION_STROKE_PRESETS: readonly string[] = ['#000000', '#ffffff', '#0f172a', '#be123c'];

/**
 * BÓNG là một CÔNG TẮC, không phải bốn ô nhập (lệch xuống bao nhiêu, nhoè bao nhiêu, màu gì, mờ
 * bao nhiêu). Lý do là luật «preview = export»: mỗi tham số thêm là một chỗ nữa để hai đầu lệch
 * nhau, mà bù lại người dựng gần như luôn muốn cùng một thứ — một vệt đen mềm đủ tách chữ khỏi
 * nền. Ba tỉ lệ dưới đây tính theo CỠ CHỮ nên bóng của tít 200px và của caption 24px cân nhau.
 */
export const CAPTION_SHADOW_OFFSET_RATIO = 0.06;
export const CAPTION_SHADOW_BLUR_RATIO = 0.16;
export const CAPTION_SHADOW_COLOR = 'rgba(0, 0, 0, 0.55)';

/** Canh lề caption NHIỀU DÒNG. Vắng = 'center' — đúng hành vi mọi caption đã dựng tới hôm nay. */
export const CAPTION_ALIGNS: readonly CaptionAlign[] = ['left', 'center', 'right'];
export const DEFAULT_CAPTION_ALIGN: CaptionAlign = 'center';

export interface CaptionStyle {
  color: string;
  pill: boolean;
  pillColor: string;
  pillOpacity: number;
  fontFamily: CaptionFontFamily;
  /** px@720 — 0 = không viền (đúng hành vi lịch sử). */
  strokeWidth: number;
  strokeColor: string;
  shadow: boolean;
  align: CaptionAlign;
}

/** Kiểu chữ HIỆU DỤNG của một caption — điền mặc định lịch sử cho mọi trường vắng. */
export function captionStyleOf(
  ov: Pick<
    OverlayItem,
    'color' | 'pill' | 'pillColor' | 'pillOpacity' | 'fontFamily' | 'strokeWidth' | 'strokeColor' | 'shadow' | 'align'
  >,
): CaptionStyle {
  return {
    color: ov.color || DEFAULT_TEXT_COLOR,
    pill: ov.pill !== false,
    pillColor: ov.pillColor || DEFAULT_PILL_COLOR,
    pillOpacity: clampNumber(Number.isFinite(ov.pillOpacity ?? NaN) ? (ov.pillOpacity as number) : DEFAULT_PILL_OPACITY, 0, 1),
    fontFamily: ov.fontFamily && ov.fontFamily in CAPTION_FONT_STACKS ? ov.fontFamily : DEFAULT_CAPTION_FONT,
    strokeWidth: clampNumber(
      Number.isFinite(ov.strokeWidth ?? NaN) ? (ov.strokeWidth as number) : STROKE_WIDTH_MIN,
      STROKE_WIDTH_MIN,
      STROKE_WIDTH_MAX,
    ),
    strokeColor: ov.strokeColor || DEFAULT_STROKE_COLOR,
    shadow: ov.shadow === true,
    align: ov.align && CAPTION_ALIGNS.includes(ov.align) ? ov.align : DEFAULT_CAPTION_ALIGN,
  };
}

/**
 * MỰC TRÀN RA NGOÀI THÂN CHỮ, px — nửa bề dày viền (canvas `strokeText` kẻ ĐỀU hai bên đường
 * viền glyph) cộng tầm với của bóng (lệch + nhoè). Cùng một số ở preview và ở PNG, nên hộp hai
 * bên bằng nhau. Không viền, không bóng ⇒ 0 ⇒ mọi phép tính phía dưới y như trước FC-11 lát 3.
 */
export function captionInkBleed(fontSizePx: number, strokeWidthPx: number, shadow: boolean): number {
  const stroke = strokeWidthPx > 0 ? strokeWidthPx / 2 : 0;
  const glow = shadow
    ? fontSizePx * (CAPTION_SHADOW_OFFSET_RATIO + CAPTION_SHADOW_BLUR_RATIO)
    : 0;
  return stroke + glow;
}

/**
 * Bề dày viền trên khung ĐANG VẼ, từ px@720 của model — cùng phép nhân mà `stageFontSize` và
 * `captionPixelScale` (textRender) dùng cho cỡ chữ, nên viền không bao giờ đi lệch nhịp với chữ.
 */
export function scaledStrokeWidth(strokeWidthAt720: number, scale: number): number {
  return Math.max(0, strokeWidthAt720) * (scale > 0 ? scale : 0);
}

/**
 * Lệch NGANG của một dòng so với tâm khối chữ, cho canvas đang để `textAlign = 'center'`.
 *
 * Canh lề chỉ có nghĩa với caption NHIỀU DÒNG: hộp rộng bằng dòng dài nhất, nên dòng ngắn hơn
 * được đẩy về trái/phải bằng nửa phần chênh. Một dòng, hay 'center', ⇒ 0 ⇒ cùng một cú `fillText`
 * ở đúng chỗ cũ.
 */
export function captionLineOffsetX(align: CaptionAlign, lineWidth: number, contentWidth: number): number {
  const slack = Math.max(0, contentWidth - lineWidth);
  if (align === 'left') return -slack / 2;
  if (align === 'right') return slack / 2;
  return 0;
}

/**
 * Chuỗi `ctx.font` cho một cỡ chữ (px) và họ chữ — cùng một chuỗi ở preview lẫn PNG.
 *
 * `tuyChon` (04/09, kiểu phụ đề): caption overlay giữ nguyên weight lịch sử (600, script
 * 400); phụ đề truyền `weight` THẬT vì libass `Bold 0` vẽ nét thường (400) — preview 600 là đậm
 * hơn băng ra. `italic` ⇒ `italic` trước weight (thứ tự shorthand CSS); `stack` thay cả họ chữ
 * khi phụ đề chọn font theo `fontId` (chuỗi CSS có fallback của catalog).
 */
export function captionFontCss(
  fontSizePx: number,
  family: CaptionFontFamily = DEFAULT_CAPTION_FONT,
  tuyChon?: { weight?: number; italic?: boolean; stack?: string },
): string {
  const weight = tuyChon?.weight ?? (family === 'script' ? 400 : 600);
  const stack = tuyChon?.stack || CAPTION_FONT_STACKS[family] || CAPTION_FONT_STACKS.sans;
  return `${tuyChon?.italic ? 'italic ' : ''}${weight} ${fontSizePx}px ${stack}`;
}

/** `#rgb`/`#rrggbb` → [r,g,b]; chuỗi lạ ⇒ null (người gọi rơi về mặc định). */
export function hexToRgb(hex: string): [number, number, number] | null {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const h = m[1].length === 3 ? m[1].split('').map((c) => c + c).join('') : m[1];
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

/** Màu tô pill dạng `rgba(r, g, b, a)` — canvas không nhận `#rrggbb` kèm độ mờ riêng. */
export function pillFillCss(pillColor: string, pillOpacity: number): string {
  const rgb = hexToRgb(pillColor) ?? hexToRgb(DEFAULT_PILL_COLOR)!;
  return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${clampNumber(pillOpacity, 0, 1)})`;
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface OverlayBox {
  id: string;
  type: OverlayItem['type'];
  x: number;
  y: number;
  w: number;
  h: number;
  /**
   * Góc xoay của overlay, ĐỘ, thuận chiều kim đồng hồ (FC-12 xoay, 22/08).
   *
   * `x/y/w/h` vẫn là hộp CHƯA XOAY quanh tâm — mọi phép co giãn, đo chữ, cắt PNG đều sống trong
   * hệ toạ độ ấy. Chỉ ba chỗ phải biết tới góc: vẽ (xoay ctx quanh tâm), khung chọn DOM (CSS
   * `transform: rotate`), và hit-test (xoay NGƯỢC con trỏ về hệ của overlay). Giữ hộp ở dạng
   * chưa xoay là lý do preview và exporter tiếp tục dùng chung một công thức duy nhất.
   */
  rotationDeg: number;
}

export type CornerHandle = 'nw' | 'ne' | 'sw' | 'se';
export const CORNER_HANDLES: readonly CornerHandle[] = ['nw', 'ne', 'sw', 'se'];
/** Tay nắm MÉP (FC-12): kéo một mép thì mép đối diện đứng yên. */
export type EdgeHandle = 'n' | 'e' | 's' | 'w';
export const EDGE_HANDLES: readonly EdgeHandle[] = ['n', 'e', 's', 'w'];
export type ResizeHandle = CornerHandle | EdgeHandle;

export function clampNumber(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

// ─────────────────────────────────────────────────────────────────────────────
// XOAY OVERLAY (FC-12 xoay, 22/08) — hàm thuần, dùng chung preview · tay nắm · rasteriser
// ─────────────────────────────────────────────────────────────────────────────

/** Miền góc: một vòng đối xứng quanh 0. -180 và 180 là cùng một góc, `normaliseRotation` đưa về -180. */
export const ROTATION_MIN = -180;
export const ROTATION_MAX = 180;
/** Nấc khi giữ Shift lúc kéo tay nắm xoay — 15° là nấc của Figma/Premiere, đủ để bắt 30/45/90. */
export const ROTATION_SNAP_DEG = 15;
export const DEFAULT_ROTATION_DEG = 0;

/**
 * Góc về miền [-180, 180). Kéo tay nắm nhiều vòng vẫn ra một con số người đọc được, và hai
 * overlay xoay «cùng một góc» luôn cho CÙNG một số ⇒ digest add-in không đổi vô cớ.
 */
export function normaliseRotation(deg: number): number {
  if (!Number.isFinite(deg)) return DEFAULT_ROTATION_DEG;
  const wrapped = ((deg + 180) % 360 + 360) % 360 - 180;
  // -0 và 0 phải là MỘT chuỗi khi JSON.stringify vào digest, không thì clip stale oan.
  return wrapped === 0 ? 0 : wrapped;
}

/** Góc HIỆU DỤNG của một overlay — vắng trường ⇒ 0 ⇒ mọi phép xoay bên dưới là phép đồng nhất. */
export function rotationOf(ov: Pick<OverlayItem, 'rotationDeg'>): number {
  return normaliseRotation(ov.rotationDeg ?? DEFAULT_ROTATION_DEG);
}

/** Làm tròn về nấc `step` độ (Shift lúc kéo). */
export function snapRotation(deg: number, step: number = ROTATION_SNAP_DEG): number {
  if (!(step > 0)) return normaliseRotation(deg);
  return normaliseRotation(Math.round(deg / step) * step);
}

/** Góc (độ) của vector tâm→điểm, 0° = sang phải, dương = thuận chiều kim đồng hồ (y hướng xuống). */
export function angleDeg(cx: number, cy: number, x: number, y: number): number {
  return (Math.atan2(y - cy, x - cx) * 180) / Math.PI;
}

/** Xoay một điểm quanh tâm `deg` độ thuận chiều kim đồng hồ. `deg = 0` trả về ĐÚNG điểm cũ. */
export function rotatePoint(
  x: number,
  y: number,
  cx: number,
  cy: number,
  deg: number,
): { x: number; y: number } {
  if (deg === 0) return { x, y };
  const rad = (deg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const dx = x - cx;
  const dy = y - cy;
  return { x: cx + dx * cos - dy * sin, y: cy + dx * sin + dy * cos };
}

/**
 * Hộp BAO của một hình chữ nhật w×h sau khi xoay quanh tâm — đúng công thức `rotw()/roth()` của
 * bộ lọc `rotate` FFmpeg, nên PNG caption (xoay trong trình duyệt) và ảnh overlay (xoay bằng
 * FFmpeg) nở ra bằng nhau và tâm vẫn là tâm. Đó là điều kiện để `centreExpr` khỏi phải biết gì
 * về góc xoay.
 */
export function rotatedSize(w: number, h: number, deg: number): { w: number; h: number } {
  if (deg === 0) return { w, h };
  const rad = (deg * Math.PI) / 180;
  const cos = Math.abs(Math.cos(rad));
  const sin = Math.abs(Math.sin(rad));
  return { w: w * cos + h * sin, h: w * sin + h * cos };
}

/**
 * Bề rộng chữ ƯỚC LƯỢNG khi chưa có `measureText` (jsdom, hoặc khung chưa vẽ lần nào):
 * ~0,58em/ký tự cho sans-serif 600. Vòng vẽ thật sẽ thay bằng số đo đúng ngay khung kế.
 */
export function estimateTextWidth(text: string, fontSizePx: number): number {
  // Nhiều dòng: bề rộng là của dòng DÀI NHẤT (FC-06).
  const longest = captionLines(text).reduce((m, line) => Math.max(m, line.length), 0);
  return Math.max(1, longest) * fontSizePx * 0.58;
}

/**
 * Chữ mà STAGE đo và vẽ cho một lớp chữ: nội dung thật, hoặc placeholder khi chưa gõ (C-04, 05/09
 * đêm). Lớp chữ mới tạo có `text` rỗng — rỗng là «chưa xong», exporter không nung — nhưng một lớp
 * vô hình trên stage là lớp không bấm/kéo được. MỘT nguồn cho cả `overlayBox` (khung chọn, hit-test)
 * lẫn vòng vẽ của VideoPlayer, để khung chọn ôm đúng chữ mờ đang vẽ. Exporter đọc thẳng `ov.text`.
 */
export function chuStageCua(ov: Pick<OverlayItem, 'text'>): string {
  return ov.text || translate(getLang(), 'Enter text');
}

/**
 * Cỡ chữ trên stage (px) từ cỡ chữ model (px@720).
 *
 * Kênh CỠ có mốc (HM-FC-33) ⇒ đây là cỡ VẼ = ĐỈNH của đường cong, và người vẽ thu theo
 * `heSoCoChu` quanh tâm — cùng phép với tấm PNG của file ra (xem `core/coChu.ts`). Kênh chưa có mốc
 * ⇒ đúng `fontSize` (hoặc 24) như trước.
 */
export function stageFontSize(ov: OverlayItem, frame: Rect): number {
  // Hộp chữ có tự co (HM-FC-19): cỡ VẼ là cỡ đã co — cùng số tấm PNG vẽ. Không hộp ⇒ `null` ⇒ y như cũ.
  const boTri = boTriChuStage(ov);
  return (boTri ? boTri.co : coChuDinh(ov)) * (frame.height / REFERENCE_FRAME_HEIGHT);
}

/* ══ CHỮ TRONG HỘP (HM-FC-19 + HM-AI-19) ════════════════════════════════════════════════════════
 *
 * MỘT cửa bố trí cho khung chọn (`overlayBox`), vòng vẽ khung xem (VideoPlayer) và tấm PNG của file
 * ra (textRender): chỗ ngắt dòng + cỡ đã co được quyết MỘT lần trên khung chuẩn 720, bằng một cây
 * thước chung (`thuocChu.ts`), rồi mỗi đầu nhân tỉ lệ của mình. Thuật toán thuần ở `core/chuHop.ts`.
 *
 * Lớp KHÔNG có `hopRong` ⇒ `null` ⇒ mọi người gọi đi ĐÚNG nhánh cũ, không một phép đo nào chạy thêm —
 * đó là hợp đồng IDENTITY (PNG trùng byte, argv trùng byte, con dấu y nguyên).
 */
const BO_NHO_BO_TRI = new Map<string, BoTriHop>();
const TRAN_BO_NHO_BO_TRI = 256;

/**
 * Bố trí của một lớp chữ trong hộp, hoặc `null` khi lớp không có hộp. `coDinh` là cỡ px@720 ĐỈNH
 * (`coChuDinh` — kênh cỡ động HM-FC-33 thu tấm PNG theo hệ số SAU bố trí, nên bố trí sống ở đỉnh).
 * Nhớ theo (phiên font · họ · cỡ · hộp · tự co · chữ) — vòng vẽ gọi mỗi khung mà không đo lại.
 */
export function boTriChuCua(
  ov: Pick<OverlayItem, 'hopRong' | 'tuCo' | 'fontFamily'>,
  chu: string,
  coDinh: number,
): BoTriHop | null {
  const hop = hopRongCua(ov.hopRong);
  if (hop === null) return null;
  const tuCo = tuCoCua(ov.tuCo);
  const family: CaptionFontFamily = ov.fontFamily && ov.fontFamily in CAPTION_FONT_STACKS ? ov.fontFamily : DEFAULT_CAPTION_FONT;
  const khoa = `${phienThuocChu()}\u0001${family}\u0001${coDinh}\u0001${hop}\u0001${tuCo ?? 0}\u0001${chu}`;
  const nho = BO_NHO_BO_TRI.get(khoa);
  if (nho) return nho;
  const doRong = (chuoi: string, co: number): number =>
    doRongChu(chuoi, captionFontCss(co, family)) ?? estimateTextWidth(chuoi, co);
  const kq = boTriTrongHop(captionLines(chu), coDinh, hop, tuCo, FONT_SIZE_MIN, doRong);
  if (BO_NHO_BO_TRI.size >= TRAN_BO_NHO_BO_TRI) BO_NHO_BO_TRI.clear();
  BO_NHO_BO_TRI.set(khoa, kq);
  return kq;
}

/** Bố trí của lớp như STAGE vẽ nó — chữ thật hoặc placeholder, ở cỡ đỉnh. `null` = không hộp. */
export function boTriChuStage(ov: OverlayItem): BoTriHop | null {
  if (ov.type !== 'text' || hopRongCua(ov.hopRong) === null) return null;
  return boTriChuCua(ov, chuStageCua(ov), coChuDinh(ov));
}

/**
 * KÉO TAY NẮM MÉP TRÁI/PHẢI CỦA CHỮ TRONG HỘP = ĐỔI BỀ RỘNG HỘP (HM-FC-19), không đổi cỡ chữ — khuôn
 * hộp chữ của Canva/Figma. Chỉ khi lớp ĐÃ có hộp: chữ thường giữ nguyên cú kéo mép cũ (phóng chữ).
 *
 * Mép đối diện đứng yên (giữ Shift/Alt ⇒ neo tâm) — lower third canh trái kéo mép phải thì chữ vẫn bám
 * lề trái. Hộp trên stage = vùng chữ + đệm hai bên (+ hệ số cỡ động), nên bề rộng hộp mới trừ lại đúng
 * bấy nhiêu. Con trỏ quy về trục CHƯA XOAY của lớp như `resizeAnchored`.
 */
export function keoBeRongHop(
  box: Pick<OverlayBox, 'x' | 'y' | 'w' | 'h'>,
  frame: Rect,
  handle: 'e' | 'w',
  pointer: { x: number; y: number },
  opts: { padXStage: number; heSoCo?: number; anchorCentre?: boolean; rotationDeg?: number },
): Partial<OverlayItem> | null {
  if (!(frame.width > 0) || !(frame.height > 0)) return null;
  const rot = normaliseRotation(opts.rotationDeg ?? 0);
  const cx0 = box.x + box.w / 2;
  const cy0 = box.y + box.h / 2;
  const p = rotatePoint(pointer.x, pointer.y, cx0, cy0, -rot);
  const k = opts.heSoCo && opts.heSoCo > 0 ? opts.heSoCo : 1;
  const tiLe = frame.height / REFERENCE_FRAME_HEIGHT;
  const neo = opts.anchorCentre === true ? cx0 : handle === 'e' ? box.x : box.x + box.w;
  const beRongHopMoi = opts.anchorCentre === true ? Math.abs(p.x - cx0) * 2 : handle === 'e' ? p.x - neo : neo - p.x;
  const hopMoi = hopRongCua(Math.round((Math.max(0, beRongHopMoi) / k - opts.padXStage * 2) / tiLe)) ?? HOP_RONG_MIN;
  if (opts.anchorCentre === true) return { hopRong: hopMoi };
  const rongMoi = (hopMoi * tiLe + opts.padXStage * 2) * k;
  const cxLocal = handle === 'e' ? neo + rongMoi / 2 : neo - rongMoi / 2;
  const { x: cx, y: cy } = rotatePoint(cxLocal, cy0, cx0, cy0, rot);
  return {
    hopRong: hopMoi,
    positionX: clampNumber(((cx - frame.x) / frame.width) * 100, 0, 100),
    ...(rot !== 0 ? { positionY: clampNumber(((cy - frame.y) / frame.height) * 100, 0, 100) } : {}),
  };
}

/** Bề rộng hộp mặc định khi BẬT hộp cho một lớp đang có: đúng bề rộng dòng dài nhất lúc ấy ⇒ bật lên
    không nhảy hình; kéo mép hay kéo thanh mới thu hẹp. */
export function hopRongKhiBat(ov: OverlayItem): number {
  const family: CaptionFontFamily = ov.fontFamily && ov.fontFamily in CAPTION_FONT_STACKS ? ov.fontFamily : DEFAULT_CAPTION_FONT;
  const co = coChuDinh(ov);
  const rong = captionLines(chuStageCua(ov)).reduce(
    (m, dong) => Math.max(m, doRongChu(dong, captionFontCss(co, family)) ?? estimateTextWidth(dong, co)),
    0,
  );
  return hopRongCua(Math.ceil(rong)) ?? HOP_RONG_MIN;
}


/**
 * Hộp của MỘT overlay trên stage. `textWidth(fontSizePx)` là bề rộng chữ tại cỡ ấy (đo thật
 * hoặc ước lượng); `imageAspect` = naturalWidth/naturalHeight, null khi ảnh chưa nạp (coi là
 * vuông — khung chọn vẫn hiện đúng chỗ để người dựng kéo được, ảnh tới sau sẽ khớp lại).
 */
export function overlayBox(
  ov: OverlayItem,
  frame: Rect,
  textWidth: (fontSizePx: number) => number,
  imageAspect: number | null,
  /**
   * Giây thứ mấy KỂ TỪ ĐẦU LỚP PHỦ (FC-2 mũi B9, 11/09) — chỉ cần khi lớp có đường cong.
   *
   * Vắng = 0, tức hộp của giây đầu tiên. Hộp này là thứ khung chọn, hit-test và tay nắm đọc, nên
   * một lớp đang BAY mà hộp đứng yên là một lớp không bấm trúng được: con trỏ ở chỗ mắt thấy,
   * hộp thì ở chỗ nó xuất phát. Truyền giây vào là cách duy nhất để ba thứ ấy đi cùng hình vẽ.
   */
  tCongSec = 0,
): OverlayBox | null {
  const cx = frame.x + (giaTriKenh(ov.duongCong, 'x', tCongSec, ov.positionX) / 100) * frame.width;
  const cy = frame.y + (giaTriKenh(ov.duongCong, 'y', tCongSec, ov.positionY) / 100) * frame.height;
  const rotationDeg = giaTriKenh(ov.duongCong, 'xoay', tCongSec, rotationOf(ov));
  if (ov.type === 'text') {
    // Hộp chữ (HM-FC-19): dòng + bề rộng vùng chữ từ CÙNG bố trí mà vòng vẽ và PNG dùng; không hộp ⇒ cũ.
    const boTri = boTriChuStage(ov);
    const lines = boTri ? boTri.dong : captionLines(chuStageCua(ov));
    if (lines.length === 0) return null;
    const fs = stageFontSize(ov, frame);
    const tw = boTri ? boTri.rongNoiDung * (frame.height / REFERENCE_FRAME_HEIGHT) : textWidth(fs); // bề rộng dòng DÀI NHẤT tại cỡ fs
    const style = captionStyleOf(ov);
    // Viền + bóng nới hộp ra: cùng số mà rasteriser cắt PNG (xem `captionInkBleed`).
    const bleed = captionInkBleed(
      fs,
      scaledStrokeWidth(style.strokeWidth, frame.height / REFERENCE_FRAME_HEIGHT),
      style.shadow,
    );
    const { padX, padY } = captionPad(fs, bleed);
    const bh = captionBlockHeight(fs, lines.length);
    /* CỠ ĐỘNG (HM-FC-33): hộp ở cỡ VẼ, thu quanh tâm theo đúng hệ số vòng vẽ dùng — khung chọn,
       hit-test và tay nắm đi cùng chữ đang nảy. Hệ số 1 ⇒ nhánh cũ, từng phép tính y nguyên. */
    const k = heSoCoChu(ov, tCongSec);
    if (k !== 1) {
      const w = (tw + padX * 2) * k;
      const h = (bh + padY * 2) * k;
      return { id: ov.id, type: 'text', x: cx - w / 2, y: cy - h / 2, w, h, rotationDeg };
    }
    return {
      id: ov.id,
      type: 'text',
      x: cx - tw / 2 - padX,
      y: cy - bh / 2 - padY,
      w: tw + padX * 2,
      h: bh + padY * 2,
      rotationDeg,
    };
  }
  if (laKhungHinh(ov)) {
    /* CỠ ĐỘNG (FC-2, 11/09 tối): `imageSize` đọc `heightPercent` tĩnh, nên hộp chọn và tay nắm
       phải nhận một bản ĐÃ THAY phần trăm bằng giá trị tại giây này. Phép `min` trần ngang nằm
       sẵn trong `imageSize` — không mọc thêm gì, đúng như phép đo đã chỉ ra. */
    const coTaiGiay = giaTriKenh(ov.duongCong, 'co', tCongSec, ov.heightPercent ?? DEFAULT_IMAGE_HEIGHT_PERCENT);
    const size = imageSize({ ...ov, heightPercent: coTaiGiay }, frame, imageAspect ?? 1);
    return { id: ov.id, type: ov.type, x: cx - size.w / 2, y: cy - size.h / 2, w: size.w, h: size.h, rotationDeg };
  }
  return null;
}

/**
 * HỌ NÀO ĐƯỢC ĐO NHƯ MỘT KHUNG HÌNH — ảnh và B-roll (FC-2 mũi B7, 11/09).
 *
 * Hai họ ấy có ĐÚNG một hình học: tâm ở `positionX/Y`, cao `heightPercent` % khung, giữ tỉ lệ,
 * trần bề ngang theo đời luật. Chữ thì không (cỡ của nó là cỡ CHỮ), lớp hiệu chỉnh thì không có hình học
 * nào cả. Viết ra thành một vị từ có tên thay vì `=== 'image' || === 'video'` rải khắp bốn file
 * là để ngày thêm họ thứ năm chỉ phải sửa một dòng — và để không ai quên một trong bốn chỗ.
 */
export function laKhungHinh(ov: { type: OverlayItem['type'] }): boolean {
  return ov.type === 'image' || ov.type === 'video';
}

/**
 * TRẦN HIỆU DỤNG của `heightPercent` cho một ảnh (FC-07, 22/08): % chiều cao mà tại đó bề ngang
 * ảnh chạm trần ngang của đời luật (35 % khung ở đời 1). Trên trần này `imageSize` (và
 * `overlayScaleFilter` của exporter, cùng luật) KẸP theo bề ngang — slider ghi 60% mà logo 4:1 vẫn
 * 15,6% cao, tay nắm góc kéo ra xa mà hình không đổi một pixel: «chỉnh kích thước ảnh vẫn không
 * ăn». Slider và tay nắm phải kẹp theo số này để mọi nấc trên thang đều nhìn thấy được. Độc lập độ
 * phân giải: chỉ cần tỉ lệ khung (preview và file ra cùng tỉ lệ). Chưa biết tỉ lệ ảnh ⇒ trần chung.
 *
 * `luatCo` vắng = đời 1, y hệt hàm trước 13/09 (gate F3 của `check:cut:stage` canh từng số).
 */
export function imageHeightCeiling(frameAspect: number, imageAspect: number | null, luatCo?: number, coDong = false): number {
  const doi2Tinh = laDoi2({ luatCo }) && !coDong;
  const tranSlider = tranSliderCo({ luatCo }, coDong);
  /* ĐỜI 2 CỠ TĨNH: không trần ngang ⇒ thang = max(400 %, cỡ PHỦ KHUNG) — «Lấp đầy» luôn nằm trên thang
     với mọi tỉ lệ file (soát chéo 13/09: bản đầu kẹp 400 % ngang, B-roll 2,39:1 trong khung dọc hở 113 px). */
  if (doi2Tinh) {
    if (!imageAspect || !(imageAspect > 0) || !(frameAspect > 0)) return THANG_DOI_2;
    const phu = coPhuKhung(frameAspect, imageAspect) ?? THANG_DOI_2;
    return clampNumber(Math.max(THANG_DOI_2, phu), IMAGE_HEIGHT_MIN, tranSlider);
  }
  const tranDoi2Dong = laDoi2({ luatCo }) ? THANG_DOI_2 : tranSlider;
  if (!imageAspect || !(imageAspect > 0) || !(frameAspect > 0)) return tranDoi2Dong;
  const atWidthCap = (tranCoCua({ luatCo }, coDong).ngang * frameAspect) / imageAspect;
  return clampNumber(Math.floor(atWidthCap * 10) / 10, IMAGE_HEIGHT_MIN, tranSlider);
}

/**
 * Cỡ NHÌN THẤY của một lớp đời 1, KHÔNG làm tròn xuống — cho `lenDoi2`: phép lên đời phải giữ đúng
 * từng pixel, còn `imageHeightCeiling` làm tròn xuống 0,1 % để slider không bao giờ vượt hình.
 */
export function coNhinThayDoi1(frameAspect: number, imageAspect: number | null): number {
  const tran = tranCoCua(null);
  if (!imageAspect || !(imageAspect > 0) || !(frameAspect > 0)) return tran.cao;
  return Math.min(tran.cao, (tran.ngang * frameAspect) / imageAspect);
}

/** Kích thước ảnh trên stage: cao `heightPercent`% khung, kẹp theo trần ngang của đời luật. */
export function imageSize(ov: OverlayItem, frame: Rect, aspect: number): { w: number; h: number } {
  return kichThuocKhungHinh(ov.heightPercent ?? DEFAULT_IMAGE_HEIGHT_PERCENT, ov.luatCo, frame.width, frame.height, aspect, laCoDong(ov));
}

/** Overlay có đang hiển thị tại giây `now` không (cùng luật với vòng vẽ). */
export function isOverlayVisibleAt(ov: OverlayItem, now: number): boolean {
  return now >= ov.startTime && now <= ov.startTime + ov.duration;
}

/**
 * Hit-test: duyệt NGƯỢC thứ tự vẽ để lớp trên cùng thắng.
 *
 * Overlay có xoay thì con trỏ được xoay NGƯỢC về hệ toạ độ của chính nó trước khi so với hộp —
 * bấm vào chữ nghiêng 30° phải trúng chữ, không phải trúng cái hộp thẳng đứng bao quanh nó (bấm
 * hụt vào góc trống của hộp bao là cảm giác «app không nhận» mà người dựng không giải thích nổi).
 * Góc 0 ⇒ `rotatePoint` trả về đúng điểm cũ ⇒ phép so y hệt hôm nay.
 */
export function hitTestBoxes(boxes: readonly OverlayBox[], x: number, y: number): OverlayBox | null {
  for (let i = boxes.length - 1; i >= 0; i--) {
    const b = boxes[i];
    const p = rotatePoint(x, y, b.x + b.w / 2, b.y + b.h / 2, -(b.rotationDeg ?? 0));
    if (p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h) return b;
  }
  return null;
}

/** Vị trí mới (%) sau khi kéo thân một đoạn `dx/dy` px stage, kẹp 0–100 như `centreExpr` đọc. */
export function dragPosition(
  start: { positionX: number; positionY: number },
  dx: number,
  dy: number,
  frame: Rect,
): { positionX: number; positionY: number } {
  return {
    positionX: clampNumber(start.positionX + (dx / frame.width) * 100, 0, 100),
    positionY: clampNumber(start.positionY + (dy / frame.height) * 100, 0, 100),
  };
}

/**
 * KÉO TAY NẮM GÓC = co giãn theo TỶ LỆ khoảng cách từ TÂM overlay tới con trỏ. Tâm giữ nguyên
 * (positionX/Y không đổi — kéo góc là đổi CỠ, không phải đổi CHỖ), nên khoảng cách tâm→chuột
 * lúc nắm và lúc này cho thẳng hệ số phóng; không cần biết góc nào đang nắm. Trả về patch đúng
 * trường của từng loại, đã kẹp sàn/trần — cùng sàn/trần mà slider Inspector dùng.
 */
export function resizeByCorner(
  ov: Pick<OverlayItem, 'type' | 'fontSize' | 'heightPercent' | 'luatCo' | 'duongCong'>,
  startDistance: number,
  currentDistance: number,
  /** FC-07: trần hiệu dụng cho ảnh (xem `imageHeightCeiling`) — mặc định trần chung. */
  imageCeiling: number = Number.POSITIVE_INFINITY,
): Partial<OverlayItem> | null {
  if (!(startDistance > 0) || !Number.isFinite(currentDistance)) return null;
  const factor = Math.max(0, currentDistance) / startDistance;
  if (ov.type === 'text') {
    const base = ov.fontSize || FALLBACK_TEXT_FONT_SIZE;
    return { fontSize: Math.round(clampNumber(base * factor, FONT_SIZE_MIN, FONT_SIZE_MAX)) };
  }
  if (laKhungHinh(ov)) {
    // Ảnh (và B-roll) đang bị kẹp bề ngang thì điểm xuất phát là cỡ HIỆU DỤNG, không phải số đã ghi quá trần —
    // kéo nhỏ lại phải ăn ngay, không phải kéo qua cả «đoạn chết» mới thấy ảnh co.
    const ceiling = Math.min(tranSliderCo(ov, laCoDong(ov)), imageCeiling);
    const base = Math.min(ov.heightPercent ?? DEFAULT_IMAGE_HEIGHT_PERCENT, ceiling);
    return {
      heightPercent: Math.round(clampNumber(base * factor, IMAGE_HEIGHT_MIN, ceiling) * 10) / 10,
    };
  }
  return null;
}

export function distance(ax: number, ay: number, bx: number, by: number): number {
  return Math.hypot(bx - ax, by - ay);
}

/**
 * ĐIỂM ĐẶT của một tay nắm trên hộp CHƯA XOAY — góc cho tay nắm góc, trung điểm mép cho tay nắm
 * mép. Đối xứng với `anchorOf` (điểm ĐỐI DIỆN).
 */
export function handlePointOf(box: Pick<OverlayBox, 'x' | 'y' | 'w' | 'h'>, handle: ResizeHandle): { x: number; y: number } {
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;
  const x = handle.includes('e') ? box.x + box.w : handle.includes('w') ? box.x : cx;
  const y = handle.includes('s') ? box.y + box.h : handle.includes('n') ? box.y : cy;
  return { x, y };
}

/** Điểm đặt tay nắm ĐÃ XOAY về toạ độ stage — chỗ thật sự phải vẽ cái nút cho người bấm. */
export function stageHandlePoint(box: Pick<OverlayBox, 'x' | 'y' | 'w' | 'h' | 'rotationDeg'>, handle: ResizeHandle): { x: number; y: number } {
  const p = handlePointOf(box, handle);
  return rotatePoint(p.x, p.y, box.x + box.w / 2, box.y + box.h / 2, box.rotationDeg ?? 0);
}

/* ══ HÌNH DẠNG CỦA LỚP ĐIỀU KHIỂN (FC-06, 06/09) — §Q9 «khung chọn & tay cầm dùng chung» ══════
 *
 * Bốn số dưới đây là BẢN SAO CÓ TÊN của bộ số mà `components/design/tayCam.ts` đã dùng cho canvas
 * Design (`CO_TAY_NAM = 12`, thanh mép 24×4, tay xoay −30 px). Chép GIÁ TRỊ chứ không import: file
 * kia nói tiếng Fabric (`Control`, `cornerSize`) và nạp cả thư viện; đây là DOM thuần và phải
 * hỏi được từ node. Đổi một bên thì đổi cả hai — §Q9 là chỗ ghi luật, và `check:cut:stage` đọc
 * đúng bốn hằng này.
 */
/** Đường kính tay nắm góc/xoay, px — `size-3` của bản DOM cũ, `cornerSize` của bản Fabric. */
export const CO_TAY_NAM = 12;
/** Chiều dài thanh tay nắm MÉP, px — cùng 24 của `veThanhMep`. */
export const DAI_THANH_MEP = 24;
/** Bề dày thanh tay nắm MÉP, px — cùng 4 của `veThanhMep`. */
export const DAY_THANH_MEP = 4;
/** Bề dày VÙNG BẮT CHUỘT của tay nắm mép, px — thanh 4 px thì không ai trỏ trúng (Fabric: 8). */
export const DAY_BAT_MEP = 10;

/**
 * Khoảng hở giữa mép khung và tâm tay nắm XOAY, px stage.
 *
 * 30 (§Q9, `offsetY: -30` của Fabric) chứ không 26 như bản 21/08: hai bộ tay cầm của cùng một app
 * cách khung hai khoảng khác nhau là hai app. 26 vốn chỉ là «đủ để không đè lên tay nắm n».
 */
export const ROTATE_HANDLE_GAP = 30;

/**
 * Điểm đặt tay nắm XOAY: phía TRÊN mép trên của khung chọn, đi theo góc xoay hiện tại (nút phải
 * nằm ở «đỉnh đầu» của overlay, không phải ở đỉnh màn hình — quay chữ 90° mà nút vẫn nằm trên
 * cùng thì không còn ai hiểu nó xoay quanh cái gì).
 */
export function rotateHandlePoint(
  box: Pick<OverlayBox, 'x' | 'y' | 'w' | 'h' | 'rotationDeg'>,
  gap: number = ROTATE_HANDLE_GAP,
  /** Đặt nút phía DƯỚI khung thay vì phía trên — xem `rotateHandleBelow`. */
  below = false,
): { x: number; y: number } {
  const cx = box.x + box.w / 2;
  const y = below ? box.y + box.h + gap : box.y - gap;
  return rotatePoint(cx, y, cx, box.y + box.h / 2, box.rotationDeg ?? 0);
}

/**
 * Nút xoay phải LẬT XUỐNG DƯỚI khi chỗ của nó phía trên đã ra ngoài stage.
 *
 * Caption đặt sát mép trên khung (tít mở đầu — việc hằng ngày của clip cưới) có hộp chọn chạm
 * đỉnh stage, và một cái nút nằm cao hơn hộp 26px thì nằm ngoài vùng nhìn: người dựng thấy chữ,
 * thấy khung, mà không thấy cách xoay. Lật xuống dưới là chỗ duy nhất còn trống, và vẫn là «trục
 * dọc của overlay» nên cử chỉ không đổi nghĩa.
 */
export function rotateHandleBelow(
  box: Pick<OverlayBox, 'x' | 'y' | 'w' | 'h' | 'rotationDeg'>,
  gap: number = ROTATE_HANDLE_GAP,
): boolean {
  return rotateHandlePoint(box, gap, false).y < gap / 4;
}

/**
 * GÓC MỚI sau một quãng kéo tay nắm xoay: góc lúc nắm cộng phần con trỏ đã quét quanh tâm.
 * Cộng DỒN từ góc lúc nắm chứ không lấy thẳng góc con trỏ, để nút không «nhảy» về dưới ngón tay
 * ngay khi vừa chạm. `snap` (giữ Shift) làm tròn về nấc 15°.
 */
export function rotationFromDrag(
  centre: { x: number; y: number },
  pointer: { x: number; y: number },
  startPointerDeg: number,
  startRotationDeg: number,
  snap: boolean,
): number {
  const delta = angleDeg(centre.x, centre.y, pointer.x, pointer.y) - startPointerDeg;
  const next = startRotationDeg + delta;
  return snap ? snapRotation(next) : normaliseRotation(Math.round(next));
}

/**
 * ĐIỂM NEO của một tay nắm (FC-12, 22/08): điểm trên hộp ĐỐI DIỆN với tay nắm — góc đối diện
 * cho tay nắm góc, trung điểm mép đối diện cho tay nắm mép. Kéo tay nắm thì điểm này đứng yên.
 */
export function anchorOf(box: Pick<OverlayBox, 'x' | 'y' | 'w' | 'h'>, handle: ResizeHandle): { x: number; y: number } {
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;
  const x = handle.includes('e') ? box.x : handle.includes('w') ? box.x + box.w : cx;
  const y = handle.includes('s') ? box.y : handle.includes('n') ? box.y + box.h : cy;
  return { x, y };
}

/**
 * HỆ SỐ PHÓNG từ vị trí con trỏ so với điểm neo (FC-12). Tay nắm mép chỉ đọc MỘT chiều (kéo
 * mép phải = bề rộng mới / bề rộng cũ); tay nắm góc đọc cả hai và lấy chiều LỚN hơn — overlay
 * luôn giữ tỉ lệ (chữ và ảnh chỉ có một con số cỡ), nên con trỏ trượt chéo không thể «bóp méo»,
 * chỉ chọn chiều nào đang được kéo xa hơn, như Figma/Premiere. Chế độ neo TÂM (Shift): khoảng
 * cách tâm→chuột so với lúc nắm, như bản cũ (`resizeByCorner`).
 */
export function resizeFactorFrom(
  box: Pick<OverlayBox, 'x' | 'y' | 'w' | 'h'>,
  handle: ResizeHandle,
  pointer: { x: number; y: number },
  anchorCentre: boolean,
  startDistance: number,
): number {
  if (anchorCentre) {
    if (!(startDistance > 0)) return 1;
    return Math.max(0, distance(box.x + box.w / 2, box.y + box.h / 2, pointer.x, pointer.y) / startDistance);
  }
  const a = anchorOf(box, handle);
  const fx = box.w > 0 ? (handle.includes('e') ? pointer.x - a.x : handle.includes('w') ? a.x - pointer.x : null) : null;
  const fy = box.h > 0 ? (handle.includes('s') ? pointer.y - a.y : handle.includes('n') ? a.y - pointer.y : null) : null;
  const rx = fx === null ? null : Math.max(0, fx) / box.w;
  const ry = fy === null ? null : Math.max(0, fy) / box.h;
  if (rx !== null && ry !== null) return Math.max(rx, ry);
  return rx ?? ry ?? 1;
}

/**
 * KÉO TAY NẮM, NEO MÉP/GÓC ĐỐI DIỆN (FC-12, 22/08). Bản cũ (`resizeByCorner`) luôn co giãn
 * quanh TÂM: phóng chữ bằng góc dưới-phải thì chữ nở đều hai phía, lấn vào mép khung, phải kéo
 * thân chỉnh lại. Từ nay mặc định góc/mép ĐỐI DIỆN đứng yên (kỳ vọng Premiere/CapCut), tức
 * cỡ VÀ vị trí cùng đổi trong một cú kéo; giữ Shift thì neo tâm như cũ (positionX/Y không đổi).
 *
 * Tỉ lệ của overlay luôn giữ — chữ chỉ có `fontSize`, ảnh chỉ có `heightPercent` — nên không
 * có chế độ «bóp méo»; hệ số phóng xem `resizeFactorFrom`. Vị trí mới tính từ hệ số HIỆU DỤNG
 * (sau khi cỡ đã kẹp sàn/trần và làm tròn) để điểm neo đứng yên thật, không trôi khi kẹp.
 */
export function resizeAnchored(
  ov: Pick<OverlayItem, 'type' | 'fontSize' | 'heightPercent' | 'luatCo' | 'duongCong' | 'positionX' | 'positionY'>,
  box: Pick<OverlayBox, 'x' | 'y' | 'w' | 'h'>,
  frame: Rect,
  handle: ResizeHandle,
  pointer: { x: number; y: number },
  opts: { anchorCentre?: boolean; startDistance?: number; imageCeiling?: number; rotationDeg?: number } = {},
): Partial<OverlayItem> | null {
  const anchorCentre = opts.anchorCentre === true;
  /* XOAY (FC-12 xoay): mọi phép ở dưới sống trong hệ toạ độ CHƯA XOAY của overlay, nên con trỏ
     được xoay NGƯỢC về đó trước. Không làm thế thì kéo tay nắm 'e' của chữ nghiêng 45° sẽ đo bề
     rộng theo trục màn hình chứ không theo trục chữ — cỡ nhảy loạn và điểm neo trôi. Góc 0 ⇒
     `rotatePoint` là phép đồng nhất ⇒ mọi con số y hệt trước. */
  const rot = normaliseRotation(opts.rotationDeg ?? 0);
  const cx0 = box.x + box.w / 2;
  const cy0 = box.y + box.h / 2;
  const local = rotatePoint(pointer.x, pointer.y, cx0, cy0, -rot);
  pointer = local;
  const factor = resizeFactorFrom(box, handle, pointer, anchorCentre, opts.startDistance ?? 0);
  if (!Number.isFinite(factor)) return null;
  // Cỡ mới: cùng sàn/trần/làm tròn với bản cũ — `resizeByCorner` nhận tỉ lệ khoảng cách, nên
  // đưa (1, factor) là cùng một phép.
  const sizePatch = resizeByCorner(ov, 1, factor, opts.imageCeiling);
  if (!sizePatch) return null;
  if (anchorCentre) return sizePatch;

  const base =
    ov.type === 'text'
      ? ov.fontSize || FALLBACK_TEXT_FONT_SIZE
      : Math.min(ov.heightPercent ?? DEFAULT_IMAGE_HEIGHT_PERCENT, Math.min(tranSliderCo(ov, laCoDong(ov)), opts.imageCeiling ?? tranSliderCo(ov, laCoDong(ov))));
  const next = ov.type === 'text' ? sizePatch.fontSize : sizePatch.heightPercent;
  if (!(base > 0) || next === undefined || !(next > 0)) return sizePatch;
  const effective = next / base;

  const a = anchorOf(box, handle);
  const w2 = box.w * effective;
  const h2 = box.h * effective;
  // Tâm mới: điểm neo + nửa cỡ mới về phía tay nắm; chiều không kéo (mép) giữ tâm cũ.
  const cxLocal = handle.includes('e') ? a.x + w2 / 2 : handle.includes('w') ? a.x - w2 / 2 : cx0;
  const cyLocal = handle.includes('s') ? a.y + h2 / 2 : handle.includes('n') ? a.y - h2 / 2 : cy0;
  // …rồi trả tâm ấy về toạ độ STAGE: hộp sống trong hệ chưa xoay, còn positionX/Y là chỗ đứng
  // thật trên khung hình. Xoay quanh TÂM CŨ (tâm xoay của overlay không đổi trong cú kéo này).
  const { x: cx, y: cy } = rotatePoint(cxLocal, cyLocal, cx0, cy0, rot);
  if (!(frame.width > 0) || !(frame.height > 0)) return sizePatch;
  return {
    ...sizePatch,
    positionX: clampNumber(((cx - frame.x) / frame.width) * 100, 0, 100),
    positionY: clampNumber(((cy - frame.y) / frame.height) * 100, 0, 100),
  };
}
