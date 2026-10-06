/**
 * MỘT HÀNG THIẾT LẬP — nhãn (+ dòng phụ / chấm «?») bên trái, công tắc HOẶC một control bên phải.
 *
 *   <SettingRow label={t('Write manifest')} on={ghiManifest} onToggle={daoManifest}
 *               info={t('A JSON next to the clips, for re-running the cut.')} />
 *   <SettingRow label={t('Subtitle style')} id="kieu-phu-de"
 *               control={<SegmentedControl … />} />
 *   <SwitchRow label={t('Snap')} on={snap} onToggle={daoSnap} note={t('Nearest 0.1 s')} />
 *
 * VÌ SAO CÓ (chuẩn hoá 04/09): ba bản `ToggleRow` (Cut, Download, DesignColorList) cùng một hình
 * mà ba file, và §I-7 cấm hai workspace chung gì ngoài `components/ui/` — nên bản chung phải ở đây.
 *
 * DẠNG CÔNG TẮC: MỘT `<button aria-pressed>` bọc `<Switch>` (hình, đúng hợp đồng của Switch.tsx)
 * và trải vùng bấm ra CẢ HÀNG bằng `after:absolute after:inset-0` trên hàng `relative` — handler,
 * tiêu điểm và vùng bấm vẫn ở một nút. Nhãn và chấm «?» là ANH EM của nút, không phải con của nó.
 * VÌ SAO (05/09, R-03): bản cũ để cả hàng là `<button>` và `InfoDot` (một `<button>` thật) nằm
 * trong — HTML cấm `<button>` lồng `<button>`, React in console đỏ ngay khi hộp Xuất mount, và cú
 * bấm «?» nổi bọt lên `onToggle` ⇒ «Xuất nhanh» bị lật mỗi lần hỏi «vì sao». Chấm «?» đứng ngoài
 * nút + `z-10` để nó nổi trên lớp `after:` — bấm «?» chỉ mở tooltip. Nhãn là `<label for>` trỏ
 * vào nút: tên trợ năng đi qua đúng cơ chế HTML, không chép chuỗi vào `aria-label`.
 * DẠNG CONTROL: hàng là một `<div>`, nhãn là `<label for={id}>` khi có `id` — một `<label>` không
 * trỏ vào đâu là nói dối trong cây a11y (bài của Field), nên không có `id` thì vẽ `<span>`.
 *
 * `note` chỉ hiện khi KHÔNG có `info` — cùng một câu không được đứng hai lần; chấm «?» thắng vì
 * nó không tốn dòng (lệnh Đại ca, vấn đề 10). `note` vẫn vào `title` để rê chuột đọc được.
 */
import React from 'react';
import { InfoDot } from './InfoDot';
import { Switch } from './Switch';
import { cn } from './cn';

interface SettingRowBase {
  label: string;
  /** Một dòng xám dưới nhãn. Bị `info` thay thế khi cả hai cùng có. */
  note?: string;
  /** Câu giải thích sau chấm «?» cạnh nhãn. */
  info?: string;
  disabled?: boolean;
  /** `id` của control bên phải (dạng control) — có nó thì nhãn thành `<label for>`. */
  id?: string;
  className?: string;
}

export interface SettingRowSwitchProps extends SettingRowBase {
  on: boolean;
  onToggle: () => void;
  control?: undefined;
}

export interface SettingRowControlProps extends SettingRowBase {
  /** Thay công tắc bằng một control: SegmentedControl, Input, Select. `Exclude<…, undefined>` để
   *  `props.control !== undefined` phân biệt được hai dạng — `ReactNode` trần chứa cả `undefined`
   *  nên TS không thu hẹp được union. */
  control: Exclude<React.ReactNode, undefined>;
  on?: undefined;
  onToggle?: undefined;
}

export type SettingRowProps = SettingRowSwitchProps | SettingRowControlProps;

const HANG = 'flex w-full min-h-control-sm items-center gap-3 rounded-control px-2 text-left';

export const SettingRow = React.forwardRef<HTMLElement, SettingRowProps>(function SettingRow(props, ref) {
  const { label, note, info, disabled, id, className } = props;
  const coNote = note !== undefined && info === undefined;
  const title = coNote ? `${label} — ${note}` : label;
  /* Dạng công tắc: nút nhận tên qua `<label for>` — `<button>` là phần tử gán-nhãn-được, và một
     `<label>` là NHÃN theo đúng nghĩa HTML (máy đếm văn xuôi của `check:chu` cũng bỏ qua nó như
     bỏ qua chữ trong `button`). Không `aria-label` chép lại chuỗi lần hai. */
  const nutId = React.useId();
  const laCongTac = props.control === undefined;

  const nhan = (
    <span className="min-w-0 flex-1 py-1">
      <span className="flex min-w-0 items-center gap-1.5">
        {laCongTac ? (
          <label htmlFor={nutId} className={cn('truncate text-body', props.on ? 'text-ink' : 'text-ink-soft')}>
            {label}
          </label>
        ) : id !== undefined ? (
          <label htmlFor={id} className="truncate text-body text-ink">
            {label}
          </label>
        ) : (
          <span className="truncate text-body text-ink">{label}</span>
        )}
        {info !== undefined ? (
          /* `z-10`: nổi trên lớp `after:` trải vùng bấm của nút công tắc (xem đầu file). */
          <InfoDot label={label} align="start" className="z-10">
            {info}
          </InfoDot>
        ) : null}
      </span>
      {coNote ? <span className="block text-caption text-ink-soft">{note}</span> : null}
    </span>
  );

  if (props.control !== undefined) {
    return (
      /* Cast vì một forwardRef chỉ khai được MỘT kiểu phần tử; hàng này khi là <button> khi là
         <div>, và HTMLElement là mẫu số chung thật của cả hai. */
      <div ref={ref as React.Ref<HTMLDivElement>} title={title} className={cn(HANG, disabled && 'opacity-50', className)}>
        {nhan}
        <span className="flex shrink-0 items-center">{props.control}</span>
      </div>
    );
  }

  return (
    <div
      ref={ref as React.Ref<HTMLDivElement>}
      title={title}
      className={cn(
        HANG,
        'relative transition-colors hover:bg-sunken',
        disabled && 'pointer-events-none opacity-50',
        className,
      )}
    >
      {nhan}
      {/* Nút THẬT là cái này: tên đến từ `<label for={nutId}>` ở trên; `after:inset-0` trải vùng
          bấm ra trọn hàng `relative` — bấm vào chữ, vào dòng phụ hay khoảng trống đều là bấm nút. */}
      <button
        id={nutId}
        type="button"
        onClick={props.onToggle}
        aria-pressed={props.on}
        disabled={disabled}
        className="flex shrink-0 items-center rounded-control after:absolute after:inset-0 after:content-['']"
      >
        <Switch name="" on={props.on} />
      </button>
    </div>
  );
});

/** Cùng một primitive, khai riêng cho chỗ chỉ có công tắc — không nhận `control`. */
export type SwitchRowProps = SettingRowSwitchProps;
export const SwitchRow = SettingRow as React.ForwardRefExoticComponent<
  SwitchRowProps & React.RefAttributes<HTMLElement>
>;
