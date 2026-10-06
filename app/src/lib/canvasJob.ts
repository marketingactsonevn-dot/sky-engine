/**
 * MỘT MỤC JOB CANVAS cho `POST /jobs` — tài liệu «Tạo mới từ đầu» đi lô export.
 *
 * HỢP ĐỒNG ENGINE (chốt với luồng engine 07/08 — hai bên viết song song theo đúng hình này):
 *
 *     { canvas: { w, h, background: { type: 'color'|'transparent'|'gradient',
 *                                     color?, from?, to?, angle? } } }
 *
 *   · KHÔNG có `path`/`params` — canvas không phải một file trên đĩa, gửi kèm path rỗng là mời
 *     engine `imread('')`. Cùng luật với mục `collage` (xem `collageJobPayload`).
 *   · `design` và `outName` nằm NGANG HÀNG với `canvas` ở mức phần tử job, KHÔNG nằm trong —
 *     người gọi spread nguyên payload này rồi tự gắn hai trường đó, y như đường collage.
 *   · Engine chỉ nhận mục này khi công bố cờ 'canvas' ở `/health.features`. Gate là việc của
 *     NGƯỜI GỌI (hỏi `/health` tươi ngay trước lúc gửi) — file này thuần dữ liệu, không fetch.
 *
 * Sống riêng một file vì có HAI nơi gửi lô: đường ⌘E trong `useStore.startExport` và hộp thoại
 * Xuất (nối ở đợt sau). Hai bản chép tay của cùng một payload là chỗ để một ngày chúng lệch nhau.
 */
import { isCanvas, isCollage } from './types';
import type { CanvasBackground, Photo } from './types';

/**
 * Nền canvas THEO HỆ CỦA ENGINE. `gradient` có mặt trong hợp đồng dù `CanvasBackground` phía app
 * chưa vẽ được nó — khai sẵn để đợt UI thêm gradient không phải đổi hợp đồng, chỉ đổi phép map.
 */
export type CanvasJobBackground =
  | { type: 'color'; color: string }
  | { type: 'transparent' }
  | { type: 'gradient'; from: string; to: string; angle: number };

export interface CanvasJobPayload {
  /** `{ canvas: {…} }` — trải thẳng vào phần tử `photos[i]` của `POST /jobs`. */
  canvas: {
    w: number;
    h: number;
    background: CanvasJobBackground;
  };
}

/**
 * Nền phía app → nền hợp đồng. `white` KHÔNG có bên engine — nó chỉ là một màu: quy về
 * `{color:'#ffffff'}` tại đây thay vì bắt engine biết thêm một biến thể đồng nghĩa.
 * Trả `null` cho dữ liệu không gọi tên được (màu rỗng, type lạ từ file dự án hỏng): thà nhấc
 * tài liệu đó khỏi lô còn hơn gửi engine một nền nó phải đoán.
 */
function wireBackground(bg: CanvasBackground): CanvasJobBackground | null {
  switch (bg.type) {
    case 'white':
      return { type: 'color', color: '#ffffff' };
    case 'transparent':
      return { type: 'transparent' };
    case 'color':
      return typeof bg.color === 'string' && bg.color ? { type: 'color', color: bg.color } : null;
    default:
      return null;
  }
}

/**
 * Payload cho MỘT tài liệu canvas — hoặc `null` khi mục này không gửi được: không phải canvas,
 * là COLLAGE (nó có đường payload riêng giàu hơn — `collageJobPayload`), spec thiếu, khổ không
 * ra số, hay nền không map nổi. Người gọi nhấc mục `null` khỏi lô như vẫn nhấc collage rỗng.
 */
export function canvasJobPayload(photo: Photo): CanvasJobPayload | null {
  if (!isCanvas(photo) || isCollage(photo)) return null;
  const spec = photo.canvas;
  if (!spec) return null;
  // Làm tròn tại cửa gửi — cùng lệ với `collageOutputSize`: engine làm việc trên pixel nguyên,
  // và một khổ lẻ 1080.5 đi qua hai đầu là hai cách làm tròn khác nhau cho cùng một con số.
  const w = Math.round(spec.w);
  const h = Math.round(spec.h);
  // Soi GƯƠNG biên của engine (`_jobs_post` kiểm 16..16384): một spec 8×8 hay 99999×99999 từ
  // file dự án hỏng mà lọt qua đây là engine trả 400 cho CẢ LÔ — trái thẳng luật «nhấc mục
  // hỏng, đừng giết lô» của chính file này. Ngoài biên = `null` = mục được nhấc êm.
  if (!Number.isFinite(w) || !Number.isFinite(h) || w < 16 || h < 16 || w > 16384 || h > 16384)
    return null;
  const background = wireBackground(spec.background);
  if (!background) return null;
  return { canvas: { w, h, background } };
}
