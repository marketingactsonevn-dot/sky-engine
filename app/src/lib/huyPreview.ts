/**
 * HM-KT-06 — LUẬT «khi nào bảo engine cắt lượt `/preview` đang tính ở ranh bước».
 *
 * Trước HM-KT-06, «huỷ» trong bộ điều phối chỉ là KHÔNG VẼ: `AbortController` đóng socket, Python tính hết khung
 * (doc đầu `usePreviewScheduler.ts`). Khung lỗi thời ấy GIỮ khoá phiên, nên khung xếp sau nó — cú buông tay, lượt
 * nhường việc nền — chờ trọn phần còn lại của nó: đo `engine/bench/do_khe_buoc.py` (1600 px, ảnh studio, công thức
 * đầy đủ) kỳ vọng lời 58–620 ms mỗi lần ở sáu nhóm, gần 0 ở Bóp mặt (một khối warp chiếm 95 % khung) và Cắt ảnh.
 *
 * MỘT NGUỒN cho cả hai ca cắt — thuần, không import, `check:preview:huy` gọi thẳng:
 *   'nen' — lượt NỀN (prefetch · làm ấm · B′) nhường chỗ cho khung của người dùng. Luật cũ (18/09) đã `abort('nen')`
 *           ở đúng ca này; nay thêm lệnh cắt phía engine (B′ cùng phiên ⇒ khung chốt từng chờ B′ tính xong).
 *   'keo' — khung KÉO nét (chưa chốt) đang bay, KHUNG CHỐT vừa xếp sau nó: không ai cần khung kéo nữa.
 *   null  — để lượt đang bay tính xong (đường cũ).
 *
 * VÌ SAO KHÔNG cắt khung kéo khi một khung KÉO khác xếp sau (đặc tả gợi ý «quá 0,5 × RTT»): giữa cú kéo, khung đã tính
 * xong VẪN ĐƯỢC VẼ (thế hệ cấp lúc dispatch — doc `PreviewJob.gen`), đó là ~2 khung/s người dùng nhìn thấy. Cắt nó
 * vì một nấc kéo mới là đói khung: kéo liên tục thì không khung nào kịp về. Chỉ lúc CHỐT mới không ai cần khung giữa.
 * Lượt hỏi LaMa (`lamaPoll`) không bị cắt — nó chỉ là «xong chưa». Khung kéo xin khổ tương tác (`tuongTac`) VẪN
 * thuộc ca 'keo': engine rơi về khung nét khi chưa có neo (lượt ấy ghi sổ, cắt được); khung tạm thật (~50 ms) không
 * ghi sổ nên lệnh cắt trả 0 — vô hại.
 */

/** Cờ engine ở `/health.features` — vắng thì app KHÔNG gửi `theHe` lẫn `/preview-huy` (engine cũ trả 404). */
export const PREVIEW_HUY_FEATURE = 'previewHuy';

/** Phần của một job `/preview` mà luật cần (khớp các trường cùng tên của `PreviewJob`). */
export interface LuotPreview {
  background: boolean;
  slot: 'before' | 'after';
  lamaPoll?: boolean;
  chot?: boolean;
}

export type CachHuy = 'nen' | 'keo' | null;

/** Job `moi` vừa xếp vào ô chờ trong lúc `dangBay` còn bay — cắt `dangBay` theo cách nào (null = không cắt). */
export function cachHuyKhiXepHang(dangBay: LuotPreview, moi: LuotPreview): CachHuy {
  if (moi.background || moi.lamaPoll) return null;
  if (dangBay.background) return 'nen';
  if (moi.chot && !dangBay.chot && !dangBay.lamaPoll && dangBay.slot === 'after') return 'keo';
  return null;
}
