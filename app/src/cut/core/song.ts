/**
 * DẢI SÓNG ÂM TRÊN TIMELINE — phần THUẦN.
 *
 * Không DOM, không React, không fetch: gate `check:cut:song` / `check:cut:song:signed` /
 * `check:cut:songfade` chạy đúng những hàm dưới đây dưới Node. Phần bẩn (giải mã, cache, hàng chờ)
 * nằm ở `services/songService.ts`; chỗ vẽ ở `components/Timeline/SongVe.tsx`.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * BẤT BIẾN DUY NHẤT ĐÁNG GIÁ: CỘT VẼ Ở PIXEL x PHẢI LÀ ÂM THANH TẠI time(x)
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * «Sóng lệch nửa giây còn tệ hơn không có sóng, vì người dựng sẽ cắt trượt mà tưởng mình cắt
 * đúng.» Nên phép ánh xạ KHÔNG được đi qua một đường vòng nào:
 *
 *     time(x) = tuGiay + (x / rongPx) * daiGiay              ← `giayTaiPixel`
 *
 * `x` là pixel tính từ MÉP TRÁI CỦA KHỐI, `rongPx` là bề rộng ĐANG VẼ của khối ấy — đúng hai số
 * CSS dùng, nên không có chỗ cho một hằng số thứ hai lệch pha. Ba bẫy đã đo và đã tránh:
 *
 *   1. MỐC PIXEL CỦA CỘT PHẢI CỘNG PHẦN THỤT (`mocTraiCot`). Một bản cũ xếp thanh từ 0 nhưng tính
 *      thời gian như thể chúng nằm sau phần thụt — ở zoom xa 8 px ấy là HAI GIÂY.
 *   2. BỀ RỘNG ĐANG VẼ, KHÔNG PHẢI `duration * pps`. Khối ngắn có sàn bề rộng nên được vẽ RỘNG HƠN
 *      thời lượng của nó; dùng `duration * pps` là sóng tràn ra ngoài khung.
 *   3. SỐ CỘT TÍNH CHO TOÀN KHỐI (`soCotSong`), TRẦN CHỈ ÁP LÊN PHẦN ĐEM VẼ (`latCot`). Một trần cố
 *      định trên số cột để phần sau của khối dài TRỐNG, mà mắt đọc chỗ trống là «đoạn này im lặng».
 *
 * VÌ SAO KHÔNG DÙNG `showwavespic` CỦA FFMPEG: phải đẻ một lệnh IPC mới, một file PNG tạm phải dọn,
 * và một tấm PNG là ảnh CỐ ĐỊNH trong khi bao hình phải TÍNH LẠI theo bề rộng khối ở mỗi mức zoom.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * GHI NGUỒN — bbc/audiowaveform (GPL-3.0: mượn CƠ CHẾ, không chép một dòng mã)
 * ══════════════════════════════════════════════════════════════════════════════════════════
 *   · `WaveformGenerator.cpp` — mỗi ô giữ MỘT CẶP cực trị CÓ DẤU `(min, max)`, không phải `max|x|`:
 *     hình đọc được cả nửa âm và KHÔNG đối xứng ép buộc. SKY: `cucTriTungO` / `SongCoDau`. (Đo trên
 *     tiếng thật: |min| và |max| của một cột lệch nhau trung bình 11,7 %, lớn nhất 55,8 %.)
 *   · `WaveformRescaler.cpp` — thu nhỏ giữ nguyên cặp (`min = min(min…)`, `max = max(max…)`) và chỉ
 *     đi THÔ hơn. SKY: `baoHinhCoDau`.
 *   · `GdImageRenderer.cpp` — hai mép vạch NGUYÊN pixel và `if (top != bottom)` (biên độ 0 thì
 *     không vẽ gì). SKY: `SONG_COT_NET_PX` và `cotSong`.
 *   · Thang biên độ: bbc mặc định TUYẾN TÍNH và `--amplitude-scale auto` chuẩn theo đỉnh CỬA SỔ.
 *     SKY cố ý không theo cả hai — xem thang căn bậc ba trong `baoHinhCoDau`.
 */

/** Cửa sổ thời gian của MỘT cột (px CSS). Sóng phủ sát mép clip, không bỏ mẫu giữa hai cửa sổ. */
export const SONG_BAR_PX = 2;
/** Khe giữa hai cửa sổ lấy mẫu — PHẢI là 0: một khe chưa đo là chỗ hình bịa ra sự im lặng. */
export const SONG_GAP_PX = 0;
/** Bề dày nét của đường thân (`non-scaling-stroke`). */
export const SONG_NET_PX = 1;
/** Trục giữa, phần trăm chiều cao dải. */
export const SONG_TRUC_PCT = 50;
/** Phần thụt hai mép của dải sóng (px). 0 = sóng phủ đến hai mép khối. */
export const SONG_INSET_PX = 0;
export const SONG_PITCH_PX = SONG_BAR_PX + SONG_GAP_PX;
/** 600 giây × 3576 px/s / 2 ≈ 1,073 triệu cột; trần 4,8 MB cho bao hình cả khối. */
export const SONG_TRAN_COT = 1_200_000;
/** Chỉ vẽ cửa sổ đang thấy + overscan; vẫn hai path SVG, không thêm DOM theo số mẫu. */
export const SONG_TRAN_VE = 2400;
/** Cực trị mỗi 1 ms: giữ chi tiết transient khi zoom; 10 phút = 2,4 MB, không giữ PCM thô. */
export const SONG_O_HZ = 1000;

/**
 * Số cột của TOÀN khối: `choTrong = rongPx − INSET`, mỗi cột một bước `SONG_PITCH_PX`, tính cả cột
 * cuối lẻ — một transient ở đúng đuôi file không được biến mất.
 */
export function soCotSong(rongPx: number): number {
  if (!Number.isFinite(rongPx)) return 0;
  const choTrong = rongPx - SONG_INSET_PX;
  // Include a partial last column: a transient at the exact file tail must not disappear.
  const n = Math.ceil((choTrong + SONG_GAP_PX) / SONG_PITCH_PX);
  return Math.max(0, Math.min(Number.MAX_SAFE_INTEGER, n));
}

/**
 * Pixel mép TRÁI của cột k, tính từ mép trái KHỐI (đã cộng phần thụt). Con số CSS, không phải con số
 * của mã: jsdom không chạy layout (§I-bis 16 của `docs/BAY-FAST-CUT.md`), nên mốc này đã được đo
 * bằng `getBoundingClientRect` ở trình duyệt thật.
 */
export function mocTraiCot(k: number): number {
  return SONG_INSET_PX / 2 + k * SONG_PITCH_PX;
}

/**
 * Giây tại một pixel của khối. MỘT công thức, mọi người gọi — xem bất biến ở đầu file.
 *
 * `tuGiay` là `sourceOffsetSec` (chỗ khối bắt đầu BÊN TRONG file nhạc), `daiGiay` là số giây FILE khối
 * phủ — `duration` với bed nhạc, `duration × rate` với dải tách từ clip đổi tốc độ.
 * Không phải `startTime` trên timeline: sóng vẽ nội dung của FILE, không vẽ vị trí trên thước.
 */
export function giayTaiPixel(x: number, rongPx: number, tuGiay: number, daiGiay: number): number {
  if (!(rongPx > 0)) return tuGiay;
  return tuGiay + (x / rongPx) * daiGiay;
}

/**
 * Dải cột cần VẼ cho một cửa sổ nhìn, nửa mở `[k0, k1)`.
 *
 * `cuaSoTraiPx`/`cuaSoRongPx` là cửa sổ tính theo toạ độ CỦA KHỐI (đã trừ vị trí khối trên
 * thước). Cắt theo cửa sổ chứ không cắt theo trần cố định là bẫy 3 ở đầu file: khối rộng bao
 * nhiêu cũng có sóng phủ kín, nhưng DOM chỉ mang phần mắt đang nhìn.
 */
export function latCot(
  soCot: number,
  cuaSoTraiPx: number,
  cuaSoRongPx: number,
): { k0: number; k1: number } {
  if (soCot <= 0) return { k0: 0, k1: 0 };
  if (!Number.isFinite(cuaSoTraiPx) || !Number.isFinite(cuaSoRongPx) || cuaSoRongPx <= 0) {
    // Chưa đo được cửa sổ (lượt vẽ đầu, jsdom): vẽ từ đầu khối, không vẽ rỗng.
    return { k0: 0, k1: Math.min(soCot, SONG_TRAN_VE) };
  }
  const traiK = Math.floor((cuaSoTraiPx - SONG_INSET_PX / 2) / SONG_PITCH_PX);
  const phaiK = Math.ceil((cuaSoTraiPx + cuaSoRongPx - SONG_INSET_PX / 2) / SONG_PITCH_PX);
  const k0 = Math.max(0, Math.min(soCot, traiK));
  const k1 = Math.max(k0, Math.min(soCot, Math.min(phaiK, k0 + SONG_TRAN_VE)));
  return { k0, k1 };
}

/**
 * Bao hình CÓ DẤU: `min`/`max` của từng ô, cùng chuẩn hoá theo MỘT đỉnh (`peak` = max|x| của cả
 * nguồn), không bao giờ lật đối xứng. `offset` = cột đầu của mảng khi bao hình chỉ phủ một cửa sổ
 * `[k0, k1)` — `bienSong(bh, k)` đọc bằng CHỈ SỐ CỘT TOÀN KHỐI.
 */
export type SongCoDau = { min: Float32Array; max: Float32Array; length: number; offset?: number; peak?: number };

/**
 * PCM → cực trị có dấu mỗi ô `1/oHz` giây (kim tự tháp). ĐỈNH chứ không RMS, có chủ ý: đỉnh cho
 * hình sắc nét, RMS cho một cục bùn — và thứ mắt cần đọc trên timeline là «chỗ nào có tiếng».
 */
export function cucTriTungO(pcm: Float32Array, srHz: number, oHz = SONG_O_HZ): SongCoDau {
  const n = srHz > 0 && oHz > 0 ? Math.ceil(pcm.length * oHz / srHz) : 0;
  const min = new Float32Array(n).fill(Infinity), max = new Float32Array(n).fill(-Infinity);
  for (let k = 0; k < n; k++) {
    const end = Math.min(pcm.length, Math.floor((k + 1) * srHz / oHz));
    for (let i = Math.floor(k * srHz / oHz); i < end; i++) {
      const v = Number.isFinite(pcm[i]) ? pcm[i] : 0;
      min[k] = Math.min(min[k], v); max[k] = Math.max(max[k], v);
    }
  }
  return { min, max, length: n };
}

/**
 * Kim tự tháp → bao hình của cột `[k0, k1)` cho một khối rộng `width` px phủ `[start, start + duration)`
 * giây của nguồn.
 *
 * CHUẨN HOÁ THEO ĐỈNH TOÀN NGUỒN, không theo đỉnh cửa sổ đang nhìn: chuẩn theo cửa sổ thì một khối
 * chỉ chứa tiếng thở cũng vẽ ra sóng cao ngất, đoạn intro im lặng KHÔNG phẳng, và mắt mất phép so
 * «đoạn nào to hơn». Đỉnh được tính một lần và nhớ vào `mau.peak`.
 */
export function baoHinhCoDau(mau: SongCoDau, hz: number, n: number, width: number,
  start: number, duration: number, k0 = 0, k1 = n): SongCoDau {
  const count = Math.max(0, k1 - k0);
  const min = new Float32Array(count), max = new Float32Array(count);
  let peak = mau.peak ?? 0;
  if (mau.peak === undefined) {
    for (let i = 0; i < mau.min.length; i++) peak = Math.max(peak, -mau.min[i], mau.max[i]);
    mau.peak = peak;
  }
  if (peak > 0 && hz > 0 && width > 0) for (let j = 0; j < count; j++) {
    const k = k0 + j;
    const x = mocTraiCot(k);
    const i0 = Math.max(0, Math.floor(giayTaiPixel(x, width, start, duration) * hz));
    const i1 = Math.min(mau.length, Math.ceil(giayTaiPixel(x + SONG_BAR_PX, width, start, duration) * hz));
    for (let i = i0; i < i1; i++) {
      min[j] = Math.min(min[j], mau.min[i] / peak);
      max[j] = Math.max(max[j], mau.max[i] / peak);
    }
  }
  return { min, max, length: n, offset: k0 };
}

/** Biên độ hai phía của cột k: `[đỉnh trên, |đáy|]`, cả hai ≥ 0. */
export function bienSong(bh: SongCoDau, k: number): [number, number] {
  const index = k - (bh.offset ?? 0);
  return [bh.max[index] ?? 0, -(bh.min[index] ?? 0)];
}

/** Nửa chiều cao vẽ của hai phía cột k (phần trăm dải). Phía có biên độ 0 nằm ĐÚNG trên trục. */
function haiBien(bh: SongCoDau, k: number): [number, number] {
  const [top, bottom] = bienSong(bh, k);
  return [top > 0 ? phanTramCot(top) / 2 : 0, bottom > 0 ? phanTramCot(bottom) / 2 : 0];
}

/**
 * SÀN của một phía CÓ TIẾNG, tính theo phần trăm chiều cao dải.
 *
 * Tiếng rất nhỏ mà vẽ đúng tỉ lệ thì bẹp vào bề dày đường trục — mà «có tiếng nhỏ» và «im» phải phân
 * biệt được bằng mắt. Sàn chỉ áp cho phía có biên độ > 0: phía im nằm ĐÚNG trên trục (`haiBien`),
 * nên bao hình có dấu không bịa ra một nửa sóng ở phía không có gì.
 */
export const SONG_SAN_PCT = 6;

/**
 * MŨ CỦA THANG BIÊN ĐỘ. `1/3` = căn bậc ba.
 *
 * VÌ SAO KHÔNG TUYẾN TÍNH: bao hình chuẩn hoá theo ĐỈNH TOÀN NGUỒN (xem `baoHinhCoDau`), nên clip nào
 * không chứa cao trào có đỉnh chỉ bằng ~9 % đỉnh cả file; nhân thẳng thì cả clip bẹp vào bề dày đường
 * trục (đo trên tiếng thật: biên độ trung bình 8,5 % dải = 1,7 px trên dải 20 px). Bao hình là SỐ ĐO
 * (0…1, đỉnh nguồn là 1) và giữ nguyên; hàm này là THANG NHÌN — đổi thang chỉ sửa một chỗ.
 *
 * VÌ SAO CĂN BẬC BA (đo cả bốn trên cùng tiếng thật, biên độ trung bình của clip êm, dải 20 px):
 *     tuyến tính 1,7 px · căn bậc hai 4,2 px · CĂN BẬC BA 6,7 px · loga −42 dB 5,6 px
 *   · loga phải khai một mốc sàn dB tuỳ tiện và kéo clip êm lên ngang clip to — mất phép so;
 *   · căn bậc ba không có hằng số tuỳ tiện, `f(0) = 0` và `f(1) = 1` đúng tuyệt đối — một thang bịa
 *     ra sóng ở chỗ im là lỗi tệ hơn cái đang sửa.
 */
/** Chiều cao kịch trần: sàn cộng phần co giãn được. Khai một lần để không lệch hai chỗ. */
export const SONG_TRAN_PCT = 100;

/**
 * Chiều cao vẽ của một phía có tiếng, tính bằng phần trăm chiều cao dải: sàn 6 % + thang căn bậc ba.
 * Đơn điệu tăng và giữ hai đầu mút (0 → sàn, 1 → kịch trần dải).
 */
export function phanTramCot(v: number): number {
  const x = Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0;
  // `Math.cbrt` chứ không `x ** (1/3)`: không đi qua `Math.pow`, nên đúng TUYỆT ĐỐI ở hai đầu
  // mút — thứ `check:cut:song` ghim bằng dấu bằng.
  const y = Math.cbrt(x);
  return SONG_SAN_PCT + y * (SONG_TRAN_PCT - SONG_SAN_PCT);
}

/**
 * ĐƯỜNG THÂN: bao hình → thuộc tính `d` của MỘT `<path>` SVG khép kín quanh trục giữa.
 *
 * MỘT `<path>` chứ không N phần tử: mật độ MIỄN PHÍ (tăng gấp đôi mật độ là dài thêm vài KB chuỗi,
 * không thêm nút DOM), và mép trên + mép dưới là MỘT hình khép kín nên tô nhạt được phần thân.
 *
 * HỆ TOẠ ĐỘ — ĐỌC KỸ TRƯỚC KHI SỬA: `x` là PIXEL THẬT tính từ mép trong của phần thụt
 * (`mocTraiCot(k) − SONG_INSET_PX/2`), y là PHẦN TRĂM chiều cao dải (0…100). Chỗ vẽ khai
 * `viewBox="x0 0 rộng 100"` + `preserveAspectRatio="none"`, nên trục x giữ tỉ lệ 1:1 với pixel — ĐÓ
 * LÀ ĐIỀU KIỆN để bất biến «cột ở pixel x là âm thanh tại time(x)» còn đúng. Đổi sang
 * `viewBox="0 0 100 100"` cho «gọn» là phá đúng chỗ ấy. Mỗi phía đi qua `phanTramCot` rồi chia đôi.
 */
export function duongSong(bh: SongCoDau | null | undefined, k0: number, k1: number): string {
  if (!bh || !(k1 > k0)) return '';
  const het = Math.min(k1, bh.length);
  if (!(het > k0)) return '';
  const tren: string[] = [];
  const duoi: string[] = [];
  for (let k = k0; k < het; k += 1) {
    const x = mocTraiCot(k) - SONG_INSET_PX / 2;
    const [trenY, duoiY] = haiBien(bh, k);
    tren.push(`${x} ${(SONG_TRUC_PCT - trenY).toFixed(1)}`);
    duoi.push(`${x} ${(SONG_TRUC_PCT + duoiY).toFixed(1)}`);
  }
  // Đi hết mép TRÊN từ trái sang phải, rồi quay ngược về theo mép DƯỚI, rồi khép. Một hình khép
  // kín (`Z`) chứ không hai đường rời: có khép mới tô được thân, và mới không hở ở hai đầu.
  duoi.reverse();
  return `M${tren.join('L')}L${duoi.join('L')}Z`;
}

/**
 * BỀ DÀY MỘT VẠCH DỌC, px THẬT — KHÁC `SONG_BAR_PX`: `SONG_BAR_PX` là bề rộng CỬA SỔ LẤY MẪU (đổi nó
 * là đổi phép đo), còn con số này chỉ nói vạch trông dày bao nhiêu.
 *
 * NÉT PHẢI CÓ HAI MÉP NGUYÊN PIXEL: SVG phủ nét đối xứng quanh tâm, nên nét dày `w` quanh tâm `x`
 * có mép ở `x ± w/2`. `cotSong` đặt tâm ở nửa pixel (`… + SONG_COT_NET_PX / 2`), nên nét 1 px có hai
 * mép nguyên và khe sạch 1 px giữa hai vạch trên lưới 2 px. (Đo ở Chrome thật: nét 2,5/3 px trên lưới
 * 4 px cho khe sạch 0,02 px — một dải mực liền, không còn «nhiều vạch».) `non-scaling-stroke` giữ
 * bề dày khi đổi chiều cao dải.
 */
export const SONG_COT_NET_PX = 1;

/**
 * VẠCH SÓNG: bao hình → `d` của MỘT `<path>` gồm N đoạn thẳng đứng `M x y1 V y2`.
 *
 * MỘT `<path>` vì cùng lý do với `duongSong` (1 200 vạch là một chuỗi ~22 KB trong một nút DOM, không
 * phải 1 200 nút). Mép trái vạch cùng mốc x với `duongSong`; tâm cộng nửa nét (nằm trong chính ô lấy
 * mẫu, không đổi ánh xạ thời gian). CHIỀU CAO ĐI QUA ĐÚNG `haiBien`/`phanTramCot` — một thang thứ hai
 * là cùng biên độ vẽ ra hai chiều cao. `V` (tuyệt đối) chứ không `L x y`: vạch không bao giờ nghiêng.
 *
 * CỘT IM KHÔNG CÓ VẠCH (bbc `if (top != bottom)`): cả hai phía biên độ 0 ⇒ không vẽ gì, chỗ ấy chỉ còn
 * trục giữa. Ngưỡng là đúng 0, không phải một «gần im» tự đặt — tiếng nhỏ tới đâu cũng có vạch (sàn).
 */
export function cotSong(bh: SongCoDau | null | undefined, k0: number, k1: number): string {
  if (!bh || !(k1 > k0)) return '';
  const het = Math.min(k1, bh.length);
  if (!(het > k0)) return '';
  const doan: string[] = [];
  for (let k = k0; k < het; k += 1) {
    const [trenY, duoiY] = haiBien(bh, k);
    if (trenY + duoiY === 0) continue;
    // Nét 1 px đặt ở nửa pixel: hai mép nguyên, cột đầu không bị xén một nửa.
    const x = mocTraiCot(k) - SONG_INSET_PX / 2 + SONG_COT_NET_PX / 2;
    doan.push(`M${x} ${(SONG_TRUC_PCT - trenY).toFixed(1)}V${(SONG_TRUC_PCT + duoiY).toFixed(1)}`);
  }
  return doan.join('');
}
