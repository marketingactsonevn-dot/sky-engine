/**
 * TRẠNG THÁI LỚP PHỦ «BẢN ĐỒ DẢI TÔNG» (HM-RT-07) — store nhỏ, tách riêng, cùng khuôn `useTocLongMiStore`.
 *
 * Hai người đọc: nhóm «Tông cục bộ» ở tab Màu (công tắc + chú giải «dải −2 EV · 38 %») và `BanDoDaiOverlay` trên
 * Viewer (dán PNG). Trạng thái của một công cụ SOI — không đi qua cây params (không lưu preset, không vào undo).
 * `ketQua` là bản trả về gần nhất của `POST /tone/bands`: overlay ghi, panel đọc — một lượt hỏi, hai người đọc.
 */
import { create } from 'zustand';

import type { ToneBandsResult } from '../lib/api';

export interface BanDoDaiState {
  bat: boolean;
  ketQua: ToneBandsResult | null;
  datBat(on: boolean): void;
  datKetQua(kq: ToneBandsResult | null): void;
}

export const useBanDoDaiStore = create<BanDoDaiState>((set) => ({
  bat: false,
  ketQua: null,
  datBat(on) {
    set(on ? { bat: true } : { bat: false, ketQua: null });
  },
  datKetQua(kq) {
    set({ ketQua: kq });
  },
}));
