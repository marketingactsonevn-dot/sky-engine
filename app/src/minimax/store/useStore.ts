/**
 * STORE OF THE MINIMAX WORKSPACE.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * NO IPC, NO host.ts, NO SIDE EFFECT OUTSIDE STATE
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Modelled on `download/store/useStore.ts` (the store owns the lifecycle, components only read),
 * minus the pump/native parts: every action here only changes state. The services
 * (`modelService`, `generateService`, `historyService`) talk to host.ts and then call THESE
 * ACTIONS, so components draw from state the same way whether a real run or a mock drives it.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * EXCLUSION INVARIANT — First/Last ↔ References (`WS-MINIMAX.md` §1)
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Ở MỌI THỜI ĐIỂM, nhiều nhất MỘT trong hai bên có dữ liệu: (firstFrame/lastFrame) hoặc
 * (references). Giữ ở TẦNG STATE chứ không chỉ ở validation, vì validation chỉ chạy lúc bấm
 * Generate — còn UI thì vẽ liên tục: một khay reference «còn hàng» nằm cạnh ô Start Frame
 * «cũng còn hàng» là hai control cùng hứa một điều không thể cùng đúng. Mỗi mutator đụng một
 * bên đều XOÁ bên kia; gate diễn cả hai chiều.
 *
 * Bất biến này nói về trường ĐANG DÙNG (thứ request đọc). Từ 26/09 đổi tab KHÔNG còn xoá lựa
 * chọn của người dùng: tab đang rời được CẤT vào `nhapF2v`/`nhapReferences` và trả lại khi quay
 * về (xem `setModeTab`). Hai ngăn cất ấy không bao giờ được `requestDraft`/`chupHienTai` đọc.
 *
 * LUẬT SELECTOR (cho component đọc store này): một trường một selector, trả nguyên thuỷ —
 * §I-bis-3, cùng luật với Cut/Download; state ở đây cố ý PHẲNG (genStatus, genPercent… thay vì
 * một object `generation`) để selector nguyên thuỷ là đường tự nhiên chứ không phải kỷ luật.
 */

import { create } from 'zustand';
import type {
  MiniMaxAspect,
  MiniMaxEngineStatus,
  MiniMaxGenerationStatus,
  MiniMaxGenSnapshot,
  MiniMaxHistoryItem,
  MiniMaxLibraryItem,
  MiniMaxMemoryMode,
  MiniMaxMode,
  MiniMaxPackageId,
  MiniMaxPackageState,
  MiniMaxPreset,
  MiniMaxReference,
  MiniMaxReferenceKind,
  MiniMaxRequestDraft,
  MiniMaxUpscaleEngine,
  MiniMaxUpscaleFactor,
  MiniMaxUpscaleItem,
  MiniMaxUpscaleStatus,
} from '../core/types';
// CHỈ KIỂU, không runtime: store không được chạm invoke/listen — cầu IPC duy nhất là host.ts,
// và người gọi host là modelService. Import type bị erase lúc build nên gate «một cửa» vẫn đúng.
import type {
  MiniMaxModelDownloadEvent,
  MiniMaxModelStatus,
  MiniMaxQueue,
  MiniMaxWirePackageState,
} from '../host';
import { ASPECT_SIZES, DEFAULT_ASPECT, DEFAULT_PRESET } from '../core/presets';
import { DEFAULT_UPSCALE_FACTOR } from '../core/upscale';
import { frameCountForSeconds } from '../core/timing';
import { HISTORY_PERSIST_LIMIT, libraryTuNguon, tenFileCuaPath } from '../core/history';

/**
 * TRẠNG THÁI DÂY (đĩa, 5 giá trị của Rust) → MẶT THẺ (7 giá trị của UI). Hai trục cố ý khác
 * nhau: Rust tả CÁI ĐANG NẰM TRÊN ĐĨA, thẻ tả CÁI NGƯỜI DÙNG NÊN LÀM TIẾP.
 *   · `partial` → `paused`: có `.part` mà không có job đang chạy nghĩa là một lượt tải dở
 *     (app tắt giữa chừng, mạng đứt…) — mặt thẻ đúng là «Tạm dừng, bấm Tải tiếp», không phải
 *     «Chưa cài» (nói dối phần đã tải) hay «Đang tải» (không có gì đang chạy).
 *   · `invalid` → `error`: file đủ mặt nhưng sai cỡ/hỏng layout — thẻ phải đòi người dùng
 *     hành động (Retry tải/xác minh lại), không được im lặng như notInstalled.
 * `checking`/`downloading` không có ở trục đĩa: checking là «đang hỏi Rust» (chuyện của phiên),
 * downloading là chuyện của BỘ TẢI — hai nguồn đó đắp lên sau, xem applyModelDownloadEvent.
 */
export function cardStateFromWire(wire: MiniMaxWirePackageState): MiniMaxPackageState {
  switch (wire) {
    case 'installed': return 'ready';
    case 'partial': return 'paused';
    case 'invalid': return 'error';
    case 'verifying': return 'verifying';
    case 'notInstalled': return 'notInstalled';
  }
}

/** History cap — ONE number for both RAM and disk (the 100 most recent successful runs).
    Imported from core/history so the two layers never drift apart. */
export const HISTORY_LIMIT = HISTORY_PERSIST_LIMIT;

/**
 * TAB TRÊN UI — bốn nút: `T2V | F2V | Reference | Upscale` (28/08, phản hồi Đại ca điểm 3+5).
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * ĐIỂM 3 — «Start Frame» + «Start + End» GỘP THÀNH MỘT TAB `f2v`
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Bản trước tách hai tab cho CÙNG một mode engine `i2v`, chỉ vì một tab bày một ô ảnh còn tab
 * kia bày hai. Đại ca gọi tên đúng chỗ sai: người dùng phải chọn tab TRƯỚC khi biết mình có
 * muốn khung cuối hay không, và đổi ý là mất luôn ô đã chọn. Nay một tab `f2v` bao cả hai ca,
 * khung cuối là một CÔNG TẮC bên trong (`wantEndFrame`) — thêm/bỏ một ô, không nhảy tab.
 *
 * ÁNH XẠ XUỐNG ENGINE KHÔNG ĐỔI MỘT CHỮ: `f2v → i2v`, và có `last_frame` hay không vẫn chỉ là
 * một trường của request `i2v` (types.ts §MiniMaxMode). The bridge sees no difference.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * ĐIỂM 5 — `upscale` là TAB KHÔNG CÓ MODE ENGINE
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * h3-metal V1 không có đường upscale, nên `modeForTab('upscale')` trả **null** chứ không trả
 * một mode giả. Null là chữ duy nhất nói đúng sự thật «tab này chưa có đường xuống engine», và
 * nó buộc mọi chỗ đọc phải xử lý ca đó tường minh (tsc đỏ nếu quên) — thay vì để một `'t2v'`
 * bịa lặng lẽ trôi vào `requestDraft` rồi xuống bridge.
 */
export type MiniMaxModeTab = 't2v' | 'f2v' | 'reference' | 'upscale';

/**
 * Tab nào ứng với mode engine nào — một chỗ, cả `setModeTab` lẫn gate cùng đọc.
 * `null` = tab UI thuần, CHƯA nối engine (Upscale).
 */
export function modeForTab(tab: MiniMaxModeTab): MiniMaxMode | null {
  if (tab === 't2v') return 't2v';
  if (tab === 'f2v') return 'i2v';
  if (tab === 'reference') return 'reference';
  return null;
}

/** Tab đang chọn có gửi được xuống engine không — nút Generate hỏi đúng câu này trước tiên. */
export function tabHasEngine(tab: MiniMaxModeTab): boolean {
  return modeForTab(tab) !== null;
}

/** Mode engine nào thì đứng ở tab nào — chiều ngược của `modeForTab`, cho `setMode`/«Use again». */
export function tabForMode(mode: MiniMaxMode): MiniMaxModeTab {
  return mode === 'i2v' ? 'f2v' : mode;
}

export interface MiniMaxStore {
  /* ── Đầu vào sáng tác ─────────────────────────────────────────────────────────────────── */
  mode: MiniMaxMode;
  /**
   * Tab đang chọn trên UI. BẤT BIẾN (gate đóng đinh): `modeForTab(modeTab)` hoặc bằng `mode`,
   * hoặc là `null` — ca null là tab Upscale, nơi `mode` GIỮ NGUYÊN mode engine cuối cùng chứ
   * không bị bẻ thành một giá trị bịa; không có request nào rời khỏi tab đó (Generate mờ).
   */
  modeTab: MiniMaxModeTab;
  prompt: string;
  /** Anchor FL2VA. Khác null là bên references BẮT BUỘC rỗng (bất biến loại trừ). */
  firstFramePath: string | null;
  lastFramePath: string | null;
  /**
   * Công tắc «thêm khung cuối» của tab F2V (điểm 3). Ô End CHỈ có mặt khi cờ này bật.
   * BẤT BIẾN THỨ HAI: `lastFramePath !== null` ⟹ `wantEndFrame === true` — một khung cuối nằm
   * trong state mà công tắc đang tắt là đúng loại dữ liệu ma mà cả file này sinh ra để chặn
   * (ô biến khỏi màn hình, giá trị vẫn đi xuống engine). Tắt công tắc là XOÁ khung cuối.
   */
  wantEndFrame: boolean;
  /* ── Tab UPSCALE (điểm 5; nối đường THẬT 28/08, mũi UPSCALE) ───────────────────────────── */
  /** Video nguồn cần phóng to. Đứng riêng, KHÔNG dùng chung `firstFramePath`: hai thứ khác
      nghĩa nhau (một là khung neo cho sinh video, một là bản gốc cần phóng) — dùng chung là
      chuyển tab một cái là mang lậu dữ liệu của nhau. */
  upscaleSourcePath: string | null;
  upscaleFactor: MiniMaxUpscaleFactor;
  /** Bộ phóng đang chọn (HM-AI-30). Mặc định `lanczos` — AI chỉ bấm được khi Rust báo có model. */
  upscaleEngine: MiniMaxUpscaleEngine;
  /** Năng lực AI do Rust báo (`minimax_upscale_ai_san_sang`): `null` = chưa hỏi/đang hỏi. Hai cờ
      PHẲNG (luật selector): thiếu model và thiếu engine là hai câu khác nhau trên màn hình. */
  upscaleAiCoModel: boolean | null;
  upscaleAiCoEngine: boolean | null;
  /** Khổ + thời lượng + có tiếng của video nguồn, ĐO BẰNG ffprobe qua Rust. `null` = chưa đo
      xong (hoặc chưa chọn file). Mọi con số «sẽ ra bao nhiêu» trên UI dẫn xuất từ đây; không
      có nó thì UI phải im, không được nhân bừa. */
  upscaleSourceWidth: number | null;
  upscaleSourceHeight: number | null;
  upscaleSourceDurationUs: number | null;
  upscaleSourceHasAudio: boolean;
  /** Mã lỗi thô của lượt KHÁM nguồn (SOURCE_NOT_FOUND/PROBE_FAILED) — component dịch. */
  upscaleProbeError: string | null;
  /** Vòng đời lượt phóng to — union RIÊNG với `genStatus`, xem `MiniMaxUpscaleStatus`. */
  upStatus: MiniMaxUpscaleStatus;
  /** 0..100, hoặc `null` = KHÔNG đo được thời lượng nguồn → thanh không xác định. */
  upPercent: number | null;
  /** `speed=` của FFmpeg («2.01x») — chuỗi thô của engine, không phải chữ đã dịch. */
  upSpeed: string | null;
  upOutputPath: string | null;
  /** Khổ RA thật của lượt đang chạy/vừa xong — Rust trả lúc nhận job, không phải UI nhân. */
  upOutputWidth: number | null;
  upOutputHeight: number | null;
  upError: string | null;
  /** Tham chiếu Ref2VA, THỨ TỰ LÀ NGỮ NGHĨA. Khác rỗng là hai anchor trên BẮT BUỘC null. */
  references: MiniMaxReference[];
  /**
   * BẢN NHÁP CẤT CỦA TAB ĐANG VẮNG (26/09). Rời F2V thì bộ ba khung đầu/cuối/công tắc nằm ở
   * đây, rời Reference thì khay nằm ở `nhapReferences`; quay lại là trả về trường đang dùng.
   * Component KHÔNG đọc hai trường này, request càng không — nháp của tab khác không có cửa nào
   * lọt vào một lượt sinh. Chỉ `setModeTab` (và `boDauVaoMat`) ghi vào đây.
   */
  nhapF2v: { firstFramePath: string | null; lastFramePath: string | null; wantEndFrame: boolean };
  nhapReferences: MiniMaxReference[];
  /** TÊN các file đầu vào vừa bị gỡ khỏi bản nháp vì không còn trên đĩa (`boDauVaoMat`) — câu
      báo dưới nút Tạo đọc từ đây. Gán NGUYÊN KHỐI; đổi tab hoặc chọn file mới là xoá. */
  dauVaoMat: string[];
  aspect: MiniMaxAspect;
  durationSec: number;
  preset: MiniMaxPreset;
  memoryMode: MiniMaxMemoryMode;
  /** Chuỗi chữ số hoặc '' = để engine tự random — xem `validateSeed`. */
  seed: string;

  /* ── Trạng thái engine/model (đọc từ Rust ở phase sau; mock đổ vào ở phase này) ────────── */
  engineStatus: MiniMaxEngineStatus;
  /** Hai trường phẳng thay vì Record để selector nguyên thuỷ đọc thẳng từng gói. */
  fl2vaState: MiniMaxPackageState;
  ref2vaState: MiniMaxPackageState;

  /* ── MODEL branch — real data from Rust via host.ts/modelService; FLAT for the same reason as
        gen*: a primitive selector is the natural path. `null` = Rust NOT ASKED YET, not 0 — the
        UI must not draw warnings/sizes invented from a default value. ─────────────────────── */
  /** Real model root from Rust; null = not asked yet (SettingsPanel falls back to the default path
      for DISPLAY only). */
  modelRoot: string | null;
  modelFreeBytes: number | null;
  fl2vaTotalBytes: number | null;
  ref2vaTotalBytes: number | null;
  /** Bytes ALREADY PRESENT and reusable = verified final files + resumable `.part` (the same
      «already present» rule as DownloadEstimate). NOT «installed» — installed comes only from state. */
  fl2vaPresentBytes: number | null;
  ref2vaPresentBytes: number | null;
  /** Cờ license của revision pin từ status — false là bấm DOWNLOAD phải qua cổng license trước,
      không cần đợi một lượt reject để biết. null = chưa hỏi được Rust. */
  modelLicenseAccepted: boolean | null;
  /** Official URLs (model page + licence) that Rust sends with a licence error — the source must be
      shown. The array is ASSIGNED WHOLE (never mutated), so a direct selector stays referentially
      stable. */
  licenseUrls: string[];
  /** Mã lỗi THÔ của thẻ (MODEL_DOWNLOAD_FAILED…) — component dịch qua t(), store giữ mã. */
  fl2vaErrorCode: string | null;
  ref2vaErrorCode: string | null;
  /** Mã lỗi của lượt đổi model root gần nhất (MODEL_ROOT_BUSY…) — hiện ở SettingsPanel. */
  modelRootError: string | null;
  /** Pack waiting for the user to accept its licence — null means no dialog. */
  licensePromptPkg: MiniMaxPackageId | null;

  /* One download job at a time (concurrency = 1), so progress is ONE set of flat fields, not
     one set per pack — `dlPackage` says which pack this set describes. */
  dlPackage: MiniMaxPackageId | null;
  /** 0..100 — đã kẹp sẵn trong action, chỗ vẽ không phải kẹp lại. */
  dlPercent: number;
  dlDownloadedBytes: number;
  dlTotalBytes: number;
  dlFilesDone: number;
  dlFilesTotal: number;
  /** Tốc độ/ETA do modelService ĐẠO HÀM từ hai nhịp progress (Rust không gửi — xem host.ts). */
  dlSpeedBps: number | null;
  dlEtaSec: number | null;

  /* ── Vòng đời một lượt generate — phẳng, tiền tố gen* ──────────────────────────────────── */
  genStatus: MiniMaxGenerationStatus;
  /** 0..100. Chỉ có nghĩa khi đang `generating`/`cancelling`. */
  genPercent: number;
  /** Tên phase từ bridge (`denoise`, `decode`…) — UI dịch qua t(), store giữ mã thô. */
  genPhase: string | null;
  genPreviewPath: string | null;
  genOutputPath: string | null;
  /** Mã/câu lỗi thô của lượt vừa rồi — component dịch, store không giữ chữ đã dịch. */
  genError: string | null;
  /** The REAL seed of the running run: an empty seed box means Rust picks one — history must
      record the real number, not '' (a «random» record cannot be reproduced). */
  genSeed: string | null;
  /**
   * ẢNH CHỤP của lượt ĐANG chạy — đóng băng ở `beginGenerate`, `null` khi không có lượt nào.
   * Bản ghi lịch sử dựng TỪ ĐÂY, không từ state sống (xem `MiniMaxGenSnapshot`): sửa thông số
   * giữa một lượt render 15 phút là việc được phép, ghi một bản ghi sai thì không.
   */
  genSnapshot: MiniMaxGenSnapshot | null;
  /**
   * MỐC BẤM TẠO (ms, `Date.now()`) — `null` khi không có lượt nào chạy. MỘT mốc cho cả
   * workspace: từ 12/09 dải «đang render» (thấy được ở mọi tab) và dòng tiến độ dưới khung xem
   * cùng đọc nó, nên đồng hồ không bao giờ nhân đôi. TRƯỚC ĐÓ mốc là một `useRef` sống trong
   * `PreviewPanel` — một ref thì chỗ thứ hai không đọc được, và một chỗ thứ hai tự đặt mốc
   * riêng sẽ nói «đã chạy 5 giây» cho một lượt đã chạy 10 phút.
   */
  genStartedAt: number | null;
  /**
   * SỔ HÀNG CHỜ (HM-AI-16) — bản sao CHỈ ĐỌC của sổ Rust (`minimax/hangcho.rs`), thay NGUYÊN
   * KHỐI mỗi lần kênh `minimax://queue` phát. Store không tự sửa một mục nào: mọi thay đổi đi
   * qua lệnh Rust rồi về lại đây — một chủ, không hai sổ. `null` = chưa hỏi Rust (ngoài vỏ).
   */
  hangCho: MiniMaxQueue | null;
  /** Whether the H3 model is still in RAM (Fast mode keeps it between runs) — sourced from the
      bridge's `status`/`done` events, NOT inferred by the UI. The Release Memory button follows it. */
  memLoadedRam: boolean;
  /** RAM THẬT bridge đang giữ (byte) — `modelBytes` của event `status`, đo bằng `phys_footprint`
      của tiến trình bridge, KHÔNG phải RSS (mũi H3 28/08: cùng một lượt render, `ps -o rss` nói
      5,8 GB trong khi bộ nhớ thật là 32 GB — buffer Metal không được tính vào resident size).
      0 khi chưa hỏi được hoặc đã thả. Ô «H3 Memory» khoe đúng con số này thay vì hằng «0 GB». */
  memLoadedBytes: number;

  /* ── Lịch sử & thư viện ────────────────────────────────────────────────────────────────── */
  history: MiniMaxHistoryItem[];
  /** Sổ THỨ HAI của Thư viện: các lượt PHÓNG TO đã xong (mũi UPSCALE 28/08). Song song với
      `history` chứ không trộn vào nó — xem `MiniMaxOutputKind` và doc của `MiniMaxHistoryDoc`. */
  upscales: MiniMaxUpscaleItem[];
  /** DẪN XUẤT từ `history` + `upscales` (mới trước cũ). Không có action nào ghi thẳng vào nó. */
  library: MiniMaxLibraryItem[];
  /** Id các bản ghi mà `outputPath` KHÔNG còn trên đĩa (đo bằng `minimax_probe_outputs`) —
      badge «File not found» vẽ từ đây, gán NGUYÊN KHỐI nên selector đọc thẳng vẫn ổn định. */
  missingOutputIds: string[];
  /** Current output folder from Rust — null = not asked yet; SettingsPanel falls back to the
      default path for DISPLAY only (same rule as modelRoot). */
  outputDir: string | null;

  /* ── Actions: đầu vào sáng tác ─────────────────────────────────────────────────────────── */
  setMode: (mode: MiniMaxMode) => void;
  /** Cửa CHÍNH của UI (ModeTabs): đổi tab, tự suy mode engine, CẤT nháp tab cũ và TRẢ nháp tab mới. */
  setModeTab: (tab: MiniMaxModeTab) => void;
  /** Gỡ các đường file đã đo là KHÔNG còn trên đĩa khỏi cả trường đang dùng lẫn nháp cất, và ghi
      tên chúng vào `dauVaoMat` để UI nói ra (service `kiemDauVao` là người gọi). */
  boDauVaoMat: (paths: string[]) => void;
  setPrompt: (prompt: string) => void;
  setFirstFrame: (path: string | null) => void;
  setLastFrame: (path: string | null) => void;
  /** Bật/tắt ô «khung cuối» của F2V. Tắt là XOÁ luôn đường dẫn — xem bất biến ở `wantEndFrame`. */
  setWantEndFrame: (on: boolean) => void;
  /** Chọn/bỏ video nguồn. Đổi nguồn là XOÁ SẠCH số đo cũ — một khổ của file trước đứng cạnh
      tên file sau là con số nói dối nguy hiểm nhất trong cả panel này. */
  setUpscaleSource: (path: string | null) => void;
  setUpscaleFactor: (factor: MiniMaxUpscaleFactor) => void;
  setUpscaleEngine: (engine: MiniMaxUpscaleEngine) => void;
  setUpscaleAiStatus: (coModel: boolean | null, coEngine: boolean | null) => void;
  /** Đổ kết quả ffprobe vào store; `null` = xoá số đo (đang đo lại / khám trượt). */
  setUpscaleProbe: (
    probe: { width: number; height: number; durationUs: number; hasAudio: boolean } | null,
    errorCode?: string | null,
  ) => void;

  /* ── Actions: vòng đời một lượt PHÓNG TO (upscaleService là người gọi ngoài mock/gate) ──── */
  beginUpscale: (outputPath: string, width: number, height: number) => void;
  updateUpscaleProgress: (percent: number | null, speed: string | null) => void;
  requestUpscaleCancel: () => void;
  markUpscaleCancelled: () => void;
  failUpscale: (error: string) => void;
  /** Xong: ghi bản ghi vào sổ `upscales` NGAY TẠI ĐÂY — cùng lẽ «một cửa» với
      `completeGenerate`, để không bao giờ có «file ra mà Thư viện trống». */
  completeUpscale: (item: Omit<MiniMaxUpscaleItem, 'id' | 'createdAt'>) => void;
  resetUpscale: () => void;
  /** «Phóng to cái khác» (quyết định 26/09, TAY-A10): như `resetUpscale` VÀ bỏ nguồn cũ cùng mọi số đo của nó ⇒ phải chọn
      nguồn mới. Giữ hệ số/bộ phóng (thiết lập, không phải nguồn) và sổ Thư viện. «Thử lại»/«Làm lại» vẫn giữ nguồn. */
  phongToKhac: () => void;
  /** Đổ sổ phóng to ĐÃ KIỂM từ đĩa vào store lúc mở workspace. */
  hydrateUpscales: (items: MiniMaxUpscaleItem[]) => void;
  /** Gỡ MỘT bản ghi phóng to (sau Delete Output, hoặc dọn metadata mồ côi). */
  removeUpscaleItem: (id: string) => void;
  addReference: (kind: MiniMaxReferenceKind, displayName: string, path: string) => void;
  removeReference: (id: string) => void;
  /** Kéo một tham chiếu tới vị trí mới — thứ tự là ngữ nghĩa nên phải sắp được. */
  moveReference: (id: string, toIndex: number) => void;
  setAspect: (aspect: MiniMaxAspect) => void;
  setDurationSec: (seconds: number) => void;
  setPreset: (preset: MiniMaxPreset) => void;
  setMemoryMode: (mode: MiniMaxMemoryMode) => void;
  setSeed: (seed: string) => void;

  /* ── Actions: engine/model ─────────────────────────────────────────────────────────────── */
  setEngineStatus: (status: MiniMaxEngineStatus) => void;
  setPackageState: (pkg: MiniMaxPackageId, state: MiniMaxPackageState) => void;

  /* ── Actions: model branch (modelService is the only caller besides gates/mock) ────────── */
  /** Đổ một `minimax_model_status` vào store — KHÔNG đè mặt thẻ của gói đang có job tải sống. */
  applyModelStatus: (status: MiniMaxModelStatus) => void;
  /** Đổ một event `minimax://model-download` + tốc độ/ETA đã đạo hàm ở modelService. */
  applyModelDownloadEvent: (
    evt: MiniMaxModelDownloadEvent,
    speedBps: number | null,
    etaSec: number | null,
  ) => void;
  /** Lỗi từ một lời invoke bị reject (không qua event) — thẻ sang `error` kèm mã thô. */
  setPackageError: (pkg: MiniMaxPackageId, code: string | null) => void;
  /**
   * Gỡ SỔ SÁCH của lượt tải đang nhớ — không đụng mặt thẻ, để `applyModelStatus` ngay sau đó
   * vẽ mặt thẻ TỪ ĐĨA. Chỉ có MỘT chỗ gọi: `modelService.cancelDownload`, sau khi Rust đã xác
   * nhận huỷ (xem chú thích ở đó — nhánh Paused/Failed của Rust không phát event nào).
   */
  clearDownloadJob: () => void;
  setLicensePrompt: (pkg: MiniMaxPackageId | null, urls?: string[]) => void;
  setModelRootError: (code: string | null) => void;

  /* ── Actions: generate lifecycle (generateService is the caller besides mock/gates) ────── */
  /** Trả về chính ẢNH CHỤP vừa đóng băng — `generateService` dựng request từ nó, nên không có
      cửa nào để request và bản ghi lịch sử lệch khổ/khung nhau (xem `MiniMaxGenSnapshot`). */
  beginGenerate: () => MiniMaxGenSnapshot;
  /** Ảnh chụp của state hiện tại — KHÔNG đổi trạng thái (hàng chờ chụp lúc bấm «Thêm vào hàng
      chờ», nút Tạo chụp qua `beginGenerate`; một hàm dựng cho cả hai). */
  chupHienTai: () => MiniMaxGenSnapshot;
  /** Hàng chờ vừa giao một lượt (HM-AI-16): sân khấu nhận nó y như vừa bấm Tạo — cùng thanh %,
      cùng nút Dừng, bản ghi lịch sử viết từ ảnh chụp CỦA MỤC ĐÓ. KHÔNG đụng bản nháp đang soạn. */
  nhanLuotHangCho: (chup: MiniMaxGenSnapshot, startedAt: number) => void;
  setHangCho: (q: MiniMaxQueue | null) => void;
  updateProgress: (percent: number, phase?: string) => void;
  setPreviewPath: (path: string) => void;
  /** Ghi seed thật Rust trả về lúc job được nhận — history đọc từ đây trước, ô seed sau. */
  setGenSeed: (seed: string) => void;
  setMemLoaded: (loaded: boolean, bytes?: number) => void;
  completeGenerate: (outputPath: string) => void;
  requestCancel: () => void;
  markCancelled: () => void;
  failGenerate: (error: string) => void;
  resetGeneration: () => void;

  /* ── Actions: history/library (historyService is the caller besides mock/gates) ───────── */
  clearHistory: () => void;
  /** Đổ lịch sử ĐÃ KIỂM từ đĩa vào store lúc mở workspace — library dựng lại từ cùng nguồn. */
  hydrateHistory: (items: MiniMaxHistoryItem[]) => void;
  /** Gỡ MỘT bản ghi (sau Delete Output, hoặc dọn metadata mồ côi khi file đã mất). */
  removeHistoryItem: (id: string) => void;
  /** Kết quả probe file-còn-trên-đĩa — gán nguyên khối, không mutate. */
  setMissingOutputs: (ids: string[]) => void;
  setOutputDir: (dir: string | null) => void;

  /** Ảnh chụp phẳng cho `validateRequest` — nút Generate hỏi đúng một hàm này. */
  requestDraft: () => MiniMaxRequestDraft;
}

export const useStore = create<MiniMaxStore>((set, get) => ({
  mode: 't2v',
  modeTab: 't2v',
  prompt: '',
  firstFramePath: null,
  lastFramePath: null,
  wantEndFrame: false,
  upscaleSourcePath: null,
  upscaleFactor: DEFAULT_UPSCALE_FACTOR,
  upscaleEngine: 'lanczos',
  upscaleAiCoModel: null,
  upscaleAiCoEngine: null,
  upscaleSourceWidth: null,
  upscaleSourceHeight: null,
  upscaleSourceDurationUs: null,
  upscaleSourceHasAudio: false,
  upscaleProbeError: null,
  upStatus: 'idle',
  upPercent: null,
  upSpeed: null,
  upOutputPath: null,
  upOutputWidth: null,
  upOutputHeight: null,
  upError: null,
  references: [],
  nhapF2v: { firstFramePath: null, lastFramePath: null, wantEndFrame: false },
  nhapReferences: [],
  dauVaoMat: [],
  aspect: DEFAULT_ASPECT,
  durationSec: 10,
  preset: DEFAULT_PRESET,
  memoryMode: 'fast',
  seed: '',

  engineStatus: 'unknown',
  fl2vaState: 'notInstalled',
  ref2vaState: 'notInstalled',

  modelRoot: null,
  modelFreeBytes: null,
  fl2vaTotalBytes: null,
  ref2vaTotalBytes: null,
  fl2vaPresentBytes: null,
  ref2vaPresentBytes: null,
  modelLicenseAccepted: null,
  licenseUrls: [],
  fl2vaErrorCode: null,
  ref2vaErrorCode: null,
  modelRootError: null,
  licensePromptPkg: null,
  dlPackage: null,
  dlPercent: 0,
  dlDownloadedBytes: 0,
  dlTotalBytes: 0,
  dlFilesDone: 0,
  dlFilesTotal: 0,
  dlSpeedBps: null,
  dlEtaSec: null,

  genStatus: 'idle',
  genPercent: 0,
  genPhase: null,
  genPreviewPath: null,
  genOutputPath: null,
  genError: null,
  genSeed: null,
  genSnapshot: null,
  genStartedAt: null,
  hangCho: null,
  memLoadedRam: false,
  memLoadedBytes: 0,

  history: [],
  upscales: [],
  library: [],
  missingOutputIds: [],
  outputDir: null,

  /**
   * Đổi mode = đổi sang ĐÚNG MỘT tab của mode ấy — cùng một đường với `setModeTab` (mock/gate/
   * «Use again» của History không đi qua tab nhưng phải cất/trả nháp y như cú bấm tab). Hai hàm
   * từng giữ hai bản luật dọn riêng; nay một bản.
   */
  setMode: (mode) => get().setModeTab(tabForMode(mode)),

  /**
   * Đổi tab = đổi mode engine tương ứng + CẤT đầu vào của tab đang rời + TRẢ đầu vào của tab tới.
   *
   * VÌ SAO KHÔNG CÒN DỌN (26/09): bản cũ xoá khung đầu/cuối khi rời F2V và xoá khay khi rời
   * Reference — đúng cho bất biến loại trừ, nhưng phạt người dùng chỉ vì bấm sang tab khác để
   * XEM: quay lại là mất ảnh vừa chọn. Nay bất biến vẫn nguyên ở trường ĐANG DÙNG (ngoài F2V hai
   * anchor là null, ngoài Reference khay rỗng — request đọc đúng các trường ấy), còn lựa chọn cũ
   * nằm trong nháp cất, không có đường nào xuống engine.
   *  · Công tắc khung cuối đi CÙNG nháp F2V: tắt ngoài F2V (không ô nào trên màn), bật lại đúng
   *    như lúc rời — cặp «khung cuối ⟹ công tắc bật» được cất và trả nguyên cặp.
   *  · Sang `upscale`: `mode` GIỮ NGUYÊN (`modeForTab` trả null) — bẻ `mode` thành một giá trị
   *    bịa để «cho có» là đúng thứ nói dối mà null sinh ra để tránh. Generate mờ ở tab này.
   *  · Lượt đang chạy không bị ảnh hưởng: request + ảnh chụp đã đóng băng lúc bấm Tạo.
   *  · File trong nháp có thể đã bị xoá ngoài app trong lúc cất — `services/kiemDauVao.ts` đo lại
   *    sau mỗi lần đổi tab và gỡ bằng `boDauVaoMat` (có câu báo), không để engine vấp sau khi nạp model.
   */
  setModeTab: (tab) =>
    set((s) => {
      const mode = modeForTab(tab);
      const nhapF2v =
        s.modeTab === 'f2v'
          ? { firstFramePath: s.firstFramePath, lastFramePath: s.lastFramePath, wantEndFrame: s.wantEndFrame }
          : s.nhapF2v;
      const nhapReferences = s.modeTab === 'reference' ? s.references : s.nhapReferences;
      const vaoF2v = tab === 'f2v';
      return {
        modeTab: tab,
        mode: mode ?? s.mode,
        nhapF2v,
        nhapReferences,
        firstFramePath: vaoF2v ? nhapF2v.firstFramePath : null,
        lastFramePath: vaoF2v ? nhapF2v.lastFramePath : null,
        wantEndFrame: vaoF2v ? nhapF2v.wantEndFrame : false,
        references: tab === 'reference' ? nhapReferences : [],
        dauVaoMat: tab === s.modeTab ? s.dauVaoMat : [],
      };
    }),

  boDauVaoMat: (paths) =>
    set((s) => {
      if (paths.length === 0) return s;
      const giu = (p: string | null) => (p !== null && paths.includes(p) ? null : p);
      const conRef = (refs: MiniMaxReference[]) =>
        refs.some((r) => paths.includes(r.path)) ? refs.filter((r) => !paths.includes(r.path)) : refs;
      return {
        ...s,
        // Công tắc khung cuối GIỮ NGUYÊN: ô trống hiện ra là lời nhắc «chọn lại», không phải lỗi.
        firstFramePath: giu(s.firstFramePath),
        lastFramePath: giu(s.lastFramePath),
        references: conRef(s.references),
        nhapF2v: {
          ...s.nhapF2v,
          firstFramePath: giu(s.nhapF2v.firstFramePath),
          lastFramePath: giu(s.nhapF2v.lastFramePath),
        },
        nhapReferences: conRef(s.nhapReferences),
        dauVaoMat: paths.map(tenFileCuaPath),
      };
    }),

  setPrompt: (prompt) => set({ prompt }),

  // Đặt anchor là XOÁ khay reference (bất biến loại trừ) — chiều ngược nằm ở `addReference`.
  setFirstFrame: (path) =>
    set((s) => ({
      firstFramePath: path,
      references: path !== null ? [] : s.references,
      dauVaoMat: path !== null ? [] : s.dauVaoMat,
    })),

  // Choosing an end frame also turns the switch ON: the only UI path here already went through
  // the switch, but mock/gates/services can call this directly — and an end frame without the
  // switch on is an invisible image slot (see the invariant at `wantEndFrame`).
  setLastFrame: (path) =>
    set((s) => ({
      lastFramePath: path,
      wantEndFrame: path !== null ? true : s.wantEndFrame,
      references: path !== null ? [] : s.references,
      dauVaoMat: path !== null ? [] : s.dauVaoMat,
    })),

  // Tắt công tắc XOÁ đường dẫn khung cuối — nửa kia của bất biến. Không xoá thì người dùng tắt
  // công tắc, thấy ô biến mất, bấm Generate, và engine vẫn nhận `last_frame` của lần trước.
  setWantEndFrame: (on) =>
    set((s) => ({ wantEndFrame: on, lastFramePath: on ? s.lastFramePath : null })),

  // Đổi nguồn XOÁ SẠCH số đo cũ + lỗi cũ + sân khấu của lượt trước. Không xoá thì panel hiện
  // «1344×768 → 2688×1536» bên cạnh tên file MỚI cho tới khi ffprobe trả lời — người dùng đọc
  // con số đó là con số của file mình vừa chọn, và nó không phải.
  setUpscaleSource: (upscaleSourcePath) =>
    set({
      upscaleSourcePath,
      upscaleSourceWidth: null,
      upscaleSourceHeight: null,
      upscaleSourceDurationUs: null,
      upscaleSourceHasAudio: false,
      upscaleProbeError: null,
    }),
  setUpscaleFactor: (upscaleFactor) => set({ upscaleFactor }),
  setUpscaleEngine: (upscaleEngine) => set({ upscaleEngine }),
  // Mất model giữa chừng (Boss xoá trong Config Hub) ⇒ lựa chọn AI rơi về Lanczos NGAY, không để
  // một nút «AI» đã chọn mà bấm là lỗi.
  setUpscaleAiStatus: (upscaleAiCoModel, upscaleAiCoEngine) =>
    set((s) => ({
      upscaleAiCoModel,
      upscaleAiCoEngine,
      upscaleEngine: s.upscaleEngine === 'ai' && (upscaleAiCoModel !== true || upscaleAiCoEngine !== true) ? 'lanczos' : s.upscaleEngine,
    })),

  setUpscaleProbe: (probe, errorCode = null) =>
    set(
      probe === null
        ? {
            upscaleSourceWidth: null,
            upscaleSourceHeight: null,
            upscaleSourceDurationUs: null,
            upscaleSourceHasAudio: false,
            upscaleProbeError: errorCode,
          }
        : {
            upscaleSourceWidth: probe.width,
            upscaleSourceHeight: probe.height,
            upscaleSourceDurationUs: probe.durationUs,
            upscaleSourceHasAudio: probe.hasAudio,
            upscaleProbeError: null,
          },
    ),

  beginUpscale: (upOutputPath, upOutputWidth, upOutputHeight) =>
    set({
      upStatus: 'running',
      // Bắt đầu ở `null` chứ không 0: chưa có dòng `time=` nào về thì phần trăm CHƯA TỒN TẠI,
      // và một thanh nằm ở 0% trông y hệt một app treo (`docs/BAY-FAST-CUT.md` §I-bis mục 11).
      upPercent: null,
      upSpeed: null,
      upOutputPath,
      upOutputWidth,
      upOutputHeight,
      upError: null,
    }),

  // Nuốt im lặng event về muộn sau khi đã chốt — cùng luật với `updateProgress` của generate.
  updateUpscaleProgress: (percent, speed) =>
    set((s) => {
      if (s.upStatus !== 'running' && s.upStatus !== 'cancelling') return s;
      return {
        ...s,
        upPercent: percent === null ? null : Math.max(0, Math.min(100, percent)),
        upSpeed: speed,
      };
    }),

  requestUpscaleCancel: () =>
    set((s) => (s.upStatus === 'running' ? { ...s, upStatus: 'cancelling' } : s)),

  markUpscaleCancelled: () =>
    set((s) =>
      s.upStatus === 'running' || s.upStatus === 'cancelling'
        ? { ...s, upStatus: 'cancelled', upSpeed: null, upPercent: null }
        : s,
    ),

  failUpscale: (upError) => set({ upStatus: 'error', upError, upSpeed: null }),

  completeUpscale: (item) =>
    set((s) => {
      if (s.upStatus !== 'running' && s.upStatus !== 'cancelling') return s;
      const ban_ghi: MiniMaxUpscaleItem = {
        id: crypto.randomUUID(),
        createdAt: new Date().toISOString(),
        ...item,
      };
      const upscales = [ban_ghi, ...s.upscales].slice(0, HISTORY_LIMIT);
      return {
        ...s,
        upStatus: 'completed',
        upPercent: 100,
        upSpeed: null,
        upOutputPath: item.outputPath,
        upscales,
        library: libraryTuNguon(s.history, upscales),
      };
    }),

  resetUpscale: () =>
    set({
      upStatus: 'idle',
      upPercent: null,
      upSpeed: null,
      upOutputPath: null,
      upOutputWidth: null,
      upOutputHeight: null,
      upError: null,
    }),

  phongToKhac: () =>
    set({
      upStatus: 'idle',
      upPercent: null,
      upSpeed: null,
      upOutputPath: null,
      upOutputWidth: null,
      upOutputHeight: null,
      upError: null,
      upscaleSourcePath: null,
      upscaleSourceWidth: null,
      upscaleSourceHeight: null,
      upscaleSourceDurationUs: null,
      upscaleSourceHasAudio: false,
      upscaleProbeError: null,
    }),

  hydrateUpscales: (items) =>
    set((s) => {
      const upscales = items.slice(0, HISTORY_LIMIT);
      return { ...s, upscales, library: libraryTuNguon(s.history, upscales), missingOutputIds: [] };
    }),

  removeUpscaleItem: (id) =>
    set((s) => {
      const upscales = s.upscales.filter((u) => u.id !== id);
      return {
        ...s,
        upscales,
        library: libraryTuNguon(s.history, upscales),
        missingOutputIds: s.missingOutputIds.filter((m) => m !== id),
      };
    }),

  addReference: (kind, displayName, path) =>
    set((s) => ({
      references: [...s.references, { id: crypto.randomUUID(), kind, displayName, path }],
      // Chiều thứ hai của bất biến: có tham chiếu là hai anchor phải trống.
      firstFramePath: null,
      lastFramePath: null,
      dauVaoMat: [],
    })),

  removeReference: (id) =>
    set((s) => ({ references: s.references.filter((r) => r.id !== id) })),

  moveReference: (id, toIndex) =>
    set((s) => {
      const from = s.references.findIndex((r) => r.id === id);
      if (from < 0) return s;
      const dich = Math.max(0, Math.min(toIndex, s.references.length - 1));
      if (dich === from) return s;
      const refs = [...s.references];
      const [ref] = refs.splice(from, 1);
      refs.splice(dich, 0, ref);
      return { ...s, references: refs };
    }),

  setAspect: (aspect) => set({ aspect }),
  setDurationSec: (seconds) => set({ durationSec: seconds }),
  setPreset: (preset) => set({ preset }),
  setMemoryMode: (memoryMode) => set({ memoryMode }),
  setSeed: (seed) => set({ seed }),

  setEngineStatus: (engineStatus) => set({ engineStatus }),

  setPackageState: (pkg, state) =>
    set(pkg === 'fl2va' ? { fl2vaState: state } : { ref2vaState: state }),

  /**
   * Status là ẢNH CHỤP ĐĨA — nó không biết bộ tải đang làm gì, nên gói nào đang mang job sống
   * (`dlPackage`) thì MẶT THẺ giữ nguyên (event của bộ tải mới có quyền đổi); byte tổng/đã-có
   * và đĩa trống thì luôn nhận, vì đó chính là phần đĩa mà status đo đúng nhất.
   * `totalBytes <= 0` quy về null («chưa biết») — 0 GB thật của một gói 144 GB là vô nghĩa,
   * và null mới là giá trị làm diskWarning/UI câm đi thay vì bịa.
   */
  applyModelStatus: (status) =>
    set((s) => {
      const patch: Partial<MiniMaxStore> = {
        modelRoot: status.modelRoot,
        modelFreeBytes: status.freeBytes,
        modelLicenseAccepted: status.licenseAccepted,
        fl2vaTotalBytes: status.fl2va.totalBytes > 0 ? status.fl2va.totalBytes : null,
        ref2vaTotalBytes: status.ref2va.totalBytes > 0 ? status.ref2va.totalBytes : null,
        // «Đã có» = verified final + .part resume được — cùng phép cộng với DownloadEstimate.
        fl2vaPresentBytes: status.fl2va.verifiedBytes + status.fl2va.partialBytes,
        ref2vaPresentBytes: status.ref2va.verifiedBytes + status.ref2va.partialBytes,
      };
      if (s.dlPackage !== 'fl2va') {
        patch.fl2vaState = cardStateFromWire(status.fl2va.state);
        // `invalid` là lỗi CÓ TÊN từ đĩa; các mặt khác dọn mã lỗi cũ để thẻ không đeo lỗi ma.
        patch.fl2vaErrorCode =
          status.fl2va.state === 'invalid' ? (s.fl2vaErrorCode ?? 'MODEL_LAYOUT_INVALID') : null;
      }
      if (s.dlPackage !== 'ref2va') {
        patch.ref2vaState = cardStateFromWire(status.ref2va.state);
        patch.ref2vaErrorCode =
          status.ref2va.state === 'invalid' ? (s.ref2vaErrorCode ?? 'MODEL_LAYOUT_INVALID') : null;
      }
      return { ...s, ...patch };
    }),

  /**
   * Event của BỘ TẢI là nguồn sự thật duy nhất cho mặt thẻ đang tải. Payload là enum tagged
   * của `download.rs::SuKien`: downloading/paused chở progress (tên gói nằm TRONG progress,
   * có thể null ở nhịp đầu — rơi về dlPackage đang nhớ; cả hai cùng null thì nuốt im lặng,
   * một event không địa chỉ không có quyền vẽ lên thẻ nào). Bốn kết cục còn lại chở thẳng gói.
   */
  applyModelDownloadEvent: (evt, speedBps, etaSec) =>
    set((s) => {
      const pkg: MiniMaxPackageId | null =
        evt.state === 'downloading' || evt.state === 'paused'
          ? (evt.progress.package ?? s.dlPackage)
          : evt.package;
      if (pkg === null) return s;
      /** Mặt thẻ + mã lỗi của đúng gói mang event — hai gói là hai cặp trường phẳng. */
      const the = (state: MiniMaxPackageState, errorCode: string | null): Partial<MiniMaxStore> =>
        pkg === 'fl2va'
          ? { fl2vaState: state, fl2vaErrorCode: errorCode }
          : { ref2vaState: state, ref2vaErrorCode: errorCode };
      /** Số đo từ một progress — dùng ở downloading lẫn paused (paused giữ «đứng ở đâu»). */
      const tienDo = (p: { packageDownloaded: number; packageTotal: number; filesDone: number; filesTotal: number }): Partial<MiniMaxStore> => ({
        dlPercent:
          p.packageTotal > 0
            ? Math.max(0, Math.min(100, Math.round((p.packageDownloaded / p.packageTotal) * 100)))
            : s.dlPercent,
        dlDownloadedBytes: p.packageDownloaded,
        dlTotalBytes: p.packageTotal,
        dlFilesDone: p.filesDone,
        dlFilesTotal: p.filesTotal,
      });

      switch (evt.state) {
        case 'downloading':
          return {
            ...s,
            ...the('downloading', null),
            ...tienDo(evt.progress),
            dlPackage: pkg,
            dlSpeedBps: speedBps,
            dlEtaSec: etaSec,
          };
        case 'paused':
          // Giữ nguyên %/byte đã tải (người dùng cần thấy «đứng ở đâu»), chỉ tốc độ/ETA về «—».
          return { ...s, ...the('paused', null), ...tienDo(evt.progress), dlPackage: pkg, dlSpeedBps: null, dlEtaSec: null };
        case 'verifying':
          return { ...s, ...the('verifying', null), dlPackage: pkg, dlSpeedBps: null, dlEtaSec: null };
        case 'installed':
          return {
            ...s,
            ...the('ready', null),
            dlPackage: null,
            dlSpeedBps: null,
            dlEtaSec: null,
            // Đĩa giờ có trọn gói — cập nhật ngay thay vì đợi lượt status kế (modelService vẫn
            // refetch để lấy freeBytes mới, nhưng thẻ không được nhấp nháy số cũ trong lúc chờ).
            ...(pkg === 'fl2va'
              ? { fl2vaPresentBytes: s.fl2vaTotalBytes ?? s.fl2vaPresentBytes }
              : { ref2vaPresentBytes: s.ref2vaTotalBytes ?? s.ref2vaPresentBytes }),
          };
        case 'failed':
          // `.part` còn nguyên bên Rust — Retry sẽ tải tiếp; mã thô để component dịch.
          return {
            ...s,
            ...the('error', evt.error.code || 'DOWNLOAD_FAILED'),
            dlPackage: null,
            dlSpeedBps: null,
            dlEtaSec: null,
          };
        case 'cancelled':
          // Cancel xoá `.downloads/<gói>` bên Rust → tiến độ về 0 là nói thật, không phải reset màu mè.
          return {
            ...s,
            ...the('notInstalled', null),
            dlPackage: null,
            dlPercent: 0,
            dlDownloadedBytes: 0,
            dlTotalBytes: 0,
            dlFilesDone: 0,
            dlFilesTotal: 0,
            dlSpeedBps: null,
            dlEtaSec: null,
          };
      }
    }),

  setPackageError: (pkg, code) =>
    set(
      pkg === 'fl2va'
        ? code === null
          ? { fl2vaErrorCode: null }
          : { fl2vaErrorCode: code, fl2vaState: 'error' }
        : code === null
          ? { ref2vaErrorCode: null }
          : { ref2vaErrorCode: code, ref2vaState: 'error' },
    ),

  /**
   * VÌ SAO PHẢI CÓ (bug săn được 28/08, mũi BUG-A): `applyModelStatus` CỐ Ý không đè mặt thẻ của
   * gói đang mang job tải (`dlPackage`) — event của bộ tải mới có quyền đổi. Luật ấy đúng, cho
   * tới nhánh huỷ mà bộ tải KHÔNG phát event: gói đang Paused/Failed thì worker đã thoát, Rust
   * dọn `.downloads/<gói>` tại chỗ, và `dlPackage` không ai gỡ. Kết quả đo được: sân đĩa trống
   * trơn mà thẻ vẫn khoe «Tạm dừng», nút «Tải tiếp» vẫn mời nối tiếp một thứ không còn.
   * Huỷ xong thì không còn job nào cả — gỡ sổ để ĐĨA lại là thẩm quyền cuối, đúng luật số một
   * của `models.rs`.
   */
  clearDownloadJob: () =>
    set({ dlPackage: null, dlPercent: 0, dlDownloadedBytes: 0, dlTotalBytes: 0, dlFilesDone: 0, dlFilesTotal: 0, dlSpeedBps: null, dlEtaSec: null }),

  setLicensePrompt: (licensePromptPkg, urls) =>
    set((s) => ({
      ...s,
      licensePromptPkg,
      // Đóng lời mời thì GIỮ urls cũ (vô hại, tránh render thừa); mở mới thì nhận bộ Rust gửi.
      licenseUrls: licensePromptPkg === null ? s.licenseUrls : (urls ?? s.licenseUrls),
    })),

  setModelRootError: (modelRootError) => set({ modelRootError }),

  /**
   * BẤM TẠO — đổi trạng thái VÀ ĐÓNG BĂNG ẢNH CHỤP của lượt (12/09, lỗi dữ liệu ở
   * `completeGenerate`). Đây là khoảnh khắc DUY NHẤT trong cả vòng đời mà thông số của lượt
   * được đọc từ state sống; từ đây tới lúc có kết cục, request và bản ghi đều đọc ảnh chụp.
   * Mốc thời gian đi cùng ảnh chụp vì nó là cùng một khoảnh khắc — hai trường tách rời dễ
   * lệch nhau đúng lúc ai đó thêm một cửa gọi thứ tư.
   */
  chupHienTai: () => {
    const s = get();
    const size = ASPECT_SIZES[s.aspect];
    const chup: MiniMaxGenSnapshot = {
      mode: s.mode,
      prompt: s.prompt,
      width: size.width,
      height: size.height,
      frames: frameCountForSeconds(s.durationSec),
      preset: s.preset,
      memoryMode: s.memoryMode,
      // NAME only, no path — the snapshot flows straight into the record written to disk.
      firstFrameName: s.firstFramePath === null ? null : tenFileCuaPath(s.firstFramePath),
      lastFrameName: s.lastFramePath === null ? null : tenFileCuaPath(s.lastFramePath),
      references: s.references.map((r) => ({ kind: r.kind, displayName: r.displayName })),
    };
    return chup;
  },

  beginGenerate: () => {
    const chup = get().chupHienTai();
    set({
      genStatus: 'generating',
      genPercent: 0,
      genPhase: null,
      genPreviewPath: null,
      genOutputPath: null,
      genError: null,
      genSeed: null,
      genSnapshot: chup,
      genStartedAt: Date.now(),
    });
    return chup;
  },

  nhanLuotHangCho: (chup, startedAt) =>
    set({
      genStatus: 'generating',
      genPercent: 0,
      genPhase: null,
      genPreviewPath: null,
      genOutputPath: null,
      genError: null,
      genSeed: null,
      genSnapshot: chup,
      genStartedAt: startedAt,
    }),

  setHangCho: (hangCho) => set({ hangCho }),

  setGenSeed: (genSeed) => set({ genSeed }),
  // `bytes` không truyền = giữ nguyên con số cũ (nút Release đặt cờ trước, event `status`
  // mang số thật về sau); thả RAM thì gọi kèm 0.
  setMemLoaded: (memLoadedRam, bytes) =>
    set((s) => ({ memLoadedRam, memLoadedBytes: bytes === undefined ? s.memLoadedBytes : bytes })),

  /**
   * Chỉ nhận progress khi còn đang chạy/đang huỷ — event về muộn sau khi done/huỷ là chuyện
   * có thật ở mọi pipeline async (bài học patch-sau-huỷ của Download), nuốt im lặng là đúng.
   */
  updateProgress: (percent, phase) =>
    set((s) => {
      if (s.genStatus !== 'generating' && s.genStatus !== 'cancelling') return s;
      return {
        ...s,
        genPercent: Math.max(0, Math.min(100, percent)),
        genPhase: phase ?? s.genPhase,
      };
    }),

  setPreviewPath: (path) =>
    set((s) => (s.genStatus === 'generating' || s.genStatus === 'cancelling' ? { ...s, genPreviewPath: path } : s)),

  /**
   * Kết thúc thành công GHI LỊCH SỬ NGAY TẠI ĐÂY — một cửa duy nhất, để không bao giờ có
   * «video ra mà history trống» vì một call site quên gọi bước hai.
   *
   * BẢN GHI DỰNG TỪ ẢNH CHỤP LÚC BẤM, KHÔNG TỪ STATE SỐNG (sửa 12/09 — xem `MiniMaxGenSnapshot`).
   * Ảnh chụp có thể VẮNG: mock và hai gate đẩy thẳng `genStatus` rồi gọi hàm này mà không qua
   * `beginGenerate`, và event là dữ liệu ngoài nên luôn phải có đường lui. Vắng thì rơi về state
   * sống ĐÚNG NHƯ CŨ — cùng khuôn `chup?.x ?? …` mà `upscaleService` đã dùng từ 28/08.
   * Riêng `seed` KHÔNG vào ảnh chụp: seed thật do Rust bốc và về SAU lúc bấm (`setGenSeed`),
   * nên luật cũ giữ nguyên — seed engine trả đứng trước ô người gõ.
   */
  completeGenerate: (outputPath) =>
    set((s) => {
      if (s.genStatus !== 'generating' && s.genStatus !== 'cancelling') return s;
      const chup = s.genSnapshot;
      const firstName = chup !== null
        ? chup.firstFrameName
        : s.firstFramePath === null ? null : tenFileCuaPath(s.firstFramePath);
      const lastName = chup !== null
        ? chup.lastFrameName
        : s.lastFramePath === null ? null : tenFileCuaPath(s.lastFramePath);
      const item: MiniMaxHistoryItem = {
        id: crypto.randomUUID(),
        createdAt: new Date().toISOString(),
        mode: chup?.mode ?? s.mode,
        prompt: chup?.prompt ?? s.prompt,
        outputPath,
        // `ASPECT_SIZES`/`frameCountForSeconds` chỉ còn chạy ở ĐƯỜNG LUI: có ảnh chụp thì con số
        // đã được tính đúng một lần ở `beginGenerate` và đã đi xuống engine cùng bộ ấy.
        width: chup?.width ?? ASPECT_SIZES[s.aspect].width,
        height: chup?.height ?? ASPECT_SIZES[s.aspect].height,
        frames: chup?.frames ?? frameCountForSeconds(s.durationSec),
        fps: 24,
        // The run's REAL seed (Rust picks one when the box is empty) wins over what was typed —
        // a history record must be reproducible, and '' is not.
        seed: s.genSeed ?? s.seed,
        preset: chup?.preset ?? s.preset,
        memoryMode: chup?.memoryMode ?? s.memoryMode,
        // Anchors keep only the display NAME (a private path is never persisted to file).
        ...(firstName !== null ? { firstFrameName: firstName } : {}),
        ...(lastName !== null ? { lastFrameName: lastName } : {}),
        // Only kind + displayName — raw reference media is never persisted into the record.
        references: chup?.references ?? s.references.map((r) => ({ kind: r.kind, displayName: r.displayName })),
      };
      const history = [item, ...s.history].slice(0, HISTORY_LIMIT);
      return {
        ...s,
        genStatus: 'completed',
        genPercent: 100,
        genOutputPath: outputPath,
        // Lượt đã có kết cục ⇒ DỌN ảnh chụp và mốc. Để lại là lượt mock/gate kế tiếp gọi
        // `completeGenerate` mà không qua `beginGenerate` sẽ ăn phải ảnh chụp của đời trước —
        // đúng kiểu bẫy «job đời trước» mà `requestDangChay` sinh ra để chặn.
        genSnapshot: null,
        genStartedAt: null,
        history,
        // Library dựng lại từ CÙNG nguồn — không nuôi một sổ thứ ba (video mới chắc chắn còn
        // trên đĩa). Sổ phóng to đi kèm để thứ tự «mới trước cũ» đúng trên cả lưới trộn.
        library: libraryTuNguon(history, s.upscales),
      };
    }),

  // Cancel is a PROCESS (three tiers): the button only reaches 'cancelling'; the bridge's
  // confirmation (a later phase) reaches 'cancelled' through `markCancelled`. Cancel while idle is
  // a no-op.
  requestCancel: () =>
    set((s) => (s.genStatus === 'generating' ? { ...s, genStatus: 'cancelling' } : s)),

  // Ba cửa kết cục (cancelled · error · reset) DỌN ảnh chụp + mốc y như cửa `done` ở trên —
  // `upscaleService` dọn `anhChupLuot` ở cả ba nhánh từ 28/08, cùng một lý do.
  markCancelled: () =>
    set((s) =>
      s.genStatus === 'cancelling' || s.genStatus === 'generating'
        ? { ...s, genStatus: 'cancelled', genPhase: null, genSnapshot: null, genStartedAt: null }
        : s,
    ),

  failGenerate: (error) =>
    set({ genStatus: 'error', genError: error, genPhase: null, genSnapshot: null, genStartedAt: null }),

  resetGeneration: () =>
    set({
      genStatus: 'idle',
      genPercent: 0,
      genPhase: null,
      genPreviewPath: null,
      genOutputPath: null,
      genError: null,
      genSeed: null,
      genSnapshot: null,
      genStartedAt: null,
      // memLoadedRam STAYS: clearing the stage does not free RAM — that is the Release Memory
      // button's job, and the two must not be coupled.
    }),

  // «Xoá lịch sử» dọn CẢ HAI sổ: một nút mang nghĩa «dọn sạch Thư viện» mà để lại các bản
  // phóng to là một lời hứa thực hiện được một nửa.
  clearHistory: () => set({ history: [], upscales: [], library: [], missingOutputIds: [] }),

  hydrateHistory: (items) =>
    set((s) => {
      const history = items.slice(0, HISTORY_LIMIT);
      return {
        ...s,
        history,
        library: libraryTuNguon(history, s.upscales),
        // Danh sách mất/còn thuộc về LƯỢT PROBE của bộ bản ghi cũ — đổi bộ là đo lại từ đầu.
        missingOutputIds: [],
      };
    }),

  removeHistoryItem: (id) =>
    set((s) => {
      const history = s.history.filter((h) => h.id !== id);
      return {
        ...s,
        history,
        library: libraryTuNguon(history, s.upscales),
        missingOutputIds: s.missingOutputIds.filter((m) => m !== id),
      };
    }),

  setMissingOutputs: (missingOutputIds) => set({ missingOutputIds }),
  setOutputDir: (outputDir) => set({ outputDir }),

  requestDraft: () => {
    const s = get();
    const size = ASPECT_SIZES[s.aspect];
    return {
      mode: s.mode,
      prompt: s.prompt,
      firstFramePath: s.firstFramePath,
      lastFramePath: s.lastFramePath,
      references: s.references,
      width: size.width,
      height: size.height,
      durationSec: s.durationSec,
      seed: s.seed,
    };
  },
}));
