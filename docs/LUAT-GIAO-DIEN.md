# Studio console UI

## A0 · Shared scale — pick a named step, never a raw value

The KV Archive console defines the Daylight Paper and Midnight Darkroom direction. SKY uses its own ocean/sky accent, Be Vietnam Pro for reading and JetBrains Mono for commands, routes and measured values. The shell, overlays and three workspaces use [one palette](../app/src/styles/studio.css).

Use named tokens from `app/src/index.css` and controls from `app/src/components/ui/`. The same scales apply in each workspace. `check:tokens` verifies the allowed typography, spacing, colour and elevation classes.

### A0.1 · Adding a token: four places in one change

Change the CSS token, its Tailwind exposure, the consuming primitive and the associated token rule together.

### A0.2 · `bg-pressed` and `shadow-recessed`

Use pressed background and recessed shadow for an active, inset control.

### A0.3 · `shadow-recessed` is not a fourth elevation tier

Reserve recessed treatment for pressed or inset surfaces.

## A1 · Four rules that go with A0

Use one scale per role. Keep CAPS and mixed-case typography legible in both languages. Put reusable control styles in the primitive.

## 1. Type

### 1.1 · Shape of the scale

Use the documented utility for each role. Keep titles, body, captions and mono values visually distinct.

### 1.2 · Screen hierarchy — one role, one token

One typography role per string. Secondary metadata steps down in size and contrast.

### 1.3 · The `-lc` pair — chosen from the string at run time

Select the mixed-case token from the rendered string. Keep Tailwind class names literal for the CSS scan.

### 1.4 · `tracking-caps` — the only modifier a token accepts

Use `capsTracking.ts` for caps spacing so translations can change case.

### 1.5 · Capitals and labels

Use sentence case for everyday controls. Keep source codes, shortcuts and wordmarks recognisable.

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

## 4. Corners, rules and floating layers

### 4.1 · Radius — nesting

Controls, panels and dialogs use 2 px corners. Tiny handles use 1 px. Preserve circular geometry for colour wheels, brush cursors and measurement points.

### 4.2 · Shadow — four roles; the wrong one is visible at once

Use the existing surface, overlay, focus or recessed treatment for its intended role.

### 4.3 · Four places a hairline still earns its keep

Use hairlines only where they separate meaningful rows, panes or controls.

### 4.4 · Lines: four questions, answered once

Prefer spacing or surface contrast. Grid and timeline separators must remain readable at each supported zoom.

## 5. Alignment

- Icon and text on one line share one optical centre (`flex items-center`), never a margin nudge.
- Label/value rows are `<StatRow>`: label left, value right.
- Numbers compared down a column are mono and right-aligned; numbers in prose are not.
- Only a single short line is centred.

## §MAU · Colour

Use semantic theme colours. Image-derived colours, channel traces and swatches are data, so retain the source colour. Check light and dark themes when changing contrast.

## §Đ · The red-colour rule

Use danger tokens for destructive actions or actual errors. Keep active selection in the brand colour and distinguish warnings from errors.

## Q6 · States: selected · hover · focus · disabled · success · warning · error

Keep hover, focus, selected, disabled and error states distinct. Preserve visible keyboard focus and accessible names for icon buttons.

## Q13 · Responsive behaviour

Use actual container or viewport width. Test the affected header or dialog at the supported narrow size and current UI zoom. Keep the primary action visible.

## B1 · Primitives

Use `components/ui/` as the shared control API. Consume primitives from the workspace without copying their state, keyboard behaviour or classes.

### Q3 · Panel and section structure

Group related fields under one section heading. Keep optional details in a disclosure.

### Q5 · Toggles and segmented controls

A switch represents an independent boolean. Use the segmented control for mutually exclusive values.

### Q7 · Tooltips and explanatory text

Give icon-only buttons an accessible name. Tooltips explain a non-obvious action or disabled reason.

### §LOM · Selected = pressed in, not raised

Use the shared inset selected appearance. Keep focus visible on top.

## B2 · Popovers and the colour picker

### Q8 · Colour controls and popovers

A pointer-anchored menu uses a portal and the active UI zoom. Clamp to the viewport, return focus on close and guard against closing the parent on the same click.

## B3 · Pop-ups, dialogs and notifications

### §H · Dialog shell — one template for every dialog

Use `DialogShell` for create/export dialogs. The header identifies the task, the body scrolls, the footer keeps Cancel and the primary action visible.

### Q12 · Create/export dialog family, toasts and confirm popovers

① Order the title, preset, visible detail fields, summary and actions. Disable invalid output. ② Step type size, weight and contrast down by level. ③ Use a flat body for `lg` and two light cards for `xl`. ④ Use container width for columns and wrap below 357 px per column.

⑤ Use `DialogParts` and `PresetCard` for shared controls and selected styles. ⑥ Render actual dimensions, ratio and background. ⑦ At 1024×700 the body scrolls and the footer stays reachable. ⑧ Show real thumbnails and the output destination. Empty sources are disabled.

⑨ Trap focus and release it for portaled popovers. ⑩ Show data the app can compute. ⑪ Use `ToastViewport` above the backdrop and preserve the action. ⑫ Confirm popovers start on Cancel and dismiss on Escape or outside click. Name popovers save on Enter.

## B4 · A button row must declare its yield order

Choose which button labels collapse first. Keep the workspace switcher and primary action available. Verify in both languages at narrow width.

## B5 · Outside `components/ui/`

Place workspace-specific behaviour in its workspace. Shared UI primitives take props and have no dependency on a workspace store.

## §S · When to replace a block with a library

Use a library when it replaces a measured maintenance or correctness problem. Keep the same keyboard, accessibility and appearance contracts.
