/**
 * CẦU NỐI HAI CÔNG CỤ CỦA BƯỚC CUSTOM — «Dựng highlight» và «Xoá watermark» (mũi FC-UX, 28/08).
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * VÌ SAO CÓ FILE NÀY, VÀ VÌ SAO NÓ KHÔNG NẰM TRONG `useStore.ts`
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Đại ca báo (bản cài 3.3, vấn đề 5): hai nút ấy nằm cuối cột Phiên bên phải nên KHÔNG THẤY.
 * Chúng dời sang khu điều khiển TIMELINE, cạnh «Bỏ chọn tất cả» — tức chỗ BẤM (`Timeline.tsx`)
 * và chỗ VẼ (`CutWorkspace.tsx` + khung xem trước) nay là hai cây con khác nhau, không còn quan
 * hệ cha–con để truyền prop. Một trong hai cách nối chúng lại:
 *
 *   (a) kéo cờ mở/đóng vào `useStore.ts` — nhưng đó là store CỦA CUT LIST: mỗi lần `set()` ở đó
 *       đi qua `recordHistory`/`exportSignature`, và một cờ giao diện thuần tuý lẫn vào đấy là
 *       thêm rác cho undo và thêm lượt vẽ cho timeline đang phát (§I-bis-3/4).
 *   (b) một store TÍ HON, riêng, chỉ giữ trạng thái GIAO DIỆN của hai công cụ. ← chọn cái này.
 *
 * Nó cũng là ranh giới với mũi FC-STATE: mũi ấy giữ `useStore.ts`, mũi này không đụng vào.
 *
 * MỖI SELECTOR TRẢ ĐÚNG MỘT TRƯỜNG — luật §I-bis-3. Ai đọc cũng `useCongCu((s) => s.<một
 * trường>)`, không ai dựng object mới trong selector, nên `check:selectors` không có gì để bắt và
 * không lượt `set()` nào ở đây làm timeline vẽ lại.
 *
 * Câu này CHO TỚI 06/09 đọc là «bốn trường, tất cả nguyên thuỷ — không có mảng, không có object».
 * Nay store có BẢY trường và `neoZoomConTro` (mũi THAY-KHỐI) là một object `{ sec, lechPx } |
 * null`. Luật không đổi vì luật thật nằm ở SELECTOR chứ không ở kiểu của trường: object ấy được
 * cất nguyên vào state rồi đọc ra nguyên, tức tham chiếu ổn định giữa hai lượt `set` không liên
 * quan. Thứ bị cấm vẫn là `useCongCu((s) => ({ a: s.a, b: s.b }))` — dựng mới mỗi lần chạy.
 *
 * `luotWatermark` LÀ MỘT CON ĐẾM, KHÔNG PHẢI MỘT CỜ, và đó là điểm mấu chốt: bấm nút lần thứ hai
 * trong lúc khung duyệt ĐANG MỞ phải chạy lại lượt dò trên vùng chọn MỚI. Nếu chỉ có cờ
 * `watermarkMo` thì lần bấm thứ hai không đổi state nào và không effect nào chạy — đúng cái
 * «bấm mà không thấy gì xảy ra» mà đợt này sinh ra để chữa.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * HAI CÔNG CỤ LOẠI TRỪ NHAU — `congCuSanKhau` (lệnh Đại ca sáng 04/09, sau khi xem bản 2.0)
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * «Khi chọn Build highlight chỉ hiện Build highlight, khi chọn Remove watermark chỉ hiện Remove
 * watermark — hai chức năng không hoạt động song song, chọn cái này thì tự đóng cái kia.»
 *
 * Trước 04/09 hai cờ độc lập: mở cả hai là dải highlight nằm dưới thẻ khung, khung watermark
 * chiếm thẻ khung, cột phải theo watermark (ưu tiên của `sidebarNguCanh`) — ba thứ nói về hai
 * việc cùng lúc. Nay `congCuSanKhau` là CÂU TRẢ LỜI DUY NHẤT cho «sân khấu đang cầm công cụ
 * nào»: `'highlight' | 'watermark' | null`. Hai cờ boolean GIỮ LẠI (vì `CutWorkspace`,
 * `sidebarNguCanh`, hai gate và hai panel cột phải đọc chúng) nhưng chúng là BẢN CHIẾU của cờ này
 * và CHỈ bốn hành động dưới đây được ghi — mở cái này là cái kia về `false` trong CÙNG một lượt
 * `set` (hai lượt là một khung hình có cả hai cùng mở). Nút trên thanh timeline đọc
 * `congCuSanKhau` để bật `aria-pressed`.
 */
import { create } from 'zustand';

/** Công cụ đang cầm trên sân khấu (khung xem trước + dải dưới nó). `null` = không cái nào. */
export type CongCuSanKhau = 'highlight' | 'watermark' | null;

interface CongCuState {
  /** Công cụ đang cầm — nguồn sự thật; hai cờ dưới là bản chiếu của nó. */
  congCuSanKhau: CongCuSanKhau;
  /** Dải «Dựng highlight» đang mở (= `congCuSanKhau === 'highlight'`). */
  highlightMo: boolean;
  /** Chế độ «Xoá watermark» đang chiếm khung xem trước (= `congCuSanKhau === 'watermark'`). */
  watermarkMo: boolean;
  /** Tăng mỗi lần bấm nút — xem docstring đầu file: đây là thứ khởi động MỘT lượt dò mới. */
  luotWatermark: number;
  /**
   * Số mục watermark còn đang chạy trong Rust. `CutWorkspace` ghi (nó là chỗ cắm tai nghe hàng
   * đợi từ lúc mount), nút trên thanh timeline đọc — để lô vẫn nhìn thấy được sau khi đóng khung
   * duyệt, đúng như chip đếm cũ ở cột Phiên đã làm.
   */
  watermarkDangChay: number;
  /**
   * Chiều cao THẬT (px layout) của thanh công cụ timeline — `<Timeline>` đo và ghi, `CutWorkspace`
   * đọc để tính sàn (`timelineMinPx`, tham số thứ tư). 0 = chưa đo (khung hình đầu) ⇒ sàn dùng số
   * dự phòng `TIMELINE_TOOLBAR_H`. Ở đây chứ không ở `useStore` vì cùng lý do với năm trường trên:
   * đây là trạng thái GIAO DIỆN, đổi theo bề rộng cửa sổ, không được đi qua lịch sử undo.
   */
  timelineToolbarPx: number;
  /**
   * NEO ZOOM THEO CON TRỎ cho cú ⌘+lăn kế tiếp (mũi THAY-KHỐI 06/09): `useKeyboardShortcuts` ghi
   * giây-dưới-con-trỏ + khoảng cách tới mép trái khung NGAY TRƯỚC khi đổi zoom; `Timeline` đọc một
   * lần trong effect neo (`neoKhiPhongTo`) rồi xoá. Ở đây vì cùng lẽ với `timelineToolbarPx`: trạng
   * thái giao diện, không qua lịch sử undo. Null = không có neo ưu tiên ⇒ neo REC/giữa khung.
   */
  neoZoomConTro: { sec: number; lechPx: number } | null;

  moHighlight: () => void;
  dongHighlight: () => void;
  moWatermark: () => void;
  dongWatermark: () => void;
  datWatermarkDangChay: (n: number) => void;
  datTimelineToolbarPx: (px: number) => void;
  datNeoZoomConTro: (neo: { sec: number; lechPx: number } | null) => void;
}

export const useCongCu = create<CongCuState>((set) => ({
  congCuSanKhau: null,
  highlightMo: false,
  watermarkMo: false,
  luotWatermark: 0,
  watermarkDangChay: 0,
  timelineToolbarPx: 0,
  neoZoomConTro: null,

  // Mở highlight là ĐÓNG watermark trong cùng lượt `set` — loại trừ nhau (đầu file).
  moHighlight: () => set({ congCuSanKhau: 'highlight', highlightMo: true, watermarkMo: false }),
  // Đóng thì cờ chung về `null` — trừ khi cái kia đang mở (chỉ xảy ra nếu ai đó `setState` tay
  // vào cờ boolean; tính lại từ cờ kia để bản chiếu không bao giờ lệch nguồn).
  dongHighlight: () =>
    set((s) => ({ highlightMo: false, congCuSanKhau: s.watermarkMo ? 'watermark' : null })),
  // Mở VÀ tăng con đếm trong CÙNG một lượt `set`: hai lượt ghi là hai lượt vẽ, và lượt giữa có
  // `watermarkMo: true` với con đếm CŨ — đủ để effect dò chạy trên vùng chọn của lượt trước.
  // Cũng trong lượt ấy: highlight ĐÓNG.
  moWatermark: () =>
    set((s) => ({
      congCuSanKhau: 'watermark',
      watermarkMo: true,
      highlightMo: false,
      luotWatermark: s.luotWatermark + 1,
    })),
  dongWatermark: () =>
    set((s) => ({ watermarkMo: false, congCuSanKhau: s.highlightMo ? 'highlight' : null })),
  datWatermarkDangChay: (n) => set({ watermarkDangChay: n }),
  // Chỉ ghi khi ĐỔI: hàm đo chạy sau mỗi commit của Timeline, ghi số cũ là đánh thức CutWorkspace vô ích.
  datTimelineToolbarPx: (px) =>
    set((s) => (s.timelineToolbarPx === px ? s : { timelineToolbarPx: px })),
  datNeoZoomConTro: (neo) => set((s) => (s.neoZoomConTro === neo ? s : { neoZoomConTro: neo })),
}));
