/**
 * DỰ BÁO THỜI GIAN CỦA NÚT "XOÁ BẰNG AI" — hỏi ENGINE, không chép số vào giao diện.
 *
 * ==========================================================================================
 * VÌ SAO KHÔNG ĐỂ HAI HẰNG SỐ TRONG PANEL
 * ==========================================================================================
 * `PortraitPanel` từng ghi thẳng `AI_TYPICAL_MS = 2082` và `AI_LOAD_MS = 2721` kèm câu chú thích
 * *"Con số dự báo lấy từ `healing.cost_estimate()` bên engine, không phải hằng số chép tay ở
 * đây"* — trong khi chính hai dòng ngay dưới nó LÀ hằng số chép tay. Ghi chú nói một đằng, mã
 * làm một nẻo, và cái sai này chỉ lộ ra vào ngày đổi máy: LaMa trên máy khác có thể mất 5 giây
 * mà nút vẫn hứa 2.1 giây.
 *
 * Nguồn duy nhất là `healing.cost_estimate()`, và nó biết thứ giao diện không có cách nào biết:
 * model ĐÃ NẠP CHƯA trong tiến trình engine (lượt đầu của phiên phải trả thêm phí nạp), và lượt
 * AI gần nhất thật sự mất bao lâu.
 *
 * ==========================================================================================
 * IM LẶNG KHI ENGINE KHÔNG TRẢ LỜI
 * ==========================================================================================
 * Đây là một con số TRANG TRÍ trên một cái nút. Engine chưa lên, endpoint chưa có, mạng lỗi —
 * tất cả đều trả `null`, và panel bỏ luôn phần "~2.1s" thay vì hiện lỗi. Một hộp thoại lỗi vì
 * không đoán được thời gian chờ là một hộp thoại tệ hơn cả việc không đoán.
 */
import { healCost } from './api';

/* Hình dạng câu trả lời sống ở `lib/api.ts` cạnh `Health`/`Tuning` — nó là hợp đồng với engine,
   không phải của riêng cái nút này. Re-export để người gọi cũ (`PortraitPanel`) không phải đổi. */
export type { HealCost } from './api';
import type { HealCost } from './api';

/**
 * 26/08 — thân hàm thôi tự `fetch`, nay đi qua `lib/api.ts` như mọi lời gọi engine khác (một
 * cửa duy nhất: hạn giờ, `AbortSignal.any`, lỗi bằng chữ của engine).
 *
 * NUỐT-THÀNH-`null` THÌ Ở LẠI ĐÂY, và đó là chủ ý: nuốt lỗi là quyết định của MÀN HÌNH (lý do
 * đầy đủ ở khối «IM LẶNG KHI ENGINE KHÔNG TRẢ LỜI» trên), không phải của lớp truyền tải. Cửa
 * huỷ của người gọi cũng rơi vào đây: `AbortError` là lỗi, và với cái nút này lỗi nào cũng là
 * «không đoán được» — tức `null`, đúng như trước.
 */
export async function fetchHealCost(signal?: AbortSignal): Promise<HealCost | null> {
  try {
    return await healCost(signal);
  } catch {
    return null;
  }
}
