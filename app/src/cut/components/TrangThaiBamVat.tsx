/**
 * DÒNG TRẠNG THÁI của mặt nạ clip «Vật (bám theo)» (HM-AI-15 ≡ HM-FC-29) — một dòng dưới dải ô hình, cùng khuôn
 * `TrangThaiTachNguoi` và CÙNG sổ `store/tachNguoi.ts`. Thêm hai trạng thái riêng của vật: ĐANG CHẤM (khung xem nhận
 * cú bấm — `components/ChamDiemVat.tsx`; nút «Bám theo» rời chế độ chấm và cho phép soi bắt đầu lượt bám) và
 * MẤT VẬT (engine báo mốc mất — nói khoảng bám được, không im lặng để phần còn lại phủ đen).
 * Việc thật do `useTachNguoiTuDong` làm; ở đây chỉ ĐỌC sổ + gọi hai hành động chấm.
 */
import { Check, MousePointerClick, RotateCcw, Square } from 'lucide-react';

import { Button } from '../../components/ui';
import { useT } from '../../lib/i18n';
import type { MatNa } from '../core/matNa';
import { phuDoan } from '../core/matNaNguoi';
import { goiYTrongClip } from '../core/matNaVat';
import type { NangLucBamVat } from '../engine/maskTracking';
import { batDauChamVat, dungTachNguoi, thuLaiTachNguoi, useTachNguoi, xongChamVat } from '../store/tachNguoi';
import type { VideoSegment } from '../types';

const giayGon = (g: number): string => `${(Math.round(Math.max(0, g) * 10) / 10).toFixed(1)} s`;

export function TrangThaiBamVat({
  clip,
  matNa,
  nangLuc,
}: {
  clip: Pick<VideoSegment, 'id' | 'startTime' | 'endTime'>;
  matNa: MatNa;
  nangLuc: NangLucBamVat;
}) {
  const t = useT();
  const muc = useTachNguoi((s) => s.muc[clip.id]);
  const dangCham = useTachNguoi((s) => s.dangCham === clip.id);
  const goiY = matNa.goiY;
  const soDuong = goiY ? goiY.nhan.filter((v) => v === 1).length : 0;
  const nutCham = (
    <Button size="sm" variant="secondary" icon={<MousePointerClick />} className="shrink-0" onClick={() => batDauChamVat(clip.id)}
      disabled={!nangLuc.san} data-clip-matna-vat-cham>
      {goiY ? t('Edit points') : t('Pick the object')}
    </Button>
  );

  if (dangCham) {
    return (
      <div className="flex items-center justify-between gap-2" data-clip-matna-vat="dangcham">
        <span className="min-w-0 text-caption text-ink-soft" role="status">
          {t('Click the object in the viewer (playhead on this clip). Option-click marks what is not the object; click a point again to remove it.')}
        </span>
        <Button size="sm" variant="primary" icon={<Check />} className="shrink-0" disabled={soDuong === 0 || !nangLuc.san}
          onClick={() => xongChamVat()} data-clip-matna-vat-bam>
          {t('Track the object')}
        </Button>
      </div>
    );
  }
  if (!nangLuc.san && nangLuc.chiTiet !== 'dangHoi') {
    return (
      <p className="text-caption text-ink-soft" data-clip-matna-vat="khongdung" role="status">
        {nangLuc.lyDo === 'thieuTrongSo'
          ? t('Object tracking needs the object-selection weights (SAM 2.1), which are not installed — download them in Config Hub › Retouch › Select region. The mask stays off.')
          : nangLuc.lyDo === 'khongCoCo'
            ? t('This engine cannot track objects yet — update the engine.')
            : t('The engine is not answering, so the object could not be tracked.')}
      </p>
    );
  }
  if (!goiY) {
    return (
      <div className="flex items-center justify-between gap-2" data-clip-matna-vat="chuacham">
        <span className="min-w-0 text-caption text-ink-soft">
          {t('Choose the object to follow: press Pick the object, then click it in the viewer.')}
        </span>
        {nutCham}
      </div>
    );
  }
  if (!goiYTrongClip(goiY, clip.startTime, clip.endTime)) {
    return (
      <div className="flex items-center justify-between gap-2" data-clip-matna-vat="ngoaiclip">
        <span className="min-w-0 text-caption text-ink-soft" role="status">
          {t('The picked frame is outside this clip now — pick the object again.')}
        </span>
        {nutCham}
      </div>
    );
  }
  if (muc?.pha === 'dang') {
    const pt = muc.tong > 0 ? Math.min(100, Math.round((100 * muc.xong) / muc.tong)) : 0;
    return (
      <div className="flex items-center justify-between gap-2" data-clip-matna-vat="dang">
        <span className="min-w-0 text-caption text-ink-soft" role="status">
          {t('Tracking the object… {percent}%', { percent: String(pt) })}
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
        ? t('Stopped. The mask stays off until the object is tracked.')
        : muc.loi === 'khongCoCo'
          ? t('This engine cannot track objects yet — update the engine.')
          : muc.loi === 'khongGoiDuoc'
            ? t('The engine is not answering, so the object could not be tracked.')
            : t('Could not track the object: {error}', { error: muc.loi ?? '' });
    return (
      <div className="flex flex-wrap items-center justify-between gap-2" data-clip-matna-vat="loi">
        <span className="min-w-0 text-caption text-ink-soft" role="status">{cau}</span>
        <span className="flex shrink-0 gap-1">
          <Button size="sm" variant="secondary" icon={<RotateCcw />} onClick={() => thuLaiTachNguoi(clip.id)}>
            {t('Try again')}
          </Button>
          {nutCham}
        </span>
      </div>
    );
  }
  const c = matNa.chuoi;
  if (c && phuDoan(c, clip.startTime, clip.endTime)) {
    const mat = c.matTu !== undefined || c.matDen !== undefined;
    const tu = c.matDen !== undefined ? c.batDau + (c.matDen + 1) / c.fps : c.batDau;
    const den = c.matTu !== undefined ? c.batDau + (c.matTu - 1) / c.fps : c.ketThuc;
    return (
      <div className="flex items-center justify-between gap-2" data-clip-matna-vat={mat ? 'mat' : 'xong'}>
        <span className="min-w-0 text-caption text-ink-soft" role={mat ? 'status' : undefined}>
          {mat
            ? t('Followed from {from} to {to} of the clip; outside that the object was lost (covered or out of frame), so those frames show no object.', {
                from: giayGon(tu - clip.startTime),
                to: giayGon(den - clip.startTime),
              })
            : t('The object is followed in every frame (10 times a second) — the rest goes black. Invert blacks out the object instead.')}
        </span>
        {nutCham}
      </div>
    );
  }
  return (
    <p className="text-caption text-ink-soft" data-clip-matna-vat="cho">
      {t('Waiting for the engine to track the object in this clip…')}
    </p>
  );
}
