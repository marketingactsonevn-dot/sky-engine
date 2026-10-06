import { Field, Select, Slider, SettingRow } from './ui';
import { MAT_NA_MAC_DINH, matNaCuaClip } from '../core/matNa';
import type { MatNa, HinhMatNa } from '../core/matNa';
import { useT } from '../../lib/i18n';

export function BangMatNaLop({ value, onChange }: { value?: MatNa; onChange: (m: MatNa | undefined) => void }) {
  const t = useT();
  const mask = matNaCuaClip(value);
  const ghi = (patch: Partial<MatNa>) => onChange({ ...(mask ?? MAT_NA_MAC_DINH), ...patch });
  return <>
    <Field label={t('Mask')}>
      <Select size="sm" aria-label={t('Mask')} data-overlay-mask value={mask?.hinh ?? ''}
        onChange={(e) => e.target.value ? ghi({ hinh: e.target.value as HinhMatNa }) : onChange(undefined)}>
        <option value="">{t('None')}</option>
        <option value="elip">{t('Ellipse')}</option>
        <option value="chuNhat">{t('Rectangle')}</option>
        <option value="boGoc">{t('Rounded')}</option>
        <option value="tuyenTinh">{t('Split')}</option>
      </Select>
    </Field>
    {mask ? <>
      <Slider label={t('Position X')} value={mask.x * 100} onChange={(v) => ghi({ x: v / 100 })} />
      {mask.hinh !== 'tuyenTinh' ? <>
        <Slider label={t('Position Y')} value={mask.y * 100} onChange={(v) => ghi({ y: v / 100 })} />
        <Slider label={t('Width')} min={1} value={mask.rong * 100} onChange={(v) => ghi({ rong: v / 100 })} />
        <Slider label={t('Height')} min={1} value={mask.cao * 100} onChange={(v) => ghi({ cao: v / 100 })} />
      </> : null}
      {mask.hinh === 'boGoc' ? <Slider label={t('Corner')} value={(mask.boGoc ?? 0.25) * 100} onChange={(v) => ghi({ boGoc: v / 100 })} /> : null}
      <Slider label={t('Feather')} max={50} value={mask.feather * 100} onChange={(v) => ghi({ feather: v / 100 })} />
      <SettingRow label={t('Invert')} on={mask.dao === true} onToggle={() => ghi({ dao: !mask.dao })} />
    </> : null}
  </>;
}
