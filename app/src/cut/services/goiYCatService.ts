/**
 * LƯỢT QUÉT CỦA NÚT «GỢI Ý CẮT» trên thanh công cụ timeline (HM-FC-21).
 *
 * KHÔNG phải một đường quét thứ hai: nó chạy CHÍNH `taoLuotQuet()` của dải «Dựng highlight» — cùng
 * lệnh Rust `quet_ranh_canh` (một lượt decode: điểm chuyển động + ranh cảnh + khung đen), cùng thanh
 * tiến độ thật, cùng cú huỷ `cancel_cut`. Chỉ khác người nhận: kết quả ranh cảnh vào `useGoiYCat`
 * (khoá theo đường dẫn file), nơi thước, nam châm và hai nút áp cùng đọc.
 *
 * Quét những FILE mà timeline đang dùng (`sourcesInUse`), mỗi file một lần — hai nguồn trỏ cùng
 * file không decode hai lượt. Như dải highlight, đây là nút người dựng TỰ BẤM, không bao giờ quét
 * ngầm (Đại ca chốt 25/08), và huỷ giữa chừng thì bỏ cả lượt: nửa timeline có mốc nửa không là một
 * lời gợi ý thiên vị file quét trước.
 */
import type { GoiYCat } from '../core/ranhCanh';
import { useGoiYCat } from '../store/goiYCat';
import { sourcesInUse } from '../store/sources';
import { useStore } from '../store/useStore';
import { taoLuotQuet, type LuotQuet, type NguonQuet } from './quetService';

let luotDangChay: LuotQuet | null = null;

/** Các file cần quét: nguồn timeline đang dùng, có đường thật, mỗi đường một lần. */
export function nguonCanQuet(): NguonQuet[] {
  const { sources, segments } = useStore.getState();
  const daCo = new Set<string>();
  const ra: NguonQuet[] = [];
  for (const entry of sourcesInUse(sources, segments)) {
    const path = entry.ref.path;
    if (!path || daCo.has(path)) continue;
    daCo.add(path);
    ra.push({
      // Khoá chỉ cần DUY NHẤT trong lượt này (quetService trả kết quả theo nó); kết quả được
      // cất theo ĐƯỜNG, không theo khoá.
      khoa: entry.id,
      path,
      ten: entry.ref.name,
      giay: entry.probe?.durationSec ?? 0,
    });
  }
  return ra;
}

/**
 * Quét mọi file timeline đang dùng. Trả số cắt cảnh + số đoạn đen tìm được, hoặc `null` khi không
 * chạy / bị huỷ / lỗi (câu để hiện đã nằm trong `useGoiYCat.loi`).
 */
export async function quetGoiYCat(): Promise<{ soCat: number; soDen: number } | null> {
  const st = useGoiYCat.getState();
  if (st.dangQuet) return null;
  const nguon = nguonCanQuet();
  if (nguon.length === 0) {
    st.datLoi({ khoa: 'No file paths are available to scan. Reload the sources from disk.' });
    return null;
  }
  st.datLoi(null);
  st.datTienDo(0, nguon[0].ten);
  st.datDangQuet(true);
  const luot = taoLuotQuet();
  luotDangChay = luot;
  try {
    const kq = await luot.chay(nguon, (phanTram, ten) => useGoiYCat.getState().datTienDo(phanTram, ten));
    if (!kq.ok) {
      useGoiYCat.getState().datLoi(
        kq.lyDo === 'huy'
          ? { khoa: 'The scan was cancelled - no cut suggestions were changed.' }
          : { khoa: 'The scan failed: {error}', bien: { error: kq.chiTiet ?? '?' } },
      );
      return null;
    }
    const theoDuong = new Map<string, GoiYCat>();
    let soCat = 0;
    let soDen = 0;
    for (const n of nguon) {
      const goiY = kq.ranhTheoNguon.get(n.khoa);
      if (!goiY) continue;
      theoDuong.set(n.path, goiY);
      soCat += goiY.cat.length;
      soDen += goiY.den.length;
    }
    useGoiYCat.getState().ghiKetQua(theoDuong);
    return { soCat, soDen };
  } finally {
    luotDangChay = null;
    useGoiYCat.getState().datDangQuet(false);
  }
}

/** Huỷ lượt quét đang chạy (giết ffmpeg). Gọi lúc nào cũng an toàn. */
export function huyQuetGoiYCat(): void {
  luotDangChay?.huy();
}
