/**
 * KHUNG CHỌN (marquee) trên chỗ trống của lane — HÌNH HỌC THUẦN, tách khỏi `Timeline.tsx`.
 *
 * VÌ SAO CÓ FILE NÀY (mũi THAY-KHỐI 06/09). Đại ca đặt chuẩn «như CapCut», và cử chỉ đầu tiên
 * mọi người dựng CapCut làm khi muốn dời ba clip là QUÂY chúng bằng một khung kéo trên chỗ trống.
 * Timeline của ta TRƯỚC MŨI NÀY chỉ có ⌘-click / Shift-click — đúng nhưng chậm, và chỗ trống của
 * lane thì cú scrub chiếm trọn (một phần thừa kế từ 19/08 chưa ai đặt tên: từ 30/08 hàng thước đã
 * tự nhận là vùng kéo REC bằng con trỏ `ew-resize`). Từ mũi này hai cử chỉ sống chung trên cùng
 * chỗ trống: BẤM vẫn scrub như cũ, KÉO mới là quây — xem hợp đồng chuột ở `Timeline.tsx`.
 *
 * THAM CHIẾU MÃ MỞ: openvideo-timeline (designcombo/react-video-editor) để fabric.js vẽ hộp chọn
 * (`selectionColor`, `selectionBorderColor`) với `selectionFullyContained: false` — tức CHẠM là
 * chọn, không cần bao trọn. Ta chép đúng luật ấy: clip nằm trong vùng chọn khi đoạn VẼ của nó
 * [timelineStart, drawnEnd) giao với dải giây của khung, VÀ khung có chạm lane clip theo chiều
 * dọc. Chỉ lane clip: vùng chọn nhiều của app này là của clip (`selectedSegmentIds`); overlay và
 * nhạc mỗi lane một mục chọn, quây chúng vào là hứa một thứ store không giữ được.
 *
 * Hàm thuần, không component: file component export thêm non-component là Vite Fast Refresh nạp
 * lại cả trang (bài học `snapping.ts`), và jsdom không có layout nên gate chỉ soi được một hàm
 * nhận số vào (§I-bis 15).
 */

import type { VideoSegment } from '../../types';
import { drawnEnd } from './snapping';

/** Khung trong toạ độ LAYOUT của hộp nội dung timeline (px), đã chuẩn hoá x1 ≤ x2, y1 ≤ y2. */
export interface KhungChonPx {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

/** Hai góc bất kỳ (điểm bấm và điểm hiện tại) ⇒ khung chuẩn hoá. */
export function chuanHoaKhung(x0: number, y0: number, x1: number, y1: number): KhungChonPx {
  return {
    x1: Math.min(x0, x1),
    y1: Math.min(y0, y1),
    x2: Math.max(x0, x1),
    y2: Math.max(y0, y1),
  };
}

/**
 * Id của mọi clip mà khung CHẠM — theo THỨ TỰ MẢNG `segments` (thứ tự cut-list), để tập trả về
 * ổn định giữa hai khung hình và `chonSegmentTheoKhung` so được «không đổi».
 *
 * `laneTopPx`/`laneBottomPx` là mép trên/dưới của lane clip trong cùng hệ toạ độ với khung; khung
 * không chạm lane thì không chọn gì — kể cả khi dải giây của nó phủ cả timeline (quây trên lane
 * nhạc là đang nói về nhạc, không phải về clip). Thanh nguồn và hàng nhóm đứng ngoài, cùng luật
 * với `toggleSegmentInSelection` / `selectSegmentRangeTo`.
 */
export function clipTrongKhung(
  segments: readonly VideoSegment[],
  khung: KhungChonPx,
  pixelsPerSecond: number,
  laneTopPx: number,
  laneBottomPx: number,
): string[] {
  if (!(pixelsPerSecond > 0) || !Number.isFinite(pixelsPerSecond)) return [];
  if (!(khung.y2 > laneTopPx && khung.y1 < laneBottomPx)) return [];
  const tuSec = khung.x1 / pixelsPerSecond;
  const denSec = khung.x2 / pixelsPerSecond;
  const ids: string[] = [];
  for (const s of segments) {
    if (s.isGroup || s.isSource) continue;
    if (drawnEnd(s) > tuSec && s.timelineStart < denSec) ids.push(s.id);
  }
  return ids;
}
