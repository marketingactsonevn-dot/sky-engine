# UI Rules — shared shape rules for every screen

> **Last updated:** 2026-09-27.
>
> **Scope:** shared UI rules — scale, spacing, control height, radius and shadow, colour and the red rule, states,
> zoom, primitives, popovers, dialogs, toasts, button rows, and replacing a block with a library.
> **Read it** before changing any screen or any file in `app/src/components/ui/`.
> **Not here:** token values (`app/src/index.css`), component props and mechanisms (the header comment of each
> `app/src/components/ui/*` file), Fast Cut, Retouch and Config Hub screen rules (`LUAT-GIAO-DIEN-WS.md`), workspace
> behaviour (`WS-*.md`), engine and app pitfalls (`BAY-VA-BAT-BIEN.md`), open debt (`TRANG-THAI.md`).

- **The code wins:** when this file disagrees with `index.css` or a `ui/` header, fix this file in the same change;
  never restore a number from an old commit or mock-up.
- **Section IDs (`§1`, `§A0`, `§MAU`, `§Q12` …) are cited by code:** reword titles, never IDs; a moved section keeps
  its ID and citations name its file (`check:anchor`).
- **Review catches what no gate sees:** visual balance, the right radius for an object's size, the `recessed` role,
  and every rule below without a **Gates** line.

<!-- muc-luc: generated from the ## / ### headings — rebuild with `node app/scripts/check-so.mjs --mucluc`, do not edit by hand -->
**Contents** — read the section you need, not the whole file. Line numbers: `grep -n '^## \|^### ' docs/LUAT-GIAO-DIEN.md`

- A0 · Shared scale — pick a named step, never a raw value
  - A0.1 · Adding a token: four places in one change
  - A0.2 · bg-pressed and shadow-recessed
  - A0.3 · shadow-recessed is not a fourth elevation tier
- A1 · Four rules that go with A0
- 1. Type
  - 1.1 · Shape of the scale
  - 1.2 · Screen hierarchy — one role, one token
  - 1.3 · The -lc pair — chosen from the string at run time
  - 1.4 · tracking-caps — the only modifier a token accepts
  - 1.5 · Capitals and labels
- 2. Spacing — 4px grid
- 3. Control height
- 4. Radius, shadow, and the border you should not draw
  - 4.1 · Radius — nesting
  - 4.2 · Shadow — four roles; the wrong one is visible at once
  - 4.3 · Four places a hairline still earns its keep
  - 4.4 · Lines: four questions, answered once
- 5. Alignment
- §MAU · Colour
- §Đ · The red-colour rule
- Q6 · States: selected · hover · focus · disabled · success · warning · error
- Q13 · Responsive behaviour
- B1 · Primitives
  - Q3 · Panel and section structure
  - Q5 · Toggles and segmented controls
  - Q7 · Tooltips and explanatory text
  - §LOM · Selected = pressed in, not raised
- B2 · Popovers and the colour picker
  - Q8 · Colour controls and popovers
- B3 · Pop-ups, dialogs and notifications
  - §H · Dialog shell — one template for every dialog
  - Q12 · Create/export dialog family, toasts and confirm popovers
- B4 · A button row must declare its yield order
- B5 · Outside components/ui/
- §S · When to replace a block with a library
<!-- /muc-luc -->

## A0 · Shared scale — pick a named step, never a raw value

Before typing `text-[13px]`, `py-0.5`, `h-9` or `tracking-wide`, find the step here. Missing one? Add it to the system
(A0.1). `check:tokens` rejects anything off-scale, even a stray `mt-px`.

**① Type — 12 tokens, weights 400 · 500 · 600, no 14px or 16px body text.**

| Token | Role |
|---|---|
| `text-label-xs` · `text-label` | CAPS: rail and micro caps · step names, table headers, chips of ≤ 2 words |
| `text-label-xs-lc` · `text-label-lc` | the same for lower-case strings: field labels, small section labels |
| `text-caption` | dim sub-line, hint, note, status |
| `text-body` | **default** for every sentence; inherited, no class needed |
| `text-body-md` | clip names, button text, selected row, group title outside a dialog |
| `text-title` | card, drawer, `md`/`lg` dialog title, group title in a dialog, wordmark (+ `tracking-caps`) |
| `text-heading` | exactly three uses (§1.1) |
| `text-display` | the ONE big number on a screen |
| `text-mono-sm` · `text-mono` | timecode in a dense row · numbers compared down a column |

A token sets size, line height, weight and tracking together. The caps-native tokens (`label-xs`, `label`, `mono-sm`,
`mono`) carry positive tracking; the `-lc` pair has none. `text-glyph*` size an emoji picture; they are not type steps.

**② Spacing — 4px grid:** `0 · 0.5 · 1 · 1.5 · 2 · 2.5 · 3 · 4 · 5 · 6 · 8 · 10`. Banned: `*-3.5` · `*-4.5` · `*-7` ·
`gap-px`. Roles: §2.

**③ Radius — by the object's size:** `nub` small marks that must read as square · `tick` boxes under 20px · `chip`
chips, badges, segments · `control` buttons, inputs, rows · `card` cards, panels, dialogs · `tray` trays around
full-height controls · `full` pills (§4.1).

**④ Shadow — four roles, which are states:** `flat` · `resting` · `raised` · `recessed` (§4.2).

**⑤ Control height:** `h-control-micro` · `-chip` · `-sm` · `-md` (default) · `-lg`; `h-`, `w-`, `size-` all work (§3).

### A0.1 · Adding a token: four places in one change

`index.css` → `components/ui/cn.ts` (twMerge group; read its header) → `scripts/check-tokens.mjs` (valid scale) → its
role here. A skipped place fails silently; a class with no definition fails T1. Text on `bg-ink` is `text-surface`, on
`bg-brand` `text-on-brand`.

### A0.2 · `bg-pressed` and `shadow-recessed`

`bg-pressed` is one ramp step below `sunken`, no new hue; `shadow-recessed` is an inset shadow without `--rim`. **A
`@utility shadow-*` never shares a colour token's name:** Tailwind v4 already generates `shadow-<colour>`, so the name
would be emitted twice.

### A0.3 · `shadow-recessed` is not a fourth elevation tier

`flat / resting / raised` say how high a thing floats; `recessed` says it is sunk and has exactly one step (T5,
`BAC_BONG` in `check-tokens.mjs`).

## A1 · Four rules that go with A0

1. **`*-0.5` (2px) has three roles:** segmented-track inset · chip inner padding · the gap of a dense repeated list.
2. **Never put `tracking-caps` on `text-label` · `text-label-xs` · `text-mono*`:** they already carry tracking.
3. **`<Button>` and `<SegmentedControl>` set caps tracking themselves** (`ui/capsTracking.ts`).
4. **`check:tokens` rules T1–T14** are listed at the top of `scripts/check-tokens.mjs`.

## 1. Type

### 1.1 · Shape of the scale

- **600 means a title or the one big number;** labels are 500.
- **Steps are never moved, only added in a gap.** Calm means less colour, less weight, more air — never smaller text.
- **`text-heading` has exactly three uses:** the `DialogShell` `<h2>` at `xl`/`tao`/`wide` · the lead number of the
  Render Video summary (`[data-tom-tat-so]`) · the `<h3>` of `HubMuc`. Never card or panel titles or prose.

### 1.2 · Screen hierarchy — one role, one token

- A group title and a field label never share a token. A number inside a sentence is body text.
- **Never put `font-*`, `tracking-*` or `leading-*` beside a token** (only `tracking-caps`, §1.4): `font-*` overrides
  the token's weight variable, so `text-title font-medium` silently computes 500 (header of `cn.ts`).

### 1.3 · The `-lc` pair — chosen from the string at run time

- Lower-case text is never spaced out; the `-lc` tokens are the label tokens without tracking.
- **The string decides at run time** (`ui/capsTracking.ts`: `trackingChoCaps()`, `nhanTheoChu()`,
  `trackingChoCapsHoacKhai()`), because one call site can be CAPS in English and lower-case in Vietnamese. A caller's
  `uppercase` counts as CAPS.
- **Write class names literally:** Tailwind v4 scans source text, so `` `text-${co}-lc` `` generates no CSS.

### 1.4 · `tracking-caps` — the only modifier a token accepts

- Add it to `text-caption`, `text-body-md` or `text-title` only when the string is CAPS and not ours to rewrite
  (`FASTCUT::ENGINE`, `STATUS:`): tight caps looks amateur.
- Banned on the caps-native and `-lc` tokens (T7) and never hard-coded under `components/ui/` except `capsTracking.ts`
  (T8): a primitive cannot know whether its label prop is CAPS.
- T7/T8 pin the mechanism; `scripts/do-khuon.js` pins the rendered result. Neither replaces the other.

### 1.5 · Capitals and labels

- **Sentence case** for titles, labels, buttons, segmented options; CAPS only on chips of ≤ 2 words and the wordmark.
- **Label for people:** code-like identifiers (`LOAD_VIDEO`, `{name}`) never appear on screen, even in prose.
- **Every icon-only button has an `aria-label`** (`IconButton` and `DialogShell closeLabel` require it).
- **Never bake CAPS into a source string.** Secondary labels have no colon.
- **Never put `uppercase` on a `-lc` token** (forced tight caps). No gate sees this; review must.
- **New Vietnamese strings go in `app/src/lib/i18n.<area>.ts` fragments.** `check:i18n` counts a key named in docs or
  comments as used, so a doc naming a key says whether it is live.

**Gates.** `check:tokens` T1 · T2 · T6 · T7 · T8 · T10 · `check:i18n` · `do-khuon.js`.

## 2. Spacing — 4px grid

**More air between groups than within a group**; if the two collapse into one value, no padding saves the layout.

| Where | Value |
|---|---|
| within a group (button row, icon + label) | 8 |
| between groups · card title → content · stacked cards | 12 |
| between sections · two sections in one card | 16 |
| between large blocks | 24 |
| card padding | 20; 16 for dense list cards |
| icon → label in a 24–28px control | 6 |

- **Exceptions:** `*-0.5` (A1 rule 1); `*-2.5` only as a control's horizontal padding.
- `<Card>`, `<Toolbar>`, `<Field>` and `DialogShell` apply these values; use them before writing `flex gap-…`.
- Any `vh`/`vw` value goes through a zoom-divided utility (§Q13).
- "Top margin looks larger than bottom" with balanced padding: the culprit is a shadow (§LOM); never skew the padding.

**Gates.** `check:tokens` T3 · T4 · `check:uxui` UX-05 (no fixed width over 640px) · `do-khuon.js`.

## 3. Control height

**Everything on one row shares a height, or the row looks broken.** `micro` 20 micro chips · `chip` 24 chips · `sm` 28
small button, segment · `md` 32 default button, input, select · `lg` 40 the primary action. A primitive's `size` picks
height, padding, icon and gap together (header of `ui/Button.tsx`); add what `components/ui/` lacks there. Pass icons
bare (`icon={<Video />}`).

## 4. Radius, shadow, and the border you should not draw

### 4.1 · Radius — nesting

- All steps are even (T4). `nub` and `tick` exist because `rounded-chip` on a 16px box is a circle.
- **Inner = outer − inset** when a shell insets content by less than half its radius: a segment is `control` − 2 =
  `chip`, so **moving `control` requires moving `chip`**. A `<Card>` insets by at least its radius, so its rows are
  proportion, not subtraction.

### 4.2 · Shadow — four roles; the wrong one is visible at once

`flat`: dense and small, repeated under ~40px (timeline clips, the `<Switch>` thumb) · `resting`: a surface at rest
(only `<Card>` among primitives) · `raised`: floating or moving (dialogs, drawers, menus, drag) · `recessed`: sunk (A0.3).

- **Surfaces are lifted; controls are flat.** Buttons, chips, rows, fields, callouts, dividers and bars carry no
  shadow; a `<Callout>` floating over video gets one from the caller.
- Shadows are tints of `#101828`, never black, never spread 0. Inside `overflow-hidden` give the card room, not a
  smaller shadow. Nothing on a sheet claims the sheet's tier (a card in a `raised` dialog is at most `resting`).

### 4.3 · Four places a hairline still earns its keep

`border border-hairline`, 1px, nowhere else; no 2px borders except the selected clip and the focus ring.

1. **Secondary `<Button>` / `<IconButton>`** (built in).
2. **A `<Card>` on another white surface**; on the canvas it needs none.
3. **`<Divider>`** between two blocks sharing one edge.
4. **A lane against its track, and a selected `<ListRow>`:** `brand-tint` beside `sunken` differs in hue only.

Any other border → a fill step or a shadow.

### 4.4 · Lines: four questions, answered once

1. **Pinned bar:** a tone step, else `shadow-resting`; never a line.
2. **Floating shell:** a hairline only on an undimmed surface of its own colour. Dialogs sit on the `bg-ink/30` scrim:
   no border.
3. **Inside a card:** never.
4. **Data table:** one `divide-y divide-hairline` (`CSVImporterModal`). The timeline lane grid is ruled paper.

## 5. Alignment

- Icon and text on one line share one optical centre (`flex items-center`), never a margin nudge.
- Label/value rows are `<StatRow>`: label left, value right.
- Numbers compared down a column are mono and right-aligned; numbers in prose are not.
- Only a single short line is centred.

## §MAU · Colour

Use the utility, never the hex.

| Utility root | Use for |
| --- | --- |
| `canvas` · `surface` · `sunken` | page behind cards · cards, bars, popovers · tracks, lanes, bare hover |
| `hairline` · `pressed` | the §4.3 border and the hover under a `sunken` row · a selected segment (§LOM) |
| `brand` · `brand-hover` | filled buttons, active rail item, ticks, focus ring · hover on a blue fill |
| `brand-tint` · `brand-line` · `brand-ink` | badges, ON chips, selected rows · their border · blue text |
| `on-brand` | text on a `brand` fill (never `text-white`) |
| `ink` · `ink-soft` · `ink-mute` | text · secondary lines · decoration and `:disabled` only, never a label |
| `warn-*` · `ok-*` · `danger-*` | warnings · success (dots and bars, never text) · errors |
| `danger-fill` | a committed destructive button under white text; `danger` itself never is |

- **Focus is global** (`:focus-visible` in `index.css`), keyboard only. Never `focus:outline-none`.
- **`sunken` stays at least ΔL 0.0255 below `canvas`**, or tracks stop reading as recessed; do not deepen the canvas.
- **Brand is never `#2E90FA`** (white on it fails 4.5:1); `check:tokens` flags it.
- **Any brand hex works:** `lib/mauThuongHieu.ts` derives the six brand variables; `on-brand` stays white while white
  reaches 4.0:1, else the better of white or `#101828` (maximum contrast alone turns mid greens dark).

## §Đ · The red-colour rule

Red says exactly two things, or it stops warning anyone: **a destructive action waits for exactly one more click**
(the confirm in `<ConfirmPopover>`, «DỪNG» while work really runs), or **a real error is happening now** (dead-engine
chip, `<Callout tone="error">`).

| Destructive button | When | Look |
|---|---|---|
| rest | nobody intends anything | `secondary` / `ghost`, no red |
| intent | pointer over it | `hover:text-danger` |
| commit | the confirm is open, or this is the confirm | `variant="danger"` or `border-danger-line bg-danger-tint text-danger` |

- **Never `variant="danger"` + `disabled`** (it only dims): `variant={coViec ? 'danger' : 'secondary'}`.
- **Never red in both branches of a ternary**, and never red at rest on a button that only opens a confirm.
- **Nothing to destroy:** hide the button when the row may shift; fall back to `secondary` when positions must stay.

**Gate.** `check:tokens` T9a (`danger` + `disabled`) · T9b (a ternary red at rest in both branches). "Only opens a
confirm" needs review.

## Q6 · States: selected · hover · focus · disabled · success · warning · error

Colour is **never the only signal**: add a dot, an icon, a position or an `aria-*`. One look per state per object:

- **Selected:** segment `LOP_DOAN_CHON` (§LOM) · row `<ListRow selected>` (+ `role="option" aria-selected`) · swatch
  centre dot · chip `blue` + `ring-2 ring-brand` · rail item `bg-brand`.
- **Hover:** secondary/ghost `bg-sunken` · primary `bg-brand-hover` · `interactive` row `bg-hairline`.
- **Focus:** global `:focus-visible`; `Input`/`Select` `border-brand`; `ConfirmPopover` on Cancel.
- **Disabled:** `opacity-50 cursor-not-allowed`, never a colour change; the × of a running dialog is disabled, never hidden.
- **Success · warning:** green `Chip` or `ok` icon, text stays `ink` · `Callout tone="warn"`, amber `Chip` only when
  action is needed.
- **Info** (speed, estimate, «≈ size»): `bg-sunken`, never a warn or danger tint. A coloured fill means "wrong"; slow
  or estimated is not wrong.
- **Error:** `Callout tone="error"` · red `Chip` · `ListRow tone="error"` + icon · `Input invalid` + `Field hint`.
- **Nothing to act on:** a card is dimmed and locked, reason in `title`; a rail tab stays clickable, dimmed with the
  `Ban` glyph, never a coloured dot (it reads as a notification).
- **Selection changes content, never plays an effect:** no timed ring, `data-flash` or fading shadow; only
  `scrollIntoView({block:'nearest'})` and a changed title.
- **A slider never changes colour** (fill `ink-soft`, never brand). It previews its drag locally and writes once on
  release; export, fingerprints and session files never see a drag (Fast Cut channel: `LUAT-GIAO-DIEN-WS.md` §Q9).

**Gates.** `check:tokens` T1 · T9 · `check:uxui` UX-03 · `check:cut:sidebar` · `check:cut:hoprender` E1, E3-bis ·
`check:cut:stage`.

## Q13 · Responsive behaviour

- **One app-wide zoom:** Shift + Plus / Minus sets `--ui-zoom`; `lib/uiScale.ts` alone owns level, persistence and
  ceiling; dialogs never block the keys, a text input keeps them. No workspace adds zoom buttons.
- **CSS `zoom`, never `transform: scale()`:** a transform keeps the old layout, so hit areas, scrollbars and
  `getBoundingClientRect` reads are off by the factor.
- **Every `vh`/`vw` utility divides by the zoom** (`h-app-shell`, `max-h-dialog*`, `max-w-dialog-*`, `max-h-popover`,
  `max-w-hub`); portalled popovers divide their coordinates. Never `max-h-[60vh]` or a hand-typed px height ceiling.
- **Dialogs fit 1024×700** with a pinned footer; width via `max-w-*`, never `w-[Npx]`; two columns scroll independently.
- **Container queries** in drawers and cards (`@container` + `@sm:`), never `sm:`/`lg:`: media queries see the real
  viewport.
- **Measure pixels in real Chrome** at 1024×700 and 1440×900, light and dark (`scripts/chup-man.html`). A jsdom gate
  pins only the mechanism and says so (`BAY-VA-BAT-BIEN.md` §I-bis items 16–17).

**Gates.** `check:uxui` UX-05 · `check:shell` · `check:cut:vuakhung` · `chup-man.html` + `do-khuon.js`.

## B1 · Primitives

**Contract of `components/ui/`:** forward every unconsumed prop and the ref · `className` merges last (via `cn.ts`) ·
no default `type` · strings come in by prop, never `t()` inside · no `font-*`/`tracking-*`/`leading-*`. The header
comment of each file holds its props, usage and reasons: read it before using or changing the primitive.

**Swapping a hand-written control for a primitive is a markup swap only:** handler, `disabled`, `title` and
`aria-label` stay byte-for-byte. If it seems to need a changed handler, hook or user-facing string, stop and report it.

Rules callers break most often:

- No `<Panel>` primitive; do not add one. `Switch` and `ListRow` paint only: wrap them in the caller's own `<button>`.
- A track built in place imports `LOP_DOAN_CHON` / `LOP_DOAN_NGHI`, never a copy.
- **One cause, one message** (`Callout`): never repeat an error on stage, strip and sidebar; never drop an error or its
  action to save text; never promise a render will succeed before the source is read.
- Never wrap a `SettingRow` in a `<button>` (it nests the InfoDot button).
- **Icons:** Lucide first; a drawn icon follows the Lucide template and must differ from its row siblings rasterised
  at 16px (gate `check:retouch:heal:van:app` HV-ICON).

### Q3 · Panel and section structure

- At most three levels: card → section (`SectionLabel`) → row. A fourth level is a card in a card.
- Separate groups by a tone step or spacing, never a hairline inside a card.
- State identity once, in the card header; consequences in one secondary line.
- Rarely used controls go in a closed `Disclosure` whose summary states the value; a group's main control never
  collapses. Growing groups go last.
- Selection lists: one chip at the row end, the full sentence in `title`; only an error gets its own strip.
- **Empty states, one pattern:** one sentence naming the next step + one `primary` button opening the right entry
  point, never a locked dialog; with material present the sentence gives the count. Gate hook `data-*-trong`.
- Never: chips as tabs · several small cards for one topic · permanent explanatory prose (Q7) · an icon-only empty screen.

**Gates.** `check:uxui` UX-01 · UX-02 · UX-03 · UX-04 · UX-06 · `check:cchub` · `check:cut:sidebar` · `check:album` ·
`check:chu`.

### Q5 · Toggles and segmented controls

A switch is `<Switch>` in the caller's button, or a `SettingRow`/`SwitchRow`. Recessed = on (§LOM). Never ON/OFF chips
as toggles or a `hairline` switch track. **Gates.** `check:tokens` T1 · T5 · `check:uxui`.

### Q7 · Tooltips and explanatory text

- The screen shows name · control · value · important state; "what, what range, why" goes in `<InfoDot>`, never in
  hover-only text.
- `title` is never the main tooltip; it carries the full form of truncated text or a technical code. An icon's name
  goes in `aria-label` and `title`.
- Warnings (data loss · overwrite · delete · a missing tool · empty-state guidance) stay visible as a `<Callout>`,
  never in a dot.
- `Disclosure` summaries state values, not explanations. `SettingRow` shows `note` only without `info`.
- **Permanent text is capped per screen** in characters (`TRAN` in `scripts/retouch/check-chu-gon.ts`). Cut text rather
  than raise a cap; a raise records its reason beside the number.

**Gates.** `check:chu` TXT-01 · TXT-02 · TXT-03 · `check:uxui` UX-01 · UX-04 · UX-06.

### §LOM · Selected = pressed in, not raised

- **The selected segment or cell of every track is `bg-pressed` + `shadow-recessed`**, never `bg-surface` +
  `shadow-flat`: a raised segment's downward shadow makes equal padding look uneven, and padding cannot fix a shadow.
- **One exception:** the Config Hub tab bar (`variant="dieuhuong"`, `bg-brand text-on-brand`) answers "where am I";
  on a value picker it breaks §LOM.
- **`<Switch>`:** the track is recessed in both states; only the thumb is raised.

## B2 · Popovers and the colour picker

### Q8 · Colour controls and popovers

- **`ColorPickerPopover` is the only colour picker** (no `<input type="color">`: unthemed, fires on close); swatches
  are `<ColorSwatch>`, one style per row.
- **Its opening button takes a full row:** the picker is as wide as the anchor. `compact` saves text, not width.
- **Flip direction is measured against the clipping box** (`khungCat()`), never `window`. Flip up only when the space
  above is ≥ `POPOVER_MIN_SPACE`; if both sides are short, overflow downward.
- **Other popovers:** `<PopoverAnchor>`, measured once on open (`ui/khungCat.ts`). Widen only through its `rong` prop:
  a `w-[…]` on the content runs the box off the window. The content never draws its own card.
- Over a same-colour surface with no scrim a shell draws a hairline (§4.4); long lists use `max-h-popover`; never
  `backdrop-blur`.

**Gates.** `check:cut:stage` · `check:tokens` T11. Not gated: `type="color"` = 0 (grep in review).

## B3 · Pop-ups, dialogs and notifications

### §H · Dialog shell — one template for every dialog

Every dialog uses `DialogShell` and redraws none of its parts; a redesign removes no function.

- **Header** (title, one-line `subtitle`, one `aside` Chip, close) · **body** on `bg-canvas`, scrolling inside — never
  the whole panel, or the action row leaves the screen at 1024×700 · **footer** on `bg-surface`, no divider: secondary
  left, Cancel + primary right.
- **Width** only `md` · `lg` · `xl` · `tao` · `wide`, never `max-w-[Npx]`.
- **Pop-ups never blur the app:** the `bg-ink/30` scrim only dims; the panel floats on `shadow-raised`.
- **Valves instead of dropping the shell:** `bodyPadding="none"` · `layer="top"` · `closeDisabled` (locks scrim,
  Escape and × while a batch runs).
- **`role="dialog"` + `aria-modal="true"` is a contract:** shortcut layers read it to release their keys; remove it and
  shortcuts fire through the dialog with no gate failing. Non-modal layers carry `role="dialog"` without `aria-modal`.
- **Escape: only the top layer answers** (the shell's `NGAN_XEP` stack; `stopPropagation` cannot help). Popovers over
  a dialog call `useNganXep(open, onEscape)`, never their own listener.
- Group labels in a dialog outside the Q12 family: `<SectionLabel size="xs">`, sentence case.

**Gates.** `check:hop:tieudiem` · `check:kenh` · `check:uxui` UX-14 · `check:tokens` T11.

### Q12 · Create/export dialog family, toasts and confirm popovers

The family: Export photos · Export video · New document · New collage · the two Album dialogs. Its type ladder, spacing
and column breakpoints live in the header of `ui/DialogParts.tsx`; shapes and selected state in `ui/PresetCard.tsx`.

**① Five levels.** Title + one-line purpose → main choice (preset grid) → detailed settings (visible, not under
Advanced) → summary (`DialogShell summary`, always present; an export summary ends with `→ <folder name>`) → Cancel +
primary. The primary is disabled by real validity; never clamp silently. ≥ 3 ordered groups are numbered (`DialogStep`).

**② Type ladder.** Size, weight and colour step down together; a lower level is never larger, bolder or brighter.

**③ Body.** `lg` is flat on `bg-canvas`, `xl` uses two light cards; Advanced is one full-width `Disclosure` below.

**④ Columns.** `@container` on the grid's wrapper, never `md:`. Under 357px per column, three columns become two + one
row, never horizontal scroll.

**⑤ Shared API.** Only `DialogParts` and `PresetCard`; never a second set. One selected state (`LOP_MAU_CHON` /
`LOP_MAU_NGHI`), which never leaves `ui/` (T12). Missing a shape? Add it to `PresetCard`. A remove button is a sibling.

**⑥ Preview and presets.** The preview shows the true ratio and background with computed dimensions and reduced ratio,
never numbers copied from a mock-up. A category rail is a table of contents, not a filter.

**⑦ Height.** At 1024×700 height is scarce: go wider, not taller; if it still does not fit, the body scrolls and no
button is cut off. Text repeating the line above is removed, not moved.

**⑧ Truthful tiles.** Tiles show real thumbnails, never a fake; an empty source is faded, locked and out of the Tab
order. The output folder comes first. A new extension point is used by its caller in the same change.

**⑨ Focus trap.** The shell traps Tab and releases it while a popover is open; never `inert` on the background, where
popovers portal (mechanism in `DialogShell.tsx`).

**⑩ External mock-ups.** Compute data; drop what we have no data for; an app rule beats a mock-up. Counts of controls
and handlers may only rise; every removed `t()` string is explained.

**⑪ Toasts.** `ToastViewport` alone renders `store.toasts` (placement and timing in its header): at most two lines,
text `ink`, icon by tone, the action always kept; full detail belongs in a dialog. No crash report is sent unasked.

**⑫ Confirmations.** `ConfirmPopover` focuses Cancel and cancels on Escape or outside click; `NamePopover` saves on
Enter. Notices are `<Callout tone="neutral" size="sm">`.

**Not dialogs:** `Filmstrip` · `HistoryPanel` · popovers · `AlbumScreen` · `ControlCenter` · `HighlightBar` ·
`WatermarkBar` · the MiniMax Library drawer. Never: a hand-built `fixed inset-0` + `<Card>` · a divider in a footer ·
`window.confirm` · `autoFocus` on a destructive button.

**Gates.** `check:tokens` T11 · T12 · `check:kenh` · `check:uxui` UX-09 · UX-13 · UX-14 · UX-16 · `check:xuat:dung` ·
`check:xuat:huyhop` · `check:cut:hoprender` · `check:gallery` · `check:album` · `verify-retouch`.

## B4 · A button row must declare its yield order

Every horizontal button row says what gives way first when the window narrows, or the overflow silently leaves the
screen. Header order (`Header.tsx`): wordmark truncates, then goes → data label truncates (full text in `title`) →
secondary actions fold into «…» (`HeaderOverflow`) → switcher, primary action and background-work chips never yield.

- **Collapsing is not cutting:** one data item (`MucHeader`) renders as button or menu item, same accessible name.
- **Only `gap` tightens;** never the header height or padding.
- **The switcher is pinned to the header centre** (`absolute left-1/2 -translate-x-1/2`); `flex-1` spacers drift.
- **The threshold is measured** in real Chrome at the worst case: longest label, engine error, both languages.
- **Background-work chips** (`ChipTienTrinhNen.tsx`): a click switches workspace through the guarded path and never
  discards a draft; a new source is one pure mirror + one plug-in point, never a second progress record.
- **Dialog footers hold only what belongs there;** app-level actions are named rows in the Config Hub System tab. Moved
  actions keep `aria-label` and `title`: a move that forces a gate edit broke a contract.

**Gates.** `check:header:hep` · `check:shell:chipnen` · `check:shell:tientrinh`.

## B5 · Outside `components/ui/`

`<Logo size={28} />` is decorative; with a `title` it becomes a labelled image (`src/components/Logo.tsx`).

## §S · When to replace a block with a library

«Không dựng lại» forbids rewriting working code, not replacing a weak block with a proven open-source one. All five
must hold:

1. **Measure before typing:** mechanism · theirs · ours · gap · port?, on the same input in real Chrome or Python;
   read their code from the tarball, never install or run anything unmeasured.
2. **Inventory the contract** (props, API, store fields, gates) and tick each after the swap; a new knob's 0 is the
   old behaviour.
3. **Export = preview:** one renderer, or a shader matching ffmpeg's rounding (PSNR ≥ 50 dB).
4. **Our tokens, not theirs:** chrome and handles read `--color-brand` / `--color-surface` at run time. Behaviour
   changes update the «?» text; new engine knobs reach the Hub through the registry, not as new sliders.
5. **Gates hold:** old gates green (`tachtieng · hlnhac · daorec` above all), new gates with red controls, a looser
   threshold only with a diagnosis; load the library only with a real 2D canvas (`BAY-VA-BAT-BIEN.md` §L-11).

Read the licence file on disk (`BAY-VA-BAT-BIEN.md` §C rule 10); AGPL is a reason to reject. In use: Fabric.js MIT ·
GPUPixel Apache-2.0 · omniclip MIT · designcombo OpenVideo. Keep ours when theirs has no runnable control, changes the
data model, is worse for the goal, or measures worse.
