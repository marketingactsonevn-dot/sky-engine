# Occlusion-aware face reshape — survey, arbitration, proposed architecture

Survey of 2026-07-31. It explains the constants behind the held-object protection in face
reshape. **What shipped is defined by the code** (`retouch/reshape.py`, `retouch/protect.py`,
`retouch/segment.py`) and `docs/BAY-RETOUCH.md`; do not infer shipped behaviour from the
proposals in §2–§3 and §6.

The measurement scripts (`arb1` … `arb8`) lived in a session scratch area, were never
committed and are gone. The numbers below are their only record. Unless marked "estimate" or
"vendor figure", every number was measured. All fold and seam numbers were measured at a
1400 px working size only (not at 45 MP), at the reshape limits in force at the time.

**Boss decisions (2026-07-31).** Current wording lives in `docs/BAY-RETOUCH.md` §G.
1. Phase 1 approved: fix the contour cache, expose the `others` plane, unlock the occluder
   detector's domain. Its "no new model" clause no longer applies (§G).
2. Worst case: clamp the slider automatically and report the reason in the UI (`clamp_reason`).
3. Protect Brush strokes are stored per photo, not per preset.
4. Acceptance: half limit must be absolutely clean (held object 0.00 px); the full limit may
   clamp and report.
5. Glasses: accept that the detector also catches glasses (§5.6).

**Shipped, checked in code (2026-09-27).** Phase 1 cache fix (`Session.reshape_caches` in
`pipeline.py`); `SkinField.others`; the HARD held-object layer in `protect.py`
(`OCCL_HARD_T = 0.50`, measured on the full frame, not limited to the face oval); the
closed-loop band width in `reshape.py` (`OCCL_FEATHER_START = 3.0`, `OCCL_FEATHER_GROW = 1.35`,
`OCCL_FEATHER_ITERS = 4`, `OCCL_FEATHER_MIN = 0.06`). The proposed `retouch/occlusion.py`,
`ReshapeParams.occlusion_*` fields and `occl_*` tuning knobs do not exist under those names.

---

## 0 · Summary

**Fit with the engine.** Three of the four parts of the requested architecture already existed:

| Requested | Existing |
|---|---|
| Displacement applied only to valid face skin | `reshape._grouped_protected_displacement`: multiplies each group's field by `keep = _protect_weights(...)`, sums, samples the image once |
| Three-tier protect mask (hard / soft / soft transition) | `protect.py`: HARD (iris, teeth) · SOFT with floors (`HAIR_FLOOR = 0.08`, `NECK_FLOOR = 0.12`, `EAR_FLOOR = 0.15`) · CONFIDENCE (occluder branch) · `feathers()` with `FOLD_SAFETY = 2.2` |
| Estimated hidden face contour | `contour.py` `ContourSet.estimated_full`: per-vertex `visible` + `confidence`, `_bridge_gaps`, `RATIO_FILL_LO/HI = 0.97/1.04` |

The gap: no layer for **held objects and hands**, and the existing occluder layer only ran
inside the face oval. (Estimate, not a measurement: the existing infrastructure covered about
70% of the problem.)

**The bug is real.** Displacement at the held object's edge, real `reshape.warp` path, at the
full limit:

| Photo | Object | Shift at object edge | At 45 MP |
|---|---|---|---|
| demo_train_7 | bottle + brush at chin | 21.87 px = 0.0753 IPD | ≈ 128 px |
| demo_train_3 | lemon slice over jaw | 8.14 px = 0.0367 IPD | ≈ 48 px |
| demo_train_42 | lipstick touching chin | 4.96 px = 0.0286 IPD | ≈ 43 px |

At half limit: 0.0459 / 0.0263 / 0.0212 IPD. The deciding variable is distance to the face
edge: objects more than ~0.45 IPD away barely move. Background moved exactly 0.000 on every
photo; the background fence needs no change.

**Existing signals are enough** (43 hand-drawn regions on 8 photos, `selfie_multiclass`; full
table in §1.6): `1 − face_skin` ≈ 0.98 on objects and hands, at 0 ms extra; `others` catches
11/15 objects with 0/28 false alarms. No SAM2, GroundingDINO or YOLO-seg was needed for the
first version.

**Cache trap.** Measured on `Session.render`, 1067×1600:

| Drag | ms/frame | Models re-run per frame |
|---|---:|---|
| Colour slider | 13 | none |
| EYE SIZE | 176 | none |
| JAW_L (outline group) | 556–580 | `contour.extract` ×4 = 445–478 ms |

Ray casting is ~20 ms; the rest was `faceparse` (290 ms) and `segment` (140 ms), which depend
only on the image but re-ran every frame because `_estimated_outline_curve` memoised into a
`MaskCache` rebuilt per frame. Fixing it recovers ~460 ms/frame, more than any new model would
cost. Hence: **fix the cache first, add the feature second.**

---

## 1 · Arbitration of four conflicting reports

### 1.1 · Composite after warp vs weight mask — choose the weight mask

The two reports measured different things. On the same photo, mask and sliders:

| Photo | Face-skin pixels in a 0.03 IPD ring | Ring pixels off by > 8 levels (max) |
|---|---|---|
| demo_train_42 | 0 → gap 0.000 IPD | 3.7%, max 61 |
| demo_train_3 | 447 → gap 0.034 IPD | 9.5%, max 145 |
| demo_train_7 | 822 → gap 0.079 IPD | 22.3%, max 111 |

Compositing only moves the seam from the cheek side to the hand/neck/background side, which
the warp also drags. Multiplying the field by a mask (A) gives `max|Δ| = 0.00e+00 px` and
0 grey levels in the object core on all three photos at every band width: bit-exact, no seam.

### 1.2 · Band width must be a closed loop, not a constant

Fold count on the canonical 900 grid, full limit:

| Rule | demo_train_42 | demo_train_3 | demo_train_7 |
|---|---:|---:|---:|
| P0 (no mask) | 0 | 0 | **0** |
| feather 0.12 IPD | 0 | 0 | 517 |
| feather 0.15 IPD | 0 | 0 | 285 |
| feather 0.22 IPD | 0 | 0 | 16 |
| k = 2.2 · \|d\|edge | 0 | 0 | 165 |
| k = 3.0 | 0 | 0 | 13 |
| k = 4.0 | 0 | 0 | 0 |

demo_train_7 breaks both static rules: its edge displacement (0.0753 IPD) makes `3·|d|`
exceed a 0.15 IPD cap exactly when the band must widen. P0 has no folds, so **100% of folds are
created by the mask**.

Closed loop: start at `L = 3·|d|edge`, widen ×1.35 until `det_min@900 ≥ GUARD_MARGIN (0.20)`,
the criterion the engine already uses:

| Case | Level | Steps | Final L (IPD) | det_min | Folds / quad flips | Core residual | Amplitude kept |
|---|---|---:|---:|---:|---|---:|---:|
| demo_train_7 | full | 3 | 0.412 | +0.359 | 0 / 0 | 0.000 px | 39% |
| demo_train_7 | half | 1 | 0.138 | +0.278 | 0 / 0 | 0.000 px | 86% |
| demo_train_3 | full | 1 | 0.110 | +0.449 | 0 / 0 | 0.000 px | 92% |
| demo_train_3 | half | 1 | 0.079 | +0.497 | 0 / 0 | 0.000 px | 95% |
| demo_train_42 | full | 1 | 0.086 | +0.442 | 0 / 0 | 0.000 px | 100% |
| demo_train_42 | half | 1 | 0.063 | +0.475 | 0 / 0 | 0.000 px | 100% |

6/6 clean. Cost 7.0–21.9 ms (7 ms when one step suffices); mask `distanceTransform` at the
512 grid 0.45–0.54 ms.

### 1.3 · The topology guard keeps the exact zero

After the real `reshape.topology_guard`, for every k from 2.2 to 6.0, all three photos, both
levels: core residual 0.000 px. The guard integrates the displacement as a velocity field;
zero velocity means a fixed point. The reported loss (0.37–0.41 px) only occurs at a band of
0.02 IPD, which is never used.

### 1.4 · Preview cost

```
Session.__init__ 1364 ms · warm() 1493 ms
colour slider       12–13 ms/frame
EYE_SIZE_L/R       160–176 ms/frame
JAW_L              556–580 ms/frame  (contour.extract ×4 = 445–478 ms:
                                      faceparse ×4 = 290–308, segment ×4 = 135–148,
                                      protect.field ×4 = 0.4–0.6 ms, memo hit)
```

Not reproducible: "changing colour at the same time breaks the cache, +69% latency". Measured
JAW alone 558 ms vs JAW + colour 583 ms (+4.5%). Keep the principle (never key a mask cache on
the colour-graded buffer); never quote +69%.

Trap: `Session.render()` returns **float 0..1**, not uint8. Comparing with `.astype(int)` shows
`max|Δ| = 1/255` and makes a real change look like a no-op.

### 1.5 · Estimated contour stability

Per-ray comparison in `face.to_canonical` space across sizes 900 / 1400 / 2200 (IPD units):

| Photo | Rays estimated | Measured arc p95 | Estimated arc p95 | Max |
|---|---:|---:|---:|---:|
| demo_train_43 | 22.4% | 0.0261 | 0.1880 | **0.2176** |
| demo_train_6 | 36.5% | 0.0332 | 0.0831 | 0.1024 |
| demo_train_7 | 10.4% | 0.0259 | 0.0520 | 0.0563 |
| demo_train_46 | 19.3% | 0.0174 | 0.0478 | 0.0657 |
| demo_train_3 | 23.4% | 0.0145 | 0.0368 | 0.0444 |
| demo_train_42 | 3.6% | 0.0114 | 0.0463 | 0.0479 |

Measured arcs are stable (p95 0.011–0.033 IPD). Estimated arcs are 2–7× less stable, worst
case 0.22 IPD (~20% of eye distance). **Good enough as a soft prior, not as a hard anchor.**

### 1.6 · The `others` plane: protection and classification are separate roles

43 regions on 8 photos:

| Region | `1 − face` median | `1 − face` min | `others` median | `others` > 0.5 | worst `face` > 0.5 |
|---|---:|---:|---:|---:|---:|
| Object (15) | 0.982 | 0.170 | 0.701 | 11/15 | 64.98% |
| Hand (11) | 0.983 | 0.733 | 0.017 | 0/11 | 43.40% |
| Hair (9) | 0.094 | 0.085 | 0.017 | 0/9 | 83.68% |
| Background (8) | 0.983 | 0.983 | 0.017 | 0/8 | 0.00% |

- **Protection** uses `1 − face_skin`: ~0.98 on objects and hands, no extra model.
- **HARD vs SOFT** uses `others`: 11/15 objects, **0/28 false alarms** on hands, hair and
  background. The four misses (pearl bracelet, powder puff, white brush handle, brush tip) have
  `body_skin` 0.666–0.917, so `others ∪ body_skin` covers 15/15.
- Hair gets `1 − face = 0.094`, so hair over the cheek follows the face, as `HAIR_FLOOR`
  intends.
- `others` comes from the same `selfie_multiclass` inference: 0 ms extra.

### 1.7 · The one real gap: objects or fingers inside the face oval

| Region | `1 − face` | existing `conf` layer |
|---|---|---|
| Finger touching cheek inside oval (train_43) | 0.807 | 0.140, caught |
| Brush tip inside oval (train_7) | **0.170**, missed | median 0.963, min 0.150: partly caught |
| White brush handle | 0.969 | 0.988 (min 0.612) |
| Any object/hand outside oval | 0.977–0.983 | 0.883–1.000 |

The two signals complement each other but leave one hole: **a rigid object over the middle of
the face** (brush tip on lips; glasses frames, unverified at survey time). That is why a manual
Protect Brush is required, not optional.

---

## 2 · Answers to the six questions

**Q1 · What can be reused?** `contour.py` (ray casting ~20 ms; occlusion labels
`EDGE_OCCLUDED_SKIN` / `EDGE_OCCLUDED_OBJECT`), `reshape._grouped_protected_displacement` (the
hook point), `reshape.topology_guard`, `reshape._rigidify_iris_field` (precedent for projecting
a field region onto the nearest rigid motion), `protect.ProtectField` with `jacobian_det()`,
`quad_flips()` and `seam_break()` (now in `bench/do_protect.py`), `segment.SkinField`
(135–148 ms, constant with image size), and `SpotOverlay.tsx` + `background.punch_spots` as the
brush template (flat `[x, y, r, …]`, one stroke = one undo step). Not usable:
`faceparse.py` (EasyPortrait has no hand, glasses or hair class and labels a finger on the
cheek as skin 0.80); `subject.py` / BiRefNet (alpha 1.00 on every object, hand and hair;
6.5–24 s); `masks.MaskCache` as a cache (§3.4).

**Q2 · New segmentation model?** Not for the first version.

| Candidate | Verdict | Reason |
|---|---|---|
| `others` plane (existing) | use | 0 ms, +0.7 MB per photo, 11/15 objects, 0/28 false alarms |
| `body_skin` (existing) | use | covers the 4 `others` misses and all hands (0.712–0.916) |
| SAM2 / MobileSAM / EfficientSAM | reject | prompt-based, and the prompt source is exactly what is missing; ~2–3 s CPU (interpolated, not run); SAM2 licence non-commercial |
| GroundingDINO / YOLO-World / YOLOv8-seg | reject | boxes, not masks; YOLOv8-seg AGPL-3.0, YOLO-World GPL-3.0 |
| MediaPipe Hand Landmarker (7.82 MB) | fallback | ~17 ms (vendor figure, not measured here); landmarks, not a mask |
| MediaPipe Interactive Segmenter / MagicTouch (6.23 MB) | phase 4 | only if the manual brush proves too tedious |

Before adding any MediaPipe model, read its model card and record the weights licence in the
registry (`MODEL_SPECS` / `NON_COMMERCIAL_OK` in `engine/bootstrap.py`). Apache-2.0 on the
sample code says nothing about the weights (the `eyelash` entry was once wrong for this reason).

**Q3 · Weight mask or composite?** Weight mask.

| | (A) weight mask | (B) composite |
|---|---|---|
| Core displacement | 0.00e+00 px, also after the topology guard | 0 by definition |
| Seam in the ring | none (continuous field) | 3.7% / 9.5% / 22.3% of ring > 8 levels; max 61 / 145 / 111 |
| Ghosting | none | 193 / 1039 / 3010 px |
| Image sampling | once (repo invariant) | once + an alpha blend |
| Feather fixes the seam? | — | no: 5× wider feather cuts ~1/6 (9.5% → 8.4%); the error is geometric |
| Extra cost | ~3–4 ms/frame | cheap, but filling gaps needs `inpaint_lama` ≈ 2.2 s |

**Q4 · Least seam next to a product on the cheek.**
1. Closed-loop band width (§1.2):
   ```
   L ← 3 · |d|_object_edge
   repeat at most 4 times:
       if det_min@900(field × keep(L)) ≥ GUARD_MARGIN (0.20): stop
       L ← L × 1.35
   if still failing: reduce slider amplitude and REPORT it in the UI
   ```
2. Measure `|d|` at the object edge (3 px ring around the mask), not the global max. The
   global max was 4.17× / 3.20× / 1.62× the edge value (demo_train_42 / 3 / 7); using it picks
   a band 1.6–4.2× too wide, which eats face amplitude.
3. Put the band entirely outside the object. Inside the object bends the product edge
   (3.4–5.5 px, worse than doing nothing); straddling the edge is worst for topology (29–182
   self-intersecting cells).
4. Accept the dent and report it. Face amplitude kept in the 0.03–0.30 IPD skin ring:
   demo_train_42 100% / 100%, demo_train_3 92% / 95%, demo_train_7 **39%** / 86% (full / half
   limit). Worst-case options at the full limit: widen the band (object 0.000 px, 39% kept),
   keep amplitude (object distorted), or clamp the slider and report (object 0.000 px, ~85%
   kept at the clamped level). Decision 2 chose the clamp.

**Q5 · Is the hidden contour stable?** Only as a soft prior (§1.5). Survey yaw range was
−23.7° … +29.0°; no data above 45°. Three silent failure modes:
1. **Shallow occluders are missed.** `_classify` flags a ray only when
   `r_vis < OCCLUSION_RATIO (0.80) × r_anat`. An occluder eating 10–20% of the radius flags
   only 3.6–28% of rays, the contour is off by 7.9–11.0% of face width, and `trusted_fraction`
   still reports 0.98. This is exactly a product resting lightly on the cheek.
2. **`trusted_fraction` is not a quality measure.** Never write
   `if trusted_fraction > 0.9: trust the contour`.
3. **Face overflowing the frame** (tight crop): 35–37% of contour vertices fall outside the
   image and get labelled `silhouette` (trusted); stability drops to 0.29–0.42 IPD. Cheap to
   detect by counting out-of-frame vertices.

At survey time `reshape._estimated_outline_curve` used the 48 knots of `estimated_full` as MLS
control points for the outline group, so contour error fed straight into the warp. Proposed
fix: weight control points by per-vertex `confidence` (0.15 on occluded arcs, 1.00 on
silhouette).

**Q6 · Preview cost.**

| | Before | After phase 1 (cache fix) | After phase 2 (occluder layer) |
|---|---|---|---|
| Open photo | 1364 + 1493 = 2857 ms | ~3320 ms (contour moves here) | ~3320 ms |
| Outline slider drag | 556–580 ms/frame | ~110–120 ms/frame (estimate: 580 − 460) | +3–4 ms mask, +7–22 ms loop (only when `\|d\|` changes) |
| Other sliders | 12–176 ms | unchanged | unchanged |
| Colour slider | 12–13 ms | unchanged | unchanged |

Three required conditions, or the feature doubles preview time instead of cutting it:
1. Build the mask from the session source image (`Session.bgr`), not from colour-graded `out`.
2. Memoise at module level by revision, like `protect._FIELD_MEMO`; never hang it on
   `MaskCache`.
3. Work at the 512 working grid via `work_weights()`. `weights()` costs 49–133 ms per slider
   at 45 MP, almost all of it one `cv2.resize`.

---

## 3 · Proposed architecture

### 3.1 · Flow

```
session source image (Session.bgr), never colour-graded `out`
  ├─ segment.segment() → face · body · hair · clothes · OTHERS   (135–148 ms, already run)
  └─ contour.extract() → estimated_full + per-vertex visible/confidence
        ▼
  occlusion field at the 512 grid
    occ_raw = 1 − face_skin
    HARD  (floor 0.00) ← others > τ_hard           rigid objects
    SOFT  (floor 0.15) ← body_skin not connected to the neck   hands
    SOFT  (floor 0.08) ← hair (existing HAIR_FLOOR)
    ignore             ← far background (fence already 0.000)
    + existing protect.py `conf` (objects/fingers inside the oval)
    + manual brush strokes (highest priority)
        ▼
  closed-loop band width (7–22 ms, only when |d| changes)
        ▼
  reshape._grouped_protected_displacement: keep = _protect_weights(...) × occlusion_keep
        ▼
  reshape.topology_guard → finalize_displacement → cv2.remap (still exactly one sampling)
```

### 3.3 · Place in the pipeline

No order change: the layer lives inside the reshape step. Brush strokes share the uncropped
coordinate system with `background.spots` (reshape runs before `geometry.apply`), so the
existing `skipCropNow()` approach applies.

### 3.4 · Cache key contract

```python
key = (session_image_id,   # path + long_edge; never hash the `out` buffer
       face_sig,           # like protect._face_sig
       work_long_edge,     # 512; masks do not transfer between grids
       model_id + version,
       brush_revision)     # increments on every stroke
```

**No field of `RetouchParams` may appear in a mask cache key.** A slider-dependent mask
changes shape while the user drags, so the protected region flickers, and nothing raises.
Store it in a small fixed-size module-level memo like `protect._FIELD_MEMO`, never a growing
dict (that exhausts RAM on a batch).

### 3.5 · Proposed params and tuning (not shipped under these names)

- `ReshapeParams`: `occlusion_protect` / `occlusion_release` as flat `[x, y, r, …]` lists (same
  format as `background.spots`), `occlusion_mode: "off" | "auto" | "manual"`.
- Starting values, each with its basis: HARD threshold 0.50 (0/28 false alarms); SOFT floor
  0.15 (same tier as `EAR_FLOOR`); feather start 3.0 (5/6 cases pass in one step); growth 1.35
  (3 steps reach `L = 5.5·|d|`, enough for the worst case); max 4 steps; minimum area
  0.004 IPD² (drops segmentation crumbs below ~0.06×0.06 IPD).

### 3.6 · Protect Brush UI

Reuse `SpotOverlay.tsx`: a drag is one stroke of stamps ~45% of the radius apart; only the
current stroke and cursor ring show while drawing; one stroke = one undo step. Add: two modes
(protect red / release green), an overlay of the automatic mask while the brush is active
(otherwise the user paints blind), and a "amplitude limited" flag when the loop gives up,
like `CLAMP_WARN`. Strokes belong to one photo and must be ignored when a preset is applied
to another photo (decision 3).

---

## 4 · Measured vs estimated

| Claim | Status |
|---|---|
| Held object moves 0.029–0.075 IPD at its edge, full limit | measured, 3 photos |
| Weight mask gives bit-exact zero, also after the guard | measured, 3 photos × 5 widths × 2 levels |
| Composite leaves 3.7–22.3% ring seams; feather does not fix them | measured |
| P0 has no folds; all folds come from the mask | measured, 3 photos |
| Closed loop: 0 folds / 0 quad flips / 0.000 px on 6/6 configurations | measured |
| `1 − face` ≈ 0.98 on objects and hands | measured, 43 regions / 8 photos |
| `others` 0/28 false alarms | measured, only on hand-drawn regions |
| `contour.extract` re-runs per frame, 445–478 ms | measured twice on `Session.render` |
| Estimated arc varies up to 0.2176 IPD | measured, canonical space, 3 sizes |
| Cache fix gives outline drag ~110–120 ms | **estimate** (subtraction), code not run at survey time |
| Infrastructure covers ~70% of the problem | **judgement**, not a measurement |
| SAM2-tiny ≈ 2–3 s CPU | **interpolated**, not run |
| MagicTouch 130 ms / Hand Landmarker 17 ms | **vendor figures** (Pixel 6), not this machine |
| Detector catches glasses; Brow/Temple left-right imbalance 1.1% → 29% (`ffhq_01757`) | measured on the corpus (§5.6) |
| All fold/seam numbers | 1400 px only, **not checked at 45 MP** |

---

## 5 · Trade-offs

### 5.1 · Weight mask instead of composite

Gains: bit-exact zero in the object, no seam, one sampling, 3–4 ms. Cost: less face amplitude
next to the object (92–100% kept normally, 39% in the worst full-limit case). Plan B:
harmonic (Laplace) extension keeps ~41% more amplitude at the same band width (other report's
figure, not re-run), but costs 7–25× more and leaves 0.06–0.10 px in the core, so export only.

### 5.2 · No composite, with an export escape hatch

If a detector ever spills past the object and pins real skin, composite may hurt less. The mask
error at which the balance flips was **never measured**; measure by sweeping mask dilation and
comparing `|B − A|`. Export option: `composite + inpaint_lama` (~2.2 s) as an off-by-default
"thorough" mode.

### 5.3 · No new model

Gains: 0 MB, 0 ms, no new licence. Cost: the hole in §1.7. The manual brush fills it. Consider
the Interactive Segmenter only if more than 30% of photos need manual strokes, counted on at
least 50 real photos.

### 5.4 · Estimated contour as a soft prior

Avoids the face shape jumping between zoom and export. Cost: warp is more conservative on
occluded arcs. Raising the confidence floor from 0.15 to 0.30–0.40 changes the warp of every
photo with hair on the cheek (20/54 in the survey corpus), so the whole corpus must be re-run.

### 5.5 · Cache first, feature second

~460 ms/frame and valuable even without the occlusion feature. Phase 1 shows nothing new to the
user.

### 5.6 · Glasses — the detector catches them, and Boss accepted it

**This is an owner decision, not an open bug. Do not "fix" the detector because glasses photos
reshape more weakly.**

`selfie_multiclass` puts glasses frames in the same `others` class as bottles, lipsticks and
brushes. So on glasses photos the frame is pinned at 0.00 px like a held object (the HARD
held-object block in `engine/retouch/protect.py`).

Measured cost: the frame crosses the working area of the **Brow** («Mày») and **Temple** («Thái dương») sliders, so
both get weaker, and unevenly left/right because frames are rarely symmetric in the image. On
`ffhq_01757` the left/right imbalance went from **1.1% to 29%**.

Why keep it, in Boss's words: «kính không bị bóp cong» ("glasses must not be bent"). A bent
frame is visible at first glance and cannot be repaired; a weaker slider just needs a bigger
drag. Trading a visible, unfixable defect for a silent, compensable one is worth it.

Accepted consequences: on glasses photos Brow and Temple are weaker and asymmetric; there is no
way to tell glasses from a held object without another model.

Gate status: the accepted corpus baseline (`engine/bench/corpus/baseline/baseline.json`,
accepted 2026-09-27 on recipe 8 and metric v3, the versions the code uses) records this
behaviour, and a full run of `engine/tests/test_reshape_regression.py` compares against it in
tier 3. The routine gate `check:reshape:hoiquy` runs `--fast`, which skips tier 3, so **no
routine gate goes red** if glasses stop being caught; only a full tier-3 run does. Changing it
requires Boss to reverse decision 5 first, then a new baseline is accepted. Summary:
`docs/BAY-RETOUCH.md` §G.

---

## 6 · Phased roadmap with machine gates

These were the proposal's acceptance gates. This file does not record that they were run:
treat each as **UNVERIFIED** unless a test in `engine/tests` covers it.

**Phase 1 — contour cache fix** (move the `_estimated_outline_curve` memo from `mc._memo` to a
module-level memo keyed by `(session_image_id, face_sig, long_edge)`).
- `contour.extract` called exactly once over ≥ 4 outline-slider drag frames (count by wrapping).
- Outline drag ≤ 150 ms/frame at 1600 px (before: 556–580).
- `max|Δ| = 0/255` between exports before and after, on all 57 photos × 5 presets (most
  important gate).
- Photo open grows by at most +500 ms.

**Phase 2 — automatic occluder layer** (off by default, enabled by a flag for acceptance). On 8
occluded photos, at full and half limit, at 1400 px and export size:
- `fold@900 = 0` and `quad_flip@900 = 0`, no exceptions.
- `det_min@900 ≥ 0.20` (`GUARD_MARGIN`), so the guard does not intervene.
- Residual displacement in rigid-object cores ≤ 0.002 · IPD (measured 0.000; margin for export).
- `seam_break()` (`bench/do_protect.py`) ratio ≤ 1.5.
- Preview +≤ 30 ms/frame; photo open +≤ 50 ms.
- `max|Δ| = 0/255` with the feature off, on all 57 photos × 5 presets.
- Face amplitude kept ≥ 85% at half limit (measured 86–100%); cases below must be reported via
  `clamp_reason`, never silently.

**Phase 3 — Protect Brush.**
- Strokes break no phase 2 gate (re-run all).
- One stroke = one undo step.
- ≤ 150 ms from mouse release to preview update.
- Applying a preset to another photo ignores the strokes, with an automated test.
- `max|Δ| = 0/255` between the 1600 px preview and the 45 MP export scaled to the same size.

**Phase 4 — only if phase 3 data demands it.** Confidence-weighted control points; an
"overflowing face" flag; the Interactive Segmenter only if > 30% of photos need manual strokes,
measured on ≥ 50 real photos.

---

## 7 · Risks

1. **Any change to `keep` changes every preset's warp**, even on photos without occluders (a
   stray crumb can be caught). Every phase needs the `max|Δ| = 0/255` feature-off gate on all
   57 photos × 5 presets before merge.
2. **Slider-dependent masks are forbidden** (§3.4).
3. **Do not touch calibrated constants** (`BG_SEG_IN = 0.14`, `BG_FADE_IN = 0.45`,
   `BG_SEG_FLOOR = 0.25`, `FOLD_SAFETY = 2.2`) in the occluder work; the 40-slider × 4-photo
   acceptance in `bench/do_protect.py` was not re-run. `EAR_IN = 0.02` once cut `cheekbone_l`
   to 0.41. Add the occluder layer as a separate factor on `keep`.
4. **Folds were measured at 1400 px only.** Negative-Jacobian pixel counts depend on
   resolution; the loop uses `det_min@900`, which is size-invariant, but re-run the sweep at
   export size before trusting it.
5. **Per-frame rebuilds.** Anything added to the reshape path must not depend on a
   `MaskCache` rebuilt per frame, or its cost multiplies by frame count.
6. **Narrow corpus.** 8 photos in depth: one shoot, one studio, one lighting, light-skinned
   women with dark hair, flat background, yaw −23.7° … +29.0°. Missing: masks, microphones,
   gloves, hands on dark backgrounds, two people, yaw > 45°, dark skin. Weakest conclusions:
   `others` covers held objects in general (it already missed 4/15), no hand model needed,
   and thin metal glasses frames (inside the oval, the §1.7 hole).
7. **Ground truth is interior polygons.** They answer "what does the model say where it is
   surely a hand/object", not boundary accuracy, which is where seams appear. Real acceptance
   needs per-pixel masks on 20–30 photos.
8. **Visual acceptability was not measured.** All numbers are geometric; how many pixels of
   distortion the eye notices is Boss's call. At the full limit the author saw clear defects
   in 4/8 comparison cases and was unsure about `demo_train_11` and `demo_train_22`.
