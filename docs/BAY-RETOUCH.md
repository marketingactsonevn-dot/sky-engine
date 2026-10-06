# Retouch engine rules — image pipeline, caches, Design and gallery

> **Last updated:** 2026-10-06.
> **Scope:** invariants of the image engine (§A-1…§A-10), traps (§B, except child processes), Retouch conventions (part of §C), thresholds with a basis (§D), tried and made worse (§E), frozen decisions (§G), contract zones (§H), Retouch UI invariants (§I), measuring tools (§J), cache and cache-key rules (§K1–§K11, §K13) and standing product decisions (§M).
> **Read it:** before changing `engine/`, the Retouch panels, Design, gallery or album code, and before changing any numeric constant.
> **Not here:** shared rules → `BAY-CHUNG.md` · Fast Cut → `BAY-FAST-CUT.md` · installed build and processes → `BAY-NATIVE.md` · behaviour and contracts → `WS-RETOUCH*.md` · UI styling → `LUAT-GIAO-DIEN.md`.
> **IDs** never change and are unique across the four rule files; cite path plus ID, e.g. `docs/BAY-RETOUCH.md` §A-8.

<!-- muc-luc: generated from the ## / ### headings — rebuild with `node app/scripts/check-so.mjs --mucluc`, do not edit by hand -->
**Contents** — read the section you need, not the whole file. Line numbers: `grep -n '^## \|^### ' docs/BAY-RETOUCH.md`

- A · Invariants — break one and the user sees it
- B · Traps that have fired once
- C · Mandatory conventions
- D · Thresholds with a basis — re-measure before changing, never guess
- E · Tried and made worse — do not repeat
- G · Frozen decisions — do not "fix" them
- H · Contract zones — architecture may change only with proof
  - H.1 · Additional Retouch invariants
- I · UI invariants — the easiest part of the app to break
- J · Measuring tools — in engine/bench/
  - Four traps for the person measuring
- K · Buffer and cache-key rules — drawn from six bugs of one class in one week
  - K1 · Keys must be generated from a declaration, never typed by hand
  - K2 · The tier (size tier) must be in the key; a process-wide K=1 memo is a trap
  - K3 · A "not finished" state must not block the whole frame
  - K4 · Expensive work runs in the background; the export path waits for it
  - K5 · Cache eviction that slows the app is a bug, not a feature
  - K6 · RAM ledger: only what is counted can be claimed
  - K7 · Segment cutting inside the face loop — mandatory safety gate
  - K8 · _GPU_LOCK — a life-or-death lock, never remove it
  - K9 · Do not "optimise" what does not change
  - K10 · RAM budget is counted in bytes, and the cost of one cache miss
  - K11 · Prefix cache: what it saves, and the groups it can never save *(2026-08-04, K10 con…
  - K13 · GPU on the export path — three flags, three different contracts
- M · Standing product decisions and early survey findings
  - M1 · Binding decisions — do not reverse them, do not add "safety" on Boss's behalf
  - M2 · Baseline measurements (M1 Pro) — conclusions still in force
  - M3 · Survey invariants
  - M4 · Hair-edge ceiling of the fixed 1024² matte
<!-- /muc-luc -->

---

## A · Invariants — break one and the user sees it

*Other §A items live in `BAY-CHUNG.md` (lookup: `BAY-VA-BAT-BIEN.md`).*

| # | Invariant | What Boss sees if it breaks |
|---|---|---|
| 1 | **No slider moved ⇒ image unchanged to the bit** (max\|Δ\| = 0). Every feature needs its own "off ⇒ 0/255" gate over the image set before it merges. Shared gate: `test_bat_bien_du_an.py::test_preset_rong_tra_anh_goc` (preview, bare `apply()`, face-less image; `check:engine:nhanh`; tolerance 0.01/255 on float) | The image changes before anyone touches it |
| 2 | **Preview = export.** Radii, thresholds and distances use resolution-invariant units: IPD for anything on the face; percent of the long edge for brush strokes (§C-2) and `color._radius`. Never pixels. Pins: `check:motcua`, `test_bat_bien_du_an.py::test_bop_mat_bat_bien_do_phan_giai` (1600↔3200) | Boss approves one image and receives another |
| 3 | **Reshape resamples the image once.** Sliders, Head Pose and Liquify compose (`reshape._compose`) into one displacement field, then one `cv2.remap` (`reshape.warp`). Geometry (step 13) is a deliberate second resample, skipped when identity (`geometry.is_identity`). UNVERIFIED: no test asserts a single `cv2.remap`; `test_liquify_healing.py` (`run_all` only) pins field composition only | Mushy skin, lost pores |
| 4 | **Image-dependent work runs once per image, not per frame.** Gate: `test_retouch_foundation.py` (`run_all` only) | Drags at 580 ms/frame instead of 115 ms |
| 5 | **Iris and teeth are never warped internally** — static, moved rigidly or scaled uniformly. Cages in `protect.py`: outside every cage ⇒ static (≤ 1e-4 px); `IRIS_CURVE_PINNED` ⇒ iris ring kept rigid (residual ≤ 1 % IPD); `IRIS_MOVES` · `TEETH_FOLLOWS` and Head Pose ⇒ must move along (pinning tears the eyeball); `IRIS_SCALES` ⇒ uniform scale. Editing one eye never pulls the other. Pin: `check:reshape:hoiquy` | Doll eyes, plastic smile, or a torn eyeball |
| 6 | **Engine images are float32 BGR in 0..1; no module edits its input in place.** Gate: `check:engine:nhanh` (`test_bat_bien_du_an.py`) | Pore detail and the `master_amount` blend source are lost |
| 7 | **Step order is the algorithm.** 15 stages, 0–14: reshape step 7, geometry 13, vignette 14 (the only step after crop). An image's order is fixed by its recipe `pipeline_version` (§C-57): a new order means a new version, never a silent edit. Inserted steps 1b and 8b are bit-identical when off, so they open no version. Full list and per-version moves: `WS-RETOUCH-ANH.md` §1.1. Pins: `check:phienban`, `check:retouch:khai-buoc` | A different image; rotating early discards the cache (435 ms per Angle notch) |
| 8 | **Never shrink amplitude, blur or loosen a threshold to hide a geometry error; show every automatic clamp with its reason.** The engine reports range clamps (`reshape_normalized_values`) and geometry clamps (`clamp_reason`) in `X-Retouch-Meta` of `/preview` via the per-thread `reshape.LAST_GUARD`. `lib/kepBopMat.ts` shows one grey line under the slider («yêu cầu X · áp dụng Y», "requested X · applied Y"); Head Pose shows «Giữ N% góc xoay đầu…». Multi-face meta is captured per face and merged from the worst-clamped face (rules in `test_kep_meta_preview.py`). Gates: `test_reshape_safe_limits.py`, `check:retouch:kep`, `engine/tests/test_kep_meta_preview.py` | Boss drags to the end, gets half, and the app says "passed" |
| 9 | **The protection field depends only on image + face** (`protect.field()`). Slider values enter the mask only via three continuous paths: the non-zero slider set (`reshape._protect_weights`); `feathers(disp_ipd)` = clamp(2.2 × amplitude; floor 0.06/0.10; cap `FEATHER_MAX` 0.26 IPD); Face Size's `_pullback_keep` (enlarge only, continuous at 0). No discrete thresholds, no value-toggled layers | The protected zone jumps while dragging |
| 10 | **EDIT ↔ GENERATE boundary.** Slider results are local, offline, pixel-reproducible and recipe-driven, even when a network only heals or restores existing content (LaMa, RestoreFormer). New content (text-to-image, object removal) belongs to the **AI tab**, also on this machine (`sd-cli` · LaMa; no external endpoint, `check:ai:noimay`), and is a **separate image** the user keeps or discards | The user cannot tell their edit from machine painting |

---

## B · Traps that have fired once

*Other §B items live in `BAY-NATIVE.md` (lookup: `BAY-VA-BAT-BIEN.md`).*

**Cache and memory**
1. **A cache on an object rebuilt every frame never hits** (cost: 460 ms/frame). Caches live at module
   level or per session (`Session.reshape_caches`), keyed by content (face coordinates + size + stroke
   number), never by object identity.
2. **A cache key includes the whole tuning table, not a hand-picked list** — §K1 (`khoa_doan`).
3. **A one-slot memo misses every frame on a two-face image** (7.3× slower). Slot caps follow image size;
   every new memo goes through `reshape._Slots` + `_memo_slots` (several slots at ≤ 4 MP, one at full size).
4. **LRU cliff:** a working set larger than the session cap makes each request evict exactly what the next
   one needs (9 images on 6 slots: 67× slower). Cap: 6 sessions (> 16 GiB RAM) or 4 (≤ 16 GiB) via `ramtran`; the cure is pinning the working
   set plus a byte budget (§K10). `evictions` rising every frame in `X-Retouch-Meta` is the cliff.

**Measured constants and model outputs**

5. **A measured constant expires silently.** A 300 ms `maxWaitFloor` from a pre-draft full-size table held
   drags at 3.3 fps whatever the engine speed (reshape floor now 90 in `usePreviewScheduler.ts`). Record the
   date and conditions (size · machine · load · code path) next to every measured constant and re-measure
   when they change. Detector: simulate pacing with two engine timings; if the frame count does not
   change, the wait rule is the culprit.
6. **MediaPipe `pts3.z` is a regression output, not depth**; rotating it turns z noise into x,y noise (a
   swollen face). Head Pose (`headpose.render_inverse`): 3D rotation + perspective, Taubin-smoothed z on 468
   vertices, destination-triangle rasterisation, cap 2.5°/axis (`MESH_MAX_*_DEG`); pin
   `test_headpose_bat_bien.py`. Check geometric invariants (yaw must shrink IPD by the cosine; now within
   ±1 %), ask how a model axis was trained, and render parts alone to isolate a cause.

**Resolution — preview must equal export**

7. **Face detection differs by image size** (0.7° → 51 px export shift). Detect once at a reference size
   and scale: 1024 px for geometry anchors (`geometry._ANCHOR_PX`), 1600 px for landmarks
   (`pipeline.FACE_DETECT_PX`, `faces_at`). Every new path goes through `faces_at`.
8. **Fold counts depend on resolution.** Decide shrinkage on `reshape.GUARD_PX` = 900. A real-size
   recheck (`protect.quad_flips`) may only divert to the flow path, never lower λ (it once gave preview
   λ 0.60 against export λ 0.15). Pin: `test_reshape_lambda_bat_bien_kho.py` (`run_all` only).
9. **Downscaling rounds the axes independently**, so no single scale makes preview match export exactly.
   Reduced, not solved: `Session` drafts use `core.proxy_size` (`_load(true_aspect=True)`; pin
   `test_export_perf.py`, `run_all` only); `faces_at` keeps one long-edge factor on purpose, because a new
   detection size changes landmarks.
10. **More control points = more preview/export mismatch** — a quality cost that grows with the count.
11. **ROI crops or bands change every radius-based operation at every pixel.** `color._radius` reads
    `max(shape)` of its input; any colour-chain ROI passes the full-frame size (a 3r margin was still
    11.15/255 off).

**Units, scales, sides**

12. **Left/right asymmetry is a percent, not pixels.**
13. **Images are float 0..1**; comparing via `.astype(int)` hides real changes (186/255 read as 1/255).
14. **Suffix `_l` is the subject's left** (right half of the frame); EasyPortrait names sides the other way.
15. **EXIF orientation:** OpenCV rotates, Pillow does not, and `IMREAD_UNCHANGED` does not either — alpha is
    rotated by hand (`_ap_orient`, pin `test_png_alpha_nguon.py`). A double or missing rotation raises no error.
16. **Never call `cv2.imread`/`cv2.imwrite` in product code; use `core.imread`/`core.imwrite`.** Raw cv2
    fails silently on Vietnamese paths on Windows and breaks HEIC and Display-P3 on macOS. Locked by
    `engine/tests/test_tab_ai_doc_anh.py` (`check:engine:nhanh`): static ban over `retouch/`, `server/`,
    `tools/`, `bootstrap.py`, plus AI-tab entry points checked on NFC/NFD/HEIC/P3.
17. **Blur functions take a kernel size, not sigma** (sigma ≈ 0.15 × kernel).
18. **Blurring a constant 1 does not return exactly 1** (78 of 200 kernel sizes give 0.99999982); do not
    assume 1.0 outside a blurred mask.
19. **PNG alpha is not premultiplied**; a wrong formula shows only at semi-transparent edges.
20. **A slider goes mute when a field name is one letter off.** The loader drops unknown keys silently, so
    names match exactly across engine ↔ UI table ↔ types. Guard: `check:daynum` (`test_param_wiring.py`:
    every group and leaf field of `RetouchParams` is in `TEMPLATE` of `types.ts`; `tsc` checks
    `TEMPLATE`). Open hole: hand-written dicts in tests, benches and presets — `from_dict` swallows unknown
    keys on purpose (old presets must open); see `BAY-FAST-CUT.md` §N-nonies-5.
21. **A pure power curve has zero slope at 0**, so the first notches do nothing. Add a linear floor sized
    by dead notches measured at 1600 px (the drag size).
22. **`_load` `max_size` is the long edge, not the width.** EXIF-rotated images swap axes, and
    `cv2.resize(img, (L, h))` takes the width first.

**Geometry of warp fields**

23. **A mirrored arc that keeps index order runs backwards, so its normals flip** (1062 fold pixels on
    `jaw_r`). Locked by structure: dense points PCHIP-interpolate the authoritative `field()` vectors
    (`anatomy._dense_contrib`); `anatomy.oval_normals` flips outward. Smoothing does not fix a reversed arc;
    smooth vectors, never angles.
24. **Upscale the displacement, never absolute coordinates.** `cv2.resize` is half-pixel, so an
    `align_corners` grid is off by `w/(2g)` (29.76 px at 8192 px), and bicubic extrapolates at edges.
    Applies to every field.
25. **Count flipped cells with relative edge vectors, not shoelace on absolute `float32`.** One counter:
    `protect.quad_flips` (both triangles checked; `dem_topo` built on it; pins `test_protect_dem_topo.py`,
    `test_reshape_all.py`).
26. **A protection layer multiplied into the weights can kill a slider on its own region; the symptom is a
    jagged, dented contour, not uniform weakness.** Detect by sampling `protect.weights` along the contour.
    A new layer that overlaps a slider's region must prove no steps along the contour before acceptance
    (whole-mask averages cannot see it). The hair layer was removed for this (`protect.py`, «LỚP TÓC ĐÃ
    GỠ»); `hair_leak_pct` now counts only far hair (`owned_hair`), gate 30.0 (`bench/corpus/metrics.py`).

**Measurement**

27. **`area / length` over connected components misreads touching strands** (169‰ against 8–15‰ IPD; the
    resulting over-strength erased a product from a cosmetics shot). Use `2 × distanceTransform` per
    pixel. Before trusting an aggregate, ask whether it merges several objects into one.
28. **Raising detection resolution does not fix a threshold problem** (×15 cost, same findings). Trace the
    reference through each gate: the real culprits were polarity (blond hair is bright) and the density gate.

**App ↔ engine data path** (items 30–32 have no gate yet)

29. **`render_file` reads `photo["params"]`, not `settings["params"]`**; params in `settings` export the
    originals with no error. Gate: `engine/tests/test_params_theo_anh.py` (`check:engine:nhanh`).
    `POST /jobs` rejects `settings.params` with 400 pointing to `photos[i].params` (`TAY-A19`;
    `test_post_jobs_tu_choi_settings_params`).
30. **The 202 from `POST /jobs` may already say `running`.** Clients read only `id`; everything else comes
    from the event stream.
31. **Revoke a preview `objectURL` after assigning the new image**, not before; skipping it leaks memory
    (~44 MB per 30 s drag).
32. **`blob:` URLs die with the page.** Upload assets to the engine and reference them by id.

**Design layer rendering**

33. **Never concatenate user text or CSS into SVG/XML.** Design text is drawn with Fabric/canvas2d; the only
    SVG left is the grain texture (`designGrainCuaSo.taiLieuGrainCuaSo`: numbers and app-made paths only,
    still through `scrubXmlMarkup`). If user text ever returns to XML: build a real DOM, `serializeToString`
    once, `setProperty` for CSS variables, `textContent` for `<style>`, no CDATA.
34. **`XMLSerializer` does not escape control characters** (Word's Shift+Enter is U+000B). `lib/xmlSafe.ts`
    cleans input (`sanitizeForXml`) and scrubs output (`scrubXmlMarkup`).
35. **`img.onerror` gives no reason.** Parse with `DOMParser` (`image/svg+xml`) and read `<parsererror>`
    instead of guessing.
36. **Classify an error before retrying.** The band count is chosen before drawing, from the canvas limit
    (`components/design/xuat.ts` `BAND_COUNTS`); a broken SVG throws `DesignSvgInvalidError` and
    `designRender` stops the batch, naming the image.

**Files**

42. **Export writes are atomic:** `.part` in the same directory, then `os.replace` (`core.imwrite`, both
    `pipeline.py` branches). The final name is reserved first with a 0-byte file (`_dat_cho_xuat`,
    `O_CREAT|O_EXCL`), so a crash never leaves a truncated file under the final name.
43. **The import store identifies files by sha256** (`service.py` `/import`): same name and different hash
    ⇒ `-2`, `-3`…; same hash ⇒ reuse.
44. **Transparent PNG alpha is `max(subject_alpha, design_alpha)`**, computed only by `design.alpha_union`
    right after `design.over` (pin: `test_design_export.py` gate 7).
45. **EXIF privacy follows the file's destination.** `exifOut` has three levels (`engine/retouch/exif.py`,
    `test_exif_out.py`): `copy` (default for the original export path; keeps A-1 bit identity) · `sach`
    (drops MakerNote, body and lens serials, GPS; default for gallery and social channels) · `strip` (ICC +
    orientation only). Values are exactly `exif.MUC_EXIF`; `service.py` returns 400 otherwise. Every new
    export path must choose its level; unasked, it defaults to `copy`.
46. **"Same file" means same `st_dev`/`st_ino`, never the same path string.** Through an APFS firmlink,
    `/Users/Shared/…` and `/System/Volumes/Data/Users/Shared/…` are one folder with two names; a string compare
    once copied a model onto itself and then deleted it, with size and sha256 matching all the way. Every
    model-store move asks `minimax::models::cung_thuc_the` first, and `doi_file` asks again per file before
    `remove_file`. Pin: cargo test `cung_thuc_the_nhan_ra_thu_muc_qua_symlink`.

---

## C · Mandatory conventions

*Other §C items live in `BAY-CHUNG.md` · `BAY-FAST-CUT.md` · `BAY-NATIVE.md` (lookup: `BAY-VA-BAT-BIEN.md`).*

Numbered 1–84. Code cites them as `§C-N` or `bẫy #N §C`. Never renumber; add new items at the end. Each item gives the rule, the reason, and the gate that enforces it. "Enforced by: none" means only review protects the rule.

2. **Brush strokes (heal, liquify, background spots, protect, local brushes) are sized by the LONG EDGE of the untransformed image, not by IPD.** Users brush necks, clothes and backgrounds, and a photo may have no face. Coordinates are 0..1 of the uncropped, unrotated, unflipped frame; geometry runs LAST in `pipeline.apply`, so cropping or rotating after drawing does not shift strokes. The overlay maps both ways through `lib/khungNet.ts` (`chieuNet`, `heSoBanKinh`). Fallback: for `eye_alignment`/`subject_locate`, `chieuNet` returns `null`; the app drops geometry for that view and says so on the frame. Detail: `WS-RETOUCH-ANH.md` §7. Enforced by: `check:retouch:cove` CV-20…28 (CV-23: radius in source-image units) · `check:retouch:crop:toan` (TS matrix vs `geometry.point_matrix`; > 1e-6 px fails).
3. **Strokes follow the PHOTO, not the preset.** A preset applied to another photo must drop per-photo coordinates; carried over, they silently edit the wrong place. `SECTION_SCOPE` (`app/src/lib/types.ts`) excludes five keys from tab presets: `heal.strokes` · `liquify.strokes` · `background.spots` · `makeup.faces` · `blemish.spots_off`.
   - The reverse is worst: a preset saved from an unhealed photo carries EMPTY `strokes` and would erase the strokes of a healed photo.
   - `makeup.faces`: face index 1 of another photo is another person; batch apply copies only the all-faces defaults.
   - All local-brush strokes (the nine `MASKABLE_GROUPS` plus `protect`) live in `local.strokes`, and `local` is deliberately absent from `SECTION_SCOPE`. If a tab ever needs it, add it per `local.<group>`; never `{ group: 'local' }` without `except: ['strokes']`.
   - Enforced by: `check:retouch` (copy/paste over five photos keeps heal strokes) · `check:retouch:chondom` CD-05e (`spots_off`) · `check:retouch:baove` BV-04h, BV-06 (`local` without `except: ['strokes']` fails). `liquify.strokes`, `background.spots` and `makeup.faces` have no dedicated test.
4. **One stroke = ONE undo step.** Draw a continuous path, not overlapping discs. Enforced by: `check:design:cove:that`, `check:design:covedom` (a real pointer drag = one undo step) · `check:retouch:baove` BV-04b, TC-09.
5. **Store STROKES, not rasterised FIELDS.** A 252 KB field × 80 undo steps is 20 MB per photo; a vector stroke is about 8 KB and stays editable. Enforced by: `check:retouch:bang` LB-40 (strokes survive `toPlainParams` → JSON).
6. **"Where is region X on this face?" is answered in ONE place: `retouch/faceregions.py`.** Two modules with different sources for one name cause region drift. Known exception: `anatomy.SLIDER_LANDMARKS` is still mostly hand-typed, and no test cross-checks it against `SPEC`. Enforced by: `test_faceregions.py` (`check:engine:nhanh`), source side only.
7. **Displayed and measured face outlines use the projection onto the real boundary, never the raw oval.** On a turned face the raw oval sits behind the silhouette. Enforced by: `test_faceregions.py::test_face_oval_projects_onto_measured_boundary` (`check:engine:nhanh`).
9. **A missing auxiliary model DEGRADES, never crashes — and says so.** Fall back instead of throwing a traceback; a feature that silently goes dead (slider at 100, no pixel changes) violates this rule. Open violations: without faceparse, teeth whitening is silent; without `selfie_multiclass`, eye shadow paints over hair (table in `PHAT-HANH.md` §2). Enforced by: none; checks only verify the models ship, and no test simulates a missing one.
11. **The holdout set is used only at the acceptance gate, never for tuning.** Synthetic images belong to their source image's split, or the holdout has already seen that face. `bench/corpus/metrics.run(allow_holdout=False)` excludes holdout by default; only `run.py gate` opens it and never writes a baseline; `manifest.assign_splits` copies the source's split (untraceable source ⇒ calibration). Tuning against `run.py gate` output is a violation no machine blocks. Enforced by: none (no test pins these functions).
12. **An "optimisation that does not change the image" must pass a 0-pixel-difference gate**: bit-exact before/after on the photo set, using the §A-1 measure. Default acceptance level (gates for the touched area; `check:tatca` and a full `run_all` only on Boss's order): `README.md` "Choosing checks".
13. **Six coordinate systems — name the system when writing and reading.** `full` (source after EXIF, before geometry) · `level` (working size) · `crop` (patch around ONE face) · `canonical` (origin at the eye midpoint, IPD units) · `output` (after crop/rotate/flip) · `ui` (0..1 on the drawn image). New names state the system (`…_canonical`, `…_full`, `…_ui`, as in `to_canonical`, `outline_full`). Saved fields (`crop.rect`, `strokes[].points`, `background.spots`, `spots_off`) keep bare names because the schema is frozen; their system (0..1 of the untransformed frame) is documented in `types.ts`/`params.py`. This is the repo's top source of silent bugs (crop offsets of hundreds of pixels, half-pixel warp error, double EXIF rotation, mirrored strokes on flip). Enforced by: none for naming.
14. **Storage system ≠ measurement system.** Position-bound data (strokes, heal and background spots, local strokes, spots switched off by hand) is stored per §C-2, so a stroke drawn on a 1600 px draft replays exactly at 45 MP. `canonical` (IPD units) is an internal measurement system, never storage. Face-bound data (`makeup.faces`) is keyed by face index and does not travel with presets (§C-3).
15. **Slider polarity follows the operation's meaning, not the tab.** Two real directions (widen/narrow, warm/cool, glossy/matte, light left/right) ⇒ bipolar (`polarity: 'bipolar'`, knob centred). "Remove/reduce/balance X" ⇒ unipolar (`'unipolar'`, knob left). Reshape is bipolar except `Symmetrize`/`Eye Symmetry`; Portrait is unipolar except `skin.glossiness` · `skin.texture` · `tone.temperature` · `tone.tint` · `tone.rosy` · `light.light_yaw` · `light.light_pitch`. Enforced by: none.
16. **Makeup colour shifts in Lab; L\* is never replaced wholesale.** Groups that change lightness only ADD a smooth low-frequency field; high-frequency L\* texture (lip lines, gloss, sclera vessels, enamel) passes at full amplitude — the difference between lipstick and a decal. Amount 0 ⇒ bit-identical output. Shadows get deeper colour, highlights lighter.
    - Lipstick follows L\* only in the low band: `makeup_lum_follow` (default 0.5) ports GPUPixel's multiply so dark shades read dark; `0` is the old L\*-preserving path, kept for A/B.
    - Contour/highlight (`dodgeburn`), brows, lens rim, `teeth` (MK-02, `_TEETH_L_TOP = 99.0`) and `eye` (MK-03) deliberately shift L\*; the last two MUST brighten.
    - Gamut (MK-01): float `cv2.cvtColor(Lab2BGR)` clips in LINEAR RGB, which raises L\* and pulls hue to red. `makeup._gamut_limit` keeps L\* and hue and shrinks only chroma, right BEFORE `Lab2BGR` and AFTER every finish; 9-step bisection (≤ ~0.2 % chroma error), soft knee, per-pixel floor so `amount → 0` stays continuous.
    - A knob must not clamp itself inside its declared range (a `[0.5, 1.0]` clamp on 0–1 is dead steps). Help text fixes the defect, never describes it.
    - Enforced by: `test_makeup_port.py` (amount 0 bit-identical · brightness tracks swatch · lip-core L\* gradient correlation ≥ 0.95) and `test_makeup_gates.py` gate 4 — ONLY `run_all.py`; `check:rang` · `check:mat` (median ΔL\* > 0 and ≤ cap).
17. **Lipstick never touches teeth.** Subtract the mouth cavity, subtract the face-parser teeth layer, and assert lipstick-on-teeth = 0. Enforced by: `test_makeup_gates.py` gate 2 + `test_makeup_port.py` test 5 (teeth Δ = 0) — ONLY `run_all.py`.
18. **The Design layer composites AFTER ALL filters, on the CROPPED frame**, so logos and text are immune to image effects. Enforced by: `test_design_export.py` gate 4 — ONLY `run_all.py`.
19. **ONE renderer for the Design layer, shared by screen and file.** Two renderers at one size diverged more than one renderer at two sizes 5× apart (IoU 0.949 vs 0.986). "100 % match" means same draw function, model and geometry, not bit-equal pixels. Locked by architecture: the view is a Fabric canvas; export (`components/design/xuat.ts`, entry `designRaster.renderDesignLayerRaster`) rebuilds THE SAME objects into a `StaticCanvas` and only changes the CTM. The G1–G7 screen↔file test (`test_g1g7_man_hinh_khop_file.py` + `engine/tests/g1g7_browser.js`) is run by hand.
20. **Every export file is written atomically and durably through ONE door, `engine/retouch/ghi_ben.py`:** `.part` in the same directory → flush (`F_FULLFSYNC` on macOS) → `os.replace` → flush the directory. No direct writes, no renames outside the door; `rename` alone can leave a correctly named empty file after a power cut. Reason: §B (file writing). Enforced by: `check:xuat:ben` (flush count on the real JPEG/PNG/TIFF, album PDF and watermark-removal mp4 paths; 0 renames outside the door) · `check:album:pdf` gate 6 (no leftover `.part-*`). Real power loss is not simulated.
22. **A page opened via `file://` is a DIFFERENT runtime** (client gallery; verified on Chrome and WKWebView). Break a rule and the page is blank at the client's: `fetch('data.json')` fails ⇒ data is a `.js` file assigning `window.__GALLERY__` · no `<script type="module">` (CORS) · `<img src>` works · `localStorage` works but needs try/catch (Safari private mode throws). Enforced by: `check:gallery` (no `fetch(`, no `type="module"`; loads the real `file://` page in jsdom, which also exercises the throwing-`localStorage` branch). Real engines are not gated.
23. **Clients return results by SEQUENCE NUMBER, not by path.** A path leaks the client's name and the studio's folders, and renamed files break path keys. Keep all THREE return routes (download `.json` · short code `SKY1:` · clipboard): `<a download>` + blob on `file://` is unproven, and phone users need the other two. Enforced by: `check:gallery`.
26. **Work that builds tens of megapixels runs in the ENGINE, not the webview, and reads files LAZILY** (print album). A 30-page album of 19.5 MP pages hits the WKWebView canvas cap (268.4 MP measured) and eats the user's window RAM. `albumpdf.py` opens files lazily with `append=True` ⇒ peak RAM is one page instead of 1.7 GB with `append_images`. Accepted cost: incremental updates keep old page trees, so size grows linearly (~1.85 MB/page). Enforced by: none.
27. **`quality=95, subsampling=0` is mandatory for album pages**; Pillow's default bands skin gradients. `dpi=(x, y)` takes two separate axes because `albumPx` rounds each side. Enforced by: `check:album:pdf` gates 3–4.
28. **Measure in the environment the client runs, not in dev.** The §C-22 rules show only on `file://`. Frames, audio and hit-testing are settled only on the installed WKWebView build (`BAY-NATIVE.md` §L-10, `BAY-NATIVE.md` §L-12). Enforced by: none.
29. **The SVG filter region has its own area cap (~17 MP), 16× below the canvas cap; above it WebKit silently drops the FILTERED GROUP.** The file keeps text and images but loses the rough brush, with no error. The cap counts the size DECLARED in markup, not the viewport. Fix: filter region = core + pad (3σ + scale/2), cores tiled at ≤ 12 MP; measurements in `app/src/lib/designGrainCuaSo.ts`. Read pixels back to know they exist (see §C-26). Enforced by: `check:grain`.
37. **Never round a cache key per pixel.** `cellPreviewSize` rounds UP to a multiple of 64; rounding down requests a smaller image and upscales it (the blur the 1.6 factor avoids). Enforced by: `check:album` item 8 (cell edge 150 → 1100 px gives exactly 21 steps, each a multiple of 64, ≥ raw size and ≤ 1600; controls: `Math.round` ⇒ 801 steps, rounding down ⇒ "smaller than raw").
43. **Measure how many distinguishable steps an engine parameter has before drawing a slider for it.** `sd-cli --strength` (0…1) is quantised to `⌈s × steps⌉`; at the default 4 steps several values give pixel-identical images, so a 0–100 slider is a fake knob (forbidden by `LUAT-GIAO-DIEN.md`). The «Mức thay đổi» control (key `'Amount of change'`, `AiPanel.tsx`) is a four-step `SegmentedControl` 0.25/0.5/0.75/1.
    - Integer rounding also corrupts sweeps (RT-02, `strayhair.py`: `_odd(160 × w)` maps five reach values to two kernels). Sweep by the POST-ROUNDING value and note the real step count.
    - The sd-cli mask does NOT preserve the outside region (whole image re-decoded through the VAE); the app MUST composite back through the mask. Enforced by: `check:sdcpp:day`.
    - Success depends on object type, not size; the button promises only "replace this area with something".
    - Judging "good vs garbage" is for human eyes; a machine threshold that failed on a new case is removed, not loosened.
    - Enforced by: none for the step-count rule.
55. **A model cache keys on exact pixels and session.** Colour applied before Restore changes the model input; the exact-pixel cache has a cap, key and reset, and never reuses an old tensor. Cache-hit numbers do not cover colour-changed or cold-load cases. Enforced by: `check:restore:cache`.
56. **Preview and export detect masks on the SAME image — for recipe ≥ 2; deliberately not for recipe 1.** Under recipe (`pipeline_version`) 1 export rebuilds masks from the frame after colour + denoise + restore, so every mask-consuming stage differs between the doors (up to 63.67/255 on a real recipe). From recipe 2 the doors are bit-identical at the same size. The recipe-1 gap survives only in saved photos not upgraded («Nâng cấp», "Upgrade") — the promise that an old recipe exports as before (§C-57). A gap no gate watches can grow unseen. Enforced by: `check:motcua` (`test_duyet_sao_xuat_vay.py`: `Session.render` ↔ `_render_full`, threshold 0.002 mean / 2.0 max for `fast`↔`exact`) · `check:vamun` (`test_cong_tac_va_mun.py`).
57. **The recipe version is data.** `pipeline_version` enters every policy-dependent cache (GeomCache, PortraitCache, skin memo, warp, clamp ledger). Missing field = recipe 1; new photos use `PIPELINE_VERSION_CURRENT`; old photos change only through an explicit Upgrade with Undo/Redo. Any intentional pixel change needs a new version, not only reordering (recipe 5 changed Face Size background support, recipe 6 the Head Pose branch choice). Proven pixel-identical optimisations need none. Contract bug fixes still need an old/new control. The recipe version is independent of the app version. Detail: `WS-RETOUCH-ANH.md` §4. Enforced by: `check:phienban`.
58. **A metric added to the summary table is classified in the same change.** The corpus loop compares only keys in `baseline.WORSE_HIGH` or `WORSE_LOW`; any other key is collected and printed but never compared. Enforced by: `check:corpus:dieukien` (pins `iris/teeth_follow_px_med` only). Open: `bench/corpus/baseline.py` still skips unclassified keys silently.
59. **A memo key carries EVERY constant that shapes the field.** Otherwise A/B tests of a constant return the memoised field and "prove" it has no effect. Enforced by: `test_headpose_hop_dong.py` (`check:engine:nhanh`) flips `SKIRT_REACH_MARGIN` mid-process and requires a change. Other memos have no such test.
60. **Every negative test case carries an OBSERVABLE reason** ("mouth closed", "dark gap, no teeth"), not just a 0. A broken tool and an empty photo print the same 0, and a guard can freeze a bug into "expected" (MK-02: `teeth_mask()` used a full-frame area threshold on a face crop, and `tests/test_makeup_teeth.py` listed the failing photo as "mouth closed"). Fixed: `demo_train_25` is a positive case (`check:rang`); crop-based threshold in §D.
61. **"Allowed" tables do not imply "meaning" tables** (HAIR-01, `app/src/lib/types.ts`). Four independent tables:
    - `MASKABLE_GROUPS`: effect groups that grow a brush button (nine). It does NOT mean "has a brush": Protect has a standalone `BrushBar` and is not listed.
    - `ORDERED_MASK_GROUPS`: ordered add/erase semantics, `{protect, cleanup}`.
    - `MASK_GROUP_SECTION`: the panel section a group's strokes belong to.
    - `localmask.PROTECT_SCOPE` (Python): groups the Protect brush multiplies by `(1 − P)` (five).
    - On an effect brush, "erase" means "no effect here"; on `cleanup` it means "not stray hair, keep it". Mask-edit vs effect is decided by ID: `MASK_BRUSH_LABELS[id]` (`panels/Group.tsx`), `ORDERED_MASK_GROUPS.has(group)`, `CLEANUP_GROUP`/`PROTECT_GROUP`. A second mask-edit group updates all three: label, overlay guidance, `ORDERED_MASK_GROUPS`.
    - Detail: `WS-RETOUCH-ANH.md` §7. Enforced by: `check:retouch:baove` BV-01a (every brush group plus Protect has a tab) · BV-01e (`ORDERED_MASK_GROUPS` is exactly `{protect, cleanup}`).
62. **A relative gate answers "where is brightest?", never "is it here?".** Add an ABSOLUTE gate anchored to a physical reference in the same photo. MK-03 sclera: the percentile gate lit the slit of a squinting eye; the second gate `Lref ≥ san · L*(face skin)` asks whether the spot is as bright as a white reflector under that face's light. Gate 1 picks the place; gate 2 decides if it deserves the name. Enforced by: `check:mat` test_9 (a real squinting eye).

69. **Slider tables are generated; declare sliders only in forms the generator resolves** (HM-RT-15, `app/scripts/retouch/sinh-thanh-cong.ts` → `app/src/lib/thanhCong.sinh.ts`). Additive paste needs each slider path and clamp, analysed from panel code without running it. Allowed forms: literals, file-level constants, and `.map()` over file-level object arrays, string-literal arrays, or panel constants imported from `lib/types` (e.g. ``BW_CHANNELS.map((ch) => ({ path: `bw.${ch}`, … }))``). Anything else lands in `KHONG_GIAI` (not additive) or makes the script refuse. After changing a slider, and after every merge, run `npm run sinh:retouch:thanh-cong` and commit the output in the same change; never hand-edit it or add a second table. Enforced by: `check:retouch:dan-tuong-doi` (`--kiem`: disk file ≠ panel code ⇒ fail).

---

## D · Thresholds with a basis — re-measure before changing, never guess

*Other §D items live in `BAY-FAST-CUT.md` · `BAY-NATIVE.md` (lookup: `BAY-VA-BAT-BIEN.md`).*

| Threshold | Basis |
|---|---|
| **Anti-fold safety factor 2.2** | Folding starts when the transition band is narrower than 1.5× the displacement; the warp field adds its own slope. 2.2 gave 0 mask-induced folds on 4 images × 40 sliders; 1.5 did not |
| **Band width is not an aesthetic constant** | It depends on the amplitude being pulled; fixed rules ("0.15 IPD", "3× amplitude capped at 0.15") fail when an occluder sits at the strongest warp. Closed loop: widen until the mesh is healthy, at most 4 rounds, then clamp the slider and report it in the UI |
| **Measure amplitude at the occluder edge** | It differs 1.6–4.2× from the image-wide maximum; the global number makes the band too wide, and a wide band eats face amplitude |
| **Protection floors: neck 0.12 · ear 0.15** | Deliberate: a pinned region next to skin opens a gap when the face slims (`protect.py` header). The hair layer (`HAIR_FLOOR` 0.08) was removed because it made the outline jagged; Boss accepted hair moving with the face (§B). Constants in `protect.py`: `NECK_FLOOR` 0.12 · `EAR_FLOOR` 0.15 · `BROW_FLOOR` 0.30 · `LASH_FLOOR` 0.35 · `CAVITY_FLOOR` 0.15 · `BG_SEG_FLOOR` 0.25 |
| **Band width cap 0.26** | Without it a strong slider widens the band until the mask protects nothing. A fold risk that machines detect beats an empty mask nobody sees |
| **Face measurement for rotation/eye alignment at 1024 px** | 512 px errs 0.32°, 1600 px 0.72°, 1024 px 0.03–0.07°. This keeps preview and export at the same angle |
| **Rigid-object threshold 0.50** | 0/28 false alarms on hands, hair and background (43 regions) |
| **Control-point cap 149 (`reshape._ANATOMY_BUDGET`)** | `ms = 0.343·n − 3.6` on the fixed 192² MLS grid ⇒ 149 points ≈ 47.7 ms, inside the 50 ms frame budget; above it `anatomy.build` thins evenly. `test_anatomy_bat_bien.py::test_tran_149_diem` (`check:engine:nhanh`) passes `budget=149` directly, so it does not pin the constant itself. Groups that cannot thin are listed in `LEDGER_OVER_BUDGET` (`test_reshape_all.py`); `eye_symmetry` 166 is a named exception (`WS-RETOUCH.md` §4.2) |
| **Protection constants are calibrated** | Lowering one ear threshold to 0.02 once cut the cheekbone slider to 0.41 effectiveness. Do not retune them for another problem; add a separate multiplier |
| **Face-warp amplitude is an aesthetic cap, not a technical limit** | Consumer apps allow 20–30 % of eye distance; this app does not. The cap is `anatomy.SPEC[…].max_disp` at ±100 (the warp reads it, not `reshape.SLIDERS`): contour 7–14 % IPD, features mostly 1.2–5.5 % (`brow_height` 10 %), rotations 3–8°. `test_anatomy_bat_bien.py` (e) pins "full pull = `max_disp`". The `amp` of `reshape.SLIDERS` is read only by `protect.slider_amplitude` (default band width) |
| **Full ±100 for every face-warp slider** | No special caps for "fragile" sliders. One engine clamp: `reshape._KEP`, generated from `ReshapeParams` (all `anatomy.SPEC` sliders + 3 Head Pose), ±100, `symmetrize`/`eye_symmetry` 0–100, applied by `normalize_params()`; every clamp is reported by `normalization_diagnostics()` (meta `reshape_normalized_values` of `/preview`). The geometric `np.clip` in `anatomy`/`headpose` matches `_KEP` exactly and only fences callers that bypass it. Gates: `test_reshape_safe_limits.py` + `test_anatomy_bat_bien.py` (h) (`check:engine:nhanh`). Geometric clamps follow §A-8: never silent |
| **Design layer upscale ≤ 2.0×** | Text-edge width grows 1 % at ×2.00 (invisible), 4 % at ×2.56, 12 % at ×4.00, 15 % at ×5.12 (visible). Runtime order (`components/design/xuat.ts`): native size → bands 2 → 4 → 8 (`BAND_COUNTS`) → stop and report. There is no upscale step, and engine `design._resize_rgba` accepts any factor; anyone adding one caps it at 2.0× |
| **"Screen matches file" gates G1–G7** | Baseline plus margin: IoU(α≥128) ≥ 0.980 (0.9864) · `mean\|Δα\|` ≤ 3.0 (2.03) · `p99\|Δα\|` ≤ 70 (56) · composite `mean\|Δ\|` ≤ 5.0 (3.43) · block shift ≤ 0.60 px · error slope over 10 text columns < 0.10/column (glyph-advance drift) · coverage within ±3 %. Contract of `engine/tests/test_g1g7_man_hinh_khop_file.py` + `g1g7_browser.js`, run when the Design export path changes (browser data in `engine/config/design/`, outside git; missing ⇒ exit 2). Not a runtime check; a failure blocks shipping that change |
| **Default export: long edge 2560** | ~11× lighter than the original, above the 2048 social-media cap, fills most of a 4K screen; 3200 costs 50 % more bytes for resolution no platform keeps. Boss: files need not be heavy; full quality is an explicit export option |
| **Wrinkle LaMa constants** (faces with real wrinkles, IPD 203) | `_LAMA_SOFT_THR = 0.60` (the deepest grooves have `soft0` ≥ 0.94; 0.60 keeps the groove body) · `_LAMA_DEPTH_THR = 0.10` (grooves 0.115–0.352, skin p50 0.002–0.013) · `_LAMA_MIN_SPAN_K = 0.10·IPD` (0.12 loses the deepest cheek groove). A cell is rejected when Frangi on the mask ring + 7 px is above 0.95× the frequency path at level 100 AND over +4.0 Σridge; 8.0 was tried and rejected (knife-edge) |
| **Viewer "rendering" chip after 400 ms** | Round trips at 1600 px on a 45 MP image run 21–126 ms for most groups, 273–313 ms for face warp and 523–655 ms for all 7 groups (table in `Viewer.tsx`). 400 ms keeps ordinary sliders silent; 180 ms made the signal flicker |
| **Colour-drag LUT: two absolute 33³ cubes, `out = After + k·(f_new(Before) − f_old(Before))`** | 107 811 bytes per step, engine 6–15 ms, no inversion or cache. Reversing a clamped operation, the old relative `f_new ∘ f_old⁻¹` gave mean 19.7 · p95 94 · cast 76/255; two cubes give 3.1 · 11–15 · 8.5 (the JPEG noise floor). A finer grid cannot recover clamped data. Gates: `engine/tests/test_lut_keo.py` (math); `check:lutkeo:lop` LOP-2 (exactly two 3D cubes in the app) |
| **LUT layer warms up 400 ms after the sharp frame** | The first colour drag of a session caused a 305 ms rAF gap (WebGL2 context, shader, image load); 400 ms stays clear of the adapt-on-release beat (~200 ms) |
| **`LUT_NGUNG_MS` 600 · 3 s pause after a LUT error · the LaMa quiet gate (1.5 s) opens at once on the `chot` frame** | 600, not 250 (`SETTLE_MS`): each sharp colour frame pulls the whole portrait chain. 3 s lets the engine recover. Colour drags no longer render, so the 1.5 s wait was pure latency; a sharpen frame with the hand down, or a POLL pass, does not open the gate. Gate: `engine/tests/test_chot_trung_o_treo.py` (quiet gate); 600 ms and 3 s are not pinned |
| **`_TEETH_MIN_AREA` 0.0008 IPD², on the crop after the Lab gate** (MK-02) | The gap between the smallest positive (`demo_train_25` 0.00111) and the largest negative (`demo_train_1` 0.00038); margins 1.38× and 2.09×. A value measured on the full frame (a base > 2× different) left the gate empty; state the base when changing it (§C-60). Gate: `check:rang` (test_2 · test_2b) |
| **`makeup_eye_sclera_floor` 0.45, the absolute sclera gate** (MK-03) | Ratio `Lref / L*(face skin)`, robust to exposure. Real sclera 0.615–1.893, squint slit 0.237–0.284 (15 faces). Never use it to replace the relative gate: sclera and iris L\* bands overlap (§C-62). Gate: `check:mat` (test_9 · test_10) |
| **`PROTECT_FEATHER` 0.5 × stroke radius, feathered outward** (MASK-01) | A hard edge leaves a one-pixel step (+0.41 → +1.72/255) and a grain-free disc; feathered, it spreads +0.07 → +0.98 over ~11 px. Outward, because a symmetric blur shrinks the core and half-protects a mole's edge. Gate: `engine/tests/test_protect_brush.py` |
| **`ADD_DENSITY_ZERO` 0.60, the `strand_gate` of the stray-hair mask brush** (HAIR-01) | The knee of the keep-strand curve: 0.80 → 65 % · 0.60 → 57 % (chosen) · 0.40 → 11 %. Without the gate a default stroke along the hairline changes 46 008 px (peak 232.3/255); with it 8 763 px (113.8/255). Gate: `engine/tests/test_hair_mask_edit.py` |

---

## E · Tried and made worse — do not repeat

*Other §E items live in `BAY-FAST-CUT.md` (lookup: `BAY-VA-BAT-BIEN.md`).*

1. **Running the anti-fold fence twice** (before and after protection): 0/16 failures became 4. Two fences in series fight.
2. **Pasting the original object back after warping** instead of multiplying the mask: seams and a doubled ghost (the error is geometric, not an edge), and it breaks "sample once".
3. **Normalising amplitude peaks to fit the acceptance set:** factors up to 6.9× and more hair/background drag. Never tune the solver on the holdout.
4. **Separating hair from wrinkles by orientation (±45°):** spread across images rose from 7.1× to 14.2×. Use depth (wrinkles 2–8 levels, hair/lashes 15–40).
5. **Whole-face median as the comparison base:** with side lighting the dark half is discarded and the measure drops to 0.
6. **MAX of brush dabs instead of their sum:** the max of two off-centre vector fields is discontinuous → 7 766 folded pixels; the sum gives 0.
7. **A fixed YCrCb range as the skin filter:** a yellow hat brim became "neck"; a blue cast silently lost 72–75 % of the face mask. Face skin now comes from models; YCrCb is only the last fallback (`masks.skin`, floor 0.25) and a filter multiplied by the model gate in `masks.body_skin` (without `field` it is pure colour again). Guard: `test_bat_bien_du_an.py` (`check:engine:nhanh`), model path only.
8. **The face parser as the body-skin gate:** it returns 0.000 in the neck core, so the neck slider does nothing on any image.
9. **LaMa on CoreML:** 3.4× slower (621 graph partitions; transfers eat the gain). Stay on CPU.
10. **Inpainting the full frame:** 7–35× the cost of a crop, same result.
11. **Benchmarking by mutating parameters in place:** false cache hits, fake "0 ms". Build new parameters every frame.
12. **Parallel preview renders:** 4 at once took 444–483 ms each vs 281 ms alone; numpy/OpenCV already use every core. Rule: §I-1 (`check:dua`).
13. **`INTER_LANCZOS4` for Design layers:** 2–3× slower and worse alpha error than cubic (lanczos rings on text edges). Use `INTER_CUBIC`.
14. **The face parser to detect occluders:** it calls a finger on the cheek "skin" at 0.80 — confidently wrong, worse than silence.
15. **Subject matting (BiRefNet) to detect held objects:** alpha 1.00 on every object, hand and hair — it answers "subject or background", not "which part" — and takes 6.5–24 s. Excluded from every preview path.

**Speed directions closed by measurement** (end-to-end drag path):

16. **Lower JPEG quality or another format.** Encoding is 2.2–2.4 % of a frame; q60 saves 0.5 ms at a visible cost, PNG is 20–35× slower, raw BGR moves 4.9 MB instead of 221 KB.
17. **Optimising the transport.** It is 0.4 % of a frame (0.65 ms loopback round trip).
18. **Draft size 900 → 700.** Saves 12 ms, loses a third of the pixels, and the MLS solve does not shrink with size (`mls_grid` fixed 192²: 220.3 ms preview vs 249.7 ms export for 26× the pixels). Skin/Face-warp drag frames now use the interactive 0.62× frame on a 128-grid draft session (§I-11).

**Parallelisation directions closed by measurement** (conditions in §K10):

19. **Horizontal bands for the colour chain.** Never bit-exact (the error floors at 0.447/255 from `BORDER_REFLECT`), only 1.29–1.48× faster at that overlap, and 8 bands are slower than one. `Session.render` uses under 2 of 10 cores because most operations are single-thread numpy; run a whole operation on the GPU or independent stages in parallel instead.
27. **Relative colour-drag LUT `f_new ∘ f_old⁻¹`:** a clamping `f_old` loses information (cast up to 76/255). Fix: two absolute cubes on the original (§D). Test a clamping transform in both directions. Locked by `engine/tests/test_lut_keo.py` + `check:lutkeo:lop`.
28. **Loosening the teeth-mask Lab gate to rescue a missed case (MK-02):** it brightened a dark mouth gap (Δ 17.6–19.4/255). When a gate misses a positive, first ask whether it misses for the right reason (here the area gate, §D). Locked by `check:rang` (`test_makeup_teeth.py` `test_2` · `test_2b`).
29. **Sclera mask = parser eye class minus the iris disc (MK-03):** EasyPortrait `EYE_L/R` peaks on the iris and is 0 on the sclera. As in items 8 and 14, a class name is not its meaning. Fix: build the iris disc from landmarks and subtract. Locked by `check:mat` (`test_makeup_eye.py::test_2_sclera_mask_is_defensible`).
30. **Lowering stray-hair reach 0.025 → 0.020/0.018 (RT-02):** impossible, because `_odd(160 × w)` maps both to the same 3 px kernel (§C-43), and unwanted, because 0.025 wins on both rulers. The result of RT-02 is "change no constant" — an answer, not pending work.

> GPU/CoreML candidates measured and rejected on M5 Max (LaMa on CoreML, GaussianBlur on mlx, `topology_guard`, remap): §K13.

---

## G · Frozen decisions — do not "fix" them

**Glasses frames are treated as a held object — deliberately.** Boss: glasses must not bend; a bent frame is obvious and
cannot be repaired later. Accepted cost: on images with glasses the **Brow** and **Temple** sliders are weaker and asymmetric
(1.1 % to 29 % on one image); users pull further. Guard status: the accepted corpus baseline
(`engine/bench/corpus/baseline/baseline.json`, same recipe and metric version as the code; `WS-RETOUCH.md` §4.2) records
this behaviour, and a full run of `engine/tests/test_reshape_regression.py` compares against it in tier 3. The routine gate
`check:reshape:hoiquy` runs `--fast`, which skips tier 3, so no routine gate fails if someone "fixes" this. Boss must change
the decision first, then a new baseline is accepted.

**The eye region never takes the LaMa path — deliberately.** The `LAMA_SAFE` ruling (no inpainting around the eyes) stands;
see the eye-region block in `wrinkle.py`. It is a decision, not an omission. Gate: `engine/tests/test_lama_nep_theo_thanh.py`
(eye sliders barred from LaMa; `run_all` only).

Four decisions of one batch — only item 4 lives here:
1. "Fix the cache before adding features": the "no new models" part is void (models are added on measurements; list:
   `MODEL_SPECS` in `engine/bootstrap.py`, licences in §H); the cache work is done (§K).
2. The worst case clamps itself and reports why — §A-8.
3. Brush strokes are stored per image, not per preset — §C-3 (code lock `SECTION_SCOPE`).
4. **Acceptance: at half the cap the result must be perfectly clean (held object 0.00 px); at the cap, clamping + reporting
   is allowed.** At half cap the closed loop needs 1 round and keeps 86–100 % of the amplitude; at the cap the worst case
   needs 3 rounds and loses 61 %, and the cap is an aesthetic limit, not daily use.

---

## H · Contract zones — architecture may change only with proof

| Zone | Contract |
|---|---|
| `engine/retouch/freqsep.py` | Keep the formula; only pixel-identical optimisations are free, a different output needs its own review. Gate: `test_retouch_parallel_blend.py` |
| Topology tables in `engine/retouch/keyframe.py` (`OUTLINE_IDS`, `SKELETON`, `MESH_EDGES`) | Approved rules; the generator is lost, so they are checked: `test_landmark_coverage.py` group `bang` (`check:cheo-cay`) pins `OUTLINE_IDS` = the `FACEMESH_FACE_OVAL` ring = `KEY_OUTLINE_IDS` (`app/src/lib/keyframeTable.ts`) and within-part `MESH_EDGES` = `KEY_MESH_EDGES`; `SKELETON` is unchecked. Edit both sides; `keyframe.MIRROR` derives from `anatomy.MIRROR` |
| `engine/bench/corpus/baseline/baseline.json` | Replace only through a controlled rebuild, never piecemeal. Gate: `test_baseline_sets.py` (`run_all` only) |
| Green suites (engine tests, `check:*`) | Never loosen a gate to let a change pass. A gate loosened once is no longer a gate |
| `blemish.py` · `makeup.py` · `mascara.py` · `wrinkle.py` | Improvement work is allowed; keep identity at knob 0, the protected regions and old recipes. New code does not mean every quality case is accepted. Identity gates: `check:rang` · `check:mat` · `test_lama_nep_theo_thanh.py` |
| Eight locks of the three-feature work (subject matting, stray hair, cleanup) | Never enable cold BiRefNet in `/preview` or Cleanup-only export · keep `subject_cache_tag`, read-only alpha, generation/revision checks and the two separate locks (`_SUBJECT_INFER_LOCK` ≠ `_SUBJECT_LOCK`) · never key a cache only on `id(ndarray)` · never change thresholds/curves by feel without feedback images and a before/after measurement · never reimplement the features because an old handover says "not done". Gate: `test_strayhair_reach.py` (`check:engine:nhanh`) |
| LaMa branch in `wrinkle.py` | A slider-independent mask → `inpaint_lama.inpaint()` once per cell → memo by (image + mask); the slider only blends; any model failure → weight 0, frequency path intact. Measured rules: ① hollow the core (`low(LaMa) + high(original)` redraws the groove, which lives in the high band) · ② one cell = one whole groove (half a groove makes LaMa bridge the ends) · ③ amount ≤ 50 is the pure frequency path (bit-identical); only 100 applies the full patch × `wrinkle_max_reduce`. Constants: §D. Gate: `test_lama_nep_theo_thanh.py` |
| Data kept out of git (`.gitignore`) | `Demo/Ảnh Raw demo` (~0.9 GB of demo photos) is not reproducible; Boss keeps a private backup. Adding it to git breaks the repo; deleting it loses it. Since 2026-10-06 it lives outside the checkout: restore `Demo/` to the repo root before running the gates that read it; never repoint code |
| `engine/config/presets/` | Boss's saved presets; keep out of git |
| `app/src/assets/face-glyphs/` — 11 icons | Final artwork; do not redraw |
| `engine/tests` regressions `ffhq_04979` · `ffhq_15230` | Never delete; never loosen the `texture` / `leak` gates. Gate: `test_retouch_foundation.py` |
| `GeomCache` (`pipeline.py`) | Does the right job; do not "optimise" it away. It is why every bench must change values each frame (§E-11) |

> **Retouch must-keeps:** ① empty preset ⇒ bit-identical image · ② analysis lives in `MaskCache` and is warmed before the
> slider, outside the drag frame · ③ never loosen the texture/leak gates · ④ the `face-glyphs` and `ffhq_*` rows above.
>
> **Model licences** (machine list: `MODEL_SPECS` + `NON_COMMERCIAL_OK` in `engine/bootstrap.py`, guarded by
> `test_bat_bien_du_an.py`; `models/` may hold only listed files; `BAY-CHUNG.md` §C-10: read the model card before declaring a licence).
> `birefnet_lite.onnx` 214 MB, MIT (`SUBJECT`; the full 928 MB model differed by only 0.0022): ~9 s/image on CPU, cached by
> path, runs only when `background.replaces(p)`. `lama_fp32.onnx` (Carve/LaMa-ONNX) 208 MB, Apache-2.0, shared by blemish +
> wrinkle via `engine/retouch/inpaint_lama.py`: `CPUExecutionProvider` only (§E-9); a first real preview ~13.2 s, later
> drags on the memo 41 ms.

---

### H.1 · Additional Retouch invariants

- **Schema and cache move together.** Classify a new geometry field in `DOAN_PORTRAIT` and update the fingerprint; a stale
  fingerprint pushes the group into the key prefix and Reshape drags lose the interactive frame. Keep the drift detector.
  Gate: `test_cache_key_fields.py` (`check:engine:nhanh`, `schema_drift == []`).
- **The basis cache holds only invariant data.** `freqsep` hashes every source byte + size/dtype/IPD/filter parameters; an
  entry is ≤ 24 MiB in `MaskCache`; crops > 8 MiB are not kept; RAM is counted and released by the same owner; the schema
  metadata cache holds ≤ 128 classes; never memoise mutable params. Gate: `test_retouch_parallel_blend.py`.
- **The same topology branch is not the same pixels.** Recipe 6 uses the canonical Head Pose flow at every size with the
  real-size guard; recipes 1–5 keep the old path. Measure 900 / 1600 / export with the same landmarks (branch, fold/quad,
  amplitude, residual); never weaken the force to reach 0 folds. Gate: `test_headpose_hop_dong.py`.
- **Occluded regions are not pull targets.** Do not improve the p25 contour by pulling hats, hands or held objects; an
  independent reviewer classifies points, and unclassified points may not be called occluded.
- **Feature names must match capability** (Iris Detail is not AI reconstruction; a sample face's colour is not look
  transfer). Every new amount is identity at 0.
- **N30 composites model output back:** outside the mask/source box pixels are exact at the working size (not proof of a
  seamless border); the result is a separate image with Save/Discard and edge/colour warnings. Gate: `check:sdcpp:day`.
- **Both readers of `analysis.spots` get the same filtered list:** the face loop (`blemish.remove`) and the pre-colour cluster
  patch (`blemish.va_cum_lon`, recipe ≥ 2) both take `spotpick.filter_spots(…, spots_off, box, frame_hw)`, or the preview
  keeps a spot Boss disabled while the export patches it. Test with `quality='exact'`. Gate: `test_spot_exclusions.py`.
- **Print soft-proof only inspects.** The screen profile (`store/softProof`) never enters `RetouchParams`, undo, presets or
  export; `/icc/proof` is read-only; `/album/pdf` without `icc` is byte-identical to the old path. Gate:
  `check:retouch:album:icc`.
- **Design Merge Down keeps the visible image or refuses.** One decision (`designCay.lyDoKhongGop`) drives button, menu and
  `mergeDown`; vector merge only when pixel-identical, otherwise bake both layers into one image at opacity 1, Normal; one
  undo step. Gates: `check:design:layerpro` block E · `check:design:layerpro:that` P9 · `check:design:gopben:app`.
- **App-generated images (`blob:`) get a file on disk before entering the document** via `/import`
  (`assetLibrary.giuAnhSinh`/`giuAnhCuaDoc`). `fetch` does not throw on 404 and `fetch('')` returns the app HTML with 200, so
  check `r.ok` + a real decode (`giaiMaAnh`); Tauri 2 `convertFileSrc` encodes the leading `/` as `%2F`, so decode only after
  the URL slash (`lib/designSession.ts`). One undecodable embedded image ⇒ `.retouchdesign` does not open and the error names
  the layer. Gates: `check:design:layerpro:that` P10 · P11 · `check:design:gopben:app`.

---

## I · UI invariants — the easiest part of the app to break

*Other §I items live in `BAY-CHUNG.md` · `BAY-FAST-CUT.md` (lookup: `BAY-VA-BAT-BIEN.md`).*

1. **At most one preview render in flight.** Consequence of §E-12. Queue depth 1; a queued job re-reads parameters when it starts. Gate: `check:dua` (SONG-01, peak pending ≤ 1).
2. **Cancelling does not stop the engine** (`/preview` has no engine-side cancel; closing the socket only skips drawing). Use `cancel()` only when the result is useless (image changed/removed/reopened, leaving the screen, opening Export) and for the 8 s `TIMEOUT_MS`. The only other aborts: a background job yields to a real frame (`abort('nen')`), and the LaMa wait loop (`abort('lama')`).
3. **While waiting, never clear, blur, spin over or skeleton the image.** The old image stays until the new one arrives. Only three signals: a small chip top-left after 400 ms (§D) · slider numbers update instantly · a screen-reader message using the same translation key as the chip (`check:chip:ban`).
4. **Zoom never calls the engine.** The proxy size is part of the session cache key (1600 → 1200 cost 741 ms and a session slot). True 1:1 inspection requests a tile at native resolution (`WS-RETOUCH.md`).
5. **Warm at most one neighbouring image.** Warming 3 evicts the open image's session.
6. **After saving the Control Center, read values back from the engine and drop live preview sessions.** The engine clamps and rounds (`ControlCenter` shows `result.values` and names clamped knobs); `Session.__init__` snapshots tuning once, so `invalidateSessions()` + a new preview are required (`App.tsx` `onSaved`).
9. **A broken engine and an unreachable engine are different screens.** If it answers but lacks components, list exactly what it reports missing, with the exact fix command. If it does not answer, list nothing — guessing is lying. An engine ↔ UI version mismatch blocks entirely. Gates: `check:engineupdate` · `check:gallery`.
10. **The frame must not jump.** With no image selected the panel stays, greyed, with one explanatory line; a vanishing panel shifts the frame 360 px. Same reason as "the brush button dims, never hides". Gates: `check:download:row` · `check:minimax:layout`.
11. **Evoto-style slider policy (Boss decision): four groups, four behaviours — do not unify them.** Boss: keep the image sharp
    while dragging and adapt on release, except colour, which is realtime.
    - **Wrinkle · Blemish · Heal · Tone (+ Liquify) = adapt on release** (`ADAPT_ON_RELEASE_GROUPS`): no request while
      dragging, the pre-drag image stays sharp, release = exactly one sharp frame (these inputs drive LaMa/heal inference).
    - **Skin + Face warp = live drag** (`LIVE_DRAG_GROUPS`): later steps overwrite the depth-1 slot, so the next frame always
      carries the newest value. Drag frames (`chot: false`) are interactive 0.62× frames (`WS-RETOUCH-ANH.md` §3.2), always
      labelled "refining"; a 250 ms pause or a release ⇒ a sharp frame. Temporary frames never become a LUT base or enter the
      cache; without anchors or a warm session, fall back to the sharp frame, never build a session on the drag path.
      Gates: `check:dua` SONG-01..03 + TUONG-01..08.
    - **Colour = 33³ LUT cube while dragging, sharp frame on pause** (`lib/lutKeo.ts`, §D); without a usable LUT, sharp frames.
    - **Every other group = sharp frames**, paced by debounce + one request in flight.
    - **No opt-in draft tier.** `retouch.draftMax` and the `draft` field of `/preview` are removed; the engine draft session
      remains because the interactive frame uses it.
    > **"The hand paused" is decided by `SettleGate`** (`lib/draftTier.ts`, `SETTLE_MS = 250`). Guard:
    > `check:retouch:settle` replays the contract on the real class with a virtual clock (fixed + seeded random traces; wrong
    > variants must be caught). A browser pane throttles timers, so there only the order is checkable: the last request of
    > every chain must be a sharp frame.

---

---

## J · Measuring tools — in `engine/bench/`

| Tool | Measures |
|---|---|
| `px_capture.py` | the 0-differing-pixels invariant: capture and compare two runs |
| `time_drag.py` | drag time on a two-face image; build NEW params every frame or the cache hits falsely (§E-11) |
| `profile_drag.py` | per-slider time split — the ruler for GPU decisions. Its header block «BA PHÁT HIỆN» (near line 64) is stale: `reshape.displacement` no longer reruns at 232–272 ms per slider. Trust the run, not the header (debt: fix the docstring) |
| `ma_tran_nhanh.py` | acceptance matrix for the «Xuất nhanh» (Fast export) button |
| `do_bien_matte.py` | person-matte edge; defines "no visible staircase" (`w10_90_ipd`) for `matting.refine` |
| `compare_quality.py` | preview ↔ downscaled original between two sizes (same size: `check:motcua`) |
| `vien_lop6.py` | layer-6 edge judge; `--doi-chieu-kho` measures drift between two sizes |
| `corpus/run.py measure --bo104` | everyday 104-image set (~618 s) |

> The project's Python is `engine/.venv/bin/python`. System `python3` has no `cv2` and fails somewhere
> unrelated.

### Four traps for the person measuring

1. A mistyped field in a probe (`p.reshape.v_shape = 50`; real names `v_shape_l`/`v_shape_r`) silently
   creates an attribute that `hasattr` confirms and the cache key (built from `dataclasses.fields`)
   ignores. Look names up with `dataclasses.fields`.
2. `2>/dev/null` hides `Operation not permitted`, so "empty" and "denied" look the same. Missing macOS Full
   Disk Access blocks LISTING a root folder while reading files by exact path and listing subfolders still
   work. Check with one `ls` without `2>/dev/null`.
3. `ps` cannot tell which Python runs (dev `.venv` symlinks to a base Python 3.12; the payload is an `sh`
   shim that `exec`s framework Python 3.12, with no `pyvenv.cfg`). Check with
   `engine/.venv/bin/python -c 'import sys, cv2; print(sys.executable, cv2.__file__)'` (`cv2` from
   `engine/.venv/lib/…`). A dev `.venv` without `pyvenv.cfg` was overwritten into payload shape; `lib.rs`
   uses that marker to detect the installed payload.
4. A long job started with `run_in_background` by an agent that then closes loses its result: run in the
   foreground with a large timeout, batches under ~550 s per command. `.filter(Boolean)` after
   `parallel()` turns a dead agent into a missing one: count and log the `null`s.

State coverage in DISTINCT samples (content hash), never printed rows: an 18-row sweep once covered 5
distinct images (two files shared an md5), and only 2 reacted to the swept parameter. Report separately
how many samples actually react; a silent sample proves nothing.

Parallel-lane infrastructure:
- `ln -s TARGET LINK`, when LINK is already a symlink to a directory, creates the link inside the target
  (once `engine/models/models → engine/models`). Always `ln -sfn`; after each lane batch run
  `find . -type l` in the main checkout — `dong-goi-engine.sh` copies `models/` with `cp -R`.
- The repo path has spaces: never pass it unquoted through `bash -c` (a split path once fed a script
  garbage and left a junk file `/Users/nguyenle/Documents/Code`). Write multi-step measurements as a
  script with quoted variables; a suspiciously fast run or empty receipt folder is a failure sign.

Per-campaign read-only harnesses monkeypatch at run time, never touch a running server, and can be rerun.
A harness cited by code or by this doc must live in `engine/bench/` or `app/scripts/`. Some code and test
comments still cite scripts in deletable campaign folders; open debt in `TRANG-THAI.md` §4.6 (move the
harness, or reword the citation as "measured once on <date>, harness not kept").

---

## K · Buffer and cache-key rules — drawn from six bugs of one class in one week

*Other §K items live in `BAY-CHUNG.md` · `BAY-FAST-CUT.md` · `BAY-NATIVE.md` (lookup: `BAY-VA-BAT-BIEN.md`).*

> K1–K11 are buffer and key rules. K12 (bundle seal, sibling of `BAY-NATIVE.md` §L-3), K13 (GPU on the export path), K14
> (git on a shared tree, sibling of `BAY-CHUNG.md` §O) and K15 (Fast Cut clip fingerprint) sit here because code cites
> their numbers — do not move or renumber them.

### K1 · Keys must be generated from a declaration, never typed by hand

Six bugs of one class in a week, each a hand-built key missing an input:
- `GeomCache._key_of` used a shallow `dataclasses.replace`, so in-place params edits gave false hits
  (hence `_freeze`).
- strayhair memo ignored the effective prior; the wrinkle Q-layer memo ignored the stray-hair mask: stale
  masks.
- `_lop_key` lacked the `lama` flag: a draft tuple served a full frame, LaMa silently lost.
- `_DoanMemo` lacked the GPU label: the export sha changed with the GPU flag.
- `wrinkle._ridge_cached` had no content component although ridge runs after colour/blemish: a colour drag
  hit 8/9 frames with another frame's ridge (22.5/255 error; the effect itself is 26–35/255).

RULE: every segment declares what it READS (`DoanSpec.doc` / `mang_ngoai`), and one helper builds keys
(`khoa_doan`). An undeclared field counts as read by the first segment (everything misses) plus
`_LOG.error`: forgetting is slow and noisy, never fast and wrong. Groups carry a schema fingerprint
(`_schema_digest`); CI runs `doan_key_audit()`; a generated grid tests every field of every group. Gate:
`check:engine:nhanh` (`test_doan_khai.py`, `test_cache_key_fields.py`).
- The key covers the whole tuning table, not a hand-picked list; a missing knob silently renders with old
  values.
- A cache never returns a writable cell's insides: return `writeable=False` arrays (locked before the
  segment runs), or a writable copy when the caller blends in place (`color.apply`,
  `test_color_memo::test_dau_ra_ghi_duoc_va_khong_bi_danh`).
- Never key on `id(ndarray)`; addresses are reused. Hash content or tag the object.

### K2 · The tier (size tier) must be in the key; a process-wide K=1 memo is a trap

`tier = (actual long edge, draft flag)` + label `export`/`tile`. Without it, draft and sharp tiers (and
1600 ↔ 1601, the app's nonce parity bit) evict each other; interleaved draft frames pushed a sharp frame
from 702 to 2 701 ms. Process-wide K=1 memos add up: glancing at image B and back made A cost 5.4–7.3 s
per frame instead of 0.8–1.0 s. Memo cells live per session (same lifetime as its `MaskCache`); memos
independent of image content (grain field, gauss) stay process-wide with K=2 (one sharp, one draft).

### K3 · A "not finished" state must not block the whole frame

`lama_pending` once refused `put` for both GeomCache and PortraitCache: right rule, wrong scope (0 hits in
68 renders; reshape 421.5 instead of 184.5 ms). Fix with a generation number, not a flag in the key (the
flag is unknowable at `get` time). A pending frame still enters the cache under a generation; when the
background result lands, the generation increments and the next pass misses one segment. Order: the memo
settles first, the generation increments after. Gates: `check:lamawait` (`test_lama_wait.py`) ·
`check:preview:memo`.

### K4 · Expensive work runs in the background; the export path waits for it

LaMa (blemish + wrinkle) goes through one background dispatcher: drag frames use Telea, LaMa cells are
applied on poll (~400 ms, cap 30 s), and export/`/tile` wait for completion so the export sha is stable. A
1.5 s quiet period keeps the worker off the CPU while frames render. A transient poll failure stays
silent (no `phase:error`, no error mark, no healthcheck count). Basis: colour drags on a heavy preset went
from 5 472 ms/frame with a 72–78 MB leak per 17-frame drag to 190 ms with no leak. Gates:
`check:lamawait` · `check:motcua` (export waits for LaMa).

### K5 · Cache eviction that slows the app is a bug, not a feature

The first cap-based eviction was 13.9× slower because it evicted the cell the next frame needed. Rules:
- Tier 1 evicts LaMa cells by LRU on a shared clock and keeps the 2 newest.
- Tier 2 touches only non-owner sessions (owner = the draft↔sharp pair of the current drag); evicting owner
  cells recreates the cliff `_CACHE_OWNER_LIMIT = 2` prevents (1 145 ms per mouse release).
- Over the cap with nothing left to evict ⇒ one `_LOG.warning` with the breakdown; never evict the
  dragged session.
- A 1-second valve bounds bookkeeping: `meta_ram()` costs 0.004 ms with the valve closed; a 17-frame drag
  pays at most 2 real sweeps.

Acceptance test for any cache change: render → clear every cell → render → `max|Δ| = 0.0`, on a 1-face and
a 2-face image, plus export sha256 before/after a forced cap sweep. Gates: `test_khung_tuong_tac.py`
(`check:engine:nhanh`) · `test_unify_cache.py` (`run_all` only).

### K6 · RAM ledger: only what is counted can be claimed

- The per-cell ledger total equals `bytesHeld` to the byte, re-asserted on every measuring run.
- Never reuse a name in use: `bytesHeld` means the two frame caches; the new ledgers are `bytesHeldAll`
  and `bytesDem`.
- Only cells under `_SESSIONS` are counted. Four out-of-session cells are reported separately as
  `ngoaiSession` in `so_ram()`/`meta_ram()` (`pipeline.ngoai_session_bytes`: `_TILE_FRAME` 134 MB u8
  @44.8 MP · `_SUBJECT` · `grading._CUBE_CACHE` · `background._DEPTH_CACHE`), not added to
  `bytesHeld`/`bytesDem`. Still uncounted: `_FACES` and the grain-field memo (`core`, cap 2 cells).
- Session numbers: §K10. "Both ledgers match to 0 bytes" is asserted only by
  `engine/bench/do_bytes_phien.py`; no test yet (debt).

### K7 · Segment cutting inside the face loop — mandatory safety gate

Not built yet: the portrait chain still runs each face through the whole chain (`pipeline.apply`,
`for i, face in enumerate(faces)`). Condition for whoever builds it: running each segment over all faces
is bit-identical for one face, but overlapping face crops change the operation order on the overlap. Enable
the segment path only when `len(faces) == 1` or the `_crop_for` boxes are pairwise disjoint; otherwise
take the old path verbatim (allow-list, as for the GPU gate, §G). The interactive frame's "before skin"
anchor already does this (`pipeline.py` block «HỘP MẶT CHỒNG NHAU ⇒ KHÔNG NEO»;
`test_khung_tuong_tac::test_neo_truoc_da_bo_khi_hop_mat_chong_nhau`). The before-colour stations of recipe
versions 2–4 are outside this rule: they change pixels on purpose and follow the recipe version (§A-7).

### K8 · `_GPU_LOCK` — a life-or-death lock, never remove it

Two threads inside Metal crash the process (SIGABRT 134 / SIGKILL 137, «Completed handler provided after
commit call»); `try/except` cannot catch it and nothing is logged. The app can reach it:
`ThreadingHTTPServer` in `service.py`, and `Session._lock` serialises only within one session. With the
lock 5/5 runs survive; without it 3/3 die. The test runs in a subprocess because the crash kills the
interpreter: `test_gpu_xuat.py::test_bon_luong_khong_sap_tien_trinh` (`run_all` only). The lock is a
re-entrant `threading.RLock` (§K13 trap 3); two threads still never enter Metal together.

### K9 · Do not "optimise" what does not change

The Portrait/Geom cut points, R1/R2/R3, reshape's per-size `_Slots` and heal's `_AI_MEMO` (its source is
before colour) are correct as they are. A memo that is bit-exact by construction, when moved into the
backbone, changes only its place and key, never its math.

### K10 · RAM budget is counted in bytes, and the cost of one cache miss

> Quote every K10–K11 number with its conditions (§B): `demo_train_36.JPG` (44.8 MP), 1 face, real server
> path (`RetouchParams.from_dict` per frame, `Session.render`, `GeomCache` on), full 8-group preset with
> crop 2.5°, vignette, sharpen 30, grain 20, denoise 20, a different value every frame (same values hit
> `GeomCache`, §E-11). Timings dated 2026-08-04 are min over 7 frames (lower bounds), M1 Pro 16 GiB, load
> 3.4–7.8 on 10 cores.

- One f32 BGR frame is 20.44 MB @1600, 6.45 MB @900 and 537.0 MB at 45 MP. Hard rule: no node caching when
  `w×h > 4 000 000` (`reshape.MEMO_PREVIEW_PX`); block such entries at the door.
- Re-measured 2026-09-08 on M5 Max 128 GiB, steady state after 7 frames: one 1600 session = 353.3 MB, one
  900 session = 160.7 MB (@1600: masks 188.24, `_omemo` 94.63, segment cells 135.5, portrait/geom/source
  20.44 each). Positive control (required, `BAY-NATIVE.md` §C-39): a second session adds 335.0 MB @1600; the empty ledger
  reads 0. So two sharp sessions (688.3 MB) already exceed the 480 MB cap. `npm run check:hub:soram`
  blocks re-quoting stale numbers (221.58 MB, and the old "67.6 MB per session").
- Budget in bytes, not cells: counting cells caused the LRU cliff (§B), and one cell ranges 160.7–353.3
  MB. Sum real `nbytes`, de-duplicated by base buffer (`_reshape_caches` shares `bgr`'s buffer).
- Pin the working set: the open image's sharp and draft sessions are never evicted. Eviction order: nodes
  → `_geom` → `_reshape_caches` → draft session → sharp session → never the pinned one.
- One miss costs 3 403–4 664 ms sharp @1600 and 2 982–3 355 ms draft @900 (2026-08-04) — the reason §K5
  keeps the 2 newest cells.
- `_SESSIONS` was FIFO: a hit did not move the entry, so A → B → A evicted A. `move_to_end` on every hit
  (`pipeline.py`) fixes it; keep it.

### K11 · Prefix cache: what it saves, and the groups it can never save *(2026-08-04, K10 conditions)*

- Cutting at the dirty node is bit-exact (`max|Δ| = 0.0000`, 8/8 cases, end to end). It saves 41.8–198.1
  ms @900 and 122.7–529.1 ms @1600; the best cut is after `makeup.apply` (Reshape drag 275.9 → 77.8 ms
  @900). Measure end to end: summing suffixes under-reports by 5–14 ms.
- It cannot help colour groups (Camera Raw, Levels, Curve, HSL, Selective, Grading, Calibration): they
  dirty the second node (Exposure still pays 193.7 ms @900), and `heal` sits before colour. What remains
  is cutting work inside the colour node, where colour-space conversion is ≥ 22 % (lower bound);
  re-measure before promising a number. Recipe versions 2–4 added three before-colour stations
  (`pipeline.py` «… TRƯỚC MÀU» blocks), so re-measure this group list before relying on it (§B).
- Hashing the image loses: `blake2b` costs 22.0 ms/node @1600 and 610.4 ms at 45 MP, while `==` on the
  params tree costs 62.2 µs. `hash(dataclasses.astuple(params))` raises `TypeError` (several groups hold
  lists). Keys use version numbers generated from `fields()` (§K1). Also from §K1: memos that run after
  colour/blemish need a content component, and keys hold deep copies.

### K13 · GPU on the export path — three flags, three different contracts

> Conditions: M5 Max (18 CPU / 40 GPU cores, 128 GB), macOS 27.0, OpenCV 5.0.0, numpy 2.0.2, mlx
> 0.29.3, a 44.76 MP photo, heavy preset (denoise, sharpen 30, grain 20, vignette −25, crop 2.5°), one clean
> process per run (a warm second run is falsely 37 % cheaper). Seconds are noisy; sha and max|Δ| are not.
> Do not mix with `engine/bench/GPU-PLAN.md` (M1 Pro).

The flags differ in bit-exactness, not speed (read in `reshape.py` on every call):

| flag | path | GPU bit-exact with CPU? | default |
|---|---|---|---|
| `RETOUCH_GPU` | preview only — `mls_rigid`, colour chain | no (9.8e-4 px · 0.74/255) | off |
| `RETOUCH_GPU_XUAT` | every path incl. export — `masks._ellipse` | yes, max\|Δ\| = 0 | on |
| `RETOUCH_GPU_MAU` | every path — colour chain | no — node 0.74/255, export file up to 168/255 | off |

Rule: a GPU node may touch export only if it gives the same bits as its own CPU fallback. Then preview
equals export, a machine without mlx gives the same image, and the GPU label needs no memo key (§K1).
Anything else, however small, breaks "same image + same preset ⇒ same file on every machine", which only
Boss may waive.

A node's margin is not the file's margin: thresholded detectors downstream (blemish, strayhair, ridge
p95) can flip on a 0.7/255 input shift. With `RETOUCH_GPU_MAU=1` one delivered file differed by 168/255
in a single 35×23 px cluster (a bright strand kept on one machine, removed on the other). Every flag
touching export needs a max|Δ| table on the file plus the largest connected cluster. Known amplifiers:
`np.maximum(G(3σ)−G(σ), 0)`, the `ref >= 0.02` branch on `ref = p95(band)`, `/(ref − floor)`; node
numbers only pick candidates.

Accepted trade-off: the default-on patches (`_ellipse` f32, `_gblur` pyramid) change export pixels by at
most 2/255 on isolated pixels (largest cluster 1–2 px) for 10–49 % faster export.

Traps paid:
1. `masks._ellipse` ran in float64: `np.radians` returns an `np.float64` scalar that promotes f32 math
   (NEP 50). Casting to `np.float32` gave 2.11–2.15× with no GPU. Grep hot paths for `np.radians`,
   `np.cos(`, `np.percentile`. Locked by `test_gpu_xuat` (f32 clause).
2. Downscale-blur-upscale without edge padding drifts 172/255 at the edge. Pad 4σ with `BORDER_REPLICATE`
   to a multiple of k before downscaling (≤ 0.0773/255). Locked by the `_gblur` part of `test_gpu_xuat`.
3. A non-reentrant `_GPU_LOCK` hung a measuring script for 20 minutes; it is now `threading.RLock()`, and
   the lock-removed mutant still dies 3/3 (134 SIGABRT · 139 SIGSEGV).

Gate: `engine/tests/test_gpu_xuat.py` (bit-exact GPU≡CPU · f32 · flags off change nothing · silent CPU
fallback · four threads in a subprocess; `run_all` only).

Dragging during export: one `_ellipse_gpu` call on a 33 MP face box holds the lock 65–103 ms. Masks use
the GPU only above a 4 MP grid, and preview size is clamped to `PREVIEW_PX_MIN 1600 … PREVIEW_PX_MAX 2600`
(`clampPreviewPx`), so a large screen and a close-up face can put the settle frame in the lock. Harmless
while `_ellipse` is bit-exact and `RETOUCH_GPU` is off. Before enabling `RETOUCH_GPU` for preview, raising
`PREVIEW_PX_MAX` or lowering the 4 MP threshold, re-measure drag latency at 2600.

RAM: nothing stays resident on the GPU; every mlx function calls `mx.clear_cache()` in `finally` (a miss in
`color_gpu.doan_camera_raw` once left 6.21 GB cached after one 45 MP pass). RSS does not show Metal
buffers: report `get_active_memory`, `get_cache_memory` and `get_peak_memory`. Debt: `reshape._mls_gpu`
(`RETOUCH_GPU` path, off by default) lacks `mx.clear_cache()` in `finally`; no test reads
`get_cache_memory`.

Promise users ~22–55 s per heavy export (a 90.8 %-face image went 107.4 → 55.2 s).

Not candidates on this machine, do not retry: LaMa ONNX on CoreML (0.80×, 32.1/255 drift; on M1 Pro
3.4× slower, so `inpaint_lama.py` keeps `CPUExecutionProvider` only) · `cv2.GaussianBlur` → mlx conv2d
(0.30×–1.91×) · `topology_guard`, `_occlusion_keep` (sequential loops) · `cv2.remap` (36 ms at 45 MP).

---

## M · Standing product decisions and early survey findings

> Only what still binds behaviour. The old server-side AI tab decisions are void: the AI tab runs locally
> (`WS-RETOUCH-AI.md` §1).

### M1 · Binding decisions — do not reverse them, do not add "safety" on Boss's behalf

| # | Boss's decision | Consequence still in force |
|---|---|---|
| E3 | Liquify has **no protected zones** ("fully free, like Photoshop") | Never quietly add eye/nose/mouth protection (closing block of §A) |
| C3 | Liquify lives in the «Bóp mặt» (face reshape) tab and **stores every stroke** | Presets carry the stroke list; strokes are the truth, the field is a cache |
| C5 | The Design asset library **points at original files**; no copy | A moved file is a missing asset, and the app must **say so** (`lib/assetLibrary.ts`) |
| E1 | Object removal has **two buttons**: quick erase and AI erase | The user knows whether there is a wait; only the AI button shows a timer |
| H3 | The brush follows **drag speed**, not pen pressure | Pressure stays unused; strokes are closed ribbons (`ribbonPathD`) |
| I5 | Painted strokes **stay put** when the face is reshaped | The paint layer sits on top and never passes through the warp field |
| G2 | **One makeup set per face** | Makeup parameters are a per-face array; old single-set presets must still load |
| H4 | Export file name: **user pattern, saved** | `lib/exportName.ts` |
| I6 | **Jumpable history panel**, Photoshop style | Store every step's state, not only an undo stack (`HistoryPanel.tsx`) |
| I1 | **Open real RAW** for exactly `cr2 cr3 nef arw` | See below |

**I1.** Decoding uses `rawpy`/LibRaw (`core._imread_raw`). **Three extension sets must match:** `EXTENSIONS`
in `lib/pick.ts` · `Handler.IMAGE_EXT` in `engine/server/service.py` (folder pick via `/browse`) ·
`core._RAW_ONLY`. A mismatch fills the filmstrip with tiles that cannot open. Gates: `check:raw:doikhop`
(compares the lists from source) · `check:raw:giaima` (decodes one real file per extension). Extensions
LibRaw only claims (`raf dng orf`) join after a real camera file has gone through.

### M2 · Baseline measurements (M1 Pro) — conclusions still in force

- HTTP + JSON costs ~1.2 ms per frame at 1600 px: per-frame engine calls are slow because STAGE reruns.
- Collage cliff: §B and §K10. The session cap is 6, or 4 at ≤ 16 GiB (`ramtran.gioi_han_phien`), so collage
  export renders each cell at cell size.
- LaMa runs only on `CPUExecutionProvider` (§K13).
- Liquify remapping is cheap (M1, C3). The paint layer composites in the browser; the engine merges it only
  at export.

### M3 · Survey invariants

- **`Photo.id === Photo.path === the file on disk`.** Every endpoint (`/preview` `/analyze` `/landmarks`
  `/thumb` `/matte` `/jobs`) takes `path` and reads the file itself. Collage and Blank Canvas documents
  have no path, so they are **hybrid**: the app builds and shows them; the engine merges at export.
- The other survey invariants live in §C-2, §A-3, §I item 1 and §E-12.

### M4 · Hair-edge ceiling of the fixed 1024² matte

`subject.at` upsamples, then refines edges, so strand alpha can never exceed what the model's fixed
**1024²** grid kept (~33 % strand density on the `test_hair_matte` scene). Tiling the model 2×2 costs ~45 s
per image: **rejected**. Shipped: detect strands in the image and **add them with `max`**
(`subject._strand_boost`, reusing `strayhair.strand_core`). Add, never multiply: multiplying is the ceiling.
Three valves are required (flat background by MAD · rim with the background's Lab colour · strands must grow
from the subject), because adding a dark background rim glues it to the subject for good. Test scenes must
place strands inside the band where `matting.refine` works. Gate: `test_hair_matte.py` (`check:engine:nhanh`).
