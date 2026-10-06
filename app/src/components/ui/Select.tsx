/**
 * Ô CHỌN — `<select>` gốc trong cùng khung với `<Input>`, mũi tên vẽ chồng bên phải.
 *
 *   <Select id="codec" value={codec} onChange={(e) => setCodec(e.target.value)}>
 *     <option value="h264">H.264</option>
 *   </Select>
 *   <Select size="sm" wrapperClassName="w-40" …>…</Select>
 *
 * VÌ SAO LÀ `<select>` GỐC chứ không một listbox tự vẽ: bàn phím gõ chữ đầu để nhảy, VoiceOver
 * đọc đúng, và trên macOS nó là popover hệ thống — thứ người dùng đã biết. Chỉ mũi tên là của
 * app (`appearance-none` gỡ mũi tên UA vì nó không nhận theme).
 *
 * `className` xuống `<select>`; bề ngang đặt qua `wrapperClassName` vì mũi tên neo vào cái bọc —
 * một `className="w-40"` trên select trong cái bọc full-width sẽ để mũi tên trôi xa khỏi ô.
 */
import React from 'react';
import { ChevronDown } from 'lucide-react';
import { INPUT_CO, INPUT_KHUNG, type InputSize } from './Input';
import { cn } from './cn';

export interface SelectProps extends Omit<React.SelectHTMLAttributes<HTMLSelectElement>, 'size'> {
  size?: InputSize;
  mono?: boolean;
  invalid?: boolean;
  wrapperClassName?: string;
}

export const Select = React.forwardRef<HTMLSelectElement, SelectProps>(function Select(
  { size = 'md', mono = false, invalid = false, wrapperClassName, className, children, ...rest },
  ref,
) {
  return (
    <span className={cn('relative block w-full min-w-0', wrapperClassName)}>
      <select
        ref={ref}
        aria-invalid={invalid || undefined}
        {...rest}
        className={cn(
          INPUT_KHUNG,
          INPUT_CO[size],
          /* `pr-8`: chỗ cho mũi tên 16px + 12px lề phải; `appearance-none` gỡ mũi tên UA. */
          'appearance-none pr-8',
          mono ? 'text-mono-sm' : 'text-body',
          invalid && 'border-danger-line',
          className,
        )}
      >
        {children}
      </select>
      <ChevronDown
        className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-ink-soft"
        aria-hidden="true"
      />
    </span>
  );
});
