/** Focused audio-only export proof: real PCM plus job lifecycle with IPC negative controls. */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { webcrypto } from 'node:crypto';
import { planAudioTracks, audioTracksArgs } from '../../src/cut/services/audioTracksExport';
import type { MusicTrack, OverlayItem } from '../../src/cut/types';
import { useAudioTracksExport } from '../../src/cut/store/audioTracksExport';
import { mockIPC, clearMocks } from '@tauri-apps/api/mocks';
import { emit } from '@tauri-apps/api/event';

const dir = mkdtempSync(join(tmpdir(), 'sky-audio-export-'));
const ffmpeg = process.env.CUT_FFMPEG || resolve('src-tauri/binaries/ffmpeg-aarch64-apple-darwin');
function run(args: string[]) {
  const r = spawnSync(ffmpeg, args, { maxBuffer: 32 * 1024 * 1024 });
  assert.equal(r.status, 0, r.stderr.toString()); return r.stdout;
}
function wav(path: string, hz: number, silentHead = 0) {
  const n = 3 * 48000, data = Buffer.alloc(44 + n * 2);
  data.write('RIFF'); data.writeUInt32LE(data.length - 8, 4); data.write('WAVEfmt ', 8);
  data.writeUInt32LE(16, 16); data.writeUInt16LE(1, 20); data.writeUInt16LE(1, 22);
  data.writeUInt32LE(48000, 24); data.writeUInt32LE(96000, 28); data.writeUInt16LE(2, 32); data.writeUInt16LE(16, 34);
  data.write('data', 36); data.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) data.writeInt16LE(i < silentHead * 48000 ? 0 : Math.round(8192 * Math.sin(i / 48000 * hz * Math.PI * 2)), 44 + i * 2);
  writeFileSync(path, data);
}
const a = join(dir, 'first.wav'), b = join(dir, 'second.wav'), out = join(dir, 'out.wav');
const base: MusicTrack = { id: 'a', title: 'first', audioUrl: '', sourcePath: a, startTime: 1, duration: 2, volume: 1, isMuted: false,
  sourceOffsetSec: .5, sourceDurationSec: 3, tocDo: { rate: 2, giuCaoDo: true }, fadeInSec: .25,
  duongCong: { amLuong: [{ tSec: 0, giaTri: .5 }, { tSec: 2, giaTri: .5 }] } };
const second: MusicTrack = { ...base, id: 'b', title: 'second', sourcePath: b, startTime: 4, duration: 3, sourceOffsetSec: 0,
  tocDo: { rate: .5, giuCaoDo: false }, fadeInSec: .5, fadeOutSec: .5,
  duongCong: { amLuong: [{ tSec: 0, giaTri: .2 }, { tSec: 3, giaTri: .8 }] } };
try {
  wav(a, 220, .5); wav(b, 440);
  const plan = planAudioTracks([base, second, { ...base, id: 'muted', startTime: 20, isMuted: true }]);
  assert.equal(plan.duration, 7); assert.equal(plan.tracks.length, 2); assert.equal(plan.padded, 1);
  assert.throws(() => planAudioTracks([{ ...base, sourcePath: undefined }]), /local file/);
  assert.throws(() => planAudioTracks([{ ...base, duration: NaN }]), /timing/);
  assert.throws(() => planAudioTracks([{ ...base, isMuted: true }]), /No unmuted/);
  const args = audioTracksArgs(plan, out);
  assert.equal(args[0], '-n'); assert.ok(args.includes('pcm_f32le'));
  run(args);
  const pcm = run(['-v', 'error', '-i', out, '-ac', '1', '-f', 'f32le', '-']);
  const samples = new Float32Array(pcm.buffer, pcm.byteOffset, pcm.byteLength / 4);
  const rms = (start: number, end: number) => { let sum = 0, n = 0; for (let i = Math.round(start * 48000); i < Math.round(end * 48000); i++) { sum += samples[i] ** 2; n++; } return Math.sqrt(sum / n); };
  const hz = (start: number, end: number) => { let n = 0; for (let i = Math.round(start * 48000) + 1; i < Math.round(end * 48000); i++) if (samples[i - 1] <= 0 && samples[i] > 0) n++; return n / (end - start); };
  assert.ok(Math.abs(samples.length / 48000 - 7) < 1 / 48000);
  assert.equal(rms(0, .99), 0); assert.ok(rms(2.4, 3.99) < 1e-7, 'EOF gap must stay silent');
  const flat = rms(1.4, 1.9);
  assert.ok(flat > .08 && flat < .1, `flat keyframe .5 must override stale volume 1: ${flat}`);
  assert.ok(rms(1.01, 1.08) < flat * .4, 'fade-in must apply');
  assert.ok(Math.abs(hz(1.4, 1.9) - 220) < 5, '2x retain-pitch');
  assert.ok(Math.abs(hz(5, 6) - 220) < 3, '.5x change-pitch');
  assert.ok(rms(6, 6.3) > rms(4.7, 5) * 1.4, 'animated volume must grow');
  assert.ok(rms(6.92, 6.99) < rms(6, 6.3) * .3, 'tail fade must apply');
  // Old static-volume path produces twice the RMS. Explicit negative control validates sensitivity.
  const wrong = join(dir, 'wrong.wav');
  run(audioTracksArgs(planAudioTracks([{ ...base, duongCong: undefined }]), wrong));
  const wrongPcm = run(['-v', 'error', '-i', wrong, '-ss', '1.4', '-t', '0.5', '-ac', '1', '-f', 'f32le', '-']);
  let wrongSum = 0; for (let i = 0; i < wrongPcm.length; i += 4) wrongSum += wrongPcm.readFloatLE(i) ** 2;
  assert.ok(Math.sqrt(wrongSum / (wrongPcm.length / 4)) > flat * 1.9);
  const before = readFileSync(out); spawnSync(ffmpeg, args); assert.deepEqual(readFileSync(out), before, 'no overwrite');

  // B-roll overlay with `tiengBroll > 0` mixes into WAV lane export; muted B-roll (`tiengBroll: undefined`) is ignored.
  const brollOv: OverlayItem = {
    id: 'ov-broll', type: 'video', sourcePath: b, startTime: 1, duration: 2,
    positionX: 50, positionY: 50, opacity: 1, tiengBroll: 0.75, sourceInSec: 0, sourceDurationSec: 3,
  };
  const brollSilent: OverlayItem = { ...brollOv, id: 'ov-silent', tiengBroll: undefined, startTime: 10 };
  const brollPlan = planAudioTracks([], [brollOv, brollSilent]);
  assert.equal(brollPlan.tracks.length, 1);
  assert.equal(brollPlan.duration, 3);
  assert.equal(brollPlan.brollPaths?.length, 1);
  const brollWav = join(dir, 'broll.wav');
  run(audioTracksArgs(brollPlan, brollWav));
  const bPcm = run(['-v', 'error', '-i', brollWav, '-ss', '1.2', '-t', '0.5', '-ac', '1', '-f', 'f32le', '-']);
  let bSum = 0; for (let i = 0; i < bPcm.length; i += 4) bSum += bPcm.readFloatLE(i) ** 2;
  assert.ok(Math.sqrt(bSum / (bPcm.length / 4)) > 0.1, 'B-roll audio must be audible in exported WAV');

  // Still frame export with literal `%d` in output path must write exact filename (via `-update 1`).
  const { buildXemThuMauArgs } = await import('../../src/cut/engine/ffmpegArgs');
  const vidSrc = join(dir, 'src.mp4');
  run(['-y', '-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=red:s=64x64:d=0.5', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', vidSrc]);
  const pctStill = join(dir, 'swatch_%d_frame.png');
  const swatchArgs = buildXemThuMauArgs({ inputPath: vidSrc, atSec: 0, outputPath: pctStill, lut: null });
  assert.ok(swatchArgs.includes('-update'), 'still export must include -update 1');
  run(swatchArgs);
  assert.ok(readFileSync(pctStill).length > 50, 'literal %d PNG must exist at exact path');

  console.log(`PASS real WAV + B-roll + %d still: 7s origin/gap/EOF/fades/volume/speed/pitch; flat RMS=${flat.toFixed(5)}; negative control + overwrite`);

  // Same store used by UI; mock only desktop transport, not job state or planning.
  (globalThis as any).window = { crypto: webcrypto };
  let runCount = 0, rejectRun: (reason: unknown) => void = () => {}, cancelId = '', runningId = '';
  mockIPC((cmd, payload: any) => {
    if (cmd === 'pick_output_dir') return dir;
    if (cmd === 'source_ref_for_path') return { path: payload.path };
    if (cmd === 'run_cut') { runCount++; runningId = payload.taskId; assert.equal(payload.args[0], '-n'); return new Promise((_, reject) => { rejectRun = reject; }); }
    if (cmd === 'cancel_cut') { cancelId = payload.taskId; rejectRun(new Error('cancelled')); return; }
    throw new Error(`Unexpected IPC ${cmd}`);
  }, { shouldMockEvents: true });
  const running = useAudioTracksExport.getState().start([base]);
  for (let n = 0; n < 100 && useAudioTracksExport.getState().phase !== 'running'; n++) await new Promise(r => setTimeout(r, 1));
  assert.equal(useAudioTracksExport.getState().phase, 'running');
  await useAudioTracksExport.getState().start([second]); assert.equal(runCount, 1, 'single job');
  await emit('cut-progress', { taskId: 'unrelated', outMicroseconds: 1000000 }); assert.equal(useAudioTracksExport.getState().progress, 0);
  await emit('cut-progress', { taskId: runningId, outMicroseconds: 1500000 }); assert.equal(useAudioTracksExport.getState().progress, .5);
  await useAudioTracksExport.getState().cancel(); await running;
  assert.equal(cancelId, runningId); assert.equal(useAudioTracksExport.getState().phase, 'cancelled'); assert.equal(useAudioTracksExport.getState().taskId, null);
  mockIPC(cmd => cmd === 'pick_output_dir' ? dir : null, { shouldMockEvents: true });
  await useAudioTracksExport.getState().start([base]); assert.equal(useAudioTracksExport.getState().phase, 'error'); assert.match(useAudioTracksExport.getState().error, /unavailable/);
  clearMocks(); delete (globalThis as any).window;
  await useAudioTracksExport.getState().start([base]); assert.match(useAudioTracksExport.getState().error, /desktop/);
  console.log('PASS job lifecycle: duplicate start, event identity/progress, cancel, missing source, web refusal; no project state writes');
} finally { rmSync(dir, { recursive: true, force: true }); }
