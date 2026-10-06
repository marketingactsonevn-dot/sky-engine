# WS-FAST-CUT — Fast Cut workspace (entry file)

> **Last updated:** 2026-09-27.
>
> Read before editing `app/src/cut/**`, `app/src-tauri/src/{cut,phude,waveform,noilai,giong_doc}.rs`,
> `app/src-tauri/src/watermark*` or `app/scripts/cut/**`. Paths are relative to `app/src/cut/` unless stated (`engine/`
> here is `app/src/cut/engine/`, not the Python engine). UI rules → `LUAT-GIAO-DIEN.md` and `LUAT-GIAO-DIEN-WS.md` §C1 · engine rules →
> `BAY-FAST-CUT.md` (shared rules: `BAY-CHUNG.md`) · debt → `TRANG-THAI.md` · Boss-only checks → `USER-CAN-KIEM-TRA-BANG-TAY.md`.

<!-- muc-luc: generated from the ## / ### headings — rebuild with `node app/scripts/check-so.mjs --mucluc`, do not edit by hand -->
**Contents** — read the section you need, not the whole file. Line numbers: `grep -n '^## \|^### ' docs/WS-FAST-CUT.md`

- 1 · What it is
  - 1.1 · Fast Cut file group — which file to open
  - 1.2 · Boundaries — what does not belong here
- 2 · Code map
  - 2.1 · Entry points
  - 2.2 · core/ — pure functions, gates run them under Node
  - 2.3 · engine/ · hieuUng/ — argv builders
  - 2.4 · services/ — disk, invoke, browser
  - 2.5 · store/ — zustand
  - 2.6 · hooks/ · shortcuts/
  - 2.7 · components/
  - 2.8 · components/Timeline/
  - 2.9 · Rust
  - 2.10 · Sidecars · resources · Python engine
  - 2.11 · Gates — app/scripts/cut/
- 3 · Rules for editing Fast Cut
  - 3.1 · Four steps; only one writes files
  - 3.2 · Per-clip or per-batch effects
  - 3.3 · Deliberately out of scope
  - 3.4 · Shared contract and eight rules
  - 3.5 · Where HM-* task codes live
- 4 · Clip fingerprint — REQUIRED READING
  - 4.1 · What it is
  - 4.2 · What happens if one cell is forgotten — six steps
  - 4.3 · Fingerprint cells — feature → cell table (count: SO_O in app/scripts/cut/verify-con…
  - 4.4 · Five rules for adding a cell
  - 4.5 · Cell 14 — batch-wide settings pushed DOWN into every clip
  - 4.6 · The 29 fingerprint-reader files move together
  - 4.7 · Gate check:cut:condau
- 5 · Gates that guard it
- 6 · Debt — kept in TRANG-THAI.md, not here
- 7 · Traps — symptom → cause → avoidance
- 8 · Where to look next
<!-- /muc-luc -->

---

## 1 · What it is

Fast Cut splits a long shoot into per-client clips and assembles reels. Input: one or more sources (desktop: no limit,
`tranNguon()` = `Infinity`; web: `TRAN_NGUON_WEB = 6`) plus an optional shoot-log CSV. FFmpeg writes clips by **stream
copy** — bit-exact, disk speed (`WS-FAST-CUT-XUAT.md` §7.1). The browser build (vite 5174) does not cut; it exports
`.sh`/`.bat` with the same argv, minus loudness normalisation.

### 1.1 · Fast Cut file group — which file to open

| About to change… | Open |
|---|---|
| code map, shared rules, clip fingerprint, gates, traps | this file |
| import, CSV, `.fastcut.json`, session log, shortcuts, templates, relink | `WS-FAST-CUT-TIMELINE.md` §1 |
| timeline, trim, magnet, blade, merge groups, highlights · speed, frame hold · transitions | `WS-FAST-CUT-TIMELINE.md` §2 · §3 · §4 |
| overlays, blending · adjustment layers, masks · curves · photo → clip, Ken Burns, recap | `WS-FAST-CUT-TIMELINE.md` §5 · §6 · §7 · §8 |
| separation, playback, bed · waveform, Audio lane · joins · viewer probe | `WS-FAST-CUT-TIENG.md` §1 · §2 · §3 · §4 |
| volume curve, voice clean-up, voice-over, B-roll audio | `WS-FAST-CUT-TIENG.md` §5 |
| filter chain · render, cancel · delivery files, review sheet, 9:16 | `WS-FAST-CUT-XUAT.md` §1 · §2 · §3 |
| colour, LUT, effects, HDR, preview ≡ output · subtitles · watermark · baselines, Windows | `WS-FAST-CUT-XUAT.md` §4 · §5 · §6 · §7 |

### 1.2 · Boundaries — what does not belong here

- Header shared with Retouch; body and store are separate (#B7). One UI scale app-wide (`lib/uiScale.ts`, Shift +
  «+»/«−»); bare `=`/`-` zoom the ruler.
- Switching workspace during a Cut render/export (or a Download) is refused at the toggle, with a toast saying why.
- Stills → Retouch · web downloads → Download · AI video → MiniMax.

---

## 2 · Code map

Only files whose role is a contract are named; list a folder for the rest.

### 2.1 · Entry points

`CutWorkspace.tsx` · `host.ts` (**the only bridge to Rust**; `check:cut:ipc`) · `types.ts` (`VideoSegment`,
`OverlayItem`, `MusicTrack`, `CutSource`, `clipConTiengGoc`).

### 2.2 · `core/` — pure functions, gates run them under Node

- `fingerprint.ts` — clip fingerprint (§4); read before adding any effect.
- `segmentQueries.ts` — the only seconds ↔ ruler converter: `segmentDuration` (drawing), `exactTimelineDuration`
  (delivery, includes frame hold), `timelineToSource` (§3.4 rule 4).
- `luatCapNhat.ts` — the single clip-edit door `apLuat` (`kep-nguon → goc-duong-cong → toc-do → giu-khung`).
- `nhacMoc.ts` — one strip position/loudness formula for preview and exporter · `thuTuLop.ts` — stacking order ·
  `addInCoverage.ts` — overlap rule, `addInsDigestOf` · `nhip.ts` — beat grid.
- `types.ts` — a `Segment` is an intent to cut; its CSV row stays verbatim on `Segment.source`.
  `DEFAULT_RENDER_SETTINGS` (concurrency 4).

### 2.3 · `engine/` · `hieuUng/` — argv builders

`engine/ffmpegArgs.ts` is **the only FFmpeg argv builder** (incl. `conGiDeNung`, §4.4); edit ⇒ `check:cut:args`. Also
`engine/types.ts` (`ClipAddIns`, `BedMix`, `KHOA_CHINH_MAU`) · `engine/native.ts` (`run_cut`, cancel, encoder fallback,
`giao()`) · `engine/nhomGop.ts` (pieces → concat copy → bed mix) · `engine/script.ts` (same argv as `.sh`/`.bat`).
Template assets go through `run_cut` (`engine/chepTaiNguyen.ts`), no new IPC. `hieuUng/` is the effect registry
(`DAI_BAC`, `HIEU_UNG_CO_SAN`; §3.4 rule 5).

### 2.4 · `services/` — disk, `invoke`, browser

`mediaExportService.ts` (`buildExportPlan`, `muteSource = !clipConTiengGoc(segment)`) · `projectFile.ts` +
`projectSchema.ts` (`.fastcut.json` via the `DINH_DANG_DU_AN` ladder; undo and `cutFingerprints` not saved) ·
`phuDeService.ts` (whisper, `digestPhuDe`, `MAC_DINH_KIEU_PHU_DE`) · `textRender.ts` (text → PNG → `overlay`, never
`drawtext`) · `songService.ts` (waveform cache keyed by source) · `sourceAudioPcm.ts` (`WS-FAST-CUT-TIENG.md` §2.1).

### 2.5 · `store/` — zustand

`useStore.ts` is the Fast Cut store (`cutFingerprints`, `confirmationInvalidation`, `tachAmThanh`, `setCurrentTime`).
`goiYCat` · `lamSachGiong` · `tachNguoi` · `dinhDanhBamMat` (§4.3) live outside project, history and fingerprint.

### 2.6 · `hooks/` · `shortcuts/`

`hooks/useKeyboardShortcuts.ts` + `shortcuts/shortcutBindings.ts` (shared key table: `lib/phimTat/dangKy.ts`).

### 2.7 · `components/`

`VideoPlayer.tsx` (two `<video>` slots, `AudioBed`, draw loop) · `BulkRenderModal.tsx` (RENDER dialog) ·
`PipelineBar.tsx` · `BangTomTatDuAn.tsx` · `captionPaint` (shared by preview and rasteriser).

### 2.8 · `components/Timeline/`

`snapping.ts` (`SNAP_THRESHOLD_PX = 8`, **one magnet for every gesture**) · `zoom.ts` (`ZOOM_UNIT_PPS = 0.08`,
`ZOOM_BASE = 1.055`, pointer-anchored) · `khungChon.ts` (marquee: touch selects) · lanes `overlay` · `clip` · `phude` ·
`audio`.

### 2.9 · Rust

`cut.rs`: `stage_*`, `probe_source`, `save_text_file` (atomic; `giuBanTruoc` ⇒ hard-linked `.prev`), `run_cut`,
`quet_ranh_canh`. The ffprobe argv exists only here, pinned by cargo test to `argv_cases.json` › `probeArgs`. Every
spawn uses `lenh_nhom`; cancel (`cut::giet`) kills the whole process group. `watermark.rs` runs a process-wide batch
queue (deliberate); `watermark/thamso` defaults are the measured set.

### 2.10 · Sidecars · resources · Python engine

- `app/src-tauri/binaries/`: full `ffmpeg`/`ffprobe` builds (`libx264`/`libx265`/`libass`/`vidstab`/`zscale`), **GPL**
  (#B12), rebuilt by `build-ffmpeg-day-du-macos.sh`; `whisper-cli` (whisper.cpp v1.9.3, MIT); `*.lock.json` pins
  sources; VAD model `resources/whisper/ggml-silero-v6.2.0.bin` is bundled.
- Python endpoints: `/nhip` · `/mat-khung` · `/mat-quy-dao` (tracker identity also in `/health.matQuyDaoDinhDanh`) ·
  person/object masks share the `MATNA_JOBS` queue (`WS-FAST-CUT-TIMELINE.md` §6.5). Changing trajectory sampling
  without changing a constant ⇒ bump `THUAT_TOAN_QUY_DAO` (engine) or `PHIEN_BAN_QUY_DAO_APP` (`core/banDoc.ts`).
- `vendor/luts/` is shared with Retouch; the 8 `sky-cuoi` `.cube` files are regenerated byte-exact by
  `app/scripts/gen_look_cuoi.py`.

### 2.11 · Gates — `app/scripts/cut/`

Each `verify-*.ts` is a leaf gate (§5). `fixtures/` (#B29) · `chrome/khopXuat.ts` (output side + thresholds of both
`check:cut:xemthu:khop` variants) · `dongHoMau.ts` (self-timestamping source: base-4 colour per second, 1 kHz tone on
odd seconds; `SKY_DONG_HO_LECH=1` makes the tested path read one frame late, and its block must go red). Benches:
`do:muot:cut` · `do:muot:gop` · `do:keogian`. Self-test pages `tukiem/do*.tsx` open with `?kichban=<name>`; drivers
`app/scripts/tukiem/chay-do-<name>.mjs` exit `3` = not measurable, `4` = not the installed build
(`BAY-NATIVE.md` §L-13; non-compliant drivers: `TRANG-THAI.md` §4.6).

---

## 3 · Rules for editing Fast Cut

### 3.1 · Four steps; only one writes files

`SOURCE` → `LOG` (CSV, still a plan) or `CUSTOM` (edits) → `RENDER`, **the only step that writes files**; `CONFIRM_LIST`
is exactly what will be written, and CONFIRM is the tick inside the RENDER dialog. `BangTomTatDuAn` shows what was
written.

### 3.2 · Per-clip or per-batch effects

Clip effects live in the clip inspector (fingerprint cells, §4.3); batch settings (`RenderSettings`) live in the RENDER
dialog (§4.5). An effect forces a **re-encode**, and the UI says so (ENC badge, re-encode count with reasons). New
burn-in paths widen `planAddIns`; never add a second function (#B24).

### 3.3 · Deliberately out of scope

One PNG `overlay` per subtitle line (400 lines = 400 inputs, hits the argv limit); `libass` is one filter per reel. Clip
→ PiP does not exist. Agreed contract (deferred ⏸, `TRANG-THAI.md` §6): PiP is an explicit, undoable action that turns a
main clip into an overlay with B-roll semantics on the chosen parent clip(s); only it removes that clip's own output,
and the source is untouched. Importing B-roll never changes a batch's output-file count.

### 3.4 · Shared contract and eight rules

**Shared contract:** a feature at its default ⇒ byte-identical argv, unchanged fingerprint, old projects open unchanged;
its gate has an identity check and a check that is red on the old code. Open source: MIT/Apache (OpenCut, Compositor,
Pixelle-Video) ⇒ notice at the file top; AGPL (Concat) ⇒ learn the formula, rewrite, credit it.

1. **Stacking order = order of `state.overlays`, one source `core/thuTuLop.ts`** for viewer, argv and fingerprint
   (`WS-FAST-CUT-XUAT.md` §1 rule 5). `thuTu` enters the add-in only when array order differs from text → image →
   B-roll. `viTriChong` indexes the batch's full array.
2. **New project/settings fields are optional (absent = old) and stay out of `DEFAULT_RENDER_SETTINGS`** — the writer
   saves `{ ...cutSettings }`, so a new default key rewrites every project file. Never write defaults; junk reads as
   absent. `PROJECT_VERSION` is 4; raising it adds one `DINH_DANG_DU_AN` step (`lib/dinhDangLuu.ts`) with a fixture.
3. **A new field on `VideoSegment` · `OverlayItem` · `MusicTrack` · `Track` · `RenderSettings` · `ProjectSource` ·
   `FastCutProject` joins `KHOA_CLIP` · `KHOA_LOP` · `KHOA_NHAC` · `KHOA_HANG` · `KHOA_THIET_LAP` · `KHOA_NGUON`
   (`services/projectSchema.ts`) in the same change** — else it is treated as unknown and resurrects deleted values.
   Unknown fields from newer builds ride in `truongLaDuAn`. Output-changing fields also follow §4.4/§4.5.
4. **Seconds ↔ ruler only through `core/segmentQueries.ts`; clip-picture edits only through `apLuat`.** `check:cut:luat`
   holds raw `endTime − startTime` and hand conversions at 0 outside `TRAN_MIEN_TRU` (which may only shrink). Never add
   frame hold by hand — ask `exactTimelineDuration` or `doDaiRaCuaManh`.
5. **Effects enter only via `src/cut/hieuUng/`**: declaration + `HIEU_UNG_CO_SAN` + a `fixtures/hieu_ung.json` case +
   i18n label. Slot: after LUT and adjustment layers, before transform/mask/text (`WS-FAST-CUT-XUAT.md` §1 rule 6),
   ordered by `bac` (100–199 light · 200–299 frame · 300–399 grain). Default = identity (no filter, no fingerprint
   fragment); the preview shader copies the filter's integer maths (`WS-FAST-CUT-XUAT.md` §4); random effects declare
   `khopXemThu: 'thongKe'`. Colour, skin, LUT, masks, transform, stabilise and audio stay out of this slot.
6. **Subtitle background box = channel 3** (`OutlineColour` with `BorderStyle 3`) — `WS-FAST-CUT-XUAT.md` §5.
7. **A motion preset writes keyframes into the existing curve** (overlay presets, Ken Burns, recap); no preset field.
   `OverlayItem.chuyenDong` only drives the picker (not fingerprinted). Hand keys win; a length change ⇒ ask «Áp lại»
   (Re-apply).
8. **Machine or bezier channel expressions build a tree** (`bieuThucDuongCongCay`): ffmpeg stops at 100 nesting levels
   (`libavutil/eval.c`), so a step chain dies near 92 segments. Hand keys without bezier keep the step chain
   (byte-identical argv) and that ceiling; the Loop preset clamps to 60 keys per channel (`WS-FAST-CUT-TIMELINE.md` §7).

### 3.5 · Where `HM-*` task codes live

`HM-FC/KT/AI/RT-nn` are task names used in code comments: `grep -n 'HM-FC-12' docs/WS-FAST-CUT*.md`. Missing parts:
`TRANG-THAI.md` §4.1; not measured on the installed build: `TRANG-THAI.md` §5.

---

## 4 · Clip fingerprint — REQUIRED READING

> The most expensive trap here; it has bitten twice. General rule: `BAY-FAST-CUT.md` §K15.

### 4.1 · What it is

`core/fingerprint.ts`: `segmentFingerprint(segment, mergeOrder, addIns, settings)` = one clip · `exportSignature` = the
batch (CONFIRM tick) · `pendingSegments` = RENDER pass 2, clips that drifted from their file. `markSegmentsCut` records
`cutFingerprints` in the store after cutting. Session-only: projects do not save it.

### 4.2 · What happens if one cell is forgotten — six steps

1. Boss renders a clip. 2. Fixes a name in 12 subtitles. 3. Presses RENDER. 4. `pendingSegments` sees no change. 5.
   `PipelineBar` says the old file matches. 6. The client gets the wrong name burned in — no error, just a broken
   result.

### 4.3 · Fingerprint cells — feature → cell table (count: `SO_O` in `app/scripts/cut/verify-con-dau.ts`)

⚠️ Cell number ≠ position: names follow the order cells were opened; new cells are inserted before `batchDigestOf`.

| Pos | Cell | Feature | Content |
|---|---|---|---|
| 1 · 2 | — | cut | `startTime.toFixed(3)` · `endTime.toFixed(3)` |
| 3 · 4 | — | source · mode | `rawFileName ?? tag` · `cutMode ?? ''` |
| 5 | 5 | mute | `isMuted ? 'm' : ''` |
| 6 | **20** | separated | `tiengTachSang ? 't' : ''` (separation does not set `isMuted`) |
| 7 | — | overlays | content + delivery window; masked `adjust` ⇒ `mask=<shape>@v<PHIEN_BAN_TRON_MAT_NA_LOP>`; tags only when on (`hoaTron=` `tieng=` `coChu=1` `hop=` `latCong=2`); `{"chong":…,"dieuChinh":…}` only when ≥ 2 layers overlap |
| 8 | — | music | `addIns.music` (separated strips, volume curve, `sach=v<n>`) |
| 9 · 10 | — | merge group | `mergeGroupId ?? ''` · `mergeOrder` (roster + transitions `id~kieu:giay`) |
| 11 | 11 | denoise | `<level>@v<PHIEN_BAN_CHUOI_KHU_ON>` |
| 12 | 10 | LUT | `<id>@<strength>` |
| 13 | 12 | stabilise | `chongRung ?? ''` |
| 14 | 13 | subtitles | `digestPhuDe(subtitles, settings.phuDeKieu)`: content + effective style; box `k3`; embedded script font `fn`; script bold `b2` |
| 15–17 | 15–17 | audio fade · volume · picture fade | 2 digits, empty at default; picture fade adds `@ra` when not 1× |
| 18 · 19 | 18 · 19 | colour · skin knobs | per `KHOA_CHINH_MAU`; `min` hashes as `min2`, above 50 as `min4` (`WS-FAST-CUT-XUAT.md` §4.2) |
| 20 | 21 | speed + hold | `digestTocDo` (curve by content) `~giu<head>/<tail>` |
| 21 | 22 | mask + transform | `digestMatNaClip` (shapes add `@che`; person/object empty until done) `~` `dauBienDoi` |
| 22 | 23 | effects | `conDauHieuUng` (identity or unknown ⇒ absent) |
| 23 | 24 | colour range | `daiMauHopLe(daiMau)`; HDR→BT.709 has no cell |
| 24 | 14 | batch settings | `batchDigestOf(settings)` — §4.5 |

No own cell: waveform · `xfade` (in the roster) · `.ass`/`.cube`/`.trf` paths (they contain the pid) · speed curve (cell
21). A changed formula renames the knob (`min2` → `min3`/`min4` above 50) instead of adding a version cell; other cases
stay byte-identical (`check:cut:condau` U1–U3; block T pins real fingerprints from build 2.6).

**Face-tracking cell `bm=<app>@<engine>`** — outside the 24, only for `banDoc: 'bamMat'`, after cell 14. `<app>` =
`q<PHIEN_BAN_QUY_DAO_APP>.<fnv1a(QUY_DAO_DOC)>`; `<engine>` = the 16-hex tracker identity stamped from the file actually
built (`stagePlanBanDoc`), empty when the clip (or any piece of a group) fell back to centre or pieces disagree. Clips
without the field use the session identity (`store/dinhDanhBamMat.ts`), which is sticky: engine off does not clear it,
or correctly tracked clips would go stale.

### 4.4 · Five rules for adding a cell

1. **Digest content, not ids** — edited text under the same id must change the digest.
2. **Include style or level.** A boolean cell catches the first toggle and misses every later tweak.
3. **Required parameter, no default** — a missed argument fails typecheck at the call (the `addIns` pattern).
4. **Append at the end; unused ⇒ empty string** (`?? ''`, not `String(...)`), so untouched clips keep the exact old
   fingerprint (blocks E–N) and an update never stales old projects.
5. **Declare every `VideoSegment` field in `SEGMENT_TRUONG_CON_DAU`** (`'o'` · `'qua-addin'` · `'qua-nhom'` ·
   `'dinh-danh'` · `'khong-doi-byte'`); missing ⇒ `tsc` fails. Block O tests it: `'o'` must change the fingerprint;
   `'dinh-danh'`/`'khong-doi-byte'` must not.

A render-chain change with the same parameters bumps the version inside the cell (`@v` of cell 11, `@che` of cell 22,
`@v` of the adjustment-layer mask), never a new cell. Two more doors: `addInsDigestOf` covers only the fields it lists;
`conGiDeNung` (`engine/ffmpegArgs.ts`) is a hand list of `ClipAddIns` fields — a missing line breaks merge-group joins
and lets a failed staging clean-up reset `addIns` to `null` (`check:cut:dieuchinh` guards it).

### 4.5 · Cell 14 — batch-wide settings pushed DOWN into every clip

Without it, changing the encoder then pressing RENDER would report "still matches". Cell 14 digests only settings that
**change output bytes**, declared in `RENDER_SETTINGS_DOI_BYTE: Record<keyof RenderSettings, boolean>` (missing ⇒ `tsc`
names it):

| `RenderSettings` field | Cell 14 | Why |
|---|---|---|
| `mode` · `container` · `encoder` · `quality` · `chuanAmLuong` · `mucAmLuong` · `khoHinhRa` · `fpsRa` · `bitrateRa` | ✅ | different bytes |
| `nenKhacTiLe` · `banDoc` · `giu10bit` | ✅ | optional; absent = old |
| `haStereo` | ✅ when on | `O14_CHI_KHI_BAT`: off keeps the exact 2.6 fingerprint |
| `phuDeKieu` | ❌ | cell 13 hashes the effective style per clip |
| `outputDir` · `concurrency` · `writeManifest` · `overwrite` · `indexPrefix` · `toDuyetAnhBia` | ❌ | clip bytes unchanged (a review sheet for old clips needs a full re-cut) |

**Channel contract:** 5.1 audio is kept. When a path must downmix, the RENDER dialog and `runBulkExport` block the batch
until Boss ticks «Hạ tiếng vòm về stereo» (Downmix surround sound to stereo) — never a silent downmix. Owner:
`WS-FAST-CUT-XUAT.md` §3.1.

Push down into each clip; never patch `exportSignature` alone. The CONFIRM tick does not drop on a settings change
(`confirmationInvalidation`, deliberate); changing that needs a test. A clip pinning its own `cutMode` is re-cut when
the batch `mode` changes — deliberate over-cut (block C-bis).

### 4.6 · The 29 fingerprint-reader files move together

`grep -rln "segmentFingerprint\|exportSignature\|pendingSegments" scripts src` (in `app/`) must equal `SO_FILE_DOC`
(block A): 21 `scripts/cut/verify-*` files + 8 in `src/cut/` (`BangTomTatDuAn` `BulkRenderModal` `PipelineBar`
`addInCoverage` `fingerprint` `phuDeService` `congCu` `useStore`). The counter scans text: a comment naming these
functions elsewhere moves it — rewrite the comment, never raise the number.

### 4.7 · Gate `check:cut:condau`

Blocks: **A** counts · **B** `RENDER_SETTINGS_DOI_BYTE` complete · **C** pair per setting, **C-bis** pinned `cutMode`,
**C-ter** wiring (live settings by position from `DAY_DAN`) · **D** control · **E–N** per-clip cells · **O**
`SEGMENT_TRUONG_CON_DAU` · **P** stacking · blend block · **R** text box · **Q** cell 23. The blend block also prints
«Q» — read by block title. The gate loads only `core/` and `engine/types.ts` (the store breaks outside a browser). A new
cell needs a green pair, a red pair (change one thing ⇒ `pendingSegments` non-empty) and an inverse check (change the
output folder ⇒ empty).

---

## 5 · Gates that guard it

Run from `app/`. `npm run check:cut` = `typecheck` + all leaf gates except "outside the chain" and `.app` ones;
`check:tatca` only on Boss's order. Each `verify-*.ts` header records the inverse check that proved it can go red.

- **Data:** `check:cut:ipc` · `check:drop` · `check:cut:thanative` · `check:cut:handoff` · `check:selectors` ·
  `check:cut:csv` · `check:cut:settings` · `check:cut:paths` (255 bytes APFS / 260 characters) · `check:cut:naptoast` ·
  `check:cut:sidebar` · `check:cut:fcstate` · `check:cut:congviec` · `check:cut:cabien` · `check:cut:phimtat` ·
  `check:cut:dan` · `check:cut:relink` · `check:cut:relink:ui` · `check:cut:luat`. Outside the chain: `check:dinhdang` ·
  `check:phien:atomic` · `check:phien:ben`.
- **Cutting, argv:** `check:cut:args` (element-wise vs `fixtures/argv_cases.json`) · `check:cut:args:sidecar` ·
  `check:cut:ghide` · `check:cut:guards` · `check:cut:merge` · `check:cut:multi` · `check:cut:render-that` ·
  `check:cut:scriptgop` · `check:cut:sofile` · `check:cut:xuatchuan` · `check:cut:khohinh` · `check:cut:encoder` ·
  `check:cut:chatluong` · `check:cut:hoprender` (blocks M/N: downmix blocking) · `check:cut:nenlai` · `check:cut:condau`
  · `check:cut:toduyet` · `check:cut:fontscript` · `check:cut:bancuu`.
- **Timeline, viewer:** `check:cut:player` · `check:cut:pick` · `check:cut:src2` · `check:cut:thumbnail` ·
  `check:cut:magnet` · `check:cut:stage` · `check:cut:vonglap` · `check:cut:vuakhung` · `check:cut:giongkhung` ·
  `check:cut:daorec` · `check:cut:thuoc` · `check:cut:theclip` · `check:cut:daykeo` · `check:cut:track` ·
  `check:cut:highlight` · `check:cut:hlui` · `check:cut:quetcanh` · `check:cut:quetcanh:ui` · `check:cut:quetcanh:loi` ·
  `check:cut:xemtruoc`.
- **Audio:** `WS-FAST-CUT-TIENG.md` §1.8.
- **Picture:** `check:cut:xemthu:khop` (`WS-FAST-CUT-XUAT.md` §4.5; missing tools ⇒ ⊘) · `check:cut:lut` ·
  `check:cut:presetmau` · `check:cut:capscale` · `check:cut:hieuung` · `check:cut:hdr` · `check:cut:scope` ·
  `check:cut:chongrung` · `check:cut:dieuchinh` · `check:cut:biendoi` · `check:cut:matna` · `check:cut:matnanguoi` ·
  `check:cut:matnavat` · `check:cut:broll` · `check:cut:brollxem` · `check:cut:zorder` · `check:cut:hoatron` ·
  `check:cut:duongcong` · `check:cut:cochu` · `check:cut:bezier` · `check:cut:chuyendong` · `check:cut:chuhop` ·
  `check:cut:chuyencanh` · `check:cut:tocdo` · `check:cut:tocdo:ramp` · `check:cut:giukhung`. Colour-clock blocks (red under
  `SKY_DONG_HO_LECH=1`): `tocdo` M · `tocdo:ramp` §K · `broll` E4 · `chuyencanh` G. Outside the chain: `check:lut:cuoi`.
- **Photo → video:** `check:cut:nenmo` · `check:cut:anhclip` · `check:cut:kenburns` · `check:cut:mau` ·
  `check:cut:recap` · `check:cut:reframe`. Outside the chain: `check:vlm:json`.
- **Subtitles, watermark:** `check:cut:phude:doc` · `check:cut:phude:nung` · `check:cut:phude:karaoke` ·
  `check:cut:phude:vad` · `check:cut:phude:huy` · `check:cut:kichban` · `check:whisper:bundle` · `check:cut:watermark` ·
  `check:cut:watermark:ui`.
- **On the `.app`** (`check:cut:*:app`, `check:cut:nut`): exempt from the parent gate; run by name per `PHAT-HANH.md`,
  screen unlocked.

---

## 6 · Debt — kept in `TRANG-THAI.md`, not here

Fast Cut debt: `TRANG-THAI.md` §3 and §4.1. **N72 (playback joins) is open.** Native (`.app`) acceptance of the batch
shipped as 1.1 was not run — Boss ordered it recorded as debt (`TRANG-THAI.md` §4.11).

---

## 7 · Traps — symptom → cause → avoidance

- **#B1** Gates fail with `TypeError: … reading 'DEV'` → the Cut store imported `cut/host.ts` (pulls in the Retouch
  store) → never import it from the Cut store.
- **#B2** Deleting a separated strip wipes its source's waveforms → `deleteMusicTrack` checks `sources`; `removeSource`
  calls `xoaSongCua`.
- **#B3** A bed from source B kills B's preview → ask `laUrlCuaNguon` before revoking a blob. A new data dimension means
  auditing every "the only one" reader.
- **#B4** Blade draws a cut it cannot make → trim handles yield while the blade is held; filter through
  `bladeCutRange()`. **#B5** Stuck guide → tool switch clears `snapGuideSec`.
- **#B6** Waveform covers part of a block (gap reads as silence) → `SONG_INSET_PX = 0`.
- **#B7** `app/src/store/useStore.ts` is Retouch; `app/src/cut/store/useStore.ts` is Fast Cut — write full paths.
- **#B9** mp4 hashes differ between identical runs (`creation_time`) → compare `ffmpeg -f framemd5`; inverse checks use
  `volume=0.5`; multi-piece AAC `concat -c copy` is unstable ⇒ measure piece 0.
- **#B10** `?? Infinity` on the last cue ⇒ `NaN:NaN` in `.ass` → the last cue takes the minimum-length floor. **#B11**
  Subtitle style has one source: `MAC_DINH_KIEU_PHU_DE` · `LE_NGANG_ASS` · `LE_DOC_ASS`.
- **#B12** The ffmpeg sidecar is GPL → separate process, never linked; offer source + recipe; check `LICENSES/` before
  the DMG. No `delogo` (`BAY-NATIVE.md` §L-9).
- **#B13** Check a model by exact file name, not "any `.bin`".
- **#B14** WebGL2 preview blank in the installed build (`asset://` ≠ `tauri://`) → main slots carry
  `crossOrigin="anonymous"`; the B-roll tag deliberately does not.
- **#B15** Clicking a clip moves REC to its start (`verify-dao-rec`). **#B16** No flash on overlay select
  (`data-flash`).
- **#B17** Timeline gestures follow omniclip (MIT) + designcombo (touch selects, one-transaction delete); compare with
  them before changing a gesture.
- **#B18** jsdom cannot hear bed faults (`BAY-NATIVE.md` §L-10) → `check:cut:bed:app`. A steady −0.25…−0.35 s lag
  is `<audio>` spin-up, below `AUDIO_RESYNC_SEC = 2`.
- **#B19** `songTuChoi`: `khong-tieng` · `qua-dai` · `qua-nang` (web only) · `chua-do` (≠ no audio).
- **#B20** Accept only real LUT ids (`laLutCoThat`). **#B21** `src/cut/**` never imports `lutFilePath`/`lutRoot`/
  `setLutRoot` → `cut::lut_root` + `cut::stage_lut_cube` (`lut_<n>.cube`; same rule: `DUONG_ASS_AN_TOAN`,
  `DUONG_CUBE_AN_TOAN`).
- **#B22** LUT strength < 100 % = `split` + `blend` (graded branch on top, `all_opacity` = strength); 100 % = one
  filter.
- **#B23** Colour sample tiles use ffmpeg (`buildXemThuMauArgs`, same `chuoiLut` as render), not `thumbnailService`; the
  caption under them is gate-guarded (EN + VI).
- **#B24** Widen `planAddIns` and `buildBedMixArgs`; never fork them. Denoise needs an audio stream (`[0:a]` on a silent
  file is fatal).
- **#B25** `naming` · `mediaExport` · `native` · `script` stay untranslated (gates compare their strings); new VI
  strings go to `app/src/lib/i18n.cut.ts`.
- **#B26** jsdom has no layout (`BAY-FAST-CUT.md` §I-bis item 16) → measure in Chrome or inject sizes.
- **#B27** Parallel `run-vite.mjs` gates ⇒ «504 Outdated Optimize Dep» (`BAY-NATIVE.md` §L-11). **#B28** A gate red
  while two sessions edit → rerun it alone.
- **#B29** `fixtures/argv_cases.json` says "GENERATED" but holds hand-added cases → never rerun the external generator;
  update cases with `ffmpegArgs.ts` in one commit.
- **#B30** Copy throughput and the "17 pieces" example are separate measurements (`WS-FAST-CUT-XUAT.md` §7.1).
- **#B31** `app/scripts/check-windows-nguon.mjs` keys `DA_XET` on file + rule + text fragment → edit the table with the
  code.
- **#B33** Subtitle-lane magnet uses `collectSnapEdges(o.key)`, not `(o.segmentId)`; snap in timeline time, subtract
  `dauClip`.
- **#B34** The subtitle lane draws what the file will contain, even when wrong. **#B35** Every playhead change goes
  through `setCurrentTime` (direct writes skip the clamp).
- **#B36** Subtitle panel: delete one line (an empty cue is still a cue) · a way back to no subtitles · «Thay tất cả»
  (Replace everywhere) above the table. **#B37** `coGiDeVe` covers subtitles, fades, masks and transition screens; the
  draw loop sleeps while paused — keep it.
- **#B39** A filter reads the clock of its filtergraph position (`fade=` after `[vspeed]` reads output time) → measure
  real frames (`check:cut:tocdo` block J); comparing argv strings is not measuring.

---

## 8 · Where to look next

`BAY-FAST-CUT.md` (§I-bis · §K15) · `BAY-NATIVE.md` (§L-5 · §L-9 · §L-10 · §L-11 · §N6) · `BAY-CHUNG.md` (§C-8 · §O) · `LUAT-GIAO-DIEN-WS.md` (§Q9–§Q11) · `LUAT-GIAO-DIEN.md` (§Q12) ·
`PHAT-HANH.md` · `BO-CAI-WINDOWS.md`. In code, comments are the source of truth: `core/fingerprint.ts` ·
`engine/ffmpegArgs.ts` · `engine/nhomGop.ts` · `core/nhacMoc.ts` · `app/src-tauri/binaries/README.md` · each
`verify-*.ts` header.
