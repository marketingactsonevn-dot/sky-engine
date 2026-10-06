/**
 * HỘP «CHÉP CHỈNH SỬA» — ⌘⇧C (RT-09 + UX-07, 22/08).
 *
 * Thợ chỉnh xong MỘT tấm, chọn những tab muốn mang đi, bấm Chép; rồi chọn 50 tấm cùng ánh sáng
 * trên dải phim và ⌘⇧V. Trước hộp này, đường duy nhất là lưu ~7 preset theo tab rồi áp 7 lần.
 *
 * Mỗi hàng là một tab có tham số (`COPYABLE_SECTIONS`), kèm dòng phụ «{n} đã đổi» — số trường
 * đang khác mặc định — để thấy tab nào thật sự mang chỉnh sửa; tab chưa đụng gì thì tắt sẵn
 * và nói rõ «chưa chỉnh», vì chép một tab đang ở mặc định là ĐẶT LẠI tab đó trên 50 tấm kia
 * (applySectionValues ghi trọn tab, không vá một phần — đó là hợp đồng của preset, và là lý
 * do hàng này phải nói ra thay vì giấu).
 *
 * Nét vẽ (heal/liquify/spots) và tinh chỉnh per-face của Makeup KHÔNG bao giờ đi theo — luật
 * G2 + §C-3 đã nằm trong `SECTION_SCOPE`; dòng chú dưới danh sách nói điều đó cho người dùng.
 *
 * Khuôn modal: `DialogShell` — vỏ CHUNG của cả app từ 05/09 (scrim bg-ink/30 không blur, đầu/chân
 * ghim, thân cuộn, Escape, bấm-scrim-đóng, tiêu điểm vào-ra, portal). Trước đó hộp này tự dựng
 * `fixed inset-0` + `<Card padding="lg">` chép tay từ NewDocumentDialog, và đó chính là cách mười
 * hộp của app trôi mỗi cái một lề. `aria-modal` của vỏ vẫn là cái khiến bảng phím toàn app nhả
 * phím khi hộp đang mở (cửa chặn 2 của useShortcuts).
 *
 * «KHI DÁN» (HM-RT-15): rãnh hai đoạn «Gán giá trị | Cộng thêm» dưới danh sách tab — cách dán
 * MẶC ĐỊNH của bảng chép (⌘⇧V, chip «Dán cho n»). Mặc định «Gán» = hành vi cũ. Chọn «Cộng thêm» thì
 * hộp bày NGAY phần chênh sẽ cộng («Exposure +0,30 · Temp +12 · 1 mục gán») — nhầm cộng với gán là
 * sai cả lô, nên bản xem trước đứng ở đúng chỗ người ta bấm, không nằm trong một tooltip. Menu chuột
 * phải dải phim vẫn cho chọn tường minh từng lần dán.
 */
import React from 'react';
import { ClipboardCopy } from 'lucide-react';
import { useT } from '../lib/i18n';
import { COPYABLE_SECTIONS, DEFAULT_COPY_SECTIONS, sectionChangedCount, snapshotEdits } from '../lib/editClipboard';
import type { CheDoDan } from '../lib/danCong';
import type { RetouchParams, SectionId } from '../lib/types';
import { Button, DialogShell, SegmentedControl, Switch, Toolbar } from './ui';
import { DongTomTatCong } from './TomTatCong';
import { cn } from './ui/cn';

/** Cùng chữ với `RAIL_SECTIONS` bên Rail.tsx — để hộp này gọi tab đúng tên mắt đang thấy. */
const SECTION_TITLE: Record<SectionId, string> = {
  color: 'Color Adjustments',
  portrait: 'Portrait Retouching',
  reshape: 'Facial Reshape',
  lut: 'Color LUT',
  makeup: 'Makeup',
  bg: 'Background Adjustments',
  crop: 'Crop & Rotate',
  design: 'Design',
  ai: 'AI',
};

export interface CopyEditsDialogProps {
  open: boolean;
  onClose: () => void;
  /** Tham số của ảnh đang mở — `null` khi không có ảnh (hộp vẫn vẽ, nút Chép tắt). */
  params: RetouchParams | null;
  /** Tên ảnh nguồn, chỉ để hiện ở tiêu đề. */
  sourceName: string | null;
  /** `cheDo` = cách dán mặc định của bảng chép (HM-RT-15). */
  onCopy: (sections: SectionId[], cheDo: CheDoDan) => void;
}

export function CopyEditsDialog({ open, onClose, params, sourceName, onCopy }: CopyEditsDialogProps) {
  const t = useT();
  const [picked, setPicked] = React.useState<Set<SectionId>>(() => new Set(DEFAULT_COPY_SECTIONS));
  /* Không nhớ qua lần mở, cùng lẽ với `picked`: mỗi lần mở bắt đầu từ «Gán» — chế độ an toàn, trùng
     hành vi cũ. Cộng thêm là lựa chọn người dùng phải nói ra MỖI lần. */
  const [cheDo, setCheDo] = React.useState<CheDoDan>('gan');

  /* Mỗi lần MỞ: bật sẵn những tab mặc định MÀ CÓ chỉnh sửa; tab ở mặc định thì tắt (xem đầu file).
     Không nhớ lựa chọn lần trước — ảnh khác, chỉnh sửa khác, tập tab có nghĩa cũng khác. */
  const counts = React.useMemo(() => {
    const out = {} as Record<SectionId, number>;
    for (const s of COPYABLE_SECTIONS) out[s] = params ? sectionChangedCount(params, s) : 0;
    return out;
  }, [params]);
  React.useEffect(() => {
    if (!open) return;
    setPicked(new Set(DEFAULT_COPY_SECTIONS.filter((s) => counts[s] > 0)));
  }, [open, counts]);
  React.useEffect(() => {
    if (open) setCheDo('gan');
  }, [open]);

  /* KHÔNG còn handler Escape ở đây: `DialogShell` nghe ở pha CAPTURE trên `document` và
     `stopPropagation` — một bản chép ở tầng này chỉ là mã chết bị vỏ che khuất. */

  if (!open) return null;

  const toggle = (s: SectionId) =>
    setPicked((cur) => {
      const next = new Set(cur);
      if (next.has(s)) next.delete(s);
      else next.add(s);
      return next;
    });
  const list = COPYABLE_SECTIONS.filter((s) => picked.has(s));
  const canCopy = params !== null && list.length > 0;
  /* Bản xem trước chỉ dựng khi đang ở «Cộng thêm» — chụp các tab đang bật y như nút Chép sẽ chụp. */
  const banNhap = cheDo === 'cong' && params ? snapshotEdits(params, list, sourceName ?? '') : null;

  return (
    <DialogShell
      title={t('Copy edits')}
      onClose={onClose}
      closeLabel={t('Close')}
      width="md"
      footer={
        <Toolbar className="justify-end">
          <Button onClick={onClose}>{t('Cancel')}</Button>
          <Button
            variant="primary"
            icon={<ClipboardCopy />}
            disabled={!canCopy}
            onClick={() => {
              onCopy(list, cheDo);
              onClose();
            }}
          >
            {t('Copy {n} tabs', { n: list.length })}
          </Button>
        </Toolbar>
      }
    >
      <p className="text-caption text-ink-soft">
        {sourceName
          ? t('Pick the tabs to copy from {name}. Paste onto the selected photos with ⌘⇧V.', { name: sourceName })
          : t('Open a photo first — there is nothing to copy.')}
      </p>

      {/* Danh sách tab: khe 2px giữa hàng (không 4px như bản cũ) — chín hàng liền mạch đọc như MỘT
          bảng chọn, và hộp thấp đi 24px. `min-h-0` nối chuỗi flex tới trần của vỏ nên danh sách
          cuộn trong chính nó khi cửa sổ thấp. */}
      <div className="flex min-h-0 flex-col gap-0.5 overflow-y-auto">
        {COPYABLE_SECTIONS.map((s) => {
          const n = counts[s];
          const on = picked.has(s);
          return (
            <button
              key={s}
              type="button"
              onClick={() => toggle(s)}
              aria-pressed={on}
              disabled={params === null}
              className={cn(
                'flex items-center justify-between gap-3 rounded-control px-3 py-1.5 text-left transition-colors hover:bg-sunken',
                on ? 'bg-sunken' : undefined,
              )}
            >
              <span className="flex min-w-0 flex-col">
                <span className="truncate text-body-md text-ink">{t(SECTION_TITLE[s])}</span>
                <span className="text-caption text-ink-soft">
                  {n > 0 ? t('{n} changed', { n }) : t('At defaults — pasting resets this tab')}
                </span>
              </span>
              <Switch name="" on={on} />
            </button>
          );
        })}
      </div>

      <p className="text-caption text-ink-soft">
        {t('Heal, liquify and background spot strokes, and per-face makeup tweaks never travel — they belong to one photo.')}
      </p>

      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between gap-3">
          <span className="text-body text-ink">{t('When pasting')}</span>
          <SegmentedControl<CheDoDan>
            size="sm"
            aria-label={t('When pasting')}
            value={cheDo}
            onChange={setCheDo}
            options={[
              { value: 'gan', label: t('Set values'), title: t('Every photo gets exactly these slider values') },
              { value: 'cong', label: t('Add on top'), title: t('Each photo keeps its own edits; the change from default is added and clamped') },
            ]}
          />
        </div>
        <p className="text-caption text-ink-soft">
          {cheDo === 'cong'
            ? t('Sliders add the difference from default to what each photo already has, clamped to the slider range. Switches, colours, curves and LUTs are set only where this photo changed them.')
            : t('Pasting replaces the chosen tabs with exactly these values.')}
        </p>
        {banNhap ? <DongTomTatCong clip={banNhap} /> : null}
      </div>
    </DialogShell>
  );
}
