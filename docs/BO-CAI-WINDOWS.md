# Windows Installer Plan

> **Last updated:** 2026-10-06.
> **Status: ⏸ DEFERRED by Boss order since 2026-08-24. Not started.** Nobody starts any item here until Boss
> explicitly orders «làm bản Windows» ("build the Windows version"). Parked list: `TRANG-THAI.md` §6. Direction
> already decided for the restart: `USER-CAN-KIEM-TRA-BANG-TAY.md` TAY-A13 (hide MiniMax, bundle embeddable Python).
> This is a plan, not a description of anything that runs. Read it only when the Windows work starts.
> **Blocked on:** a real Windows machine and seven Windows sidecars (§3.2); `app/src-tauri/binaries/` holds only
> `-aarch64-apple-darwin` builds. `sky-h3-bridge` can never have a Windows build (§3.4).
> **Elsewhere:** macOS release → `PHAT-HANH.md` · open debt → `TRANG-THAI.md` · code maps → `WS-FAST-CUT.md`,
> `WS-RETOUCH.md`, `WS-DOWNLOAD.md`.

<!-- muc-luc: generated from the ## / ### headings — rebuild with `node app/scripts/check-so.mjs --mucluc`, do not edit by hand -->
**Contents** — read the section you need, not the whole file. Line numbers: `grep -n '^## \|^### ' docs/BO-CAI-WINDOWS.md`

- 0 · Six things to know before the first command
- 1. Install first on the Windows machine (once, in order)
- 2. Build sequence on Windows — each step says when it is done
  - 2.0 Machine check first
  - 2.1 Code in a short path without spaces
  - 2.2 Engine venv
  - 2.3 Engine tests
  - 2.4 Sidecars
  - 2.5 Engine payload
  - 2.6 Gates
  - 2.7 Installer
- 3. Main work nobody has done — read before typing
  - 3.1 Windows branch for app/dong-goi-engine.sh
  - 3.2 Win-x64 sidecars (names MUST carry the target triple -x86_64-pc-windows-msvc.exe)
  - 3.3 yt-dlp plugins (TikTok) — cannot reach the Windows build yet
  - 3.4 MiniMax / h3-metal — the one thing that cannot exist on Windows
- 4. Python for Windows users (the equivalent of «CAI PYTHON 3.12.pkg» in the DMG)
- 5. Known pitfalls — the most important section
- 6. Final checklist — before giving the installer to anyone
- 7 · Prompt for the Claude session on the Windows machine
  - A · Preparation before pasting the prompt (once)
  - B · Prompt — copy from here
  - C · After the Windows side finishes
<!-- /muc-luc -->

Reader: a Claude session or engineer on a clean Windows machine. Verify each claim by grepping the code.

**The app.** Tauri 2 (Rust) + React 19 + a Python 3.12 engine + eight `bundle.externalBin` sidecars (ffmpeg ·
ffprobe · yt-dlp · deno · whisper-cli · sd-cli · llama-server · sky-h3-bridge). Workspaces: Retouch, Fast Cut,
Download, MiniMax (MiniMax cannot run on Windows — §3.4). The Windows target is an **NSIS installer**.
`tauri.conf.json` already declares `bundle.windows`: WebView2 `downloadBootstrapper` and
`nsis.installMode: currentUser` (no admin rights; the app lives under `%LocalAppData%`, so a user name with
Vietnamese diacritics must work — 5.1). `bundle.targets` stays `["app"]`; pass `--bundles nsis` at build time.

## 0 · Six things to know before the first command

1. **MiniMax cannot run on Windows.** `h3-metal` is C on Apple Metal / MetalPerformanceShadersGraph / Accelerate
   (`app/native/h3-bridge/Makefile`). The Windows build has three workspaces and hides the MiniMax tab (§3.4).
2. **The earliest blocker: `bundle.externalBin` lists `binaries/sky-h3-bridge`.** Tauri needs a file with the host
   target triple for every entry; the Windows one cannot exist, so `tauri build` stops before compiling any Rust,
   with an error that never mentions Metal. Remove it and `resources."resources/h3"` first (§3.4 step 1).
3. **Rust spawns console programs only through `lenh()`** (`app/src-tauri/src/lenh.rs`), which sets
   `CREATE_NO_WINDOW` on Windows so no console window flashes. Never `DETACHED_PROCESS` (reason in that file), never
   bare `Command::new` for a console program. `keotha.rs` (drag hook) is macOS-only.
4. **Many npm scripts break under cmd.exe**, which npm uses on Windows: hardcoded `.venv/bin/python` (Windows:
   `.venv\Scripts\python.exe`), `bash` (e.g. `desktop:dmg`, `check:minimax:h3-preflight`), `if test -f` (e.g.
   `check:cut:args:sidecar`, `check:cut:render-that`, `check:engine:payload:doichung`). So `npm run check:tatca`
   breaks before acceptance starts. `npm run check:windows` lists each one under «CẤU HÌNH ĐÓNG GÓI» ("packaging
   configuration") with a «việc:» ("task:") line. Fix the Python paths once with a per-OS helper. Also
   `app/scripts/check-tatca.mjs` spawns `npm` without a shell; on Windows that is `npm.cmd` and fails with ENOENT —
   add `shell: process.platform === 'win32'`.
5. **The macOS ffmpeg is the full GPL v3 build** (`app/src-tauri/binaries/ffmpeg-daydu.lock.json`); Windows needs
   the same capabilities (§3.2).
6. **The only guard that runs on a Mac is `cd app && npm run check:windows`** (`check-windows-nguon.mjs`: scans
   source for macOS assumptions and checks packaging config; not the step 2.0 machine check). Run it; do not copy
   its numbers. Green means "nothing unexamined", not "runs on Windows". A new bundled resource needs a
   `DONG_GOI_DA_XET` entry and a new platform-touching code site a `DA_XET` entry, or it turns red.

**Already per-OS in code:** encoders (5.5) · `lib.rs::interpreter()` (`engine/.venv/Scripts/python.exe`, then
`python` on PATH) · `engine/bootstrap.py` (venv path, UTF-8 console, mlx only on macOS arm64) · file drag-drop (5.6).

## 1. Install first on the Windows machine (once, in order)

1. **Visual Studio Build Tools** with «Desktop development with C++» ticked, before rustup. Without it `link.exe`
   fails later with an error that never names what is missing.
2. **Rust** (rustup, defaults); host must be `x86_64-pc-windows-msvc` (`rustc -vV | findstr host`).
3. **Node.js LTS ≥ 20.**
4. **Python 3.12.x, 64-bit, from python.org** — not 3.13+, not the Microsoft Store build (sandboxed; the engine will
   not run). Tick «Add python.exe to PATH». `engine/bootstrap.py` pins exact versions (`numpy==2.0.2`,
   `scipy==1.13.1`, `onnxruntime==1.19.2`, …) whose wheels stop at cp312; on 3.13 pip fails or silently picks other
   versions and the two machines run different engines. (`check-windows.mjs` still accepts 3.11–3.13; do not
   trust that range.)
5. **Git**, or a USB copy followed by the NFC check (5.12).
6. NSIS: tauri-cli downloads it. WebView2: present on Windows 11 (Windows 10: Evergreen Runtime).

End users may need the **Microsoft Visual C++ 2015-2022 Redistributable (x64)** (symptom:
`ImportError: DLL load failed … onnxruntime_pybind11_state`). **UNVERIFIED** — on the §6 checklist.

## 2. Build sequence on Windows — each step says when it is done

### 2.0 Machine check first

Node built-ins only; runs before `npm install`: `node app\scripts\check-windows.mjs`.
Done when all 13 items are [ĐẠT] (pass) or [BỎ QUA] (skip), exit 0. Each [HỎNG] (fail) item prints one `→ sửa:`
("fix:") line; the full output goes to `windows-check-report.txt` at the repo root — send that file, never retype
errors. **Rule V12: while any line is HỎNG, build nothing.**

### 2.1 Code in a short path without spaces

`git clone <repo> C:\Retouch`, then `cd C:\Retouch\app` and `npm ci`.
The longest relative path of code plus data is 91 characters (146 with `target/`), far below 260. Done when
`npx tsc --noEmit` is green.

### 2.2 Engine venv

`cd C:\Retouch` then `python engine\bootstrap.py` (≈1 GB of wheels + 7 models, 5–15 min).
Done when it prints «Môi trường sẵn sàng.» ("Environment ready.") and `engine\.venv\Scripts\python.exe` exists.
"No matching distribution" = not Python 3.12. Boxes instead of Vietnamese = console not UTF-8 (`PYTHONUTF8=1`).

### 2.3 Engine tests

`engine\.venv\Scripts\python engine\tests\run_all.py`. Done when pass/fail matches the Mac
(known Mac reds: `TRANG-THAI.md`).

### 2.4 Sidecars

Follow §3.2.

### 2.5 Engine payload

Follow §3.1.

### 2.6 Gates

Run the gates of §5.13; done when all are green on Windows.

### 2.7 Installer

`cd C:\Retouch\app` then `npx tauri build --bundles nsis`. Done when an `.exe` appears in
`src-tauri\target\release\bundle\nsis\`. «failed to bundle … binaries» = a sidecar with the right triple is
missing. The first Rust compile takes about 15 minutes.

## 3. Main work nobody has done — read before typing

### 3.1 Windows branch for `app/dong-goi-engine.sh`

On macOS the script copies `retouch/ server/ tools/ bootstrap.py`, `models/`, `config/` and the `.venv/` contents into
`app/src-tauri/engine-payload/`, deletes `pyvenv.cfg`, replaces `.venv/bin/python3` with a `/bin/sh` shim that execs
the python.org framework (missing → exit 86 pointing at the pkg in the DMG), strips caches and pip/setuptools, and
smoke-tests `import retouch.pipeline`. On Windows the shim cannot run, a Mac `.venv` holds arm64 Mach-O code, and a
Windows venv still reads its stdlib from the base Python whatever `pyvenv.cfg` says.

**Write** `dong-goi-engine.ps1` (or a Git Bash `msys*` branch) that:

1. Copies the same include/exclude list (including removal of `__pycache__ *.pyc *.md pip setuptools`).
2. Takes `Lib\site-packages` from the Windows venv built in step 2.2.
3. Makes `engine-payload\.venv\Scripts\python.exe` self-contained with embeddable Python (decided, §4): extract
   `python-3.12.10-embed-amd64.zip` (python.org) into `.venv\Scripts\` and add `..\Lib\site-packages` to
   `python312._pth`. The embeddable build needs no `pyvenv.cfg` and reads no registry.
4. Smoke-tests with the payload's own Python:
   `engine-payload\.venv\Scripts\python.exe -c "import cv2, mediapipe, onnxruntime; from retouch import pipeline"`.
5. Keeps the `node scripts/check-engine-payload.mjs` contract: the payload is never older than `engine/` (it compares
   newest mtimes), and on Windows it must contain `.venv/Scripts/python.exe` and `.venv/Lib/site-packages`.

### 3.2 Win-x64 sidecars (names MUST carry the target triple `-x86_64-pc-windows-msvc.exe`)

Seven go into `app/src-tauri/binaries/`; `sky-h3-bridge` is removed from the Windows config (§3.4).

| Windows file | Source |
|---|---|
| `ffmpeg-…exe`, `ffprobe-…exe` | GPL v3 with the macOS capability set: BtbN `win64-gpl`, or own build with the `ffmpeg-daydu.lock.json` flags plus `--enable-mediafoundation` |
| `yt-dlp-…exe` | official `yt-dlp.exe` release, version in `ytdlp.lock.json` |
| `deno-…exe` | official `deno-x86_64-pc-windows-msvc.zip`, version in `ytdlp.lock.json` |
| `whisper-cli-…exe` | CMake build of the tag in `whisper.lock.json`; Metal flags replaced by CPU or CUDA/Vulkan |
| `sd-cli-…exe` | commit in `app/vendor/sdcpp/PINNED_COMMIT.txt` (as `app/dong-goi-sdcpp.sh`); Vulkan, CUDA or CPU |
| `llama-server-…exe` | tag and commit in `llama-server.lock.json` **plus `llama-server.patch`**; CPU or Vulkan |

- **ffmpeg:** `-encoders` must list `h264_mf`, `libmp3lame`, `libx264`; `-filters` must list `drawtext`, `ass`, the
  vid.stab filters and `zscale`. GPL, not LGPL: without `libx264`/`libx265` the last rung of the Fast Cut ladder is
  missing, so re-encode export fails on machines whose nvenc/qsv/amf will not open (stream copy is unaffected), and
  burned subtitles and stabilisation disappear. GPL obligations: `app/src-tauri/binaries/README.md` §1.
- **yt-dlp / deno:** make each file prove it runs (`--version`). The "stale" chip reads the age from the yt-dlp
  version string (`STALE_AFTER_DAYS` = 60). Without deno, YouTube breaks on the installed app only.
- **whisper-cli / sd-cli:** models are not in the installer. `check:sdcpp:bundle` probes Metal symbols; rewrite
  those probes for the chosen backend in the same change.
- **llama-server:** a stock release asset is **not enough**. The patch stops the server reading `config.ini` from
  system and user folders (`%PROGRAMDATA%\llama.cpp\`, `%APPDATA%\llama.cpp\`). `check:bundle` enforces it on macOS
  only; on Windows check by hand that a `config.ini` in `%APPDATA%\llama.cpp\` is ignored (no «using config file»).

Then record them as on the Mac: sha256 + date + version in `ytdlp.lock.json`, and `x86_64-pc-windows-msvc` moves from
`targetsPending` to `targetsBuilt` in `ffmpeg-daydu.lock.json`.

### 3.3 yt-dlp plugins (TikTok) — cannot reach the Windows build yet

`download.rs::ytdlp_plugin_dir()` looks for `resources/yt-dlp-plugins`, but the plugins ship only through
`bundle.macOS.files`. An NSIS build would lack them and TikTok falls back into the §L-1ter failure (the WAF blocks
the curl_cffi TLS fingerprint — `docs/BAY-NATIVE.md` §L-1ter). Fix: map the plugins through `bundle.resources`,
or place `yt-dlp-plugins` next to the exe (yt-dlp scans there; per-file code signing, the macOS objection, does not
apply). Check: download one TikTok link after install.

### 3.4 MiniMax / h3-metal — the one thing that cannot exist on Windows

Read this before promising Boss "the same features as the Mac". The `sky-h3-bridge` sidecar
(`app/native/h3-bridge/`) links `-framework Foundation -framework Metal -framework MetalPerformanceShaders
-framework MetalPerformanceShadersGraph -framework Accelerate -licucore`, and h3 loads `h3_shaders.metal` at run
time. MetalPerformanceShadersGraph is Apple-only with no API-compatible substitute; a port means rewriting model
inference in CUDA or DirectML — a separate project, not a `#[cfg]` branch.

**Decision (TAY-A13): the Windows build HIDES the MiniMax workspace.** No tab that then reports an error: MiniMax is
a full workspace (a Model Manager offering 268 GB of weights, library, history, queue) where every button would be
dead. Showing it with an explanation instead needs an explicit Boss order.

1. Windows `tauri.conf.json`: remove `"binaries/sky-h3-bridge"` from `bundle.externalBin` and `"resources/h3": "h3"`
   from `bundle.resources`. Nothing builds until this is done.
2. Gate workspace registration in `app/src/App.tsx` by OS so the tab never appears.
3. Drop the `check:minimax*` gates from Windows acceptance, including `check:minimax:h3-preflight` (bash, macOS).
4. **Keep the Rust `src-tauri/src/minimax*` code**: it compiles on Windows, and deleting it splits the code into two
   trees. The macOS-only helpers the gate names (`paths.rs::kho_cu_mac_dinh`, `paths.rs::thu_muc_xuat_mac_dinh`
   with `~/Movies` vs Windows `~/Videos`, `minimax.rs::san_h3`) run only when the engine is present.

Tell Boss plainly: the Windows build has **three** workspaces (Retouch · Fast Cut · Download). That is a hardware and
GPU-library limit, and it stays until an h3 engine runs on DirectML or CUDA.

## 4. Python for Windows users (the equivalent of «CAI PYTHON 3.12.pkg» in the DMG)

**Decided (TAY-A13): B — embeddable Python inside the payload** (§3.1 step 3). The user installs nothing and the app
does not depend on the registry or on any Python the user has. Cost: about 60–80 MB more installer. It is simpler
than A, not just safer, because it removes the `pyvenv.cfg` problem.

**A — rejected unless installer size becomes a hard limit:** an NSIS hook installs python.org Python 3.12 per user
and packaging rewrites `pyvenv.cfg` to point at it. Fragile (another Python or install path breaks it), and it needs a
Windows early check like exit 86 in `lib.rs::spawn()`.

## 5. Known pitfalls — the most important section

**5.1 · 260-character paths.** A `currentUser` install lives deep in `%LocalAppData%`. `engine/retouch/pipeline.py`
raises a readable error for long export paths, `check:cut:paths` guards the app side, and `check-windows.mjs` checks
long-path support. Never assume user machines enable long paths.

**5.2 · Spawn without a shell.** `shell: true` sends the string through cmd.exe and spaces split arguments. All spawns
avoid the shell (`dev.mjs`; Rust via `lenh()`); keep it so. The only exception is spawning `npm.cmd` (§0 item 4).

**5.3 · Kill the whole tree.** Killing a parent PID leaves Windows children alive (an orphan engine holds its port
and RAM). `app/scripts/dev.mjs` uses `taskkill /PID … /T /F`. The installed app relies on the `--parent-watch`
lifeline plus the stdin pipe — **UNVERIFIED on Windows** (§6).

**5.4 · `.venv/Scripts/` vs `.venv/bin/`.** Every new venv path needs the per-OS branch (§0 item 4, §3.1).

**5.5 · Per-OS encoders are done — do not regress.** Download (`download.rs`): macOS `h264_videotoolbox`, Windows
`h264_mf`, else `libx264`. Fast Cut (`native.ts`): videotoolbox → nvenc → qsv → amf → software `libx264`/`libx265`,
with a detector for chips that will not open (`ffmpeg -encoders` lists compiled encoders, not usable ones). Hardcode
no encoder name elsewhere.

**5.6 · Drag-drop: files work, links do not — by design.** `dragDropEnabled: true` is mandatory (`check-drop.mjs`
item 1). File paths arrive through `tauri://drag-drop`. `lib.rs::drag_text()` is macOS-only and returns None
elsewhere: on Windows a link cannot be dragged into Download; Ctrl+V paste works (`onPaste`). The "link you just
copied" hint (`read_clipboard`) turns itself off. Tell testers, so nobody files it as a bug.

**5.7 · Zoom and `position: fixed`.** The app runs under CSS `zoom: var(--ui-zoom)` (0.7–1.3, `lib/uiScale.ts`; why
`zoom`: `docs/LUAT-GIAO-DIEN.md` §Q13). `position: fixed` does not escape it, so every new fixed popup, tooltip or
overlay divides coordinates and bounds by the zoom, as `app/src/cut/components/ui/ContextMenu.tsx` does.

**5.8 · A zustand selector returning a new object crashes the app** (infinite re-render, React error #185) while tsc
and other gates stay green. Use `useShallow`; `check-selectors.mjs` (in `check:cut`) catches it.

**5.9 · Pixels, not `seeked`/rVFC, decide a thumbnail is ready** (`thumbnailService.ts`: sample every 40 px against
a noise threshold). Keep the pixel check. Blank thumbnails on Windows: suspect a missing system codec first.

**5.10 · Seek floor.** Phone clips with an edit list do not start at t=0. Every seek uses
`probe.startTimeSec` + 1.5 frames as its floor (`VideoPlayer.tsx`, `thumbnailService.ts`); new seek code must too.

**5.11 · UTF-8.** `bootstrap.py` and `serve.py` reconfigure the console on `nt`, but a piped stdout uses the legacy
code page: set `PYTHONUTF8=1` for piped Python children, as `check-windows.mjs` does. Some `write_text` calls in
`engine/bench/corpus/` lack `encoding="utf-8"` (bench only).

**5.12 · NFC/NFD after a USB copy.** Names copied from a Mac may be NFD; NTFS will not match them to NFC strings in
code. Run `python -c "import os,unicodedata as u; [print(repr(n), u.normalize('NFC',n)==n) for n in os.listdir('.')]"`
— every line must print `True`.

**5.13 · Gates green ON WINDOWS before packing:** `node app\scripts\check-windows.mjs` · `npx tsc --noEmit` ·
`npm run check:cut` · `npm run check:download` · `npm run check:tokens` · `npm run check:windows` · `cargo test` in
`src-tauri` · `node scripts/check-engine-payload.mjs` · `engine\.venv\Scripts\python engine\tests\run_all.py`.
`cargo test` must run **more** tests than on macOS (Windows-only tests in `cut.rs`/`lenh.rs`); fewer means something
did not compile. `check:cut:args:sidecar` is POSIX shell: run `npx tsx scripts/cut/verify-cut.ts` by hand with
`CUT_FFMPEG`/`CUT_FFPROBE` set to the `.exe` sidecars. Skip `check:bundle`, `make-dmg.sh`, `desktop:dmg` (macOS).

**5.14 · No code signing** (macOS-only, as is the L-1 trap). SmartScreen warns; the user clicks "Run anyway".

**5.15 · `println!` under `windows_subsystem = "windows"` (suspect, UNVERIFIED).** If the installed app hangs mid
batch (around photo 5–10), first suspect `println!/eprintln!` in `lib.rs` writing to an invalid handle. Measure
before fixing.

**5.16 · Fallback ffmpeg dirs.** `cut.rs` `EXTRA_DIRS` searches `C:\ffmpeg\bin`, `C:\Program Files\ffmpeg\bin`,
`C:\ProgramData\chocolatey\bin` after PATH. Keep them; a Rust test guards the list.

## 6. Final checklist — before giving the installer to anyone

None of this has been run.

- [ ] `check-windows.mjs` all [ĐẠT]/[BỎ QUA] on the build machine.
- [ ] The payload's own Python imports `cv2, mediapipe, onnxruntime`, ideally on another machine or folder.
- [ ] Seven `-x86_64-pc-windows-msvc.exe` sidecars present and recorded (§3.2); ffmpeg has `h264_mf`, `libmp3lame`,
      `libx264`, `drawtext`, `ass`; llama-server is the patched build.
- [ ] yt-dlp plugins ship (§3.3); a TikTok link downloads after install.
- [ ] Every §5.13 gate green on Windows, including `verify-cut` by hand.
- [ ] Clean Windows machine (VM is fine), non-admin user **whose name has Vietnamese diacritics** — never tested on
      any OS.
- [ ] On the INSTALLED app: Retouch opens a demo photo, finds the face, moves a slider, **exports and the file
      appears** · Fast Cut loads a clip, thumbnails show, renders one stream-copy and one re-encoded clip · Download
      pastes a link (Ctrl+V), downloads a video and an audible audio-only MP3.
- [ ] Files dropped from Explorer into Fast Cut work; a dropped link in Download does not (by design, 5.6).
- [ ] **Drop 3 files at once** into Fast Cut → all 3 paths arrive (wry once returned 1 of 3 on the Mac).
- [ ] Closing the app leaves no engine `python.exe`; End task kills the engine within about 2 seconds (5.3).
- [ ] Press Stop during a download/render → no orphan `ffmpeg.exe`. **Most suspect:** `lenh.rs::kill_group` is a
      no-op under `#[cfg(not(unix))]`, so a grandchild (ffmpeg spawned by yt-dlp) survives. Fix with a Windows Job
      Object, never by killing processes by name.
- [ ] A string of the newest engine feature is present in the packed engine (`docs/BAY-CHUNG.md` §F).
- [ ] Clean machine without the VC++ Redistributable: record whether `DLL load failed … onnxruntime` appears (§1).
- [ ] No `sky-h3-bridge` or `resources/h3` in the Windows config, `tauri build --bundles nsis` completes, no MiniMax
      tab, and Boss knows there are three workspaces (§3.4).
- [ ] The POSIX-only npm scripts run on both OSes and `npm run check:tatca` completes on Windows.

## 7 · Prompt for the Claude session on the Windows machine

Boss does §A once, then pastes the §B block into Claude Code on the Windows machine.

### A · Preparation before pasting the prompt (once)

**A1 · Copy the code.** The repo has no Git remote. Zip it on the Mac, keeping `.git` so the Windows side has the
recent history:
`cd "/Users/nguyenle/Documents/Code App" && zip -r -X "App-SKY-Engine.zip" "App SKY Engine" -x "*/node_modules/*" "*/target/*" "*/.venv/*" "*/engine-payload/*" "*/bench/*" "*/src-tauri/binaries/*-apple-darwin" "*/native/h3-bridge/*.o" "*/native/h3-bridge/sky-h3-bridge" "*/releases/*.dmg" "*/_RAC_TONG_HOP/*"`
Move it by Drive or USB, extract to `C:\Retouch` (§2.1) and run the NFC check (5.12). Or push to a private GitHub
repo and clone.

**A2 · Pre-install the §1 tools.** **A3 · Expect three workspaces** (§3.4).

### B · Prompt — copy from here

```
Hello. I am Boss, the owner of this app. Work with me in Vietnamese: call me "Boss" and refer to
yourself as "em". Report real measurements, no sugar-coating; say plainly what you could not test.

CONTEXT
SKY Engine runs well on macOS and my wedding photo studio uses it daily. It has four workspaces:
Retouch, Fast Cut, Download and MiniMax. MINIMAX CANNOT RUN ON WINDOWS AND I ALREADY KNOW (Apple
Metal only): the Windows build has THREE workspaces (docs/BO-CAI-WINDOWS.md §3.4).

YOUR JOB: produce the WINDOWS INSTALLER.
  1. Installed on Windows, Retouch / Fast Cut / Download work like on macOS, no missing feature.
  2. No crashes in normal use — ESPECIALLY Fast Cut.
  3. Nothing you change may break the macOS build. The code must run on both OSes.

READ FIRST, in order: README.md and docs/DOC-TRUOC.md (rules, reading map) · docs/BO-CAI-WINDOWS.md
(the whole plan: blockers §0, sidecars §3.2 — see how macOS does it in app/dong-goi-ffmpeg.sh and
dong-goi-ytdlp.sh — pitfalls §5, checklist §6; verify it against the code) · docs/WS-FAST-CUT.md,
WS-RETOUCH.md, WS-DOWNLOAD.md · docs/BAY-VA-BAT-BIEN.md (index of the rule book; Windows-relevant rules are in docs/BAY-NATIVE.md) · docs/TRANG-THAI.md (open
debt; grep the code before trusting an entry). Start with BO-CAI-WINDOWS.md §0 item 2: nothing
builds until sky-h3-bridge is out of the Windows config.

HOW WE WORK
  · Measure first, do not guess. Split big work into lanes by file area.
  · Reproduce a bug as a number before fixing it; leave that test behind as a gate. If a gate is
    red because of Windows, fix the code; never loosen a threshold.
  · npm run check:windows lists every known Windows debt with a «việc:» line — that is your task
    list. Green there only means "nothing unexamined", not "runs on Windows".
  · Commit often (no remote). Never git stash or git reset --hard the whole tree while other
    processes run (docs/BAY-CHUNG.md §K14).
  · Acceptance starts from user actions: "it is in the code" is not "the user can click it".

FINAL ACCEPTANCE — I will test exactly this on Windows; run it yourself first:
  General:  install from the installer · open the app · engine turns green · close the app and no
            python.exe is left in Task Manager.
  Retouch:  open a photo folder · move sliders (smooth, no flicker) · export one JPG and one 16-bit
            TIFF · export a batch of 20 photos without hanging.
  Fast Cut: load 3 videos of different resolutions · play continuously across both joins · cut on
            all three sources · right-click to recolour a clip · add text on the frame, resize by a
            corner, double-click to edit · render and check the text position and size.
  Download: download a YouTube link at 1080p · "Open in Fast Cut" works.
  Drag-drop: drop 3 video files at once from Explorer into Fast Cut (all 3 must arrive) · drop a
            photo folder into Retouch.
  MiniMax:  the tab must NOT appear on Windows.
  Stop:     press Stop during a download/render → no orphan ffmpeg.exe.

HONESTY: if a feature cannot run on Windows, or behaves differently, tell me as soon as you find it,
with the technical reason and an alternative. I need the truth, not an installer that looks complete
and breaks at a client's site.

Start by reading the documents above and checking this machine (Node, Rust, MSVC Build Tools,
WebView2, Python 3.12), then send me a plan before changing any code.
```

### C · After the Windows side finishes

Windows and macOS **must carry the same app version**: bump with `node app/scripts/phien-ban.mjs --minor` on both;
`app/src-tauri/tauri.conf.json` is the source of truth and `phien-ban.mjs` keeps every copy in sync. Release sequence
and epoch rules: `PHAT-HANH.md`. If both sides work on separate copies, agree the merge before they drift apart.
