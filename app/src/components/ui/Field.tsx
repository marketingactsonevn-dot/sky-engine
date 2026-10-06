/**
 * A label, its control, and an optional hint, at the right vertical rhythm.
 *
 * 8px from the label to the control (things that belong together), 4px from the control to its
 * hint (the hint belongs to the control more tightly still). Those two numbers were the ones most
 * often improvised on the old settings screens, which is why one drawer's fields were 6px apart and
 * the next one's were 10px.
 *
 * IT WRAPS THE CONTROL, IT DOES NOT CREATE ONE. Pass your existing <select>, <input> or
 * <SegmentedControl> as the child, exactly as it already is — with its own value, onChange,
 * disabled, id and aria attributes untouched. This component owns spacing and type and nothing else.
 *
 * THE LABEL ELEMENT IS CHOSEN BY WHETHER IT CAN DO ITS JOB. Pass `htmlFor` and you get a real
 * <label for="…">, which is what makes clicking the word focus the control and what makes a screen
 * reader announce the two together. Omit it and you get a <span>: a <label> with nothing to point at
 * is a lie in the accessibility tree, and silently wrapping the child to create an implicit
 * association would be this component inventing behaviour, which it is not allowed to do.
 *
 * THE HINT IS `text-caption`, THE SECOND-LINE TOKEN, and it is left-aligned like every other block
 * of text in the app. Nothing is centred that is not a single short line.
 */
import React from 'react';
import { InfoDot } from './InfoDot';
import { cn } from './cn';
import { nhanTheoChu } from './capsTracking';

export interface FieldProps extends React.HTMLAttributes<HTMLDivElement> {
  /**
   * The field's name. Sentence case or caps — `nhanTheoChu()` reads the string and picks the
   * matching token, so the caller does not have to know which case the translation will produce.
   *
   * ⚠ CÂU CŨ Ở ĐÂY LÀ MỘT LỜI HỨA KHÔNG GIỮ ĐƯỢC: *«the token carries the tracking either way»*.
   * `text-label` mang 0.04em — nó giãn được chữ hoa, nó KHÔNG bỏ giãn được cho chữ thường. Hậu
   * quả đo được 29/08: 18 nhãn `<Field>` viết thường trong Config Hub của Cut («Ngưỡng dò», «Số
   * khung lấy mẫu», «Âm lượng nhạc»…) đều bị giãn như chữ hoa.
   */
  label: React.ReactNode;
  /**
   * The `id` of the control this labels. Supply it and the label becomes a real `<label for>`;
   * without it there is nothing to point at, so a `<span>` is drawn instead.
   */
  htmlFor?: string;
  /** One grey line under the control: units, a warning, what the setting actually does. */
  hint?: React.ReactNode;
  /**
   * CÙNG LOẠI NỘI DUNG VỚI `hint`, NHƯNG CẤT SAU MỘT CHẤM «?» CẠNH NHÃN (mũi TEXT, 29/08).
   *
   * Đại ca: «giao diện nên chủ yếu hiện TÊN CHỨC NĂNG · NÚT ĐIỀU KHIỂN · GIÁ TRỊ · TRẠNG THÁI
   * QUAN TRỌNG; giải thích phụ thì cho vào tooltip». Một cột 20 núm, mỗi núm một dòng dạy dải
   * giá trị, là cột không lướt được — đo được 2565 ký tự văn xuôi ở riêng Config Hub của Cut.
   *
   * LUẬT CHỌN GIỮA HAI PROP NÀY, ĐỂ KHÔNG PHẢI ĐOÁN Ở TỪNG CHỖ GỌI:
   *   · `hint` — thứ người dùng cần thấy MÀ KHÔNG PHẢI HỎI: một cảnh báo, một trạng thái, giá
   *     trị đang có hiệu lực, hệ quả của lựa chọn vừa bấm.
   *   · `info` — thứ trả lời câu hỏi «cái này làm gì / dải bao nhiêu / vì sao»: hỏi một lần rồi
   *     thôi. Đây là chỗ của gần như mọi dòng dạy cách dùng.
   *
   * Dùng được CẢ HAI trên một field: `hint` giữ con số đang có hiệu lực, `info` giữ bài giảng.
   */
  info?: React.ReactNode;
  /** Right of the label — a value read-out, a reset button, a state chip. */
  actions?: React.ReactNode;
}

export const Field = React.forwardRef<HTMLDivElement, FieldProps>(function Field(
  { label, htmlFor, hint, info, actions, className, children, ...rest },
  ref,
) {
  /* Token nhãn CHỌN THEO CHÍNH CHUỖI — xem `nhanTheoChu` trong capsTracking.ts và khối
     `--text-label-lc` trong index.css. Cùng cỡ, cùng đậm, khác đúng tracking. */
  const labelClassName = cn('min-w-0 truncate text-ink-soft', nhanTheoChu(label));

  /*
   * NHÃN BỊ CẮT THÌ PHẢI CÓ TOOLTIP — không bao giờ được «cắt câm» (mũi B, 29/08).
   *
   * `truncate` ở trên là quyết định đúng: một cột thiết lập cần mép phải thẳng, và một nhãn dài
   * đẩy ô nhập ra ngoài thẻ thì tệ hơn. Nhưng cắt mà KHÔNG có `title` là giấu chữ: đo trên Chrome
   * thật 29/08 (headless, hệ số 1, cả 1512×950 lẫn 1280×800) thì «Vùng nhỏ nhất (phần nghìn)» trong Config
   * Hub của Cut cần 158 px mà chỉ có 154 — bốn pixel, đủ để nuốt mất chữ cuối, và không một cách
   * nào đọc lại được: không tooltip, không chấm «?» nào chứa nguyên văn cái TÊN.
   *
   * Đặt ở đây, MỘT chỗ, là vá cho MỌI `<Field>` trong cả app — kể cả những nhãn chưa ai đo, kể cả
   * khi bản dịch tiếng Việt của một khoá nào đó dài thêm ngày mai.
   *
   * Chỉ khi nhãn là CHUỖI: `title` nhận text, mà `label` cho phép cả `ReactNode` (icon + chữ). Ép
   * một node thành chuỗi ở đây sẽ ra «[object Object]», tức một tooltip nói dối.
   */
  const labelTitle = typeof label === 'string' ? label : undefined;

  // The two gaps are margins rather than one flex `gap-*`, because they are deliberately different:
  // a single `gap` would force the hint to sit as far from the control as the label does, and the
  // whole point is that it sits closer.
  return (
    <div ref={ref} {...rest} className={cn('flex min-w-0 flex-col', className)}>
      {/* The label row is its own line so `actions` sits hard right of the label, not of the
          control — a reset button belongs to the name of the setting, not to its value. */}
      <div className="mb-2 flex min-w-0 items-center justify-between gap-2">
        {/* Nhãn + chấm «?» đi liền nhau thành MỘT cụm, tách khỏi `actions` bên phải: cái chấm
            giải thích CÁI TÊN, nên nó phải dính vào tên chứ không trôi về phía nút reset. */}
        <span className="flex min-w-0 items-center gap-1.5">
          {htmlFor !== undefined ? (
            <label htmlFor={htmlFor} className={labelClassName} title={labelTitle}>
              {label}
            </label>
          ) : (
            <span className={labelClassName} title={labelTitle}>
              {label}
            </span>
          )}
          {info !== undefined ? (
            /* Nhãn của chấm sinh từ CHÍNH tên field khi tên là chuỗi — không chỗ gọi nào phải
               nhớ khai thêm một chuỗi nữa, và mười cái «?» trong một cột vẫn phân biệt được. */
            <InfoDot label={typeof label === 'string' ? label : 'Thông tin'} align="start">
              {info}
            </InfoDot>
          ) : null}
        </span>
        {actions !== undefined ? (
          <span className="flex shrink-0 items-center gap-2">{actions}</span>
        ) : null}
      </div>

      {children}

      {/* 4px, tighter than the 8px above the control, so the hint reads as belonging to the control
          it sits under rather than to the next field down. */}
      {hint !== undefined ? <div className="mt-1 text-caption text-ink-soft">{hint}</div> : null}
    </div>
  );
});
