/**
 * NHỚ KẾT QUẢ THEO THAM CHIẾU ĐẦU VÀO — cái nạng cho những hàm thuần bị gọi hàng nghìn lần một
 * giây trên cùng một mảng.
 *
 * VÌ SAO PHẢI CÓ FILE NÀY (đo 26/08, mũi A). Zustand chạy LẠI mọi selector đang đăng ký trên MỖI
 * lần `set()`. Fast Cut ở zoom mặc định (0,68 px/giây — «cả buổi quay trên một màn hình», xem
 * `Timeline/zoom.ts`) không ảo hoá được thẻ nào: một dự án 500 clip là 500 `<SegmentCard>` cùng
 * mounted, mỗi thẻ ~30 selector. Rê playhead một nhịp = ~15 000 lượt selector. Trong đám ấy có
 * những hàm THUẦN quét cả mảng segments — `attachedAddInIds` (2 flatMap + 2 Set) và
 * `timelineOrder` (filter + slice + sort) — nên một nhịp rê tốn O(số thẻ × số clip):
 *
 *   Hồ sơ CPU của `scripts/cut/do-muot.ts` ở N=500, trước bản vá:
 *     · attachedAddInIds  ≈ 24 % tổng mẫu
 *     · timelineOrder + các câu hỏi vùng chọn dựng trên nó ≈ 10 %
 *
 * Cả hai đều là hàm thuần của MỘT mảng mà zustand giữ nguyên tham chiếu giữa các lần `set` không
 * đụng tới nó (store không bao giờ sửa mảng tại chỗ — mọi action đều `map`/`filter` ra mảng mới).
 * Nên câu trả lời rẻ nhất không phải là viết lại thuật toán mà là ĐỪNG TÍNH LẠI: mảng cũ ⇒ kết
 * quả cũ.
 *
 * BA ĐIỀU RÀNG BUỘC, đừng gỡ:
 *
 *   1. **`WeakMap`, không phải `Map`.** Khoá là chính mảng dữ liệu; `Map` sẽ giữ mọi đời segments
 *      của cả phiên sống mãi trong RAM. `WeakMap` để bộ dọn rác nhả chúng ngay khi store thả tay.
 *      Không có trần, không có LRU, không có gì phải dọn — đúng lý do chọn nó.
 *   2. **Chỉ bọc HÀM THUẦN, và kết quả phải được coi là CHỈ ĐỌC.** Mọi người gọi nay nhận CÙNG
 *      MỘT object. Ai `sort()` tại chỗ trên mảng trả về là sửa kết quả của tất cả những người
 *      khác. Người gọi cần mảng riêng thì `.slice()` trước.
 *   3. **Đầu vào phải BẤT BIẾN theo tham chiếu.** Sửa `segments` tại chỗ rồi gọi lại là nhận kết
 *      quả cũ, im lặng và sai. Điều này đúng ở đây vì store Cut không sửa mảng tại chỗ ở bất kỳ
 *      đâu (kiểm bằng grep `segments.push|splice|sort` — 0 chỗ), và `readonly` trong chữ ký các
 *      hàm được bọc là lời nhắc ấy ở tầng kiểu.
 */

/**
 * Bọc một hàm thuần MỘT THAM SỐ là object/mảng. Cùng tham chiếu vào ⇒ cùng kết quả ra, không
 * tính lại.
 */
export function nhoTheoThamChieu<A extends object, R>(tinh: (a: A) => R): (a: A) => R {
  const so = new WeakMap<A, R>();
  return (a: A): R => {
    const co = so.get(a);
    // `has` chứ không `?? tinh(a)`: một hàm trả về `undefined`/`null` hợp lệ vẫn phải được nhớ,
    // không thì cái nạng biến thành cái bẫy tính lại mỗi lượt mà nhìn vẫn như đang có cache.
    if (co !== undefined || so.has(a)) return co as R;
    const ra = tinh(a);
    so.set(a, ra);
    return ra;
  };
}

/**
 * Bọc một hàm thuần HAI THAM SỐ object/mảng — bảng hai tầng `WeakMap<A, WeakMap<B, R>>`.
 *
 * Ca dùng thật: `demClipThatDangChon(segments, selectedSegmentIds)` (`vungChon.ts`) và
 * `bangDayKhiKeo(segments, drag.memberIds)` (`dayKhiKeo.ts`). Hai mảng đều do store giữ và đều
 * chỉ đổi tham chiếu khi nội dung đổi, nên 500 thẻ cùng hỏi một câu chỉ tốn một lần tính. Người
 * gọi truyền mảng dựng tại chỗ không được lợi gì — cũng không mất gì: mục WeakMap ấy thành rác
 * ngay và bộ dọn rác lấy đi.
 */
export function nhoTheoHaiThamChieu<A extends object, B extends object, R>(
  tinh: (a: A, b: B) => R,
): (a: A, b: B) => R {
  const so = new WeakMap<A, WeakMap<B, R>>();
  return (a: A, b: B): R => {
    let tang2 = so.get(a);
    if (!tang2) {
      tang2 = new WeakMap<B, R>();
      so.set(a, tang2);
    }
    const co = tang2.get(b);
    if (co !== undefined || tang2.has(b)) return co as R;
    const ra = tinh(a, b);
    tang2.set(b, ra);
    return ra;
  };
}
