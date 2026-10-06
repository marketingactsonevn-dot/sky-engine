import { alphaMatNaLop } from '../core/matNaLop';
import { digestMatNa, matNaCuaClip } from '../core/matNa';
import type { MatNa } from '../core/matNa';

/** Alpha mask cache, bounded by count and 768px long edge. Scratch holds one layer only. */
export class VeMatNaLop {
  private masks = new Map<string, HTMLCanvasElement>();
  private scratch = document.createElement('canvas');

  ve(ctx: CanvasRenderingContext2D, m: MatNa | undefined, box: { x: number; y: number; w: number; h: number },
    paint: (ctx: CanvasRenderingContext2D) => void): void {
    const mask = matNaCuaClip(m);
    if (!mask || box.w <= 0 || box.h <= 0) { paint(ctx); return; }
    const scale = Math.min(1, 768 / Math.max(box.w, box.h));
    const w = Math.max(1, Math.round(box.w * scale)), h = Math.max(1, Math.round(box.h * scale));
    const key = `${digestMatNa(mask)}:${w}:${h}`;
    let canvas = this.masks.get(key);
    if (!canvas) {
      canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h;
      const mc = canvas.getContext('2d')!;
      const pixels = mc.createImageData(w, h);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = 255;
        pixels.data[i + 3] = Math.round(255 * alphaMatNaLop(mask, x / w, y / h));
      }
      mc.putImageData(pixels, 0, 0);
      this.masks.set(key, canvas);
      while (this.masks.size > 8) this.masks.delete(this.masks.keys().next().value!);
    }
    if (this.scratch.width !== w || this.scratch.height !== h) { this.scratch.width = w; this.scratch.height = h; }
    const sc = this.scratch.getContext('2d')!;
    sc.setTransform(1, 0, 0, 1, 0, 0);
    sc.globalCompositeOperation = 'source-over';
    sc.clearRect(0, 0, w, h);
    // Parent owns opacity and rotation. Paint into local coordinates, then composite once.
    sc.scale(w / box.w, h / box.h); sc.translate(-box.x, -box.y);
    sc.font = ctx.font; sc.textAlign = ctx.textAlign; sc.textBaseline = ctx.textBaseline;
    paint(sc);
    sc.setTransform(1, 0, 0, 1, 0, 0);
    sc.globalCompositeOperation = 'destination-in';
    sc.drawImage(canvas, 0, 0);
    ctx.drawImage(this.scratch, box.x, box.y, box.w, box.h);
  }

  huy(): void { this.masks.clear(); this.scratch.width = this.scratch.height = 0; }
}
