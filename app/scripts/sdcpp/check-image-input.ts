/** N30 pixel contract: source-fit, brush coverage and exact preserved pixels, no model needed. */
import assert from 'node:assert/strict';
import { planImageInput, mirrorPad, imageInputMask, compositeImageInput } from '../../src/lib/sdcpp/imageInput';
import type { LocalMaskStroke } from '../../src/lib/types';
let checks = 0;
for (const edge of [512, 1024] as const) for (const mode of ['restyle', 'masked', 'expand'] as const) {
  for (const [w, h] of [[4000, 6000], [6000, 4000], [1, 10000], [24, 24]]) {
    const p = planImageInput(w, h, edge, mode);
    assert(p.width <= edge && p.height <= edge && p.width % 64 === 0 && p.height % 64 === 0);
    assert(p.x >= 0 && p.y >= 0 && p.x + p.imageWidth <= p.width && p.y + p.imageHeight <= p.height);
    assert(Math.abs(p.imageWidth / w - p.imageHeight / h) <= 1 / w + 1 / h); checks++;
  }
}
assert.throws(() => planImageInput(0, 10, 512, 'masked'));
const tiny = { width: 6, height: 4, x: 2, y: 1, imageWidth: 2, imageHeight: 2 };
const src = new Uint8ClampedArray([10, 20, 30, 255, 40, 50, 60, 200, 70, 80, 90, 100, 110, 120, 130, 0]);
const padded = mirrorPad(src, tiny);
for (let y = 0; y < 2; y++) for (let x = 0; x < 2; x++) {
  assert.deepEqual(padded.slice(((y + 1) * 6 + x + 2) * 4, ((y + 1) * 6 + x + 2) * 4 + 4), src.slice((y * 2 + x) * 4, (y * 2 + x) * 4 + 4));
}
const p = planImageInput(512, 512, 512, 'masked');
const stroke = (erase: boolean, radius: number): LocalMaskStroke => ({ group: 'aiErase', radius, points: [.5, .5], erase, enabled: true });
const m = imageInputMask(p, 'masked', [stroke(false, .2), stroke(true, .05)]);
assert.equal(m[256 * 512 + 256], 0); assert.equal(m[256 * 512 + 310], 255); assert.equal(m[0], 0);
assert.throws(() => imageInputMask(p, 'masked', []));
assert.throws(() => imageInputMask(p, 'masked', [{ ...stroke(false, .2), points: [NaN, .5] }]));
const before = new Uint8ClampedArray(p.width * p.height * 4).map((_, i) => i % 251);
const generated = new Uint8ClampedArray(before.length).fill(255);
const result = compositeImageInput(before, generated, m);
let changed = 0, preserved = 0;
for (let i = 0; i < m.length; i++) {
  if (!m[i]) { assert.deepEqual(result.slice(i * 4, i * 4 + 4), before.slice(i * 4, i * 4 + 4)); preserved++; }
  if (m[i] === 255) { assert.equal(result[i * 4], 255); changed++; }
}
assert(changed > 10000 && preserved > 100000);
const expanded = planImageInput(800, 600, 512, 'expand');
const em = imageInputMask(expanded, 'expand', []);
let protectedPixels = 0;
for (const x of em) if (!x) protectedPixels++;
assert.equal(protectedPixels, expanded.imageWidth * expanded.imageHeight);
assert.equal(em[0], 255);
console.log(`N30 PASS: ${checks} aspect/dimension plans; mirror source identity; add/erase masks; ${preserved} outside pixels exact; expanded original rectangle exact.`);

/** Exercise the actual JS/Tauri bridge. Canvas below is a lifecycle stub, not image-quality proof. */
async function lifecycle() {
 const { sinhAnh, soSinhAnh, boAnhSinh } = await import('../../src/lib/sdcpp/cuaSinhAnh');
 const g = globalThis as any;
 let active = '', stages = 0, runs = 0, cancelAt = '', failStage = 0;
 const removed: string[] = [];
 g.Image = class { naturalWidth = 256; naturalHeight = 256; async decode() {} };
 g.ImageData = class { constructor(public data: Uint8ClampedArray, public width: number, public height: number) {} };
 g.document = { createElement: () => ({ width: 256, height: 256,
  getContext() { return { drawImage() {}, putImageData() {}, getImageData: (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4).fill(50) }) }; },
  toBlob(callback: (b: Blob) => void) { callback(new Blob([new Uint8Array([1, 2, 3])], {type:'image/png'})); },
 }) };
 g.window = { __TAURI_EVENT_PLUGIN_INTERNALS__: { unregisterListener() {} }, __TAURI_INTERNALS__: {
  transformCallback: () => 1, unregisterCallback() {}, convertFileSrc: (p: string) => `asset:${p}`,
  async invoke(command: string, args: any) {
   if (command === 'plugin:event|listen') return 1;
   if (command === 'plugin:event|unlisten') return;
   if (command === 'ai_discard_result') { removed.push(args.staged); return true; }
   if (command === 'sdcpp_stage_png') {
    stages++; if (stages === failStage) throw new Error('disk full');
    if (cancelAt === `stage${stages}`) soSinhAnh.huy(active);
    return `/tmp/staged-${stages}.png`;
   }
   if (command === 'sdcpp_sinh_anh') {
    runs++; assert.equal(args.buoc, 4); assert.equal(args.rong, 256); assert.equal(args.cao, 256);
    assert.equal(args.anhVao, '/tmp/staged-1.png'); assert.equal(args.matNa, '/tmp/staged-2.png');
    if (cancelAt === 'engine') soSinhAnh.huy(active);
    return '/tmp/raw.png';
   }
   throw new Error(`Unexpected ${command}`);
  },
 } };
 g.fetch = async () => ({ok:true,blob:async()=>new Blob([new Uint8Array([0])])});
 const request = {prompt:'test',buoc:12,imageInput:{mode:'masked' as const,edge:512 as const,strength:.75 as const,expansion:.25,strokes:[stroke(false,.2)],snapshot:async()=>new Blob([new Uint8Array([0])])}};
 for (const boundary of ['snapshot','stage1','stage2','engine','stage3','disk','success']) {
  active = `n30-${boundary}`; cancelAt = boundary; stages = runs = 0; failStage = boundary === 'disk' ? 2 : 0; removed.length = 0;
  const don = {...request,imageInput:{...request.imageInput,snapshot:async()=>{if(boundary==='snapshot') soSinhAnh.huy(active); return new Blob([new Uint8Array([0])]);}}};
  if (boundary === 'success') {
   assert.equal(await sinhAnh(active,don,()=>{}),'/tmp/staged-3.png');
   assert.deepEqual(new Set(removed),new Set(['/tmp/staged-1.png','/tmp/staged-2.png','/tmp/raw.png']));
   await boAnhSinh('/tmp/staged-3.png'); assert(removed.includes('/tmp/staged-3.png'));
  } else {
   await assert.rejects(sinhAnh(active,don,()=>{}),boundary==='disk'?/disk full/:/da-huy/);
   const expected = boundary==='snapshot'?[]:boundary==='stage1'||boundary==='disk'?['/tmp/staged-1.png']:boundary==='stage2'?['/tmp/staged-1.png','/tmp/staged-2.png']:boundary==='engine'?['/tmp/staged-1.png','/tmp/staged-2.png','/tmp/raw.png']:['/tmp/staged-1.png','/tmp/staged-2.png','/tmp/raw.png','/tmp/staged-3.png'];
   assert.deepEqual(new Set(removed),new Set(expected));
   if (['snapshot','stage1','stage2','disk'].includes(boundary)) assert.equal(runs,0);
  }
  assert.equal(soSinhAnh.dangChay(),false,'ledger released in every terminal path');
 }
 console.log('N30 lifecycle PASS: snapshot/stage1/stage2/late-engine/final-stage cancellation, disk failure, success+discard; owned cleanup and no leaked busy state.');
}
lifecycle().catch(e=>{console.error(e);process.exitCode=1;});
