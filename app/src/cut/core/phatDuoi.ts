/**
 * PLAYBACK PAST THE END OF THE PICTURE — the PURE part of the tail machine.
 *
 * WHY THIS FILE EXISTS. Boss's rule: «A 5-minute video; detached audio moved to minute 6, or music
 * longer than 5 minutes. Playback length must follow the furthest point on any lane, not just the
 * video length.» REC, the ruler, scrolling and dragging already reach minute 6, but PLAY needs
 * this, because Fast Cut's PLAYBACK CLOCK is the `<video>` element itself: after the last clip
 * `autoAdvanceDecision` returns `done`, the player drops `isPlaying`, and the bed's rAF loop stops
 * every `<audio>` element. No `<video>` can keep running through minutes 5→6 — there is no picture.
 *
 * LỐI ĐI: khi hình hết mà add-in còn xa hơn, máy phát KHÔNG dừng mà vào CHẾ ĐỘ ĐUÔI — hình đứng
 * (khung đen, theo CapCut), đồng hồ đổi sang `performance.now()` neo tại mốc hết hình, playhead
 * store tiến theo đồng hồ ấy, và vòng bed đọc playhead store thay cho đồng hồ hình (nó vốn đã có
 * nhánh fallback ấy: «a bed must never invent a clock of its own» — đuôi chỉ là trường hợp đồng hồ
 * hình vắng mặt có chủ ý). Tới `mocAddInXaNhat` thì dừng thật.
 *
 * Hai phép ở đây THUẦN và tách khỏi `VideoPlayer.tsx` vì đúng một lý do: máy phát là file 4 000
 * dòng, và câu «hết hình rồi thì dừng hay chạy tiếp, chạy tới đâu» phải trả lời được ở node
 * (gate) mà không cần dựng DOM. Mục 2.1 của cùng feedback ra lệnh KHÔNG đụng luật câm/mở tiếng,
 * `nhacMoc.ts`, đường trích `.m4a` và các cầu chì AUDIO_* — file này không nhập gì trong số đó.
 */

import { mocAddInXaNhat } from './addInCoverage';

/**
 * Sàn «còn gì để phát tiếp không»: add-in kết thúc trong vòng 50 ms sau đuôi hình coi như bằng đuôi
 * hình. Không có sàn thì tiếng TÁCH RA TỪ CHÍNH CLIP (cùng đuôi tới từng mili giây, chỉ lệch do số
 * thực) biến MỌI lần hết hình thành một cú đuôi dài vài mili giây — khung đen nháy một cái rồi tắt.
 */
export const DUOI_EPS_SEC = 0.05;

export type QuyetDinhHetHinh =
  /** Không có gì sau đuôi hình — dừng thật, y như trước 05/09. */
  | { kind: 'done'; timelineEnd: number }
  /** Còn add-in xa hơn — chạy đuôi từ `tu` (đuôi hình) tới `toi` (mốc add-in xa nhất). */
  | { kind: 'duoi'; tu: number; toi: number };

/**
 * Hình đã hết ở `timelineEnd`: dừng, hay còn đuôi để chạy?
 *
 * `toi` lấy từ CÙNG `mocAddInXaNhat` mà thước, phím End và trần `setCurrentTime` dùng — nên không
 * có cảnh máy đuôi muốn tới phút 6 mà store kẹp playhead ở phút 5, hay ngược lại.
 */
export function quyetDinhHetHinh(
  timelineEnd: number,
  overlays: readonly { startTime: number; duration: number }[],
  musicTracks: readonly { startTime: number; duration: number }[],
): QuyetDinhHetHinh {
  const toi = mocAddInXaNhat(overlays, musicTracks);
  return toi > timelineEnd + DUOI_EPS_SEC
    ? { kind: 'duoi', tu: timelineEnd, toi }
    : { kind: 'done', timelineEnd };
}

/**
 * Đồng hồ đuôi: giây timeline tại `nowMs`, biết rằng giây `tu` ứng với `mocMs`. Kẹp ở `toi` — máy
 * đuôi so `>= toi` để dừng, nên giá trị trả về không bao giờ vượt đích rồi bị store kẹp ngược.
 */
export function giayDuoi(tu: number, mocMs: number, nowMs: number, toi: number): number {
  return Math.min(toi, tu + Math.max(0, nowMs - mocMs) / 1000);
}
