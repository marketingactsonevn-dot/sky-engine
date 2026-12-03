# WS-RETOUCH-ANH — Retouch image path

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
- **Noise & optical:** impulse → chroma (`guided` | 2-pass strip-tiled wavelet above 4 MP) → luminance → `defringe` (HM-RT-23 purple/green fringe removal, skin/lip protected). Output sharpening exists only on export, after `_fit_export`.
- **Adding a step:** `check:retouch:khai-buoc` guards the «TÁM CHỖ» block at the top of `pipeline.py` plus the GPU path
  (`color_gpu.du_dieu_kien`); a name missing from `_BUOC_APPLY` silently freezes the progress bar. Reordering ⇒ new recipe.

## 2 · Cache and keys

Session caches hold mesh, masks and image-dependent data. Declare cache keys from inputs, including size tier, recipe, face and geometry. Evict idle entries before the visible photo. The session-cache limit excludes other process memory. See the K rules in [Retouch contracts](BAY-RETOUCH.md).

## 3 · Preview

### 3.1 · Slider policy per group

`retouch/preview/usePreviewScheduler.ts` owns drag, settle and commit. Select a policy by parameter group. Only the latest eligible frame for the active photo may replace the display.

### 3.2 · Interactive frames (Skin, Reshape, Makeup)

Keep the last usable frame while expensive skin, face or makeup analysis completes. The settled render must reflect the full recipe, including masks.

### 3.3 · Cache on exact input

Reuse a prepared map only for identical source pixels, dimensions, face and upstream parameters. The ownership and invalidation cases are in `test_pmap.py`.

### 3.4 · Color drags with two LUT blocks

`lut_keo.py` and `components/LopLutKeo.tsx` implement drag preview. Apply LUTs in recipe order and make the committed frame authoritative. The composition cases live in `test_lut_ghep.py` and `test_lut_keo.py`.

### 3.5 · LaMa push, commit rhythm

Capture `lamaMoc` before requesting a frame. A pending result waits for the next engine generation. Before and prefetch requests carry the recipe and crop, and must not evict the active After cell.

### 3.6 · GPU color — OFF by default

GPU colour is opt-in. `reshape.ap_lua_chon_gpu_mau` resolves the setting and environment override. Check the active backend in `/health` when investigating a CPU/GPU pixel difference.

### 3.7 · View modes, A/B

Original · split · A/B · after (key **B**) + view as file. `clipPane` (`Viewer.tsx`) clips each pane before `scale`.

## 4 · Recipes (`pipeline_version`)

### 4.1 · Tương thích recipe

`engine/retouch/params.py` và `app/src/lib/types.ts` khai phiên bản recipe hỗ trợ. Giữ nguyên giá trị của ảnh đã lưu. Nâng cấp từ Portrait là một bước Undo. Chỉ thêm phiên bản khi thứ tự hoặc kết quả pixel của ảnh cũ sẽ đổi. Tuỳ chọn mới mặc định tắt phải giữ nguyên pixel đầu ra.

Xem nhánh theo phiên bản trong `pipeline._portrait` khi sửa mặt nạ, thứ tự màu hoặc phục hồi chi tiết. Hai ca hồi quy dành cho recipe 8 là `test_recipe8_toc.py` và `test_reshape_ban8_mat.py`.

### 4.3 · Upgrade rules

Giữ các mặc định của recipe khi khôi phục ảnh cũ. Lỗi thực thi có thể sửa cho mọi phiên bản. Thay đổi có chủ đích tới pixel cũ thuộc một phiên bản mới.

### 4.4 · Recipe 7

Xem `engine/tests/test_recipe7.py` về nâng cấp thông số makeup theo tập mốc mặt và các trường tương thích.

### 4.5 · Recipe 8

Recipe 8 thay phạm vi tác động quanh chủ thể, độ mở mắt và hai bước xử lý tóc. Xem `engine/retouch/params.py` cho nhánh tương thích của từng thay đổi.

## 5 · Color and portrait

**Rules:** default OFF ⇒ bit-identical and old sessions still open · preview = export through ONE function · engine-dependent
controls follow `/health.features` (no dead sliders). GPL projects are a source of formulas only. Gates: `WS-RETOUCH.md` §3.2.

### 5.1 · Color tab

Colour controls and saved parameter groups meet in `ColorPanel.tsx` and the Python colour pipeline. `lib/levelsXepChong.ts` defines levels stacking. Tone matching produces editable points. Preserve an identity transform at neutral settings and preview/export agreement.

### 5.2 · Portrait, heal, workflow

Use the matching portrait module and fixture for each change. Protect areas outside local edits and keep user strokes attached to the source photo. Older recipe output is covered by version-specific tests including `test_recipe8_toc.py`.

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

All five stop before an id exists (xem đường huỷ trong `retouch/ExportDialogHost.tsx`). **Channels cancel only at photo boundaries:** the per-channel
write loop (`_ghi_theo_kenh` in `engine/retouch/pipeline.py`) runs after all the expensive work and reports progress through
`_bao_khong_huy`, which ignores a cancel, so no photo is left with only part of its channel files. A cancel before that
loop still stops the photo. No test pins this. Transparent PNG keeps alpha. 45 MP peaks at ~7.5 GB RAM, so a
16 GB machine is near its limit.

### 6.2 · Parallel batches

Batch workers share the job cancel state. Publish each completed file atomically and keep completed items identifiable for resume.

### 6.3 · Upscaling, sharpening, durability

Apply output sharpening and scaling to the output-size image. `engine/retouch/ghi_ben.py` owns durable writes. `engine/tools/sky_lo.py` owns headless batch export. Source photos are inputs.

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

`protect.py` combines painted and erased areas with the automatic protection field. Check edits against `test_protect_brush.py`.

### 7.3 · Stray-hair mask brush — HAIR-01

Hair-mask edits use source-image coordinates and survive preview resizing. Behaviour cases live in `test_hair_mask_edit.py`.

### 7.4 · Liquify freeze — RS-02

Liquify freeze limits displacement inside the painted region. `engine/retouch/liquify.py` and `test_liquify_freeze.py` own the rule.

### 7.5 · Tab switch, brushes on a cropped frame — RT-02 · RT-03

`store/nhaCo.ts` releases tools incompatible with the next tab. `lib/khungNet.ts` maps strokes between the view and original frame. A cropped display must preserve source coordinates.

### 7.6 · Stroke smoothing — HM-RT-30

`lib/coMuot.ts` smooths the supported pointer strokes. Persist the resulting points so replay and undo use the same path.

## 8 · Everyday tools and autosave

### 8.1 · Everyday tools

- Filmstrip flags (`X` · `P` · `U`) are labels, never file changes; batch flagging = ONE undo step. 80 undo steps.
- Presets per tab (≥ 2 photos ⇒ all, one step each); Reset per tab uses hand-written scopes (Reset LUT keeps exposure).
- LUT thumbnails on the open photo (RT-10): `POST /lut/thumbs`, lazily per visible row.

### 8.2 · Session autosave

`lib/sessionPersist.ts` writes photo and design sessions with temporary files, atomic rename and a previous copy. Restore known fields and absent values from compatible defaults. `lib/flushOnClose.ts` flushes registered writers on quit. Cache cleanup excludes source media, preferences and models.
