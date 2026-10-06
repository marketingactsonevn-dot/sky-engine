/**
 * GIAI ĐOẠN CON (`stage` từ event Rust) → TRẠNG THÁI MÁY + NHÃN TRÊN DÒNG. Hàm thuần.
 *
 * Rust phát bốn giá trị: `downloading` · `merging` ([Merger]) · `postprocessing` ([ExtractAudio],
 * [Fixup…], [VideoConvertor]) · `converting` (lưới hậu kỳ VP9→H.264 của `convert_neu_khong_xem_duoc`).
 * Máy trạng thái của store chỉ có `downloading` và `merging` (gộp mọi hậu kỳ), còn nhãn thì phải
 * phân biệt — người dùng nhìn «ĐANG GHÉP» trong lúc ffmpeg CHUYỂN MÃ một file 300 MB suốt một phút
 * sẽ tưởng app treo (DL-07, 22/08: bản cũ quên `converting` nên ca file trộn sẵn giữ nguyên
 * «ĐANG TẢI» + thanh vô định, ca đã merge thì hiện «ĐANG GHÉP» sai chữ).
 *
 * Tách ra file riêng để `check:download:core` diễn lại được cả bốn giá trị mà không cần Tauri.
 */
import type { QueueState } from './types';

/** Mọi giai đoạn KHÔNG phải tải byte đều là «hậu kỳ» về mặt máy trạng thái. */
const POST_STAGES: ReadonlySet<string> = new Set(['merging', 'postprocessing', 'converting']);

/** Trạng thái máy sau một event mang `stage`; giai đoạn lạ thì GIỮ trạng thái hiện thời. */
export function stateForStage(stage: string, current: QueueState): QueueState {
  return POST_STAGES.has(stage) ? 'merging' : current;
}

/** Khoá nhãn (tiếng Anh, đi qua `t()`) cho dòng đang chạy ở trạng thái `merging`. */
export type PostStageLabel = 'MERGING' | 'CONVERTING';

export function labelForPostStage(stage: string | undefined): PostStageLabel {
  // `postprocessing` (trích âm thanh / vá container) và `converting` (đổi codec) đều là ffmpeg
  // mã hoá lại — với người dùng cả hai là «đang chuyển mã»; chỉ [Merger] mới là «đang ghép».
  return stage === 'postprocessing' || stage === 'converting' ? 'CONVERTING' : 'MERGING';
}
