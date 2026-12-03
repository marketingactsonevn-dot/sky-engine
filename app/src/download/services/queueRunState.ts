/**
 * MỘT CÂU HỎI CHO VỎ APP: «Download có đang tải dở không?»
 *
 * `App.tsx` hỏi câu này trong `switchWorkspace` để CHẶN đổi workspace khi còn mục đang tải —
 * cùng khuôn với `isBatchRunning` của Cut (`cut/services/mediaExportService.ts`). Nó là hàm chứ
 * không phải selector vì chỗ gọi là một handler, không phải một component đang render.
 *
 * Ba thứ giữ chân người dùng: mục đang TẢI thật (`downloading`/`merging`), mục đang ĐỨNG CHỜ một
 * làn, và một lô ĐÃ LÊN ĐẠN còn link đang đọc — cả ba đều là «sắp/đang có việc chạy mà rời đi là
 * hết nhìn thấy». Một lượt probe đơn lẻ KHÔNG tính: nó chỉ đọc metadata vài giây và không hẹn ai
 * chạy gì — chặn vì nó là chặn oan.
 */

import { useStore } from '../store/useStore';

export function isDownloadQueueRunning(): boolean {
  const { items, waitingIds, batchArmed } = useStore.getState();
  if (items.some((item) => item.state === 'downloading' || item.state === 'merging')) return true;
  // Chưa mục nào chạy nhưng đã CÓ HẸN chạy — hàng chờ còn người, hoặc lô đã lên đạn và còn link
  // đang đọc. Cho đổi workspace lúc này là lô khởi động NGẦM sau lưng người dùng, phạm thẳng luật
  // «mọi thứ đang chạy phải nhìn thấy» (§3.6). DỪNG một cái là đi được ngay.
  if (waitingIds.length > 0) return true;
  return batchArmed && items.some((item) => item.state === 'queued' || item.state === 'probing');
}

export const downloadBusyMessage = 'A download is still running — stop it or let it finish before switching workspace.';
