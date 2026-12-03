# Shared behaviour and engineering references

## A · Invariants — break one and the user sees it

*Other §A items live in `BAY-RETOUCH.md` (lookup: `BAY-VA-BAT-BIEN.md`).*

| # | Invariant | What Boss sees if it breaks |
|---|---|---|
| 11 | **Never silently trade one acceptance check for another.** If both cannot pass, stop and report *(standing Boss rule)* | Green checks while the real need was sold |
| 12 | **Change one variable at a time; measure before trusting** *(standing Boss rule)* | Nobody knows which change helped |
| 13 | **Hidden window ⇒ zero ticks.** Polls, `setInterval`, self-rescheduling `setTimeout` and rAF sleep on `document.visibilityState === 'hidden'` and re-query at once when shown (debounced). An unchanged answer is never written to the store. Only exception: the watchdog of a running job (batch-export poll in `useStore`, `ExportDialog`, `galleryXuat`) slows to 15 s instead of sleeping. All ticks go through `moNhip` (`lib/nhipKhiHien.ts`; `msChe: null` = sleep, a number = slow down). Pin: `check:pin` (PIN-02/04/06, PIN-07 inventory) | Battery drain from a hidden app |
| 14 | **A measurement must not feed itself.** `setState` from a `useLayoutEffect` measurement is allowed only when the measurement is independent of what was written; otherwise cap writes per frame and re-measure after paint. "Skip if unchanged" is not a brake. Pin: `check:cut:vonglap` | One missing `min-h-0` ⇒ «Maximum update depth» and a white error screen |

## P · Recurring pitfalls

Each number is a stable reference used in source comments.

1. Use a separate worktree to inspect earlier code while other sessions hold uncommitted work. Whole-tree stashes affect those sessions too.
2. Keep Python bytecode out of the signed bundle. Verify the seal after launch (`BAY-NATIVE.md` §K12).
3. A Zustand selector returning a new array or object needs `useShallow` or a stable reference. See `check:selectors`.
4. Portal events bubble through their React owners. Check pointer capture when a popup consumes input.
5. Fixed-position popups inside a zoomed ancestor must convert pointer coordinates to the ancestor's scale.
6. macOS developer-tool shims can prompt for Xcode. Use the actual bundled runtime for shipped commands.
7. Binary markers have no text word boundaries. Match their format and verify the surrounding bytes.
8. When a single-source model gains multiple sources, follow every reader of duration, probe and source identity.
9. Wait for the required state before measuring timing. Investigate flaky thresholds against an idle control.
10. Python tests must execute their intended assertions. The engine runner reports collected nodes (§C-24).
11. Use a browser or native window for layout and scrolling. jsdom does not measure geometry.
12. Exercise regressions with a fixture or isolated control that detects the original failure.
13. Stop background processes created for the task. Route heavy native measurements through the serial machine lock.
14. For a cross-layer change, exercise the consumer where the changed result reaches the user.
15. Include every render-affecting Fast Cut setting in the clip fingerprint. Check a changed setting invalidates the cached output (`BAY-FAST-CUT.md` §K15).
16. Verify documented defaults against their producing code. Keep one source of truth for generated values.

## C · Implementation contracts

*Other §C items live in `BAY-FAST-CUT.md` · `BAY-NATIVE.md` · `BAY-RETOUCH.md` (lookup: `BAY-VA-BAT-BIEN.md`).*

8. **No two sources of truth for one number.** A static table with a mistyped knob name shows a blank row nobody notices, so tables validate themselves AT LOAD and throw. `retouch/registry.py` does this (`ParamSpec` checks `hasattr(EngineTuning, …)`; `constant:`/`literal:` addresses resolve via AST). `service.py` loads it lazily in `_registry_get`, so a bad entry fails only the first `GET /registry` (HTTP 500 naming the fix) and only the Config Hub screen dies.
10. **Read the model card or `LICENSE` before declaring a licence.** "Same source, same licence" has produced wrong entries (MIT declared for non-commercial weights and for the Apache-2.0 `vendor/gpupixel`). Declaring a licence, or that a `GHI-NGUON.md` exists, requires reading the file on disk in the same pass.
24. **Every pytest-style file in `engine/tests/` ends with** `if __name__ == "__main__": raise SystemExit(pytest.main([__file__, "-q"]))`. Without it, `python <file>` defines tests and exits 0: always green. Do not confuse this false green with import red (`python tests/x.py` sees only `tests/` ⇒ `ModuleNotFoundError: retouch`). Re-measure with a script setting `sys.path[0]` = `tests/`; `python -c` adds the cwd and lies.
    `run_all.py` contract: a case passes only on its REAL node result.
    - Each file has ONE owner, decided by collection. ≥ 1 pytest case ⇒ `python -m pytest tests/<file>` with the plugin inside `run_all.py` (`-p run_all`); FAIL on a red node, missing result, collection error, exit ≠ 0 or no passing case; `__main__` is not run again. 0 cases ⇒ old style via `_chay_mot.py`; PASS on exit 0 with at least one own function run. Whole collection failing (exit ∉ {0, 2, 5}) ⇒ STOP with code 2.
    - A check that lives only in a private `main()` does not count.
    - The runner is EXACTLY TWO FILES (`run_all.py` + `_chay_mot.py`); tier D copies exactly those.
    - "pytest green" ≠ "engine green": old-style files run only under `run_all` (§C-32).
    - Enforced by: `check:pytest-gom` tier C (static: `__main__` block present) and tier D (16 controls running the real `run_all` on a fake tree).
30. **After a "block replacement", dead code sits OUTSIDE the replaced block.** Look in four places:
    - (a) A closed helper cluster that only calls itself. Sign: callers outside the file = 0. `check:export-chet` does not catch this; count outside callers by hand.
    - (b) A new door opened for a caller that then did not use it. Sign: a default (`?? '…'`, `= 'md'`) whose branch always runs.
    - (c) Leftovers kept "so callers need not change", often with a self-confessing comment: `grep -n "không còn\|no longer\|no-op\|chưa dọn"`.
    - (d) Dictionaries and token tables. `check:i18n:mocoi` (in `check:i18n`) finds unread keys, floor 0; the `--*` token table is unguarded.
    - Cleaner traps: `cargo check --lib` calls `#[cfg(test)]`-only constants unused (fence them); same name, different meaning (read the body); gates that `await import()` a module (grep the function name); gates that read source by regex (`DA_XET` paths in `check-windows-nguon.mjs` turn `check:windows` red). Unused TS imports are impossible (`noUnusedLocals`, `noUnusedParameters`).
    - Rule: prove zero callers by a quoted grep before deleting; `app/src-tauri/target/**` and scratch directories are not callers. Scripts still worth keeping move to `engine/bench/` (`do_*.py`) or `app/scripts/` with a `do:*` key; nothing reads from a scratch directory. A present-tense comment about a removed mechanism is the costliest garbage: rewrite it in past tense.
    - Enforced by: none, except `check:i18n:mocoi` for dictionary keys.
31. **Code left after removing a workspace is dead TWICE — prove both.** (1) No outside caller (§C-30 a). (2) Its body calls a module no longer in the tree, so it could not run even with a caller. A test that only names a removed route is not a caller; a parameter nobody passes is dead code.
32. **A check target that no gate names can stay red forever.** A four-space-indented ASCII diagram in a `//!` block compiled as a Rust doctest and kept `cargo test` red for seven builds, hidden among per-target summary lines. Rule: a check runs only if a gate calls it by name; the release runbook is not a gate. Fence diagrams with ```` ```text ````.
33. **"Timeout" is an empty diagnosis — make the silent part talk before guessing.** 0 % CPU fits both "suspended by the OS" and "awaiting a promise that never resolves". Control: run another `.app` gate over code you did not touch; red too ⇒ not your patch. The real hole was a bare `async` `chay()` with no `.catch` and no `unhandledrejection` listener; the page now has three exits, a progress log and a watchdog that names the stuck branch. A patch built on an unmeasured hypothesis is garbage; remove it. The screen-lock ⇒ App Nap ⇒ `het-gio` case (`PHAT-HANH.md` §4) is real, but a symptom match is not a cause match.
34. **Hooks go at the top of the function, never below an early `return`.** React counts hooks by call order; a `useRef` below `if (!dangMo) return null` gives `Rendered more hooks than during the previous render` in dev and `null is not an object (evaluating 'prevState[1]')` in the built app.
36. **A queue whose consumers come and go needs a "who still needs this" register, checked when the job's turn comes, not when it is queued.** Otherwise flipping 40 album pages still renders 40 previews, the visible one last. Never revoke an `objectURL` a consumer still shows; the cache cap saves RAM, a broken image is a visible bug.
41. **With parallel editors, a red gate may be red about the TREE, not the code.** Chrome can load a half-old, half-new tree. Control: copy HEAD over the files YOU changed and rerun; same failure on the same line ⇒ not yours; then restore. Conclude only from a run on a still tree. Same family as `BAY-NATIVE.md` §C-35.
42. **A shared file needs exactly ONE owner.** Parallel lanes that read-edit-write `app/package.json` or `docs/TRANG-THAI.md` silently erase each other's lines (no git conflict). Lanes REPORT their lines (`themVaoPackageJson`, `soDoi`); the coordinator inserts them once. Sign: a gate green by hand that `check:tatca` says does not exist.
45. **At least ONE bench mounts exactly like `main.tsx` (StrictMode, ErrorBoundary, full shell) and asks about PIXELS, not the store.** Benches without StrictMode never run the cleanup pass, where `CanvasSky.tsx`'s `host.replaceChildren()` removed React's DOM layer unseen.
49. **A primitive that accepts `className` pulls it out of `rest` and merges via `cn()`.** In JSX the later attribute wins, so `{...rest}` after `className` REPLACES the base classes, breaking only call sites that pass one (`ContextMenuItem`'s delete row lost `flex`). twMerge keeps caller overrides working.
51. **A callback ref receiving `null` may be a detach-and-reattach (always under StrictMode), not a removal.** `AudioBed` set `muted = true` and removed `src` there, leaving a permanently silent strip.
    - The cleanup branch does only what is harmless if the element returns; state it sets is restored in the attach branch. Enforced by: `check:cut:keotieng` (`<audio>` not `muted` after attach → detach → attach).
    - `catch` must speak; for silence, don't write `catch`. Ungated; known offenders: swallowed `play()` errors in `BangThuocTinhClip.tsx` and `VideoPlayer.tsx`.
    - Media benches (`VideoPlayer` · `AudioBed` · `<video>` · `<audio>` · `createElement('video'|'audio')`) mount under `StrictMode` or carry `KHÔNG StrictMode: <specific reason>` ("no StrictMode"). Do not wrap blindly: render-counting and timing benches would fail falsely. Enforced by: `check:tukiem` item 8 (scans `app/scripts/` and `tukiem/` folders under `app/src/`; no exemption table).
    - Measurement and ledger rules (evidence numbers come from a script; recording a trap is not closing it): §F.
52. **Moving a folder needs a two-way check.** `Demo/` (Boss's photos) is the fixture root of the test suite: code JOINS the path (`ROOT / "Demo" / "Ảnh Raw demo"`) and the corpus `images/real/` holds symlinks into it, so `grep "Demo/"` looks clean. Since 2026-10-06 `Demo/` and the corpus `images/` live outside the checkout: restore each to its original path before running the gates that read it; never repoint code.
    - IN: grep name fragments (`"Demo"`, `Ảnh Raw demo`); `find <repo> -type l` and read `readlink`.
    - OUT: files inside with relative paths (`../…`) shift silently; fix each by a resolution test and recount to 0 broken.
    - Run the gates that read the folder after the move, before committing.
    - Enforced by: none.
53. Keep diagnostics separate from the numbers counted by the test reporter.
54. **A WebGL context belongs to the canvas, not the source URL.** Changing `src` never calls `loseContext()` on a canvas still in the DOM; cleanup frees textures and framebuffers but keeps the rebuild path; `contextlost`/`restored` have listeners.
64. **Every new save-format field goes into `khoaBiet`; the `tsc` error «THIẾU KHOÁ (thêm vào danh sách khoaBiet)» ("missing key") is correct — never cast it away** (HM-KT-04, `app/src/lib/dinhDangLuu.ts`). Open → save preserves unknown fields from newer versions; `khoaBiet<T>()([...])` with `KiemDuKhoa` forces the known-key list to be complete (structural form of `BAY-FAST-CUT.md` §N-octies-4). A known key treated as unknown RESURRECTS values the user deleted. Whitelist readers (`validateCutSettings`…) must also READ the key, or it drops on open. Mapping per Fast Cut type: `WS-FAST-CUT.md` §3.4 rule 3.
65. **Fake unknown-field names in gates and fixtures use the `x_` prefix** (`x_hieuUngToanPhim`, `x_hoaTron`). Roadmap names become real fields later and turn the test red on correct code.
66. **An English i18n key has ONE meaning across the app.** The key is the English sentence (`app/src/lib/i18n.ts`); fragments merge by spread, so a duplicate in another fragment silently overrides (same fragment: `tsc` TS1117). Grep every `app/src/lib/i18n*.ts` first: same meaning ⇒ reuse; different meaning ⇒ change the ENGLISH text (`'Saved version {n}'`), not the translation.
67. **A gate that flakes under load is judged by A/B against the base commit, never by rerunning until green.** Run the same gate at the same time on a `git archive <base commit>` export; the same failure pattern ⇒ pre-existing: record it, don't loosen anything. The `check:cut:tachtieng` §16 flake was a bench bug (fake element without `readyState`, real-time re-priming under a fake clock): §N-septies-3. Same family as §C-41 (contested CPU instead of tree). Choose the audio check that exercises the affected clock, mute or handoff rule.
78. **A DOM or text gate that goes red after a redesign gets a rewritten contract, not a looser one.** Rewrite the expected shape in the test with the reason beside it, and keep every behaviour check. Loosening a threshold to go green breaks §A-11.
> Items 80–84 are the steps of a large multi-lane batch.

80. **Start a large batch with a read-only scout.** It measures or reproduces first and returns a map: data contract, file boundaries, risks.
81. **Split lanes by FILE; each lane owns its files.** A shared file has one owner (§C-42); other lanes write temp files that the owner merges.
82. **A final reviewer judges the MERGED tree, not the lane reports.** Read every lane's diff, rerun the gates and the acceptance, and review the merged tree adversarially: seam bugs pass every lane's leaf gates (items 63–70).
83. **Before compacting Git history, find every gate that reads old commits or tags at run time** (`git show`, `git archive`, tag lookups); compaction deletes what they read.
84. **A new worktree lacks every Git-ignored item** (`icons/*.png`, `Demo/Ảnh Raw demo`, `binaries/*` sidecars, the engine payload). Link or copy each item from the main checkout (`Demo/` must be restored there first, §C-52), never the parent folder, and build the `.app` yard with an APFS copy from the main checkout (`PHAT-HANH-SU-CO.md` §C).

## F · What proves what — and what does not

Exercise the user-facing entry and measure the output at the level that implements it. Record skipped fixtures and inconclusive measurements separately. For visual fidelity, compare real pixels using the same inputs and recipe.

### F-PIN · Three traps of an "idle app cost" meter

1. Include anonymous Vite frames in idle measurements.
2. Count repeating timeouts as well as intervals.
3. Preserve jsdom timer semantics when wrapping globals.

### F-CSS · A bench that does not load CSS measures a different app

1. Load the production stylesheet in layout measurements.
2. Check an applied computed property.
3. Compare the same axis and CSS zoom as the app.

### F-WIN · `WIN=` is the window size, not the viewport — 87 px off

Use the measured WebView viewport for layout thresholds. Window bounds include native chrome.

## I · UI invariants — the easiest part of the app to break

*Other §I items live in `BAY-FAST-CUT.md` · `BAY-RETOUCH.md` (lookup: `BAY-VA-BAT-BIEN.md`).*

7. **Workspace ownership.** The shell owns navigation, common controls and notifications. Media workspaces register their views in `workspace.ts`. Fast Cut engine clients live in `cut/engine/`. Download passes files to Cut through `lib/moTrongFastCut.ts`. `check:boundaries` guards imports and `check:cut:handoff` exercises delivery.
8. **No component picks its own number.** Font sizes come from tokens; spacing follows the 4 px grid (14 / 18 / 28 forbidden); radius and shadow follow declared steps.
   Text tokens have one list, `CO_CHU` in `scripts/check-tokens.mjs` (scale: `LUAT-GIAO-DIEN.md` §A0), guarded by
   `npm run check:tokens`, because Tailwind silently emits nothing for a ghost token such as `text-body-sm`. Declare a new
   token in `index.css` · `ui/cn.ts` · `check-tokens.mjs`. The gate fails only on a token missing from `CO_CHU` (T1); one
   missing from `index.css` or `ui/cn.ts` turns nothing red.

## K · Buffer and cache-key rules — drawn from six bugs of one class in one week

*Other §K items live in `BAY-FAST-CUT.md` · `BAY-NATIVE.md` · `BAY-RETOUCH.md` (lookup: `BAY-VA-BAT-BIEN.md`).*

### K14 · Whole-tree `git stash` is a weapon of mass destruction when several sessions run in parallel

Keep unrelated working-tree edits intact. Use a separate checkout for a historical comparison.

## O · Boss's machine is not a build machine — rules for background work

1. Use real workloads for performance measurements.
2. Bound the lifetime of background measurement processes.
3. Stop processes started by the measurement.
4. Sample machine load when diagnosing UI stalls.
5. Run heavy measurements through `app/scripts/tukiem/nang.sh`.
6. Serialize native measurements on an idle machine.

## N-septies · Five traps of one front-end bug class

Items -1 to -4: **a rule enforced in one place** while later places appeared with no gate. Ask *"how many
things carry this same truth?"* Item -5 is a second shape of the flaky gate in -3.

### N-septies-1 · §A-13 was enforced in one place of fourteen, and `check:pin` was structurally blind

Route idle polling through `moNhip` and check both hidden and visible states.

### N-septies-2 · An unbounded wait also guards the WRITE path of unrelated things

Bound waits for storage or engine readiness. Failed recovery must not overwrite an existing session with empty state.

### N-septies-3 · A randomly red gate — find the nondeterminism, do not add retries

Wait for an observable completion condition. Fix nondeterminism at its source.

### N-septies-4 · `.finally` does not catch rejections, and `void import(…)` is where infrastructure dies silently

Handle rejected promises explicitly, including lazy imports. Cleanup in finally does not consume rejection.

### N-septies-5 · The flaky gate, second shape: two queues in different PHASES of one event loop

Wait for the queue that produces the measured state. Flushing a different event-loop phase can return early.

## Q · Boss decisions for the open-source learning batch

Code cites these as «quyết định N» or "decision N" to give the product reason for a choice. The numbers are a
contract: never renumber; when Boss changes a decision, edit its item in place. Where a decision is implemented,
the code and the owning `WS-*.md` describe the behaviour; open work lives in `TRANG-THAI.md` §4.9. Items marked
*Spent* or *Superseded* keep their number so old citations still resolve.

1. Licences: MIT/Apache code (Compositor, OpenCut, Paperclip, Pixelle-Video) may be copied with its notice added
   (Compositor has no header: copy the MIT block from its `LICENSE`). GPL/AGPL code (RawTherapee, Concat) is only
   studied and rewritten the SKY way; the docstring says «tham khảo <repo> (<licence>) <file>».
2. Audio rules open for this batch's items (HM-FC-06/07/08/17/27/28/35, HM-KT-08, HM-AI-06/08/21) under hard
   conditions: (a) off by default, old behaviour unchanged; (b) do not touch `core/nhacMoc.ts`, the mute/unmute
   rules, `tiengTachSang`, `AUDIO_EDIT_SETTLE_MS`/`AUDIO_RESYNC_SEC` or the `.m4a` extraction path unless the item
   requires it and has a negative-control test; (c) use `check:cut:tachtieng`, `check:cut:hlnhac` or
   `check:cut:daorec` when changing the corresponding audio path; (d) voice cleanup writes a NEW file on the Audio lane and never
   changes the source audio chain.
3. Automatic photo culling ships as suggestions only (closed eyes, blur, wrong exposure): the machine never rejects
   or deletes, and it prefers fewer false alarms. Purple-fringe removal (HM-RT-23) is open.
4. Recipe 7 opened once. The Retouch colour lane is the only owner of the current recipe (constant and recipe table in
   `engine/retouch/params.py`); other work that changes default pixels gates on `pipeline_version >= N` and never
   edits the constant. Old photos keep every bit until the user presses Upgrade.
5. New models and sidecars: nothing is downloaded by agents. Features that need a new model (RVM, local LLM,
   Vietnamese TTS, Real-ESRGAN, Vision …) join the existing model store (Config Hub: download/delete/move) with the
   real URL, size and licence from the model card; the button shows «cần tải model» and leads to Config Hub (no
   fake buttons); Boss downloads. Small Swift sidecars (Vision) are compiled from our own source.
7. Packaging: no lane bumps the version, packages or builds a DMG; the final integration pass decides.
9. `check:i18n:mocoi` excludes `docs/nguon-ngoai` (disposable raw material) from its scan.
10. Overlay order follows the VIEWER: higher in the list means on top in the file. The old «text → image → B-roll»
    rule is dropped.
11. Automatic subtitles stay below every overlay.
12. Cluster C14: applying a motion preset WRITES keyframes into the parameter curve (one source of truth); changing
    the layer length asks «Áp lại».
13. Voice cleanup produces a new file only and never changes the source chain; ducking is not built.
14. 4K proxy: measure first (a stop gate). If it passes, build it picture-only (audio still comes from the source/PCM),
    default disk ceiling 20 GB, LRU cleanup, an off switch in Config Hub. *(Superseded: the preview proxy was closed —
    `TRANG-THAI.md` §7.)*
15. 10-bit: build it, off by default. HDR → BT.709: build it (detect the transfer flag); test with a synthetic HLG clip
    (ffmpeg lavfi with the flag) because the studio has not sent a real clip.
16. Wedding looks: 8 looks (clear Korean, warm vintage, film, milk ivory, peach pink, golden sun, cool green, soft black
    and white), baked to `.cube` with the SKY engine's colour functions; one set shared by both workspaces.
17. New picture effects sit AFTER LUT and adjustment layers and BEFORE text/image overlays.
18. Relinking a source: re-render is accepted; report how many clips are affected.
19. Blurred background fill is optional (default black borders). 9:16 export from 16:9 (face tracking) is a separate
    option; multiple aspect ratios mean two projects.
20. Word-level subtitles: progressive colouring (karaoke) by default, plus «hiện dần»; keep the three system font
    families rule.
21. Edit templates/recap: «mẫu có ô» first; the entry point is in Fast Cut; slots for bride–groom names, date and
    venue; music is chosen each time.
22. LED flicker removal: per-clip option, off by default. Transitions only inside a merged group. Speed ramp is built
    (after frame hold).
23. Video masks: PEOPLE first with the existing selfie model (HM-AI-27); object tracking with SAM later; RVM only
    joins the model store.
24. Black and white: AFTER the LUT in the late finishing step, with sepia and lens filters; the option «áp look cuối
    chuỗi» is off by default.
25. Local adjustment layers: in the Colour tab; saved PER PHOTO (like brush strokes), not carried by presets.
26. RAW: HM-RT-33 measures first; the 16-bit path is built and only activates for real 16-bit/RAW sources; old photos
    do not change.
27. Output sharpening is off by default; the curve mode defaults to «standard» (bit-identical to before the batch).
28. Scopes are a SHARED component (`app/src/components/…`), attached to Retouch first, Fast Cut later if time allows.
29. Additive paste: delta = source photo value − default; phase 2 (edit many selected photos) is built; snapshot
    compares on screen only; EXIF rules have their own UI in Config Hub Retouch.
30. Multi-scale skin smoothing is a NEW option, off by default (does not replace freqsep); ICC soft-proof is built;
    photos with more than 4 faces: only fix HM-AI-24.
31. The Design tab is OPEN (Boss asked for Photoshop-style design with professional layer management): HM-RT-29,
    HM-RT-36, HM-KT-15 and the 11 deferred Photoshop items — layer groups; layer snapping and grid; align to
    selection; inline rename and search box; position-only lock; export one layer to PNG; a separate history panel;
    hand-painted and inverted masks; skew/perspective; «độ mờ» separate from «độ đặc»; inner shadow and bevel.
32. Process and priority rules:
    - 32a — an unfinished export batch at app start: ASK.
    - 32b — orphan processes from a previous run: ASK before killing.
    - 32c — work that looks stuck: WARN only.
    - 32d — priority: preview > Retouch export > Fast Cut render > AI generation > model download; performance gates
      run by hand.
    - 32e — the AI tab composes at original size: agreed, the old path stays for A/B.
    - 32g — AI video made from a client's photo carries an AI label in its metadata (now every generation — `TRANG-THAI.md` §7).
    - 32h — LLM and voice: join the model store, no download; watched folder and batch without opening the app: build
      (HM-KT-21); MCP: no.

Parallel-lane rules that code cites as F.n: F.1 — merge the integration branch into a lane (a separate merge commit that
keeps both sides' intent) before starting new work; F.2 = `BAY-FAST-CUT.md` §C-63; F.3 = `BAY-FAST-CUT.md` §C-70; F.6 = §C-66.
