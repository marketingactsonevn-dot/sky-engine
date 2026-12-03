# WS-FAST-CUT-TIENG — Fast Cut audio and preview playback

## 1 · Audio separation and preview playback

### 1.1 · Frozen rules — read before touching

`core/nhacMoc.ts` owns the shared audio mapping. Playback ticks set `lienTuc: true`. Deliberate seeks update the seek generation. Bed and separated strips use native audio tags. The timing thresholds live with `AudioBed` in `VideoPlayer.tsx`.

### 1.2 · Separation is REAL separation

`services/tachTiengService.ts` extracts one audio stream to a separate file. Keep the original source path for export. `tiengTachSang` connects the clip to its new music track. Creation is one undo action. When that strip is deleted, restore original audio only if no replacement remains. Check track locks, existing separation, speed curves and audio availability before extraction.

### 1.3 · One formula for the ear and the output file

`core/nhacMoc.ts`: `mocNhac()` (viewer) and `latNhacTrongClip()` (exporter); the gate samples ~160 points and requires
zero difference. Fades are cut, not recomputed; merge-group beds use the same maths (`core/bedNhom.ts`).

### 1.4 · Player: multiple sources, tail mode

Publish the element clock only when its source matches the current preview. `core/phatDuoi.ts` handles the tail after the final clip while add-ins continue. Stop at the last active add-in.

### 1.5 · Clock ↔ seek contract of `AudioBed`

`AudioBed` distinguishes continuous advancement from seeks using the playback clock and seek generation. A slot flip follows the picture clock. Pausing or scrubbing must not leave a bed playing at the previous position.

### 1.6 · Clip volume — two tiers

`applyMute` reads `amLuongCuaClip(seg)`, like the fingerprint. `core/khuechDai.ts`: `element.volume` carries ≤ 1, a
`GainNode` the excess (`app/src/cut/services/khuechDaiService.ts`, StrictMode-safe lease); ≤ 100 % creates no `AudioContext`.
Invariant `volThe × boost === mong`; preview ≡ output within 0.10 dB.

### 1.7 · Past breakages — why the fences exist

The playback and split-audio regression fixtures live under `app/scripts/cut/`. Preserve the original file, transport clock and silence semantics.

### 1.8 · Audio gates

Choose the test for the path changed, such as `check:cut:tachtieng` for separation, `check:cut:swap` for slot handover, or `check:cut:bed:app` for audible WebKit timing.

## 2 · Source audio, waveform, independent tracks

### 2.1 · Source audio at 1× through PCM

`services/sourceAudioPcm.ts` decodes and caches source windows. Mute the video tag only while its PCM replacement actually plays. Fall back to tag audio on a cold buffer, unsupported rate or decoder failure. The bed and separated strips keep their own time mapping.

### 2.2 · Waveform

Signed min/max per channel (no downmix), streamed by `src-tauri/src/waveform.rs`. Ceiling 1 048 576 bins; the view draws
≤ 2 400 pairs; 30 min / 1 GiB limit on the web build only. Cache keyed by source. Gate `check:cut:song`.

### 2.3 · Export the Audio lane to WAV

`services/audioTracksExport.ts`: from 0 to the longest tail with gaps, trim, speed, volume and fades; Float32 stereo 48
kHz, cancellable. Includes audible B-roll overlays (`tiengBroll > 0`); excludes main video clip audio. Strips outside every clip never enter the batch's video files
(deliberate). Gates `check:cut:song:signed` · `check:cut:audio-tracks`.

### 2.4 · Audio-row lock

`core/track.ts` is the source of track locks. Apply lock checks before moving, trimming, separating or deleting audio, including keyboard and menu actions.

## 3 · Playback joins

Two `<video>` slots (`components/videoSlots.ts`; code block «MỐI NỐI QUA KHE RỖI» in `VideoPlayer.tsx`). Warming up
before the in point lost the first 2–4 frames and is gone.

### 3.1 · Non-contiguous joins — the contract

1. Park the muted idle slot on the incoming in-point.
2. Flip slot, ruler and preview at the same presented-frame boundary. Release incoming audio on the first advancing frame or its timeout.
3. A same-source jump can park the other slot when it is free before the next source change.
4. The flip and fallback share `kheRoiSanSang`. Ignore stale frame callbacks.
5. A late rejected play request must not cancel a newer one.
6. `spliceAt` owns join timing. Handle an ended tag without restarting the old clip.
7. Retain a parked decoder until its URL fails or a different source needs its slot.
8. `batDauBo` advances only within the confirmed in-point frame. Restore target rate and pitch on flip. Skip this path for unknown fps, unknown frame position and frame holds.
9. `doKheRoi` confirms the parked frame by identity. Stop a timed-out micro-play without seeking again.

`check:cut:swap` exercises the transitions. Use the N72 native probe for an actual frame-gap measurement.

### 3.2 · Same-source jump — in-place seek fallback

Non-contiguous windows with a near source join: seek in place (frame-exact, slow). `upcomingJump()` (`store/timeMap.ts`)
follows `ExportPlan` order and returns `null` for another source or contiguous windows. ⚠️ Ask it independently of
source joins — gating on `standbySwitch` disables the case it exists for. Publishing refuses positions past the outgoing
clip's tail (overlaps once looped forever). Gate `check:cut:swap`.

### 3.3 · Measured costs — the frame gap lives on the AUDIO PATH

Measure the gap in the packaged player and separate video presentation from PCM startup. Use the same source, join points and output device for comparison.

### 3.4 · Dead ends — do not retry

Keep the parked decoder alive at handover. Reloading it or starting a silent HTML audio element can stall the transport.

## 4 · Viewer performance probe on the installed build

### 4.1 · Probe and flags

`app/scripts/tukiem/chay-do-hieusuat.mjs` supports join and PCM probes for an installed build. Use the same footage, join points and audio output. Presentation measurements require an unlocked, painting window.

### 4.2 · Fixes that still stand in the viewer

The first `texImage2D` from a new tag blocks ~1 s, so the colour layer waits for rVFC (`khungDaTrinhRef`). The WebGL
context is shared and survives unmount; `webglcontextlost` is handled at module level. Gates `check:cut:stage` ·
`check:cut:xemtruoc`.

## 5 · Volume curve, voice clean-up, voice-over, B-roll audio

All: absent = old behaviour, byte-identical argv and fingerprint; §1.1 applies.

### 5.1 · Volume curve on music and separated strips

`core/duongAmLuong.ts` edits the volume channel after checking track locks. Preview, merge groups, render and fingerprint must include the same curve.

### 5.2 · Clean up an MC voice into a new WAV

`core/giongSach.ts` owns the cleaned-voice version used by export, preview and cache. Generate a separate WAV aligned to the source and compensate filter delay. Persist the intent with the track.

### 5.3 · Vietnamese voice-over

Vietnamese voice-over uses the selected macOS voice. Verify the WAV header before naming the result, and expose the installed voice’s licence in the dialog.

### 5.4 · B-roll audio in the export

HM-FC-27. «Tiếng của B-roll» (B-roll sound): `OverlayItem.tiengBroll` 0…1 (0 not written), cell `tieng=`. `[N:a]` only
when staging ffprobe (`stagePlanTiengBroll`) finds audio — a silent input kills the clip; audio follows the B-roll's own
speed. Gate `check:cut:tiengbroll`.

### 5.5 · `aresample` after `amix` with `atempo`

HM-FC-35: measured, no drift — argv unchanged (`WS-FAST-CUT-XUAT.md` §1). Gate `check:cut:args`.
