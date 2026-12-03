/**
 * NĂNG LỰC BÁM VẬT cho bảng clip (HM-AI-15) — hỏi engine MỖI LẦN bảng mở (cờ `matNaVat` + `GET /segment`), vì trọng
 * số SAM 2.1 nằm ngoài bản cài: tải/xoá ở Trung tâm cấu hình giữa phiên thì lần mở bảng sau đã đúng. Trong lúc
 * chưa có câu trả lời nút «Vật» MỜ (không bao giờ bấm được một nút chưa biết có chạy không).
 */
import { useEffect, useState } from 'react';

import { nangLucBamVat, type NangLucBamVat } from '../engine/maskTracking';

export const DANG_HOI: NangLucBamVat = { san: false, lyDo: 'khongGoiDuoc', chiTiet: 'dangHoi' };

export function useNangLucBamVat(hoi: () => Promise<NangLucBamVat> = nangLucBamVat): NangLucBamVat {
  const [nl, datNl] = useState<NangLucBamVat>(DANG_HOI);
  useEffect(() => {
    let song = true;
    void hoi().then((kq) => {
      if (song) datNl(kq);
    });
    return () => {
      song = false;
    };
  }, [hoi]);
  return nl;
}
