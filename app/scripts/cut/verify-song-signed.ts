/** Signed waveform + long-source viewport + native request ownership regressions. */
import assert from 'node:assert/strict';
import { baoHinhCoDau, cucTriTungO, cotSong, duongSong, soCotSong, latCot } from '../../src/cut/core/song';
import { doiXung } from './baoHinhGate';
import { baoSongCoFade } from '../../src/cut/components/Timeline/songKhoi';
import { lyDoKhongSong } from '../../src/cut/services/giaiMaAmThanh';

const input = Float32Array.from([-0.8, 0.1, 0.2, -0.3, 0, 0, 0, -0.4]);
const raw = cucTriTungO(input, 8, 2);
assert.deepEqual(Array.from(raw.min), [-0.800000011920929, -0.4000000059604645]);
assert.deepEqual(Array.from(raw.max), [0.20000000298023224, 0]);
const signed = baoHinhCoDau(raw, 2, 2, 4, 0, 1);
assert.equal(signed.max[0], .25); assert.equal(signed.min[0], -1);
assert.equal(signed.max[1], 0); assert.equal(signed.min[1], -.5);
const bars = cotSong(signed, 0, 2);
assert.match(bars, /^M0.5 (\d+\.\d)V100.0M2.5 50.0V/);
assert.notEqual(bars, cotSong(doiXung([1, .5]), 0, 2)); // a mirrored |x| envelope must not reproduce the signed bars
assert.match(duongSong(signed, 0, 2), /L2 50.0/);
const fade = baoSongCoFade(signed, 0, 2, { vaoSec: 1, raSec: 0, daiGiay: 1, rongPx: 4 });
assert.ok(fade && fade.min.length === 2);
assert.equal(fade.min[0], -.25); assert.equal(fade.max[0], .0625);
assert.equal(fade.min[1], -.375); assert.equal(fade.max[1], 0);
console.log('PASS signed extrema, asymmetric bars/body, common normalization and both fade polarities');

const duration = 7200, width = duration * 3576;
const cols = soCotSong(width);
assert.ok(cols > 1_200_000);
const view = latCot(cols, width - 1200, 1200);
const source = { min: new Float32Array(1000), max: new Float32Array(1000), length: 1000 };
source.min[999] = -.7;
const tail = baoHinhCoDau(source, 1000 / duration, cols, width, 0, duration, view.k0, view.k1);
assert.equal(tail.length, cols); assert.equal(tail.offset, view.k0);
assert.ok(tail.min.length <= 2400 && tail.min.length > 0);
assert.equal(tail.min[tail.min.length - 1], -1);
assert.ok(cotSong(tail, view.k0, view.k1).length > 0);
assert.equal(lyDoKhongSong(true, duration, 20e9, true), null);
assert.equal(lyDoKhongSong(true, duration, 20e9, false), 'qua-dai');
assert.equal(lyDoKhongSong(false, duration, 20e9, true), 'khong-tieng');
console.log('PASS 2-hour/high-zoom tail remains aligned and bounded; browser guard retained');


// Partial last pixel and a 2x clip must retain the source-end transient.
const edgePcm = new Float32Array(100); edgePcm[99] = -1;
const edge = cucTriTungO(edgePcm, 100, 100);
const edgeWidth = 3.5;
const edgeEnvelope = baoHinhCoDau(edge, 100, soCotSong(edgeWidth), edgeWidth, 0, 1);
assert.equal(edgeEnvelope.min.at(-1), -1);
const oldDuration = baoHinhCoDau(edge, 100, soCotSong(edgeWidth), edgeWidth, 0, .5);
assert.equal(Math.min(...oldDuration.min), 0); // 2x output time must not replace source span
console.log('PASS partial final pixel and speed source-span negative control');

async function ownership() {
  const calls: string[] = [];
  let resolve!: (v: unknown) => void;
  const saved = globalThis.window;
  Object.assign(globalThis, { window: { __TAURI_INTERNALS__: {
    invoke: (name: string) => {
      calls.push(name);
      return name === 'extract_waveform' ? new Promise(r => { resolve = r; }) : Promise.resolve();
    },
  } } });
  try {
    const svc = await import('../../src/cut/services/songService');
    svc.xoaSong();
    svc.xinSong('/owned.wav', 'asset:owned', '/owned.wav');
    for (let i = 0; i < 20 && !resolve; i++) await new Promise(r => setTimeout(r, 0));
    assert.ok(resolve);
    svc.xinSong('/owned.wav', 'asset:owned', '/owned.wav');
    assert.equal(calls.filter(n => n === 'extract_waveform').length, 1);
    svc.xoaSongCua('/owned.wav');
    assert.ok(calls.includes('cancel_cut'));
    resolve({ min: [-.5], max: [.1], hz: 1000 });
    await new Promise(r => setTimeout(r, 0));
    assert.equal(svc.layBaoHinh('/owned.wav', 1, 2, 0, .001), null);
    assert.equal(svc.songHong('/owned.wav'), false);
    svc.xoaSong();
  } finally { Object.assign(globalThis, { window: saved }); }
  console.log('PASS one native decoder per source, clear cancels and late result cannot resurrect cache');
}
void ownership().catch(e => { console.error(e); process.exitCode = 1; });
