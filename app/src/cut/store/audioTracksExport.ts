import { create } from 'zustand';
import type { MusicTrack, OverlayItem } from '../types';
import { parseProbeOutput } from '../engine/ffmpegArgs';
import { audioTracksArgs, planAudioTracks } from '../services/audioTracksExport';

interface AudioExportState {
  phase: 'idle' | 'choosing' | 'running' | 'done' | 'cancelled' | 'error';
  progress: number;
  path: string;
  error: string;
  taskId: string | null;
  start: (tracks: readonly MusicTrack[], overlays?: readonly OverlayItem[]) => Promise<void>;
  cancel: () => Promise<void>;
}
let cancellation = false;

/** Outside project/history state: exporting audio cannot mark any video clip as up-to-date. */
export const useAudioTracksExport = create<AudioExportState>((set, get) => ({
  phase: 'idle', progress: 0, path: '', error: '', taskId: null,
  start: async (tracks, overlays = []) => {
    if (get().phase === 'choosing' || get().phase === 'running') return;
    cancellation = false;
    set({ phase: 'choosing', progress: 0, path: '', error: '', taskId: null });
    let unlisten: (() => void) | undefined;
    try {
      if (typeof window === 'undefined' || !('__TAURI_INTERNALS__' in window))
        throw new Error('Audio export requires the desktop app.');
      const plan = planAudioTracks(tracks, overlays);
      const { invoke } = await import('@tauri-apps/api/core');
      const directory = await invoke<string | null>('pick_output_dir');
      if (!directory || cancellation) { set({ phase: 'idle' }); return; }
      const brollSet = new Set(plan.brollPaths ?? []);
      const brollHasAudio = new Map<string, boolean>();
      for (const track of plan.tracks) {
        const source = await invoke<unknown>('source_ref_for_path', { path: track.path });
        if (!source) throw new Error(`Audio source is unavailable: ${track.path}`);
        if (brollSet.has(track.path) && !brollHasAudio.has(track.path)) {
          try {
            const raw = await invoke<string>('probe_source', { path: track.path });
            const info = parseProbeOutput(raw);
            brollHasAudio.set(track.path, info ? info.audio != null : true);
          } catch {
            brollHasAudio.set(track.path, true);
          }
        }
      }
      const activeTracks = brollSet.size
        ? plan.tracks.filter(tr => !brollSet.has(tr.path) || brollHasAudio.get(tr.path) !== false)
        : plan.tracks;
      if (!activeTracks.length) throw new Error('No unmuted audio tracks to export.');
      const activePlan = activeTracks.length === plan.tracks.length
        ? plan
        : { ...plan, tracks: activeTracks, duration: Math.max(...activeTracks.map(tr => tr.endSec)) };
      if (cancellation) { set({ phase: 'cancelled' }); return; }
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      const sep = directory.includes('\\') ? '\\' : '/';
      const path = `${directory.replace(/[\\/]+$/, '')}${sep}Audio tracks ${stamp}.wav`;
      const taskId = `audio-export:${stamp}`;
      const { listen } = await import('@tauri-apps/api/event');
      unlisten = await listen<{ taskId?: string; task_id?: string; outMicroseconds?: number; out_microseconds?: number }>('cut-progress', event => {
        const payload = event.payload;
        if ((payload.taskId ?? payload.task_id) !== taskId) return;
        const micros = payload.outMicroseconds ?? payload.out_microseconds ?? 0;
        set({ progress: Math.min(.99, Math.max(0, micros / 1e6 / activePlan.duration)) });
      });
      if (cancellation) { set({ phase: 'cancelled' }); return; }
      set({ phase: 'running', taskId, path });
      await invoke<number>('run_cut', { taskId, args: audioTracksArgs(activePlan, path) });
      set({ phase: 'done', progress: 1 });
    } catch (error) {
      set({ phase: cancellation ? 'cancelled' : 'error', error: String(error) });
    } finally { unlisten?.(); set({ taskId: null }); }
  },
  cancel: async () => {
    cancellation = true;
    const taskId = get().taskId;
    if (taskId) {
      const { invoke } = await import('@tauri-apps/api/core');
      try { await invoke('cancel_cut', { taskId }); } catch { /* Worker owns the final error state. */ }
    }
  },
}));
