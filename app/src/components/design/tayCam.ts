/**
 * CHROME TUYỂN CHỌN THEO TOKEN SKY ENGINE — khung chọn, tay nắm, tay xoay, tay cắt.
 *
 * Fabric tự vẽ khung/tay cầm bằng bộ màu mặc định của nó (xanh nhạt `rgb(178,204,255)`, ô vuông
 * 13 px, trong suốt). Lệnh Đại ca: «sau khi làm nhớ chỉnh UI những mục đó cho đồng bộ với UI của
 * SKY Engine». Nên mọi thứ thư viện tự vẽ ở đây đọc TOKEN THẬT của `index.css` (`docs/LUAT-GIAO-DIEN.md`
 * §MAU + §Q6): viền `--color-brand`, tay nắm tròn 12 px nền `--color-surface` viền brand + bóng
 * ≈ `--shadow-flat`, hover 40 %, chọn phụ 70 %, dark/light tự theo vì đọc `getComputedStyle` lúc
 * chạy — bản DOM cũ dùng đúng cặp class `border-brand bg-surface shadow-flat size-3 rounded-full`.
 *
 * KHÔNG dùng `Control` scale mặc định của Fabric: model của tab này không có `scaleX/scaleY` —
 * cỡ là MỘT số `size` (cạnh lớn theo cạnh ngắn khung, chữ thì ra fontSize). Tay nắm góc vì thế
 * mang `actionHandler` riêng: `size = size0 · dist/dist0` kẹp [0,03; 1,5] (C.5), ghi STORE, store
 * đổi thì đối tượng tự cập nhật. Xoay dùng `rotationWithSnapping` của Fabric với `snapAngle 15° /
 * snapThreshold 3°` — đúng luật C.6. Tay cắt (D.22): 4 mép thanh 24×4 + 4 góc 14 px, delta quy
 * về trục cục bộ (quay ngược rotation) rồi `applyCrop` ở phía gọi.
 */
import type { Control as ControlT, Transform, TransformActionHandler } from 'fabric';

import { cropOf, type CropRect } from '../../lib/design';
import {
  apMaTran,
  datGoc,
  gocHop,
  maTranPhoiCanh,
  nghiengKeoMep,
  nghiengOf,
  phoiCanhTacDung,
  type Diem,
  type GocId,
  type MepNghieng,
  type PhoiCanh,
} from '../../lib/designBienDoi';
import { hexToRgba } from '../../lib/designCss';
import type { DoiTuongSky } from './doiTuong';
import type { FabricMod } from './napFabric';

export interface Token {
  brand: string;
  brand70: string;
  brand40: string;
  surface: string;
  hairline: string;
}

/** Đọc token lúc chạy — dark/light/`data-theme` đều qua đây, không hex nào gõ tay ngoài dự phòng. */
export function docToken(): Token {
  const cs = getComputedStyle(document.documentElement);
  const doc = (ten: string, duPhong: string): string => cs.getPropertyValue(ten).trim() || duPhong;
  const brand = doc('--color-brand', '#1570ef');
  return {
    brand,
    brand70: hexToRgba(brand, 0.7),
    brand40: hexToRgba(brand, 0.4),
    surface: doc('--color-surface', '#ffffff'),
    hairline: doc('--color-hairline', '#e6eaf0'),
  };
}

/** Cỡ tay nắm: `size-3` = 12 px (tay nắm cũ), `rounded-full`. */
export const CO_TAY_NAM = 12;

/**
 * TỪ ĐIỂN CON TRỎ CỦA APP (05/09, mũi rà đồng bộ). Fabric trả tên TÁM HƯỚNG — `nw-resize`,
 * `e-resize`… — đúng hướng nhưng SAI TIẾNG: bốn chỗ khác trong app cùng vẽ tay nắm góc
 * (`CropOverlay`, `CollageCanvas`, `WatermarkStage`, khung watermark của `VideoPlayer`) đều nói
 * `nwse-resize` / `nesw-resize`, và §Q9 ghi đúng bộ ấy. Dịch TÊN ở đây, không tính lại góc —
 * phép xoay tên theo rotation vẫn là của thư viện.
 */
const TIENG_CON_TRO: Record<string, string> = {
  'nw-resize': 'nwse-resize',
  'se-resize': 'nwse-resize',
  'ne-resize': 'nesw-resize',
  'sw-resize': 'nesw-resize',
  'n-resize': 'ns-resize',
  's-resize': 'ns-resize',
  'e-resize': 'ew-resize',
  'w-resize': 'ew-resize',
};

type ConTro = ControlT['cursorStyleHandler'];

/** Bọc một `cursorStyleHandler` của Fabric để nó nói tiếng app. `not-allowed` đi thẳng qua. */
const theoTiengApp = (goc: ConTro): ConTro => (e, control, obj, toaDo) => {
  const ten = goc(e, control, obj, toaDo);
  return TIENG_CON_TRO[ten] ?? ten;
};

/** Áp bộ màu/cỡ chrome lên một đối tượng — gọi ở mỗi lượt đồng bộ (token có thể đổi theo theme). */
export function apKieuChrome(obj: { set(o: Record<string, unknown>): unknown }, tk: Token): void {
  obj.set({
    borderColor: tk.brand,
    cornerColor: tk.surface,
    cornerStrokeColor: tk.brand,
    cornerStyle: 'circle',
    cornerSize: CO_TAY_NAM,
    touchCornerSize: 24,
    transparentCorners: false,
    borderScaleFactor: 1,
    borderOpacityWhenMoving: 1,
    padding: 0,
    snapAngle: 15,
    snapThreshold: 3,
  });
}

type CtxVe = CanvasRenderingContext2D;
type DoiTuongVe = { cornerColor: string; cornerStrokeColor: string; cornerSize: number; getTotalAngle(): number };

/** Tay nắm TRÒN: nền surface, viền brand 1 px, bóng ≈ `--shadow-flat` (0 1px 2px + 0 2px 6px −2px). */
function veTayTron(this: ControlT, ctx: CtxVe, left: number, top: number, so: { cornerSize?: number; cornerColor?: string; cornerStrokeColor?: string } | undefined, obj: DoiTuongVe): void {
  const size = so?.cornerSize ?? obj.cornerSize;
  ctx.save();
  ctx.translate(left, top);
  ctx.beginPath();
  ctx.arc(0, 0, size / 2, 0, Math.PI * 2);
  ctx.shadowColor = 'rgba(16,24,40,0.14)';
  ctx.shadowBlur = 4;
  ctx.shadowOffsetY = 1;
  ctx.fillStyle = so?.cornerColor ?? obj.cornerColor;
  ctx.fill();
  ctx.shadowColor = 'rgba(0,0,0,0)';
  ctx.lineWidth = 1;
  ctx.strokeStyle = so?.cornerStrokeColor ?? obj.cornerStrokeColor;
  ctx.stroke();
  ctx.restore();
}

/** Thanh mép cắt 24×4 brand, bo tròn — xoay theo góc layer. */
function veThanhMep(ngang: boolean) {
  return function (this: ControlT, ctx: CtxVe, left: number, top: number, so: { cornerStrokeColor?: string } | undefined, obj: DoiTuongVe): void {
    ctx.save();
    ctx.translate(left, top);
    ctx.rotate((obj.getTotalAngle() * Math.PI) / 180);
    ctx.fillStyle = so?.cornerStrokeColor ?? obj.cornerStrokeColor;
    ctx.beginPath();
    if (ngang) ctx.roundRect(-12, -2, 24, 4, 2);
    else ctx.roundRect(-2, -12, 4, 24, 2);
    ctx.fill();
    ctx.restore();
  };
}

/** Góc cắt: ô 14 px `rounded-nub` (4) viền 2 px brand, nền surface. */
function veGocCat(this: ControlT, ctx: CtxVe, left: number, top: number, so: { cornerColor?: string; cornerStrokeColor?: string } | undefined, obj: DoiTuongVe): void {
  ctx.save();
  ctx.translate(left, top);
  ctx.rotate((obj.getTotalAngle() * Math.PI) / 180);
  ctx.beginPath();
  ctx.roundRect(-7, -7, 14, 14, 4);
  ctx.fillStyle = so?.cornerColor ?? obj.cornerColor;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = so?.cornerStrokeColor ?? obj.cornerStrokeColor;
  ctx.stroke();
  ctx.restore();
}

export interface GoiTayCam {
  /** Đổi cỡ layer (tay nắm góc). */
  doiCo(id: string, size: number): void;
  /** Kéo mép/góc cắt — `next` là bốn lề mới CHƯA kẹp, phía gọi `applyCrop`. */
  cat(id: string, next: CropRect): void;
  /** Kéo mép nghiêng (BIEN-DOI) — góc mới (độ) + TÂM mới trên khung (px); phía gọi `placeAt`. */
  nghieng(id: string, skewX: number, skewY: number, cx: number, cy: number): void;
  /** Kéo góc phối cảnh (BIEN-DOI) — phối cảnh mới đã kiểm lồi. */
  phoiCanh(id: string, pc: PhoiCanh): void;
}

const kep = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

/** Bộ tay cầm thường: 4 góc đổi cỡ + tay xoay cách đỉnh 30 px có vạch nối. */
export function taoTayCamThuong(F: FabricMod, goi: GoiTayCam): Record<string, ControlT> {
  const { Control, controlsUtils } = F;
  const khoiDau = new WeakMap<Transform, { size0: number; dist0: number }>();
  const doiCo: TransformActionHandler = (_e, transform, x, y) => {
    const t = transform.target as unknown as DoiTuongSky;
    const c = transform.target.getCenterPoint();
    let k0 = khoiDau.get(transform);
    if (!k0) {
      k0 = { size0: t.layer.size, dist0: Math.max(1, Math.hypot(transform.ex - c.x, transform.ey - c.y)) };
      khoiDau.set(transform, k0);
    }
    const next = kep((k0.size0 * Math.hypot(x - c.x, y - c.y)) / k0.dist0, 0.03, 1.5);
    if (Math.abs(next - t.layer.size) < 1e-4) return false;
    goi.doiCo(t.skyId, next);
    return true;
  };
  const goc = (x: number, y: number): ControlT =>
    new Control({
      x,
      y,
      actionHandler: doiCo,
      cursorStyleHandler: theoTiengApp(controlsUtils.scaleCursorStyleHandler),
      actionName: 'scale',
      render: veTayTron,
    });
  return {
    tl: goc(-0.5, -0.5),
    tr: goc(0.5, -0.5),
    br: goc(0.5, 0.5),
    bl: goc(-0.5, 0.5),
    mtr: new Control({
      x: 0,
      y: -0.5,
      offsetY: -30,
      withConnection: true,
      actionName: 'rotate',
      actionHandler: controlsUtils.rotationWithSnapping,
      /* `rotationStyleHandler` trả thẳng `control.cursorStyle`, và mặc định của Fabric là
         `crosshair` — trong app này `crosshair` nghĩa là VẼ / LẤY MÀU (ColorPicker, CurveEditor,
         HealOverlay). Tay xoay là thứ CẦM LÊN, nên nó lấy `grab`, cặp với `moveCursor: grabbing`
         mà canvas đã đặt (§Q9: move/grabbing/nwse/nesw/ew/ns). */
      cursorStyle: 'grab',
      cursorStyleHandler: controlsUtils.rotationStyleHandler,
      render: veTayTron,
    }),
  };
}

/** Bộ tay cắt (FREE CROP D.22): 4 mép + 4 góc; không có tay xoay/đổi cỡ trong lúc cắt. */
export function taoTayCamCat(F: FabricMod, goi: GoiTayCam): Record<string, ControlT> {
  const { Control, controlsUtils } = F;
  const khoiDau = new WeakMap<Transform, { crop0: CropRect; boxW: number; boxH: number; rot: number }>();
  const catMep = (mep: string): TransformActionHandler => (_e, transform, x, y) => {
    const t = transform.target as unknown as DoiTuongSky;
    const l = t.layer;
    if (l.kind !== 'image') return false;
    let k0 = khoiDau.get(transform);
    if (!k0) {
      k0 = { crop0: { ...cropOf(l) }, boxW: t.width, boxH: t.height, rot: l.rotation };
      khoiDau.set(transform, k0);
    }
    /* Quy delta con trỏ về TRỤC CỤC BỘ (quay ngược rotation): kéo «mép phải» của ảnh nghiêng
       30° đi theo cạnh nghiêng đó. px khung → tỉ lệ ẢNH GỐC: hộp đang hiện chỉ là phần giữ lại. */
    const a = (-k0.rot * Math.PI) / 180;
    const ddx = x - transform.ex;
    const ddy = y - transform.ey;
    const lx = ddx * Math.cos(a) - ddy * Math.sin(a);
    const ly = ddx * Math.sin(a) + ddy * Math.cos(a);
    const kw = Math.max(0.02, 1 - k0.crop0.l - k0.crop0.r);
    const kh = Math.max(0.02, 1 - k0.crop0.t - k0.crop0.b);
    const fx2 = (lx / k0.boxW) * kw;
    const fy2 = (ly / k0.boxH) * kh;
    const next: CropRect = { ...k0.crop0 };
    if (mep.includes('l')) next.l = k0.crop0.l + fx2;
    if (mep.includes('r')) next.r = k0.crop0.r - fx2;
    if (mep.includes('t')) next.t = k0.crop0.t + fy2;
    if (mep.includes('b')) next.b = k0.crop0.b - fy2;
    goi.cat(t.skyId, next);
    return true;
  };
  const mep = (k: string, x: number, y: number, ngang: boolean): ControlT =>
    new Control({
      x,
      y,
      actionHandler: catMep(k),
      cursorStyleHandler: theoTiengApp(controlsUtils.scaleSkewCursorStyleHandler),
      actionName: 'crop',
      render: veThanhMep(ngang),
      sizeX: ngang ? 24 : 8,
      sizeY: ngang ? 8 : 24,
    });
  const goc = (k: string, x: number, y: number): ControlT =>
    new Control({
      x,
      y,
      actionHandler: catMep(k),
      cursorStyleHandler: theoTiengApp(controlsUtils.scaleCursorStyleHandler),
      actionName: 'crop',
      render: veGocCat,
      sizeX: 14,
      sizeY: 14,
    });
  return {
    ml: mep('l', -0.5, 0, false),
    mr: mep('r', 0.5, 0, false),
    mt: mep('t', 0, -0.5, true),
    mb: mep('b', 0, 0.5, true),
    tl: goc('tl', -0.5, -0.5),
    tr: goc('tr', 0.5, -0.5),
    br: goc('br', 0.5, 0.5),
    bl: goc('bl', -0.5, 0.5),
  };
}

/* ================================================================================================
 * TAY CẦM BIẾN ĐỔI (BIEN-DOI) — nghiêng (4 tay giữa mép) · phối cảnh (4 tay góc tự do)
 * ============================================================================================== */

type DoiTuongMaTran = DoiTuongSky & {
  calcTransformMatrix(): number[];
  getViewportTransform(): number[];
};

/**
 * Điểm cục bộ CHƯA phối cảnh (px, gốc tâm) → điểm màn hình của canvas Fabric: qua phối cảnh của layer
 * (nếu có), rồi ma trận đối tượng (dời · xoay · nghiêng), rồi viewport. Tay cầm vì thế nằm ĐÚNG trên mép/
 * góc đã biến đổi — không nằm trên hộp bao như tay nắm mặc định của Fabric với vật bị nghiêng.
 */
function diemManHinh(F: FabricMod, o: DoiTuongMaTran, lx: number, ly: number): InstanceType<FabricMod['Point']> {
  const pc = phoiCanhTacDung(o.layer);
  let p: Diem = { x: lx, y: ly };
  if (pc) {
    const q = apMaTran(maTranPhoiCanh(pc, o.width, o.height), lx, ly);
    p = { x: q.x, y: q.y };
  }
  const m = F.util.multiplyTransformMatrices(
    o.getViewportTransform() as Parameters<FabricMod['util']['multiplyTransformMatrices']>[0],
    o.calcTransformMatrix() as Parameters<FabricMod['util']['multiplyTransformMatrices']>[0],
  );
  return F.util.transformPoint(new F.Point(p.x, p.y), m);
}

/** Bốn tay NGHIÊNG ở giữa bốn mép: t/b trượt mép ngang (skewX), l/r trượt mép dọc (skewY). Alt = đối xứng. */
export function taoTayCamNghieng(F: FabricMod, goi: GoiTayCam): Record<string, ControlT> {
  const { Control } = F;
  const khoiDau = new WeakMap<Transform, { skew0: Diem; w: number; h: number; rot: number; cx: number; cy: number }>();
  const keo = (mep: MepNghieng): TransformActionHandler => (e, transform, x, y) => {
    const t = transform.target as unknown as DoiTuongSky;
    let k0 = khoiDau.get(transform);
    if (!k0) {
      k0 = { skew0: nghiengOf(t.layer), w: t.width, h: t.height, rot: t.layer.rotation, cx: t.left, cy: t.top };
      khoiDau.set(transform, k0);
    }
    const a = (k0.rot * Math.PI) / 180;
    const cos = Math.cos(a);
    const sin = Math.sin(a);
    const ddx = x - transform.ex;
    const ddy = y - transform.ey;
    // Quãng đi DỌC mép, đo trong hệ đã xoay: mép ngang dọc trục x cục bộ, mép dọc dọc trục y.
    const d = mep === 't' || mep === 'b' ? ddx * cos + ddy * sin : -ddx * sin + ddy * cos;
    const r = nghiengKeoMep(mep, k0.skew0, k0.w, k0.h, d, !!(e as MouseEvent).altKey, phoiCanhTacDung(t.layer));
    const cx = k0.cx + r.doiTam.x * cos - r.doiTam.y * sin;
    const cy = k0.cy + r.doiTam.x * sin + r.doiTam.y * cos;
    goi.nghieng(t.skyId, Math.round(r.skewX * 100) / 100, Math.round(r.skewY * 100) / 100, cx, cy);
    return true;
  };
  const tay = (mep: MepNghieng, lx: number, ly: number): ControlT =>
    new Control({
      x: lx,
      y: ly,
      actionHandler: keo(mep),
      actionName: 'skew',
      cursorStyle: mep === 't' || mep === 'b' ? 'ew-resize' : 'ns-resize',
      render: veTayTron,
      positionHandler: (_dim, _m, obj) => {
        const o = obj as unknown as DoiTuongMaTran;
        return diemManHinh(F, o, (lx * o.width), (ly * o.height));
      },
    });
  return {
    mt: tay('t', 0, -0.5),
    mb: tay('b', 0, 0.5),
    ml: tay('l', -0.5, 0),
    mr: tay('r', 0.5, 0),
  };
}

/** Bốn tay PHỐI CẢNH ở bốn góc: mỗi góc dời tự do (Photoshop Distort); cú kéo làm tứ giác xoắn bị bỏ qua. */
export function taoTayCamPhoiCanh(F: FabricMod, goi: GoiTayCam): Record<string, ControlT> {
  const { Control } = F;
  const keo = (goc: GocId): TransformActionHandler => (_e, transform, x, y) => {
    const t = transform.target as unknown as DoiTuongMaTran;
    const inv = F.util.invertTransform(t.calcTransformMatrix() as Parameters<FabricMod['util']['invertTransform']>[0]);
    const p = F.util.transformPoint(new F.Point(x, y), inv);
    const moi = datGoc(t.layer.phoiCanh, goc, { x: p.x, y: p.y }, t.width, t.height);
    if (!moi) return false;
    goi.phoiCanh(t.skyId, moi);
    return true;
  };
  const tay = (goc: GocId, i: number): ControlT =>
    new Control({
      x: i === 0 || i === 3 ? -0.5 : 0.5,
      y: i < 2 ? -0.5 : 0.5,
      actionHandler: keo(goc),
      actionName: 'perspective',
      cursorStyle: 'grab',
      render: veTayTron,
      positionHandler: (_dim, _m, obj) => {
        const o = obj as unknown as DoiTuongMaTran;
        const pc = o.layer.phoiCanh;
        const g = gocHop(o.width, o.height)[i];
        // Góc CHƯA phối cảnh + độ dời đã lưu (kể cả khi tứ giác chưa «tác dụng» vì mới một góc 0).
        const d = pc ? pc[goc] : { x: 0, y: 0 };
        const m = F.util.multiplyTransformMatrices(
          o.getViewportTransform() as Parameters<FabricMod['util']['multiplyTransformMatrices']>[0],
          o.calcTransformMatrix() as Parameters<FabricMod['util']['multiplyTransformMatrices']>[0],
        );
        return F.util.transformPoint(new F.Point(g.x + d.x * o.width, g.y + d.y * o.height), m);
      },
    });
  return { tl: tay('tl', 0), tr: tay('tr', 1), br: tay('br', 2), bl: tay('bl', 3) };
}

/**
 * Tứ giác ĐÃ biến đổi của một đối tượng trên màn hình canvas (4 điểm, tl · tr · br · bl) — `CanvasSky`
 * vẽ viền này thay khung hộp bao của Fabric khi layer nghiêng/phối cảnh (khung hộp bao nói dối về hình).
 */
export function tuGiacManHinh(F: FabricMod, obj: DoiTuongSky): Array<{ x: number; y: number }> {
  const o = obj as DoiTuongMaTran;
  return gocHop(o.width, o.height).map((g) => {
    const p = diemManHinh(F, o, g.x, g.y);
    return { x: p.x, y: p.y };
  });
}
