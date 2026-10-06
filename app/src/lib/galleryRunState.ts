/**
 * SỔ «LÔ GALLERY ĐANG CHẠY» — cấp module, một người ghi (mục 8, phiên 3).
 *
 * ================================================================================================
 * VÌ SAO TÁCH RA MỘT FILE RIÊNG THAY VÌ ĐỂ TRONG `galleryXuat.ts`
 * ================================================================================================
 * `store/useStore.ts` phải hỏi được «có lô gallery nào đang chạy không» ngay tại cửa `startExport`
 * (xem lý do ở `dangChayGallery` dưới). Nhưng `galleryXuat.ts` import `designRender.ts`, mà
 * `designRender.ts` import chính `useStore` — nối thêm một cạnh `useStore → galleryXuat` là đóng
 * một VÒNG import. Vòng import trong ESM không nổ ngay; nó nổ vào ngày ai đó thêm một lệnh chạy ở
 * thân module, và lúc ấy triệu chứng là «màn trắng, không lỗi».
 *
 * File này CỐ Ý chỉ import những thứ không dẫn ngược về store (`gallery.ts` → `exportName`,
 * `i18n`). Đó là toàn bộ lý do nó tồn tại, và là lý do đừng thêm import nào khác vào đây.
 *
 * NGOẠI LỆ DUY NHẤT, có cân nhắc (mũi Y, 23/08): `exportRunState.ts`. Nó KHÔNG import tĩnh thứ
 * gì (lời gọi Tauri của nó là `await import()` trong thân hàm), nên cạnh mới này không thể dẫn
 * ngược về store — luật trên vẫn nguyên vẹn. Thêm cạnh ấy để làm gì: xem `datDangChayGallery`.
 *
 * Cùng khuôn với `lib/exportRunState.ts`: một cờ cấp module đọc bằng HÀM tại thời điểm bấm, không
 * phải một selector — chỗ hỏi là một handler, không phải một component đang render.
 */

import { setGalleryRunning } from './exportRunState';
import type { GalleryDoc } from './gallery';

export interface TienDoGallery {
  /**
   * `'chuan-bi'` = đang dựng watermark / gửi job (chưa ảnh nào ra) · `'dang-chay'` = engine đang
   * nghiền · `'ghi-trang'` = đang ghi index.html · `'xong'` · `'loi'` · `'huy'`.
   */
  pha: 'chuan-bi' | 'dang-chay' | 'ghi-trang' | 'xong' | 'loi' | 'huy';
  done: number;
  total: number;
  /** Câu lỗi đã dịch, hoặc `null`. Ở pha `'xong'` nó có thể vẫn có mặt: xem `xuatGallery`. */
  loi: string | null;
  /** Thư mục gallery — biết sớm, để nút «Mở thư mục» dùng được cả khi lô hỏng giữa chừng. */
  thuMuc: string;
  doc: GalleryDoc | null;
  /** Tên ảnh engine đã bỏ qua. Đếm được thì phải nói ra (§K6). */
  boQua: string[];
}

const TRONG: TienDoGallery = {
  pha: 'xong',
  done: 0,
  total: 0,
  loi: null,
  thuMuc: '',
  doc: null,
  boQua: [],
};

let tienDo: TienDoGallery | null = null;
let dangChay = false;
const nguoiNghe = new Set<() => void>();

/** CHỈ `galleryXuat.ts` gọi — luật một-người-ghi, gương của `setDialogExportRunning`. */
export function baoTienDoGallery(patch: Partial<TienDoGallery>): void {
  tienDo = { ...(tienDo ?? TRONG), ...patch };
  for (const fn of nguoiNghe) fn();
}

/**
 * CHỈ `galleryXuat.ts` gọi. Cờ kẹt `true` sau khi lô đã chết là nút Xuất khoá vĩnh viễn — người
 * ghi phải đặt nó trong `finally`, không phải sau `await` cuối.
 *
 * HAI SỔ, MỘT LỜI KHAI (mũi Y, 23/08): ngoài sổ nội bộ ở đây, hàm này còn báo tiếp cho
 * `exportRunState.setGalleryRunning` — cửa duy nhất đưa «app đang bận» xuống Rust
 * (`set_engine_busy` → `UiBusy` → `dang_ban`). Không có lời khai đó thì ⌘Q hay nút đỏ giữa lô
 * gallery giết engine không một câu hỏi, để lại thư mục không có `index.html`.
 *
 * VÌ SAO GỌI TỪ ĐÂY chứ không để `galleryXuat` gọi cả hai: `galleryXuat` bật/tắt cờ ở hai chỗ
 * (đầu lô và `finally`) — hai lời gọi song song ở hai chỗ là chỗ để quên một nửa, và nửa bị quên
 * là một cờ kẹt bên Rust, tức app hỏi «đang có việc chạy dở» mãi mãi. Một người ghi mỗi tầng.
 */
export function datDangChayGallery(v: boolean): void {
  dangChay = v;
  setGalleryRunning(v);
}

/**
 * «Có lô gallery nào đang chạy không».
 *
 * `useStore.startExport` đọc hàm này vì hàng đợi retouch của engine chỉ có MỘT luồng: lô thứ hai
 * không chạy song song mà XẾP HÀNG — và giữa hai lô, `Jobs._sweep_design` XOÁ thư mục lớp design.
 * Lô đang chờ mà mang `designTheoKenh` (gallery có watermark) sẽ đi tìm những file vừa bị lô trước
 * dọn sạch. Chốt ở cửa vào rẻ hơn nhiều so với một lô 300 ảnh hỏng ở tấm thứ 40.
 */
export function dangChayGallery(): boolean {
  return dangChay;
}

/** Cho `useSyncExternalStore` của hộp thoại — trả hàm huỷ đăng ký. */
export function theoDoiGallery(fn: () => void): () => void {
  nguoiNghe.add(fn);
  return () => {
    nguoiNghe.delete(fn);
  };
}

/** Ảnh chụp hiện tại. `null` = chưa có lô nào trong phiên này. */
export function tienDoGallery(): TienDoGallery | null {
  return tienDo;
}

/** Bỏ ảnh chụp cuối (đóng bảng kết quả). Lô ĐANG chạy thì không xoá — sổ phải sống lâu hơn hộp. */
export function quenTienDoGallery(): void {
  if (dangChay) return;
  tienDo = null;
  for (const fn of nguoiNghe) fn();
}
