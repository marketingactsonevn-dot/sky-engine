import type { MusicTrack } from '../types';
import type { MusicAddIn } from '../engine/types';
import { buildAudioTracksArgs } from '../engine/ffmpegArgs';
import { chuanHoa, coMoc } from '../core/duongCong';
import { rateCuaClip } from '../core/tocDo';
import { duongGiongSach } from '../core/giongSach';

export interface AudioTracksPlan { tracks: MusicAddIn[]; duration: number; padded: number }

/** Unmuted Audio lane only. Never inherit video KEEP, merge groups, or project output stamps. */
export function planAudioTracks(tracks: readonly MusicTrack[]): AudioTracksPlan {
  const audible = tracks.filter(track => !track.isMuted && track.duration !== 0);
  if (!audible.length) throw new Error('No unmuted audio tracks to export.');
  let duration = 0, padded = 0;
  const planned = audible.map(track => {
    // File giọng sạch (C10) nếu dải đang dùng — cùng một câu hỏi với mọi cửa trộn của `mediaExportService`.
    const path = duongGiongSach(track) ?? track.sourcePath;
    if (!path || path.startsWith('web:')) throw new Error(`This audio track needs a local file: ${track.title}`);
    const offset = track.sourceOffsetSec ?? 0;
    if (![track.startTime, track.duration, track.volume, offset].every(Number.isFinite) || track.startTime < 0 || track.duration < 0 || offset < 0)
      throw new Error(`Invalid audio timing: ${track.title}`);
    const endSec = track.startTime + track.duration;
    if (!Number.isFinite(endSec)) throw new Error(`Invalid audio timing: ${track.title}`);
    duration = Math.max(duration, endSec);
    const rate = rateCuaClip(track);
    if ((track.sourceDurationSec ?? 0) > 0 && offset + track.duration * rate > track.sourceDurationSec! + .001) padded++;
    return {
      path, startSec: track.startTime, endSec, sourceOffsetSec: offset,
      volume: track.volume, fadeInSec: track.fadeInSec ?? 0, fadeOutSec: track.fadeOutSec ?? 0,
      fullDurationSec: track.duration,
      ...(track.tocDo ? { tocDo: { ...track.tocDo } } : {}),
      ...(coMoc(track.duongCong?.amLuong) ? { duongCong: { amLuong: chuanHoa(track.duongCong!.amLuong) } } : {}),
    } satisfies MusicAddIn;
  });
  return { tracks: planned, duration, padded };
}

export function audioTracksArgs(plan: AudioTracksPlan, outputPath: string): string[] {
  return buildAudioTracksArgs(plan.tracks, plan.duration, outputPath);
}
