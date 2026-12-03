/** Text buttons forward native props and share size tokens with IconButton. */
import React from 'react';
import { cn } from './cn';
import { trackingChoCaps } from './capsTracking';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
/** `sm` 28px · `md` 32px, the default · `lg` 40px, the one primary action on a screen. */
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  /** primary = the one blue action on a screen. secondary = the white pill. */
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Leading glyph, e.g. `icon={<Wand2 />}`. The button sizes it. Hidden from screen readers. */
  icon?: React.ReactNode;
  /** Trailing glyph — a chevron, a count Chip, a warning triangle. */
  trailing?: React.ReactNode;
}

/*
 * NO `font-sans` HERE, AND THAT IS LOAD BEARING RATHER THAN AN OMISSION.
 *
 * A <button> gets the sans family from `body` already — Tailwind's preflight sets `font: inherit` on
 * form controls, so the UA's own button font never reaches this. It was worse than redundant:
 * `font-sans` and `text-mono-sm` set the same CSS property but sit in different tailwind-merge
 * groups (the mono tokens are registered on the `text` scale in cn.ts), so a merge kept BOTH and
 * stylesheet order decided. `font-sans` won, and a button handed a mono token rendered in sans at
 * mono's tracking — a size and a spacing belonging to two different tokens on one element.
 */
const BASE =
  'inline-flex items-center justify-center rounded-control text-body-md ' +
  'whitespace-nowrap transition-colors select-none ' +
  'disabled:cursor-not-allowed disabled:opacity-50';

/** Height, its matching horizontal padding, and its matching icon gap. Never split these up. */
const SIZES: Record<ButtonSize, string> = {
  sm: 'h-control-sm px-2.5 gap-1.5',
  md: 'h-control-md px-3 gap-2',
  lg: 'h-control-lg px-4 gap-2',
};

/**
 * The icon size that goes with each height: 14px at 28, 16px at 32 and 40.
 *
 * Applied to the WRAPPER SPAN as `[&>svg]`, not to the button as `[&_svg]`. A descendant selector on
 * the button would also reach inside a `trailing={<Chip …>}` and resize that chip's own glyph, which
 * is deliberately smaller. Direct-child scoping keeps every control responsible for exactly its own
 * icon. It still outranks a plain `size-*` utility, so a stray `h-3.5 w-3.5` copied off a lucide
 * icon mid-conversion is normalised rather than left to break the row.
 */
const ICON_SIZES: Record<ButtonSize, string> = {
  sm: '[&>svg]:size-3.5',
  md: '[&>svg]:size-4',
  lg: '[&>svg]:size-4',
};

/**
 * CONTROLS ARE FLAT; SURFACES ARE LIFTED. No variant carries a shadow. A row of buttons on a card
 * each casting its own shadow onto a card that is casting one of its own is the busiest thing on a
 * screen, in the place with the least room for it. The shadow moved to where it means something (a
 * card, a dialog, the floating controls over the canvas) and the buttons are flat fills.
 *
 * `secondary` KEEPS ITS HAIRLINE, and it is the case the shadow rule explicitly exempts: a white
 * button sits on a white card, two surfaces that genuinely abut at 1.000:1, and no shadow sized for
 * a 32px control can separate white from white. The line is doing work there, not decorating. It is
 * the only border in this file.
 *
 */
const VARIANTS: Record<ButtonVariant, string> = {
  primary: 'bg-brand text-on-brand hover:bg-brand-hover active:bg-brand-hover',
  secondary: 'border border-hairline bg-surface text-ink hover:bg-sunken active:bg-hairline',
  ghost: 'bg-transparent text-ink-soft hover:bg-sunken hover:text-ink',
  // `danger-fill` (04/09), không phải `danger`: #f04438 chỉ đạt 3.3:1 với chữ trắng, dưới sàn
  // 4.5:1 — nút này từng là nút duy nhất trong app có chữ khó đọc. Bậc tối hơn là token, không
  // phải một sắc bịa; trạng thái nhấn vẫn bằng opacity vì ramp không có bậc tối hơn nữa.
  danger: 'bg-danger-fill text-white hover:opacity-90 active:opacity-90',
};

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'secondary', size = 'md', icon, trailing, className, children, ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      {...rest}
      /* `trackingChoCaps(children)` — nhãn CHỮ HOA không được đặt sát, và nút tự lo lấy thay vì
         trông chờ người gọi nhớ. Đứng TRƯỚC `className` nên một `className="text-label"` của
         người gọi vẫn thắng như cũ. Xem capsTracking.ts. */
      className={cn(BASE, SIZES[size], VARIANTS[variant], trackingChoCaps(children), className)}
    >
      {icon ? (
        <span
          className={cn('inline-flex shrink-0 items-center', ICON_SIZES[size])}
          aria-hidden="true"
        >
          {icon}
        </span>
      ) : null}
      {children}
      {trailing ? (
        <span className={cn('inline-flex shrink-0 items-center', ICON_SIZES[size])}>{trailing}</span>
      ) : null}
    </button>
  );
});
