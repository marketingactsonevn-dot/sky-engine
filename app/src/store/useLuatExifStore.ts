/**
 * DANH SÁCH LUẬT «EXIF → PRESET» (HM-RT-26) — cấu hình của MÁY này, không phải nội dung ảnh.
 *
 * VÌ SAO MỘT STORE RIÊNG (cùng lẽ store của bảng scope): nó KHÔNG vào undo, KHÔNG vào phiên, KHÔNG vào
 * preset, KHÔNG gửi engine. Nguồn sự thật DUY NHẤT của danh sách là đây; localStorage chỉ là chỗ nó
 * ngủ qua các lần mở app (`lib/luatExif.ts` đọc/ghi khoan dung). Mỗi lần đổi ghi NGAY (danh sách vài
 * chục mục — không cần debounce), nên đóng app giữa chừng không mất luật vừa khai.
 *
 * Người đọc: `useStore.addPhotos` (qua `getState()`, lúc nhập ảnh) và khối Config Hub
 * `components/hub/LuatExifBlock.tsx`. Mặc định RỖNG ⇒ `addPhotos` không hỏi engine một lần nào
 * (IDENTITY — gate `check:retouch:luat-exif` đếm lượt `/exif`).
 */
import { create } from 'zustand';

import { docLuatExif, ghiLuatExif, locDsLuat, TOI_DA_LUAT, type LuatExif } from '../lib/luatExif';

export interface LuatExifState {
  ds: LuatExif[];
  /** Ghi đè cả danh sách (đã lọc khoan dung) — cửa của bài kiểm và của «nhập lại từ file» sau này. */
  datDs(ds: readonly LuatExif[]): void;
  them(luat: LuatExif): void;
  sua(id: string, doi: (l: LuatExif) => LuatExif): void;
  xoa(id: string): void;
  /** Dời một luật lên (-1) / xuống (+1) — thứ tự là thứ tự CHỒNG (luật sau đè luật trước cùng tab). */
  doiCho(id: string, huong: -1 | 1): void;
}

export const useLuatExifStore = create<LuatExifState>((set, get) => {
  const luu = (ds: LuatExif[]): void => {
    set({ ds });
    ghiLuatExif(ds);
  };
  return {
    ds: docLuatExif(),
    datDs(ds) {
      luu(locDsLuat(ds));
    },
    them(luat) {
      const cu = get().ds;
      if (cu.length >= TOI_DA_LUAT || cu.some((l) => l.id === luat.id)) return;
      luu([...cu, luat]);
    },
    sua(id, doi) {
      const cu = get().ds;
      const i = cu.findIndex((l) => l.id === id);
      if (i < 0) return;
      const moi = locDsLuat([doi(cu[i])])[0];
      if (!moi || moi.id !== id) return;
      luu(cu.map((l, j) => (j === i ? moi : l)));
    },
    xoa(id) {
      const cu = get().ds;
      if (cu.some((l) => l.id === id)) luu(cu.filter((l) => l.id !== id));
    },
    doiCho(id, huong) {
      const cu = get().ds;
      const i = cu.findIndex((l) => l.id === id);
      const j = i + huong;
      if (i < 0 || j < 0 || j >= cu.length) return;
      const moi = [...cu];
      [moi[i], moi[j]] = [moi[j], moi[i]];
      luu(moi);
    },
  };
});
