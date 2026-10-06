/**
 * ═════════════════════════════════════════════════════════════════════════════════════════════
 * SỔ TRẠNG THÁI THẬT CỦA TỪNG THẺ `<audio>` — mở cho giao diện đọc (09/09/2026)
 * ═════════════════════════════════════════════════════════════════════════════════════════════
 *
 * VÌ SAO CÓ FILE NÀY. Boss báo «tách tiếng xong không nghe gì», ba lượt tôi đoán đều trượt, và
 * lý do trượt luôn giống nhau: mọi thứ đo được đều nói dải VẪN ỔN.
 *   · `track.isMuted` false, `volume` 1, có sóng vẽ ra ⇒ dữ liệu ổn.
 *   · biểu thức `audible` trong vòng rAF trả `true` ⇒ nhưng đó là một PHÉP TÍNH, không phải một
 *     quan sát về thẻ media.
 *   · `play()` không ném, `onError` không bắn ⇒ không có lỗi nào để đọc.
 * Cả ba đều đúng, và cả ba đều không trả lời được câu duy nhất cần trả lời: **thẻ `<audio>` ấy
 * đang thật sự làm gì?** `paused`, `readyState`, `volume`, `currentTime`, `error` là năm con số
 * chỉ có bản thân thẻ biết, và tới hôm nay không có đường nào cho chúng ra khỏi vòng rAF.
 *
 * ═══ VÌ SAO MỘT `Map` TRẦN, KHÔNG PHẢI MỘT STORE ═════════════════════════════════════════════
 * Vòng rAF ghi vào đây 60 lần/giây cho MỖI dải. Một `set()` của zustand ở nhịp ấy kéo cả cây
 * React vẽ lại 60 lần/giây — đúng loại chi phí mà `AudioBed` được tách ra thành component riêng
 * và bọc `memo` để tránh. Người đọc (bảng Nhạc) tự lấy mẫu theo nhịp của mắt người, không theo
 * nhịp của máy: xem `NHIP_DOC_MS`.
 *
 * ═══ VÌ SAO NÓ Ở LẠI, KHÔNG PHẢI MÃ GỠ LỖI TẠM ═══════════════════════════════════════════════
 * Một dải không phát được là chuyện người dựng PHẢI biết ngay, chứ không phải phát hiện lúc mở
 * file đã render. Cùng lẽ với cửa `MauDoBed` của `check:cut:bed:app` (xem `VideoPlayer.tsx`):
 * chỗ nào từng làm mất một lượt sửa vì không nhìn được vào trong thì chỗ ấy phải có cửa sổ.
 */

export interface MauBed {
  /** Thẻ có tồn tại trong DOM không. `false` = `AudioBed` chưa dựng thẻ cho dải này. */
  co: boolean;
  paused: boolean;
  /** 0 HAVE_NOTHING · 1 METADATA · 2 CURRENT · 3 FUTURE · 4 ENOUGH. Dưới 2 là chưa có mẫu nào. */
  readyState: number;
  /** Âm lượng THẬT trên thẻ — đã nhân fade × âm lượng dải × fader preview. 0 = im dù đang chạy. */
  volume: number;
  muted: boolean;
  currentTime: number;
  /** `MediaError.code`, hoặc null. */
  loi: number | null;
  /** `networkState`: 3 = NO_SOURCE, tức src không nạp được. */
  mang: number;
  /** Vòng rAF có coi dải này là «đang nghe được» tại giây hiện tại không. */
  nghe: boolean | null;
  /** Giây mà dải PHẢI đang đọc trong file. Lệch nhiều so với `currentTime` là bed trôi. */
  mong: number | null;
}

/** Nhịp bảng Nhạc lấy mẫu. 250 ms: mắt đọc kịp, và không kéo React chạy theo nhịp rAF. */
export const NHIP_DOC_MS = 250;

/** Khoá là `MusicTrack.id`. Ghi bởi `AudioBed`, đọc bởi bảng Nhạc. */
export const SO_BED = new Map<string, MauBed>();

/**
 * Một câu tiếng người cho trạng thái hiện tại — dùng chung cho bảng Nhạc và cho gate.
 *
 * ═══ `dangPhat` KHÔNG PHẢI MỘT THAM SỐ TIỆN TAY — NÓ CHIA ĐÔI DANH SÁCH LÝ DO ═══════════════
 * Boss báo 09/09, ngay sau khi bệnh câm được chữa: bấm PAUSE thì bảng hiện «không ra tiếng — thẻ
 * đang dừng». Đúng về mặt sự kiện và SAI về mặt ý nghĩa — transport đang dừng thì thẻ dừng là
 * hành vi đúng, không phải sự cố. Một cảnh báo kêu lúc mọi thứ bình thường là cách nhanh nhất
 * dạy người dùng bỏ qua nó, và lúc ấy nó hết tác dụng đúng vào ngày cần tới.
 *
 * Nên lý do được chia hai nhóm:
 *   · HỎNG THẬT — lỗi giải mã, không nạp được nguồn, thẻ bị muted, âm lượng 0. Bốn thứ này sai ở
 *     MỌI lúc, dừng hay chạy, nên chúng luôn được nói ra.
 *   · CHỜ ĐÚNG LÚC — thẻ đang dừng, chưa có dữ liệu (`preload="metadata"` thì `readyState` 1 lúc
 *     nghỉ là bình thường), playhead ngoài khối. Ba thứ này chỉ đáng nói KHI ĐANG PHÁT, vì lúc ấy
 *     chúng mới là câu trả lời cho «tôi bấm play mà sao không nghe gì».
 */
export function docMauBed(
  m: MauBed | undefined,
  dangPhat: boolean,
): { on: boolean; cau: string } {
  if (!m || !m.co) {
    return dangPhat
      ? { on: false, cau: 'chưa có thẻ audio nào được dựng cho dải này' }
      : { on: true, cau: 'đang nghỉ' };
  }
  if (m.loi !== null) {
    const vi = m.loi === 1 ? 'huỷ giữa chừng'
      : m.loi === 2 ? 'lỗi đọc file'
      : m.loi === 3 ? 'không giải mã được'
      : m.loi === 4 ? 'định dạng không phát được' : 'không rõ';
    return { on: false, cau: `thẻ báo lỗi: ${vi} (code ${m.loi})` };
  }
  if (m.mang === 3) return { on: false, cau: 'không nạp được nguồn (networkState = NO_SOURCE)' };
  if (m.muted) return { on: false, cau: 'thẻ đang bị đặt muted' };
  if (m.volume === 0) return { on: false, cau: 'âm lượng trên thẻ đang là 0' };
  // Từ đây trở xuống là nhóm CHỜ ĐÚNG LÚC — im khi transport đang nghỉ.
  if (!dangPhat) return { on: true, cau: 'đang nghỉ' };
  if (m.readyState < 2) return { on: false, cau: `chưa có dữ liệu để phát (readyState ${m.readyState})` };
  if (m.nghe === false) return { on: false, cau: 'playhead đang NGOÀI khối audio này' };
  if (m.paused) return { on: false, cau: 'thẻ đang dừng (chưa nhận được lệnh phát)' };
  return { on: true, cau: 'đang phát' };
}
