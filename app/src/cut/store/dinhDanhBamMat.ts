/**
 * ĐỊNH DANH BỘ DÒ QUỸ ĐẠO MÀ PHIÊN NÀY ĐÃ BIẾT (R06) — store riêng, một trường.
 *
 * Người ghi (qua `ghiDinhDanhBoDo`): cầu `/health` của host (`cut/host.ts`, mỗi lượt hỏi) và cầu
 * `/mat-quy-dao` (định danh đi kèm mẫu vừa trả). Người đọc: ba chỗ tính «clip nào phải cắt lại» và hộp
 * RENDER lúc đóng con dấu — selector đọc MỘT chuỗi có sẵn, không gọi engine.
 *
 * DÍNH: engine tắt/khởi động lại (`/health` hỏng ⇒ `health: null`) KHÔNG xoá điều phiên đã biết. Xoá thì
 * mọi clip bám mặt đã cắt đúng sẽ thành «cũ» đúng lúc engine vắng, và cắt lại lúc ấy chỉ ra file đứng
 * giữa khung — tệ hơn file đang có. Engine thay bản (định danh khác) ⇒ ghi đè ⇒ clip cũ thành «cũ».
 *
 * CHỈ SỐNG TRONG PHIÊN, như chính con dấu clip (không vào file dự án, không vào localStorage).
 */
import { create } from 'zustand';

import { laDinhDanhEngine } from '../core/banDoc';

interface DinhDanhBamMatState {
  /** 16 hex do engine khai; `null` = phiên chưa thấy bộ dò nào. */
  boDo: string | null;
}

export const useDinhDanhBamMat = create<DinhDanhBamMatState>(() => ({ boDo: null }));

/** Ghi định danh engine vừa biết. Vắng/hỏng hình ⇒ BỎ QUA (dính); trùng ⇒ không `set` (không ai vẽ lại). */
export function ghiDinhDanhBoDo(v: unknown): void {
  if (!laDinhDanhEngine(v)) return;
  if (useDinhDanhBamMat.getState().boDo === v) return;
  useDinhDanhBamMat.setState({ boDo: v });
}
