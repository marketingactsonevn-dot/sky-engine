# Release Procedure (macOS)

> **Last updated:** 2026-10-06.
>
> **Scope:** the default path from green code to a verified `SKY Engine <X.Y>.dmg` plus `updates.json`, in the order
> the scripts require: each step's command, what "done" looks like, and the check that proves it.
> **Read when:** Boss orders an installer build (agents never build unasked), or a script or gate points here.
> **Not here:** one-time machine setup, sidecar rebuilds, yard and worktree problems, update-host changes and the
> failure table → `PHAT-HANH-SU-CO.md` · kept installers and release rows → `BAN-GIAO.md` §2 · Boss-only steps →
> `USER-CAN-KIEM-TRA-BANG-TAY.md` · check-selection policy → `README.md` · open debt → `TRANG-THAI.md` · Windows →
> `BO-CAI-WINDOWS.md` · pitfalls → `BAY-VA-BAT-BIEN.md`.

<!-- muc-luc: generated from the ## / ### headings — rebuild with `node app/scripts/check-so.mjs --mucluc`, do not edit by hand -->
**Contents** — read the section you need, not the whole file. Line numbers: `grep -n '^## \|^### ' docs/PHAT-HANH.md`

- 0 · Release map
  - Paths and toolchain — paste into every build terminal
- 1 · Step ① — green before building
  - 1.1 · Automatic gates
  - 1.2 · Step ①b — exempt gates the machine never runs by itself
- 2 · Step ② — bump the version first, then package the engine
- 3 · Step ③ — build the .app in a yard outside the repo, with SKY_GIT_HASH
- 4 · Steps ④ + ⑤ — gates on the .app, then make-dmg
  - 4.1 · Exempt gates run per batch, not per release
  - 4.2 · 🔒 Unlocked screen required for .app gates and WKWebView measurements
- 4-bis · Memory and playback cadence on the installer — tools, not a table of numbers
- 5 · Step ⑥ — verify the installer (machine part)
- 5-bis · Installer numbering — Boss's rules
- 6 · Step ⑦ — updates.json: host, template, switch
  - 6.1 · What the update check does and does not do
  - 6.2 · Where the file lives — Boss's Drive folder
  - 6.3 · The JSON — generated, then restore the committed url
- 7 · Step ⑧ — record
- 9 · Manual acceptance — Boss's own list
<!-- /muc-luc -->

---

## 0 · Release map

| Step | Run | Done when | Proved by |
|---|---|---|---|
| ① Green (§1) | the checks for contracts changed since the previous installer | every chosen check green, receipt written | each check's summary line |
| ①b Exempt network/GPU gates (§1.2) | the keys whose area the batch touched | green, or recorded as not run | the gate's `PASS` line |
| ② Version, then payload (§2) | `phien-ban.mjs --minor`, then `dong-goi-engine.sh` | six sources show the new number; payload rebuilt | `npm run check:version`; `VERSION` grep on the payload |
| ③ Build (§3) | `npm run desktop:build` in `/tmp/sky-build` | `.app` in the yard, stamp names the commit | `check-engine-payload.mjs` (`beforeBuildCommand`); stamp grep |
| ④ Gates on the `.app` (§4) | `check:bundle` · `check:minimax:bundle` · `:app` keys of changed paths | all exit 0, no `⊘` | each gate's summary |
| ⑤ DMG (§4) | `make-dmg.sh` | `.dmg` and `updates.json` written | the script's own seal check and manifest step |
| ⑥ Verify (§5) | the DMG block | seal, CDHash, `.pyc`, `VERSION`, recipe all as expected | the §5 block |
| ⑦ `updates.json` (§6) | restore the committed `url` | diff shows only `version` · `seq` · `build` · `sha256` | `git diff`, `shasum` |
| ⑧ Record (§7) | one `BAN-GIAO.md` §2 row | rows as `DOC-TRUOC.md` §4 asks, one marked latest | `npm run check:so` |

- **Boss's order only:** building an installer, `check:tatca`, `engine/tests/run_all.py`. An order to build does not
  include the parent gate.
- **Never use `npm run desktop:dmg`:** it runs `tauri build` inside the repo tree, where macOS kills it (§3). Run its
  members in the order below.
- **No model weights in the installer.** MiniMax H3 packs live in `/Users/Shared/AI_LIBRARY/SKY_Engine/MiniMax-H3`
  (`KHO_CHUNG`, `app/src-tauri/src/minimax/paths.rs`); the `.app` carries `sky-h3-bridge` + shaders + LICENSE and
  `llama-server` + LICENSE, never the Qwen3-4B model. `check:bundle` and `check:minimax:bundle` fail on weights.
- **Inputs not in Git:** `app/node_modules`, `engine/.venv`, the yt-dlp + deno sidecars and the DMG's Python package
  are rebuilt from pinned sources. After a fresh checkout, or when one is missing, run `README.md` "Setup after a fresh
  checkout" before step ①.

### Paths and toolchain — paste into every build terminal

```bash
REPO="$HOME/Documents/Code App/App SKY Engine"
SAN="/tmp/sky-build"                         # build yard outside the repo (§3)
GIT=/Applications/Xcode.app/Contents/Developer/usr/bin/git
TC=/Applications/Xcode.app/Contents/Developer/Toolchains/XcodeDefault.xctoolchain/usr/bin
export PATH="$HOME/.cargo/bin:$TC:/Applications/Xcode.app/Contents/Developer/usr/bin:$PATH"
export CC="$TC/clang" CXX="$TC/clang++" AR="$TC/ar" \
       SDKROOT=/Applications/Xcode.app/Contents/Developer/Platforms/MacOSX.platform/Developer/SDKs/MacOSX.sdk
```

It bypasses the `/usr/bin` shims that refuse to run when the Xcode licence is not accepted (`cargo` on C crates,
`strings`, `swift` in `make-dmg.sh`). Licence and first-time setup: `PHAT-HANH-SU-CO.md` §A.

---

## 1 · Step ① — green before building

No later step rescues a build from red code. Read the numbers, not the colour.

- **Choose** checks with `README.md` "Choosing checks": the contracts changed since the previous installer. The
  `BAN-GIAO.md` §2 row carries one receipt per check — run / reused / skipped, and why — and says so when the parent gate
  was not run.
- **Reuse** a green result only when every input it depends on is unchanged since it ran; otherwise rerun it. A rebuilt
  `.app` is a new artifact even from the same commit (new build stamp).
- **Stop every `vite` preview first** (`pgrep -fl vite`): a parallel preview breaks gate pages through the shared
  `node_modules/.vite`; the sign is a timeout, not an assertion (`BAY-NATIVE.md` §C-35).
- **Test media lives outside the repo** (`Demo/`, `Asset Use For Testing/`, `engine/bench/corpus/images/`): every gate
  that reads it, `check:engine:nhanh` among them, is red until Boss restores those folders to their original paths; RAW
  samples come back with `engine/.venv/bin/python engine/bench/lay_raw_mau.py`. Record such a check as skipped (missing
  media), never as green, and never repoint code at another folder.

| Check | Rerun when any of these changed |
|---|---|
| `check:version` | the six version files (§5-bis) |
| `cargo test` | `app/src-tauri` sources, `Cargo.lock`, the Rust/Xcode toolchain, the sidecars in `binaries/` |
| `check:engine:nhanh`, `run_all.py` | `engine/` code, `engine/.venv`, `engine/models`, test fixtures, `RETOUCH_*` flags |
| `check:so`, `check:anchor` | `docs/`, code and scripts the docs cite, `package.json` keys, `MIEN_TRU` |
| `check-engine-payload.mjs` | `engine/` or `app/src-tauri/engine-payload/` |
| `check:sdcpp:bundle`, `check:whisper:bundle` | `binaries/sd-cli-*` or `binaries/whisper-cli-*`, their licences, `tauri.conf.json` |
| `check:bundle`, `check:minimax:bundle`, every `:app` key | the built `.app`; also the repo `engine/`, `vendor/luts` and lock files they compare with; for `:app` keys also their fixtures and an unlocked screen (§4.2) |
| §5 DMG checks, `updates.json` | the `.dmg` file (its sha256) |

### 1.1 · Automatic gates

```bash
cd "$REPO/app" && npm run check:so                 # docs or doc-cited code changed
cd "$REPO/app/src-tauri" && cargo test             # Rust changed (toolchain §0)
cd "$REPO/app" && npm run check:engine:nhanh       # engine code changed
# Boss's order only:
cd "$REPO/app" && npm run check:tatca              # parent gate: prints gates · tests · ✗ · ⊘ and the exemption table
cd "$REPO" && engine/.venv/bin/python -u engine/tests/run_all.py   # full engine suite, over an hour
```

- `cargo test` prints one «test result» line per target and a separate doctest line; read them all
  (`BAY-CHUNG.md` §C-32, `check:rust:doc`). If `cargo` dies in the repo tree, run it in the yard.
- `check:tatca`: fewer gates than the last run means a silent gate; the count's only owner is `TRANG-THAI.md` §1.
  `npm run so:vasua` copies counts from the last parent run, even a red one from another session — run it only right
  after your own green `check:tatca` (`DOC-TRUOC.md` §4, rule 7).
- `run_all.py`: in the background, `python -u`, one instance, never `-x`. Pass = no NEW failing test name compared with
  the known-red list in `TRANG-THAI.md`, not just the count.

### 1.2 · Step ①b — exempt gates the machine never runs by itself

`check:tatca` skips every key of `MIEN_TRU` (`app/scripts/cong-cha-mien-tru.mjs`) and prints the list with reasons.
`check:so` SO-7 requires an `npm run <key>` line for each of them in this file (network and GPU here; the built app in
§4 and §4.1).

```bash
cd "$REPO/app"
npm run check:download:live     # run when Download / yt-dlp changes or yt-dlp is repackaged (real network)
npm run check:minimax:live      # run when the MiniMax model manifest or download changes (real network, Hugging Face)
npm run check:minimax:gen-that  # never run without explicit Boss authorisation — generates real MiniMax video
npm run check:minimax:acc27     # never run without explicit Boss authorisation — generates real MiniMax video
```

> 🚫 **Agents never generate MiniMax video** — neither these two keys nor any T2V · F2V · reference · continuation ·
> queue-bench run or direct generation call (`TAY-E5` in `USER-CAN-KIEM-TRA-BANG-TAY.md`). Installer acceptance uses the
> fake bridge `app/scripts/tukiem/chay-do-mmgia.mjs`; generation-dependent cases stay UNVERIFIED. Without weights both
> keys print `bỏ qua … thiếu gói FL2VA` and exit 0 — not «checked»; look for `PASS`.

**Adding an exempt key** needs a physical reason (real network; hardware or data a normal machine lacks; meaningful only
after `tauri build`; another live process), a light gate in `check:tatca` guarding the same contract, named in its
`MIEN_TRU` reason, and an `npm run` line here with a «run when …» note.

---

## 2 · Step ② — bump the version first, then package the engine

```bash
node "$REPO/app/scripts/phien-ban.mjs" --minor     # 1. new number in all six version sources (§5-bis)
bash "$REPO/app/dong-goi-engine.sh"                # 2. only AFTER 1
grep '^VERSION' "$REPO/app/src-tauri/engine-payload/server/service.py"   # 3. shows the NEW number
```

- **Done:** step 1 prints `✓ Phiên bản: <X.Y.Z> — khớp ở cả 6 chỗ`; step 2 passes its own smoke import and ends with
  `✓ Xong. Gói nằm ở: …`; step 3 shows the new number.
- **Why this order:** `phien-ban.mjs` rewrites `VERSION` in `engine/server/service.py`; packaging first ships the old
  `VERSION`, and the app refuses a mismatched engine (`BAY-RETOUCH.md` §I item 9). So every new number needs a fresh
  payload: `check-engine-payload.mjs`, the first command of `beforeBuildCommand`, compares `engine/` with the payload
  file by file (sha256) and stops the build on any difference.
- **Same number rebuilt** (§5-bis): `node "$REPO/app/scripts/check-engine-payload.mjs"` green ⇒ skip packaging.
- **Before packaging:** `git status` clean in `engine/`, no `*.orig` / `*.rej` / `*.bak` (whole trees are copied, so a
  stray file ships); `engine/.venv` present (§0 «Inputs not in Git»). Commit the bump before building when Boss allows commits, so the stamp carries no `+` (§3).
- **Sidecars** (`app/src-tauri/binaries/`, not in Git) change only when a pin changes or a check flags them:
  `PHAT-HANH-SU-CO.md` §B. `npm run check:sdcpp:bundle` and `npm run check:whisper:bundle` check those source
  binaries (Metal compiled in, licence, no weights), not the `.app`; both run inside `check:tatca`.

**Never prune `engine/models/`.** Three small models fail differently; the convention «auxiliary models degrade, never
crash» (`BAY-RETOUCH.md` §C-9) does not cover two of them:

| Missing model | Effect | Class |
|---|---|---|
| `face_landmarker.task` | `landmarks.py` raises `FileNotFoundError` | loud, safe |
| `segformer-fp-1024.onnx` (faceparse) | `teeth_mask()` returns an empty mask (no geometric fallback: `mouth_inner` is the whole cavity), so teeth whitening does nothing | silent |
| `selfie_multiclass_256x256.tflite` | `_eye_occluder()` returns `None`: eyeshadow paints over hair, bit-identical to the feature off | silent, most dangerous |

Nets: the MODEL group of `engine/tests/test_bat_bien_du_an.py`, the `models` tree in `check-engine-payload.mjs`, and
`check:bundle`.

---

## 3 · Step ③ — build the `.app` in a yard outside the repo, with `SKY_GIT_HASH`

macOS blocks `clonefile` and bulk writes in this repo tree: `tauri build` dies midway and copying the ~1.5 GB `.app`
back is killed too. Build in `/tmp/sky-build`; never copy the `.app` back (`make-dmg.sh` reads it through
`SKY_APP_PATH`). Worktree builds: `PHAT-HANH-SU-CO.md` §C.

```bash
# (toolchain block from §0 pasted)
rsync -a --delete --exclude target "$REPO/app/" "$SAN/app/"   # carries app/node_modules (missing ⇒ §0)
rsync -a --delete "$REPO/vendor/" "$SAN/vendor/"
rsync -a --delete --exclude .venv --exclude bench --exclude tests "$REPO/engine/" "$SAN/engine/"
ln -sfn "$REPO/engine/.venv" "$SAN/engine/.venv"   # check-engine-payload reads only package names from it
H="$("$GIT" -C "$REPO" rev-parse --short HEAD)"
[ -z "$("$GIT" -C "$REPO" status --porcelain --untracked-files=no)" ] || H="$H+"   # dirty tracked files ⇒ «+»
cd "$SAN/app"
SKY_GIT_HASH="$H" SKY_REPO="$REPO" CARGO_PROFILE_RELEASE_STRIP=none CARGO_BUILD_JOBS=4 npm run desktop:build
```

- **`--delete` everywhere:** the yard persists; a file deleted from the repo would otherwise stay and fail
  `check-engine-payload.mjs` («Gói THIẾU»).
- **`SKY_GIT_HASH`:** the yard has no `.git`, so `build.rs` would stamp `nogit <date>` and cannot see a dirty tree.
  The stamp (`vongdoi::SKY_BUILD`, `"<hash> YYYY-MM-DDTHH:MM"`) shows in About and `/health.build` and drives the update
  check (§6); the `+` line above is the only dirty-tree detection a yard build gets.
- **`SKY_REPO`:** with `SKY_GIT_HASH` set, `vite build` refuses to run unless it can list the tracked files of `public/`
  through `SKY_REPO` (`app/scripts/public-sach.mjs`).
- **`CARGO_PROFILE_RELEASE_STRIP=none`:** release `strip=true` yields dylibs the loader rejects on this toolchain
  (`mis-aligned LINKEDIT string pool`, `E0463`); `Cargo.toml` keeps its defaults.
- **`CARGO_BUILD_JOBS=4`:** the build machine is Boss's work machine (`BAY-CHUNG.md` §O).
- **Done:** `beforeBuildCommand` passed (`check-engine-payload.mjs`, then `tsc --noEmit && vite build`), the bundle
  exists, and the stamp names the commit:

```bash
strings "$SAN/app/src-tauri/target/release/bundle/macos/SKY Engine.app/Contents/MacOS/retouch-engine" \
  | grep -oE '[0-9a-f]{7,12}\+? 20[0-9]{2}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}' | head -1
# → «<hash> YYYY-MM-DDTHH:MM» (a «+» only for a dirty tree), never «nogit …»
```

A release should be clean. An acceptance build from uncommitted code keeps the `+`, stores the diff and its SHA-256 with
the build record, and writes the `+` in the `BAN-GIAO.md` §2 row. Never `git stash` the whole tree to get clean.

---

## 4 · Steps ④ + ⑤ — gates on the `.app`, then `make-dmg`

> 🔒 **Unlock the screen first** (§4.2). Locked, every `:app` gate prints `⊘ BỎ QUA —` or returns
> `{"loi":"het-gio"}` and exits 0 — **exit 0 is not «checked»**.

```bash
export SKY_APP_PATH="$SAN/app/src-tauri/target/release/bundle/macos/SKY Engine.app"
cd "$REPO/app"
npm run check:bundle             # see below; red ⇒ stop
npm run check:minimax:bundle     # adds the bridge identity (Mach-O UUID = pinned build); the rest repeats check:bundle
npm run check:app                # batch crosses workspaces; otherwise only the :app keys of changed paths (below)
bash "$REPO/app/scripts/make-dmg.sh"   # the repo copy; SKY_APP_PATH points it at the yard's .app
```

**`check:bundle`** runs the version check, then works on the signed `.app`: runs every sidecar inside it (with the yt-dlp
plugin, ffmpeg's libmp3lame, `llama-server` at its pinned version and patch), and checks the Whisper VAD model, the LUT
count against the repo (never pin it in docs), the MiniMax bridge, shaders and licences, zero weights, the engine
byte-for-byte against the repo `engine/`, `codesign -v --deep --strict` and `LSMinimumSystemVersion ≥ 13.3`.
`tauri build` re-signs `Contents/MacOS/` binaries; with hardened runtime yt-dlp dies («different Team IDs»), so
`bundle.macOS.hardenedRuntime` stays `false` (`WS-DOWNLOAD.md` §6.1).

**Self-test (`SKY_SELFTEST`):** jsdom and Chrome do not reproduce WKWebView with the real CSP and asset protocol
(`BAY-NATIVE.md` §L-5). The `:app` drivers launch the `.app`'s own binary with `SKY_SELFTEST=1` on a
self-test page and read the result from outside; `check:tukiem:app` spawns no Python engine and checks the seal before
and after. Red ⇒ stop; do not build the DMG. Variables and profile isolation: `BAY-NATIVE.md` §L-6.

Members of `check:app`:

```bash
npm run check:tukiem:app          # run when self-test, WebView/CSP, asset protocol or drag-and-drop changes (BAY §L-6, §L-7)
npm run check:cut:bed:app         # run when Fast Cut playback or split audio changes — what the user hears (BAY §L-10)
npm run check:design:cove:app     # run when the Design brush or canvas pointer handling changes (BAY §L-12)
npm run check:cut:phat:app        # run when playback across joins, external music or REC scrubbing changes
npm run check:retouch:crop:app    # run when Retouch crop, brush or UI scale changes
npm run check:cut:wmnen:app       # run when background watermark removal, the LaMa worker or the job chip changes
npm run check:download:tailai:app # run when Download retry (↻), format switching or the sidecars change
npm run check:minimax:bocuc:app   # run when the MiniMax layout, drafts or Upscale changes
npm run check:cut:tocdo:app       # run when clip speed playback or speed export changes
npm run check:cut:matna:app       # run when masks or 2D overlays change (preview and output must agree)
npm run check:cut:fc2:app         # run when B-roll, parameter curves, hidden tracks or transitions change
```

Outside `check:app`:

```bash
npm run check:cut:xemthu:khop:app    # run when preview rendering or the export path changes
npm run check:cut:tocdo:ramp:app     # run when the «Tuỳ chỉnh» (custom) speed-ramp editor changes
npm run check:cut:mo4k:app           # run when asset://, VideoPlayer or source loading changes
npm run check:cut:khoahang:app       # run when track locking, clip badges, panels, the add menu, stage drag or key hooks change
npm run check:design:gopben:app      # run when Design merge/import/session, projectFile, assetLibrary or tukiem.rs changes
npm run check:cut:maugoi:app         # run when Fast Cut templates, run_cut resource copying or save_text_file changes
npm run check:download:speedtest:app # run when the speed test or the CSP changes (real network)
```

These keys mean something only after `tauri build`; their Chrome/jsdom versions are not evidence for the installer
(`BAY-NATIVE.md` §L-10, §L-12). What each asserts: the head of its driver and its `MIEN_TRU` reason.

- **Read the verdict, not the exit code:** capture `ma=$?` right after the command (`echo "$(date) $?"` prints
  `date`'s code) and read each summary line. `check:cut:bed:app` must print «kích hoạt cửa sổ» (window activated);
  without it the verdict is void.
- **First run of a fresh `.app` is often red with no code fault** (signature scan, cold caches): rerun once; red twice is
  real. Never loosen thresholds (`BAY-NATIVE.md` §C-50; open debt N-l in `TRANG-THAI.md`).
- **`het-gio` (timeout)** means a locked screen (§4.2) or a dead test page; the watchdog names the step it stopped at
  and the driver prints the app's stderr — read that before guessing (`BAY-CHUNG.md` §C-33).

**`make-dmg.sh`** reads the version from `tauri.conf.json` and writes `releases/SKY Engine <X.Y>.dmg` (no date)
holding `SKY Engine.app`, an `Applications` link, `CAI PYTHON 3.12.pkg` (from
`app/src-tauri/installer/python-3.12.10-macos11.pkg`; missing ⇒ `bash app/dong-goi-python.sh`) and `HUONG DAN.rtfd`
(from `app/src-tauri/huong-dan-ban-cai.html`), then runs `sinh-updates-json.mjs`.

- **Done:** it prints `✓ …/SKY Engine <X.Y>.dmg (<size>)`, `✓ …/updates.json` and `dấu build trong binary: <stamp>`,
  and exits 0.
- **Its own checks:** an existing DMG name stops it (§5-bis); it strips `.pyc` from its staging copy and stops unless
  `codesign -v --deep --strict` passes; a manifest without a readable build stamp exits 2.
- **Do not open the app by hand between steps ③ and ⑤:** a normal launch runs the packed engine inside the signed
  bundle, and any write there breaks the seal. Gate runs are expected; `make-dmg.sh` re-checks the seal after them.
- It detaches only the volume of the version being built (busy ⇒ stop), so an older installer may stay open.
- The first terminal run asks for Finder Automation (Boss's click); without it the approved layout
  `src-tauri/dmg-layout/DS_Store` is copied. Layout and art work: `PHAT-HANH-SU-CO.md` §D.

### 4.1 · Exempt gates run per batch, not per release

A batch that touches their area must run them.

Against the installed build (`SKY_APP_PATH` set, as in §4):

```bash
npm run check:cut:nguon:app    # run when the source list, source order or source removal changes
npm run check:cut:thumb:app    # run when timeline thumbnails change (WebKit only queues a seek; jsdom is blind)
npm run check:cut:nhip:app     # run when timeline render cadence changes (rAF/s, longest rAF gap)
npm run check:cut:keotay:app   # run when real-pointer dragging on audio tracks changes
```

Against the dev build — `unset SKY_APP_PATH` and keep `npm run desktop` (vite 5174) running; their pages exist only on
the dev server, so with `SKY_APP_PATH` set they print `⊘ KHÔNG PHẢI BẢN CÀI —` and exit 4 without measuring:

```bash
npm run check:cut:doinguon:app # run when source switching or loading many sources changes (the 16-source, 4-visible bug)
npm run check:cut:veanh:app    # run when the player's frame drawing (drawImage on <video>) changes
npm run check:cut:nut          # run when the zoom buttons or hand cadence change
```

### 4.2 · 🔒 Unlocked screen required for `.app` gates and WKWebView measurements

Locked ⇒ WebKit stops `requestAnimationFrame` and throttles timers; a number taken then is WRONG, not missing. Check
first:

```bash
python3 -c "import subprocess,plistlib;d=plistlib.loads(subprocess.run(['ioreg','-n','Root','-d1','-a'],capture_output=True).stdout);print('khoá màn:',d['IOConsoleUsers'][0].get('CGSSessionScreenIsLocked',False))"
```

`caffeinate -u` does not unlock; a person must. Schedule builds while someone is at the Mac, and keep the previous
installer until any catch-up run is done. Fences and rules: `BAY-NATIVE.md` §L-13.

---

## 4-bis · Memory and playback cadence on the installer — tools, not a table of numbers

Probes, not gates; run them when a batch touches caches, models or preview, on an idle machine, at least three times,
and record the range. Never call `engine.probe()` in the self-test page. Meters and baselines: `WS-FAST-CUT-TIENG.md`
§3–§4 and `WS-RETOUCH-ANH.md` §3. Worse than baseline ⇒ STOP, not «note and release».

- **P-A memory:** `node app/scripts/tukiem/do-rss-lo-45mp.mjs` (RSS of the `.app` and its engine child on a 45 MP
  batch — it must plateau) and the engine's `/cache` › `footprintBytes` (`WS-RETOUCH-ANH.md` §2).
- **P-B playback cadence:** `node app/scripts/tukiem/chay-do-pb-chrome.mjs` (Chrome: the self-test window is not
  composited, so rAF stalls — `BAY-NATIVE.md` §C-39) and the installed-build scenarios below.
- **P-C concurrency:** not measured (small-RAM machines; export + playback + AI at once).

```bash
export SKY_APP_PATH="/Volumes/SKY Engine $VER/SKY Engine.app"   # or the yard's app; $VER as in §5
node app/scripts/tukiem/chay-do-hieusuat.mjs --cut --nhan=<label>          # add --check to grade against nganSach.mjs
node app/scripts/tukiem/chay-do-hieusuat.mjs --retouch --nhan=<label>      # add --restore for the Restore case
node app/scripts/tukiem/chay-do-hieusuat.mjs --cut --moinoi --nhan=<label> # joins X1–X5
node app/scripts/tukiem/chay-do-phat.mjs --giu --nhip                      # continuous playback, keeps raw JSON
```

---

## 5 · Step ⑥ — verify the installer (machine part)

«It opens» is not acceptance (`BAY-VA-BAT-BIEN.md` §F, §L). ① and ② make the DMG's app the same sealed bytes as the
`.app` that passed §4, so `check:bundle`'s weight scan and engine comparison carry over and are not repeated here.

```bash
# Read the version from source: a typo makes every check below run on a missing folder — a FALSE green.
VER_DAY=$(node -p "require('$REPO/app/src-tauri/tauri.conf.json').version")
VER=${VER_DAY%.*}
DMG="$REPO/releases/SKY Engine $VER.dmg"
APP="/Volumes/SKY Engine $VER/SKY Engine.app"
hdiutil attach "$DMG"
codesign -v --deep --strict "$APP" && echo "✓ seal intact"                     # ① seal of the app INSIDE the DMG
codesign -dvvv "$APP" 2>&1 | grep '^CDHash='                                   # ② equal to the built app's CDHash:
codesign -dvvv "$SAN/app/src-tauri/target/release/bundle/macos/SKY Engine.app" 2>&1 | grep '^CDHash='
find "$APP" -name '__pycache__' -o -name '*.pyc' | wc -l                       # ③ 0
grep '^VERSION' "$APP/Contents/Resources/engine/server/service.py"             # ④ = $VER_DAY
grep '^PIPELINE_VERSION_CURRENT' "$APP/Contents/Resources/engine/retouch/params.py" \
  "$REPO/engine/retouch/params.py"                                             # ⑤ same current Retouch recipe
hdiutil detach "/Volumes/SKY Engine $VER"
```

The **manual part** (install, open each workspace, look and listen) is Boss's (§9). Agents never mark it passed; the
`BAN-GIAO.md` §2 row says «no Boss receipt yet» until there is one.

---

## 5-bis · Installer numbering — Boss's rules

**Every new installer gets a new number;** the name has no date (`SKY Engine 1.1.dmg`, `SKY Engine 1.2.dmg`…). The
minor number runs 0..9, then `x.9 → (x+1).0` — never «1.10», which reads smaller than «1.9».

```bash
node app/scripts/phien-ban.mjs --minor    # 1.1.0 → 1.2.0 (… 1.9.0 → 2.0.0); --patch → 1.1.1
node app/scripts/phien-ban.mjs            # check only: the six sources agree (= npm run check:version)
```

It rewrites `app/package.json` · `app/src-tauri/tauri.conf.json` · `app/src-tauri/Cargo.toml` ·
`app/src-tauri/Cargo.lock` · `engine/server/service.py` · `app/src/lib/phienBan.ts`, and refuses a LOWER number unless
`CHO_PHEP_LUI=1`. A forgotten bump stops `make-dmg.sh` instead of overwriting the installer clients hold.

Three independent identities; the recipe, project schema and bundle identity never follow the installer number:

| Identity | Example | Source |
|---|---|---|
| App version | `1.1.0` (installer «1.1») | the six sources above |
| Release sequence | epoch `KY_DANH_SO` = 4, `seq` 4010100 | `app/src-tauri/src/vongdoi.rs` + `app/scripts/sinh-updates-json.mjs` |
| Retouch recipe | `pipeline_version` 8 | `PIPELINE_VERSION_CURRENT`, `engine/retouch/params.py` (`WS-RETOUCH-ANH.md` §4) |

**`seq` and epochs.** `seq = KY_DANH_SO × 1 000 000 + major × 10 000 + minor × 100 + patch` (each part capped at 99).
The app compares `seq` first, then the version, then the date in `build`, so a reset installer number stays «newer»
only through a higher epoch: 3.5 (`seq` 3030500) sees 1.1.0 (4010100) as newer; the next release 1.2 is 4010200. `seq`
never decreases. `KY_DANH_SO` must be equal in both files. To reset the number again: raise `KY_DANH_SO` in both, run
`CHO_PHEP_LUI=1 node app/scripts/phien-ban.mjs <version>`, and add an old → new → next case to the `ky_danh_so_thang_so`
test in `vongdoi.rs`. Names repeat across epochs: cite old installers with epoch or date.

**Retention:** `releases/` keeps ONLY the newest installer (Boss's rule: the repo as light as possible). Once the new
one is verified and no lane still uses the previous one, move the previous DMG to `_RAC_TONG_HOP/5-ban-cai-cu/` (the
Git-ignored review folder); Boss deletes it from there. Copy installers with `ditto --rsrc --extattr` (the DMG's file
icon is Finder metadata outside the content SHA). Git history policy (compact after a batch and before the final build, so
the build stamp resolves): `README.md` "Git history".

**Rebuilding the same number** needs Boss's order and `GHI_DE_BAN_CU=1 bash app/scripts/make-dmg.sh`, typed on
purpose. `seq` stays the same, so clients decide by the date in `build`. Keeping a number and overwriting go together:
if Boss states only one, ask about the other.

---

## 6 · Step ⑦ — `updates.json`: host, template, switch

### 6.1 · What the update check does and does not do

The app fetches one static JSON file and, if it is newer, shows a banner with «Xem ghi chú» (Release notes) ·
«Tải về» (Download, opens the system browser) · «Bỏ qua bản này» (Skip this version).

- No auto-download or auto-install (no Developer ID: `signingIdentity: "-"`).
- An empty `UPDATE_MANIFEST_URL` (`app/src-tauri/src/vongdoi.rs`) means `state: "off"` and no network at all.
- At most once per ~20 hours (`AUTO_CHECK_EVERY_MS`, `app/src/lib/updates.ts`); «Kiểm tra bản mới» (Check for updates)
  in Control Center bypasses the interval and always answers. Automatic errors are silent.
- The request: one `GET` via `/usr/bin/curl`, `https://` only, 5 s, ≤ 64 KB, user agent `SKY-Engine/<running version>`,
  `Cache-Control: no-cache`. No cookies, machine ID, file names or statistics.

### 6.2 · Where the file lives — Boss's Drive folder

The public Drive folder «SKY Engine Update» `https://drive.google.com/drive/folders/1zN6QhGfisS1BQ65xvxG3t83mnEXaCPB5`,
owned by `nguyenle.8607@gmail.com` (not the marketing account). `UPDATE_MANIFEST_URL` holds this folder link; the app
lists the folder and downloads `updates.json` from it. Publishing — dragging the new `.dmg` and `updates.json` into the
folder — is Boss's step (`TAY-B4` in `USER-CAN-KIEM-TRA-BANG-TAY.md`). Changing host: `PHAT-HANH-SU-CO.md` §6.4.

### 6.3 · The JSON — generated, then restore the committed `url`

`make-dmg.sh` ends by running `app/scripts/sinh-updates-json.mjs`, which writes `releases/updates.json` next to
the DMG: `version` from `tauri.conf.json`, `seq` from the formula (§5-bis), `build` read from the binary inside the DMG,
`minMacos` from `tauri.conf.json`, `sha256` of the DMG. It always writes the placeholder `<DÁN LINK CHIA SẺ .DMG Ở ĐÂY>`
into `url`; the committed file carries Boss's Drive folder link. Restore it and keep the four new values:

```bash
"$GIT" -C "$REPO" show HEAD:releases/updates.json > /tmp/updates.committed.json
node -e 'const [f,c]=process.argv.slice(1),fs=require("fs");const m=JSON.parse(fs.readFileSync(f,"utf8"));m.url=JSON.parse(fs.readFileSync(c,"utf8")).url;fs.writeFileSync(f,JSON.stringify(m,null,2)+"\n")' \
  "$REPO/releases/updates.json" /tmp/updates.committed.json
"$GIT" -C "$REPO" diff -- releases/updates.json   # only version · seq · build · sha256 changed
shasum -a 256 "$DMG"                                       # = "sha256"
```

```json
{
  "version": "1.1.0",
  "seq": 4010100,
  "build": "<hash> <YYYY-MM-DDTHH:MM>",
  "url": "https://drive.google.com/drive/folders/<FOLDER_ID>?usp=drive_link",
  "minMacos": "13.3",
  "sha256": "<sha256 of the .dmg>"
}
```

- **Done:** `version` = `$VER_DAY`, `seq` per §5-bis, `build` = the stamp of §3, `url` unchanged, `sha256` = the DMG.
- `version` and `url` are required; `seq` and `build` are always generated. Optional `notes` (an `https://` URL) adds
  «Xem ghi chú». A non-`https://` `url` or `notes` makes Rust reject the manifest; a `build` without a date keeps the app
  silent on equal versions.

---

## 7 · Step ⑧ — record

Add ONE row to the release table in `BAN-GIAO.md` §2, formatted like the rows there (rules: `DOC-TRUOC.md` §4):
date/time · version and epoch · commit (`+` if dirty) · DMG bytes · SHA-256 + build stamp + `seq` · contents and checks,
each check marked run / reused / skipped, **saying so when the parent gate was NOT run** · manual acceptance («no Boss
receipt yet» until Boss approves). Keep only the rows `DOC-TRUOC.md` §4 asks for; move the latest-installer label so
only one row has it. If the release pays off a debt item, delete that row from `TRANG-THAI.md`.

---

## 9 · Manual acceptance — Boss's own list

The manual installer checks (Retouch export · Fast Cut render · Download · MiniMax generation, the last only on Boss's
order), standing eye/hand/ear items and the MiniMax lifecycle items machines cannot close live in
`USER-CAN-KIEM-TRA-BANG-TAY.md`. Anything a gate guards is not on that list; gate tables are in `WS-FAST-CUT.md` ·
`WS-RETOUCH.md` · `WS-DOWNLOAD.md` · `WS-MINIMAX.md`. An area with no gate goes back onto the manual list. Without
Python 3.12 the app shows «Mở bộ cài Python» (Open Python installer) — by design; only Retouch needs Python.
