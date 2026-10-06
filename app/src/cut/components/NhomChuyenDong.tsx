/**
 * NHÓM «CHUYỂN ĐỘNG» CỦA INSPECTOR LỚP PHỦ — preset Vào · Ra · Lặp (HM-FC-10).
 *
 * Ba hàng cùng một khuôn: ô chọn (`Select` — `<select>` gốc, gõ chữ đầu để nhảy) + thanh giây khi đã
 * chọn. Mỗi lựa chọn GHI MỐC vào đường cong của lớp qua `apChuyenDong` (quyết định 12 · C14) — nên kết
 * quả hiện ngay ở nút mốc hình thoi và nút «Kiểu chuyển động» cạnh từng thanh, và sửa được ở đó.
 *
 * Hai lời nhắc, cả hai là `Callout` nhỏ có nút, không hộp thoại:
 *   · lớp đổi độ dài (tỉa, gõ Ra/Vào, đổi tốc độ khác tỉ lệ) ⇒ «Áp lại» — máy không tự co giãn;
 *   · kênh preset cần mà đang mang mốc tay ⇒ nói tên kênh bị bỏ qua, và «Gỡ mốc tay rồi áp».
 * Luật và lý do: `core/chuyenDongMau.ts`.
 *
 * `data-overlay-nhom="chuyendong"` · `data-chuyendong-chon|giay="vao|ra|lap"` ·
 * `data-chuyendong-lech` · `data-chuyendong-boqua` là hợp đồng với gate `check:cut:chuyendong`.
 */
import React from 'react';
import { Wind } from 'lucide-react';
import { Button, Callout, Field, SectionLabel, Select, Slider } from './ui';
import { useStore } from '../store/useStore';
import { useT } from '../../lib/i18n';
import {
  DAI_GIAY,
  GIAY_MAC_DINH,
  dsMau,
  kenhCuaHo,
  trangThaiChuyenDong,
  type KenhMau,
  type KheChuyenDong,
} from '../core/chuyenDongMau';
import type { OverlayItem } from '../types';

const LOP_NHOM = 'flex flex-col gap-2 rounded-card bg-sunken p-3';
const LOP_TIEU_DE_NHOM = 'text-body-md text-ink';

/** Nhãn hàng · nhãn ô chọn (a11y) · nhãn thanh giây — khoá i18n tiếng Anh. Thứ tự HIỂN THỊ: Vào, Ra, Lặp. */
const HANG: ReadonlyArray<{ khe: KheChuyenDong; nhan: string; nhanChon: string; nhanGiay: string }> = [
  { khe: 'vao', nhan: 'Entrance', nhanChon: 'Entrance motion', nhanGiay: 'Motion length' },
  { khe: 'ra', nhan: 'Exit', nhanChon: 'Exit motion', nhanGiay: 'Motion length' },
  { khe: 'lap', nhan: 'Loop', nhanChon: 'Loop motion', nhanGiay: 'Cycle length' },
];

/** Giây trên nhãn: một chữ số lẻ (thang bước 0,1 s), không đuôi float. */
const chuGiay = (giay: number) => String(Math.round(giay * 10) / 10);

export const NhomChuyenDong: React.FC<{
  overlay: OverlayItem;
  /** Tên kênh như thanh của nó in (X · Y · Độ mờ · Xoay · Cỡ / Cỡ chữ) — Inspector giữ bảng ấy. */
  nhanKenh: (kenh: KenhMau) => string;
}> = ({ overlay, nhanKenh }) => {
  const t = useT();
  const apChuyenDong = useStore((s) => s.apChuyenDong);
  if (kenhCuaHo(overlay.type).length === 0) return null;
  const cd = overlay.chuyenDong;
  const trangThai = trangThaiChuyenDong(overlay);
  const ap = (khe: KheChuyenDong, ten: string, giay: number, gop = false) =>
    apChuyenDong(overlay.id, { [khe]: ten ? { ten, giay } : null }, { gop });

  return (
    <section className={LOP_NHOM} data-overlay-nhom="chuyendong">
      <SectionLabel
        className={LOP_TIEU_DE_NHOM}
        icon={<Wind />}
        info={t('Pick how the layer comes in, goes out and loops. Each pick writes keyframes into the layer, so the diamond next to each slider shows and edits them. Change the layer length, then press Reapply.')}
      >
        {t('Motion')}
      </SectionLabel>
      {HANG.map(({ khe, nhan, nhanChon, nhanGiay }) => {
        const chon = cd?.[khe];
        const [lo, hi] = DAI_GIAY[khe];
        const vong = khe === 'lap' ? trangThai?.vong : null;
        return (
          <React.Fragment key={khe}>
            <Field label={t(nhan)} htmlFor={`overlay-chuyendong-${khe}`}>
              <Select
                id={`overlay-chuyendong-${khe}`}
                size="sm"
                aria-label={t(nhanChon)}
                data-chuyendong-chon={khe}
                value={chon?.ten ?? ''}
                onChange={(e) => ap(khe, e.target.value, chon?.giay ?? GIAY_MAC_DINH[khe])}
              >
                <option value="">{t('None')}</option>
                {dsMau(khe, overlay.type).map((m) => (
                  <option key={m.id} value={m.id}>
                    {t(m.nhan)}
                  </option>
                ))}
              </Select>
            </Field>
            {chon ? (
              <Slider
                label={t(nhanGiay)}
                min={lo}
                max={hi}
                step={0.1}
                value={chon.giay}
                format={(v) => `${chuGiay(v)} s`}
                data-chuyendong-giay={khe}
                onChange={(v) => ap(khe, chon.ten, v, true)}
              />
            ) : null}
            {vong ? (
              <p className="text-caption text-ink-soft" data-chuyendong-vong={vong.soVong}>
                {t('{n} loops of {s} s', { n: vong.soVong, s: chuGiay(vong.chuKy) })}
              </p>
            ) : null}
          </React.Fragment>
        );
      })}
      {trangThai?.lechDoDai ? (
        <Callout
          size="sm"
          tone="info"
          actionsBelow
          data-chuyendong-lech
          actions={
            <Button size="sm" onClick={() => apChuyenDong(overlay.id, {})}>
              {t('Reapply')}
            </Button>
          }
        >
          {t('The layer is now {now} s long; the motion was laid out for {was} s.', {
            now: chuGiay(overlay.duration),
            was: chuGiay(cd?.dai ?? 0),
          })}
        </Callout>
      ) : null}
      {trangThai && trangThai.boQua.length > 0 ? (
        <Callout
          size="sm"
          tone="neutral"
          actionsBelow
          data-chuyendong-boqua={trangThai.boQua.join(',')}
          actions={
            <Button size="sm" onClick={() => apChuyenDong(overlay.id, {}, { ghiDe: true })}>
              {t('Clear hand keyframes and apply')}
            </Button>
          }
        >
          {t('Skipped {channels}: keyframes set by hand win over the motion preset.', {
            channels: trangThai.boQua.map(nhanKenh).join(', '),
          })}
        </Callout>
      ) : null}
    </section>
  );
};
