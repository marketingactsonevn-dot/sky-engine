/**
 * CẦU DỌN FILE STAGING CHO STORE (mũi FC-LUỒNG, 29/08) — cùng khuôn `noticeBridge`.
 *
 * VÌ SAO: sau khi xoá watermark, nguồn của project trỏ vào một BẢN SẠCH nằm trong sân tạm của
 * app (`watermark.rs::san_xem_truoc`). Khi `clearAll` thu hồi thật mọi nguồn (điểm duy nhất
 * lịch sử bị xoá sạch — cùng chỗ thu hồi objectURL, xem FC-02), các file staging ấy cũng hết
 * người trỏ tới và phải được xoá. Nhưng store KHÔNG được import cầu IPC (`watermarkService`)
 * — store là tầng thuần, gate chạy nó dưới Node không có Tauri — nên nó nói vào một cái loa
 * rỗng; `watermarkSwap` (bên biết IPC) cắm loa thật lúc CutWorkspace mount.
 *
 * `removeSource` KHÔNG đi qua đây, và đó là chủ ý: nguồn vừa gỡ còn sống trong nghĩa địa/ngăn
 * xếp lịch sử để ⌘Z trả lại — xoá file staging của nó lúc ấy là undo trả về một nguồn chết
 * (đúng bài FC-02 với objectURL). File ấy chờ tới `clearAll` hoặc tới lúc thoát app
 * (`watermark::clear_staging` ở `RunEvent::Exit`).
 */

let nguoiDon: ((paths: string[]) => void) | null = null;

/** Cắm loa thật (watermarkSwap) hoặc loa giả (gate). Gọi lại thì thay — không cộng dồn. */
export function setStagedPurger(fn: ((paths: string[]) => void) | null): void {
  nguoiDon = fn;
}

/**
 * Store báo «những đường dẫn nguồn này vừa bị thu hồi thật». Bên nghe tự lọc ra phần là file
 * staging của mình — store không biết (và không cần biết) sân staging nằm đâu.
 */
export function purgeStagedPaths(paths: string[]): void {
  if (paths.length > 0) nguoiDon?.(paths);
}
