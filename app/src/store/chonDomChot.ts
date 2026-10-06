/**
 * MỘT CHUỖI BẤM DẤU = MỘT BƯỚC UNDO (SPOT-01, 18/09) — cửa ghi `blemish.spots_off` của lớp dấu.
 *
 * Boss rà một vùng má và bấm giữ sáu đốm trong ba giây; sáu bước ⌘Z cho việc ấy là sai. Nên mỗi
 * cú bấm ghi `setParam('blemish.spots_off', next, 'drag')` (store giữ mốc TRƯỚC cú đầu ở
 * `dragBase`), và MỘT lượt `'commit'` chốt cả chuỗi khi:
 *
 *   · tay nghỉ `CHO_CHOT_MS` — dài hơn `SETTLE_MS` (250 ms) của bộ điều phối để khung nét của
 *     cú bấm cuối kịp bắt đầu trước, ngắn hơn nhịp «bấm xong ngồi nhìn» của một người;
 *   · hoặc NGAY TRƯỚC bất kỳ thao tác nào khác — `pointerdown`/`keydown` bắt ở pha CAPTURE trên
 *     `window`, tức chạy trước handler của thanh trượt, của ⌘Z, của dải phim. Lý do bắt buộc:
 *     `dragBase` là biến mô-đun dùng chung với mọi thanh trượt; để một cú kéo thanh chen vào
 *     giữa là chuỗi bấm bị NUỐT vào bước undo của thanh ấy. Bấm ⌘Z ngay sau chuỗi cũng đi qua
 *     cửa này: chốt trước, lùi sau — lùi đúng cả chuỗi;
 *   · hoặc khi tắt lớp dấu / đổi tab / đổi ảnh (đều đến từ một cú bấm hay một phím ⇒ đã chốt ở
 *     vế trên; vế này là lưới cho đường lập trình).
 *
 * ĐỔI ẢNH GIỮA CHỪNG: `chotNgay` kiểm `photoId` — lượt chốt muộn KHÔNG BAO GIỜ được ghi vào ảnh
 * khác. Giá trị thì đã nằm trong params của ảnh cũ từ từng cú bấm; thứ mất chỉ là bước undo.
 *
 * Nhóm `blemish` thuộc diện ADAPT-KHI-BUÔNG của bộ điều phối (`draftTier.adaptOnRelease`): pha
 * `'drag'` không vẽ khung nháp mờ nào — ảnh đứng nét, dừng `SETTLE_MS` là có MỘT khung nét.
 */
import { useChonDomStore } from './useChonDomStore';
import { useStore } from './useStore';

/** Tay nghỉ bấy nhiêu ms thì chuỗi bấm đóng thành một bước undo. */
export const CHO_CHOT_MS = 700;

/* ── chuỗi bấm đang mở ────────────────────────────────────────────────────────────────────── */

let choChot: { photoId: string; timer: ReturnType<typeof setTimeout> } | null = null;

function ngoaiLopDau(target: EventTarget | null): boolean {
  return !(target instanceof Element && target.closest('[data-chon-dom]'));
}

function truocThaoTacKhac(e: Event): void {
  if (e.type === 'pointerdown' && !ngoaiLopDau(e.target)) return; // cú bấm kế của chính chuỗi
  chotNgay();
}

function gacCua(on: boolean): void {
  if (typeof window === 'undefined') return;
  const fn = on ? window.addEventListener : window.removeEventListener;
  fn.call(window, 'pointerdown', truocThaoTacKhac, true);
  fn.call(window, 'keydown', truocThaoTacKhac, true);
}

/** Đóng chuỗi bấm đang mở thành MỘT bước undo. Không có chuỗi nào ⇒ không làm gì. */
export function chotNgay(): void {
  if (!choChot) return;
  const { photoId, timer } = choChot;
  clearTimeout(timer);
  choChot = null;
  gacCua(false);
  const s = useStore.getState();
  if (s.photoId !== photoId) return;
  const photo = s.photos[photoId];
  if (!photo) return;
  s.setParam('blemish.spots_off', [...photo.params.blemish.spots_off] as never, 'commit');
}

/** MỘT cú bấm dấu: ghi ngay (khung xem vẽ lại), hoãn bước undo tới lúc chuỗi đóng. */
export function ghiChuoiBam(next: number[]): void {
  const s = useStore.getState();
  const photoId = s.photoId;
  if (!photoId) return;
  if (choChot && choChot.photoId !== photoId) chotNgay();
  s.setParam('blemish.spots_off', next as never, 'drag');
  if (choChot) clearTimeout(choChot.timer);
  else gacCua(true);
  choChot = { photoId, timer: setTimeout(chotNgay, CHO_CHOT_MS) };
}

/** Bật lại MỌI đốm đã tắt tay — một bước undo riêng, không gộp vào chuỗi bấm. */
export function xoaHetLoaiTru(): void {
  chotNgay();
  const s = useStore.getState();
  const photo = s.photoId ? s.photos[s.photoId] : null;
  if (!photo || !photo.params.blemish.spots_off.length) return;
  s.setParam('blemish.spots_off', [] as never, 'commit');
}

/** Công tắc lớp dấu. Tắt là chốt chuỗi đang mở trước — xem đầu file. */
export function batLopDau(on: boolean): void {
  if (!on) chotNgay();
  useChonDomStore.getState().datBat(on);
}

/* Lưới cho đường lập trình: ảnh hoặc tab đổi mà không qua cú bấm/phím nào. Đổi ảnh thì bản trả
   về cũ cũng hết nghĩa — lớp dấu tự hỏi lại theo ảnh mới. */
useStore.subscribe((s, truoc) => {
  if (s.photoId === truoc.photoId && s.section === truoc.section) return;
  chotNgay();
});
