/** Cửa store → save/open → exporter, và đọc pixel video thật sau chuyển động. */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chuanBienDoi, bienDoiTai, dauBienDoi } from '../../src/cut/core/bienDoiClip';
import { useStore } from '../../src/cut/store/useStore';
import { segmentFingerprint } from '../../src/cut/core/fingerprint';
import { buildCutArgs, parseProbeOutput } from '../../src/cut/engine/ffmpegArgs';
import { resolveClipAddIns } from '../../src/cut/services/mediaExportService';
import { buildProjectDocument, parseProjectDocument } from '../../src/cut/services/projectSchema';
import { DEFAULT_RENDER_SETTINGS } from '../../src/cut/core/types';
import type { VideoSegment } from '../../src/cut/types';

const clip: VideoSegment = { id: 'motion', startTime: 0, endTime: 4, timelineStart: 0, tag: 'Motion', isRetained: true };
const motion = chuanBienDoi({ co: 50, duongCong: { x: [{ tSec: 0, giaTri: 25 }, { tSec: 4, giaTri: 75 }] } })!;
assert.equal(dauBienDoi(chuanBienDoi({ co: 100 })), '');
assert.equal(bienDoiTai(motion, 2).x, 50);
assert.notEqual(segmentFingerprint(clip, undefined, { overlays: '', music: '' }, DEFAULT_RENDER_SETTINGS), segmentFingerprint({ ...clip, bienDoi: motion }, undefined, { overlays: '', music: '' }, DEFAULT_RENDER_SETTINGS));
assert.equal(chuanBienDoi({ co: Infinity, x: 900 })?.x, 200);
useStore.setState({ segments: [{ ...clip, bienDoi: motion }], sources: [], videoDuration: 4 });
useStore.getState().splitSegmentAt('motion', 2);
const halves = useStore.getState().segments;
assert.equal(halves.length, 2);
assert.equal(bienDoiTai(halves[1].bienDoi, 0).x, 50);
assert.equal(bienDoiTai(halves[1].bienDoi, 1).x, 62.5);
useStore.getState().setSegmentTocDo(halves[1].id, { rate: 2, giuCaoDo: true });
assert.equal(bienDoiTai(useStore.getState().segments[1].bienDoi, .5).x, 62.5);
useStore.setState({ segments: [{ ...clip, bienDoi: motion }] });
useStore.getState().updateSegment('motion', { startTime: 1 });
assert.equal(bienDoiTai(useStore.getState().segments[0].bienDoi, 0).x, 37.5);
const restored = parseProjectDocument(JSON.stringify(buildProjectDocument(useStore.getState())));
assert.ok(restored);
assert.deepEqual(restored.segments[0].bienDoi, useStore.getState().segments[0].bienDoi);
const addIns = resolveClipAddIns({ ...clip, bienDoi: motion }, { overlays: [], musicTracks: [] }).addIns;
assert.ok(addIns?.bienDoi);

const ff = resolve('src-tauri/binaries/ffmpeg-aarch64-apple-darwin');
const fp = resolve('src-tauri/binaries/ffprobe-aarch64-apple-darwin');
const dir = mkdtempSync(join(tmpdir(), 'sky-motion-'));
try {
  const source = join(dir, 'source.mp4');
  execFileSync(ff, ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=red:s=320x240:r=30:d=4', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', source]);
  const probe = parseProbeOutput(execFileSync(fp, ['-v', 'error', '-show_format', '-show_streams', '-of', 'json', source], { encoding: 'utf8' }));
  const render = (name: string, bienDoi = motion, rate = 1) => {
    const out = join(dir, name + '.mp4');
    const argv = buildCutArgs({ inputPath: source, outputPath: out, start: 0, end: 4, mode: 'copy', settings: { ...DEFAULT_RENDER_SETTINGS, encoder: 'h264' }, probe,
      addIns: { bienDoi, ...(rate !== 1 ? { tocDo: { rate, giuCaoDo: true } } : {}) } });
    execFileSync(ff, argv, { stdio: 'pipe' });
    return out;
  };
  const pixel = (file: string, sec: number, x: number, y: number) => execFileSync(ff, ['-v', 'error', '-ss', String(sec), '-i', file, '-frames:v', '1', '-vf', `format=rgb24,crop=1:1:${x}:${y}`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']);
  const out = render('move');
  assert.ok(pixel(out, .1, 35, 120)[0] > 180);
  assert.ok(pixel(out, 3.8, 35, 120)[0] < 20);
  assert.ok(pixel(out, 3.8, 270, 120)[0] > 180);
  const zoom = render('zoom', chuanBienDoi({ duongCong: { co: [{ tSec: 0, giaTri: 25 }, { tSec: 4, giaTri: 100 }] } })!);
  assert.ok(pixel(zoom, .1, 50, 120)[0] < 20);
  assert.ok(pixel(zoom, 3.8, 50, 120)[0] > 180);
  const spin = render('rotate', chuanBienDoi({ co: 50, duongCong: { xoay: [{ tSec: 0, giaTri: 0 }, { tSec: 4, giaTri: 90 }] } })!);
  assert.ok(pixel(spin, .1, 232, 120)[0] > 180);
  assert.ok(pixel(spin, 3.8, 232, 120)[0] < 30);
  const quick = render('quick', motion, 2);
  assert.ok(pixel(quick, 1.8, 270, 120)[0] < 20); // mốc ở giây RA: tại 1,8s tâm chưa tới 75%.
  console.log('✓ Main-video motion: normalize, fingerprint, split/trim/speed, save/open, move/zoom/rotate pixels.');
} finally { rmSync(dir, { recursive: true, force: true }); }
