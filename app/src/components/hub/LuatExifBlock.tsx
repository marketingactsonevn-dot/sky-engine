/**
 * LUẬT «EXIF → PRESET» — tab «Mặc định» của Config Hub Retouch (HM-RT-26).
 *
 * Nơi Boss TỰ KHAI luật: «máy phụ (seri …) → preset Màu “Cân máy phụ”», «ISO ≥ 3200 → preset Chân
 * dung “Khử nhiễu”», «thư mục chứa “Ngoại cảnh” → preset Màu “Ngoài trời”». Luật chạy lúc ẢNH VÀO
 * PHIÊN (`useStore.addPhotos` → `apLuatExifKhiNhap`), chỉ cho ảnh chưa ai chỉnh, một bước undo.
 *
 * KHÔNG MỘT STATE GIÁ TRỊ NÀO Ở ĐÂY ngoài bản nháp của ô đang gõ: danh sách sống ở `useLuatExifStore`
 * (nguồn duy nhất, tự ghi localStorage), preset đọc `useStore.presets` — đúng danh sách mà nút Preset
 * của từng tab dùng. Ô chữ/ô số giữ bản nháp tại chỗ và GHI khi rời ô / Enter: ghi từng phím là
 * `1.` bị đọc thành `1` giữa lúc gõ `1.4`, và mỗi phím một lượt ghi localStorage.
 *
 * «Lấy từ ảnh đang mở» điền máy · seri · ống từ CHÍNH file đang mở (`POST /exif`) — gõ tay một seri
 * 12 chữ số là chỗ sai dễ nhất của cả tính năng, và hai thân R5m2 chỉ khác nhau ở đúng con số ấy.
 *
 * Luật ⑥ §Q10: engine không khai `exifLo` ⇒ không vẽ nút «Lấy từ ảnh», và nói một câu: luật theo máy/
 * ISO/ống sẽ không khớp (luật chỉ theo thư mục vẫn chạy, vì thư mục là đường dẫn, không cần engine).
 */
import React from 'react';
import { ArrowDown, ArrowUp, Pencil, Plus, ScanLine, Trash2 } from 'lucide-react';

import { Button, Callout, ConfirmPopover, Field, IconButton, Input, ListRow, PopoverAnchor, Select, Switch } from '../ui';
import { cn } from '../ui/cn';
import { useT } from '../../lib/i18n';
import { docExifLo } from '../../lib/api';
import { luatMoi, regexCua, type DieuKienLuat, type LuatExif } from '../../lib/luatExif';
import { SECTION_SCOPE, type SectionId } from '../../lib/types';
import { RAIL_SECTIONS } from '../Rail';
import { useStore } from '../../store/useStore';
import { useLuatExifStore } from '../../store/useLuatExifStore';

type T = ReturnType<typeof useT>;

/** Tab có thể mang preset (phạm vi tham số không rỗng), theo đúng thứ tự cột Rail. */
const TAB_CO_PRESET: readonly { id: SectionId; title: string }[] = RAIL_SECTIONS.filter(
  (s) => SECTION_SCOPE[s.id].length > 0,
).map((s) => ({ id: s.id, title: s.title }));

const khoang = (tu: number | null | undefined, den: number | null | undefined, dv: string): string | null => {
  const a = typeof tu === 'number' ? `${tu}` : '';
  const b = typeof den === 'number' ? `${den}` : '';
  if (!a && !b) return null;
  if (a && b) return a === b ? `${dv}${a}` : `${dv}${a}–${b}`;
  return a ? `${dv}≥ ${a}` : `${dv}≤ ${b}`;
};

/** Một dòng tóm tắt điều kiện — thứ đọc được khi danh sách đóng. */
function tomTat(dk: DieuKienLuat, t: T): string {
  const phan = [
    dk.mayAnh?.trim() || null,
    dk.seri?.trim() ? `#${dk.seri.trim()}` : null,
    dk.ongKinh?.trim() || null,
    khoang(dk.isoTu, dk.isoDen, 'ISO '),
    khoang(dk.fTu, dk.fDen, 'f/'),
    khoang(dk.tieuCuTu, dk.tieuCuDen, '') ? `${khoang(dk.tieuCuTu, dk.tieuCuDen, '')} mm` : null,
    dk.thuMuc?.trim() ? `«${dk.thuMuc.trim()}»` : null,
  ].filter(Boolean);
  return phan.length ? phan.join(' · ') : t('Every photo');
}

/** Ô chữ có bản nháp: ghi khi rời ô hoặc Enter. `invalid` do người gọi tính trên bản nháp. */
function ONhap({ value, onCommit, placeholder, mono, invalid, id, ariaLabel }: {
  value: string; onCommit: (v: string) => void; placeholder?: string; mono?: boolean;
  invalid?: (v: string) => boolean; id?: string; ariaLabel?: string;
}) {
  const [nhap, setNhap] = React.useState(value);
  React.useEffect(() => setNhap(value), [value]);
  const ghi = () => { if (nhap !== value) onCommit(nhap); };
  return (
    <Input
      id={id}
      size="sm"
      mono={mono}
      value={nhap}
      placeholder={placeholder}
      aria-label={ariaLabel}
      invalid={invalid?.(nhap) ?? false}
      onChange={(e) => setNhap(e.target.value)}
      onBlur={ghi}
      onKeyDown={(e) => { if (e.key === 'Enter') ghi(); }}
    />
  );
}

/** Ô số (trống = không chặn vế đó). Chuỗi không phải số ⇒ viền đỏ, không ghi. */
function OSo({ value, onCommit, ariaLabel, placeholder }: {
  value: number | null | undefined; onCommit: (v: number | null) => void; ariaLabel: string; placeholder: string;
}) {
  const chuoi = typeof value === 'number' ? String(value) : '';
  const hong = (s: string) => s.trim() !== '' && !Number.isFinite(Number(s.replace(',', '.')));
  return (
    <ONhap
      mono
      value={chuoi}
      ariaLabel={ariaLabel}
      placeholder={placeholder}
      invalid={hong}
      onCommit={(s) => { if (!hong(s)) onCommit(s.trim() === '' ? null : Number(s.replace(',', '.'))); }}
    />
  );
}

const reHong = (s: string): boolean => regexCua(s) === null;

function FormLuat({ luat, coExif }: { luat: LuatExif; coExif: boolean }) {
  const t = useT();
  const sua = useLuatExifStore((s) => s.sua);
  const presets = useStore((s) => s.presets);
  const photoPath = useStore((s) => (s.photoId ? s.photos[s.photoId]?.path ?? '' : ''));
  const pushToast = useStore((s) => s.pushToast);
  const dk = luat.dieuKien;
  const datDk = (patch: Partial<DieuKienLuat>) => sua(luat.id, (l) => ({ ...l, dieuKien: { ...l.dieuKien, ...patch } }));
  const [dangLay, setDangLay] = React.useState(false);

  const layTuAnh = () => {
    if (!photoPath) return;
    setDangLay(true);
    void docExifLo([photoPath])
      .then(({ items }) => {
        const ex = items[0]?.exif ?? {};
        if (!ex.camera && !ex.serial && !ex.lens) {
          pushToast('warn', t('This photo carries no camera data.'));
          return;
        }
        datDk({ mayAnh: ex.camera, seri: ex.serial, ongKinh: ex.lens });
      })
      .catch((e: unknown) => pushToast('error', e instanceof Error ? e.message : String(e)))
      .finally(() => setDangLay(false));
  };

  /** Preset đang chọn cho một tab (tối đa một mỗi tab — chọn cái mới là thay cái cũ). */
  const presetCuaTab = (tab: SectionId): string =>
    luat.presetIds.find((id) => presets.find((p) => p.id === id)?.section === tab) ?? '';
  const chonPreset = (tab: SectionId, id: string) =>
    sua(luat.id, (l) => ({
      ...l,
      presetIds: [
        ...l.presetIds.filter((pid) => presets.find((p) => p.id === pid)?.section !== tab),
        ...(id ? [id] : []),
      ],
    }));
  const treo = luat.presetIds.filter((id) => !presets.some((p) => p.id === id)).length;
  const tabs = TAB_CO_PRESET.filter((tab) => presets.some((p) => p.section === tab.id));

  return (
    <div className="flex flex-col gap-3 px-1 pb-2 pt-1" data-luat-form={luat.id}>
      <Field label={t('Rule name')} htmlFor={`luat-ten-${luat.id}`}>
        <ONhap id={`luat-ten-${luat.id}`} value={luat.ten} onCommit={(v) => v.trim() && sua(luat.id, (l) => ({ ...l, ten: v }))} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label={t('Camera')} info={t('Matches when the camera name contains this text. Start with re: for a regular expression.')}>
          <ONhap value={dk.mayAnh ?? ''} placeholder={t('e.g. Canon EOS R5m2')} invalid={reHong} onCommit={(v) => datDk({ mayAnh: v })} />
        </Field>
        <Field label={t('Body serial')} info={t('Must match exactly — the only way to tell two bodies of the same model apart.')}>
          <ONhap mono value={dk.seri ?? ''} onCommit={(v) => datDk({ seri: v })} />
        </Field>
      </div>
      <Field label={t('Camera lens')}>
        <ONhap value={dk.ongKinh ?? ''} placeholder="RF100mm" invalid={reHong} onCommit={(v) => datDk({ ongKinh: v })} />
      </Field>
      {coExif && photoPath ? (
        <div>
          <Button size="sm" variant="secondary" icon={<ScanLine />} onClick={layTuAnh} disabled={dangLay}>
            {t('Fill from the open photo')}
          </Button>
        </div>
      ) : null}
      <div className="grid grid-cols-3 gap-3">
        <Field label="ISO">
          <div className="flex items-center gap-1">
            <OSo value={dk.isoTu} ariaLabel={t('ISO from')} placeholder={t('from')} onCommit={(v) => datDk({ isoTu: v })} />
            <OSo value={dk.isoDen} ariaLabel={t('ISO to')} placeholder={t('to')} onCommit={(v) => datDk({ isoDen: v })} />
          </div>
        </Field>
        <Field label={t('Aperture f/')}>
          <div className="flex items-center gap-1">
            <OSo value={dk.fTu} ariaLabel={t('Aperture from')} placeholder={t('from')} onCommit={(v) => datDk({ fTu: v })} />
            <OSo value={dk.fDen} ariaLabel={t('Aperture to')} placeholder={t('to')} onCommit={(v) => datDk({ fDen: v })} />
          </div>
        </Field>
        <Field label={t('Focal mm')}>
          <div className="flex items-center gap-1">
            <OSo value={dk.tieuCuTu} ariaLabel={t('Focal length from')} placeholder={t('from')} onCommit={(v) => datDk({ tieuCuTu: v })} />
            <OSo value={dk.tieuCuDen} ariaLabel={t('Focal length to')} placeholder={t('to')} onCommit={(v) => datDk({ tieuCuDen: v })} />
          </div>
        </Field>
      </div>
      <Field label={t('Folder contains')} info={t('Compared with the folder the photo sits in, including parent folders. Start with re: for a regular expression.')}>
        <ONhap value={dk.thuMuc ?? ''} placeholder={t('Outdoor')} invalid={reHong} onCommit={(v) => datDk({ thuMuc: v })} />
      </Field>
      <Field label={t('Presets to apply')} info={t('One saved preset per tab. A later rule replaces an earlier one on the same tab.')}>
        {tabs.length === 0 ? (
          <p className="text-caption text-ink-soft">{t('Save a preset in a tab first.')}</p>
        ) : (
          <div className="flex flex-col gap-2">
            {tabs.map((tab) => (
              <div key={tab.id} className="grid grid-cols-[8rem_1fr] items-center gap-2">
                <span className="truncate text-caption text-ink-soft">{t(tab.title)}</span>
                <Select
                  size="sm"
                  aria-label={t(tab.title)}
                  value={presetCuaTab(tab.id)}
                  onChange={(e) => chonPreset(tab.id, e.target.value)}
                >
                  <option value="">{t('— none —')}</option>
                  {presets.filter((p) => p.section === tab.id).map((p) => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </Select>
              </div>
            ))}
          </div>
        )}
      </Field>
      {treo > 0 ? (
        <Callout tone="warn" size="sm">{t('{n} chosen preset no longer exists — it is skipped.', { n: treo })}</Callout>
      ) : null}
    </div>
  );
}

function HangLuat({ luat, dau, cuoi, mo, onMo, coExif }: {
  luat: LuatExif; dau: boolean; cuoi: boolean; mo: boolean; onMo: () => void; coExif: boolean;
}) {
  const t = useT();
  const sua = useLuatExifStore((s) => s.sua);
  const xoa = useLuatExifStore((s) => s.xoa);
  const doiCho = useLuatExifStore((s) => s.doiCho);
  const presets = useStore((s) => s.presets);
  const [hoiXoa, setHoiXoa] = React.useState(false);
  const tenPreset = luat.presetIds.map((id) => presets.find((p) => p.id === id)?.name).filter(Boolean).join(', ');
  const chuaXong = luat.presetIds.length === 0;
  return (
    <div className="flex flex-col" data-luat-id={luat.id}>
      <ListRow
        className={cn('py-2 pl-2', !luat.bat && 'opacity-60')}
        icon={
          <button
            type="button"
            className="rounded-control"
            aria-pressed={luat.bat}
            aria-label={luat.bat ? t('Turn rule off') : t('Turn rule on')}
            onClick={() => sua(luat.id, (l) => ({ ...l, bat: !l.bat }))}
          >
            <Switch name="" on={luat.bat} />
          </button>
        }
        title={luat.ten}
        tooltip={`${tomTat(luat.dieuKien, t)} → ${tenPreset || '—'}`}
        subtitle={
          chuaXong
            ? <span className="text-warn-ink">{t('Pick a preset to make it work')}</span>
            : `${tomTat(luat.dieuKien, t)} → ${tenPreset || '—'}`
        }
        trailing={
          <div className="flex shrink-0 items-center">
            <IconButton size="sm" variant="ghost" aria-label={t('Move up')} disabled={dau} onClick={() => doiCho(luat.id, -1)}>
              <ArrowUp />
            </IconButton>
            <IconButton size="sm" variant="ghost" aria-label={t('Move down')} disabled={cuoi} onClick={() => doiCho(luat.id, 1)}>
              <ArrowDown />
            </IconButton>
            <IconButton size="sm" variant="ghost" aria-label={t('Edit rule')} aria-expanded={mo} onClick={onMo}>
              <Pencil />
            </IconButton>
            <PopoverAnchor
              onDismiss={() => setHoiXoa(false)}
              popover={hoiXoa ? (
                <ConfirmPopover
                  title={t('Delete rule «{name}»?', { name: luat.ten })}
                  detail={t('Photos it already changed keep their edits.')}
                  confirmLabel={t('Delete')}
                  cancelLabel={t('Cancel')}
                  onConfirm={() => { setHoiXoa(false); xoa(luat.id); }}
                  onCancel={() => setHoiXoa(false)}
                />
              ) : null}
            >
              <IconButton size="sm" variant="ghost" aria-label={t('Delete rule')} onClick={() => setHoiXoa(true)}>
                <Trash2 />
              </IconButton>
            </PopoverAnchor>
          </div>
        }
      />
      {mo ? <FormLuat luat={luat} coExif={coExif} /> : null}
    </div>
  );
}

export function LuatExifBlock() {
  const t = useT();
  const ds = useLuatExifStore((s) => s.ds);
  const them = useLuatExifStore((s) => s.them);
  const presetsState = useStore((s) => s.presetsState);
  const loadPresets = useStore((s) => s.loadPresets);
  const healthKnown = useStore((s) => s.health !== null);
  const coExif = useStore((s) => (s.health?.features ?? []).includes('exifLo'));
  const [dangMo, setDangMo] = React.useState<string | null>(null);

  /* Danh sách preset thường đã nạp lúc khởi động; mở hub trước lúc ấy thì nạp — không nạp là ô chọn
     preset rỗng và luật trông như «chưa có preset nào». */
  React.useEffect(() => {
    if (presetsState === 'idle') void loadPresets();
  }, [presetsState, loadPresets]);

  const themLuat = () => {
    const l = luatMoi(t('Rule {n}', { n: ds.length + 1 }));
    them(l);
    setDangMo(l.id);
  };

  return (
    <div className="flex flex-col gap-2">
      {healthKnown && !coExif ? (
        <Callout tone="warn" size="sm">
          {t('This engine cannot read camera data in batches — only folder rules will match.')}
        </Callout>
      ) : null}
      {ds.map((luat, i) => (
        <HangLuat
          key={luat.id}
          luat={luat}
          dau={i === 0}
          cuoi={i === ds.length - 1}
          mo={dangMo === luat.id}
          onMo={() => setDangMo((cu) => (cu === luat.id ? null : luat.id))}
          coExif={coExif}
        />
      ))}
      <div>
        <Button size="sm" variant="secondary" icon={<Plus />} onClick={themLuat} data-them-luat="">
          {t('Add rule')}
        </Button>
      </div>
    </div>
  );
}
