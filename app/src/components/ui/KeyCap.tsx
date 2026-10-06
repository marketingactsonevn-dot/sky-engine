/**
 * A key you press, drawn as a key. For the shortcuts sheet.
 *
 * IT IS A `<kbd>`, WHICH IS THE POINT. The element is the semantics: a screen reader and a search
 * engine both know that "V" inside a <kbd> is a keystroke and not a letter of prose. This replaces
 * the `KEY_PILL` class string that ShortcutsDialog had to keep as a module constant — that constant
 * existed only because a second export from a file that also exports a component makes React Fast
 * Refresh full-reload the page, which is a real constraint and a bad reason to duplicate a style.
 *
 * IT IS 20px TALL — the micro control height — so it fits inside the 20px line box of the
 * `text-body` description beside it and a column of shortcut rows stays on the same rhythm. The type
 * is `text-mono-sm`: mono because a key legend is a literal glyph you match by shape rather than
 * read as a word, 11px so the cap does not out-shout the sentence explaining what it does, and with
 * the token's own 0.01em tracking so `Ctrl + Shift + Z` does not set solid.
 *
 * The whole label goes in one cap, exactly as the caller already spells it — `Ctrl + B` is one
 * thing you do, not three things you press. Splitting it would mean rewriting the strings, and the
 * strings are not this component's to change.
 *
 * Everything not consumed is forwarded, so the sheet's own `line-through` on an unbound key, and
 * any title or id, survive untouched.
 */
import React from 'react';
import { cn } from './cn';

export type KeyCapProps = React.HTMLAttributes<HTMLElement>;

export const KeyCap = React.forwardRef<HTMLElement, KeyCapProps>(function KeyCap(
  { className, children, ...rest },
  ref,
) {
  return (
    <kbd
      ref={ref}
      {...rest}
      className={cn(
        // 6px of padding, the micro-chip value: a 20px cap has no room for the 8px a 24px chip uses.
        // `rounded-chip` is 10px, and on a 20px-tall box that is a full round end — the cap comes
        // out a pill without asking for one, which is what the radius ramp in index.css says a
        // small round control should be.
        'inline-flex h-control-micro shrink-0 items-center justify-center rounded-chip',
        // Filled, not outlined — the same change <Chip> made. A cap is a small solid block; the
        // hairline round it was one more line on a sheet that is nothing but small blocks.
        //
        // `shadow-flat` IS THE ONE SHADOW THIS ROUND ADDS, and a key is the element that most
        // wants it: it is the only thing in the folder named after a physical object you press, and
        // a 2px contact shadow is what makes it read as sitting ON the sheet rather than being a
        // grey rectangle printed on it. `flat` and not `resting` — 32px of ambient pool under a
        // 20px cap is the smudge the three-tier split exists to prevent, and there are 29 caps on
        // the shortcuts sheet, so any excess is paid for twenty-nine times.
        //
        // It stays `bg-sunken` rather than going white-and-lifted: the sheet behind it is
        // `bg-surface`, so a white cap would be asking a 5%-alpha contact layer to separate white
        // from white, which is the job the shadow rule already says a shadow cannot do.
        'bg-sunken px-1.5 text-mono-sm text-ink shadow-flat whitespace-nowrap',
        className,
      )}
    >
      {children}
    </kbd>
  );
});
