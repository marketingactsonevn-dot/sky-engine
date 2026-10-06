/**
 * CHỌN HỒ SƠ ICC ĐÍCH (HM-RT-35 / W06) — MỘT khối dùng ở HAI chỗ với HAI state riêng:
 *   · hàng «Xem thử in» cuối tab Màu (`panels/SoftProofHang.tsx`) — hồ sơ để MÔ PHỎNG trên màn;
 *   · hộp Xuất album (`album/AlbumExportDialog.tsx`) — hồ sơ ĐÍCH mà trang PDF được chuyển sang.
 * Khối này không giữ state nào của riêng nó ngoài lượt chọn đang chạy + câu lỗi: người gọi sở hữu hồ sơ/ý đồ/bù đen.
 *
 * Chọn file ⇒ engine KIỂM (`POST /icc/profile`) trước khi nhận: hồ sơ Lab/XYZ, device link, file rác bị từ chối với câu
 * của engine — không có chuyện nhận một hồ sơ rồi mới hỏng lúc xuất. Trình duyệt dev không đưa được `.icc` qua route
 * nhập ảnh ⇒ nút MỜ kèm lý do (cùng câu với hàng chọn file LUT).
 */
import React from 'react';
import { X } from 'lucide-react';

import { Button, IconButton, Select } from './ui';
import { useT } from '../lib/i18n';
import { iccProfile, type IccHoSo, type IccYDo } from '../lib/api';
import { canPickOnePath, pickOnePath } from '../lib/pick';

const DUOI = ['icc', 'icm'];

export interface IccHoSoChonProps {
  hoSo: IccHoSo | null;
  yDo: IccYDo;
  bpc: boolean;
  onHoSo(h: IccHoSo | null): void;
  onYDo(y: IccYDo): void;
  onBpc(on: boolean): void;
  disabled?: boolean;
  /** Tiền tố `data-*`/id để hai chỗ dùng không đụng nhau. */
  ten: string;
}

export function IccHoSoChon({ hoSo, yDo, bpc, onHoSo, onYDo, onBpc, disabled, ten }: IccHoSoChonProps) {
  const t = useT();
  const [dang, setDang] = React.useState(false);
  const [loi, setLoi] = React.useState<string | null>(null);
  const chan = canPickOnePath(DUOI)
    ? null
    : t("Desktop build only — the engine's import route takes images, not .{ext} files", { ext: 'icc' });

  const chon = async () => {
    if (chan || dang) return;
    setLoi(null);
    setDang(true);
    try {
      const p = await pickOnePath(t('ICC profile'), DUOI);
      if (!p) return;
      const kq = await iccProfile(p);
      onHoSo(kq.hoSo);
    } catch (e) {
      setLoi(e instanceof Error ? e.message : String(e));
    } finally {
      setDang(false);
    }
  };

  const khoa = Boolean(disabled) || dang;
  return (
    <div className="flex w-full flex-col gap-1.5" data-icc-chon={ten}>
      <div className="flex min-w-0 items-center gap-1.5">
        <span
          className="min-w-0 grow truncate text-mono-sm text-ink"
          title={hoSo ? `${hoSo.ten} — ${hoSo.path}` : undefined}
          data-icc-ten=""
        >
          {hoSo ? `${hoSo.ten} · ${hoSo.kenh}` : t('No profile chosen')}
        </span>
        {hoSo ? (
          <IconButton variant="ghost" size="sm" aria-label={t('Remove this profile')} disabled={khoa}
            onClick={() => onHoSo(null)} data-icc-bo="">
            <X />
          </IconButton>
        ) : null}
        <Button size="sm" variant="secondary" className="shrink-0 px-3" disabled={khoa || chan !== null}
          title={chan ?? t('Choose the .icc or .icm file your print lab sent')} onClick={() => void chon()}
          data-icc-nut="">
          {t('Choose…')}
        </Button>
      </div>
      <div className="flex min-w-0 items-center gap-1.5">
        <Select
          size="sm"
          aria-label={t('Rendering intent')}
          value={yDo}
          disabled={khoa || !hoSo}
          onChange={(e) => onYDo(e.target.value === 'perceptual' ? 'perceptual' : 'relative')}
          wrapperClassName="min-w-0 grow"
          data-icc-y-do=""
        >
          <option value="relative">{t('Relative colorimetric')}</option>
          <option value="perceptual">{t('Perceptual')}</option>
        </Select>
        <label className="flex shrink-0 items-center gap-1.5 text-label-xs text-ink-soft"
          title={t('Black point compensation: keeps shadow detail when the paper’s black is lighter than the screen’s')}>
          <input type="checkbox" checked={bpc} disabled={khoa || !hoSo} onChange={(e) => onBpc(e.target.checked)}
            data-icc-bpc="" />
          {t('Black point compensation')}
        </label>
      </div>
      {loi ? <div className="text-caption text-danger" role="alert" data-icc-loi="">{loi}</div> : null}
    </div>
  );
}
