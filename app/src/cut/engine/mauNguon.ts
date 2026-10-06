/**
 * MÀU NGUỒN — mắt lọc ĐẦU chuỗi hình cho ba việc cùng một gốc «file nói màu của nó thế nào»
 * (HM-FC-15 · HM-FC-36 · HM-FC-16). Tầng DỰNG ARGV, thuần; không I/O.
 *
 *   · HDR điện thoại (HLG / PQ, gam BT.2020) → BT.709 khi clip NÉN LẠI — tự dò bằng cờ `color_transfer`
 *     của ffprobe, không có công tắc (quyết định 15 của Boss: «tự dò cờ transfer»).
 *   · GHI ĐÈ DẢI MÀU (limited/tv ↔ full/pc) cho file khai sai cờ — tuỳ chọn THEO CLIP (`VideoSegment.daiMau`).
 *   · GIỮ 10-BIT: đuôi chuỗi ra `yuv420p10le` khi lô bật «giữ 10-bit» và bộ nén chở được Main10.
 *
 * MỘT NGUỒN SỰ THẬT: `planAddIns` (lượt cắt), `buildDoRungArgs` (lượt đo chống rung) và `buildXemThuMauArgs`
 * (ô mẫu màu) cùng gọi `chuoiMauNguon` — ba đường không thể thấy ba miền màu khác nhau.
 *
 * ĐỨNG Ở ĐÂU: ngay sau `setpts=PTS-STARTPTS` của `[vbase]`, TRƯỚC chống rung, mịn da, chỉnh màu, LUT. Mọi mắt
 * phía sau được đo/chấm trên footage BT.709 dải hẹp — sáu dốc `NGUONG_DA` là Cb/Cr của da ĐO trên clip SDR,
 * `.cube` là bảng tra cho tín hiệu 709. Đưa HLG thẳng vào chúng là mặt nạ da trượt và LUT nhuộm một tín hiệu nó
 * không được làm cho: đo 24/09 trên clip HLG tổng hợp từ footage chân dung thật, đọc như 709 lệch
 * ΔE00 13,7 vùng da (PQ: 22,7) — đúng cái «bệt/xỉn» của đặc tả.
 *
 * ĐƯỜNG STREAM COPY KHÔNG ĐỔI: HDR một mình KHÔNG ép nén lại (không giải mã được thì không map được, và mất
 * «tốc độ đĩa» vì một cờ là cái giá Boss chưa đồng ý). Clip copy giữ nguyên HDR của file gốc. Ghi đè dải thì
 * KHÁC: đó là một hiệu ứng người dựng BẬT cho clip, nên nó mở cửa `planAddIns` như LUT/chỉnh màu (ép nén lại).
 *
 * Tham số FFmpeg công khai; ý tưởng dò «tín hiệu rộng» học từ bộ giải mã của repo Concat (AGPL — chỉ học, viết
 * lại theo cách SKY, không chép mã).
 */
import type { DaiMau, ProbeStream, RenderSettings } from '../core/types';

/* ══════════════════════════════════════════════════════════════════════════════════════════
 * A · ĐỌC PROBE — tên ffprobe → tham số zscale, QUA DANH SÁCH TRẮNG
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Chuỗi `color_*` là METADATA CỦA FILE — tức dữ liệu người ngoài viết. Nó đi vào filtergraph, nơi `:` `,` `;`
 * `[` là cú pháp. Chỉ những tên có trong bảng dưới mới được dịch; tên lạ ⇒ coi như file không khai (không dựng
 * mắt nào cho trường ấy), KHÔNG nối thẳng chuỗi file vào argv.
 */

/** `color_transfer` → `tin` của zscale. Hai tên HDR đứng đầu; còn lại là SDR zscale hiểu. */
const TRANSFER: Readonly<Record<string, string>> = {
  'arib-std-b67': 'arib-std-b67', // HLG — iPhone (kể cả Dolby Vision 8.4: lớp nền của nó là HLG)
  smpte2084: 'smpte2084', // PQ — HDR10 / Dolby Vision 8.1
  bt709: 'bt709',
  smpte170m: 'smpte170m',
  bt470bg: 'bt470bg',
  'bt2020-10': 'bt2020-10',
  'bt2020-12': 'bt2020-12',
  'iec61966-2-1': 'iec61966-2-1',
};

/** `color_primaries` → `pin`. */
const PRIMARIES: Readonly<Record<string, string>> = {
  bt2020: 'bt2020',
  bt709: 'bt709',
  smpte170m: 'smpte170m',
  bt470bg: 'bt470bg',
  smpte432: 'smpte432', // Display P3
};

/** `color_space` (ma trận YCbCr) → `min`. */
const MATRIX: Readonly<Record<string, string>> = {
  bt2020nc: 'bt2020nc',
  bt2020c: 'bt2020c',
  bt709: 'bt709',
  smpte170m: 'smpte170m',
  bt470bg: 'bt470bg',
};

/** Dải trong ngôn ngữ zscale. `tv`/`pc` là tên của ffprobe và của trường ghi đè. */
const DAI_ZSCALE: Readonly<Record<DaiMau, string>> = { tv: 'limited', pc: 'full' };

/** Luồng thô của ffprobe — chỉ các ô màu. `bits_per_raw_sample` là chuỗi («10»), hoặc vắng (HEVC thường vắng). */
export interface MauLuongTho {
  color_transfer?: string;
  color_primaries?: string;
  color_space?: string;
  color_range?: string;
  pix_fmt?: string;
  bits_per_raw_sample?: string;
}

/**
 * Độ sâu bit — `bits_per_raw_sample` khi ffprobe có số, không thì suy từ `pix_fmt` (`yuv420p10le`, `p010le`,
 * `yuv422p12le`…). HEVC Main10 của iPhone đo 24/09: `bits_per_raw_sample=N/A`, `pix_fmt=yuv420p10le` — nên
 * đường suy từ `pix_fmt` là đường CHÍNH chứ không phải dự phòng.
 */
function doSauBit(raw: MauLuongTho): number | undefined {
  const tuSo = Number(raw.bits_per_raw_sample);
  if (Number.isFinite(tuSo) && tuSo >= 8 && tuSo <= 16) return tuSo;
  const f = raw.pix_fmt ?? '';
  if (!f) return undefined;
  if (/^p0?10|p10(le|be)?$|10(le|be)$/.test(f)) return 10;
  if (/12(le|be)$/.test(f)) return 12;
  if (/16(le|be)$|^p016/.test(f)) return 16;
  return 8;
}

/**
 * Các ô màu của MỘT luồng hình cho `ProbeStream`. Chỉ trả khoá CÓ giá trị: một khoá `undefined` cũng làm lệch
 * các fixture so object sâu (luật vắng-là-vắng của cả kho). Trường giữ NGUYÊN chuỗi ffprobe (để giao diện in
 * được «file khai gì»); phép dịch sang zscale đi qua bảng trắng ở trên, lúc dựng argv.
 */
export function docMauLuong(raw: MauLuongTho): Partial<ProbeStream> {
  const sach = (v: string | undefined) => (v && v !== 'unknown' && v !== 'unspecified' && v !== 'reserved' ? v : undefined);
  const out: Partial<ProbeStream> = {};
  const trc = sach(raw.color_transfer);
  const pri = sach(raw.color_primaries);
  const mat = sach(raw.color_space);
  const rng = sach(raw.color_range);
  if (trc) out.colorTransfer = trc;
  if (pri) out.colorPrimaries = pri;
  if (mat) out.colorSpace = mat;
  if (rng) out.colorRange = rng;
  if (raw.pix_fmt) out.pixFmt = raw.pix_fmt;
  const bit = doSauBit(raw);
  if (bit !== undefined) out.bitDepth = bit;
  return out;
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
 * B · CÂU HỎI VỀ NGUỒN
 * ══════════════════════════════════════════════════════════════════════════════════════════ */

export type TinHieuHdr = 'hlg' | 'pq';

/** HLG / PQ theo cờ transfer; `null` = SDR hoặc file không khai (không khai thì KHÔNG đoán là HDR). */
export function tinHieuHdr(video: ProbeStream | undefined | null): TinHieuHdr | null {
  const trc = video?.colorTransfer;
  if (trc === 'arib-std-b67') return 'hlg';
  if (trc === 'smpte2084') return 'pq';
  return null;
}

/** Gam rộng mà KHÔNG phải HDR (BT.2020 SDR) — cần đổi gam, không cần nén dải sáng. */
function gamRongSdr(video: ProbeStream | undefined | null): boolean {
  return !tinHieuHdr(video) && video?.colorPrimaries === 'bt2020';
}

/** Đúng hai giá trị ghi đè; mọi thứ khác (null, chuỗi lạ từ file dự án bản khác) = không ghi đè. */
export function daiMauHopLe(v: unknown): DaiMau | null {
  return v === 'tv' || v === 'pc' ? v : null;
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
 * C · 10-BIT (HM-FC-16) — MỘT câu trả lời cho encodeArgs VÀ cho đuôi chuỗi màu
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Ba điều kiện, cả ba phải đúng:
 *   1. lô bật `giu10bit` (mặc định TẮT, trường tuỳ chọn);
 *   2. bộ nén là HEVC — H.264 10-bit (High 10) không trình phát Apple nào giải bằng chip, giao ra là file khách
 *      không mở được;
 *   3. chip là `hevc_videotoolbox` — chip DUY NHẤT đã đo trên máy này (`-profile:v main10` + `p010le`). ĐO 24/09:
 *      libx265 của sidecar dựng 8-bit (`-h encoder=libx265` chỉ liệt kê định dạng 8-bit), nên đường phần mềm và
 *      đường hạ bậc khi chip lỗi đều ra 8-bit — không hứa điều nó không làm được.
 *
 * KHÔNG hỏi độ sâu bit của NGUỒN, và đó là quyết định an toàn chứ không phải quên: nhóm gộp nối các mảnh bằng
 * `concat -c copy`, mảnh có thể từ nhiều nguồn, và mối nối chuyển cảnh (`buildXfadeArgs`) nén lại KHÔNG có probe.
 * Luật theo nguồn sẽ cho một nhóm vừa Main10 vừa Main — concat nối hai SPS khác định dạng điểm ảnh là file vỡ ở
 * mối nối, exit 0. Luật theo LÔ (thiết lập + chip) cho mọi mảnh, mọi mối nối cùng một định dạng. Cái giá: nguồn
 * 8-bit trong lô bật công tắc cũng ra Main10 — không thêm mức xám nào, nặng hơn chút; giao diện nói rõ điều ấy.
 * `encodeArgs` và `chuoiMauNguon` hỏi CÙNG hàm này, nên đuôi chuỗi màu và `-pix_fmt` không thể nói hai độ sâu.
 */
export function muoiBitHieuLuc(
  settings: Partial<Pick<RenderSettings, 'encoder' | 'giu10bit'>>,
  hwEncoder: string | null | undefined,
): boolean {
  return settings.giu10bit === true && settings.encoder === 'hevc' && hwEncoder === 'hevc_videotoolbox';
}

/** Cờ bộ nén cho Main10 trên VideoToolbox — thay cho `-pix_fmt yuv420p` của đường 8-bit. */
export const CO_NEN_MUOI_BIT: readonly string[] = ['-profile:v', 'main10', '-pix_fmt', 'p010le'];

/* ══════════════════════════════════════════════════════════════════════════════════════════
 * D · CHUỖI — `null` = không mắt nào (argv trùng từng byte hôm qua)
 * ══════════════════════════════════════════════════════════════════════════════════════════
 *
 * HDR (HLG/PQ): `zscale` tuyến tính hoá + đổi gam về 709 trong MỘT mắt (đo: trùng từng byte hai mắt tách rời,
 * rẻ hơn), `tonemap`, rồi `zscale` về BT.709 dải hẹp.
 *   · `npl=203` — BT.2408: trắng tham chiếu HDR = 203 nit = HLG 75 %. Đo 24/09 bằng chính sidecar: trắng SDR qua
 *     `npl=203` ra đúng mã HLG 721/1023 (75,0 %); `npl=100` ra 63 %. Nhờ vậy trắng SDR của cảnh = 1,0 tuyến tính.
 *   · `peak=1000/203` — đỉnh danh định của HLG (1000 nit); PQ dùng cùng số vì footage điện thoại/HDR10 phổ thông
 *     master ở 1000 nit. Không đặt thì `tonemap` đọc đỉnh từ cờ khung — sau `t=linear` khung không còn cờ HLG,
 *     đỉnh rơi về 1,0 và phép nén thành phép cắt.
 *   · `mobius:param=0.8` — tuyến tính tới 0,8 rồi cong mềm tới đỉnh. ĐO 24/09 (ΔE00 vùng da so bản SDR gốc ·
 *     số mức phân biệt phía trên HLG 75 % trên dải thử): cắt 0,80 · 2 mức; mobius 0.8 1,09 · 10 mức;
 *     mobius 0.6 2,33 · 20 mức; mobius mặc định (0.3) 5,46; reinhard 8,03; hable 17,84 (tối cả khung). Chọn 0.8:
 *     da gần như không đổi mà vai sáng (trời, váy cưới trắng, đèn) không bị xén phẳng.
 *   · `desat=0` — mặc định 2 làm bạc màu vùng sáng; da và váy cưới không được xám đi.
 * Gam BT.2020 SDR: một `zscale` đổi gam + transfer về 709, không nén dải sáng.
 * Chỉ ghi đè dải (nguồn 709): một `zscale=rin=…:r=limited`. ĐO 24/09: `scale=in_range=` và `setparams=range=`
 * KHÔNG ghi đè được file khai pc (bộ giải mã trao `yuvj420p`, loại điểm ảnh tự mang dải đủ ⇒ mọi mắt sau đọc nó
 * là full dù dặn gì); chỉ `zscale` tôn trọng `rin` tường minh.
 *
 * ĐUÔI `format=` TƯỜNG MINH: phần còn lại của chuỗi phải thấy đúng cái nó thấy với một clip SDR điện thoại —
 * YUV 4:2:0 dải hẹp — chứ không để `zscale` thương lượng ra RGB phẳng vì mắt kế là `lut3d`.
 */
const NPL_THAM_CHIEU = 203;
const DINH_HDR = (1000 / NPL_THAM_CHIEU).toFixed(4); // 4.9261
export const THAM_SO_TONEMAP = `tonemap=tonemap=mobius:param=0.8:desat=0:peak=${DINH_HDR}`;

export interface YeuCauMauNguon {
  video: ProbeStream | undefined | null;
  /** Ghi đè dải của clip (`VideoSegment.daiMau` đã qua `daiMauHopLe`); vắng = đọc cờ file. */
  daiMau?: DaiMau | null;
  /** Đuôi chuỗi 10-bit — kết quả `muoiBitHieuLuc` của CHÍNH lượt cắt. */
  muoiBit?: boolean;
}

/** Tham số VÀO của zscale từ probe + ghi đè; khoá nào file không khai (hoặc tên lạ) thì bỏ. */
function thamSoVao(video: ProbeStream | undefined | null, daiMau: DaiMau | null): string[] {
  const p: string[] = [];
  const tin = TRANSFER[video?.colorTransfer ?? ''];
  const pin = PRIMARIES[video?.colorPrimaries ?? ''];
  const min = MATRIX[video?.colorSpace ?? ''];
  const dai = daiMau ?? daiMauHopLe(video?.colorRange);
  if (tin) p.push(`tin=${tin}`);
  if (pin) p.push(`pin=${pin}`);
  if (min) p.push(`min=${min}`);
  if (dai) p.push(`rin=${DAI_ZSCALE[dai]}`);
  return p;
}

/**
 * Chuỗi mắt lọc (không nhãn) đưa khung nguồn về BT.709 dải hẹp — hoặc `null` khi nguồn đã là thứ phần còn lại
 * của chuỗi chờ đợi và người dựng không ghi đè gì. `null` là điều kiện IDENTITY: nguồn SDR không ghi đè ⇒
 * không một byte argv nào đổi.
 */
export function chuoiMauNguon(y: YeuCauMauNguon): string | null {
  const daiMau = daiMauHopLe(y.daiMau);
  const hdr = tinHieuHdr(y.video);
  const gamRong = gamRongSdr(y.video);
  if (!hdr && !gamRong && !daiMau) return null;

  const duoi = `format=${y.muoiBit ? 'yuv420p10le' : 'yuv420p'}`;
  const vao = thamSoVao(y.video, daiMau);

  if (hdr) {
    return [
      `zscale=${[...vao, 't=linear', 'p=bt709', `npl=${NPL_THAM_CHIEU}`].join(':')}`,
      'format=gbrpf32le',
      THAM_SO_TONEMAP,
      'zscale=t=bt709:m=bt709:r=limited',
      duoi,
    ].join(',');
  }
  if (gamRong) {
    return [`zscale=${[...vao, 't=bt709', 'p=bt709', 'm=bt709', 'r=limited'].join(':')}`, duoi].join(',');
  }
  /* Chỉ ghi đè dải trên nguồn BT.709/không khai: KHÔNG đổi ma trận/transfer (không có gì để đổi). */
  return [`zscale=rin=${DAI_ZSCALE[daiMau!]}:r=limited`, duoi].join(',');
}

/** Nhãn ngắn cho giao diện: «HLG» · «PQ» · «BT.2020» · null (SDR). */
export function nhanMauNguon(video: ProbeStream | undefined | null): string | null {
  const hdr = tinHieuHdr(video);
  if (hdr === 'hlg') return 'HLG';
  if (hdr === 'pq') return 'PQ';
  return gamRongSdr(video) ? 'BT.2020' : null;
}
