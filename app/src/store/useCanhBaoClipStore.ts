/**
 * TRẠNG THÁI PHIÊN CỦA CẢNH BÁO CHÁY / BẾT (VIEW-01) — ba cờ XEM, không hơn.
 *
 * VÌ SAO MỘT STORE RIÊNG, KHÔNG BA DÒNG TRONG `useStore`: cùng lý do với `useHealStore`. Đây là
 * cách NHÌN tấm ảnh, không phải NỘI DUNG của nó — nó KHÔNG vào undo stack (Cmd+Z không được lùi
 * một cú bật đèn), KHÔNG vào preset, KHÔNG vào `toPlainParams`, KHÔNG gửi sang engine, nên bản
 * xuất không bao giờ mang lớp phủ. Đứng ngoài `useStore` thì điều ấy đúng THEO CẤU TRÚC chứ không
 * phải theo lời hứa: không một đường nào từ đây chảy vào công thức.
 *
 * Mặc định TẮT cả ba, và KHÔNG lưu qua phiên: lớp phủ vẽ đè lên khung xem, mở app ra mà ảnh đã
 * loang đỏ là một bất ngờ không ai xin. Đổi ảnh thì cờ GIỮ NGUYÊN (đang soi cháy cả buổi chụp thì
 * không phải bật lại từng tấm); lớp phủ tự tính lại vì `afterUrl` đổi.
 */
import { create } from 'zustand';

export type BenClip = 'hi' | 'lo';

export interface CanhBaoClipState {
  /** Tô vùng CHÁY (một kênh chạm trần) lên khung xem. */
  hi: boolean;
  /** Tô vùng BẾT (cả ba kênh nằm sàn) lên khung xem. */
  lo: boolean;
  /** Vẽ sọc chéo thay cho mảng đặc. Chỉ có nghĩa khi `hi` hoặc `lo` đang bật. */
  zebra: boolean;

  datClip(ben: BenClip, bat: boolean): void;
  datZebra(bat: boolean): void;
}

export const useCanhBaoClipStore = create<CanhBaoClipState>((set) => ({
  hi: false,
  lo: false,
  zebra: false,

  datClip(ben, bat) {
    set(ben === 'hi' ? { hi: bat } : { lo: bat });
  },
  datZebra(bat) {
    set({ zebra: bat });
  },
}));
