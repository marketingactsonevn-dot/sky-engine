/**
 * The sunken track with one RECESSED selected segment. Ported from FastCut's
 * `src/components/ui/SegmentedControl.tsx`. Here it is the BEFORE / AFTER / SPLIT view switch and
 * the export format row.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * 05/09 — ĐOẠN ĐANG CHỌN ĐỔI TỪ «NỔI LÊN» SANG «BỊ ẤN XUỐNG», VÀ ĐÓ LÀ CÁCH CHỮA LỀ LỆCH
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Lệnh Đại ca (mục 1.7): *«Lề dọc không đều — khoảng trên rõ ràng lớn hơn khoảng dưới […] đổi
 * trạng thái ĐANG CHỌN từ vẻ NỔI LÊN sang vẻ LÕM XUỐNG / BỊ ẤN.»*
 *
 * ĐO TRƯỚC KHI SỬA (Chrome thật, app đang sống, 7/7 rãnh trên màn Retouch): rãnh `md` cao 32,
 * đoạn cao 28, chừa **2.00px trên và 2.00px dưới**; rãnh `sm` cao 28, đoạn 24, cũng 2.00/2.00.
 * Tức KHÔNG có một pixel padding nào lệch. Thứ lệch là cái BÓNG: đoạn đang chọn mang
 * `shadow-flat`, một cái bóng ĐỔ XUỐNG (`0 1px 2px` + `0 2px 6px -2px`), nên 2px rãnh phía dưới
 * bị tô tối còn 2px phía trên vẫn sáng nguyên. Mắt đọc ra «trên rộng hơn dưới» — đúng, và không
 * cách nào chữa bằng padding vì padding vốn đã cân.
 *
 * Nên đổi đúng một thứ: `bg-surface + shadow-flat` (trắng hơn thẻ + bóng đổ xuống = NỔI) thành
 * `bg-pressed + shadow-recessed` (đáy rãnh + bóng hắt vào trong = LÚN). Hình học, chiều cao, đệm,
 * bán kính, ARIA, hai lối nối handler — không đổi một chữ.
 *
 * TWO WAYS TO WIRE IT, AND THE REASON THERE ARE TWO.
 *
 *   onChange           — one callback, gets the value of the segment that was pressed.
 *   option.onClick     — the option carries its own handler.
 *
 * The second exists so a screen being converted can move existing <button> elements into this
 * control while each one keeps the exact handler it already had, character for character. Rewiring
 * four handlers into one switch is how a working screen quietly stops working. If an option has its
 * own `onClick`, that runs and `onChange` does NOT — never both, so nothing can fire twice.
 *
 * The segments are plain buttons with `aria-pressed`, not an ARIA radiogroup: a radiogroup owes the
 * user arrow-key roving focus, and inventing keyboard behaviour is not this primitive's job. Tab
 * reaches every segment, which is honest and correct.
 *
 * THE TRACK IS A STANDARD CONTROL HEIGHT, NOT "WHATEVER THE SEGMENTS ADD UP TO". At `md` the track
 * is 32px — the default control height — built from a 2px inset around a 28px segment. So a
 * SegmentedControl dropped into a row of 32px Buttons lines up with no caller doing anything.
 *
 * THE TYPE LIVES ON THE TRACK AND IS INHERITED BY THE SEGMENTS. Preflight makes a <button> inherit
 * its font, so this genuinely works, and it gives a caller ONE override point:
 * `<SegmentedControl className="text-label" …>` turns a whole control caps-with-tracking. Setting it
 * per segment would need a per-option className, i.e. four more chances to get one of them wrong.
 */
import React from 'react';
import { cn } from './cn';
import { trackingChoCaps } from './capsTracking';

export interface SegmentedControlOption<T extends string> {
  value: T;
  /** What is drawn in the segment. */
  label: React.ReactNode;
  /** Hover explanation. Keep whatever the original button had. */
  title?: string;
  /** Accessible name, if `label` is a glyph rather than words. */
  'aria-label'?: string;
  disabled?: boolean;
  /** This option's own handler. When present it wins and `onChange` is not called. */
  onClick?: React.MouseEventHandler<HTMLButtonElement>;
}

export interface SegmentedControlProps<T extends string>
  extends Omit<React.HTMLAttributes<HTMLDivElement>, 'onChange'> {
  options: ReadonlyArray<SegmentedControlOption<T>>;
  value: T;
  /** Called with the pressed option's value, unless that option carries its own `onClick`. */
  onChange?: (value: T) => void;
  /** `sm` = a 28px track for a row of small buttons. `md` = the 32px default. */
  size?: 'sm' | 'md';
  /** Stretch the segments to fill the row. */
  fullWidth?: boolean;
  /**
   * `chon` (mặc định) — ĐOẠN ĐANG CHỌN LÕM, luật §LOM của app. Dùng cho mọi thang CHỌN GIÁ TRỊ:
   * chế độ cắt, định dạng file, cookie trình duyệt…
   *
   * `dieuhuong` — đoạn đang mở tô NỀN BRAND ĐẶC. Chỉ dành cho thanh chuyển TRANG/TAB, và hiện có
   * đúng một chỗ dùng: thanh bốn mục của Trung tâm cấu hình (06/09 v7, mẫu Boss gửi).
   *
   * VÌ SAO ĐÁNG CÓ HAI KIỂU, khi §LOM nói «đang chọn thì LÕM»: hai control này trả lời hai câu hỏi
   * khác nhau. Một thang giá trị nói «trong bốn thứ này, ô nào đang được ĐẶT» — lõm là đúng, vì
   * nó nói về một trạng thái đã ghi. Một thanh tab nói «bạn đang ĐỨNG ở đâu» — và đo được ở bản
   * dev là hai đoạn trông gần như nhau ở chế độ tối (`bg-pressed` #26262f trên rãnh #1b1b23,
   * lệch 11 mức xám), nên một thanh bốn ô không nói nổi ô nào đang mở. Nền brand đặc tách hẳn.
   *
   * ⚠ KHÔNG mở kiểu này cho một thang giá trị. Nếu thấy mình sắp gõ `variant="dieuhuong"` cho một
   * ô chọn định dạng file: đó là §LOM bị phá, không phải một ngoại lệ mới.
   */
  variant?: 'chon' | 'dieuhuong';
}

/**
 * Track height, and the 2px inset that produces the segment height inside it.
 *
 * The 2px step is the one the spacing scale allows only inside a chip, and a segmented track is
 * exactly that case: a 4px inset would drop an `md` segment to 24px and break its alignment with the
 * 28px small buttons beside it.
 *
 * THE TRACK IS NOT A PILL, AND THAT IS A DECISION. Every small ROUND control here is a pill — the
 * switch, the icon button. This one stays on `rounded-control` because the `p-0.5` below is the ONE
 * place in the app where the radius ramp is an equation rather than a proportion (12 − 2 = 10, which
 * is why `--radius-chip` is 10 and not 8), and `index.css` derives the chip step from this component
 * by name. Making both radii `rounded-full` would make a pill inside a pill concentric for free and
 * leave that derivation with no client at all.
 */
const TRACKS = {
  sm: 'h-control-sm p-0.5 gap-0.5',
  md: 'h-control-md p-0.5 gap-0.5',
} as const;

/** The matching segment height and its own horizontal padding, from the control table. */
const SEGMENTS = {
  sm: 'h-control-chip px-2',
  md: 'h-control-sm px-2.5',
} as const;

/**
 * HAI CHUỖI NÀY LÀ «MỘT CHUẨN THỊ GIÁC DUY NHẤT» CỦA MỤC 1.7, VÀ CHÚNG XUẤT KHẨU CÓ LÝ DO.
 *
 * Trong app còn hai chỗ dựng lại rãnh này tại chỗ thay vì gọi primitive, và cả hai đều có lý do
 * đo được ghi ngay tại chỗ (`ColorPanel.tsx`: đoạn của primitive mang `px-2.5` không tắt được,
 * chín dải Selective Color sẽ TRÀN cột 320px). Một bản dựng lại hợp lệ vẫn phải nói «đang chọn»
 * bằng ĐÚNG hai chuỗi này — chép tay lần thứ ba là cách một app có hai kiểu «đang chọn».
 *
 * Nếu bạn sắp gõ `bg-surface … shadow-flat` cho một trạng thái đang-chọn: dừng lại, import
 * `LOP_DOAN_CHON`.
 */
export const LOP_DOAN_CHON = 'bg-pressed text-ink shadow-recessed';
export const LOP_DOAN_NGHI = 'bg-transparent text-ink-soft hover:text-ink';
/** Đoạn đang mở của một thanh ĐIỀU HƯỚNG — xem prop `variant`. */
export const LOP_DOAN_DIEUHUONG = 'bg-brand text-on-brand';

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  size = 'md',
  fullWidth = false,
  variant = 'chon',
  className,
  ...rest
}: SegmentedControlProps<T>) {
  return (
    <div
      {...rest}
      className={cn(
        'inline-flex shrink-0 items-center rounded-control border border-hairline bg-sunken text-body-md',
        TRACKS[size],
        fullWidth && 'flex w-full',
        className,
      )}
    >
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            title={option.title}
            aria-label={option['aria-label']}
            aria-pressed={selected}
            disabled={option.disabled}
            onClick={(event) => {
              if (option.onClick) {
                option.onClick(event);
                return;
              }
              onChange?.(option.value);
            }}
            className={cn(
              // 10px, not 12: the segment is inset 2px inside a 12px track, and an inner radius is
              // the outer radius less the inset or the two curves do not sit concentric. That
              // equation is why `--radius-chip` is 10 — move one of those two without the other and
              // this control goes wrong.
              'inline-flex items-center justify-center rounded-chip whitespace-nowrap transition-colors',
              'disabled:cursor-not-allowed disabled:opacity-50',
              SEGMENTS[size],
              /* Nhãn CHỮ HOA (MP3 · M4A · WAV) không được đặt sát — xem capsTracking.ts. Rãnh
                 khai `text-body-md`, một trong ba token tracking-0 mà luật cho nhận modifier. */
              trackingChoCaps(option.label),
              fullWidth && 'flex-1',
              // ĐANG CHỌN = LÚN XUỐNG (05/09, xem đầu file). `shadow-recessed` là `inset`, nên nó
              // không thể tràn ra khỏi rãnh như một bóng đổ — đúng cái tật mà `shadow-flat` từng
              // phải cân nhắc ở đây, nay không còn là câu hỏi nữa.
              selected ? (variant === 'dieuhuong' ? LOP_DOAN_DIEUHUONG : LOP_DOAN_CHON) : LOP_DOAN_NGHI,
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
