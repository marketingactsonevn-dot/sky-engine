/**
 * A real toggle switch: a name, then a track with a thumb that slides. Ported from FastCut's
 * `src/components/ui/Switch.tsx`.
 *
 * A switch is a different promise from a chip: a chip REPORTS a state, a switch says "this is the
 * thing you flip". In this app it is what turns a whole retouch step on or off — SKIN, EYES, TEETH,
 * RESHAPE — beside the sliders that set that step's strength.
 *
 * IT IS A <span>, ON PURPOSE. The rows it lives in are usually already buttons, with their own
 * onClick, title, aria-label and aria-pressed. Nesting a second interactive element inside a button
 * is invalid and swallows the click, so Switch paints and the caller's existing button behaves:
 *
 *   <button onClick={toggleSkin} title="Skin retouching" aria-label="Skin" aria-pressed={skin}
 *           className="rounded-full">
 *     <Switch name="SKIN" on={skin} />
 *   </button>
 *
 * The focus ring lands on the caller's button, which is where it belongs, and dropping a Switch in
 * is a markup-only change with no handler, no hook and no aria touched.
 *
 * THE STATE IS NOT CARRIED BY COLOUR ALONE, WHICH IS WHY IT MAY DROP THE ON / OFF WORDS. The thumb
 * is at the left edge or the right edge — a position, visible in greyscale and to anyone who cannot
 * separate blue from grey — and the caller's `aria-pressed` says the same thing to a screen reader.
 *
 * IT IS 28px TALL, MATCHING A SMALL <Button>, so a toggle sits level with the small buttons beside
 * it. The track inside is the 20px micro height, so the switch nests in the row the way a chip does.
 */
import React from 'react';
import { cn } from './cn';
import { nhanTheoChu } from './capsTracking';

export interface SwitchProps extends React.HTMLAttributes<HTMLSpanElement> {
  /** The toggle's name, exactly as the caller already spells it. */
  name: React.ReactNode;
  on: boolean;
}

/*
 * THE GEOMETRY, AND WHY EVERY NUMBER IN IT IS FORCED.
 *
 * Track 36 x 20 (the micro control height), thumb 16, inset 2 all round. The thumb's travel is then
 * 36 − 2 − 2 − 16 = 16px, which is a grid value rather than the leftover of an arbitrary track width
 * — pick 34 or 38 and the translate becomes 14 or 18, both off the grid and both wrong by an amount
 * you can see when three switches sit in a column.
 *
 * The 2px inset is the exemption the spacing scale grants inside a chip-sized control, the same one
 * the segmented track uses. Both radii are `rounded-full`, so a pill inside a pill is concentric by
 * construction and no radius arithmetic is needed.
 */
/*
 * RÃNH MANG `shadow-recessed` Ở CẢ HAI TRẠNG THÁI (05/09, mục 1.7).
 *
 * Cùng một luật với `SegmentedControl`: chỗ nào là RÃNH thì phải đọc ra là rãnh. Núm giữ nguyên
 * `shadow-flat` — nó là cái NÚM, vật duy nhất trong control này thật sự nổi lên, và luật núm
 * (thanh trượt, 04/09) nói đừng nong một cú sửa núm thành một cú sơn lại.
 *
 * Và nó cân lại chính cái lề mà Đại ca đo được: bóng đổ xuống của núm tô tối 2px rãnh phía dưới;
 * bóng hắt vào trong của rãnh tô tối 2px phía trên. Hai cái bù nhau, không cái nào phải bỏ.
 */
const TRACK =
  'relative inline-flex h-control-micro w-9 shrink-0 rounded-full shadow-recessed transition-colors';
/* `shadow-flat`, not `resting`: the thumb is a 16px disc inside a 20px track, the smallest lifted
   thing in the app. `resting` is a card-sized pool and would paint a bruise under it. */
const THUMB =
  'absolute top-0.5 left-0.5 size-4 rounded-full bg-surface shadow-flat transition-transform';

export const Switch = React.forwardRef<HTMLSpanElement, SwitchProps>(function Switch(
  { name, on, className, ...rest },
  ref,
) {
  return (
    <span
      ref={ref}
      {...rest}
      className={cn(
        'inline-flex h-control-sm shrink-0 items-center gap-2 whitespace-nowrap',
        // The name is the secondary ink at label weight: it names the control, it is not the point
        // of it. The switch is what the eye should land on.
        // TOKEN CHỌN THEO CHÍNH CHUỖI (29/08): tên công tắc phần lớn là câu tiếng Việt viết
        // thường («Xoá nốt ruồi», «Khớp hạt», «Định vị chủ thể»), và `text-label` giãn 0.04em là
        // giãn chữ thường — đo được 4 chỗ chỉ riêng Retouch. `nhanTheoChu` trả `text-label` khi
        // tên là CHỮ HOA, `text-label-lc` khi không; xem capsTracking.ts.
        nhanTheoChu(name, 'label', typeof className === 'string' ? className : undefined),
        'text-ink-soft',
        className,
      )}
    >
      {name}
      <span
        className={cn(
          TRACK,
          // `ink-mute` is the DECORATION token, and an off track is decoration — it is a shape, not
          // a label, so the 4.5:1 text floor does not apply to it. `hairline` was tried first and an
          // off switch simply disappeared into a white panel, which makes the control unfindable.
          on ? 'bg-brand' : 'bg-ink-mute',
        )}
        aria-hidden="true"
      >
        <span className={cn(THUMB, on && 'translate-x-4')} />
      </span>
    </span>
  );
});
