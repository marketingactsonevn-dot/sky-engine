/**
 * DANH SÁCH TRẮNG TRỌNG SỐ DÒ THEO MÔ TẢ (Grounding DINO tiny) — phần THUẦN, chạy được ở mọi
 * nơi (05/09).
 *
 * VÌ SAO TÁCH KHỎI `cuaTimTheoMoTa.ts`: cùng ranh giới `lib/sam/model.ts` và `lib/yolox/model.ts`
 * đã dựng — file này KHÔNG được `import '@tauri-apps/api/core'` ở tầng module, vì các bộ kiểm
 * (`check:*` chạy bằng `tsx`/jsdom) nạp thẳng nó.
 *
 * ⚠️ BẢNG NÀY KHÔNG PHẢI NGUỒN SỰ THẬT CỦA URL/HASH. URL và SHA-256 ghim CỨNG ở tầng Rust
 * (`src-tauri/src/gdino.rs`), webview không truyền chúng vào. Ở đây chỉ có những gì MÀN HÌNH cần
 * đọc: tên và khổ.
 *
 * ⚠️ HAI FILE, và file thứ hai KHÔNG phải trọng số: `vocab.txt` là bảng chữ BERT mà engine dùng để
 * tokenize câu Đại ca gõ. Thiếu nó thì model 719 MB vô dụng — nên nó đứng trong bảng như một
 * trọng số, và thẻ chỉ báo «đã cài» khi đủ CẢ HAI.
 */

/** Kho mặc định — PHẢI trùng TỪNG KÝ TỰ `KHO_CHUNG` ở `gdino.rs` và `engine/retouch/ground.py`. */
export const KHO_CHUNG = '/Users/Shared/AI_LIBRARY/SKY_Engine/GDINO';

export interface TrongSoGdino {
  readonly ten: string;
  readonly byte: number;
}

/** Hai file — thứ tự trùng bảng `TRONG_SO` bên Rust. */
export const DANH_SACH_TRANG: readonly TrongSoGdino[] = [
  { ten: 'grounding_dino_tiny.onnx', byte: 718_761_381 },
  { ten: 'vocab.txt', byte: 231_508 },
];

export function tongByte(): number {
  return DANH_SACH_TRANG.reduce((t, m) => t + m.byte, 0);
}

/**
 * Giấy phép, hiện trên hộp xác nhận tải. Một LỜI KHAI: trọng số gốc `grounding-dino-tiny` của
 * IDEA-Research là Apache-2.0, và bản xuất ONNX của `onnx-community` KHAI cùng giấy phép trên thẻ
 * model — khác ca SAM 2.1, nên ở đây không cần vế «bản xuất không khai riêng».
 */
export const GIAY_PHEP = 'Apache-2.0';
