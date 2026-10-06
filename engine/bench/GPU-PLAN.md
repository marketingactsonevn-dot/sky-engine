# Should per-drag work move to the GPU? — measurements and plan

Research note behind the CPU-first plan for preview drag latency. Measured 2026-07-29 on
**MacBookPro18,1 · Apple M1 Pro 10 cores · 16 GB** · OpenCV 5.0.0 (10 threads) · NumPy 2.0.2 ·
onnxruntime 1.19.2 · OpenCL 1.2 via `cv2.ocl`. Do not mix these numbers with the M5 Max numbers
in `docs/BAY-RETOUCH.md` §K13.

Tool: `engine/bench/profile_drag.py`. It wraps engine functions at runtime and unwraps them;
it does not edit the engine, and it self-checks "empty preset changes 0 pixels". Current
per-drag budgets are checked by `profile_drag.py --check` (tables in `bench/ngan_sach.py`).

**Status (checked against code, 2026-09-27).**
- Steps 1–4 of §9 and follow-ups A–C of §11 are in the code: threaded `reshape.mls_rigid`
  with an automatic chunk of `ceil(len(grid) / workers)` (minimum 1024); `reshape._DISP_MEMO`;
  `core.pmap` band threading; blemish spots come from `analysis.spots` instead of a per-drag
  `blemish.detect`.
- The GPU path that later shipped is MLX inside the engine process, not wgpu in Rust:
  `RETOUCH_GPU` (preview only, off by default), `RETOUCH_GPU_XUAT`, `RETOUCH_GPU_MAU`.
  Their contracts live in `docs/BAY-RETOUCH.md` §K13.
- The "dilate at 1/4 scale" idea at the end of §9 was tried and **rejected**: it changes the
  image (see the `core.poly_mask` docstring).

**How to read the numbers.** Machine load was 11–58 on 10 cores. Every number is the MIN over
N runs, so it is a lower bound. An unwrapped control run, interleaved in the same loop,
differed by −0.5% … +15.7% and changed sign between photos: that is machine noise (±15%), not
profiler overhead. Every conclusion below holds if all numbers are off by 15%. The `open`
column runs once, so it is the noisiest; it only shows that a stage is off the drag path.

---

## 0 · Summary

| Question | Answer |
|---|---|
| Write shaders now? | **No**, because of ordering: the engine used only ~2–3 of 10 CPU cores, so any "GPU is N× faster" compares against a starved baseline. Fix the baseline, re-measure, then decide. |
| Can cheap CPU work get most of the gain? | **Yes, in days rather than weeks.** Four CPU changes cut a colour-slider drag from **1116 → ~640 ms** (heaviest photo) and **941 → ~429 ms** (typical portrait). Three of the four change no output bit. |
| First thing to do | **Thread `reshape.mls_rigid`**: 220 → 32 ms on an idle machine, `max\|Δ\| = 0.00e+00`, ~10 lines. |
| Is transport (HTTP + JPEG) worth touching? | **No.** It is 19–25 ms, 2.0–2.4% of a drag. |

Shader ceiling: if every class (a) stage (§6) cost 0 ms (optimistic, ignores texture upload),
a drag would still take **130–292 ms** depending on the photo. That beats the CPU plan
(420–630 ms), but it means rewriting ~10 modules in WGSL for two platforms plus a numeric
equivalence suite to keep "preview matches export".

Root fact: **NumPy runs on one thread** (`a * b`, `np.where`, `np.clip`, `np.maximum`,
`np.take`). OpenCV threads itself. The colour and portrait chains mix both.

---

## 2 · Preview 1600 px, per stage

Preset `realistic()`: `preset_for("female")` + 12 Camera Raw sliders + Levels/Curve/HSL/
Selective + skin Texture/Clarity + 8 reshape sliders. An empty preset exits early and answers
the wrong question.

Columns: `open` = once per photo (`Session.__init__` + `warm()`); `first` = first render (lazy
`MaskCache` parts); `drag` = MIN of the following drags, **the only number worth optimising**;
`n/drag` = calls per drag frame (0 = cached). Without `n/drag`, "0.0 ms because fast" and
"0.0 ms because not run" look the same.

All four photos are 1067×1600 (1.71 MP); they differ only in face size.

```
                          _03062026   _09072026   _16062026   _24062026
IPD                           329.5       182.2       187.9       193.4
face box / frame                74%         27%         27%         30%
DRAG total (ms)              1024.7       853.9       852.8       969.5
  colour chain                292.5       325.2       315.8         —
  reshape: warp               239.2       283.6       248.8         —
    · MLS solve               220.3       254.3       224.9         —
  freqsep: smooth skin         93.1        40.5        41.8         —
JPEG encode q88                11.9        15.4        12.7         —
OPEN (once per photo)        1570.9      3182.6      2824.5      7408.7
```

- The two largest rows do not depend on face size: the colour chain runs on the full frame and
  MLS runs on a fixed grid. Together they are **513–580 ms, 60–68%** of a drag on the three
  small-face photos. Everything else scales with the face box.
- `blemish DETECT` (91.1 ms) and the Frangi ridge map (62.4 ms) show 0 calls per drag: they
  were already cached. Porting them to the GPU optimises something that does not run.
- `faceparse` (EasyPortrait, 508 ms) runs only at `open`.
- `displacement field` cost **232.3 ms per drag** and re-ran on every slider (§5).

## 3 · Export 5464×8192 (44.76 MP)

Each pass ran once (5 runs would take about an hour per photo). Two consecutive runs of the
same photo measured 23.0 s and 37.5 s. **Read the export numbers as ratios within one run.**

```
                          _03062026   _09072026   _16062026   _24062026*
DRAG total (ms)              49 928      37 305      44 265     152 244
(a) perfectly parallel        63.9%       84.5%       82.3%       84.8%
(b) OpenCV SIMD               25.4%       11.9%       15.7%       13.2%
(c) sequential                10.7%        3.6%        2.0%        2.1%
CEILING if all (a) → 0       18 011       5 788       7 819      23 214
```
`*` measured at load 69; use its ratios only.

- **MLS solve barely changes with resolution**: 220.3 ms at 1.71 MP, 249.7 ms at 44.76 MP
  (26× the pixels, +13%). It is 21.5% of a preview drag but 0.5% of an export.
- `masks.skin` at `open` costs **14.3 s**, of which **12.1 s** is `masks.face_oval` (a 423×423
  elliptical `cv2.dilate`). Off the drag path, but on the batch-export path.
- `copy: to_float` read 1461.8 ms in `drag` and 152.4 ms in `first` for the same 537 MB
  `astype`: page-fault noise, not an effect.

## 4 · Transport (HTTP + JPEG) under a real preset

| Layer | ms |
|---|---:|
| HTTP loopback (socket + framing + params JSON), separate engine process | 1.9 – 4.9 |
| JPEG encode q88 in the engine | 11.9 – 15.4 |
| JPEG decode in Chrome (`createImageBitmap`) | 5.0 (inherited from 2026-07-28, not re-measured) |
| `response.blob()` | 0.3 (inherited) |
| **Total** | **≈ 19 – 25**, i.e. 2.0 – 2.4% of an 854–1025 ms drag |

Payload is 186–301 KB. The often-quoted 21–23 ms comes from the empty preset, where the
denominator is ~25 ms. Conclusion: WebSocket, shared memory, WebP or dropping base64 all
compete for ~20 ms out of ~900 ms. Not worth it. The Chrome decode number needs
`--browser-js` in a real tab to re-measure.

## 5 · What really re-runs on each drag

"Cached" is a property of the (stage, dragged slider) pair, not of the stage. Each row below
uses its own `Session`: a shared `Session` lets rows overwrite each other's cache (the first
attempt did exactly that and showed `detect = 1` everywhere).

| Dragged slider group | `blemish.detect` calls/frame | `reshape.displacement` calls/frame |
|---|---:|---:|
| Temperature, Exposure, Curve RGB, HSL orange sat. (colour) | 1 | 1 |
| Skin Freq-Sep, Skin Texture, Blemish amount, Reshape V-Shape, Crop Angle, Master Amount | 0 | 1 |

Identical on all four photos; the ms gap between the groups (~60–90 ms) matches `detect`
measured alone (61.6–94.1 ms).

1. **`blemish.detect` missed its cache on 4/10 slider groups.** `_SPOT_CACHE` compared the
   input image, which is taken after the colour chain, so any colour slider invalidated it:
   91 ms preview / 380 ms export per frame. Fix: detect once before the colour chain and pass
   `spots` down. Risk: `_classify` reads Lab of the colour-graded image, so labels may change
   at the margin; compare labels before/after.
2. **`reshape.displacement` re-ran for every slider.** It is a pure function of
   (shape, face, params, tuning), and a colour slider changes none of them.
   Cost: 232 ms/frame preview, 1211 ms/frame export.

## 6 · Classification (a) / (b) / (c)

- **(a)** each output pixel depends on a fixed neighbourhood of input pixels, no
  data-dependent branching, no global reduction → maps 1:1 to a shader.
- **(b)** all the time is inside one OpenCV call that is already NEON and multi-threaded → the
  GPU win is mostly eaten by texture upload/download.
- **(c)** contours, connected components, per-blob statistics or data-driven Python loops →
  porting means rewriting the algorithm, and it may be slower.

| Class | Stages |
|:--:|---|
| a | whole colour chain (`sRGB↔linear`, white balance, exposure, contrast, whites/blacks, highlights/shadows, vibrance/saturation, `BGR↔Lab`, tone-curve LUT, HSL, selective colour); `wrinkle: reduce` once the ridge map is cached; skin-tone shine / dark circles / radiance; `grain: add`; `cv2.remap`; **MLS solve** (36 864 independent grid points; NumPy is slow only because it materialises `(m, n)` intermediates); geometry rotate/crop; residual copies |
| b | clarity/texture (global); `skintone.unify`; Frangi ridge map (cached); `freqsep` smooth skin (bilateral is a real GPU candidate); dodge & burn; local contrast; `grain: measure noise` |
| c | `blemish.remove` (`cv2.inpaint` Telea is sequential); `blemish.detect` (`findContours`); control points (1.2 ms, not worth it); `cv2.distanceTransform` (should be cached instead); `io`, `landmarks`, `faceparse`, `masks.*` (open only) |

## 7 · Ceilings

Preview 1600 px, optimistic (class (a) set to 0, transfer cost ignored):

```
                               _03062026   _09072026   _16062026   _24062026
CEILING if all (a) → 0            291.6       129.8       136.8       158.4
CEILING if (a) and (b) → 0         48.8        18.6        24.0        20.7
actual DRAG                      1024.7       853.9       852.8       969.5
```

- A class (a) shader alone is not enough on the heavy photo (291.6 ms), but is roughly enough
  on typical portraits (face 27–30% of frame). A one-photo table would hide this.
- The real prize needs (a) **and** (b) on the GPU, which means rewriting ~10 modules.
- At export, class (a) is 63.9–84.5% and the ceiling is 5.8–18.0 s of 37–50 s, but export is
  not the path where the user feels lag.

**Cheapest ceiling: use all CPU cores.** Horizontal bands with `ThreadPoolExecutor` +
`np.concatenate` (NumPy ufuncs release the GIL):

| Per-pixel ops, 10 threads | 1 thread | 10 threads | Speed-up | `max\|Δ\|` |
|---|---:|---:|---:|---|
| Preview 1.7 MP, sum of 11 ops | 244.9 ms | 92.7 ms | **2.64×** | 0 (≤ 1.2e-07 for `linear`/`gamma`) |
| Export 44.8 MP, sum of 11 ops | 11 145.7 ms | 2 537.7 ms | 4.39× (optimistic) | same |
| **Negative control**: `color.clarity` (has a spatial radius), preview | 61.1 ms | 15.0 ms | 4.07× | **1.02e-02 = 2.59/255** at band seams |
| Negative control, export | 4 228.7 ms | 938.6 ms | 4.51× | **2.96e-03 = 0.75/255** |

- The negative control must show a non-zero `max|Δ|`; otherwise the zero column proves nothing.
- Distrust `core.gamma` at export (27.77× from 10 threads is impossible; page-fault noise on a
  fresh 537 MB buffer). **Plan with 2.64×**, the preview figure.
- Per-op preview speed-ups: `color.highlights_shadows` 3.60×, `tonecurve.hsl` 3.38×,
  `core.to_u8` 3.16×; not worth it: `core.to_lab` 1.81×, `tonecurve.apply_tone` 1.63× (`np.take`
  is random memory access). A later re-measure found banding `core.to_lab` at 0.75× (slower),
  so that wrapper was removed.

**MLS solve by thread count** (119 control points, 192² = 36 864 grid points, independent of
resolution). `max|Δ| = 0.00e+00` at 2, 4, 8 and 10 threads under every load. The speed-up
depends on machine load:

| Load average | 1 thread | 10 threads | Speed-up |
|---:|---:|---:|---:|
| ~3 (near idle) | 220.2 ms | 32.3 ms | **6.84×** |
| ~20 | 185.5 / 195.9 ms | 69.4 / 56.3 ms | 2.67× / 3.48× |
| ~50 | 353.2 ms | 43.0 ms | 8.21× |

Plan with 2.7× (~120 ms saved); idle gives 6.8× (~190 ms). **Refuted: the bottleneck is not
cache size.** Sweeping `chunk` 16384 → 64 gave 219.2 … 238.8 ms; smaller chunks are slower. The
bottleneck is core count.

**Preview size** (same preset, only `Session` `maxSize` changes; load 33, read the ratios):
the 74%-face photo scales linearly with pixels (800 px: 0.25× vs 0.25× linear); the 27%-face
photo does not (800 px: 0.35×; 2200 px: 1.27× vs 1.89× linear) because MLS on the fixed 192²
grid (~250 ms) does not shrink. So lowering preview size only pays after §9 steps 1 and 2.

## 8 · Options for this app (macOS arm64 and Windows)

### 8.1 · OpenCV UMat / OpenCL (T-API) — no

Measured at 1067×1600:

| Op | CPU | GPU compute | Upload + download | GPU total |
|---|---:|---:|---:|---:|
| `GaussianBlur 31×31` (3 ch) | 7.9 ms | 2.5 | 4.4 | 6.9 ms |
| `cvtColor BGR→Lab` | 2.0 ms | ~0 | 3.7 | 3.1 ms |
| `pow(a, 2.4)` | 7.4 ms | ~0 | 4.7 | 3.6 ms |
| `boxFilter 41×41` (1 ch) | 3.7 ms | 2.0 | 1.8 | 3.8 ms |
| `remap INTER_CUBIC` | 6.1 ms | 1.4 | 6.7 | **8.1 ms (a loss)** |

GPU compute is nearly free; the round trip is not. Also: the slow part is NumPy, which UMat
does not touch; every `np ↔ UMat` crossing is a download; Apple deprecated OpenCL in
macOS 10.14.

### 8.2 · Metal compute in the Tauri Rust layer — no

The Rust layer is thin and holds no image data. Metal is macOS-only, so Windows needs a second
implementation and "preview matches export" must hold on three backends. Moving a
1067×1600×3 float32 frame (20.5 MB) between Python and Rust costs tens of ms each way.

### 8.3 · wgpu / WGSL in Rust — the right shape, but not now

One shader language for Metal and D3D12/Vulkan. Image-dependent masks upload once per photo;
slider values become a small uniform buffer per frame. Cost: thousands of lines of WGSL for
`color`, `tonecurve`, `skintone`, `freqsep`, `dodgeburn`, `wrinkle`, `reshape`, an extended
CPU-vs-GPU equivalence check (`bench/compare_quality.py`), and every later algorithm change
written twice. `cv2.inpaint` and `findContours` stay on the CPU.

### 8.4 · Better NumPy/OpenCV — do this first

1. Band-split per-pixel ops across threads (only ops with no spatial radius).
2. Cache what does not depend on sliders: `reshape.displacement`, `cv2.distanceTransform`,
   full-frame `masks.protect`.
3. Compute low-frequency ops at reduced scale (precedent: `surf_broad_radius` 1443 → 52 ms,
   27.6×, error 0.195/255).
4. Merge passes and drop float32 copies (at export each full-frame copy is 537 MB of traffic).

## 9 · Plan, in order, with costs

Each step lowers the baseline for the next. Steps 1–4 come before any WGSL, otherwise the shader
is compared against a CPU using 2 of 10 cores.

| | Heaviest `_03062026` (face 74%) | Typical `_09072026` (face 27%) |
|---|---:|---:|
| Colour-slider drag, before | 1024.7 + 91.1 = **1115.8 ms** | 853.9 + 87.4 = **941.3 ms** |
| − Step 2: cache `displacement` | −232.3 | −272.4 |
| − Step 3: band-split per-pixel ops (2.64×) | −152.2 | −152.2 |
| − Step 4: drop `detect` from colour drags | −91.1 | −87.4 |
| **Remaining** | **≈ 640 ms** | **≈ 429 ms** |
| (compare) ceiling if all (a) → 0 | 291.6 ms | 129.8 ms |

Step 1 is not in this table because step 2 already removes `displacement` (including MLS) on
colour drags. Step 1 pays when dragging a reshape slider itself (−188 ms). The estimate is
conservative: shine, dark circles, radiance, `grain: add` and residual copies are also mostly
per-pixel and were not counted.

1. **Thread `mls_rigid`** (best value per unit of risk). −120 ms planning figure (−188 ms idle),
   preview and export, every photo, whenever reshape is on. ~10 lines plus one module-level
   `ThreadPoolExecutor`. Risk ~0: `max|Δ| = 0.00e+00` at every thread count and load.
2. **Cache `reshape.displacement`.** −232 ms preview / −1211 ms export on every non-reshape
   drag. **Medium risk**: a missing key field is a silent wrong warp. Key on shape, face,
   every `ReshapeParams` field via `dataclasses.astuple` (never a hand list), and the tuning
   fields `mls_grid`, `mls_alpha`, `warp_fade_in`, `warp_fade_out`, `oval_points`. Test: change
   each field alone and assert a cache miss.
3. **Band-split per-pixel ops** via `core.pmap`. 2.64× on the measured set. Only for ops with no
   spatial radius; each use needs a `max|Δ| == 0` assertion against the single-thread version.
   Do not nest `pmap`, and do not use it around calls that already use OpenCV threads.
4. **Drop `blemish.detect` from colour drags.** −91 ms preview / −380 ms export on colour
   sliders. **Medium risk** (label changes at the margin); compare labels on real photos and on
   the synthetic four-skin-tone `_classify` cases.
5. **Lower preview size while dragging** (a UI decision). Useful only after steps 1–2. The user
   sees the image sharpen on release, as in Lightroom and Capture One. Try this before wgpu.
6. **wgpu/WGSL, only if all hold:** steps 1–4 done and re-measured with `profile_drag.py`; a
   drag is still above ~150 ms on the heaviest photo; a CPU↔GPU equivalence suite exists
   before the second shader. Smallest useful scope, in order: colour chain + tone curve (one
   compute pass) → reshape → per-pixel skin-tone/wrinkle. Blemish remove/detect stay on CPU.

**Batch export, not drag.** `masks.face_oval` dilation at 45 MP cost 12.1 s on the large-face
photo. The proposed "dilate at 1/4 scale then upscale" was tried and **rejected**: the edge
moved 6.0–7.8 px and the feathered mask differed by up to 39/255. What shipped instead is
dilation inside the polygon's bounding box: 0 px difference, 2.1–7.2× faster (see the
`core.poly_mask` docstring). `faceparse` on `CoreMLExecutionProvider` was not measured here.

## 11 · Outcome after steps 1 and 2

Re-measured the same day at higher load (22.3), `realistic()`, min over 7 runs:

| Photo | Skin drag | Colour drag | Before (§2) |
|---|---:|---:|---:|
| `BCPP_03062026_L3_8.JPG` | 720.6 ms | 800.5 ms | 1024.7 |
| `BCPP_09072026_L1_12.JPG` | 444.8 ms | 498.1 ms | 853.9 |
| `BCPP_16062026_L1_11.JPG` | 443.0 ms | 491.4 ms | 852.8 |
| `BCPP_24062026_L1 - 22.JPG` | 461.3 ms | 504.8 ms | 969.5 |

Typical portrait 853.9 → 444.8 ms (1.92×), no pixel changed; the §9 arithmetic held within
noise. The remaining colour-minus-skin gap (43–80 ms) was `blemish.detect` (step 4).

Follow-ups, all now in code:
- **A.** `mls_rigid` used only 3 of 8 workers: the default `chunk` of 16384 split the 36 864-point
  grid into 3 pieces. `chunk = ceil(36864 / 8) = 4608` measured 107.7 → 63.9 ms (1.69×),
  `max|Δ| = 0.00e+00`.
- **B.** `core.pmap` applied to `core.linear`, `core.gamma`, `core.to_u8`,
  `color.white_balance`, `color.highlights_shadows`, `color.saturation`, `tonecurve.hsl`,
  `tonecurve.selective_color` and both `np.clip` calls in `pipeline.apply`; each has a row in
  `tests/test_pmap.py` plus the `clarity` negative control.
- **C.** Step 4 (blemish detect off the colour drag).

## Open questions

- Whether a shader path beyond the MLX flags is needed. Re-ask only with a fresh
  `profile_drag.py` run on current code, using the step 6 conditions; not from this file's tables.
- The Chrome JPEG decode figure (5.0 ms) was never re-measured (needs `--browser-js`).

## Reproduce

```bash
cd engine
.venv/bin/python bench/profile_drag.py --photos 4 --repeats 5 --json out.json   # full run
.venv/bin/python bench/profile_drag.py --only preview --photos 1                # quick
.venv/bin/python bench/profile_drag.py --browser-js                             # JS to time decode in Chrome
```

`--no-threads-bench` skips the CPU thread-ceiling table (it allocates 537 MB at export size);
`--no-by-slider` skips the §5 table (it opens 10 `Session`s per photo).
