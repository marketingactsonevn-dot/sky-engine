/**
 * NHÃN ĐẦU MỘT NHÓM — một dòng chữ nhỏ, xám; tuỳ chọn icon trái · chấm «?» sau chữ · nút bên phải.
 *
 *   <SectionLabel>{t('Folders')}</SectionLabel>
 *   <SectionLabel size="xs" icon={<Cpu />} info={t('Runs on this Mac, no account needed.')}
 *                 actions={<Button size="sm" variant="ghost">{t('Reset')}</Button>}>
 *     {t('Engine & model')}
 *   </SectionLabel>
 *
 * VÌ SAO CÓ (chuẩn hoá 04/09): đo được 3 `SectionLabel` + 3 `SubHead` cục bộ và 64 chỗ gõ tay
 * `text-label uppercase tracking-caps text-ink-soft` — cùng MỘT vai, sáu cách viết, và một nửa
 * giãn chữ thường như chữ hoa. Nay token do `nhanTheoChu()` chọn theo CHÍNH CHUỖI: câu thường
 * (mặc định) ⇒ `text-label-lc` / `text-label-xs-lc`; chuỗi HOA, hoặc người gọi khai
 * `uppercase` trong `className`, ⇒ token caps-native có giãn. Không `t()` bên trong — chuỗi qua prop.
 *
 * Token nằm trên phần tử GỐC chứ không trên span chữ, để `className` của người gọi (một `text-ink`,
 * một `uppercase`) đè được đúng thứ nó nhắm tới; `actions` mang token riêng của chúng nên không
 * thừa kế gì đáng kể.
 */
import React from 'react';
import { InfoDot } from './InfoDot';
import { cn } from './cn';
import { nhanTheoChu } from './capsTracking';

export type SectionLabelSize = 'sm' | 'xs';

export interface SectionLabelProps extends React.HTMLAttributes<HTMLDivElement> {
  /** `sm` = 11px (mặc định) · `xs` = 10px cho nhóm con bên trong một section. */
  size?: SectionLabelSize;
  /** Glyph trước chữ, 14px, cùng mực xám với chữ. Ẩn với trình đọc màn hình. */
  icon?: React.ReactNode;
  /** Câu giải thích cất sau chấm «?» ngay sau chữ. Người gọi đã dịch. */
  info?: string;
  /**
   * Nhãn a11y của chấm «?» («Về …»). Mặc định lấy chính chữ khi `children` là chuỗi; khi
   * `children` là node thì rơi về `info` — không có chuỗi cứng nào trong primitive này.
   */
  infoLabel?: string;
  /** Đẩy sang mép phải: nút reset, một Chip đếm, một giá trị. */
  actions?: React.ReactNode;
}

export const SectionLabel = React.forwardRef<HTMLDivElement, SectionLabelProps>(function SectionLabel(
  { size = 'sm', icon, info, infoLabel, actions, className, children, ...rest },
  ref,
) {
  const co = size === 'xs' ? 'label-xs' : 'label';
  const nhanChoDot = infoLabel ?? (typeof children === 'string' ? children : info);
  return (
    <div
      ref={ref}
      {...rest}
      className={cn(
        'studio-section flex min-w-0 items-center gap-1.5',
        nhanTheoChu(children, co, typeof className === 'string' ? className : undefined),
        'text-ink-soft',
        className,
      )}
    >
      {icon ? (
        <span className="inline-flex shrink-0 items-center [&>svg]:size-3.5" aria-hidden="true">
          {icon}
        </span>
      ) : null}
      {/* `title` chỉ khi là chuỗi: một nhãn bị `truncate` mà không đọc lại được là giấu chữ
          (bài «Vùng nhỏ nhất (phần nghìn)» của Field, 29/08). */}
      <span className="min-w-0 truncate" title={typeof children === 'string' ? children : undefined}>
        {children}
      </span>
      {info !== undefined && nhanChoDot !== undefined ? (
        <InfoDot label={nhanChoDot} align="start">
          {info}
        </InfoDot>
      ) : null}
      {actions !== undefined ? (
        <span className="ml-auto flex shrink-0 items-center gap-2">{actions}</span>
      ) : null}
    </div>
  );
});
