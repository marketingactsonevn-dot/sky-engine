/**
 * BẢY LỚP ĐỐI TƯỢNG FABRIC CỦA TAB THIẾT KẾ — mỗi loại `DesignLayer` một lớp con, MỘT `_render`.
 *
 * ==============================================================================================
 * LUẬT CHUNG
 * ==============================================================================================
 *   · MODEL LÀ NGUỒN SỰ THẬT. Đối tượng Fabric chỉ là hình chiếu của một `DesignLayer` + khung
 *     `{w,h}`: `capNhat(layer, khung, fxK)` đổ số từ model vào (`left/top` = `layerCenter`, cỡ =
 *     `layerBoxPx`/đo chữ, `angle` = rotation, `opacity`, blend → `globalCompositeOperation`).
 *     Không đối tượng nào ghi ngược model; `CanvasSky` nghe sự kiện Fabric rồi ghi STORE, store
 *     đổi thì `dongBo` gọi lại `capNhat`. Layer trong store bất biến nên `obj.layer !== layer` là
 *     phép «có gì đổi không» rẻ nhất; `giongHinh` lọc thêm ca chỉ đổi vị trí để khỏi đo lại chữ /
 *     làm bẩn cache 60 lần/giây trong một cú kéo.
 *   · HIỆU ỨNG VẼ TRONG `_render`, KHÔNG dùng `shadow` của Fabric: Fabric chỉ có MỘT bóng/đối
 *     tượng, còn model có bóng + quầng + bóng nước + pill + viền. Bốn hàm ở `hieuUng.ts` gánh, và
 *     `_getCacheCanvasDimensions` được nới đúng lề để cache không xén bóng.
 *   · MẶT NẠ = CHÍNH LỚP NÀY với `laMatNa = true`: `dongBo` dựng một bản thứ hai của layer NỀN,
 *     `absolutePositioned`, gán làm `clipPath` cho layer bị cắt. Fabric render clipPath qua
 *     `drawObject(forClipping)` (fill đen, không nét) rồi `destination-in` ⇒ mặt nạ là ALPHA THẬT
 *     của glyph/emoji/chữ cong/path — hết lệch hit-area (63,7 % pixel ngoài glyph) và hết «hai bộ vẽ».
 *   · `chuanBi(s?)` là bước bất đồng bộ duy nhất: nạp ảnh nguồn, dựng bitmap cọ (vân ráp qua SVG
 *     độc lập). Màn hình gọi rồi `requestRenderAll`; đường xuất `await` trước khi `renderAll`.
 *
 * ĐƠN VỊ: toạ độ cục bộ = px KHUNG (cảnh), gốc ở tâm đối tượng, chưa xoay. CTM của ctx mang thang
 * retina/zoom/multiplier và góc xoay — `hieuUng.ts` tự đọc CTM cho phần bóng.
 */
import type { TCacheCanvasDimensions } from 'fabric';

import {
  cropOf,
  fillOf,
  layerBoxPx,
  layerCenter,
  pillOf,
  shapeById,
  sizePx,
  type BlendMode,
  type DesignLayer,
  type EmojiLayer,
  type ImageLayer,
  type LogoLayer,
  type PaintLayer,
  type PaintStroke,
  type ShapeLayer,
  type TextLayer,
} from '../../lib/design';
import { applyCase, drawnStrokeW, gradientPoints, hexToRgba, shapePathOf, strokePosOf, textFontSize } from '../../lib/designCss';
import { dungBitmapVe, dungBitmapVeDongBo, veNetNhap, type DaiBitmapVe } from '../../lib/designRaster';
import { coLopPro, matNaTacDung, vienNgoaiPx } from '../../lib/designLopPro';
import {
  canvasTam,
  coBongQuang,
  ctmCua,
  duongHopBo,
  leBongNuoc,
  veDac,
  leBongQuang,
  veBongNuoc,
  veBongRieng,
  veVienHop,
  veVoiBongQuang,
  type Hop,
} from './hieuUng';
import { boLopPro, veQuaMatNa } from './lopPro';
import { coBienDoi, gocHop, gocPhoiCanh, nghiengOf, phoiCanhTacDung } from '../../lib/designBienDoi';
import { getLang, translate } from '../../lib/i18n';
import { leCacheBienDoi, veBienDoi } from './phoiCanh';
import type { FabricMod } from './napFabric';
import { anhSan, napAnh } from './nguonAnh';

export interface Khung {
  w: number;
  h: number;
}

/** Hợp đồng chung mọi lớp con — `dongBo`/`CanvasSky` chỉ nói chuyện qua đây. */
export interface DoiTuongSky {
  layer: DesignLayer;
  skyId: string;
  laMatNa: boolean;
  /** Đang bị kéo — `_render` nâng bóng (C.1 «cho cảm giác layer được điều chỉnh»). */
  dangKeo: boolean;
  capNhat(layer: DesignLayer, khung: Khung, fxK: number): void;
  chuanBi(s?: number, ceiling?: number): Promise<void>;
  /**
   * Nguồn của lớp này nạp hỏng ở lượt gần nhất — câu lỗi đã có lời, hay `null`/vắng khi không
   * có gì hỏng (ASTRA-AUD-011, 06/09/2026).
   *
   * `chuanBi` VẪN resolve khi nạp hỏng, và đó là cố ý: khung xem phải vẽ tiếp những lớp còn
   * lại chứ không được trắng cả trang vì một logo 404. Nhưng ĐƯỜNG XUẤT thì không được đi
   * tiếp — nó giao một file thật cho người ngoài. Trước 06/09 lỗi chỉ nằm trong `console.warn`
   * nên caller không có gì để đọc; nay nó nằm ở đây, và `chuanBiTatCa(…, nghiemNgat)` là chỗ
   * biến nó thành một lỗi có tên lớp.
   */
  loiNguon?: string | null;
  /** Nét MẶT NẠ đang kéo (HM-RT-29) — hệ hộp layer, chưa vào store; `datNhapMatNa` gán. */
  nhapMatNa?: PaintStroke | null;
  // Phần của FabricObject mà người ngoài dùng — khai lại để không phải cast qua lớp động.
  left: number;
  top: number;
  width: number;
  height: number;
  angle: number;
  visible: boolean;
  selectable: boolean;
  evented: boolean;
  dirty: boolean;
  opacity: number;
  set(o: Record<string, unknown>): unknown;
  setCoords(): void;
  dispose(): void;
}

export type DoiTuongSkyFabric = DoiTuongSky & InstanceType<FabricMod['FabricObject']>;

export interface HoLop {
  tao(layer: DesignLayer, khung: Khung, fxK: number, laMatNa?: boolean): DoiTuongSkyFabric;
  /** Lớp của `obj` còn đúng loại của `layer` không — sai loại thì dựng lại. */
  laCungLoai(obj: DoiTuongSky, layer: DesignLayer): boolean;
}

/**
 * DẤU «NGUỒN NÀY HỎNG» CỦA KHUNG XEM — ASTRA-AUD-011 (06/09/2026).
 *
 * Trước 06/09, một layer ảnh/logo/watermark có nguồn 404 hoặc byte không decode được vẽ ra ĐÚNG
 * MỘT THỨ: không gì cả. Trên màn hình nó không phân biệt được với «layer đang tải», với «layer
 * để trống cố ý», hay với «app đứng» — người dùng không có cách nào biết mình đang nhìn một
 * thiết kế THIẾU. Ô gạch chéo này chỉ hiện ở đúng ca lỗi (`loiNguon` khác null) và biến mất
 * ngay khi nguồn nạp được; nó KHÔNG bao giờ đi vào file xuất, vì đường xuất đã dừng trước lượt
 * vẽ (`chuanBiTatCa(…, nghiemNgat)`).
 *
 * Thử lại: `chuanBi()` chạy lại mỗi lượt đồng bộ khung xem và `nguonAnh` không đóng đinh lỗi vào
 * kho, nên chỉ cần chạm vào thiết kế là app thử nạp lại nguồn ấy.
 */
function veDauNguonHong(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
  if (w <= 0 || h <= 0) return;
  const buoc = Math.max(8, Math.min(w, h) / 6);
  c.save();
  c.beginPath();
  c.rect(x, y, w, h);
  c.clip();
  c.fillStyle = 'rgba(220, 38, 38, 0.10)';
  c.fillRect(x, y, w, h);
  c.strokeStyle = 'rgba(220, 38, 38, 0.45)';
  c.lineWidth = Math.max(1, Math.min(w, h) / 120);
  c.beginPath();
  for (let i = -h; i < w; i += buoc) {
    c.moveTo(x + i, y + h);
    c.lineTo(x + i + h, y);
  }
  c.stroke();
  c.strokeStyle = 'rgba(220, 38, 38, 0.75)';
  c.lineWidth = Math.max(1, Math.min(w, h) / 80);
  c.strokeRect(x + c.lineWidth / 2, y + c.lineWidth / 2, w - c.lineWidth, h - c.lineWidth);
  c.restore();
}

/** Map Hoà trộn → globalCompositeOperation: normal đổi tên, mọi mode kia canvas dùng đúng chữ. */
const BLEND_OP: Record<BlendMode, GlobalCompositeOperation> = {
  normal: 'source-over',
  multiply: 'multiply',
  screen: 'screen',
  overlay: 'overlay',
  'soft-light': 'soft-light',
  darken: 'darken',
  lighten: 'lighten',
  // LAYER-PRO — chín mode của bảng Layers Photoshop mà canvas 2D có sẵn.
  'color-burn': 'color-burn',
  'color-dodge': 'color-dodge',
  'hard-light': 'hard-light',
  difference: 'difference',
  exclusion: 'exclusion',
  hue: 'hue',
  saturation: 'saturation',
  color: 'color',
  luminosity: 'luminosity',
};

/**
 * Fabric sets a text line's height to `fontSize × _fontSizeMult (1.13) × lineHeight`; CSS uses
 * `fontSize × lineHeight`. The model is divided by 1.13 so the line step matches the old DOM
 * renderer. Fabric drops the lineHeight factor on the last line (1.13 × fs tall) — a known,
 * accepted difference from the CSS line box.
 *
 * ĐÃ ĐO 08/09 (bàn đo D3, Chrome thật: bắt thẳng `fillText` của Fabric lấy baseline, so với
 * baseline THẬT của một hộp DOM cùng `textCommonCss`; ba dòng, fontSize 88 px, hai hộp cùng canh
 * giữa một tâm):
 *   · BƯỚC DÒNG khớp tới **0,01 px** (101,20 vs 101,19 ở lineHeight 1,15; 176,00 vs 176,00 ở
 *     2,00) — tức hệ số 1,13 này làm ĐÚNG phần việc của nó, không có gì để sửa ở đây.
 *   · Còn lại là một ĐỘ DỜI DỌC HẰNG SỐ, đều mọi dòng, và **phụ thuộc PHÔNG cả về dấu**:
 *     system-ui −4,77 px (−5,43 % cỡ chữ) · Georgia −2,77 px (−3,15 %) · Courier New **+4,25 px**
 *     (+4,83 %). Nó đi từ chỗ Fabric đặt baseline TRONG line-box (ascent/descent của phông), chứ
 *     không từ 1,13.
 * NÊN KHÔNG SỬA, và đây là lý do có số: một hằng bù duy nhất không tồn tại (dấu còn đổi theo
 * phông), còn bù theo phông thì phải đo ascent/descent lúc chạy — và dù bù đúng, nó DỜI mọi
 * thiết kế làm từ 2.4 tới nay để đổi lấy việc khớp một bản 2.3 không còn ai mở. Lời hứa của khối
 * này là «preview = file» (D1/D2 canh đúng chỗ đó), KHÔNG phải «giống từng px bản 2.3».
 */
const FONT_MULT = 1.13;

/** Trần cạnh canvas cho bitmap cọ trên MÀN HÌNH — Chromium/WebKit đều dựng được 16 384. */
const TRAN_MAN_HINH = 16384;

/**
 * ══ LAYER NÀY CÓ TỰ SƠN CHỒNG LÊN CHÍNH NÓ KHÔNG ═══════════════════════════════════════════
 * Quyết định `opacity < 1` phải hợp thành theo CỤM hay không — và đó là chỗ MÀN HÌNH và FILE
 * từng nói hai điều khác nhau (đo 08/09).
 *
 * Fabric nhân `globalAlpha` bằng `opacity` TRƯỚC khi vẽ (`_setOpacity`). CÓ cache: cả `_render`
 * chạy trên tấm cache ở alpha 1, hợp thành xong mới nhân opacity một lần — đúng nghĩa CSS
 * `opacity` (= bản DOM 2.3, = khung xem hôm nay, vì lớp Sky nào cũng `objectCaching: true`).
 * KHÔNG cache — chính là đường xuất, `xuat.ts` ép `objectCaching:false` để vẽ thẳng ở độ phân
 * giải file — thì TỪNG nhát sơn nhân opacity riêng, và chỗ hai nhát chồng nhau ra màu khác.
 *
 * ĐO ĐƯỢC (`src/tukiem/gioiHanDesign.ts` phép D2, Chrome thật, cảnh 520×520, hai ĐƯỜNG SẢN PHẨM
 * dựng cùng một hàm; so kênh đã nhân alpha, ngưỡng 3/255). Cột «đỏ» = bỏ vá này, cột «sau» = có:
 *   · mờ 0,5 + nét 14 px ............... đỏ 5 628 px (2,08 % ảnh) maxΔ 57 → sau 0
 *   · mờ 0,5 + viền 10 px .............. đỏ 4 060 px (1,50 %) maxΔ 56 → sau 0
 *   · mờ 0,5 + bóng nước gap −60 ...... đỏ 12 480 px (4,62 %) maxΔ 51 → sau 0
 *   · chữ mờ 0,5 + nền viên nhộng ...... đỏ 3 587 px (1,33 %) maxΔ 69 → sau 0
 *   · mờ 0,5 + bóng (vá cũ có từ trước) ........... 0 px  ← chứng cho chính lối vá này
 *   · đối chứng âm mờ 1,0 + đủ nét/viền/bóng nước .. 0 px · mờ 0,5 KHÔNG sơn chồng .. 0 px
 *   · đối chứng dương (đổi màu hình) .... 43 264 px
 * Tức người dùng nhìn một đằng, file giao khách một nẻo — vỡ đúng lời hứa «preview = file».
 *
 * VÌ SAO KHÔNG ĐƠN GIẢN LÀ `opacity < 1` LÀ ÉP CACHE. Vì ép cache là cấp thêm một tấm canvas
 * bằng cả đối tượng Ở KHỔ FILE. Ca nguy hiểm nhất về bộ nhớ — ảnh nền phủ trọn khung để mờ
 * 40 % — lại đúng là ca KHÔNG có gì chồng lên nhau, tức không cần cache. Hàm này ép cache đúng
 * chỗ cần: những layer có trang trí, mà trang trí thì nhỏ.
 *
 * `SkyVe` và `SkyWatermark` KHÔNG cần vá: cả hai `objectCaching: false` ở CẢ khung xem lẫn file
 * nên hai bên vẫn nói cùng một điều (ô watermark cách nhau `wmGap` nên không chồng; dải bitmap
 * cọ ghép khít, không chồng).
 */
function sonChong(layer: DesignLayer): boolean {
  const fx = layer.fx;
  if (coBongQuang(fx) || fx.reflection.on || fx.border.on) return true;
  // HM-RT-29: viền theo hình nằm dưới nội dung, vát nổi/bóng trong đè lên — cũng là sơn chồng.
  if (coLopPro(layer)) return true;
  if (layer.kind === 'text') return layer.strokeW > 0 || pillOf(layer).on;
  if (layer.kind === 'shape') return layer.strokeW > 0;
  return false;
}

/** `opacity` của layer này phải hợp thành theo cụm không — xem khối `sonChong` ngay trên. */
function opacityTheoCum(o: { opacity: number; layer?: DesignLayer }): boolean {
  return o.opacity < 1 && !!o.layer && sonChong(o.layer);
}

const KHONG_TINH_HINH: ReadonlySet<string> = new Set([
  'anchor',
  'dx',
  'dy',
  'rotation',
  'opacity',
  'blend',
  'visible',
  'locked',
  // Hai khoá riêng (LAYER-PRO) không đổi một pixel — không lý do gì đo lại chữ khi bấm khoá.
  'lockPos',
  'lockPx',
  'name',
  'groupId',
  'clipped',
  // BIEN-DOI: nghiêng chỉ đổi MA TRẬN của đối tượng (như `rotation`) — không đo lại chữ, không bẩn cache.
  'skewX',
  'skewY',
]);

/** Hai layer có cùng HÌNH (mọi thứ trừ vị trí/xoay/độ mờ/blend/cờ) không — so nông theo field. */
function giongHinh(a: DesignLayer, b: DesignLayer): boolean {
  if (a === b) return true;
  const ra = a as unknown as Record<string, unknown>;
  const rb = b as unknown as Record<string, unknown>;
  const ka = Object.keys(ra);
  if (ka.length !== Object.keys(rb).length) return false;
  for (const k of ka) {
    if (KHONG_TINH_HINH.has(k)) continue;
    if (ra[k] !== rb[k]) return false;
  }
  return true;
}

const path2d = new Map<string, Path2D>();
/** Path catalog (viewBox 100) đã đưa về hộp `w×h` px, gốc tâm — cache theo (d, w, h). */
function duongHinh(d: string, w: number, h: number): Path2D {
  const key = `${d}|${Math.round(w * 100)}|${Math.round(h * 100)}`;
  let p = path2d.get(key);
  if (!p) {
    p = new Path2D();
    p.addPath(new Path2D(d), new DOMMatrix([w / 100, 0, 0, h / 100, -w / 2, -h / 2]));
    if (path2d.size > 256) path2d.clear();
    path2d.set(key, p);
  }
  return p;
}

/** Gradient tuyến tính THEO GÓC CSS trong hộp cục bộ (gốc tâm) — độ phân giải thiết bị. */
function gradientCucBo(c: CanvasRenderingContext2D, from: string, to: string, angle: number, w: number, h: number): CanvasGradient {
  const g = gradientPoints(angle);
  const grad = c.createLinearGradient((g.x1 - 0.5) * w, (g.y1 - 0.5) * h, (g.x2 - 0.5) * w, (g.y2 - 0.5) * h);
  grad.addColorStop(0, from);
  grad.addColorStop(1, to);
  return grad;
}

function fontCss(font: string, weight: number, italic: boolean, fs: number): string {
  return `${italic ? 'italic ' : ''}${weight} ${fs}px ${font}`;
}

/** Câu lỗi theo ngôn ngữ giao diện lúc ném — caller đưa `message` ra toast / ô lỗi.
 *  Khoá tiếng Anh, bản VI ở `i18n.retouch.ts` (khối câu lỗi vẽ/xuất Thiết kế); tên `tr` để
 *  `check:i18n` soát được khoá. */
const tr = (text: string, vars?: Record<string, string | number>): string => translate(getLang(), text, vars);

let doCtx: CanvasRenderingContext2D | null = null;
function ctxDo(): CanvasRenderingContext2D {
  if (!doCtx) {
    const c = document.createElement('canvas');
    c.width = 4;
    c.height = 4;
    doCtx = c.getContext('2d');
    if (!doCtx) throw new Error(tr('Could not open a 2D canvas to measure text.'));
  }
  return doCtx;
}

/* ================================================================================================
 * XƯỞNG — lớp con phải khai trong hàm vì `fabric` nạp ĐỘNG (xem napFabric.ts)
 * ============================================================================================== */

export function taoHoLop(F: FabricMod): HoLop {
  const { FabricObject, FabricText } = F;

  /** Số chung mọi lớp: vị trí/xoay/độ mờ/blend — mặt nạ bỏ độ mờ + blend (Fabric tự ép). */
  function datViTri(obj: { set(o: Record<string, unknown>): unknown }, layer: DesignLayer, khung: Khung, laMatNa: boolean): void {
    const { cx, cy } = layerCenter(layer, khung.w, khung.h);
    /* BIEN-DOI: nghiêng vào ma trận Fabric (R·Kx·Ky) — thiếu field = 0 = đúng mặc định Fabric, đối tượng
       y như trước. Bản MẶT NẠ (clipPath) nhận cùng số để hình cắt nghiêng theo nền. */
    const ng = nghiengOf(layer);
    obj.set({
      left: cx,
      top: cy,
      angle: layer.rotation,
      skewX: ng.x,
      skewY: ng.y,
      opacity: laMatNa ? 1 : layer.opacity,
      globalCompositeOperation: laMatNa ? 'source-over' : (BLEND_OP[layer.blend] ?? 'source-over'),
    });
  }

  /** Nới cache của Fabric thêm `le` px cảnh mỗi phía (cache mặc định = hộp + nét, không có chỗ cho bóng). */
  function noiCache(d: TCacheCanvasDimensions, le: number): TCacheCanvasDimensions {
    if (le <= 0) return d;
    const ex = 2 * le;
    d.width = Math.ceil(d.width + ex * d.zoomX);
    d.height = Math.ceil(d.height + ex * d.zoomY);
    d.x += ex * d.zoomX;
    d.y += ex * d.zoomY;
    return d;
  }

  /* ───────────────────────────── CHỮ THẲNG + EMOJI ───────────────────────────── */

  type LopChu = TextLayer | EmojiLayer;

  function chuCua(layer: LopChu): string {
    return layer.kind === 'emoji' ? layer.char : applyCase(layer.content, layer.caseMode);
  }

  function thuocTinhChu(layer: LopChu, khung: Khung, fxK: number): Record<string, unknown> {
    const minSide = Math.min(khung.w, khung.h);
    if (layer.kind === 'emoji') {
      // Hộp emoji = hình vuông theo `size`; `fontSize = h`, dòng cao đúng fs (cùng bản DOM cũ).
      const h = sizePx(layer, khung.w, khung.h);
      return {
        fontFamily: 'system-ui',
        fontWeight: 400,
        fontStyle: 'normal',
        fontSize: h,
        lineHeight: 1,
        _fontSizeMult: 1,
        charSpacing: 0,
        textAlign: 'center',
        underline: false,
        linethrough: false,
        fill: '#000000',
        stroke: '',
        strokeWidth: 0,
        paintFirst: 'fill',
      };
    }
    const fs = textFontSize(layer, minSide);
    const pos = strokePosOf(layer.strokePos);
    // Nét TRONG không giao cho Fabric (nó chỉ vẽ nét giữa/ngoài) — `veNetTrong` lo.
    const stroked = layer.strokeW > 0 && pos !== 'inside';
    return {
      fontFamily: layer.font,
      fontWeight: layer.weight,
      fontStyle: layer.italic ? 'italic' : 'normal',
      fontSize: fs,
      lineHeight: layer.lineHeight / FONT_MULT,
      _fontSizeMult: FONT_MULT,
      // Fabric đo charSpacing bằng 1/1000 em; model là em.
      charSpacing: layer.letterSpacing * 1000,
      textAlign: layer.align,
      underline: layer.underline,
      linethrough: layer.strike,
      fill: layer.color,
      stroke: stroked ? layer.strokeColor : '',
      strokeWidth: stroked ? drawnStrokeW(layer.strokeW, pos) * fxK : 0,
      /* Rounded stroke joins and caps — ALWAYS on, there is no toggle (Boss order). */
      strokeLineJoin: 'round',
      strokeLineCap: 'round',
      // outside: nét TRƯỚC, ruột đè che nửa trong (paint-order stroke); center: ruột trước, nét đè.
      paintFirst: pos === 'outside' ? 'stroke' : 'fill',
    };
  }

  class SkyChu extends FabricText implements DoiTuongSky {
    declare layer: LopChu;
    skyId = '';
    laMatNa = false;
    dangKeo = false;
    nhapMatNa: PaintStroke | null = null;
    /** Nền raster của mặt nạ vừa nạp xong (HM-RT-29) — làm bẩn cache rồi xin vẽ lại. */
    xinVeLai(): void {
      this.dirty = true;
      this.canvas?.requestRenderAll();
    }
    fxK = 1;
    khung: Khung = { w: 1, h: 1 };

    constructor(layer: LopChu, khung: Khung, fxK: number, laMatNa: boolean) {
      super(chuCua(layer), {
        ...thuocTinhChu(layer, khung, fxK),
        originX: 'center',
        originY: 'center',
        objectCaching: true,
        strokeUniform: false,
      });
      this.laMatNa = laMatNa;
      this.layer = layer;
      this.skyId = layer.id;
      this.khung = khung;
      this.fxK = fxK;
      datViTri(this, layer, khung, laMatNa);
      this.setCoords();
    }

    capNhat(layer: DesignLayer, khung: Khung, fxK: number): void {
      const l = layer as LopChu;
      const truoc = this.layer;
      const khungDoi = this.khung.w !== khung.w || this.khung.h !== khung.h || this.fxK !== fxK;
      this.layer = l;
      this.skyId = l.id;
      this.khung = khung;
      this.fxK = fxK;
      if (khungDoi || !giongHinh(truoc, l)) {
        this.set({ text: chuCua(l), ...thuocTinhChu(l, khung, fxK) });
        this.dirty = true;
      }
      datViTri(this, l, khung, this.laMatNa);
      this.setCoords();
    }

    chuanBi(): Promise<void> {
      return Promise.resolve();
    }

    /** Lề cache (px cảnh): bóng/quầng + pill + nét + viền + bóng nước — đối xứng cho đơn giản. */
    private leCache(): number {
      const l = this.layer;
      if (!l) return 0;
      const k = this.fxK;
      let le = leBongQuang(l.fx, k) + 2;
      if (l.kind === 'text') {
        const p = pillOf(l);
        if (p.on) le += Math.max(p.padX, p.padY) * k;
        le += l.strokeW * k * 2;
      } else {
        // Glyph emoji thò khỏi line-box (ascent ~0,9 em, descent ~0,25 em).
        le += this.fontSize * 0.3;
      }
      if (l.fx.border.on) le += l.fx.border.width * k;
      le += leBongNuoc(l.fx.reflection, this.height, k);
      return Math.ceil(le);
    }

    /** Lề mà `_render` có thể vẽ thò khỏi hộp — tấm nguồn của phối cảnh (BIEN-DOI) dựng rộng chừng ấy. */
    private leVe(): number {
      return this.laMatNa ? Math.ceil(Math.max(this.width, this.height) * 0.3) + 2 : this.leCache();
    }

    override _getCacheCanvasDimensions(): TCacheCanvasDimensions {
      return noiCache(super._getCacheCanvasDimensions(), leCacheBienDoi(this, this.laMatNa ? 0 : this.leCache(), this.leVe()));
    }

    override needsItsOwnCache(): boolean {
      return super.needsItsOwnCache() || opacityTheoCum(this);
    }

    /** BIEN-DOI: phối cảnh bọc TOÀN BỘ lượt vẽ (nội dung + hiệu ứng + bản mặt nạ) — xem `phoiCanh.ts`. */
    override _render(ctx: CanvasRenderingContext2D): void {
      veBienDoi(ctx, this, this.leVe(), (c) => this.veThang(c));
    }

    private veThang(ctx: CanvasRenderingContext2D): void {
      if (this.laMatNa) {
        // Nền clipping CÓ mặt nạ (HM-RT-29): hình cắt = hình đã nhân mặt nạ. Không mặt nạ ⇒ như cũ.
        const mn = this.layer.mask;
        if (matNaTacDung(mn)) {
          const hopMN: Hop = { x: -this.width / 2, y: -this.height / 2, w: this.width, h: this.height };
          veQuaMatNa(ctx, mn, hopMN, Math.ceil(Math.max(this.width, this.height) * 0.3) + 2, (c) => super._render(c));
        } else super._render(ctx);
        return;
      }
      const l = this.layer;
      const fx = l.fx;
      const k = this.fxK;
      const w = this.width;
      const h = this.height;
      const hop: Hop = { x: -w / 2, y: -h / 2, w, h };
      const pill = l.kind === 'text' ? pillOf(l) : null;
      const pillOn = pill !== null && pill.on;
      const hopNgoai: Hop = pillOn
        ? { x: hop.x - pill.padX * k, y: hop.y - pill.padY * k, w: w + 2 * pill.padX * k, h: h + 2 * pill.padY * k }
        : hop;
      const vePill = (c: CanvasRenderingContext2D): void => {
        if (!pillOn) return;
        /* Pill NỞ quanh hộp chữ thật (inset âm bản cũ) — không đổi hộp đo, nằm DƯỚI chữ và theo
           chữ khi kéo/xoay vì cùng hệ cục bộ. */
        c.save();
        c.fillStyle = hexToRgba(pill.color, pill.opacity);
        duongHopBo(c, hopNgoai.x, hopNgoai.y, hopNgoai.w, hopNgoai.h, pill.radius * k);
        c.fill();
        c.restore();
      };
      const veLoi = (c: CanvasRenderingContext2D): void => {
        vePill(c);
        veVienHop(c, hop, 0, fx.border, k);
        this.veChu(c);
      };
      /* ĐỘ ĐẶC (LAYER-PRO): nền viên nhộng + chữ (ruột + nét) là MỘT cụm nội dung; viền hiệu ứng
         `fx.border` giữ đặc — với chữ nó vẽ TRÊN cụm (chữ không bày viền hộp ở Properties, chỉ doc
         đời cũ còn mang), với emoji vẽ DƯỚI như lúc đặc. dac = 1 ⇒ `veLoi` nguyên từng lệnh. */
      const dac = fillOf(l);
      const vien = (c: CanvasRenderingContext2D): void => veVienHop(c, hop, 0, fx.border, k);
      const noiDung = (c: CanvasRenderingContext2D): void => {
        vePill(c);
        this.veChu(c);
      };
      const veLoiDac =
        dac < 1
          ? (c: CanvasRenderingContext2D): void =>
              veDac(c, hopNgoai, this.leCache(), dac, l.kind === 'text' ? [['nd', noiDung], ['fx', vien]] : [['fx', vien], ['nd', noiDung]])
          : undefined;
      /* MẶT NẠ + HIỆU ỨNG THEO HÌNH (HM-RT-29): `pro` null ⇒ đường cũ nguyên từng lệnh. Mặt nạ theo hộp
         CHỮ (`hop`), hiệu ứng theo hộp CỤM (`hopNgoai`). */
      const pro = coLopPro(l)
        ? boLopPro({ fx, k, hop: hopNgoai, le: this.leCache(), mask: l.mask, hopMatNa: hop, nhapMatNa: this.nhapMatNa, veLai: () => this.xinVeLai(), dac, ve: veLoi, veDac: veLoiDac })
        : null;
      // Shadow/glow applies to the pill + text GROUP, not to the glyph alone.
      const veCum = (c: CanvasRenderingContext2D): void => veVoiBongQuang(c, fx, k, hopNgoai, pro ? pro.ve : veLoi, pro ? pro.veDac : veLoiDac);
      if (this.dangKeo) nangBongKeo(ctx, hopNgoai, pro ? pro.ve : veLoi);
      veCum(ctx);
      veBongNuoc(ctx, fx.reflection, k, hopNgoai, veCum, vienNgoaiPx(fx, k));
    }

    /** Ruột + nét của Fabric; gradient ở độ phân giải thiết bị; nét TRONG qua canvas tạm. */
    private veChu(c: CanvasRenderingContext2D): void {
      const l = this.layer;
      const fill0 = this.fill;
      if (l.kind === 'text' && l.gradientTo) {
        // CanvasGradient thô: Fabric gán thẳng `ctx.fillStyle` (không có `toLive`) — không đi qua
        // pattern 1× của `_applyPatternGradientTransformText` (mờ trên retina/khổ xuất).
        this.fill = gradientCucBo(c, l.color, l.gradientTo, l.gradientAngle, this.width, this.height) as unknown as string;
      }
      super._render(c);
      if (l.kind === 'text' && l.strokeW > 0 && strokePosOf(l.strokePos) === 'inside') this.veNetTrong(c);
      this.fill = fill0;
    }

    /**
     * NÉT TRONG (C.16): nét 2w ∩ glyph — canvas không cắt được theo chữ, nên vẽ nét lên canvas
     * tạm rồi `destination-in` với chính ruột chữ; phần còn lại là nửa trong của nét, đè lên ruột.
     */
    private veNetTrong(c: CanvasRenderingContext2D): void {
      const l = this.layer as TextLayer;
      const k = this.fxK;
      const { s } = ctmCua(c);
      const w2 = drawnStrokeW(l.strokeW, 'inside') * k;
      const t = canvasTam(s, { x: -this.width / 2, y: -this.height / 2, w: this.width, h: this.height }, w2 + 4);
      const fill0 = this.fill;
      const stroke0 = this.stroke;
      const sw0 = this.strokeWidth;
      const pf0 = this.paintFirst;
      this.fill = '';
      this.stroke = l.strokeColor;
      this.strokeWidth = w2;
      this.paintFirst = 'fill';
      this._setTextStyles(t.c);
      this._renderText(t.c);
      this.fill = '#000000';
      this.stroke = '';
      this.strokeWidth = 0;
      t.c.globalCompositeOperation = 'destination-in';
      this._setTextStyles(t.c);
      this._renderText(t.c);
      this.fill = fill0;
      this.stroke = stroke0;
      this.strokeWidth = sw0;
      this.paintFirst = pf0;
      c.drawImage(t.cv, t.x0, t.y0, t.W / s, t.H / s);
    }
  }

  /* ───────────────────────────── CHỮ CONG ───────────────────────────── */

  interface Glyph {
    ch: string;
    adv: number;
  }

  class SkyChuCong extends FabricObject implements DoiTuongSky {
    declare layer: TextLayer;
    skyId = '';
    laMatNa = false;
    dangKeo = false;
    nhapMatNa: PaintStroke | null = null;
    /** Nền raster của mặt nạ vừa nạp xong (HM-RT-29) — làm bẩn cache rồi xin vẽ lại. */
    xinVeLai(): void {
      this.dirty = true;
      this.canvas?.requestRenderAll();
    }
    fxK = 1;
    khung: Khung = { w: 1, h: 1 };
    private glyphs: Glyph[] = [];
    private fs = 10;
    private R = 1;
    private sag = 0;
    private total = 0;
    private ls = 0;
    private font = '';

    constructor(layer: TextLayer, khung: Khung, fxK: number, laMatNa: boolean) {
      /* KHÔNG cache: cache của Fabric đặt tâm object ở toạ độ px nguyên rồi blit lệch tới nửa px —
         với glyph XOAY (cạnh xiên khắp nơi) phép blit ấy ăn ~1 % IoU màn hình↔file (đo 05/09:
         tinh1↔ex1 0,989). Chữ cong hiếm và chỉ vài glyph, vẽ thẳng mỗi khung rẻ hơn cái giá đó. */
      super({ originX: 'center', originY: 'center', objectCaching: false, fill: '', stroke: '', strokeWidth: 0 });
      this.laMatNa = laMatNa;
      this.capNhat(layer, khung, fxK);
    }

    capNhat(layer: DesignLayer, khung: Khung, fxK: number): void {
      const l = layer as TextLayer;
      const truoc = this.layer as TextLayer | undefined;
      const khungDoi = this.khung.w !== khung.w || this.khung.h !== khung.h || this.fxK !== fxK;
      this.layer = l;
      this.skyId = l.id;
      this.khung = khung;
      this.fxK = fxK;
      if (!truoc || khungDoi || !giongHinh(truoc, l)) {
        this.doHinh();
        this.dirty = true;
      }
      datViTri(this, l, khung, this.laMatNa);
      this.setCoords();
    }

    chuanBi(): Promise<void> {
      return Promise.resolve();
    }

    /**
     * Đo từng glyph (advance có kerning — cùng phép `_measureChar` của Fabric: rộng(prev+ch) −
     * rộng(prev)), cộng letter-spacing, rồi cung: θ = |curve|/100·π, R = dài/θ, sagitta. Hộp =
     * dây cung + fs (glyph hai đầu nghiêng thò ra) × (sag + 1,6 fs), đo bằng chữ THẬT chứ không
     * ước 0,62 em/ký tự.
     */
    private doHinh(): void {
      const l = this.layer;
      const minSide = Math.min(this.khung.w, this.khung.h);
      const fs = textFontSize(l, minSide);
      this.fs = fs;
      this.font = fontCss(l.font, l.weight, l.italic, fs);
      const c = ctxDo();
      c.font = this.font;
      const chars = [...applyCase(l.content, l.caseMode).replace(/\n/g, ' ')];
      const ls = l.letterSpacing * fs;
      let prev = '';
      let total = 0;
      const glyphs: Glyph[] = [];
      for (const ch of chars) {
        const adv = prev ? c.measureText(prev + ch).width - c.measureText(prev).width : c.measureText(ch).width;
        glyphs.push({ ch, adv });
        total += adv + ls;
        prev = ch;
      }
      total = Math.max(total - ls, fs * 0.5);
      const theta = Math.max(0.02, (Math.abs(l.curve) / 100) * Math.PI);
      const R = Math.max(total, fs) / theta;
      const sag = R * (1 - Math.cos(theta / 2));
      const chord = 2 * R * Math.sin(theta / 2);
      this.glyphs = glyphs;
      this.ls = ls;
      this.total = total;
      this.R = R;
      this.sag = sag;
      this.set({ width: chord + fs, height: sag + fs * 1.6 });
    }

    private leCache(): number {
      const l = this.layer;
      if (!l) return 0;
      const k = this.fxK;
      let le = leBongQuang(l.fx, k) + this.fs * 0.5 + l.strokeW * k * 2 + 2;
      le += leBongNuoc(l.fx.reflection, this.height, k);
      return Math.ceil(le);
    }

    private leVe(): number {
      return this.laMatNa ? Math.ceil(this.fs * 0.5) + 2 : this.leCache();
    }

    override _getCacheCanvasDimensions(): TCacheCanvasDimensions {
      return noiCache(super._getCacheCanvasDimensions(), leCacheBienDoi(this, this.laMatNa ? this.fs * 0.5 : this.leCache(), this.leVe()));
    }

    /**
     * CHỮ CONG ĐỨNG NGOÀI PHÉP VÁ `opacityTheoCum` — CÓ CHỦ Ý, VÀ VÌ MỘT SỐ ĐO CŨ.
     *
     * Lớp này `objectCaching: false` ở CẢ khung xem lẫn đường xuất (xem constructor: cache của
     * Fabric blit lệch tới nửa px, với glyph XOAY thì ăn ~1 % IoU màn hình↔file — đo 05/09,
     * tinh1↔ex1 0,989). Hai bên cùng KHÔNG cache ⇒ hai bên nói cùng một điều ⇒ KHÔNG có khe
     * «màn hình ≠ file» nào để vá ở đây (đo 08/09, hàng D2.9 của bàn đo: 0 px). Ép cache chỉ để
     * đổi lấy nghĩa `opacity` theo cụm sẽ mua đúng cái 1 % IoU kia mà không sửa được lỗi nào.
     * Vế `coBongQuang` giữ nguyên như trước 08/09 — không nới, không thu.
     */
    override needsItsOwnCache(): boolean {
      return super.needsItsOwnCache() || (this.opacity < 1 && !!this.layer && coBongQuang(this.layer.fx));
    }

    override _render(ctx: CanvasRenderingContext2D): void {
      veBienDoi(ctx, this, this.leVe(), (c) => this.veThang(c));
    }

    private veThang(ctx: CanvasRenderingContext2D): void {
      const l = this.layer;
      if (this.laMatNa) {
        const hopMN: Hop = { x: -this.width / 2, y: -this.height / 2, w: this.width, h: this.height };
        if (matNaTacDung(l.mask)) veQuaMatNa(ctx, l.mask, hopMN, Math.ceil(this.fs * 0.5) + 2, (c) => this.veGlyph(c, true));
        else this.veGlyph(ctx, true);
        return;
      }
      const fx = l.fx;
      const k = this.fxK;
      const hop: Hop = { x: -this.width / 2, y: -this.height / 2, w: this.width, h: this.height };
      const veLoi = (c: CanvasRenderingContext2D): void => this.veGlyph(c, false);
      // Độ đặc (LAYER-PRO): cả dải glyph là MỘT cụm — nét và ruột chồng nhau, không nhân từng nhát.
      const dac = fillOf(l);
      const veLoiDac = dac < 1 ? (c: CanvasRenderingContext2D): void => veDac(c, hop, this.leCache(), dac, [['nd', veLoi]]) : undefined;
      // HM-RT-29 — xem SkyChu. Lớp này không cache: dựng lại mỗi khung, chữ cong nhỏ nên rẻ.
      const pro = coLopPro(l)
        ? boLopPro({ fx, k, hop, le: this.leCache(), mask: l.mask, hopMatNa: hop, nhapMatNa: this.nhapMatNa, veLai: () => this.xinVeLai(), dac, ve: veLoi, veDac: veLoiDac })
        : null;
      const veCum = (c: CanvasRenderingContext2D): void => veVoiBongQuang(c, fx, k, hop, pro ? pro.ve : veLoi, pro ? pro.veDac : veLoiDac);
      if (this.dangKeo) nangBongKeo(ctx, hop, pro ? pro.ve : veLoi);
      veCum(ctx);
      veBongNuoc(ctx, fx.reflection, k, hop, veCum, vienNgoaiPx(fx, k));
    }

    /**
     * Từng glyph đặt dọc cung: `up` (curve > 0, ∩) tâm đường tròn ở DƯỚI, glyph ở góc a tính từ
     * đỉnh, quay +a (tiếp tuyến); `down` (∪) tâm ở TRÊN, glyph ở góc a tính từ đáy, quay −a.
     * Đường chân chữ: y0 = sag + 1,2 fs với ∩, 1,2 fs với ∪.
     * Chữ cong không có nét TRONG (panel đã bỏ lựa chọn đó khi curve ≠ 0) — inside đọc thành center.
     */
    private veGlyph(c: CanvasRenderingContext2D, matNa: boolean): void {
      const l = this.layer;
      const fs = this.fs;
      const up = l.curve > 0;
      const h = this.height;
      const R = this.R;
      const cy = up ? -h / 2 + fs * 1.2 + R : -h / 2 + fs * 1.2 - R + this.sag;
      c.save();
      c.font = this.font;
      c.textAlign = 'center';
      c.textBaseline = 'alphabetic';
      c.fillStyle = matNa
        ? '#000000'
        : l.gradientTo
          ? gradientCucBo(c, l.color, l.gradientTo, l.gradientAngle, this.width, this.height)
          : l.color;
      const pos0 = strokePosOf(l.strokePos);
      const pos = pos0 === 'inside' ? 'center' : pos0;
      const sw = !matNa && l.strokeW > 0 ? drawnStrokeW(l.strokeW, pos) * this.fxK : 0;
      if (sw > 0) {
        c.strokeStyle = l.strokeColor;
        c.lineWidth = sw;
        c.lineJoin = 'round';
        c.lineCap = 'round';
      }
      let s0 = -this.total / 2;
      for (const g of this.glyphs) {
        const mid = s0 + g.adv / 2;
        const a = mid / R;
        c.save();
        c.translate(0, cy);
        if (up) {
          c.rotate(a);
          c.translate(0, -R);
        } else {
          c.rotate(-a);
          c.translate(0, R);
        }
        if (sw > 0 && pos === 'outside') c.strokeText(g.ch, 0, 0);
        c.fillText(g.ch, 0, 0);
        if (sw > 0 && pos === 'center') c.strokeText(g.ch, 0, 0);
        c.restore();
        s0 += g.adv + this.ls;
      }
      c.restore();
    }
  }

  /* ───────────────────────────── SHAPE ───────────────────────────── */

  class SkyHinh extends FabricObject implements DoiTuongSky {
    declare layer: ShapeLayer;
    skyId = '';
    laMatNa = false;
    dangKeo = false;
    nhapMatNa: PaintStroke | null = null;
    /** Nền raster của mặt nạ vừa nạp xong (HM-RT-29) — làm bẩn cache rồi xin vẽ lại. */
    xinVeLai(): void {
      this.dirty = true;
      this.canvas?.requestRenderAll();
    }
    fxK = 1;
    khung: Khung = { w: 1, h: 1 };

    constructor(layer: ShapeLayer, khung: Khung, fxK: number, laMatNa: boolean) {
      super({ originX: 'center', originY: 'center', objectCaching: true, fill: '', stroke: '', strokeWidth: 0 });
      this.laMatNa = laMatNa;
      this.capNhat(layer, khung, fxK);
    }

    capNhat(layer: DesignLayer, khung: Khung, fxK: number): void {
      const l = layer as ShapeLayer;
      const truoc = this.layer as ShapeLayer | undefined;
      const khungDoi = this.khung.w !== khung.w || this.khung.h !== khung.h || this.fxK !== fxK;
      this.layer = l;
      this.skyId = l.id;
      this.khung = khung;
      this.fxK = fxK;
      if (!truoc || khungDoi || !giongHinh(truoc, l)) {
        const { w, h } = layerBoxPx(l, khung.w, khung.h);
        this.set({ width: w, height: h });
        this.dirty = true;
      }
      datViTri(this, l, khung, this.laMatNa);
      this.setCoords();
    }

    chuanBi(): Promise<void> {
      return Promise.resolve();
    }

    private leCache(): number {
      const l = this.layer;
      if (!l) return 0;
      const k = this.fxK;
      const b = l.fx.border;
      let le = leBongQuang(l.fx, k) + Math.max(l.strokeW, b.on ? b.width * 2 : 0) * k + 2;
      le += leBongNuoc(l.fx.reflection, this.height, k);
      return Math.ceil(le);
    }

    private leVe(): number {
      return this.laMatNa ? 2 : this.leCache();
    }

    override _getCacheCanvasDimensions(): TCacheCanvasDimensions {
      return noiCache(super._getCacheCanvasDimensions(), leCacheBienDoi(this, this.laMatNa ? 0 : this.leCache(), this.leVe()));
    }

    override needsItsOwnCache(): boolean {
      return super.needsItsOwnCache() || opacityTheoCum(this);
    }

    override _render(ctx: CanvasRenderingContext2D): void {
      veBienDoi(ctx, this, this.leVe(), (c) => this.veThang(c));
    }

    private veThang(ctx: CanvasRenderingContext2D): void {
      const l = this.layer;
      const def = shapeById(l.shapeId);
      const w = this.width;
      const h = this.height;
      const p = duongHinh(shapePathOf(l), w, h);
      if (this.laMatNa) {
        // Hình outline-only (line…) không có diện tích tô → hộp bao; còn lại = chính path.
        const veCat = (c: CanvasRenderingContext2D): void => {
          c.fillStyle = '#000000';
          if (def.outlineOnly) c.fillRect(-w / 2, -h / 2, w, h);
          else c.fill(p);
        };
        if (matNaTacDung(l.mask)) veQuaMatNa(ctx, l.mask, { x: -w / 2, y: -h / 2, w, h }, 2, veCat);
        else veCat(ctx);
        return;
      }
      const fx = l.fx;
      const k = this.fxK;
      const hop: Hop = { x: -w / 2, y: -h / 2, w, h };
      const b = fx.border;
      const pos = strokePosOf(b.pos);
      const net = (c: CanvasRenderingContext2D, width: number, color: string): void => {
        c.strokeStyle = color;
        c.lineWidth = width;
        c.stroke(p);
      };
      // Lật bằng scale quanh tâm: path giữ nguyên, mũi tên trái/phải là một shape.
      const lat = (c: CanvasRenderingContext2D, f: (c2: CanvasRenderingContext2D) => void): void => {
        c.save();
        c.scale(l.flipH ? -1 : 1, l.flipV ? -1 : 1);
        f(c);
        c.restore();
      };
      // Outside: nét 2w TRƯỚC, fill đè lên che nửa trong.
      const vienNgoai = (c: CanvasRenderingContext2D): void => {
        if (b.on && b.width > 0 && pos === 'outside') net(c, drawnStrokeW(b.width, 'outside') * k, b.color);
      };
      const ruot = (c: CanvasRenderingContext2D): void => {
        if (!def.outlineOnly) {
          c.fillStyle = l.gradientTo
            ? gradientCucBo(c, l.fill === 'transparent' ? '#ffffff' : l.fill, l.gradientTo, l.gradientAngle, w, h)
            : l.fill;
          c.fill(p);
        }
        // Nét của CHÍNH shape (`strokeW`), px khung — non-scaling như bản SVG cũ.
        if (l.strokeW > 0) net(c, l.strokeW * k, l.strokeColor);
      };
      // fx.border = nét THỨ HAI theo path: inside = 2w cắt theo chính path; center = w đè mép.
      const vienTrong = (c: CanvasRenderingContext2D): void => {
        if (b.on && b.width > 0 && pos !== 'outside') {
          if (pos === 'inside') {
            c.save();
            c.clip(p);
            net(c, drawnStrokeW(b.width, 'inside') * k, b.color);
            c.restore();
          } else {
            net(c, b.width * k, b.color);
          }
        }
      };
      const veLoi = (c: CanvasRenderingContext2D): void =>
        lat(c, (c2) => {
          vienNgoai(c2);
          ruot(c2);
          vienTrong(c2);
        });
      /* ĐỘ ĐẶC (LAYER-PRO): ruột + nét của chính hình là MỘT cụm nhân `dac`; viền hiệu ứng giữ đặc.
         Viền NGOÀI lúc đặc 100 % bị ruột che nửa trong — ruột nhạt đi thì nửa ấy lộ ra, nên ở đây
         viền ngoài chỉ vẽ phần NGOÀI đường hình (cắt evenodd), đúng cái mắt thấy lúc đặc. */
      const dac = fillOf(l);
      const veLoiDac =
        dac < 1
          ? (c: CanvasRenderingContext2D): void =>
              veDac(c, hop, this.leCache(), dac, [
                [
                  'fx',
                  (c2) =>
                    lat(c2, (c3) => {
                      if (!(b.on && b.width > 0 && pos === 'outside')) return;
                      c3.save();
                      const ngoai = new Path2D();
                      ngoai.rect(-w * 2 - 4, -h * 2 - 4, w * 4 + 8, h * 4 + 8);
                      ngoai.addPath(p);
                      c3.clip(ngoai, 'evenodd');
                      vienNgoai(c3);
                      c3.restore();
                    }),
                ],
                ['nd', (c2) => lat(c2, ruot)],
                ['fx', (c2) => lat(c2, vienTrong)],
              ])
          : undefined;
      // HM-RT-29 — xem SkyChu.
      const pro = coLopPro(l)
        ? boLopPro({ fx, k, hop, le: this.leCache(), mask: l.mask, hopMatNa: hop, nhapMatNa: this.nhapMatNa, veLai: () => this.xinVeLai(), dac, ve: veLoi, veDac: veLoiDac })
        : null;
      const veCum = (c: CanvasRenderingContext2D): void => veVoiBongQuang(c, fx, k, hop, pro ? pro.ve : veLoi, pro ? pro.veDac : veLoiDac);
      if (this.dangKeo) nangBongKeo(ctx, hop, pro ? pro.ve : veLoi);
      veCum(ctx);
      veBongNuoc(ctx, fx.reflection, k, hop, veCum, vienNgoaiPx(fx, k));
    }
  }

  /* ───────────────────────────── ẢNH CHÈN ───────────────────────────── */

  class SkyAnh extends FabricObject implements DoiTuongSky {
    declare layer: ImageLayer;
    skyId = '';
    laMatNa = false;
    dangKeo = false;
    nhapMatNa: PaintStroke | null = null;
    /** Nền raster của mặt nạ vừa nạp xong (HM-RT-29) — làm bẩn cache rồi xin vẽ lại. */
    xinVeLai(): void {
      this.dirty = true;
      this.canvas?.requestRenderAll();
    }
    fxK = 1;
    khung: Khung = { w: 1, h: 1 };
    private anh: HTMLImageElement | null = null;
    /** Lỗi nạp nguồn của lượt gần nhất — đường xuất đọc (ASTRA-AUD-011); `null` khi lành. */
    loiNguon: string | null = null;
    private srcDangNap = '';

    constructor(layer: ImageLayer, khung: Khung, fxK: number, laMatNa: boolean) {
      super({ originX: 'center', originY: 'center', objectCaching: true, fill: '', stroke: '', strokeWidth: 0 });
      this.laMatNa = laMatNa;
      this.capNhat(layer, khung, fxK);
    }

    capNhat(layer: DesignLayer, khung: Khung, fxK: number): void {
      const l = layer as ImageLayer;
      const truoc = this.layer as ImageLayer | undefined;
      const khungDoi = this.khung.w !== khung.w || this.khung.h !== khung.h || this.fxK !== fxK;
      this.layer = l;
      this.skyId = l.id;
      this.khung = khung;
      this.fxK = fxK;
      if (!truoc || khungDoi || !giongHinh(truoc, l)) {
        const { w, h } = layerBoxPx(l, khung.w, khung.h);
        this.set({ width: w, height: h });
        this.dirty = true;
      }
      if (!this.laMatNa && (!truoc || truoc.src !== l.src)) {
        this.anh = anhSan(l.src);
        if (!this.anh) void this.chuanBi();
      } else if (this.laMatNa && l.catTheoHinh && (!this.anh || !truoc || truoc.src !== l.src)) {
        /* Bản MẶT NẠ chỉ cần ảnh khi cắt theo hình (HM-RT-36); cắt theo hộp (mặc định) không nạp gì — như cũ. */
        this.anh = anhSan(l.src);
        if (!this.anh) void this.chuanBi();
      }
      datViTri(this, l, khung, this.laMatNa);
      this.setCoords();
    }

    chuanBi(): Promise<void> {
      if ((this.laMatNa && !this.layer.catTheoHinh) || this.anh) return Promise.resolve();
      const src = this.layer.src;
      this.srcDangNap = src;
      this.loiNguon = null;
      return napAnh(src).then(
        (img) => {
          if (this.layer.src !== src || this.srcDangNap !== src) return;
          this.anh = img;
          this.loiNguon = null;
          this.dirty = true;
          this.canvas?.requestRenderAll();
        },
        (e: unknown) => {
          // VẪN resolve (khung xem không được trắng vì một ảnh hỏng) nhưng GHI LẠI lỗi để đường
          // xuất đọc được — ASTRA-AUD-011. Chỉ ghi khi còn đúng lượt nạp của `src` hiện hành.
          if (this.layer.src !== src || this.srcDangNap !== src) return;
          this.loiNguon = e instanceof Error ? e.message : String(e);
          console.warn('[design] ảnh layer không nạp được', e);
        },
      );
    }

    private leCache(): number {
      const l = this.layer;
      if (!l) return 0;
      const k = this.fxK;
      let le = leBongQuang(l.fx, k) + (l.fx.border.on ? l.fx.border.width * k : 0) + 2;
      le += leBongNuoc(l.fx.reflection, this.height, k);
      return Math.ceil(le);
    }

    private leVe(): number {
      return this.laMatNa ? 2 : this.leCache();
    }

    override _getCacheCanvasDimensions(): TCacheCanvasDimensions {
      return noiCache(super._getCacheCanvasDimensions(), leCacheBienDoi(this, this.laMatNa ? 0 : this.leCache(), this.leVe()));
    }

    override needsItsOwnCache(): boolean {
      return super.needsItsOwnCache() || opacityTheoCum(this);
    }

    override _render(ctx: CanvasRenderingContext2D): void {
      veBienDoi(ctx, this, this.leVe(), (c) => this.veThang(c));
    }

    /**
     * Ảnh vào hộp bo góc — cắt tự do + lật (chung cho nội dung và, HM-RT-36, cho khuôn «cắt theo hình»).
     * Tách nguyên văn khỏi `veLoiTheo` (cùng từng lệnh canvas) để hai đường không lệch hình học.
     */
    private veAnhCat(c: CanvasRenderingContext2D, img: HTMLImageElement, hop: Hop, r: number): void {
      const l = this.layer;
      const w = hop.w;
      const h = hop.h;
      duongHopBo(c, hop.x, hop.y, w, h, r);
      c.clip();
      /* FREE CROP (D.22): hộp `w×h` là phần CÒN LẠI; ảnh ĐẦY ĐỦ phóng theo tỉ lệ giữ lại rồi
         dịch âm — cắt trên ảnh gốc, không trên khung cover. Lật ở lớp trong cùng. */
      const c0 = cropOf(l);
      const kw = Math.max(0.02, 1 - c0.l - c0.r);
      const kh = Math.max(0.02, 1 - c0.t - c0.b);
      const fullW = w / kw;
      const fullH = h / kh;
      const offX = hop.x - c0.l * fullW;
      const offY = hop.y - c0.t * fullH;
      const iw = img.naturalWidth || 1;
      const ih = img.naturalHeight || 1;
      const sc = Math.max(fullW / iw, fullH / ih);
      const dw = iw * sc;
      const dh = ih * sc;
      if (l.flipH || l.flipV) {
        const mx = offX + fullW / 2;
        const my = offY + fullH / 2;
        c.translate(mx, my);
        c.scale(l.flipH ? -1 : 1, l.flipV ? -1 : 1);
        c.translate(-mx, -my);
      }
      c.drawImage(img, offX + (fullW - dw) / 2, offY + (fullH - dh) / 2, dw, dh);
    }

    private veThang(ctx: CanvasRenderingContext2D): void {
      const l = this.layer;
      const w = this.width;
      const h = this.height;
      // `radius` là % cạnh ngắn của CHÍNH layer — tự co giãn theo khổ, KHÔNG nhân fxK.
      const r = (l.radius / 100) * Math.min(w, h);
      if (this.laMatNa) {
        const veCat = (c: CanvasRenderingContext2D): void => {
          if (l.catTheoHinh) {
            /* HM-RT-36: nền cắt theo HÌNH — chính điểm ảnh (alpha) là khuôn, như Photoshop. Ảnh chưa về thì
               khuôn rỗng (lớp bị cắt chưa hiện); đường xuất đã await `chuanBi` của bản mặt nạ này. */
            const img = this.anh;
            if (img) {
              c.save();
              this.veAnhCat(c, img, { x: -w / 2, y: -h / 2, w, h }, r);
              c.restore();
            }
            return;
          }
          c.fillStyle = '#000000';
          duongHopBo(c, -w / 2, -h / 2, w, h, r);
          c.fill();
        };
        if (matNaTacDung(l.mask)) veQuaMatNa(ctx, l.mask, { x: -w / 2, y: -h / 2, w, h }, 2, veCat);
        else veCat(ctx);
        return;
      }
      const fx = l.fx;
      const k = this.fxK;
      const hop: Hop = { x: -w / 2, y: -h / 2, w, h };
      /* Độ đặc (LAYER-PRO): MỘT lệnh `drawImage` — không có gì chồng lên nhau, nhân alpha thẳng là
         đúng nghĩa cụm; viền hiệu ứng vẽ trước, giữ đặc. dac = 1 ⇒ đúng từng lệnh như trước. */
      const veLoiTheo = (c: CanvasRenderingContext2D, dac: number): void => {
        // Viền TRƯỚC ảnh (box-shadow nằm dưới con của element — nửa trong bị ảnh đè, đúng DOM cũ).
        veVienHop(c, hop, r, fx.border, k);
        const img = this.anh;
        if (!img) {
          if (this.loiNguon) veDauNguonHong(c, hop.x, hop.y, w, h);
          return;
        }
        c.save();
        if (dac < 1) c.globalAlpha *= dac;
        this.veAnhCat(c, img, hop, r);
        c.restore();
      };
      const veLoi = (c: CanvasRenderingContext2D): void => veLoiTheo(c, 1);
      const dac = fillOf(l);
      const veLoiDac = dac < 1 ? (c: CanvasRenderingContext2D): void => veLoiTheo(c, dac) : undefined;
      // HM-RT-29 — xem SkyChu. Ảnh người đã tách nền + viền theo hình = sticker.
      const pro = coLopPro(l)
        ? boLopPro({ fx, k, hop, le: this.leCache(), mask: l.mask, hopMatNa: hop, nhapMatNa: this.nhapMatNa, veLai: () => this.xinVeLai(), dac, ve: veLoi, veDac: veLoiDac })
        : null;
      const veCum = (c: CanvasRenderingContext2D): void => veVoiBongQuang(c, fx, k, hop, pro ? pro.ve : veLoi, pro ? pro.veDac : veLoiDac);
      if (this.dangKeo) nangBongKeo(ctx, hop, pro ? pro.ve : veLoi);
      veCum(ctx);
      veBongNuoc(ctx, fx.reflection, k, hop, veCum, vienNgoaiPx(fx, k));
    }
  }

  /* ───────────────────────────── LOGO ĐƠN ───────────────────────────── */

  class SkyLogo extends FabricObject implements DoiTuongSky {
    declare layer: LogoLayer;
    skyId = '';
    laMatNa = false;
    dangKeo = false;
    nhapMatNa: PaintStroke | null = null;
    /** Nền raster của mặt nạ vừa nạp xong (HM-RT-29) — làm bẩn cache rồi xin vẽ lại. */
    xinVeLai(): void {
      this.dirty = true;
      this.canvas?.requestRenderAll();
    }
    fxK = 1;
    khung: Khung = { w: 1, h: 1 };
    private anh: HTMLImageElement | null = null;
    /** Lỗi nạp nguồn của lượt gần nhất — đường xuất đọc (ASTRA-AUD-011); `null` khi lành. */
    loiNguon: string | null = null;

    constructor(layer: LogoLayer, khung: Khung, fxK: number, laMatNa: boolean) {
      super({ originX: 'center', originY: 'center', objectCaching: true, fill: '', stroke: '', strokeWidth: 0 });
      this.laMatNa = laMatNa;
      this.capNhat(layer, khung, fxK);
    }

    capNhat(layer: DesignLayer, khung: Khung, fxK: number): void {
      const l = layer as LogoLayer;
      const truoc = this.layer as LogoLayer | undefined;
      const khungDoi = this.khung.w !== khung.w || this.khung.h !== khung.h || this.fxK !== fxK;
      this.layer = l;
      this.skyId = l.id;
      this.khung = khung;
      this.fxK = fxK;
      if (!truoc || khungDoi || !giongHinh(truoc, l)) {
        const { w, h } = layerBoxPx(l, khung.w, khung.h);
        this.set({ width: w, height: h });
        this.dirty = true;
      }
      if (!truoc || truoc.src !== l.src) {
        this.anh = anhSan(l.src);
        if (!this.anh) void this.chuanBi();
      }
      datViTri(this, l, khung, this.laMatNa);
      this.setCoords();
    }

    chuanBi(): Promise<void> {
      if (this.anh) return Promise.resolve();
      const src = this.layer.src;
      this.loiNguon = null;
      return napAnh(src).then(
        (img) => {
          if (this.layer.src !== src) return;
          this.anh = img;
          this.loiNguon = null;
          this.dirty = true;
          this.canvas?.requestRenderAll();
        },
        (e: unknown) => {
          if (this.layer.src !== src) return;
          this.loiNguon = e instanceof Error ? e.message : String(e);
          console.warn('[design] logo không nạp được', e);
        },
      );
    }

    private leCache(): number {
      const l = this.layer;
      if (!l) return 0;
      const k = this.fxK;
      let le = leBongQuang(l.fx, k) + (l.fx.border.on ? l.fx.border.width * k : 0) + 2;
      le += leBongNuoc(l.fx.reflection, this.height, k);
      return Math.ceil(le);
    }

    override _getCacheCanvasDimensions(): TCacheCanvasDimensions {
      return noiCache(super._getCacheCanvasDimensions(), leCacheBienDoi(this, this.leCache(), this.leCache()));
    }

    override needsItsOwnCache(): boolean {
      return super.needsItsOwnCache() || opacityTheoCum(this);
    }

    override _render(ctx: CanvasRenderingContext2D): void {
      veBienDoi(ctx, this, this.leCache(), (c) => this.veThang(c));
    }

    private veThang(ctx: CanvasRenderingContext2D): void {
      const l = this.layer;
      const w = this.width;
      const h = this.height;
      const fx = l.fx;
      const k = this.fxK;
      const hop: Hop = { x: -w / 2, y: -h / 2, w, h };
      const veLoiTheo = (c: CanvasRenderingContext2D, dac: number): void => {
        veVienHop(c, hop, 0, fx.border, k);
        const img = this.anh;
        if (!img) {
          if (this.loiNguon) veDauNguonHong(c, hop.x, hop.y, w, h);
          return;
        }
        // contain trong hộp cùng tỉ lệ (hộp đã chia theo aspect nên contain = phủ kín).
        const iw = img.naturalWidth || 1;
        const ih = img.naturalHeight || 1;
        const sc = Math.min(w / iw, h / ih);
        const dw = iw * sc;
        const dh = ih * sc;
        // Độ đặc (LAYER-PRO) — một lệnh vẽ, nhân alpha thẳng (xem SkyAnh).
        if (dac < 1) {
          c.save();
          c.globalAlpha *= dac;
        }
        c.drawImage(img, hop.x + (w - dw) / 2, hop.y + (h - dh) / 2, dw, dh);
        if (dac < 1) c.restore();
      };
      const veLoi = (c: CanvasRenderingContext2D): void => veLoiTheo(c, 1);
      const dac = fillOf(l);
      const veLoiDac = dac < 1 ? (c: CanvasRenderingContext2D): void => veLoiTheo(c, dac) : undefined;
      // HM-RT-29 — xem SkyChu. Ảnh người đã tách nền + viền theo hình = sticker.
      const pro = coLopPro(l)
        ? boLopPro({ fx, k, hop, le: this.leCache(), mask: l.mask, hopMatNa: hop, nhapMatNa: this.nhapMatNa, veLai: () => this.xinVeLai(), dac, ve: veLoi, veDac: veLoiDac })
        : null;
      const veCum = (c: CanvasRenderingContext2D): void => veVoiBongQuang(c, fx, k, hop, pro ? pro.ve : veLoi, pro ? pro.veDac : veLoiDac);
      if (this.dangKeo) nangBongKeo(ctx, hop, pro ? pro.ve : veLoi);
      veCum(ctx);
      veBongNuoc(ctx, fx.reflection, k, hop, veCum, vienNgoaiPx(fx, k));
    }
  }

  /* ───────────────────────────── WATERMARK LƯỚI ───────────────────────────── */

  class SkyWatermark extends FabricObject implements DoiTuongSky {
    declare layer: LogoLayer;
    skyId = '';
    laMatNa = false;
    dangKeo = false;
    fxK = 1;
    khung: Khung = { w: 1, h: 1 };
    private anh: HTMLImageElement | null = null;
    /** Lỗi nạp nguồn của lượt gần nhất — đường xuất đọc (ASTRA-AUD-011); `null` khi lành. */
    loiNguon: string | null = null;

    constructor(layer: LogoLayer, khung: Khung, fxK: number) {
      // Phủ nguyên khung, không cache (bitmap bằng cả khung là thứ cache chỉ nhân đôi).
      super({ originX: 'center', originY: 'center', objectCaching: false, fill: '', stroke: '', strokeWidth: 0 });
      this.capNhat(layer, khung, fxK);
    }

    capNhat(layer: DesignLayer, khung: Khung, fxK: number): void {
      const l = layer as LogoLayer;
      const truoc = this.layer as LogoLayer | undefined;
      this.layer = l;
      this.skyId = l.id;
      this.khung = khung;
      this.fxK = fxK;
      this.set({
        width: khung.w,
        height: khung.h,
        left: khung.w / 2,
        top: khung.h / 2,
        angle: 0,
        opacity: l.opacity,
        globalCompositeOperation: BLEND_OP[l.blend] ?? 'source-over',
      });
      if (!truoc || truoc.src !== l.src) {
        this.anh = anhSan(l.src);
        if (!this.anh) void this.chuanBi();
      }
      this.setCoords();
    }

    chuanBi(): Promise<void> {
      if (this.anh) return Promise.resolve();
      const src = this.layer.src;
      this.loiNguon = null;
      return napAnh(src).then(
        (img) => {
          if (this.layer.src !== src) return;
          this.anh = img;
          this.loiNguon = null;
          this.canvas?.requestRenderAll();
        },
        (e: unknown) => {
          if (this.layer.src !== src) return;
          this.loiNguon = e instanceof Error ? e.message : String(e);
          console.warn('[design] watermark không nạp được', e);
        },
      );
    }

    /**
     * Ô `tileW×tileH`, gap thật, hộp nở −60 % mỗi phía (span 2,2×), trần 900 ô co đều hai chiều,
     * lưới CĂN TÂM khung rồi xoay `wmAngle` — cùng bộ số nhánh watermark cũ (B.12).
     */
    override _render(ctx: CanvasRenderingContext2D): void {
      const img = this.anh;
      if (!img) {
        // Watermark phủ cả khung: dấu lỗi cũng ôm cả khung, không có hộp riêng để bám.
        if (this.loiNguon) veDauNguonHong(ctx, -this.khung.w / 2, -this.khung.h / 2, this.khung.w, this.khung.h);
        return;
      }
      const l = this.layer;
      const W = this.khung.w;
      const H = this.khung.h;
      const minSide = Math.min(W, H);
      const tileW = l.size * minSide;
      const tileH = l.aspect >= 1 ? tileW / l.aspect : tileW;
      const gap = l.wmGap * minSide;
      let cols = Math.max(1, Math.ceil((W * 2.2) / (tileW + gap)));
      let rows = Math.max(1, Math.ceil((H * 2.2) / (tileH + gap)));
      const MAX_TILES = 900;
      if (cols * rows > MAX_TILES) {
        const k = Math.sqrt(MAX_TILES / (cols * rows));
        cols = Math.max(1, Math.floor(cols * k));
        rows = Math.max(1, Math.floor(rows * k));
      }
      const iw = img.naturalWidth || 1;
      const ih = img.naturalHeight || 1;
      const sc = Math.min(tileW / iw, tileH / ih);
      const dw = iw * sc;
      const dh = ih * sc;
      const gridW = cols * tileW + (cols - 1) * gap;
      const gridH = rows * tileH + (rows - 1) * gap;
      ctx.save();
      // Độ đặc (LAYER-PRO): các ô cách nhau `wmGap` nên không chồng — nhân alpha thẳng là đủ.
      const dac = fillOf(l);
      if (dac < 1) ctx.globalAlpha *= dac;
      // Cắt theo khung: đối tượng phủ đúng khung nhưng lưới nở 2,2× — phần thừa không được tràn.
      ctx.beginPath();
      ctx.rect(-W / 2, -H / 2, W, H);
      ctx.clip();
      ctx.rotate((l.wmAngle * Math.PI) / 180);
      for (let r0 = 0; r0 < rows; r0 += 1) {
        for (let c0 = 0; c0 < cols; c0 += 1) {
          const x = -gridW / 2 + c0 * (tileW + gap) + (tileW - dw) / 2;
          const y = -gridH / 2 + r0 * (tileH + gap) + (tileH - dh) / 2;
          ctx.drawImage(img, x, y, dw, dh);
        }
      }
      ctx.restore();
    }
  }

  /* ───────────────────────────── LỚP VẼ (CỌ) ───────────────────────────── */

  class SkyVe extends FabricObject implements DoiTuongSky {
    declare layer: PaintLayer;
    skyId = '';
    laMatNa = false;
    dangKeo = false;
    fxK = 1;
    khung: Khung = { w: 1, h: 1 };
    /** Nét ĐANG kéo — chưa vào store, vẽ đè lên bitmap đã chốt. */
    nhap: PaintStroke | null = null;
    /** Nét MẶT NẠ đang kéo (HM-RT-29) — hệ hộp layer (= khung), chưa vào store; `datNhapMatNa` gán. */
    nhapMatNa: PaintStroke | null = null;
    private dai: DaiBitmapVe[] = [];
    private khoaDai = '';
    private khoaDangDung = '';
    private dangDung: Promise<void> | null = null;

    constructor(layer: PaintLayer, khung: Khung, fxK: number) {
      super({ originX: 'center', originY: 'center', objectCaching: false, fill: '', stroke: '', strokeWidth: 0 });
      this.capNhat(layer, khung, fxK);
    }

    capNhat(layer: DesignLayer, khung: Khung, fxK: number): void {
      const l = layer as PaintLayer;
      this.layer = l;
      this.skyId = l.id;
      this.khung = khung;
      this.fxK = fxK;
      // Ghim vào khung (PaintLayer): anchor/dx/dy/size/rotation của model KHÔNG được đọc.
      this.set({
        width: khung.w,
        height: khung.h,
        left: khung.w / 2,
        top: khung.h / 2,
        angle: 0,
        opacity: l.opacity,
        globalCompositeOperation: BLEND_OP[l.blend] ?? 'source-over',
      });
      this.setCoords();
    }

    datNhap(stroke: PaintStroke | null): void {
      this.nhap = stroke;
      this.canvas?.requestRenderAll();
    }

    private xinVeLai(): void {
      this.dirty = true;
      this.canvas?.requestRenderAll();
    }

    private leCache(): number {
      const l = this.layer;
      if (!l) return 0;
      return Math.ceil(leBongQuang(l.fx, this.fxK) + 2);
    }

    private khoaCua(s: number): { khoa: string; W: number; H: number } {
      const W = Math.max(1, Math.round(this.khung.w * s));
      const H = Math.max(1, Math.round(this.khung.h * s));
      return { khoa: `${this.layer.strokes.length}|${W}|${H}|${nhanDangNet(this.layer.strokes)}`, W, H };
    }

    /**
     * Bitmap ở thang `s` (retina × zoom; hoặc multiplier lúc xuất). Nét thường dựng ĐỒNG BỘ ngay
     * trong lượt vẽ (không có khung nào thiếu nét vừa chốt); nét ráp cần decode SVG nên bất đồng
     * bộ — trong lúc chờ vẽ bản trước, xong thì `requestRenderAll`.
     */
    private damBaoDai(s: number, ceiling: number): void {
      const { khoa, W, H } = this.khoaCua(s);
      if (khoa === this.khoaDai || khoa === this.khoaDangDung) return;
      const ngay = dungBitmapVeDongBo(this.layer, W, H, ceiling);
      if (ngay) {
        this.dai = ngay;
        this.khoaDai = khoa;
        this.khoaDangDung = khoa;
        this.dangDung = null;
        return;
      }
      this.khoaDangDung = khoa;
      const p = dungBitmapVe(this.layer, W, H, ceiling).then(
        (dai) => {
          if (this.khoaDangDung !== khoa) return;
          this.dai = dai;
          this.khoaDai = khoa;
          this.dangDung = null;
          this.canvas?.requestRenderAll();
        },
        (e: unknown) => {
          this.dangDung = null;
          console.warn('[design] không dựng được bitmap lớp vẽ', e);
        },
      );
      this.dangDung = p;
    }

    chuanBi(s?: number, ceiling = TRAN_MAN_HINH): Promise<void> {
      if (s === undefined) return this.dangDung ?? Promise.resolve();
      this.damBaoDai(s, ceiling);
      return this.dangDung ?? Promise.resolve();
    }

    override _render(ctx: CanvasRenderingContext2D): void {
      const l = this.layer;
      const { s } = ctmCua(ctx);
      this.damBaoDai(s, TRAN_MAN_HINH);
      const w = this.khung.w;
      const h = this.khung.h;
      const hop: Hop = { x: -w / 2, y: -h / 2, w, h };
      const veLoiTheo = (c: CanvasRenderingContext2D, dac: number): void => {
        /* Độ đặc (LAYER-PRO): các dải bitmap ghép khít, không chồng — nhân alpha thẳng. Nét NHÁP
           (đang kéo) cũng nhân theo, để lúc vẽ thấy đúng độ đậm sẽ chốt. */
        if (dac < 1) {
          c.save();
          c.globalAlpha *= dac;
        }
        // Dải bitmap đo bằng px thiết bị của thang lúc dựng — quy lại px cảnh qua `s`.
        const sDai = this.dai.length ? this.dai.reduce((a, d) => a + d.h, 0) / h : s;
        for (const d of this.dai) c.drawImage(d.cv, hop.x, hop.y + d.top / sDai, w, d.h / sDai);
        if (this.nhap) {
          c.save();
          c.translate(hop.x, hop.y);
          veNetNhap(c, this.nhap, { w, h, minSide: Math.min(w, h) }, s);
          c.restore();
        }
        if (dac < 1) c.restore();
      };
      const veLoi = (c: CanvasRenderingContext2D): void => veLoiTheo(c, 1);
      const dac = fillOf(l);
      const veLoiDac = dac < 1 ? (c: CanvasRenderingContext2D): void => veLoiTheo(c, dac) : undefined;
      /* HM-RT-29: lớp vẽ đi chung bộ `boLopPro` khi bật mặt nạ lớp hoặc bốn hiệu ứng theo hình;
         khi tắt cả hai thì `pro === null` ⇒ giữ nguyên từng lệnh vẽ cũ (identity). */
      const pro = coLopPro(l)
        ? boLopPro({
            fx: l.fx,
            k: this.fxK,
            hop,
            le: this.leCache(),
            mask: l.mask,
            hopMatNa: hop,
            nhapMatNa: this.nhapMatNa,
            veLai: () => this.xinVeLai(),
            dac,
            ve: veLoi,
            veDac: veLoiDac,
          })
        : null;
      veVoiBongQuang(ctx, l.fx, this.fxK, hop, pro ? pro.ve : veLoi, pro ? pro.veDac : veLoiDac);
    }
  }

  /** Dấu nhận dạng danh sách nét rẻ: id tham chiếu qua WeakMap, để khoá bitmap không băm điểm. */
  const idNet = new WeakMap<readonly PaintStroke[], number>();
  let seqNet = 0;
  function nhanDangNet(strokes: readonly PaintStroke[]): number {
    let id = idNet.get(strokes);
    if (id === undefined) {
      seqNet += 1;
      id = seqNet;
      idNet.set(strokes, id);
    }
    return id;
  }

  /** Bóng NÂNG lúc kéo (C.1): drop-shadow 0/10/24 rgba(0,0,0,.28) vẽ DƯỚI nội dung, thả là mất. */
  function nangBongKeo(ctx: CanvasRenderingContext2D, hop: Hop, ve: (c: CanvasRenderingContext2D) => void): void {
    veBongRieng(ctx, hop, ve, 'rgba(0,0,0,0.28)', 24, 0, 10);
  }

  /**
   * VÙNG BẤM TRÚNG của lớp nghiêng/phối cảnh (BIEN-DOI) = TỨ GIÁC THẬT, không phải hộp bao. Fabric bấm
   * trúng bằng `containsPoint` = điểm-trong-đa-giác trên `aCoords` (bốn góc do `calcACoords` tính), và
   * `aCoords` chỉ phục vụ bấm trúng / giao cắt / hộp bao — tay cầm đi `oCoords` riêng. Nên ghi đè đúng một
   * hàm: lớp có biến đổi ⇒ bốn góc hộp (qua phối cảnh) nhân MA TRẬN ĐẦY ĐỦ của đối tượng (xoay + nghiêng);
   * không biến đổi ⇒ hàm gốc nguyên văn (IDENTITY). Không có vá này, phần phối cảnh kéo ra ngoài hộp bấm
   * không trúng, còn góc hộp bao của hình nghiêng bấm trúng chỗ trống.
   */
  function ganVungBamBienDoi(Lop: { prototype: object }): void {
    const proto = Lop.prototype as { calcACoords: () => Record<'tl' | 'tr' | 'br' | 'bl', { x: number; y: number }> };
    const goc = proto.calcACoords;
    proto.calcACoords = function (this: DoiTuongSky & { calcOwnMatrix(): number[] }) {
      if (!this.layer || this.laMatNa || !coBienDoi(this.layer)) return goc.call(this);
      const pc = phoiCanhTacDung(this.layer);
      const q = pc ? gocPhoiCanh(pc, this.width, this.height) : gocHop(this.width, this.height);
      const m = this.calcOwnMatrix() as Parameters<FabricMod['util']['transformPoint']>[1];
      const [tl, tr, br, bl] = q.map((p) => F.util.transformPoint(new F.Point(p.x, p.y), m));
      return { tl, tr, br, bl };
    };
  }
  for (const Lop of [SkyChu, SkyChuCong, SkyHinh, SkyAnh, SkyLogo]) ganVungBamBienDoi(Lop);

  function tao(layer: DesignLayer, khung: Khung, fxK: number, laMatNa = false): DoiTuongSkyFabric {
    switch (layer.kind) {
      case 'text':
        return (layer.curve !== 0 ? new SkyChuCong(layer, khung, fxK, laMatNa) : new SkyChu(layer, khung, fxK, laMatNa)) as unknown as DoiTuongSkyFabric;
      case 'emoji':
        return new SkyChu(layer, khung, fxK, laMatNa) as unknown as DoiTuongSkyFabric;
      case 'shape':
        return new SkyHinh(layer, khung, fxK, laMatNa) as unknown as DoiTuongSkyFabric;
      case 'image':
        return new SkyAnh(layer, khung, fxK, laMatNa) as unknown as DoiTuongSkyFabric;
      case 'logo':
        return (layer.watermark ? new SkyWatermark(layer, khung, fxK) : new SkyLogo(layer, khung, fxK, laMatNa)) as unknown as DoiTuongSkyFabric;
      case 'paint':
        return new SkyVe(layer, khung, fxK) as unknown as DoiTuongSkyFabric;
    }
  }

  function laCungLoai(obj: DoiTuongSky, layer: DesignLayer): boolean {
    switch (layer.kind) {
      case 'text':
        return layer.curve !== 0 ? obj instanceof SkyChuCong : obj instanceof SkyChu;
      case 'emoji':
        return obj instanceof SkyChu;
      case 'shape':
        return obj instanceof SkyHinh;
      case 'image':
        return obj instanceof SkyAnh;
      case 'logo':
        return layer.watermark ? obj instanceof SkyWatermark : obj instanceof SkyLogo;
      case 'paint':
        return obj instanceof SkyVe;
    }
  }

  return { tao, laCungLoai };
}

/**
 * Gán nét MẶT NẠ đang kéo cho một đối tượng (HM-RT-29) — `CanvasSky` gọi mỗi khung rAF của cú vẽ mặt
 * nạ. Làm bẩn cache (lớp có cache chỉ vẽ lại khi bẩn) rồi xin vẽ lại; cùng nét thì không làm gì.
 */
export function datNhapMatNa(obj: DoiTuongSky, stroke: PaintStroke | null): void {
  if ((obj.nhapMatNa ?? null) === stroke) return;
  obj.nhapMatNa = stroke;
  obj.dirty = true;
  (obj as { canvas?: { requestRenderAll(): void } }).canvas?.requestRenderAll();
}

/** Lớp vẽ có `datNhap` — `CanvasSky` gọi để hiện nét nháp; kiểm bằng duck-typing vì lớp là động. */
export function laLopVe(obj: DoiTuongSky): obj is DoiTuongSky & { datNhap(s: PaintStroke | null): void } {
  return obj.layer.kind === 'paint' && typeof (obj as { datNhap?: unknown }).datNhap === 'function';
}
