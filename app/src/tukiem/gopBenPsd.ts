/**
 * PSD MẪU CỦA BÀN ĐO B-T1 (`?kichban=gopben`, 25/09) — MỘT chủ cho hai nơi dựng nó:
 *   · người lái bản cài `scripts/tukiem/chay-do-gopben.mjs` ghi nó ra ĐĨA (qua `sinh-psd-gopben.mts`) để trang đo
 *     đọc bằng đúng cửa sản phẩm `nhapPsd.docDuongDan` (giao thức `asset:`);
 *   · bàn Chrome P11 (`gopBenGia.ts`) đặt nó vào đĩa giả.
 *
 * Bộ ghi là `psdGhi.ts` của gate `check:design:psd` (đối chứng độc lập với ImageIO của Apple ở khối E của gate ấy) —
 * không dựng file tay, không cần psd-tools. Ba lớp: nền đặc · ảnh dốc màu có alpha lởm chởm (mỗi cột thứ 9 trong
 * suốt — lệch một điểm là lộ) · ảnh đỏ độ mờ 70 %. Hai lớp ảnh trở lên ⇒ `giuAnhCuaDoc` phải ghi ≥ 2 file qua `/import`.
 */
import { dac, doc, ghiPsd } from './psdGhi';

export const PSD_GOPBEN = { rong: 320, cao: 240, ten: 'gopben-mau.psd' } as const;

export async function taoPsdGopBen(): Promise<Uint8Array> {
  const { rong, cao } = PSD_GOPBEN;
  return ghiPsd({
    rong,
    cao,
    lop: [
      { ten: 'Nen', hop: { x: 0, y: 0, w: rong, h: cao }, rgba: dac(rong, cao, 200, 220, 240) },
      { ten: 'Anh doc mau', hop: { x: 20, y: 20, w: 140, h: 100 }, rgba: doc(140, 100, 3) },
      { ten: 'Anh do mo', hop: { x: 150, y: 90, w: 120, h: 120 }, rgba: dac(120, 120, 220, 40, 40), doMo: 179 },
    ],
  });
}
