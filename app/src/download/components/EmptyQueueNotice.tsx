import { ClipboardPaste } from 'lucide-react';
import { Button } from '../../components/ui';
import { useT } from '../../lib/i18n';
import { O_LINK } from '../hooks/usePhimTatDownload';

export function EmptyQueueNotice() {
  const t = useT();
  return (
    <section className="studio-drop">
      <ClipboardPaste aria-hidden="true" className="size-6 text-brand-ink" />
      <h3>{t('Paste a link to start')}</h3>
      <p className="text-body">
        {t('Paste links into the box above — one video per line — or drop a link from the browser anywhere in this window.')}
      </p>
      <p className="text-caption">
        {t('The app downloads single videos. A playlist or channel link is refused with a note, never downloaded.')}
      </p>
      <Button size="sm" variant="primary" onClick={() => document.querySelector<HTMLInputElement>('[' + O_LINK + ']')?.focus()}>
        {t('Enter a video link')}
      </Button>
    </section>
  );
}
