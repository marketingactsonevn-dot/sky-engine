# Native and runtime rules — installed build, processes, sidecars and long jobs

## B · Traps that have fired once

*Other §B items live in `BAY-RETOUCH.md` (lookup: `BAY-VA-BAT-BIEN.md`).*

**Child-process lifecycle**

37. **The engine's lifeline to its parent is a pipe, not a signal handler.** The launchers
    (`app/scripts/dev.mjs`; `app/src-tauri/src/lib.rs`, write end kept in `Child`, not `take`n) give the
    engine a stdin pipe and `--parent-watch`; EOF means the parent died, even by SIGKILL (an orphan once
    held 8.7 GB and port 8910). The flag is off by default (`nohup … &` has `/dev/null` stdin). Locked:
    `check:rust:khuon` RK-04 + `test_tu_tat_theo_cha.py`.
38. **Register all three shutdown nets before `RETOUCH_SERVICE_READY`:** pipe EOF · `SIGTERM` →
    `_shutdown_soon` · `os._exit(0)` after `server_close()`.
39. **Exit with `os._exit(0)`** (one door: `service.serve` finally); CPython finalization can SIGABRT
    (rc −6) while a daemon thread is inside a C extension. UNVERIFIED: the TERM-right-after-READY case has
    no test, and `test_tu_tat_theo_cha.py` would catch a revert only intermittently.
40. **After the pipe breaks, `print`/`flush` throws `BrokenPipeError`.** Output goes through `nhatky.log`
    (swallows `OSError`); the only bare `print` is the READY line. Shut down before logging. UNVERIFIED: no
    broken-pipe test (`test_tu_tat_theo_cha.py` drains stdout).
41. **Vite runs inside `dev.mjs` (`createServer()`), not as a child**, so nothing is left to orphan.
    Separate vite: `npm run dev:ui`.

## C · Mandatory conventions

*Other §C items live in `BAY-CHUNG.md` · `BAY-FAST-CUT.md` · `BAY-RETOUCH.md` (lookup: `BAY-VA-BAT-BIEN.md`).*

1. **The Python engine does not hot-reload.** After editing any `.py`, restart the engine (Control Center button «Khởi động lại engine», "Restart engine"), or the screen keeps running old code.
21. **The launcher holds the stdin pipe AND the engine runs with `--parent-watch` — both, or it does not count.** Every path that spawns the engine keeps both; a manual run passes no flag. Reason: §B (child-process lifecycle).
25. **Every installed build gets a NEW number; a forgotten bump stops the build** (Boss order; `app/scripts/make-dmg.sh`). Name: `SKY Engine <X.Y>.dmg`. Run `node app/scripts/phien-ban.mjs --minor` BEFORE building; the minor number runs 0–9 and then rolls over (x.9 → (x+1).0, never x.10). Overwriting a .dmg loses the build clients hold and `updates.json` points to. `check:version` (first step of `check:bundle`) blocks when the six version sites disagree (`package.json` · `tauri.conf.json` · `Cargo.toml` · `Cargo.lock` · `service.py` · `phienBan.ts`); a deliberate same-number rebuild needs `GHI_DE_BAN_CU=1`. Build time is read from the binary's build stamp and `/health.build`, never from the file name. The app version is separate from the release sequence (`KY_DANH_SO` epoch + `seq`) and from the Retouch recipe version: `PHAT-HANH.md` §5-bis.
35. **Two `vite` processes sharing one cache turn an unrelated gate red** (`504 Outdated Optimize Dep`, React loaded twice, gate times out). Sign of a false red: a timeout, green when rerun alone. Locked by structure: `vite.config.ts` reads `cacheDir: process.env.SKY_VITE_CACHE`; bench drivers use `scripts/vite-ban-do.mjs` (`.vite-lai-<port>`), jsdom gates `scripts/retouch/run-vite.mjs` (`.vite-gate`); Boss's dev build keeps the default cache. Still stop ad-hoc preview servers before running gates.
38. **A native event listener needs an `isTauri()` guard.** Outside the Tauri shell `listen` throws inside an unhandled Promise: Node dies, the browser swallows it. Outside the shell a listener returns an empty unsubscribe function (`download/engine/native.ts`: `onDownloadProgress`, `onYtdlpUpdateProgress`).
39. **A measurement inside an unpainted window measures the window.** `.app` self-test mode shows no window, and WKWebView then suspends `requestAnimationFrame` and `requestVideoFrameCallback`, so zero counts describe the environment. Rule (general): every measurement carries a POSITIVE CONTROL in the same run (here: change `videoScale`, recount commits; 0 ⇒ discard the run). A `setInterval` counter next to the rAF counter exposes an unpainted window. JS control-flow questions are better measured in Chrome `--headless=new`; keep the `.app` for WKWebView questions (§L, `BAY-CHUNG.md` §F). Headless Chrome blocks `video.play()` without a gesture, so `chay-ban-can.mjs` passes `--autoplay-policy=no-user-gesture-required`. Not measured: unpainted vs covered by another window (`TRANG-THAI.md` §5).
40. **`process.exit()` inside `try` skips `finally`.** A leftover symlink in `app/public/` ships inside the installer. Compute the exit code, clean up, then exit (or set `process.exitCode`); clean `public/` at the START of a run too.
44. **A normal browser is not the app.** The dev engine uses a DYNAMIC port learned over Tauri IPC; `127.0.0.1:8910` is only `DEV_FALLBACK` (`app/src/lib/api.ts`), so connection errors there say nothing about the engine. Read the `[engine] … http://127.0.0.1:<port>` line of the `npm run desktop` log and `curl` that port. Tauri IPC (file picker, dialogs, sidecars, drag-and-drop) cannot be measured in a browser; geometry and layout can. Same family as §C-39.
50. **The first run of a freshly built `.app` is throttled — discard its numbers.** macOS verifies a new bundle's signature and throttles the page about tenfold; the result looks like a finding, not a failure. Rule: ① one throwaway warm-up launch before trusting numbers; ② every time-based bench reports its own real cadence (e.g. `soMau` per mark; `mauCuoi` alone has no age). Drivers do not warm up yet: debt N-l in `TRANG-THAI.md`; reading the second run: `PHAT-HANH.md` §4.
74. **Python child processes.** Read the stdin lifeline through `os.read(0, …)`. Keep the pipe open in tests until deliberately simulating parent exit.
79. **Diagnostic export.** Include all rotated engine logs and only supported session formats. Covered by the Rust log-bundle tests.

## L · The installed build is not the dev build — pitfalls that only show outside dev

Common shape: gates green, dev fine, installed build broken, because the gate checked source or loose
binaries instead of what was packaged. `npm run desktop:dmg` runs `check:bundle` right after
`tauri build` (run it by hand for other builds). It runs every sidecar inside the `.app` (L-1, L-2), asks
yt-dlp whether plugins loaded (L-1ter), reruns `check-engine-payload.mjs` on `Contents/Resources/engine`
(L-4) and requires `codesign --deep --strict` to pass (§K12). No gate catches L-3; only `_config_root()`
guards it. From L-5 on, the browser engine changes (dev = Chrome, installed = WKWebView): only measuring
in WKWebView catches those.

### L-1 · `tauri build` re-signs sidecars with hardened runtime — PyInstaller dies

Sign and run each sidecar inside the final bundle. yt-dlp loads its own libraries. Hardened runtime can reject their Team IDs.

### L-1bis · YouTube — every forced yt-dlp client is a fix with an expiry date

Leave yt-dlp client selection at its pinned defaults. Reproduce provider failures with the packaged executable and plugins.

### L-1ter · TikTok — the WAF blocks curl_cffi's TLS fingerprint, not the app

Reproduce on the same TikTok URL using the packaged transport. Check the plugin directory and TLS client before changing queue logic.

### L-1quater · macOS cannot play VP9 — "downloaded but won't open"

For a playable Mac result, probe the actual video codec and transcode VP9 when required. Preserve cancellation during conversion.

### L-1quinquies · "Playlist shape" is not enough to reject a link

Distinguish a single video wrapped in a playlist response from a channel or a true playlist. One queue row downloads one file.

### L-2 · "The file exists" is not "it runs"

Execute the bundled binary and check its output. File presence alone misses loader, permission and entitlement failures.

### L-3 · The bundle is read-only

The signed bundle is read-only. Store preferences, logs, temporary work and external weights in writable application directories.

### L-4 · The engine does not hot-reload, and an old install does not know it is old

Restart Python after changing engine source. Compare the packaged engine and version with the release inputs.

### L-5 · `npm run dev` is Chrome, the installed app is WKWebView — and `<video>` behaves differently

1. Park a video by seeking after metadata arrives.
2. For an edit-list source, request a decodable frame past zero.
3. Judge frame presentation with `requestVideoFrameCallback`.
4. Playback needs complete HTTP Range responses. Use the app media protocol for native video.
5. Keep audio alive on its own PCM context. A second media-element play request can block the first video play.

### L-6 · Self-test mode — measuring inside the signed `.app`, and why a hand-built harness is still "not measured"

Run a selected driver in `app/scripts/tukiem/` with `SKY_APP_PATH` pointing at the signed bundle. Drivers use `SKY_SELFTEST` and disposable profiles.
1. Exercise the user action on the packaged WebView.
2. Distinguish a reproduced failure from a missing fixture.
3. Check canvas readback with the real media protocol.
4. Test the effective CSP through the operation it governs.

### L-7 · The class name generated by `define_class!` is not the struct name — and a stderr line is not error reporting

Check Objective-C class registration and return installation errors to the UI. A stderr message alone leaves a broken drag target looking enabled.

### L-8 · A half fix is worse than no fix — the hook installs, the drop still fails

Trace native drag events from Finder through the hit-tested target to the resulting store action.

### L-9 · `delogo` is GPL — and the ffmpeg on `PATH` is not the one in the `.app`, in both directions

Test the FFmpeg binary inside the bundle for the requested filter. System and packaged builds can expose different filters.

### L-10 · A jsdom gate is not enough to guard audio playback

For a change to audible playback, run the affected native audio scenario on a composited window. Preserve inconclusive results when lag is below the measurement threshold.

### L-11 · One dev server for several sessions — dynamic imports vanish from `.vite/deps` without an error, and one lane breaks another's bench

Give each Vite measurement its own cache directory. Shared dependency optimization can invalidate another session while it is importing modules.

### L-12 · Second example of §L-10 — the `<svg>` box: neither jsdom nor Chrome gates replace the installed build

1. Send pointer input to the actual element at the measured coordinates.
2. Check the resulting brush stroke and undo entry.
3. Use the packaged driver for WebKit-specific SVG hit testing.

### L-13 · Self-test of the `.app` cannot run while the Mac screen is locked — and it returns an empty result, not an error

An unlocked, visible window is needed to measure presentation. A timed-out driver or an empty result does not verify the interaction.

## K · Buffer and cache-key rules — drawn from six bugs of one class in one week

*Other §K items live in `BAY-CHUNG.md` · `BAY-FAST-CUT.md` · `BAY-RETOUCH.md` (lookup: `BAY-VA-BAT-BIEN.md`).*

### K12 · A signed `.app` bundle is read-only — even a smoke test breaks the seal

1. Disable Python bytecode writes in the bundle.
2. Remove generated bytecode during staging and verify the strict signature.
3. Compare the signed app and mounted DMG before reusing a test result.

## N · Six traps of a long-running job with a Stop button

### N1 · The state machine must accept the outcome in every state it can be in

Accept completion and cancellation during preparation as well as execution.

### N2 · A long job's ledger remembers where it writes — never re-read settings at cleanup

Capture the output and temporary paths when admitting a job. Cleanup uses that snapshot.

### N3 · The default location must not be decided by an unrelated question

Choose the default folder by purpose. A failed model lookup must not redirect user output.

### N4 · "No job is running" is the correct answer to Stop, not an error

Stop is idempotent, including when the job has already finished.

### N5 · A mock that speaks a different language from the engine hides dead branches from every gate

Use production event names, payloads and terminal states in mocks.

### N6 · Record the job before the slow work — an early cancel must find a place for its tombstone

Register the job before probing, spawning or awaiting I/O. Stop must be able to cancel it during preparation. Release locks before cleanup or callbacks.
#### N6-bis · The third copy, in JavaScript: the ⌘E batch export

Register the export cancellation token before asynchronous setup. Stop must work between submission and the first job ID.

#### N6-ter · Who owns the progress ledger — the Stop button vanishes while work continues

Keep the progress and cancel owner alive for the full job, including after the originating workspace unmounts.

#### N6-quater · Repo-wide sweep — three export paths, three gaps, one reverse grep

Follow start, cancellation, completion, retry and process exit on the same job identity. Exercise the race between starting the worker and obtaining its process handle.

## N-bis · Three traps of an engine with huge external models

### N-bis-1 · A function that touches the disk inside a test fails per machine, not per code

Inject file presence into pure status tests. Test actual filesystem operations separately with temporary fixtures.

### N-bis-2 · Models never live inside `.app`, and one forbidding gate is not enough

Downloaded weights belong in the configured model store. The basic Python models ship in the engine payload. Check the finished bundle for accidental GGUF or safetensors files.

### N-bis-3 · An in-process bridge keeps context between requests — fast, but it breaks measurement

Measure warm and cold runs separately. Restart the target runtime before measuring a cold run.

## N-ter · Five traps of a long render that failed at the very end

### N-ter-1 · An engine gate that uses the build machine's tools instead of the install's is a lie

Test the bundled FFmpeg and its supported codecs in the installer.

### N-ter-2 · A long job without a log means every failure is investigated from scratch

Record job phase, elapsed time, exit status and a bounded diagnostic tail. Redact user content.

### N-ter-3 · "Percent of the current phase" is a lie shaped like the truth

Derive overall progress from completed work. Show indeterminate progress for unmeasured phases and reserve completion for a successful terminal event.

### N-ter-4 · An engine flag turned on "for looks" can cost a quarter of the run

Measure throughput and quality on representative input before changing engine defaults.

### N-ter-5 · `cp` over a binary that has already run ⇒ macOS kills it, with no error

Stage a rebuilt binary at a new path and replace it atomically before signing.

## N-quater · Four traps of reading engine documentation

### N-quater-1 · A README table column called "Default" is not the program's default

Read executable defaults at the pinned revision.

### N-quater-2 · An engine "ratio" parameter may be a step index, not a decimal

Verify parameter units, ranges and the validation path used by production calls.

### N-quater-3 · A transport cap wider than the engine cap leaves a dead zone

Apply the tightest supported limit at input validation and test both sides of the boundary.

### N-quater-4 · Block on limits you can look up; record, never invent, the ones you cannot

Enforce documented limits. Measure machine-dependent resource ceilings before presenting them as hard limits.
## N-quinque · Five traps of building a sidecar from source

A careful script that reads correctly breaks on its first real run. **A script that has never run is a
draft, not a recipe.**

### N-quinque-1 · macOS `/bin/bash` is **3.2**, and `local a=$1 b=${a…}` leaves `b` EMPTY

Split dependent shell local assignments. macOS Bash 3.2 expands the entire declaration before assigning any local.

### N-quinque-2 · `CMAKE_POLICY_VERSION_MINIMUM` does not rescue `cmake_policy(SET … OLD)`

Check explicit OLD policies when upgrading CMake. Building x265 with AppleClang needs both the policy and compiler match.

### N-quinque-3 · A red test does not mean a broken build — read the error before backing out

Give synthetic HDR fixtures explicit colour metadata before using them to judge a zscale build.

### N-quinque-4 · A "byte-identical" yardstick must prove itself before it counts as evidence

Prove fixture determinism on identical inputs before comparing a changed binary.

### N-quinque-5 · A wildcard `.gitignore` line swallows the very file its comment says to keep

Use git check-ignore and verify the pinned binary and licence are present in a fresh checkout.

## N-sexies · Six traps in the Rust and Python layers

Each item records what could **not** be reproduced: fixing an unreproduced finding opens a new front instead
of closing a trap.

### N-sexies-1 · A size cap guards only the entrance where someone wrote the `if`

Apply size and expansion limits at each input boundary, including archive decoding and actual allocation.

### N-sexies-2 · `panic = "abort"` without a panic hook is the only crash class that leaves no text

Install the panic hook before starting workers so a Rust abort leaves a diagnostic.

### N-sexies-3 · A Tauri command declared as plain `fn` runs on the MAIN thread — and the longest was Cancel

Keep blocking waits and process teardown off the Tauri main thread. The UI must remain responsive during cancel.

### N-sexies-4 · An unmount cleanup must close the GUARD, not just fire an abort

Invalidate the running generation before aborting on unmount. Ignore late progress and results.

### N-sexies-5 · Merging seven copies blinded the gate that counted them

Test the shared implementation and each distinct caller. A count of identical code fragments cannot guard runtime behaviour.

### N-sexies-6 · `kill_group` signalled a group that did not exist

Spawn a process-group leader before signalling its group. Include descendants in Stop and app shutdown.
