/** Status labels share typography and height tokens across workspaces. */
import React from 'react';
import { cn } from './cn';
import { nhanTheoChu } from './capsTracking';

export type ChipTone = 'neutral' | 'blue' | 'amber' | 'green' | 'red';
export type ChipShape = 'pill' | 'square';
/** `md` 24px, the default · `micro` 20px, for a badge on a filmstrip thumbnail. */
export type ChipSize = 'micro' | 'md';

export interface ChipProps extends React.HTMLAttributes<HTMLSpanElement> {
  tone?: ChipTone;
  /** Regular chip or compact, square count badge. */
  shape?: ChipShape;
  size?: ChipSize;
  /** Replaces the built-in status dot. `null` removes it. */
  icon?: React.ReactNode;
}

/** Tints and text use the same semantic tone as the status indicator. */
/*
 * MỘT CÔNG THỨC CHO CẢ NĂM (tề chỉnh 29/08) — `nền = <họ>-tint`, `mực = <họ>-ink`, không ngoại lệ.
 *
 * Bảng cũ có hai dòng không theo công thức, và đó là lỗi HỆ THỐNG chứ không phải lỗi thẩm mỹ tại
 * chỗ: `green` phải khai `bg-sunken` và `red` phải khai `text-ink` vì tầng token khi ấy KHÔNG CÓ
 * `ok-tint` lẫn `danger-ink` để mà lấy. Hậu quả người dùng thấy: một chip «DONE» xanh và một chip
 * trung tính là CÙNG MỘT MẶT NỀN — khác nhau đúng cái chấm 6px — nên trong một hàng chip, màu
 * thôi không còn phân loại được; còn chip «FAILED» thì mang mực trung tính trên nền đỏ, đứng cạnh
 * `blue`/`amber` vốn có mực riêng thì đọc ra là một chip chưa tô xong.
 *
 * Hai token thiếu đã được thêm vào `index.css` (cùng ramp, đo tương phản tại chỗ), nên bảng này
 * nay là năm dòng cùng một hình dạng — thứ mà mắt đọc được mà không cần đọc chú thích.
 */
const TONES: Record<ChipTone, string> = {
  neutral: 'bg-sunken text-ink-soft',
  blue: 'bg-brand-tint text-brand-ink',
  amber: 'bg-warn-tint text-warn-ink',
  green: 'bg-ok-tint text-ok-ink',
  red: 'bg-danger-tint text-danger-ink',
};

/**
 * Height, horizontal padding, gap, type token and glyph size — one entry, because the design table
 * pairs them and picking one without the others is what makes a chip row look ragged.
 *
 * `micro` runs a 2px horizontal step tighter than the grid allows anywhere else. That exemption is
 * the one the scale grants explicitly, and only inside a chip: a 20px pill with 8px of padding has
 * no room left for its own text.
 */
const SIZES: Record<ChipSize, string> = {
  micro: 'h-control-micro gap-1 px-1.5 [&>svg]:size-3',
  md: 'h-control-chip gap-1.5 px-2 [&>svg]:size-3.5',
};

/*
 * TOKEN CHỮ TÁCH KHỎI BẢNG CỠ, VÀ CHỌN THEO CHÍNH NỘI DUNG (29/08, mũi C). */
const CO_CHU: Record<ChipSize, 'label' | 'label-xs'> = {
  micro: 'label-xs',
  md: 'label',
};

/** The status dot scales with the chip so it stays a dot and not a bullet. */
const DOT_SIZES: Record<ChipSize, string> = {
  micro: 'size-1',
  md: 'size-1.5',
};

/** Only the two tones whose whole point is "good" / "bad" get a non-colour marker. */
const DOTS: Partial<Record<ChipTone, string>> = {
  green: 'bg-ok',
  red: 'bg-danger',
};

export const Chip = React.forwardRef<HTMLSpanElement, ChipProps>(function Chip(
  { tone = 'neutral', shape = 'pill', size = 'md', icon, className, children, ...rest },
  ref,
) {
  const dot = DOTS[tone];
  const marker =
    icon !== undefined ? (
      icon
    ) : dot ? (
      <span className={cn('shrink-0 rounded-full', DOT_SIZES[size], dot)} aria-hidden="true" />
    ) : null;

  return (
    <span
      ref={ref}
      {...rest}
      className={cn(
        'studio-chip inline-flex shrink-0 items-center whitespace-nowrap',
        SIZES[size],
        nhanTheoChu(children, CO_CHU[size], typeof className === 'string' ? className : undefined),
        shape === 'pill' ? 'rounded-chip' : 'rounded-tick',
        TONES[tone],
        className,
      )}
    >
      {marker}
      {children}
    </span>
  );
});
