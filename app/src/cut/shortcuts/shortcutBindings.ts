/**
 * Fast Cut keyboard shortcuts: one registry for both execution and the editable shortcut sheet.
 *
 * Chords are stored by `KeyboardEvent.code`, not the printed character. That keeps a binding tied
 * to the physical key when Shift changes `=` to `+` or `/` to `?`, and makes capture identical to
 * matching. The persisted object is deliberately tiny and versioned; a malformed future/old value
 * falls back to defaults instead of disabling the editor keyboard.
 */

// C-15 (05/09 đêm): blob phím tắt hỏng thì về mặc định — và NÓI ra qua loa host, không nuốt lặng.
import { storeNotice } from '../store/noticeBridge';

export const SHORTCUTS_CHANGED_EVENT = 'fastcut:shortcuts-changed';
const STORAGE_KEY = 'fastcut.shortcuts.v1';
const STORAGE_VERSION = 1;
/** Đã báo «blob phím tắt hỏng» trong phiên này chưa — xem catch của `readOverrides`. */
let daBaoBlobHong = false;

/* Tên nhóm hiển thị — chỉ là kiểu, để trường `group` không nhận chuỗi bất kỳ. Bảng phím chung
   (`components/phimtat/`) tự gom nhóm theo THỨ TỰ XUẤT HIỆN trong `SHORTCUT_DEFINITIONS`. */
export type ShortcutGroup = 'Tools' | 'Playback' | 'Navigation' | 'Editing' | 'View' | 'Project';

export const SHORTCUT_DEFINITIONS = [
  { id: 'toolBlade', group: 'Tools', label: 'Blade tool', defaults: ['KeyB'] },
  { id: 'toolSelect', group: 'Tools', label: 'Selection tool', defaults: ['KeyA'] },
  { id: 'toggleMagnet', group: 'Tools', label: 'Main track magnet', defaults: ['KeyP'] },
  { id: 'toggleSnapping', group: 'Tools', label: 'Auto snapping', defaults: ['KeyN'] },
  { id: 'toggleLinkage', group: 'Tools', label: 'Track linkage', defaults: ['Backquote', 'Shift+Backquote'] },

  { id: 'playPause', group: 'Playback', label: 'Play / pause', defaults: ['Space'] },
  { id: 'playForward', group: 'Playback', label: 'Play forward', defaults: ['KeyL'] },
  { id: 'stop', group: 'Playback', label: 'Stop', defaults: ['KeyK'] },
  { id: 'reverse', group: 'Playback', label: 'Run backwards', defaults: ['KeyJ'] },

  { id: 'previousFrame', group: 'Navigation', label: 'Previous frame', defaults: ['ArrowLeft'] },
  { id: 'nextFrame', group: 'Navigation', label: 'Next frame', defaults: ['ArrowRight'] },
  { id: 'previousTenFrames', group: 'Navigation', label: 'Back 10 frames', defaults: ['Shift+ArrowLeft'] },
  { id: 'nextTenFrames', group: 'Navigation', label: 'Forward 10 frames', defaults: ['Shift+ArrowRight'] },
  { id: 'previousCut', group: 'Navigation', label: 'Previous cut point', defaults: ['ArrowUp'] },
  { id: 'nextCut', group: 'Navigation', label: 'Next cut point', defaults: ['ArrowDown'] },
  { id: 'timelineStart', group: 'Navigation', label: 'First frame', defaults: ['Home'] },
  { id: 'timelineEnd', group: 'Navigation', label: 'Last frame', defaults: ['End'] },

  { id: 'splitAtPlayhead', group: 'Editing', label: 'Split at playhead', defaults: ['Mod+KeyB'] },
  { id: 'toggleKeep', group: 'Editing', label: 'Toggle KEEP', defaults: ['KeyV'] },
  { id: 'deleteSelection', group: 'Editing', label: 'Delete selected item', defaults: ['Delete', 'Backspace'] },
  { id: 'deleteLeft', group: 'Editing', label: 'Delete left of playhead', defaults: ['KeyQ'] },
  { id: 'deleteRight', group: 'Editing', label: 'Delete right of playhead', defaults: ['KeyW'] },
  { id: 'keepAll', group: 'Editing', label: 'Mark every clip KEEP', defaults: ['Mod+KeyA'] },
  { id: 'selectAllClips', group: 'Editing', label: 'Select every clip', defaults: ['Mod+Shift+KeyA'] },
  /* ⌘C / ⌘V (HM-FC-34) — chép vùng chọn (lớp phủ đang chọn, không thì các clip đang chọn) và dán
     tại đầu phát. Luật ở `core/boChep.ts`. ⌘V KHÁC `V` trần (GIỮ/BỎ) đúng một phím ⌘ — cùng nếp cặp
     `=` / `⇧=` đã kề nhau ở nhóm View. */
  { id: 'copySelection', group: 'Editing', label: 'Copy the selected clips or overlay', defaults: ['Mod+KeyC'] },
  { id: 'pasteAtPlayhead', group: 'Editing', label: 'Paste at the playhead', defaults: ['Mod+KeyV'] },
  { id: 'undo', group: 'Editing', label: 'Undo', defaults: ['Mod+KeyZ'] },
  { id: 'redo', group: 'Editing', label: 'Redo', defaults: ['Mod+Shift+KeyZ'] },
  { id: 'toggleHistory', group: 'Editing', label: 'Show / hide history', defaults: ['KeyH'] },

  { id: 'zoomTimelineFit', group: 'View', label: 'Fit timeline', defaults: ['Shift+KeyZ'] },
  /* `=` / `−` PHÓNG TO / THU NHỎ THƯỚC (mũi CHỌN-VÀ-PHÍM, 12/09). Trước hôm nay nhóm View có
     ĐÚNG MỘT dòng — ⇧Z «vừa khung» — và nó đi HƯỚNG NGƯỢC LẠI với việc người dựng làm hàng trăm
     lần mỗi buổi: phóng vào một khớp cắt rồi kéo ra. Năm cửa đổi zoom còn lại (hai nút ±, thanh
     trượt, nút VỪA KHUNG, ⌘+lăn) đều cần CHUỘT, nên hai tay đang đặt trên ←/→ và Q/W phải rời
     bàn phím. Premiere · Resolve · CapCut đều đặt cặp này lên `=`/`−`.

     ⚠ KỀ NHAU ĐÚNG MỘT PHÍM SHIFT: `=` / `−` trần là zoom TIMELINE, còn `⇧=` / `⇧−` là phóng /
     thu CẢ GIAO DIỆN (`chung.toHon` / `chung.nhoHon` trong `lib/phimTat/dangKy.ts`, nguồn duy
     nhất là `lib/uiScale.ts`). Premiere cũng kề như vậy và cả bốn dòng đều gán lại được, nhưng
     bảng phím và docs phải NÓI ra chỗ kề ấy chứ không im. */
  { id: 'zoomTimelineIn', group: 'View', label: 'Zoom in', defaults: ['Equal'] },
  { id: 'zoomTimelineOut', group: 'View', label: 'Zoom out', defaults: ['Minus'] },
  /* KHÔNG có dòng `showShortcuts` ở sổ này: bảng phím là của cả app (`lib/phimTat/dangKy.ts`, dòng
     `chung.bangPhim`), một phím cho cả bốn workspace. Thêm một dòng ở đây là HAI listener cùng trả
     lời một cú `?` (bản chung bật/tắt, bản Fast Cut mở) — bảng lúc mở được lúc không. Nút trên thanh
     công cụ timeline gọi thẳng `moBangPhimTat()`. */

  { id: 'openProject', group: 'Project', label: 'Open project', defaults: ['Mod+KeyO'] },
  { id: 'saveProject', group: 'Project', label: 'Save project', defaults: ['Mod+KeyS'] },
] as const satisfies readonly {
  id: string;
  group: ShortcutGroup;
  label: string;
  defaults: readonly string[];
}[];

export type ShortcutActionId = (typeof SHORTCUT_DEFINITIONS)[number]['id'];
export type ShortcutBindings = Record<ShortcutActionId, readonly string[]>;
type ShortcutOverrides = Partial<Record<ShortcutActionId, string[]>>;

const ACTION_IDS = new Set<string>(SHORTCUT_DEFINITIONS.map((definition) => definition.id));

interface StoredShortcutOverrides {
  version: number;
  overrides: ShortcutOverrides;
}

function readOverrides(): ShortcutOverrides {
  if (typeof window === 'undefined') return {};
  try {
    const parsed = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? 'null') as
      | StoredShortcutOverrides
      | null;
    if (!parsed || parsed.version !== STORAGE_VERSION || typeof parsed.overrides !== 'object') return {};
    const clean: ShortcutOverrides = {};
    for (const [id, chords] of Object.entries(parsed.overrides)) {
      if (!ACTION_IDS.has(id) || !Array.isArray(chords) || !chords.every((chord) => typeof chord === 'string')) {
        continue;
      }
      clean[id as ShortcutActionId] = [...new Set(chords)];
    }
    return clean;
  } catch {
    // C-15 (05/09 đêm): blob hỏng thì về mặc định — nhưng NÓI ra, không im. Loa host dịch rồi toast.
    // MỘT LẦN mỗi phiên và HOÃN một nhịp: hàm này chạy trong `useState(() => readShortcutBindings())`
    // của hook và của bảng phím, tức GIỮA LÚC RENDER — `set()` của store host ngay tại đó là cảnh báo
    // «update a component while rendering a different component», và mỗi lần mount là một toast nữa.
    if (!daBaoBlobHong) {
      daBaoBlobHong = true;
      setTimeout(() => storeNotice('warn', 'Saved keyboard shortcuts could not be read, so the defaults are in use. Open Keyboard shortcuts and press Reset all to clear the broken copy.'), 0);
    }
    return {};
  }
}

function writeOverrides(overrides: ShortcutOverrides): void {
  if (typeof window === 'undefined') return;
  const payload: StoredShortcutOverrides = { version: STORAGE_VERSION, overrides };
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  window.dispatchEvent(new CustomEvent(SHORTCUTS_CHANGED_EVENT));
}

export function readShortcutBindings(): ShortcutBindings {
  const overrides = readOverrides();
  return Object.fromEntries(
    SHORTCUT_DEFINITIONS.map((definition) => [
      definition.id,
      Object.prototype.hasOwnProperty.call(overrides, definition.id)
        ? overrides[definition.id as ShortcutActionId] ?? []
        : definition.defaults,
    ]),
  ) as unknown as ShortcutBindings;
}

export function setShortcutBinding(id: ShortcutActionId, chord: string): void {
  const overrides = readOverrides();
  overrides[id] = [chord];
  writeOverrides(overrides);
}

export function replaceConflictingShortcut(
  id: ShortcutActionId,
  chord: string,
  conflictId: ShortcutActionId,
): void {
  const overrides = readOverrides();
  overrides[id] = [chord];
  overrides[conflictId] = [];
  writeOverrides(overrides);
}

export function resetShortcutBinding(id: ShortcutActionId): void {
  const overrides = readOverrides();
  delete overrides[id];
  writeOverrides(overrides);
}

export function resetAllShortcutBindings(): void {
  if (typeof window === 'undefined') return;
  window.localStorage.removeItem(STORAGE_KEY);
  window.dispatchEvent(new CustomEvent(SHORTCUTS_CHANGED_EVENT));
}

export function findShortcutConflict(
  id: ShortcutActionId,
  chord: string,
  bindings: ShortcutBindings,
): ShortcutActionId | null {
  for (const definition of SHORTCUT_DEFINITIONS) {
    if (definition.id !== id && bindings[definition.id].includes(chord)) return definition.id;
  }
  return null;
}

/** Return a stable chord for capture/matching, or null for a modifier-only press. */
export function shortcutChordFromEvent(event: KeyboardEvent): string | null {
  if (event.code === 'MetaLeft' || event.code === 'MetaRight' || event.code === 'ControlLeft' ||
      event.code === 'ControlRight' || event.code === 'AltLeft' || event.code === 'AltRight' ||
      event.code === 'ShiftLeft' || event.code === 'ShiftRight') {
    return null;
  }
  const parts: string[] = [];
  if (event.metaKey || event.ctrlKey) parts.push('Mod');
  if (event.altKey) parts.push('Alt');
  if (event.shiftKey) parts.push('Shift');
  parts.push(event.code || event.key);
  return parts.join('+');
}

export function matchShortcutEvent(
  event: KeyboardEvent,
  bindings: ShortcutBindings,
): ShortcutActionId | null {
  const chord = shortcutChordFromEvent(event);
  if (!chord) return null;
  return SHORTCUT_DEFINITIONS.find((definition) => bindings[definition.id].includes(chord))?.id ?? null;
}

const CODE_LABELS: Record<string, string> = {
  Space: 'Space',
  ArrowLeft: '←',
  ArrowRight: '→',
  ArrowUp: '↑',
  ArrowDown: '↓',
  Backquote: '`',
  Equal: '=',
  Minus: '−',
  Slash: '/',
  Delete: 'Delete',
  Backspace: 'Backspace',
  Home: 'Home',
  End: 'End',
};

export function formatShortcutChord(chord: string): string {
  const mac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad|iPod/.test(navigator.userAgent);
  return chord
    .split('+')
    .map((part) => {
      if (part === 'Mod') return mac ? '⌘' : 'Ctrl';
      if (part === 'Alt') return mac ? '⌥' : 'Alt';
      if (part === 'Shift') return mac ? '⇧' : 'Shift';
      if (part.startsWith('Key')) return part.slice(3);
      if (part.startsWith('Digit')) return part.slice(5);
      return CODE_LABELS[part] ?? part;
    })
    .join(' + ');
}
