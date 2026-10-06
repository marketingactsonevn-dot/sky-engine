/**
 * TAY CẦM KÉO DÃN — MỘT KIỂU CHO CẢ APP (mũi VỎ, 04/09).
 *
 * VÌ SAO CÓ. Sáng 04/09 Đại ca xem bản 2.0 và nói «tay cầm để kéo dãn từng panel đang không đồng
 * đều nhau». Đo lại thì đúng: năm chỗ kéo được, BA hình dạng —
 *   · splitter sidebar / timeline của Fast Cut: vạch 1 px × 24, ẨN lúc nghỉ, hiện khi rê/focus;
 *     kéo bằng `mousedown` + listener window + rAF; phím mũi tên viết tay trong `CutWorkspace`;
 *   · tay cầm danh sách lớp (DesignPanel), nét vẽ (PortraitPanel, ReshapePanel mượn), bộ lọc
 *     (LutPanel): vạch 2 × 32 mờ 50 % LUÔN hiện, `hover:bg-sunken` cả rãnh, `pointerdown` không
 *     rAF, KHÔNG phím, nhấp đúp về mặc định — chép tay ba lần, mỗi bản khác một chút.
 * Ba bản chép tay là ba cơ hội lệch nhau, và đã lệch. Nay còn MỘT.
 *
 * HÌNH DẠNG (một, không biến thể):
 *   · vùng bắt 12 px (`RESIZE_GRIP_PX`) — ≥ 8 px theo lệnh, và BẰNG ĐÚNG `HANDLE_PX` mà clamp
 *     timeline của `CutWorkspace` trừ khỏi ngân sách chiều cao (file ấy đọc hằng này, không chép).
 *   · dấu «nắm»: viên thuốc 2 × 32 (ngang) / 32 × 2 (dọc), `bg-ink-mute` mờ 50 % lúc nghỉ — LUÔN
 *     nhìn thấy, vì «kéo được ở đây» là thông tin chứ không phải trang trí; rê chuột / focus bàn
 *     phím / đang kéo → `bg-brand`. CHỈ MÀU ĐỔI, không đổi cỡ: tay cầm phình ra khi rê là xê dịch
 *     chính cái mép mà con trỏ đang đuổi (bài học `hover:w-4` cũ của CutWorkspace).
 *   · KHÔNG tô nền cả rãnh khi rê (`hover:bg-sunken` cũ): trên splitter cao 500 px nó là một dải
 *     xám dựng đứng cắt ngang sân khấu.
 *
 * HÀNH VI:
 *   · Chuột / bút / chạm: `pointerdown` trên tay cầm, `pointermove`/`pointerup`/`pointercancel`
 *     trên `window` (ra ngoài rãnh vẫn kéo), gộp qua rAF (một lần gọi mỗi khung hình), tự đặt
 *     `cursor` + `user-select:none` lên `body` trong lúc kéo rồi trả lại y cũ.
 *   · `onDrag(deltaPx, startValue)`: delta CỘNG DỒN từ lúc bấm xuống (phải/xuống là DƯƠNG), đã
 *     chia `zoom`; `startValue` = prop `value` lúc bấm xuống (0 nếu không truyền). Cộng dồn chứ
 *     không từng bước, để bên gọi tính `startValue ± deltaPx` rồi clamp → tay cầm không «trôi»
 *     khỏi con trỏ sau khi chạm biên (lỗi kinh điển của delta từng bước: kẹt ở biên, kéo ngược là
 *     nhích ngay dù con trỏ còn cách xa).
 *   · Bàn phím (tabIndex 0), theo trục của vạch: dọc → ←/→, ngang → ↑/↓; âm về trái/lên, dương về
 *     phải/xuống; Shift = `stepLarge`; Home = −∞, End = +∞ (bên gọi LUÔN clamp nên vô cực rơi đúng
 *     về biên). Mặc định phím đi ĐÚNG ĐƯỜNG KÉO (`onDragStart` → `onDrag` → `onDragEnd`) để một
 *     handler phục vụ cả hai; truyền `onStep` khi phím cần luật riêng (sidebar Fast Cut: phím mở
 *     được cột đang gập, còn kéo thì phải qua ngưỡng).
 *   · Nhấp đúp → `onReset` (nếu có).
 *   · ARIA: `role="separator"`, `aria-orientation`, `aria-valuenow/min/max` từ `value/min/max`,
 *     `aria-label` = `label`; `title` mặc định = `label`.
 *
 * `orientation` là HƯỚNG CỦA VẠCH (đúng nghĩa `aria-orientation`): `vertical` = vạch dựng đứng,
 * kéo trái/phải, đổi BỀ RỘNG; `horizontal` = vạch nằm ngang, kéo lên/xuống, đổi CHIỀU CAO.
 *
 * CÁCH DÙNG:
 *
 *   // Cột phải (vạch dọc, cột ở BÊN PHẢI nên con trỏ sang phải = cột hẹp đi)
 *   <ResizeGrip orientation="vertical" label={t('Resize sidebar')}
 *     value={width} min={200} max={600} zoom={uiZoom}
 *     onDrag={(d, w0) => setWidth(clamp(w0 - d))} onReset={() => setWidth(380)} />
 *
 *   // Mép dưới một danh sách (vạch ngang, danh sách ở TRÊN nên con trỏ xuống = cao thêm)
 *   <ResizeGrip orientation="horizontal" label={t('Drag to resize the layer list')}
 *     value={listH} min={96} max={720}
 *     onDrag={(d, h0) => setListH(h0 + d)} onReset={() => setListH(190)} />
 */
import React, { useEffect, useRef, useState } from 'react';
import { cn } from './cn';

/** Bề dày vùng bắt, px — `CutWorkspace.HANDLE_PX` đọc từ đây. */
export const RESIZE_GRIP_PX = 12;
/** Bước phím mũi tên, px; giữ Shift lấy bước lớn. */
export const RESIZE_GRIP_STEP_PX = 16;
export const RESIZE_GRIP_STEP_LARGE_PX = 48;

export interface ResizeGripProps
  extends Omit<
    React.HTMLAttributes<HTMLDivElement>,
    'onDrag' | 'onDragStart' | 'onDragEnd' | 'onReset' | 'title'
  > {
  /** Hướng của VẠCH: `vertical` kéo trái/phải (đổi bề rộng), `horizontal` kéo lên/xuống (đổi chiều cao). */
  orientation: 'vertical' | 'horizontal';
  /** `aria-label` — bắt buộc, đã dịch. */
  label: string;
  /** Tooltip; mặc định = `label`. */
  title?: string;
  /** Cỡ hiện tại (px) — lên `aria-valuenow` và là `startValue` trao cho `onDrag`. */
  value?: number;
  min?: number;
  max?: number;
  /** Bước phím mũi tên, mặc định 16. */
  step?: number;
  /** Bước phím khi giữ Shift, mặc định 48. */
  stepLarge?: number;
  /** Zoom CSS của gốc đang chứa tay cầm (`lib/uiScale`); delta con trỏ chia cho nó. Mặc định 1. */
  zoom?: number;
  disabled?: boolean;
  /** Bấm xuống (hoặc phím, khi không có `onStep`). */
  onDragStart?: () => void;
  /** Delta cộng dồn từ lúc bấm xuống (phải/xuống dương, đã chia zoom) + cỡ lúc bấm xuống. */
  onDrag: (deltaPx: number, startValue: number) => void;
  /** Thả ra (hoặc sau một bước phím, khi không có `onStep`). */
  onDragEnd?: () => void;
  /** Luật riêng cho phím; không truyền thì phím giả lập một cú kéo `±step`. Home/End = ∓∞. */
  onStep?: (deltaPx: number) => void;
  /** Nhấp đúp — về mặc định. */
  onReset?: () => void;
}

export const ResizeGrip = React.forwardRef<HTMLDivElement, ResizeGripProps>(function ResizeGrip(
  {
    orientation,
    label,
    title,
    value,
    min,
    max,
    step = RESIZE_GRIP_STEP_PX,
    stepLarge = RESIZE_GRIP_STEP_LARGE_PX,
    zoom = 1,
    disabled = false,
    onDragStart,
    onDrag,
    onDragEnd,
    onStep,
    onReset,
    className,
    onPointerDown,
    onKeyDown,
    onDoubleClick,
    ...rest
  },
  ref,
) {
  const [dragging, setDragging] = useState(false);
  const vertical = orientation === 'vertical';

  /* Listener gắn lúc bấm xuống sống suốt cú kéo; đọc prop qua ref để không đóng băng lượt render
     đầu (bên gọi có thể đổi `zoom` hay handler giữa chừng). */
  const latest = useRef({ value, zoom, onDrag, onDragEnd });
  latest.current = { value, zoom, onDrag, onDragEnd };
  /* Dọn listener + trả `body` về y cũ nếu tay cầm bị unmount GIỮA cú kéo (đổi workspace). */
  const cleanupRef = useRef<(() => void) | null>(null);
  useEffect(() => () => cleanupRef.current?.(), []);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    onPointerDown?.(e);
    if (e.defaultPrevented || disabled || e.button !== 0) return;
    e.preventDefault();

    const origin = vertical ? e.clientX : e.clientY;
    const startValue = latest.current.value ?? 0;
    let latestPos = origin;
    let frame = 0;

    const apply = () => {
      frame = 0;
      const { zoom: z, onDrag: drag } = latest.current;
      drag((latestPos - origin) / (z > 0 ? z : 1), startValue);
    };
    const move = (ev: PointerEvent) => {
      latestPos = vertical ? ev.clientX : ev.clientY;
      if (!frame) frame = window.requestAnimationFrame(apply);
    };
    const prevUserSelect = document.body.style.userSelect;
    const prevCursor = document.body.style.cursor;
    const cleanup = () => {
      if (frame) window.cancelAnimationFrame(frame);
      frame = 0;
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      document.body.style.userSelect = prevUserSelect;
      document.body.style.cursor = prevCursor;
      cleanupRef.current = null;
    };
    const end = (ev: PointerEvent) => {
      latestPos = vertical ? ev.clientX : ev.clientY;
      if (frame) window.cancelAnimationFrame(frame);
      apply();
      cleanup();
      setDragging(false);
      latest.current.onDragEnd?.();
    };

    document.body.style.userSelect = 'none';
    document.body.style.cursor = vertical ? 'col-resize' : 'row-resize';
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
    cleanupRef.current = cleanup;
    setDragging(true);
    onDragStart?.();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    onKeyDown?.(e);
    if (e.defaultPrevented || disabled) return;
    const size = e.shiftKey ? stepLarge : step;
    const back = vertical ? 'ArrowLeft' : 'ArrowUp';
    const forth = vertical ? 'ArrowRight' : 'ArrowDown';
    const delta =
      e.key === back
        ? -size
        : e.key === forth
          ? size
          : e.key === 'Home'
            ? Number.NEGATIVE_INFINITY
            : e.key === 'End'
              ? Number.POSITIVE_INFINITY
              : null;
    if (delta === null) return;
    e.preventDefault();
    if (onStep) {
      onStep(delta);
      return;
    }
    onDragStart?.();
    onDrag(delta, value ?? 0);
    onDragEnd?.();
  };

  const handleDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    onDoubleClick?.(e);
    if (e.defaultPrevented || disabled) return;
    onReset?.();
  };

  return (
    <div
      ref={ref}
      role="separator"
      aria-orientation={orientation}
      aria-label={label}
      title={title ?? label}
      aria-valuenow={value}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-disabled={disabled || undefined}
      tabIndex={disabled ? -1 : 0}
      data-resize-grip={orientation}
      data-dragging={dragging || undefined}
      {...rest}
      onPointerDown={handlePointerDown}
      onKeyDown={handleKeyDown}
      onDoubleClick={handleDoubleClick}
      className={cn(
        'group flex shrink-0 touch-none select-none items-center justify-center outline-none',
        vertical ? 'w-3 self-stretch cursor-col-resize' : 'h-3 w-full cursor-row-resize',
        disabled && 'cursor-default',
        className,
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          'rounded-full bg-ink-mute/50 transition-colors duration-150',
          vertical ? 'h-8 w-0.5' : 'h-0.5 w-8',
          !disabled && 'group-hover:bg-brand group-focus-visible:bg-brand',
          dragging && 'bg-brand',
        )}
      />
    </div>
  );
});
