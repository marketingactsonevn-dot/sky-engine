/**
 * GHÉP MỘT LỚP PHỦ CÓ CHẾ ĐỘ HOÀ TRỘN (HM-FC-11) — thay đúng MỘT mắt `overlay` của đường thường.
 *
 * Luật chế độ ở `core/hoaTron.ts`. File này chỉ dựng chuỗi lọc; `planAddIns` (`ghepAnh`/`ghepBroll`) gọi
 * nó ở đúng chỗ mắt `overlay` thường đứng, với CÙNG nhãn nền, CÙNG lớp đã chuẩn bị (cỡ · xoay · độ mờ ·
 * mặt nạ · LUT đã nằm trong `lop`), CÙNG biểu thức đặt chỗ `x`/`y` và CÙNG cửa `enable` — nên thứ tự
 * chồng, đường cong, cửa sổ thời gian đều không phải viết lần hai.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * VÌ SAO KHÔNG PHẢI `blend=all_mode=…` NGAY TRÊN HAI LUỒNG
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 *  1. `blend` trộn TỪNG MẶT PHẲNG như nhau: trên YUV nó «screen» cả Cb/Cr (quanh 128) — ra màu sai.
 *     Công thức tách kênh chỉ đúng trên RGB ⇒ hai luồng vào `lut2` đều là `gbrp`.
 *  2. `blend` không biết alpha của lớp. W3C: `αs·B(Cb, Cs) + (1 − αs)·Cb` — phần «nội suy theo αs»
 *     giao cho CHÍNH mắt `overlay` của đường thường (`alphamerge` gắn αs vào kết quả B), nên lớp 60 %
 *     trộn đúng như lớp Normal 60 % trộn, và CÔNG THỨC CŨ đi qua được khi B ≡ Cs.
 *  3. `softlight` của `vf_blend` không theo W3C ⇒ `lut2` với biểu thức của chính SKY (`bieuThucLut2`):
 *     bảng 256×256 dựng MỘT lần, mỗi pixel một phép tra — rẻ hơn `blend` expr/`geq` hàng trăm lần.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * CHUỖI — mười mắt, mỗi mắt một lý do đã đo (sidecar ffmpeg 8.1.2, 24/09)
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 *   [nền] split=2 → [a] đường chính (KHÔNG đổi định dạng) · [b] bản để trộn
 *   [b] scale=iw:ih, format=gbrp, split=2 → [nền RGB] · [c]
 *                                          `scale` TƯỜNG MINH, không để `format` tự đòi: `split` ép mọi nhánh ra
 *                                          CÙNG một định dạng, và khi nhánh này chỉ nhận gbrp thì bộ thương lượng
 *                                          của ffmpeg 8 đổi NGUYÊN nền sang gbrp ngay từ đầu vào rồi đổi ngược
 *                                          sang yuva420p cho nhánh chính — cả khung lệch ±5 (đo: 53,5 dB thay vì
 *                                          trùng từng byte). Có `scale` ⇒ nhánh chính giữ yuv420p gốc.
 *   [c] format=gbrap, lutrgb=a=0           TẤM TRONG SUỐT cùng khổ, cùng PTS với nền (không cần biết khổ
 *                                          lúc dựng argv; `color=` thì phải biết và lệch nhịp khi VFR)
 *   [tấm][lớp] overlay=x:y:format=gbrp     đặt lớp lên tấm bằng CHÍNH x/y/enable của đường thường ⇒
 *                                          (Cs thẳng, αs): nền alpha 0 ⇒ `UNPREMULTIPLY_ALPHA` = 255 ⇒
 *                                          màu lớp chép nguyên, alpha = αs
 *   split → alphaextract [αs]  (plus-lighter: mặt nạ PHỦ nhị phân αs > 0)
 *         → format=gbrp [Cs]    (plus-lighter: `premultiply=inplace=1` trước ⇒ Cs·αs, rồi
 *                                 `setparams=alpha_mode=straight`: ffmpeg 8 gắn nhãn «premultiplied» lên
 *                                 khung và TỰ chèn `premultiply_dynamic` (khử nhân) trước khi bỏ alpha — đo:
 *                                 lớp cộng nguyên Cs, 22–25 dB. Gắn lại nhãn ⇒ bỏ alpha giữ đúng Cs·αs)
 *   [nền RGB][Cs] lut2=…:enable, format=yuv420p     B(Cb, Cs); về yuv420p TRƯỚC alphamerge — `gbrap →
 *                                          yuva420p` của swscale không có đường tăng tốc (đo: +15 ms/khung 4K)
 *   alphamerge [αs] → [a][B+αs] overlay=0:0:enable   nội suy theo αs, ở YUV như mọi lớp phủ khác
 *
 * NGOÀI VÙNG LỚP (αs = 0) KHÔNG MỘT PIXEL NÀO ĐỔI — đo: khung ra trùng từng byte với khung không có lớp
 * (Multiply với lớp trong suốt hoàn toàn cũng vậy). Nền đi thẳng [a] → overlay, không qua RGB.
 *
 * CÁI GIÁ: mọi khung của clip mang lớp đi qua tấm RGB toàn khổ + hai phép đổi RGB. Đo 24/09 (argv production,
 * lớp ảnh phủ kín khung, trung vị lượt xen kẽ, máy đang tải 16–21 — số tuyệt đối phình, là số TẠM; tỉ lệ mới đáng tin):
 * chỉ filtergraph 4K 8,7 → 54,9 ms/khung, 1080p 2,9 → 21,4; argv trọn có libx264 4K 60,6 → 125,3, 1080p
 * 34,2 → 69,2 (≈ ×2 thời gian render CỦA CLIP ẤY). Tốn nhất là tấm trong suốt + `overlay` gbrp toàn khổ
 * (bàn tách mắt: ~45 ms/khung 4K), `lut2` ~11–15 ms. Chỉ clip CÓ lớp hoà trộn trả giá — clip thường không
 * một mắt nào thêm (argv trùng từng byte).
 */
import { bieuThucLut2, laCongSang, type HoaTron } from '../core/hoaTron';

export interface GhepHoaTron {
  cheDo: HoaTron;
  /** Nhãn hình nền đang đi (`videoLabel` của `planAddIns`). */
  nen: string;
  /** Nhãn lớp đã chuẩn bị xong (rgba — cỡ, xoay, độ mờ, mặt nạ, LUT đều đã áp). */
  lop: string;
  /** Nhãn ra. */
  ra: string;
  /** Biểu thức đặt chỗ — CHÍNH chuỗi `truc(...)` của mắt overlay thường. */
  x: string;
  y: string;
  /** `enable='between(t,a,b)'` — CHÍNH cửa sổ của mắt overlay thường. */
  enable: string;
  /** Tiền tố nhãn riêng của lớp này trong graph (vd `hti0`, `htb1`). */
  tien: string;
}

export function chuoiGhepHoaTron(g: GhepHoaTron): string[] {
  const t = g.tien;
  const bt = bieuThucLut2(g.cheDo);
  const cong = laCongSang(g.cheDo);
  return [
    `[${g.nen}]split=2[${t}_a][${t}_b]`,
    `[${t}_b]scale=iw:ih,format=gbrp,split=2[${t}_nen][${t}_c]`,
    `[${t}_c]format=gbrap,lutrgb=a=0[${t}_k]`,
    `[${t}_k][${g.lop}]overlay=x=${g.x}:y=${g.y}:format=gbrp:${g.enable}[${t}_l]`,
    `[${t}_l]split=2[${t}_l1][${t}_l2]`,
    `[${t}_l2]alphaextract${cong ? `,lut=c0='255*gt(val,0)'` : ''}[${t}_m]`,
    `[${t}_l1]${cong ? 'premultiply=inplace=1,setparams=alpha_mode=straight,' : ''}format=gbrp[${t}_s]`,
    `[${t}_nen][${t}_s]lut2=c0='${bt}':c1='${bt}':c2='${bt}':${g.enable},format=yuv420p[${t}_t]`,
    `[${t}_t][${t}_m]alphamerge[${t}_u]`,
    `[${t}_a][${t}_u]overlay=x=0:y=0:${g.enable}[${g.ra}]`,
  ];
}
