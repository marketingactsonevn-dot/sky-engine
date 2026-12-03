import { Button, Field, Select, Slider, SettingRow } from './ui';
import { MAT_NA_MAC_DINH, matNaCuaClip } from '../core/matNa';
import type { MatNa, HinhMatNa } from '../core/matNa';
import { diemTuHinh, hopBaoTuDo } from '../core/matNaTuDo';
import { useT } from '../../lib/i18n';

export function BangMatNaLop({ value, onChange }: { value?: MatNa; onChange: (m: MatNa | undefined) => void }) {
  const t = useT();
  const mask = matNaCuaClip(value);
  const ghi = (patch: Partial<MatNa>) => onChange({ ...(mask ?? MAT_NA_MAC_DINH), ...patch });
  const doiHinh = (hinh: string) => {
    if (!hinh) { onChange(undefined); return; }
    const goc = mask ?? MAT_NA_MAC_DINH;
    if (hinh === 'tuDo') {
      const diem = goc.hinh === 'tuDo' && goc.diem?.length ? goc.diem : diemTuHinh(goc);
      onChange({ ...goc, hinh: 'tuDo', diem });
      return;
    }
    const hop = goc.hinh === 'tuDo' && goc.diem?.length ? hopBaoTuDo(goc.diem) : {};
    onChange({ ...goc, ...hop, hinh: hinh as HinhMatNa, diem: undefined });
  };
  const dichTuDo = (dx: number, dy: number) => {
    if (!mask?.diem?.length) return;
    const diem = mask.diem.map((p) => ({ ...p, x: p.x + dx, y: p.y + dy }));
    onChange({ ...mask, ...hopBaoTuDo(diem), diem });
  };
  const coTuDo = (sx: number, sy: number) => {
    if (!mask?.diem?.length) return;
    const cx = mask.x, cy = mask.y;
    const diem = mask.diem.map((p) => ({
      x: cx + (p.x - cx) * sx,
      y: cy + (p.y - cy) * sy,
      ...(p.vaoX !== undefined ? { vaoX: p.vaoX * sx } : {}),
      ...(p.vaoY !== undefined ? { vaoY: p.vaoY * sy } : {}),
      ...(p.raX !== undefined ? { raX: p.raX * sx } : {}),
      ...(p.raY !== undefined ? { raY: p.raY * sy } : {}),
    }));
    onChange({ ...mask, ...hopBaoTuDo(diem), diem });
  };
  return <>
    <Field label={t('Mask')}>
      <Select size="sm" aria-label={t('Mask')} data-overlay-mask value={mask?.hinh ?? ''}
        onChange={(e) => doiHinh(e.target.value)}>
        <option value="">{t('None')}</option>
        <option value="elip">{t('Ellipse')}</option>
        <option value="chuNhat">{t('Rectangle')}</option>
        <option value="boGoc">{t('Rounded')}</option>
        <option value="tuyenTinh">{t('Split')}</option>
        <option value="tuDo">{t('Freeform')}</option>
      </Select>
    </Field>
    {mask ? <>
      {mask.hinh === 'tuDo' ? (
        <div className="flex flex-wrap gap-1">
          {(['elip', 'chuNhat', 'tuyenTinh'] as const).map((h) => (
            <Button
              key={h}
              size="sm"
              variant="secondary"
              onClick={() => onChange({ ...mask, diem: diemTuHinh({ hinh: h, x: mask.x, y: mask.y, rong: mask.rong, cao: mask.cao }) })}
            >
              {h === 'elip' ? t('Ellipse') : h === 'chuNhat' ? t('Rectangle') : t('Split')}
            </Button>
          ))}
        </div>
      ) : null}
      <Slider
        label={t('Position X')}
        value={mask.x * 100}
        onChange={(v) => (mask.hinh === 'tuDo' ? dichTuDo(v / 100 - mask.x, 0) : ghi({ x: v / 100 }))}
      />
      {mask.hinh !== 'tuyenTinh' ? <>
        <Slider
          label={t('Position Y')}
          value={mask.y * 100}
          onChange={(v) => (mask.hinh === 'tuDo' ? dichTuDo(0, v / 100 - mask.y) : ghi({ y: v / 100 }))}
        />
        <Slider
          label={t('Width')}
          min={1}
          value={mask.rong * 100}
          onChange={(v) => (mask.hinh === 'tuDo' && mask.rong > 0 ? coTuDo(v / 100 / mask.rong, 1) : ghi({ rong: v / 100 }))}
        />
        <Slider
          label={t('Height')}
          min={1}
          value={mask.cao * 100}
          onChange={(v) => (mask.hinh === 'tuDo' && mask.cao > 0 ? coTuDo(1, v / 100 / mask.cao) : ghi({ cao: v / 100 }))}
        />
      </> : null}
      {mask.hinh === 'boGoc' ? <Slider label={t('Corner')} value={(mask.boGoc ?? 0.25) * 100} onChange={(v) => ghi({ boGoc: v / 100 })} /> : null}
      <Slider label={t('Feather')} max={50} value={mask.feather * 100} onChange={(v) => ghi({ feather: v / 100 })} />
      <SettingRow label={t('Invert')} on={mask.dao === true} onToggle={() => ghi({ dao: !mask.dao })} />
    </> : null}
  </>;
}
