# Status and Open Debt

> **Last updated:** 2026-10-06.
> The single ledger of open agent-actionable work: status (§1–§2), debt with `N-` IDs (§3), debt by area (§4), not
> measured (§5), deferred (§6), closed for good (§7). Only live lines. Read it before taking new work; delete a line in
> the commit that pays it.
> Not here: user-only actions → `USER-CAN-KIEM-TRA-BANG-TAY.md` · contracts and measurements → `WS-*.md` · engine rules →
> `BAY-VA-BAT-BIEN.md` (index of the four rule files) · UI rules → `LUAT-GIAO-DIEN.md` / `LUAT-GIAO-DIEN-WS.md` · release → `PHAT-HANH.md` · release identity → `BAN-GIAO.md`.

**Legend:** 🔴 debt · 📌 not measured · ⏸ deferred until called · 🔒 locked behind a gate · 🅥2 Version 2 · 🚫 closed.

---

<!-- muc-luc: generated from the ## / ### headings — rebuild with `node app/scripts/check-so.mjs --mucluc`, do not edit by hand -->
**Contents** — read the section you need, not the whole file. Line numbers: `grep -n '^## \|^### ' docs/TRANG-THAI.md`

- 0 · Rules of this file
- 1 · Status today *(2026-10-06)*
- 2 · Feature status
- 3 · 🔴 Open debt with N- IDs
- 4 · 🔴 Debt by area (no ID yet)
  - 4.1 · Fast Cut
  - 4.2 · Retouch
  - 4.3 · Download
  - 4.4 · MiniMax
  - 4.5 · Engine and tests
  - 4.6 · Gates and ledgers
  - 4.7 · Comments and docs still out of date
  - 4.8 · Infrastructure and shared code
  - 4.9 · Open-source learning batch — WIP, not started, Boss decisions
  - 4.10 · Batch acceptance in six batches (replaces the old manual lists)
  - 4.11 · Native acceptance pending — 1.1 batch
- 5 · 📌 Not measured
- 6 · ⏸🔒🅥2 Deferred — do not start, do not re-ask
- 7 · 🚫 Closed for good — do not reopen, do not re-ask
<!-- /muc-luc -->

---

## 0 · Rules of this file

1. **Work on call, not a queue.** Never start a ⏸ or 🔒 line on your own. When ordered work is done, report and stop.
2. **Done means delete**, never strike through; git keeps history. A half-paid line keeps only the unpaid half and cites
   the commit of the paid half.
3. **`N-` IDs are contracts.** A number is never reused. New debt goes into §4 (item · evidence · next step); assign the
   next `N-` number only when code or commits must cite it (highest used: `N79`).
4. **User-only work does not go here** (`USER-CAN-KIEM-TRA-BANG-TAY.md` §0). Checks an agent can run, including on the
   installed app, do (§4.10–§4.11). For a debt with a user half, record the agent half here with one `TAY-…` pointer.
5. **Grep the code before trusting a row.** The ledger has recorded done work as open, and stale numbers.
6. **Decided ≠ implemented ≠ verified.** Verified means evidence naming version and scope. Never phrase a decision as done.

---

## 1 · Status today *(2026-10-06)*

| Item | Today |
|---|---|
| **Installer** | `SKY Engine 1.1.dmg` · app version 1.1.0 · release epoch `KY_DANH_SO` = 4, seq 4010100 · build stamp `1581184 2026-09-27T03:32` · sha256 `6e20f1a6…` · 1 017 535 519 B (`BAN-GIAO.md` §2; numbering `PHAT-HANH.md` §5-bis). The Retouch processing recipe is a separate number (current: recipe 8). REVIEW build, not published (`TAY-B4`). |
| **Acceptance** | Native acceptance of the 1.1 batch was NOT run (Boss, 2026-09-27: record it as debt) — §4.11. Evidence always names its version; there is no blanket "acceptance passed" flag. Boss's listening/viewing: `TAY-D19`. |
| **Git** | `main` only; HEAD via `git log --oneline -1`. Three most recent sessions kept; no tags, stash or remote (⏸ §6). Unmerged WIP patches are no longer in the repository (§4.9). |
| **Full suite** | Last full-suite run (`check:tatca`, 2026-09-24): 310 gates · 39 318 tests, 1 failing (`check:retouch:dan-tuong-doi`, fixed in its generator, green alone). A dated receipt, not current acceptance. Full runs only on Boss's order; later batches ran the leaf gates they touched. |
| **Exempt gates** | Not run by `check:tatca`: `MIEN_TRU` in `app/scripts/cong-cha-mien-tru.mjs`; when to run them: `PHAT-HANH.md` §4–§4.1. `npm run check:so` does the counting. |
| **Engine tests** | Last full `run_all` (2026-09-24): 144/149 files green; the failures were since fixed or pass alone (`test_ram_xuat` contract: RSS ≤ 6 000 MB, footprint ≤ 2.5 GB). No full run since: the expected 147/149 is UNVERIFIED. |
| **Engine controls** | Every engine measurement needs its control: the cache-layer kill switches (`grep -rhoE 'RETOUCH_NO_[A-Z_]+' engine/retouch engine/server`, then `sort -u`). `RETOUCH_GPU=1` enables GPU target 1; `RETOUCH_XUAT_SONG_SONG=N` forces export slots (cap 3). |

---

## 2 · Feature status

| Feature | Today |
|---|---|
| **Retouch** | Nine tabs. New images use recipe 8; images on recipes 1–7 stay unchanged until the user clicks Upgrade (one Undo step). `WS-RETOUCH-ANH.md` §4 · N73, §4.2 |
| **Local brushes** | 9/9 groups + Protect brush. `cleanup` edits the stray-hair MASK and works only while «Xoá tóc con» > 0. `WS-RETOUCH-ANH.md` §7 |
| **Face reshape** | ±100, clamped in `reshape._KEP`; every clamp is reported and shown under its slider (`BAY-RETOUCH.md` §A-8). GPU target 1 off by default, preview only. Exceptions: `WS-RETOUCH.md` §4.2 |
| **Colour / LUT** | GPU target 2 behind the `gpu_mau_xem_truoc` knob, off by default. `WS-RETOUCH-ANH.md` §3.6 |
| **Export · Collage · Gallery · Album PDF** | Working. Failure simulation: §4.10 (iii); real print: `TAY-D13` |
| **AI tab** | sd.cpp + FLUX.2-klein locally, models outside the `.app`; two of four modes experimental (N30) |
| **Fast Cut** | Batch render, multi-track + B-roll, curves, masks, adjustment layers, speed, LUT, transitions; PCM audio at 1×; WAV lane export. `WS-FAST-CUT.md` · N72, N-l, §4.1 |
| **Download** | yt-dlp with 3-lane queue, audio-only, self-update, ↻ reload, speed card. `WS-DOWNLOAD.md` · §4.3 |
| **MiniMax** | T2V · F2V · Reference via `h3-metal`. Default upscale is ffmpeg Lanczos (not AI); optional Real-ESRGAN output is labelled «AI-enhanced». `WS-MINIMAX.md` · §4.4 |
| **Config Hub** | Four workspaces, one layout (`LUAT-GIAO-DIEN-WS.md` §Q10) |
| **Process lifecycle** | Engine exits when the parent closes stdin (`--parent-watch`); gated by `engine/tests/test_tu_tat_theo_cha.py` (`check:engine:nhanh`) and RK-04 of `check:rust:khuon` |
| **Crash telemetry** | 4 sources; asks before sending |
| **Windows · Camera** | ⏸ Windows (`BO-CAI-WINDOWS.md`) · 🔒 Camera (§6) |

---

## 3 · 🔴 Open debt with `N-` IDs

- **N30 · AI tab compositing** (Swap image · Replace painted area · Extend canvas) may shift colour/content or show seams.
  «Thay vùng tô» has an opt-in original-size path (default OFF; bit-identical outside the mask, `check:ai:ghep`); the
  other two modes lack it; peak RSS of a 45 MP composite in the real engine is unmeasured. Code: `AiPanel.tsx`,
  `lib/sdcpp/cuaSinhAnh.ts`, `engine/retouch/ai_ghep.py`. Next (decided 2026-09-26): keep the experimental label and the
  default; reproduce the seams on current code BEFORE fixing, then improve seam blending for the other modes. Never
  promise seamless extension; results stay separate images, saved only on user choice.
- **N72 · Fast Cut joins.** (1) Frame gap at joins: fixture median 100 → 51.5 ms (normal 66); X5 still 151 ms on
  installer 3.5. (2) Stuck parking and a frozen frame after the flip: fixed in the 1.1 batch (rules 8–9 of
  `WS-FAST-CUT-TIENG.md` §3.1; §C-76 and §C-77 of `BAY-FAST-CUT.md`); jsdom gates green (`check:cut:swap`
  §17–§18). (3) A reverse-seek music glitch from 2.2 was never reproduced. Next: (2) native acceptance NOT RUN (§4.11
  item 3). Pass: ramp 4b and X5 show no gap > 100 ms within 1.9 s after the join, settled error ≤ 1 frame, 0 cut frames
  presented, continuous PCM; the control `--doxacnhan=0 --caodobo=0` must reproduce the old bug. On failure read the
  `soLat` log; the mechanism was read from WebKit main, not the macOS 27 build. Fallback: `khoiDongBo = false` (3.4
  behaviour). (1) Retiming under 100 ms needs PCM outside 1× (design work). (3) "Not reproduced" means stop: no blind
  fixes.
- **N73 · Retouch latency from input to PRESENTED frame (native).** Bench `chay-do-hieusuat --retouch --matran` on Boss's
  recipe (8192×5464, packaged engine), split into queue · engine · transfer · present (`WS-RETOUCH-ANH.md` §3.2–§3.3).
  Installer 3.5: switch-to-B drag 68 ms, back to A 88, clipped exposure 109, lipstick p95 54–90, warm skin p95 78–89,
  COLD skin 247. The 1.1 batch cut cold skin to 78 ms in the engine; target ≤ 150 ms native, NOT measured (§4.11 item 2).
  Left: exposure first frame ~160 ms vs ~100 target (no safe cut yet); warm-up can collide with the first drag frame;
  `sangB` single-mode native run pending. Next: read `tuongTacLyDo` before touching temp-frame drops. Never claim
  Lightroom parity from engine milliseconds.
- **N39 · Timeline zoom is still an integer** (`zoom.ts` rounds with `Math.round`), so the smallest step is ×1.055
  (`LUAT-GIAO-DIEN-WS.md` §Q11). Next: a fractional zoom value, with the ruler and filmstrip keys re-measured.
- **N-l · The first run of a freshly built `.app` often fails with no code fault** (Gatekeeper scan, cold caches).
  Next: drivers open and close a new `.app` once before measuring, or record cold/warm. Never loosen thresholds.

---

## 4 · 🔴 Debt by area (no ID yet)

`HM-…` IDs belong to the open-source learning batch (glossary: `DOC-TRUOC.md` §6).

### 4.1 · Fast Cut

- **Two owners of a drop's landing spot**: preview `core/dayKhiKeo.ts` vs `packTimelineByArrayOrder` /
  `reorderedSegments` in `cut/store/useStore.ts`; only block B of `check:cut:daykeo` keeps them equal. Next: one pure
  function for both.
- **Merge-group table rebuilt in three places** (`Timeline/moiNoi.ts`, `Timeline.tsx`, `BangThuocTinhClip.tsx`) instead of
  `core/nhomGop.ts`. Next: route through `core/nhomGop.ts` (`mergeOrderOf` stays separate: it filters `isRetained`).
- **Multi-clip drop with the magnet OFF**: `endSegmentDrag` packs only with `mainTrackMagnet`, the preview ignores the
  flag. Not reproduced. Next: reproduce with numbers, then fix.
- **Add-in coverage has no early exit** (`core/addInCoverage.ts`): +1.45 ms per scrub tick with 100 overlays. Next: early
  exit or memoise by reference.
- **10-bit (HM-FC-16) gaps**: «Giữ màu 10-bit (HEVC Main10)» applies only to HEVC on `hevc_videotoolbox`
  (`muoiBitHieuLuc`); software/fallback encodes, the effects slot, the blurred background and film grain stay 8-bit.
  Next: effects slot on `gbrp10` with 10-bit `lut2`. Main10 in WKWebView unchecked (§4.10 (i)).
- **Four copies of "does the element have a frame yet"** (main slot, idle slot, `WatermarkStage`, B-roll). Next: one
  shared function.
- **Diary comments in seven smaller files under `app/src/cut/`** (`tukiem/doHieuSuat.tsx`, `components/xemThuMau.ts`,
  `services/thumbnailService.ts`, `services/phuDeService.ts`, `components/CSVImporterModal.tsx`, `engine/types.ts`,
  `engine/nhomGop.ts`). Next: edit by block, prove esbuild output byte-identical, run `check:anchor` / `check:lint`.
- **Watermark queue is a process-wide `OnceLock`** (`app/src-tauri/src/watermark.rs`), not managed state like
  `cut::Running`. Same behaviour. Next (low priority): `.manage(watermark::HangCho::default())`; fix both `lib.rs` call
  sites together.
- **Giant Cut files** (`VideoPlayer.tsx`, `cut/store/useStore.ts`, `Timeline.tsx`, `SegmentCard.tsx`,
  `BulkRenderModal.tsx`; 3 800–6 400 lines). Not started; at least 8 gates read two of them by path. Next: one lane per
  split; update path-reading gates in the same commit.
- **`pcmRequest` crashes on the web build for `File` sources** (`VideoPlayer.tsx` ~3358 reads `entry.ref.path`). Next:
  reproduce in a DOM test; fix where the path-less `SourceRef` is created (`cut/engine/web.ts`), not with `?.`.
- **Subtitle «Hộp nền» (background box) with an outline**: libass draws no text outline in `BorderStyle 3`; the preview
  does. Next: burn two layers (box, then text with `BorderStyle 1`); a real burn case in `check:cut:phude:nung` with a
  red control.
- **Video effects (HM-FC-12) gaps**: no grain size/colour, glow colour or "spare highlights" knobs; knobs are constant,
  not curves; glow preview (3–5 ms/frame on M5 Max) may drop frames on weaker GPUs. Next: measure drops first; new knobs
  go through `src/cut/hieuUng/` (`WS-FAST-CUT.md` §3.4 rule 5).
- **Freeform Bezier masks (HM-FC-24) gaps**: none for overlays or adjustment layers; `check:cut:matna:app` lacks a
  freeform case; preview CSS blur edges are ~11 % narrower than the output `gblur`. Next: text first, then image/B-roll,
  then adjustment layers; match σ or move all shapes to the freeform distance raster.
- **Web script export silently drops** freeform masks, B-roll audio and contact sheet/cover (`cut/engine/script.ts`).
  Next: state the limits in its dialog, or build the staging.
- **Overlay keyframes**: (a) `giaTriTai` at a mid keyframe after a hold returns the old step; (b) `chuoiCoDong` padding
  crops odd rows (≤ 3 px); (c) non-Bezier ladders break above 92 segments; (d) the image/text clock runs at 25 fps;
  (e) moving a layer with manual x/y keyframes writes static fields; (f) cleared channels still show their preset;
  (g) output positions truncate floats (`truc`, `ffmpegArgs.ts`), 2 px off. Next: one measured fix each; argv changes
  ((b)(c)(d)(g)) need a fingerprint cell and one stale pass.
- **Copy/paste (HM-FC-34) gaps**: no «Chép / Dán tại đầu phát» menu items, no multi-overlay selection
  (`selectedOverlayId` only), attachments not copied with a clip, no ⌘X or paste-over. Next: menu items call existing
  store actions; multi-select is separate store work.
- **Beat magnet (HM-FC-05) gaps**: no beat lines; `nhipManh` not saved in `MusicTrack`; guides only while moving.
  Next: optional `nhipManh` + `khoaBiet` fields; draw in `MusicClip`.
- **Text boxes and imported subtitles (HM-FC-19/20) gaps**: no "box text × animated size" gate case; P3 (align pasted
  lines to whisper words) not done; no `.srt` drag-and-drop; subtitle files drift on speed-changed clips; line breaks
  ignore Vietnamese compounds. Next: P3 by dynamic programming; a word segmenter.
- **Volume envelope (HM-FC-28) gaps**: two copies of the anchoring rule (`datMoc`, `themMocAmLuong`); no snapping, axis
  lock, arrow keys or multi-select. Next: merge the rule at the next `datMoc` edit; the three audio gates stay green.
- **Voice cleanup (HM-AI-08/HM-FC-17) gaps**: a render before the clean file exists exports the original, then goes
  stale; reopening rebuilds the file; the «Nhạc» panel shows no status. Next: a wait dialog at RENDER; keep clean files
  across sessions.
- **Freeze frame (HM-FC-07)**: the tile shows hatching, not the frame; card filmstrips ignore clip speed. Next: a still
  tile via `thumbnailService`.
- **B-roll audio (HM-FC-27) gaps**: the WAV lane export (`buildAudioTracksArgs`) omits it; no fade, envelope or waveform
  on B-roll cards. Next: a B-roll branch reading the «Tiếng của B-roll» knob.
- **Relink (HM-FC-04) gaps**: no mid-session relink; no manual pick for «Không thấy» / «Khác dung lượng» rows; source
  duration not saved; no scan progress. Next: mid-session relink through the store (one history entry).
- **Cut suggestions (HM-FC-21/HM-AI-14)**: speech regions exist only for transcribed files and vanish with the clip's
  subtitles; face scoring not started (`_get_detector(k, blendshapes=True)` unused). Next: engine route at 1 frame/2 s,
  score default 0; control: score off ⇒ byte-identical draft with the same seed.
- **Contact sheet (HM-FC-25) gaps**: not for already-cut clips; FAST COPY decodes fully; no tile timecode; `placeStem`
  ignores the `_contact` suffix under the Windows 260-character limit. Next: fix `placeStem`; probe the GOP
  (`keyframes_near`) before `-skip_frame nokey`.
- **Blurred background · photo clips · recap (HM-AI-05/06, HM-FC-14) gaps**: no merged-group preview; `<config>/anh-clip/`
  never cleaned; `ghimCatChinhXac` adds a «Set cut mode» step per clip; no photo transitions in recaps. Next: an
  rVFC-driven canvas preview with FPS measured (`WS-FAST-CUT-TIENG.md` §4); a Config Hub › storage cleanup entry.
- **Ken Burns (HM-AI-07) and vertical 9:16 (HM-AI-22) gaps**: no rotation/opacity on the smooth path; the vertical
  preview does not pan; text and logo placed in the source frame get cropped; face sampling (~5.5 s per minute) has no
  progress or cache. Next: lazy per-clip sampling and window drawing, FPS measured (`WS-FAST-CUT-TIENG.md` §4).
- **Slot templates (HM-AI-25/HM-FC-26) gaps**: «Lưu làm mẫu» stores absolute paths; orphaned
  `appData/mau-dung/tai-nguyen/<id>` folders are never cleaned; shrink-to-fit ignores X keyframes and rotation; copies
  cannot be cancelled. Next: clean orphans against the library first.
- **`%d` in image file names** breaks image overlays (`cut/engine/ffmpegArgs.ts` ~1534) and photo clips
  (`cut/engine/nenMo.ts` ~192) when numbered siblings exist. Next: `-pattern_type none`, argv fixture update, render
  fingerprint bump.
- **Duplicate frame at MiniMax continuation joins (HM-AI-01 step 5)**: 1/24 s hold, trimmed by hand. Next: a
  "continuation segment" field + fingerprint + `verify-con-dau.ts`.
- **Vertical tracking on engines without a detector ID (HM-AI-22)**: success and centre fallback look alike (mixed dev
  versions only). Next: treat a missing ID as fallback, or accept it.
- **A/V sync at joins (P01)**: drift no longer accumulates (±50 ms); the first play after entering Cut starts 60–360 ms
  late by design (`datDauRaPhat`); WKWebView PCM drift not measured with a microphone. Next: ears → `TAY-D19`; any idle
  warm-up must be measured never to block a scrub.
- **Preview (P02)**: filmstrip tile keys now change within a zoom octave (1.2–1.9× decodes in simulation), not re-measured
  in the app. Next: rerun `do:keogian` (① ≤ 100 ms), `check:cut:nut` and `do:mat` (③e: no dropped frame) on the dev app.
- **AAC padding at concat `-c copy` joins**: the edit list is dropped, pieces after xfade joins land 0–21 ms late;
  `check:cut:chuyencanh` block G pins ≤ 22.4 ms. Next: keep the edit list, then tighten block G. Never loosen it.
- **Slot flip timed by the rVFC callback, not `expectedDisplayTime`**: flips ~40 ms early; 2 s clips are often not parked
  (`chuaDo`). Installer magnitude unmeasured. Next: flip on `expectedDisplayTime`, then measure natively (§4.10).
- **Render-gate colour clock (HM-KT-12)**: only the «cửa sổ [1,3)» case catches a 1-source-frame offset at 2×. Next: a
  per-source-frame case at 2× if needed.
- **Speech-region transcription (HM-AI-26/HM-AI-03) — not measured**: an extra `whisper-cli` load and a full-tape decode
  per pass; 3 fixture lines it drops cannot be arbitrated. Next: before/after on a long music-heavy tape; ears for the 3
  lines (`TAY-D12`).
- **Speed ramp (HM-FC-08) gaps**: audio drift ≤ 39 ms (`atempo` limit); no audio separation or non-pitch-preserving
  ramps; card strips spread linearly; the old > 2× path (`phatMoiNoiCu`) falls back. The baked 1× retime above 2×
  (`services/banDungRamp.ts`, `WS-FAST-CUT-TIMELINE.md` §3.6) cut the longest gap to 34–42 ms on a lane build only.
  Next: one `check:cut:tocdo:ramp:app` run on the final installer (§4.10 (i)); joins after ramps are N72.
- **Object tracking «Vật» (HM-AI-15 ≡ HM-FC-29) gaps**: no re-acquire after full occlusion (SAM 2.1 image model); one
  prompt frame per clip; an export racing a re-asked evicted sequence fails in ffmpeg; segments > 60 s must be split.
  Next: several prompt frames; block export until re-asks finish. A video model needs Boss's download approval.
- **Local AI text (HM-AI-20)**: `llama-server` is pinned (`app/src-tauri/binaries/llama-server.lock.json`) and patched (no
  `config.ini`, fresh loopback key per run); `check:bundle` inspects it (`PHAT-HANH.md` §4; rebuild: `PHAT-HANH-SU-CO.md` §B). Next: ✦ on an installer
  with the model, NOT RUN (§4.11 item 5). Known limit: English words spelled like unaccented Vietnamese pass the checker.
- **`check:cut:guards` uses the build machine's ffmpeg** (`scripts/cut/verify-past-end.ts` runs the `ffmpeg` on `PATH`,
  not the sidecar the installer ships; `BAY-NATIVE.md` §N-ter-1). Next: a sidecar variant of the gate.
- **`CutSettingsSection.tsx` ~314 hard-codes `t('{n} models', { n: 1 })`**, against the Config Hub rule that counts come
  from what is shown (`LUAT-GIAO-DIEN-WS.md` §Q10). Next: count the rendered model cards.
- **Filmstrip tile width**: rotated phone video probes as landscape; tiles merge at extreme zoom. Next: size from the
  rotation flag; fix the merge only if a user sees it; never loosen check ④.
- **Script font · B-roll warning · project rescue (A24)**: built (`WS-FAST-CUT-XUAT.md` §5.2,
  `WS-FAST-CUT-TIMELINE.md` §1.2). UNVERIFIED: weight-700 pixels in WKWebView and a script-subtitle burn inside the
  `.app`; the rescue writing a real file on macOS. Next: `?kichban=nghiemthufx`, NOT RUN (§4.11 item 4).

### 4.2 · Retouch

- **Face Size on occluded areas**: a guard-free candidate moved a colour chart 10.27 px and was rejected. Next: handle hair
  near the face without dropping semantic protection (`WS-RETOUCH-ANH.md` §4.2, `WS-RETOUCH.md` §4.1).
- **Stray hair: bright strands on bokeh** still get 0 pixels; an algorithm limit. Next: protect hair/clothing edges.
- **TIFF export has no EXIF** (`pipeline._ghi_file_xuat` returns before `_exif_nguon`). Next: write EXIF into the IFD.
- **Design size estimate**: `PNG_MB_PER_MP = 2.6` (`app/src/lib/designRender.ts`) is 2.3–2.8× too high (measured
  0.92–1.13 MB/MP). Next: constants from measurements; keep the «≈» label.
- **Blemish detection differs between preview (1600) and full-size export.** Next: a later recipe (it changes
  old-recipe pixels); not in recipes 7/8.
- **Thumbnail disk cache (EN-05)** has no owner or cleanup rule. Next: define both.
- **Filmstrip drops at a 1280 viewport (B8)**: 13 frames. Next: real virtualisation.
- **Asymmetric ruler** is not split by per-side face angle (low priority).
- **Giant shared files** (`lib/i18n.ts`, `store/useStore.ts`, `components/panels/DesignPanel.tsx`). Next: split as in
  §4.1.
- **Highlights slider sign contradicts its docstring**: +40 pulls highlights DOWN; `color.highlights_shadows` says
  negative does. Next: compare with Lightroom, then fix the docstring or the sign (a sign change needs a recipe).
- **`vanep` has no inner cancel point** (49.5 s between checkpoints at 44.8 MP), against rule EN-06 (cancel within one
  step). Next: pass `tien_do` down to LaMa as the `heal` step does.
- **Nested `mergeParams` (HM-RT-11) untested** via `store.loadPreset` and `store.applySuggested`. Next: one behaviour test
  each with a red control.
- **`CHUA_KHAI` (HM-RT-25)** in `engine/tests/test_khai_loai.py` still lists `sharpen` / `noise`. Next: declare them and
  shrink the list (it may only shrink).
- **The GPU path lacks three steps** (HM-RT-06 Lab skin, HM-RT-07 local tone, HM-RT-08 local layers; CPU fallback).
  Next: MLX port once GPU colour is enabled for Boss.
- **The drag frame loses the LUT block** under B&W, the «cuoi» look, Film-like + Levels, Luminosity blend (≤ 9/255 off
  while dragging) and local-layer sliders. Next: fix each only when installer numbers show the need.
- **Local adjustment layers (HM-RT-08) phase 2**: in-layer brush, ΔE/H-C-L range masks, spot exclusion,
  contrast/highlights/shadows/clarity. Target: whitening a dress changes skin by median Δ < 1/255; chart IoU ≥ 0.95.
- **Additive paste (HM-RT-15) gaps**: the preset tab only assigns for a selection; no multi-image shortcuts (register
  them in `lib/phimTat/dangKy.ts`).
- **Durable export ledger (HM-KT-05/HM-RT-16) gaps**: gallery/album not covered; no warning for images edited after
  queueing; resume only via ⌘E. Next (idle machine):
  `engine/.venv/bin/python engine/bench/do_lo_chay_tiep.py --n 40 --k 20 --canh 0`.
- **WB eyedropper and TAT (HM-RT-01/09)**: `/wb/pick` omits `maxSize`; `CoDangCam.wbPick` is optional because of
  `check-co-bao-ve.ts`; the «CỌ TRÊN ẢNH GỐC» chip says "brush" for the eyedropper. Next: send `maxSize`; make the flag
  mandatory.
- **Sharpening · texture heal · wavelet NR (HM-RT-03/12/22)**: no sharpening in `GalleryDialog`; the export estimate omits
  it; `blemish.py` ignores texture mode; wavelet adds +0.68 GB peak RSS at 45 MP. Next: tile when the RAM ledger demands.
- **Scope · snapshot · EXIF rules · preset history (HM-RT-02/14/26, HM-KT-19)**: snapshots are not saved in
  `.retouchdesign`; EXIF rules are per machine; two Sony bodies of one generation are indistinguishable; deleted presets in
  `presets/.lich-su/` have no "recently deleted" UI. Next: when touching the area, via the existing restore route.
- **Design screen ↔ file gap on existing content** (half-pixel images, rotated shapes with effects, gradient text, rotated
  emoji). Any new layer effect closes it. Next: tied to the ⏸ shared renderer (§6); fix per family, do not start it.
- **Design layers and undo (LAYER-PRO, HM-KT-15) gaps**: no folder opacity/blend or Solo; Design shortcuts hard-coded
  in `DesignPanel`; raster-merge undo keeps its `objectURL` on purpose (Redo needs it). Next: raising `HISTORY_LIMIT`
  (80, §7) needs a RAM measurement.
- **Design masks, effects, transforms (HM-RT-29, BIEN-DOI) gaps**: none on paint layers or grid watermarks; masks cannot
  be unlinked and do not flip with the image; `mask.anh` is outside the history byte cap; perspective drag takes
  75–117 ms/frame on big retina layers. Next: force the cache for paint layers with effects; draft while dragging.
- **PSD import (HM-RT-36) and smoothing (HM-RT-30) gaps**: Photoshop layer effects are dropped although SKY renders
  them; text is rasterised; dropping a `.psd` skips import; no smoothing for heal brushes. Next: map layer effects first.
- **Design generated images via `/import`**: `RetouchEngine/imported/` is never cleaned; old `//Users/…` `srcPath` values
  are not normalised; Merge Down over-refuses stacked clipped layers. Next: clean unreferenced images (never what history
  holds); normalise on open.
- **Tone matching (HM-RT-18) and ICC soft-proof (HM-RT-35) limits**: histogram only (content-blind); curve mode switches
  to Film-like even at confidence ≈ 0; the album PDF embeds the profile but is not PDF/X. Installer UI NOT RUN (§4.10 T7,
  T9). Next: scale the curve-mode switch by confidence; real print: `TAY-D13`.
- **Session cache (A11) · RAM pressure (A12)**: built (`WS-RETOUCH-ANH.md` §2; idle eviction to 480 MB after 120 s, never
  the visible image). A12 verified by tests and simulated pressure. Next: A11 native phase `--ondinh`, NOT RUN (§4.11
  item 2). Never claim a 16 GB machine passes from this machine.
- **Extreme multi-scale smoothing leaves a forehead residue** on two sparse-fringe images. Next: only if a user sees it;
  exclude the fringe from the ruler first.
- **Recipe upgrade remainder**: (a) Lab skin-aware Vibrance stays OFF until recipe 9 and red/orange material
  (`TAY-C11`); (b) the `MakeupPanel` face chip is not remapped; (c) no batch upgrade button (`upgradePipeline(ids)`
  exists); (d) > 16 faces limited by `SO_MAT_DO_RONG`; (e) contract: `makeup.faces[].index` is the only saved detector
  index — any new one must join the remap; (f) R1/R2 NOT RUN (§4.11 item 1).
- **Recipe 8 unfixed items**: (a) nose/mouth reach only 0.62–1.00 of declared amplitude at the rim, ungated — needs a
  later recipe with an amplitude gate; (b) 26/53 studio images already fail `resolution_iou` under recipe 7 — A/B the
  main detector, never loosen the gate; (c) the guide overlay in `pipeline.py` draws recipe-7 eye handles.
- **Eyelid ring from MediaPipe landmarks is not precise enough**: contact-lens rims show a step on photos such as
  `BCPP_03062026_L3_8` (`reshape.py`, `EYEBALL_LID_FEATHER_IPD`). Next: a finer lid contour; any pixel change needs a
  later recipe.
- **`reshape._mls_gpu` has no `mx.clear_cache()` in `finally`** (`engine/retouch/reshape.py` ~650; `BAY-RETOUCH.md`
  §K13). Next: add it with a memory measurement.
- **Design: a failed Fabric.js load only logs `console.error`** (`components/design/napFabric.ts`), so the installed app
  shows an empty canvas with no message, and no gate covers it (`BAY-NATIVE.md` §L-11). Next: an on-screen error and
  a gate.
- **Clamp line (§A-8, A18) and «Xoá vật: gợi ý câu lệnh» never seen in a running app.** Next: `--dongkep` phase, NOT RUN
  (§4.11 item 2). Raising the «Giữ 99%» threshold (`docKep`) would contradict §A-8.

### 4.3 · Download

- **`missav.ws` fails with TLS errors or timeouts.** Next: find the yt-dlp/TLS cause before patching.
- **`InternetSpeedCard.tsx` ~220 uses `text-heading`**, a fourth use that `LUAT-GIAO-DIEN.md` §1 does not allow. Next:
  change the rule or the code (decide in the UI lane).

### 4.4 · MiniMax

- **Queue (HM-AI-16) gaps**: reorder by buttons only; queued prompts cannot be edited. Unscheduled.
- **`preview_denoise` defaults differ**: the C bridge (`app/native/h3-bridge/h3_adapter.c` ~146) sets 1 when the request
  omits the key; Rust defaults to `false` (`#[serde(default)]`, `app/src-tauri/src/minimax.rs`). A request path that omits
  the key adds ~25 % run time (`BAY-NATIVE.md` §N-ter-4). No gate. Next: one default, pinned by a bridge test.
- **Render-canvas validation is not wired**: `validateRequest` never calls `validateRenderCanvasRequest`, and
  `MiniMaxRequestDraft` lacks the two fields (`BAY-NATIVE.md` §N-quater-2). Next: wire both before enabling the control.
- **Temp client images survive exit** (`$TMPDIR/sky-h3-khungdau/`, `$TMPDIR/sky-h3-khungcuoi/`). Next: remove both in
  `RunEvent::Exit` (`lib.rs`).
- **The C bridge accepts wider limits than the engine (HM-KT-14)** for `steps`, `frames`, `denoiseReuse`, `ditLayers`,
  `coreReuse` — read from code, not reproduced. Next: reproduce via the queue; add the limits to
  `minimax/core/capabilities.ts` and the bridge.
- **MiniMax child processes bypass the shared supervisor** (`minimax/download.rs`, `minimax/phongto.rs`; synchronous
  cancel; no hang watchdog). Next: switch in the same change that makes the commands `async` (else RK-05b fails); keep the
  literal `lenh("/usr/bin/curl")` that `check:minimax:model-download` requires.
- **Real-ESRGAN upscale (HM-AI-30)**: model 4 866 417 B, BSD-3-Clause, installed only when size and sha256 match
  (`WS-MINIMAX.md` §3.6). Measured on ONE clip (537 s for ×2, peak 2.4 GB) — no quality verdict. Next: three-clip
  measurement blocked by `TAY-E5`; anamorphic sources unhandled; installer run §4.11 item 6.
- **Fake-bridge queue and recovery (stage 1 of `TAY-E5`)**: passes at cargo level (`WS-MINIMAX.md` §6.19–§6.20). Next:
  app driver `chay-do-mmgia.mjs`, NOT RUN (§4.11 item 6). Never claim seamless or overnight behaviour from a mock.

### 4.5 · Engine and tests

- **`test_baseline_sets` collects 0 pytest cases**; only a full `run_all` reaches it. Next: convert its 10 checks.
- **The per-channel export cancel contract has no test** (a cancel takes effect only at photo boundaries, so no photo
  is left with part of its channel files: `engine/retouch/pipeline.py` `_bao_khong_huy` / `_ghi_theo_kenh`,
  `WS-RETOUCH-ANH.md` §6.1). Next: a test that cancels mid-channel.
- **`engine/tests/test_lut_keo.py` skips when its LUT is missing** (`skipif` ~96/~109; the `.cube` files are outside Git), so
  a fresh checkout passes silently, against §F of `BAY-CHUNG.md`. Next: fail loudly, or track the LUT.
- **`_config_root()` (`engine/server/service.py`) has no test of its own logic**; tests only monkeypatch it
  (`BAY-NATIVE.md` §L-3). Next: one test per branch.
- **`engine/tests/g1g7_browser.js` ~24 hard-codes a source path under the repository's old folder name**, so the browser
  half of the G1–G7 harness cannot find its image. Next: derive the path from the repo root.
- **The eyelash matting model cannot be rebuilt from the repository**: `engine/bootstrap.py` (EYELASH) names
  `export_eyelash_onnx.py`, which is not in the repo. Next: add the export script or document the model as frozen.
- **Bench verdicts that overclaim** (`engine/bench/VERIFY-MODULES.md` §6): `do_protect.py` prints «ĐẠT» without checking
  hair leak; the `protect.weights()` docstring leads with the slow full-size example; `contour.evaluate` omits its 2.0 %
  mirror floor and 64 % ray coverage. Next: fix when the bench is next used.
- **Face Size recipe 5+ near-band cost is ungated** (`bg_near_peak_ipd`). Next: pin it in `test_face_size_local.py`.
- **Engine test files reached only by a full `run_all`** (83/149 at the 2026-09-24 count). Next: move fast files
  (< 30 s) into `check:engine:nhanh`; list the heavy ones.
- **Idle model release (HM-AI-13) gaps**: the «RAM engine» row shows no model bytes before the click; `modelBytes` is
  null off macOS. Next: read `footprintBytes`; re-measure on the final installer.
- **Blind bench `kiem_kenh` (HM-AI-17)** false-flags large regenerated regions. Next: a different estimator in
  `engine/bench/cham_mu.py` with a 2 px positive control.

### 4.6 · Gates and ledgers

- **Gates that read test media are red until it is restored.** At the 2026-10-06 close `Demo/`, `Asset Use For Testing/`
  and `engine/bench/corpus/images/` were deleted, with the four RAW samples of `engine/bench/raw/`
  (Boss emptied the review folder). Red until the media is back: every reader of
  `Demo/Ảnh Raw demo` (`git grep -l 'Ảnh Raw demo' -- engine app ':!*.md'`; e.g. `check:engine:nhanh`,
  `check:retouch:wbpick`, `check:retouch:cbdl`, `check:retouch:luat-exif`, `check:cheo-cay`, `check:retouch:kep`,
  `check:lamawait`, `check:mat`, `check:keomat`, `check:look:engine`, `check:retouch:xuat:net`); `check:rang`
  (`Asset Use For Testing/Test Image00008.jpg`) and `check:lut:cuoi`; the corpus gates `check:autocrop`, `check:phienban` (and `check:detect`,
  `check:ground`, `check:sam` when their weights are installed); the RAW gates `check:raw:giaima`,
  `check:retouch:raw:vaisang` until `engine/.venv/bin/python engine/bench/lay_raw_mau.py` runs. `check:cut:hoatron` and
  `check:cut:xemthu:khop` fall back to synthetic `testsrc2` media: green but weaker. Next: Boss supplies the media again at
  its original paths (`TAY-C11`) before these gates are trusted; never repoint code.
- **`scratchpad-wf/` outside product code is unguarded** (rule 7 of `check:anchor` covers product code only). The folder
  is no longer in the repository but stays git-ignored: tools still write their default output there and a
  `check-uxui.ts` label still names it (`git grep -n scratchpad-wf -- app/scripts engine`). Next: extend rule 7 to
  comments of those trees.
- **Rule-book items without a gate** (`BAY-CHUNG.md`, `BAY-RETOUCH.md`, `BAY-FAST-CUT.md`, `BAY-NATIVE.md`). The 2026-09-24 audit found 149 true items no gate or test asserts:
  §A-3 · A-11 · A-12 · Liquify note · "row number is an address" · §B sub-items · §C-1 · 6 · 9 · 11 · 26 · 28 · 30 · 31 ·
  33 · 39 · 41–44 · 48 · 51–53 · §D constants · §E-1…5 · 8…11 · 13 · 14 · 16…19 · 30 · §F method bullets · §G-4 ·
  §H · §I-4…6 · §I-bis 8 · 11 · 12 · 16 · §L-6 · L-11 · §J · §K2 · K6 · K7 · K9 · K13 · K14 · §M1 · M3 · §O 1–4 ·
  §N-bis/ter/quinque/sexies/septies/octies/nonies items. Reproduce: `git grep` each item's constant or pattern in
  `app/scripts`, `engine/tests` and `#[cfg(test)]` blocks. Next: gate only where a regression is plausible.
- **`check:chu` fails falsely in worktrees**: it counts the printed LUT folder path, so longer roots exceed the 590 cap.
  Next: count with a fixed string; control: two roots of different length give the same count.
- **§B "data path" items 2–4 lack app-side gates** (take only `id` from the 202 of `POST /jobs`; revoke a preview
  `objectURL` after assigning the new one; reference assets by engine id, never `blob:`). Next: one behaviour test each
  with a red control.
- **`check:anchor` cannot tell «§I-16» from §I-bis item 16.** Next: reject a letter-number anchor when a sub-section
  with that letter carries the same item number, with positive and negative controls.
- **No routine gate compares against the corpus baseline**: `check:reshape:hoiquy` runs `test_reshape_regression.py
  --fast`, which skips tier 3, so decisions such as the glasses rule (`BAY-RETOUCH.md` §G) are guarded only by a
  full tier-3 run. Next: decide whether a routine (or release) gate runs tier 3.
- **No `check:*` key runs `cargo test`**, and 9 tests in `cut.rs` return early when ffmpeg is missing. Next: a cargo gate
  that fails when its prerequisite is missing.
- **Ungated UI invariants with named fixes**: one runtime export per `.tsx` (`BAY-FAST-CUT.md` §I-bis item 2:
  `only-export-components` in `check:lint`), the Cut ↔ shared import boundary (§I-7), and `CO_CHU` / `index.css` /
  `ui/cn.ts` agreement (§I-8). Next: one gate each with a red control.
- **Only 13 of the 31 `MIEN_TRU` keys name a light gate** in `check:tatca` that guards the same contract
  (`PHAT-HANH.md` §4 calls the rest an open gap). Next: name or add the light gate for each.
- **`check:ghinguon` G-2 does not check `.gitignore` for `app/src-tauri/binaries/*.lock.json`**
  (`BAY-NATIVE.md` §N-quinque-5). Next: add the pattern.
- **The Retouch fingerprint tape `con-dau-truoc-a3.json` can no longer be regenerated** (its source commit is gone).
  It is frozen; changing it needs a new recording method.
- **`check:windows` accepts Python 3.11–3.13** while `engine/bootstrap.py` pins wheels that exist only for 3.12. Low
  priority (Windows is ⏸). Next: narrow the range to 3.12.
- **The RAM-ledger "match to 0 bytes" check lives only in `engine/bench/do_bytes_phien.py`** (`BAY-RETOUCH.md` §K6).
  Next: a test.
- **The MiniMax shim's "missing libx264" control is dead** (the sidecar has libx264). Next: a limited ffmpeg as control,
  or remove the shim branch.
- **Cut gates flaky under load** (`check:cut:tachtieng` §16, `check:cut:stage`, `check:cut:swap`, `check:cut:matna`).
  Next: one idle run; if still red, reproduce and fix the gate or code. Never loosen thresholds.
- **`verify-con-dau.ts` has two blocks labelled «Q»** (blend and cell 23). Next: rename the blend block and drop the
  "read by title" note in `WS-FAST-CUT.md` §4.7 in the same change.
- **"Preview ≡ output" (`check:cut:xemthu:khop`) gaps**: blend modes unreadable in WKWebView; clip geometric masks and
  masked layers with effects not covered; Phase 3 (`components/LopLutKeo.tsx`) pending. Files exported by ≤ 2.6 with
  grey masked colour layers cannot be found (`BAY-FAST-CUT.md` §C-73; `TAY-C13`). Next: Phase 3; RGBA16F LUTs.
- **The engine performance budget (`engine/bench/ngan_sach.py`) was based on a busy machine**, so it is biased high.
  Next, when idle: `engine/.venv/bin/python -u engine/bench/profile_drag.py --ngansach --de-xuat`; update `BANG` and
  `DIEU_KIEN_DO` together.
- **`.app` drivers**: all pick their binary via `chonBinary` and print receipts (exit 3 = CANNOT MEASURE, 4 = NOT AN
  INSTALLER); the `doinguon` / `veanh` pages exist only in vite dev; `thumb` fails for real. Next: move those pages into
  the build's `?kichban=`; do not rerun drivers that already passed.
- **`argv_cases.json` has hand-edited cases** (see its `$comment`) unknown to the generator and `args.py` in the App Cut
  Video Engine repo; regenerating loses them. Next: mirror each rule there first.

### 4.7 · Comments and docs still out of date

- **Diary comments** remain in `pipeline.py`, `reshape.py` and the open-source-batch gates (stamps like «(HM-…, 24/09)»,
  "spec" pointers to raw material, "yesterday/today"). Next: rewrite as product requirements; prove comment-only changes
  (esbuild/AST identical, `chung-minh-chu-thich`).
- **Stale references inside executable strings** (left untouched by the 2026-09-27 comment pass): runtime and test
  messages cite deleted spec sections (`minimax.rs` ~1328 «spec §19», `watermark/tests.rs` assert messages «spec §8.x/§9»,
  `sdcpp.rs` ~773 «§12.5»); UI help strings
  cite deleted spec labels (`engine/retouch/tuning.py` help «spec D.19/D.17», `makeup.py` ~234, `registry.py` ~5424);
  about 29 MiniMax check labels say «Plan 0N» / «Task N» / «spec §N»; some check labels and test messages carry
  unresolvable commit hashes; `engine/bench/cham_mu.py` prints the retired ID N14 and `test_cham_mu.py` asserts it;
  `app/scripts/download/check-speedtest.ts` ~200 matches the Vietnamese label «Giấy phép», so that provenance note keeps
  it. Next: change each with the test that reads it.
- **`app/src-tauri/binaries/LICENSES/THIRD_PARTY_NOTICES.md` is still Vietnamese** and records two GPL obligations as not
  done (offer the source, an in-app licence page). Next: translate with the licence review; the obligations apply once
  the app is distributed beyond Boss.
- **`app/src/cut/store/timeMap.ts` ~:163 points to the missing `scripts/cut/_repro-phat.ts`.** Next: point to the covering
  gate, or drop it.
- **Pointers to retired `TAY-` codes** (any code not defined in `USER-CAN-KIEM-TRA-BANG-TAY.md`; about 40 code files).
  Next: when touching a file, point to the current owner (`WS-*.md`, §4.10–§4.11, or a live `TAY-` code).

### 4.8 · Infrastructure and shared code

- **Per-run cancellation exists only for subtitles** (`huy_luot` in `cut::Running`). Other `run_cut` callers and the
  `download` / `watermark` / `sdcpp` / `phongto` / `giong_doc` ledgers clean up by job name; a Cancel before `chotHuy`
  has no run ID. Next: ledgers opt in by passing `luot`; assign the run ID before opening the listener.
- **Fast Cut render has no silent-hang watch (HM-KT-09)**. Next: hook `co_tieng` into `on_progress` of
  `cut::spawn_and_track`; measure the threshold on a 4K + LUT render first.
- **A reopened AI tab ignores a running sd-cli job** (Rust refuses as busy). Next: read `soSinhAnh` to lock the button.
- **Save-format framework (HM-KT-04/HM-FC-38)**: only Fast Cut and Retouch use `khaiDinhDang`; not yet
  `lib/designSession.ts`, `lib/album.ts`, `lib/gallery.ts`, `lib/buoiChup.ts`, `minimax/core/history.ts`,
  `lib/projectFile.ts`, `phimTat/dangKy.ts`, `shortcutBindings.ts`; unknown fields nested in known keys are dropped. Next:
  one file per change, with known-key lists per subtype (`khoaBiet` pattern).
- **About 135 old self-test profiles with unverified owners.** Next: `donHoSoCu` cleans them after 24 h idle; never delete
  by name prefix.
- **Seven cancel paths added after the §N6 sweep were never checked against it** (`BAY-NATIVE.md` §N6-quater):
  sd.cpp AI tab, `aiErase.huyXoa`, the Retouch model families' `*_huy` → `kho_model::huy_roi_luong` (no test),
  `songService.huyCho`, `tachTieng.huyTachTieng`, `nativeModel.huyViecPhuDe`, `api.cancelGround`. Next: run the sweep.
- **Several UI sites compute zoom themselves** instead of `popoverPlacement` (`ui/InfoDot`, `ColorPickerPopover`, cut
  `ContextMenu`, `Timeline/SegmentCard`, `ui/scrollReveal`, `lib/albumDrag`; `BAY-FAST-CUT.md` §N-octies-5). Next:
  route them through one helper, with a gate.
- **`BulkRenderModal.tsx` hand-writes its dialog grid** and breaks to three columns at 1100 px, not at the family's
  `@min-[820px]` (`LUAT-GIAO-DIEN.md` §Q12). Next: use `DialogColumn`.
- **Sidecar build scripts overwrite a binary in place**: `build-ffmpeg-sidecar-macos.sh` ~73 copies with `cp` (no
  `rm -f`, no `codesign`); `build-whisper-macos.sh` ~80 copies without `rm -f` (`BAY-NATIVE.md` §N-ter-5). Next:
  `rm -f` then copy, and re-sign.
- **A yard build cannot see a dirty tree**: `build.rs` appends `+` from `git status` run in the build folder, and
  `/tmp/sky-build` has no `.git`, so the stamp always reads clean unless `SKY_GIT_HASH` carries the `+`
  (`PHAT-HANH.md` §3 now sets it by hand). Next: pass the repo's dirty flag explicitly, or refuse a dirty tree.
- **`app/scripts/sinh-updates-json.mjs` ends by telling the user to paste the `.dmg` share link into `url`**, while the
  committed feed and `PHAT-HANH.md` §6.3 keep the Drive folder link. Next: change the message with its gate.
- **Cut's `ContextMenu` is imported by Retouch/Design** (`components/MenuDaiPhim.tsx`, `components/panels/DesignLayers.tsx`).
  Next: move it to `components/ui/`.

### 4.9 · Open-source learning batch — WIP, not started, Boss decisions

Boss opened the whole proposal set on 2026-09-24; items with commits live in §4.1–§4.8. Every item keeps default output
unchanged (IDENTITY gate) and follows decisions 1 and 5 below.

**WIP not on `main`**: four patches (`hm-hatang` · `hm-ai` · `claude-adoring-mestorf-db1842` ·
`claude-competent-herschel-e32ab6`) were dropped at the 2026-10-06 close (Boss emptied the review
folder). They held HM-KT-10 (not enabled) and three stale desktop-session branches; that work is gone.

**Not started.** This table is self-contained: the disposable raw specs in `docs/nguon-ngoai/` will be deleted. External repos
are sibling folders of this repository (`../Concat/`, `../RawTherapee/`, `../Compositor/`, `../OpenCut/`); OpenCut's
useful code exists only in its git tag `pre-rewrite`. Licences (read from each `LICENSE`): Concat AGPL-3.0-or-later,
RawTherapee GPL-3.0 (its EPD block is non-commercial), Compositor MIT (no file headers: copy the MIT block), OpenCut MIT.
Copy or rewrite per `BAY-CHUNG.md` §Q-1; model licences come from the model card (RVM weights GPL-3.0).

| Item | Condition (decision) | Route and stop gate | Sources to study |
|---|---|---|---|
| HM-FC-22 LED/PWM flicker removal | per clip, off by default (§Q-22) | measure ffmpeg `deflicker` (mode `pm`, size 5–10) on three real LED clips first; port the FFT method only if it clearly loses; needs clips (`TAY-C11`) | `Concat/test/deflicker/fft_pwm.py` (holds every frame in RAM — do not copy that) |
| HM-FC-37 RVM person matting | model store only (§Q-5, §Q-23) | only if the selfie-model mask (HM-AI-27) fails its measurement; weights never in the `.app` | `Concat/src/crates/concat-vision/src/segment.rs`; `Concat/models/manifest.toml` |
| HM-FC-30 pure frame plan | — | only for a concrete recurring bug; argv byte-identical on fixtures, hot path measured before/after | `Concat/src/crates/concat-render/src/plan.rs`; `OpenCut` tag `pre-rewrite`: `apps/web/src/timeline/update-pipeline.ts` |
| HM-KT-27 Concat look packs | §Q-1, §Q-16, §Q-17 (AGPL: rewrite, credit in the docstring) | rewrite, never copy chains or shaders; bake LUT looks with `app/scripts/gen_look_cuoi.py` | `Concat/src/crates/concat-effects/packages/`, `Concat/EFFECTS.md` |
| HM-RT-19 + HM-RT-24 hue-preserving clip, gamut compression, image-anchored grain | one recipe raise (§Q-4) | not in recipes 7/8; needs a later recipe; never merge speculative gamut/grain work into another recipe | `RawTherapee/rtengine/improcfun.cc`, `iplab2rgb.cc` (ACES RGC); `Compositor/Compositor/Rendering/AdjustPixels.c` |
| HM-RT-23 colour-fringe removal | open (§Q-3) | a new pipeline step declared everywhere `check:retouch:khai-buoc` checks; radius scales with the long edge; protect skin and lips | `RawTherapee/rtengine/PF_correct_RT.cc`; defaults in `procparams.cc` |
| HM-RT-34 RAW "like the camera JPEG" | 16-bit path only for real RAW (§Q-26) | the embedded JPEG is only a measurement target fed to `khop_tong.khop_file` (HM-RT-18); output is editable curve points; needs a UI button, a target decision and ~20 `.CR3` files (`TAY-C11`) | `RawTherapee/rtengine/histmatching.cc` |
| HM-AI-12 + HM-KT-16 Apple Vision subject mask | Swift sidecar from our own code (§Q-5) | survey only, never replaces SAM or BiRefNet; measure IoU against BiRefNet and the selfie model (subject) and SAM (clicked object) first; hand-masked photos: `TAY-C11` | `Compositor/Compositor/Document/ObjectSelection.swift` |
| HM-KT-10 app-wide RAM-budget job queue | priority as §Q-32 (32d) | WIP, NOT enabled (no benefit on a 128 GB machine, ~40 % slower); reopen only with numbers from a ≤ 32 GB machine | `Concat` `concat-media/src/prefetch.rs` (ideas only) |

- **HM-RT-28, second half · headroom above 1.0 for Exposure and Highlights** — not opened (`engine/retouch/giai_ma_sau.py`
  says «CHƯA mở»): it would change invariant §A-6 of `BAY-RETOUCH.md` (float32 0..1) — needs a Boss decision and a
  later recipe.

**Boss decisions 1–32** («quyết định N») and the lane rules F.n that code cites: `BAY-CHUNG.md` §Q (the only copy;
numbers are fixed).

### 4.10 · Batch acceptance in six batches (replaces the old manual lists)

Decided 2026-09-26: installer checks an agent can run are agent work. Old P/Q/R/K/M/H/T/MM codes come from the retired
manual lists; drivers still cite some of them.

- One pass per batch on the final installer touching that area. Old receipts count only for the same version and path.
  Sub-cases not listed as evidence are NOT verified.
- A locked screen or inactive window gives exit 3 = CANNOT MEASURE, never a pass. Run serially with performance runs.
- Destructive cases only on throwaway profiles, jobs and folders; never touch Boss's albums, weights, running app or
  drives; never click system dialogs.
- MiniMax: NO real generation; generation-dependent cases stay UNVERIFIED (`TAY-E5`).
- Results go into the installer's row in `BAN-GIAO.md` §2 as self-test, never as a Boss receipt.

**(i) Timeline · overlays · subtitles · export** (old P1–P6, P11–P15, Q1–Q4, R8, R13–R18, R21, M1, M2, M9, H1–H12, H33–H39,
T2–T6, K3–K4, stabiliser A/B). Evidence: T2 and T5 green on 2.8 (unchanged paths only). Open: T4 ramp on the final
installer; R17–R18, R21, T3; T6 preview ≡ file; H35 HDR, H37 «Người»; WAV timing by machine; a subtitle glyph fixture;
stabiliser A/B; every 1.1-batch item of §4.11.

**(ii) Retouch edit · undo · switch · export** (old Q6, R7, R19, K5–K8, K12, M3, M10, H13–H22, H40–H44, T7, T8, D9, D17
`do:chammu`). Evidence: reviewed older image sheets only (not current renders, not a blind test): they reject "higher
slider = better" for «Đa tầng» at extreme strength and show stray-hair misses and N30 seams; no Boss blind-scoring sheet.
Open: R19 on the final installer
(N73); PF-05 "no flicker while dragging"; H14, H16, H22 quality evidence (H16, H19 need `TAY-C11`); T7 undo/redo; K12
model lifecycle without deleting real weights; the 1.1-batch Retouch items of §4.11. Never score blind tests on Boss's
behalf.

**(iii) Design · album · project I/O** (old K10–K11, H23–H27, T1, T9). Evidence: T1 `check:design:gopben:app` green on 2.8.
Open: K10–K11 failure simulation in an isolated folder; T9 `/ICCBased` + `/OutputIntents` on the installer; native
Open/Import on a throwaway profile.

**(iv) Download · reload · speed test** (old P7, P8, Q5, Q7). Evidence: none for later builds. Open: Stop < 300 ms with no
background download after leaving; ↻ keeps the old file; layout at 1024×700.

**(v) MiniMax form · queue · upscale** (old P9, MM1–MM5, 27.x, H28–H29, T10). Evidence: installer 3.3.0 passed
`check:minimax:bocuc:app` (layout, modes, real 2× FFmpeg upscale). Open: P9 reference retention; MM5 4× cap; 27.2 RAM;
27.14; MM1 logo; T10 label on the installer; the F2V + Draft limit line. Generation-dependent (MM4, 27.6, 27.7, 27.11, Ref, H28, H29): UNVERIFIED —
`TAY-E5`.

**(vi) Installer · shell** (old D1, R20, K1, K9, M5, M6, M8, M11, P10, H30–H32, `TAY-B3`). Evidence: DMG 3.3 signatures,
CDHash and contents checked; Finder layout and drag-to-Applications NOT accepted. Open: About matches `updates.json`;
Send log `.zip` contains `engine.log`; narrow-window dialogs (K1–K9); M5–M6, H30–H31 on throwaway profiles; M8 silent
until release (`TAY-B4`); M11 one occlusion test (§5); P10 chip survives workspace switches.

### 4.11 · Native acceptance pending — 1.1 batch

**NOT RUN.** Boss, 2026-09-27: do not run it; record it as debt. The flag `/private/tmp/sky-cho-ranh-boss-cam` blocks
every native run until Boss removes it (`USER-CAN-KIEM-TRA-BANG-TAY.md` §E). All items below are on `main` with green
jsdom/engine/cargo gates and have never run on a signed `.app`. Several drivers and fixtures read the parked test media:
restore it first (§4.6). When allowed: in `app/`, `export SKY_APP_PATH="<.app>"`, screen unlocked, machine idle, one
run at a time (`BAY-CHUNG.md` §O). First runs may fail spuriously (N-l). No page here generates MiniMax video.

1. **Retouch R1/R2 — recipe upgrade.** NOT RUN. Manual: fixtures from
   `engine/.venv/bin/python app/scripts/tukiem/dung-fixture-r1r2.py` (6-face composite, face-3 makeup,
   `engine/bench/raw/canon_m50.CR3`, all recipe 6; needs the corpus images restored and the RAW samples fetched with
   `engine/.venv/bin/python engine/bench/lay_raw_mau.py`). Pass: Upgrade puts makeup on the right people in ONE history
   step (⌘Z / ⌘⇧Z work); the face-3 image shows «Chưa nâng cấp: … không nằm trong 4 khuôn mặt …» with no history step;
   the CR3 redraws Before then After without a black frame, `/cache` ≤ 2 sharp sessions; a RAW upgraded before its
   thumbnail ends with the new thumbnail.
2. **Retouch R3/R4 — cold skin, `sangB`, A18, A11.** NOT RUN.
   `node scripts/tukiem/chay-do-hieusuat.mjs --retouch --matran --phien=<copy of Boss's session> --phienban=7 --ondinh
   --dongkep --ra=<dir>`, then `--phienban=6`, then a "before" build (the 3.5 DMG was deleted on
   2026-10-06; the current recipe is now 8: confirm the `--phienban` values before
   running). Pass: cold skin ≤ 150 ms · other budgets unchanged · committed frames byte-identical · `sangB` single mode
   · `A18.dung` and `A11.dung` true.
3. **Fast Cut F1 — parking and flip (N72).** NOT RUN. `node scripts/tukiem/chay-do-tocdo-ramp.mjs --ra <dir>`, again with
   `--nguon=<real 4K video>`, and `node scripts/tukiem/chay-do-hieusuat.mjs --cut --moinoi --ra=<…> --nhan=<…>`; repeat
   each with `--doxacnhan=0 --caodobo=0` as positive control. Criteria: N72. The two ⊘ checks of `check:cut:bed:app`
   remain UNJUDGED.
4. **Fast Cut F2/F3 — RENDER dialog, rescue, font.** NOT RUN. `node scripts/tukiem/chay-do-nghiemthu-fx.mjs`: Ripple +
   Undo; «Tạo bản cứu» writes one rescue and one report, original sha256 and mtime unchanged; «Sửa» B-roll + Undo; the
   surround-audio note cleared by «Hạ tiếng vòm về stereo»; weight 700 matches the static Bold in WKWebView and the libass
   burn (control must differ).
5. **AI text ✦.** NOT RUN. `node scripts/tukiem/chay-do-chuai.mjs --giu`: button lit, suggestion fills, Cancel during
   load returns to idle, no `llama-server` left; plus `node scripts/check-bundle.mjs` on the same app.
6. **MiniMax without generation.** NOT RUN. `node scripts/tukiem/chay-do-mmgia.mjs --giu` → `--doi-chung` (app must refuse
   a deleted fake bridge, never fall back to the real one) → `node scripts/tukiem/chay-do-mmbocuc.mjs`. Covers M1a–M1e
   (draft across modes, isolated inputs, Library modal keys, disabled-button reasons, queue with a killed fake bridge) and
   M2 (rotated source, 4K limits, AI cancel leaves nothing, «AI-generated» kept). Never run in the app before.
7. **Batch acceptance (§4.10).** NOT RUN. `node scripts/tukiem/chay-do-nghiemthu.mjs
   --chi=vochung,album,dlhuy,mocoi,retouch --giu` + `chay-do-dltailai.mjs` · `chay-do-speedtest.mjs` ·
   `chay-do-wmnen.mjs`; `npm run check:cut:maugoi:app`. With a DMG: `--chi=vochung --updates=../releases/updates.json`
   and `python3 scripts/tukiem/kiem-bocuc-dmg.py --dmg "<DMG>"`. Covers About ×4, Config Hub at 1 024×700, «Gửi log»,
   K10, K11, T9, download cancel and «Stop all» (UI ≤ 300 ms, connection closed ≤ 1.5 s, no leftovers), Q7, H30, and
   Retouch tone match with undo/redo and reopen. Blocked: K12; M5 (needs OS input permission); M6 (needs a driver-run
   engine with a temp HOME); M11 (needs a covering window); native Open/Import. The DMG 1.1 Finder layout was checked only
   from its `.DS_Store` file, never in a real Finder capture.

The four new drivers have no npm key; adding a `…:app` key needs a `MIEN_TRU` entry and a `PHAT-HANH.md` command line
(`check:so` SO-7).

---

## 5 · 📌 Not measured

Each needs a native run on the installer (§4.10) unless stated otherwise.

- **Idle CSS animations in WKWebView** (`check:animation` checks only Chrome). Next: a `kichban` scenario + exempt `:app`
  gate.
- **"Sleep while covered"**: self-test windows are never composited, so "not painted" ≠ "covered by another window" (trap
  #39 in §C). Next: a run with a covering window.
- **Zoom jank in the full app with music** (`zoomFullAppWithMusic`): no valid number yet (machine was locked).
- **Open-source batch features in WKWebView**: blend modes over `<video>`, ⌘C/⌘V via the native menu, B-roll
  `el.volume`, TAT < 60 ms, scope Lab counting, snapshots, volume envelope, HEVC Main10 preview, focus peaking.
- **Cancel and quit through the real window** (HM-AI-23, HM-KT-01, HM-KT-25): only Rust-level and jsdom so far.
- **rVFC `mediaTime` = frame pts in WKWebView?** The ¾-frame slow-start cap (`WS-FAST-CUT-TIENG.md` §3.1 rule 8) relies on
  it; off-frame entry points never ran natively.
- **h3 hang thresholds on a cold external-drive run** (600/1 200 s are conservative). Needs the 268 GB store.
- **Durable writes on USB/network drives**: `TAY-B6`.
- **Cut-point suggestion quality (HM-FC-21)**: no ground truth (`TAY-C11`). Hook:
  `cargo test quet_ranh_canh_do_file_that -- --ignored` with `SKY_QUETCANH_FILES` + `SKY_QUETCANH_RA`; `BIEN_LOI_GIAY`
  (0.1 s) is derived, not measured.
- **Design on the installer**: where «Save project» downloads land; `/import` does not verify decodability.
- **WebKit localStorage under a driver's `HOME`**: may reach Boss's real storage; unmeasured.
- **Peak RAM for an `.xlsx` just under the 50 MB cap** (~5 GB) is a projection (`BAY-NATIVE.md` §N-sexies-1); no gate.
- **Numbers taken under heavy load** (comments say «số TẠM», provisional): `cut/engine/chuoiHoaTron.ts`,
  `cut/engine/nenMo.ts`, `cut/services/recap.ts`, `src-tauri/src/giamsat.rs`. Next: re-measure on an idle machine
  (no installer needed).

---

## 6 · ⏸🔒🅥2 Deferred — do not start, do not re-ask

Boss set these aside. Agents need only the names.

🔒 **Camera workspace** *(finish Retouch → report and stop)* · ⏸ **Windows** *(`BO-CAI-WINDOWS.md`; `TAY-A13`)* ·
🅥2 **Large-angle Head Pose (3DMM)** · 🅥2 **Lens and advanced geometry** · ⏸ **Advanced Collage** · ⏸ **Shared Design
renderer for export** · ⏸ **Fast Cut watermark browser extension for Google Flow** · ⏸ **Changing the `h3-metal` pin**
*(keep it until a concrete benefit appears)* · ⏸ **Generated eyelash strands** · ⏸ **Clip → PiP** *(one explicit action,
`WS-FAST-CUT.md` §3.3)* · ⏸ **MI-GAN instead of LaMa** · ⏸ **Remote or cloud backup of the repo** · ⏸ **Real MiniMax
preset measurement `BENCH_B`** *(`TAY-E3`)*.

Opened on 2026-09-24 (§4.9): the Design tab's Photoshop items, photo culling as suggestions only, MiniMax AI upscale via
the model store. Reopened Retouch items and their limits: `WS-RETOUCH.md` §4.4.

> **Rule:** a ⏸ or 🔒 label stays in force unless a new Boss order lifts it.

---

## 7 · 🚫 Closed for good — do not reopen, do not re-ask

- **Apple notarisation**: dropped; ad-hoc signing with "Open Anyway".
- **Decided 2026-09-26 on Boss's behalf**: `TRAN_TRANG_DA` 0.5 · `--color-ok-line` kept · vidstab optional, off by default
  · an AI label in metadata for EVERY MiniMax generation · templates create a NEW project · Design undo stays at 80 steps
  · the 8 «Cưới & Chân dung» looks and four video effects are optional, default «Chuẩn» · 12 characters/second is an
  editable starting duration · culling never auto-rejects · the old manual lists are closed (§4.10 replaces them) ·
  Safari comparisons are diagnostic only.
- **Video-only preview proxy (HM-FC-06 + HM-KT-08)**: not built; installer scrub rates showed decoding is not the
  bottleneck. Reopen only if a new measurement shows it is.
- **N27** separate Meta/Ctrl · **N28** `CSVImporterModal` keeps `useDialogKeys` · **N44** IC-Light (not feasible in the
  stack) · **N11** Selective Color tracks built in place · **N29** relighting is low-frequency only · **N34** hair
  restoration grows no new strands · **N37** curved text IoU 0.969–0.981 is Chrome rasterisation · **N48** the build-tree
  `.app` gets overwritten.
- **@1600 settle frame keeps memo K=2** (under the 250 ms gate).
- **ComfyUI** and the **paid "Seoul" LUT pack**: not wanted.
- **`RETOUCH_GPU_MAU` off by default** (knob `gpu_mau_xem_truoc`, `check:gpu:congtac`); **`hair_leak_pct` threshold 30.0**
  (711-sample corpus, p95 = 30.8).
- **Face reshape ±100** with the clamp in `reshape._KEP`; the old calibration route is gone.
- **«Gộp» on a scattered selection** pulls the clips together and merges.
- **Rejected after survey**: skin-colour matching, foundation, Smart Object, Artboards, Layer Comps, Adjustment Layers in
  Design, Blend-if; four precomputed effect layers (A-HẠNG-3); confirming accessories on real photos.
- **Preview-corner zoom buttons**: keep them.
- **Licences**: a non-commercial licence no longer rules a model out; AGPL still does.
- **WKWebView canvas limit**: 2²⁸ px area; the banding fallback stays.
