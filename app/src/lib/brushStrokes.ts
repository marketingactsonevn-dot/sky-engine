/**
 * NÉT CỌ LƯU ĐƯỢC — hình dạng dữ liệu của Healing và Liquify ở phía giao diện.
 *
 * ==========================================================================================
 * A STROKE IS AN OBJECT, NOT A SLICE OF A NUMBER ARRAY
 * ==========================================================================================
 * `background.spots` is a flat list `[x,y,r, x,y,r, …]`, and that is right for it: its dots have
 * no identity and nobody needs to delete one dot. Healing and Liquify are the opposite:
 * Boss decision C3 (`docs/BAY-RETOUCH.md` §M1) says EVERY stroke is stored so that **one
 * stroke can be edited or deleted on its own**, and pointing at a stroke needs it to be an object.
 *
 * Known, accepted cost (`docs/BAY-RETOUCH.md` §M2): presets get heavier. A 200-point vector
 * stroke is 8 KB of JSON, 2 000 points is 80 KB — versus 252 KB for storing the whole warp FIELD,
 * and a field cannot drop a single stroke.
 *
 * ==========================================================================================
 * ĐƠN VỊ: TỈ LỆ, KHÔNG PHẢI PIXEL
 * ==========================================================================================
 * `points` là `[x0,y0, x1,y1, …]` theo tỉ lệ 0..1 của CẠNH TƯƠNG ỨNG; `radius` theo tỉ lệ CẠNH
 * DÀI. Cùng quy ước `background.spots`, và đó là điều kiện để khung xem trước 1600px cho đúng
 * kết quả của bản xuất 8192px. Engine (`healing.py`, `liquify.py`) đọc đúng ba trường này.
 */

/** Chín kiểu nét — khớp `liquify.MODES` bên engine: năm CỘNG, hai SỬA, hai CANH (RS-02). */
export type LiquifyStrokeMode =
  | 'push' | 'bloat' | 'pucker' | 'twirl' | 'twirl_ccw' | 'smooth' | 'erase'
  | 'freeze' | 'thaw';

/**
 * Nét CANH — `liquify.GUARD_MODES` (RS-02, 18/09). `freeze` tô vùng ĐÓNG BĂNG, `thaw` gỡ nó.
 * Chúng không nắn gì và không sửa gì: chúng quyết định những nét đứng SAU mình trong danh sách
 * được chạm vào đâu (engine: F ← max(F, w) rồi F ← F·(1 − w), đúng thứ tự vẽ). Engine KHÔNG đọc
 * `strength`/`reverse`/`flow` của nét canh — vùng đã tô là băng trọn.
 */
export function isGuardMode(mode: string): boolean {
  return mode === 'freeze' || mode === 'thaw';
}

/** Bỏ mọi nét canh, giữ nguyên các nét nắn — nút «Clear freeze». Trả mảng MỚI. */
export function dropGuardStrokes<T extends { mode: string }>(list: T[]): T[] {
  return list.filter((s) => !isGuardMode(s.mode));
}

export interface LiquifyStroke {
  mode: LiquifyStrokeMode;
  radius: number;
  /** 0..100. Bảng điều khiển không phát số âm nữa — hướng nằm ở `mode` và `reverse`. */
  strength: number;
  enabled: boolean;
  points: number[];
  /**
   * Ba trường dưới đây khớp `liquify.LiquifyStroke`. `spacing` và `flow` là GHI CHÉP: engine
   * không đọc chúng (tác dụng của chúng đã nằm trong mật độ và số lượng của `points`), nhưng
   * thiếu chúng thì nét mở lại từ preset không nói được nó được vẽ dày hay thưa, giữ lâu hay
   * bấm nhanh — và dòng tóm tắt trong danh sách nét mất một nửa thông tin.
   */
  reverse: boolean;
  spacing: number;
  flow: number;
}

/** Nét ngắn hơn hai toạ độ thì không có gì để vá / để kéo — engine cũng bỏ qua. */
export function isRealStroke(points: number[]): boolean {
  return points.length >= 2;
}

/**
 * Đọc mảng nét từ cây params. `PanelContext.get` khai kiểu trả về là `number | boolean | string`
 * nhưng cây params thật có cả mảng — `BackgroundPanel` đã phải ép kiểu y hệt cho
 * `background.spots` (dòng 417 bên đó). Gom chỗ ép kiểu vào MỘT hàm thay vì rắc `as unknown`
 * khắp bốn chỗ gọi.
 */
export function readStrokes<T>(raw: unknown): T[] {
  return Array.isArray(raw) ? (raw as T[]) : [];
}

/** Bật/tắt một nét theo chỉ số. Trả mảng MỚI — store so sánh bằng tham chiếu. */
export function toggleStroke<T extends { enabled: boolean }>(list: T[], index: number): T[] {
  return list.map((s, i) => (i === index ? { ...s, enabled: !s.enabled } : s));
}

/** Xoá một nét theo chỉ số. */
export function removeStroke<T>(list: T[], index: number): T[] {
  return list.filter((_, i) => i !== index);
}
