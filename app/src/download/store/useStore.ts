/**
 * STORE CỦA WORKSPACE DOWNLOAD — hàng đợi, thiết lập, và bộ điều phối 3 làn.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * BỘ ĐIỀU PHỐI SỐNG Ở ĐÂY, KHÔNG SỐNG TRONG COMPONENT
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Một lượt tải sống lâu hơn bất kỳ component nào (người dùng có thể gập panel, danh sách cuộn dòng
 * ra khỏi màn hình), nên vòng đời của nó phải treo vào module chứ không vào cây React — đúng lẽ
 * `mediaExportService` của Cut giữ `activeBatch` ở cấp module. Ở đây gọn hơn một bậc: hàng đợi là
 * state của store, còn hai «bơm» (`probePump`, `downloadPump`) là hàm module đọc store qua
 * `getState()`.
 *
 * LUẬT CẬP NHẬT ITEM: mọi lần sửa một mục đi qua `patchItem` — nó thay ĐÚNG MỘT phần tử của mảng
 * và giữ nguyên tham chiếu các phần tử còn lại, để `QueueItemRow` (React.memo) chỉ vẽ lại dòng có
 * thay đổi. 3 mục × 10 event/giây mà vẽ lại cả danh sách 50 dòng là cuộn giật.
 *
 * LUẬT SELECTOR (cho component đọc store này): một trường một selector — §I-bis-3.
 */

import { create } from 'zustand';
import {
  ACTIVE_STATES,
  DEFAULT_SETTINGS,
  MAX_CONCURRENT_DOWNLOADS,
  PROBE_CU_SAU_MS,
  type CookieBrowser,
  type DownloadSettings,
  type ProbeFormat,
  type ProbeResult,
  type QueueItem,
  type TaiLaiChon,
} from '../core/types';
import { isAudioOnlyFormat } from '../core/formatKind';
import { chonCuaMuc, nhanChon } from '../core/nhanChon';
import { canonicalKey, isLoneUrl, parseUrls } from '../core/parseUrls';
import { sourceOf, sourceOfExtractor } from '../core/sources';
import {
  explainDownloadError,
  isCookieReadFailure,
  isTransientDownloadError,
  OUTPUT_DIR_DENIED,
  OUTPUT_DIR_FULL,
  OUTPUT_DIR_GONE,
  OUTPUT_DIR_READONLY,
  PLAYLIST_REFUSAL,
} from '../core/explainError';
import { buildDownloadArgs, buildProbeArgs } from '../engine/ytdlpArgs';
import { stateForStage } from '../core/stage';
import { warningLines } from '../core/logLines';
import { redactLines } from '../../lib/redact';
import {
  clearDownloadHistory,
  loadDownloadHistory,
  recordDownload,
  type DownloadHistoryEntry,
} from '../services/historyService';
import * as native from '../engine/native';

/** At most 3 probes in parallel. The same number as downloads, but two separate lanes. */
const MAX_CONCURRENT_PROBES = 3;

export interface DownloadStore {
  items: QueueItem[];
  /** Mục đang chọn — nhóm «Định dạng» ở cột phải đọc mục này. */
  selectedId: string | null;
  /** Thiết lập CHUNG. Mục đang chạy giữ bản chụp riêng trong `item.settings`. */
  settings: DownloadSettings;
  /** Công tắc gợi ý clipboard (Control Center), mặc định BẬT. */
  clipboardSuggest: boolean;
  /** Link đang được gợi ý thêm từ clipboard — `null` là không có gì để hỏi. */
  suggestion: string | null;
  /** Trạng thái yt-dlp cho chip cạnh wordmark. `null` = chưa hỏi xong. */
  ytdlp: native.YtdlpStatus | null;
  /**
   * id đang đứng CHỜ một làn tải (đã bấm tải, chưa tới lượt vì trần 3 mục song song).
   *
   * Nằm trong state chứ không trong một mảng module, vì chip «ĐANG CHỜ» của từng dòng phải vẽ lại
   * đúng lúc mục vào/ra hàng — một mảng ngoài store đổi mà không ai được báo là một chip nói dối.
   */
  waitingIds: string[];
  /**
   * «TẢI TẤT CẢ» đã được bấm và chưa bị DỪNG: mục nào probe xong cũng tự vào hàng tải. Không có
   * cờ này thì bấm TẢI TẤT CẢ trong lúc 5 link còn đang probe chỉ tải được mấy link đã xong —
   * người dùng phải bấm lại, và không ai hiểu vì sao.
   */
  batchArmed: boolean;
  /** Lịch sử tải gần đây (DL-12) — đọc từ đĩa lúc `initNative`, tối đa `HISTORY_LIMIT` mục. */
  history: DownloadHistoryEntry[];
  /**
   * TRÌNH DUYỆT MÀ APP VỪA ĐỌC COOKIE KHÔNG NỔI, trong đời phiên này. `null` = chưa gặp.
   *
   * BẰNG CHỨNG ĐO ĐƯỢC, không phải phép đoán: chỉ đặt sau khi chính yt-dlp trả một lỗi đọc cookie
   * thật — nên cụm cài đặt cảnh báo được «Firefox trên máy này đọc không ra» mà app KHÔNG phải dò
   * trình duyệt nào đã cài (không lệnh native, không chạm thư mục hồ sơ trình duyệt).
   *
   * KHÔNG LƯU XUỐNG ĐĨA: cài trình duyệt tối nay thì sáng mai app phải quên chuyện cũ.
   */
  cookieUnreadable: CookieBrowser | null;

  addUrls: (text: string) => { added: number; duplicates: number };
  /** Xoá sạch lịch sử tải — file trên đĩa KHÔNG bị đụng. */
  clearHistory: () => void;
  removeItem: (id: string) => void;
  clearDone: () => void;
  select: (id: string | null) => void;
  setSettings: (patch: Partial<DownloadSettings>) => void;
  setClipboardSuggest: (on: boolean) => void;
  setItemFormat: (id: string, formatId: string | undefined) => void;

  startAll: () => void;
  startItem: (id: string) => void;
  cancelItem: (id: string) => void;
  stopAll: () => void;

  acceptSuggestion: () => void;
  dismissSuggestion: () => void;
  checkClipboard: () => Promise<void>;
  /**
   * DÁN CHỦ ĐỘNG — đọc clipboard NGAY LÚC BẤM và thêm thẳng.
   *
   * KHÁC HẲN `checkClipboard` (đường TỰ ĐỘNG khi cửa sổ vừa focus — chỉ HỎI, có nhiều nhánh `return`
   * sớm KHÔNG xoá `suggestion` cũ, và nhả ngay khi người dùng tắt gợi ý tự động). Đi vòng qua nó thì
   * bấm dán với clipboard là văn bản vẫn thêm cái link của mười phút trước, và tắt gợi ý tự động vô
   * hiệu hoá luôn lệnh tay. Hàm này trả kết quả của CHÍNH lần đọc đó, để nơi gọi nói đúng câu.
   */
  danTuClipboard: () => Promise<'da-them' | 'trung' | 'khong-co-link' | 'khong-doc-duoc'>;

  refreshYtdlp: () => Promise<void>;
  initNative: () => void;

  /**
   * TẢI LẠI một mục ĐÃ XONG với bộ chọn khác (DL-02). Trả `true` khi lượt mới được mở; `false` khi
   * mục không ở `done` — đó là cửa chống bấm đúp: cú gọi đầu đổi trạng thái ĐỒNG BỘ, cú thứ hai thấy
   * mục không còn `done` thì thôi.
   *
   *   · CÙNG DÒNG, LƯỢT MỚI: attempt ID mới (`moLuot` trong `runItem`), bản chụp thiết lập
   *     riêng (= thiết lập chung ⊕ `chon`), tiến độ/log của riêng lượt này.
   *   · FILE CŨ KHÔNG BỊ ĐỤNG: đường dẫn vào `lanTruoc`; lịch sử đã ghi lúc done vẫn nguyên.
   *   · Audio ↔ Video: `formatId` chỉ-tiếng bị xoá khi chuyển sang Video (và ngược lại, format
   *     có hình bị xoá khi chuyển sang chỉ-tiếng) — không thì `-f 140` tải về một file câm.
   *   · Bảng format cũ hơn `PROBE_CU_SAU_MS` (hoặc chưa có) ⇒ về `queued` để probe lại, rồi TỰ
   *     vào hàng (`armedRetries`) — không bắt người dùng bấm lần hai.
   *   · Đi qua cùng `enqueue`/`downloadPump`/retry/cancel như mọi mục.
   */
  redownloadItem: (id: string, chon: TaiLaiChon) => boolean;
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   SỔ MODULE — thứ không thuộc về render nên không nằm trong state
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/** Thư mục tạm của từng LƯỢT CHẠY — cần cho huỷ, không phải thứ UI vẽ. Khoá là `attemptId`. */
const tempDirs = new Map<string, string>();

/* ══════════════════════════════════════════════════════════════════════════════════════════
   MỘT DÒNG, NHIỀU LƯỢT CHẠY — «lượt hiện hành»
   ══════════════════════════════════════════════════════════════════════════════════════════
   Khoá mọi thứ của một lượt tải bằng `item.id` (lời gọi native, sổ thư mục tạm, sổ child Rust, tên
   thư mục `task-<id>`) thì **Huỷ rồi Thử lại** cho hai lượt cùng một danh tính: kết quả muộn của
   lượt A ghi đè dòng của lượt B, `cleanupTemp` của A xoá thư mục B đang ghi, `cancelDownload` của
   A giết child của B.

   LỜI GIẢI Ở JS: `download.rs` khoá theo một CHUỖI BẤT KỲ (`admit`/`cancelled`/`temp_dirs` nhận
   `task_id` do JS đặt) — JS phát cho mỗi lượt một chuỗi riêng là ba sổ bên Rust tự tách đúng lượt.

   `itemId` = DÒNG trong danh sách (thứ UI vẽ, thứ người dùng thấy).
   `attemptId` = MỘT LƯỢT CHẠY của dòng ấy (`<itemId>#<n>`). Native, thư mục tạm, tiến độ, kết
   quả và huỷ đều thuộc về attempt. Chỉ attempt ĐANG HIỆN HÀNH mới được sửa dòng.
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/** `itemId` → `attemptId` đang hiện hành. Vắng mặt = dòng không có lượt nào đang chạy. */
const luotHienTai = new Map<string, string>();
let soLuot = 0;

/** Mở một lượt mới cho dòng `id` và biến nó thành lượt hiện hành. */
function moLuot(id: string): string {
  soLuot += 1;
  const attemptId = `${id}#${soLuot}`;
  luotHienTai.set(id, attemptId);
  return attemptId;
}

/** Lượt này còn là chủ của dòng không — hỏi TRƯỚC MỌI lần chạm state sau một `await`. */
function laLuot(id: string, attemptId: string): boolean {
  return luotHienTai.get(id) === attemptId;
}

/** Đóng sổ lượt — chỉ khi nó còn là chủ, để không xoá nhầm sổ của lượt sau. */
function dongLuot(id: string, attemptId: string): void {
  if (luotHienTai.get(id) === attemptId) luotHienTai.delete(id);
}

/** `<itemId>#<n>` → `<itemId>`. Sự kiện tiến độ từ Rust mang attemptId. */
function dongCuaLuot(attemptId: string): string {
  const i = attemptId.lastIndexOf('#');
  return i < 0 ? attemptId : attemptId.slice(0, i);
}

/** Giãn cách giữa hai lượt TỰ thử lại — 5s đủ cho WAF theo đợt của TikTok đổi ý. */
const RETRY_DELAY_MS = 5_000;

/**
 * Sổ hẹn giờ retry đang chờ nổ — Dừng/Huỷ/Xoá phải RÚT ĐƯỢC NGÒI. Không có sổ này thì một mục
 * «tự thử lại» sống sót qua cú Dừng sẽ tự lao vào tải 5 giây sau — đúng thứ người vừa bấm Dừng
 * không ngờ tới (cùng hazard với `armedRetries`, xem chú thích ở `stopAll`).
 */
const retryTimers = new Map<string, number>();

function clearRetryTimer(id: string): void {
  const timer = retryTimers.get(id);
  if (timer === undefined) return;
  window.clearTimeout(timer);
  retryTimers.delete(id);
}

/** Khoá của những gợi ý clipboard đã bị «Bỏ qua» — đừng hỏi lại cùng một link mỗi lần focus. */
const dismissedSuggestions = new Set<string>();

/** `--ffmpeg-location`, hỏi Rust một lần lúc `initNative`. */
let ffmpegPath: string | null = null;

let nativeInitialized = false;

export const useStore = create<DownloadStore>((set, get) => ({
  items: [],
  selectedId: null,
  settings: { ...DEFAULT_SETTINGS },
  clipboardSuggest: true,
  suggestion: null,
  ytdlp: null,
  waitingIds: [],
  batchArmed: false,
  history: [],
  cookieUnreadable: null,

  clearHistory: () => {
    set({ history: [] });
    void clearDownloadHistory();
  },

  addUrls: (text) => {
    const { items } = get();
    const { urls, duplicates } = parseUrls(text, items.map((i) => i.url));
    if (urls.length > 0) {
      const fresh: QueueItem[] = urls.map((url) => ({
        id: crypto.randomUUID(),
        url,
        source: sourceOf(url),
        state: 'queued',
        percent: null,
        settings: null,
      }));
      set({ items: [...items, ...fresh], suggestion: null });
      probePump();
    }
    return { added: urls.length, duplicates };
  },

  removeItem: (id) => {
    const item = get().items.find((i) => i.id === id);
    // Mục đang TẢI phải HUỶ trước rồi mới xoá được — nút X của dòng đang chạy chính là nút huỷ.
    // Mục đang PROBE thì xoá thẳng được: giết lượt probe rồi rút dòng, không bắt ai chờ một trang
    // chậm trả lời mới được đổi ý.
    if (!item) return;
    if (item.state === 'downloading' || item.state === 'merging') return;
    const luot = luotHienTai.get(id);
    if (item.state === 'probing' && luot) {
      void native.cancelDownload(`probe:${luot}`, null).catch(() => undefined);
    }
    unqueue(id);
    armedRetries.delete(id);
    clearRetryTimer(id);
    if (luot) tempDirs.delete(luot);
    luotHienTai.delete(id);
    set((s) => ({
      items: s.items.filter((i) => i.id !== id),
      selectedId: s.selectedId === id ? null : s.selectedId,
    }));
  },

  /** «Clear list» — `done` items only. Failed/cancelled items have their own X on each row. */
  clearDone: () => {
    set((s) => ({
      items: s.items.filter((i) => i.state !== 'done'),
      selectedId: s.items.find((i) => i.id === s.selectedId)?.state === 'done' ? null : s.selectedId,
    }));
  },

  select: (id) => set({ selectedId: id }),

  setSettings: (patch) => set((s) => ({ settings: { ...s.settings, ...patch } })),

  setClipboardSuggest: (on) => set({ clipboardSuggest: on, suggestion: on ? get().suggestion : null }),

  setItemFormat: (id, formatId) => patchItem(id, { formatId }),

  redownloadItem: (id, chon) => {
    const item = get().items.find((i) => i.id === id);
    if (!item || item.state !== 'done') return false;

    /* Nhãn chất lượng của LƯỢT VỪA XONG — cùng luật đọc với chip trên dòng (`qualityLabel`): format
       chỉ tay > bản chụp. Ghi thành chữ ngay ở đây vì bản chụp sắp bị thay. */
    const cu = item.settings;
    const nhanCu = nhanChon(item.formatId, cu?.quality ?? 'best', cu?.audioFormat ?? 'mp3');
    const lanTruoc = item.outputPath ? { outputPath: item.outputPath, nhan: nhanCu } : item.lanTruoc;

    /* formatId chỉ giữ khi nó CÙNG LOẠI với đầu ra mới: sang Video mà giữ #140 (m4a) là tải file
       câm; sang chỉ-tiếng mà giữ #22 (mp4) là ép `-x` lên một luồng hình. */
    const f = item.formats?.find((x) => x.formatId === item.formatId);
    const formatCungLoai = f !== undefined && (chon.quality === 'audio') === isAudioOnlyFormat(f);
    const formatId = formatCungLoai ? item.formatId : undefined;

    const cu30 = item.probedAt === undefined || Date.now() - item.probedAt > PROBE_CU_SAU_MS;
    const probeLai = item.formats === undefined || cu30;

    patchItem(id, {
      state: probeLai ? 'queued' : 'ready',
      percent: null,
      error: undefined,
      downloadedBytes: undefined,
      speedBytesPerSec: undefined,
      etaSec: undefined,
      outputPath: undefined,
      skippedExisting: undefined,
      settings: null,
      logTail: undefined,
      stage: undefined,
      retryCount: undefined,
      cookieFallback: undefined,
      formatId,
      taiLai: { ...chon },
      lanTruoc,
    });
    clearRetryTimer(id);
    if (probeLai) {
      // Sau probe thì tự vào hàng — cùng cửa với «Thử lại» của mục lỗi ngay ở probe.
      armedRetries.add(id);
      probePump();
    } else {
      enqueue(id);
      downloadPump();
    }
    return true;
  },

  startAll: () => {
    set({ batchArmed: true });
    for (const item of get().items) {
      if (item.state === 'ready') enqueue(item.id);
    }
    downloadPump();
  },

  startItem: (id) => {
    const item = get().items.find((i) => i.id === id);
    if (!item) return;
    if (item.state === 'ready') {
      // Mục có thể đang NGHỈ GIỮA HAI LƯỢT TỰ THỬ (xem `settleDownloadFailure`): người dùng bấm
      // Tải tay là một lần «đụng tay» mới — rút ngòi hẹn giờ (không thì 5s sau nó enqueue lần
      // nữa) và xoá sổ đếm, vì trần 2 lượt là 2 lượt CHO MỖI lần đụng tay, không phải cho cả
      // đời mục.
      clearRetryTimer(id);
      if (item.retryCount !== undefined) patchItem(id, { retryCount: undefined });
      enqueue(id);
      downloadPump();
      return;
    }
    // Thử lại một mục lỗi/đã huỷ: có dữ liệu probe rồi thì về thẳng `ready` và vào hàng; chưa từng
    // probe xong (lỗi ngay ở probe) thì về `queued` cho làn probe làm lại từ đầu.
    if (item.state === 'failed' || item.state === 'cancelled') {
      const probed = item.formats !== undefined;
      patchItem(id, {
        state: probed ? 'ready' : 'queued',
        percent: null,
        error: undefined,
        downloadedBytes: undefined,
        speedBytesPerSec: undefined,
        etaSec: undefined,
        outputPath: undefined,
        skippedExisting: undefined,
        // Bản chụp và log là CỦA LƯỢT TRƯỚC — giữ lại là chip chất lượng nói dối mức sẽ tải
        // (lượt mới chụp thiết lập HIỆN THỜI), và «Xem log» mở ra nhật ký của một lần chạy khác.
        settings: null,
        logTail: undefined,
        stage: undefined,
        // Sổ đếm tự-thử-lại cũng là CỦA LƯỢT TRƯỚC: không xoá thì một mục từng chạm trần mất
        // auto-retry vĩnh viễn — «Thử lại» tay gặp lại lỗi thoáng qua là failed NGAY.
        retryCount: undefined,
      });
      if (probed) {
        enqueue(id);
        downloadPump();
      } else {
        armedRetries.add(id);
        probePump();
      }
    }
  },

  cancelItem: (id) => {
    const item = get().items.find((i) => i.id === id);
    if (!item) return;
    if (item.state === 'probing') {
      // Probe cũng giết được — nó nằm trong cùng sổ Running bên Rust dưới khoá `probe:<id>`.
      // Không có đường này thì một trang treo là mục không huỷ, không xoá được cho tới khi yt-dlp
      // tự chán (lỗi đã bị soi ra ở bản đầu).
      patchItem(id, { state: 'cancelled' });
      armedRetries.delete(id);
      /* Huỷ ĐÚNG lượt probe đang chạy, rồi bỏ nó khỏi sổ: kết quả về muộn thành vô chủ. */
      const luot = luotHienTai.get(id);
      luotHienTai.delete(id);
      if (luot) void native.cancelDownload(`probe:${luot}`, null).catch(() => undefined);
      return;
    }
    if (ACTIVE_STATES.has(item.state)) {
      // Đặt trạng thái TRƯỚC khi giết: promise của `runDownload` sẽ reject ngay sau đó, và handler
      // của nó phân biệt «bị huỷ» với «lỗi thật» bằng chính trạng thái này. Bên Rust còn một sổ mộ
      // cho ca child chưa kịp đăng ký — cú huỷ không bao giờ trượt vào khoảng không.
      patchItem(id, { state: 'cancelled', speedBytesPerSec: undefined, etaSec: undefined });
      /* HUỶ THEO LƯỢT, KHÔNG THEO DÒNG (R2-001). Bỏ lượt khỏi sổ NGAY: từ giây này mọi callback
         của nó là vô chủ, kể cả khi người dùng bấm Thử lại trước lúc native trả về. Thư mục tạm
         cũng của riêng lượt ấy, nên lệnh dọn không chạm được lượt sau. */
      const luot = luotHienTai.get(id);
      luotHienTai.delete(id);
      const tempDir = luot ? tempDirs.get(luot) ?? null : null;
      if (luot) tempDirs.delete(luot);
      if (luot) void native.cancelDownload(luot, tempDir).catch(() => undefined);
      return;
    }
    unqueue(id);
    // Một mục `ready` đang đứng chờ làn: rút khỏi hàng là đủ, trạng thái giữ nguyên. Nếu nó
    // đang nghỉ giữa hai lượt tự thử thì rút luôn ngòi hẹn giờ — huỷ là huỷ cả cú thử sắp tới.
    clearRetryTimer(id);
  },

  stopAll: () => {
    // Xoá CẢ sổ retry-đơn-lẻ: một mục «thử lại» đang probe dở mà sống sót qua cú Dừng sẽ tự
    // khởi động tải sau đó vài giây — đúng thứ người vừa bấm Dừng không ngờ tới.
    armedRetries.clear();
    // Và rút ngòi MỌI hẹn giờ tự-thử-lại đang đếm ngược — cùng một hazard, cửa khác.
    for (const id of [...retryTimers.keys()]) clearRetryTimer(id);
    set({ batchArmed: false, waitingIds: [] });
    for (const item of get().items) {
      if (item.state === 'downloading' || item.state === 'merging') {
        get().cancelItem(item.id);
      }
    }
  },

  acceptSuggestion: () => {
    const url = get().suggestion;
    if (!url) return;
    get().addUrls(url);
  },

  dismissSuggestion: () => {
    const url = get().suggestion;
    if (url) dismissedSuggestions.add(canonicalKey(url));
    set({ suggestion: null });
  },

  /**
   * Cửa sổ vừa được focus → nhìn clipboard. HỎI, KHÔNG TỰ THÊM. Chỉ nhận khi toàn bộ
   * clipboard là đúng một link (xem `isLoneUrl` vì sao), link chưa có trong danh sách, và chưa bị
   * «Bỏ qua» trong phiên này.
   */
  checkClipboard: async () => {
    const { clipboardSuggest, items, suggestion } = get();
    if (!clipboardSuggest || !native.isTauri()) return;
    const text = await native.readClipboardText();
    if (!isLoneUrl(text)) return;
    const url = text.trim();
    const key = canonicalKey(url);
    if (dismissedSuggestions.has(key)) return;
    if (items.some((i) => canonicalKey(i.url) === key)) return;
    if (suggestion === url) return;
    set({ suggestion: url });
  },

  danTuClipboard: async () => {
    if (!native.isTauri()) return 'khong-doc-duoc';
    let text: string;
    try {
      text = await native.readClipboardText();
    } catch {
      return 'khong-doc-duoc';
    }
    if (!isLoneUrl(text)) return 'khong-co-link';
    const url = text.trim();
    const key = canonicalKey(url);
    if (get().items.some((i) => canonicalKey(i.url) === key)) return 'trung';
    /* Người dùng CHỦ ĐỘNG dán ⇒ xoá luôn gợi ý đang treo: giữ nó lại là để một Callout hỏi về
       cùng cái link vừa được thêm. Cũng gỡ khỏi sổ «đã bỏ qua» — bỏ qua một GỢI Ý không có nghĩa
       là từ chối chính link ấy khi người ta tự tay dán nó. */
    dismissedSuggestions.delete(key);
    set({ suggestion: null });
    const { added } = get().addUrls(url);
    return added > 0 ? 'da-them' : 'trung';
  },

  refreshYtdlp: async () => {
    if (!native.isTauri()) return;
    try {
      set({ ytdlp: await native.ytdlpStatus() });
    } catch {
      // Không hỏi được — giữ `null`, chip hiện trạng thái «chưa biết» chứ không bịa «hỏng».
    }
  },

  /**
   * Nối vào tầng native, đúng một lần cho cả đời app — gọi từ `DownloadWorkspace` lúc mount lần
   * đầu (không phải `main.tsx`: bản trình duyệt không có Tauri, và người chưa mở workspace này
   * không việc gì phải trả giá mấy lượt spawn ở startup).
   */
  initNative: () => {
    if (nativeInitialized || !native.isTauri()) return;
    nativeInitialized = true;

    void native.ffmpegLocation().then((path) => {
      ffmpegPath = path;
    });
    void get().refreshYtdlp();
    void loadDownloadHistory().then((list) => {
      if (list.length > 0) set({ history: list });
    });

    // Default folder `~/Downloads` — only when no saved choice exists.
    if (!get().settings.outputDir) {
      void native.defaultDownloadDir().then((dir) => {
        if (dir && !get().settings.outputDir) get().setSettings({ outputDir: dir });
      }).catch(() => { /* runItem resolves again before the first write. */ });
    }

    void native.onDownloadProgress((event) => {
      /* `taskId` của sự kiện là ATTEMPT, không phải dòng (R2-001). Tiến độ của một lượt đã bị
         huỷ mà về muộn thì `laLuot` chặn — không có nó, thanh tiến độ của lượt mới bị lượt cũ
         kéo lùi. */
      const id = dongCuaLuot(event.taskId);
      if (!laLuot(id, event.taskId)) return;
      const item = get().items.find((i) => i.id === id);
      if (!item || (item.state !== 'downloading' && item.state !== 'merging')) return;
      patchItem(id, {
        // `merging` · `postprocessing` · `converting` cùng là «hậu kỳ» về mặt trạng thái máy;
        // nhãn trên dòng phân biệt bằng `stage` — bảng ánh xạ nằm ở `core/stage.ts`.
        state: stateForStage(event.stage, item.state),
        stage: event.stage,
        percent: event.percent,
        downloadedBytes: event.downloadedBytes || item.downloadedBytes,
        // Sự kiện không biết tổng thì GIỮ ước tính từ probe cho cột dung lượng — nhưng percent
        // vẫn là của sự kiện: ước tính probe là của một format có thể không phải format đang tải,
        // lấy nó chia phần trăm là một con số bịa.
        totalBytes: event.totalBytes ?? item.totalBytes,
        speedBytesPerSec: event.speedBytesPerSec ?? undefined,
        etaSec: event.etaSeconds ?? undefined,
      });
    });
  },
}));

/* ══════════════════════════════════════════════════════════════════════════════════════════
   HAI CÁI BƠM
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/** Mục retry-từ-probe: probe xong thì vào thẳng hàng tải dù `batchArmed` đang tắt. */
const armedRetries = new Set<string>();

/**
 * Cookie có đang bật KHÔNG, đọc tại thời điểm gọi.
 *
 * Dùng cho các ca lỗi mà mục CHƯA có bản chụp thiết lập (probe trượt): lúc đó thiết lập hiện thời
 * chính là thiết lập lượt chạy vừa rồi. Ca có bản chụp (`runItem`) thì đọc từ `item.settings` —
 * người dùng có thể đã bật công tắc trong lúc mục đang tải, và câu lỗi phải nói về lượt ĐÃ CHẠY.
 */
function cookieBrowserNow(): string {
  return useStore.getState().settings.cookieBrowser;
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   COOKIE HỎNG THÌ BỎ COOKIE, KHÔNG BỎ LƯỢT TẢI
   ══════════════════════════════════════════════════════════════════════════════════════════
   Cookie là thứ TĂNG CƯỜNG (vd. thiết lập trỏ Firefox trên máy không cài Firefox: yt-dlp chết ở bước
   đọc cookie trước cả khi chạm video công khai). FAILED chỉ dành cho lượt tải hỏng thật. Mỗi lượt
   (probe và tải đều thế):

     1. chạy với cookie như thiết lập
     2. hỏng, mà bệnh là BỘ MÁY COOKIE (`isCookieReadFailure`, không phải «cần đăng nhập») → chạy
        lại NGUYÊN LƯỢT ẤY, cùng args, chỉ bỏ `--cookies-from-browser`
     3. lượt hai hỏng → giờ mới FAILED, và câu lỗi là câu của LƯỢT HAI (lượt không cookie): nói về
        cookie cho một lỗi 404 là chỉ sai đường

   ĐÚNG MỘT LẦN THỬ LẠI: lượt hai KHÔNG mang cookie nên không thể trượt lại vì cookie (điều kiện
   `!== 'off'` ở dưới là cái chốt).

   CHỐT `stillIn(...)` TRƯỚC LƯỢT HAI chặn một cú tải MA: `run_download` bên Rust mở đầu bằng
   `led.cancelled.remove(&task_id)` (XOÁ BIA MỘ để id dùng lại được) — người dùng bấm Huỷ trong lúc
   lượt một chạy mà lượt hai vẫn nổ là cú huỷ bị xoá dấu, một yt-dlp mới spawn sau lưng. `cancelItem`
   đặt state 'cancelled' ĐỒNG BỘ trước khi gọi Rust, và giữa chốt với lời gọi lượt hai KHÔNG có
   `await` nào để cú huỷ chen vào.

   CHỐT THỨ HAI: ghi `cookieUnreadable` vào store để cụm cài đặt cảnh báo được — bằng bằng chứng
   đo được từ chính yt-dlp, không bằng một phép dò máy đoán mò. */

/** Ghi nhận «trình duyệt này đọc cookie không nổi» cho cụm cài đặt. Chỉ `set` khi thật sự đổi —
 *  `set` thừa là một lần vẽ lại thừa của cả Control Center. */
function noteCookieUnreadable(browser: CookieBrowser): void {
  if (useStore.getState().cookieUnreadable !== browser) {
    useStore.setState({ cookieUnreadable: browser });
  }
}

/** Mục còn đang ở đúng trạng thái ấy không — chốt trước mỗi lượt chạy lại. */
function stillIn(id: string, state: QueueItem['state']): boolean {
  const item = useStore.getState().items.find((i) => i.id === id);
  return !!item && item.state === state;
}

function patchItem(id: string, patch: Partial<QueueItem>): void {
  useStore.setState((s) => ({
    items: s.items.map((i) => (i.id === id ? { ...i, ...patch } : i)),
  }));
}

function enqueue(id: string): void {
  useStore.setState((s) => (s.waitingIds.includes(id) ? s : { waitingIds: [...s.waitingIds, id] }));
}

function unqueue(id: string): void {
  useStore.setState((s) =>
    s.waitingIds.includes(id) ? { waitingIds: s.waitingIds.filter((x) => x !== id) } : s,
  );
}

function probePump(): void {
  const { items } = useStore.getState();
  const probing = items.filter((i) => i.state === 'probing').length;
  let free = MAX_CONCURRENT_PROBES - probing;
  for (const item of items) {
    if (free <= 0) break;
    if (item.state !== 'queued') continue;
    free -= 1;
    void probeItem(item.id);
  }
}

async function probeItem(id: string): Promise<void> {
  const item = useStore.getState().items.find((i) => i.id === id);
  if (!item || item.state !== 'queued') return;
  patchItem(id, { state: 'probing' });
  /* MỘT DANH TÍNH RIÊNG cho lượt probe này (R2-001). Huỷ-rồi-thử-lại trên một mục đang probe là
     cùng một cái bẫy với lượt tải: hai lượt cùng khoá `probe:<id>` thì kết quả của lượt cũ về
     muộn sẽ điền bảng format cho lượt mới. */
  const luot = moLuot(id);

  let fellBackFrom: CookieBrowser | null = null;
  try {
    /* Cookie của THIẾT LẬP HIỆN THỜI, không của bản chụp: mục chưa bắt đầu tải nên chưa có bản
       chụp nào (`item.settings` là `null` cho tới `runItem`). Bảng format người dùng sắp nhìn
       phải đến từ đúng cái tài khoản mà lệnh tải sẽ dùng — xem chú thích ở `buildProbeArgs`. */
    const cookieBrowser = useStore.getState().settings.cookieBrowser;
    /* LỰA CHỌN SẼ CHẠY của mục — probe phải hỏi yt-dlp về ĐÚNG cái ấy, không phải về định dạng mặc
       định của yt-dlp (DL-C14). Cùng nguồn với chip trên dòng: `core/nhanChon.ts`. */
    const chonLucProbe = chonCuaMuc(item, useStore.getState().settings);
    const nhanLucProbe = nhanChon(undefined, chonLucProbe.quality, chonLucProbe.audioFormat);
    const probeSocketSec = item.source === 'web' ? 35 : 15;
    let result: ProbeResult;
    try {
      result = await native.probeUrl(
        `probe:${luot}`,
        buildProbeArgs(
          item.url,
          chonLucProbe.quality,
          { ffmpegPath },
          cookieBrowser,
          /* Website thường hay đi qua player/CDN chậm hơn API của các mạng xã hội. Chỉ nới cửa
             này; YouTube/Facebook/TikTok/Instagram vẫn giữ đúng timeout 15 giây cũ. */
          probeSocketSec,
        ),
      );
    } catch (first) {
      /* CỬA RƠI VỀ #1 — PROBE: probe chết vì cookie thì mục không bao giờ có bảng format và đứng đó
         FAILED. `throw first` giữ nguyên lỗi GỐC cho ca không phải cookie — bọc lại là mất stack. */
      const raw = first instanceof Error ? first.message : String(first);
      if (cookieBrowser !== 'off' && isCookieReadFailure(raw) && stillIn(id, 'probing')) {
        noteCookieUnreadable(cookieBrowser);
        fellBackFrom = cookieBrowser;
        result = await native.probeUrl(
          `probe:${luot}`,
          buildProbeArgs(item.url, chonLucProbe.quality, { ffmpegPath }, 'off', probeSocketSec),
        );
      } else if (isTransientDownloadError(raw) && stillIn(id, 'probing') && laLuot(id, luot)) {
        /* Lỗi đường truyền thoáng qua lúc probe (reset kết nối, TLS EOF ngẫu nhiên, read timeout,
           502/503/504): thử lại ĐÚNG 1 lần sau 600 ms để không đánh trượt oan các CDN chập chờn.
           Kiểm lại lượt + trạng thái sau nhịp nghỉ để nút Huỷ/Xoá vẫn có tác dụng tức thì. */
        await new Promise((resolve) => window.setTimeout(resolve, 600));
        if (!laLuot(id, luot) || !stillIn(id, 'probing')) return;
        result = await native.probeUrl(
          `probe:${luot}`,
          buildProbeArgs(item.url, chonLucProbe.quality, { ffmpegPath }, cookieBrowser, probeSocketSec),
        );
      } else {
        throw first;
      }
    }
    // Người dùng đã xoá dòng — hoặc huỷ nó — trong lúc probe chạy: kết quả không còn ai nhận.
    // `laLuot` là cửa CHẶT HƠN phép so trạng thái: huỷ-rồi-thử-lại cho ra một dòng đang `probing`
    // trở lại, nhưng của một lượt KHÁC (R2-001).
    if (!laLuot(id, luot)) return;
    const still = useStore.getState().items.find((i) => i.id === id);
    if (!still || still.state !== 'probing') return;

    if (result.isPlaylist) {
      // Từ chối TỬ TẾ, đúng câu §3.6 — không im lặng bỏ qua, không tự tải mục đầu tiên.
      patchItem(id, { state: 'failed', error: PLAYLIST_REFUSAL });
      return;
    }

    patchItem(id, {
      state: 'ready',
      extractorKey: result.extractorKey,
      source: sourceOfExtractor(result.extractorKey) ?? item.source,
      title: result.title,
      durationSec: result.durationSec,
      uploader: result.uploader,
      thumbnailUrl: result.thumbnailUrl,
      /* Con số này giờ là cỡ của ĐÚNG cái sắp tải (lệnh probe mang `-f` của mức ấy), nên nó đi
         kèm nhãn lựa chọn nó đo cho — dòng chỉ in ra khi hai nhãn còn khớp. */
      totalBytes: result.estimatedBytes,
      uocNhan: nhanLucProbe,
      formats: result.formats as ProbeFormat[],
      probedAt: Date.now(),
      // Cảnh báo lúc probe là MANH MỐI cho người dùng trước khi bấm tải (DL-01): đổ vào logTail
      // để dòng hiện chip «⚠ N» + nút «Xem log». Không có thì để trống — không vẽ nút cho log rỗng.
      logTail: result.warnings.length > 0 ? redactLines(warningLines(result.warnings)) : undefined,
      cookieFallback: fellBackFrom ?? undefined,
    });

    // `delete` chạy TRƯỚC phép OR — viết `batchArmed || delete(id)` là short-circuit bỏ sót:
    // entry rò trong Set mãi mãi khi batchArmed đang bật.
    const wasRetry = armedRetries.delete(id);
    if (useStore.getState().batchArmed || wasRetry) {
      enqueue(id);
      downloadPump();
    }
  } catch (cause) {
    if (!laLuot(id, luot)) return; // lượt này đã bị huỷ/thay — lỗi của nó không còn ai nhận (R2-001)
    const still = useStore.getState().items.find((i) => i.id === id);
    // Dòng đã bị xoá, hoặc chính người dùng vừa huỷ lượt probe — «Cancelled» không phải lỗi.
    if (!still || still.state !== 'probing') return;
    const raw = cause instanceof Error ? cause.message : String(cause);
    // Câu lỗi dịch từ chuỗi THÔ (mẫu regex cần nguyên văn), còn thứ ĐEM CẤT là bản đã che —
    // `redactLine` chỉ đụng giá trị bí mật, mọi từ mà `explainDownloadError` soi đều còn nguyên.
    patchItem(id, {
      state: 'failed',
      /* `fellBackFrom` → lượt VỪA CHẠY là lượt KHÔNG cookie, nên cờ phải là `false` dù thiết lập
         vẫn đang trỏ một trình duyệt: câu «đã bật cookie mà vẫn trượt» cho một lượt không hề cầm
         cookie là một lời nói dối, và nó chỉ người dùng đi sửa đúng cái không hỏng. */
      error: explainDownloadError(raw, fellBackFrom === null && cookieBrowserNow() !== 'off'),
      logTail: redactLines([raw]),
      cookieFallback: fellBackFrom ?? undefined,
    });
  } finally {
    dongLuot(id, luot);
    probePump();
    maybeDisarm();
  }
}

function downloadPump(): void {
  const { items, waitingIds } = useStore.getState();
  const active = items.filter((i) => i.state === 'downloading' || i.state === 'merging').length;
  let free = MAX_CONCURRENT_DOWNLOADS - active;

  for (const id of [...waitingIds]) {
    if (free <= 0) break;
    unqueue(id);
    const item = items.find((i) => i.id === id);
    // Mục đã bị xoá / đổi trạng thái trong lúc đứng chờ thì lặng lẽ rời hàng — không phải lỗi.
    if (!item || item.state !== 'ready') continue;
    free -= 1;
    void runItem(id);
  }
  maybeDisarm();
}

/**
 * TỰ HẠ ĐẠN khi lô đã cạn. `batchArmed` mà sống mãi thì một link dán vào NGÀY MAI (cùng phiên)
 * chỉ để xem format sẽ tự lao vào tải ngay khi probe xong — không ai bấm gì. Cờ chỉ có nghĩa
 * trong đời một lô: hết mục đang đọc, đang chờ, đang tải là lô đã kết thúc.
 */
function maybeDisarm(): void {
  const { batchArmed, items, waitingIds } = useStore.getState();
  if (!batchArmed) return;
  const anythingLive = items.some(
    (i) =>
      i.state === 'queued' ||
      i.state === 'probing' ||
      i.state === 'downloading' ||
      i.state === 'merging',
  );
  if (!anythingLive && waitingIds.length === 0) {
    useStore.setState({ batchArmed: false });
  }
}

/**
 * KẾT SỔ MỘT LƯỢT TẢI THẤT BẠI (yt-dlp thoát khác 0): tự thử lại nếu là lỗi thoáng qua, còn lại
 * failed thật với câu đúng bệnh của `explainDownloadError`.
 *
 * TỰ THỬ LẠI LỖI THOÁNG QUA: TikTok WAF chấm điểm theo ĐỢT (cùng link, lượt sau chạy được),
 * Facebook thi thoảng «Cannot parse data» rồi vài giây sau lại ngon. Trần 2 lượt cho mỗi lần người
 * dùng đụng tay (`startItem` xoá sổ đếm), giãn `RETRY_DELAY_MS` — quá trần mới failed thật. Danh
 * sách bệnh «thoáng qua» ở `isTransientDownloadError` (core/explainError.ts), cạnh bảng `PATTERNS`.
 *
 * VỀ 'ready' CHỨ KHÔNG VỀ 'queued': 'queued' là cửa của làn PROBE, sau cú retry không ai gọi
 * `probePump`, còn `downloadPump` chỉ nhặt `waitingIds` mang state 'ready' — về 'queued' là chip
 * «ĐANG CHỜ» vô hạn. Mục này ĐÃ có formats, nên trạm nghỉ đúng là 'ready'; hết giãn cách thì
 * `enqueue` + `downloadPump`. Trong lúc nghỉ, dòng 'ready' vẫn có nút Tải và nút X.
 *
 * Hẹn giờ ghi vào `retryTimers` để Dừng/Huỷ/Xoá rút được ngòi; lúc nổ còn một chốt kiểm trạng
 * thái, vì trong 5 giây đó `startAll`/`startItem` có thể đã đưa mục vào tải rồi — nổ mù là một
 * cú `enqueue` thừa cho mục đang chạy.
 *
 * EXPORT (và tham số `delayMs`) tồn tại cho đúng một khách: `scripts/download/check-core.ts`
 * diễn lại máy trạng thái retry bằng node thuần, không spawn yt-dlp — mã app luôn dùng mặc định.
 */
export function settleDownloadFailure(
  id: string,
  errorLine: string,
  logTail?: string[],
  delayMs: number = RETRY_DELAY_MS,
  cookiesOn = false,
): void {
  // Mẫu sống cạnh `PATTERNS` trong core/explainError.ts — hai bảng cùng đọc một dòng lỗi thì
  // phải già đi cùng nhau (lý lẽ đầy đủ ghi tại chỗ khai `TRANSIENT_PATTERN`).
  const transient = isTransientDownloadError(errorLine);
  const retried = useStore.getState().items.find((i) => i.id === id)?.retryCount ?? 0;
  if (transient && retried < 2) {
    patchItem(id, {
      state: 'ready',
      retryCount: retried + 1,
      error: undefined,
      percent: null,
      speedBytesPerSec: undefined,
      etaSec: undefined,
    });
    clearRetryTimer(id);
    const timer = window.setTimeout(() => {
      retryTimers.delete(id);
      const current = useStore.getState().items.find((i) => i.id === id);
      if (!current || current.state !== 'ready') return;
      enqueue(id);
      downloadPump();
    }, delayMs);
    retryTimers.set(id, timer);
  } else {
    patchItem(id, {
      state: 'failed',
      error: explainDownloadError(errorLine, cookiesOn),
      // Log của lượt tải đi qua bộ che TRƯỚC khi vào state: từ đây nó còn chảy ra màn hình, ra
      // nút «Sao chép log», và ra gói log gửi hỗ trợ — che ở một chỗ hiện là bỏ sót hai chỗ kia.
      logTail: redactLines(logTail),
      speedBytesPerSec: undefined,
      etaSec: undefined,
    });
  }
}

async function runItem(id: string): Promise<void> {
  const store = useStore.getState();
  const item = store.items.find((i) => i.id === id);
  if (!item || item.state !== 'ready') return;

  // BẢN CHỤP thiết lập — §3.5: đổi mức lúc đang tải chỉ áp cho mục CHƯA bắt đầu.
  // Mục đang mang BỘ CHỌN TẢI LẠI (DL-02) thì bộ ấy ĐÈ lên thiết lập chung — một chỗ duy nhất,
  // để «Thử lại» sau một lượt tải lại lỗi cũng đi đúng đường này.
  const snapshot: DownloadSettings = { ...store.settings, ...(item.taiLai ?? {}) };

  /* CHIẾM CHỖ ĐỒNG BỘ TRƯỚC MỌI `await` — chốt chống hai race:
       1. VƯỢT TRẦN 3: mục nằm trong khe await mà vẫn mang state 'ready' thì `downloadPump` không
          đếm nó — một lượt pump khác nổ ra trong khe (probe vừa xong chẳng hạn) thấy 3 làn trống
          và thả thêm 3 mục nữa: 6 yt-dlp song song, phá đúng bất biến MAX_CONCURRENT_DOWNLOADS.
       2. TẢI MA / CHẠY ĐÚP: dòng 'ready' trong khe vẫn hiện nút X-xoá và nút Tải — xoá thì item
          biến khỏi danh sách mà yt-dlp vẫn spawn (file hiện ra không dòng nào nhận); bấm Tải lần
          hai thì hai tiến trình cùng ghi một thư mục tạm.
     Đặt 'downloading' NGAY LẬP TỨC: pump đếm được, X thành nút huỷ, startItem hết đường vào,
     stopAll với tới. Làn probe đã làm đúng hệt thế (`patchItem('probing')` đứng trước await).
     `moLuot` (MỞ LƯỢT) cũng phải đứng trong khối đồng bộ ấy — sau một `await` là có khoảnh khắc
     dòng đã `downloading` mà chưa có lượt nào, mọi phép `laLuot` trả sai. */
  const luot = moLuot(id);
  /* MẪU SỐ CỦA THANH TIẾN ĐỘ KHÔNG ĐƯỢC LÀ ƯỚC LƯỢNG CỦA MỘT LỰA CHỌN KHÁC (DL-C14): sự kiện tiến
     độ của HLS thường không khai tổng, và `totalBytes` cũ khi ấy được GIỮ làm mẫu số suốt lượt —
     «12 MB / 723 MB» cho một file 38 MB. Bản chụp vừa chốt lựa chọn, nên đây đúng là chỗ soi. */
  const nhanChay = nhanChon(item.formatId, snapshot.quality, snapshot.audioFormat);
  const uocConDung = item.uocNhan === undefined || item.uocNhan === nhanChay;
  patchItem(id, {
    state: 'downloading',
    settings: snapshot,
    ...(uocConDung ? {} : { totalBytes: undefined, uocNhan: undefined }),
    percent: null,
    downloadedBytes: undefined,
    speedBytesPerSec: undefined,
    etaSec: undefined,
    error: undefined,
    stage: undefined,
    // Dòng nhắc «đã tải không cookie» thuộc về LƯỢT CHẠY, không thuộc về mục: một lượt mới bắt
    // đầu thì nó phải tắt, rồi tự bật lại nếu lượt này cũng phải rơi về.
    cookieFallback: undefined,
  });

  // Startup IPC có thể chưa xong ở lần tải đầu. Placeholder không phải đường dẫn.
  if (!snapshot.outputDir) {
    const dir = await native.defaultDownloadDir().catch(() => null);
    if (!laLuot(id, luot)) return;
    const live = useStore.getState();
    snapshot.outputDir = item.taiLai?.outputDir || live.settings.outputDir || dir || '';
    if (snapshot.outputDir && !live.settings.outputDir) live.setSettings({ outputDir: snapshot.outputDir });
    patchItem(id, { settings: { ...snapshot } });
  }

  // Thư mục đích biến mất giữa chừng (rút ổ ngoài) — §3.7: mục lỗi với câu tiếng người, và thiết
  // lập tự trỏ về `~/Downloads` để mục sau không lỗi y hệt.
  const writable = await native.dirIsWritable(snapshot.outputDir).catch(() => 'missing' as const);

  // Người dùng đã huỷ / app đã đổi ý trong khe await trên — dừng ở đây, chưa spawn gì cả.
  const afterCheck = useStore.getState().items.find((i) => i.id === id);
  if (!afterCheck || afterCheck.state !== 'downloading') {
    downloadPump();
    return;
  }

  if (writable !== 'ok') {
    // Hai bệnh, hai lời: 'denied' là macOS chặn quyền — nói đúng chỗ cần bấm, và KHÔNG tự trỏ về
    // ~/Downloads (thường chính là thư mục đang bị chặn; đổi chỗ không chữa được TCC).
    const cauLoiThuMuc = { denied: OUTPUT_DIR_DENIED, readonly: OUTPUT_DIR_READONLY, full: OUTPUT_DIR_FULL, missing: OUTPUT_DIR_GONE } as const;
    patchItem(id, {
      state: 'failed',
      error: cauLoiThuMuc[writable] ?? OUTPUT_DIR_GONE,
      settings: null,
    });
    // 'full' cũng KHÔNG tự đổi: ~/Downloads thường nằm cùng ổ đầy ấy — đổi chỗ chỉ đẻ thêm một lỗi y hệt.
    if (writable !== 'denied' && writable !== 'full') {
      const fallback = await native.defaultDownloadDir().catch(() => null);
      if (fallback && fallback !== snapshot.outputDir) {
        useStore.getState().setSettings({ outputDir: fallback });
      }
    }
    downloadPump();
    return;
  }

  // Thư mục tạm CỦA RIÊNG TASK, nằm TRONG thư mục đích (cùng ổ đĩa — bước «dời» cuối của yt-dlp
  // phải là một cú rename, không phải một cú chép 2 GB xuyên ổ). Xem `BinaryPaths.tempDir`.
  /* Thư mục tạm CỦA LƯỢT, không của dòng: hai lượt của cùng một dòng dùng chung `task-<id>` là lệnh
     dọn của lượt cũ xoá thư mục lượt mới đang ghi. `#` đổi thành `-` cho tên thư mục dễ đọc trong
     Finder; sổ `tempDirs` khoá bằng chính `attemptId`. */
  const tempDir = `${snapshot.outputDir}/.retouch-download-tmp/task-${luot.replace('#', '-')}`;
  tempDirs.set(luot, tempDir);

  let fellBackFrom: CookieBrowser | null = null;
  try {
    // `formats` PHẢI đi kèm formatId (DL-03): thiếu nó thì `isVideoOnly` bên ytdlpArgs không nhận
    // ra dòng chỉ-hình → `-f <id>` trần → file CÂM «tải thành công». Chữ ký buildDownloadArgs bắt
    // buộc key này.
    const argsFor = (s: DownloadSettings) =>
      buildDownloadArgs(
        { url: item.url, formatId: item.formatId, formats: item.formats },
        s,
        { ffmpegPath, tempDir },
      );

    let outcome = await native.runDownload(luot, argsFor(snapshot), tempDir);

    /* CỬA RƠI VỀ #2 — LỆNH TẢI. Cùng luật với cửa probe ở trên (đọc khối chú thích ở
       `noteCookieUnreadable`). Ca thật tới được đây: probe chạy lúc cookie còn đọc được, rồi
       người dùng đóng/gỡ trình duyệt trước khi bấm Tải — hoặc đơn giản là mục được bấm Tải thẳng
       từ một lô cũ. Bản chụp bị GHI ĐÈ thành `'off'` để chip COOKIE trên dòng nói đúng về lượt đã
       chạy; chuyện «vì sao không cookie» do `cookieFallback` kể. */
    if (
      !outcome.success &&
      snapshot.cookieBrowser !== 'off' &&
      isCookieReadFailure(outcome.errorLine ?? '') &&
      stillIn(id, 'downloading')
    ) {
      noteCookieUnreadable(snapshot.cookieBrowser);
      fellBackFrom = snapshot.cookieBrowser;
      const cookieless: DownloadSettings = { ...snapshot, cookieBrowser: 'off' };
      patchItem(id, { settings: cookieless, cookieFallback: fellBackFrom });
      outcome = await native.runDownload(luot, argsFor(cookieless), tempDir);
    }

    /* CỬA CHẶT NHẤT ĐỨNG TRƯỚC: «lượt này còn là chủ của dòng không». Phép so trạng thái ngay dưới
       KHÔNG đủ — huỷ rồi Thử lại cho ra một dòng đang `downloading` trở lại, nhưng của lượt KHÁC. */
    if (!laLuot(id, luot)) return;
    const now = useStore.getState().items.find((i) => i.id === id);
    if (!now || now.state === 'cancelled') return; // huỷ thắng — kết quả về sau bị bỏ

    if (outcome.success) {
      patchItem(id, {
        state: 'done',
        percent: 100,
        speedBytesPerSec: undefined,
        etaSec: undefined,
        outputPath: outcome.outputPath ?? undefined,
        /* CỠ THẬT thay cho ước lượng: có `stat` thì con số DONE là của file trên đĩa và `uocNhan` rút đi
           để dòng in không dấu «~»; không có thì giữ ước lượng KÈM `uocNhan` — dòng vẫn in «~» thay vì
           khoe cỡ luồng nguồn như cỡ file (mp3 V0 ≈ 1,9× m4a, wav ≈ 11×). */
        ...(outcome.outputBytes != null ? { totalBytes: outcome.outputBytes, uocNhan: undefined } : {}),
        skippedExisting: outcome.skippedExisting || undefined,
        // Che cả ở đường THÀNH CÔNG, không chỉ đường lỗi: một lượt tải có cookie vẫn in
        // «Extracting cookies from safari» và, ở vài extractor, URL nội bộ kèm token phiên — mà
        // mục DONE thì nút «Xem log» LUÔN hiện từ DL-05, nên đây là log dễ bị dán đi nhất.
        logTail: redactLines(outcome.logTail),
      });
      // LỊCH SỬ TẢI (DL-12) — ghi KẾT QUẢ, không ghi hàng đợi: title + đường dẫn + ngày để hôm sau tìm
      // lại file mà không lục Finder. «Đã có sẵn, bỏ qua» vẫn ghi — đó vẫn là file người dùng muốn tìm.
      if (outcome.outputPath) {
        void recordDownload({
          title: item.title ?? item.url,
          url: item.url,
          outputPath: outcome.outputPath,
          at: Date.now(),
        }).then((list) => useStore.setState({ history: list }));
      }
    } else {
      settleDownloadFailure(
        id,
        outcome.errorLine ?? '',
        outcome.logTail,
        undefined,
        // Đã rơi về thì lượt vừa chạy KHÔNG cầm cookie — cùng lẽ với đường probe ở trên.
        fellBackFrom === null && snapshot.cookieBrowser !== 'off',
      );
    }
    tempDirs.delete(luot);
    void native.cleanupTemp(tempDir).catch(() => undefined);
  } catch (cause) {
    /* Cùng cửa `laLuot` với nhánh thành công: lỗi của một lượt đã bị thay không được đánh đổ
       dòng mà lượt sau đang tải (R2-001). */
    const conChu = laLuot(id, luot);
    const now = useStore.getState().items.find((i) => i.id === id);
    if (conChu && now && now.state !== 'cancelled') {
      const raw = cause instanceof Error ? cause.message : String(cause);
      patchItem(id, {
        state: 'failed',
        error: explainDownloadError(raw, fellBackFrom === null && snapshot.cookieBrowser !== 'off'),
        logTail: redactLines([...(now.logTail ?? []), raw]),
        speedBytesPerSec: undefined,
        etaSec: undefined,
      });
    }
    /* THƯ MỤC TẠM DỌN DÙ CÒN CHỦ HAY KHÔNG — nó là của RIÊNG lượt này, nên dọn nó không đụng
       lượt sau; bỏ dọn mới là để lại rác 2 GB trong thư mục đích của người dùng. */
    tempDirs.delete(luot);
    void native.cleanupTemp(tempDir).catch(() => undefined);
  } finally {
    dongLuot(id, luot);
    downloadPump();
  }
}
