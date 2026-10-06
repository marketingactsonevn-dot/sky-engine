/**
 * Class-name joiner for the primitives. Ported from FastCut's `src/components/ui/cn.ts` — the two
 * apps merge behind a workspace toggle, so they cannot have two different merge configurations.
 *
 * WHY twMerge AND NOT A TEMPLATE STRING. Every primitive puts the caller's `className` LAST so the
 * caller can override a default. In Tailwind that does not work on its own: `p-4 p-2` is decided by
 * the order the two rules were emitted into the stylesheet, not by the order they appear in the
 * attribute, so a caller's override silently loses about half the time. twMerge resolves the
 * conflict by dropping the earlier class outright, which makes the override behave the way whoever
 * wrote it expected.
 *
 * WHY `extendTailwindMerge` AND NOT PLAIN `twMerge`. Stock tailwind-merge knows stock Tailwind, not
 * our `@theme`. Every name the scale invented — `text-body`, `rounded-card`, `shadow-resting`,
 * `h-control-md` — is a name it has never seen, and an unseen name goes wrong in one of two silent
 * ways:
 *
 *   `text-body`    fails the font-size test (it is not `sm` / `lg` / `[13px]`) and falls through to
 *                  TEXT COLOUR. FastCut shipped both consequences once: on a filled primary
 *                  <Button> a `className="text-label"` DELETED the variant's own `text-white`,
 *                  leaving dark ink on a blue fill; and because the token was never treated as a
 *                  size, the primitive's own size survived beside it and stylesheet order — not the
 *                  caller — decided which of the two applied.
 *   `rounded-card` matches no group at all, so it never conflicts with `rounded-full`; both survive
 *                  and whichever Tailwind happened to emit last wins, at random.
 *
 * Registering the token names on the right THEME SCALES fixes both at the source. Scales rather than
 * class groups, because one entry then teaches every utility that reads it: `spacing` covers `h-*`,
 * `w-*`, `size-*`, `p-*` and `gap-*` in one line.
 *
 * IF YOU ADD A TOKEN TO `@theme`, ADD ITS NAME HERE. A token missing from this list is not a
 * cosmetic omission — it is the bug above, and neither tsc nor the build will say a word about it.
 *
 * ONE TRAP THIS FILE CANNOT FIX — never put a `font-*`, `tracking-*` or `leading-*` utility on the
 * same element as a type token. Tailwind v4 emits
 * `.text-body { font-weight: var(--tw-font-weight, var(--text-body--font-weight)) }`, and every
 * `font-*` weight utility SETS `--tw-font-weight`. So `text-title font-medium` computes 500, not the
 * token's 600, whatever order they are written in — that is a CSS variable, not a cascade race, so
 * tailwind-merge cannot arbitrate it. The primitives in this folder therefore carry NO weight,
 * tracking or leading utility of their own: the token is the only thing that sets them, which is
 * what makes a token impossible to apply half-way.
 *
 * This file deliberately exports NO component. React Fast Refresh reloads a module wholesale when it
 * exports anything that is not a component, so mixing a helper into a component file makes every
 * edit to that helper blow away the app's state. It is kept out of `index.ts` for the same reason —
 * import it from './ui/cn' directly.
 */
import { clsx, type ClassValue } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      /**
       * The nine type tokens, so each is recognised as a FONT SIZE. `text-body text-ink` then keeps
       * both (size + colour) and `text-body text-title` keeps only the last (two sizes conflict).
       * `mono-sm` and `mono` are listed even though they are `@utility` rather than `@theme` entries
       * — they set `font-family` too, which a theme entry cannot express — because tailwind-merge
       * has no other way to learn them.
       */
      text: [
        'label-xs',
        'label',
        /* Hai NHÃN VIẾT THƯỜNG, thêm 29/08. Cùng cỡ/dòng/đậm với hai token ngay trên, khác đúng
           tracking (0 thay vì 0.06/0.04) — nên chúng phải nằm CÙNG nhóm merge với chúng: một
           `nhanTheoChu()` trả về `text-label-lc` đứng trước một `className="text-label"` của
           người gọi thì cái sau phải THẮNG, không phải cùng sống rồi để thứ tự stylesheet phân
           xử. Đây đúng là cái bẫy mà đầu file kể (`rounded-card` vs `rounded-full`). */
        'label-lc',
        'label-xs-lc',
        'caption',
        'body',
        'body-md',
        'title',
        'display',
        'mono-sm',
        'mono',
        /* Hai vai KHÔNG-PHẢI-CHỮ, thêm 29/08: một ký tự dùng làm HÌNH (emoji). Ghi ở đây vì
           chúng vẫn là `font-size`, nên `text-glyph text-body` phải triệt tiêu nhau chứ không
           cùng sống rồi để thứ tự stylesheet phân xử. Xem khối `@utility` trong index.css. */
        'glyph-sm',
        'glyph',
      ],
      /**
       * So `rounded-card` conflicts with `rounded-full` instead of coexisting with it.
       * `tick` (6) và `tray` (26) thêm 29/08 cùng lúc với hai bậc mới trong `index.css` — một
       * token `@theme` VẮNG MẶT ở danh sách này không báo lỗi, nó chỉ lặng lẽ thôi xung đột với
       * anh em của nó và để thứ tự stylesheet quyết định kẻ thắng (xem đầu file).
       */
      radius: ['nub', 'tick', 'chip', 'control', 'card', 'tray'],
      /**
       * So `shadow-resting` is cancelled by a caller's `shadow-none`, and so the three tiers cancel
       * EACH OTHER. In this app the three are `@utility` rules rather than `@theme` entries (a
       * dark-mode shadow has to stay a `var()`, and Tailwind resolves theme shadows at build time —
       * the long note is in `index.css`), which changes nothing here: tailwind-merge learns names,
       * not where they were declared.
       */
      /* `recessed` (05/09) là bậc LÕM, không phải tầng nổi thứ tư — nhưng nó vẫn ghi `box-shadow`,
         nên nó PHẢI nằm cùng nhóm merge với ba cái kia: một `shadow-recessed` của primitive đứng
         trước một `shadow-flat` của người gọi thì cái sau phải THẮNG, không phải cùng sống rồi
         để thứ tự stylesheet phân xử (đúng cái bẫy đầu file). */
      shadow: ['flat', 'resting', 'raised', 'recessed'],
      /**
       * The control-height scale and the shell dimensions. On `spacing` because that is the scale
       * `h-*` / `w-*` / `size-*` read, so a caller's `h-8` correctly displaces a primitive's
       * `h-control-md` — the whole point of a row of controls sharing one height is that overriding
       * it is deliberate.
       */
      spacing: [
        'control-micro',
        'control-chip',
        'control-sm',
        'control-md',
        'control-lg',
        'shell-header',
        'shell-rail',
        'shell-panel',
        'shell-filmstrip',
        'shell-strip',
        /* Bốn tên thêm 04/09 (chuẩn hoá UX/UI). Hai cái đầu là bậc `@theme`/`@utility` mới ở
           index.css; hai cái sau là hai trần chiều cao chia zoom (`max-h-dialog` có từ trước
           nhưng CHƯA từng được đăng ký — tức `max-h-dialog max-h-40` sống cùng nhau và thứ tự
           stylesheet quyết định, đúng cái bẫy đầu file). `max-h-*` đọc thang spacing, nên đặt ở
           đây một lần là đủ cho cả `max-h-popover` lẫn `w-shell-panel-fluid`. */
        'shell-strip-ngan',
        'shell-panel-fluid',
        'dialog',
        'popover',
      ],
    },
  },
});

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}
