/**
 * KHUNG CẮT — bốn mép THẬT SỰ còn chỗ quanh một phần tử neo, tính theo tổ tiên CẮT gần nhất
 * (`overflow` khác `visible`) chứ không theo cửa sổ.
 *
 * VÌ SAO KHÔNG HỎI `window` (05/09): phép đo `window.innerHeight` đúng khi popover sống trong một
 * cột panel chạy suốt chiều cao app, và SAI ngay khi nút mở nằm trong một hộp thoại: `<DialogShell>`
 * là `overflow-hidden` cao `max-h-dialog`, nên cửa sổ có thể còn 400px bên dưới nút trong khi hộp
 * chỉ còn 250 — 150px chênh ấy là phần bị CẮT, không phải phần cuộn tới được. Đo được ngày ghi
 * luật (hộp «Tài liệu mới», 1280×800): nút ở y≈400, phép đo cũ thấy «dưới 400 < 420, trên 400 >
 * dưới» ⇒ lật LÊN, popover cao 673 nên đỉnh rơi xuống −290 trong khi cột hộp bắt đầu ở 147 —
 * 437px không tài nào tới được, kể cả cuộn (cột có `scrollHeight === clientHeight`, tràn LÊN không
 * sinh vùng cuộn).
 *
 * VÌ SAO Ở `ui/` (05/09, R-02): hàm này ra đời trong `ColorPickerPopover` cho chiều DỌC (lật
 * lên/xuống). Cùng ngày `PopoverAnchor` cần đúng phép đo ấy cho chiều NGANG (hộp `w-64` canh phải
 * mọc ở x = −19 khi nút «Buổi chụp» đứng sát mép trái ở 1024px) — và §I-7 nói thứ hai nơi dùng
 * chung phải ở `components/ui/`. Một phép đo, hai popover; không đẻ cách thứ hai.
 */
export interface KhungCat {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

export function khungCat(el: HTMLElement | null): KhungCat {
  let node = el?.parentElement ?? null;
  let top = 0;
  let bottom = window.innerHeight;
  let left = 0;
  let right = window.innerWidth;
  while (node && node !== document.body) {
    const cs = window.getComputedStyle(node);
    if (cs.overflowY !== 'visible' || cs.overflowX !== 'visible') {
      const r = node.getBoundingClientRect();
      top = Math.max(top, r.top);
      bottom = Math.min(bottom, r.bottom);
      left = Math.max(left, r.left);
      right = Math.min(right, r.right);
    }
    node = node.parentElement;
  }
  return { top, bottom, left, right };
}
