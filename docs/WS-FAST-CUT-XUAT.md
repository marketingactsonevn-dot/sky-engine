# WS-FAST-CUT-XUAT — Fast Cut render, ffmpeg filter chain, colour, subtitles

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

## 2 · Render và huỷ

`engine/ffmpegArgs.ts` tạo argv cho cả native và script. `engine/nhomGop.ts` chuẩn hoá các mảnh trước khi concat và chỉ trộn nhạc nền một lần. Dùng cùng codec cho mọi mảnh cần mã hoá trong một nhóm. File ghi tạm dùng `-y`. Giữ `+faststart` ở file bàn giao.

Tại bước Render, kích thước, fps và dung lượng ước tính lấy từ nguồn của từng dòng. Chỉ nút xác nhận mới ghi file. Khi huỷ, `cut::giet` dừng cả nhóm tiến trình FFmpeg. Chỉ báo hoàn tất sau khi file đích đã ghi thành công.

Vị trí, góc, kích thước và âm lượng có thể nội suy theo thời gian. `colorchannelmixer=aa` chỉ nhận hằng số. Dùng cửa sổ `enable` hoặc `fade=alpha=1` cho độ mờ thay đổi theo thời gian.

## 3 · PROFESSIONAL EXPORT

Four output-file rules, each proven by writing a real file and reading it back, never by argv or `exit 0`: gate
`check:cut:xuatchuan`, each rule with a red control.

### 3.1 · Four output-file rules

**① HEVC in mp4-family containers carries `-tag:v hvc1`.** AVFoundation (Finder, Quick Look, the app preview) cannot open the
default `hev1`, while `ffprobe` reads it silently. One owner, `hevcTagArgs`.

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

`cut/core/srt.ts` owns SRT parsing, writing and cue duration. Whisper arguments, ASS generation and render identity live in `cut/services/phuDeService.ts`.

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

## 7.1 · Đo âm lượng

`loudnorm` chỉ đo audio; không ngoại suy tốc độ đo âm lượng sang tốc độ mã hoá video.
