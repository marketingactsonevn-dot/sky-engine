/**
 * BỘ VẼ MẶT NẠ LỚP + HIỆU ỨNG THEO HÌNH (HM-RT-29) — canvas 2D, KHÔNG biết Fabric.
 *
 * Cùng hạng với `hieuUng.ts`: các lớp con trong `doiTuong.ts` gọi từ bên trong `_render(ctx)`, nên
 * khung xem (cache Fabric) và file xuất (`xuat.ts`, cache tắt, nhân CTM) đi ĐÚNG một hàm — luật
 * «MỘT `_render` cho màn hình và file». Model + toán thuần (khoảng cách Euclid, đổi hệ toạ độ nét)
 * ở `lib/designLopPro.ts`.
 *
 * ĐƯỜNG VẼ (mọi tấm cùng hình học `canvasTam(s, hop, le)` ⇒ ghép nhau không lấy mẫu lại):
 *
 *   A   = nội dung ĐẶC (`ve`)            ─┐ nhân MẶT NẠ (destination-in)
 *   C   = nội dung ở ĐỘ ĐẶC (`veDac`)     ─┘ (vắng `veDac` ⇒ C = A)
 *   L   = [vành NGOÀI] → C → [phủ màu] → [bóng trong] → [vành TRONG] → [vát nổi]
 *
 * rồi `ve(c)` / `veDac(c)` trả về hai hàm ĐÓNG DẤU tấm L — người gọi đưa thẳng hai hàm ấy cho
 * `veVoiBongQuang` thay cho `ve`/`veDac` cũ. Nhờ vậy bóng đổ + quầng dựng từ L đặc (viền sticker có
 * bóng, mặt nạ cắt cả bóng — đúng Photoshop) mà `hieuUng.ts` không phải biết mặt nạ tồn tại.
 *
 * Bốn hiệu ứng nội thất (phủ màu, bóng trong, vành trong, vát nổi) KHÔNG nhân độ đặc — cùng luật
 * «Fill không làm nhạt hiệu ứng lớp» của LAYER-PRO. Vành ngoài: ở độ đặc 1 nằm DƯỚI nội dung phủ cả
 * vùng trong (không khe ở mép khử răng cưa); ở độ đặc < 1 chỉ còn phần NGOÀI hình (độ đặc 0 + viền =
 * chỉ còn cái vành, như Photoshop).
 *
 * MỜ = CHIÊU VẼ-XA của `hieuUng.ts` (shadowBlur + shadowOffset), không dùng `ctx.filter` — WKWebView
 * không có. Bóng trong: tấm «nghịch hình» (phủ kín − A) vẽ ra xa, bóng kéo về, rồi cắt theo A.
 */
import type { LayerEffects, PaintStroke } from '../../lib/design';
import { hexToRgba } from '../../lib/designCss';
import { getLang, translate } from '../../lib/i18n';
import {
  coHieuUngHinh,
  matNaTacDung,
  vanhTheoHinh,
  vienHinhBat,
  vienNgoaiPx,
  type LayerMask,
} from '../../lib/designLopPro';
import { kitRuns } from '../../lib/brushKit';
import { veLoatNet } from '../../lib/designRaster';
import { canvasTam, ctmCua, leBongQuang, type Hop } from './hieuUng';
import { anhSan, napAnh } from './nguonAnh';

type Ctx = CanvasRenderingContext2D;
type Tam = ReturnType<typeof canvasTam>;

/** Câu lỗi theo ngôn ngữ giao diện lúc ném (khoá tiếng Anh, bản VI ở `i18n.retouch.ts`, khối HM-RT-29). */
const tr = (text: string): string => translate(getLang(), text);

/** Ghép tấm `src` (CÙNG hình học với `dst`) lên `dst` theo lưới px thiết bị — không lấy mẫu lại. */
function ghep(dst: Tam, src: Tam | HTMLCanvasElement, op: GlobalCompositeOperation = 'source-over', alpha = 1): void {
  const cv = src instanceof HTMLCanvasElement ? src : src.cv;
  dst.c.save();
  dst.c.setTransform(1, 0, 0, 1, 0, 0);
  dst.c.globalCompositeOperation = op;
  dst.c.globalAlpha = alpha;
  dst.c.drawImage(cv, 0, 0);
  dst.c.restore();
}

/** Tấm mới cùng hình học với `t`. */
function tamNhu(t: Tam): Tam {
  const cv = document.createElement('canvas');
  cv.width = t.W;
  cv.height = t.H;
  const c = cv.getContext('2d');
  if (!c) throw new Error(tr('Could not open a temporary 2D canvas for the layer effect.'));
  c.setTransform(t.s, 0, 0, t.s, -t.x0 * t.s, -t.y0 * t.s);
  return { ...t, cv, c };
}

function tha(t: Tam | null | undefined): void {
  if (!t) return;
  t.cv.width = 1;
  t.cv.height = 1;
}

/** Đóng dấu tấm lên ctx đang mang CTM của layer (cùng phép `dongDau` của `hieuUng.ts`). */
function dongDau(ctx: Ctx, t: Tam): void {
  ctx.drawImage(t.cv, t.x0, t.y0, t.W / t.s, t.H / t.s);
}

/* ================================================================================================
 * MẶT NẠ
 * ============================================================================================== */

/**
 * Vẽ kênh mặt nạ lên tấm `M` (đã mang CTM cục bộ): alpha 1 = hiện, 0 = ẩn. `hopMN` = hộp cục bộ mà nét
 * được chuẩn hoá theo. `nhap` = nét đang kéo (chưa vào store) — vẽ sau cùng, như `SkyVe.nhap`.
 * `veLai` — gọi khi nền raster (`mask.anh`) vừa giải nén xong mà lượt này phải vẽ thiếu (khung xem);
 * đường xuất không bao giờ thiếu: `chuanBiTatCa` chờ nó trước lượt vẽ.
 */
export function veKenhMatNa(M: Tam, mask: LayerMask, hopMN: Hop, nhap: PaintStroke | null, veLai?: () => void): void {
  const c = M.c;
  if (mask.nen === 'hien') {
    c.save();
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.fillStyle = '#000000';
    c.fillRect(0, 0, M.W, M.H);
    c.restore();
  }
  if (mask.anh) {
    const img = anhSan(mask.anh);
    if (img) c.drawImage(img, hopMN.x, hopMN.y, hopMN.w, hopMN.h);
    else void napAnh(mask.anh).then(() => veLai?.(), () => undefined);
  }
  const net = nhap ? [...mask.net, nhap] : mask.net;
  if (net.length && hopMN.w > 0 && hopMN.h > 0) {
    const env = { w: hopMN.w, h: hopMN.h, minSide: Math.min(hopMN.w, hopMN.h) };
    c.save();
    c.translate(hopMN.x, hopMN.y);
    for (const run of kitRuns(net, env.minSide)) veLoatNet(c, { ...run, multiply: false, grainPx: 0 }, env, M.s);
    c.restore();
  }
  if (mask.dao) {
    // 1 − kênh: phủ kín rồi khoét bằng chính kênh vừa vẽ.
    const N = tamNhu(M);
    N.c.save();
    N.c.setTransform(1, 0, 0, 1, 0, 0);
    N.c.fillStyle = '#000000';
    N.c.fillRect(0, 0, N.W, N.H);
    N.c.restore();
    ghep(N, M, 'destination-out');
    c.save();
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, M.W, M.H);
    c.restore();
    ghep(M, N);
    tha(N);
  }
}

/**
 * Vẽ `ve` qua mặt nạ lên ctx — cho bản MẶT NẠ CẮT (layer là nền của clipping, `laMatNa`): hình cắt
 * phải là hình ĐÃ nhân mặt nạ, không thì layer bị cắt lộ ra ở chỗ nền đã giấu.
 */
export function veQuaMatNa(ctx: Ctx, mask: LayerMask, hopMN: Hop, le: number, ve: (c: Ctx) => void): void {
  const { s } = ctmCua(ctx);
  const A = canvasTam(s, hopMN, le);
  ve(A.c);
  const M = tamNhu(A);
  veKenhMatNa(M, mask, hopMN, null);
  ghep(A, M, 'destination-in');
  tha(M);
  dongDau(ctx, A);
  tha(A);
}

/* ================================================================================================
 * HIỆU ỨNG THEO HÌNH
 * ============================================================================================== */

/**
 * Bóng của phần NGOÀI hình (1 − αA), dời (dx, dy) px CỤC BỘ, nhoè `blur` (nghĩa `box-shadow`: σ = blur/2),
 * tô `mau`, cắt theo αA — trả tấm cùng hình học với A. Dùng cho bóng trong lẫn hai mặt của vát nổi.
 */
function bongTrong(A: Tam, mau: string, dx: number, dy: number, blur: number): Tam {
  const s = A.s;
  // Tấm nghịch-hình rộng hơn A đủ 3σ + |dời| để mép tấm không thành «mép hình» giả.
  const them = Math.ceil(blur * 1.5 + Math.max(Math.abs(dx), Math.abs(dy)) + 4);
  const hopA: Hop = { x: A.x0, y: A.y0, w: A.W / s, h: A.H / s };
  const I = canvasTam(s, hopA, them);
  I.c.save();
  I.c.setTransform(1, 0, 0, 1, 0, 0);
  I.c.fillStyle = '#000000';
  I.c.fillRect(0, 0, I.W, I.H);
  I.c.restore();
  I.c.save();
  I.c.globalCompositeOperation = 'destination-out';
  I.c.drawImage(A.cv, A.x0, A.y0, A.W / s, A.H / s);
  I.c.restore();
  const S = tamNhu(A);
  const OFF = (A.W + A.H + I.W + I.H) / s + 64;
  S.c.save();
  S.c.shadowColor = mau;
  S.c.shadowBlur = blur * s;
  S.c.shadowOffsetX = (OFF + dx) * s;
  S.c.shadowOffsetY = dy * s;
  S.c.drawImage(I.cv, I.x0 - OFF, I.y0, I.W / s, I.H / s);
  S.c.restore();
  tha(I);
  ghep(S, A, 'destination-in');
  return S;
}

/** Tô một trường độ phủ (0..1) thành tấm màu `mau` × `op`, cùng hình học với `t`. */
function toTruong(t: Tam, phu: Float32Array, mau: string, op: number): Tam {
  const T = tamNhu(t);
  const img = T.c.createImageData(T.W, T.H);
  const d = img.data;
  const hex = mau.replace('#', '');
  const full = hex.length === 3 ? hex.split('').map((x) => x + x).join('') : hex.slice(0, 6);
  const r = parseInt(full.slice(0, 2), 16) || 0;
  const g = parseInt(full.slice(2, 4), 16) || 0;
  const b = parseInt(full.slice(4, 6), 16) || 0;
  for (let i = 0, j = 0; i < phu.length; i += 1, j += 4) {
    const a = phu[i];
    if (a <= 0) continue;
    d[j] = r;
    d[j + 1] = g;
    d[j + 2] = b;
    d[j + 3] = Math.round(Math.min(1, a) * op * 255);
  }
  T.c.putImageData(img, 0, 0);
  return T;
}

export interface VaoLopPro {
  fx: LayerEffects;
  /** fxScale — px khung biên tập → px cảnh (1 trên màn hình và ở đường xuất, xem `xuat.ts`). */
  k: number;
  /** Hộp HIỆU ỨNG (hộp mà `veVoiBongQuang` dùng — với chữ có viên nhộng là hộp nở). */
  hop: Hop;
  /** Lề nội dung có thể thò khỏi `hop` (lề cache của lớp: nét chữ, glyph emoji, viền hộp…). */
  le: number;
  /** Mặt nạ của layer (vắng / tắt ⇒ không nhân). */
  mask: LayerMask | null | undefined;
  /** Hộp mà nét mặt nạ chuẩn hoá theo (hộp CỤC BỘ của layer, gốc tâm). */
  hopMatNa: Hop;
  /** Nét mặt nạ đang kéo. */
  nhapMatNa: PaintStroke | null;
  /** Xin vẽ lại khi nền raster của mặt nạ vừa nạp xong (xem `veKenhMatNa`). */
  veLai?: () => void;
  /** Độ đặc (1 = đặc). */
  dac: number;
  ve: (c: Ctx) => void;
  veDac?: (c: Ctx) => void;
}

export interface BoLopPro {
  /** Đóng dấu tấm L ĐẶC — đưa cho `veVoiBongQuang` làm `ve` (nguồn của bóng/quầng). */
  ve: (c: Ctx) => void;
  /** Đóng dấu tấm L ở độ đặc — vắng khi độ đặc = 1 (tấm đặc cũng là tấm hiện). */
  veDac?: (c: Ctx) => void;
}

interface KetQua {
  day: Tam;
  dac: Tam;
}

/**
 * Dựng bộ vẽ cho một lượt `_render`. `null` khi layer không có gì mới (người gọi giữ nguyên đường cũ —
 * IDENTITY theo cấu trúc, không theo số đo may mắn).
 *
 * Nhớ theo thang `s` TRONG lượt: `_render` gọi `ve` vài lần (tấm bóng, nội dung, bóng nước, bóng nâng
 * lúc kéo) cùng một thang ⇒ dựng MỘT lần. Lượt sau dựng lại — lớp có cache (chữ, hình, ảnh, logo) chỉ
 * chạy `_render` khi bẩn, nên chi phí khoảng cách Euclid không rơi vào khung kéo.
 */
export function boLopPro(v: VaoLopPro): BoLopPro | null {
  const mat = matNaTacDung(v.mask);
  if (!mat && !coHieuUngHinh(v.fx)) return null;
  const nho = new Map<number, KetQua>();

  const dung = (s: number): KetQua => {
    const co = nho.get(s);
    if (co) return co;
    const fx = v.fx;
    const k = v.k;
    /* Lề tấm: ≥ lề cache của lớp (không xén nội dung) và LỆCH lề `leBongQuang` đúng một số NGUYÊN px
       thiết bị ⇒ tấm L đóng dấu lên tấm bóng của `veVoiBongQuang` khít lưới, không lấy mẫu lại. */
    const leBQ = leBongQuang(fx, k);
    const le = leBQ + Math.ceil(Math.max(0, Math.max(v.le, leBQ) - leBQ) * s) / s;
    const A = canvasTam(s, v.hop, le);
    v.ve(A.c);
    let M: Tam | null = null;
    if (mat) {
      M = tamNhu(A);
      veKenhMatNa(M, v.mask!, v.hopMatNa, v.nhapMatNa, v.veLai);
      ghep(A, M, 'destination-in');
    }
    let C = A;
    if (v.veDac && v.dac < 1) {
      C = tamNhu(A);
      v.veDac(C.c);
      if (M) ghep(C, M, 'destination-in');
    }
    tha(M);

    // Vành theo hình — khoảng cách Euclid trên alpha của A (px THIẾT BỊ).
    let vanhNgoai: Tam | null = null;
    let vanhTrong: Tam | null = null;
    if (vienHinhBat(fx)) {
      const st = fx.alphaStroke!;
      const wN = vienNgoaiPx(fx, k) * s;
      const wT = (st.pos === 'inside' ? st.width : st.pos === 'center' ? st.width / 2 : 0) * k * s;
      const alpha = A.c.getImageData(0, 0, A.W, A.H).data;
      const { ngoai, trong } = vanhTheoHinh(alpha, A.W, A.H, wN, wT);
      if (ngoai) vanhNgoai = toTruong(A, ngoai, st.color, st.opacity);
      if (trong) vanhTrong = toTruong(A, trong, st.color, st.opacity);
    }

    const ghepL = (noiDung: Tam, dacMotPhan: boolean): Tam => {
      const L = tamNhu(A);
      if (vanhNgoai) {
        if (dacMotPhan) {
          // Độ đặc < 1: chỉ phần NGOÀI hình — trong hình không được lộ màu viền qua nội dung nhạt.
          const R = tamNhu(A);
          ghep(R, vanhNgoai);
          ghep(R, A, 'destination-out');
          ghep(L, R);
          tha(R);
        } else {
          ghep(L, vanhNgoai);
        }
      }
      ghep(L, noiDung);
      const ov = fx.overlay;
      if (ov?.on && ov.opacity > 0) {
        const O = tamNhu(A);
        ghep(O, A);
        O.c.save();
        O.c.setTransform(1, 0, 0, 1, 0, 0);
        O.c.globalCompositeOperation = 'source-in';
        O.c.fillStyle = ov.color;
        O.c.fillRect(0, 0, O.W, O.H);
        O.c.restore();
        ghep(L, O, 'source-over', Math.min(1, ov.opacity));
        tha(O);
      }
      const is = fx.innerShadow;
      if (is?.on && is.opacity > 0) {
        const S = bongTrong(A, hexToRgba(is.color, is.opacity), is.dx * k, is.dy * k, Math.max(0, is.blur) * k);
        ghep(L, S);
        tha(S);
      }
      if (vanhTrong) ghep(L, vanhTrong);
      const bv = fx.bevel;
      if (bv?.on && bv.depth > 0 && bv.size > 0) {
        const a = (bv.angle * Math.PI) / 180;
        // Hướng TỚI nguồn sáng trên màn hình (y xuống): (cos a, −sin a).
        const lx = Math.cos(a);
        const ly = -Math.sin(a);
        const dd = Math.max(1, bv.size / 2) * k;
        const blur = bv.size * k;
        const op = Math.min(1, bv.depth);
        // Mép hướng về nguồn sáng: «bóng trong» TRẮNG dời RA XA nguồn sáng.
        const sang = bongTrong(A, `rgba(255,255,255,${op})`, -lx * dd, -ly * dd, blur);
        const toi = bongTrong(A, `rgba(0,0,0,${op})`, lx * dd, ly * dd, blur);
        ghep(L, sang, 'screen');
        ghep(L, toi, 'multiply');
        tha(sang);
        tha(toi);
      }
      return L;
    };

    const day = ghepL(A, false);
    const dac = C === A ? day : ghepL(C, true);
    if (C !== A) tha(C);
    tha(vanhNgoai);
    tha(vanhTrong);
    const kq = { day, dac };
    nho.set(s, kq);
    return kq;
  };

  return {
    ve: (c) => dongDau(c, dung(ctmCua(c).s).day),
    veDac: v.veDac && v.dac < 1 ? (c) => dongDau(c, dung(ctmCua(c).s).dac) : undefined,
  };
}
