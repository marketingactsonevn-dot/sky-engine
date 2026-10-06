/**
 * TRẠNG THÁI LỚP DÁN «DÒ TÓC & LÔNG MI» (05/09, feedback R2 §3.1) — store nhỏ, tách riêng.
 *
 * VÌ SAO KHÔNG NHÉT VÀO `useStore`: ba công tắc này chỉ có hai người đọc — nhóm «Tóc & lông mi»
 * ở panel Chân dung (bật/tắt, đọc số đo) và `TocLongMiOverlay` trên Viewer (vẽ PNG). Cùng khuôn
 * `useToolStore`: state của một công cụ soi không đi qua cây params (không lưu preset, không vào
 * undo) và không kéo 3 000 dòng của store chính vào một file mới.
 *
 * `ketQua` là bản trả về gần nhất của `POST /hair/masks` — panel hiện «Tóc 23 % · Mi 0,04 % ·
 * 4 sợi» từ đây, overlay ghi vào đây. Một nguồn, hai người đọc; không ai gọi engine hai lần.
 */
import { create } from 'zustand';

import type { HairMasksResult, HairLayerId } from '../lib/api';

export type { HairLayerId } from '../lib/api';

export interface TocLongMiState {
  /** Ba lớp bật/tắt riêng — cùng lý do «tắt được riêng từng thứ» của `OverlayControls`. */
  lop: Record<HairLayerId, boolean>;
  /** Bản trả về gần nhất (đúng ảnh + đúng lớp đang bật). `null` = chưa hỏi / đã đổi ảnh. */
  ketQua: HairMasksResult | null;
  dangDo: boolean;
  /** Câu lỗi tiếng người của lượt hỏi gần nhất; `null` khi lành. */
  loi: string | null;
  datLop(lop: HairLayerId, on: boolean): void;
  tatHet(): void;
  datKetQua(kq: HairMasksResult | null): void;
  datDangDo(on: boolean): void;
  datLoi(loi: string | null): void;
}

/* `guard` (MASK-01, 18/09) — lớp «chốt chặn tự động», công tắc của nó nằm ở mục Cọ bảo vệ của
   panel Chân dung chứ không ở nhóm Tóc & lông mi; dùng chung store vì cùng route, cùng lớp dán. */
export const LOP_TAT: Record<HairLayerId, boolean> = { hair: false, lash: false, stray: false, guard: false };

export const useTocLongMiStore = create<TocLongMiState>((set) => ({
  lop: { ...LOP_TAT },
  ketQua: null,
  dangDo: false,
  loi: null,
  datLop(lop, on) {
    set((s) => ({ lop: { ...s.lop, [lop]: on } }));
  },
  tatHet() {
    set({ lop: { ...LOP_TAT }, ketQua: null, loi: null, dangDo: false });
  },
  datKetQua(kq) {
    set({ ketQua: kq });
  },
  datDangDo(on) {
    set({ dangDo: on });
  },
  datLoi(loi) {
    set({ loi });
  },
}));

/** Có lớp nào đang bật không — selector dùng chung để Viewer chỉ đăng ký MỘT boolean. */
export function coLopBat(s: Pick<TocLongMiState, 'lop'>): boolean {
  return s.lop.hair || s.lop.lash || s.lop.stray || s.lop.guard;
}
