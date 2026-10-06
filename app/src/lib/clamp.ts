/**
 * KẸP MỘT SỐ VÀO KHOẢNG — hàm thuần, không phụ thuộc gì (26/08).
 *
 * ================================================================================================
 * VÌ SAO CÓ FILE NÀY
 * ================================================================================================
 * Trước 26/08 vùng Retouch có **tám** bản `clamp` chép tay, và chúng KHÔNG cùng một thân:
 *
 *   · dạng `Math.min(hi, Math.max(lo, v))` — `ColorPickerPopover` · `CropOverlay` ·
 *     `useHealStore` · `useToolStore` · `Group.tsx` (đóng bao `min`/`max`)
 *   · dạng ba ngôi `v < lo ? lo : v > hi ? hi : v` — `CollageCanvas` · `Viewer`
 *   · `clamp01` một tham số — `CurveEditor`
 *
 * Hai dạng đầu **khác nhau thật** ở đúng một ca: khi `lo > hi`. Dạng `Math.min/Math.max` trả
 * **`hi`**; dạng ba ngôi trả **`lo`**. Đó không phải chuyện lý thuyết — `CropOverlay.tsx` có sẵn
 * một dòng chú thích DỰA VÀO ca đó: *«`lo > hi` thì trả `hi`: bám mép ảnh quan trọng hơn bám
 * cạnh tối thiểu»*. Nên bản dùng chung dưới đây giữ **dạng `Math.min/Math.max`**, và ca `lo > hi`
 * là **hợp đồng có văn bản**, không phải hệ quả tình cờ của cách viết.
 *
 * ================================================================================================
 * LƯỢT GỘP 26/08 KHÔNG ĐỔI MỘT HÀNH VI NÀO — ĐÃ ĐỐI CHIẾU TỪNG LỜI GỌI
 * ================================================================================================
 * Hai file dùng dạng ba ngôi được đổi sang hàm này, nên phải chứng minh chúng không rơi vào ca
 * `lo > hi`, và không rơi vào ca `-0` (dạng ba ngôi trả `-0`, dạng `Math.max(0, -0)` trả `+0`):
 *
 *   · `Viewer.tsx` — `clamp(v, -maxX, maxX)` với `maxX = Math.max(0, …) ≥ 0` ⇒ `lo ≤ hi`;
 *     `clamp(v, 0, 1)`; `clamp(v, ZOOM_MIN, zoomCeiling)` với `zoomCeil() = Math.max(ZOOM_MAX, …)
 *     ≥ ZOOM_MAX > ZOOM_MIN`. Ca `-0` chỉ xảy ra ở `clamp(v, 0, 1)`, và cả bốn kết quả `u0/u1/
 *     v0/v1` chỉ đi vào một phép so sánh (`u1 <= u0`) và một phép trừ — `-0` và `+0` cho cùng
 *     câu trả lời ở cả hai.
 *   · `CollageCanvas.tsx` — `clamp(v, -1, 1)` và `clamp(v, 1, ZOOM_MAX)`: hai cận là HẰNG, luôn
 *     `lo < hi`, và `lo` không bằng `0` nên không có ca `-0`.
 *
 * `clamp01` giữ NGUYÊN VĂN thân ba ngôi của `CurveEditor` chứ không viết lại thành
 * `clamp(v, 0, 1)`: giá trị nó kẹp là toạ độ điểm đường cong, thứ đi thẳng vào `params` rồi ra
 * ảnh giao khách. Ở đó «gần như chắc chắn giống nhau» không đủ rẻ so với việc chép đúng ba chữ.
 *
 * ================================================================================================
 * MỘT BẢN CỐ Ý KHÔNG GỘP
 * ================================================================================================
 * `components/CompareSlider.tsx:53 clamp(value)` nhận **một** tham số và ghim sẵn 0–100. Nó thuộc
 * ổ «kẹp phần trăm 0–100» (còn 5 bản tại chỗ nữa: `ExportDialog` ·
 * `ui/ProgressBar` · `ui/Slider` · `AiPanel` · `CropOverlay`) — một việc dọn RIÊNG, chưa làm.
 * Đừng thay nó bằng `clamp(value, 0, 100)` một cách máy móc mà không dọn cả sáu.
 */

/**
 * Kẹp `value` vào `[lo, hi]`.
 *
 * `lo > hi` thì trả `hi` — xem hợp đồng ở đầu file, và `CropOverlay.tsx` là nơi dựa vào nó.
 * `NaN` vào thì `NaN` ra (cả hai dạng viết đều thế): hàm này không phải chỗ chữa số hỏng.
 */
export function clamp(value: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, value));
}

/** Kẹp vào `[0, 1]`. Thân giữ nguyên văn bản của `CurveEditor` — xem đầu file để biết vì sao. */
export function clamp01(value: number): number {
  return value < 0 ? 0 : value > 1 ? 1 : value;
}
