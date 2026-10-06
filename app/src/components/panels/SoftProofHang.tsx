/**
 * HÀNG «XEM THỬ IN» (soft-proof, HM-RT-35 / W06) — cuối tab Màu, sau Vignette. Chỉ mọc khi engine khai cờ `iccDich`.
 *
 * Hồ sơ ở đây là hồ sơ MÔ PHỎNG trên màn (`useSoftProof`), KHÔNG phải hồ sơ đích của file album — hộp Xuất album có
 * ô chọn riêng. Bật/tắt không đổi công thức, không vào undo, không vào bản xuất (gate `check:retouch:album:icc` ghim).
 * Lớp ảnh mô phỏng vẽ ở `SoftProofOverlay` trên Viewer (chế độ Sau, tab Màu).
 */
import React from 'react';

import { Callout, Divider, Switch } from '../ui';
import { cn } from '../ui/cn';
import { IccHoSoChon } from '../IccHoSoChon';
import { useT } from '../../lib/i18n';
import { useSoftProof } from '../../store/softProof';
import { useStore } from '../../store/useStore';

/** Cờ `/health.features` của hai route `/icc/*` + khoá `icc` của `/album/pdf`. */
export const ICC_FEATURE = 'iccDich';

function CongTac({ ten, on, disabled, onClick, data }: {
  ten: string; on: boolean; disabled: boolean; onClick(): void; data: string;
}) {
  return (
    <button type="button" role="switch" aria-checked={on} disabled={disabled} onClick={onClick}
      className={cn('flex min-h-control-sm items-center justify-between gap-2 rounded-control text-left',
        'disabled:cursor-not-allowed disabled:opacity-50')}
      {...{ [data]: '' }}>
      <span className="text-body text-ink">{ten}</span>
      <Switch name="" on={on} />
    </button>
  );
}

export const SoftProofHang = React.memo(function SoftProofHang({ disabled }: { disabled?: boolean }) {
  const t = useT();
  const coRoute = useStore((s) => (s.health?.features ?? []).includes(ICC_FEATURE));
  const sp = useSoftProof();
  if (!coRoute) return null;
  const khoa = Boolean(disabled);

  return (
    <>
    <Divider />
    <div className="flex w-full flex-col gap-1.5" data-soft-proof-hang="">
      <div className="text-label-xs text-ink-soft uppercase"
        title={t('Shows on screen how this photo will print with your lab’s ICC profile. It is a simulation only: the recipe and every export stay exactly as they are. Paper white is not simulated.')}>
        {t('Print soft proof')}
      </div>
      <IccHoSoChon ten="xem-thu" hoSo={sp.hoSo} yDo={sp.yDo} bpc={sp.bpc} disabled={khoa}
        onHoSo={sp.datHoSo} onYDo={sp.datYDo} onBpc={sp.datBpc} />
      <CongTac ten={t('Soft proof')} on={sp.bat} disabled={khoa || !sp.hoSo} onClick={() => sp.datBat(!sp.bat)}
        data="data-soft-proof-bat" />
      <CongTac ten={t('Gamut warning')} on={sp.gamut} disabled={khoa || !sp.hoSo || !sp.bat}
        onClick={() => sp.datGamut(!sp.gamut)} data="data-soft-proof-gamut-bat" />
      {sp.bat && sp.tiLeNgoai !== null ? (
        <div className="text-caption text-ink-soft tabular-nums" data-soft-proof-ti-le="">
          {t('{pct}% of the photo is outside what this profile can print', {
            pct: (Math.round(sp.tiLeNgoai * 1000) / 10).toString(),
          })}
        </div>
      ) : null}
      {sp.bat && sp.loi ? (
        <Callout tone="warn" size="sm"><span data-soft-proof-loi="">{sp.loi}</span></Callout>
      ) : null}
    </div>
    </>
  );
});
