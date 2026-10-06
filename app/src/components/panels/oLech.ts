/**
 * Ô «—» CỦA THANH TRƯỢT KHI CHỈNH CÙNG LÚC NHIỀU ẢNH (HM-RT-15 pha 2b).
 *
 * Chế độ chỉnh cùng lúc bật mà các ảnh trong nhóm KHÔNG cùng một số ở một thanh ⇒ ô số của thanh ấy
 * hiện «—» thay cho số của ảnh đang mở: con số ấy chỉ đúng cho MỘT tấm, đọc nó như số của cả nhóm là
 * đọc sai. Khuôn ô «Mixed» của Figma/Photoshop:
 *   · KÉO  — tương đối: mỗi ảnh cộng phần chênh của cú kéo (kẹp theo dải thanh), giữ chỉnh riêng;
 *   · GÕ SỐ / NHẤP ĐÚP — tuyệt đối: mọi ảnh nhận đúng số ấy (nhấp đúp = mặc định của thanh).
 *
 * Một file riêng (không ở `Group.tsx`) vì `PairSlider` cũng vẽ ô này mà `Group.tsx` import
 * `PairSlider` — đặt ở `Group.tsx` là vòng import. Ba renderer thanh (`SliderRow`, `PairSlider`,
 * `ValueSlider` của ColorPanel) đọc CHUNG hai thứ dưới đây — không bản sao chữ nào.
 */
import type { TFunction } from '../../lib/i18n';

/** Chữ của ô số khi nhóm lệch nhau. */
export const O_LECH = '—';

/** Câu giải thích trên ô «—» — nói cả hai hợp đồng, vì nhầm «cộng» với «gán» là sai cả lô. */
export function cauGiaiLech(t: TFunction, soAnh: number): string {
  return t('Photos differ here. Dragging adds the change to all {n}; typing a value or double-clicking sets them all.', {
    n: soAnh,
  });
}
