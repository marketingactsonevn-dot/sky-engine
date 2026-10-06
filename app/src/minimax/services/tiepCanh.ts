/**
 * «TIẾP CẢNH TỪ KHUNG CUỐI» (HM-AI-01) — nút phụ trên thẻ kết quả đã xong.
 *
 * Làm reels AI 15–30 s từ nhiều đoạn nối liền: đoạn sau bắt đầu ĐÚNG ở khung cuối của đoạn trước
 * (tư thế, ánh sáng), không phải tự chụp khung ở app khác. Hai bước:
 *   1. Rust trích khung cuối THẬT (`host.extractLastFrame` → `minimax/khungcuoi.rs`, ffmpeg đóng
 *      kèm; argv sửa từ Pixelle-Video — bản gốc lấy khung thứ ba tính từ cuối, xem đầu file Rust);
 *   2. `applyContinueFromLastFrame` dựng lại tham số lượt cũ + đặt F2V với khung đầu = PNG ấy.
 * App KHÔNG tự bấm sinh — một lượt Draft 5 s là 15–18 phút GPU, chỉ người dùng được quyết.
 *
 * KHOÁ KHI ĐANG CHẠY (đặc tả HM-AI-01 bước 4): hành động này THAY khung đầu và tham số của cột
 * Create, nên khi một lượt sinh đang chạy thì nó từ chối (`BUSY`) chứ không lặng lẽ thay đầu vào — kể cả khi
 * lượt ấy bắt đầu TRONG lúc ffmpeg đang trích (hỏi lại sau `await`). Hai cú bấm dồn cũng chỉ ra
 * một lượt trích.
 */
import type { MiniMaxHistoryItem } from '../core/types';
import * as host from '../host';
import { useStore } from '../store/useStore';
import { applyContinueFromLastFrame } from './reuseRun';

export type KetQuaTiepCanh = { ok: true; framePath: string } | { ok: false; code: string };

let dangTrich = false;

function dangSinh(): boolean {
  const { genStatus } = useStore.getState();
  return genStatus === 'generating' || genStatus === 'cancelling';
}

export async function tiepCanh(item: MiniMaxHistoryItem): Promise<KetQuaTiepCanh> {
  if (dangSinh() || dangTrich) return { ok: false, code: 'BUSY' };
  dangTrich = true;
  try {
    const framePath = await host.extractLastFrame(item.outputPath);
    if (dangSinh()) return { ok: false, code: 'BUSY' };
    applyContinueFromLastFrame(item, framePath);
    return { ok: true, framePath };
  } catch (e) {
    return { ok: false, code: host.errorCodeOf(e) };
  } finally {
    dangTrich = false;
  }
}
