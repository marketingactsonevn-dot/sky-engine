/**
 * LOGO MINIMAX — dấu nhận diện của workspace MINIMAX::ENGINE, vẽ bằng VECTOR.
 *
 * Bản gốc Đại ca gửi 28/08/2026: `../assets/minimax-logo-goc.png` (640×640, nét TRẮNG trên nền
 * trong suốt) — xem `../assets/NGUON.md`. File này KHÔNG import tấm PNG ấy; nó vẽ lại đúng hình
 * đó bằng một `<path>` có nét, vì ba lý do không đánh đổi được bằng một `<img>`:
 *
 *   1. **`currentColor`.** Logo gốc là nét TRẮNG. Dán thẳng vào app thì ở **theme sáng** (nền
 *      trắng) nó BIẾN MẤT — trắng trên trắng. Nét vector nhận màu chữ đang chạy nên nó theo
 *      sáng/tối như mọi icon lucide khác trong thanh, không phải một ngoại lệ phải nhớ.
 *   2. **14 px.** Chỗ dùng chính là icon segment trong bộ chuyển workspace (`size-3.5`). Một PNG
 *      640 px co xuống 14 px là bùn; nét vector còn sắc ở mọi cỡ, không cần @2x/@3x.
 *   3. Không một request nào trong vỏ desktop, và không một byte asset nào phải đi qua bundler.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * HÌNH ĐƯỢC **ĐO**, KHÔNG PHẢI VẼ LẠI BẰNG MẮT
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Máy không có potrace/ImageMagick/PIL, nên alpha của PNG được đọc bằng một bộ giải PNG thuần
 * stdlib rồi ĐO. Cái đo ra được là một mô hình rất gọn, và chính nó mới là thứ đáng chép:
 *
 *   • nét **dày đều 34.78 px** (đo bằng tổng alpha, 7 thanh trong — hai thanh mép bị ảnh cắt sát);
 *   • **chín thanh dọc**, tâm ở 17.40 · 93.05 · 168.68 · 244.34 · 321.20 · 395.66 · 472.50 ·
 *     546.95 · 622.60 (bước ~75.7 px, KHÔNG đều tuyệt đối — bốn bước giữa lệch ±1.2 px và đó là
 *     hình thật, không phải nhiễu đo: chép y nguyên);
 *   • hai thanh liền nhau nối bằng **NỬA ĐƯỜNG TRÒN bán kính = nửa khoảng cách hai tâm** — tức
 *     vòm chạm đúng tiếp tuyến thẳng đứng ở hai đầu, không có đoạn ngang nào ở đỉnh vòm;
 *   • ba đầu tự do là **mũ tròn** (round cap).
 *
 * Kiểm mô hình bằng cách dựng lại mặt nạ từ chính nó rồi so với alpha gốc: **IoU 0.9976**, lệch
 * 272 px trên 112 750 px mực — và **271/272 pixel lệch nằm trên viền khử răng cưa** của ảnh gốc.
 * Tức mô hình trùng ảnh gốc trong phạm vi MỘT pixel viền, ở mọi chỗ.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * CHỖ DỄ «SỬA» NHẤT, VÀ VÌ SAO ĐỪNG: THANH GIỮA BỊ ĐỨT LÀ CỐ Ý
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * `d` có HAI subpath (hai chữ `M`), không phải một. Thanh thứ năm (tâm x=321) trong ảnh gốc **đứt
 * quãng**: mảnh trên hết ở y=433, mảnh dưới bắt đầu ở y=463.8 — khe hở ~31 px, hai đầu đều bo
 * tròn. Đo đi đo lại: đó là khe THẬT trong artwork, không phải lỗ do ngưỡng alpha. Nối liền hai
 * mảnh «cho gọn» là đổi hình logo của người khác.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * HỆ TOẠ ĐỘ: 24×24, CÙNG KHUÔN LUCIDE — ĐỂ NÓ THAY ĐƯỢC ICON CŨ MÀ KHÔNG ĐỘNG VÀO HỘP
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * `viewBox="0 0 24 24"` VUÔNG, đúng khuôn mọi icon lucide đang dùng trong Header, nên các lớp
 * `size-*` của Tailwind áp lên nó cho ra **đúng cùng một ô icon** như `Sparkles` mà nó thay —
 * chiều cao thanh không có đường nào nhúc nhích (gate `check:minimax:ui-shell` nhóm 9 canh).
 *
 * Nội dung được **cắt SÁT** rồi mới chừa lề, không mang khoảng trắng thừa của ảnh gốc: hộp nội
 * dung thật (kể cả bề dày nét) là x∈[0.009, 639.99] · y∈[53, 587] của ảnh 640×640 — tức ảnh gốc
 * đã có sẵn 53 px trời và 53 px đất chết. Sau khi cắt: rộng 639.98, cao 534. Đặt vào hộp 24:
 *
 *      scale = 22 / 639.98 = 0.034376      (nội dung rộng 22 đơn vị)
 *      lề trái = lề phải = 1.0             lề trên = lề dưới = 2.822
 *
 * Lề CÂN ĐỐI theo nghĩa đối xứng (trái=phải, trên=dưới) — không thể bằng nhau cả bốn phía vì
 * hình vốn 1.2:1 chứ không vuông; ép cho bằng là phải bóp méo logo hoặc bỏ phí bề ngang.
 *
 * **`stroke-width` 1.1957 MỎNG hơn 2 của lucide, và đó là số ĐÚNG, đừng làm dày lên.** Tỉ lệ
 * nét/bề ngang của logo là 34.78/639.98 = 5.43% — nó là một phần nhận dạng của cái logo, không
 * phải một tuỳ chọn thị giác. Đẩy lên 2 là vẽ một logo khác. (Cái giá phải biết: cạnh một icon
 * lucide 2 px cùng cỡ, dấu này đọc NHẸ hơn. Đã soi ở 14/16/20/28/64 px trên cả nền sáng và tối.)
 *
 * ĐÃ RENDER THẬT MỚI TIN — `docs/BAY-FAST-CUT.md` §I-bis mục 16, jsdom không raster được nên
 * mọi lời về hình dạng phải đo ở trình duyệt thật: SVG dưới đây được vẽ trong trình duyệt
 * thật vào canvas 640 px rồi so từng pixel với PNG gốc —
 *
 *      IoU 0.99264 · IoU mềm (trên alpha, không cắt ngưỡng) 0.99394
 *      tâm 7 thanh lệch tối đa 0.075 px · bề rộng nét lệch tối đa 0.06 px
 *      đỉnh vòm cao / đáy vòm thấp / mũ trái: TRÙNG TUYỆT ĐỐI (53.000 · 587.000 · 290.000)
 *
 * The hard IoU falls short of the model's 0.9976 because TWO different anti-aliasers flip a ring
 * of pixels around the 128 threshold, not because the shape differs — the sub-pixel edge figures
 * just above show that.
 *
 * ACCESSIBILITY: mặc định TRANG TRÍ (`aria-hidden`) — trong switcher, chữ «MiniMax» ngay cạnh đã
 * là tên rồi, đọc thêm một lần nữa là ồn. Ai dùng nó ĐỨNG MỘT MÌNH thì truyền `title`, lúc đó nó
 * thành ảnh có nhãn. Cùng lệ với `components/Logo.tsx`.
 */
import React from 'react';

/*
 * Đường tâm của nét, đã quy về hộp 24×24 (phép biến đổi ghi ở đầu file). Hai subpath vì thanh
 * giữa đứt — xem khối «THANH GIỮA BỊ ĐỨT LÀ CỐ Ý».
 *
 * Mỗi vòm là `A r r 0 0 <sweep>` với r = ĐÚNG nửa khoảng cách hai tâm thanh, nên hai đầu cung
 * cách nhau đúng một đường kính: trình duyệt không phải nong bán kính, và cung là nửa đường tròn
 * chính xác. `sweep=1` = vòm NGỬA LÊN, `sweep=0` = vòm ÚP XUỐNG (trục y hướng xuống).
 */
const D =
  'M1.598 11.567V12.818A1.3 1.3 0 0 0 4.198 12.818V9.36A1.3 1.3 0 0 1 6.798 9.36' +
  'V17.561A1.3 1.3 0 0 0 9.399 17.561V4.741A1.321 1.321 0 0 1 12.041 4.741V15.287' +
  'M12.041 17.542V19.301A1.28 1.28 0 0 0 14.601 19.301V4.74A1.321 1.321 0 0 1 17.242 4.74' +
  'V16.173A1.28 1.28 0 0 0 19.802 16.173V9.36A1.3 1.3 0 0 1 22.402 9.36V15.355';

/** Bề dày nét trong hệ 24 đơn vị = 34.78 px của ảnh gốc × 0.034376. Đừng làm tròn lên 1.2. */
const NET = 1.1957;

export interface MiniMaxMarkProps extends React.SVGProps<SVGSVGElement> {
  /** Chỉ truyền khi dấu này ĐỨNG MỘT MÌNH và phải tự xưng tên; bỏ trống ⇒ trang trí. */
  title?: string;
}

export function MiniMaxMark({ title, ...rest }: MiniMaxMarkProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      /* KHÔNG hardcode #fff. Logo gốc màu trắng, nhưng trắng trên theme sáng là vô hình —
         xem lý do 1 ở đầu file. */
      stroke="currentColor"
      strokeWidth={NET}
      strokeLinecap="round"
      role={title ? 'img' : undefined}
      aria-hidden={title ? undefined : true}
      {...rest}
    >
      {title ? <title>{title}</title> : null}
      <path d={D} />
    </svg>
  );
}
