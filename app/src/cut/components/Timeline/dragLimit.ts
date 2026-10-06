/**
 * TRẦN KÉO của add-in (overlay/nhạc) trên timeline — MỘT công thức, tách khỏi `Timeline.tsx`.
 *
 * Vì sao tách (21/08, mũi B): Đại ca báo «overlay ở khu vực nguồn 2 không chỉnh được», và một
 * nghi phạm là trần kéo tính theo `videoDuration` — tức GƯƠNG của nguồn đang preview, thứ không
 * biết gì về đuôi nội dung của các nguồn khác. Công thức thật đã max thêm đuôi vẽ của MỌI segment
 * (`drawnEnd`), nên nghi phạm được giải oan — nhưng chỉ khi có gate giữ lời: công thức nằm inline
 * trong component thì không phép thử node nào gọi tới được, và lần sửa sau có thể lặng lẽ bỏ mất
 * vế `cutEnd`. Gate `verify-source2-addins.ts` khoá hợp đồng này.
 *
 * File riêng chứ không export thêm từ `Timeline.tsx`: file component export thêm non-component là
 * Vite Fast Refresh nạp lại cả trang và cut list in-memory bay màu (bài học đã ghi ở laneMetrics).
 */

import type { VideoSegment } from '../../types';
import { drawnEnd } from './snapping';
import { MIN_RULER_SEC } from './zoom';

/**
 * Add-in được đậu Ở BẤT KỲ ĐÂU trên footage đang thấy: hết chiều dài nguồn preview, hết đuôi
 * NỘI DUNG đã vẽ của mọi nguồn trên timeline (kể cả thanh nguồn provisional vẽ 60 s), và không
 * bao giờ ngắn hơn thước tối thiểu. `videoDuration` không hợp lệ (0/NaN/∞ — nguồn chưa đo) thì
 * coi như 0, đúng quy ước cũ của Timeline.
 */
export function dragLimitSecOf(segments: readonly VideoSegment[], videoDuration: number): number {
  const sourceDuration = Number.isFinite(videoDuration) && videoDuration > 0 ? videoDuration : 0;
  const cutEnd = segments.reduce((max, s) => Math.max(max, drawnEnd(s)), 0);
  return Math.max(sourceDuration, cutEnd, MIN_RULER_SEC);
}

/**
 * TRẦN ĐẬU THẬT của một add-in — hàm trên CỘNG đuôi lane Overlay/Audio, CỘNG một quãng thoáng.
 *
 * VÌ SAO PHẢI CÓ VẾ THỨ HAI (lỗi 2.2 của Đại ca, 05/09). `dragLimitSecOf` chỉ biết TƯ LIỆU HÌNH:
 * video 5 phút ⇒ trần đậu đúng 5 phút ⇒ **không cách nào kéo dải tiếng tách tới phút 6**, tức
 * ngay bước đầu của cảnh Đại ca dựng đã không làm được. Add-in không phải thứ chỉ được đứng trên
 * hình: một bed nhạc dài hơn video, một dòng chữ kết, một logo ở đuôi — cả ba đều sống sau khung
 * hình cuối, và CapCut/Premiere đều cho.
 *
 * VÌ SAO CÓ QUÃNG THOÁNG `MIN_RULER_SEC` chứ không kẹp khít vào đuôi nội dung. Kẹp khít là một
 * cái BÁNH CÓC: dải 0→5:00 trên video 5 phút có trần 5:00, kéo hết cỡ thành 5:00→10:00, lúc ấy
 * trần mới lên 10:00 — muốn tới đúng phút 6 phải kéo hai, ba lượt và mỗi lượt đi quá đích. Một
 * phút thoáng cho phép cú kéo ĐẦU TIÊN tới thẳng phút 6 trên đúng cảnh Đại ca kể. Nó KHÔNG làm
 * thước dài ra: thước đo nội dung (`rulerDuration`), không đo cái trần này.
 *
 * Không có vòng lặp ngược: `maxStartSec` được đóng băng trong closure lúc CẦM (xem
 * `beginHistoryDrag`), nên trần không tự lớn lên theo chính cú kéo đang diễn ra.
 */
export function tranDauAddInSec(footageLimitSec: number, addInEndSec: number): number {
  const dayNoiDung = Math.max(
    Number.isFinite(footageLimitSec) ? footageLimitSec : 0,
    Number.isFinite(addInEndSec) ? addInEndSec : 0,
  );
  return dayNoiDung + MIN_RULER_SEC;
}
