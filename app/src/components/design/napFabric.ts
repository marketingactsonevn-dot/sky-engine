/**
 * NẠP FABRIC.JS ĐỘNG — chỉ khi máy có canvas 2D THẬT (05/09/2026, thay khối canvas tab Thiết kế).
 *
 * WHY A LIBRARY, WHY FABRIC: Boss's standing order is to use proven open-source code instead of
 * hand-rolling. The old block (a DOM/CSS/SVG overlay plus a separate canvas2d compositor for the
 * file) was TWO renderers for one document, and that is what broke: text-background masks drifted
 * (IoU 0.9095), emoji/curved-text backgrounds were boxes (63.7 % of pixels outside the glyph), and
 * the brush drifted with `--ui-zoom`. Fabric.js 7.4.0 (MIT) was measured in real Chrome before it
 * was chosen: clipPath accepts ANY object, so the mask is true alpha (0.014–0.229 % of pixels
 * outside the glyph, screen ↔ file ×3 IoU 0.984–0.997); the pointer is scaled for CSS `zoom` by
 * the library (Δ 0.00 px at 0.8 / 1.25); one `_render` serves both the screen and
 * `toCanvasElement(k)`, so «preview = file» follows from the architecture instead of being a
 * measurement to guard. Konva was rejected: `clipFunc` only takes hand-drawn paths, it has no
 * custom controls, and it does not correct the pointer for `zoom`.
 *
 * VÌ SAO NẠP ĐỘNG: sáu gate jsdom (check:retouch · muot · uxui · gallery · cove · selectors) mount
 * cả `<App>` với `HTMLCanvasElement.prototype.getContext = () => null`. `new fabric.Canvas()` ném
 * ngay khi không có ctx 2D. Hỏi `coCanvas2D()` TRƯỚC rồi mới `import('fabric')` là gate không bao
 * giờ chạm tới thư viện, mọi phép hành vi cũ chạy y nguyên; và bundle chính không phình 299 KB
 * cho người chưa mở tab Thiết kế.
 */
import React from 'react';
import type * as FabricNS from 'fabric';

export type FabricMod = typeof FabricNS;

let coCtx: boolean | null = null;

/** Máy này dựng được canvas 2D không — hỏi MỘT lần, nhớ cả phiên. */
export function coCanvas2D(): boolean {
  if (coCtx !== null) return coCtx;
  try {
    if (typeof document === 'undefined') {
      coCtx = false;
      return coCtx;
    }
    const c = document.createElement('canvas');
    c.width = 2;
    c.height = 2;
    const ctx = c.getContext('2d');
    coCtx = !!ctx && typeof ctx.fillRect === 'function' && typeof ctx.getImageData === 'function';
  } catch {
    coCtx = false;
  }
  return coCtx;
}

let san: FabricMod | null = null;
let dangNap: Promise<FabricMod | null> | null = null;
const nghe = new Set<() => void>();

/**
 * OBJECT CACHE CEILING — Fabric defaults to 2 MP (`perfLimitSizeTotal`) and a 4096 edge: larger
 * objects are cached at low resolution and scaled up ⇒ BLURRY. On screen a layer is at most
 * ~1.5 × the frame's short edge × retina 2 ≈ 3 600 px per edge, so 16 MP keeps every object
 * unshrunk. The export path raises the ceiling to the file size while rendering and restores it
 * afterwards (see `xuat.ts`).
 */
export const TRAN_CACHE_MAN_HINH = 4096 * 4096;

function caiDat(F: FabricMod): void {
  F.config.perfLimitSizeTotal = TRAN_CACHE_MAN_HINH;
  F.config.maxCacheSideLimit = 8192;
  F.config.minCacheSideLimit = 32;
}

/** Nạp fabric; trả `null` khi máy không có canvas 2D (jsdom) hoặc nạp hỏng — người gọi vẽ trống. */
export function napFabric(): Promise<FabricMod | null> {
  if (san) return Promise.resolve(san);
  if (!coCanvas2D()) return Promise.resolve(null);
  if (!dangNap) {
    dangNap = import('fabric')
      .then((m) => {
        caiDat(m);
        san = m;
        for (const fn of nghe) fn();
        return m;
      })
      .catch((e: unknown) => {
        console.error('[design] Không nạp được fabric — tab Thiết kế sẽ không vẽ được lớp.', e);
        dangNap = null;
        return null;
      });
  }
  return dangNap;
}

/** Hook: `null` cho tới khi fabric có mặt; component tự vẽ lại đúng một lần khi nạp xong. */
export function useFabric(): FabricMod | null {
  const [mod, setMod] = React.useState<FabricMod | null>(san);
  React.useEffect(() => {
    if (san) {
      setMod(san);
      return;
    }
    let song = true;
    const fn = () => {
      if (song && san) setMod(san);
    };
    nghe.add(fn);
    void napFabric().then(fn);
    return () => {
      song = false;
      nghe.delete(fn);
    };
  }, []);
  return mod;
}
