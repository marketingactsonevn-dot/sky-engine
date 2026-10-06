# WS-FAST-CUT-TIENG — Fast Cut audio and preview playback

> **Last updated:** 2026-09-27.
> Fast Cut child file (entry: `WS-FAST-CUT.md` §1). Paths are relative to `app/src/cut/`.
> ⚠️ The most fragile area of the app — Boss has reported breakage many times (§1.7). Read §1.1 before editing.
> Elsewhere: fingerprint, shared rules, gates → `WS-FAST-CUT.md` §3–§5 · filter chain, render, channel layout (5.1 kept;
> a needed downmix blocks export until Boss chooses stereo) → `WS-FAST-CUT-XUAT.md` §1–§3 · debt → `TRANG-THAI.md`.

<!-- muc-luc: generated from the ## / ### headings — rebuild with `node app/scripts/check-so.mjs --mucluc`, do not edit by hand -->
**Contents** — read the section you need, not the whole file. Line numbers: `grep -n '^## \|^### ' docs/WS-FAST-CUT-TIENG.md`

- 1 · Audio separation and preview playback
  - 1.1 · Frozen rules — read before touching
  - 1.2 · Separation is REAL separation
  - 1.3 · One formula for the ear and the output file
  - 1.4 · Player: multiple sources, tail mode
  - 1.5 · Clock ↔ seek contract of AudioBed
  - 1.6 · Clip volume — two tiers
  - 1.7 · Past breakages — why the fences exist
  - 1.8 · Audio gates
- 2 · Source audio, waveform, independent tracks
  - 2.1 · Source audio at 1× through PCM
  - 2.2 · Waveform
  - 2.3 · Export the Audio lane to WAV
  - 2.4 · Audio-row lock
- 3 · Playback joins
  - 3.1 · Non-contiguous joins — the contract
  - 3.2 · Same-source jump — in-place seek fallback
  - 3.3 · Measured costs — the frame gap lives on the AUDIO PATH
  - 3.4 · Dead ends — do not retry
- 4 · Viewer performance probe on the installed build
  - 4.1 · Probe and flags
  - 4.2 · Fixes that still stand in the viewer
- 5 · Volume curve, voice clean-up, voice-over, B-roll audio
  - 5.1 · Volume curve on music and separated strips
  - 5.2 · Clean up an MC voice into a new WAV
  - 5.3 · Vietnamese voice-over
  - 5.4 · B-roll audio in the export
  - 5.5 · aresample after amix with atempo
<!-- /muc-luc -->

---

## 1 · Audio separation and preview playback

### 1.1 · Frozen rules — read before touching

Basis: `BAY-CHUNG.md` §Q-2; shared rules: `WS-FAST-CUT.md` §3.

1. Read-only: `core/nhacMoc.ts` · the mute rule (`clipConTiengGoc`, `applyMute`) · `tiengTachSang` ·
   `AUDIO_EDIT_SETTLE_MS` / `AUDIO_RESYNC_SEC` · the `.m4a` extraction path. Open them only when unavoidable, with a
   control test that is red on the old code; in the player, touch only the transport block.
2. After every change `check:cut:tachtieng` · `check:cut:hlnhac` · `check:cut:daorec` must be green; a `VideoPlayer.tsx`
   change also needs `check:cut:bed:app` on the installed build (screen unlocked).
3. New audio features: absent = old behaviour, byte-identical argv and fingerprint; never change the source-audio chain
   (clean-up writes a new file).
4. ⚠️ Every new `setCurrentTime` inside the player passes `{ lienTuc: true }` (`LIEN_TUC`); otherwise each 66 ms
   playhead tick becomes a seek and chops the music (§1.5). The easiest trap to hit.
5. Heavy synchronous calls during playback hurt audio too (`BAY-FAST-CUT.md` §N-nonies-7) — measure the bed on the
   installed build.
6. jsdom guards the arithmetic (`mocNhac` ↔ `latNhacTrongClip`, fingerprint), not "sound at the right place"
   (`BAY-NATIVE.md` §L-10).
7. Bed and separated strips never enter Web Audio: their `<audio>` tags have no `crossOrigin`, and cross-origin media
   without CORS is silent there.

All `AudioBed` timing constants and their rationale live in the comments above each constant in
`components/VideoPlayer.tsx`; that is their only authoritative copy.

### 1.2 · Separation is REAL separation

- `tachAmThanh(segmentId)`, one clip per command. Refused for merge groups and the source bar · no `probe.audio`
  (`[N:a]` on a silent file kills the render) · an already separated clip (`laTiengTachRa` also checks `sourcePath`) · a
  speed curve (strips carry constant speed only) · all Audio rows locked (§2.4).
- The strip is a `MusicTrack`, so it inherits drag, trim, volume, fade, linkage, undo, save, fingerprint and waveform
  (`startTime ← timelineStart`, `sourceOffsetSec ← startTime`, `volume 1`).
- **Audio-strip fades are set mainly from the strip's `•••` menu:** two `<Select>`s over `FADE_LADDER` = 0 · 0.5 · 1 · 2 ·
  3 s (`components/Timeline/Timeline.tsx`). A step that does not fit the strip minus the other fade is offered but
  disabled, never clamped silently. The drag handles on the waveform remain the second way, for values off the ladder.
- `tiengTachSang` = id of the strip holding the clip's audio — structural, no button flips it; `isMuted` is only the
  editor's mute. One question, `clipConTiengGoc(segment)`, serves both preview paths, the exporter's `-an`, both
  re-encode decisions and the fingerprint (cell 20, `WS-FAST-CUT.md` §4.3).
- Separated clips show no mute control: unmuting would feed `[0:a]` and `[amus0]` into `amix` (double audio). The switch
  is the audio block under the lane.
- Strip + `musicIds` + `tiengTachSang` = one `recordHistory`. Deleting the strip restores the clip's audio only if it is
  a separated strip, `s.tiengTachSang === id`, and no other audio strip remains; deleting a music bed never unmutes.
- Extraction (`services/tachTiengService.ts`): `-vn -map 0:a:0 -c:a copy -movflags +faststart` to `.m4a` via `run_cut`,
  in `scene-splitter-tieng-<pid>`, never the merge staging area (`clear_staged_merges` wipes it). `audioUrl` → extract;
  `sourcePath` → original (exporter, fingerprint); old projects self-heal (`hooks/useTachTiengTuDong.ts`). The exporter
  adds `-i <track.path>` + `[N:a]atrim`, like music.
- A speed-changed clip's strip carries the speed (`MusicTrack.tocDo`, file second = `sourceOffsetSec` + ruler seconds ×
  rate); the bed uses `playbackRate` + `preservesPitch`, and the fuse compares drift ÷ rate
  (`WS-FAST-CUT-TIMELINE.md` §3).

### 1.3 · One formula for the ear and the output file

`core/nhacMoc.ts`: `mocNhac()` (viewer) and `latNhacTrongClip()` (exporter); the gate samples ~160 points and requires
zero difference. Fades are cut, not recomputed; merge-group beds use the same maths (`core/bedNhom.ts`).

### 1.4 · Player: multiple sources, tail mode

- `setPreviewSource` updates the store before the `<video>` tag changes, so an old clock could meet the new source's
  map. Guard: `timeMap.ts` takes `elementSourceSec = null` ⇒ wait; `dongHoNguon` returns a clock only when `src` is the
  previewed source (play effect · `publishFromElement` · `handleEnded` · `applyMuteFromElement` · `AudioBed` rAF).
- Tail mode (`core/phatDuoi.ts`): past the last clip while add-ins continue ⇒ black frame, `performance.now()` clock,
  stop at `mocAddInXaNhat`. Frame hold uses the same pattern; a new playback door must ask both.
- A clip click moves the read head to the second under the pointer. While stopped, B-roll keeps one pending seek and the
  colour layer takes no texture from a `seeking` tag.

### 1.5 · Clock ↔ seek contract of `AudioBed`

Each rAF tick asks: did the ruler seek or advance? Seek ⇒ `pause()` + seek the bed; advance ⇒ leave it.
- Back more than 0.2 s, or forward beyond real time + 0.2 s ⇒ jump; forward within real time is never a jump, however
  late the tick (joins drift the ruler up to ~0.15 s, inside the tolerance). The late-arrival credit is capped, and a
  real picture stall clears it.
- Intentional small seeks carry a mark: `setCurrentTime` bumps `nhayGen` unless `{ lienTuc: true }`; the mark lasts 500
  ms. Moving the read head without `setCurrentTime` ⇒ the store stamps the mark.
- **The bed has no clock of its own: a picture join (new clip or source bar) is a clock break like a seek**, and errors
  accumulate unless the bed follows. After a join, once the picture clock has run `NEO_NOI_CHAY_SEC` past the clip
  start, do exactly once: offset > `AUDIO_SETTLE_SEC` ⇒ move the bed to `wanted + mocNeoPhien` (a running tag's seek
  cost, half-step learned per session, capped at `NEO_NGAM_TRAN_SEC`). Treating flips as continuous (`LIEN_TUC`) let the
  bed drift. Gate `check:cut:tachtieng` §16n. This fixes audio, not picture (§3).

### 1.6 · Clip volume — two tiers

`applyMute` reads `amLuongCuaClip(seg)`, like the fingerprint. `core/khuechDai.ts`: `element.volume` carries ≤ 1, a
`GainNode` the excess (`app/src/cut/services/khuechDaiService.ts`, StrictMode-safe lease); ≤ 100 % creates no `AudioContext`.
Invariant `volThe × boost === mong`; preview ≡ output within 0.10 dB.

### 1.7 · Past breakages — why the fences exist

| Symptom | Cause | Fence |
|---|---|---|
| Separated clip still plays its original audio (reported four times) | separation was an `isMuted` flag | `tiengTachSang` (`BAY-FAST-CUT.md` §C-48) |
| Dragged strip plays unmoved; jsdom green | real tags stall ~300 ms after `playing` | `AUDIO_START_LEAD_*` · `AUDIO_EDIT_SETTLE_MS` · `check:cut:bed:app` |
| Multi-source playback stops early, music loops | old clock read through the new map | `dongHoNguon` → `null` |
| A 150 % clip sounds like 100 % | `volume` clamped at 1.0 | two-tier `khuechDai` |
| Music drops ~0.3 s after a 4K join | tick distance measured, not motion | §1.5 |

### 1.8 · Audio gates

In `check:cut`: `check:cut:tachtieng` · `check:cut:hlnhac` · `check:cut:daorec` · `check:cut:keotieng` (StrictMode) ·
`check:cut:amluong` · `check:cut:song` · `check:cut:song:signed` · `check:cut:songfade` · `check:cut:audio-tracks` ·
`check:cut:duongamluong` · `check:cut:lamsach` · `check:cut:tiengbroll` · `check:cut:theclip` · `check:cut:tocdo` ·
`check:cut:swap` · `check:cut:giutieng` · `check:cut:track`. Outside the chain: `check:tts:vi`. Installed build only
(`PHAT-HANH.md`): `check:cut:bed:app` · `check:cut:phat:app` · `check:cut:keotay:app` (a muted `<video>` while PCM holds
the audio is correct) · `check:cut:khoahang:app`.

## 2 · Source audio, waveform, independent tracks

### 2.1 · Source audio at 1× through PCM

`services/sourceAudioPcm.ts`: 8 s windows decoded by the sidecar (`first_pts=0`, export's speed chain), ≤ 2 jobs, 16 MiB
LRU. The video tag is muted only while the `AudioContext` runs with a valid buffer; errors, cold windows, speed ≠ 1× or
a speed curve fall back to the media tag. Small seeks use `nhayGen`; the next window is scheduled on the audio clock. X5
(retime) still uses the media path (`TRANG-THAI.md` N72).

- **PCM opens a new voice only after the picture clock runs** past the point set by `play()`, a flip or a seek
  (`pcmChoRef`), since `PcmWindowPlayer` tolerates 0.10 s and would keep a stalled-clock offset all clip. Meanwhile it
  warms the window, and the `<video>` tag stays muted if PCM is about to take over (`sourceAudioSapNhan`), for at most
  `PCM_BAN_GIAO_MS`; a decode failure unmutes at once. After a creep start PCM waits for the crept position (§3.1 rule
  8).
- **Never unmute then re-mute the video tag during hand-over:** on WKWebView that builds the tag's audio path and stalls
  the main thread ~70–100 ms.
- **The PCM output is armed when play is pressed, not at a join.** `AudioContext` creation + `resume()` blocks the main
  thread 60–360 ms. `datDauRaPhat()` (one door for PCM and the keeper node, §3.3) runs in an effect declared before the
  picture tag's `play()` when the timeline has a PCM-servable clip or anything audible and the preview is audible.
  Leaving Cut ⇒ `suspend()`, not `close()`. Accepted cost: the first play after entering Cut starts 60–360 ms late.
- Gates: `check:cut:swap` (`verify-pcm-cho-hinh` ① ③ ④ with red controls; `verify-pcm-am-truoc`).

### 2.2 · Waveform

Signed min/max per channel (no downmix), streamed by `src-tauri/src/waveform.rs`. Ceiling 1 048 576 bins; the view draws
≤ 2 400 pairs; 30 min / 1 GiB limit on the web build only. Cache keyed by source. Gate `check:cut:song`.

### 2.3 · Export the Audio lane to WAV

`services/audioTracksExport.ts`: from 0 to the longest tail with gaps, trim, speed, volume and fades; Float32 stereo 48
kHz, cancellable. Excludes video and B-roll audio. Strips outside every clip never enter the batch's video files
(deliberate). Gates `check:cut:song:signed` · `check:cut:audio-tracks`.

### 2.4 · Audio-row lock

Enforced at the store door, checking source and target rows (`trackKhoa`, `core/track.ts`): `updateMusicTrack` (every
edit, incl. the «Hàng» (Row) field) · `deleteMusicTrack` · volume keys · `reattachAddIn` · `attachMusicToSegment`.
Exempt, no undo step: `datUrlPhatThuNhac` and `datFileGiongSach` — a lock must not silence a strip mid-extraction.
- New items go through `hangMoChoMon`: locked target ⇒ first open row of the same family; all locked ⇒ refuse with a
  message (`addMusicTrack` · `tachAmThanh` · recap · `thayBanDungHighlight`, which refuses before touching anything, so
  never two beds).
- UI: locked blocks have no gestures and show a lock; the Music panel is a `<fieldset disabled>`; «Tệp âm thanh…» (Audio
  file…) opens no picker when all rows are locked. Shape rules: `LUAT-GIAO-DIEN-WS.md` §Q11. Gates `check:cut:track`
  C2b/C2c/C2e · `check:cut:khoahang:app`.

## 3 · Playback joins

Two `<video>` slots (`components/videoSlots.ts`; code block «MỐI NỐI QUA KHE RỖI» in `VideoPlayer.tsx`). Warming up
before the in point lost the first 2–4 frames and is gone.

### 3.1 · Non-contiguous joins — the contract

1. The idle slot parks exactly at the in point (seek, stop, mute, hide): no warm-up and no `play()` at the previous
   clip's speed; creeping within half a frame (rule 8) is allowed. Preload `PRELOAD_AHEAD_SEC` 4 s.
2. Flip by frame: `flushSync` switches slot, ruler and preview in the last paint before the trimmed frame, within
   `LAT_CUA_SO_SEC` 0.25 s of the mark. Outgoing `pause()`; incoming `play()` after that paint (`play()` blocks 65–233
   ms), muted until its first advancing frame (cap `MO_TIENG_TRAN_MS` 400 ms).
3. X2 (same-source jump): a second tag with the same `src` parks at the target (`choPhepTrung`) when the next source
   join is ≥ `NHAY_QUA_KHE_CACH_SEC` 2.5 s away; closer ⇒ §3.2.
4. A released slot idles `HOAN_NAP_SAU_LAT_MS` 1 s. One check, `kheRoiSanSang`, serves flip and fallback; the fallback
   yields to a scheduled flip; `onFrame` drops a `mediaTime` > 0.5 s off the tag clock.
5. The play effect calls `play()` on every pass (skipping running tags failed `check:cut:bed:app`); a late rejection
   never stops a newer pass (`luotPhatRef`).
6. Never `play()` an `ended` tag while playing (`xuLyHetPhimRef`). `canNhayToi`: jump while the ruler is before the
   mark, 1 ms tolerance. `spliceAt` is the only "time to join" clock.
7. The idle slot keeps its old source (`removeAttribute('src') + load()` blocks 211–281 ms); release only a failed URL
   (`thaUrl`) or for a third source.
8. **Creep start** (`batDauBo`): a parked tag's first advancing frame comes 50–120 ms after `play()`. So when the idle
   slot is parked with its in-point frame presented and the ruler is ≤ `KHOI_TRUOC_SEC` 0.6 s from the mark (and over
   one outgoing frame away), `play()` it hidden and muted at ~0.011×. The clock may advance at most `tranBo` = min(half
   a frame, parked pts + ¾ frame − in point) over `KHOI_TRAN_MS` × 1.5, so no later frame shows while hidden. The flip
   only restores clip speed (no second `play()`); audio stays muted until the first advancing frame. Stop, no flip
   within `KHOI_TRAN_MS` 1 s, or a refused flip ⇒ `huyBo`: stop in place, restore speed, never seek back; total creep
   per park ≤ `tranBo`. No creep with frame-hold clips, unknown parked pts or unprobed fps. A speed change after parking
   refreshes speed and `frameSec`; the flip restores the target speed (`tg.rate`). **Pitch:** `preservesPitch = giuCaoDo
   && target speed ≠ 1` — WebKit picks the pitch algorithm on every rate change, and a Spectral → Varispeed switch at
   the flip stalled the next clip 92–259 ms (§C-77 of `BAY-FAST-CUT.md`). A/B switches: `datCaoDoBo` /
   `--caodobo`, `datKhoiDongBo(false)` / `--khoidong=0`. Gate `check:cut:swap` §17 + §17b. Remaining gap:
   `TRANG-THAI.md` N72.
9. **Confirm the park by micro-play** (`doKheRoi`): a stopped WKWebView tag fires rVFC once per seek with a stale
   buffered time, so flips were refused «chuaDo» and took the 150–260 ms fallback. Once the park seek reaches the engine
   (`seeking`), the hidden muted slot micro-plays up to ¼ of `tranBo` on the nominal frame grid, accepts the in-point
   frame by identity (even while `seeking`), then stops without re-seeking; 300 ms without confirmation ⇒ just stop.
   Unknown fps ⇒ no micro-play. A/B: `datCheDoXacNhanDo` / `--doxacnhan=0|1|2` (default 2). The mechanism was read from
   WebKit main-branch source, not the WebKit in macOS 27: native acceptance not run, UNVERIFIED (`TRANG-THAI.md` N72;
   §C-76 of `BAY-FAST-CUT.md`). Gate `check:cut:swap` §18a–e.

Target ≤ 100 ms at audible joins: open debt `TRANG-THAI.md` N72. Gates `check:cut:swap` · `check:cut:player`.

### 3.2 · Same-source jump — in-place seek fallback

Non-contiguous windows with a near source join: seek in place (frame-exact, slow). `upcomingJump()` (`store/timeMap.ts`)
follows `ExportPlan` order and returns `null` for another source or contiguous windows. ⚠️ Ask it independently of
source joins — gating on `standbySwitch` disables the case it exists for. Publishing refuses positions past the outgoing
clip's tail (overlaps once looped forever). Gate `check:cut:swap`.

### 3.3 · Measured costs — the frame gap lives on the AUDIO PATH

- Warm play 31–33 ms; in-place 4K seek 215–225 ms. The join gap comes from the video tag's audio path: muted 50–69 ms,
  audible up to 150 ms.
- **Audio-path keeper** (N72): while playing with audible preview and timeline audio, an `AudioBufferSourceNode` loops
  zeros into `destination` on the PCM context (`datDauRaPhat`, `GIU_TIENG_MAC_DINH = true`); a muted tag cannot keep the
  path. Stop or mute ⇒ off; leaving Cut ⇒ off + suspended; turning PCM off (bench) leaves it on. Basis: max gap at X2–X5
  joins 51–117 ms with it, 167–234 ms without (build 3.0 candidate). A blob `<audio>` keeper froze the page
  (`BAY-NATIVE.md` §L-5 item 5). Gate `check:cut:giutieng`.
- Tried and dropped: `play()` only on stopped tags · mute-before-stop-after · idle slot at speed 0 · a 0.1 ms nudge
  seek. WebCodecs is unused (CSP blocks WASM demuxers).

### 3.4 · Dead ends — do not retry

`BAY-FAST-CUT.md` §E-21 (1× pre-roll) · §E-24 (0.1× pre-roll) · §E-26 (park, then warm up) · open-loop timed `play()`
· early `play()` at 0.25 s — all lose first frames or freeze the picture.

## 4 · Viewer performance probe on the installed build

### 4.1 · Probe and flags

A probe, not a gate: page `tukiem/doHieuSuat.tsx`, driver `app/scripts/tukiem/chay-do-hieusuat.mjs` (`SKY_APP_PATH` =
signed `.app`). Flags: `--cut` (copy of Boss's 4K project) · `--moinoi` (joins X1–X5) · `--giutieng=0|1` ·
`--pcmaudio=0|1` · `--audioproof` · `--giutiengdai` · `--doxacnhan=0|1|2` · `--caodobo=0|1` (`0` rebuilds the old fault
as a positive control). Ramp verdict: gap ≤ 100 ms, settled error ≤ 1 source frame, `khungNgoai` = 0. Runs count only
with the screen unlocked and the page painting (`doVeMan`; `BAY-NATIVE.md` §L-13).

### 4.2 · Fixes that still stand in the viewer

The first `texImage2D` from a new tag blocks ~1 s, so the colour layer waits for rVFC (`khungDaTrinhRef`). The WebGL
context is shared and survives unmount; `webglcontextlost` is handled at module level. Gates `check:cut:stage` ·
`check:cut:xemtruoc`.

## 5 · Volume curve, voice clean-up, voice-over, B-roll audio

All: absent = old behaviour, byte-identical argv and fingerprint; §1.1 applies.

### 5.1 · Volume curve on music and separated strips

HM-FC-28. ⌥-click the waveform to add a key, drag ◆, ⌥-click to remove. It is the curve's `amLuong` channel
(`WS-FAST-CUT-TIMELINE.md` §7), no bezier, values 0…1, read identically by `nhacMoc` · `musicSteps` · `addInsDigestOf`;
writes go through `core/duongAmLuong.ts` after the lock door. `BedMix` must carry every `MusicAddIn` field `musicSteps`
reads (a missing `duongCong` made merge groups 10.1 dB louder). Gate `check:cut:duongamluong`.

### 5.2 · Clean up an MC voice into a new WAV

HM-AI-08 · HM-FC-17. The intent `MusicTrack.giongSach.phienBan` is saved; the file belongs to the session.
`core/giongSach.ts` is the one door for export, fingerprint and viewer — never clean on one side only. Same time base as
the source (`first_pts=0`, `afftdn` compensation 1 200 samples, `alimiter latency=1`); −16 LUFS, peak −1.5 dBFS; cell
`sach=v1`; a chain change bumps `PHIEN_BAN_LAM_SACH`. Source denoise compensates with the same `treAfftdnMau`
(`WS-FAST-CUT-XUAT.md` §1); the clean file skips it. Gate `check:cut:lamsach`.

### 5.3 · Vietnamese voice-over

HM-AI-21. «Giọng đọc AI…» (AI voice-over…) in the Audio lane «+» menu. macOS AVSpeechSynthesizer via `osascript`
(`giong_doc_tao`); nothing is downloaded. Not `say`, which silently falls back to the default voice. The WAV is named
only after it reads back (RIFF header patched for macOS 13.3–14); no project field, no fingerprint cell. Voice licence
"personal, non-commercial", shown in the dialog. Gates `check:tts:vi` · cargo test `giong_doc`.

### 5.4 · B-roll audio in the export

HM-FC-27. «Tiếng của B-roll» (B-roll sound): `OverlayItem.tiengBroll` 0…1 (0 not written), cell `tieng=`. `[N:a]` only
when staging ffprobe (`stagePlanTiengBroll`) finds audio — a silent input kills the clip; audio follows the B-roll's own
speed. Gate `check:cut:tiengbroll`.

### 5.5 · `aresample` after `amix` with `atempo`

HM-FC-35: measured, no drift — argv unchanged (`WS-FAST-CUT-XUAT.md` §1). Gate `check:cut:args`.
