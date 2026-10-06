/**
 * TRẠNG THÁI «XEM THỬ IN» (soft-proof, HM-RT-35 / W06) — store nhỏ, tách riêng, cùng khuôn `useBanDoDaiStore`.
 *
 * Hai người đọc: hàng «Xem thử in» cuối tab Màu (`panels/SoftProofHang.tsx`: chọn hồ sơ, ý đồ, bù điểm đen, hai công
 * tắc) và `SoftProofOverlay` trên Viewer (dán ảnh mô phỏng + mặt nạ ngoài gamut). Trạng thái của một công cụ SOI —
 * KHÔNG đi qua cây params (không lưu preset, không vào undo, không vào bản xuất). Hồ sơ đích của FILE album là state
 * riêng của hộp Xuất album: chọn hồ sơ để xem thử không đổi hồ sơ xuất, và ngược lại.
 */
import { create } from 'zustand';

import type { IccHoSo, IccYDo } from '../lib/api';

export interface SoftProofState {
  /** Bật mô phỏng trên khung Sau. */
  bat: boolean;
  /** Phủ màu vùng ngoài gamut lên ảnh mô phỏng. */
  gamut: boolean;
  hoSo: IccHoSo | null;
  yDo: IccYDo;
  bpc: boolean;
  /** Tỉ lệ pixel ngoài gamut của lượt mô phỏng gần nhất (overlay ghi, hàng đọc) — null = chưa có. */
  tiLeNgoai: number | null;
  /** Câu lỗi của engine cho lượt gần nhất (hồ sơ hỏng giữa chừng, engine im) — null = không lỗi. */
  loi: string | null;
  datBat(on: boolean): void;
  datGamut(on: boolean): void;
  datHoSo(h: IccHoSo | null): void;
  datYDo(y: IccYDo): void;
  datBpc(on: boolean): void;
  datKetQua(tiLe: number | null, loi: string | null): void;
}

export const useSoftProof = create<SoftProofState>((set) => ({
  bat: false,
  gamut: true,
  hoSo: null,
  yDo: 'relative',
  bpc: true,
  tiLeNgoai: null,
  loi: null,
  datBat(on) {
    set(on ? { bat: true } : { bat: false, tiLeNgoai: null, loi: null });
  },
  datGamut(on) {
    set({ gamut: on });
  },
  datHoSo(h) {
    set(h ? { hoSo: h, tiLeNgoai: null, loi: null } : { hoSo: null, bat: false, tiLeNgoai: null, loi: null });
  },
  datYDo(y) {
    set({ yDo: y, tiLeNgoai: null });
  },
  datBpc(on) {
    set({ bpc: on, tiLeNgoai: null });
  },
  datKetQua(tiLe, loi) {
    set({ tiLeNgoai: tiLe, loi });
  },
}));
