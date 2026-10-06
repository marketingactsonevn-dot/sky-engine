# WS-RETOUCH-AI — Retouch AI tab

> **Last updated:** 2026-09-27.
> The Retouch **AI** tab and the AI pieces shared with the engine. Everything runs on this Mac; no external service.
> **Open when** editing `components/panels/AiPanel.tsx`, `lib/aiErase.ts`, `lib/sdcpp/**`, `components/VungChonOverlay.tsx`,
> `app/src-tauri/src/{sdcpp,kho_model,yolox,sam,gdino}.rs`, `app/dong-goi-sdcpp.sh` or
> `engine/retouch/{detect,ground,segment_anything,inpaint_lama,ai_ghep,nha_model}.py`. Paths are relative to `app/src/`
> unless stated; `engine/…` is the Python engine at the repo root.
> **Elsewhere:** code map, gates, limits, pitfalls B1–B13 → `WS-RETOUCH.md` §2 · §3 · §4 · §5; pipeline and export →
> `WS-RETOUCH-ANH.md`; Design and Album → `WS-RETOUCH-THIETKE.md`; open debt → `TRANG-THAI.md`.

<!-- muc-luc: generated from the ## / ### headings — rebuild with `node app/scripts/check-so.mjs --mucluc`, do not edit by hand -->
**Contents** — read the section you need, not the whole file. Line numbers: `grep -n '^## \|^### ' docs/WS-RETOUCH-AI.md`

- 1 · What the AI tab is
- 2 · sd-cli
- 3 · Models and store
- 4 · Measuring RAM
- 5 · Progress and cancel
- 6 · The "no fake buttons" rule
- 7 · Detect → select → erase
- 8 · Four generate / transform modes
- 9 · AI shared with the engine
<!-- /muc-luc -->

---

## 1 · What the AI tab is

No external service (`check:ai:noimay`). Four jobs:

| Job | Engine | Rule |
|---|---|---|
| Remove object | LaMa (`inpaint_lama.py`, Apache-2.0) | Never rewrite it on `sd-cli` |
| Find objects | YOLOX-s `/detect` · Grounding DINO `/ground` · SAM 2.1 `/segment` | One list, §7 |
| Generate / transform | `sd-cli` + FLUX.2-klein-4B | Four modes, §8 |
| Motion clip (HM-AI-18) | No model: face-tracked PNG at the target aspect, sent by «Mở trong MiniMax» as the F2V start frame | h3 stretches it, so crop first (`WS-MINIMAX.md` §3.8) |

`sd-cli` needs an image plus a ready mask of the same size; it neither pads nor guesses. Extend canvas = the app pads
(multiple of 64, white mask on the new area). Background swap inverts the Cutout mask (`subject.py` + `matting.py`); never
build a second segmenter.

## 2 · sd-cli

`app/dong-goi-sdcpp.sh` (pattern of `dong-goi-h3.sh`) builds the pin in `app/vendor/sdcpp/PINNED_COMMIT.txt` with
`-DSD_METAL=ON -DSD_SERVER_BUILD_FRONTEND=OFF`, verifies HEAD = pin, `arm64` and `--help`, and copies the MIT LICENSE. Two
rules: `rm -f` before `cp`, then `codesign -f -s -` (`cp` keeps the inode ⇒ *Killed: 9*, `BAY-NATIVE.md` §N-ter-5);
and a Metal gate (`strings | grep -i metal`), because without Metal the tab silently runs on CPU. Never use a prebuilt
release. Sizes come from `app/vendor/sdcpp/BUILD-INFO.txt`. Binary `binaries/sd-cli-aarch64-apple-darwin` is in
`externalBin`. Gate `check:sdcpp:bundle`.

## 3 · Models and store

**Weights never live in the `.app`** (read-only once signed — `BAY-NATIVE.md` §K12, §L-3, §N-bis-2):
`check:sdcpp:bundle` forbids `.gguf`/`.safetensors` in the bundle, the default store is outside the app, and the build never
`rsync`s the store.

Shared store `/Users/Shared/AI_LIBRARY/SKY_Engine/SDCPP/` = `KHO_CHUNG` (declared identically in `sdcpp.rs` and
`lib/sdcpp/model.ts`). The store in use comes only from `kho_model::kho_dang_dung`: Boss's chosen path
(`sdcpp-settings.json`, outside the store) or `KHO_CHUNG`.

**Hard allow-list in Rust:** `TRONG_SO` (`sdcpp.rs`: name · bytes · SHA-256 · URL) pins FLUX.2-klein-4B Q8_0 GGUF, the
Qwen3-4B Q4_K_M text encoder and the FLUX.2 VAE (6 966 031 438 B ≈ 6.97 GB, all Apache-2.0). The webview never sends a URL,
name or hash. `DANH_SACH_TRANG` (`lib/sdcpp/model.ts`) is display only; `check:sdcpp:day` pins both tables cell by cell;
`check:sdcpp:model` guards licences.

`app/src-tauri/src/kho_model.rs` downloads, deletes and moves for seven model families. Download: `curl --continue-at` into
`.dangtai`, check length + SHA-256, atomic rename; cancel wins before the rename; the process record precedes spawn
(`BAY-NATIVE.md` §N6). Five error codes are a contract with the UI text (`check:model:loitai`). Delete touches
allow-listed names only; move verifies size + SHA-256 before deleting the source; both refuse while any `.dangtai` exists.

**Pitfalls.** HF has no `flux2_ae.safetensors`: the real file is `vae/diffusion_pytorch_model.safetensors`, and `--vae` takes
the renamed file (cargo `dung_args_giu_hop_dong_flux2`). `FLUX.1-Kontext-dev` is deny-listed (non-commercial); AGPL
(Ultralytics YOLO) is excluded because it would force the app open. The allow-list holds (model, quantisation) pairs because
Metal breaks per pair (sd.cpp #1847); a new pair needs a real image on this machine first.

## 4 · Measuring RAM

Measure footprint, not RSS (`BAY-NATIVE.md` §N-bis-3):

```bash
./bin/sd-cli … -W 1024 -H 1024 --steps 4 &  PID=$!
while kill -0 $PID 2>/dev/null; do footprint $PID; sleep 1; done | sort -n | tail -1
```

A size that swaps is over the limit; the ceiling is the largest size without swap, minus one step. Sizes 768…2048 are **not
measured**, so the ceiling stays: size `[256, 1024]` rounded down to a multiple of 64 (raising it is a Boss order after a RAM
measurement) · steps `[1, 50]` · `--batch-count 1`.

## 5 · Progress and cancel

`sd-cli` ends progress lines with `\r`: read byte chunks, split on `\r`, match `(\d+)/(\d+) - ([\d.]+)(s/it|it/s)`
(`lib/sdcpp/tiendo.ts`, `check:sdcpp:tiendo`). Step 0 is silent while ~7 GB loads, so the UI shows "loading model"; the bar
never shows 100 % early (`BAY-NATIVE.md` §N-ter-3). The run log in `~/Library/Logs/SKY Engine` records the prompt as a
length only (`lib/sdcpp/soChay.ts`).

Cancel crosses a long silent gap: mask PNG → store check → spawn → ~7 GB load → first progress line. It follows
`BAY-NATIVE.md` §N6: the record is written before the mask step and removed on every early exit; "sent yet" is data
(`da_gui`) — tombstone before spawn, kill after; the tombstone is a run number; "running" is on from the first step so a
workspace switch cannot orphan `sd-cli`. `sd-cli` has no cancel flag and dies cleanly only at `--batch-count 1`, so a batch
of N runs N processes and keeps finished images. Rust `sdcpp_huy`; gate `check:sdcpp:huy`.

## 6 · The "no fake buttons" rule

`sdcpp_kho_san_sang` returns `{san_sang, co_engine, thieu[], kho}`, naming missing files and separating "model missing"
(downloadable) from "engine missing" (reinstall). While `kho === null` the button is locked. Buttons dim, never hide
(`LUAT-GIAO-DIEN.md`); engine-dependent buttons follow `/health.features`; missing weights say why.

## 7 · Detect → select → erase

Three paths feed **one** list; this is where "select the phone, erase the whole person" came from. Code: `AiPanel.tsx` ·
`lib/aiErase.ts` · `VungChonOverlay.tsx` · `engine/retouch/detect.py` · `ground.py` · `segment_anything.py`. Gate
`check:ai:hoso` reads `TRAN_TRAN_HOP`, the three MB sizes (`lib/i18n.retouch.ts`) and the two `_chon_phuong_an` rules from
code and checks them here; change one side, change the other.

**① Paths.** YOLOX-s `/detect` · Grounding DINO `/ground` via the «Tìm gì?» (Find what?) field · manual brush, all into
`aiErase`. The search bar shows a predicted time (one cluster + (K−1) × `msMoiCum`, default 3 300 + 1 900 ms); clusters split
like `ground.tach_cum`; cancel is real (`DELETE /ground`). A new query replaces the old query's boxes; YOLOX boxes stay.

**② List.** One `ListRow` per box: thumbnail cropped from the loaded filmstrip thumbnail · name · confidence · check mark;
`role="listbox"`. The engine sorts by area; the app does not re-sort.

**③ Toggle.** A row click adds that object's strokes under its name; a second click removes exactly those (`boVatThe`).

**④ Send the box, not its centre,** to SAM `/segment`: a centre point on a held phone selected the whole person. Without SAM
(or on 409) fill the whole box and say so.

**⑤ Two option rules, never swapped** (`segment_anything._chon_phuong_an`); SAM returns three nested options:
- **Point only ⇒ largest area** (`np.argmax(dien_tich)`): too wide is fixable with the brush; too narrow is already filled by
  LaMa. «Hẹp hơn» (Tighter) is the escape.
- **Box ⇒ highest IoU among options with area ≤ box × `TRAN_TRAN_HOP` = 1.6**; none qualifies ⇒ `argmax(iou)`.

All three options return, so «Rộng hơn» (Wider) / «Hẹp hơn» switch in ~15 ms without re-running the encoder.

**⑥ `VungChonOverlay`** is a read-only layer (in `Viewer.tsx`), visible without the brush. Coverage = `gotMatNa(strokes, image
size)`, the same expression `chayXoa` sends to the engine. Opacity on the `<g>` group; prop `cat` clips to the crop.

**Missing weights say why, with a workaround:** **36 MB** YOLOX ⇒ brush · **149 MB** SAM ⇒ box list or brush · **719 MB**
GDINO ⇒ object list or brush. Gates `check:detect` · `check:ground` · `check:sam`.

## 8 · Four generate / transform modes

`AiPanel.tsx` + `lib/sdcpp/imageInput.ts` + `cuaSinhAnh.ts`: «Tạo ảnh từ mô tả» (text to image) · «Biến đổi ảnh này»
(transform the rendered photo, without Design layers) · «Thay vùng đã tô» (replace painted area) · «Mở rộng khung ảnh» (extend
canvas +10 / 25 / 50 %). Input modes return a **separate PNG**; the source is never overwritten. Working size 512 (default) or
1024, padded to a multiple of 64; strength 0.25–1, always 4 steps. The app composites back, keeping every pixel outside the
mask. Quality is EXPERIMENTAL and the UI says so (debt `TRANG-THAI.md` N30).

**«Khổ kết quả: Khổ gốc» (original-size result) for «Thay vùng đã tô»** (HM-AI-09), off by default: `POST /ai/hop` cuts a box
round the strokes (bbox × 1.5, ≥ 512 px), `sd-cli` generates on it, `POST /ai/ghep` (`ai_ghep.py`) composites back with a
median Lab colour match in the 24–48 px ring and keeps original bytes outside the mask. Prompt rule: describe the fill
(«phông studio trơn», plain backdrop), not the object — naming "hair" adds hair. Gate `check:ai:ghep`.

## 9 · AI shared with the engine

Off by default so old images stay bit-identical; buttons follow `/health.features`; GPL/AGPL code is studied and rewritten,
MIT code is copied with its notice.

- **Face detector per (max faces, blendshapes)** (HM-AI-24): pipeline ≤ 4 faces, «Cắt tự động» 6; recipe 7+ detects up to 16
  and keeps 4 by IPD. Makeup remap on upgrade: `WS-RETOUCH-ANH.md` §4.4. `check:bodomat`.
- **Release idle models** (HM-AI-13): `engine/retouch/nha_model.py`; knob `nha_model_ranh_phut` defaults to 0 (off).
  BiRefNet runs with the ONNX Runtime CPU arena off (on, it held 6–11 GB after release). `check:engine:nhamodel`.
- **Blind A/B bench** (HM-AI-17 · HM-KT-22), outside the `.app`: `npm run do:chammu`. `check:bench:chammu`.
- **Cooperative `/preview` cancel** (HM-KT-06): `huy_preview.py`, 409 on cancel, `POST /preview-huy`; one cut rule in
  `lib/huyPreview.ts`; output bit-identical. `check:preview:huy`.
- **Performance budget** (HM-KT-11): `engine/bench/ngan_sach.py`, budget = 2.5 × baseline, busy machine ⇒ skipped; a drag
  redoes no decode, face detection or mask work after frame one. `check:ngansach`.
- **On-device AI text** (HM-AI-20): Qwen3-4B from the §3 store via `llama-server` (`chu_llm.rs`; JS `lib/llm/cuaLlm.ts` never
  throws). `CO_DUONG_SINH = true` only with the `externalBin` entry and `binaries/llama-server.lock.json` (H7 of
  `check:vlm:json`); build and pin: `PHAT-HANH-SU-CO.md` §B. Runtime contract: never LM Studio's binary, never a PATH fallback;
  empty env + `XDG_CONFIG_HOME=/var/empty` (no `config.ini`); a fresh 64-hex key per run via `LLAMA_API_KEY`, never logged;
  suggestions over the display limit or with non-Vietnamese text are rejected. The ✦ button on the installed app is **not
  verified** (`TRANG-THAI.md` §4.1); first user: `WS-FAST-CUT-TIMELINE.md` §1.4.
