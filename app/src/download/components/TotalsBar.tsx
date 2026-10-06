/**
 * DẢI TỔNG — đáy vùng giữa — «Tiến độ tổng: nhìn được cả lô đang tới đâu, không phải cộng nhẩm
 * từng dòng» (§3.6), và «mọi thứ đang chạy phải nhìn thấy mà không cần mở gì» (luật 3).
 *
 * 10/09 (gói B, brief §4.1/§4.2) — CHỈ VẼ KHI CÓ VIỆC CHẠY. Luật cũ («không chạy gì thì dải này
 * không biến mất — một phần của khung, §I-10») bị brief thay bằng: «khi có download chạy, đáy vùng
 * giữa có progress tổng… ẩn batch progress và số 0/0 khi chưa có item». `DownloadWorkspace` giữ
 * điều kiện ấy (đang tải/ghép hoặc đang đứng chờ làn); file này chỉ vẽ. Nút DỪNG KHÔNG ở đây:
 * Đại ca chốt 16/08 đặt nó trên header — một hành động một chỗ, đúng bài học «hai nút cùng một
 * việc ở hai nơi» mà Cut đã phải gỡ.
 *
 * Toán ở đây: tiến độ tổng = trung bình `percent` của các mục CHƯA kết
 * thúc (mục chưa chạy góp 0); indeterminate khi MỌI mục đang chạy đều không biết dung lượng.
 */
import { Chip, Card, ProgressBar, Toolbar } from '../../components/ui';
import { useT } from '../../lib/i18n';
import { MAX_CONCURRENT_DOWNLOADS, TERMINAL_STATES } from '../core/types';
import { formatClock, formatSpeed } from '../core/format';
import { useStore } from '../store/useStore';

export function TotalsBar() {
  const t = useT();
  const items = useStore((s) => s.items);

  const active = items.filter((i) => i.state === 'downloading' || i.state === 'merging');
  const unfinished = items.filter((i) => !TERMINAL_STATES.has(i.state));
  const done = items.filter((i) => i.state === 'done').length;

  const overall =
    unfinished.length > 0
      ? Math.round(
          unfinished.reduce((sum, i) => sum + (i.percent ?? 0), 0) / unfinished.length,
        )
      : 0;
  const indeterminate = active.length > 0 && active.every((i) => i.percent === null);

  const speedSum = active.reduce((sum, i) => sum + (i.speedBytesPerSec ?? 0), 0);
  // «Còn lại» của cả lô = mục lâu nhất trong các mục đang chạy — cộng dồn là sai (chạy song song).
  const etaMax = active.reduce<number | null>(
    (worst, i) => (i.etaSec !== undefined ? Math.max(worst ?? 0, i.etaSec) : worst),
    null,
  );

  return (
    <Card padding="sm" className="shrink-0" data-download-tong="">
      <Toolbar gap="between" grow>
        <Toolbar className="shrink-0">
          <span className="text-body-md text-ink">
            {t('Total {done} / {total}', { done, total: items.length })}
          </span>
          <Chip
            tone={active.length > 0 ? 'blue' : 'neutral'}
            shape="square"
            title={t('Downloading now — at most {max} run at once, the rest wait in line', {
              max: MAX_CONCURRENT_DOWNLOADS,
            })}
          >
            {active.length}
          </Chip>
        </Toolbar>

        <div className="min-w-0 flex-1">
          {indeterminate ? (
            <ProgressBar indeterminate aria-label={t('Overall progress — no percentage available')} />
          ) : (
            <ProgressBar value={overall} aria-label={t('Overall progress')} />
          )}
        </div>

        {/* Hai con số so được theo thời gian → mono, cạnh phải — luật căn hàng README §5. */}
        <span className="shrink-0 text-mono-sm text-ink-soft">
          {active.length > 0
            ? `${formatSpeed(speedSum)} · ${etaMax !== null ? t('{clock} left', { clock: formatClock(etaMax) }) : '—'}`
            : '— · —'}
        </span>
      </Toolbar>
    </Card>
  );
}
