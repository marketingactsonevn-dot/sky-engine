# Source record — GPUPixel

External copy, **not in the repo** (`.gitignore` §vendor); only this note is tracked.

## Source

| Item | Value |
|---|---|
| Repo | `github.com/pixpark/gpupixel` |
| Commit | `5415b73` · 29/08/2026 |
| **Licence** | **Apache License 2.0** (`vendor/gpupixel/LICENSE`) |

An old commit message called this licence "MIT". That was wrong; the LICENSE file is Apache-2.0
(`docs/BAY-VA-BAT-BIEN.md` §C-10: read the file on disk before declaring a licence).

## What we use

**Formulas (read their code and rewrote it; no C++ copied):**

- `src/filter/beauty_face_unit_filter.cc`, skin smoothing: box blur R = 12·k, `kMin = 1/(1+500·d²)`,
  `maskedmerge` blend. Ported to our GLSL in `app/src/cut/components/xemThuMau.ts` and to the ffmpeg chain
  `avgblur` + `difference` + `lut` + `maskedmerge` in `app/src/cut/engine/ffmpegArgs.ts`.
- The `whiten` branch (skin whitening).
- Lipstick/blush (`src/filter/*lipstick*`, `*blusher*`): only the "low-frequency multiply" idea; the masks
  are ours (`engine/retouch/makeup.py`).

**Resources (THEIR images; this is where Apache-2.0 really binds):**

- `res/lookup_gray.png` (256×1), `res/lookup_origin.png` (64×64), `res/lookup_skin.png` (64×64),
  `res/lookup_light.png` (512×512).
- `nuong-trang-da.py` (**our** script, next to this note) bakes those four images into a 33³ grid →
  `trang_f33.npy` / `trang_luoi33.json` → embedded as a 25³ LUT in `app/src/cut/engine/trangDaLut.ts`.

⇒ **SKY Engine installers carry a derivative work of GPUPixel's Apache-2.0 resources.** Apache-2.0 §4
requires keeping the attribution and stating what changed; this note does that. For any public release, add
their `LICENSE` text to the app's credits.

## What we changed

- No C++/OpenGL code copied. The formulas are rewritten in our GLSL and as ffmpeg filters, so **preview and
  export give the same result**.
- The whitening LUT is baked at 33³, then reduced to 25³, capped by `TRAN_TRANG_DA = 0.5`.
- Skin/lip/cheek masks are ours (teeth and eye whites stay 0).
