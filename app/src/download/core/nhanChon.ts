/**
 * NHÃN CỦA «CÁI MỤC NÀY SẼ TẢI» — `#135` · `MP3` · `MAX` · `720p`. Hàm thuần, không i18n.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * MỘT VẬT MANG SỰ THẬT NÀY, KHÔNG PHẢI BA (DL-C14, 12/09)
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Cùng một luật đọc — «format chỉ tay > bản chụp của mục > bộ tải lại > thiết lập chung» — trước
 * 12/09 nằm ở HAI chỗ chép tay: `qualityLabel` trong `QueueItemRow.tsx` (chip trên dòng) và
 * `nhanCu` trong `useStore.redownloadItem` (nhãn lượt vừa xong). Nay thêm người dùng thứ ba: cột
 * dung lượng phải biết con số ước lượng nó đang in là của LỰA CHỌN NÀO, để lúc Boss đổi mức thì nó
 * im đi thay vì nói dối. Ba người đọc cùng một luật là lúc luật phải có đúng một chỗ ở.
 *
 * Nhãn này CỐ Ý vừa là chữ cho người đọc vừa là KHOÁ so sánh: hai lựa chọn cho ra cùng một nhãn thì
 * cũng cho ra cùng một lệnh tải, nên một ước lượng đo cho nhãn cũ vẫn đúng cho nhãn mới.
 */
import type { AudioFormat, DownloadSettings, QualityLevel, QueueItem, TaiLaiChon } from './types';

/** Nhãn từ một lựa chọn ĐÃ GIẢI — không đọc mục nào, không đoán gì. */
export function nhanChon(
  formatId: string | undefined,
  quality: QualityLevel,
  audioFormat: AudioFormat,
): string {
  if (formatId) return `#${formatId}`;
  if (quality === 'audio') return audioFormat.toUpperCase();
  if (quality === 'best') return 'MAX';
  return `${quality}p`;
}

/**
 * Lựa chọn SẼ CHẠY của một mục: bản chụp nếu mục đã bắt đầu (§3.5), rồi bộ «Tải lại» (DL-02), rồi
 * thiết lập chung. `fallback` là thiết lập hiện thời của app.
 */
export function chonCuaMuc(
  item: Pick<QueueItem, 'formatId'> & { settings: DownloadSettings | null; taiLai?: TaiLaiChon },
  fallback: Pick<DownloadSettings, 'quality' | 'audioFormat'>,
): { formatId?: string; quality: QualityLevel; audioFormat: AudioFormat } {
  const s = item.settings ?? item.taiLai;
  return {
    formatId: item.formatId,
    quality: s ? s.quality : fallback.quality,
    audioFormat: s ? s.audioFormat : fallback.audioFormat,
  };
}

/** Đường tắt của hai hàm trên — cái mà cả chip lẫn cột dung lượng gọi. */
export function nhanChonCuaMuc(
  item: Pick<QueueItem, 'formatId'> & { settings: DownloadSettings | null; taiLai?: TaiLaiChon },
  fallback: Pick<DownloadSettings, 'quality' | 'audioFormat'>,
): string {
  const c = chonCuaMuc(item, fallback);
  return nhanChon(c.formatId, c.quality, c.audioFormat);
}
