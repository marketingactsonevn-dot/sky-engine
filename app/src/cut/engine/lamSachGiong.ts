/**
 * ═════════════════════════════════════════════════════════════════════════════════════════════
 * LÀM SẠCH GIỌNG MC / PHÁT BIỂU — một FILE WAV MỚI cho một dải trên lane Audio (cụm C10)
 * ═════════════════════════════════════════════════════════════════════════════════════════════
 * Gộp HM-AI-08 (cách «file mới», không port mã) và HM-FC-17 (preset làm sạch giọng) thành MỘT việc, theo
 * cách chạm luật audio ít nhất: CHỈ tạo file mới, KHÔNG chèn một mắt lọc nào vào chuỗi tiếng gốc của clip
 * (`sourceAudioSteps` không đổi một byte), không đụng `core/nhacMoc.ts`, luật câm/mở tiếng, `tiengTachSang`,
 * đường trích `.m4a` — chuỗi tiếng gốc bất khả xâm phạm. Ducking chưa làm.
 *
 * ═══ VÌ SAO LÀ MỘT FILE, KHÔNG PHẢI MỘT CHUỖI LỌC TRÊN DẢI ═════════════════════════════════════
 * Ba lẽ, đều đo được: (1) `adeclick` chạy ~30× thời gian thực — nhét vào `musicSteps` là mỗi lượt xuất
 * clip trả lại giá ấy cho CÙNG một tiếng; (2) khung xem thử là thẻ `<audio>` — không có đường nào cho nó
 * nghe một chuỗi lọc ffmpeg; một FILE thì cả hai đường (xem + xuất) đọc chung, luật «xem thử = xuất»
 * đứng vững mà không phải viết bản lọc thứ hai bằng WebAudio; (3) chuẩn âm hai lượt cần ĐỌC HẾT tiếng
 * trước khi ghi — đúng cái mà một lượt xuất từng clip không làm được.
 *
 * ═══ THỨ TỰ CHUỖI — «thứ tự là phát hiện» ══════════════════════════════════════════════════════
 * Tham khảo Concat (AGPL-3.0, CHỈ ĐỌC, không chép mã) `test/enhance_voice.py:1-21` (thứ tự), `:286-328`
 * (chuỗi đánh bóng; limiter sau chuẩn âm ở `:323-325`), `test/README.md:44-53`, và
 * `src/crates/concat-effects/packages/concat.enhance-voice/effect.toml` (highpass → afftdn → deesser →
 * acompressor → alimiter). Mọi khâu ở đây là bộ lọc DỰNG SẴN của ffmpeg; số tham số là sự kiện đo đạc,
 * viết lại theo cách SKY.
 *   1. SỬA XUNG TRƯỚC (mổ xẻ): `adeclick` rồi `adynamicequalizer` dải thấp cho bật hơi. Xung và bật hơi
 *      là thứ «ngoài phân bố» của mọi bộ khử ồn — để khử ồn chạy trước là nó TRẢI xung ra khung bên cạnh.
 *   2. KHỬ ỒN GIỮA: `highpass` 75 Hz (ù nền đi trước để ước lượng ồn của `afftdn` không bị dải trầm chiếm),
 *      rồi `afftdn` ĐÚNG nấc «vừa» của clip (`THAM_SO_KHU_ON.vua` — một nguồn sự thật, không chép số).
 *   3. ĐÁNH BÓNG: `deesser` → ba mắt EQ (bùn 300 Hz −2 dB · rõ lời 2,8 kHz +1,5 dB · không khí shelf 9 kHz
 *      +2 dB) → `acompressor` 2,5:1. Nén SAU khử ồn: nén trước là nâng sàn ồn lên đúng lúc `afftdn` đã giả
 *      định `nf=-45` (lý do HM-FC-17 đảo thứ tự so với chỗ giữ `compand` trong `ffmpegArgs.ts`).
 *   4. CHUẨN ÂM SAU CÙNG, giới hạn đỉnh SAU chuẩn âm (limiter trước thì chuẩn âm không nâng được mức mà
 *      không đè trần — Concat `:323-325`).
 *
 * ═══ SỐ ĐO QUYẾT ĐỊNH THAM SỐ (24/09, sidecar 8.1.2, tiếng tổng hợp có đáp án) ═══════════════════════════
 * Nguồn số: một bàn đo một lần (không nằm trong kho) và gate `check:cut:lamsach` §E — E1…E6 canh lại phần tự
 * động được.
 *   · `adeclick` MẶC ĐỊNH (`t=2`): gate E1 19/20 xung nhân tạo hạ ≥ 12 dB (trung vị −36,9 dB; bỏ `adeclick` ⇒
 *     0/20); bàn đo 20/20, phụ âm bật t/k 20 ms mất −2,0 dB năng lượng. `t=3`/`t=4` giữ phụ âm hơn (−0,8 /
 *     −0,4 dB) và trên tín hiệu của bàn đo vẫn bắt 20/20, nhưng lượt dò nháp có ca xung đè lên chữ «s» thì
 *     chúng tụt còn 14/20 — chưa đủ bằng chứng để nới khỏi mặc định. Đánh đổi này đúng là rủi ro đặc tả ghi
 *     («de-click ăn phụ âm bật»); tai Boss chốt ở phiên chấm mù trên băng thật (`TAY-C11`).
 *   · `adynamicequalizer`: `threshold` là BIÊN ĐỘ TUYẾN TÍNH (mã ffmpeg `threshold_log = 20·log10(threshold)`),
 *     `ratio` là hệ số dB-trên-ngưỡng (không phải tỉ số nén). Bàn đo, bật hơi 95 Hz tổng hợp: `highpass` một
 *     mình −1,8 dB, cộng mắt này −2,9 dB; dải trầm của giọng −0,3 dB ở cả hai (mắt này không ăn giọng). YẾU —
 *     nợ ở `TRANG-THAI.md` (hàng «Làm sạch giọng»): khử bật hơi STFT trong engine chỉ mở khi tai Boss còn
 *     nghe bật hơi.
 *   · Xì: gate E6 — tỉ lệ năng lượng 5–9 kHz trên chữ «s» tổng hợp giảm −2,2 dB (đặc tả HM-FC-17 mong ≥ 3 dB
 *     trên băng THẬT; `deesser` giữ đúng `i=0.35` của nguồn, shelf 9 kHz +2 dB kéo ngược một phần). Chưa nới.
 *
 * ═══ CHUẨN ÂM: `ebur128` ĐO + `volume` + `alimiter`, KHÔNG `loudnorm` — ĐO RỒI MỚI CHỌN ═════════════
 * Chuẩn âm hai lượt cả băng (`matLoudnorm`) chạy `linear=true`, tức MỘT hệ số khuếch đại cho cả băng; ở
 * đây ta làm đúng phần ấy bằng `volume`, và để `alimiter` gánh đỉnh (cái mà `loudnorm` sẽ gánh bằng cách
 * rơi về chế độ động). Lý do là giá: `loudnorm` đổi mẫu lên 192 kHz để đo đỉnh thật — bàn đo, 5 phút
 * stereo: mắt đo `loudnorm` 6,8 s, `ebur128` 0,22 s (tải 5–7). Cả hai đo CÙNG một độ to tích hợp EBU R128.
 * Cả hai lượt của chuỗi này trên 5 phút đó: 13,7 s ⇒ ~2,7 s cho mỗi phút tiếng (chạy nền, có Huỷ).
 *
 * ═══ GỐC THỜI GIAN — MẮT ĐẦU TIÊN, VÀ ĐO RA LỖI THẬT TRƯỚC KHI CÓ NÓ ════════════════════════════════
 * File MỚI phải cùng hệ toạ độ «giây file» với nguồn, vì `sourceOffsetSec`/`sourceDurationSec`/`tocDo`
 * của dải, `mocNhac` của khung xem và `atrim` của `musicSteps` đều đọc hệ ấy. Đo: nguồn MP4 có luồng
 * tiếng bắt đầu ở 0,204 s; WAV trích trần mất khoảng ấy ⇒ exporter đọc nó SỚM 0,204 s (lệch môi). Với
 * `aresample=…:first_pts=0` đứng ĐẦU chuỗi, WAV được đệm im lặng đúng 0,204 s và lát `atrim` của exporter
 * trên WAV trùng lát trên MP4 gốc tới 1,2·10⁻⁷ (lượng tử 24 bit). Cùng mắt ấy đổi mẫu về 48 kHz để mọi
 * khâu sau (và `alimiter`) chạy ở đúng tần số của file ra.
 *
 * ĐỘ TRỄ (bàn đo, tương quan chéo): mọi mắt 0 mẫu TRỪ `afftdn` +1200 (25 ms, mọi nấc — xem `TRE_AFFTDN_MAU`)
 * và `alimiter` +240 khi thiếu `latency=1`. Cả hai được bù trong chuỗi. Gate E2 đo lát xuất THẬT qua
 * `buildAudioTracksArgs`: file sạch lệch nguồn MP4 1 mẫu; bỏ bù `afftdn` ⇒ +1201; bỏ `first_pts=0` ⇒ −9791
 * (−0,204 s). ⚠️ NGOÀI MỤC, ĐO RỒI (bàn đo, qua chính `buildCutArgs`): nấc «Khử ồn» của CHUỖI TIẾNG GỐC
 * clip (`THAM_SO_KHU_ON` trong `sourceAudioSteps`, không mắt bù nào) làm tiếng clip ra MUỘN 1200 mẫu = 25,0 ms
 * so với hình. Đã bù từ 24/09 (TAY-A22 phương án A) bằng CÙNG phép `treAfftdnMau` — xem `chuoiKhuOnTiengGoc`.
 */
import { PHIEN_BAN_LAM_SACH } from '../core/giongSach';
import { THAM_SO_KHU_ON, treAfftdnMau } from './ffmpegArgs';


/** Tần số mẫu của file ra — cùng số với `KHO_MAU_TIENG_CHUNG` của đường trộn. */
const TAN_SO_RA = 48000;

/**
 * ĐỘ TRỄ CỦA `afftdn` = sr/40 mẫu (25 ms) — ĐO RỒI MỚI BÙ. Mã ffmpeg 8.1.2 `af_afftdn.c:665-666`:
 * `sample_advance = sr/80`, `window_length = 3·sample_advance`; khung ra trễ `window − advance` = 2·sr/80.
 * Đo trên sidecar: loé âm 1 kHz ra muộn 1 200 mẫu ở mọi nấc (nr 6/12/24), độ dài file KHÔNG đổi (đuôi 25 ms
 * bị cắt). Bù: đệm 25 ms im lặng ở ĐUÔI trước `afftdn`, cắt 25 ms ĐẦU sau nó — file sạch trùng từng mẫu
 * thời điểm với nguồn, đuôi không mất. Gate E2 canh bằng lát xuất thật; ffmpeg đổi cửa sổ là E2 đỏ.
 */
const TRE_AFFTDN_MAU = treAfftdnMau(TAN_SO_RA);

/**
 * Chuỗi lọc — PHẦN CHUNG của hai lượt (đo và ghi). Hai lượt dựng từ CÙNG mảng này nên thứ được đo là
 * đúng thứ được ghi (cùng lẽ `buildDoAmLuongArgs`). Chuỗi ghi thẳng, không nội suy số — cùng luật
 * `THAM_SO_KHU_ON`.
 */
export const CHUOI_LAM_SACH: readonly string[] = [
  // Gốc thời gian + đổi mẫu (xem khối «GỐC THỜI GIAN» ở đầu file).
  `aresample=${TAN_SO_RA}:first_pts=0`,
  // 1. Sửa xung.
  'adeclick',
  'adynamicequalizer=dfrequency=90:dqfactor=1:tfrequency=90:tqfactor=1:threshold=0.1:ratio=3:range=18:attack=0.5:release=40:mode=cutabove',
  // 2. Khử ồn.
  'highpass=f=75:poles=2',
  `apad=pad_len=${TRE_AFFTDN_MAU}`,
  THAM_SO_KHU_ON.vua,
  `atrim=start_sample=${TRE_AFFTDN_MAU}`,
  'asetpts=PTS-STARTPTS',
  // 3. Đánh bóng.
  'deesser=i=0.35:m=0.5:f=0.5:s=o',
  'equalizer=f=300:t=q:w=1.2:g=-2',
  'equalizer=f=2800:t=q:w=1:g=1.5',
  'equalizer=f=9000:t=h:w=0.7:g=2',
  'acompressor=threshold=-20dB:ratio=2.5:attack=8:release=180:makeup=2',
];

/** Đích độ to tích hợp của giọng (LUFS). −16 chừa chỗ cho nhạc nền trộn chung; chuẩn âm cả băng lo phần còn lại. */
export const DICH_LUFS_GIONG = -16;
/** Kẹp hệ số khuếch đại (dB): tiếng gần câm không được kéo lên +60 dB thành một bức tường ồn. */
const HE_SO_MIN_DB = -20;
const HE_SO_MAX_DB = 30;
/** Trần đỉnh SAU chuẩn âm: −1,5 dBFS (0,841) — cùng khoảng đệm `TP=-1.5` của nhánh «mạng». */
const MAT_TRAN_DINH = 'alimiter=limit=0.841:attack=5:release=50:level=0:latency=1';

/** Phần vào của argv: chỉ luồng tiếng THỨ NHẤT, bỏ hình/phụ đề/dữ liệu từ đầu ống (cùng lẽ `buildTachTiengArgs`). */
function phanVao(inputPath: string): string[] {
  return ['-i', inputPath, '-vn', '-sn', '-dn', '-map', '0:a:0'];
}

/**
 * LƯỢT 1 — ĐO độ to tích hợp của tiếng ĐÃ qua chuỗi, không ghi byte nào. Chạy qua `do_am_luong` (lệnh trả
 * CHỮ stderr) — `-loglevel info` bắt buộc: bản tóm tắt của `ebur128` in ở mức info.
 */
export function buildDoGiongArgs(inputPath: string): string[] {
  return [
    '-hide_banner', '-nostdin', '-loglevel', 'info', ...phanVao(inputPath),
    '-af', [...CHUOI_LAM_SACH, 'ebur128=framelog=quiet'].join(','),
    '-f', 'null', '-',
  ];
}

/**
 * Đọc độ to tích hợp (LUFS) từ bản tóm tắt `ebur128` — dòng `I:` CUỐI CÙNG (tóm tắt in sau mọi dòng khác).
 * `null` khi không đọc được hoặc tiếng câm (≤ −70 LUFS = cổng tuyệt đối của R128): khi ấy lượt ghi KHÔNG
 * khuếch đại — kéo một file câm lên +30 dB là dựng một bức tường ồn.
 */
export function docDoToGiong(text: string): number | null {
  const all = [...text.matchAll(/\bI:\s*(-?(?:\d+(?:\.\d+)?|inf))\s*LUFS/g)];
  if (all.length === 0) return null;
  const v = Number(all[all.length - 1][1]);
  if (!Number.isFinite(v) || v <= -70) return null;
  return v;
}

/** Hệ số khuếch đại (dB, 2 chữ số) đưa độ to đo được về `DICH_LUFS_GIONG`, đã kẹp. `null` ⇒ 0. */
export function heSoGiong(doTo: number | null): number {
  if (doTo === null) return 0;
  const g = Math.min(HE_SO_MAX_DB, Math.max(HE_SO_MIN_DB, DICH_LUFS_GIONG - doTo));
  return Math.round(g * 100) / 100;
}

/**
 * LƯỢT 2 — GHI file sạch: cùng chuỗi, cộng hệ số khuếch đại và trần đỉnh. Chạy qua `run_cut` (tiến độ,
 * Huỷ, dọn file cụt khi hỏng — sẵn có). `-y` vì tên file khoá theo dải + phiên bản: làm lại là ghi đè đúng
 * file của chính nó. PCM 24 bit: đủ khoảng động cho một lượt trộn nữa, nhỏ hơn f32 một phần tư.
 */
export function buildLamSachArgs(req: { inputPath: string; outputPath: string; doTo: number | null }): string[] {
  const g = heSoGiong(req.doTo);
  const chuoi = [...CHUOI_LAM_SACH, ...(g !== 0 ? [`volume=${g}dB`] : []), MAT_TRAN_DINH];
  return ['-hide_banner', '-nostdin', '-y', ...phanVao(req.inputPath), '-af', chuoi.join(','), '-c:a', 'pcm_s24le', req.outputPath];
}

/** Tên file sạch trong sân tiếng — khoá theo id dải + phiên bản (cùng lẽ `tenFileTieng`: chỉ chữ-số-gạch). */
export function tenFileGiongSach(musicId: string): string {
  return `${musicId.replace(/[^A-Za-z0-9_-]/g, '')}.sach-v${PHIEN_BAN_LAM_SACH}.wav`;
}
