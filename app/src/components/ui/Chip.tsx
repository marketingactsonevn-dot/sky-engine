/**
 * A small pill: counts, badges, statuses, the "3 faces" beside a heading. Ported from FastCut's
 * `src/components/ui/Chip.tsx`.
 *
 * TWO ACCESSIBILITY RULES ARE BUILT IN, so a caller cannot get them wrong by accident.
 *
 * 1. MEANING IS NEVER CARRIED BY COLOUR ALONE. The `green` and `red` tones draw a solid dot next to
 *    their text, because those two are the tones people reach for to mean "fine" and "broken" and
 *    they are exactly the pair red/green colour blindness collapses. Pass `icon` to replace the dot
 *    with something more specific; pass `icon={null}` only if the words already say it.
 *
 * 2. TEXT STAYS READABLE. `green` and `red` put `ink` on their surface rather than the status colour
 *    itself: #12B76A and #F04438 are both under 4.5:1 as text, so they are used as the dot and as
 *    the surface, never as the label. `blue` and `amber` have proper 5:1+ ink tokens and use them.
 *
 * IT HAS A FIXED HEIGHT, WHICH IS THE WHOLE REASON A ROW LINES UP. A chip built from padding alone
 * is as tall as whatever happens to be inside it, so one chip with an icon and one without end up
 * different heights in the same row. `md` is 24px and sits correctly beside a 28px small button;
 * `micro` is the 20px badge for a filmstrip thumbnail, where a caption and a badge share 72px.
 *
 * The text is a token, not a size: `text-label` at 24px, `text-label-xs` at 20px. Both carry their
 * positive letter-spacing, which is what a chip's short caps label needs and what a hand-written
 * `text-[11px]` never had.
 */
import React from 'react';
import { cn } from './cn';
import { nhanTheoChu } from './capsTracking';

export type ChipTone = 'neutral' | 'blue' | 'amber' | 'green' | 'red';
export type ChipShape = 'pill' | 'square';
/** `md` 24px, the default · `micro` 20px, for a badge on a filmstrip thumbnail. */
export type ChipSize = 'micro' | 'md';

export interface ChipProps extends React.HTMLAttributes<HTMLSpanElement> {
  tone?: ChipTone;
  /** `pill` (999px) is the default. `square` is the 10px `rounded-chip` badge, for tight counts. */
  shape?: ChipShape;
  size?: ChipSize;
  /** Replaces the built-in status dot. `null` removes it. */
  icon?: React.ReactNode;
}

/**
 * NO BORDERS. A chip is a filled shape: the tint says which tone it is, and an outline around a
 * 24px pill that is already a solid block of colour is a line drawn for no reason. There are more
 * chips on these screens than any other single element, so this is where dropping the hairline habit
 * buys the most quiet.
 *
 * AND NO SHADOW EITHER, WHICH IS A DECISION RATHER THAN AN OMISSION. `shadow-flat` exists for dense
 * small things and a chip is the densest small thing there is — so the question was asked. The
 * answer is in this table: EVERY TONE IS A TINT, and not one is `bg-surface`. A tint is the card
 * showing through, so it is level with the card or recessed into it; a drop shadow under something
 * that is not lifted is a shadow cast by nothing.
 */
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

/**
 * TOKEN CHỮ TÁCH KHỎI BẢNG CỠ, VÀ CHỌN THEO CHÍNH NỘI DUNG (29/08, mũi C).
 *
 * Bảng trên vẫn ghép chiều cao + padding + khe + cỡ icon thành một quyết định, đúng như cũ. Thứ
 * DUY NHẤT rời ra là token chữ, vì nó không phải một hàm của CỠ chip mà là một hàm của CHUỖI:
 * chip «KEEP» là chữ hoa và cần 0.04em, chip «yt-dlp» / «h3-metal» / «Chưa cài» là chữ thường và
 * 0.04em trên chúng là lỗi §1.4 mặt trái. Đo được 9 chip như thế trên 4 workspace.
 */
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
        'inline-flex shrink-0 items-center whitespace-nowrap',
        SIZES[size],
        nhanTheoChu(children, CO_CHU[size], typeof className === 'string' ? className : undefined),
        // A nested rounded box is smaller than its parent by its own inset, so the square chip is
        // 10px inside a 20px card and reads as a badge rather than as a small card. At `micro`
        // (20px tall) 10px is already a full round end, so `square` and `pill` converge there —
        // which is correct, not a bug: a 20px badge has no room to be anything but a pill.
        shape === 'pill' ? 'rounded-full' : 'rounded-chip',
        TONES[tone],
        className,
      )}
    >
      {marker}
      {children}
    </span>
  );
});
