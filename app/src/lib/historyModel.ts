/**
 * PHÉP TÍNH THUẦN TRÊN NGĂN XẾP UNDO — tách khỏi store để kiểm được không cần dựng store.
 *
 * Mô hình là TRƯỚC/SAU từng bước (xem `HistoryEntry` trong `lib/types.ts`): đi LÙI từ bước `cur`
 * về `target` là áp `before` của từng bước bị lùi (theo thứ tự ngược), đi TỚI là áp `params`
 * (= sau) của từng bước được tiến. Một bước lô (`batch`) áp trước/sau của mọi ảnh trong lô.
 *
 * Vì sao không «áp ảnh chụp của bước đích» như bản cũ: ảnh chụp chỉ nói về MỘT ảnh, nên lùi qua
 * một bước của ảnh B rồi đứng ở bước của ảnh A là B không hề được trả lại — và một bước lô N
 * ảnh thì không có ảnh chụp nào để mà áp.
 */
import type { HistoryEntry, RetouchParams } from './types';

/** Các cặp (ảnh → params) phải ghi để đi từ `cur` tới `target`. Ảnh bị đụng nhiều lần chỉ giữ lần cuối. */
export function historyWalk(
  history: readonly HistoryEntry[],
  cur: number,
  target: number,
): Map<string, RetouchParams> {
  const writes = new Map<string, RetouchParams>();
  if (target < cur) {
    for (let i = cur; i > target; i -= 1) {
      const e = history[i];
      if (!e) continue;
      if (e.batch) for (const it of e.batch) writes.set(it.photoId, it.before);
      else writes.set(e.photoId, e.before);
    }
  } else {
    for (let i = cur + 1; i <= target; i += 1) {
      const e = history[i];
      if (!e) continue;
      if (e.batch) for (const it of e.batch) writes.set(it.photoId, it.after);
      else writes.set(e.photoId, e.params);
    }
  }
  return writes;
}

/** Bước «vừa đi qua» khi nhảy từ `cur` tới `target` — ảnh chủ của nó là ảnh nên hiện lên khung xem. */
export function historyLanding(
  history: readonly HistoryEntry[],
  cur: number,
  target: number,
): HistoryEntry | undefined {
  // Lùi: bước cuối bị lùi là `target + 1`. Tiến: bước cuối được tiến là `target`.
  return target < cur ? history[target + 1] : history[target];
}

/** Bước này có đụng tới ảnh `photoId` không (ảnh chủ, một ảnh trong lô, hay doc Thiết kế của nó). */
export function entryTouches(entry: HistoryEntry, photoId: string): boolean {
  if (entry.photoId === photoId) return true;
  if (entry.design?.some((it) => it.photoId === photoId)) return true;
  return entry.batch?.some((it) => it.photoId === photoId) ?? false;
}

/**
 * Bỏ một lô ảnh ra khỏi ngăn xếp (ảnh bị gỡ khỏi thư viện) và dời con trỏ cho khớp.
 *
 * Bước thường của ảnh bị gỡ thì biến mất. Bước lô thì chỉ rụng những ảnh bị gỡ; ảnh chủ bị gỡ thì
 * ảnh còn lại đầu lô lên làm chủ — lịch sử của những ảnh còn sống trong lô không được phép mất
 * theo một ảnh đã xoá. Con trỏ trừ đúng SỐ BƯỚC biến mất nằm trước-hoặc-tại nó rồi mới kẹp —
 * chỉ kẹp theo độ dài là con trỏ trỏ sang bước KHÁC: Redo đang chờ bị nuốt, bảng History đánh
 * dấu sai dòng (bài học 17/08).
 */
export function dropPhotosFromHistory(
  history: readonly HistoryEntry[],
  historyIndex: number,
  doomed: ReadonlySet<string>,
): { history: HistoryEntry[]; historyIndex: number } {
  const kept: HistoryEntry[] = [];
  let fell = 0;
  history.forEach((e, i) => {
    let next: HistoryEntry | null = e;
    if (e.batch) {
      const items = e.batch.filter((it) => !doomed.has(it.photoId));
      if (items.length === 0) next = null;
      else if (doomed.has(e.photoId)) {
        const head = items[0];
        next = { ...e, batch: items, photoId: head.photoId, before: head.before, params: head.after };
      } else if (items.length !== e.batch.length) next = { ...e, batch: items };
    } else if (doomed.has(e.photoId)) next = null;
    else if (e.design?.some((it) => doomed.has(it.photoId))) {
      /* Bước Thiết kế nhiều ảnh (HM-KT-15, «Áp cho mọi ảnh»): rụng đúng ảnh bị gỡ — giữ doc của
         ảnh đã gỡ trong ngăn xếp là giữ RAM cho một thứ không ai lùi tới được nữa. */
      const items = e.design.filter((it) => !doomed.has(it.photoId));
      next = items.length ? { ...e, design: items } : null;
    }
    if (next) kept.push(next);
    else if (i <= historyIndex) fell += 1;
  });
  return {
    history: kept,
    historyIndex: Math.max(-1, Math.min(historyIndex - fell, kept.length - 1)),
  };
}
