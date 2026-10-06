# WS-DOWNLOAD — Download workspace

> **Last updated:** 2026-09-27.
> The **Download** workspace (yt-dlp). Paths are relative to `app/src/download/` unless stated; `engine/…` here means
> `app/src/download/engine/…`, not the repo-root Python engine. Open when editing `app/src/download/**` or
> `app/src-tauri/src/download.rs`.
> **Elsewhere:** open debt → `TRANG-THAI.md` · full pitfall rules §L-1 … §L-1quinquies → `BAY-NATIVE.md` · DMG runbook →
> `PHAT-HANH.md` · yt-dlp plugin on Windows → `BO-CAI-WINDOWS.md` §3.3.

<!-- muc-luc: generated from the ## / ### headings — rebuild with `node app/scripts/check-so.mjs --mucluc`, do not edit by hand -->
**Contents** — read the section you need, not the whole file. Line numbers: `grep -n '^## \|^### ' docs/WS-DOWNLOAD.md`

- 1 · What it is
- 2 · Code map
- 3 · Main flow
  - 3.1 · yt-dlp command invariants
  - 3.2 · Progress, retry, history
  - 3.3 · Processes, yt-dlp updates, cookies, folders
- 4 · Gates
- 5 · Debt
- 6 · Pitfalls
  - 6.1 · Red NO_YTDLP chip on the installed app
  - 6.2 · Other installed-app traps
<!-- /muc-luc -->

---

## 1 · What it is

`yt-dlp` wrapped as a familiar download app; the bar is "like IDM, not a dev tool".

- **Layout:** centre `UrlBar` → `DaiTomTat` (four bento tiles) → `QueueCard` → `TotalsBar`; right `OptionsPanel` (360 px).
  The empty screen has no bento or totals strip (deliberate exception to `BAY-RETOUCH.md` §I item 10); header «DỪNG» /
  «TẢI TẤT CẢ» (stop / download all) show only when there is matching work.
- **Re-download (DL-02):** ↻ on a `done` row opens `TaiLaiPopover` with the last settings and starts nothing by itself;
  `redownloadItem` makes a NEW attempt on the same row and re-probes formats older than `PROBE_CU_SAU_MS` (30 min).
- **Ways in:** paste · drag from Chrome (`tauri://drag-drop` + `drag_text`) · clipboard suggestion (asks first).
- **Sources:** `core/sources.ts` maps hostnames for display only (`h === d || h.endsWith('.' + d)`); the truth is
  `extractor_key` after probing.
- **Quality:** Best · 1080p · 720p · 480p · audio only (mp3/m4a/wav); separate `.srt` subtitles (default `vi,en,ko`). **Out of
  scope on purpose:** login · trimming (Fast Cut) · AI subtitles · playlists/channels.
- **Shortcuts** (`hooks/usePhimTatDownload.ts`) each call a real store action; ignored while typing or under a modal.
- **Queue row** (`components/QueueItemRow.tsx`): the thumbnail is `object-contain` in a fixed 16:10 box (`h-10 w-16`), so
  row height stays stable (`BAY-RETOUCH.md` §I item 10) and vertical videos stay recognisable. The row tooltip is
  `title\nURL`, name first. The raw log is an icon (`ScrollText`) in the trailing cluster that opens a popover
  (`PopoverAnchor rong="md"`), not a text button on its own row.
- **`OptionsPanel` sections** are sunken cards (`rounded-card bg-sunken p-3`) with a `text-body-md text-ink` heading, the
  same pattern as the Fast Cut inspector.

## 2 · Code map

- `store/useStore.ts` (queue, `probePump`/`downloadPump`, retry) · `services/historyService.ts` (`HISTORY_LIMIT = 50`) ·
  `core/types.ts` (`MAX_CONCURRENT_DOWNLOADS = 3`) · `core/explainError.ts` (errors in plain words).
- `engine/ytdlpArgs.ts` is the ONE place that builds commands; `engine/native.ts` is the ONE place that calls `invoke()`.
- **Speed card (DL-01)** `speedtest/`: `@cloudflare/speedtest` 1.14.0 (exact pin) in a same-origin iframe, so removing the
  iframe really cancels; 40 s cap; CSP `connect-src` opens only `https://speed.cloudflare.com`; a connection error never calls
  `onFinish`, so the adapter finalises at once.
- Rust `app/src-tauri/src/download.rs`: spawns yt-dlp, reads `DLJSON:`, status chip, self-update, `ytdlp_plugin_dir`.
  Plugins: `app/src-tauri/plugins/yt-dlp-plugins/`. Sidecar build `app/dong-goi-ytdlp.sh`; dev copy `npm run sync:plugins`.

## 3 · Main flow

```
paste / drop / clipboard → parseUrls → 'queued' → probePump (3 lanes) → 'ready' → downloadPump (3 lanes)
  → ytdlpArgs.ts → invoke('run_download') → yt-dlp (execve, no shell) → DLJSON: → vp9→h264 → rename → 'done'
```

### 3.1 · yt-dlp command invariants

- `--no-playlist` in EVERY command, plus `--playlist-items 1` (one row = one file); never `-I`, `1:5`, `%(playlist_index)s`
  or `--sleep-requests`. `check:download:args` compares argv element by element.
- Destination via `-P`, not `-o`. Name `%(title).80s.%(ext)s`, with variants adding `[%(id)s]` and height, so
  `--no-overwrites` never mistakes a 1080p file for an earlier 480p one.
- One temp dir per task, `<outputDir>/.retouch-download-tmp/task-<id>`, so the last step is a `rename`; cancel deletes it.
  Nothing inside the `.app` changes at runtime.
- Probes carry `--socket-timeout` 15 s (`web`: 35 s); downloads do not. Cookies and `YOUTUBE_CLIENT_ARGS` (empty) go on both.

### 3.2 · Progress, retry, history

- `DLJSON:` lines, throttled by Rust to `MIN_EMIT_GAP = 100 ms`; no `total_bytes` ⇒ indeterminate bar.
- Transient errors (TikTok WAF, Facebook «Cannot parse data») retry up to 2 times after `RETRY_DELAY_MS = 5 000`, back to
  `'ready'` — never `'queued'`, where nothing re-runs `probePump`. Retry timers live in `retryTimers` so Stop can disarm them.
- History keeps results only (max 50); the queue is NOT restored after relaunch — by design. `.prev` is written but not yet
  read when the main file is broken.
- «Mở trong Fast Cut» (HM-AI-01) goes through `app/src/lib/moTrongFastCut.ts`, shared with MiniMax. `check:cut:handoff`.

### 3.3 · Processes, yt-dlp updates, cookies, folders

- Long-running children lead their own process groups, are recorded on disk and stop via `lenh::kill_group`
  (`BAY-NATIVE.md` §N-sexies-6).
- yt-dlp is pinned in `app/src-tauri/binaries/ytdlp.lock.json`; never copy the version into docs. After
  `STALE_AFTER_DAYS = 60` the chip turns yellow; updates run only on click, and the new binary replaces the old only after
  `--version` runs. Download is the ONLY hub with `mode='hot'`.
- Browser cookies (DL-09) are OFF by default; they never leave the machine or reach logs.
- Size estimates are marked `≈`; never print `0 B`.
- `dir_is_writable` returns `missing` · `denied` · `readonly` · `full`; only `missing`/`readonly` fall back to the default
  folder. Never delete by name pattern in the user's folder.

## 4 · Gates

`npm run check:download` = `typecheck` + args + core + ipc + row + hangcho + bocuc + speedtest + `check:drop`. Others:

| Gate | Guards |
|---|---|
| `check:engineupdate` | Engine block of all four hubs (`WS-MINIMAX.md` §3.7) |
| `check:download:live` | REAL network and yt-dlp (§6.2 regressions) |
| `check:download:speedtest:app` · `check:download:tailai:app` · `check:bundle` | installed `.app`; signed sidecar, plugin loaded |

The last two rows are exempt from `check:tatca` (`MIEN_TRU`); run them by hand per `PHAT-HANH.md` §1.2 and §4.

## 5 · Debt

Open debt: `TRANG-THAI.md`.

## 6 · Pitfalls

Pitfalls 1–5 share one shape: gates green, dev fine, INSTALLED app broken; only `npm run check:bundle` after each build
catches them. Full text: `BAY-NATIVE.md` (section named in each item).

### 6.1 · Red NO_YTDLP chip on the installed app

§L-1. `tauri build` re-signs the sidecar with the hardened runtime, and yt-dlp (PyInstaller) can no longer `dlopen` the
`Python.framework` it unpacks to `/tmp`. `bundle.macOS.hardenedRuntime` must stay `false`; to notarize, turn it on AND sign
yt-dlp with `com.apple.security.cs.disable-library-validation`.

### 6.2 · Other installed-app traps

- **Every YouTube link 403** (§L-1bis): forcing a player client helps briefly, then drops to 360p. Keep
  `YOUTUBE_CLIENT_ARGS` empty; on recurrence update yt-dlp first.
- **TikTok `Unexpected response from webpage request`** (§L-1ter): the WAF blocks curl_cffi's TLS fingerprint; a plugin
  overrides `TikTokIE`. The plugin tree needs all three levels `<package>/yt_dlp_plugins/extractor/`, `--plugin-dirs` is added
  only if the folder exists, and plugins live in `Contents/Resources/`, never `Contents/MacOS`.
- **"Downloaded but won't play"** (§L-1quater): VP9 in `.mp4`. Exclude `vp*` in the first two selector branches, sort
  `-S res,vcodec:h264,acodec:aac` (`MACOS_PLAYABLE_SORT`), post-process vp9→h264.
- **A news article refused as a playlist** (§L-1quinquies): judge by child entries (`_type` `url`/`url_transparent`/`playlist`
  or `ie_key` = real playlist).
