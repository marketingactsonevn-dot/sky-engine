/**
 * LEVELS ĐO TỪ ẢNH — ba ống hút trên tiêu đề nhóm + hàng «Tự động» + lời nhắn (HM-RT-10/11).
 *
 * CHỖ ĐỨNG (§C2 of `LUAT-GIAO-DIEN-WS.md`, on-image tools of a group): ba ống hút ĐEN · XÁM · TRẮNG ⇒ icon
 * trên TIÊU ĐỀ nhóm Levels cạnh nút Đặt lại — cùng chỗ, cùng khuôn nút ống hút WB và nút «kéo trên ảnh»
 * (`OngHutWb.tsx`, `TatNut.tsx`). Icon lucide `Pipette` kèm một chấm màu đích (đen/xám/trắng) ở góc — như ba ống
 * hút của Photoshop; chấm là DỮ LIỆU (màu mà vùng bấm sẽ thành), không phải trang trí.
 *
 * «Tự động» là việc của NHÓM, không phải của một chỗ trên ảnh ⇒ một hàng trong thân nhóm, ba nút chữ ngắn (thứ tự
 * = `LEVELS_AUTO_MODES`, câu dài ở `title`). Lời nhắn chỉ hiện khi có điều đáng nói (không tìm được vùng xám, mẫu
 * chạm điểm đen/trắng, engine im) — lần thành công trơn không để lại chữ: thanh vừa nhảy đã là câu trả lời.
 */
import React from 'react';
import { Pipette, X } from 'lucide-react';

import { Button, Callout, IconButton } from '../ui';
import { cn } from '../ui/cn';
import { useT } from '../../lib/i18n';
import {
  LEVELS_AUTO_FEATURE, LEVELS_AUTO_MODES, LEVELS_ONG_HUT, LEVELS_PICK_FEATURE,
  type LevelsAutoMode, type LevelsOngHut,
} from '../../lib/levelsXepChong';
import { isCanvas } from '../../lib/types';
import { useStore } from '../../store/useStore';
import { useToolStore, type LevelsNote } from '../../store/useToolStore';
import { chayLevelsTuDong } from '../../store/levelsTuDong';

function useDuocBam(co: string): { duoc: boolean; viSao: string | null } {
  const coRoute = useStore((s) => (s.health?.features ?? []).includes(co));
  const laCanvas = useStore((s) => isCanvas(s.photoId ? s.photos[s.photoId] : null));
  if (laCanvas) return { duoc: false, viSao: 'This tool needs a photo' };
  if (!coRoute) return { duoc: false, viSao: 'The running engine is older than this tool — restart the engine' };
  return { duoc: true, viSao: null };
}

/** Màu ĐÍCH của từng ống hút — dữ liệu (vùng bấm sẽ thành màu này), không đi qua token giao diện. */
const DICH: Record<LevelsOngHut, string> = { den: '#000000', xam: '#808080', trang: '#ffffff' };

const ONG_HUT: Record<LevelsOngHut, { label: string; title: string }> = {
  den: {
    label: 'Set black point',
    title: 'Click the area that should be pure black — each channel gets its own black point (Esc to stop)',
  },
  xam: {
    label: 'Set grey point',
    title: 'Click an area that should be neutral grey — removes the colour cast there without changing its brightness (Esc to stop)',
  },
  trang: {
    label: 'Set white point',
    title: 'Click the area that should be pure white — each channel gets its own white point (Esc to stop)',
  },
};

/** Ba nút ống hút — `actions` của tiêu đề nhóm Levels. */
export function LevelsOngHutCum({ disabled }: { disabled?: boolean }) {
  const t = useT();
  const tat = useToolStore((x) => x.tat);
  const dangCam = useToolStore((x) => x.levelsOngHut);
  const cam = useToolStore((x) => x.setLevelsOngHut);
  const nhaTat = useToolStore((x) => x.setTat);
  const moNhom = useStore((x) => x.toggleGroupOpen);
  const { duoc, viSao } = useDuocBam(LEVELS_PICK_FEATURE);
  const khoa = Boolean(disabled) || !duoc;
  /* Đang cầm mà điều kiện vừa mất (engine cũ dậy lại, mở canvas) ⇒ NHẢ — cùng lẽ nút ống hút WB. */
  React.useEffect(() => {
    if (khoa && tat === 'levels') nhaTat(null);
  }, [khoa, tat, nhaTat]);
  return (
    <>
      {LEVELS_ONG_HUT.map((diem) => {
        const on = tat === 'levels' && dangCam === diem;
        return (
          <IconButton
            key={diem}
            variant="ghost"
            size="sm"
            disabled={khoa}
            aria-label={t(ONG_HUT[diem].label)}
            aria-pressed={on}
            title={viSao ? t(viSao) : t(ONG_HUT[diem].title)}
            onClick={() => {
              if (!on) moNhom('levels', true);
              cam(diem);
            }}
            className={cn('relative', on && 'text-brand-ink')}
            data-levels-ong-hut={diem}
          >
            <Pipette />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute bottom-1 right-1 size-2 rounded-full border border-ink-mute"
              style={{ background: DICH[diem] }}
            />
          </IconButton>
        );
      })}
    </>
  );
}

const TU_DONG: Record<LevelsAutoMode, { label: string; title: string }> = {
  tuong_phan: {
    label: 'Contrast',
    title: 'One black and one white point for all three channels — stretches the tones, colours unchanged',
  },
  mau: {
    label: 'Color',
    title: 'A black and white point for each channel — removes a colour cast in the shadows and highlights',
  },
  mau_trung_tong: {
    label: 'Color + midtones',
    title: 'Like Color, then turns near-grey midtones fully grey. A strong cast on a grey card is the grey picker’s job',
  },
};

/** Hàng «Tự động» trong thân nhóm: ba nút chữ, đo trên chủ thể (mặt nạ mềm), ghi cả nhóm trong một bước undo. */
export function LevelsTuDongHang({ disabled }: { disabled?: boolean }) {
  const t = useT();
  const ban = useToolStore((x) => x.levelsBan);
  const { duoc, viSao } = useDuocBam(LEVELS_AUTO_FEATURE);
  const khoa = Boolean(disabled) || !duoc || ban;
  return (
    <div className="w-full">
      <div className="mb-1.5 text-label-xs text-ink-soft uppercase"
        title={t('Measured on the subject, not the backdrop. Writes the four Levels sets — one undo step')}>
        {t('Auto')}
      </div>
      <div className="flex gap-1.5" data-levels-tu-dong="">
        {LEVELS_AUTO_MODES.map((m) => (
          <Button
            key={m}
            size="sm"
            variant="secondary"
            disabled={khoa}
            title={viSao ? t(viSao) : t(TU_DONG[m].title)}
            onClick={() => void chayLevelsTuDong(m)}
            /* `grow` trên bề rộng NỘI DUNG (không chia đều): «Màu» ngắn nhường chỗ cho «Màu + trung tông» — chia đều
               thì nhãn dài nhất bị cắt ở cột 320 px (xem trên app dev 24/09). */
            className="min-w-0 grow px-2"
            data-levels-auto={m}
          >
            <span className="truncate">{t(TU_DONG[m].label)}</span>
          </Button>
        ))}
      </div>
    </div>
  );
}

/** Câu cho người dùng từ lời nhắn (chuỗi nguồn tiếng Anh, `t()` dịch). */
export function loiLevels(note: LevelsNote): { tone: 'warn' | 'error'; text: string } {
  switch (note.ma) {
    case 'khong-trung-tinh':
      return { tone: 'warn', text: 'No near-grey midtones found — only the black and white points were set' };
    case 'ngoai-dai':
      return { tone: 'warn', text: 'That spot already sits at a black or white point — pick a mid-grey area' };
    case 'cham-tran':
      return { tone: 'warn', text: 'The cast is stronger than the Gamma range — the spot is not fully grey' };
    case 'ngoai-anh':
      return { tone: 'warn', text: 'Click inside the photo' };
    default:
      return { tone: 'error', text: 'The engine did not answer — try again' };
  }
}

/** Lời nhắn của lần tự cân / ống hút gần nhất — thuộc về ẢNH đã đo; đổi ảnh là bỏ. */
export function LevelsLoiNhan() {
  const t = useT();
  const note = useToolStore((x) => x.levelsNote);
  const setNote = useToolStore((x) => x.setLevelsNote);
  const photoId = useStore((x) => x.photoId);
  React.useEffect(() => {
    if (note && note.photoId !== photoId) setNote(null);
  }, [note, photoId, setNote]);
  if (!note || note.photoId !== photoId) return null;
  const loi = loiLevels(note);
  return (
    <Callout
      tone={loi.tone}
      size="sm"
      actions={(
        <IconButton variant="ghost" size="sm" aria-label={t('Dismiss this message')} onClick={() => setNote(null)}>
          <X />
        </IconButton>
      )}
    >
      <span data-levels-nhan={note.ma}>{t(loi.text)}</span>
    </Callout>
  );
}
