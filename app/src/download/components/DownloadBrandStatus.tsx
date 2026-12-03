import { AlertTriangle } from 'lucide-react';
import { Chip } from '../../components/ui';
import { useT } from '../../lib/i18n';
import { APP_VERSION, APP_VERSION_SHORT } from '../../lib/phienBan';
import { useStore } from '../store/useStore';

export function DownloadBrandStatus() {
  const t = useT();
  const ytdlp = useStore((s) => s.ytdlp);
  const broken = ytdlp !== null && !ytdlp.ok;

  return (
    <>
      <Chip className="shrink-0" shape="square" title={`Download::Engine ${APP_VERSION}`}>
        {APP_VERSION_SHORT}
      </Chip>
      {broken && (
        <Chip
          tone="red"
          shape="square"
          icon={<AlertTriangle />}
          title={t('yt-dlp is missing — downloads are unavailable')}
        >
          yt-dlp
        </Chip>
      )}
    </>
  );
}
