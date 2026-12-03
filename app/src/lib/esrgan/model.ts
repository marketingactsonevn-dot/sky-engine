/**
 * DANH SÁCH TRẮNG TRỌNG SỐ PHÓNG TO AI — phần THUẦN, chạy được ở mọi nơi (04/09).
 *
 * VÌ SAO TÁCH KHỎI `cuaNangAnh.ts`: cùng ranh giới mà `lib/sdcpp/model.ts` đã dựng — file này
 * KHÔNG được `import '@tauri-apps/api/core'` ở tầng module, vì các bộ kiểm (`check:*` chạy bằng
 * `tsx`/jsdom) nạp thẳng nó. Một dòng import Tauri ở đây là bộ kiểm không nạp nổi file nữa.
 *
 * ⚠️ BẢNG NÀY KHÔNG PHẢI NGUỒN SỰ THẬT CỦA URL/HASH. URL và SHA-256 ghim CỨNG ở tầng Rust
 * (`src-tauri/src/esrgan.rs`) và webview không truyền chúng vào — như vậy giao diện không thể
 * biến bộ tải model thành một lệnh tải file tuỳ ý với quyền của app. Ở đây chỉ có những gì MÀN
 * HÌNH cần đọc: tên, khổ, tỉ lệ mà file ấy mở khoá.
 */

/** Kho mặc định — PHẢI trùng TỪNG KÝ TỰ `KHO_CHUNG` ở `esrgan.rs` và `retouch/upscale.py`. */
export const KHO_CHUNG = '/Users/Shared/AI_LIBRARY/SKY_Engine/ESRGAN';

export interface TrongSoEsrgan {
  readonly ten: string;
  readonly tyLe: 2 | 4;
  readonly byte: number;
}


export const DANH_SACH_TRANG: readonly TrongSoEsrgan[] = [
  { ten: 'real_esrgan_x2.onnx', tyLe: 2, byte: 67_073_434 },
  { ten: 'real_esrgan_x4.onnx', tyLe: 4, byte: 67_051_616 },
];

export function tongByte(): number {
  return DANH_SACH_TRANG.reduce((t, m) => t + m.byte, 0);
}

/** Tỉ lệ hợp lệ, tăng dần — hộp thoại Xuất vẽ nút theo đúng thứ tự này. */
export const TY_LE_HOP_LE = [2, 4] as const;
export type TyLePhongTo = (typeof TY_LE_HOP_LE)[number];
