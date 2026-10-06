/**
 * SHIM — workspace Cut KHÔNG có bộ primitive riêng.
 *
 * Mã FastCut viết `import { Button, Card } from './ui'` / `'../ui'`; giữ nguyên các dòng import ấy
 * (để diff với bản gốc `App Cut Video Engine/src` còn đọc được) và trỏ tất cả về bộ primitive
 * của host: `src/components/ui/`. Bảy primitive FastCut-only (Callout, Field, KeyCap, ListRow,
 * ProgressBar, StatRow, Toolbar) đã được chép nguyên văn sang đó khi gộp (15/08); bảy cái còn lại
 * (Button, IconButton, Chip, Card, Divider, Switch, SegmentedControl) vốn giống nhau từng dòng mã.
 *
 * Đừng thêm component vào thư mục này. Cần primitive mới → thêm ở `src/components/ui/`.
 *
 * MỘT NGOẠI LỆ, và nó có hạn sử dụng: `ContextMenu.tsx` (19/08, menu chuột phải đổi màu clip) nằm
 * cạnh file này vì đến hôm nay chỉ timeline của Cut có khách hàng cho nó. Nó KHÔNG được xuất qua
 * barrel này — `SegmentCard` import thẳng `'../ui/ContextMenu'` — để cái tên ấy không lẫn vào bộ
 * primitive dùng chung khi chưa phải là. Có khách thứ hai (Retouch, Download) thì chuyển nó sang
 * `src/components/ui/` và xoá đoạn này.
 */
export * from '../../../components/ui';
