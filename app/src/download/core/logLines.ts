/**
 * ĐỌC NHANH `logTail` — đếm cảnh báo. Hàm thuần.
 *
 * yt-dlp in cảnh báo ra stderr với tiền tố `WARNING:` (đôi khi kèm mã màu đã bị `--color never`
 * tắt). Một mục DONE vẫn có thể mang cảnh báo ĐÁNG ĐỌC — «mweb client https formats require a GVS
 * PO Token… will be skipped» chính là lý do DL-01 (tải 360p thay vì 1080p) sống âm thầm bốn ngày:
 * dữ liệu có trong `logTail` mà không ai được thấy. Chip «⚠ N» trên dòng + nút «Xem log» cho mọi
 * mục có log (DL-05) là đường để người dùng nhìn thấy.
 */

const WARNING_PREFIX = /^\s*WARNING:/;

export function countWarnings(logTail: readonly string[] | undefined): number {
  if (!logTail) return 0;
  let n = 0;
  for (const line of logTail) if (WARNING_PREFIX.test(line)) n += 1;
  return n;
}

/** Chỉ những dòng `WARNING:` — để probe đưa vào `logTail` mà không kéo theo cả stderr. */
export function warningLines(lines: readonly string[]): string[] {
  return lines.filter((line) => WARNING_PREFIX.test(line));
}
