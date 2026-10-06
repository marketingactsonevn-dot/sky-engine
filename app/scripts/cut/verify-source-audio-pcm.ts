/** Experimental PCM clock regression; no native/audibility claim. */
import assert from 'node:assert/strict';
import { PcmWindowPlayer, sourceAudioWindow, sourceAudioArgs, sourceAudioEnabled, sourceAudioRequestSupported, type PcmAudioRequest } from '../../src/cut/services/sourceAudioPcm';
const base: PcmAudioRequest = { key: 'rev1', inputPath: '/test.mp4', sourceTime: 3, sourceEnd: 50, rate: 1, preservePitch: true };
assert.equal(sourceAudioEnabled(), true, 'qualified 1x native path is enabled');
assert(sourceAudioRequestSupported(base));
for (const rate of [.25, .5, 2, 4]) assert.equal(sourceAudioRequestSupported({ ...base, rate }), false, 'retimed audio keeps media fallback');
assert.equal(sourceAudioWindow({ ...base, sourceTime: NaN }), null);
assert.equal(sourceAudioWindow({ ...base, sourceTime: 50 }), null);
assert.deepEqual([sourceAudioWindow({ ...base, rate: 2, sourceTime: 17 })!.sourceStart, sourceAudioWindow({ ...base, rate: 2, sourceTime: 17 })!.duration], [16, 8]);
assert.notEqual(sourceAudioWindow(base)!.key, sourceAudioWindow({ ...base, key: 'rev2' })!.key);
assert.notEqual(sourceAudioWindow(base)!.key, sourceAudioWindow({ ...base, preservePitch: false })!.key);
const nodes: { starts: number[][]; stopped: boolean; start(...args: number[]): void; stop(): void; connect(): void; disconnect(): void }[] = [];
let currentTime = 10, state = 'running', gain = 0;
const analyser = { fftSize: 256, connect() { return this; }, getFloatTimeDomainData(a: Float32Array) { a.fill(.125); } };
const context = { get currentTime() { return currentTime; }, get state() { return state; }, destination: {},
 createGain: () => ({ gain: { setTargetAtTime(v: number) { gain = v; } }, connect: () => analyser }),
 createAnalyser: () => analyser,
 createBufferSource() { const n = { starts: [] as number[][], stopped: false, start(...args: number[]) { this.starts.push(args); }, stop() { this.stopped = true; }, connect() {}, disconnect() {} }; nodes.push(n); return n; },
} as unknown as AudioContext;
const p = new PcmWindowPlayer(context);
const prepared = (req: PcmAudioRequest) => { const window = sourceAudioWindow(req)!; return { window, buffer: { duration: window.duration } as AudioBuffer }; };
const first = prepared(base), next = prepared({ ...base, sourceTime: 8 });
assert(p.sync(base, first, next, 1.5));
assert.deepEqual(nodes[0].starts[0], [10, 3, 5]);
assert.equal(gain, 1.5);
currentTime = 11;
assert(p.sync({ ...base, sourceTime: 4 }, first, next, 1));
assert.equal(nodes.length, 1, 'no restart on a healthy clock');
currentTime = 13.5;
p.sync({ ...base, sourceTime: 6.5 }, first, next, 1);
assert.deepEqual(nodes[1].starts[0], [15, 0, 8], 'next window starts on audio clock, independent of rAF');
currentTime = 15.005;
p.sync({ ...base, sourceTime: 7.98 }, first, next, .75);
assert.equal(nodes.length, 2, 'picture clock behind boundary must not replay old tail');
assert.equal(gain, .75, 'boundary grace still updates gain');
currentTime = 15.009;
p.sync({ ...base, sourceTime: 7.99 }, first, next, .75);
assert.equal(nodes.length, 2, 'repeated old-frame request preserves scheduled voice');
currentTime = 15.01;
p.sync({ ...base, sourceTime: 8.01 }, next, undefined, 1);
assert.equal(nodes.length, 2, 'promote scheduled window without duplicate samples');
assert(Math.abs(p.diagnostics().sourceTime! - 8.01) < 1e-6);
currentTime = 15.03;
p.sync({ ...base, sourceTime: 3 }, first, next, 1);
assert.equal(nodes.length, 3, 'seek backwards reschedules');
assert(nodes[1].stopped);
state = 'suspended';
assert.equal(p.sync(base, first, next, 1), false, 'fallback unless output context is running');
assert(nodes[2].stopped);
state = 'running';
const faster = { ...base, rate: 4, sourceTime: 12 };
p.sync(faster, prepared(faster), undefined, 100);
assert.equal(gain, 8);
assert.deepEqual(nodes[3].starts[0], [15.03, 3, 5]);
currentTime += .5;
p.sync({ ...faster, sourceTime: 14 }, prepared(faster), undefined, 1);
assert.equal(nodes.length, 4, '4x uses source seconds, AudioBuffer already retimed');
p.stop();
assert.equal(p.diagnostics().sourceTime, null);
const small = { ...base, seekGeneration: 10 };
p.sync(small, first, next, 1);
const beforeSeek = nodes.length;
p.sync({ ...small, sourceTime: 3.02, seekGeneration: 11 }, first, next, 1);
assert.equal(nodes.length, beforeSeek + 1, 'explicit sub-100ms seek must not be swallowed by clock tolerance');
p.stop();
const args = sourceAudioArgs({ ...base, rate: 2 }, sourceAudioWindow({ ...base, rate: 2 })!, '/out.wav');
assert(args[args.indexOf('-af') + 1].includes('atempo=2'));
console.log('PASS source PCM: validation, revision keys, enabled 1x default, clocks 1x/4x, warm rollover, seek, suspension fallback, gain, stop');

// Exercise the real Tauri API wrapper at the IPC boundary. Rust run_cut resolves OUTPUT BYTES,
// not exit status. These tests would have caught the original successful-run rejection.
async function ipcContract() {
 const { prepareSourceAudio, setSourceAudioEnabled, sourceAudioDiagnostics } = await import('../../src/cut/services/sourceAudioPcm');
 const g = globalThis as any;
 let runs = 0, fail = false;
 const removed: string[] = [];
 g.window = { __TAURI_INTERNALS__: {
  async invoke(command: string, args: any) {
   if (command === 'stage_tieng_dir') return '/tmp/scene-splitter-tieng-test';
   if (command === 'discard_staged_tieng') { removed.push(args.path); return; }
   if (command === 'run_cut') { runs++; if (fail) throw new Error('decoder failed'); return 1_536_078; }
   if (command === 'cancel_cut') return;
   throw new Error(`Unexpected ${command}`);
  }, convertFileSrc: (path: string) => `asset:${path}`,
 } };
 g.fetch = async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(1_536_078) });
 g.OfflineAudioContext = class { async decodeAudioData() { return { duration: 8, numberOfChannels: 2, length: 384_000 }; } };
 setSourceAudioEnabled(true);
 assert.deepEqual(await Promise.all([prepareSourceAudio(base), prepareSourceAudio(base)]), [true, true]);
 assert.equal(runs, 1, 'singleflight + positive byte result accepted');
 assert.equal(sourceAudioDiagnostics().windows, 1);
 assert.equal(removed.length, 1, 'owned WAV removed after decode');
 assert.equal(await prepareSourceAudio({ ...base, rate: 2 }), false);
 assert.equal(runs, 1, 'unsupported retime never decodes');
 fail = true;
 assert.equal(await prepareSourceAudio({ ...base, key: 'bad' }), false);
 assert.equal(await prepareSourceAudio({ ...base, key: 'bad' }), false);
 assert.equal(runs, 2, 'IPC failure backs off instead of restarting every rAF');
 setSourceAudioEnabled(false);
 assert.equal(sourceAudioDiagnostics().windows, 0);
 assert.equal(sourceAudioDiagnostics().cacheBytes, 0);
 console.log('PASS source PCM IPC: output-byte contract, singleflight, temp cleanup, retime fallback, reject/backoff, release');
}
ipcContract().catch(error => { console.error(error); process.exitCode = 1; });
