# Retouch engine rules — image pipeline, caches, Design and gallery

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

## B · Image processing contracts

1. Reuse caches per session or module. Key by content and image dimensions.
2. Generate keys from the full tuning declaration (`khoa_doan`, §K1).
3. Size `reshape._Slots` for multiple faces at preview scale and one slot at full resolution.
4. Apply the session byte budget before admitting a working set. Repeated evictions indicate thrashing (§K10).
5. Measure drag and settle at the actual preview tier before changing scheduling constants.
6. MediaPipe `pts3.z` is regressed. Rotating it mixes depth noise into screen coordinates.
7. Detect at the reference scale and reuse landmarks in preview and export.
8. Evaluate topology at `reshape.GUARD_PX`. Full-size fold counts alone cannot determine shrinkage.
9. Downscaling rounds width and height independently. Convert each axis using its actual dimensions.
10. Additional control points can increase preview/export disagreement. Compare both sizes.
11. ROI and band operations use the full frame as their radius reference and need a margin for spatial filters.
12. Left/right asymmetry is measured in percent.
13. Keep float imagery in 0..1. Scale before integer comparisons.
14. `_l` is the subject's left. Map dataset labels to that convention explicitly.
15. Apply EXIF orientation once to both colour and alpha. `IMREAD_UNCHANGED` requires explicit orientation.
16. Use `core.imread` and `core.imwrite` for Unicode paths, HEIC and Display P3.
17. Blur helpers take kernel size. Sigma is a different unit.
18. A blurred constant mask can differ from 1 by floating-point rounding.
19. PNG stores unassociated alpha. Check compositing on partially transparent edges.
20. A slider goes mute when a field name is one letter off. Match parameter names across the engine, UI and types. Unknown fields are tolerated when opening old presets.
21. Calibrate the low end of power curves on preview pixels so that the first notches have an effect.
22. `_load(max_size)` sets the long edge after orientation.
23. Keep mirrored arc normals outward. Interpolate field vectors in `anatomy._dense_contrib`.
24. Upscale displacement vectors rather than absolute coordinates; respect the half-pixel resize convention.
25. Count inverted quads with `protect.quad_flips` using relative edge vectors and both triangles.
26. Sample protection weights along the contour when a slider shares its region. Check far-hair motion separately.
27. Measure touching strands with twice the per-pixel distance transform; pooled component area/length combines strands.
28. Check detector polarity and density thresholds before changing resolution.
29. `render_file` takes each photo's parameters from `photo["params"]`.
30. Read the job ID from `POST /jobs` and subsequent state from the event stream.
31. Assign the replacement preview image before revoking its old object URL.
32. Persist uploaded assets by engine ID. Page-local blob URLs expire.
33. Render user text through Fabric/canvas. When serialising SVG, use XML DOM nodes and `scrubXmlMarkup`.
34. Filter invalid XML control characters via `sanitizeForXml` and scrub the serialised result.
35. Read SVG parser errors via `DOMParser`; image load errors have no diagnostic text.
36. Retry by failure class. Respect canvas area limits before drawing. Report `DesignSvgInvalidError` with the image name.
42. Reserve output names exclusively; write a sibling temporary file and atomically replace at completion.
43. Subject imports reuse the file for identical SHA-256 and choose a suffixed filename on a name collision.
44. Transparent export combines subject and design alpha in `design.alpha_union` after compositing.
45. Export metadata policy is destination-specific. Original export defaults to `copy`, gallery/social to `sach`; `strip` retains ICC and orientation. Accepted values live in `exif.MUC_EXIF`.
46. Before moving model files compare device/inode using `model_files::cung_thuc_the`. APFS aliases can name the same file.

## C · Mandatory conventions

*Other §C items live in `BAY-CHUNG.md` · `BAY-FAST-CUT.md` · `BAY-NATIVE.md` (lookup: `BAY-VA-BAT-BIEN.md`).*

Numbered 1–84. Code cites them as `§C-N` or `bẫy #N §C`. Never renumber; add new items at the end. Each item gives the rule, the reason, and the gate that enforces it. "Enforced by: none" means only review protects the rule.

2. **Brush strokes (heal, liquify, background spots, protect, local brushes) are sized by the LONG EDGE of the untransformed image, not by IPD.** Users brush necks, clothes and backgrounds, and a photo may have no face. Coordinates are 0..1 of the uncropped, unrotated, unflipped frame; geometry runs LAST in `pipeline.apply`, so cropping or rotating after drawing does not shift strokes. The overlay maps both ways through `lib/khungNet.ts` (`chieuNet`, `heSoBanKinh`). Fallback: for `eye_alignment`/`subject_locate`, `chieuNet` returns `null`; the app drops geometry for that view and says so on the frame. Detail: `WS-RETOUCH-ANH.md` §7.
3. **Strokes follow the PHOTO, not the preset.** A preset applied to another photo must drop per-photo coordinates; carried over, they silently edit the wrong place. `SECTION_SCOPE` (`app/src/lib/types.ts`) excludes five keys from tab presets: `heal.strokes` · `liquify.strokes` · `background.spots` · `makeup.faces` · `blemish.spots_off`.
   - The reverse is worst: a preset saved from an unhealed photo carries EMPTY `strokes` and would erase the strokes of a healed photo.
   - `makeup.faces`: face index 1 of another photo is another person; batch apply copies only the all-faces defaults.
   - All local-brush strokes (the nine `MASKABLE_GROUPS` plus `protect`) live in `local.strokes`, and `local` is deliberately absent from `SECTION_SCOPE`. If a tab ever needs it, add it per `local.<group>`; never `{ group: 'local' }` without `except: ['strokes']`.
   - Enforced by: `check:retouch` (copy/paste over five photos keeps heal strokes) · `check:retouch:chondom` CD-05e (`spots_off`) · `check:retouch:baove` BV-04h, BV-06 (`local` without `except: ['strokes']` fails). `liquify.strokes`, `background.spots` and `makeup.faces` have no dedicated test.
4. **One stroke = ONE undo step.** Draw a continuous path, not overlapping discs.
5. **Store STROKES, not rasterised FIELDS.** A 252 KB field × 80 undo steps is 20 MB per photo; a vector stroke is about 8 KB and stays editable.
6. **"Where is region X on this face?" is answered in ONE place: `retouch/faceregions.py`.** Two modules with different sources for one name cause region drift. Known exception: `anatomy.SLIDER_LANDMARKS` is still mostly hand-typed, and no test cross-checks it against `SPEC`.
7. **Displayed and measured face outlines use the projection onto the real boundary, never the raw oval.** On a turned face the raw oval sits behind the silhouette.
9. **A missing auxiliary model DEGRADES, never crashes — and says so.** Fall back instead of throwing a traceback; a feature that silently goes dead (slider at 100, no pixel changes) violates this rule. Open violations: without faceparse, teeth whitening is silent; without `selfie_multiclass`, eye shadow paints over hair (table in `PHAT-HANH.md` §2).
11. **The holdout set is used only at the acceptance gate, never for tuning.** Synthetic images belong to their source image's split, or the holdout has already seen that face. `bench/corpus/metrics.run(allow_holdout=False)` excludes holdout by default; only `run.py gate` opens it and never writes a baseline; `manifest.assign_splits` copies the source's split (untraceable source ⇒ calibration). Tuning against `run.py gate` output is a violation no machine blocks.
12. **An "optimisation that does not change the image" must pass a 0-pixel-difference gate**: bit-exact before/after on the photo set, using the §A-1 measure. Default acceptance level (gates for the touched area; `check:tatca` and a full `run_all` only on Boss's order): `README.md` "Choosing checks".
13. **Six coordinate systems — name the system when writing and reading.** `full` (source after EXIF, before geometry) · `level` (working size) · `crop` (patch around ONE face) · `canonical` (origin at the eye midpoint, IPD units) · `output` (after crop/rotate/flip) · `ui` (0..1 on the drawn image). New names state the system (`…_canonical`, `…_full`, `…_ui`, as in `to_canonical`, `outline_full`). Saved fields (`crop.rect`, `strokes[].points`, `background.spots`, `spots_off`) keep bare names because the schema is frozen; their system (0..1 of the untransformed frame) is documented in `types.ts`/`params.py`. This is the repo's top source of silent bugs (crop offsets of hundreds of pixels, half-pixel warp error, double EXIF rotation, mirrored strokes on flip).
14. **Storage system ≠ measurement system.** Position-bound data (strokes, heal and background spots, local strokes, spots switched off by hand) is stored per §C-2, so a stroke drawn on a 1600 px draft replays exactly at 45 MP. `canonical` (IPD units) is an internal measurement system, never storage. Face-bound data (`makeup.faces`) is keyed by face index and does not travel with presets (§C-3).
15. **Slider polarity follows the operation's meaning, not the tab.** Two real directions (widen/narrow, warm/cool, glossy/matte, light left/right) ⇒ bipolar (`polarity: 'bipolar'`, knob centred). "Remove/reduce/balance X" ⇒ unipolar (`'unipolar'`, knob left). Reshape is bipolar except `Symmetrize`/`Eye Symmetry`; Portrait is unipolar except `skin.glossiness` · `skin.texture` · `tone.temperature` · `tone.tint` · `tone.rosy` · `light.light_yaw` · `light.light_pitch`.
16. **Makeup colour shifts in Lab; L\* is never replaced wholesale.** Groups that change lightness only ADD a smooth low-frequency field; high-frequency L\* texture (lip lines, gloss, sclera vessels, enamel) passes at full amplitude — the difference between lipstick and a decal. Amount 0 ⇒ bit-identical output. Shadows get deeper colour, highlights lighter.
    - Lipstick follows L\* only in the low band: `makeup_lum_follow` (default 0.5) ports GPUPixel's multiply so dark shades read dark; `0` is the old L\*-preserving path, kept for A/B.
    - Contour/highlight (`dodgeburn`), brows, lens rim, `teeth` (MK-02, `_TEETH_L_TOP = 99.0`) and `eye` (MK-03) deliberately shift L\*; the last two MUST brighten.
    - Gamut (MK-01): float `cv2.cvtColor(Lab2BGR)` clips in LINEAR RGB, which raises L\* and pulls hue to red. `makeup._gamut_limit` keeps L\* and hue and shrinks only chroma, right BEFORE `Lab2BGR` and AFTER every finish; 9-step bisection (≤ ~0.2 % chroma error), soft knee, per-pixel floor so `amount → 0` stays continuous.
    - A knob must not clamp itself inside its declared range (a `[0.5, 1.0]` clamp on 0–1 is dead steps). Help text fixes the defect, never describes it.
    - Enforced by: `test_makeup_port.py` (amount 0 bit-identical · brightness tracks swatch · lip-core L\* gradient correlation ≥ 0.95) and `test_makeup_gates.py` gate 4 — ONLY `run_all.py`; `check:rang` · `check:mat` (median ΔL\* > 0 and ≤ cap).
17. **Lipstick never touches teeth.** Subtract the mouth cavity, subtract the face-parser teeth layer, and assert lipstick-on-teeth = 0.
18. **The Design layer composites AFTER ALL filters, on the CROPPED frame**, so logos and text are immune to image effects.
19. **ONE renderer for the Design layer, shared by screen and file.** Two renderers at one size diverged more than one renderer at two sizes 5× apart (IoU 0.949 vs 0.986). "100 % match" means same draw function, model and geometry, not bit-equal pixels. Locked by architecture: the view is a Fabric canvas; export (`components/design/xuat.ts`, entry `designRaster.renderDesignLayerRaster`) rebuilds THE SAME objects into a `StaticCanvas` and only changes the CTM. The G1–G7 screen↔file test (`test_g1g7_man_hinh_khop_file.py` + `engine/tests/g1g7_browser.js`) is run by hand.
20. **Every export file is written atomically and durably through ONE door, `engine/retouch/ghi_ben.py`:** `.part` in the same directory → flush (`F_FULLFSYNC` on macOS) → `os.replace` → flush the directory. No direct writes, no renames outside the door; `rename` alone can leave a correctly named empty file after a power cut. Reason: §B (file writing).
22. **A page opened via `file://` is a DIFFERENT runtime** (client gallery; verified on Chrome and WKWebView). Break a rule and the page is blank at the client's: `fetch('data.json')` fails ⇒ data is a `.js` file assigning `window.__GALLERY__` · no `<script type="module">` (CORS) · `<img src>` works · `localStorage` works but needs try/catch (Safari private mode throws).
23. **Clients return results by SEQUENCE NUMBER, not by path.** A path leaks the client's name and the studio's folders, and renamed files break path keys. Keep all THREE return routes (download `.json` · short code `SKY1:` · clipboard): `<a download>` + blob on `file://` is unproven, and phone users need the other two.
26. **Work that builds tens of megapixels runs in the ENGINE, not the webview, and reads files LAZILY** (print album). A 30-page album of 19.5 MP pages hits the WKWebView canvas cap (268.4 MP measured) and eats the user's window RAM. `albumpdf.py` opens files lazily with `append=True` ⇒ peak RAM is one page instead of 1.7 GB with `append_images`. Accepted cost: incremental updates keep old page trees, so size grows linearly (~1.85 MB/page).
27. **`quality=95, subsampling=0` is mandatory for album pages**; Pillow's default bands skin gradients. `dpi=(x, y)` takes two separate axes because `albumPx` rounds each side.
28. **Measure in the environment the client runs, not in dev.** The §C-22 rules show only on `file://`. Frames, audio and hit-testing are settled only on the installed WKWebView build (`BAY-NATIVE.md` §L-10, `BAY-NATIVE.md` §L-12).
29. **The SVG filter region has its own area cap (~17 MP), 16× below the canvas cap; above it WebKit silently drops the FILTERED GROUP.** The file keeps text and images but loses the rough brush, with no error. The cap counts the size DECLARED in markup, not the viewport. Fix: filter region = core + pad (3σ + scale/2), cores tiled at ≤ 12 MP; measurements in `app/src/lib/designGrainCuaSo.ts`. Read pixels back to know they exist (see §C-26).
37. **Never round a cache key per pixel.** `cellPreviewSize` rounds UP to a multiple of 64; rounding down requests a smaller image and upscales it (the blur the 1.6 factor avoids).
43. **Measure how many distinguishable steps an engine parameter has before drawing a slider for it.** `sd-cli --strength` (0…1) is quantised to `⌈s × steps⌉`; at the default 4 steps several values give pixel-identical images, so a 0–100 slider is a fake knob (forbidden by `LUAT-GIAO-DIEN.md`). The «Mức thay đổi» control (key `'Amount of change'`, `AiPanel.tsx`) is a four-step `SegmentedControl` 0.25/0.5/0.75/1.
    - Integer rounding also corrupts sweeps (RT-02, `strayhair.py`: `_odd(160 × w)` maps five reach values to two kernels). Sweep by the POST-ROUNDING value and note the real step count.
    - The sd-cli mask does NOT preserve the outside region (whole image re-decoded through the VAE); the app MUST composite back through the mask. Enforced by: `check:sdcpp:day`.
    - Success depends on object type, not size; the button promises only "replace this area with something".
    - Judging "good vs garbage" is for human eyes; a machine threshold that failed on a new case is removed, not loosened.
    - Enforced by: none for the step-count rule.
55. **A model cache keys on exact pixels and session.** Colour applied before Restore changes the model input; the exact-pixel cache has a cap, key and reset, and never reuses an old tensor. Cache-hit numbers do not cover colour-changed or cold-load cases.
56. **Preview and export detect masks on the SAME image — for recipe ≥ 2; deliberately not for recipe 1.** Under recipe (`pipeline_version`) 1 export rebuilds masks from the frame after colour + denoise + restore, so every mask-consuming stage differs between the doors (up to 63.67/255 on a real recipe). From recipe 2 the doors are bit-identical at the same size. The recipe-1 gap survives only in saved photos not upgraded («Nâng cấp», "Upgrade") — the promise that an old recipe exports as before (§C-57). A gap no gate watches can grow unseen.
57. **The recipe version is data.** `pipeline_version` enters every policy-dependent cache (GeomCache, PortraitCache, skin memo, warp, clamp ledger). Missing field = recipe 1; new photos use `PIPELINE_VERSION_CURRENT`; old photos change only through an explicit Upgrade with Undo/Redo. Any intentional pixel change needs a new version, not only reordering (recipe 5 changed Face Size background support, recipe 6 the Head Pose branch choice). Proven pixel-identical optimisations need none. Contract bug fixes still need an old/new control. The recipe version is independent of the app version. Detail: `WS-RETOUCH-ANH.md` §4.
58. **A metric added to the summary table is classified in the same change.** The corpus loop compares only keys in `baseline.WORSE_HIGH` or `WORSE_LOW`; any other key is collected and printed but never compared.
59. **A memo key carries EVERY constant that shapes the field.** Otherwise A/B tests of a constant return the memoised field and "prove" it has no effect.
60. **Every negative test case carries an OBSERVABLE reason** ("mouth closed", "dark gap, no teeth"), not just a 0. A broken tool and an empty photo print the same 0, and a guard can freeze a bug into "expected" (MK-02: `teeth_mask()` used a full-frame area threshold on a face crop, and `tests/test_makeup_teeth.py` listed the failing photo as "mouth closed"). Fixed: `demo_train_25` is a positive case (`check:rang`); crop-based threshold in §D.
61. **"Allowed" tables do not imply "meaning" tables** (HAIR-01, `app/src/lib/types.ts`). Four independent tables:
    - `MASKABLE_GROUPS`: effect groups that grow a brush button (nine). It does NOT mean "has a brush": Protect has a standalone `BrushBar` and is not listed.
    - `ORDERED_MASK_GROUPS`: ordered add/erase semantics, `{protect, cleanup}`.
    - `MASK_GROUP_SECTION`: the panel section a group's strokes belong to.
    - `localmask.PROTECT_SCOPE` (Python): groups the Protect brush multiplies by `(1 − P)` (five).
    - On an effect brush, "erase" means "no effect here"; on `cleanup` it means "not stray hair, keep it". Mask-edit vs effect is decided by ID: `MASK_BRUSH_LABELS[id]` (`panels/Group.tsx`), `ORDERED_MASK_GROUPS.has(group)`, `CLEANUP_GROUP`/`PROTECT_GROUP`. A second mask-edit group updates all three: label, overlay guidance, `ORDERED_MASK_GROUPS`.
    - Detail: `WS-RETOUCH-ANH.md` §7. Enforced by: `check:retouch:baove` BV-01a (every brush group plus Protect has a tab) · BV-01e (`ORDERED_MASK_GROUPS` is exactly `{protect, cleanup}`).
62. **A relative gate answers "where is brightest?", never "is it here?".** Add an ABSOLUTE gate anchored to a physical reference in the same photo. MK-03 sclera: the percentile gate lit the slit of a squinting eye; the second gate `Lref ≥ san · L*(face skin)` asks whether the spot is as bright as a white reflector under that face's light. Gate 1 picks the place; gate 2 decides if it deserves the name.

69. **Slider tables are generated; declare sliders only in forms the generator resolves** (HM-RT-15, `app/scripts/retouch/sinh-thanh-cong.ts` → `app/src/lib/thanhCong.sinh.ts`). Additive paste needs each slider path and clamp, analysed from panel code without running it. Allowed forms: literals, file-level constants, and `.map()` over file-level object arrays, string-literal arrays, or panel constants imported from `lib/types` (e.g. ``BW_CHANNELS.map((ch) => ({ path: `bw.${ch}`, … }))``). Anything else lands in `KHONG_GIAI` (not additive) or makes the script refuse. After changing a slider, and after every merge, run `npm run sinh:retouch:thanh-cong` and commit the output in the same change; never hand-edit it or add a second table.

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

## I · UI invariants — the easiest part of the app to break

*Other §I items live in `BAY-CHUNG.md` · `BAY-FAST-CUT.md` (lookup: `BAY-VA-BAT-BIEN.md`).*

1. **At most one preview render in flight.** Consequence of §E-12. Queue depth 1; a queued job re-reads parameters when it starts. Gate: `check:dua` (SONG-01, peak pending ≤ 1).
2. **Cancelling does not stop the engine** (`/preview` has no engine-side cancel; closing the socket only skips drawing). Use `cancel()` only when the result is useless (image changed/removed/reopened, leaving the screen, opening Export) and for the 8 s `TIMEOUT_MS`. The only other aborts: a background job yields to a real frame (`abort('nen')`), and the LaMa wait loop (`abort('lama')`).
3. **While waiting, never clear, blur, spin over or skeleton the image.** The old image stays until the new one arrives. Only three signals: a small chip top-left after 400 ms (§D) · slider numbers update instantly · a screen-reader message using the same translation key as the chip (`check:chip:ban`).
4. **Zoom never calls the engine.** The proxy size is part of the session cache key (1600 → 1200 cost 741 ms and a session slot). True 1:1 inspection requests a tile at native resolution (`WS-RETOUCH.md`).
5. **Warm at most one neighbouring image.** Warming 3 evicts the open image's session.
6. **After saving the Control Center, read values back from the engine and drop live preview sessions.** The engine clamps and rounds (`ControlCenter` shows `result.values` and names clamped knobs); `Session.__init__` snapshots tuning once, so `invalidateSessions()` + a new preview are required (`App.tsx` `onSaved`).
9. **A broken engine and an unreachable engine are different screens.** If it answers but lacks components, list exactly what it reports missing, with the exact fix command. If it does not answer, list nothing — guessing is lying. An engine ↔ UI version mismatch blocks entirely. Gates: `check:engineupdate` · `check:gallery`.
10. **The frame must not jump.** With no image selected the panel stays, greyed, with one explanatory line; a vanishing panel shifts the frame 360 px. Same reason as "the brush button dims, never hides". Gates: `check:download:row`.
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

## J · Measuring tools — in `engine/bench/`

Use the matching program in `engine/bench/`. The benchmark, its fixtures and its command-line help own the current procedure.

### Four traps for the person measuring

Compare identical sources, recipes, cache warmth and displayed sizes. Distinguish end-to-end presented latency from engine execution time.

## K · Buffer and cache-key rules — drawn from six bugs of one class in one week

*Other §K items live in `BAY-CHUNG.md` · `BAY-FAST-CUT.md` · `BAY-NATIVE.md` (lookup: `BAY-VA-BAT-BIEN.md`).*

> K1–K11 are buffer and key rules. K12 (bundle seal, sibling of `BAY-NATIVE.md` §L-3), K13 (GPU on the export path), K14
> (git on a shared tree, sibling of `BAY-CHUNG.md` §O) and K15 (Fast Cut clip fingerprint) sit here because code cites
> their numbers — do not move or renumber them.

### K1 · Keys must be generated from a declaration, never typed by hand

Build cache keys from the declared parameters that affect the stage. Exercise a changed key and a genuine cache hit.

### K2 · The tier (size tier) must be in the key; a process-wide K=1 memo is a trap

Include size tier in the key. Keep sharp and draft sessions distinct when switching size or photo.

### K3 · A "not finished" state must not block the whole frame

Represent pending work explicitly. A pending stage can yield an intermediate preview and must request a final frame when it completes.

### K4 · Expensive work runs in the background; the export path waits for it

Preview may continue while expensive work runs. Export waits for the final result at the requested quality.

### K5 · Cache eviction that slows the app is a bug, not a feature

Keep the active photo and its sharp/draft sessions resident. Evaluate evictions with a real switch-away-and-back sequence.

### K6 · RAM ledger: only what is counted can be claimed

Count actual resident arrays once. Compare the per-session byte ledger and the independent benchmark; report out-of-session caches separately.

### K7 · Segment cutting inside the face loop — mandatory safety gate

Reordering the portrait stages across faces is safe only for one face or pairwise-disjoint `_crop_for` boxes. For overlapping boxes preserve the original per-face order. The interactive before-skin anchor follows the same rule. Exercise the overlapping-box case when changing it.

### K8 · `_GPU_LOCK` — a life-or-death lock, never remove it

Serialize access to the shared GPU runtime with `_GPU_LOCK`, including cleanup. Concurrent requests may use the same device context.

### K9 · Do not "optimise" what does not change

Verify pixel identity and measure the affected stage before adding caching work.

### K10 · RAM budget is counted in bytes, and the cost of one cache miss

Budget by bytes. Large exact/export frames must not enter the interactive cache. Evict inactive nodes before the active photo and refresh LRU order on each hit.

### K11 · Prefix cache: what it saves, and the groups it can never save

Reuse a stage prefix only when its input, size tier and upstream parameters match. Preserve output pixel identity.

### K13 · GPU on the export path — three flags, three different contracts

`RETOUCH_GPU` enables approximate preview operations and defaults off. `RETOUCH_GPU_XUAT` enables the CPU-bit-identical ellipse path and defaults on. `RETOUCH_GPU_MAU` enables approximate colour on all paths and defaults off. An export optimisation must match its CPU fallback on the delivered file. Test threshold-sensitive downstream steps and access Metal under the re-entrant `_GPU_LOCK`.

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
