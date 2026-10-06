# WS-RETOUCH — Retouch entry point

> **Last updated:** 2026-10-06.
> Local portrait editing: nine tabs (eight editing tabs + AI), a Python engine, Shoot and Album. Entry point of the four
> Retouch files (§1.4). Paths are relative to `app/src/`; `engine/…` is the Python engine at the repo root, not Fast Cut's
> `app/src/cut/engine/`. **Open it when** you touch `app/src/**` (except `cut/`, `download/`, `minimax/`), `engine/**`,
> `app/scripts/retouch/**` or the model-store Rust files. Invariants and pitfalls → `BAY-RETOUCH.md` (shared: `BAY-CHUNG.md`) · UI → `LUAT-GIAO-DIEN.md` and `LUAT-GIAO-DIEN-WS.md` §C2 ·
> open debt → `TRANG-THAI.md`.

<!-- muc-luc: generated from the ## / ### headings — rebuild with `node app/scripts/check-so.mjs --mucluc`, do not edit by hand -->
**Contents** — read the section you need, not the whole file. Line numbers: `grep -n '^## \|^### ' docs/WS-RETOUCH.md`

- 1 · What it is
  - 1.1 · Nine tabs (not pipeline order)
  - 1.2 · Algorithm ↔ AI boundary
  - 1.3 · Two quality tiers
  - 1.4 · Which Retouch file to read
- 2 · Code map
  - 2.1 · app/src/
  - 2.2 · app/src-tauri/src/
  - 2.3 · engine/
  - 2.4 · Outside the code tree
- 3 · Gates
  - 3.1 · Core: store, preview, recipe
  - 3.2 · Color, portrait, brushes
  - 3.3 · Design
  - 3.4 · Export and cancel
  - 3.5 · Album and gallery
  - 3.6 · AI tab and model store
  - 3.7 · Parent gate and measurements
- 4 · Limits and feature status
  - 4.1 · Face Size, Wrinkle, Stray hair
  - 4.2 · Accepted limits
  - 4.3 · Reading the metrics
  - 4.4 · Feature status
  - 4.5 · Claims C07–C13
- 5 · Pitfalls
  - B1 · Preview reshape ≠ export reshape
  - B2 · Ghost ears and hair at the rim
  - B3 · Grain lost in large exports
  - B4 · Brush ring offset
  - B5 · Jerky brush
  - B6 · Design Brush dead in the installer
  - B7 · Stop pressed, job keeps running
  - B8 · Workspace switch stutters
  - B9 · Self-feeding measurement
  - B10 · Bench without CSS
  - B11 · Polling while hidden
  - B12 · Shared vite cache loses imports
  - B13 · Doc numbers expire silently
- 6 · Where to look next
<!-- /muc-luc -->

---

## 1 · What it is

React in Tauri/WKWebView + a **Python engine** over local HTTP + ONNX/TFLite models outside the `.app`. Frame: rail 64 ·
panel 360 · filmstrip 72. Other workspaces share `<Header>`, `components/ui/`, tokens, toasts and i18n, not `<Shell>`.

### 1.1 · Nine tabs (not pipeline order)

`RAIL_SECTIONS` (`components/Rail.tsx`): `color · portrait · reshape · lut · makeup · bg · crop · design · ai`. `makeup` sits
under `lut` by Boss order; the comment on the constant forbids restoring pipeline order (engine: makeup is step 4.8, reshape
step 7 — `WS-RETOUCH-ANH.md` §1).

| tab | key facts | more |
|---|---|---|
| Color | 17 groups; Local Tone, Local Adjust, B&W appear only when the engine declares them; «Auto Color» sets only Temp/Tint/Exposure | `WS-RETOUCH-ANH.md` §5 |
| Portrait | skin, stray hair, blemish, wrinkles, texture, tone; «Nhóm chủ thể» (subject group) chip reloads all params; seven heal modes | `WS-RETOUCH-ANH.md` §5, §7 |
| Makeup | 12 groups, **one set per face** (`params.makeup.faces`); teeth and eyes live here because only makeup is per face | §4.4 |
| Reshape | 8 groups, `anatomy.SPEC`; values shared, geometry solved per face; Liquify needs no face | `WS-RETOUCH-ANH.md` §7 |
| LUT | `.cube` + strength + `lut_stage` (`mau`/`cuoi`); `CURATED_LUTS` = the 8 «Cưới & Chân dung» (Wedding & Portrait) looks | `WS-RETOUCH-ANH.md` §5 |
| Background | replace, edges, cleanup, shadow removal | — |
| Crop | crop, straighten, perspective, «Cắt tự động» (auto crop, writes `crop.rect`); one ratio chip = one undo step | `WS-RETOUCH-ANH.md` §7 |
| Design | layers, masks, assets point to source files; Fabric.js 7.4.0, ONE `_render` for screen and file | `WS-RETOUCH-THIETKE.md` §1 |
| AI | local only: `sd-cli` + FLUX.2-klein-4B, LaMa removal, «Mở trong MiniMax» (MiniMax video generation is never run autonomously) | `WS-RETOUCH-AI.md` |

No photo: the 7 pixel tabs dim with a tooltip; Design and Crop stay live; the frame never jumps
(`BAY-RETOUCH.md` §I item 10).

### 1.2 · Algorithm ↔ AI boundary

`BAY-RETOUCH.md` §A-10: instant slider results are the local engine (offline, reproducible); inventing content is the
AI tab, also local (`check:ai:noimay`).

### 1.3 · Two quality tiers

`engine/retouch/pipeline.py`: `fast` (preview, may approximate, long edge 1600–2600 px) and `exact` (export). Same size must
match (`check:motcua`); across sizes use `engine/bench/compare_quality.py`.

### 1.4 · Which Retouch file to read

| file | contents |
|---|---|
| `WS-RETOUCH.md` | first: tabs, code map, gates, limits, pitfalls |
| `WS-RETOUCH-ANH.md` | pipeline §1 · cache §2 · preview §3 · recipes §4 · color and portrait §5 · export §6 · brushes §7 · autosave §8 |
| `WS-RETOUCH-AI.md` | `sd-cli` §2 · models §3 · RAM §4 · cancel §5 · no fake buttons §6 · detect → erase §7 · generation §8 · shared AI §9 |
| `WS-RETOUCH-THIETKE.md` | Design §1 · Shoot §2 · client gallery §3 · print album §4 |

---

## 2 · Code map

### 2.1 · `app/src/`

| file | role |
|---|---|
| `App.tsx` | `switchWorkspace` blocks during long jobs |
| `components/ExportDialog.tsx` | scope cells reuse `LOP_MAU_CHON`/`LOP_MAU_NGHI`; never reads the store (`LUAT-GIAO-DIEN.md` §Q12) |
| `components/ControlCenter.tsx` · `model/ChiTietKho.tsx` | Config Hub from the engine schema · the ONLY place printing full paths (`LUAT-GIAO-DIEN-WS.md` §Q10) |
| `store/useStore.ts` | photos, `params`, undo/redo, export, health watch, autosave |
| `store/use{Design,Album,Heal,Tool,TocLongMi}Store.ts` | design · album · heal · tools · hair/lash masks |
| `store/useChonDomStore.ts` · `useCanhBaoClipStore.ts` · `khopTong.ts` · `softProof.ts` | view/session state kept OUT of `params`, undo and export by construction |
| `lib/api.ts` · `lib/types.ts` | the ONLY engine bridge (`maxSize = 1600`) · `PARAM_GROUPS`, `SECTION_SCOPE` |
| `lib/chonDom.ts` · `lib/canhBaoClip.ts` | `SAN_KHOP = 0.0015` = `spotpick.SAN_KHOP` · `NGUONG_CLIP_HI = 254` / `NGUONG_CLIP_LO = 1` |
| `i18n.*.ts` | new Vietnamese strings go in `i18n.<area>.ts` fragments |

### 2.2 · `app/src-tauri/src/`

`lib.rs` engine lifecycle (`READY_PREFIX`, `--parent-watch`) · `sdcpp.rs`/`aive.rs` (`WS-RETOUCH-AI.md` §2, §3) ·
`kho_model.rs` shared downloader: `curl --continue-at` to `.dangtai`, bytes + SHA-256 checked BEFORE the atomic rename, five
error codes are a UI contract · `dondep.rs` cleanup with a DO-NOT-DELETE list · `tukiem.rs` self-test in the signed `.app`
(`BAY-NATIVE.md` §L-6).

### 2.3 · `engine/`

| file | role |
|---|---|
| `engine/bootstrap.py` | venv **3.12**, numpy 2.0.2 pinned; wheels stop at cp312 — **never 3.13/3.14**; keep scipy (`khop_tong`) |
| `engine/server/service.py` | routes in `_route`; finished jobs release photos; `GIU_KHUNG_S = 60` s, `GIU_JOB_S` 30 min, `keep=200`; never touches a running job (AUD-009) |
| `engine/server/cors_policy.py` | CORS only `localhost:5174`; `duoc_doi_du_lieu()` rejects cross-origin POST/PUT/DELETE (incl. `null`) with 403 BEFORE the handler — CORS blocks reads, not side effects |
| `engine/retouch/pipeline.py` | Session, cache, step chain; RAM ledger cap 480 MB |
| `engine/retouch/dau_trong_so.py` | `(path, bytes, mtime_ns)` per weight file; mismatch ⇒ `reset()`; there is no reset route, so a missed call is silently wrong |
| `reshape.py` | MLS warp + `topology_guard` + layer-6 rim patch (B2); `_KEP` over ±100 is settled (`BAY-RETOUCH.md` §D) |
| `inpaint_lama.py` · `phong_to_video.py` | LaMa ONLY on `CPUExecutionProvider` (CoreML 3.4× slower) · MiniMax video upscale (`WS-MINIMAX.md` §3.6) reuses `upscale.nang_voi_session` |

### 2.4 · Outside the code tree

- `app/scripts/retouch/`: gates run under vite (`run-vite.mjs`); `do-*.ts` are measurements, NOT gates.
- `vendor/luts/` is regenerable byte for byte; `app/vendor/sdcpp/` is pinned.
- Weights: `/Users/Shared/AI_LIBRARY/SKY_Engine/` (outside the `.app` and git). Sessions: `WS-RETOUCH-ANH.md` §8.2.

---

## 3 · Gates

*Run from `app/`. Each behaviour is described where it lives (`WS-RETOUCH-ANH.md`); this is the index. Never loosen a
threshold; timing-dependent cases wait on conditions.*

### 3.1 · Core: store, preview, recipe

- Base: `npm run typecheck` · `check:retouch` (`verify-retouch.ts`) · `check:selectors` (React #185 in the installer) · `check:uxui` · `check:chu` · `check:header:hep` · `check:tokens` · `check:i18n`.
- Preview: `check:retouch:settle` · `check:muot` · `check:dua` · `check:preview:huy` · `check:preview:memo` ·
  `check:restore:cache` · `check:hub:soram` · `check:lutkeo:lop` · `check:ngansach` (0 photo reads, face detections or
  sessions after the first drag frame) · `check:lamawait` · `check:chip:ban` · `check:retouch:osoi`.
- `check:motcua` — `Session.render` ↔ `_render_full` within 0.002 mean / 2.0 max at the same size.
- Recipes: `check:vamun` · `check:phienban` (`WS-RETOUCH-ANH.md` §4) · `check:retouch:kep` (`BAY-RETOUCH.md` §A-8) ·
  `check:retouch:khai-buoc` · `check:retouch:khai-loai`.
- Idle cost: `check:pin` (B11) · `check:doiws` (B8) · `check:clip` · `check:gpu:congtac`.
- History and culling: `check:retouch:snapshot` · `check:retouch:dan-tuong-doi` · `check:retouch:luat-exif` · `check:lichsu`
  · `check:lichsu:ui` · `check:cull` · `check:goiyloc` · `check:vungnet` · `check:retouch:scope`.
- Autosave (`WS-RETOUCH-ANH.md` §8): `check:phien` · `check:phien:kholon` · `check:phien:atomic` · `check:phien:ben` ·
  `check:dinhdang`.

### 3.2 · Color, portrait, brushes

- Color (`WS-RETOUCH-ANH.md` §5.1): `check:retouch:wbpick` · `check:retouch:tat` · `check:retouch:curve:mode` ·
  `check:retouch:skinprotect` · `check:retouch:bw` · `check:retouch:levels` · `check:retouch:matchtone` ·
  `check:retouch:tonglocal` · `check:retouch:tonglocal:app` · `check:retouch:localadj` · `check:retouch:localadj:app` ·
  `check:retouch:nr:wavelet` · `check:retouch:nr:wavelet:app` · `check:retouch:sharpen:rld` ·
  `check:retouch:sharpen:rld:app` · `check:retouch:raw:vaisang` · `check:raw:giaima` · `check:lut:cuoi` ·
  `check:retouch:lutthumbs`. `tonglocal` and `nr:wavelet` compare with the pre-feature code (baseline source at the top of
  `test_tong_cuc_bo.py` / `test_nr_wavelet.py`); a lost baseline fails.
- Portrait (`WS-RETOUCH-ANH.md` §5.2): `check:retouch:cbdl` · `check:retouch:cbdl:app` (does NOT need the installed build) ·
  `check:retouch:heal:content` · `check:retouch:heal:van:app` · `check:retouch:chondom` · `check:retouch:chondom:hang` ·
  `check:rang` · `check:chemi` · `check:mat` (§4.4). `test_spot_exclusions.py` (`check:engine:nhanh`, `quality='exact'`)
  covers the pre-color cluster stage.
- Brushes (`WS-RETOUCH-ANH.md` §7): `check:retouch:cove` (B4, B5) · `check:retouch:nhipve` · `check:retouch:co-muot` ·
  `check:retouch:baove` · `check:retouch:bang` · `check:retouch:crop:toan` · `check:retouch:crop:that` ·
  `check:retouch:crop:app` (signed `.app`, `SKY_APP_PATH`, in `MIEN_TRU`).
- `check:grain` (B3) · `check:khotolon` (preview = export at real size).

### 3.3 · Design

`check:design:nguonanh` (a swallowed `chuanBi*` rejection dropped photos/logos) · `check:design:cove:that` ·
`check:design:cove:app` · `check:design:covedom` (B6) · `check:design:svgid` · `check:design:gioihan` (§4.2) ·
`check:design:layerpro` · `check:design:layerpro:that` · `check:design:undo` · `check:design:mask` · `check:design:mask:that`
· `check:design:biendoi` · `check:design:biendoi:that` · `check:design:psd` · `check:design:psd:that`
(`WS-RETOUCH-THIETKE.md` §1). `check:design:gopben:app` repeats the merge cases across two real launches — exempt, run per
`PHAT-HANH.md` §4.

### 3.4 · Export and cancel

- `check:xuat:dung` · `check:xuat:huyhop` — every export path stops even before an id exists (B7).
- `check:xuat:songsong` — multi-slot output bit-identical to one slot; Stop ⇒ `cancelled` within 0.5 s.
- `check:kenh` · `check:uoc:dungluong` · `check:xuat:ben` · `check:xuat:chaytiep` · `check:lo:khongapp` (headless batch ≡ app
  path byte for byte) · `check:retouch:xuat:net` · `check:retouch:xuat:net:app` · `check:doc-treo` (§4.3) · `check:shell`.

### 3.5 · Album and gallery

`check:album` (cm → mm → px controls 2433×3614 · 3614×5386 · 4795×3614) · `check:album:huy` · `check:album:pdf` ·
`check:retouch:album:icc` (no `icc` ⇒ byte-identical PDF; with `icc` the profile is embedded — `WS-RETOUCH-ANH.md` §5.1; the
render case skips without `sips`, so read the skip count) · `check:gallery` (no `fetch(`, `type="module"` or internet links —
they break on `file://`).

### 3.6 · AI tab and model store

`check:sdcpp:bundle` · `check:sdcpp:model` · `check:sdcpp:tiendo` · `check:sdcpp:huy` · `check:sdcpp:day` · `check:bundle` ·
`check:ai:noimay` · `check:ai:vedia` · `check:ai:hoso` · `check:ai:ghep` · `check:bodomat` · `check:engine:nhamodel` ·
`check:bench:chammu` · `check:vlm:json` (`WS-RETOUCH-AI.md`). `check:ai:goiy`: «Thay vùng tô» (replace painted area) sends
exactly the visible prompt, no hidden text. Helper engines: `check:autocrop` · `check:upscale` · `check:facerestore` ·
`check:relight` · `check:detect` · `check:sam` · `check:ground` · `check:tocmi` · `check:bongphong` · `check:keomat`. Wiring:
`check:daynum` (every engine group exists in `types.ts`) · `check:model:loitai` · `check:rust:khuon`.

### 3.7 · Parent gate and measurements

- `check:tatca` runs every `check:*` except clusters; exemptions live in `MIEN_TRU` (`app/scripts/cong-cha-mien-tru.mjs`);
  the `.app` gates (`check:retouch:crop:app`, `check:design:cove:app`, `check:tukiem:app`) run by hand when closing an
  installer. Only `TRANG-THAI.md` records the baseline.
- `check:anh` — the image cluster (defined in `app/package.json`).
- `check-engine-payload.mjs` (`beforeBuildCommand`) — payload not older than engine code.
- `check:cheo-cay` · `check:engine:nhanh` (`BAY-NATIVE.md` §C-21).
- `engine/tests/run_all.py` — full suite (`BAY-CHUNG.md` §C-24; guarded by `check:pytest-gom`): idle machine, "no NEW
  failures", no `-x`. `test_reshape_all.py` is in no `check:*` key.
- `check:bancan` (B10) · `check:animation` (B11) · `check:cut:vonglap` (B9).

**`do:` measurements are NOT gates** (numbers drift with load; gates use counts). `do:chrome` measures real Chrome with a
fake engine; `WIN=` is the window size (`BAY-CHUNG.md` §F-WIN). Floor ~8 ms. Baseline 1512×858: all actions at the
floor except workspace switch 34.7 / 47.1 ms and clip drag 22.3 / 25.3 ms (median / p90). Engine benches: `engine/bench/`
(run with `engine/.venv/bin/python`; `do_bytes_phien.py` → `BAY-RETOUCH.md` §K10).

---

## 4 · Limits and feature status

*Open debt: `TRANG-THAI.md` §3, §4.2, §5–§7. Native acceptance of the latest Retouch batch (recipe upgrade, Skin drag, A11,
A18) was NOT run — `TRANG-THAI.md` §4.11. Boss-only checks: `USER-CAN-KIEM-TRA-BANG-TAY.md`.*

### 4.1 · Face Size, Wrinkle, Stray hair

**Face Size.** p95 0.17–0.35 % against the 0.5 % threshold, size-invariant, inside the 2.20 IPD fence. Never drop
protection to improve a number (it moved a held object 10.27 px). `test_face_size_keep_pullback.py`,
`test_face_size_local.py`.

**Wrinkle (RT-01).** Passes 13/13 by flipping grooves along lip corner and beard, NOT by loosening the lip guard; ≤ 50 is
bit-identical to the old path. Worst `texture_keep` −0.0241 (ceiling −0.03). ⚠️ Tier two depends on the box-offset fix of the
LaMa wrinkle ramp — without it ≤ 50 fails 24/24 (`test_wrinkle_box`). Keep the no-inpainting guard around the eyes.

**Stray hair (RT-02).** Frizzy blond rims fail on polarity (bright lines) and the density gate, not resolution. Skin patch
width stays 0.025 (0.020 measured worse). `BG_FRINGE_TRIM` is gone; redoing it needs an alpha-separation stage. Blond hair on
bokeh: 0 px detected. `test_strayhair_reach.py`.

### 4.2 · Accepted limits

Shared (N11 · N29 · N34 · N37 · N44): `TRANG-THAI.md` §7. Retouch:
- **Lipstick gamut** — `BAY-RETOUCH.md` §C-16. The hard clamp stays last; `makeup_gamut_knee` 0 = old path bit for
  bit. `test_makeup_port.py`.
- **Eye Symmetry: 166 control points > ceiling 149** — named exception (Boss decision) that preserves saved-recipe pixels.
  `LEDGER_OVER_BUDGET` in `test_reshape_all.py` names it; every other slider stays ≤ 149.
- **Eyeball Size keeps the lid still — `iris_px` named exception** (Boss decision): `NGOAI_LE_CO_TEN` in
  `engine/bench/corpus/metrics.py` gives `(iris_px, eyeball_size_l/_r)` ceiling 0.65; the general gate 0.5 is NOT loosened.
  The residual sits in the deliberately held 0.030 IPD lid band; narrowing it moves the lid on an unreliable edge estimate,
  and a hard cut only fools the metric. Controls: other sliders over 0.5 and eyeball over 0.65 still fail. Reopen with
  lid-edge refinement.
- **Corpus baseline** (accepted; recipe 8 · metric v3, 446 images): 0 design-gate violations. bo104 keeps one pre-existing
  violation (synthetic `eye_symmetry` amplitude 0.441 < 1.0 on n = 6 near-symmetric images; same in recipe 7; the full group
  passes at 1.23). Controls: self-comparison 0 regressions; an injected fault is caught (`engine/bench/corpus/e4_doi_chung.py`);
  `test_reshape_regression` tier 3: 0 regressions.
- **Nose and mouth under-deliver at the rim** (`nose_tip_size` 0.62–0.98, `mouth_size` 0.68–1.00 of declared amplitude);
  unfixed and ungated (`TRANG-THAI.md` §4.2).
- **Design on Fabric** — old-project text may shift a few px vertically; first hit-test ~300 ms. The promise is preview =
  file, not pixel-identity with old versions.

### 4.3 · Reading the metrics

- `test_reshape_regression`: field = 0 outside each group's outermost fence; every live slider moves ≥ 1 % IPD.
  `symmetrize`/`eye_symmetry` are scored after dividing by `anatomy.symmetry_pose_factor`; raw displacement is printed at
  tier 2 as report only. Never amplify turned faces to reach a raw floor.
- **Tiered texture contract** (`SAN_TEXTURE`, `engine/bench/retouch_contact_sheet.py`): `texture_keep` ≥ 0.92 and
  `neck_texture_keep` ≥ 0.85 measured BEFORE intentional wrinkle removal; the final image is scored OUTSIDE the dilated
  `wrinkle.reduce` force map plus a protected hair/lid/edge zone; inside-mask values are report-only. Empty area ⇒ not
  measured ⇒ fail. Recipe 1 fails on purpose (its LaMa wrinkle layer lies outside the mask). `test_mask_robustness` exit
  code 1 is normal (`BAY-CHUNG.md` §F).
- **Corpus metric v3** (`METRIC_CHANGES` 3): background motion measured from the subject edge; `iris_px` counts only the
  visible iris (lid motion is `iris_lid_px`). Controls: `test_corpus_metric_v3_nen.py`, `test_corpus_metric_v3_iris.py`.
- **Tier 3 SKIPS, it does not pass**, when the baseline's metric or recipe differs (the §4.2 baseline matches, so it runs).
  A different image-set baseline once produced 54 false regressions; keep that net.
- **Export**: a dead source raises `NguonKhongPhanHoi`. Not reproduced: two exports into one `outputDir`; Reflection
  across a band edge.
- **WKWebView canvas ceiling 268.4 MP** (2²⁸ px); keep band splitting and the runtime probe.

### 4.4 · Feature status

*RT-01…03 here are feature codes, not the brush RT-02/RT-03 of `WS-RETOUCH-ANH.md` §7.*

| feature | available | limits |
|---|---|---|
| Teeth (MK-02) | `teeth` default 0; five-gate mask; Δ 0/255 outside it | no braces; thresholds `BAY-RETOUCH.md` §D, §C-60 |
| Eyes (MK-03) | sclera (§C-62), red eye, Iris Detail, Catchlights, `_eye_occluder` | no iris synthesis; occluder not certified for hands/glasses |
| Neck · Hair | creases, body tone, hair color, restore, mask edit (HAIR-01); hairline protected by default | no neck warp (RS-03), Hair Volume or strand synthesis |
| Content-aware | heal + LaMa + AI tab; MOVE (RT-03) via `healing.py` `move` | MOVE is pure translation by design |
| Lashes | thicken/darken; `From reference face` colors | no new lashes; look detector MK-04 removed |
| Eyeliner · Blush | eyeliner draws the UPPER lid only (a lower-lid line reads as fake dark circles; `EyelinerParams`); blush adds a horizontal Gaussian spread, engine knob `makeup_blush_spread_u` (default 0.70), a Config Hub knob like `makeup_lum_follow`, not a new slider | no lower-lid eyeliner |
| Extra reshape | Brow Length L/R · Eye Symmetry | Eyelid Crease, Nose Bridge, Nostril, Neck need an anatomical primitive + pixel/pose gate |
| Protect brush (MASK-01) | paint/`erase`, «Auto guard» | selection model only if hand painting exceeds 30 % (≥ 50 real photos) |
| Spots (SPOT-01) | `blemish.spots_off`; every `analysis.spots` user goes through `spotpick.filter_spots` (`BAY-RETOUCH.md` §H — H.1) | candidates change with size (1600 ↔ full export) — `TRANG-THAI.md` |
| Head Pose (RS-04) | ±100 = ±2.5°; `HEADPOSE_TAM_GIAC=0` is the A/B control | large angles deferred to Version 2 (`TRANG-THAI.md` §6) |

Removed by Boss order; re-add only for a NEW reason: SwinIR, Florence-2, OCR (use macOS Vision).

### 4.5 · Claims C07–C13

C07 color GPU off by default, 1.88–2.57× · C08 RAW `cr3 arw nef cr2` via `rawpy` 0.27.1 / LibRaw 0.22.1 · C09 parallel export
1.49× at 3 slots · C10 TIFF carries no EXIF and the UI does not promise it · C11 the PNG estimate stays labelled «≈» · C12 k²
size scaling fixed · C13 "silent histogram" not reproduced ⇒ `SAMPLE_WIDTH` unchanged.

---

## 5 · Pitfalls

### B1 · Preview reshape ≠ export reshape

`topology_guard` counted folds on a size-dependent grid. Integrate on the CANONICAL grid; the λ ladder is only an emergency
tail. `test_reshape_lambda_bat_bien_kho`.

### B2 · Ghost ears and hair at the rim

The layer-6 rim patch took background from the unwarped frame. `_vien_tin_cay()` + `_VIEN_NGUONG_CHU_THE = 0.35` inject
background only where trusted; never disable `VIEN_LOP6_BAT` (Boss order). `test_vien_lop6_bong_ma.py`.

### B3 · Grain lost in large exports

WebKit silently skips filtered groups above ~17 MP; `lib/designGrainCuaSo.ts` tiles ≤ 12 MP. `check:grain`.

### B4 · Brush ring offset

`--ui-zoom` makes `clientX` client px while `drawW` is layout px. Divide by `hopRef.k` measured at `pointerdown`
(`useNetVe.ts`, `thangCua`). CV-10.

### B5 · Jerky brush

`useNetVe.ts` captures geometry once per stroke, listens on `window`, uses `getCoalescedEvents`, clamps only on save.
`check:retouch:cove`.

### B6 · Design Brush dead in the installer

Missing `z-index` on `div.canvas-container`, and WebKit sizes an empty `<svg>` 0×0. Use `zIndex: Z_LOP_DOM` and a full-size
transparent `<rect>`. `BAY-NATIVE.md` §L-12.

### B7 · Stop pressed, job keeps running

Tombstones are PASS COUNTERS (`luotXuat`, `luotGallery`, `luotQuet`) checked before `POST /jobs` and after SSE attaches; a late
`createJob` ⇒ `cancelJob(created.id)`. `BAY-NATIVE.md` §N6-quater. `check:xuat:dung`.

### B8 · Workspace switch stutters

`HoanSauKhungDau.tsx` builds long lists in the second render (`useDeferredValue`, threshold 120 photos / 60 clips); the closed
path must NOT MOUNT `<VoHoan>`. `check:doiws`.

### B9 · Self-feeding measurement

`measureStage()` grew `containerSize` each pass; cap at 3 size writes per frame. `check:cut:vonglap`, `BAY-CHUNG.md`
§A-14.

### B10 · Bench without CSS

`tuKiemCSS()` throws before any number; `check:bancan` requires every stylesheet of `main.tsx`. `BAY-CHUNG.md` §F-CSS.

### B11 · Polling while hidden

`startHealthWatch` sleeps while `document.visibilityState === 'hidden'`; `ghiHealth` skips unchanged data. `check:pin`;
`BAY-CHUNG.md` §A-13.

### B12 · Shared vite cache loses imports

Parallel vite gates share a `cacheDir` and drop `fabric`. Use `SKY_VITE_CACHE` (`BAY-NATIVE.md` §C-35); other-port CORS:
`SKY_CORS_DEV_ORIGIN` (`BAY-NATIVE.md` §L-11).

### B13 · Doc numbers expire silently

Count with a command; only `TRANG-THAI.md` states machine counts (`check:so`); licences come from the file on disk
(`BAY-CHUNG.md` §C-10).

---

## 6 · Where to look next

| need | file |
|---|---|
| invariants, thresholds, cache §K · release | `BAY-RETOUCH.md` · `PHAT-HANH.md` |
| other workspaces · Windows | `WS-FAST-CUT.md` · `WS-DOWNLOAD.md` · `WS-MINIMAX.md` · `BO-CAI-WINDOWS.md` |
| standing orders · recent sessions | `README.md` "Operating rules" · `BAN-GIAO.md` §6 |

Truth lives in code: tab order `RAIL_SECTIONS` · knobs `engine/retouch/tuning.py` · feature status
`engine/retouch/registry.py`. Never in the `.app` or git: `/Users/Shared/AI_LIBRARY/SKY_Engine/`, `sessions/`,
`Demo/Ảnh Raw demo/` (irreplaceable; outside the checkout since 2026-10-06 — restore it to the repo root before running
the gates that read it, `BAY-RETOUCH.md` §H).
