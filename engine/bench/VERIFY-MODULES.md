# Independent review of `retouch/contour.py` and `retouch/protect.py`

> **Last updated:** 2026-09-27.

Review from July 2026 by someone who wrote neither module and changed no engine code. Apple M1 Pro,
`engine/.venv/bin/python`. Images: 4 studio + 60 corpus (contour), 4 studio + 40 corpus (protect), drawn
with `random.Random(20260729).sample`; long edge `min(1400, source)`, no upscaling. Raw data:
`bench/verify/contour_corpus.json`, `protect_corpus.json`, `contour_invariance.json`.

**Since the review:** both modules are wired into the engine (`masks`, `pipeline`, `reshape`); the hair
protection layer was removed from `protect` on 2026-08-03 as a product decision (hair is now gated as far
hair, `hair_leak_pct` 30 in `metrics.GATES`); `protect` memos are multi-slot; `contour.extract` is memoised
in `MaskCache` under `contour:set`; reshape avoids folds with the topology guard, not `protect.unfold()`
(`BUG-RESOLUTION-INVARIANCE.md`). Only findings that still inform decisions are kept.

## 0 · Verdict

| claim | measured | verdict |
|---|---|---|
| no crashes | 0 exceptions on 64 images (contour) and 44 (protect) | reproduced |
| contour mean error < 2 % | 1.27 % pooled; 1.36 % on unseen FFHQ faces | reproduced |
| contour p95 < 5 % | mean 3.64 %, but 4/64 images above 5 % (worst 6.10 %) | partly |
| tuned to one face? | unseen FFHQ 1.36 % vs studio demo 1.11 % | no |
| hair leak mean < 3 %, no case > 5 % | original metric: 6.36 % on 21 face-shape sliders, 210/924 cases > 5 %, worst 94.1 % | not reproduced (superseded) |
| fold-over = 0 | mask alone: 3 334 px in 48/1701 cases; 0 only after `unfold()` | conditional |
| mask adds no folds | 0 px added in 1701 cases | reproduced |
| iris and teeth still | weight max 0, shift 0.000000 px on 935 pairs | reproduced |
| image-dependent work done once | `protect.field` yes; `contour.extract` had no own cache | partly (cache added since) |
| both modules in one process | no name clash; interleaved results identical | pass |

## 1 · Corpus caveat

522 images are not 522 faces. 124 synthetic images derive from the 4 studio photos and 154 from 14 FFHQ
identities, so there are 241 real identities. Group results by identity, not by folder; otherwise 30 %
of the sample is the demo model.

## 2 · `contour.py`: visible-edge error (% face width)

| identity group | images | mean | p95 (mean of images) | worst p95 |
|---|---:|---:|---:|---:|
| studio demo model | 4 | 1.11 | 3.46 | 3.92 |
| unseen FFHQ | 30 | 1.36 | 3.87 | 6.10 |
| all | 64 | 1.27 | 3.64 | 6.10 |

- Not tuned to one face: the 0.25-point gap is smaller than the spread among the four demo photos
  (0.62–1.56 %). Hairline arcs are more accurate than background silhouette arcs (mean 0.81–1.15 vs
  1.53–2.00 %).
- Measurement limits, read before trusting 1.27 %:
  1. Ceiling: `EVAL_WINDOW` = 0.25 IPD ≈ 10.6 % of face width (face width 2.36 IPD), so larger errors
     cannot appear. No ray hit the window rim in this set.
  2. Coverage: on average 123 of 192 rays (64 %) return a value, worst image 32/192. The face–neck arc is
     excluded by design.
  3. Stability floor: mirror test (flip, detect, flip back) differs by 2.01 % mean (worst 3.98 %), more
     than the reported error. The size test (900 vs 1400 px) differs by only 0.63 %. Report the error as
     **1.3 % with a 2.0 % mirror floor**. Part of that floor comes from MediaPipe and EasyPortrait not
     being mirror-symmetric, but users get the whole chain.

## 3 · `protect.py`: hair leak (superseded)

- Original metric (share of total displacement inside the hair mask, 1701 pairs = 44 images × 40
  sliders at 100): all sliders 14.10 → 3.66 % mean; 21 face-shape sliders 18.97 → 6.36 %, 23 % of cases
  above 5 %, worst 94.1 %; `temple_l` / `temple_r` still about 27–28 %. It failed evenly across identity
  groups.
- The module's own report printed «KẾT LUẬN: ĐẠT» (verdict: pass), but its `ok` gate never checked leak.
- The target was met only under a different definition, far hair outside the slider envelope: 0.31 %
  mean, 3/924 cases above 5 %. That definition is the right one (`corpus/DIEU-TRA-HAIR-LEAK.md`), but it
  is a different target from the one promised.
- Absolute peak displacement inside hair fell 6.3× on average (1.20 → 0.19 %IPD); the worst case barely
  moved (7.19 → 6.91 %IPD). On a temple fully under hair the adaptive floor let the mask block almost
  nothing, by design.
- Cost: face-shape sliders kept only 64.1 % of their effect inside their own envelope (p10 38.9 %,
  min 13.1 %).

## 4 · Fold-over (det J ≤ 0, 1701 pairs at 100)

| field | folded px | pairs with folds |
|---|---:|---:|
| raw MLS, no mask | 8 085 | 101 |
| old engine mask (`mc.protect`) | 39 768 | 393 |
| new `protect.weights()` | 3 334 | 48 |
| after `protect.unfold()` | 0 | 0 |

The new mask adds no folds (all 3 334 px were already in the raw field) and is 11.9× better than the old
mask, which created folds of its own. Zero required the separate `unfold()` call. `quad_flips` agreed
(0 after `unfold()`).

## 5 · Cost (1400 px / 6720 px export)

| call | 1400 px | 6720 px |
|---|---:|---:|
| `contour.extract()` first / repeat with cache | 301–373 / 34–54 ms | 412–1955 / 49–54 ms |
| `protect.field()` cold / warm | 255–276 / 0.05 ms | 528–652 / 0.04 ms |
| `protect.weights()` per slider | 10–24 ms | 80–97 ms |
| `ProtectField.work_weights()` per slider (grid 512) | 0.24–0.31 ms | 0.25–0.44 ms |
| `protect.unfold()` per slider | 38–221 ms | not measured |

Integration must use `work_weights()` on the coarse grid (about 100–390× cheaper), never full-size
`weights()` per slider inside a frame. `unfold()` alone exceeds a 50 ms frame budget.

## 6 · Open recommendations

1. **OPEN:** `bench/do_protect.py` still prints «KẾT LUẬN: ĐẠT» from fold, flip, iris and teeth checks
   only. Either add a leak check or print that the verdict covers only those checks.
2. **Partly done:** the `protect.weights()` docstring still leads with the full-size example; it now
   points to `ProtectField.work_weights()` for export size. Put the fast path first.
3. **OPEN:** `contour.evaluate` says there are no hand labels and reports saturated rays, but does not
   state the 2.0 % mirror floor or the 64 % ray coverage next to the error figure.
4. Done since: `ContourSet` memo (`contour:set`), multi-slot `protect` memos, modules wired into the engine.
5. Superseded: hair-leak wording (hair layer removed) and mandatory `unfold()` (the engine uses the topology
   guard).
