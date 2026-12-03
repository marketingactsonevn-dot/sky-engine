/**
 * A white surface on the page background: 20px radius, a soft resting shadow, and NO BORDER.
 * Ported from FastCut's `src/components/ui/Card.tsx`.
 *
 * THE HAIRLINE IS GONE, AND IT IS THE SYSTEM'S BIGGEST SINGLE IDEA. The reference boards almost
 * never draw a line; they lift a surface off the page instead. A card is `surface` on `canvas` and
 * carries `shadow-resting`, and those two together separate it more calmly than an outline does.
 * Fewer lines is most of what "minimal" means here.
 *
 * THE RADIUS AND THE SHADOW BOTH LIVE IN `index.css`, NOT HERE. This file asks for the tokens by
 * name and has no number of its own; change the look there. In dark mode `shadow-resting` also
 * carries `--rim`, the 1px top highlight that does the separating when a shadow no longer can — the
 * caller never has to know that, which is the point of asking for a token rather than a value.
 *
 * A CARD THAT SITS ON WHITE STILL NEEDS THE LINE, and it asks for it: `className` merges last, so
 * `<Card className="border border-hairline">` restores it for the one case a shadow cannot solve —
 * a surface directly on another surface of the same colour. Do not reach for that by default; check
 * first whether the card is on the canvas, where it is not needed.
 *
 * THE HEADER GAP IS 12px AND IT IS NOT A PROP. A card title sits 12px above its content — never 8,
 * which reads as a caption stuck to the wrong paragraph, and never 16, which reads as two unrelated
 * cards that forgot their border. It was the most-fiddled number on the old screens, so it is
 * decided once, here.
 *
 * The header row is `items-center`, not `items-start`, so the title and its actions sit on one
 * optical line — a 32px Button beside a 22px title aligns on its middle, not on its top edge.
 */
import React from 'react';
import { cn } from './cn';

/** `sm` 16px for a dense list card · `md` 20px, the default · `lg` 24px for a dialog body. */
export type CardPadding = 'none' | 'sm' | 'md' | 'lg';

/**
 * NOTE ON `title`. It is the heading, not the browser tooltip — the DOM `title` attribute is
 * deliberately removed from this type so the two can never be confused silently. If the markup you
 * are converting had a real hover tooltip, pass it as `tooltip`.
 */
export interface CardProps extends Omit<React.HTMLAttributes<HTMLDivElement>, 'title'> {
  /** Heading row. Sentence case — the design reserves caps for rail and group labels. */
  title?: React.ReactNode;
  /** The DOM `title` attribute, i.e. the hover tooltip. */
  tooltip?: string;
  /** One grey line under the title. */
  subtitle?: React.ReactNode;
  /** Right-hand side of the heading row: buttons, a chip, a count. */
  actions?: React.ReactNode;
  padding?: CardPadding;
}

/**
 * 16 / 20 / 24. More air inside a card is the single thing that makes a dense tool read as calm
 * rather than cramped. `sm` is the escape hatch for a genuinely tight column — the parameter panel
 * is 360px wide and four pixels a side is four pixels of slider track.
 */
const PADDING: Record<CardPadding, string> = {
  none: 'p-0',
  sm: 'p-4',
  md: 'p-5',
  lg: 'p-6',
};

export const Card = React.forwardRef<HTMLDivElement, CardProps>(function Card(
  { title, subtitle, actions, padding = 'md', tooltip, className, children, ...rest },
  ref,
) {
  const hasHeader = title !== undefined || actions !== undefined || subtitle !== undefined;

  return (
    <div
      ref={ref}
      title={tooltip}
      {...rest}
      className={cn('rounded-card bg-surface shadow-resting', PADDING[padding], className)}
    >
      {hasHeader ? (
        <div className="studio-card-head mb-3 flex items-center justify-between gap-3">
          <div className="min-w-0">
            {title !== undefined ? (
              <div className="studio-card-heading truncate text-title text-ink">{title}</div>
            ) : null}
            {/*
              No margin between the title and its subtitle. The 22px and 18px line boxes already
              leave the right optical gap, and a `mt-0.5` here was one of the off-grid values that
              made two cards side by side sit at different heights.
            */}
            {subtitle !== undefined ? (
              <div className="truncate text-caption text-ink-soft">{subtitle}</div>
            ) : null}
          </div>
          {actions !== undefined ? (
            <div className="flex shrink-0 items-center gap-2">{actions}</div>
          ) : null}
        </div>
      ) : null}
      {children}
    </div>
  );
});
