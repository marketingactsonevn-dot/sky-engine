/**
 * DẢI NHẠC CỦA MỘT NHÓM GỘP — phần THUẦN (mũi HL-NHAC, 29/08/2026).
 *
 * Không DOM, không store, không React, không fetch: gate `scripts/cut/verify-highlight-nhac.ts`
 * chạy chính hàm dưới đây dưới Node. Phần dựng argv ở `engine/ffmpegArgs.ts`, phần chạy ở
 * `engine/native.ts`, phần quyết định nhóm nào có bed ở `services/mediaExportService.ts`.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * MỘT CÂU CỦA ĐẠI CA ĐẺ RA CẢ FILE NÀY
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * «nó cắt luôn cả video mà cắt luôn music thì đâu là gì là music».
 *
 * Hợp đồng đúng: **HÌNH bị cắt, NHẠC thì không.** Nhạc nền là một dải LIỀN MẠCH chạy suốt file
 * ra; điểm chuyển cảnh của hình rơi đúng vào nhịp của dải ấy. File này trả lời đúng một câu hỏi
 * để giữ được điều đó: *một bed vẽ trên TIMELINE thì nằm ở đâu trong FILE RA, và đọc từ giây nào
 * của file nhạc?*
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * VÌ SAO PHÉP ĐỔI TOẠ ĐỘ NÀY KHÔNG PHẢI LÀ MỘT PHÉP TRỪ
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * File gộp là các mảnh nối SÁT NHAU: `concat` bỏ qua khoảng trống. Nên thời gian trên timeline
 * và thời gian trong file ra là HAI trục khác nhau ngay khi nhóm có một khe hở — và nhóm
 * highlight CÓ THỂ có khe hở (`dungNhapHighlight` bỏ trống một ô nhịp khi không đoạn tư liệu nào
 * đủ dài, và nó nói ra con số ấy). Trừ thẳng `bed.startTime - nhóm.startTime` là đúng khi không
 * có khe và sai IM LẶNG khi có: nhạc vào trễ đúng bằng tổng khe hở, tức lệch nhịp từ khe đầu
 * tiên trở đi. `moc()` dưới đây là phép đổi trục ấy, viết ra một lần.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * KHE HỞ ĐƯỢC NUỐT, BED KHÔNG NHẢY THEO — VÀ ĐÓ LÀ MỘT LỰA CHỌN, KHÔNG PHẢI MỘT THIẾU SÓT
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Có hai cách hiểu một bed bắc qua khe hở, và chỉ một cái giữ được lời hứa:
 *
 *   (a) *bám timeline* — sau mỗi khe, nhảy con trỏ đọc trong file nhạc lên đúng bằng độ dài khe.
 *       Nhạc khi đó khớp với «giờ trên timeline», nhưng file ra có một cú NHẢY ở mỗi khe: đúng
 *       cái «cắt luôn music» mà đợt này sinh ra để chữa.
 *   (b) *bám file ra* — nhạc chảy liên tục, khe hở của hình bị nuốt. ← CHỌN CÁI NÀY.
 *
 * Nói cách khác: mốc VÀO nhạc lấy theo timeline (đúng chỗ người dựng đặt bed), còn từ đó trở đi
 * nhạc chảy theo file ra. Đây là điều duy nhất khiến câu «so mẫu PCM với nhạc gốc phải khớp gần
 * như trùng» có thể đúng, và gate đo đúng câu ấy.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * FADE ĐƯỢC CẮT, KHÔNG ĐƯỢC TÍNH LẠI — TRỤC CỦA BAO FADE LÀ TRỤC CỦA BED
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Tới sáng 08/09 hàm dưới đây còn hỏi hai câu nhị phân — «nhóm có chứa ĐẦU bed không / CUỐI bed
 * không» — rồi cho fade hoặc cho 0. Đó đúng lớp lỗi mà đường CLIP đã bỏ hôm 04/09 (`core/
 * nhacMoc.ts`, `MusicAddIn.headCutSec`), chỉ là đường NHÓM chưa được sửa theo.
 *
 * Cái bẫy nó đẻ ra KHÔNG hiếm: tổng file ra của nhóm ngắn hơn bề rộng bed trên thước ngay khi
 * nhóm có MỘT chuyển cảnh (mảnh kế bắt đầu sớm hơn) hoặc MỘT khe hở (`dungNhapHighlight` bỏ
 * trống một ô nhịp). Khi ấy `coCuoiBed` là false và fade-ra bị xoá trắng — đo thật trên file ra
 * qua đường nhóm (gate §5a): 6 lát cuối phẳng lì 1,000 trong khi bao fade hứa 0,750 → 0,438,
 * lệch 0,563. Nhạc bị CHÉM ngang ở cuối reel, trong khi lane vẫn vẽ gradient và khung xem trước
 * vẫn vuốt nhỏ. Đầu bed cũng thế: bed vào sớm 4 s ⇒ lát đầu 1,000 thay vì 0,563 (lệch 0,436).
 *
 * Luật đúng — CÙNG MỘT luật với đường clip: bao fade thuộc về BED và dựng trên trục CỦA BED
 * (0…`duration`). Nhóm chỉ lấy LÁT `[boDau, boDau + lengthSec]` của bao fade ấy, và nói ra hai
 * số để engine cắt được: `headCutSec` = `boDau`, `fullDurationSec` = độ dài thật của bed. Nhóm
 * nuốt trọn bed ⇒ `boDau = 0` và `fullDurationSec = lengthSec`, tức không có gì để cắt và chuỗi
 * lọc không đổi một byte.
 */
import type { BedMix, ClipAddIns } from '../engine/types';
import { giayNguonTaiGiayClip, laTocDoThuong, rateCuaClip, type TocDoClip } from './tocDo';
import { chuanHoa, coMoc, type DuongCong } from './duongCong';
import type { ProbeResult } from './types';

/** Một mảnh của nhóm gộp, đúng hai con số mà phép đổi trục cần. */
export interface ManhNhom {
  /** Chỗ mảnh được VẼ trên timeline, giây. */
  timelineStart: number;
  /**
   * Độ dài mảnh TRONG FILE RA, giây. Bằng `(endTime − startTime) / rate` — KHÔNG bằng đoạn
   * nguồn từ khi có tốc độ clip (FC-1, 10/09). Bed đặt mốc trên FILE GỘP, nên nó phải đọc trục
   * của file ra; nạp nhầm đoạn nguồn thì mọi mốc sau một mảnh đã đổi tốc độ đều lệch.
   */
  doDai: number;
  /**
   * Giây CHỒNG của chuyển cảnh sang mảnh kế (04/09), 0 / vắng = nối sát. Mảnh kế bắt đầu trong
   * file ra SỚM hơn đúng ngần này — nên tổng file gộp và mọi mốc sau mối nối đều lùi theo.
   */
  chuyenCanhRaGiay?: number;
}

/** Giây chồng đã chuẩn hoá của mảnh — vắng / hỏng / âm = 0, và không quá độ dài mảnh. */
function chong(m: ManhNhom): number {
  const d = m.chuyenCanhRaGiay ?? 0;
  return Number.isFinite(d) && d > 0 ? Math.min(d, Math.max(0, m.doDai)) : 0;
}

/** Bed như nó nằm trên timeline — tập con của `MusicTrack` mà phép này thật sự đọc. */
export interface BedTrenTimeline {
  path: string;
  /** Vẽ ở đâu trên timeline, giây. */
  startTime: number;
  /** Vẽ dài bao nhiêu trên timeline, giây. */
  duration: number;
  /** Trim trái: đọc từ giây nào của FILE nhạc. */
  sourceOffsetSec?: number;
  volume: number;
  fadeInSec?: number;
  fadeOutSec?: number;
  /** Tốc độ của dải — chỉ dải tách từ clip đổi tốc độ. Vắng = 1×. */
  tocDo?: TocDoClip | null;
  /** Đường cong âm lượng CỦA CẢ BED, đã chuẩn hoá (HM-FC-28). Vắng = núm `volume` tĩnh. */
  duongCong?: DuongCong;
}

/** Sai số dấu phẩy động của các phép cộng dồn dưới đây. Không phải một ngưỡng thẩm mỹ. */
const EPS = 1e-6;

function kep(x: number, thap: number, cao: number): number {
  return Math.min(cao, Math.max(thap, x));
}

/**
 * Tổng thời lượng FILE RA của nhóm — tổng độ dài các mảnh, KHÔNG phải khoảng cách đầu-cuối trên
 * timeline. Hai số ấy chỉ bằng nhau khi nhóm không có khe hở nào.
 */
export function doDaiFileGop(manh: readonly ManhNhom[]): number {
  // Mảnh chót không có mảnh kế để chồng — `chong` của nó bị bỏ, dù file dự án sửa tay có ghi.
  return manh.reduce(
    (tong, m, i) => tong + Math.max(0, m.doDai) - (i < manh.length - 1 ? chong(m) : 0),
    0,
  );
}

/**
 * Đổi một mốc thời gian TIMELINE sang thời gian trong FILE RA.
 *
 * Trước mảnh đầu ⇒ 0. Sau mảnh chót ⇒ tổng. Rơi vào khe hở giữa hai mảnh ⇒ đầu mảnh SAU (khe
 * không tồn tại trong file ra, nên không có toạ độ nào khác đúng cho nó).
 */
export function mocTrenFileGop(manh: readonly ManhNhom[], tGiay: number): number {
  let daQua = 0;
  for (let i = 0; i < manh.length; i += 1) {
    const m = manh[i];
    const dai = Math.max(0, m.doDai);
    if (tGiay < m.timelineStart) return daQua;
    if (tGiay < m.timelineStart + dai) return daQua + (tGiay - m.timelineStart);
    // Chuyển cảnh (04/09): mảnh kế bắt đầu SỚM hơn `chong` giây trong file ra.
    daQua += dai - (i < manh.length - 1 ? chong(m) : 0);
  }
  return daQua;
}

/**
 * Bed trên timeline → dải nhạc của file gộp, hoặc `null` khi bed không nghe được trong nhóm.
 *
 * `null` là câu trả lời THẬT cho ba ca: nhóm rỗng, bed nằm hoàn toàn ngoài nhóm, bed đã bị trim
 * cụt tới mức không còn giây nào. Người gọi ghi chú hay im lặng là việc của họ — ở đây chỉ có
 * toán.
 */
export function bedChoNhom(manh: readonly ManhNhom[], bed: BedTrenTimeline): BedMix | null {
  const tong = doDaiFileGop(manh);
  if (manh.length === 0 || !(tong > 0)) return null;
  if (!(bed.duration > 0)) return null;

  const dauNhom = manh[0].timelineStart;
  /* Phần bed nằm TRƯỚC nhóm bị bỏ — và bỏ bằng cách đẩy con trỏ đọc trong FILE nhạc, không phải
     bằng cách cắt sau. Bed 1× thì số giây timeline bỏ đi bằng đúng số giây file bỏ đi; dải tách từ
     clip đổi tốc độ thì ×rate — cùng phép `latNhacTrongClip` của đường clip lẻ. */
  const boDau = Math.max(0, dauNhom - bed.startTime);
  const conLai = bed.duration - boDau;
  if (!(conLai > EPS)) return null;

  const atSec = kep(mocTrenFileGop(manh, Math.max(bed.startTime, dauNhom)), 0, tong);
  const lengthSec = Math.min(conLai, tong - atSec);
  if (!(lengthSec > EPS)) return null;

  return {
    path: bed.path,
    sourceOffsetSec: Math.max(0, bed.sourceOffsetSec ?? 0) + giayNguonTaiGiayClip(boDau, rateCuaClip(bed)),
    atSec,
    lengthSec,
    volume: kep(bed.volume, 0, 4),
    /* BAO FADE CỦA CẢ BED, chuyền nguyên. KHÔNG kẹp vào `lengthSec` nữa: kẹp vào lát là tính
       lại bao fade theo một trục không phải trục của nó. `musicSteps` kẹp vào CẢ dải
       (`clamp(fade, 0, caDai)`) rồi đặt `st = caDai − fadeOut ≥ 0`, nên lời cảnh báo cũ ở đây
       («fade dài hơn dải ⇒ `afade` với `st` âm ⇒ FFmpeg nuốt im lặng rồi cho ra dải gần câm»)
       đã hết hiệu lực — cái bẫy ấy nay bị chặn ở đúng chỗ dựng chuỗi lọc, một lần cho cả hai
       đường. `Math.max(0, …)` giữ lại vì một số âm trong file dự án sửa tay vẫn là số âm. */
    fadeInSec: Math.max(0, bed.fadeInSec ?? 0),
    fadeOutSec: Math.max(0, bed.fadeOutSec ?? 0),
    /* HAI SỐ NÓI BAO FADE ẤY DỰNG TRÊN TRỤC NÀO. `boDau` giây đầu bed bị nhóm nuốt; bed dài
       `duration` giây trên thước. Engine dựng bao fade trên CẢ dải rồi `atrim` lấy đúng lát —
       xem `musicSteps`. `Math.max` là cầu chì cho file dự án sửa tay có `duration` nhỏ hơn lát
       thật (khi ấy dải ngắn hơn thứ nhóm đang phát, và số nhỏ hơn sẽ cắt cụt nhạc). */
    headCutSec: boDau,
    fullDurationSec: Math.max(lengthSec + boDau, bed.duration),
    // Chỉ khi ≠ 1× — bed thường giữ nguyên hình dạng `BedMix` cũ.
    ...(laTocDoThuong(bed.tocDo) ? {} : { tocDo: bed.tocDo }),
    /* ĐƯỜNG CONG ÂM LƯỢNG ĐI NGUYÊN BED (HM-FC-28) — không cắt theo nhóm, cùng lẽ bao fade ngay trên: mốc
       tính từ đầu bed, `musicSteps` áp nó trên CẢ dải rồi mới `atrim` lấy lát của nhóm. Chỉ khi kênh có
       mốc — bed núm tĩnh giữ nguyên hình dạng `BedMix` cũ, argv y từng byte. */
    ...(coMoc(bed.duongCong?.amLuong) ? { duongCong: { amLuong: chuanHoa(bed.duongCong?.amLuong) } } : {}),
  };
}

/**
 * File ĐÃ NỐI của nhóm có luồng tiếng không — câu hỏi mà lượt trộn cuối BẮT BUỘC phải hỏi.
 *
 * `[0:a]` trong một filtergraph là lỗi CỨNG khi file không có luồng tiếng, và reel dựng từ
 * nguồn câm (flycam xuất không tiếng) là ca thường chứ không phải ca hiếm. Một mảnh góp luồng
 * tiếng khi ĐỦ CẢ HAI:
 *
 *   · nguồn của nó có luồng tiếng (probe của CHÍNH mảnh — mỗi mảnh một nguồn, Mũi M);
 *   · nó KHÔNG bị cắt bằng `-an` (`addIns.muteSource`, tức clip tắt tiếng trên timeline).
 *
 * Bỏ vế thứ hai là ca «tắt tiếng vài clip trong nhóm»: probe nói CÓ, file nối có thể KHÔNG, và
 * lượt trộn cuối chết với một câu lỗi về `[0:a]` mà không ai nối được về clip nào.
 *
 * Không mảnh nào đo được ⇒ `true`. Bỏ mất tiếng thật là lỗi IM LẶNG; tham chiếu một luồng không
 * có là lỗi ỒN ÀO và chỉ đúng chỗ — cùng phía an toàn mà `planAddIns` đã chọn.
 */
export function coTiengGoc(
  manh: ReadonlyArray<{ probe?: ProbeResult | null; addIns?: ClipAddIns | null }>,
  probeChung?: ProbeResult | null,
): boolean {
  const gopTieng = manh.filter((m) => m.addIns?.muteSource !== true);
  /* MỌI mảnh đều `-an` ⇒ file nối KHÔNG có luồng nào, chắc chắn. Phải trả lời TRƯỚC đường lùi
     «chưa đo được» ngay dưới: hai câu hỏi khác nhau («không mảnh nào góp» vs «không mảnh nào đo
     được») mà chung một `daDo.length === 0` là chỗ hai nghĩa đè lên nhau, và nghĩa sai thắng. */
  if (manh.length > 0 && gopTieng.length === 0) return false;
  const daDo = gopTieng
    .map((m) => (m.probe !== undefined ? m.probe : probeChung))
    .filter((pr): pr is ProbeResult => pr != null);
  return daDo.length === 0 ? true : daDo.some((pr) => !!pr.audio);
}
