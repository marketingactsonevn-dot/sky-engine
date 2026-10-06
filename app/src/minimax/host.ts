/**
 * THE ONLY IPC BRIDGE OF THE MINIMAX WORKSPACE — model manager, generate, history/output, upscale,
 * queue.
 *
 * THIS IS THE ONLY FILE IN `src/minimax/` ALLOWED TO TOUCH `@tauri-apps` / `invoke()` — the same
 * «one door» invariant as `download/engine/native.ts`, for the same reason: a component that calls
 * invoke directly is a command string nobody checks against `generate_handler!` — one missing
 * registration line and every build is green while the user gets «command not found» on click.
 * Two gates guard it: `check:minimax:ipc` (one door + cross-check with lib.rs + event emits) and
 * step 7 of `check:minimax:model-manifest` (every command here is in generate_handler!).
 *
 * NO MODEL URL AT THIS LAYER: Hugging Face URLs live in the manifest + Rust. The frontend knows only
 * PACK NAMES and STATES; the only URL it ever holds is the one Rust sends INSIDE a licence-error
 * payload — runtime data, not a source constant.
 *
 * HỢP ĐỒNG DÂY: khớp TỪNG CHỮ với `src-tauri/src/minimax/types.rs` + `download.rs::SuKien`
 * (serde camelCase; event là enum TAGGED `{ state: … }`). Sửa một field ở đây mà không sửa
 * types.rs (hoặc ngược lại) là UI câm — đó là lý do hai file cùng trỏ về nhau trong chú thích.
 *
 * Mọi import Tauri là DYNAMIC, đúng lệ `cut/engine/native.ts`: bundle này còn được serve như
 * bản web thuần, một import tĩnh là nổ ngay lúc nạp module.
 */

import type { MiniMaxPackageId, MiniMaxUpscaleEngine } from './core/types';

/** Đang chạy trong vỏ Tauri hay trong một tab trình duyệt/jsdom. */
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
   KIỂU TRẢ VỀ CỦA RUST — khớp serde camelCase trong src-tauri/src/minimax/types.rs từng chữ
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/** Trạng thái một gói TRÊN ĐĨA (`ModelPackageState`). `installed` CHỈ khi đủ file + đúng size
    + probe h3 không kêu — «một file dở không bao giờ được tính là đã cài». */
export type MiniMaxWirePackageState =
  | 'notInstalled'
  | 'partial'
  | 'verifying'
  | 'installed'
  | 'invalid';

/** Ảnh chụp một gói (`PackageStatus`) — đủ số để vẽ thẻ mà không kéo danh sách file lên React. */
export interface MiniMaxWirePackageStatus {
  state: MiniMaxWirePackageState;
  totalBytes: number;
  /** Byte của các file FINAL đã đúng size manifest. */
  verifiedBytes: number;
  /** Byte đang nằm trong `.downloads/<gói>/…​.part` — dùng lại được khi resume. */
  partialBytes: number;
  filesTotal: number;
  filesDone: number;
}

/** Trả về của `minimax_model_status` (`ModelStatus`). */
export interface MiniMaxModelStatus {
  modelRoot: string;
  fl2va: MiniMaxWirePackageStatus;
  ref2va: MiniMaxWirePackageStatus;
  freeBytes: number;
  /** Whether the licence of the pinned revision is accepted — the gate before the first download. */
  licenseAccepted: boolean;
  repo: string;
  revision: string;
}

/** Download progress (`DownloadProgress`). NO speed/ETA: Rust only polls the `.part` size at
    4 Hz; speed/ETA are presentation — modelService derives them from two consecutive ticks rather
    than making Rust keep state it does not need. */
export interface MiniMaxDownloadProgress {
  package: MiniMaxPackageId | null;
  currentFile: string;
  fileDownloaded: number;
  fileTotal: number;
  packageDownloaded: number;
  packageTotal: number;
  filesDone: number;
  filesTotal: number;
}

/** Estimate before download (`DownloadEstimate`) — «how much more is needed», with verified
    files + reusable `.part` already subtracted; `warning` only ADVISES, never blocks. */
export interface MiniMaxDownloadEstimate {
  packageTotalBytes: number;
  alreadyPresentBytes: number;
  additionalBytesRequired: number;
  freeBytesNow: number;
  freeBytesAfter: number;
  warning: boolean;
}

/** TYPED error of every model command (`LoiModel`) — the frontend branches on `code` and never
    parses the text. `urls` exists only for the licence case: the official model page + licence. */
export interface MiniMaxModelError {
  code: string;
  detail: string;
  urls?: string[];
}

/** Payload của event `minimax://model-download` — enum tagged `{ state }` của
    `download.rs::SuKien`, khớp từng nhánh. `downloading`/`paused` chở progress (gói nằm trong
    `progress.package`); bốn kết cục còn lại chở thẳng tên gói. */
export type MiniMaxModelDownloadEvent =
  | { state: 'downloading'; progress: MiniMaxDownloadProgress }
  | { state: 'paused'; progress: MiniMaxDownloadProgress }
  | { state: 'verifying'; package: MiniMaxPackageId }
  | { state: 'installed'; package: MiniMaxPackageId }
  | { state: 'failed'; package: MiniMaxPackageId; error: MiniMaxModelError }
  | { state: 'cancelled'; package: MiniMaxPackageId };

/** Tên event — một hằng, listener lẫn gate hợp đồng cùng đọc. */
export const MODEL_DOWNLOAD_EVENT = 'minimax://model-download';

/* ══════════════════════════════════════════════════════════════════════════════════════════
   ĐỌC LỖI — mã thô đi qua dây, chữ người sống ở i18n
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/** Code of the licence gate. */
export const LICENSE_ACCEPTANCE_REQUIRED = 'LICENSE_ACCEPTANCE_REQUIRED';

/**
 * Rút MÃ LỖI từ một lời reject của invoke. Đường chuẩn là `LoiModel.code`; các lốt khác
 * (string trần, Error) là lưới an toàn cho lỗi ở tầng Tauri trước khi lệnh kịp chạy.
 */
export function errorCodeOf(err: unknown): string {
  if (typeof err === 'string') return err;
  if (err !== null && typeof err === 'object') {
    const o = err as Record<string, unknown>;
    if (typeof o.code === 'string') return o.code;
    if (typeof o.message === 'string') return o.message;
  }
  return String(err);
}

/** Danh sách URL chính thức đính theo lỗi (ca license) — mảng rỗng khi không có. */
export function errorUrlsOf(err: unknown): string[] {
  if (err !== null && typeof err === 'object') {
    const urls = (err as Record<string, unknown>).urls;
    if (Array.isArray(urls)) return urls.filter((u): u is string => typeof u === 'string');
  }
  return [];
}

/** Lỗi này có phải «chưa nhận license» không. */
export function isLicenseRequired(err: unknown): boolean {
  return errorCodeOf(err) === LICENSE_ACCEPTANCE_REQUIRED;
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   MODEL MANAGER COMMANDS
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/** Hỏi Rust: model root + trạng thái hai gói + đĩa trống + cờ license. Nguồn sự thật là ĐĨA. */
export async function modelStatus(): Promise<MiniMaxModelStatus> {
  const { invoke } = await tauri();
  return invoke<MiniMaxModelStatus>('minimax_model_status');
}

/** Ước tính «cần thêm bao nhiêu» cho một gói — số của Rust (`minimax_download_estimate`), cùng
 *  công thức với cảnh báo 400 GiB. `ModelPanel` đọc qua `modelService.layUocTinh`. */
export async function downloadEstimate(pkg: MiniMaxPackageId): Promise<MiniMaxDownloadEstimate> {
  const { invoke } = await tauri();
  return invoke<MiniMaxDownloadEstimate>('minimax_download_estimate', { package: pkg });
}

/** Hộp chọn thư mục hệ thống. `null` = người dùng đóng tay trắng — không phải lỗi.
    CHƯA persist gì — xác nhận bằng `setModelRoot`. */
export async function chooseModelRoot(): Promise<string | null> {
  const { invoke } = await tauri();
  return invoke<string | null>('minimax_choose_model_root');
}

/** Đặt model root mới — Rust validate (BAD_PATH) + guard job sống (BUSY), trả luôn status mới. */
export async function setModelRoot(path: string): Promise<MiniMaxModelStatus> {
  const { invoke } = await tauri();
  return invoke<MiniMaxModelStatus>('minimax_set_model_root', { path });
}

/** Khởi động tải một gói. Resolve = job ĐÃ NHẬN (tiến độ về qua event), không phải đã xong.
    Reject LICENSE_ACCEPTANCE_REQUIRED (kèm URL chính thức trong payload) khi chưa nhận license. */
export async function downloadPackage(pkg: MiniMaxPackageId): Promise<void> {
  const { invoke } = await tauri();
  await invoke('minimax_download_package', { package: pkg });
}

/** Pause the running job — kill the curl child, KEEP `.part`. One job at a time, so
    pause/resume/cancel take no pack argument. */
export async function pauseDownload(): Promise<void> {
  const { invoke } = await tauri();
  await invoke('minimax_pause_download');
}

/** Tải tiếp job đang paused — cùng file, `--continue-at -`. */
export async function resumeDownload(): Promise<void> {
  const { invoke } = await tauri();
  await invoke('minimax_resume_download');
}

/** Huỷ job: giết con, xoá `.downloads/<gói>/`, KHÔNG đụng file đã xác minh. */
export async function cancelDownload(): Promise<void> {
  const { invoke } = await tauri();
  await invoke('minimax_cancel_download');
}

/** Ghi nhận người dùng đã chấp nhận license của revision ghim (một lần, persist máy). */
export async function acceptModelLicense(): Promise<void> {
  const { invoke } = await tauri();
  await invoke('minimax_accept_model_license');
}

/** Mở thư mục model trong Finder — «model nằm ngoài app» phải chỉ được tận nơi. */
export async function openModelFolder(): Promise<void> {
  const { invoke } = await tauri();
  await invoke('minimax_open_model_folder');
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   EVENT
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/** Nghe tiến độ/trạng thái tải model. Trả hàm gỡ. */
export async function onModelDownload(
  handler: (event: MiniMaxModelDownloadEvent) => void,
): Promise<() => void> {
  const { listen } = await tauri();
  return listen(MODEL_DOWNLOAD_EVENT, (e) => handler(e.payload as MiniMaxModelDownloadEvent));
}

/* ── Delete a pack / move the store ──────────────────────────────────────────────────── */

/** Tiến độ dời kho — payload của `minimax://model-move` (`TienDoDoiKho` bên Rust). */
export interface MiniMaxModelMoveProgress {
  package: string;
  phanTram: number;
  chu: string;
}
export const MODEL_MOVE_EVENT = 'minimax://model-move';

/** Xoá một gói đã tải (cả `.downloads` dở của nó). Rust trả BUSY khi còn gói đang tải. */
export async function deletePackage(pkg: MiniMaxPackageId): Promise<MiniMaxModelStatus> {
  const { invoke } = await tauri();
  return invoke<MiniMaxModelStatus>('minimax_delete_package', { package: pkg });
}

/** Dời kho model sang `path`: chép từng file của gói đã đủ → kiểm → xoá nguồn → ghi cài đặt. */
export async function moveModelRoot(path: string): Promise<MiniMaxModelStatus> {
  const { invoke } = await tauri();
  return invoke<MiniMaxModelStatus>('minimax_move_model_root', { path });
}

/** Nghe tiến độ dời kho. Trả hàm gỡ. */
export async function onModelMove(
  handler: (p: MiniMaxModelMoveProgress) => void,
): Promise<() => void> {
  const { listen } = await tauri();
  return listen(MODEL_MOVE_EVENT, (e) => handler(e.payload as MiniMaxModelMoveProgress));
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   GENERATE BRANCH — 5 commands + the `minimax://generate` event channel
   Wire contract: matches `src-tauri/src/minimax.rs` (GenerateAsk/GenerateAccepted/MiniMaxStatus)
   and `minimax/protocol.rs::BridgeEvent` (tagged enum `{ type: … }`) LETTER FOR LETTER — Rust
   re-emits the bridge's events UNCHANGED, with no renaming layer in between.
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/** Trả về của `minimax_status` — trạng thái ENGINE (bridge/RAM), khác với status MODEL ở trên. */
export interface MiniMaxEngineStatusWire {
  /** 'ready' = đủ binary bridge + shader; 'missing' = engine chưa đóng gói/cài. */
  engine: 'ready' | 'missing';
  bridgeRunning: boolean;
  generating: boolean;
  physicalRamGb: number;
  /** Suggestion (≥96 GB → fast) — a STARTING VALUE; the user can still change it. */
  recommendedMemoryMode: 'fast' | 'lowMemory';
  /** Current output folder — SettingsPanel shows the real path. */
  outputDir: string;
  /** Revision PIN của nguồn h3 + model (28/08, mũi UPDATE) — xem doc bên `minimax.rs`. */
  pinnedRevision: string;
  /** Đường binary bridge; `null` = chưa đóng gói/cài (cùng nghĩa `engine: 'missing'`). */
  bridgePath: string | null;
}

/** Request generate — draft + preset ĐÃ GIẢI ra số (PRESETS của core/presets.ts là nguồn). */
export interface MiniMaxGenerateRequest {
  mode: 't2v' | 'i2v' | 'reference';
  prompt: string;
  firstFrame: string | null;
  lastFrame: string | null;
  references: Array<{ kind: string; path: string; audioPath?: string }>;
  width: number;
  height: number;
  frames: number;
  steps: number;
  denoiseReuse: number;
  ditLayers: number;
  /**
   * KHUNG VẼ TRONG — `0/0` = KHÔNG ĐẶT (engine chạy đúng khung ra). Xem
   * `core/presets.ts: renderLadder / validateRenderCanvas`.
   *
   * BẮT BUỘC CÓ MẶT, không phải optional: một trường optional ở đây nghĩa là có hai đường đi
   * xuống (gửi và không gửi) mà chỉ một đường được gate soi. Muốn tắt thì gửi `RENDER_CANVAS_OFF`.
   */
  renderWidth: number;
  renderHeight: number;
  /** Chuỗi chữ số hoặc '' = Rust bốc hộ (để history ghi được seed thật). */
  seed: string;
  memoryMode: 'fast' | 'lowMemory';
}

/** Resolve = job ĐÃ NHẬN (cùng hợp đồng downloadPackage) — tiến độ về qua event. */
export interface MiniMaxGenerateAccepted {
  requestId: string;
  outputPath: string;
  seed: string;
}

/** Event của bridge, phát lại nguyên khối qua `minimax://generate` — enum tagged `{ type }`. */
export type MiniMaxGenerateEvent =
  | { type: 'ready'; h3Version: string; device: string }
  | { type: 'status'; requestId: string; loaded: boolean; busy: boolean; cacheEnabled: boolean; device?: string; modelBytes?: number }
  | { type: 'progress'; requestId: string; phase: string; completed: number; total: number }
  | { type: 'preview'; requestId: string; path: string; step: number; steps: number }
  | { type: 'done'; requestId: string; outputPath: string; width: number; height: number; frames: number; fps: number; seed: number }
  | { type: 'cancelled'; requestId: string }
  | { type: 'error'; requestId: string; code: string; message: string };

/** Tên kênh — một hằng, listener lẫn gate hợp đồng cùng đọc (khớp KENH_GENERATE bên Rust). */
export const GENERATE_EVENT = 'minimax://generate';

/** Ask the H3 engine state — called when the workspace opens (the UI reads status from Rust). */
export async function engineStatus(): Promise<MiniMaxEngineStatusWire> {
  const { invoke } = await tauri();
  return invoke<MiniMaxEngineStatusWire>('minimax_status');
}

/** Bắt đầu một lượt generate thật. Reject có kiểu: BUSY / MODEL_NOT_INSTALLED / ENGINE_MISSING. */
export async function generate(request: MiniMaxGenerateRequest): Promise<MiniMaxGenerateAccepted> {
  const { invoke } = await tauri();
  return invoke<MiniMaxGenerateAccepted>('minimax_generate', { request });
}

/** Cancel the running run (cancel tier 2) — the `cancelled` event arrives when the engine REALLY stops. */
export async function cancelGenerate(): Promise<void> {
  const { invoke } = await tauri();
  await invoke('minimax_cancel_generate');
}

/** Release Memory: bridge cache_clear + free, NO app restart. */
export async function releaseMemory(): Promise<void> {
  const { invoke } = await tauri();
  await invoke('minimax_release_memory');
}

/** Mở thư mục xuất trong Finder; kèm `path` thì lộ đúng file (nút Open file/Open folder). */
export async function openOutputFolder(path?: string): Promise<void> {
  const { invoke } = await tauri();
  await invoke('minimax_open_output_folder', { path: path ?? null });
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   HISTORY/LIBRARY/OUTPUT BRANCH — 3 commands
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/** Hộp chọn thư mục xuất + persist bên Rust (validate + thăm dò quyền ghi). `null` = user đóng
    tay trắng — không phải lỗi. Trả đường mới đã persist. */
export async function chooseOutputDir(): Promise<string | null> {
  const { invoke } = await tauri();
  return invoke<string | null>('minimax_choose_output_dir');
}

/** File nào trong danh sách còn trên đĩa — badge «File not found» của History/Library đo bằng
    sự thật, không đoán. Trả mảng boolean CÙNG THỨ TỰ với `paths`. */
export async function probeOutputs(paths: string[]): Promise<boolean[]> {
  const { invoke } = await tauri();
  return invoke<boolean[]>('minimax_probe_outputs', { paths });
}

/** Delete ONE output video (the UI has confirmed by file name). Typed rejects: BAD_PATH / BUSY (the
    output of the run being rendered) / OUTPUT_NOT_FOUND (already gone — clean the metadata). */
export async function deleteOutput(path: string): Promise<void> {
  const { invoke } = await tauri();
  await invoke('minimax_delete_output', { path });
}

/** Đường dẫn đĩa → URL `asset://` mà webview hiện được (preview BMP, video xuất). */
export async function toFileSrc(path: string): Promise<string> {
  const core = await import(/* @vite-ignore */ '@tauri-apps/api/core');
  return core.convertFileSrc(path);
}

/** Nghe event generate. Trả hàm gỡ. */
export async function onGenerateEvent(
  handler: (event: MiniMaxGenerateEvent) => void,
): Promise<() => void> {
  const { listen } = await tauri();
  return listen(GENERATE_EVENT, (e) => handler(e.payload as MiniMaxGenerateEvent));
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   NHÁNH PHÓNG TO — lệnh `minimax_upscale_*` + kênh event `minimax://upscale`

   ĐƯỜNG NÀY KHÔNG ĐI QUA BRIDGE H3 (h3 không có một cờ super-resolution nào). Mặc định là
   FFMPEG đóng kèm (`scale=…:flags=lanczos` + `unsharp` nhẹ) — thuật toán ảnh, KHÔNG dựng thêm
   chi tiết; `engine: 'ai'` rẽ sang Real-ESRGAN (`phongto_ai.rs`). Hợp đồng dây khớp TỪNG CHỮ
   với `src-tauri/src/minimax/phongto.rs`.
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/** Trả về của `minimax_upscale_probe` (`AnhChupNguon`) — số ĐO của ffprobe, không phải phỏng đoán. */
export interface MiniMaxUpscaleProbe {
  width: number;
  height: number;
  /** Micro-giây — cùng đơn vị với dòng `time=` của FFmpeg, nên phần trăm là một phép chia thẳng. */
  durationUs: number;
  /** Codec luồng tiếng đầu tiên; `null` = video câm. */
  audioCodec: string | null;
}

/** Resolve = job ĐÃ NHẬN (`NhanPhongTo`) — tiến độ về qua event, cùng hợp đồng generate. */
export interface MiniMaxUpscaleAccepted {
  taskId: string;
  outputPath: string;
  /** Khổ RA thật (đã kẹp trần, đã làm chẵn) — Rust quyết, UI KHÔNG tự nhân. */
  width: number;
  height: number;
  sourceWidth: number;
  sourceHeight: number;
  durationUs: number;
  hasAudio: boolean;
}

/** Event của nhánh phóng to — enum tagged `{ type }`, khớp `SuKienPhongTo` bên Rust. */
export type MiniMaxUpscaleEvent =
  | { type: 'progress'; taskId: string; outUs: number; totalUs: number; speed: string | null }
  | { type: 'done'; taskId: string; outputPath: string; width: number; height: number; bytes: number }
  | { type: 'cancelled'; taskId: string }
  | { type: 'error'; taskId: string; code: string; message: string };

/** Tên kênh — một hằng, listener lẫn gate hợp đồng cùng đọc (khớp `KENH_PHONG_TO` bên Rust). */
export const UPSCALE_EVENT = 'minimax://upscale';

/** Khám video nguồn (ffprobe qua Rust). Reject có kiểu: BAD_PATH / SOURCE_NOT_FOUND / PROBE_FAILED. */
export async function upscaleProbe(path: string): Promise<MiniMaxUpscaleProbe> {
  const { invoke } = await tauri();
  return invoke<MiniMaxUpscaleProbe>('minimax_upscale_probe', { path });
}

/** Bắt đầu một lượt phóng to. Reject có kiểu: BUSY / BAD_PATH / SOURCE_NOT_FOUND /
    PROBE_FAILED / SCALE_OUT_OF_RANGE / OUTPUT_WRITE_FAILED — nhánh AI thêm AI_MODEL_MISSING /
    AI_ENGINE_MISSING (Rust KHÔNG BAO GIỜ âm thầm rơi về Lanczos). */
export async function upscaleStart(
  sourcePath: string,
  factor: number,
  engine: MiniMaxUpscaleEngine = 'lanczos',
): Promise<MiniMaxUpscaleAccepted> {
  const { invoke } = await tauri();
  return invoke<MiniMaxUpscaleAccepted>('minimax_upscale_start', { request: { sourcePath, factor, engine } });
}

/** Năng lực phóng to AI — khớp `NangLucAi` bên Rust (`minimax/phongto_ai.rs`) từng tên trường. */
export interface MiniMaxUpscaleAiStatus {
  coModel: boolean;
  coEngine: boolean;
  model: string;
  duongModel: string;
  byte: number;
}

/** Hỏi Rust: có model compact + engine Python để bày lựa chọn «AI» chưa (luật KHÔNG NÚT GIẢ). */
export async function upscaleAiStatus(): Promise<MiniMaxUpscaleAiStatus> {
  const { invoke } = await tauri();
  return invoke<MiniMaxUpscaleAiStatus>('minimax_upscale_ai_san_sang');
}

/** Huỷ lượt phóng to đang chạy — event `cancelled` về khi ffmpeg thật sự dừng và file cụt đã dọn. */
export async function upscaleCancel(): Promise<void> {
  const { invoke } = await tauri();
  await invoke('minimax_upscale_cancel');
}

/** Nghe event phóng to. Trả hàm gỡ. */
export async function onUpscaleEvent(
  handler: (event: MiniMaxUpscaleEvent) => void,
): Promise<() => void> {
  const { listen } = await tauri();
  return listen(UPSCALE_EVENT, (e) => handler(e.payload as MiniMaxUpscaleEvent));
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   NHÁNH «TIẾP CẢNH» (HM-AI-01) — 1 lệnh, không event
   Ffmpeg đóng kèm trích KHUNG CUỐI THẬT của một video đã xong (`src-tauri/src/minimax/khungcuoi.rs`;
   argv ghim ở `scripts/minimax/fixtures/khung_cuoi_argv.json`). Việc ~80 ms nên trả thẳng kết quả,
   không có kênh tiến độ và không có lệnh huỷ.
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/** Trích khung cuối của `path` → đường PNG ở sân tạm (`$TMPDIR/sky-h3-khungcuoi/`).
    Reject có kiểu: BAD_PATH / SOURCE_NOT_FOUND / EXTRACT_FAILED / IO_ERROR. */
export async function extractLastFrame(path: string): Promise<string> {
  const { invoke } = await tauri();
  return invoke<string>('minimax_extract_last_frame', { path });
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   NHÁNH «HÀNG CHỜ» (HM-AI-16) — 7 lệnh + 1 kênh
   Sổ bền ở Rust (`src-tauri/src/minimax/hangcho.rs`, `sessions/minimax-queue.json`); thợ Rust giao
   từng mục cho đúng đường của nút Tạo. Mọi lệnh trả CẢ SỔ, kênh `minimax://queue` phát cả sổ mỗi
   lần nó đổi. Khớp serde camelCase của `SoHangCho`/`MucHangCho` từng chữ.
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/** `TrangThaiMuc` bên Rust. `interrupted` = app tắt/sập giữa lượt (quy tắc xác sống) hoặc kết
    cục lạc trong phiên (`OUTCOME_LOST`). */
export type MiniMaxQueueState = 'pending' | 'running' | 'done' | 'failed' | 'cancelled' | 'interrupted';

export interface MiniMaxQueueItem {
  id: string;
  createdAt: number;
  state: MiniMaxQueueState;
  /** Yêu cầu đã giải ra số lúc bấm — khuôn `MiniMaxGenerateRequest` (Rust thêm `previewDenoise`). */
  request: MiniMaxGenerateRequest;
  /** `MiniMaxGenSnapshot` lúc bấm — Rust chở nguyên, chỉ điền `firstFrameName` của cảnh nối. */
  snapshot: unknown;
  chainFrom?: string;
  requestId?: string;
  outputPath?: string;
  seed?: string;
  errorCode?: string;
  errorMessage?: string;
  startedAt?: number;
  finishedAt?: number;
  cancelRequested: boolean;
}

export interface MiniMaxQueue {
  version: number;
  /** Hàng đang chạy hay tạm dừng — mở app thì LUÔN tạm dừng (Rust áp lúc nạp sổ). */
  running: boolean;
  items: MiniMaxQueueItem[];
}

export const QUEUE_EVENT = 'minimax://queue';

export async function queueList(): Promise<MiniMaxQueue> {
  const { invoke } = await tauri();
  return invoke<MiniMaxQueue>('minimax_queue_list');
}

/** Reject có kiểu: QUEUE_FULL / BAD_CHAIN. */
export async function queueAdd(
  request: MiniMaxGenerateRequest,
  snapshot: unknown,
  chainFrom: string | null,
): Promise<MiniMaxQueue> {
  const { invoke } = await tauri();
  return invoke<MiniMaxQueue>('minimax_queue_add', { item: { request, snapshot, chainFrom } });
}

export async function queueRun(run: boolean): Promise<MiniMaxQueue> {
  const { invoke } = await tauri();
  return invoke<MiniMaxQueue>('minimax_queue_run', { run });
}

/** Idempotent (§N4): huỷ mục đã xong/không còn là «đã ở trạng thái em muốn», không reject. */
export async function queueCancel(id: string): Promise<MiniMaxQueue> {
  const { invoke } = await tauri();
  return invoke<MiniMaxQueue>('minimax_queue_cancel', { id });
}

/** Reject có kiểu: BUSY (đang chạy) / QUEUE_HAS_DEPENDENTS (còn cảnh nối đang chờ nó). */
export async function queueRemove(id: string): Promise<MiniMaxQueue> {
  const { invoke } = await tauri();
  return invoke<MiniMaxQueue>('minimax_queue_remove', { id });
}

export async function queueMove(id: string, up: boolean): Promise<MiniMaxQueue> {
  const { invoke } = await tauri();
  return invoke<MiniMaxQueue>('minimax_queue_move', { id, up });
}

export async function queueRetry(id: string): Promise<MiniMaxQueue> {
  const { invoke } = await tauri();
  return invoke<MiniMaxQueue>('minimax_queue_retry', { id });
}

export async function onQueueEvent(handler: (q: MiniMaxQueue) => void): Promise<() => void> {
  const { listen } = await tauri();
  return listen(QUEUE_EVENT, (e) => handler(e.payload as MiniMaxQueue));
}
