/**
 * KÉO ẢNH TRONG MÀN ALBUM — PointerEvent, không HTML5 drag-and-drop.
 *
 * ================================================================================================
 * VÌ SAO KHÔNG DÙNG LẠI `beginPhotoDrag` CỦA `lib/dropRouter.ts`
 * ================================================================================================
 * Cùng KỸ THUẬT (pointer + hit-test theo một thuộc tính DOM, vì `dragDropEnabled` của wry nuốt
 * trọn mọi cú kéo kể cả cú kéo nội bộ — lý do đầy đủ ở đầu `dropRouter.ts`), nhưng khác HỢP ĐỒNG
 * ở hai chỗ mà không nhét vừa vào bản kia:
 *
 *   1. **Đích của album là (trang, ô), không phải một số ô.** `data-collage-cell="<số>"` chỉ mang
 *      chỉ số ô trong MỘT tài liệu; album có N trang trên màn hình cùng lúc.
 *   2. **Album kéo được TỪ MỘT Ô**, không chỉ từ khay ảnh — đó chính là «kéo thả đổi ảnh giữa hai
 *      ô» của hành vi đích. `beginPhotoDrag` chỉ biết một nguồn: một `photoId` từ dải phim.
 *
 * Nên: cùng luật, cùng ngưỡng, hai bản — bản này KHÔNG đăng ký gì với router, nó sống trọn
 * trong màn Album.
 *
 * Thuộc tính hợp đồng: mỗi ô mang `data-album-cell="<trangIdx>:<oIdx>"`.
 */

import type { PointerEvent as ReactPointerEvent } from 'react';

import type { ViTriO } from './album';

/** Chỗ cú kéo bắt đầu. `'o'` mang cả ô nguồn để bên nhận biết đây là một phép HOÁN VỊ. */
export type NguonKeo =
  | { kind: 'khay'; photoId: string }
  | { kind: 'o'; o: ViTriO; photoId: string | null };

export type AlbumDragEvent =
  | { type: 'move'; nguon: NguonKeo; o: ViTriO | null }
  | { type: 'drop'; nguon: NguonKeo; o: ViTriO }
  | { type: 'end' };

const listeners = new Set<(e: AlbumDragEvent) => void>();

/** Nghe một phiên kéo. Đích (lưới trang) tự vẽ ô sáng và tự ghi khi có `drop`. */
export function subscribeAlbumDrag(fn: (e: AlbumDragEvent) => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

function phat(e: AlbumDragEvent): void {
  for (const fn of listeners) fn(e);
}

/** Ngưỡng px phân biệt BẤM và KÉO — cùng con số 4 của `beginPhotoDrag`, cùng lý do. */
const SLOP = 4;

/**
 * THƯỚC CỦA CÂY ĐÃ PHÓNG. App đặt CSS `zoom: var(--ui-zoom)` lên `:root` (Shift+Cộng/Trừ), nên
 * `event.clientX` và `getBoundingClientRect()` trả px KHUNG NHÌN, còn mọi con số nằm trong bố
 * cục (bề rộng `style`, hộp ô tính từ khổ hiển thị của trang) là px CSS CHƯA phóng. Chia một lần
 * ở đây là chỗ DUY NHẤT của màn album phải biết chuyện đó — cả hai cử chỉ dưới cùng gọi nó.
 */
function uiZoom(): number {
  const v = parseFloat(getComputedStyle(document.documentElement).zoom || '1');
  return Number.isFinite(v) && v > 0 ? v : 1;
}

function oDuoi(x: number, y: number): ViTriO | null {
  const hit = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-album-cell]');
  const raw = hit?.dataset.albumCell;
  if (raw === undefined) return null;
  const [a, b] = raw.split(':');
  const trangIdx = Number(a);
  const oIdx = Number(b);
  if (!Number.isInteger(trangIdx) || !Number.isInteger(oIdx)) return null;
  return { trangIdx, oIdx };
}

function cungO(a: ViTriO | null, b: ViTriO | null): boolean {
  if (!a || !b) return a === b;
  return a.trangIdx === b.trangIdx && a.oIdx === b.oIdx;
}

/**
 * ARM một phiên kéo từ `pointerdown`.
 *
 * «Arm» chứ không «start»: chưa dựng thẻ ma cho tới khi con trỏ đi quá ngưỡng, nên bấm-rồi-thả
 * tại chỗ vẫn là một cú CHỌN Ô bình thường. Dựng bóng ma ngay từ pointerdown là mỗi cú bấm chọn
 * ô lại nháy một cái bóng — cùng bài học của `beginPhotoDrag`.
 */
export function beginAlbumDrag(nguon: NguonKeo, event: ReactPointerEvent<HTMLElement>): void {
  if (event.button !== 0) return;
  const goc = event.currentTarget;
  const x0 = event.clientX;
  const y0 = event.clientY;
  let ma: HTMLElement | null = null;
  let o: ViTriO | null = null;

  /* ⚠ HỆ TOẠ ĐỘ: CHUỘT ĐO Ở KHUNG NHÌN, THẺ MA SỐNG TRONG MỘT CÂY CÓ `zoom` (sửa 07/09 v12).
     App phóng giao diện bằng CSS `zoom` trên `:root` (`index.css`, `--ui-zoom`). Thẻ ma là con
     của `<body>`, tức NẰM TRONG cây đã phóng — nên một `translate(N px)` của nó hiện ra ở
     `N × zoom` pixel khung nhìn, còn `event.clientX` thì đo bằng pixel khung nhìn. Hai thước khác
     nhau cộng thẳng vào nhau: ở zoom 1 chúng trùng nên bọ ẩn suốt, ở zoom khác 1 thì lệch đúng
     tỉ lệ ấy.
     ĐO ĐƯỢC trên bản dev, kéo cùng một quãng: zoom 1 lệch (0, 0) · zoom 0,8 lệch (−143, −68) ·
     zoom 1,25 lệch (+150, +21). Đây đúng họ bọ «cọ vẽ lệch con trỏ» đã trả giá trước đây — cùng
     một nguyên nhân: trộn px khung nhìn với px của một cây đã phóng.
     `getBoundingClientRect()` cũng trả px khung nhìn, nên bề rộng phải chia zoom TRƯỚC khi đem
     gán vào `style.width` — nếu không thẻ ma còn to lên đúng bằng zoom, và sai số nhân đôi. */
  const zoom = uiZoom();

  const dungMa = (): HTMLElement => {
    const r0 = goc.getBoundingClientRect();
    const rect = { width: r0.width / zoom, height: r0.height / zoom };
    // Nhân bản chính phần tử đang cầm: khay ảnh và ô trang có hai hình dạng khác nhau, và bản
    // sao thì luôn giống thứ người ta vừa nhấc lên.
    const node = goc.cloneNode(true) as HTMLElement;
    node.style.cssText =
      `position:fixed;left:0;top:0;width:${rect.width}px;height:${rect.height}px;` +
      // `pointer-events:none` là BẮT BUỘC — thiếu nó thì thẻ ma tự che đích và hit-test luôn
      // trả về chính nó.
      'pointer-events:none;opacity:0.75;z-index:2147483647;transform:translate(-9999px,-9999px)';
    document.body.appendChild(node);
    return node;
  };

  const onMove = (e: PointerEvent): void => {
    if (!ma) {
      if (Math.hypot(e.clientX - x0, e.clientY - y0) < SLOP) return;
      ma = dungMa();
    }
    /* Đọc bề rộng từ `style` (px CSS ta vừa đặt) chứ không từ `getBoundingClientRect` (px khung
       nhìn) — trộn hai thước ở đây chính là nửa còn lại của bọ trên. */
    const w = parseFloat(ma.style.width) || 0;
    const h = parseFloat(ma.style.height) || 0;
    ma.style.transform = `translate(${e.clientX / zoom - w / 2}px, ${e.clientY / zoom - h / 2}px)`;
    const tiep = oDuoi(e.clientX, e.clientY);
    if (!cungO(tiep, o)) {
      o = tiep;
      phat({ type: 'move', nguon, o });
    }
  };

  const xong = (e: PointerEvent, daTha: boolean): void => {
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onCancel);
    if (!ma) return; // chưa qua ngưỡng: đây là một cú bấm, không phải cú kéo
    ma.remove();
    const dich = daTha ? oDuoi(e.clientX, e.clientY) : null;
    if (dich) phat({ type: 'drop', nguon, o: dich });
    phat({ type: 'end' });
    if (!daTha) return;
    /* Nuốt cú `click` sinh ra ngay sau `pointerup`: không có khối này thì kéo một ảnh vào ô cũng
       đồng thời CHỌN ô đó / mở ảnh — hai việc từ một thao tác. CHỈ ở nhánh `pointerup`:
       `pointercancel` (OS cướp cử chỉ) không sinh click nào, nên bộ nuốt cài lúc đó sẽ nằm phục
       và ăn mất cú bấm KẾ TIẾP không liên quan (bẫy audit 20/08). */
    const nuot = (c: MouseEvent): void => {
      c.stopPropagation();
      c.preventDefault();
    };
    window.addEventListener('click', nuot, { capture: true, once: true });
    window.setTimeout(() => window.removeEventListener('click', nuot, { capture: true }), 0);
  };
  const onUp = (e: PointerEvent): void => xong(e, true);
  const onCancel = (e: PointerEvent): void => xong(e, false);

  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onCancel);
}

/**
 * KÉO ẢNH BÊN TRONG MỘT Ô (07/09) — cử chỉ THỨ HAI của màn album, khác hẳn cử chỉ trên.
 *
 * ================================================================================================
 * HAI CỬ CHỈ TRÊN CÙNG MỘT NÚT CHUỘT, VÀ CÁI GÌ PHÂN XỬ
 * ================================================================================================
 * `beginAlbumDrag` mang ẢNH ĐI CHỖ KHÁC (hoán vị hai ô). Hàm này để ẢNH NGUYÊN CHỖ và dịch khung
 * hình bên trong ô. Người dùng nhấn cùng một nút, nên phải có đúng một luật phân xử, và luật ấy
 * là Ô ĐANG CHỌN:
 *
 *   · ô CHƯA chọn → kéo = mang ảnh sang ô khác (hành vi có từ 23/08, không đổi một chút nào)
 *   · ô ĐANG chọn → kéo = dời ảnh trong khung (bấm một cái để chọn, rồi kéo — đúng nếp Canva/
 *     Lightroom, và là nếp duy nhất không đòi thêm phím bổ trợ hay một cú nhấp đúp)
 *
 * Chọn luật này thay vì «giữ Alt để pan» vì phím bổ trợ là thứ không nhìn thấy: Boss báo lỗi là
 * «đang không phóng to, thu nhỏ hay di chuyển được» — thêm một phím ẩn thì tính năng vẫn không
 * tồn tại với người không đọc tài liệu. Ô đang chọn thì có viền sáng, và thanh công cụ dưới
 * canvas hiện đúng cụm điều khiển của nó.
 *
 * KHÔNG dựng thẻ ma và KHÔNG hit-test: ảnh không rời ô, nên không có đích nào để dò. Chỉ có delta
 * — và delta phải CHIA `uiZoom()` vì `clientX` đo ở khung nhìn còn hộp ô đo trong cây đã phóng
 * (cùng cái bẫy đã làm thẻ ma lệch tâm, xem khối ⚠ ở trên).
 *
 * `batDau` ở lượt phát ĐẦU TIÊN của cử chỉ để bên nhận gói cả cú kéo vào MỘT bước undo
 * (`capNhatNet`). Phát lượt đầu chỉ khi đã qua `SLOP`, nên một cú bấm chọn ô không đẻ ra bước
 * undo rỗng nào.
 */
export function beginKeoAnhTrongO(
  event: ReactPointerEvent<HTMLElement>,
  onKeo: (dxPx: number, dyPx: number, batDau: boolean) => void,
): void {
  if (event.button !== 0) return;
  const zoom = uiZoom();
  const x0 = event.clientX;
  const y0 = event.clientY;
  let truocX = x0;
  let truocY = y0;
  let daQuaNguong = false;
  let daPhat = false;

  const onMove = (e: PointerEvent): void => {
    if (!daQuaNguong) {
      if (Math.hypot(e.clientX - x0, e.clientY - y0) < SLOP) return;
      daQuaNguong = true;
      /* Bỏ luôn quãng SLOP: tính delta từ ĐIỂM VƯỢT NGƯỠNG chứ không từ điểm đặt tay, nếu không
         ảnh giật một cái 4 px ngay lúc bắt đầu kéo. */
      truocX = e.clientX;
      truocY = e.clientY;
      return;
    }
    const dx = (e.clientX - truocX) / zoom;
    const dy = (e.clientY - truocY) / zoom;
    truocX = e.clientX;
    truocY = e.clientY;
    if (dx === 0 && dy === 0) return;
    onKeo(dx, dy, !daPhat);
    daPhat = true;
  };

  const xong = (): void => {
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', xong);
    window.removeEventListener('pointercancel', xong);
    if (!daPhat) return;
    /* Nuốt cú `click` sau `pointerup` — cùng lý do và cùng cách với cử chỉ hoán vị ở trên: không
       có nó thì mỗi cú kéo dời ảnh cũng bắn thêm một cú CHỌN Ô. */
    const nuot = (c: MouseEvent): void => {
      c.stopPropagation();
      c.preventDefault();
    };
    window.addEventListener('click', nuot, { capture: true, once: true });
    window.setTimeout(() => window.removeEventListener('click', nuot, { capture: true }), 0);
  };

  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', xong);
  window.addEventListener('pointercancel', xong);
}
