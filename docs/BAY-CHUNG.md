# Shared rules — invariants, proof and process for every change

> **Last updated:** 2026-10-06.
> **Scope:** rules every agent needs in any area: shared invariants (§A-11…§A-14), recurring pitfalls (§P), cross-cutting conventions (part of §C), what proves what (§F), shared UI invariants (§I-7, §I-8), whole-tree `git stash` (§K14), Boss's machine (§O), front-end bug classes (§N-septies) and Boss's product decisions (§Q).
> **Read it:** before any change — start with §P; §F before claiming a result; §O before running anything long; §Q when code cites «quyết định N».
> **Not here:** image-engine rules → `BAY-RETOUCH.md` · Fast Cut → `BAY-FAST-CUT.md` · installed build, processes, sidecars, long jobs → `BAY-NATIVE.md` · UI styling → `LUAT-GIAO-DIEN.md` · which file holds an ID → `BAY-VA-BAT-BIEN.md`.
> **IDs** never change and are unique across the four rule files; cite path plus ID, e.g. `docs/BAY-CHUNG.md` §P-9.

<!-- muc-luc: generated from the ## / ### headings — rebuild with `node app/scripts/check-so.mjs --mucluc`, do not edit by hand -->
**Contents** — read the section you need, not the whole file. Line numbers: `grep -n '^## \|^### ' docs/BAY-CHUNG.md`

- A · Invariants — break one and the user sees it
- P · Recurring pitfalls
- C · Mandatory conventions
- F · What proves what — and what does not
  - F-PIN · Three traps of an "idle app cost" meter
  - F-CSS · A bench that does not load CSS measures a different app
  - F-WIN · WIN= is the window size, not the viewport — 87 px off
- I · UI invariants — the easiest part of the app to break
- K · Buffer and cache-key rules — drawn from six bugs of one class in one week
  - K14 · Whole-tree git stash is a weapon of mass destruction when several sessions run in p…
- O · Boss's machine is not a build machine — rules for background work
- N-septies · Five traps of one front-end bug class
  - N-septies-1 · §A-13 was enforced in one place of fourteen, and check:pin was structurally…
  - N-septies-2 · An unbounded wait also guards the WRITE path of unrelated things
  - N-septies-3 · A randomly red gate — find the nondeterminism, do not add retries
  - N-septies-4 · .finally does not catch rejections, and void import(…) is where infrastruct…
  - N-septies-5 · The flaky gate, second shape: two queues in different PHASES of one event l…
- Q · Boss decisions for the open-source learning batch
<!-- /muc-luc -->

---

## A · Invariants — break one and the user sees it

*Other §A items live in `BAY-RETOUCH.md` (lookup: `BAY-VA-BAT-BIEN.md`).*

| # | Invariant | What Boss sees if it breaks |
|---|---|---|
| 11 | **Never silently trade one acceptance check for another.** If both cannot pass, stop and report *(standing Boss rule)* | Green checks while the real need was sold |
| 12 | **Change one variable at a time; measure before trusting** *(standing Boss rule)* | Nobody knows which change helped |
| 13 | **Hidden window ⇒ zero ticks.** Polls, `setInterval`, self-rescheduling `setTimeout` and rAF sleep on `document.visibilityState === 'hidden'` and re-query at once when shown (debounced). An unchanged answer is never written to the store. Only exception: the watchdog of a running job (batch-export poll in `useStore`, `ExportDialog`, `galleryXuat`) slows to 15 s instead of sleeping. All ticks go through `moNhip` (`lib/nhipKhiHien.ts`; `msChe: null` = sleep, a number = slow down). Pin: `check:pin` (PIN-02/04/06, PIN-07 inventory) | Battery drain from a hidden app |
| 14 | **A measurement must not feed itself.** `setState` from a `useLayoutEffect` measurement is allowed only when the measurement is independent of what was written; otherwise cap writes per frame and re-measure after paint. "Skip if unchanged" is not a brake. Pin: `check:cut:vonglap` | One missing `min-h-0` ⇒ «Maximum update depth» and a white error screen |

---

## P · Recurring pitfalls

The pitfalls that recur most. Numbers 1–16 are cited from code as §P-N: never renumber; append at the end.

1. **Never `git stash` the whole tree while other sessions run** (§K14): it once erased every session's
   uncommitted work in a minute. Compare old code with `git worktree add`. The hook
   `.claude/hooks/chan-stash-toan-cay.mjs` blocks it for Claude Code (`git stash push -- <file>` still
   works; self-check `--kiem`); Codex does not read hooks, so the rule still applies.
2. **`__pycache__` breaks the codesign seal** (`BAY-NATIVE.md` §K12): running a signed app writes bytecode into the bundle
   and Gatekeeper rejects it on the customer's machine. The shim sets `PYTHONDONTWRITEBYTECODE=1`;
   `make-dmg` cleans and requires codesign to pass. Verify with the command, not "it opened".
3. **A zustand selector that builds an object or array inline crashes Fast Cut in the installed build**
   (React #185). Return a primitive or wrap in `useShallow`; `check:selectors` guards every call. See
   `BAY-FAST-CUT.md` §I-bis item 3.
4. **React portals bubble through the React tree.** Handlers on a portal's React ancestors fire for events
   inside it: a parent's `setPointerCapture` once swallowed a context-menu click, so picking a colour did
   nothing.
5. **`position: fixed` does not escape an ancestor's `zoom`.** The app uses `zoom: var(--ui-zoom)`, so
   pointer-anchored popups divide coordinates by the zoom.
6. **`/usr/bin/python3` and `/usr/bin/strings` are `xcrun` shims** that prompt or fail without Command Line
   Tools. Use the running runtime or real binaries (`/usr/bin/curl`, `/usr/bin/ditto`).
7. **Regex `\b` is useless on strings inside a binary** (no separator bytes). Find a fixed-shape marker,
   then step back to the token.
8. **Adding a second dimension to data means auditing every reader of the old "only one".** Fast Cut's move
   to multiple sources broke `videoDuration`, `probe.video.height` and `isSource` readers. Grep by variable
   name.
9. **A randomly red gate is worse than no gate.** Wait for a stable state before measuring; never loosen
   thresholds or add retries. See §N-septies-3.
10. **A pytest-style file without `__main__` once ran as `python <file>`, asserted nothing and passed.** The
    runner now judges each pytest node (§C-24); a net with a hole is worse than a red one.
11. **jsdom runs no layout** (`getBoundingClientRect()` is 0, nothing scrolls), so a jsdom gate never proves
    a control is inside the window. Use a real browser or the `.app` self-check (`BAY-NATIVE.md` §L-6). See `BAY-FAST-CUT.md` §I-bis item 15
    and item 16; cite exactly «`docs/BAY-FAST-CUT.md` §I-bis item 16», because `check:anchor` does not reliably catch fused forms.
12. **A gate that has never been seen red is not a gate yet** (see `BAY-NATIVE.md` §N5). Break the code on purpose, watch
    the gate fail, and record that control in the commit body. For a gate written with a fix, the control
    is the old code: run the new gate on the base commit in a separate worktree (§P-1) and see it fail.
13. **Boss's machine is not a build machine** (§O). No synthetic load; every background process has an
    owner that stops it; `pgrep` clean at the end of every turn; heavy work goes through the machine lock.
14. **A half fix is worse than none** (`BAY-NATIVE.md` §L-8; also §F-CSS). A feature that crosses N layers is proven on all
    N layers; "the log says success" is not acceptance.
15. **The Fast Cut clip fingerprint** (`BAY-FAST-CUT.md` §K15): a setting missing from `app/src/cut/core/fingerprint.ts` makes
    RENDER report "nothing changed" and keep the old file. Cell count `SO_O` = 24 (gate
    `check:cut:condau`); every `VideoSegment` field declares its door in `SEGMENT_TRUONG_CON_DAU` (`tsc`
    enforces it), next to `RENDER_SETTINGS_DOI_BYTE`. Ask of every effect: does it change output bytes, and
    does it enter the fingerprint by content or by ID?
16. **Docs have been wrong — grep the code before trusting a doc.** When docs and code disagree, the code
    shows what runs, and the doc is corrected in the same change. Also check the history of whatever
    generates a value, not only the file that holds it.

---

## C · Mandatory conventions

*Other §C items live in `BAY-FAST-CUT.md` · `BAY-NATIVE.md` · `BAY-RETOUCH.md` (lookup: `BAY-VA-BAT-BIEN.md`).*

8. **No two sources of truth for one number.** A static table with a mistyped knob name shows a blank row nobody notices, so tables validate themselves AT LOAD and throw. `retouch/registry.py` does this (`ParamSpec` checks `hasattr(EngineTuning, …)`; `constant:`/`literal:` addresses resolve via AST). `service.py` loads it lazily in `_registry_get`, so a bad entry fails only the first `GET /registry` (HTTP 500 naming the fix) and only the Config Hub screen dies. Enforced by: `test_registry.py` (`check:engine:nhanh`), with negative controls for six kinds of bad address.
10. **Read the model card or `LICENSE` before declaring a licence.** "Same source, same licence" has produced wrong entries (MIT declared for non-commercial weights and for the Apache-2.0 `vendor/gpupixel`). Declaring a licence, or that a `GHI-NGUON.md` exists, requires reading the file on disk in the same pass. Enforced by: `check:ghinguon` G-5 (licence cell of `GHI-NGUON.md` vs `LICENSE`) · `test_bat_bien_du_an.py::test_so_giay_phep_model` (`check:engine:nhanh`: every `models/` file has a `MODEL_SPECS` row). Model licence vs model card is a manual read.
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
31. **Code left after removing a workspace is dead TWICE — prove both.** (1) No outside caller (§C-30 a). (2) Its body calls a module no longer in the tree, so it could not run even with a caller. A test that only names a removed route is not a caller; a parameter nobody passes is dead code. Enforced by: none.
32. **A check target that no gate names can stay red forever.** A four-space-indented ASCII diagram in a `//!` block compiled as a Rust doctest and kept `cargo test` red for seven builds, hidden among per-target summary lines. Rule: a check runs only if a gate calls it by name; the release runbook is not a gate. Fence diagrams with ```` ```text ````. Enforced by: `check:rust:doc` (reads SUMMARY lines, not the exit code, which can also mean a registry fetch failure). Engine tests reached only by a full `run_all`: `TRANG-THAI.md` §4.5.
33. **"Timeout" is an empty diagnosis — make the silent part talk before guessing.** 0 % CPU fits both "suspended by the OS" and "awaiting a promise that never resolves". Control: run another `.app` gate over code you did not touch; red too ⇒ not your patch. The real hole was a bare `async` `chay()` with no `.catch` and no `unhandledrejection` listener; the page now has three exits, a progress log and a watchdog that names the stuck branch. A patch built on an unmeasured hypothesis is garbage; remove it. The screen-lock ⇒ App Nap ⇒ `het-gio` case (`PHAT-HANH.md` §4) is real, but a symptom match is not a cause match. Enforced by: none.
34. **Hooks go at the top of the function, never below an early `return`.** React counts hooks by call order; a `useRef` below `if (!dangMo) return null` gives `Rendered more hooks than during the previous render` in dev and `null is not an object (evaluating 'prevState[1]')` in the built app. Enforced by: `check:lint` (`react-hooks/rules-of-hooks` at `error` on `src/**/*.{ts,tsx}`) · `check:album` (behaviour). The lint positive control (`lint-doi-chung.mjs`) proves `exhaustive-deps` only.
36. **A queue whose consumers come and go needs a "who still needs this" register, checked when the job's turn comes, not when it is queued.** Otherwise flipping 40 album pages still renders 40 previews, the visible one last. Never revoke an `objectURL` a consumer still shows; the cache cap saves RAM, a broken image is a visible bug. Enforced by: `check:album` LU-11a/b/c. The album-cell `objectURL` half (`AlbumCell.tsx`) is ungated (`check-album-luong.ts` stubs `URL.revokeObjectURL`); the Fast Cut thumbnail cache has `check:cut:thumbnail`.
41. **With parallel editors, a red gate may be red about the TREE, not the code.** Chrome can load a half-old, half-new tree. Control: copy HEAD over the files YOU changed and rerun; same failure on the same line ⇒ not yours; then restore. Conclude only from a run on a still tree. Same family as `BAY-NATIVE.md` §C-35. Enforced by: none.
42. **A shared file needs exactly ONE owner.** Parallel lanes that read-edit-write `app/package.json` or `docs/TRANG-THAI.md` silently erase each other's lines (no git conflict). Lanes REPORT their lines (`themVaoPackageJson`, `soDoi`); the coordinator inserts them once. Sign: a gate green by hand that `check:tatca` says does not exist. Enforced by: none.
45. **At least ONE bench mounts exactly like `main.tsx` (StrictMode, ErrorBoundary, full shell) and asks about PIXELS, not the store.** Benches without StrictMode never run the cleanup pass, where `CanvasSky.tsx`'s `host.replaceChildren()` removed React's DOM layer unseen. Enforced by: `check:design:covedom` (fails if `main.tsx` drops StrictMode; requires one undo step plus `pxKeo`/`pxSau`) · `check:tukiem` item 8 (§C-51).
49. **A primitive that accepts `className` pulls it out of `rest` and merges via `cn()`.** In JSX the later attribute wins, so `{...rest}` after `className` REPLACES the base classes, breaking only call sites that pass one (`ContextMenuItem`'s delete row lost `flex`). twMerge keeps caller overrides working. Enforced by: `check:tokens` T14 (`className=` followed by `{...rest}` requires the nearest `rest` destructure to extract `className`).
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
53. **A text-checking gate must not let quoted numbers match the test counter.** `check-tatca.mjs` (`demPhep`) takes the LARGEST number followed by «phép» in a gate's output, so `check:so` quoting a doc number inflated the parent total by thousands. `check:so` now puts quoted numbers in «…» and drops the word «phép». Sign: the total jumps while no gate's own number changed. Open risk: any other text gate quoting «N phép» repeats this. Enforced by: none.
54. **A WebGL context belongs to the canvas, not the source URL.** Changing `src` never calls `loseContext()` on a canvas still in the DOM; cleanup frees textures and framebuffers but keeps the rebuild path; `contextlost`/`restored` have listeners. Enforced by: `check:cut:xemtruoc` (live canvas: 0 `loseContext`; detached: 1; `huy()` frees every GPU object) · `check:lutkeo:lop` (`webglcontextlost` is `preventDefault`ed). Several LUT sources in real WKWebView: manual.
64. **Every new save-format field goes into `khoaBiet`; the `tsc` error «THIẾU KHOÁ (thêm vào danh sách khoaBiet)» ("missing key") is correct — never cast it away** (HM-KT-04, `app/src/lib/dinhDangLuu.ts`). Open → save preserves unknown fields from newer versions; `khoaBiet<T>()([...])` with `KiemDuKhoa` forces the known-key list to be complete (structural form of `BAY-FAST-CUT.md` §N-octies-4). A known key treated as unknown RESURRECTS values the user deleted. Whitelist readers (`validateCutSettings`…) must also READ the key, or it drops on open. Mapping per Fast Cut type: `WS-FAST-CUT.md` §3.4 rule 3. Enforced by: `npm run typecheck` · `check:dinhdang` (no resurrection; unknown fields survive at every level).
65. **Fake unknown-field names in gates and fixtures use the `x_` prefix** (`x_hieuUngToanPhim`, `x_hoaTron`). Roadmap names become real fields later and turn the test red on correct code. Enforced by: `check:dinhdang` itself; other gates unchecked.
66. **An English i18n key has ONE meaning across the app.** The key is the English sentence (`app/src/lib/i18n.ts`); fragments merge by spread, so a duplicate in another fragment silently overrides (same fragment: `tsc` TS1117). Grep every `app/src/lib/i18n*.ts` first: same meaning ⇒ reuse; different meaning ⇒ change the ENGLISH text (`'Saved version {n}'`), not the translation. Enforced by: `tsc` · the `check:i18n` step `check-i18n-vacham.ts` (threshold 0).
67. **A gate that flakes under load is judged by A/B against the base commit, never by rerunning until green.** Run the same gate at the same time on a `git archive <base commit>` export; the same failure pattern ⇒ pre-existing: record it, don't loosen anything. The `check:cut:tachtieng` §16 flake was a bench bug (fake element without `readyState`, real-time re-priming under a fake clock): §N-septies-3. Same family as §C-41 (contested CPU instead of tree). The three audio gates must be green after any timeline or audio change. Enforced by: none (procedure).
78. **A DOM or text gate that goes red after a redesign gets a rewritten contract, not a looser one.** Rewrite the expected shape in the test with the reason beside it, and keep every behaviour check. Loosening a threshold to go green breaks §A-11. Enforced by: none.
> Items 80–84 are the steps of a large multi-lane batch.

80. **Start a large batch with a read-only scout.** It measures or reproduces first and returns a map: data contract, file boundaries, risks. Enforced by: none.
81. **Split lanes by FILE; each lane owns its files.** A shared file has one owner (§C-42); other lanes write temp files that the owner merges. Enforced by: none.
82. **A final reviewer judges the MERGED tree, not the lane reports.** Read every lane's diff, rerun the gates and the acceptance, and review the merged tree adversarially: seam bugs pass every lane's leaf gates (items 63–70). Enforced by: none.
83. **Before compacting Git history, find every gate that reads old commits or tags at run time** (`git show`, `git archive`, tag lookups); compaction deletes what they read. Enforced by: none.
84. **A new worktree lacks every Git-ignored item** (`icons/*.png`, `Demo/Ảnh Raw demo`, `binaries/*` sidecars, the engine payload). Link or copy each item from the main checkout (`Demo/` must be restored there first, §C-52), never the parent folder, and build the `.app` yard with an APFS copy from the main checkout (`PHAT-HANH-SU-CO.md` §C). Enforced by: none.

---

## F · What proves what — and what does not

- **A green project-invariant suite does not prove the geometry.** `engine/tests/test_bat_bien_du_an.py` (`check:engine:nhanh`) checks ranges, data safety, schema and model loading, not mesh folding; preview-vs-export parity is `check:motcua`. A test that cannot fail is worse than none (zero denominator · empty set · vanished item), and a "PASS" line covers only what the suite checks.
- **Small samples lie.** 2 images × 8 combinations (~5 % of the space) passed while the full 340 cases had 128 crashes.
- **A high confidence score is not quality.** A light touch on the cheek puts the outline 8–11 % of face width off while the score says 0.98. Never write "if confidence > 0.9, trust the outline".
- **File exists + suite green ≠ done.** A whole feature group once had no caller. Acceptance starts from the user's
  action, not the function: grep back from the function to its callers, up to a button or a key.
- **A test that skips on missing data is a zero test, and it stays green.** Missing data must FAIL, or the data must be in git. The "no image"/"no face" branches are loud `pytest.FAIL`s that fall back to `engine/tests/fixtures/mat_pd.jpg` (public-domain NASA portrait; `lay_mat_pd.py` rebuilds it and exits 1 on tampering; source and licence in `fixtures/NGUON.md`). Thresholds tied to that image carry real negative controls (a +2 contrast error on the GPU path must fail). Known exception: `test_lut_keo.py` still skips when the vendor LUT under `vendor/luts/` (not in git) is missing.
  → Cut: a TOTAL line that sums only the cases that opened makes a partial run look complete. Read each case's header before quoting a multi-scene gate.
  → Rust: several `cut.rs` tests, including the placeholders of `BAY-FAST-CUT.md` §I-bis items 6 and 10, `return` early without ffmpeg and `cargo test` counts them as passed. No `check:*` runs them.
- **A wrong image set turns every number into a false-alarm measurement.** Wrinkle tuning on young faces measured Frangi false positives (fringe hair, the jaw line); use faces with real wrinkles.
- **`grep` fails silently on a built bundle** (minified lines are too long). Use `node -e 'require("fs").readFileSync(f,"utf8").includes(s)'`; the installer string check below needs this for the minified webview.
- **A `#[test]` comparing two constants is dead code** (and `cargo clippy -- -D warnings` flags it). Assert at compile time (`const _: () = assert!(…);`, as `tukiem.rs` does for `HAN_MAC_DINH_GIAY`) and test the real path (`han_giay()`: junk values such as `"0"` or `"-5"` cannot pull the timeout to 0).
- **A synthetic `element.click()` does not move focus**, so a shortcut harness built on it reports false negatives (key events land in the parent document). Use `Input.dispatchMouseEvent` with real coordinates and follow the real keyboard path, including focus.
- **Suspect a zero reading first.** Pair it with controls: one case must read 0 and another must not.
- **Hash preview-frame bytes only after `lamaPending` = false.** The first preview of a new image is a temporary inpaint (Telea) while LaMa runs. `test_duyet_sao_xuat_vay.py` guards that a settled frame ≡ the export at the same size.
- **The request-thread clock does not see pool work.** Meta `msCpu` = `time.thread_time()` of the request thread and excludes `core.POOL` (`pmap`) and OpenCV threads, so "`msCpu` ≪ `msRender` ⇒ lock/GIL wait" is wrong when a frame runs parallel bands. Use `msCpuTT` (process CPU) + 4 ms stack samples (`RETOUCH_VET_KHUNG`). Changing `sys.setswitchinterval` disproves nothing about the GIL.
- **Comments can describe a plan, not the running code.** Re-read the code before trusting a comment.
- **The four `BCPP_*` studio images are one kind of image** (same studio, same camera), and `test_reshape_regression` tiers 1–2 (`check:reshape:hoiquy`, `load_studio`: the first four `*.JPG`) score only them. Re-measure on the 50 `demo_train_*` images or the corpus (`engine/bench/corpus/`, baseline in `WS-RETOUCH.md` §4.2). Synthetic images test robustness, not correctness.
- **A published error can be below the measurement's own noise floor.** Write "outline error 1.3 % with a 2.0 % mirror floor", not "1.3 %".
- **Every timing on this machine is a floor** (background load 5–10). Record the load with each measurement.
- **Seconds from back-to-back runs cannot rank speed** (identical work went 297.6 → 225.0 s within one session). Run old↔new pairs back to back, re-measure the old baseline at the end, and record the run least favourable to the new one. Prefer one build with a runtime A/B switch, and discard numbers taken under load.
- **`test_mask_robustness` exiting 1 is normal.** It is a characterisation suite; through `run_all`/pytest only three checks are pass/fail: the harness completes · invariant 1 (empty preset Δ = 0) · invariant 4 (degenerate input).
- **A gate on an intermediate state says nothing about the delivered image.** `test_reshape_fold.py` gates only `final`/`quad` (the delivered mapping); `raw` (before protection and fence) is printed, not gated.
- **Callback timing in a hidden tab is wrong.** Browsers throttle it to 1 Hz, a fake ~1000 ms floor; measure synchronously.
- **Withdraw a number that cannot be reproduced.** Keep the lesson, drop the number.
- **Trap evidence counts come from a script that strips comments and prints names — and after recording a trap, grep the whole repo for the pattern.** Hand counts with `grep` were wrong twice. Recording a trap is not closing it.
- **An installer that builds and runs does not prove it contains the new code** (`engine-payload/` is a copy made by `dong-goi-engine.sh`). `beforeBuildCommand` runs `scripts/check-engine-payload.mjs`, which compares the `sha256` of every copied file pair and blocks the build on drift — do not remove it. Verify an installer by finding a string of the newest feature in it, not by "it opens".
- **"Opens with `open` from Terminal" does not prove "a user can double-click it".** Tauri silently skips signing without an identity (Finder error -36). Three locks, do not remove: `tauri.conf.json` `signingIdentity` = `-` (ad-hoc signing) · `make-dmg.sh` runs `codesign -v --deep --strict` on the app going into the DMG · `check:bundle` re-runs on the build.
- **A slider test proves a monotonic effect over the whole range, not "an effect at 100".** Half the range can still be
  silent. Sample several steps (25 → 50 → 100) through the real `pipeline.apply` and require each to be stronger
  (`test_makeup_wave4.py::test_w1b_effect_grows_monotonically`; `test_makeup_eyeliner.py::test_8_monotonic`, `check:keomat`).
- **Measure Boss's real workload** (his recipe, the packaged engine). A bug seen "only on 4K" is a symptom: measure the
  sample's properties to find the responsible layer. When a bench check is red, read the bench source before changing the app.
- **Read a column's definition before concluding** (frames returned ≠ frames requested), and re-measure a brief's numbers
  over the full range. Suspiciously regular or bimodal numbers may be the driver's polling rhythm, not the app.
- **Background work that publishes an object before it is usable leaves a door open.** Ask who can see it half-done.
- **A few clean runs of a flaky bug are not evidence.** Build a deterministic case from real action sequences, or force
  the condition (§N-septies-3).
- **A covered window or a hidden page is not "environment" by default.** Check `CGWindowList` (as `tukiem.rs` does) before
  reporting ⊘; for a hang jsdom cannot reproduce, read WebKit's `log show` (`_nguoilai.mjs`) before guessing at JS. A check
  whose premise is missing reports ⊘, never a fake green, and keeps one arm with a real stimulus.

### F-PIN · Three traps of an "idle app cost" meter

The meter is `app/scripts/retouch/do-pin.ts`; the gate is `check:pin`. Its first runs printed all zeros because the meter was
blind — an error that lies in the comfortable direction.

1. **Filtering stack frames by `src/` removes everything:** under `run-vite.mjs` app frames read `<anonymous>:line:col` and
   contain vite's `node_modules`. Match the `<anonymous>:d:c` suffix first. `<anonymous>` appears only when the vite root path
   contains a space (V8 ignores a `//# sourceURL` with whitespace; Boss's repo is under «App SKY Engine»), so `laKhungApp` in
   `do-pin.ts` accepts both frame shapes. Locked by `check:pin` PIN-00.
2. **Counting `setInterval` misses self-rescheduling `setTimeout` loops** (`/health`); count callback runs and pending timers.
   Locked by `check:pin` PIN-00.
3. **Wrapping the global `setTimeout` and forwarding to jsdom's `window.setTimeout` overflows the stack.** Locked: a crash fails `check:pin`.

**Rule:** a meter that prints zero must first prove it can bark. PIN-00 plants a `setInterval`, a `setTimeout` chain and a rAF
loop and requires all three to be caught.

- **The measurement window must be longer than the slowest beat:** a 4 s window never sees a 30 s poll, so `do:pin` keeps a 35 s window.

### F-CSS · A bench that does not load CSS measures a different app

`app/scripts/retouch/chrome/ban-can.tsx` renders the real `<App>` in Chrome. Without `src/index.css` every Tailwind class is
inert, and the bench once reported a crash the real app did not have.

> **Rule:** before trusting a layout-related number from a bench, check that it loads the app's stylesheets. Without them,
> commit counts and store lock logs remain usable; DOM touches, dropped frames, input latency and "this stutters" do not.

Fixed, and the rule stands: `ban-can.tsx` imports `src/index.css`, `tuKiemCSS()` throws when it is not live, and
`check:bancan` reads `main.tsx` and requires the bench to import every stylesheet the app imports. Traps from building that
gate (a check that reads text, not code):
1. A commented-out `import '…css'` still matched. Locked: `check-ban-can.mjs` strips comments first.
2. The matched string sat in `tuKiemCSS`'s own error message. Locked: the pattern is anchored `^…$`.
3. `getComputedStyle(el).overflow` changes form between Chrome versions. Locked: the gate asks `overflowX`.

> A negative control that has not been run is not a negative control.

### F-WIN · `WIN=` is the window size, not the viewport — 87 px off

`--headless=new` keeps a browser-frame strip: `WIN=1512,945` gives `innerHeight` 858, `WIN=1280,800` gives 713.

> **Rule:** record the viewport (`innerWidth×innerHeight`), not the window size; the bench prints it in the
> `· hinh-hoc-fastcut` row. A shape measured at two sizes (viewport 1512×858 ⇒ 1436×220, 1512×945 ⇒ 1436×307) is stronger
> evidence than one.

---

## I · UI invariants — the easiest part of the app to break

*Other §I items live in `BAY-FAST-CUT.md` · `BAY-RETOUCH.md` (lookup: `BAY-VA-BAT-BIEN.md`).*

7. **The app shell is shared with FastCut::Engine** (Header, `HeaderViewControls`, `components/ui/`, `index.css`, Control Center, toast tray); Retouch-only code lives under Retouch, Cut-only code under `src/cut/`. Cut touches host stores only through `src/cut/host.ts` (except the `src/cut/tukiem/*` benches), but imports many shared modules, and a few shared modules import Cut (`ControlCenter` → `cut/hooks/useDialogKeys`, `lib/phimTat` → `cut/shortcuts`). No gate guards the import boundary. Each workspace has its own body; Cut does not live inside `Shell` (`WS-FAST-CUT.md`).
8. **No component picks its own number.** Font sizes come from tokens; spacing follows the 4 px grid (14 / 18 / 28 forbidden); radius and shadow follow declared steps.
   Text tokens have one list, `CO_CHU` in `scripts/check-tokens.mjs` (scale: `LUAT-GIAO-DIEN.md` §A0), guarded by
   `npm run check:tokens`, because Tailwind silently emits nothing for a ghost token such as `text-body-sm`. Declare a new
   token in `index.css` · `ui/cn.ts` · `check-tokens.mjs`. The gate fails only on a token missing from `CO_CHU` (T1); one
   missing from `index.css` or `ui/cn.ts` turns nothing red.

---

## K · Buffer and cache-key rules — drawn from six bugs of one class in one week

*Other §K items live in `BAY-FAST-CUT.md` · `BAY-NATIVE.md` · `BAY-RETOUCH.md` (lookup: `BAY-VA-BAT-BIEN.md`).*

### K14 · Whole-tree `git stash` is a weapon of mass destruction when several sessions run in parallel

With other sessions editing the same tree, a stash/pop removes everyone's uncommitted work at once, and a
narrow `git checkout -- <file>` once erased another lane's uncommitted test cases.

RULES:
1. On a shared tree with other sessions running, never use `git stash`, `git checkout -- .`,
   `git checkout -- <file>`, `git restore`, `git clean` or `git reset --hard`. Check first:
   `ps aux | grep -c "[c]laude"` above 1 ⇒ assume others are running.
2. Compare with old code elsewhere: `git worktree add <scratchpad> <ref>` or
   `git archive <ref> | tar -x -C <scratchpad>`.
3. For your own before/after: `git stash push -- <the files you edited>`, never bare.
4. Before any whole-tree operation, commit a safety checkpoint.

- To undo your own edit to one file, copy it outside the tree before editing and copy it back.
- If work was lost, try `git fsck --lost-found` and `git show <sha>:<path>` on a dangling commit, then run
  that file's gate. This is luck, not a fallback: `git gc` removes dangling commits.

---

## O · Boss's machine is not a build machine — rules for background work

**Boss's machine is the studio's production machine** (Chrome, Finder, client photo software). A job that
takes eight cores does not just skew numbers; it ruins the working session of the person the app is for.

**Why:** eight fake-load loops once outlived an interrupted chain whose `kill` came last, and ate ~800 % CPU
for 12 hours; every speed number of that day was void, and Boss found it, not a tool.

1. **No fake load from background loops.** No `while :; do :; done &`, no `yes > /dev/null &`, no `stress`.
   Test stability under load by **counting work** (renders, React commits, requests), as
   `check:cut:congviec` and `check:muot` do.
2. **An unavoidable background process must end itself.** Use `timeout 60 …` or `( sleep 60; kill $$ ) &`
   inside it. **Never put cleanup at the end of a chain**: an interrupted command must leave a clean
   machine, not a promise to clean.
3. **Every process you start is closed by you.** At the end of the turn confirm with `pgrep` that each
   long-lived process (build, render, generate, dev server) and its children are gone. The app has
   `RunEvent::Exit` to kill its children; a terminal session must kill its own.
4. **"The app is slow" ⇒ check machine load before code:** `uptime` and `ps aux | sort -k3 -rn | head`.
5. **Heavy work goes through the machine lock, one job at a time:**
   `app/scripts/tukiem/nang.sh <label> <max-seconds> -- <command…>` for native builds and measurements,
   model inference and heavy image suites. The lock (`/tmp/sky-viec-nang.lock`) is released on every exit
   path, the command is killed at its cap, a lock whose owner is dead is cleared, and a waiter gives up
   after 90 minutes.
6. **Native measuring runs wait for an idle machine:** `app/scripts/tukiem/cho-ranh.sh` waits for no
   keyboard or mouse input **and** an unlocked screen (`BAY-NATIVE.md` §L-13); a Chrome video wake lock raises the wait to
   60 minutes idle. The allow flag `/private/tmp/sky-cho-ranh-boss-cho-phep` (valid 3 hours) is set only on
   Boss's order in chat. The ban flag `/private/tmp/sky-cho-ranh-boss-cam` makes it exit without running;
   record the skipped run as debt.

---

## N-septies · Five traps of one front-end bug class

Items -1 to -4: **a rule enforced in one place** while later places appeared with no gate. Ask *"how many
things carry this same truth?"* Item -5 is a second shape of the flaky gate in -3.

### N-septies-1 · §A-13 was enforced in one place of fourteen, and `check:pin` was structurally blind

§A-13 ("hidden window ⇒ 0 ticks") was honoured by 1 of 14 `setInterval` sites (count with comments
stripped). `check:pin` PIN-01…PIN-05 measure only an **idle** app, and every `setInterval` exists only while
work runs, so the gate never saw them. PIN-06 measures a hidden window with a `<ProgressAsymptote>` running:
0 ticks, with the positive control "visible window still ticks" (10 Hz).

Fixed at the root: `src/lib/nhipKhiHien.ts` (`moNhip`) + `src/hooks/useNhipKhiHien.ts`. **Misclassifying is
worse than the bug:**

| Class | Who | Why |
|---|---|---|
| **Sleep** (`msChe: null`) | Display-only clocks: `ProgressAsymptote` · `ExportDialog` (`now`) · `AiPanel` · `PortraitPanel` · `BangNhac` · `BulkRenderModal` · `VideoPlayer` (diagnostics) · `useDongHoLuot` | Marks are absolute (`since`/`startedAt`/`genStartedAt`); they catch up in one tick |
| **Stretch 1 s → 15 s** (`msChe: 15_000`) | Watchers: `useStore.jobPoll` · `ExportDialog.pollRef` · `galleryXuat` | The only loops that learn a batch finished, failed or saw an engine restart; sleeping would freeze correct work |
| **Exempt** | `LiquifyOverlay` (its `Flow` clock stamps the image) · `cut/tukiem/doPB` + `doTocDo` (tick-counting benches) · `cut/tukiem/doHieuSuat` (fixed-rate samplers) · `nhipKhiHien.ts` itself | Reasons declared in `MIEN` of `scripts/retouch/kiem-ke-nhip.ts` |

**Do not "tighten" `POLL_MISS_LIMIT`.** It counts attempts, so at 15 s it means ~75 s without an answer. That
errs safe: `failLostContact()` is an exit for someone watching, nobody watches a hidden window, and on
reappearing `moNhip` polls at once. Counting time would fail healthy batches.

> Rule: **an invariant is worth as many places as enforce it.** A new invariant comes with an inventory check
> in the same change: `check:pin` PIN-07 scans `app/src` (comments stripped) and requires each `setInterval`
> to use the shared handle or be listed in `MIEN` with a reason. Its red control uses a fake inventory, never
> a junk file in `src/`. `check:pin` is a leaf of `check:tatca`, so a red PIN-07 stays silent until
> something runs it.

### N-septies-2 · An unbounded wait also guards the WRITE path of unrelated things

`whenEngineReady()` had no timeout, and its promise also gated writes:

```
restoreRetouchSession() hangs ⇒ .finally(markRetouchRestored) never runs
                              ⇒ retouchRestoreDone never resolves
                              ⇒ buoiChupPersist stalls just BEFORE `daNap = true`
                              ⇒ scheduleSave() starts with `if (!daNap) return;`
```

With the engine down (the case SH-12 and the «Khởi động lại engine» (restart engine) button exist for), Shoot
ledger edits and Design documents were silently never saved.

Contract: cap **35 s** (`TRAN_CHO_ENGINE_MS`) = Rust `READY_TIMEOUT` 30 s (`lib.rs`) + 5 s. Shorter falsely
reports a slow-starting engine offline; longer keeps the write gate closed while `napBuoiChup(doc)` will
overwrite edits. On timeout it does **not** build images (`loadThumbs` would mark the batch `unreadable`); it
only runs `.finally` to open the gate, with a toast. Gate: `check:chotphien` reads the cap from `useStore.ts`;
CP-9 requires the TS cap ≥ `READY_TIMEOUT`; CHOT-00 rebuilds the old `whenEngineReady` every run and requires
the bench to report "hangs".

> Rule: **an unbounded `await` is a lock; ask which other doors it guards**, and count who awaits it before
> trusting the inline justification.

### N-septies-3 · A randomly red gate — find the nondeterminism, do not add retries

`check:uxui` failed 1 run in 14 ("8 ✗") and would not reproduce. Reading for nondeterministic sources
(Map/Set order, `Date.now`, `Math.random`, jsdom layout, directory order, parallel processes) found two fixed
`setTimeout`s (UX-06, UX-09) standing in for "has the state arrived"; exactly 8 assertions depended on them.
**A buffer an assertion depends on is a timing in disguise.** Fix: `choDen(act, dieuKien, tran)` waits for
the target state (cap 5 s) and fails with «HẾT TRẦN» (cap exceeded) on timeout. The proof is structural,
not reruns: 40 green runs cannot rule out a 7 % failure.

> Rule: **fix a flaky gate by finding the bet on the clock** and replacing it with a bounded state
> condition. Never retries, never "rerun until green" (§P-9).

Recurrence: `check:cut:tachtieng` §16 (a fake video element without `readyState`); fixed in the bench only.

### N-septies-4 · `.finally` does not catch rejections, and `void import(…)` is where infrastructure dies silently

`void import('./designSessionPersist').then(…)` started Design autosave with no `.catch`. A stale chunk hash
after an update (WKWebView keeps the old module cache) rejected it; `telemetryKhoiDong` logged the
`unhandledrejection`, the screen said nothing, and no stroke was saved again. Beside it,
`void restoreRetouchSession().finally(markRetouchRestored)`: **`.finally` re-throws**.

Both are closed, as is the `Header.tsx` `service-failed`/`service-restarted` listener (it writes to the
incident log, not a toast: a broken `@tauri-apps/api/event` means the whole Tauri API is broken). Dynamic
imports after the `?kichban=` branch of `src/main.tsx` run only in self-tests, which fail on their own.

> Rule: **every `void <promise>()` that starts infrastructure must speak on failure**; `.finally` does not
> count. Silence needs an inline reason (§C item 51).

### N-septies-5 · The flaky gate, second shape: two queues in different PHASES of one event loop

`check:clip` failed intermittently on varying cases. Cause in the bench: the fake `Image` fires `onload` via
`setTimeout(fn, 0)` (timers phase) while React 19's `await act(…)` flushes via `setImmediate` (check phase);
under load their order flips. A harness that delays each `setTimeout 0` by 3 ms reproduced it on demand.
Fix: "image loaded" is a step the test case calls, not a timer it waits for.

> Rule: **two things scheduled in different phases of one event loop are a bet on the clock** even with no
> ms value in the code (`setTimeout`, `setImmediate` and microtasks are separate queues). In a React bench,
> whatever an assertion depends on is triggered by the test case.

Recurrence: `check:cut:stage` (a subtitle rAF tick inside `act`); fixed in the bench by clearing the draw log
before `act` and waiting on a condition.

---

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
   requires it and has a negative-control test; (c) `check:cut:tachtieng`, `check:cut:hlnhac` and
   `check:cut:daorec` stay green after every touch; (d) voice cleanup writes a NEW file on the Audio lane and never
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
6. N12 acceptance runs in parallel. *(Spent.)*
7. Packaging: no lane bumps the version, packages or builds a DMG; the final integration pass decides.
8. All priority changes and the resolution of the duplicate clusters C1–C19 are accepted. *(Spent.)*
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
    - 32f — MiniMax scene continuation and an overnight queue: build them; a failed item does not stop the queue.
    - 32g — AI video made from a client's photo carries an AI label in its metadata (now every generation — `TRANG-THAI.md` §7).
    - 32h — LLM and voice: join the model store, no download; watched folder and batch without opening the app: build
      (HM-KT-21); MCP: no.

Parallel-lane rules that code cites as F.n: F.1 — merge the integration branch into a lane (a separate merge commit that
keeps both sides' intent) before starting new work; F.2 = `BAY-FAST-CUT.md` §C-63; F.3 = `BAY-FAST-CUT.md` §C-70; F.6 = §C-66.
