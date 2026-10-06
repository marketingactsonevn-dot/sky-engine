/**
 * CHỐT GHI PHIÊN KHI ĐÓNG CỬA SỔ (trả nợ 19/08, làm 20/08, sửa thứ tự 22/08 — SH-01).
 *
 * Ba mạch tự-lưu (Retouch, Fast Cut, Design) đều debounce ~1 giây và cùng chốt bằng
 * `visibilitychange` — đủ cho ⌘H hay đổi app, nhưng đóng cửa sổ là một cuộc đua: sự kiện có bắn
 * thì tiến trình cũng chết TRƯỚC khi cú ghi async kịp chạm đĩa. Ba module TỪNG ghi chú đúng món
 * nợ này («onCloseRequested cần thêm quyền window trong capabilities — chưa làm»); đây là chỗ trả.
 * Cả ba câu ấy nay đã gỡ khỏi mã (chỗ cuối — `cut/services/sessionAutosave.ts` — gỡ 23/08), nên
 * grep câu đó không còn hit: nợ đã trả chứ không phải mất file.
 *
 * CƠ CHẾ (thứ tự là bắt buộc — lõi thuần ở `flushOnCloseCore.ts`, có gate):
 *   1. `onCloseRequested` chặn cú đóng (preventDefault, đồng bộ).
 *   2. HỎI Rust `confirm_quit_if_busy`: không việc dở → true ngay; đang xuất lô / cắt / tải →
 *      hộp thoại native «Thoát / Ở lại» TRONG LÚC CỬA SỔ CÒN NGUYÊN. «Ở lại» → dừng ở đây, cửa
 *      sổ không bị đụng. (Bản 20/08 destroy trước rồi Rust mới hỏi ở ExitRequested — sự kiện chỉ
 *      phát SAU khi cửa sổ cuối đã Destroyed — «Ở lại» là app zombie không cửa sổ.)
 *   3. Đợi MỌI việc flush đã đăng ký (trần 3 s), rồi tự `destroy()`.
 *
 * ⌘Q ĐI CÙNG ĐƯỜNG NÀY (SH-02): menu Quit mặc định của Tauri gọi thẳng `terminate:` của AppKit,
 * không phát CloseRequested — nên `lib.rs` dựng menu riêng, mục Quit gọi `main.close()`, tức vào
 * đúng chốt này. Nút đỏ, ⌘W, ⌘Q: một cửa.
 *
 * Quyền đi kèm nằm ở `src-tauri/capabilities/default.json`: `core:window:allow-destroy`
 * (không có nó thì destroy() bị từ chối và cửa sổ KHÔNG BAO GIỜ đóng được — tệ hơn cả mất 1s
 * thao tác, nên có lưới an toàn bên dưới).
 *
 * VÌ SAO LÀ REGISTRY CHỨ KHÔNG IMPORT BA MODULE: flushOnClose mà import store là lặp lại đúng
 * vòng tròn đã làm sập app 20/08 (thumbnailService ↔ store). Ở đây ai cần flush thì tự đăng ký;
 * module này không biết gì về ai.
 */

import { xuLyYeuCauDong } from './flushOnCloseCore';

type ViecFlush = () => Promise<void>;

const cacViec: ViecFlush[] = [];

/** Đăng ký một việc phải chạy XONG trước khi cửa sổ được phép đóng. Trả hàm gỡ đăng ký. */
export function registerFlushOnClose(viec: ViecFlush): () => void {
  cacViec.push(viec);
  return () => {
    const i = cacViec.indexOf(viec);
    if (i >= 0) cacViec.splice(i, 1);
  };
}

let dangDong = false;

/*
 * TRẦN 3 GIÂY — lưới an toàn quan trọng hơn cú ghi cuối. Một việc flush treo (đĩa mạng
 * chết, engine kẹt) mà không có trần thì thoát thành «app không tắt được», và người dùng
 * sẽ force-quit — tức vẫn mất cú ghi, CỘNG THÊM ấn tượng app đơ. 3s là hơn 30 lần thời
 * gian ghi phiên đo được (~90ms); chạm trần nghĩa là có chuyện khác đang hỏng.
 */
const TRAN_FLUSH_MS = 3000;

/**
 * Gắn chốt vào cửa sổ hiện tại. Bản web không có Tauri thì thoát êm — visibilitychange của từng
 * module vẫn là lưới của môi trường đó.
 */
export async function initFlushOnClose(): Promise<void> {
  if (!('__TAURI_INTERNALS__' in window)) return;
  try {
    const { getCurrentWindow } = await import(/* @vite-ignore */ '@tauri-apps/api/window');
    const { invoke } = await import(/* @vite-ignore */ '@tauri-apps/api/core');
    const w = getCurrentWindow();
    await w.onCloseRequested(async (event) => {
      // Lượt destroy() của chính mình cũng bắn CloseRequested lần nữa ở một số đời Tauri —
      // không có cờ này là tự chặn mình và treo vĩnh viễn. Cờ cũng chặn cú bấm ⌘Q thứ hai
      // trong lúc hộp thoại «Thoát / Ở lại» đang mở.
      if (dangDong) return;
      dangDong = true;
      const ketQua = await xuLyYeuCauDong({
        preventDefault: () => event.preventDefault(),
        hoiTruocKhiThoat: () => invoke<boolean>('confirm_quit_if_busy'),
        cacViec,
        destroy: () => w.destroy(),
        tranMs: TRAN_FLUSH_MS,
        setTimeout: (fn, ms) => window.setTimeout(fn, ms),
      });
      // «Ở lại»: cửa sổ còn nguyên, và lần đóng sau phải được hỏi lại.
      if (ketQua === 'o-lai') dangDong = false;
    });
  } catch {
    // Không gắn được (API đổi đời, quyền thiếu) thì thôi — visibilitychange vẫn còn đó.
    dangDong = false;
  }
}
