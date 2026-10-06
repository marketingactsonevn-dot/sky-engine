/**
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * CỠ CHỮ ĐỘNG — kênh `co` của lớp CHỮ (HM-FC-33)
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * Ảnh và B-roll có kênh cỡ từ 11/09 tối (`heightPercent`, % khung). Chữ thì chưa: cỡ của nó là
 * `fontSize` (px trên khung chuẩn 720 dòng), và caption đi file ra dưới dạng một tấm PNG app tự vẽ
 * — không có `fontSize` nào trong argv để đổi theo giờ. Mở kênh này là tiền đề cho mọi kiểu «nảy»,
 * «phóng vào», «thở», «nhịp tim» của tên dâu rể và ngày cưới (HM-FC-10).
 *
 * ĐƠN VỊ CỦA KÊNH = ĐƠN VỊ CỦA NÚM: px@720, đúng con số ô «Cỡ chữ» vẫn ghi. Cùng luật «một núm hai
 * chế độ» của mọi kênh khác (`ghiKenh` trong OverlayInspector): kênh chưa có mốc thì núm ghi
 * `fontSize`; có mốc thì núm ghi mốc dưới đầu phát. Preset sau này nhân CỠ TĨNH (×1,15 rồi về ×1)
 * y như nhân `heightPercent` của ảnh — một công thức cho cả hai họ.
 *
 * MỘT CÁCH VẼ CHO CẢ HAI ĐẦU — «vẽ ở ĐỈNH, thu theo HỆ SỐ»:
 *   · file ra: rasteriser vẽ tấm PNG ĐÚNG MỘT LẦN ở cỡ ĐỈNH của cả đường cong (`coChuDinh`), rồi
 *     ffmpeg thu nhỏ nó theo `co(t) / đỉnh` bằng `scale eval=frame` + `pad` về hộp cố định (khuôn
 *     `chuoiCoDong` của ảnh — `overlay` đóng băng w/h ở khung đầu, xem WS-FAST-CUT-TIMELINE §7.4);
 *   · khung xem: vẽ chữ ở cỡ ĐỈNH rồi `ctx.scale(hệ số)` quanh tâm (`heSoCoChu`).
 * Vì sao không vẽ thẳng ở cỡ co(t): VIỀN chữ khai theo px@720 và KHÔNG tỉ lệ với cỡ chữ. Tấm PNG
 * thu nhỏ thì viền mảnh đi cùng hệ số; khung xem vẽ lại ở cỡ nhỏ thì viền giữ nguyên bề dày — màn
 * một đằng, file một nẻo, đúng ở những lớp chữ có viền (tên dâu rể thường có). Vẽ ở đỉnh rồi thu là
 * cách DUY NHẤT để hai đầu cùng một hình; pill, bóng, đệm, góc bo theo nhau vì chúng tỉ lệ sẵn.
 *
 * ĐỈNH LÀ CỦA CẢ ĐƯỜNG CONG, KHÔNG CỦA LÁT TRONG TỪNG CLIP. Lớp chữ trải ba clip mà mỗi clip vẽ PNG
 * ở đỉnh của lát riêng thì viền (không tỉ lệ) dày mỏng khác nhau ở hai bên mối nối — chữ «giật» đúng
 * chỗ nối clip. Một đỉnh chung ⇒ một tấm PNG giống hệt nhau ở mọi clip, và khung xem (không biết
 * clip nào) cũng hỏi đúng số ấy.
 *
 * IDENTITY: kênh chưa có mốc ⇒ đỉnh = cỡ tĩnh, hệ số = 1 đúng ⇒ không một phép tính nào đổi.
 */

import { chuanHoa, coMoc, cucTriDuongCong, giaTriKenh, type DuongCong } from './duongCong';

/** Cỡ chữ (px@720) khi lớp không mang `fontSize` — số lịch sử của cả khung xem lẫn exporter. */
export const CO_CHU_DU_PHONG = 24;

type LopChu = { fontSize?: number; duongCong?: DuongCong };

/** Cỡ TĨNH: `fontSize` dương, không thì 24 — đúng phép exporter vẫn làm (`> 0 ? fontSize : 24`). */
export function coChuTinh(ov: { fontSize?: number }): number {
  const fs = ov.fontSize;
  return fs !== undefined && Number.isFinite(fs) && fs > 0 ? fs : CO_CHU_DU_PHONG;
}

/**
 * CỠ VẼ — cỡ mà tấm PNG (và khung xem trước khi thu) được vẽ: đỉnh của đường cỡ, hoặc cỡ tĩnh khi
 * kênh chưa có mốc. «Có mốc» chứ không «có cong» (`coMoc`, không `laPhang`): cặp mốc PHẲNG vừa bấm
 * vẫn là sự thật duy nhất — hai mốc cùng 60 trong khi `fontSize` còn 40 thì chữ vẽ ở 60.
 */
export function coChuDinh(ov: LopChu): number {
  const ds = ov.duongCong?.co;
  if (!coMoc(ds)) return coChuTinh(ov);
  /* Đỉnh của ĐƯỜNG (mốc + điểm mẫu bezier, HM-FC-09): «nảy» vượt mốc đích — đỉnh chỉ-theo-mốc là tấm
     PNG vẽ nhỏ hơn cỡ lúc vượt, hệ số bị kẹp 1 ⇒ khung xem và file ra cùng mất cú vượt. Không bezier
     ⇒ đúng max của mốc như trước. */
  const dinh = cucTriDuongCong(chuanHoa(ds)).cao;
  // Mọi mốc ≤ 0 (chữ tắt hẳn suốt lớp): vẫn cần một mẫu số dương — hệ số sẽ là 0 ở mọi giây.
  return dinh > 0 ? dinh : 1;
}

/**
 * HỆ SỐ THU tại giây `tCongSec` (tính từ đầu lớp): cỡ lúc ấy chia cỡ vẽ, kẹp [0, 1]. Kênh chưa có
 * mốc ⇒ ĐÚNG 1 (không phải 0,9999…), để người gọi hỏi `!== 1` mà bỏ qua trọn nhánh co giãn.
 * Đi qua `giaTriKenh` — cửa duy nhất khung xem được hỏi giá trị theo giờ (xem `duongCong.ts`).
 */
export function heSoCoChu(ov: LopChu, tCongSec: number): number {
  if (!coMoc(ov.duongCong?.co)) return 1;
  const dinh = coChuDinh(ov);
  const co = giaTriKenh(ov.duongCong, 'co', tCongSec, dinh);
  return Math.min(1, Math.max(0, co / dinh));
}
