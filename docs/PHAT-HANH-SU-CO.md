# Release Recovery and One-Time Setup (macOS)

> **Last updated:** 2026-10-06.
>
> **Scope:** what the default release path does not need: first-time setup of a build machine, rebuilding sidecars,
> build-yard and worktree problems, DMG layout work, changing the update host, and a table of known failures with fixes.
> **Read when:** a step of `PHAT-HANH.md` fails, a pin changes, a check flags a sidecar, or on a new build machine.
> **Not here:** the default procedure and its checks → `PHAT-HANH.md` · Boss-only actions → `USER-CAN-KIEM-TRA-BANG-TAY.md`
> · pitfalls and their rules → `BAY-VA-BAT-BIEN.md` · dev-tree environment → `README.md` "Development environment".

<!-- muc-luc: generated from the ## / ### headings — rebuild with `node app/scripts/check-so.mjs --mucluc`, do not edit by hand -->
**Contents** — read the section you need, not the whole file. Line numbers: `grep -n '^## \|^### ' docs/PHAT-HANH-SU-CO.md`

- A · One-time setup of a build machine
- B · Rebuilding sidecars
- C · Build-yard and worktree problems
- D · DMG layout and art
- 6.4 · Update-feed host: the configured constant and its test
- 6.5 · Test the update check locally
- 8 · Common failures
<!-- /muc-luc -->

Commands assume the paths and toolchain block of `PHAT-HANH.md` §0 (`$REPO`, `$SAN`, `$GIT`).

---

## A · One-time setup of a build machine

| Need | Command or action | Proof |
|---|---|---|
| Xcode licence accepted | Boss runs `sudo xcodebuild -license` | `xcodebuild -license check` exits 0 |
| Rust toolchain | `$HOME/.cargo/bin` on `PATH` (toolchain block) | `cargo --version` |
| `app/node_modules`, `engine/.venv`, yt-dlp + deno sidecars (not in Git; network needed) | `README.md` "Setup after a fresh checkout" | each command there exits 0 |
| Python 3.12 for the payload smoke test | python.org 3.12 framework, or `brew install python@3.12` | `dong-goi-engine.sh` passes its smoke import |
| Python installer for the DMG | `bash app/dong-goi-python.sh` | prints `✓ … sẵn sàng` (size, sha256 and PSF signature pinned) |
| Every sidecar in `app/src-tauri/binaries/` (not in Git) | §B | `cargo test` finds every `externalBin` |
| MiniMax build prerequisites | `npm run check:minimax:h3-preflight` | exit 0 |
| Finder Automation for `make-dmg.sh` | first terminal run → Boss allows Finder (System Settings → Privacy & Security → Automation) | fresh layout, no `-1743` |
| `icons/*.png` (Git-ignored) | copy from the main checkout | `tauri build` finds `icon.png` |

- Without the licence, the `/usr/bin` shims of `git`, `clang`, `ar`, `strings` and `swift` refuse to run. The toolchain
  block bypasses most of them; `swift` in `make-dmg.sh` also needs `SDKROOT` («unable to load standard library for
  target …»).
- The Finder permission is per machine and can vanish after a restart; without it `make-dmg.sh` copies the approved
  layout `app/src-tauri/dmg-layout/DS_Store` (not an error).

---

## B · Rebuilding sidecars

Sidecar binaries live in `app/src-tauri/binaries/` (Git-ignored; lock files and patches are tracked). `externalBin`
lists them all, so a missing one fails every `cargo build` / `cargo test` («resource path doesn't exist»). Run the
matching script from the repo, then rebuild the `.app` (`PHAT-HANH.md` §3) — the `.app` holds a copy made at build time.

| Trigger | Run | Check after |
|---|---|---|
| `ffmpeg` / `ffprobe` missing or changed | `bash app/src-tauri/binaries/build-ffmpeg-day-du-macos.sh --cai` | `check:bundle` (libmp3lame) |
| yt-dlp or deno missing or version changed | `bash app/dong-goi-ytdlp.sh` | `npm run check:download:live`, then `check:bundle` |
| MiniMax bridge or h3-metal pin | `bash app/dong-goi-h3.sh` | `npm run check:minimax`, then `check:minimax:bundle` |
| `sd-cli` pin | `bash app/dong-goi-sdcpp.sh` | `npm run check:sdcpp:bundle` |
| `whisper-cli` missing | `bash app/dong-goi-whisper.sh` | `npm run check:whisper:bundle` |
| `llama-server` missing, pin changed, or flagged by `check:bundle` | `bash app/dong-goi-llama.sh` | `check:bundle` |

- **ffmpeg:** the full GPL v3 build; read `app/src-tauri/binaries/README.md` first. `app/dong-goi-ffmpeg.sh` only copies
  a missing binary from an older, weaker build — never use it to rebuild.
- **yt-dlp:** versions and sha256 come from `binaries/ytdlp.lock.json`. `npm run sync:plugins` matters only for dev
  builds; the installer takes the plugins from `bundle.macOS.files`.
- **h3:** builds `antirez/h3.c` at `app/vendor/h3-metal/PINNED_COMMIT.txt`, smoke-tests ready/shutdown, stages
  `binaries/sky-h3-bridge-*` and `resources/h3/`; `check:minimax` includes `check:minimax:engine-pin`.
- **sd-cli:** pinned by `app/vendor/sdcpp/PINNED_COMMIT.txt`; the upstream Mac release has no Metal, never drop it in.
- **`dong-goi-llama.sh`** builds official llama.cpp at the tag + commit in `binaries/llama-server.lock.json` (else
  `FAIL LLAMA_PIN`), applies the pinned `llama-server.patch` (no reading of `/etc/llama.cpp/config.ini` or user
  config), copies the MIT licences to `src-tauri/resources/llama/`, and records sha256, size and patch sha256 in the
  lock. Build flags and their reasons: the script header. Never ship LM Studio's binary; never download a model there.
- **Pins are Boss decisions.** Moving `h3-metal` or `sd-cli` means editing `PINNED_COMMIT.txt` on purpose and rerunning
  the script and its check. Packing scripts never download model weights.
- **Exec bit:** Git stores `sky-h3-bridge-aarch64-apple-darwin` as 755; a lost bit gives `EACCES` — `chmod +x` it.

---

## C · Build-yard and worktree problems

- **Stale cargo cache** («failed to read plugin permissions», absolute paths from an old repo name): in the tree that
  failed, `cargo clean -p tauri -p retouch-engine`, and again with `--release` before `desktop:build` (the yard's
  `$SAN/app/src-tauri/target` persists across builds). Never clean the whole `target`.
- **`cargo` dies inside the repo tree:** run it in the yard.
- **Two React copies in the yard** (white screen, `… 'O.H.useSyncExternalStore'`, `version="19.` four times in
  `dist/assets/main-*.js`): a shortcut rsync or a `node_modules/node_modules` link. Redo the rsync of `PHAT-HANH.md` §3
  exactly; `:app` gates catch it, `tsc` does not.
- **Building from a worktree:** a worktree lacks every Git-ignored item (`icons/*.png`, `binaries/*`, the engine
  payload) and has the Git-ignored data present in the main checkout (`engine/models`, `.venv`, `vendor/luts/*`) as
  links (`BAY-CHUNG.md` §C-84). Seed the
  yard with `cp -Rc` from the main checkout, copy the worktree's code over it, keep no links into the `.app`, and run
  `check:bundle` after. An rsync `--delete` from a worktree also removes `app/src-tauri/engine-payload/` and
  `app/src-tauri/binaries/` from the yard: rsync those two from the main checkout afterwards.

---

## D · DMG layout and art

- `CHI_THU_LAYOUT=1 bash app/scripts/make-dmg.sh` stops with the read-write volume mounted, for layout work; detach it
  with `hdiutil detach "/Volumes/SKY Engine <X.Y>"`.
- `app/scripts/ve-nen-dmg.py` redraws `app/src-tauri/dmg-background.png` from `assets/dmg-sky-backdrop.png` on every
  run, printing the version from `tauri.conf.json`. Icon positions live in `make-dmg.sh` and in the approved `DS_Store`
  (refreshed by every run that has Finder permission) — change the script and `ve-nen-dmg.py` together and check a real
  Finder window.

---

## 6.4 · Update-feed host: the configured constant and its test

- `UPDATE_MANIFEST_URL` (`app/src-tauri/src/vongdoi.rs`) holds the Drive folder link of `PHAT-HANH.md` §6.2 and
  `UPDATE_MANIFEST_NAME` is `"updates.json"`. A share link returns HTML, so `giai_url_manifest` lists the folder
  (`embeddedfolderview?id=<FOLDER_ID>`), finds `updates.json` and downloads it from `drive.usercontent.google.com`.
  If Google changes that listing page, `check_update` errors and automatic checks stay silent; the parsers have
  `cargo test`s (`boc_id_thu_muc_drive`, `tim_updates_json_trong_trang_liet_ke`, `url_drive_dung_khuon`).
- The code also accepts a direct JSON URL on any `https://` host (e.g. GitHub Pages); Dropbox/OneDrive plain links
  return HTML and do not work.
- The test `dia_chi_hoi_ban_moi_dung_cho_dai_ca_cap` accepts only an empty constant or an `https://` Drive folder link
  with a readable folder ID. Moving host is Boss's decision: change the constant and that test together, with the
  written reason in this section — never loosen the test to pass.

## 6.5 · Test the update check locally

`cd "$REPO/app" && npm run check:shell` (items 4 and 5 cover the update check). To see the banner on a dev machine,
point `UPDATE_MANIFEST_URL` at a file with a higher `version` and run `npm run desktop`; clear a saved skip with
`localStorage.removeItem('retouch.update.skipped')` and the interval with
`localStorage.removeItem('retouch.update.lastCheck')`. Restore the constant before any commit.

---

## 8 · Common failures

| Symptom | Cause | Fix |
|---|---|---|
| `phien-ban.mjs`: «… THẤP hơn số hiện tại» | a lower number | wrong target, or a deliberate reset: `PHAT-HANH.md` §5-bis (`CHO_PHEP_LUI=1` + new epoch) |
| Build stops: «Chưa có gói engine» | no payload | `bash app/dong-goi-engine.sh` |
| Build stops: «Danh sách file lệch» / «Gói THIẾU» / «Gói engine LỆCH» | bump or engine change after packaging; stale yard | rerun `dong-goi-engine.sh`; rsync with `--delete` (`PHAT-HANH.md` §3) |
| Build stops: «Thiếu binary …» or ffmpeg «KHÁC bản ghi trong lock» | a sidecar missing or not the locked build | §B |
| `dong-goi-engine.sh`: «không có Python 3.12 nào để thử gói» | no Python 3.12 for the smoke test | §A |
| `vite build`: cannot list tracked files of `public/` | `SKY_GIT_HASH` set without `SKY_REPO` | pass `SKY_REPO="$REPO"` |
| `vite build`: untracked items in `app/public/` | a leftover measurement file or link | remove it from the repo's `public/`, rsync again |
| Stamp reads `nogit …` | `SKY_GIT_HASH` missing | rebuild with it (`PHAT-HANH.md` §3) |
| Dylibs rejected: `mis-aligned LINKEDIT string pool`, `E0463` | release strip on this toolchain | `CARGO_PROFILE_RELEASE_STRIP=none` |
| `cargo`: «resource path doesn't exist» | a sidecar missing from `binaries/` | §B |
| `cargo`: «failed to read plugin permissions» | stale cargo cache | §C |
| `check:bundle`: a sidecar «KHÔNG CHẠY ĐƯỢC» with Team ID / code signature | hardened runtime re-signed it | keep `bundle.macOS.hardenedRuntime: false` |
| `check:bundle`: «engine TRONG .app LỆCH» | `.app` built from an older payload | rebuild the `.app`; repacking alone is not enough |
| `check:bundle`: `binaries/llama-server` «LỆCH sổ ghim» or reads `config.ini` | binary not built by the pinned script | `bash app/dong-goi-llama.sh`, rebuild |
| `check:minimax:bundle`: «bridge không chạy» | `tauri build` re-signed `sky-h3-bridge` | keep `hardenedRuntime: false`; else `bash app/dong-goi-h3.sh`, rebuild |
| MiniMax gate `EACCES` spawning the bridge | lost exec bit | `chmod +x app/src-tauri/binaries/sky-h3-bridge-aarch64-apple-darwin` |
| `:app` gate prints `⊘ BỎ QUA —` or `het-gio` | locked screen, or the test page died | `PHAT-HANH.md` §4.2; read the step the watchdog names |
| `:app` gate prints `⊘ KHÔNG PHẢI BẢN CÀI —`, exit 4 | dev-server gate run with `SKY_APP_PATH` set | `PHAT-HANH.md` §4.1: unset it, run `npm run desktop` |
| First `:app` run of a fresh build red, second green | signature scan, cold caches | rerun once; red twice is real (`BAY-NATIVE.md` §C-50) |
| Gate times out, `504 Outdated Optimize Dep` | a parallel `vite` preview | stop it, rerun (`BAY-NATIVE.md` §C-35) |
| `make-dmg.sh`: «Đã có sẵn» | the number was not bumped | `PHAT-HANH.md` §2; overwrite only on Boss's order (`GHI_DE_BAN_CU=1`) |
| `make-dmg.sh`: «thiếu … python-3.12.10-macos11.pkg» | installer package not fetched | `bash app/dong-goi-python.sh` |
| `make-dmg.sh`: «codesign ĐỎ trên app sắp vào DMG» | the `.app` was modified after signing | rebuild; do not open it before `make-dmg.sh` |
| `make-dmg.sh`: «… đang bận» | the same version's volume is in use | close that window or app, rerun |
| `make-dmg.sh` exits 2: «không sinh được updates.json» | no readable build stamp in the DMG binary | fix the build (`SKY_GIT_HASH`); `node app/scripts/sinh-updates-json.mjs "<dmg>"` |
| `make-dmg.sh`: Finder error `-1743` | Automation permission missing | fallback layout used; Boss grants it (§A) |
| `swift`: «unable to load standard library for target» | `SDKROOT` not set | paste the toolchain block |
| Client: «Apple could not verify…» | ad-hoc signature | Privacy & Security → **Open Anyway** (right-click → Open stopped working in macOS 15); taught in `releases/README.md` and HUONG DAN |
| Update banner never appears | empty URL · skipped version · 20 h interval · undated `build` · not published | «Kiểm tra bản mới» in Control Center says why |
| Banner: server unreachable | the URL returns HTML or 404 | §6.4; `curl -fsSL <url>` |
| Client MiniMax asks to re-download 144 GB | model store not where the app looks | Control Center → MiniMax → change the model folder; the app looks in `KHO_CHUNG`, then `~/Library/Application Support/SKY Engine/Models` |
