/**
 * Đồ nghề chung của các gate sóng âm (`check:cut:song`, `check:cut:songfade`, `check:cut:song:signed`).
 *
 * Các phép trục thời gian / độ nhoè / im lặng hỏi một câu MỘT CHIỀU («cột này to bao nhiêu»), còn app
 * vẽ bao hình CÓ DẤU. Hai hàm dưới là cầu nối DUY NHẤT giữa hai thứ ấy, và cả hai đều đi qua ĐÚNG
 * đường của app (`cucTriTungO` → `baoHinhCoDau`) — gate đo cái app chạy, không đo một bản sao.
 */
import { baoHinhCoDau, cucTriTungO, type SongCoDau } from '../../src/cut/core/song';

/** Biên độ một cột = max(đỉnh trên, |đáy|), 0…1. */
export function bienDo(bh: SongCoDau): Float32Array {
  return Float32Array.from(bh.max, (tren, k) => Math.max(tren, -bh.min[k]));
}

/**
 * Bao hình của app quy về biên độ. `mau` là PCM thô ở `hz` (mỗi mẫu thành một ô kim tự tháp) hoặc
 * một kim tự tháp `cucTriTungO` sẵn có ở `hz`.
 */
export function baoHinh(
  mau: Float32Array | SongCoDau,
  hz: number,
  soCot: number,
  rongPx: number,
  tuGiay: number,
  daiGiay: number,
): Float32Array {
  const thap = mau instanceof Float32Array ? cucTriTungO(mau, hz, hz) : mau;
  return bienDo(baoHinhCoDau(thap, hz, soCot, rongPx, tuGiay, daiGiay));
}

/** Bao hình ĐỐI XỨNG dựng tay cho các phép vẽ: đỉnh trên = v, đáy = −v. */
export function doiXung(v: ArrayLike<number>): SongCoDau {
  const max = Float32Array.from(v);
  return { max, min: max.map((x) => -x), length: max.length };
}
