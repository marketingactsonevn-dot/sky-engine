/**
 * BẢN ĐỒ PHA CỦA H3 — trọn vòng đời một lượt render, và cách nó thành MỘT phần trăm không nói dối.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * VÌ SAO FILE NÀY RA ĐỜI (mũi H3 28/08 — ca của Đại ca)
 *
 * Đại ca render 5 giây · 16:9 · Draft và thấy: thanh tiến độ chạy tới **100%**, khung xem hiện
 * một tấm ảnh TRÔNG NHƯ KẾT QUẢ, bấm phát thì không phát được, rồi trạng thái nhảy sang
 * «audio VAE», chạy thêm một đoạn, và **thất bại**. Không có gì trong đó là ngẫu nhiên:
 *
 *   · Bản cũ vẽ «phần trăm CỦA PHA HIỆN TẠI». Pha `denoise enqueue` chạy hết 10/10 bước → 100%.
 *     Nhưng lúc đó lượt render mới đi được ~82% thời gian: còn audio VAE, còn video VAE decode,
 *     còn FFmpeg. Một thanh 100% giữa chừng không phải «lạc quan», nó là SAI.
 *   · Tấm ảnh «như đã xong» là khung xem-trước của bước denoise cuối (nay tắt mặc định — xem
 *     `preview_denoise` trong minimax.rs). Nó không phải video, nên tất nhiên không phát được.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * SỐ ĐO THẬT — CHÍNH ca của Đại ca (1344×768 · 124 frame · Draft 10 bước · reuse 2 · Fast),
 * chạy qua bridge thật, nhật ký `phien.log` (mũi H3 28/08). Trọng số dưới đây lấy từ lượt
 * NGHIỆM THU với mặc định MỚI (xem-trước tắt) — tổng 887,9 giây:
 *
 *   prepare + tokenizer + text encoder + refine text        7,9 s    0,9%
 *   precompute AdaLN                                        7,9 s    0,9%
 *   load transformer core                                   8,5 s    1,0%
 *   video VAE load                                          2,3 s    0,3%
 *   denoise (10 bước)                                     651,6 s   73,4%
 *   audio VAE                                               1,0 s    0,1%   ← CHỈ một giây!
 *   video VAE decode (h3 KHÔNG phát event nào)             208,0 s   23,4%  ← hoàn toàn CÂM
 *   deliver frames + FFmpeg                                 0,7 s    0,1%
 *
 * ĐO LẠI 29/08 TRÊN MÁY SẠCH (`uptime` trước khi đo: load 4,3 → 2,7; không một tiến trình lạ).
 * Lượt này CHẠY XONG và LƯU ĐƯỢC FILE — tổng 1057,0 giây. Tỉ lệ gần như trùng khít lượt trên,
 * tức bảng dưới đây KHÔNG phải một lần đo may mắn:
 *
 *                          28/08 (887,9 s)      29/08 máy sạch (1057,0 s)
 *   denoise                  651,6 s  73,4%       787,5 s  74,5%
 *   audio VAE                  1,0 s   0,1%         0,6 s   0,1%
 *   video VAE decode         210,3 s  23,7%       246,9 s  23,4%
 *
 * VÀ MỘT KẾT LUẬN NGƯỢC VỚI GIẢ THIẾT: máy sạch KHÔNG nhanh hơn — nó chậm hơn 19%. Tám vòng
 * lặp mồ côi đêm 28/08 ăn CPU, mà lượt render này nghẽn ở GPU (denoise + VAE decode = 98% thời
 * gian). Nên «chậm» ở đây là bản chất của khổ 1344×768, không phải hệ quả của máy bận: chênh
 * lệch giữa hai lượt cùng thiết lập là dao động thường, không phải một lời giải thích.
 *
 * Hai dòng in đậm giải thích trọn vẹn lời kể của Đại ca: «audio VAE» chạy MỘT giây rồi màn hình
 * ĐỨNG YÊN ở 100% suốt ba phút rưỡi — vì pha sau nó không nói một tiếng nào. Bridge nay tự đặt
 * mốc `video VAE decode` cho đoạn ấy (main.c, `on_progress`) và phát tiến độ giao khung thật.
 * (Lượt ĐỐI CHỨNG với xem-trước bật: 1189,5 giây — 301,6 giây đắt hơn cho đúng mười tấm BMP.)
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * LUẬT CỦA BẢNG NÀY
 *   · Trọng số là TỈ LỆ THỜI GIAN ĐO ĐƯỢC, không phải «chia đều cho đẹp». Chia đều thì thanh
 *     phóng tới 60% trong 20 giây rồi bò suốt 15 phút — cùng một kiểu nói dối, hướng ngược lại.
 *   · Pha LẠ (mode reference có thêm `Qwen vision`, `video VAE encoder`…) KHÔNG được làm thanh
 *     tụt hay nhảy: nó giữ nguyên nấc đang đứng. Thà đứng im còn hơn nhảy loạn.
 *   · Thanh KHÔNG BAO GIỜ chạm 100% trước sự kiện `done`. 100% là lời hứa «file đã nằm trên
 *     đĩa»; chỉ `done` mới được phép nói câu đó.
 *   · Trần dưới 100 và tính đơn điệu do `overallPercent` giữ — không rải logic ấy ra component.
 */

/** Một nấc của vòng đời: mã pha THÔ của h3 + phần thời gian nó chiếm. */
export interface H3PhaseWeight {
  /** Mã pha nguyên văn bridge phát ra. Nhiều mã cùng một nấc thì lặp nấc, xem `aliases`. */
  readonly phase: string;
  /** Tỉ lệ thời gian đo được (tổng = 1). */
  readonly weight: number;
  /** Mã khác cùng nấc — `preview VAE load` / `video VAE load` là hai nhánh loại trừ nhau. */
  readonly aliases?: readonly string[];
}

/**
 * Bảng nấc theo ĐÚNG thứ tự h3 chạy (h3.c ở pin đang link: 1018 → 1395 → 1449 → 1540 → 1577 →
 * 1594 → 1605 → 1655 → 1669). Trọng số lấy từ lượt đo mặc định MỚI (xem-trước TẮT).
 */
export const H3_PHASES: readonly H3PhaseWeight[] = Object.freeze([
  Object.freeze({ phase: 'prepare', weight: 0.001 }),
  Object.freeze({ phase: 'tokenizer', weight: 0.001 }),
  Object.freeze({ phase: 'text encoder', weight: 0.008 }),
  Object.freeze({ phase: 'refine text', weight: 0.001 }),
  Object.freeze({ phase: 'precompute AdaLN', weight: 0.009 }),
  Object.freeze({ phase: 'load transformer core', weight: 0.010 }),
  Object.freeze({
    phase: 'video VAE load',
    weight: 0.003,
    aliases: Object.freeze(['preview VAE load']),
  }),
  Object.freeze({
    phase: 'denoise enqueue',
    weight: 0.730,
    aliases: Object.freeze(['denoise']),
  }),
  Object.freeze({ phase: 'audio VAE', weight: 0.001 }),
  Object.freeze({ phase: 'video VAE decode', weight: 0.234 }),
  Object.freeze({ phase: 'deliver frames', weight: 0.001 }),
  Object.freeze({ phase: 'FFmpeg', weight: 0.001 }),
]);

/** Nấc của một mã pha; -1 nếu bảng không biết mã ấy. */
export function phaseIndex(phase: string): number {
  return H3_PHASES.findIndex(
    (p) => p.phase === phase || (p.aliases?.includes(phase) ?? false),
  );
}

/** Phần trăm ĐÃ QUA trước khi bước vào nấc `index`. */
function prefixWeight(index: number): number {
  let tong = 0;
  for (let i = 0; i < index; i += 1) tong += H3_PHASES[i].weight;
  return tong;
}

/** Trần của thanh khi chưa `done` — xem luật ở đầu file. */
export const H3_PROGRESS_CAP = 99;

/**
 * (pha, completed, total) + phần trăm TRƯỚC ĐÓ → phần trăm của CẢ LƯỢT.
 *
 * `total <= 0` là pha KHÔNG ĐO ĐƯỢC (bridge phát `video VAE decode` 0/0 cho đoạn câm của h3):
 * đứng ở đầu nấc chứ không bịa một tỉ lệ. `previous` giữ tính đơn điệu — h3 phát xen kẽ vài mã
 * pha (`denoise enqueue` rồi `denoise`) và một mã lạ không được kéo thanh lùi.
 */
export function overallPercent(
  phase: string,
  completed: number,
  total: number,
  previous: number,
): number {
  const idx = phaseIndex(phase);
  if (idx < 0) return Math.min(previous, H3_PROGRESS_CAP); // pha lạ: đứng im
  const trong = H3_PHASES[idx].weight;
  const trong_pha = total > 0 ? Math.min(Math.max(completed / total, 0), 1) : 0;
  const ti_le = prefixWeight(idx) + trong_pha * trong;
  const phan_tram = Math.round(ti_le * 100);
  return Math.min(Math.max(phan_tram, previous, 0), H3_PROGRESS_CAP);
}
