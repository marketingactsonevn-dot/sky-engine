/**
 * CON TRỎ LƯỠI DAO — dựng bằng data-URI ngay trong JS, gán qua `style.cursor`.
 *
 * BA QUYẾT ĐỊNH, MỖI CÁI CÓ LÝ DO ĐO ĐƯỢC:
 *
 * 1. KHÔNG TRỎ TỚI FILE `.svg` TRONG `public/`. Ở bản đóng gói, webview Tauri phục vụ tài nguyên
 *    qua `asset://` chứ không phải đường dẫn tương đối như lúc `npm run dev`, và CSP của app còn
 *    chặn thêm một lớp nữa. Data-URI nằm ngay trong chuỗi, không có yêu cầu mạng nào để hỏng.
 *
 * 2. KHÔNG PHẢI `@utility` TRONG `index.css`, mà là một chuỗi CSS gán thẳng vào `style`. Hai lý
 *    do cùng chiều: (a) `index.css` là file nhiều mũi cùng chạm trong sprint này, một `@utility`
 *    mới ở đó là một xung đột gộp không cần thiết; (b) quan trọng hơn, thẻ card đang mang sẵn
 *    `cursor-grab active:cursor-grabbing` do `cn()` gộp, và `tailwind-merge` KHÔNG biết một tên
 *    tiện ích tự chế nên nó sẽ để cả hai lớp cùng sống rồi thứ tự stylesheet quyết định người
 *    thắng — thứ không ai đoán được khi đọc mã. `style` thắng lớp một cách rõ ràng và có thể
 *    đọc ra từ chính chỗ gán.
 *
 * 3. `encodeURIComponent` CHỨ KHÔNG PHẢI CHÉP THÔ. Dấu `#` trong hex màu cắt cụt data-URI, và
 *    dấu nháy kép trong SVG đụng dấu nháy bọc `url("…")`. Mã hoá một lượt là hết cả hai lớp bẫy
 *    ấy, thay vì phải nhớ escape tay từng ký tự mỗi lần sửa hình.
 *
 * ĐIỂM NÓNG `12 12` nằm ĐÚNG TRÊN đường kẻ dọc x=12 của hình: nhát cắt rơi vào chỗ mũi dao chỉ.
 * Lệch điểm nóng thì mọi nhát cắt lệch đều một khoảng cố định mà không ai đoán ra vì sao.
 * `crosshair` đứng sau làm đường lùi cho trình duyệt từ chối con trỏ tuỳ biến.
 */

/** Đường kẻ cắt + hai lưỡi kéo. Vẽ hai lượt: quầng trắng dày, rồi nét mực mảnh đè lên. */
const SHAPE =
  '<path d="M12 0V24"/>' +
  '<path d="M8 18.2 14.5 8"/>' +
  '<path d="M16 18.2 9.5 8"/>' +
  '<circle cx="6.6" cy="20" r="2.2"/>' +
  '<circle cx="17.4" cy="20" r="2.2"/>';

const SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke-linecap="round">' +
  // Quầng trắng đi trước để nét mực đè lên: con trỏ phải đọc được trên cả nền clip trắng lẫn
  // nền lane tối, mà một nét đơn màu nào cũng chìm ở một trong hai.
  `<g stroke="rgb(255,255,255)" stroke-width="3.5">${SHAPE}</g>` +
  `<g stroke="rgb(16,24,40)" stroke-width="1.5">${SHAPE}</g>` +
  '</svg>';

export const BLADE_CURSOR = `url("data:image/svg+xml,${encodeURIComponent(SVG)}") 12 12, crosshair`;
