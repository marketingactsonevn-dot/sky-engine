export default {
  urls: ['src/download/core/parseUrls.ts', 'check:download:core'],
  args: ['src/download/engine/ytdlpArgs.ts', 'check:download:args'],
  queue: ['src/download/store/useStore.ts', 'check:download:hangcho'],
  row: ['src/download/components/QueueItemRow.tsx', 'check:download:row'],
  speed: ['src/download/speedtest', 'check:download:speedtest'],
  ipc: ['src-tauri/src/download.rs', 'check:download:ipc'],
  layout: ['src/download/DownloadWorkspace.tsx', 'check:download:bocuc'],
  filters: ['src/download/core/queueFilter.ts', 'check:download:bocuc'],
  history: ['src/download/components/RecentDownloads.tsx', 'check:download:bocuc'],
};
