/**
 * KÉO TRỰC TIẾP TRÊN ẢNH (TAT) — nút + thanh trên nhóm HSL và Curves của tab Màu (HM-RT-09).
 *
 * CHỖ ĐỨNG (§C2 of `LUAT-GIAO-DIEN-WS.md`, on-image tools of a group): icon trên TIÊU ĐỀ của hai nhóm, cạnh
 * nút Đặt lại — cùng chỗ và cùng khuôn nút ống hút WB (`OngHutWb.tsx`), cùng chỗ Lightroom đặt «Targeted
 * Adjustment». Một công cụ, hai nhóm: cầm ở nhóm này là nhả ở nhóm kia (store giữ MỘT giá trị `tat`).
 *
 * THANH khi đang cầm = khuôn `BrushBar` (`bg-sunken` bo `rounded-control`): một bên là GIÁ TRỊ dưới con trỏ
 * (dải màu kèm ô màu ở HSL; «Vào 142» ở Curves), một bên là cách kéo — ngắn, vì nó đứng thường trực trong lúc
 * cầm (`check:chu`). Chấm trên đường cong thì `CurveEditor` vẽ (`diemTat`), không phải thanh này.
 *
 * Icon lucide `Crosshair` (lưới 24, hai nét) — «nhắm vào một chỗ trên ảnh», soi ở 16 px rõ nét như `Pipette`.
 */
import React from 'react';
import { Crosshair } from 'lucide-react';

import { IconButton } from '../ui';
import { cn } from '../ui/cn';
import { useT } from '../../lib/i18n';
import { isCanvas } from '../../lib/types';
import { useStore } from '../../store/useStore';
import { useToolStore, type TatNhom } from '../../store/useToolStore';
import { TAT_FEATURE, xTrenCong } from '../../store/tat';

function useTatDuocBam(): { duoc: boolean; viSao: string | null } {
  const coRoute = useStore((s) => (s.health?.features ?? []).includes(TAT_FEATURE));
  const laCanvas = useStore((s) => isCanvas(s.photoId ? s.photos[s.photoId] : null));
  if (laCanvas) return { duoc: false, viSao: 'This tool needs a photo' };
  if (!coRoute) return { duoc: false, viSao: 'The running engine is older than this tool — restart the engine' };
  return { duoc: true, viSao: null };
}

const TITLE: Record<TatNhom, string> = {
  hsl: 'Drag on the photo — up/down changes Saturation of the colour under the cursor; hold ⌘ for Hue, ⌥ for Luminance (Esc to stop)',
  curve: 'Drag on the photo — up/down moves the curve at the tone under the cursor; hovering shows where that tone sits on the curve (Esc to stop)',
  /* Ống hút Levels (HM-RT-11) có ba nút riêng (`LevelsNut.tsx`), không đi qua `TatButton` — dòng này giữ bảng đủ khoá. */
  levels: 'Click on the photo to set a Levels point (Esc to stop)',
};

/** Gợi ý thao tác của thanh khi cầm ống hút Levels — theo loại điểm. */
const LEVELS_HINT: Record<'den' | 'xam' | 'trang', string> = {
  den: 'Click to set black',
  xam: 'Click to set grey',
  trang: 'Click to set white',
};

/** Nút icon trên tiêu đề nhóm HSL / Curves. Cùng cỡ/biến thể với nút ống hút và nút Cọ. */
export function TatButton({ nhom, disabled }: { nhom: TatNhom; disabled?: boolean }) {
  const t = useT();
  const on = useToolStore((x) => x.tat === nhom);
  const setTat = useToolStore((x) => x.setTat);
  const moNhom = useStore((x) => x.toggleGroupOpen);
  const { duoc, viSao } = useTatDuocBam();
  const tat = Boolean(disabled) || !duoc;
  /* Đang cầm mà điều kiện vừa mất (engine cũ dậy lại, mở canvas) ⇒ NHẢ — cùng lẽ nút ống hút. */
  React.useEffect(() => {
    if (tat && on) setTat(null);
  }, [tat, on, setTat]);
  return (
    <IconButton
      variant="ghost"
      size="sm"
      disabled={tat}
      aria-label={t('Adjust by dragging on the photo')}
      aria-pressed={on}
      title={viSao ? t(viSao) : t(TITLE[nhom])}
      onClick={() => {
        /* Cầm ⇒ MỞ nhóm (id nhóm = tên công cụ: 'hsl' / 'curve'): HSL gập sẵn, mà thanh trạng thái + dải được
           khoá + thanh trượt đang đổi đều nằm trong thân nhóm — cầm công cụ trên một nhóm gập là kéo mù. */
        if (!on) moNhom(nhom, true);
        setTat(on ? null : nhom);
      }}
      className={cn(on && 'text-brand-ink')}
      data-tat-nut={nhom}
    >
      <Crosshair />
    </IconButton>
  );
}

/** Thanh dưới tiêu đề khi đang cầm. `nhanDai` = nhãn nguồn của tám dải + ô màu (ColorPanel trao, hằng). */
export function TatBar({ nhom, nhanDai }: {
  nhom: TatNhom;
  nhanDai?: Readonly<Record<string, { label: string; swatch: string }>>;
}) {
  const t = useT();
  const on = useToolStore((x) => x.tat === nhom);
  const mau = useToolStore((x) => (x.tat === nhom ? x.tatMau : null));
  const kenh = useToolStore((x) => x.curveKenh);
  const diem = useToolStore((x) => x.levelsOngHut);
  const ban = useToolStore((x) => x.levelsBan);
  const photoId = useStore((x) => x.photoId);
  if (!on) return null;

  const kq = mau && mau.photoId === photoId ? mau.kq : null;
  let giaTri: React.ReactNode = <span className="text-ink-mute">{t('Point at the photo')}</span>;
  if (mau && mau.photoId === photoId && !kq) giaTri = <span className="text-ink-mute">{t('The engine did not answer — try again')}</span>;
  if (kq?.ok && nhom === 'hsl') {
    const d = kq.dai ? nhanDai?.[kq.dai] : null;
    giaTri = kq.dai && d ? (
      <span className="inline-flex items-center gap-1.5" data-tat-dai={kq.dai}>
        <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full" style={{ background: d.swatch }} />
        {t(d.label)}
      </span>
    ) : <span className="text-ink-mute" data-tat-dai="">{t('Neutral — no colour to adjust here')}</span>;
  }
  if (kq?.ok && nhom === 'curve') {
    giaTri = (
      <span className="tabular-nums" data-tat-vao={Math.round(xTrenCong(kq, kenh) * 255)}>
        {t('In {in}', { in: Math.round(xTrenCong(kq, kenh) * 255) })}
      </span>
    );
  }
  /* Ống hút Levels (HM-RT-11): màu ô ở ĐẦU VÀO Levels — số mà cú bấm sẽ đặt thành điểm đen/xám/trắng. */
  if (kq?.ok && nhom === 'levels' && kq.truocLevels) {
    const [r, g, b] = kq.truocLevels.map((v) => Math.round(v * 255));
    giaTri = (
      <span className="tabular-nums" data-tat-levels={`${r},${g},${b}`}>
        {t('In R {r} · G {g} · B {b}', { r, g, b })}
      </span>
    );
  }
  const huongDan = nhom === 'hsl' ? t('↕ Sat · ⌘ Hue · ⌥ Lum')
    : nhom === 'levels' ? (ban ? t('Measuring…') : t(LEVELS_HINT[diem]))
      : t('↕ Drag to move');
  return (
    <div className="flex items-center gap-2 rounded-control bg-sunken px-2 py-1.5 text-caption text-ink-soft" aria-live="polite">
      <span className="min-w-0 flex-1 truncate">{giaTri}</span>
      <span className="shrink-0 text-ink-mute">{huongDan}</span>
    </div>
  );
}
