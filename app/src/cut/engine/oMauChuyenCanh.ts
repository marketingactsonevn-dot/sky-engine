/**
 * Ô XEM MẪU CHUYỂN CẢNH — argv thuần (HM-FC-13).
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * VÌ SAO CẦN Ô NÀY
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Khung xem lớn vẽ lại được đúng HAI kiểu chuyển cảnh — chìm qua đen/trắng, bằng một tấm màn
 * (`core/chuyenCanh.ts › manChuyenCanhTai`). Hai mươi kiểu còn lại cần HÌNH B trong cùng khung, thứ
 * một thẻ `<video>` không có, nên khung xem cắt thẳng qua mối nối và gắn nhãn «chưa vẽ được». Với
 * hai mươi hai cái tên như «hblur», «radial», «coverleft», chọn mù là chọn bừa. Ô này dựng một đoạn ngắn
 * BẰNG CHÍNH FFMPEG: khung A đứng yên → chuyển cảnh → khung B đứng yên, rồi lặp.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * MỘT MẮT LỌC, HAI KHÁCH
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Chuỗi chuyển cảnh ở đây là `chuoiChuyenCanh` — đúng hàm mà `buildXfadeArgs` gọi cho mối nối thật (kiểu
 * `xfade` ⇒ một mắt `matXfade`; «tim»/«loesang» ⇒ đồ thị cửa sổ của `chuyenCanhRieng.ts`). Ô mẫu chỉ
 * sai khi file ra cũng sai. `check:cut:chuyencanh` khối D đo điều đó bằng pixel: khung giữa ô mẫu
 * vs khung giữa file nối thật (nguồn tĩnh, cùng khổ) ≥ 45 dB cho TỪNG kiểu, và một đối chứng khác
 * kiểu phải tụt xa dưới ngưỡng.
 *
 * Hai điều ô mẫu KHÔNG làm, và dòng chú dưới ô nói ra («Mẫu dựng bằng FFmpeg trên khung nguồn»):
 *   · khung A/B là khung NGUỒN (chưa màu, chưa chữ, chưa lớp phủ) — ô này để thấy CHUYỂN ĐỘNG của
 *     kiểu, không để duyệt màu (màu có ô mẫu riêng ở nhóm Màu);
 *   · hình đứng yên hai đầu — mối nối thật trộn hai đoạn đang chạy.
 *
 * HAI LƯỢT, HAI TẦNG CACHE (ở `NativeEngine.xemThuChuyenCanh`): lượt 1 trích HAI khung PNG (một
 * lệnh, đọc nguồn — đắt nhất, nhất là 4K HEVC GOP dài); lượt 2 dựng video từ hai PNG (vài chục ms ở
 * khổ ô). Đổi kiểu chỉ chạy lại lượt 2.
 *
 * Khung đóng viền đen vào khổ ô bằng `chuoiVienDen` — CÙNG phép mà mảnh của nhóm gộp nhận khi khổ
 * lệch (`normaliseForConcat`), nên clip dọc trong nhóm ngang hiện đúng hai dải đen như file ra.
 */
import { RONG_O_MAU, chuoiChuyenCanh, num } from './ffmpegArgs';
import { chan, chuoiVienDen } from './nenMo';
import { toFFmpegTime } from '../core/timecode';
import type { KieuChuyenCanh } from './types';

/** Hằng của ô mẫu — MỘT chỗ. */
export const O_MAU_CHUYEN_CANH = {
  /** Giây đứng yên ở HAI đầu (khung A trước, khung B sau) — đủ để mắt thấy «từ đâu tới đâu». */
  giu: 0.3,
  /** Khung/giây của ô. Tiến độ xfade tính theo GIÂY, nên số này chỉ đổi độ mượt, không đổi hình. */
  fps: 30,
  /** Khổ tối đa của ô (px) — bề ngang cùng ô mẫu màu; ô dọc bị chặn chiều cao để cột phải không dài ra. */
  rongToiDa: RONG_O_MAU,
  caoToiDa: 360,
} as const;

/**
 * Khổ ô theo tỉ lệ khung của nhóm (khổ của nguồn đầu — cùng luật `duToanNhomGop` chọn khổ nhóm).
 * Chưa biết khổ ⇒ 16:9. Luôn chẵn (yuv420p).
 */
export function khoOMauChuyenCanh(w?: number | null, h?: number | null): { rong: number; cao: number } {
  const { rongToiDa, caoToiDa } = O_MAU_CHUYEN_CANH;
  const tiLe = w && h && w > 0 && h > 0 ? w / h : 16 / 9;
  let rong: number = rongToiDa;
  let cao = rong / tiLe;
  if (cao > caoToiDa) {
    cao = caoToiDa;
    rong = cao * tiLe;
  }
  return { rong: chan(rong), cao: chan(cao) };
}

/**
 * LƯỢT 1 — trích HAI khung tham chiếu ra PNG trong MỘT lệnh ffmpeg (hai đầu vào, hai đầu ra).
 *
 * `-ss` đứng TRƯỚC `-i` (seek nhanh tới khung khoá rồi giải mã tới đúng giây — cùng lẽ `buildXemThuMauArgs`).
 * PNG chứ không JPEG: khung này còn đi qua một lượt nén nữa ở lượt 2; nén hai lần là bẩn hai lần.
 */
export function buildKhungThamChieuArgs(request: {
  a: { path: string; atSec: number };
  b: { path: string; atSec: number };
  rong: number;
  cao: number;
  raA: string;
  raB: string;
}): string[] {
  const { a, b, raA, raB } = request;
  const rong = chan(request.rong);
  const cao = chan(request.cao);
  const vien = chuoiVienDen(rong, cao);
  return [
    '-y',
    '-hide_banner',
    '-loglevel',
    'error',
    '-ss',
    toFFmpegTime(Math.max(0, a.atSec)),
    '-i',
    a.path,
    '-ss',
    toFFmpegTime(Math.max(0, b.atSec)),
    '-i',
    b.path,
    '-filter_complex',
    `[0:v]${vien},setsar=1[ka];[1:v]${vien},setsar=1[kb]`,
    '-map',
    '[ka]',
    '-frames:v',
    '1',
    '-update',
    '1',
    '-c:v',
    'png',
    raA,
    '-map',
    '[kb]',
    '-frames:v',
    '1',
    '-update',
    '1',
    '-c:v',
    'png',
    raB,
  ];
}

/**
 * LƯỢT 2 — video ô mẫu từ hai khung đã trích: A đứng `giu` giây → `chuoiChuyenCanh(…, giay, giu, …)` → B
 * đứng `giu` giây. Dài `giu + giay + giu`.
 *
 * `format=yuv420p` TRƯỚC `xfade`: mảnh thật của nhóm gộp tới mối nối ở yuv (không phải RGB của PNG),
 * và vài kiểu tính THEO MẶT PHẲNG (`fadegrays` lấy xám từ mặt Y, `fadeblack`/`fadewhite` đặt màu
 * theo từng mặt). Cho `xfade` ăn RGB là dựng một phép khác phép của file ra.
 */
export function buildOMauChuyenCanhArgs(request: {
  khungA: string;
  khungB: string;
  kieu: KieuChuyenCanh;
  giay: number;
  /** Khổ hai khung (đã đóng viền về đúng khổ này ở lượt 1) — hai kiểu riêng dựng mặt nạ theo khổ. */
  rong: number;
  cao: number;
  outputPath: string;
}): string[] {
  const { giu, fps } = O_MAU_CHUYEN_CANH;
  const d = Math.max(0.01, request.giay);
  const dai = num(giu + d);
  return [
    '-y',
    '-hide_banner',
    '-loglevel',
    'error',
    '-loop',
    '1',
    '-framerate',
    String(fps),
    '-t',
    dai,
    '-i',
    request.khungA,
    '-loop',
    '1',
    '-framerate',
    String(fps),
    '-t',
    dai,
    '-i',
    request.khungB,
    '-filter_complex',
    [
      '[0:v]format=yuv420p,setsar=1[a]',
      '[1:v]format=yuv420p,setsar=1[b]',
      ...chuoiChuyenCanh('a', 'b', 'v', request.kieu, d, giu, { rong: request.rong, cao: request.cao, fps }),
    ].join(';'),
    '-map',
    '[v]',
    '-an',
    '-c:v',
    'libx264',
    '-preset',
    'veryfast',
    '-crf',
    '16',
    '-pix_fmt',
    'yuv420p',
    '-movflags',
    '+faststart',
    request.outputPath,
  ];
}
