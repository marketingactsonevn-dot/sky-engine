/**
 * DANH SÁCH ẢNH CHO DẢI PHIM — selector CÓ NHỚ, trả lại ĐÚNG mảng cũ khi dải phim không có gì để vẽ khác.
 *
 * VÌ SAO (PF-02 / RT-02, 22/08): <App> từng dựng `visiblePhotoIds(s).map(...)` ngay trong JSX — một
 * mảng MỚI mỗi lượt render — nên mọi lượt vẽ <App> (60 lần/giây khi kéo thanh trượt, vì mỗi tick
 * 'drag' thay `photos`) là một lượt reconcile toàn bộ N ô thumbnail dù không ô nào đổi. Đo jsdom:
 * 300 ảnh ≈ 19 ms mỗi lượt chỉ cho dải phim, tuyến tính theo N.
 *
 * Thanh trượt đổi `photo.params`, còn dải phim chỉ đọc 9 trường nhận diện (tên, ảnh nhỏ, sao, cờ,
 * lỗi, khổ, canvas/collage). Selector này so đúng 9 trường đó cho từng ảnh + thứ tự; bằng nhau thì
 * trả mảng cũ → `React.memo(Filmstrip)` bỏ qua cả lượt. Cái giá: mảng cũ giữ tham chiếu `Photo` cũ
 * của tấm đang kéo — vô hại vì dải phim không đọc `params`, và lần dải phim THẬT SỰ đổi thì mảng
 * mới mang tham chiếu mới.
 *
 * zustand so kết quả selector bằng tham chiếu, nên selector PHẢI trả cùng một mảng khi không đổi —
 * đó là toàn bộ lý do có bộ nhớ ở đây (xem gate check:selectors về bài học React #185).
 */
import type { Photo } from './types';
import { visiblePhotoIds, type RetouchState } from '../store/useStore';

/**
 * Chín trường dải phim đọc (+ `goiY` của HM-AI-04) — trùng `FilmstripPhoto` bên `components/Filmstrip.tsx`.
 *
 * 22/08 (UX-11): `a.flagged === b.flagged` thành `a.cull === b.cull` — cùng ô, nới từ boolean
 * thành tri-state. Đổi TÊN trường ở `Photo` là cố ý để `tsc` chỉ thẳng vào dòng này: nếu cờ mới
 * chỉ là một trường THÊM thì phép so ở đây vẫn xanh, bấm X không đổi một trường nào nó đang so,
 * hàm trả mảng CŨ, `React.memo(Filmstrip)` bỏ qua lượt vẽ — và cờ Loại không bao giờ hiện ra
 * trên ô ảnh. Một bản ghi nhớ quên một trường thì hỏng IM LẶNG.
 */
function sameStripPhoto(a: Photo, b: Photo): boolean {
  return (
    a === b ||
    (a.id === b.id &&
      a.name === b.name &&
      a.thumbUrl === b.thumbUrl &&
      a.rating === b.rating &&
      a.cull === b.cull &&
      // HM-AI-04 — huy hiệu gợi ý đọc trường này qua prop; thiếu dòng này thì huy hiệu không bao giờ hiện.
      a.goiY === b.goiY &&
      // `error` được dựng MỚI mỗi khung preview (`{kind:'no-face'}`) — so theo nội dung, không theo tham chiếu.
      sameError(a.error, b.error) &&
      a.meta === b.meta &&
      a.canvas === b.canvas &&
      a.collage === b.collage)
  );
}

function sameError(a: Photo['error'], b: Photo['error']): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return a.kind === b.kind && ('message' in a ? a.message : undefined) === ('message' in b ? b.message : undefined);
}

function sameStripList(a: readonly Photo[], b: readonly Photo[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) if (!sameStripPhoto(a[i], b[i])) return false;
  return true;
}

/** Dựng một selector có nhớ riêng — mỗi nơi dùng một bộ nhớ, không chia sẻ cache giữa hai cây. */
export function makeFilmstripSelector(): (s: RetouchState) => Photo[] {
  let prev: Photo[] | null = null;
  return (s) => {
    const next: Photo[] = [];
    for (const id of visiblePhotoIds(s)) {
      const p = s.photos[id];
      if (p) next.push(p);
    }
    if (prev && sameStripList(prev, next)) return prev;
    prev = next;
    return next;
  };
}
