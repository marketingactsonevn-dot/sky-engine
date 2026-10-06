# Reshape regression corpus

> **Last updated:** 2026-10-06.

Operating manual for the corpus bench: does a change to `retouch/reshape.py` make the engine better or
worse across hundreds of faces? Use it after isolating a fault on the demo photos; it does not replace
the user's visual test. Current accepted baseline: `docs/WS-RETOUCH.md` §4.2.

## 1 · Data

- **FFHQ, 240 images**, 1024×1024 PNG, indices spread evenly over 70 000 (`fetch.plan()`, reproducible).
  Licence CC BY-NC-SA 4.0 (NVIDIA, non-commercial research); each image keeps its Flickr licence.
- **Studio, 54 images**: `images/real/*.JPG` are relative symlinks into `Demo/Ảnh Raw demo/` (copies go stale).
- **Synthetic, 278 images** from `synth.py`: 4 studio parents × 31 recipes, 14 FFHQ parents × the 11
  hardest recipes. They test robustness, not correctness: same skeleton, hairline and skin as the parent,
  wrong lighting on rotated poses, painted occluders.

Images are never committed or redistributed (`.gitignore`); the corpus is internal regression only. Since 2026-10-06
`images/` and `Demo/` live outside the checkout: restore both to their original paths before running the bench or
tier 3 (FFHQ alone can be re-downloaded with `fetch.py`; the studio and synthetic sets need `Demo/`).

## 2 · Splits

`calibration` 40% (free to look at while tuning) · `validation` 35% (after every patch) · `holdout` 25%
(acceptance gate only, never for tuning).

- Deterministic, stratified by `(source × face shape × pose group)` on a `blake2b` id hash; new images
  never move old ones. A synthetic variant takes its parent's split. Holdout has no studio images.
- Enforced in code: `metrics.run()` drops holdout unless `allow_holdout=True`, which only `run.py gate`
  passes; `gate` never writes the baseline.

## 3 · Metrics (metric version 3)

Metrics read the production field (`_grouped_protected_displacement()` + `finalize_displacement()`),
never the retired `displacement() + mc.protect`. Long edge 1024 px (`WORK_LONG`); preview-vs-export up to
1600 px (`PREVIEW_LONG`); sliders at 100; line positions from `contour.estimated_full`.

| # | metric | gate (`metrics.GATES`) |
|---|---|---|
| 1 | hair / background leak (4 exclusive zones) | `hair_leak_pct` 30 · `bg_peak_ipd` 2.0 %IPD · `bg_leak_pct` 55 |
| 2 | visible line error vs `estimated_full`, % face width | `skin_edge_err_p95` 4.0 |
| 3 | left/right symmetry, frontal only (\|yaw\|, \|roll\| < 8°) | `symmetry_resid_pct` 5.0 |
| 4 | iris / teeth after protection | `iris_px` 0.5 · `teeth_px` 0.5 |
| 5 | fold-over: det J ≤ 0 where \|d\| > 0.05 px | `fold_pixels` 0 |
| 6 | preview ↔ export at 478 landmarks | `preview_export_px` 1.0 |
| 7 | amplitude, max \|d\| in %IPD | `amp_ipd_pct_min` 1.0 |

1. Hair wins over face at the temples. `hair_leak_pct` counts only hair outside the slider's envelope
   (`env ≥ 0.05`); hair inside it goes to `owned_hair_motion_pct` (no gate). Zones report both share of
   Σ|d| and peak |d|; only the far background is gated. Basis: `DIEU-TRA-HAIR-LEAK.md`, `metrics.GATES`.
2. Symmetry gates the solver residual: raw field peak divided per side by `anatomy.pose_gain` and
   `anatomy.lever_arm` (`DIEU-TRA-JAW-VSHAPE.md` §4). Post-protection `.max_px` is a diagnostic. Rows with
   n < `SYM_MIN_N` = 5 are skipped with a message.
3. Iris: Eyes shape sliders use RMS after rigid fit; Head Pose must keep the iris shape and make iris
   and teeth follow (≥ `FOLLOW_MIN_PX` = 1e-4); `face_size` and Eyeball Size use a similarity fit.
   Dead slider: max |d| < `DEAD_PX` = 1e-3 px.

Metric versions (`METRIC_CHANGES`): **1** unstamped (before 2026-09-18); **2** Head Pose and
`face_size` iris contracts; **3** near background measured from the subject edge, Eyeball Size iris on the
visible part (diagnostics `bg_peak_oval_ipd`, `iris_lid_px`).

### 3.1 · Named exception `NGOAI_LE_CO_TEN`

A ceiling for one exact `(gate, slider)` pair; it never loosens the shared gate. Only entries:
`iris_px` for `eyeball_size_l` and `eyeball_size_r` at **0.65 px** (everything else stays 0.5). Boss
decision to keep the eyelid still; basis and reopen condition in `docs/WS-RETOUCH.md` §4.2. A new entry
needs a Boss decision plus the measured distribution.

## 4 · Acceptance layers

1. **Design gates** (`metrics.GATES`): targets, not current numbers plus margin; red is a valid result.
   Printed as «VI PHẠM CỔNG THIẾT KẾ» (design-gate violations). `GATE_BY_SOURCE` stays empty unless a
   group brings its measured distribution.
2. **Baseline** (`baseline.py`): catches regressions against the last approved run, even while 1 is red.
3. **Tier 3** of `tests/test_reshape_regression.py`: re-measures validation against the baseline; skips
   with a message when the corpus or a same-version baseline is missing.

## 5 · Baseline rules

Committed: `manifest.json`, `bo104.json` (from `pick104.py`), `fetch-report.json`, `baseline/baseline.json`
and the named snapshot `baseline/baseline-2026-07-29-truoc-tran.json`. Not committed: images, `candidate-*.json`,
`latest.json`, `gate-*.json` and the `*.bak.json` backups `accept` writes.

- `compare` only compares identical conditions (`metric_version`, `recipe_version`, `work_long_edge`,
  `slider_value`, image-id fingerprint). Otherwise it returns `metric_version_mismatch`,
  `condition_mismatch` or `fixture_mismatch`, zero regressions, exit code 2: a missing baseline, not a
  regression. No flag forces it.
- Same set against same set: `aggregate`, `aggregate_validation`, `aggregate_bo104`.
- Noise thresholds are absolute per unit: `pct` 0.5 · `ipd` 0.05 · `px` 0.02 · `frac` 0.01 · `count` 0.
- `accept` refuses without `--accept` and a non-empty `--reason`, without a `metric_version` or integer
  `recipe_version`, or with fewer images than the last accept of the same set (hard lock). It backs up
  the old file and merges named sets into `_sets`.

Accept procedure (never auto-accept):

1. `run.py measure` and/or `measure --bo104` with current code; read every design-gate violation.
2. Negative control `bench/corpus/e4_doi_chung.py [candidate]`: self-compare must give 0 regressions;
   a +50 fault injected into one validation metric must be caught at that exact slider and metric.
   If the injection is missed, do not accept.
3. `run.py accept --accept --reason "…"`, explaining every remaining violation.
4. Full `tests/test_reshape_regression.py`: tier 3 reports 0 regressions.

## 6 · Known gaps

1. **No real yaw ≥ 38° or large roll** (FFHQ is eye-aligned). Rotating the mesh and re-detecting
   saturates near 16°, so those variants are named `fore±NN` and do not count as `yaw45`/`yaw60`.
   `fetch_openverse.py` is blocked by a Cloudflare bot challenge (works with an API key); never bypass it.
2. **Real-photo occluders** (glasses, hats, hands, products, earrings, makeup) have no detector: `tags.py`
   writes `unknown` and those cells are synthetic-only. Studio photos are one studio; synthetic variants
   inherit 18 parent faces.
3. **`face_shape` and other percentile tags are corpus-relative strata**, not diagnoses, and are noise on
   a handful of images (`tags._face_shape`).
4. **Near background must move** to fill the gap when the jaw pulls in. Commercial-grade reveal needs
   foreground compositing or inpainting, never a looser gate or different zones.
5. **Never tune on holdout.** Equalising left/right peaks after protection was rejected: it needed up to
   6.9× gain and raised hair/background risk.

## 7 · Commands

```bash
cd "…/engine"; V=.venv/bin/python
$V bench/corpus/fetch.py --n 240        # download FFHQ subset
$V bench/corpus/run.py build            # scan → measure → tag → split
$V bench/corpus/run.py synth            # synthetic variants; then build again
$V bench/corpus/run.py relabel          # re-tag from stored measurements
$V bench/corpus/run.py coverage         # coverage and empty cells
$V bench/corpus/run.py measure [--bo104]  # candidate + compare; bo104 = 54 studio + 50 spread
$V bench/corpus/run.py compare          # compare without re-measuring
$V bench/corpus/run.py montage          # 7 montages → bench/montage/
$V bench/corpus/e4_doi_chung.py         # negative control on latest.json
$V bench/corpus/run.py accept --accept --reason "…"
$V bench/corpus/run.py gate             # holdout only; never writes the baseline
$V tests/test_reshape_regression.py     # tiers 1–3 (--fast skips tier 3)
```

Filters: `--split` · `--source` · `--slider` · `--group` · `--limit` · `--recipe-version N`.

## 8 · Debt ledger lives in the test

Tier 2 of `tests/test_reshape_regression.py` keeps `DEAD_SLIDERS`, `DEAD_ON_SOME` and `LEDGER_FOLD`
(all empty). Teeth are a hard gate (≤ 1e-4 px). Every slider keeps ≥ 1% IPD (`MIN_LIVE_AMP_IPD_PCT`),
except `POSE_LAW` (`symmetrize`, `eye_symmetry`), scored after dividing by the pose factor. A suite red
from day one stops being read.
