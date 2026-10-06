# Reshape topology guard vs resolution invariance

> **Last updated:** 2026-10-06.

Investigation dossier from July 2026. **Status: resolved.** The topology guard once picked a different
shrink factor at preview size and at export size, so the exported face differed from the approved
preview. Current guard: `test_bop_mat_bat_bien_do_phan_giai` in `engine/tests/test_bat_bien_du_an.py`
(runs in `npm run check:engine:nhanh`). It warps at 1600 and 3200 px and requires the remaining difference
to stay below 25 % of the effect, after subtracting resample noise.

## 1 · The fault

`reshape.topology_guard` shrinks the warp so the map stays invertible (no skin folds). It checked the
Jacobian at the render size. With `jaw_l = jaw_r = −55` and `v_shape_l = v_shape_r = −45` on
`BCPP_09072026_L1_12.JPG`, the clamp was 0.85 at 1600 px, and at 3200 px it was 0.00 with `blocked=True`:
the export did not reshape at all. Single sliders were invariant (clamp 1.00 at both sizes). Only
contour sliders combined strongly enough to need a clamp triggered it. The anti-fold fix itself caused
this regression.

## 2 · Why the two requirements collide

| # | requirement | consequence |
|---|---|---|
| A | never deliver a folded field | check the Jacobian at the render size |
| B | resolution invariance | the shrink factor λ must not depend on size |

`protect.jacobian_det` uses `np.gradient` on the pixel grid. A larger image samples the field more
densely and sees negative cells that a smaller one smooths away.

## 3 · Resolution

- **Fold counter.** `quad_flips()` used the shoelace formula on absolute `float32` coordinates: the
  difference of two products near 10^7 to measure an area near 1, which produced false flips at 3200 px.
  It now uses edge vectors relative to a shared vertex and checks the sign of both triangles in each cell.
- **Guard.** When the fixed grid loses its Jacobian margin, the MLS displacement is treated as a
  stationary velocity field and integrated by scaling and squaring into an invertible map. The decision is
  made on a fixed 900 px grid (`GUARD_PX`) and re-checked at the real size.
- **Result at the time.** 1600 ↔ 3200 px normalised map difference: mean 1.54e-05 IPD, max 0.00350 IPD;
  clamp difference 0.00111. Stress `jaw + v_shape = −100`: 80 folds / 105 quad flips → 0 / 0, keeping
  99.66 % of the amplitude. The extreme combination matrix keeps at least about 98 % of the requested
  amplitude.
- **Metadata.** The guard reports `topology_method=stationary_velocity_flow`, `topology_velocity_scale`,
  requested and effective amplitude, folds and flips before and after, `blocked` and `clamp_reason`.

The scalloped jaw line seen afterwards was a separate fault: one MLS interpolating overlapping targets
from every feature group. It was fixed by solving groups separately, summing the fields, remapping once,
running the topology guard on the summed field, and using continuous curve handles (landmarks as
semantic knots, arc-length-weighted line handles, Face/Chin positions from `contour.estimated_full`).
Current contracts live in the reshape code and in `test_reshape_region_solvers.py`,
`test_reshape_fold.py` and `test_reshape_all.py`.

## 4 · Already measured; do not repeat

- The displacement field was almost invariant (1600 vs 3200 px, IPD units: mean 0.00004, max 0.01347).
  The protection mask differed by up to 0.30668, the stronger suspect at the time.
- Failed: bisecting λ at the real size (λ 0.90 vs 0.65); a fixed λ ladder with a real-size check;
  λ on a canonical grid plus `GUARD_MARGIN` with the real size only blocking (large sizes were blocked).
- Worse: running the guard twice (before and after protection) broke 4 of 16 cases; using a "local"
  amplitude instead of the global maximum in `protect.weights(disp_ipd=…)` changed nothing (the band
  amplitude equals the global maximum, 0.1765 IPD).

## 5 · Rules that came out of this

- Reshape fixes follow `docs/BAY-RETOUCH.md` §A-8: no amplitude cut, no blur, no looser threshold, and
  every automatic clamp is reported with its reason. Change one variable at a time. Never trade one
  acceptance for another silently: stop and report.
- Test the whole parameter space. A 16-case check (`sorted(...)[:2]`) reported clean while the full
  340-case audit had 128 crashes.
- Geometry suites and invariance checks see different faults; keep both.
- The engine does not hot-reload Python; restart it after editing `.py`.

## 6 · Limits that remain (owned elsewhere)

- A single-raster local warp cannot slim the face strongly and keep every pixel outside the jaw still:
  `engine/bench/corpus/README.md` §6.
- Never tune on holdout; equalising left/right peaks after protection was rejected:
  `engine/bench/corpus/README.md` §6.

## 7 · Reproduce

```bash
cd "$REPO" && engine/.venv/bin/python -m pytest engine/tests/test_bat_bien_du_an.py -q -k bat_bien_do_phan_giai
cd "$REPO/engine" && .venv/bin/python tests/test_reshape_all.py
```

`REPO` is the repository root (environment block in `docs/PHAT-HANH.md` §0). Demo photos:
`Demo/Ảnh Raw demo/*.JPG` (outside the checkout since 2026-10-06; restore `Demo/` to the repo root first).
