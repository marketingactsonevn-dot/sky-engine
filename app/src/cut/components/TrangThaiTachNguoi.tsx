/**
 * TRẠNG THÁI MẶT NẠ «NGƯỜI» trong nhóm Mặt nạ của bảng clip (HM-AI-27).
 *
 * Một dòng nói đúng chuyện đang xảy ra — không nút giả, không im lặng:
 *   · đang tách       ⇒ «Đang tách người… 42 %» + nút Dừng;
 *   · hỏng / đã dừng  ⇒ câu lý do (engine cũ ⇒ «cần engine mới hơn») + nút Thử lại;
 *   · đã có chuỗi phủ đoạn clip ⇒ một câu cách dùng;
 *   · chưa có gì (bản web, engine chưa trả lời) ⇒ câu chờ.
 * Việc thật do `useTachNguoiTuDong` (mount ở `CutWorkspace`) làm; ở đây chỉ ĐỌC sổ `store/tachNguoi.ts`.
 */
import { RotateCcw, Square } from 'lucide-react';

import { Button } from '../../components/ui';
import { useT } from '../../lib/i18n';
import type { MatNa } from '../core/matNa';
import { phuDoan } from '../core/matNaNguoi';
import { dungTachNguoi, thuLaiTachNguoi, useTachNguoi } from '../store/tachNguoi';
import type { VideoSegment } from '../types';

export function TrangThaiTachNguoi({ clip, matNa }: { clip: Pick<VideoSegment, 'id' | 'startTime' | 'endTime'>; matNa: MatNa }) {
  const t = useT();
  const muc = useTachNguoi((s) => s.muc[clip.id]);
  const phu = matNa.chuoi ? phuDoan(matNa.chuoi, clip.startTime, clip.endTime) : false;

  if (muc?.pha === 'dang') {
    const pt = muc.tong > 0 ? Math.min(100, Math.round((100 * muc.xong) / muc.tong)) : 0;
    return (
      <div className="flex items-center justify-between gap-2" data-clip-matna-nguoi="dang">
        <span className="min-w-0 text-caption text-ink-soft" role="status">
          {t('Finding the person… {percent}%', { percent: String(pt) })}
        </span>
        <Button size="sm" variant="ghost" icon={<Square />} className="shrink-0" onClick={() => dungTachNguoi(clip.id)}>
          {t('Stop')}
        </Button>
      </div>
    );
  }
  if (muc?.pha === 'loi') {
    const cau =
      muc.loi === 'dung'
        ? t('Stopped. The mask stays off until the person is found.')
        : muc.loi === 'khongCoCo'
          ? t('This engine cannot find people in video yet — update the engine.')
          : muc.loi === 'khongGoiDuoc'
            ? t('The engine is not answering, so the person could not be found.')
            : t('Could not find the person: {error}', { error: muc.loi ?? '' });
    return (
      <div className="flex items-center justify-between gap-2" data-clip-matna-nguoi="loi">
        <span className="min-w-0 text-caption text-ink-soft" role="status">{cau}</span>
        <Button size="sm" variant="secondary" icon={<RotateCcw />} className="shrink-0" onClick={() => thuLaiTachNguoi(clip.id)}>
          {t('Try again')}
        </Button>
      </div>
    );
  }
  if (matNa.chuoi && phu) {
    return (
      <p className="text-caption text-ink-soft" data-clip-matna-nguoi="xong">
        {t('The person is found in every frame (10 times a second) — the rest goes black. Invert blacks out the person instead.')}
      </p>
    );
  }
  return (
    <p className="text-caption text-ink-soft" data-clip-matna-nguoi="cho">
      {t('Waiting for the engine to find the person in this clip…')}
    </p>
  );
}
