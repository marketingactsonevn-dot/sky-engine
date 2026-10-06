/**
 * BỘ VẼ PHỐI CẢNH CỦA LỚP THIẾT KẾ (BIEN-DOI) — canvas 2D, KHÔNG biết Fabric.
 *
 * Canvas 2D chỉ có phép AFFINE; phép CHIẾU (bốn góc dời tự do) phải làm bằng tay: dựng cả lớp lên một
 * tấm T ở hệ cục bộ CHƯA phối cảnh, rồi với từng px của tấm đích D (hệ cục bộ ĐÃ phối cảnh) chiếu NGƯỢC
 * về T và lấy mẫu song tuyến trên kênh ĐÃ NHÂN ALPHA (lấy mẫu kênh thô ra viền đen ở mép trong suốt).
 * D đóng dấu lên ctx đang mang CTM của layer (xoay/nghiêng/thang) — đúng khuôn `dongDau` của `hieuUng.ts`.
 *
 * Gọi từ `_render` của năm lớp Fabric (`doiTuong.ts`) qua `veBienDoi` ⇒ khung xem (cache Fabric) và file
 * (`xuat.ts`, cache tắt) đi ĐÚNG một hàm — luật «MỘT `_render` cho màn hình và file». Layer không phối
 * cảnh ⇒ `veBienDoi` gọi thẳng `ve(ctx)`: không tấm, không lệnh vẽ nào khác (IDENTITY theo cấu trúc).
 *
 * NGHĨA: phối cảnh là phép biến đổi CUỐI của lớp — áp lên lớp ĐÃ vẽ đủ hiệu ứng (bóng, viền, mặt nạ),
 * như in lớp ra giấy rồi dán lên mặt phẳng nghiêng. Photoshop (Smart Object) vẽ hiệu ứng SAU phép biến
 * đổi; SKY chọn một đường duy nhất cho mọi thứ trong lớp để mặt nạ, clipping, bóng không phải mỗi thứ
 * một phép chiếu riêng — ghi ở nợ của mục.
 *
 * ĐỘ NÉT: T dựng dày hơn thang thiết bị theo độ PHÓNG lớn nhất của phép chiếu (cạnh bị kéo dài ra), tối
 * đa ×2 — góc kéo xa không thành vệt nhoè. Chỗ bị ÉP (cạnh co lại) lấy mẫu song tuyến không lọc trước —
 * phối cảnh rất gắt có thể răng cưa nhẹ ở phía xa.
 */
import type { DesignLayer } from '../../lib/design';
import { apMaTran, khungBao, lePhoiCanh, maTranPhoiCanh, nghiengOf, nghichDao, phoiCanhTacDung, type MaTran3, type PhoiCanh } from '../../lib/designBienDoi';
import { canvasTam } from './hieuUng';

type Ctx = CanvasRenderingContext2D;

/** Trần thang dựng tấm nguồn so với thang thiết bị. */
const TRAN_PHONG = 2;

/** Độ phóng lớn nhất (≥ 1) — tỉ số dài cạnh sau/trước phép chiếu trên bốn cạnh hộp. */
function doPhong(m: MaTran3, w: number, h: number): number {
  const g = [
    [-w / 2, -h / 2],
    [w / 2, -h / 2],
    [w / 2, h / 2],
    [-w / 2, h / 2],
  ].map(([x, y]) => apMaTran(m, x, y));
  let k = 1;
  for (let i = 0; i < 4; i++) {
    const a = g[i];
    const b = g[(i + 1) % 4];
    const goc = i % 2 === 0 ? w : h;
    if (goc > 0) k = Math.max(k, Math.hypot(b.x - a.x, b.y - a.y) / goc);
  }
  return Number.isFinite(k) ? k : 1;
}

/**
 * THANG THẬT của CTM (px cảnh → px thiết bị), BỎ phần nghiêng: CTM = k·R·Kx·Ky và det(Kx·Ky) = 1 ⇒
 * k = √|det|. Hai đường nhìn CTM khác nhau — cache Fabric vẽ đối tượng KHÔNG xoay/nghiêng (CTM = zoom),
 * đường xuất vẽ thẳng CÓ xoay + nghiêng — nhưng cùng ra một k, nên tấm dựng ở hai đường cùng lưới px
 * (màn hình = file). Không nghiêng ⇒ trùng `ctmCua(ctx).s` (= hypot(a, b)).
 */
function thangThuc(ctx: Ctx): number {
  const m = ctx.getTransform();
  const k = Math.sqrt(Math.abs(m.a * m.d - m.b * m.c));
  return Number.isFinite(k) && k > 0 ? k : 1;
}

/** Đóng dấu tấm lên ctx đang mang CTM của layer — cùng phép `dongDau` của `hieuUng.ts`. */
function dongDau(ctx: Ctx, t: ReturnType<typeof canvasTam>): void {
  ctx.drawImage(t.cv, t.x0, t.y0, t.W / t.s, t.H / t.s);
}

/**
 * Vẽ `ve` (vẽ lớp ở hệ cục bộ chưa phối cảnh, gốc tâm, hộp `w×h`, thò ra tối đa `le` px cảnh) qua phép
 * chiếu `pc` lên `ctx`. Phép chiếu hỏng (suy biến, qua chân trời) ⇒ vẽ thẳng như không phối cảnh.
 *
 * LƯỚI: tấm đích D neo cùng lưới px với góc hộp (−w/2, −h/2) — lệch một số NGUYÊN px thiết bị. Ở khung
 * xem, D đóng dấu vào cache Fabric (cũng neo theo hộp) KHÔNG lấy mẫu lại, rồi cache mới xoay/nghiêng một
 * lần; ở file D xoay/nghiêng một lần — cùng một phép lấy mẫu ⇒ màn hình = file (đo T3). D neo lệch lưới
 * thì khung xem lấy mẫu HAI lần (đo trước khi neo: 1 866 px lệch ở chữ, 2 486 px ở hình xoay 15°).
 */
export function veQuaPhoiCanh(ctx: Ctx, pc: PhoiCanh, w: number, h: number, le: number, ve: (c: Ctx) => void): void {
  const m = maTranPhoiCanh(pc, w, h);
  const inv = nghichDao(m);
  const leVe = khungBao(m, w, h, le) ? le : 0;
  const bao = khungBao(m, w, h, leVe);
  if (!inv || !bao || w <= 0 || h <= 0) {
    ve(ctx);
    return;
  }
  const s = thangThuc(ctx);
  const sT = s * Math.min(TRAN_PHONG, doPhong(m, w, h));
  const T = canvasTam(sT, { x: -w / 2, y: -h / 2, w, h }, leVe);
  ve(T.c);
  const nguon = T.c.getImageData(0, 0, T.W, T.H).data;
  // D neo lưới hộp: lùi từ (−w/2, −h/2) một số NGUYÊN px thiết bị cho tới trùm hộp bao + 1 px.
  const dx0 = -w / 2 - Math.ceil((-w / 2 - bao.x0) * s + 1) / s;
  const dy0 = -h / 2 - Math.ceil((-h / 2 - bao.y0) * s + 1) / s;
  const D = canvasTam(s, { x: dx0, y: dy0, w: bao.x1 - dx0 + 1 / s, h: bao.y1 - dy0 + 1 / s }, 0);
  const img = D.c.createImageData(D.W, D.H);
  const dich = img.data;
  const TW = T.W;
  const TH = T.H;
  // Chiếu ngược theo hàng: X, Y, Z tuyến tính theo i ⇒ cộng dồn, chia một lần mỗi px.
  const dX = inv[0] / s;
  const dY = inv[3] / s;
  const dZ = inv[6] / s;
  const lx0 = D.x0 + 0.5 / s;
  for (let j = 0; j < D.H; j++) {
    const ly = D.y0 + (j + 0.5) / s;
    let X = inv[0] * lx0 + inv[1] * ly + inv[2];
    let Y = inv[3] * lx0 + inv[4] * ly + inv[5];
    let Z = inv[6] * lx0 + inv[7] * ly + inv[8];
    let o = j * D.W * 4;
    for (let i = 0; i < D.W; i++, X += dX, Y += dY, Z += dZ, o += 4) {
      if (Z <= 0) continue;
      const fx = (X / Z - T.x0) * sT - 0.5;
      const fy = (Y / Z - T.y0) * sT - 0.5;
      if (fx <= -1 || fy <= -1 || fx >= TW || fy >= TH) continue;
      const x0 = Math.floor(fx);
      const y0 = Math.floor(fy);
      const ax = fx - x0;
      const ay = fy - y0;
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      if (x0 >= 0 && y0 >= 0 && x0 + 1 < TW && y0 + 1 < TH) {
        // Lòng tấm (gần như mọi px): bốn điểm cùng trong tấm — tính thẳng, không vòng, không nhánh.
        const k00 = (y0 * TW + x0) * 4;
        const k10 = k00 + 4;
        const k01 = k00 + TW * 4;
        const k11 = k01 + 4;
        const w00 = (1 - ax) * (1 - ay) * nguon[k00 + 3];
        const w10 = ax * (1 - ay) * nguon[k10 + 3];
        const w01 = (1 - ax) * ay * nguon[k01 + 3];
        const w11 = ax * ay * nguon[k11 + 3];
        a = w00 + w10 + w01 + w11;
        if (a <= 0) continue;
        dich[o] = (nguon[k00] * w00 + nguon[k10] * w10 + nguon[k01] * w01 + nguon[k11] * w11) / a;
        dich[o + 1] = (nguon[k00 + 1] * w00 + nguon[k10 + 1] * w10 + nguon[k01 + 1] * w01 + nguon[k11 + 1] * w11) / a;
        dich[o + 2] = (nguon[k00 + 2] * w00 + nguon[k10 + 2] * w10 + nguon[k01 + 2] * w01 + nguon[k11 + 2] * w11) / a;
        dich[o + 3] = a;
        continue;
      }
      // Mép tấm: bốn điểm lấy mẫu, ngoài tấm = trong suốt; cộng dồn kênh ĐÃ nhân alpha.
      for (let t = 0; t < 4; t++) {
        const xx = x0 + (t & 1);
        const yy = y0 + (t >> 1);
        if (xx < 0 || yy < 0 || xx >= TW || yy >= TH) continue;
        const k = (yy * TW + xx) * 4;
        const al = nguon[k + 3];
        if (al === 0) continue;
        const wt = ((t & 1) ? ax : 1 - ax) * ((t >> 1) ? ay : 1 - ay) * al;
        r += nguon[k] * wt;
        g += nguon[k + 1] * wt;
        b += nguon[k + 2] * wt;
        a += wt;
      }
      if (a <= 0) continue;
      dich[o] = r / a;
      dich[o + 1] = g / a;
      dich[o + 2] = b / a;
      dich[o + 3] = a;
    }
  }
  D.c.putImageData(img, 0, 0);
  dongDau(ctx, D);
  T.cv.width = 1;
  T.cv.height = 1;
  D.cv.width = 1;
  D.cv.height = 1;
}

interface DoiTuongCoHop {
  layer: DesignLayer;
  width: number;
  height: number;
}

/**
 * CỬA VÀO DUY NHẤT từ `_render` của lớp Fabric. Ba ca:
 *   · không nghiêng, không phối cảnh ⇒ `ve(ctx)` NGUYÊN VĂN (IDENTITY theo cấu trúc — không tấm nào);
 *   · phối cảnh ⇒ `veQuaPhoiCanh`;
 *   · CHỈ nghiêng ⇒ vẽ lớp lên MỘT tấm ở hệ cục bộ KHÔNG nghiêng rồi đóng dấu lên ctx (CTM mang nghiêng).
 *     Vì sao không để ctx nghiêng vẽ thẳng (vector): canvas KHÔNG nghiêng bóng (`shadowBlur/Offset` đo px
 *     thiết bị) và Chrome vẽ glyph emoji màu dưới CTM xiên khác hẳn bản cache — đo trước khi làm tấm:
 *     emoji nghiêng màn hình ≠ file 23 589 px (IoU vùng phủ 0,77), hình có bóng 14 475 px (xoay cùng góc:
 *     0 px). Cache Fabric vẫn vẽ đối tượng không nghiêng rồi mới nghiêng cả tấm — nên ĐƯỜNG FILE phải làm
 *     đúng như thế thì hai bên mới nói một điều: nghiêng là nghiêng CẢ LỚP (nội dung + bóng), như phối cảnh.
 * `le` = lề nội dung của lớp (bóng, viền, bóng nước…) — cùng số lớp dùng nới cache.
 */
export function veBienDoi(ctx: Ctx, o: DoiTuongCoHop, le: number, ve: (c: Ctx) => void): void {
  const pc = o.layer ? phoiCanhTacDung(o.layer) : null;
  if (pc) {
    veQuaPhoiCanh(ctx, pc, o.width, o.height, le, ve);
    return;
  }
  const ng = o.layer ? nghiengOf(o.layer) : { x: 0, y: 0 };
  if (ng.x === 0 && ng.y === 0) {
    ve(ctx);
    return;
  }
  const T = canvasTam(thangThuc(ctx), { x: -o.width / 2, y: -o.height / 2, w: o.width, h: o.height }, le);
  ve(T.c);
  dongDau(ctx, T);
  T.cv.width = 1;
  T.cv.height = 1;
}

/**
 * Lề cache (px cảnh, đối xứng) của lớp khi có phối cảnh: lề cũ `leCu` nếu không phối cảnh (số cũ nguyên
 * vẹn); có thì nới thêm phần tứ giác thò khỏi hộp + `leVe`.
 */
export function leCacheBienDoi(o: DoiTuongCoHop, leCu: number, leVe: number): number {
  const pc = o.layer ? phoiCanhTacDung(o.layer) : null;
  if (!pc) return leCu;
  return Math.max(leCu, leVe) + lePhoiCanh(pc, o.width, o.height, leVe);
}
