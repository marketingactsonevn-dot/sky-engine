import { useMemo, useState } from 'react';
import { Film, Search } from 'lucide-react';
import { useT } from '../../lib/i18n';
import { formatDuration } from '../core/timecode';
import { useStore } from '../store/useStore';

export function ProjectIndex({ onChooseClip }: { onChooseClip: () => void }) {
  const t = useT();
  const sources = useStore(s => s.sources);
  const clips = useStore(s => s.segments);
  const selected = useStore(s => s.selectedSegmentId);
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(40);
  const needle = query.trim().toLocaleLowerCase();
  const rows = useMemo(() => needle
    ? clips.filter(clip => [clip.tag, clip.product].join(' ').toLocaleLowerCase().includes(needle))
    : clips, [clips, needle]);
  return <>
    <section className="project-section">
      <h3>{t('Source files')}<code>{sources.length}</code></h3>
      {sources.length ? <ul className="source-index">{sources.map(entry =>
        <li key={entry.id} title={entry.ref.path}><Film /><span>{entry.ref.name}</span></li>
      )}</ul> : <p>{t('No source loaded')}</p>}
    </section>
    <section className="project-section">
      <h3>{t('Clip index')}<code>{clips.length}</code></h3>
      {clips.length > 1 && <label className="index-search"><Search aria-hidden="true"/><input
        type="search" aria-label={t('Find clip')} placeholder={t('Find clip')}
        value={query} onChange={e => {setQuery(e.target.value); setLimit(40);}} /></label>}
      {rows.length ? <div className="clip-index">{rows.slice(0, limit).map((clip) =>
        <button key={clip.id} type="button" aria-pressed={selected === clip.id} onClick={() => {
          const state = useStore.getState();
          state.setSelectedSegmentId(clip.id);
          state.setCurrentTime(clip.timelineStart);
          onChooseClip();
        }}><code>{formatDuration(clip.timelineStart)}</code><span>{clip.tag || clip.product || t('Clip')}</span></button>
      )}{rows.length > limit && <button type="button" onClick={() => setLimit(n => n + 40)}>{t('Show more')}</button>}</div>
        : <p>{needle ? t('No matching clips') : t('No clips on timeline')}</p>}
    </section>
  </>;
}
