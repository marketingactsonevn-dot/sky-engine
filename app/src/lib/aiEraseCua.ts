/**
 * CÁC CỬA RA THẾ GIỚI CỦA LỐI XOÁ VẬT THỂ (mũi A1, 31/08) — bản THẬT.
 *
 * ==========================================================================================
 * VÌ SAO CHÚNG KHÔNG NẰM TRONG `aiErase.ts`
 * ==========================================================================================
 * `aiErase.ts` là phần **chạy được ở mọi nơi**: gọt mặt nạ, ước lượng Ô, sổ lượt, bia mộ. Gate
 * `check:ai:vedia` **nạp thẳng file ấy bằng `tsx`** và diễn từng khoảnh huỷ trên nó. Một dòng
 * `import '@tauri-apps/api/core'` hay một `fetch` ở tầng module trong đó là gate không nạp nổi
 * file — và một cửa huỷ không có gate là một cửa huỷ sẽ hỏng lần thứ năm.
 *
 * Nên ranh giới ở đây không phải gu kiến trúc, nó là điều kiện để bộ kiểm tồn tại: mọi thứ chạm
 * `fetch`/`invoke`/`URL.createObjectURL` sống ở file này, và `aiErase.ts` chỉ nhận chúng qua
 * tham số (`CuaXoa`, `CuaGhi`).
 *
 * ==========================================================================================
 * `ai_keep_result` LÀ LỆNH DUY NHẤT GHI FILE KẾT QUẢ RA ĐĨA
 * ==========================================================================================
 * Đừng thêm cái thứ hai. Hai đường ghi là hai bộ cửa chặn «không được đè ảnh gốc» phải nhớ giữ
 * đồng bộ, và cái bị quên sẽ là cái xoá mất ảnh cưới của khách. Gate `check:ai:vedia` đếm.
 */
import { preview } from './api';
import type { CuaGhi, CuaXoa } from './aiErase';

/**
 * Nạp động cửa `invoke`, đúng khuôn `lib/storage.ts`: bản chạy trong trình duyệt (dev `vite`, và
 * mọi bộ kiểm dựng cây React) không có `window.__TAURI__`, và một import TĨNH sẽ nổ ngay lúc nạp
 * module thay vì lúc bấm nút.
 *
 * ⚠️ TÊN LỆNH PHẢI GÕ THẲNG TẠI CHỖ GỌI, KHÔNG ĐI QUA MỘT BỌC `invokeTauri(cmd, …)`.
 * Phép 5 của `check-drop.mjs` — cái canh «mọi lệnh Rust mà JS ngoài `src/cut` gọi đều nằm trong
 * `generate_handler!`» — quét bằng biểu thức `invoke<…>('tên')` / `invoke('tên')`. Một bọc nhận
 * `cmd` làm THAM SỐ khiến tên lệnh biến mất khỏi tầm quét, và ba lệnh này lặng lẽ ra khỏi vòng
 * canh của gate ấy (đúng chỗ `lib/storage.ts` đang đứng ngoài hôm nay — xem chú thích `dondep::*`
 * trong `generate_handler!`). Bốn dòng dài hơn một dòng, và đổi lại là một cái lưới thật.
 */
async function nap(): Promise<typeof import('@tauri-apps/api/core')> {
  return import(/* @vite-ignore */ '@tauri-apps/api/core');
}

/** Cửa của lượt CHẠY — render, hạ cánh, bỏ, và hai cửa `blob:`. */
export const cuaThat: CuaXoa = {
  render: async (path, params, maxSize, signal) => {
    /* `skipCrop = true`: lượt vá này làm việc trên KHUNG ĐẦY ĐỦ của file gốc. Kéo khung cắt của
       ảnh vào đây thì file ghi ra đĩa là một tấm ĐÃ CẮT mang tên `_AI_01` — người dùng tưởng
       mình vừa lưu bản sạch của ảnh gốc và mất phần ngoài khung mà không ai báo.
       `draft = false`: đây là tấm sẽ thành file thật, không phải khung đang kéo. */
    const { blob } = await preview(path, params, maxSize, signal, true, false);
    return blob;
  },
  stage: async (bytes) => (await nap()).invoke<string>('ai_stage_result', { bytes: Array.from(bytes) }),
  discard: async (duong) => (await nap()).invoke<boolean>('ai_discard_result', { staged: duong }),
  taoUrl: (b) => URL.createObjectURL(b),
  thuHoiUrl: (u) => URL.revokeObjectURL(u),
};

/** Cửa của hai cái nút «Giữ bản này» / «Bỏ». */
export const cuaGhiThat: CuaGhi = {
  keep: async (duongTam, duongGoc) =>
    (await nap()).invoke<string>('ai_keep_result', { staged: duongTam, source: duongGoc }),
  discard: async (duong) => (await nap()).invoke<boolean>('ai_discard_result', { staged: duong }),
  thuHoiUrl: (u) => URL.revokeObjectURL(u),
};

/* KHÔNG có `donSanTam()` ở đây, và đó là chủ ý: dọn sân tạm lúc thoát app đi thẳng qua
   `aive::clear_in` trong hook `RunEvent::Exit` bên `lib.rs`. Một cửa JS mà không màn hình nào
   bấm chỉ làm cái lưới `check-drop` đếm thêm một dòng chết. */
