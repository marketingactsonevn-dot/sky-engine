/** Shared status surface: neutral background, semantic icon, short readable copy.
 * Colour identifies severity without painting a large red/amber area over the workspace.
 */
import React from 'react';
import { AlertCircle, AlertTriangle, Info } from 'lucide-react';
import { cn } from './cn';

export type CalloutTone = 'neutral' | 'info' | 'warn' | 'error';

/** `title` is the bold first line, not the browser tooltip. Hover text goes in `tooltip`. */
export interface CalloutProps extends Omit<React.HTMLAttributes<HTMLDivElement>, 'title'> {
  tone?: CalloutTone;
  /**
   * `sm` 12px, the default · `md` 20px, for a roomier block · `xs` 12/8, for a
   * full-width strip under the header. Type is the same at all three.
   */
  size?: 'xs' | 'sm' | 'md';
  /** Bold first line. Optional — a one-line callout can go straight into `children`. */
  title?: React.ReactNode;
  /** The DOM `title` attribute, i.e. the hover tooltip. */
  tooltip?: string;
  /** Replaces the default glyph. It cannot be removed. */
  icon?: React.ReactNode;
  /** Right-hand slot: a "Choose folder" button, a dismiss control. */
  actions?: React.ReactNode;
  /**
   * ĐẶT `actions` XUỐNG DƯỚI THÂN, chiếm trọn bề ngang — thêm 11/09.
   *
   * Ổ `actions` mặc định là một cột PHẢI `shrink-0`: nút giữ nguyên bề ngang của nó và phần chữ
   * nhận những gì còn lại. Trong một panel 300px với một nút «Mở Trung tâm cấu hình» (~180px),
   * phần còn lại là ~90px — câu hai dòng bị ép thành sáu dòng, đúng cái Boss nhìn thấy ở panel
   * Create của MiniMax. Bật cờ này thì thân xuống hàng: chữ dùng trọn bề ngang, nút đứng dưới.
   * Chỉ bật khi biết chắc chỗ đặt là hẹp — một callout rộng thì nút bên phải vẫn gọn hơn.
   */
  actionsBelow?: boolean;
}

const TONES: Record<CalloutTone, { box: string; icon: string; title: string; body: string }> = {
  /*
   * The quiet one. Grey surface, secondary ink for the prose — #475467 on #F2F4F7 is 7.0:1, so
   * "quieter" costs nothing anyone has to read. It is the tone for a notice: something true that
   * the operator may want, as opposed to something they must act on.
   */
  neutral: {
    box: 'bg-sunken',
    icon: 'text-ink-soft',
    title: 'text-ink',
    body: 'text-ink-soft',
  },
  info: {
    box: 'bg-sunken',
    icon: 'text-brand-ink',
    title: 'text-ink',
    body: 'text-ink',
  },
  warn: {
    box: 'bg-sunken',
    icon: 'text-warn-ink',
    title: 'text-ink',
    body: 'text-ink',
  },
  // #F04438 is under 4.5:1 as text, so the error title borrows the ink colour and the red lives in
  // the glyph; surfaces stay neutral.
  error: {
    box: 'bg-sunken',
    icon: 'text-danger',
    title: 'text-ink',
    body: 'text-ink',
  },
};

/**
 * Padding and the icon-to-text gap. The TYPE is identical at every size — see the header note.
 *
 * `xs` (07/09, Boss: «cụm UI thông báo như vầy to quá… nhỏ gọn thôi») is the STRIP size: a callout
 * that spans the window under the header, one line of prose and a row of buttons. Measured on the
 * crash-report strip: `sm` came out 52px tall inside a 60px band under a 64px header — a notice
 * nearly as tall as the header it hangs from. `xs` is 44px, and it gets there by taking 4px off
 * top and bottom only; the reading size is untouched, per the rule at the top of this file.
 */
const SIZES = {
  xs: 'gap-2 px-3 py-2',
  sm: 'gap-2 p-3',
  md: 'gap-3 p-5',
} as const;

/** Bare glyphs. The wrapper below sizes them to 16px, so there is one place the size is decided. */
const DEFAULT_ICONS: Record<CalloutTone, React.ReactNode> = {
  neutral: <Info />,
  info: <Info />,
  warn: <AlertTriangle />,
  error: <AlertCircle />,
};

export const Callout = React.forwardRef<HTMLDivElement, CalloutProps>(function Callout(
  { tone = 'info', size = 'sm', title, icon, actions, actionsBelow = false, tooltip, className, children, ...rest },
  ref,
) {
  const styles = TONES[tone];

  return (
    <div
      ref={ref}
      title={tooltip}
      {...rest}
      className={cn(
        'flex rounded-control',
        /*
         * ALIGNMENT FOLLOWS THE SHAPE OF THE CALLOUT, and getting this wrong is the "padding bug"
         * Boss reported on 07/09. With a title, or with prose that wraps, the box is a BLOCK and
         * the glyph belongs on the first line — `items-start`. But a one-line strip with a row of
         * buttons is a ROW: the buttons are 28px tall and the text line box is 20px, so
         * `items-start` parks the prose 4px above the optical centre of the buttons beside it.
         * Measured on the crash strip: text centre 86px, button centre 90px. Centring the row
         * fixes it without touching a single padding value.
         */
        actionsBelow ? 'items-start' : actions !== undefined && title === undefined ? 'items-center' : 'items-start',
        SIZES[size],
        styles.box,
        className,
      )}
    >
      {/*
        THE ICON IS CENTRED ON THE FIRST LINE, NOT NUDGED DOWN TO IT. The wrapper is exactly one
        20px body line box tall and centres the 16px glyph inside it, so the glyph lands on the
        optical centre of the first line at any tone and any title length. The `mt-0.5` this
        replaced was a 2px guess that only looked right when the callout had a title.
      */}
      <span
        className={cn('inline-flex h-5 shrink-0 items-center [&>svg]:size-4', styles.icon)}
        aria-hidden="true"
      >
        {icon ?? DEFAULT_ICONS[tone]}
      </span>

      <div className="min-w-0 flex-1">
        {title !== undefined ? (
          <div className={cn('text-body-md', styles.title)}>{title}</div>
        ) : null}
        {children !== undefined && children !== null ? (
          <div className={cn('text-body', styles.body, title !== undefined && 'mt-1')}>
            {children}
          </div>
        ) : null}
        {/* `actionsBelow`: ổ nút nằm TRONG cột chữ, ngay dưới thân — thẳng hàng với chữ mà không
            cần một lề trái gõ tay (một `ml-7` = 28px là số ngoài thang khoảng cách của hệ). */}
        {actionsBelow && actions !== undefined ? (
          <div className="mt-2 flex flex-wrap items-center gap-2">{actions}</div>
        ) : null}
      </div>

      {!actionsBelow && actions !== undefined ? (
        <div className="flex shrink-0 items-center gap-2">{actions}</div>
      ) : null}
    </div>
  );
});
