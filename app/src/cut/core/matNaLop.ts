/** Mặt nạ alpha cục bộ của overlay (4 hình học + Bezier tự do). Feather dùng khoảng cách theo tọa độ 0..1. */
import type { MatNa } from './matNa';
import { rasterMatNaTuDo } from './matNaTuDo';

export function alphaMatNaLop(m: MatNa, x: number, y: number): number {
  const dx = Math.abs(x - m.x), dy = Math.abs(y - m.y);
  let d: number;
  if (m.hinh === 'tuyenTinh') d = x - m.x;
  else if (m.hinh === 'elip') d = (Math.hypot(dx / m.rong, dy / m.cao) - 1) * Math.min(m.rong, m.cao);
  else if (m.hinh === 'boGoc') {
    const r = (m.boGoc ?? 0.25) * Math.min(m.rong, m.cao);
    const qx = dx - m.rong + r, qy = dy - m.cao + r;
    d = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
  } else d = Math.max(dx - m.rong, dy - m.cao);
  const u = m.feather > 0 ? Math.max(0, Math.min(1, 0.5 - d / (2 * m.feather))) : (d <= 0 ? 1 : 0);
  const a = u * u * (3 - 2 * u);
  return m.dao ? 1 - a : a;
}

/** Raster hoá tấm alpha 0..255 cho mặt nạ lớp (hỗ trợ cả hình tự do Bezier `tuDo`). */
export function rasterAlphaMatNaLop(m: MatNa, w: number, h: number): Uint8ClampedArray {
  const W = Math.max(1, Math.round(w));
  const H = Math.max(1, Math.round(h));
  if (m.hinh === 'tuDo') return rasterMatNaTuDo(m, W, H);
  const ra = new Uint8ClampedArray(W * H);
  for (let y = 0; y < H; y++) {
    const fy = y / H;
    const row = y * W;
    for (let x = 0; x < W; x++) ra[row + x] = Math.round(255 * alphaMatNaLop(m, x / W, fy));
  }
  return ra;
}

/** Cùng signed distance với alphaMatNaLop; GEQ chỉ chạy một lần trên khung mặt nạ tĩnh. */
export function bieuThucAlphaMatNaLop(m: MatNa): string {
  const dx = `abs(X/W-${m.x})`, dy = `abs(Y/H-${m.y})`;
  let d: string;
  if (m.hinh === 'tuyenTinh') d = `(X/W-${m.x})`;
  else if (m.hinh === 'elip') d = `((sqrt(pow(${dx}/${m.rong},2)+pow(${dy}/${m.cao},2))-1)*${Math.min(m.rong, m.cao)})`;
  else if (m.hinh === 'boGoc') {
    const r = (m.boGoc ?? 0.25) * Math.min(m.rong, m.cao);
    const qx = `(${dx}-${m.rong}+${r})`, qy = `(${dy}-${m.cao}+${r})`;
    d = `(sqrt(pow(max(${qx},0),2)+pow(max(${qy},0),2))+min(max(${qx},${qy}),0)-${r})`;
  } else d = `max(${dx}-${m.rong},${dy}-${m.cao})`;
  const u = m.feather > 0 ? `clip(0.5-${d}/${2 * m.feather},0,1)` : `lte(${d},0)`;
  const a = `(pow(${u},2)*(3-2*${u}))`;
  return `255*${m.dao ? `(1-${a})` : a}`;
}
