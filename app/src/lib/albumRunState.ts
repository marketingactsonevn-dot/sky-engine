/**
 * SỔ «LÔ IN ALBUM ĐANG CHẠY» — cấp module, một người ghi (24/08).
 *
 * ================================================================================================
 * VÌ SAO CÓ FILE NÀY — VÀ VÌ SAO KHÔNG NHÉT THẲNG VÀO `albumExport.ts`
 * ================================================================================================
 * Cùng một bài với `galleryRunState.ts`, lô thứ tư: `store/useStore.ts` phải hỏi được «có lô
 * album nào đang chạy không» ngay tại cửa `startExport` (hàng đợi retouch của engine chỉ có MỘT
 * luồng — lô thứ hai không chạy song song mà XẾP HÀNG, và giữa hai lô `Jobs._sweep_design` xoá
 * thư mục lớp design). Nhưng `albumExport.ts` import `collage.ts`/`album.ts`, những đường có thể
 * một ngày dẫn ngược về store; file sổ này CỐ Ý chỉ import đúng một thứ không dẫn về đâu cả
 * (`exportRunState` — không một import tĩnh nào), nên `useStore` import nó là an toàn vĩnh viễn
 * trước vòng import. Đừng thêm import nào khác vào đây — đó là toàn bộ lý do nó tồn tại.
 *
 * Cùng khuôn `exportRunState`/`galleryRunState`: một cờ cấp module đọc bằng HÀM tại thời điểm
 * bấm, không phải selector — chỗ hỏi là một handler, không phải một component đang render.
 */

import { setAlbumRunning } from './exportRunState';

let dangChay = false;

/**
 * CHỈ `albumExport.xuatAlbum` gọi — luật một-người-ghi, gương của `datDangChayGallery`. Người
 * ghi phải đặt `false` trong `finally`, không phải sau `await` cuối: một cờ kẹt `true` sau khi
 * lô đã chết là nút Xuất (cả bốn cửa) khoá vĩnh viễn VÀ app tự khai «đang bận» với Rust mãi mãi.
 *
 * HAI SỔ, MỘT LỜI KHAI (cùng khuôn mũi Y 23/08): ngoài sổ nội bộ, hàm này báo tiếp cho
 * `exportRunState.setAlbumRunning` — cửa duy nhất đưa «app đang bận» xuống Rust
 * (`set_engine_busy` → `UiBusy` → `dang_ban`). Thiếu lời khai đó thì ⌘Q hay nút đỏ giữa một
 * quyển 30 trang giết engine không một câu hỏi, JPG đứt giữa lô và PDF không bao giờ được ghi.
 */
export function datDangChayAlbum(v: boolean): void {
  dangChay = v;
  setAlbumRunning(v);
}

/**
 * «Có lô album nào đang chạy không» — cho bốn cửa vào lô (`useStore.startExport`,
 * `GalleryDialog.batDau`, `ExportDialog.start`, và chính `AlbumExportDialog` phía ngược lại).
 * Chốt ở cửa vào rẻ hơn nhiều so với một quyển album hỏng ở trang thứ 12 vì lô trước vừa
 * `_sweep_design` mất lớp watermark.
 */
export function dangChayAlbum(): boolean {
  return dangChay;
}
