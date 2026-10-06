/**
 * HISTORY SERVICE — keeper of MiniMax's PERSISTENT HISTORY.
 *
 * Cùng tầng bậc modelService/generateService: component → service → (host.ts | sessionPersist).
 * Đường ĐĨA đi qua `lib/sessionPersist.ts` (mượn `save_text_file`/`read_text_file` của cut.rs —
 * ghi ATOMIC tmp+rename, cùng cửa mà phiên Retouch/Fast Cut đang dùng) chứ KHÔNG thêm lệnh Rust
 * mới: file `sessions/minimax-history.json` là một file phiên như mọi file phiên. Cửa invoke
 * của gate «một cửa» không bị chạm — sessionPersist nằm ngoài src/minimax và tự mang invoke
 * của nó (đúng lệ HistoryPanel import components/ui).
 *
 * VÒNG ĐỜI: initHistoryService (mở workspace) → đọc file → hydrate store → probe file mất/còn →
 * treo subscribe: MỌI thay đổi tham chiếu `history` từ đó về sau tự ghi xuống đĩa (debounce
 * 500 ms — một lượt render xong là một lần ghi, không phải một trận ghi). Store vẫn là nguồn
 * sự thật trong RAM; service chỉ là cái bóng của nó trên đĩa.
 */

import { canPersistSessions, loadSessionFile, saveSessionFile } from '../../lib/sessionPersist';
import { buildHistoryDoc, HISTORY_FILE_NAME, parseHistoryDoc } from '../core/history';
import * as host from '../host';
import { useStore } from '../store/useStore';

let daKhoiDong = false;
let henGhi: ReturnType<typeof setTimeout> | null = null;
/** Chữ ký lần ghi gần nhất — hydrate xong subscribe bắn ngay một nhịp, không có phép so này
    là mỗi lần mở app lại một lần ghi vô nghĩa đè lên chính nội dung vừa đọc. */
let chuKyDaGhi = '';

export function initHistoryService(): void {
  if (daKhoiDong) return;
  daKhoiDong = true;
  if (!canPersistSessions()) return; // bản web/jsdom: history sống trong RAM như phase mock

  void (async () => {
    const text = await loadSessionFile(HISTORY_FILE_NAME);
    if (text !== null) {
      try {
        const { items, upscales } = parseHistoryDoc(text);
        chuKyDaGhi = buildHistoryDoc(items, upscales).replace(/"savedAt":"[^"]*",?/, '');
        // Sổ phóng to đổ TRƯỚC: `hydrateHistory` dựng lại Thư viện từ cả hai sổ, nên nó phải
        // là lượt đổ sau cùng — ngược lại thì lưới hiện ra thiếu các bản phóng to cho tới
        // thay đổi kế tiếp.
        useStore.getState().hydrateUpscales(upscales);
        useStore.getState().hydrateHistory(items);
      } catch (e) {
        // File hỏng khung: nói vào console rồi đi tiếp với lịch sử trống — lượt render kế
        // tiếp sẽ ghi đè một bản lành. KHÔNG xoá file ngay: người muốn cứu tay còn cứu được.
        console.error('[minimax] minimax-history.json hỏng, bỏ qua:', e);
      }
    }
    await refreshMissingOutputs();

    // Treo SAU hydrate: từ đây, đổi tham chiếu history = một lệnh ghi (debounce).
    useStore.subscribe((state, prev) => {
      // HAI SỔ, MỘT FILE: đổi bên nào cũng phải ghi — quên `upscales` ở đây là bản phóng to
      // sống trong RAM tới lúc đóng app rồi biến mất, mà Thư viện thì đã khoe nó rồi.
      if (state.history === prev.history && state.upscales === prev.upscales) return;
      if (henGhi !== null) clearTimeout(henGhi);
      henGhi = setTimeout(() => {
        henGhi = null;
        const doc = buildHistoryDoc(useStore.getState().history, useStore.getState().upscales);
        const chuKy = doc.replace(/"savedAt":"[^"]*",?/, '');
        if (chuKy === chuKyDaGhi) return; // nội dung không đổi thật — savedAt không đáng một lần I/O
        chuKyDaGhi = chuKy;
        void saveSessionFile(HISTORY_FILE_NAME, doc);
      }, 500);
    });
  })();
}

/**
 * Re-measure «which files are gone» for EVERY record — called when the workspace opens and after
 * every delete. Outside the Tauri shell there is no disk to measure, so everything counts as present.
 */
export async function refreshMissingOutputs(): Promise<void> {
  if (!host.isTauri()) return;
  // ĐO CẢ HAI SỔ trong MỘT lượt invoke: `missingOutputIds` là danh sách id dùng chung cho cả
  // lưới Thư viện, nên đo thiếu một sổ là các bản phóng to không bao giờ mang được badge
  // «File not found» dù file đã bị dời trong Finder.
  const { history, upscales } = useStore.getState();
  const canDo = [
    ...history.map((h) => ({ id: h.id, path: h.outputPath })),
    ...upscales.map((u) => ({ id: u.id, path: u.outputPath })),
  ];
  if (canDo.length === 0) {
    useStore.getState().setMissingOutputs([]);
    return;
  }
  try {
    const con = await host.probeOutputs(canDo.map((c) => c.path));
    useStore.getState().setMissingOutputs(canDo.filter((_, i) => !con[i]).map((c) => c.id));
  } catch (e) {
    console.error('[minimax] probe outputs hỏng:', host.errorCodeOf(e));
  }
}

/**
 * Delete ONE output video (the UI HAS confirmed by file name). A file already gone
 * (OUTPUT_NOT_FOUND) also takes the success branch: what the user wants is «this card goes away»,
 * and orphan metadata is exactly what must be cleaned without an error loop.
 * Returns the raw error code on a real failure (BUSY, IO_ERROR) — the component translates it via t().
 */
export async function deleteOutput(id: string, outputPath: string): Promise<string | null> {
  if (!host.isTauri()) return null;
  try {
    await host.deleteOutput(outputPath);
  } catch (e) {
    const code = host.errorCodeOf(e);
    if (code !== 'OUTPUT_NOT_FOUND') return code;
  }
  removeStaleEntry(id);
  return null;
}

/**
 * Gỡ bản ghi mà KHÔNG đụng file (nút «Remove from list» khi file đã mất).
 *
 * Gọi CẢ HAI action: id đến từ một thẻ Thư viện, mà thẻ Thư viện nay có thể thuộc sổ nào trong
 * hai sổ. Hai action đều lọc theo id nên gọi nhầm sổ là một no-op — rẻ hơn nhiều so với việc
 * bắt chỗ gọi phải nhớ `kind`, và không có ca nào lọt.
 */
export function removeStaleEntry(id: string): void {
  useStore.getState().removeHistoryItem(id);
  useStore.getState().removeUpscaleItem(id);
}

/** Change the output folder — Rust validates + persists; the store receives the new path. */
export async function chooseOutputDir(): Promise<void> {
  if (!host.isTauri()) return;
  try {
    const dir = await host.chooseOutputDir();
    if (dir !== null) useStore.getState().setOutputDir(dir);
  } catch (e) {
    console.error('[minimax] đổi thư mục xuất hỏng:', host.errorCodeOf(e));
  }
}
