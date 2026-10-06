# Read first — the entry point to the SKY Engine repository

> **Last updated:** 2026-10-06.
> **What this is:** the reading map and the update rules. It holds no technical rules; it points to the files that do.
> **New agent:** read §1–§3 (about 60 lines), then open only the file §2 names. Large docs start with a generated table of
> contents; read the section you need, not the whole file.
> **Not here:** the current release (`BAN-GIAO.md` §2) · the full-suite receipt and open debt (`TRANG-THAI.md`) ·
> operating rules and check selection (`../README.md`).

---

## 1 · Repository map

```
App SKY Engine/
├── README.md               product summary, commands, operating rules, setup after a fresh checkout
├── .gitignore              what Git never tracks, and why
├── .claude/                agent tooling: `settings.json` · `launch.json` · `hooks/`
├── app/                    the application: Tauri 2 + React 19 + Rust
│   ├── src/                  UI and logic of the four workspaces
│   │   ├── cut/                Fast Cut   (CSV/manual cutting, timeline, export)
│   │   ├── (root files)        Retouch    (photo editing; Python engine)
│   │   ├── download/           Download   (yt-dlp)
│   │   ├── minimax/            MiniMax    (local AI video)
│   │   ├── components/ lib/    shared UI primitives, i18n, app shell
│   │   └── tukiem/             self-test scenarios that run inside the signed .app
│   ├── scripts/              every check (`check:*`) and measuring bench
│   └── src-tauri/            Rust: processes, sidecars, lifecycle, IPC
├── engine/                 the Retouch Python engine (images, AI, models; `models/` is never moved)
├── docs/                   canonical documentation (this folder)
├── assets/                 design sources: `logo.svg` · `design-system.css` · `build_icons.py` · DMG artwork
│   ├── icons/                generated icons — edit `logo.svg`, then run `build_icons.py`
│   └── nguon-goc-studio/     studio originals (`favicon.svg` + `GHI-CHU.md`); immutable
├── vendor/                 third-party code and LUTs; Git tracks only their `GHI-NGUON.md` notes
├── releases/               the newest `SKY Engine <X.Y>.dmg` (not in Git) + `updates.json` + end-user `README.md`
└── _RAC_TONG_HOP/          only during a clean-up: removed material awaiting Boss, ignored by Git
```

The repository root holds exactly one Markdown file, `README.md`; all other documentation lives in `docs/`. Test
media is outside the repository (`../README.md` "Test media").

---

## 2 · Where to find X

| You need… | Open |
|---|---|
| Open agent debt · today's status · deferred work | `TRANG-THAI.md` |
| Work only Boss can do (visual/hands-on acceptance, product decisions, `sudo`/dialogs, data outside Git, `check:tatca`) | `USER-CAN-KIEM-TRA-BANG-TAY.md` |
| What shipped recently and what was not verified | `BAN-GIAO.md` (three most recent sessions) |
| Rules, pitfalls and invariants — the rule book (`BAY-VA-BAT-BIEN.md` is its index: task → file, ID → file) | shared: `BAY-CHUNG.md` (recurring pitfalls §P, proof §F, Boss's machine §O, Boss decisions §Q) · Retouch engine: `BAY-RETOUCH.md` · Fast Cut: `BAY-FAST-CUT.md` · installed build, processes, sidecars, long jobs: `BAY-NATIVE.md` |
| UI rules, type scale, tokens, popups/popovers | shared: `LUAT-GIAO-DIEN.md` (token values: `app/src/index.css`) · Fast Cut, Retouch and Config Hub specifics: `LUAT-GIAO-DIEN-WS.md` |
| Building an installer · version numbering (epochs, `seq`) · retention | `PHAT-HANH.md` (default procedure; §5-bis numbering) · setup, sidecar rebuilds, yard problems, common failures: `PHAT-HANH-SU-CO.md` |
| The Windows port (⏸ deferred) | `BO-CAI-WINDOWS.md` |
| Behaviour, contracts and measurements of a workspace | **Fast Cut:** `WS-FAST-CUT.md` (entry: code map, edit rules, clip fingerprint, gates, pitfalls; its §1.1 says which sub-file to open) → `WS-FAST-CUT-TIMELINE.md` · `WS-FAST-CUT-TIENG.md` · `WS-FAST-CUT-XUAT.md`. **Retouch:** `WS-RETOUCH.md` (entry; its §1.4 routes) → `WS-RETOUCH-ANH.md` · `WS-RETOUCH-AI.md` · `WS-RETOUCH-THIETKE.md`. **Download:** `WS-DOWNLOAD.md`. **MiniMax:** `WS-MINIMAX.md` |
| Evidence behind engine constants | `engine/bench/*.md` (named from `BAY-RETOUCH.md`) |
| Root causes, measurements and negative controls of recent work | the commit bodies of the three retained sessions (`git log --grep=…`) and the area's `WS-*.md`; older commits are gone |

**`docs/nguon-ngoai/`** is for disposable raw material written by other agents (specs, feedback, reports, model notes); Git ignores it.
It is input, never a source of truth: canonical docs never cite it and never symlink to it, and Boss may delete it at
any time. When a task comes from that folder, copy the conclusions into `docs/*.md` and treat the raw material as gone.
If the code disagrees with it, follow the code. Check before committing:
every `grep -n "nguon-ngoai" docs/*.md` hit must describe the folder as disposable raw material, never cite it (`check:so` SO-2).

---

## 3 · Reading order for a new agent

1. This file, §1–§3.
2. `TRANG-THAI.md` §1 — today's state. Latest installer: last row of `BAN-GIAO.md` §2; HEAD: `git log --oneline -1`.
3. The entry file of the area you will change (`WS-FAST-CUT.md`, `WS-RETOUCH.md`, `WS-DOWNLOAD.md`, `WS-MINIMAX.md`),
   then the sub-file its routing table names; `LUAT-GIAO-DIEN.md` (plus `LUAT-GIAO-DIEN-WS.md` for workspace screens) for UI work.
4. `BAY-CHUNG.md` §P (recurring pitfalls), then the one rule file for your area (`BAY-RETOUCH.md`, `BAY-FAST-CUT.md` or
   `BAY-NATIVE.md`; the index `BAY-VA-BAT-BIEN.md` says which), read through its table of contents.
5. If Boss blocks your work, or you must hand work to Boss: `USER-CAN-KIEM-TRA-BANG-TAY.md`.

Docs can be wrong: grep the code before trusting them (`BAY-CHUNG.md` §P-16).

---

## 4 · Update rules — record each fact in one place

| What happened | File | How |
|---|---|---|
| A debt was paid | `TRANG-THAI.md` | Delete its row in the same change; a partial payment rewrites the row to what remains |
| New agent-actionable debt | `TRANG-THAI.md` §4 | One row: issue · evidence boundary · next step · dependency; give it the next `N-` ID when code or commits must cite it |
| Work only Boss can do | `USER-CAN-KIEM-TRA-BANG-TAY.md` | One `TAY-…` item: action · why it needs Boss · shortest procedure · what it blocks |
| A new "change this and it breaks" rule | §C of the rule file that owns the topic (`BAY-CHUNG/RETOUCH/FAST-CUT/NATIVE.md`) | Next unused §C number across all four files; never renumber; add the ID to the index table |
| Boss changes a product decision | `BAY-CHUNG.md` §Q | Edit that numbered item in place |
| Changed behaviour, contract or measurement of a workspace | its `WS-*.md` (the sub-file named by `WS-FAST-CUT.md` §1.1 / `WS-RETOUCH.md` §1.4) | Edit in place; keep only the current state |
| A batch finished | `BAN-GIAO.md` §6 | Compress: keep three recent sessions (a session is one logical batch plus its close), a few lines each: order · shipped · decisions · not verified. Before dropping the oldest, move any still-used knowledge into the owning doc. Compact Git over the same window after the batch (`../README.md` "Git history") |
| A new installer was kept | `BAN-GIAO.md` §2 | One row per DMG in `releases/`, which keeps only the newest (`PHAT-HANH.md` §5-bis); delete the rows of installers no longer there. There is one handover file forever (`check:so` SO-3) |

**Rules for every file in `docs/`:**

1. **Header:** `# Title`, then within the first 12 lines `> **Last updated:** YYYY-MM-DD.` (`check:so` SO-10), what the
   file is, when to open it, and what it does not contain (with pointers).
2. **Done means deleted.** No struck-through lines, no dated diaries, no receipts, no history archives or tombstones.
   Keep invariants; drop anecdotes.
3. **Never name a file the reader cannot open.** Never cite the disposable `scratchpad-wf/` and `docs/nguon-ngoai/`,
   or commit hashes, as sources: Git keeps three sessions, so conclusions must live in `docs/`. Upstream pins and fixture checksums are data,
   not history, and stay.
4. **A number needs the command that rebuilds it.** Prefer no static file or test counts; a stale count misleads silently.
5. **Dates follow `git log`**, written as ISO dates.
6. **User-only work never enters the debt list**, and agent work never enters the user list. A debt that is half
   Boss's keeps the agent half in `TRANG-THAI.md` with a `TAY-…` pointer.
7. **Generated tables of contents** (`<!-- muc-luc -->` blocks, `check:so` SO-11): after adding, renaming or removing a
   `##`/`###` heading run `node app/scripts/check-so.mjs --mucluc` (it rewrites only the TOC, the optional "~N lines" and
   the date). Never use `so:vasua`/`--vasua` for that: it also copies counts from the last full-suite run, even a failed one.
8. **Section IDs are contracts.** Code and docs cite `§K14`, `§C-19`, `§I-bis item 16`, `WS-….md §3.4`,
   `PHAT-HANH.md §5-bis`. Translate or reword titles freely, never change an ID, append new numbered items at the end.
   Moving or renumbering a section means fixing every citation one exact string at a time — no bulk regex replacements.
9. **Gates that read the docs.** `check:anchor`: anchors into the rule book (the index `BAY-VA-BAT-BIEN.md` plus the four
   `BAY-*.md` files; a citation naming a focused file must hit an ID of that file) and into the UI rules
   (`LUAT-GIAO-DIEN.md`, `LUAT-GIAO-DIEN-WS.md`), `.md` names and gate names in code and docs, and no code path into
   `docs/nguon-ngoai/`. `check:so`: counts with one owner, disposable-folder wording, doc names, tables, dates, generated
   TOCs, «WS-….md §N» (SO-12) and other doc-section citations (SO-13). `check:tukiem` reads `BAY-NATIVE.md` §L-6 and
   `PHAT-HANH.md`; `check:ai:hoso` reads `WS-RETOUCH-AI.md` §7; `check:ghinguon` reads the vendor `GHI-NGUON.md` notes;
   `check:tokens` points to `LUAT-GIAO-DIEN.md`. Adding, renaming or splitting one of these files means updating the
   gate's file list in the same change.

---

## 5 · Two commands

```bash
cd app && npm run check:tatca      # full suite — only on Boss's order; normally run the gates of the area you changed
cd app && npm run desktop          # dev build (tauri dev); Boss tests on this
```

Operating rules live in [`../README.md`](../README.md) only. Four things need Boss's order: **committing** (unless the
batch brief authorises it) · **building an installer** · **running `check:tatca`** · **starting any ⏸ or 🔒 item** in
`TRANG-THAI.md`.

---

## 6 · Glossary — what the codes mean

This is the only place these code families are defined; everywhere else only uses them.

| Code | Meaning | Look up |
|---|---|---|
| `N-…` (N1, N12, N50 …) | An open **debt**. The ID is a contract: a debt closes only with an ID, a measurement and a gate | `TRANG-THAI.md` §3 |
| `N-l` | Debt "the first run of a freshly built bundle often fails spuriously" — decides whether to trust a red `.app` gate run | `TRANG-THAI.md` §3 |
| `FC-0` … `FC-4` | **Work packages** of the Fast Cut upgrade: FC-0 layout · FC-1 clip speed · FC-2 B-roll, curves, ruler row · FC-3 transitions · FC-4 adjustment layers and masks | `WS-FAST-CUT-TIMELINE.md` §3 (FC-1) · §2.5, §5.3, §7 (FC-2) · §4 (FC-3) · §6 (FC-4) |
| `FC-01` · `FC-02` · `FC-03` | Three **bugs** of the Fast Cut player — unrelated to `FC-0…FC-4` | gate `check:cut:phat:app` |
| `RT-01` · `RT-02` · `RT-03` | Two meanings — read with context: the three Retouch bugs of feedback round 4 (RT-03 = brush on a cropped photo), and later three plan items (RT-01 cheek/marionette folds, RT-02 baby hair) | `WS-RETOUCH-ANH.md` §7.5 · `WS-RETOUCH.md` §4.1 |
| `WM-01` · `WM-02` · `WM-03` | Watermark work: LaMa speed · background batch · model release after idle | `WS-FAST-CUT-XUAT.md` §6.2 |
| `DL-01` · `DL-02` · `DL-UI` | Download work: internet speed card · ↻ re-download · three-zone layout | `WS-DOWNLOAD.md` |
| `UX-01` · `UX-04` · `UX-06` | Empty-screen tests of the three older workspaces (test names, not debt) | `LUAT-GIAO-DIEN.md` |
| `AUD-001…010` · `R2-001…006` | Findings of two external audits; all closed, each with its gate | the rule files (index: `BAY-VA-BAT-BIEN.md`) |
| `P-A` · `P-B` · `P-C` | Installed-build performance questions: memory · playback cadence · concurrency | `PHAT-HANH.md` §4-bis |
| `§27` | MiniMax generation lifecycle (cancel · release the model · die with the app) | `WS-MINIMAX.md` · gate `check:minimax:acc27` |
| `TAY-A…E<n>` | **User-only work**: A product decision · B system action/permission · C data outside Git, branches, stashes · D acceptance by eye/ear/hand · E gates run only on Boss's order. IDs are never reused | `USER-CAN-KIEM-TRA-BANG-TAY.md` |
| `HM-FC-nn` · `HM-RT-nn` · `HM-KT-nn` · `HM-AI-nn` | Items of the open-source learning batch (Fast Cut · Retouch · architecture · AI). `C1…C19` merge duplicate items into one piece of work (e.g. C18 = HM-KT-04 + HM-FC-38) | open work: `TRANG-THAI.md` §4.9 · contracts: the area's `WS-*.md` |
| `quyết định N` / decision N (1–32, `32a…h`) · `F.n` | Boss's product decisions for that batch, cited by code as the product reason; `F.n` are its parallel-lane rules | `BAY-CHUNG.md` §Q |

**Three terms that are easy to misread:**

| Term | Means here | Does not mean |
|---|---|---|
| **mốc** (`DiemMoc`) | a keyframe on an overlay's **parameter curve** (x · y · rotation · size · opacity · volume) | a video *keyframe*; that word is reserved for encoder GOP frames |
| **phép** | one test inside a gate; the full-suite "N phép" total is the sum of lower bounds each gate reports | a test file |
| **gate lá** (leaf gate) | a `check:*` key that runs one script directly; a key that runs `npm run …` is a bundle the full suite does not count | every `check:*` key |
