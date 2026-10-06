/**
 * MENU CHUỘT PHẢI — hộp nhỏ mở ĐÚNG CHỖ CON TRỎ, đi qua portal ra `body`.
 *
 * VÌ SAO KHÔNG DÙNG LẠI `PopoverAnchor` (`src/components/ui/ConfirmPopover.tsx`): nó neo
 * `absolute top-full right-0` bên trong một thẻ bọc `relative`, tức là neo vào MỘT CÁI NÚT chứ
 * không vào con trỏ, và nó luôn mở xuống. Menu này bật ra từ một clip nằm trong `div.cut-scroll`
 * — một pane `overflow-x-auto overflow-y-hidden` — nên một hộp `absolute` sẽ bị pane cắt cụt
 * ngay khi clip ở gần mép phải. Portal ra `body` + `position: fixed` là cách thoát khỏi cái kéo ấy.
 *
 * VÌ SAO `role="dialog"` CHỨ KHÔNG PHẢI `role="menu"`, dù nó là menu chuột phải. Bảng phím của Cut
 * (`cut/hooks/useKeyboardShortcuts.ts`) nghe ở giai đoạn CAPTURE trên `window` và tự tránh đường
 * khi `isDialogOpen()` thấy một `[aria-modal="true"]` hoặc `[role="dialog"]` trong DOM. Một hộp
 * mang `role="menu"` KHÔNG khớp hai selector ấy, nên ↑/↓ sẽ vừa chạy tiêu điểm trong menu VỪA nhảy
 * cut point của timeline, và Space vừa bấm nút vừa chạy video. Không cứu được bằng cách nghe
 * capture từ trong menu: hub đăng ký từ lúc mount `CutWorkspace`, menu mount sau, nên listener của
 * menu LUÔN chạy sau hub trên cùng một target.
 * `role="dialog"` không phải mẹo vặt ở đây — đó là tiền lệ sẵn có của repo: `PopoverAnchor` cũng
 * mang đúng vai ấy cho hộp bật ra của nó, và chú thích trong chính `isDialogOpen()` đã kể lại việc
 * đó. Hộp này quả thực hành xử như một hộp thoại nhỏ: nó chiếm tiêu điểm, Escape đóng, bấm ra
 * ngoài đóng. Cái mất là ngữ nghĩa «menu» cho trình đọc màn hình; cái được là bảng phím không chạy
 * hai việc trên một phím. Đổi lại được khi nào hub biết nhìn thêm một dấu hiệu nữa.
 */
import React from 'react';
import { createPortal } from 'react-dom';
import { cn } from '../../../components/ui/cn';

/** Khoảng cách tối thiểu tới mép màn hình khi hộp phải lật vào trong. */
const EDGE_PAD = 8;

export interface ContextMenuProps {
  /** Toạ độ CLIENT của cú chuột phải (`e.clientX` / `e.clientY`). */
  x: number;
  y: number;
  onDismiss: () => void;
  /** Tên của hộp cho trình đọc màn hình — bắt buộc, vì hộp không có tiêu đề nhìn thấy được. */
  label: string;
  children: React.ReactNode;
  /** Bề rộng hộp, để tính lật mép. Mặc định 224. */
  width?: number;
}

export function ContextMenu({ x, y, onDismiss, label, children, width = 224 }: ContextMenuProps) {
  const box = React.useRef<HTMLDivElement>(null);
  const [pos, setPos] = React.useState({ left: x, top: y });

  /* Lật vào trong màn hình SAU khi đo chiều cao THẬT. Đoán chiều cao là cách chắc chắn để một hộp
     tám dòng bị cụt hai dòng cuối ở đáy màn hình. `useLayoutEffect` + `setState` được React xả
     đồng bộ TRƯỚC khi vẽ, nên tuy có hai lượt render thì mắt vẫn chỉ thấy một vị trí — không cần
     mẹo `visibility: hidden` cho lượt đầu. */
  React.useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const h = el.offsetHeight;
    /*
     * CHIA CHO `zoom` — nếu không, hộp mọc lệch khỏi con trỏ và người dùng bấm trượt mọi thứ
     * bên trong nó.
     *
     * Cả app chạy dưới `zoom: var(--ui-zoom)` trên `:root` (mặc định 1, dải 0,7–1,3 —
     * `lib/uiScale.ts`). `position: fixed` KHÔNG thoát khỏi zoom của tổ tiên: ở 0,8, `left: 480px`
     * vẽ ra 480 × 0,8 = 384px. Đo thật 20/08: chuột phải tại (480, 583) cho hộp hiện ở
     * (384, 466) — lệch gần 120px, tức người dùng nhắm vào một ô màu và bấm trúng khoảng trống
     * bên cạnh. Triệu chứng họ thấy chỉ là «chọn màu không đổi màu», không ai đoán ra là hình học.
     *
     * `x`/`y` đến từ `clientX`/`clientY`, vốn đã ở hệ toạ độ SAU zoom; chia lại cho zoom là đưa
     * chúng về hệ mà thuộc tính `left`/`top` của phần tử này đang nói. Mép màn hình cũng phải quy
     * đổi theo, nếu không thì luật lật-vào-trong lại kẹp theo một khung sai cỡ.
     */
    const zoom = Number(getComputedStyle(document.documentElement).zoom) || 1;
    const wKhaDung = window.innerWidth / zoom;
    const hKhaDung = window.innerHeight / zoom;
    setPos({
      left: Math.max(EDGE_PAD, Math.min(x / zoom, wKhaDung - width - EDGE_PAD)),
      top: Math.max(EDGE_PAD, Math.min(y / zoom, hKhaDung - h - EDGE_PAD)),
    });
  }, [x, y, width]);

  React.useEffect(() => {
    /* `mousedown` chứ không `click` — cùng lý lẽ đã ghi ở `PopoverAnchor`: một cú bấm ra ngoài rơi
       vào nút khác thì `click` chạy SAU khi nút kia xử lý xong, nên hộp còn mở thêm một nhịp và
       người dùng thấy hai thứ chồng nhau. */
    const onDown = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) onDismiss();
    };
    /* Cuộn timeline mà menu đứng yên tại toạ độ cũ là menu đang trỏ nhầm clip. Đóng, đừng đi theo.
       `capture` để bắt cả cuộn của pane con — cuộn ở đâu cũng đóng, đúng thói quen menu hệ điều
       hành và rẻ hơn nhiều so với việc bám theo một phần tử đang trôi. */
    const onGone = () => onDismiss();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        // Nuốt: Escape này là để đóng hộp, không phải để huỷ một cử chỉ kéo nào khác.
        e.stopPropagation();
        e.preventDefault();
        onDismiss();
        return;
      }
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'Home' && e.key !== 'End') {
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      const items = Array.from(
        box.current?.querySelectorAll<HTMLElement>('[data-menu-item]:not([disabled])') ?? [],
      );
      if (items.length === 0) return;
      const at = items.indexOf(document.activeElement as HTMLElement);
      const next =
        e.key === 'Home'
          ? 0
          : e.key === 'End'
            ? items.length - 1
            : e.key === 'ArrowDown'
              ? (at + 1) % items.length
              : (at - 1 + items.length) % items.length;
      items[next].focus();
    };
    document.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('scroll', onGone, true);
    window.addEventListener('resize', onGone);
    window.addEventListener('blur', onGone);
    return () => {
      document.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('scroll', onGone, true);
      window.removeEventListener('resize', onGone);
      window.removeEventListener('blur', onGone);
    };
  }, [onDismiss]);

  /* Tiêu điểm vào mục ĐẦU khi mở, và TRẢ LẠI chỗ cũ khi đóng — bài học UI-20 đã tái phát ba lần ở
     `ShortcutsDialog`: không trả thì tiêu điểm rơi về <body> và người dùng bàn phím phải Tab lại từ
     đầu header. Mục đầu ở đây là một ô màu, không phải nút phá, nên không vướng luật «tiêu điểm
     vào nút an toàn» của `ConfirmPopover`. */
  React.useEffect(() => {
    const restoreTo = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    box.current?.querySelector<HTMLElement>('[data-menu-item]')?.focus();
    return () => restoreTo?.focus();
  }, []);

  /*
   * TƯỜNG CHẶN NỔI BỌT — chính là thuốc của bug «có bảng màu nhưng không chọn được» (21/08).
   *
   * Portal chỉ dời hộp trong DOM; sự kiện React vẫn NỔI BỌT THEO CÂY REACT về SegmentCard đứng
   * sau menu. Đo bằng gate `verify-color-pick.ts`: cú pointerdown lên một ô màu lọt vào
   * `handlePointerDown` của card → card mở gesture kéo và `setPointerCapture` → trình duyệt dời
   * pointerup/mouseup về card, và theo luật UI Events cú `click` chỉ nổ ở TỔ TIÊN CHUNG của nơi
   * mousedown với nơi mouseup — tức `body`, vì menu KHÔNG nằm trong card trên DOM. onClick của ô
   * màu không bao giờ chạy: người dùng thấy «bấm không ăn» và menu không thèm đóng. Đang cầm
   * LƯỠI DAO thì cùng cú bấm ấy còn thành một nhát cắt oan vào clip dưới menu.
   *
   * Chặn ở VỎ HỘP chứ không preventDefault: focus bằng chuột trong menu phải sống (bài UI-14),
   * và listener `mousedown` trên `document` (đóng-khi-bấm-ra-ngoài) không đi qua đây nên không
   * suy suyển. `contextmenu` chặn kèm preventDefault: chuột phải NGAY TRONG menu mà thả xuống
   * card là menu nhảy theo toạ độ mới — vô nghĩa; mà thả cho trình duyệt là hai menu chồng nhau.
   */
  const chan = (e: React.SyntheticEvent) => e.stopPropagation();

  return createPortal(
    <div
      ref={box}
      role="dialog"
      aria-label={label}
      onPointerDown={chan}
      onPointerUp={chan}
      onMouseDown={chan}
      onMouseUp={chan}
      onClick={chan}
      onDoubleClick={chan}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      style={{ left: pos.left, top: pos.top, width }}
      /* Bộ ba `rounded-card` + `border-hairline` + `shadow-raised` là đúng hình mà `PopoverAnchor`
         đang dùng cho popover của nó — một mặt nổi trong app này đã có hình rồi, không phát minh
         thêm cái thứ hai. */
      className={cn('fixed z-50 rounded-card border border-hairline bg-surface p-1.5 shadow-raised')}
    >
      {children}
    </div>,
    document.body,
  );
}

/**
 * Một dòng của menu. `data-menu-item` là hợp đồng với bộ điều hướng phím ở trên — dùng thuộc tính
 * dữ liệu chứ không dùng `role="menuitem"`, vì hộp bọc mang `role="dialog"` (xem chú thích đầu
 * file) và một `menuitem` không nằm trong `menu` là ARIA sai.
 */
export function ContextMenuItem({
  children,
  onSelect,
  className,
  ...rest
}: { children: React.ReactNode; onSelect: () => void } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      data-menu-item=""
      onClick={onSelect}
      /* ═══ `className` PHẢI ĐI QUA `cn`, KHÔNG ĐƯỢC ĐỂ `{...rest}` MANG NÓ (09/09) ═══════════
         Bản trước viết `className="…"` RỒI `{...rest}` ngay dưới. JSX lấy thuộc tính SAU ĐÈ
         thuộc tính trước, nên bất kỳ chỗ gọi nào truyền `className` đều XOÁ SẠCH bộ lớp nền —
         không còn `flex`, không còn `items-center`, không còn `gap-2`, không còn `w-full`.
         Nút rơi về `display: inline-block`, và icon + chữ thành hai mẩu inline tự xuống hàng.
         ĐÚNG LỖI BOSS BÁO 09/09 («nút remove bị lỗi UI xuống hàng»): trong menu của dải audio
         chỉ mình dòng XOÁ truyền `className` (màu `text-danger`), nên chỉ mình nó gãy — hai
         dòng còn lại không truyền gì nên trông vẫn đúng, và đó là lý do lỗi này khó thấy.
         `cn` đã có sẵn ở đầu file: gộp, không thay. */
      className={cn(
        'flex h-control-sm w-full items-center gap-2 rounded-control px-2 text-left text-body text-ink transition-colors hover:bg-sunken focus-visible:bg-sunken',
        /* Dòng TẮT phải trông tắt (R05 — menu khối audio trên hàng khoá): bộ điều hướng phím đã bỏ qua `[disabled]`. */
        'disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent',
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
}
