import type { OverlayItem } from '../types';

/** Miền góc: một vòng đối xứng quanh 0. -180 và 180 là cùng một góc, `normaliseRotation` đưa về -180. */
export const ROTATION_MIN = -180;
export const ROTATION_MAX = 180;
/** Nấc khi giữ Shift lúc kéo tay nắm xoay — 15° là nấc của Figma/Premiere, đủ để bắt 30/45/90. */
export const ROTATION_SNAP_DEG = 15;
export const DEFAULT_ROTATION_DEG = 0;

/**
 * Góc về miền [-180, 180). Kéo tay nắm nhiều vòng vẫn ra một con số người đọc được, và hai
 * overlay xoay «cùng một góc» luôn cho CÙNG một số ⇒ digest add-in không đổi vô cớ.
 */
export function normaliseRotation(deg: number): number {
  if (!Number.isFinite(deg)) return DEFAULT_ROTATION_DEG;
  const wrapped = ((deg + 180) % 360 + 360) % 360 - 180;
  // -0 và 0 phải là MỘT chuỗi khi JSON.stringify vào digest, không thì clip stale oan.
  return wrapped === 0 ? 0 : wrapped;
}

/** Góc HIỆU DỤNG của một overlay — vắng trường ⇒ 0 ⇒ mọi phép xoay bên dưới là phép đồng nhất. */
export function rotationOf(ov: Pick<OverlayItem, 'rotationDeg'>): number {
  return normaliseRotation(ov.rotationDeg ?? DEFAULT_ROTATION_DEG);
}

/** Làm tròn về nấc `step` độ (Shift lúc kéo). */
export function snapRotation(deg: number, step: number = ROTATION_SNAP_DEG): number {
  if (!(step > 0)) return normaliseRotation(deg);
  return normaliseRotation(Math.round(deg / step) * step);
}
