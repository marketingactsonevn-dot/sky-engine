/**
 * Ô NHẬP MỘT DÒNG — khung chung của mọi `<input>` chữ/số trong app, hai chiều cao.
 *
 *   <Input id="ten" value={ten} onChange={(e) => setTen(e.target.value)} placeholder={t('Name')} />
 *   <Input size="sm" mono type="number" min={0} max={100} value={x} onChange={…} />
 *   <Input invalid={loi !== null} aria-describedby="ten-loi" … />
 *
 * VÌ SAO CÓ (chuẩn hoá 04/09): 30+ `<input>` chép cùng một chuỗi class, mỗi bản lệch một chữ
 * (`h-control` ma ở BangChonMau, `px-2` chỗ này `px-3` chỗ kia). Khung ở đây và CHỈ khung: value,
 * onChange, min/max, id, aria — tất cả đi thẳng xuống `<input>` thật, ref cũng vậy. Không có `type`
 * mặc định (hợp đồng chung của mọi primitive: không đổi hành vi khi thay thế).
 *
 * `size` là prop của primitive, nên thuộc tính HTML `size` (số ký tự) bị Omit — không ai trong app
 * dùng nó, và một prop hai nghĩa là một bẫy.
 */
import React from 'react';
import { cn } from './cn';

export type InputSize = 'sm' | 'md';

export interface InputProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'size'> {
  /** `sm` 28px · `md` 32px (mặc định). Padding ngang đi theo chiều cao: 10 / 12. */
  size?: InputSize;
  /** Số liệu, đường dẫn, seed: `text-mono-sm` thay `text-body`. */
  mono?: boolean;
  /** Viền đỏ nhạt + `aria-invalid`. Câu lỗi là việc của người gọi (một `Field hint`). */
  invalid?: boolean;
}

/* Không `font-*`/`tracking-*` ở đây — token chữ là thứ duy nhất đặt chúng (cn.ts). `outline-none`
   là để viền brand THAY vòng focus của UA chứ không chồng lên nó; `focus-visible:` chứ không
   `focus:` nên chuột bấm vào không vẽ gì, bàn phím Tab tới thì có. */
export const INPUT_KHUNG =
  'w-full min-w-0 rounded-control border border-hairline bg-surface text-ink ' +
  'placeholder:text-ink-soft outline-none transition-colors focus-visible:border-brand ' +
  'disabled:cursor-not-allowed disabled:opacity-50';

export const INPUT_CO: Record<InputSize, string> = {
  sm: 'h-control-sm px-2.5',
  md: 'h-control-md px-3',
};

export const Input = React.forwardRef<HTMLInputElement, InputProps>(function Input(
  { size = 'md', mono = false, invalid = false, className, ...rest },
  ref,
) {
  return (
    <input
      ref={ref}
      aria-invalid={invalid || undefined}
      {...rest}
      className={cn(
        INPUT_KHUNG,
        INPUT_CO[size],
        mono ? 'text-mono-sm' : 'text-body',
        invalid && 'border-danger-line',
        className,
      )}
    />
  );
});
