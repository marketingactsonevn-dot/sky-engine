/**
 * KẸP GIÂY CHỒNG CỦA MỘT CHUYỂN CẢNH — MỘT phép, bốn khách (11/09, FC-3).
 *
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 * VÌ SAO PHẢI TÁCH RA — MỘT LỖ MỞ RA ĐÚNG HÔM QUA
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 * `xfade` nhận `offset = lenA − d`, với `lenA` là độ dài của MẢNH ĐÃ CẮT RA — tức giây trong
 * FILE RA. Bốn chỗ kẹp `d` (`chuyenCanhDungDuoc` · `chuyenCanhCuaClip` · guard store · parse
 * file dự án) lại kẹp theo `endTime − startTime`, tức giây trong FILE NGUỒN. Trước 10/09 hai số
 * ấy LUÔN bằng nhau nên không ai thấy gì. FC-1 (tốc độ clip) làm chúng khác nhau đúng `rate`
 * lần, và lỗ mở ra ngay:
 *
 *   mảnh nguồn [0, 5) ở 4× ⇒ mảnh ra dài 1,25 s. Đặt chuyển cảnh d = 2 s:
 *     · bốn cửa kẹp nói «2 ≤ min(5, 5) — hợp lệ», nên kế hoạch tính tổng = 1,25 + 5 − 2 = 4,25 s;
 *     · `buildXfadeArgs` lại rơi về `offset = max(0, 1,25 − 2) = 0`, và file ffmpeg thật ra
 *       `offset + lenB = 5 s`.
 *   Kế hoạch nói 4,25 — đĩa có 5,00. Thanh tiến độ, bed nhạc, manifest và con dấu đều đọc con số
 *   4,25 ấy. Không gate nào bắt được vì mọi phép cũ chạy ở rate 1.
 *
 * NÊN KẸP PHẢI ĐO BẰNG GIÂY RA. Hàm này nhận ĐỘ DÀI RA của hai mảnh và không biết gì về rate —
 * mỗi khách tự đổi trục bằng `doDaiTimelineCuaDoanNguon` (`core/tocDo.ts`), đúng MỘT phép chia
 * cho cả app. Ở rate 1 kết quả trùng khít bản cũ tới từng chữ số, nên con dấu của mọi clip chưa
 * đụng tốc độ KHÔNG đổi — cả kho clip đã cắt không stale một lượt.
 *
 * File này thuần: chỉ import KIỂU. `projectSchema` cũng gọi nó, mà file ấy không được chạm host
 * hay DOM (`check:cut:multi` đỏ ngay ở dòng import) — nên ở đây không có một import runtime nào
 * ngoài `engine/types` (chỉ để đọc danh sách tên xfade).
 */
import { KIEU_CHUYEN_CANH } from '../engine/types';
import type { ChuyenCanh, KieuChuyenCanh } from '../engine/types';

/**
 * Giây chồng hợp lệ, ĐO BẰNG GIÂY RA. Trả `null` khi chuyển cảnh không dựng được:
 * tên lạ (ffmpeg giết cả lệnh nối), hoặc `d` không còn > 0 sau khi kẹp.
 *
 * `d ≤ min(lenARa, lenBRa)` là điều kiện của chính `xfade`: `offset = lenA − d` âm thì nó từ
 * chối, và `d` dài hơn mảnh B thì nửa sau của phép trộn không có gì để trộn.
 */
export function kepChuyenCanh(
  cc: ChuyenCanh | null | undefined,
  lenARa: number,
  lenBRa: number,
): { kieu: KieuChuyenCanh; giay: number } | null {
  if (!cc) return null;
  if (!KIEU_CHUYEN_CANH.includes(cc.kieu)) return null;
  const tran = Math.min(Math.max(0, lenARa), Math.max(0, lenBRa));
  const d = Math.min(Number.isFinite(cc.giay) ? cc.giay : 0, tran);
  if (!(d > 0)) return null;
  return { kieu: cc.kieu, giay: Math.round(d * 1000) / 1000 };
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
 * XEM THỬ CHUYỂN CẢNH — BẢNG MÀN, ĐO TRÊN CHÍNH SIDECAR CỦA KHO (11/09 tối)
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * `fadeblack` và `fadewhite` KHÔNG BAO GIỜ trộn hai hình — đây là phát hiện làm cả mũi này rẻ đi
 * một bậc. Giải trọng số ba thành phần (wA, wB, màn) từ hai mặt chroma của file ffmpeg thật cho
 * thấy ở MỌI khung một trong hai wA/wB bằng 0: hình A tắt dần trong 20 % đầu cửa sổ, tấm màn đục
 * hoàn toàn tại đúng P = 0,20, rồi hình B hiện dần suốt 80 % còn lại.
 *
 * Nghĩa là khung xem trước chỉ cần vẽ thêm MỘT `fillRect` có `globalAlpha` — đúng nguyên thuỷ mà
 * khối fade hình của VideoPlayer đã dùng và đã qua cổng. KHÔNG cần khe <video> thứ ba, KHÔNG một
 * cú seek nào, KHÔNG đụng vòng phát chính. Và cú đổi khe A→B của player rơi đúng vào khung màn
 * đục, nên cái khựng của mối nối bị che kín.
 *
 * BẢNG CHUẨN HOÁ THEO TIẾN ĐỘ, KHÔNG THEO GIÂY — kiểm bằng cách chạy lại với `duration=2` trên
 * hai clip 4 s: yuv TRÙNG KHÍT TỪNG BYTE ở cùng P. Một bảng dùng được cho mọi độ dài.
 *
 * Hai kiểu chỉ khác MÀU, bảng trùng nhau tới ba chữ số trên cả 31 khung đo.
 */
export const P_DOI_HINH = 0.2;

/** `P → độ đục của màn`, đo trên ffmpeg 8.1.2. Giữa hai mốc thì nội suy tuyến tính. */
const MAN_CHIM_QUA: ReadonlyArray<readonly [number, number]> = [
  [0, 0], [0.033, 0.127], [0.067, 0.324], [0.1, 0.601], [0.133, 0.821], [0.167, 0.974],
  [0.2, 1], [0.3, 0.953], [0.4, 0.834], [0.5, 0.7], [0.6, 0.548], [0.7, 0.358],
  [0.8, 0.222], [0.9, 0.119], [1, 0],
];

/**
 * TẤM MÀN của một chuyển cảnh tại tiến độ `p` (0…1), hoặc `null` khi kiểu ấy KHÔNG vẽ được bằng
 * một tấm màn — và «không vẽ được» phải nói thẳng ra trên màn hình, không được im lặng.
 *
 * `fade` là hoà tan tuyến tính THẬT (đo: alpha 0 → 0,234 → 0,513 → 0,747 → 1 tại P = 0 → 1) nên
 * nó cần HÌNH B, thứ khung xem trước chưa có. `dissolve` là ngưỡng ngẫu nhiên TỪNG PIXEL — dựng
 * lại ở 1080p là hai triệu phép mỗi khung. `wipe*`/`slide*` là hình học thuần, cũng cần hình B.
 */
export function manChuyenCanhTai(
  kieu: KieuChuyenCanh,
  p: number,
): { mau: string; doDuc: number } | null {
  if (!xemThuDuoc(kieu)) return null;
  const t = Math.min(1, Math.max(0, p));
  let doDuc = 0;
  for (let i = 0; i < MAN_CHIM_QUA.length - 1; i += 1) {
    const [p0, v0] = MAN_CHIM_QUA[i];
    const [p1, v1] = MAN_CHIM_QUA[i + 1];
    if (t >= p0 && t <= p1) {
      doDuc = p1 > p0 ? v0 + ((v1 - v0) * (t - p0)) / (p1 - p0) : v0;
      break;
    }
  }
  return { mau: kieu === 'fadewhite' ? '#ffffff' : '#000000', doDuc };
}

/**
 * Kiểu này khung xem trước vẽ lại được chưa? MỘT luật cho cả `manChuyenCanhTai` lẫn hai chỗ hỏi
 * của VideoPlayer (có dựng canvas không · có gắn nhãn «chưa vẽ được» không).
 */
export function xemThuDuoc(kieu: KieuChuyenCanh): boolean {
  return kieu === 'fadeblack' || kieu === 'fadewhite';
}
