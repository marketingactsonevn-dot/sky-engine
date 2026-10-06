/**
 * MỘT chỗ trả lời «máy này là Mac hay không» — cho nhãn phím tắt (17/08).
 *
 * Trước đây `Header.tsx` và `ShortcutsOverlay.tsx` mỗi bên chép một bản, còn workspace Cut thì
 * hardcode thẳng chuỗi '⌘Z' trong tooltip — bản chạy Windows hiện ký hiệu Mac. Ba bảng phím tắt,
 * một sự thật: gom về đây.
 *
 * Đọc `userAgent` chứ không `navigator.platform`: `platform` đã deprecated và trong webview Tauri
 * trên macOS có thể trả chuỗi rỗng — lúc đó cả app hiện "Ctrl" trên máy Mac.
 */
export const IS_MAC =
  typeof navigator !== 'undefined' && /mac|iphone|ipad/i.test(navigator.userAgent ?? '');

/** `⌘Z` trên Mac, `Ctrl+Z` nơi khác. */
export function mod(key: string): string {
  return IS_MAC ? `⌘${key}` : `Ctrl+${key}`;
}

/** `⌘⇧Z` trên Mac, `Ctrl+Shift+Z` nơi khác. */
export function modShift(key: string): string {
  return IS_MAC ? `⌘⇧${key}` : `Ctrl+Shift+${key}`;
}
