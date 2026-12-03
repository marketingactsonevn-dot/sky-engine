import { useStore } from '../../store/useStore';
/**
 * THE PARAMETER GROUP, AND THE ROW VOCABULARY THE FIVE PANELS ARE WRITTEN IN.
 *
 * Năm panel tham số của app này KHÔNG chứa JSX của từng slider. Chúng chứa BẢNG: mỗi hàng là
 * một trường lá trong `engine/retouch/params.py` (bảng ánh xạ nay sống trong chính các panel,
 * không còn trong một file .md riêng).
 * File này là thứ biến bảng đó thành pixel.
 *
 * ==========================================================================================
 * VÌ SAO KHAI BÁO CHỨ KHÔNG PHẢI JSX
 * ==========================================================================================
 * Nút "reset nhóm" phải CHẠY THẬT, và "thật" nghĩa là trả `skin.high_frequency` về 10,
 * `skin.sculpt_features` về 80, `blemish.acne_weight` về 100 — chứ không phải về 0. Bốn giá
 * trị đó là mặc định của dataclass bên Python. Nếu mỗi slider tự vẽ mình bằng JSX thì mặc
 * định sống rải rác trong markup và `resetGroup()` không có cách nào biết chúng. Khi nhóm là
 * một MẢNG `RowDef`, reset chỉ là một vòng lặp trên chính mảng đó — không thể lệch.
 *
 * Hệ quả thứ hai: `path` của mọi hàng đều đọc được bằng một lần duyệt mảng, nên bảng ánh xạ
 * 108 trường kiểm được bằng script chứ không bằng mắt.
 *
 * ==========================================================================================
 * BA HÀNH ĐỘNG BÊN PHẢI TIÊU ĐỀ — mẫu Evoto, và mỗi cái nói một chuyện khác nhau
 * ==========================================================================================
 *   Eye / EyeOff   ẩn cả nhóm khỏi bản render, GIỮ NGUYÊN giá trị. Đây là "so sánh có / không",
 *                  không phải "xoá". Người dùng bật lại là mọi con số còn nguyên.
 *   RotateCcw      reset — mọi trường trong nhóm về mặc định của nó, một bước undo.
 *   Brush          tô cục bộ — chỉ nhóm trong `MASKABLE_GROUPS`.
 *
 *   04/09 (chuẩn hoá UX/UI §11): ba nút này sống trong `SectionHeader` dùng chung, và nút nào
 *   KHÔNG BAO GIỜ áp dụng cho nhóm (Mắt ngoài `BYPASSABLE_GROUPS`, Cọ ngoài `MASKABLE_GROUPS`,
 *   Đặt lại khi nhóm không có hàng tham số) thì ẨN chứ không mờ: một nút mờ vĩnh viễn không
 *   phải «chưa tới», nó là một lời hứa app không giữ. `ctx.disabled` (section chưa nối engine)
 *   vẫn làm mờ — đó là trạng thái tạm, không phải vĩnh viễn.
 *
 * ==========================================================================================
 * ĐỘ TRỄ Ở ĐÂU
 * ==========================================================================================
 * `onChange` của `<Slider>` chạy 60 lần/giây; `POST /preview` mất 22–388 ms. Nên mỗi hàng giữ
 * giá trị đang kéo ở state cục bộ (`local`) và chỉ báo ra ngoài với `phase: 'drag'` (người gọi
 * debounce) hoặc `phase: 'commit'` (nhả tay, gõ số, double-click). Con số trên nhãn và vệt tô
 * trên thanh cập nhật ở 0 ms bất kể preview đến lúc nào — đó là phản hồi người dùng thật sự
 * dùng để canh.
 */
import React from 'react';
import { Brush, ChevronDown, ChevronRight, Eye, EyeOff, FileUp, Loader2, RotateCcw } from 'lucide-react';
import { Button, Chip, Divider, IconButton, InfoDot, SegmentedControl, Slider, Switch } from '../ui';
import type { SliderKind } from '../ui';
import { cn } from '../ui/cn';
import { nhanTheoChu } from '../ui/capsTracking';
import { canPickOnePath, pickOnePath } from '../../lib/pick';
import { BYPASSABLE_GROUPS, MASKABLE_GROUPS, type LocalMaskStroke } from '../../lib/types';
import { MASK_RADIUS_MAX, MASK_RADIUS_MIN, useToolStore } from '../../store/useToolStore';
import { RulerStrip } from '../RulerStrip';
import { PairSlider } from './PairSlider';
import { cauGiaiLech, O_LECH } from './oLech';
import type { CheDoDan } from '../../lib/danCong';
import { useT, type TFunction } from '../../lib/i18n';
import { clamp } from '../../lib/clamp';
import { datCoMuot, LAM_MUOT_MAX, useCoMuot } from '../../lib/coMuot';

/* ══════════════════════════════════════════════════════════════════════════════════════════
   HỢP ĐỒNG VỚI PHẦN CÒN LẠI CỦA APP
   ══════════════════════════════════════════════════════════════════════════════════════════
   Panel KHÔNG import store. Nó nhận đúng một cặp `get` / `set` — vì thế cùng bộ panel này
   chạy được với zustand hay với một bản mock trong test, mà không đổi một dòng nào. `path` là chuỗi khớp 1-1 với `ParamPath` ở §2.3. */

export type ParamValue = number | boolean | string;
export type ParamPhase = 'drag' | 'commit';
export type GetParam = (path: string) => ParamValue | undefined;
/**
 * `cach` (HM-RT-15 pha 2b): `'gan'` khi giá trị là thứ người dùng NÓI THẲNG — gõ số, nhấp đúp về mặc
 * định. Chỉ có nghĩa lúc chỉnh cùng lúc nhiều ảnh (mọi ảnh nhận đúng số ấy); vắng = cú kéo (các ảnh
 * kia cộng phần chênh). Người gọi bọc `set` (per-face, Thickness) phải chuyển tiếp nó.
 */
export type SetParam = (path: string, value: ParamValue, phase: ParamPhase, cach?: CheDoDan) => void;

/**
 * NHÓM CHỈNH CÙNG LÚC (HM-RT-15 pha 2b) — vỏ app bơm vào khi chế độ bật và nhóm có ≥ 2 ảnh; vắng =
 * một ảnh như cũ. Panel không biết store: thanh chỉ hỏi «trường này có lệch trong nhóm không».
 */
export interface NhomChinh {
  /** Số ảnh của nhóm (ảnh đang mở + ảnh đang chọn) — cho câu giải thích trên ô «—». */
  soAnh: number;
  /** Giá trị ở `path` không cùng một số trên mọi ảnh của nhóm ⇒ ô số hiện «—». */
  lech: (path: string) => boolean;
}

export interface PanelContext {
  get: GetParam;
  /** Cửa DUY NHẤT ghi vào params. `phase` quyết định có vào undo stack hay không. */
  set: SetParam;
  /** Xem `NhomChinh`. Wrapper đổi đích ghi sang chỗ KHÔNG lan (per-face) phải bỏ nó đi. */
  nhom?: NhomChinh;
  /** `groupId` → nhóm đang bị ẩn khỏi bản render. */
  bypassed?: Record<string, boolean>;
  onToggleBypass?: (groupId: string) => void;
  /** Có truyền thì nhóm là controlled; không thì mỗi nhóm tự nhớ trạng thái gập của mình. */
  openGroups?: Record<string, boolean>;
  onToggleOpen?: (groupId: string, open: boolean) => void;
  /** Chỉ để BÁO. Việc reset thật đã chạy xong qua `set` trước khi callback này được gọi. */
  onResetGroup?: (groupId: string) => void;
  /** Bấm nút Cọ của một nhóm — cầm/nhả cọ tô hiệu ứng cục bộ cho nhóm đó. */
  onBrush?: (groupId: string) => void;
  /** Nhóm ĐANG cầm cọ (`useToolStore.maskGroup`) — nút Cọ của nhóm đó sáng lên. */
  brushGroup?: string | null;
  /** `analysis.roll_deg`. Trên 8° thì nút khoá L/R mặc định TẮT — xem `PairSlider`. */
  rollDeg?: number;
  /** Cả section chưa nối engine (color · background · crop): mọi control `disabled`. */
  disabled?: boolean;
  /**
   * Dòng trạng thái ĐỘNG dưới một hàng (TAY-A18: engine vừa kẹp thanh này) — khác `hint` tĩnh của bảng.
   * Người gọi đã dịch; `null` = không có gì để nói. Hiện ở hàng cấp một, như `hint`.
   */
  ghiChu?: (row: RowDef) => string | null;
}

export interface PanelProps extends PanelContext {
  className?: string;
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   TỪ VỰNG HÀNG
   ══════════════════════════════════════════════════════════════════════════════════════════ */

interface RowBase {
  label: string;
  path: string;
  /** Trường có trong `params.py` nhưng `pipeline.apply()` KHÔNG đọc. Gắn chấm + tooltip. */
  stub?: boolean;
  /** Tooltip rê chuột — chỉ cho câu NGẮN (≤ 80 ký tự). Câu dài hơn đặt vào `info`. */
  title?: string;
  /**
   * Bài giảng cất sau chấm «?» ngay sau nhãn (04/09). Đây là chỗ của mọi câu «cái này làm gì /
   * dải bao nhiêu / vì sao» dài hơn một tooltip đọc nổi — hỏi một lần rồi thôi.
   */
  info?: string;
  /**
   * Một dòng giải thích LUÔN NHÌN THẤY dưới hàng — khác `title` ở chỗ `title` phải rê chuột mới
   * đọc được. Dùng ĐÚNG hai chỗ nó thật sự cần: khi hai hàng trong cùng một nhóm có tên gần
   * giống nhau ("Độ lan" của ombre so với "Độ lan viền" của mép son — rê chuột mới biết là đã
   * kéo nhầm thanh rồi), và khi hành vi của hàng nằm ở UI chứ không ở engine (nút khoá L/R).
   * Mặc định không có: một dòng chữ dưới mỗi thanh là một panel không đọc nổi.
   *
   * Chỉ có tác dụng ở hàng CẤP MỘT — hàng `nest` render thẳng qua `SliderRow`, không đi qua `Row`.
   */
  hint?: string;
  /** Tắt hàng theo giá trị của hàng khác — ví dụ trọng số mụn khi master đang ở 0. */
  disabledWhen?: (get: GetParam) => boolean;
}

export interface SliderRowDef extends RowBase {
  kind: 'slider';
  /** `unipolar` = lượng, núm trái. `bipolar` = hướng, núm giữa. Không suy ra, phải khai. */
  polarity: SliderKind;
  default: number;
  min?: number;
  max?: number;
  step?: number;
  format?: (value: number) => string;
  /**
   * Vẽ thanh RĂNG CƯA (`RulerStrip`) thay cho track+núm.
   *
   * Opt-in chứ không phải mặc định: Đại ca đã một lần bác bản thay thước cho cả app ("quay lại UI
   * cũ tất cả, tôi chỉ muốn white balance và color grading dùng thanh răng cưa thôi"), rồi 31/07
   * yêu cầu đích danh CẢ tab Makeup dùng thước. Nên nó là một CỜ của hàng — panel nào muốn thì
   * khai, không panel nào bị đổi sau lưng.
   *
   * Cùng một `RulerStrip` mà White Balance đang dùng, không phải bản sao: hai bản thước là hai
   * cảm giác kéo khác nhau trên cùng một app.
   */
  ruler?: boolean;
  /** Hàng con — trọng số của hàng cha, thụt vào sau một hairline dọc. */
  nest?: SliderRowDef[];
}

export interface PairRowDef {
  kind: 'pair';
  label: string;
  left: string;
  right: string;
  polarity: SliderKind;
  default: number;
  min?: number;
  max?: number;
  stub?: boolean;
  title?: string;
  /** Thanh răng cưa cho CẢ HAI bên — xem `SliderRowDef.ruler`. */
  ruler?: boolean;
  /** Xem `RowBase.hint`. `PairRowDef` không kế thừa `RowBase` nên phải khai lại ở đây. */
  hint?: string;
  /** Xem `RowBase.info`. */
  info?: string;
  disabledWhen?: (get: GetParam) => boolean;
}

export interface SwitchRowDef extends RowBase {
  kind: 'switch';
  default: boolean;
}

export interface ChoiceRowDef extends RowBase {
  kind: 'choice';
  default: string;
  options: ReadonlyArray<{ value: string; label: React.ReactNode; title?: string }>;
}

export interface FileRowDef extends RowBase {
  kind: 'file';
  default: string;
  buttonLabel: string;
  /** Tên bộ lọc + đuôi cho hộp thoại hệ thống. Thiếu thì nhận mọi file. */
  accept?: { name: string; extensions: string[] };
}

/**
 * Hàng TỰ VẼ (04/09) — cho thứ không phải slider/switch/choice/file: ô prompt, khu chọn màu, nút
 * hành động, Callout. Nó KHÔNG có `path`: `defaultsOf` bỏ qua nó, nút Đặt lại không biết nó, và
 * đó là chủ ý — hàng tự vẽ tự lo mặc định của mình. `render` nhận đúng `ctx` của nhóm (đã bọc
 * per-face ở Makeup) nên mọi lần ghi vẫn đi qua cửa `set`.
 */
export interface CustomRowDef {
  kind: 'custom';
  /** Khoá React + định danh trong nhóm — KHÔNG phải path tham số. */
  id: string;
  render: (ctx: PanelContext, disabled: boolean) => React.ReactNode;
  disabledWhen?: (get: GetParam) => boolean;
}

export type RowDef = SliderRowDef | PairRowDef | SwitchRowDef | ChoiceRowDef | FileRowDef | CustomRowDef;

export interface GroupDef {
  id: string;
  title: string;
  defaultOpen?: boolean;
  rows: readonly RowDef[];
  /** Bài giảng của CẢ nhóm — chấm «?» ngay sau tiêu đề. Tiếng Anh gốc, `Section` tự dịch. */
  info?: string;
  /** Chip/nhãn cạnh tiêu đề («Chạy tại máy»). Người gọi đã dịch. */
  badge?: React.ReactNode;
  /** Mép phải của header, trước ba nút — một con số đếm, một trạng thái. Người gọi đã dịch. */
  actions?: React.ReactNode;
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   NGÔN NGỮ — DỊCH BẢNG MỘT LẦN, KHÔNG ĐỘNG VÀO BẢY PANEL
   ══════════════════════════════════════════════════════════════════════════════════════════
   Bảy panel khai bảng `RowDef` bằng TIẾNG ANH (chuẩn của app). Thay vì rắc `t()` vào
   gần một nghìn dòng bảng — chỗ nào cũng có thể quên một dòng — ta dịch NGUYÊN CÁI BẢNG đúng
   một lần ở cửa vào `<Group>`. Mọi renderer bên dưới (`SliderRow`, `SwitchRow`, `PairSlider`…)
   nhận chuỗi đã dịch sẵn và không cần biết i18n tồn tại.

   Chỉ đụng vào ĐÚNG các trường CHỮ; `path`, `default`, `format`, `disabledWhen` giữ nguyên
   tham chiếu — một cái `format` bị sao chép hỏng là con số trên thanh sai ngay. */

function translateRow(row: RowDef, t: TFunction): RowDef {
  /* Hàng tự vẽ không có chữ của bảng — nó tự `t()` bên trong `render`. */
  if (row.kind === 'custom') return row;
  if (row.kind === 'pair') {
    return {
      ...row,
      label: t(row.label),
      title: row.title ? t(row.title) : undefined,
      hint: row.hint ? t(row.hint) : undefined,
      info: row.info ? t(row.info) : undefined,
    };
  }
  const base = {
    ...row,
    label: t(row.label),
    title: row.title ? t(row.title) : undefined,
    hint: row.hint ? t(row.hint) : undefined,
    info: row.info ? t(row.info) : undefined,
  };
  if (base.kind === 'slider') {
    return { ...base, nest: base.nest?.map((child) => translateRow(child, t) as SliderRowDef) };
  }
  if (base.kind === 'choice') {
    /* `label` của lựa chọn là `ReactNode` — có hàng dùng icon. Chỉ dịch khi nó là CHUỖI. */
    return {
      ...base,
      options: base.options.map((option) => ({
        ...option,
        label: typeof option.label === 'string' ? t(option.label) : option.label,
        title: option.title ? t(option.title) : undefined,
      })),
    };
  }
  if (base.kind === 'file') {
    return { ...base, buttonLabel: t(base.buttonLabel) };
  }
  return base;
}

/** Dịch cả nhóm. Panel nào tự vẽ khung nhóm (ColorPanel) cũng gọi hàm này để không lệch. */
export function translateGroupDef(def: GroupDef, t: TFunction): GroupDef {
  return {
    ...def,
    title: t(def.title),
    info: def.info ? t(def.info) : undefined,
    rows: def.rows.map((row) => translateRow(row, t)),
  };
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   ĐỌC / GHI
   ══════════════════════════════════════════════════════════════════════════════════════════ */

export function numberAt(get: GetParam, path: string, fallback: number): number {
  const raw = get(path);
  return typeof raw === 'number' && Number.isFinite(raw) ? raw : fallback;
}

function boolAt(get: GetParam, path: string, fallback: boolean): boolean {
  const raw = get(path);
  return typeof raw === 'boolean' ? raw : fallback;
}

function stringAt(get: GetParam, path: string, fallback: string): string {
  const raw = get(path);
  return typeof raw === 'string' ? raw : fallback;
}

/** Mọi path mà một nhóm chạm tới, kèm mặc định của nó. Reset và test đều đi qua đây. */
export function defaultsOf(rows: readonly RowDef[]): Array<[string, ParamValue]> {
  const out: Array<[string, ParamValue]> = [];
  for (const row of rows) {
    if (row.kind === 'custom') continue; // không path, không mặc định — hàng tự lo
    if (row.kind === 'pair') {
      out.push([row.left, row.default], [row.right, row.default]);
    } else {
      out.push([row.path, row.default]);
      if (row.kind === 'slider' && row.nest) out.push(...defaultsOf(row.nest));
    }
  }
  return out;
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   HÀNG SLIDER
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/** Giá trị đang kéo. Nó rời state ngoài để một cú kéo không kéo theo 60 lượt render panel. */
function useDragValue(stored: number) {
  const [local, setLocal] = React.useState<number | null>(null);
  const dragging = React.useRef(false);

  /* Giá trị từ ngoài đổi mà tay không đặt trên thanh (reset nhóm, undo, đổi ảnh, nạp preset)
     → bỏ giá trị cục bộ, nếu không thanh sẽ đứng yên ở số cũ và nói dối. */
  React.useEffect(() => {
    if (!dragging.current) setLocal(null);
  }, [stored]);

  return { value: local ?? stored, setLocal, dragging };
}

function signed(value: number, polarity: SliderKind): string {
  return polarity === 'bipolar' && value > 0 ? `+${value}` : String(value);
}

interface RowProps<T> {
  def: T;
  ctx: PanelContext;
  disabled: boolean;
}

function SliderRow({ def, ctx, disabled }: RowProps<SliderRowDef>) {
  /* `def` đã được `<Group>` dịch sẵn; `t` ở đây chỉ dùng cho chữ của RIÊNG hàng này. */
  const t = useT();
  const min = def.min ?? (def.polarity === 'bipolar' ? -100 : 0);
  const max = def.max ?? 100;
  const stored = Math.min(max, Math.max(min, numberAt(ctx.get, def.path, def.default)));
  const { value, setLocal, dragging } = useDragValue(stored);
  /* `draft !== null` nghĩa là con số đang được gõ. Đây là cách DUY NHẤT đặt được một giá trị
     chính xác — kéo chuột trên 100 bậc trong 300px không bao giờ ra đúng 55. */
  const [draft, setDraft] = React.useState<string | null>(null);
  /* HM-RT-15 pha 2b: chỉnh cùng lúc mà nhóm lệch nhau ở thanh này ⇒ ô số «—» (xem `oLech.ts`). */
  const lech = ctx.nhom?.lech(def.path) ?? false;

  const readout = lech ? O_LECH : def.format ? def.format(value) : signed(value, def.polarity);

  /* GÕ SỐ là giá trị nói thẳng ⇒ `'gan'`: chỉnh cùng lúc thì mọi ảnh nhận đúng số này. */
  const commitDraft = () => {
    if (draft === null) return;
    const parsed = Number.parseFloat(draft.replace(',', '.'));
    setDraft(null);
    if (!Number.isFinite(parsed)) return;
    const clamped = Math.min(max, Math.max(min, parsed));
    setLocal(null);
    ctx.set(def.path, clamped, 'commit', 'gan');
  };
  /* Ô «—» mở ra RỖNG: điền sẵn số của ảnh đang mở là mời gõ đè lên một con số không phải của nhóm. */
  const moGo = () => setDraft(lech ? '' : String(value));

  const nestDisabled = disabled || value === 0;

  return (
    /* `data-param`: địa chỉ ỔN ĐỊNH của thanh cho thước đo native (`?kichban=rthieusuat`) — không đổi hành vi. */
    <div className="w-full" data-param={def.path}>
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <span className={cn('flex min-w-0 items-center gap-1.5 text-body text-ink', disabled && 'opacity-50')}>
          {def.stub ? <StubDot /> : null}
          <span className="truncate" title={def.title}>
            {def.label}
          </span>
          <RowInfo label={def.label} info={def.info} />
        </span>

        {draft === null ? (
          <span
            role="button"
            tabIndex={disabled ? -1 : 0}
            aria-label={t('Edit {label}', { label: def.label })}
            title={lech && ctx.nhom ? cauGiaiLech(t, ctx.nhom.soAnh) : t('Click to type an exact value')}
            data-lech={lech ? '' : undefined}
            onClick={() => !disabled && moGo()}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                if (!disabled) moGo();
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
            placeholder={lech ? O_LECH : undefined}
            aria-label={t('{label} value', { label: def.label })}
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

      {/* HAI BỘ ÁO, MỘT CÔNG TẮC — cùng luật với `ValueSlider` của ColorPanel. Cờ `ruler` của
          hàng quyết định, mặc định vẫn là track+núm quen thuộc của cả app. Ba pha (drag →
          `drag`, nhả → `commit`, double-click → mặc định) GIỐNG HỆT nhau ở cả hai nhánh: một
          thanh đổi áo mà đổi luôn hành vi là một thanh khác, không phải cùng một thanh. */}
      {def.ruler ? (
        <RulerStrip
          value={value}
          lo={min}
          hi={max}
          step={def.step ?? 1}
          /* Gốc của thước = MẶC ĐỊNH của trường, không phải 0: chấm gốc và cú hít-về-gốc phải
             chỉ đúng chỗ mà double-click và nút reset nhóm sẽ đưa thanh về. */
          origin={def.default}
          disabled={disabled}
          label={def.label}
          title={def.title}
          onStart={() => {
            dragging.current = true;
          }}
          onDrag={(next) => {
            setLocal(next);
            ctx.set(def.path, next, 'drag');
          }}
          onCommit={(next) => {
            dragging.current = false;
            setLocal(null);
            ctx.set(def.path, next, 'commit');
          }}
          /* Nhấp đúp/Home = về mặc định, nói thẳng ⇒ `'gan'`. Ô «—» mà ảnh đang mở đã ở mặc định thì
             vẫn phải ghi (các ảnh kia chưa ở đó) — ngoài ca ấy giữ đúng luật cũ «đã ở gốc thì thôi». */
          onReset={() => {
            dragging.current = false;
            setLocal(null);
            if (value !== def.default || lech) ctx.set(def.path, def.default, 'commit', 'gan');
          }}
        />
      ) : (
        <Slider
          kind={def.polarity}
          value={value}
          min={def.min}
          max={def.max}
          step={def.step}
          hideValue
          disabled={disabled}
          aria-label={def.label}
          title={def.title}
          onPointerDown={() => {
            dragging.current = true;
          }}
          onChange={(next) => {
            setLocal(next);
            ctx.set(def.path, next, 'drag');
          }}
          onCommit={(next) => {
            dragging.current = false;
            setLocal(null);
            ctx.set(def.path, next, 'commit');
          }}
          /* Double-click vào thanh → mặc định của trường. Với 25 slider trên một panel, đây là
             đường về nhanh hơn mọi nút reset. */
          onDoubleClick={() => {
            dragging.current = false;
            setLocal(null);
            ctx.set(def.path, def.default, 'commit', 'gan');
          }}
        />
      )}

      {def.nest ? (
        <NestGroup>
          {/* `disabledWhen` của hàng CON cũng được đọc (HM-RT-06): trước đó chỉ `Row` cấp một hỏi nó, khai ở
              hàng con là khai mà không ai đọc. */}
          {def.nest.map((child) => (
            <SliderRow
              key={child.path}
              def={child}
              ctx={ctx}
              disabled={nestDisabled || (child.disabledWhen?.(ctx.get) ?? false)}
            />
          ))}
        </NestGroup>
      ) : null}
    </div>
  );
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   CÁC HÀNG CÒN LẠI
   ══════════════════════════════════════════════════════════════════════════════════════════ */

function PairRow({ def, ctx, disabled }: RowProps<PairRowDef>) {
  const t = useT();
  const min = def.min ?? (def.polarity === 'bipolar' ? -100 : 0);
  const max = def.max ?? 100;
  const storedLeft = clamp(numberAt(ctx.get, def.left, def.default), min, max);
  const storedRight = clamp(numberAt(ctx.get, def.right, def.default), min, max);
  const left = useDragValue(storedLeft);
  const right = useDragValue(storedRight);

  /* Mặc định BẬT, trừ ảnh nghiêng quá 8° — lúc đó hai nửa mặt không còn cùng tỉ lệ chiếu và
     kéo bằng nhau là chỉnh sai một bên. Người dùng vẫn bật lại được. */
  const tilted = Math.abs(ctx.rollDeg ?? 0) > 8;
  const [linked, setLinked] = React.useState(!tilted);

  /* Chốt đi THEO ẢNH, không theo mount (17/08): PairRow không remount khi đổi ảnh, nên ảnh
     nghiêng >8° mở SAU một ảnh thẳng vẫn bị khoá kéo-chung — chỉnh sai một bên mặt. Trong
     MỘT ảnh (tilted không đổi) thì bật tay vẫn giữ nguyên. */
  React.useEffect(() => {
    setLinked(!tilted);
  }, [tilted]);

  /* HM-RT-15 pha 2b — mỗi bên một ô «—» riêng (hai bên mặt lệch nhau độc lập). */
  const lech = ctx.nhom ? { left: ctx.nhom.lech(def.left), right: ctx.nhom.lech(def.right) } : undefined;

  const write = (next: { left: number; right: number }, phase: ParamPhase) => {
    const safe = { left: clamp(next.left, min, max), right: clamp(next.right, min, max) };
    left.setLocal(safe.left);
    right.setLocal(safe.right);
    ctx.set(def.left, safe.left, phase);
    ctx.set(def.right, safe.right, phase);
  };

  return (
    <PairSlider
      label={def.label}
      kind={def.polarity}
      min={min}
      max={max}
      defaultValue={def.default}
      disabled={disabled}
      ruler={def.ruler}
      info={def.info}
      leading={def.stub ? <StubDot /> : null}
      value={{ left: left.value, right: right.value }}
      linked={linked}
      onLinkedChange={setLinked}
      linkTitle={
        tilted
          ? t('Head tilted {deg}° — the two halves are best adjusted separately', {
              deg: Math.round(Math.abs(ctx.rollDeg ?? 0)),
            })
          : undefined
      }
      lech={lech}
      lechTitle={ctx.nhom ? cauGiaiLech(t, ctx.nhom.soAnh) : undefined}
      onChange={(next) => write(next, 'drag')}
      onCommit={(next, cach) => {
        const safe = { left: clamp(next.left, min, max), right: clamp(next.right, min, max) };
        left.dragging.current = false;
        right.dragging.current = false;
        left.setLocal(null);
        right.setLocal(null);
        ctx.set(def.left, safe.left, 'commit', cach);
        ctx.set(def.right, safe.right, 'commit', cach);
      }}
    />
  );
}

function SwitchRow({ def, ctx, disabled }: RowProps<SwitchRowDef>) {
  const on = boolAt(ctx.get, def.path, def.default);
  const toggle = () => !disabled && ctx.set(def.path, !on, 'commit');

  return (
    <Switch
      on={on}
      role="switch"
      aria-checked={on}
      aria-disabled={disabled || undefined}
      tabIndex={disabled ? -1 : 0}
      title={def.title}
      onClick={toggle}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          toggle();
        }
      }}
      className={cn(
        'w-full cursor-pointer justify-between',
        disabled && 'pointer-events-none opacity-50',
      )}
      /* `name` là một NODE, không phải chuỗi — `<Switch>` không soi được nó nên nó giữ token
         viết-hoa mặc định. Nhãn thật nằm ở span trong cùng, nên token theo-chuỗi dán ở ĐÓ
         (đo 29/08: «Xoá nốt ruồi», «Khớp hạt», «Định vị chủ thể», «Canh ngang hai mắt» đều là
         chữ thường bị giãn 0.04em). Xem `nhanTheoChu` trong ui/capsTracking.ts. */
      name={
        <span className="flex min-w-0 items-center gap-1.5">
          {def.stub ? <StubDot /> : null}
          <span className={cn('truncate', nhanTheoChu(def.label))}>{def.label}</span>
          <RowInfo label={def.label} info={def.info} />
        </span>
      }
    />
  );
}

function ChoiceRow({ def, ctx, disabled }: RowProps<ChoiceRowDef>) {
  const value = stringAt(ctx.get, def.path, def.default);
  return (
    <div className="w-full">
      {/* Nhãn phụ CÂU THƯỜNG (04/09, §1): token theo chính chuỗi — `label-xs-lc` cho «Kiểu vùng»,
          bản viết-hoa chỉ khi chuỗi là chữ hoa thật («HSL»). */}
      <div className={cn('mb-1.5 flex items-center gap-1.5 text-ink-soft', nhanTheoChu(def.label, 'label-xs'))}>
        {def.stub ? <StubDot /> : null}
        <span className="truncate" title={def.title}>
          {def.label}
        </span>
        <RowInfo label={def.label} info={def.info} />
      </div>
      <SegmentedControl
        fullWidth
        size={def.options.length >= 5 ? 'sm' : 'md'}
        className={def.options.length >= 5 ? 'text-caption [&>button]:min-w-0 [&>button]:flex-auto [&>button]:px-1.5' : undefined}
        options={def.options.map((option) => ({
          value: option.value,
          label: option.label,
          title: option.title,
          disabled,
        }))}
        value={value}
        onChange={(next) => ctx.set(def.path, next, 'commit')}
      />
    </div>
  );
}

/**
 * Một hàng chọn file — nhãn, tên file đang chọn, nút mở hộp thoại, nút gỡ.
 *
 * Nút này `disabled` cứng cho tới 2026-07-29, vì `pipeline.apply()` khi đó chưa đọc
 * `color.lut_path`: mở một hộp thoại để rồi không đổi gì trên ảnh là một lời nói dối tốn hai cú
 * click. Giờ engine đã đọc cả `color.lut_path` lẫn `background.image_path`, nên nó chạy thật.
 *
 * ==========================================================================================
 * VÌ SAO ĐIỀU KIỆN TẮT NÚT KHÔNG CÒN LÀ `isDesktop()`
 * ==========================================================================================
 * Nó từng là `!desktop`, và đó chính là lỗi người dùng báo: "bên tab image có nút tải ảnh thay
 * nền nhưng ko tải đc". App chạy bằng vite ở localhost:5174 nên `isDesktop()` là `false`, và
 * nút Choose… của Background Image chết cứng — dù ẢNH thì trình duyệt gửi được qua `/import`,
 * đúng cái đường mà nút "Add photos" ngay trên đầu app vẫn dùng hằng ngày.
 *
 * Ranh giới thật nằm ở ĐUÔI FILE chứ không ở môi trường: `/import` nhận ảnh và từ chối `.cube`.
 * Nên câu hỏi duy nhất ở đây là `canPickOnePath(extensions)` — hỏi đúng thứ quyết định.
 *
 * BA LÝ DO TẮT NÚT, và tooltip phải nói ra đúng lý do đang xảy ra, vì một nút mờ không có lời
 * giải thích thì không phân biệt được với một nút hỏng:
 *   ctx.disabled   cả section chưa nối engine — cả hàng đã mờ sẵn, giữ `def.title`.
 *   !def.accept    hàng không khai đuôi nào. Lỗi lập trình, nói đúng như vậy.
 *   !canPick…      đuôi này không có đường nào ở môi trường này (LUT trong trình duyệt).
 *
 * ==========================================================================================
 * HAI PHA BẬN, VÀ CHỈ MỘT PHA ĐƯỢC QUAY
 * ==========================================================================================
 * `'dialog'` = hộp thoại hệ thống đang mở, có thể lâu tuỳ người dùng, nhưng KHÔNG có việc gì
 * đang chạy — quay một spinner ở đó là nói dối, và nó nằm sau một hộp thoại chiếm hết màn hình
 * nên cũng chẳng ai thấy. `'upload'` = nội dung đang đi qua dây: một ảnh nền 15 MB mất vài
 * giây, và ĐÓ mới là lúc màn hình đứng im nếu không có gì hiện ra. Cả hai pha đều khoá nút, vì
 * bấm lần hai lúc đang tải sẽ mở hộp thoại thứ hai đè lên lượt đang chạy.
 */
function FileRow({ def, ctx, disabled }: RowProps<FileRowDef>) {
  const t = useT();
  const value = stringAt(ctx.get, def.path, def.default);
  const name = value ? value.split(/[\\/]/).pop() : t('None');
  const [phase, setPhase] = React.useState<'dialog' | 'upload' | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const blocked = !def.accept
    ? t('This row does not declare which file types it accepts')
    : canPickOnePath(def.accept.extensions)
      ? null
      : t("Desktop build only — the engine's import route takes images, not .{ext} files", {
          ext: def.accept.extensions[0],
        });

  const choose = async () => {
    const accept = def.accept;
    if (!accept || blocked || phase) return;
    setError(null);
    setPhase('dialog');
    try {
      /* KHÔNG `await` gì trước lời gọi này: bản trình duyệt mở hộp thoại bằng `input.click()`,
         và cử chỉ click của người dùng đã hết hiệu lực sau một await — hộp thoại bị chặn im
         lặng, tức là đúng cái triệu chứng "bấm không lên gì" ta vừa sửa xong. */
      const picked = await pickOnePath(accept.name, accept.extensions, () => setPhase('upload'));
      // `null` = người dùng đóng hộp thoại tay trắng. Im lặng: đổi ý không phải lỗi.
      if (picked) ctx.set(def.path, picked, 'commit');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setPhase(null);
    }
  };

  return (
    <div className={cn('w-full', disabled && 'opacity-50')}>
      <div className="flex items-center justify-between gap-2">
        <span className="flex min-w-0 items-center gap-1.5 text-body text-ink">
          {def.stub ? <StubDot /> : null}
          <span className="truncate" title={def.title}>
            {def.label}
          </span>
          <RowInfo label={def.label} info={def.info} />
          <span className="truncate text-caption text-ink-soft">{name}</span>
        </span>
        <span className="flex shrink-0 items-center gap-1">
          {value ? (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => ctx.set(def.path, '', 'commit')}
              disabled={disabled || phase !== null}
            >
              Clear
            </Button>
          ) : null}
          <Button
            variant="secondary"
            size="sm"
            icon={phase === 'upload' ? <Loader2 className="animate-spin" /> : <FileUp />}
            onClick={choose}
            aria-busy={phase !== null || undefined}
            disabled={disabled || phase !== null || blocked !== null}
            title={blocked ?? def.title}
          >
            {phase === 'upload' ? t('Loading…') : def.buttonLabel}
          </Button>
        </span>
      </div>

      {/* `role="status"` chứ không phải một dòng chữ câm: người dùng bàn phím bấm Enter trên nút
          rồi không nhìn xuống đây, và lỗi im lặng đọc ra y hệt nút không hoạt động. */}
      {error ? (
        <p role="status" className="mt-1.5 text-caption text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   MẢNH DÙNG CHUNG
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/** Chấm «?» sau nhãn hàng — `null` khi hàng không có `info`, để bốn renderer gọi mà không rẽ nhánh. */
function RowInfo({ label, info }: { label: string; info?: string }) {
  if (!info) return null;
  return (
    <InfoDot label={label} align="start" className="-my-1">
      {info}
    </InfoDot>
  );
}

/** Chấm 6px `ink-mute`: trường này lưu được vào preset nhưng engine 0.1 chưa đọc nó. */
export function StubDot() {
  const t = useT();
  return (
    <span
      className="size-1.5 shrink-0 rounded-full bg-ink-mute"
      title={t('Saved into the preset — the 0.1 engine does not read this field yet')}
      aria-label={t('not wired to the engine yet')}
    />
  );
}

/** Hàng con thụt vào sau một hairline dọc — quan hệ "trọng số của hàng trên". */
export function NestGroup({ children }: { children: React.ReactNode }) {
  return <div className="mt-3 flex flex-col gap-3 border-l border-hairline pl-3">{children}</div>;
}

/**
 * Dải chip chọn một trong nhiều — nhóm chủ thể ở panel Portrait, tab ở panel Reshape.
 *
 * Chip là primitive hiển thị, nên tính tương tác nằm ở ARIA: `role="tab"`, `aria-selected`,
 * và một tabIndex lăn để cả dải chỉ chiếm MỘT chặng Tab thay vì sáu.
 */
export interface ChipTabsProps<T extends string> {
  /**
   * `icon` biến chip thành nút chỉ-có-hình. `label` KHÔNG biến mất khi đó — nó thành nhãn cho
   * trình đọc màn hình và thành tooltip, vì một hình không tự nói ra tên của nó.
   */
  options: ReadonlyArray<{ value: T; label: string; title?: string; icon?: React.ReactNode }>;
  value: T;
  onChange: (value: T) => void;
  label: string;
  disabled?: boolean;
  /**
   * `solidIcon` is opt-in for the supplied face pictograms. The default keeps every existing
   * Color / Background / Crop and text chip visually unchanged.
   *
   * `iconLabel` draws the icon AND the word, side by side — the Makeup areas (feedback B.2:
   * "icon chuẩn cho từng bộ phận"). It is a third mode rather than a tweak of `solidIcon`
   * because the two answer different questions: `solidIcon` is for a strip the operator already
   * knows by shape (Reshape face parts), `iconLabel` is for one where half the parts have no
   * unmistakable pictogram in any icon set — Cheeks and Sculpt need the word, and a strip where
   * only some chips carry text reads as a strip where some chips are broken.
   */
  appearance?: 'default' | 'solidIcon' | 'iconLabel';
}

export function ChipTabs<T extends string>({
  options, value, onChange, label, disabled, appearance = 'default',
}: ChipTabsProps<T>) {
  /* Dải chip nhận nhãn tiếng Anh thẳng từ panel gọi nó — dịch ngay tại đây thì cả bảy panel
     được phủ mà không panel nào phải biết i18n. */
  const t = useT();
  return (
    <div
      role="tablist"
      aria-label={t(label)}
      className={cn('flex flex-wrap', appearance === 'solidIcon' ? 'gap-2' : 'gap-1.5')}
    >
      {options.map((option) => {
        const selected = option.value === value;
        const solidIcon = appearance === 'solidIcon' && Boolean(option.icon);
        const iconLabel = appearance === 'iconLabel' && Boolean(option.icon);
        const optionLabel = t(option.label);
        return (
          <Chip
            key={option.value}
            role="tab"
            aria-selected={selected}
            tabIndex={selected ? 0 : -1}
            title={option.title ? t(option.title) : undefined}
            tone={selected ? 'blue' : 'neutral'}
            shape={solidIcon ? 'square' : 'pill'}
            onClick={() => !disabled && onChange(option.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                if (!disabled) onChange(option.value);
              }
            }}
            /* Chip là một `<span role="tab">`: tên của nó suy từ nội dung, mà nội dung của chế độ
               chỉ-hình là một hình `aria-hidden`. Gắn `aria-label` cho MỌI chip có icon — kể cả
               `iconLabel` nơi chữ đã hiện sẵn: trùng với chữ đang thấy thì vô hại, còn thiếu nó
               ở một chế độ nào đó là một tab không có tên, và đã đo được đúng chuyện đó trong
               cây trợ năng của bản dựng đầu. */
            aria-label={option.icon ? optionLabel : undefined}
            className={cn(
              'cursor-pointer select-none',
              // Chỉ-hình: ô vuông đúng chiều cao chip, hình 18px canh giữa. Không viết hoa,
              // không tracking — hai thứ đó là quy ước của CHỮ.
              solidIcon
                ? [
                    'grid size-9 place-items-center p-0 transition-colors duration-150',
                    selected
                      ? 'bg-brand-tint text-brand-ink'
                      : 'bg-transparent text-ink-mute hover:bg-sunken hover:text-ink-soft',
                  ]
                : iconLabel
                  ? [
                      // Hình + CHỮ: không viết hoa. `tracking-caps uppercase` là quy ước của một
                      // dải chỉ-chữ; đặt cạnh một pictogram thì chữ hoa đọc thành nhãn của hình.
                      'inline-flex h-8 items-center gap-1.5 px-2.5 transition-colors duration-150',
                      '[&>svg]:size-[17px] [&>svg]:shrink-0',
                      // Pictogram mask (`FaceGlyphs`) mặc định 22px — hạ về 17px để nó nặng ngang
                      // một nét lucide 17px, nếu không hình đặc sẽ át hình nét trong cùng một dải.
                      '[&_[data-face-glyph]]:size-[17px]',
                      selected ? '' : 'text-ink-soft hover:bg-sunken hover:text-ink',
                    ]
                  : option.icon
                    ? 'grid size-8 place-items-center p-0 [&>svg]:size-[18px]'
                  : 'tracking-caps uppercase',
              disabled && 'pointer-events-none opacity-50',
            )}
          >
            {iconLabel ? (
              <>
                {option.icon}
                <span className={cn('truncate', nhanTheoChu(optionLabel))}>{optionLabel}</span>
              </>
            ) : (
              option.icon ?? optionLabel
            )}
          </Chip>
        );
      })}
    </div>
  );
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   HEADER NHÓM — MỘT bản cho cả Retouch (04/09)
   ══════════════════════════════════════════════════════════════════════════════════════════
   Trước đây header nhóm được vẽ tay ở BỐN chỗ (Group · Section của ColorPanel · HealControls ·
   SpotControls), mỗi chỗ một token và một bộ nút. Nay chỉ còn đây. Tiêu đề `text-body-md` câu
   thường; có `onToggle` thì tiêu đề là nút gập, không thì là chữ tĩnh (Healing, Presets).
   Nút nào không truyền là nút KHÔNG hiện — xem khối «BA HÀNH ĐỘNG» đầu file. */
export interface SectionHeaderProps {
  /** Đã dịch. */
  title: string;
  /** Đã dịch — chấm «?» ngay sau tiêu đề. */
  info?: string;
  badge?: React.ReactNode;
  /** Mép phải, trước ba nút. */
  actions?: React.ReactNode;
  open?: boolean;
  onToggle?: () => void;
  bodyId?: string;
  /** Section chưa nối engine: ba nút mờ (tạm thời — khác với ẩn là vĩnh viễn). */
  disabled?: boolean;
  /** Mắt. `hidden` = nhóm đang bị ẩn khỏi bản render. */
  bypass?: { hidden: boolean; onToggle: () => void };
  /** Cọ. `active` = nhóm đang cầm cọ; `disabled` = cọ có tồn tại nhưng lúc này tô cũng không
      đổi được gì (nút mờ + `title` nói VÌ SAO, đúng lối công tắc Match Grain). */
  brush?: { active: boolean; onClick: () => void; disabled?: boolean; title?: string };
  onReset?: () => void;
}

export function SectionHeader({
  title, info, badge, actions, open, onToggle, bodyId, disabled, bypass, brush, onReset,
}: SectionHeaderProps) {
  const t = useT();
  return (
    <div className="flex h-control-md items-center justify-between gap-1">
      <div className="flex min-w-0 flex-1 items-center gap-1.5">
        {onToggle ? (
          /* Nút gập là nhãn nhóm — cả tiêu đề bấm được, không phải chỉ mũi tên 12px.
             `-ml-2.5` trả lại đúng phần đệm ngang của một `Button size="sm"`, để chữ thẳng hàng
             với nội dung bên dưới thay vì thụt vào. Token chữ là `text-body-md` của chính Button. */
          <Button
            variant="ghost"
            size="sm"
            aria-expanded={open}
            aria-controls={bodyId}
            onClick={onToggle}
            icon={open ? <ChevronDown /> : <ChevronRight />}
            className="-ml-2.5 min-w-0 text-ink"
          >
            <span className="truncate">{title}</span>
          </Button>
        ) : (
          <span className="min-w-0 truncate text-body-md text-ink">{title}</span>
        )}
        {badge}
        {info ? (
          <InfoDot label={title} align="start">
            {info}
          </InfoDot>
        ) : null}
      </div>

      <div className="flex shrink-0 items-center gap-0.5">
        {actions}
        {bypass ? (
          <IconButton
            variant="ghost"
            size="sm"
            aria-pressed={!bypass.hidden}
            disabled={disabled}
            aria-label={bypass.hidden ? t('Show {title}', { title }) : t('Hide {title}', { title })}
            title={bypass.hidden
              ? t('Show this group in the preview')
              : t('Hide this group from the preview — values are kept')}
            onClick={bypass.onToggle}
            className={cn(bypass.hidden && 'text-ink-mute')}
          >
            {bypass.hidden ? <EyeOff /> : <Eye />}
          </IconButton>
        ) : null}

        {onReset ? (
          <IconButton
            variant="ghost"
            size="sm"
            disabled={disabled}
            aria-label={t('Reset {title}', { title })}
            title={t('Reset this group to its defaults')}
            onClick={onReset}
          >
            <RotateCcw />
          </IconButton>
        ) : null}

        {brush ? (
          <IconButton
            variant="ghost"
            size="sm"
            disabled={disabled || brush.disabled}
            aria-label={t('Brush {title}', { title })}
            aria-pressed={brush.active}
            title={brush.title
              ? t(brush.title)
              : t('Paint where this group should apply — hold Alt to erase, [ ] to resize')}
            onClick={brush.onClick}
            /* `brand-ink` chứ không `accent`: `accent` không có trong @theme — token ma (04/09). */
            className={cn(brush.active && 'text-brand-ink')}
          >
            <Brush />
          </IconButton>
        ) : null}
      </div>
    </div>
  );
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   NHÓM
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/**
 * Vỏ nhóm: header + trạng thái gập + thanh cọ + thân mờ khi bị ẩn. `Group` là Section với thân
 * là bảng hàng; ColorPanel dùng thẳng Section cho những nhóm tự vẽ thân (Curves, HSL, Grading…) —
 * trước đây nó giữ một BẢN SAO của header này, nay không còn.
 *
 * Con mắt chỉ mở cho NHÓM GỐC — withBypass thay nhóm theo khoá params, id con ('reshape.eyes'…)
 * là no-op: nhóm mờ đi mà ảnh không đổi (17/08). Nên id ngoài `BYPASSABLE_GROUPS` là KHÔNG CÓ
 * nút. Cọ cùng phép với `MASKABLE_GROUPS`.
 */
export interface SectionProps {
  id: string;
  /** Tiếng Anh gốc — Section tự dịch, cùng cửa với bảng hàng. */
  title: string;
  defaultOpen?: boolean;
  ctx: PanelContext;
  /** Tiếng Anh gốc, tự dịch. */
  info?: string;
  badge?: React.ReactNode;
  actions?: React.ReactNode;
  /** Có ⇒ hiện nút Đặt lại. Chạy TRƯỚC `ctx.onResetGroup` để bản không-store cũng đúng. */
  onReset?: () => void;
  children: React.ReactNode;
}

export function Section({
  id, title: rawTitle, defaultOpen = true, ctx, info: rawInfo, badge, actions, onReset, children,
}: SectionProps) {
  const t = useT();
  const title = t(rawTitle);
  const [openLocal, setOpenLocal] = React.useState(defaultOpen);
  const open = ctx.openGroups?.[id] ?? openLocal;
  const bypassed = ctx.bypassed?.[id] ?? false;
  const bodyId = `group-body-${id}`;

  const toggleOpen = () => {
    const next = !open;
    setOpenLocal(next);
    ctx.onToggleOpen?.(id, next);
  };

  /* CỌ CÓ HIỆU LỰC KHÔNG — xem `MASK_BRUSH_REQUIRES`. */
  const doiHoi = MASK_BRUSH_REQUIRES[id];
  const coTat = doiHoi ? doiHoi.tat(ctx.get) : false;
  /* …và nếu đang CẦM cọ mà điều kiện vừa mất (người dùng kéo thanh về 0 trong lúc cầm), thì NHẢ
     cọ ra. Chỉ làm mờ cái nút là chưa đủ: nét vẫn vẽ được, vẫn đỏ lên khung xem, mà bản xuất
     không đổi một bit — đúng cái im lặng phải tránh. `onBrush(id)` là phép ĐẢO, và ở đây nó chỉ
     chạy khi `brushGroup === id` nên luôn là NHẢ. */
  const onBrush = ctx.onBrush;
  const dangCam = ctx.brushGroup === id;
  React.useEffect(() => {
    if (coTat && dangCam) onBrush?.(id);
  }, [coTat, dangCam, id, onBrush]);

  return (
    <section>
      <SectionHeader
        title={title}
        info={rawInfo ? t(rawInfo) : undefined}
        badge={badge}
        actions={actions}
        open={open}
        onToggle={toggleOpen}
        bodyId={bodyId}
        disabled={ctx.disabled}
        bypass={BYPASSABLE_GROUPS.has(id)
          ? { hidden: bypassed, onToggle: () => ctx.onToggleBypass?.(id) }
          : undefined}
        brush={MASKABLE_GROUPS.has(id) && ctx.onBrush
          ? {
              active: dangCam,
              onClick: () => ctx.onBrush?.(id),
              disabled: coTat,
              title: coTat ? doiHoi?.vi_sao : undefined,
            }
          : undefined}
        onReset={onReset
          ? () => {
              onReset();
              ctx.onResetGroup?.(id);
            }
          : undefined}
      />

      {/* Thanh cọ chỉ tồn tại khi ĐANG cầm cọ nhóm này — nằm NGOÀI khối `open` bên dưới vì nhóm
          gập lại mà cọ vẫn đang cầm thì người dùng vẫn phải thấy cỡ cọ và nút xoá nét. */}
      {ctx.brushGroup === id
        ? <BrushBar groupId={id} disabled={ctx.disabled} labels={MASK_BRUSH_LABELS[id]} /> : null}

      {open ? (
        <div
          id={bodyId}
          /* Nhóm bị ẩn vẫn CHỈNH ĐƯỢC — mờ đi là để nói "cái này không nằm trong bản render
             bạn đang nhìn", chứ không phải "cái này khoá rồi". */
          className={cn('mt-2 flex flex-col gap-3', bypassed && 'opacity-50')}
        >
          {children}
        </div>
      ) : null}
    </section>
  );
}

export interface GroupProps {
  def: GroupDef;
  ctx: PanelContext;
}

export function Group({ def: rawDef, ctx }: GroupProps) {
  /* Cửa DUY NHẤT chữ của bảng đi qua trước khi thành pixel. `t` đổi định danh khi đổi ngôn ngữ,
     nên `useMemo` dựng lại bảng đúng lúc bấm công tắc và không dựng lại lúc kéo slider. */
  const t = useT();
  const def = React.useMemo(() => translateGroupDef(rawDef, t), [rawDef, t]);

  /* RESET THẬT: đi đúng mảng hàng của chính nhóm này và ghi mặc định của từng trường. Không
     có mảng mặc định thứ hai ở đâu khác để lệch với nó. Nhóm toàn hàng tự vẽ thì không có gì
     để đặt lại ⇒ không có nút. */
  const defaults = defaultsOf(def.rows);
  /* `'gan'` (HM-RT-15 pha 2b): Đặt lại là «về mặc định» nói thẳng — chỉnh cùng lúc thì MỌI ảnh về
     mặc định, không phải cộng phần chênh (mặc định − số của ảnh đang mở) lên các ảnh kia. */
  const reset = defaults.length
    ? () => {
        for (const [path, value] of defaults) ctx.set(path, value, 'commit', 'gan');
      }
    : undefined;

  return (
    <Section
      id={def.id}
      title={rawDef.title}
      info={rawDef.info}
      badge={def.badge}
      actions={def.actions}
      defaultOpen={def.defaultOpen ?? true}
      ctx={ctx}
      onReset={reset}
    >
      {def.rows.map((row) => (
        <Row key={rowKey(row)} row={row} ctx={ctx} />
      ))}
    </Section>
  );
}

function rowKey(row: RowDef): string {
  if (row.kind === 'pair') return row.left;
  if (row.kind === 'custom') return `custom:${row.id}`;
  return row.path;
}

/**
 * Tên các vùng bóp mặt mà một hàng chạm tới — dùng để tô sáng đúng chỗ đó trên ảnh.
 *
 * Chỉ nhóm `reshape.*` mới có vùng: đó là nhóm DUY NHẤT dời pixel theo hình học khuôn mặt.
 * Các nhóm khác (màu, da, nếp nhăn) tác động theo mặt nạ chứ không theo một tâm và bán kính,
 * nên tô một vòng tròn cho chúng sẽ là nói dối về cách chúng hoạt động.
 */
function zonesOf(row: RowDef): string[] {
  const key = (path: string) => (path.startsWith('reshape.') ? path.slice(8) : null);
  if (row.kind === 'custom') return [];
  if (row.kind === 'pair') return [key(row.left), key(row.right)].filter((k): k is string => !!k);
  if (row.kind === 'slider') {
    const k = key(row.path);
    return k ? [k] : [];
  }
  return [];
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   THANH CÔNG CỤ CỌ TÔ HIỆU ỨNG — hiện ngay dưới tiêu đề nhóm đang cầm cọ
   ══════════════════════════════════════════════════════════════════════════════════════════
   Bản đầu của cọ (02/08 tối) chỉ có PHÍM: giữ Alt để tô bớt, `[` `]` đổi cỡ. Phím thì nhanh
   cho người quen, nhưng ba thứ sau không có phím nào nói hộ được, và thiếu chúng thì cọ là
   một công cụ mò mẫm:
     · cỡ cọ hiện là bao nhiêu — người dùng đang đoán qua vòng tròn con trỏ;
     · đang ở chế độ tô thêm hay tô bớt — Alt là trạng thái GIỮ, nhả tay ra là quên;
     · đã tô mấy nét, và làm sao XOÁ HẾT để làm lại — trước đây phải Ctrl+Z từng nét một.
   Thanh này nói cả ba, và cái nút «tô bớt» ở đây là chế độ DÍNH (bấm một lần, giữ nguyên) —
   khác với Alt là giữ-tạm-thời. Hai đường cho cùng một việc, nhưng một đường cho tay quen và
   một đường cho mắt nhìn. Xem `MaskOverlay.tsx` chỗ `strokeErase`: nét chốt chế độ lúc BẤM
   XUỐNG bằng `erase !== altKey`, nên bật nút này rồi giữ Alt là quay lại tô thêm — đúng lệ
   «Alt luôn ĐẢO chiều» của cọ vẽ Design.

   Panel này không được import store (lệ ở đầu file), NHƯNG `Row` ngay dưới đã đọc
   `useStore.setHoverSlider` từ trước với cùng lý lẽ: thứ ở đây là trạng thái PHIÊN (đang cầm
   cọ nào, cọ to bao nhiêu) chứ không phải một trường tham số, nên nó không đi qua `ctx.get`/
   `ctx.set` được — cây params không có chỗ chứa nó. Selector trả về giá trị nguyên thuỷ và
   action ổn định, nên thanh này chỉ vẽ lại khi chính nó đổi. */
/**
 * Chữ của thanh cọ — KHOÁ TIẾNG ANH (thanh tự dịch). Mặc định là cặp Add/Subtract của cọ hiệu
 * ứng; cọ Bảo vệ (MASK-01) truyền Protect/Unprotect, cọ sửa mask tóc (HAIR-01) và vùng đóng băng
 * (RS-02) truyền cặp của mình — MỘT thanh, không ai phải chép lại (SHARED-C 18/09).
 */
export interface BrushBarLabels {
  add: string;
  addTitle: string;
  erase: string;
  eraseTitle: string;
  clearTitle: string;
}

const BRUSH_BAR_LABELS: BrushBarLabels = {
  add: 'Add',
  addTitle: 'Paint the effect in',
  erase: 'Subtract',
  eraseTitle: 'Paint the effect out — same as holding Alt',
  clearTitle: 'Remove every stroke painted for this group',
};

/**
 * Cặp chữ RIÊNG của những nhóm mà nét cọ KHÔNG trộn hiệu ứng mà sửa một mask có sẵn
 * (hôm nay chỉ `CLEANUP_GROUP`, HAIR-01 18/09). Cùng một thanh, cùng cỡ cọ, cùng Alt đảo chiều — chỉ
 * khác chữ, vì ở đây «bớt» không có nghĩa «đừng áp hiệu ứng» mà là «cái này KHÔNG phải tóc con,
 * giữ nguyên». Dùng nhầm cặp chữ cũ là nói sai việc engine làm.
 */
/**
 * ĐIỀU KIỆN để cây cọ của một nhóm CÓ HIỆU LỰC (18/09, sau phản biện).
 *
 * Bảy cọ hiệu ứng luôn có việc: nét của chúng trộn một hiệu ứng, thanh trượt nào cũng được.
 * Cọ 'cleanup' KHÁC: nó sửa MASK của detector tóc con, mà engine chỉ ĐỌC mask ấy khi thanh
 * «Stray Hair Removal» > 0 (`pipeline.apply`: nhánh mảnh cắt truyền `None` khi `norm() <= 0`,
 * nhánh khung nằm trọn trong `if p.blemish.stray_hair > 0`). Mặc định của thanh là 0. Nên bản
 * đầu để người dùng cầm cọ trên ảnh vừa mở, tô đỏ lên mặt, và nhận về một bản xuất TRÙNG BIT
 * ảnh vào — đúng điều audit gọi là «a switch that paints but has no effect on export is not
 * completion». Đã đo: `stray_hair = 0` + một nét 'cleanup' ⇒ `np.array_equal` với cả bản không
 * nét lẫn ảnh gốc; cùng nét ấy ở mức 100 thì ảnh đổi.
 *
 * KHÔNG tự nâng thanh trượt hộ: đó là quyết định của người dùng. Nút mờ + `title` nói vì sao,
 * đúng lối công tắc «Match Grain» của nhóm Skin Texture (`disabledWhen: noSmoothing`).
 */
const MASK_BRUSH_REQUIRES: Readonly<Record<string, { tat: (get: GetParam) => boolean; vi_sao: string }>> = {
  cleanup: {
    tat: (get) => !(Number(get('blemish.stray_hair') ?? 0) > 0),
    vi_sao: 'Only has an effect while Stray Hair Removal is above 0',
  },
};

const MASK_BRUSH_LABELS: Readonly<Record<string, BrushBarLabels>> = {
  cleanup: {
    add: 'Add hair',
    addTitle: 'Mark a strand the detector missed — it gets patched like the ones it found',
    erase: 'Keep hair',
    eraseTitle: 'Take a strand back out of the mask so it stays — same as holding Alt',
    clearTitle: 'Drop every hand edit to the stray-hair mask on this photo',
  },
};

export interface BrushBarProps {
  /** Id nhóm mà nét mang theo trong `local.strokes` — id panel, hoặc nhóm giả như 'protect'. */
  groupId: string;
  disabled?: boolean;
  labels?: BrushBarLabels;
  className?: string;
}

export function BrushBar({ groupId, disabled, labels = BRUSH_BAR_LABELS, className }: BrushBarProps) {
  const t = useT();
  const radius = useToolStore((x) => x.maskRadius);
  const setRadius = useToolStore((x) => x.setMaskRadius);
  const erase = useToolStore((x) => x.maskErase);
  const setErase = useToolStore((x) => x.setMaskErase);
  const muot = useCoMuot('retouch.matNa');

  const photoId = useStore((x) => x.photoId);
  const strokes = useStore((x) =>
    (x.photoId ? x.photos[x.photoId]?.params.local.strokes : null) ?? EMPTY_STROKES);
  const setParam = useStore((x) => x.setParam);

  const mine = strokes.filter((s) => s.group === groupId);
  const clear = () => {
    if (!photoId || !mine.length) return;
    /* Xoá nét của RIÊNG nhóm này — nét của nhóm khác trong cùng danh sách phẳng phải sống sót.
       Một bước undo, đúng như một nét là một bước. */
    setParam('local.strokes' as never,
      strokes.filter((s) => s.group !== groupId) as never, 'commit');
  };

  return (
    <div className={cn('mt-2 rounded-control bg-sunken px-2 py-1.5', className)}>
    <div className="flex items-center gap-2">
      <SegmentedControl
        size="sm"
        value={erase ? 'erase' : 'add'}
        onChange={(v) => setErase(v === 'erase')}
        options={[
          { value: 'add', label: t(labels.add), title: t(labels.addTitle) },
          { value: 'erase', label: t(labels.erase), title: t(labels.eraseTitle) },
        ]}
      />

      {/* Cỡ cọ hiện theo phần trăm cạnh dài ảnh — cùng đơn vị và cùng cách hiện với thanh cỡ
          cọ của tab Bóp mặt (`radius * 100`), để hai cây cọ của app đọc như một. */}
      <div className="min-w-0 flex-1">
        <Slider
          label={t('Brush size')}
          value={Math.round(radius * 1000) / 10}
          min={MASK_RADIUS_MIN * 100}
          max={MASK_RADIUS_MAX * 100}
          step={0.1}
          disabled={disabled}
          onChange={(v) => setRadius(v / 100)}
          format={(v: number) => `${v.toFixed(1)}%`}
        />
      </div>

      <Button
        variant="ghost"
        size="sm"
        disabled={disabled || !mine.length}
        onClick={clear}
        title={t(labels.clearTitle)}
      >
        {mine.length ? t('Clear {n}', { n: String(mine.length) }) : t('Clear')}
      </Button>
    </div>
    {/* HM-RT-30 — LÀM MƯỢT KIỂU DÂY KÉO cho cọ tô cục bộ (Bảo vệ, tóc con, mọi nhóm): một số chung
        cho cây cọ này, lưu theo máy ở `lib/coMuot.ts` — không vào ảnh, không vào undo. Hàng riêng
        dưới hàng cỡ cọ: nhét chung một hàng thì hai thanh trượt chỉ còn mỗi thanh ~60 px. */}
    <div
      className="mt-1"
      title={t('The brush trails the pointer on a string this many screen pixels long and only moves when the string is pulled tight — hand shake shorter than that never reaches the stroke. Releasing the mouse finishes the stroke where the pointer is. 0 = off.')}
    >
      <Slider
        label={t('Stroke smoothing')}
        value={muot}
        min={0}
        max={LAM_MUOT_MAX}
        step={1}
        disabled={disabled}
        onChange={(v) => datCoMuot('retouch.matNa', v)}
        format={(v: number) => (v > 0 ? `${v} px` : t('Off'))}
      />
    </div>
    </div>
  );
}

/** Hằng ngoài component: `[]` viết thẳng vào selector là một mảng MỚI mỗi lượt, và zustand so
 *  sánh tham chiếu — nó sẽ báo "đổi rồi" ở mọi lượt render của cả app. */
const EMPTY_STROKES: readonly LocalMaskStroke[] = [];

function Row({ row, ctx }: { row: RowDef; ctx: PanelContext }) {
  const disabled = (ctx.disabled ?? false) || (row.disabledWhen?.(ctx.get) ?? false);
  const setHover = useStore((x) => x.setHoverSlider);
  const zones = React.useMemo(() => zonesOf(row), [row]);
  const hint = row.kind === 'custom' ? undefined : row.hint;
  const ghiChu = ctx.ghiChu?.(row) ?? null;

  const body = (
    <>
      <RowBody row={row} ctx={ctx} disabled={disabled} />
      {/* Dòng giải thích đi CÙNG trạng thái mờ của hàng: một câu chữ rõ nét dưới một thanh đang
          mờ trông như hai hàng khác nhau. */}
      {hint ? (
        <p className={cn('mt-1 text-caption text-ink-soft', disabled && 'opacity-50')}>{hint}</p>
      ) : null}
      {/* Cùng dáng `hint` — không màu cảnh báo, không dải đỏ (TAY-A18). */}
      {ghiChu ? (
        <p role="status" data-ghi-chu-hang="" className={cn('mt-1 text-caption text-ink-soft', disabled && 'opacity-50')}>{ghiChu}</p>
      ) : null}
    </>
  );
  if (!zones.length) return body;

  // `onFocus`/`onBlur` chứ không chỉ chuột: người dùng bàn phím Tab tới thanh trượt cũng cần
  // thấy nó sắp bóp chỗ nào, và đó cũng là lúc họ sắp bấm mũi tên để kéo.
  return (
    <div
      onPointerEnter={() => setHover(zones)}
      onPointerLeave={() => setHover([])}
      onFocus={() => setHover(zones)}
      onBlur={() => setHover([])}
    >
      {body}
    </div>
  );
}

function RowBody({ row, ctx, disabled }: { row: RowDef; ctx: PanelContext; disabled: boolean }) {
  switch (row.kind) {
    case 'pair':
      return <PairRow def={row} ctx={ctx} disabled={disabled} />;
    case 'switch':
      return <SwitchRow def={row} ctx={ctx} disabled={disabled} />;
    case 'choice':
      return <ChoiceRow def={row} ctx={ctx} disabled={disabled} />;
    case 'file':
      return <FileRow def={row} ctx={ctx} disabled={disabled} />;
    case 'slider':
      return <SliderRow def={row} ctx={ctx} disabled={disabled} />;
    case 'custom':
      return <>{row.render(ctx, disabled)}</>;
  }
}

/** Nhiều nhóm liền nhau, ngăn bằng hairline — bố cục chung của cả năm panel. */
export function GroupList({ groups, ctx }: { groups: readonly GroupDef[]; ctx: PanelContext }) {
  return (
    <div className="flex flex-col gap-4">
      {groups.map((group, index) => (
        <React.Fragment key={group.id}>
          {index > 0 ? <Divider /> : null}
          <Group def={group} ctx={ctx} />
        </React.Fragment>
      ))}
    </div>
  );
}
