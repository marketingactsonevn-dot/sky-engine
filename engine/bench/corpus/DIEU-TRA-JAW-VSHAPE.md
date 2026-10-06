# Investigation: jaw / v_shape left-right asymmetry on studio photos

> **Last updated:** 2026-09-27.

Measurement dossier. Data: corpus run `candidate-20260802-125900-full.json` (2026-08-02, not committed),
work size 1024 px, default `EngineTuning()`, metric version 1. No engine change, no threshold change.
Cited by `metrics.py` (§4, §6) and `engine/tests/test_gate_by_source.py`.

## Conclusion

**Not a solver fault.** The old gate (`symmetry_diff_pct` on the post-protection `.max_px`, median over
frontal images, studio override 25.0) read **38.0 %** (jaw) and **36.3 %** (v_shape) on 11 frontal studio
photos. After dividing each side by its declared pose gain (`anatomy.pose_gain`), the raw MLS field
differs by only **0.65 %** and **2.39 %** (median). The rest comes from two intended behaviours:

1. pose amplitude compensation, about 10–13 % at yaw 5–8° (`anatomy._side_gain`);
2. protection and occluder masks (`_protect_weights` × `_occlusion_keep`) cutting the side covered by
   hair, props or hands, which all 11 studio photos have on the lower face.

The gate now scores the solver residual instead (§7).

## 2 · Signals before peeling

- Values spread evenly (jaw 29.7–45.2 %); no outlier drives the median.
- The stronger side follows the sign of yaw: r = 0.966 (jaw), 0.801 (v_shape); cheekbone and temple
  show no such link.
- Studio "frontal" photos sit near the 8° filter edge (|yaw| median 6.09° vs 3.76° for FFHQ).
- Yaw alone does not explain it: `train_26` at yaw +1.73° still reads 29.7 / 49.5 %, and FFHQ photos at
  the same yaw range from clean (3.8 %) to studio-like (37.1 %, 45.5 %).

## 3 · Layer peel

Peeling `_grouped_protected_displacement` into raw field × fade, × keep, × occlusion, then
`finalize_displacement`:

- Not a one-pixel outlier: p99.9 tracks the max, and hundreds of pixels exceed 80 % of the peak.
- The raw field differs 10–14 %, exactly the declared pose gain (weak side 0.856–0.861, strong side 1.0).
- The jump to 45 % happens at the mask layer, a different layer per photo: `train_27` keep cuts the left
  side to 0.60 while the right keeps 0.95; `train_16` occlusion cuts the left side to 0.49. Clean FFHQ:
  both sides about 0.92, result 3.8 %.

## 4 · Full run: 11 studio photos and 6 FFHQ controls

`dehag` = raw-field asymmetry after dividing each side by its pose gain (the true solver residual).
`final` = the old gate value. Medians, %:

| population | jaw raw | jaw dehag | jaw final | v_shape raw | v_shape dehag | v_shape final |
|---|---:|---:|---:|---:|---:|---:|
| studio (n = 11) | 12.6 | **0.65** | 38.0 | 12.4 | **2.39** | 36.3 |
| FFHQ (n = 6) | 10.3 | **0.47** | 5.8 | 7.8 | **1.93** | 7.7 |

Deciding numbers:

- **Solver residual is 0.47–2.39 % in both populations**, and the populations overlap. One shared
  threshold is justified, and `symmetry_resid_pct` = 5.0 is about 2× the worst median, so a 5 % MLS
  regression stands out.
- **The added asymmetry (final − raw) correlates with the left/right mask cut difference** (`att` L/R):
  r = 0.98 (jaw), 0.92 (v_shape).
- `train_26` isolates the mask: yaw 1.73° switches pose compensation off (raw 0.6 %), yet final is 29.7 %
  (att 0.64 / 0.90).
- `train_27` v_shape shows the reverse: both sides cut hard (0.63 / 0.52), final only 6.2 %. The old number
  measured each photo's occluder geometry, not solver quality.
- Not studio-specific: FFHQ photos with hair over one jaw side read 37.1 % and 45.5 %; clean FFHQ jaws
  read 0.1–6.4 %.

## 5 · Visual check

Overlays of the worst cases show the cut regions lie exactly on the hair curtain, flowers or raised arm;
the estimated silhouette and the landmark oval both track the face. `to_canonical` uses one similarity
transform per face, so per-half IPD or scale is not a cause. Jaw and v_shape suffer more than temple and
cheekbone because studio styling puts one-sided occluders on the lower face, while temple hair is
usually symmetric.

## 6 · Verdict

- **(a) Solver fault: no.** Residual after declared pose compensation is 0.65 / 2.39 % (median).
- **(b) Misleading measurement: yes**, at the semantic level. The field after keep × occlusion is
  supposed to differ when an occluder covers one side, and the declared pose compensation (floor 0.80
  reached near |yaw| 8.2°) was counted as solver error too. The post-protection `.max_px` and `.sum_px`
  measure each photo's occluder geometry, and `.sum_px` also carries the natural arc-length asymmetry, so
  both stay per-image diagnostics, never gates.
- **(c) Real population: half.** Studio photos really are asymmetric on the lower face; the cut regions
  match the real occluders.

## 7 · Outcome (applied in `metrics.py`, bench only)

1. **Gate on the raw residual.** `measure_slider` stores `raw_peak_of` divided by `pose_hag` (and later
   `lever_arm`) as `resid_max_px`; `measure_image` writes `<pair>.resid`; `verdict` scores it against
   `symmetry_resid_pct` = 5.0.
2. `pose_hag` is stored per slider, so the declared compensation stays readable.
3. `.max_px` / `.sum_px` stay in `symmetry_diff_pct` as diagnostics with `att` per side. The studio override
   25.0 was retired with the old metric, not loosened.

Re-measured on 104 images: studio jaw 38.01 → 0.65, v_shape 36.30 → 2.39, temple 19.96 → 0.18, cheekbone
19.95 → 0.68; FFHQ temple 11.98 → 0.37. `compare` against the baseline: 0 regressions.

The new metric then exposed seven red rows. Their status:

- `brow_tilt`, `eye_tilt` (declare `pose_adjustment="none"`; stronger side follows the yaw sign,
  r = −1.00 for `brow_tilt`): resolved in the metric by also dividing by `anatomy.lever_arm`, because
  rotate-mode sliders declare degrees and a shorter far-side lever must travel less in pixels.
- Synthetic `eye_tilt` 5.007 came from one frontal image: handled by `SYM_MIN_N` = 5.
- **Open question:** `eye_size` 5.50 and `eye_height` 5.04 (studio only, one person, weak yaw link
  +0.45 / +0.39) suggest feature sliders may have a higher natural floor than outline sliders. A separate
  threshold needs the residual distribution on at least 30 people; until measured, no looser threshold.
  Current gate results: `docs/WS-RETOUCH.md` §4.2.

## 8 · Reproduce

`engine/.venv/bin/python`, work size 1024, default `EngineTuning()`, contexts from `metrics.build_ctx`.
Build `p = normalize_params(ReshapeParams(jaw_l=100))`, call `reshape._group_grid_fields`, then apply
`_fade_field`, `_protect_weights(..., disp_ipd=amp, box=box)` and `_occlusion_keep(...)` step by step,
comparing each peak with `metrics.field_of` (they matched to 0.001 px). Pose gain:
`anatomy.pose_gain(face, "jaw_l", anatomy.canonical(face))` returns `(reach, hag)`.
