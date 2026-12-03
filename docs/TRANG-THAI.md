# Status and Open Debt

## 1 · Scope

Active open engineering notes and product boundaries. Items that require physical hardware, external media, or Boss decisions stay tracked here; completed fixes are removed instead of kept as history. The [installer handover](BAN-GIAO.md) records the latest packaged build.

## 3 · Named probes (hardware / recorded media required)

| Issue | Open measurement and owner |
|---|---|
| N72 · Fast Cut joins | Measure presented frames and PCM at X5 and ramp 4b on real footage (target gap ≤100 ms, ≤1 frame settled error). See [playback](WS-FAST-CUT-TIENG.md). |
| N73 · Retouch drag | Measure queue, engine, transfer and presentation separately on an 8192×5464 photo (target ≤150 ms). |
| N39 · Fast Cut zoom | Integer zoom step in `zoom.ts` limits the smallest ruler step (locked by `verify-dao-rec.ts`). |
| N-l · Native startup | Measure cold and warm first launch on the packaged `.app`. |

## 4 · Open items by owner

### 4.1 · Fast Cut

| Area | Open notes |
|---|---|
| Preview & joins | Native join timing and AAC padding probe (N72), browser `File` PCM fallback. |
| Rendering | 10-bit HEVC VideoToolbox edge cases and browser-script path limits; libass boxed outline + shadow combination. |
| Tools & tracking | Full-occlusion recovery during object tracking; cut-suggestion accuracy needs hand-cut footage (`TAY-C11`). |

### 4.2 · Retouch

| Area | Open notes |
|---|---|
| Face and hair | Occluded Face Size, bright blond strands on bokeh, extreme forehead smoothing, recipe-8 rim amplitude near lips/nose (preserve semantic guards). |
| Recipes & colour | Preview/export blemish candidate drift at different scales; draft LUT under B&W; CPU fallback parity for GPU colour steps; recipe upgrade native pass on installed build. |
| Studio validation | EXIF serial ambiguity, ICC print-shop proof (`TAY-D13`), native drag latency (N73). |

### 4.3 · Download

Flaky providers (e.g. `missav.ws`) are covered by separated TLS/timeout diagnostics, 1-shot transient probe retry and a Rust `probe_url` wall-clock deadline; re-verify against live `yt-dlp` updates before packaging (`npm run check:download:live`).

### 4.5 · Release notices & external fixtures

- Verify `app/src-tauri/binaries/LICENSES/THIRD_PARTY_NOTICES.md` before external distribution.
- Native parity, face-reshape corpus comparison, RAM calibration (`engine/bench/do_bytes_phien.py`) and durable-write storage tests depend on real studio media/devices (`TAY-B6`, `TAY-C11`, `TAY-D13`).

### 4.9 · Deferred R&D proposals (conditional / Boss decision required)

Numbered product decisions live in [shared contracts](BAY-CHUNG.md) §Q.

| Item | Gate / Decision needed |
|---|---|
| HM-FC-22 LED/PWM flicker removal | Measure FFmpeg `deflicker` on real LED clips first (`TAY-C11`). |
| HM-FC-37 RVM person matting | Only if selfie matting fails measurements; weights stay outside `.app`. |
| HM-FC-30 pure frame plan | Only for a concrete recurring bug; argv must stay byte-identical. |
| HM-KT-27 extra LUT look packs | Rewrite/bake via `app/scripts/gen_look_cuoi.py`; never copy AGPL chains. |
| HM-RT-19 + HM-RT-24 gamut compression & image-anchored grain | Requires a new recipe version (§Q-4). |
| HM-RT-28 headroom > 1.0 (Exposure/Highlights) | Changes float32 `0..1` invariant (`BAY-RETOUCH.md` §A-6); requires Boss decision and a new recipe. |
| HM-RT-34 RAW camera-JPEG curve match | Needs ~20 `.CR3` files (`TAY-C11`) and UI target decision. |
| HM-AI-12 + HM-KT-16 Apple Vision subject mask | Survey only; measure IoU against BiRefNet/SAM on hand-masked photos (`TAY-C11`). |
| HM-KT-10 app-wide RAM-budget job queue | Reopen only with measurements on a ≤32 GB machine. |

### 4.10 · Manual acceptance

See [manual device and media checks](USER-CAN-KIEM-TRA-BANG-TAY.md).

## 6 · ⏸🔒🅥2 Deferred — do not start without Boss order

🔒 **Camera workspace** · ⏸ **Windows packaging** ([guide](BO-CAI-WINDOWS.md); `TAY-A13`) · 🅥2 **Large-angle Head Pose (3DMM)** · 🅥2 **Lens and advanced geometry** · ⏸ **Advanced Collage** · ⏸ **Shared Design renderer for export** · ⏸ **Fast Cut watermark browser extension** · ⏸ **Generated eyelash strands** · ⏸ **Clip → PiP** ([contract](WS-FAST-CUT.md) §3.3) · ⏸ **MI-GAN instead of LaMa** · ⏸ **Remote/cloud repo backup**.

## 7 · 🚫 Out of scope — closed decisions

- **Apple notarisation**: ad-hoc signing with macOS "Open Anyway".
- **Product defaults kept as-is**: `TRAN_TRANG_DA = 0.5`, `--color-ok-line`, `vidstab` optional/off, templates create a new project, Design undo limit 80 steps, 8 wedding looks + 4 video effects optional, 12 chars/sec editable subtitle start duration, culling never auto-rejects, `@1600` settle memo `K = 2`, `RETOUCH_GPU_MAU` off by default, `hair_leak_pct` threshold `30.0`, face reshape `±100` with `reshape._KEP`, scatter-merge pulls clips together, preview-corner zoom buttons kept, WKWebView `2²⁸ px` canvas ceiling with banding fallback.
- **Not adopting**: video-only preview proxies (decoding is not the bottleneck), ComfyUI, paid LUT packs, IC-Light, skin-colour matching, foundation, Smart Objects, Artboards, Layer Comps, Adjustment Layers in Design, Blend-if, AGPL model weights/code.
