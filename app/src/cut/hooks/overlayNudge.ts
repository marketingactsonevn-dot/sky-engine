/**
 * DỊCH OVERLAY BẰNG PHÍM MŨI TÊN (FC-12, 22/08) — hàm THUẦN, không React/store.
 *
 * VÌ SAO: kéo chuột đặt chữ «gần đúng», còn canh cho thẳng hàng với chữ bên cạnh thì cần bước
 * nhỏ, lặp được — Premiere/CapCut đều cho mũi tên 1 đơn vị, Shift 5/10 đơn vị. Ở đây đơn vị là
 * % khung (đúng đơn vị của `positionX/Y`), nên cùng một cú bấm dịch cùng một tỉ lệ ở mọi cỡ
 * stage — preview không nói dối về file ra.
 *
 * Mũi tên CHỈ nudge khi có overlay đang chọn (bên gọi kiểm `selectedOverlayId`); không thì mũi
 * tên vẫn là bước khung / bước điểm cắt như cũ.
 */
import type { OverlayItem } from '../types';

/** Bước thường 1% khung; Shift 5% — cùng tỉ lệ «×5» với SHIFT_FRAME_STEP của bước khung. */
export const NUDGE_STEP_PERCENT = 1;
export const NUDGE_SHIFT_STEP_PERCENT = 5;

export type NudgeKey = 'ArrowLeft' | 'ArrowRight' | 'ArrowUp' | 'ArrowDown';

export function isNudgeKey(key: string): key is NudgeKey {
  return key === 'ArrowLeft' || key === 'ArrowRight' || key === 'ArrowUp' || key === 'ArrowDown';
}

const clamp01to100 = (v: number) => Math.min(100, Math.max(0, v));

/**
 * Vị trí mới sau một cú bấm. Trả `null` khi không đổi gì (đã chạm mép 0/100) để bên gọi khỏi ghi
 * một bước lịch sử rỗng. Làm tròn 3 chữ số để tránh rác float (49.999999 ≠ 50) trong digest.
 */
export function nudgeOverlayPosition(
  ov: Pick<OverlayItem, 'positionX' | 'positionY'>,
  key: NudgeKey,
  shift: boolean,
): Pick<OverlayItem, 'positionX' | 'positionY'> | null {
  const step = shift ? NUDGE_SHIFT_STEP_PERCENT : NUDGE_STEP_PERCENT;
  const dx = key === 'ArrowLeft' ? -step : key === 'ArrowRight' ? step : 0;
  const dy = key === 'ArrowUp' ? -step : key === 'ArrowDown' ? step : 0;
  const x = Math.round(clamp01to100(ov.positionX + dx) * 1000) / 1000;
  const y = Math.round(clamp01to100(ov.positionY + dy) * 1000) / 1000;
  if (x === ov.positionX && y === ov.positionY) return null;
  return { positionX: x, positionY: y };
}

/**
 * Nhánh phím hoàn chỉnh, tách khỏi hook để gate (tsx, không có `import.meta.env`) gọi được với
 * store THẬT: có overlay đang chọn ⇒ dịch nó và trả `true` (phím đã được tiêu thụ, kể cả khi
 * chạm mép không đổi gì — mũi tên vẫn «thuộc về» overlay, không rơi xuống bước khung); không
 * có overlay chọn ⇒ `false`, mũi tên trở về việc cũ.
 */
export function nudgeSelectedOverlay(
  store: {
    selectedOverlayId: string | null;
    overlays: readonly OverlayItem[];
    updateOverlay: (id: string, updates: Partial<OverlayItem>) => void;
  },
  key: string,
  shift: boolean,
): boolean {
  if (!isNudgeKey(key) || !store.selectedOverlayId) return false;
  const ov = store.overlays.find((o) => o.id === store.selectedOverlayId);
  if (!ov) return false;
  const next = nudgeOverlayPosition(ov, key, shift);
  if (next) store.updateOverlay(ov.id, next);
  return true;
}
