/**
 * LÔ KHÔNG MỞ APP — tab «Mặc định» của Config Hub Retouch (HM-KT-21).
 *
 * Boss chọn thư mục vào/ra + preset từng tab ⇒ khối DỰNG câu lệnh `engine/tools/sky_lo.py` để chép sang
 * Terminal: «Xuất một lần» (lô qua đêm) hoặc «Canh thư mục» (máy tether đổ ảnh vào ⇒ tự áp preset nền
 * của buổi, tới khi ⌃C). App KHÔNG tự chạy lệnh — luật «không tiến trình nền tự chạy khi chưa có lệnh».
 *
 * KHÔNG ĐẺ NGUỒN SỰ THẬT MỚI: preset đọc `useStore.presets` (mã `<tab>/<tên file>` là mã lệnh nhận);
 * định dạng + chất lượng đọc `exportSettings` — mục «Xuất» ngay trên, cùng nguồn với hộp Xuất và ⌘E;
 * thư mục ra mặc định là `outputDir` của mục ấy. Đường python + lệnh hỏi engine ĐANG CHẠY
 * (`GET /lo-khong-app`) — bản cài là python trong `.app`, bản dev là venv. Bản nháp thư mục vào/ra và
 * lựa chọn preset là trạng thái TẠI CHỖ của một câu lệnh đang soạn, không lưu.
 *
 * Luật ⑥ §Q10: engine không khai cờ `loKhongApp` ⇒ ControlCenter không vẽ khối này.
 */
import React from 'react';
import { Copy } from 'lucide-react';

import { Button, Callout, Field, PathField, SegmentedControl, Select } from '../ui';
import { useT } from '../../lib/i18n';
import { pickExportFolder, thongTinLoKhongApp } from '../../lib/api';
import { isDesktop } from '../../lib/pick';
import { cauLenhLo, raNamTrongVao, type CheDoLo } from '../../lib/loKhongApp';
import { SECTION_SCOPE, type SectionId } from '../../lib/types';
import { RAIL_SECTIONS } from '../Rail';
import { useStore } from '../../store/useStore';

/** Tab mang được preset, theo thứ tự cột Rail — cũng là THỨ TỰ ÁP trong câu lệnh. */
const TAB_CO_PRESET: readonly { id: SectionId; title: string }[] = RAIL_SECTIONS.filter(
  (s) => SECTION_SCOPE[s.id].length > 0,
).map((s) => ({ id: s.id, title: s.title }));

export function LoKhongAppBlock() {
  const t = useT();
  const presets = useStore((s) => s.presets);
  const outputDir = useStore((s) => s.outputDir);
  const format = useStore((s) => s.exportSettings.format);
  const quality = useStore((s) => s.exportSettings.quality);
  const pushToast = useStore((s) => s.pushToast);

  const [may, setMay] = React.useState<{ python: string; lenh: string; coLenh: boolean } | null>(null);
  const [loiMay, setLoiMay] = React.useState(false);
  const [cheDo, setCheDo] = React.useState<CheDoLo>('canh');
  const [vao, setVao] = React.useState('');
  const [ra, setRa] = React.useState<string | null>(null);
  const [chon, setChon] = React.useState<Partial<Record<SectionId, string>>>({});

  React.useEffect(() => {
    let song = true;
    thongTinLoKhongApp()
      .then((r) => { if (song) setMay(r); })
      .catch(() => { if (song) setLoiMay(true); });
    return () => { song = false; };
  }, []);

  /* Hai đường chọn thư mục, y nguyên `MacDinhXuatBlock.chonThuMuc`. */
  const chonThuMuc = React.useCallback((ghi: (dir: string) => void) => {
    void (async () => {
      if (isDesktop()) {
        const { open: openDialog } = await import('@tauri-apps/plugin-dialog');
        const dir = await openDialog({ directory: true, multiple: false });
        if (typeof dir === 'string') ghi(dir);
        return;
      }
      try {
        const r = await pickExportFolder();
        if (r.path) ghi(r.path);
      } catch {
        pushToast('error', t('This engine build cannot open a folder picker — type the path instead.'));
      }
    })();
  }, [pushToast, t]);

  const thuMucRa = ra ?? outputDir ?? '';
  const tabs = TAB_CO_PRESET.filter((tab) => presets.some((p) => p.section === tab.id));
  const presetIds = tabs
    .map((tab) => chon[tab.id])
    .filter((id): id is string => !!id && presets.some((p) => p.id === id));
  const loRaTrongVao = cheDo === 'canh' && raNamTrongVao(vao, thuMucRa);
  const du = !!may?.coLenh && vao !== '' && thuMucRa !== '' && !loRaTrongVao;
  const lenh = may && du
    ? cauLenhLo({
      python: may.python, lenh: may.lenh, cheDo, vao, ra: thuMucRa, presetIds,
      dinhDang: format, chatLuong: quality,
    })
    : '';

  const chep = React.useCallback(() => {
    if (!lenh) return;
    void navigator.clipboard?.writeText(lenh);
    pushToast('ok', t('Command copied — paste it into Terminal.'));
  }, [lenh, pushToast, t]);

  if (loiMay || (may && !may.coLenh)) {
    return (
      <Callout tone="warn" size="sm">
        {t('This engine build has no batch command — reinstall the app to get it.')}
      </Callout>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <Field label={t('Mode')}>
        <SegmentedControl
          fullWidth
          size="sm"
          className="text-label"
          aria-label={t('Mode')}
          value={cheDo}
          onChange={(v) => setCheDo(v as CheDoLo)}
          options={[
            { value: 'canh', label: t('Watch a folder'), title: t('Runs until you press Ctrl-C; every new photo that lands in the folder is exported once') },
            { value: 'xuat', label: t('Export once'), title: t('Exports every photo in the folder, then stops') },
          ]}
        />
      </Field>
      <PathField
        label={t('Photos folder')}
        path={vao}
        placeholder={t('Not chosen')}
        info={t('The folder the tethering software or the card reader writes into.')}
        onChange={() => chonThuMuc(setVao)}
        changeLabel={t('Change…')}
      />
      <PathField
        label={t('Output folder')}
        path={thuMucRa}
        placeholder={t('Not chosen')}
        onChange={() => chonThuMuc((d) => setRa(d))}
        changeLabel={t('Change…')}
      />
      {loRaTrongVao ? (
        <Callout tone="warn" size="sm">
          {t('The output folder sits inside the watched folder — exports would be picked up as new photos. Choose another output folder.')}
        </Callout>
      ) : null}
      <Field label={t('Presets to apply')} info={t('Applied to each new photo exactly as clicking the preset in its tab would. Format and quality follow the Export section above.')}>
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
                  value={chon[tab.id] ?? ''}
                  onChange={(e) => setChon((c) => ({ ...c, [tab.id]: e.target.value }))}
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
      {lenh ? (
        <pre
          className="select-all whitespace-pre-wrap break-all rounded-control bg-sunken p-2 text-mono text-ink"
          data-lenh-lo=""
        >
          {lenh}
        </pre>
      ) : (
        <p className="text-caption text-ink-soft">{t('Choose the photos folder and the output folder to build the command.')}</p>
      )}
      <div className="flex items-center justify-between gap-2">
        <p className="text-caption text-ink-soft">
          {t('Interrupted batches are offered for resuming the next time the app opens.')}
        </p>
        <Button size="sm" variant="secondary" icon={<Copy />} onClick={chep} disabled={!lenh}>
          {t('Copy command')}
        </Button>
      </div>
    </div>
  );
}
