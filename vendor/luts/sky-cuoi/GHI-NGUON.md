# Source record — Wedding & Portrait (`sky-cuoi`, baked by SKY)

- **Author:** SKY Engine; nothing downloaded. The eight `.cube` files are **baked through the Retouch colour
  pipeline** (`engine/retouch/color.py` · `color.apply`, the function `/preview` and `/export` call) by
  `app/scripts/gen_look_cuoi.py` (HM-FC-03 + HM-RT-27, Boss order 2026-09-24: 8 looks, one set shared by
  both workspaces).
- **Style reference:** Concat (AGPL-3.0) look packages (`Concat/src/crates/concat-effects/packages/`, names
  in the table). **Style and parameter magnitudes only; no code copied, no WGSL formula ported.** Each look
  is rebuilt with SKY's sliders (Color · Curves · HSL · Color Grading) and tuned on skin-tone measurements.
  Spatial effects (skin softening, halation, grain, vignette) are dropped: a `.cube` cannot hold them.
- **Files:** 8 `.cube`, all `LUT_3D_SIZE 33`, ~948 KB each.
- **Licence:** SKY Engine's own work, no third-party code or data; may be released publicly. "AGPL-3.0"
  above records the style source only.

## The eight looks

| file | name set by Boss (UI) | style reference (Concat) | sha256 (first 16) |
|---|---|---|---|
| `Clean Korean.cube` | «Trong trẻo Hàn» | concat.clean · concat.fair | `9c5e6f6b225a744b` |
| `Warm Vintage.cube` | «Ấm vintage» | concat.vintage | `c071b60cf578f0c1` |
| `Portrait Film.cube` | «Phim» | concat.film | `9e63924a863fa8c8` |
| `Ivory Milk.cube` | «Ngà sữa» | concat.ivory · concat.milk | `fbe38287eae3daef` |
| `Peach Blush.cube` | «Hồng đào» | concat.peach · concat.rosy | `db3846857edcd5cc` |
| `Golden Hour.cube` | «Nắng vàng» | concat.golden-hour | `32e702f7e5bfb28b` |
| `Cool Mint.cube` | «Xanh mát» | concat.fresh · concat.cool | `5522ec954b59863d` |
| `Soft Mono.cube` | «Đen trắng mềm» | concat.silver · concat.black-white | `603930e173aa7e4c` |

Each recipe (Retouch preset JSON) is in the script's `LOOKS` table and in the `# Công thức:` line at the top
of each `.cube`. Entering it on the Retouch sliders gives the same image, up to 33³ interpolation.

## Rebuild

The `.cube` files are git-ignored (see `../GHI-NGUON.md`); the `LOOKS` table in Git is the source of truth
and rebuilds them **byte for byte**:

    engine/.venv/bin/python -u app/scripts/gen_look_cuoi.py

If `vendor/luts` exists without these files, `npm run check:ghinguon` (G-4) goes red and prints that
command. `npm run check:lut:cuoi` (block D) compares the files on disk with a fresh bake.

## Fidelity (`check:lut:cuoi`)

- **Threshold:** worst-channel PSNR ≥ 50 dB between the `.cube` lookup and a direct `color.apply`. Measured
  55.4–64.8 dB (Retouch `grading.apply_cube`) and 53.2–66.7 dB (Fast Cut `lut3d`) ⇒ 33³ is enough; 65³ would
  add 53 MB to the installer.
- **Blocked trap:** the HSL **Luminance** slider cannot be baked faithfully near the grey axis (40.0–44.1 dB
  at 33³, 48.2 dB even at 65³). `dung_params()` rejects it; looks brighten skin with `curve.para_lights`.
- All 8 looks keep the grey axis monotonic; white 255 maps to 236.1 (Warm Vintage, deliberate matte) … 253.0,
  so no look clips a white dress.

## Still pending

- **Not run:** Boss's visual review of the 8 looks on outdoor and party-lighting clips (the test library has
  only studio/beauty material). Tracked in `docs/USER-CAN-KIEM-TRA-BANG-TAY.md`.
