/**
 * CHỖ DUY NHẤT TRONG `src/download/` GỌI `invoke()` VÀ NGHE EVENT.
 *
 * Invariant (`WS-DOWNLOAD.md` §2): no component calls invoke() — everything goes through engine/native.ts.
 * `scripts/download/check-invoke-contract.mjs` đối chiếu mọi tên lệnh ở đây với
 * `generate_handler![]` trong `lib.rs` — thiếu một dòng đăng ký là gate đỏ trước khi người dùng
 * kịp bấm và nhận «command not found».
 *
 * Mọi import Tauri là DYNAMIC, đúng lệ `cut/engine/native.ts`: cùng bundle này còn được serve như
 * bản web thuần (vite 5174 trong trình duyệt), và một `import '@tauri-apps/api'` tĩnh ở đó nổ ngay
 * lúc nạp — trước khi người dùng kịp thấy dòng chữ giải thích rằng bản trình duyệt không tải được.
 */

import type { ProbeResult } from '../core/types';

/** Đang chạy trong vỏ Tauri hay trong một tab trình duyệt. */
export function isTauri(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

type InvokeFn = <T>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
type ListenFn = (event: string, handler: (e: { payload: unknown }) => void) => Promise<() => void>;

let invokeRef: InvokeFn | null = null;
let listenRef: ListenFn | null = null;

async function tauri(): Promise<{ invoke: InvokeFn; listen: ListenFn }> {
  if (!invokeRef || !listenRef) {
    const core = await import(/* @vite-ignore */ '@tauri-apps/api/core');
    const event = await import(/* @vite-ignore */ '@tauri-apps/api/event');
    invokeRef = core.invoke as InvokeFn;
    listenRef = event.listen as unknown as ListenFn;
  }
  return { invoke: invokeRef, listen: listenRef };
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   KIỂU TRẢ VỀ CỦA RUST — khớp serde camelCase trong `download.rs` từng chữ
   ══════════════════════════════════════════════════════════════════════════════════════════ */

export interface YtdlpStatus {
  ok: boolean;
  path: string;
  version: string;
  ageDays: number | null;
  stale: boolean;
  hasJsRuntime: boolean;
}

export interface DownloadProgressEvent {
  taskId: string;
  percent: number | null;
  downloadedBytes: number;
  totalBytes: number | null;
  speedBytesPerSec: number | null;
  etaSeconds: number | null;
  stage: 'downloading' | 'merging' | string;
}

/**
 * Kết cục một lượt tải. `success: false` vẫn là RESOLVE chứ không phải reject — vì lúc lỗi, thứ
 * quý nhất là `logTail`, và một `Err(String)` bên Rust chỉ chở được đúng một câu. Promise chỉ
 * reject khi không spawn được / bị huỷ.
 */
export interface DownloadOutcome {
  success: boolean;
  outputPath: string | null;
  /** Cỡ THẬT của file cuối (stat ngay sau khi tải) — `null` khi không có đường dẫn. */
  outputBytes: number | null;
  skippedExisting: boolean;
  /** Dòng lỗi đáng đọc nhất khi `success: false` — nguyên văn yt-dlp, để `explainDownloadError` dịch. */
  errorLine: string | null;
  logTail: string[];
}

export interface YtdlpUpdateProgress {
  percent: number | null;
  stage: 'downloading' | 'verifying' | 'done' | string;
}

/** Khớp TỪNG TRƯỜNG với `UpdateReport` ở `src-tauri/src/download.rs` — xem doc bên đó. */
export interface YtdlpUpdateReport {
  version: string;
  /** Cỡ file đã ghi, đo bằng `metadata()` sau rename — không phải Content-Length máy chủ hứa. */
  bytes: number;
  /** Thư mục dữ liệu app đã ghi vào (bản sidecar trong .app vẫn nguyên, làm lưới an toàn). */
  path: string;
  /** Hôm nay luôn `false` — lý do ở doc của trường bên Rust, đừng suy diễn lại ở đây. */
  needsRestart: boolean;
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   LỆNH
   ══════════════════════════════════════════════════════════════════════════════════════════ */

export async function ytdlpStatus(): Promise<YtdlpStatus> {
  const { invoke } = await tauri();
  return invoke<YtdlpStatus>('ytdlp_status');
}

/**
 * Đường dẫn ffmpeg tuyệt đối cho `--ffmpeg-location`. Hỏi một lần rồi nhớ — câu trả lời không đổi
 * trong đời một phiên app, và mỗi lần hỏi là một lần dò filesystem bên Rust.
 */
let ffmpegPathCache: Promise<string | null> | null = null;
export function ffmpegLocation(): Promise<string | null> {
  ffmpegPathCache ??= tauri()
    .then(({ invoke }) => invoke<string | null>('ffmpeg_location'))
    .catch(() => null);
  return ffmpegPathCache;
}

/**
 * Probe một link. `args` dựng ở `ytdlpArgs.buildProbeArgs` — file này không ghép cờ nào.
 * `taskId` để lượt probe vào sổ Running bên Rust (khoá `probe:<id>`) — nhờ đó huỷ được và chết
 * theo app; huỷ bằng `cancelDownload('probe:' + id, null)`.
 */
export async function probeUrl(taskId: string, args: string[]): Promise<ProbeResult> {
  const { invoke } = await tauri();
  return invoke<ProbeResult>('probe_url', { taskId, args });
}

/**
 * Chạy một lượt tải. Promise resolve khi yt-dlp THOÁT — tiến độ đến qua `onDownloadProgress`.
 * `tempDir` được Rust ghi sổ để `RunEvent::Exit` dọn được file dở của một lượt chết non (§7-9).
 */
export async function runDownload(
  taskId: string,
  args: string[],
  tempDir: string | null,
): Promise<DownloadOutcome> {
  const { invoke } = await tauri();
  return invoke<DownloadOutcome>('run_download', { taskId, args, tempDir });
}

/** Giết cả nhóm tiến trình của một mục và xoá thư mục tạm của nó. */
export async function cancelDownload(taskId: string, tempDir: string | null): Promise<void> {
  const { invoke } = await tauri();
  await invoke('cancel_download', { taskId, tempDir });
}

/** Dọn vỏ thư mục tạm sau khi một mục KẾT THÚC bình thường (yt-dlp đã dời file ra rồi). */
export async function cleanupTemp(tempDir: string): Promise<void> {
  const { invoke } = await tauri();
  await invoke('cleanup_temp', { tempDir });
}

export async function defaultDownloadDir(): Promise<string | null> {
  const { invoke } = await tauri();
  return invoke<string | null>('default_download_dir');
}

/** Hộp chọn thư mục của hệ thống. `null` = người dùng đóng tay trắng — không phải lỗi. */
export async function pickDownloadDir(): Promise<string | null> {
  const { invoke } = await tauri();
  return invoke<string | null>('pick_download_dir');
}

/** Ba trạng thái (17/08): 'missing' = thư mục biến mất, 'denied' = macOS chặn quyền (TCC) hoặc
 *  không ghi được — hai bệnh, hai lời khuyên khác nhau ở tầng store. */
/** 'readonly' · 'full' tách khỏi 'denied' từ 17/09 — ba bệnh cần ba câu (xem `download.rs::phan_loai_loi_ghi`). */
export type DirWritable = 'ok' | 'missing' | 'denied' | 'readonly' | 'full';

export async function dirIsWritable(path: string): Promise<DirWritable> {
  const { invoke } = await tauri();
  return invoke<DirWritable>('dir_is_writable', { path });
}

export async function revealInFinder(path: string): Promise<void> {
  const { invoke } = await tauri();
  await invoke('reveal_in_finder', { path });
}

export async function openPath(path: string): Promise<void> {
  const { invoke } = await tauri();
  await invoke('open_path', { path });
}

/**
 * Cập nhật yt-dlp vào appDataDir. Resolve = BÁO CÁO đầy đủ; reject = câu lỗi, bản cũ còn nguyên.
 *
 * Trả về đổi từ `string` sang object ngày 28/08 (mũi UPDATE): «đã cập nhật lên X» không phải một
 * báo cáo — nó không nói tải về bao nhiêu, ghi vào đâu, có phải khởi động lại không. Xem
 * `UpdateReport` bên `download.rs` về vì sao ba trường ấy là ba trường bắt buộc.
 */
export async function updateYtdlp(): Promise<YtdlpUpdateReport> {
  const { invoke } = await tauri();
  return invoke<YtdlpUpdateReport>('update_ytdlp');
}

/**
 * Hỏi bản yt-dlp mới nhất trên trang phát hành — KHÔNG tải gì. Resolve = chuỗi phiên bản kiểu
 * `2026.07.04` (Rust đã nghiệm thu nó có dạng ngày trước khi trả); reject = câu lỗi mạng.
 */
export async function ytdlpLatestVersion(): Promise<string> {
  const { invoke } = await tauri();
  return invoke<string>('ytdlp_latest_version');
}

/** Nội dung chữ của clipboard, cho gợi ý dán link. Rỗng khi không đọc được — không bao giờ ném. */
export async function readClipboardText(): Promise<string> {
  try {
    const { invoke } = await tauri();
    return await invoke<string>('read_clipboard');
  } catch {
    return '';
  }
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   EVENT
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/** Nghe tiến độ tải (`download-progress`, ≤10 Hz/mục — chặn bên Rust). Trả hàm gỡ. */
/**
 * NGOÀI VỎ TAURI KHÔNG CÓ SỰ KIỆN NATIVE NÀO — trả một hàm gỡ rỗng, đừng ném (sửa 08/09).
 *
 * `listen` của `@tauri-apps/api` đọc thẳng `window.__TAURI_INTERNALS__.transformCallback`; ngoài
 * vỏ, biến ấy `undefined` và nó ném một `TypeError` **trong một Promise không ai bắt** — tức là
 * làm CHẾT tiến trình, không phải hiện một lỗi. `check:muot` (fuzz bấm ngẫu nhiên mọi nút của
 * `<App>`) bắt được đúng ca ấy khi nó chạm nút «Cập nhật yt-dlp» trong bản trình duyệt.
 *
 * Mọi lời gọi khác ở file này đã đi qua `isTauri()` từ lâu; hai hàm nghe sự kiện là hai chỗ sót.
 */
export async function onDownloadProgress(
  handler: (event: DownloadProgressEvent) => void,
): Promise<() => void> {
  if (!isTauri()) return () => undefined;
  const { listen } = await tauri();
  return listen('download-progress', (e) => handler(e.payload as DownloadProgressEvent));
}

/** Nghe tiến độ cập nhật yt-dlp (`ytdlp-update-progress`). Trả hàm gỡ. */
export async function onYtdlpUpdateProgress(
  handler: (event: YtdlpUpdateProgress) => void,
): Promise<() => void> {
  if (!isTauri()) return () => undefined;   // xem `onDownloadProgress` ngay trên
  const { listen } = await tauri();
  return listen('ytdlp-update-progress', (e) => handler(e.payload as YtdlpUpdateProgress));
}
