/**
 * KIỂU NỐI BEZIER CHO MỐC — hình học của MỘT đoạn `kieu: 'bezier'` (HM-FC-09).
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * ĐOẠN BEZIER LÀ MƯỜI HAI KHÚC THẲNG — ĐÓ LÀ ĐỊNH NGHĨA, KHÔNG PHẢI MỘT PHÉP XẤP XỈ LÚC XUẤT
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Một đường cong CSS `cubic-bezier(x1,y1,x2,y2)` nói «tiến độ y theo tham số s», còn thời gian là
 * x(s). Muốn biết giá trị TẠI một giây thì phải giải ngược x(s) = u — ffmpeg không có vòng lặp
 * (biểu thức `t` chỉ có `if` lồng), nên file ra KHÔNG dựng được đúng đường cong ấy. Nên SKY định
 * nghĩa lại: đoạn bezier = đường gấp khúc qua `SO_KHUC_BEZIER + 1` điểm NẰM TRÊN đường cong thật.
 * Khung xem trước (`giaTriTai`) nội suy trong ĐÚNG bảng điểm ấy, biểu thức ffmpeg
 * (`bieuThucDuongCong`) dựng ĐÚNG các khúc ấy — màn hình và file ra là một đường, không phải hai
 * đường «gần nhau».
 *
 * ĐIỂM MẪU CHIA ĐỀU THEO THAM SỐ s, KHÔNG THEO GIỜ u — đo 24/09 trên năm đường dựng sẵn: chia đều
 * theo giờ lệch đường thật tới 1,85 % biên độ (chậm dần [0,0,.2,1] ở sát đầu, chỗ dốc nhất); chia đều
 * theo s thì mẫu tự dày ở chỗ đường đổi nhanh và lệch ≤ 0,56 % — cùng 12 khúc, cùng độ dài biểu thức.
 * Không cần giải gì để dựng bảng: mỗi mẫu (x(s), y(s)) là một điểm đúng của đường cong.
 *
 * Phép giải ngược bằng CHIA ĐÔI (`thamSoTai`) vẫn cần ở hai chỗ: chẻ đoạn khi đặt mốc giữa đoạn
 * (`chiaBezier`, de Casteljau tại s ứng với giây ấy) và gate đo sai số so với đường thật.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * NGUỒN — học từ OpenCut classic (MIT), viết lại theo cách SKY
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * `apps/web/src/animation/bezier.ts` (giải tiến độ theo giờ bằng chia đôi), `curve-bridge.ts` (đoạn
 * chuẩn hoá [x1,y1,x2,y2], kẹp x về [0,1]) và năm đường dựng sẵn CHÉP NGUYÊN SỐ từ
 * `apps/web/src/timeline/components/graph-editor/easing-presets.ts` (nhánh `pre-rewrite`). Đường
 * «Linear» thứ sáu của OpenCut KHÔNG thành một bezier ở đây: nó chính là `linear` sẵn có — một sự
 * thật, một kiểu. Khác upstream: mẫu chia theo s và bảng 12 khúc (ở trên), 32 vòng chia đôi (20),
 * y kẹp [−1, 2] (upstream không kẹp), làm tròn 6 chữ số.
 *
 *   Copyright 2025-2026 OpenCut
 *
 *   Permission is hereby granted, free of charge, to any person obtaining a copy of this software
 *   and associated documentation files (the “Software”), to deal in the Software without
 *   restriction, including without limitation the rights to use, copy, modify, merge, publish,
 *   distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the
 *   Software is furnished to do so, subject to the following conditions:
 *
 *   The above copyright notice and this permission notice shall be included in all copies or
 *   substantial portions of the Software.
 *
 *   THE SOFTWARE IS PROVIDED “AS IS”, WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING
 *   BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND
 *   NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM,
 *   DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 *   OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
 *
 * File này KHÔNG import `duongCong.ts` (nó là người dùng của file này) — chỉ số và mảng số.
 */

/** Bốn số [x1, y1, x2, y2] của `cubic-bezier`, P0 = (0,0) và P3 = (1,1) ngầm định. */
export type Bz = readonly [number, number, number, number];

/** Số khúc thẳng của MỘT đoạn bezier — ở khung xem lẫn biểu thức ffmpeg. */
export const SO_KHUC_BEZIER = 12;

/** Trần của y1/y2: đủ cho «nảy» (1,275) và kiểu «lùi rồi lao» (−0,55 · 1,55), chặn số rác trong file. */
const Y_MIN = -1;
const Y_MAX = 2;
/** 6 chữ số: đủ để chẻ-rồi-ghép trùng đường gốc dưới 1e-5 biên độ; không phồng con dấu. */
const tron6 = (x: number): number => Number(x.toFixed(6));
const kep = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x));

/**
 * NĂM ĐƯỜNG DỰNG SẴN — số chép nguyên từ OpenCut classic (MIT). `id` là khoá ổn định (gate, thuộc
 * tính DOM); nhãn hiển thị do giao diện đặt qua i18n.
 */
export const BEZIER_DUNG_SAN: ReadonlyArray<{ id: 'smooth' | 'ease-out' | 'ease-in' | 'ease-in-out' | 'pop'; bz: Bz }> = [
  { id: 'smooth', bz: [0.25, 0.1, 0.25, 1] },
  { id: 'ease-out', bz: [0, 0, 0.2, 1] },
  { id: 'ease-in', bz: [0.8, 0, 1, 1] },
  { id: 'ease-in-out', bz: [0.4, 0, 0.2, 1] },
  { id: 'pop', bz: [0.175, 0.885, 0.32, 1.275] },
];

/**
 * DỌN BỐN SỐ về dạng lưu được, hoặc `null` khi không phải bốn số hữu hạn. x kẹp [0, 1] (đường giờ
 * luôn đi tới — điều kiện để x(s) đơn điệu, tức mỗi giây đúng một giá trị), y kẹp [−1, 2].
 *
 * TRẢ LẠI CHÍNH MẢNG VÀO khi nó đã sạch: `chuanHoa` gọi hàm này trên mọi đường của mọi khung xem,
 * và bảng mẫu nhớ theo tham chiếu (`bangMau`) — dữ liệu trong store đã sạch sau lần ghi đầu, nên
 * đường nóng không cấp phát mảng nào.
 */
export function chuanBz(raw: unknown): Bz | null {
  if (!Array.isArray(raw)) return null;
  if (daSach.has(raw)) return raw as unknown as Bz;
  if (raw.length !== 4 || !raw.every((v) => typeof v === 'number' && Number.isFinite(v))) return null;
  const [a, b, c, d] = raw as number[];
  const sach: Bz = [tron6(kep(a, 0, 1)), tron6(kep(b, Y_MIN, Y_MAX)), tron6(kep(c, 0, 1)), tron6(kep(d, Y_MIN, Y_MAX))];
  const ra = sach[0] === a && sach[1] === b && sach[2] === c && sach[3] === d ? (raw as unknown as Bz) : sach;
  daSach.add(ra);
  return ra;
}

/**
 * Mảng `bz` đã qua `chuanBz` và SẠCH — theo tham chiếu. Khung xem gọi `chuanHoa` (⇒ `chuanBz`) cho mỗi
 * kênh mỗi khung, trên CÙNG mảng của store: lần thứ hai trở đi chỉ còn một phép tra. Ai sửa tại chỗ
 * một mảng đã sạch thì mất bảo đảm — không chỗ nào làm thế: store thay mảng, không vá mảng.
 */
const daSach = new WeakSet<object>();

/** Toạ độ một chiều của cubic Bezier với P0 = 0, P3 = 1. */
function bac3(s: number, p1: number, p2: number): number {
  const m = 1 - s;
  return 3 * m * m * s * p1 + 3 * m * s * s * p2 + s * s * s;
}

/**
 * THAM SỐ s mà x(s) = u — chia đôi 32 vòng (OpenCut `solveBezierProgressForTime`: 20 vòng). x kẹp
 * [0, 1] nên x(s) không giảm, chia đôi luôn hội tụ; sai số s ≤ 2⁻³².
 */
export function thamSoTai(u: number, bz: Bz): number {
  if (!(u > 0)) return 0;
  if (u >= 1) return 1;
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 32; i += 1) {
    const giua = (lo + hi) / 2;
    if (bac3(giua, bz[0], bz[2]) < u) lo = giua;
    else hi = giua;
  }
  return (lo + hi) / 2;
}

/** Tiến độ của ĐƯỜNG THẬT tại giờ chuẩn hoá u — chỉ cho phép đo và phép chẻ, KHÔNG cho khung xem. */
export function tienDoThat(u: number, bz: Bz): number {
  return bac3(thamSoTai(u, bz), bz[1], bz[3]);
}

/** Bảng mẫu: `u[k]`, `y[k]` với k = 0…12, u[0] = y[0] = 0, u[12] = y[12] = 1. */
export interface BangMauBezier {
  readonly u: Float64Array;
  readonly y: Float64Array;
}

const soBang = new WeakMap<Bz, BangMauBezier>();

/** Bảng mười ba điểm của một đoạn — nhớ theo tham chiếu `bz` (xem `chuanBz`). */
export function bangMau(bz: Bz): BangMauBezier {
  const co = soBang.get(bz);
  if (co) return co;
  const u = new Float64Array(SO_KHUC_BEZIER + 1);
  const y = new Float64Array(SO_KHUC_BEZIER + 1);
  for (let k = 1; k < SO_KHUC_BEZIER; k += 1) {
    const s = k / SO_KHUC_BEZIER;
    u[k] = bac3(s, bz[0], bz[2]);
    y[k] = bac3(s, bz[1], bz[3]);
  }
  // Hai đầu GÁN THẲNG — không để 1 − 1e-16 của phép cộng làm mốc cuối lệch giá trị mốc kế.
  u[SO_KHUC_BEZIER] = 1;
  y[SO_KHUC_BEZIER] = 1;
  const bang = { u, y };
  soBang.set(bz, bang);
  return bang;
}

/**
 * HỆ SỐ (tiến độ) tại giờ chuẩn hoá u ∈ [0, 1] — nội suy thẳng trong bảng mẫu. Đây là phép khung
 * xem dùng; biểu thức ffmpeg dựng đúng các khúc của cùng bảng.
 */
export function heSoBezier(u: number, bz: Bz): number {
  if (!(u > 0)) return 0;
  if (u >= 1) return 1;
  const { u: U, y: Y } = bangMau(bz);
  let k = 0;
  while (k < SO_KHUC_BEZIER - 1 && U[k + 1] <= u) k += 1;
  const nhip = U[k + 1] - U[k];
  return nhip > 0 ? Y[k] + ((Y[k + 1] - Y[k]) * (u - U[k])) / nhip : Y[k + 1];
}

/** Tiến độ nhỏ nhất / lớn nhất mà đoạn đi qua — ở ĐỈNH của đường gấp khúc (tức trong bảng mẫu). */
export function cucTriBezier(bz: Bz): { thap: number; cao: number } {
  const { y } = bangMau(bz);
  let thap = 0;
  let cao = 1;
  for (let k = 1; k < y.length - 1; k += 1) {
    if (y[k] < thap) thap = y[k];
    if (y[k] > cao) cao = y[k];
  }
  return { thap, cao };
}

/**
 * CHẺ ĐOẠN tại giờ chuẩn hoá u (de Casteljau tại s = `thamSoTai(u)`), trả hai đoạn đã CHUẨN HOÁ lại
 * về hộp đơn vị của riêng chúng — để đặt một mốc mới giữa đoạn mà đường thật không đổi dáng.
 *
 * `null` chỉ khi u sát hai đầu (không có gì để chẻ). Một nửa có biên độ ≈ 0 (tiến độ tại điểm chẻ
 * ≈ 0 hay ≈ 1 — «nảy» cắt đúng chỗ nó chạm lại đích) giữ bz gốc: nửa phẳng không mang chuyển động
 * nào, dáng của nó không vẽ ra gì.
 *
 * GIỚI HẠN CỐ Ý — nửa «biên độ nhỏ mà dáng lớn»: «nảy» chẻ sát chỗ nó vượt đích (tiến độ 0,92 hay
 * 1,02) để lại một nửa đi 0,08 biên độ nhưng vòng quá đích gấp mấy lần thế; chuẩn hoá về hộp của nó
 * cho y ngoài [−1, 2] và `chuanBz` kẹp lại ⇒ nửa ấy mất bớt cú vượt (đo 24/09: 2/45 điểm chẻ của năm
 * đường dựng sẵn, lệch 3,5 % và 5,7 % biên độ, đều ở «nảy»). Không nới trần: bz lưu TƯƠNG ĐỐI với hai
 * mốc, nên một nửa y ≈ 5 sẽ vượt gấp năm lần ngay khi người dựng đổi giá trị mốc mới — hỏng to hơn
 * cái lệch nó chữa.
 */
export function chiaBezier(bz: Bz, u: number): [Bz, Bz] | null {
  if (!(u > 1e-6) || !(u < 1 - 1e-6)) return null;
  const s = thamSoTai(u, bz);
  const lerp = (a: number, b: number) => a + (b - a) * s;
  // Hai trục, cùng một phép: P0 = 0, P1, P2, P3 = 1.
  const chia = (p1: number, p2: number) => {
    const a = lerp(0, p1);
    const b = lerp(p1, p2);
    const c = lerp(p2, 1);
    const d = lerp(a, b);
    const e = lerp(b, c);
    const f = lerp(d, e);
    return { trai: [a, d, f] as const, phai: [f, e, c] as const };
  };
  const x = chia(bz[0], bz[2]);
  const y = chia(bz[1], bz[3]);
  const xs = x.trai[2];
  const ys = y.trai[2];
  if (!(xs > 1e-9) || !(xs < 1 - 1e-9)) return null;
  const trai = Math.abs(ys) < 1e-6 ? bz : chuanBz([x.trai[0] / xs, y.trai[0] / ys, x.trai[1] / xs, y.trai[1] / ys]);
  const phai = Math.abs(1 - ys) < 1e-6 ? bz : chuanBz([
    (x.phai[1] - xs) / (1 - xs), (y.phai[1] - ys) / (1 - ys),
    (x.phai[2] - xs) / (1 - xs), (y.phai[2] - ys) / (1 - ys),
  ]);
  return trai && phai ? [trai, phai] : null;
}
