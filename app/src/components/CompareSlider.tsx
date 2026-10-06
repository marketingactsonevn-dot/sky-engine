/**
 * THE SPLIT DIVIDER — `<SplitDivider>` trong khung app (xem `components/Shell.tsx`).
 *
 * Một đường dọc trên khung ảnh. BÊN TRÁI đường là ảnh gốc, BÊN PHẢI là ảnh đã chỉnh. Quy ước đó
 * không phải lựa chọn tự do: `<StageImage kind="after">` bị cắt bằng `clip-path: inset(0 0 0 X%)`,
 * tức là ăn mòn từ mép TRÁI, nên `value` vừa là vị trí đường kẻ vừa là con số đưa thẳng vào
 * `clip-path`. Một con số, một ý nghĩa — không có chỗ để đảo nhầm chiều.
 *
 * `value` = 0 → after phủ kín (chế độ After).  `value` = 100 → after bị cắt hết (chế độ Original).
 * Nhờ vậy ba chế độ xem dùng CHUNG một cơ chế thay vì `viewMode` mọc ra ba nhánh render riêng.
 *
 * ============================================================================================
 * VÌ SAO `value` LÀ STATE CỤC BỘ CỦA `<Stage>`, KHÔNG PHẢI CỦA STORE — §2.1
 * ============================================================================================
 * Nó đổi 60 lần/giây khi kéo. zustand v5 trả object mới mỗi `set()`, nên mỗi khung hình của cú kéo
 * sẽ ép panel tham số 360px (khoảng 25 slider) render lại. Component này vì thế là CONTROLLED bởi
 * cha trực tiếp của nó và không chạm tới store.
 *
 * ============================================================================================
 * BÀN PHÍM LÀ YÊU CẦU, KHÔNG PHẢI PHẦN THƯỞNG
 * ============================================================================================
 * Đường chia là một control có giá trị liên tục, nên nó là `role="slider"` thật: `Tab` tới được,
 * mũi tên đi 1%, `Shift` đi 10%, `Home`/`End` về hai mép. Nếu chỉ kéo được bằng chuột thì với
 * người dùng bàn phím nó không phải control, nó là hình trang trí.
 *
 * Ba phím tắt toàn cục `[` / `]` (§7) đi 3% một bước và do `useKeyboardShortcuts()` bind — không
 * phải ở đây, vì §7 nói rõ chỉ có MỘT listener `keydown` trên `window` trong cả app. Hằng số bước
 * đó export ở dưới để hai nơi không tự chọn hai con số.
 */
/* SỔ NEO «§»: «§N»/«§N.M» trơ trong file này trỏ vào bản mô tả màn hình cũ (xoá 02/08, không còn
   bản đọc lại); sổ mục của nó — tấm bản đồ duy nhất còn lại — ở đầu `src/App.tsx`. */

import React from 'react';
import { ChevronsLeftRight } from 'lucide-react';
import { cn } from './ui/cn';
import { useT } from '../lib/i18n';

/** Vị trí đường chia ứng với từng `viewMode` (§1.2: `orig` → 100, `split` → 50, `after` → 0).
 *  `ab` → 0 như `after`: ở A/B ảnh after phải phủ kín KHUNG CỦA NÓ (khung phải) — ảnh gốc nằm
 *  ở khung trái RIÊNG, không đi qua clip-path. Map này phủ đủ mọi `ViewMode` vì `Viewer` tra
 *  `SPLIT_FOR_VIEW[mode]` — thêm chế độ mà quên thêm key là compiler kêu ngay tại chỗ tra. */
export const SPLIT_FOR_VIEW = { orig: 100, split: 50, after: 0, ab: 0 } as const;

export interface CompareSliderProps extends Omit<React.HTMLAttributes<HTMLDivElement>, 'onChange'> {
  /** 0…100. Vị trí đường chia tính từ mép TRÁI khung ảnh. */
  value: number;
  onChange: (value: number) => void;
  /** Đang kéo hay không — cha dùng nó để tắt `transition` trên clip-path. */
  onDraggingChange?: (dragging: boolean) => void;
  disabled?: boolean;
}

function clamp(value: number): number {
  return value < 0 ? 0 : value > 100 ? 100 : value;
}

export function CompareSlider({
  value,
  onChange,
  onDraggingChange,
  disabled = false,
  className,
  ...rest
}: CompareSliderProps) {
  const t = useT();
  const trackRef = React.useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = React.useState(false);

  const setDrag = React.useCallback(
    (next: boolean) => {
      setDragging(next);
      onDraggingChange?.(next);
    },
    [onDraggingChange],
  );

  /**
   * Đổi toạ độ con trỏ thành phần trăm.
   *
   * Đo trên `trackRef` — cái phủ kín KHUNG ẢNH — chứ không đo trên chính thanh kéo, vì thanh kéo di
   * chuyển theo con trỏ và một hệ quy chiếu biết chạy thì mỗi lần đo lại ra một gốc khác.
   *
   * `getBoundingClientRect` và `clientX` chịu ảnh hưởng của `zoom: var(--ui-zoom)` ở `:root` theo
   * ĐÚNG CÙNG một hệ số (đó là lý do `index.css` chọn `zoom` chứ không phải `transform: scale`),
   * nên tỉ số dưới đây đúng ở mọi mức phóng giao diện mà không phải chia lại bằng tay.
   */
  const percentAt = React.useCallback((clientX: number): number | null => {
    const rect = trackRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0) return null;
    return clamp(((clientX - rect.left) / rect.width) * 100);
  }, []);

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (disabled || event.button !== 0) return;
    // Chặn hành vi mặc định để cú kéo không biến thành thao tác kéo-thả ảnh của trình duyệt.
    event.preventDefault();
    // BẮT BUỘC, và đây từng là lỗi nặng nhất của khung xem.
    //
    // Thanh này nằm BÊN TRONG lớp pan của Viewer. Không chặn nổi bọt thì `pointerdown` chạy
    // tiếp lên lớp pan, lớp pan cũng gọi `setPointerCapture` — và lệnh sau thắng. Từ giây đó
    // divider không nhận thêm một sự kiện nào: cú kéo biến thành cú kéo pan, ảnh trượt đi còn
    // vạch chia đứng yên.
    //
    // Hậu quả nặng hơn nhiều so với "kéo không được": `pointerup` cũng về tay lớp pan, nên
    // `onDraggingChange(false)` không bao giờ chạy, `splitting` kẹt `true`, và tấm phủ
    // `inset-0 z-40` của Viewer nằm lại che TOÀN BỘ khung — không bấm được ORIGINAL, AFTER,
    // hay bất kỳ nút zoom nào nữa. Đo được: chỉ xảy ra khi zoom > fit (lúc đó lớp pan mới bật).
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    event.currentTarget.focus();
    setDrag(true);
    const next = percentAt(event.clientX);
    if (next !== null) onChange(next);
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    const next = percentAt(event.clientX);
    if (next !== null) onChange(next);
  };

  const endDrag = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    setDrag(false);
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (disabled) return;
    // Bước lớn khi giữ Shift — cùng quy ước với <Slider> của panel tham số (§7).
    const step = event.shiftKey ? 10 : 1;
    let next: number | null = null;

    switch (event.key) {
      case 'ArrowLeft':
        next = value - step;
        break;
      case 'ArrowRight':
        next = value + step;
        break;
      case 'PageDown':
        next = value - 10;
        break;
      case 'PageUp':
        next = value + 10;
        break;
      case 'Home':
        next = 0;
        break;
      case 'End':
        next = 100;
        break;
      default:
        return;
    }

    // Chỉ nuốt sự kiện khi thật sự xử lý nó, để `Tab` và mọi phím tắt toàn cục đi qua nguyên vẹn.
    event.preventDefault();
    onChange(clamp(next));
  };

  return (
    // Lớp phủ kín khung ảnh, KHÔNG nhận con trỏ: kéo pan ở nền phải đi xuyên qua nó. Chỉ cái cột
    // 16px bên dưới bật `pointer-events` lên.
    <div
      {...rest}
      ref={trackRef}
      className={cn('pointer-events-none absolute inset-0 z-10', className)}
    >
      <div
        role="slider"
        tabIndex={disabled ? -1 : 0}
        aria-label={t('Split position')}
        aria-orientation="horizontal"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(value)}
        aria-valuetext={t('{value} percent — original on the left, retouched on the right', {
          value: Math.round(value),
        })}
        aria-disabled={disabled || undefined}
        // Nhãn cho lớp pan của Viewer nhận ra: cú nhấn ở đây là của thanh này, không phải của pan.
        data-stops-pan=""
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onDoubleClick={() => !disabled && onChange(50)}
        onKeyDown={handleKeyDown}
        style={{ left: `${value}%` }}
        className={cn(
          // Vùng bấm rộng 16px cho một đường kẻ 2px: mục tiêu chuột phải là một ngón tay, không
          // phải một sợi tóc. Cùng lý do `.ds-range` cao 16px trong index.css.
          'pointer-events-auto absolute top-0 bottom-0 -ml-2 flex w-4 justify-center',
          'touch-none select-none',
          disabled ? 'cursor-default' : 'cursor-ew-resize',
        )}
      >
        {/*
          Đường kẻ. `bg-surface` chứ không phải trắng cứng — trong dark mode nó là #1b1b23, và một
          đường trắng chói trên ảnh tối là thứ mắt bám vào thay vì bám vào da. `shadow-flat` cho nó
          tách khỏi ảnh ở cả vùng sáng lẫn vùng tối mà không cần viền.
        */}
        <div className="h-full w-0.5 bg-surface shadow-flat" aria-hidden="true" />

        {/*
          Tay nắm. `shadow-raised` vì nó NỔI trên ảnh — cùng bậc với cụm zoom ở góc. Nó không phải
          <IconButton>: một cái nắm để kéo không phải nút bấm, và biến nó thành nút là hứa với
          người dùng một cú click sẽ làm gì đó.
        */}
        <div
          aria-hidden="true"
          className={cn(
            'absolute top-1/2 -translate-y-1/2',
            'flex h-control-sm w-control-sm items-center justify-center rounded-full',
            'bg-surface text-ink-soft shadow-raised [&>svg]:size-3.5',
            dragging && 'text-ink',
          )}
        >
          <ChevronsLeftRight />
        </div>
      </div>
    </div>
  );
}
