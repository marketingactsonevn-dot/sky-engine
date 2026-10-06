/**
 * PURE MINIMAX VALIDATION — block a wrong request BEFORE any IPC happens.
 *
 * The UI must block before sending a request, never wait for an engine error. So every rule here
 * returns an ERROR CODE (a closed union), not text — the human sentence is t()'s job in the
 * component layer, while gates and the store compare codes. Codes share names with the bridge's
 * error codes where they can (`UNSUPPORTED_MODE_COMBINATION`), so the logs speak one language.
 *
 * This file imports NO React/zustand/Tauri — it runs bare under node for the gates.
 */

import { H3_CAPABILITIES } from './capabilities';
import { MAX_REFERENCES, validateRenderCanvas, type RenderCanvasCode } from './presets';
import type { MiniMaxRequestDraft } from './types';

/* ══════════════════════════════════════════════════════════════════════════════════════════
   SIZE CONSTRAINTS
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/** Mỗi cạnh phải là bội của số này — ràng buộc cứng của h3-metal (`capabilities.ts`, HM-KT-14). */
export const SIZE_STEP = H3_CAPABILITIES.canvasMultiple.value;

/** Trần tổng pixel: 768 × 1344 = 1.032.192 — dạng TÍCH và dòng engine mang nó nằm ở `capabilities.ts`. */
export const MAX_PIXELS = H3_CAPABILITIES.maxPixels.value;

/** Custom duration lies in [1..15] s — 15 s is the highest step the UI offers. */
export const MIN_DURATION_S = 1;
export const MAX_DURATION_S = 15;

/** Union ĐÓNG các mã lỗi — thêm mã mới là đỏ ở tsc mọi chỗ switch, không phải lỗi chính tả. */
export type MiniMaxValidationCode =
  | 'WIDTH_NOT_MULTIPLE_32'
  | 'HEIGHT_NOT_MULTIPLE_32'
  | 'PIXELS_OVER_CAP'
  | 'DURATION_OUT_OF_RANGE'
  | 'PROMPT_EMPTY'
  | 'FIRST_FRAME_MISSING'
  | 'LAST_WITHOUT_FIRST'
  | 'REFERENCES_EMPTY'
  | 'UNSUPPORTED_MODE_COMBINATION'
  | 'SEED_INVALID'
  /* Trần tham chiếu của ENGINE, 12 (`h3.c:582`). Cầu khai mảng 16 nên cái thứ 13 lọt xuống rồi
     mới chết SAU KHI ĐÃ NẠP MODEL — mã này là chỗ chặn nó trong nửa giây đầu. */
  | 'TOO_MANY_REFERENCES'
  /* Bốn bệnh của KHUNG VẼ TRONG, mỗi bệnh một câu vì mỗi bệnh một cách sửa khác nhau. Xem
     `presets.ts: validateRenderCanvas` — bản chép luật `h3.c:495-512`. */
  | 'RENDER_CANVAS_PAIR'
  | 'RENDER_CANVAS_STEP'
  | 'RENDER_CANVAS_TOO_BIG'
  | 'RENDER_CANVAS_ASPECT';

/** Kích thước ra có hợp lệ với engine không. Trả MỌI lỗi tìm thấy, không dừng ở lỗi đầu. */
export function validateOutputSize(width: number, height: number): MiniMaxValidationCode[] {
  const codes: MiniMaxValidationCode[] = [];
  // Cạnh ≤ 0 hoặc lẻ bội đều quy về «không phải bội 32» — với người dùng đó là cùng một bệnh.
  if (!Number.isInteger(width) || width <= 0 || width % SIZE_STEP !== 0) {
    codes.push('WIDTH_NOT_MULTIPLE_32');
  }
  if (!Number.isInteger(height) || height <= 0 || height % SIZE_STEP !== 0) {
    codes.push('HEIGHT_NOT_MULTIPLE_32');
  }
  if (width > 0 && height > 0 && width * height > MAX_PIXELS) {
    codes.push('PIXELS_OVER_CAP');
  }
  return codes;
}

/** Độ dài người dùng chọn (giây) — cho cả ba mốc sẵn lẫn ô Custom, một đường duy nhất. */
export function validateDuration(seconds: number): MiniMaxValidationCode[] {
  if (!Number.isFinite(seconds) || seconds < MIN_DURATION_S || seconds > MAX_DURATION_S) {
    return ['DURATION_OUT_OF_RANGE'];
  }
  return [];
}

/**
 * Ô «Tuỳ ý» của Duration (28/08, phản hồi Đại ca điểm 7) — CHỮ NGƯỜI GÕ → SỐ GIÂY.
 *
 * VÌ SAO là một hàm riêng chứ không phải `Number(raw)` tại chỗ gõ: một ô số có BỐN ca người
 * dùng tạo ra được trong nửa giây — trống, khoảng trắng, «12abc», «1,5» — và ba trong bốn ca đó
 * `Number()` trả những thứ khác nhau (0, 0, NaN). Trả 0 cho ô TRỐNG là tệ nhất: 0 giây là một
 * con số hợp lệ về kiểu, nên nó lọt xuống store và chỉ chết ở chỗ khác. Ở đây mọi ca không đọc
 * được đều về `NaN`, và `validateDuration` đã có sẵn một câu tiếng người cho `NaN`
 * (`DURATION_OUT_OF_RANGE`) — không cần mã lỗi thứ hai cho cùng một cảm giác của người dùng.
 *
 * Dấu phẩy thập phân được nhận (bàn phím Việt gõ «7,5»): quy về dấu chấm rồi mới đọc.
 * KHÔNG kẹp về biên ở đây — kẹp là input tự sửa lời người gõ; việc của hàm này là ĐỌC, việc
 * chặn là của `validateDuration` + nút Generate.
 */
export function parseDurationInput(raw: string): number {
  const sach = raw.trim().replace(',', '.');
  if (sach === '') return Number.NaN;
  // Chỉ nhận dạng số thuần (có thể có phần thập phân) — «12abc» phải là NaN, không phải 12.
  if (!/^\d*\.?\d+$/.test(sach)) return Number.NaN;
  return Number(sach);
}

/**
 * The seed is a STRING (`seed: string`): empty means «let the engine pick a random one»; otherwise
 * digits only — at most 19 characters so it never overflows u64 on the bridge side.
 */
export function validateSeed(seed: string): MiniMaxValidationCode[] {
  return seed === '' || /^\d{1,19}$/.test(seed) ? [] : ['SEED_INVALID'];
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   MUTUAL EXCLUSION OF FIRST/LAST ↔ REFERENCES
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/**
 * First/Last anchor (FL2VA) và ordered references (Ref2VA) KHÔNG được cùng có mặt trong một
 * request — upstream pin không support mix. Store đã giữ bất biến này ở tầng state; hàm này
 * là lưới thứ hai cho dữ liệu đến từ ngoài store (khôi phục phiên, gate, sau này là host).
 */
export function hasForbiddenMix(draft: {
  firstFramePath: string | null;
  lastFramePath: string | null;
  references: readonly unknown[];
}): boolean {
  const coAnchor = draft.firstFramePath !== null || draft.lastFramePath !== null;
  return coAnchor && draft.references.length > 0;
}

/**
 * KHUNG VẼ TRONG → mã lỗi của UI. Mảng rỗng = gửi được.
 *
 * ⚠️ HÔM NAY CHƯA CÓ CẦN GẠT NÀO TRÊN UI đặt hai số này — mọi lượt đi bằng đường lui `0/0`
 * (xem `services/generateService.ts`). Hàm này vẫn tồn tại và vẫn có gate vì đường dây phía
 * dưới ĐÃ nối thông tới `h3_params.render_width/height`, và ngày mở cần gạt thì thứ phải có
 * SẴN là lưới chặn, không phải viết vội cùng lượt với cái nút. `RenderCanvasCode` và
 * `MiniMaxValidationCode` trùng tên từng mã, nên phép đổi dưới đây là đổi KIỂU chứ không đổi
 * nghĩa — cố ý, để không ai phải nhớ một bảng ánh xạ thứ hai.
 */
export function validateRenderCanvasRequest(
  renderWidth: number,
  renderHeight: number,
  width: number,
  height: number,
): MiniMaxValidationCode[] {
  const ma: RenderCanvasCode | null = validateRenderCanvas(renderWidth, renderHeight, width, height);
  return ma === null ? [] : [ma];
}

/**
 * Soi TOÀN BỘ bản nháp request — cửa duy nhất nút Generate hỏi trước khi sáng đèn.
 * Trả mảng mã lỗi; mảng rỗng nghĩa là gửi được.
 */
export function validateRequest(draft: MiniMaxRequestDraft): MiniMaxValidationCode[] {
  const codes: MiniMaxValidationCode[] = [
    ...validateOutputSize(draft.width, draft.height),
    ...validateDuration(draft.durationSec),
    ...validateSeed(draft.seed),
  ];

  if (draft.prompt.trim() === '') codes.push('PROMPT_EMPTY');

  if (hasForbiddenMix(draft)) codes.push('UNSUPPORTED_MODE_COMBINATION');

  // TRẦN THAM CHIẾU — soi ở NGOÀI switch vì nó đúng cho mọi mode: một bản nháp mang 13 tham
  // chiếu là sai kể cả khi mode đang là t2v (state lệch), và câu trả lời cho người dùng vẫn là
  // «bớt đi». Đây là lưới JS; cầu C chặn lại lần hai, engine chặn lần ba.
  if (draft.references.length > MAX_REFERENCES) codes.push('TOO_MANY_REFERENCES');

  switch (draft.mode) {
    case 't2v':
      // t2v mà còn dính anchor/reference là state đã lệch mode — cùng một mã «mix» cho UI chỉ
      // phải dịch một câu; store giữ đúng thì nhánh này không bao giờ nổ.
      if (draft.firstFramePath !== null || draft.lastFramePath !== null || draft.references.length > 0) {
        if (!codes.includes('UNSUPPORTED_MODE_COMBINATION')) codes.push('UNSUPPORTED_MODE_COMBINATION');
      }
      break;
    case 'i2v':
      if (draft.firstFramePath === null) {
        codes.push('FIRST_FRAME_MISSING');
        // Frame cuối mà không có frame đầu: «Start + End» thiếu Start — nói đích danh.
        if (draft.lastFramePath !== null) codes.push('LAST_WITHOUT_FIRST');
      }
      if (draft.references.length > 0 && !codes.includes('UNSUPPORTED_MODE_COMBINATION')) {
        codes.push('UNSUPPORTED_MODE_COMBINATION');
      }
      break;
    case 'reference':
      if (draft.references.length === 0) codes.push('REFERENCES_EMPTY');
      if (
        (draft.firstFramePath !== null || draft.lastFramePath !== null) &&
        !codes.includes('UNSUPPORTED_MODE_COMBINATION')
      ) {
        codes.push('UNSUPPORTED_MODE_COMBINATION');
      }
      break;
  }

  return codes;
}
