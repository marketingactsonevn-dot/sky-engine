/**
 * Chỉnh cách đọc nhật ký quay — Trung tâm cấu hình → Fast Cut → Nâng cao → «Cột nhật ký quay».
 * Mũi hub mount; file này tự nối vào store nên hub chỉ cần `<LogSchemaEditor />`.
 *
 * VÌ SAO có màn này: log của studio đổi tiêu đề sang tiếng Việt hay bỏ hàng tên dự án là importer
 * hôm qua đọc lệch cột hoặc mất hàng đầu — trong im lặng.
 *
 * VÌ SAO ĐẢO CHIỀU 04/09 (lệnh Đại ca): bản trước hỏi «vai BẮT ĐẦU nằm ở cột nào», tức bắt người
 * dùng đọc ngược file của chính mình, và không nói được gì về cột thứ bảy mà app không hiểu. Đại
 * ca làm file Ở NGOÀI rồi mới nạp vào, nên màn này giờ là DANH SÁCH CỘT THEO THỨ TỰ: cột 1 là gì,
 * cột 2 là gì… Cộng thêm «Tải file mẫu…» ghi ra đúng hàng tiêu đề ấy — làm file ngoài không phải
 * đoán một chữ nào.
 *
 * Nguyên tắc sửa: mọi lần đổi tay làm schema thành «Tuỳ chỉnh» (id `custom`) — một preset đã lưu
 * không bị sửa ngầm; muốn giữ thì «Lưu thành preset…» ghi đè theo tên. Và mọi lần đổi đều đi qua
 * `datCot()`: `columns` là DẪN XUẤT, không màn nào được ghi thẳng vào nó.
 */

import React, { useMemo, useState } from 'react';
import { BookmarkPlus, ChevronDown, ChevronUp, Download, FileSearch, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { useT } from '../../lib/i18n';
import { useStore } from '../store/useStore';
import { ROLE_LABEL, detectDelimiter, tokenizeCsv } from '../core/csv';
import {
  DEFAULT_LOG_SCHEMA,
  DEFAULT_LOG_SCHEMA_ID,
  HEADER_SCAN_ROWS,
  LOG_ROLES,
  ALIAS_GOC,
  colLetter,
  datCot,
  doCotTuFile,
  logSchemaEquals,
  resolveColumns,
  sinhFileMau,
} from '../core/logSchema';
import type { LogCotSpec, LogDelimiter, LogRole, LogSchema } from '../core/logSchema';
import { decodeCsvBytes } from '../services/csvDecode';
import { isDesktop } from '../engine';
import { nativeSaveTextFile } from '../engine/native';
import {
  Button,
  Callout,
  Chip,
  Field,
  IconButton,
  Input,
  NamePopover,
  PopoverAnchor,
  SegmentedControl,
  Select,
  Switch,
  Toolbar,
} from './ui';

const CUSTOM_ID = 'custom';

/** Giá trị của ô chọn vai khi cột này app bỏ qua — không trùng `LogRole` nào. */
const BO_QUA = 'none';

interface SampleFile {
  name: string;
  rows: string[][];
  warning: string | null;
}

export interface LogSchemaEditorProps {
  className?: string;
}

export const LogSchemaEditor: React.FC<LogSchemaEditorProps> = ({ className }) => {
  const t = useT();
  const logSchema = useStore((s) => s.logSchema);
  const presets = useStore((s) => s.logSchemaPresets);
  const setLogSchema = useStore((s) => s.setLogSchema);
  const saveLogSchemaPreset = useStore((s) => s.saveLogSchemaPreset);
  const deleteLogSchemaPreset = useStore((s) => s.deleteLogSchemaPreset);

  const [sample, setSample] = useState<SampleFile | null>(null);
  const [naming, setNaming] = useState(false);
  const [daLuuMau, setDaLuuMau] = useState<string | null>(null);
  const [loiMau, setLoiMau] = useState<string | null>(null);

  const delimiter = useMemo(
    () =>
      logSchema.delimiter === 'auto'
        ? sample
          ? detectDelimiter(sample.rows.map((r) => r.join(',')).join('\n'))
          : ','
        : logSchema.delimiter,
    [logSchema.delimiter, sample],
  );
  const resolution = useMemo(
    () => resolveColumns(sample?.rows ?? [], logSchema, delimiter),
    [sample, logSchema, delimiter],
  );
  const preview = useMemo(() => (sample ? sample.rows.slice(0, HEADER_SCAN_ROWS) : []), [sample]);
  const previewWidth = preview.reduce((max, r) => Math.max(max, r.length), 0);

  const isDefault = logSchema.id === DEFAULT_LOG_SCHEMA_ID;
  const isPreset = presets.some((p) => p.id === logSchema.id);
  const daKhacMacDinh = !logSchemaEquals(logSchema, DEFAULT_LOG_SCHEMA);

  /** Mọi sửa tay → «Tuỳ chỉnh»: preset đã lưu không bị đổi ngầm. */
  const update = (patch: Partial<Omit<LogSchema, 'columns' | 'cot'>>) =>
    setLogSchema(datCot({ ...logSchema, ...patch, id: CUSTOM_ID, name: 'Custom' }, logSchema.cot));

  /** CỬA DUY NHẤT đổi thứ tự cột — `columns` dựng lại từ đây, không ai chạm nó. */
  const datDanhSach = (cot: LogCotSpec[]) =>
    setLogSchema(datCot({ ...logSchema, id: CUSTOM_ID, name: 'Custom' }, cot));

  const suaCot = (i: number, patch: Partial<LogCotSpec>) =>
    datDanhSach(logSchema.cot.map((c, k) => (k === i ? { ...c, ...patch } : c)));

  const xoaCot = (i: number) => datDanhSach(logSchema.cot.filter((_, k) => k !== i));

  const doiCho = (i: number, buoc: number) => {
    const j = i + buoc;
    if (j < 0 || j >= logSchema.cot.length) return;
    const cot = [...logSchema.cot];
    [cot[i], cot[j]] = [cot[j], cot[i]];
    datDanhSach(cot);
  };

  /** Cột mới nhận vai bắt buộc còn thiếu (thường là điều người dùng đang định làm), không thì «bỏ qua». */
  const themCot = () => {
    const thieu = LOG_ROLES.find((r) => !logSchema.cot.some((c) => c.vai === r) && logSchema.columns[r].required);
    datDanhSach([...logSchema.cot, { vai: thieu ?? null, tieuDe: thieu ? ALIAS_GOC[thieu][0] : '' }]);
  };

  /**
   * Đổi vai của một cột. Vai đang ở cột khác thì cột ấy nhường (thành «bỏ qua») — một vai hai cột
   * là hai cách đọc cùng một file. Tiêu đề rỗng thì điền bí danh gốc, để file có tiêu đề vẫn khớp.
   */
  const doiVai = (i: number, value: string) => {
    const vai = value === BO_QUA ? null : (value as LogRole);
    datDanhSach(
      logSchema.cot.map((c, k) => {
        if (k === i) {
          const tieuDe = c.tieuDe.trim() || (vai ? ALIAS_GOC[vai][0] : '');
          return { vai, tieuDe };
        }
        return vai && c.vai === vai ? { ...c, vai: null } : c;
      }),
    );
  };

  const choosePreset = (id: string) => {
    if (id === DEFAULT_LOG_SCHEMA_ID) setLogSchema(DEFAULT_LOG_SCHEMA);
    else {
      const preset = presets.find((p) => p.id === id);
      if (preset) setLogSchema(preset);
    }
  };

  /** «Dò từ file…» điền THẲNG vào danh sách cột, theo đúng thứ tự cột trong file. */
  const handlePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.currentTarget;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    try {
      const decoded = decodeCsvBytes(new Uint8Array(await file.arrayBuffer()), t);
      const delim = logSchema.delimiter === 'auto' ? detectDelimiter(decoded.text) : logSchema.delimiter;
      const rows = tokenizeCsv(decoded.text, delim);
      const cot = doCotTuFile(rows, logSchema);
      setSample({
        name: file.name,
        rows,
        warning:
          decoded.warning ??
          (cot ? null : t('No header row recognised in {name} - the column list is unchanged.', { name: file.name })),
      });
      if (cot) datDanhSach(cot);
    } catch (error) {
      setSample({
        name: file.name,
        rows: [],
        warning: t('Could not read {name}: {error}', {
          name: file.name,
          error: error instanceof Error ? error.message : String(error),
        }),
      });
    }
  };

  /**
   * FILE MẪU — lý do tồn tại của cả màn này: «tôi sẽ flexible làm các file ở ngoài, để khi add vào
   * app nó hiểu được theo setting». Ghi qua cùng cửa lưu của .srt (`nativeSaveTextFile`).
   */
  const luuFileMau = async () => {
    setLoiMau(null);
    setDaLuuMau(null);
    try {
      const duoi = logSchema.delimiter === '\t' ? 'tsv' : 'csv';
      const duong = await nativeSaveTextFile(`shooting-log-template.${duoi}`, sinhFileMau(logSchema));
      if (duong) setDaLuuMau(duong);
    } catch (error) {
      setLoiMau(error instanceof Error ? error.message : String(error));
    }
  };

  const presetOptions = [
    { value: DEFAULT_LOG_SCHEMA_ID, label: t('Default') },
    ...presets.map((p) => ({ value: p.id, label: p.name })),
    ...(logSchema.id === CUSTOM_ID ? [{ value: CUSTOM_ID, label: t('Custom') }] : []),
  ];

  const headerAuto = logSchema.headerRow === 'auto';
  const dataAuto = logSchema.dataStartRow === 'auto';

  /** HỢP ĐỒNG NÓI RA THÀNH LỜI: «A = Bắt đầu · B = Kết thúc · …» để đối chiếu khi làm file ngoài. */
  const hopDong = logSchema.cot
    .map((c, i) => `${colLetter(i)} = ${c.vai ? t(ROLE_LABEL[c.vai]) : t('Skip')}`)
    .join(' · ');

  return (
    <div className={['space-y-4', className].filter(Boolean).join(' ')}>
      {/* Preset: ≤ 3 lựa chọn là Segmented, hơn thì Select. */}
      <Field
        label={t('Preset')}
        actions={
          <Toolbar>
            <PopoverAnchor
              popover={
                naming ? (
                  <NamePopover
                    title={t('Name this preset')}
                    placeholder={t('e.g. Studio log 2026')}
                    saveLabel={t('Save')}
                    cancelLabel={t('Cancel')}
                    defaultValue={isPreset ? logSchema.name : ''}
                    onCancel={() => setNaming(false)}
                    onSave={(name) => {
                      setNaming(false);
                      saveLogSchemaPreset(name);
                    }}
                  />
                ) : null
              }
              onDismiss={() => setNaming(false)}
            >
              <Button size="sm" variant="ghost" icon={<BookmarkPlus />} onClick={() => setNaming(true)}>
                {t('Save as preset…')}
              </Button>
            </PopoverAnchor>
            {isPreset && (
              <IconButton
                size="sm"
                variant="ghost"
                title={t('Delete preset')}
                aria-label={t('Delete preset')}
                onClick={() => deleteLogSchemaPreset(logSchema.id)}
              >
                <Trash2 />
              </IconButton>
            )}
            <Button
              size="sm"
              variant="ghost"
              icon={<RotateCcw />}
              disabled={!daKhacMacDinh && isDefault}
              onClick={() => setLogSchema(DEFAULT_LOG_SCHEMA)}
            >
              {t('Reset')}
            </Button>
          </Toolbar>
        }
      >
        {presetOptions.length <= 3 ? (
          <SegmentedControl size="sm" options={presetOptions} value={logSchema.id} onChange={choosePreset} />
        ) : (
          <Select size="sm" value={logSchema.id} onChange={(e) => choosePreset(e.target.value)}>
            {presetOptions.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </Select>
        )}
      </Field>

      {/* Hàng tiêu đề / hàng dữ liệu đầu / dấu ngăn — HAI cột, và công tắc «Tự động» nằm CẠNH ô
          nhập chứ không ở hàng nhãn: ở ba cột với công tắc trên nhãn, «Hàng tiêu đề» và «Hàng dữ
          liệu đầu» bị cắt còn «Hea…»/«First…» (ảnh Đại ca 04/09) — nhãn không còn chỗ để thở. */}
      <div className="grid grid-cols-2 gap-3">
        <Field label={t('Header row')} htmlFor="log-schema-header-row">
          <div className="flex items-center gap-2">
            <Input
              id="log-schema-header-row"
              size="sm"
              mono
              type="number"
              min={1}
              disabled={headerAuto}
              value={headerAuto ? (resolution.headerRow ?? '') : logSchema.headerRow}
              placeholder={headerAuto ? t('none') : undefined}
              onChange={(e) => update({ headerRow: Math.max(1, Math.floor(Number(e.target.value) || 1)) })}
            />
            <button
              type="button"
              className="shrink-0 rounded-control"
              aria-pressed={headerAuto}
              onClick={() => update({ headerRow: headerAuto ? (resolution.headerRow ?? 2) : 'auto' })}
            >
              <Switch name={t('Auto')} on={headerAuto} />
            </button>
          </div>
        </Field>
        <Field label={t('First data row')} htmlFor="log-schema-data-row">
          <div className="flex items-center gap-2">
            <Input
              id="log-schema-data-row"
              size="sm"
              mono
              type="number"
              min={1}
              disabled={dataAuto}
              value={dataAuto ? resolution.dataStartRow : logSchema.dataStartRow}
              onChange={(e) => update({ dataStartRow: Math.max(1, Math.floor(Number(e.target.value) || 1)) })}
            />
            <button
              type="button"
              className="shrink-0 rounded-control"
              aria-pressed={dataAuto}
              onClick={() => update({ dataStartRow: dataAuto ? resolution.dataStartRow : 'auto' })}
            >
              <Switch name={t('Auto')} on={dataAuto} />
            </button>
          </div>
        </Field>
        <Field label={t('Delimiter')} htmlFor="log-schema-delimiter">
          <Select
            id="log-schema-delimiter"
            size="sm"
            value={logSchema.delimiter}
            onChange={(e) => update({ delimiter: e.target.value as LogDelimiter })}
          >
            <option value="auto">{t('Auto')}</option>
            <option value=",">{t('Comma')}</option>
            <option value=";">{t('Semicolon')}</option>
            <option value={'\t'}>{t('Tab')}</option>
          </Select>
        </Field>
      </div>

      {/* DANH SÁCH CỘT THEO THỨ TỰ — cột 1, cột 2… đúng thứ tự trong file của người dùng. */}
      <Field
        label={t('Columns')}
        actions={
          <Toolbar>
            <label className="inline-flex h-control-sm cursor-pointer items-center gap-2 rounded-control px-2 text-body-md text-brand transition-colors hover:bg-sunken">
              <FileSearch className="size-3.5 shrink-0" aria-hidden="true" />
              {t('Detect from file…')}
              <input type="file" accept=".csv,.txt" className="hidden" onChange={handlePick} />
            </label>
            <Button
              size="sm"
              variant="ghost"
              icon={<Download />}
              disabled={!isDesktop}
              title={isDesktop ? undefined : t('Available in the desktop app.')}
              onClick={() => void luuFileMau()}
            >
              {t('Save a template file…')}
            </Button>
          </Toolbar>
        }
        hint={
          <>
            {/* Hợp đồng để Đại ca đối chiếu khi làm file NGOÀI app — chữ cột như Excel hiện. */}
            <div>{t('Your file: {mapping}', { mapping: hopDong })}</div>
            {sample && (
              <div>
                {resolution.headerRow
                  ? t('Header found on row {row}; data from row {data}.', {
                      row: resolution.headerRow,
                      data: resolution.dataStartRow,
                    })
                  : t('No header row recognised in the first {count} rows - roles fall back to their positions.', {
                      count: HEADER_SCAN_ROWS,
                    })}
              </div>
            )}
          </>
        }
      >
        <div className="space-y-2 rounded-card bg-sunken p-3">
          {logSchema.cot.map((c, i) => {
            const nhanCot = t('Column {letter}', { letter: colLetter(i) });
            return (
              <div key={i} className="flex items-center gap-2">
                <span className="w-5 shrink-0 text-mono-sm text-ink-soft" aria-hidden="true">
                  {colLetter(i)}
                </span>
                <Select
                  size="sm"
                  wrapperClassName="w-24 shrink-0"
                  aria-label={nhanCot}
                  value={c.vai ?? BO_QUA}
                  onChange={(e) => doiVai(i, e.target.value)}
                >
                  {LOG_ROLES.map((r) => {
                    // C-17 (05/09 đêm): <option> không nhận tooltip, nên lý do xám phải nằm NGAY TRONG nhãn.
                    const cotDaGan = r !== c.vai ? logSchema.cot.findIndex((x) => x.vai === r) : -1;
                    return (
                      <option key={r} value={r} disabled={cotDaGan >= 0}>
                        {cotDaGan >= 0
                          ? t('{role} — assigned to column {column}', { role: t(ROLE_LABEL[r]), column: colLetter(cotDaGan) })
                          : t(ROLE_LABEL[r])}
                      </option>
                    );
                  })}
                  <option value={BO_QUA}>{t('Skip')}</option>
                </Select>
                <Input
                  size="sm"
                  className="min-w-0 flex-1"
                  aria-label={t('Header text for {column}', { column: nhanCot })}
                  placeholder={t('Header text')}
                  value={c.tieuDe}
                  onChange={(e) => suaCot(i, { tieuDe: e.target.value })}
                />
                <IconButton
                  size="sm"
                  variant="ghost"
                  disabled={i === 0}
                  title={t('Move up')}
                  aria-label={t('Move up')}
                  onClick={() => doiCho(i, -1)}
                >
                  <ChevronUp />
                </IconButton>
                <IconButton
                  size="sm"
                  variant="ghost"
                  disabled={i === logSchema.cot.length - 1}
                  title={t('Move down')}
                  aria-label={t('Move down')}
                  onClick={() => doiCho(i, 1)}
                >
                  <ChevronDown />
                </IconButton>
                <IconButton
                  size="sm"
                  variant="ghost"
                  title={t('Remove column')}
                  aria-label={t('Remove column')}
                  onClick={() => xoaCot(i)}
                >
                  <Trash2 />
                </IconButton>
              </div>
            );
          })}
          <Button size="sm" variant="ghost" icon={<Plus />} onClick={themCot}>
            {t('Add column')}
          </Button>
        </div>
      </Field>

      {sample?.warning && (
        <Callout tone="warn" size="sm">
          {sample.warning}
        </Callout>
      )}

      {/* Vai bắt buộc thiếu: đỏ NGAY TẠI ĐÂY, và cùng `resolution` khoá nút Áp dụng của importer. */}
      {resolution.missingRequired.length > 0 && (
        <Callout tone="error" size="sm">
          {t('Required column(s) not found: {roles}', {
            roles: resolution.missingRequired.map((r) => t(ROLE_LABEL[r])).join(', '),
          })}
        </Callout>
      )}

      {daLuuMau && (
        <Callout tone="info" size="sm">
          {t('Template file saved: {path}', { path: daLuuMau })}
        </Callout>
      )}
      {loiMau && (
        <Callout tone="error" size="sm">
          {loiMau}
        </Callout>
      )}

      {/* Xem trước 5 hàng đầu của chính file người dùng — cột ghi chữ A–Z, hàng tiêu đề tô nhạt,
          vai đã gán ghim dưới chữ cột. `text-mono-sm` vì đây là ô bảng tính, không phải văn xuôi. */}
      {preview.length > 0 && (
        <div className="overflow-x-auto rounded-card bg-surface shadow-resting">
          <table className="w-full text-left text-mono-sm text-ink">
            <thead className="bg-sunken text-ink-soft">
              <tr>
                <th className="px-2 py-1">#</th>
                {Array.from({ length: previewWidth }, (_, i) => {
                  const role = LOG_ROLES.find((rl) => resolution.roles[rl].index === i);
                  return (
                    <th key={i} className="px-2 py-1 whitespace-nowrap">
                      {colLetter(i)}
                      {role && (
                        <Chip size="micro" shape="square" tone="blue" icon={null} className="ml-1 align-middle">
                          {t(ROLE_LABEL[role])}
                        </Chip>
                      )}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {preview.map((row, ri) => (
                <tr
                  key={ri}
                  className={
                    resolution.headerRow === ri + 1
                      ? 'bg-brand-tint'
                      : ri + 1 < resolution.dataStartRow
                        ? 'text-ink-mute'
                        : ''
                  }
                >
                  <td className="px-2 py-1 text-ink-soft">{ri + 1}</td>
                  {Array.from({ length: previewWidth }, (_, ci) => (
                    <td key={ci} className="max-w-[160px] truncate px-2 py-1" title={row[ci] || undefined}>
                      {row[ci] ?? ''}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
