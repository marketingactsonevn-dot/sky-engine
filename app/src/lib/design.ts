/**
 * DESIGN TAB — data types + anchor geometry. Boss has approved the whole tab in this state.
 *
 * THE EXPORT PATH IS WIRED — do not rebuild it: the app renders the design layer to PNG
 * (`lib/designRender.ts`) and uploads it via `POST /design/layer`; the engine composites it in
 * `retouch/design.py`. `JobPhoto.design`/`designTheoKenh` in `lib/api.ts` carry the layer
 * reference, and `ExportDialog` has the "Kèm design" toggle plus a callout when the running engine
 * lacks that route.
 *
 * Two related pieces are done and each has ONE owner — do not copy their facts here:
 *   · asset library — `lib/assetLibrary.ts` (the library POINTS at the original file, no copy; why
 *     is in that file's header).
 *   · undo shared on one stack with params — header of `store/useDesignStore.ts` (HM-KT-15).
 *
 * ==========================================================================================
 * COORDINATE SYSTEM — why (9-point anchor + normalised offset + size by the short edge)
 * ==========================================================================================
 * Design Studio stores absolute px on a FIXED 1080×1920 canvas — in Retouch every photo has its
 * own size and the frame CHANGES with the crop. So the three numbers of a layer are all relative
 * to the FRAME AFTER CROP:
 *
 *   - `anchor`  : 1 of 9 points (3×3). The anchor is the layer's LOCAL origin.
 *   - `dx`, `dy`: how far the layer centre sits from the anchor, normalised by frame W/H.
 *                 Changing the crop 4:5 → 1:1 keeps "logo 4% from the bottom-right corner" true.
 *   - `size`    : the layer's LONG edge as a fraction of the frame's SHORT edge — on portrait and
 *                 landscape alike, "logo 18%" feels the same size. The S/M/L presets in the
 *                 panel are three marks on this same number.
 *
 * FREE dragging still works: on release, `nearestAnchor()` picks the anchor nearest the centre
 * and re-expresses the offset from it — the user sees no change, but the saved file always says
 * "how far from which corner" instead of "absolute coordinates", so a crop change keeps the layer
 * on the right corner.
 */

/* Import VALUE một chiều design→shapeCatalog; chiều ngược shapeCatalog→design chỉ là
   `import type` (ShapeDef) nên bị xoá lúc build — không có vòng import runtime. */
import { CATALOG_SHAPES, catalogShapeById, DEMO_SHAPE_ALIASES } from './shapeCatalog';
/* `xmlSafe` là lá — không import ngược lại gì cả, nên nhập thẳng ở đây không sinh vòng nào. */
import { sanitizeForXml } from './xmlSafe';
/* HM-RT-29: mặt nạ + bốn hiệu ứng theo hình. `designLopPro` chỉ `import type` ngược lại file này nên
   không có vòng runtime (nó là lá về mặt runtime, như `xmlSafe`). */
import {
  makeAlphaStroke,
  makeBevel,
  makeColorOverlay,
  makeInnerShadow,
  type AlphaStrokeFx,
  type BevelFx,
  type ColorOverlayFx,
  type InnerShadowFx,
  type LayerMask,
} from './designLopPro';
/* BIEN-DOI: `designBienDoi` chỉ `import type` ngược lại file này — lá về mặt runtime như `designLopPro`. */
import type { PhoiCanh } from './designBienDoi';

export type AnchorId = 'tl' | 'tc' | 'tr' | 'cl' | 'cc' | 'cr' | 'bl' | 'bc' | 'br';

/** Toạ độ chuẩn hoá (0 · 0.5 · 1) của từng neo trên khung. */
export const ANCHORS: Record<AnchorId, { ax: number; ay: number }> = {
  tl: { ax: 0, ay: 0 },
  tc: { ax: 0.5, ay: 0 },
  tr: { ax: 1, ay: 0 },
  cl: { ax: 0, ay: 0.5 },
  cc: { ax: 0.5, ay: 0.5 },
  cr: { ax: 1, ay: 0.5 },
  bl: { ax: 0, ay: 1 },
  bc: { ax: 0.5, ay: 1 },
  br: { ax: 1, ay: 1 },
};

/** Thứ tự vẽ lưới 3×3 trong panel — hàng trên xuống, trái qua. */
export const ANCHOR_GRID: readonly AnchorId[] = ['tl', 'tc', 'tr', 'cl', 'cc', 'cr', 'bl', 'bc', 'br'];

/**
 * Chế độ hoà trộn — tên = đúng chữ của CSS `mix-blend-mode` / canvas `globalCompositeOperation`
 * (trừ `normal` ↔ `source-over`, map ở `doiTuong.ts` `BLEND_OP`). Màn hình và file cùng đi qua
 * MỘT `_render` của Fabric nên mode nào vẽ được trên canvas 2D là vẽ y hệt ở cả hai nơi.
 *
 * LAYER-PRO: thêm chín mode của bảng Layers Photoshop mà canvas 2D có sẵn (Color Dodge ·
 * Color Burn · Hard Light · Difference · Exclusion · Hue · Saturation · Color · Luminosity). Bảy
 * mode cũ giữ nguyên chữ và thứ tự đầu — doc cũ đọc y hệt. `BLEND_MODE_GROUPS` là cách bày
 * theo nhóm của Photoshop (tối · sáng · tương phản · so sánh · thành phần) cho ô chọn.
 */
export type BlendMode =
  | 'normal'
  | 'multiply'
  | 'screen'
  | 'overlay'
  | 'soft-light'
  | 'darken'
  | 'lighten'
  | 'color-burn'
  | 'color-dodge'
  | 'hard-light'
  | 'difference'
  | 'exclusion'
  | 'hue'
  | 'saturation'
  | 'color'
  | 'luminosity';
export const BLEND_MODES: readonly BlendMode[] = [
  'normal',
  'multiply',
  'screen',
  'overlay',
  'soft-light',
  'darken',
  'lighten',
  'color-burn',
  'color-dodge',
  'hard-light',
  'difference',
  'exclusion',
  'hue',
  'saturation',
  'color',
  'luminosity',
];
/** Nhóm bày trong ô chọn — cùng thứ tự các vạch ngăn của bảng Layers Photoshop. */
export const BLEND_MODE_GROUPS: readonly (readonly BlendMode[])[] = [
  ['normal'],
  ['darken', 'multiply', 'color-burn'],
  ['lighten', 'screen', 'color-dodge'],
  ['overlay', 'soft-light', 'hard-light'],
  ['difference', 'exclusion'],
  ['hue', 'saturation', 'color', 'luminosity'],
];
/** Nhãn tiếng Anh (khoá i18n) của từng mode — ô chọn đọc qua `t()`. */
export const BLEND_LABELS: Record<BlendMode, string> = {
  normal: 'Normal',
  multiply: 'Multiply',
  screen: 'Screen',
  overlay: 'Overlay',
  'soft-light': 'Soft Light',
  darken: 'Darken',
  lighten: 'Lighten',
  'color-burn': 'Color Burn',
  'color-dodge': 'Color Dodge',
  'hard-light': 'Hard Light',
  difference: 'Difference',
  exclusion: 'Exclusion',
  hue: 'Hue',
  saturation: 'Saturation',
  color: 'Color',
  luminosity: 'Luminosity',
};

/* ================================================================================================
 * BỘ HIỆU ỨNG DÙNG CHUNG — shadow · reflection · border
 * (feedback Design-Properties 31/07 A.8/A.9 · B.3 · C.1: "full tính năng như Design Studio")
 *
 * Bộ tham số lấy đúng theo Design Studio `ShadowReflectionControl.tsx` để "như Design Studio"
 * là nghĩa đen, nhưng gom thành object lồng thay vì 12 field phẳng kiểu shadowOffsetX…: mọi
 * loại layer dùng chung MỘT khối `fx`, panel viết MỘT control tái dùng cho cả 5 loại.
 *
 * Đơn vị px ở đây là px KHUNG BIÊN TẬP (preview) — cùng hệ với strokeW hiện hành. ĐÃ THI CÔNG
 * 02/08: bản dựng khổ khác nhân đúng MỘT lần theo tỉ lệ khung→ảnh qua `fxScale` trong
 * DesignOverlay, tại chỗ đổ số vào CSS/filter (trên màn hình fxScale = 1, preview không đổi
 * một pixel) — không nhân là bản xuất nhận nguyên px màn hình và hiệu ứng teo tương đối
 * (harness G1–G7 doc chữ từng đỏ 5 gate vì đúng lỗi đó).
 */
export interface ShadowFx {
  on: boolean;
  color: string;
  /** Offset px. Design Studio cho NHẬP angle+distance nhưng LƯU offset — ta lưu thẳng offset,
      UI muốn angle/distance thì tự quy đổi hai chiều như bên đó. */
  dx: number;
  dy: number;
  blur: number;
  /** 0..1 — tách khỏi alpha của `color`: đổi màu bóng không làm mất độ trong đã chỉnh. */
  opacity: number;
}
/**
 * F9 OUTER GLOW — a glow is a light-coloured, zero-offset shadow that reuses the shadow render
 * path. So the model has NO dx/dy: a glow with an offset is already a shadow. The renderer turns
 * GlowFx into a zero-offset shadow and takes the SAME shadow path — there is no separate glow
 * renderer to drift from the shadow. That shared path is `components/design/hieuUng.ts`
 * (`leBongQuang`/`coBongQuang` + Fabric's shadow).
 */
export interface GlowFx {
  on: boolean;
  color: string;
  /** px — độ NỞ của quầng (bán kính nhoè quanh hình). */
  blur: number;
  /** 0..1 — tách khỏi alpha của `color`, cùng lẽ ShadowFx.opacity. */
  opacity: number;
}
export interface ReflectionFx {
  on: boolean;
  /** 0.1..1 — chiều CAO phần phản chiếu so với layer (mask gradient cắt dần về 0). */
  size: number;
  /** px — khoảng hở giữa layer và bóng nước. Design Studio cho ÂM (tới −40) để dí sát
      chữ có descender; giữ nguyên quyền đó. */
  gap: number;
  /** 0..1 */
  opacity: number;
}
/**
 * VỊ TRÍ NÉT so với đường bao hình (feedback vòng 4 · C.16 + D.24 — Photoshop "Stroke position").
 * CSS không có khái niệm này, nên mỗi loại layer dựng một kiểu; xem DesignOverlay khối
 * «NÉT THEO VỊ TRÍ». Ở model nó chỉ là một trong ba chữ, và bản xuất sau này đọc đúng chữ đó.
 */
export type StrokePos = 'inside' | 'center' | 'outside';
export const STROKE_POSITIONS: readonly StrokePos[] = ['inside', 'center', 'outside'];

export interface BorderFx {
  on: boolean;
  color: string;
  /** px */
  width: number;
  /**
   * Vị trí nét. OPTIONAL để layer đời trước vòng 4 (fx đã có, `pos` chưa có) vẫn là BorderFx
   * hợp lệ — thiếu thì mọi chỗ đọc coi như 'center', đúng thứ CSS `border` vẫn vẽ từ trước
   * tới nay. Nhờ vậy migrateLayer không phải đụng lại những layer Đại ca đang làm dở.
   */
  pos?: StrokePos;
}
export interface LayerEffects {
  shadow: ShadowFx;
  reflection: ReflectionFx;
  border: BorderFx;
  /**
   * F9 Outer glow. OPTIONAL để fx đời trước đợt này (shadow/reflection/border đã có, glow
   * chưa có) vẫn là LayerEffects hợp lệ — cùng lệ BorderFx.pos: migrateLayer khỏi đụng lại
   * layer đang làm dở, mọi chỗ đọc đi qua `glowOf()` nhận bản mặc định đang TẮT.
   */
  glow?: GlowFx;
  /*
   * HM-RT-29 — bốn hiệu ứng THEO HÌNH (bám alpha nội dung, không bám hộp). OPTIONAL cùng lệ
   * `glow`: thiếu = tắt, doc cũ nguyên từng bit; mọi chỗ đọc đi qua `alphaStrokeOf/innerShadowOf/
   * overlayOf/bevelOf` (`designLopPro.ts`). Bộ vẽ: `components/design/lopPro.ts`.
   */
  /** Viền theo hình (sticker) — Photoshop «Stroke». */
  alphaStroke?: AlphaStrokeFx;
  /** Bóng trong. */
  innerShadow?: InnerShadowFx;
  /** Phủ màu. */
  overlay?: ColorOverlayFx;
  /** Vát nổi (xấp xỉ Inner Bevel). */
  bevel?: BevelFx;
}

/**
 * Glow MỚI TINH mỗi lần gọi (cùng luật makeEffects: hai layer không trỏ chung object).
 * Mặc định TẮT (lệ A.5: không hiệu ứng nào tự bật); bộ số bật lên là một quầng trắng sáng
 * quanh chữ/logo trên nền tối — đúng ca dùng F9 nhắm tới.
 */
export function makeGlow(o?: Partial<GlowFx>): GlowFx {
  return { on: false, color: '#ffffff', blur: 24, opacity: 0.8, ...o };
}

/** Glow của một fx, không bao giờ undefined — mọi chỗ đọc đi qua đây (cùng lệ pillOf/cropOf). */
export function glowOf(fx: LayerEffects): GlowFx {
  return fx.glow ?? makeGlow();
}

/**
 * LayerEffects MỚI TINH mỗi lần gọi — hai layer không bao giờ được trỏ chung một object fx,
 * vì panel patch kiểu spread ({...fx, shadow: {...}}) sẽ giẫm chéo nếu object dùng chung.
 * Mặc định = con số mặc định của Design Studio, mọi hiệu ứng TẮT; factory từng loại layer
 * override đúng phần nó cần.
 */
export function makeEffects(o?: {
  shadow?: Partial<ShadowFx>;
  reflection?: Partial<ReflectionFx>;
  border?: Partial<BorderFx>;
  glow?: Partial<GlowFx>;
}): LayerEffects {
  return {
    shadow: { on: false, color: '#000000', dx: 0, dy: 10, blur: 20, opacity: 0.5, ...o?.shadow },
    reflection: { on: false, size: 0.5, gap: 0, opacity: 0.35, ...o?.reflection },
    border: { on: false, color: '#ffffff', width: 2, pos: 'center', ...o?.border },
    glow: makeGlow(o?.glow),
  };
}

/**
 * PILL BACKGROUND BEHIND TEXT, as in Design Studio.
 *
 * The parameters mirror Design Studio's `TextElement.bg*` (types.ts: bgEnabled/bgColor/
 * bgOpacity/bgCornerRadius/bgPaddingX/bgPaddingY) but are grouped into ONE nested object in the
 * same family as ShadowFx/BorderFx instead of 6 flat fields — the panel patches by block, and
 * TextLayer does not grow six loose names. Units are EDIT-FRAME px, the same system as strokeW/fx
 * (see the effects block above); other render sizes scale them once through the fx scale `k` in
 * `components/design/hieuUng.ts`.
 */
export interface TextPillFx {
  on: boolean;
  color: string;
  /** px — đệm NGANG từ mép hộp chữ thật ra mép nền (Design Studio: bgPaddingX). */
  padX: number;
  /** px — đệm DỌC (Design Studio: bgPaddingY). */
  padY: number;
  /** px — bo góc hộp nền (Design Studio: bgCornerRadius). */
  radius: number;
  /** 0..1 — tách khỏi alpha của `color`, cùng lý do ShadowFx.opacity: đổi màu không mất độ trong. */
  opacity: number;
}

/**
 * Pill MỚI TINH mỗi lần gọi (cùng luật makeEffects: hai layer không được trỏ chung object).
 * Bộ số mặc định = ĐÚNG DEFAULT_TEXT_VALS của Design Studio store.ts (#000000 · 0.8 · r10 ·
 * padX 20 · padY 10), công tắc TẮT — bật lên là ra ngay cái pill quen mắt bên đó.
 */
export function makeTextPill(o?: Partial<TextPillFx>): TextPillFx {
  return { on: false, color: '#000000', padX: 20, padY: 10, radius: 10, opacity: 0.8, ...o };
}

/** Pill của một text layer, không bao giờ undefined — mọi chỗ đọc đi qua đây (cùng lệ cropOf). */
export function pillOf(layer: TextLayer): TextPillFx {
  return layer.bgPill ?? makeTextPill();
}

/**
 * Text case — ONE field instead of the old `allCaps` flag, because the three buttons UPPER /
 * lower / Title Case exclude each other: three separate booleans would allow the meaningless
 * state "upper and lower at once". Still a transform AT DRAW TIME, `content` is never edited —
 * turning it off brings the original text back.
 */
export type TextCaseMode = 'none' | 'upper' | 'lower' | 'title';
/** Map thẳng sang CSS text-transform — overlay dùng một dòng, khỏi switch. */
export const CASE_CSS: Record<TextCaseMode, 'uppercase' | 'lowercase' | 'capitalize' | undefined> = {
  none: undefined,
  upper: 'uppercase',
  lower: 'lowercase',
  title: 'capitalize',
};

interface LayerBase {
  id: string;
  /** Tên hiện trong Layer Manager — sinh tự động, đổi được. */
  name: string;
  anchor: AnchorId;
  dx: number;
  dy: number;
  size: number;
  /** Độ, quay quanh tâm. */
  rotation: number;
  /**
   * NGHIÊNG (BIEN-DOI, Photoshop Edit › Transform › Skew) — độ, quanh tâm, đúng nghĩa `skewX/skewY`
   * của Fabric (ma trận R·Kx·Ky: nghiêng đi SAU xoay trong hệ cục bộ). Optional: thiếu = 0 = hành vi cũ.
   * Đọc qua `nghiengOf` (kẹp ±60°). Là trường VỊ TRÍ: khoá vị trí chặn nó, style không mang nó.
   */
  skewX?: number;
  skewY?: number;
  /**
   * PHỐI CẢNH (BIEN-DOI, Photoshop Perspective/Distort) — độ dời bốn góc hộp cục bộ theo TỈ LỆ
   * cạnh hộp (đổi cỡ layer là phối cảnh co giãn theo). Optional: thiếu / bốn góc 0 = hành vi cũ. Đọc qua
   * `phoiCanhTacDung` (tứ giác không lồi ⇒ bỏ qua). Xem `lib/designBienDoi.ts`.
   */
  phoiCanh?: PhoiCanh;
  opacity: number;
  blend: BlendMode;
  visible: boolean;
  /**
   * KHOÁ TẤT CẢ (ổ khoá của hàng layer). Nghĩa giữ nguyên từ 31/07: không cầm/kéo được trên ảnh,
   * mũi tên/Delete/canh/chia đều bỏ qua. Từ LAYER-PRO thêm: Properties khoá, không vẽ,
   * không sửa chữ tại chỗ — đúng «Lock All» của Photoshop. Hai khoá RIÊNG ở ngay dưới.
   */
  locked: boolean;
  /**
   * KHOÁ VỊ TRÍ (LAYER-PRO, «Lock Position» của Photoshop): không dời, không xoay, không
   * đổi cỡ — bằng BẤT KỲ đường nào (kéo tay, kéo theo nhóm/nền cắt, mũi tên, canh, chia đều).
   * Nội dung vẫn sửa được. Optional: doc cũ không có ⇒ `false`, hành vi cũ nguyên vẹn.
   */
  lockPos?: boolean;
  /**
   * KHOÁ ĐIỂM ẢNH (LAYER-PRO, «Lock Image Pixels»): nội dung không đổi — không vẽ nét,
   * không sửa chữ, Properties khoá. Vẫn dời được. Optional như `lockPos`.
   */
  lockPx?: boolean;
  /**
   * ĐỘ ĐẶC (Fill, LAYER-PRO) 0..1 — tách khỏi `opacity` đúng nghĩa Photoshop: `opacity` nhân
   * CẢ layer (nội dung + hiệu ứng), `fillOpacity` chỉ nhân NỘI DUNG (chữ, nét chữ, nền viên nhộng,
   * hình, ảnh, emoji, nét cọ); bóng đổ · quầng · viền hiệu ứng (`fx.border`) giữ nguyên độ đậm.
   * Độ đặc 0 + bóng đổ = chỉ còn cái bóng. Thiếu = 1 = đúng từng pixel như trước (xem `fillOf`).
   */
  fillOpacity?: number;
  /**
   * Photoshop-style clipping mask: true = this layer shows only inside the shape of the layer
   * DIRECTLY BELOW it in z-order. Optional so older layers in RAM/clipboard are still valid
   * DesignLayers — missing means false. On the BOTTOM layer the overlay ignores the flag (nothing
   * below to clip to) but keeps it: reordering takes effect at once, as in Photoshop.
   */
  clipped?: boolean;
  /**
   * NHÓM LAYER (feedback vòng 4 · A.4) — `groupId` PHẲNG chứ không cây parent/children.
   *
   * Vì sao phẳng: `reorderLayers` nhận một HOÁN VỊ id phẳng, `distribute` duyệt `doc.layers`
   * phẳng, và cả chuỗi clipping mask đọc z-order phẳng liền kề. Đổi sang cây là phải viết lại
   * cả ba thứ đang chạy tốt, để đổi lấy đúng một tính năng chưa ai xin: nhóm lồng nhóm. Với
   * groupId phẳng, mọi hàm cũ không cần biết nhóm tồn tại — nhóm chỉ là một cái NHÃN mà
   * Layer Manager gom hàng theo, và `moveSetOf` đọc để kéo cả cụm.
   *
   * BẤT BIẾN store giữ: các layer cùng groupId nằm LIỀN KỀ trong z-order (groupSelected tự dồn
   * lại lúc gom). Nhờ đó một nhóm luôn vẽ thành một khối, và hàng nhóm trong panel gom được
   * bằng một lượt duyệt.
   *
   * NHÓM LỒNG NHÓM (LAYER-PRO) — «tính năng chưa ai xin» ở trên nay Boss đã xin. Vẫn PHẲNG:
   * `groupId` là nhóm TRỰC TIẾP chứa layer; cây nằm ở `DesignGroup.parentId`. Ba thứ đang chạy tốt
   * (hoán vị phẳng, distribute, chuỗi clipping) vẫn không phải biết cây tồn tại. Bất biến nới đúng
   * một nấc: mọi layer trong CÂY CON của một nhóm nằm liền kề. Mọi phép đổi cấu trúc đi qua
   * `lib/designCay.ts` (dựng cây → sửa cây → trải phẳng), nên bất biến ấy đúng theo CẤU TRÚC.
   */
  groupId?: string | null;
  /** Bộ shadow/reflection/border dùng chung — loại layer nào cũng có, panel tái dùng MỘT control. */
  fx: LayerEffects;
  /**
   * MẶT NẠ LỚP (HM-RT-29) — kênh xám nhân vào alpha của layer, vẽ tay bằng cọ (ẩn/hiện), đảo,
   * tắt tạm. Lưu bằng NÉT trong hệ HỘP layer (dời/đổi cỡ layer là mặt nạ đi theo). Optional: thiếu =
   * không mặt nạ, hành vi cũ nguyên vẹn. Xem `LayerMask` ở `designLopPro.ts`. KHÔNG đi theo style
   * (chép/dán style, preset) — mặt nạ là của TẤM ẢNH này, không phải của «phong cách».
   */
  mask?: LayerMask;
}

/** Một nhóm layer — chỉ tên + trạng thái mở/đóng; thành viên do `groupId` của layer khai. */
export interface DesignGroup {
  id: string;
  name: string;
  /** Đóng = hàng con ẩn trong Layer Manager (layer vẫn vẽ trên ảnh — đóng nhóm ≠ ẩn nhóm). */
  collapsed: boolean;
  /**
   * Nhóm CHA (LAYER-PRO) — thư mục lồng thư mục. Thiếu/null = nhóm gốc (mọi doc cũ).
   * Trỏ vào nhóm không còn / tạo vòng ⇒ `designCay` coi như gốc (dữ liệu ngoài không làm sập cây).
   */
  parentId?: string | null;
  /**
   * Mắt của THƯ MỤC: `false` = mọi layer trong cây con không vẽ (màn hình lẫn file), cờ `visible`
   * riêng của từng layer giữ nguyên để bật lại nhóm là về đúng trạng thái cũ. Thiếu = hiện.
   */
  visible?: boolean;
  /** Khoá tất cả cho cả cây con — cùng nghĩa `LayerBase.locked` + khoá vị trí. Thiếu = không khoá. */
  locked?: boolean;
}

/** Độ đặc của một layer, không bao giờ undefined, kẹp 0..1 — mọi chỗ đọc đi qua đây. */
export function fillOf(layer: DesignLayer): number {
  const f = layer.fillOpacity;
  return typeof f === 'number' && Number.isFinite(f) ? Math.min(1, Math.max(0, f)) : 1;
}

export interface TextLayer extends LayerBase {
  kind: 'text';
  content: string;
  font: string;
  weight: 400 | 600 | 700 | 800;
  /** Nghiêng — tách khỏi weight vì Photoshop cũng tách: Bold Italic là HAI nút. */
  italic: boolean;
  /*
   * COLOUR + GRADIENT stay FLAT (color · gradientTo · gradientAngle) instead of one object
   * {color, gradientTo, angle}: the same information, but flat means every place that reads
   * `layer.color`/`layer.gradientTo` in the panel + overlay needs no chain of edits.
   * "The gradient lives in the colour panel" is a UI LAYOUT matter; it does not shape the data.
   */
  color: string;
  /** Điểm cuối gradient 2 màu; null = màu đơn. */
  gradientTo: string | null;
  /** Độ — trục gradient theo quy ước CSS linear-gradient. Chỉ có nghĩa khi gradientTo ≠ null. */
  gradientAngle: number;
  strokeW: number;
  strokeColor: string;
  /**
   * Text stroke position. Optional = an older layer reads as 'center', which is what
   * `-webkit-text-stroke` always drew.
   */
  strokePos?: StrokePos;
  /** em — 0 là bình thường. */
  letterSpacing: number;
  /** Giãn dòng (leading) — hệ số nhân cỡ chữ, 0.8..2.5. Photoshop Character panel có, ta có. */
  lineHeight: number;
  /** Thay allCaps cũ — xem TextCaseMode. */
  caseMode: TextCaseMode;
  underline: boolean;
  strike: boolean;
  align: 'left' | 'center' | 'right';
  /**
   * −100..100: bends text along an arc (something Design Studio does NOT have).
   * 0 = straight; positive curves up (smile), negative curves down. Drawn with SVG `textPath`.
   */
  curve: number;
  /**
   * Pill background behind the text. OPTIONAL so that layers saved before it existed are still
   * valid TextLayers — when missing, every reader goes through `pillOf()` and gets the default
   * (OFF), and `migrateLayer` fills in the real value at the data gate like every later field.
   */
  bgPill?: TextPillFx;
}

/**
 * FREE CROP (vòng 4 · D.22) — phần bị cắt khỏi MỖI MÉP của ảnh gốc, tỉ lệ 0..1 của chính ảnh.
 *
 * Lưu bốn LỀ CẮT chứ không lưu hộp (x,y,w,h): bốn lề là đúng thứ bốn tay nắm trên khung sinh ra
 * (kéo mép trái = đổi `l`, không đụng ba số kia), và ghép với `aspect` gốc là ra ngay tỉ lệ mới
 * mà không phải giữ hai nguồn sự thật về khổ ảnh.
 */
export interface CropRect {
  l: number;
  t: number;
  r: number;
  b: number;
}

export const NO_CROP: CropRect = { l: 0, t: 0, r: 0, b: 0 };

export interface ImageLayer extends LayerBase {
  kind: 'image';
  /** DEMO: objectURL. Real build: a file path in the asset library. */
  src: string;
  /** Bo góc, % cạnh ngắn của chính layer. */
  radius: number;
  /* Viền + bóng cũ (borderW/borderColor/shadow) đã dời hết vào `fx` — migrateLayer lo doc cũ. */
  /** Tỉ lệ w/h tự nhiên của ảnh — đo lúc nạp để dựng hộp không méo. */
  aspect: number;
  /** Vùng cắt tự do; thiếu = không cắt (layer đời cũ). */
  crop?: CropRect;
  /** Lật ảnh (vòng 4 · D.23) — cùng convention với ShapeLayer.flipH/flipV. */
  flipH?: boolean;
  flipV?: boolean;
  /**
   * KHI LÀ NỀN CLIPPING, CẮT THEO HÌNH (HM-RT-36): lớp bị cắt chỉ hiện trong phần ảnh CÓ ĐIỂM (alpha),
   * đúng nghĩa clipping của Photoshop — không phải trong cả HỘP ảnh như bản 31/07. Lớp nhập từ PSD bật cờ này
   * (khung ảnh tròn/hình vector của mẫu album là ảnh có nền trong suốt). Optional: thiếu = cắt theo hộp như cũ
   * (IDENTITY — doc cũ vẽ trùng bit). Chỉ có nghĩa ở đường mặt nạ (`laMatNa`) của `SkyAnh`.
   */
  catTheoHinh?: boolean;
}

/** Lề cắt tối thiểu còn lại — dưới 8% mỗi chiều thì layer thành một sợi chỉ không cầm được. */
export const CROP_MIN_KEEP = 0.08;

/**
 * Đổi vùng cắt mà GIỮ NGUYÊN cỡ nội dung và giữ nguyên vị trí ba mép không bị kéo.
 *
 * Vì sao không chỉ ghi mỗi `crop`: `size` là CẠNH LỚN của layer, nên cắt bớt một dải mà giữ
 * `size` thì cạnh lớn vẫn dài bằng cũ ⇒ ảnh tự PHÌNH TO ra đúng lúc người ta đang cắt bớt.
 * Và tâm layer là tâm của phần CÒN LẠI, nên cắt mép trái mà giữ tâm thì cả ảnh trượt sang
 * trái. Hàm này quy đổi một lần: dựng khung ảnh ĐẦY ĐỦ trong hệ cục bộ của layer, đặt vùng
 * cắt mới lên đúng khung đó, rồi trả về (crop, size, anchor, dx, dy) mới.
 */
export function applyCrop(
  layer: ImageLayer,
  next: CropRect,
  frameW: number,
  frameH: number,
): Partial<ImageLayer> {
  const c0 = cropOf(layer);
  const kw0 = Math.max(0.02, 1 - c0.l - c0.r);
  const kh0 = Math.max(0.02, 1 - c0.t - c0.b);
  const box0 = layerBoxPx(layer, frameW, frameH);
  // Khổ mà ảnh ĐẦY ĐỦ đang được vẽ ở (cỡ nội dung phải giữ nguyên qua phép cắt).
  const fullW = box0.w / kw0;
  const fullH = box0.h / kh0;

  const l = Math.min(Math.max(0, next.l), 1 - CROP_MIN_KEEP - Math.max(0, next.r));
  const r = Math.min(Math.max(0, next.r), 1 - CROP_MIN_KEEP - l);
  const t = Math.min(Math.max(0, next.t), 1 - CROP_MIN_KEEP - Math.max(0, next.b));
  const b = Math.min(Math.max(0, next.b), 1 - CROP_MIN_KEEP - t);

  // Hệ CỤC BỘ (chưa xoay), gốc ở tâm layer hiện tại: mép trái ảnh đầy đủ nằm ở đâu.
  const fullLeft = -box0.w / 2 - c0.l * fullW;
  const fullTop = -box0.h / 2 - c0.t * fullH;
  const w1 = (1 - l - r) * fullW;
  const h1 = (1 - t - b) * fullH;
  const localCx = fullLeft + l * fullW + w1 / 2;
  const localCy = fullTop + t * fullH + h1 / 2;

  // Quay vector dời tâm về hệ KHUNG — layer xoay thì kéo mép phải cũng phải đi theo hướng xoay.
  const a = (layer.rotation * Math.PI) / 180;
  const cos = Math.cos(a);
  const sin = Math.sin(a);
  const { cx, cy } = layerCenter(layer, frameW, frameH);
  const nx = cx + localCx * cos - localCy * sin;
  const ny = cy + localCx * sin + localCy * cos;

  return {
    crop: { l, t, r, b },
    size: Math.max(w1, h1) / Math.min(frameW, frameH),
    ...placeAt(nx, ny, frameW, frameH),
  };
}

/** Bốn lề cắt của một layer ảnh, không bao giờ undefined — mọi chỗ đọc đi qua đây. */
export function cropOf(layer: ImageLayer): CropRect {
  return layer.crop ?? NO_CROP;
}

/** Tỉ lệ w/h SAU khi cắt — hộp của layer phải theo tỉ lệ này, không phải tỉ lệ ảnh gốc. */
export function croppedAspect(layer: ImageLayer): number {
  const c = cropOf(layer);
  const kw = Math.max(0.02, 1 - c.l - c.r);
  const kh = Math.max(0.02, 1 - c.t - c.b);
  return (layer.aspect * kw) / kh;
}

export interface LogoLayer extends LayerBase {
  kind: 'logo';
  src: string;
  aspect: number;
  /**
   * Lề an toàn của logo, tỉ lệ CẠNH NGẮN khung (cùng đơn vị với `size`). Đo từ MÉP logo tới
   * mép khung — không phải từ tâm, vì "padding góc" mà đo từ tâm thì logo to lại thò ra ngoài
   * (chính là lỗi Đại ca bắt được ở vòng feedback 1). Nút neo 3×3 + đổi size đều giữ lề này.
   */
  pad: number;
  /** On = repeat as a grid over the whole frame; the single layer becomes a watermark. */
  watermark: boolean;
  /** Giãn cách giữa các bản lặp, tỉ lệ cạnh ngắn khung. */
  wmGap: number;
  /** Góc xoay toàn lưới watermark, độ. */
  wmAngle: number;
}

export interface ShapeLayer extends LayerBase {
  kind: 'shape';
  /**
   * Id trong CATALOG 70 hình (shapeCatalog.ts — feedback Properties C.2). Vẫn để `string`
   * chứ không khoá union CatalogShapeId: doc cũ còn id demo ('rect'…) và `shapeById` đã
   * biết tra alias — khoá union là bắt cả app cast khắp nơi chỉ để chiều compiler.
   */
  shapeId: string;
  /**
   * Bo góc theo ĐƠN VỊ VIEWBOX 100×100 của path (0..50); null = bo mặc định của từng hình
   * (getDefaultCornerRadius bên shapeCatalog). Chỉ ĐỔI hình học với id thuộc CORNER_SHAPE_IDS
   * (feedback Properties C.3) — hình khác cứ giữ null, panel không hiện slider.
   */
  cornerRadius: number | null;
  fill: string;
  /** Điểm cuối gradient 2 màu cho fill; null = màu đơn — cùng convention với TextLayer. */
  gradientTo: string | null;
  /** Độ — cùng convention với TextLayer.gradientAngle. */
  gradientAngle: number;
  strokeColor: string;
  strokeW: number;
  /** Lật quanh trục — mũi tên chỉ trái/phải là cùng MỘT shape, không cần shape thứ hai. */
  flipH: boolean;
  flipV: boolean;
}

export interface EmojiLayer extends LayerBase {
  kind: 'emoji';
  char: string;
}

/* ================================================================================================
 * LAYER VẼ — CỌ TAY TRÊN MỘT LỚP TRONG SUỐT (đợt 01/08/2026)
 * ================================================================================================
 * Nguyên văn Đại ca: "cần có thêm công cụ vẽ trong tab này. trước khi vẽ thì sẽ cần tạo 1 layer
 * blank (trong suốt trong layer manager) và khi ở chế độ vẽ, properties cho chọn chế độ cọ, các
 * loại đầu cọ, size cọ, màu, độ blur, opacity".
 *
 * ── VÌ SAO VECTOR (danh sách nét), KHÔNG PHẢI MỘT TẤM RASTER ─────────────────────────────────
 * Đường XUẤT của tab này (`lib/designRender.ts`) mount CHÍNH `<DesignOverlay staticDoc>` ở KHỔ
 * FILE (2560…8192 px) rồi rasterise. Hai hệ quả bắt buộc:
 *
 *   1. Một layer raster lưu ở khổ MÀN HÌNH (~900 px) sẽ bị phóng 3–9× lúc xuất ⇒ nét vẽ nhoè
 *      trong khi mọi thứ khác nét căng. Nét dạng vector vẽ lại ở khổ nào cũng sắc.
 *   2. `designRender` serialize DOM bằng `XMLSerializer`. Một `<canvas>` serialize ra CHỈ CÒN
 *      cái thẻ rỗng — bitmap không nằm trong markup. Tức layer raster vẽ bằng canvas sẽ BIẾN
 *      MẤT khỏi ảnh xuất, im lặng, đúng loại lỗi cả đợt DESIGN-EXPORT đang chữa. Markup SVG
 *      thì serialize được nguyên vẹn (đã đo — xem `kitRuns` bên `lib/brushKit.ts`).
 *
 * ── ĐƠN VỊ: CHUẨN HOÁ THEO KHUNG, KHÔNG PHẢI PIXEL MÀN HÌNH ─────────────────────────────────
 * Cùng luật với `dx/dy/size` ở đầu file (và cùng lý do bất biến "kích thước theo IPD, không theo
 * pixel" của cả app): toạ độ điểm chuẩn hoá theo W/H khung, bán kính cọ theo CẠNH NGẮN khung.
 * Nhờ đó preview (khung ~900px) và ảnh xuất (khung 2560px) là cùng một hình, chỉ khác hệ số.
 * ============================================================================================== */

/**
 * HÌNH HỌC đầu cọ — chỉ hai họ, vì đó là hai thứ CSS/SVG vẽ khác nhau thật:
 *   · `round` : cap/join tròn — vệt bo hai đầu, quẹo không gãy góc.
 *   · `flat`  : cap vuông + join miter — đầu bút dạ/bút sắt, quẹo ra góc cạnh.
 *
 * "Tròn mềm" và "tròn cứng" KHÔNG phải hai đầu cọ: trong Photoshop chúng là cùng một đầu tròn ở
 * hardness 0 và 100. Nên panel bày ba PRESET (mềm/cứng/vuông) ghi một lượt cả `tip` lẫn độ mềm,
 * còn model chỉ giữ hai họ hình học. Làm ngược lại (ba giá trị `tip`, độ mềm gắn cứng vào tip) là
 * đẻ ra một thanh trượt "Độ mềm" chết khi chọn "tròn cứng" — đúng loại nút bấm-không-thấy-gì mà
 * repo này đã thề không có.
 */
export type BrushTip = 'round' | 'flat';

export interface PaintStroke {
  /** `erase` KHOÉT THỦNG chính layer này (mask), không đụng layer khác — đúng cục tẩy Photoshop. */
  mode: 'paint' | 'erase';
  /**
   * Điểm nét dạng PHẲNG `[x0,y0,x1,y1,…]`, chuẩn hoá theo khung (x/W, y/H). Phẳng chứ không
   * mảng object: một nét dài vài trăm điểm, mảng phẳng là một Float duy nhất mỗi số thay vì một
   * object hai field mỗi điểm — và cùng dạng với `background.spots` mà `SpotOverlay` đã dùng.
   */
  pts: number[];
  /** Bán kính đầu cọ, tỉ lệ CẠNH NGẮN khung (cùng hệ với `LayerBase.size`). */
  r: number;
  /** Hex. Nét `erase` không đọc field này (mask vẽ bằng đen), nhưng vẫn lưu để lật mode được. */
  color: string;
  /** 0..1 — độ đậm của CHÍNH nét, tách khỏi opacity của cả layer. */
  opacity: number;
  /** 0..1 — độ mềm biên. 0 = mép cứng; 1 = tãi hết bán kính (xem `brushSigmaPx`). */
  soft: number;
  tip: BrushTip;
}

/**
 * LAYER VẼ — nền trong suốt, chỉ chứa nét.
 *
 * GHIM VÀO KHUNG: `anchor/dx/dy/size/rotation` thừa kế từ LayerBase nhưng KHÔNG được dùng để vẽ,
 * và panel cũng không bày chúng. Lý do là ngữ nghĩa chứ không phải lười: nét được vẽ ĐÈ LÊN một
 * chỗ cụ thể của bức ảnh (khoanh vào mái tóc, gạch lên cái nền) — cho phép kéo cả lớp đi là biến
 * nét thành thứ trôi khỏi cái nó vừa chỉ vào. `layerBoxPx` vì thế trả về nguyên khung cho layer
 * vẽ, và Layer Manager loại nó khỏi align/distribute để không có nút nào bấm mà không thấy gì.
 */
export interface PaintLayer extends LayerBase {
  kind: 'paint';
  strokes: PaintStroke[];
}

export type DesignLayer = TextLayer | ImageLayer | LogoLayer | ShapeLayer | EmojiLayer | PaintLayer;

/** One doc per photo; `layers[0]` is the BOTTOM — ONE z-order across every layer type. */
export interface DesignDoc {
  layers: DesignLayer[];
  /** Nhóm layer (vòng 4 · A.4). Optional: doc đời cũ không có mục này, đọc thành "không nhóm nào". */
  groups?: DesignGroup[];
}

/** Nhóm của một doc, không bao giờ undefined. */
export function groupsOf(doc: DesignDoc): DesignGroup[] {
  return doc.groups ?? [];
}

/* ================================================================================================
 * HÌNH HỌC
 * ============================================================================================== */

/** Tâm layer theo px trên khung `w×h`. */
export function layerCenter(layer: DesignLayer, w: number, h: number): { cx: number; cy: number } {
  const a = ANCHORS[layer.anchor];
  return { cx: (a.ax + layer.dx) * w, cy: (a.ay + layer.dy) * h };
}

/** Neo gần tâm `(cx, cy)` nhất — gọi lúc THẢ tay kéo để quy offset về neo mới. */
export function nearestAnchor(cx: number, cy: number, w: number, h: number): AnchorId {
  let best: AnchorId = 'cc';
  let bestD = Infinity;
  for (const id of ANCHOR_GRID) {
    const a = ANCHORS[id];
    const d = (a.ax * w - cx) ** 2 + (a.ay * h - cy) ** 2;
    if (d < bestD) {
      bestD = d;
      best = id;
    }
  }
  return best;
}

/** Đặt tâm layer về px `(cx, cy)`: chọn neo gần nhất rồi quy offset chuẩn hoá về neo đó. */
export function placeAt(cx: number, cy: number, w: number, h: number): Pick<DesignLayer, 'anchor' | 'dx' | 'dy'> {
  const anchor = nearestAnchor(cx, cy, w, h);
  const a = ANCHORS[anchor];
  return { anchor, dx: cx / w - a.ax, dy: cy / h - a.ay };
}

/** The layer's long edge in px on a `w×h` frame — the definition of `size`. */
export function sizePx(layer: DesignLayer, w: number, h: number): number {
  return layer.size * Math.min(w, h);
}

/**
 * Hộp HÌNH HỌC (w, h) px của layer trên khung — hộp vuông cạnh `sizePx`, riêng ảnh/logo chia
 * lại theo `aspect`. Với TEXT/EMOJI đây chỉ là hộp ƯỚC LƯỢNG để vẽ nội dung; hộp THẬT do
 * DesignOverlay đo từ DOM (`measured` trong store) — chrome tuyển chọn và align dùng hộp thật.
 */
export function layerBoxPx(layer: DesignLayer, frameW: number, frameH: number): { w: number; h: number } {
  // Layer vẽ ghim vào khung (xem PaintLayer): hộp của nó LÀ khung. Trả hộp vuông theo `size`
  // như các loại khác sẽ là một con số bịa — align/khung chọn/pill chỉ số đều đọc hàm này.
  if (layer.kind === 'paint') return { w: frameW, h: frameH };
  const big = sizePx(layer, frameW, frameH);
  let w = big;
  let h = big;
  if (layer.kind === 'image' || layer.kind === 'logo') {
    // Ảnh đã cắt thì hộp phải theo tỉ lệ PHẦN CÒN LẠI — nếu không, cắt một dải bên hông là
    // ảnh bị bóp méo trong cái hộp cũ thay vì hộp hẹp lại.
    const aspect = layer.kind === 'image' ? croppedAspect(layer) : layer.aspect;
    if (aspect >= 1) h = big / aspect;
    else w = big * aspect;
  }
  return { w, h };
}

/* ================================================================================================
 * HÌNH HỌC NÉT VẼ — ba hàm, cả preview lẫn bản xuất gọi chung
 * ================================================================================================
 * Đây là nơi DUY NHẤT biết một `PaintStroke` biến thành hình gì. `DesignOverlay` chỉ đổ số vào
 * thuộc tính SVG. Cùng tinh thần "MỘT bộ vẽ, không phải hai" của `designRender.ts`: khổ khung đổi
 * thì ba hàm này nhận `w/h/minSide` khác, không có nhánh nào riêng cho lúc xuất.
 * ============================================================================================== */

/** Bán kính cọ nhỏ nhất / lớn nhất cho phép, tỉ lệ cạnh ngắn khung. */
export const BRUSH_R_MIN = 0.001;
export const BRUSH_R_MAX = 0.15;

/**
 * ĐỘ LỆCH CHUẨN của Gaussian làm mềm biên, px.
 *
 * `soft` là 0..1 chứ không phải "blur bao nhiêu px": cọ 4% khung và cọ 0.4% khung phải mềm
 * TƯƠNG ĐƯƠNG khi kéo cùng một thanh trượt, nên độ mềm đo theo BÁN KÍNH của chính cọ. Hệ số 0.5
 * để `soft = 1` cho σ = nửa bán kính — vệt tãi hết ra tới mép, đúng cảm giác "soft round" ở
 * hardness 0 của Photoshop.
 */
export function brushSigmaPx(stroke: PaintStroke, minSide: number): number {
  return Math.max(0, stroke.soft) * (stroke.r * minSide) * 0.5;
}

/**
 * BỀ RỘNG NÉT PHẢI VẼ, px — KHÔNG phải `2r` khi cọ mềm.
 *
 * Gaussian tãi mép RA NGOÀI, nên vẽ đủ `2r` rồi blur là vệt phình to hơn cái vòng cọ mà con trỏ
 * đang hiện — người dùng thấy một đằng, ra một nẻo. Thu bề rộng vào đúng bằng σ để mép mờ rơi
 * lại quanh bán kính r. Sàn 0.24r để cọ mềm hết cỡ vẫn còn một cái lõi, không thành sương mù.
 */
export function brushWidthPx(stroke: PaintStroke, minSide: number): number {
  const r = stroke.r * minSide;
  return 2 * Math.max(r * 0.12, r - brushSigmaPx(stroke, minSide));
}

/**
 * NÉT → `d` CỦA MỘT `<path>` LIỀN — bài học đã trả giá, chép từ `SpotOverlay.tsx`.
 *
 * Phản hồi nguyên văn của Đại ca ở đợt cọ rà phông: "nét brush hiển thị thành nhiều hình tròn
 * chồng nối tiếp nhau, tạo cảm giác thiếu liền mạch". Nên nét KHÔNG BAO GIỜ là chuỗi `<circle>`:
 * nó là MỘT path, `stroke-width = 2r`, cap/join bo tròn — đúng cách Photoshop hiển thị vệt cọ.
 *
 * Đi thêm một bước so với SpotOverlay (chỗ đó nối bằng `L`): các đoạn nối bằng CUNG BÉZIER
 * Catmull-Rom. Chuột người run và pointermove lấy mẫu rời rạc, nối thẳng thì mỗi điểm lấy mẫu là
 * một khớp gãy — ở cọ to 60px nhìn thấy rõ. Tiếp tuyến Catmull-Rom tại mỗi điểm là
 * `(p[i+1] − p[i−1]) / 6`, tức đường cong đi QUA mọi điểm đã lấy (không làm trôi nét khỏi tay)
 * mà vẫn liên tục đạo hàm bậc nhất.
 *
 * Một điểm duy nhất (bấm không kéo) trả về `M x y L x y`: subpath dài 0 + linecap round/square
 * là một CHẤM đúng chuẩn SVG. Trả về mỗi `M x y` thì Chrome không vẽ gì — bấm một phát mất tiêu.
 */
export function strokePathD(pts: readonly number[], w: number, h: number): string {
  const n = Math.floor(pts.length / 2);
  if (n === 0) return '';
  const x = (i: number) => pts[2 * Math.min(Math.max(i, 0), n - 1)] * w;
  const y = (i: number) => pts[2 * Math.min(Math.max(i, 0), n - 1) + 1] * h;
  const f = (v: number) => Math.round(v * 10) / 10;
  /* CHẤM: mọi điểm nằm trong 0.05px của điểm đầu ⇒ vẽ dạng subpath dài 0 (`M…L` cùng toạ độ),
     thứ linecap round/square biến thành một chấm đúng chuẩn SVG. Không gộp ca này thì một cú
     BẤM-KHÔNG-KÉO ra một cung bézier dài 0 — Chrome không vẽ gì, và người dùng bấm một phát rồi
     ngồi nhìn màn hình trống. Ca hay gặp nhất là bấm khi đang giữ Shift (nét thẳng luôn có đúng
     hai điểm, nên nhánh `n === 1` một mình không đỡ được). */
  let far = false;
  for (let i = 1; i < n && !far; i += 1) {
    if (Math.abs(x(i) - x(0)) > 0.05 || Math.abs(y(i) - y(0)) > 0.05) far = true;
  }
  if (!far) return `M${f(x(0))} ${f(y(0))}L${f(x(0))} ${f(y(0))}`;
  let d = `M${f(x(0))} ${f(y(0))}`;
  for (let i = 0; i < n - 1; i += 1) {
    const c1x = x(i) + (x(i + 1) - x(i - 1)) / 6;
    const c1y = y(i) + (y(i + 1) - y(i - 1)) / 6;
    const c2x = x(i + 1) - (x(i + 2) - x(i)) / 6;
    const c2y = y(i + 1) - (y(i + 2) - y(i)) / 6;
    d += `C${f(c1x)} ${f(c1y)},${f(c2x)} ${f(c2y)},${f(x(i + 1))} ${f(y(i + 1))}`;
  }
  return d;
}

/* ================================================================================================
 * TẬP KÉO THEO — MỘT cơ chế cho cả "kéo nền mang theo layer bị clip" (vòng 4 · A.1) lẫn
 * "kéo cả nhóm" (A.4).
 *
 * Đại ca bắt đúng một lỗi: chọn layer NỀN của clipping mask rồi kéo thì layer bị clip đứng im,
 * ảnh trượt ra khỏi mặt nạ của chính nó từng khung một. Design Studio đã trả giá y hệt và chữa
 * bằng `carryClipped` (store.ts, `moveGroupItems`/`nudgeSelected`): tập DỜI = tập đang chọn ∪
 * mọi layer clip vào một phần tử của tập. Ta làm cùng tinh thần, gộp luôn thành viên NHÓM, và
 * lặp tới điểm bất động vì ba quan hệ đó móc vào nhau (nền của một chuỗi clip có thể là thành
 * viên của một nhóm, và ngược lại).
 * ============================================================================================== */

/**
 * Layer NỀN mà `layer` (đang bật `clipped`) bị cắt theo: layer THƯỜNG gần nhất phía DƯỚI trong
 * z-order, bỏ qua logo (logo đứng ngoài z-order thường — xem DesignOverlay) và bỏ qua chính các
 * layer clipped khác (một chuỗi clipped liên tiếp cùng cắt theo MỘT nền, đúng Photoshop).
 * Trả null khi không có nền (layer clipped nằm đáy) — khi đó nó render như layer thường.
 */
export function clipBaseOf(layers: readonly DesignLayer[], id: string): DesignLayer | null {
  const ordinary = layers.filter((l) => l.kind !== 'logo');
  const i = ordinary.findIndex((l) => l.id === id);
  if (i < 0 || !ordinary[i].clipped) return null;
  for (let j = i - 1; j >= 0; j--) {
    if (!ordinary[j].clipped) return ordinary[j];
  }
  return null;
}

/**
 * Tập id sẽ DỊCH THEO khi kéo `seedIds` — hạt giống ∪ thành viên cùng nhóm ∪ layer clip vào
 * một phần tử của tập. Layer khoá/ẩn KHÔNG bị loại ở đây: một layer con đang khoá vẫn phải ở
 * yên trong mặt nạ của nó (cùng lý lẽ Design Studio ghi trong `moveGroupItems`); chỗ lọc
 * khoá/ẩn là người gọi, cho đúng layer mà TAY đang cầm.
 */
export function moveSetOf(
  layers: readonly DesignLayer[],
  seedIds: readonly string[],
  /** Nhóm của doc (LAYER-PRO) — có thì «cùng nhóm» gồm cả CÂY CON (thư mục lồng). */
  nhom: readonly DesignGroup[] = [],
): Set<string> {
  const out = new Set(seedIds);
  const byId = new Map(layers.map((l) => [l.id, l]));
  /* Nhóm cha theo id — đi lên có sổ đã thăm để một vòng cha-con trong dữ liệu ngoài không treo. */
  const cha = new Map(nhom.map((g) => [g.id, g.parentId ?? null]));
  const thuocCay = (gidLop: string | null | undefined, goc: ReadonlySet<string>): boolean => {
    const daQua = new Set<string>();
    for (let g = gidLop ?? null; g && !daQua.has(g); g = cha.get(g) ?? null) {
      if (goc.has(g)) return true;
      daQua.add(g);
    }
    return false;
  };
  for (;;) {
    const before = out.size;
    // Cùng nhóm (nhóm trực tiếp + mọi nhóm con của nó).
    const groups = new Set<string>();
    for (const id of out) {
      const g = byId.get(id)?.groupId;
      if (g) groups.add(g);
    }
    for (const l of layers) {
      if (l.groupId && (groups.has(l.groupId) || thuocCay(l.groupId, groups))) out.add(l.id);
    }
    // Clip vào một phần tử của tập.
    for (const l of layers) {
      if (out.has(l.id) || !l.clipped) continue;
      const base = clipBaseOf(layers, l.id);
      if (base && out.has(base.id)) out.add(l.id);
    }
    if (out.size === before) return out;
  }
}

/**
 * Đặt logo vào một neo 3×3 sao cho MÉP logo cách mép khung đúng `pad` (tỉ lệ cạnh ngắn).
 *
 * Vì sao không dùng `placeAt`: ở đây neo là thứ người dùng VỪA BẤM, không phải thứ suy ra từ
 * toạ độ — bấm góc phải-dưới thì file phải lưu "neo br", kể cả khi logo to tới mức tâm nó gần
 * neo khác hơn. Offset quy từ px về chuẩn hoá theo TỪNG TRỤC (dx/W, dy/H) nên đổi khổ khung
 * (crop) logo vẫn cách mép đúng tỉ lệ. Góc lùi cả 2 chiều, cạnh lùi 1 chiều, tâm = 0.
 */
export function logoPlacement(
  anchor: AnchorId,
  pad: number,
  size: number,
  aspect: number,
  frameW: number,
  frameH: number,
): Pick<DesignLayer, 'anchor' | 'dx' | 'dy'> {
  const m = Math.min(frameW, frameH);
  const big = size * m;
  const w = aspect >= 1 ? big : big * aspect;
  const h = aspect >= 1 ? big / aspect : big;
  const padPx = pad * m;
  const hPos = anchor[1]; // l · c · r
  const vPos = anchor[0]; // t · c · b
  const dx = hPos === 'l' ? (padPx + w / 2) / frameW : hPos === 'r' ? -(padPx + w / 2) / frameW : 0;
  const dy = vPos === 't' ? (padPx + h / 2) / frameH : vPos === 'b' ? -(padPx + h / 2) / frameH : 0;
  return { anchor, dx, dy };
}

/* ================================================================================================
 * SHAPE — nguồn hình DUY NHẤT là CATALOG 70 hình (shapeCatalog.ts, feedback Properties C.2).
 * Bộ DEMO_SHAPES 12 hình thời dựng khung đã XOÁ HẲN: picker lẫn Properties đều đọc catalog,
 * doc cũ còn id demo ('rect', 'speech'…) vẫn vẽ được nhờ DEMO_SHAPE_ALIASES bên shapeCatalog.
 * ViewBox thống nhất 0 0 100 100.
 * ============================================================================================== */

export interface ShapeDef {
  id: string;
  label: string;
  path: string;
  /** Hình "khung" chỉ có viền — vẽ `fill:none`, đổi vai trò fill/stroke trong Properties. */
  outlineOnly?: boolean;
}

/**
 * Tra hình để VẼ — catalog 70 hình là nguồn chuẩn; id demo cũ ('rect', 'speech'…) đi qua
 * DEMO_SHAPE_ALIASES nên doc cũ trong RAM/clipboard vẫn vẽ được không sót hình nào
 * ('frame' → 'rectangle' vẫn đúng dáng: fill transparent + strokeW nằm TRÊN layer, không
 * nằm trong ShapeDef). Fallback phần tử đầu catalog giữ khế ước cũ "không bao giờ undefined".
 */
export function shapeById(id: string): ShapeDef {
  return catalogShapeById(id) ?? catalogShapeById(DEMO_SHAPE_ALIASES[id] ?? '') ?? CATALOG_SHAPES[0];
}

/* ================================================================================================
 * DỰNG LAYER MỚI — mặc định của từng loại, một chỗ duy nhất.
 * ============================================================================================== */

let seq = 0;
/** Id cục bộ phiên — đủ cho demo; bản thật dùng id bền trong project file. */
export function nextLayerId(): string {
  seq += 1;
  return `dl_${Date.now().toString(36)}_${seq}`;
}

/** Id nhóm — cùng bài với id layer, tiền tố khác để đọc log không lẫn hai họ. */
export function nextGroupId(): string {
  seq += 1;
  return `dg_${Date.now().toString(36)}_${seq}`;
}

/**
 * MÀU XANH CỦA LOGO — hex lấy nguyên từ `components/Logo.tsx` (hằng `BRIGHT`), tức chính mã
 * trong file artwork của studio, KHÔNG phải token giao diện `--color-brand: #1570ef`.
 *
 * Hai màu này cố tình khác nhau và chính Logo.tsx ghi rõ lý do: "#63C7FA is not #1570EF and
 * must not become it — a brand mark that drifts to match whatever product it is sitting in
 * stops being a brand mark". Đại ca xin "màu xanh của LOGO" cho shape mới, nên lấy màu của
 * dấu hiệu thương hiệu, không lấy màu của nút bấm.
 */
export const BRAND_BLUE = '#63c7fa';
/** Vàng của logo (hằng `YELLOW` bên Logo.tsx) — đi cùng bộ trong bảng màu Design. */
export const BRAND_YELLOW = '#f9ec00';

/* KHÔNG chứa `fx`: BASE là MỘT object hằng bị spread vào mọi layer — nhét fx vào đây là mọi
   layer trỏ chung một khối hiệu ứng, chỉnh bóng layer này layer kia đổi theo. Từng factory
   tự gọi makeEffects() để mỗi layer một khối riêng. */
const BASE: Omit<LayerBase, 'id' | 'name' | 'fx'> = {
  anchor: 'cc',
  dx: 0,
  dy: 0,
  size: 0.3,
  rotation: 0,
  opacity: 1,
  blend: 'normal',
  visible: true,
  locked: false,
};

export function makeText(content: string): TextLayer {
  return {
    ...BASE,
    id: nextLayerId(),
    name: content.length > 18 ? `${content.slice(0, 18)}…` : content,
    kind: 'text',
    content,
    font: 'system-ui',
    weight: 700,
    italic: false,
    color: '#ffffff',
    gradientTo: null,
    gradientAngle: 135,
    strokeW: 0,
    strokeColor: '#000000',
    letterSpacing: 0.05,
    lineHeight: 1.15,
    caseMode: 'none',
    underline: false,
    strike: false,
    align: 'center',
    curve: 0,
    strokePos: 'center',
    /* BÓNG TẮT MẶC ĐỊNH (feedback vòng 4 · A.5: "mọi layer đang tự bật shadow — mặc định phải
       TẮT"). Bộ số vẫn giữ nguyên bộ cũ ('0 2px 12px rgba(0,0,0,.45)'): bật công tắc lên là
       ra đúng cái bóng quen mắt, không phải một cái bóng lạ phải chỉnh lại từ đầu.
       Layer ĐANG CÓ trong ảnh Đại ca làm dở không đổi: `migrateLayer` chỉ đụng layer đời cũ
       CHƯA có `fx`, còn layer đã có fx thì trả nguyên tham chiếu — bóng đang bật vẫn bật. */
    fx: makeEffects({ shadow: { on: false, dy: 2, blur: 12, opacity: 0.45 } }),
    // Pill TẮT mặc định, cùng lý lẽ với bóng (A.5): không hiệu ứng nào tự bật trên layer mới.
    bgPill: makeTextPill(),
    size: 0.5,
  };
}

export function makeImage(src: string, aspect: number): ImageLayer {
  return {
    ...BASE,
    id: nextLayerId(),
    name: 'Ảnh chèn',
    kind: 'image',
    src,
    aspect,
    radius: 8,
    crop: { ...NO_CROP },
    flipH: false,
    flipV: false,
    // Như makeText: bộ số bóng giữ nguyên ('0 6px 24px rgba(0,0,0,.35)'), công tắc TẮT (A.5).
    fx: makeEffects({ shadow: { on: false, dy: 6, blur: 24, opacity: 0.35 } }),
    size: 0.35,
  };
}

/**
 * Default logo: bottom-right anchor, size M = 18% of the short edge, 4.5% margin.
 * `frameW/frameH` give the margin offset for the EXACT frame that is open; with no frame yet, 1×1
 * (square) — the error is only the starting position, and the first anchor press corrects it.
 */
export function makeLogo(src: string, aspect: number, frameW = 1, frameH = 1): LogoLayer {
  const pad = 0.045;
  const size = 0.18;
  return {
    ...BASE,
    id: nextLayerId(),
    name: 'Logo',
    kind: 'logo',
    src,
    aspect,
    ...logoPlacement('br', pad, size, aspect, frameW, frameH),
    size,
    pad,
    watermark: false,
    wmGap: 0.42,
    wmAngle: -30,
    fx: makeEffects(),
  };
}

export function makeShape(shapeId: string): ShapeLayer {
  // Id demo cũ quy về id catalog ngay LÚC TẠO — doc mới chỉ chứa id catalog,
  // alias chỉ còn phục vụ doc cũ đọc lại.
  const id = DEMO_SHAPE_ALIASES[shapeId] ?? shapeId;
  const def = shapeById(id);
  return {
    ...BASE,
    id: nextLayerId(),
    name: def.label,
    kind: 'shape',
    shapeId: id,
    cornerRadius: null,
    // Màu mặc định = XANH CỦA LOGO (vòng 4 · A.2) thay cho vàng hổ phách cũ.
    fill: def.outlineOnly ? 'transparent' : BRAND_BLUE,
    gradientTo: null,
    gradientAngle: 135,
    strokeColor: '#ffffff',
    strokeW: def.outlineOnly ? 3 : 0,
    flipH: false,
    flipV: false,
    fx: makeEffects(),
    size: 0.22,
  };
}

/**
 * LAYER VẼ TRỐNG — "1 layer blank (trong suốt trong layer manager)" đúng nguyên văn.
 *
 * `size/rotation` để nguyên mặc định BASE và không bao giờ được đọc (xem PaintLayer): giữ chúng
 * hợp lệ để mọi hàm cũ duyệt `DesignLayer` không phải biết layer vẽ tồn tại.
 */
export function makePaint(name: string): PaintLayer {
  return { ...BASE, id: nextLayerId(), name, kind: 'paint', strokes: [], fx: makeEffects() };
}

export function makeEmoji(char: string): EmojiLayer {
  return { ...BASE, id: nextLayerId(), name: char, kind: 'emoji', char, fx: makeEffects(), size: 0.14 };
}

/** Standard logo size labels — three marks of `size`; the panel shows an estimated px next to them. */
export const LOGO_SIZE_PRESETS = [
  { id: 'S', size: 0.12 },
  { id: 'M', size: 0.18 },
  { id: 'L', size: 0.25 },
] as const;

/* ================================================================================================
 * STYLE CỦA MỘT LAYER — «bộ mặc» tách khỏi «thân» (F4 copy/paste style + F5 preset, F-CHỐT).
 * ================================================================================================
 * Đại ca làm một cái badge đẹp rồi muốn áp NGUYÊN BỘ bóng+viền+màu+blend+độ mờ sang chục layer
 * khác — đó là F4. Bộ đó lưu thành preset có tên dùng lại giữa các buổi chụp — đó là F5. Cả hai
 * cần cùng một câu trả lời cho câu hỏi "style của một layer GỒM những gì", nên câu trả lời nằm
 * ở đây, MỘT chỗ, cả store lẫn kho preset cùng đọc.
 *
 * Ranh giới cố ý (đúng «Paste Layer Style» của Photoshop): style KHÔNG mang nội dung, vị trí,
 * cỡ, font. Dán style mà chữ nhảy chỗ hay đổi font là phá layout người ta vừa căn — cái được
 * phép đồng nhất là BỀ MẶT, không phải bố cục.
 *
 * `color` là màu CHÍNH: `color` của chữ và `fill` của shape ánh xạ vào cùng một field, nên chép
 * style từ chữ dán sang shape (và ngược lại) màu vẫn theo — bộ ảnh sản phẩm đồng màu là đúng
 * cái việc thật F4 nhắm tới. Layer không có màu chính (ảnh, emoji, vẽ, logo) chỉ cho/nhận phần
 * fx+blend+opacity — không bịa ra một màu không tồn tại.
 * ============================================================================================== */

export interface LayerStyle {
  fx: LayerEffects;
  blend: BlendMode;
  opacity: number;
  /** Độ đặc (LAYER-PRO) — thiếu = style đời trước: dán lên thì GIỮ độ đặc của layer đích. */
  fillOpacity?: number;
  /** Màu chính: text.color / shape.fill — thiếu hẳn = nguồn không có khái niệm màu chính. */
  color?: string;
  /** `null` là MỘT giá trị thật ("màu đơn — xoá gradient khi dán"), khác với thiếu hẳn field. */
  gradientTo?: string | null;
  gradientAngle?: number;
  strokeColor?: string;
  strokeW?: number;
  /** Vị trí nét — chỉ chữ có (ShapeLayer không có field này). */
  strokePos?: StrokePos;
  /** Nền viên-nhộng — chỉ layer chữ đọc; các loại khác giữ nguyên field qua dán. */
  pill?: TextPillFx;
}

/**
 * Chụp style của một layer. `structuredClone` để bản chụp KHÔNG trỏ chung object với layer
 * sống — clipboard/preset mà alias fx của layer thì chỉnh bóng sau khi chép là sửa luôn bản
 * đã chép, đúng cái bẫy mà makeEffects đã thề chặn.
 */
export function styleOf(layer: DesignLayer): LayerStyle {
  const base: LayerStyle = {
    fx: structuredClone(layer.fx),
    blend: layer.blend,
    opacity: layer.opacity,
    /* LUÔN chép (kể cả 1): bản chụp «trước» của hoàn tác dán style đi qua đây — thiếu số này thì
       hoàn tác một cú dán có độ đặc 30 % sẽ để nguyên 30 % trên layer vốn đặc 100 %. */
    fillOpacity: fillOf(layer),
  };
  switch (layer.kind) {
    case 'text':
      return {
        ...base,
        color: layer.color,
        gradientTo: layer.gradientTo,
        gradientAngle: layer.gradientAngle,
        strokeColor: layer.strokeColor,
        strokeW: layer.strokeW,
        // ?? 'center' = đúng nghĩa mọi chỗ đọc đang gán cho strokePos thiếu — không đổi pixel.
        strokePos: layer.strokePos ?? 'center',
        pill: structuredClone(pillOf(layer)),
      };
    case 'shape':
      return {
        ...base,
        color: layer.fill,
        gradientTo: layer.gradientTo,
        gradientAngle: layer.gradientAngle,
        strokeColor: layer.strokeColor,
        strokeW: layer.strokeW,
      };
    // image · logo · emoji · paint: chỉ fx + blend + opacity — xem đầu khối.
    default:
      return base;
  }
}

/**
 * Áp một style lên một layer — trả LAYER MỚI, không đụng bản cũ (cùng luật mọi đường ghi store).
 *
 * KHOAN DUNG CÓ CHỦ ĐÍCH: style có thể đến từ localStorage (preset F5) — dữ liệu NGOÀI, có thể
 * thiếu field hay sai kiểu. `makeEffects`/`makeTextPill` nhận Partial nên fx/pill thiếu field tự
 * được điền mặc định; blend lạ thì giữ blend đang có thay vì ghi một chữ CSS không hiểu (layer
 * biến mất im lặng); opacity không phải số thì giữ nguyên. Một preset hỏng chỉ được phép áp
 * THIẾU, không được phép làm layer hỏng theo.
 *
 * Field kiểu `x ?? layer.x`: style nguồn không có khái niệm đó (chép từ emoji dán vào chữ) thì
 * GIỮ NGUYÊN của layer đích — dán một style không-có-màu không được quyền xoá màu người ta.
 */
export function applyStyle(layer: DesignLayer, style: LayerStyle): DesignLayer {
  const fx = makeEffects({
    shadow: style.fx?.shadow,
    reflection: style.fx?.reflection,
    border: style.fx?.border,
    // Glow (F9) đi CÙNG chuyến với bóng: style chép từ layer đời trước (fx chưa có glow) thì
    // ra bản mặc định TẮT — dán một style không-biết-glow không được để lại quầng cũ.
    glow: style.fx?.glow,
  });
  /* HM-RT-29: bốn hiệu ứng theo hình đi CÙNG chuyến (cùng lẽ glow): style không mang khoá nào thì
     layer đích mất khoá ấy (= tắt). Chỉ gắn khoá có mặt ⇒ dán style đời trước ra fx y hệt trước.
     Lớp VẼ không nhận (bộ vẽ của nó chưa đi đường mặt nạ/hiệu ứng theo hình — nợ HM-RT-29). */
  if (layer.kind !== 'paint') {
    const sf = style.fx;
    // Qua `make*` (nhận Partial): preset ngoài thiếu field chỉ được áp THIẾU, không làm hỏng layer.
    if (sf?.alphaStroke) fx.alphaStroke = makeAlphaStroke(sf.alphaStroke);
    if (sf?.innerShadow) fx.innerShadow = makeInnerShadow(sf.innerShadow);
    if (sf?.overlay) fx.overlay = makeColorOverlay(sf.overlay);
    if (sf?.bevel) fx.bevel = makeBevel(sf.bevel);
  }
  const blend = BLEND_MODES.includes(style.blend) ? style.blend : layer.blend;
  const opacity =
    typeof style.opacity === 'number' ? Math.min(1, Math.max(0, style.opacity)) : layer.opacity;
  /* Độ đặc: style mang số thì áp (1 hay thiếu đều vẽ trùng bit — `fillOf`); style đời trước
     (preset lưu trước LAYER-PRO, không có số) thì GIỮ của layer đích. */
  if (typeof style.fillOpacity === 'number' && Number.isFinite(style.fillOpacity)) {
    layer = { ...layer, fillOpacity: Math.min(1, Math.max(0, style.fillOpacity)) };
  }
  switch (layer.kind) {
    case 'text':
      return {
        ...layer,
        fx,
        blend,
        opacity,
        color: style.color ?? layer.color,
        gradientTo: style.gradientTo !== undefined ? style.gradientTo : layer.gradientTo,
        gradientAngle: style.gradientAngle ?? layer.gradientAngle,
        strokeColor: style.strokeColor ?? layer.strokeColor,
        strokeW: style.strokeW ?? layer.strokeW,
        strokePos: style.strokePos ?? layer.strokePos,
        bgPill: style.pill ? makeTextPill(style.pill) : pillOf(layer),
      };
    case 'shape':
      return {
        ...layer,
        fx,
        blend,
        opacity,
        fill: style.color ?? layer.fill,
        gradientTo: style.gradientTo !== undefined ? style.gradientTo : layer.gradientTo,
        gradientAngle: style.gradientAngle ?? layer.gradientAngle,
        strokeColor: style.strokeColor ?? layer.strokeColor,
        strokeW: style.strokeW ?? layer.strokeW,
      };
    default:
      return { ...layer, fx, blend, opacity };
  }
}

/* ================================================================================================
 * MIGRATE — nâng layer đời trước đợt Properties 31/07 lên model hiện hành.
 *
 * Đời cũ: text có shadow:boolean + allCaps, ảnh có shadow/borderW/borderColor phẳng, shape
 * mang id demo và chưa có cornerRadius/fx. Layer kiểu đó còn sống trong RAM/clipboard của
 * phiên đang mở (store không persist nhưng HMR không đảm bảo xoá sạch) và sau này sẽ quay
 * lại từ project file. Store gọi migrate ở MỌI cửa ngõ dữ liệu vào (addLayer/paste/copy) —
 * hàm phải idempotent + rẻ: layer đã đúng đời trả NGUYÊN THAM CHIẾU, không clone vô ích.
 * ============================================================================================== */

/** Hình dạng CŨ của các field đã thay — chỉ nội bộ migrate, đừng export. */
interface LegacyLayerFields {
  shadow?: boolean;
  allCaps?: boolean;
  borderW?: number;
  borderColor?: string;
}

/**
 * DỌN KÝ TỰ XML KHÔNG NUỐT ĐƯỢC khỏi mọi chuỗi của layer — cửa VÀO của cả app.
 *
 * SỰ CỐ 02/08: dán tiêu đề từ Word (Shift+Enter = U+000B) vào lớp chữ. Màn hình không hiện gì
 * bất thường; tới lúc XUẤT thì tài liệu SVG của `designRender` mang ký tự XML 1.0 cấm, trình
 * duyệt từ chối rasterise, và CẢ LÔ không ra file nào. Sau khi sửa: chỗ Shift+Enter hiện thành
 * xuống dòng THẬT ngay trên ảnh (`white-space: pre` của overlay vẽ nó), tức người dùng thấy đúng
 * thứ mình soạn ở Word, và file xuất khớp màn hình.
 *
 * VÌ SAO CHẶN Ở ĐÂY CHỨ KHÔNG Ở Ô NHẬP: `<textarea>` chỉ là MỘT cửa. Còn bốn cửa nữa — sửa chữ
 * tại chỗ trên ảnh, mở file `.retouchdesign`, dán clipboard chéo phiên, và asset chữ lưu trong
 * localStorage (cửa này nguy nhất: ký tự bẩn sống qua các phiên). `migrateLayer` đã được cả repo
 * coi là cửa ngõ dữ liệu vào, nên đặt ở đây là bịt cả năm bằng một chỗ.
 *
 * Sạch sẵn ⇒ trả NGUYÊN THAM CHIẾU, giữ đúng bất biến idempotent + rẻ của `migrateLayer`.
 */
export function sanitizeLayer<T extends DesignLayer>(raw: T): T {
  const patch: Record<string, string> = {};
  const name = sanitizeForXml(raw.name);
  if (name !== raw.name) patch.name = name;
  if (raw.kind === 'text') {
    const content = sanitizeForXml(raw.content);
    if (content !== raw.content) patch.content = content;
  } else if (raw.kind === 'emoji') {
    const char = sanitizeForXml(raw.char);
    if (char !== raw.char) patch.char = char;
  }
  const keys = Object.keys(patch);
  if (keys.length === 0) return raw;
  /* Không có thông báo nào trên màn hình, và đó là chủ ý: máy tự sửa được thì chặn xuất vì một
     ký tự vô hình là bắt người dùng gánh việc của app. Một dòng cho người sửa sau là đủ. */
  console.warn(
    `[design] Đã dọn ký tự XML không hợp lệ ở lớp «${raw.name}» (trường: ${keys.join(', ')}) — ` +
      'thường do dán từ Word/PDF. Không dọn thì cả lô ảnh không xuất được file nào.',
  );
  return { ...raw, ...patch } as T;
}

export function migrateLayer(raw: DesignLayer): DesignLayer {
  return sanitizeLayer(migrateShape(raw));
}

/** Phần nâng ĐỜI của `migrateLayer` — tách ra để cửa dọn ký tự ở trên bọc được cả 5 nhánh. */
function migrateShape(raw: DesignLayer): DesignLayer {
  const l = raw as DesignLayer & LegacyLayerFields;
  switch (l.kind) {
    case 'text': {
      if (l.fx !== undefined && l.caseMode !== undefined && l.bgPill !== undefined) return raw;
      // Destructure để RỚT field cũ khỏi object mới — không dọn thì shadow/allCaps ma
      // theo structuredClone sống mãi trong clipboard và project file sau này.
      const { shadow, allCaps, ...rest } = l;
      return {
        ...rest,
        caseMode: l.caseMode ?? (allCaps ? 'upper' : 'none'),
        gradientAngle: l.gradientAngle ?? 135,
        // Layers saved before the pill existed get the default (OFF) — not one pixel changes.
        bgPill: l.bgPill ?? makeTextPill(),
        // Bộ số = CSS cứng cũ '0 2px 12px rgba(0,0,0,.45)' — migrate xong không đổi một pixel.
        fx: l.fx ?? makeEffects({ shadow: { on: shadow !== false, dy: 2, blur: 12, opacity: 0.45 } }),
      };
    }
    case 'image': {
      if (l.fx !== undefined) return raw;
      const { shadow, borderW, borderColor, ...rest } = l;
      return {
        ...rest,
        fx: makeEffects({
          // '0 6px 24px rgba(0,0,0,.35)' cũ của ảnh — như trên, giữ nguyên pixel.
          shadow: { on: shadow !== false, dy: 6, blur: 24, opacity: 0.35 },
          // Viền cũ 0 = tắt; giữ borderW>0 làm width, còn tắt thì để width mặc định 2
          // cho lần bật lại đầu tiên có cái mà thấy.
          border: { on: (borderW ?? 0) > 0, width: borderW || 2, color: borderColor ?? '#ffffff' },
        }),
      };
    }
    case 'shape': {
      const shapeId = DEMO_SHAPE_ALIASES[l.shapeId] ?? l.shapeId;
      if (l.fx !== undefined && l.cornerRadius !== undefined && shapeId === l.shapeId) return raw;
      return {
        ...l,
        shapeId,
        cornerRadius: l.cornerRadius ?? null,
        gradientAngle: l.gradientAngle ?? 135,
        fx: l.fx ?? makeEffects(),
      };
    }
    case 'paint': {
      /* `strokes` phải LUÔN là mảng: mọi chỗ đọc gọi thẳng `.length`/`.map`, và layer vẽ sẽ đi
         qua project file (JSON do người khác sinh ra) chứ không chỉ qua factory. Một `undefined`
         lọt vào đây là màn hình trắng, không phải một nét thiếu. */
      const strokes = Array.isArray(l.strokes) ? l.strokes : [];
      if (l.fx !== undefined && strokes === l.strokes) return raw;
      return { ...l, strokes, fx: l.fx ?? makeEffects() };
    }
    // logo + emoji: đời cũ chỉ thiếu fx.
    default:
      return l.fx !== undefined ? raw : { ...l, fx: makeEffects() };
  }
}

/** Migrate cả doc — không layer nào đổi thì trả nguyên tham chiếu doc (khỏi re-render oan). */
export function migrateDoc(doc: DesignDoc): DesignDoc {
  let changed = false;
  const layers = doc.layers.map((l) => {
    const m = migrateLayer(l);
    if (m !== l) changed = true;
    return m;
  });
  // `...doc` chứ không `{ layers }`: doc còn mang `groups` (vòng 4 · A.4), và dựng object mới
  // chỉ với `layers` là mỗi lần copy/paste lại đánh rơi toàn bộ nhóm — im lặng.
  return changed ? { ...doc, layers } : doc;
}
