/**
 * ĐUÔI FILE HÌNH mà Fast Cut nhận — cùng bộ với `VIDEO_DROP_EXT` của `cut/CutWorkspace.tsx`
 * (chép GIÁ TRỊ chứ không import: §I-7, hai workspace không import chéo ngoài ui/ và i18n).
 * Hàm thuần; dùng cho nút «Mở trong Fast Cut» trên dòng DONE (DL-08).
 */
const VIDEO_EXT = /\.(mp4|mov|mkv|mxf|m4v|avi|mts|m2ts)$/i;

export function isVideoFile(path: string): boolean {
  return VIDEO_EXT.test(path);
}
