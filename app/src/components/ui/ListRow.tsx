/**
 * A rounded row: leading icon, title, subtitle, trailing slot.
 *
 * This is "Active Segments" in the sidebar, the render queue, the issue list, the CSV preview — any
 * place the old design drew a hard-bordered strip.
 *
 * IT IS A <div>, ON PURPOSE. Rows that do something are already buttons or already have keyboard and
 * pointer handling around them, and this redesign may not touch either. So ListRow paints and the
 * caller keeps its own interactive element:
 *
 *   <button onClick={selectSegment} aria-label="..." className="block w-full text-left">
 *     <ListRow icon={...} title={seg.name} subtitle={tc} trailing={<ChevronRight … />} interactive />
 *   </button>
 *
 * `interactive` only adds the hover and the pointer cursor. It grants no behaviour and takes none
 * away; a div with an onClick and no key handling is a trap, so this component refuses to be one.
 */
import React from 'react';
import { cn } from './cn';

/** `title` is the row's name, not the browser tooltip. Hover text goes in `tooltip` — see Card.tsx. */
export interface ListRowProps extends Omit<React.HTMLAttributes<HTMLDivElement>, 'title'> {
  /** Leading glyph or badge — a blue tick circle, a lucide icon, a number. */
  icon?: React.ReactNode;
  title: React.ReactNode;
  /** The DOM `title` attribute, i.e. the hover tooltip. */
  tooltip?: string;
  /** One grey line under the title. Timecodes and paths take the `text-mono-sm` token. */
  subtitle?: React.ReactNode;
  /** Right-hand slot: a chevron, a chip, a button. */
  trailing?: React.ReactNode;
  /** Blue-tinted selected state. */
  selected?: boolean;
  /** Red-tinted row for something that failed. Pair it with an icon — never colour alone. */
  tone?: 'default' | 'error' | 'warn';
  /** Adds hover feedback and a pointer cursor. Adds NO behaviour. */
  interactive?: boolean;
}

/**
 * A ROW IS A FILL NOW, NOT AN OUTLINE. It used to be a white box with a hairline round it, sitting
 * on a white card — so a list of thirty-one segments drew thirty-one rectangles, and that is the
 * single densest patch of line-work in the app. A filled row reads as one object without any line
 * at all, which is exactly what the reference images do with a list.
 *
 * `default` is `sunken` rather than `surface` for that reason: the row has to differ from the card
 * behind it by something, and a fill is the quieter of the two ways to do it. The tinted tones were
 * already fills — they just stop being outlined as well.
 *
 * A FILL THAT IS DARKER THAN ITS CARD IS RECESSED, SO IT TAKES NO SHADOW. `shadow-flat` was
 * considered here and rejected on that: every tone in this table is at or below the card it sits
 * on, and a recess does not cast. Measured on the running app at 1280x800 the sidebar draws 31 of
 * these at once, which is the largest single count of any lifted-looking box in the app and exactly
 * where a wrong shadow would look like dirt.
 */
const TONES = {
  default: 'bg-sunken',
  error: 'bg-danger-tint',
  warn: 'bg-warn-tint',
} as const;

/**
 * THE 1px BORDER IS STILL RESERVED, AND AT REST IT IS TRANSPARENT. Only the selected row draws a
 * visible line, so a list of thirty-one segments has exactly one line in it instead of thirty-one.
 *
 * It is reserved rather than added-on-selection because `border-box` makes a border eat one pixel
 * of the row's inside: a row that gained a border only when selected would shift its own filename
 * by a pixel every time the operator clicked it. Reserving the pixel for every row costs nothing
 * invisible and keeps the list still.
 *
 * A visible line is the right answer for `selected` specifically, and it is the exemption the
 * shadow rule grants: #EFF8FF against #F2F4F7 is a hue difference of almost no luminance, so the
 * fill alone would leave "which clip am I editing" as a colour-only signal.
 */
const BORDERS = 'border border-transparent';

export const ListRow = React.forwardRef<HTMLDivElement, ListRowProps>(function ListRow(
  {
    icon,
    title,
    subtitle,
    trailing,
    selected = false,
    tone = 'default',
    interactive = false,
    tooltip,
    className,
    children,
    ...rest
  },
  ref,
) {
  return (
    <div
      ref={ref}
      title={tooltip}
      {...rest}
      className={cn(
        // 12px — the CONTROL radius, not the 20 of a card. Every ListRow in the app sits inside a
        // <Card>, and the radius rule is that a nested rounded box is smaller than the box around
        // it by its own inset, or the two curves read as one shape that failed to line up.
        //
        // It is a PROPORTION here and not a subtraction, for the reason index.css spells out: a
        // Card insets its rows by its own padding (16/20/24), which is at least half its 20px
        // radius, so the row's corner never enters the card's arc and 20 − 20 = 0 is nonsense. The
        // step keeps the card the visibly rounder of the two at 5:3, which is why `control` went to
        // 12 when `card` went to 20. Do not give a row `rounded-card`: two concentric 20s read as
        // one box that missed.
        //
        // p-3 stays at 12 while card padding went up to 16-20. That is deliberate and it is the
        // operator's request: the Active Segments list has to show as many rows as it can, and
        // padding inside a repeated row is paid for once per row rather than once per card.
        'flex w-full items-center gap-3 rounded-control p-3 transition-colors',
        BORDERS,
        selected ? 'border-brand-line bg-brand-tint' : TONES[tone],
        // Hover steps one value darker than the resting fill. `sunken` cannot be the hover any more
        // now that it is the resting colour.
        interactive && (selected ? 'cursor-pointer' : 'cursor-pointer hover:bg-hairline'),
        className,
      )}
    >
      {/* 16px, the icon size for a 32px-ish row. Centred by flex, never nudged with a margin. */}
      {icon !== undefined ? (
        <span className="inline-flex shrink-0 items-center justify-center [&>svg]:size-4">
          {icon}
        </span>
      ) : null}

      <span className="min-w-0 flex-1 text-left">
        <span className="block truncate text-body-md text-ink">{title}</span>
        {/*
          No margin between the two lines. 20px over 18px line boxes give the right optical gap on
          their own, and the `mt-0.5` that used to be here was 2px of off-grid space that made two
          rows in the same list sit at different heights whenever one of them lost its subtitle.
        */}
        {subtitle !== undefined ? (
          <span className="block truncate text-caption text-ink-soft">{subtitle}</span>
        ) : null}
        {children}
      </span>

      {trailing !== undefined ? (
        <span className="inline-flex shrink-0 items-center gap-2">{trailing}</span>
      ) : null}
    </div>
  );
});
