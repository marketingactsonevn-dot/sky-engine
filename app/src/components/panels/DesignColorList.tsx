/**
 * FILE CON của DesignPanel — bộ từ vựng control mà đợt Properties 31/07 dùng đi dùng lại:
 *
 *   · `DesignColorSection` — BẢNG MÀU chuẩn app (feedback Properties A.5): danh sách 2 CỘT có
 *     TÊN màu, đúng cái chuẩn Đại ca vừa duyệt bên tab Makeup ("UI standard của app"). KHÔNG
 *     import từ MakeupPanel — bên đó ColorRow ghi vào param BGR của engine còn bên này ghi hex
 *     thẳng vào layer; chung markup nhưng khác hợp đồng dữ liệu, nên tự dựng bản của Design
 *     (lệnh đợt này cho phép đúng file con này). GRADIENT nằm BÊN TRONG khu màu (A.5 nguyên
 *     văn: "chức năng gradient nằm bên trong panel màu luôn") — công tắc + màu cuối + góc.
 *   · `RulerRow` — nhãn + readout gõ được + thanh RĂNG CƯA (RulerStrip). Cùng con thước của
 *     tab Color/Makeup, không phải bản sao: hai bản thước là hai cảm giác kéo trên cùng một
 *     app. DesignPanel không đi qua bảng RowDef của Group.tsx (nó ghi vào store layer chứ
 *     không ghi ParamPath) nên cần một wrapper mỏng quanh RulerStrip — wrapper đó sống ở đây
 *     để khu màu (góc gradient) và panel dùng CHUNG một hàng, không mỗi nơi một kiểu.
 *   · `TwoCol` / `ToggleRow` — lưới "2 cột 1 hàng" (A.4 · A.6 · A.7) và hàng công tắc có
 *     bàn phím đầy đủ (mẫu SwitchRow của Group.tsx).
 *
 * Vì sao bảng màu Design là bảng RIÊNG chứ không mượn bảng son/má của Makeup: bảng bên đó là
 * màu MỸ PHẨM (14 tông son đỏ-hồng-nude), còn chữ/shape trên ảnh TVC cần trục màu đồ hoạ
 * (trắng/đen/xám + vòng màu cơ bản). Tên màu TIẾNG ANH làm khoá `t()` — trùng được khoá nào
 * của Makeup (Bright Red, Coral…) thì hưởng luôn bản dịch sẵn có.
 */
import React from 'react';
import { Check, ChevronDown } from 'lucide-react';

import { BRAND_BLUE, BRAND_YELLOW } from '../../lib/design';
import { useT } from '../../lib/i18n';
import { ColorPickerPopover } from '../ColorPickerPopover';
import { RulerStrip } from '../RulerStrip';
import { SegmentedControl, Switch } from '../ui';
import { cn } from '../ui/cn';
import { nhanTheoChu } from '../ui/capsTracking';

/* ══════════════════════════════════════════════════════════════════════════════════════════
   LƯỚI 2 CỘT + HÀNG CÔNG TẮC
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/** "Chia 2 cột chung MỘT hàng" — grid cứng 2 cột, cùng lý do ColorList của Makeup: cột panel
 *  có bề ngang cố định, lưới tự co sẽ nhảy cột đúng ở những bề ngang panel hay rơi vào. */
export function TwoCol({ children }: { children: React.ReactNode }) {
  return <div className="grid grid-cols-2 items-start gap-x-3 gap-y-1">{children}</div>;
}

/** Hàng công tắc — `role="switch"` + Enter/Space theo đúng SwitchRow của Group.tsx; thiếu nó
 *  công tắc vô hình với bàn phím lẫn trình đọc màn hình. */
export function ToggleRow({
  name,
  on,
  disabled,
  onToggle,
}: {
  name: string;
  on: boolean;
  disabled?: boolean;
  onToggle: () => void;
}) {
  return (
    <div className="py-1">
      <Switch
        name={name}
        on={on}
        role="switch"
        aria-checked={on}
        aria-disabled={disabled || undefined}
        tabIndex={disabled ? -1 : 0}
        onClick={() => !disabled && onToggle()}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            if (!disabled) onToggle();
          }
        }}
        className={cn('w-full cursor-pointer justify-between', disabled && 'pointer-events-none opacity-50')}
      />
    </div>
  );
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   HÀNG THƯỚC RĂNG CƯA
   ══════════════════════════════════════════════════════════════════════════════════════════ */

export interface RulerRowProps {
  /** Đã dịch sẵn ở chỗ gọi — hàng này không tự gọi t() cho nhãn. */
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  /** Chấm gốc + đích của double-click — đặt bằng MẶC ĐỊNH của trường, như SliderRow bên Group. */
  origin?: number;
  disabled?: boolean;
  format?: (value: number) => string;
  onChange: (value: number) => void;
}

/**
 * Nhãn + readout + RulerStrip. Readout BẤM ĐƯỢC để gõ số chính xác — cùng lý do SliderRow của
 * Group.tsx: kéo chuột trên trăm bậc trong vài trăm px không bao giờ ra đúng 55. Store design
 * ghi thẳng (không có pha drag/commit riêng) nên onDrag và onCommit đổ về cùng một onChange.
 */
export function RulerRow({ label, value, min, max, step = 1, origin = 0, disabled, format, onChange }: RulerRowProps) {
  const t = useT();
  const [draft, setDraft] = React.useState<string | null>(null);

  const commitDraft = () => {
    if (draft === null) return;
    const parsed = Number.parseFloat(draft.replace(',', '.'));
    setDraft(null);
    if (!Number.isFinite(parsed)) return;
    onChange(Math.min(max, Math.max(min, parsed)));
  };

  const readout = format ? format(value) : String(value);

  return (
    <div className="w-full min-w-0">
      <div className="mb-1 flex items-baseline justify-between gap-2">
        <span className={cn('min-w-0 truncate text-body-md text-ink-soft', disabled && 'opacity-50')}>{label}</span>
        {draft === null ? (
          <span
            role="button"
            tabIndex={disabled ? -1 : 0}
            aria-label={t('Edit {label}', { label })}
            title={t('Click to type an exact value')}
            onClick={() => !disabled && setDraft(String(value))}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                if (!disabled) setDraft(String(value));
              }
            }}
            className={cn(
              /* `py-1 -my-1`: nới VÙNG BẤM lên ~24px mà không đổi một pixel bố cục nào — padding ăn
                 ra ngoài, margin âm thu lại đúng phần vừa nới nên baseline của hàng đứng yên.
                 VÌ SAO: chip «bấm để gõ số» chỉ cao bằng chữ mono (~16px) — dưới chuẩn vùng
                 bấm 24px (đo jsdom 27/08, gate check:uxui canh từ nay). */
              'shrink-0 cursor-text rounded-chip px-1 py-1 -my-1 text-mono text-ink-soft hover:bg-sunken',
              disabled && 'pointer-events-none opacity-50',
            )}
          >
            {readout}
          </span>
        ) : (
          <input
            autoFocus
            value={draft}
            inputMode="decimal"
            aria-label={t('{label} value', { label })}
            onChange={(event) => setDraft(event.currentTarget.value)}
            onBlur={commitDraft}
            onKeyDown={(event) => {
              if (event.key === 'Enter') commitDraft();
              if (event.key === 'Escape') setDraft(null);
            }}
            className="w-12 shrink-0 rounded-chip bg-sunken px-1 text-right text-mono text-ink"
          />
        )}
      </div>
      <RulerStrip
        value={value}
        lo={min}
        hi={max}
        step={step}
        origin={origin}
        disabled={disabled}
        label={label}
        onStart={() => {}}
        onDrag={onChange}
        onCommit={onChange}
      />
    </div>
  );
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   BẢNG MÀU DESIGN — 16 màu đồ hoạ có tên, 2 cột
   ══════════════════════════════════════════════════════════════════════════════════════════ */

interface DesignNamedColor {
  /** Khoá t() — TIẾNG ANH, trùng khoá Makeup ở đâu thì hưởng bản dịch ở đó. */
  name: string;
  /** Hex chữ THƯỜNG — trạng thái đang-chọn so bằng `===` trên chuỗi (bài học Makeup). */
  hex: string;
}

/** Trục đồ hoạ: trắng→đen rồi vòng màu. Hai màu đầu bảng cũng là mặc định factory (chữ mới
 *  #ffffff = White, shape mới #ffc400 = Amber) — mở Properties lần đầu là có một hàng đang sáng. */
const DESIGN_PALETTE: readonly DesignNamedColor[] = [
  /* Hai màu THƯƠNG HIỆU mở đầu bảng (vòng 4 · A.2): xanh của logo là mặc định của shape mới,
     nên nó phải có mặt trong bảng — mở Properties lần đầu là thấy đúng một hàng đang sáng, và
     mọi layer khác lấy lại được đúng màu ấy bằng một cú bấm. Hex lấy từ `design.ts`
     (BRAND_BLUE/BRAND_YELLOW), chính là hằng trong `components/Logo.tsx`. */
  { name: 'Brand Blue', hex: BRAND_BLUE },
  { name: 'Brand Yellow', hex: BRAND_YELLOW },
  { name: 'White', hex: '#ffffff' },
  { name: 'Black', hex: '#000000' },
  { name: 'Smoke Grey', hex: '#9ba1a6' },
  { name: 'Cream', hex: '#f6efe4' },
  { name: 'Bright Red', hex: '#e5484d' },
  { name: 'Coral', hex: '#ff7a59' },
  { name: 'Sun Orange', hex: '#ff8c1a' },
  { name: 'Amber', hex: '#ffc400' },
  { name: 'Leaf Green', hex: '#30a46c' },
  { name: 'Teal', hex: '#0d9488' },
  { name: 'Sky Blue', hex: '#38bdf8' },
  { name: 'Deep Blue', hex: '#3e63dd' },
  { name: 'Navy', hex: '#1e2a56' },
  { name: 'Purple', hex: '#8e4ec6' },
  { name: 'Fuchsia Pink', hex: '#e93d82' },
  { name: 'Chocolate Brown', hex: '#6b4226' },
];

export interface DesignGradientControls {
  /** Màu cuối gradient; null = màu đơn (công tắc đang tắt). */
  to: string | null;
  angle: number;
  onToggle: () => void;
  onTo: (hex: string) => void;
  onAngle: (deg: number) => void;
}

export interface DesignColorSectionProps {
  /** Nhãn khu, đã dịch: "Text color", "Fill color"… */
  label: string;
  /** Hex đang dùng. */
  value: string;
  onChange: (hex: string) => void;
  /** Present = this colour has a 2-colour gradient; the control sits RIGHT IN the colour area. */
  gradient?: DesignGradientControls;
  /**
   * Mở sẵn bảng màu ngay khi hiện ra. Mặc định ĐÓNG — mọi chỗ gọi cũ giữ nguyên nếp cũ.
   *
   * Chỗ DUY NHẤT bật nó là màu cọ của layer vẽ (lệnh 02/08: *"layer brush: phần pick color mặc
   * định mở sẵn bảng màu, khi không cần thì đóng lại"*), và có lý do: mọi khu màu khác sửa một
   * layer ĐÃ CÓ MÀU trên ảnh — nhìn ảnh là biết màu gì, mở bảng ra là thừa. Còn màu cọ là thứ
   * chọn TRƯỚC khi vẽ, nên bắt bấm mở mỗi lần là chèn một cú bấm vào giữa "muốn vẽ" và "vẽ".
   * Vẫn đóng lại được — đây là giá trị KHỞI ĐẦU, không phải khoá mở.
   */
  defaultOpen?: boolean;
}

/** Ô màu vuông có tên — viên gạch của lưới bảng màu trong Color Panel. */
function SwatchCell({
  color,
  selected,
  title,
  onPick,
}: {
  color: DesignNamedColor;
  selected: boolean;
  title: string;
  onPick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      title={title}
      onClick={onPick}
      className={cn(
        'group flex min-w-0 cursor-pointer items-center gap-1.5 rounded-chip px-1 py-0.5 text-left',
        selected ? 'bg-brand-tint' : 'hover:bg-sunken',
      )}
    >
      {/* Viền hairline: màu sáng (White, Cream) trên nền panel là hai bề mặt gần nhau —
          không có viền thì chấm không có mép. */}
      <span
        aria-hidden="true"
        className={cn(
          'relative size-4 shrink-0 rounded-tick border',
          selected ? 'border-brand' : 'border-hairline',
        )}
        style={{ background: color.hex }}
      >
        {selected ? (
          <Check
            aria-hidden="true"
            className="absolute inset-0 m-auto size-3"
            style={{ color: NEEDS_DARK_TICK.has(color.hex) ? '#000' : '#fff' }}
          />
        ) : null}
      </span>
      <span className={cn('min-w-0 flex-1 truncate', nhanTheoChu(title.split(' · ')[0]), selected ? 'text-brand-ink' : 'text-ink-soft')}>
        {title.split(' · ')[0]}
      </span>
    </button>
  );
}

/** Màu quá sáng thì dấu ✓ trắng tàng hình — bốn ô này lấy ✓ đen. */
const NEEDS_DARK_TICK = new Set(['#ffffff', '#f6efe4', BRAND_YELLOW, '#ffc400']);

/**
 * ── COLOR PANEL (thiết kế lại vòng 4 · C.14 + E.25) ─────────────────────────────────────────
 *
 * Đại ca: "không hiện bảng màu ra ngoài — đưa bảng màu + thiết lập Gradient VÀO TRONG Color
 * Panel, và thiết kế lại giao diện panel đó". Nên:
 *
 *   · Ngoài cùng chỉ còn MỘT hàng: ô màu đang dùng (ô gradient thì vẽ luôn dải chuyển sắc) +
 *     tên/hex + mũi tên. Cột Properties vì thế ngắn lại đúng bằng 16 hàng màu đã bỏ đi, và
 *     mắt không còn phải lướt qua một mảng màu để tới các thanh phía dưới.
 *   · Bấm vào mở PANEL: hai chế độ «Một màu / Chuyển sắc» bằng segmented — chuyển sắc là một
 *     CHẾ ĐỘ của màu chứ không phải một công tắc rời nằm dưới bảng như bản cũ.
 *   · Trong chế độ chuyển sắc, hai đầu màu là hai nút CHỌN-ĐỂ-SỬA; bảng màu và picker bên dưới
 *     ghi vào đầu đang chọn. Một bảng màu phục vụ cả hai đầu — không nhân đôi 18 ô màu.
 *   · Bảng 18 màu xếp 2 cột, ô vuông bo góc + tên; ✓ nằm TRONG ô màu (bản cũ để ✓ ngoài cùng
 *     hàng, mắt phải đi hết chiều ngang mới biết ô nào đang chọn).
 */
export function DesignColorSection({
  label, value, onChange, gradient, defaultOpen = false,
}: DesignColorSectionProps) {
  const t = useT();
  const [open, setOpen] = React.useState(defaultOpen);
  /** Đầu màu đang sửa khi ở chế độ chuyển sắc — 'from' là chính `value`. */
  const [end, setEnd] = React.useState<'from' | 'to'>('from');

  const hex = value.toLowerCase();
  const grad = gradient?.to ?? null;
  const active = grad != null && end === 'to' ? grad.toLowerCase() : hex;
  const setActive = (h: string) => (grad != null && end === 'to' ? gradient?.onTo(h) : onChange(h));
  const named = DESIGN_PALETTE.find((c) => c.hex === active);
  const preview = grad != null ? `linear-gradient(${gradient?.angle ?? 135}deg, ${hex}, ${grad})` : hex;

  return (
    <div className="flex flex-col gap-1.5 py-1">
      {/* ── HÀNG TÓM TẮT — thứ DUY NHẤT hiện ra ngoài khi panel đóng. ───────────────────── */}
      <button
        type="button"
        aria-expanded={open}
        aria-label={label}
        onClick={() => setOpen(!open)}
        className="flex h-control-md items-center gap-2 rounded-control bg-sunken px-2 text-left hover:bg-sunken/70"
      >
        <span
          aria-hidden="true"
          className="size-5 shrink-0 rounded-tick border border-hairline"
          style={{ background: preview }}
        />
        <span className="min-w-0 flex-1 truncate text-body-md">{label}</span>
        <span className="shrink-0 text-mono text-ink-soft">
          {grad != null ? t('gradient') : (named ? t(named.name) : active.toUpperCase())}
        </span>
        <ChevronDown className={cn('size-3.5 shrink-0 text-ink-soft transition-transform', open && 'rotate-180')} />
      </button>

      {open ? (
        <div className="flex flex-col gap-2 rounded-card border border-hairline bg-sunken/50 p-2">
          {gradient ? (
            <SegmentedControl
              size="sm"
              fullWidth
              options={[
                { value: 'solid', label: t('Solid') },
                { value: 'gradient', label: t('Gradient') },
              ]}
              value={grad != null ? 'gradient' : 'solid'}
              onChange={(v) => {
                // onToggle tự lo đặt/xoá màu cuối — panel chỉ nói "đổi chế độ".
                if ((v === 'gradient') !== (grad != null)) gradient.onToggle();
                setEnd('from');
              }}
            />
          ) : null}

          {grad != null && gradient ? (
            <>
              {/* Dải xem trước + hai đầu màu bấm để chọn-đầu-đang-sửa. */}
              <div
                aria-hidden="true"
                className="h-5 w-full rounded-control border border-hairline"
                style={{ background: preview }}
              />
              <div className="grid grid-cols-2 gap-1">
                {(
                  [
                    { k: 'from' as const, hex, name: t('Start') },
                    { k: 'to' as const, hex: grad.toLowerCase(), name: t('End') },
                  ]
                ).map((e) => (
                  <button
                    key={e.k}
                    type="button"
                    aria-pressed={end === e.k}
                    onClick={() => setEnd(e.k)}
                    className={cn(
                      'flex min-w-0 items-center gap-1.5 rounded-control border px-1.5 py-1 text-left',
                      end === e.k ? 'border-brand bg-brand-tint' : 'border-hairline hover:bg-sunken',
                    )}
                  >
                    <span
                      aria-hidden="true"
                      className="size-4 shrink-0 rounded-tick border border-hairline"
                      style={{ background: e.hex }}
                    />
                    <span className={cn('min-w-0 flex-1 truncate text-ink-soft', nhanTheoChu(e.name))}>{e.name}</span>
                    <span className="shrink-0 text-mono text-ink-mute">{e.hex.toUpperCase()}</span>
                  </button>
                ))}
              </div>
            </>
          ) : null}

          <ColorPickerPopover
            value={active}
            label={named ? t(named.name) : t('Custom color')}
            onChange={(h) => setActive(h)}
          />

          <div className="grid grid-cols-2 gap-x-2 gap-y-0.5">
            {DESIGN_PALETTE.map((c) => (
              <SwatchCell
                key={c.hex}
                color={c}
                selected={c.hex === active}
                title={`${t(c.name)} · ${c.hex.toUpperCase()}`}
                onPick={() => setActive(c.hex)}
              />
            ))}
          </div>

          {grad != null && gradient ? (
            /* Góc theo quy ước CSS linear-gradient; gốc 135° = mặc định factory. */
            <RulerRow
              label={t('Gradient angle')}
              value={Math.round(gradient.angle)}
              min={0}
              max={360}
              step={5}
              origin={135}
              format={(v) => `${v}°`}
              onChange={gradient.onAngle}
            />
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
