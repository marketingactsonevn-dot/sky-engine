# This folder must exist, even when empty

`tauri.conf.json` declares `bundle.resources: { "engine-payload": "engine" }`. `tauri-build` (run by
`cargo check`, `cargo build`, `tauri dev`) refuses to compile when that path is missing:
`resource path 'engine-payload' doesn't exist`. This note is tracked so the folder survives
`git clone`, and `dong-goi-engine.sh` copies it back after building the payload.

Two states:
- **Empty (only this file):** development works (`npm run dev`, `tauri dev`, `cargo check`), but no
  installer can be built. `scripts/check-engine-payload.mjs` (in `beforeBuildCommand`) requires
  `server/serve.py` inside and stops with the exact command to run.
- **Payload present (~1.3 GB, after `bash app/dong-goi-engine.sh`):** `npm run tauri build -- --bundles dmg`
  packs the Python engine and models into the installer. Release procedure: `docs/PHAT-HANH.md`.
