# sky-h3-bridge

Sidecar between Tauri and h3-metal (MiniMax engine, macOS Metal only). Links `libh3.a` from pin
`8974cc055ea9c02fcd14cc27dfda3e1027c05153` (antirez/h3.c) and speaks **JSONL v1** on stdin/stdout. stdout carries only
protocol; logs go to stderr. An H3 crash or OOM kills only this process; the app spawns a new bridge.

**Protocol v1.** Commands: `probe · load · generate · cancel · release · status · shutdown`. Events: `ready · status ·
progress · preview · done · cancelled · error`. `protocol.h/.c` ↔ `src-tauri/src/minimax/protocol.rs` ↔
`scripts/minimax/check-protocol.mjs` must match word for word.

**Cancel:** at this pin `h3.c:h3_progress_emit` treats a **non-zero** callback return as cancel; the bridge returns `1`
when `cancel_requested` is set. **Preview:** 24-bit BMP (WKWebView cannot show PPM), `step-%04d.bmp` in the
`previewDir` Rust sends (Rust owns cleanup and the path allowlist); none sent, no preview.

**Runtime.** h3 opens `h3_shaders.metal` by a path relative to the CWD (`h3_gpu.m`): spawn the bridge with CWD = the
folder holding it (installed: `Resources/h3/`). `H3_FFMPEG`/`H3_FFPROBE` (`h3_ffmpeg.c`) point h3 at the bundled
ffmpeg.

**Lifecycle.** Start prints one `ready` (device `"unprobed"`), loads nothing. `probe` reads device/model info and
frees the context. `generate` keeps a context (cache on in Memory mode Fast) and runs on its own pthread so
`cancel`/`status` get through. A failed or cancelled job deletes its partial output. `release` = `h3_cache_clear` +
`h3_free`. `shutdown` or stdin EOF: cancel, join, exit 0.

**Build.** `make` relinks `libh3.a` + `h3.h` from `H3_SRC` (default `~/Library/Caches/SKYEngine/h3-metal/src`);
`bash app/dong-goi-h3.sh` rebuilds that cache from the pin, builds the bridge, stages
`src-tauri/binaries/sky-h3-bridge-<triple>` and `h3_shaders.metal`. `jsmn.h`: zserge/jsmn (MIT),
bodies in `jsmn.c`.
