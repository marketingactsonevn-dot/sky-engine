/**
 * «ĐANG GÕ CHỮ?» — cửa chặn chung của mọi bảng phím tắt Retouch (useShortcuts, phím `\` giữ-để-soi
 * của Viewer, Escape của collage, bảng `?`).
 *
 * VÌ SAO CÓ FILE NÀY (RT-01, 22/08): bốn chỗ từng chép cùng một regex `^(INPUT|TEXTAREA|SELECT)$`
 * — coi MỌI <input> là ô nhập, kể cả `<input type="range">` của thanh trượt. WebKit cho range nhận
 * focus khi click, và thanh trượt cố ý giữ focus (mũi tên ← → chỉnh từng nấc), nên sau MỘT cú kéo
 * mọi phím tắt toàn app chết: ⌘Z, 1–9 đổi tab, B so sánh, `\` soi gốc, `,`/`.` chuyển ảnh. Đo jsdom
 * với hook thật: focus=range → ⌘Z không tăng số lần undo, phím «2» không đổi tab. Đây là cử chỉ
 * xảy ra hàng chục lần mỗi ảnh — người dùng phải click ra nền rồi bấm lại.
 *
 * Luật: chỉ là «đang gõ» khi phím bấm sẽ THÀNH KÝ TỰ trong ô — contentEditable, textarea, select
 * (gõ chữ nhảy option), và input kiểu chữ/số/ngày. Range, checkbox, radio, button, color, file
 * không nhận ký tự nào, nên phím tắt phải sống.
 */

/** Các `type` của <input> KHÔNG nhận ký tự gõ — phím tắt đi qua. */
const NON_TEXT_INPUT_TYPES = new Set([
  'range', 'checkbox', 'radio', 'button', 'submit', 'reset', 'image', 'color', 'file',
]);

export function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName;
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (tag !== 'INPUT') return false;
  const type = ((target as HTMLInputElement).type || 'text').toLowerCase();
  return !NON_TEXT_INPUT_TYPES.has(type);
}

/**
 * «MŨI TÊN ← → ĐANG THUỘC VỀ AI?» (UX-11, 22/08) — cửa chặn cho phím đổi ảnh bằng mũi tên.
 *
 * Đo được 8 component nghe `ArrowLeft/Right` trên CHÍNH phần tử của chúng khi có focus (Slider
 * native, AngleDial, CropOverlay, ColorWheel, ColorPickerPopover, CurveEditor, RulerStrip,
 * CompareSlider) — không cái nào `preventDefault` đáng tin để listener toàn cục tránh được. Nên
 * luật là theo NƠI ĐANG CÓ FOCUS: mọi <input> (kể cả range — mũi tên là nấc của nó), select,
 * textarea, vùng sửa chữ, và mọi phần tử tự khai `tabindex` ≥ 0 (dial, khung cắt, bánh màu —
 * chúng nhận focus chỉ để nghe mũi tên) GIỮ phím. Body, <button> (ô dải phim sau một cú bấm —
 * đúng lúc người ta muốn ← →), và phần tử không focus được thì nhả cho phím đổi ảnh.
 */
export function ownsArrowKeys(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target === document.body) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (tag === 'BUTTON' || tag === 'A') return false;
  const tab = target.getAttribute('tabindex');
  return tab !== null && Number(tab) >= 0;
}
