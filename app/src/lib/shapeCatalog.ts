/**
 * SHAPE CATALOG — trọn bộ 70 shape cho tab Design.
 *
 * SOURCE: geometry copied verbatim from Design Studio
 *   /Users/nguyenle/Documents/Design Studio App/design-studio-v3/src/utils/shapePaths.ts
 * (pure TypeScript, MIT-clean; Boss approved the copy and required all 70 shapes).
 *
 * ĐÃ NỐI VÀO APP (không còn là data chờ):
 *   · design.ts — shapeById/makeShape tra catalog, id demo cũ quy về qua DEMO_SHAPE_ALIASES;
 *   · DesignPanel (ShapePicker) — 8 nhóm có tiêu đề trong một vùng cuộn, dựng bằng
 *     SHAPE_CATEGORIES.map(c => shapesByCategory(c.id));
 *   · DesignOverlay — bo góc động (feedback C.3): getShapePathData(id, w, h, r) cho id
 *     thuộc CORNER_SHAPE_IDS.
 *
 * VÌ SAO GIỮ GENERATOR thay vì bake 70 chuỗi path tĩnh:
 *   1. Feedback C.3 đòi slider bo góc cho shape — bo góc ĐỔI path, chuỗi tĩnh không đáp được.
 *      Design Studio giải đúng bài này bằng generator (type, w, h, cornerRadius) → giữ nguyên.
 *   2. Một nguồn hình học duy nhất: bảng CATALOG_SHAPES bên dưới cũng sinh từ generator
 *      (khung 100×100, bo góc mặc định) nên picker và canvas không bao giờ lệch nhau.
 *
 * BẤT BIẾN (thừa kế từ Design Studio, đã trả giá mới có): mọi path nằm GỌN trong hộp
 * `0,0 → w,h`. Align/snap/clip đều đọc hộp — path thò ra ngoài là hỏng ngầm cả ba.
 * Họ đa giác/sao vì thế nội tiếp ELIP của hộp (rx = w/2, ry = h/2), không nội tiếp
 * đường tròn bán kính w/2 (tròn thì hộp ngang sẽ tràn dọc).
 */

import type { ShapeDef } from './design';

/* ================================================================================================
 * ID + PHÂN NHÓM
 * ============================================================================================== */

/** Giữ nguyên id kebab-case của Design Studio — để đối chiếu code tham chiếu 1:1, khỏi dịch qua lại. */
export type CatalogShapeId =
  | 'rectangle' | 'rounded-rectangle' | 'corner-cut-top-right' | 'chamfer-top' | 'chamfer-diagonal'
  | 'rounded-top' | 'rounded-top-right' | 'rounded-diagonal' | 'squircle' | 'pill'
  | 'circle' | 'ellipse' | 'half-circle' | 'arch' | 'triangle' | 'right-triangle' | 'diamond' | 'line'
  | 'pentagon' | 'hexagon' | 'heptagon' | 'octagon' | 'nonagon' | 'decagon'
  | 'trapezoid' | 'parallelogram' | 'parallelogram-reverse'
  | 'star' | 'star-4' | 'star-6' | 'star-8' | 'burst' | 'sparkle'
  | 'arrow' | 'arrow-left' | 'arrow-up' | 'arrow-down' | 'arrow-double-h'
  | 'chevron' | 'arrow-bent' | 'arrow-uturn' | 'arrow-pentagon'
  | 'speech-bubble' | 'callout' | 'bubble-round' | 'thought-bubble' | 'caption'
  | 'cloud-puffy' | 'cloud-soft'
  | 'heart' | 'heart-round' | 'heart-pointed' | 'drop' | 'leaf' | 'blob' | 'flower-5' | 'flower-6'
  | 'pennant' | 'ribbon' | 'bookmark' | 'cylinder' | 'document' | 'manual-input'
  | 'gear-8' | 'gear-12' | 'asterisk-6' | 'cross' | 'quatrefoil' | 'crescent' | 'wave';

export type ShapeCategoryId =
  | 'basic' | 'polygon' | 'star' | 'arrow' | 'speech' | 'heart' | 'banner' | 'misc';

export interface ShapeCategory {
  id: ShapeCategoryId;
  label: string;
  label_en: string;
}

/**
 * 8 nhóm cho picker — gộp lại từ 14 nhóm lẻ của Design Studio (nhiều nhóm bên đó chỉ có
 * 2–3 hình, dựng picker sẽ vụn). Thứ tự = thứ tự hiện trong picker: hay dùng trước.
 */
export const SHAPE_CATEGORIES: readonly ShapeCategory[] = [
  { id: 'basic',   label: 'Hình học',          label_en: 'Basic' },
  { id: 'polygon', label: 'Đa giác',           label_en: 'Polygons' },
  { id: 'star',    label: 'Sao',               label_en: 'Stars' },
  { id: 'arrow',   label: 'Mũi tên',           label_en: 'Arrows' },
  { id: 'speech',  label: 'Thoại & mây',       label_en: 'Speech & clouds' },
  { id: 'heart',   label: 'Tim & tự nhiên',    label_en: 'Hearts & organic' },
  { id: 'banner',  label: 'Băng rôn & lưu đồ', label_en: 'Banners & flowchart' },
  { id: 'misc',    label: 'Khác',              label_en: 'Misc' },
];

/**
 * ShapeDef của app (design.ts) + phần catalog cần thêm. `extends` để compiler BẢO ĐẢM
 * mọi mục catalog nhét vừa chỗ nào đang nhận ShapeDef — khỏi phải nhớ bằng đầu.
 * Không có field `viewBox`: toàn bộ path sinh ở khung 100×100 nên viewBox luôn là
 * "0 0 100 100" mặc định của app.
 */
export interface CatalogShapeDef extends ShapeDef {
  id: CatalogShapeId;
  label_en: string;
  category: ShapeCategoryId;
}

/* ================================================================================================
 * HELPER HÌNH HỌC — port nguyên từ Design Studio, đổi tên biến = 0.
 * ============================================================================================== */

/**
 * Làm tròn 6 chữ số thập phân: chuỗi ngắn dễ đọc mà sai lệch < 1e-6 px so với node gốc.
 * Object.is bắt riêng -0 vì String(-0) ra "0" nhưng toán tử so sánh thì -0 === 0 — tránh "-0" lọt vào path.
 */
const f = (v: number): string => {
  const r = Math.round(v * 1e6) / 1e6;
  return Object.is(r, -0) ? '0' : String(r);
};

const P = (x: number, y: number) => `${f(x)},${f(y)}`;

/** Đa giác kín qua dãy điểm. */
const poly = (pts: Array<[number, number]>): string =>
  `M${pts.map(([x, y]) => P(x, y)).join(' L')} Z`;

/** n-giác đều NỘI TIẾP ELIP (xem bất biến đầu file), đỉnh đầu ở đỉnh hộp, thuận kim đồng hồ. */
const ngon = (cx: number, cy: number, rx: number, ry: number, sides: number): string => {
  const pts: Array<[number, number]> = [];
  for (let i = 0; i < sides; i++) {
    const a = (i * 2 * Math.PI) / sides - Math.PI / 2;
    pts.push([cx + rx * Math.cos(a), cy + ry * Math.sin(a)]);
  }
  return poly(pts);
};

/** Sao n cánh, đỉnh ngoài đầu tiên ở trên cùng, thuận kim đồng hồ. */
const starPoly = (
  cx: number, cy: number, rx: number, ry: number, points: number, innerRatio: number,
): string => {
  const pts: Array<[number, number]> = [];
  for (let i = 0; i < points * 2; i++) {
    const a = (i * Math.PI) / points - Math.PI / 2;
    const k = i % 2 === 0 ? 1 : innerRatio;
    pts.push([cx + rx * k * Math.cos(a), cy + ry * k * Math.sin(a)]);
  }
  return poly(pts);
};

/** Elip kín, vẽ thuận kim đồng hồ từ điểm cực trái. */
const ellipsePath = (cx: number, cy: number, rx: number, ry: number): string =>
  `M${P(cx - rx, cy)} A${f(rx)},${f(ry)} 0 0 1 ${P(cx + rx, cy)}` +
  ` A${f(rx)},${f(ry)} 0 0 1 ${P(cx - rx, cy)} Z`;

/** Elip xoay `deg` độ — dùng cho cánh hoa. */
const rotatedEllipsePath = (
  cx: number, cy: number, rx: number, ry: number, deg: number,
): string => {
  const rad = (deg * Math.PI) / 180;
  const dx = rx * Math.cos(rad);
  const dy = rx * Math.sin(rad);
  const a = `${f(rx)},${f(ry)} ${f(deg)} 0 1`;
  return (
    `M${P(cx - dx, cy - dy)} A${a} ${P(cx + dx, cy + dy)}` +
    ` A${a} ${P(cx - dx, cy - dy)} Z`
  );
};

/**
 * Chữ nhật bo 4 góc riêng [trên-trái, trên-phải, dưới-phải, dưới-trái], thuận kim đồng hồ.
 * Cung tròn — cùng hình học với `CanvasRenderingContext2D.roundRect()`, nên sau này engine
 * xuất ảnh vẽ lại bằng canvas sẽ khớp từng px.
 */
const roundedRectPath = (
  w: number, h: number, radii: [number, number, number, number],
): string => {
  // Kẹp bán kính ≤ nửa cạnh ngắn: bo quá nửa cạnh thì hai cung chồng nhau, path tự cắt.
  const max = Math.min(Math.abs(w), Math.abs(h)) / 2;
  const [tl, tr, br, bl] = radii.map((r) => Math.max(0, Math.min(r, max))) as [
    number, number, number, number,
  ];
  let d = `M${P(tl, 0)}`;
  d += ` L${P(w - tr, 0)}`;
  if (tr > 0) d += ` A${f(tr)},${f(tr)} 0 0 1 ${P(w, tr)}`;
  d += ` L${P(w, h - br)}`;
  if (br > 0) d += ` A${f(br)},${f(br)} 0 0 1 ${P(w - br, h)}`;
  d += ` L${P(bl, h)}`;
  if (bl > 0) d += ` A${f(bl)},${f(bl)} 0 0 1 ${P(0, h - bl)}`;
  d += ` L${P(0, tl)}`;
  if (tl > 0) d += ` A${f(tl)},${f(tl)} 0 0 1 ${P(tl, 0)}`;
  return `${d} Z`;
};

/** Cubic Bézier: `C c1 c2 end`. */
const C = (
  c1x: number, c1y: number, c2x: number, c2y: number, x: number, y: number,
) => ` C${P(c1x, c1y)} ${P(c2x, c2y)} ${P(x, y)}`;

/** Bánh răng `teeth` răng đầu phẳng. */
const gearPath = (
  cx: number, cy: number, outer: number, inner: number, teeth: number,
): string => {
  const step = (2 * Math.PI) / teeth;
  const halfTooth = step * 0.19;
  const shoulder = step * 0.1;
  const pts: Array<[number, number]> = [];
  const at = (r: number, a: number): [number, number] => [
    cx + r * Math.cos(a),
    cy + r * Math.sin(a),
  ];
  for (let i = 0; i < teeth; i++) {
    const a = i * step - Math.PI / 2;
    pts.push(at(outer, a - halfTooth));
    pts.push(at(outer, a + halfTooth));
    pts.push(at(inner, a + halfTooth + shoulder));
    pts.push(at(inner, a + step - halfTooth - shoulder));
  }
  return poly(pts);
};

/** Mây 4 bướu đáy phẳng, phủ kín hộp. */
const cloudPath = (w: number, h: number): string =>
  `M${P(w * 0.08, h * 0.98)}` +
  C(w * -0.01, h * 0.7, w * 0.05, h * 0.44, w * 0.24, h * 0.47) +
  C(w * 0.26, h * 0.14, w * 0.56, h * 0.05, w * 0.63, h * 0.35) +
  C(w * 0.74, h * 0.22, w * 0.94, h * 0.28, w * 0.9, h * 0.53) +
  C(w * 1.02, h * 0.62, w * 1.0, h * 0.9, w * 0.92, h * 0.98) +
  ' Z';

/** Elip NGƯỢC kim đồng hồ — nối sau path thuận chiều thì thành lỗ thủng (quy tắc nonzero). */
const holePath = (cx: number, cy: number, rx: number, ry: number): string =>
  `M${P(cx - rx, cy)} A${f(rx)},${f(ry)} 0 0 0 ${P(cx + rx, cy)}` +
  ` A${f(rx)},${f(ry)} 0 0 0 ${P(cx - rx, cy)} Z`;

/* ================================================================================================
 * BO GÓC — phục vụ feedback C.3 (slider bo góc cho shape).
 * ============================================================================================== */

/** Bo góc mặc định theo loại — giữ nguyên con số Design Studio để hình trông giống bản gốc. */
export const getDefaultCornerRadius = (id: CatalogShapeId, w: number, h: number): number => {
  const m = Math.min(w, h);
  if (id === 'rectangle') return 0;
  if (id === 'rounded-rectangle') return Math.round(m * 0.15);
  return Math.round(m * 0.25);
};

/** Các shape mà hình học ĐỔI theo cornerRadius — UI chỉ hiện slider bo góc cho bộ này. */
export const CORNER_SHAPE_IDS: readonly CatalogShapeId[] = [
  'rectangle',
  'rounded-rectangle',
  'rounded-top',
  'rounded-top-right',
  'rounded-diagonal',
  'corner-cut-top-right',
  'chamfer-top',
  'chamfer-diagonal',
];

/**
 * Tim gốc vẽ trong hộp 32×32; scale được NƯỚNG thẳng vào toạ độ (không scale node),
 * vì scale node sẽ nhân luôn độ dày viền, toạ độ gradient và blur/offset của bóng.
 */
export const HEART_BOX = 32;

/* ================================================================================================
 * GENERATOR — port nguyên `getShapePathData` của Design Studio.
 * Không có nhánh default: id là union kín, thiếu case nào compiler báo ngay (hàm phải trả string).
 * ============================================================================================== */

export const getShapePathData = (
  id: CatalogShapeId,
  width: number,
  height: number,
  cornerRadius?: number,
): string => {
  const w = width;
  const h = height;
  const m = Math.min(w, h);
  const cx = w / 2;
  const cy = h / 2;
  const r = cornerRadius ?? getDefaultCornerRadius(id, w, h);

  switch (id) {
    /* ------------------------------------------------------------ chữ nhật */
    case 'rectangle':
      return roundedRectPath(w, h, [r, r, r, r]);
    case 'rounded-rectangle':
      return roundedRectPath(w, h, [r, r, r, r]);
    case 'rounded-top':
      return roundedRectPath(w, h, [r, r, 0, 0]);
    case 'rounded-top-right':
      return roundedRectPath(w, h, [0, r, 0, 0]);
    case 'rounded-diagonal':
      return roundedRectPath(w, h, [0, r, 0, r]);

    // Chuỗi legacy của Design Studio — giữ nguyên từng ký tự để hình khớp bản gốc.
    case 'corner-cut-top-right':
      return `M0,0 L${Math.max(0, w - r)},0 L${w},${Math.min(h, r)} L${w},${h} L0,${h} Z`;
    case 'chamfer-top':
      return `M${Math.min(w / 2, r)},0 L${Math.max(w / 2, w - r)},0 L${w},${Math.min(h, r)} L${w},${h} L0,${h} L0,${Math.min(h, r)} Z`;
    case 'chamfer-diagonal':
      return `M0,0 L${Math.max(0, w - r)},0 L${w},${Math.min(h, r)} L${w},${h} L${Math.min(w, r)},${h} L0,${Math.max(0, h - r)} Z`;

    case 'squircle':
      return (
        `M${P(cx, 0)}` +
        C(w * 0.86, 0, w, h * 0.14, w, cy) +
        C(w, h * 0.86, w * 0.86, h, cx, h) +
        C(w * 0.14, h, 0, h * 0.86, 0, cy) +
        C(0, h * 0.14, w * 0.14, 0, cx, 0) +
        ' Z'
      );
    case 'pill':
      return roundedRectPath(w, h, [m / 2, m / 2, m / 2, m / 2]);

    /* --------------------------------------------------------------- tròn */
    case 'circle':
    case 'ellipse':
      return ellipsePath(cx, cy, w / 2, h / 2);
    case 'half-circle':
      return `M${P(0, h)} A${f(w / 2)},${f(h)} 0 0 1 ${P(w, h)} Z`;
    case 'arch':
      return (
        `M${P(0, h)} L${P(0, h * 0.5)}` +
        ` A${f(w / 2)},${f(h * 0.5)} 0 0 1 ${P(w, h * 0.5)}` +
        ` L${P(w, h)} Z`
      );

    /* ------------------------------------------------------------ tam giác */
    case 'triangle':
      // Tam giác cân phủ kín hộp. Bản cũ là RegularPolygon bán kính h/1.5 → thò ra
      // ngoài hộp ~0.077*h cả 3 phía (Design Studio đã sửa, ta thừa kế bản đã sửa).
      return poly([
        [cx, 0],
        [w, h],
        [0, h],
      ]);
    case 'right-triangle':
      return `M0,0 L0,${h} L${w},${h} Z`;
    case 'diamond':
      return ngon(cx, cy, w / 2, h / 2, 4);

    /* ------------------------------------------------------------- đa giác */
    case 'pentagon':
      return ngon(cx, cy, w / 2, h / 2, 5);
    case 'hexagon':
      return ngon(cx, cy, w / 2, h / 2, 6);
    case 'octagon':
      return ngon(cx, cy, w / 2, h / 2, 8);
    case 'heptagon':
      return ngon(cx, cy, w / 2, h / 2, 7);
    case 'nonagon':
      return ngon(cx, cy, w / 2, h / 2, 9);
    case 'decagon':
      return ngon(cx, cy, w / 2, h / 2, 10);
    case 'trapezoid':
      return `M${w * 0.2},0 L${w * 0.8},0 L${w},${h} L0,${h} Z`;
    case 'parallelogram':
      return `M${w * 0.2},0 L${w},0 L${w * 0.8},${h} L0,${h} Z`;
    case 'parallelogram-reverse':
      return poly([
        [0, 0],
        [w * 0.8, 0],
        [w, h],
        [w * 0.2, h],
      ]);

    /* ----------------------------------------------------------------- sao */
    case 'star':
      // Nội tiếp elip hộp như star-4/6/8 — bản cũ ry = w/2 làm đỉnh trên/dưới tràn hộp.
      return starPoly(cx, cy, w / 2, h / 2, 5, 0.5);
    case 'star-4':
      return starPoly(cx, cy, w / 2, h / 2, 4, 0.34);
    case 'star-6':
      return starPoly(cx, cy, w / 2, h / 2, 6, 0.56);
    case 'star-8':
      return starPoly(cx, cy, w / 2, h / 2, 8, 0.62);
    case 'burst': {
      const spikes = 12;
      const pts: Array<[number, number]> = [];
      for (let i = 0; i < spikes * 2; i++) {
        const a = (i * Math.PI) / spikes - Math.PI / 2;
        const outer = i % 4 === 0 ? 1 : 0.86; // gai dài ngắn xen kẽ cho tự nhiên
        const k = i % 2 === 0 ? outer : 0.66;
        pts.push([cx + (w / 2) * k * Math.cos(a), cy + (h / 2) * k * Math.sin(a)]);
      }
      return poly(pts);
    }
    case 'sparkle': {
      const ax = w * 0.13;
      const ay = h * 0.13;
      return (
        `M${P(cx, 0)}` +
        ` Q${P(cx + ax, cy - ay)} ${P(w, cy)}` +
        ` Q${P(cx + ax, cy + ay)} ${P(cx, h)}` +
        ` Q${P(cx - ax, cy + ay)} ${P(0, cy)}` +
        ` Q${P(cx - ax, cy - ay)} ${P(cx, 0)} Z`
      );
    }

    /* ------------------------------------------------------------- mũi tên */
    case 'arrow':
      return `M0,${h * 0.35} L${w * 0.6},${h * 0.35} L${w * 0.6},0 L${w},${h * 0.5} L${w * 0.6},${h} L${w * 0.6},${h * 0.65} L0,${h * 0.65} Z`;
    case 'arrow-left':
      return poly([
        [w, h * 0.35],
        [w * 0.4, h * 0.35],
        [w * 0.4, 0],
        [0, h * 0.5],
        [w * 0.4, h],
        [w * 0.4, h * 0.65],
        [w, h * 0.65],
      ]);
    case 'arrow-up':
      return poly([
        [w * 0.35, h],
        [w * 0.35, h * 0.4],
        [0, h * 0.4],
        [cx, 0],
        [w, h * 0.4],
        [w * 0.65, h * 0.4],
        [w * 0.65, h],
      ]);
    case 'arrow-down':
      return poly([
        [w * 0.35, 0],
        [w * 0.35, h * 0.6],
        [0, h * 0.6],
        [cx, h],
        [w, h * 0.6],
        [w * 0.65, h * 0.6],
        [w * 0.65, 0],
      ]);
    case 'arrow-double-h':
      return poly([
        [0, cy],
        [w * 0.25, 0],
        [w * 0.25, h * 0.3],
        [w * 0.75, h * 0.3],
        [w * 0.75, 0],
        [w, cy],
        [w * 0.75, h],
        [w * 0.75, h * 0.7],
        [w * 0.25, h * 0.7],
        [w * 0.25, h],
      ]);
    case 'chevron':
      return poly([
        [0, 0],
        [w * 0.62, 0],
        [w, cy],
        [w * 0.62, h],
        [0, h],
        [w * 0.38, cy],
      ]);
    case 'arrow-bent':
      return poly([
        [0, h],
        [0, h * 0.25],
        [w * 0.6, h * 0.25],
        [w * 0.6, 0],
        [w, h * 0.4],
        [w * 0.6, h * 0.8],
        [w * 0.6, h * 0.55],
        [w * 0.3, h * 0.55],
        [w * 0.3, h],
      ]);
    case 'arrow-uturn':
      return (
        `M${P(w * 0.06, h * 0.42)}` +
        ` A${f(w * 0.44)},${f(h * 0.42)} 0 0 1 ${P(w * 0.94, h * 0.42)}` +
        ` L${P(w * 0.94, h)} L${P(w * 0.78, h)} L${P(w * 0.78, h * 0.42)}` +
        ` A${f(w * 0.28)},${f(h * 0.26)} 0 0 0 ${P(w * 0.22, h * 0.42)}` +
        ` L${P(w * 0.22, h * 0.72)} L${P(w * 0.28, h * 0.72)}` +
        ` L${P(w * 0.14, h)} L${P(0, h * 0.72)} L${P(w * 0.06, h * 0.72)} Z`
      );
    case 'arrow-pentagon':
      return poly([
        [0, 0],
        [w * 0.68, 0],
        [w, cy],
        [w * 0.68, h],
        [0, h],
      ]);

    /* -------------------------------------------------------------- lưu đồ */
    case 'cylinder': {
      const ry = h * 0.13;
      return (
        `M${P(0, ry)} A${f(w / 2)},${f(ry)} 0 0 1 ${P(w, ry)}` +
        ` L${P(w, h - ry)} A${f(w / 2)},${f(ry)} 0 0 1 ${P(0, h - ry)} Z ` +
        ellipsePath(cx, ry, w / 2, ry)
      );
    }
    case 'document':
      return (
        `M${P(0, 0)} L${P(w, 0)} L${P(w, h * 0.84)}` +
        C(w * 0.74, h * 1.04, w * 0.26, h * 0.64, 0, h * 0.84) +
        ' Z'
      );
    case 'manual-input':
      return poly([
        [0, h * 0.26],
        [w, 0],
        [w, h],
        [0, h],
      ]);

    /* ------------------------------------------------------ bong bóng thoại */
    case 'speech-bubble':
      return `M0,${h * 0.1} Q0,0 ${w * 0.1},0 L${w * 0.9},0 Q${w},0 ${w},${h * 0.1} L${w},${h * 0.7} Q${w},${h * 0.8} ${w * 0.9},${h * 0.8} L${w * 0.3},${h * 0.8} L${w * 0.1},${h} L${w * 0.2},${h * 0.8} L${w * 0.1},${h * 0.8} Q0,${h * 0.8} 0,${h * 0.7} Z`;
    case 'callout':
      return `M${w / 2},${h} L${w * 0.4},${h * 0.7} L${w * 0.1},${h * 0.7} Q0,${h * 0.7} 0,${h * 0.6} L0,${h * 0.1} Q0,0 ${w * 0.1},0 L${w * 0.9},0 Q${w},0 ${w},${h * 0.1} L${w},${h * 0.6} Q${w},${h * 0.7} ${w * 0.9},${h * 0.7} L${w * 0.6},${h * 0.7} Z`;
    case 'bubble-round': {
      // MỘT nét liền: vòng elip đường dài rồi mới tới đuôi — hai path rời sẽ hở khe khi stroke.
      const rx = w / 2;
      const ry = h * 0.4;
      const at = (deg: number): [number, number] => [
        cx + rx * Math.cos((deg * Math.PI) / 180),
        ry + ry * Math.sin((deg * Math.PI) / 180),
      ];
      const [p1x, p1y] = at(100);
      const [p2x, p2y] = at(82);
      return (
        `M${P(p1x, p1y)} A${f(rx)},${f(ry)} 0 1 1 ${P(p2x, p2y)}` +
        ` L${P(w * 0.3, h)} Z`
      );
    }
    case 'thought-bubble':
      return (
        cloudPath(w, h * 0.72) +
        ' ' +
        ellipsePath(w * 0.28, h * 0.85, w * 0.075, h * 0.055) +
        ' ' +
        ellipsePath(w * 0.14, h * 0.96, w * 0.05, h * 0.037)
      );
    case 'caption': {
      const bh = h * 0.78;
      const rr = Math.min(w, bh) * 0.12;
      return (
        `M${P(rr, 0)} L${P(w - rr, 0)} A${f(rr)},${f(rr)} 0 0 1 ${P(w, rr)}` +
        ` L${P(w, bh - rr)} A${f(rr)},${f(rr)} 0 0 1 ${P(w - rr, bh)}` +
        ` L${P(w * 0.58, bh)} L${P(w * 0.46, h)} L${P(w * 0.42, bh)}` +
        ` L${P(rr, bh)} A${f(rr)},${f(rr)} 0 0 1 ${P(0, bh - rr)}` +
        ` L${P(0, rr)} A${f(rr)},${f(rr)} 0 0 1 ${P(rr, 0)} Z`
      );
    }

    /* ----------------------------------------------------------------- mây */
    case 'cloud-puffy':
      return cloudPath(w, h);
    case 'cloud-soft':
      // Hai thuỳ lớn mượt, đáy bo — êm hơn cloud-puffy.
      return (
        `M${P(w * 0.24, h)}` +
        C(w * 0.06, h, w * -0.02, h * 0.78, w * 0.1, h * 0.62) +
        C(w * 0.04, h * 0.32, w * 0.34, h * 0.1, w * 0.54, h * 0.28) +
        C(w * 0.78, h * 0.08, w * 1.04, h * 0.3, w * 0.92, h * 0.56) +
        C(w * 1.04, h * 0.74, w * 0.96, h, w * 0.76, h) +
        ' Z'
      );

    /* ----------------------------------------------------------------- tim */
    case 'heart': {
      // Artwork gốc 32×32, nướng thẳng vào w/h thật (xem chú thích HEART_BOX).
      const sx = w / HEART_BOX;
      const sy = h / HEART_BOX;
      const X = (v: number) => v * sx;
      const Y = (v: number) => v * sy;
      return (
        `M${P(X(16), Y(28.261))}` +
        C(X(16), Y(28.261), X(2), Y(20.335), X(2), Y(11.215)) +
        C(X(2), Y(1.859), X(15.159), Y(0.816), X(16), Y(10.761)) +
        C(X(16.84), Y(0.818), X(30), Y(1.858), X(30), Y(11.215)) +
        C(X(30), Y(20.335), X(16), Y(28.261), X(16), Y(28.261)) +
        ' Z'
      );
    }
    case 'heart-round':
      return (
        `M${P(cx, h)}` +
        C(w * 0.02, h * 0.66, 0, h * 0.36, 0, h * 0.26) +
        C(0, h * 0.02, w * 0.34, h * -0.05, cx, h * 0.24) +
        C(w * 0.66, h * -0.05, w, h * 0.02, w, h * 0.26) +
        C(w, h * 0.36, w * 0.98, h * 0.66, cx, h) +
        ' Z'
      );
    case 'heart-pointed':
      return (
        `M${P(cx, h)}` +
        C(w * 0.28, h * 0.72, 0, h * 0.46, 0, h * 0.28) +
        C(0, h * 0.06, w * 0.3, h * -0.02, cx, h * 0.2) +
        C(w * 0.7, h * -0.02, w, h * 0.06, w, h * 0.28) +
        C(w, h * 0.46, w * 0.72, h * 0.72, cx, h) +
        ' Z'
      );

    /* ------------------------------------------------------------- băng rôn */
    case 'pennant':
      return (
        poly([
          [0, 0],
          [w * 0.14, 0],
          [w * 0.14, h],
          [0, h],
        ]) +
        ' ' +
        poly([
          [w * 0.14, h * 0.04],
          [w, h * 0.3],
          [w * 0.14, h * 0.56],
        ])
      );
    case 'ribbon':
      return poly([
        [0, 0],
        [w, 0],
        [w * 0.84, h * 0.5],
        [w, h],
        [0, h],
        [w * 0.16, h * 0.5],
      ]);
    case 'bookmark':
      return (
        `M${P(0, h * 0.08)} A${f(w * 0.08)},${f(h * 0.08)} 0 0 1 ${P(w * 0.08, 0)}` +
        ` L${P(w * 0.92, 0)} A${f(w * 0.08)},${f(h * 0.08)} 0 0 1 ${P(w, h * 0.08)}` +
        ` L${P(w, h)} L${P(cx, h * 0.74)} L${P(0, h)} Z`
      );

    /* ------------------------------------------------------------ giọt nước */
    case 'drop':
      return (
        `M${P(cx, 0)}` +
        C(w * 0.72, h * 0.22, w, h * 0.44, w, h * 0.62) +
        C(w, h * 0.84, w * 0.78, h, cx, h) +
        C(w * 0.22, h, 0, h * 0.84, 0, h * 0.62) +
        C(0, h * 0.44, w * 0.28, h * 0.22, cx, 0) +
        ' Z'
      );
    case 'leaf':
      return (
        `M${P(0, h)} A${f(w)},${f(h)} 0 0 1 ${P(w, 0)}` +
        ` A${f(w)},${f(h)} 0 0 1 ${P(0, h)} Z`
      );
    case 'blob':
      return (
        `M${P(w * 0.38, 0)}` +
        C(w * 0.72, h * -0.02, w, h * 0.16, w, h * 0.44) +
        C(w, h * 0.62, w * 0.82, h * 0.66, w * 0.74, h * 0.78) +
        C(w * 0.66, h * 0.92, w * 0.62, h, w * 0.44, h) +
        C(w * 0.24, h, w * 0.06, h * 0.88, w * 0.12, h * 0.66) +
        C(w * 0.18, h * 0.46, w * -0.04, h * 0.36, 0, h * 0.2) +
        C(w * 0.03, h * 0.06, w * 0.2, h * 0.01, w * 0.38, 0) +
        ' Z'
      );

    /* ------------------------------------------------------------ bánh răng */
    case 'gear-8':
      return gearPath(cx, cy, m / 2, m * 0.34, 8);
    case 'gear-12':
      return (
        gearPath(cx, cy, m / 2, m * 0.36, 12) +
        ' ' +
        holePath(cx, cy, m * 0.16, m * 0.16)
      );

    /* -------------------------------------------------------------- hoa thị */
    case 'asterisk-6': {
      // MỘT outline: 6 cánh đầu phẳng gặp nhau trên đường phân giác.
      const t = m * 0.115; // nửa bề rộng cánh
      const armL = Math.sqrt(Math.max(0, (m / 2) ** 2 - t * t));
      const inner = 2 * t; // t / sin(30°)
      const pts: Array<[number, number]> = [];
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3 - Math.PI / 2;
        const ux = Math.cos(a);
        const uy = Math.sin(a);
        const px = -uy;
        const py = ux;
        pts.push([cx + armL * ux - t * px, cy + armL * uy - t * py]);
        pts.push([cx + armL * ux + t * px, cy + armL * uy + t * py]);
        const b = a + Math.PI / 6;
        pts.push([cx + inner * Math.cos(b), cy + inner * Math.sin(b)]);
      }
      return poly(pts);
    }
    case 'cross':
      return poly([
        [w * 0.35, 0],
        [w * 0.65, 0],
        [w * 0.65, h * 0.35],
        [w, h * 0.35],
        [w, h * 0.65],
        [w * 0.65, h * 0.65],
        [w * 0.65, h],
        [w * 0.35, h],
        [w * 0.35, h * 0.65],
        [0, h * 0.65],
        [0, h * 0.35],
        [w * 0.35, h * 0.35],
      ]);

    /* ------------------------------------------------------------------ hoa */
    case 'flower-5':
    case 'flower-6': {
      const petals = id === 'flower-5' ? 5 : 6;
      const R = m / 2;
      const parts: string[] = [];
      for (let i = 0; i < petals; i++) {
        const deg = (i * 360) / petals - 90;
        const rad = (deg * Math.PI) / 180;
        const d = R * 0.58;
        parts.push(
          rotatedEllipsePath(
            cx + d * Math.cos(rad),
            cy + d * Math.sin(rad),
            R * 0.42,
            R * 0.27,
            deg,
          ),
        );
      }
      parts.push(ellipsePath(cx, cy, R * 0.3, R * 0.3));
      return parts.join(' ');
    }

    /* ------------------------------------------------------------ trừu tượng */
    case 'quatrefoil': {
      // Dựng cổ điển: hình vuông + nửa đường tròn trên mỗi cạnh.
      const a = m / 2;
      const k = a / 2;
      const arc = `A${f(k)},${f(k)} 0 0 1 `;
      return (
        `M${P(cx - k, cy - k)} ${arc}${P(cx + k, cy - k)}` +
        ` ${arc}${P(cx + k, cy + k)}` +
        ` ${arc}${P(cx - k, cy + k)}` +
        ` ${arc}${P(cx - k, cy - k)} Z`
      );
    }
    case 'crescent':
      return (
        `M${P(cx, 0)} A${f(w / 2)},${f(h / 2)} 0 1 0 ${P(cx, h)}` +
        ` A${f(w * 0.34)},${f(h * 0.36)} 0 1 1 ${P(cx, 0)} Z`
      );
    case 'wave':
      return (
        `M${P(0, h * 0.3)}` +
        C(w * 0.24, h * -0.02, w * 0.26, h * 0.62, cx, h * 0.3) +
        C(w * 0.74, h * -0.02, w * 0.76, h * 0.62, w, h * 0.3) +
        ` L${P(w, h * 0.7)}` +
        C(w * 0.76, h * 1.02, w * 0.74, h * 0.38, cx, h * 0.7) +
        C(w * 0.26, h * 1.02, w * 0.24, h * 0.38, 0, h * 0.7) +
        ' Z'
      );

    /* --------------------------------------------------------------- đường */
    case 'line':
      return `M0,${h / 2} L${w},${h / 2}`;
  }
};

/* ================================================================================================
 * BẢNG CATALOG — nhãn Việt + Anh + nhóm cho từng shape.
 *
 * Dùng Record<CatalogShapeId, …> thay vì mảng: thiếu id nào (hoặc gõ thừa id lạ) là
 * compiler báo NGAY, không cần chờ chạy test đếm 70. Thứ tự khai báo = thứ tự trong nhóm
 * khi dựng picker (Object.keys giữ thứ tự chèn với key chuỗi).
 * ============================================================================================== */

interface ShapeInfo {
  label: string;
  label_en: string;
  category: ShapeCategoryId;
  /** Hình chỉ có nét (không diện tích tô) — picker/canvas vẽ stroke, không fill. */
  outlineOnly?: boolean;
}

const SHAPE_INFO: Record<CatalogShapeId, ShapeInfo> = {
  /* --- Hình học (18) --- */
  'rectangle':            { label: 'Chữ nhật',          label_en: 'Rectangle',            category: 'basic' },
  'rounded-rectangle':    { label: 'Chữ nhật bo góc',   label_en: 'Rounded rectangle',    category: 'basic' },
  'corner-cut-top-right': { label: 'Cắt góc phải trên', label_en: 'Corner cut top right', category: 'basic' },
  'chamfer-top':          { label: 'Vát hai góc trên',  label_en: 'Chamfer top',          category: 'basic' },
  'chamfer-diagonal':     { label: 'Vát góc chéo',      label_en: 'Chamfer diagonal',     category: 'basic' },
  'rounded-top':          { label: 'Bo hai góc trên',   label_en: 'Rounded top',          category: 'basic' },
  'rounded-top-right':    { label: 'Bo góc phải trên',  label_en: 'Rounded top right',    category: 'basic' },
  'rounded-diagonal':     { label: 'Bo góc chéo',       label_en: 'Rounded diagonal',     category: 'basic' },
  'squircle':             { label: 'Vuông tròn',        label_en: 'Squircle',             category: 'basic' },
  'pill':                 { label: 'Viên nhộng',        label_en: 'Pill',                 category: 'basic' },
  'circle':               { label: 'Tròn',              label_en: 'Circle',               category: 'basic' },
  'ellipse':              { label: 'Elip',              label_en: 'Ellipse',              category: 'basic' },
  'half-circle':          { label: 'Bán nguyệt',        label_en: 'Half circle',          category: 'basic' },
  'arch':                 { label: 'Vòm cửa',           label_en: 'Arch',                 category: 'basic' },
  'triangle':             { label: 'Tam giác',          label_en: 'Triangle',             category: 'basic' },
  'right-triangle':       { label: 'Tam giác vuông',    label_en: 'Right triangle',       category: 'basic' },
  'diamond':              { label: 'Thoi',              label_en: 'Diamond',              category: 'basic' },
  'line':                 { label: 'Đường kẻ',          label_en: 'Line',                 category: 'basic', outlineOnly: true },

  /* --- Đa giác (9) --- */
  'pentagon':              { label: 'Ngũ giác',       label_en: 'Pentagon',              category: 'polygon' },
  'hexagon':               { label: 'Lục giác',       label_en: 'Hexagon',               category: 'polygon' },
  'heptagon':              { label: 'Thất giác',      label_en: 'Heptagon',              category: 'polygon' },
  'octagon':               { label: 'Bát giác',       label_en: 'Octagon',               category: 'polygon' },
  'nonagon':               { label: 'Cửu giác',       label_en: 'Nonagon',               category: 'polygon' },
  'decagon':               { label: 'Thập giác',      label_en: 'Decagon',               category: 'polygon' },
  'trapezoid':             { label: 'Hình thang',     label_en: 'Trapezoid',             category: 'polygon' },
  'parallelogram':         { label: 'Bình hành',      label_en: 'Parallelogram',         category: 'polygon' },
  'parallelogram-reverse': { label: 'Bình hành ngược', label_en: 'Parallelogram reverse', category: 'polygon' },

  /* --- Sao (6) --- */
  'star':    { label: 'Sao 5 cánh', label_en: 'Star',        category: 'star' },
  'star-4':  { label: 'Sao 4 cánh', label_en: '4-point star', category: 'star' },
  'star-6':  { label: 'Sao 6 cánh', label_en: '6-point star', category: 'star' },
  'star-8':  { label: 'Sao 8 cánh', label_en: '8-point star', category: 'star' },
  'burst':   { label: 'Tia nổ',     label_en: 'Burst',       category: 'star' },
  'sparkle': { label: 'Lấp lánh',   label_en: 'Sparkle',     category: 'star' },

  /* --- Mũi tên (9) --- */
  'arrow':          { label: 'Mũi tên phải',     label_en: 'Arrow right',    category: 'arrow' },
  'arrow-left':     { label: 'Mũi tên trái',     label_en: 'Arrow left',     category: 'arrow' },
  'arrow-up':       { label: 'Mũi tên lên',      label_en: 'Arrow up',       category: 'arrow' },
  'arrow-down':     { label: 'Mũi tên xuống',    label_en: 'Arrow down',     category: 'arrow' },
  'arrow-double-h': { label: 'Mũi tên hai đầu',  label_en: 'Double arrow',   category: 'arrow' },
  'chevron':        { label: 'Mũi nhọn',         label_en: 'Chevron',        category: 'arrow' },
  'arrow-bent':     { label: 'Mũi tên gấp khúc', label_en: 'Bent arrow',     category: 'arrow' },
  'arrow-uturn':    { label: 'Mũi tên quay đầu', label_en: 'U-turn arrow',   category: 'arrow' },
  'arrow-pentagon': { label: 'Mũi tên ngũ giác', label_en: 'Pentagon arrow', category: 'arrow' },

  /* --- Thoại & mây (7) --- */
  'speech-bubble':  { label: 'Thoại vuông',         label_en: 'Speech bubble',  category: 'speech' },
  'callout':        { label: 'Thoại chú thích',     label_en: 'Callout',        category: 'speech' },
  'bubble-round':   { label: 'Thoại tròn',          label_en: 'Round bubble',   category: 'speech' },
  'thought-bubble': { label: 'Bong bóng suy nghĩ',  label_en: 'Thought bubble', category: 'speech' },
  'caption':        { label: 'Phụ đề',              label_en: 'Caption',        category: 'speech' },
  'cloud-puffy':    { label: 'Mây bồng',            label_en: 'Puffy cloud',    category: 'speech' },
  'cloud-soft':     { label: 'Mây mềm',             label_en: 'Soft cloud',     category: 'speech' },

  /* --- Tim & tự nhiên (8) --- */
  'heart':         { label: 'Tim',        label_en: 'Heart',         category: 'heart' },
  'heart-round':   { label: 'Tim tròn',   label_en: 'Round heart',   category: 'heart' },
  'heart-pointed': { label: 'Tim nhọn',   label_en: 'Pointed heart', category: 'heart' },
  'drop':          { label: 'Giọt nước',  label_en: 'Drop',          category: 'heart' },
  'leaf':          { label: 'Lá',         label_en: 'Leaf',          category: 'heart' },
  'blob':          { label: 'Đốm mềm',    label_en: 'Blob',          category: 'heart' },
  'flower-5':      { label: 'Hoa 5 cánh', label_en: '5-petal flower', category: 'heart' },
  'flower-6':      { label: 'Hoa 6 cánh', label_en: '6-petal flower', category: 'heart' },

  /* --- Băng rôn & lưu đồ (6) --- */
  'pennant':      { label: 'Cờ đuôi nheo',    label_en: 'Pennant',      category: 'banner' },
  'ribbon':       { label: 'Ruy băng',        label_en: 'Ribbon',       category: 'banner' },
  'bookmark':     { label: 'Đánh dấu trang',  label_en: 'Bookmark',     category: 'banner' },
  'cylinder':     { label: 'Hình trụ',        label_en: 'Cylinder',     category: 'banner' },
  'document':     { label: 'Tài liệu',        label_en: 'Document',     category: 'banner' },
  'manual-input': { label: 'Nhập tay',        label_en: 'Manual input', category: 'banner' },

  /* --- Khác (7) --- */
  'gear-8':     { label: 'Bánh răng 8',  label_en: '8-tooth gear',  category: 'misc' },
  'gear-12':    { label: 'Bánh răng 12', label_en: '12-tooth gear', category: 'misc' },
  'asterisk-6': { label: 'Hoa thị',      label_en: 'Asterisk',      category: 'misc' },
  'cross':      { label: 'Chữ thập',     label_en: 'Cross',         category: 'misc' },
  'quatrefoil': { label: 'Bốn thuỳ',     label_en: 'Quatrefoil',    category: 'misc' },
  'crescent':   { label: 'Trăng khuyết', label_en: 'Crescent',      category: 'misc' },
  'wave':       { label: 'Sóng',         label_en: 'Wave',          category: 'misc' },
};

/**
 * 70 shape ở dạng ShapeDef của app — path sinh MỘT lần lúc nạp module, khung 100×100,
 * bo góc mặc định. Picker vẽ thẳng bộ này; layer đổi bo góc thì gọi lại getShapePathData.
 */
export const CATALOG_SHAPES: readonly CatalogShapeDef[] = (
  Object.keys(SHAPE_INFO) as CatalogShapeId[]
).map((id) => {
  const info = SHAPE_INFO[id];
  const def: CatalogShapeDef = {
    id,
    label: info.label,
    label_en: info.label_en,
    category: info.category,
    path: getShapePathData(id, 100, 100),
  };
  if (info.outlineOnly) def.outlineOnly = true;
  return def;
});

/** Tra shape theo id — không thấy trả undefined để caller tự quyết fallback (khác demo cũ). */
export function catalogShapeById(id: string): CatalogShapeDef | undefined {
  return CATALOG_SHAPES.find((s) => s.id === id);
}

/** Danh sách shape của một nhóm, đúng thứ tự khai báo — picker dựng từng section bằng hàm này. */
export function shapesByCategory(category: ShapeCategoryId): CatalogShapeDef[] {
  return CATALOG_SHAPES.filter((s) => s.category === category);
}

/**
 * Map id bộ demo 12 hình cũ (đã xoá khỏi design.ts) → id catalog. makeShape/shapeById
 * (design.ts) đi qua map này nên doc lưu từ phiên demo vẫn vẽ đủ hình, không sót cái nào.
 * Riêng 'frame' → 'rectangle' vẫn giữ đúng hình: fill 'transparent' + strokeW nằm
 * TRÊN ShapeLayer (design.ts makeShape đã set), không nằm trong ShapeDef.
 */
export const DEMO_SHAPE_ALIASES: Readonly<Record<string, CatalogShapeId>> = {
  rect: 'rectangle',
  round: 'rounded-rectangle',
  circle: 'circle',
  pill: 'pill',
  triangle: 'triangle',
  diamond: 'diamond',
  star: 'star',
  heart: 'heart',
  arrow: 'arrow',
  hexagon: 'hexagon',
  speech: 'speech-bubble',
  frame: 'rectangle',
};
