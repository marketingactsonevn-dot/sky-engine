/**
 * THE PARAMETER SLIDER — the control this app is mostly made of.
 *
 * It is the one primitive here that FastCut does not have, so unlike its siblings it is written
 * rather than ported. Everything it borrows, it borrows on purpose: the geometry and the track
 * painting come from `prototype/index.html`, which is signed off, and the two POLARITIES come from
 * Evoto, which is the tool the operator already reads fluently.
 *
 * ============================================================================================
 * THE TWO POLARITIES, AND WHY THE KNOB'S RESTING POSITION IS THE WHOLE POINT
 * ============================================================================================
 *
 *   kind="unipolar"   0 … 100      knob rests at the LEFT edge.    "how much of this effect"
 *   kind="bipolar"   −100 … +100   knob rests in the MIDDLE.       "which way, and how far"
 *
 * A retoucher scanning a panel of twenty-five sliders should not have to read twenty-five labels to
 * know what each one does. Blemish Removal and Smoothing are amounts: zero is off, there is no
 * "negative blemish removal", and a knob parked on the left rail says "nothing applied here". Warmth
 * and Exposure are directions: zero is neutral, both ends are real edits, and a knob parked in the
 * middle says "untouched, and it can go either way". Getting this backwards is not a cosmetic
 * mistake — a bipolar control drawn as unipolar tells the operator that its neutral position is
 * halfway to maximum.
 *
 * SO THE FILL IS DRAWN FROM AN ORIGIN, NOT FROM THE LEFT EDGE. `origin` is `min` for a unipolar
 * slider and 0 for a bipolar one, and the painted band runs from the origin to the knob — which
 * means a bipolar slider pushed negative fills LEFTWARDS from the centre. That is the only visual
 * difference between the two kinds and it is enough, because it is the one an eye catches without
 * reading.
 *
 * ============================================================================================
 * WHY IT IS A REAL <input type="range">
 * ============================================================================================
 * Arrow keys, Home, End, Page Up and Page Down, the correct `role="slider"`, the value announced to
 * a screen reader, drag capture that survives the pointer leaving the element, and the OS's own
 * touch behaviour — a div with a pointer handler has to reimplement all of that and will get some of
 * it wrong. The cost is that the track and the knob live in vendor pseudo-elements which no Tailwind
 * utility can reach; that is paid once, in `.ds-range` in `index.css`, rather than as eight
 * arbitrary variants in this file.
 *
 * The fill is a `linear-gradient` handed to that stylesheet through a `--track` custom property. One
 * background-image is one paint; an absolutely-positioned fill div would be a layout pass on every
 * pointer move, and this panel has twenty-five of these.
 *
 * ============================================================================================
 * `onChange` DRAGS, `onCommit` LANDS — and the split is about the engine, not about taste
 * ============================================================================================
 * `POST /preview` re-renders a 1600px proxy. That is fast enough to feel instant when the operator
 * lets go, and far too slow to run on every pixel of a drag. So the two moments are separate events:
 * `onChange` fires continuously and should only move local state, and `onCommit` fires once when the
 * pointer or the key comes up and is where the preview request belongs. A caller that wires the
 * request to `onChange` will queue a hundred renders for one gesture.
 *
 * ============================================================================================
 * min / max / step ARE PROPS, WHICH IS AN EXCEPTION TO THE "NO COMPONENT PICKS A NUMBER" RULE
 * ============================================================================================
 * The design guideline says a component never chooses a value. This one takes three, and the reason
 * is that Control Center renders itself from `GET /tuning` — sixty-odd engine knobs whose ranges are
 * declared in `retouch/tuning.py` (0.001 … 0.02 for a DoG sigma, 60 … 140 for a chroma threshold).
 * Those are DOMAIN values arriving from the backend at runtime, not layout values someone is
 * guessing. Every dimension that IS layout — the 4px track, the 14px knob, the 16px hit area, the
 * 6px gap under the label — is still decided in `index.css` and cannot be passed in.
 *
 * `kind` supplies the defaults, so a user-facing slider passes none of the three.
 */
import React from 'react';
import { cn } from './cn';

/** `unipolar` = an amount, knob at the left. `bipolar` = a direction, knob in the middle. */
export type SliderKind = 'unipolar' | 'bipolar';

export interface SliderProps
  extends Omit<
    React.InputHTMLAttributes<HTMLInputElement>,
    'type' | 'value' | 'onChange' | 'min' | 'max' | 'step'
  > {
  /** The control's name. Omit only when the caller draws its own header (an L / R pair does). */
  label?: React.ReactNode;
  /** Property actions, e.g. a keyframe button next to the value. */
  actions?: React.ReactNode;
  kind?: SliderKind;
  value: number;
  /** Fires throughout a drag. Move local state here; do NOT request a preview. */
  onChange: (value: number) => void;
  /** Fires once, when the pointer or the key comes up. Request the preview here. */
  onCommit?: (value: number) => void;
  /** Defaults to 0 (`unipolar`) or −100 (`bipolar`). Pass only for an engine tuning knob. */
  min?: number;
  /** Defaults to 100. Pass only for an engine tuning knob. */
  max?: number;
  /** Defaults to 1. Pass only for an engine tuning knob. */
  step?: number;
  /**
   * Renders the read-out. Defaults to the number, with a leading `+` on a positive bipolar value —
   * the sign is what makes "+12" read as a direction rather than as a quantity, and it is the same
   * convention Evoto uses. Pass this to add a unit.
   */
  format?: (value: number) => string;
  /** Hides the numeric read-out. For a slider whose value is meaningless on its own. */
  hideValue?: boolean;
  /**
   * Paints the track as a COLOUR RAMP instead of a fill band.
   *
   * Pass the stops of the axis the slider moves along — for the HSL Orange hue slider that is
   * red → orange → yellow, for White Balance Temp it is blue → yellow. The knob position then
   * reads as a position ON that axis, which is the whole point: a monochrome track tells you a
   * number, a ramp tells you what the number will DO. That is why Lightroom, Capture One and
   * Evoto all paint these particular sliders and leave the rest plain.
   *
   * The fill band is dropped when a ramp is present. Two overlapping signals on a 4px track is
   * one too many, and the ramp already carries the meaning.
   *
   * Use it ONLY where the axis genuinely has a colour. Painting all twenty-five portrait sliders
   * would destroy the thing it is for.
   */
  ramp?: readonly string[];
}

/*
 * TWO PLACEMENT RULES A CALLER SHOULD KNOW, because they are the only places this primitive does
 * not behave like its siblings:
 *
 *   `className` lands on the WRAPPER, not on the <input>. A slider is a label, a read-out and a
 *   track, and a caller writing `className="mt-4"` means the whole block. Everything else in
 *   `...rest` — `aria-label`, `id`, `name`, `disabled`, `title`, `data-*` — goes to the real input,
 *   which is the element that carries the ARIA role and the value.
 *
 *   `ref` also lands on the <input>, so a caller can focus it or read it directly.
 */

/** `min`, `max` and the fill's origin, all three implied by the polarity. */
const RANGES: Record<SliderKind, { min: number; max: number; origin: number }> = {
  unipolar: { min: 0, max: 100, origin: 0 },
  bipolar: { min: -100, max: 100, origin: 0 },
};

/**
 * The painted band, as a hard-stopped gradient across the 4px track.
 *
 * Hard stops rather than a fade: this is a read-out of a number, and a soft edge would make the
 * exact position of the value unreadable at the one place the operator is actually looking.
 *
 * The fill is `ink-soft`, taken from the approved prototype and NOT `brand`. Twenty-five blue bars
 * down a 360px panel would make every parameter look like the selected one, and the panel would
 * have nothing left to say "this is the step you are editing" with. Blue is reserved for selection
 * and for the one primary action.
 */
function trackGradient(
  value: number,
  min: number,
  max: number,
  origin: number,
  ramp?: readonly string[],
): string {
  // Ramp thay hẳn dải tô: xem ghi chú ở `ramp` trong SliderProps.
  if (ramp && ramp.length > 1) return `linear-gradient(90deg, ${ramp.join(', ')})`;

  const span = max - min || 1;
  const pct = ((value - min) / span) * 100;
  const originPct = ((origin - min) / span) * 100;
  const lo = Math.min(originPct, pct);
  const hi = Math.max(originPct, pct);
  return (
    `linear-gradient(90deg,` +
    /* DẢI TÔ XÁM `ink-soft`, KHÔNG PHẢI BRAND — luật của Đại ca, ghi lại 04/09 11:45 sau khi tôi
       tự ý đổi sang xanh và bị bắt: xanh là màu của HÀNH ĐỘNG (nút chính, công tắc bật), thanh
       tham số là chỗ ĐỌC SỐ, không phải chỗ bấm. Một panel hai mươi lăm thanh mà thanh nào cũng
       xanh thì không còn gì nổi lên. Đừng đổi lại. */
    `var(--slider-ranh) ${lo}%,` +
    `var(--color-ink-soft) ${lo}%,` +
    `var(--color-ink-soft) ${hi}%,` +
    `var(--slider-ranh) ${hi}%)`
  );
}

/** The default read-out: a bare number, signed when the polarity makes the sign meaningful. */
function defaultFormat(value: number, kind: SliderKind): string {
  return kind === 'bipolar' && value > 0 ? `+${value}` : String(value);
}

export const Slider = React.forwardRef<HTMLInputElement, SliderProps>(function Slider(
  {
    label,
    actions,
    kind = 'unipolar',
    value,
    onChange,
    onCommit,
    min,
    max,
    step = 1,
    format,
    hideValue = false,
  ramp,
    className,
    style,
    disabled,
    ...rest
  },
  ref,
) {
  const range = RANGES[kind];
  const lo = min ?? range.min;
  const hi = max ?? range.max;
  /*
   * The origin is clamped into the range rather than trusted. A caller can legitimately hand a
   * bipolar slider a range that does not contain zero (a tuning knob at 0.5 … 1.6 that still reads
   * as a direction around its default), and an unclamped origin would put the fill's anchor off the
   * end of the track and paint a band that starts outside the control.
   */
  const origin = Math.min(hi, Math.max(lo, range.origin));

  const readout = format ? format(value) : defaultFormat(value, kind);

  /*
   * `onCommit` is raised from the pointer and the key coming up rather than from the DOM `change`
   * event. React normalises `change` on a range input to fire on every input, so it is not the
   * "landed" signal its name suggests — wiring a preview request to it would fire a request per
   * pixel, which is the exact thing the two-callback split exists to prevent.
   */
  const commit = () => onCommit?.(value);

  return (
    <div className={cn('w-full', disabled && 'opacity-50', className)}>
      {label !== undefined || !hideValue ? (
        // `items-baseline`, not `items-center`: the label is 13px sans and the read-out is 12px
        // mono, and two different sizes on one line are aligned on the baseline they share.
        // 6px below, which is the icon-gap step — it keeps the label attached to its own track
        // rather than floating between two rows of a twenty-five-slider panel.
        <div className="mb-1.5 flex items-baseline justify-between gap-2">
          <span className="min-w-0 truncate text-body text-ink">{label}</span>
          <span className="flex shrink-0 items-center gap-2">
          {hideValue ? null : (
            // Mono, and `tabular-nums` comes with the token: the read-out changes while the operator
            // drags, and proportional digits would make the label beside it twitch on every frame.
            <span className="shrink-0 text-mono text-ink-soft">{readout}</span>
          )}
          {actions}
          </span>
        </div>
      ) : null}

      <input
        ref={ref}
        type="range"
        min={lo}
        max={hi}
        step={step}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(Number(event.currentTarget.value))}
        onPointerUp={commit}
        onKeyUp={commit}
        // A screen reader announces `aria-valuetext` in place of the raw number, so a bipolar
        // slider says "+12" rather than "12" and a formatted one keeps its unit.
        aria-valuetext={readout}
        // Nhãn nhìn thấy cũng là TÊN trợ năng (C-14, 05/09 đêm): 12 thanh trong inspector Clip chỉ có
        // `aria-valuetext` nên VoiceOver đọc «100» thay vì «Âm lượng». Caller truyền `aria-label`
        // riêng thì `...rest` ở dưới vẫn thắng; nhãn không phải chuỗi (ReactNode) thì để trống như cũ.
        aria-label={typeof label === 'string' ? label : undefined}
        {...rest}
        className="ds-range"
        // A caller's own `style` is spread FIRST so `--track` cannot be clobbered by it — the
        // gradient is not decoration, it is the read-out of the value.
        style={
          {
            ...style,
            ['--track' as string]: trackGradient(value, lo, hi, origin, ramp),
          } as React.CSSProperties
        }
      />
    </div>
  );
});
