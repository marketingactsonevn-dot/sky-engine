import { FolderOpen, Play, Scissors } from 'lucide-react';
import { Button, Callout, IconButton, ListRow } from '../../components/ui';
import { useT } from '../../lib/i18n';
import { useStore } from '../store/useStore';
import * as native from '../engine/native';
import { notify, openInFastCut } from '../host';
import { isVideoFile } from '../core/videoFile';
import { formatHistoryDate } from '../core/format';

export function RecentDownloads() {
  const t = useT();
  const history = useStore((s) => s.history);
  const clearHistory = useStore((s) => s.clearHistory);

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
      {history.map((entry) => (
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
        <Button size="sm" variant="ghost" onClick={clearHistory} title={t('Only the list is cleared — files on disk stay')}>
          {t('Clear the list')}
        </Button>
      </div>
    </div>
  );
}
