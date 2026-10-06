/**
 * SHIM TẠM (04/09, chuẩn hoá UX/UI): `ToggleRow` của Download nay CHỈ là một vỏ mỏng quanh
 * `SettingRow` dùng chung (một bản thay cho ba bản ToggleRow). Bản vẽ riêng đã xoá; file này còn
 * vì `OptionsPanel.tsx` (mũi khác đang sửa) vẫn import nó. Khi OptionsPanel chuyển sang
 * `SettingRow` thẳng thì XOÁ file này — không có lý do nào khác để nó tồn tại.
 */
import { SettingRow } from '../../components/ui';

export function ToggleRow({
  label, note, noteInline = false, on, disabled, onToggle,
}: {
  label: string;
  note?: string;
  /** In `note` thành dòng xám dưới nhãn; tắt thì `note` không vẽ (SettingRow công tắc không nhận chấm «?»). */
  noteInline?: boolean;
  on: boolean;
  disabled?: boolean;
  onToggle: () => void;
}) {
  return (
    <SettingRow
      label={label}
      note={noteInline ? note : undefined}
      on={on}
      onToggle={onToggle}
      disabled={disabled}
    />
  );
}
