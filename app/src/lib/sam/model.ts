/**
 * DANH SÁCH TRẮNG TRỌNG SỐ CHỌN VÙNG — phần THUẦN, chạy được ở mọi nơi (04/09 chiều).
 *
 * VÌ SAO TÁCH KHỎI `cuaChonVung.ts`: cùng ranh giới mà `lib/yolox/model.ts` và `lib/esrgan/model.ts`
 * đã dựng — file này KHÔNG được `import '@tauri-apps/api/core'` ở tầng module, vì các bộ kiểm
 * (`check:*` chạy bằng `tsx`/jsdom) nạp thẳng nó. Một dòng import Tauri ở đây là bộ kiểm không nạp
 * nổi file nữa.
 *
 * ⚠️ BẢNG NÀY KHÔNG PHẢI NGUỒN SỰ THẬT CỦA URL/HASH. URL và SHA-256 ghim CỨNG ở tầng Rust
 * (`src-tauri/src/sam.rs`) và webview không truyền chúng vào — như vậy giao diện không thể biến bộ
 * tải model thành một lệnh tải file tuỳ ý với quyền của app. Ở đây chỉ có những gì MÀN HÌNH cần
 * đọc: tên và khổ.
 *
 * ⚠️ BỐN FILE, VÀ TÊN KHÔNG ĐỔI ĐƯỢC. `.onnx_data` là *external data* của ONNX — tên nó nằm cứng
 * bên trong `.onnx`, nên đừng «dọn cho gọn» thành hai dòng: thiếu một nửa thì ORT nạp xong đồ thị
 * rồi chết vì không thấy trọng số.
 */

/** Kho mặc định — PHẢI trùng TỪNG KÝ TỰ `KHO_CHUNG` ở `sam.rs` và `engine/retouch/segment_anything.py`. */
export const KHO_CHUNG = '/Users/Shared/AI_LIBRARY/SKY_Engine/SAM2';

export interface TrongSoSam {
  readonly ten: string;
  readonly byte: number;
}

/** Bốn file — hai cặp `(đồ thị, trọng số ngoài)`. Thứ tự trùng bảng `TRONG_SO` bên Rust. */
export const DANH_SACH_TRANG: readonly TrongSoSam[] = [
  { ten: 'vision_encoder.onnx', byte: 354_238 },
  { ten: 'vision_encoder.onnx_data', byte: 134_084_864 },
  { ten: 'prompt_encoder_mask_decoder.onnx', byte: 213_114 },
  { ten: 'prompt_encoder_mask_decoder.onnx_data', byte: 20_958_208 },
];

export function tongByte(): number {
  return DANH_SACH_TRANG.reduce((t, m) => t + m.byte, 0);
}

/**
 * Giấy phép, hiện trên hộp xác nhận tải. Chuỗi này là một LỜI KHAI, không phải trang trí — và nó
 * cố ý dài hơn một chữ «Apache-2.0» trơn: trọng số gốc SAM 2.1 của Meta là Apache-2.0, còn bản
 * xuất ONNX dùng ở đây là của `onnx-community` và thẻ model của họ không khai giấy phép riêng.
 * Làm tròn hai câu ấy thành một là đúng loại nói dối im lặng mà sổ đăng ký engine được dựng lên
 * để chặn.
 */
export const GIAY_PHEP = 'Apache-2.0 (SAM 2.1 · bản xuất ONNX không khai riêng)';
