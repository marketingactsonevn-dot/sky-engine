/**
 * CỜ XEM «SOI VÙNG NÉT» (HM-AI-28 (b) · HM-RT-17) — một cờ PHIÊN, cùng khuôn `useCanhBaoClipStore`:
 * cách NHÌN tấm ảnh, không phải nội dung — không undo, không preset, không gửi engine, không lưu qua
 * phiên, không bao giờ vào bản xuất. Mặc định TẮT. Đổi ảnh thì cờ GIỮ (soát nét cả buổi chụp).
 */
import { create } from 'zustand';

export interface VungNetState {
  bat: boolean;
  datBat(bat: boolean): void;
}

export const useVungNetStore = create<VungNetState>((set) => ({
  bat: false,
  datBat(bat) {
    set({ bat });
  },
}));
