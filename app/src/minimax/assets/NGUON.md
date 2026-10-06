# Source of `minimax-logo-goc.png`

MiniMax logo supplied by Boss, used as the identity icon of the MINIMAX::ENGINE workspace.

| | |
|---|---|
| size | 640 × 640 px, PNG with alpha, **transparent background** |
| shape | thick white rounded strokes: a nine-bar square wave that reads as an **M** |
| sha256 | `2cd40985a2ab1390556651e8d389aedbcc5b6fb7054312018461056ccde02699` |

## Deliberately not imported anywhere

This is an **archived original**, not a runtime asset. The app draws `../components/MiniMaxMark.tsx`,
the same shape as a **vector path**, so that it:

- follows the theme (`currentColor`); a white PNG would vanish on a light background;
- stays sharp at 14 px in the switcher and at every other size, without @2x/@3x;
- costs no request in the desktop shell.

Keep this file so the shape can be re-measured: every geometry number in `MiniMaxMark.tsx` comes from
this image, and the pixel comparison (IoU) is only repeatable while the original sits here. The
measuring code is described at the top of `MiniMaxMark.tsx`.
