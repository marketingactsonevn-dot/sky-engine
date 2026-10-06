/**
 * THANH «LÀM MƯỢT NÉT» CỦA TAB THIẾT KẾ (HM-RT-30) — bút vẽ và cọ mặt nạ lớp.
 *
 * Một hàng thước (cùng `RulerRow` của mọi con số cọ trong bảng Thiết kế) đọc/ghi ĐÚNG một chỗ:
 * `lib/coMuot.ts`, theo tên công cụ. Tách thành component riêng chỉ để hai chỗ dùng không chép tay
 * cùng một cụm khoảng/định dạng/câu giải thích — hai bản chép là hai bản sẽ lệch nhau.
 *
 * 0 hiện «Tắt» chứ không «0 px»: 0 ở đây nghĩa là KHÔNG có dây (hành vi cũ), không phải một sợi
 * dây dài 0.
 */
import React from 'react';

import { datCoMuot, LAM_MUOT_MAX, useCoMuot, type CongCuMuot } from '../../lib/coMuot';
import { useT } from '../../lib/i18n';
import { RulerRow } from './DesignColorList';

export function ThanhLamMuot({ congCu }: { congCu: CongCuMuot }): React.ReactElement {
  const t = useT();
  const v = useCoMuot(congCu);
  return (
    <div
      title={t('The brush trails the pointer on a string this many screen pixels long and only moves when the string is pulled tight — hand shake shorter than that never reaches the stroke. Releasing the mouse finishes the stroke where the pointer is. 0 = off.')}
    >
      <RulerRow
        label={t('Stroke smoothing')}
        value={v}
        min={0}
        max={LAM_MUOT_MAX}
        origin={0}
        format={(n) => (n > 0 ? `${n} px` : t('Off'))}
        onChange={(n) => datCoMuot(congCu, n)}
      />
    </div>
  );
}
