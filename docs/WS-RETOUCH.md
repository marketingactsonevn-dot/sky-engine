# WS-RETOUCH — Retouch entry point

## 1 · Retouch

Local photo editing uses the Python pipeline. The Design tab also works with blank documents. The UI tab order is independent of the pixel pipeline.

## 2 · Implementation

### 2.1 · Editor and background work

`app/src/retouch/RetouchWorkspace.tsx` owns the active editor and transient drafts. `useShootImport.ts` owns file/folder import, project loading and shoot suggestions. `ViewerPan.tsx` subscribes to high-frequency viewer state. `panels.tsx` maps tabs to `components/panels/`. `RetouchBackground.tsx` owns session recovery and preview scheduling. `ExportDialogHost.tsx` tracks exports across workspace changes. Photo edits, undo and persistence use `app/src/store`. HTTP requests use `app/src/lib/api.ts`.

## 3 · Focused checks

### 3.2 · Preview, colour and brushes

`npm run verify -- retouch` lists checks by function. For a pixel change, use the matching test in `engine/tests/` with the engine venv. See [pipeline and recipes](WS-RETOUCH-ANH.md).

### 3.4 · Export and design

Check the affected destination (file, gallery, image channel or album). [Design and print](WS-RETOUCH-THIETKE.md) · [local AI](WS-RETOUCH-AI.md).

## 4 · Product limits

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

### 4.3 · Đọc chỉ số

So số liệu trên cùng tập ảnh, recipe, phiên bản metric và điều kiện đo. Baseline lệch phiên bản cho kết quả SKIP. Khi kiểm tra mép tóc, hình học mắt hay xuất khổ lớn, chọn phép đo của chính chức năng đó.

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

## 5 · Editor behaviour

### B8 · Switching workspace

Defer the first paint of a long filmstrip. `check:doiws` mounts the real app, switches workspace and checks both the initial and settled DOM.

### B11 · Hidden windows

Idle polling follows document visibility. Active export jobs retain their watchdog. See the shared visibility contract in `BAY-CHUNG.md` §A-13.
