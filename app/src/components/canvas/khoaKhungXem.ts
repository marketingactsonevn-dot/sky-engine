/**
 * KHOÁ KHUNG XEM TRONG SUỐT MỘT NÉT VẼ — cái chốt thứ hai của bug «cọ giật ở rìa» (04/09).
 *
 * ==========================================================================================
 * VÌ SAO PHẢI CÓ
 * ==========================================================================================
 * `Viewer` sở hữu zoom/pan. Nó có HAI đường dời ảnh, và cả hai đều chạy ĐƯỢC trong lúc tay
 * đang giữ cọ:
 *
 *   · `handlePanDown` (kéo chuột để dời ảnh) — đã bị chặn bằng `[data-stops-pan]`, nhưng chỉ
 *     ba trên năm lớp vẽ có gắn thuộc tính ấy (Heal và mặt vẽ Design thì KHÔNG).
 *   · `wheelRef` — listener `wheel` gắn tay trên `contentRef`. Cuộn thường = DỜI ẢNH, ⌘+cuộn =
 *     phóng to. Nó không hỏi `[data-stops-pan]`, không hỏi có đang vẽ hay không. Trackpad
 *     Magic Trackpad bắn `wheel` chỉ vì hai ngón chạm lệch trong lúc ngón cái đang giữ nút —
 *     và ở rìa ảnh thì đó là chuyện thường xuyên vì tay đang với ra mép.
 *
 * Ảnh dịch dưới chân con trỏ giữa một nét = đúng hai triệu chứng Đại ca tả: nét «giật lung
 * tung» (điểm đã đắp nằm theo hệ toạ độ cũ, điểm mới theo hệ mới) và «chuột nhảy vị trí»
 * (vòng cọ vẽ theo hộp đã chụp, còn ảnh thì trôi đi).
 *
 * Nên: một nét vẽ CHIẾM QUYỀN khung xem. Không phải «bù trừ cho ảnh trôi» — bù trừ là chấp
 * nhận rằng giữa nét ảnh vẫn trôi, và người vẽ vẫn thấy tranh chạy dưới tay mình.
 *
 * ==========================================================================================
 * VÌ SAO LÀ BIẾN MỨC MODULE CHỨ KHÔNG PHẢI CONTEXT/STORE
 * ==========================================================================================
 * Bên đọc (`wheelRef`, `handlePanDown`) là handler MỆNH LỆNH, đọc đúng lúc sự kiện nổ. Nó
 * không cần render lại khi cờ đổi — cho cờ này vào store là mua một lượt render cho cả cây
 * `Viewer` ở mỗi lần đặt tay xuống và nhấc tay lên, tức là đúng thứ `useBrushStroke` đang
 * tiết chế bằng `requestAnimationFrame`.
 *
 * Đếm chứ không phải cờ bật/tắt: hai lớp phủ có thể cùng sống (mặt vẽ Design nằm trên lớp
 * chrome của chính nó), và một `finish` chạy hai lần (pointerup rồi unmount) không được phép
 * mở khoá của nét khác.
 *
 * ==========================================================================================
 * VÌ SAO CÓ THÊM MỘT KÊNH BÁO TIN — 04/09 tối, lần sửa thứ hai
 * ==========================================================================================
 * Chặn `wheel`/`handlePanDown` là chưa đủ, vì `Viewer` còn một đường dời ảnh THỨ BA mà không
 * ai bấm cả: `geometry` tự tính lại khi `box` (ResizeObserver) hay `natural` (ảnh vừa nạp) đổi
 * — kẹp lại `panValue`, tính lại `left/top/drawW/drawH`, tự căn giữa. Không nút nào bị bấm, mà
 * ảnh vẫn dịch dưới tay đang vẽ. Nên `Viewer` phải ĐÓNG BĂNG cả cụm hình học trong nét.
 *
 * Đóng băng thì phải có lúc TAN BĂNG, và đó là chỗ cần kênh báo tin: nét kết thúc trong một
 * handler mức `window` của lớp phủ CON, còn `Viewer` là cha — React không dựng lại cha khi con
 * đổi state, nên nếu không ai gõ cửa thì `Viewer` giữ nguyên hình học cũ (khổ ảnh sai) cho tới
 * lượt render tình cờ tiếp theo.
 *
 * Chỉ báo lúc NHẢ, không báo lúc chiếm: lúc chiếm thì hình học đang đúng, một lượt render ở đó
 * là chi phí thuần — đúng cái mà khối ghi chú trên tránh. Một nét = ĐÚNG MỘT lượt render thêm
 * cho cây `Viewer`, ở lúc nhấc tay.
 */

let dangGiu = 0;

/** Số lần khoá được NHẢ HẲN (sổ đếm về 0). `Viewer` lấy làm dep của `geometry` — xem dưới. */
let soLanNha = 0;

/** Người nghe tin «khoá vừa nhả hẳn». Thực tế chỉ có một: `Viewer`. */
const nguoiNghe = new Set<() => void>();

function baoNha(): void {
  soLanNha += 1;
  /* Chép ra mảng trước khi gọi: người nghe có quyền huỷ đăng ký ngay trong lượt báo (Viewer
     unmount giữa nét), và sửa Set trong lúc đang duyệt nó là một lỗi im lặng. */
  for (const nghe of [...nguoiNghe]) nghe();
}

/** Có nét vẽ nào đang chiếm khung xem không — `Viewer` hỏi câu này trước khi dời/phóng ảnh. */
export function dangVeNet(): boolean {
  return dangGiu > 0;
}

/** Sổ đếm số lần nhả khoá — giá trị này ĐỔI là tín hiệu «được phép tính lại hình học». */
export function soLanNhaKhungXem(): number {
  return soLanNha;
}

/** Đăng ký nghe tin «khoá vừa nhả hẳn». Trả về hàm huỷ đăng ký. */
export function theoDoiNhaKhungXem(nghe: () => void): () => void {
  nguoiNghe.add(nghe);
  return () => {
    nguoiNghe.delete(nghe);
  };
}

/**
 * Chiếm khung xem. Trả về hàm NHẢ — gọi bao nhiêu lần cũng chỉ nhả một lần (xem ghi chú trên:
 * `finish` của các lớp phủ chạy được nhiều lần cho cùng một nét).
 */
export function chiemKhungXem(): () => void {
  dangGiu += 1;
  let daNha = false;
  return () => {
    if (daNha) return;
    daNha = true;
    dangGiu = Math.max(0, dangGiu - 1);
    if (dangGiu === 0) baoNha();
  };
}

/** Chỉ cho gate: đặt lại sổ đếm giữa hai phép thử. */
export function datLaiKhoaKhungXem(): void {
  const dangKhoa = dangGiu > 0;
  dangGiu = 0;
  // Đặt lại GIỮA một nét cũng là một lần nhả: `Viewer` phải được tan băng, không thì phép thử
  // sau chạy trên hình học của phép thử trước.
  if (dangKhoa) baoNha();
}
