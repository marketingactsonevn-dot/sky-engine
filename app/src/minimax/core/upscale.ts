/**
 * PHÉP CỦA MODE «PHÓNG TO» — thuần, không React, không IPC (mũi UPSCALE 28/08).
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * ĐÂY LÀ BẢN SAO CÓ CHỦ ĐÍCH CỦA HAI HẰNG BÊN RUST — và có gate canh cho khỏi lệch
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Trần khổ nằm ở `src-tauri/src/minimax/phongto.rs` vì Rust là nơi TỪ CHỐI thật (lệnh nhận số
 * từ JS thì phải tự soát). Nhưng UI cần biết trần TRƯỚC khi bấm, để tắt nút 4× kèm lý do thay
 * vì mời người ta bấm rồi ném lỗi vào mặt. Hai bản của một con số là hai bản sẽ lệch, nên
 * `check:minimax:upscale` đọc thẳng hai hằng trong file Rust và bắt chúng phải bằng hai hằng
 * dưới đây — lệch một chữ số là gate đỏ.
 *
 * VÌ SAO 8192 VÀ 4096 (số ĐO, không phải số tra bảng): `hevc_videotoolbox` mã được tới 8192 mỗi
 * cạnh; `h264_videotoolbox` chết ở 4224×2304 với `-22 Invalid argument` dù 4096×4096 thì chạy
 * — tức trần của nó là MỖI CẠNH 4096, không phải theo tổng pixel. Đo tay 28/08 trên đúng
 * binary đóng kèm; khối chú thích đầu `phongto.rs` giữ bảng đo.
 *
 * BỘ MẶC ĐỊNH `lanczos` KHÔNG PHẢI AI: `scale=…:flags=lanczos` + một nhát `unsharp` nhẹ, nội
 * suy những gì đã có ra khổ lớn hơn, KHÔNG dựng thêm chi tiết — mọi câu chữ trên UI phải nói
 * đúng thế. Bộ `ai` (Real-ESRGAN) ở khối «BỘ PHÓNG AI» bên dưới.
 */

import type { MiniMaxUpscaleFactor } from './types';

/** Trần MỖI CẠNH của cả đường ống (hevc). Khớp `TRAN_MOI_CANH` bên Rust — gate đối chiếu. */
export const MAX_SIDE_PX = 8192;

/** Trần MỖI CẠNH của h264; trên mức này đường ống tự sang hevc. Khớp `TRAN_MOI_CANH_H264`. */
export const MAX_SIDE_H264_PX = 4096;

/** Hai mức phóng bày trên UI. Khớp `MUC_PHONG_HOP_LE` bên Rust — gate đối chiếu. */
export const UPSCALE_FACTORS: readonly MiniMaxUpscaleFactor[] = Object.freeze([2, 4]);

export const DEFAULT_UPSCALE_FACTOR: MiniMaxUpscaleFactor = 2;

/** Khổ nguồn đo được — đúng ba số UI cần để nói «sẽ ra bao nhiêu». */
export interface UpscaleSourceSize {
  width: number;
  height: number;
}

/**
 * Khổ RA của một mức phóng, hoặc `null` khi mức đó không dùng được cho video này.
 *
 * GƯƠNG TỪNG DÒNG của `phongto::kho_ra` bên Rust, kể cả phép làm chẵn bằng cách HẠ xuống
 * (yuv420p lấy mẫu màu 2×2 nên cạnh lẻ là lỗi encoder). Lệch một dòng thì UI khoe một con số
 * mà file ra không mang — đúng loại nói dối im lặng mà cả mũi này viết ra để tránh.
 */
export function upscaleTargetSize(
  source: UpscaleSourceSize | null,
  factor: MiniMaxUpscaleFactor,
): UpscaleSourceSize | null {
  if (source === null) return null;
  const { width, height } = source;
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return null;
  if (!UPSCALE_FACTORS.includes(factor)) return null;
  // `& ~1` trên số dương là «hạ xuống chẵn» — cùng phép `& !1` của Rust.
  const w = (width * factor) & ~1;
  const h = (height * factor) & ~1;
  if (w <= 0 || h <= 0 || w > MAX_SIDE_PX || h > MAX_SIDE_PX) return null;
  return { width: w, height: h };
}

/**
 * Mức phóng này có dùng được cho khổ nguồn đang có không.
 *
 * CHƯA BIẾT KHỔ NGUỒN (`source === null`, tức chưa chọn file hoặc chưa khám xong) thì trả
 * `true`: mờ một nút vì CHƯA ĐO ĐƯỢC là nói dối theo chiều ngược lại — người dùng đọc thành
 * «mức này không hợp với video của tôi» trong khi sự thật là «app chưa biết». Cửa chặn thật
 * vẫn còn nguyên ở Rust.
 */
export function isFactorAvailable(source: UpscaleSourceSize | null, factor: MiniMaxUpscaleFactor): boolean {
  if (source === null) return true;
  return upscaleTargetSize(source, factor) !== null;
}

/** Micro-giây (đơn vị của dòng `time=` FFmpeg và của Rust) → giây, làm tròn 2 chữ số. */
export function secondsFromMicros(us: number): number {
  if (!Number.isFinite(us) || us <= 0) return 0;
  return Math.round((us / 1_000_000) * 100) / 100;
}

/**
 * Phần trăm của một lượt phóng to, hoặc `null` khi KHÔNG đo được thời lượng nguồn.
 *
 * `null` là một câu trả lời thật và UI phải vẽ nó thành thanh KHÔNG XÁC ĐỊNH — cùng bài học
 * §I-bis mục 11 của `docs/BAY-FAST-CUT.md`: một thanh đứng ở 0% suốt lượt trông y hệt một app treo, còn một phần
 * trăm chia cho 0 thì là số bịa.
 */
export function upscalePercent(outUs: number, totalUs: number): number | null {
  if (!Number.isFinite(totalUs) || totalUs <= 0) return null;
  if (!Number.isFinite(outUs) || outUs < 0) return 0;
  return Math.max(0, Math.min(100, Math.round((outUs / totalUs) * 100)));
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   BỘ PHÓNG AI (HM-AI-30, 24/09) — lựa chọn THỨ HAI, không thay đường Lanczos
   ══════════════════════════════════════════════════════════════════════════════════════════
   `lanczos` vẫn là mặc định và vẫn mang câu «không phải AI». `ai` là Real-ESRGAN compact chạy trên
   từng khung (Rust `minimax/phongto_ai.rs` → engine Python `retouch/phong_to_video.py`). Nút «AI»
   CHỈ bấm được khi Rust báo có model + engine (luật KHÔNG NÚT GIẢ); lý do mờ đi theo thứ tự sửa. */

/** Tên file trọng số — khớp `TEN_MODEL_VIDEO` bên Rust (`esrgan.rs`); gate đối chiếu. */
export const UPSCALE_AI_MODEL_FILE = 'realesr-general-x4v3.onnx';

export type LyDoKhongAi = 'desktop' | 'checking' | 'engine' | 'model';

/**
 * Vì sao lựa chọn «AI» chưa bấm được, hoặc `null` khi bấm được. Thứ tự: không phải bản cài → đang
 * hỏi → thiếu engine (tải model cũng vô ích) → thiếu model.
 */
export function lyDoKhongAi(coModel: boolean | null, coEngine: boolean | null, desktop: boolean): LyDoKhongAi | null {
  if (!desktop) return 'desktop';
  if (coModel === null || coEngine === null) return 'checking';
  if (!coEngine) return 'engine';
  if (!coModel) return 'model';
  return null;
}
