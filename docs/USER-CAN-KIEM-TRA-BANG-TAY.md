# User-Only Actions

> **Last updated:** 2026-10-06.
> Work only Boss can supply: devices, material or accounts agents cannot reach (**EXTERNAL**) · subjective listening and
> viewing (**SENSES**) · heavy runs and deferred items started only on Boss's order (**BOSS ORDER**).
> Agents blocked by an item cite its `TAY-…` code and do not copy it elsewhere.
> Not here: agent-runnable checks, including installer acceptance → `TRANG-THAI.md` §4.10–§4.11 · product rules →
> `WS-*.md` and `TRANG-THAI.md` §6–§7 · release procedure → `PHAT-HANH.md`.

---

<!-- muc-luc: generated from the ## / ### headings — rebuild with `node app/scripts/check-so.mjs --mucluc`, do not edit by hand -->
**Contents** — read the section you need, not the whole file. Line numbers: `grep -n '^## \|^### ' docs/USER-CAN-KIEM-TRA-BANG-TAY.md`

- 0 · Rules of this file
- B · Devices and accounts
- C · Data outside Git
- D · Boss's senses and devices
- E · Boss orders and approvals
<!-- /muc-luc -->

---

## 0 · Rules of this file

1. **Three kinds only:** EXTERNAL (devices, real material and client-image rights, Boss's accounts, delivered files),
   SENSES (Boss's ears on real speakers, eyes on the LG screen), BOSS ORDER (real MiniMax generation, long GPU runs, the
   full suite, Windows).
2. **Product decisions do not wait for Boss.** Since 2026-09-26 they are made on Boss's behalf and recorded in `WS-*.md` and
   `TRANG-THAI.md` §4, §6, §7. Boss changes one by saying so; agents do not re-ask.
3. **Agent-runnable checks never wait for Boss**, including installer checks. A locked screen makes a run NOT MEASURED,
   not passed, and is no reason to make Boss sit at the machine.
4. **Self-test results are never Boss receipts.** Each piece of evidence names its version and scope.
5. **Each item states** its kind, why it needs Boss, the shortest procedure and what it blocks.
6. **`TAY-` codes are contracts**: never reused. When done, delete the item and record the result where it unblocks work
   (`TRANG-THAI.md`, or the installer's row in `BAN-GIAO.md` §2). Agents never mark an item done. A `TAY-` code not defined
   below is retired; its contract is in `WS-*.md` and any remaining work in `TRANG-THAI.md`.
7. **Reporting a manual finding:** item code + window size + workspace, then Control Center → «Gửi log» (Send log) and
   send the `.zip` from the Desktop.

---

## B · Devices and accounts

**TAY-B4 · Publish the installer to Drive — only when Boss decides to release** (EXTERNAL)
- Only the account `nguyenle.8607@gmail.com` can upload to the Drive folder «SKY Engine Update». Review builds stay
  REVIEW and unpublished (decided 2026-09-26); agents may edit `releases/updates.json` locally but never upload or
  share links. `url` holds the folder link; no installer upload is recorded.
- *Procedure:* `PHAT-HANH.md` §6.2–§6.3 — upload the `.dmg` and `updates.json` to the Drive folder; `url` stays the Drive
  FOLDER link committed in `releases/updates.json` (the generator's closing message that says «paste the .dmg link» is
  stale).
- *Blocks:* the update banner (M8, `TRANG-THAI.md` §4.10).

**TAY-B6 · An external drive for the durable-write measurement** (EXTERNAL)
- The studio has no suitable drive. Exports sync file and folder before rename (+9.9–19 ms per 44.8 MP file on the
  internal SSD); USB and network drives are unmeasured. Never bench on Recovery or system volumes.
- *Procedure:* plug it in and name it; the agent runs
  `engine/.venv/bin/python engine/bench/do_ghi_ben.py --dir /Volumes/<drive>/tmp --vi-mo-only`.
- *Blocks:* the claim "at most 3 % slower export" on slow drives.

---

## C · Data outside Git

**TAY-C8 + TAY-C13 · Delivered client files may be broken** (EXTERNAL)
- Two fixed bugs cannot repair old files: HEVC `.mp4` cut before 2026-09-12 carry `hev1` (Apple players refuse them); 2.6
  and older could export masked adjustment layers without colour (`BAY-FAST-CUT.md` §C-73). Only Boss knows what was
  delivered.
- *Procedure:* Boss lists suspect files; the agent checks only those, keeps originals and re-exports broken clips. No bulk
  scanning of client media.
- *Blocks:* nothing.

**TAY-C11 · Real studio material** (EXTERNAL)
- Only the studio has the material and client-image rights. Copy it into `Asset Use For Testing/<item>/` at the
  repository root (git-ignored; the old folder was deleted on 2026-10-06) and tell the agent. Agents use
  only material handed to them; synthetic data is never studio validation.

| Material | For |
|---|---|
| ~20 photos with a grey card or white dress | WB eyedropper (HM-RT-01) |
| ~20 R5m2 party photos at ISO ≥ 3200 | High-ISO noise reduction (HM-RT-22) |
| `.CR3` files from two R5m2 bodies | EXIF preset by serial (HM-RT-26) |
| ~20 R5m2 `.CR3` with embedded JPEG | "Like the camera JPEG" (HM-RT-34) |
| ~20 wedding photos: red dress/áo dài, dark suit, sky | B&W, local tone, skin protection (HM-RT-05…08), Lab Vibrance |
| 5 real speeches/vows (MC mic) | Voice cleanup, transcription (`TAY-D12`) |
| Outdoor + party-light clips with a white dress | Wedding looks and video effects (HM-FC-03/12) |
| Landscape footage with people, a rotated phone clip, a 10-bit clip | 9:16 tracking (HM-AI-22), 10-bit background (HM-AI-05) |
| Studio wedding songs | Beat-synced recap (HM-AI-06) |
| ~10 album/card PSDs | PSD import: `PSD_THAT=<list> node scripts/design/chay-nhap-psd.mjs` in `app/` |
| Video + hand-cut CSV from 3 shoots (±1 s) | Cut suggestions (HM-FC-21) |
| Phone HDR clips + a venue clip with LED flicker | HDR → BT.709, 10-bit (HM-FC-15/36/16), flicker removal (HM-FC-22) |
| ~50 wedding photos with hand-drawn subject masks (optionally labelled closed eyes / blurred / OK) | Apple Vision survey (HM-AI-12 + HM-KT-16) |

- *Blocks:* the "better" verdict of each item; no code.

---

## D · Boss's senses and devices

> First launch on macOS 15+: System Settings → Privacy & Security → **Open Anyway** (ad-hoc signed).

**TAY-D19 · Review build 1.1 — ears and eyes** (SENSES), on `SKY Engine 1.1.dmg` (`BAN-GIAO.md` §2):
1. Fast Cut, real speakers: play a project with speed-changed and ramp clips. Natural ramp audio? Music on time? Any
   ripple after a ramp or stutter at the 2× crossing?
2. Fast Cut: a join between two sources with original audio and noise reduction. Dropout or A/V offset?
3. Retouch on the LG screen, 44.8 MP recipe-6 image: drag Lipstick, Exposure on a clipped image, Lipstick right after
   switching images. Smooth? Sharp on release?
- Numbers (frame gaps, latency) are agent work (N72, N73); this asks only about feel.
- *Blocks:* Boss's feel receipt for 1.1.

**TAY-D10 · Fast Cut audio by ear** (SENSES)
- The machine checks WAV timing (`TRANG-THAI.md` §4.10 (i)). Keep default noise reduction and loudness; never tune from
  LUFS alone. Listen: playback past the picture tail (silent ⇒ agent runs `check:cut:bed:app` first); church reverb
  after noise reduction (middle level 1.6–5.6 LU, target 6); a noise floor that swells then collapses after loudness
  normalisation (⇒ `linear=true` lost); «Làm sạch giọng» on a real tape (`TAY-C11`).
- *Blocks:* "sounds fine" on real speech, church and phone audio.

**TAY-D12 · Subtitles on real tapes and a client Mac** (EXTERNAL)
- Transcribe a real church ceremony and a song with lyrics (only synthetic voices so far): invented or dropped lines,
  cue timing. Burn and open on a client Mac: complete Vietnamese diacritics.
- *Blocks:* transcription accuracy claims; arbitrating 3 lines (`TRANG-THAI.md` §4.1).

**TAY-D13 · A real album print** (EXTERNAL)
- Export a CMYK album PDF with the lab's `.icc` (embedded, not PDF/X); does the lab's RIP read the output intent, and does
  the proof match the screen? Never unplug Boss's working drive to test.
- *Blocks:* "print colour matches the screen".

**TAY-D14 · `check:cut:bed:app` on Boss's 667 MB source** (EXTERNAL)
- *Procedure:* Boss gives the path; the agent runs `SKY_BED_FILE_THAT=<path> npm run check:cut:bed:app` unlocked.
- *Blocks:* the verdict on that file (last result 46/47).

**TAY-D20 · Drop several files from Finder** (SENSES)
- Gates prove the app accepts every path it receives, not that Finder delivers all of them (`BAY-NATIVE.md` §L-8).
- *Procedure:* on the installed app, select 3–5 videos in Finder and drop them on Fast Cut, then 3–5 photos on Retouch.
  Every file must appear.
- *Blocks:* the multi-file drop claim on a real installer.

**TAY-D6 · M4 — client gallery on a real phone** (EXTERNAL)
- Export a gallery, open `index.html` on a phone, select and annotate, load the result back: the app flags KEEP and shows
  the notes on the right images.
- *Blocks:* the phone round-trip claim.

---

## E · Boss orders and approvals

`check:tatca` and a full `engine/tests/run_all.py` run only on Boss's order; agents run the leaf gates they touch.

**Native acceptance of the 1.1 batch — stopped** (BOSS ORDER, 2026-09-27: «ko cần chạy, ghi vào nợ», "don't run it,
record it as debt")
- The flag `/private/tmp/sky-cho-ranh-boss-cam` blocks every native run; agents never create, bypass or delete it.
- *Procedure:* Boss removes the flag and says so; the agent then runs `TRANG-THAI.md` §4.11 (all NOT RUN).
- *Blocks:* every item of `TRANG-THAI.md` §4.11.

**TAY-E5 · Real MiniMax video generation** (BOSS ORDER)
- Agents NEVER generate on their own: no T2V, F2V, reference, continuation, queue timing or direct engine/bridge calls
  (including `check:minimax:gen-that`, `check:minimax:acc27`). `SKY_SELFTEST_BRIDGE_THAT=1` is set only inside an ordered
  run. Stage 1 (fake bridge) is agent work (`TRANG-THAI.md` §4.4, §4.11 item 6). Generation-dependent cases stay
  UNVERIFIED.
- *Stage 2 on order* (exclusive GPU slot, no performance runs alongside): a 3-item Draft 5 s queue on the installer (time,
  `sky-h3-bridge` peak RAM, no leftovers, a bridge killed at item 2 fails only item 2, no false «Có thể đã treo» chip) and
  the batch (v) generation cases (picture, audio, length, F2V first frame, last-frame toggle, workspace switches, Ref2VA,
  «Tiếp cảnh»).
- *Stage 3, only if stage 2 justifies it:* «Tiếp cảnh» chains (ΔE00 and SSIM at joins) and «Mở trong MiniMax» face drift
  (10 portraits). Never claim "seamless" or "overnight" from a fake bridge.
- *Blocks:* seamless continuation, no face drift, overnight queue; the generation cases of batch (v).

**TAY-E3 · Real MiniMax preset measurement (`BENCH_B`) — deferred** (BOSS ORDER)
- Needs 2+ GPU hours and all 268 GB of weights; defaults were chosen on quality (`WS-MINIMAX.md` §5).
- *Procedure when opened:* dry run, then `npm run minimax:do-preset -- --that --doi-chung` (`WS-MINIMAX.md` §8); record in
  `app/scripts/minimax/preset-bench.ts`; run `check:minimax:preset-bench`.

**TAY-A13 · Windows build — deferred since 2026-08-24** (BOSS ORDER)
- No Windows packaging until Boss reopens it. Decided direction: hide MiniMax; bundle a pinned embeddable Python.
  Background: `BO-CAI-WINDOWS.md`.
