/**
 * CHỌN CỔNG MẠNG RỖI — một tay chung cho mọi script cổng có mở cổng mạng.
 *
 * ============================================================================================
 * WHY THIS FILE EXISTS
 * ============================================================================================
 * A hard-coded port fails whenever SOMEONE ELSE holds it — a parallel gate run, an open dev
 * build, an old process that has not released it (`check:cut:amluong` once died with
 * `EADDRINUSE 127.0.0.1:5402` inside `check:tatca` while passing alone). A gate that goes red
 * because of a neighbour is red at random, and a randomly red gate is worse than no gate
 * (§P-9 of `docs/BAY-CHUNG.md`).
 *
 * Cách chữa KHÔNG phải là đổi 5402 thành một số khác (số nào rồi cũng có ngày đụng), mà là HỎI
 * HỆ ĐIỀU HÀNH. `chonCongMangRoi(5402)` giữ 5402 khi nó rỗi — log vẫn quen mắt, chạy song song
 * vẫn tách được theo số — và chỉ khi nó bận mới xin hệ một cổng tạm. Không còn một con số cứng
 * nào có quyền làm đỏ một gate.
 *
 * DÒ BẰNG CÁCH BUỘC THẬT, KHÔNG PHẢI BẰNG `fetch`. Hỏi «cổng này có ai trả lời không» là hỏi sai
 * câu: một tiến trình ôm cổng mà không trả lời HTTP vẫn làm `listen` chết. Ở đây ta buộc thử
 * đúng cái việc sắp làm rồi nhả ra ngay.
 *
 * KHÔNG TRUYỀN `host`: Node để trống host thì buộc vào `::` (nếu máy có IPv6), tức đè cả IPv4 lẫn
 * IPv6. Dò trên `127.0.0.1` thôi là dò hụt — vite 6 nghe trên `[::1]` khi không có `--host`, và
 * nửa giờ đã mất vì đúng chỗ ấy một lần rồi (xem chú thích trong `chrome/chay-ban-can.mjs`).
 */
import { createServer } from 'node:net';

/** Cổng này có buộc được không? Buộc thật, nhả ngay. */
export function congRanh(cong) {
  return new Promise((tra) => {
    const s = createServer();
    s.once('error', () => tra(false));
    s.listen(cong, () => s.close(() => tra(true)));
  });
}

/** Xin hệ điều hành một cổng bất kỳ đang rỗi (buộc cổng 0 rồi đọc số nó phát). */
export function congBatKy() {
  return new Promise((tra, thoi) => {
    const s = createServer();
    s.once('error', thoi);
    s.listen(0, () => {
      const { port } = s.address();
      s.close(() => tra(port));
    });
  });
}

/**
 * SỔ CỔNG ĐÃ PHÁT TRONG TIẾN TRÌNH NÀY — cái bẫy mà chính bàn đo đã bắt được (12/09).
 *
 * `congBatKy()` buộc cổng 0, đọc số, rồi NHẢ ra ngay để người gọi buộc lại. Trong khoảng nhả ấy
 * cổng lại rỗi, nên hai lời gọi liền nhau được hệ phát cho CÙNG MỘT SỐ. Đúng thế đã xảy ra:
 * `verify-am-luong.ts` xin ba cổng, cổng file và cổng CDP cùng nhận 60156, Chrome mở lên thì máy
 * chủ file đã ngồi ở đấy ⇒ «Chrome không mở trang đo». Một người chọn cổng mà tự phát trùng thì
 * nó không chữa được EADDRINUSE, nó chỉ dời chỗ nổ.
 */
const daPhat = new Set();

/**
 * Trả về `uaThich` nếu nó rỗi, không thì một cổng rỗi bất kỳ. Không bao giờ trả lại một số đã
 * phát trong tiến trình này, kể cả khi lúc hỏi nó đang rỗi.
 *
 * @param {number|undefined} uaThich cổng quen thuộc của gate (để log dễ đọc, chạy song song dễ tách)
 * @returns {Promise<number>}
 */
export async function chonCongMangRoi(uaThich) {
  const n = Number(uaThich);
  if (Number.isInteger(n) && n > 0 && !daPhat.has(n) && (await congRanh(n))) {
    daPhat.add(n);
    return n;
  }
  for (let lan = 0; lan < 20; lan += 1) {
    const khac = await congBatKy();
    if (daPhat.has(khac)) continue;
    daPhat.add(khac);
    if (Number.isInteger(n) && n > 0) console.error(`  [cổng] ${n} đang bận — dùng tạm ${khac}`);
    return khac;
  }
  throw new Error('không xin được cổng mạng rỗi nào khác sau 20 lần hỏi');
}
