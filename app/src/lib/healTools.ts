/**
 * BA CÔNG CỤ VÁ, BA MÔ HÌNH DỮ LIỆU KHÁC NHAU — không phải ba cái nút gọi cùng một hàm.
 *
 * ==========================================================================================
 * VÌ SAO FILE NÀY TỒN TẠI CẠNH `lib/brushStrokes.ts`
 * ==========================================================================================
 * `brushStrokes.ts` mô tả nét cọ của bản Healing MỘT-CÔNG-CỤ (rà là vá tại chỗ). Photoshop có
 * BA công cụ và chúng khác nhau ở chính THAO TÁC, nên khác cả ở dữ liệu phải lưu:
 *
 *   · Spot Healing Brush  — rà, hết. App tự tìm chỗ lành quanh vết. Chỉ cần `points` + `radius`.
 *   · Healing Brush       — Alt+bấm chọn NGUỒN trước, rồi rà. Phải lưu thêm `source`: không có
 *                           nó thì nét không tái dựng được, mà preset là thứ mở lại sau một tuần.
 *   · Patch Tool          — khoanh một VÙNG (đa giác kín, không phải đường), rồi KÉO vùng đó
 *                           sang chỗ lành. Phải lưu thêm `offset` — vector kéo. `radius` ở đây
 *                           không còn nghĩa "cỡ cọ" mà là bề rộng hoà biên.
 *
 * Gộp cả ba vào một `HealStrokeAny` với hai trường tuỳ chọn là cách rẻ nhất giữ được MỘT danh sách
 * nét duy nhất (một hàng = một bước undo = một dòng trong bảng nét), thay vì ba mảng song song
 * mà thứ tự giữa chúng không ai giữ nổi.
 *
 * ==========================================================================================
 * ĐƠN VỊ — GIỮ NGUYÊN QUY ƯỚC CŨ, KHÔNG PHÁT MINH LẠI
 * ==========================================================================================
 * `points` là `[x0,y0, x1,y1, …]` tỉ lệ 0..1 của CẠNH TƯƠNG ỨNG; `radius`, `source` và `offset`
 * cũng tỉ lệ — `radius` theo CẠNH DÀI, `source` theo cạnh tương ứng, `offset` theo cạnh tương
 * ứng. Đúng quy ước `background.spots` và `liquify.strokes`, và đó là điều kiện để nét rà trên
 * khung xem 1600px cho ra đúng kết quả ở bản xuất 8192px.
 */

/**
 * Các giá trị `mode` mà engine (`healing.MODES`) đọc được. `nen` là chế độ V4 (đợt 6) — Xoá
 * VẬT THỂ NỀN (dây điện, người lạ): KHOANH một đa giác kín quanh vật (như `patch`, nhưng KHÔNG
 * có bước kéo — nội dung do LaMa sinh từ ngữ cảnh quanh vùng, không chép từ chỗ người dùng
 * trỏ), `radius` là bề rộng hoà biên. Vùng lớn engine tự đi đường Ô (tile) + trần RAM
 * (`inpaint_lama.inpaint_lon_vao`) — UI không phải canh hộ.
 */
/**
 * `move` là chế độ RT-03 (18/09) — DỜI VẬT THỂ (Content-Aware Move): KHOANH một đa giác kín quanh
 * VẬT, rồi KÉO nó tới chỗ mới. Cùng hình dạng dữ liệu với `patch` nhưng NGƯỢC CHIỀU và làm nhiều
 * hơn một việc: `patch` chép TỪ chỗ `offset` trỏ tới VÀO vùng khoanh và để nguyên phía kia;
 * `move` chụp vật trong vùng khoanh, lấp lỗ nguồn bằng LaMa (đúng đường của `nen`), rồi đắp vật
 * xuống `offset`. MỘT nét = một bước undo, dù engine làm ba việc.
 */
/**
 * `van` là chế độ HM-RT-12 — VÁ GIỮ VÂN DA (Spot Healing Brush «Content-Aware» của
 * Photoshop). Cùng thao tác với `quick` (rà, không chọn gì) nhưng engine TỰ tìm quanh vết một mảnh
 * da có vành khớp nhất, chép VÂN THẬT của mảnh ấy vào rồi cộng màng Laplace khớp tông ở mép — thay
 * cho khuếch tán + hạt giả. Kiểu con (`kieu`) chốt vào nét lúc rà, xem `VanKieu`.
 */
export type HealToolMode = 'quick' | 'ai' | 'clone' | 'patch' | 'nen' | 'move' | 'van';

/**
 * Ba kiểu của `van` — đúng ba lựa chọn «Type» của Photoshop. Chuỗi rỗng = vân thật (mặc định, và là
 * thứ nét KHÔNG mang khoá `kieu` nghĩa là). Khớp `heal_van.KIEU` bên engine; giá trị lạ engine đọc
 * thành vân thật.
 *   ''     vân thật   — mảnh có vành khớp nhất trong 24 hướng × 5 khoảng cách
 *   'gan'  lân cận    — chỉ 2 khoảng cách gần, mảnh gần thắng khi hoà (vết sát mắt/môi/chân tóc)
 *   'tao'  tạo vân    — không chép mảnh: màng trơn + hạt đo từ vành
 */
export type VanKieu = '' | 'gan' | 'tao';

/**
 * Cờ `/health.features` cho `mode: 'van'` (HM-RT-12). Engine khai cờ này THEO THƯ VIỆN C
 * (`libheal.dylib`), không cứng: bản cài thiếu thư viện thì engine rơi nét `van` về `quick` — cùng cái
 * bẫy «nút sống, engine làm việc khác trong im lặng» của hai cờ dưới, nên nút phải MỜ khi vắng cờ.
 */
export const HEAL_VAN_FEATURE = 'healVan';

/**
 * Cờ `/health.features` mà engine công bố khi đường LaMa-vùng-lớn (`mode: 'nen'`) đã có. PHẢI
 * gate nút bằng cờ này: engine CŨ gặp `mode` lạ là âm thầm rơi về `quick` (Telea) — người dùng
 * khoanh "xoá người lạ" mà nhận về một vệt khuếch tán, không lời nào báo. Nút mờ đi kèm tooltip
 * nói lý do thì trung thực hơn một kết quả sai. (Tên cờ là hợp đồng với mũi engine V4 — đổi thì
 * đổi ĐÚNG MỘT dòng này.)
 */
export const HEAL_OBJECT_FEATURE = 'healNen';

/**
 * Cờ `/health.features` cho `mode: 'move'` (RT-03). CỜ RIÊNG chứ không dùng lại `healNen`: hai
 * đường vào engine khác nhau ra đời ở hai bản khác nhau, nên một bản cài có `healNen` mà chưa có
 * `healMove` là chuyện bình thường — gộp cờ là tự tay dựng lại đúng cái bẫy «nút sống, engine cũ,
 * `mode` lạ rơi về `quick` trong im lặng»: người dùng khoanh một vật, kéo nó đi, và nhận lại một
 * vệt khuếch tán Telea ngay trong vùng khoanh với vật vẫn nằm nguyên chỗ cũ.
 */
export const HEAL_MOVE_FEATURE = 'healMove';

/**
 * MỘT việc đã làm. `mode` chốt tại lúc rà và không đổi về sau: đổi công cụ sau đó không được
 * phép sửa lại việc đã xong.
 */
export interface HealStrokeAny {
  mode: HealToolMode;
  /** Tỉ lệ CẠNH DÀI. Với `patch`/`nen` đây là bề rộng hoà biên, không phải cỡ cọ. */
  radius: number;
  /** `quick`/`ai`/`clone`: đường rà. `patch`/`nen`: đa giác kín (đỉnh, không lặp lại đỉnh đầu). */
  points: number[];
  enabled: boolean;
  /** CHỈ `clone`: điểm nguồn `[x, y]` do người dùng Alt+bấm. */
  source?: number[];
  /** `patch`: vector kéo `[dx, dy]` từ vùng khoanh sang chỗ lành. `move`: NGƯỢC LẠI — từ vật
   *  (nguồn) sang chỗ đặt xuống (đích). */
  offset?: number[];
  /** CHỈ `van`: kiểu chọn mảnh. VẮNG = vân thật — nét vân thật không mang khoá này, nên preset của
   *  mọi chế độ cũ giữ nguyên từng byte. */
  kieu?: Exclude<VanKieu, ''>;
}

/** Nhãn ngắn cho một dòng trong bảng nét. Tiếng Anh là bản gốc — `t()` dịch lúc render. */
export const HEAL_MODE_LABEL: Record<HealToolMode, string> = {
  quick: 'Quick',
  ai: 'AI',
  clone: 'Heal',
  patch: 'Patch',
  nen: 'Object',
  move: 'Move',
  van: 'Texture heal',
};

/** Nhãn ba kiểu của `van` — MỘT bảng cho đoạn chọn trên panel lẫn dòng nét (tiếng Anh gốc, `t()` dịch). */
export const VAN_KIEU_LABEL: Record<VanKieu, string> = {
  '': 'Real texture',
  gan: 'Nearby',
  tao: 'Create texture',
};

/**
 * Điểm có nằm trong đa giác không — ray casting, dùng để biết cú bấm là "kéo vùng đã khoanh"
 * hay "khoanh vùng mới". Toạ độ và đa giác cùng hệ tỉ lệ 0..1.
 */
export function pointInPolygon(poly: number[], x: number, y: number): boolean {
  let inside = false;
  const n = Math.floor(poly.length / 2);
  for (let i = 0, j = n - 1; i < n; j = i, i += 1) {
    const xi = poly[i * 2];
    const yi = poly[i * 2 + 1];
    const xj = poly[j * 2];
    const yj = poly[j * 2 + 1];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-12) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

/** Chuỗi `d` của một đa giác kín, đơn vị pixel màn hình. */
export function polygonPath(poly: number[], drawW: number, drawH: number): string {
  if (poly.length < 4) return '';
  let d = '';
  for (let i = 0; i + 1 < poly.length; i += 2) {
    d += `${i === 0 ? 'M' : 'L'}${(poly[i] * drawW).toFixed(1)} ${(poly[i + 1] * drawH).toFixed(1)}`;
  }
  return `${d}Z`;
}
