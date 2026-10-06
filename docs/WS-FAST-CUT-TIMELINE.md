# WS-FAST-CUT-TIMELINE — Fast Cut timeline, clips and layers

> **Last updated:** 2026-09-27.
> Paths are relative to `app/src/cut/` (`engine/…` is `app/src/cut/engine/`, not the Python engine). Entry point, edit rules,
> fingerprint: `WS-FAST-CUT.md` · filter chain, render: `WS-FAST-CUT-XUAT.md` · audio, playback: `WS-FAST-CUT-TIENG.md` ·
> open debt: `TRANG-THAI.md` §4.1 · native acceptance (NOT run): `TRANG-THAI.md` §4.11.

<!-- muc-luc: generated from the ## / ### headings — rebuild with `node app/scripts/check-so.mjs --mucluc`, do not edit by hand -->
**Contents** — read the section you need, not the whole file. Line numbers: `grep -n '^## \|^### ' docs/WS-FAST-CUT-TIMELINE.md`

- 1 · IMPORT, PROJECTS, SHORTCUTS
  - 1.1 · CSV and multiple sources
  - 1.2 · Project format and settings
  - 1.3 · Relinking sources
  - 1.4 · Templates and AI text
  - 1.5 · Shortcuts, copy/paste
- 2 · TIMELINE AND CLIPS
  - 2.1 · Lanes and the one edit door
  - 2.2 · Magnet, blade, REC
  - 2.3 · Selection
  - 2.4 · Zoom, thumbnails, waveform
  - 2.5 · Ruler rows (Track)
  - 2.6 · Beats and cut suggestions
  - 2.7 · Drag performance
- 3 · SPEED AND FRAME HOLD
  - 3.1 · Retime source and data
  - 3.2 · Export clocks
  - 3.3 · Axis conversion
  - 3.4 · Audio strips with speed
  - 3.5 · Frame hold
  - 3.6 · Speed ramp
- 4 · TRANSITIONS
  - 4.1 · Export and clamping
  - 4.2 · Styles and join handles
- 5 · OVERLAYS
  - 5.1 · Stacking order
  - 5.2 · Overlay size generations
  - 5.3 · B-roll export
  - 5.4 · B-roll preview
  - 5.5 · Blend modes
  - 5.6 · Motion presets
  - 5.7 · Text boxes and fonts
  - 5.8 · Overlay masks
- 6 · ADJUSTMENT LAYERS AND MASKS
  - 6.1 · Adjustment layers
  - 6.2 · Preview colour
  - 6.3 · Clip mask shapes
  - 6.4 · Person mask
  - 6.5 · Tracked object mask
- 7 · CURVES AND SIZE
  - 7.1 · Keyframe rules
  - 7.2 · Expressions and bezier
  - 7.3 · ffmpeg time traps
  - 7.4 · Animated size
  - 7.5 · Main video transform
- 8 · IMAGES, KEN BURNS, RECAP
  - 8.1 · Image to clip
  - 8.2 · Face-tracking Ken Burns
  - 8.3 · Photo recap
<!-- /muc-luc -->

## 1 · IMPORT, PROJECTS, SHORTCUTS

### 1.1 · CSV and multiple sources

- Shoot-log CSV: data from row 3, columns A..F, RFC 4180. Merged rows import unticked (else footage is written twice).
  Timecodes past the master end are blocked at import and render (ffmpeg exits 0 with wrong content). More than one source ⇒
  LOG locked, `applyCsvImport` returns `false`.
- `sources[]`: uncapped in the app, `TRAN_NGUON_WEB = 6` on web; missing `segment.sourceId` = main source; removing a source
  still in use is refused. Switch the preview with `setPreviewSource`, never `setVideoSource` (it releases the URL and clears
  thumbnails). Batches anchor on `sources[0]`.
- Gates: `check:cut:csv` · `check:cut:guards` · `check:cut:multi` · `check:cut:src2` · `check:cut:handoff` · `check:cut:nguon:app`.

### 1.2 · Project format and settings

- `PROJECT_VERSION` = 4 (`services/projectSchema.ts`; format ladder via `khaiDinhDang` in `app/src/lib/dinhDangLuu.ts`;
  HM-KT-04 · HM-FC-38). Upgrade steps only add, each with a fixture. Newer-app files are refused (original copied aside).
  Unknown fields ride in `truongLaDuAn` and are written back. A new `OverlayItem` `type` REQUIRES a bump (`validateOverlay`
  throws, so older apps would reject the whole file); optional fields do not. Field rules: `WS-FAST-CUT.md` §3.
- **Damaged element ⇒ «Tạo bản cứu» (Create rescue copy).** A normal open stays all-or-nothing. The toast button writes a
  `.txt` report, then `<name>.ban-cuu-<YYYYMMDD-HHMMSS>.fastcut.json` next to the original, which is never written. Clips are
  never re-homed: if `sources[0]` is damaged, clips without `sourceId` are dropped and reported. Gate `check:cut:bancuu`; a
  real macOS write is UNVERIFIED (`TRANG-THAI.md` §4.11 item 4).
- Damaged session file ⇒ read `.prev` (`giuBanTruoc`). Opening a project REPLACES `cutSettings` (no inherited keys).
  `fastcut.settings.v1` never saves the copy/precise `mode` (33 s vs 56 min); `trackLinkage` defaults to `false`.
- Gates: `check:dinhdang` · `check:phien:atomic` · `check:cut:settings`.

### 1.3 · Relinking sources

«Tìm lại file bị thiếu» (HM-FC-04) fixes the document before `applyProjectDocument` (no undo). Match by name (NFC and NFD) →
size (required for the main source) → duration → still ambiguous ⇒ ask. Rust `app/src-tauri/src/noilai.rs` only returns
candidates. Gates: `check:cut:relink` · `check:cut:relink:ui`.

### 1.4 · Templates and AI text

- «Mẫu dựng» (HM-AI-25 · HM-FC-26): a template is a `.fastcut.json` with `ProjectSource.oTrong`; a slot is a SOURCE (filling
  it swaps the file plus one offset). «Tạo từ mẫu» opens a NEW project and never modifies the template. Missing, short or empty
  slots block with a reason, unless «Giữ khung cuối» holds the last frame (§3.5, cap `GIU_KHUNG_TOI_DA_SEC` 10 s). Text slots
  are §5.7 boxes; replacement text wider than the 90 % title-safe area gets one (`vuaChuDaThay`).
- Package: `<name>/<name>.mau-dung.json` (`fastcut-mau-dung-goi` v1) + `tai-nguyen/`, relative paths only; import never
  overwrites; images copy with `-pattern_type none` (`%` is safe). Native gate `check:cut:maugoi:app`.
- AI text (HM-AI-20): ✦ in «Ô chữ» suggests text for the first empty slot; JSON contract `app/src/lib/llm/hopDong.ts`. It lights
  only when `llm_san_sang` reports runner AND model (pinned bundled `llama-server`, `CO_DUONG_SINH = true`); otherwise it is
  dimmed with the reason (no fake buttons). Installed-app acceptance NOT run (`TRANG-THAI.md` §4.11 item 5). Shared AI:
  `WS-RETOUCH-AI.md` §9.
- Gates: `check:cut:mau` · `check:vlm:json`.

### 1.5 · Shortcuts, copy/paste

Bindings live in `shortcuts/shortcutBindings.ts` (Fast Cut only; the shared sheet `⇧/` reads them via
`app/src/lib/phimTat/dangKy.ts`). `=`/`-` zoom the ruler one `BUOC_ZOOM_NUT` step (with Shift they scale the whole app). `Cmd`
also accepts `Ctrl`; `⌘⇧B`/`⌘⇧S` are intentionally unbound. ⌘C/⌘V (HM-FC-34): in-app clipboard outside history; paste at the
playhead = one undo with ripple, never splitting a clip or entering a merge group. The shortcut editor rejects a combo at
assignment time (`phimCam` in `app/src/lib/phimTat/dangKy.ts`): the macOS-reserved ⌘Q ⌘W ⌘H ⌘M (`HE_GIU`), and any combo a
fixed row already holds (`hopCam`). It never saves a combo that then silently does nothing. Gates: `check:cut:phimtat`
(bindings ↔ `case` both ways) · `check:cut:dan`.

## 2 · TIMELINE AND CLIPS

### 2.1 · Lanes and the one edit door

> `startTime`/`endTime` = cut points in the SOURCE; `timelineStart` = position on the TIMELINE. Layout touches only
> `timelineStart` (one pair of numbers for both jobs once produced 31 files with the right names and wrong scenes).

- Lanes top to bottom: `overlay` → `clip` → `phude` (hidden while empty) → `audio` (music above detached audio); never a fifth
  lane. The ruler ends at `mocAddInXaNhat()` = end of every lane + 60 s.
- One door (HM-KT-13): every video-clip edit goes through `apLuat` (`core/luatCapNhat.ts`); source ↔ ruler conversion lives only
  in `core/segmentQueries.ts`; lengths come only from `exactTimelineDuration` (ruler) or `doDaiRaCuaManh` (engine).
  `check:cut:luat` keeps raw `endTime − startTime` at zero (exemptions may only shrink). Rules: `WS-FAST-CUT.md` §3.

### 2.2 · Magnet, blade, REC

- `SNAP_THRESHOLD_PX = 8` (pixels, not seconds), one edge set `collectSnapEdges` (with the playhead) for every drag. Magnet is
  ON by default; trims ripple (no roll). Beat snapping (HM-FC-05): every `collectSnapEdges(excludeId, pps)` caller MUST pass
  `pps`, or every beat snaps.
- **Magnet OFF and a speed change (constant or ramp) would overlap the next clip ⇒ REFUSED**: nothing moves, no undo step, no
  silent clamp. `setSegmentTocDo(id, tocDo, tag, ripple?)` returns the overlap seconds (0 = applied); the clip panel offers
  «Không đủ chỗ» (Not enough room) + Ripple, and `ripple = true` (`rippleSau`) shifts later clips by the added length, keeping
  gaps, one undo.
- Magnet ON: numeric in/out edits (`commitTimes`) take the trim-handle ripple path and shift ALL later clips (`moveSegments`).
- Split · Q/W · blade share ONE range, `vungCatDuoc`/`catDuocTai`: each half ≥ `MIN_SEGMENT_SEC` 0.2 s in BOTH ruler and source
  seconds.
- Blade: within 8 px of REC it cuts at REC; hover and click share `bladeCutSnap()`, and only cuttable points snap
  (`BAY-FAST-CUT.md` §I-bis item 18).
- Clicking a clip body selects it and moves REC to the exact second under the pointer (`handleCardClick` in
  `components/Timeline/SegmentCard.tsx`, same coordinate conversion as the blade), never to the clip edge or to 0. Modifier
  clicks and the tail click of a drag leave REC where it is; blade mode keeps its own click table.
- Gates: `check:cut:luat` · `check:cut:magnet` · `check:cut:giongkhung` · `check:cut:daorec` · `check:cut:tocdo:ramp`.

### 2.3 · Selection

Every door reads the SAME selection; a door acting on its own anchor clip is an architecture bug. Delete = `xoaVungChon()` (one
⌘Z); KEEP/DROP = `toggleSegmentRetain` (the clicked clip's ABSOLUTE value). «Gộp» (merge) on a non-contiguous selection
pulls the clips together and then merges them (`mergeSelectedSegments`, one undo step); it does not refuse. Gates:
`check:cut:fcstate` · `check:cut:theclip`.

### 2.4 · Zoom, thumbnails, waveform

- Thumbnails are never cropped or stretched; the seek floor is the real ffprobe `start_time` (phone edit lists make a seek to 0
  "succeed" without drawing). Waveforms are never fake (`WS-FAST-CUT-TIENG.md` §2). Known gaps: `TRANG-THAI.md` §4.1.
- Clip cards: keyframe times are OUTPUT seconds; badges only at ≥ `BAC_DU_PX` = 300; long names never cover the trim handle
  (`BAY-FAST-CUT.md` §I-bis item 17).
- Gates: `check:cut:thumbnail` · `check:cut:thumb:app` · `check:cut:song` · `check:cut:thuoc` · `check:tokens`.

### 2.5 · Ruler rows (`Track`)

`core/track.ts`: id · kind · name · locked · hidden · muted. Deliberately no content array (`state.segments` is also the list
of files to render) and no `z` field (§5.1).

- `trackId` only GROUPS; `sapLaiTheoTrack` keeps lower-row layers BEFORE higher-row layers in the array.
- Lock is enforced at the STORE DOOR (`updateOverlay`/`deleteOverlay`; audio: every strip writer — `WS-FAST-CUT-TIENG.md` §2.4),
  because nudge, drag and undo write the store directly. Locked rows cannot be deleted; a blocked gesture leaves no undo.
- `hidden`/`muted` must reach all THREE doors (export + fingerprint, preview, batch signature) before a switch gets a button.
- A file without `tracks` ⇒ three default rows, no version bump. Row menu `components/Timeline/BangHang.tsx`, placed by
  `datHopClip` (`BAY-FAST-CUT.md` §N-octies-5, §N-octies-7).
- Gates: `check:cut:track` · `check:cut:stage` · `check:cut:khoahang:app`.

### 2.6 · Beats and cut suggestions

- Music is decoded in the webview (`OfflineAudioContext`) and sent as raw mono f32le PCM to engine `POST /nhip` ⇒
  `{bpm, tinCay, nhip[], nhipManh[]}`. `n_fft/hop = 512/128` despite costing 2× of 1024/256: a 40 ms phase error is audible
  (baseline: 240 s mp3 ⇒ BPM 120.000, tinCay 0.976, error ≤ 8.1 ms; re-measure if changed).
- Confidence is shown with a manual BPM field; results are REAL clips, one undo; a reel IS a merge group. `diemDong = 0`
  means NOT SCANNED, not "static".
- «Gợi ý cắt» (HM-FC-21 · HM-AI-14; hidden with a CSV and on web): one `quet_ranh_canh` decode (`app/src-tauri/src/cut.rs`)
  returns scene boundaries and black segments; Rust only filters, `core/ranhCanh.ts` decides; results are cached per path, never
  in the project or fingerprint. `apGoiYCat` = ONE transaction; black pieces are unticked, not deleted; it never splits inside
  speech (reuses the transcription VAD, `BangPhuDe.vungLoi`).
- Writers of `BangPhuDe` must COPY the old track and edit it; rebuilding from named fields loses `vungLoi`.
- Gates: `check:cut:highlight` · `check:cut:hlnhac` · `check:cut:hlui` · `check:cut:nhip:app` · `check:cut:quetcanh` ·
  `check:cut:quetcanh:ui` · `check:cut:quetcanh:loi`.

### 2.7 · Drag performance

Every `<SegmentCard>` is mounted and zustand reruns each selector on every `set()`, so card selectors must NOT scan all
`segments` (`BAY-FAST-CUT.md` §I-bis item 3); shared tables are built once (`core/dayKhiKeo.ts`, `core/nhomGop.ts`). Bench
`npm run do:muot:cut` (jsdom, ratios only) and `do:muot:gop`. The drop position has two owners — open debt, `TRANG-THAI.md`
§4.1. Gates: `check:cut:daykeo` · `check:cut:congviec` · `check:selectors`.

## 3 · SPEED AND FRAME HOLD

### 3.1 · Retime source and data

- Licence (the header of `core/tocDo.ts` points here): port of the `retime` module of OpenCut Classic
  (`github.com/OpenCut-app/opencut-classic`, SHA `cf5e79e919144200294fb9fed22a222592a0aeea`, MIT © 2025-2026 OpenCut),
  `apps/web/src/retime/{rate,resolve,split,presets}.ts` + tests; `audio-stretch.ts` not taken. Local changes: range 0.25…4×,
  keep pitch ON by default.
- `sourceSecond = startTime + secondInClip × rate`; ruler length = `(end − start) / rate`; `startTime/endTime` never change.
- `VideoSegment.tocDo?: { rate, giuCaoDo }` (missing = 1×; deleted at 1×; copied to both halves on a cut). Fingerprint cell 21
  `digestTocDo` (`WS-FAST-CUT.md` §4.3). No reverse playback.
- Bench trap (`check:cut:tocdo:app`): the first-frame nudge is not playback; wait another 0.15 s of source.

### 3.2 · Export clocks

Speed ≠ 1 ⇒ precise; `-t` = source span / rate. Each filter reads the clock at its position (`WS-FAST-CUT-XUAT.md` §1):
`enable=` and `ass=` sit before the final `setpts=PTS/rate` and read SOURCE time (windows ×rate via `cuaSoGioNguon`); `fade=`
sits after it and reads OUTPUT time. Audio: chained `atempo` (0.25× = two 0.5 stages); pitch off =
`aresample=48000,asetrate=48000·rate,aresample=48000` (without the last step a 44.1 kHz source plays 2.18× instead of 2×).

### 3.3 · Axis conversion

Fades are OUTPUT seconds; subtitle cues are SOURCE seconds; everything placed on the ruler goes through `rate`; clip length =
`exactTimelineDuration`. Followers (grep the whole pattern when adding one): `core/addInCoverage.ts` · `resolveClipAddIns` ·
video fades in `engine/ffmpegArgs.ts` (cell 17 adds `@ra` when ≠ 1×) · `core/phuDeLane.ts` · `core/watermark.ts` ·
`engine/script.ts` · `projectSchema.ts` · trim in `SegmentCard.tsx`. Trap: argv compared with the same assumption stays green on
a wrong file — measure real ffmpeg output. Gates: `check:cut:tocdo` · `check:cut:magnet`.

### 3.4 · Audio strips with speed

Detaching audio from a clip ≠ 1× gives a strip with `MusicTrack.tocDo`. Only `sourceOffsetSec`/`sourceDurationSec` are FILE
seconds; ONE conversion in `core/nhacMoc.ts`: `file = sourceOffsetSec + ruler second × rate`. Fingerprint label `toc=2.000p`
only when ≠ 1×. Audio rules: `WS-FAST-CUT-TIENG.md` §1; seamless listening at ≠ 1× is an ear test (`BAY-NATIVE.md` §L-10).
Gates: `check:cut:tocdo` · `check:cut:keotieng` · `check:cut:bed:app`.

### 3.5 · Frame hold

«Giữ khung» (HM-FC-07): `VideoSegment.giuKhung {dau?, cuoi?}`, RULER seconds, 0…10 s; video chain `WS-FAST-CUT-XUAT.md` §1 rule
7; held audio is silent, pts re-stamped by sample count (`BAY-FAST-CUT.md` §C-71); fingerprint cell 21. Cuts inside a hold
are refused. The preview's frame-hold machine mirrors the tail machine: a new playback entry or exit must ask both. Gate
`check:cut:giukhung`.

### 3.6 · Speed ramp

HM-FC-08: six presets + «Tuỳ chỉnh» (custom graph `components/SuaDuongTocDo.tsx`). The formula was learned from Concat (AGPL —
studied, rewritten).

- `TocDoClip.duong`: points `(x = footage fraction 0…1, v = 0.25…4)`, max `DUONG_TOC_DO_TOI_DA_DIEM` (16), one normaliser
  `chuanTocDo`. A flat curve ⇒ constant speed, byte-identical argv. `rate` = area-weighted mean (`tbDuong`), so lengths use the
  same helpers as constant speed. A curve always keeps pitch. Fingerprint cell 21. Magnet-OFF overlap rule: §2.2.
- Export: video retimes right after `[vbase]` with an inverse `setpts` (`bieuThucGiayRaDuong`); audio is one continuous
  command-driven `atempo` (`chuoiAtempoDuong`) — `WS-FAST-CUT-XUAT.md` §1.
- **Preview above 2× plays a pre-rendered copy** (`services/banDungRamp.ts`): above 2× WKWebView presents almost no frames.
  The copy uses the export retime chain via `run_cut` (constant 1×, long edge ≤ 1 920 px, GOP ½ s) and plays as a virtual 1×
  source (id `bdr:`) with no `playbackRate`. States `dang` · `xong` · `hong`; not `xong` ⇒ fallback, never wait or fake. Key
  `khoaBanDung` (not position); caps ≤ 6 copies, clips ≤ 60 s. Not rendered: curves ≤ 2×, frame holds, HDR/10-bit, web. Export
  still reads the REAL source.
- **Fallback:** `playbackRate` in 1/6-octave steps (`tocDoPhatTai`) with the closed loop `tocDoPhatGiu` (±12 %); no source PCM;
  detaching ramp audio is refused. Above 2× rVFC goes silent, so after ≥ 100 ms the ruler publishes from `currentTime` every
  66 ms (`publishFromElement`).
- Measurements, residual audio drift (≤ 39 ms), missing features: `TRANG-THAI.md` §4.1. Native acceptance NOT run
  (`TRANG-THAI.md` §4.11 item 3).
- Gates: `check:cut:tocdo:ramp` (real ffmpeg: 0 frames off the trajectory, audio ≤ 42 ms, a mean-speed control file must fail) ·
  `check:cut:tocdo:ramp:app` (waits until the ruler passes the join; cap = remaining span ÷ 0.8×).

## 4 · TRANSITIONS

### 4.1 · Export and clamping

xfade/acrossfade exist only inside a merge group, chained left→right (total = Σ − Σd). `offset = lenA − d` with `lenA` the
OUTPUT piece, so `kepChuyenCanh` (`core/chuyenCanh.ts`) clamps `d` in OUTPUT seconds.

### 4.2 · Styles and join handles

- Eight named styles + 12 `xfade` styles + «Trái tim» · «Loé sáng» (HM-FC-13). `matXfade` is the ONLY writer of
  `xfade=transition=`. Custom styles use a ¼-size `geq` mask + `maskedmerge`, never `xfade` `custom:expr` (+14 s per join at
  1080p). Sample tile ≡ output at ≥ 48.9 dB.
- Joins ≥ 48 px get a handle: click = `fade` 0.5 s, drag = length, double-click = remove. The preview draws only dips to
  black/white; styles that need picture B show a hard cut marked «chưa vẽ được» (not previewable).
- Gate: `check:cut:chuyencanh`.

## 5 · OVERLAYS

### 5.1 · Stacking order

`state.overlays` is ordered bottom→top; ONE source, `core/thuTuLop.ts`, drives preview, argv and fingerprint (HM-FC-01 ·
HM-KT-02 · HM-KT-24). No `z` field; the `-i` order is fixed and only the `overlay` order changes. Adjustment layers are always
below every overlay. Rules: `WS-FAST-CUT.md` §3; `WS-FAST-CUT-XUAT.md` §1 rule 5. Gates: `check:cut:zorder` · `check:cut:condau`.

### 5.2 · Overlay size generations

The old 35 %-of-width cap cannot simply go: a saved `heightPercent` is not the visible size, so old layers would grow and a
re-render would differ from the delivered file (`BAY-FAST-CUT.md` §N-octies-1). `core/coKhungHinh.ts`:

| | no `luatCo` (gen 1) | `luatCo: 2` static | `luatCo: 2` animated |
|---|---|---|---|
| Width · height cap | 35 % · 100 % | none · 1 000 % | 400 % · 400 % (`pad` box) |
| Argv | byte-identical | `scale=-1:h` + `luatCo` key | 400 % box + `coDong` flag |

A layer upgrades at its first size edit (`lenDoi2`); static vs animated is decided for the WHOLE layer (`laCoDong`). Gates:
`check:cut:duongcong` · `check:cut:xemtruoc` · `check:cut:stage`.

### 5.3 · B-roll export

Chain: `trim` (FILE time) → `setpts=PTS-STARTPTS+X/TB` (onto the base clip clock) → `scale`/`format=rgba`/`rotate`/
`colorchannelmixer` → `overlay=…:enable=`. Without that `setpts` the B-roll silently disappears (exit 0).

- Own rate 0.25–4×, pre-multiplied by `rate/rateBroll`, so preview and file share `file second = sourceInSec + (ruler second −
  startTime) × rateBroll`.
- Inputs are counted in one place, `SO_INPUT_DA_DUNG`: source → images → captions → B-roll → mask plates → music. B-roll audio
  reuses `[N:a]` (`WS-FAST-CUT-TIENG.md` §5).
- `sourceDurationSec` follows the `MusicTrack` contract (> 0 measured · 0 no clamp · missing = unmeasured; HM-FC-31). Layers past
  the file end are flagged, never silently changed («Cắt về hết file» fixes them).
- Gates: `check:cut:broll` · `check:cut:sofile`.

### 5.4 · B-roll preview

`.mkv`/`.avi` fail in WKWebView (`error` code 4) while ffmpeg burns them fine: trust only `el.error`, never `canPlayType`.
`readyState 4` does not prove a frame (`BAY-NATIVE.md` §L-5); `brollSanSangVe` waits for a PRESENTED frame (a cold
`drawImage` blocks the main thread ~1 s).
Gates: `check:cut:brollxem` · `check:cut:fc2:app` (a covered window reads 0).

### 5.5 · Blend modes

Darken · Multiply · Lighten · Screen · Linear Dodge (Add) · Overlay · Soft Light (HM-FC-11; CSS names, missing = Normal). The
output uses `chuoiGhepHoaTron` (gbrp + W3C `lut2` + `alphamerge`), never ffmpeg `blend` (wrong chroma). The preview box
`data-tang-hoa-tron` must not get `z-index`/`transform`/`opacity`/`isolation`. Gate `check:cut:hoatron`.

### 5.6 · Motion presets

«Chuyển động» (HM-FC-10): In · Out · Loop. Applying WRITES KEYFRAMES into the existing curves; `core/chuyenDongMau.ts` is the
only preset writer; `OverlayItem.chuyenDong` is a record only (not fingerprinted); manual keyframes win; Loop max 60 keyframes per
channel. Gate `check:cut:chuyendong`.

### 5.7 · Text boxes and fonts

«Hộp chữ» (HM-FC-19 · HM-AI-19): auto-wrap and auto-shrink (never grow). Line breaks are decided ONCE on the 720 reference frame
(`boTriChuCua`); everything else only scales; subtitles share `ngatDong`. Fingerprint `hop=`.

The «script» family is the EMBEDDED Dancing Script (OFL, `app/public/fonts/DancingScript.ttf`; source pin and licence in
`DancingScript-NGUON.txt`/`DancingScript-OFL.txt`), covering all Vietnamese characters. The renderer waits for the font; the
add-in cell records `script@fn`. Bold and script subtitles: `WS-FAST-CUT-XUAT.md` §5.2. Font loading in the installed app:
native acceptance NOT run (`TRANG-THAI.md` §4.11 item 4). Gates: `check:cut:chuhop` · `check:cut:capscale` · `check:cut:fontscript`.

### 5.8 · Overlay masks

Masks on text, images, B-roll and adjustment layers share `core/matNaLop.ts` (signed distance + feather for Canvas and GEQ); no
freeform shape. Gate `check:cut:dieuchinh`.

## 6 · ADJUSTMENT LAYERS AND MASKS

### 6.1 · Adjustment layers

`OverlayItem type:'adjust'` — an overlay, not a new array, so it inherits order, trimming, fingerprint, undo and autosave.

- `opacity` = strength. ONE function, `lopDieuChinhDungDuoc`, decides what a layer tints for export, fingerprint and preview.
- Chain: after the clip's `lut3d`, before `ass=`/captions. Without skin, `enable=` sits on the colour/LUT filter itself, never on
  `blend` (a disabled multi-input filter passes its FIRST input ⇒ inverted). With skin, one final `blend` carries `enable=` with
  the original branch first (`chuoiLopCoDa`).
- Identity (`opacity = 0`, off, empty) ⇒ layer dropped ⇒ byte-identical argv. Fingerprint: a separate record in
  `addInsDigestOf`; `name` is the layer's only identity.
- `conGiDeNung` must read EVERY `ClipAddIns` field (`WS-FAST-CUT.md` §4.4, `BAY-FAST-CUT.md` §N-octies-4). Effects:
  `WS-FAST-CUT-XUAT.md` §4.
- Gates: `check:cut:dieuchinh` · `check:cut:sofile`.

### 6.2 · Preview colour

`lopXemThuTaiGiay` selects layers through exactly the four export doors. `LopXemThuMau.ve` (`components/xemThuMau.ts`) stays
in YCbCr until the screen pass (RGB mixing clamps 4.55/255 off vs 0.79 — `BAY-FAST-CUT.md` §N-octies-2). The WebGL context
belongs to the canvas, not the URL. Gates: `check:cut:stage` · `check:cut:xemthu:khop`.

### 6.3 · Clip mask shapes

Ellipse · rectangle · rounded rectangle · split · freeform Bezier (HM-FC-24); coordinates 0…1 in the MEDIA frame. Geometry lives
in `core/matNa.ts`; ONE chain (`engine/chuoiMatNa.ts`): a single-frame grey mask plate (255 = masked) overlaid in black,
`geq` + `gblur` for four shapes, a PNG from the preview's own `rasterCheTuDo` for freeform. Never `maskedmerge` here (chroma
fades 50 %). It sits after colour, before `ass=` (cuts picture, not text). A full non-inverted rectangle ⇒ no mask, `-c copy`
kept. Fingerprint cell 22 (`@che`). Preview ↔ file IoU ≥ 0.9967. Gates: `check:cut:matna` · `check:cut:matna:app`.

### 6.4 · Person mask

«Người (tự tách)» (HM-AI-27) records the intent `matNa.hinh = 'nguoi'`. `POST /mat-na-nguoi` runs on its own queue `MATNA_JOBS`;
`engine/retouch/mat_na_nguoi.py` writes PNGs (10/s, median of 3) under `<config>/mat-na-nguoi/<key>/`, never auto-deleted.
Preview and file read the SAME sequence via `chiSoMau`; unfinished ⇒ treated as absent. Cell 22 `nguoi:…`. Gate
`check:cut:matnanguoi` (+ pytest `test_mat_na_nguoi.py`).

### 6.5 · Tracked object mask

«Vật (bám theo)» (HM-AI-15 ≡ HM-FC-29): objects that are not people.

- Missing SAM 2.1 weights or an old engine (flag `matNaVat`) ⇒ dimmed glyph with the reason; nothing auto-downloads.
- Points: click = positive, ⌥-click = negative, ≤ 16, on the clip's 10/s grid (`giayLuoiVat`, half-up like the engine). Each
  point = one undo that also drops the old sequence.
- «Bám theo» ⇒ `POST /mat-na-vat` on `MATNA_JOBS`; `engine/retouch/mat_na_vat.py` tracks both ways with SAM 2.1. Candidates
  outside 0.5–1.6 × the sliding reference area (`TY_LE_CO`, `TY_LE_DT`) are rejected; IoU < `NGUONG_MAT` (0.25) ⇒ OBJECT LOST.
  `PHIEN_BAN_VAT` = 2 is in the cache key. One span ≤ 60 s. Cache LRU 1 GiB / 200 sequences, so project sequences are
  re-checked once per session.
- Same contract, preview and export as the person mask; a sequence travels with its prompt. Cell 22 `vat:…`. Limits:
  `TRANG-THAI.md` §4.1. Gate `check:cut:matnavat` (+ pytest `test_mat_na_vat.py`).

## 7 · CURVES AND SIZE

### 7.1 · Keyframe rules

Code never says «keyframe» (an encoder I-frame): keyframes are `DiemMoc`, curves `DuongCong` (`core/duongCong.ts`). Channels
`x` · `y` · `xoay` · `co` · `mo` · `amLuong` (music, `WS-FAST-CUT-TIENG.md` §5).

- **Once a channel has keyframes the curve is the only truth; the static field is DEAD.** Export asks `laPhang` (flat ⇒
  `-c copy`), the UI asks `coMoc` (the first keyframe creates TWO equal ones).
- Keyframe times count from the item start, not the ruler.
- Cutting a layer across clips (`chiaKhiCat`) closes each slice with interpolated keyframes; a boundary right after a hold keeps
  the value AFTER the jump (HM-FC-32).

### 7.2 · Expressions and bezier

| Class | Option | How it is built |
|---|---|---|
| A | `overlay=x/y` · `rotate=a` · `volume` | ONE stepped `if(lt(t,…),…)`; bezier or generated channels ⇒ tree `bieuThucDuongCongCay` |
| B | `colorchannelmixer=aa` | N filters with one `enable=` each, 1/15 s steps, max 60 slices |

- `aa=` silently reads an expression as 0 and the overlay vanishes.
- Stepped nesting dies at ~92 segments (ffmpeg's 100-level limit, «Missing ')'»).
- `between` includes both ends, so adjacent slices double alpha; use `gte(t,a)*lt(t,b)`.
- A bezier segment is DEFINED as 12 straight pieces through 13 points (HM-FC-09), so preview and ffmpeg match; `amLuong` takes
  no bezier.
- Gates: `check:cut:duongcong` (ffmpeg evaluates and compares with `giaTriTai`) · `check:cut:bezier`.

### 7.3 · ffmpeg time traps

1. Images have no clock: `-i logo.png` yields ONE frame, so `enable=` is evaluated once. Images and captions carry
   `loop=loop=-1:size=1:start=0,setpts=N/FRAME_RATE/TB,trim=duration=<clip length>`; without `trim` the graph never ends. A test
   on B-roll proves nothing for images.
2. `geq` uses `T`; `overlay`/`rotate`/`volume` use `t`.
3. `format=gray` stretches the range; measure on raw `yuv420p`.
4. Animated `rotate`: `ow='hypot(iw,ih)'`; background `c=black@0` even for static angles.

### 7.4 · Animated size

`overlay` freezes `w`/`h` at the first frame and crops larger frames (exit 0). Path `chuoiCoDong`: `format=rgba` → `scale`
`eval=frame` → `pad` to a FIXED box → `overlay`.

1. `scale` after `format=rgba`; use `w='min(MAXW,(caoBt)*iw/ih)'`, not `w=-2` (SAR drift) or `w=-1` (exceeds the cap).
2. A `pad` smaller than the content is a hard error, so the box comes from the highest keyframe (`dinhCuaKenh`).
3. The box must be EVEN (`BAY-FAST-CUT.md` §N-octies-3).

Unknown frame size ⇒ static size at the curve peak. Animated text (HM-FC-33) is drawn ONCE at peak size and scaled by
`co(t)/peak` (`chuoiCoChu`, `core/coChu.ts`); the preview uses the same factor. Gates: `check:cut:duongcong` · `check:cut:cochu`.

### 7.5 · Main video transform

`bienDoi` (X/Y, zoom, rotation, opacity + curves) uses OUTPUT seconds from the clip start; `core/bienDoiClip.ts` owns
normalisation and digest. Re-encode only when pixels change. `buildCutArgs` caps FFmpeg at four threads per job.

«Chuyển động mượt» (smooth motion, `engine/chuyenDongMuot.ts`) is on for Ken Burns presets and is switched on by the FIRST
manual X/Y/Zoom keyframe of a clip without such animation (`muotChoMocMoi`); rotation does not. Saved flags are kept;
fingerprint and argv follow the flag. Gates: `check:cut:biendoi` · `check:cut:kenburns`.

## 8 · IMAGES, KEN BURNS, RECAP

### 8.1 · Image to clip

«Biến ảnh thành clip» (HM-AI-05 · HM-FC-14 · HM-AI-29): engine `/anh-clip` (EXIF, ICC → sRGB, HEIC, RAW) + `buildAnhClipArgs`
⇒ an MP4 in `<config>/anh-clip/` that is a project SOURCE (never auto-deleted), explicit BT.709, pinned to `precise`. ONE
`chuoiNenMo` (`engine/nenMo.ts`) for every blurred background; `RenderSettings.nenKhacTiLe` missing = black bars (cell 14).
9:16: `WS-FAST-CUT-XUAT.md` §3. Gates: `check:cut:nenmo` · `check:cut:anhclip`.

### 8.2 · Face-tracking Ken Burns

HM-AI-07: applying WRITES KEYFRAMES into `bienDoi` (`core/kenBurns.ts`) around the face centre from engine `/mat-khung`.
`bienDoi.muot` ⇒ one `perspective` filter instead of an even-coordinate `overlay` (jitter 1.43 → 0.145 px). Rotated clips ⇒
disabled with a reason. Gate `check:cut:kenburns`.

### 8.3 · Photo recap

«Recap theo nhạc» (HM-AI-06, ≥ 2 images): cut points are ELEMENTS of the beat grid (`core/nhip.ts`), clip lengths are counted in
FRAMES. The result is real clips: one source, one merge group, one music strip, one undo. Gate `check:cut:recap`.
