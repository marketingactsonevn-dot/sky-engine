/**
 * LOG THÔ CỦA MỘT MỤC — 200 dòng cuối stdout/stderr của yt-dlp, mở tại chỗ trong dòng.
 *
 * Là một khối `bg-sunken` cuộn TRONG CHÍNH NÓ (`max-h-40` = 160px, trên lưới 4px): dòng cao lên
 * khi mở nhưng phần log không bao giờ đẩy khung ngoài — cùng lẽ với vùng cuộn của danh sách.
 * `text-mono-sm` vì đây là chữ máy đọc theo cột; `select-text` để copy được nguyên văn đem đi hỏi.
 */
import { useT } from '../../lib/i18n';

export function QueueItemLog({ lines }: { lines?: string[] }) {
  const t = useT();
  if (!lines || lines.length === 0) return null;
  return (
    <pre
      aria-label={t('Raw yt-dlp log')}
      className="mt-2 max-h-40 select-text overflow-y-auto rounded-control bg-sunken p-3 text-mono-sm whitespace-pre-wrap break-all text-ink-soft"
      onClick={(e) => e.stopPropagation()}
    >
      {lines.join('\n')}
    </pre>
  );
}
