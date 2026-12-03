# WS-DOWNLOAD — Download workspace

## 1 · Download

A queue row represents one video or audio file. A retry keeps the old result. The desktop app runs yt-dlp through its native bridge. History stores completed results. The active queue is local to the running app.

## 2 · Implementation

Start at `app/src/download/workspace.ts`. The queue and retry state live in `store/useStore.ts`, URL parsing and error messages in `core/`, yt-dlp arguments in `engine/ytdlpArgs.ts`, native calls in `engine/native.ts` and the subprocess in `app/src-tauri/src/download.rs`. The speed test has its own `speedtest/` client. Download-to-Fast-Cut handoff enters through `download/host.ts`.

## 3 · Main flow

```
paste / drop / clipboard → parseUrls → 'queued' → probePump (3 lanes) → 'ready' → downloadPump (3 lanes)
  → ytdlpArgs.ts → invoke('run_download') → yt-dlp (execve, no shell) → DLJSON: → vp9→h264 → rename → 'done'
```

### 3.1 · yt-dlp command invariants

`engine/ytdlpArgs.ts` creates arguments for one URL and file per row. Keep quality-specific output names and use a per-task staging folder under the destination for atomic rename. Cookie settings apply to both probing and downloading. `check:download:args` exercises both argument lists.

### 3.2 · Progress, retry, history

Progress without a total stays indeterminate. Transient transport/provider drops (`connection reset`, `read timed out`, TLS EOF, HTTP `502`/`503`/`504`) auto-retry once on probe and up to twice on download; `probe_url` in `download.rs` enforces a wall-clock deadline (`4× socket-timeout`, clamped `60–180 s`) so stalled providers never hang a probe lane. TLS and timeout failures surface distinct actionable messages without ever disabling certificate verification. Stop disarms retry timers. Only completed results enter persistent history. Opening a result in Fast Cut uses the shared handoff and checks the queue before switching.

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

## Giao diện và phép kiểm

`DownloadWorkspace.tsx` chọn màn hình. `core/queueFilter.ts` ánh xạ trạng thái của store vào bộ lọc. `RecentDownloads.tsx` đọc lịch sử, `InternetSpeedCard.tsx` hiển thị chẩn đoán mạng. Xem các phép kiểm theo chức năng bằng `npm run verify -- download`.

Lỗi chỉ gặp trên bản cài (chữ ký yt-dlp, extractor, VP9) có hướng điều tra trong [hợp đồng native](BAY-NATIVE.md).
