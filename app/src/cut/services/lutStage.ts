/**
 * DỌN SÂN CHO FILE `.cube` — nửa duy nhất của mũi F6 phải chạm đĩa.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * VÌ SAO CÓ FILE NÀY, KHI `lutFilePath(id)` ĐÃ TRẢ ĐÚNG ĐƯỜNG DẪN
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Vì đường ấy KHÔNG đi được vào một filtergraph. Kho có `vendor/luts/seoul/After Hours 01.cube`
 * — tên có dấu cách, và mười lăm file nhóm `seoul`/`melanin` đều thế. FFmpeg unescape giá trị
 * tuỳ chọn HAI LẦN, nên escape sai số lần không làm mất cái LUT, nó làm **ffmpeg bỏ CẢ CLIP**.
 * Luật: dọn sân, không escape. Lệnh Rust `cut::stage_lut_cube` chép (hoặc liên
 * kết cứng) file sang sân tạm dưới tên `lut_<số>.cube` — chỉ chữ, số và gạch dưới.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * KHÔNG SÂN TẠM MỚI, KHÔNG NGƯỜI DỌN MỚI
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * File `.cube` đã dọn nằm trong SÂN TẠM CỦA NHÓM GỘP (`stage_merge_dir`), thứ đã có người dọn
 * sau mỗi lô (`clear_staged_merges`, `engine/native.ts`) và một lần nữa lúc app thoát
 * (`lib.rs`). Đây là đúng lời khuyên mà `NativeEngine.ngheThuTieng` viết ra khi nó từ chối đẻ
 * lệnh Rust thứ hai cho mẩu nghe thử: thêm một thư mục tạm là thêm một thứ không ai dọn.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * NHỚ THEO PHIÊN, VÌ MỘT FILE `.cube` SEOUL NẶNG 885 KB
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Một lô 17 clip cùng ăn `seoul/Peach 01` mà chép 17 lần là 15 MB ổ đĩa và 17 lượt I/O cho một
 * file y hệt nhau. `SO_DA_DON` nhớ id → đường đã dọn trong PHIÊN NÀY.
 *
 * Sổ ấy bị XOÁ cùng lúc với sân tạm (`quenSanLut`), và điều đó là BẮT BUỘC chứ không phải dọn
 * dẹp cho gọn: `clear_staged_merges` xoá cả thư mục, nên một sổ còn nhớ đường cũ sau lượt dọn sẽ
 * trả về một đường KHÔNG CÒN FILE — và `lut3d=file=<hư không>` giết cả clip. Người gọi
 * `clear_staged_merges` phải gọi hàm này cùng lượt; gate `check:cut:lut` phép 5 canh đúng cặp ấy.
 */

/** id LUT → đường `.cube` đã dọn sân, trong phiên này. Xem khối cuối chú thích đầu file. */
const SO_DA_DON = new Map<string, string>();

/**
 * Chép một `.cube` sang sân tạm và trả về đường AN TOÀN của nó.
 *
 * Ném khi không dọn được (thiếu file trong kho, không phải bản Tauri, id lạ). Người gọi —
 * `stagePlanLuts` — bắt và biến thành một câu trên hàng của clip, chứ không để cả lô đỏ vì một
 * clip: mất màu một clip thì nhìn là thấy, mất cả lô render thì mất cả buổi.
 */
export async function donSanLut(id: string): Promise<string> {
  const daCo = SO_DA_DON.get(id);
  if (daCo) return daCo;

  const { invoke } = await import(/* @vite-ignore */ '@tauri-apps/api/core');
  const duong = await invoke<string>('stage_lut_cube', { id });
  SO_DA_DON.set(id, duong);
  return duong;
}

/**
 * Quên mọi đường đã dọn. GỌI CÙNG LƯỢT với `clear_staged_merges`, không sớm hơn, không muộn hơn.
 *
 * Xem khối «NHỚ THEO PHIÊN» đầu file: sổ sống lâu hơn thư mục là một đường dẫn trỏ vào file đã bị
 * xoá, và đó là ca duy nhất mũi này có thể giết cả clip sau khi đã làm đúng mọi thứ khác.
 */
export function quenSanLut(): void {
  SO_DA_DON.clear();
}

