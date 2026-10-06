/**
 * TÌM KHO LUT — MỘT NƠI DUY NHẤT TRẢ LỜI «`vendor/luts` NẰM ĐÂU» CHO TẦNG BUILD.
 *
 * ==========================================================================================
 * VÌ SAO CÓ FILE NÀY
 * ==========================================================================================
 * `src/lib/lutLibrary.ts` từng mang một đường TUYỆT ĐỐI gõ tay của máy dev:
 *
 *     const DEFAULT_ROOT = '/Users/<tên người này>/…/App Retouch Engine/vendor/luts';
 *
 * Chú thích ngay bên trên nó TỰ KỂ rằng đường cũ (trước khi repo dời về «Code App/App Retouch
 * Engine») đã làm **CẢ TAB LUT chết im lặng**: engine không mở được `.cube` → `cube_for()` nuốt
 * `OSError` → `apply_cube()` trả lại ảnh y nguyên → người dùng bấm một LUT và KHÔNG có gì xảy ra.
 * Sửa lần ấy là gõ lại đường mới. Tức là cùng một cái bẫy được lên cò lại, chờ lần dời chỗ sau.
 *
 * Nay tầng build TỰ ĐI TÌM. Không ai gõ đường nữa, nên không ai gõ sai được nữa.
 *
 * ==========================================================================================
 * VÌ SAO ĐI NGƯỢC LÊN CHỨ KHÔNG PHẢI `'../vendor/luts'`
 * ==========================================================================================
 * Một đường tương đối cố định (`new URL('../vendor/luts', import.meta.url)`) cũng bỏ được chuỗi
 * tuyệt đối, nhưng nó ghim CHIỀU SÂU: hôm nào `vite.config.ts` được gọi từ chỗ khác, hoặc gate
 * gọi hàm này từ `scripts/retouch/`, con số dấu `..` lại phải đếm lại bằng tay — cùng một loại
 * lỗi, chỉ nhỏ hơn. Đi ngược lên tới khi THẤY thư mục có thật thì chiều sâu không còn là dữ kiện
 * ai phải nhớ.
 *
 * Đây đúng khuôn `engine_dir()` (`src-tauri/src/lib.rs`) và `_lut_root()`
 * (`engine/server/service.py`) đang dùng: liệt kê ứng viên, và CHỈ nhận cái nào tồn tại thật.
 */
import { statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

/**
 * `d` có phải một thư mục có thật không — `statSync` ném khi không có, và «không có» là câu trả lời hợp lệ.
 * @param {string} d
 * @returns {boolean}
 */
function laThuMuc(d) {
  try {
    return statSync(d).isDirectory();
  } catch {
    return false;
  }
}

/**
 * Kho `.cube` gần nhất tính từ `batDau` đi NGƯỢC LÊN gốc đĩa, hoặc `null` nếu cả cây không có.
 *
 * Tách khỏi `timKhoLut` để gate hỏi được câu «không tìm thấy thì sao» mà không phải dựng một máy
 * không có repo: `null` là một trạng thái thật, và phép thử nào cũng cần một đối chứng âm.
 *
 * @param {string} batDau
 * @returns {string | null}
 */
export function timKhoLutHoacNull(batDau) {
  let d = resolve(batDau);
  for (;;) {
    const ungVien = join(d, 'vendor', 'luts');
    if (laThuMuc(ungVien)) return ungVien;
    const cha = dirname(d);
    if (cha === d) return null; // đã tới gốc đĩa
    d = cha;
  }
}

/**
 * Gốc kho LUT để nướng vào bản build, tính từ `batDau` (thường là thư mục `app/`).
 *
 * KHÔNG TÌM THẤY THÌ TRẢ CHỖ NÓ *PHẢI* NẰM — `<cha của batDau>/vendor/luts` — chứ không trả rỗng
 * và cũng không ném:
 *
 *   · Ném là một `npm run build` chết vì thiếu tư liệu màu, trong khi cả 99% phần còn lại của app
 *     không đụng tới LUT. Không đáng.
 *   · Rỗng là `lutFilePath()` nối ra `/seoul/Peach 01.cube` — một đường TRÔNG NHƯ THẬT trỏ vào
 *     gốc đĩa. Đúng loại sai lầm im lặng mà cả file này sinh ra để diệt.
 *   · Đường suy từ CHÍNH chỗ build đang đứng thì dù sai nó cũng sai theo cách đọc được: panel LUT
 *     hiện đường ấy ra dưới đáy («Library: …»), và người đọc thấy ngay repo này thiếu `vendor/`.
 *
 * Điều KHÔNG BAO GIỜ xảy ra nữa: trả về đường của một máy KHÁC.
 *
 * @param {string} batDau
 * @returns {string}
 */
export function timKhoLut(batDau) {
  return timKhoLutHoacNull(batDau) ?? resolve(batDau, '..', 'vendor', 'luts');
}
