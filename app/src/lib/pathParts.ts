/**
 * TÁCH ĐƯỜNG DẪN — hàm thuần, không phụ thuộc gì (RT-11, 22/08).
 *
 * `ExportDialog.tsx` và `assetLibrary.ts` mỗi nơi từng giữ một bản `dirName`/`baseName` riêng;
 * store cần cùng phép tách để toast «Đã xuất n ảnh vào <thư mục>» nói đúng thư mục engine VỪA
 * GHI (engine tự chọn ~/Desktop khi `outputDir` null — chỉ đường dẫn file trả về mới nói được
 * thật). Gộp về một chỗ để ba bản không lệch nhau ở ca `\` của Windows.
 *
 * 26/08 — GỘP XONG. Ba thân hàm khi ấy **byte-identical**, nên lượt gộp không đổi một hành vi
 * nào. Người dùng hôm nay: `store/useStore.ts` · `components/ExportDialog.tsx` ·
 * `lib/assetLibrary.ts` · `components/panels/DesignPanel.tsx`.
 *
 * ⚠ MỘT BẢN CỐ Ý KHÔNG GỘP: `lib/pick.ts:414 baseNameOf()` trông cùng việc nhưng thân KHÁC —
 * nó viết `path.split(/[\\/]/).pop() ?? path`. Với đường dẫn kết thúc bằng dấu tách (`'a/'`)
 * bản ấy trả `''` còn `baseName()` dưới đây trả `'a/'`, vì `|| path` bắt chuỗi rỗng mà `??`
 * thì không. Gộp là ĐỔI HÀNH VI của cửa nạp ảnh. Muốn gộp thì phải quyết định ca `'a/'` nên ra
 * gì TRƯỚC, rồi mới sửa — đừng gộp vì hai hàm trông giống nhau.
 */

/** Thư mục cha của một đường dẫn (cả `/` lẫn `\`). Không có dấu tách thì trả nguyên chuỗi. */
export function dirName(path: string): string {
  const cut = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'));
  return cut > 0 ? path.slice(0, cut) : path;
}

/** Tên file/thư mục trần — đoạn sau dấu tách cuối. */
export function baseName(path: string): string {
  const parts = path.split(/[\\/]/);
  return parts[parts.length - 1] || path;
}
