/**
 * «GẦN ĐÂY» — lịch sử tải của các phiên trước (DL-12, 22/08), nhóm gập trong cột tuỳ chọn.
 *
 * Chỉ là DANH SÁCH KẾT QUẢ (title · ngày · nút mở file / mở Finder / mở Fast Cut), KHÔNG phải
 * hàng đợi: không có nút «tải lại», không có trạng thái. The queue is still not saved; only this
 * results list is kept across sessions — see `services/historyService.ts`.
 *
 * File có thể đã bị xoá/dời: nút mở vẫn bấm được, lỗi của Finder đi ra toast như các nút trên
 * dòng DONE — không dò `exists` trước từng mục (50 lượt IPC mỗi lần mở nhóm là quá đắt cho một
 * thông tin Finder sẽ nói ngay khi bấm).
 */
import { useState } from 'react';
import { FolderOpen, Play, Scissors } from 'lucide-react';
import { Button, Callout, IconButton, ListRow } from '../../components/ui';
import { useT } from '../../lib/i18n';
import { useStore } from '../store/useStore';
import * as native from '../engine/native';
import { notify, openInFastCut } from '../host';
import { isVideoFile } from '../core/videoFile';
import { formatHistoryDate } from '../core/format';

export interface RecentDownloadsProps {
  /**
   * Bày `gioiHan` mục đầu — bản XEM NHANH (brief §4.1 mục 6: «tối đa vài mục»). Lịch sử dài hơn
   * thì có nút «Xem cả N» BUNG TẠI CHỖ (10/09 tối: rail «History» đã bỏ theo lệnh Boss, nên bản
   * đầy đủ sống ngay trong nhóm này) và «Thu gọn» để về bản ngắn. Nút «Xoá danh sách» chỉ hiện ở
   * bản đầy đủ — xoá cả sổ từ một bản xem nhanh 5 mục là một nút phá huỷ đứng sai chỗ.
   */
  gioiHan?: number;
}

export function RecentDownloads({ gioiHan }: RecentDownloadsProps = {}) {
  const t = useT();
  const history = useStore((s) => s.history);
  const clearHistory = useStore((s) => s.clearHistory);
  const [moRong, setMoRong] = useState(false);
  const bay = gioiHan === undefined || moRong ? history : history.slice(0, gioiHan);
  const conAn = history.length - bay.length;

  const open = (path: string, reveal: boolean) => {
    void (reveal ? native.revealInFinder(path) : native.openPath(path)).catch((cause) => {
      notify('warn', cause instanceof Error ? cause.message : String(cause));
    });
  };

  if (history.length === 0) {
    return (
      /* Một dòng ngắn thường trực; lời giải thích vào tooltip (chuẩn hoá 04/09 — bớt chữ thường trực). */
      <Callout tone="neutral" size="sm" tooltip={t('Finished files are listed here, across sessions.')}>
        {t('Nothing downloaded yet.')}
      </Callout>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      {bay.map((entry) => (
        <ListRow
          key={entry.outputPath}
          data-history-row=""
          title={entry.title}
          tooltip={entry.outputPath}
          subtitle={<span className="text-mono-sm">{formatHistoryDate(entry.at)}</span>}
          trailing={
            <>
              <IconButton
                variant="secondary"
                size="sm"
                aria-label={t('Open the downloaded file')}
                title={entry.outputPath}
                onClick={() => open(entry.outputPath, false)}
              >
                <Play />
              </IconButton>
              <IconButton
                variant="secondary"
                size="sm"
                aria-label={t('Show the file in Finder')}
                title={t('Show in Finder')}
                onClick={() => open(entry.outputPath, true)}
              >
                <FolderOpen />
              </IconButton>
              <IconButton
                variant="secondary"
                size="sm"
                disabled={!isVideoFile(entry.outputPath)}
                aria-label={t('Open in Fast Cut')}
                title={
                  isVideoFile(entry.outputPath)
                    ? t('Open in Fast Cut — the file becomes the cut source')
                    : t('Fast Cut cannot open this format')
                }
                onClick={() => openInFastCut(entry.outputPath)}
              >
                <Scissors />
              </IconButton>
            </>
          }
        />
      ))}
      <div className="flex justify-end gap-1" data-download-recent-chan="">
        {conAn > 0 ? (
          <Button size="sm" variant="ghost" onClick={() => setMoRong(true)} title={t('Show every finished download, across sessions')}>
            {t('Show all {count}', { count: history.length })}
          </Button>
        ) : (
          <>
            {moRong && gioiHan !== undefined && history.length > gioiHan ? (
              <Button size="sm" variant="ghost" onClick={() => setMoRong(false)}>
                {t('Show fewer')}
              </Button>
            ) : null}
            <Button size="sm" variant="ghost" onClick={clearHistory} title={t('Only the list is cleared — files on disk stay')}>
              {t('Clear the list')}
            </Button>
          </>
        )}
      </div>
    </div>
  );
}
