/**
 * HAI `<video>` XEN KẼ CHO PREVIEW (FC-09, 22/08) — hàm THUẦN, không React.
 *
 * VÌ SAO: một element duy nhất đổi `src` ở mối nối nguồn A→B là chuỗi loadstart → loadedmetadata
 * → seek mồi → play, mỗi bước một vòng I/O trên file 4K trong WKWebView — khựng 0,5–2 s đúng chỗ
 * người dựng cưới cần nhìn chuyển cảnh giữa hai máy quay. Hai khe (slot) 0/1: khe ĐANG HOẠT
 * ĐỘNG chứa `videoUrl` của store; khe RỖI nạp sẵn nguồn kế (xem `upcomingSourceSwitch`). Tới
 * ranh giới, store đổi `videoUrl` sang đúng URL mà khe rỗi đã giữ ⇒ chỉ HOÁN ĐỔI khe hoạt động,
 * không đổi `src` của ai, không tải lại gì.
 *
 * Hàm này quyết định khe nào giữ URL nào cho lượt render kế, từ ba thứ: trạng thái cũ, URL
 * store muốn xem, URL nên nạp sẵn. Trả lại ĐÚNG tham chiếu cũ khi không có gì đổi, để component
 * không set state vô ích.
 */
export type SlotIndex = 0 | 1;

export interface VideoSlots {
  active: SlotIndex;
  /** URL mỗi khe đang giữ; null = khe trống (không mount element). */
  urls: [string | null, string | null];
}

export const EMPTY_SLOTS: VideoSlots = { active: 0, urls: [null, null] };

export function otherSlot(i: SlotIndex): SlotIndex {
  return i === 0 ? 1 : 0;
}

export interface DeriveSlotsResult {
  slots: VideoSlots;
  /** Khe hoạt động vừa được HOÁN ĐỔI sang khe rỗi đã giữ sẵn URL — không có loadstart nào tới. */
  swapped: boolean;
}

export function deriveSlots(
  prev: VideoSlots,
  activeUrl: string | null,
  standbyUrl: string | null,
  /** URL khe rỗi PHẢI thả (decode lỗi — giữ nó là giữ một decoder chết). */
  thaUrl: string | null = null,
  /**
   * Khe rỗi được giữ CHÍNH URL đang xem (19/09 tối, gói A PRO-NEXT): mối nối CÙNG NGUỒN có nhảy (X2 — hai vùng
   * rời nhau của một file) nay cũng đi qua khe rỗi, vì seek TẠI CHỖ trên thẻ có tiếng tốn 398–416 ms (đường tiếng
   * của chính thẻ dựng lại) còn thẻ thứ hai đỗ sẵn ở điểm đến thì chỉ phải lật vai. Hai decoder của CÙNG file là
   * cái giá có chủ ý — người gọi chỉ bật khi mối nối kế là cú nhảy cùng nguồn.
   */
  choPhepTrung = false,
): DeriveSlotsResult {
  let active = prev.active;
  let urls: [string | null, string | null] = prev.urls;
  let swapped = false;

  if (urls[active] !== activeUrl) {
    if (activeUrl !== null && urls[otherSlot(active)] === activeUrl) {
      // Khe rỗi đã giữ đúng URL store muốn xem ⇒ hoán đổi, không đổi src của ai.
      active = otherSlot(active);
      swapped = true;
    } else {
      // Đổi nguội như bản một element: khe hoạt động nhận src mới.
      urls = [urls[0], urls[1]];
      urls[active] = activeUrl;
    }
  }

  // Khe rỗi: giữ URL nên nạp sẵn — không bao giờ trùng URL đang xem (vô nghĩa, tốn decoder).
  // 17/09: KHÔNG có gì để nạp sẵn thì GIỮ nguồn khe rỗi đang cầm thay vì thả. Thả = React gỡ
  // `src` + `load()` tháo decoder 4K ĐỒNG BỘ, chặn main-thread 210–280 ms (đo bản cài, log sự
  // kiện media: `pause@active` → `emptied` cách nhau đúng chừng ấy) — và nó rơi ngay SAU hoán
  // đổi, tức chính cái khựng ở mối nối mà pre-roll vừa xoá. Giữ thì A→B→A không nạp lại gì;
  // cần nguồn thứ ba thì đổi `src` một lượt (tháo + nạp) ở mốc −2 s. Hai khe ⇒ tối đa hai decoder.
  const idle = otherSlot(active);
  // Không còn gì trên màn (`activeUrl` null: đóng dự án, gỡ nguồn cuối) thì cũng không giữ: giữ là để hoán đổi
  // trở lại, mà không còn ai để trở lại — chỉ còn một file 4K bị cầm tới hết phiên.
  /* 19/09 tối: GIỮ cả khi khe rỗi cầm CHÍNH URL đang xem — ca vừa lật vai qua một cú nhảy cùng nguồn (thẻ cũ lui về
     rỗi mà vẫn giữ file ấy). Thả nó ngay là đúng cú tháo decoder đồng bộ 210–280 ms nói trên, rơi ngay sau mối nối;
     giữ thì nó chỉ bị thay khi một mối nối kế cần khe này (đổi `src` một lượt, như mọi lần). Vẫn tối đa hai decoder. */
  const giu = activeUrl !== null && urls[idle] !== null && urls[idle] !== thaUrl ? urls[idle] : null;
  const wanted = standbyUrl !== null && (standbyUrl !== activeUrl || choPhepTrung) ? standbyUrl : giu;
  if (urls[idle] !== wanted) {
    if (urls === prev.urls) urls = [urls[0], urls[1]];
    urls[idle] = wanted;
  }

  if (active === prev.active && urls === prev.urls) return { slots: prev, swapped: false };
  return { slots: { active, urls }, swapped };
}
