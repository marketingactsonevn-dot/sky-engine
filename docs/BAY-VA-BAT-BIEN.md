# Pitfalls and invariants — index

> **Last updated:** 2026-09-27.
> **What this is:** the router of the rule book. The rules live in four focused files; open only the one for your task.
> Older comments cite this index with a section ID; `check:anchor` resolves such a citation through the table
> below. New citations name the focused file: `docs/BAY-FAST-CUT.md` §K15.

## Which file to read

| Task | Read |
|---|---|
| Any change — first stop: recurring pitfalls, proof rules, Boss's machine, Boss's product decisions | `BAY-CHUNG.md` (§P · §F · §O · §Q) |
| Retouch engine, image pipeline, caches, Design, gallery, album, Retouch panels, numeric constants | `BAY-RETOUCH.md` |
| Fast Cut player, timeline, audio, ffmpeg arguments, clip fingerprint | `BAY-FAST-CUT.md` |
| Installed `.app`, Tauri/Rust, sidecars and their builds, engine launcher, self-test, long jobs, MiniMax/Download processes | `BAY-NATIVE.md` |
| UI styling and component rules | `LUAT-GIAO-DIEN.md` (shared) · `LUAT-GIAO-DIEN-WS.md` (Fast Cut, Retouch, Config Hub) |
| Behaviour and contracts of a workspace | `WS-*.md` (routing: `DOC-TRUOC.md` §2) |

## Where each ID lives

| Section | File (items) | Topic |
|---|---|---|
| §A | `BAY-CHUNG.md` (11–14) · `BAY-RETOUCH.md` (1–10) | Invariants |
| §B | `BAY-RETOUCH.md` (1–36, 42–46) · `BAY-NATIVE.md` (37–41) | Traps that have fired once |
| §P | `BAY-CHUNG.md` | Recurring pitfalls |
| §C | `BAY-CHUNG.md` (8, 10, 24, 30–34, 36, 41–42, 45, 49, 51–54, 64–67, 78, 80–84) · `BAY-RETOUCH.md` (2–7, 9, 11–20, 22–23, 26–29, 37, 43, 55–62, 69) · `BAY-FAST-CUT.md` (46–48, 63, 68, 70–73, 75–77) · `BAY-NATIVE.md` (1, 21, 25, 35, 38–40, 44, 50, 74, 79) | Mandatory conventions |
| §D (thresholds, whole-section anchor) | `BAY-RETOUCH.md` · `BAY-FAST-CUT.md` (splice rows) · `BAY-NATIVE.md` (MiniMax preset row) | Thresholds with a basis |
| §E | `BAY-RETOUCH.md` (1–19, 27–30) · `BAY-FAST-CUT.md` (20–26) | Tried and made worse |
| §F | `BAY-CHUNG.md` | What proves what |
| §G | `BAY-RETOUCH.md` | Frozen decisions |
| §H | `BAY-RETOUCH.md` | Contract zones |
| §I | `BAY-CHUNG.md` (7–8) · `BAY-RETOUCH.md` (1–6, 9–11) · `BAY-FAST-CUT.md` (I-bis) | UI invariants |
| §L | `BAY-NATIVE.md` | The installed build is not the dev build |
| §J | `BAY-RETOUCH.md` | Measuring tools |
| §K | `BAY-CHUNG.md` (K14) · `BAY-RETOUCH.md` (K1–K11, K13) · `BAY-FAST-CUT.md` (K15) · `BAY-NATIVE.md` (K12) | Buffer and cache-key rules |
| §M | `BAY-RETOUCH.md` | Standing product decisions and early survey findings |
| §O | `BAY-CHUNG.md` | Boss's machine is not a build machine |
| §N | `BAY-NATIVE.md` | Six traps of a long-running job with a Stop button |
| §N-bis | `BAY-NATIVE.md` | Three traps of an engine with huge external models |
| §N-ter | `BAY-NATIVE.md` | Five traps of a long render that failed at the very end |
| §N-quater | `BAY-NATIVE.md` | Four traps of reading engine documentation |
| §N-quinque | `BAY-NATIVE.md` | Five traps of building a sidecar from source |
| §N-sexies | `BAY-NATIVE.md` | Six traps in the Rust and Python layers |
| §N-septies | `BAY-CHUNG.md` | Five traps of one front-end bug class |
| §N-octies | `BAY-FAST-CUT.md` | Eight traps in Fast Cut and Download: stored values, colour, focus and test values |
| §N-nonies | `BAY-FAST-CUT.md` | Seven traps in playback, render state and measurement |
| §Q | `BAY-CHUNG.md` | Boss decisions for the open-source learning batch |

## Rules for this rule book

- IDs are addresses: a section letter, a sub-section ID (`K14`, `L-1ter`, `N-octies-5`, `I-bis`) or a numbered item
  (`C-19`, `I-bis item 16`). They never change and never repeat across the four files. A new numbered item takes the
  next number unused in ANY file for that letter, and goes into the file that owns its topic.
- Cite by path and ID: «`docs/BAY-RETOUCH.md` §A-8», «§K14 of `docs/BAY-CHUNG.md`». `check:anchor` fails a citation that
  names the wrong focused file.
- Evidence behind engine constants lives in `engine/bench/*.md` (`BUG-RESOLUTION-INVARIANCE.md`, `OCCLUSION-AWARE-RESHAPE.md`,
  `PERF-RESHAPE.md`, `VERIFY-MODULES.md`, `GPU-PLAN.md`, `corpus/DIEU-TRA-*.md`); do not delete them.
- Installer version numbers quoted in these files belong to four numbering epochs (`KY_DANH_SO`, `PHAT-HANH.md` §5-bis);
  Retouch recipe numbers (`pipeline_version` 1–8) are a separate system.
