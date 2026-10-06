/**
 * KHỚP TÔNG THEO ẢNH MẪU — lõi phía app (HM-RT-18, 24/09/2026).
 *
 * Người dùng chọn MỘT ảnh đã chỉnh chuẩn làm mẫu (giữ suốt phiên — đi qua cả album bấm «Khớp» từng ảnh), rồi bấm
 * «Khớp» trên ảnh đang mở ⇒ `POST /tone/match` (engine khớp CDF độ sáng trên mặt nạ chủ thể — `engine/retouch/
 * khop_tong.py`) ⇒ `useStore.applyToneMatch` ghi ĐIỂM đường RGB + chế độ áp: MỘT bước undo «Khớp tông». Chỉ ghi vào
 * điểm: người dùng thấy đường trên CurveEditor, kéo lại được, ⌘Z lùi đúng một bước.
 *
 * Ảnh đổi trong lúc chờ ⇒ `applyToneMatch` tự từ chối (so `photoId`); hai cú bấm dồn ⇒ chỉ cú sau được ghi (`luot`).
 * Ảnh mẫu bị gỡ khỏi phiên ⇒ bộ chọn về trống (không giữ tham chiếu treo).
 */
import { create } from 'zustand';

import { ApiError, toneMatch as apiToneMatch } from '../lib/api';
import { isCanvas, isCollage, type Photo } from '../lib/types';
import { phanMauTat } from './tat';
import { useStore } from './useStore';

/** Lời nhắn của lần khớp gần nhất — thuộc về ẢNH đích; đổi ảnh là bỏ. */
export interface KhopTongNote {
  photoId: string;
  /** `da-khop` = ảnh đã khớp mẫu sẵn (đường thẳng, không đổi gì) · `mat-mau` = file ảnh mẫu không còn · `im` = engine im ·
   *  `mau-suy-bien` / `dich-suy-bien` = ảnh mẫu / ảnh này gần như một màu, engine từ chối (không ghi gì) ·
   *  `khac-noi-dung` = hai ảnh khác nội dung, engine từ chối (không ghi gì) · `da-giam` = ĐÃ ghi, nhưng khớp nhẹ tay
   *  (độ tin < 1 — đường trộn về đường đang có). */
  ma: 'da-khop' | 'mat-mau' | 'im' | 'mau-suy-bien' | 'dich-suy-bien' | 'khac-noi-dung' | 'da-giam';
}

interface KhopTongState {
  /** id ảnh mẫu (null = chưa chọn). */
  mau: string | null;
  ban: boolean;
  note: KhopTongNote | null;
  setMau(id: string | null): void;
  setNote(note: KhopTongNote | null): void;
}

export const useKhopTong = create<KhopTongState>((set) => ({
  mau: null,
  ban: false,
  note: null,
  setMau: (mau) => set({ mau }),
  setNote: (note) => set({ note }),
}));

/** Ảnh làm được mẫu / đích: ảnh đơn có file (canvas và collage không có một file nguồn để đo). */
export function laAnhKhop(p: Photo | null | undefined): p is Photo {
  return Boolean(p && p.path && !isCanvas(p) && !isCollage(p));
}

let luot = 0;

export async function chayKhopTong(): Promise<void> {
  const s = useStore.getState();
  const photo = s.photoId ? s.photos[s.photoId] : null;
  const mauId = useKhopTong.getState().mau;
  const mau = mauId ? s.photos[mauId] : null;
  if (!laAnhKhop(photo) || !laAnhKhop(mau) || mau.id === photo.id) return;
  const cua = ++luot;
  useKhopTong.setState({ ban: true, note: null });
  try {
    const kq = await apiToneMatch(photo.path, phanMauTat(photo.params), mau.path, phanMauTat(mau.params),
      s.previewNonce);
    if (cua !== luot) return;
    if (!kq.ok) {
      const ma = kq.lyDo === 'dich-suy-bien' || kq.lyDo === 'khac-noi-dung' ? kq.lyDo : 'mau-suy-bien';
      useKhopTong.setState({ note: { photoId: photo.id, ma } });
      return;
    }
    useStore.getState().applyToneMatch(photo.id, kq.curve);
    if (kq.thang) useKhopTong.setState({ note: { photoId: photo.id, ma: 'da-khop' } });
    else if (kq.giam) useKhopTong.setState({ note: { photoId: photo.id, ma: 'da-giam' } });
  } catch (e) {
    if (cua === luot) {
      /* 404 = một trong hai file không còn trên đĩa (route thiếu thì nút đã mờ theo cờ `toneMatch`). */
      const matMau = e instanceof ApiError && e.status === 404;
      useKhopTong.setState({ note: { photoId: photo.id, ma: matMau ? 'mat-mau' : 'im' } });
    }
  } finally {
    if (cua === luot) useKhopTong.setState({ ban: false });
  }
}
