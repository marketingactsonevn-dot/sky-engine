/**
 * GỢI Ý LỌC ẢNH — HUY HIỆU + MỤC «GỢI Ý XEM LẠI» (HM-AI-04 · C16).
 *
 * Hai mảnh UI, đứng riêng một file để `Filmstrip.tsx`/`GridView.tsx` chỉ có một dòng móc:
 *
 *   · `GoiYBadge` — góc TRÊN-PHẢI của ô ảnh (dưới-trái là cờ Giữ/Loại, dưới-phải là ghi chú khách,
 *     trên-trái là ô chọn). Icon `ScanEye` màu `warn-ink` trên nền `surface` (luật cảnh báo: màu ở
 *     icon, không ở nền). Tooltip kể lý do. Nhận `goiY` QUA PROP (trường `FilmstripPhoto.goiY`, so
 *     tham chiếu trong `sameStripPhoto`) chứ KHÔNG tự đăng ký store như `GhiChuBadge`: 3 000 ô mỗi ô
 *     một selector là 3 000 lời gọi thêm cho MỖI lượt ghi store (60 lượt/giây khi kéo thanh trượt; đo
 *     24/09 dưới tải nặng: từ nhiễu tới +0,4 ms/lượt); qua prop thì 0 selector thêm — chỉ ô có
 *     `goiY` đổi mới vẽ lại.
 *   · `GoiYLocMuc` — mục cuối nhóm LỌC trong popover «Lọc & sắp xếp»: nút «Tìm ảnh nên xem lại»,
 *     tiến độ + Dừng, và lựa chọn lọc «Nên xem lại — N». Lựa chọn lọc CHỈ HIỆN khi đã có ảnh được
 *     chấm: chưa ai bấm thì popover y như cũ (6 lựa chọn — gate UX-11c).
 *
 * Luật 🅥2: CHỈ GỢI Ý. Không có nút nào ở đây đặt cờ Loại; câu «máy không tự loại ảnh nào» đứng
 * ngay dưới nút chấm.
 */
import React from 'react';
import { ScanEye, Square } from 'lucide-react';

import { Button } from './ui';
import { cn } from './ui/cn';
import { useT } from '../lib/i18n';
import { coGoiY, type GoiYCo, type GoiYLoc } from '../lib/goiYLoc';
import type { StripFilter } from '../lib/types';
import { useGoiYLocStore } from '../store/useGoiYLocStore';
import { useStore, type CullCounts } from '../store/useStore';

/** Cờ engine của `/health` — vắng thì cả mục bị giấu (engine cũ trả 404 cho `POST /cull`). */
export const GOI_Y_FEATURE = 'goiYLoc';

/** Tên đúng khả năng của từng cờ — viết `t('…')` thẳng để `check:i18n:keys` đọc được từng khoá. */
export function nhanGoiY(co: GoiYCo, t: (s: string) => string): string {
  switch (co) {
    case 'mat-nham':
      return t('Eyes may be closed');
    case 'mo-net':
      return t('May be out of focus');
    case 'mat-mo':
      return t('Eyes may be soft');
    case 'toi':
      return t('Face may be too dark');
    default:
      return t('Skin may be blown out');
  }
}

export function GoiYBadge({ goiY, size = 'sm' }: { goiY: GoiYLoc | undefined; size?: 'sm' | 'md' }): React.ReactElement | null {
  const t = useT();
  if (!coGoiY(goiY)) return null;
  const lyDo = t('Review hint: {reasons}', { reasons: goiY!.co.map((c) => nhanGoiY(c, t)).join(' · ') });
  const box = size === 'md' ? 'size-4 top-1.5 right-1.5' : 'size-3 top-0.5 right-0.5';
  const glyph = size === 'md' ? 'size-2.5' : 'size-2';
  return (
    <span
      role="img"
      aria-label={lyDo}
      title={lyDo}
      className={cn(
        'absolute z-10 inline-flex items-center justify-center rounded-control bg-surface text-warn-ink shadow-flat',
        box,
      )}
    >
      <ScanEye className={glyph} />
    </span>
  );
}

export function GoiYLocMuc({ counts }: { counts: CullCounts }): React.ReactElement | null {
  const t = useT();
  const coRoute = useStore((s) => (s.health?.features ?? []).includes(GOI_Y_FEATURE));
  const stripFilter = useStore((s) => s.stripFilter);
  const setStripFilter = useStore((s) => s.setStripFilter);
  const trangThai = useGoiYLocStore((s) => s.trangThai);
  const done = useGoiYLocStore((s) => s.done);
  const total = useGoiYLocStore((s) => s.total);
  const boQua = useGoiYLocStore((s) => s.boQua);
  const loi = useGoiYLocStore((s) => s.loi);
  const batDau = useGoiYLocStore((s) => s.batDau);
  const dung = useGoiYLocStore((s) => s.dung);

  if (!coRoute) return null;
  const chay = trangThai === 'chay';

  const cham = () => {
    const s = useStore.getState();
    /* Ảnh CHƯA chấm trước; mọi ảnh đã chấm rồi thì chấm lại cả thư viện (engine giữ bộ nhớ đệm theo
       đường + mtime + cỡ, nên tấm không đổi trả về ngay). */
    const chua = s.photoIds.filter((id) => !s.photos[id]?.goiY);
    void batDau(chua.length > 0 ? chua : s.photoIds);
  };

  const on = stripFilter === ('goiY' satisfies StripFilter);
  return (
    <div className="px-1 pb-1">
      <p className="px-1 pt-1 pb-1.5 text-caption tracking-caps text-ink-soft">{t('REVIEW HINTS')}</p>
      {chay ? (
        <div className="flex h-8 items-center gap-2 px-1">
          <ScanEye className="size-4 shrink-0 text-ink-soft" />
          <span className="min-w-0 flex-1 truncate text-body-md text-ink tabular-nums">
            {t('Checking {done}/{total}…', { done, total })}
          </span>
          <Button size="sm" variant="ghost" icon={<Square />} onClick={() => void dung()}>
            {t('Stop checking')}
          </Button>
        </div>
      ) : (
        <Button
          size="sm"
          variant="secondary"
          className="w-full justify-start"
          icon={<ScanEye />}
          title={t('Checks every photo for closed eyes, soft focus and bad exposure. Suggestions only — nothing is rejected automatically.')}
          onClick={cham}
        >
          {t('Find photos to review')}
        </Button>
      )}
      <p className="px-1 pt-1.5 text-caption text-ink-soft">{t('Suggestions only — nothing is rejected automatically.')}</p>
      {trangThai === 'loi' && loi ? (
        <p className="px-1 pt-1 text-caption text-warn-ink">{t('Could not check photos: {error}', { error: loi })}</p>
      ) : null}
      {boQua > 0 && !chay ? (
        <p className="px-1 pt-1 text-caption text-warn-ink">{t('{n} photos could not be read', { n: boQua })}</p>
      ) : null}
      {counts.daCham > 0 ? (
        /* Radiogroup RIÊNG nhưng cùng trường `stripFilter` với nhóm lọc ở trên — chọn nó là bỏ mọi
           lựa chọn kia (loại trừ nhau theo kiểu). Không tự đóng popover, cùng lẽ nhóm trên. */
        <div role="radiogroup" aria-label={t('Review hints')} className="pt-1">
          <button
            type="button"
            role="radio"
            aria-checked={on}
            aria-label={`${t('Needs a second look')} — ${counts.goiY}`}
            title={`${t('Needs a second look')} — ${counts.goiY}`}
            onClick={() => setStripFilter('goiY')}
            className={cn(
              'flex h-8 w-full items-center gap-2.5 rounded-control px-2 text-left text-body-md',
              'transition-colors [&>svg]:size-4 [&>svg]:shrink-0',
              on ? 'bg-brand-tint text-brand' : 'text-ink hover:bg-sunken',
            )}
          >
            <ScanEye />
            <span className="min-w-0 flex-1 truncate">{t('Needs a second look')}</span>
            <span className="shrink-0 text-mono-sm tabular-nums text-ink-soft">{counts.goiY}</span>
          </button>
        </div>
      ) : null}
    </div>
  );
}
