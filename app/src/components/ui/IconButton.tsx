/** Icon-only controls require an accessible name and use the shared button heights. */
import React from 'react';
import { cn } from './cn';

export type IconButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
/** `sm` 28px · `md` 32px, the default · `lg` 40px. The same three heights as <Button>. */
export type IconButtonSize = 'sm' | 'md' | 'lg';

export interface IconButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  /** Required. The accessible name of the button — an icon is not a name. */
  'aria-label': string;
  variant?: IconButtonVariant;
  size?: IconButtonSize;
}

const BASE =
  'inline-flex shrink-0 items-center justify-center rounded-control transition-colors select-none ' +
  'disabled:cursor-not-allowed disabled:opacity-50';

/**
 * Height, width and glyph size in one entry. `[&>svg]` targets the caller's icon, which is this
 * button's only child; scoping it to a direct child keeps it from reaching into anything nested.
 */
const SIZES: Record<IconButtonSize, string> = {
  sm: 'h-control-sm w-control-sm [&>svg]:size-3.5',
  md: 'h-control-md w-control-md [&>svg]:size-4',
  lg: 'h-control-lg w-control-lg [&>svg]:size-4',
};

/**
 * Flat, for the reason spelled out in Button.tsx: controls are flat, surfaces are lifted.
 *
 * `secondary` KEEPS ITS HAIRLINE — a white icon button on a white header bar is 1.000:1 against its
 * own ground, and the only effect that could carry that is a shadow, which a button may not have.
 * Two callers are also expected to override the border COLOUR only (a warn ring when no output
 * folder is chosen, a danger ring on a destructive action) and inherit the 1px from this line;
 * delete it and those lose their ring silently, with nothing in tsc or the build to say so.
 *
 * `ghost` IS THE DEFAULT, and that is deliberate for this app: the rail and the canvas corners are
 * full of icon buttons that sit on a surface which is already doing the separating, and a bordered
 * box round each of them would be forty boxes.
 */
const VARIANTS: Record<IconButtonVariant, string> = {
  primary: 'bg-brand text-on-brand hover:bg-brand-hover',
  secondary: 'border border-hairline bg-surface text-ink hover:bg-sunken',
  ghost: 'bg-transparent text-ink-soft hover:bg-sunken hover:text-ink',
  /* `danger-fill` (04/09) — cùng lý do với Button.tsx: chữ trắng trên #f04438 chỉ 3.3:1. */
  danger: 'bg-danger-fill text-white hover:opacity-90',
};

export const IconButton = React.forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { variant = 'ghost', size = 'md', className, children, ...rest },
  ref,
) {
  /* `title` mặc định = `aria-label` (C-22, 05/09 đêm): nút chỉ-icon có tên cho máy đọc mà không có
     tooltip cho người rê chuột («Về khung xem», «Đóng», nút mở nhóm inspector). Caller có `title`
     riêng thì `...rest` đứng sau vẫn thắng — đúng luật §Q7 «tên vào aria-label VÀ title». */
  return (
    <button ref={ref} title={rest['aria-label']} {...rest} className={cn(BASE, SIZES[size], VARIANTS[variant], className)}>
      {children}
    </button>
  );
});
