/**
 * CẦU NỐI DOWNLOAD → HOST. Đây là FILE DUY NHẤT trong `src/download/` được import từ `src/store`
 * của host — cùng luật với `src/cut/host.ts`, và cùng hai ngoại lệ cố ý: mọi component Download
 * import thẳng `src/lib/i18n` (t()/useT) và bộ primitive `src/components/ui/`; đó là hai thứ DÙNG
 * CHUNG, không phải cầu nối trạng thái.
 *
 * Ba hàm đầu chép đúng chữ ký của `cut/host.ts`. `notify('error', …)` DÍNH (không tự
 * tắt sau 6 s, bấm mới tắt): lỗi tải là thứ người dùng cần đọc lại, y như lỗi render bên Cut.
 */
import { useStore as useHostStore } from '../store/useStore';
import { useStore as useDownloadStore } from './store/useStore';
import { loadDownloadSettings, saveDownloadSettings } from './services/settingsService';
import { isDownloadQueueRunning } from './services/queueRunState';
import { moTrongFastCut } from '../lib/moTrongFastCut';
import { getLang, translate } from '../lib/i18n';

export type NoticeKind = 'info' | 'warn' | 'error';

/** Thông báo của workspace Download → toast của host. `info` → tone `ok` (host không có «info»). */
export function notify(kind: NoticeKind, text: string): void {
  useHostStore.getState().pushToast(kind === 'info' ? 'ok' : kind, text, { sticky: kind === 'error' });
}

/** Mở Control Center CHUNG của app (mục «Workspace Download» nằm trong đó). */
export function openHostControlCenter(): void {
  useHostStore.getState().setControlCenterOpen(true);
}

/**
 * «MỞ TRONG FAST CUT» (DL-08, 22/08): chuyển workspace sang Cut rồi GIAO file vừa tải cho đúng
 * cửa mà Cut đã mở sẵn cho việc này — vùng thả `cut-source` (CutWorkspace → `loadDroppedPath`).
 *
 * VÌ SAO KHÔNG GỌI THẲNG HOOK CỦA CUT: §I-7 cấm Download import `src/cut/**`; `lib/` là tầng dùng
 * chung. Với Cut, một file đến từ Download và một file thả từ Finder là MỘT việc — cùng hàm, cùng
 * luật định tuyến (thay nguồn khi trống, nối thêm khi đã có), không có đường nạp thứ hai để lệch.
 *
 * HM-AI-01: bản này từng tự THỬ LẠI mỗi 50 ms tối đa 2 s rồi báo «Fast Cut chưa mở kịp»
 * — cửa thứ hai cho cùng một việc, bên cạnh hàng chờ theo sự kiện mount của `cut/host.ts`. Nay
 * cả hai (và MiniMax) đi qua `lib/moTrongFastCut.ts`: file nằm chờ tới đúng lúc Cut đăng ký vùng
 * thả, nên một lần mount chậm không còn là một câu báo lỗi.
 */
export function openInFastCut(path: string): void {
  /* CÙNG GUARD VỚI NÚT ĐỔI WORKSPACE TRÊN HEADER (soát tổng 22/08): `switchWorkspace` ở App.tsx
     chặn rời Download khi còn mục đang tải/đứng chờ (§3.6 «mọi thứ đang chạy phải nhìn thấy»).
     Nút «Mở trong Fast Cut» trên dòng DONE từng gọi thẳng `setWorkspace('cut')` — đi vòng qua
     guard, lô đang tải biến mất khỏi mắt người dùng. Hỏi cùng một câu, nói cùng một toast; guard
     truyền vào cơ chế chung làm tham số (cơ chế không biết việc dở của workspace nào). */
  moTrongFastCut(path, () => {
    if (!isDownloadQueueRunning()) return false;
    notify('warn', translate(getLang(), 'A download is still running — stop it or let it finish before switching workspace.'));
    return true;
  });
}

const SAVE_DEBOUNCE_MS = 300;

/**
 * Phục hồi thiết lập đã lưu TRƯỚC lần vẽ đầu tiên, rồi TỰ LƯU mỗi khi đổi. Gọi đúng một lần từ
 * `src/main.tsx`, ngay cạnh `initCutSettings()` và cùng lý do: dưới StrictMode một effect chạy hai
 * lần, và khung hình đầu sẽ hiện thư mục trống rồi mới nhảy sang thư mục đã lưu.
 *
 * Chỉ đụng localStorage — KHÔNG gọi native gì ở đây: file này chạy cả trong bản trình duyệt, và
 * người không mở workspace Download không phải trả giá một lượt spawn nào lúc khởi động. Phần
 * native khởi động ở `useStore.initNative()`, khi workspace mount lần đầu.
 */
export function initDownloadSettings(): void {
  const restored = loadDownloadSettings();
  if (restored) {
    useDownloadStore.setState({
      settings: restored.settings,
      clipboardSuggest: restored.clipboardSuggest,
    });
  }

  let timer: number | null = null;
  useDownloadStore.subscribe((state, previous) => {
    if (
      state.settings === previous.settings &&
      state.clipboardSuggest === previous.clipboardSuggest
    ) {
      return;
    }
    if (timer !== null) window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      timer = null;
      const latest = useDownloadStore.getState();
      // `saveDownloadSettings` trả false khi storage bị chặn — thiết lập vẫn sống trong phiên,
      // mất ưu tiên không đáng làm gì ồn ào (cùng thái độ với bên Cut).
      saveDownloadSettings({
        settings: latest.settings,
        clipboardSuggest: latest.clipboardSuggest,
      });
    }, SAVE_DEBOUNCE_MS);
  });
}
