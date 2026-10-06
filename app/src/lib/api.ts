/**
 * THE CLIENT FOR THE PYTHON ENGINE.
 *
 * `engine/server/service.py` is the whole backend, and this is the only file in the app allowed to
 * know its URL shape. Every screen goes through the functions below, so when the two apps merge and
 * FastCut's render service and this one end up behind one process, exactly one file changes.
 *
 * The service is deliberately not a remote shell: it takes a JSON WORK DOCUMENT and decides for
 * itself how to execute it. There is no endpoint that runs an arbitrary operation on an arbitrary
 * path, and nothing here should ever add one.
 *
 * ============================================================================================
 * THE FOUR ENDPOINTS DO FOUR DIFFERENT JOBS, AND MIXING THEM UP IS THE EXPENSIVE MISTAKE
 * ============================================================================================
 *   preview()   a proxy render, synchronous, JPEG back.   ← every time a slider is released
 *   analyze()   read the photo, suggest parameters.       ← the AI EDIT button
 *   createJob() the ORIGINAL pixels, in the background.   ← the EXPORT button
 *   tuning()    the self-describing engine knob table.    ← Control Center renders from this
 *
 * `preview` is kept out of the job queue on purpose. Releasing a slider has to answer in under
 * ~100 ms on a 1600px proxy; an export runs on 45 MP files and takes seconds each. Putting both on
 * one queue means either previews stuck behind an export, or an export interrupted by previews.
 *
 * ============================================================================================
 * WHY PREVIEW RETURNS A Blob AND NOT base64
 * ============================================================================================
 * base64 inflates the payload by 33% and forces an encode on the server and a decode in the webview
 * — on the single hottest path in the app. `POST /preview` answers with `image/jpeg` bytes and its
 * metadata in an `X-Retouch-Meta` header, so the UI can hand the Blob straight to
 * `URL.createObjectURL` and let the webview decode it on its own thread.
 *
 * A caller that makes an object URL OWNS IT and must `URL.revokeObjectURL` when it swaps the image.
 * Twenty-five sliders x one preview per release is a leak that runs out of memory inside a session,
 * and the browser will not collect it for you.
 */

/* ================================================================================================
 * WHERE THE SERVICE IS
 *
 * The engine binds `--port 0` — it asks the OS for any free port — and prints one fixed line to
 * stdout when it is listening:
 *
 *     RETOUCH_SERVICE_READY http://127.0.0.1:53412
 *
 * A FIXED PORT WOULD BE SIMPLER AND IS WRONG. Two copies of the app, or FastCut's own service, or
 * anything else on the machine holding 8910, and startup fails with `Address already in use` — which
 * the operator sees as an app that does not open. The Rust shell (`src-tauri/src/lib.rs`) spawns the
 * process, watches stdout for that line, and hands the real URL back through the `service_url`
 * command. This resolver asks for it once and caches it.
 *
 * THE THREE SOURCES, IN ORDER, AND WHY EACH EXISTS:
 *   1. `setBaseUrl()`          — a test, or a developer pointing the UI at a service on another box.
 *   2. the Tauri command       — the real desktop path.
 *   3. `VITE_RETOUCH_SERVICE_URL`, then the documented default — `npm run dev` in a browser, with
 *      the engine started by hand. The default matches the port in the project's own run
 *      instructions, so the common case needs no environment at all.
 * ============================================================================================== */

/** The port `README` / the task notes tell a developer to start the engine on by hand. */
/* SỔ NEO «§»: «§N»/«§N.M» trơ trong file này trỏ vào bản mô tả màn hình cũ (không còn); sổ mục
   dịch neo ra chủ đề ở đầu `src/App.tsx`. */

import type { HopVung, ImageInputPlan } from './sdcpp/imageInput';
import type { LocalMaskStroke } from './types';

const DEV_FALLBACK = 'http://127.0.0.1:8910';

let override: string | null = null;
let resolved: Promise<string> | null = null;

/** Point the client at a specific service. Also clears the cached lookup. */
export function setBaseUrl(url: string | null): void {
  override = url ? url.replace(/\/+$/, '') : null;
  resolved = null;
}

/**
 * True inside the Tauri webview.
 *
 * Checked through the injected internals object rather than by trying the import and catching:
 * `@tauri-apps/api/core` imports cleanly in a plain browser and only fails when a command is
 * actually invoked, so a try/catch around the import would report "yes, Tauri" in a browser tab.
 */
function inTauri(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

/**
 * ENGINE TỰ DẬY LẠI SAU CRASH: Rust spawn lại engine khi nó chết sau READY, và engine mới mang
 * CỔNG KHÁC. Cache `resolved` mà không nghe sự kiện là mọi lời gọi sau đó gõ vào cổng chết. Nghe
 * `service-ready` một lần cho cả đời trang: URL mới → `setBaseUrl` (xoá cache). Lần READY đầu cũng
 * qua đây — vô hại, cùng URL mà `service_url` vừa trả.
 */
let daNgheSuKien = false;
async function nghe_service_ready(): Promise<void> {
  if (daNgheSuKien) return;
  daNgheSuKien = true;
  try {
    const { listen } = await import('@tauri-apps/api/event');
    await listen<string>('service-ready', (e) => {
      if (typeof e.payload === 'string' && e.payload) setBaseUrl(e.payload);
    });
  } catch {
    // Không nghe được (quyền event thiếu) — nút Restart vẫn setBaseUrl bằng tay như trước.
    daNgheSuKien = false;
  }
}

async function discover(): Promise<string> {
  if (override) return override;

  if (inTauri()) {
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      void nghe_service_ready();
      // The Rust side blocks until the engine has printed its ready line, or times out and returns
      // null — so `await` here is genuinely "wait for the engine", not a race we have to poll.
      const url = await invoke<string | null>('service_url');
      if (url) return url.replace(/\/+$/, '');
    } catch {
      // Falling through to the env / default is right: a desktop build whose sidecar failed is
      // still usable against an engine the operator started in a terminal, and `health()` is what
      // reports the real problem in words.
    }
  }

  const fromEnv = import.meta.env?.VITE_RETOUCH_SERVICE_URL;
  return (typeof fromEnv === 'string' && fromEnv ? fromEnv : DEV_FALLBACK).replace(/\/+$/, '');
}

/** The service's base URL, looked up once and cached for the life of the page. */
export function baseUrl(): Promise<string> {
  resolved ??= discover();
  return resolved;
}

/**
 * KHỞI ĐỘNG LẠI engine Python qua host Tauri — nút trên chip đỏ của Header (không phải thoát app).
 *
 * Rust giết con cũ, spawn lại, chờ dòng READY như một `service_url` bình thường. URL mới có thể
 * mang PORT khác — xoá cache tra cứu để mọi lời gọi sau đi đúng cửa; trả `false` (không ném) khi
 * không ở trong Tauri hoặc engine vẫn không dậy — vòng hỏi /health của chip báo trạng thái thật.
 */
export type RestartResult = 'up' | 'down' | 'busy';

/**
 * `force`: Rust từ chối `restart_service` bằng `Err("busy")` khi engine đang có job export — giết
 * giữa lô là ảnh dở trên đĩa. Header (chip đỏ = engine đã CHẾT, cờ bận chỉ là cờ kẹt) truyền
 * `force: true`; Control Center thì không.
 */
export async function restartEngine(opts: { force?: boolean } = {}): Promise<RestartResult> {
  if (!inTauri()) return 'down';
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    const url = await invoke<string | null>('restart_service', { force: opts.force ?? false });
    setBaseUrl(url);
    return url ? 'up' : 'down';
  } catch (error) {
    if (String(error) === 'busy') return 'busy';
    return 'down';
  }
}

/**
 * VÌ SAO ENGINE KHÔNG DẬY — ảnh chụp slot của Rust, KHÔNG chờ.
 *
 * `kind` là khoá máy Header map sang câu + nút: `no_python312` (thiếu framework — mở bộ cài pkg,
 * đừng lặp Restart), `no_engine`, `no_interpreter`, `spawn_error`, `exited_before_ready` (mã thoát
 * trong `code`), `crashed` (chết lần hai sau READY trong 60 s). `detail` là câu tiếng người cho
 * tooltip. Ngoài Tauri trả `null`.
 */
export interface EngineFailReason {
  kind: string;
  detail: string;
  code: number | null;
}
export interface ServiceStatus {
  state: 'pending' | 'ready' | 'failed';
  url: string | null;
  reason: EngineFailReason | null;
}
export async function serviceStatus(): Promise<ServiceStatus | null> {
  if (!inTauri()) return null;
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    return await invoke<ServiceStatus>('service_status');
  } catch {
    return null;
  }
}

/** Mở bộ cài Python 3.12 (pkg trong DMG đang mount, hoặc .dmg trong Downloads/Desktop). */
export async function openPythonInstaller(): Promise<string> {
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<string>('open_python_installer');
}

/** Dấu build của vỏ app (SH-10): `{ version, build: "<git-hash> <giờ build>" }`. Ngoài Tauri: null. */
export interface AppBuildInfo {
  version: string;
  build: string;
}
export async function appBuildInfo(): Promise<AppBuildInfo | null> {
  if (!inTauri()) return null;
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    return await invoke<AppBuildInfo>('app_build_info');
  } catch {
    return null;
  }
}

/** Gom engine.log + engine-stderr.log + sessions/*.json + thông tin máy thành .zip trên Desktop (SH-11). */
export async function bundleLogs(): Promise<string> {
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<string>('bundle_logs');
}

/** Mở thư mục log của engine trong Finder (SH-11). */
export async function openLogsDir(): Promise<string> {
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<string>('open_logs_dir');
}

/**
 * Thư mục nhật ký + tổng cỡ, cho hàng «Nhật ký engine» của Trung tâm cấu hình.
 *
 * Trả `null` NGOÀI vỏ Tauri thay vì ném: bản trình duyệt không có thư mục nào để nói tới.
 * `tongByte` đếm ĐÚNG những file nút «Gửi log» sẽ gói (`vongdoi::danh_sach_goi_log`) — hai con số
 * lệch nhau thì lời hứa của nút Gửi thành lời nói dối.
 */
export interface EngineLogsInfo {
  thuMuc: string;
  soFile: number;
  tongByte: number;
}
export async function engineLogsInfo(): Promise<EngineLogsInfo | null> {
  if (!inTauri()) return null;
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    return await invoke<EngineLogsInfo>('engine_logs_info');
  } catch {
    return null;
  }
}

/* ================================================================================================
 * WHAT THE SERVICE SENDS BACK
 *
 * These mirror `engine/server/service.py` and `engine/retouch/tuning.py`. They are hand-written
 * rather than generated, so when a field moves on the Python side it moves here too — the mismatch
 * is a compile error at the call site, which is the earliest anything can tell you.
 * ============================================================================================== */

export interface Health {
  ok: boolean;
  app: string;
  version: string;
  apiVersion: string;
  /** Why `ok` is false: missing python modules, or a missing model file. Show these verbatim. */
  missing: string[];
  platform: string;
  /**
   * Cờ khả năng engine ĐANG CHẠY tự công bố — `"outName"` (`render_file` đọc tên riêng từng ảnh
   * `photo["outName"]`), `"designLayer"` (route `POST /design/layer` có mặt), `"kenhXuat"`
   * (`settings.kenh[]` — một lần chạy, N lần ghi theo kênh; vắng cờ thì app phải GIẤU hẳn dải
   * chọn khuôn nhiều kênh, vì engine cũ bỏ qua trường lạ và sẽ giao thiếu bốn kênh trong im
   * lặng)…
   *
   * Optional vì engine cũ không có trường này, và VẮNG MẶT nghĩa là «coi như KHÔNG làm được»:
   * mọi hàng rào phía app khoá theo một cờ phải ĐÓNG khi thiếu cờ. Mở rào theo giả định engine
   * mới rồi gặp engine cũ là loại lỗi tên-file-sai-hàng-loạt chỉ phát hiện khi đã giao ảnh.
   */
  features?: string[];
  /** Kho LUT .cube — engine tự khai: bản cài Resources/luts, dev <repo>/vendor/luts.
   *  Vắng mặt/null = engine cũ hoặc không tìm thấy; app dùng đường dự phòng trong lutLibrary. */
  lutRoot?: string | null;
  /** The command that fixes `missing`, when the service knows one. */
  hint: string | null;
  /** Dấu build engine đọc từ env `SKY_BUILD` do Rust truyền (SH-10) — engine cũ không có. */
  build?: string;
  /** Định danh tất định của bộ dò quỹ đạo mặt (R06): 16 hex, `null` khi máy không dò được; engine cũ
   *  không có trường. Cut ghép nó vào con dấu clip của lô bản dọc bám mặt (`cut/core/banDoc.ts`). */
  matQuyDaoDinhDanh?: string | null;
}

/**
 * ONE ENGINE KNOB, DESCRIBING ITSELF.
 *
 * Control Center renders straight from this array. Adding a knob in `retouch/tuning.py` therefore
 * adds a row to the UI with no TypeScript changed at all — which is the entire reason the schema is
 * fetched rather than hard-coded.
 *
 * `unit: 'ipd'` IS THE ONE TO UNDERSTAND. It means the value is a RATIO OF THE INTERPUPILLARY
 * DISTANCE, not a pixel count. That is what makes the same number produce the same result on a
 * 1600px proxy and on the 5464px original — i.e. what makes the exported file match the preview the
 * operator approved. Never render an `ipd` knob as though it were pixels.
 */
export interface TuningKnob {
  key: string;
  label: string;
  group: string;
  /** `'ipd' | 'px' | '°' | '×' | ''` — see above. */
  unit: string;
  help: string;
  /** English label/help — the schema carries BOTH languages (Control Center is bilingual).
   *  Optional: an engine that predates the translation still serves a valid schema. */
  label_en?: string;
  help_en?: string;
  min: number;
  max: number;
  step: number;
  default: number | number[];
  /** `range` is a single number; `list` is a tuple, e.g. a low/high threshold pair. */
  kind: 'range' | 'list';
}

/** Per-group metadata: English name + one plain-language line saying WHICH feature of the app
 *  this group of knobs affects — in both languages. Keyed by the Vietnamese group name (the
 *  same string each knob's `group` carries). */
export interface TuningGroupMeta {
  en: string;
  affects_vi: string;
  affects_en: string;
}

export interface Tuning {
  schema: TuningKnob[];
  values: Record<string, number | number[]>;
  /** Absent on engines that predate the bilingual schema. */
  groups?: Record<string, TuningGroupMeta>;
}

/**
 * What `POST /analyze` reports.
 *
 * THE "AI" HERE IS DELIBERATELY SMALL, AND A CALLER SHOULD KNOW THAT. There is no generative model:
 * the service counts faces, measures the interpupillary distance, runs one difference-of-Gaussians
 * pass to count blemishes, picks a preset for the subject group, and scales its strength by the
 * blemish density it actually measured on THIS photo. So the numbers it returns are a starting
 * point the operator is expected to adjust — not an answer — and the UI should present them that way.
 *
 * `faces: 0` means `suggested` is null and `note` explains why. Do not treat that as an error: a
 * product shot with no face in it is a normal thing to find in a shoot folder.
 */
export interface Analysis {
  path: string;
  name: string;
  width: number;
  height: number;
  /** Megapixels of the ORIGINAL, not of the proxy this was measured on. */
  mp: number;
  bytes: number;
  /** Proxy ÷ original. `ipd` is already divided back out; anything else in pixels is not. */
  scale: number;
  faces: number;
  /** Interpupillary distance in ORIGINAL pixels — the unit every `ipd` tuning knob is a ratio of. */
  ipd?: number;
  roll_deg?: number;
  blemishes?: {
    total: number;
    /** `mole` | `freckle` | `spot` | `acne`, and however many more the detector grows. */
    by_kind: Record<string, number>;
    /** Per megapixel of SKIN, not of the frame — so a tight crop and a wide one compare. */
    per_mp_skin: number;
  };
  /** Null when no face was found. `params` is the document `preview()` and `createJob()` take. */
  suggested?: {
    subject: string;
    params: Record<string, unknown>;
  } | null;
  /** Present instead of `suggested` when the photo has no face in it. */
  note?: string;
  ms?: number;
  [extra: string]: unknown;
}

/** The `X-Retouch-Meta` header that rides along with the preview JPEG. */
export interface PreviewMeta {
  width: number;
  height: number;
  scale: number;
  /** How long the render took, server-side. Worth surfacing — it is the app's felt speed. */
  ms: number;
  faces: number;
  cached: boolean;
  /**
   * `true` = khung vừa trả CHƯA có lớp LaMa (inpaint còn tính ở nền phía engine) — app thấy true
   * sau một khung NÉT thì tự xin lại sau ~`LAMA_POLL_MS` (xem `lib/draftTier.ts`) cho tới khi
   * trường này về `false`/vắng hoặc quá trần ~30 s; khung LaMa về là thay êm trên cùng `<img>`.
   *
   * Optional vì engine cũ không gửi — VẮNG đọc là «không còn gì chờ». So sánh phải là `=== true`:
   * giá trị lạ không được phép mở vòng poll.
   */
  lamaPending?: boolean;
  /**
   * Số-đời LaMa nền của engine ĐỌC TRƯỚC KHI dựng khung này. Có mặt = engine có route `GET /lama-wait`
   * — app đưa đúng số này vào `lamaWait()` để được đánh thức khi trạm nền xong. Vắng (engine cũ) ⇒
   * vòng hỏi-lại 400 ms.
   */
  lamaMoc?: number;
  /**
   * Tỉ lệ kẹp TUYỆT ĐỐI (pixel ≥ 0,98 ở kênh bất kỳ) của chính khung này, lưới thưa. CHỈ ĐỂ CHẨN
   * ĐOÁN — đừng làm cửa cho lớp LUT: ảnh nền trắng/áo trắng cháy sẵn có 12–48 % kẹp mà đường LUT
   * vẫn đúng. Cửa nằm ở `kepMoi`.
   */
  kep?: number;
  /**
   * Tỉ lệ pixel mà BƯỚC MÀU vừa đẩy chạm trần — kẹp ở khung này nhưng CHƯA kẹp ở khung trước bước
   * màu. Cửa của lớp LUT kéo: xem `lib/lutKeo.ts` `KEP_TRAN` và `pipeline._ti_le_kep_moi`. Vắng
   * (engine cũ, khung nháp, hoặc lượt trúng ô đệm mà phiên chưa có số cũ) ⇒ không chặn.
   */
  kepMoi?: number;
  /**
   * CORE-01: lượt HỎI LẠI (`lamaPoll`) trúng ô «đang treo» — engine trả thân RỖNG vì khung đang hiện vẫn đúng
   * từng byte. `blob` của lượt ấy KHÔNG phải ảnh; người gọi phải giữ nguyên `afterUrl`. So `=== true`.
   */
  khongDoi?: boolean;
  /**
   * Khung này là KHUNG TƯƠNG TÁC (tạm) — cạnh dài thật của nó (> 0). Vắng/0 = khung NÉT, kể cả khi
   * app đã xin khung tạm mà engine không có neo/phiên ấm. Khung tạm luôn đi kèm cờ «đang tinh chỉnh»,
   * không làm nền LUT.
   */
  tuongTac?: number;
  /** Lý do engine rơi về khung nét khi đã xin khung tương tác (sau 3.0 §1) — `khong-phien-tam`, `neo-lech-khoa`… */
  tuongTacLyDo?: string;
  [extra: string]: unknown;
}

/** Vùng ảnh hưởng của MỘT thanh bóp mặt, đo trên chính khuôn mặt này. */
export interface SliderZone {
  /** Tâm vùng, toạ độ 0..1 của ảnh ĐÃ render. */
  center: [number, number];
  /** Bán kính ảnh hưởng, cũng theo tỉ lệ bề rộng ảnh. */
  radius: number;
  /** Các điểm điều khiển MLS thật sự nằm trong bán kính. Rỗng = thanh này không làm gì cả. */
  points: number[][];
  count: number;
}

export type ContourKind = 'anatomical_oval' | 'visible_skin' | 'hairline' | 'estimated_full';

export interface ContourSegmentJson {
  edge: string;
  start: number;
  end: number;
  visible: boolean;
  confidence: number;
  side: string;
}

export interface ContourJson {
  kind: ContourKind;
  note?: string;
  closed: boolean;
  points: number[][];
  confidence: number[];
  visible: boolean[];
  segments: ContourSegmentJson[];
  mean_confidence?: number;
  visible_fraction?: number;
}

export interface ContourSetJson {
  anatomical_oval: ContourJson;
  visible_skin: ContourJson;
  hairline: ContourJson[];
  estimated_full: ContourJson;
  ipd_px?: number;
  face_width_px?: number;
  near_side?: string;
  sources?: string[];
  quality?: Record<string, unknown>;
}

export interface LandmarkFace {
  /** Hộp bao khuôn mặt: [[x0,y0],[x1,y1]], toạ độ 0..1. */
  bbox: [number, number][];
  /**
   * Contour theo BỘ PHẬN, đã sắp thứ tự để nối thành đường: jaw_l/r, chin, forehead,
   * cheek_l/r, temple_l/r, nose_bridge. Đây là những vùng `regions` KHÔNG có.
   */
  contours: Record<string, number[][]>;
  /** Điểm điều khiển đang BỊ DỜI (nằm trong bán kính của một slider khác 0). */
  moving: number[][];
  /** Điểm điều khiển GIỮ hình dạng — trong tập nhưng không slider nào chạm. */
  support: number[][];
  /** Vòng neo quanh mặt: không bao giờ dời, đây là thứ chặn nền bị kéo. */
  anchors: number[][];
  /** Viền mặt, 140 điểm, toạ độ 0..1. */
  oval: number[][];
  /** Toàn bộ 478 điểm lưới. */
  mesh: number[][];
  /** Đa giác từng vùng giải phẫu ĐANG CÓ: eye_l, eye_r, lips, nose, brow_l, brow_r. */
  regions: Record<string, number[][]>;
  iris: { c: [number, number]; r: number }[];
  ipd: number;
  yaw: number;
  pitch: number;
  roll: number;
  sliders: Record<string, SliderZone>;
}

export interface LandmarkResult {
  faces: LandmarkFace[];
  /** Khung da/contour production, cùng thứ tự với `faces`; null nếu model phụ trợ lỗi. */
  contours?: (ContourSetJson | null)[];
  /** Ranh giới tách nền, dạng đa giác: hair / body / face. Rỗng nếu model không chạy. */
  seg?: Record<string, number[][][]>;
  w: number;
  h: number;
}

/** Kiểu hộp hình học của Viewer, dùng lại cho lớp vẽ đè. */
export interface FaceGeometry {
  left: number;
  top: number;
  drawW: number;
  drawH: number;
}

/**
 * Hình học khuôn mặt để vẽ đè lên ảnh xem trước.
 *
 * KHÔNG gọi trong lúc kéo thanh trượt: nó đi qua cùng một worker với `/preview`, và engine chỉ
 * có MỘT worker (xem ghi chú đầu `usePreviewScheduler`). Chèn thêm request vào giữa cú kéo là
 * đẩy chính khung hình người dùng đang chờ ra sau.
 */
export async function landmarks(
  path: string,
  params: Record<string, unknown> = {},
  maxSize = 1600,
  signal?: AbortSignal,
): Promise<LandmarkResult> {
  const response = await request('/landmarks', {
    ...postJson({ path, params, maxSize }),
    signal,
  });
  return (await response.json()) as LandmarkResult;
}

/** `POST /faces/match`: mặt `i` theo luật mặt của công thức `from` là mặt nào theo luật của `to`.
 *  `ghep[i]` = chỉ số mới, hoặc null kèm `lyDo[i]`: «mat» (rơi khỏi danh sách mới) · «mo_ho» (ghép không an toàn). */
export interface FaceMatch {
  cu: number;
  moi: number;
  ghep: (number | null)[];
  lyDo: (string | null)[];
}

export function faceMatch(path: string, from: number, to: number): Promise<FaceMatch> {
  return json<FaceMatch>('/faces/match', postJson({ path, from, to }));
}

/** Một mũi tên hướng kéo của «Soi vùng» — toạ độ 0..1 theo khung ĐÃ render (crop/xoay xong). */
export interface RegionXrayArrow {
  x: number;
  y: number;
  dx: number;
  dy: number;
}

/** `POST /reshape/region` — heatmap vùng một thanh bóp mặt nắm, kèm mũi tên hướng kéo. */
export interface RegionXrayResult {
  slider: string;
  value: number;
  face: number;
  faces: number;
  w: number;
  h: number;
  /** PNG RGBA engine ĐÃ tô màu sẵn, base64 — dán thẳng vào data URL là hiện. */
  png: string;
  arrows: RegionXrayArrow[];
  /** 0 = thanh này không nắm điểm nào trên mặt đang soi. */
  count: number;
  coordinate_space: string;
}

/**
 * Heatmap «Soi vùng» cho MỘT thanh bóp mặt. Cùng lệ với `landmarks`: `params` là
 * `toPlainParams(photo.params)` và `maxSize` là `previewNonce` của store — trúng đúng cache
 * phiên của engine thay vì bắt nó dựng lại khung. Chỉ gọi sau khi `/health.features` công bố
 * cờ 'regionXray'; engine cũ không có route này và người gọi phải nuốt lỗi trong im lặng.
 */
export async function reshapeRegion(
  path: string,
  params: Record<string, unknown>,
  slider: string,
  value: number,
  maxSize = 1600,
  signal?: AbortSignal,
): Promise<RegionXrayResult> {
  const response = await request('/reshape/region', {
    ...postJson({ path, params, slider, value, maxSize, face: 0 }),
    signal,
  });
  return (await response.json()) as RegionXrayResult;
}

export interface PreviewResult {
  /** `image/jpeg`. The caller owns any object URL it makes from this. */
  blob: Blob;
  meta: PreviewMeta;
}

export type JobState = 'queued' | 'running' | 'done' | 'failed' | 'cancelled';

/**
 * Ba trạng thái CUỐI — job đã dừng hẳn, engine sẽ không nói gì thêm về nó nữa.
 *
 * MỘT bản cho hai màn hình (hộp thoại Xuất và đường xuất nhanh trong store): hai danh sách chép
 * tay lệch nhau là một cửa sổ kẹt ở "EXPORTING" với nút Huỷ không bấm được.
 */
export function isJobTerminal(state: JobState | null | undefined): boolean {
  return state === 'done' || state === 'failed' || state === 'cancelled';
}

export interface JobOutput {
  source: string;
  output: string;
  width: number;
  height: number;
  bytes: number;
  ms: number;
  /**
   * KÊNH đã ghi ra file này — `Kenh.id` của `lib/khuonXuat.ts`. Có mặt CHỈ KHI lô chạy theo khuôn
   * nhiều kênh: MỘT ảnh sinh NHIỀU entry, và `done`/`total` vẫn đếm ẢNH. Vắng = đường một kênh.
   */
  kenh?: string;
  /**
   * Tên file đã phải ĐẾM « (n)» để né một file CÓ SẴN trong thư mục ra (`_dat_cho_xuat` phía
   * engine). `output` ở trên đã LÀ tên cuối; giá trị là số thứ tự đã đếm tới (2, 3…). Vắng = giữ
   * nguyên tên xin.
   */
  nameDeDup?: number;
}

/**
 * MỘT ẢNH BỊ BỎ QUA trong lô — ảnh lỗi không giết cả job: worker ghi nó vào đây rồi xuất tiếp,
 * job vẫn `done` khi có ít nhất một ảnh ra.
 *
 * `path` optional vì mục collage/canvas không có file nguồn. `error` là câu engine nói, tiếng
 * Việt mộc — hiện nguyên văn, đừng dịch lại.
 */
export interface JobSkipped {
  name: string;
  path?: string;
  error: string;
}

export interface Job {
  id: string;
  state: JobState;
  done: number;
  total: number;
  error: string | null;
  outputs: JobOutput[];
  /**
   * Optional vì engine cũ không gửi trường này — vắng mặt đọc là «không ảnh nào bị bỏ», đúng
   * hành vi cũ (engine cũ gặp ảnh lỗi là fail cả job, không có gì để kê).
   */
  skipped?: JobSkipped[];
  /**
   * TỔNG số file đã ghi (P2-A) — luôn có ở engine mới, kể cả khi `outputs` bị cắt bớt.
   *
   * Đây là con số app in ra cho người dùng («file 432/1500»), và nó KHÔNG suy ra được từ
   * `outputs.length` khi danh sách đã bị cắt. Vắng mặt (engine cũ) ⇒ đọc `outputs.length`.
   */
  outputCount?: number;
  /**
   * `outputs` chỉ còn phần ĐUÔI, không phải cả danh sách.
   *
   * Vì sao engine cắt: `ExportDialog` đối chiếu mỗi giây, và lô 300 ảnh × 5 kênh là 1 500 entry
   * ≈ 300 KB MỖI GIÂY suốt nửa tiếng. Ai cần đủ danh sách thì hỏi `syncJob(id, true)` MỘT lần
   * lúc job đã dừng — khi không còn ai poll.
   */
  outputsTruncated?: boolean;
}

/**
 * Lớp design đã nạp lên engine — thứ `POST /design/layer` trả về và `JobPhoto.design` mang theo.
 *
 * `path` là NGUỒN CHÂN LÝ: `retouch/design.py:wanted()` đọc `photo["design"]["path"]`. `id` đi
 * kèm để service dọn `config/design/` theo job. Gửi cả hai vì hai đầu do hai luồng viết cùng
 * lúc, và một trường thừa thì vô hại còn một trường thiếu là một lô ảnh xuất ra không có design.
 */
export interface DesignLayerRef {
  id: string;
  /** Đường dẫn tuyệt đối trên máy chạy engine. */
  path: string;
  /** Khổ tấm PNG app đã dựng — engine kiểm tỉ lệ khung ±0.5% với ảnh đã xử lý. */
  w: number;
  h: number;
}

/**
 * One photo in an export job. `params` is the same document `preview()` takes.
 *
 * MỘT MỤC JOB CÓ NHIỀU HÌNH, phân biệt bằng trường nào có mặt:
 *   · ẢNH FILE — `path` (bắt buộc về nghĩa) + `params`/`design`;
 *   · COLLAGE  — `collage` mang trọn tài liệu ghép (xem `collageJobPayload` bên `lib/collage.ts`),
 *     KHÔNG có `path` (gửi path rỗng là mời engine `imread('')`) — vì thế `path` optional Ở KIỂU;
 *   · CANVAS   — `canvas`, cùng luật không path.
 * Engine chỉ nhận mục `collage`/`canvas` khi công bố cờ tương ứng ở `/health.features` — người gọi
 * PHẢI gate qua `engineFeatures()` trước, engine cũ gặp mục không path là hỏng cả job.
 */
export interface JobPhoto {
  path?: string;
  params?: Record<string, unknown>;
  /** Tên file mong muốn cho TỪNG ảnh (H4) — engine có cờ 'outName' mới đọc, thiếu cờ thì bỏ qua. */
  outName?: string;
  /** Lớp design PNG RGBA đã nạp lên trước. Vắng mặt = ảnh này xuất sạch. */
  design?: DesignLayerRef;
  /**
   * LỚP DESIGN THEO TỪNG KÊNH — `{ "<kenhId>": DesignLayerRef }`.
   *
   * Một bảng chứ không một `design` duy nhất: watermark là của KÊNH (logo cho web, không logo cho
   * bản in), và mỗi kênh có KHỔ RIÊNG — `design.load_layer` NÉM LỖI khi tỉ lệ khung lệch quá 0,5%.
   * `design` (đơn) GIỮ NGUYÊN cho đường một-kênh; lô nhiều kênh thì engine đọc bảng này và BỎ QUA
   * `design`.
   *
   * MỘT `DesignLayerRef` DÙNG LẠI CHO NHIỀU ẢNH LÀ HỢP LỆ và bắt buộc: cache theo `(khoáDoc, w, h)`
   * kéo 1 500 lớp xuống ~15 (xem `lib/khuonXuat.khoaDoc`). Điều kiện: cả lô phải là MỘT job —
   * `Jobs._sweep_design` xoá file lớp sau MỖI job.
   */
  designTheoKenh?: Record<string, DesignLayerRef>;
  /** Tài liệu collage — hình `{collage:{w,h,background,gutter,radius,border,quality,cells}}`
   *  đã bọc SẴN ở `collageJobPayload`, nên chỗ gửi job spread nguyên payload chứ không bọc lại. */
  collage?: Record<string, unknown>;
  /**
   * Tài liệu Blank Canvas — hình `{canvas:{w,h,background}}` bọc sẵn ở `canvasJobPayload`
   * (lib/canvasJob.ts), cùng lệ spread-nguyên-payload và luật KHÔNG path với `collage`. Người gọi
   * PHẢI gate qua cờ 'canvas' ở `/health.features`.
   */
  canvas?: Record<string, unknown>;
}

export interface JobSettings {
  outputDir?: string;
  suffix?: string;
  /**
   * `'tiff'`/`'tif'`: TIFF 16-bit LZW + ICC sRGB — engine KHÔNG có cờ 'tiff16' ở `/health.features`
   * thì đừng gửi; người gọi phải gate như với `collage`/`canvas`.
   */
  format?: 'jpg' | 'jpeg' | 'png' | 'tif' | 'tiff';
  /** JPEG quality, 1-100. The service defaults to 95. */
  quality?: number;
  /**
   * Chroma subsampling JPEG: `'444' | '420'`. Vắng ⇒ engine tự 4:4:4 khi quality ≥ 90. Engine cũ
   * bỏ qua trường lạ — không cần gate, nhưng app chỉ HIỆN công tắc khi có cờ 'jpegChroma'.
   */
  jpegChroma?: '444' | '420';
  /**
   * MỨC EXIF của file xuất: `'copy'` nguyên văn · `'sach'` bỏ MakerNote + số seri thân máy/ống kính
   * + GPS · `'strip'` chỉ còn Orientation. Vắng ⇒ `'copy'` ⇒ payload không có trường.
   *
   * Khi có `kenh[]` thì đây là mức MẶC ĐỊNH của lô và từng kênh ĐÈ được — khác `format`/`quality`/
   * `jpegChroma` (bị kênh nuốt hẳn): «sạch trừ kênh In» không phải khai lại trên mọi kênh.
   *
   * Engine cũ bỏ qua trường lạ và chép EXIF nguyên văn, nên app phải gate qua cờ `'exifOut'` TRƯỚC
   * KHI HỨA với người dùng rằng lô này sạch.
   */
  exifOut?: 'copy' | 'sach' | 'strip';
  /**
   * PHÓNG TO BẰNG AI: `2` hoặc `4` — Real-ESRGAN chạy SAU khi ảnh đã về khổ `maxLongEdge`, TRƯỚC
   * khi dán lớp design. Vắng (hoặc `1`) ⇒ payload không có trường.
   *
   * PHẢI gate hai lớp, trả lời hai câu khác nhau:
   *   · cờ `'upscale'` ở `/health.features` — «engine BIẾT LÀM» (engine cũ giao ảnh khổ cũ im lặng);
   *   · `GET /upscale` → `tyLe[]` — «trọng số ĐÃ CÓ trên đĩa»; chúng nằm NGOÀI bản cài và xoá được
   *     bất cứ lúc nào, nên câu trả lời này hết hạn nhanh hơn cờ kia.
   * Tỉ lệ chưa có trọng số thì `POST /jobs` trả 400 ngay (engine kiểm-SỚM), không chết giữa lô.
   */
  upscale?: 2 | 4;
  /**
   * LÀM NÉT ĐẦU RA (HM-RT-03) — `'web'` | `'in'`; vắng (hoặc `'tat'`) ⇒ payload trùng TỪNG
   * BYTE bản trước. Engine chỉ chạy khi file thật sự được THU (khổ gốc không có gì để bù) và bỏ
   * qua khi có `upscale`. Có `kenh[]` thì đây là mức MẶC ĐỊNH của lô, kênh khai riêng thì đè
   * (cùng khuôn `exifOut`). Gate qua cờ `'lamNetXuat'` ở `/health.features`.
   */
  lamNetXuat?: 'tat' | 'web' | 'in';
  /**
   * The batch-wide "Include design" switch (ON by default). `false` ⇒ `design.wanted()` returns
   * False before any disk read, and the output is bit-identical to a photo that never had design.
   */
  design?: boolean;
  /**
   * Cạnh dài tối đa của file xuất. Vắng mặt = khổ gốc (Full quality). Mặc định của APP là 2560
   * (file giao không cần nặng), không phải mặc định của engine.
   */
  maxLongEdge?: number;
  /**
   * Nút «Nhanh»: engine chạy pipeline THẲNG ở `maxLongEdge` thay vì chạy khổ gốc rồi thu — 10–21×
   * nhanh hơn, lệch mean ≤ 1/255. Chỉ có nghĩa khi đi kèm `maxLongEdge`; engine bỏ qua nếu thiếu.
   */
  fastResize?: boolean;
  /**
   * KHUÔN XUẤT THEO KÊNH — engine ghi N file cho mỗi ảnh, mỗi kênh một thư mục con dưới
   * `outputDir`.
   *
   * VẮNG MẶT = HÀNH VI MỘT KÊNH TRÙNG BIT (test sha256: `engine/tests/test_kenh_xuat.py`). CÓ MẶT ⇒
   * engine BỎ QUA `maxLongEdge`/`format`/`quality`/`jpegChroma` cấp settings và lấy của từng kênh.
   * Engine chạy pipeline ĐÚNG MỘT LẦN ở `max(maxLongEdge của mọi kênh)` (khổ gốc nếu có kênh
   * `null`), rồi lặp GHI theo kênh — rẻ hơn N job riêng mà không hạ chất lượng.
   *
   * Người gọi PHẢI gate qua cờ `'kenhXuat'`: engine cũ bỏ qua trường lạ và im lặng giao thiếu kênh.
   */
  kenh?: JobKenh[];
  /**
   * SỔ LÔ BỀN (HM-KT-05) — engine ghi sổ lô ra đĩa để app/engine chết giữa lô vẫn CHẠY
   * TIẾP được (`loXuatDoDang`). Chỉ hộp Xuất và ⌘E gửi; gallery/album không (chạy tiếp chúng cần
   * dựng lại index/PDF). Engine cũ bỏ qua trường lạ — gửi không cần gate.
   */
  soLo?: boolean;
  [extra: string]: unknown;
}

/**
 * MỘT KÊNH trên dây. Cố ý là một hình PHẲNG, tên trường theo đúng từ vựng engine
 * (`maxLongEdge`, `format`, `quality`) chứ không theo tên tiếng Việt của `lib/khuonXuat.ts`:
 * đây là hợp đồng với Python, và một lớp dịch tên ở giữa là một chỗ nữa để hai đầu lệch.
 */
export interface JobKenh {
  /** `Kenh.id` — quay lại trong `JobOutput.kenh` và làm khoá của `JobPhoto.designTheoKenh`. */
  id: string;
  /** Một tầng dưới `outputDir`, đã sanitize. `''` = ghi thẳng vào `outputDir`. */
  thuMucCon: string;
  /** Cạnh dài px; `null` = giữ khổ của khung sau crop. */
  maxLongEdge: number | null;
  /** Tỉ lệ khung ép (w/h); `null` = không cắt, engine giữ nguyên tỉ lệ. */
  tiLe: number | null;
  /** `'cat'` cắt giữa (bám mặt nếu có mặt) · `'vien'` lồng vừa + viền `mauVien`. */
  kieuVua: 'cat' | 'vien';
  /** `#rrggbb`; chỉ đọc khi `kieuVua === 'vien'`. `null` = nền trắng. */
  mauVien: string | null;
  format: 'jpg' | 'jpeg' | 'png' | 'tif' | 'tiff';
  quality: number;
  jpegChroma: '444' | '420' | null;
  /**
   * Mức EXIF RIÊNG của kênh. `null`/vắng = THỪA KẾ `settings.exifOut` của lô — trường duy nhất của
   * kênh có nghĩa «thừa kế» thay vì «mặc định của riêng nó», xem `JobSettings.exifOut`.
   */
  exifOut?: 'copy' | 'sach' | 'strip' | null;
  /** Mức làm nét đầu ra RIÊNG của kênh (HM-RT-03). `null`/vắng = THỪA KẾ `settings.lamNetXuat`. */
  lamNetXuat?: 'tat' | 'web' | 'in' | null;
}

/** A frame off `GET /jobs/{id}/events`. */
export type JobEvent =
  | { type: 'start'; jobId: string; t: number; total: number }
  | {
      type: 'progress';
      jobId: string;
      t: number;
      index: number;
      /**
       * `null` CHO MỘT MỤC COLLAGE — engine phát `path=ph.get("path")` và tấm ghép không có
       * file nguồn. Kiểu cũ khai `string` nên mọi màn hình đọc nó đều tưởng mình luôn có tên
       * để hiện; ai viết `baseName(event.path)` sẽ nổ đúng ở lô có collage.
       */
      path: string | null;
      /**
       * `'tick'` là nhịp tiến độ TRONG một ảnh: engine phát ~4 khung/giây kèm `frac`/`stage` trong
       * lúc `render_file` chạy. tick KHÔNG mang `done` — đọc nhầm ở nhánh «phase done» là thanh tiến
       * độ tự cộng ảnh 4 lần mỗi giây; khai đủ `'skipped'` để hai nhánh phân biệt được.
       */
      phase: 'start' | 'tick' | 'skipped' | 'done';
      /** Tiến độ 0..1 của RIÊNG ảnh đang chạy — chỉ khung `tick` mang. */
      frac?: number;
      /** Bước đang chạy trong ảnh (`load`/`faces`/`retouch`/`design`/`write`…) — chỉ `tick`.
       *  Chuỗi MỞ: engine thêm bước mới không cần app đổi kiểu; UI map được thì hiện nhãn
       *  Việt, không map được thì hiện mộc. */
      stage?: string;
      /** Ảnh vừa bị BỎ QUA — chỉ khung `skipped` mang (X3). */
      skipped?: JobSkipped;
      output?: JobOutput;
      /**
       * ĐỦ danh sách file của ảnh vừa xong khi lô chạy theo KÊNH (P2-A) — `output` khi đó là
       * entry ĐẦU, giữ lại nguyên vẹn cho mọi người nghe cũ. Vắng mặt = một file một ảnh.
       */
      outputs?: JobOutput[];
      done?: number;
      total?: number;
    }
  | {
      type: 'done';
      jobId: string;
      t: number;
      state: JobState;
      error: string | null;
      /** Cùng nghĩa với `Job.skipped` — khung SSE mang theo để người nghe không phải GET lại. */
      skipped?: JobSkipped[];
    };

/**
 * NHÃN CHO `stage` CỦA KHUNG `tick` — id engine → CÂU TIẾNG ANH làm khoá i18n (lệ «khoá là chính
 * câu tiếng Anh» của `lib/i18n.ts`; chỗ hiện gọi `t(EXPORT_STAGE_LABELS[stage])`).
 *
 * Ở ĐÂY cạnh `JobEvent` vì nó là một nửa của HỢP ĐỒNG SSE: hộp thoại Xuất lẫn badge ⌘E cùng đọc.
 * Bảng MỞ có chủ đích — stage lạ (engine thêm bước mới) thì UI hiện chuỗi mộc chứ không vỡ: đừng
 * đổi thành enum đóng.
 *
 * ID THẬT LÀ TIẾNG VIỆT MỘC — `pipeline._bao` phát «nạp ảnh»/«phân tích»/… (xem các call site
 * `_bao(` trong `engine/retouch/pipeline.py`). Map đổi nó thành «Đang nạp ảnh…» và cho UI TIẾNG ANH
 * một bản dịch. Nhóm alias tiếng Anh giữ lại phòng engine đổi id — alias thừa vô hại.
 */
export const EXPORT_STAGE_LABELS: Record<string, string> = {
  // ── id thật của pipeline ──
  'nạp ảnh': 'Loading the photo…',
  'phân tích': 'Analyzing the photo…',
  'chỉnh sửa': 'Retouching…',
  'nền': 'Rendering the background…',
  'ghép ô': 'Compositing the tiles…',
  'dán design': 'Compositing the design…',
  'ghi file': 'Writing the file…',
  // ── alias tiếng Anh dự phòng ──
  load: 'Loading the photo…',
  decode: 'Loading the photo…',
  faces: 'Finding faces…',
  detect: 'Finding faces…',
  retouch: 'Retouching…',
  render: 'Retouching…',
  process: 'Retouching…',
  resize: 'Retouching…',
  design: 'Compositing the design…',
  composite: 'Compositing the design…',
  collage: 'Compositing the tiles…',
  write: 'Writing the file…',
  save: 'Writing the file…',
  encode: 'Writing the file…',
};

/**
 * «ô k/N» của collage — id ĐỘNG duy nhất trong các stage tick (pipeline phát mỗi ô một id),
 * nên nó không nằm vừa bảng tĩnh trên: bóc số ra cho `t('Compositing tile {k}/{n}…', …)`.
 * Trả `null` cho mọi stage khác — người gọi rơi về bảng rồi mới về chuỗi mộc.
 */
export function exportTileStage(stage: string): { k: string; n: string } | null {
  const m = /^ô (\d+)\/(\d+)$/.exec(stage);
  return m ? { k: m[1], n: m[2] } : null;
}

/* ================================================================================================
 * THE TRANSPORT
 * ============================================================================================== */

/**
 * An HTTP failure, carrying the status and whatever the service said about it.
 *
 * A thrown `Error("Failed to fetch")` is the same string for "the engine is not running", "the
 * engine crashed on this photo" and "that path does not exist", and a screen cannot tell the
 * operator which. `status === 0` means the request never reached anything, which is the one case
 * worth a different message: it is a service that is down, not a request that was refused.
 */
export class ApiError extends Error {
  readonly status: number;
  /**
   * Địa chỉ engine lúc lỗi mạng (`status === 0`) — cho log và chẩn đoán. KHÔNG ghép vào `message`:
   * `message` là KHOÁ DỊCH mà `ToastViewport` tra qua `t()`; nối « at http://127.0.0.1:…» là trượt
   * khoá ⇒ toast tiếng Anh kèm cổng nội bộ.
   */
  readonly base?: string;

  constructor(status: number, message: string, options?: ErrorOptions & { base?: string }) {
    super(message, options);
    this.name = 'ApiError';
    this.status = status;
    this.base = options?.base;
  }
}

/** Khoá dịch của lỗi «không nối được engine» — một câu, không mang địa chỉ (xem `ApiError.base`). */
const KHONG_NOI_DUOC_ENGINE = 'Cannot reach the retouch engine. Is the service running?';

/**
 * Tín hiệu quá hạn cho MỘT lời gọi — `undefined` khi môi trường không có `AbortSignal.timeout`
 * (WebKit cũ trong WKWebView). Thiếu API thì bỏ qua ÊM: lời gọi chạy không hạn đúng như trước
 * nay; ném lỗi ở đây là đổi «không có đồng hồ» thành «không gọi được gì cả».
 */
function timeoutSignal(ms: number): AbortSignal | undefined {
  if (typeof AbortSignal === 'undefined' || typeof AbortSignal.timeout !== 'function') {
    return undefined;
  }
  return AbortSignal.timeout(ms);
}

/**
 * `timeoutMs` — hạn của RIÊNG lời gọi này, chỉ những endpoint tự khai mới có (poll ngắn 10 s,
 * tạo job 30 s, /render-size 120 s vì nó có thể phải dựng phiên preview 45 MP…). KHÔNG có hạn
 * mặc định cho cả lớp: `/preview` và SSE sống bằng những kết nối dài hợp lệ, một cái đồng hồ
 * chung sẽ chém đúng chúng.
 *
 * Quá hạn hiện ra là `ApiError(0)` — CÙNG lời với «engine tắt», cố ý: `AbortSignal.timeout` ném
 * `TimeoutError` chứ không phải `AbortError`, nên nó không lọt qua cửa abort của người gọi ở
 * dưới, và với màn hình thì «engine không trả lời trong N giây» với «engine không trả lời» là
 * một tình trạng, không đáng hai loại lỗi.
 */
async function request(
  path: string,
  init?: RequestInit & { timeoutMs?: number },
): Promise<Response> {
  const base = await baseUrl();
  const { timeoutMs, ...rest } = init ?? {};
  let signal = rest.signal ?? undefined;
  if (timeoutMs !== undefined) {
    const deadline = timeoutSignal(timeoutMs);
    if (deadline) {
      if (!signal) signal = deadline;
      else if (typeof AbortSignal.any === 'function') signal = AbortSignal.any([signal, deadline]);
      // Có signal của người gọi mà không có `AbortSignal.any` thì GIỮ signal của người gọi:
      // quyền huỷ chủ động (slider đang kéo) quan trọng hơn cái đồng hồ.
    }
  }
  let response: Response;
  try {
    response = await fetch(`${base}${path}`, signal ? { ...rest, signal } : rest);
  } catch (cause) {
    // An abort is the caller's own decision and must stay an AbortError, or a screen that cancels
    // an in-flight preview would report "the engine is down" every time the operator moves a slider.
    if (cause instanceof DOMException && cause.name === 'AbortError') throw cause;
    throw new ApiError(0, KHONG_NOI_DUOC_ENGINE, { cause, base });
  }
  if (!response.ok) {
    // The service answers every error as `{"error": "..."}`, in the operator's own language. Prefer
    // that text over a status code, and fall back only when the body is not the shape we expect.
    let detail = `${response.status} ${response.statusText}`;
    try {
      const body = (await response.json()) as { error?: string };
      if (body?.error) detail = body.error;
    } catch {
      /* not JSON — the status line is the best we have */
    }
    throw new ApiError(response.status, detail);
  }
  return response;
}

async function json<T>(path: string, init?: RequestInit & { timeoutMs?: number }): Promise<T> {
  return (await request(path, init)).json() as Promise<T>;
}

function postJson(body: unknown): RequestInit {
  return {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  };
}

/* ================================================================================================
 * THE ENDPOINTS
 * ============================================================================================== */

/**
 * Is the engine up, and if not, what is it missing?
 *
 * Call this before anything else and show `missing` verbatim. `ok: false` with
 * `missing: ["mediapipe"]` is a fixable problem with a named cause; "could not connect" is a
 * dead end for the person reading it.
 */
export function health(): Promise<Health> {
  // 5 s là quá đủ cho một câu JSON tĩnh trên localhost — treo lâu hơn nghĩa là engine đơ, và
  // mọi hàng rào đọc health (gate outName/collage/canvas, đếm trượt poll) cần câu trả lời đó
  // SỚM thay vì chờ vô hạn.
  return json<Health>('/health', { timeoutMs: 5_000 });
}

/**
 * Bảng cờ khả năng của engine ĐANG CHẠY, hỏi thẳng `/health` tại lúc gọi.
 *
 * Không đọc một bản health cache sẵn (store chụp nó lúc khởi động app): engine là một thư mục
 * Python cạnh binary và có thể vừa được thay bản dưới chân app. Trả `[]` cho MỌI thất bại —
 * engine cũ không có trường, engine không trả lời — vì vắng cờ phải đọc là «coi như không làm
 * được» (xem `Health.features`); người gọi giữ hàng rào cũ, và lỗi kết nối thật sẽ tự hiện ra
 * ở lời gọi có việc thật ngay sau đó.
 */
export async function engineFeatures(): Promise<string[]> {
  try {
    return (await health()).features ?? [];
  } catch {
    return [];
  }
}

/** The engine knob table plus its current values. Control Center renders directly from this. */
export function getTuning(): Promise<Tuning> {
  return json<Tuning>('/tuning');
}

/**
 * ONE ENGINE in the registry — an AI model or a plain algorithm.
 *
 * `present` is MEASURED by the service on every call, not declared: `true`/`false` for anything
 * with a `model_file`, `null` for pure algorithms. Delete a model mid-session and the next call
 * says so, rather than showing a green tick left over from startup.
 */
export interface RegistryEngine {
  name: string;
  module: string;
  /** `'active' | 'partial' | 'suspended' | 'pending' | 'planned'`. */
  status: string;
  license: string;
  model_file: string | null;
  note_vi: string;
  note_en: string;
  present: boolean | null;
  bytes?: number;
}

/**
 * ONE KNOB'S PLACE in the registry — deliberately NOT its range or value.
 *
 * Range, step, default, label and help all come from `/tuning`; the Hub joins the two tables by
 * `key`. A number that lives in two endpoints is two numbers that will disagree the day somebody
 * edits one of them.
 *
 * `source` says where the knob currently LIVES, and that is the whole wiring story for future
 * engines: `'tuning'` = a real field the Hub can read and write · `'constant:<file>:<line>'` =
 * still a module constant · `'pending:<group>'` = described but not yet a field · `'per-image'` =
 * belongs to the photo, not the engine.
 */
/**
 * ONE WARNING RULE on a knob — a NUDGE, never a clamp.
 *
 * The engine already clamps every value into [lo, hi] on save. These rules catch a different
 * failure: a number that is perfectly legal, that the engine accepts without complaint, and that
 * still makes the result worse or the machine much slower. The precedent this exists for:
 * `mls_grid = 512` is a legal value that made the engine 7× slower, silently, for days.
 *
 * `when` is a KEYWORD rather than an expression string on purpose — an expression would force
 * this side to grow a parser, and that parser would quietly misread some rule the day somebody
 * writes the thirtieth one.
 */
export interface RegistryWarn {
  /** `'gt' | 'ge' | 'lt' | 'le' | 'eq'` compare against `value`; `'inverted'` = a [lo, hi] pair
   *  whose lower bound sits above its upper bound. */
  when: string;
  value?: number | null;
  /** `'warn'` — slower or off · `'danger'` — the result is broken. */
  level: string;
  msg_vi: string;
  msg_en: string;
}

export interface RegistryParam {
  key: string;
  source: string;
  higher_vi: string;
  higher_en: string;
  lower_vi: string;
  lower_en: string;
  warnings?: RegistryWarn[];
  /**
   * Does the engine actually READ this knob?
   *
   * `false` = the field exists, the row renders, the slider drags and the value saves — and no
   * image module ever looks at it (shadowed by a module constant, or an `auto.py` transition band
   * that was never wired).
   *
   * The UI MUST say so. Silence here is the worst failure mode this app has: the operator drags,
   * sees nothing change, and concludes their eyes are wrong rather than the knob.
   */
  wired?: boolean;
}

/** ONE GROUP in the Hub — a machine of the app, with what it does and what runs it. */
export interface RegistryGroup {
  id: string;
  title_vi: string;
  title_en: string;
  desc_vi: string;
  desc_en: string;
  status: string;
  engines: RegistryEngine[];
  params: RegistryParam[];
  /** Knob groups of `tuning.py` kept as sub-sections (Beauty folds 8 of them). */
  subgroups: string[];
}

export interface Registry {
  groups: RegistryGroup[];
  n_groups: number;
  n_params: number;
}

/**
 * The engine registry — what machines this app has, what runs them, what is not built yet.
 *
 * Separate from `/tuning` on purpose. `/tuning` answers "what can I set and within what range";
 * this answers "what is this knob FOR, and which engine does it belong to" — plus the groups that
 * have no knobs at all yet, which by definition cannot appear in a knob table.
 */
export function getRegistry(): Promise<Registry> {
  return json<Registry>('/registry');
}

/**
 * Save engine knobs. The service CLAMPS every value into its declared range and returns what it
 * actually stored — so the caller should render the response rather than its own optimistic state,
 * or a knob the operator pushed past its limit will silently disagree with the engine.
 */
export function putTuning(values: Record<string, number | number[]>): Promise<{
  saved: boolean;
  values: Record<string, number | number[]>;
}> {
  return json('/tuning', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ values }),
  });
}

/**
 * `DELETE /tuning` — xoá file cấu hình, engine trả lại bộ mặc định của chính nó và gửi về đúng bảng
 * giá trị nó vừa nạp, y như `putTuning` (người gọi vẽ theo `values` trả về, không theo state lạc
 * quan). Đi qua `request()` nên lỗi là `ApiError(status, <câu của engine>)`, không `404 Not Found`.
 */
export function resetTuning(): Promise<{
  reset: boolean;
  values: Record<string, number | number[]>;
}> {
  return json('/tuning', { method: 'DELETE' });
}

/* ================================================================================================
 * LỊCH SỬ CẤU HÌNH CHỈ-GHI-THÊM (HM-KT-19) — preset từng tab + `tuning.json`
 * ==============================================================================================
 * Engine nối một dòng vào sổ JSONL mỗi lần lưu CÓ khoá đổi (`engine/server/lich_su_cau_hinh.py`).
 * «Quay lại bản k» = engine LƯU MỘT BẢN MỚI mang nội dung bản k; bản đang dùng vẫn nằm trong sổ.
 * Danh sách về đây KHÔNG kèm nội dung (sổ tuning 200 dòng ≈ 1,3 MB) — chỉ bản nào, lúc nào, đổi gì.
 */

/** Nguồn của một bản — giao diện dịch ra câu (`LichSuCauHinh.tsx`). */
export type NguonBanLichSu = 'goc' | 'luu' | 'quay-lai' | 'xoa' | 'dat-lai';

export interface BanLichSu {
  /** Số bản — chỉ tăng, không đánh lại kể cả khi sổ cắt đầu vì chạm trần. */
  ban: number;
  /** Giờ máy lúc ghi, `YYYY-MM-DDTHH:MM:SS`. */
  luc: string | null;
  nguon: NguonBanLichSu;
  /** Bản nguồn khi `nguon === 'quay-lai'`. */
  tuBan: number | null;
  /** Khoá đã đổi so với bản trước (preset: `"nhóm.trường"`; tuning: tên núm). */
  khoaDoi: string[];
  /** Tên preset lúc ghi (tuning: `null`). */
  ten: string | null;
  /** Bản có nội dung — dòng `xoa` thì không. */
  quayLaiDuoc: boolean;
  /** Nội dung trùng thứ đang có trên đĩa ⇒ «Quay lại» không làm gì, nút tắt. */
  hienTai: boolean;
}

export interface LichSuResponse {
  /** MỚI → CŨ. */
  ban: BanLichSu[];
  /** Trần số bản mỗi sổ (engine cắt bản cũ nhất khi vượt). */
  tran: number;
}

export function tuningHistory(): Promise<LichSuResponse> {
  return json('/tuning/history');
}

/** Quay bảng núm về bản `ban` — trả đúng khuôn `putTuning` (vẽ theo `values` trả về). */
export function revertTuning(ban: number): Promise<{
  saved: boolean;
  values: Record<string, number | number[]>;
}> {
  return json('/tuning/revert', postJson({ ban }));
}

/* ================================================================================================
 * CÁC ENDPOINT DƯỚI ĐÂY ĐI QUA `request()` — người gọi không tự dựng URL + `fetch`
 * ==============================================================================================
 * `request()` cho hạn giờ theo lời gọi, `AbortSignal.any`, giữ `AbortError` của người gọi, và biến
 * thân `{"error": "..."}` của engine thành `ApiError(status, <câu của engine>)`.
 *
 * Các hàm dưới đây NÉM như mọi hàm khác của file. Người gọi nào muốn nuốt lỗi thành `null` («engine
 * cũ không có route ⇒ giấu hàng») thì nuốt Ở CHỖ NÓ — nuốt là quyết định của màn hình, không phải
 * của lớp truyền tải.
 * ============================================================================================== */

/** Câu trả lời của `GET /heal/cost` — gương của `healing.cost_estimate()` bên engine. */
export interface HealCost {
  /** Số nét AI đang bật trong nét đã lưu — engine đếm, không phải giao diện. */
  ai_strokes: number;
  /** Tổng dự báo cho lượt render tới, mili giây (đã cộng phí nạp nếu chưa nạp). */
  ai_ms: number;
  model_loaded: boolean;
  model_available: boolean;
  /** Lượt LaMa gần nhất thật sự mất bao lâu, mili giây. 0 = chưa chạy lần nào. */
  last_ai_ms: number;
  /** Chi phí MỘT nét AI nữa nếu bấm ngay bây giờ — thứ cái nút cần hiện. */
  next_ai_ms: number;
}

/** Dự báo chi phí lượt vá AI kế tiếp — con số trang trí trên nút. Xem `lib/healCost.ts`. */
export function healCost(signal?: AbortSignal): Promise<HealCost> {
  return json<HealCost>('/heal/cost', signal ? { signal } : undefined);
}

/** Sổ RAM của engine. Engine cũ không có route này — người gọi tự quyết giấu hàng hay không. */
export function engineCache(): Promise<Record<string, unknown>> {
  return json<Record<string, unknown>>('/cache');
}

/**
 * CẤP ĐỘ NHẬT KÝ ENGINE — `GET/PUT /logs/level`.
 *
 * `level` là cấp độ ĐANG HIỆU LỰC, không phải cấp độ đã lưu: biến môi trường `RETOUCH_LOG_LEVEL`
 * thắng file (xem `nhatky.muc_hien_tai`), và khi nó bật thì `fromEnv` = true — giao diện phải KHOÁ
 * ô chọn và nói ra lý do, không bày một ô bấm vào không đổi được gì.
 */
export interface LogLevelInfo {
  level: string;
  levels: string[];
  default: string;
  fromEnv: boolean;
  envName: string;
}

/** Engine cũ không có route này ⇒ ném `ApiError(404)`; người gọi giấu hàng, không dựng nút giả. */
export function logLevel(): Promise<LogLevelInfo> {
  return json<LogLevelInfo>('/logs/level');
}

/** Lưu cấp độ và ÁP NGAY. Trả về đúng hình dạng của `GET` — vẽ theo câu trả lời, không theo state. */
export function setLogLevel(level: string): Promise<LogLevelInfo & { saved: string }> {
  return json('/logs/level', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ level }),
  });
}

/** Trả lời của `GET /upscale` — hình dạng phải trùng `retouch.upscale.trang_thai()`. */
export interface UpscaleStatus {
  sanSang: boolean;
  kho: string;
  /** Tỉ lệ ĐANG CÓ trọng số. Hộp thoại Xuất vẽ đúng bấy nhiêu nút — không nút giả. */
  tyLe: (2 | 4)[];
  tyLeHopLe: number[];
  thieu: string[];
  /** Execution provider đang dùng; rỗng khi chưa nạp lần nào trong phiên engine này. */
  ep: string;
  epUuTien: string;
  tranPixelRa: number;
  /** ms cho mỗi megapixel ẢNH VÀO, theo tỉ lệ. Khoá là chuỗi vì JSON không có khoá số. */
  msMoiMpx: Record<string, number>;
  napMs: number;
}

/**
 * Trạng thái bộ phóng to AI. ĐI HỎI MỖI LẦN MỞ hộp thoại Xuất chứ không nhớ: trọng số nằm ở kho
 * chung ngoài bản cài, và Trung tâm cấu hình xoá/dời được chúng ngay trong cùng một phiên.
 *
 * Engine cũ không có route này ⇒ 404 ⇒ người gọi tự quyết giấu hàng «Phóng to», cùng lệ
 * `engineCache`.
 */
export function upscaleStatus(): Promise<UpscaleStatus> {
  return json<UpscaleStatus>('/upscale', { timeoutMs: 5_000 });
}

/** Trả lời của `GET /detect` — hình dạng phải trùng `retouch.detect.trang_thai()`. */
export interface DetectStatus {
  /** Trọng số CÓ trên đĩa hay chưa. `false` ⇒ nút «Dò vật thể» khoá kèm đường về Config Hub. */
  sanSang: boolean;
  kho: string;
  file: string;
  thieu: string[];
  /** Execution provider đang dùng; rỗng khi chưa nạp lần nào trong phiên engine này. */
  ep: string;
  epUuTien: string;
  daNap: boolean;
  /** Dự báo ms cho một lượt, ĐÃ cộng phí nạp khi session chưa dựng. */
  msDuBao: number;
  nguong: number;
  toiDa: number;
  soLop: number;
}

/** Một hộp vật thể — hình dạng phải trùng phần tử `hop[]` của `retouch.detect.do()`. */
export interface DetectBox {
  /** Chỉ số lớp COCO 0..79. Dùng làm khoá ổn định; nhãn thì đọc `lop`/`lopVi`. */
  lopId: number;
  lop: string;
  lopVi: string;
  diem: number;
  /** `[x, y, w, h]` PIXEL ảnh gốc — để đọc log và đối chiếu. */
  hop: [number, number, number, number];
  /** `[x, y, w, h]` TỈ LỆ 0..1 — thứ app dựng mặt nạ, vì nét cọ cũng chuẩn hoá 0..1. */
  hopTyLe: [number, number, number, number];
  /** Phần khung mà hộp choán, 0..1. Danh sách đã sắp theo trường này, giảm dần. */
  dienTich: number;
  /** Lớp hay gặp trong ảnh cưới — UI có thể làm nổi, không phải một bộ lọc. */
  hayDung: boolean;
  /** Chỉ hộp của `/ground` mới có: cụm chữ đã gõ. Hộp YOLOX không mang trường này. */
  moTa?: string;
}

export interface DetectResult {
  hop: DetectBox[];
  khung: { w: number; h: number };
  nguong: number;
  ms: number;
  ep: string;
}

/**
 * Trạng thái bộ dò vật thể. ĐI HỎI MỖI LẦN mở lối «Xoá vật thể» chứ không nhớ — cùng lý do
 * `upscaleStatus`: trọng số nằm ở kho chung ngoài bản cài, Trung tâm cấu hình xoá/dời được
 * ngay trong cùng một phiên.
 */
export function detectStatus(): Promise<DetectStatus> {
  return json<DetectStatus>('/detect', { timeoutMs: 5_000 });
}

/**
 * Dò vật thể trên một ảnh — `POST /detect`. Trả HỘP, không trả pixel.
 *
 * Trần 60s chứ không 5s dù đo được 45–110 ms: con số ấy là trên máy đã nạp session và không
 * đang render. Lượt ĐẦU của phiên engine còn cộng phí nạp, và một lô xuất đang chạy có thể đẩy
 * nó lên vài giây — một trần chật là một nút thỉnh thoảng lỗi đỏ mà không ai tái hiện được.
 *
 * Thiếu trọng số ⇒ engine trả **409** (không phải 500): đó là một trạng thái hợp lệ của máy
 * chưa tải model, và người gọi phân biệt được để chỉ đường sang Trung tâm cấu hình. Engine cũ
 * hơn bản này trả **404** — người gọi phải phân biệt tiếp «engine cũ» với «lỗi thật», cùng lệ
 * `autoCrop`.
 */
export function detectObjects(
  path: string,
  opts: { nguong?: number; toiDa?: number } = {},
): Promise<DetectResult> {
  return json<DetectResult>('/detect', {
    ...postJson({ path, ...opts }),
    timeoutMs: 60_000,
  });
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   DÒ THEO MÔ TẢ — Grounding DINO tiny
   ══════════════════════════════════════════════════════════════════════════════════════════
   Nửa còn thiếu của `detect*` ngay trên: gõ chữ («glasses . microphone») ⇒ HỘP, cùng hình dạng
   `DetectBox` (thêm `moTa`) để app đổ vào CÙNG danh sách và cùng đường SAM-nhận-hộp. Có huỷ THẬT
   (`DELETE /ground` cắt giữa lượt ORT) vì một lượt ~1,2 s + nạp lần đầu — đủ dài để bấm kịp.
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/** Trả lời của `GET /ground` — hình dạng phải trùng `retouch.ground.trang_thai()`. */
export interface GroundStatus {
  /** Đủ CẢ HAI file (ONNX + vocab.txt) trên đĩa hay chưa. */
  sanSang: boolean;
  kho: string;
  file: string[];
  thieu: string[];
  ep: string;
  epUuTien: string;
  daNap: boolean;
  /** Dự báo ms cho MỘT cụm, ĐÃ cộng phí nạp khi phiên chưa dựng — UI vẽ thanh tiến trình theo nó. */
  msDuBao: number;
  /** Mỗi cụm thêm vào câu là thêm một lượt model riêng — cộng chừng này cho mỗi cụm kế. */
  msMoiCum: number;
  /** Trần số cụm một lượt gọi; engine bỏ cụm thừa. */
  toiDaCum: number;
  nguong: number;
  toiDa: number;
  /** Ba cụm ví dụ engine gợi ý cho ô nhập. */
  viDu: string[];
}

/** Một hộp theo mô tả — `DetectBox` cộng cụm chữ đã gõ; `lopId` ≥ 1000, ngoài 0..79 của COCO. */
export interface GroundBox extends DetectBox {
  moTa: string;
}

export interface GroundResult {
  hop: GroundBox[];
  khung: { w: number; h: number };
  moTa: string;
  /** Từng cụm đã tách: chữ gốc người dùng gõ và chữ Anh thật sự gửi cho model. */
  cum: Array<{ goc: string; en: string }>;
  nguong: number;
  ms: number;
  ep: string;
}

/** Trạng thái bộ dò theo mô tả — ĐI HỎI MỖI LẦN mở lối «Xoá vật thể», cùng lý do `detectStatus`. */
export function groundStatus(): Promise<GroundStatus> {
  return json<GroundStatus>('/ground', { timeoutMs: 5_000 });
}

/**
 * Dò theo mô tả — `POST /ground`. Trả HỘP, không trả pixel.
 *
 * Trần 90s: một lượt ~1,2 s trên máy nhàn rỗi + 0,45 s nạp, nhưng một lô xuất đang chạy đẩy nó lên
 * nhiều lần. Thiếu trọng số ⇒ **409**; engine cũ ⇒ **404** (cùng lệ `segmentAt`); huỷ ⇒ **499**.
 */
export function groundObjects(
  path: string,
  moTa: string,
  opts: { nguong?: number; toiDa?: number } = {},
): Promise<GroundResult> {
  return json<GroundResult>('/ground', {
    ...postJson({ path, moTa, ...opts }),
    timeoutMs: 90_000,
  });
}

/** Huỷ lượt dò theo mô tả đang chạy. `false` khi không còn gì để cắt — không phải lỗi. */
export function cancelGround(): Promise<{ cancelled: boolean }> {
  return json<{ cancelled: boolean }>('/ground', { method: 'DELETE', timeoutMs: 5_000 });
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   CHỌN VÙNG THEO GỢI Ý — SAM 2.1
   ══════════════════════════════════════════════════════════════════════════════════════════
   Bước kế của `detect*` ngay trên và CÙNG hình dạng hợp đồng: engine trả HÌNH HỌC chuẩn hoá
   0..1, app dựng nét cọ từ đó. Khác đúng một điều — ở đây hình học là MẶT NẠ ôm sát vật (những
   dải ngang) chứ không phải một hộp chữ nhật.
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/** Trả lời của `GET /segment` — hình dạng phải trùng `retouch.segment_anything.trang_thai()`. */
export interface SegmentStatus {
  /** Đủ CẢ BỐN file trọng số trên đĩa hay chưa. */
  sanSang: boolean;
  kho: string;
  file: string[];
  thieu: string[];
  ep: string;
  epUuTien: string;
  daNap: boolean;
  /** Dự báo ms cho cú bấm ĐẦU trên một ảnh (đã cộng encoder + phí nạp nếu chưa dựng phiên). */
  msDuBao: number;
  /** Dự báo ms cho cú bấm THỨ HAI trở đi — chỉ còn decoder. Hai con số lệch nhau ~40 lần. */
  msDuBaoCoNho: number;
  soONho: number;
  byteNho: number;
  lanToiDa: number;
  no: number;
}

/** Một phương án mặt nạ. Một cú bấm cho ba câu trả lời lồng nhau (cả người · cái đầu · cái mặt). */
export interface SegmentOption {
  i: number;
  /** Điểm tin cậy của chính SAM cho phương án ấy. */
  diem: number;
  /** Phần khung mà phương án ấy choán, 0..1. */
  dienTich: number;
}

export interface SegmentResult {
  /** `[y tâm, x trái, x phải]` chuẩn hoá 0..1 — app đổi thành nét cọ bằng `netTuDai`. */
  dai: Array<[number, number, number]>;
  /** Chiều cao MỘT làn, chuẩn hoá theo CẠNH DÀI — cùng đơn vị `LocalMaskStroke.radius`. */
  cao: number;
  hopTyLe: [number, number, number, number];
  dienTich: number;
  diem: number;
  /** Phương án engine đã dùng. App gửi lại số này (±1) để «Rộng hơn» / «Hẹp hơn». */
  chon: number;
  phuongAn: SegmentOption[];
  khung: { w: number; h: number };
  soDiem: number;
  no: number;
  /** `true` = nhúng lấy từ bộ nhớ đệm, encoder không chạy lại. */
  tuNho: boolean;
  msEncoder: number;
  msDecoder: number;
  ep: string;
}

/** Một chấm gợi ý gửi đi: `[x, y, nhãn]` chuẩn hoá 0..1; nhãn `1` = «cái này», `0` = «không phải». */
export type SegmentPoint = [number, number, 0 | 1];

/**
 * Trạng thái bộ chọn vùng. ĐI HỎI MỖI LẦN mở lối «Xoá vật thể» — cùng lý do `detectStatus`:
 * trọng số nằm ở kho chung ngoài bản cài, Trung tâm cấu hình xoá/dời được ngay trong cùng phiên.
 */
export function segmentStatus(): Promise<SegmentStatus> {
  return json<SegmentStatus>('/segment', { timeoutMs: 5_000 });
}

/**
 * Chọn vùng theo gợi ý — `POST /segment`. Trả MẶT NẠ, không trả pixel ảnh.
 *
 * Trần 60s cùng con số với `detectObjects` và cùng lý do: cú bấm đầu trên một ảnh tốn ~0,7 s
 * trên máy nhàn rỗi, nhưng một lô xuất đang chạy đẩy nó lên vài giây — một trần chật là một nút
 * thỉnh thoảng lỗi đỏ mà không ai tái hiện được.
 *
 * Thiếu trọng số ⇒ **409** (không phải 500): trạng thái hợp lệ của máy chưa tải model, người gọi
 * phân biệt được để chỉ đường sang Trung tâm cấu hình. Không có huỷ. Engine cũ hơn bản này trả
 * **404** — cùng lệ `detectObjects`.
 */
export function segmentAt(
  path: string,
  diem: readonly SegmentPoint[],
  opts: { hop?: [number, number, number, number]; phuongAn?: number; no?: number } = {},
): Promise<SegmentResult> {
  return json<SegmentResult>('/segment', {
    ...postJson({ path, diem, ...opts }),
    timeoutMs: 60_000,
  });
}

/**
 * Thả cache RAM của engine, trả về SỐ BYTE THẬT đã giải phóng (engine đo lại sau khi xoá).
 *
 * `bytes` = ô đệm phiên ĐẾM được (nghĩa cũ, giữ nguyên). HM-AI-13: engine có cờ `nhaModel` thì
 * cú dọn nhả luôn model AI đang rảnh — `modelBytes` là footprint tiến trình ĐO quanh từng lần nhả
 * (`null` = máy không đo được, KHÔNG phải 0), `modelsReleased` là tên module đã nhả. Engine cũ
 * không có hai trường ấy.
 */
export function dropEngineCache(): Promise<{ bytes?: number; modelBytes?: number | null; modelsReleased?: string[] }> {
  return json<{ bytes?: number; modelBytes?: number | null; modelsReleased?: string[] }>('/cache/drop', { method: 'POST' });
}

/**
 * Xin engine ĐỪNG nhả model `ten` trong `giay` giây tới — `POST /models/giu` (HM-AI-13). Tab Phông
 * nền gia hạn cho `subject` (BiRefNet) mỗi phút khi đang mở; hạn tự hết khi thôi gia hạn. Gate
 * bằng cờ `nhaModel` của `/health.features` — engine cũ trả 404.
 */
export function giuModel(ten: string, giay: number): Promise<{ ten: string; giuGiay: number }> {
  return json<{ ten: string; giuGiay: number }>('/models/giu', { ...postJson({ ten, giay }), timeoutMs: 5_000 });
}

/**
 * Ghép các trang JPEG đã ghi thành một PDF album.
 *
 * Hạn 10 phút: ghép 30 trang 19,5 MP đo được 214 ms cho 10 trang, nhưng đó là trên SSD nhàn rỗi
 * và trên máy đang render nền thì nó dài ra. Hạn ở đây chỉ để thoát ca engine chết hẳn.
 * Người gọi (`lib/albumExport.ts`) vẫn giữ phần gác cờ `albumPdf` của `/health` trước khi gọi.
 */
export function albumPdf<TReq, TRes>(req: TReq): Promise<TRes> {
  return json<TRes>('/album/pdf', { ...postJson(req), timeoutMs: 600_000 });
}

/* ================================================================================================
 * PRESET CỦA TỪNG TAB — file trên đĩa, không phải file tải về máy
 * ==============================================================================================
 * Preset sống ở `engine/config/presets/<tab>/<tên>.json`, do engine ghi: tắt app mở lại vẫn còn,
 * chép nguyên thư mục `presets` sang máy khác là mang được cả bộ. (`<a download>` đẩy file vào
 * Downloads và app không bao giờ thấy nó nữa.)
 *
 * `values` là bảng PHẲNG `"nhóm.trường" → giá trị`, cắt bằng `pickSectionValues()` bên
 * `lib/types.ts`. Engine chỉ ghi và đọc lại nguyên xi — nó không diễn giải khoá nào cả.
 */

export interface TabPreset {
  /** `<tab>/<tên file>` — engine phát ra, giao diện gửi trả lại y nguyên khi xoá. */
  id: string;
  /** Tên người dùng gõ. Có dấu tiếng Việt; tên FILE thì không (engine bỏ dấu). */
  name: string;
  section: string;
  created: string;
  values: Record<string, unknown>;
}

/** Mọi preset của mọi tab. Gọi một lần lúc khởi động; danh sách này vài chục mục. */
export function listPresets(): Promise<{ presets: TabPreset[]; dir: string }> {
  return json('/presets');
}

/** Lưu một preset. CÙNG TÊN TRONG CÙNG TAB = ghi đè, không đẻ bản thứ hai. */
export function savePresetToDisk(
  section: string,
  name: string,
  values: Record<string, unknown>,
): Promise<{ saved: boolean; preset: TabPreset; path: string }> {
  return json('/presets', postJson({ section, name, values }));
}

export function deletePresetOnDisk(id: string): Promise<{ deleted: boolean; id: string }> {
  return json(`/presets?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
}

/** Các bản đã lưu của MỘT preset, mới → cũ (HM-KT-19 — xem khối LỊCH SỬ CẤU HÌNH ở trên). */
export function presetHistory(id: string): Promise<LichSuResponse & { id: string }> {
  return json(`/presets/history?id=${encodeURIComponent(id)}`);
}

/** Quay preset về bản `ban` — engine ghi một bản MỚI; KHÔNG áp lên ảnh nào. */
export function revertPresetOnDisk(
  id: string,
  ban: number,
): Promise<{ saved: boolean; preset: TabPreset }> {
  return json('/presets/revert', postJson({ id, ban }));
}

/** The AI EDIT button: count faces, measure, and suggest a parameter set for this photo. */
export interface BrowsePhoto {
  path: string;
  name: string;
  bytes: number;
}

/**
 * List the images in a folder.
 *
 * The browser cannot read a directory off disk, so the engine does it. This is what stands in for
 * a native file dialog in the dev build — without it the app opens with no way to load a photo.
 */
export interface BrowseResult {
  dir: string;
  count: number;
  photos: BrowsePhoto[];
  /** Số thư mục con (không ẩn) ở tầng ngoài — «0 ảnh» vì ảnh nằm trong Ngày 1/, RAW/… hay vì trống. */
  subdirs?: number;
  /** Số tầng con đã quét (engine kẹp ≤ 2). Engine cũ không trả → coi như 0. */
  depth?: number;
  /** Lô bị cắt ở trần 2000 file — app phải nói ra, không im lặng nạp thiếu. */
  truncated?: boolean;
}

/**
 * `depth`: 0 = chỉ tầng ngoài; 1–2 = gom cả thư mục con. Thư mục BUỔI CHỤP hay chỉ chứa Ngày 1/
 * Ngày 2/ hoặc RAW/ JPG/ — tầng ngoài không có ảnh nào.
 */
export function browseFolder(dir: string, depth = 0): Promise<BrowseResult> {
  return json('/browse', postJson(depth > 0 ? { dir, depth } : { dir }));
}

/**
 * Mở Finder tại file/thư mục vừa xuất — engine làm hộ vì webview không tự mở được.
 * Gate bằng cờ 'reveal' của /health; engine cũ thì caller tự rơi về copy-đường-dẫn.
 */
export function revealPath(path: string): Promise<{ ok: boolean }> {
  return json('/reveal', { ...postJson({ path }), timeoutMs: 10_000 });
}

/**
 * Hộp chọn THƯ MỤC của hệ điều hành qua engine — cho bản trình duyệt, nơi File System Access
 * API cố tình giấu đường dẫn tuyệt đối mà engine thì cần đúng thứ đó để ghi file.
 * `null` = người dùng huỷ (không phải lỗi). KHÔNG đặt timeout: hộp thoại chờ người thật.
 */
export function pickExportFolder(): Promise<{ path: string | null }> {
  return json('/pick-folder', postJson({}));
}

/**
 * Send one photo's bytes to the engine and get back the absolute path it was written to.
 *
 * Only the browser dev build needs this. The desktop build gets absolute paths straight from the
 * system file dialog; a browser deliberately never reveals them, so the bytes travel instead.
 */
export async function importPhoto(file: File): Promise<BrowsePhoto> {
  const base = await baseUrl();
  const r = await fetch(`${base}/import`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/octet-stream',
      'X-Filename': encodeURIComponent(file.name),
    },
    body: file,
  });
  if (!r.ok) {
    const text = await r.text().catch(() => '');
    throw new Error(`Import ${file.name} failed: ${text || r.status}`);
  }
  return (await r.json()) as BrowsePhoto;
}

/* ================================================================================================
 * LỚP DESIGN
 * ============================================================================================== */

/**
 * Nạp một lớp design PNG RGBA lên engine, nhận lại đường dẫn file để nhét vào `JobPhoto.design`.
 *
 * ĐI ĐƯỜNG BODY THÔ, KHÔNG BASE64: một lớp khổ gốc ~6 MB thành ~8 MB CHUỖI, nhân bốn ảnh là 32 MB
 * JSON parse trong một lượt — webview khựng thấy được. Cùng khuôn với `importPhoto`.
 *
 * ⚠️ CORS — HAI ĐẦU PHẢI KHỚP: `service.py:_design_layer()` đọc id từ header `X-Design-Id`, nên
 * `Access-Control-Allow-Headers` của engine PHẢI liệt kê `X-Design-Id`; thiếu là trình duyệt chặn ở
 * preflight và app chỉ thấy "Failed to fetch". Id cũng gửi kèm trong query string.
 *
 * `status === 404` mang nghĩa RIÊNG: engine đang chạy nhưng CHƯA có route này (bản Python cũ). Xuất
 * tiếp lúc đó là ra một lô không có design mà không ai báo.
 */
export async function uploadDesignLayer(blob: Blob, id: string): Promise<DesignLayerRef> {
  const base = await baseUrl();
  let response: Response;
  // 120 s cho 6 MB localhost là rộng rãi cỡ hai bậc — hạn này chỉ tồn tại để một engine chết
  // giữa lô design không giữ `startExport` đứng vô hạn TRƯỚC cả khi job được tạo. Đi tay vì
  // hàm này dùng `fetch` trần (không qua `request()` — body thô, xem đầu docstring).
  const deadline = timeoutSignal(120_000);
  try {
    response = await fetch(`${base}/design/layer?id=${encodeURIComponent(id)}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/octet-stream',
        'X-Design-Id': id,
      },
      body: blob,
      ...(deadline ? { signal: deadline } : {}),
    });
  } catch (cause) {
    throw new ApiError(0, KHONG_NOI_DUOC_ENGINE, { cause, base });
  }
  if (!response.ok) {
    let detail = `${response.status} ${response.statusText}`;
    try {
      const body = (await response.json()) as { error?: string };
      if (body?.error) detail = body.error;
    } catch {
      /* không phải JSON — dòng trạng thái là tất cả những gì có */
    }
    throw new ApiError(response.status, detail);
  }
  const got = (await response.json()) as Partial<DesignLayerRef> & { path?: string };
  if (!got.path) {
    throw new ApiError(
      500,
      'Engine nhận lớp design nhưng không trả về đường dẫn file — không có gì để ghép.',
    );
  }
  return { id: got.id ?? id, path: got.path, w: got.w ?? 0, h: got.h ?? 0 };
}

/**
 * Engine đang chạy có biết `POST /design/layer` không.
 *
 * Body RỖNG cố ý: câu hỏi duy nhất là route CÓ TỒN TẠI hay không, và 404 là câu trả lời "không".
 * Bất cứ mã nào khác (400 vì body rỗng, 200 vì engine dễ tính) đều nghĩa là route có mặt. Rẻ hơn
 * nhiều so với dựng xong một tấm PNG 6 MB rồi mới biết engine không nhận.
 */
export async function designLayerSupported(): Promise<boolean> {
  const base = await baseUrl();
  try {
    // KHÔNG header tuỳ biến ở phép dò: một request không có header lạ là "simple request", trình
    // duyệt gửi thẳng không preflight. Nhờ vậy phép dò phân biệt được ĐÚNG hai ca "engine cũ
    // không có route" (404) và "engine mới có route" (400 vì body rỗng) — kể cả khi danh sách
    // CORS còn thiếu `X-Design-Id` và request THẬT sẽ hỏng vì lý do khác.
    const response = await fetch(`${base}/design/layer`, { method: 'POST', body: new Blob([]) });
    return response.status !== 404;
  } catch {
    // Không tới được engine là một lỗi KHÁC (và `createJob` sẽ tự nói ra) — đừng đổ cho design.
    return true;
  }
}

/**
 * Ảnh nhỏ cho filmstrip — ảnh gốc, giải nén ở 1/8 nên rẻ hơn `/preview` khoảng mười lần.
 * `pipelineVersion` = bản công thức của ảnh: engine chọn CÙNG chế độ giải mã với phiên (RAW bản ≥ 7 nén vai sáng —
 * ô không cháy ở chỗ khung xem không cháy). Bỏ trống / bản 1–6 / nguồn không phải RAW ⇒ đúng byte ô cũ.
 */
export async function thumb(path: string, size = 160, pipelineVersion?: number): Promise<Blob> {
  const r = await request('/thumb', postJson(pipelineVersion === undefined ? { path, size }
    : { path, size, params: { pipeline_version: pipelineVersion } }));
  return r.blob();
}

export function analyze(path: string): Promise<Analysis> {
  return json<Analysis>('/analyze', postJson({ path }));
}

/**
 * Thông số chụp engine đọc được cho một file (`engine/retouch/exif.py`) — mọi trường đều có thể vắng
 * (ảnh không EXIF, RAW Sony không lộ seri…). `serial` = số seri THÂN MÁY: chỉ để khớp luật, không bao
 * giờ lưu vào phiên (telemetry cấm khoá này — `lib/telemetry.ts` `KHOA_CAM`).
 */
export interface ThongSoChup {
  format?: string;
  camera?: string;
  serial?: string;
  lens?: string;
  focal_mm?: number;
  aperture?: number;
  shutter_s?: number;
  iso?: number;
  shot_at?: string;
}

/**
 * `POST /exif` — thông số chụp của nhiều file một lượt, CHỈ đọc thẻ (HM-RT-26: luật EXIF → preset khi
 * nhập ảnh). Người gọi PHẢI gate qua cờ `'exifLo'` — engine cũ trả 404. Engine nhận tối đa 1 000
 * đường một lượt; `lib/luatExif` chia lô nhỏ hơn thế. File không đọc được ⇒ `exif: {}` đúng chỗ.
 */
export function docExifLo(paths: readonly string[]): Promise<{ items: { path: string; exif: ThongSoChup }[] }> {
  return json('/exif', { ...postJson({ paths }), timeoutMs: 60_000 });
}

export interface MatteStatus {
  ready: boolean;
  /** `true` = đã có sẵn, không tốn gì. Đây là thứ quyết định CÓ hiện thanh tiến độ hay không. */
  cached: boolean;
  ms: number;
  reason?: string;
}

/**
 * Dựng sẵn mặt nạ tách chủ thể cho việc đổi nền. CHẶN cho tới khi xong (~9 giây lần đầu).
 *
 * Chặn là cố ý: chi phí này nằm trong `/preview` thì bấm đổi nền là màn hình đứng im chín giây
 * không dấu hiệu gì. Lời gọi riêng cho giao diện biết chính xác lúc nào chi phí bắt đầu và xong.
 *
 * KHÔNG có `signal`: huỷ giữa chừng không tiết kiệm được gì (engine vẫn chạy nốt và vẫn cache),
 * mà lại làm mất kết quả đã trả tiền.
 */
export function prepareMatte(path: string): Promise<MatteStatus> {
  /* Trần 120s: /matte không timeout thì engine kẹt MỘT lần là tab Phông nền treo busy vĩnh viễn.
     Quá trần → nhánh catch của ensureMatte ghi ready:false; 120s ≈ 4× lời hứa «nửa phút» của
     MatteProgress, đủ dư cho máy chậm. */
  return json<MatteStatus>('/matte', { ...postJson({ path }), timeoutMs: 120_000 });
}

/* ── CẮT KHUNG TỰ ĐỘNG ──────────────────────────────────────────────────────────────────────── */

/** Cụm hình học app đang giữ, gửi kèm để engine dựng ĐÚNG khung mà `crop.rect` sống trong đó. */
export interface AutoCropFrame {
  angle?: number;
  quarter_turns?: number;
  flip_h?: boolean;
  flip_v?: boolean;
  perspective_v?: number;
  perspective_h?: number;
  eye_alignment?: boolean;
}

export interface AutoCropSuggestion {
  /** (x, y, w, h) 0..1 — ghi THẲNG vào `crop.rect`, không đổi hệ. */
  rect: number[];
  box: { x: number; y: number; w: number; h: number };
  frame: { w: number; h: number };
  /** 0..1. Không bao giờ 1 (đây là một phép đoán bố cục) và không bao giờ 0 (khung vẫn dùng được). */
  confidence: number;
  /** `'faces'` = đo từ landmark · `'subject'` = chỉ mặt nạ chủ thể · `'center'` = không thấy gì. */
  basis: 'faces' | 'subject' | 'center' | string;
  faces: number;
  /** Vị trí đạt được của đường mắt trong khung, 0..1. `null` khi không có chủ thể nào. */
  eyeLine: number | null;
  aspect: string;
  reason_vi: string;
  reason_en: string;
}

/**
 * Đề xuất hộp cắt theo bố cục — `POST /autocrop`.
 *
 * `frame` KHÔNG phải tuỳ chọn về mặt ý nghĩa dù nó có mặc định: `crop.rect` đo trong khung SAU
 * xoay/lật, nên gửi thiếu `quarter_turns` là nhận về một hộp thuộc hệ toạ độ khác — ảnh xoay
 * một nấc rồi cắt tự động sẽ ra hộp nằm ngang trên một khung nằm dọc.
 *
 * Trần 120s cùng lý do với `prepareMatte`: lần đầu của một ảnh phải chạy BiRefNet (~5–9 giây,
 * lâu hơn trên máy chậm), và không có trần thì một lần engine kẹt là nút "Cắt tự động" bận
 * vĩnh viễn.
 *
 * Endpoint này MỚI: engine đang chạy từ trước bản này trả 404. Người gọi phải phân biệt
 * `ApiError.status === 404` với lỗi thật — "engine cũ, khởi động lại là có", không phải "hỏng".
 */
export function autoCrop(
  path: string,
  aspect: string,
  frame: AutoCropFrame = {},
): Promise<AutoCropSuggestion> {
  return json<AutoCropSuggestion>('/autocrop', {
    ...postJson({ path, aspect, crop: frame }),
    timeoutMs: 120_000,
  });
}

/** Một tông màu engine trích được từ ảnh sản phẩm. */
export interface ProductColor {
  /**
   * `#RRGGBB` — engine trả CHỮ HOA. Mọi so sánh màu trong UI chạy trên chuỗi thường
   * (`bgrToHex` trả chữ thường), nên bên nhận phải `toLowerCase()` trước khi so hoặc lưu,
   * nếu không swatch vừa lưu sẽ không bao giờ sáng trạng thái đang-chọn.
   */
  hex: string;
  /** BGR 0..1 — ĐÚNG hệ của `makeup.*.color`, gán thẳng vào params không đổi hệ. */
  bgr: number[];
  /** Tỉ lệ trong số pixel MANG MÀU (đã bỏ vùng trung tính) — dùng xếp hạng và hiện %. */
  ratio: number;
  /** Tỉ lệ trên TOÀN ảnh. Nhỏ hơn `ratio` vì mẫu số gồm cả vùng trung tính. */
  ratio_image: number;
  lab: number[];
  chroma: number;
}

export interface ProductColors {
  colors: ProductColor[];
  /** Tỉ lệ pixel được coi là mang màu. Quá thấp = ảnh gần như trung tính. */
  kept: number;
  /** Lý do khi không trích được màu nào. Rỗng khi mọi thứ bình thường. */
  note: string;
}

/**
 * Trích bảng màu từ một ảnh SẢN PHẨM makeup.
 *
 * `path` là đường dẫn trên máy engine — giống mọi endpoint ảnh khác. Bản trình duyệt lấy đường
 * dẫn đó bằng `pickOnePath()` (ảnh đi qua `POST /import`). Engine cũ trả 404 — người gọi phân biệt
 * `ApiError.status === 404` và nói "engine cũ, khởi động lại là có" thay vì "hỏng".
 */
export function makeupColors(path: string, count = 6, region?: 'lips' | 'cheeks' | 'eyeshadow'): Promise<ProductColors> {
  return json<ProductColors>('/makeup/colors', postJson({ path, count, ...(region ? { region } : {}) }));
}

/**
 * Câu trả lời của `POST /wb/pick` (HM-RT-01) — ống hút cân bằng trắng. Hợp đồng đầy đủ ở
 * `engine/retouch/lay_mau.py::ong_hut_wb`.
 *
 * `ok: false` = vùng chấm KHÔNG đo được (`lyDo`) — app không ghi gì. `ok: true` luôn kèm hai con
 * số cho hai thanh Nhiệt/Sắc; `canhBao` (có thể rỗng) nói vì sao hai số ấy có thể không phải điều
 * người dùng muốn: `mau-dam` = chỗ chấm có màu rõ (da, vải màu), `cham-tran` = nghiệm vượt ±100.
 */
export type WbPickResult =
  | {
      ok: true;
      temperature: number;
      tint: number;
      trungTinh: boolean;
      canhBao: ('mau-dam' | 'cham-tran')[];
      lab: number[];
      chroma: number;
      conLai: number;
      tiLeGiu: number;
      soPixel: number;
      ms?: number;
    }
  | { ok: false; lyDo: 'ngoai-anh' | 'chay-sang' | 'qua-toi'; ms?: number };

/**
 * Lấy mẫu một ô tròn trên ảnh NGUỒN và giải ra Nhiệt/Sắc làm nó xám. `x`/`y` 0..1 trên ảnh CHƯA
 * BIẾN ĐỔI (người gọi chiếu điểm bấm qua `khungNet.veDiem`), `r` bán kính theo tỉ lệ cạnh dài.
 * Route mới — gate bằng cờ `wbPick` của `/health.features` trước khi cho bấm.
 */
export function wbPick(path: string, x: number, y: number, r: number): Promise<WbPickResult> {
  return json<WbPickResult>('/wb/pick', postJson({ path, x, y, r }));
}

/**
 * Câu trả lời của `POST /tat/pick` (HM-RT-09) — kéo trực tiếp trên ảnh ở HSL/Curves. Hợp đồng đầy đủ ở
 * `engine/retouch/lay_mau.py::mau_tat`. Mọi giá trị 0..1 thang GAMMA (trục hoành của ô đường cong), thứ tự
 * R, G, B.
 *
 * `truocCurve.rgb` = đầu vào đường RGB (sau Levels) · `truocCurve.kenh` = đầu vào ba đường kênh (sau Levels +
 * đường RGB + đường tham số) · `truocHsl` = đầu vào HSL. `trongSo` = tám trọng số theo thứ tự dải của engine
 * (red, orange, yellow, green, aqua, blue, purple, magenta); `dai` = dải lớn nhất, `null` = ô trung tính.
 * `nguon` nói đoạn Camera Raw lấy từ đâu (`phien` = memo của khung xem thử, `tinh` = tự tính, `nguon` = không
 * cần đoạn) — chỉ để chẩn đoán.
 */
/** Tám dải HSL theo tên trường của engine (`tonecurve.HSL_BANDS`). File này không nhập gì từ `types.ts`;
 *  `store/tat.ts` canh bằng kiểu rằng union này trùng `keyof HSLParams`. */
export type TatDai = 'red' | 'orange' | 'yellow' | 'green' | 'aqua' | 'blue' | 'purple' | 'magenta';

export type TatPickResult =
  | {
      ok: true;
      /** Màu ô ở ĐẦU VÀO Levels (HM-RT-11) — thanh của ống hút Levels hiện nó khi rê; engine cũ không có. */
      truocLevels?: [number, number, number];
      /** `x` (HM-RT-04) = điểm đường RGB đọc theo chế độ đường cong; engine cũ không có. */
      truocCurve: { rgb: [number, number, number]; kenh: [number, number, number]; x?: number };
      truocHsl: [number, number, number];
      trongSo: number[];
      dai: TatDai | null;
      lab: number[];
      nguon: 'phien' | 'tinh' | 'nguon';
      soPixel: number;
      ms?: number;
    }
  | { ok: false; lyDo: 'ngoai-anh'; ms?: number };

/**
 * Lấy mẫu một ô tròn cho công cụ kéo trên ảnh. `params` = bốn nhóm màu + phiên bản (xem `store/tat.ts`
 * `phanMauTat` — rê chuột bắn tới ~20 lần/giây, không gửi cả cây nét cọ). `x`/`y` 0..1 trên ảnh CHƯA BIẾN
 * ĐỔI (chiếu qua `khungNet.veDiem`), `r` theo cạnh dài. `maxSize` = khổ nét đang xin (`previewNonce`) — engine tìm
 * đúng phiên người dùng đang nhìn để mượn memo đoạn Camera Raw. Gate bằng cờ `tatPick` của `/health.features`.
 */
export function tatPick(path: string, params: Record<string, unknown>, x: number, y: number, r: number,
  maxSize?: number): Promise<TatPickResult> {
  return json<TatPickResult>('/tat/pick', postJson({ path, params, x, y, r, ...(maxSize ? { maxSize } : {}) }));
}

/** Một bộ Levels trên dây (năm số, thang 0..255) — `params.LevelsKenh` của engine. */
export interface LevelsBoDay {
  in_black: number;
  in_white: number;
  gamma: number;
  out_black: number;
  out_white: number;
}

/** Cả nhóm Levels mà hai route dưới trả về — bộ chung + `channel` + ba bộ kênh (HM-RT-11). */
export interface LevelsNhomDay extends LevelsBoDay {
  channel: string;
  r: LevelsBoDay;
  g: LevelsBoDay;
  b: LevelsBoDay;
}

/**
 * `POST /levels/auto` (HM-RT-10) — tự cân Levels ba chế độ trên ĐẦU VÀO Levels của công thức gửi lên, histogram
 * có trọng số mặt nạ chủ thể. `matNa` nói mặt nạ lấy từ đâu (`matte` BiRefNet đã có · `phien`/`phan-vung`
 * segmenter · `ca-anh` chủ thể quá nhỏ ⇒ đo cả ảnh · `khong`). `trungTinh` chỉ có ở `mau_trung_tong`: false = không
 * tìm được vùng trung tính (chỉ cân đầu mút). Lý lẽ: `engine/retouch/tu_can_levels.py`. Cờ `levelsAuto`.
 */
export type LevelsAutoResult = {
  ok: true;
  cheDo: string;
  levels: LevelsNhomDay;
  matNa: 'matte' | 'phien' | 'phan-vung' | 'ca-anh' | 'khong';
  nguon: 'phien' | 'tinh' | 'nguon';
  trungTinh?: boolean;
  ms?: number;
};

export function levelsAuto(path: string, params: Record<string, unknown>, mode: string,
  maxSize?: number): Promise<LevelsAutoResult> {
  return json<LevelsAutoResult>('/levels/auto', postJson({ path, params, mode, ...(maxSize ? { maxSize } : {}) }));
}

/**
 * `POST /levels/pick` (HM-RT-11) — ống hút đen/xám/trắng: trung bình ô ở ĐẦU VÀO Levels ⇒ nhóm Levels mới (chỉ ba
 * bộ kênh đổi). `params.levels` PHẢI ở dạng đã chuẩn hoá (`levelsXepChong.chuanHoaLevels` — `store/tat.ts`
 * `phanMauTat` lo). `ngoai-dai` = mẫu xám đã chạm điểm đen/trắng của một kênh. Cờ `levelsPick`.
 */
export type LevelsPickResult =
  | { ok: true; levels: LevelsNhomDay; canhBao: 'cham-tran'[]; mau: [number, number, number]; nguon: string; ms?: number }
  | { ok: false; lyDo: 'ngoai-anh' | 'ngoai-dai'; ms?: number };

export function levelsPick(path: string, params: Record<string, unknown>, x: number, y: number, r: number,
  diem: string, maxSize?: number): Promise<LevelsPickResult> {
  return json<LevelsPickResult>('/levels/pick',
    postJson({ path, params, x, y, r, diem, ...(maxSize ? { maxSize } : {}) }));
}

/** `POST /tone/bands` (HM-RT-07) — bản đồ dải tông ở khổ ĐÃ render, engine tô sẵn (cùng lệ `/reshape/region`). */
export interface ToneBandsResult {
  w: number;
  h: number;
  /** PNG RGBA base64 — dán thẳng vào data URL. Ngoài khung nguồn (vùng cắt/xoay lộ nền) trong suốt. */
  png: string;
  /** Tâm năm dải, EV tính từ trắng: −8 · −6 · −4 · −2 · 0 — cùng thứ tự với năm thanh cân tông. */
  tam: number[];
  /** Màu từng dải (hex) — chú giải cạnh công tắc đọc đúng mảng này, không giữ bảng màu thứ hai. */
  mau: string[];
  /** Phần diện tích ảnh rơi vào từng dải (tổng 1). */
  ti_le: number[];
}

/**
 * Bản đồ dải tông cho lớp phủ nhóm «Tông cục bộ». `params` = `toPlainParams(photo.params)` (chuỗi tông toàn cục +
 * hình học), `maxSize` = `previewNonce` ⇒ trúng phiên của `/preview`. Engine cũ ⇒ 404: gọi sau khi `/health.features`
 * có `toneLocal`.
 */
export function toneBands(path: string, params: Record<string, unknown>, maxSize: number,
  signal?: AbortSignal): Promise<ToneBandsResult> {
  return json<ToneBandsResult>('/tone/bands', { ...postJson({ path, params, maxSize }), signal });
}

/**
 * `POST /tone/match` (HM-RT-18) — khớp tông theo ảnh mẫu: CDF độ sáng có trọng số mặt nạ chủ thể của ảnh đích (đầu
 * vào đường RGB) khớp với ảnh mẫu (đầu ra chuỗi tông của nó) ⇒ ĐIỂM đường RGB + chế độ áp. `thang` = đã khớp sẵn
 * (đường thẳng). `ok: false` = một trong hai phân bố suy biến (ảnh gần một màu) — không có điểm để ghi. `saiSo` =
 * khoảng cách phân vị trung bình trước/sau (thang 0..255). Cả hai `params` ở khuôn
 * `phanMauTat`. Lý lẽ: `engine/retouch/khop_tong.py`. Cờ `toneMatch`.
 */
export type ToneMatchResult = {
  ok: false;
  /** `mau-suy-bien` / `dich-suy-bien`: ảnh mẫu / ảnh đích gần như một màu — khớp sẽ ép cả ảnh về một mức.
   *  `khac-noi-dung`: hai ảnh khác NỘI DUNG (áo, khung hình) tới mức không đường tông hợp lý nào khớp được.
   *  Cả ba: engine từ chối, app không ghi gì. */
  lyDo: 'mau-suy-bien' | 'dich-suy-bien' | 'khac-noi-dung';
  duThua?: number;
} | {
  ok: true;
  curve: { rgb: number[]; mode: string };
  thang: boolean;
  diem: number;
  saiSo: { truoc: number; sau: number };
  /** Độ tin 0..1 — engine cũ không gửi; < 1 ⇒ đường đã trộn về đường RGB đang có. `giam` = độ tin dưới ngưỡng
   *  báo của engine (`khop_tong.TIN_BAO_GIAM`) — trộn đáng kể, app hiện lời nhắn «khớp nhẹ tay». */
  doTin?: number;
  giam?: boolean;
  duThua?: number;
  matNa: { dich: string; mau: string };
  nguon: string;
  ms?: number;
};

export function toneMatch(path: string, params: Record<string, unknown>, refPath: string,
  refParams: Record<string, unknown>, maxSize?: number): Promise<ToneMatchResult> {
  return json<ToneMatchResult>('/tone/match',
    postJson({ path, params, refPath, refParams, ...(maxSize ? { maxSize } : {}) }));
}

/**
 * HỒ SƠ ICC ĐÍCH (HM-RT-35, W06) — cờ `iccDich`. `iccProfile` kiểm một file `.icc/.icm` (400 kèm câu nói vì sao: hệ
 * Lab/XYZ, device link, không phải ICC…). `iccProof` = XEM THỬ IN của khung Sau hiện tại (MÔ PHỎNG, chỉ đọc — công
 * thức không đổi, đường xuất không đi qua đây) + mặt nạ ngoài gamut. Hồ sơ đích của FILE album là khoá `icc` riêng
 * của `POST /album/pdf` (`YeuCauPdf.icc`), không phải state xem thử. Lý lẽ: `engine/retouch/icc_dich.py`.
 */
export type IccYDo = 'relative' | 'perceptual';
export interface IccHoSo { path: string; ten: string; kenh: 'CMYK' | 'RGB' | 'GRAY'; lop: string; bytes: number }
export interface IccChon { path: string; yDo: IccYDo; bpc: boolean }
export type IccProofResult = {
  w: number;
  h: number;
  jpg: string;
  gamutPng: string;
  tiLeNgoai: number;
  hoSo: IccHoSo;
  yDo: IccYDo;
  bpc: boolean;
};

export function iccProfile(path: string): Promise<{ ok: true; hoSo: IccHoSo }> {
  return json<{ ok: true; hoSo: IccHoSo }>('/icc/profile', postJson({ path }));
}

export function iccProof(path: string, params: Record<string, unknown>, maxSize: number, icc: IccChon,
  signal?: AbortSignal): Promise<IccProofResult> {
  return json<IccProofResult>('/icc/proof', { ...postJson({ path, params, maxSize, icc }), signal });
}

/**
 * Render the proxy and get the JPEG back.
 *
 * `signal` is not optional in practice. The operator will release one slider while the previous
 * render is still in flight, and without an AbortController the older response can land after the
 * newer one and put a stale image on screen — the classic out-of-order race, and it looks exactly
 * like a slider that does nothing. Abort the previous request before starting the next.
 */
export interface RenderSizeResult {
  width: number;
  height: number;
  /** `false` = crop bám mặt, engine tính bằng anchor phiên preview — lệch tối đa vài px. */
  exact: boolean;
}

/**
 * Hỏi engine KHỔ FILE XUẤT cho một bộ (ảnh, crop, maxLongEdge) — thay cho việc app tự đoán
 * tỉ lệ khung sau crop (guessFrame tự nhận «xấp xỉ, xoay tự do không xử được»). Engine dùng
 * chung công thức với chính đường xuất nên hai con số không thể lệch nhau.
 */
export function renderSize(
  path: string,
  params: Record<string, unknown> = {},
  maxLongEdge?: number | null,
  signal?: AbortSignal,
): Promise<RenderSizeResult> {
  // 120 s và KHÔNG ĐƯỢC CHẶT NGẮN HƠN: lời gọi đầu cho một ảnh có thể phải DỰNG phiên preview
  // 45 MP (crop bám mặt cần anchor của chính phiên đó) — nhiều chục giây hợp lệ, không phải treo.
  // `signal`: lượt quét mặt cả quyển nối đuôi từng ảnh, nên Huỷ rơi đúng lúc `/render-size` đang bay
  // phải cắt được — không thì đợi hết 120 s. Tham số cuối, không bắt buộc.
  return json('/render-size', {
    ...postJson({ path, params, ...(maxLongEdge ? { maxLongEdge } : {}) }),
    timeoutMs: 120_000,
    ...(signal ? { signal } : {}),
  });
}

export async function preview(
  path: string,
  params: Record<string, unknown> = {},
  maxSize = 1600,
  signal?: AbortSignal,
  skipCrop = false,
  chot = false,
  /** `khongDem`: khung PHỤ (B′ của LUT kéo · Before) — engine dựng KHÔNG đọc/ghi ô đệm khung K=1 của
   *  phiên, để khung After kế vẫn trúng ô. `lamaPoll`: lượt hỏi-lại LaMa với ĐÚNG chữ ký của khung đang
   *  hiện — còn treo thì engine trả thân rỗng + `meta.khongDoi`. Chỉ lên dây khi BẬT: engine cũ bỏ qua khoá lạ. */
  them: { khongDem?: boolean; lamaPoll?: boolean; tuongTac?: number; theHe?: number } = {},
): Promise<PreviewResult> {
  /* `tuongTac` = khổ KHUNG TƯƠNG TÁC cho khung kéo Da/Bóp mặt (engine có neo + phiên ấm thì trả khung tạm,
     khai `meta.tuongTac`). Engine cũ bỏ qua khoá lạ ⇒ khung nét. */
  const co = {
    ...(them.khongDem ? { khongDem: true } : {}), ...(them.lamaPoll ? { lamaPoll: true } : {}),
    ...(them.tuongTac && them.tuongTac > 0 ? { tuongTac: Math.round(them.tuongTac) } : {}),
    /* HM-KT-06: số THẾ HỆ của lượt — engine ghi sổ để `previewHuy` cắt được ở ranh bước. Chỉ gửi khi engine
       khai cờ `previewHuy` (người gọi gate); vắng = hành vi cũ từng byte. */
    ...(them.theHe && them.theHe > 0 ? { theHe: Math.trunc(them.theHe) } : {}),
  };
  const response = await request('/preview', {
    // `chot` = khung CHỐT (không phải khung kéo): engine cho LaMa nền bắt đầu NGAY thay vì chờ 1,5 s lặng
    // (`engine/retouch/nhip_keo.py`). Không đổi một pixel nào — chỉ đổi LÚC worker nền bắt đầu.
    ...postJson({ path, params, maxSize, skipCrop, chot, ...co }),
    signal,
  });
  const header = response.headers.get('X-Retouch-Meta');
  const meta = header ? (JSON.parse(header) as PreviewMeta) : ({} as PreviewMeta);
  return { blob: await response.blob(), meta };
}

/**
 * LÀM ẤM tầng KHUNG TƯƠNG TÁC lúc rảnh: engine dựng phiên nháp khổ `kho` + thử MỘT khung tạm từ neo của
 * phiên nét khổ `khoNet` (vứt ảnh). Route riêng, không ảnh, không ai vẽ gì. Hạn 20 s: lần đầu mỗi ảnh là
 * dựng phiên (1,3–1,7 s), không bao giờ nằm trên đường kéo.
 */
export async function lamAmTuongTac(path: string, params: Record<string, unknown>, kho: number, khoNet: number,
                                    signal?: AbortSignal): Promise<{ coNeo?: boolean; ms?: number }> {
  return json('/lam-am-tuong-tac', {
    ...postJson({ path, params, maxSize: kho, khoNet }),
    timeoutMs: 20_000,
    ...(signal ? { signal } : {}),
  });
}

/**
 * NGỦ tới khi số-đời LaMa nền của engine vượt `moc` (một trạm vừa ghi memo xong) hoặc hết `timeoutMs`.
 * `changed` = có kết quả mới ⇒ xin khung ghép NGAY. Huỷ bằng `signal` khi đổi ảnh / có khung mới.
 * Hạn phía app = hạn engine + 3 s (engine tự kẹp 5 s). Trả lời không đúng hình `{moc:number,
 * changed:boolean}` (engine cũ 404 đã ném ở `request`; proxy/giả lập trả `{}`) ⇒ NÉM, để người gọi lùi
 * về vòng hỏi 400 ms thay vì tin một câu trả lời rỗng.
 */
export async function lamaWait(moc: number, timeoutMs: number, signal?: AbortSignal): Promise<{ moc: number; changed: boolean }> {
  const tra = await json<{ moc?: unknown; changed?: unknown }>(
    `/lama-wait?moc=${Math.trunc(moc)}&timeoutMs=${Math.trunc(timeoutMs)}`,
    { signal, timeoutMs: timeoutMs + 3_000 },
  );
  if (typeof tra?.moc !== 'number' || typeof tra?.changed !== 'boolean') throw new Error('lama-wait: trả lời không đúng hình');
  return { moc: tra.moc, changed: tra.changed };
}

/**
 * HM-KT-06 — HUỶ HỢP TÁC lượt `/preview` đang tính: engine bật cờ cho mọi lượt số thế hệ ≤ `theHe`, lượt ấy dừng
 * ở RANH BƯỚC kế (409 `{huy:true}`) thay vì tính hết khung lỗi thời trong khi khung chốt xếp sau nó chờ khoá phiên.
 * Bắn-rồi-quên: lỗi (engine cũ 404, engine bận) nuốt im — tệ nhất là đường cũ (chờ khung lỗi thời tính xong).
 * Người gọi PHẢI gate bằng cờ `previewHuy` ở `/health.features`.
 */
export function previewHuy(theHe: number): void {
  if (!(theHe > 0)) return;
  void request('/preview-huy', { ...postJson({ theHe: Math.trunc(theHe) }), timeoutMs: 2000 }).catch(() => {});
}

/** Khối màu tuyệt đối `f(params)` cho KÉO MÀU — `POST /preview-lut`, 33³×3 byte RGB8 thô (xem `lib/lutKeo.ts`). */
export interface LutKeoKetQua { cube: Uint8Array; n: number; ms: number }
export async function previewLut(params: Record<string, unknown>, signal?: AbortSignal): Promise<LutKeoKetQua> {
  const response = await request('/preview-lut', { ...postJson({ params }), signal, timeoutMs: 4000 });
  const header = response.headers.get('X-Retouch-Meta');
  const meta = header ? (JSON.parse(header) as { n?: number; ms?: number }) : {};
  const cube = new Uint8Array(await response.arrayBuffer());
  const n = Number(meta.n ?? 33);
  if (cube.length !== n * n * n * 3) throw new Error(`/preview-lut: khối ${cube.length} byte không khớp n=${n}`);
  return { cube, n, ms: Number(meta.ms ?? 0) };
}

/** Hệ số ghép chủ thể của khung `/preview` — 8-bit một kênh `w×h`, hàng từ trên xuống. */
export interface AlphaGhep { data: Uint8Array; w: number; h: number }
/**
 * `POST /preview-alpha` — hệ số ghép `sub` của CÙNG phiên khung `/preview` (`path`, `maxSize`), để lớp LUT kéo
 * màu trên công thức THAY NỀN nhân Δf đúng tỉ lệ (engine `pipeline.alpha_ghep_preview`). `null` = không dùng được
 * (mặt nạ còn lạnh, công thức ngoài hợp đồng tuyến tính) — người gọi đi khung nét như trước.
 */
export async function previewAlpha(path: string, maxSize: number, params: Record<string, unknown>, signal?: AbortSignal): Promise<AlphaGhep | null> {
  const response = await request('/preview-alpha', { ...postJson({ path, maxSize, params }), signal, timeoutMs: 4000 });
  const header = response.headers.get('X-Retouch-Meta');
  const meta = header ? (JSON.parse(header) as { duoc?: boolean; w?: number; h?: number }) : {};
  const data = new Uint8Array(await response.arrayBuffer());
  const w = Number(meta.w ?? 0);
  const h = Number(meta.h ?? 0);
  if (!meta.duoc || !(w > 0 && h > 0)) return null;
  if (data.length !== w * h) throw new Error(`/preview-alpha: ${data.length} byte không khớp ${w}×${h}`);
  return { data, w, h };
}

/* ================================================================================================
 * Ô SOI 1:1 — `POST /tile`
 * ============================================================================================== */

/** Engine nói gì về ô vừa gửi — header `X-Retouch-Meta`, cùng tên với `/preview` (xem service.py). */
export interface TileMeta {
  /** Khổ KHUNG ĐÃ XỬ LÝ (sau cắt/xoay) ở độ phân giải thật. Mốc để biết 1:1 là mức phóng nào. */
  frameWidth: number;
  frameHeight: number;
  /** Ô THẬT SỰ trả về, tính bằng pixel của khung trên. Đã kẹp vào biên — đặt ảnh theo bộ này. */
  x: number;
  y: number;
  w: number;
  h: number;
  format: string;
  /** `true` = khung đã nằm sẵn trong đệm của engine, ô này gần như miễn phí. */
  cached: boolean;
  /** Thời gian DỰNG KHUNG 44,8 MP. `0` khi trúng đệm — đây là con số để quyết có hiện chờ hay không. */
  renderMs: number;
  /** Thời gian cắt + nén ô. Mọi ô đều trả, kể cả khi trúng đệm. */
  ms: number;
  bytes: number;
}

export interface TileResult {
  blob: Blob;
  meta: TileMeta;
}

/**
 * MỘT Ô Ở ĐỘ PHÂN GIẢI THẬT — thứ nút «100%» lẽ ra vẫn phải trả về.
 *
 * `rect` = `[x, y, w, h]` **chuẩn hoá 0..1 theo KHUNG ĐÃ XỬ LÝ**, tức khung đang hiện trên màn
 * hình sau cắt/xoay. Cố ý không phải pixel: app không biết trước khổ khung sau crop, và một hệ
 * toạ độ phải thoả thuận bằng một lời gọi thứ hai là một hệ toạ độ sẽ lệch.
 *
 * ĐẮT Ở LẦN ĐẦU, RẺ SAU ĐÓ — và người gọi phải thiết kế theo đúng hình dạng chi phí đó. Đo trên
 * demo_train_1.JPG (44,8 MP), preset màu+da+đốm+nhăn+bóp mặt+nét+vignette, nói bằng TỈ SỐ vì
 * giây thì phụ thuộc máy đang bận đến đâu:
 *
 *     ô đầu tiên của một bộ tham số   =  1,01 × một lần bấm Export ảnh đó
 *     ô sau đó, cùng bộ tham số       =  0,22 % của ô đầu  (rẻ hơn 447 lần)
 *
 * Nên: `signal` là bắt buộc trên thực tế (người dùng rê chuột nhanh hơn engine trả lời), và UI
 * phải nói ra lần chờ đầu tiên thay vì đứng hình câm.
 *
 * PNG, không JPEG. Cả tính năng này tồn tại để soi pixel thật; nhét codec mất mát vào giữa là
 * dựng lại đúng lời nói dối vừa gỡ.
 */
export async function tile(
  path: string,
  params: Record<string, unknown> = {},
  rect: readonly [number, number, number, number],
  signal?: AbortSignal,
  format: 'png' | 'jpg' = 'png',
): Promise<TileResult> {
  const response = await request('/tile', {
    ...postJson({ path, params, rect: [rect[0], rect[1], rect[2], rect[3]], format }),
    signal,
  });
  const header = response.headers.get('X-Retouch-Meta');
  const meta = header ? (JSON.parse(header) as TileMeta) : ({} as TileMeta);
  return { blob: await response.blob(), meta };
}

/* ═══ HM-AI-09 · tab AI «Thay vùng tô» ở KHỔ GỐC — hai route của `engine/retouch/ai_ghep.py` ═══════════
   Hạn 180 s: lượt đầu của một bộ params dựng khung 44,8 MP (≈ một lần xuất file, cùng ô đệm với nút 100%);
   `/ai/ghep` ngay sau trúng ô ấy. `params` là params KHUNG ĐẦY ĐỦ (`paramsKhungDay`). */

/** Hộp quanh mặt nạ ở khổ gốc, thu về ≤ `edge` — PNG + toạ độ hộp (`X-Retouch-Meta`). */
export async function aiHopVung(
  path: string, params: Record<string, unknown>, strokes: readonly LocalMaskStroke[], edge: 512 | 1024,
): Promise<{ anh: Blob; hop: HopVung }> {
  const response = await request('/ai/hop', { ...postJson({ path, params, strokes, edge }), timeoutMs: 180_000 });
  const header = response.headers.get('X-Retouch-Meta');
  if (!header) throw new Error('The engine did not describe the crop box.');
  return { anh: await response.blob(), hop: JSON.parse(header) as HopVung };
}

/** Ghép ảnh `sd-cli` về khổ gốc; engine ghi PNG vào sân tạm tab AI và trả đường dẫn. */
export async function aiGhepVung(
  path: string, params: Record<string, unknown>,
  req: { sinh: string; matNa: string; hop: HopVung; plan: ImageInputPlan },
): Promise<string> {
  const r = await json<{ path?: unknown }>('/ai/ghep', { ...postJson({ path, params, ...req }), timeoutMs: 180_000 });
  if (typeof r?.path !== 'string') throw new Error('The engine did not return the blended image.');
  return r.path;
}

/**
 * Queue an export at original resolution. Returns immediately with a queued job — 202, not 200.
 *
 * `apiVersion` is sent on every job and the service REJECTS a mismatch rather than guessing. A
 * desktop app and its engine can be updated separately (the engine is a folder of Python next to the
 * binary), and a settings document silently interpreted by the wrong version is a batch of 400
 * photos exported wrong.
 */
export function createJob(photos: JobPhoto[], settings: JobSettings = {}): Promise<Job> {
  // 30 s: route trả 202 NGAY (job vào hàng đợi, chưa render gì) nên nửa phút chỉ hết khi engine
  // đơ thật — lúc đó UI phải được thả ra với một lỗi thay vì đứng ở "EXPORTING" vô hạn.
  return json<Job>('/jobs', { ...postJson({ apiVersion: '1', photos, settings }), timeoutMs: 30_000 });
}

export function getJob(id: string, full = false): Promise<Job> {
  // Poll ngắn: câu trả lời là một JSON trạng thái nhỏ, và vòng canh chừng hỏi mỗi giây — một
  // request không hạn treo trên socket chết là vòng poll «chạy» mà không bao giờ trượt, tức bộ
  // đếm thoát-kẹt phía store không bao giờ đếm được.
  // `?full=1` — xem `Job.outputsTruncated`. Hỏi MỘT lần lúc job đã dừng, không phải mỗi nhịp.
  return json<Job>(`/jobs/${encodeURIComponent(id)}${full ? '?full=1' : ''}`, { timeoutMs: 10_000 });
}

/**
 * Ask for a job to stop. It stops between photos, not mid-photo, so the one being written finishes.
 * `cancelled: false` means the job had already ended.
 *
 * NGƯỜI GỌI PHẢI XỬ LÝ `cancelled: false`: engine đã kết thúc job trong khi UI còn tưởng đang chạy
 * — bỏ qua là nút Huỷ thành nút chết. Đường đúng là `syncJob()` ngay sau đó rồi áp trạng thái THẬT.
 * Xem `ExportDialog.stop()` và `useStore.cancelExport()`.
 */
export function cancelJob(id: string): Promise<{ cancelled: boolean }> {
  return json(`/jobs/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

/**
 * Hỏi engine trạng thái THẬT của một job — đường đồng bộ lại khi UI nghi mình đang giữ một ảnh
 * chụp cũ.
 *
 * Khác `getJob` ở đúng một điểm, và điểm đó là lý do hàm này tồn tại: 404 KHÔNG ném, mà trả
 * `null`. Engine giữ job trong RAM, nên engine vừa khởi động lại là mọi job cũ biến mất — và
 * một màn hình đang theo dõi job ấy phải hiểu «không còn job này» là MỘT CÂU TRẢ LỜI (job đã
 * dừng, thoát trạng thái chạy đi), chứ không phải một lỗi mạng để thử lại mãi mãi. Mọi lỗi
 * KHÁC vẫn ném: engine tắt là chuyện tạm thời, không được phép bị hiểu thành "job xong rồi".
 */
export async function syncJob(id: string, full = false): Promise<Job | null> {
  try {
    return await getJob(id, full);
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  }
}

/**
 * MỘT LÔ XUẤT DỞ — sổ engine giữ trên đĩa của một lô mà engine chủ đã chết giữa chừng (HM-KT-05 +
 * HM-RT-16). Engine là nơi DUY NHẤT biết tên file thật nên nó giữ sổ; app chỉ hỏi và hiện.
 * `xong` đếm theo luật chạy tiếp (file còn nguyên, giải mã được), nên `conLai` là ĐÚNG số ảnh
 * lượt chạy tiếp sẽ làm.
 */
export interface LoXuatDoDang {
  id: string;
  /** `time.time()` (giây) lúc lô gốc được xếp hàng. */
  batDau: number;
  tong: number;
  xong: number;
  bo: number;
  conLai: number;
  /** `null` = engine tự chọn (~/Desktop). */
  thuMuc: string | null;
  dinhDang: string;
  soKenh: number;
  /** Tên các mục CHƯA xong mà file nguồn / lớp thiết kế không còn ở chỗ cũ (tối đa 20). */
  thieuNguon: string[];
  soThieuNguon: number;
  /** Lô này là lượt chạy tiếp của lô nào (lô chết hai lần). */
  noiTiep?: string;
  daXongTruoc?: number;
  /** HM-KT-21: lô do lệnh `tools/sky_lo.py` gửi (không mở app). Vắng = lô của app. */
  loKhongApp?: { lenh: 'xuat' | 'canh'; vao?: string };
}

/**
 * `GET /jobs/do-dang`. Người gọi PHẢI gate qua cờ `'loXuatBen'` ở `/health.features` — engine
 * cũ trả 404 cho route nó chưa biết.
 */
export function loXuatDoDang(): Promise<{ lo: LoXuatDoDang[] }> {
  return json<{ lo: LoXuatDoDang[] }>('/jobs/do-dang', { timeoutMs: 15_000 });
}

/**
 * Chạy tiếp PHẦN CÒN LẠI của lô bằng đúng params + thiết lập đã đóng băng lúc bấm Xuất. Trả job
 * MỚI (202) như `createJob`; `id: null` = không còn ảnh nào phải làm.
 */
export function chayTiepLoXuat(
  id: string,
): Promise<Omit<Job, 'id'> & { id: string | null; daXongTruoc: number; donDep: number }> {
  return json(`/jobs/do-dang/${encodeURIComponent(id)}/chay-tiep`, {
    method: 'POST',
    timeoutMs: 30_000,
  });
}

/**
 * `GET /lo-khong-app` (HM-KT-21) — đường python + lệnh `tools/sky_lo.py` của engine ĐANG CHẠY, để Config
 * Hub dựng câu lệnh chép sang Terminal (`lib/loKhongApp.ts`). Gate qua cờ `'loKhongApp'` của `/health`.
 */
export function thongTinLoKhongApp(): Promise<{ python: string; lenh: string; coLenh: boolean }> {
  return json('/lo-khong-app', { timeoutMs: 10_000 });
}

/** Bỏ lô: engine dọn chỗ giữ 0 byte + `.part`, GIỮ file đã xuất, xoá sổ. */
export function boLoXuat(id: string): Promise<{ bo: boolean; donDep: number }> {
  return json(`/jobs/do-dang/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

/**
 * Follow a job's progress.
 *
 * WHY THIS IS `fetch` + A STREAM READER AND NOT `EventSource`, WHICH WOULD BE THREE LINES.
 * `EventSource` reconnects automatically whenever the connection closes, and this service CLOSES THE
 * STREAM after it sends its `done` frame. So an EventSource would immediately reopen, get a fresh
 * stream for a finished job, sit there for ever on the 15-second keep-alives, and hold a worker
 * thread per finished export. It also cannot be cancelled cleanly mid-frame. Reading the body
 * ourselves means the loop ends when the job ends, and the AbortSignal genuinely aborts.
 *
 * Returns when the stream ends. Aborting through `signal` resolves rather than throws — a caller
 * navigating away is not an error.
 */
export async function streamJobEvents(
  id: string,
  onEvent: (event: JobEvent) => void,
  signal?: AbortSignal,
): Promise<void> {
  await streamSse(`/jobs/${encodeURIComponent(id)}/events`, (payload) => {
    try {
      onEvent(JSON.parse(payload) as JobEvent);
    } catch {
      /* a malformed frame is not worth killing a running export over */
    }
  }, signal);
}

/* ================================================================================================
 * GỢI Ý LỌC ẢNH (HM-AI-04) — hàng job RIÊNG của engine (`CULL_JOBS`), cùng khuôn `/jobs`.
 * Chỉ gọi khi `/health.features` có `'goiYLoc'`. Kết quả từng ảnh đi trong khung `progress`
 * (`goiY`) và dồn ở `outputs` của `GET /cull/{id}`; `goiY` để `unknown` — `lib/goiYLoc.ts` kiểm.
 * ============================================================================================== */

export interface CullJob {
  id: string;
  state: JobState;
  done: number;
  total: number;
  error: string | null;
  outputs: { path: string; goiY: unknown }[];
  skipped: { name: string; path: string | null; error: string }[];
}

export type CullEvent =
  | { type: 'start'; jobId: string; total: number }
  | { type: 'progress'; jobId: string; done: number; total: number; path: string; goiY?: unknown }
  | { type: 'done'; jobId: string; state: JobState; error: string | null };

export async function startCull(paths: readonly string[]): Promise<CullJob> {
  return json<CullJob>('/cull', { ...postJson({ paths }), timeoutMs: 30_000 });
}

export async function getCull(id: string): Promise<CullJob> {
  return json<CullJob>(`/cull/${encodeURIComponent(id)}`, { timeoutMs: 10_000 });
}

export async function cancelCull(id: string): Promise<{ cancelled: boolean }> {
  return json(`/cull/${encodeURIComponent(id)}`, { method: 'DELETE', timeoutMs: 10_000 });
}

export async function streamCullEvents(
  id: string,
  onEvent: (event: CullEvent) => void,
  signal?: AbortSignal,
): Promise<void> {
  await streamSse(`/cull/${encodeURIComponent(id)}/events`, (payload) => {
    try {
      onEvent(JSON.parse(payload) as CullEvent);
    } catch {
      /* một khung hỏng không đáng dừng cả lô chấm */
    }
  }, signal);
}

/**
 * ĐỌC MỘT LUỒNG SSE CỦA ENGINE — thân chung của mọi đường theo dõi việc dài.
 *
 * Bộ đọc khung mang ba thứ ĐO ĐƯỢC mà chép tay lần thứ hai là mất một trong ba:
 *   1. Khung SSE ngăn nhau bằng DÒNG TRỐNG, và một lượt `read()` 4 KB cắt được một payload JSON
 *      làm đôi. Phần sau dòng trống cuối phải NẰM LẠI trong buffer, không được parse.
 *   2. Khung chỉ có `: keep-alive` KHÔNG có dòng `data:` nào — engine phát nó mỗi 15 giây để giữ
 *      kết nối. Bỏ qua nó tại đây là lý do một ảnh 45 MP chạy một phút không bị nhìn thành «luồng
 *      đã chết».
 *   3. `AbortError` là quyết định của CHÍNH người gọi (đổi màn hình), nên nó RESOLVE chứ không
 *      ném. Mọi lỗi khác vẫn ném.
 *
 * `onFrame` nhận CHUỖI payload chứ không object: mỗi đường gọi có kiểu khung riêng, ép về một kiểu
 * ở đây là dựng một union giả mà mọi bên đọc đều phải kiểm lại.
 */
async function streamSse(
  path: string,
  onFrame: (payload: string) => void,
  signal?: AbortSignal,
): Promise<void> {
  const response = await request(path, {
    headers: { Accept: 'text/event-stream' },
    signal,
  });
  if (!response.body) return;

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      // SSE frames are separated by a blank line. Anything after the last blank line is a partial
      // frame and stays in the buffer — a 4 KB read can split a JSON payload down the middle.
      let cut = buffer.indexOf('\n\n');
      while (cut !== -1) {
        const frame = buffer.slice(0, cut);
        buffer = buffer.slice(cut + 2);
        const payload = frame
          .split('\n')
          .filter((line) => line.startsWith('data:'))
          .map((line) => line.slice(5).trim())
          .join('\n');
        // A frame of only `: keep-alive` has no data line at all, which is exactly how the service
        // holds an idle connection open through a proxy. Skipping it here is why an export that
        // spends a minute on one 45 MP photo does not look like a stream that died.
        if (payload) onFrame(payload);
        cut = buffer.indexOf('\n\n');
      }
    }
  } catch (error) {
    // An abort is the caller's own decision arriving as an exception. Every other error is real.
    if (!(error instanceof DOMException && error.name === 'AbortError')) throw error;
  } finally {
    reader.releaseLock();
  }
}

/* ================================================================================================
 * ⛔ ĐÃ GỠ HẲN — ĐỪNG DỰNG LẠI: khối `/hf/*` (Higgsfield — dịch vụ ngoài, không màn hình nào còn
 * mở; route engine + `engine/server/higgsfield.py` đi cùng) và THƯ VIỆN ẢNH AI (`library*`, cờ
 * `library` của `/health`; lệnh Boss «xoá toàn bộ code, chứ không ẩn»). Gói engine phải được dựng
 * cùng bản app này.
 * ============================================================================================== */

/* ================================================================================================
 * Ô MẪU LUT DỰNG TRÊN MẶT KHÁCH — `POST /lut/thumbs`
 * ============================================================================================== */

/** Trần một lô, PHẢI khớp `lutthumbs.BATCH_MAX` của engine — xin nhiều hơn thì phần dư bị cắt ÊM. */
export const LUT_THUMB_BATCH_MAX = 24;

export interface LutThumbBatch {
  /** id look → WebP đã mã hoá base64. Look nào engine không dựng được thì VẮNG khỏi bảng này. */
  thumbs: Record<string, string>;
  /** Look engine không mở được file `.cube` — người gọi phải rơi về ảnh demo cho đúng những id này. */
  missing: string[];
  /** `false` = lô này cắt GIỮA khung, không cắt quanh mặt. Xem `faceKnown` để biết vì sao. */
  face: boolean;
  /**
   * Engine ĐÃ dò mặt cho ảnh này chưa. Đây mới là cờ quyết định CÓ HỎI LẠI HAY KHÔNG:
   *   `face:false, faceKnown:false`  sổ dò mặt còn rỗng (`/preview` chưa xong) — hỏi lại
   *   `face:false, faceKnown:true`   ảnh này THẬT SỰ không có mặt — đừng hỏi lại nữa
   * Gộp hai ca vào một cờ thì chỉ còn hai đường đều sai: hỏi lại vô hạn cho ảnh không có mặt,
   * hoặc đóng đinh một bảng ô cắt-giữa cho cả phiên.
   */
  faceKnown: boolean;
  size: number;
  amount: number;
  /** Số ô lấy từ đệm RAM của engine (0 tốn). Chỉ để đo, giao diện không đọc. */
  cached: number;
  ms: number;
  /** Kho `.cube` engine ĐANG đọc — đối chiếu khi `missing` dài bất thường (kho dời chỗ?). */
  lutRoot: string | null;
}

/**
 * Ô mẫu LUT dựng trên MẶT của ảnh đang mở, một lô mỗi lời gọi.
 *
 * `cubes` là id kho (`'melanin/Tawny'` — đường dẫn tương đối, KHÔNG đuôi `.cube`, đúng thứ
 * `lutLibrary.ts` gọi là id); chuỗi rỗng `''` là ô «màu gốc».
 *
 * CÓ `signal` VÀ PHẢI CÓ: người dùng cuộn qua ba màn hình trong một giây, và ba lô đang bay cho
 * ba vùng đã trôi khỏi màn hình là ba lượt engine giành CPU với chính khung `/preview` mà họ
 * đang chờ. Đổi ảnh cũng huỷ — kết quả của ảnh cũ không còn chỗ nào để đi.
 *
 * `timeoutMs: 20_000` — lô 24 ô đo được 240–270 ms lạnh (gồm cả giải nén ảnh 45 MP); 20 giây là
 * gấp ~75 lần, tức chỉ chạm tới khi engine thật sự đơ. Không để không hạn: đây là đường TRANG
 * TRÍ, và một lời gọi trang trí treo vĩnh viễn sẽ giữ một ô hàng đợi mãi mãi.
 */
export function lutThumbs(
  path: string,
  cubes: string[],
  size = 96,
  amount = 70,
  signal?: AbortSignal,
): Promise<LutThumbBatch> {
  return json<LutThumbBatch>('/lut/thumbs', {
    ...postJson({ path, cubes: cubes.slice(0, LUT_THUMB_BATCH_MAX), size, amount }),
    signal,
    timeoutMs: 20_000,
  });
}

/**
 * Engine ĐANG CHẠY có route `/lut/thumbs` không.
 *
 * `false` phải đọc là «giữ nguyên bộ ảnh demo nung sẵn», không phải «cứ gọi thử»: engine cũ trả
 * 404 cho route này, và một bảng chọn toàn ô trống trong lúc chờ 404 tệ hơn hẳn một bảng ô demo
 * đúng-nhưng-chung. Cùng khuôn với mọi phép dò cờ `/health` trong file này (`designLayerSupported()`…).
 */
export async function lutThumbsSupported(): Promise<boolean> {
  return (await engineFeatures()).includes('lutThumbs');
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   DÒ TÓC & LÔNG MI + PHỤC HỒI TÓC (nhóm 04 `hair_detection`)
   ══════════════════════════════════════════════════════════════════════════════════════════
   Cùng hình dạng hợp đồng với «Soi vùng» (`reshapeRegion`): engine tô màu sẵn BA mặt nạ mà nhóm
   thật sự dùng (khối tóc · lông mi · tóc con) thành một PNG RGBA khổ ảnh đã render, app chỉ dán.
   Phục hồi tóc THẬT không có hàm ở đây: nó là hai núm `hair_restore.smooth/fullness` đi trong
   `params` của `preview()`/`tile()`/`createJob()` như mọi thanh khác.
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/** `'guard'`: chốt chặn TỰ ĐỘNG của các phép dọn da — chỉ hỏi khi engine khai cờ `maskGuard` trong
 *  `features`; engine cũ trả 400 cho tên lớp lạ. */
export type HairLayerId = 'hair' | 'lash' | 'stray' | 'guard';

/** Trả lời của `GET /hair` — hình dạng phải trùng `retouch.hairrestore.trang_thai()`. */
export interface HairStatus {
  /** Segmenter (mặt nạ tóc) còn trên đĩa — không có nó thì cả ba lớp lẫn phục hồi tóc đều câm. */
  sanSang: boolean;
  phanVung: boolean;
  phanVungFile: string;
  /** EyelashNet còn trên đĩa — thiếu thì chỉ lớp «lông mi» tắt, hai lớp kia vẫn chạy. */
  longMi: boolean;
  longMiFile: string;
  thieu: string[];
  luoiIpd: number;
}

export interface HairLayerInfo {
  ok: boolean;
  /** Phần khung (0..1) mà lớp ấy choán ở alpha > 0,5. */
  area?: number;
  /** Lớp `stray`: số sợi/thành phần dò được. */
  count?: number;
  /** Lớp `lash`: số mắt có matte. */
  eyes?: number;
  /** Vì sao `ok: false`: 'model' (thiếu file) · 'segmenter'. */
  reason?: string;
  file?: string;
}

/** `POST /hair/masks` — ba mặt nạ tô màu sẵn, kèm số đo từng lớp. */
export interface HairMasksResult {
  w: number;
  h: number;
  faces: number;
  ipd?: number;
  /** PNG RGBA base64 — dán thẳng vào data URL là hiện. Ảnh không có mặt ⇒ PNG trong suốt. */
  png: string;
  layers: Partial<Record<HairLayerId, HairLayerInfo>>;
  ms: number;
  coordinate_space: string;
}

export function hairStatus(): Promise<HairStatus> {
  return json<HairStatus>('/hair', { timeoutMs: 5_000 });
}

/**
 * Ba mặt nạ tóc/mi/tóc con cho MỘT ảnh. `params` chỉ dùng cho hình học (crop/xoay) và `maxSize`
 * là `previewNonce` của store — trúng đúng phiên engine của `/preview`, không dựng lại khung.
 * Lần đầu trên một ảnh ~1,3–2,8 s (matte mi + nhánh tóc bay), sau đó trúng memo. Trần 60 s vì
 * một lô xuất đang chạy chiếm cùng worker. Engine cũ ⇒ 404: gọi sau khi `/health.features`
 * có 'hairMasks'.
 */
export function hairMasks(
  path: string,
  params: Record<string, unknown>,
  maxSize: number,
  layers: HairLayerId[],
  signal?: AbortSignal,
): Promise<HairMasksResult> {
  return json<HairMasksResult>('/hair/masks', {
    ...postJson({ path, params, maxSize, layers }),
    signal,
    timeoutMs: 60_000,
  });
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   CHỌN TỪNG ĐỐM
   ══════════════════════════════════════════════════════════════════════════════════════════
   Cùng loại «soi, không ghi file» với `hairMasks` ngay trên, khác ở chỗ trả HÌNH HỌC chứ không
   trả pixel: ứng viên của bộ dò khuyết điểm ở ĐÚNG hệ toạ độ của `params.blemish.spots_off`
   (chuẩn hoá khung CHƯA BIẾN ĐỔI, r theo cạnh dài). Việc tắt một đốm THẬT không có hàm ở đây —
   nó là trường `blemish.spots_off` đi trong `params` của `preview()`/`tile()`/`createJob()`.
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/** Một ứng viên của bộ dò. 'remove' = sẽ bị xoá · 'kept' = bộ dò thấy nhưng LOẠI của nó đang
 *  tắt (nốt ruồi khi «Face Mole Removal» tắt…) · 'off' = người dùng đã tắt đúng đốm này. */
export interface BlemishSpot {
  x: number;
  y: number;
  r: number;
  kind: 'acne' | 'freckle' | 'mole' | 'spot';
  score: number;
  /** Đốm lớn — đi nhánh LaMa của `blemish.remove`. */
  large: boolean;
  face: number;
  /** Lời ENGINE nói về recipe gửi kèm lúc hỏi; app tự tính lại tại chỗ (`lib/chonDom.ts`). */
  state: 'remove' | 'kept' | 'off';
}

/** `POST /blemish/spots` — hình dạng phải trùng `retouch.spotpick.list_for_overlay()`. */
export interface BlemishSpotsResult {
  w: number;
  h: number;
  faces: number;
  spots: BlemishSpot[];
  /** Loại trừ trong recipe gửi kèm mà KHÔNG còn khớp ứng viên nào — phẳng `[x, y, r, …]`. */
  orphans: number[];
  /** Chữ ký của lượt dò — đổi khi bộ dò cho danh sách khác. */
  rev: string;
  ms: number;
  coordinate_space: string;
}

/**
 * Ứng viên đốm của MỘT ảnh. `maxSize` là `previewNonce` của store — trúng đúng phiên engine và
 * memo phân tích của `/preview` (phiên ấm đo 0,2 ms; phiên lạnh 1,0–1,8 s). Trần 60 s vì một lô
 * xuất đang chạy chiếm cùng worker. Engine cũ ⇒ 404: lớp dấu nói ra bằng một dòng, không nổ.
 */
export function blemishSpots(
  path: string,
  params: Record<string, unknown>,
  maxSize: number,
  signal?: AbortSignal,
): Promise<BlemishSpotsResult> {
  return json<BlemishSpotsResult>('/blemish/spots', {
    ...postJson({ path, params, maxSize }),
    signal,
    timeoutMs: 60_000,
  });
}
