/**
 * TONE CURVE — ô điều khiển duy nhất trong app này không phải là một con số.
 *
 * `CurveParams` giữ bốn mảng PHẲNG `[x0,y0,x1,y1,…]` trong 0..1, một mảng cho mỗi kênh
 * RGB / R / G / B, mặc định `[0,0,1,1]` = đường chéo = không đổi một pixel nào. Widget này là
 * cách duy nhất người dùng nhập được bốn mảng đó, và nó phát ra ĐÚNG dạng phẳng ấy — không có
 * lớp chuyển đổi nào ở giữa để lệch.
 *
 * ==========================================================================================
 * TOẠ ĐỘ 0..1, KHÔNG PHẢI 0..255 VÀ CÀNG KHÔNG PHẢI PIXEL
 * ==========================================================================================
 * Người dùng xem ở proxy 1600px và xuất ở 5464px. Một điểm cong ghi bằng pixel màn hình là một
 * đường cong khác nhau giữa hai bản render. Ở đây mọi thứ là TỈ LỆ: `x` = độ sáng vào, `y` = độ
 * sáng ra, cả hai trong 0..1. Ô vẽ có to nhỏ thế nào thì con số ghi ra vẫn y hệt.
 *
 * ==========================================================================================
 * VÌ SAO PHẢI CÓ HISTOGRAM Ở PHÍA SAU
 * ==========================================================================================
 * Một đường chéo trên nền trống không nói được "kéo chỗ nào". Vùng tối của tấm ảnh này nằm ở
 * đâu trên trục hoành là thông tin duy nhất biến ô vuông này thành một công cụ thay vì một trò
 * chơi — mọi phần mềm ảnh chuyên nghiệp đều vẽ nó, và vì lý do đó chứ không phải để đẹp.
 *
 * 64 bin chứ không phải 256 như `Histogram.tsx`: hình này rộng chừng 320px NHƯNG nó là NỀN,
 * nằm dưới một đường cong và tám chấm điều khiển. Bóng nền càng ít răng cưa càng tốt, và mọi
 * chi tiết nhỏ hơn 5px ở đây chỉ tranh chấp thị giác với chính đường cong. Vẫn chập với nhân
 * [1,4,6,4,1] vì lý do `Histogram.tsx` đã đo và ghi lại: bin thô thì nhiễu lấy mẫu đọc ra
 * thành răng cưa.
 *
 * ==========================================================================================
 * NỘI SUY: MONOTONE CUBIC (Fritsch–Carlson), KHÔNG PHẢI CATMULL-ROM
 * ==========================================================================================
 * Catmull-Rom vọt lố: hai điểm gần nhau ở vùng tối là đường cong chui xuống dưới y=0 giữa
 * chúng, tức là một dải đen bị nghiền phẳng mà người dùng không hề đặt điểm nào ở đó. Monotone
 * cubic bảo toàn tính đơn điệu của DỮ LIỆU và không bao giờ ra ngoài khoảng [min,max] cục bộ,
 * nên hình vẽ ở đây không thể hứa một chuyện mà engine không làm.
 *
 * ⚠ Engine PHẢI nội suy cùng một kiểu. Nếu bên Python dùng spline khác, đường vẽ và ảnh render
 * sẽ lệch nhau ở giữa hai điểm — xem `needsFromOwner`.
 */
import React from 'react';
import { RotateCcw } from 'lucide-react';
import { IconButton, SegmentedControl } from '../ui';
import { cn } from '../ui/cn';
import { useT } from '../../lib/i18n';
import { clamp01 } from '../../lib/clamp';
import type { CurveMode } from '../../lib/types';

/* ══════════════════════════════════════════════════════════════════════════════════════════
   HẰNG SỐ
   ══════════════════════════════════════════════════════════════════════════════════════════ */

export type CurveChannel = 'rgb' | 'r' | 'g' | 'b';

export const CURVE_CHANNELS: readonly CurveChannel[] = ['rgb', 'r', 'g', 'b'];

/** Đường chéo. `CurveParams` mặc định đúng mảng này, và nó phải đổi 0 pixel. */
export const CURVE_IDENTITY: readonly number[] = [0, 0, 1, 1];

/**
 * Ba chế độ áp đường RGB + đường tham số (HM-RT-04). CÙNG BỘ, CÙNG THỨ TỰ với `tonecurve.CURVE_MODES` bên engine
 * — `engine/tests/test_curve_mode.py` đọc dòng này và so. Phần tử đầu là mặc định (`TEMPLATE.curve.mode`).
 */
export const CURVE_MODES: readonly CurveMode[] = ['standard', 'filmlike', 'luminance'];

/** Đơn vị của viewBox. Panel rộng 360px trừ 20px đệm mỗi bên → ô vẽ ~320px, tỉ lệ vẽ 1.25×. */
const SIZE = 256;

/** Bán kính chấm, đơn vị viewBox. 5 × 1.25 ≈ 6px thật — đủ để thấy, chưa che mất đường cong. */
const DOT = 5;

/** Bán kính bắt điểm, đơn vị viewBox. 12 × 1.25 = 15px thật, bằng một đầu ngón tay trên trackpad. */
const HIT = 12;

/**
 * Khoảng cách x tối thiểu giữa hai điểm = 1/255.
 *
 * Đây không phải một con số tuỳ ý: ảnh 8-bit chỉ có 256 bậc, hai điểm cách nhau dưới một bậc là
 * hai điểm KHÔNG phân biệt được sau khi render, nhưng chúng vẫn làm mẫu số `x[i+1]-x[i]` của
 * phép nội suy tiến sát 0 và bắn hệ số góc lên vô cực. Kẹp ở đây, một lần.
 */
const MIN_GAP = 1 / 255;

/** Photoshop dừng ở 16 điểm. Quá số đó thì đường cong là nhiễu do tay chứ không phải ý định. */
const MAX_POINTS = 16;

/** Kéo ra xa mép ngần này (đơn vị 0..1 của ô) rồi nhả tay = xoá điểm. */
const DRAG_OUT = 0.12;

/**
 * Màu ĐƯỜNG CONG của từng kênh, và bóng histogram phía sau.
 *
 * Cùng lý do `Histogram.tsx` ghi ở đầu file: kênh đỏ phải màu đỏ — đó là DỮ LIỆU, không phải
 * một quyết định thiết kế, nên nó không đi qua token màu và không được lấy ra dùng chỗ khác.
 * Kênh `rgb` thì đi qua token, vì lúc đó đường cong nói về độ sáng chứ không nói về một kênh.
 */
const CHANNEL_INK: Record<CurveChannel, string> = {
  rgb: 'var(--color-ink)',
  r: 'rgb(232,60,60)',
  g: 'rgb(60,208,110)',
  b: 'rgb(70,130,246)',
};

const CHANNEL_LABEL: Record<CurveChannel, string> = { rgb: 'RGB', r: 'R', g: 'G', b: 'B' };

/* ══════════════════════════════════════════════════════════════════════════════════════════
   MẢNG PHẲNG ↔ ĐIỂM
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/**
 * Toàn bộ SỐ HỌC của đường cong nằm ở bốn hàm thuần dưới đây, và chúng được export.
 *
 * Không phải để cho vui: `toCurvePoints` / `movePoint` / `insertPoint` là chỗ duy nhất một bug
 * có thể ghi ra `CurveParams` sai — mảng không sắp, hai đầu lệch khỏi 0 và 1, hai điểm trùng x.
 * Tách khỏi component thì kiểm được bằng script, không cần dựng DOM và không cần giả lập chuột.
 * Phần còn lại của file chỉ là chuột và pixel.
 */
export interface CurvePoint {
  x: number;
  y: number;
}

type Pt = CurvePoint;

/**
 * Mảng phẳng bất kỳ → danh sách điểm HỢP LỆ.
 *
 * "Hợp lệ" ở đây có nghĩa hẹp và bắt buộc: ít nhất hai điểm, sắp theo x tăng dần, x của điểm
 * đầu bằng 0 và x của điểm cuối bằng 1, mọi giá trị trong 0..1. Preset là JSON do người dùng
 * chỉnh tay được, và một mảng lẻ phần tử hay một mảng chưa sắp không được phép làm widget này
 * vẽ ra hình vô nghĩa — nó bị nắn về dạng dùng được ngay tại cửa vào.
 */
export function toCurvePoints(flat: readonly number[] | null | undefined): Pt[] {
  const pts: Pt[] = [];
  if (flat) {
    for (let i = 0; i + 1 < flat.length; i += 2) {
      const x = flat[i];
      const y = flat[i + 1];
      if (Number.isFinite(x) && Number.isFinite(y)) pts.push({ x: clamp01(x), y: clamp01(y) });
    }
  }
  if (pts.length < 2) return [{ x: 0, y: 0 }, { x: 1, y: 1 }];
  pts.sort((a, b) => a.x - b.x);
  pts[0] = { x: 0, y: pts[0].y };
  pts[pts.length - 1] = { x: 1, y: pts[pts.length - 1].y };
  return pts;
}

export function toCurveFlat(pts: readonly Pt[]): number[] {
  const out: number[] = [];
  for (const p of pts) out.push(p.x, p.y);
  return out;
}

/**
 * Đặt điểm `index` vào (x, y), KẸP vào khe giữa hai hàng xóm của chính nó.
 *
 * Nhờ bước kẹp này mảng không bao giờ cần sắp lại giữa một cú kéo, nên chỉ số điểm đang kéo
 * không đổi dưới tay người dùng — lỗi kinh điển "kéo điểm A vượt qua điểm B thì đột nhiên đang
 * kéo B". Hai đầu bị KHOÁ x ở 0 và 1: `CurveParams` phải luôn phủ hết dải sáng, một đường cong
 * bắt đầu ở x = 0.3 không có định nghĩa nào cho ba phần mười tối nhất của ảnh.
 */
export function movePoint(list: readonly Pt[], index: number, x: number, y: number): Pt[] {
  const last = list.length - 1;
  if (index < 0 || index > last) return list.slice();
  const lo = index === 0 ? 0 : list[index - 1].x + MIN_GAP;
  const hi = index === last ? 1 : list[index + 1].x - MIN_GAP;
  /* `hi < lo` là chuyện có thật: preset là JSON sửa tay được, và hai điểm cách nhau dưới 2/255
     làm cái khe hợp lệ biến mất. Rơi về TRUNG ĐIỂM của hai hàng xóm — kẹp mù vào `lo` sẽ đẩy
     điểm vượt qua hàng xóm bên phải và phá thứ tự mà cả phép nội suy lẫn engine đều dựa vào. */
  const fx =
    index === 0 ? 0
    : index === last ? 1
    : hi < lo ? (list[index - 1].x + list[index + 1].x) / 2
    : Math.min(hi, Math.max(lo, x));
  const next = list.slice();
  next[index] = { x: fx, y: clamp01(y) };
  return next;
}

/**
 * Chèn một điểm ở (x, y). `null` = không chèn được, và cả ba lý do đều là lý do thật:
 * đã đủ `MAX_POINTS`, hoặc khe hẹp hơn một bậc 8-bit (thêm nữa là thêm nhiễu chứ không thêm
 * quyền điều khiển).
 */
export function insertPoint(list: readonly Pt[], x: number, y: number): { points: Pt[]; index: number } | null {
  if (list.length >= MAX_POINTS || list.length < 2) return null;
  let index = list.findIndex((p) => p.x > x);
  if (index <= 0) index = list.length - 1; // bấm ngoài hai đầu → vẫn chèn vào TRONG, không ra ngoài
  const lo = list[index - 1].x + MIN_GAP;
  const hi = list[index].x - MIN_GAP;
  if (hi < lo) return null;
  const next = list.slice();
  next.splice(index, 0, { x: Math.min(hi, Math.max(lo, x)), y: clamp01(y) });
  return { points: next, index };
}

/** Đường chéo hay không. Dùng để mờ nút reset kênh, và để nói "chưa đụng gì". */
export function isIdentityCurve(flat: readonly number[] | null | undefined): boolean {
  if (!flat || flat.length !== 4) return false;
  return flat[0] === 0 && flat[1] === 0 && flat[2] === 1 && flat[3] === 1;
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   VẼ
   ══════════════════════════════════════════════════════════════════════════════════════════ */

const px = (v: number) => v * SIZE;
/** Trục y của SVG hướng XUỐNG. Sáng ở trên là quy ước của mọi tone curve; lật ở đúng một chỗ. */
const py = (v: number) => SIZE - v * SIZE;

/**
 * Đường cong, dạng chuỗi Bézier bậc ba với hệ số góc Fritsch–Carlson.
 *
 * Hệ số góc thô là trung bình có trọng số của hai độ dốc kề (công thức ba điểm), rồi bị giới
 * hạn theo điều kiện đơn điệu α²+β² ≤ 9. Chính bước giới hạn đó là thứ ngăn đường cong vọt ra
 * ngoài [0,1] giữa hai điểm — xem ghi chú đầu file.
 */
function curvePath(pts: readonly Pt[]): string {
  const n = pts.length;
  if (n < 2) return '';
  if (n === 2) return `M ${px(pts[0].x)} ${py(pts[0].y)} L ${px(pts[1].x)} ${py(pts[1].y)}`;
  const { h, m } = tiepTuyen(pts);

  let out = `M ${px(pts[0].x)} ${py(pts[0].y)}`;
  for (let i = 0; i < n - 1; i += 1) {
    const third = h[i] / 3;
    out +=
      ` C ${px(pts[i].x + third)} ${py(pts[i].y + m[i] * third)}` +
      ` ${px(pts[i + 1].x - third)} ${py(pts[i + 1].y - m[i + 1] * third)}` +
      ` ${px(pts[i + 1].x)} ${py(pts[i + 1].y)}`;
  }
  return out;
}

/**
 * Độ rộng từng đoạn `h` và hệ số góc Fritsch–Carlson `m` tại từng điểm — MỘT nguồn cho hình vẽ
 * (`curvePath`) và cho phép đọc giá trị (`giaTriCong`). Tách ra ở HM-RT-09: chấm «kéo trên ảnh»
 * phải nằm ĐÚNG trên nét đang vẽ, nên hai người đọc không được có hai bản tính hệ số góc. Cần n ≥ 3.
 */
function tiepTuyen(pts: readonly Pt[]): { h: number[]; m: number[] } {
  const n = pts.length;
  const h: number[] = [];
  const d: number[] = [];
  for (let i = 0; i < n - 1; i += 1) {
    h[i] = Math.max(MIN_GAP, pts[i + 1].x - pts[i].x);
    d[i] = (pts[i + 1].y - pts[i].y) / h[i];
  }

  const m: number[] = new Array<number>(n);
  m[0] = d[0];
  m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i += 1) {
    /* ĐIỂM CỰC TRỊ THÌ HỆ SỐ GÓC PHẢI BẰNG 0. Bỏ dòng này là bỏ mất nửa điều kiện đơn điệu, và
       nó KHÔNG im lặng: đo bằng bộ điểm (0,0) (0.05,0.35) (0.08,0.02) (1,1) — một cái gờ hẹp ở
       vùng tối — đường cong chui xuống y = −0.262, tức là engine sẽ nghiền một dải bóng thành
       đen tuyền ở chỗ người dùng không hề đặt điểm nào. Sau khi kẹp về 0: min y = 0.000. */
    m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] * h[i] + d[i] * h[i - 1]) / (h[i - 1] + h[i]);
  }
  for (let i = 0; i < n - 1; i += 1) {
    if (d[i] === 0) {
      // Đoạn phẳng: hai đầu phải phẳng theo, nếu không đường cong sẽ gợn quanh một mức không đổi.
      m[i] = 0;
      m[i + 1] = 0;
      continue;
    }
    const a = m[i] / d[i];
    const b = m[i + 1] / d[i];
    const s = a * a + b * b;
    if (s > 9) {
      const t = 3 / Math.sqrt(s);
      m[i] = t * a * d[i];
      m[i + 1] = t * b * d[i];
    }
  }
  return { h, m };
}

/**
 * Giá trị của đường cong ĐANG VẼ tại `x` (0..1) — y hệt nét của `curvePath`: mỗi đoạn là Bézier bậc ba với
 * hai điểm điều khiển cách đều theo x (`h/3`), tức x chạy TUYẾN TÍNH theo tham số, nên nét ấy chính là đa thức
 * Hermite bậc ba theo `t = (x − x_i)/h` với hai hệ số góc `m_i`, `m_{i+1}`. Ngoài [x₀, x_cuối] thì phẳng
 * (hai đầu luôn ở 0 và 1 nên không xảy ra với danh sách đã qua `toCurvePoints`).
 */
export function giaTriCong(pts: readonly Pt[], x: number): number {
  const n = pts.length;
  if (n === 0) return clamp01(x);
  if (x <= pts[0].x) return pts[0].y;
  if (x >= pts[n - 1].x) return pts[n - 1].y;
  let i = 0;
  while (i < n - 2 && x > pts[i + 1].x) i += 1;
  if (n === 2) {
    const w = Math.max(MIN_GAP, pts[1].x - pts[0].x);
    return pts[0].y + (pts[1].y - pts[0].y) * ((x - pts[0].x) / w);
  }
  const { h, m } = tiepTuyen(pts);
  const t = (x - pts[i].x) / h[i];
  const t2 = t * t;
  const t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * pts[i].y + (t3 - 2 * t2 + t) * h[i] * m[i]
    + (-2 * t3 + 3 * t2) * pts[i + 1].y + (t3 - t2) * h[i] * m[i + 1];
}

/**
 * Bóng histogram, đã đóng thành một hình đặc.
 *
 * Nối bằng đường cong bậc hai qua TRUNG ĐIỂM hai bin liền nhau, y hệt `Histogram.tsx` — hai
 * biểu đồ trong cùng một panel mà một cái gấp khúc còn một cái mượt thì người xem sẽ đọc sự
 * khác nhau đó thành sự khác nhau về dữ liệu.
 *
 * Đỉnh chuẩn hoá BỎ QUA bin đầu và bin cuối: chân dung nền đen (bộ ảnh demo) có một cột cháy ở
 * mép cao gấp nhiều lần phần còn lại, chuẩn hoá theo nó là dí cả biểu đồ thành một đường thẳng.
 */
function histogramPath(bins: readonly number[]): string {
  const n = bins.length;
  if (n < 2) return '';
  let peak = 1;
  for (let i = 1; i < n - 1; i += 1) peak = Math.max(peak, bins[i]);

  const step = SIZE / (n - 1);
  const y = (i: number) => SIZE - Math.min(1, bins[i] / peak) * SIZE;

  let out = `M 0 ${SIZE} L 0 ${y(0)}`;
  for (let i = 0; i < n - 1; i += 1) {
    out += ` Q ${i * step} ${y(i)} ${(i + 0.5) * step} ${(y(i) + y(i + 1)) / 2}`;
  }
  out += ` L ${SIZE} ${y(n - 1)} L ${SIZE} ${SIZE} Z`;
  return out;
}

/**
 * Chấm «kéo trên ảnh» (HM-RT-09): vạch dọc nét đứt ở `x` + chấm ĐẶC trên nét — khác hẳn chấm điều khiển
 * (rỗng, viền màu kênh) để không ai tưởng đó là một điểm bấm được. Ở kênh RGB thêm ba gạch ngắn R/G/B dưới
 * đáy: màu là DỮ LIỆU ở đây (cùng lý do `CHANNEL_INK`). Không bắt chuột.
 */
function ChamTat({ x, y, vach, ink }: { x: number; y: number; vach?: readonly [number, number, number]; ink: string }) {
  const cx = px(clamp01(x));
  return (
    <g pointerEvents="none" data-cham-tat="">
      <line x1={cx} y1={0} x2={cx} y2={SIZE} stroke="var(--color-ink-soft)" strokeWidth={1} strokeDasharray="2 3" vectorEffect="non-scaling-stroke" />
      {vach
        ? (['r', 'g', 'b'] as const).map((c, i) => (
            <line key={c} x1={px(clamp01(vach[i]))} y1={SIZE - 10} x2={px(clamp01(vach[i]))} y2={SIZE} stroke={CHANNEL_INK[c]} strokeWidth={2} vectorEffect="non-scaling-stroke" />
          ))
        : null}
      <circle cx={cx} cy={py(clamp01(y))} r={DOT - 1} fill={ink} stroke="var(--color-surface)" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
    </g>
  );
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   ĐỌC PIXEL — 64 bin, một lần cho mỗi ảnh
   ══════════════════════════════════════════════════════════════════════════════════════════ */

const HIST_BINS = 64;
const SAMPLE_WIDTH = 320;
const SMOOTH = [1, 4, 6, 4, 1];

function smooth(bin: number[]): number[] {
  const half = (SMOOTH.length - 1) / 2;
  const weight = SMOOTH.reduce((a, b) => a + b, 0);
  return bin.map((_, i) => {
    let sum = 0;
    for (let k = 0; k < SMOOTH.length; k += 1) {
      const j = Math.min(bin.length - 1, Math.max(0, i + k - half));
      sum += bin[j] * SMOOTH[k];
    }
    return sum / weight;
  });
}

/**
 * Ba mảng 64 bin của ảnh đang mở, hoặc `null`.
 *
 * Đọc PIXEL, nên nó phải chạy ĐÚNG MỘT LẦN cho mỗi `src` chứ không phải mỗi lần kéo một điểm —
 * đó là lý do nó là hook có `useEffect` phụ thuộc `[src]` và trả về mảng đã đo, chứ không phải
 * một hàm gọi trong lúc vẽ.
 *
 * Ảnh lấy mẫu ở 320px: 320×213 ≈ 68 nghìn pixel, đọc xong trong khoảng một mili giây. Đọc đủ
 * 44.8 triệu pixel của bản gốc để vẽ một cái bóng cao 320px là trả giá vô nghĩa, và hình dạng
 * phân bố ở mức 64 bin thì như nhau.
 */
export function useImageHistogram(src?: string | null): number[][] | null {
  const [bins, setBins] = React.useState<number[][] | null>(null);

  React.useEffect(() => {
    if (!src) {
      setBins(null);
      return;
    }
    let cancelled = false;
    const image = new Image();
    /* Ảnh của engine đến từ `http://127.0.0.1:PORT`, khác origin với trang: không xin CORS thì
       canvas nhiễm bẩn và `getImageData` ném lỗi. `/preview` trả `Access-Control-Allow-Origin: *`
       nên yêu cầu này luôn thành công; objectURL thì miễn. Giống hệt `Histogram.tsx`. */
    image.crossOrigin = 'anonymous';
    image.onload = () => {
      if (cancelled) return;
      const scale = Math.min(1, SAMPLE_WIDTH / (image.naturalWidth || SAMPLE_WIDTH));
      const w = Math.max(1, Math.round((image.naturalWidth || SAMPLE_WIDTH) * scale));
      const h = Math.max(1, Math.round((image.naturalHeight || SAMPLE_WIDTH) * scale));
      const off = document.createElement('canvas');
      off.width = w;
      off.height = h;
      const c2d = off.getContext('2d', { willReadFrequently: true });
      if (!c2d) {
        setBins(null);
        return;
      }
      c2d.drawImage(image, 0, 0, w, h);
      let data: Uint8ClampedArray;
      try {
        data = c2d.getImageData(0, 0, w, h).data;
      } catch {
        setBins(null); // canvas nhiễm bẩn — không vẽ bừa một cái bóng bịa ra
        return;
      }
      const acc = [
        new Array<number>(HIST_BINS).fill(0),
        new Array<number>(HIST_BINS).fill(0),
        new Array<number>(HIST_BINS).fill(0),
      ];
      for (let i = 0; i < data.length; i += 4) {
        acc[0][(data[i] * HIST_BINS) >> 8] += 1;
        acc[1][(data[i + 1] * HIST_BINS) >> 8] += 1;
        acc[2][(data[i + 2] * HIST_BINS) >> 8] += 1;
      }
      setBins(acc.map(smooth));
    };
    image.onerror = () => {
      if (!cancelled) setBins(null);
    };
    image.src = src;

    return () => {
      cancelled = true;
      image.onload = null;
      image.onerror = null;
    };
  }, [src]);

  return bins;
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   WIDGET
   ══════════════════════════════════════════════════════════════════════════════════════════ */

export interface CurveEditorProps {
  /** Mảng phẳng của KÊNH ĐANG CHỌN. Dạng y hệt `CurveParams[channel]`. */
  value: readonly number[];
  channel: CurveChannel;
  onChannelChange: (channel: CurveChannel) => void;
  /**
   * `phase: 'drag'` (tay còn trên chuột) chỉ nên vẽ lại; `'commit'` (nhả tay, phím, xoá điểm)
   * mới là một bước undo và một lượt `/preview` — cùng hợp đồng với `Slider`.
   */
  onChange: (points: number[], phase: 'drag' | 'commit') => void;
  /** Trả kênh đang chọn về đường chéo. */
  onResetChannel?: () => void;
  /** Ba mảng bin R·G·B. Xem `useImageHistogram`. Không có thì ô vẽ trống, không có gì hỏng. */
  histogram?: readonly number[][] | null;
  /**
   * CHẤM «KÉO TRÊN ẢNH» (HM-RT-09) — pixel dưới con trỏ đang nằm ở đâu trên trục hoành của kênh đang hiện:
   * `x` = giá trị NGAY TRƯỚC đường cong (engine đọc trong pipeline, không phải ảnh đang hiện); `vach` = ba giá
   * trị R/G/B riêng khi đang ở kênh RGB (RawTherapee vẽ ba vạch màu + giá trị trộn trung bình). Chấm nằm trên
   * nét (`giaTriCong`), vạch dọc mảnh đi qua nó. `null`/vắng = không vẽ gì.
   */
  diemTat?: { x: number; vach?: readonly [number, number, number] } | null;
  disabled?: boolean;
  className?: string;
}

export function CurveEditor({
  value,
  channel,
  onChannelChange,
  onChange,
  onResetChannel,
  histogram,
  diemTat = null,
  disabled = false,
  className,
}: CurveEditorProps) {
  const t = useT();
  const svgRef = React.useRef<SVGSVGElement | null>(null);
  /* Điểm đang kéo, giữ CỤC BỘ. Cùng lý do `useDragValue` trong Group.tsx tồn tại: `onChange`
     chạy 60 lần/giây còn `/preview` mất 22–388 ms, và ô vẽ phải nhúc nhích ở 0 ms bất kể
     preview về lúc nào. `null` = đang lấy thẳng từ prop. */
  const [draft, setDraft] = React.useState<Pt[] | null>(null);
  /* `moved` phân biệt "kéo" với "chỉ bấm vào cho chọn". Không có nó thì mỗi cú bấm đơn thuần
     đẩy một bước undo rỗng, và một cú double-click để xoá điểm đẩy HAI bước rỗng trước khi xoá
     — người dùng bấm Ctrl+Z ba lần mới quay lại được. */
  const [drag, setDrag] = React.useState<{ index: number; outside: boolean; moved: boolean } | null>(null);
  const [selected, setSelected] = React.useState<number | null>(null);

  const stored = React.useMemo(() => toCurvePoints(value), [value]);
  const points = draft ?? stored;

  /* Giá trị từ ngoài đổi mà tay không đặt trên ô (reset nhóm, undo, đổi ảnh, nạp preset) → bỏ
     bản nháp, nếu không ô vẽ sẽ đứng yên ở đường cong cũ và nói dối. */
  React.useEffect(() => {
    if (!drag) setDraft(null);
  }, [stored, drag]);

  /* Bóng nền: kênh `rgb` lấy MAX của ba kênh — đó là đường bao của toàn bộ phân bố, thứ trả lời
     đúng câu hỏi "chỗ nào của ảnh này có dữ liệu". Kênh lẻ thì vẽ chính nó. */
  const shade = React.useMemo(() => {
    if (!histogram || histogram.length < 3) return null;
    if (channel !== 'rgb') return histogram[{ r: 0, g: 1, b: 2 }[channel]] ?? null;
    const n = histogram[0].length;
    const out = new Array<number>(n);
    for (let i = 0; i < n; i += 1) out[i] = Math.max(histogram[0][i], histogram[1][i], histogram[2][i]);
    return out;
  }, [histogram, channel]);

  const emit = (next: Pt[], phase: 'drag' | 'commit') => {
    setDraft(phase === 'commit' ? null : next);
    onChange(toCurveFlat(next), phase);
  };

  /* `null` khi ô chưa có kích thước thật (nhóm vừa mở, layout chưa chạy). Trả về {0,0} thay vì
     `null` là đẩy điểm đang kéo về đúng góc đen tuyền — im lặng và phá ảnh. */
  const at = (event: React.PointerEvent): { x: number; y: number; outside: boolean } | null => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect || !rect.width || !rect.height) return null;
    const x = (event.clientX - rect.left) / rect.width;
    const y = 1 - (event.clientY - rect.top) / rect.height;
    const outside = x < -DRAG_OUT || x > 1 + DRAG_OUT || y < -DRAG_OUT || y > 1 + DRAG_OUT;
    return { x, y, outside };
  };

  /* Bán kính bắt điểm quy về đơn vị 0..1 là hằng số `HIT / SIZE`: viewBox và ô vẽ co giãn cùng
     nhau, nên tỉ lệ không đổi dù panel rộng 360px hay 280px. */
  const hitIndex = (x: number, y: number): number => {
    const radius = HIT / SIZE;
    let best = -1;
    let bestD = radius * radius;
    points.forEach((p, i) => {
      const d = (p.x - x) ** 2 + (p.y - y) ** 2;
      if (d <= bestD) {
        bestD = d;
        best = i;
      }
    });
    return best;
  };

  const onPointerDown = (event: React.PointerEvent<SVGSVGElement>) => {
    if (disabled) return;
    const here = at(event);
    if (!here) return;
    const { x, y } = here;
    event.currentTarget.setPointerCapture(event.pointerId);

    const hit = hitIndex(x, y);
    if (hit >= 0) {
      setSelected(hit);
      setDrag({ index: hit, outside: false, moved: false });
      setDraft(points);
      return;
    }

    /* Bấm vào chỗ trống = THÊM điểm rồi kéo luôn nó. Một cú bấm phải làm được một việc; bắt
       người dùng bấm để thêm rồi bấm lại để kéo là hai cú cho một ý định. */
    const added = insertPoint(points, x, y);
    if (!added) return;
    setSelected(added.index);
    setDrag({ index: added.index, outside: false, moved: true });
    emit(added.points, 'drag');
  };

  const onPointerMove = (event: React.PointerEvent<SVGSVGElement>) => {
    if (!drag || disabled) return;
    const here = at(event);
    if (!here) return;
    const { x, y, outside } = here;
    const interior = drag.index > 0 && drag.index < points.length - 1;
    if (outside !== drag.outside || !drag.moved) setDrag({ ...drag, outside, moved: true });
    /* Ra ngoài thì điểm vẫn bám mép và KHÔNG bị xoá ngay — kéo ngược vào là huỷ ý định xoá.
       Xoá tại chỗ khiến một cú vung tay quá đà phá mất điểm người dùng vừa đặt. */
    emit(movePoint(points, drag.index, x, y), 'drag');
    if (outside && interior) setSelected(null);
  };

  const onPointerUp = (event: React.PointerEvent<SVGSVGElement>) => {
    if (!drag) return;
    const here = at(event);
    const interior = drag.index > 0 && drag.index < points.length - 1;
    setDrag(null);
    if (!here) {
      setDraft(null);
      return;
    }
    const { x, y, outside } = here;
    if (outside && interior) {
      const next = points.slice();
      next.splice(drag.index, 1);
      setSelected(null);
      emit(next, 'commit');
      return;
    }
    if (!drag.moved) {
      setDraft(null); // chỉ bấm để chọn — không có gì đổi, không đẩy undo, không gọi preview
      return;
    }
    emit(movePoint(points, drag.index, x, y), 'commit');
  };

  const removeAt = (index: number) => {
    if (disabled || index <= 0 || index >= points.length - 1) return; // hai đầu KHÔNG xoá được
    const next = points.slice();
    next.splice(index, 1);
    setSelected(null);
    emit(next, 'commit');
  };

  /* Bàn phím: mũi tên nhích điểm đang chọn một bậc 8-bit, Shift là mười bậc, Delete xoá nó. Đây
     là đường DUY NHẤT đặt được một điểm chính xác — kéo chuột trên 256 bậc trong 320px không bao
     giờ ra đúng 128, y như lý do ô gõ số tồn tại bên cạnh mọi thanh trượt. */
  const onKeyDown = (event: React.KeyboardEvent<SVGSVGElement>) => {
    if (disabled || selected === null) return;
    const step = (event.shiftKey ? 10 : 1) / 255;
    const p = points[selected];
    if (!p) return;
    if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault();
      removeAt(selected);
      return;
    }
    const dx = event.key === 'ArrowRight' ? step : event.key === 'ArrowLeft' ? -step : 0;
    const dy = event.key === 'ArrowUp' ? step : event.key === 'ArrowDown' ? -step : 0;
    if (dx === 0 && dy === 0) return;
    event.preventDefault();
    emit(movePoint(points, selected, p.x + dx, p.y + dy), 'commit');
  };

  const active = selected !== null ? points[selected] : null;
  const ink = CHANNEL_INK[channel];
  const identity = isIdentityCurve(value);

  return (
    <div className={cn('w-full', className)}>
      <div className="mb-2 flex items-center gap-2">
        <SegmentedControl
          size="sm"
          fullWidth
          /* `min-w-0 shrink` — VÌ SAO HAI CHỮ NÀY LÀ CẢ BẢN VÁ (lỗi Đại ca bắt 02/08).
             ==========================================================================
             Nút «Về đường chéo» bên phải THÒ RA NGOÀI panel đúng 16 px, đo được bằng
             `scrollWidth − clientWidth` của ô cuộn tab Chỉnh màu. Trước đây còn một dải
             xám mách "cuộn ngang được"; nay dải đó đã bỏ nên nút chỉ đơn giản là biến mất
             ở mép phải.

             Nguyên nhân: `SegmentedControl` mang sẵn `shrink-0` trong chính nó, còn
             `fullWidth` thêm `w-full`. Hai thứ cộng lại nghĩa là "tôi rộng đúng 100% hàng
             và KHÔNG chịu co" — nên hàng phải chở 320 (thanh) + 8 (khe) + 28 (nút) = 356
             px trong một chỗ rộng 320. Cái thò ra là thứ đứng SAU, tức cái nút.

             Chữa bằng cách cho thanh co lại đúng phần nó đang lấn: `shrink` đè `shrink-0`
             (tailwind-merge bỏ class trước khi hai class cùng nhóm), `min-w-0` gỡ luật
             "flex item không co nhỏ hơn nội dung". Bốn ô RGB/R/G/B chỉ cần ~174 px để hiện
             đủ chữ nên chúng vẫn không bao giờ bị cắt.

             KHÔNG chữa bằng cách trả thanh cuộn ngang về (lệnh Đại ca): thanh cuộn chỉ làm
             cái lỗi này NHÌN THẤY ĐƯỢC, nó không làm nội dung vừa panel. */
          className="min-w-0 shrink text-label uppercase"
          aria-label={t('Curve channel')}
          options={CURVE_CHANNELS.map((c) => ({
            value: c,
            /* Ô MÀU ĐI KÈM CHỮ CÁI, không thay chữ cái — lệnh Đại ca 01/08 ("chỗ R, G, B gắn
               thêm ô màu đỏ, xanh lá, blue vào cho dễ nhận diện"), và quy ước Chip.tsx §1 cấm
               để màu là thông tin duy nhất. Chấm mang `aria-hidden` nên bộ đọc màn hình vẫn
               nghe đúng "R" / "G" / "B", không nghe thêm gì.

               `rgb` KHÔNG có chấm: `CHANNEL_INK.rgb` là token chữ, tức "không phải một kênh
               màu nào" — vẽ một chấm xám ở đó là bịa ra kênh thứ tư. */
            label: c === 'rgb' ? CHANNEL_LABEL[c] : (
              <span className="inline-flex items-center gap-1">
                <span
                  aria-hidden="true"
                  className="size-1.5 shrink-0 rounded-full"
                  style={{ background: CHANNEL_INK[c] }}
                />
                {CHANNEL_LABEL[c]}
              </span>
            ),
            'aria-label': CHANNEL_LABEL[c],
            disabled,
            title:
              c === 'rgb'
                ? t('All three channels together — brightness and contrast')
                : t('The {channel} channel alone — this is where colour casts are put in and taken out', {
                    channel: CHANNEL_LABEL[c],
                  }),
          }))}
          value={channel}
          onChange={onChannelChange}
        />
        <IconButton
          variant="ghost"
          size="sm"
          disabled={disabled || identity}
          aria-label={t('Reset the {channel} curve', { channel: CHANNEL_LABEL[channel] })}
          title={t('Back to the diagonal — this channel only')}
          onClick={onResetChannel}
        >
          <RotateCcw />
        </IconButton>
      </div>

      {/* `aspect-square` + `w-full`: ô luôn vuông và co theo panel. Một tone curve méo là một
          đường chéo không còn ở 45°, và người dùng đọc độ dốc bằng mắt chứ không bằng số. */}
      <div
        className={cn(
          'relative aspect-square w-full overflow-hidden rounded-chip bg-sunken',
          disabled && 'opacity-50',
        )}
      >
        <svg
          ref={svgRef}
          viewBox={`0 0 ${SIZE} ${SIZE}`}
          className={cn('block h-full w-full touch-none', !disabled && 'cursor-crosshair')}
          tabIndex={disabled ? -1 : 0}
          role="application"
          aria-label={t(
            'Tone curve, {channel} channel, {n} points. Click to add a point, drag to move, double-click to remove.',
            { channel: CHANNEL_LABEL[channel], n: points.length },
          )}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onKeyDown={onKeyDown}
        >
          {shade ? <path d={histogramPath(shade)} fill={ink} opacity={0.16} /> : null}

          {/* Lưới phần tư + đường chéo tham chiếu. Đường chéo là thứ cho biết "chưa đổi gì" và
              là mốc để đọc mọi độ lệch; bỏ nó đi thì một đường cong thoải nhìn hệt một đường
              cong dốc. */}
          {[0.25, 0.5, 0.75].map((t) => (
            <React.Fragment key={t}>
              <line x1={px(t)} y1={0} x2={px(t)} y2={SIZE} stroke="var(--color-hairline)" strokeWidth={1} vectorEffect="non-scaling-stroke" />
              <line x1={0} y1={py(t)} x2={SIZE} y2={py(t)} stroke="var(--color-hairline)" strokeWidth={1} vectorEffect="non-scaling-stroke" />
            </React.Fragment>
          ))}
          <line
            x1={0}
            y1={SIZE}
            x2={SIZE}
            y2={0}
            stroke="var(--color-ink-mute)"
            strokeWidth={1}
            strokeDasharray="3 4"
            opacity={0.6}
            vectorEffect="non-scaling-stroke"
          />

          <path
            d={curvePath(points)}
            fill="none"
            stroke={ink}
            strokeWidth={2}
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
          />

          {diemTat ? <ChamTat x={diemTat.x} y={giaTriCong(points, clamp01(diemTat.x))} vach={channel === 'rgb' ? diemTat.vach : undefined} ink={ink} /> : null}

          {points.map((p, i) => {
            const isEnd = i === 0 || i === points.length - 1;
            const doomed = drag?.index === i && drag.outside && !isEnd;
            return (
              <circle
                key={i}
                cx={px(p.x)}
                cy={py(p.y)}
                r={selected === i ? DOT + 1.5 : DOT}
                fill={doomed ? 'var(--color-sunken)' : 'var(--color-surface)'}
                stroke={doomed ? 'var(--color-ink-mute)' : ink}
                strokeWidth={2}
                opacity={doomed ? 0.5 : 1}
                vectorEffect="non-scaling-stroke"
                onDoubleClick={() => removeAt(i)}
              />
            );
          })}
        </svg>
      </div>

      {/* Input / Output trên thang 0..255, không phải 0..1. Người sửa ảnh đọc "128 → 141", và
          đó cũng là con số họ gõ vào Photoshop. `tabular-nums` đi kèm token mono nên hai số này
          không nhảy chiều rộng trong lúc kéo. */}
      <div className="mt-1.5 flex items-baseline justify-between gap-2 text-mono-sm text-ink-soft">
        <span>
          {active
            ? t('In {in} · Out {out}', { in: Math.round(active.x * 255), out: Math.round(active.y * 255) })
            : identity
              ? t('Linear')
              : t('{n} points', { n: points.length })}
        </span>
        <span className="text-ink-mute">
          {active ? t('Arrows nudge · Delete removes') : t('Click to add')}
        </span>
      </div>
    </div>
  );
}
