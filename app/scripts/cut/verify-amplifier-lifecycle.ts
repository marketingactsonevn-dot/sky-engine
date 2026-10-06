import { sourceFadeGain } from '../../src/cut/core/khuechDai';
import assert from 'node:assert/strict';
import { datKhuechDai, retainAmplifier } from '../../src/cut/services/khuechDaiService';

// Models the irreversible browser contract: one MediaElementSource per element.
const attached = new WeakSet<object>();
const contexts: FakeContext[] = [];
class FakeContext {
  state = 'running';
  destination = {};
  closeCount = 0;
  listeners: Array<() => void> = [];
  constructor() { contexts.push(this); }
  addEventListener(_name: string, fn: () => void) { this.listeners.push(fn); }
  createGain() { return { gain: { value: 1 }, connect() {} }; }
  createMediaElementSource(element: object) {
    assert.ok(!attached.has(element), 'browser refuses rebinding an existing source');
    attached.add(element);
    return { connect: (gain: ReturnType<FakeContext['createGain']>) => gain };
  }
  async resume() { this.state = 'running'; }
  async close() { this.closeCount++; this.state = 'closed'; }
}
Object.defineProperty(globalThis, 'AudioContext', { configurable: true, value: FakeContext });
async function main() {
  let dispose = retainAmplifier();
  const element = {} as HTMLVideoElement;
  assert.equal(datKhuechDai(element, 1), false);
  assert.equal(contexts.length, 0, 'normal gain allocates no audio context');
  assert.equal(datKhuechDai(element, 1.5), true);
  dispose(); // StrictMode effect cleanup followed synchronously by its setup.
  dispose = retainAmplifier();
  await Promise.resolve();
  assert.equal(contexts[0].state, 'running', 'replayed effect must not silence retained DOM');
  assert.equal(datKhuechDai(element, 2), true);
  assert.equal(contexts.length, 1);
  const otherOwner = retainAmplifier();
  dispose(); dispose();
  await Promise.resolve();
  assert.equal(contexts[0].closeCount, 0, 'one surviving owner retains the graph');
  otherOwner();
  await Promise.resolve();
  assert.equal(contexts[0].closeCount, 1, 'real last unmount releases the audio device exactly once');
  const finalDispose = retainAmplifier();
  assert.equal(datKhuechDai({} as HTMLVideoElement, 1.5), true);
  assert.equal(contexts.length, 2, 'new DOM after a real unmount obtains a new context');
  finalDispose();
  await Promise.resolve();
  assert.equal(contexts[1].closeCount, 1);
  console.log('Amplifier lifecycle: StrictMode replay, concurrent owners, real release and remount pass.');
}
void main();

assert.equal(sourceFadeGain(0, 4, 1, 1), 0);
assert.equal(sourceFadeGain(.5, 4, 1, 1), .5);
assert.equal(sourceFadeGain(2, 4, 1, 1), 1);
assert.equal(sourceFadeGain(3.5, 4, 1, 1), .5);
assert.equal(sourceFadeGain(1, 2, 4, 4), .5, 'oversized fade-in consumes duration; out cannot overlap');
assert.equal(sourceFadeGain(2, 2, 0, 0), 0, 'outside clip has no audio');
assert.equal(sourceFadeGain(.5, 2, NaN, -1), 1);
console.log('PASS source clip envelope: fades, clamping, output-time bounds');
