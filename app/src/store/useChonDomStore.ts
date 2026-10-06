/**
 * TRẠNG THÁI LỚP DẤU «CHỌN TỪNG ĐỐM» (SPOT-01, 18/09) — store nhỏ, tách riêng.
 *
 * Cùng khuôn `useTocLongMiStore` và cùng lý do: công tắc bật/tắt lớp dấu và bản trả về gần nhất
 * của `POST /blemish/spots` là TRẠNG THÁI PHIÊN của một công cụ soi — không vào cây params, không
 * vào undo, không vào preset. Thứ DUY NHẤT vào recipe là `params.blemish.spots_off`, và nó đi qua
 * đúng cửa `useStore.setParam` — xem `store/chonDomChot.ts` (tách file để store này KHÔNG import
 * `useStore`: `Viewer` và panel đọc nó ở đường nóng, và một vòng import với store chính là thứ
 * `nhaCo.ts` đã phải tránh).
 */
import { create } from 'zustand';

import type { BlemishSpotsResult } from '../lib/api';

export interface ChonDomState {
  /** Lớp dấu đang bật (công tắc ở nhóm «Blemish Removal»). */
  bat: boolean;
  /** Bản trả về gần nhất + ảnh nó thuộc về. `null` = chưa hỏi / đã đổi ảnh. */
  ketQua: BlemishSpotsResult | null;
  anh: string | null;
  dangDo: boolean;
  /** Câu lỗi của lượt hỏi gần nhất; `null` khi lành. */
  loi: string | null;
  datBat(on: boolean): void;
  datKetQua(anh: string | null, kq: BlemishSpotsResult | null): void;
  datDangDo(on: boolean): void;
  datLoi(loi: string | null): void;
}

export const useChonDomStore = create<ChonDomState>((set) => ({
  bat: false,
  ketQua: null,
  anh: null,
  dangDo: false,
  loi: null,
  datBat(on) {
    set(on ? { bat: true } : { bat: false, ketQua: null, anh: null, loi: null, dangDo: false });
  },
  datKetQua(anh, kq) {
    set({ anh, ketQua: kq });
  },
  datDangDo(on) {
    set({ dangDo: on });
  },
  datLoi(loi) {
    set({ loi });
  },
}));
