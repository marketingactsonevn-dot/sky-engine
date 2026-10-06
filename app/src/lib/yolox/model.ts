/**
 * DANH SÁCH TRẮNG TRỌNG SỐ DÒ VẬT THỂ — phần THUẦN, chạy được ở mọi nơi (04/09).
 *
 * VÌ SAO TÁCH KHỎI `cuaDoVatThe.ts`: cùng ranh giới mà `lib/sdcpp/model.ts` và
 * `lib/esrgan/model.ts` đã dựng — file này KHÔNG được `import '@tauri-apps/api/core'` ở tầng
 * module, vì các bộ kiểm (`check:*` chạy bằng `tsx`/jsdom) nạp thẳng nó. Một dòng import Tauri ở
 * đây là bộ kiểm không nạp nổi file nữa.
 *
 * ⚠️ BẢNG NÀY KHÔNG PHẢI NGUỒN SỰ THẬT CỦA URL/HASH. URL và SHA-256 ghim CỨNG ở tầng Rust
 * (`src-tauri/src/yolox.rs`) và webview không truyền chúng vào — như vậy giao diện không thể biến
 * bộ tải model thành một lệnh tải file tuỳ ý với quyền của app. Ở đây chỉ có những gì MÀN HÌNH
 * cần đọc: tên và khổ.
 *
 * ⚠️ GIẤY PHÉP LÀ LÝ DO MODEL NÀY TÊN LÀ **YOLOX** CHỨ KHÔNG PHẢI «YOLO». YOLOv8/v11 của
 * Ultralytics là AGPL-3.0 — cấm cửa với một app đóng gói bán ra. YOLOX của Megvii là Apache-2.0
 * cho cả mã lẫn trọng số. Đừng rút gọn nhãn trên màn hình thành «YOLO»: người đọc sẽ tưởng app
 * đang dính AGPL, và đó là một hiểu nhầm đắt.
 */

/** Kho mặc định — PHẢI trùng TỪNG KÝ TỰ `KHO_CHUNG` ở `yolox.rs` và `retouch/detect.py`. */
export const KHO_CHUNG = '/Users/Shared/AI_LIBRARY/SKY_Engine/YOLOX';

export interface TrongSoYolox {
  readonly ten: string;
  readonly byte: number;
}

/** MỘT file — lý do ở khối «CHỈ MỘT FILE» của `engine/retouch/detect.py`. */
export const DANH_SACH_TRANG: readonly TrongSoYolox[] = [
  { ten: 'yolox_s.onnx', byte: 35_858_002 },
];

export function tongByte(): number {
  return DANH_SACH_TRANG.reduce((t, m) => t + m.byte, 0);
}

/** Giấy phép, hiện trên hộp xác nhận tải. Chuỗi này là một lời khai, không phải trang trí. */
export const GIAY_PHEP = 'Apache-2.0';
