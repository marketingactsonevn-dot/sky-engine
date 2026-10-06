/**
 * «KÉO Ô ĐANG MỞ VÀO TẦM NHÌN» — phép tính thuần cho cả lưới ảnh (dọc) và dải phim (ngang).
 *
 * VÌ SAO CÓ FILE NÀY (bug 26/08, mũi 2). Lưới ảnh (`GridView`) ẢO HOÁ từ 200 ảnh: nó chỉ dựng
 * những hàng đang thấy. Nhưng không có chỗ nào kéo vị trí cuộn theo ảnh đang mở — nên trong đúng
 * cái công việc mà lưới sinh ra để làm («cull 800 tấm, tay bấm P/X/← →», xem đầu `GridView.tsx`),
 * bấm ← → quá vài hàng là ô đang mở RA KHỎI DOM: người dùng bấm phím, không thấy gì đổi, và tấm
 * mà phím P sắp gắn cờ thì họ không nhìn thấy. Dải phim thấp cũng vậy, chỉ nhẹ hơn vì nó không
 * ảo hoá (ô còn trong DOM, chỉ nằm ngoài mép cuộn).
 *
 * Tách ra hàm THUẦN thay vì viết thẳng trong effect vì hai lẽ: gate gọi được nó mà không phải
 * dựng cả cây React và giả lập layout của jsdom (jsdom trả 0 cho mọi số đo, nên một phép tính
 * nằm trong component là một phép tính không bao giờ được kiểm); và hai nơi dùng nó — trục dọc
 * của lưới, trục ngang của dải phim — dùng ĐÚNG một luật, không có bản thứ hai để mà lệch.
 */

/**
 * Vị trí cuộn MỚI để ô `[dau, dau+cao)` nằm trọn trong khung `[cuon, cuon+khung)`, hoặc `null`
 * khi nó đã nằm trong tầm rồi.
 *
 * `null` (không phải «trả lại số cũ») là cố ý: nơi gọi phải phân biệt được «không cần làm gì» với
 * «cuộn tới đúng chỗ đang đứng». Ghi `scrollTop` mỗi lần đổi ảnh — kể cả khi không đổi giá trị —
 * là huỷ cú cuộn mượt mà người dùng đang thực hiện bằng trackpad.
 *
 * `dem` là mép đệm: chừa thêm chừng ấy pixel mỗi phía để ô đang mở không dính sát mép khung —
 * một ô nằm đúng ở mép trông như bị cắt, và người dùng không thấy được ô kế tiếp mình sắp bấm.
 *
 * Luật khi ô CAO HƠN CẢ KHUNG (ô 280px trong một dải 72px, hay khung chưa đo được): căn theo mép
 * ĐẦU. Căn mép cuối thì phần đầu — chỗ có viền chọn và huy hiệu cờ — bị đẩy ra ngoài.
 */
export function cuonVaoTam(
  cuon: number,
  khung: number,
  dau: number,
  cao: number,
  dem = 0,
): number | null {
  // Khung chưa đo được (jsdom, lượt vẽ đầu trước ResizeObserver) — không đoán, không cuộn.
  if (!(khung > 0) || !Number.isFinite(cuon) || !Number.isFinite(dau) || !Number.isFinite(cao)) {
    return null;
  }
  const trenCan = Math.max(0, dau - dem);
  const duoiCan = dau + cao + dem - khung;
  // Ô cao hơn khung: `duoiCan > trenCan`, hai ràng buộc không thoả cùng lúc → ưu tiên mép đầu.
  if (cao + 2 * dem >= khung) return cuon === trenCan ? null : trenCan;
  if (cuon > trenCan) return trenCan;
  if (cuon < duoiCan) return Math.max(0, duoiCan);
  return null;
}

/**
 * Chỉ số hàng của phần tử thứ `chiSo` trong một lưới `cot` cột — và `-1` khi không có ô nào.
 *
 * Một dòng, nhưng nó là dòng nối «ảnh đang mở là tấm thứ mấy» với «cuộn tới đâu», và `cot` có thể
 * là 0 ở lượt vẽ đầu (chưa đo được bề ngang) — chia cho 0 ở đó ra `Infinity`, và một `scrollTop`
 * bằng `Infinity` là cuộn xuống đáy một lưới trống.
 */
export function hangCuaO(chiSo: number, cot: number): number {
  if (chiSo < 0 || cot <= 0) return -1;
  return Math.floor(chiSo / cot);
}
