/**
 * TAB ĐANG MỞ CỦA TRUNG TÂM CẤU HÌNH — một context nhỏ để các mục workspace tự chia phần (05/09).
 *
 * VÌ SAO CÓ. Feedback 05/09 mục 3: Config Hub «chia thành quá nhiều mục nhỏ, kiến trúc thông tin vụn,
 * khó quét». Bản design lại xếp cả bốn hub vào cùng MỘT bộ tab — Engine & model · Mặc định · Nâng cao
 * · Hệ thống — và chỉ vẽ tab đang mở. Nhưng nội dung của Fast Cut / Download / MiniMax không sống trong
 * `ControlCenter.tsx`: vỏ app bơm chúng qua slot (`cutSlot`, `downloadSlot`, `minimaxSlot`) vì màn
 * hình ấy cố ý không biết store của workspace nào. Mỗi slot là MỘT component giữ chung state (FFmpeg,
 * whisper, tham số watermark…) cho cả năm section cũ, nên không thể bổ nó làm ba component mà không
 * nhân ba lượt hỏi IPC và không tạo ra ba bản state sẽ lệch nhau.
 *
 * Cách rẻ nhất giữ MỘT instance: ControlCenter đặt tab đang mở vào context, slot đọc context và chỉ vẽ
 * phần thuộc tab ấy. Slot vẫn đứng ở đúng một chỗ trong cây suốt mọi lượt đổi tab, nên state và hiệu
 * ứng nạp của nó không chạy lại — đổi tab không phải mở lại drawer.
 *
 * KHÔNG CÓ PROVIDER ⇒ `null` ⇒ VẼ ĐỦ. Các gate dựng section trần (`verify-model-ui` dựng
 * `SettingsPanel`, `verify-watermark-ui` đọc `CutSettingsSection`) không bọc provider; với chúng section
 * phải trông y như trước — đủ mọi phần. Đó là lý do `useHienOTab` trả `true` khi không có context, chứ
 * không phải một mặc định ngẫu nhiên.
 *
 * DỌN 06/09: file này từng có thêm `useHubTab()` (đọc thẳng tab đang mở) và một `rutGonDuong()`.
 * Cả hai chết ngay từ lượt viết — không ai gọi. `rutGonDuong` còn là một cái bẫy đọc: có MỘT hàm
 * cùng tên đang sống ở `lib/telemetry.ts` (một tham số, `verify-telemetry.ts` gọi nó), nên grep
 * theo tên trả về hàng chục dòng làm bản ở đây trông như đang được dùng; và chú thích của nó hứa
 * «cùng phép rút mà `ModelCard` dùng» trong khi `ModelCard` đã bỏ hẳn lối rút ấy. Ai cần rút
 * đường: dùng bản của `telemetry.ts`.
 */
import React from 'react';

/** Bốn tab, đúng thứ tự hiện trên thanh. Workspace không có phần «Nâng cao» thì thanh bỏ tab ấy. */
export type HubTab = 'engine' | 'macdinh' | 'nangcao' | 'hethong';

const HubTabContext = React.createContext<HubTab | null>(null);

export const HubTabProvider = HubTabContext.Provider;

/** Phần dành cho `tab` có được vẽ lúc này không — ngoài provider thì luôn có. */
export function useHienOTab(tab: HubTab): boolean {
  const hienTai = React.useContext(HubTabContext);
  return hienTai === null || hienTai === tab;
}
