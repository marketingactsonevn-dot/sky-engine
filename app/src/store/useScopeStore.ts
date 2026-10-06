/**
 * TRẠNG THÁI PHIÊN CỦA BẢNG SCOPE (HM-RT-02) — cách NHÌN tấm ảnh, không phải NỘI DUNG của nó.
 *
 * VÌ SAO MỘT STORE RIÊNG: cùng lý do với `useCanhBaoClipStore`. Nó KHÔNG vào undo (Cmd+Z không lùi
 * một cú đặt điểm đo), KHÔNG vào preset, KHÔNG vào `toPlainParams`, KHÔNG gửi sang engine ⇒ bản
 * xuất không bao giờ mang nó — đúng THEO CẤU TRÚC, không theo lời hứa.
 *
 * Mặc định ĐÓNG và KHÔNG lưu qua phiên: bảng đóng = 0 lượt đọc pixel (gate `check:retouch:scope`).
 * Đổi ảnh thì điểm đo GIỮ NGUYÊN chỗ (tỉ lệ 0…1): so da cả album là đặt điểm lên má một lần, lướt
 * từng tấm, kéo điểm theo nếu mặt dời chỗ — giống bộ điểm đo khoá của RawTherapee.
 *
 * `soNguoiDo`: số bảng scope ĐANG MOUNT và mở (đếm, không cờ, để StrictMode mount–tháo–mount vẫn về
 * đúng 1). Lớp điểm đo trên khung xem chỉ hiện khi có người đo — rời tab Màu là dấu biến theo, vì
 * không còn ai đọc số của chúng.
 *
 * `moCut` (SCOPE-FC): bảng scope của KHUNG XEM FAST CUT — cờ RIÊNG, không dùng chung `mo` của
 * tab Màu: hai bảng nằm ở hai workspace, mở bên này không được bắt bên kia mở theo (và tốn lượt đọc
 * theo). `kieu` thì DÙNG CHUNG — chọn «Độ sáng» ở Retouch rồi sang Fast Cut vẫn là «Độ sáng». Bảng Fast Cut
 * không có điểm đo (`Scopes diemDo={false}`) nên không bao giờ gọi `vao`/`ra` và không đụng `diem`.
 */
import { create } from 'zustand';

import { TOI_DA_DIEM, type DiemDo, type KieuScope } from '../lib/scope';

export interface ScopeState {
  /** Bảng scope đang mở (nút trên ô histogram). */
  mo: boolean;
  /** Bảng scope của khung xem Fast Cut đang mở (nút trên hàng công cụ khung xem). Phiên, không lưu. */
  moCut: boolean;
  kieu: KieuScope;
  diem: DiemDo[];
  /** Đang chờ một cú bấm trên khung xem để đặt điểm đo mới. */
  dangThem: boolean;
  soNguoiDo: number;

  datMo(mo: boolean): void;
  datMoCut(mo: boolean): void;
  datKieu(kieu: KieuScope): void;
  datDangThem(bat: boolean): void;
  /** Thêm điểm ở toạ độ 0…1; đủ `TOI_DA_DIEM` thì bỏ qua. Luôn tắt chế độ thêm. */
  themDiem(x: number, y: number): void;
  doiDiem(id: number, x: number, y: number): void;
  xoaDiem(id: number): void;
  xoaHetDiem(): void;
  /** Bảng scope mount (mở) gọi `vao`, tháo gọi `ra`. */
  vao(): void;
  ra(): void;
}

const kep01 = (v: number): number => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0.5);

export const useScopeStore = create<ScopeState>((set, get) => ({
  mo: false,
  moCut: false,
  kieu: 'hs',
  diem: [],
  dangThem: false,
  soNguoiDo: 0,

  datMo(mo) {
    if (get().mo === mo) return;
    set(mo ? { mo } : { mo, dangThem: false });
  },
  datMoCut(moCut) {
    if (get().moCut !== moCut) set({ moCut });
  },
  datKieu(kieu) {
    if (get().kieu !== kieu) set({ kieu });
  },
  datDangThem(bat) {
    const duoc = bat && get().diem.length < TOI_DA_DIEM;
    if (get().dangThem !== duoc) set({ dangThem: duoc });
  },
  themDiem(x, y) {
    const { diem } = get();
    if (diem.length >= TOI_DA_DIEM) {
      set({ dangThem: false });
      return;
    }
    /* Số hiệu = số nhỏ nhất CHƯA dùng (1…4): xoá điểm 2 rồi thêm lại thì điểm mới là 2, nhãn trên
       ảnh và hàng trong bảng không nhảy số. */
    let id = 1;
    while (diem.some((d) => d.id === id)) id += 1;
    set({ diem: [...diem, { id, x: kep01(x), y: kep01(y) }].sort((a, b) => a.id - b.id), dangThem: false });
  },
  doiDiem(id, x, y) {
    const nx = kep01(x);
    const ny = kep01(y);
    const { diem } = get();
    const cu = diem.find((d) => d.id === id);
    if (!cu || (cu.x === nx && cu.y === ny)) return;
    set({ diem: diem.map((d) => (d.id === id ? { id, x: nx, y: ny } : d)) });
  },
  xoaDiem(id) {
    const { diem } = get();
    if (diem.some((d) => d.id === id)) set({ diem: diem.filter((d) => d.id !== id) });
  },
  xoaHetDiem() {
    if (get().diem.length || get().dangThem) set({ diem: [], dangThem: false });
  },
  vao() {
    set({ soNguoiDo: get().soNguoiDo + 1 });
  },
  ra() {
    const n = Math.max(0, get().soNguoiDo - 1);
    set(n === 0 ? { soNguoiDo: 0, dangThem: false } : { soNguoiDo: n });
  },
}));
