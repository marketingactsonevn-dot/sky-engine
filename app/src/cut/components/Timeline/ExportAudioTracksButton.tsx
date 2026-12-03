import React from 'react';
import { Download, Square, LoaderCircle, Check, TriangleAlert } from 'lucide-react';
import { useT } from '../../../lib/i18n';
import { IconButton } from '../ui';
import { useStore } from '../../store/useStore';
import { useAudioTracksExport } from '../../store/audioTracksExport';
import { tiengBrollCua } from '../../core/tiengBroll';

/** Available with an audio-only timeline, independent of video KEEP or render eligibility. */
export function ExportAudioTracksButton(): React.ReactElement {
  const t = useT();
  const tracks = useStore(s => s.musicTracks);
  const overlays = useStore(s => s.overlays);
  const phase = useAudioTracksExport(s => s.phase);
  const progress = useAudioTracksExport(s => s.progress);
  const error = useAudioTracksExport(s => s.error);
  const path = useAudioTracksExport(s => s.path);
  const active = phase === 'choosing' || phase === 'running';
  const desktop = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
  const hasAudible = tracks.some(track => !track.isMuted && track.duration > 0)
    || overlays.some(ov => ov.type === 'video' && tiengBrollCua(ov) > 0 && ov.duration > 0);
  const title = !desktop ? t('Audio export requires the desktop app.')
    : active ? `${t('Stop audio export')} · ${Math.round(progress * 100)}%`
    : phase === 'error' ? error
    : phase === 'done' ? `${t('Audio tracks exported')}: ${path}`
    : t('Export audio tracks as a 48 kHz stereo float WAV, including gaps and tails. Embedded video audio is excluded.');
  return <span className="inline-flex items-center" role="status" aria-live="polite">
    <IconButton variant="secondary" size="sm" title={title}
      aria-label={active ? t('Stop audio export') : t('Export audio tracks (WAV)')}
      disabled={!desktop || (!active && !hasAudible)}
      onClick={() => { void (active ? useAudioTracksExport.getState().cancel() : useAudioTracksExport.getState().start(tracks, overlays)); }}>
      {phase === 'choosing' ? <LoaderCircle className="animate-spin" /> : active ? <Square /> : phase === 'done' ? <Check /> : phase === 'error' ? <TriangleAlert /> : <Download />}
    </IconButton>
    <span className="sr-only">{active ? `${Math.round(progress * 100)}%` : phase === 'done' ? t('Audio tracks exported') : phase === 'error' ? error : ''}</span>
  </span>;
}
