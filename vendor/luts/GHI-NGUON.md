# Source record — LUT library (index)

Each `.cube` pack keeps its own `GHI-NGUON.md` one level down (`vendor/luts/<pack>/`). This index does not
replace them; it answers in one read how many LUTs there are, which packs may ship, and what a public
release needs first. `check:ghinguon` guards this index, the pack notes and their Git tracking.

## Index

| pack | `.cube` count | origin | licence | public release | details |
|---|---|---|---|---|---|
| `film-luts` | 296 | Pat David → G'MIC (`gmic.eu/color_presets`) → packaged by YahiaAngelo/Film-Luts | **CC BY-SA 4.0** (for the DATA; the pack's `LICENSE` is MIT and covers only the packaging) | **ALLOWED**, with attribution and the licence link | `film-luts/GHI-NGUON.md` |
| `melanin` | 8 | Gabrielle Blackwood, from her own site `gabrielleblackwood.com` | NO licence text; the author says free, asks for a tag @emeraldpicturesco | **Internal use only**; outside use needs written permission | `melanin/GHI-NGUON.md` |
| `seoul` | 7 | SparkleStock, official FREE version via photoshoptutorials.ws | **"Personal Use"** (only the $12 Pro version has Commercial Use) | **Internal use only**; NO redistribution, NEVER in a public installer | `seoul/GHI-NGUON.md` |
| `sky-cuoi` | 8 | Baked by SKY through the Retouch colour pipeline (`app/scripts/gen_look_cuoi.py`); style reference Concat AGPL-3.0, style only, no code copied | SKY Engine's own work | **ALLOWED** | `sky-cuoi/GHI-NGUON.md` |
| **TOTAL** | **319** | | | | |

Counts are counted on disk (`find vendor/luts/<pack> -iname '*.cube' | wc -l`); `check:ghinguon` recounts
them on every run.

## If the app is released publicly

The app is an **internal, non-commercial build** (Boss order), and every pack is valid under that condition.
Before it changes:

- **`seoul`: BLOCKED.** Remove the 7 files from the package, or buy the $12 Pro version
  (`sparklestock.com/downloads/seoul/`) and replace them.
- **`melanin`: BLOCKED.** Ask Gabrielle Blackwood for written permission.
- **`film-luts`: ALLOWED, with conditions:** credit line with the licence link, `LICENSE` + `GHI-NGUON.md`
  shipped with the LUTs, film names shown as "… Style" without brand logos. Exact wording:
  `film-luts/GHI-NGUON.md` §"Usage conclusion".
- **`sky-cuoi`: ALLOWED.** Not in Git: rebuild byte for byte with `gen_look_cuoi.py` before packaging.
- **GPUPixel (Apache-2.0, not a `.cube`):** installers carry a derivative of its `res/lookup_*.png`, baked
  into `app/src/cut/engine/trangDaLut.ts` ⇒ the app credits must include `../gpupixel/LICENSE`. See
  `../gpupixel/GHI-NGUON.md`.

Licences do not block choosing a library or model (non-commercial app: quality decides), but they must be
recorded correctly by reading the file on disk (`docs/BAY-VA-BAT-BIEN.md` §C-10).

## What is in Git and what is not

Only the `GHI-NGUON.md` notes are tracked; the `.cube` files are not. `.gitignore` §vendor ignores
`vendor/*` and re-includes `GHI-NGUON.md` at two levels (`!vendor/*/GHI-NGUON.md` and
`!vendor/*/*/GHI-NGUON.md`). **Do not loosen these lines:** opened too narrowly, a fresh clone loses the pack
notes (this happened once); opened too widely, the `.cube` library enters Git history for good.
`check:ghinguon` G-2 guards the first direction; nothing guards the second, so check before `git add`.
