/**
 * PHÓNG/THU TOÀN GIAO DIỆN — Shift + «+» / «−».
 *
 * Đây là nguồn duy nhất cho Retouch, Fast Cut, Download và MiniMax. Bản cũ có hai cơ chế:
 * Retouch đổi `font-size`, còn Fast Cut tự đặt `--ui-zoom` và có bộ nút riêng. Hai thang đo đó làm
 * cùng một cửa sổ đổi kích cỡ khác nhau sau mỗi lần chuyển workspace. Nay toàn app dùng CSS
 * `zoom: var(--ui-zoom)` đã khai ở `index.css`; `h-app-shell` và `max-h-dialog` đã chia ngược theo
 * biến này nên shell/dialog vẫn vừa đúng viewport.
 *
 * Lưu theo MÁY (như ngôn ngữ/theme): cỡ giao diện là chuyện của màn hình đang dùng, không phải
 * của ảnh/video — không vào project, preset hoặc undo.
 */

const KEY = 'skyengine.uiScale.v1';
const LEGACY_KEYS = ['retouch.uiScale', 'fastcut.uiZoom.v1'] as const;
const MIN = 0.7;
const MAX = 1.3;
const STEP = 0.05;
/* Header đầy đủ cần khoảng 900 CSS px ở nhánh hẹp. CSS `zoom` làm 1024 px vật lý chỉ còn
   787 px bố cục khi đặt 130%, nên nút XUẤT có thể nằm ngoài cửa sổ dù document không báo tràn.
   Trần động giữ ít nhất 900 px bố cục; màn 1024 vì vậy dừng ở 110%, màn 1280+ vẫn đạt 130%. */
const MIN_SAFE_LAYOUT_WIDTH = 900;
/* Trần theo CẢ CHIỀU CAO (04/09). Cửa sổ 11 inch: 1366×768 trừ menu bar + title bar
   còn ~715 px, `minHeight` Tauri hạ 720 → 640. Ở 110 % một cửa sổ 640 px chỉ còn 582 px bố cục
   — thanh pipeline + sân khấu + timeline không nhét nổi. 620 = 640 / 1,03: cửa sổ thấp nhất mà
   Tauri cho kéo tới thì dừng ở 100 %, 715 px đạt 115 % → 1,1 sau khi làm tròn xuống nấc 0,05. */
const MIN_SAFE_LAYOUT_HEIGHT = 620;
export const UI_SCALE_CHANGED_EVENT = 'skyengine:ui-scale-changed';

function read(): number {
  try {
    const values = [window.localStorage.getItem(KEY), ...LEGACY_KEYS.map((key) => window.localStorage.getItem(key))];
    for (const value of values) {
      const n = Number(value);
      if (value !== null && Number.isFinite(n) && n >= MIN && n <= MAX) return n;
    }
    return 1;
  } catch {
    return 1;
  }
}

/** Mức người dùng muốn và mức đang áp dụng có thể khác nhau khi cửa sổ quá hẹp. */
let preferredScale = 1;
let scale = 1;
let listeningForResize = false;

function safeMax(): number {
  // Trần = min(rộng/900, cao/620): chiều nào chật hơn thì chiều ấy quyết, làm tròn XUỐNG nấc 0,05.
  const raw = Math.min(
    window.innerWidth / MIN_SAFE_LAYOUT_WIDTH,
    window.innerHeight / MIN_SAFE_LAYOUT_HEIGHT,
  );
  const stepped = Math.floor((raw + Number.EPSILON) / STEP) * STEP;
  return Math.min(MAX, Math.max(1, Math.round(stepped * 100) / 100));
}

function apply(): void {
  const root = document.documentElement.style;
  root.fontSize = '';
  if (scale === 1) root.removeProperty('--ui-zoom');
  else root.setProperty('--ui-zoom', scale.toFixed(2));
}

function persist(): void {
  try {
    window.localStorage.setItem(KEY, String(preferredScale));
  } catch {
    /* private mode — vẫn đổi được, chỉ không nhớ qua phiên sau */
  }
}

function announce(): void {
  window.dispatchEvent(new CustomEvent<number>(UI_SCALE_CHANGED_EVENT, { detail: scale }));
}

/** Gọi MỘT lần lúc khởi động (main.tsx) — áp lại cỡ đã lưu từ phiên trước. */
export function initUiScale(): void {
  preferredScale = read();
  scale = Math.min(preferredScale, safeMax());
  apply();
  persist();

  if (!listeningForResize) {
    listeningForResize = true;
    window.addEventListener('resize', () => {
      const next = Math.min(preferredScale, safeMax());
      if (next === scale) return;
      scale = next;
      apply();
      announce();
    });
  }
}

/** Cộng/trừ một nấc; trả về phần trăm SAU khi đổi để nơi gọi báo cho người dùng. */
export function bumpUiScale(direction: 1 | -1): number {
  const next = Math.round((scale + direction * STEP) * 100) / 100;
  preferredScale = Math.min(safeMax(), Math.max(MIN, next));
  scale = preferredScale;
  apply();
  persist();
  announce();
  return Math.round(scale * 100);
}

/** Giá trị live để workspace có hình học riêng (Fast Cut) tính lại clamp ngay sau khi zoom. */
export function getUiScale(): number {
  return scale;
}

/** Một listener chung; caller không cần biết key localStorage hay custom property. */
export function onUiScaleChange(listener: (next: number) => void): () => void {
  const handle = (event: Event) => {
    const next = (event as CustomEvent<number>).detail;
    listener(Number.isFinite(next) ? next : scale);
  };
  window.addEventListener(UI_SCALE_CHANGED_EVENT, handle);
  return () => window.removeEventListener(UI_SCALE_CHANGED_EVENT, handle);
}
