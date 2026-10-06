/**
 * MẶT NẠ LỚP + HIỆU ỨNG LỚP THEO HÌNH (HM-RT-29) — phần THUẦN (model + toán), không canvas.
 *
 * Hai món của gói «11 món khảo sát Photoshop» (quyết định 31 của Boss mở lại): «mặt nạ vẽ tay + đảo» và
 * «bóng trong / vát nổi», cộng hai món cùng họ mà Boss cần cho trang album/thiệp: VIỀN THEO HÌNH (sticker —
 * viền trắng bám đúng mép PNG người đã tách nền, không phải viền hộp) và PHỦ MÀU. Bộ vẽ canvas của cả năm thứ ở
 * `components/design/lopPro.ts` — gọi từ `_render` của các lớp Fabric (MỘT `_render` cho khung xem và
 * file, luật của `doiTuong.ts`).
 *
 * Học Compositor (MIT — khối giấy phép chép nguyên ở cuối docstring này):
 *   · `Document/LayerMask.swift` — mặt nạ là ALPHA nhân vào nội dung, có cờ bật/tắt, «đảo» là phép lật
 *     giá trị chứ không phải một kiểu mặt nạ thứ hai. SKY không chép cách LƯU (bitmap 8-bit theo ô):
 *     mặt nạ SKY lưu NÉT (vector, cùng `PaintStroke` của lớp vẽ) trong hệ HỘP layer — nhẹ cho ngăn xếp
 *     hoàn tác chung (HM-KT-15: mỗi nét một bước, bước giữ tham chiếu), nét rõ ở mọi khổ xuất, và dời/
 *     đổi cỡ layer thì mặt nạ đi theo (≡ «liên kết» của Photoshop).
 *   · `Document/LayerEffects.swift:529-575` — viền = vùng dãn − hình. Compositor dãn bằng deque hai lượt
 *     (dãn VUÔNG — viền chéo dày √2 lần); SKY dùng BIẾN ĐỔI KHOẢNG CÁCH EUCLID (Felzenszwalb–
 *     Huttenlocher, `khoangCach2`) nên viền tròn đều theo mọi hướng (đặc tả: «vành đúng N px ±1 cả theo
 *     đường chéo» — đo ở `check:design:mask:that` M3).
 *
 * MẶC ĐỊNH = HÀNH VI CŨ (IDENTITY): mọi field mới ở đây là OPTIONAL trên model. Layer không có `mask` và
 * `fx` không có bốn khoá mới ⇒ `coLopPro` false ⇒ mọi lớp Fabric đi đường cũ nguyên từng lệnh (đo bằng
 * vân tay SHA-256 xuyên phiên bản `tukiem/layerProVanTay.ts`, Chrome thật 520×520: 13/13 ca × 2 đường trùng
 * với mã trước HM-RT-29).
 *
 * ───────────────────────────────────────────────────────────────────────────────────────────────
 * Tham khảo Compositor (https://github.com/robbietilton/Compositor), giấy phép MIT:
 *
 * MIT License
 *
 * Copyright (c) 2026 Wonder Assembly LLC
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 * ───────────────────────────────────────────────────────────────────────────────────────────────
 */
import type { DesignLayer, LayerEffects, PaintStroke, StrokePos } from './design';
import { khungSangCucBo, type PhoiCanh } from './designBienDoi';

/* ================================================================================================
 * MODEL — bốn hiệu ứng mới của khối `fx` (cùng họ ShadowFx/GlowFx: object lồng, px KHUNG BIÊN TẬP,
 * `opacity` tách khỏi alpha của màu) + mặt nạ của layer
 * ============================================================================================== */

/** VIỀN THEO HÌNH (Photoshop «Stroke» của Layer Style) — bám ALPHA của nội dung, không bám hộp. */
export interface AlphaStrokeFx {
  on: boolean;
  color: string;
  /** px khung biên tập (nhân `fxK` ở khổ khác — cùng hệ `BorderFx.width`). */
  width: number;
  pos: StrokePos;
  /** 0..1 */
  opacity: number;
}

/** BÓNG TRONG — bóng của phần NGOÀI hình, dời `dx/dy`, nhoè, cắt theo hình. */
export interface InnerShadowFx {
  on: boolean;
  color: string;
  dx: number;
  dy: number;
  blur: number;
  opacity: number;
}

/** PHỦ MÀU — một màu đặc đè lên đúng vùng có nội dung (hoà trộn thường). */
export interface ColorOverlayFx {
  on: boolean;
  color: string;
  opacity: number;
}

/**
 * VÁT NỔI (xấp xỉ «Inner Bevel · Smooth» của Photoshop) — HAI bóng trong ngược chiều: mép hướng về
 * nguồn sáng được rọi sáng (trắng, hoà `screen`), mép đối diện tối đi (đen, hoà `multiply`). Không phải
 * mô hình pháp tuyến + chiếu sáng của Photoshop — là cách rẻ, vẽ bằng đúng chiêu bóng canvas đã dùng
 * cho bóng đổ nên màn hình = file theo cùng lẽ. Ghi rõ là XẤP XỈ (đặc tả: không tuyên «như Photoshop»).
 */
export interface BevelFx {
  on: boolean;
  /** px — độ rộng vát (bán kính nhoè); khoảng dời = size/2. */
  size: number;
  /** Độ — hướng nguồn sáng theo quy ước Photoshop (0 = phải, 90 = trên, 120 = trên-trái). */
  angle: number;
  /** 0..1 — độ đậm của cả mặt sáng lẫn mặt tối. */
  depth: number;
}

/**
 * MẶT NẠ LỚP (raster theo nghĩa Photoshop: một kênh xám nhân vào alpha của layer) — lưu bằng NÉT.
 *
 * Hệ toạ độ = HỘP CỤC BỘ của layer (chưa xoay, gốc góc trên-trái hộp): `pts` chuẩn hoá (x/rộng, y/cao),
 * `r` theo cạnh ngắn HỘP. Nét `erase` = tô ĐEN (ẩn), nét `paint` = tô TRẮNG (hiện). Ngoài hộp mặt nạ
 * mang màu NỀN (`nen`) — nền viên nhộng/nét chữ thò ra ngoài hộp vẫn theo đúng quy tắc «hiện hết/ẩn hết».
 */
export interface LayerMask {
  /** Tắt tạm (Shift-click ảnh mẫu mặt nạ, như Photoshop) — mặt nạ còn nguyên, layer vẽ như không có. */
  on: boolean;
  /** Nền trước khi có nét: `hien` = «Reveal All» (trắng), `an` = «Hide All» (đen). */
  nen: 'hien' | 'an';
  /**
   * Đảo (⌘I trên mặt nạ). Lưu CỜ thay vì lật từng nét: kết quả = 1 − (nền + nét). Nét vẽ SAU khi đảo
   * vẫn phải ra đúng nghĩa «ẩn/hiện» người dùng chọn ⇒ `nhapNetMatNa` lật mode của nét khi `dao` bật.
   */
  dao: boolean;
  net: PaintStroke[];
  /**
   * NỀN RASTER (tuỳ chọn) — PNG `data:` mà alpha của nó là phần HIỆN, phủ đúng hộp layer, vẽ sau `nen` và
   * trước nét. Sinh bởi «Mặt nạ từ các lớp đang chọn» (`components/design/matNaTuChon.ts`: hình của các
   * layer kia, dựng bằng CHÍNH `render` Fabric của chúng). Vắng = mặt nạ thuần nét như trước.
   */
  anh?: string;
}

/* ── mặc định (MỚI TINH mỗi lần gọi — cùng luật makeEffects: hai layer không trỏ chung object) ──── */

export function makeAlphaStroke(o?: Partial<AlphaStrokeFx>): AlphaStrokeFx {
  // Sticker: viền trắng 8 px ngoài mép — bật lên là ra ngay cái viền quen mắt của ảnh người tách nền.
  return { on: false, color: '#ffffff', width: 8, pos: 'outside', opacity: 1, ...o };
}
export function makeInnerShadow(o?: Partial<InnerShadowFx>): InnerShadowFx {
  // Số mặc định của Photoshop (Multiply đen 75 %, góc 120° cách 5 px, cỡ 5 px) quy về dx/dy.
  return { on: false, color: '#000000', dx: 3, dy: 4, blur: 6, opacity: 0.6, ...o };
}
export function makeColorOverlay(o?: Partial<ColorOverlayFx>): ColorOverlayFx {
  return { on: false, color: '#ff3b30', opacity: 1, ...o };
}
export function makeBevel(o?: Partial<BevelFx>): BevelFx {
  return { on: false, size: 8, angle: 120, depth: 0.6, ...o };
}
export function makeMask(nen: LayerMask['nen'] = 'hien'): LayerMask {
  return { on: true, nen, dao: false, net: [] };
}

/* ── đọc (không bao giờ undefined — cùng lệ glowOf/pillOf) ───────────────────────────────────── */

export function alphaStrokeOf(fx: LayerEffects): AlphaStrokeFx {
  return fx.alphaStroke ?? makeAlphaStroke();
}
export function innerShadowOf(fx: LayerEffects): InnerShadowFx {
  return fx.innerShadow ?? makeInnerShadow();
}
export function overlayOf(fx: LayerEffects): ColorOverlayFx {
  return fx.overlay ?? makeColorOverlay();
}
export function bevelOf(fx: LayerEffects): BevelFx {
  return fx.bevel ?? makeBevel();
}

/** Viền theo hình có vẽ gì không (bật + dày > 0 + không trong suốt). */
export function vienHinhBat(fx: LayerEffects): boolean {
  const s = fx.alphaStroke;
  return !!s && s.on && s.width > 0 && s.opacity > 0;
}

/** Một trong bốn hiệu ứng theo hình đang bật. */
export function coHieuUngHinh(fx: LayerEffects): boolean {
  return vienHinhBat(fx) || !!fx.innerShadow?.on || !!fx.overlay?.on || !!fx.bevel?.on;
}

/** Mặt nạ có đang tác dụng lên pixel không (có + bật). */
export function matNaTacDung(mask: LayerMask | null | undefined): mask is LayerMask {
  return !!mask && mask.on;
}

/** Layer loại nào nhận mặt nạ + hiệu ứng theo hình: lớp VẼ (hộp = cả khung, không cache) và watermark lưới
 *  đứng ngoài lát này — xem mục «nợ» HM-RT-29. */
export function nhanLopPro(layer: DesignLayer): boolean {
  return layer.kind !== 'paint' && !(layer.kind === 'logo' && layer.watermark);
}

/** Layer này có đi đường vẽ mới không — câu hỏi DUY NHẤT mà các lớp Fabric hỏi. */
export function coLopPro(layer: DesignLayer): boolean {
  return nhanLopPro(layer) && (coHieuUngHinh(layer.fx) || matNaTacDung(layer.mask));
}

/**
 * Phần viền theo hình thò RA NGOÀI mép nội dung (px cảnh, đã nhân `k`) — `leBongQuang` cộng vào để cache
 * và tấm tạm không xén viền. 0 khi viền tắt hoặc nằm trong.
 */
export function vienNgoaiPx(fx: LayerEffects, k: number): number {
  if (!vienHinhBat(fx)) return 0;
  const s = fx.alphaStroke!;
  if (s.pos === 'inside') return 0;
  return (s.pos === 'outside' ? s.width : s.width / 2) * k;
}

/* ================================================================================================
 * TOẠ ĐỘ — nét cọ trên khung → nét trong hộp layer
 * ============================================================================================== */

export interface HopLop {
  /** Tâm hộp trên khung, px. */
  cx: number;
  cy: number;
  /** Cỡ hộp cục bộ (chưa xoay), px khung. */
  w: number;
  h: number;
  /** Độ. */
  rotation: number;
  /** BIEN-DOI — nghiêng (độ) + phối cảnh của layer; vắng ⇒ đường đổi hệ cũ nguyên từng phép tính. */
  skewX?: number;
  skewY?: number;
  phoiCanh?: PhoiCanh | null;
}

/**
 * Nét `PaintSurface` (chuẩn hoá theo KHUNG `W×H`, r theo cạnh ngắn khung) → nét mặt nạ (chuẩn hoá theo HỘP
 * layer, r theo cạnh ngắn hộp). Xoay ngược góc layer quanh tâm hộp. Bỏ các trường họ cọ (vân ráp, dạ
 * quang, bề rộng theo tốc độ): mặt nạ là kênh xám — chỉ bán kính, độ mềm, độ đậm, đầu cọ có nghĩa.
 */
export function netKhungSangHop(stroke: PaintStroke, W: number, H: number, hop: HopLop): PaintStroke {
  const rad = (hop.rotation * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const w = Math.max(1e-6, hop.w);
  const h = Math.max(1e-6, hop.h);
  const pts: number[] = new Array(stroke.pts.length);
  const bienDoi = !!(hop.skewX || hop.skewY || hop.phoiCanh);
  for (let i = 0; i + 1 < stroke.pts.length; i += 2) {
    const px = stroke.pts[i] * W - hop.cx;
    const py = stroke.pts[i + 1] * H - hop.cy;
    // Xoay NGƯỢC: toạ độ cục bộ = R(−θ)·(p − tâm).
    let lx = px * cos + py * sin;
    let ly = -px * sin + py * cos;
    if (bienDoi) {
      // BIEN-DOI: gỡ cả nghiêng + phối cảnh; điểm qua chân trời ⇒ giữ điểm chỉ-gỡ-xoay (nét không đứt).
      const q = khungSangCucBo(hop, stroke.pts[i] * W, stroke.pts[i + 1] * H);
      if (q) {
        lx = q.x;
        ly = q.y;
      }
    }
    pts[i] = Math.round(((lx + w / 2) / w) * 1e5) / 1e5;
    pts[i + 1] = Math.round(((ly + h / 2) / h) * 1e5) / 1e5;
  }
  const r = (stroke.r * Math.min(W, H)) / Math.min(w, h);
  return { mode: stroke.mode, pts, r, color: '#ffffff', opacity: stroke.opacity, soft: stroke.soft, tip: stroke.tip };
}

/**
 * Nét người dùng vẽ (mode = Ý ĐỊNH: `erase` = «ẩn», `paint` = «hiện») → nét LƯU. Mặt nạ đang đảo thì lưu
 * mode NGƯỢC — kết quả = 1 − (nền + nét), nên tô trắng trước khi đảo mới ra đen sau khi đảo.
 */
export function nhapNetMatNa(stroke: PaintStroke, mask: LayerMask): PaintStroke {
  if (!mask.dao) return stroke;
  return { ...stroke, mode: stroke.mode === 'erase' ? 'paint' : 'erase' };
}

/* ================================================================================================
 * BIẾN ĐỔI KHOẢNG CÁCH EUCLID (bình phương) — Felzenszwalb & Huttenlocher 2012, «Distance Transforms
 * of Sampled Functions»: hai lượt 1-D tách được (cột rồi hàng), mỗi lượt là bao dưới của các parabol,
 * O(n). Viết lại theo cách SKY (không chép mã ngoài).
 * ============================================================================================== */

const VO_CUC = 1e20;

function edt1d(f: Float64Array, n: number, d: Float64Array, v: Int32Array, z: Float64Array): void {
  let k = 0;
  v[0] = 0;
  z[0] = -VO_CUC;
  z[1] = VO_CUC;
  for (let q = 1; q < n; q += 1) {
    const fq = f[q] + q * q;
    let s = (fq - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    while (s <= z[k]) {
      k -= 1;
      s = (fq - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    }
    k += 1;
    v[k] = q;
    z[k] = s;
    z[k + 1] = VO_CUC;
  }
  k = 0;
  for (let q = 0; q < n; q += 1) {
    while (z[k + 1] < q) k += 1;
    const dq = q - v[k];
    d[q] = dq * dq + f[v[k]];
  }
}

/**
 * Bình phương khoảng cách (px) từ MỖI điểm tới điểm «hạt» gần nhất. `hat(i)` = điểm i (chỉ số phẳng
 * y·W + x) là hạt. Điểm hạt ra 0. Không có hạt nào ⇒ mọi điểm ≥ 1e20.
 */
export function khoangCach2(W: number, H: number, hat: (i: number) => boolean): Float32Array {
  const out = new Float32Array(W * H);
  const n = Math.max(W, H);
  const f = new Float64Array(n);
  const d = new Float64Array(n);
  const v = new Int32Array(n);
  const z = new Float64Array(n + 1);
  // Lượt 1 — theo CỘT.
  for (let x = 0; x < W; x += 1) {
    for (let y = 0; y < H; y += 1) f[y] = hat(y * W + x) ? 0 : VO_CUC;
    edt1d(f, H, d, v, z);
    for (let y = 0; y < H; y += 1) out[y * W + x] = d[y];
  }
  // Lượt 2 — theo HÀNG, trên kết quả lượt 1.
  for (let y = 0; y < H; y += 1) {
    const o = y * W;
    for (let x = 0; x < W; x += 1) f[x] = out[o + x];
    edt1d(f, W, d, v, z);
    for (let x = 0; x < W; x += 1) out[o + x] = d[x];
  }
  return out;
}

/**
 * Độ phủ của viền theo hình trên từng px (0..1), từ kênh alpha `a` (0..255) khổ W×H ở PX THIẾT BỊ.
 *
 *   · `ngoai` = vành NGOÀI dày `wNgoai` px quanh vùng alpha ≥ 128 (hạt = px bên trong).
 *   · `trong` = vành TRONG dày `wTrong` px bên trong mép (hạt = px bên ngoài), đã nhân alpha nội dung.
 *
 * KHỬ RĂNG CƯA MÉP: tâm px ngay ngoài mép cách tâm px hạt gần nhất ≈ t + 0,5 (t = khoảng cách THẬT tới
 * đường mép) ⇒ độ phủ = clamp(w + 1 − d, 0, 1) cho một dốc 1 px ở mép ngoài của vành, đúng bề dày w.
 */
export function vanhTheoHinh(
  a: Uint8ClampedArray | Uint8Array,
  W: number,
  H: number,
  wNgoai: number,
  wTrong: number,
): { ngoai: Float32Array | null; trong: Float32Array | null } {
  const N = W * H;
  const alphaAt = (i: number): number => a[i * 4 + 3];
  let ngoai: Float32Array | null = null;
  let trong: Float32Array | null = null;
  if (wNgoai > 0) {
    const d2 = khoangCach2(W, H, (i) => alphaAt(i) >= 128);
    ngoai = new Float32Array(N);
    for (let i = 0; i < N; i += 1) {
      const dd = d2[i] >= VO_CUC / 2 ? Infinity : Math.sqrt(d2[i]);
      ngoai[i] = dd === 0 ? 1 : Math.min(1, Math.max(0, wNgoai + 1 - dd));
    }
  }
  if (wTrong > 0) {
    const d2 = khoangCach2(W, H, (i) => alphaAt(i) < 128);
    trong = new Float32Array(N);
    for (let i = 0; i < N; i += 1) {
      const al = alphaAt(i) / 255;
      if (al <= 0) continue;
      const dd = d2[i] >= VO_CUC / 2 ? Infinity : Math.sqrt(d2[i]);
      trong[i] = Math.min(1, Math.max(0, wTrong + 1 - dd)) * al;
    }
  }
  return { ngoai, trong };
}
