/**
 * Ô «SO VỚI…» cạnh bốn nút chế độ xem (HM-RT-14) — chọn thứ nằm bên TRÁI của Chia đôi / A-B: ảnh gốc
 * (mặc định, hành vi cũ), bước liền trước, hoặc một snapshot của ảnh.
 *
 * `<select>` gốc (`ui/Select`) chứ không một menu tự vẽ: gõ chữ đầu để nhảy, VoiceOver đọc đúng, popover hệ thống.
 * Chỉ hiện ở Chia đôi / A-B — GỐC và phím giữ `\` luôn là ảnh gốc như nhãn của chúng hứa, nên ở đó ô này không có
 * gì để đổi. Đổi nguồn không đổi ảnh, không vào undo: nó chỉ đổi thứ khung xem ĐẶT CẠNH ảnh đang chỉnh.
 */
import React from 'react';
import { Loader2 } from 'lucide-react';

import { Select } from '../ui';
import { useT } from '../../lib/i18n';
import type { NguonSoSanh } from '../../lib/snapshot';
import { useSoSanhStore, type KhungSoSanh } from '../../store/useSoSanhStore';

export interface ChonNguonSoSanhProps {
  khung: KhungSoSanh;
}

export function ChonNguonSoSanh({ khung }: ChonNguonSoSanhProps): React.ReactElement {
  const t = useT();
  const setNguon = useSoSanhStore((s) => s.setNguon);
  /* Giá trị HIỂN THỊ = nguồn đã chọn nếu nó còn là một lựa chọn của ảnh này; snapshot đã xoá / ảnh khác ⇒ «ảnh gốc»
     (đúng thứ đang ở trên màn). «Bước trước» luôn là một lựa chọn — chưa có bước thì dòng gợi ý nói ra. */
  const giaTri: NguonSoSanh = khung.nguonChon === 'buoc-truoc' ? 'buoc-truoc' : khung.nguon;
  const chuaCoBuoc = khung.nguonChon === 'buoc-truoc' && !khung.coBuocTruoc;
  const tieuDe = chuaCoBuoc
    ? t('No previous step yet — comparing with the original')
    : t('What the left side of SPLIT and A/B shows. ORIGINAL and holding \\ always show the original.');
  return (
    <span className="flex items-center gap-1">
      <Select
        size="sm"
        wrapperClassName="w-40"
        aria-label={t('Compare against')}
        title={tieuDe}
        value={giaTri}
        onChange={(event) => setNguon(event.target.value as NguonSoSanh)}
      >
        <option value="goc">{t('vs. original')}</option>
        <option value="buoc-truoc">{t('vs. previous step')}</option>
        {khung.snapshots.length > 0 ? (
          <optgroup label={t('Snapshots')}>
            {khung.snapshots.map((s) => (
              <option key={s.id} value={`snap:${s.id}`}>
                {t('vs. {name}', { name: s.ten })}
              </option>
            ))}
          </optgroup>
        ) : null}
      </Select>
      {khung.dangDung ? (
        <span className="flex text-ink-soft [&>svg]:size-4" role="status" title={t('Building the comparison image…')}>
          <Loader2 className="animate-spin" aria-label={t('Building the comparison image…')} />
        </span>
      ) : null}
    </span>
  );
}
