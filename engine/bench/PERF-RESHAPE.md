# PERF-RESHAPE — real cost of the face-reshape chain

> **Last updated:** 2026-10-06.

Measurement report from July–August 2026 on the single-solve MLS reshape chain (n = 119 control points,
MLS grid 192²). Apple M1 Pro, 10 cores, 16 GB; demo photos 5464×8192 = 44.76 MP, all of one model. Times
are min-of-N under load 5–10, so they are floors (an idle machine is about 10 % faster). Preview-vs-export
numbers (§3) are deterministic and do not depend on load. The report measured only; no production code
was changed for it.

**Still in force:**

- `FACE_DETECT_PX` = 1600 in `pipeline.py`: detect the face once per image and scale it (§3.5).
- `DRAFT_MLS_GRID` = 128 in `pipeline.py` for the draft session while dragging (§5, E2).
- Multi-slot memos (`reshape._Slots`) instead of one slot (§4, E5).

The reshape engine has changed since (grouped solvers, curve handles, topology flow), and the 900 px draft
tier was removed on 2026-09-23 (dragging now renders through the interactive tier `render_tuong_tac`).
Per-step timings below describe the old chain; use them for orders of magnitude only.

## 1 · Where the time goes

- **MLS solve does not depend on image size:** 38.6 / 39.5 / 40.1 ms at 0.54 / 1.71 / 44.76 MP, because
  the grid is a fixed 192² (`g = clip(t.mls_grid, 64, 512)`). A smaller image does not make MLS faster.
- **At full size the cost is memory bandwidth.** MLS is 40 ms of about 333 ms; the rest is per-pixel work
  on 179 MB arrays (guard smoothstep 112.6 ms, protection mask 69.9 + 43.9 ms, remap 52.1 ms, field
  upscale 11.1 ms). Optimising MLS for export targets the wrong place.
- **Full size is never interactive:** fixed cost 273–288 ms at n = 0. It is the export path only.

## 2 · Control-point ceiling

MLS only: `ms = 0.3107 n − 0.14` (R² 0.9977), within 8 % of the budget formula `ms = 0.343 n − 3.6`.
Whole frame: 900 px `0.3115 n + 6.06`; 1600 px `0.3022 n + 14.34`; full size about `0.32 n + 273…288`.

| size | max n @ 33 ms | max n @ 50 ms | cost at n = 119 |
|---|---:|---:|---:|
| 900 px | 86 | 141 | 43.1 ms |
| 1600 px | 61 | 117 | 50.3 ms |
| full 44.8 MP | impossible | impossible | ~311 ms |

Three independent runs agreed within ±8 %. At that time 119 points did not fit 33 ms at any size.

## 3 · Preview vs export (deterministic)

Method: render the displacement at 900 px, 1600 px and full size with the same parameters; resize the
proxy field with `INTER_CUBIC`, multiply by `W_full / W_proxy`, and compare at 478 landmarks in full-size
pixels. Variant A reuses one face scaled to each size (architecture error only). Variant B re-detects the
face at each size, as `Session` did then. Presets: heavy, normal, one slider at 100; two photos.

### 3.2 · Architecture error (variant A)

- 1600 px: mean 0.025–0.066 px, p95 0.088–0.297 px; passes 0.5 px in 6/6 cases.
- 900 px: mean 0.046–0.127 px; p95 passes except the heavy preset (0.502, 0.536 px).
- The error scales roughly with 1/size.

### 3.2b · Scale-convention range

`pipeline._load` rounds width and height independently, so a proxy is not an isotropic scale (relative
axis mismatch 4.88e-4 at 900 px, 1.76e-4 at 1600 px) and no single face scale fits both axes. Using
`h2/H` instead of `w2/W` raises results by up to 46 % (900 px) and 32 % (1600 px); the §3.2 numbers are the
optimistic end. The pitfall and its current status are owned by `docs/BAY-RETOUCH.md` §B-9.

### 3.3 · Re-detection error (variant B)

The detector itself moved landmarks by RMS 6.5–11.1 px at full size between sizes: 13–22× the 0.5 px
target and 20–80× the architecture error. It was not monotonic: on one photo 1600 px was worse than 900 px
(11.13 vs 8.75 px).

### 3.5 · Decision

- The draft size itself cost little: 900 px vs 1600 px added mean 0.022–0.098 px, p95 0.077–0.413 px,
  under both scale conventions.
- The real bottleneck was re-detection per size (mean 0.11–0.60 px, p95 up to 2.17 px). Sharing one face
  and scaling it cut p95 from 1.09–2.17 px to 0.22–0.30 px at no cost. Implemented as `FACE_DETECT_PX`.

### 3.6 · Where the error sits

Landmarks that are also control points err 4–5× more, and every maximum falls on them. Rigid MLS weights
`1/|p−v|^2α` put a spike at each control point, and the 192² grid undersamples those spikes (42.7 px step
at full size, 4.7 px at 900 px). **More control points mean more spikes and more preview/export
mismatch**; this quality cost is not in the ms formula and grows with n.

## 4 · Caches (as measured then)

- `_DISP_MEMO` hit 20/20 frames while dragging a colour slider; the guard-distance memo hit 20/20 while
  dragging a reshape slider (saving 6.06 ms per frame at 1600 px and 158.09 ms at full size).
- `masks.protect` was rebuilt every frame (0.62 / 2.51 / 69.95 ms at 900 / 1600 / full) because
  `pipeline.apply` built a new `MaskCache` per frame. Not re-measured on the current engine.
- One-slot memos thrashed 100 % when sizes alternated or an image had two faces (each extra face added
  about 39.5 ms MLS + 6.1 ms guard per 1600 px frame, inferred from code). Fixed by multi-slot `_Slots`.

## 5 · Proposals with prices

Priced, not implemented by this report. E2 was adopted later; the status of E1, E3 and E4 in the current
engine was not re-checked.

### E1 · Solve MLS only inside the face box

The guard forces the field to exactly 0 beyond `warp_fade_out` = 0.75 IPD, so work outside that box is
multiplied by zero. The live box was 34.5 % of a half-body photo but 86.9 % of a close-up, so export gains
range from 2.9× to 1.15×. Zero quality risk if the box is the oval plus `warp_fade_out` with a margin of at
least one grid cell. Needs the corpus distribution before promising a number.

### E2 · Coarser MLS grid while dragging — adopted (`DRAFT_MLS_GRID` = 128)

Draft 900 px with grid g against export at full size with grid 192, heavy preset, px at full size:

| g | photo 1 mean / p95 | photo 2 mean / p95 | MLS saved at n = 119 |
|---:|---:|---:|---:|
| 192 | 0.127 / 0.536 | 0.121 / 0.502 | — |
| 160 | 0.127 / 0.550 | 0.145 / 0.551 | 11.5 ms |
| **128** | **0.154 / 0.679** | **0.150 / 0.537** | **20.3 ms** |
| 96 | 0.263 / 1.010 | 0.186 / 0.718 | 27.1 ms |
| 64 | 0.421 / 2.162 | 0.345 / 1.500 | 29.5 ms |

MLS cost at n = 119: 16.46 ms at g = 128 vs 36.75 ms at g = 192. **g = 128 is the break point:** +0.027 /
+0.029 px mean for a 2.2× faster MLS. **Do not use g ≤ 96:** p95 exceeds 1 px. The dragging frame is
coarser than the released frame, the same kind of trade-off the user accepted for the draft size ("fine as
long as it is smooth"). Releasing the slider renders at grid 192, so the approved and exported image do
not change.

### E3 · Memoise the guard factor `k`, not only the distance

Rebuilding `k = smoothstep(...)` cost 99.6 ms per export (about 0.9 ms at 900 px, 3.2 ms at 1600 px).
Same inputs, same result: zero quality risk, and it replaces rather than adds one image-sized array.

### E4 · Apply the protection mask only around the eyes

The mask blocked 0.214 % of pixels; the eye box is 0.76 % of the area, yet the mask cost 133 ms of the
~333 ms full-size frame (build 69.95, `.repeat()` identity arrays 19.39, apply 43.94). Apply it inside the
eye box with the feather radius as margin, and broadcast `ix`/`iy` instead of materialising them.

### E5 · Cache fixes

Cache the protection mask across frames; use several memo slots at preview size and one at full size
(two slots at full size would hold 2 × 360 MB). The multi-slot part is in place (`_Slots`).

## 6 · Limits of this report

1. One model; §3 and §5 use two photos, whose face-box shares differed widely (34.5 % vs 86.9 %).
2. All timings are floors measured under load, on one machine.
3. The two-face thrash was inferred from code, not measured on a two-face photo.
4. The end-to-end export (`render_file`) was not measured, only the warp chain inside it.
5. E1, E3 and E4 are zero-risk by architectural argument, not by measurement; only E2's quality cost was
   measured.
6. Cropped or rotated frames (`geometry.apply`) were not measured.

## 7 · Reproduce the key §3 result

Run with `engine/.venv/bin/python` from `engine/`. The demo photo lives outside the checkout since 2026-10-06:
restore `Demo/` to the repo root first.

```python
import dataclasses, numpy as np, cv2
from retouch import core, landmarks, tuning, reshape
from retouch.params import ReshapeParams

t = tuning.EngineTuning()
raw = core.imread("…/Ảnh Raw demo/BCPP_09072026_L1_12.JPG")
H, W = raw.shape[:2]
face = landmarks.detect(raw, int(t.oval_points))[0]
pts = np.asarray(face.pts, np.float32)
p = ReshapeParams(jaw_l=70, jaw_r=70, v_shape_l=60, v_shape_r=60, chin_taper=40,
                  face_width_l=-50, face_width_r=-50, cheekbone_l=30, cheekbone_r=30)

def disp(shape, f):
    reshape._DISP_MEMO.clear()
    h, w = shape
    mx, my = reshape.displacement((h, w), f, p, t)
    ix = np.arange(w, dtype=np.float32)[None, :]
    iy = np.arange(h, dtype=np.float32)[:, None]
    return np.ascontiguousarray(mx - ix), np.ascontiguousarray(my - iy)

def at(a, xy):                       # sample at the 478 landmarks
    m = np.asarray(xy, np.float32).reshape(1, -1, 2)
    return cv2.remap(a, m[:, :, 0], m[:, :, 1], cv2.INTER_LINEAR,
                     borderMode=cv2.BORDER_REPLICATE).ravel()

dxF, dyF = disp((H, W), face)
rx, ry = at(dxF, pts), at(dyF, pts)

for edge in (900, 1600):
    s = edge / max(H, W); w2, h2 = round(W * s), round(H * s); S = W / w2
    c = w2 / W                       # variant A; use h2 / H for the pessimistic end (§3.2b)
    f2 = dataclasses.replace(face, pts=(face.pts*c).astype(np.float32),
        pts3=(face.pts3*c).astype(np.float32), oval=(face.oval*c).astype(np.float32),
        ipd=float(face.ipd*c), eye_l=(face.eye_l*c).astype(np.float32),
        eye_r=(face.eye_r*c).astype(np.float32), iris_r_px=float(face.iris_r_px*c),
        regions={k: (v*c).astype(np.float32) for k, v in face.regions.items()})
    dx2, dy2 = disp((h2, w2), f2)
    ax = at(cv2.resize(dx2, (W, H), interpolation=cv2.INTER_CUBIC) * S, pts)
    ay = at(cv2.resize(dy2, (W, H), interpolation=cv2.INTER_CUBIC) * S, pts)
    e = np.hypot(ax - rx, ay - ry)
    print(edge, "mean %.3f  p95 %.3f  max %.3f px@full" % (e.mean(), np.percentile(e, 95), e.max()))
```

Expected on the engine of that time: `900 mean 0.127 p95 0.536` · `1600 mean 0.066 p95 0.261`; with
`c = h2 / H`: `900 mean 0.185 p95 0.793` · `1600 mean 0.087 p95 0.338`. For variant B, replace
`dataclasses.replace(...)` with `landmarks.detect(cv2.resize(raw, (w2, h2), interpolation=cv2.INTER_AREA),
int(t.oval_points))[0]`. The current `reshape.displacement` differs from the July chain, so the exact
figures will differ.
