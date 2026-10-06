/**
 * MỘT KHỐI GẬP/MỞ — `<details>` thật, dòng summary xám nhỏ + chevron xoay, thân bên dưới.
 *
 *   <Disclosure summary={t('Advanced')}>…</Disclosure>
 *   <Disclosure tone="sunken" defaultOpen
 *               summary={<>{t('Generation defaults')} <span className="text-mono">{`${w}×${h}`}</span></>}>
 *     …
 *   </Disclosure>
 *   <Disclosure open={mo} onToggle={setMo} summary={t('Technical details')}>…</Disclosure>
 *
 * VÌ SAO CÓ (chuẩn hoá 04/09): hai kiểu `<details>` tự vẽ (ExportDialog, SdcppKhoBlock) — một
 * cái có viền một cái không, hai cỡ chữ summary. Dùng cho «Nâng cao», «Thông tin kỹ thuật»,
 * «Kiểu chữ» — thứ ít chạm, đóng mặc định, và mỗi summary NÊN nêu giá trị chính («độ nhạy 50 ·
 * 12 khung») để không phải mở ra mới biết.
 *
 * VẪN LÀ `<details>` NATIVE, không phải một `useState` + div: bàn phím, trình đọc màn hình và
 * `find-in-page` của trình duyệt đều đã biết nó. Điều khiển được (`open` + `onToggle`) hoặc tự
 * quản (`defaultOpen`); ở cả hai kiểu `onToggle` nhận `boolean` đã tính, không phải event.
 */
import React from 'react';
import { ChevronRight } from 'lucide-react';
import { cn } from './cn';

export type DisclosureTone = 'plain' | 'sunken';

export interface DisclosureProps
  extends Omit<React.DetailsHTMLAttributes<HTMLDetailsElement>, 'open' | 'onToggle'> {
  summary: React.ReactNode;
  defaultOpen?: boolean;
  /** Có thì primitive thành controlled; `onToggle` phải ghi lại giá trị. */
  open?: boolean;
  onToggle?: (open: boolean) => void;
  /** `sunken` = khay chìm bo góc, cho khối đứng một mình trong thẻ. */
  tone?: DisclosureTone;
}

export const Disclosure = React.forwardRef<HTMLDetailsElement, DisclosureProps>(function Disclosure(
  { summary, defaultOpen = false, open, onToggle, tone = 'plain', className, children, ...rest },
  ref,
) {
  const [moTuQuan, setMoTuQuan] = React.useState(defaultOpen);
  const mo = open ?? moTuQuan;
  return (
    <details
      ref={ref}
      {...rest}
      open={mo}
      onToggle={(e) => {
        const gioMo = e.currentTarget.open;
        if (open === undefined) setMoTuQuan(gioMo);
        if (gioMo !== mo) onToggle?.(gioMo);
      }}
      className={cn(
        'group min-w-0',
        /* `py-1` chứ không `py-2`: summary đã cao 32 (`min-h-control-md`), 32 + 2·4 = 40 là một
           bậc control; 48 thì khay đóng trông như một nút to bị bỏ trống. */
        tone === 'sunken' && 'rounded-control bg-sunken px-3 py-1',
        className,
      )}
    >
      <summary
        className={cn(
          'flex min-h-control-md cursor-pointer list-none items-center gap-2 text-caption text-ink-soft',
          'transition-colors hover:text-ink [&::-webkit-details-marker]:hidden',
        )}
      >
        <ChevronRight className="size-3.5 shrink-0 transition-transform group-open:rotate-90" aria-hidden="true" />
        <span className="min-w-0 flex-1">{summary}</span>
      </summary>
      <div className="min-w-0 pb-1">{children}</div>
    </details>
  );
});
