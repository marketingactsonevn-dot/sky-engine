/**
 * One hairline. Horizontal between stacked blocks, vertical between groups in a toolbar. Ported from
 * FastCut's `src/components/ui/Divider.tsx`.
 *
 * It exists so that "a 1px hairline" is one class instead of a fresh guess each time. The old
 * screens drew this as `border-t`, as `border-b` on the element above, as an `<hr>` with a reset,
 * and twice as a 2px rule — and a 2px rule is exactly what the border rule forbids, since the only
 * 2px strokes in this design are a selected item and the focus ring.
 *
 * A VERTICAL DIVIDER IS 16px TALL, NOT `h-full`. Inside a 32px toolbar a full-height rule touches
 * both edges and reads as a table border; a short centred one reads as a separator.
 *
 * IT IS `aria-hidden` BY DEFAULT. A divider between two groups of buttons is decoration — the
 * grouping is already visible, and announcing "separator" on every toolbar adds noise for a screen
 * reader user without adding information. `...rest` is forwarded, so a caller who is genuinely
 * dividing document sections can pass `role="separator"` and `aria-hidden={false}` explicitly.
 *
 * AND NEVER INSIDE A CARD. Two groups on one surface are separated by the padding that was already
 * under the line. This primitive is for two blocks that genuinely share an edge.
 */
import React from 'react';
import { cn } from './cn';

export interface DividerProps extends React.HTMLAttributes<HTMLDivElement> {
  /** `horizontal` (default) fills its container's width. `vertical` is 16px tall for a toolbar. */
  orientation?: 'horizontal' | 'vertical';
}

export const Divider = React.forwardRef<HTMLDivElement, DividerProps>(function Divider(
  { orientation = 'horizontal', className, ...rest },
  ref,
) {
  return (
    <div
      ref={ref}
      aria-hidden="true"
      {...rest}
      className={cn(
        'shrink-0 bg-hairline',
        orientation === 'vertical' ? 'h-4 w-px' : 'h-px w-full',
        className,
      )}
    />
  );
});
