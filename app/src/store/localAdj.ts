/**
 * LỚP CHỈNH CỤC BỘ ĐANG CHỌN (HM-RT-08) — store nhỏ, cùng khuôn `store/banDoDai.ts`.
 *
 * Hai người đọc: nhóm «Chỉnh cục bộ» ở tab Màu (danh sách lớp + bộ thanh của lớp đang chọn) và `LocalAdjOverlay`
 * trên Viewer (tay nắm của lớp đang chọn). Trạng thái CÔNG CỤ — không đi qua cây params (không lưu, không undo);
 * bản thân các lớp sống trong `params.local.layers` của ảnh.
 */
import { create } from 'zustand';

export interface LocalAdjState {
  /** Id lớp đang chọn, hoặc null (không tay nắm nào trên khung xem). */
  chon: string | null;
  datChon(id: string | null): void;
}

export const useLocalAdjStore = create<LocalAdjState>((set) => ({
  chon: null,
  datChon(id) {
    set({ chon: id });
  },
}));
