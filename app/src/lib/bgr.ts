/**
 * BGR 0..1 ↔ HEX — engine giữ MỌI trường màu theo thứ tự OpenCV (`background.color`,
 * `makeup.lips.color`), còn CSS và bộ chọn màu nói bằng RGB hex.
 *
 * Phép đảo nằm gọn trong HAI hàm này và không có bản thứ hai ở đâu khác. Nó từng sống trong
 * `BackgroundPanel.tsx` khi background là nhóm duy nhất có màu; tab Makeup ra đời là có người
 * dùng thứ hai, và hai bản chép tay của một phép đảo kênh là đúng chỗ đã sai một lần ở
 * `grading._wheel_direction` bên engine — triệu chứng khi sai rất khó ngờ: chọn lam ra nền đỏ,
 * mà mọi phép đo biên độ vẫn đúng.
 *
 * Cả hai hàm cùng một giá trị dự phòng `[1,1,1]` / trắng — hai chỗ dự phòng khác nhau nghĩa là
 * nạp một preset hỏng thì ô màu và tấm ảnh nói hai màu khác nhau (cùng luật với `normHex` của
 * `ColorPickerPopover`).
 */

export function bgrToHex(bgr: readonly number[] | undefined): string {
  const c = Array.isArray(bgr) && bgr.length >= 3 ? bgr : [1, 1, 1];
  const to = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, '0');
  return `#${to(c[2])}${to(c[1])}${to(c[0])}`;
}

export function hexToBgr(hex: string): number[] {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return [1, 1, 1];
  const n = Number.parseInt(m[1], 16);
  return [(n & 0xff) / 255, ((n >> 8) & 0xff) / 255, ((n >> 16) & 0xff) / 255];
}
