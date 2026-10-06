/**
 * HỎI VỎ RUST XEM KHO LUT NẰM ĐÂU — MỘT LẦN, LÚC APP DẬY.
 *
 * ==========================================================================================
 * VÌ SAO CẦN CỬA NÀY KHI ĐÃ CÓ `/health`
 * ==========================================================================================
 * Engine Python khai `lutRoot` qua `/health` từ 19/08, và `useStore.checkHealth()` gọi
 * `setLutRoot()` với giá trị ấy. Đường đó ĐÚNG — nhưng nó chỉ chạy cho workspace **Retouch**.
 *
 * Fast Cut không dựng engine. Mở thẳng Fast Cut (hoặc mở app rồi sang Fast Cut trước khi engine
 * kịp dậy) là KHÔNG ai gọi `setLutRoot`, nên gốc kho đứng nguyên ở đường lùi lúc build. Trên máy
 * dev đường lùi ấy đúng nên bẫy không nổ; trên máy khách nó trỏ vào một thư mục không tồn tại, và
 * `lut3d=file=<hư không>` KHÔNG im lặng như bên Retouch — ffmpeg bỏ cả clip và đỏ nguyên dòng
 * render. Đó là món nợ từng ghi ở §3.0-bis (b) của nhật ký trạng thái & việc cũ (đã bỏ).
 *
 * Vỏ Rust thì luôn có mặt, kể cả khi Python chưa dậy hoặc không bao giờ dậy. Xem `lut_root`
 * trong `src-tauri/src/cut.rs` cho ba nhánh và thứ tự của chúng.
 *
 * ==========================================================================================
 * KHÔNG CÓ ĐUA GIỮA HAI NGUỒN
 * ==========================================================================================
 * Rust và Python tính ra CÙNG một thư mục bằng CÙNG một luật (bản cài → `Contents/Resources/luts`,
 * bản dev → `<repo>/vendor/luts`), chỉ khác tầng hỏi. Ai trả lời sau cũng ghi cùng một giá trị, và
 * `setLutRoot` tự bỏ qua khi giá trị không đổi — không có lần vẽ lại thừa nào.
 */
import { setLutRoot } from './lutLibrary';

/**
 * Đang chạy trong vỏ Tauri hay trong một tab trình duyệt?
 *
 * Chép luật từ `src/cut/engine/native.ts` `isTauri()` thay vì import nó: file này chạy ở lượt nạp
 * ĐẦU TIÊN của app (`main.tsx`), còn `native.ts` kéo theo cả engine của workspace Cut. Một dòng
 * trùng rẻ hơn một cây phụ thuộc bị lôi vào bundle khởi động.
 */
function laTauri(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

/**
 * Hỏi Rust rồi ghi vào `lutLibrary`. Không bao giờ ném.
 *
 * KHÔNG NÉM LÀ CỐ Ý: `main.tsx` gọi hàm này bằng `void` trên đường khởi động, và một lời hứa
 * trượt ở đó là màn hình trắng. Mọi ngã rẽ hỏng — không phải Tauri, lệnh chưa đăng ký, Rust trả
 * `null` vì không nhánh nào có thật — đều để nguyên đường lùi lúc build, thứ vẫn đúng trên máy
 * dev và vẫn HIỆN RA dưới đáy `LutPanel` để người dùng thấy app đang tìm ở đâu.
 */
export async function initLutRoot(): Promise<void> {
  if (!laTauri()) return; // bản web thuần: trình duyệt không đọc được thư mục trên đĩa
  try {
    const { invoke } = await import(/* @vite-ignore */ '@tauri-apps/api/core');
    const goc = await invoke<string | null>('lut_root');
    if (typeof goc === 'string' && goc) setLutRoot(goc);
  } catch {
    /* Đường lùi của `lutLibrary` đã đủ tốt cho ca này — xem khối trên. */
  }
}
