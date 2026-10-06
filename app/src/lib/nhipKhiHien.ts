/**
 * ════════════════════════════════════════════════════════════════════════════════════════════════
 * NHỊP THEO CỬA SỔ — một tay cầm cho bất biến §A-13 «cửa sổ bị che ⇒ 0 nhịp» (12/09)
 * ════════════════════════════════════════════════════════════════════════════════════════════════
 *
 * VÌ SAO FILE NÀY TỒN TẠI, VÀ VÌ SAO NÓ KHÔNG PHẢI MỘT BẢN VÁ Ở MƯỜI BỐN CHỖ.
 *
 * §A-13 được ghi ngày 30/08 sau mũi PIN, và nó đã được thi hành ĐÚNG một chỗ: vòng hỏi `/health`
 * trong `useStore.ts` (`healthBiChe()` + tỉnh dậy hỏi ngay + sàn chống dội 2 s). Đếm ngày 12/09,
 * sau khi bóc chú thích: `app/src` có **14** chỗ `setInterval` ở **13** file, và không một chỗ
 * nào trong 14 hỏi `document` xem có ai đang nhìn không. Tức có 14 vật cùng mang sự thật «lúc
 * này có nên tiêu nhịp không», và 13 trong số đó trả lời sai — đúng khuôn «lỗi tái phát = lỗi
 * kiến trúc». Vá 13 chỗ là đẻ ra chỗ thứ 15 vào tuần sau; nên chỉ có MỘT vật ở đây, và
 * `check:pin` PIN-07 kiểm kê để không ai lặng lẽ dựng vật thứ hai.
 *
 * SỐ ĐO TRƯỚC KHI SỬA (12/09, `check:pin` PIN-06 — đối chứng đỏ chạy thật): dựng một
 * `<ProgressAsymptote>` rồi che cửa sổ ⇒ **40 nhịp / 4 giây**, đúng 10 Hz, y như lúc cửa sổ
 * hiện. Che cửa sổ không tiết kiệm được gì — cùng một bảng đo với dòng «retouch · ENGINE CHẾT +
 * CỬA SỔ BỊ CHE  →  2 nhịp/4s» của mũi PIN 30/08.
 *
 * WKWebView trên macOS KHÔNG dừng `setInterval` khi cửa sổ bị che (nó chỉ ghìm nhịp ở vài ca),
 * nên chuyện này phải do app tự lo — xem chú thích dài ở `healthBiChe()` trong `useStore.ts`.
 *
 * ────────────────────────────────────────────────────────────────────────────────────────────────
 * HAI HẠNG NHỊP, VÀ VÌ SAO PHÂN LOẠI SAI NGUY HIỂM HƠN CÁI NÓ CHỮA
 * ────────────────────────────────────────────────────────────────────────────────────────────────
 *   · `msChe: null` — NGỦ HẲN. Dành cho nhịp chỉ để VẼ: đồng hồ giây, dải tiến độ, bộ lấy mẫu
 *     chẩn đoán. Không một điểm ảnh nào của chúng được nhìn khi cửa sổ bị che, nên nhịp của
 *     chúng là điện đổ xuống cống.
 *   · `msChe: <số>` — GIÃN. Dành cho VAI CANH CHỪNG của một việc nền đang chạy thật (vòng poll
 *     một lô xuất đang nghiến engine). Những vòng này KHÔNG được ngủ hẳn: đóng băng chúng là
 *     đóng băng một việc nền đang chạy đúng — nguy hiểm hơn hẳn cái nó chữa, vì lô vẫn ghi file
 *     mà app mất luôn đường biết lô đã xong hay đã hỏng.
 *
 * ────────────────────────────────────────────────────────────────────────────────────────────────
 * VÀ NÓ KHÔNG ĐƯỢC LÀM UX TỆ ĐI
 * ────────────────────────────────────────────────────────────────────────────────────────────────
 * Vừa hiện lại là chạy `fn` NGAY (không đợi hết nhịp), có SÀN CHỐNG DỘI cho ai gạt cửa sổ qua
 * lại — cùng hợp đồng với `HEALTH_SAN_MS` của vòng /health. Người dùng quay về app luôn thấy một
 * con số TƯƠI hơn bản cũ, chứ không cũ hơn: dải tiến độ nhảy đúng số giây thật trong một nhịp,
 * vòng poll hỏi engine ngay giây đầu tiên.
 */

/** Cửa sổ có đang bị che không. Bản SSR/không-DOM coi như đang hiện (không có gì để tiết kiệm). */
export function biChe(): boolean {
  return typeof document !== 'undefined' && document.visibilityState === 'hidden';
}

export interface TuyChonNhip {
  /** Nhịp lúc cửa sổ HIỆN, mili giây. */
  msHien: number;
  /**
   * Nhịp lúc cửa sổ BỊ CHE. `null` (mặc định) = NGỦ HẲN — dùng cho mọi nhịp chỉ-để-VẼ.
   * Một con số = GIÃN ra nhịp ấy — chỉ dùng cho vai canh chừng của một việc nền đang chạy.
   */
  msChe?: number | null;
  /**
   * Chạy `fn` ngay lúc cửa sổ hiện lại (mặc định BẬT). Tắt nó chỉ khi `fn` có tác dụng phụ mà
   * một lượt thừa là sai — ở kho này chưa có ca nào.
   */
  chayKhiHienLai?: boolean;
  /** Sàn chống dội cho cú «vừa hiện lại»: gạt cửa sổ qua lại không được thành một tràng. */
  sanMs?: number;
  /** Chạy `fn` một lượt NGAY lúc mở nhịp (nếu cửa sổ đang hiện). Mặc định TẮT. */
  chayNgay?: boolean;
}

const SAN_MAC_DINH_MS = 2_000;

/**
 * Mở một nhịp theo cửa sổ. Trả về hàm ĐÓNG — gọi nó là dọn sạch cả đồng hồ lẫn tay nghe
 * `visibilitychange` (không có đường nào rò: một tay nghe sống sót là một lá rác vĩnh viễn ở
 * cấp `document`).
 */
export function moNhip(fn: () => void, tuyChon: TuyChonNhip): () => void {
  const { msHien, msChe = null, chayKhiHienLai = true, sanMs = SAN_MAC_DINH_MS, chayNgay = false } = tuyChon;

  let id: ReturnType<typeof setInterval> | null = null;
  /** Nhịp mà cái đồng hồ ĐANG chạy được đặt theo — `null` = không có đồng hồ nào. */
  let nhipDangDung: number | null = null;
  let lanCuoi = 0;
  let dong = false;

  const chay = (): void => {
    lanCuoi = Date.now();
    fn();
  };

  const tat = (): void => {
    if (id !== null) clearInterval(id);
    id = null;
    nhipDangDung = null;
  };

  /** Nhịp ĐÚNG cho trạng thái cửa sổ hiện tại; `null` = không được chạy gì cả. */
  const nhipCanDung = (): number | null => (biChe() ? msChe : msHien);

  const chinhLai = (): void => {
    if (dong) return;
    const can = nhipCanDung();
    /* Đồng hồ đã đúng nhịp thì ĐỪNG đặt lại: `clearInterval`+`setInterval` mỗi lượt
       `visibilitychange` dội (macOS bắn sự kiện này cả khi chỉ đổi Space) là một vòng poll bị
       đẩy lùi vô hạn — nó không bao giờ đủ thời gian bắn một lần. */
    if (can === nhipDangDung) return;
    tat();
    if (can !== null) {
      nhipDangDung = can;
      id = setInterval(chay, can);
    }
  };

  const doiHien = (): void => {
    if (dong) return;
    const dangChe = biChe();
    chinhLai();
    /* Chạy NGAY lúc HIỆN LẠI, sau khi đồng hồ đã về nhịp nhanh: người dùng quay về phải thấy số
       tươi trong một nhịp, không phải đợi hết chu kỳ. Sàn chống dội giữ cho cú gạt qua gạt lại
       không thành một tràng request. */
    if (!dangChe && chayKhiHienLai && Date.now() - lanCuoi >= sanMs) chay();
  };

  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', doiHien);
  chinhLai();
  if (chayNgay && !biChe()) chay();

  return () => {
    dong = true;
    tat();
    if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', doiHien);
  };
}
