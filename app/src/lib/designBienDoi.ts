/**
 * BIẾN ĐỔI NGHIÊNG · PHỐI CẢNH + LƯỚI + CANH/CHIA ĐỀU THEO VÙNG CHỌN (BIEN-DOI) — phần THUẦN.
 *
 * Ba món của gói «11 món khảo sát Photoshop» (quyết định 31 của Boss mở lại): «nghiêng/phối cảnh», «hít
 * layer + lưới», «canh theo vùng chọn». File này chỉ có model + toán (không canvas, không Fabric) để
 * gate jsdom `check:design:biendoi` hỏi thẳng; bộ vẽ phối cảnh ở `components/design/phoiCanh.ts`, tay
 * cầm ở `components/design/tayCam.ts`, lưới vẽ ở `CanvasSky.tsx`.
 *
 * ==============================================================================================
 * HAI PHÉP BIẾN ĐỔI, HAI CHỖ SỐNG — VÌ CHÚNG LÀ HAI LOẠI TOÁN KHÁC NHAU
 * ==============================================================================================
 *   · NGHIÊNG (`skewX/skewY`, độ) là phép AFFINE — đi vào MA TRẬN của đối tượng Fabric cùng `angle`
 *     (Fabric tự có `skewX/skewY` trong `calcOwnMatrix`: T·R·S·Kx·Ky). Nhờ vậy khung chọn, bấm trúng,
 *     tay nắm, cache — mọi thứ Fabric vốn biết về ma trận — tự đúng. Lớp nghiêng vẽ qua MỘT tấm ở hệ
 *     cục bộ không nghiêng rồi mới nghiêng cả tấm (`phoiCanh.veBienDoi`) — đúng cách cache Fabric vẫn làm
 *     ở khung xem, nên đường xuất nói cùng một điều (đo: vẽ vector thẳng dưới CTM xiên thì emoji lệch
 *     23 589 px, bóng không nghiêng theo). Tấm dựng ở thang file nên chữ vẫn nét ở khổ file.
 *   · PHỐI CẢNH (`phoiCanh`) là phép CHIẾU (homography) — canvas 2D không có. Nó sống TRONG hệ cục bộ
 *     của layer: bốn góc hộp dời tự do, toạ độ lưu bằng TỈ LỆ cạnh hộp (đổi cỡ layer là phối cảnh co
 *     giãn theo, như mặt nạ HM-RT-29 lưu theo hộp). Bộ vẽ dựng cả lớp (nội dung + hiệu ứng) lên một tấm
 *     rồi chiếu tấm ấy — MỘT hàm, gọi từ `_render`, nên khung xem = file.
 * Hai phép ghép nhau đúng thứ tự Photoshop: phối cảnh trong hộp, rồi xoay/nghiêng/dời cả hộp.
 *
 * MẶC ĐỊNH = HÀNH VI CŨ (IDENTITY): ba field đều OPTIONAL. Vắng / 0 / bốn góc 0 ⇒ `nghiengOf` = (0,0) và
 * `phoiCanhTacDung` = null ⇒ `datViTri` đặt `skewX: 0` (đúng mặc định Fabric) và `_render` đi đường cũ
 * nguyên từng lệnh (đo bằng vân tay SHA-256 xuyên phiên bản `tukiem/layerProVanTay.ts`, Chrome thật 520×520:
 * 13/13 ca × 2 đường trùng với mã trước BIEN-DOI).
 *
 * ==============================================================================================
 * LƯỚI + HÍT: ĐƠN VỊ LÀ PX KHUNG, BƯỚC LƯỚI THEO CẠNH NGẮN
 * ==============================================================================================
 * Cùng quy ước `designSnap.ts` (px màn hình = px khung) và `sizePx` (mọi kích thước đo theo cạnh ngắn):
 * lưới vuông, `soO` ô theo cạnh ngắn, gốc ở góc trên-trái khung. Công tắc là thói quen của MÁY
 * (localStorage, `designSnap.ts`), không vào doc.
 *
 * ───────────────────────────────────────────────────────────────────────────────────────────────
 * Tham khảo Compositor (https://github.com/robbietilton/Compositor), giấy phép MIT:
 *   · `Document/Distort.swift` — ánh xạ hình vuông đơn vị → tứ giác (`homography`), kiểm LỒI
 *     (`isConvex`: tứ giác xoắn/gập không có phép chiếu nào đưa hình tới đó ⇒ bỏ qua cú kéo làm xoắn).
 *     SKY viết lại dạng ma trận 3×3 + nghịch đảo (bộ vẽ cần chiều NGƯỢC: điểm đích → điểm nguồn).
 *   · `Document/Guides.swift` — lưới bố cục không in ra + hít vào lưới/khung/lớp (`alignmentSnapTargets`:
 *     «thứ đang ẩn không hít», đúng Photoshop). Bước lưới SKY theo cạnh ngắn thay vì 64 px cố định vì
 *     khung xem SKY co giãn theo màn hình.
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
import type { DesignLayer } from './design';

/* ================================================================================================
 * MODEL
 * ============================================================================================== */

export interface Diem {
  x: number;
  y: number;
}

/**
 * PHỐI CẢNH của một layer — độ DỜI của bốn góc hộp cục bộ (chưa xoay), tính bằng TỈ LỆ cạnh hộp:
 * góc trên-trái thật = (−w/2 + tl.x·w, −h/2 + tl.y·h). Bốn góc 0 ≡ không phối cảnh.
 */
export interface PhoiCanh {
  tl: Diem;
  tr: Diem;
  br: Diem;
  bl: Diem;
}

export type GocId = keyof PhoiCanh;
export const GOC_IDS: readonly GocId[] = ['tl', 'tr', 'br', 'bl'];

/** Góc nghiêng tối đa (độ) — 60° đã là mặt phẳng nằm rạp; gần 90° thì ma trận suy biến. */
export const NGHIENG_TRAN = 60;

/** Một góc được dời xa tối đa bao nhiêu lần cạnh hộp — chặn tứ giác dài vô hạn (tấm vẽ khổng lồ). */
export const PHOI_CANH_TRAN = 1.5;

const kep = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
const huu = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Layer nào nhận biến đổi: lớp VẼ ghim vào khung (hộp = khung) và lưới watermark thì không. */
export function nhanBienDoi(layer: DesignLayer): boolean {
  return layer.kind !== 'paint' && !(layer.kind === 'logo' && layer.watermark);
}

/** Nghiêng của layer (độ), không bao giờ undefined, kẹp ±`NGHIENG_TRAN` — mọi chỗ đọc đi qua đây. */
export function nghiengOf(layer: DesignLayer): Diem {
  if (!nhanBienDoi(layer)) return { x: 0, y: 0 };
  const x = huu(layer.skewX) ? kep(layer.skewX, -NGHIENG_TRAN, NGHIENG_TRAN) : 0;
  const y = huu(layer.skewY) ? kep(layer.skewY, -NGHIENG_TRAN, NGHIENG_TRAN) : 0;
  return { x, y };
}

/** Bốn góc hộp cục bộ (px, gốc tâm) theo thứ tự tl · tr · br · bl, CHƯA phối cảnh. */
export function gocHop(w: number, h: number): Diem[] {
  return [
    { x: -w / 2, y: -h / 2 },
    { x: w / 2, y: -h / 2 },
    { x: w / 2, y: h / 2 },
    { x: -w / 2, y: h / 2 },
  ];
}

/** Bốn góc tứ giác phối cảnh (px cục bộ, gốc tâm), thứ tự tl · tr · br · bl. */
export function gocPhoiCanh(pc: PhoiCanh, w: number, h: number): Diem[] {
  const g = gocHop(w, h);
  return GOC_IDS.map((k, i) => ({ x: g[i].x + pc[k].x * w, y: g[i].y + pc[k].y * h }));
}

/**
 * Tứ giác LỒI, cùng chiều quấn (lật gương vẫn tính) — hình mà một phép chiếu đưa hình chữ nhật tới
 * được. Tứ giác xoắn / gập / suy biến (một góc kéo vượt qua cạnh đối) ⇒ false. (Compositor `isConvex`.)
 */
export function laLoi(goc: readonly Diem[]): boolean {
  if (goc.length !== 4 || !goc.every((p) => huu(p.x) && huu(p.y))) return false;
  let dau = 0;
  for (let i = 0; i < 4; i++) {
    const a = goc[i];
    const b = goc[(i + 1) % 4];
    const c = goc[(i + 2) % 4];
    const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (Math.abs(cross) < 1e-9) return false;
    if (dau === 0) dau = cross < 0 ? -1 : 1;
    else if ((cross < 0) !== (dau < 0)) return false;
  }
  return true;
}

/**
 * Phối cảnh CÓ TÁC DỤNG của layer, hoặc `null` — câu hỏi DUY NHẤT mà bộ vẽ hỏi. `null` khi: layer
 * không nhận biến đổi, không có field, bốn góc đều 0, có số không hữu hạn, hoặc tứ giác không lồi
 * (dữ liệu ngoài không làm sập bộ vẽ — vẽ như không phối cảnh).
 */
export function phoiCanhTacDung(layer: DesignLayer): PhoiCanh | null {
  const pc = layer.phoiCanh;
  if (!pc || !nhanBienDoi(layer)) return null;
  let khac0 = false;
  for (const k of GOC_IDS) {
    const d = pc[k];
    if (!d || !huu(d.x) || !huu(d.y)) return null;
    if (Math.abs(d.x) > PHOI_CANH_TRAN || Math.abs(d.y) > PHOI_CANH_TRAN) return null;
    if (d.x !== 0 || d.y !== 0) khac0 = true;
  }
  if (!khac0) return null;
  // Lồi xét trên hộp VUÔNG đơn vị — tỉ lệ w/h dương không đổi tính lồi.
  return laLoi(gocPhoiCanh(pc, 1, 1)) ? pc : null;
}

/** Layer có biến đổi nào (nghiêng hoặc phối cảnh) đang tác dụng không. */
export function coBienDoi(layer: DesignLayer): boolean {
  const n = nghiengOf(layer);
  return n.x !== 0 || n.y !== 0 || phoiCanhTacDung(layer) !== null;
}

export const PHOI_CANH_0: PhoiCanh = { tl: { x: 0, y: 0 }, tr: { x: 0, y: 0 }, br: { x: 0, y: 0 }, bl: { x: 0, y: 0 } };

/* ================================================================================================
 * TOÁN PHỐI CẢNH — ma trận 3×3 (hàng), phần tử cuối = 1
 * ============================================================================================== */

/** [a b c; d e f; g h 1] — (x, y) ↦ ((a x + b y + c) / (g x + h y + 1), (d x + e y + f) / (…)). */
export type MaTran3 = readonly [number, number, number, number, number, number, number, number, number];

/** Áp ma trận, trả cả mẫu số `w` (≤ 0 = điểm nằm sau «đường chân trời» — không có ảnh). */
export function apMaTran(m: MaTran3, x: number, y: number): { x: number; y: number; w: number } {
  const w = m[6] * x + m[7] * y + m[8];
  return { x: (m[0] * x + m[1] * y + m[2]) / w, y: (m[3] * x + m[4] * y + m[5]) / w, w };
}

/** Ma trận đưa hình vuông ĐƠN VỊ (0..1)² tới tứ giác `c` (tl, tr, br, bl) — Compositor `homography`. */
function vuongSangTuGiac(c: readonly Diem[]): MaTran3 {
  const sx = c[0].x - c[1].x + c[2].x - c[3].x;
  const sy = c[0].y - c[1].y + c[2].y - c[3].y;
  let g = 0;
  let h = 0;
  if (Math.abs(sx) > 1e-12 || Math.abs(sy) > 1e-12) {
    const dx1 = c[1].x - c[2].x;
    const dx2 = c[3].x - c[2].x;
    const dy1 = c[1].y - c[2].y;
    const dy2 = c[3].y - c[2].y;
    const den = dx1 * dy2 - dx2 * dy1;
    if (Math.abs(den) > 1e-18) {
      g = (sx * dy2 - dx2 * sy) / den;
      h = (dx1 * sy - sx * dy1) / den;
    }
  }
  return [
    c[1].x - c[0].x + g * c[1].x, c[3].x - c[0].x + h * c[3].x, c[0].x,
    c[1].y - c[0].y + g * c[1].y, c[3].y - c[0].y + h * c[3].y, c[0].y,
    g, h, 1,
  ];
}

function nhan(a: MaTran3, b: MaTran3): MaTran3 {
  const r: number[] = new Array(9);
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) {
      r[i * 3 + j] = a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j];
    }
  }
  return r as unknown as MaTran3;
}

/** Nghịch đảo 3×3 (phần phụ đại số), chuẩn hoá phần tử cuối về 1. `null` khi suy biến. */
export function nghichDao(m: MaTran3): MaTran3 | null {
  const [a, b, c, d, e, f, g, h, i] = m;
  const A = e * i - f * h;
  const B = -(d * i - f * g);
  const C = d * h - e * g;
  const det = a * A + b * B + c * C;
  if (!Number.isFinite(det) || Math.abs(det) < 1e-18) return null;
  const r = [
    A, -(b * i - c * h), b * f - c * e,
    B, a * i - c * g, -(a * f - c * d),
    C, -(a * h - b * g), a * e - b * d,
  ];
  const k = r[8];
  if (Math.abs(k) < 1e-18) return null;
  return r.map((v) => v / k) as unknown as MaTran3;
}

/**
 * Ma trận TỚI: điểm cục bộ CHƯA phối cảnh (px, gốc tâm, hộp w×h) → điểm cục bộ ĐÃ phối cảnh. Bốn góc
 * hộp đi đúng tới bốn góc của `gocPhoiCanh`.
 */
export function maTranPhoiCanh(pc: PhoiCanh, w: number, h: number): MaTran3 {
  const vuong = vuongSangTuGiac(gocPhoiCanh(pc, w, h));
  // cục bộ → đơn vị: u = (x + w/2)/w, v = (y + h/2)/h
  const veDonVi: MaTran3 = [1 / w, 0, 0.5, 0, 1 / h, 0.5, 0, 0, 1];
  return nhan(vuong, veDonVi);
}

/**
 * Lề THÊM (px cảnh, đối xứng) mà cache/tấm vẽ phải nới để chứa lớp đã phối cảnh: hình chữ nhật «hộp +
 * lề nội dung `le`» đi qua phép chiếu, thò khỏi (hộp + `le`) bao nhiêu thì nới bấy nhiêu. Góc nào rơi
 * sau chân trời (w ≤ 0) ⇒ chỉ chiếu hộp (không lề) — phần hiệu ứng thò xa ấy không có ảnh hữu hạn.
 */
export function lePhoiCanh(pc: PhoiCanh, w: number, h: number, le: number): number {
  const m = maTranPhoiCanh(pc, w, h);
  const bao = khungBao(m, w, h, le) ?? khungBao(m, w, h, 0);
  if (!bao) return 0;
  const X = w / 2 + le;
  const Y = h / 2 + le;
  return Math.max(0, Math.ceil(Math.max(-bao.x0 - X, bao.x1 - X, -bao.y0 - Y, bao.y1 - Y)));
}

/** Hộp bao (cục bộ) của hình chữ nhật hộp+`le` sau phép chiếu `m`; `null` nếu một góc qua chân trời. */
export function khungBao(m: MaTran3, w: number, h: number, le: number): { x0: number; y0: number; x1: number; y1: number } | null {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const p of gocHop(w + 2 * le, h + 2 * le)) {
    const q = apMaTran(m, p.x, p.y);
    if (!(q.w > 0.05) || !Number.isFinite(q.x) || !Number.isFinite(q.y)) return null;
    x0 = Math.min(x0, q.x);
    y0 = Math.min(y0, q.y);
    x1 = Math.max(x1, q.x);
    y1 = Math.max(y1, q.y);
  }
  return { x0, y0, x1, y1 };
}

/**
 * Dời MỘT góc tới điểm cục bộ `p` (px, hệ hộp gốc tâm) — trả phối cảnh mới, hoặc `null` khi cú dời làm
 * tứ giác xoắn/gập (Compositor: «a twisted or collapsed shape is ignored») hay vượt trần.
 */
export function datGoc(pc: PhoiCanh | null | undefined, goc: GocId, p: Diem, w: number, h: number): PhoiCanh | null {
  const cu = pc ?? PHOI_CANH_0;
  const i = GOC_IDS.indexOf(goc);
  const g = gocHop(w, h)[i];
  const d = { x: (p.x - g.x) / Math.max(1e-6, w), y: (p.y - g.y) / Math.max(1e-6, h) };
  if (!huu(d.x) || !huu(d.y) || Math.abs(d.x) > PHOI_CANH_TRAN || Math.abs(d.y) > PHOI_CANH_TRAN) return null;
  const moi: PhoiCanh = { ...cu, [goc]: { x: Math.round(d.x * 1e5) / 1e5, y: Math.round(d.y * 1e5) / 1e5 } };
  return laLoi(gocPhoiCanh(moi, 1, 1)) ? moi : null;
}

/* ================================================================================================
 * NGHIÊNG — ma trận affine của đối tượng + kéo mép
 * ============================================================================================== */

/**
 * Ma trận 2×2 của phần XOAY + NGHIÊNG, đúng thứ tự Fabric `composeMatrix`: R(θ) · Kx · Ky với
 * Kx = [1 tanX; 0 1], Ky = [1 0; tanY 1]. Trả [a, b, c, d] theo quy ước canvas (x' = a x + c y).
 */
export function maTranXoayNghieng(rotDeg: number, skewXDeg: number, skewYDeg: number): [number, number, number, number] {
  const r = (rotDeg * Math.PI) / 180;
  const cos = Math.cos(r);
  const sin = Math.sin(r);
  const tx = Math.tan((skewXDeg * Math.PI) / 180);
  const ty = Math.tan((skewYDeg * Math.PI) / 180);
  // Kx·Ky = [1 + tx·ty, tx; ty, 1]
  const k00 = 1 + tx * ty;
  const k01 = tx;
  const k10 = ty;
  const k11 = 1;
  // R = [cos −sin; sin cos]
  return [cos * k00 - sin * k10, sin * k00 + cos * k10, cos * k01 - sin * k11, sin * k01 + cos * k11];
}

/** Hộp của một layer trên khung đủ để đổi điểm KHUNG ↔ điểm CỤC BỘ (mặt nạ, tay cầm). */
export interface HopBienDoi {
  cx: number;
  cy: number;
  w: number;
  h: number;
  rotation: number;
  skewX?: number;
  skewY?: number;
  phoiCanh?: PhoiCanh | null;
}

/**
 * Điểm KHUNG (px) → điểm cục bộ CHƯA phối cảnh (px, gốc tâm hộp): gỡ dời → gỡ xoay+nghiêng → gỡ phối
 * cảnh. `null` khi điểm rơi sau chân trời của phép chiếu.
 */
export function khungSangCucBo(hop: HopBienDoi, px: number, py: number): Diem | null {
  const [a, b, c, d] = maTranXoayNghieng(hop.rotation, hop.skewX ?? 0, hop.skewY ?? 0);
  const det = a * d - b * c;
  if (Math.abs(det) < 1e-12) return null;
  const x = px - hop.cx;
  const y = py - hop.cy;
  const lx = (d * x - c * y) / det;
  const ly = (-b * x + a * y) / det;
  if (!hop.phoiCanh) return { x: lx, y: ly };
  const inv = nghichDao(maTranPhoiCanh(hop.phoiCanh, hop.w, hop.h));
  if (!inv) return null;
  const q = apMaTran(inv, lx, ly);
  return q.w > 0 ? { x: q.x, y: q.y } : null;
}

/** Điểm cục bộ ĐÃ phối cảnh (px, gốc tâm) → điểm KHUNG — chiều tới của `khungSangCucBo` (bỏ phối cảnh). */
export function cucBoSangKhung(hop: HopBienDoi, lx: number, ly: number): Diem {
  const [a, b, c, d] = maTranXoayNghieng(hop.rotation, hop.skewX ?? 0, hop.skewY ?? 0);
  return { x: hop.cx + a * lx + c * ly, y: hop.cy + b * lx + d * ly };
}

/** Mép kéo khi nghiêng: `t`/`b` đổi skewX (mép ngang trượt ngang), `l`/`r` đổi skewY. */
export type MepNghieng = 't' | 'b' | 'l' | 'r';

const MEP_DOI: Record<MepNghieng, MepNghieng> = { t: 'b', b: 't', l: 'r', r: 'l' };

/**
 * Điểm GIỮA MÉP (px cục bộ, gốc tâm) — nơi tay nghiêng nằm — đã qua phối cảnh nếu có. Tay cầm vẽ ở đây và
 * phép kéo mép neo theo đúng điểm này (không phải điểm giữa mép của hộp chưa phối cảnh).
 */
export function diemGiuaMep(mep: MepNghieng, w: number, h: number, pc?: PhoiCanh | null): Diem {
  const p = mep === 't' ? { x: 0, y: -h / 2 } : mep === 'b' ? { x: 0, y: h / 2 } : mep === 'l' ? { x: -w / 2, y: 0 } : { x: w / 2, y: 0 };
  if (!pc) return p;
  const q = apMaTran(maTranPhoiCanh(pc, w, h), p.x, p.y);
  return { x: q.x, y: q.y };
}

/** K = Kx·Ky áp lên một điểm cục bộ (chưa xoay). */
function apK(tx: number, ty: number, p: Diem): Diem {
  return { x: p.x * (1 + tx * ty) + p.y * tx, y: p.x * ty + p.y };
}

/**
 * KÉO MÉP ĐỂ NGHIÊNG (Photoshop Edit › Transform › Skew). `d` = quãng con trỏ đi dọc mép, đo trong hệ
 * đã xoay của layer (px khung). Mặc định MÉP ĐỐI DIỆN ĐỨNG YÊN (tâm dời bù); `doiXung` (giữ Alt) ⇒ hai mép
 * trượt ngược nhau, tâm đứng yên.
 *
 * Với ma trận Fabric R·Kx·Ky, một điểm cục bộ q đi tới K·q = (qx(1 + tx·ty) + qy·tx, qx·ty + qy): mép t/b
 * chỉ cần đổi tanX, mép l/r chỉ cần đổi tanY — một ẩn cho một cú kéo. Điểm kéo/điểm neo là điểm giữa mép
 * ĐÃ phối cảnh (`diemGiuaMep`), nên nghiêng một lớp đang phối cảnh vẫn giữ đúng mép đối diện. Tâm dời
 * `−(K_mới − K_cũ)·q_neo` ⇒ điểm neo đứng yên TRỌN (cả hai trục).
 * Trả góc mới (độ, đã kẹp) và độ dời TÂM trong hệ đã xoay (px) — người gọi quay về khung rồi `placeAt`.
 */
export function nghiengKeoMep(
  mep: MepNghieng,
  skew0: Diem,
  w: number,
  h: number,
  d: number,
  doiXung: boolean,
  pc?: PhoiCanh | null,
): { skewX: number; skewY: number; doiTam: Diem } {
  const rad = (v: number): number => (v * Math.PI) / 180;
  const deg = (v: number): number => (Math.atan(v) * 180) / Math.PI;
  const tx0 = Math.tan(rad(skew0.x));
  const ty0 = Math.tan(rad(skew0.y));
  const tanTran = Math.tan(rad(NGHIENG_TRAN));
  const qKeo = diemGiuaMep(mep, w, h, pc);
  const qNeo = doiXung ? { x: 0, y: 0 } : diemGiuaMep(MEP_DOI[mep], w, h, pc);
  let tx = tx0;
  let ty = ty0;
  if (mep === 't' || mep === 'b') {
    // x của điểm kéo (tương đối điểm neo) = … + (qy + ty·qx)·tx ⇒ Δtx = d / (Δqy + ty·Δqx).
    const mau = qKeo.y - qNeo.y + ty0 * (qKeo.x - qNeo.x);
    if (Math.abs(mau) > 1e-6) tx = kep(tx0 + d / mau, -tanTran, tanTran);
  } else {
    // y của điểm kéo (tương đối điểm neo) = … + qx·ty ⇒ Δty = d / Δqx.
    const mau = qKeo.x - qNeo.x;
    if (Math.abs(mau) > 1e-6) ty = kep(ty0 + d / mau, -tanTran, tanTran);
  }
  const cu = apK(tx0, ty0, qNeo);
  const moi = apK(tx, ty, qNeo);
  return { skewX: deg(tx), skewY: deg(ty), doiTam: { x: cu.x - moi.x || 0, y: cu.y - moi.y || 0 } };
}

/* ================================================================================================
 * LƯỚI
 * ============================================================================================== */

/** Số ô theo CẠNH NGẮN khung mà người dùng chọn được — 4 (bố cục thô) … 24 (canh chi tiết). */
export const SO_O_LUOI = [4, 6, 8, 12, 24] as const;

/** Bước lưới (px khung) — ô VUÔNG, `soO` ô theo cạnh ngắn. */
export function buocLuoi(frameW: number, frameH: number, soO: number): number {
  const n = Math.max(1, Math.round(soO));
  return Math.min(frameW, frameH) / n;
}

/** Mọi vạch lưới dọc một cạnh dài `dai` (px khung), gốc 0, kể cả vạch 0 và vạch mép nếu trùng bước. */
export function duongLuoi(dai: number, buoc: number): number[] {
  if (!(buoc > 0) || !(dai >= 0)) return [0];
  const out: number[] = [];
  const n = Math.floor(dai / buoc + 1e-6);
  for (let i = 0; i <= n; i++) out.push(i * buoc);
  return out;
}

/* ================================================================================================
 * CANH + CHIA ĐỀU — hàm thuần trên HỘP (px khung, tâm + khổ, chưa xoay — cùng quy ước `designSnap`)
 * ============================================================================================== */

export interface HopCanh {
  id: string;
  cx: number;
  cy: number;
  w: number;
  h: number;
}

export type KieuCanh = 'left' | 'hmid' | 'right' | 'top' | 'vmid' | 'bottom';

/**
 * «CANH THEO» — Photoshop «Align To»: `vungchon` = biên của cả vùng chọn (mọi layer cùng dời về một
 * mép chung), `khung` = khung ảnh (TỪNG layer canh riêng vào khung — năm chữ chọn cùng canh giữa
 * khung là năm chữ đè đúng tâm). Một layer: mọi mốc đều về khung (vùng chọn của một layer là chính nó —
 * canh vào chính nó là nút chết), đúng luật 05/09.
 */
export type MocCanh = 'vungchon' | 'khung';

/** Tâm MỚI của từng hộp khi canh — chỉ trả hộp có dời. */
export function canhHop(items: readonly HopCanh[], k: KieuCanh, moc: MocCanh, frameW: number, frameH: number): Map<string, Diem> {
  const out = new Map<string, Diem>();
  if (!items.length) return out;
  const theoVung = moc === 'vungchon' && items.length >= 2;
  const L = theoVung ? Math.min(...items.map((i) => i.cx - i.w / 2)) : 0;
  const R = theoVung ? Math.max(...items.map((i) => i.cx + i.w / 2)) : frameW;
  const T = theoVung ? Math.min(...items.map((i) => i.cy - i.h / 2)) : 0;
  const B = theoVung ? Math.max(...items.map((i) => i.cy + i.h / 2)) : frameH;
  for (const it of items) {
    let cx = it.cx;
    let cy = it.cy;
    if (k === 'left') cx = L + it.w / 2;
    if (k === 'hmid') cx = (L + R) / 2;
    if (k === 'right') cx = R - it.w / 2;
    if (k === 'top') cy = T + it.h / 2;
    if (k === 'vmid') cy = (T + B) / 2;
    if (k === 'bottom') cy = B - it.h / 2;
    if (cx !== it.cx || cy !== it.cy) out.set(it.id, { x: cx, y: cy });
  }
  return out;
}

/**
 * CHIA ĐỀU KHOẢNG TRỐNG (Photoshop «Distribute Horizontal/Vertical Spacing») — khác nút chia đều TÂM
 * sẵn có: hai hộp NGOÀI CÙNG đứng yên, các hộp giữa xếp lại để mọi khe giữa hai hộp liền nhau BẰNG
 * nhau (hộp to nhỏ khác nhau vẫn cách đều mép). Cần ≥ 3 hộp. Hộp ngoài cùng = mép đầu nhỏ nhất / mép
 * cuối lớn nhất; thứ tự giữa theo mép đầu. Tổng khổ lớn hơn quãng ⇒ khe âm (chồng đều), vẫn đều.
 */
export function chiaDeuKhoang(items: readonly HopCanh[], axis: 'h' | 'v'): Map<string, Diem> {
  const out = new Map<string, Diem>();
  if (items.length < 3) return out;
  const lo = (b: HopCanh): number => (axis === 'h' ? b.cx - b.w / 2 : b.cy - b.h / 2);
  const ext = (b: HopCanh): number => (axis === 'h' ? b.w : b.h);
  const sx = [...items].sort((a, b) => lo(a) - lo(b) || a.id.localeCompare(b.id));
  const dau = sx[0];
  // Hộp CUỐI = hộp có mép cuối lớn nhất (hộp dài có thể bắt đầu sớm mà kết thúc muộn nhất).
  let cuoi = sx[sx.length - 1];
  for (const b of sx) if (lo(b) + ext(b) > lo(cuoi) + ext(cuoi)) cuoi = b;
  const giua = sx.filter((b) => b !== dau && b !== cuoi);
  const batDau = lo(dau);
  const ketThuc = lo(cuoi) + ext(cuoi);
  const tong = sx.reduce((s, b) => s + ext(b), 0);
  const khe = (ketThuc - batDau - tong) / (sx.length - 1);
  let con = batDau + ext(dau) + khe;
  for (const b of giua) {
    const tam = con + ext(b) / 2;
    const cx = axis === 'h' ? tam : b.cx;
    const cy = axis === 'v' ? tam : b.cy;
    if (Math.abs(cx - b.cx) > 1e-9 || Math.abs(cy - b.cy) > 1e-9) out.set(b.id, { x: cx, y: cy });
    con += ext(b) + khe;
  }
  return out;
}
