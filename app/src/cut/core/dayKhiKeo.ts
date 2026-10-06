/**
 * ĐỘ DỜI CỦA TỪNG THẺ TRONG MỘT CÚ KÉO — một lượt quét cho cả track, thay cho một lượt quét
 * trong TỪNG thẻ.
 *
 * VÌ SAO CÓ FILE NÀY (đo 12/09, mũi TỐC ĐỘ TIMELINE — phát hiện 13). Phép tính này vốn nằm
 * nguyên trong thân selector `gapShiftSec` của `Timeline/SegmentCard.tsx`. Zustand chạy LẠI mọi
 * selector trên MỖI `set()`, và zoom mặc định của Cut không ảo hoá được thẻ nào (một track 1 000
 * clip × 4 s ở 0,68 px/giây vẫn chỉ rộng ~2 700 px ⇒ đúng 1 000 `<SegmentCard>` cùng mounted,
 * đo được `theMounted === N` ở mọi N). Thân selector ấy quét TRỌN `segments` hai lượt, nên một
 * nhịp rê = N thẻ × 2N vòng = **2N² phép**. Đây KHÔNG phải lỗi render — `veLaiMoiLuot` đo được
 * đúng 1,00 ở mọi N, `React.memo` của thẻ vẫn giữ — mà là cái giá của một hàm thuần không được
 * nhớ nằm trên đường nóng, đúng căn bệnh mà `nhoTheoThamChieu.ts` sinh ra để chữa.
 *
 * BẢNG NÀY KHÔNG CHỈ DỜI CHỖ TÍNH — NÓ BỎ MỘT BẬC ĐỘ PHỨC TẠP. Chép đúng chữ (bảng vẫn lặp từng
 * thẻ rồi mỗi thẻ quét lại mảng) thì tổng phép vẫn là 2N² và lợi ích bằng KHÔNG. Cách duy nhất
 * ăn được là gộp hai vòng thành MỘT lượt quét với hai biến cộng dồn chạy dọc mảng, ghi đáp án
 * cho từng thẻ ngay tại chỗ. Đó chính là vòng `for` duy nhất ở dưới, và đừng «gọn lại» nó.
 *
 * KHOÁ NHỚ LÀ `(segments, memberIds)`, KHÔNG PHẢI `(segments, dragState)`. Thân công thức không
 * hề đọc `offsetPx`, mà `updateSegmentDrag` lại dựng `dragState` MỚI mỗi nhịp — khoá theo
 * `dragState` bắt tính lại trọn một lượt quét ở cả những nhịp không đổi thứ gì nó phụ thuộc, và
 * đẻ một mục `WeakMap` rác mỗi nhịp. `memberIds` giữ nguyên tham chiếu suốt cú kéo
 * (`updateSegmentDrag` chỉ `{...dragState}`), nên bảng tính MỘT lần cho cả cú kéo.
 * `targetIndex` là một SỐ và chỉ được áp lúc TRA bảng (`dayChoThe`) — đó là lý do bảng sống được
 * qua mọi nhịp dù con trỏ đi đâu.
 *
 * NỢ KIẾN TRÚC, ĐỪNG GHI SỔ LÀ ĐÃ ĐÓNG: sự thật «clip này sẽ nằm đâu sau cú thả» hiện vẫn do HAI
 * vật mang — bảng này (xem trước) và `packTimelineByArrayOrder`/`reorderedSegments` trong
 * `store/useStore.ts` (làm thật). Mũi này hạ từ «2 vật ở 2 nơi, một nơi là thân selector» xuống
 * «2 vật ở 2 nơi, cả hai là hàm thuần gọi được» — tiến bộ thật, nhưng bẫy CHƯA đóng. Đáp án cuối
 * cùng là MỘT hàm mà cả xem-trước lẫn `endSegmentDrag` cùng gọi, và nó đòi xuất
 * `packTimelineByArrayOrder` ra khỏi store: một mũi khác, đắt hơn. Cho tới lúc ấy, sợi dây buộc
 * hai bản sao lại với nhau là gate `check:cut:daykeo` (`scripts/cut/verify-day-keo.ts`) — nó
 * khẳng định bảng này nói ĐÚNG cái mà cú thả thật sự làm.
 *
 * CHÉP NGUYÊN VĂN PHÉP TOÁN, CẤM «TIỆN TAY SỬA». Có một lệch sẵn giữa hai vật: `endSegmentDrag`
 * chỉ dồn khít khi `mainTrackMagnet` bật, còn phép tính này không hỏi `mainTrackMagnet` bao giờ.
 * Đó là một phát hiện KHÁC và phải đi mũi khác — nhét vào đây là đổi hành vi dưới vỏ một mũi tốc
 * độ, và khi ấy không ai biết con số đo được đến từ đâu.
 */

import { nhoTheoHaiThamChieu } from './nhoTheoThamChieu';
import { displayDuration } from './segmentQueries';
import type { VideoSegment } from '../types';

/** Hai tổng tích luỹ của phần mảng đứng TRƯỚC một thẻ. */
export interface DayTruocThe {
  /** Bề rộng (giây) của các thành viên khối đang đứng trước thẻ này. */
  readonly thanhVienTruoc: number;
  /** Có bao nhiêu thẻ KHÔNG-thành-viên đứng trước thẻ này — cùng hệ đếm với `drag.targetIndex`. */
  readonly chiSoConLai: number;
}

/** Bảng tra cho MỘT cú kéo: dựng một lần, mọi thẻ dùng chung. CHỈ ĐỌC (điều 2 của cái nạng nhớ). */
export interface BangDayKhiKeo {
  /** Tổng bề rộng KHỐI đang được nhấc. 0 ⇒ không thẻ nào dời (đường tắt của công thức cũ). */
  readonly beRongKhoi: number;
  /** id thẻ → hai tổng tích luỹ trước nó. */
  readonly truoc: ReadonlyMap<string, DayTruocThe>;
  /**
   * Hai tổng của TRỌN mảng — đáp án cho một id không có trong `segments`.
   *
   * Công thức cũ lặp tới khi gặp `item.id === segment.id` rồi `break`; id lạ thì vòng lặp chạy
   * hết mảng và dùng đúng hai tổng cuối. Giữ vế này để bảng không lặng lẽ đổi hành vi ở ca biên.
   */
  readonly cuoi: DayTruocThe;
}

/**
 * Dựng bảng bằng ĐÚNG MỘT lượt quét `segments`.
 *
 * Thứ tự trong vòng lặp là điều kiện giữ, không phải lời khuyên:
 *   · ghi đáp án cho thẻ TRƯỚC khi cộng chính nó (hai tổng phải là phần đứng TRƯỚC, đúng như cú
 *     `break` của công thức cũ);
 *   · thành viên khối  → cộng `thanhVienTruoc`, KHÔNG tăng `chiSoConLai`;
 *   · ngược lại        → tăng `chiSoConLai`, kể cả thẻ tiêu đề mục (`isGroup`) và thanh nguồn.
 * Viết theo kiểu «thấy `isGroup` thì `continue`» làm sai 50/1000 thẻ, im lặng — `--phachoi=nhom`
 * của gate dựng lại đúng con bug ấy.
 *
 * `beRongKhoi` cộng dồn trong CHÍNH lượt quét này (công thức cũ tốn một vòng riêng cho nó): nó là
 * một tổng của cả mảng, chỉ được dùng lúc TRA bảng, nên không cần biết trước.
 */
export const bangDayKhiKeo = nhoTheoHaiThamChieu(
  (segments: readonly VideoSegment[], memberIds: readonly string[]): BangDayKhiKeo => {
    const boThanhVien = new Set(memberIds);
    const truoc = new Map<string, DayTruocThe>();
    let beRongKhoi = 0;
    let thanhVienTruoc = 0;
    let chiSoConLai = 0;
    for (const item of segments) {
      // `has` chứ không ghi đè: mảng có hai thẻ trùng id thì công thức cũ `break` ở thẻ ĐẦU.
      if (!truoc.has(item.id)) truoc.set(item.id, { thanhVienTruoc, chiSoConLai });
      if (boThanhVien.has(item.id)) {
        const beRong = displayDuration(item);
        beRongKhoi += beRong;
        thanhVienTruoc += beRong;
        continue;
      }
      chiSoConLai += 1;
    }
    return { beRongKhoi, truoc, cuoi: { thanhVienTruoc, chiSoConLai } };
  },
);

/**
 * Tra bảng cho một thẻ — O(1), và là chỗ DUY NHẤT `targetIndex` được áp.
 *
 * CÔNG THỨC TỔNG QUÁT cho khối KHÔNG LIỀN KỀ (mũi THAY-KHỐI 06/09 — vùng chọn ⌘-click có thể là
 * clip 2 + clip 5). Nó chép đúng phép dồn `packTimelineByArrayOrder` mà `endSegmentDrag` sẽ làm
 * sau cú thả: thẻ này (không phải thành viên) sẽ đứng ở «tổng bề rộng các thẻ không-thành-viên
 * trước nó + bề rộng KHỐI nếu khối được chèn TRƯỚC nó», còn hiện tại nó đứng ở «tổng bề rộng mọi
 * thẻ trước nó» (track đã dồn khít). Hiệu = (khối chèn trước ? +beRongKhoi : 0) − (bề rộng thành
 * viên đang đứng trước nó). Với khối LIỀN KỀ nó cho ra đúng ba nhánh ±beRong / 0 của công thức
 * cũ; với khối rời nó còn nói thêm một sự thật: các mảnh sẽ DỒN LẠI thành một khối ở chỗ thả
 * (đúng như CapCut), nên thẻ kẹp giữa hai mảnh cũng dời chỗ.
 */
export function dayChoThe(bang: BangDayKhiKeo, idThe: string, targetIndex: number): number {
  if (bang.beRongKhoi === 0) return 0;
  const truoc = bang.truoc.get(idThe) ?? bang.cuoi;
  const khoiChenTruoc = truoc.chiSoConLai >= targetIndex ? bang.beRongKhoi : 0;
  return khoiChenTruoc - truoc.thanhVienTruoc;
}
