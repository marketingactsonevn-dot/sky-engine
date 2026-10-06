# SKY Engine

> **Last updated:** 2026-10-06. Latest installer: the last row of `docs/BAN-GIAO.md` §2.
> This file: a 30-second product summary, the essential commands and the operating rules.
> **To work in the repository, open [`docs/DOC-TRUOC.md`](docs/DOC-TRUOC.md)** — the reading map, update rules and
> repository layout (§1).

**One window, four workspaces**, switched by the header toggle.

| Workspace | What it does | Code |
|---|---|---|
| **Fast Cut** | Cuts a long master into clips from a CSV shot log or by hand; FFmpeg stream copy, timeline, export | `app/src/cut/` |
| **Retouch** | Portrait retouching: open a batch, edit on a light proxy, export at full size | `app/src/` + `engine/` |
| **Download** | yt-dlp wrapper: video/audio downloads, three-lane queue | `app/src/download/` |
| **MiniMax** | Local AI video generation (MiniMax H3, native `h3-metal` engine — no Python/ComfyUI) | `app/src/minimax/` |

Stack: **Tauri 2 (Rust) + React 19 + Tailwind 4**, plus a **Python 3.12 engine** served over local HTTP for Retouch.

## Commands

```bash
cd app && npm run desktop          # dev build (tauri dev); Boss tests on this
cd app && npm run check:<area>     # the check that covers the contract you changed — see "Choosing checks"
cd app && npm run check:tatca      # full suite (collects every check:* gate); only on Boss's order
```

Release order: bump the version first (`node app/scripts/phien-ban.mjs --minor`; resetting the number needs
`CHO_PHEP_LUI=1` and a new `KY_DANH_SO` epoch), then `bash app/dong-goi-engine.sh` if `engine/` changed (the payload
carries the engine version), then build in a yard outside the repo. Full procedure: [`docs/PHAT-HANH.md`](docs/PHAT-HANH.md).
Never use `npm run desktop:dmg` for a release: it runs `tauri build` inside the repo tree, which macOS blocks there
(`app/scripts/make-dmg.sh` header); the yard procedure in `docs/PHAT-HANH.md` replaces it.

## Operating rules

1. **Commit only on Boss's order** (a batch brief may authorise commits for that batch). **Never `git stash` the whole
   tree** — it once erased the uncommitted work of four parallel sessions (`docs/BAY-CHUNG.md` §K14).
2. **The debt list is a record, not a queue.** When the assigned work is done, report and stop. Never start an item
   marked ⏸ or 🔒 in `docs/TRANG-THAI.md`.
3. **Never loosen a gate threshold or delete a test.** Every fix needs a real negative control: reproduce the bug, see
   the gate fail, then fix. A gate that has never failed proves nothing.
4. **Docs can be wrong — grep the code before trusting them.** When docs and code disagree, the code shows what runs;
   fix the doc in the same change.
5. **Every batch updates the docs and removes dead code and stale docs.** This is standing work, not optional.
6. **This machine is Boss's workstation, not a build machine** (`docs/BAY-CHUNG.md` §O): no stray background
   processes; `ps` must be clean at the end of every turn; heavy work goes through `app/scripts/tukiem/nang.sh`.
7. **User-only work stays out of the debt list.** Hands-on or visual acceptance, system dialogs, `sudo`, deleting
   untracked data, deleting branches or stashes, running `check:tatca`, product decisions → `docs/USER-CAN-KIEM-TRA-BANG-TAY.md`;
   agent-actionable debt → `docs/TRANG-THAI.md`.
8. 🚫 **Agents never generate MiniMax video on their own** — no T2V, F2V, reference, scene continuation, queue benchmarks,
   `check:minimax:gen-that`, `check:minimax:acc27`, or direct generation calls into the engine or bridge. Use mocks, the
   fake bridge and existing outputs; mark generation-dependent acceptance UNVERIFIED until Boss orders a run
   (`docs/USER-CAN-KIEM-TRA-BANG-TAY.md`).
9. **Never publish, upload or install over Boss's installed app.** Deleting user data means moving it to the Trash;
   emptying the Trash is Boss's call. `make-dmg.sh` refuses to overwrite an installer unless `GHI_DE_BAN_CU=1`, which needs
   Boss's order.
10. **Parallel lanes:** split work by file, one owner per file and per worktree; shared files (`i18n.ts`, `package.json`)
    have one owner. Never message a workflow agent that is still running — it starts a second writer in the same worktree.
    A final reviewer reads every lane's diff and re-runs the gates on the merged tree.
11. **Code comments** state what, why and the invariant, with at most one number and its condition. Dated history,
    sessions and Boss quotes belong in commit messages, not comments. New and rewritten comments are in English;
    existing identifiers keep their names.

### Standing Boss orders

- Every number in a feedback file is a reproduction scenario, not a hard requirement. Reorganising never removes a function.
- Never report "done" when only the form changed, when the only proof is a shallow DOM check, or when code is missing.
  Never bring the "unfinished" count to zero by hiding, renaming or narrowing scope.
- Restarting the dev server or rebuilding a dependency cache is not proof that an INSTALLER bug is fixed.
- A result Boss has verified (for example the audio-separation fix) is preserved; merge causes only with evidence.
- Keep the SKY Engine identity; typography and text size may change to build a clear hierarchy, but never change the
  app-wide type scale to fix a few popups. Tidy by hierarchy, not by deleting or hiding.
- The audio area opens only under `docs/BAY-CHUNG.md` §Q-2 (off by default, frozen audio constants untouched,
  `check:cut:tachtieng` · `check:cut:hlnhac` · `check:cut:daorec` green after every touch).

### Working with Boss

- Chat with Boss in Vietnamese; call the user "Boss" in every `.md` file, including quoted speech. Docs are in English.
- Boss's orders are short and pack several items into one sentence: each item is its own task; never report the whole
  order done after finishing one.
- No rosy reports: say "not tested" when it was not tested. Reports carry real measurements, before → after, with the
  command that produced them; gate and test counts are read from the run, never copied.
- Conditional orders ("check X, then do Y"): answer the condition with measurements first; if it fails, report the numbers
  and do not do Y anyway.
- Fixed code is not a delivered fix: before reporting "done" on anything Boss will hand-test, either build an installer
  (only on Boss's order) or say plainly that the installer on disk does not contain the change, and record the hand test
  in `docs/USER-CAN-KIEM-TRA-BANG-TAY.md`.
- Do not re-ask settled decisions (`docs/TRANG-THAI.md` §6 deferred, §7 closed; product decisions in
  `docs/BAY-CHUNG.md` §Q). The app does open RAW (`.cr2 .cr3 .nef .arw`), Fast Cut does have transitions, and
  Retouch does have an AI tab — never repeat the old claims otherwise.
- When Boss grants full authority ("I'm going to sleep, you decide"), finish the work and report once.
- Boss's native-run ban flag is a stop order, not an obstacle: a refused run is recorded as refused, never as "nearly passed".

## Choosing checks — enough, never repeated

This section is the only owner of the check-selection policy. At the start of each batch write one line: **contract
changed → checks chosen → why**. Open a bundle's members once (`node -p "require('./app/package.json').scripts['check:app']"`)
and run either the bundle or the exact leaves, never both on the same input. Nested and duplicate gates of the full
suite are listed in `app/scripts/cong-cha-mien-tru.mjs` (`MIEN_TRU`/`TRUNG`).

| Changed | Default checks |
|---|---|
| Docs or comments only | the diff plus the touched doc/reference gates (`check:so`, `check:anchor`); no build, no native, no engine suite |
| Local UI/TS | `typecheck` once at the end of the batch plus the behaviour gates of that area |
| Engine logic / Rust | the regression tests covering the change plus related contract gates; a whole crate/suite only for shared scope |
| Native media / compositor / audio | the native scenario on the changed path with the real engine; browser/unit green does not replace it |
| Final installer | version, signature, payload and a native smoke on the changed path of that artifact; all `check:app` keys only for cross-workspace changes |

- **Reuse** a green result when the code, dependencies, fixtures, environment and relevant flags have not changed. A
  batch report carries a short receipt per check: command · commit/tree · result · **run / reused / skipped + why**. Never
  write "passed" for a check that did not run.
- **Only on Boss's order:** `check:tatca`, `engine/tests/run_all.py`, and full native runs of every workspace after each fix or build. Never rebuild for a docs change.
- Native measurements run one at a time; cheap independent checks may run together. Use as many parallel lanes as the work needs, no more.
- On a failure keep the smallest useful log and diagnose once before re-running. A known product bug stays red/open; do not call it "environment" without evidence.
- Rust: `cargo test` and `cargo clippy --all-targets -- -D warnings` in `app/src-tauri`. Engine: `npm run check:engine:nhanh`;
  the full `engine/tests/run_all.py` (about an hour) only on Boss's order, judged by "no NEW failures".

## Development environment

- `cd app && npm run desktop` runs Tauri dev (Vite pinned to port 5174); `npm run dev` is the web build in Chrome with no
  Tauri and no engine. Green jsdom or Chrome proves nothing about the installed WKWebView build (`docs/BAY-NATIVE.md`
  §L-5); ask which build Boss saw before debugging.
- Engine Python is `engine/.venv/bin/python` (built by the setup below); the system `python3` lacks numpy/cv2. AI
  models are not inside the `.app`: shared store `/Users/Shared/AI_LIBRARY/SKY_Engine/` plus the basic models in
  `engine/models/` (`engine/bootstrap.py`).
  Target: Apple Silicon, macOS ≥ 13.3.
- Xcode licence not accepted ⇒ `/usr/bin/git`, `clang`, `ar` and `strings` become refusing shims. Paste the toolchain
  block of `docs/PHAT-HANH.md` §0 before any build or cargo command; `xcodebuild -license check` exiting 0 means accepted.
- Stale cargo cache: `app/src-tauri/target` can keep absolute paths from the repository's old name, so `cargo test` fails
  with "failed to read plugin permissions". Fix with `cargo clean -p tauri -p retouch-engine` (repeat with `--release`
  before `desktop:build`); never clean the whole target folder.
- Audio-separation fixtures are generated with the ffmpeg sidecar; Boss's real file is read only through
  `SKY_BED_FILE_THAT=` (never committed). macOS asks for Desktop/Documents access once; a refusal shows up as a silent
  "Operation not permitted".

## Setup after a fresh checkout

Dependencies, sidecars and build outputs are not in Git. They were deleted at the 2026-10-06 close, so no npm script, gate or
engine test runs until they are rebuilt (network needed):

```bash
# from the repository root
(cd app && npm ci)                                                  # app/node_modules
/Library/Frameworks/Python.framework/Versions/3.12/bin/python3 engine/bootstrap.py   # engine/.venv
engine/.venv/bin/python -m pip install -r engine/requirements-lock.txt   # the dev venv's exact packages, pytest included
bash app/dong-goi-ytdlp.sh                  # yt-dlp + deno sidecars (sha256-pinned); `npm run desktop` and cargo need them
engine/.venv/bin/python engine/bench/lay_raw_mau.py                 # RAW samples for the RAW gates (sha256-pinned)
make -C app/native/h3-bridge                                        # local sky-h3-bridge build, only for bridge work
```

For a release also run `bash app/dong-goi-python.sh` and `bash app/dong-goi-engine.sh` (`docs/PHAT-HANH.md`). Tauri's
`gen/` and `dmg-background.png` rebuild themselves. `engine/models/` and the bespoke sidecars in
`app/src-tauri/binaries/` (ffmpeg, ffprobe, sd-cli, llama-server, whisper-cli, sky-h3-bridge) stay on disk and are never
moved.

## Test media (outside the repo)

Boss's test media was deleted at the 2026-10-06 close: `Demo/` (reference photos `Demo/Ảnh Raw demo`, Evoto
comparisons), `Asset Use For Testing/`, `engine/bench/corpus/images/` and the dev-run folders of `engine/config/`.
Gates that read it fail until Boss supplies the media again at its original path:

- `Demo/Ảnh Raw demo` (readers: `git grep -l 'Ảnh Raw demo' -- engine app ':!*.md'`): e.g. `check:engine:nhanh`,
  `check:retouch:wbpick`, `check:retouch:luat-exif`, `check:mat`, `check:keomat`, `check:look:engine`.
- `Asset Use For Testing/`: `check:rang`, `check:lut:cuoi`. Corpus images: `check:autocrop`, `check:phienban`; `check:detect`,
  `check:ground`, `check:sam` when their weights are installed.
- RAW samples (`engine/bench/raw/`, fetched by `lay_raw_mau.py`): `check:raw:giaima`, `check:retouch:raw:vaisang`,
  `check:phienban`, `check:retouch:luat-exif`.
- `check:cut:hoatron` and `check:cut:xemthu:khop` fall back to synthetic `testsrc2` media: green, but weaker.

To run them, Boss copies the media back from his private backup to the same paths; never repoint code elsewhere.

## Git history — three logical sessions

The repository keeps the history of the **three most recent logical work sessions** (a batch plus its closing pass is one
session; the session table is `docs/BAN-GIAO.md` §6). No milestone tags, archive branches, bundles or hidden refs keep
older history. Compaction moves the shallow boundary (`.git/shallow`), so retained commits keep their hashes and older
commits are gone. Compact only after a batch is merged and no agent is writing to Git, and before the final installer
build. Knowledge that still matters lives in `docs/`, never in history; docs do not use commit hashes as sources. Real
unfinished work is recorded as current state (`docs/TRANG-THAI.md` §4.9); the old WIP patches were dropped at the
2026-10-06 close. Installers on disk: only the newest, in `releases/`; older ones move to `_RAC_TONG_HOP/`
for Boss to delete (`docs/PHAT-HANH.md` §5-bis).

**Read-only folders:** `releases/` (written only by the release procedure) · `vendor/` · `engine/models/` (never move:
`eyelash_matting_768.onnx` and `segformer-fp-1024.onnx` cannot be downloaded again) · `engine/config/presets/` ·
`_RAC_TONG_HOP/` (only during a clean-up: removed material awaiting Boss, ignored by Git; Boss empties it).
