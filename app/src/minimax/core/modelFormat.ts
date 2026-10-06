/**
 * SỐ THÀNH CHỮ cho kho model MiniMax — byte còn phải tải, ngưỡng cảnh báo đĩa. Hàm thuần, không
 * React/I/O. `formatBytes` dùng CHUNG bản `src/lib/formatBytes.ts` (thang thập phân khớp Finder —
 * một thang cho mọi workspace, luật 17/08); ETA của thẻ đọc `lib/formatEta.ts`.
 */
import { formatBytes } from '../../lib/formatBytes';

export { formatBytes };

/**
 * DISK WARNING THRESHOLD: warn (ADVICE only, never a block) when free space AFTER the expected
 * download drops below 400 GiB. Binary GiB on purpose («below 400 GiB») — a technical threshold
 * compared with itself, not a number to hold against Finder.
 */
export const DISK_WARN_FLOOR_BYTES = 400 * 1024 ** 3;

/**
 * How many more bytes to download — with what is ALREADY there (verified) subtracted: «required
 * additional bytes = remaining, not full package size». Negative/missing data becomes 0.
 */
export function remainingBytes(totalBytes: number | null, presentBytes: number | null): number {
  if (totalBytes === null || presentBytes === null) return 0;
  return Math.max(0, totalBytes - presentBytes);
}

/**
 * Có nên giơ cảnh báo đĩa cho gói này không. `null` khi CHƯA ĐỦ DỮ LIỆU (chưa hỏi được Rust) —
 * ba giá trị tách bạch để UI không giơ cảnh báo bịa từ số 0 mặc định.
 */
export function diskWarning(
  freeBytes: number | null,
  totalBytes: number | null,
  presentBytes: number | null,
): boolean | null {
  if (freeBytes === null || totalBytes === null || totalBytes <= 0) return null;
  return freeBytes - remainingBytes(totalBytes, presentBytes) < DISK_WARN_FLOOR_BYTES;
}
