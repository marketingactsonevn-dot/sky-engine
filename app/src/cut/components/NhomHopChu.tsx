/**
 * NHÓM «HỘP CHỮ» CỦA INSPECTOR LỚP CHỮ — kiểu studio dựng sẵn · xuống dòng theo hộp · tự co (HM-FC-19 +
 * HM-AI-19).
 *
 * Ba hàng, trên xuống:
 *   · «Kiểu có sẵn» — `Select` năm kiểu (`core/presetChu.ts`); chọn là ÁP (ghi đè đủ bộ trường, một bước
 *     hoàn tác) rồi ô tự về «Chọn kiểu…» — kiểu không phải trạng thái của lớp, nó là một cú bấm.
 *   · «Xuống dòng theo hộp» — công tắc. Bật ⇒ hộp rộng đúng dòng dài nhất lúc ấy (không nhảy hình); thanh
 *     «Bề rộng hộp» và hai tay nắm mép trái/phải trên khung xem đổi nó.
 *   · «Tự co cho vừa» — Tắt · 1 · 2 · 3 dòng (chỉ khi có hộp).
 * Chữ vẫn tràn dù đã co tới cỡ nhỏ nhất (một từ dài hơn cả hộp) ⇒ một dòng chữ nhỏ nói ra, không chặn.
 *
 * `data-overlay-nhom="hopchu"` · `data-hopchu-kieu` · `data-hopchu-bat` · `data-hopchu-rong` ·
 * `data-hopchu-tuco` · `data-hopchu-tran` là hợp đồng với gate `check:cut:chuhop`.
 */
import React from 'react';
import { WrapText } from 'lucide-react';
import { Field, SectionLabel, SegmentedControl, Select, SettingRow, Slider, Switch } from './ui';
import { useStore } from '../store/useStore';
import { useT } from '../../lib/i18n';
import { HOP_RONG_MIN, TU_CO_SO_DONG, hopRongCua, tuCoCua } from '../core/chuHop';
import { PRESET_CHU, banVaPresetChu } from '../core/presetChu';
import { boTriChuStage, hopRongKhiBat } from './overlayStage';
import type { OverlayItem } from '../types';

const LOP_NHOM = 'flex flex-col gap-2 rounded-card bg-sunken p-3';
const LOP_TIEU_DE_NHOM = 'text-body-md text-ink';
const LOP_HANG_TREN_NEN_CHIM = 'hover:bg-surface';

type LuaChonTuCo = 'tat' | '1' | '2' | '3';

export const NhomHopChu: React.FC<{
  overlay: OverlayItem;
  /** Rộng/cao khung dự án — đổi «phần bề ngang» của kiểu dựng sẵn ra px@720 và đặt trần thanh bề rộng. */
  tiLeKhung: number;
}> = ({ overlay, tiLeKhung }) => {
  const t = useT();
  const updateOverlay = useStore((s) => s.updateOverlay);
  if (overlay.type !== 'text') return null;

  const hop = hopRongCua(overlay.hopRong);
  const tuCo = tuCoCua(overlay.tuCo);
  const boTri = boTriChuStage(overlay);
  const beNgangKhung = Math.round(720 * (tiLeKhung > 0 ? tiLeKhung : 16 / 9));
  const tranThanh = Math.max(beNgangKhung, hop ?? 0);

  const batTat = () =>
    updateOverlay(
      overlay.id,
      hop === null ? { hopRong: hopRongKhiBat(overlay) } : { hopRong: undefined, tuCo: undefined },
    );
  const nutBat = (
    <button
      type="button"
      onClick={batTat}
      aria-pressed={hop !== null}
      aria-label={t('Wrap in a box')}
      data-hopchu-bat
      className="inline-flex rounded-control"
    >
      <Switch name="" on={hop !== null} />
    </button>
  );

  return (
    <section className={LOP_NHOM} data-overlay-nhom="hopchu">
      <SectionLabel
        className={LOP_TIEU_DE_NHOM}
        icon={<WrapText />}
        info={t('Lines break between words inside a set width, so a long name wraps or shrinks instead of running off the frame. Drag the left or right handle on the picture to change the width.')}
      >
        {t('Text box')}
      </SectionLabel>
      <Field label={t('Studio style')} htmlFor="overlay-hopchu-kieu">
        <Select
          id="overlay-hopchu-kieu"
          size="sm"
          aria-label={t('Studio style')}
          data-hopchu-kieu
          value=""
          onChange={(e) => {
            const p = PRESET_CHU.find((x) => x.id === e.target.value);
            if (p) updateOverlay(overlay.id, banVaPresetChu(overlay, p, tiLeKhung, t));
          }}
        >
          <option value="">{t('Choose a style…')}</option>
          {PRESET_CHU.map((p) => (
            <option key={p.id} value={p.id}>
              {t(p.nhan)}
            </option>
          ))}
        </Select>
      </Field>
      <SettingRow label={t('Wrap in a box')} className={LOP_HANG_TREN_NEN_CHIM} control={nutBat} />
      {hop !== null ? (
        <>
          <Slider
            label={t('Box width')}
            value={Math.round(hop)}
            min={HOP_RONG_MIN}
            max={tranThanh}
            format={(value) => `${value}px`}
            title={t('The width is measured on a 720-line frame, like the font size.')}
            data-hopchu-rong
            onChange={(value) => updateOverlay(overlay.id, { hopRong: value })}
          />
          <Field label={t('Shrink to fit')}>
            <SegmentedControl<LuaChonTuCo>
              size="sm"
              fullWidth
              value={tuCo === null ? 'tat' : (String(tuCo) as LuaChonTuCo)}
              data-hopchu-tuco
              options={[
                { value: 'tat', label: t('Off') },
                ...TU_CO_SO_DONG.map((n) => ({
                  value: String(n) as LuaChonTuCo,
                  label: n === 1 ? t('1 line') : t('{n} lines', { n }),
                })),
              ]}
              onChange={(v) => updateOverlay(overlay.id, { tuCo: v === 'tat' ? undefined : (Number(v) as 1 | 2 | 3) })}
            />
          </Field>
          {boTri?.tran ? (
            <p className="text-caption text-ink-soft" data-hopchu-tran>
              {tuCo === null
                ? t('A word is wider than the box. Widen the box or turn on Shrink to fit.')
                : t('Still wider than the box at the smallest size. Widen the box or allow more lines.')}
            </p>
          ) : null}
        </>
      ) : null}
    </section>
  );
};
