import type { MusicTrack, OverlayItem } from '../types';
import type { MusicAddIn } from '../engine/types';
import { buildAudioTracksArgs } from '../engine/ffmpegArgs';
import { chuanHoa, coMoc } from '../core/duongCong';
import { rateCuaClip } from '../core/tocDo';
import { duongGiongSach } from '../core/giongSach';
import { tiengBrollCua } from '../core/tiengBroll';

export interface AudioTracksPlan {
  tracks: MusicAddIn[];
  duration: number;
  padded: number;
  /** Số đường tiếng đến từ clip B-roll có bật `tiengBroll > 0` (để lớp gọi có thể kiểm tra luồng tiếng). */
  brollPaths?: string[];
}

/** Unmuted Audio lane + B-roll clips with enabled audio (`tiengBroll > 0`). Never inherit master video KEEP or merge groups. */
export function planAudioTracks(tracks: readonly MusicTrack[], overlays: readonly OverlayItem[] = []): AudioTracksPlan {
  const audible = tracks.filter(track => !track.isMuted && track.duration !== 0);
  const audibleBrolls = overlays.filter(ov => ov.type === 'video' && tiengBrollCua(ov) > 0 && ov.duration !== 0);
  if (!audible.length && !audibleBrolls.length) throw new Error('No unmuted audio tracks to export.');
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

  const brollPaths: string[] = [];
  for (const ov of audibleBrolls) {
    const path = ov.sourcePath;
    const label = path?.split(/[\\/]/).pop() || ov.text || ov.id;
    if (!path || path.startsWith('web:')) throw new Error(`This audio track needs a local file: ${label}`);
    const offset = ov.sourceInSec ?? 0;
    const volume = tiengBrollCua(ov);
    if (![ov.startTime, ov.duration, volume, offset].every(Number.isFinite) || ov.startTime < 0 || ov.duration < 0 || offset < 0)
      throw new Error(`Invalid audio timing: ${label}`);
    const endSec = ov.startTime + ov.duration;
    if (!Number.isFinite(endSec)) throw new Error(`Invalid audio timing: ${label}`);
    duration = Math.max(duration, endSec);
    const rate = rateCuaClip(ov);
    if ((ov.sourceDurationSec ?? 0) > 0 && offset + ov.duration * rate > ov.sourceDurationSec! + .001) padded++;
    brollPaths.push(path);
    planned.push({
      path,
      startSec: ov.startTime,
      endSec,
      sourceOffsetSec: offset,
      volume,
      fadeInSec: 0,
      fadeOutSec: 0,
      fullDurationSec: ov.duration,
      ...(ov.tocDo ? { tocDo: { ...ov.tocDo } } : {}),
    } satisfies MusicAddIn);
  }
  return { tracks: planned, duration, padded, ...(brollPaths.length ? { brollPaths } : {}) };
}

export function audioTracksArgs(plan: AudioTracksPlan, outputPath: string): string[] {
  return buildAudioTracksArgs(plan.tracks, plan.duration, outputPath);
}
