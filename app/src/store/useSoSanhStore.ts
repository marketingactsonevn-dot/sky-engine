/**
 * NGUỒN SO SÁNH CỦA KHUNG XEM (HM-RT-14) — so với ảnh gốc / bước liền trước / một snapshot.
 *
 * VÌ SAO MỘT STORE RIÊNG (cùng lẽ store của bảng scope và `useCanhBaoClipStore`): đây là cách NHÌN, không phải nội dung.
 * Không vào undo, không vào preset, không vào `toPlainParams`, không lưu qua phiên ⇒ bản xuất không bao giờ mang
 * nó — theo CẤU TRÚC. Mặc định `'goc'` = hành vi cũ: bộ điều phối không xin thêm lượt `/preview` nào.
 *
 * `anh` là ảnh so sánh ĐÃ DỰNG (một objectURL RIÊNG — không bao giờ là `photo.beforeUrl`, xem `lib/snapshot.ts`
 * hợp đồng 3). Chỉ bộ điều phối (`retouch/preview/usePreviewScheduler.ts`) ghi `anh`/`dangDung`; giao diện chỉ đổi `nguon`.
 * Một ảnh một lúc: URL cũ bị thu hồi khi có URL mới hoặc khi nguồn về `'goc'`.
 */
import { create } from 'zustand';

import { nguonHieuLuc, thamSoBuocTruoc, type NguonSoSanh, type PhotoSnapshot } from '../lib/snapshot';
import { useStore } from './useStore';

export interface AnhSoSanh {
  photoId: string;
  /** Nguồn mà ảnh này được dựng cho — khung xem chỉ hiện nó khi nguồn đang chọn TRÙNG (đổi snapshot A→B không
   *  được hiện ảnh của A dưới nhãn của B trong lúc chờ). */
  nguon: NguonSoSanh;
  /** Chữ ký bộ tham số đã gửi engine — bộ điều phối so khoá này để biết ảnh còn đúng không. */
  khoa: string;
  url: string;
}

export interface SoSanhState {
  nguon: NguonSoSanh;
  anh: AnhSoSanh | null;
  /** Bộ điều phối đang cần dựng lại ảnh so sánh (khoá lệch) — khung xem hiện dấu «đang dựng». */
  dangDung: boolean;
  setNguon(nguon: NguonSoSanh): void;
  /** CHỈ bộ điều phối gọi. */
  _nhanAnh(anh: AnhSoSanh): void;
  /** CHỈ bộ điều phối gọi. */
  _datDangDung(bat: boolean): void;
  /** Thu hồi ảnh (đổi ảnh bị gỡ, nguồn về gốc, tháo bộ điều phối). */
  _boAnh(photoId?: string): void;
}

const thuHoi = (url: string | undefined): void => {
  if (url) URL.revokeObjectURL(url);
};

export const useSoSanhStore = create<SoSanhState>((set, get) => ({
  nguon: 'goc',
  anh: null,
  dangDung: false,

  setNguon(nguon) {
    if (get().nguon === nguon) return;
    if (nguon === 'goc') {
      thuHoi(get().anh?.url);
      set({ nguon, anh: null, dangDung: false });
      return;
    }
    set({ nguon });
  },
  _nhanAnh(anh) {
    const cu = get().anh;
    if (cu && cu.url !== anh.url) thuHoi(cu.url);
    set({ anh, dangDung: false });
  },
  _datDangDung(bat) {
    if (get().dangDung !== bat) set({ dangDung: bat });
  },
  _boAnh(photoId) {
    const cu = get().anh;
    if (!cu || (photoId !== undefined && cu.photoId !== photoId)) return;
    thuHoi(cu.url);
    set({ anh: null });
  },
}));

/** Những gì khung xem cần để vẽ lớp so sánh của ẢNH ĐANG MỞ. */
export interface KhungSoSanh {
  /** Nguồn đang CÓ HIỆU LỰC cho ảnh này — `'goc'` khi nguồn chọn không cho ra gì (snapshot đã xoá, chưa có bước). */
  nguon: NguonSoSanh;
  /** Nguồn người dùng đã chọn (giữ nguyên qua các ảnh). */
  nguonChon: NguonSoSanh;
  /** Ảnh so sánh dùng được NGAY cho ảnh này + nguồn này, hoặc null (chưa dựng xong ⇒ lớp dưới là ảnh gốc). */
  url: string | null;
  dangDung: boolean;
  coBuocTruoc: boolean;
  snapshots: readonly PhotoSnapshot[];
}

const KHONG_SNAPSHOT: readonly PhotoSnapshot[] = [];

/**
 * Hook cho khung xem — mỗi selector trả MỘT giá trị ổn định (tham chiếu có sẵn hoặc nguyên thuỷ), nên nó không kéo
 * stage vẽ lại theo khung `/preview`: `snapshots` chỉ đổi khi chụp/đổi tên/xoá; `coBuocTruoc` là boolean.
 */
export function useKhungSoSanh(): KhungSoSanh {
  const nguonChon = useSoSanhStore((s) => s.nguon);
  const anh = useSoSanhStore((s) => s.anh);
  const dangDung = useSoSanhStore((s) => s.dangDung);
  const photoId = useStore((s) => s.photoId);
  const snapshots = useStore((s) => (s.photoId ? s.photos[s.photoId]?.snapshots : undefined)) ?? KHONG_SNAPSHOT;
  const coBuocTruoc = useStore((s) => (s.photoId ? thamSoBuocTruoc(s.history, s.historyIndex, s.photoId) !== null : false));
  let nguon = nguonHieuLuc(nguonChon, { snapshots });
  if (nguon === 'buoc-truoc' && !coBuocTruoc) nguon = 'goc';
  const url = nguon !== 'goc' && anh && anh.photoId === photoId && anh.nguon === nguon ? anh.url : null;
  return { nguon, nguonChon, url, dangDung: nguon !== 'goc' && dangDung, coBuocTruoc, snapshots };
}
