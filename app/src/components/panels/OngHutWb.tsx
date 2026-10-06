/**
 * ỐNG HÚT CÂN BẰNG TRẮNG — nút + thanh trong nhóm White Balance của tab Màu (HM-RT-01).
 *
 * CHỖ ĐỨNG (§C2 of `LUAT-GIAO-DIEN-WS.md`, on-image tools of a group): icon ống hút nằm trên TIÊU ĐỀ nhóm
 * White Balance, cạnh nút Đặt lại — tức ngay trên hai thanh Nhiệt/Sắc mà nó ghi vào, đúng chỗ Lightroom/ACR
 * đặt ống hút WB. Không phải một nhóm mới, không phải một nút trên thanh công cụ chung: nó chỉ có nghĩa
 * với hai thanh này.
 *
 * KHUÔN THANH = `BrushBar` (Group.tsx): khối `bg-sunken` bo `rounded-control` ngay dưới tiêu đề,
 * chỉ tồn tại khi đang CẦM công cụ — cùng một hình dạng với thanh cọ tô của các nhóm khác trong
 * tab này, để «đang cầm một công cụ trên ảnh» nhìn giống nhau ở mọi nhóm. Trong thanh: thang ba cỡ ô
 * (`SegmentedControl` sm — thang giá trị, đoạn chọn LÕM §LOM) + một dòng trạng thái ngắn.
 *
 * CẢNH BÁO Ở LẠI SAU KHI NHẢ (LUAT-GIAO-DIEN Q7: cảnh báo không chui vào tooltip): chấm vào da /
 * vật có màu, hay ám vượt tầm thanh trượt ⇒ `<Callout tone="warn" size="sm">` ở lại dưới hai thanh
 * cho tới khi bấm X, chấm lại, hoặc đổi ảnh. Chấm thành công không để lại chữ nào — hai thanh vừa
 * nhảy đã là câu trả lời, thêm một dòng «đã cân» là chữ thường trực thừa (`check:chu`).
 */
import React from 'react';
import { Pipette, X } from 'lucide-react';

import { Callout, IconButton, SegmentedControl } from '../ui';
import { cn } from '../ui/cn';
import { useT } from '../../lib/i18n';
import type { WbPickResult } from '../../lib/api';
import { isCanvas } from '../../lib/types';
import { useStore } from '../../store/useStore';
import { useToolStore, type WbPickNote, type WbPickSize } from '../../store/useToolStore';
import { WB_PICK_FEATURE } from '../../store/ongHutWb';

/** Engine có route không + ảnh đang mở có phải ảnh thật không. Một selector một boolean. */
function useOngHutDuocBam(): { duoc: boolean; viSao: string | null } {
  const coRoute = useStore((s) => (s.health?.features ?? []).includes(WB_PICK_FEATURE));
  const laCanvas = useStore((s) => isCanvas(s.photoId ? s.photos[s.photoId] : null));
  if (laCanvas) return { duoc: false, viSao: 'This tool needs a photo' };
  if (!coRoute) return { duoc: false, viSao: 'The running engine is older than this picker — restart the engine' };
  return { duoc: true, viSao: null };
}

/** Nút icon trên tiêu đề nhóm White Balance. Cùng cỡ/biến thể với nút Cọ của `SectionHeader`. */
export function OngHutWbButton({ disabled }: { disabled?: boolean }) {
  const t = useT();
  const on = useToolStore((x) => x.wbPick);
  const setOn = useToolStore((x) => x.setWbPick);
  const setNote = useToolStore((x) => x.setWbPickNote);
  const { duoc, viSao } = useOngHutDuocBam();
  const tat = Boolean(disabled) || !duoc;
  /* Đang cầm mà engine/ảnh vừa thành không bấm được (engine cũ dậy lại, mở canvas) ⇒ NHẢ ngay —
     cùng lẽ nút Cọ tự nhả khi điều kiện của nó mất (`Section`). */
  React.useEffect(() => {
    if (tat && on) setOn(false);
  }, [tat, on, setOn]);
  return (
    <IconButton
      variant="ghost"
      size="sm"
      disabled={tat}
      aria-label={t('White balance picker')}
      aria-pressed={on}
      title={viSao
        ? t(viSao)
        : t('White balance picker — click a neutral grey or white area on the photo (Esc to cancel)')}
      onClick={() => {
        if (!on) setNote(null);
        setOn(!on);
      }}
      /* `brand-ink` khi đang cầm — đúng màu trạng thái của nút Cọ bên cạnh (§MAU: màu nhấn =
         trạng thái đang bật). */
      className={cn(on && 'text-brand-ink')}
    >
      <Pipette />
    </IconButton>
  );
}

const CO: readonly { value: WbPickSize; label: string; title: string }[] = [
  { value: 'nho', label: 'Small', title: 'Small sample — a grey card far away, a ring' },
  { value: 'vua', label: 'Medium', title: 'Medium sample — the usual choice' },
  { value: 'lon', label: 'Large', title: 'Large sample — a white dress or a plain backdrop, averages out noise' },
];

/** Câu trả lời của engine → một câu cho người dùng (chuỗi nguồn tiếng Anh, `t()` dịch). */
export function loiOngHut(note: WbPickNote): { tone: 'warn' | 'error'; text: string } | null {
  const kq: WbPickResult | null = note.kq;
  if (!kq) return { tone: 'error', text: 'The engine did not answer — try again' };
  if (!kq.ok) {
    if (kq.lyDo === 'chay-sang') return { tone: 'warn', text: 'That spot is blown out — pick a white area that still shows detail' };
    if (kq.lyDo === 'qua-toi') return { tone: 'warn', text: 'That spot is too dark to measure — pick a lighter grey' };
    return { tone: 'warn', text: 'Click inside the photo' };
  }
  if (kq.canhBao.includes('mau-dam')) {
    return { tone: 'warn', text: 'That spot has a clear colour (skin, fabric) — the whole photo shifted to turn it grey. ⌘Z to undo' };
  }
  if (kq.canhBao.includes('cham-tran')) {
    return { tone: 'warn', text: 'The cast is stronger than the sliders reach — set to the limit, the spot is not fully neutral' };
  }
  return null;
}

/** Thanh dưới tiêu đề: cỡ ô khi đang cầm, cảnh báo của lần chấm gần nhất (kể cả sau khi nhả). */
export function OngHutWbBar({ disabled }: { disabled?: boolean }) {
  const t = useT();
  const on = useToolStore((x) => x.wbPick);
  const size = useToolStore((x) => x.wbPickSize);
  const setSize = useToolStore((x) => x.setWbPickSize);
  const busy = useToolStore((x) => x.wbPickBusy);
  const note = useToolStore((x) => x.wbPickNote);
  const setNote = useToolStore((x) => x.setWbPickNote);
  const photoId = useStore((x) => x.photoId);

  /* Lời nhắn thuộc về ẢNH đã chấm — đổi ảnh là bỏ, không để một cảnh báo của tấm trước đứng dưới
     hai thanh của tấm này. */
  React.useEffect(() => {
    if (note && note.photoId !== photoId) setNote(null);
  }, [note, photoId, setNote]);

  const loi = note && note.photoId === photoId ? loiOngHut(note) : null;
  if (!on && !loi) return null;

  return (
    <div className="flex flex-col gap-2">
      {on ? (
        <div className="flex items-center gap-2 rounded-control bg-sunken px-2 py-1.5">
          <SegmentedControl
            size="sm"
            value={size}
            onChange={setSize}
            options={CO.map((c) => ({ value: c.value, label: t(c.label), title: t(c.title), disabled }))}
          />
          <span className="min-w-0 flex-1 truncate text-caption text-ink-soft" aria-live="polite">
            {busy ? t('Measuring…') : t('Click a neutral area')}
          </span>
        </div>
      ) : null}
      {loi ? (
        <Callout
          tone={loi.tone}
          size="sm"
          actions={(
            <IconButton variant="ghost" size="sm" aria-label={t('Dismiss this message')} onClick={() => setNote(null)}>
              <X />
            </IconButton>
          )}
        >
          {t(loi.text)}
        </Callout>
      ) : null}
    </div>
  );
}
