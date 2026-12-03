/**
 * ĐỌC FILE NHẠC → PCM MONO → DÒ NHỊP (mũi C, phiên 3, 23/08/2026).
 *
 * ĐÂY LÀ PHẦN BẨN. Ba việc, đúng thứ tự: tải byte của file nhạc, giải mã + trộn mono + tái lấy
 * mẫu về 22050 Hz trong webview, rồi đẩy PCM qua cầu `engine/beatAnalysis.ts`. Toán học nằm ở
 * `core/nhip.ts` (thuần, gate chạy được dưới Node); mã ở đây chạm `fetch`, `AudioContext` và
 * `window`, nên nó KHÔNG được chứa một dòng logic nào đáng kiểm.
 *
 * VÌ SAO GIẢI MÃ TRONG WEBVIEW CHỨ KHÔNG QUA FFMPEG:
 *   · `OfflineAudioContext.decodeAudioData` tự trộn mono và tự tái lấy mẫu về đúng `sampleRate`
 *     của context — ba việc trong một lời gọi, không thêm mã.
 *   · Không cần một lệnh Rust mới, và quan trọng hơn: KHÔNG PHẢI ĐỤNG `cut/engine/ffmpegArgs.ts`.
 *     Mọi thay đổi ở đó phải trùng byte với fixture argv (`npm run check:cut:args`), nên «thêm
 *     một đường giải mã cho tiện» ở đó là đổi lấy rủi ro không cần thiết.
 *   · CSP của app đã cho phép: `connect-src` có `asset:` và `http://asset.localhost`
 *     (`tauri.conf.json`), tức `fetch(convertFileSrc(path))` chạy được trong bản cài.
 *
 * ĐƯỜNG LUI NẾU WKWEBVIEW ĐUỐI (chưa xảy ra, ghi sẵn để lần sau khỏi điều tra lại): giải mã
 * bằng ffmpeg sidecar qua một lệnh Rust, và lúc đó mới mở `ffmpegArgs.ts` — THÊM hàm mới, tuyệt
 * đối không sửa hàm cũ.
 */
/*
 * ĐƯỜNG GIẢI MÃ DỜI SANG `services/giaiMaAmThanh.ts` NGÀY 30/08 (mũi F1 — dải sóng âm thật trên
 * timeline), và đó là TOÀN BỘ phần mũi ấy đụng vào file này.
 *
 * `SR_PHAN_TICH` · `TRAN_GIAY` · `coWebAudio` · `taiByte` · `giaiMaMono` không đổi một dòng nào,
 * chỉ đổi chỗ ở — cùng với chú thích của chúng. Lý do (vòng import qua `host.ts` làm 18 gate đỏ)
 * viết đủ ở đầu file mới. Ở đây CHỈ re-export để mọi người gọi cũ không phải sửa gì, và để
 * `nhipService` vẫn là cái tên duy nhất người sau cần nhớ cho chuỗi «file nhạc → nhịp».
 *
 * Điều KHÔNG đổi: `doNhipTuFile` vẫn là đường duy nhất đi tới engine. `songService` chỉ dùng hai
 * bước đầu rồi tự đi tiếp bằng toán thuần ở `core/song.ts` — nó không gọi engine, không gọi IPC.
 */
import {
  coWebAudio,
  giaiMaMono,
  SR_PHAN_TICH,
  taiByte,
  TRAN_GIAY,
} from './giaiMaAmThanh';

export { coWebAudio, giaiMaMono, SR_PHAN_TICH, taiByte, TRAN_GIAY };

import { doNhipQuaEngine, type KetQuaDoNhip } from '../engine/beatAnalysis';

/**
 * `thoiLuong` đi kèm CẢ KHI THẤT BẠI (khi giải mã đã xong) — và đó không phải trường thừa.
 *
 * Engine chết là ca mà panel vẫn hứa «gõ tay BPM để dựng». Lời hứa ấy chỉ giữ được nếu app
 * biết BÀI NHẠC DÀI BAO NHIÊU — không có nó thì `luoiNhipDeu` không dựng nổi một mốc nào và
 * ô gõ tay BPM thành một ô không làm gì. Con số ấy đã nằm sẵn trong tay sau bước giải mã, chỉ
 * là trước đó bị vứt đi cùng nhánh lỗi.
 */
export type KetQuaNhip =
  | KetQuaDoNhip
  | { ok: false; lyDo: 'khongDocDuoc' | 'khongGiaiMaDuoc' | 'quaDai'; chiTiet?: string };

/** Kết quả + độ dài bài (giây) khi đã giải mã được, kể cả lượt engine từ chối. */
export interface KetQuaNhipKemDoDai {
  ket: KetQuaNhip;
  thoiLuong: number;
}

/**
 * Toàn bộ chuỗi: file nhạc → `PhanTichNhac`.
 *
 * Không ném. Mọi thất bại thành một `lyDo` để panel nói ĐÚNG một câu cho ĐÚNG một nguyên nhân
 * (§I-9: «engine hỏng» và «engine không gọi được» là hai màn hình khác nhau, và ở đây còn có
 * thêm «file nhạc đọc không được», thứ chẳng liên quan gì tới engine).
 */
export async function doNhipTuFile(
  sourcePath: string | undefined,
  audioUrl: string,
): Promise<KetQuaNhipKemDoDai> {
  if (!coWebAudio()) {
    return { ket: { ok: false, lyDo: 'khongGiaiMaDuoc', chiTiet: 'no-web-audio' }, thoiLuong: 0 };
  }

  let byte: ArrayBuffer;
  try {
    byte = await taiByte(sourcePath, audioUrl);
  } catch (e) {
    return { ket: { ok: false, lyDo: 'khongDocDuoc', chiTiet: String(e) }, thoiLuong: 0 };
  }

  let pcm: Float32Array;
  try {
    pcm = await giaiMaMono(byte);
  } catch (e) {
    return { ket: { ok: false, lyDo: 'khongGiaiMaDuoc', chiTiet: String(e) }, thoiLuong: 0 };
  }
  const thoiLuong = pcm.length / SR_PHAN_TICH;
  if (pcm.length > TRAN_GIAY * SR_PHAN_TICH) return { ket: { ok: false, lyDo: 'quaDai' }, thoiLuong };

  return { ket: await doNhipQuaEngine(pcm, SR_PHAN_TICH), thoiLuong };
}
