/**
 * Phiên bản của WORKSPACE FAST CUT — nay LẤY TỪ NGUỒN CHUNG, không giữ số riêng nữa.
 *
 * Lệnh Đại ca 15/08 («version của 2 app đổi lại thành v.2.0») từng được cài bằng một hằng riêng ở
 * đây, và tới 23/08 thì lệnh mới («bản cài mới cứ lên 2.1, 2.2… tab Download cũng phải dùng
 * chung») cho thấy cái giá của nó: ba workspace ba nguồn số, nâng đời là ba chỗ phải nhớ. Số thật
 * giờ nằm ở `lib/phienBan.ts`; file này chỉ còn là cửa cũ để 4 chỗ import sẵn có không phải sửa —
 * và để chú thích này ở lại kể vì sao đừng dựng nguồn thứ tư.
 *
 * Nâng đời: `node app/scripts/phien-ban.mjs --minor`.
 */
export { APP_VERSION, APP_VERSION_SHORT } from '../../lib/phienBan';
