# WS-FAST-CUT-XUAT — Fast Cut render, ffmpeg filter chain, colour, subtitles

> **Last updated:** 2026-09-27.
> The "write the file" part of Fast Cut. Paths are relative to `app/src/cut/` (`engine/…` is not the Python engine). Entry
> point, edit rules, clip fingerprint: `WS-FAST-CUT.md` §3, §4 · timeline and overlays: `WS-FAST-CUT-TIMELINE.md` · audio:
> `WS-FAST-CUT-TIENG.md` · open debt: `TRANG-THAI.md` §4.1 · native acceptance (NOT run): `TRANG-THAI.md` §4.11. Numbers carry
> their conditions; re-measure after changing the sidecar or the chain.

<!-- muc-luc: generated from the ## / ### headings — rebuild with `node app/scripts/check-so.mjs --mucluc`, do not edit by hand -->
**Contents** — read the section you need, not the whole file. Line numbers: `grep -n '^## \|^### ' docs/WS-FAST-CUT-XUAT.md`

- 1 · FFMPEG FILTER CHAIN — ORDER IS INVARIANT
- 2 · RENDER
  - 2.1 · Modes, quality, frame size
  - 2.2 · Merge groups and argv rules
  - 2.3 · Cancel kills the process group
  - 2.4 · Export dialog
  - 2.5 · What interpolates over t
- 3 · PROFESSIONAL EXPORT
  - 3.1 · Four output-file rules
  - 3.2 · Channel layouts and limits
  - 3.3 · Contact sheet and cover
  - 3.4 · 9:16 vertical
- 4 · COLOUR, SKIN, LUT, EFFECTS, PREVIEW ≡ OUTPUT
  - 4.1 · Source colour, HDR, 10-bit
  - 4.2 · Colour and skin knobs
  - 4.3 · LUTs and wedding looks
  - 4.4 · Video effects
  - 4.5 · WebGL2 preview ≡ output
  - 4.6 · Scopes
- 5 · SUBTITLES
  - 5.1 · Pipeline and listening model
  - 5.2 · .srt → .ass contract
  - 5.3 · Preview differences
  - 5.4 · Import and paste lyrics
  - 5.5 · Word-by-word subtitles
  - 5.6 · Subtitle lane limits
- 6 · WATERMARK REMOVAL
  - 6.1 · Flow and knobs
  - 6.2 · Queue and LaMa worker
- 7 · BASELINE NUMBERS AND WINDOWS
  - 7.1 · Baseline measurements
  - 7.2 · Windows
<!-- /muc-luc -->

## 1 · FFMPEG FILTER CHAIN — ORDER IS INVARIANT

**Video branch** (`planAddIns`, `engine/ffmpegArgs.ts`):

```
setpts=PTS-STARTPTS → source colour (§4.1) → [ramp: setpts on the curve; OUTPUT time from here]
  → vidstabtransform (+unsharp) → [trim=end →] tpad (frame hold — WS-FAST-CUT-TIMELINE.md §3)
  → skin smoothing → 9 colour knobs → lut3d → adjustment layers (WS-FAST-CUT-TIMELINE.md §6)
  → video effects by tier (§4.4) → main transform → clip mask (WS-FAST-CUT-TIMELINE.md §6)
  → ass= → overlays in ARRAY ORDER, blend modes via chuoiGhepHoaTron (WS-FAST-CUT-TIMELINE.md §5)
  → 9:16 vertical (§3.4) → multi-source size normalisation
  → setpts=PTS/rate (constant speed — WS-FAST-CUT-TIMELINE.md §3) → video fade (OUTPUT time) → output scale (§2.1)
```

1. **Stabilisation is first after source colour.** `vidstabtransform` moves the whole frame (after captions, text would drift),
   and its `crop=black` + `zoom` trim the edge of the frame it receives.
2. **Skin smoothing before colour and LUT.** The skin mask reads Cb/Cr tuned on untinted footage (`NGUONG_DA`); a LUT first
   silently shifts what counts as skin.
3. **Colour before the LUT.** The LUT is the final look; exposure after it burns what a film LUT protects.
4. **`ass=` after `lut3d`, before all overlays**, so subtitles are not tinted per clip and hand-placed overlays sit above libass.
   Adjustment layers are below every overlay.
5. **Overlays stack in ARRAY ORDER** (`state.overlays`, bottom → top), as the preview draws; `-i` numbers stay fixed
   (`WS-FAST-CUT-TIMELINE.md` §5).
6. **Video effects after LUT + adjustment layers, before transform/mask/text** (Boss decision 17): never tint text, logos or
   subtitles. Order = `bac` in `DAI_BAC` (`hieuUng/index.ts`: 100–199 light · 200–299 frame · 300–399 grain).
7. **Frame hold (`tpad`) right after clock pinning + stabilisation, before every time-window filter** (`.ass` and the 9:16
   trajectory shift by `giuDau × rate`). An end hold REQUIRES `trim=end`: `-t` is an output option, so `tpad` would never see EOF.
8. **Source colour is the first video filter.** Later filters are tuned on narrow-range BT.709; reading HLG as 709 is off by
   ΔE00 13.7 on skin. The stabilisation measure pass uses the same `chuoiMauNguon`.
9. **Speed curves retime at the START, constant speed at the END.** A curve retimed at the end would push every `enable=`, curve,
   `tpad` and B-roll through the inverse function. No ramp ⇒ byte-identical argv.
10. **`maskedmerge` takes three `yuv444p` streams and a mask with THREE equal planes**; a bare `format=gray` mask turns the output
   black and white (`BAY-FAST-CUT.md` §C-73). Changing the adjustment-layer mix chain ⇒ bump `PHIEN_BAN_TRON_MAT_NA_LOP`
   (`check:cut:dieuchinh` I3 pins a sha per version).

ffmpeg facts: `colortemperature` runs opposite to Kelvin; `colorbalance` midtones is a no-op (8.1.2); `vibrance` does not spare
skin.

**Audio branch** (`sourceAudioSteps`, one builder; its `lengthSec` argument is REQUIRED):

```
[0:a] asetpts → atempo | asetrate | ramp chain → [denoise: aresample 48k → apad → afftdn → atrim → asetpts]
  → afade in → volume → afade out → [frame hold] → aformat(AUDIO_MIX_FORMAT)
  → amix (bed + B-roll [N:a] — WS-FAST-CUT-TIENG.md §5) → loudnorm (merge groups only)
```

- `asetpts` first, `AUDIO_MIX_FORMAT` last (a promise to `amix`); `afade`/`volume` after `afftdn`.
- **No `aresample` after `amix`** (HM-FC-35): `atempo` in 8.1.2 already inserts one; adding it changes every music clip's argv.
- **Denoise** (default OFF): `nr=6:nf=-45` · `nr=12:nf=-45` · `nr=24:nf=-40`. Medium does NOT reach 6 LU (§7.1); `nf=-38` would
  but eats reverb. Boss judged by ear: do not change it, and do not put a 6 LU threshold in a gate.
- **Denoise compensates its own delay** (`chuoiKhuOnTiengGoc`): `treAfftdnMau(sr)` = 2·⌊sr/80⌋ samples, padded at the tail and
  trimmed at the head, so length is unchanged; shared with «Làm sạch giọng» (`WS-FAST-CUT-TIENG.md` §5.2). Changing the chain ⇒
  bump `PHIEN_BAN_CHUOI_KHU_ON` (cell 11, `WS-FAST-CUT.md` §4.3).
- **Ramp audio** (`chuoiAtempoDuong`): ultrasonic primer → `asendcmd` `tempo` commands on a 10 ms grid → ONE continuous `atempo`
  → low-pass removes the primer. Never split and concatenate (WSOLA phases cancel at the seam). Residual drift ≤ 39 ms is the
  `atempo` limit (`BAY-FAST-CUT.md` §C-72).
- **`loudnorm`: two passes, merge groups only.** `DICH_AM_LUONG`: `mang` = `I=-14:TP=-1.5:LRA=11` (default) · `phatsong` =
  `I=-23:TP=-1.0:LRA=11`. The measure pass needs `-loglevel info` and maps audio only. Four parameters take `measured_`; the fifth
  is `offset` (`measured_offset` ⇒ exit 8; a missing `offset` fails silently). Not measured ⇒ not inserted. `.sh`/`.bat` exports
  do not normalise and say so.

## 2 · RENDER

### 2.1 · Modes, quality, frame size

- **copy** (default; the in point snaps back to a keyframe; per clip DEFAULT/COPY/EXACT) · **precise** (re-encode).
- Quality: «Giao khách» CRF 18 / `-q:v 75` · «Cân bằng» (default) CRF 20 / `-q:v 72` · «Nhẹ cho web» CRF 26 / `-q:v 64`
  (`h264_videotoolbox`). 20 is `DEFAULT_RENDER_SETTINGS.quality`; changing it would mislabel installs. ProRes ignores quality and
  bitrate, so both are locked (cell 14, `WS-FAST-CUT.md` §4.5).
- Size by SHORT edge, never upscaled, via ONE chain `chuoiKhoHinhRa` that asks ffmpeg for the real size (`probe` reports the coded
  size of rotated sources); `scale` is last; no `setsar=1`.
- Bitrate and quality are mutually exclusive. Forcing size/fps/bitrate re-encodes the batch via ONE function, `epNenLai`
  (cell 14). Gate `check:cut:khohinh`.

### 2.2 · Merge groups and argv rules

- `engine/nhomGop.ts`: cut pieces → concat `-c copy` → mix the bed ONCE onto the joined file. Any precise piece, add-in or second
  source ⇒ every piece precise with the same `encodeArgs` (mixed codecs break joins with exit 0). Audio format: §3.1 ②.
- Merge groups neither burn subtitles nor stabilise, and the group row says so.
- `engine/native.ts` and `engine/script.ts` read the SAME argv. Overlays and music burn into every clip they intersect.
- `+faststart` stays despite its 42.9 % cost (`BAY-FAST-CUT.md` §I-bis item 13). Overwrite is ON (`-n` exits 0 without
  writing); staging always uses `-y` (`check:cut:ghide`).

### 2.3 · Cancel kills the process group

HM-KT-01 · HM-AI-11 · HM-KT-25. Every spawn in `cut.rs` · `phude.rs` · `waveform.rs` goes through `lenh_nhom`; ONE stop door,
`cut::giet`, serves `cancel_cut`, tombstones and `kill_all`. SIGKILL the group, never TERM: TERM lets ffmpeg write `moov`, leaving
a truncated clip that PLAYS. Orphans are found at start and the user is ASKED before any kill (`BAY-NATIVE.md` §N-sexies-6;
`check:rust:khuon`).

### 2.4 · Export dialog

«Xuất video»: columns 360/572/284, two columns below 1100 px, no horizontal scroll; size, fps and «≈» size come from each row's
own probe. Rules `LUAT-GIAO-DIEN.md` §Q12; gate `check:cut:hoprender`.

### 2.5 · What interpolates over `t`

Position, rotation, size (`eval=frame`) and volume accept `t`. **Opacity does not**: `colorchannelmixer=aa` turns an expression
into 0 silently ⇒ split `enable=` windows or use `fade=alpha=1`. Per-frame `geq` costs ~17× a looped frame. Still images need
`loop` + `trim` (`WS-FAST-CUT-TIMELINE.md` §7).

## 3 · PROFESSIONAL EXPORT

Four output-file rules, each proven by writing a real file and reading it back, never by argv or `exit 0`: gate
`check:cut:xuatchuan`, each rule with a red control.

### 3.1 · Four output-file rules

**① HEVC in mp4-family containers carries `-tag:v hvc1`.** AVFoundation (Finder, Quick Look, the app preview) cannot open the
default `hev1`, while `ffprobe` reads it silently. One owner, `hevcTagArgs`; Rust twin `bo_ma_hinh` (`minimax/phongto.rs`).

**② Every merge-group piece has the same audio sample format.** Concat copy of mixed formats exits 0 but drifts (44.1 kHz: 0.466 s
over 6 s); `ConcatNormalisation.chiTieng` fixes the audio only.

**③ Container on re-encode.** `HOP_CHUA_CHO_NEN` (read by `duoiRaKhiNenLai`) owns the encoder × extension table; `-c copy`
bypasses it. An unsupported extension ⇒ `.mp4` (`.mov` for ProRes), and the clip row says why.

**④ Client audio has ONE owner**, `tiengGiaoKhachArgs(kenhRa, haStereo)`: it KEEPS the output layout, bitrate by channel count
(`BITRATE_AAC_THEO_KENH`). Surround clips whose effects touch only their own audio keep their layout (`kenhVomGiuDuoc`). Downmix
(`-ac 2`) happens ONLY when the batch enables `haStereo` («Hạ tiếng vòm về stereo»); every path that must mix surround (music or
B-roll over it, reel normalisation, reel bed or loudness) is BLOCKED until then — never a silent downmix. Copy mode keeps audio
byte-identical; effects are never removed.

### 3.2 · Channel layouts and limits

- AAC kbps by channel count: 1–2 → 192 · 3 → 256 · 4 → 384 · 5 → 448 · 6 → 512 · 7 → 576 · 8 → 640. The sidecar `aac` runs
  WITHOUT PCE (PCE loses the standard labels); side/wide variants keep their channel count but read back as «unknown».
- Height-channel layouts (5.1.2 · 7.1.2 · 22.2) and more than 8 channels are refused by the encoder (exit 234); the error names
  «Hạ tiếng vòm về stereo». `haStereo` enters cell 14 only when on.
- **Blocked, not warned:** one function, `tiengVomPhaiHa`, drives the RENDER dialog (buttons disabled with the reason) and
  `runBulkExport` (refuses the batch before staging). Unconfirmed B-roll audio counts as mixing. Accepted exception: 5.1 clips
  delivered at 192k by older builds are not flagged stale (fingerprints live one session). Native acceptance of the blocking note
  NOT run (`TRANG-THAI.md` §4.11 item 4). Gates `check:cut:xuatchuan` · `check:cut:hoprender`.
- 10-bit: default `yuv420p` (67 → 18 grey levels); HEVC Main10 does not open in WKWebView (black thumbnails).
- B-roll past its file end: the RENDER dialog warns, and «Sửa» calls the inspector's «Cắt về hết file» (`core/doDaiBroll.ts`;
  `WS-FAST-CUT-TIMELINE.md` §5).

### 3.3 · Contact sheet and cover

HM-FC-25: a 6×5 sheet + a cover that avoids black frames, built from the OUTPUT FILE through the single post-delivery door
`giao()` (`engine/native.ts`), which never throws. Not in cell 14. Gate `check:cut:toduyet`.

### 3.4 · 9:16 vertical

«Bản dọc 9:16» (HM-AI-22; `RenderSettings.banDoc`, cell 14) reframes landscape clips only. The face trajectory (engine
`/mat-quy-dao`, `core/banDoc.ts`) is NOT fingerprinted; the detector IDENTITY is (`bm=`, `WS-FAST-CUT.md` §4.3), so a centre-crop
fallback goes stale when the engine appears. Text stays on the source frame and may be cut; the UI says so. Gate
`check:cut:reframe`.

## 4 · COLOUR, SKIN, LUT, EFFECTS, PREVIEW ≡ OUTPUT

### 4.1 · Source colour, HDR, 10-bit

HM-FC-15 · HM-FC-36 · HM-FC-16. ONE module, `engine/mauNguon.ts`, for cutting, stabilisation and colour tiles; probe `color_*`
values pass an allowlist. HDR (from `color_transfer`) is mapped only when the clip is re-encoded anyway; copy keeps HDR. Range
override is PER CLIP (`VideoSegment.daiMau`, cell 24, in `conGiDeNung`). 10-bit is PER BATCH (`giu10bit`): HEVC + VideoToolbox only
(the sidecar libx265 is 8-bit). Gaps: `TRANG-THAI.md` §4.1. Gate `check:cut:hdr`.

### 4.2 · Colour and skin knobs

- Nine knobs, `KHOA_CHINH_MAU`, before `lut3d`. **All knobs at 0 ⇒ argv BIT-identical to an untouched clip**, so app updates
  never make the clip store stale.
- Skin, `KHOA_MIN_DA` (`min` · `deu` · `trang`), before colour. Smooth: GPUPixel core (Apache-2.0, `vendor/gpupixel/LICENSE`),
  `kMin = 1/(1+500d²)`. Whiten: a baked 25³ LUT, `TRAN_TRANG_DA = 0.5` (settled). Change a constant ⇒ change the preview shader
  and the baked table together.
- **Above level 50, smoothing uses a STRUCTURE GATE** (`kMin = β/(1 + (500·d² + G(β)·S²)/255²)`, `G = 20 000·(β−0.5)/0.5`),
  bit-identical on uint8 and in the preview; levels 1–50 keep byte-identical argv. Why: at level 100 the box mean mixed dark brow
  hairs into skin («a pale halo around the eyebrows»). At level 100 on 4 portraits: forehead texture 0.631 → 0.562, brow contrast
  0.946 → 0.980, skin ΔY near brows −1.46 → −0.46 (full table: comment on `DO_LOI_CAU_TRUC`). Fingerprint `min4` above 50.
- `bilateral` and a «Sáng da» knob were rejected by measurement.

### 4.3 · LUTs and wedding looks

HM-FC-03 · HM-RT-27. Eight «Cưới & Chân dung» looks: 33³ `.cube` baked by the Retouch engine (`app/scripts/gen_look_cuoi.py`),
rebuilt byte-identical; no HSL Luminance, no neighbour-reading sliders; the GENERATED BLOCK of `app/src/lib/lutLibrary.ts` belongs
to the script. Gates `check:lut:cuoi` · `check:cut:lut`.

### 4.4 · Video effects

HM-KT-07 · HM-FC-12: glow · halation · vignette · grain, per clip and on adjustment layers. New effects enter only through
`hieuUng/` (declaration + `HIEU_UNG_CO_SAN` line + fixture case + i18n); defaults MUST be identity. Vignette = the
`engine/retouch/vignette.py` formula (change both). The layer branch forces `format=gbrp` at BOTH ends of `split`/`blend`. Gates:
`check:cut:hieuung` · `check:cut:dieuchinh`.

### 4.5 · WebGL2 preview ≡ output

HM-FC-02 · HM-KT-03. `components/xemThuMau.ts` copies ffmpeg 8.1.2's **integer arithmetic and rounding**, not the documented
formulas; do not "simplify". Gate `check:cut:xemthu:khop` (`app/scripts/cut/chrome/do-xemthu-khop.ts`, thresholds in
`khopXuat.ts`): real clips on the app's own path, a positive control every run. Thresholds (`NGUONG_HO`): colour, skin, LUT and
layers **49.9 dB/channel + SSIM-Y 0.995**; B-roll, blend and clip mask **38 dB**; the `<video>` side 40 dB. The `:app` variant
runs in the installed app (`WS-FAST-CUT.md` §5). Masked layers mix in YCbCr and sample the mask at pixel corners like `geq`.
Inherent, not debt: canvas vs swscale scaling; 4:2:0 edge loss. A dragged knob stays outside the store (`components/xemThuTay.ts`).

### 4.6 · Scopes

SCOPE-FC · HM-RT-02. Shared Retouch scopes read the PAUSED frame through the same `LopXemThuMau.ve` or `<video>` (no second
renderer); 0 captures while playing or dragging. Gate `check:cut:scope`.

## 5 · SUBTITLES

### 5.1 · Pipeline and listening model

Extract `.wav` → `whisper-cli` → `.srt` → edit → `.ass` → `ass=` (§1 rule 4); `.ass` is written atomically.

- Default model `ggml-large-v3-turbo-q5_0`, 574 041 195 bytes, sha256
  `394221709cd5ad1f40c46e6031ca61bce88931e6e088c188294c6d5a55ffa7e2` (`MODEL_NGHE`). Not PhoWhisper (its WER assumes
  pre-segmented sentences).
- Silero VAD **filters cues by speech region; it never cuts audio**: a separate VAD pass, then transcription of the WHOLE track,
  then `locTheoVungLoi` drops cues outside speech ± `DEM_VUNG_LOI` 0.3 s (never editing times or text). Times are SOURCE time.
  The result is saved as `BangPhuDe.vungLoi` (not fingerprinted) and reused by cut suggestions (`WS-FAST-CUT-TIMELINE.md` §2.6).
- Anti-hallucination: `-nth 0.6 -et 2.4 -lpt -1 -sns -ojf` · `volumedetect` (silent ⇒ 0 cues) · `locAoGiac`.
- Cancel: ONE `taskId` and run token `luot` for every stage; Rust refuses every stage of a cancelled run (`BAY-NATIVE.md`
  §N6-quater, Rule 10). Gates `check:cut:phude:vad` · `check:cut:phude:huy`.

### 5.2 · `.srt` → `.ass` contract

- `docSrt`: empty cues are dropped; cues with text and collapsed times get their tail repaired.
- `WrapStyle: 0` (the 9:16 `PlayResX` of 405 is shorter than whisper lines). `PlayResY` = 720 = `REFERENCE_FRAME_HEIGHT`.
- **Background box = channel 3:** with `BorderStyle 3` libass paints the box with `OutlineColour`; `BackColour` is only the
  shadow. No box ⇒ `Style:` byte-identical. ONE `ass=` per track.
- **«script» subtitles embed the font** in the `.ass` `[Fonts]` section (otherwise libass silently falls back to Helvetica); bold
  uses the upstream STATIC Bold `app/public/fonts/DancingScript-Bold.ttf` (OFL 1.1, Reserved Font Name kept), so preview and burn
  share one file. Other styles stay byte-identical. Installed-app font check: native acceptance NOT run (`TRANG-THAI.md` §4.11
  item 4).
- Gates `check:cut:phude:doc` · `check:cut:phude:nung` · `check:cut:fontscript`.

### 5.3 · Preview differences

Deliberate: line breaking (greedy vs libass balance) · typeface · shadow (blurred vs solid) · box + outline > 0 loses the outline
in the output (open debt, `TRANG-THAI.md` §4.1). Gate `check:cut:stage`.

### 5.4 · Import and paste lyrics

HM-FC-20. Transcribe, import and paste feed ONE type, `CuePhuDe[]`, through ONE door, `ghiBang`. One line ≤
`KY_TU_MOT_DONG_PHU_DE` (42) characters, never splitting a word (`ngatDong`, shared with text boxes). Gate `check:cut:kichban`.

### 5.5 · Word-by-word subtitles

HM-FC-18: karaoke or reveal. Word times need `-dtw large.v3.turbo` AND `-nfa` (flash-attention silently disables DTW). The
«cả dòng» style stays byte-identical. Median word-time error 26 ms. Gate `check:cut:phude:karaoke`.

### 5.6 · Subtitle lane limits

Cells drag and resize between neighbours (libass overlaps same-time lines), clip edges and a minimum duration. The panel
deliberately lacks playhead highlighting, numeric time fields, cross-clip dragging, cue cut/merge and multiple languages; numeric
fields, if added, must write through `keoOPhuDe`/`coGianOPhuDe`.

## 6 · WATERMARK REMOVAL

Removes the Gemini / Google Flow watermark. Rust `app/src-tauri/src/watermark.rs` + `watermark/` (knobs in `thamso.rs`); UI
`components/WatermarkStage.tsx`.

### 6.1 · Flow and knobs

- Select clips → detect → adjust the region on the preview → ONE confirm-and-remove.
- `removelogo`, **never `delogo` (GPL)** (`BAY-NATIVE.md` §L-9); no opacity knob.
- **Default is Fast** (Boss decision): 0.38 s vs 186.8 s for the high-quality path (CPU, fixed 512² input). `strength` affects
  only Fast. Letterbox trap: `BAY-FAST-CUT.md` §I-bis item 15.
- The `Strength` slider has `min={0}` (`components/WatermarkBar.tsx`, `CutSettingsSection.tsx`), matching
  `ThamSoXoa::default` (`strength: 0`, `watermark/thamso.rs`). A UI minimum above the engine default pins the knob outside
  its scale: the number reads 0 while the track draws 1.

### 6.2 · Queue and LaMa worker

WM-01 · WM-02 · WM-03. One worker thread, one lock, **tombstones for early cancels**; one failure never fails the batch; outputs
NEVER overwrite. `engine/tools/wm_lama.py --server` is spawned ONCE (`watermark/lama.rs`; cancel = kill); the 2-session pool
decides sequentially ⇒ PIXEL-identical output. The model is released after `NHA_MODEL_SAU = 90 s` idle. Gates:
`check:cut:watermark` · `check:cut:watermark:ui` · `check:wm:pool` · `check:shell:tientrinh` · `check:cut:wmnen:app`.

## 7 · BASELINE NUMBERS AND WINDOWS

### 7.1 · Baseline measurements

Copy a number only with its conditions.

| Number | Conditions — what depends on it |
|---|---|
| copy **113×** realtime | 21 clips, 6.53 GB (`WS-FAST-CUT.md` §7) |
| mean keyframe offset **0.43 s** | studio footage — why per-clip EXACT exists |
| `h264_videotoolbox` **3.8×** libx264 | precise mode |
| denoise **≤ 5.6 LU** (medium) | pink noise, `ebur128` — why no 6 LU gate |
| `loudnorm` measure **50.7×** realtime, CPU 104 % | 1080p30, 120 s; mapping video costs CPU 288 % ⇒ audio only; 40-minute reel NOT measured |
| stabilisation **≈ 4.6×** slower, `.trf` **≈ 99 KB/s** | 720×1280 ⇒ a 40-minute clip ≈ 238 MB of staging |
| `deshake` **rejected** | handheld RMS 9.29 → 11.21 px (worse) |
| LUT tile **46 ms** | budget 300 ms |
| beat detection **448 ms** (512/128) | 240 s track; phase error ≤ 18 ms (cap 50 ms) |
| `decodeAudioData` cap **1 GiB** | below the largest case run |

### 7.2 · Windows

The Windows port is PARKED (`BO-CAI-WINDOWS.md` §3.2; debt via `check:windows`). Fast Cut specifics: LUTs need the `.cube` store
bundled under `resources\luts` and Rust path APIs, never `format!("{}/{}")`; ffmpeg must be built separately. GPL follows
DISTRIBUTION: delivering to anyone other than Boss ⇒ drop x264/x265/vid.stab (losing stabilisation and CRF).
