/**
 * HỆ TOẠ ĐỘ CỦA NÉT CỌ KHI ẢNH ĐÃ BIẾN ĐỔI — số học thuần, không React, không DOM (RT-03).
 *
 * ==========================================================================================
 * ĐẠI CA BÁO (vòng 4, RT-03)
 * ==========================================================================================
 * *«Crop ảnh gốc sang một size khác; chuyển sang tab có brush và bật brush thì ảnh quay về khung
 * gốc. Chỉ khi nhả brush mới quay lại khung đã crop… Đảm bảo toạ độ nét, mask và kết quả chỉnh
 * vẫn đúng khi có crop; không chỉ cắt phần hiển thị mà để brush vẽ lệch trên ảnh gốc. Giữ hành
 * vi hợp lệ khi crop kết hợp zoom/pan và CÁC PHÉP BIẾN ĐỔI ẢNH ĐANG HỖ TRỢ.»*
 *
 * ==========================================================================================
 * VÌ SAO KHUNG TỪNG NHẢY VỀ ẢNH GỐC — VÀ VÌ SAO BẢN 06/09 SÁNG CHỈ SỬA ĐƯỢC MỘT NỬA
 * ==========================================================================================
 * `pipeline.apply()` chạy bước HÌNH HỌC (xoay/lật/phối cảnh/cắt) **cuối chuỗi**, sau `healing`,
 * `reshape/liquify`, `background` và mọi `localmask`. Nên mọi toạ độ nét mà engine đọc đều ở hệ
 * ảnh **CHƯA BIẾN ĐỔI**. Bản đầu giải bài đó bằng cách rẻ nhất: hễ có cọ trong tay thì xin
 * `/preview` với cờ `skipCrop`. Bản thứ hai (06/09 sáng) chiếu ngược được **hộp cắt chữ nhật
 * thuần** và trả `null` cho mọi ca có biến đổi — audit Astra §17.5 A gọi đúng tên: *«không được
 * lấy quyết định kỹ thuật đó làm bằng chứng Boss đã chấp nhận thu hẹp yêu cầu»*.
 *
 * NẶNG HƠN «KHUNG NHẢY»: `pipeline._crop_for_render` cho thấy `skipCrop` chỉ hạ `rect` về
 * `[0,0,1,1]`, **không** bỏ xoay/lật/phối cảnh. Nên ở ca lật ngang, khung nháp mà cọ mượn là ảnh
 * ĐÃ LẬT, còn nét lưu xuống lại được engine đọc trên ảnh CHƯA LẬT: nét rơi đối xứng gương —
 * lệch tới gần trọn bề ngang ảnh, im lặng. Fallback cũ không phải «kém đẹp», nó SAI SỐ HỌC.
 *
 * ==========================================================================================
 * BẢN NÀY: MỘT MA TRẬN, DỰNG TỪ CHÍNH CHUỖI CỦA ENGINE
 * ==========================================================================================
 * `geometry.point_matrix()` bên engine đã là NGUỒN SỰ THẬT cho «điểm nào của ảnh vào rơi vào đâu
 * của ảnh ra» — `pipeline.landmark_overlay`, `hairrestore` và `_bong_mat` đều đi qua nó. File
 * này dựng ĐÚNG chuỗi ấy, bước một bước, cùng hằng số, cùng thứ tự làm tròn:
 *
 *     1 quarter_turns   2 flip_h/flip_v   3 perspective_v/h   4 angle   5 rect
 *
 * và `check:retouch:crop:toan` neo nó vào Python: cùng một lưới tham số, so từng ma trận với
 * `geometry.point_matrix` + `geometry.output_size_exact` chạy trong `engine/.venv`. Sai quá
 * 1e-6 px là gate ĐỎ. Đó là điều kiện để bản TS này không phải «một bản toán học thứ hai sửa
 * mù» (audit §17.5 A) mà là một bản BỊ RÀNG vào bản gốc — lệch một chữ số là biết ngay.
 *
 * MỘT NGUỒN CHO CẢ APP: `<App>` (khung xem), `usePreviewScheduler` (cờ `skipCrop`), `Viewer`
 * (mép lớp phủ) và ba gate đều gọi `chieuNet()`. Không nơi nào tự nhân lại một phép biến đổi.
 *
 * ==========================================================================================
 * HAI CA CÒN LẠI FALLBACK — VÀ VÌ SAO ĐÓ LÀ THIẾU DỮ LIỆU, KHÔNG PHẢI THIẾU TOÁN
 * ==========================================================================================
 * `eye_alignment` CỘNG một góc đo từ khuôn mặt; `subject_locate` DỜI tâm hộp cắt theo khuôn mặt.
 * Cả hai đọc `geometry.Anchor` — ba con số MediaPipe đo ở khổ chuẩn 1024px. App không có phép đo
 * ấy, và tự đo lại ở khổ khác chính là cái bẫy `geometry.py` ghi nguyên văn: đo ở 1600px lệch
 * tới 0,72° so với 1024px, đủ dời mép ảnh 51px. Nên hai ca này KHÔNG được đoán — `chieuNet` trả
 * `null`, app hạ toàn bộ hình học của lượt `/preview` xuống (`crop.hinhHocTrung`) để hai hệ toạ
 * độ trùng nhau tuyệt đối, và NÓI RA trên khung xem vì sao khung vừa nhảy. Muốn đóng nốt hai ca
 * này thì engine phải phát `Anchor` ra (ba số, `found/roll_deg/cx,cy`) — không có đường vòng nào
 * khác đúng.
 *
 * ==========================================================================================
 * BÁN KÍNH CŨNG PHẢI ĐỔI, KHÔNG CHỈ TOẠ ĐỘ
 * ==========================================================================================
 * Quy ước chung của repo (`brushStrokes.ts`, `healTools.ts`, `LocalMaskStroke`): `radius` theo
 * tỉ lệ **CẠNH DÀI** của ảnh mà nét sống trong đó — tức ảnh CHƯA BIẾN ĐỔI. Lớp phủ đổi ra pixel
 * màn bằng `radius × max(drawW, drawH)` của khung ĐANG HIỆN. Bốn bước 1-2-4-5 đều giữ nguyên
 * mật độ pixel (hoán vị chỉ số, xoay cứng, cắt), nên hệ số là một phép chia:
 *
 *     kR = max(W, H) ẢNH GỐC  ÷  max(ow, oh) KHUNG RA
 *
 * Bước 3 (phối cảnh) thì KHÔNG đều — cùng một vòng cọ ở mép gần và mép xa ra hai cỡ khác nhau,
 * mà `radius` chỉ có MỘT con số. `kR` khi ấy lấy tỉ lệ giãn tại TÂM KHUNG ĐANG HIỆN, và đó là
 * lựa chọn có đo: bản đầu lấy tỉ lệ tại chính điểm của từng nét, và nó sai ở chỗ không ai ngờ —
 * vòng cọ trên màn (một con số, vẽ ở tâm) và bán kính ghi xuống (đo tại điểm bấm) thành hai hệ
 * số khác nhau, nên **cỡ cọ tự đổi theo chỗ bấm**: đo trong Chrome 06/09, cọ 0,0500 ghi xuống
 * thành 0,0482 khi bấm giữa khung ở `perspective_v = 60`. Người dùng chọn một cỡ cọ thì cỡ ấy
 * phải giữ nguyên; sai vài phần trăm ở RÌA của một tấm ảnh kéo phối cảnh là cái giá rẻ hơn hẳn.
 * `offset` của Patch thì vẫn đi theo Jacobi TẠI ĐIỂM — nó là một VECTOR, không phải một con số
 * người dùng gõ vào, và ở đó không có vòng cọ nào để mà lệch với nó.
 */

/* ══════════════════════════════════════════════════════════════════════════════════════════
   HẰNG SỐ — LÀ SỐ CỦA ENGINE, KHÔNG PHẢI SỐ CHỌN CHO ĐẸP
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/** `geometry._ANGLE_EPS`. Dưới ngưỡng này engine KHÔNG gọi `warpAffine`; app phải nghĩ y hệt. */
const EPS_GOC = 1e-3;
/** `geometry._PERSP_EPS`. */
const EPS_PHOI_CANH = 1e-3;
/** `geometry._PERSP_MAX_R` — tỉ số giãn của mép ở đầu thanh phối cảnh. */
const R_PHOI_CANH_MAX = 1.3;
/** Dưới ngưỡng này hộp cắt coi như trọn khung — cùng `_IDENTITY_RECT` của engine. */
const EPS_HOP = 1e-6;

/* ══════════════════════════════════════════════════════════════════════════════════════════
   MA TRẬN 3×3 — mảng 9 số, hàng trước ([a,b,c, d,e,f, g,h,i])
   ══════════════════════════════════════════════════════════════════════════════════════════ */

type M3 = readonly number[];

const DON_VI: M3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];

/** `geometry._mat` — affine 3×3 thuần nội bộ. */
const mat = (a: number, b: number, c: number, d: number, e: number, f: number): M3 =>
  [a, b, c, d, e, f, 0, 0, 1];

function nhan(A: M3, B: M3): M3 {
  const o = new Array<number>(9);
  for (let r = 0; r < 3; r += 1) {
    for (let c = 0; c < 3; c += 1) {
      o[r * 3 + c] = A[r * 3] * B[c] + A[r * 3 + 1] * B[3 + c] + A[r * 3 + 2] * B[6 + c];
    }
  }
  return o;
}

/** Nghịch đảo bằng ma trận phụ hợp. Trả `null` khi suy biến — người gọi coi đó là «không chiếu
 *  được» chứ không chia cho 0 rồi rải `Infinity` ra khắp lớp phủ. */
function nghichDao(m: M3): M3 | null {
  const [a, b, c, d, e, f, g, h, i] = m;
  const A = e * i - f * h;
  const B = -(d * i - f * g);
  const C = d * h - e * g;
  const det = a * A + b * B + c * C;
  if (!Number.isFinite(det) || Math.abs(det) < 1e-15) return null;
  const k = 1 / det;
  return [
    A * k, -(b * i - c * h) * k, (b * f - c * e) * k,
    B * k, (a * i - c * g) * k, -(a * f - c * d) * k,
    C * k, -(a * h - b * g) * k, (a * e - b * d) * k,
  ];
}

/** `geometry._map_point` — NHỚ CHIA CHO THÀNH PHẦN THỨ BA. Bỏ phép chia thì mọi thứ vẫn «chạy»
 *  và vẫn đúng khi hai núm phối cảnh bằng 0; nó chỉ sai khi người dùng kéo núm — đúng loại lỗi
 *  mà `point_matrix` sinh ra để chặn (đo được 1223px lệch ở đầu thanh). */
function quaMa(m: M3, x: number, y: number): [number, number] {
  const w = m[6] * x + m[7] * y + m[8];
  const u = m[0] * x + m[1] * y + m[2];
  const v = m[3] * x + m[4] * y + m[5];
  return Math.abs(w) > 1e-12 ? [u / w, v / w] : [u, v];
}

/**
 * Làm tròn NỬA VỀ SỐ CHẴN — đúng `round()` của Python, không phải `Math.round` (nửa lên trên).
 *
 * Nghe như chuyện vụn: hai cách chỉ khác nhau ở đúng số kết ở `.5`. Nhưng `px0 = round(x·w)` với
 * `x = 0.5, w = 1201` cho 600 bên Python và 601 bên JS, và một pixel lệch ở MẪU SỐ là thứ
 * `output_size` đã ghi lại là "loại lỗi khiến người ta mất niềm tin vào mọi con số khác".
 */
function lamTron(v: number): number {
  const s = Math.floor(v);
  const du = v - s;
  if (du > 0.5) return s + 1;
  if (du < 0.5) return s;
  return s % 2 === 0 ? s : s + 1;
}

const kep = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);

/* ══════════════════════════════════════════════════════════════════════════════════════════
   BỐN PHÉP NGUYÊN TỬ — bản TS của `geometry._quarter/_flips/_perspective/_rotate_free`
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/** `geometry._persp_ratio`. Kẹp về [-1,1] chứ KHÔNG tin params: một preset viết tay với
 *  `perspective_v = 400` cho r = 28,6 và hộp nội tiếp còn k = 0,035. */
const tiSoPhoiCanh = (num: number): number =>
  R_PHOI_CANH_MAX ** kep((Number(num) || 0) / 100, -1, 1);

/** `geometry._persp_quad` — bốn góc đích (TL, TR, BR, BL) của khung w×h sau keystone. */
function tuGiacPhoiCanh(w: number, h: number, pv: number, ph: number): number[][] {
  const rv = tiSoPhoiCanh(pv);
  const rh = tiSoPhoiCanh(ph);
  const cx = w / 2;
  const cy = h / 2;
  const goc: number[][] = [];
  for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
    goc.push([cx + u * cx * rv ** -v, cy + v * cy * rh ** -u]);
  }
  return goc;
}

/** `geometry._inscribed_quad_scale` — hộp đồng tâm, đúng tỉ lệ w:h, nằm gọn trong tứ giác lồi. */
function heSoNoiTiepTuGiac(w: number, h: number, quad: number[][]): number {
  const cx = w / 2;
  const cy = h / 2;
  let k = 1;
  for (let i = 0; i < 4; i += 1) {
    const [x0, y0] = quad[i];
    const [x1, y1] = quad[(i + 1) % 4];
    let nx = y1 - y0;
    let ny = -(x1 - x0);
    let d = nx * (x0 - cx) + ny * (y0 - cy);
    if (d < 0) { nx = -nx; ny = -ny; d = -d; }
    const voi = Math.abs(nx) * (w / 2) + Math.abs(ny) * (h / 2);
    if (voi <= 0) return 0;
    k = Math.min(k, d / voi);
  }
  return Number.isFinite(k) && k > 0 ? k : 0;
}

/** `geometry._inscribed_scale` — công thức đóng cho khung chữ nhật đã xoay. */
function heSoNoiTiep(w: number, h: number, doGoc: number): number {
  const a = (doGoc * Math.PI) / 180;
  const c = Math.abs(Math.cos(a));
  const s = Math.abs(Math.sin(a));
  return Math.min(w / (w * c + h * s), h / (w * s + h * c));
}

/**
 * `cv2.getPerspectiveTransform` — homography đưa bốn điểm `tu` sang bốn điểm `den`.
 *
 * Giải hệ 8 ẩn bằng khử Gauss có xoay trục (cùng bài OpenCV giải, chỉ khác thư viện). Viết tay
 * chứ không kéo một thư viện ma trận về: tám phương trình này là toàn bộ nhu cầu đại số của cả
 * app, và một dependency mới phải qua cửa `check:bundle` cho đúng 60 dòng số học.
 */
function maPhoiCanh(tu: number[][], den: number[][]): M3 | null {
  const A: number[][] = [];
  for (let i = 0; i < 4; i += 1) {
    const [x, y] = tu[i];
    const [X, Y] = den[i];
    A.push([x, y, 1, 0, 0, 0, -x * X, -y * X, X]);
    A.push([0, 0, 0, x, y, 1, -x * Y, -y * Y, Y]);
  }
  for (let c = 0; c < 8; c += 1) {
    let truc = c;
    for (let r = c + 1; r < 8; r += 1) if (Math.abs(A[r][c]) > Math.abs(A[truc][c])) truc = r;
    if (Math.abs(A[truc][c]) < 1e-12) return null;
    [A[c], A[truc]] = [A[truc], A[c]];
    for (let r = 0; r < 8; r += 1) {
      if (r === c) continue;
      const f = A[r][c] / A[c][c];
      for (let k = c; k <= 8; k += 1) A[r][k] -= f * A[c][k];
    }
  }
  const v = A.map((row, i) => row[8] / row[i]);
  return [v[0], v[1], v[2], v[3], v[4], v[5], v[6], v[7], 1];
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   PHÉP CHIẾU
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/** Khổ PIXEL của ảnh mà nét đang sống trong đó — `photo.meta` (ảnh gốc), không phải proxy. */
export interface KhoAnh {
  w: number;
  h: number;
}

/** Hình dạng tối thiểu của `params.crop` mà file này cần. Cố ý KHÔNG import `CropParams`: file
 *  này phải nạp được bằng `tsx` trần trong gate, không kéo theo cả `lib/types.ts`. */
export interface CropDeChieu {
  rect?: readonly number[] | null;
  angle?: number;
  quarter_turns?: number;
  flip_h?: boolean;
  flip_v?: boolean;
  perspective_v?: number;
  perspective_h?: number;
  eye_alignment?: boolean;
  subject_locate?: boolean;
}

/**
 * PHÉP CHIẾU HAI CHIỀU giữa hệ ảnh GỐC và hệ khung ĐANG HIỆN. Bất biến, dùng lại được.
 *
 * `khoa` là chữ ký để `React.useMemo` so bằng chuỗi: đối tượng này sinh mới ở mỗi lượt render của
 * `<App>`, nên so bằng tham chiếu là dựng lại toàn bộ mảng nét ở mỗi khung hình pan/zoom.
 */
export interface ChieuNet {
  khoa: string;
  /** Ảnh gốc → khung ra, đơn vị PIXEL của hai bên. */
  m: M3;
  /** Chiều ngược lại. */
  mi: M3;
  /** Khổ ảnh gốc (px). */
  goc: KhoAnh;
  /** Khổ khung ra (px) — `geometry.output_size_exact`. */
  ra: KhoAnh;
  /** Hệ số bán kính, MỘT con số cho cả khung: `max(goc)/max(ra)` nhân tỉ lệ giãn tại TÂM khung
   *  (bằng 1 với mọi phép trừ phối cảnh). Xem khối «BÁN KÍNH CŨNG PHẢI ĐỔI» ở đầu file. */
  kR: number;
  /** `false` khi có phối cảnh — phép biến đổi không còn giữ đều mật độ pixel. */
  deu: boolean;
}

/** Không biến đổi gì — chiếu là đồng nhất. */
export const CHIEU_DAY: ChieuNet = {
  khoa: 'day',
  m: DON_VI,
  mi: DON_VI,
  goc: { w: 1, h: 1 },
  ra: { w: 1, h: 1 },
  kR: 1,
  deu: true,
};

export function laChieuDay(c: ChieuNet): boolean {
  return c.khoa === 'day';
}

/** Vì sao app phải mượn khung CHƯA BIẾN ĐỔI. Chuỗi này đi thẳng lên khung xem (RT-03 mục 3):
 *  khung nhảy mà không nói gì là thứ Đại ca đã phải tự đoán một lần. */
export type ViSaoKhungGoc = 'bam-mat' | 'kho-anh' | 'suy-bien';

/** Ca nào app KHÔNG dựng được ma trận, và vì sao. `null` = dựng được. */
export function viSaoKhungGoc(
  crop: CropDeChieu | null | undefined,
  kho: KhoAnh | null | undefined,
): ViSaoKhungGoc | null {
  if (!crop) return null;
  if (crop.eye_alignment || crop.subject_locate) return 'bam-mat';
  if (laDongNhat(crop)) return null;
  if (!kho || !(kho.w > 0) || !(kho.h > 0)) return 'kho-anh';
  return chieuNet(crop, kho) === null ? 'suy-bien' : null;
}

/** `geometry.is_identity` — không thao tác hình học nào được bật.
 *
 *  So `rect` BẰNG NHAU TUYỆT ĐỐI, không nới `eps`: `is_identity` bên Python cũng so đúng như
 *  vậy (`rect == _IDENTITY_RECT`), và một hộp lệch 1e-9 mà app coi là «không cắt» trong khi
 *  engine vẫn chạy qua `round(x·w)` là hai khổ khung lệch nhau 1px — đủ để nét lệch một hàng
 *  pixel mà không ai giải thích được. */
function laDongNhat(p: CropDeChieu): boolean {
  const r = p.rect;
  const hopDay = !r || r.length < 4
    || (Number(r[0]) === 0 && Number(r[1]) === 0 && Number(r[2]) === 1 && Number(r[3]) === 1);
  return (
    hopDay
    && Math.abs(Number(p.angle) || 0) < EPS_GOC
    && Math.abs(Number(p.perspective_v) || 0) < EPS_PHOI_CANH
    && Math.abs(Number(p.perspective_h) || 0) < EPS_PHOI_CANH
    && (Math.trunc(Number(p.quarter_turns) || 0) % 4) === 0
    && !p.flip_h && !p.flip_v && !p.eye_alignment && !p.subject_locate
  );
}

/**
 * PHÉP CHIẾU cho một bộ `crop` + khổ ảnh gốc, hoặc `null` khi app không dựng được.
 *
 * Chạy ĐÚNG chuỗi `geometry._crop_plan`, bước một bước, cùng thứ tự làm tròn — kể cả chỗ
 * `_rotate_free` đọc khổ NGUYÊN mà `_perspective` vừa trả ra (tính k của xoay trên khổ chưa làm
 * tròn là lệch 1px, và `output_size` đã ghi lại vì sao 1px đó không được phép).
 *
 * Trả `null` ở ba ca, và cả ba đều là THIẾU DỮ LIỆU chứ không phải thiếu toán:
 *   · `eye_alignment`/`subject_locate` — cần `geometry.Anchor`, app không có phép đo mặt;
 *   · khổ ảnh chưa biết (ảnh đang nạp, `photo.meta` còn rỗng) — hai bước đầu dùng `h-1`, `w-1`;
 *   · tứ giác phối cảnh hoặc ma trận suy biến (preset viết tay).
 */
export function chieuNet(
  crop: CropDeChieu | null | undefined,
  kho: KhoAnh | null | undefined,
): ChieuNet | null {
  if (!crop && !kho) return CHIEU_DAY;
  if (crop && (crop.eye_alignment || crop.subject_locate)) return null;
  if (!kho || !Number.isFinite(kho.w) || !Number.isFinite(kho.h) || kho.w < 1 || kho.h < 1) {
    /* Khổ chưa biết thì chỉ ca ĐỒNG NHẤT còn trả lời được — mọi bước khác đọc `w-1`/`h-1` hoặc
       làm tròn theo pixel. Đoán một khổ là đoán một khung, và nét sẽ lệch đúng chỗ khó thấy. */
    return !crop || laDongNhat(crop) ? CHIEU_DAY : null;
  }

  const W = Math.round(kho.w);
  const H = Math.round(kho.h);
  /* Ca đồng nhất vẫn trả về một `ChieuNet` MANG KHỔ THẬT (không phải hằng `CHIEU_DAY` khổ 1×1):
     mọi phép ở dưới đều nhảy tắt theo `khoa === 'day'`, nhưng gate `check:retouch:crop:toan` so
     `ra` với `geometry.output_size_exact` — và một hằng 1×1 ở đó là một con số nói dối. */
  if (!crop || laDongNhat(crop)) {
    return {
      khoa: 'day', m: DON_VI, mi: DON_VI, goc: { w: W, h: H }, ra: { w: W, h: H }, kR: 1, deu: true,
    };
  }
  let w = W;
  let h = H;
  let m: M3 = DON_VI;
  let deu = true;

  /* ── 1. Xoay nấc 90° theo chiều kim đồng hồ. `cv2.rotate` chỉ hoán vị chỉ số → (x,y) → (h-1-y, x). */
  const q = (((Math.trunc(Number(crop.quarter_turns) || 0)) % 4) + 4) % 4;
  for (let i = 0; i < q; i += 1) {
    m = nhan(mat(0, -1, h - 1, 1, 0, 0), m);
    const t = w; w = h; h = t;
  }

  /* ── 2. Lật gương. Cũng chỉ hoán vị chỉ số, cũng lossless. */
  if (crop.flip_h) m = nhan(mat(-1, 0, w - 1, 0, 1, 0), m);
  if (crop.flip_v) m = nhan(mat(1, 0, 0, 0, -1, h - 1), m);

  /* ── 3. Sửa phối cảnh + cắt vào hộp nội tiếp. TRƯỚC xoay tự do — keystone định nghĩa theo
     trục KHUNG, mà xoay tự do làm trục khung lệch khỏi trục máy ảnh. */
  const pv = Number(crop.perspective_v) || 0;
  const ph = Number(crop.perspective_h) || 0;
  if (Math.abs(pv) >= EPS_PHOI_CANH || Math.abs(ph) >= EPS_PHOI_CANH) {
    const quad = tuGiacPhoiCanh(w, h, pv, ph);
    const k = heSoNoiTiepTuGiac(w, h, quad);
    if (k > 0) {
      const w2 = Math.max(1, lamTron(w * k));
      const h2 = Math.max(1, lamTron(h * k));
      /* `Math.fround`: `_perspective` gọi `cv2.getPerspectiveTransform(src, quad.astype(np.float32))`
         — bốn góc đi qua float32 TRƯỚC khi giải hệ, và chính ma trận sinh từ bộ số đã cắt ấy là
         ma trận warp ra tấm ảnh người dùng đang nhìn. Giữ độ chính xác double ở đây thì app đúng
         hơn engine, mà «đúng hơn» ở đây nghĩa là LỆCH với khung đang hiện: đo được 4,1e-4 px trên
         khung 8192px, và gate mất quyền so bit-exact — tức mất khả năng bắt một sai lệch thật. */
      const f32 = (p: number[][]): number[][] => p.map(([x, y]) => [Math.fround(x), Math.fround(y)]);
      const mp = maPhoiCanh(f32([[0, 0], [w, 0], [w, h], [0, h]]), f32(quad));
      if (!mp) return null;
      m = nhan(nhan(mat(1, 0, -(w - w2) / 2, 0, 1, -(h - h2) / 2), mp), m);
      w = w2;
      h = h2;
      deu = false;
    }
  }

  /* ── 4. Xoay tự do + cắt vào hộp nội tiếp. */
  const goc = Number(crop.angle) || 0;
  if (Math.abs(goc) >= EPS_GOC) {
    const k = heSoNoiTiep(w, h, goc);
    const w2 = Math.max(1, lamTron(w * k));
    const h2 = Math.max(1, lamTron(h * k));
    /* `cv2.getRotationMatrix2D((cx,cy), θ, 1)`: alpha=cosθ, beta=sinθ, DƯƠNG = ngược chiều kim
       đồng hồ — cùng quy ước dấu mà `geometry.py` chốt để không chỗ nào phải đổi dấu. */
    const a = (goc * Math.PI) / 180;
    const al = Math.cos(a);
    const be = Math.sin(a);
    const cx = w / 2;
    const cy = h / 2;
    m = nhan(mat(
      al, be, (1 - al) * cx - be * cy - (w - w2) / 2,
      -be, al, be * cx + (1 - al) * cy - (h - h2) / 2,
    ), m);
    w = w2;
    h = h2;
  }

  /* ── 5. Hộp cắt, toạ độ tỉ lệ của khung vừa dựng xong. Làm tròn HAI MÉP rồi lấy hiệu, không
     làm tròn bề rộng — `output_size()` khớp từng pixel với chỗ này. */
  const r = crop.rect;
  let rx = 0; let ry = 0; let rw = 1; let rh = 1;
  if (r && r.length >= 4 && [0, 1, 2, 3].every((i) => Number.isFinite(Number(r[i])))) {
    rx = Number(r[0]); ry = Number(r[1]); rw = Number(r[2]); rh = Number(r[3]);
    /* Hộp rỗng/âm là dữ liệu hỏng (preset viết tay, một cú kéo bị cắt ngang). Suy giảm về «không
       cắt» thay vì chia cho 0 rồi bắn mọi nét ra khỏi khung. */
    if (!(rw > EPS_HOP) || !(rh > EPS_HOP)) { rx = 0; ry = 0; rw = 1; rh = 1; }
  }
  const px0 = Math.min(lamTron(kep(rx, 0, 1) * w), w - 1);
  const py0 = Math.min(lamTron(kep(ry, 0, 1) * h), h - 1);
  const px1 = Math.min(Math.max(lamTron(kep(rx + rw, 0, 1) * w), px0 + 1), w);
  const py1 = Math.min(Math.max(lamTron(kep(ry + rh, 0, 1) * h), py0 + 1), h);
  m = nhan(mat(1, 0, -px0, 0, 1, -py0), m);

  const mi = nghichDao(m);
  if (!mi) return null;

  const ra = { w: Math.max(1, px1 - px0), h: Math.max(1, py1 - py0) };
  /* Tỉ lệ giãn tại TÂM KHUNG ĐANG HIỆN — 1 với mọi phép trừ phối cảnh (chúng chỉ hoán vị chỉ số
     hoặc xoay cứng, `det J` bằng 1 đúng nghĩa đen). Đo ở tâm khung RA chứ không tâm ảnh vào: cái
     người dùng nhìn và đặt cọ lên là khung ra. */
  const [cxg, cyg] = quaMa(mi, ra.w / 2, ra.h / 2);
  const kR = (Math.max(W, H) / Math.max(ra.w, ra.h)) * (deu ? 1 : Math.sqrt(tiLeDien(m, cxg, cyg)));
  return {
    khoa: `${W}x${H}|${q}|${crop.flip_h ? 1 : 0}${crop.flip_v ? 1 : 0}|${pv},${ph}|${goc}|`
      + `${rx},${ry},${rw},${rh}`,
    m,
    mi,
    goc: { w: W, h: H },
    ra,
    kR,
    deu,
  };
}

/**
 * Cọ có phải mượn khung CHƯA BIẾN ĐỔI không — câu mà `skipCropNow()` (scheduler) và
 * `uncroppedFrame` (App) cùng hỏi. MỘT hàm cho hai chỗ: hai biểu thức chép tay đã lệch nhau một
 * lần rồi, và lần đó hỏng IM LẶNG (buông cọ xong khung xem đứng nguyên ở ảnh chưa cắt).
 */
export function canKhungChuaCat(
  crop: CropDeChieu | null | undefined,
  kho: KhoAnh | null | undefined,
): boolean {
  return chieuNet(crop, kho) === null;
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   ĐIỂM · VECTOR · BÁN KÍNH
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/** Một điểm 0..1 của ảnh GỐC → 0..1 của khung đang hiện. */
export function raDiem(c: ChieuNet, u: number, v: number): [number, number] {
  if (laChieuDay(c)) return [u, v];
  const [x, y] = quaMa(c.m, u * c.goc.w, v * c.goc.h);
  return [x / c.ra.w, y / c.ra.h];
}

/** Chiều ngược lại: 0..1 của khung đang hiện → 0..1 của ảnh GỐC. */
export function veDiem(c: ChieuNet, a: number, b: number): [number, number] {
  if (laChieuDay(c)) return [a, b];
  const [x, y] = quaMa(c.mi, a * c.ra.w, b * c.ra.h);
  return [x / c.goc.w, y / c.goc.h];
}

/**
 * Ma trận Jacobi (2×2, đơn vị 0..1 ↔ 0..1) tại một điểm của ảnh GỐC.
 *
 * Cần cho HAI thứ mà một phép nhân điểm không trả lời được: `offset` của Patch (một VECTOR, dời
 * gốc cho nó là cộng thêm quãng dịch của hộp cắt vào cú kéo) và bán kính cọ dưới phối cảnh.
 */
function jacobi(c: ChieuNet, u: number, v: number): [number, number, number, number] {
  const x = u * c.goc.w;
  const y = v * c.goc.h;
  const [a, b, , d, e, , g, h] = c.m;
  const wg = c.m[6] * x + c.m[7] * y + c.m[8];
  const [X, Y] = quaMa(c.m, x, y);
  const s = Math.abs(wg) > 1e-12 ? 1 / wg : 1;
  /* d(X)/dx = (a − X·g)/w — bản khai triển của phép chia ở `quaMa`. Với affine (g=h=0, w=1) nó
     rút gọn đúng về [a, b; d, e], nên một đường mã cho cả hai loại phép biến đổi. */
  return [
    (s * (a - X * g) * c.goc.w) / c.ra.w,
    (s * (b - X * h) * c.goc.h) / c.ra.w,
    (s * (d - Y * g) * c.goc.w) / c.ra.h,
    (s * (e - Y * h) * c.goc.h) / c.ra.h,
  ];
}

/**
 * Tỉ lệ DIỆN TÍCH của phép biến đổi tại một điểm (đơn vị pixel ↔ pixel) — `|det J|`.
 *
 * Với affine thì bằng 1 đúng nghĩa đen (hoán vị chỉ số, xoay cứng, cắt — không bước nào phóng
 * to hay thu nhỏ pixel), nên hàm này chỉ có việc thật khi hai núm phối cảnh bật.
 */
function tiLeDien(m: M3, x: number, y: number): number {
  const [a, b, , d, e, , g, h] = m;
  const w = m[6] * x + m[7] * y + m[8];
  if (!(Math.abs(w) > 1e-12)) return 1;
  const [X, Y] = quaMa(m, x, y);
  const det = ((a - X * g) * (e - Y * h) - (b - X * h) * (d - Y * g)) / (w * w);
  return Number.isFinite(det) && det !== 0 ? Math.abs(det) : 1;
}

/**
 * Hệ số đổi `radius` từ hệ ảnh gốc sang hệ khung đang hiện — MỘT con số cho cả khung.
 *
 * Vì sao không đo tại từng điểm: xem khối «BÁN KÍNH CŨNG PHẢI ĐỔI» ở đầu file. Tóm tắt: vòng cọ
 * trên màn chỉ có một con số, nên nếu bán kính ghi xuống lại đo tại điểm bấm thì cỡ cọ tự đổi
 * theo chỗ bấm — đo được 0,0500 → 0,0482 trong Chrome ngày 06/09.
 */
export function heSoBanKinh(c: ChieuNet): number {
  return laChieuDay(c) ? 1 : c.kR;
}

/** `[x0,y0, x1,y1, …]` — cả hai chiều. KHÔNG kẹp: nét nằm ngoài hộp cắt phải vẽ ra ngoài khung
 *  rồi bị `KhungCatNet` cắt, chứ không được dồn về mép (một hàng chấm giả ở biên). */
export function diemRa(pts: readonly number[], c: ChieuNet): number[] {
  const out = new Array<number>(pts.length);
  for (let i = 0; i + 1 < pts.length; i += 2) {
    const [x, y] = raDiem(c, pts[i], pts[i + 1]);
    out[i] = x;
    out[i + 1] = y;
  }
  if (pts.length % 2 === 1) out[pts.length - 1] = pts[pts.length - 1];
  return out;
}

export function diemVe(pts: readonly number[], c: ChieuNet): number[] {
  const out = new Array<number>(pts.length);
  for (let i = 0; i + 1 < pts.length; i += 2) {
    const [x, y] = veDiem(c, pts[i], pts[i + 1]);
    out[i] = x;
    out[i + 1] = y;
  }
  if (pts.length % 2 === 1) out[pts.length - 1] = pts[pts.length - 1];
  return out;
}

/** Một VECTOR (hiệu hai điểm) neo tại `(u,v)` của ảnh gốc — chỉ nhân Jacobi, KHÔNG dời gốc.
 *  `HealStrokeAny.offset` là loại này: dời gốc cho nó là cộng thêm một lần `px0` vào quãng kéo. */
export function vectorRa(vec: readonly number[], c: ChieuNet, u: number, v: number): number[] {
  if (laChieuDay(c)) return [vec[0] ?? 0, vec[1] ?? 0];
  const [a, b, d, e] = jacobi(c, u, v);
  const x = vec[0] ?? 0;
  const y = vec[1] ?? 0;
  return [a * x + b * y, d * x + e * y];
}

export function vectorVe(vec: readonly number[], c: ChieuNet, u: number, v: number): number[] {
  if (laChieuDay(c)) return [vec[0] ?? 0, vec[1] ?? 0];
  const [a, b, d, e] = jacobi(c, u, v);
  const det = a * e - b * d;
  const x = vec[0] ?? 0;
  const y = vec[1] ?? 0;
  if (!Number.isFinite(det) || Math.abs(det) < 1e-15) return [x, y];
  return [(e * x - b * y) / det, (-d * x + a * y) / det];
}

/* ── BA ĐỊNH DẠNG NÉT ĐANG DÙNG TRONG CÂY THAM SỐ ─────────────────────────────────────────── */

/** `background.spots` — danh sách PHẲNG `[x,y,r, x,y,r, …]`. */
export function chamRa(flat: readonly number[], c: ChieuNet): number[] {
  const out: number[] = [];
  for (let i = 0; i + 2 < flat.length; i += 3) {
    const [x, y] = raDiem(c, flat[i], flat[i + 1]);
    out.push(x, y, flat[i + 2] * c.kR);
  }
  return out;
}

export function chamVe(flat: readonly number[], c: ChieuNet): number[] {
  const out: number[] = [];
  for (let i = 0; i + 2 < flat.length; i += 3) {
    const [x, y] = veDiem(c, flat[i], flat[i + 1]);
    out.push(x, y, flat[i + 2] / c.kR);
  }
  return out;
}

/** Nét dạng đối tượng `{ radius, points, source?, offset?, … }` — heal · liquify · local mask.
 *  Giữ NGUYÊN mọi trường khác (mode, strength, enabled, erase, group, spacing, flow…). */
export interface NetCoDiem {
  radius: number;
  points: number[];
  source?: number[];
  offset?: number[];
}

/** Điểm NEO của một nét — chấm đầu tiên. Bán kính và `offset` đo tại đây; dưới phối cảnh thì
 *  «tại đâu» là một câu hỏi có thật, và chấm đầu là chỗ ngón tay đặt xuống. */
const neo = (s: NetCoDiem): [number, number] => [s.points?.[0] ?? 0.5, s.points?.[1] ?? 0.5];

export function netRa<T extends NetCoDiem>(list: readonly T[], c: ChieuNet): T[] {
  if (laChieuDay(c)) return [...list];
  return list.map((s) => {
    const [u, v] = neo(s);
    return {
      ...s,
      radius: s.radius * c.kR,
      points: diemRa(s.points, c),
      ...(s.source ? { source: [...raDiem(c, s.source[0], s.source[1])] } : null),
      ...(s.offset ? { offset: vectorRa(s.offset, c, u, v) } : null),
    };
  });
}

export function netVe<T extends NetCoDiem>(list: readonly T[], c: ChieuNet): T[] {
  if (laChieuDay(c)) return [...list];
  return list.map((s) => {
    const [a, b] = neo(s);
    const [u, v] = veDiem(c, a, b);
    return {
      ...s,
      radius: s.radius / c.kR,
      points: diemVe(s.points, c),
      ...(s.source ? { source: [...veDiem(c, s.source[0], s.source[1])] } : null),
      ...(s.offset ? { offset: vectorVe(s.offset, c, u, v) } : null),
    };
  });
}
