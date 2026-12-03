/**
 * CLIP NÀY LÀ MẢNH THỨ MẤY TRÊN TỔNG MẤY CỦA NHÓM GỘP — một lượt quét cho cả track.
 *
 * VÌ SAO CÓ FILE NÀY (đo 12/09, mũi TỐC ĐỘ TIMELINE — phát hiện 14). Hai selector `gopThuMay` và
 * `gopTongSo` của `Timeline/SegmentCard.tsx` chạy `segments.filter(...)` — và `gopThuMay` còn
 * `.sort()` — trên TRỌN mảng, trong MỖI thẻ, trên MỖI `set()`. Đây là lần thứ SÁU cùng một khuôn
 * (sau `timelineOrder` và các câu hỏi vùng chọn của `vungChon.ts`, và `attachedAddInIds`), nên
 * theo luật kho «lỗi tái phát = lỗi kiến trúc» đáp án là một hàm thuần được nhớ, không phải một
 * điều kiện bề rộng giấu chi phí đi.
 *
 * KỊCH BẢN THẬT, ĐỪNG CHÉP NHẦM: gộp lẻ vài clip thì KHÔNG tốn gì — đường tắt `!mergeGroupId`
 * chặn ngay. Chỉ khi MỌI clip vào nhóm gộp (bấm «Merge all sources (n)», hoặc nhập một reel
 * highlight / script-gộp) rồi rê đầu phát thì mọi thẻ mới vào nhánh. Và phải nói nốt câu đắt
 * nhất: huy hiệu đọc con số này chỉ được VẼ khi thẻ rộng ≥ `BAC_DU_PX` (300 px), mà zoom mặc
 * định cho clip 4 s rộng ~2,7 px — nên ở ca dùng thật, công tính ra bị đổ đi hoàn toàn. Đó là lý
 * do mũi này là DỌN DẸP KIẾN TRÚC, không phải cứu hoả tốc độ; số đo ở `do-muot-gop.ts` nói đúng
 * độ lớn ấy, đừng thổi nó lên.
 *
 * LỌC THEO `!isSource` THÔI, KHÔNG LOẠI `isGroup` — chép đúng vế của hai selector cũ. `moiNoi.ts`
 * loại cả hai, và lệch một vế là con số trên huy hiệu đổi, tức màn hình nói khác file ra. Nếu ai
 * muốn gộp hai vế ấy lại thì đó là một mũi khác, và phải đổi hành vi có chủ đích chứ không lặng lẽ.
 *
 * CÒN BỐN VẬT NỮA MANG SỰ THẬT NÀY, MŨI NÀY KHÔNG VỚI TỚI: `moiNoi.ts` (`moiNoiCuaNhom`),
 * `Timeline.tsx` (`dayGopNhom`), `BangThuocTinhClip.tsx` — cả ba đều dựng lại cùng một bảng
 * nhóm→thành-viên-đã-sắp bằng filter+sort riêng. Nối chúng vào đây là việc phải làm, nhưng ba
 * file ấy nằm ngoài quyền sở hữu của mũi này. `fingerprint.ts` (`mergeOrderOf`) thì CỐ Ý đứng
 * ngoài: nó lọc thêm `isRetained`, và khác biệt ấy là thứ giữ cho «tắt KEEP một mảnh ⇒ cả nhóm
 * stale» còn đúng — đừng nối nó vào.
 *
 * KẾT QUẢ LÀ DÙNG CHUNG VÀ CHỈ ĐỌC (điều 2 của `nhoTheoThamChieu.ts`). Ai cần mảng riêng để sắp
 * lại thì `.slice()` trước.
 */

import { nhoTheoThamChieu } from './nhoTheoThamChieu';
import type { VideoSegment } from '../types';

/** Ba bảng tra dựng trong một lượt quét. */
export interface BangNhomGop {
  /** id clip → nó là mảnh thứ mấy (đếm từ 1) trong nhóm của nó. Clip không thuộc nhóm: vắng mặt. */
  readonly thu: ReadonlyMap<string, number>;
  /** mergeGroupId → tổng số mảnh KHÔNG-nguồn mang id nhóm ấy. */
  readonly tong: ReadonlyMap<string, number>;
  /** mergeGroupId → các mảnh KHÔNG-nguồn đã sắp theo `timelineStart` (dùng chung cho moiNoi, Timeline, Inspector). */
  readonly nhom: ReadonlyMap<string, readonly VideoSegment[]>;
}

/**
 * Dựng cả ba bảng cho MỌI nhóm trong một lượt quét + một lượt sắp mỗi nhóm.
 *
 * Sắp theo `timelineStart` vì đó chính là thứ tự các mảnh sẽ được nối khi render — cùng lý lẽ đã
 * ghi ở hai selector cũ. `Array.prototype.sort` của V8 ỔN ĐỊNH, và các nhóm được gom theo đúng
 * thứ tự mảng, nên thứ tự ra khớp từng phần tử với `filter(...).sort(...)` của công thức cũ kể
 * cả khi hai mảnh trùng `timelineStart`.
 */
export const bangNhomGop = nhoTheoThamChieu(
  (segments: readonly VideoSegment[]): BangNhomGop => {
    const theoNhom = new Map<string, VideoSegment[]>();
    for (const sg of segments) {
      if (sg.isSource || !sg.mergeGroupId) continue;
      const bo = theoNhom.get(sg.mergeGroupId);
      if (bo) bo.push(sg);
      else theoNhom.set(sg.mergeGroupId, [sg]);
    }
    const thu = new Map<string, number>();
    const tong = new Map<string, number>();
    for (const [idNhom, bo] of theoNhom) {
      bo.sort((a, b) => a.timelineStart - b.timelineStart);
      tong.set(idNhom, bo.length);
      // `has` chứ không ghi đè: mảng có hai mảnh trùng id thì `findIndex` cũ trả về mảnh ĐẦU.
      for (let i = 0; i < bo.length; i += 1) if (!thu.has(bo[i].id)) thu.set(bo[i].id, i + 1);
    }
    return { thu, tong, nhom: theoNhom };
  },
);
