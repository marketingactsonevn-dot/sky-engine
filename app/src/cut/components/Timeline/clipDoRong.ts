/**
 * BỐN BẬC NỘI DUNG CỦA MỘT THẺ CLIP THEO BỀ RỘNG VẼ RA.
 *
 * Ba ngưỡng sống ở MỘT chỗ để mọi món trên thẻ cùng biến mất ở cùng bề rộng: ngưỡng rải tay trong
 * thân `SegmentCard` từng để hai món cùng nghĩa đổi bậc ở hai bề rộng khác nhau — cái đã in chữ
 * «KEEF» lên một thẻ giữa timeline (xem `NUT_MICRO`).
 *
 *   ≥ `BAC_DU_PX`  (300)   ·  `#1 Clip 02  ✓ KEEP                🔊 •••`
 *   ≥ `BAC_GON_PX` (150)   ·  `Clip 02 ✓                             •••`
 *   ≥ `BAC_TEN_PX` (70)    ·  `Clip 02`
 *   hẹp hơn                ·  chỉ dải phim + trạng thái chọn
 *
 * ĐƠN VỊ LÀ PIXEL LAYOUT (`widthPx` của thẻ = `displayDuration × pixelsPerSecond`), không phải
 * pixel màn hình: cả app chạy dưới `zoom: var(--ui-zoom)`, và mọi con số hình học trong
 * `SegmentCard` đã ở hệ layout (xem `uiZoomOf`). Trộn hai hệ là thang bậc trượt 20 % ngay khi
 * người dùng kéo thanh cỡ giao diện.
 */

/** Từ đây trở lên thẻ in đủ chữ: số thứ tự, tên, chữ KEEP, huy hiệu, độ dài, tắt tiếng, menu. */
export const BAC_DU_PX = 300;
/**
 * Từ đây trở lên thẻ còn tên + dấu trạng thái + nút menu. Hẹp hơn thì hàng huy hiệu đòi nhiều
 * chỗ hơn nó có và `overflow-hidden` xén mất một nhóm (đo được tới 34 px).
 */
export const BAC_GON_PX = 150;
/** Từ đây trở lên thẻ còn tên clip. Hẹp hơn thì ưu tiên dải phim + trạng thái chọn. */
export const BAC_TEN_PX = 70;
