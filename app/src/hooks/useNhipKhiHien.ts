import React from 'react';
import { moNhip, type TuyChonNhip } from '../lib/nhipKhiHien';

/**
 * NHỊP THEO CỬA SỔ, BẢN REACT — §A-13 «cửa sổ bị che ⇒ 0 nhịp».
 *
 * Luật và số đo nằm ở `lib/nhipKhiHien.ts`; đây chỉ là cái vỏ hook. Hai điều cái vỏ này lo hộ:
 *
 * ① `fn` GIỮ TRONG REF. Người gọi không phải bọc `useCallback`, và quan trọng hơn: đồng hồ
 *    KHÔNG bị dựng lại mỗi lượt render. Bản ngây thơ (`fn` trong deps) cho ra một vòng poll bị
 *    đẩy lùi vô hạn khi component vẽ lại nhanh hơn nhịp của chính nó — đúng bệnh đã trả giá ở
 *    `chinhLai()`, chỉ khoác áo React.
 * ② `bat` — nhịp chỉ sống khi có việc. Truyền `false` là đóng nhịp, không phải để nó chạy rỗng:
 *    PIN-01/PIN-05 đòi app RẢNH có 0 `setInterval` sống, và một đồng hồ «cứ chạy rồi return
 *    sớm» vẫn là một đồng hồ sống.
 */
export function useNhipKhiHien(
  fn: () => void,
  bat: boolean,
  tuyChon: TuyChonNhip,
): void {
  const fnRef = React.useRef(fn);
  fnRef.current = fn;

  const { msHien, msChe = null, chayKhiHienLai = true, sanMs, chayNgay = false } = tuyChon;

  React.useEffect(() => {
    if (!bat) return undefined;
    return moNhip(() => fnRef.current(), { msHien, msChe, chayKhiHienLai, sanMs, chayNgay });
    // `fn` CỐ Ý vắng mặt trong deps — xem ① ở chú thích trên.
  }, [bat, msHien, msChe, chayKhiHienLai, sanMs, chayNgay]);
}
