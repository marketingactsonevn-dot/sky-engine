/**
 * BẢNG SCOPE (HM-RT-02) — phần THUẦN SỐ: không DOM, không React, để một gate `tsx` trần đo
 * được từng bin. Component vẽ ở `components/scope/Scopes.tsx`; lớp điểm đo trên khung xem ở
 * `components/scope/LopDiemDoMau.tsx`.
 *
 * Công thức tham khảo RawTherapee (GPL-3.0) — HỌC CÔNG THỨC, VIẾT LẠI, không chép mã:
 *   · `rtengine/improccoordinator.cc` `updateVectorscopeHS` / `updateVectorscopeHC` / `updateWaveforms`
 *     (lưới 128², đo trên ảnh XEM THỬ chứ không trên file gốc);
 *   · `rtgui/histogrampanel.cc` vạch da H-S −0,1349π (trục I của YIQ) và vạch da Lab −0,321713π;
 *   · `rtgui/lockablecolorpicker.h` (điểm đo khoá, đọc RGB / Lab).
 *
 * ==========================================================================================
 * NÓ ĐO CÁI GÌ — VÀ KHÔNG ĐO CÁI GÌ
 * ==========================================================================================
 * Đo trên đúng tấm JPEG xem thử ĐANG HIỆN (`photo.afterUrl`, cùng nguồn với `Histogram`): engine đã
 * quy mọi hồ sơ màu về sRGB ở `core.imread`, nên pixel của tấm ấy là biểu diễn hiển thị/xuất. Nó là
 * bản 8-bit 4:2:0 ≤ 1600 px, KHÔNG phải số của file 44,8 MP — nhãn «Đo trên bản xem» nói đúng thế.
 * Không một đường nào từ đây chảy vào công thức hay bản xuất: đây là DỤNG CỤ ĐỌC SỐ.
 *
 * ==========================================================================================
 * BỐN CÁCH NHÌN, MỘT LƯỢT ĐỌC PIXEL
 * ==========================================================================================
 *   hs      vectorscope H-S: góc = hue HSL (đỏ 0° bên phải, ngược chiều kim đồng hồ), bán kính = độ
 *           bão hoà HSL. Vạch da ở 24,28° — hướng +I của YIQ (màu có Q = 0, I lớn nhất rơi ở hue
 *           HSL 24,2°; gate dựng lại con số này từ ma trận YIQ chứ không tin hằng số).
 *   lab     vectorscope a*b* (CIELAB D50 — cùng quy ước bảng Info của Photoshop và của RT): +a phải,
 *           +b lên, rìa = chroma 60 (`CHROMA_RIA_LAB`). Vạch da ở h_ab 57,91°.
 *   wave    dạng sóng luma: cột = cột ảnh, hàng = Y′ Rec.709 trên giá trị ĐÃ mã hoá gamma (đúng như
 *           mọi waveform monitor), 0 dưới đáy, 255 trên đỉnh.
 *   parade  ba dạng sóng R · G · B cạnh nhau, mỗi kênh một phần ba bề ngang.
 * Chỉ cách đang XEM được tính — đổi cách xem là tính lại từ pixel đã giữ, không giải mã lại.
 */

export type KieuScope = 'hs' | 'lab' | 'wave' | 'parade';
export const KIEU_SCOPE: readonly KieuScope[] = ['hs', 'lab', 'wave', 'parade'];

/** Bề ngang lấy mẫu — BẰNG `Histogram.SAMPLE_WIDTH`: hai dụng cụ đọc cùng một khổ của cùng một tấm. */
export const SCOPE_SAMPLE_WIDTH = 320;
/** Lưới vectorscope, mỗi cạnh — RT `VECTORSCOPE_SIZE` = 128. */
export const O_VECTOR = 128;
/** Số mức của dạng sóng (trục dọc) — đủ 8 bit, không gộp. */
export const MUC_SONG = 256;
/**
 * Chroma a*b* ở rìa vectorscope Lab. RT để rìa ở 128 (trọn dải); đo trên Chrome thật 24/09 với một tấm
 * chân dung studio: da (chroma 15–25) co thành một cụm 12–20 % bán kính, hai điểm đo má/mắt đè lên nhau
 * — đọc không ra. Rìa 60 đưa da ra ¼–½ bán kính; màu bão hoà hơn 60 KẸP về rìa đúng hướng (không mất).
 */
export const CHROMA_RIA_LAB = 60;

/** Vạch da H-S, độ: `0,1349π` rad của RT = hướng +I của YIQ. */
export const GOC_DA_HS = 0.1349 * 180;
/** Vạch da Lab, độ: `0,321713π` rad của RT. */
export const GOC_DA_LAB = 0.321713 * 180;

/** Điểm đo: cạnh ô vuông lấy trung bình, theo tỉ lệ CẠNH DÀI của tấm xem thử (1,2 % ⇒ 19 px ở 1600). */
export const CO_DIEM_DO = 0.012;
/** Tối đa bốn điểm — RT cũng dừng ở vài điểm; hơn nữa là bảng số không ai đọc hết. */
export const TOI_DA_DIEM = 4;

/* ══════════════════════════════════════════════════════════════════════════════════════════
   MÀU — sRGB ⇄ HSL · sRGB → CIELAB D50
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/** sRGB 8-bit → tuyến tính, tra bảng (256 phần tử, dựng một lần). */
const TUYEN_TINH = (() => {
  const t = new Float64Array(256);
  for (let i = 0; i < 256; i += 1) {
    const c = i / 255;
    t[i] = c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }
  return t;
})();

function tuyenTinh(v: number): number {
  const i = Math.round(v);
  if (i === v && i >= 0 && i <= 255) return TUYEN_TINH[i];
  const c = Math.min(1, Math.max(0, v / 255));
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

/**
 * sRGB (D65) → XYZ D50 bằng ma trận ĐÃ thích nghi Bradford — hàng của ma trận cộng lại đúng điểm
 * trắng D50 (0,96422 · 1 · 0,82521), nên trắng sRGB ra đúng L 100, a 0, b 0.
 */
const M_D50 = [
  0.4360747, 0.3850649, 0.1430804,
  0.2225045, 0.7168786, 0.0606169,
  0.0139322, 0.0971045, 0.7141733,
] as const;
const TRANG_D50 = [0.96422, 1.0, 0.82521] as const;
const EPS_LAB = 216 / 24389;
const KAPPA_LAB = 24389 / 27;

function fLab(t: number): number {
  return t > EPS_LAB ? Math.cbrt(t) : (KAPPA_LAB * t + 16) / 116;
}

/** sRGB 0…255 (được phép lẻ — điểm đo là trung bình) → [L, a, b] CIELAB D50. */
export function rgbSangLab(r: number, g: number, b: number): [number, number, number] {
  const lr = tuyenTinh(r);
  const lg = tuyenTinh(g);
  const lb = tuyenTinh(b);
  const fx = fLab((M_D50[0] * lr + M_D50[1] * lg + M_D50[2] * lb) / TRANG_D50[0]);
  const fy = fLab((M_D50[3] * lr + M_D50[4] * lg + M_D50[5] * lb) / TRANG_D50[1]);
  const fz = fLab((M_D50[6] * lr + M_D50[7] * lg + M_D50[8] * lb) / TRANG_D50[2]);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

/** sRGB 0…255 → [hue độ 0…360, bão hoà 0…1, sáng 0…1] theo HSL (cùng định nghĩa RT `rgb2hslfloat`). */
export function rgbSangHsl(r: number, g: number, b: number): [number, number, number] {
  const R = r / 255;
  const G = g / 255;
  const B = b / 255;
  const max = Math.max(R, G, B);
  const min = Math.min(R, G, B);
  const l = (max + min) / 2;
  const d = max - min;
  if (d <= 1e-12) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  let h: number;
  if (max === R) h = ((G - B) / d) % 6;
  else if (max === G) h = (B - R) / d + 2;
  else h = (R - G) / d + 4;
  h *= 60;
  if (h < 0) h += 360;
  return [h, Math.min(1, s), l];
}

/** HSL → sRGB 0…255 (số lẻ). Dùng cho màu vết của vectorscope và cho gate dựng ảnh tổng hợp. */
export function hslSangRgb(h: number, s: number, l: number): [number, number, number] {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const hp = (((h % 360) + 360) % 360) / 60;
  const x = c * (1 - Math.abs((hp % 2) - 1));
  let r1 = 0;
  let g1 = 0;
  let b1 = 0;
  if (hp < 1) [r1, g1, b1] = [c, x, 0];
  else if (hp < 2) [r1, g1, b1] = [x, c, 0];
  else if (hp < 3) [r1, g1, b1] = [0, c, x];
  else if (hp < 4) [r1, g1, b1] = [0, x, c];
  else if (hp < 5) [r1, g1, b1] = [x, 0, c];
  else [r1, g1, b1] = [c, 0, x];
  const m = l - c / 2;
  return [(r1 + m) * 255, (g1 + m) * 255, (b1 + m) * 255];
}

/** Góc (độ, 0…360) của một cặp toạ độ phẳng, đỏ/+a ở 0°, ngược chiều kim đồng hồ. */
export function gocDo(x: number, y: number): number {
  const g = (Math.atan2(y, x) * 180) / Math.PI;
  return g < 0 ? g + 360 : g;
}

/** Hiệu góc có dấu a − b, gói về (−180, 180]. Dương = lệch NGƯỢC chiều kim đồng hồ. */
export function lechGoc(a: number, b: number): number {
  let d = (((a - b) % 360) + 360) % 360;
  if (d > 180) d -= 360;
  return d;
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   TOẠ ĐỘ TRÊN VECTORSCOPE — một hàm cho vết, cho điểm đo và cho vạch, không bản thứ hai
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/**
 * Màu (sRGB 0…255) → toạ độ PHẲNG chuẩn hoá trên vectorscope, tâm (0,0), rìa bán kính 1, +y LÊN.
 * Ngoài rìa (a*b* chroma > `CHROMA_RIA_LAB`) thì KẸP VỀ RÌA theo đúng hướng — một màu quá bão hoà hiện ở mép,
 * không biến mất (RT bỏ nó đi; bỏ đi là màn hình nói «không có» về một thứ đang có).
 */
export function toaDoVector(kieu: 'hs' | 'lab', r: number, g: number, b: number): [number, number] {
  let x: number;
  let y: number;
  if (kieu === 'hs') {
    const [h, s] = rgbSangHsl(r, g, b);
    const rad = (h * Math.PI) / 180;
    x = s * Math.cos(rad);
    y = s * Math.sin(rad);
  } else {
    const [, a, bb] = rgbSangLab(r, g, b);
    x = a / CHROMA_RIA_LAB;
    y = bb / CHROMA_RIA_LAB;
  }
  const rr = Math.hypot(x, y);
  if (rr > 1) {
    x /= rr;
    y /= rr;
  }
  return [x, y];
}

/** Toạ độ phẳng [-1,1] → chỉ số bin (cột, hàng) trên lưới `O_VECTOR`², hàng 0 ở TRÊN. */
export function binVector(x: number, y: number): [number, number] {
  const n = O_VECTOR;
  const cot = Math.min(n - 1, Math.max(0, Math.floor(((x + 1) / 2) * n)));
  const hang = Math.min(n - 1, Math.max(0, Math.floor(((1 - y) / 2) * n)));
  return [cot, hang];
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   ĐẾM — một vòng lặp mỗi cách xem
   ══════════════════════════════════════════════════════════════════════════════════════════ */

export interface BinScope {
  kieu: KieuScope;
  /** Khổ lưới đếm: vectorscope 128×128; dạng sóng W×256; parade (3·⅓W)×256. */
  rong: number;
  cao: number;
  /** Số đếm, hàng 0 ở TRÊN (sáng nhất / +b), đúng thứ tự `ImageData`. */
  dem: Uint32Array;
  /** Số đếm lớn nhất — mẫu số của phép tô. */
  max: number;
  /** Parade: bề ngang một kênh (cột). 0 với cách xem khác. */
  rongKenh: number;
}

/**
 * Bảng hue → (cos, sin) theo 0,1°: vectorscope H-S cần góc của từng pixel, và 68 000 cặp
 * `Math.cos/sin` là phần đắt nhất của vòng lặp. Sai số 0,05° ≪ một bin (≈ 0,9° ở rìa lưới 128).
 */
const BUOC_BANG_HUE = 3600;
const BANG_COS = new Float32Array(BUOC_BANG_HUE + 1);
const BANG_SIN = new Float32Array(BUOC_BANG_HUE + 1);
for (let i = 0; i <= BUOC_BANG_HUE; i += 1) {
  const rad = (i / BUOC_BANG_HUE) * 2 * Math.PI;
  BANG_COS[i] = Math.cos(rad);
  BANG_SIN[i] = Math.sin(rad);
}

/** Tra fLab của Y/X/Z đã chuẩn hoá, 4096 nấc tuyến tính trên [0, 1.05] — thay `Math.cbrt` ở vòng lặp nóng. */
const NAC_FLAB = 4096;
const TRAN_FLAB = 1.05;
const BANG_FLAB = new Float32Array(NAC_FLAB + 2);
for (let i = 0; i <= NAC_FLAB + 1; i += 1) BANG_FLAB[i] = fLab((i / NAC_FLAB) * TRAN_FLAB);
function fLabNhanh(t: number): number {
  const u = (t / TRAN_FLAB) * NAC_FLAB;
  if (u <= 0) return BANG_FLAB[0];
  if (u >= NAC_FLAB) return fLab(t);
  const i = u | 0;
  const f = u - i;
  return BANG_FLAB[i] + (BANG_FLAB[i + 1] - BANG_FLAB[i]) * f;
}

/**
 * Đếm một cách xem từ pixel RGBA (bản lấy mẫu `rong × cao`). Alpha bỏ qua: tấm xem thử là JPEG.
 */
export function demScope(kieu: KieuScope, data: Uint8ClampedArray, rong: number, cao: number): BinScope {
  if (kieu === 'hs' || kieu === 'lab') return demVector(kieu, data, rong, cao);
  if (kieu === 'wave') return demSong(data, rong, cao);
  return demParade(data, rong, cao);
}

function demVector(kieu: 'hs' | 'lab', data: Uint8ClampedArray, rong: number, cao: number): BinScope {
  const n = O_VECTOR;
  const nua = n / 2;
  const dem = new Uint32Array(n * n);
  const soPx = rong * cao;
  for (let p = 0, i = 0; p < soPx; p += 1, i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    let x: number;
    let y: number;
    if (kieu === 'hs') {
      /* HSL nội tuyến — cùng định nghĩa `rgbSangHsl`, không cấp phát mảng mỗi pixel. */
      const max = r > g ? (r > b ? r : b) : g > b ? g : b;
      const min = r < g ? (r < b ? r : b) : g < b ? g : b;
      const d = max - min;
      if (d === 0) {
        x = 0;
        y = 0;
      } else {
        const tong = max + min; // 0…510
        const s = tong <= 255 ? d / tong : d / (510 - tong);
        let h: number;
        if (max === r) h = (g - b) / d;
        else if (max === g) h = (b - r) / d + 2;
        else h = (r - g) / d + 4;
        if (h < 0) h += 6;
        const k = Math.round((h / 6) * BUOC_BANG_HUE);
        x = s * BANG_COS[k];
        y = s * BANG_SIN[k];
      }
    } else {
      const lr = TUYEN_TINH[r];
      const lg = TUYEN_TINH[g];
      const lb = TUYEN_TINH[b];
      const fx = fLabNhanh((M_D50[0] * lr + M_D50[1] * lg + M_D50[2] * lb) / TRANG_D50[0]);
      const fy = fLabNhanh(M_D50[3] * lr + M_D50[4] * lg + M_D50[5] * lb);
      const fz = fLabNhanh((M_D50[6] * lr + M_D50[7] * lg + M_D50[8] * lb) / TRANG_D50[2]);
      x = (500 * (fx - fy)) / CHROMA_RIA_LAB;
      y = (200 * (fy - fz)) / CHROMA_RIA_LAB;
      const rr = x * x + y * y;
      if (rr > 1) {
        const k = 1 / Math.sqrt(rr);
        x *= k;
        y *= k;
      }
    }
    let cot = ((x + 1) * nua) | 0;
    let hang = ((1 - y) * nua) | 0;
    if (cot >= n) cot = n - 1;
    else if (cot < 0) cot = 0;
    if (hang >= n) hang = n - 1;
    else if (hang < 0) hang = 0;
    dem[hang * n + cot] += 1;
  }
  return { kieu, rong: n, cao: n, dem, max: maxCua(dem), rongKenh: 0 };
}

function demSong(data: Uint8ClampedArray, rong: number, cao: number): BinScope {
  const dem = new Uint32Array(rong * MUC_SONG);
  for (let yy = 0; yy < cao; yy += 1) {
    let i = yy * rong * 4;
    for (let x = 0; x < rong; x += 1, i += 4) {
      /* Y′ Rec.709 trên giá trị đã mã hoá: 0,2126 · 0,7152 · 0,0722 — nhân nguyên ×1024 rồi dịch. */
      const y = (218 * data[i] + 732 * data[i + 1] + 74 * data[i + 2] + 512) >> 10;
      dem[(255 - (y > 255 ? 255 : y)) * rong + x] += 1;
    }
  }
  return { kieu: 'wave', rong, cao: MUC_SONG, dem, max: maxCua(dem), rongKenh: 0 };
}

function demParade(data: Uint8ClampedArray, rong: number, cao: number): BinScope {
  const rk = Math.max(1, Math.floor(rong / 3));
  const tong = rk * 3;
  const dem = new Uint32Array(tong * MUC_SONG);
  /* Cột ảnh x → cột trong dải kênh; ba dải liền nhau: R | G | B. */
  const cotCua = new Int32Array(rong);
  for (let x = 0; x < rong; x += 1) cotCua[x] = Math.min(rk - 1, Math.floor((x * rk) / rong));
  for (let yy = 0; yy < cao; yy += 1) {
    let i = yy * rong * 4;
    for (let x = 0; x < rong; x += 1, i += 4) {
      const c = cotCua[x];
      dem[(255 - data[i]) * tong + c] += 1;
      dem[(255 - data[i + 1]) * tong + rk + c] += 1;
      dem[(255 - data[i + 2]) * tong + 2 * rk + c] += 1;
    }
  }
  return { kieu: 'parade', rong: tong, cao: MUC_SONG, dem, max: maxCua(dem), rongKenh: rk };
}

function maxCua(dem: Uint32Array): number {
  let m = 0;
  for (let i = 0; i < dem.length; i += 1) if (dem[i] > m) m = dem[i];
  return m;
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   TÔ — số đếm → RGBA
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/**
 * Độ đậm của một bin: THANG LOG. Vectorscope của một tấm chân dung có một cụm trung tính (phông,
 * áo trắng) đông gấp hàng trăm lần cụm da; thang tuyến tính dí cụm da xuống vô hình. Sàn 0,2 để
 * một bin có dù chỉ MỘT pixel vẫn nhìn thấy được — «có» và «không» không được trông như nhau.
 */
export function doDam(dem: number, max: number): number {
  if (dem <= 0 || max <= 0) return 0;
  return Math.min(1, 0.2 + (0.8 * Math.log1p(dem)) / Math.log1p(max));
}

/** Màu vết của một ô vectorscope — màu CỦA CHÍNH vị trí ấy (dữ liệu, không phải token). Dựng một lần mỗi kiểu. */
const mauVetCache = new Map<'hs' | 'lab', Uint8ClampedArray>();
export function mauVetVector(kieu: 'hs' | 'lab'): Uint8ClampedArray {
  const co = mauVetCache.get(kieu);
  if (co) return co;
  const n = O_VECTOR;
  const out = new Uint8ClampedArray(n * n * 3);
  for (let hang = 0; hang < n; hang += 1) {
    for (let cot = 0; cot < n; cot += 1) {
      const x = ((cot + 0.5) / n) * 2 - 1;
      const y = 1 - ((hang + 0.5) / n) * 2;
      const r = Math.min(1, Math.hypot(x, y));
      const h = gocDo(x, y);
      /* Cả hai kiểu vẽ bằng HSL(góc, bán kính, 50 %): ở kiểu Lab, góc a*b* gần với hue HSL tới vài
         chục độ — đủ để vết đỏ vẫn đỏ, vết lam vẫn lam; con số chính xác đọc ở bảng điểm đo. */
      const [R, G, B] = hslSangRgb(h, 0.35 + 0.65 * r, 0.5);
      const o = (hang * n + cot) * 3;
      out[o] = R;
      out[o + 1] = G;
      out[o + 2] = B;
    }
  }
  mauVetCache.set(kieu, out);
  return out;
}

/**
 * Số đếm → RGBA (khổ `bin.rong × bin.cao`). `mucVet` = màu vết dạng sóng luma (mực của chủ đề,
 * người gọi đọc từ CSS); `mauKenh` = ba màu kênh của parade (dữ liệu — cùng bộ với `Histogram`).
 */
export function toScope(
  bin: BinScope,
  mucVet: [number, number, number],
  mauKenh: ReadonlyArray<[number, number, number]>,
): Uint8ClampedArray {
  const { rong, cao, dem, max } = bin;
  const out = new Uint8ClampedArray(rong * cao * 4);
  const vet = bin.kieu === 'hs' || bin.kieu === 'lab' ? mauVetVector(bin.kieu) : null;
  const rk = bin.rongKenh;
  for (let hang = 0; hang < cao; hang += 1) {
    for (let cot = 0; cot < rong; cot += 1) {
      const p = hang * rong + cot;
      const c = dem[p];
      if (!c) continue;
      const o = p * 4;
      if (vet) {
        out[o] = vet[p * 3];
        out[o + 1] = vet[p * 3 + 1];
        out[o + 2] = vet[p * 3 + 2];
      } else {
        const m = bin.kieu === 'parade' ? mauKenh[Math.min(2, Math.floor(cot / Math.max(1, rk)))] : mucVet;
        out[o] = m[0];
        out[o + 1] = m[1];
        out[o + 2] = m[2];
      }
      out[o + 3] = Math.round(255 * doDam(c, max));
    }
  }
  return out;
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   ĐIỂM ĐO — trung bình một ô vuông, đọc RGB + Lab + hue
   ══════════════════════════════════════════════════════════════════════════════════════════ */

export interface DiemDo {
  id: number;
  /** Toạ độ theo tỉ lệ 0…1 của tấm xem thử ĐANG HIỆN (cùng hệ với hộp khung xem). */
  x: number;
  y: number;
}

export interface SoDo {
  rgb: [number, number, number];
  lab: [number, number, number];
  /** Hue a*b* (độ) — góc đem so với vạch da Lab. `null` khi gần trung tính (chroma < 2): góc vô nghĩa. */
  hue: number | null;
  /** Số pixel đã lấy trung bình. */
  soPx: number;
}

/** Ô vuông (px của tấm xem thử) mà một điểm đo lấy trung bình — MỘT định nghĩa cho lớp vẽ lẫn phép đọc. */
export function oDiemDo(x: number, y: number, rongAnh: number, caoAnh: number): { x0: number; y0: number; w: number; h: number } {
  const canh = Math.max(1, Math.round(CO_DIEM_DO * Math.max(rongAnh, caoAnh)));
  const cx = Math.min(rongAnh - 1, Math.max(0, Math.floor(x * rongAnh)));
  const cy = Math.min(caoAnh - 1, Math.max(0, Math.floor(y * caoAnh)));
  const x0 = Math.max(0, Math.min(rongAnh - canh, cx - Math.floor(canh / 2)));
  const y0 = Math.max(0, Math.min(caoAnh - canh, cy - Math.floor(canh / 2)));
  return { x0, y0, w: Math.min(canh, rongAnh), h: Math.min(canh, caoAnh) };
}

/** Trung bình RGB của một mảng RGBA (ô đã cắt sẵn) → số đo đầy đủ. */
export function soDoTuPixel(data: Uint8ClampedArray): SoDo {
  let r = 0;
  let g = 0;
  let b = 0;
  const n = Math.max(1, data.length >> 2);
  for (let i = 0; i < data.length; i += 4) {
    r += data[i];
    g += data[i + 1];
    b += data[i + 2];
  }
  const rgb: [number, number, number] = [r / n, g / n, b / n];
  const lab = rgbSangLab(rgb[0], rgb[1], rgb[2]);
  const chroma = Math.hypot(lab[1], lab[2]);
  return { rgb, lab, hue: chroma < 2 ? null : gocDo(lab[1], lab[2]), soPx: n };
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   GRATICULE — vị trí sáu màu gốc trên từng kiểu vectorscope (tính, không gõ tay)
   ══════════════════════════════════════════════════════════════════════════════════════════ */

export const MAU_GOC: ReadonlyArray<{ ten: string; rgb: [number, number, number] }> = [
  { ten: 'R', rgb: [255, 0, 0] },
  { ten: 'Y', rgb: [255, 255, 0] },
  { ten: 'G', rgb: [0, 255, 0] },
  { ten: 'C', rgb: [0, 255, 255] },
  { ten: 'B', rgb: [0, 0, 255] },
  { ten: 'M', rgb: [255, 0, 255] },
];

/** Góc vạch da (độ) của một kiểu vectorscope. */
export function gocVachDa(kieu: 'hs' | 'lab'): number {
  return kieu === 'hs' ? GOC_DA_HS : GOC_DA_LAB;
}
