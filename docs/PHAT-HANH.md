# Release Procedure (macOS)

## 0 · macOS release prerequisites

Run from the checkout to be packaged. Use an external build directory, the pinned sidecars, Python 3.12, Rust and Xcode. Restore missing tools using [release troubleshooting](PHAT-HANH-SU-CO.md). Keep external model packs outside the bundle.

```bash
REPO="$(git rev-parse --show-toplevel)"
SAN="$(mktemp -d /private/tmp/sky-release.XXXXXX)"
export DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer
GIT="$DEVELOPER_DIR/usr/bin/git"
TC="$DEVELOPER_DIR/Toolchains/XcodeDefault.xctoolchain/usr/bin"
export PATH="$HOME/.cargo/bin:$TC:$DEVELOPER_DIR/usr/bin:$PATH"
export CC="$TC/clang" CXX="$TC/clang++" AR="$TC/ar"
export SDKROOT="$DEVELOPER_DIR/Platforms/MacOSX.platform/Developer/SDKs/MacOSX.sdk"
```

## 1 · Choose checks for the changed behaviour

Use the [development workflow](../README.md). Record a missing fixture or inconclusive measurement with its actual outcome.

### 1.2 · Optional checks

External services, model-specific probes and native measurements have individual commands in `app/package.json`. Select the ones relevant to this release.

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

## 3 · Step ③ — build the `.app` in a yard outside the repo, with `SKY_GIT_HASH`

macOS blocks `clonefile` and bulk writes in this repo tree: `tauri build` dies midway and copying the ~1.5 GB `.app`
back is killed too. Build in `/tmp/sky-build`; never copy the `.app` back (`make-dmg.sh` reads it through
`SKY_APP_PATH`). Worktree builds: `PHAT-HANH-SU-CO.md` §C.

```bash
# (toolchain block from §0 pasted)
rsync -a --exclude target --exclude node_modules "$REPO/app/" "$SAN/app/"
rsync -a "$REPO/vendor/" "$SAN/vendor/"
rsync -a --exclude .venv --exclude bench --exclude tests "$REPO/engine/" "$SAN/engine/"
ln -sfn "$REPO/engine/.venv" "$SAN/engine/.venv"   # check-engine-payload reads only package names from it
H="$("$GIT" -C "$REPO" rev-parse --short HEAD)"
[ -z "$("$GIT" -C "$REPO" status --porcelain --untracked-files=no)" ] || H="$H+"   # dirty tracked files ⇒ «+»
cd "$SAN/app"
npm ci
SKY_GIT_HASH="$H" SKY_REPO="$REPO" CARGO_PROFILE_RELEASE_STRIP=none CARGO_BUILD_JOBS=4 npm run desktop:build
```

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

## 4 · Steps ④ + ⑤ — gates on the `.app`, then `make-dmg`

> 🔒 **Unlock the screen first** (§4.2). Locked, every `:app` gate prints `⊘ BỎ QUA —` or returns
> `{"loi":"het-gio"}` and exits 0 — **exit 0 is not «checked»**.

```bash
export SKY_APP_PATH="$SAN/app/src-tauri/target/release/bundle/macos/SKY Engine.app"
cd "$REPO/app"
npm run check:bundle             # see below; red ⇒ stop
# Run the selected signed-app scenarios here (see §4.1).
bash "$REPO/app/scripts/make-dmg.sh"   # the repo copy; SKY_APP_PATH points it at the yard's .app
```

**`check:bundle`** runs the version check, then works on the signed `.app`: runs every sidecar inside it (with the yt-dlp
plugin, ffmpeg's libmp3lame, `llama-server` at its pinned version and patch), and checks the Whisper VAD model, the LUT
count against the repo (never pin it in docs), zero weights, the engine
byte-for-byte against the repo `engine/`, `codesign -v --deep --strict` and `LSMinimumSystemVersion ≥ 13.3`.
`tauri build` re-signs `Contents/MacOS/` binaries; with hardened runtime yt-dlp dies («different Team IDs»), so
`bundle.macOS.hardenedRuntime` stays `false` (`WS-DOWNLOAD.md` §6.1).

**Self-test (`SKY_SELFTEST`):** jsdom and Chrome do not reproduce WKWebView with the real CSP and asset protocol
(`BAY-NATIVE.md` §L-5). The `:app` drivers launch the `.app`'s own binary with `SKY_SELFTEST=1` on a
self-test page and read the result from outside; `check:tukiem:app` spawns no Python engine and checks the seal before
and after. Red ⇒ stop; do not build the DMG. Variables and profile isolation: `BAY-NATIVE.md` §L-6.

### 4.1 · Workspace smoke checks

`check:app` lists the native scenarios in `app/package.json`. Run each selected scenario once on the signed artifact. For new or rebuilt sidecars, exercise the actual bundled binary.

### 4.2 · Unlocked desktop

Native UI checks need an unlocked, composited window. A timeout or missing sample is inconclusive. Use a disposable app profile and serialize performance measurements.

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

Record observed app behaviour separately from subjective user acceptance.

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

**Retention:** `releases/` keeps ONLY the newest installer so the repo stays light. Once the new one is verified, delete the superseded DMG instead of archiving old copies in the repo. Copy installers with `ditto --rsrc --extattr` (the DMG's file icon is Finder metadata outside the content SHA).

**Rebuilding the same number** needs Boss's order and `GHI_DE_BAN_CU=1 bash app/scripts/make-dmg.sh`, typed on
purpose. `seq` stays the same, so clients decide by the date in `build`. Keeping a number and overwriting go together:
if Boss states only one, ask about the other.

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

- **Done:** `version` = `$VER_DAY`, `seq` per §5-bis, `build` = the stamp of §3, `url` unchanged, `sha256` = the DMG.
- `version` and `url` are required; `seq` and `build` are always generated. Optional `notes` (an `https://` URL) adds
  «Xem ghi chú». A non-`https://` `url` or `notes` makes Rust reject the manifest; a `build` without a date keeps the app
  silent on equal versions.

## 7 · Release record

Update [the installer handover](BAN-GIAO.md) with version, build stamp, SHA-256 and verification on this artifact. Preserve measured limitations. Publication is a separate user action.

Only compact Git history on explicit request (keeping the latest 2 commits when pruning history to save disk space).
