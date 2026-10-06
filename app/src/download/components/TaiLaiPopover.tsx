/**
 * HỘP «TẢI LẠI» — DL-02 (10/09, gói B, brief §4.4). Bung từ nút ↻ trên một mục `done`.
 *
 * Ca chính của brief: tải MP3 → xong → bấm ↻ → chọn Video + mức → có file video, KHÔNG dán lại
 * link. Hộp này dùng lại ĐÚNG hai thang chọn của cột tuỳ chọn (`ChonChatLuong`) và ô thư mục
 * (cùng dáng «Save to»), rồi mới có một nút xác nhận — KHÔNG tự chạy bằng thiết lập cũ trước khi
 * người dùng bấm (§4.4 mục 2).
 *
 * Giá trị ban đầu = BẢN CHỤP của lượt đã chạy (`item.settings`), không phải thiết lập chung: người
 * ta thường muốn «như lần trước nhưng đổi một thứ», và bản chụp là thứ họ vừa nhìn thấy trên chip.
 *
 * CHỐNG BẤM ĐÚP (§4.4 mục 6): nút xác nhận `disabled` ngay trong cú bấm đầu (`daGui`), và tầng
 * store còn một cửa nữa — `redownloadItem` chỉ nhận mục đang `done`, mà cú gọi đầu đã đổi trạng
 * thái đồng bộ. Hai lớp, hai lý do: lớp UI để mắt thấy nút chết, lớp store để bàn phím/automation
 * cũng không tạo hai lượt.
 */
import { useState } from 'react';
import { Folder, RotateCcw } from 'lucide-react';
import { Button, Toolbar } from '../../components/ui';
import { useT } from '../../lib/i18n';
import type { AudioFormat, QualityLevel, QueueItem, TaiLaiChon } from '../core/types';
import { useStore } from '../store/useStore';
import * as native from '../engine/native';
import { notify } from '../host';
import { ChonChatLuong } from './ChonChatLuong';

export function TaiLaiPopover({ item, onDong }: { item: QueueItem; onDong: () => void }) {
  const t = useT();
  const macDinh = useStore((s) => s.settings);
  const redownloadItem = useStore((s) => s.redownloadItem);
  const goc = item.settings ?? macDinh;
  const [chon, setChon] = useState<TaiLaiChon>({
    quality: goc.quality,
    audioFormat: goc.audioFormat,
    outputDir: goc.outputDir,
  });
  const [picking, setPicking] = useState(false);
  const [daGui, setDaGui] = useState(false);

  const pickFolder = async () => {
    if (picking) return;
    setPicking(true);
    try {
      const dir = await native.pickDownloadDir();
      if (dir) setChon((c) => ({ ...c, outputDir: dir }));
    } catch (cause) {
      notify('warn', cause instanceof Error ? cause.message : String(cause));
    } finally {
      setPicking(false);
    }
  };

  const gui = () => {
    if (daGui) return;
    setDaGui(true);
    redownloadItem(item.id, chon);
    onDong();
  };

  const thuMuc = chon.outputDir || t('Mac Downloads folder');

  return (
    <div
      className="flex flex-col gap-3"
      data-download-tailai=""
      /* Cú bấm trong hộp KHÔNG được đổi mục đang chọn của hàng đợi (dòng cha là `role=button`). */
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
    >
      <div className="flex min-w-0 flex-col">
        <span className="text-body-md text-ink">{t('Re-download')}</span>
        <span className="truncate text-caption text-ink-soft" title={item.title ?? item.url}>
          {item.title ?? item.url}
        </span>
      </div>

      <div className="flex flex-col gap-2">
        <ChonChatLuong
          quality={chon.quality}
          audioFormat={chon.audioFormat}
          onChange={(p) => setChon((c) => ({ ...c, quality: p.quality as QualityLevel, audioFormat: p.audioFormat as AudioFormat }))}
        />
      </div>

      <div className="flex items-center gap-2">
        <div
          className="flex h-control-md min-w-0 flex-1 items-center gap-2 rounded-control bg-sunken px-3"
          title={thuMuc}
        >
          <Folder aria-hidden className="size-4 shrink-0 text-ink-soft" />
          <span className="min-w-0 flex-1 truncate text-mono text-ink">{thuMuc}</span>
        </div>
        <Button size="sm" variant="ghost" onClick={() => void pickFolder()} disabled={picking}>
          {t('Change…')}
        </Button>
      </div>

      <Toolbar gap="between" grow>
        <span className="min-w-0 flex-1" />
        <Button size="sm" variant="ghost" onClick={onDong}>
          {t('Cancel')}
        </Button>
        <Button
          size="sm"
          variant="primary"
          icon={<RotateCcw />}
          disabled={daGui}
          title={t('Starts a new attempt for this link — the previous file is not touched')}
          onClick={gui}
        >
          {t('Start the re-download')}
        </Button>
      </Toolbar>
    </div>
  );
}
