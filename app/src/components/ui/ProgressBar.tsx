/**
 * A progress track, determinate or indeterminate.
 *
 * WHY INDETERMINATE IS A FIRST-CLASS MODE AND NOT AN EDGE CASE. A stream copy gives FFmpeg no usable
 * output timestamp, so a clip being cut genuinely has no percentage (see BulkRenderModal). The old
 * UI showed a bar pinned at 0% for those, which reads as "hung". The travelling stripe says
 * "working" and says it honestly. It keeps moving under `prefers-reduced-motion` too, slower — see
 * the note on `.progress-indeterminate` in index.css; it is status, not decoration.
 *
 * `value` is a PERCENTAGE, 0-100, to match `ExportProgress.progressPercent`, which is what every
 * caller in this app already holds. It is clamped here so a stray 101 cannot overflow the track.
 */
import React from 'react';
import { cn } from './cn';

export type ProgressTone = 'brand' | 'ok' | 'danger';

export interface ProgressBarProps extends React.HTMLAttributes<HTMLDivElement> {
  /** 0-100. Ignored when `indeterminate` is set. */
  value?: number;
  /** No percentage is knowable — show the travelling stripe. */
  indeterminate?: boolean;
  tone?: ProgressTone;
  size?: 'sm' | 'md';
  /**
   * Accessible name for the bar. Give it one whenever the bar is not sitting directly under a
   * heading that already names it.
   */
  'aria-label'?: string;
}

const FILL_TONES: Record<ProgressTone, string> = {
  brand: 'bg-brand',
  ok: 'bg-ok',
  danger: 'bg-danger',
};

const SIZES = {
  sm: 'h-1.5',
  md: 'h-2',
} as const;

export const ProgressBar = React.forwardRef<HTMLDivElement, ProgressBarProps>(function ProgressBar(
  { value = 0, indeterminate = false, tone = 'brand', size = 'md', className, ...rest },
  ref,
) {
  const percent = Math.max(0, Math.min(100, Number.isFinite(value) ? value : 0));

  return (
    <div
      ref={ref}
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      // An indeterminate bar reports no value at all; that absence is what tells assistive tech to
      // announce "busy" rather than "0 percent".
      aria-valuenow={indeterminate ? undefined : Math.round(percent)}
      {...rest}
      className={cn('w-full overflow-hidden rounded-control bg-sunken', SIZES[size], className)}
    >
      {indeterminate ? (
        <div className={cn('progress-indeterminate h-full w-1/3 rounded-control', FILL_TONES[tone])} />
      ) : (
        <div
          className={cn('h-full rounded-control transition-[width] duration-150', FILL_TONES[tone])}
          style={{ width: `${percent}%` }}
        />
      )}
    </div>
  );
});
