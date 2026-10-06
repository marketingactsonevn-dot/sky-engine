/**
 * DANH SÁCH TRẮNG MODEL CHIỀU SÂU — phần THUẦN, chạy được ở mọi nơi (04/09).
 *
 * VÌ SAO TÁCH KHỎI `cuaAnhSang.ts`: cùng ranh giới mà `lib/esrgan/model.ts` đã dựng — file này
 * KHÔNG được `import '@tauri-apps/api/core'` ở tầng module, vì các bộ kiểm (`check:*` chạy bằng
 * `tsx`/jsdom) nạp thẳng nó. Một dòng import Tauri ở đây là bộ kiểm không nạp nổi file nữa.
 *
 * ⚠️ BẢNG NÀY KHÔNG PHẢI NGUỒN SỰ THẬT CỦA URL/HASH. URL và SHA-256 ghim CỨNG ở tầng Rust
 * (`src-tauri/src/depth.rs`) và webview không truyền chúng vào — như vậy giao diện không thể
 * biến bộ tải model thành một lệnh tải file tuỳ ý với quyền của app. Ở đây chỉ có những gì MÀN
 * HÌNH cần đọc: tên và khổ.
 */

/** Kho mặc định — PHẢI trùng TỪNG KÝ TỰ `KHO_CHUNG` ở `depth.rs` và `retouch/relight.py`. */
export const KHO_CHUNG = '/Users/Shared/AI_LIBRARY/SKY_Engine/DEPTH';

export interface TrongSoDepth {
  readonly ten: string;
  readonly byte: number;
}

/**
 * MỘT file, và nó phải mãi là một: bản **Small** là bản duy nhất của họ Depth Anything V2 mang
 * giấy phép Apache-2.0. Base và Large là CC-BY-NC — cấm thương mại. Một `#[test]` ở `depth.rs`
 * canh đúng điều này ở tầng Rust; ở đây chỉ ghi lại để người đọc màn hình biết vì sao không có
 * lựa chọn «bản nét hơn».
 */
export const DANH_SACH_TRANG: readonly TrongSoDepth[] = [
  { ten: 'depth_anything_v2_vits.onnx', byte: 99_060_839 },
];

export function tongByte(): number {
  return DANH_SACH_TRANG.reduce((t, m) => t + m.byte, 0);
}

/**
 * Giấy phép hiện trong hộp xác nhận tải. Ghi ở tầng THUẦN chứ không gõ tay trong thẻ: cùng lệ
 * `lib/yolox/model.ts` — chuỗi này là một lời khai pháp lý, và nó phải có đúng một chỗ để sửa.
 */
export const GIAY_PHEP = 'Apache-2.0';
