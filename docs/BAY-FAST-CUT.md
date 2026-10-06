# Fast Cut rules — player, timeline, audio and ffmpeg

> **Last updated:** 2026-09-27.
> **Scope:** Fast Cut conventions (part of §C), splice thresholds (§D rows), tried and made worse (§E-20…§E-26), timeline and player invariants (§I-bis), the clip fingerprint (§K15), stored values, colour and focus traps (§N-octies, also Download) and playback, render-state and measurement traps (§N-nonies).
> **Read it:** before changing `app/src/cut/`, its gates or any ffmpeg argument.
> **Not here:** shared rules → `BAY-CHUNG.md` · installed build and sidecars → `BAY-NATIVE.md` · behaviour and contracts → `WS-FAST-CUT*.md` · UI styling → `LUAT-GIAO-DIEN.md`.
> **IDs** never change and are unique across the four rule files; cite path plus ID, e.g. `docs/BAY-FAST-CUT.md` §K15.

<!-- muc-luc: generated from the ## / ### headings — rebuild with `node app/scripts/check-so.mjs --mucluc`, do not edit by hand -->
**Contents** — read the section you need, not the whole file. Line numbers: `grep -n '^## \|^### ' docs/BAY-FAST-CUT.md`

- C · Mandatory conventions
- D · Thresholds with a basis — re-measure before changing, never guess
- E · Tried and made worse — do not repeat
- I · UI invariants — the easiest part of the app to break
  - I-bis · Traps inherited from FastCut (Cut workspace)
- K · Buffer and cache-key rules — drawn from six bugs of one class in one week
  - K15 · Fast Cut clip fingerprint — add an effect without opening a cell here and the app r…
- N-octies · Eight traps in Fast Cut and Download: stored values, colour, focus and test va…
  - N-octies-1 · Removing a clamp forgets that the STORED number is not the SEEN number
  - N-octies-2 · "Colour conversion is affine, so blending in any space is the same" — forget…
  - N-octies-3 · pad on 4:2:0 ROUNDS odd sizes DOWN — and even fixtures hid the bug
  - N-octies-4 · A hand-copied list of a type's fields — new fields always get forgotten
  - N-octies-5 · An absolute popover inside a column gets CLIPPED — a second time, in another…
  - N-octies-6 · Speed Test: the engine's onError is FATAL, not a notice
  - N-octies-7 · Portal + visibility: hidden ⇒ focus() silently misses
  - N-octies-8 · A test that picks a "nice" number lands exactly on the value that needs no r…
- N-nonies · Seven traps in playback, render state and measurement (Fast Cut · Retouch)
  - N-nonies-1 · play() on an ended element REWINDS TO 0 — and one LATE effect is enough to c…
  - N-nonies-2 · setState during render runs TWICE in a row — a one-shot flag written by ASSI…
  - N-nonies-3 · A "set only if off by more than ε" tolerance must be ONE-SIDED when ε stradd…
  - N-nonies-4 · A component that keeps a WebGL context in a ref but return nulls its canvas…
  - N-nonies-5 · RetouchParams.from_dict DROPS unknown keys silently ⇒ a misspelled key makes…
  - N-nonies-6 · A self-test page has no stdout; one unbounded await hangs the WHOLE page unt…
  - N-nonies-7 · A main-thread stall over 200 ms while the PICTURE keeps playing looks to the…
<!-- /muc-luc -->

---

## C · Mandatory conventions

*Other §C items live in `BAY-CHUNG.md` · `BAY-NATIVE.md` · `BAY-RETOUCH.md` (lookup: `BAY-VA-BAT-BIEN.md`).*

46. **jsdom answers for the media engine.** In WebKit, setting `video.currentTime` only ORDERS a seek; the old frame stays until `seeked`. `thumbnailService` therefore waits with `choSeek` (`seeked` event + pixel arbiter), never `readyState` (at readyState 4 every thumbnail got frame 0). "Do two TIMES of one source differ?" must be asked in a real media engine. Useful fixture: a six-step grey ramp, 4 s per step, so brightness tells the captured second. Enforced by: `check:cut:thumbnail` (fake `<video>` keeps the old frame until `seeked`) · `check:cut:thumb:app` (WKWebView).
47. **A ruler built from the formula under test cannot catch that formula's bugs.** `check:cut:bed:app` judges `bedCt − trongFile` with `trongFile` from the production `mocNhac()`; a broken `handleMove` (block moves, sound stays) left it and `check:cut:tachtieng` green. The ruler must be independent (e.g. is the strip's OLD window silent? a beep at a known second?). Independent ruler: `check:cut:keotieng` (§1 real-pointer drag through threshold + snap + clamp, measured by block PIXEL position; §3 old window silent). Open gap: `uiZoomOf` ≠ 1 (jsdom always returns 1; CSS `zoom` bugs show only in WKWebView).
48. **One truth, one carrier — never a runtime flag posing as structure.** "Detach audio" once meant mute the clip (`isMuted`) plus a new strip: two carriers of one sound, and four investigations went the wrong way. Now `segment.tiengTachSang` is the only answer to "this sound is no longer here" (clip card, properties, `VideoPlayer`, fingerprint).
    - Derive state from structure: "no sound" means no audio stream, not a muted one.
    - Before chasing a RECURRING bug, ask "how many things carry this truth?"; more than one ⇒ fix the architecture. Sign: many fixes, each "correct" at its own layer.
    - "Detach" is a detach in the data; relink via `undo` or an explicit link button. The `musicIds` thread used by `relayout`/`shiftLinked` is the same architecture as LINKAGE.
    - Enforced by: `check:cut:tachtieng` (asks the fact, not the flag) · `check:cut:theclip` §9b (no mute button on a detached clip). The general rule is ungated.
> Items 63–70 came from merging parallel lanes: each broke only at the seam between two lanes that were green alone.

63. **Never add a default key to `DEFAULT_RENDER_SETTINGS`** (`app/src/cut/core/types.ts`). The reader spreads the defaults (`validateCutSettings`) and the writer copies `{ ...cutSettings }`, so a default key changes the bytes of every project and session file. Rule (optional keys, default never written, reader accepts only non-default values): `WS-FAST-CUT.md` §3.4 rule 2; live pattern `nenKhacTiLe` · `toDuyetAnhBia` · `banDoc`. Enforced by: `check:dinhdang` (v1–v4 samples written by old code, compared byte for byte) · `check:cut:toduyet` · `check:cut:nenmo` · `check:cut:reframe` (`!('<key>' in DEFAULT_RENDER_SETTINGS)`).
68. **libass `BorderStyle 3` fills the box with `OutlineColour` (channel 3, including `\3a`), not `BackColour`** (`app/src/cut/services/phuDeService.ts`). `BackColour` is only the shadow, and that style draws no text outline (open debt, `TRANG-THAI.md`). Detail: `WS-FAST-CUT-XUAT.md` §5.2. Rule: any ASS/ffmpeg property the preview imitates needs a BURN-THEN-READ-PIXELS test; string comparison passed while every «Hộp nền» ("Background box") burned as a solid box in the outline colour. Enforced by: `check:cut:phude:nung` block T (real burn, samples box pixels; skipped without the sidecar).
70. **Every video-clip edit goes through `apLuat`; every seconds conversion goes through a named function** (HM-KT-13, `app/src/cut/core/luatCapNhat.ts` · `app/src/cut/core/segmentQueries.ts`). Hand-computed "source or ruler seconds?" broke Q/W and numeric in-points at speed ≠ 1 (same class as clip speed vs output length, §K15). `apLuat` runs `BANG_LUAT` (derive, then enforce; the TABLE ORDER is part of the rule). Video clips only; music, audio strips and mute rules do not pass through it. Before typing `endTime - startTime` in `app/src/cut`, call the named function. Full rule: `WS-FAST-CUT.md` §3.4 rule 4. Enforced by: `check:cut:luat` (raw subtractions and hand conversions capped at 0 outside the exemption list; `TRAN_MIEN_TRU = 6` may only be lowered; orphan exemptions fail; 10,000 `apLuat` cases; remove-one-rule controls).

> Items 71–75 are ffmpeg/Python traps: each produced a wrong file or odd exit code with no error, invisible to gates that compare argv strings.

71. **`adelay` (sidecar 8.1.2) always pairs with `asetpts=N/SR/TB`** (`app/src/cut/engine/ffmpegArgs.ts` › `sourceAudioSteps`). Depending on the cut point, `adelay` emits silence with `NOPTS`; AAC/mp4 merges it, and sample-contiguous readers (`acrossfade`/`amix`, `-f f32le`) play the audio early by the held time. A dB check by seek (`-ss`) is blind to this; decode contiguously. Enforced by: `check:cut:giukhung` (clock case, contiguous read).
72. **Use ONE continuous `atempo` with an ultrasonic primer** (`app/src/cut/core/tocDo.ts` › `chuoiAtempoDuong`). Each `tempo` command carries WSOLA's edge drift (±½ window ≈ ±21 ms), which accumulates through silence; split-and-join cancels phases at the joint. Add a 21–23 kHz sweep at −50 dBFS before `atempo` and drop it with an `aresample` pair 40 kHz → 48 kHz after (−40 dBFS made another case worse; re-measure both groups if the level changes). Remaining drift ≤ 39 ms is the `atempo` limit. Measuring: `-fps_mode passthrough` needs `-enc_time_base` (gate: `1:90000`); spectra need the same channel layout. Enforced by: `check:cut:tocdo:ramp` `BAY-CHUNG.md` §F · §K.
73. **`maskedmerge` needs `format=yuv444p` on all three streams and a mask with THREE equal planes** (`mergeplanes=0x001020:yuv444p`, or `geq` with `lum=cb=cr`). A bare `format=gray` mask makes negotiation pick `gray` and the whole frame exports black and white, silently (`app/src/cut/engine/ffmpegArgs.ts` › masked adjustment layer). Three places build such masks — `chuoiMinDa`, `chuyenCanhRieng.ts`, the masked adjustment layer; fix one, audit the others. Judge format bugs on the app's exact argv (an added `format=rgb24` can change negotiation). The blend chain is versioned in the clip fingerprint (`mask=…@v<PHIEN_BAN_TRON_MAT_NA_LOP>`, v2): change the chain ⇒ bump it. Fingerprints are per session, so delivered files cannot be traced: `TAY-C13` (`USER-CAN-KIEM-TRA-BANG-TAY.md`). Enforced by: `check:cut:xemthu:khop` family `matNaLop` · `check:cut:condau` T · `check:cut:dieuchinh` I (I3 pins the sha per version).
75. **An `rgb24` round trip uses the SAME colour matrix both ways, and colour is compared PER PIXEL** (`app/src-tauri/src/minimax/phongto_ai.rs` › `ma_tran_mau`). Untagged source ⇒ bt601 both ways, output untagged too. Frame means hide matrix errors (0.5 levels mean vs 6.34 per pixel). Enforced by: `test_phong_to_video.py` (3.5 levels per pixel) · cargo test `phongto`.
76. **To confirm a parked frame in WKWebView, let the `<video>` RUN and accept frames by IDENTITY** (`app/src/cut/components/VideoPlayer.tsx` › `doKheRoi`). A paused element's rVFC fires once after a seek, against stale buffered time, then goes silent; a nudge seek arrives while `seeking` is still true. Use hidden muted micro-playback capped at ¼ of a crawl frame; on expiry stop, don't seek again. The mechanism was read from WebKit main-branch source, not the macOS 27 build: UNVERIFIED. Enforced by: `check:cut:swap` §18a–e. Native acceptance NOT run: `TRANG-THAI.md` N72, §4.11.
77. **Before flipping to a target rate, run every pre-flip phase with the target rate's pitch algorithm** (`VideoPlayer.tsx` › crawl start-up): `preservesPitch` = `giuCaoDo` and target ≠ 1. WebKit picks the algorithm on every rate set (Varispeed at 1× or without pitch preservation, Spectral otherwise); switching it on a playing element rebuilds the audio path and freezes the picture 90–260 ms. Enforced by: `check:cut:swap` §17. Native acceptance NOT run: `TRANG-THAI.md` N72, §4.11.

---

## D · Thresholds with a basis — re-measure before changing, never guess

*Other §D items live in `BAY-NATIVE.md` · `BAY-RETOUCH.md` (lookup: `BAY-VA-BAT-BIEN.md`).*

| Threshold | Basis |
|---|---|
| **Fast Cut splice: the idle slot parks exactly on the in-point, no warm-up, frame-driven flip, preload 4 s** (contract: `WS-FAST-CUT-TIENG.md` §3.1) | An element that advances while hidden presents frames to nobody: warm-up dropped 2–4 frames, parking gave 20/20 frame-exact splices. WKWebView `play()` blocks 100–290 ms on 4K with unstable latency, so it cannot be scheduled ahead. The swap-branch tolerance is 1 ms, not half a frame (at in-point − 15 ms a cut frame already shows). `PRELOAD_AHEAD_SEC` 4 s was sized for the old warm-up; a smaller value is not re-measured. The creep start (rule 8) is allowed only because its clock advance stays inside the in-point frame (unlike §E-24). Gates: `check:cut:swap` item 7, §17 + §17b. Mid-frame in-points have no native receipt (`TRANG-THAI.md` §5) |
| **The idle slot keeps its old source** | `removeAttribute('src') + load()` blocks the main thread 211–281 ms, on the next clip's first frame. Two slots ⇒ at most two decoders; a third source swaps `src` no sooner than `HOAN_NAP_SAU_LAT_MS` (1 s) after the flip. Gate: `check:cut:swap` |

---

## E · Tried and made worse — do not repeat

*Other §E items live in `BAY-RETOUCH.md` (lookup: `BAY-VA-BAT-BIEN.md`).*

20. **Parallel software re-encode (Cut):** 4 lanes were 85 % slower than 1; one `libx264` run already uses every core (same rule as `BAY-RETOUCH.md` §E-12). `makeExclusiveGate` serialises software re-encodes in `NativeEngine` (`engine/native.ts`, §I-bis-7); stream copy is disk-bound, so the default `concurrency` 4 serves both. `check:cut:args` guards the gate, not that batches pass through it: removing an `exclusive(…)` call turns no gate red.
21. **Splice pre-roll at 1×:** a clip starting at second 0 has nowhere to back up (it froze 418 ms), and playing a hidden element presents frames nobody sees. Locked by `check:cut:swap` item 7 (no `play()` on a hidden idle slot; one seek to the in-point).
22. **Releasing the idle-slot decoder after the swap (`load()`):** a 210–280 ms main-thread block on the next clip's first frame; see §D "The idle slot keeps its old source".
23. **`texImage2D` from a new video at `readyState ≥ 2`:** WebKit blocks the main thread ~1 s on 4K. `readyState` does not prove a frame; wait for rVFC.
24. **Splice pre-roll at 0.1×:** no freeze, but the next clip's first 7–8 frames are dropped. The fault was the missing cap, not "running before the flip": the capped creep start (§D) is fine, and `check:cut:swap` §17 guards the cap (item 7 guards the rest).
25. **Timed idle-slot `play()`:** latency varies 100–290 ms, so every schedule dropped frames. Fix: frame-driven flip (§D). Locked by `check:cut:swap` item 7.
26. **Parking on the in-point while still warming up:** still dropped frames. Remove the whole old mechanism before measuring the new one. Locked by `check:cut:swap` item 7.

---

## I · UI invariants — the easiest part of the app to break

*Other §I items live in `BAY-CHUNG.md` · `BAY-RETOUCH.md` (lookup: `BAY-VA-BAT-BIEN.md`).*

### I-bis · Traps inherited from FastCut (Cut workspace)

Kept here because this is the single rules file.

1. **No hooks below `if (!open) return null`** (React throws "rendered fewer hooks" when the modal opens). Locked by `react-hooks/rules-of-hooks: 'error'` (`app/eslint.config.js`, `check:lint`).
2. **A `.tsx` file should export exactly one runtime value (the component);** extra exports break Vite Fast Refresh (dev only). Put shared constants in a `.ts` file (e.g. `cut/hooks/useRenderBlockedReason.ts`). ⚠️ No gate, and many files violate it. Debt: add `only-export-components` from `eslint-plugin-react-refresh` to `check:lint`, or downgrade the rule to advice.
3. **Zustand selectors never build new objects/arrays, and never call bare `useStore()`.** Playback writes ~4×/s and a timeline drag 60–120×/s; new objects re-render the tree (worst case the error-#185 loop). One selector, one field. Locked by `check:selectors`.
4. **`recordHistory` compares `exportSignature`, not "state changed"**, so undo records only what changes the cut. Gate: `check:cut:fcstate`.
5. **Copy-mode FFmpeg argument order is the algorithm:** `-copyts -ss <start> -i <file> -to <end> … -avoid_negative_ts make_zero`, built only in `src/cut/engine/ffmpegArgs.ts` and checked by `npm run check:cut:args` against `scripts/cut/fixtures/argv_cases.json`. Never use `-ss <start> -i <file> -t <duration>`: `-ss` before `-i` seeks to the previous keyframe while `-t` counts from the requested mark, so every clip comes out too long.
6. **ffmpeg exit 0 ≠ file written** (`-n` + existing file). `spawn_and_track` (`cut.rs`) refuses success when mtime/size did not change; do not simplify it. Test: `a_run_that_wrote_nothing_is_not_reported_as_a_clip` (full `cargo test` only; passes silently without ffmpeg, `BAY-CHUNG.md` §F).
7. **The single-lane re-encode gate must release on error** (`makeExclusiveGate`, `engine/native.ts`), or the batch hangs after the first failed clip. Gate: `check:cut:args`.
8. **The dev port is in three files that must match** (`vite.config.ts` · `tauri.conf.json` `devUrl` · `.claude/launch.json`): **5174** with `strictPort`, not FastCut's old 5173.
9. **Do not "fix" media teardown with a callback ref or rebuild the `VideoPlayer.tsx` filmstrip**, and never let a video retry escalate to `preload="auto"` (it crashed the webview on a 6.5 GB master).
9-bis. **Switching workspace unmounts, so component `useRef`/`useState` dies** (`App.tsx` switches the workspace branch).
    Memory for one mount (scroll, open popover) ⇒ `useRef`; memory for the project or session ⇒ a store, service or
    module-level object (`boNhoVuaKhung` in `Timeline.tsx`, not exported, so §I-bis-2 holds). Test: set a value, switch
    workspace, come back. `check:cut:vuakhung` only guards where the memory lives.

*From the FastCut handover:*

10. **Cancel does not take the success path, and the error path cleans up.** `cancel_cut` removes the child from the tracking
    table, so `reclaim()` fails and the error branch must delete the truncated file, or a file without `moov` stays in the
    delivery folder under the clip's name (same family as atomic writes, `BAY-RETOUCH.md` §B-42). Placeholder test:
    `a_cancelled_cut_leaves_no_file_behind` (full `cargo test` only; passes silently without ffmpeg, `BAY-CHUNG.md` §F).
11. **Copy-mode cuts report no progress, by design:** `-avoid_negative_ts make_zero` keeps `time=00:00:00.00`, and removing it
    breaks every clip. Show an indeterminate striped CUTTING bar. Re-encode reports real progress.
12. **FFmpeg `speed=` reads empty if you split on whitespace** (`speed=  16x` uses fixed columns).
13. **`-movflags +faststart` costs 42.9 % and stays** (23.12 s vs 16.18 s on 21 clips): the index moves to the front so a
    300 MB clip streams before it finishes downloading, which Drive and AI servers need. Revisit only if downstream needs change.
    Gate: `check:cut:args` (MERGE requires `+faststart`).
14. **The clip fingerprint hashes add-in content, not just ids.** `segmentFingerprint` (`core/fingerprint.ts`) takes the
    `addInsDigestOf` stamp (`core/addInCoverage.ts`): editing an overlay or the music fade makes only the clips it intersects
    stale; clips without add-ins keep the old formula. Every stamp cell: §K15, `check:cut:condau`.

15. **`aspect-ratio` + `w-full` + `max-h-full` does not keep the ratio;** the browser fixes the width and clips the height. For
    contain/letterbox use `absolute inset-0 m-auto` + `max-h-full max-w-full` + `aspect-ratio`
    (`app/src/minimax/components/PreviewPanel.tsx`; `check:minimax:layout` forbids the broken class pair).
16. **jsdom does not run layout; a shape test on it proves nothing.** `getBoundingClientRect()` returns 0 (item 15 passed
    14/14 jsdom tests). A test about size/ratio/overlap/overflow either measures in a real browser
    (`app/scripts/webkit/wk_harness.swift` or the Browser pane) or pins the invariant that produces the shape (class/CSS/DOM
    order) and says in its comment that it does not measure pixels.
17. **A `shrink-0` group at the end of a flex row overflows the window silently** (`scrollWidth` still equals `innerWidth`);
    it once pushed «XUẤT» (Export) off-screen. Measure every growth source together (data-driven labels, the engine's
    `missing[]` list, the "engine offline" cluster). Pattern: `NGUONG_HEADER_HEP` in `app/src/components/Header.tsx` — a
    written yield order (wordmark, then session label, then secondary controls collapse into "…"); the workspace switcher and
    the primary action never yield. `check:header:hep` pins the mechanism, not pixels (item 16). Floor after the fix:
    **VI 771 px · EN 786 px** (English is worse when collapsed), below `minWidth: 1024`. Measure both languages, and find the
    floor by shrinking pixel by pixel until overflow flips.
18. **Four rules for gestures competing for one mouse:**
    · **"Not shown" usually means covered, not hidden** (a clip's `hover:z-40` covered the REC bar's `z-30`; the fix uses odd
      steps `z-[45]` · `z-[46]` · `z-[44]`). jsdom cannot see this.
    · **A deliberate block breaks when its scope is wider than its reason** (the blade's `return` also froze the ruler); split
      the zone through the DOM (`closest('[data-cut-ruler]')`), not a copied pixel height (`BAY-CHUNG.md` §A-14).
    · **A correct mechanism without feedback is reported as broken, rightly** (the magnet snapped but drew nothing).
    · **What is drawn must ask the same judge as what is done:** `bladeCutSnap()` serves hover and click, and "can cut here"
      asks the store (`MIN_SEGMENT_SEC`).
    Gate `check:cut:daorec`, with mutations actually run and pairs guarding opposite directions; a control table where every
    mutation fails the same way proves nothing (`BAY-CHUNG.md` §P-12).

19. **A popover anchored `left-0 right-0` is only as wide as its trigger, and the flip direction depends on the clipping box,
    not the window.** Give the trigger a full row; flip up only when there is room (`POPOVER_MIN_SPACE`), measured with
    `khungCat()` (`components/ui/khungCat.ts`), because upward overflow inside `DialogShell` `overflow-hidden` cannot be
    scrolled to. `docs/LUAT-GIAO-DIEN.md` §Q8. Gate: `check:kenh`.

20. **Tailwind v4 derives `shadow-<colour>` from every `@theme` colour token,** so an `@utility shadow-*` named like a colour
    is emitted twice, silently. Names are split (`--color-pressed`, `--shadow-recessed`); declare every token in three places
    (`index.css` · `ui/cn.ts` · `scripts/check-tokens.mjs`) and never reuse a colour name for a shadow.
    `docs/LUAT-GIAO-DIEN.md` §A0.2–§A0.3.

21. **Track locks are enforced at the store gate, for both source and target track; a new audio strip is never created on a
    locked track** (`trackKhoa`, `hangMoChoMon` in `core/track.ts`; hiding a button is not a lock). System paths are exempt.
    Contract: `WS-FAST-CUT-TIENG.md` §2.4. Gates: `check:cut:track` C2b/C2c · `check:cut:hlnhac` §1.6.
22. **A gesture that changes nothing leaves no undo step and keeps redo.** `endHistoryTransaction` compares every snapshot
    field by reference; if none changed it drops the snapshot (it can only err toward keeping). Gate: `check:cut:track` C2b.
23. **Every audio path opens only once the video clock is running; the bed has no clock of its own, and a video splice is a
    clock discontinuity like a seek** (`pcmChoRef`, `PCM_BAN_GIAO_MS`, `NEO_NOI_CHAY_SEC`). Contract:
    `WS-FAST-CUT-TIENG.md` §1.5 · §2.1. Only the installed app proves it (`BAY-NATIVE.md` §L-10). Gates: `check:cut:swap`
    (`verify-pcm-cho-hinh`) · `check:cut:tachtieng` §16n.
24. **An "object" mask never silently follows another object.** (a) Reject candidates that grow beyond `TY_LE_DT` (1.6) or
    shrink beyond 1/`TY_LE_CO` (0.5) of the sliding reference; IoU < 0.25 with the previous frame ⇒ report LOST
    (`matTu`/`matDen`) and stop guessing. The band must be skewed (a symmetric band jumped to the parent object without
    reporting a loss); changing it ⇒ bump `PHIEN_BAN_VAT`. (b) Grid marks round half up in both `moc_luoi` and `giayLuoiVat`
    (Python's `round` is banker's rounding). (c) A broken hint or a switch between «Vật» (Object) and «Người» (Person) drops
    the chain. (d) Chains from a project are re-requested once per session (the store is capped). (e) The first frame picks
    the unfragmented candidate covering all positive and no negative points with the highest SAM score. Measurements:
    docstring of `engine/retouch/mat_na_vat.py`. Gate: `check:cut:matnavat`.

---

## K · Buffer and cache-key rules — drawn from six bugs of one class in one week

*Other §K items live in `BAY-CHUNG.md` · `BAY-NATIVE.md` · `BAY-RETOUCH.md` (lookup: `BAY-VA-BAT-BIEN.md`).*

### K15 · Fast Cut clip fingerprint — add an effect without opening a cell here and the app refuses to re-render

Fast Cut re-renders a clip only when `segmentFingerprint()` (`app/src/cut/core/fingerprint.ts`), one
`|`-joined string, changes. Its cell count has one owner: `SO_O` in `scripts/cut/verify-con-dau.ts`
(`check:cut:condau`). Every `VideoSegment` field must be classified in `SEGMENT_TRUONG_CON_DAU` (in the
fingerprint, or outside and why), or `tsc` fails. An effect without a cell means RENDER reports «không có
gì thay đổi» (nothing changed) and the old file stays, with no error or log. This happened once with
overlay and music IDs instead of content; `addIns` is now a required content digest, so forgetting it is a
type error.

Four questions before any new effect:
1. Does it change the output bytes? Then it goes into `segmentFingerprint`, no exceptions.
2. By content, never by ID.
3. Levels: the cell carries the level, not on/off (denoise `afftdn=nr=6` and `nr=24` are different
   files), in its own cell (`isMuted` is a different question).
4. Does `planAddIns` (`engine/ffmpegArgs.ts`) let it through? It returns `null` for clips without add-ins
   ⇒ `-c copy`, no filter. `check:cut:nenlai` guards this door for each effect in its `HIEU_UNG` table; a
   new effect adds one row there.

`exportSignature` (the batch signature behind the CONFIRM tick) sorts the fingerprints of kept clips; a
stale fingerprint makes the tick describe a batch that no longer exists.

> Clip speed changes output length, so "length = `endTime − startTime`" no longer holds. Speed uses the
> cell `digestTocDo(segment.tocDo)` (empty at 1×), `playbackRate` in preview and `setpts`/`atempo` on
> export (`WS-FAST-CUT.md`). Progress bar, overlay text window, music bed, magnet/ripple, the recording-log
> CSV and the manifest all read length; adding a second dimension to data means auditing every reader of
> the old one. Get length from `core/tocDo.ts`, never subtract; grep variable names (`duration`,
> `endTime - startTime`). Gates: `check:cut:tocdo` · `check:cut:tocdo:app`.

> A fallback is never stamped as success. When face tracking falls back to the frame centre, the `bm=`
> cell carries the detector identity of the pass that actually built the file (empty engine part), and the
> session identity is sticky (turning the engine off does not clear it). The fingerprint records what the
> file was built with, not what the user enabled; the same holds for every add-in with a fallback.
> Details: `WS-FAST-CUT.md` §4.3. Gates: `check:cut:condau` (C-ter by position) · `check:cut:reframe`
> (`verify-ban-doc-condau-ui`, real RENDER box).

---

## N-octies · Eight traps in Fast Cut and Download: stored values, colour, focus and test values

Each was reproduced before the fix. Overlay sizing details: `WS-FAST-CUT-TIMELINE.md` §5.2.

### N-octies-1 · Removing a clamp forgets that the STORED number is not the SEEN number

The overlay width clamp (35 % of the frame) now has one source, `cut/core/coKhungHinh.ts`. The stored
`heightPercent` is the clamp's **input**: a 16:9 B-roll in a vertical project stores 18 but shows 11 %.
Raising the clamp would silently enlarge such clips (to 57 % at 400) and change re-renders of delivered work,
with preview and export still agreeing.

> Rule: **changing a clamp changes the meaning of every number stored under it.** Migrate the data, or give
> the rule a generation (`luatCo`) and upgrade on the user's next touch from the **seen** value. Gates:
> `check:cut:broll` · `check:cut:xemtruoc` (generation-1 control).

### N-octies-2 · "Colour conversion is affine, so blending in any space is the same" — forgets the CLAMP

Preview blended adjustment layers in RGB, ffmpeg in YCbCr (`blend` on the yuv stream); out-of-range pixels
clamp before blending in RGB but after it in YCbCr. jsdom cannot see this; compare a real GPU frame with an
ffmpeg frame.

> Rule: **simulate where the chain clamps, not only the formula.** Stay in the real path's colour space and
> convert exactly once.

### N-octies-3 · `pad` on 4:2:0 ROUNDS odd sizes DOWN — and even fixtures hid the bug

The dynamic-size overlay reaches `pad` in `yuva420p` (`overlay` pulls the format), and `pad` rounds the box
down to even: 569 → 568 < 569 ⇒ «Padded dimensions cannot be smaller than input». The fixture peaked at an
even 96 px.

> Rule: **a rounding test's fixture includes an odd case.** Gate: `check:cut:duongcong` (odd peak in the argv
> test + real render in block F).

### N-octies-4 · A hand-copied list of a type's fields — new fields always get forgotten

`conGiDeNung` lists `ClipAddIns` fields by hand and missed `chinhMau`/`minDa`, so a failed LUT or skin bake
dropped the whole Exposure or skin smoothing while the UI said smoothing still applied.

> Rule: **a hand list that mirrors a type needs a gate that reads the type** and requires every field
> (except named exemptions). `check:cut:dieuchinh` G does this.

### N-octies-5 · An `absolute` popover inside a column gets CLIPPED — a second time, in another column

The ruler-row menu (`absolute right-0 w-64` in a ~165 px column) was clipped, although the fix
(`popoverPlacement.datHopClip`: portal + `fixed` + flip + zoom conversion) sat in the same folder.

**Open, no gate:** several sites read the zoom themselves, in two different ways: `ui/InfoDot` ·
`ColorPickerPopover` (read `--ui-zoom`) · `cut/components/ui/ContextMenu` · `Timeline/SegmentCard` ·
`ui/scrollReveal` · `lib/albumDrag` (read the computed `zoom`).

> Rule: **once a menu moves to a portal, "click outside" must also ask the menu**, or a mousedown on a menu
> item closes it before the click lands (red control: `check:cut:stage` E4).

### N-octies-6 · Speed Test: the engine's `onError` is FATAL, not a notice

`@cloudflare/speedtest` (`dist/speedtest.js`) sets `#failed = true`, pauses and **never calls `onFinish`**
after `onError`. The first adapter waited for the 40 s deadline, which then wiped the provisional numbers.

> Rule: **read the library's code to learn whether an error callback reports or dies.** A late `onXong` after
> an early settle must clear the error of the metric it fills. Gate: `check:download:speedtest`.

### N-octies-7 · Portal + `visibility: hidden` ⇒ `focus()` silently misses

A portal menu stays `visibility: hidden` until positioned; `focus()` on it is ignored without error. jsdom
ignores `visibility`, so only real input in the Browser pane showed it. Cure: focus after `cho !== null`.

> Rule: **focus a measure-then-show element only once it shows**, and test with real clicks and keys
> (`focus()` means nothing while `document.hasFocus() === false`).

### N-octies-8 · A test that picks a "nice" number lands exactly on the value that needs no rounding

"Fill rounds up" used a 4:3 image in a vertical frame (exactly 100.0 %); "progress never goes back" dropped a
download point during the upload phase, which cannot matter. Mutations (`Math.max` removed, `ceil` → `floor`)
stayed green.

> Rule: **every behaviour test needs a case where that behaviour changes the result** (ratio 0.55 = 102.27 %;
> upload point 3 → 1), ideally proven by a mutation run.

---

## N-nonies · Seven traps in playback, render state and measurement (Fast Cut · Retouch)

> Found on the installed app or in review, never first by a jsdom gate. A playback-layer change must pass
> `check:cut:phat:app` **several times** before an install is built (it has failed 2 runs in 6).

### N-nonies-1 · `play()` on an `ended` element REWINDS TO 0 — and one LATE effect is enough to call it

By the HTML spec, `play()` on an element that played to the end seeks to 0. `VideoPlayer`'s play effect
reruns on `currentTime`; if the main thread lags near a cut and the file is exactly as long as the clip, the
rerun lands after `ended` and replays the clip, then loops.

> **Rule:** check `ended` before any `play()` on the main element; an `ended` element during playback goes to
> the `ended` handler, which must tolerate being called twice. Gate: `check:cut:swap` block 8.

### N-nonies-2 · setState during render runs TWICE in a row — a one-shot flag written by ASSIGNMENT is erased by the second pass

`deriveSlots` runs in render; a second render pass wrote `swapServedRef.current = false` over the swap
pass's `true`, so the `[videoUrl]` effect waited for a `loadstart` that never came.

> **Rule:** a flag written in render and read-then-cleared by an effect is set with OR, never assigned.

### N-nonies-3 · A "set only if off by more than ε" tolerance must be ONE-SIDED when ε straddles a boundary

`if (|target − ruler| > 1e-3) setCurrentTime(target)` treated a jump from cut − 0.9 ms into the next clip as
"equal", so the preview source never switched and the ruler froze (the FC-01 class).

> **Rule** (`canNhayToi`): before the cut, always jump; the tolerance applies only after it. Gate:
> `check:cut:swap` 9f.

### N-nonies-4 · A component that keeps a WebGL context in a ref but `return null`s its canvas draws into a DETACHED canvas

`<LopLutKeo>` rendered no canvas until an After image existed, but kept `ctxRef` and its listener; draws
then succeeded silently into the detached canvas while the new one stayed blank but `visible`.

> **Rule:** one canvas, one context, one listener set, living as long as the component (always mounted,
> hidden until needed); check `gl.canvas === canvas` before reusing a context. Gate: `check:lutkeo:lop`.

### N-nonies-5 · `RetouchParams.from_dict` DROPS unknown keys silently ⇒ a misspelled key makes a false green test

A test using the nonexistent keys `blemish.amount` and `lut_strength` stayed green with those steps not
applied. `from_dict` and `EngineTuning.from_dict` drop unknown keys by design (old ↔ new presets).

> **Rule:** every dict-built params test includes a control showing the keys take effect (the result changes
> when that key group is removed). Example: `engine/tests/test_lut_keo.py` (run by
> `check:retouch:khai-loai`).

### N-nonies-6 · A self-test page has no stdout; one unbounded `await` hangs the WHOLE page until the timeout

`check:cut:phat:app` timed out with no clue where; step H awaited `engine.probe()`, which nothing answers in
self-test mode.

> **Rule:** long self-test scripts send a heartbeat (page → the runner's local HTTP port; CSP allows
> `http://127.0.0.1:*`), cap each step (`Promise.race`), and the runner prints the app log when the page does
> not submit. The runner closes every background timer in `finally` (a stray RSS sampler once kept Node alive
> for hours).

### N-nonies-7 · A main-thread stall over 200 ms while the PICTURE keeps playing looks to the audio bed exactly like "the editor just seeked"

A blocking `play()` on a hidden element made `AudioBed` read a > 0.2 s step as a seek (≈0.3 s of silence,
music drifting from the ruler). **Locked (F19-01):** `AudioBed` decides clock versus seek once per
tick on the ruler and accepts small seeks through the store's `nhayGen` mark; `check:cut:tachtieng` §16 fails
on the old behaviour. Lesson: a heavy synchronous call during playback affects audio even when no audio code
changes; measure the audio bed (step H) before calling the picture fine.
