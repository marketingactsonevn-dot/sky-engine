# WS-MINIMAX — MiniMax workspace (local AI video on `h3-metal`)

> **Last updated:** 2026-09-27.
> AI video generated on this Mac. Paths are relative to `app/src/minimax/` unless stated; the repo-root `engine/` is the
> Retouch Python engine. **Elsewhere:** open debt → `TRANG-THAI.md` · Boss-only actions → `USER-CAN-KIEM-TRA-BANG-TAY.md` ·
> full rules: `BAY-NATIVE.md` (§N · §N-bis · §N-ter · §N-quater) and `BAY-CHUNG.md` (§O) · DMG runbook → `PHAT-HANH.md`. No Windows build:
> the bridge links `Metal` + `MetalPerformanceShadersGraph` (`BO-CAI-WINDOWS.md` §3.4).
> 🚫 **Agents never run MiniMax video generation on their own** (T2V, F2V, reference, continuation, queue measurement or a
> direct engine/bridge generate call) — only on an explicit Boss order (`TAY-E5`). Acceptance that needs real generation is
> UNVERIFIED.

<!-- muc-luc: generated from the ## / ### headings — rebuild with `node app/scripts/check-so.mjs --mucluc`, do not edit by hand -->
**Contents** — read the section you need, not the whole file. Line numbers: `grep -n '^## \|^### ' docs/WS-MINIMAX.md`

- 1 · What it is
- 2 · Code map
- 3 · Main flows
  - 3.1 · Model Manager — 268 GB outside the app
  - 3.2 · Runtime bridge and generation
  - 3.3 · Three quality presets
  - 3.4 · Three engine ceilings
  - 3.5 · Library, cleanup, packaging
  - 3.6 · Upscale mode — Lanczos (not AI) and Real-ESRGAN (AI)
  - 3.7 · Engine block in Config Hub
  - 3.8 · Links out of the workspace
- 4 · Gates
- 5 · Debt
- 6 · Pitfalls
  - 6.5 · Gates green, installed app dies on every run
  - 6.14 · One primary action per screen
  - 6.15 · The history record is captured at CLICK time
  - 6.16 · A long run stays visible across tab switches
  - 6.17 · Generate and the queue worker share the stage
  - 6.18 · A useEffect registration dies in another workspace
  - 6.19 · An abnormal bridge death must not leave grandchildren
  - 6.20 · The bridge door must CLOSE on failure, never fall back to the real bridge
- 7 · Shortcuts
- 8 · Preset measurement — the minimax:do-preset tool
  - 8.5 · The trap: measurements drift within a session
<!-- /muc-luc -->

---

## 1 · What it is

AI video from the **MiniMax H3** checkpoint, generated entirely on this Mac by `h3-metal` (Metal/MPSGraph).

- **Layout:** preview left with RAM strip and `Release Memory`; Create column right (mode → input → aspect → duration →
  quality → memory → seed → Generate + «Thêm vào hàng chờ», add to queue); bottom strip Library / History / Queue. Missing
  model ⇒ a callout with an «Open Config Hub» button.
- **Tab switches keep choices** (`nhapF2v`, `nhapReferences`), but a request reads only the open tab — never frames and
  references together; `services/kiemDauVao.ts` drops draft files that vanished and names them. `check:minimax:create`.
- **Four tabs** T2V · F2V · Reference · Upscale, but `MiniMaxMode = 't2v' | 'i2v' | 'reference'`: `modeForTab('upscale')`
  returns `null` because h3 has no upscale mode. **Upscale defaults to ffmpeg Lanczos + `unsharp`, which is NOT AI**;
  Real-ESRGAN (AI) runs only when chosen (§3.6).
- **Pins:** weights outside the `.app` in `/Users/Shared/AI_LIBRARY/SKY_Engine/MiniMax-H3/` (FL2VA + Ref2VA, 268 GB) · engine
  `8974cc055ea9c02fcd14cc27dfda3e1027c05153` (`antirez/h3.c`) · model revision `42ed227ee7df40d41602854ae760620d6eb651fe`
  (`MiniMaxAI/MiniMax-H3`).

## 2 · Code map

- **React:** `store/useStore.ts` (own state). `host.ts` is the ONLY bridge to Rust (closed `invoke` whitelist, `minimax://`
  channels; `check:minimax:ipc`); `hostShell.ts` exits to the app shell. `core/`: `capabilities.ts` (§3.4) · `presets.ts` · `history.ts` (seed is
  a STRING: 64-bit does not survive `Number`) · `modelManifest.generated.json` (Rust `include_str!`s the same file).
  `mockAdapter.ts` exists only in DEV (`?mmDemo=`).
- **Rust** (`app/src-tauri/src/minimax*`): `minimax.rs` (IPC, runtime, 90 s cancel watchdog) · `paths.rs` · `bridge.rs`
  (`process_group(0)`) · `protocol.rs` · `phongto*.rs` · `khungcuoi.rs` · `nhanai.rs` · `hangcho.rs` · `nhatky.rs` (daily log
  in `~/Library/Logs/SKY Engine/`). Keep `app/src-tauri/third-party/h3-metal-LICENSE.txt` (MIT, verbatim).
- **C sidecar** `app/native/h3-bridge/` (`SKY_H3_MAX_REFERENCES 16` = array size, `SKY_H3_ENGINE_MAX_REFERENCES 12` = engine
  ceiling, `_Static_assert` between them); `README.md` has the upstream callback semantics. `app/dong-goi-h3.sh` builds bridge
  + shader. Scripts: `app/scripts/minimax/` (argv fixtures are shared by cargo tests and JS gates).

## 3 · Main flows

### 3.1 · Model Manager — 268 GB outside the app

- Only packs `fl2va` and `ref2va` (82 files, 144.05 GB each), never the whole 498 GB repo.
- **Store order** (`kho_mac_dinh()`): ① `<KHO_CHUNG>/MiniMax-H3/` if it HOLDS models (§6) · ② `~/Library/Application
  Support/SKY Engine/Models/MiniMax-H3/` (on Boss's Mac a symlink to ① — keep it) · ③ the user's choice
  (`minimax-settings.json`).
- **Download:** `/usr/bin/curl --continue-at -`, one file at a time, into `<store>/.downloads/<PACK>/<path>.part`, renamed only
  at the manifest size. Pause keeps `.part`; Cancel deletes the pack folder of the store recorded at start (`SoTai::root`).
  Changing store is blocked while `dang_do()` (Paused counts).
- Installed = all files at the right size + `h3 --info -d <store>` exits 0; FL2VA alone is Ready. The licence must be accepted
  for the pinned revision (`LICENSE_ACCEPTANCE_REQUIRED`). Download outside the app:
  `node app/scripts/minimax/tai-model-nen.mjs fl2va`.

### 3.2 · Runtime bridge and generation

`generateService.ts` → `host.ts` → `minimax.rs` → `sky-h3-bridge` (C) → `libh3.a` → Metal → MP4.

- **JSONL v1** on stdin/stdout, 7 commands and 7 events; stdout carries ONLY protocol. One vocabulary in `protocol.{h,c}` ↔
  `protocol.rs` ↔ `check:minimax:protocol`. ⚠️ Upstream `on_progress`/`on_frame` returning non-zero means CANCEL.
- **Lazy:** launch neither spawns the bridge nor maps weights. Rust picks the memory mode (RAM ≥ 96 GB ⇒ `fast`, else
  `lowMemory` with `ssd_streaming`). Release Memory = `h3_cache_clear` + `h3_free`.
- **Cancel:** atomic flag in the callback; the 90 s Rust watchdog is the only killer — it kills the WHOLE process group, emits
  `cancelled` and deletes partial output. A dead bridge ⇒ `BRIDGE_DIED`, and the next run spawns a new one.
- **Runtime:** CWD = `Resources/h3/` (h3 opens its shader by relative path); h3's ffmpeg is the sidecar via `H3_FFMPEG`
  (§6.5). `preview_denoise` is OFF. The log is redacted at source (prompt → length).
- **Output** `~/Movies/SKY Engine/MiniMax/H3_<date>_<time>_<id6hex>.mp4`: no prompt in the name, NEVER overwritten; Rust picks
  and records an empty seed. Quitting mid-run asks first.

The shortest run is 22 frames (upstream's decoder chunk). Findings behind the defaults:
1. Reference order matters (`[A,B]` ≠ `[B,A]`); blend quality is NOT concluded (the test images were flat colour).
2. F2V at 6 steps lets the subject dissolve from about frame 14; 20 steps hold it; with an end frame 6 steps also hold.
   **Frame 0 always equals the input image.** So there is no 6-step level: default `balanced` 20, fastest `draft` 10, and
   F2V + Draft shows «Fewer steps: the F2V subject can drift from the start frame.» The choice is not a saved setting; it
   survives tab switches, the Retouch bridge, «Dùng lại» (use again) and history load. `check:minimax:ui-core`.
3. RSS lies; measure `footprint(1)` (§6).

### 3.3 · Three quality presets

`PRESETS`: `draft` 10 steps · `balanced` 20 (default) · `high` 30, all `ditLayers` 50 and `denoiseReuse` 1 = upstream
`H3_PARAMS_DEFAULT`. Not `layers 45` (SSIM against the converged result sticks at 0.903, so Draft would not predict the real
result); not `reuse 2` (9 of 20 steps skip the real DiT). Time at real sizes is unmeasured (§8). `reuseRun.ts` restores
presets by NAME: records store intent.

### 3.4 · Three engine ceilings

- **Render canvas** (`h3.c:500-508`): sides ≥ 32, multiples of 32, same aspect ⇒ a short ladder; use `renderLadder()`. All
  runs send 0/0 today; enabling it needs both the `MiniMaxRequestDraft` fields AND `validateRenderCanvasRequest` in
  `validateRequest`.
- **Ref2VA ceiling 12** (`h3.c:582`), not the bridge's 16; blocked in JS, C and the engine.
- **Vision budget:** no hard threshold exists (threadgroup memory, machine-dependent). Do not invent one.

**One source (HM-KT-14):** `H3_CAPABILITIES` (`maxReferences` 12 · `canvasMultiple` 32 · `maxPixels` 768×1344 · `fps` 24 ·
`5+17n` · `maxFrames` 362), each with `source` (file:line at the pin) and verbatim `evidence`. Bare ceiling numbers are banned
in `src/minimax`; app choices (presets, `LONG_CLIP_WARN_FRAMES` = 124) stay out. A new pin = update the table;
`check:minimax:nangluc` re-checks `evidence`. Past `LONG_CLIP_WARN_FRAMES` a note suggests several scenes joined in Fast Cut
— never a number of minutes; Generate stays enabled.

### 3.5 · Library, cleanup, packaging

- **History:** 100 records, written only in `completeGenerate` to `sessions/minimax-history.json` (atomic; `.prev` not yet
  read on corruption). References keep only `kind` + `displayName`, anchors only the file name; excluded from log bundles.
  The Library is built FROM history.
- Delete goes through `ConfirmPopover` → `minimax_delete_output` (`.mp4` only, no live job).
- **Cleanup** key `minimaxTemp` removes ONLY `sky-h3-preview/*` older than 24 h — never the model store, `.downloads` or
  outputs (negative test `minimax_temp_khong_cham_kho_model`). `sky-h3-khungcuoi/` and `sky-h3-khungdau/` are not cleaned
  (debt).
- `check:minimax:bundle` (bridge runs inside `.app`, licence, shader, zero weights) runs from `desktop:dmg`.

### 3.6 · Upscale mode — Lanczos (not AI) and Real-ESRGAN (AI)

- h3 has no super-resolution. «Phóng bằng» (upscale with) picks **Lanczos + `unsharp`** (default) or **Real-ESRGAN compact**
  (`realesr-general-x4v3`, BSD-3). The Lanczos callout keeps its "not AI" sentence (`check:minimax:upscale` forbids removing
  it); the AI callout states flicker and slowness up front and is dimmed with a reason when model or engine is missing.
- Own path: `phongto.rs`, `minimax_upscale_*`, channel `minimax://upscale`. The AI branch (`phongto_ai.rs` →
  `python -m retouch.phong_to_video`) shares job record, cancel and events with Lanczos. Missing model/engine ⇒
  `AI_MODEL_MISSING` / `AI_ENGINE_MISSING` BEFORE the job starts; NEVER a silent fall-back to Lanczos.
- AI output reuses `phongto.rs`'s encoder functions and renames `.<name>.dangghi` only when Python exits 0; cancel kills
  Python's group. One colour matrix both ways (`BAY-FAST-CUT.md` §C-75). Rotated sources come out upright; source
  metadata and an «AI-generated» label are kept. Anamorphic sources are not handled.
- **Encoders by size** (measured on the bundled binary): `h264_videotoolbox` ≤ 4096 per side (`TRAN_MOI_CANH_H264`),
  `hevc_videotoolbox` ≤ 8192 (`TRAN_MOI_CANH`); above ⇒ REFUSE with a reason. Factors `MUC_PHONG_HOP_LE = [2, 4]`.
- **Labels:** AI upscales write `comment=AI-enhanced video — Real-ESRGAN upscale on this Mac (SKY Engine)` +
  `description=IPTC digital source type: compositeWithTrainedAlgorithmicMedia` (Real-ESRGAN invents texture, so not
  `algorithmicallyEnhanced`). Lanczos adds no label and keeps source labels.
- **Model:** `node app/scripts/minimax/tai-esrgan-video.mjs` reads the catalogue in `app/src-tauri/src/esrgan.rs` and installs
  only on a byte + sha256 match (4 866 417 B, `1940a93e…f112`, BSD-3-Clause, Hugging Face revision `c6a97170`). Model store:
  Retouch's `esrgan` family (`WS-RETOUCH-ANH.md` §6.3).
- «Phóng to cái khác» (enlarge another) drops the old source and result but keeps factor, engine and Library; repeating on
  one source goes through «Thử lại» (retry). `check:minimax:ui-core`.
- Measured on one clip only (~4.3 s/frame; CoreML beats CPU and is tried first). Remaining work: `TRANG-THAI.md` §4.4.

### 3.7 · Engine block in Config Hub

`src/components/EngineBlock.tsx` serves all four hubs; `mode` tells the truth: Download `hot` (yt-dlp updates live); Fast
Cut, Retouch and MiniMax `withApp`. `withApp` has NO download button — an «Update» button without a download path is a FAKE
button. `check:engineupdate`.

### 3.8 · Links out of the workspace

Nothing presses Generate on its own; links only build a draft or enqueue.

**① Open in Fast Cut + continue scene (HM-AI-01).** `lib/moTrongFastCut.ts` (queue shared with Download; `src/minimax` never
imports `cut/`). The last frame comes from `minimax_extract_last_frame` (`khungcuoi.rs`, `-sseof -0.5`, with an `-ss`-after-`-i`
fallback for MPEG-TS; `-sseof -0.15` yields frame N−3 and is the gate's red control). `applyContinueFromLastFrame` =
`applyRunAgain` + F2V + that start frame; a set end frame is kept. `check:minimax:khungcuoi`.

**② Retouch → F2V start frame + AI label (HM-AI-18).** ⚠️ h3 STRETCHES start frames and references
(`H3_IMAGE_FIT_STRETCH`); end frames use `COVER`. So the start frame is cropped to the exact aspect first. Path: Retouch
«Clip động» (`WS-RETOUCH-AI.md` §1) → `lib/moTrongMiniMax.ts` (codes `CHUA_NOI` · `BUSY` · `KHUNG_HONG` · `XUAT_HONG`) →
`lib/xuatKhungDau.ts` (face-tracked PNG, EXIF removed) → `$TMPDIR/sky-h3-khungdau/` → `nhanKhungDau.ts` (registered at module
level, §6.18). Retouch never imports `src/minimax/**`. `check:minimax:khungdau`.
**Every H3 video is labelled:** `nhanai.rs` writes `comment=AI-generated video — MiniMax H3 on this Mac (SKY Engine)` +
`description=IPTC digital source type: trainedAlgorithmicMedia` with `-c copy` before the job record closes; on failure the
video is kept and the log says so. `nhanai::chot_ket_cuc` takes no mode or input, so every generation path passes through it.

**③ Multi-run queue (HM-AI-16).** Rules live in Rust (`hangcho.rs`, atomic `sessions/minimax-queue.json`); the frontend
only reads `hangCho` — never patch the queue into `generateService`. Generate and the worker share `nhan_viec_generate`; the
job record alone enforces one run at a time (§6.17). Launch ⇒ paused, stale `running` ⇒ `INTERRUPTED`; job missing > 5 s ⇒
`OUTCOME_LOST`; no automatic re-run; chained scenes use the parent's real last frame and size; an empty queue stops itself;
ceiling 100 items (`QUEUE_FULL`).

**④ Background chip and hang watch (HM-AI-02 · HM-KT-26 · HM-AI-10 · HM-KT-09).** `services/chipNen.ts` mirrors the store
into the shared header chip. `giamsat.rs` opens ticket `CANH_SINH` before `generate` reaches the bridge and closes it on
every exit. Suspect/severe thresholds (warnings only): `video VAE decode` 480/900 s (slowest measured 297.6 s, §8.5) ·
`denoise` 300/600 · load 600/1200 · other 300/600. Stops go through `lenh::kill_group` (`BAY-NATIVE.md` §N-sexies-6);
curl in `minimax/download.rs` is the last spawn without its own group (`check:rust:khuon` RK-05).

## 4 · Gates

`npm run check:minimax` bundles the leaf gates listed in `app/package.json` (`check:cum` catches a missing leaf); the main
ones are named beside the rule they guard. `check:minimax:lifecycle` and `check:minimax:mux` exercise the REAL bridge binaries
without loading a model.

`check:minimax:bocuc:app` · `check:minimax:bundle` · `check:minimax:live` · `check:minimax:gen-that` ·
`check:minimax:acc27` are exempt from `check:tatca` (`MIEN_TRU`); manual schedule in `PHAT-HANH.md` §1.2 and §4.
🚫 **`gen-that` and `acc27` GENERATE REAL VIDEO — agents never run them** (`TAY-E5`). Read the log for `PASS`; both exit 0
when weights are missing.

`check-bundle-minimax.mjs` item 1b: the bridge's Mach-O UUID inside `.app` equals the pinned build, plus strict codesign. The
bridge binary must be mode `100755` in git. **Fake bridge for no-generation tests:** `app/scripts/tukiem/chay-do-mmgia.mjs`
(`?kichban=mmgia`) runs a hashed script that speaks JSONL as `sky-fake-bridge/1` and loads no model; any real `sky-h3-bridge`
child is RED; `--doi-chung` deletes the fake after hashing to prove there is no fall-back. Not yet run on the installed app
(`TRANG-THAI.md` §4.11).

## 5 · Debt

Open debt: `TRANG-THAI.md` §4.4. Standing decisions: keep the `h3-metal` pin until a concrete compatibility or quality
benefit appears (⏸, `TRANG-THAI.md` §6); F2V defaults to 20 steps to keep the subject (§3.2 item 2) — a product choice from
recorded findings, not a new measurement. Everything that needs real generation (MM4, 27.6/27.7/27.11, Ref, H28/H29,
real-model E5 runs) is UNVERIFIED (`TAY-E5`). Native acceptance of the latest batch was not run, by Boss's decision, and is
recorded as debt (`TRANG-THAI.md` §4.11).

## 6 · Pitfalls

Short forms of rules in `BAY-NATIVE.md` and `BAY-CHUNG.md`:
- **Boss's Mac is not a build machine** (§O): no fake load; background jobs end themselves (`timeout 60 …`).
- **Disk-touching tests fail per machine** (§N-bis-1): disk, env, clock and network are test arguments.
- **Store switched to an empty place** (§N3): ask "does it HOLD models?", not "does the folder exist?"
  (`kho_chung_rong_khong_cuop_kho_cu_dang_co_model`).
- **Cancelled Paused pack leaves `.part`** (§N2): `SoTai::root` remembers the store at start; re-read state after silent cleanup.
- **Bar at 100 % too early** (§N-ter-2…4): measured phase weights in `core/phases.ts` (`check:minimax:phases`);
  `preview_denoise` cost 28–30 s per step, so it stays off.
- **`cp` over a binary ⇒ `Killed: 9`** (§N-ter-5): `rm -f`, `cp`, `codesign -f -s -` (in `dong-goi-h3.sh`).
- **Outcome after the button changed** (§N1): "awaiting outcome" is ONE named function; `check:minimax:ketcuc`.
- **Pause/Cancel are idempotent** (§N4): `NO_ACTIVE_DOWNLOAD` is a normal result.
- **Mocks must speak engine codes** (§N5): `check:minimax:ketcuc` reads codes from `native/h3-bridge/*.c`.
- **Warm context skews timings** (§N-bis-3): label runs cold or warm; memory by `footprint(1)`, never RSS.
- **Reading engine docs** (§N-quater): code beats prose beats tables; never invent a threshold; on a pin bump run
  `check:minimax:nangluc`.
- **Models never in the `.app`** (§N-bis-2): `check:bundle` scan · store outside the app · no `rsync` from `/Users/Shared`.

### 6.5 · Gates green, installed app dies on every run

§N-ter-1. Gates spawned the bridge with the default env, so h3 used a PATH ffmpeg with libx264; the installed sidecar lacked
it and h3 hard-codes `-c:v libx264 -preset fast -crf 18` ⇒ every render failed at the end. Engine gates must run with the
installed app's files and env; a missing sidecar is a LOUD skip, never a PATH fallback. `check:minimax:mux` covers it.

### 6.14 · One primary action per screen

Inside `MiniMaxWorkspace` every tab × state has EXACTLY ONE `bg-brand` button — the Create column's (header EXPORT excluded).
`check:minimax:layout` group 11 counts it, with a negative control.

### 6.15 · The history record is captured at CLICK time

`beginGenerate` freezes `genSnapshot` (`MiniMaxGenSnapshot`); the request and the history record are built from it, never from
live state (editing the next scene during a render once rewrote the old video's record). It clears on done · cancelled ·
error · reset; the queue follows the same rule. `check:minimax:ui-core`.

### 6.16 · A long run stays visible across tab switches

The workspace body draws `LuotDangChay`, gated by `tabHasEngine(modeTab)`, above the Library drawer (`z-40` over `z-30`).
`check:minimax:layout` group 7-bis.

### 6.17 · Generate and the queue worker share the stage

`startGenerate` must NOT `failGenerate` when the stage already holds a worker run (a `BUSY` race once erased it). The queue
touches `requestDangChay` only via `nhanLuotHangCho` (idempotent) and `ketCucHangCho`; outcomes reach the generate channel
before the queue. `check:minimax:hangcho`.

### 6.18 · A `useEffect` registration dies in another workspace

`MiniMaxWorkspace` mounts only when selected, so the Retouch bridge registers at MODULE level (`dangKyCauRetouch()`). `lib`
files never import the shell store; the caller injects the workspace switch.

### 6.19 · An abnormal bridge death must not leave grandchildren

h3's ffmpeg is a grandchild in the bridge's process group. On an abnormal EOF `bridge.rs` kills the whole group before
reporting `BRIDGE_DIED` (cargo `e5_bridge_that_bi_giet_giua_muc_2`). Still open: a hung muxing ffmpeg delays `BRIDGE_DIED`
until it exits (harmless; it exits when its input closes).

### 6.20 · The bridge door must CLOSE on failure, never fall back to the real bridge

`chon_bridge`: with `SKY_H3_BRIDGE` set, use exactly that file or nothing; with `SKY_H3_BRIDGE_SHA256` set, the hash must match
at use time. Self-test (`SKY_SELFTEST=1`) accepts only a hashed fake bridge; the real bridge also needs
`SKY_SELFTEST_BRIDGE_THAT=1`, reserved for Boss-ordered runs and set by no gate. Cargo `cua_bridge_dong_khi_hong` proves six
failure paths never reach the real bridge.

## 7 · Shortcuts

`lib/phimTat/dangKy.ts` + `hooks/usePhimTatMiniMax.ts`: `⌘L` prompt · `⌘↩` Generate · `⌘.` cancel · `⌘O` open video ·
`⌘⇧R` release memory · `⌘J` Library. `⌘↩` CLICKS `[data-minimax-tao]` because only `CreateAction` computes `blocked`. The
Library drawer is a MODAL (focus trap, Esc closes); shortcuts are blocked under a modal except `⌘.`, which still cancels when
the Library is the only open modal. `check:minimax:layout`.

## 8 · Preset measurement — the `minimax:do-preset` tool

Measures seconds and RAM per preset on THIS machine at the real size. `BENCH_B` (`BENCH_B_WIDTH/HEIGHT/FRAMES =
1344/768/124`, `app/scripts/minimax/preset-bench.ts`) is still EMPTY. The real run generates video and holds the GPU for
hours: it is deferred (⏸ `TAY-E3`) and runs only on a Boss order — agents never pass `--that`.

- **Dry run first:** `npm run minimax:do-preset` prints the commands and exits; frame counts must be `5 + 17n`.
- **Real run (Boss order):** `npm run minimax:do-preset -- --that --doi-chung`, on an idle machine. Only denoise reacts to
  presets, so state savings against the TOTAL; watch the videos, because SSIM misses layout changes.
- **Recording:** fill `BENCH_B`, then `npm run check:minimax:preset-bench`. While it is empty the gate requires
  `core/presets.ts` to keep saying «CHƯA AI ĐO» (not measured). The seconds are never a promise: the UI must not show "about
  N minutes left" (`check:minimax:ui-core`, `check:minimax:do-preset`).

### 8.5 · The trap: measurements drift within a session

The same `video VAE decoder` work took **297.6 → 256.8 → 225.0 s** in three consecutive runs — enough to reverse a conclusion.
`--doi-chung` re-runs the first preset at the end and prints «TRÔI TRONG PHIÊN» (in-session drift); a difference smaller than
the drift is noise. The same configuration on two days differed by 19 %, so never compare rows from two sessions.
