/**
 * One line of the "Project Details" card: a label on the left, a value hard against the right.
 *
 * THIS IS THE LABEL/VALUE RULE MADE PHYSICAL. Label left, `text-caption`, secondary ink. Value
 * right-aligned, `text-body-md`, full ink. The values then form a clean right edge down the card and
 * can be scanned in one downward glance, which is the entire reason this card exists. Because the
 * rule lives here rather than in nine screens, no screen can half-apply it.
 *
 * The two are `items-baseline`, not `items-center`: a 12px label beside a 13px value looks aligned
 * when their baselines agree and looks a pixel out when their boxes do.
 *
 * `mono` is for TIMECODES, byte counts, frame counts and file paths — figures you compare down the
 * column. It swaps in the `text-mono` token, which carries the family, the 12px size and the 0.01em
 * tracking together, so a mono value can never come out as sans at the wrong weight. It is not for
 * names or words; the sans stack is the interface font now.
 *
 * `tone="blue"` is the mockup's "live" value. It paints #175CD3, the brand INK, rather than the
 * brand fill: a fill is a colour you put white on top of, not a colour you read a number in.
 *
 * THE LABEL IS TRACKED FOR CAPS AND THE VALUE IS NOT, WHICH IS NOT AN INCONSISTENCY. Every label in
 * this app is a caps micro-label — STATUS: QUEUE: SOURCE: LENGTH: APP_VERSION: BUILD: ENGINE:
 * CAN_CUT: — so the caps rule applies to all of them and the primitive can simply obey it. A VALUE
 * is whatever the operator's data says: a file name, a timecode, a version. Tracking those as caps
 * would space out a lowercase filename, so the caller states the fact with `caps` instead.
 */
import React from 'react';
import { cn } from './cn';
import { trackingChoCaps, trackingChoCapsHoacKhai } from './capsTracking';

export interface StatRowProps extends React.HTMLAttributes<HTMLDivElement> {
  label: React.ReactNode;
  value: React.ReactNode;
  /** Render the value in the mono token — timecodes, bytes, paths. */
  mono?: boolean;
  /**
   * CHỈ CÒN CÓ NGHĨA KHI `value` KHÔNG PHẢI MỘT CHUỖI (thu hẹp 29/08, mũi C).
   *
   * Nó từng nói: «giá trị này là một từ CHỮ HOA do app viết ra (6 CLIPS · DESKTOP · WEB), cho nó
   * tracking đi». Hai chỗ hỏng, và cả hai đều là lời khai sai được:
   *   · `caps` + `mono` cùng bật ⇒ `text-mono tracking-caps`, tức modifier caps trên một token
   *     ĐÃ caps-native — đúng luật T7 mà `check:tokens` cấm, và chú thích cũ của prop này đã
   *     phải viết thêm một câu dặn «mono thì đừng bật». Một prop cần lời dặn để dùng đúng là một
   *     prop đặt sai chỗ. Nay `!mono` là ĐIỀU KIỆN trong mã, không còn là lời dặn.
   *   · chuỗi đến từ `t()`, nên «có phải chữ hoa không» ĐỔI THEO BẢN DỊCH. Người viết mã khai
   *     một lần lúc gõ, bản dịch đổi ở lần sau, và không có gì báo.
   * Nên với `value` là CHUỖI, `trackingChoCaps()` ĐO lấy — cùng cơ chế đã dùng cho `label` ngay
   * trên, cho `<Button>` và cho `<SegmentedControl>` — và prop này bị bỏ qua. Nó chỉ còn giữ
   * đúng ca mà phép đo không với tới: `value` là một React node.
   */
  caps?: boolean;

  /**
   * `blue` marks the one live value. `muted` is for a value that is genuinely absent — it is quieter
   * than `default` but still fully readable; see `VALUE_TONES` for why it is not #98A2B3.
   */
  tone?: 'default' | 'blue' | 'muted';
}

const VALUE_TONES = {
  default: 'text-ink',
  blue: 'text-brand-ink',
  /*
   * `muted` is #475467, NOT #98A2B3, and that is deliberate.
   *
   * An "absent" value is still a value the operator reads: `SOURCE: NULL` and `LENGTH: UNKNOWN` are
   * how they find out there is no master behind the cut list. Measured on the running app,
   * #98A2B3 on white is 2.58:1 — under the 4.5:1 floor for text someone has to read, and #98A2B3 is
   * reserved for decoration and disabled states only. #475467 is 7.6:1.
   *
   * The row is still visibly quieter than a `default` one (#475467 against #101828), so nothing is
   * lost: absence is carried by the WORD — NULL, UNKNOWN — with the tone only reinforcing it, which
   * is the "never encode meaning in colour alone" rule the rest of this folder follows.
   */
  muted: 'text-ink-soft',
} as const;

export const StatRow = React.forwardRef<HTMLDivElement, StatRowProps>(function StatRow(
  { label, value, mono = false, caps = false, tone = 'default', className, ...rest },
  ref,
) {
  /*
   * GIÁ TRỊ BỊ CẮT THÌ PHẢI CÓ TOOLTIP — không bao giờ «cắt câm» (mũi B, 29/08).
   *
   * Hàng này cố tình cho NHÃN `shrink-0`: nhãn là chữ app tự viết, ngắn và biết trước, còn giá
   * trị là dữ liệu nên nó mới là bên chịu cắt. Đúng — cho tới khi một chỗ gọi đưa vào cái nhãn
   * dài như `MiniMax H3 runtime (sky-h3-bridge)`; lúc ấy ô giá trị còn 117 px cho một câu cần
   * 122 (đo 29/08 trên Chrome thật, Config Hub của MiniMax, cả hai cỡ cửa sổ 1512×950 và
   * 1280×800). Năm pixel, và «chỉ có trong bản cài» đọc thành
   * «chỉ có trong bản …» mà không có đường nào đọc nốt.
   *
   * `title` trên CHÍNH ô bị cắt, không phải trên cả hàng: rê chuột vào chỗ chữ bị nuốt là chỗ
   * người ta rê thật. Chỉ khi nội dung là chuỗi — `ReactNode` ép thành chuỗi ra «[object
   * Object]», một tooltip nói dối còn tệ hơn không có tooltip.
   */
  const valueTitle = typeof value === 'string' ? value : undefined;
  const labelTitle = typeof label === 'string' ? label : undefined;

  return (
    <div
      ref={ref}
      {...rest}
      // 4px above and below puts the row on a 28px rhythm, so a stack of them lines up with the
      // controls beside it. The old 6px was off that rhythm by two.
      className={cn('flex items-baseline justify-between gap-4 py-1', className)}
    >
      {/* `tracking-caps` ĐI QUA `trackingChoCaps(label)`, KHÔNG GÕ CỨNG (mũi C, 29/08).
          Trước đây hàng này dán 0.04em cho MỌI nhãn, kể cả nhãn viết thường — đo được ba chỗ
          sống: «Engine chỉnh ảnh (Python + model)» (Hub Retouch), «yt-dlp» (Hub Download),
          «Runtime MiniMax H3 (sky-h3-bridge)» (Hub MiniMax). Đó là chiều NGƯỢC của luật T7: gate
          quét mã chỉ canh «modifier caps trên token đã caps-native», nó không thể biết CHUỖI
          viết hoa hay thường vì chuỗi đến từ bản dịch. Một primitive nhận nhãn qua prop thì
          KHÔNG ĐƯỢC gõ cứng modifier caps — đúng lý do `capsTracking.ts` ra đời cho <Button>. */}
      <span
        className={cn('shrink-0 text-caption text-ink-soft', trackingChoCaps(label))}
        title={labelTitle}
      >
        {label}
      </span>
      <span
        className={cn(
          'min-w-0 truncate text-right text-body-md',
          // Listed after the sans token so it displaces it: both are font sizes to tailwind-merge.
          mono && 'text-mono',
          /* `!mono` là điều kiện, không phải sự cẩn thận thừa: `text-mono`/`text-mono-sm` là hai
             token CAPS-NATIVE (tracking dương cố ý), nên thêm `tracking-caps` lên chúng là hạ
             tracking của chúng xuống — luật T7. */
          !mono && trackingChoCapsHoacKhai(value, caps),
          VALUE_TONES[tone],
        )}
        title={valueTitle}
      >
        {value}
      </span>
    </div>
  );
});
