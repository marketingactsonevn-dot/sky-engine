# Windows packaging

Windows packaging is deferred (TAY-A13). Source checks alone cannot validate a Windows installer.

## 0 · Platform contract

The target is Windows x64 with MSVC, WebView2, Rust, Node and Python 3.12. Run `npm run check:windows` from `app/` for the source-level platform checks.

## 2 · Build on Windows

Run `node app/scripts/check-windows.mjs` from the checkout. Use `npm ci` in `app/` and `python engine/bootstrap.py` at the root. After the engine payload and Windows sidecars in §3 are ready, run `npx tauri build --bundles nsis` from `app/` and inspect the installer under `src-tauri/target/release/bundle/nsis/`.

## 3 · Outstanding packaging work

### 3.1 · Python engine

Build the locked Windows wheels, engine payload and writable runtime directories on a Windows host. Exercise startup, readiness reporting, cancellation and process-tree shutdown from the packaged app.

### 3.2 · Sidecars

Restore and verify Windows executables for each enabled workspace. Tauri external binaries use the `-x86_64-pc-windows-msvc.exe` suffix. Validate FFmpeg codecs, the yt-dlp runtime, local AI tools and their notices.

### 3.3 · Download plugins

Package yt-dlp plugins at the runtime path expected by the Windows binary. Confirm a real download using the installed executable.

## 6 · Acceptance

Build on the target OS and open the installed app. Check file paths, native dialogs, long jobs and their cancellation, output files and all three workspace entries on a disposable profile.
