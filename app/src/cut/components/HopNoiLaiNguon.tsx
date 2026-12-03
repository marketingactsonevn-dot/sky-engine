/**
 * HỘP «TÌM LẠI FILE BỊ THIẾU» — hiện khi mở dự án / khôi phục phiên mà file đã rời chỗ cũ
 * (HM-FC-04). Trạng thái và điều phối ở `services/noiLaiService.ts`; luật khớp ở
 * `core/noiLaiNguon.ts`. Hộp này chỉ vẽ và chuyển cú bấm.
 *
 * KHUÔN: vỏ `DialogShell` (§H) cỡ `lg`, họ hộp Q12 — tiêu đề + mục đích một dòng · thân phẳng trên
 * canvas · tóm tắt ở ổ trái chân («Tìm thấy 3/4 file · 27 clip dùng chúng») · Bỏ qua + nút chính ở
 * ổ phải. Nút chính TẮT theo tính hợp lệ thật (chưa nối được file nào ⇒ tắt). Trong lúc quét, cả ba
 * cửa đóng hộp khoá (`closeDisabled`) — nút «Dừng» là cửa ra, cú quét không bị bỏ mồ côi.
 *
 * MỖI DÒNG MỘT FILE, MỘT TRẠNG THÁI: chip trạng thái bên phải (xanh = nối được, kể cả «đã chọn»;
 * xanh dương «theo tên» khi dự án không lưu dung lượng của loại file ấy — nói rõ mức chắc chắn;
 * hổ phách = cần người quyết; xám = chưa tìm/không thấy). Dòng mơ hồ mang một ô chọn — máy không
 * bao giờ tự chọn giữa hai file cùng đủ điều kiện.
 */
import React, { useEffect } from 'react';
import { Clapperboard, Film, FolderSearch, Image as ImageIcon, Music, Square } from 'lucide-react';

import { useT } from '../../lib/i18n';
import type { TFunction } from '../../lib/i18n';
import {
  apNoiLai,
  bangNoiLai,
  boQuaNoiLai,
  chonFileThuCong,
  chonUngVien,
  dungQuet,
  ganHopNoiLai,
  soClipDaNoi,
  timTrongThuMuc,
  useNoiLai,
} from '../services/noiLaiService';
import type { HangNoiLai, LanQuet } from '../services/noiLaiService';
import type { VaiFile } from '../core/noiLaiNguon';
import { Button, Callout, Chip, DialogShell, ListRow, ProgressBar, SectionLabel, Select, Toolbar } from './ui';
import type { ChipTone } from './ui';

const ICON_VAI: Record<VaiFile, React.ReactNode> = {
  nguon: <Film className="size-4 text-ink-soft" aria-hidden="true" />,
  broll: <Clapperboard className="size-4 text-ink-soft" aria-hidden="true" />,
  anh: <ImageIcon className="size-4 text-ink-soft" aria-hidden="true" />,
  nhac: <Music className="size-4 text-ink-soft" aria-hidden="true" />,
};

function nhanVai(t: TFunction, vai: VaiFile): string {
  if (vai === 'nguon') return t('Source video');
  if (vai === 'broll') return t('B-roll');
  if (vai === 'anh') return t('Image');
  return t('Music');
}

function chipTrangThai(t: TFunction, h: HangNoiLai): { tone: ChipTone; nhan: string; goiY?: string } {
  if (h.chon) return { tone: 'green', nhan: t('Chosen') };
  const r = h.ketQua;
  if (!r) return { tone: 'neutral', nhan: t('Not searched') };
  if (r.lyDo === 'khop') {
    if (r.theo === 'ten') {
      return { tone: 'blue', nhan: t('By name'), goiY: t('Matched by name only - the project does not record the size of this kind of file.') };
    }
    return { tone: 'green', nhan: t('Found') };
  }
  if (r.lyDo === 'mo-ho') return { tone: 'amber', nhan: t('Pick one') };
  if (r.lyDo === 'khac-dung-luong') return { tone: 'amber', nhan: t('Different size') };
  return { tone: 'neutral', nhan: t('Not found') };
}

/** Dòng phụ: đường đã chọn tay · ô chọn (mơ hồ) · đường mới (khớp) · lời giải thích · đường cũ. */
function DongPhu({ t, h }: { t: TFunction; h: HangNoiLai }): React.ReactElement {
  const r = h.ketQua;
  if (r?.lyDo === 'mo-ho' && (!h.chon || r.ungVien.includes(h.chon))) {
    return (
      <Select
        size="sm"
        mono
        wrapperClassName="mt-1"
        aria-label={t('Choose the file for {name}', { name: h.file.ten })}
        value={h.chon ?? ''}
        onChange={(e) => chonUngVien(h.file.duong, e.currentTarget.value)}
      >
        <option value="">{t('{count} files match - choose one', { count: r.ungVien.length })}</option>
        {r.ungVien.map((duong) => (
          <option key={duong} value={duong}>
            {duong}
          </option>
        ))}
      </Select>
    );
  }
  if (h.chon) {
    return (
      <span className="block truncate text-mono-sm text-ink" title={h.chon}>
        {h.chon}
      </span>
    );
  }
  if (r?.lyDo === 'khac-dung-luong') {
    return <span className="text-caption text-ink-soft">{t('{count} file(s) with this name, but a different size - not linked', { count: r.ungVien.length })}</span>;
  }
  if (r?.lyDo === 'khong-thay') {
    return <span className="text-caption text-ink-soft">{t('Not in the folders searched so far')}</span>;
  }
  const duong = r?.lyDo === 'khop' ? r.duong ?? '' : h.file.duong;
  return (
    <span className="block truncate text-mono-sm text-ink-mute" title={duong}>
      {duong}
    </span>
  );
}

function dongLanQuet(t: TFunction, lq: LanQuet): string {
  if (lq.daHuy) return t('Search stopped - {count} items checked in {folder}', { count: lq.soMuc, folder: lq.thuMuc });
  const cau = t('{count} items checked in {folder}', { count: lq.soMuc, folder: lq.thuMuc });
  return lq.soThuMucLoi > 0 ? `${cau} · ${t('{count} folder(s) could not be opened', { count: lq.soThuMucLoi })}` : cau;
}

export function HopNoiLaiNguon(): React.ReactElement | null {
  const t = useT();
  const mo = useNoiLai((s) => s.mo);
  const tenDuAn = useNoiLai((s) => s.tenDuAn);
  const hang = useNoiLai((s) => s.hang);
  const dangQuet = useNoiLai((s) => s.dangQuet);
  const lanQuetCuoi = useNoiLai((s) => s.lanQuetCuoi);
  const loi = useNoiLai((s) => s.loi);

  // Gắn hộp vào điều phối: không có hộp nào gắn thì mở dự án đi thẳng đường cũ (xem service).
  useEffect(() => ganHopNoiLai(), []);

  // Tóm tắt tính lại theo `hang` — `demClipDungFile` là một lượt qua mọi clip, chỉ chạy khi đổi.
  const soNoi = React.useMemo(() => bangNoiLai(hang).size, [hang]);
  const soClip = React.useMemo(() => (mo ? soClipDaNoi(hang) : 0), [mo, hang]);

  if (!mo) return null;
  const quet = dangQuet !== null;

  return (
    <DialogShell
      width="lg"
      title={t('Find missing files')}
      subtitle={t('{name} - {count} file(s) are not where the project expects them', { name: tenDuAn, count: hang.length })}
      onClose={boQuaNoiLai}
      closeDisabled={quet}
      closeLabel={t('Skip relinking')}
      data-hop-noi-lai=""
      summary={t('Found {count}/{total} file(s) · {clips} clip(s) use them', { count: soNoi, total: hang.length, clips: soClip })}
      actions={
        <>
          <Button variant="secondary" onClick={boQuaNoiLai} disabled={quet}>
            {t('Skip')}
          </Button>
          <Button variant="primary" onClick={apNoiLai} disabled={quet || soNoi === 0} data-noi-lai-ap="">
            {t('Relink {count} file(s)', { count: soNoi })}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-2">
        <Toolbar grow>
          <span className="min-w-0 truncate text-caption text-ink-soft" title={quet ? dangQuet.thuMuc : lanQuetCuoi?.thuMuc}>
            {quet
              ? t('Searching {folder}…', { folder: dangQuet.thuMuc })
              : lanQuetCuoi
                ? dongLanQuet(t, lanQuetCuoi)
                : t('Pick the folder that holds the footage - subfolders are searched too.')}
          </span>
          {quet ? (
            <Button size="sm" variant="secondary" icon={<Square />} onClick={dungQuet}>
              {t('Stop')}
            </Button>
          ) : (
            <Button size="sm" variant="secondary" icon={<FolderSearch />} onClick={() => void timTrongThuMuc()} data-noi-lai-tim="">
              {t('Search a folder…')}
            </Button>
          )}
        </Toolbar>
        {quet ? <ProgressBar indeterminate size="sm" aria-label={t('Searching {folder}…', { folder: dangQuet.thuMuc })} /> : null}
      </div>

      {!quet && lanQuetCuoi?.chamTran ? (
        <Callout tone="warn" size="sm">
          {t('That folder is very large - the search stopped after {count} items. Pick a narrower folder.', { count: lanQuetCuoi.soMuc })}
        </Callout>
      ) : null}
      {loi ? (
        <Callout tone="error" size="sm">
          {loi}
        </Callout>
      ) : null}

      <div className="flex flex-col gap-2">
        <SectionLabel size="xs">{t('Missing files')}</SectionLabel>
        {hang.map((h) => {
          const chip = chipTrangThai(t, h);
          return (
            <ListRow
              key={h.file.duong}
              data-noi-lai-hang={h.file.duong}
              icon={ICON_VAI[h.file.vai]}
              tooltip={nhanVai(t, h.file.vai)}
              title={h.file.ten}
              subtitle={<DongPhu t={t} h={h} />}
              trailing={
                <span className="flex shrink-0 items-center gap-2">
                  <span className="text-mono-sm text-ink-mute">{t('{count} clip(s)', { count: h.soClip })}</span>
                  <Chip tone={chip.tone} title={chip.goiY}>
                    {chip.nhan}
                  </Chip>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={quet}
                    onClick={() => void chonFileThuCong(h.file.duong)}
                    data-noi-lai-chon={h.file.duong}
                    title={t('Pick a replacement file for {name}', { name: h.file.ten })}
                  >
                    {t('Pick file…')}
                  </Button>
                </span>
              }
            />
          );
        })}
      </div>
    </DialogShell>
  );
}
