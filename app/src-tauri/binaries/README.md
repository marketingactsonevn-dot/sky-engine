# Bundled Sidecar Binaries

> **Last updated:** 2026-09-27.

Tauri bundles these programs through `bundle.externalBin` and copies them next to the main executable
(`SKY Engine.app/Contents/MacOS/`). Only `-aarch64-apple-darwin` builds exist: the installer runs on Apple Silicon
only. Windows plan: `docs/BO-CAI-WINDOWS.md` §3.2. Release commands: `docs/PHAT-HANH.md`.

**In Git:** lock files (`*.lock.json`, the pin and sha256 of each binary), build scripts, `llama-server.patch`,
`LICENSES/`. **Not in Git** (`app/.gitignore`): the binaries themselves, except `sky-h3-bridge`. Keep the
`!src-tauri/binaries/*.lock.json` line in `app/.gitignore`: the `ffmpeg-*` pattern once swallowed the ffmpeg lock
files, which are the GPL compliance record.

**Invariants for every sidecar**

- Installing on another Mac needs no Homebrew and no separately installed tool. Each binary is self-contained
  (static, no `.dylib` beside it); `otool -L` may list only system libraries (`/System/Library/`, `/usr/lib/`).
- `scripts/check-engine-payload.mjs` (run in `beforeBuildCommand`) refuses to build the installer if a sidecar is
  missing.
- Replace a binary with `rm -f`, then `cp`, then `codesign -f -s -`. Never `cp` over a binary that has run: macOS
  kills it on the next exec, exit 137, no error (`docs/BAY-NATIVE.md` §N-ter-5). The installed hash therefore
  differs from the freshly built file; compare hashes before signing when checking reproducibility.

| Sidecar | Pin (source of truth) | Build or fetch | Licence |
|---|---|---|---|
| `ffmpeg`, `ffprobe` | FFmpeg 8.1.2 full build, `ffmpeg-daydu.lock.json` | `build-ffmpeg-day-du-macos.sh --cai` (§3–§4) | GPL-3.0-or-later |
| `yt-dlp` | `ytdlp.lock.json` | `bash app/dong-goi-ytdlp.sh` (§2) | Unlicense |
| `deno` | `ytdlp.lock.json` | `bash app/dong-goi-ytdlp.sh` (§2) | MIT |
| `whisper-cli` | whisper.cpp v1.9.3, `whisper.lock.json` | `bash app/dong-goi-whisper.sh` (§5) | MIT |
| `sd-cli` | `app/vendor/sdcpp/PINNED_COMMIT.txt` | `bash app/dong-goi-sdcpp.sh` | MIT |
| `llama-server` | llama.cpp tag b11191 + `llama-server.patch`, `llama-server.lock.json` | `bash app/dong-goi-llama.sh` | MIT |
| `sky-h3-bridge` | h3 pin in `app/native/h3-bridge/README.md` | `bash app/dong-goi-h3.sh` | MIT (h3) |

## 1 · ffmpeg and ffprobe — full GPL v3 build

Installed binaries (after `codesign -f -s -`):

- ffmpeg `c0f6586c6f0d3d6901ab50f55e21a0229083ee71cc4cdfe22907ebbca4f51880`
- ffprobe `35623feaf8fbab9ba7e9dd316845da4c97923bb871e706ccfe9913bfe6d292db`

Static build of FFmpeg 8.1.2 with VideoToolbox, AudioToolbox, FreeType/HarfBuzz, OpenSSL (RTMPS), libmp3lame,
libx264, libx265, libvidstab, libass (+ libfribidi), libzimg. `ffmpeg -version` reports «License: GPL version 3 or
later». Sources, hashes and the reason for each library: `ffmpeg-daydu.lock.json`. The older LGPL build
(`ffmpeg-sidecars.lock.json`, `build-ffmpeg-sidecar-macos.sh`, `build-ffmpeg-lame-macos.sh`) is kept only as a record;
it lacks libx264/libx265, vid.stab, libass and zimg.

- `src/cut.rs::find_binary` looks next to the executable BEFORE PATH, so the tested bundled copy wins over any
  user-installed ffmpeg. Download shares the same ffmpeg; never bundle a second one.
- `bash app/dong-goi-ffmpeg.sh` only copies when a binary is missing, and its fallback source (App Live Engine) is
  the OLD LGPL build. To get the current build, rebuild with `build-ffmpeg-day-du-macos.sh --cai` (§4).
- Quick capability check:

```bash
cd app/src-tauri/binaries
./ffmpeg-aarch64-apple-darwin -hide_banner -filters  | grep -E " (deshake|vidstabdetect|vidstabtransform|ass|subtitles|zscale) "
./ffmpeg-aarch64-apple-darwin -hide_banner -encoders | grep -E "libx264|libx265"
```

Both must print every name (the LGPL build prints only `deshake`).

**GPL v3 obligations** (x264, x265 and vid.stab are GPL-2.0-or-later, so `--enable-gpl`; with OpenSSL under
`--enable-version3` the result is GPL v3). Boss approved GPL because the app is not distributed commercially. Before
the app is given to anyone else:

1. Offer the source and the build recipe (`build-ffmpeg-day-du-macos.sh` + `ffmpeg-daydu.lock.json`) — **not done**.
2. Keep ffmpeg a separate process called from the command line; never link it into the app. This is what keeps
   the app itself outside the GPL.
3. The in-app licence page must name GPL v3 and point at `LICENSES/` — **not checked (open debt)**.

Notices: `LICENSES/THIRD_PARTY_NOTICES.md`.

## 2 · yt-dlp and deno

- `yt-dlp-aarch64-apple-darwin` is the official `yt-dlp_macos` asset (PyInstaller, universal, macOS 10.15+).
  `deno-aarch64-apple-darwin` is the official Deno release. Deno is mandatory: yt-dlp needs a JS runtime for
  `yt-dlp-ejs`, and without it YouTube breaks on an installed app while the dev machine (which has Node) looks fine.
  `download.rs::child_path()` prepends the sidecar folder to the child's PATH so yt-dlp finds deno.
- `download.rs::find_ytdlp` checks **appDataDir BEFORE the sidecar** (the opposite of ffmpeg): the «Cập nhật
  yt-dlp» ("Update yt-dlp") button in Control Center downloads there, which works without touching the signed
  `.app`. The bundled copy is the permanent fallback.
- `bash app/dong-goi-ytdlp.sh` downloads both, makes each prove it runs (`--version`) and writes sha256 + date into
  `ytdlp.lock.json`. It skips a binary that already exists.
- **Before every DMG** (DL-01/DL-06): `rm src-tauri/binaries/yt-dlp-aarch64-apple-darwin && bash dong-goi-ytdlp.sh`
  to ship the newest yt-dlp, then `npm run check:download:live` (real network: YouTube ≥ 720p, a 1080 choice gives
  h264 ≥ 720, one short real download with picture and sound, TikTok through the plugin). Offline gates cannot catch
  YouTube rule changes. The "stale" chip turns amber after 60 days (`download.rs::STALE_AFTER_DAYS`).
- Start-up (DL-02): a PyInstaller onefile run costs 7–9 s (unpack plus signature checks). `download.rs` unpacks once
  into `appDataDir/ytdlp-unpacked/<size-mtime>/` and runs the bootloader's child mode (`_PYI_APPLICATION_HOME_DIR`):
  about 0.18 s. A new binary gets a new folder; if child mode fails, the app falls back to the slow mode.

## 3 · Rebuilding the full ffmpeg — recipe

```bash
bash "app/src-tauri/binaries/build-ffmpeg-day-du-macos.sh" --kiem-dung-cu   # list missing tools only
bash "app/src-tauri/binaries/build-ffmpeg-day-du-macos.sh"                  # build into /tmp/sky-ffmpeg-daydu/
bash "app/src-tauri/binaries/build-ffmpeg-day-du-macos.sh" --cai            # build, then install into the repo
```

A build takes about 2 minutes on 18 cores. Without `--cai` the installed binaries are untouched. With `--cai` it first backs them up as `*.luu-<date-time>`; never commit those backups.

**Flags.** Keep every existing flag (dropping one removes a capability the app uses) and add
`--enable-gpl --enable-libfribidi --enable-libass --enable-libx264 --enable-libx265 --enable-libvidstab --enable-libzimg`.
`libfribidi` is required by libass (bidirectional text). Pins live in `ffmpeg-daydu.lock.json`, kept separate from
`ffmpeg-sidecars.lock.json`.

**Tools:** cmake, pkg-config, Xcode CLT clang, git, curl, python3, plus `brew install autoconf automake libtool meson
ninja`. autotools are for zimg (GitHub tag tarballs have no `./configure`). Homebrew's `libtool` installs
`glibtoolize`; Apple's `/usr/bin/libtool` is a different tool. `nasm` is not needed on arm64: x264 builds with
NEON/DOTPROD/I8MM/SVE/SVE2 and x265 has its own arm64 assembly.

**Pitfalls the script already handles** (keep these fixes when editing it):

1. macOS `/bin/bash` 3.2 expands all `local` arguments before assigning: `local url="$2" file="${url##*/}"` leaves
   `file` empty. Use two statements.
2. cmake 4 rejects old policy settings. `-DCMAKE_POLICY_VERSION_MINIMUM=3.5` fixes vid.stab's old
   `cmake_minimum_required`, but x265 4.1 also sets `CMP0025`/`CMP0054` to OLD. The script patches them to NEW **and**
   changes `STREQUAL "Clang"` to `MATCHES "Clang"` (with CMP0025 NEW Apple Clang reports `AppleClang`; without the
   second change x265 takes the GCC branch).
3. libass is built with `--disable-fontconfig` (CoreText still finds fonts by name); the final `otool -L` step
   rejects any `/opt/homebrew` or `/usr/local` dependency.
4. x264 has no numbered tarballs: the pin is a snapshot of the `stable` branch, so its hash changes over time.
   Re-pin and record the date on every rebuild, and cross-check new hashes against the official release pages.
5. The `zscale` test needs colour metadata: `testsrc2` has none and zimg fails with `code 3074: no path between
   colorspaces`. Prefix `setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709`. Anyone doing HDR
   tone-mapping will hit the same error.
6. `--cai` installs with `rm -f`, `cp`, `codesign -f -s -` (see the invariants above).

## 4 · Rebuild acceptance — run after every rebuild

Rebuild with `bash app/src-tauri/binaries/build-ffmpeg-day-du-macos.sh --cai` (recipe §3). Rebuilding an LGPL ffmpeg
instead silently loses burned subtitles (libass), stabilisation (vid.stab), CRF encoding (libx264/libx265) and the
last software rung of the Fast Cut encoder ladder. Meet the GPL obligations of §1 before any release.

1. **The script's own checks must all pass; red anywhere means stop, do not install.** New filters
   (`vidstabdetect`, `vidstabtransform`, `ass`, `subtitles`, `zscale`), encoders `libx264`/`libx265`, the seven new
   flags in `ffmpeg -version`, five real runs (x264 file, non-empty `.trf` from `vidstabdetect`,
   `vidstabtransform`+x265 file, burned subtitles, `zscale`), and every old capability: drawtext, overlay,
   colorkey, deshake, libmp3lame, videotoolbox, aac_at, rtmps, the tee/matroska/mp3 muxers, no Homebrew dylib.
2. **App gates on the new binary:** `npm run check:cut:args`, `npm run check:cut:args:sidecar`,
   `npm run check:cut:render-that`.
3. **Does the new build change existing outputs?**
   - Build one source with the OLD binary (e.g. `testsrc2=size=1920x1080:rate=30:duration=10` +
     `sine=frequency=440:duration=10`, H.264 + AAC).
   - Run each path as one fixed ffmpeg command: OLD twice (A1, A2), NEW once (B).
   - A1 = A2 by `shasum -a 256` ⇒ deterministic path ⇒ require B = A1 byte for byte. A1 ≠ A2 ⇒ require SSIM
     1.000000 from `ffmpeg -i B -i A1 -lavfi ssim -f null -`. No output or non-zero exit ⇒ broken.
   - Negative control, mandatory: put `ffprobe` in place of the new binary; every path must fail and the run must
     exit non-zero.
   - Known result for the current build: prores, `-c copy`, mp3 and wav are byte-identical; every VideoToolbox path
     (h264_vt, hevc_vt, overlay PNG, drawtext, scale+crop) is non-deterministic even for the same binary, so those
     are compared by SSIM (all 1.000000). Never demand byte equality on a VideoToolbox path.
4. **After installing:** write the two new sha256 values into `targetsBuilt` of `ffmpeg-daydu.lock.json` and into §1;
   repack the engine payload and run the sidecar gates (a new binary does not reach the installer by itself); delete
   the `*.luu-*` backups; update `LICENSES/` and the in-app licence page.

**Why vid.stab and not `deshake`** (measured when the full build was chosen): `deshake` estimates motion one frame
pair at a time and locks onto the moving subject, so it removed at most about 70 % of synthetic shake, made real
hand-held clips worse (frame-to-frame energy up 20–52 %) and added shake to a still clip. Two-pass
`vidstabdetect` + `vidstabtransform` plans the camera path over the whole clip. Never enable `deshake` by default.
Stabilisation costs about half real time per pass and has two passes, so the UI reports progress in two phases.

## 5 · whisper-cli

`whisper-cli-aarch64-apple-darwin`, static build of whisper.cpp v1.9.3.
sha256 `a419c8883857d38af51c0ac7db3409c4f4aa07fc0806c5bd4fb2efc314631d85`.
Recipe `build-whisper-macos.sh`, pins and flags `whisper.lock.json`, staging `app/dong-goi-whisper.sh`.

- There is no official prebuilt macOS arm64 binary, and **never** `brew install whisper-cpp`: it links Homebrew
  dylibs.
- **The model is not in the installer.** `ggml-PhoWhisper-medium.bin` (1.43 GiB) downloads to
  `appDataDir/whisper-models/` on first use and is checked by sha256 before leaving its `.part` name.
  `check:whisper:bundle` checks both directions: the binary is present, and zero model bytes are in the bundle.
- **Metal marker: `kernel void kernel_add`, not `metal_stdlib`.** With `-DGGML_METAL_EMBED_LIBRARY=ON` the binary
  contains `kernel void kernel_add` once, with OFF zero times, while `metal_stdlib` appears in both. The option
  already defaults to ON in `ggml/CMakeLists.txt`; the check stays to catch a change of that default.

## 6 · sd-cli, llama-server, sky-h3-bridge

- **sd-cli** (stable-diffusion.cpp, Metal): `app/dong-goi-sdcpp.sh` builds the pinned commit; `check:sdcpp:bundle`
  guards it. Weights are not in the installer. MIT notice: `resources/sdcpp/`.
- **llama-server** (llama.cpp, Metal): `app/dong-goi-llama.sh` shallow-clones the official repo at the pinned tag and
  commit, applies `llama-server.patch` (stops reading `config.ini` from system and user folders, so the server
  follows only the app's arguments), builds, and writes sha256, size and the patch hash to
  `llama-server.lock.json`. `check:bundle` compares the binary with the lock and checks the packed copy (system
  libraries only, minimum macOS version, no «using config file»). MIT notices: `resources/llama/`.
- **sky-h3-bridge** (MiniMax engine, Metal only): see `app/native/h3-bridge/README.md`. `app/dong-goi-h3.sh` builds
  it and stages `resources/h3/` (`h3_shaders.metal` + LICENSE).
