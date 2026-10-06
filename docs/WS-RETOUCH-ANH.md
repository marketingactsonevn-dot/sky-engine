# WS-RETOUCH-ANH — Retouch image path

> **Last updated:** 2026-09-27.
> Pipeline, cache, preview, recipes, color and portrait, export, brushes, autosave. Entry point: `WS-RETOUCH.md` (code map,
> gates, limits, pitfalls B1…B13). AI tab ⇒ `WS-RETOUCH-AI.md`; Design and Album ⇒ `WS-RETOUCH-THIETKE.md`; shared rules ⇒
> `BAY-RETOUCH.md` §A, §K; open debt ⇒ `TRANG-THAI.md`. Paths are relative to `app/src/`; `engine/…` is at the repo root.

<!-- muc-luc: generated from the ## / ### headings — rebuild with `node app/scripts/check-so.mjs --mucluc`, do not edit by hand -->
**Contents** — read the section you need, not the whole file. Line numbers: `grep -n '^## \|^### ' docs/WS-RETOUCH-ANH.md`

- 1 · Pipeline — the order is the algorithm
  - 1.1 · Fifteen steps
  - 1.2 · Inserted steps 1b, 8b
  - 1.3 · Color and noise sub-order; adding a step
- 2 · Cache and keys
- 3 · Preview
  - 3.1 · Slider policy per group
  - 3.2 · Interactive frames (Skin, Reshape, Makeup)
  - 3.3 · Cache on exact input
  - 3.4 · Color drags with two LUT blocks
  - 3.5 · LaMa push, commit rhythm
  - 3.6 · GPU color — OFF by default
  - 3.7 · View modes, A/B
- 4 · Recipes (pipeline_version)
  - 4.1 · Current recipe
  - 4.2 · Recipe ladder
  - 4.3 · Upgrade rules — an old photo reopens exactly as before
  - 4.4 · Recipe 7
  - 4.5 · Recipe 8
- 5 · Color and portrait
  - 5.1 · Color tab
  - 5.2 · Portrait, heal, workflow
- 6 · Export
  - 6.1 · Five output paths
  - 6.2 · Parallel batches
  - 6.3 · Upscaling, sharpening, durability
- 7 · Local brushes
  - 7.1 · Nine groups, stroke rules
  - 7.2 · Protect brush — MASK-01
  - 7.3 · Stray-hair mask brush — HAIR-01
  - 7.4 · Liquify freeze — RS-02
  - 7.5 · Tab switch, brushes on a cropped frame — RT-02 · RT-03
  - 7.6 · Stroke smoothing — HM-RT-30
- 8 · Everyday tools and autosave
  - 8.1 · Everyday tools
  - 8.2 · Session autosave
<!-- /muc-luc -->

---

## 1 · Pipeline — the order is the algorithm

### 1.1 · Fifteen steps

```
 0. MANUAL HEAL (full frame)   1. COLOR (LUT last)   1b. LOCAL ADJUST (only with a live layer)
 2. NOISE REDUCTION            3. FACE DETECTION (no face ⇒ skip exactly 4·5·6)
 4. PER-FACE LOOP on a crop: 4.1 tone · 4.2 stray hair→spots→lips→nose · 4.3 wrinkles · 4.4 freq-sep
    4.5 shine/circles/bags · 4.6 even+sculpt+chin · 4.7 local blocks · 4.8 MAKEUP · 4.9 grain → paste back
 5. BODY TONE   6. HAIR COLOR   7. RESHAPE + LIQUIFY (full frame)   8. BACKGROUND
8b. LATE FINISH (end-of-chain look, then B&W — only when on)
 9. SHARPEN   10. highlight clamp (once)   11. GRAIN   12. FINAL BLEND   13. GEOMETRY   14. VIGNETTE (only step after crop)
```

Steps 0–14 (`BAY-RETOUCH.md` §A-7) are recipe 1's frame; `pipeline_version` (§4) sets each photo's order. Recipe ≥ 2
moves face detection + LaMa blemish clusters before color, recipe 3 moves detail restore, recipe 4 deep wrinkle healing — all
on the hand-healed source. Reshape, geometry and vignette never move. Reasons: skin thresholds need final colors; late noise
reduction makes grain look like spots; reshape needs the real background and resamples pixels; geometry at ONE place keeps
preview = export and the cache; no face must skip exactly 4·5·6 (an early exit once broke background replacement). Everything
scales by IPD, not pixels; brush strokes scale by the long edge (`BAY-RETOUCH.md` §C-2).

### 1.2 · Inserted steps 1b, 8b

No renumbering, no new recipe: off ⇒ the array is returned untouched.

- **1b** after color, before noise reduction. Interactive frames with an anchor skip it (`khoa_truoc_da` includes
  `local.layers`).
- **8b** after lipstick/hair/background, before sharpening; look first, then B&W; later grain is monochrome
  (`noise.add(don_sac=…)`). Per-pixel only: the tail ROI (`_roi_duoi_manh`) calls the same `_hoan_thien_muon`; a spatial
  step added to `_after_portrait` must join condition 4 of `_thu_roi_duoi`.

### 1.3 · Color and noise sub-order; adding a step

- **Color:** wb → calibration → exposure → S/H → whites/blacks → contrast → local tone → brilliance → clamp → dehaze →
  clarity/texture → saturation (first six = `color._tong_toan_cuc`) → Levels → curves → HSL → Selective → Grading → LUT (if
  `lut_stage` = `mau`).
- **Noise:** impulse → chroma (`guided` | wavelet) → luminance. Output sharpening exists only on export, after `_fit_export`.
- **Adding a step:** `check:retouch:khai-buoc` guards the «TÁM CHỖ» block at the top of `pipeline.py` plus the GPU path
  (`color_gpu.du_dieu_kien`); a name missing from `_BUOC_APPLY` silently freezes the progress bar. Reordering ⇒ new recipe.

---

## 2 · Cache and keys

Photo-dependent data (mesh, regions, subject mask) is kept per session; slider work reruns. Keys are generated from
declarations, never typed (`BAY-RETOUCH.md` §K1–§K6); `khoa_doan` includes every undeclared field, so `pipeline_version`
is in every frame-cell key. A new geometry field ⇒ reclassify `DOAN_PORTRAIT` or lose the prefix cache.

- RAM ledger cap **480 MB** is the steady-state session-cache budget, not total RAM; peaks are reported, not blocked. One
  session is 353 MB @1600 (`BAY-RETOUCH.md` §K10), so two sharp sessions already exceed it. `check:hub:soram`.
- Keys use `_freeze()`; `deepcopy` and content hashing were measured and rejected.
- **Steady state (A11):** after `RETOUCH_RANH_ON_DINH_S` = 120 s idle (10 s under pressure; 0 = off) LRU sessions of photos
  not on screen are evicted; never the photo on screen or a pinned/warming session (`vuotDoAnhDangMo` when it alone is over).
  `/cache` › `phienOnDinh`. `test_on_dinh_ap_luc.py`.
- **Memory pressure (A12, `engine/server/ap_luc_ram.py`, simulate `RETOUCH_AP_LUC_RAM=0|1|2`):** draft frames ×0.75 / ×0.6;
  sharp, commit and export frames unchanged; one export slot; new 1:1 tiles wait for the batch (cap 120 s). Editing is never
  locked. Do not claim a 16 GB machine passes from dev-machine runs.
- Models are outside this ledger (`WS-RETOUCH-AI.md`). `_GPU_LOCK`: **never remove** (`BAY-RETOUCH.md` §K8).

A11 native acceptance not run (`TRANG-THAI.md` §4.11); remaining debt `TRANG-THAI.md` §4.2.

---

## 3 · Preview

### 3.1 · Slider policy per group

Preview size = viewport long edge × dpr, clamped to `[1600, 2600]` (`clampPreviewPx`). Do not unify group behaviour
(`BAY-RETOUCH.md` §I item 11).

| group | while dragging | on release or pause |
|---|---|---|
| Skin, Reshape, Makeup (`LIVE_DRAG_GROUPS`) | interactive drafts (§3.2) | 250 ms pause (`SETTLE_MS`) ⇒ sharp frame `chot: true` |
| Wrinkles, Blemish, Heal, Tone, Liquify | **0 requests** (each step is a LaMa pass) | one sharp frame |
| Color | two LUT blocks (§3.4) | sharp frame |

- One request in flight, queue depth 1 (`resnapshot` takes the newest params); stale results dropped by `gen`/`photoId`; one
  undo step per drag; 1.2 s idle warms at most ONE neighbour photo.
- **No duplicate requests** (`hooks/usePreviewScheduler.ts`): drop a drag frame equal to the draft on screen; always send a
  drag's first draft and every commit frame. Crop drops duplicates only within one handle gesture (the engine is not a pure
  function of params). `check:dua` TUONG-11 · A7.
- **While waiting, never clear, blur, spin or show a skeleton.** Only a grey chip after **400 ms** (reshape-only frames take
  ~300 ms), the slider number and `aria-live` text using the same keys (`Rendering` reads «Đang xuất» in `i18n.cut.ts`).
- Zoom never calls the engine; the 1:1 loupe fetches one source tile. `Session.subject_alpha` is memoised (K=1).

### 3.2 · Interactive frames (Skin, Reshape, Makeup)

A sharp frame here costs ~170 ms @1800, so drags use drafts:

- The sharp session stores a "before skin" anchor (`OMemoPhien.truoc_da`, key `khoa_truoc_da`: default skin and makeup; it
  expires when the LaMa generation grows). A draft scales it to `TUONG_TAC_TI_LE` = 0.62 and runs the tail on a warm draft
  session (MLS grid 128, `reshape.VIEN_LUOI_VA_NHAP` = 512). No anchor ⇒ sharp frame (`meta.tuongTac = 0`). **Never build a
  session on the drag path.**
- ONE interactive seat, warmed by `POST /lam-am-tuong-tac` after a new photo's first sharp frame and before a returning photo;
  warming for a photo already left is dropped (`HetHieuLuc`). `masks._phien_chu`: the level-2 RAM cap never sweeps the same
  photo's draft cache.
- App: `retouch.tuongTac` ('0' = off); a draft ⇒ `previewRefining`, never a LUT base, signature `|tam`.
- Makeup shares the anchor; drafts run every effect (`draft_hieu_ung=False`); `_KHOA_DA_MUON_TAM` skips the skin chain. After
  a recipe-clipped sharp frame (`kepMoi` ≥ 0.01; `_KEP_TRAN_APP` is copied by hand from `lutKeo.KEP_TRAN`), `_am_mau` builds
  one "before color" draft per anchor (weakrefs only).
- `/landmarks` reuses the sharp session and merges duplicate requests (`_landmarks_mot_luot`); coordinates are 0..1.
- Budget: lipstick drag p95 ≤ 150 ms; commit frames byte-identical. Native latency: `TRANG-THAI.md` N73; native acceptance
  not run (`TRANG-THAI.md` §4.11). `check:dua` (SONG, TUONG).

### 3.3 · Cache on exact input

Keys are exact input pixels, never names or slider levels; results are read-only; export never uses skin checkpoints.

- `selectPhoto` keeps before/after of the last three photos · `face_restore._INFER_CACHE` ≤ 4 tensors · skin checkpoints
  `OMemoPhien.da_som`/`da_muon` ≤ 64 MiB per cell · `MaskCache` hashes every source byte, ≤ 24 MiB per face.
- Never cite cache hits as "every slider is realtime"; never change export order or quality to win numbers.
- **Hair restore** reruns after color/makeup changes. It uses parallel bands (`core.pbands`) but blur, `distanceTransform` and
  `cvtColor` stay ONE call (parallel `GaussianBlur` regressed 36 → 372 ms); cell `hairrestore:alpha:v1`; bit-identical
  (`tests/test_pmap.py`).
- **Memo:** SMOOTH reuses `dL` when `L` is bit-identical inside `_vung_phu_muot`; FILL reuses its Gaussians when `w`/`bw`
  match exactly, or in drafts (`KHOA_KHUNG_TAM`) within `LAP_TAM_DUNG_SAI` 1e-2. Frames stay byte-identical to the non-memo
  reference. `check:tocmi` §10.
- **Color drags** reuse hair results while drift < `pipeline.TOC_MAU_TRUOT` (6.0); a drag's first draft uses the committed
  sharp frame's hair and must be closer to it than a fully computed draft (`test_memo_khung_tam`).
- **Skin drags:** `skin` is in `_NHOM_TOC_TRUOT`. Drift over `TOC_NEO_NEN` 0.5 of the cap ⇒ one background recompute at a time
  (`_neo_toc_nen`); over the cap ⇒ recompute in the frame; control `RETOUCH_NO_NEO_TOC_NEN=1`. Tolerance: mean ≤ 0.2, max
  ≤ 12, never farther from the sharp frame than a full compute. Sharp, commit and export frames never use it.
  `test_toc_keo_mau` · `test_neo_toc_nen`.
- **Cold Skin drag:** `analyzer.editable()` shares the `analyze()` memo (`retouch_analysis:v1:editable`), so smoothing sliders
  never run `analyze`; export bit-identical. `test_analysis_luoi`. Not measured natively (N73).

### 3.4 · Color drags with two LUT blocks

The color chain is point-to-point (except brilliance/texture/clarity/dehaze), so it fits a 33³ block.

- `POST /preview-lut` (`lut_keo.py`) returns an **absolute** block `f(params)`. `components/LopLutKeo.tsx` draws
  `out = After + (master_amount/100)·(f_new(Before) − f_old(Before))`. Pixels moved before color or healed use **B′**
  (`/preview` with only crop + heal + reshape + liquify + the photo's `pipeline_version`). Never use a relative LUT: it tints
  when dragging back over a clamp (`BAY-RETOUCH.md` §E-27).
- **Background replacement** (`out = F·sub + plate·(1−sub)`): when linear in F (`background.ghep_tuyen_tinh` =
  `lutKeo.lutGhepDuoc`, one `THANH_GHEP_DOC_MAU` list), Δf is multiplied by the After frame's `sub` (`POST /preview-alpha`,
  same session); size mismatch skips drawing. `test_lut_ghep.py` · `check:dua` GHEP-01..05.
- **Use a sharp frame when** the composite reads color or the matte is cold, crop is being edited, a spatial slider changed, a
  late step exists (`lutKeo.coBuocMuon` mirrors `pipeline.hoan_thien_muon_bat`), the recipe clips (`kepMoi` ≥ 1 %) or GL is
  unhealthy. Thin wrong edges after geometry during a drag are accepted; commits and files never use this path.
- The canvas shows only after one clean `drawArrays`; a failure fires a sharp frame (`khiHong`); `webglcontextlost` hides it.
  600 ms still (`LUT_NGUNG_MS`) ⇒ `sharpen()`; LaMa waits during LUT drags. `test_lut_keo.py`.

### 3.5 · LaMa push, commit rhythm

- `GET /lama-wait?moc=N` (CORE-01): read `lamaMoc` BEFORE building the frame, or the app waits for a past increase until
  timeout. A pending cell ⇒ empty body + `khongDoi`. Background jobs cancel; a LaMa wait cannot.
- B′/Before carry `khongDem` (never evict After's cell). Before and prefetch send the photo's `pipeline_version` and crop ⇒
  ONE sharp session per photo; unedited recipes ignore the number, so Before on recipes 1–6 and recipe-7 JPEG is
  byte-identical. A RAW open during Upgrade keeps its old Before until the next rebuild (`TRANG-THAI.md` §4.2).
- `/preview {chot:true}` stamps the quiet gate `_LAMA_NEN_YEN_S` = 1.5 s so LaMa starts at once (`nhip_keo.py`).

### 3.6 · GPU color — OFF by default

`RETOUCH_GPU` + `RETOUCH_GPU_MAU` enable `mlx` (1.9–2.6× faster). Knob `gpu_mau_xem_truoc` only stores the choice; the one
bridge is `reshape.ap_lua_chon_gpu_mau`; an external env var wins (`/health` `gpu.mauTuMoiTruong`). OFF because it is not
bit-identical to CPU (`BAY-RETOUCH.md` §K13).

### 3.7 · View modes, A/B

Original · split · A/B · after (key **B**) + view as file. `clipPane` (`Viewer.tsx`) clips each pane before `scale`.

---

## 4 · Recipes (`pipeline_version`)

### 4.1 · Current recipe

**Current: recipe 8** — `PIPELINE_VERSION_CURRENT = PIPELINE_VERSION_BAN_8` in `engine/retouch/params.py` and `lib/types.ts`
(`test_phien_ban_xu_ly` keeps them equal); `TEMPLATE` stamps it on new photos. Recipe numbers are separate from app versions
(app 1.1.0 ships recipe 8). Photos saved on recipes 1–7 keep their recipe until the user presses «Nâng cấp» (Upgrade)
(`BAY-RETOUCH.md` §C-57).

### 4.2 · Recipe ladder

| # | `PIPELINE_VERSION_…` | change |
|---|---|---|
| 1 | `LEGACY` | LaMa blemish clusters after color; default for data without the field (§C-56) |
| 2 | `VA_MUN_TRUOC_MAU` | clusters before color, one mask source ⇒ preview = export at equal size |
| 3 | `PHUC_HOI_TRUOC_MAU` | Restore before color (no rerun per color slider) |
| 4 | `NEP_TRUOC_MAU` | LaMa wrinkle layer (> 50) before color (`wrinkle.va_nep_truoc_mau`) |
| 5 | `FACE_SIZE_LOCAL` | Face Size fades to 0 at 0.45 IPD outside the oval (far background stays) |
| 6 | `HEADPOSE_CANONICAL` | Head Pose always on the canonical 900 px grid |
| 7 | `MAT_LON_RAW_SAU` | largest 4 of up to 16 faces · RAW/16-bit deep decode · hairline kept at extreme «Đa tầng» |
| 8 | `BAN_8` | the four changes of §4.5 |

### 4.3 · Upgrade rules — an old photo reopens exactly as before

- **One read door** `params.pipeline_version_of` (app `pipelineVersionOf`): missing, garbage or < 1 ⇒ 1; too high ⇒ newest.
- **Every write path keeps the photo's recipe** (clear all, presets, AI edit, subject chip; snapshots carry their own). **Only
  «Nâng cấp»** in the «Thứ tự xử lý cũ» (old processing order) block of the Portrait tab changes it — one Undo step.
- **New recipe required** when existing pixels change visibly; **not** for pixel-identical optimisations or default-off
  fields/steps (1b, 8b, `eye_symmetry`, `brow_length_l/r`). Bug fixes apply to every recipe.
- **Adding a recipe:** constant + `PIPELINE_VERSIONS`, branch in `pipeline._portrait`, raise `PIPELINE_VERSION_CURRENT` at
  BOTH ends. **Never change the meaning of a released number.**
- `check:phienban` · `check:vamun` · `check:motcua` · RT-PHIENBAN in `check:retouch`. Instrument
  `chay-do-hieusuat.mjs --retouch --phienban=N --nep=k=v,…` (without `--nep` Boss's session never reaches the LaMa layer).

### 4.4 · Recipe 7

Raised once by Boss decision (`BAY-CHUNG.md` §Q-4); recipes 1–6 unchanged (identical output hashes).

- **Largest faces first:** `landmarks.detect(sap_truoc_cat=True)` detects up to `SO_MAT_DO_RONG` = 16 faces, sorts by IPD,
  keeps 4. Recipe-7 JPEG/HEIC decode mode `BAN7` equals the old path.
- **RAW/16-bit deep decode** (HM-RT-33 · HM-KT-28) when `pipeline_version >= 7`; `/tone/bands`, `/icc/proof` and
  `gate_canvas_at(…, giai_ma=)` follow the decode mode. Cost: CR3 24 MP 651 → 825 ms.
- **Not in recipe 7:** skin-aware Lab Vibrance failed its pre-registered criterion K3 (warm colors outside skin must gain at
  least as much as before); the demo set lacks the saturated red/orange case Lab targets. Recipe 8 shipped without it, so
  enabling it needs recipe 9. «Bảo vệ da & đỏ» (protect skin & reds) stays 0 and the curve stays «Chuẩn» (standard).
  `test_recipe7.py`.

**Upgrading** — `upgradePipeline(ids?)` returns `Promise<number>`:
- **Per-face makeup follows the person.** `makeup.faces[].index` is the only saved detector index (new ones must join this
  path). < 7 → ≥ 7 calls `POST /faces/match` (`ghep_mat.py`): both rules, eye-centre match ≤ 0.25 IPD, one-to-one, no rival
  within 0.5 IPD. No upgrade (recipe kept, toast, no Undo step) when an edited face leaves the new 4, the match is ambiguous,
  an unused entry would start applying, or the engine lacks the route. A batch is ONE Undo step. `check:retouch` RT-R1 ·
  `test_ghep_mat.py` · `test_nang_cap_phien.py`.
- Before identity = decode layer (recipe ≥ 7) + crop; Upgrade, ⌘Z and ⌘⇧Z on an open RAW rebuild Before, then After; stale
  thumbnails reload. `check:dua` R2-01…06.
- **Open:** the Makeup face chip is not re-matched; no batch-upgrade button; > 16 faces stay capped (`TRANG-THAI.md` §4.2).
  Native acceptance of the upgrade flow (R1/R2) not run (`TRANG-THAI.md` §4.11).

### 4.5 · Recipe 8

Recipe 7 shipped, so it never changes silently; the four changes sit behind `PIPELINE_VERSION_BAN_8`. Recipes 1–7 stay
bit-identical.

- **Reshape tail stops at the subject edge** (`reshape.warp(tail_subject=…)`): fades to 0 at 0.45 IPD outside skin + hair
  instead of 1.9 IPD (background peak median 1.38 → 0.026 %IPD); not Face Size recipe 5, Head Pose or Eyeball Size.
- **Eye aperture delivers the declared amplitude** (`reshape.warp(eye_exact=…)`): rim weight plateau (eyes only) + a 2× finer
  MLS window (`reshape._eye_fine_field`); symmetry violations 2 → 0 on 146 frontal photos. `test_reshape_ban8_mat.py`.
- **Forehead stray hair bridges one-pixel gaps** (`analyzer.analyze(noi_khe=…)`, `FH_NOI_KHE`) only if the joined strand passes
  every filter and ≤ 10 % lacks skin background (`FH_NOI_THIEU`); the patch covers the whole strand. Gate: `ffhq_10544`
  resolution_iou raw/1px ≥ 0.85/0.90 at 2×.
- **Deeper hairline corridor** at extreme settings — §5.2.

`test_recipe8_toc.py` · `test_reshape_ban8_mat.py` run in `check:phienban`. Corpus baseline and exceptions: `WS-RETOUCH.md`
§4.2 and §4.3.

---

## 5 · Color and portrait

**Rules:** default OFF ⇒ bit-identical and old sessions still open · preview = export through ONE function · engine-dependent
controls follow `/health.features` (no dead sliders). GPL projects are a source of formulas only. Gates: `WS-RETOUCH.md` §3.2.

### 5.1 · Color tab

- **HM-RT-01 WB eyedropper** — `POST /wb/pick`; gain only in `color.wb_gain`; one undo step.
- **HM-RT-09 on-image drag** (HSL, Curves) — `POST /tat/pick`; one gesture = one step.
- **HM-RT-04 curve mode** — `CurveParams.mode`; Levels/Curves split via `tonecurve.build_tone`.
- **HM-RT-18 tone match** — one reference photo per session; «Khớp» (Match) ⇒ `POST /tone/match` (`khop_tong.py`, never wakes a
  cold BiRefNet) ⇒ writes only `curve.rgb` + `curve.mode` as ONE undo step; slope 1/3–3. Replies: width < `DAI_TOI_THIEU`
  8/255 ⇒ `lyDo:'mau-suy-bien'|'dich-suy-bien'`; residual `du` ≤ 4 match, 4–10 blend, ≥ 10 (or a no-op blend) ⇒
  `lyDo:'khac-noi-dung'`; nothing is written on refusal. Limits: `TRANG-THAI.md` §4.2.
- **HM-RT-35 soft proof + target profile** — `POST /icc/proof` is read-only and never on the export path. The screen profile
  («Xem thử in», soft proof) and the album target profile (`WS-RETOUCH-THIETKE.md` §4.2, embedded via `pdf_icc`) are separate
  states; `xem_thu_file` never goes through `pdf_icc`.
- **HM-RT-06 Lab skin** — `saturation_skin_protect` is a secondary field; `color.can_da_lab` serves CPU and GPU.
- **HM-RT-05 · HM-RT-31 B&W + end-of-chain look** — step 8b; `lut_stage` `mau`/`cuoi` via `color.ap_look`.
- **HM-RT-07 local tone** — 7 spatial fields (`tong_cuc_bo.TRUONG`); `POST /tone/bands`.
- **HM-RT-08 local adjustments** — step 1b; `LocalParams.layers` are per photo like strokes (no presets or sync).
- **HM-RT-22 wavelet chroma NR** — `NoiseParams.chroma_method` (default `guided`).
- **HM-RT-10 · HM-RT-11 Levels** — RGB + R/G/B (channels first), eyedropper, «Tự động» (Auto) on the subject;
  `lib/levelsXepChong.ts` is the one conversion.
- **HM-RT-20 deblur** — `SharpenParams.method` (default `usm`); σ in source pixels, visible only at 1:1.
- **HM-RT-27 · HM-FC-03 looks** — the 8 «Cưới & Chân dung» looks are baked with `color.apply` (`app/scripts/gen_look_cuoi.py`)
  into `vendor/luts/sky-cuoi/`, shared with Fast Cut (`WS-FAST-CUT-XUAT.md` §4).
- **HM-RT-33 · HM-KT-28 RAW highlights, 16-bit** — recipe ≥ 7 only; the 8-bit path is bit-identical. Thumbnails are
  requested per recipe (`thumb(path, size, pipelineVersion?)`) and the old cell stays until the new one arrives.
- **HM-RT-02 scopes** — measured on the preview; closed = 0 decodes.
- **HM-RT-25 · HM-RT-32 operation types** — new color fields declare `khai(DIEM)` / `khai(KHONG_GIAN, …)`; regenerate
  `lib/khaiLoaiPhep.ts` with `app/scripts/retouch/gen-khai-loai.py`; forgetting costs speed, not correctness.

### 5.2 · Portrait, heal, workflow

- **HM-RT-12 texture heal** (`van`) — C core `native/heal_pixels.c` → `libheal.dylib` (rebuild after C edits); absent flag
  `healVan` ⇒ `quick`; patch search on the canonical grid.
- **HM-RT-21 multi-scale smoothing** — `skin.smooth_method` `freqsep` (default) | `cbdl` (`cbdl_fine/mid/coarse` 0 · 70 · 30);
  `skin.freq_sep` is the shared strength; the «Cách làm mịn» (smoothing method) row needs engine flag `skinCbdl`. «Đa tầng»
  (multi-scale) is much stronger at the same number than «Tách tần số» (frequency separation); maximum sub-sliders erase the
  hair–skin transition at 45 MP. `grain_match` follows the slider number, not the smoothing done (later work, not a bug).
  Not measured: aged skin, severe acne, phone photos. **Boss decision:** keep both methods; never change defaults or saved
  recipes; "higher slider = better" is rejected.
- **Hairline protection (recipe ≥ 7):** `cbdl.smooth(…, bao_ve_chan_toc=…)` reduces smoothing inside
  `MaskCache.hairline_delta` only when sub-slider × strength > 0.7; default and moderate settings are bit-identical. Recipe ≥ 8
  widens the corridor 0.02 IPD toward skin (`cbdl._NOI_HANH_LANG`). At 100/100/100 on 45 MP: band coverage 0.691 → 0.881,
  fine-hair energy kept 0.996 (recipe 7: 0.959); cost at extreme settings: preview 1 600 px 64 → 70 ms, export 45 MP 543 →
  677 ms. Deliberate hair edits go only through masked tools. Residual: `TRANG-THAI.md` §4.2. `test_cbdl_chan_toc.py` · `test_recipe8_toc.py`.
- **SPOT-01** — `blemish.spots_off` reaches every `analysis.spots` reader: the face loop and the pre-color cluster stage
  (`blemish.va_cum_lon`, recipe ≥ 2), both via `spotpick.filter_spots` (`BAY-RETOUCH.md` §H). Empty ⇒ bit-identical.
- **HM-RT-14 snapshots** — outside `params`; applying is ONE step with its own `pipeline_version`; comparing is a view (0 extra
  `/preview`).
- **HM-RT-15 additive paste** — generated `lib/thanhCong.sinh.ts`; dragging ADDS, typing ASSIGNS; mixed values show «—».
- **HM-RT-26 EXIF → preset** — per camera, unedited photos only, one undo step; serial numbers are never stored.
- **HM-KT-19 preset/tuning history** — reverting SAVES a new version.
- **HM-AI-04 · HM-AI-28 · HM-RT-17 cull suggestions + «Soi vùng nét» (focus areas)** — suggestions only: **the machine never
  sets Reject or deletes**; `POST /cull` yields to export; overlays never enter exports.

---

## 6 · Export

### 6.1 · Five output paths

Preview = export: the file reloads the source with the same recipe; bit-identity is checked at equal size and quality path
(`check:motcua`). «Xuất nhanh» (fast export) is on by default for Medium/Large.

| # | path | entry | notes |
|---|---|---|---|
| 1 | ⌘E batch | `useStore.startExport` | Stop on the Header |
| 2 | Export dialog | `ExportDialog.start()` | scope ignores the filmstrip filter |
| 3 | Channels | same dialog | subfolder + suffix; face-aligned crop |
| 4 | Gallery | `lib/galleryXuat.ts` | `WS-RETOUCH-THIETKE.md` §3 |
| 5 | Print album | `lib/albumExport.ts` → `/album/pdf` | `WS-RETOUCH-THIETKE.md` §4 |

All five stop before an id exists (`WS-RETOUCH.md` §5 B7). **Channels cancel only at photo boundaries:** the per-channel
write loop (`_ghi_theo_kenh` in `engine/retouch/pipeline.py`) runs after all the expensive work and reports progress through
`_bao_khong_huy`, which ignores a cancel, so no photo is left with only part of its channel files. A cancel before that
loop still stops the photo. No test pins this. Transparent PNG keeps alpha. 45 MP peaks at ~7.5 GB RAM, so a
16 GB machine is near its limit.

### 6.2 · Parallel batches

Slots by RAM (`ramtran.so_luong_xuat_song_song`): ≤ 16 GiB ⇒ 1 · ≤ 32 GiB ⇒ 2 · more ⇒ 3. Cap 3: one slot already uses 5.4
cores and three give 1.49×, so a fourth buys RAM, not speed. Force with `RETOUCH_XUAT_SONG_SONG`. SSE `index` is the real
index.

### 6.3 · Upscaling, sharpening, durability

- **Real-ESRGAN ×2/×4** in 256 tiles + 32 margin; missing weights hide the row. Family `esrgan` also holds
  `realesr-general-x4v3.onnx` for MiniMax video (`WS-MINIMAX.md` §3.6); `upscale.nang_voi_session` is the ONLY tile loop.
- **HM-RT-03 output sharpening** runs only when really downscaling, never with AI upscaling — a declared exception to
  preview = export.
- **HM-KT-23 durable writes** — ONE door, `engine/retouch/ghi_ben.py`: `.part` → `F_FULLFSYNC` → `os.replace` → flush the
  folder (`BAY-RETOUCH.md` §C-20).
- **HM-KT-05 · HM-RT-16 durable batches** — ⌘E and the dialog send `settings.soLo` (gallery/album not yet); ledger
  `<config_root>/xuat/lo-<jid>.json`; after a crash the app ASKS to resume, and resume deletes only files the ledger owns.
- **HM-KT-21 headless batch** — `engine/tools/sky_lo.py` uses the app's door (`POST /jobs` → ledger → `ghi_ben`); **there is
  no second export path**. Params come from `sky_lo_cong_thuc.sinh.json` (`npm run sinh:retouch:lo`).

---

## 7 · Local brushes

### 7.1 · Nine groups, stroke rules

Adjustment Brush semantics (nothing painted = whole frame) for Sharpen · Noise · Grain · Blemish · Wrinkles · Skin Retouching
· Skin Tone · Cleanup · Texture, plus the Protect pseudo-group `protect` (`erase: true` removes protection).

⚠️ `cleanup` is a MASK-EDIT brush ("not stray hair, keep it"). The UI branches on the ID (`MASK_BRUSH_LABELS[id]`,
`ORDERED_MASK_GROUPS`, `CLEANUP_GROUP`/`PROTECT_GROUP`); a second mask-edit group must update all three
(`BAY-RETOUCH.md` §C-61).

Strokes (`BAY-RETOUCH.md` §C-3 … §C-5) belong to the photo, not presets (`SECTION_SCOPE` excludes them) · one stroke = ONE
undo step · save strokes, not fields. **Liquify has no forbidden zones** (Boss order): a distorted pupil is a command.

### 7.2 · Protect brush — MASK-01

- `localmask.PROTECT_SCOPE` = `blemish` · `wrinkle` · `skin` · `cleanup` · `texture`; tone, sharpen, noise, makeup, restore
  and manual heal stay outside on purpose.
- Effects get `(1 − P)` via `combine_protect` in `pipeline.lmask()`; `cleanup` uses `localmask.apply_edits(..., protect=…)`.
- Applied to each step's effect mask, not the final image. The soft edge extends OUTWARD 0.5 × radius (`PROTECT_FEATHER`).
- No strokes ⇒ the same object, bit-identical (`test_protect_brush.py`). Not Reshape's anti-fold mask (`protect.py`).

### 7.3 · Stray-hair mask brush — HAIR-01

- ONE function, `strayhair.user_edits` (`build_cleanup` + `strand_gate`), in all three mask holders. Edit the mask first,
  then multiply by `(1 − Protect)`. Subtracting is never blocked.
- `strand_gate`: line response of both polarities, threshold `median + 4×MAD` of the window (an absolute threshold closed on
  real hairs); `ADD_DENSITY_ZERO = 0.60` stops hair masses; brows excluded (`ADD_FEATURE_GROW`).
- Overlay and export read the same file gate canvas (`pipeline.gate_canvas_at(path)`). Baseline for
  `engine/bench/do_cong_soi_hanh_vi.py`: a sweep along the hairline changes 46 008 px without the gate and 8 763 px with it
  (the hair mass stays intact); the gate keeps ~57 % of a strand's pixels; strokes along the brows change 0 px.
- `blemish.stray_hair` = 0 ⇒ the mask is unread, so the brush is dimmed (`MASK_BRUSH_REQUIRES`) and releases at 0; never raise
  the slider for the user. `test_hair_mask_edit.py`.

### 7.4 · Liquify freeze — RS-02

- User-painted, empty by default (bit-identical); never reads `Face`; guards only hand Liquify strokes.
- Gate the VELOCITY (0 inside), then integrate and resample ONCE; blending images shows content twice.
- `GUARD_GAIN 4.0` · `GUARD_SLOPE 1.0` (Lipschitz cone against folds) · `GUARD_TOE 0.03` · `GUARD_CELLS 800`
  (`engine/retouch/liquify.py`); the cone applies to the total accumulated field. `test_liquify_freeze.py`.

### 7.5 · Tab switch, brushes on a cropped frame — RT-02 · RT-03

`skipCropNow()` and `uncroppedFrame` (`App.tsx`) answer one question: does this `/preview` need the uncropped frame?

- `store/nhaCo.ts` releases all five brushes on tab change; strokes stay, nothing re-enables on return.
- `lib/khungNet.ts` maps strokes ↔ crop box through six invertible mappings (`geometry._crop_plan`). `eye_alignment` and
  `subject_locate` are not invertible ⇒ `khungNet` returns `null` and brushes use the uncropped frame.

### 7.6 · Stroke smoothing — HM-RT-30

«Làm mượt nét» (stroke smoothing) 0–100 px lazy rope on `useNetVe`; per machine (`lib/coMuot.ts`), never in doc or undo;
default 0 bit-identical; not for Liquify, heal or Move.

---

## 8 · Everyday tools and autosave

### 8.1 · Everyday tools

- Filmstrip flags (`X` · `P` · `U`) are labels, never file changes; batch flagging = ONE undo step. 80 undo steps.
- Presets per tab (≥ 2 photos ⇒ all, one step each); Reset per tab uses hand-written scopes (Reset LUT keeps exposure).
- LUT thumbnails on the open photo (RT-10): `POST /lut/thumbs`, lazily per visible row.

### 8.2 · Session autosave

`lib/sessionPersist.ts` writes `retouch-session.json` (800 ms) and `design-session.json` (1000 ms, `useStore.photos` +
`useDesignStore.docs`) to `~/Library/Application Support/com.actsone.retouchengine/sessions/` (300 photos ≈ 1.6 MB exceed the
WKWebView localStorage quota).

- **Write:** tmp → `sync_all` → rename → `sync_all` the folder; unchanged strings skipped; one `<name>.prev` backup that the
  empty file of «Xoá phiên» (clear session) never overwrites. Nothing after the last tick is promised.
- **Format (HM-KT-04):** `DINH_DANG_PHIEN_RETOUCH`; unknown fields round-trip; newer files move aside to
  `retouch-session-ban-v<N>.json`; broken files fall back to `.prev`. New photo keys MUST join `KHOA_ANH_PHIEN`.
- **Read:** `mergeParams` drops unknown keys and fills missing ones; `mergeSessionParams` also copies strokes and
  `crop.rect`. Wipes happen only on a flag set by the clearing action.
- **⌘Q** (`lib/flushOnClose.ts`): runs registered flushes (a registry, never a store import — a circular import once crashed
  the app), caps at 3 s, then `destroy()` (needs the `core:window:allow-destroy` permission).
- **Free up space** (`lib/storage.ts`, `dondep.rs`) never touches source photos, presets, tuning, models, API keys, chosen
  folders or brand assets.
