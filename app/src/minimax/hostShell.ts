/**
 * CẦU SANG VỎ APP — thứ KHÔNG phải IPC (10/09, gói C).
 *
 * VÌ SAO KHÔNG NẰM TRONG `host.ts`: `host.ts` là cửa IPC duy nhất của MiniMax và được các
 * gate `tsx` (`verify-ketcuc`, `verify-history`…) import thẳng qua `services/*`. Store của vỏ app
 * (`store/useStore.ts`) đọc `import.meta.env.DEV` ngay lúc import — dưới `tsx` không có biến đó
 * và cả gate chết ở dòng import (đúng bẫy `check-row.tsx` đã ghi cho Download). File này chỉ có
 * COMPONENT import (chúng đi qua Vite), nên store của vỏ đứng đây là an toàn.
 *
 * Cùng khuôn `download/host.ts#openHostControlCenter`.
 */
import { moTrongFastCut } from '../lib/moTrongFastCut';
import { useStore as useHostStore } from '../store/useStore';

/**
 * Mở Trung tâm cấu hình (brief §5.1: «thiếu model có action mở đúng vị trí trong Config Hub»).
 * Hub đã theo workspace (`App.tsx`, «một workspace một bộ mục»), nên ở MiniMax nó ra đúng mục
 * Engine & model với hai gói FL2VA/Ref2VA. Không tự tải, không tự đổi model.
 */
export function openHostControlCenter(): void {
  useHostStore.getState().setControlCenterOpen(true);
}

/**
 * «MỞ TRONG FAST CUT» cho một video MiniMax đã xong (HM-AI-01) — cùng MỘT cơ chế với
 * Download (`lib/moTrongFastCut.ts`: chuyển workspace, giao cho vùng thả `cut-source`, chưa mount
 * thì nằm hàng chờ tới lúc mount). KHÔNG có guard: rời MiniMax giữa một lượt sinh là việc ĐƯỢC
 * PHÉP (bridge H3 sống ngoài cây React — `App.tsx`, nhánh 'minimax'), và nút chỉ có trên video
 * ĐÃ XONG. Đứng ở file này chứ không ở `host.ts` vì cơ chế chung đụng store của vỏ app (xem đầu file).
 */
export function moVideoTrongFastCut(path: string): void {
  moTrongFastCut(path);
}

/**
 * Toast của vỏ app cho MiniMax (HM-AI-16: «đã thêm vào hàng chờ» — dải đáy có thể đang ở nấc khác,
 * nên cú bấm cần một lời xác nhận nhìn thấy được). Cùng khay toast của host, đứng đây vì lẽ ở đầu file.
 */
export function baoToastHost(tone: 'ok' | 'warn' | 'error', text: string): void {
  useHostStore.getState().pushToast(tone, text);
}
