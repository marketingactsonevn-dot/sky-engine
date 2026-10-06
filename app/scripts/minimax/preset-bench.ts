/**
 * SỔ ĐO CỦA PRESET — 15 lượt sinh THẬT đã chạy, giữ lại để không ai phải chạy lại chúng.
 *
 * NÓ NẰM Ở `scripts/` CHỨ KHÔNG PHẢI `src/` — CÓ CHỦ Ý, VÀ MỘT GATE ĐÃ DẠY BÀI ẤY.
 * Bản đầu của file này đặt trong `src/minimax/core/`, và `check:minimax:ui-core` đỏ ngay: luật
 * «KHÔNG lộ cờ h3 thô trong src/minimax» soi CẢ chú thích, mà sổ này phải chép nguyên văn lệnh
 * đo thì mới tái hiện được. Luật ấy ĐÚNG, nên không né nó — dời cho đúng chỗ. Sổ đo là dữ liệu
 * của GATE, không một dòng mã chạy nào đọc nó, và nó cũng không đi vào `.app` của người dùng.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * SỔ NÀY KHÔNG PHẢI NGUỒN CỦA BA BỘ SỐ TRONG `presets.ts`. Nguồn của chúng là MẶC ĐỊNH CÔNG BỐ
 * của engine (`h3.h:16-17` + `h3.h:131` H3_PARAMS_DEFAULT, và README dòng 176 của chính commit
 * đang ghim). Sổ này là thứ KHÁC và vẫn cần: nó là bằng chứng rằng cái mặc định ấy KHÔNG PHẢI
 * một lựa chọn tuỳ tiện của upstream — và nhất là nó ghi lại VÌ SAO bộ số bản 4.1 (`layers 45`,
 * `reuse 2`) là sai, để không ai lặng lẽ đưa nó về.
 * ══════════════════════════════════════════════════════════════════════════════════════════
 *
 * ── PHÁT HIỆN ĐẮT NHẤT: `layers 45` KHÔNG PHẢI «bớt chút chất cho nhanh» ─────────────────
 * Engine in nguyên văn ở mỗi lượt layers < 50:
 *
 *     h3: gate-ranked DiT skips 4(0.1188) 14(0.1221) 16(0.1239) 17(0.1254) 13(0.1265)
 *
 * Tức nó KHÔNG chạy 45 lớp nhẹ hơn — nó BỎ HẲN 5 block DiT mà một cổng xếp hạng cho là ít đóng
 * góp nhất (`h3_dit.c: configure_gate_ranked_blocks`). Bỏ block là đi một QUỸ ĐẠO KHÁC, không
 * phải đi cùng quỹ đạo ít bước hơn. Số đo nói đúng điều đó: ở layers 45, SSIM so với bản hội tụ
 * ĐÓNG ĐINH ở 0,903–0,906 BẤT KỂ số bước (6 bước 0,9025 · 10 bước 0,9033 · 20 bước 0,9037) —
 * tăng bước không mua được gì. Ở layers 50 thì đường cong bò lên đều tới 0,9666. Hai đường khác
 * nhau, không phải hai điểm trên một đường.
 *
 * Hậu quả cho người dùng nặng hơn một con số SSIM: **Draft ở layers 45 không dự đoán được
 * Balanced/High.** Draft sinh ra để thử prompt rồi mới chạy bản thật; đi quỹ đạo khác thì nó cho
 * xem một video sẽ không bao giờ quay lại.
 *
 * ── BÀI HỌC THỨ HAI, GHI TO VÌ NÓ SUÝT LỌT: CỘT GIÂY CỦA SỔ NÀY KHÔNG SO NHANH/CHẬM ĐƯỢC ──
 * Đo được ngay trong phiên: `video VAE decoder` làm ĐÚNG CÙNG một khối việc ở mọi lượt (cùng số
 * khung, cùng khổ, không phụ thuộc bước lẫn lớp), vậy mà ba lượt liên tiếp cho **297,6 → 256,8
 * → 225,0 giây**. Máy NHANH DẦN suốt phiên. 15 lượt của sổ này cũng chạy nối đuôi nhau đúng
 * kiểu ấy, nên cột `wallS` nhiễm cùng bệnh: nó ở đây để biết một lượt tốn CỠ nào, KHÔNG để nói
 * «bộ A nhanh hơn bộ B». Muốn câu ấy thì phải đo lại có đối chứng — `npm run minimax:do-preset`.
 *
 * ── BÀI HỌC THỨ BA: SSIM LÀ THƯỚC ĐO GIỚI HẠN ────────────────────────────────────────────
 * Nó bắt được «lệch pixel», không bắt được «bố cục đổi». Ở T2V 6-vs-20 bước SSIM chỉ 0,669 mà
 * mắt nhìn cả hai đều là một con cáo lành lặn — cái đổi là KHUNG HÌNH. Mắt người có quyền phủ
 * quyết trên số. Mắt cũng cùng chiều với số ở đây: lưới khung 0/61/123 ở 1344×768 cho thấy l45
 * để lại da LỐM ĐỐM ở má và mi mắt nhoè; l50 chuyển da sạch, mi tách sợi, tóc con rõ.
 *
 * ── LUẬT CỦA SỔ ─────────────────────────────────────────────────────────────────────────
 * Một hàng = MỘT LƯỢT SINH THẬT đã chạy, không phải một con số suy ra. Không nội suy, không
 * ngoại suy: attention siêu tuyến tính theo số token, nên tỉ lệ giây ở 39 khung KHÔNG chuyển
 * sang 124 khung, và tỉ lệ giây theo bước cũng không tuyến tính (đo được: 6 bước 30,6 s ⇒
 * 5,1 s/bước; 20 bước 146,9 s ⇒ 7,3 s/bước).
 */

/* ══════════════════════════════════════════════════════════════════════════════════════════
   NGỮ CẢNH CHUNG
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/** Pin engine mà sổ đo trên đó — gate đối chiếu với `vendor/h3-metal/PINNED_COMMIT.txt`.
 *  Đổi pin mà quên đo lại thì gate đỏ, và nó đỏ ĐÚNG: số cũ không còn nói về engine đang chạy. */
export const BENCH_ENGINE_PIN = '8974cc055ea9c02fcd14cc27dfda3e1027c05153';

/** Máy đo — mọi con số giây dưới đây chỉ có nghĩa kèm dòng này. */
export const BENCH_MACHINE = 'MacBook Pro M5 Max · 128 GB · macOS 27.0';

/** Seed cố định cho MỌI hàng: khác seed là khác video, so nhau vô nghĩa. */
export const BENCH_SEED = 42;

/**
 * ĐO BẰNG CLI `./h3`, KHÔNG QUA CẦU — ba chỗ lệch, đã soi từng chỗ, cả ba VÔ HẠI cho cột số:
 *
 * ① **Ba tham số đo được đi CÙNG một đường.** Cờ dòng lệnh gán thẳng
 *    `params.steps / params.denoise_reuse / params.dit_layers` (`main.c:346-351`); cầu gán đúng
 *    ba trường ấy của cùng struct (`h3_adapter.c`). Không có tầng đổi tên ở giữa.
 * ② **Cơ chế bỏ block giống hệt.** `configure_gate_ranked_blocks` đổi hẳn hành vi khi
 *    `H3_DIT_LAYER_POLICY=uniform`. Đã soát: Rust chỉ đặt bốn biến `H3_FFMPEG` /
 *    `SKY_H3_FFMPEG_REAL` / `SKY_H3_FFMPEG_X264` / `H3_FFPROBE` khi spawn cầu — KHÔNG đặt biến
 *    ấy. Bản cài đi đúng nhánh gate-ranked mà sổ này đo.
 * ③ **Chỗ lệch thật: khâu mux.** Bản cài trỏ `H3_FFMPEG` vào shim của cầu (sidecar, không
 *    libx264); lượt đo CLI dùng ffmpeg trên PATH. Khâu này chiếm ~0,1% thời gian một lượt nên
 *    không chạm cột giây. Còn SSIM/PSNR thì đo bằng **ffmpeg SIDECAR của bản cài**, không phải
 *    ffmpeg trên PATH — đúng bẫy §N-ter-1.
 */

/* ══════════════════════════════════════════════════════════════════════════════════════════
   BẢNG A · «CẤU HÌNH NÀO GẦN BẢN ĐÚNG HƠN» — 864×480 · 39 khung · F2V ảnh chân dung thật
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/**
 * Một hàng của bảng A: có MỐC HỘI TỤ nên đo được «gần bản đúng tới đâu».
 *
 * `ssimVsOracle` = SSIM của lượt này so với lượt hội tụ (30 bước · 50 lớp · reuse 1) — càng gần
 * 1 càng gần thứ mà mức High cho ra.
 */
export interface BenchQualityRun {
  readonly steps: number;
  readonly ditLayers: number;
  readonly denoiseReuse: number;
  /** Giây tường, cả lượt. ĐỌC ĐỂ BIẾT CỠ, KHÔNG ĐỂ SO NHANH/CHẬM — xem «bài học thứ hai». */
  readonly wallS: number;
  /** `null` ở chính hàng làm mốc hội tụ. */
  readonly ssimVsOracle: number | null;
}

export const BENCH_A_WIDTH = 864;
export const BENCH_A_HEIGHT = 480;
export const BENCH_A_FRAMES = 39;
export const BENCH_A_DATE = '2026-08-30';

/**
 * 15 lượt sinh THẬT (mũi H3-KHẢO 30/08; biên bản nháp đã bỏ cùng lịch sử Git cũ — lệnh nguyên văn từng hàng
 * không còn, dựng lại bằng chính bàn này).
 *
 * ĐỌC BẢNG NÀY THEO CỘT `ditLayers`, KHÔNG theo cột `steps` — đó là bài học đắt nhất của lượt
 * đo: suýt kết luận «reuse 2 làm hỏng chất» vì trộn hai biến (so `s20 r2 l45` = 0,9037 với
 * `s20 r1 l50` = 0,9651). Thêm đúng một hàng `s20 r2 l50` = 0,9666 là lộ ra thủ phạm là LAYERS.
 *
 * ⚠️ VÀ MỘT ĐÍNH CHÍNH PHẢI ĐỌC KÈM: hàng `s20 r2 l50` = 0,9666 so với `s20 r1 l50` = 0,9651
 * KHÔNG phải bằng chứng «reuse 2 tốt hơn reuse 1». Hai số cách nhau 0,0015 trên một thước đo mà
 * chính sổ này khai là thước đo giới hạn, ở MỘT điểm đo, ở MỘT khổ không phải khổ app dùng. Cái
 * `reuse 2` thật sự làm là bỏ 9 trong 20 lượt DiT (README dòng 190), và README dòng 118 dặn
 * thẳng đừng làm thế ở ngân sách nhỏ. Bản ship đi theo mặc định công bố: reuse 1 ở cả ba mức.
 */
export const BENCH_A: readonly BenchQualityRun[] = Object.freeze([
  /* ── layers 50 · reuse 1 — đường cong hội tụ đầy đủ ─────────────────────────────────── */
  Object.freeze({ steps: 6, ditLayers: 50, denoiseReuse: 1, wallS: 82.5, ssimVsOracle: 0.9307 }),
  Object.freeze({ steps: 8, ditLayers: 50, denoiseReuse: 1, wallS: 84.1, ssimVsOracle: 0.9324 }),
  Object.freeze({ steps: 10, ditLayers: 50, denoiseReuse: 1, wallS: 92.2, ssimVsOracle: 0.9488 }),
  Object.freeze({ steps: 12, ditLayers: 50, denoiseReuse: 1, wallS: 108.0, ssimVsOracle: 0.9483 }),
  Object.freeze({ steps: 16, ditLayers: 50, denoiseReuse: 1, wallS: 143.6, ssimVsOracle: 0.9572 }),
  Object.freeze({ steps: 20, ditLayers: 50, denoiseReuse: 1, wallS: 205.1, ssimVsOracle: 0.9651 }),
  /* MỐC HỘI TỤ — cũng chính là bộ số của mức `high`. */
  Object.freeze({ steps: 30, ditLayers: 50, denoiseReuse: 1, wallS: 264.0, ssimVsOracle: null }),

  /* ── layers 50 · reuse 2 — rẻ hơn, KHÔNG thua ───────────────────────────────────────── */
  Object.freeze({ steps: 6, ditLayers: 50, denoiseReuse: 2, wallS: 91.4, ssimVsOracle: 0.9263 }),
  Object.freeze({ steps: 10, ditLayers: 50, denoiseReuse: 2, wallS: 99.8, ssimVsOracle: 0.9315 }),
  Object.freeze({ steps: 14, ditLayers: 50, denoiseReuse: 2, wallS: 113.5, ssimVsOracle: 0.9351 }),
  Object.freeze({ steps: 20, ditLayers: 50, denoiseReuse: 2, wallS: 135.8, ssimVsOracle: 0.9666 }),

  /* ── layers 45 — BỎ 5 BLOCK DiT, đóng đinh ở 0,903 bất kể steps. Đây là bộ số bị LOẠI. ── */
  Object.freeze({ steps: 6, ditLayers: 45, denoiseReuse: 2, wallS: 77.5, ssimVsOracle: 0.9025 }),
  Object.freeze({ steps: 10, ditLayers: 45, denoiseReuse: 2, wallS: 102.5, ssimVsOracle: 0.9033 }),
  Object.freeze({ steps: 20, ditLayers: 45, denoiseReuse: 2, wallS: 143.7, ssimVsOracle: 0.9037 }),
  Object.freeze({ steps: 10, ditLayers: 45, denoiseReuse: 1, wallS: 113.0, ssimVsOracle: 0.9059 }),
]);

/* ══════════════════════════════════════════════════════════════════════════════════════════
   BẢNG B · «Ở KHỔ THẬT THÌ MẤT BAO NHIÊU GIÂY» — 1344×768 · 124 khung
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/**
 * TRỐNG, VÀ TRỐNG LÀ CÂU TRẢ LỜI TRUNG THỰC DUY NHẤT HÔM NAY.
 *
 * Chưa ai đo ba bộ số đang ship ở khổ app thật sự dùng. Một mũi sáng 30/08 đã bắt đầu bảng này
 * rồi bị dừng giữa chừng vì nó ăn hơn hai tiếng GPU 100% trên MÁY SẢN XUẤT của Đại ca; lệnh
 * đứng: «việc test là của tôi, không phải của bạn». Nên bảng để trống, và gate KHÔNG đòi nó.
 *
 * ĐỔ SỐ VÀO ĐÂY BẰNG CÁCH NÀO: `npm run minimax:do-preset` (xem `docs/WS-MINIMAX.md` §8).
 * Nó in ra một bảng đọc được ngay, và mỗi hàng của bảng ấy điền thẳng vào mảng dưới đây.
 *
 * KHI ĐIỀN, NHỚ MỘT ĐIỀU: các lượt phải chạy LIỀN NHAU trong MỘT phiên. Cùng một cấu hình đo
 * hai NGÀY khác nhau đã cho **887,9 s** và **1057,0 s** — lệch 19%. Một luận điểm «nhanh hơn
 * 8%» so giữa hai phiên là luận điểm chết chìm trong nhiễu. Và phải có một hàng CHẠY LẠI MỐC
 * ĐẦU ở cuối phiên để bắt lấy trôi trong phiên.
 */
export interface BenchCostRun {
  /** Mức mà hàng này nói về. */
  readonly muc: 'draft' | 'balanced' | 'high';
  readonly steps: number;
  readonly ditLayers: number;
  readonly denoiseReuse: number;
  /** Giây tường cả lượt. */
  readonly wallS: number;
  /** `H3 DiT / GPU Euler denoise` trong nhật ký hồ sơ. Đây là chỗ số bước ăn tiền. */
  readonly denoiseS: number;
  /** `video VAE decoder` — GẦN NHƯ HẰNG SỐ, không phụ thuộc bước lẫn lớp. Phần tiết kiệm ở
   *  denoise bị chính hằng số này pha loãng, nên phần trăm phải nói trên TỔNG. */
  readonly vaeDecodeS: number;
  /** RAM đỉnh của tiến trình, GB. */
  readonly peakRamGb: number;
}

export const BENCH_B_WIDTH = 1344;
export const BENCH_B_HEIGHT = 768;
export const BENCH_B_FRAMES = 124;

export const BENCH_B: readonly BenchCostRun[] = Object.freeze([]);

/* ══════════════════════════════════════════════════════════════════════════════════════════
   TRA CỨU — dùng bởi gate `check:minimax:preset-bench`, không phải bởi mã chạy
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/** Bảng A có hàng nào đúng ba số này không. */
export function timHangA(
  steps: number,
  ditLayers: number,
  denoiseReuse: number,
): BenchQualityRun | undefined {
  return BENCH_A.find(
    (r) => r.steps === steps && r.ditLayers === ditLayers && r.denoiseReuse === denoiseReuse,
  );
}

/** Bảng B có hàng nào đúng ba số này không. */
export function timHangB(
  steps: number,
  ditLayers: number,
  denoiseReuse: number,
): BenchCostRun | undefined {
  return BENCH_B.find(
    (r) => r.steps === steps && r.ditLayers === ditLayers && r.denoiseReuse === denoiseReuse,
  );
}
