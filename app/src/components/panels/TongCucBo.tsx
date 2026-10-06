/**
 * NHÓM «TÔNG CỤC BỘ» của tab Màu (HM-RT-07) — bảy thanh của `engine/retouch/tong_cuc_bo.py` + công tắc
 * lớp phủ bản đồ dải tông. Tách khỏi `ColorPanel.tsx` (file lớn chung) để điểm móc bên đó chỉ là một dòng.
 *
 * Hai phần, theo đúng hai việc Boss cần:
 *   · Vùng sáng / Vùng tối THEO VÙNG — cùng thang với Highlights/Shadows ở nhóm Tông, khác ở chỗ đọc độ sáng
 *     NỀN (mảng xung quanh) thay vì từng pixel: nâng tối vest/tóc mà vân vải, vân tóc, khối mặt không bị nén.
 *   · Cân tông theo năm dải EV (tính từ trắng): −8 · −6 · −4 · −2 · 0. Mọi thanh cùng một mức = đổi phơi sáng
 *     cả ảnh; từng thanh = hạ váy trắng (0 EV) mà giữ da (−2 EV), mở vest (−6 EV) mà không động phông.
 *   · Bản đồ dải tông — tô màu từng mảng theo dải để biết mặt đang ở đâu trước khi kéo (lớp phủ, không lưu).
 *
 * Nhóm chỉ mọc khi engine khai `toneLocal` (xem `ColorPanel`): engine cũ bỏ qua khoá lạ ⇒ bảy thanh câm.
 */
import { useT } from '../../lib/i18n';
import { useBanDoDaiStore } from '../../store/banDoDai';
import { Switch } from '../ui';
import type { GroupDef } from './Group';

/** Công tắc lớp phủ + chú giải năm dải (màu và phần trăm do engine trả — không giữ bảng màu thứ hai). */
function BanDoDaiHang({ disabled }: { disabled: boolean }) {
  const t = useT();
  const bat = useBanDoDaiStore((s) => s.bat);
  const datBat = useBanDoDaiStore((s) => s.datBat);
  const kq = useBanDoDaiStore((s) => s.ketQua);
  const doi = () => {
    if (!disabled) datBat(!bat);
  };
  return (
    <div className="flex flex-col gap-2">
      <Switch
        on={bat}
        role="switch"
        aria-checked={bat}
        aria-disabled={disabled || undefined}
        tabIndex={disabled ? -1 : 0}
        name={t('Show tone band map')}
        title={t('Colours each area by the tone band the five sliders read')}
        className={disabled ? 'w-full justify-between opacity-50' : 'w-full cursor-pointer justify-between'}
        onClick={doi}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            doi();
          }
        }}
      />
      {bat && kq ? (
        <div className="flex flex-wrap gap-x-3 gap-y-1 text-label-xs text-ink-soft" data-chu-giai-dai="">
          {kq.tam.map((tam, i) => (
            <span key={tam} className="inline-flex items-center gap-1 tabular-nums">
              <span aria-hidden="true" className="size-2 shrink-0 rounded-full" style={{ background: kq.mau[i] }} />
              {`${tam === 0 ? '0' : `−${Math.abs(tam)}`} EV · ${Math.round((kq.ti_le[i] ?? 0) * 100)}%`}
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
}

const DAI: ReadonlyArray<{ path: string; label: string; title: string }> = [
  { path: 'color.toneeq_m8', label: 'Blacks −8 EV', title: 'The deepest tones and everything darker' },
  { path: 'color.toneeq_m6', label: 'Shadows −6 EV', title: 'Dark suits, hair, deep shade' },
  { path: 'color.toneeq_m4', label: 'Midtones −4 EV', title: 'Mid grey and the shaded side of a face' },
  { path: 'color.toneeq_m2', label: 'Lights −2 EV', title: 'Where most lit skin sits' },
  { path: 'color.toneeq_0', label: 'Whites 0 EV', title: 'White dresses, bright backdrops, clipping' },
];

/**
 * Nhóm khai báo được — `GroupList` dựng, nút Đặt lại đọc mặc định từ chính bảng này. Đóng sẵn: đây là công cụ
 * tinh chỉnh sau nhóm Tông, không phải quyết định phơi sáng mở tab nào cũng thấy.
 */
export const TONG_CUC_BO_GROUP: GroupDef = {
  id: 'color.local',
  title: 'Local Tone',
  defaultOpen: false,
  info: 'Tone adjustments that read the brightness of the surrounding area instead of each pixel. Lifting shadows here opens up a dark suit or hair without flattening its texture or the volume of a face; the five bands then set each brightness zone on its own. Slower than the Tone group — drags show the sharp frame after you let go.',
  rows: [
    {
      kind: 'slider',
      label: 'Regional Highlights',
      path: 'color.local_highlights',
      polarity: 'bipolar',
      default: 0,
      title: 'Like Highlights, but by area — keeps texture',
      info: 'Same scale as Highlights in the Tone group, but the mask reads the brightness of the area around each pixel. A bright dress is pulled down as one piece, so its folds keep their contrast.',
    },
    {
      kind: 'slider',
      label: 'Regional Shadows',
      path: 'color.local_shadows',
      polarity: 'bipolar',
      default: 0,
      title: 'Like Shadows, but by area — keeps volume',
      info: 'Same scale as Shadows in the Tone group, but the mask reads the brightness of the area around each pixel. A dark suit or head of hair is lifted as one piece, so fabric weave and strands keep their contrast instead of turning flat grey.',
    },
    ...DAI.map((d) => ({
      kind: 'slider' as const,
      label: d.label,
      path: d.path,
      polarity: 'bipolar' as const,
      default: 0,
      title: d.title,
    })),
    {
      kind: 'custom',
      id: 'color.local.map',
      render: (_ctx, disabled) => <BanDoDaiHang disabled={disabled} />,
    },
  ],
};
