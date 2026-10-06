/**
 * MẶT NẠ TỰ DO (BEZIER) CỦA CLIP — hình thứ năm của hệ mặt nạ FC-4 (HM-FC-24).
 *
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 * MỘT PHÉP RASTER CHO HAI KHÁCH: khung xem và file ra vẽ CÙNG một tấm alpha
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 * Bốn hình cũ là biểu thức `geq` (xuất) + nguyên thuỷ canvas (xem thử) — hai bản dịch của một
 * công thức. Đường cong Bezier thì `geq` không viết nổi, nên hình này đi đường khác HẲN: hàm
 * `rasterMatNaTuDo` dưới đây tô đa giác + đo khoảng cách tới mép (distance transform) + smoothstep,
 * ra MỘT tấm alpha 0…255. Lúc xuất, tấm ấy thành PNG nạp vào ffmpeg (`services/matNaTuDoStage.ts`
 * → `chuoiMatNaTuDo` bên `engine/chuoiMatNa.ts`); lúc xem thử, CHÍNH hàm ấy vẽ ra canvas phủ video.
 * Không bản chép thứ hai của hình học — chỗ lệch duy nhất còn lại là độ phân giải (khung xem nhỏ
 * hơn file ra), và gate `check:cut:matna` đo nó bằng IoU trên render thật.
 *
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 * MÉP MỀM BẰNG KHOẢNG CÁCH, KHÔNG BẰNG GBLUR
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 * `gblur` làm mềm bằng cách TRUNG BÌNH vùng lân cận: một vật mảnh hơn bán kính mờ (sợi tóc, mép
 * voan, khe cửa) bị trung bình với nền và nhạt dần theo feather. Ở đây alpha là hàm của KHOẢNG CÁCH
 * có dấu tới mép gần nhất: mép 50 % nằm ĐÚNG mép hình, dải mềm đều hai phía, và tâm mọi vật trong mặt
 * nạ luôn ≥ 50 % dù feather lớn tới đâu. Đo (gate G6, vạch 4 px @1080): feather 0,02 — gblur 46 %,
 * khoảng cách 53 %; feather 0,08 — gblur 15 %, khoảng cách 51 %. Ở feather thường hai cách gần nhau;
 * khác biệt lộ ra ở feather lớn.
 *
 * Độ rộng dải mép chọn để CẢM GIÁC núm «Feather» y như bốn hình cũ: gblur σ = feather·H cho dải
 * 10–90 % rộng 2,56·σ; smoothstep trên dải 2·R cho 10–90 % rộng 0,608·2·R ⇒ R = 2,1·feather·H.
 * Đổi hình từ elip sang tự do ở cùng một số Feather thì mép mềm y như cũ.
 *
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 * TOẠ ĐỘ
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 * Điểm neo theo tỉ lệ 0…1 của khung MEDIA (cùng hợp đồng `core/matNa.ts`); tay cầm là ĐỘ LỆCH so
 * với điểm neo, cùng đơn vị. Đường Bezier bất biến qua phép co giãn trục, nên cùng một dãy điểm
 * cho cùng một hình ở mọi khổ.
 *
 * Mô hình điểm (neo + tay vào + tay ra), phép chèn điểm bằng de Casteljau và phép tìm điểm gần
 * nhất trên một đoạn học từ OpenCut `apps/web/src/masks/freeform/path.ts` (nhánh pre-rewrite),
 * viết lại theo cách SKY. Giấy phép MIT của phần đó:
 *
 *   Copyright 2025-2026 OpenCut
 *
 *   Permission is hereby granted, free of charge, to any person obtaining a copy of this software
 *   and associated documentation files (the "Software"), to deal in the Software without
 *   restriction, including without limitation the rights to use, copy, modify, merge, publish,
 *   distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the
 *   Software is furnished to do so, subject to the following conditions:
 *
 *   The above copyright notice and this permission notice shall be included in all copies or
 *   substantial portions of the Software.
 *
 *   THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING
 *   BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND
 *   NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM,
 *   DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 *   OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
 *
 * Distance transform: thuật toán Felzenszwalb–Huttenlocher (2012, «Distance Transforms of Sampled
 * Functions») — toán công khai, viết lại.
 */

/** Một điểm neo của đường tự do. Tay cầm VẮNG = 0 (góc nhọn). */
export interface DiemTuDo {
  x: number;
  y: number;
  /** Tay VÀO (phía điểm trước), độ lệch so với neo. */
  vaoX?: number;
  vaoY?: number;
  /** Tay RA (phía điểm sau), độ lệch so với neo. */
  raX?: number;
  raY?: number;
}

/** Ít hơn ba điểm thì không khép thành vùng. */
export const SO_DIEM_TOI_THIEU = 3;
/** Trần số điểm — file sửa tay ghi 10 000 điểm thì con dấu và raster vẫn có đáy. */
export const SO_DIEM_TOI_DA = 128;
/** R = HE_SO_DAI_MEP · feather · H — xem khối «MÉP MỀM» đầu file. */
export const HE_SO_DAI_MEP = 2.1;

const kep = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const soHuuHan = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/**
 * Chuẩn hoá dãy điểm đọc từ file dự án hay từ UI — hay `null` khi không đủ ba điểm hợp lệ.
 *
 * Neo được phép ra NGOÀI khung một chút (−1…2): khoanh «hai phần ba bên trái» là kéo hai điểm ra
 * ngoài mép — kẹp về 0…1 là cắt mất đúng ý người dựng. Tay cầm kẹp ±2.
 */
export function diemTuDoCua(raw: unknown): DiemTuDo[] | null {
  if (!Array.isArray(raw)) return null;
  const ra: DiemTuDo[] = [];
  for (const p of raw.slice(0, SO_DIEM_TOI_DA)) {
    if (!p || typeof p !== 'object') continue;
    const d = p as Record<string, unknown>;
    if (!soHuuHan(d.x) || !soHuuHan(d.y)) continue;
    const diem: DiemTuDo = { x: kep(d.x, -1, 2), y: kep(d.y, -1, 2) };
    const tay = (k: 'vaoX' | 'vaoY' | 'raX' | 'raY') => {
      const v = d[k];
      if (soHuuHan(v) && v !== 0) diem[k] = kep(v, -2, 2);
    };
    tay('vaoX'); tay('vaoY'); tay('raX'); tay('raY');
    ra.push(diem);
  }
  return ra.length >= SO_DIEM_TOI_THIEU ? ra : null;
}

/** Chuỗi con dấu của dãy điểm — 4 chữ số thập phân, cùng độ mịn `digestMatNa`. */
export function digestDiemTuDo(diem: readonly DiemTuDo[]): string {
  const r = (v: number | undefined) => (v ?? 0).toFixed(4);
  return diem.map((p) => `${r(p.x)},${r(p.y)},${r(p.vaoX)},${r(p.vaoY)},${r(p.raX)},${r(p.raY)}`).join(';');
}

/** Hằng Bezier xấp xỉ cung tròn một phần tư. */
const KAPPA = 0.5522847498;

/**
 * DÃY ĐIỂM KHỞI ĐẦU khi người dựng đổi một mặt nạ sẵn có sang «Tự do» — cùng hình, cùng chỗ,
 * để cú đổi không làm mặt nạ nhảy: elip ⇒ bốn điểm Bezier xấp xỉ elip; chữ nhật/bo góc ⇒ bốn góc;
 * chia đôi ⇒ nửa trái của khung.
 */
export function diemTuHinh(m: { hinh: string; x: number; y: number; rong: number; cao: number }): DiemTuDo[] {
  const { x, y, rong: a, cao: b } = m;
  if (m.hinh === 'elip') {
    return [
      { x, y: y - b, vaoX: -a * KAPPA, raX: a * KAPPA },
      { x: x + a, y, vaoY: -b * KAPPA, raY: b * KAPPA },
      { x, y: y + b, vaoX: a * KAPPA, raX: -a * KAPPA },
      { x: x - a, y, vaoY: b * KAPPA, raY: -b * KAPPA },
    ];
  }
  if (m.hinh === 'tuyenTinh') {
    return [{ x: 0, y: 0 }, { x, y: 0 }, { x, y: 1 }, { x: 0, y: 1 }];
  }
  return [
    { x: x - a, y: y - b },
    { x: x + a, y: y - b },
    { x: x + a, y: y + b },
    { x: x - a, y: y + b },
  ];
}

/** Hộp bao của các điểm NEO (tâm + nửa cạnh) — giữ `x/y/rong/cao` sát hình khi đổi ngược về hình cũ. */
export function hopBaoTuDo(diem: readonly DiemTuDo[]): { x: number; y: number; rong: number; cao: number } {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of diem) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }
  return { x: kep((x0 + x1) / 2, 0, 1), y: kep((y0 + y1) / 2, 0, 1), rong: kep((x1 - x0) / 2, 0.005, 1), cao: kep((y1 - y0) / 2, 0.005, 1) };
}

// ─────────────────────────────────────────────────────────────────────────────
// ĐOẠN BEZIER — hình học thuần, trong hệ toạ độ bất kỳ (px khung xem, px file ra)
// ─────────────────────────────────────────────────────────────────────────────

interface Diem2 { x: number; y: number }
export interface HopVe { x: number; y: number; width: number; height: number }

/** Bốn điểm điều khiển của đoạn `i` (từ điểm i tới điểm i+1, khép vòng), trong khung `rect`. */
export function doanBezier(diem: readonly DiemTuDo[], i: number, rect: HopVe): [Diem2, Diem2, Diem2, Diem2] {
  const a = diem[i];
  const b = diem[(i + 1) % diem.length];
  const X = (v: number) => rect.x + v * rect.width;
  const Y = (v: number) => rect.y + v * rect.height;
  return [
    { x: X(a.x), y: Y(a.y) },
    { x: X(a.x + (a.raX ?? 0)), y: Y(a.y + (a.raY ?? 0)) },
    { x: X(b.x + (b.vaoX ?? 0)), y: Y(b.y + (b.vaoY ?? 0)) },
    { x: X(b.x), y: Y(b.y) },
  ];
}

function diemBezier(p: readonly [Diem2, Diem2, Diem2, Diem2], t: number): Diem2 {
  const u = 1 - t;
  const a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t;
  return { x: a * p[0].x + b * p[1].x + c * p[2].x + d * p[3].x, y: a * p[0].y + b * p[1].y + c * p[2].y + d * p[3].y };
}

/** Đường `d` của SVG cho cả vòng — lớp tay nắm trên khung xem vẽ nét viền bằng nó. */
export function svgDuongTuDo(diem: readonly DiemTuDo[], rect: HopVe): string {
  if (diem.length < 2) return '';
  const f = (v: number) => Math.round(v * 100) / 100;
  let d = '';
  for (let i = 0; i < diem.length; i++) {
    const [p0, p1, p2, p3] = doanBezier(diem, i, rect);
    if (i === 0) d += `M${f(p0.x)} ${f(p0.y)}`;
    d += `C${f(p1.x)} ${f(p1.y)} ${f(p2.x)} ${f(p2.y)} ${f(p3.x)} ${f(p3.y)}`;
  }
  return `${d}Z`;
}

/**
 * Dẹt vòng Bezier thành đa giác trong hệ `rect`. Số bước mỗi đoạn theo độ dài đa giác điều khiển
 * (~1 bước / 2 px, 4…256) — đoạn thẳng (tay cầm 0) chỉ cần 1 bước và được đúng 1.
 */
export function detDuongTuDo(diem: readonly DiemTuDo[], rect: HopVe): Float64Array {
  const ra: number[] = [];
  for (let i = 0; i < diem.length; i++) {
    const p = doanBezier(diem, i, rect);
    const thang = p[1].x === p[0].x && p[1].y === p[0].y && p[2].x === p[3].x && p[2].y === p[3].y;
    const dai = Math.hypot(p[1].x - p[0].x, p[1].y - p[0].y) + Math.hypot(p[2].x - p[1].x, p[2].y - p[1].y) + Math.hypot(p[3].x - p[2].x, p[3].y - p[2].y);
    const buoc = thang ? 1 : kep(Math.ceil(dai / 2), 4, 256);
    for (let s = 0; s < buoc; s++) {
      const q = diemBezier(p, s / buoc);
      ra.push(q.x, q.y);
    }
  }
  return Float64Array.from(ra);
}

/**
 * Điểm gần nhất trên đường tới `p` (cùng hệ `rect`): đoạn nào, tham số t, khoảng cách px.
 * Lấy mẫu 24 rồi thu hẹp 8 vòng — cách của OpenCut (`findClosestPointOnFreeformSegment`).
 */
export function diemGanNhatTrenDuong(diem: readonly DiemTuDo[], p: Diem2, rect: HopVe): { doan: number; t: number; khoangCach: number } | null {
  if (diem.length < 2) return null;
  let tot: { doan: number; t: number; khoangCach: number } | null = null;
  const kc2 = (q: Diem2) => (q.x - p.x) ** 2 + (q.y - p.y) ** 2;
  for (let i = 0; i < diem.length; i++) {
    const seg = doanBezier(diem, i, rect);
    let bestT = 0;
    let best = kc2(seg[0]);
    for (let s = 1; s <= 24; s++) {
      const d = kc2(diemBezier(seg, s / 24));
      if (d < best) { best = d; bestT = s / 24; }
    }
    let buoc = 1 / 24;
    for (let lap = 0; lap < 8; lap++) {
      for (const t of [bestT - buoc, bestT + buoc]) {
        const tt = kep(t, 0, 1);
        const d = kc2(diemBezier(seg, tt));
        if (d < best) { best = d; bestT = tt; }
      }
      buoc /= 2;
    }
    const kc = Math.sqrt(best);
    if (!tot || kc < tot.khoangCach) tot = { doan: i, t: bestT, khoangCach: kc };
  }
  return tot;
}

/**
 * CHÈN một điểm vào đoạn `doan` tại tham số `t` mà KHÔNG đổi hình (tách de Casteljau): hai tay cầm
 * cạnh chỗ chèn co lại, điểm mới mang hai tay cầm tiếp tuyến. Toạ độ chuẩn hoá (không cần `rect`
 * vì phép tách bất biến qua co giãn trục).
 */
export function chenDiemTuDo(diem: readonly DiemTuDo[], doan: number, t: number): DiemTuDo[] {
  if (diem.length >= SO_DIEM_TOI_DA || doan < 0 || doan >= diem.length) return [...diem];
  const tt = kep(t, 0.001, 0.999);
  const iSau = (doan + 1) % diem.length;
  const [p0, p1, p2, p3] = doanBezier(diem, doan, { x: 0, y: 0, width: 1, height: 1 });
  const lerp = (a: Diem2, b: Diem2): Diem2 => ({ x: a.x + (b.x - a.x) * tt, y: a.y + (b.y - a.y) * tt });
  const p01 = lerp(p0, p1), p12 = lerp(p1, p2), p23 = lerp(p2, p3);
  const p012 = lerp(p01, p12), p123 = lerp(p12, p23);
  const m = lerp(p012, p123);
  const lech = (v: number) => (Math.abs(v) < 1e-9 ? undefined : v);
  const ra = diem.map((d) => ({ ...d }));
  const truoc = ra[doan];
  const sau = ra[iSau];
  truoc.raX = lech(p01.x - truoc.x); truoc.raY = lech(p01.y - truoc.y);
  sau.vaoX = lech(p23.x - sau.x); sau.vaoY = lech(p23.y - sau.y);
  const moi: DiemTuDo = { x: m.x, y: m.y };
  const vx = lech(p012.x - m.x), vy = lech(p012.y - m.y), rx = lech(p123.x - m.x), ry = lech(p123.y - m.y);
  if (vx !== undefined) moi.vaoX = vx;
  if (vy !== undefined) moi.vaoY = vy;
  if (rx !== undefined) moi.raX = rx;
  if (ry !== undefined) moi.raY = ry;
  for (const d of [truoc, sau]) for (const k of ['vaoX', 'vaoY', 'raX', 'raY'] as const) if (d[k] === undefined) delete d[k];
  ra.splice(doan + 1, 0, moi);
  return ra;
}

/** Bỏ điểm `i` — từ chối (trả nguyên dãy) khi còn đúng ba điểm. */
export function xoaDiemTuDo(diem: readonly DiemTuDo[], i: number): DiemTuDo[] {
  if (diem.length <= SO_DIEM_TOI_THIEU || i < 0 || i >= diem.length) return [...diem];
  return diem.filter((_, k) => k !== i);
}

/**
 * Góc nhọn ↔ mượt: điểm có tay cầm ⇒ bỏ cả hai (góc nhọn); điểm góc ⇒ tay cầm song song với dây
 * nối hai điểm kề, dài 1/3 khoảng tới mỗi bên (kiểu Catmull-Rom).
 */
export function doiGocTuDo(diem: readonly DiemTuDo[], i: number): DiemTuDo[] {
  const ra = diem.map((d) => ({ ...d }));
  const p = ra[i];
  if (!p) return ra;
  if (p.vaoX || p.vaoY || p.raX || p.raY) {
    ra[i] = { x: p.x, y: p.y };
    return ra;
  }
  const n = ra.length;
  const a = ra[(i - 1 + n) % n];
  const b = ra[(i + 1) % n];
  const dx = b.x - a.x, dy = b.y - a.y;
  const dai = Math.hypot(dx, dy) || 1;
  const ux = dx / dai, uy = dy / dai;
  const kVao = Math.hypot(p.x - a.x, p.y - a.y) / 3;
  const kRa = Math.hypot(b.x - p.x, b.y - p.y) / 3;
  ra[i] = { x: p.x, y: p.y, vaoX: -ux * kVao, vaoY: -uy * kVao, raX: ux * kRa, raY: uy * kRa };
  return ra;
}

// ─────────────────────────────────────────────────────────────────────────────
// RASTER — MỘT phép cho khung xem và file ra
// ─────────────────────────────────────────────────────────────────────────────

/** Tô đa giác (luật nonzero, như `Path2D.fill()` mặc định) tại TÂM pixel. 1 = trong. */
function toDaGiac(poly: Float64Array, w: number, h: number, ox: number, oy: number): Uint8Array {
  const trong = new Uint8Array(w * h);
  const n = poly.length / 2;
  const cat: { x: number; dir: number }[] = [];
  for (let row = 0; row < h; row++) {
    const yc = row + 0.5 - oy;
    cat.length = 0;
    for (let i = 0; i < n; i++) {
      const x0 = poly[i * 2], y0 = poly[i * 2 + 1];
      const j = (i + 1) % n;
      const x1 = poly[j * 2], y1 = poly[j * 2 + 1];
      if (y0 === y1) continue;
      // Nửa mở [ymin, ymax): một đỉnh nằm đúng dòng quét chỉ được đếm một lần.
      if ((yc >= y0 && yc < y1) || (yc >= y1 && yc < y0)) {
        cat.push({ x: x0 + ((yc - y0) * (x1 - x0)) / (y1 - y0) + ox, dir: y1 > y0 ? 1 : -1 });
      }
    }
    if (cat.length < 2) continue;
    cat.sort((a, b) => a.x - b.x);
    let quanh = 0;
    const goc = row * w;
    for (let k = 0; k < cat.length - 1; k++) {
      quanh += cat[k].dir;
      if (quanh === 0) continue;
      // Pixel c được tô khi tâm c + 0,5 nằm trong [x_k, x_{k+1}).
      const a = Math.max(0, Math.ceil(cat[k].x - 0.5));
      const b = Math.min(w, Math.ceil(cat[k + 1].x - 0.5));
      for (let c = a; c < b; c++) trong[goc + c] = 1;
    }
  }
  return trong;
}

const VO_CUC = 1e20;

/** Distance transform 1 chiều của hàm lấy mẫu `f` (bình phương khoảng cách) — Felzenszwalb–Huttenlocher. */
function edt1d(f: Float64Array, n: number, d: Float64Array, v: Int32Array, z: Float64Array): void {
  let k = 0;
  v[0] = 0;
  z[0] = -Infinity;
  z[1] = Infinity;
  for (let q = 1; q < n; q++) {
    let s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    while (s <= z[k]) {
      k--;
      s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    }
    k++;
    v[k] = q;
    z[k] = s;
    z[k + 1] = Infinity;
  }
  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) k++;
    const dq = q - v[k];
    d[q] = dq * dq + f[v[k]];
  }
}

/** Bình phương khoảng cách Ơ-clít từ mỗi pixel tới pixel NGUỒN gần nhất (`g` = 0 ở nguồn, VO_CUC nơi khác). Sửa tại chỗ. */
function edt2d(g: Float64Array, w: number, h: number): void {
  const n = Math.max(w, h);
  const f = new Float64Array(n), d = new Float64Array(n), z = new Float64Array(n + 1);
  const v = new Int32Array(n);
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) f[y] = g[y * w + x];
    edt1d(f, h, d, v, z);
    for (let y = 0; y < h; y++) g[y * w + x] = d[y];
  }
  for (let y = 0; y < h; y++) {
    const goc = y * w;
    for (let x = 0; x < w; x++) f[x] = g[goc + x];
    edt1d(f, w, d, v, z);
    for (let x = 0; x < w; x++) g[goc + x] = d[x];
  }
}

/**
 * TẤM ALPHA của mặt nạ tự do ở khổ `w`×`h` px: 255 = giữ hình, 0 = bỏ (đã tính `dao` và mép mềm).
 *
 * `feather` là tỉ lệ theo CHIỀU CAO khung (cùng hợp đồng `MatNa.feather`), nên khung xem 540 dòng
 * và file ra 2160 dòng có mép mềm CÙNG một độ so với hình.
 *
 * Lưới tính NỚI RA ngoài khung một vành bằng dải mép: điểm neo được phép nằm ngoài khung, và mép
 * nằm ngay ngoài khung vẫn phải làm mềm pixel sát mép trong. Không nới thì distance transform
 * không thấy mép ấy và vành khung sáng rực trong khi file… cũng thế — nhưng sai cả hai.
 */
export function rasterMatNaTuDo(
  m: { diem?: readonly DiemTuDo[]; feather: number; dao?: boolean },
  w: number,
  h: number,
): Uint8ClampedArray {
  const W = Math.max(1, Math.round(w));
  const H = Math.max(1, Math.round(h));
  const ra = new Uint8ClampedArray(W * H);
  const diem = m.diem && m.diem.length >= SO_DIEM_TOI_THIEU ? m.diem : null;
  if (!diem) {
    if (m.dao) ra.fill(255);
    return ra;
  }
  const F = Math.max(0, m.feather) * H;
  const R = HE_SO_DAI_MEP * F;
  const poly = detDuongTuDo(diem, { x: 0, y: 0, width: W, height: H });

  if (R < 0.5) {
    const trong = toDaGiac(poly, W, H, 0, 0);
    for (let i = 0; i < ra.length; i++) ra[i] = (trong[i] === 1) !== !!m.dao ? 255 : 0;
    return ra;
  }

  // Vành nới: đủ để mép nằm ngoài khung tới R vẫn được thấy; trần 512 px để file sửa tay không nuốt RAM.
  const P = Math.min(512, Math.ceil(R) + 2);
  const GW = W + 2 * P, GH = H + 2 * P;
  const trong = toDaGiac(poly, GW, GH, P, P);
  const gTrong = new Float64Array(GW * GH);
  const gNgoai = new Float64Array(GW * GH);
  for (let i = 0; i < trong.length; i++) {
    // gTrong: khoảng cách từ pixel TRONG tới pixel ngoài gần nhất; gNgoai: ngược lại.
    gTrong[i] = trong[i] ? VO_CUC : 0;
    gNgoai[i] = trong[i] ? 0 : VO_CUC;
  }
  edt2d(gTrong, GW, GH);
  edt2d(gNgoai, GW, GH);
  const hai = 2 * R;
  for (let y = 0; y < H; y++) {
    const goc = (y + P) * GW + P;
    for (let x = 0; x < W; x++) {
      const i = goc + x;
      // Khoảng cách tâm-tới-tâm trừ nửa pixel ≈ khoảng cách tới MÉP (mép nằm giữa hai tâm).
      const d = trong[i] ? -(Math.sqrt(gTrong[i]) - 0.5) : Math.sqrt(gNgoai[i]) - 0.5;
      let u = 0.5 - d / hai;
      u = u < 0 ? 0 : u > 1 ? 1 : u;
      const a = u * u * (3 - 2 * u);
      ra[y * W + x] = Math.round(255 * (m.dao ? 1 - a : a));
    }
  }
  return ra;
}

/**
 * TẤM CHE — thứ HAI khách thật sự vẽ: 255 = phủ đen kín, 0 = giữ nguyên hình (= 255 − alpha giữ).
 *
 * Khung xem tô đen lên canvas phủ video với độ đặc = che; file ra phủ một khung đen mang alpha = che
 * (`chuoiMatNaTuDo`, `engine/chuoiMatNa.ts`). Cùng một phép, cùng một tấm — không khách nào tự đảo lại.
 */
export function rasterCheTuDo(
  m: { diem?: readonly DiemTuDo[]; feather: number; dao?: boolean },
  w: number,
  h: number,
): Uint8ClampedArray {
  const giu = rasterMatNaTuDo(m, w, h);
  for (let i = 0; i < giu.length; i++) giu[i] = 255 - giu[i];
  return giu;
}
