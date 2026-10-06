# Investigation: five `hair_leak_pct` violations

> **Last updated:** 2026-09-27.

Measurement dossier. Data: corpus run `candidate-20260802-125900-full.json` (2026-08-02, not committed),
cross-checked with the `-081840` run. The gate was then `hair_leak_pct` 15.0. Measured with the corpus's
own `metrics.build_ctx` / `metrics.field_of`; no engine or threshold change. Cited by `metrics.py`
(including §1.2).

## Conclusion

All five violations had one cause, in the **metric**, not the engine. `hair_leak_pct` counted hair lying
on the slider's own anatomical region, which the engine let follow the face on purpose: pinning hair
while the skin moves opens a gap at the hairline. The real leak is **far hair**, outside the slider's
envelope. Measured that way, FFHQ `temple_l` leaks a median 0.018 % and the synthetic sliders ≤ 0.12 %.
The metric was changed (§5); the engine was not.

| group | slider | old median `hair_leak_pct` |
|---|---|---:|
| FFHQ (44 images) | `temple_l` | 19.571 |
| synthetic (6 images) | `cheekbone_l` | 24.093 |
| synthetic | `jaw_l` | 24.126 |
| synthetic | `face_width_l` | 24.033 |
| synthetic | `face_l` | 17.496 |

## 1 · Who contributes

### 1.1 · Synthetic group (6 images)

- The group is bimodal: three clean images (0–7 %) and three with hair over the outline (29–87 %),
  nothing in between. The median of n = 6 is the midpoint of a clean and an extreme image; swapping one
  image moves it by more than 20 points. It is not a meaningful group statistic.
- The three heavy images come from two parents (`ffhq_11715`, `studio_BCPP_16062026_L1_11`) that are
  already tail cases in their own groups (the studio median for these sliders is 2.3–4.8 %).

### 1.2 · FFHQ `temple_l`, all 44 images

Each image re-measured on the production field, with two extra columns: **far%** = share of Σ|d| on hair
outside the `temple_l` envelope (`protect.field(...).envelope("temple_l")`, threshold ≥ 0.05, the same
as `metrics.py`), and **cov** = `hair_coverage("temple_l")`, the share of temple landmarks under the hair
mask.

- n = 44, median leak **19.571** (reproduces the violation); 24/44 above the old gate 15.
- **far%: median 0.018 · p95 0.089 · max 0.124.** No image leaks far hair above 1 % of the gate. The
  whole "leak" is hair inside the slider's own envelope.
- leak% tracks cov: cov 0.00 → leak 0–7.8 %; cov 1.00 (temple fully under hair) → leak 96 %. The number
  measured how many people in the set cover their temples with hair, not engine quality.

## 2 · Hair masks on synthetic images are valid

Synthetic images are real photos, warped with `reshape.mls_rigid` or overlaid with painted shapes, so the
hair is real. The segmenter tracks real hair; painted bangs and hats are not counted as hair. `__hat`
adds small false hair blobs on the forehead (0.8 → 5.1 % of the oval area), unrelated to the cheek and
jaw sliders.

Why `__hat` / `__earring` read about double their parent: re-detection after the overlay and JPEG
re-encode shifts landmarks by 1–2 points (yaw 21.1° → 19.3° / 20.3°), coverage jumps 0.25 → 0.44, and
the adaptive hair floor of that time (`HAIR_COV_LO/HI` = 0.15 / 0.60) jumped 0.20 → 0.73. The number
measured detector jitter around a coverage cliff; far hair stayed ≤ 0.06 %. (The hair protection layer
was removed from `protect` on 2026-08-03; see §5.)

## 3 · FFHQ `temple_l` on the two median images

`ffhq_06736` and `ffhq_30460`, `temple_l` = 100, work size 1024:

- Peak hair displacement 4.8 px ≈ 1.9 %IPD, on the real lock of hair over the temple (about 37 % of the
  slider's peak).
- Only 5.7 % of the moving hair mass lies within 4 px of the hair-mask edge; about 75 % lies deeper than
  16 px. The moving pixels have the colour of the hair core, not skin. So this is real hair, not mask
  spill onto skin.
- Far hair: 0.005 % and 0.017 %.

Verdict: hair lying on the temple moves with the temple, by design. It is neither mask spill nor a drag
of distant hair.

## 4 · Recommendations

1. **Change the metric** so every slider subtracts in-envelope hair. Applied (§5).
2. Exempt the synthetic group from the hair gate. Not applied: unnecessary after 1. Idea kept: a better
   synthetic gate compares each variant with its parent (delta), not with an absolute threshold.
3. **No engine change** for these five violations.
4. Side findings, still open (bench only): `synth.add_earring` places the earring at canonical
   (±1.30, 0.60), which at yaw ≈ 20° lands on the cheek or background, not the ear; `add_hat` /
   `add_bangs` add local segmenter noise around painted edges.

## 5 · Applied changes

`metrics.py` dropped the `owns_hairline` condition: every slider now subtracts hair inside its envelope
(`env ≥ 0.05`). `hair_leak_pct` counts far hair only; in-envelope motion is stored as
`owned_hair_motion_pct`, so no information is lost. The prediction held on 104 images:

| group · slider | old metric | new median | new p95 |
|---|---:|---:|---:|
| FFHQ `temple_l` | 19.571 | 0.018 | 0.089 |
| synthetic `cheekbone_l` | 24.093 | 0.028 | 0.090 |
| synthetic `jaw_l` | 24.126 | 0.026 | 0.095 |
| synthetic `face_width_l` | 24.033 | 0.009 | 0.042 |
| synthetic `face_l` | 17.496 | 0.010 | 0.097 |

`compare` showed 0 regressions; its 37 "improvements" were the metric change, not engine progress.

Later, the hair mask was removed from `protect.keep_for` as a product decision, and the gate moved from
15.0 to **30.0** by Boss order. The basis is in the comment at `metrics.GATES`: 30 still catches a real
whole-hair drag, which this dossier measured at 29–87 % before `owned_hair` existed.

## Appendix: reproduce

```bash
cd engine/bench/corpus
../../.venv/bin/python - <<'PY'
import sys; sys.path.insert(0, ".")
import numpy as np, cv2, metrics as MX, manifest as M
from retouch import core, tuning, protect
e = {x.id: x for x in M.load()}["ffhq_06736"]
t = tuning.EngineTuning()
ctx = MX.build_ctx(e.id, core.imread(str(e.abspath())), t)
h, w = ctx.bgr.shape[:2]
pf = protect.field(ctx.bgr, ctx.face, t, parse=ctx.mc.parse)
dx, dy = MX.field_of((h, w), ctx.face, MX.ReshapeParams(temple_l=100.0), ctx.t, ctx.mc)
d = np.hypot(dx, dy); hair = ctx.zone == 0
env = cv2.resize(np.asarray(pf.envelope("temple_l"), np.float32), (w, h),
                 interpolation=cv2.INTER_LINEAR) >= 0.05
print("leak", d[hair].sum()/d.sum()*100, "far", d[hair & ~env].sum()/d.sum()*100,
      "cov", pf.hair_coverage("temple_l"))
PY
```

Numbers from this script reflect the current engine, which no longer has the hair protection layer.
