# Fast Cut rules — player, timeline, audio and ffmpeg

## C · Mandatory conventions

*Other §C items live in `BAY-CHUNG.md` · `BAY-NATIVE.md` · `BAY-RETOUCH.md` (lookup: `BAY-VA-BAT-BIEN.md`).*

46. **jsdom answers for the media engine.** In WebKit, setting `video.currentTime` only ORDERS a seek; the old frame stays until `seeked`. `thumbnailService` therefore waits with `choSeek` (`seeked` event + pixel arbiter), never `readyState` (at readyState 4 every thumbnail got frame 0). "Do two TIMES of one source differ?" must be asked in a real media engine. Useful fixture: a six-step grey ramp, 4 s per step, so brightness tells the captured second.
47. **A ruler built from the formula under test cannot catch that formula's bugs.** `check:cut:bed:app` judges `bedCt − trongFile` with `trongFile` from the production `mocNhac()`; a broken `handleMove` (block moves, sound stays) left it and `check:cut:tachtieng` green. The ruler must be independent (e.g. is the strip's OLD window silent? a beep at a known second?). Independent ruler: `check:cut:keotieng` (§1 real-pointer drag through threshold + snap + clamp, measured by block PIXEL position; §3 old window silent). Open gap: `uiZoomOf` ≠ 1 (jsdom always returns 1; CSS `zoom` bugs show only in WKWebView).
48. **One truth, one carrier — never a runtime flag posing as structure.** "Detach audio" once meant mute the clip (`isMuted`) plus a new strip: two carriers of one sound, and four investigations went the wrong way. Now `segment.tiengTachSang` is the only answer to "this sound is no longer here" (clip card, properties, `VideoPlayer`, fingerprint).
    - Derive state from structure: "no sound" means no audio stream, not a muted one.
    - Before chasing a RECURRING bug, ask "how many things carry this truth?"; more than one ⇒ fix the architecture. Sign: many fixes, each "correct" at its own layer.
    - "Detach" is a detach in the data; relink via `undo` or an explicit link button. The `musicIds` thread used by `relayout`/`shiftLinked` is the same architecture as LINKAGE.
    - Enforced by: `check:cut:tachtieng` (asks the fact, not the flag) · `check:cut:theclip` §9b (no mute button on a detached clip). The general rule is ungated.
> Items 63–70 came from merging parallel lanes: each broke only at the seam between two lanes that were green alone.

63. **Never add a default key to `DEFAULT_RENDER_SETTINGS`** (`app/src/cut/core/types.ts`). The reader spreads the defaults (`validateCutSettings`) and the writer copies `{ ...cutSettings }`, so a default key changes the bytes of every project and session file. Rule (optional keys, default never written, reader accepts only non-default values): `WS-FAST-CUT.md` §3.4 rule 2; live pattern `nenKhacTiLe` · `toDuyetAnhBia` · `banDoc`.
68. **libass `BorderStyle 3` fills the box with `OutlineColour` (channel 3, including `\3a`), not `BackColour`** (`app/src/cut/services/phuDeService.ts`). `BackColour` is only the shadow, and that style draws no text outline (open debt, `TRANG-THAI.md`). Detail: `WS-FAST-CUT-XUAT.md` §5.2. Rule: any ASS/ffmpeg property the preview imitates needs a BURN-THEN-READ-PIXELS test; string comparison passed while every «Hộp nền» ("Background box") burned as a solid box in the outline colour.
70. **Every video-clip edit goes through `apLuat`; every seconds conversion goes through a named function** (HM-KT-13, `app/src/cut/core/luatCapNhat.ts` · `app/src/cut/core/segmentQueries.ts`). Hand-computed "source or ruler seconds?" broke Q/W and numeric in-points at speed ≠ 1 (same class as clip speed vs output length, §K15). `apLuat` runs `BANG_LUAT` (derive, then enforce; the TABLE ORDER is part of the rule). Video clips only; music, audio strips and mute rules do not pass through it. Before typing `endTime - startTime` in `app/src/cut`, call the named function. Full rule: `WS-FAST-CUT.md` §3.4 rule 4.

> Items 71–75 are ffmpeg/Python traps: each produced a wrong file or odd exit code with no error, invisible to gates that compare argv strings.

71. **`adelay` (sidecar 8.1.2) always pairs with `asetpts=N/SR/TB`** (`app/src/cut/engine/ffmpegArgs.ts` › `sourceAudioSteps`). Depending on the cut point, `adelay` emits silence with `NOPTS`; AAC/mp4 merges it, and sample-contiguous readers (`acrossfade`/`amix`, `-f f32le`) play the audio early by the held time. A dB check by seek (`-ss`) is blind to this; decode contiguously.
72. **Use ONE continuous `atempo` with an ultrasonic primer** (`app/src/cut/core/tocDo.ts` › `chuoiAtempoDuong`). Each `tempo` command carries WSOLA's edge drift (±½ window ≈ ±21 ms), which accumulates through silence; split-and-join cancels phases at the joint. Add a 21–23 kHz sweep at −50 dBFS before `atempo` and drop it with an `aresample` pair 40 kHz → 48 kHz after (−40 dBFS made another case worse; re-measure both groups if the level changes). Remaining drift ≤ 39 ms is the `atempo` limit. Measuring: `-fps_mode passthrough` needs `-enc_time_base` (gate: `1:90000`); spectra need the same channel layout.
73. **`maskedmerge` needs `format=yuv444p` on all three streams and a mask with THREE equal planes** (`mergeplanes=0x001020:yuv444p`, or `geq` with `lum=cb=cr`). A bare `format=gray` mask makes negotiation pick `gray` and the whole frame exports black and white, silently (`app/src/cut/engine/ffmpegArgs.ts` › masked adjustment layer). Three places build such masks — `chuoiMinDa`, `chuyenCanhRieng.ts`, the masked adjustment layer; fix one, audit the others. Judge format bugs on the app's exact argv (an added `format=rgb24` can change negotiation). The blend chain is versioned in the clip fingerprint (`mask=…@v<PHIEN_BAN_TRON_MAT_NA_LOP>`, v2): change the chain ⇒ bump it. Fingerprints are per session, so delivered files cannot be traced: `TAY-C13` (`USER-CAN-KIEM-TRA-BANG-TAY.md`).
75. **Use consistent colour matrices for RGB round trips.** Verify per-pixel colour on representative tagged and untagged sources.
76. **To confirm a parked frame in WKWebView, let the `<video>` RUN and accept frames by IDENTITY** (`app/src/cut/components/VideoPlayer.tsx` › `doKheRoi`). A paused element's rVFC fires once after a seek, against stale buffered time, then goes silent; a nudge seek arrives while `seeking` is still true. Use hidden muted micro-playback capped at ¼ of a crawl frame; on expiry stop, don't seek again. The mechanism was read from WebKit main-branch source, not the macOS 27 build: UNVERIFIED.
77. **Before flipping to a target rate, run every pre-flip phase with the target rate's pitch algorithm** (`VideoPlayer.tsx` › crawl start-up): `preservesPitch` = `giuCaoDo` and target ≠ 1. WebKit picks the algorithm on every rate set (Varispeed at 1× or without pitch preservation, Spectral otherwise); switching it on a playing element rebuilds the audio path and freezes the picture 90–260 ms.

## D · Thresholds with a basis — re-measure before changing, never guess

*Other §D items live in `BAY-NATIVE.md` · `BAY-RETOUCH.md` (lookup: `BAY-VA-BAT-BIEN.md`).*

| Threshold | Basis |
|---|---|
| **Fast Cut splice: the idle slot parks exactly on the in-point, no warm-up, frame-driven flip, preload 4 s** (contract: `WS-FAST-CUT-TIENG.md` §3.1) | An element that advances while hidden presents frames to nobody: warm-up dropped 2–4 frames, parking gave 20/20 frame-exact splices. WKWebView `play()` blocks 100–290 ms on 4K with unstable latency, so it cannot be scheduled ahead. The swap-branch tolerance is 1 ms, not half a frame (at in-point − 15 ms a cut frame already shows). `PRELOAD_AHEAD_SEC` 4 s was sized for the old warm-up; a smaller value is not re-measured. The creep start (rule 8) is allowed only because its clock advance stays inside the in-point frame (unlike §E-24). Gates: `check:cut:swap` item 7, §17 + §17b. Mid-frame in-points have no native receipt (`TRANG-THAI.md` §5) |
| **The idle slot keeps its old source** | `removeAttribute('src') + load()` blocks the main thread 211–281 ms, on the next clip's first frame. Two slots ⇒ at most two decoders; a third source swaps `src` no sooner than `HOAN_NAP_SAU_LAT_MS` (1 s) after the flip. Gate: `check:cut:swap` |

## E · Tried and made worse — do not repeat

*Other §E items live in `BAY-RETOUCH.md` (lookup: `BAY-VA-BAT-BIEN.md`).*

20. **Parallel software re-encode (Cut):** 4 lanes were 85 % slower than 1; one `libx264` run already uses every core (same rule as `BAY-RETOUCH.md` §E-12). `makeExclusiveGate` serialises software re-encodes in `NativeEngine` (`engine/native.ts`, §I-bis-7); stream copy is disk-bound, so the default `concurrency` 4 serves both. `check:cut:args` guards the gate, not that batches pass through it: removing an `exclusive(…)` call turns no gate red.
21. **Splice pre-roll at 1×:** a clip starting at second 0 has nowhere to back up (it froze 418 ms), and playing a hidden element presents frames nobody sees. Locked by `check:cut:swap` item 7 (no `play()` on a hidden idle slot; one seek to the in-point).
22. **Releasing the idle-slot decoder after the swap (`load()`):** a 210–280 ms main-thread block on the next clip's first frame; see §D "The idle slot keeps its old source".
23. **`texImage2D` from a new video at `readyState ≥ 2`:** WebKit blocks the main thread ~1 s on 4K. `readyState` does not prove a frame; wait for rVFC.
24. **Splice pre-roll at 0.1×:** no freeze, but the next clip's first 7–8 frames are dropped. The fault was the missing cap, not "running before the flip": the capped creep start (§D) is fine, and `check:cut:swap` §17 guards the cap (item 7 guards the rest).
25. **Timed idle-slot `play()`:** latency varies 100–290 ms, so every schedule dropped frames. Fix: frame-driven flip (§D). Locked by `check:cut:swap` item 7.
26. **Parking on the in-point while still warming up:** still dropped frames. Remove the whole old mechanism before measuring the new one. Locked by `check:cut:swap` item 7.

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

## K · Buffer and cache-key rules — drawn from six bugs of one class in one week

*Other §K items live in `BAY-CHUNG.md` · `BAY-NATIVE.md` · `BAY-RETOUCH.md` (lookup: `BAY-VA-BAT-BIEN.md`).*

### K15 · Fast Cut clip fingerprint — add an effect without opening a cell here and the app refuses to re-render

1. Keep all output-changing settings in the render fingerprint.
2. Hash content rather than a mutable resource ID.
3. Include levels and styles as well as on/off flags.
4. Pass additional effects through `planAddIns`. The disabled path preserves previous output. See `WS-FAST-CUT.md` §4.4.

## N-octies · Eight traps in Fast Cut and Download: stored values, colour, focus and test values

Each was reproduced before the fix. Overlay sizing details: `WS-FAST-CUT-TIMELINE.md` §5.2.

### N-octies-1 · Removing a clamp forgets that the STORED number is not the SEEN number

Convert between persisted and displayed coordinates at the boundary. Reopen an old project as a regression case.

### N-octies-2 · "Colour conversion is affine, so blending in any space is the same" — forgets the CLAMP

Intermediate clamping changes blend results. Compare renderer and preview at the boundary of the working colour space.

### N-octies-3 · `pad` on 4:2:0 ROUNDS odd sizes DOWN — and even fixtures hid the bug

Use odd-sized fixtures. A 4:2:0 pad rounds odd extents down.

### N-octies-4 · A hand-copied list of a type's fields — new fields always get forgotten

Derive a list from the type or make omitted keys a compile-time error.

### N-octies-5 · An `absolute` popover inside a column gets CLIPPED — a second time, in another column

Portal pointer-anchored popovers outside clipped columns and calculate coordinates at the active UI scale.

### N-octies-6 · Speed Test: the engine's `onError` is FATAL, not a notice

A speed-test error is terminal. Finish immediately and dispose the iframe on Stop or unmount.

### N-octies-7 · Portal + `visibility: hidden` ⇒ `focus()` silently misses

Focus a portal after it becomes visible and restore focus on close.

### N-octies-8 · A test that picks a "nice" number lands exactly on the value that needs no rounding

Include non-aligned inputs in rounding, snapping and timebase tests.

## N-nonies · Seven traps in playback, render state and measurement (Fast Cut · Retouch)

> Found on the installed app or in review, never first by a jsdom gate. A playback-layer change must pass
> `check:cut:phat:app` **several times** before an install is built (it has failed 2 runs in 6).

### N-nonies-1 · `play()` on an `ended` element REWINDS TO 0 — and one LATE effect is enough to call it

Guard every play path against replaying an ended tag. Advance the transport before requesting the next frame.

### N-nonies-2 · setState during render runs TWICE in a row — a one-shot flag written by ASSIGNMENT is erased by the second pass

Keep a pending one-shot event until consumed. A second render must not overwrite it with an empty value.

### N-nonies-3 · A "set only if off by more than ε" tolerance must be ONE-SIDED when ε straddles a boundary

Use a directional tolerance at clip boundaries. A symmetric epsilon can present the adjacent clip.

### N-nonies-4 · A component that keeps a WebGL context in a ref but `return null`s its canvas draws into a DETACHED canvas

Tie WebGL lifetime to the actual canvas node. Recreate the context after a detached canvas is replaced.

### N-nonies-5 · `RetouchParams.from_dict` DROPS unknown keys silently ⇒ a misspelled key makes a false green test

Assert the parsed field and the changed pixels. RetouchParams ignores unknown keys.

### N-nonies-6 · A self-test page has no stdout; one unbounded `await` hangs the WHOLE page until the timeout

Bound asynchronous self-test steps and report the step that timed out.

### N-nonies-7 · A main-thread stall over 200 ms while the PICTURE keeps playing looks to the audio bed exactly like "the editor just seeked"

Treat stalls during advancing video differently from seeks. Measure bed continuity through the stall.
