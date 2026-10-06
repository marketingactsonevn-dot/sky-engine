# SKY Engine — macOS installers

SKY Engine is an all-local post-production app with four workspaces: Retouch (portrait photos), Fast Cut (cut long
footage by a shot log), Download (save online video/audio) and MiniMax (on-device AI video). No account, no cloud:
photos, footage and prompts stay on this Mac.

## What this folder holds

| File | What it is |
|---|---|
| `SKY Engine <X.Y>.dmg` | the installer. The folder keeps only the newest one; installers are not in git |
| `updates.json` | the update manifest for the newest installer, uploaded to the Drive folder the app checks |
| `README.md` | this file |

The build procedure is `docs/PHAT-HANH.md`; the current release (version, `seq`, build stamp, sha256) is recorded in
`docs/BAN-GIAO.md` §2. The short guide inside the DMG (`HUONG DAN.rtfd`) is generated from
`app/src-tauri/huong-dan-ban-cai.html`; keep its model-pack size (~144 GB) and model folder
(`/Users/Shared/AI_LIBRARY/SKY_Engine`) consistent with this file.

## Requirements

- macOS 13.3 Ventura or later, Apple Silicon (M1 or newer). There is no Intel build.
- About 1.5 GB of disk for the app. MiniMax needs ~150 GB more per model pack (~290 GB for both), downloaded
  separately.
- 8 GB RAM works; 16 GB is smooth for photos above 40 MP. MiniMax holds ~26 GB in RAM; below 96 GB choose «Low Memory».
- Nothing else to install: FFmpeg, yt-dlp, the image engine and its models are inside. Python 3.12 ships as a separate
  package in the DMG and only Retouch needs it.

## Install

1. Open `SKY Engine <X.Y>.dmg`. It shows four items: the app, `Applications`, `CAI PYTHON 3.12.pkg` and
   `HUONG DAN.rtfd` (the guide).
2. Drag `SKY Engine` onto `Applications`.
3. Run `CAI PYTHON 3.12.pkg` once per Mac. Do not substitute Python 3.13 or 3.14: the engine's libraries target 3.12.
   If you skip it, the app still opens but shows «Chưa cài Python 3.12» (Python 3.12 is not installed) next to the
   red chip, with «Mở bộ cài Python» (Open Python installer); install, then click «Kiểm lại» (Check again).
4. If an older copy is named «Retouch Engine» or «SKY ENGINE» (upper case), move it to the Trash first. The disk is
   case-insensitive, so dragging the new app over «SKY ENGINE» keeps the old name. Photos, presets and settings live
   outside the app and are kept.

## First launch

- **«Apple could not verify "SKY Engine" is free of malware»** — the app is signed ad hoc, without an Apple Developer
  ID. Click **Done**, not Move to Trash.
  - macOS 15 or later: System Settings → Privacy & Security → Security → **Open Anyway**, enter your password, open the
    app again and click **Open**. Right-click → Open no longer works. Needed once per install.
  - macOS 13–14: right-click the app → Open → Open.
  - «damaged» after AirDrop or Drive: run `xattr -cr "/Applications/SKY Engine.app"` in Terminal. It only removes the
    download quarantine flag.
- **Folder access prompts** (Desktop, Documents, Downloads): click **Allow**. If you denied one, files there fail with
  «Operation not permitted»; re-enable it in System Settings → Privacy & Security → Files and Folders → SKY Engine, then
  restart the engine.
- The image engine needs 10–20 seconds to start (it loads the face models). The version chip in the header is grey
  when ready and red when not; «Khởi động lại engine» (Restart engine) sits next to it. Fast Cut, Download and MiniMax
  work immediately.

## Verify an installer

```bash
cd releases
shasum -a 256 "SKY Engine <X.Y>.dmg"                              # must equal "sha256" in updates.json
hdiutil attach "SKY Engine <X.Y>.dmg"
codesign -v --deep --strict "/Volumes/SKY Engine <X.Y>/SKY Engine.app"   # seal intact
hdiutil detach "/Volumes/SKY Engine <X.Y>"
```

The installer name carries the version; the exact build is the stamp `<hash> YYYY-MM-DDTHH:MM` shown on the «build …»
line in Control Center (or on hover over the version chip). It must equal `build` in `updates.json`. Check the seal on
the app inside the DMG: launching the installed app lets the engine write cache files into its bundle.

## MiniMax model packs (not in the installer)

MiniMax H3 needs model packs of ~144 GB each, downloaded once per Mac in Control Center → MiniMax: the core video pack
(FL2VA) unlocks T2V and F2V; the reference pack (Ref2VA) unlocks Reference. Downloads resume after a pause or quit. The
default folder is `/Users/Shared/AI_LIBRARY/SKY_Engine`, outside the app, so app updates never re-download the models.
The folder can be changed only while no pack is mid-download. The app warns (without blocking) when a download would
leave less than 400 GiB free. Putting the weights in the DMG is deliberately avoided: every update would re-download
hundreds of gigabytes.

## Updates

- The app reads `updates.json` from Boss's public Drive folder «SKY Engine Update» at most once per ~20 hours, and on
  demand with «Kiểm tra bản mới» (Check for updates) in Control Center. A newer build shows a banner with Release
  notes · Download · Skip this version.
- It never downloads or installs by itself: install the new DMG by hand as above. Settings and models are kept. If a new
  feature seems missing after an update, restart the engine from Control Center.
- `updates.json` fields: `version`, `seq` (order across numbering resets), `build`, `url` (the Drive folder link),
  `minMacos`, `sha256`. `make-dmg.sh` regenerates the file next to each new DMG and resets `url` to a placeholder;
  restore the committed `url` (`docs/PHAT-HANH.md` §6.3).
- Publishing means uploading the new `.dmg` and `updates.json` to the Drive folder; that is Boss's step.

## Reporting a problem

Control Center → «Gom log để gửi» (Collect logs to send) creates `SKY-Engine-log-<date>-<time>.zip` on the Desktop:
engine log, startup log, session and machine info, no photos and no MiniMax prompts. «Mở thư mục log» (Open log folder)
opens `~/Library/Application Support/RetouchEngine/logs`. Include the «build …» line from Control Center.

## What the installer contains

The app, the image engine with its Python libraries and seven AI models (face detection, subject segmentation, object
removal), static FFmpeg + ffprobe (GPL v3), yt-dlp + Deno, the MiniMax H3 bridge (`sky-h3-bridge` + Metal shaders),
`llama-server`, and the LUT library with previews. No model weights for MiniMax or AI text are bundled.
