/**
 * MỘT thang dung lượng cho CẢ BA workspace (17/08) — trước đây cùng một file mà ba chỗ in ba con
 * số: ExportDialog chia 1024 hai bậc, Download chia 1000 bốn bậc, Cut một bản nữa. Người dùng so
 * số trong app với số Finder in ra cho ĐÚNG file đó — Finder đếm thập phân từ 10.6, nên 1000 là
 * thang đúng, và chênh 4,8% giữa MB/MiB đủ để họ tưởng file thiếu.
 *
 * Thân hàm là bản của `download/core/format.ts` (nơi có test trong check:download:core); file đó
 * nay re-export từ đây — một nguồn, không bản chép thứ hai.
 *
 * (Ngoại lệ cũ đã hết 04/09: `formatBytesMiB()` của cửa duyệt thư viện ảnh AI chia **1024** vì nó
 * so với trần của engine chứ không so với Finder — cửa ấy đã gỡ cùng thư viện, nên nay app chỉ còn
 * MỘT thang. Ai cần thang nhị phân lần nữa thì đặt tên khác và nói rõ vì sao tại chỗ.)
 */
const KB = 1000;

/** `45.2 MB`. Số byte âm hoặc không hữu hạn ra `—`: một ô trống đọc ra là app hỏng. */
export function formatBytes(bytes: number | undefined | null): string {
  if (bytes === undefined || bytes === null || !Number.isFinite(bytes) || bytes < 0) return '—';
  if (bytes < KB) return `${Math.round(bytes)} B`;

  const units = ['KB', 'MB', 'GB', 'TB'];
  let value = bytes / KB;
  let unit = 0;
  while (value >= KB && unit < units.length - 1) {
    value /= KB;
    unit += 1;
  }
  // Một chữ số thập phân dưới 100, không chữ số nào từ 100 lên: `9.8 MB` đọc được, `987.4 MB` thì
  // chữ số cuối chỉ làm con số nhảy liên tục trong lúc tải mà không nói thêm điều gì.
  return `${value < 100 ? value.toFixed(1) : Math.round(value)} ${units[unit]}`;
}
