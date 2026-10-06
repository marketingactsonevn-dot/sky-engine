/**
 * NHỊP THỜI GIAN CỦA H3 — 24 fps và khuôn temporal `5 + 17n`.
 *
 * VÌ SAO CÓ FILE NÀY: h3-metal không nhận số frame tuỳ ý — trục thời gian của model đi theo
 * khuôn `5 + 17n`, nên «10 giây» của người dùng thật ra là 243 frame ≈ 10.125s.
 * Người dùng KHÔNG phải tự tính frame; mọi chỗ cần đổi giây ↔ frame đều đi qua đây, để con
 * số 243 không bao giờ bị chép tay lần thứ hai (một bản chép lệch là preview nói dối độ dài).
 *
 * Ba con số nhịp là NĂNG LỰC của model, sống ở `capabilities.ts` (HM-KT-14); ở đây chỉ là tên gọi.
 */

import { H3_CAPABILITIES } from './capabilities';

/** H3 outputs one frame rate — the same number as the `fps: 24` literal in MiniMaxHistoryItem. */
export const MINIMAX_FPS = H3_CAPABILITIES.fps.value;

/** The model's temporal pattern: valid frame counts have the form `5 + 17n`, n ≥ 0. */
export const TEMPORAL_BASE = H3_CAPABILITIES.temporalBase.value;
export const TEMPORAL_STEP = H3_CAPABILITIES.temporalStep.value;

/** The three preset steps in the UI; «Custom» shares the validation path (`5s | 10s | 15s | Custom`). */
export const DURATION_PRESETS_S: readonly number[] = Object.freeze([5, 10, 15]);

/** `frames` có nằm đúng khuôn `5 + 17n` không. */
export function isTemporalShape(frames: number): boolean {
  if (!Number.isInteger(frames) || frames < TEMPORAL_BASE) return false;
  return (frames - TEMPORAL_BASE) % TEMPORAL_STEP === 0;
}

/**
 * Làm tròn LÊN về khuôn `5 + 17n` — lên chứ không xuống («round up»): người xin
 * 10 giây nhận 10.125s chứ không bị cắt còn 9.4s. Giá trị đã đúng khuôn thì giữ nguyên.
 */
export function temporalRoundUp(frames: number): number {
  if (isTemporalShape(frames)) return frames;
  const canThieu = Math.max(Math.ceil(frames), TEMPORAL_BASE);
  const n = Math.ceil((canThieu - TEMPORAL_BASE) / TEMPORAL_STEP);
  return TEMPORAL_BASE + TEMPORAL_STEP * n;
}

/**
 * Giây người dùng chọn → số frame gửi engine. Hai mốc đã chốt làm phép thử neo:
 * 10s → 243, 15s → 362. Gate `check:minimax:ui-core` đóng đinh cả hai.
 */
export function frameCountForSeconds(seconds: number): number {
  return temporalRoundUp(seconds * MINIMAX_FPS);
}

/** Số frame → độ dài THẬT (giây) — thứ hiện cạnh mốc người dùng chọn: «10s → ~10.13s». */
export function actualSecondsForFrames(frames: number): number {
  return frames / MINIMAX_FPS;
}
