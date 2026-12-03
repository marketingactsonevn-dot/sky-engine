/**
 * VÙNG CHỌN TRÊN TIMELINE — thứ tự nhìn thấy, và những câu trả lời nuôi nút GỘP / nút XOÁ.
 *
 * Cả file là hàm THUẦN trên hai mảng của store (`segments`, `selectedSegmentIds`) và không biết
 * gì về zustand. Chúng từng nằm trong `store/useStore.ts`; tách ra đây (dọn 26/08) theo luật repo
 * «hàm thuần ra file .ts riêng», để `Timeline.tsx` và các gate gọi được mà không phải nạp store.
 *
 * CÁC HÀM ĐƯỢC NHỚ THEO THAM CHIẾU (`nhoTheoThamChieu`): chúng nằm trên đường nóng của selector
 * zustand — chạy lại trên MỌI `set()`, tức 60 lần một giây suốt một cú rê playhead, và một trong
 * số đó chạy trong TỪNG `SegmentCard`. Ba ràng buộc của cái nạng ấy (nhất là «mảng trả về DÙNG
 * CHUNG, người gọi phải coi là chỉ đọc») nằm ở đầu `nhoTheoThamChieu.ts` — đọc trước khi sửa.
 *
 * CHUYỂN NGUYÊN VĂN, chú thích đi theo mã.
 */

import type { OverlayItem, VideoSegment } from '../types';
import { nhoTheoHaiThamChieu, nhoTheoThamChieu } from './nhoTheoThamChieu';

/**
 * Các clip THẬT, xếp theo thứ tự người dựng NHÌN THẤY trên timeline.
 *
 * KHÔNG dùng thứ tự mảng: bất biến «mảng = timeline» chỉ sống sau `packTimeline`, còn kéo khi
 * MAGNET TẮT thì `moveSegment` chỉ ghi `timelineStart` và không sắp lại mảng — hai thứ tự lệch
 * nhau ngay cú kéo đầu tiên. Cùng lý lẽ đã ghi ở `selectSegmentRangeTo`.
 */
/* NHỚ THEO THAM CHIẾU `segments` (mũi A, 26/08): filter + slice + sort là ba lượt cấp phát trên
   cả mảng, và hàm này từng nằm dưới các selector chạy lại trên mọi `set()` của TỪNG SegmentCard.
   MẢNG TRẢ VỀ DÙNG CHUNG — mọi người gọi phải coi nó là CHỈ ĐỌC (xem `nhoTheoThamChieu.ts`
   điều 2): cần mảng riêng thì `.slice()` trước. */
export const timelineOrder = nhoTheoThamChieu((segments: VideoSegment[]): VideoSegment[] =>
  segments
    .filter((s) => !s.isSource && !s.isGroup)
    .slice()
    .sort((a, b) => a.timelineStart - b.timelineStart),
);

/**
 * Bao nhiêu clip THẬT (không thanh nguồn, không tiêu đề mục) đang nằm trong vùng chọn.
 *
 * BA NGƯỜI DÙNG, MỘT CON SỐ: nút GỘP, nhãn nút XOÁ và `hasAnySelection` đều phải nói cùng một con
 * số — vì `deleteSelectedSegments` lọc bằng ĐÚNG vị từ này. Đọc `selectedSegmentIds.length` THÔ là
 * nút in «Xoá (4)» trong khi nó chỉ xoá 2 (vùng chọn lẫn thanh nguồn và hàng nhóm).
 *
 * MỘT LƯỢT QUÉT, KHÔNG PHẢI TÍCH HAI MẢNG: `ids.filter(… segments.some(…))` là O(số chọn × số clip) —
 * ⌘A trên 500 clip là 250 000 phép so mỗi lần `set()`, 60 lần một giây suốt cú rê playhead. Một `Set`
 * id + một lượt quét là O(n + k), nhớ theo cặp tham chiếu nên lượt rê thứ hai không tính lại.
 */
export const demClipThatDangChon = nhoTheoHaiThamChieu((segments: VideoSegment[], ids: string[]): number => {
  if (ids.length === 0) return 0;
  const muon = new Set(ids);
  let dem = 0;
  for (const seg of segments) {
    if (!seg.isSource && !seg.isGroup && muon.has(seg.id)) dem += 1;
  }
  return dem;
});

/**
 * VÙNG CHỌN DƯỚI DẠNG `Set` — để MỖI THẺ hỏi «tôi có đang được chọn không» bằng O(1).
 *
 * VÌ SAO CÓ HÀM NÀY (12/09). `SegmentCard` hỏi câu ấy bằng `selectedSegmentIds.includes(id)`
 * TRONG THÂN SELECTOR zustand, tức mỗi thẻ mounted × mỗi `set()`. Đo được, có đối chứng âm:
 * quây HẾT rồi rê đầu phát ⇒ 0,013 / 0,052 / 0,200 / 0,832 ms mỗi `set()` ở N = 100/250/500/1000
 * — nhân năm số clip thì tốn gấp mười sáu, tức đúng dáng BẬC HAI. Hàng đối chứng «không chọn gì»
 * đứng yên 0,003 → 0,014 ms, nên thước không tự sinh ra độ dốc ấy.
 *
 * `Set` dựng MỘT lần cho mỗi tham chiếu mảng (mảng store chỉ đổi tham chiếu khi nội dung đổi),
 * rồi 500 thẻ hỏi 500 lần O(1). MẢNG/SET TRẢ VỀ DÙNG CHUNG — người gọi phải coi là CHỈ ĐỌC.
 */
export const tapVungChon = nhoTheoThamChieu((ids: string[]): ReadonlySet<string> => new Set(ids));

/**
 * Khoá chuỗi của vùng chọn — cái Timeline so để biết thẻ nào phải giữ lại dù cuộn khỏi khung nhìn.
 *
 * Chuỗi ấy phải được dựng ở đâu đó, nhưng KHÔNG phải 60 lần một giây: `join(',')` trên 500 id là
 * ~5 KB rác mỗi nhịp rê. Nhớ theo tham chiếu mảng, và mảng chỉ đổi khi vùng chọn thật sự đổi.
 */
export const khoaVungChon = nhoTheoThamChieu((ids: string[]): string => ids.join(','));

/** Bao nhiêu lớp phủ thật sự còn tồn tại đang nằm trong vùng chọn nhiều lớp phủ. */
export const demOverlayDangChon = nhoTheoHaiThamChieu((overlays: OverlayItem[], ids: string[]): number => {
  if (ids.length === 0) return 0;
  const muon = new Set(ids);
  let dem = 0;
  for (const ov of overlays) {
    if (muon.has(ov.id)) dem += 1;
  }
  return dem;
});
