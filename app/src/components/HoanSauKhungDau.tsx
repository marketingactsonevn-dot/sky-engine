/**
 * HOÃN MỘT DANH SÁCH DÀI SANG SAU KHUNG HÌNH ĐẦU — mũi MƯỢT-2, 30/08.
 *
 * ============================================================================================
 * BỆNH: MỘT CÚ ĐỔI WORKSPACE LÀ MỘT COMMIT DUY NHẤT DÀI 55–71 ms
 * ============================================================================================
 * Đổi workspace là gỡ cả cây này dựng cả cây kia. Bàn cân Chrome (`npm run do:chrome`, cột
 * `phaMs` thêm trong chính mũi này) chỉ thẳng vào thủ phạm — bốn commit của một cú đổi KHÔNG
 * chia đều, mà là **một commit ăn hết**:
 *
 *     đổi sang cut     : u54.4  n5.8  n0.0  u0.0     ← 54,4 ms trong 60,2 ms React
 *     đổi sang retouch : u70.7  n2.8  u0.6  u1.2     ← 70,7 ms trong 75,3 ms React
 *
 * Ba commit sau là 0–8 ms, tức mọi cách «bớt số commit» đều KHÔNG phải cửa sửa — đã đo, đã loại.
 * Cửa duy nhất là chẻ chính cái commit đầu ấy.
 *
 * Và nó chẻ được, vì phần lớn nó là MỘT DANH SÁCH DÀI. Phép soi vi sai, cùng lệnh, cùng cửa sổ
 * 1512×858, chỉ đổi cỡ lô (mỗi ô là ms từ lúc gọi `setWorkspace` tới sau khung hình kế):
 *
 *     N=300 NCLIP=200 → vào cut 85 ms · vào retouch 95 ms
 *     N=300 NCLIP=20  → vào cut 27 ms · vào retouch 70 ms   ← GỠ cây 3 280 node chỉ tốn 27 ms
 *     N=20  NCLIP=20  → vào cut 27 ms · vào retouch 31 ms
 *
 * Đọc ngang hàng giữa: **gỡ cây cũ gần như MIỄN PHÍ; tiền nằm ở DỰNG danh sách của cây mới.**
 * Từ ba hàng ấy ra hai độ dốc, và đó là chỗ hai con ngưỡng dưới đây ra đời:
 *
 *     dải phim Retouch : nền ~28 ms + **0,146 ms mỗi ảnh**   ⇒ quá một khung 16 ms ở ~115 ảnh
 *     timeline Cut     : nền ~21 ms + **0,33 ms mỗi clip**   ⇒ quá một khung 16 ms ở ~50 clip
 *
 * ============================================================================================
 * THUỐC: HAI PHA CỦA CHÍNH REACT, KHÔNG PHẢI MỘT CÁI HẸN GIỜ
 * ============================================================================================
 * `useDeferredValue(true, false)` trả `false` ở lượt vẽ ĐẦU của component này rồi tự lên lịch
 * một lượt vẽ thứ hai trả `true`. Lượt hai chạy ở mức ưu tiên «transition», tức React nhả cho
 * trình duyệt VẼ XONG khung đầu rồi mới dựng danh sách. Vỏ workspace hiện ra ngay; danh sách
 * điền vào ngay sau đó.
 *
 * BA LÝ DO CHỌN NÓ THAY VÌ `requestAnimationFrame` + `setState` (đã cân, đã loại):
 *
 *   1. **`act()` XẢ NÓ.** Mọi gate/thước jsdom của repo dựng cây trong `await act(...)`. Một cái
 *      hẹn rAF thì jsdom không chắc bắn (chỉ có khi `pretendToBeVisual`), nên `do:filmstrip` và
 *      `do:muot` — hai thước dựng 300 ảnh — sẽ lặng lẽ đo một dải phim RỖNG mà vẫn in ra một
 *      bảng số đẹp. Đó đúng là tội §F-CSS đã trả giá một lần trong ngày: một thước đo nhầm một
 *      app khác. `useDeferredValue` là lịch của chính React nên `act()` xả tới cùng.
 *   2. **KHÔNG THÊM MỘT ĐỒNG HỒ NÀO.** Gate `check:pin` (mũi PIN, cùng ngày) đếm `setTimeout`
 *      treo và `rAF` treo lúc app rảnh. Cơ chế này không tạo cái nào — nó là hai lượt vẽ, xong
 *      là hết.
 *   3. **KHÔNG SNIFF MÔI TRƯỜNG.** Không có nhánh «nếu là jsdom thì…»; jsdom và Chrome chạy đúng
 *      một đường mã, chỉ khác ai xả lượt hai.
 *
 * WRAPPER LÀ MỘT COMPONENT RIÊNG, VÀ ĐÓ LÀ CẢ Ý ĐỒ — không phải để cho gọn. Nếu đặt
 * `useDeferredValue` trong `<App>` thì lượt vẽ thứ hai là vẽ lại CẢ `<App>` (Viewer 63 prop,
 * chín panel, rail, header) chỉ để mount thêm dải phim — tức trả tiền phần nền HAI LẦN và tổng
 * công còn xấu hơn trước khi sửa. Ở đây lượt hai chỉ vẽ lại đúng cái vỏ này. `children` mà cha
 * dựng ra chỉ là một OBJECT element, dựng nó không tốn gì; cái tốn tiền là RENDER nó, và render
 * hay không là quyền của vỏ này.
 *
 * `hoan` LÀ CỬA, VÀ MẶC ĐỊNH LÀ ĐÓNG. Dưới ngưỡng thì không hoãn một nhịp nào: một dải phim 5
 * ảnh dựng xong trong chưa tới 1 ms, hoãn nó chỉ đổi một cú đổi mượt sẵn lấy một khung hình
 * trống — lỗ vốn. Cửa đóng cũng là thứ giữ MỌI gate hiện có đứng nguyên trên đường mã cũ: lô
 * lớn nhất mà một gate dựng `<CutWorkspace>` là 12 clip, và gate dựng `<App>` nhiều ảnh nhất là
 * 100 (`do:perf`) — cả hai dưới ngưỡng, nên không gate nào đổi hành vi vì mũi này.
 *
 * KHÔNG CÓ NHẤP BỐ CỤC. Hai chỗ dùng đều là ô có CHIỀU CAO RIÊNG, không phụ thuộc con:
 * `.h-shell-filmstrip` của `Shell.tsx` và `style={{height: timelineHeight}}` của
 * `CutWorkspace.tsx`. Nên hoãn con chỉ hoãn NỘI DUNG — không một pixel nào xê dịch, không một
 * lần reflow nào thêm.
 */

import React from 'react';

/**
 * NGƯỠNG DẢI PHIM — trên bao nhiêu ảnh thì dựng dải phim đáng bị đẩy ra khỏi khung hình đầu.
 * 120 ≈ chỗ 0,146 ms/ảnh vượt một khung 16 ms (xem bảng vi sai ở đầu file). Không phải một con
 * số tròn cho đẹp: dưới nó, cú đổi đã đo được là 0 khung rơi và 0 ms chặn.
 */
export const NGUONG_ANH_HOAN = 120;

/**
 * NGƯỠNG TIMELINE — clip đắt hơn ảnh gấp đôi (0,33 so với 0,146 ms), nên ngưỡng thấp hơn đúng
 * theo tỉ lệ ấy chứ không phải theo cảm giác.
 */
export const NGUONG_CLIP_HOAN = 60;

interface Props {
  /** Cửa: `false` thì không hoãn gì cả, con vẽ ngay ở lượt đầu như trước mũi này. */
  hoan: boolean;
  children: React.ReactNode;
}

/**
 * VỎ TRONG — chỉ được MOUNT khi cửa mở, và đó là cả lý do nó tách ra thành một component riêng.
 *
 * Bản đầu gộp cả hai làm một và lọc bằng `initialValue`: `useDeferredValue(true, !hoan)`, tin
 * rằng cửa đóng ⇒ hai giá trị bằng nhau ⇒ React không xếp lịch lượt hai. **SAI, và gate WS-01
 * bắt tại trận:** cửa đóng vẫn ra `[1, 1]` — React xếp lịch một lượt vẽ deferred ở lượt mount
 * BẤT KỂ hai giá trị có bằng nhau hay không. Lượt ấy gần như miễn phí (con là cùng một object
 * element nên React bỏ qua cả nhánh) nhưng nó vẫn là một commit thừa trên đường nóng, và bàn cân
 * Chrome đọc thẳng ra: 4,00 → 5,50 lượt vẽ mỗi cú đổi workspace.
 *
 * Cách duy nhất để KHÔNG có lượt hai là KHÔNG GỌI hook — mà hook thì không được đứng sau `if`.
 * Nên cái `if` chuyển lên một bậc: cửa đóng thì vỏ này không tồn tại.
 */
function VoHoan({ children }: { children: React.ReactNode }): React.ReactNode {
  /* `true` là giá trị thật, `false` là giá trị của LƯỢT VẼ ĐẦU — xem khối «THUỐC» ở đầu file. */
  const daQuaKhungDau = React.useDeferredValue(true, false);
  if (daQuaKhungDau) return children;
  return null;
}

export function HoanSauKhungDau({ hoan, children }: Props): React.ReactNode {
  /**
   * CHỐT CỬA Ở LƯỢT MOUNT, KHÔNG ĐỌC LẠI `hoan` VỀ SAU — `useState` không có setter, tức đây là
   * một phép chụp một lần chứ không phải một ô nhớ.
   *
   * VÌ SAO: câu hỏi thật là «lúc VÀO workspace này thì danh sách có dài không», không phải «ngay
   * lúc này có dài không». Nếu đọc `hoan` sống thì người dùng thêm ảnh vượt ngưỡng 120 GIỮA
   * phiên sẽ làm `<VoHoan>` mount mới ngay tại đó — và dải phim đang đầy chớp mất đúng một khung
   * hình, không vì cú đổi workspace nào cả. Chốt ở mount thì cửa chỉ đổi ở lần vào sau, đúng
   * khoảnh mà việc hoãn có nghĩa.
   */
  const [hoanLucVao] = React.useState(hoan);
  if (hoanLucVao) return React.createElement(VoHoan, null, children);
  return children;
}
