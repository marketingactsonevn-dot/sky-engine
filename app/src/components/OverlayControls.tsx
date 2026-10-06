/**
 * BẢNG BẬT/TẮT LỚP PHỦ — mười một công tắc, sinh từ cùng bảng mà lớp phủ đang vẽ.
 *
 * =============================================================================================
 * VÌ SAO PHẢI TẮT ĐƯỢC RIÊNG TỪNG THỨ
 * =============================================================================================
 * Bật hết một lúc thì lớp phủ có 478 chấm lưới, 119 điểm điều khiển, bốn đường viền và hai lớp
 * tách nền chồng lên nhau — và câu hỏi thật sự người dùng đang hỏi bao giờ cũng chỉ cần HAI
 * trong số đó. Ví dụ đúng của repo này: "biên da đo được có trùng vòng giải phẫu không" chỉ cần
 * `visible_skin` + `anatomical_oval`; đo được là chúng lệch trung bình 4.0% bề rộng mặt, p95
 * 14.4%, tối đa 21% — con số đó KHÔNG đọc ra được khi 478 chấm lưới đang phủ lên cả hai đường.
 *
 * Nên bốn contour bật/tắt RIÊNG, không gộp thành một công tắc "contours".
 *
 * =============================================================================================
 * DANH SÁCH CÔNG TẮC KHÔNG NẰM TRONG FILE NÀY
 * =============================================================================================
 * Nó là `OVERLAY_LAYERS` trong `FaceOverlay.tsx` — cùng bảng sinh ra chú thích màu. Một công tắc
 * ở đây và một nét trên hình không thể lệch nhau, vì cả hai đọc từ một mảng: thêm lớp mới là
 * thêm một hàng vào mảng đó, và công tắc, nét vẽ, dòng chú thích xuất hiện cùng lúc.
 *
 * Mỗi hàng cũng mang sẵn `hint` — câu giải thích đi vào `title`, nên chỗ trả lời "anatomical
 * oval khác visible skin ở chỗ nào" nằm ngay trên công tắc, không phải trong tài liệu.
 *
 * =============================================================================================
 * <Switch> NẰM TRONG <button>, KHÔNG PHẢI NGƯỢC LẠI
 * =============================================================================================
 * `Switch` của design system là một <span> chỉ để VẼ; nó cố ý không có handler, để nhét được vào
 * một <button> mà người gọi đã có sẵn onClick / title / aria-pressed. Làm đúng như thế ở đây:
 * cả hàng là nút bấm, vòng focus rơi vào hàng, và `aria-pressed` là thứ nói trạng thái cho trình
 * đọc màn hình — chứ không phải màu của cái track.
 */
import { Button, Switch } from './ui';
import { cn } from './ui/cn';
import {
  DEFAULT_OVERLAY_LAYERS,
  OVERLAY_LAYERS,
  OVERLAY_LAYERS_ALL,
  OVERLAY_LAYERS_OFF,
} from '../lib/overlayLayers';
import type { OverlayLayerDef, OverlayLayerId, OverlayLayers } from '../lib/overlayLayers';
import { useT } from '../lib/i18n';
import { ConfidenceRamp, MarkSwatch } from './OverlaySwatch';
import { marksOfLayer } from './FaceOverlay';

export interface OverlayControlsProps {
  /** Trạng thái hiện tại của mười lớp. */
  value: OverlayLayers;
  /** Trả về TOÀN BỘ trạng thái mới, không phải delta — người gọi `set` thẳng vào store. */
  onChange: (next: OverlayLayers) => void;
  /**
   * `false` = engine chưa trả dữ liệu contour cho ảnh này.
   *
   * Bốn công tắc contour vẫn BẤM ĐƯỢC, cố ý. Nếu `disabled` thì người dùng không có cách nào
   * yêu cầu dữ liệu đó — mà bật công tắc chính là tín hiệu để người tích hợp đi gọi
   * `contour.extract`. Thay vào đó hàng hiện một chữ "no data" nhỏ, nói đúng chuyện đang xảy ra.
   */
  hasContourData?: boolean;
  /** Không có khuôn mặt nào trong ảnh — cả bảng mờ đi vì không có gì để vẽ. */
  disabled?: boolean;
  /**
   * Bỏ khung thẻ và bỏ dòng tiêu đề — dùng khi cụm này đã nằm TRONG một thẻ khác.
   *
   * Có từ 01/08: Trung tâm cấu hình bọc cụm này trong thẻ gập của nó, và khung-trong-khung cho
   * ra hai viền lồng nhau cùng hai tiêu đề gần trùng chữ ("LỚP PHỦ KHUÔN MẶT" ngoài, "LỚP PHỦ"
   * trong). Đại ca gọi đúng tên: rối. Hai nút All/Reset thì GIỮ — chúng là chức năng, không
   * phải trang trí.
   */
  bare?: boolean;
  className?: string;
}

/** Ba nhóm, đúng thứ tự của `OVERLAY_LAYERS`. Tiêu đề viết hoa như mọi nhãn nhóm khác trong app. */
const GROUPS: { key: OverlayLayerDef['group']; title: string }[] = [
  { key: 'contour', title: 'CONTOURS' },
  { key: 'mesh', title: 'DETECTION' },
  { key: 'points', title: 'CONTROL POINTS' },
];

function LayerToggle({
  def,
  on,
  onToggle,
  note,
  disabled,
}: {
  def: OverlayLayerDef;
  on: boolean;
  onToggle: () => void;
  note?: string;
  disabled?: boolean;
}) {
  const t = useT();
  return (
    <button
      type="button"
      onClick={onToggle}
      disabled={disabled}
      // `title` mang nguyên câu giải thích của bảng. Đây là chỗ duy nhất người dùng có thể hỏi
      // "cái này khác cái kia ở đâu" ngay tại chỗ, nên nó không được rút gọn.
      title={`${t(def.label)} — ${t(def.hint)}`}
      aria-label={t(def.label)}
      aria-pressed={on}
      className={cn(
        'flex w-full items-center gap-3 rounded-control px-2 py-1.5 text-left transition-colors',
        'hover:bg-sunken disabled:pointer-events-none disabled:opacity-40',
      )}
    >
      {/* KÝ HIỆU MÀU ĐI CÙNG CÔNG TẮC (07/09 v8, lệnh Boss «kết hợp thẳng với phần trong Colour
          key chứ không tách riêng»). Trước hôm nay bảng chú giải là một khối GẬP RIÊNG bên dưới:
          người dùng bật một lớp ở đây rồi phải mở một khối khác để biết lớp ấy vẽ ra màu gì —
          hai nửa của một câu hỏi, đặt ở hai chỗ. Nay ô mẫu đứng ngay trước cái tên nó tô.
          Câu giải thích dài KHÔNG lên hàng (lệnh «ko show ra quá nhiều text giải thích») — nó ở
          `title` của cả hàng, đúng chỗ nó vốn đã ở. */}
      <span className="flex h-4 shrink-0 items-center gap-1">
        {marksOfLayer(def.id).map((m) => <MarkSwatch key={m.id} mark={m} />)}
      </span>
      <span className="min-w-0 flex-1">
        <span className={cn('block truncate text-body', on ? 'text-ink' : 'text-ink-soft')}>
          {t(def.label)}
        </span>
        {/* `text-ink-soft`, KHÔNG phải `text-ink-mute`: `index.css` ghi `ink-mute` là 2.5:1 trên
            nền trắng và chỉ dành cho TRANG TRÍ với `:disabled`. "no data yet" là một câu người
            dùng phải đọc được — nó là lý do công tắc bật mà hình trống. */}
        {note ? <span className="block text-caption text-ink-soft">{note}</span> : null}
      </span>
      {/* `name` rỗng: nhãn đã ở cột trái, và một cái tên thứ hai ngay cạnh track chỉ lặp lại. */}
      <Switch name="" on={on} />
    </button>
  );
}

export function OverlayControls({
  value,
  onChange,
  hasContourData = true,
  disabled = false,
  bare = false,
  className,
}: OverlayControlsProps) {
  const t = useT();
  const set = (id: OverlayLayerId) => () => onChange({ ...value, [id]: !value[id] });

  const anyOn = OVERLAY_LAYERS.some((l) => value[l.id]);

  return (
    <div className={cn('flex flex-col gap-4',
      !bare && 'rounded-card bg-surface p-4 shadow-resting', className)}>
      <div className="flex items-center gap-2">
        {bare
          ? <span className="min-w-0 flex-1" />
          : <span className="min-w-0 flex-1 text-title tracking-caps text-ink">{t('OVERLAY')}</span>}
        {/* Hai nút này KHÔNG phải "tiện tay". "None" là cách duy nhất nhìn ảnh gốc trong một
            giây mà không mất cấu hình lớp đang bật; "Reset" trả về đúng bộ mặc định, tức lối ra
            khi đã bật lung tung và không nhớ ban đầu là gì. */}
        <Button
          size="sm"
          variant="ghost"
          onClick={() => onChange(anyOn ? OVERLAY_LAYERS_OFF : OVERLAY_LAYERS_ALL)}
          disabled={disabled}
        >
          {anyOn ? t('None') : t('All')}
        </Button>
        <Button
          size="sm"
          variant="ghost"
          onClick={() => onChange(DEFAULT_OVERLAY_LAYERS)}
          disabled={disabled}
        >
          {t('Reset')}
        </Button>
      </div>

      {GROUPS.map((g) => {
        const defs = OVERLAY_LAYERS.filter((l) => l.group === g.key);
        if (!defs.length) return null;
        return (
          <div key={g.key} className="flex flex-col gap-1">
            {/* `text-label` đã là token caps-native (+0.04em), nên KHÔNG thêm `tracking-caps` —
                xem ghi chú của utility đó trong `index.css`. */}
            <div className="px-2 pb-1 text-label text-ink-soft">{t(g.title)}</div>
            {defs.map((d) => (
              <LayerToggle
                key={d.id}
                def={d}
                on={value[d.id]}
                onToggle={set(d.id)}
                note={g.key === 'contour' && !hasContourData ? t('no data yet') : undefined}
                disabled={disabled}
              />
            ))}
            {/* Dải tin cậy thuộc về nhóm contour và chỉ nhóm ấy — nó giải thích vì sao một đường
                đậm nhạt khác nhau. Trước 07/09 nó nằm trong khối chú giải gập riêng. */}
            {g.key === 'contour' && marksOfLayer('estimated_full')[0] ? (
              <div className="border-t border-hairline px-2 pt-2">
                <ConfidenceRamp mark={marksOfLayer('estimated_full')[0]} />
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
