/**
 * MỘT TAY CHUNG DỰNG VITE DEV CHO MỌI BÀN ĐO — thay ba lần `spawn('npx', ['vite', …])` chép tay.
 *
 * ============================================================================================
 * CON BUG ĐÃ DỰNG LẠI ĐƯỢC (12/09, mũi L) — VITE TỰ NẠP LẠI TRANG GIỮA LÚC ĐANG ĐO
 * ============================================================================================
 * `check:retouch:crop:that` đỏ với `TypeError: Cannot read properties of undefined (reading
 * 'result')` ở `chrome/chay-ban-can.mjs:215`. Chạy người lái trực tiếp với `DO_CHROME_ON=1` in ra
 * nguyên văn thủ phạm:
 *
 *     san sang — goi `await BC.chay()`
 *     3:58:10 AM [vite] (client) page reload scripts/minimax/verify-layout.ts
 *     [CDP] {"id":7,"error":{"code":-32000,"message":"Inspected target navigated or closed"}}
 *
 * Tức: một người khác LƯU MỘT FILE trong kho, cái canh file của vite thấy, vite bắt trang NẠP
 * LẠI, và mục tiêu CDP mà bàn đo đang gọi `Runtime.evaluate` lên đó biến mất giữa chừng. Bảng đo
 * chết trước khi có một con số nào. Không phải lỗi của app; không phải một phép sai.
 *
 * VÌ SAO ĐÂY LÀ LỖI KIẾN TRÚC, KHÔNG PHẢI XUI: một bàn đo mà BẤT KỲ cú lưu file nào trong kho
 * cũng giật đổ được thì nó không đo được gì chắc chắn — ngày thường nó xanh vì không ai gõ phím
 * đúng lúc ấy, chứ không vì mã đúng. Cổng cha chạy hàng chục phút trong khi Boss vẫn đang làm việc
 * trên cùng cái máy ấy. Bàn đo phải MÙ với mọi thay đổi file: nó đo
 * cái cây đang có trên đĩa lúc nó khởi động, hết.
 *
 * Nên ở đây: `hmr: false` (không có kênh nạp nóng) + `watch: null` (không canh file luôn).
 * `run-vite.mjs` đã làm đúng thế từ trước — file này chỉ kéo ba người lái Chrome về cùng luật.
 *
 * ============================================================================================
 * BA THỨ NỮA ĐƯỢC GOM VỀ MỘT CHỖ
 * ============================================================================================
 * 1. KHÔNG CÒN TIẾN TRÌNH CON. Trước: `npx` đẻ ra `vite`, phải `detached` rồi giết theo NHÓM ở
 *    `finally` — giết hụt một lần là một tiến trình ôm cổng nằm lại trên máy sản xuất (§O). Nay
 *    vite chạy TRONG CHÍNH tiến trình người lái: `await sv.close()` là xong, không có con nào để
 *    mà rò. Bớt một cây tiến trình là bớt một cách hỏng.
 * 2. CỔNG MẠNG HỎI HỆ, không nướng cứng — xem `cong-mang.mjs`.
 * 3. A SEPARATE DEP CACHE PER PORT for EVERY driver (§C-35 of `docs/BAY-NATIVE.md`): a driver
 *    without its own `SKY_VITE_CACHE` shares `node_modules/.vite` with the open dev build and can
 *    break an unrelated gate.
 */
import { createServer } from 'vite';
import { chonCongMangRoi } from './cong-mang.mjs';

/**
 * Dựng một vite dev server CHO BÀN ĐO và trả về cổng thật cùng tay đóng.
 *
 * @param {object} o
 * @param {string} o.goc      gốc dự án (thư mục `app`) — `vite.config.ts` được tự tìm từ đây
 * @param {number} [o.congUaThich] cổng quen của gate; bận thì lấy cổng khác
 * @returns {Promise<{ cong: number, dong: () => Promise<void> }>}
 */
export async function moViteBanDo({ goc, congUaThich }) {
  /* ĐỐI CHỨNG DƯƠNG, KHÔNG PHẢI CỬA SAU. `scripts/check-ro-tien-trinh.mjs --phachoi` bật cờ này để
     DỰNG LẠI đúng con bug (canh file + nạp nóng sống lại) và chứng minh bàn đo nhìn thấy nó.
     Mặc định tắt; không một gate nào đặt cờ này. */
  const phaHoi = process.env.SKY_DO_BAT_HMR === '1';
  let loiCuoi;
  for (let lan = 0; lan < 3; lan += 1) {
    /* Hỏi lại mỗi vòng: cổng có thể bị người khác cướp mất giữa lúc dò và lúc buộc. */
    const cong = await chonCongMangRoi(lan === 0 ? congUaThich : undefined);
    try {
      const sv = await createServer({
        root: goc,
        logLevel: 'error',
        cacheDir: process.env.SKY_VITE_CACHE || `node_modules/.vite-lai-${cong}`,
        server: {
          port: cong,
          /* `strictPort` để cổng vite mở ĐÚNG bằng con số ta vừa dò — không thì nó lẳng lặng
             nhảy sang cổng khác và người lái trỏ Chrome vào một cổng trống. */
          strictPort: true,
          ...(phaHoi ? {} : { hmr: false, watch: null }),
        },
      });
      await sv.listen();
      return { cong, dong: () => sv.close() };
    } catch (e) {
      loiCuoi = e;
      if (!String(e?.message ?? e).includes('EADDRINUSE')) throw e;
    }
  }
  throw loiCuoi;
}
