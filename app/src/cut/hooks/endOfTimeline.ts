/**
 * ĐUÔI NỘI DUNG của timeline — đích của phím End (FC-05, 22/08). Hàm THUẦN, file riêng theo luật.
 *
 * VÌ SAO: bản cũ ưu tiên `videoDuration - frame` — mà `videoDuration` là GƯƠNG của nguồn đang
 * preview, không phải độ dài timeline. Dự án 3 video (45 s) bấm End dừng ở 19,97 s (cuối video 1);
 * đang preview video 2 (15 s) bấm End thì nhảy về 14,97 s — giữa vùng clip A — và effect đổi
 * preview kéo ngược về A: «phím End loạn». End phải là MAX đuôi nội dung của mọi track, không
 * nhìn gương, không sàn MIN_RULER_SEC (sàn ấy là của THƯỚC, không phải của nội dung).
 */

import { displayDuration } from '../core/segmentQueries';
import type { MusicTrack, OverlayItem, VideoSegment } from '../types';

/** Đuôi nội dung xa nhất trên mọi track (giây timeline); 0 khi trống. */
export function endOfTimelineSec(
  segments: readonly VideoSegment[],
  overlays: readonly OverlayItem[],
  musicTracks: readonly MusicTrack[],
): number {
  let end = 0;
  for (const segment of segments) {
    end = Math.max(end, segment.timelineStart + displayDuration(segment));
  }
  for (const overlay of overlays) {
    const stop = overlay.startTime + overlay.duration;
    if (Number.isFinite(stop)) end = Math.max(end, stop);
  }
  for (const music of musicTracks) {
    const stop = music.startTime + music.duration;
    if (Number.isFinite(stop)) end = Math.max(end, stop);
  }
  return Number.isFinite(end) ? end : 0;
}

/** Khung cuối cùng của timeline — chỗ phím End đặt playhead (setCurrentTime còn kẹp lần nữa). */
export function endKeyTarget(
  segments: readonly VideoSegment[],
  overlays: readonly OverlayItem[],
  musicTracks: readonly MusicTrack[],
  frameSec: number,
): number {
  return Math.max(0, endOfTimelineSec(segments, overlays, musicTracks) - frameSec);
}
