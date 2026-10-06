/**
 * HẰNG SỐ MỘT CHỖ CỦA MINIMAX — preset chất lượng, kích thước theo tỉ lệ, chế độ RAM, gói model.
 *
 * Preset constants live in ONE place — this file — mirrored by a serialized contract test against
 * Rust; no magic numbers in components. Two gates split the job: `check:minimax:ui-core` keeps only
 * the STRUCTURAL invariants (ordering, three distinct levels, the contract of `high`); the VALUES
 * are guarded by `check:minimax:preset-bench`, against the MEASUREMENT TABLE
 * (`scripts/minimax/preset-bench.ts`) rather than a hard-copied number. A gate that copies numbers
 * gets edited with every code change — it only re-copies the current state and has no teeth.
 *
 * NO display strings here — human labels go through t() in the component layer.
 * NO download URL here — this layer does no network (a gate scans this file too).
 */

import { H3_CAPABILITIES } from './capabilities';
import type {
  MiniMaxAspect,
  MiniMaxMode,
  MiniMaxPackageId,
  MiniMaxPreset,
} from './types';

/* ══════════════════════════════════════════════════════════════════════════════════════════
   PRESET CHẤT LƯỢNG — ba mức, không lộ cờ kỹ thuật ra UI
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/**
 * Field names MATCH the bridge protocol (`steps`, `denoiseReuse`, `ditLayers`) — so building the
 * request needs no renaming layer; a renaming layer is where silent drift happens.
 */
export interface PresetProfile {
  steps: number;
  ditLayers: number;
  denoiseReuse: number;
}

/**
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * BA BỘ SỐ NÀY LÀ MẶC ĐỊNH CÔNG BỐ CỦA ENGINE, KHÔNG PHẢI MỘT LỰA CHỌN CỦA APP.
 * ══════════════════════════════════════════════════════════════════════════════════════════
 *
 * LƯỢT SỬA 30/08 (mũi SETUP — lệnh Đại ca «mọi thứ phải được setting xong theo đúng chuẩn
 * công bố»). Bản 4.1 chở `draft {10 · l45 · r2}` · `balanced {20 · l45 · r2}` · `high
 * {30 · l50 · r1}`. Lượt này đưa CẢ BA về đúng mặc định engine ở hai trường `ditLayers` và
 * `denoiseReuse`; SỐ BƯỚC của từng mức KHÔNG đổi một đơn vị nào.
 *
 *   draft     10 · l45 · r2   →   10 · l50 · r1
 *   balanced  20 · l45 · r2   →   20 · l50 · r1   ← đúng bằng `H3_PARAMS_DEFAULT` của engine
 *   high      30 · l50 · r1   →   KHÔNG ĐỔI (đã đúng chuẩn từ đầu)
 *
 * ── HAI NGUỒN, ĐỘC LẬP NHAU, CÙNG NÓI MỘT CÂU ────────────────────────────────────────────
 * ① MÃ ENGINE tại pin đang ghim (`vendor/h3-metal/PINNED_COMMIT.txt` = 8974cc0):
 *      h3.h:16   H3_DEFAULT_STEPS       20
 *      h3.h:17   H3_DEFAULT_DIT_LAYERS  50
 *      h3.h:131  H3_PARAMS_DEFAULT { … , 1, H3_DEFAULT_DIT_LAYERS, 1, 0, … }
 *                                        ↑ denoise_reuse = 1
 * ② README của CHÍNH commit ấy, dòng 176, nguyên văn:
 *      «The defaults are (steps) 20 (layers) 50 (reuse) 1»
 *      [chép có sửa: gate `check:minimax:ui-core` cấm mọi cờ dòng lệnh h3 dạng thô trong
 *       src/minimax, nên hai dấu gạch của mỗi cờ được bỏ. Nguyên văn nằm ở README dòng 176.]
 *
 * CẢNH BÁO CHO NGƯỜI ĐỌC SAU — README TỰ MÂU THUẪN, và mâu thuẫn ấy là cái bẫy đã bắt bản 4.1.
 * Bảng ở README dòng ~186-190 có một cột đặt tên là «Default» ghi `reuse 2` và `layers 45`.
 * Cột ấy KHÔNG phải mặc định của chương trình — nó là cột «đường nhanh đã kiểm chứng», mà
 * người dựng bản 4.1 đọc nhầm thành mặc định. Mã thắng văn xuôi: `H3_PARAMS_DEFAULT` ở trên
 * là thứ engine THẬT SỰ nạp khi không ai gán gì. Ai muốn quay về `l45 / r2` thì phải bác được
 * ①, không phải trích lại cột bảng ấy.
 *
 * ── VÌ SAO `denoiseReuse: 1` LÀ ĐIỀU KIỆN SỐNG CÒN, KHÔNG PHẢI MỘT TINH CHỈNH ────────────
 * README dòng 190 khai đúng cái giá của reuse: ở 20 bước thì reuse 1/2/3 cho «20, 11, or 8
 * fresh DiT evaluations». Tức ở `reuse 2` có **9 trong 20 bước KHÔNG chạy mạng thật** — chúng
 * chỉ ngoại suy vận tốc từ bước trước. Và README dòng 118 dặn thẳng, cho đúng vùng ngân sách
 * nhỏ mà `draft` đứng: «Keep (reuse) 1 at such small budgets so every requested pass runs
 * the model» [cùng phép bỏ gạch như trên]. Đó là lý do `draft` — mức ÍT BƯỚC NHẤT, tức mức ngân sách nhỏ nhất — là mức
 * TUYỆT ĐỐI không được đặt reuse 2, dù nó là mức mà cám dỗ «cho nhanh» mạnh nhất.
 *
 * ── VÌ SAO `ditLayers: 50` ───────────────────────────────────────────────────────────────
 * `layers 45` KHÔNG phải «45 lớp nhẹ hơn»: engine xếp hạng block theo biên độ cổng rồi XOÁ HẲN
 * 5 block khỏi dòng residual (`h3_dit.c: configure_gate_ranked_blocks`; nhật ký `--profile` in
 * ra `gate-ranked DiT skips 4 14 16 17 13`). Bỏ block là đi một QUỸ ĐẠO KHÁC, không phải đi
 * cùng quỹ đạo thô hơn — nên `draft` ở l45 KHÔNG dự đoán được `balanced`/`high` ở l50: nó cho
 * người dùng xem một video sẽ không bao giờ quay lại. Cả ba mức ở l50 = cả ba trên MỘT quỹ
 * đạo, chỉ khác độ hội tụ. Sổ đo `scripts/minimax/preset-bench.ts` (15 lượt sinh thật, mũi
 * H3-KHẢO 30/08) đo đúng điều đó: ở l45 thì SSIM-vs-hội-tụ đóng đinh 0,903–0,906 BẤT KỂ số
 * bước (6 bước 0,9025 · 10 bước 0,9033 · 20 bước 0,9037), còn ở l50 đường cong bò lên tới
 * 0,9666.
 *
 * ── CÁI GIÁ: KHÔNG AI ĐO Ở KHỔ THẬT, VÀ KHÔNG AI ĐƯỢC ĐOÁN HỘ ───────────────────────────
 * Ba bộ số mới đều CÓ hàng trong sổ đo, nhưng cả ba đo ở 864×480 · 39 khung — KHÔNG phải khổ
 * app dùng (1344×768 · 124 khung). Cột giây của sổ ấy còn nhiễm «trôi trong phiên» (cùng một
 * khối việc VAE decode cho 297,6 → 256,8 → 225,0 giây trong ba lượt liên tiếp), nên nó chỉ
 * dùng để biết CỠ, tuyệt đối không dùng để hứa phút giây với người dùng. Muốn con số thật ở
 * khổ thật thì có `npm run minimax:do-preset` — Đại ca tự bấm khi máy rảnh (xem
 * `docs/WS-MINIMAX.md` §8). Cho tới khi bảng ấy có số, câu trả lời đúng cho «chậm hơn bao
 * nhiêu?» là «CHƯA AI ĐO».
 *
 * Xu hướng thì nói được, vì nó suy từ cơ chế chứ không từ đồng hồ: `reuse 1` chạy đủ 20 lượt
 * DiT thay vì 11, và `l50` chạy 50 block thay vì 45 — nên bộ mới ĐẮT HƠN bộ 4.1 ở cả ba mức.
 * Đổi lại nó là thứ engine tự nhận là đúng, và là thứ duy nhất mà `draft` còn dự đoán được
 * bản thật. Nếu Đại ca thấy quá chậm thì cần gạt là SỐ BƯỚC (mức Draft), không phải hai trường
 * này — hạ hai trường này là quay về đúng cái bẫy vừa gỡ.
 *
 * ── HỆ QUẢ PHẢI BIẾT TRƯỚC: LỊCH SỬ CŨ CHẠY LẠI SẼ RA VIDEO KHÁC ────────────────────────
 * `services/reuseRun.ts` khôi phục mức chất lượng theo TÊN («balanced»), không theo ba con số.
 * Một bản ghi tạo bằng bản 4.1, bấm «dùng lại tham số» hôm nay, sẽ chạy `{20 · l50 · r1}` chứ
 * không phải `{20 · l45 · r2}` — CÙNG seed, CÙNG prompt, KHÁC video. Đó là hành vi ĐÚNG (bản
 * ghi lưu ý đồ người dùng, không lưu ảnh chụp cấu hình engine), nhưng nó sẽ được báo lên như
 * một lỗi nếu không có dòng này. Đừng «sửa» bằng cách đóng băng ba con số vào từng bản ghi:
 * làm thế là mỗi bản ghi cũ khoá app lại ở một engine cũ vĩnh viễn.
 *
 * ĐƯỜNG LUI: chép `{10,45,2} / {20,45,2} / {30,50,1}` về đây là hoàn nguyên bản 4.1, không cần
 * gì khác — nhưng gate `check:minimax:preset-bench` sẽ đỏ, và nó đỏ ĐÚNG.
 */
export const PRESETS: Readonly<Record<MiniMaxPreset, PresetProfile>> = Object.freeze({
  draft: Object.freeze({ steps: 10, ditLayers: 50, denoiseReuse: 1 }),
  balanced: Object.freeze({ steps: 20, ditLayers: 50, denoiseReuse: 1 }),
  high: Object.freeze({ steps: 30, ditLayers: 50, denoiseReuse: 1 }),
});

/** Mặc định công bố của engine cho hai trường KHÔNG lộ ra UI — gate soi cả ba mức bằng cặp này.
 *  Nguồn: `h3.h:17` (H3_DEFAULT_DIT_LAYERS) và `h3.h:131` (H3_PARAMS_DEFAULT, denoise_reuse=1). */
export const ENGINE_DEFAULT_DIT_LAYERS = 50;
export const ENGINE_DEFAULT_DENOISE_REUSE = 1;

/** Số bước mặc định công bố (`h3.h:16`) — `balanced` phải đứng ĐÚNG ở đây, đó là ý nghĩa của nó. */
export const ENGINE_DEFAULT_STEPS = 20;

export const DEFAULT_PRESET: MiniMaxPreset = 'balanced';

/* ══════════════════════════════════════════════════════════════════════════════════════════
   KÍCH THƯỚC THEO TỈ LỆ — bội của 32, tích ≤ 768×1344
   ══════════════════════════════════════════════════════════════════════════════════════════ */

export interface OutputSize {
  width: number;
  height: number;
}

/**
 * Native size for each UI aspect ratio. Engine constraint (`WS-MINIMAX.md` §3.4): each side a
 * multiple of 32, product ≤ 768×1344 = 1,032,192 px.
 *
 * WHY «16:9» is 1344×768 (really 7:4): an exact 16:9 with both sides multiples of 32 exists only at
 * 512×288 — the nearest usable step is 1024×576, which wastes 43% of the pixel ceiling of a
 * 768p-class model (1280×720 is INVALID: 720 is not divisible by 32 — a gate pins this trap).
 * 1344×768 is H3's design point (the ceiling itself), 1.6% off the label. The ratio button is a
 * LAYOUT INTENT; the REAL size is shown verbatim in the UI — only the actual native output size is
 * ever stated. 4:3 / 3:4 / 1:1 are exact because the arithmetic allows it. A gate checks all five.
 */
export const ASPECT_SIZES: Readonly<Record<MiniMaxAspect, OutputSize>> = Object.freeze({
  '16:9': Object.freeze({ width: 1344, height: 768 }),
  '9:16': Object.freeze({ width: 768, height: 1344 }),
  '1:1': Object.freeze({ width: 960, height: 960 }),
  '4:3': Object.freeze({ width: 1152, height: 864 }),
  '3:4': Object.freeze({ width: 864, height: 1152 }),
});

/** Display order in the UI: `16:9 | 9:16 | 1:1 | 4:3 | 3:4`. */
export const ASPECT_ORDER: readonly MiniMaxAspect[] = Object.freeze([
  '16:9',
  '9:16',
  '1:1',
  '4:3',
  '3:4',
]);

export const DEFAULT_ASPECT: MiniMaxAspect = '16:9';

/* ══════════════════════════════════════════════════════════════════════════════════════════
   KHUNG VẼ TRONG (internal render canvas) — CHỈ SỐ NẤC, KHÔNG PHẢI SỐ THẬP PHÂN
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/**
 * Engine cho phép chạy DiT/VAE ở một khung NHỎ HƠN khung ra rồi phóng lên bằng vImage
 * (`h3.h:101-102` — hai trường `render_width` / `render_height`, ĐÃ CÓ SẴN ở pin đang ghim).
 * Cho tới 30/08 cầu KHÔNG truyền hai trường ấy xuống, nên app luôn chạy ở đúng khung ra.
 *
 * ⚠️ ĐÂY LÀ CHỖ DỄ ĐẺ RA MỘT CÚ CHỜ 10 PHÚT RỒI ĂN LỖI. Engine soi hai trường này trong
 * `h3_valid_params` (`h3.c:500-508`), tức SAU KHI ĐÃ NẠP MODEL. Một giá trị nghe rất hợp lý
 * như «75% của 1344» (= 1008) là SAI: 1008 không chia hết 32. Người dùng sẽ chờ hết vài phút
 * nạp model rồi nhận `H3_GENERATE_FAILED`. Vì vậy app KHÔNG bao giờ được sinh khung vẽ trong
 * bằng một phép nhân phần trăm — chỉ được CHỌN MỘT NẤC trong lưới do `renderLadder` sinh ra,
 * và `validateRenderCanvas` chặn ngay ở tầng JS trong nửa giây.
 *
 * BỐN LUẬT CỦA ENGINE, chép nguyên ý từ `h3.c:500-508` (thứ tự giữ nguyên để soi gương dễ):
 *   ① hai trường phải CÙNG bằng 0 hoặc CÙNG khác 0 — «render width and height must be set
 *      together». `0/0` là đường lui: engine dùng đúng khung ra, hành vi y hệt hôm nay.
 *   ② mỗi cạnh ≥ 32 và là bội của 32 (`H3_CANVAS_MULTIPLE`).
 *   ③ không cạnh nào lớn hơn khung ra tương ứng.
 *   ④ ĐÚNG TỈ LỆ, kiểm bằng phép NHÂN CHÉO số nguyên: `rw * height == rh * width`. Không phải
 *      «xấp xỉ cùng tỉ lệ» — không có dung sai nào cả.
 *
 * HỆ QUẢ CỦA ④ + ②: số nấc hợp lệ THƯA hơn người ta tưởng rất nhiều. Với 16:9 (thật ra là
 * 1344×768 = 7:4) chỉ có SÁU nấc trong cả dải: 224×128 · 448×256 · 672×384 · 896×512 ·
 * 1120×640 · 1344×768. Với 4:3 (1152×864) có chín nấc, bước 128×96. Với 1:1 (960×960) thì
 * mọi bội 32 đều hợp lệ nên có ba mươi nấc. Đừng chép ba con số ấy đi đâu — gọi `renderLadder`.
 */

/** Bội bắt buộc của mọi cạnh — `H3_CANVAS_MULTIPLE` (`h3_host.h:7`); cùng một năng lực với `SIZE_STEP`. */
export const RENDER_CANVAS_MULTIPLE = H3_CAPABILITIES.canvasMultiple.value;

/**
 * MỌI nấc hợp lệ cho một khung ra, từ nhỏ đến lớn; nấc cuối luôn LÀ chính khung ra.
 *
 * Hàm THUẦN, không phụ thuộc bảng `ASPECT_SIZES` — để dùng được cả cho khung ra tuỳ ý (ví dụ
 * lượt phóng to, hoặc một tỉ lệ thêm sau này) mà không phải chép tay lưới lần thứ hai.
 * Trả mảng rỗng khi khung ra tự nó đã không hợp lệ (không bội 32) — gọi bừa thì không nấc nào.
 */
export function renderLadder(width: number, height: number): readonly OutputSize[] {
  const nac: OutputSize[] = [];
  if (
    !Number.isInteger(width) || !Number.isInteger(height) ||
    width < RENDER_CANVAS_MULTIPLE || height < RENDER_CANVAS_MULTIPLE ||
    width % RENDER_CANVAS_MULTIPLE !== 0 || height % RENDER_CANVAS_MULTIPLE !== 0
  ) {
    return Object.freeze(nac);
  }
  for (let rw = RENDER_CANVAS_MULTIPLE; rw <= width; rw += RENDER_CANVAS_MULTIPLE) {
    // Luật ④ viết bằng số nguyên: rh phải thoả rw*height == rh*width, nên rh = rw*height/width
    // và phép chia ấy phải CHIA HẾT. Không dùng dấu phẩy động ở đây — 0.1+0.2 kiểu gì cũng
    // đẻ ra một cạnh lệch một pixel, và engine từ chối sau khi đã nạp model.
    const tu = rw * height;
    if (tu % width !== 0) continue;
    const rh = tu / width;
    if (rh < RENDER_CANVAS_MULTIPLE || rh % RENDER_CANVAS_MULTIPLE !== 0 || rh > height) continue;
    nac.push(Object.freeze({ width: rw, height: rh }));
  }
  return Object.freeze(nac);
}

/** Mã lỗi của khung vẽ trong — một mã một bệnh, câu tiếng người nằm ở i18n. */
export type RenderCanvasCode =
  | 'RENDER_CANVAS_PAIR'      // ① một trường 0, trường kia khác 0
  | 'RENDER_CANVAS_STEP'      // ② không bội 32 hoặc < 32
  | 'RENDER_CANVAS_TOO_BIG'   // ③ lớn hơn khung ra
  | 'RENDER_CANVAS_ASPECT';   // ④ sai tỉ lệ (nhân chéo không bằng)

/**
 * SOI GƯƠNG `h3.c:500-508`, cùng thứ tự luật. Trả `null` khi hợp lệ.
 *
 * `0/0` HỢP LỆ và là đường lui: nó nghĩa là «không đặt», engine giữ nguyên `H3_PARAMS_DEFAULT`.
 * Đây là lý do cả app gửi mặc định `0/0` — một bản cài chưa ai bật khung vẽ trong phải hành xử
 * GIỐNG HỆT hôm nay, không lệch một byte nào trong JSON đi xuống.
 */
export function validateRenderCanvas(
  renderWidth: number,
  renderHeight: number,
  width: number,
  height: number,
): RenderCanvasCode | null {
  if ((renderWidth === 0) !== (renderHeight === 0)) return 'RENDER_CANVAS_PAIR';
  if (renderWidth === 0) return null; // đường lui: không đặt
  if (
    !Number.isInteger(renderWidth) || !Number.isInteger(renderHeight) ||
    renderWidth < RENDER_CANVAS_MULTIPLE || renderHeight < RENDER_CANVAS_MULTIPLE ||
    renderWidth % RENDER_CANVAS_MULTIPLE !== 0 || renderHeight % RENDER_CANVAS_MULTIPLE !== 0
  ) {
    return 'RENDER_CANVAS_STEP';
  }
  if (renderWidth > width || renderHeight > height) return 'RENDER_CANVAS_TOO_BIG';
  if (renderWidth * height !== renderHeight * width) return 'RENDER_CANVAS_ASPECT';
  return null;
}

/** Không đặt khung vẽ trong = hai số 0. Hằng có tên để không ai gõ nhầm `null`/`undefined`. */
export const RENDER_CANVAS_OFF: Readonly<OutputSize> = Object.freeze({ width: 0, height: 0 });

/* ══════════════════════════════════════════════════════════════════════════════════════════
   ĐOẠN DÀI — cảnh báo XU HƯỚNG, không hứa phút giây
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/**
 * Mốc bắt đầu cảnh báo: 124 khung, tức đúng 5 giây (`5 + 17·7 = 124`, xem `core/timing.ts`).
 *
 * VÌ SAO CÓ CẢNH BÁO NÀY: app cho chọn tới 362 khung (15 giây) mà cho tới 30/08 không nói một
 * câu nào về cái giá. Chi phí attention của DiT là SIÊU TUYẾN TÍNH theo số token, mà số token
 * tỉ lệ với số khung — nên 15 giây KHÔNG phải «gấp ba 5 giây», nó đắt hơn thế nhiều.
 *
 * ⚠️ CẤM TUYỆT ĐỐI VIỆC HỨA MỘT CON SỐ PHÚT Ở ĐÂY. Chưa ai đo đường cong ấy trên máy Đại ca,
 * và một con số bịa ra sẽ được người dùng lấy làm kế hoạch. Câu chữ i18n chỉ được nói XU HƯỚNG
 * («đắt lên rất nhanh») và lối đi vòng ĐÃ CÓ SẴN trong chính app: dựng nhiều cảnh 5 giây rồi
 * nối bằng Fast Cut. Khi nào có bảng đo thật (`npm run minimax:do-preset`) thì mới được thay
 * xu hướng bằng số.
 */
export const LONG_CLIP_WARN_FRAMES = 124;

/** Đoạn này có đủ dài để đáng một câu cảnh báo không. Thuần, để gate và UI hỏi cùng một chỗ. */
export function isLongClip(frames: number): boolean {
  return Number.isFinite(frames) && frames > LONG_CLIP_WARN_FRAMES;
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   REF2VA — TRẦN THAM CHIẾU LÀ 12, KHÔNG PHẢI 16
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/**
 * `h3.c:582` nguyên văn: `if (params->reference_count > 12)` → «Ref2VA supports at most 12
 * references». Đây là NGƯỠNG CỨNG, tra được từ mã, nên app chặn đúng con số ấy. Con số sống ở
 * `capabilities.ts` (HM-KT-14) cùng dòng engine mang nó; gate `check:minimax:nangluc` đọc lại.
 *
 * ⚠️ CẦU KHAI MẢNG RỘNG HƠN ENGINE: `native/h3-bridge/h3_adapter.h` khai `SKY_H3_MAX_REFERENCES 16`
 * — cỡ MẢNG TĨNH, hạ xuống là đổi khuôn bộ nhớ của một cấu trúc đang chạy, nên không hạ. Trần
 * engine ở cầu là hằng riêng `SKY_H3_ENGINE_MAX_REFERENCES` (12): cầu ĐẾM và từ chối cái thứ 13
 * trước khi nạp model, và JS chặn trước từ nửa giây đầu.
 */
export const MAX_REFERENCES = H3_CAPABILITIES.maxReferences.value;

/* ══════════════════════════════════════════════════════════════════════════════════════════
   CHẾ ĐỘ RAM
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/* KHÔNG có bảng chế độ RAM bên TS. Phép quy đổi chế độ RAM → `ssd_streaming` SỐNG ở Rust, một
   dòng, và nó là nguồn sự thật vì nó là thứ thật sự đi vào JSON gửi cho bridge:

       src-tauri/src/minimax.rs   ssd_streaming: request.memory_mode == "lowMemory"

   Một bản TS song song là hai nguồn sự thật cho một boolean mà chỉ một bên được kiểm — gate
   `check:minimax:protocol` đo trường `ssdStreaming` trên JSON của Rust. Cùng luật cho GỢI Ý chế
   độ theo RAM (≥ 96 GB ⇒ Fast): Rust tính (trường `recommendedMemoryMode` của `minimax_status`),
   UI chỉ đọc. */

/* ══════════════════════════════════════════════════════════════════════════════════════════
   GÓI MODEL — metadata tĩnh, KHÔNG url, KHÔNG download ở phase này
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/**
 * Which mode needs which pack: FL2VA serves t2v + i2v (including First+Last); Ref2VA serves
 * reference. The real manifest (repo id, pinned revision, file list, sizes) lives in
 * `modelManifest.generated.json`; this is only the mapping the UI needs to offer the right pack.
 */
export const MODEL_PACKAGES: Readonly<
  Record<MiniMaxPackageId, { approxSizeGb: number; enablesModes: readonly MiniMaxMode[] }>
> = Object.freeze({
  fl2va: Object.freeze({ approxSizeGb: 144, enablesModes: Object.freeze(['t2v', 'i2v']) as readonly MiniMaxMode[] }),
  ref2va: Object.freeze({ approxSizeGb: 144, enablesModes: Object.freeze(['reference']) as readonly MiniMaxMode[] }),
});

/** Which pack unlocks this mode — a dimmed Generate button with a CTA to download the right pack. */
export function requiredPackageForMode(mode: MiniMaxMode): MiniMaxPackageId {
  return mode === 'reference' ? 'ref2va' : 'fl2va';
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   UPSCALE — hai hằng ĐÃ DỜI SANG `core/upscale.ts` (mũi UPSCALE 28/08)
   ══════════════════════════════════════════════════════════════════════════════════════════
   Khi mode này còn là UI thuần thì hai con số 2/4 là toàn bộ phép của nó, và để nhờ ở file
   preset là hợp lý. Nay nó có đường thật, và phép của nó gồm cả trần khổ, khổ ra, phần trăm
   tiến độ — một cụm phải ĐỐI CHIẾU ĐƯỢC với `phongto.rs` bằng gate. Cụm đó sống ở
   `core/upscale.ts`; để mức phóng nằm lại đây là tách đôi một hợp đồng.

   KHÔNG re-export lại từ đây: một hằng hai đường import là hai đường sẽ lệch nghĩa. */
