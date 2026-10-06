/**
 * DANH SÁCH TRẮNG TRỌNG SỐ PHỤC HỒI CHI TIẾT — phần THUẦN, chạy được ở mọi nơi (04/09).
 *
 * VÌ SAO TÁCH KHỎI `cuaPhucHoi.ts`: cùng ranh giới mà `lib/esrgan/model.ts` và `lib/depth/model.ts`
 * đã dựng — file này KHÔNG được `import '@tauri-apps/api/core'` ở tầng module, vì các bộ kiểm
 * (`check:*` chạy bằng `tsx`/jsdom) nạp thẳng nó. Một dòng import Tauri ở đây là bộ kiểm không nạp
 * nổi file nữa.
 *
 * ⚠️ BẢNG NÀY KHÔNG PHẢI NGUỒN SỰ THẬT CỦA URL/HASH. URL và SHA-256 ghim CỨNG ở tầng Rust
 * (`src-tauri/src/facerestore.rs`) và webview không truyền chúng vào — như vậy giao diện không thể
 * biến bộ tải model thành một lệnh tải file tuỳ ý với quyền của app. Ở đây chỉ có những gì MÀN
 * HÌNH cần đọc: tên và khổ.
 */

/**
 * Kho mặc định — PHẢI trùng TỪNG KÝ TỰ `KHO_CHUNG` ở `facerestore.rs` và
 * `engine/retouch/face_restore.py`. Lệch một ký tự thì màn hình báo «đã có model» còn engine đi
 * tìm ở thư mục khác, và triệu chứng duy nhất là một câu lỗi sau khi lô xuất đã chạy.
 */
export const KHO_CHUNG = '/Users/Shared/AI_LIBRARY/SKY_Engine/FaceRestore';

export interface TrongSoFaceRestore {
  readonly ten: string;
  readonly byte: number;
}

/**
 * MỘT file, và nó phải mãi là một — vì lý do GIẤY TỜ, không phải vì tiện. Ba model phục hồi mặt
 * nổi tiếng hơn đều KHÔNG dùng thương mại được: CodeFormer (S-Lab License 1.0, cấm thẳng),
 * GFPGAN (Apache-2.0 «trừ» StyleGAN2 của NVIDIA và DFDNet CC-BY-NC — mà bộ giải mã của nó CHÍNH
 * LÀ StyleGAN2), GPEN (không có file LICENSE nào). RestoreFormer là Apache-2.0 sạch.
 * Một `#[test]` ở `facerestore.rs` canh điều này ở tầng Rust; đây chỉ là vế nhìn thấy được của nó.
 */
export const DANH_SACH_TRANG: readonly TrongSoFaceRestore[] = [
  { ten: 'restoreformer.onnx', byte: 292_022_041 },
];

export function tongByte(): number {
  return DANH_SACH_TRANG.reduce((t, m) => t + m.byte, 0);
}

/**
 * Giấy phép hiện trong hộp xác nhận tải. Ghi ở tầng THUẦN chứ không gõ tay trong thẻ: cùng lệ
 * `lib/depth/model.ts` — chuỗi này là một lời khai pháp lý, và nó phải có đúng một chỗ để sửa.
 */
export const GIAY_PHEP = 'Apache-2.0';
