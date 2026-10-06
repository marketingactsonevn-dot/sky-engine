/**
 * ĐIỀU TRA DÂN SỐ TRACK CHÍNH — ai là hàng xóm của ai khi magnet quyết định ripple / reorder.
 *
 * VÌ SAO CÓ FILE NÀY (Mũi M1, 21/08): `SegmentCard` từng viết
 * `magnet && !segment.isSource && segments.length > 1` cho cả ripple lẫn reorder, với lý lẽ «thanh
 * nguồn đơn độc trên track nên không có thứ tự để đổi». Lý lẽ ấy ĐÚNG khi app chỉ có một nguồn và
 * SAI từ khi có nhiều nguồn: thanh nguồn phụ (`isSource` + `sourceId`) nối đuôi track, đứng cạnh
 * clip và thanh khác như một công dân thường. Đo được trên Chromium: trim mép trái thanh C với
 * magnet bật ⇒ C thành Clip 01 nhưng để KHE 3 s sau B thay vì ripple; kéo thanh nguồn phụ thì
 * không reorder, không dồn, không dính — đúng lời Đại ca «không kéo dính lại được dù magnet bật».
 *
 * Nên «đơn độc» phải đo bằng SỐ segment có thể dồn (không-isGroup) trên track, KHÔNG bằng cờ
 * `isSource`. Một thanh nguồn chính một mình vẫn ra «đơn độc» (giữ hành vi cũ: mép trái đi theo
 * chuột); ba thanh nguồn thì không ai đơn độc cả.
 *
 * Hàm thuần, tách riêng để gate `verify-source-bar-magnet.ts` soi được mà không cần dựng React.
 */

import type { VideoSegment } from '../../types';

/** Số segment có thể dồn trên track chính — section header (`isGroup`) ghim tại chỗ, không tính. */
export function packableCount(segments: readonly Pick<VideoSegment, 'isGroup'>[]): number {
  let n = 0;
  for (const s of segments) if (!s.isGroup) n += 1;
  return n;
}

/**
 * Track dồn khít có phải là MỘT DÃY có hàng xóm không — tức magnet bật và có ít nhất hai thứ để
 * xếp cạnh nhau. Dùng chung cho ripple (trim) và reorder (kéo) để hai cử chỉ không bao giờ trả
 * lời hai kiểu khác nhau về cùng một track.
 */
export function packedSequence(
  mainTrackMagnet: boolean,
  segments: readonly Pick<VideoSegment, 'isGroup'>[],
): boolean {
  return mainTrackMagnet && packableCount(segments) > 1;
}
