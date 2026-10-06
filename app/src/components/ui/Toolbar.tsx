/**
 * A horizontal group of controls at the standard gap and alignment.
 *
 * WHY THIS EXISTS AT ALL, WHEN IT IS "JUST A FLEX ROW". Because it was written as a flex row about
 * forty times, and about forty times somebody picked their own gap. The header, the timeline
 * toolbar, a card's action slot and a dialog's footer were `gap-1`, `gap-1.5`, `gap-2` and `gap-3`
 * respectively, so no two rows of buttons in the app were spaced the same. That is invisible in any
 * single screenshot and obvious across the whole app, which is exactly the kind of thing the user
 * meant by "no design-guideline sense".
 *
 * The gaps are the ones from the spacing table and there are only three:
 *   `group`   8px  — things that belong together: a button row, an icon and its label.
 *   `between` 12px — two groups of controls in the same bar.
 *   `section` 16px — two sections of a bar that are about different things.
 *
 * ALIGNMENT IS `items-center` AND NOT A PROP. Everything on one row shares a control height from the
 * table, so centring is the only correct answer; a row that needs top alignment is not a toolbar.
 *
 * IT ADDS NO ROLE AND NO ARIA. `role="toolbar"` promises arrow-key roving focus, and inventing
 * keyboard behaviour is not this redesign's job — the same reason SegmentedControl is not a
 * radiogroup. Everything not consumed is forwarded, so a caller that genuinely wants a role can
 * still pass one.
 */
import React from 'react';
import { cn } from './cn';

export type ToolbarGap = 'group' | 'between' | 'section';

export interface ToolbarProps extends React.HTMLAttributes<HTMLDivElement> {
  /** `group` 8px (default) · `between` 12px · `section` 16px. From the spacing table. */
  gap?: ToolbarGap;
  /** Let the controls wrap onto a second line instead of overflowing a narrow column. */
  wrap?: boolean;
  /**
   * Push everything after the nth child to the right — the "actions on the left, primary on the
   * right" bar. `justify-between` cannot do this once a row has three groups in it.
   */
  grow?: boolean;
}

const GAPS: Record<ToolbarGap, string> = {
  group: 'gap-2',
  between: 'gap-3',
  section: 'gap-4',
};

export const Toolbar = React.forwardRef<HTMLDivElement, ToolbarProps>(function Toolbar(
  { gap = 'group', wrap = false, grow = false, className, children, ...rest },
  ref,
) {
  return (
    <div
      ref={ref}
      {...rest}
      className={cn(
        'flex items-center',
        GAPS[gap],
        wrap && 'flex-wrap',
        // `min-w-0` so a long file name inside the row truncates instead of stretching the bar past
        // its column — the single commonest way a toolbar breaks a layout.
        grow ? 'w-full min-w-0 justify-between' : 'min-w-0',
        className,
      )}
    >
      {children}
    </div>
  );
});
