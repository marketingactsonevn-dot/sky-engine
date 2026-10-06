/**
 * The design-system barrel.
 *
 *   import { Button, Card, Slider } from './ui';
 *
 * Only components and their prop TYPES leave this file. `cn` is deliberately absent: it is a plain
 * function, and a module that exports both components and functions defeats React Fast Refresh —
 * import it from './ui/cn' if you need it.
 *
 * Types are re-exported with `export type` because tsconfig runs `verbatimModuleSyntax`, which keeps
 * import/export syntax exactly as written; a plain `export` of an interface would emit a runtime
 * export of something that does not exist.
 *
 * BẢY PRIMITIVE CỦA FASTCUT (ListRow, StatRow, Callout, ProgressBar, KeyCap, Toolbar, Field) đã được
 * chép NGUYÊN VĂN từ `App Cut Video Engine/src/components/ui/` khi gộp hai app (15/08). Workspace Cut
 * (`src/cut/`) import qua shim `src/cut/components/ui/index.ts` → trỏ về đúng file này, nên hai
 * workspace dùng MỘT bộ primitive, không có bản sao thứ hai để lệch.
 */

export { Button } from './Button';
export type { ButtonProps, ButtonSize, ButtonVariant } from './Button';

export { IconButton } from './IconButton';
export type { IconButtonProps, IconButtonSize, IconButtonVariant } from './IconButton';

export { Card } from './Card';
export type { CardPadding, CardProps } from './Card';

export { Chip } from './Chip';
export type { ChipProps, ChipShape, ChipSize, ChipTone } from './Chip';

export { Switch } from './Switch';
export type { SwitchProps } from './Switch';

export { SegmentedControl } from './SegmentedControl';
/* Hai chuỗi «đang chọn / đang nghỉ» của rãnh, xuất ra cho HAI chỗ buộc phải dựng lại rãnh tại chỗ
   (lý do đo được ghi ở từng chỗ). Chép tay lần thứ ba là cách app có hai kiểu «đang chọn». */
export { LOP_DOAN_CHON, LOP_DOAN_NGHI } from './SegmentedControl';
export type { SegmentedControlOption, SegmentedControlProps } from './SegmentedControl';

export { Slider } from './Slider';
export type { SliderKind, SliderProps } from './Slider';

export { Divider } from './Divider';
export type { DividerProps } from './Divider';

export { ConfirmPopover, NamePopover, PopoverAnchor } from './ConfirmPopover';
export type { ConfirmPopoverProps, NamePopoverProps, PopoverAnchorProps } from './ConfirmPopover';

/* --- Chép nguyên từ FastCut (15/08) — dùng chung cho cả hai workspace ----------------------- */

export { ListRow } from './ListRow';
export type { ListRowProps } from './ListRow';

export { StatRow } from './StatRow';
export type { StatRowProps } from './StatRow';

export { Callout } from './Callout';
export type { CalloutProps, CalloutTone } from './Callout';

export { ProgressBar } from './ProgressBar';
export type { ProgressBarProps, ProgressTone } from './ProgressBar';

export { ProgressAsymptote } from './ProgressAsymptote';
export type { ProgressAsymptoteProps } from './ProgressAsymptote';

export { Toolbar } from './Toolbar';
export type { ToolbarGap, ToolbarProps } from './Toolbar';

export { Field } from './Field';
export type { FieldProps } from './Field';

export { KeyCap } from './KeyCap';
export type { KeyCapProps } from './KeyCap';

/* --- Chấm «?» dùng chung (mũi TEXT, 29/08) — chỗ ở của chữ giải thích từng nằm thường trực -- */

export { InfoDot } from './InfoDot';
export type { InfoDotProps } from './InfoDot';

/* --- Seven shared primitives from the UI standardisation --------------------------------------- */

export { SectionLabel } from './SectionLabel';
/* Hai primitive của Trung tâm cấu hình (06/09 vòng 7) — đầu mục và dải số liệu tổng quan. Chúng
   nằm ở `ui/` chứ không ở `hub/` vì cả bốn workspace dùng, và ba trong bốn không import gì từ
   `components/hub/`. */
export { HubMuc } from './HubMuc';
export type { HubMucProps } from './HubMuc';
export { HubTongQuan } from './HubTongQuan';
export type { HubTongQuanProps, OTongQuan } from './HubTongQuan';
export type { SectionLabelProps, SectionLabelSize } from './SectionLabel';

export { SettingRow, SwitchRow } from './SettingRow';
export type { SettingRowControlProps, SettingRowProps, SettingRowSwitchProps, SwitchRowProps } from './SettingRow';

export { PathField } from './PathField';
export type { PathFieldProps } from './PathField';

export { Disclosure } from './Disclosure';
export type { DisclosureProps, DisclosureTone } from './Disclosure';

export { Input } from './Input';
export type { InputProps, InputSize } from './Input';

export { Select } from './Select';
export type { SelectProps } from './Select';

export { DialogShell, useNganXep } from './DialogShell';
export type { DialogShellProps, DialogWidth } from './DialogShell';

/* --- Hệ thiết kế của HỌ HỘP THOẠI tạo mới/xuất (06/09 vòng 5) — bốn popup dùng chung --------- */

export { DialogColumn, DialogColumns, DialogHeading, DialogPreview, DialogStep } from './DialogParts';
export type {
  DialogColumnProps, DialogColumnsProps, DialogHeadingProps, DialogPreviewProps, DialogStepProps,
} from './DialogParts';

/* --- Ô chọn mẫu (05/09, FEEDBACK vòng 2 §2) — một khuôn cho khổ · bố cục · phạm vi · khuôn xuất --- */

/* `LOP_MAU_CHON`/`LOP_MAU_NGHI` KHÔNG còn ra khỏi `ui/` (08/09). Hai hằng ấy là TRẠNG THÁI
   CHỌN của cả họ ô mẫu; một file ngoài `ui/` mượn được chúng nghĩa là nó dựng được một ô mẫu thứ
   hai bằng đúng màu của ô thứ nhất — cửa mà `ThePhamVi` của hộp Xuất đã chui qua suốt 05→08/09.
   Chúng vẫn `export` trong chính `PresetCard.tsx` (file khác trong `ui/` có thể cần); đây là hàng
   rào của trình biên dịch, đứng TRƯỚC hàng rào của cổng (luật T12 của `check:tokens`). */
export { PresetCard, PresetGrid, PresetTile, RatioGlyph, tiLeRutGon } from './PresetCard';
export type { PresetCardProps, PresetCardSize, PresetGridCols, PresetGridProps, PresetTileProps } from './PresetCard';

/* --- Thanh chọn công cụ cọ (mũi BRUSH 04/09) — một khuôn cho Healing · Nền · Design · Bóp mặt tay --- */

export { BrushToolbar, brushToolTitle } from './BrushToolbar';
export type { BrushTool, BrushToolbarAction, BrushToolbarProps } from './BrushToolbar';

/* --- Tay cầm kéo dãn (mũi VỎ 04/09) — một kiểu cho splitter Fast Cut + mép danh sách các panel --- */

export {
  ResizeGrip,
  RESIZE_GRIP_PX,
  RESIZE_GRIP_STEP_LARGE_PX,
  RESIZE_GRIP_STEP_PX,
} from './ResizeGrip';
export type { ResizeGripProps } from './ResizeGrip';
