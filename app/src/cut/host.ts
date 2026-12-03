import { useStore as useCutStore } from './store/useStore';
import { moTrongFastCut, rutHangChoFastCut } from '../lib/moTrongFastCut';
import { setNoticeSpeaker } from './store/noticeBridge';
import { getLang, translate } from '../lib/i18n';
import { loadSettings, saveSettings } from './services/settingsService';
import { useCongCu } from './store/congCu';
import { initCutSessionAutosave } from './services/sessionAutosave';
import { notify, setHostWorkspace } from '../shell/workspaceActions';
export { currentWorkspace as workspaceHienTai, subscribeWorkspace as onWorkspaceChange } from '../shell/workspaceActions';

export { notify, openHostControlCenter, type NoticeKind } from '../shell/workspaceActions';

/** Rời workspace Cut về Retouch mà KHÔNG reload — dùng ở màn crash của Cut (Retouch còn nguyên). */
export function leaveToRetouch(): void {
  setHostWorkspace('retouch');
}

/**
 * Bấm chip «Xóa watermark · 2/4» trên header (WM-02): về Fast Cut và mở lại KHUNG DUYỆT của
 * đúng lô đang chạy — không dò lại, không xếp hàng lại. `moWatermark` chỉ
 * bật cờ; bảng lô vẽ từ ảnh chụp cấp module của `watermarkService`, nên mở lại là thấy đúng
 * tiến độ đang có.
 */
export function moLaiLoWatermark(): void {
  setHostWorkspace('cut');
  useCongCu.getState().moWatermark();
}

/*
 * NẠP MỘT FILE TRÊN ĐĨA LÀM NGUỒN CUT — cửa cho HOST (DL-08, 22/08; HM-AI-01). */
export function loadSourcePathIntoCut(path: string): { delivered: boolean } {
  return { delivered: moTrongFastCut(path) === 'da-giao' };
}

/** CutWorkspace gọi NGAY SAU khi đăng ký vùng `cut-source`: trả và xoá hàng chờ (chung, ở `lib/`). */
export function takePendingSourcePaths(): string[] {
  return rutHangChoFastCut();
}

const SAVE_DEBOUNCE_MS = 300;

/**
 * Phục hồi thiết lập đã lưu TRƯỚC lần vẽ đầu tiên, rồi tự lưu mỗi khi đổi. Gọi đúng một lần từ
 * `src/main.tsx` — trước `createRoot`, cùng lý do FastCut làm thế trong `main.tsx` của nó: dưới
 * StrictMode một effect chạy hai lần và khung đầu sẽ hiện thư mục trống rồi mới nhảy sang thư mục
 * đã lưu.
 */
export function initCutSettings(): void {
  // Lời từ chối của store Cut (vd. SPLIT lên thanh nguồn chưa probe) → toast host, dịch tại đây.
  setNoticeSpeaker((kind, text, params) => notify(kind, translate(getLang(), text, params)));

  const restored = loadSettings();
  if (restored) {
    const store = useCutStore.getState();
    store.setCutSettings(restored.cutSettings);
    store.setSystemConfig({ timelineZoom: restored.timelineZoom });
    store.setTimelineZoom(restored.timelineZoom);
    // Cờ `collectSnapEdges` thật sự đọc là `autoSnapping` — không phải `systemConfig`.
    if (store.autoSnapping !== restored.autoSnapping) store.toggleAutoSnapping();
    // Chip LINK cùng lệ với SNAP (24/08): thói quen thao tác lưu theo MÁY — xem settingsService.
    if (store.trackLinkage !== restored.trackLinkage) store.toggleTrackLinkage();
    // Hít nhịp (HM-FC-05): blob chỉ mang khoá khi TẮT — vắng là bật.
    if (store.hitNhip !== (restored.hitNhip !== false)) store.toggleHitNhip();
    // Cách đọc nhật ký quay (04/09): cùng lệ — thói quen của studio, không của một dự án.
    store.setLogSchema(restored.logSchema);
    // Preset (log schema + màu) là DỮ LIỆU thuần, không có setter riêng nào phải chạy kèm.
    useCutStore.setState({
      logSchemaPresets: restored.logSchemaPresets,
      mauPresets: restored.mauPresets,
    });
  }

  let timer: number | null = null;
  useCutStore.subscribe((state, previous) => {
    if (
      state.cutSettings === previous.cutSettings &&
      state.autoSnapping === previous.autoSnapping &&
      state.hitNhip === previous.hitNhip &&
      state.trackLinkage === previous.trackLinkage &&
      state.timelineZoom === previous.timelineZoom &&
      state.logSchema === previous.logSchema &&
      state.logSchemaPresets === previous.logSchemaPresets &&
      state.mauPresets === previous.mauPresets
    ) {
      return;
    }
    if (timer !== null) window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      timer = null;
      const latest = useCutStore.getState();
      // `saveSettings` không ném lỗi và tự bỏ qua `mode`; trả false khi localStorage bị chặn —
      // lúc đó thiết lập vẫn sống trong phiên, mất ưu tiên không đáng để làm gì ồn ào.
      // Thư mục xuất chỉ là ĐỀ XUẤT (`<nguồn>/clips`, cờ `outputDirProposed`) thì KHÔNG ghi xuống
      // đĩa: lần mở sau mà nó còn đó, `proposeOutputDir` sẽ nhường nó và clip của buổi quay mới
      // rơi vào thư mục của buổi cũ. Bản FastCut độc lập chỉ lưu khi bấm SAVE nên không gặp.
      saveSettings({
        cutSettings: latest.outputDirProposed
          ? { ...latest.cutSettings, outputDir: '' }
          : latest.cutSettings,
        autoSnapping: latest.autoSnapping,
        trackLinkage: latest.trackLinkage,
        hitNhip: latest.hitNhip,
        timelineZoom: latest.timelineZoom,
        logSchema: latest.logSchema,
        logSchemaPresets: latest.logSchemaPresets,
        mauPresets: latest.mauPresets,
      });
    }, SAVE_DEBOUNCE_MS);
  });

  // PHIÊN (cut list/nguồn/overlay) tự lưu từ đây luôn — subscriber riêng, file riêng, debounce
  // riêng (xem `services/sessionAutosave.ts`). Còn KHÔI PHỤC phiên thì KHÔNG ở đây: nó chạy
  // ffprobe, nên đợi tới lúc workspace Cut thật sự hiện ra (cut/workspace.ts đăng ký `restoreCutSession`).
  initCutSessionAutosave();
}
