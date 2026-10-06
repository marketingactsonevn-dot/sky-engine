/**
 * ĐO ĐƯỜNG NÓNG CỦA HM-KT-15 — giá của người ghi lịch sử trên mỗi khung kéo layer.
 *
 *   node scripts/retouch/run-vite.mjs scripts/design/do-undo-nong.ts
 *
 * Chỉ dùng API có từ TRƯỚC HM-KT-15 (addPhotos, useDesignStore.addLayer/updateLayer/applyToAll)
 * để chạy được cả trên mã cũ (`git archive` commit trước) — so trước/sau bằng cùng một thước.
 *
 * Ca xấu nhất cho người ghi: 200 ảnh ĐỀU có doc (sau «Áp cho mọi ảnh»), ảnh đang kéo có 40 layer —
 * người ghi dò tham chiếu doc của cả 200 ảnh mỗi lượt `set`. Hai đường:
 *   · KÉO (đang giữ chuột): mỗi khung = một `updateLayer` — trung vị µs/khung, 5 vòng × 3 000 khung.
 *   · GÕ (không giữ chuột): mỗi phím = `updateLayer` + chốt ở microtask (gộp vào bước đang mở) —
 *     trung vị µs/phím, 5 vòng × 300 phím.
 */
import { moMoiTruong } from '../cut/dom-that';

const { win } = moMoiTruong();
const g: any = globalThis;
g.window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
g.matchMedia = g.window.matchMedia;
g.window.requestAnimationFrame = (cb: any) => setTimeout(() => cb(performance.now()), 0);
g.requestAnimationFrame = g.window.requestAnimationFrame;
g.fetch = async () => { throw new Error('no network'); };
g.window.fetch = g.fetch;
g.window.HTMLCanvasElement.prototype.getContext = () => null;
g.localStorage = g.window.localStorage;
g.URL.createObjectURL = () => `blob:x/${Math.random()}`;
g.URL.revokeObjectURL = () => {};

const trungVi = (a: number[]): number => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];

export async function main(): Promise<void> {
  const D = await import('../../src/lib/design');
  const { useStore } = await import('../../src/store/useStore');
  const { useDesignStore } = await import('../../src/store/useDesignStore');
  const S = () => useStore.getState();
  const DS = () => useDesignStore.getState();
  S().removeAllPhotos();
  const N_ANH = Number(process.env.N_ANH ?? 200);
  S().addPhotos(Array.from({ length: N_ANH }, (_, i) => `/x/IMG_${i}.jpg`));
  const ids = S().photoIds;
  const A = ids[0];
  S().selectPhoto(A);
  for (let i = 0; i < 40; i += 1) DS().addLayer(A, { ...D.makeText(`Chữ ${i}`), id: `L${i}` });
  DS().applyToAll(A, ids);
  await new Promise((r) => setTimeout(r, 0));
  console.log(`ảnh có doc: ${Object.keys(DS().docs).length} · layer ảnh đang kéo: ${DS().docs[A].layers.length}`);

  // KÉO — giữ chuột suốt vòng đo.
  win.dispatchEvent(new win.Event('pointerdown'));
  const keo: number[] = [];
  for (let v = 0; v < 5; v += 1) {
    const t0 = performance.now();
    for (let i = 0; i < 3000; i += 1) DS().updateLayer(A, 'L7', { dx: (i % 100) * 0.001, dy: v * 0.01 });
    keo.push(((performance.now() - t0) * 1000) / 3000);
  }
  win.dispatchEvent(new win.Event('pointerup'));
  await new Promise((r) => setTimeout(r, 0));

  // GÕ — phím trong ô nhập, chốt ở microtask mỗi phím.
  const o = win.document.createElement('textarea');
  win.document.body.appendChild(o);
  const go: number[] = [];
  let chu = '';
  for (let v = 0; v < 5; v += 1) {
    const t0 = performance.now();
    for (let i = 0; i < 300; i += 1) {
      o.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'a', bubbles: true }));
      chu += 'a';
      DS().updateLayer(A, 'L3', { content: chu });
      await Promise.resolve();
      await Promise.resolve();
    }
    go.push(((performance.now() - t0) * 1000) / 300);
  }
  // BƯỚC MỚI — mỗi thao tác một bước (phím ngoài ô nhập niêm bước trước): giá chốt + trần byte.
  const buoc: number[] = [];
  for (let v = 0; v < 5; v += 1) {
    const t0 = performance.now();
    for (let i = 0; i < 40; i += 1) {
      win.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
      DS().updateLayer(A, `L${(i + v) % 40}`, { rotation: (i * 7 + v) % 90 });
      await Promise.resolve();
      await Promise.resolve();
    }
    buoc.push(((performance.now() - t0) * 1000) / 40);
  }
  console.log(`KÉO: trung vị ${trungVi(keo).toFixed(2)} µs/khung  [${keo.map((x) => x.toFixed(2)).join(' ')}]`);
  console.log(`BƯỚC MỚI: trung vị ${trungVi(buoc).toFixed(1)} µs/bước  [${buoc.map((x) => x.toFixed(1)).join(' ')}]`);
  console.log(`GÕ : trung vị ${trungVi(go).toFixed(2)} µs/phím   [${go.map((x) => x.toFixed(2)).join(' ')}]`);
  console.log(`ngăn xếp: ${S().history.length} mục`);
}
