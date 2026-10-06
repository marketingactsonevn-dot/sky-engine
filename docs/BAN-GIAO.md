# Handover — SKY Engine

> **Last updated:** 2026-10-06.
> **Role:** the only handover file (`check:so` SO-3): installers kept on disk and Git retention (§2), and the three most
> recent sessions (§6). Newest installer: the last row of the §2 table. Newest session: the last entry of §6.
> **Not here:** rules and pitfalls → `BAY-VA-BAT-BIEN.md` · open debt → `TRANG-THAI.md` · Boss-only actions →
> `USER-CAN-KIEM-TRA-BANG-TAY.md` · release procedure and numbering → `PHAT-HANH.md` · workspace detail → `WS-*.md` ·
> how to update this file → `DOC-TRUOC.md`.

## 2 · Installers kept and Git retention

Three separate version systems:
- **App version:** `1.1.0` (DMG `SKY Engine 1.1.dmg`).
- **Release sequence:** `seq` = epoch × 1 000 000 + major × 10 000 + minor × 100 + patch. Epoch `KY_DANH_SO` = 4 since
  1.1, so 1.1.0 is `4010100`. Names repeat across epochs; `seq` orders them (`PHAT-HANH.md` §5-bis).
- **Retouch recipe:** `pipeline_version` 8. It does not follow the app version.

The disk keeps only the newest installer (`ls releases/*.dmg`; Boss, 2026-10-06); older ones go to `_RAC_TONG_HOP/` for
Boss to delete. The kept installer is a REVIEW build, not published. Exactly one row carries «LATEST INSTALLER». A build stamp with `+`
after the hash means a dirty tree: not canonical.

| Built | Version | Source | DMG size | sha256 · build stamp · seq | Contents · checks |
|---|---|---|---|---|---|
| 2026-09-27 03:35 | **1.1** (epoch 4) ← **LATEST INSTALLER** — REVIEW, not published | `1581184`, clean tree | 1 017 535 519 B | `6e20f1a6817df7ef12132f1dfa2e1283c7ce51440b3fbe3630d3ce8cb95453fa` · `1581184 2026-09-27T03:32` · 4010100 | 6.AM. App 1.1.0, engine 1.1.0, recipe 8. `check:bundle` · `check:minimax:bundle` · `check:sdcpp:bundle` green (`llama-server` inside the `.app` matches the pin ledger + patch, system libraries only, minos 13.3, reads no `config.ini`). DMG app cdhash = built app (`d1796eed…`); seal OK; 0 pyc; DMG has 4 entries + 9 sidecars; `.DS_Store` layout matches the template (file read only — Finder rendering UNVERIFIED). `updates.json`: 1.1.0 · seq 4010100 · keeps Boss's Drive folder link. `seq_tests` guards 3030500 → 4010100 → 1.2. Not run: `check:tatca`, full `run_all`, `check:app`, native smoke (Boss decision). Batch native acceptance NOT run — debt (`TRANG-THAI.md` §4.11). No Boss acceptance receipt |

**Git retention** (policy: the Git history section of `README.md`):
- Git keeps the three logical sessions of §6 (6.AL · 6.AM · 6.AN). The repository is shallow at boundary `f585e51`;
  every hash of those sessions is unchanged, so the 1.1 build stamp resolves. Older hashes do not.
- About 111 MB of the ~136 MB pack (`git count-objects -vH`) are the three videos once tracked under `Demo/`, still inside
  retained commits. They leave Git when those sessions roll off, or by a history rewrite only on Boss's order (it would
  break the 1.1 build stamp).
- Only `refs/heads/main`: no tags, archive branches, bundles, stash or remote.
- The unmerged work of four old `wip/*` branches (patch files) was dropped at the 2026-10-06 close
  (`TRANG-THAI.md` §4.9).
- Six gates that once read pre-feature trees from `moc/*` tags now read tracked fixtures: `check:retouch:cbdl` ·
  `check:retouch:nr:wavelet` · `check:retouch:sharpen:rld` · `check:retouch:tonglocal` (`engine/tests/moc_truoc/*.gz`),
  `check:cut:chuhop` (`app/scripts/cut/moc_truoc/moc-chuhop-truoc.tar.gz`), `check:cut:kichban` (constant `CU_ML`).
  Source and sha256 are in each folder's `NGUON.md`. A missing or broken fixture fails the gate.

## 6 · Recent sessions

Each entry: order, what shipped, what was not verified. Open debt lives in `TRANG-THAI.md`.

### 6.AL · 2026-09-26 — the rest after 3.4, except MiniMax generation → review 3.5

- Order: Boss, «Làm cho xong phần còn lại ngoại trừ render minimax» ("finish the rest except MiniMax rendering").
  ⏸ items (PiP, Windows) stayed deferred.
- Retouch: duplicate `/landmarks` calls merged (first frame after a photo switch); A11 (480 MB is the steady-session
  budget) · A12 (RAM pressure) · A15 per-tier texture contract · A18 clamp line under the slider; recipe 7.
- Fast Cut: seam start-up crawl, A3 · A5 · A21 · A23, broken-project recovery, Dancing Script font.
- MiniMax (no generation): AI label on every generated output, compact ESRGAN. Local AI text: pinned `llama-server`,
  `CO_DUONG_SINH = true`. Hook that blocks whole-tree `git stash` (B5).
- Not verified: installer 3.5 had its three bundle gates green; `check:tatca`, full `run_all` and full `check:app` were
  not run. Gaps left open became the 6.AM batch.

### 6.AM · 2026-09-26 → 2026-09-27 — batch after 3.5 and session close → review 1.1

- Order: Codex leader brief after 3.5 (R1–R4 · Q1–Q3 · F1–F3 · L1–L2 · M1–M2 · AC). Excluded: MiniMax generation,
  publishing, Windows, Camera, Clip→PiP, new-model experiments, Lab Vibrance, subjective listening/viewing. Then the close
  brief: integrate, clean up, reset the version to 1.1.0, keep three Git sessions, consolidate docs, deliver, stop.
- Retouch: recipe 8 = one constant `PIPELINE_VERSION_BAN_8`, four changes, recipes 1–7 bit-identical
  (`WS-RETOUCH-ANH.md` §4.5); per-face makeup follows the person via `POST /faces/match`; one decode identity for every
  view; cold Skin 226 → 78 ms; multi-face meta clamp by the worst face (`BAY-RETOUCH.md` §A-8).
- Fast Cut: seam park confirmed by hidden micro-play; mixed surround output blocked until «Hạ tiếng vòm về stereo»
  ("Downmix surround sound to stereo") is on; static bold script face. AI text: patched `llama-server`, per-run
  loopback key. MiniMax: fail-closed bridge selection.
- Decisions: Boss 2026-09-27 — Eyeball Size keeps the lid still (`iris_px` named exception 0.65; shared gate 0.5 not
  loosened; `WS-RETOUCH.md` §4.2); Boss 2026-09-27 — native acceptance not run this session, recorded as debt.
- Close: version reset to 1.1.0 (epoch 4, seq 4010100; recipe stays 8); build clutter and DMGs 3.0 · 3.1 · 3.3 · 3.4
  moved to Trash; dead code removed with caller evidence; E4 corpus (446 images, recipe 8, ruler v3): 0 violations.
- Not verified: all native acceptance of the batch (`TRANG-THAI.md` §4.11); every acceptance that needs MiniMax
  generation (UNVERIFIED); `check:tatca`, full `run_all`, `check:app` not run.
- Follow-up the same day (Boss via Codex brief): all first-party docs condensed into English; the old-rules history file
  deleted after its live rules moved to their owners; the rule book split into `BAY-CHUNG/RETOUCH/FAST-CUT/NATIVE.md`
  behind the index `BAY-VA-BAT-BIEN.md`; UI rules split into shared and workspace files; `PHAT-HANH.md` rebuilt as one
  default procedure with `PHAT-HANH-SU-CO.md` for recovery; stale code comments repaired (comment-only apart from 19
  listed tooling/message files); doc gates migrated and extended (SO-13, rule families, no code path into
  `docs/nguon-ngoai/`, disposable raw material Boss will delete). No app rebuild, no Git history rewrite, no MiniMax generation.

### 6.AN · 2026-10-06 — project close: tidy, junk out, lighten

- Order: Boss — close the project here; tidy the folders to a sensible, standard layout; move all junk, test files and
  surplus assets into `_RAC_TONG_HOP/` for later review; make the project folder as light as possible.
- Layout: the root holds only `README.md`, `.gitignore`, `.claude/` (`settings.json`, `launch.json`, `hooks/`), `app/`,
  `engine/`, `docs/`, `assets/`, `vendor/`, `releases/`, plus the git-ignored review folder `_RAC_TONG_HOP/`.
  `BAN CAI MACOS/` became `releases/` (tracked: `README.md` install guide, `updates.json`; DMGs ignored);
  `app/scripts/make-dmg.sh` writes `releases/SKY Engine <X.Y>.dmg`. Installer retention: newest only (§2).
- Moved, not deleted, to `_RAC_TONG_HOP/<group>/<original relative path>`; restore = move back to the same path, never
  repoint code there. `1-rac` junk ·
  `2-tai-tao-duoc` regenerable (`node_modules`, `dist`, `engine/.venv`, engine payload, Tauri `gen/`, the Python
  installer, yt-dlp/deno sidecars, h3-bridge objects — now ignored, rebuilt by `make -C app/native/h3-bridge` — and the
  four RAW samples) · `3-file-test` test media (`Demo/`, `Asset Use For Testing/`, corpus images, dev-run
  `engine/config/` residue, the unused `mat_demo.jpg`) · `4-asset-thua` unused `assets/` files (`assets/build_icons.py`
  no longer writes them) · `5-ban-cai-cu` installer 3.5 · `6-viec-do` the WIP patches and
  `docs/nguon-ngoai/` (disposable raw material, now git-ignored).
- Kept on purpose: `engine/models/` (two models cannot be re-downloaded, the others have no sha256 pin), the bespoke
  sidecars in `app/src-tauri/binaries/`, `vendor/`, `assets/`, all test code and small tracked fixtures; internal folder
  names unchanged. Setup after a fresh checkout or after group 2 is deleted: `../README.md`; new tracked
  `engine/requirements-lock.txt` pins the old venv's exact package set (pytest included).
- Git: `.gitignore` rewritten in English, no project rule left in `.git/info/exclude`; the Tauri bundle icons
  `app/src-tauri/icons/*.png` (byte-identical to `assets/icons/`) are now tracked, so a fresh checkout builds; 6.AK
  dropped by the three-session rule and `.git` compacted (§2).
- Not verified: no product code changed (only paths in scripts and comments); no build, installer, native run or engine
  suite; test-media gates are red until the media is supplied again (`TRANG-THAI.md` §4.6).
- Boss emptied `_RAC_TONG_HOP/` the same day (`rm -rf`, 6.7 GB): every moved item is gone for good — test media,
  WIP patches, installer 3.5, dependencies (rebuild: `README.md` "Setup after a fresh checkout"). Size (`du -sh`):
  project folder 8.7 GB → 2.0 GB. The "60 GB" Boss mentioned was not reproduced: the large SKY data lives outside the repo —
  `/Users/Shared/AI_LIBRARY/SKY_Engine` (276 GB, MiniMax-H3 268 GB), `~/Library/Caches/SKYEngine` (1.1 GB),
  `~/Library/Application Support/com.actsone.retouchengine` (655 MB) — used by the installed app and untouched.
