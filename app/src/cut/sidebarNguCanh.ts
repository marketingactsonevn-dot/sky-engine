/**
 * NGỮ CẢNH CỦA SIDEBAR PHẢI — ai được chiếm cột bên phải, và khi nào cột ấy tự bung.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * VÌ SAO CÓ FILE NÀY (Đại ca, bản cài 3.5 THẬT, 29/08 — phản hồi 2)
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * «bên side bar đâu cần phải lúc nào cũng hiện ra mất cái này, tôi cần xem làm gì, tôi có thể
 * trực tiếp chọn hay edit trên timeline đc mà, nên bên side bar có thể add thêm các bảng điều
 * chỉnh của watermark hay highlight build khi đc chọn sẽ hợp lý hơn».
 *
 * Trước hôm nay cột phải là một CỘT TRẠNG THÁI THƯỜNG TRỰC: «Chưa ghi gì» + «Chi tiết dự án» +
 * «SOURCES (6)» + «Đoạn đang dùng (GIỮ) 6/6» trải suốt màn, mở app là có, không mở gì cũng có.
 * Ba trong bốn khối ấy nói lại đúng thứ timeline đã nói (danh sách nguồn, danh sách clip GIỮ),
 * nên chúng ăn 380 px bề ngang của khung xem trước để in lại một thứ đã có chỗ tốt hơn.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * VÌ SAO LÀ MỘT HÀM THUẦN, KHÔNG PHẢI VÀI DÒNG `if` TRONG JSX
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * §I-bis mục 16: jsdom KHÔNG chạy layout, nên gate không thể hỏi DOM «cột có bung không». Nhưng
 * «ngữ cảnh nào thắng» là một câu hỏi SỐ HỌC thuần — nó trả lời được, và trả lời được thì phải
 * có chỗ ĐỎ ĐƯỢC. Viết thẳng bốn dấu `?:` vào JSX là viết một luật không có chỗ nào hỏi tới:
 * đó đúng là cách «gập/mở» của bản trước lọt qua 81 gate mà vẫn không nhớ được trạng thái.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * THỨ TỰ ƯU TIÊN — NẶNG NHẤT TRƯỚC, VÀ VÌ SAO ĐÚNG THỨ TỰ NÀY
 * ══════════════════════════════════════════════════════════════════════════════════════════
 *   1. `watermark` — chế độ xoá watermark CHIẾM khung xem trước (`WatermarkStage`). Người dựng
 *      đang đứng trong một chế độ toàn màn; mọi lựa chọn cũ (clip nào, overlay nào) là chuyện
 *      của lúc trước.
 *   2. `highlight` — hộp thoại dựng highlight. Cùng hạng với trên: một việc đang mở.
 *   3. `overlay`  — overlay đang chọn. Hẹp hơn clip: chọn một overlay bao giờ cũng xảy ra TRÊN
 *      một clip, nên nếu clip thắng thì panel overlay không bao giờ tới lượt.
 *   4. `clip`     — clip đang chọn.
 *   5. `tomTat`   — không có gì đang làm ⇒ bản tóm tắt dự án GỌN.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * HAI TRẠNG THÁI, KHÔNG PHẢI MỘT — ĐÂY LÀ CHỖ DỄ LÀM SAI NHẤT
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * «Mặc định gập» và «có ngữ cảnh thì tự bung» là hai luật CÃI NHAU nếu chỉ có một cờ. Nếu ngữ
 * cảnh ghi thẳng vào cờ gập thì: mở watermark → bung → Đại ca bấm gập lại → đóng watermark →
 * cột nhớ «đang mở» và bung lại lần nữa. Nên có hai:
 *
 *   · `gapNhoDuoc`   — Ý MUỐN của người dùng, nhớ qua `localStorage`. Chỉ nút gập/bung, phím
 *                      mũi tên và cú kéo tay được ghi vào đây.
 *   · `moTheoNguCanh`— chỉ sống trong phiên, bật khi ngữ cảnh khác `tomTat`. KHÔNG ghi đĩa.
 *
 * Hiệu lực = `gapNhoDuoc && !moTheoNguCanh` (xem `gapHieuLuc`). Hết ngữ cảnh thì cột trả về
 * ĐÚNG trạng thái đã nhớ — đó là nghiệm thu Đại ca đặt ra.
 */

/** Sáu ngữ cảnh, không hơn. Thêm cái thứ bảy là thêm một nhánh ở `KHE` trong CutWorkspace.
 *  `nhac` (04/09 chiều): dải nhạc / tiếng tách ra đang chọn trên lane Audio — tắt tiếng, âm lượng,
 *  fade, cửa sổ nguồn, thay/xoá file đều dọn từ dải nhạc lên cột phải (`BangNhac.tsx`). */
export type NguCanhSidebar = 'watermark' | 'highlight' | 'overlay' | 'nhac' | 'clip' | 'tomTat';

/** Đúng năm dấu hiệu quyết định ngữ cảnh, tất cả đều nguyên thuỷ (§I-bis-3). */
export interface DauHieuNguCanh {
  /** `useCongCu.watermarkMo` — chế độ xoá watermark đang chiếm khung xem trước. */
  watermarkMo: boolean;
  /** `useCongCu.highlightMo` — hộp thoại dựng highlight đang mở. */
  highlightMo: boolean;
  /** `useStore.selectedOverlayId`. */
  overlayId: string | null;
  /** `useStore.selectedMusicTrackId` — dải trên lane Audio đang chọn. */
  nhacId: string | null;
  /** `useStore.selectedSegmentId`. */
  clipId: string | null;
}

/** Ngữ cảnh nào đang thắng. Thứ tự ưu tiên ở đầu file — đừng đổi mà không sửa gate. */
export function nguCanhSidebar(d: DauHieuNguCanh): NguCanhSidebar {
  if (d.watermarkMo) return 'watermark';
  if (d.highlightMo) return 'highlight';
  if (d.overlayId) return 'overlay';
  /* Ba lựa chọn overlay · nhạc · clip LOẠI TRỪ NHAU trong store (mỗi setter xoá hai cái kia), nên
     thứ tự ở đây chỉ là phòng thủ: nhạc trên clip vì dải nhạc bao giờ cũng nằm DƯỚI một clip. */
  if (d.nhacId) return 'nhac';
  if (d.clipId) return 'clip';
  return 'tomTat';
}

/**
 * Ngữ cảnh này có đáng để TỰ BUNG cột không.
 *
 * Chỉ `tomTat` là không: bản tóm tắt dự án không phải một việc đang làm, nó là thứ để liếc khi
 * rảnh tay — đúng cái Đại ca nói «đâu cần lúc nào cũng hiện ra».
 */
export function sidebarPhaiBung(nc: NguCanhSidebar): boolean {
  return nc !== 'tomTat';
}

/** Cột có đang GẬP hay không, từ hai trạng thái ở đầu file. Một dòng, nhưng là dòng hỏi được. */
export function gapHieuLuc(gapNhoDuoc: boolean, moTheoNguCanh: boolean): boolean {
  return gapNhoDuoc && !moTheoNguCanh;
}

/* ════════════════════════════════════════════════════════════════════════════════════════════
   NHỚ QUA `localStorage` — cùng lệ phòng thủ với `skyengine.uiScale.v1` trong `lib/uiScale.ts`:
   đọc/ghi đều bọc try/catch vì `localStorage` NÉM (không phải trả null) trong cửa sổ ẩn danh và
   trong webview bị chặn site data. Mất cái nhớ không được phép làm sập app.
   ════════════════════════════════════════════════════════════════════════════════════════════ */

/** `.v1` vì hình dạng còn có thể mọc (nhớ cả bề ngang chẳng hạn); đổi hình dạng thì tăng số. */
const KHOA_GAP = 'fastcut.sidebarGap.v1';

/**
 * MẶC ĐỊNH LÀ GẬP, và đây là một quyết định chứ không phải giá trị khởi tạo tiện tay.
 *
 * Đại ca: cột ấy «mất chỗ» khi không cần. Phiên đầu tiên của một người dùng mới vì thế mở ra với
 * khung xem trước + timeline rộng hết cỡ; cột chỉ xuất hiện khi họ BẮT ĐẦU LÀM một việc cần nó
 * (chọn clip, mở watermark…), tức đúng lúc nó có ích. Ai muốn nó thường trực thì bấm bung một
 * lần và cái nhớ giữ ý ấy mãi.
 */
const GAP_MAC_DINH = true;

export function docSidebarGap(): boolean {
  try {
    const raw = typeof window === 'undefined' ? null : window.localStorage.getItem(KHOA_GAP);
    /* Chỉ nhận đúng hai chuỗi. Blob rác / bản cũ / tay sửa đều rơi về mặc định — không đoán, vì
       một cột bung ngoài ý muốn còn khó hiểu hơn một cột gập. */
    if (raw === '1') return true;
    if (raw === '0') return false;
    return GAP_MAC_DINH;
  } catch {
    return GAP_MAC_DINH;
  }
}

/** Ghi ý muốn. Trình duyệt từ chối lưu thì phiên này vẫn chạy đúng, chỉ mất cái nhớ. */
export function ghiSidebarGap(gap: boolean): void {
  try {
    window.localStorage.setItem(KHOA_GAP, gap ? '1' : '0');
  } catch {
    /* Kho bị chặn hoặc đầy. Không có gì để làm và không có gì đáng phải sập vì nó. */
  }
}
