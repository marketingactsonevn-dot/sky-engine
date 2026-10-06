/**
 * Why CUT is not available, in the order the operator has to fix them. `null` means go.
 *
 * One answer, shared by every control that offers to start a batch. There are two of them — the
 * header's START_RENDER and the sidebar's — and they used to compute it separately: the header
 * honoured the whole list (no FFmpeg, no source, nothing KEEP, no output folder, a build that cannot
 * cut) while the sidebar checked only "is anything KEEP". The same command was therefore live in one
 * place and dead in the other at the same moment, with the sidebar's tooltip promising to open a
 * dialog the header's tooltip said was blocked.
 *
 * A hook rather than a plain function so it can subscribe narrowly; in its own file rather than in
 * `Header.tsx` because a module that exports both a component and a non-component makes Vite Fast
 * Refresh full-reload the page on every edit, which throws away the in-memory cut list.
 */

import { useMemo } from 'react';
import { useStore } from '../store/useStore';
import { engine } from '../engine';
import { getLang, translate, useT } from '../../lib/i18n';

/** Said the same way everywhere a missing FFmpeg can surface. The consequence, not the mechanism. */
export const FFMPEG_MISSING_MESSAGE =
  'FFmpeg is missing: clips cannot be cut until FFmpeg is installed. You can still build the cut list and save a script.';

/** The same sentence in the current UI language — for call sites outside a React render (notify, titles built in handlers). */
export function ffmpegMissingMessage(): string {
  return translate(getLang(), FFMPEG_MISSING_MESSAGE);
}

export function useRenderBlockedReason(): string | null {
  const t = useT();
  const ffmpegAvailable = useStore((s) => s.ffmpegAvailable);
  const sourceRef = useStore((s) => s.sourceRef);
  const outputDir = useStore((s) => s.cutSettings.outputDir);
  // The source bar and section headers are drawings, not clips: neither is ever written, so neither
  // may make the button look armed. Before a log is imported the bar is the only thing on the track.
  const retainedCount = useStore(
    (s) => s.segments.filter((seg) => seg.isRetained && !seg.isSource && !seg.isGroup).length,
  );

  return useMemo(() => {
    if (!engine.capabilities.canCut) {
      return t('This build cannot run FFmpeg. Use EXPORT_SCRIPT and run the file on a machine with FFmpeg, or open the desktop app.');
    }
    if (ffmpegAvailable === false) {
      return `${t(FFMPEG_MISSING_MESSAGE)} ${t('Install it, make sure it is on the PATH, then restart the app.')}`;
    }
    if (!sourceRef) return t('Load the master video first - there is nothing to cut from.');
    if (retainedCount === 0) {
      return t('No clip is marked KEEP. Import a shooting log or tick at least one clip.');
    }
    if (!outputDir) {
      return t('Choose an output folder first - the folder button in this bar, or CONTROL_CENTER.');
    }
    return null;
  }, [t, ffmpegAvailable, sourceRef, retainedCount, outputDir]);
}
