import { chuanBienDoi, dauBienDoi } from '../core/bienDoiClip';
import { chuoiChuyenDongMuot } from './chuyenDongMuot';
import { bieuThucAlphaMatNaLop } from '../core/matNaLop';
import { thuTuGhepLop } from '../core/thuTuLop';
import { laHoaTron } from '../core/hoaTron';
import { chuoiGhepHoaTron } from './chuoiHoaTron';
import { chuoiMatNaHinh, chuoiMatNaNguoi, chuoiMatNaTuDo } from './chuoiMatNa';
import { tiengBrollDungDuoc } from '../core/tiengBroll';
import { dauVaoXuat } from '../core/matNaNguoi';
/**
 * FFmpeg argument construction.
 *
 * This module is the single source of truth for *how* a cut is performed. The native engine spawns
 * these arguments, the web engine feeds them to ffmpeg.wasm, and the script exporter writes them
 * into a `.sh`/`.bat` — so all three paths cut identically, and there is exactly one place to fix
 * if a flag turns out to be wrong.
 *
 * Pure functions, no I/O, no platform assumptions. That is what makes it testable.
 */

import { bieuThucGiayRaDuong, chuoiAtempo, chuoiAtempoDuong, chuoiDoiCaoDo, kepTocDo, laTocDoThuong, rateCuaClip, tbDuong } from '../core/tocDo';
import { chuanGiuKhung, coGiuKhung, doDaiRaCuaManh } from '../core/giuKhung';
import { kepChuyenCanh } from '../core/chuyenCanh';
import { laMatNaChuoi, matNaCuaClip } from '../core/matNa';
import type { MatNa } from '../core/matNa';
/* Khe hiệu ứng hình MỚI (HM-KT-07): mắt lọc do từng bản khai dựng, sổ `hieuUng/` sắp theo bậc. */
import { chuoiHieuUng, hieuUngDungDuoc, type HieuUngAddIn } from '../hieuUng';
/* Đường cong tham số. Đổi tên khi nhập để trong file này không có hai thứ cùng tên «chuanHoa»/«laPhang» —
   cả hai từ ấy quá chung để mang một nghĩa duy nhất trong một file đầy phép chuẩn hoá khác. */
import {
  bieuThucDuongCong as bieuThucMoc,
  chuanHoa as chuanHoaMoc,
  coMoc as coMocMoc,
  giaTriTai as giaTriTaiMoc,
  laPhang as laPhangMoc,
} from '../core/duongCong';
import type { DiemMoc, KenhDuongCong } from '../core/duongCong';
// HM-FC-09 — bezier «nảy» đi quá mốc: đỉnh/đáy của kênh phải đọc cả điểm mẫu, không chỉ mốc.
import { coVuotMoc, cucTriDuongCong } from '../core/duongCong';
import { GIOI_HAN_BIEN_DOI } from '../core/bienDoiClip';
import { CO_MAC_DINH_PHAN_TRAM, tranCoCua } from '../core/coKhungHinh';
import { banDocApDung } from '../core/banDoc';
import { chuoiBanDoc } from './banDoc';
import type {
  CutMode,
  MucAmLuong,
  ProbeResult,
  ProbeStream,
  RenderSettings,
} from '../core/types';
import { toFFmpegTime } from '../core/timecode';
import { chuoiNenMo, chuoiVienDen } from './nenMo';
/* Hai kiểu chuyển cảnh riêng (HM-FC-13 lát B): đồ thị ở file thuần riêng, nối vào `chuoiChuyenCanh`. */
import { chuoiChuyenCanhRieng, laKieuRieng } from './chuyenCanhRieng';
import type { KhungNoi } from './chuyenCanhRieng';
/* Màu nguồn (HM-FC-15/16/36): HDR→BT.709, ghi đè dải, 10-bit — một mô-đun, ba đường (cắt · đo rung · ô mẫu). */
import { CO_NEN_MUOI_BIT, chuoiMauNguon, daiMauHopLe, docMauLuong, muoiBitHieuLuc, type MauLuongTho } from './mauNguon';
import type {
  BedMix,
  ChinhMau,
  ChongRungAddIn,
  ChuyenCanh,
  ClipAddIns,
  DieuChinhAddIn,
  DuongCongAddIn,
  KieuChuyenCanh,
  KieuXfade,
  LutAddIn,
  MinDaAddIn,
  MoHinh,
  MucChongRung,
  MucKhuOn,
  MusicAddIn,
  PhuDeAddIn,
  SourceAudioFx,
  TextAddIn,
  VideoAddIn,
} from './types';

export interface CutRequest {
  inputPath: string;
  outputPath: string;
  start: number;
  end: number;
  mode: CutMode;
  /* Ba ô khổ/fps/bitrate vào ĐÂY chứ không vào một object cấu hình thứ hai — `RenderSettings` là chủ sở
     hữu duy nhất của cấu hình xuất, và `encodeArgs` là chỗ duy nhất dịch nó ra argv. Cả ba là TUỲ CHỌN ở
     tầng này (`?`) vì nhiều gate dựng `settings` bằng tay; vắng = «như nguồn», đúng mặc định của
     `RenderSettings`. */
  settings: Pick<RenderSettings, 'encoder' | 'quality' | 'overwrite'> &
    Partial<Pick<RenderSettings, 'khoHinhRa' | 'fpsRa' | 'bitrateRa' | 'concurrency' | 'banDoc' | 'giu10bit' | 'haStereo'>>;
  probe?: ProbeResult | null;
  /** Hardware encoder to prefer, resolved by the caller from the host platform. */
  hwEncoder?: HwEncoder | null;
  /**
   * Overlays and music to composite into this clip.
   *
   * Absent, null or empty means the plain cut path, whose argument vector must stay byte-identical — that
   * is the path `check:cut:args` measures against real FFmpeg.
   *
   * A caption in `addIns.text` is only burned in once it carries a `pngPath` — see `RenderedTextAddIn`.
   */
  addIns?: ClipAddIns | null;
  /**
   * Common stream shape used only while staging pieces of a cross-source merge.
   *
   * Concat demuxer with `-c copy` does not validate that adjacent files have the same geometry,
   * frame rate or audio stream layout. It can therefore exit 0 while producing a file that freezes
   * or loses sound at the join. Every piece in one multi-source group receives the same profile and
   * is re-encoded before concat, so the final copy is joining genuinely compatible streams.
   */
  normaliseForConcat?: ConcatNormalisation | null;
}

export interface ConcatNormalisation {
  width: number;
  height: number;
  fps: number;
  /** True when every staged piece must contain a 48 kHz stereo audio stream (silence if needed). */
  withAudio: boolean;
  /**
   * CHỈ CHUẨN HOÁ TIẾNG — nhánh hình KHÔNG bị đụng tới.
   *
   * Nhóm gộp MỘT NGUỒN không cần chuẩn hoá hình: mọi mảnh cùng khổ, cùng fps, cùng timebase vì chúng ra từ
   * một file. Nhưng chúng VẪN có thể lệch khổ mẫu TIẾNG: mảnh có hiệu ứng tiếng đi qua `aformat` (48 kHz
   * stereo) còn mảnh trơn đi `-map 0:a:0?` và giữ nguyên khổ mẫu của máy quay. Nối hai mảnh như thế (nguồn
   * 44,1 kHz) bằng `concat -c copy` ⇒ **mã thoát 0, không một chữ cảnh báo**, tiếng lệch 0,466 s so với
   * hình và chạy nhanh 48000/44100 = 1,0884 lần từ mối nối trở đi.
   *
   * Bật cờ này là bảo `planAddIns`: dựng nhánh tiếng theo khổ chung, còn nhánh hình thì ĐỪNG đụng vào —
   * thêm `scale`/`fps` cho một khổ vốn đã đúng là trả tiền lấy mẫu lại và làm argv của cả kho clip cũ nhích
   * vô cớ.
   */
  chiTieng?: boolean;
  /**
   * NỀN MỜ thay viền đen cho mảnh khác tỉ lệ khung nhóm (HM-FC-14) — `duToanNhomGop` bật khi
   * lô chọn `nenKhacTiLe: 'mo'` VÀ nhóm có hơn một nguồn. Vắng ⇒ viền đen, argv như cũ từng byte.
   */
  nenMo?: boolean;
}

/**
 * KHỔ MẪU TIẾNG CHUNG của một nhóm gộp — MỘT vật mang con số, hai cách diễn đạt.
 *
 * `AUDIO_MIX_FORMAT` (chuỗi filter) và mọi phép so trong cổng đều đọc từ đây, nên không có
 * đường nào để hai chỗ nói hai con số.
 */
export const KHO_MAU_TIENG_CHUNG = { sampleRate: 48000, channelLayout: 'stereo', channels: 2 } as const;

/**
 * MỘT MẢNH CỦA NHÓM GỘP SẼ GHI RA KHỔ MẪU TIẾNG NÀO — hàm THUẦN, để `nhomGop` hỏi được câu ấy
 * TRƯỚC khi dựng argv.
 *
 *   · `khong` — không có luồng tiếng nào (`-an` vì tắt tiếng, hoặc nguồn câm và không nhạc);
 *   · `chuan` — đi qua filtergraph tiếng, nên kết thúc bằng `AUDIO_MIX_FORMAT` ⇒ ĐÚNG
 *     `KHO_MAU_TIENG_CHUNG` (48 kHz stereo);
 *   · `goc`   — `-map 0:a:0?` thẳng, giữ nguyên khổ mẫu của NGUỒN (44,1 kHz với máy quay đang thử).
 *
 * ⚠️ HÀM NÀY PHẢI KỂ ĐÚNG CÂU CHUYỆN CỦA NHÁNH TIẾNG TRONG `planAddIns`. Không gộp được thành
 * một vật vì `planAddIns` dựng CHUỖI còn hàm này trả PHÂN LOẠI; bù lại cổng `check:cut:xuatchuan`
 * (phần B) đối chiếu hai bên bằng ffprobe trên FILE THẬT cho từng hình dạng mảnh — lệch một ca là đỏ.
 */
export type KhoTiengManh = 'khong' | 'chuan' | 'goc';

export function khoTiengCuaManh(
  addIns: ClipAddIns | null | undefined,
  coTiengNguon: boolean,
): KhoTiengManh {
  const music = (addIns?.music ?? []).filter((track) => !!track.path);
  // `musicSteps` và `amix` đều kết ở `AUDIO_MIX_FORMAT`, nên có nhạc là chắc chắn khổ chung.
  if (music.length > 0) return 'chuan';
  // Tiếng B-roll (HM-FC-27): cùng `amix` + `AUDIO_MIX_FORMAT` với nhạc ⇒ khổ chung; cùng câu hỏi `planAddIns` hỏi.
  if ((addIns?.videos ?? []).some(tiengBrollDungDuoc)) return 'chuan';
  if (!coTiengNguon || addIns?.muteSource) return 'khong';
  return coHieuUngTiengGoc(addIns) ? 'chuan' : 'goc';
}

/**
 * TIẾNG VÒM QUA CHUỖI TIẾNG GỐC MÀ VẪN GIỮ BỐ CỤC (F2, 26/09) — số kênh nguồn, hay `undefined` (nhánh kết
 * `AUDIO_MIX_FORMAT` ⇒ stereo như cũ). Mọi mắt của `sourceAudioSteps` (atempo · asetrate · afftdn · afade · volume ·
 * atrim/apad/adelay) xử lý TỪNG kênh, nên clip vòm chỉ có hiệu ứng tiếng GỐC giữ được 5.1 khi mắt cuối thôi ghim
 * `stereo` (`AUDIO_GIU_BO_CUC`); `encodeArgs` nhận số kênh ấy (bitrate theo bảng, luật ④). KHÔNG giữ — tức phải hạ,
 * và hạ chỉ khi người dựng chọn «Hạ tiếng vòm về stereo» (`lyDoHaVomXuLy` chặn RENDER trước đó):
 *   · trộn nhạc / tiếng B-roll — hai bố cục khác nhau vào một `amix`;
 *   · mảnh của nhóm gộp chuẩn hoá (`normalise`) — khổ chung của nhóm là `KHO_MAU_TIENG_CHUNG` (stereo).
 * Nguồn ≤ 2 kênh ⇒ `undefined` ⇒ argv mono/stereo trùng từng byte (luật audio).
 */
export function kenhVomGiuDuoc(
  addIns: ClipAddIns | null | undefined,
  probe: ProbeResult | null | undefined,
  normalise: ConcatNormalisation | null | undefined,
  haStereo: boolean | undefined,
): number | undefined {
  const kenh = probe?.audio?.channels ?? 0;
  if (haStereo === true || kenh <= 2 || normalise || addIns?.muteSource || !coHieuUngTiengGoc(addIns)) return undefined;
  const tron = (addIns?.music ?? []).some((t) => !!t.path) || (addIns?.videos ?? []).some(tiengBrollDungDuoc);
  return tron ? undefined : kenh;
}

/**
 * A caption that has already been drawn to a PNG on disk.
 *
 * The `text`, `fontSize`, `color` and `opacity` on `TextAddIn` describe what was rasterised and are
 * not consulted here — the pixels are the truth. Only the window and the position still matter,
 * because `overlay` places the finished bitmap and gates it with `enable=`.
 *
 * A narrowing of `TextAddIn`, not an extension of it: `pngPath` is declared there now, so this type
 * says "staged" rather than papering over a field the shared shape did not have.
 */
export type RenderedTextAddIn = TextAddIn & { pngPath: string };

/**
 * Every hardware encoder the app will ever offer, and the reason the list has to be complete.
 *
 * Leaving `hevc_qsv` / `hevc_amf` out is not neutral: HEVC on an Intel or AMD Windows machine would get no
 * hardware encoder at all and fall silently to `libx265 -preset medium` — the slowest path this app can
 * take. The name has to appear in two places at once to be usable: here and `KNOWN_HW_ENCODERS` in
 * `src-tauri/src/cut.rs`. Either one missing it makes the entry dead rather than optional.
 */
export type HwEncoder =
  | 'h264_videotoolbox'
  | 'hevc_videotoolbox'
  | 'h264_nvenc'
  | 'hevc_nvenc'
  | 'h264_qsv'
  | 'hevc_qsv'
  | 'h264_amf'
  | 'hevc_amf';

/**
 * Whether this request will re-encode, asked without building the whole argument vector.
 *
 * Exists because `buildCutArgs` decides the mode itself — note 3 on `buildCutArgs`: add-ins force
 * `precise` whatever the caller passed — so `request.mode === 'precise'` is not the answer, and a caller
 * that used it would misjudge exactly the clips that cost the most. Shares `planAddIns` with the builder
 * rather than re-deriving the rule, so the two cannot disagree.
 */
function resolvesToPrecise(request: CutRequest): boolean {
  /* Cùng ba cửa của `buildCutArgs` — người xếp lane phải biết một lô ghim bitrate là một lô
     ĐANG NÉN LẠI, không thì bốn lượt libx264 cùng chen một CPU vì tưởng chúng là copy. */
  return request.mode === 'precise' || epNenLai(request.settings) || planAddIns(request) !== null;
}

/**
 * Whether this cut will burn CPU rather than hand the work to a media chip.
 *
 * The scheduling question, not the quality one: a software encode already saturates every core, so two at
 * once finish later than two in sequence, while a copy or a VideoToolbox encode is happy in parallel.
 * `engine/native.ts` uses this to decide which tasks share a single lane.
 */
export function reencodesInSoftware(request: CutRequest): boolean {
  if (!resolvesToPrecise(request)) return false;
  return nenBangPhanMem(request.settings, request.hwEncoder);
}

/** Một lượt NÉN LẠI (đã biết chắc là nén) chạy trên CPU hay trên chip — mối nối xfade hỏi cùng câu. */
export function nenBangPhanMem(settings: Pick<RenderSettings, 'encoder' | 'quality'>, hwEncoder: HwEncoder | null | undefined): boolean {
  // prores_ks has no hardware path here; it is chosen ahead of any `hwEncoder` in `encodeArgs`.
  if (settings.encoder === 'prores') return true;
  return !hwEncoder;
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
 * KHỔ HÌNH · FPS · BITRATE MỤC TIÊU CỦA LÔ — giao «bản 1080p» từ master 4K trong MỘT lượt nén, không đi
 * vòng qua phần mềm khác (nén hai lần, mất chất lần hai).
 * ══════════════════════════════════════════════════════════════════════════════════════════ */

/**
 * BA Ô NÀY CÓ ÉP CLIP PHẢI NÉN LẠI KHÔNG — MỘT câu hỏi, MỘT chỗ trả lời.
 *
 * `-c copy` là remux: nó không giải mã một khung nào, nên nó KHÔNG hạ được khổ, KHÔNG đổi được
 * fps, KHÔNG ghim được bitrate. Ba ô này mà bật thì clip PHẢI sang đường nén lại — và điều đó
 * phải nói ra trên màn, không được âm thầm (luật kho: đường copy là «tốc độ đĩa», mất nó là mất
 * hàng chục phút mỗi lô, người dựng có quyền biết trước).
 *
 * Vì sao là hàm xuất khẩu chứ không phải ba dấu `if` rải rác: bốn khách cùng hỏi câu này —
 * `planAddIns` (dựng mắt lọc), `buildCutArgs` (chọn chế độ), `mediaExportService` (kế hoạch lô +
 * câu giải thích trên hàng clip) và `BulkRenderModal` (câu cảnh báo). Bốn bản chép tay là bốn
 * chỗ để màn hình hứa một đằng và argv làm một nẻo.
 */
export function epNenLai(
  settings: Partial<Pick<RenderSettings, 'khoHinhRa' | 'fpsRa' | 'bitrateRa' | 'banDoc'>> | null | undefined,
): boolean {
  if (!settings) return false;
  return (
    (settings.khoHinhRa ?? null) !== null ||
    (settings.fpsRa ?? null) !== null ||
    (settings.bitrateRa ?? null) !== null ||
    /* BẢN DỌC (HM-AI-22) là một quyết định KHỔ RA của lô, cùng hạng `khoHinhRa`: bật là cả lô nén lại —
       clip dọc không đổi khung nhưng cũng không được ra copy lẫn giữa các clip vừa dựng lại khung. */
    (settings.banDoc ?? 'tat') !== 'tat'
  );
}

/**
 * MẮT LỌC HẠ KHỔ — `null` khi lô để «như nguồn».
 *
 * Đo bằng sidecar thật (`ffmpeg-aarch64-apple-darwin`), nấc 1080, bốn nguồn:
 *   · 3840×2160 ngang ⇒ **1920×1080**, SAR 1:1
 *   · 2160×3840 dọc   ⇒ **1080×1920**, SAR 1:1   ← luật CẠNH NGẮN
 *   · 1280×720        ⇒ **1280×720**  (KHÔNG phóng to)
 *   · 1442×1081       ⇒ **1442×1080** (cạnh kia tự về số chẵn)
 *
 * BỐN QUYẾT ĐỊNH TRONG MỘT CHUỖI:
 *  1. `if(gte(iw,ih),…)` — hỏi FFMPEG khổ thật, không tính bằng JS từ `probe`. Nguồn điện thoại mang
 *     metadata xoay: `probe` báo 3840×2160 trong khi khung VÀO filtergraph đã là 2160×3840 (ffmpeg tự xoay
 *     trước bộ lọc). Tính bằng JS ở ca ấy là bóp méo cả băng.
 *  2. `-2` chứ không `-1` cho cạnh còn lại: giữ khổ chẵn cho yuv420p. (Ở lớp phủ thì `-2` đẻ SAR lẻ — xem
 *     `chuoiCoDong`; ở đây nó là ĐÚNG chỗ.)
 *  3. `min(T,…)` — không phóng to. 720p xin 1080p là một file nặng hơn mà không nét hơn.
 *  4. `trunc(…/2)*2` — cạnh mục tiêu tự về chẵn. Nguồn có cạnh LẺ (yuv444/rgb) mà không có phép này thì
 *     `min()` trả số lẻ và libx264 ĐỎ CỨNG («height not divisible by 2»).
 *
 * DẤU PHẨY PHẢI THOÁT (`\,`) và cả biểu thức nằm trong nháy đơn: trong filtergraph, dấu phẩy chưa thoát là
 * dấu ngắt MẮT LỌC — ffmpeg đi tìm một filter tên rỗng và chết («No such filter: ''»).
 */
export function chuoiKhoHinhRa(kho: RenderSettings['khoHinhRa'] | undefined): string | null {
  if (kho === null || kho === undefined) return null;
  const chan = (canh: 'iw' | 'ih') => `trunc(min(${kho}\\,${canh})/2)*2`;
  return `scale=w='if(gte(iw\\,ih)\\,-2\\,${chan('iw')})':h='if(gte(iw\\,ih)\\,${chan('ih')}\\,-2)'`;
}

/**
 * Builds the argument list for one cut.
 *
 * Two decisions here are worth understanding because they are the difference between a clip that
 * plays and one that does not:
 *
 * 1. **`-ss` goes before `-i`.** That makes ffmpeg seek by moving the file pointer instead of
 *    decoding and discarding everything from zero. On a 20 GB file that is the difference between
 *    "instant" and "several minutes per clip". Since ffmpeg 2.1 this is also frame-accurate when
 *    re-encoding, so there is no accuracy reason to use the slow form.
 *
 * 2. **The two modes need different duration flags**, and getting this wrong is the classic way a
 *    cutting script silently produces wrong-length clips.
 *
 *    `precise` re-encodes, so the output really does begin at the requested instant and the
 *    timestamp origin is reset to it. `-t <duration>` is correct there.
 *
 *    `copy` cannot begin at the requested instant — it can only begin at a keyframe, so ffmpeg
 *    silently backs up to the previous one. `-t <duration>` measured from the *requested* start
 *    then overshoots by exactly the backed-up amount: asking for 7.0→12.0 on a 2 s GOP yielded a
 *    6.145 s clip running 6.0→12.145 instead of the 5 s requested. The fix is `-copyts` (keep the
 *    source's own timestamps) plus `-to <end>` (an absolute point on that original timeline), so
 *    the clip always **ends where it was asked to**; `-avoid_negative_ts make_zero` then rebases
 *    the result to start at zero.
 *
 *    The clip is therefore a little longer at the head than requested. That is inherent to
 *    keyframe cutting, and it is the right trade for this workflow: an extra second before a
 *    makeup step is harmless, a missing first second of one is not. `resolveCopyStart` predicts
 *    the exact figure so the UI can show it per segment before anything is rendered.
 *
 * 3. **Add-ins force a re-encode.** A caption, an overlay image or a music bed has to be composited
 *    into the picture and the mix, and a stream copy by definition never decodes a frame — so a
 *    clip carrying any of them is switched to `precise` here rather than being silently written
 *    without its add-ins. It is switched *here*, not by the caller, because this is the only place
 *    that knows whether the add-ins actually produced a filter chain: an overlay image with no path
 *    on disk, or a caption that was never rasterised, produces nothing and keeps its lossless copy.
 *
 *    Music-only clips are included in that rule even though the video could in principle be copied.
 *    They cannot be, in this pipeline: a copied stream starts at the preceding keyframe while the
 *    audio graph's clock starts at the requested instant, so the music would land up to two seconds
 *    out of place.
 */
export function buildCutArgs(request: CutRequest): string[] {
  const { inputPath, outputPath, start, end, settings } = request;

  const plan = planAddIns(request);
  // See note 3 above: pixels and mixed audio cannot be stream-copied.
  /* `epNenLai` là cửa THỨ HAI và nó phải đứng ở đây chứ không chỉ trong `planAddIns`: bitrate mục tiêu KHÔNG
     dựng mắt lọc nào (nó chỉ đổi cờ rate-control của `encodeArgs`), nên một lô «giữ nguyên khổ, giữ nguyên
     fps, ghim 8 Mbps» có `plan === null` mà vẫn bắt buộc phải nén lại. Thiếu dòng này thì `-c copy` chạy và
     file ra mang đúng bitrate của nguồn. */
  const mode: CutMode = plan || epNenLai(settings) ? 'precise' : request.mode;

  /* `-t` là độ dài ĐẦU RA — đoạn nguồn chia rate (+ giữ khung, HM-FC-07: `doDaiRaCuaManh`). Copy mode không
     bao giờ tới đây với tốc độ ≠ 1 hay giữ khung (planAddIns ép precise), nên `-to` bên copy vẫn theo giờ nguồn. */
  const duration = doDaiRaCuaManh(request);
  const args: string[] = [];

  /**
   * Overwrite or decline; never hang waiting for an interactive answer.
   *
   * **`-n` is not a skip.** Over an existing file FFmpeg prints "File '…' already exists. Exiting." and
   * **exits zero**. Emitting `-y` always and deciding skip-versus-overwrite in the app would need a
   * filesystem probe, a fourth clip status and a regenerated argv fixture, to reproduce a behaviour FFmpeg
   * already implements. The reporting is guarded where it could break instead: `spawn_and_track` in
   * `src-tauri/src/cut.rs` refuses to call a run successful when the output's size and mtime did not change
   * or when stderr carries "already exists", and `explainCutFailure` turns that into the sentence naming
   * CUT_CONFIG's Overwrite switch. `overwrite` defaults ON, so `-n` is only reachable when the operator
   * deliberately asks for it.
   */
  args.push(settings.overwrite ? '-y' : '-n');
  args.push('-hide_banner', '-loglevel', 'error', '-stats');

  // Bộ mã phần cứng không giới hạn các luồng CPU của decoder/filter. Chia ngân sách
  // cho các job đang chạy; copy không decode nên giữ nguyên đường nhanh cũ.
  const cpuThreads = Math.max(1, Math.min(4, Math.floor(8 / Math.max(1, settings.concurrency || 4))));
  if (mode !== 'copy') {
    args.push('-filter_threads', String(cpuThreads), '-filter_complex_threads', String(cpuThreads));
  }

  if (mode === 'copy') {
    // Preserve source timestamps so `-to` below refers to the original timeline.
    args.push('-copyts');
  }

  // Fast seek: before -i.
  args.push('-ss', toFFmpegTime(start));
  if (mode !== 'copy') args.push('-threads', String(cpuThreads));
  args.push('-i', inputPath);

  // Add-in inputs follow the source, in the order `planAddIns` assigned their indices. They carry
  // no `-ss`: the seek above belongs to the input it precedes and must not shift an overlay.
  if (plan) {
    for (const arg of plan.extraInputs) {
      if (arg === '-i') args.push('-threads', String(cpuThreads));
      args.push(arg);
    }
  }

  if (mode === 'copy') {
    /**
     * BÙ `start_time` CỦA NGUỒN VÀO `-to`.
     *
     * `-ss` trước `-i` được FFmpeg TỰ cộng `start_time` của input (nên điểm VÀO khớp giờ người xem), nhưng
     * `-to` dưới `-copyts` so trên dấu thời gian GỐC chưa rebase — hai đầu của một khoảng cắt đọc HAI hệ toạ
     * độ khác nhau. Nguồn `start_time = 0` (mp4 quay thẳng) thì hai hệ trùng nhau; nguồn MPEG-TS/AVCHD
     * (start_time ~1.4s) hay .mov điện thoại (0.166s) thì ĐUÔI mỗi clip bị cắt cụt đúng `start_time` giây
     * (file .ts start_time 1.4667 xin [7,12] ra 3.866s thay vì 6.0s). Cộng `startTimeSec` của probe vào `-to`
     * đưa cả hai đầu về cùng hệ gốc; với start_time = 0 thì argv không đổi (fixture argv_cases).
     * `startTimeSec` là max(format, luồng hình) còn FFmpeg chỉ cộng mốc format vào `-ss`, nên ca hai mốc lệch
     * nhau chỉ có thể LỐ đuôi một chút — đúng chiều đánh đổi của chế độ copy («thừa một giây trước một bước
     * makeup thì vô hại, thiếu thì không»).
     */
    args.push('-to', toFFmpegTime(end + (request.probe?.startTimeSec ?? 0)));
  } else {
    args.push('-t', toFFmpegTime(duration));
  }

  if (plan) {
    args.push('-filter_complex', plan.filterComplex);
    args.push(...plan.maps);
  } else {
    // Keep the first video stream and the first audio stream if one exists. `-map 0` would also drag
    // in timecode and data streams, which several cameras write and which mp4 will refuse to mux.
    args.push('-map', '0:v:0');
    // Silencing a clip needs no filter graph and no re-encode, so it stays on the copy path.
    if (request.addIns?.muteSource) args.push('-an');
    else args.push('-map', '0:a:0?');
  }

  if (mode === 'copy') {
    args.push('-c', 'copy');
    // Rebases the kept timestamps so the clip starts at 0. Without it the first frames carry the
    // source's original timestamps and players show a long freeze before playback begins.
    args.push('-avoid_negative_ts', 'make_zero');
  } else {
    /* TAY-A3: chỉ tiếng đi THẲNG từ nguồn (`-map 0:a:0?`) mang bố cục kênh của nguồn; nhánh filtergraph ra stereo. */
    const tiengThang = plan ? plan.maps.includes('0:a:0?') : !request.addIns?.muteSource;
    /* F2: nhánh graph giữ bố cục vòm (`plan.kenhVom`) cũng mang số kênh ấy xuống bộ nén. */
    args.push(...encodeArgs(request, tiengThang ? request.probe?.audio?.channels : plan?.kenhVom));
    args.push('-threads', String(cpuThreads));
  }

  if (isMp4Like(outputPath)) {
    // Moves the index to the front so the file starts playing before it has fully downloaded —
    // these clips get uploaded to Drive and streamed by the AI server.
    args.push('-movflags', '+faststart');
  }

  args.push(outputPath);
  return args;
}

// ─────────────────────────────────────────────────────────────────────────────
// Add-ins — captions, overlay images and music burned into the clip
// ─────────────────────────────────────────────────────────────────────────────

/** Whatever the plain cut path has to change once add-ins are present. */
interface AddInPlan {
  /** `-i <path>` pairs for the extra inputs, in the order their indices were assigned. */
  extraInputs: string[];
  /** The value of `-filter_complex`: one argv element, chains separated by `;`. */
  filterComplex: string;
  /** `-map` (and possibly `-an`) arguments that replace the plain stream maps. */
  maps: string[];
  /** Số kênh vòm mà chuỗi tiếng gốc GIỮ (`kenhVomGiuDuoc`) — vắng ⇒ nhánh graph ra stereo. `encodeArgs` đọc nó. */
  kenhVom?: number;
}

/**
 * Every mixed stream is converted to one common format first.
 *
 * `amix` will not join streams that disagree on sample format, rate or layout, and a music file is
 * routinely 44.1 kHz mono while the camera is 48 kHz stereo. Without this the render fails on the
 * operator's own MP3 rather than on anything they did wrong.
 */
const AUDIO_MIX_FORMAT =
  `aformat=sample_fmts=fltp:sample_rates=${KHO_MAU_TIENG_CHUNG.sampleRate}` +
  `:channel_layouts=${KHO_MAU_TIENG_CHUNG.channelLayout}`;

/** `AUDIO_MIX_FORMAT` không ghim bố cục — mắt cuối của chuỗi tiếng gốc khi tiếng vòm được giữ (`kenhVomGiuDuoc`). */
const AUDIO_GIU_BO_CUC = `aformat=sample_fmts=fltp:sample_rates=${KHO_MAU_TIENG_CHUNG.sampleRate}`;

/**
 * BA NẤC KHỬ ỒN → THAM SỐ `afftdn` (con số đã chốt — đổi là đổi byte file ra).
 *
 * `nr` là mức trừ ồn tính bằng dB, `nf` là sàn ồn giả định.
 *
 *   · nhẹ  `nr=6:nf=-45`  — ù mic nhẹ
 *   · vừa  `nr=12:nf=-45` — điều hoà, quạt trần nhà thờ. `nr=12` LÀ MẶC ĐỊNH CỦA FILTER và cố ý KHÔNG đẩy
 *     cao hơn: thứ mà khử ồn mạnh tay giết đầu tiên ở lễ cưới là tiếng vọng của nhà thờ — đúng cái làm băng
 *     nghe có không khí. Ồn còn nghe được một chút thì thà thế, còn hơn giọng cha xứ nghe như qua điện
 *     thoại.
 *   · mạnh `nr=24:nf=-40` — máy phát điện ngoài sân. Sàn ồn nâng lên −40 vì nguồn ồn to thì sàn thật cũng
 *     cao; để −45 là bảo filter đi tìm một sự im lặng không tồn tại.
 *
 * KHÔNG DÙNG `arnndn` dù binary đóng gói CÓ nó. Lý do là ĐÓNG GÓI, không phải chất lượng: `arnndn` khai
 * `model <string>` là tham số BẮT BUỘC, không mặc định — chọn nó là phải nhét thêm một file `.rnnn` vào
 * `.dmg` và thêm một mục vào `check-engine-payload.mjs`, tức thêm một thứ có thể thiếu ở máy khách.
 * `afftdn` không cần file nào.
 *
 * Chuỗi ghi thẳng, không nội suy số: fixture argv so TỪNG BYTE, và một `${nr}` là một chỗ để `12` biến
 * thành `12.0` sau một lần dọn dẹp.
 */
export const THAM_SO_KHU_ON: Record<MucKhuOn, string> = {
  nhe: 'afftdn=nr=6:nf=-45',
  vua: 'afftdn=nr=12:nf=-45',
  manh: 'afftdn=nr=24:nf=-40',
};

/**
 * ĐỘ TRỄ CỦA `afftdn` (mẫu) ở tần số `sr` — mã ffmpeg `af_afftdn.c`: `sample_advance = sr/80` (chia nguyên),
 * `window_length = 3·sample_advance`, khung ra trễ `window − advance` = 2·⌊sr/80⌋. 48 kHz ⇒ 1200 mẫu = 25,0 ms,
 * mọi nấc (đo sidecar: nhẹ/vừa/mạnh đều +1200). MỘT phép cho cả hai chỗ bù: chuỗi tiếng gốc clip (dưới) và file
 * «Làm sạch giọng» (`lamSachGiong.ts`).
 */
export function treAfftdnMau(sr: number): number {
  return 2 * Math.floor(sr / 80);
}

/**
 * KHỬ ỒN TIẾNG GỐC CÓ BÙ TRỄ (TAY-A22, phương án A — 24/09). Chỉ nhánh có `afftdn`; tiếng không lọc KHÔNG đi qua đây.
 *
 * Trước: `afftdn` đứng trần ⇒ tiếng clip ra MUỘN 25 ms so với hình và 25 ms cuối của clip bị cắt (đo qua
 * `buildCutArgs`, nguồn 48 kHz lẫn 44,1 kHz, ba nấc, cả 2× và 0,5×). Bù y khuôn file sạch:
 *   · `aresample` về tần số CHUNG của đường trộn TRƯỚC — tần số ở mắt khử ồn phải BIẾT được lúc dựng argv (nguồn
 *     44,1 kHz trễ 1102 mẫu, 48 kHz trễ 1200); `aformat` cuối chuỗi vốn đã đổi về đúng tần số này;
 *   · `apad=pad_len` ĐUÔI trước `afftdn` (đuôi không mất), `atrim=start_sample` ĐẦU sau nó, `asetpts` ghim lại gốc —
 *     độ dài luồng giữ nguyên, mọi mắt sau (`afade` theo `st`, giữ khung) đo trên đúng đồng hồ clip.
 * Nguồn đã là file sạch (dải tách + «Làm sạch giọng») KHÔNG đi nhánh này — file ấy tự bù trong `CHUOI_LAM_SACH`,
 * và `musicSteps` không có `afftdn`.
 */
function chuoiKhuOnTiengGoc(nac: MucKhuOn): string[] {
  const sr = KHO_MAU_TIENG_CHUNG.sampleRate;
  const tre = treAfftdnMau(sr);
  return [`aresample=${sr}`, `apad=pad_len=${tre}`, THAM_SO_KHU_ON[nac], `atrim=start_sample=${tre}`, 'asetpts=PTS-STARTPTS'];
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
 * CHỐNG RUNG HAI LƯỢT — `vidstabdetect` + `vidstabtransform`
 * ══════════════════════════════════════════════════════════════════════════════════════════
 *
 * Tính năng DUY NHẤT cần hai lượt FFMPEG cho một clip, và cái giá ấy đo được (clip 720×1280 · 24 fps ·
 * 6 s, máy 18 nhân): lượt ĐO `vidstabdetect` 0,90 s + lượt CẮT `vidstabtransform` 0,70 s, so với 0,35 s cắt
 * thường libx264 ⇒ bật chống rung là clip đó tốn ≈ **4,6 lần** thời gian — lượt ĐO một mình đã đắt hơn cả
 * lượt cắt thường, vì nó phải giải mã TOÀN BỘ clip rồi dò khối chuyển động trên từng khung. Giao diện phải
 * nói con số này ra.
 *
 * FILE TRUNG GIAN KHÔNG NHỎ: `.trf` ≈ 99 KB/giây (một clip 40 phút để lại ≈ 238 MB trong sân tạm), không
 * đổi theo nấc. Nên `.trf` PHẢI được dọn — nó đi chung sân tạm với `.cube` và mảnh gộp, tức chung người dọn
 * `clear_staged_merges`; xem `services/chongRungStage.ts`.
 */

/**
 * BA NẤC → THAM SỐ (đổi một số là đổi byte file ra).
 *
 * `shakiness` (1–10) là độ nhạy bộ dò ở lượt ĐO; `smoothing` là số khung mỗi bên để làm mượt đường đi
 * của máy quay ở lượt CẮT — càng lớn càng «trôi như trên ray», càng ăn mép.
 *
 * `crop=black` chứ không `keep`, và đây là quyết định về HÌNH: `keep` lấp mép bằng pixel của khung
 * TRƯỚC, nên mỗi cú giật để lại một dải «bóng ma» dọc mép trông như file hỏng. `black` cho viền đen
 * thật thà, rồi `zoom` phóng nhẹ để nuốt viền — đó là «cắt mép» mà giao diện phải báo trước.
 *
 * `unsharp=5:5:0.8:3:3:0.4` theo khuyến nghị của tài liệu vid.stab: nắn hình là nội suy lại từng
 * pixel, và nội suy làm mềm ảnh; thiếu nó thì clip chống rung nhoè hơn bản gốc.
 *
 * Chuỗi ghi THẲNG, không nội suy số vào template: fixture argv so TỪNG BYTE, và một `${n}` là chỗ để
 * `10` biến thành `10.0` sau một lần dọn dẹp — cùng luật `THAM_SO_KHU_ON`.
 */
const THAM_SO_CHONG_RUNG: Record<MucChongRung, { do: string; nan: string }> = {
  nhe: { do: 'shakiness=4:accuracy=15', nan: 'smoothing=10:crop=black:zoom=0' },
  vua: { do: 'shakiness=6:accuracy=15', nan: 'smoothing=15:crop=black:zoom=1' },
  manh: { do: 'shakiness=8:accuracy=15', nan: 'smoothing=25:crop=black:zoom=3' },
};

/**
 * PHẦN TRĂM MÉP BỊ NUỐT ở mỗi nấc — con số giao diện PHẢI hiện ra.
 *
 * Bằng đúng `zoom` của bảng trên và nằm cạnh bảng ấy chứ không chép tay trong component: hai bản
 * chép tay là hai chỗ để màn hình hứa 1 % trong khi ffmpeg nuốt 3 %.
 *
 * ⚠️ NẤC «NHẸ» LÀ 0 NHƯNG KHÔNG PHẢI «không cắt gì»: `zoom=0` là KHÔNG phóng để nuốt viền, nên ở
 * cú giật mạnh sẽ **lộ viền đen mỏng** ở mép thay vì mất mép. Giao diện phải nói đúng câu ấy.
 */
export const PHAN_TRAM_CAT_MEP: Record<MucChongRung, number> = { nhe: 0, vua: 1, manh: 3 };

/**
 * Cái chống rung thật sự dựng được thành mắt lọc, hay `null`.
 *
 * HAI CỬA, cả hai là «bỏ qua» chứ không phải «ném», y hệt `lutDungDuoc`:
 *   · chưa có `trfPath` — `vidstabtransform=input=<hư không>` không mất riêng cái chống rung, nó
 *     giết CẢ CLIP. Chưa dọn sân thì chưa nắn.
 *   · đường KHÔNG an toàn cho filtergraph — dùng lại `DUONG_CUBE_AN_TOAN`, không đẻ biểu thức thứ
 *     hai: `result=` của `vidstabdetect` và `input=` của `vidstabtransform` đi qua CÙNG filtergraph
 *     với `lut3d=file=`, nên chịu đúng cái unescape hai lần ấy. Sân tạm hôm nay không có dấu cách,
 *     nhưng `TMPDIR` là biến môi trường — cùng lời `stage_concat_list` bên Rust.
 */
function chongRungDungDuoc(
  cr: ChongRungAddIn | null | undefined,
): (ChongRungAddIn & { trfPath: string }) | null {
  if (!cr?.trfPath) return null;
  if (!DUONG_CUBE_AN_TOAN.test(cr.trfPath)) return null;
  return cr as ChongRungAddIn & { trfPath: string };
}

/**
 * ARGV CỦA LƯỢT ĐO — lượt thứ nhất, thứ ghi ra `.trf`. Hàm THUẦN, cùng nhà với `buildCutArgs`.
 *
 * Ở đây chứ không trong `native.ts`: ba đường chạy (engine native, ffmpeg.wasm, script .sh/.bat)
 * phải đo bằng CÙNG một bộ cờ, và bộ cờ nằm trong một hàm async có `invoke` thì không đường nào dùng
 * lại được.
 *
 * BA CHỖ CỐ Ý KHÁC `buildCutArgs`:
 *   · `-f null -` — lượt này KHÔNG ghi video; ghi ra file rồi vứt là trả tiền mã hoá cho thứ không
 *     ai xem.
 *   · `-an` — không đụng nhánh tiếng; giải mã tiếng ở lượt đo là công thừa.
 *   · `-y` LUÔN LUÔN, bất kể `settings.overwrite`. `.trf` là file TRUNG GIAN trong sân tạm, không
 *     phải sản phẩm của người dùng: `-n` ở đây khiến lượt sau đọc lại `.trf` cũ — nếu trim đã đổi
 *     thì đó là đường đi của MỘT ĐOẠN KHÁC, và hình bị nắn theo chuyển động không có thật. Cùng lẽ
 *     với `stagedSettings` của nhóm gộp (engine/nhomGop.ts).
 *
 * `-ss` trước `-i` và `-t`: lượt ĐO phải đọc ĐÚNG đoạn mà lượt CẮT sẽ nắn. vidstab đọc `.trf` theo
 * SỐ THỨ TỰ KHUNG, nên lệch đầu vào là lệch mọi khung về sau.
 */
export function buildDoRungArgs(request: CutRequest): string[] | null {
  const cr = chongRungDungDuoc(request.addIns?.chongRung);
  if (!cr) return null;

  const { inputPath, start, end } = request;
  /* LƯỢT ĐO ĐỌC CÙNG MIỀN MÀU với lượt cắt (HM-FC-15): clip chống rung luôn nén lại nên lượt cắt có mắt màu nguồn
     khi nguồn HDR/ghi đè dải — lượt đo đứng trước `vidstabdetect` đúng chuỗi ấy (một hàm, `chuoiMauNguon`).
     Nguồn SDR không ghi đè ⇒ `null` ⇒ argv trùng từng byte hôm qua. */
  const mauNguon = chuoiMauNguon({
    video: request.probe?.video,
    daiMau: daiMauHopLe(request.addIns?.daiMau),
    muoiBit: muoiBitHieuLuc(request.settings, request.hwEncoder),
  });
  const do_ = `vidstabdetect=${THAM_SO_CHONG_RUNG[cr.muc].do}:result=${cr.trfPath}`;
  return [
    '-y',
    '-hide_banner',
    '-loglevel',
    'error',
    '-stats',
    '-ss',
    toFFmpegTime(start),
    '-i',
    inputPath,
    '-t',
    toFFmpegTime(Math.max(0, end - start)),
    '-an',
    '-vf',
    mauNguon ? `${mauNguon},${do_}` : do_,
    '-f',
    'null',
    '-',
  ];
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
 * MỊN DA — ba núm kiểu CapCut, THUẦN FFMPEG, KHÔNG MODEL
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Đích là da TỰ NHIÊN như CapCut: giữ lỗ chân lông, xoá vết loang, không làm trắng khối mặt.
 *
 * ── VÌ SAO KHÔNG DÙNG MODEL ───────────────────────────────────────────────────────────────
 * `engine/retouch/faceparse.py` (EasyPortrait SegFormer-B0) cho mặt nạ da theo bộ phận, nhưng riêng
 * `parse()+alpha()` đã tốn 138 ms mỗi khung 1080×1920 trên máy này (~4× thời gian thực), trong khi
 * cả chuỗi dưới đây chạy nhanh hơn thời gian thực. Mặt nạ Cb/Cr dưới đây trùng mặt nạ của model ở
 * đúng chỗ quan trọng (chừa tóc, mắt, môi), nên model không mua thêm được gì đáng cái giá ấy.
 *
 * ── VÌ SAO KHÔNG DÙNG `bilateral` ──────────────────────────────────────────────────────────
 * `bilateral` SAI CHIỀU: nó xoá kết cấu tần cao (lỗ chân lông) mà giữ gần nguyên dải tần trung
 * (vết, loang màu) — đúng cái mặt nhựa: mất thứ phải giữ, giữ thứ phải bỏ.
 *
 * ── VÌ SAO MẶT NẠ DỰNG BẰNG `lut` CHỨ KHÔNG `geq` ─────────────────────────────────────────
 * Một mắt `geq` đọc dễ hơn nhưng chậm hơn chuỗi `lut` + `blend=multiply` khoảng 10 lần: `lut` là
 * tra bảng 256 ô, `geq` thông dịch một biểu thức cho TỪNG điểm ảnh. Lợi thế thứ hai: **không một
 * dấu phẩy nào** trong giá trị tuỳ chọn. `clip(x,0,1)` của `geq` mang hai dấu phẩy, mà dấu phẩy là
 * ký tự TÁCH MẮT LỌC của filtergraph — đúng họ bẫy mà `DUONG_CUBE_AN_TOAN` chặn. Các biểu thức
 * dưới đây chỉ chứa chữ số, `+ - * / ( )` và `val`.
 *
 * ── NGƯỠNG DA: ĐO TRÊN ẢNH THẬT, KHÔNG CHÉP TỪ BÀI BÁO ────────────────────────────────────
 * Phân vị 2 % / 50 % / 98 % của từng vùng, đo bằng mặt nạ EasyPortrait trên clip thử — tức thước
 * đo ĐỘC LẬP với ngưỡng đang được đặt:
 *
 *     VÙNG        Y                 Cb                Cr
 *     ─────────────────────────────────────────────────────────────
 *     DA          100 · 194 · 226   113 · 117 · 122   146 · 152 · 159
 *     MÔI          30 · 134 · 190   113 · 117 · 122   149 · 167 · 181   ← Cr cao hơn
 *     MẮT+MÀY      19 ·  99 · 190   114 · 120 · 134   128 · 150 · 157   ← Y thấp
 *     TÓC (tối)    11 ·  34 ·  85   117 · 125 · 129   129 · 136 · 150   ← Y thấp, Cr thấp
 *     NỀN (sáng)  153 · 229 · 248   109 · 131 · 135   127 · 137 · 154   ← Cb cao
 *
 * Sáu DỐC thoải (không phải sáu ngưỡng CỨNG) đặt theo đúng bảng ấy — xem `NGUONG_DA`. Dốc chứ
 * không bậc là chỗ chống NHẤP NHÁY: ngưỡng cứng làm điểm ảnh sát mép nhảy vào/ra mặt nạ theo nhiễu
 * cảm biến từng khung.
 *
 * Dốc dưới của Y cố ý đặt THẤP (40 → 70): da sẫm màu có Y thật sự thấp, và một mặt nạ chỉ nhận da
 * sáng là một tính năng chỉ chạy cho một nửa số người. Tóc bị loại bằng dốc Cb/Cr chứ không dựa một
 * mình vào Y.
 */

/**
 * SÁU DỐC của mặt nạ da, dạng `[chân, đỉnh]` trên thang 0…255 của từng mặt phẳng YCbCr.
 *
 * Xuất ra để gate và báo cáo đọc được ĐÚNG con số mà filtergraph dùng, thay vì chép tay lại.
 * Mỗi cặp thành một mắt `lut` theo công thức `(val − chân)·255/(đỉnh − chân)` — `lut` tự kẹp về
 * 0…255 khi ghi ra uint8, nên KHÔNG cần `clip()`, và đó là chỗ dấu phẩy biến mất.
 */
export const NGUONG_DA = {
  /** Y lên: dưới 40 chắc chắn không phải da (tóc, đồng tử, bóng đổ sâu). */
  yLen: [40, 70],
  /** Y xuống: trên 252 là điểm cháy, không còn thông tin da để giữ. */
  yXuong: [252, 242],
  /** Cb lên / xuống: da nằm gọn 113…122, nền sáng của phòng chụp đẩy Cb lên 131. */
  cbLen: [104, 112],
  cbXuong: [131, 124],
  /** Cr lên / xuống: tóc và nền có Cr ≈ 136, môi có Cr ≈ 167 — dốc trên chừa bớt môi. */
  crLen: [138, 148],
  crXuong: [174, 160],
} as const;

/**
 * Hệ số trộn của núm «Trắng da» ở mức 100 — phần bảng GPUPixel (`whiten = 1`) được áp lên da.
 *
 * 0,5 chứ không 1: bảng `whiten = 1` là mức TRẦN của GPUPixel, đẩy da ngả hồng-trắng như lớp phấn
 * (+32/255 luma trên lưới màu da). Ở 0,5 mức 100 còn +16/255 — «mạnh tay» chứ không hỏng hình, đúng
 * luật của chín núm màu. Xem thử và xuất đọc CÙNG hằng này (`xemThuMau.ts` import nó) — đổi ở đây là
 * đổi cả hai.
 */
export const TRAN_TRANG_DA = 0.5;

/**
 * Bán kính hộp trung bình của nhân làm mịn, tính ở khung cao 1920 (px). Nhân theo `k` như mọi σ.
 *
 * 12 là số ĐÃ ĐO, không chép từ GPUPixel (bán kính của họ đi theo khổ texture). Trong bốn bán kính
 * 8/12/16/24 đo trên ba chân dung ở mức 100: R = 8 mịn lỗ chân lông mà để nguyên vết loang, R = 24
 * xoá loang nhưng bắt đầu bết khối; R = 12 là điểm cả tần cao lẫn tần trung cùng xuống mà biên tóc
 * chưa lem.
 */
export const BAN_KINH_MIN_DA = 12;

/** Hai hằng của cửa biên độ GPUPixel: `kMin = θ/(θ + δ²·d²)` với d = |Y − mean|/255. */
const THETA_MIN_DA = 0.1;
const DELTA2_MIN_DA = 50;

/** Hằng độ nhạy `c` của cửa kMin — δ²/θ của GPUPixel (500), MỌI mức. Xem thử (`xemThuMau.ts`) đọc cùng hằng. */
export const DO_NHAY_MIN_DA = DELTA2_MIN_DA / THETA_MIN_DA;

/**
 * STRUCTURE GATE — protects edges from the smoothing kernel ABOVE level 50 (replaces the `c(β)` slope of TAY-A5):
 *     kMin = β / (1 + (c·d² + G(β)·S²)/255²),   S = box(R) of |box(r)(Y) − box(R)(Y)|,   G(β) = G·max(0, β − 0.5)/0.5
 * Why: the halo around eyebrows is a BIAS of the box mean — the window mixes in dark brow hairs, so skin next to the brow
 * is pulled darker and sparse brow hairs are pulled lighter towards skin. The per-pixel |Y − mean| gate (the A5 slope only
 * raised `c`) can only reduce it by smoothing LESS everywhere. `S` measures STRUCTURE at the scale between two boxes: the
 * small box r (5×5) erases grain and pores, the box R is the kernel's mean; spread over window R, a small spot thins out
 * while a brow/hair/lash band does not. Large S ⇔ the window has structure ⇒ only those pixels stop being pulled; flat
 * skin, grain and small spots smooth as before. Two alternatives were rejected by numbers (same bench): «MAD» = box(R) of
 * |Y − mean| (σ8 grain becomes «structure»: 0.84 left, worse than level 50) and an unspread «two-scale difference» (spots
 * barely smooth: 0.97).
 * BIT-EXACT on uint8 (three `avgblur` + one `blend=difference`), so the preview layer copies it exactly, like `lut`.
 * This comment owns the full table; `WS-FAST-CUT-XUAT.md` §4.2 keeps only the headline numbers.
 * Measured at level 100, 1080×1920 frames through the sidecar (4 studio portraits; 1 = unchanged, lower = smoother):
 *                                          forehead texture   brow/skin   skin ΔY near brow   small/medium spots left   σ8 / σ2.6 grain left
 *     level 50                                   0.767         0.959          −1.04             0.868 / 0.835            0.80 / 0.69
 *     level 100, release 3.5 (A5 slope = 3)      0.631         0.946          −1.46             0.862 / 0.823            0.76 / 0.52
 *     level 100, STRUCTURE GATE G = 20 000       0.562         0.980          −0.46             0.797 / 0.826            0.67 / 0.42
 *   (G was tuned on the 4 studio portraits; on 5 HELD-OUT photos: 3.5 0.589 / 0.950 → 0.519 / 0.984, 5/5 faces better.) At
 *   EQUAL smoothness it wins outright: A5 slope = 1 gives texture 0.579 / brow 0.930, structure gate G = 40 000 gives
 *   0.577 / 0.988. Smoothing still rises steadily with level (50 0.767 · 55 0.725 · 60 0.711 · 75 0.657 · 90 0.592 · 100
 *   0.562). Level ≤ 50 ⇒ G = 0 ⇒ the old chain, argv byte-identical to release 3.5. The top level has no visible halo
 *   (skin ΔY near brow −0.46 vs −1.04 at level 50).
 */
export const DO_LOI_CAU_TRUC = 20000;

/** Bán kính hộp NHỎ của cửa cấu trúc, ở khung cao 1920 (nhân theo `k` như `BAN_KINH_MIN_DA`). */
export const BAN_KINH_CAU_TRUC = 2;

/** Độ lợi `G(β)` của cửa cấu trúc ở mức mịn `beta` (0…1) — 0 tới mức 50. Xem `DO_LOI_CAU_TRUC`. */
export function doLoiCauTruc(beta: number): number {
  return (DO_LOI_CAU_TRUC * Math.max(0, beta - 0.5)) / 0.5;
}

/**
 * Cụm mịn da thật sự dựng được thành mắt lọc, hay `null` — cùng khuôn `lutDungDuoc` / `mauSteps`.
 *
 * HAI CỬA:
 *   · có núm nào khác 0 sau khi kẹp — cửa duy nhất của hai núm mịn/đều (không file, không probe);
 *   · núm «trắng da» CHỈ tính khi đã có `cubePath` an toàn — nó đọc bảng qua `lut3d=file=`, và
 *     «chưa dọn sân thì chưa nung» là đúng luật của LUT màu (`lutDungDuoc`). Một clip chỉ có núm
 *     trắng mà chưa dọn được sân thì trả `null` ⇒ về đường copy, KHÔNG ném `lut3d=file=<hư không>`.
 *
 * Tồn tại RIÊNG khỏi `chuoiMinDa` vì `planAddIns` phải biết câu trả lời TRƯỚC khi nó có nhãn
 * vào — cái cửa `return null` (đường `-c copy`) đứng trên chỗ dựng nhánh hình.
 */
function minDaDungDuoc(da: MinDaAddIn | null | undefined): MinDaAddIn | null {
  if (!da) return null;
  const so = (v: number | undefined) =>
    typeof v === 'number' && Number.isFinite(v) ? clamp(v, 0, 100) : 0;
  const min = so(da.min);
  const deu = so(da.deu);
  const cubePath =
    typeof da.cubePath === 'string' && DUONG_CUBE_AN_TOAN.test(da.cubePath) ? da.cubePath : undefined;
  const trang = cubePath ? so(da.trang) : 0;
  if (min <= 0 && deu <= 0 && trang <= 0) return null;
  return {
    ...(min > 0 ? { min } : {}),
    ...(deu > 0 ? { deu } : {}),
    ...(trang > 0 ? { trang, cubePath } : {}),
  };
}

/**
 * Chuỗi lọc NHÓM DA, từ nhãn `vao` sang nhãn `ra`. RỖNG khi không núm nào dựng được mắt lọc.
 *
 * ── NHÂN LÀM MỊN: PORT TỪ GPUPIXEL ────────────────────────────────────────────────────────
 * github.com/pixpark/gpupixel (Apache-2.0) — `src/filter/beauty_face_unit_filter.cc`, đúng phép
 * của shader `kGPUImageBaseBeautyFace…` ở nhánh làm mịn (bỏ phần lấy mẫu 4 hướng của họ, vì bản
 * trung bình hộp của ta đã là một mắt lọc riêng):
 *
 *     mean = hộp(S, R)                                    ← `avgblur=sizeX=R:sizeY=R` (R là BÁN KÍNH,
 *                                                            đo: xung 1 px lan 2R+1 px trên binary đóng kèm)
 *     d    = |Y − meanY| / 255
 *     kMin = θ / (θ + δ²·d²) = 1 / (1 + 500·d²)           ← `blend=difference` → `lut=y=…` (cắt sàn như `lut`)
 *     S'   = S + β · kMin · mask · (mean − S)             ← `maskedmerge(S, mean, β·kMin·mask)`
 *
 * Nhân kéo pixel về trung bình hộp theo độ lệch cục bộ: chỗ da phẳng (d nhỏ) đi gần hết về mean,
 * mép mắt/môi/tóc (d lớn) giữ nguyên — mịn kết cấu mà không bết khối. Phép tách tần (`grainextract`
 * + `lutyuv` + `grainmerge`) KHÔNG làm được việc này: nó chỉ hạ tần trung biên độ thấp, mức 100 vẫn
 * giữ 99,5 % kết cấu tần cao — lỗ chân lông còn nguyên, kéo núm mà không thấy khác.
 *
 * ── NÚM THỨ BA «TRẮNG DA» ─────────────────────────────────────────────────────────────────
 * Nhánh `whiten` của cùng shader ấy: bốn bước LUT (levels → gray 1-D → origin 16³ → skin 16³ →
 * light 64³) nướng thành MỘT bảng 25³ (`trangDaLut.ts`, số đo vì sao 25³ ở đó), áp qua `lut3d=file=`
 * rồi trộn với hình vào theo `mask · trang/100 · TRAN_TRANG_DA`. Là phép TRA BẢNG theo màu, không
 * mờ, nên kết cấu tần cao giữ nguyên về mặt toán học.
 *
 * ── THỨ TỰ TRONG CỤM: MỊN → ĐỀU → TRẮNG ──────────────────────────────────────────────────
 * Mặt nạ da dựng MỘT LẦN trên khung vào (chưa ai đụng) rồi chia cho từng khách; trắng đi cuối vì
 * nó đổi màu da, và đều màu đọc chroma đã mịn. Mỗi bước là một `maskedmerge` riêng với mặt nạ
 * riêng: bước mịn lấy `β·kMin·mask`, bước đều lấy `mask` nguyên, bước trắng lấy `mask·hệ số`.
 *
 * `chieuCaoKhung` là chiều cao THẬT của khung nguồn (`probe.video.height`). Bán kính R và mọi σ
 * đều nhân theo `k = chieuCao / 1920`, và đó KHÔNG phải chi tiết làm đẹp: cùng khuôn mặt trên
 * 720×1280 chỉ rộng bằng 2/3, nên bán kính cố định nhắm vào một dải tần khác hẳn và núm «mịn 50»
 * cho hai kết quả trên hai độ phân giải. Không có probe thì coi như 1920.
 */
export function chuoiMinDa(
  da: MinDaAddIn | null | undefined,
  vao: string,
  ra: string,
  chieuCaoKhung?: number | null,
): string[] {
  const so = (v: number | undefined) =>
    typeof v === 'number' && Number.isFinite(v) ? clamp(v, 0, 100) : 0;
  const min = so(da?.min);
  const deu = so(da?.deu);
  const cubePath =
    typeof da?.cubePath === 'string' && DUONG_CUBE_AN_TOAN.test(da.cubePath) ? da.cubePath : null;
  const trang = cubePath ? so(da?.trang) : 0;
  if (min <= 0 && deu <= 0 && trang <= 0) return [];

  /* Kẹp 0.35…2 chứ không để trôi tự do: một `probe` hỏng trả `height = 4` sẽ cho R = 0, tức
     `avgblur` từ chối; còn 8K dọc cho R = 54, tức bết cả khối mặt. Hai đầu kẹp là hai ca hỏng
     thật, không phải phòng xa. */
  const k = clamp((chieuCaoKhung && Number.isFinite(chieuCaoKhung) ? chieuCaoKhung : 1920) / 1920, 0.35, 2);
  const L = (ten: string) => `${ra}_${ten}`;
  const chuoi: string[] = [];
  /* Bước cuối cùng ghi thẳng ra nhãn `ra`; hai bước kia ghi nhãn trung gian. */
  const buocCuoi = trang > 0 ? 'trang' : deu > 0 ? 'deu' : 'min';
  const nhan = (buoc: string) => (buoc === buocCuoi ? ra : L(buoc));

  /* `format=yuv444p` là BẮT BUỘC, không phải tối ưu: nguồn là 4:2:0, tức hai mặt phẳng màu chỉ
     bằng NỬA khổ. `maskedmerge` đòi ba luồng cùng khổ và cùng định dạng, còn mặt nạ thì phải mang
     cùng một giá trị ở CẢ BA mặt phẳng (xem `mergeplanes` dưới) — cả hai điều ấy chỉ đúng ở 4:4:4.
     KHÔNG ép về 420 ở cuối chuỗi: `encodeArgs` đã đặt `-pix_fmt` (420 cho H.264/HEVC, 422p10 cho
     ProRes), nên ép ở đây là ép ProRes xuống 4:2:0 sau lưng người dùng. */
  chuoi.push(`[${vao}]format=yuv444p,split=2[${L('anh')}][${L('mn')}]`);

  /* ── MẶT NẠ DA — dựng một lần, chia cho từng khách ────────────────────────────────────── */
  const doc = (cap: readonly [number, number]) =>
    `lut=y='(val-${num(cap[0])})*${num(255 / (cap[1] - cap[0]))}'`;
  chuoi.push(`[${L('mn')}]extractplanes=y+u+v[${L('py')}][${L('pu')}][${L('pv')}]`);
  const dot = (
    nguon: string,
    ten: string,
    len: readonly [number, number],
    xuong: readonly [number, number],
  ) => {
    chuoi.push(`[${nguon}]split=2[${L(ten + '1')}][${L(ten + '2')}]`);
    chuoi.push(`[${L(ten + '1')}]${doc(len)}[${L(ten + 'a')}]`);
    chuoi.push(`[${L(ten + '2')}]${doc(xuong)}[${L(ten + 'b')}]`);
    /* `multiply` = A·B/255, tức phép AND mềm giữa hai dốc: cả hai phải nói «da» thì mới là da. */
    chuoi.push(`[${L(ten + 'a')}][${L(ten + 'b')}]blend=all_mode=multiply[${L(ten + 'm')}]`);
  };
  dot(L('py'), 'y', NGUONG_DA.yLen, NGUONG_DA.yXuong);
  dot(L('pu'), 'u', NGUONG_DA.cbLen, NGUONG_DA.cbXuong);
  dot(L('pv'), 'v', NGUONG_DA.crLen, NGUONG_DA.crXuong);
  chuoi.push(`[${L('ym')}][${L('um')}]blend=all_mode=multiply[${L('m1')}]`);
  chuoi.push(`[${L('m1')}][${L('vm')}]blend=all_mode=multiply[${L('m2')}]`);
  /* `gblur` trên mặt nạ là nửa thứ hai của phép chống nhấp nháy (nửa thứ nhất là sáu DỐC ở trên):
     nó làm mép mặt nạ mềm ra ~8 px nên không có đường viền nào để mắt bắt được, và nó dập nốt
     những điểm ảnh lẻ nhảy vào/ra theo nhiễu. Chạy trên MỘT mặt phẳng xám, rồi chia đúng số bản
     cho số khách (mỗi `split` thừa là một luồng không ai nối và ffmpeg từ chối cả đồ thị). */
  const soKhach = (min > 0 ? 1 : 0) + (deu > 0 ? 1 : 0) + (trang > 0 ? 1 : 0);
  const mq = Array.from({ length: soKhach }, (_, i) => L(`mq${i}`));
  chuoi.push(
    `[${L('m2')}]gblur=sigma=${num(8 * k)}${soKhach > 1 ? `,split=${soKhach}` : ''}${mq.map((n) => `[${n}]`).join('')}`,
  );
  let khach = 0;
  /* `mergeplanes=0x001020` — mặt phẳng 0 của ba luồng xám thành ba mặt phẳng của một luồng 4:4:4.
     `maskedmerge` đọc mặt nạ THEO TỪNG MẶT PHẲNG, nên một mặt nạ xám (U = V = 128) sẽ trộn hai
     mặt phẳng màu ở đúng 50 % KHẮP KHUNG — tức đổ màu của nhánh làm mịn ra cả tóc và nền. Ba mặt
     phẳng bằng nhau là điều kiện đúng đắn, không phải tối ưu. */
  const baMatPhang = (ten: string, xam: string): string => {
    chuoi.push(`[${xam}]split=3[${L(ten + '1')}][${L(ten + '2')}][${L(ten + '3')}]`);
    chuoi.push(`[${L(ten + '1')}][${L(ten + '2')}][${L(ten + '3')}]mergeplanes=0x001020:yuv444p[${L(ten)}]`);
    return L(ten);
  };

  let hienTai = L('anh');

  /* ── MỊN: S + β·kMin·mask·(mean − S) ─────────────────────────────────────────────────── */
  if (min > 0) {
    const beta = min / 100;
    const R = Math.max(1, Math.round(BAN_KINH_MIN_DA * k));
    /* CỬA CẤU TRÚC (Q3) chỉ trên mức 50: thêm một nhánh `s3` (hộp nhỏ r) và một bản `tb3` của trung bình. Mức ≤ 50 ⇒
       đúng chuỗi cũ từng byte (split=3 · split=2 · `lut` một đầu). */
    const gCauTruc = doLoiCauTruc(beta);
    const coCua = gCauTruc > 0;
    chuoi.push(`[${hienTai}]split=${coCua ? 4 : 3}[${L('s0')}][${L('s1')}][${L('s2')}]${coCua ? `[${L('s3')}]` : ''}`);
    chuoi.push(`[${L('s1')}]avgblur=sizeX=${R}:sizeY=${R},split=${coCua ? 3 : 2}[${L('tb1')}][${L('tb2')}]${coCua ? `[${L('tb3')}]` : ''}`);
    /* `difference` = |A − B| trên uint8; chỉ giữ mặt phẳng Y — độ lệch cục bộ đo trên luma, đúng
       như GPUPixel (họ đo trên kênh xanh lá, tức luma của họ; ta đã có Y thật). */
    chuoi.push(`[${L('s2')}][${L('tb1')}]blend=all_mode=difference,extractplanes=y[${L('lech')}]`);
    /* kMin·β ghi thẳng thành một `lut` — 255·β/(1 + 500·(val/255)²). `lut` CẮT SÀN khi ghi uint8 (đo: 37,54 → 37) — lớp
       xem thử chép đúng phép cắt ấy. KHÔNG dấu phẩy trong biểu thức. Có cửa cấu trúc ⇒ `lut2` hai đầu (x = d, y = S),
       cũng cắt sàn khi ghi; S = hộp R của |hộp r − hộp R| trên Y (`avgblur` uint8 chia sàn). */
    if (coCua) {
      const r = Math.max(1, Math.round(BAN_KINH_CAU_TRUC * k));
      chuoi.push(`[${L('s3')}]avgblur=sizeX=${r}:sizeY=${r}[${L('nho')}]`);
      chuoi.push(`[${L('nho')}][${L('tb3')}]blend=all_mode=difference,extractplanes=y,avgblur=sizeX=${R}:sizeY=${R}[${L('ct')}]`);
      chuoi.push(`[${L('lech')}][${L('ct')}]lut2=c0='${num(255 * beta)}/(1+(${num(DO_NHAY_MIN_DA)}*x*x+${num(gCauTruc)}*y*y)/65025)'[${L('kmin')}]`);
    } else {
      chuoi.push(`[${L('lech')}]lut=y='${num(255 * beta)}/(1+${num(DO_NHAY_MIN_DA)}*val*val/65025)'[${L('kmin')}]`);
    }
    chuoi.push(`[${L('kmin')}][${mq[khach++]}]blend=all_mode=multiply[${L('w')}]`);
    const wmask = baMatPhang('wmask', L('w'));
    /* `maskedmerge` = goc + (mean − goc)·w/256: nhánh trung bình chỉ tới được những điểm ảnh vừa
       là da (mask) vừa phẳng (kMin); mép mắt, môi, tóc, nền giữ NGUYÊN BIT của khung vào. */
    chuoi.push(`[${L('s0')}][${L('tb2')}][${wmask}]maskedmerge[${nhan('min')}]`);
    hienTai = nhan('min');
  }

  /* ── ĐỀU MÀU DA: một `gblur` trên RIÊNG hai mặt phẳng màu, trộn theo mặt nạ nguyên ───── */
  if (deu > 0) {
    chuoi.push(`[${hienTai}]split=2[${L('d0')}][${L('d1')}]`);
    /* `planes=6` = U + V (bit 1 là Y). Luma không bị đụng tới một bit nào, nên không có đường nào
       để nó làm bết — đây là lý do núm này rẻ và an toàn: đo được nó gần như không đổi kết cấu
       tần cao mà vẫn xoá được loang đỏ. */
    chuoi.push(`[${L('d1')}]gblur=sigma=${num(9 * k * (deu / 100))}:planes=6[${L('d2')}]`);
    const mask = baMatPhang('mask', mq[khach++]);
    chuoi.push(`[${L('d0')}][${L('d2')}][${mask}]maskedmerge[${nhan('deu')}]`);
    hienTai = nhan('deu');
  }

  /* ── TRẮNG DA: bảng 25³ qua `lut3d`, trộn theo mask·hệ số ────────────────────────────── */
  if (trang > 0 && cubePath) {
    chuoi.push(`[${hienTai}]split=2[${L('t0')}][${L('t1')}]`);
    /* `lut3d` chỉ nhận RGB nên ffmpeg tự chèn phép đổi không gian màu trước nó; `format=yuv444p`
       ngay sau kéo về đúng định dạng mà `maskedmerge` đòi (ba luồng cùng định dạng). Không đặt
       `interp`: tứ diện là mặc định, cùng phép với lớp xem thử và với kho LUT màu. */
    chuoi.push(`[${L('t1')}]lut3d=file=${cubePath},format=yuv444p[${L('t2')}]`);
    /* Hệ số trộn nhân thẳng vào mặt nạ xám: `lut` cắt sàn, lớp xem thử chép đúng phép ấy. */
    chuoi.push(`[${mq[khach++]}]lut=y='val*${num(TRAN_TRANG_DA * (trang / 100))}'[${L('mt')}]`);
    const tmask = baMatPhang('tmask', L('mt'));
    chuoi.push(`[${L('t0')}][${L('t2')}][${tmask}]maskedmerge[${nhan('trang')}]`);
  }

  return chuoi;
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
 * CHỈNH MÀU CƠ BẢN — chín núm kiểu CapCut
 * ══════════════════════════════════════════════════════════════════════════════════════════
 *
 * ── LUẬT SỐ MỘT: 0 LÀ KHÔNG CÓ GÌ ─────────────────────────────────────────────────────────
 * Núm bằng 0 KHÔNG được sinh ra một mắt lọc «trung tính» (`eq=brightness=0`, `vibrance=0`…).
 * Mắt lọc trung tính vẫn buộc ffmpeg chuyển không gian màu và ghi lại từng pixel, nên file ra KHÁC
 * BYTE với file hôm qua — cả kho clip đã cắt sẽ stale sau một lần cập nhật app (WS-FAST-CUT §4.4
 * luật 4) mà không khung hình nào đổi màu. `chinhMauCuaClip` đã bỏ mọi núm 0 trước khi tới đây;
 * hàm này chỉ dựng mắt lọc cho những núm CÒN LẠI.
 *
 * ── DẢI GIÁ TRỊ: ĐỌC TỪ BINARY ĐÓNG KÈM ───────────────────────────────────────────────────
 * Mọi dải trong bảng dưới lấy bằng `app/src-tauri/binaries/ffmpeg-aarch64-apple-darwin -h
 * filter=<tên>` (ffmpeg 8.1.2), không từ tài liệu trên mạng.
 *
 * Hệ số nhân của từng núm cố tình BẢO THỦ: ±100 phải là «mạnh tay», không phải «hỏng hình». Một cữ
 * hết mà ảnh cháy trắng thì cái núm ấy chỉ dùng được ở một phần ba đầu.
 *
 *   NÚM          v ∈           MẮT LỌC                          CÔNG THỨC (k = v/100)
 *   ───────────────────────────────────────────────────────────────────────────────────────
 *   Phơi sáng    −100…100      eq=brightness                    0.30·k        (dải −1…1)
 *   Tương phản   −100…100      eq=contrast                      1 + 0.50·k    (mặc định 1)
 *   Bão hoà      −100…100      eq=saturation                    1 + 1.00·k    (dải 0…3)
 *   Rực          −100…100      vibrance=intensity               0.80·k        (dải −2…2)
 *   Nhiệt màu    −100…100      colortemperature=temperature     6500 − 3500·k (dải 1000…40000)
 *   Sắc ám       −100…100      colorchannelmixer=rr/gg/bb       1 ± 0.12·k    (mỗi hệ số −2…2)
 *   Vùng sáng    −100…100      curves=master, điểm 0.75         0.75 + 0.20·k (toạ độ 0…1)
 *   Vùng tối     −100…100      curves=master, điểm 0.25         0.25 + 0.20·k (toạ độ 0…1)
 *   Nét             0…100      unsharp=luma_amount              1.00·k        (dải −2…5)
 *
 * ── BA CHỖ DỄ LÀM SAI, ĐÃ ĐO CHỨ KHÔNG ĐOÁN ───────────────────────────────────────────────
 *   1. NHIỆT MÀU CHẠY NGƯỢC CHIỀU KELVIN: trên xám 0x808080, `temperature=3000` ra ấm, `10000` ra
 *      lạnh. Núm DƯƠNG là «ấm hơn» nên phải HẠ Kelvin — viết `6500 + 3500·k` là núm chạy ngược, và
 *      khó thấy vì 0 vẫn đúng. `pl=1` (giữ độ sáng): thiếu nó thì kéo ấm cũng là kéo tối, và người
 *      dùng đi bù bằng núm Phơi sáng — hai núm cãi nhau.
 *   2. `colorbalance` MIDTONES LÀ MẮT LỌC CHẾT trong binary đóng kèm: `rm`/`gm`/`bm` cho ra đúng md5
 *      của khung gốc, trong khi `rs`/`rh` đổi thật. Nên Sắc ám dùng `colorchannelmixer` (đã đo: đổi
 *      thật) — một núm kéo mà không có gì xảy ra còn tệ hơn một núm vắng mặt.
 *   3. `curves=master=` MANG DẤU CÁCH giữa các điểm, và ở đây nó AN TOÀN: (a) đã chạy thật qua
 *      `-filter_complex` trên binary đóng kèm — dấu cách không phải ký tự đặc biệt của filtergraph,
 *      khác `:` `,` `'` `\` `[` `]`; (b) đường script `.sh`/`.bat` bọc TỪNG phần tử argv trong dấu
 *      nháy (`shQuote`/`batQuote`, engine/script.ts). Bẫy của `lut3d=file=` là bẫy của ĐƯỜNG DẪN do
 *      người khác đặt tên; chuỗi này do chính hàm sinh ra và chỉ chứa chữ số, `/`, `.` và dấu cách.
 *
 * ── THỨ TỰ TRONG CỤM ──────────────────────────────────────────────────────────────────────
 * eq → curves → colortemperature → colorchannelmixer → vibrance → unsharp.
 *   · TÔNG TRƯỚC, MÀU SAU: `eq` đặt lại dải sáng tổng, `curves` nắn hai đầu dải ấy. Đảo lại thì
 *     hai điểm 0.25/0.75 của curves không còn trỏ vào vùng tối/sáng mà người dựng vừa nhìn.
 *   · `vibrance` CUỐI trong nhóm màu: nó nâng theo độ bão hoà SẴN CÓ của từng pixel, nên phải thấy
 *     màu sau khi nhiệt và sắc ám đã dịch.
 *   · `unsharp` CHÓT: làm nét trước rồi mới kéo tương phản là nhân đôi quầng sáng ở mép — thứ nhìn
 *     ra ngay trên tóc và mép áo.
 *
 * GỘP `eq` LÀM MỘT MẮT LỌC cho cả ba núm nó phục vụ: ba mắt `eq` nối nhau là ba lượt đọc-ghi toàn
 * khung cho một phép tính mà một lượt làm xong.
 */
export function chuoiChinhMau(mau: ChinhMau | null | undefined, vao: string, ra: string): string[] {
  const buoc = mauSteps(mau);
  if (buoc.length === 0) return [];
  return [`[${vao}]${buoc.join(',')}[${ra}]`];
}

/**
 * Danh sách mắt lọc của cụm chỉnh màu — RỖNG khi không núm nào khác 0.
 *
 * Tách khỏi `chuoiChinhMau` vì ô mẫu và lượt render nối nhãn khác nhau nhưng phải dùng CHUNG
 * đúng chuỗi mắt lọc này; cùng lẽ với `sourceAudioSteps` bên nhánh tiếng.
 */
function mauSteps(mau: ChinhMau | null | undefined): string[] {
  if (!mau) return [];
  const k = (v: number | undefined) => (typeof v === 'number' && Number.isFinite(v) ? v / 100 : 0);

  const buoc: string[] = [];

  /* ── eq: phơi sáng · tương phản · bão hoà ── một mắt lọc cho cả ba, chỉ khai núm khác 0. */
  const eq: string[] = [];
  const phoiSang = k(mau.phoiSang);
  const tuongPhan = k(mau.tuongPhan);
  const baoHoa = k(mau.baoHoa);
  if (phoiSang !== 0) eq.push(`brightness=${num(clamp(0.3 * phoiSang, -1, 1))}`);
  if (tuongPhan !== 0) eq.push(`contrast=${num(clamp(1 + 0.5 * tuongPhan, 0, 3))}`);
  if (baoHoa !== 0) eq.push(`saturation=${num(clamp(1 + baoHoa, 0, 3))}`);
  if (eq.length > 0) buoc.push(`eq=${eq.join(':')}`);

  /* ── curves: vùng tối (điểm 0.25) + vùng sáng (điểm 0.75) ── MỘT mắt lọc cho cả hai núm.
     Hai đầu 0/0 và 1/1 ĐƯỢC GHIM: không ghim thì kéo vùng sáng cũng kéo cả đen tuyệt đối, và
     clip mất hẳn màu đen — thứ lộ ra ngay trên nền tối của một buổi lễ trong nhà. */
  const vungToi = k(mau.vungToi);
  const vungSang = k(mau.vungSang);
  if (vungToi !== 0 || vungSang !== 0) {
    const yToi = num(clamp(0.25 + 0.2 * vungToi, 0, 1));
    const ySang = num(clamp(0.75 + 0.2 * vungSang, 0, 1));
    buoc.push(`curves=master=0/0 0.25/${yToi} 0.75/${ySang} 1/1`);
  }

  /* ── colortemperature: DƯƠNG = ẤM = Kelvin THẤP (đã đo, xem khối chú thích trên). */
  const nhietMau = k(mau.nhietMau);
  if (nhietMau !== 0) {
    buoc.push(`colortemperature=temperature=${num(clamp(6500 - 3500 * nhietMau, 1000, 40000))}:pl=1`);
  }

  /* ── colorchannelmixer: sắc ám. DƯƠNG = hồng tím (đỏ + lam lên, lục xuống), ÂM = ngả lục.
     Chỉ ba hệ số trên đường chéo — không trộn chéo kênh, vì trộn chéo là đổi cả sắc độ chứ không
     chỉ nghiêng trục lục↔tím, và người dựng đang tìm đúng cái trục ấy. */
  const sacAm = k(mau.sacAm);
  if (sacAm !== 0) {
    const g = num(clamp(1 + 0.12 * sacAm, -2, 2));
    const l = num(clamp(1 - 0.12 * sacAm, -2, 2));
    buoc.push(`colorchannelmixer=rr=${g}:gg=${l}:bb=${g}`);
  }

  /* ── vibrance: rực. Khác `eq=saturation` ở đường CONG, không phải ở chỗ «chừa da người»: đo trên
     binary đóng kèm, với cường độ dương `vibrance` của ffmpeg nâng vùng ĐÃ bão hoà mạnh hơn vùng nhạt
     (công thức thật `1 + I + |I|·bão_hoà`), khác vibrance của Lightroom. Nó đáng đứng riêng cạnh Bão
     hoà vì đường cong khác hẳn — nhưng đừng bán nó như một núm «an toàn cho da». */
  const ruc = k(mau.ruc);
  if (ruc !== 0) buoc.push(`vibrance=intensity=${num(clamp(0.8 * ruc, -2, 2))}`);

  /* ── unsharp: nét. Ma trận 5×5 (dải 3…23) — cùng con số mà nhánh chống rung đang dùng, nên hai
     mắt `unsharp` trên một clip không cãi nhau về cỡ ma trận. Chroma để 0: làm nét kênh màu chỉ
     tổ đẻ viền màu ở mép, và mắt người đọc nét từ kênh sáng. */
  const net = k(mau.net);
  if (net > 0) buoc.push(`unsharp=5:5:${num(clamp(net, 0, 5))}:5:5:0`);

  return buoc;
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
 * LUT MÀU — `lut3d`
 * ══════════════════════════════════════════════════════════════════════════════════════════ */

/**
 * Ký tự mà một đường `.cube` được phép mang khi đi vào `-filter_complex`.
 *
 * Cố tình HẸP. Filtergraph unescape giá trị tuỳ chọn HAI LẦN, nên `:`, `,`, `'`, `\`, `[`, `]` và
 * DẤU CÁCH đổi nghĩa của cả biểu thức chứ không chỉ của cái tên — và hỏng ở đây không phải «mất cái
 * LUT» mà là **ffmpeg bỏ CẢ CLIP**. Kho có sẵn `vendor/luts/seoul/After Hours 01.cube`, tên có dấu
 * cách.
 *
 * Cách chữa không phải escape cho đúng số lần (sai số lần là cùng một hố, chỉ sâu hơn) mà là DỌN
 * SÂN: `cut::stage_lut_cube` chép file sang sân tạm dưới tên `lut_<số>.cube`. Phép thử dưới đây là
 * CÁI LƯỚI CUỐI để một đường chưa dọn không bao giờ lọt xuống ffmpeg, kể cả khi một người gọi sau
 * này nối tay `lutFilePath(id)` vào thẳng `cubePath`. Gate `check:cut:lut` phép 2 đo đúng đường ấy.
 */
const DUONG_CUBE_AN_TOAN = /^[A-Za-z0-9/_.-]+$/;

/**
 * Cái LUT thật sự dựng được thành mắt lọc, hay `null`.
 *
 * BA CỬA, và cả ba đều là «bỏ qua» chứ không phải «ném»:
 *   · chưa dọn sân (`cubePath` vắng) — `resolveClipAddIns` mô tả LUT trước khi có ai chép file,
 *     đúng như nó mô tả caption trước khi có ai vẽ PNG. Chưa dọn thì chưa nung.
 *   · đường KHÔNG an toàn — xem `DUONG_CUBE_AN_TOAN` ngay trên.
 *   · cường độ ≤ 0 — «0%» nghĩa là không màu, và một `blend=all_opacity=0` là trả trọn tiền
 *     encode lại để nhận đúng khung hình gốc.
 *
 * KHÔNG NÉM: hàm này chạy trong `planAddIns`, và một ngoại lệ ở đó làm ĐỎ CẢ LÔ vì một clip. Chỗ
 * để hỏng ỒN ÀO là lúc dọn sân (`stagePlanLuts` viết một câu vào `addInNotes` của clip, và Rust
 * trả `Err` với tên file); tới đây thì im lặng bỏ qua là phía an toàn — kèm hệ quả đã tính:
 * `planAddIns` trả `null` cho clip chỉ-có-LUT-hỏng, nên nó về đường `-c copy` thay vì nén lại để
 * chẳng áp màu nào.
 */
function lutDungDuoc(lut: LutAddIn | null | undefined): (LutAddIn & { cubePath: string }) | null {
  if (!lut?.cubePath) return null;
  if (!DUONG_CUBE_AN_TOAN.test(lut.cubePath)) return null;
  if (!(lut.cuongDo > 0)) return null;
  return lut as LutAddIn & { cubePath: string };
}

/**
 * Chuỗi lọc áp LUT, từ nhãn `vao` sang nhãn `ra`. Một hoặc ba mắt, tuỳ cường độ.
 *
 * **100% — MỘT MẮT LỌC, KHÔNG `blend`.** Đây là ca thường, và nó phải rẻ: `split` + `blend` bắt
 * ffmpeg giải mã một lần rồi giữ HAI luồng khung hình song song suốt clip. Ca 100% đi thẳng
 * `lut3d` nên nó tốn đúng bằng cái nó phải tốn.
 *
 * **Dưới 100% — `split` rồi `blend`.** `lut3d` không có tham số cường độ (khác `colorchannelmixer`
 * hay `eq`), nên trộn với chính hình gốc là cách DUY NHẤT có trong binary hôm nay. Thứ tự hai
 * nhánh KHÔNG đảo được: `blend` nhận nhánh THỨ NHẤT làm lớp TRÊN và `all_opacity` là độ mờ của
 * lớp trên ấy — đảo lại thì thanh trượt chạy ngược, và nó chạy ngược một cách khó thấy vì 50%
 * vẫn ra đúng.
 *
 * `interp=tetrahedral` KHÔNG được đặt: nó là MẶC ĐỊNH của `lut3d`, và bên Retouch (`grading.py`)
 * cũng nội suy tứ diện — hai bên phải cho cùng một màu trên cùng một `.cube`, nếu không thì ảnh
 * và video của cùng một lễ cưới trông khác nhau. Ghi ra tường minh chỉ thêm một chỗ để hai bên
 * lệch nhau về sau.
 */
function chuoiLut(lut: LutAddIn & { cubePath: string }, vao: string, ra: string): string[] {
  const lut3d = `lut3d=file=${lut.cubePath}`;
  if (lut.cuongDo >= 1) return [`[${vao}]${lut3d}[${ra}]`];

  const goc = `${ra}_goc`;
  const mau = `${ra}_mau`;
  return [
    `[${vao}]split=2[${mau}][${goc}]`,
    `[${mau}]${lut3d}[${mau}g]`,
    `[${mau}g][${goc}]blend=all_mode=normal:all_opacity=${num(clamp(lut.cuongDo, 0, 1))}[${ra}]`,
  ];
}

/**
 * MỘT LỚP HIỆU CHỈNH thành chuỗi lọc — trả về `{ chains, nhan }`, `nhan` là nhãn
 * ra để người gọi đi tiếp; `chains` rỗng nghĩa là lớp không dựng được mắt nào.
 *
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 * `enable=` ĐẶT TRÊN CHÍNH MẮT MÀU, KHÔNG ĐẶT TRÊN `blend` — và đây là chỗ dễ sai nhất
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 * Một mắt lọc BỊ TẮT bởi `enable=` thì cho khung đi qua nguyên vẹn; nhưng với mắt NHIỀU ĐẦU VÀO
 * như `blend`, «đi qua nguyên vẹn» nghĩa là trả về ĐẦU VÀO THỨ NHẤT — mà đầu vào thứ nhất của
 * `blend` ở đây là nhánh ĐÃ NHUỘM. Đặt `enable=` lên `blend` vì thế cho kết quả NGƯỢC: ngoài cửa
 * sổ thì lớp áp 100 %, trong cửa sổ mới áp đúng độ mờ. Đặt lên `eq`/`curves`/`lut3d` thì ngoài
 * cửa sổ nhánh «đã nhuộm» BẰNG nhánh gốc, nên `blend` trộn hai thứ giống hệt nhau và ra đúng
 * hình gốc ở mọi độ mờ. Sáu mắt dùng ở đây (`eq` · `curves` · `vibrance` · `colortemperature` ·
 * `colorchannelmixer` · `lut3d`) đều mang cờ timeline `T`, tức `enable=` hợp lệ cho cả sáu.
 *
 * CỬA SỔ ĐI QUA `cuaSoGioNguon`: nhánh hình đọc GIỜ NGUỒN vì `setpts=PTS/rate` của tốc độ clip
 * đứng CUỐI chuỗi — cùng phép mà fade hình và cửa sổ overlay đã dùng.
 */
function chuoiLopDieuChinh(
  lop: DieuChinhAddIn,
  vao: string,
  i: number,
  rate: number,
  /** Chiều cao khung — định cỡ mọi σ của nhánh MỊN DA (cùng tham số `chuoiMinDa` của clip nhận). */
  chieuCaoKhung?: number | null,
  /** Chỉ số `-i` của PNG mặt nạ tự do (`tuDo`) khi lớp dùng mặt nạ Bezier đã dọn sân. */
  chiSoMaskPng?: number,
): { chains: string[]; nhan: string } {
  const mask = matNaCuaClip(lop.matNa);
  if (mask && (mask.hinh !== 'tuDo' || chiSoMaskPng !== undefined)) {
    const p = `dcMask${i}`;
    const adjusted = chuoiLopDieuChinh({ ...lop, matNa: undefined }, `${p}_src`, i, rate, chieuCaoKhung);
    if (!adjusted.chains.length) return { chains: [], nhan: vao };
    /* BA LUỒNG CỦA `maskedmerge` ĐƯỢC GHIM `yuv444p`, MẶT NẠ MANG BA MẶT PHẲNG BẰNG NHAU (R10, 24/09). Mặt nạ `format=gray`
       để trần thì định dạng của `maskedmerge` do phép THƯƠNG LƯỢNG của ffmpeg chọn — và với đầu ra `-pix_fmt yuv420p`
       của libx264 nó chọn `gray`: CẢ KHUNG ra ĐEN TRẮNG (đo 24/09, argv xuất thật từ nguồn 4:2:0: độ bão hoà khung 30
       39 → 1; gate `check:cut:xemthu:khop` ⑩ «mnl-elip-mau» 17,7 dB). Chỉ đúng khi thương lượng rơi vào RGB (lớp có LUT).
       Cùng cách chữa của cụm mịn da (`baMatPhang` trong `chuoiMinDa`): `mergeplanes` ba mặt phẳng xám thành một luồng
       4:4:4 ⇒ Y, Cb, Cr trộn cùng một trọng số — đúng phép trộn YCbCr của lớp xem thử cho lớp có mặt nạ.
       ĐỔI CHUỖI NÀY (định dạng ghim, cách dựng mặt nạ, thứ tự đầu vào) ⇒ TĂNG `PHIEN_BAN_TRON_MAT_NA_LOP` (engine/types.ts):
       con dấu của lớp mang số ấy, nên clip đã xuất theo chuỗi cũ mới hiện «cần render lại» (A3, 25/09). */
    const dungMask =
      mask.hinh === 'tuDo' && chiSoMaskPng !== undefined
        ? [
            `[${p}_ref]trim=end_frame=1,setpts=PTS-STARTPTS[${p}_r1]`,
            `[${chiSoMaskPng}:v]format=gray[${p}_mp]`,
            `[${p}_mp][${p}_r1]scale=rw:rh,loop=-1:size=1:start=0,setpts=N/FRAME_RATE/TB,split=3[${p}_m1][${p}_m2][${p}_m3]`,
          ]
        : [
            `[${p}_ref]trim=end_frame=1,setpts=PTS-STARTPTS,format=gray,geq=lum='${bieuThucAlphaMatNaLop(mask)}',loop=-1:size=1:start=0,setpts=N/FRAME_RATE/TB,split=3[${p}_m1][${p}_m2][${p}_m3]`,
          ];
    return { chains: [
      `[${vao}]split=3[${p}_src][${p}_goc][${p}_ref]`,
      ...adjusted.chains,
      `[${p}_goc]format=yuv444p[${p}_raw]`,
      `[${adjusted.nhan}]format=yuv444p[${p}_adj]`,
      ...dungMask,
      `[${p}_m1][${p}_m2][${p}_m3]mergeplanes=0x001020:yuv444p[${p}_mask]`,
      `[${p}_raw][${p}_adj][${p}_mask]maskedmerge[${p}_out]`,
    ], nhan: `${p}_out` };
  }
  const cua = enableExpr(cuaSoGioNguon({ startSec: lop.startSec, endSec: lop.endSec }, rate));
  const da = minDaDungDuoc(lop.minDa);
  /* Hiệu ứng hình của lớp (HM-FC-12 lát 3) cũng là cụm nhiều mắt nhiều đầu vào (`split`/`blend`/`lut2`) ⇒
     cùng đường KHÔNG GÁC của da: cả nhánh chạy, một `blend` cuối gác cửa sổ. */
  const hu = hieuUngDungDuoc(lop.hieuUng);
  if (da || hu.length > 0) return chuoiLopCoDa(lop, da, hu, vao, i, cua, chieuCaoKhung);
  const buoc = mauSteps(lop.mau).map((b) => `${b}:${cua}`);
  const lut = lutDungDuoc(lop.lut);
  if (buoc.length === 0 && !lut) return { chains: [], nhan: vao };

  const p = `vdc${i}`;
  const chains: string[] = [];
  const doMo = clamp(lop.opacity, 0, 1);
  const troMo = doMo < 1;
  const goc = `${p}_goc`;
  let nhan = vao;

  if (troMo) {
    chains.push(`[${vao}]split=2[${p}_mod][${goc}]`);
    nhan = `${p}_mod`;
  }
  if (buoc.length > 0) {
    chains.push(`[${nhan}]${buoc.join(',')}[${p}_m]`);
    nhan = `${p}_m`;
  }
  if (lut) {
    const lut3d = `lut3d=file=${lut.cubePath}:${cua}`;
    if (lut.cuongDo >= 1) {
      chains.push(`[${nhan}]${lut3d}[${p}_l]`);
    } else {
      // Cường độ LUT RIÊNG của lớp — cùng khuôn hai nhánh của `chuoiLut`, đúng thứ tự đó.
      chains.push(`[${nhan}]split=2[${p}_lm][${p}_lg]`);
      chains.push(`[${p}_lm]${lut3d}[${p}_lmg]`);
      chains.push(`[${p}_lmg][${p}_lg]blend=all_mode=normal:all_opacity=${num(clamp(lut.cuongDo, 0, 1))}[${p}_l]`);
    }
    nhan = `${p}_l`;
  }
  if (troMo) {
    chains.push(`[${nhan}][${goc}]blend=all_mode=normal:all_opacity=${num(doMo)}[${p}_ra]`);
    nhan = `${p}_ra`;
  }
  return { chains, nhan };
}

/**
 * LỚP HIỆU CHỈNH CÓ MỊN DA (hay CÓ HIỆU ỨNG HÌNH — HM-FC-12 lát 3) — nhánh riêng, vì `enable=` không gác
 * được cụm da cũng như cụm hiệu ứng (cùng lẽ ngay dưới). Hiệu ứng đi SAU LUT của lớp, như khe của clip.
 *
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 * VÌ SAO KHÔNG GẮN `enable=` LÊN TỪNG MẮT NHƯ NHÁNH MÀU
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 * `chuoiMinDa` là ~20 mắt: `split`, `extractplanes`, `maskedmerge`, `mergeplanes`, `blend`… Một mắt
 * nhiều đầu vào bị tắt thì trả ĐẦU VÀO THỨ NHẤT (xem khối trên), và thứ nhất ở mỗi mắt ấy là một
 * thứ khác nhau — gác từng mắt là đoán hai mươi lần. Nên cả nhánh chạy KHÔNG gác, rồi MỘT mắt
 * `blend` cuối cùng mang `enable=`, với nhánh GỐC đặt LÀM ĐẦU VÀO THỨ NHẤT:
 *
 *     [gốc][đã xử lý]blend=all_mode=normal:all_opacity=(1 − độ mạnh):enable=<cửa sổ>
 *
 *   · trong cửa sổ: gốc·(1 − m) + đã xử lý·m — đúng độ mạnh của lớp (m = 1 ⇒ trọn nhánh xử lý);
 *   · ngoài cửa sổ: mắt tắt ⇒ trả đầu vào thứ nhất ⇒ GỐC, từng bit.
 * Đảo thứ tự hai đầu vào (như nhánh màu làm) là ngoài cửa sổ ra hình ĐÃ mịn — lớp tràn khắp clip.
 * `blend` mang cờ timeline `T` (đo `ffmpeg -filters` trên sidecar của kho).
 *
 * THỨ TỰ TRONG LỚP: DA → MÀU → LUT, cùng bất biến với clip (`planAddIns`) và cùng lý do: mặt nạ da
 * đọc Cb/Cr của hình chưa bị chính lớp nhuộm. Giá: nhánh da chạy cả những khung ngoài cửa sổ —
 * chấp nhận, vì đổi lại là một mắt gác duy nhất đo được, thay cho hai mươi mắt gác đoán mò.
 */
function chuoiLopCoDa(
  lop: DieuChinhAddIn,
  da: MinDaAddIn | null,
  /** Hiệu ứng hình của lớp (HM-FC-12 lát 3), đã chuẩn hoá — chạy SAU màu + LUT của lớp, lần áp `i + 1`. */
  hu: readonly HieuUngAddIn[],
  vao: string,
  i: number,
  cua: string,
  chieuCaoKhung?: number | null,
): { chains: string[]; nhan: string } {
  const p = `vdc${i}`;
  const chains: string[] = [`[${vao}]split=2[${p}_goc][${p}_vao]`];
  let nhan = `${p}_vao`;
  if (da) {
    nhan = `${p}_da`;
    chains.push(...chuoiMinDa(da, `${p}_vao`, nhan, chieuCaoKhung));
  }
  const buoc = mauSteps(lop.mau);
  if (buoc.length > 0) {
    chains.push(`[${nhan}]${buoc.join(',')}[${p}_m]`);
    nhan = `${p}_m`;
  }
  const lut = lutDungDuoc(lop.lut);
  if (lut) {
    chains.push(...chuoiLut(lut, nhan, `${p}_l`));
    nhan = `${p}_l`;
  }
  let goc = `${p}_goc`;
  if (hu.length > 0) {
    /* Lần áp `i + 1` ⇒ nhãn `hu<i+1>_…` — không đụng khe hiệu ứng của CLIP (`hu0_…`) hay lớp khác.
       MIỀN TRỘN ÉP RGB Ở CẢ HAI ĐẦU VÀO (đo 24/09): để ffmpeg tự thương lượng thì lớp có núm màu (`eq` chỉ nhận
       YUV) kéo `split` và `blend` về yuv420p — nhánh hiệu ứng bị đổi gbrp→yuv420p (mất sắc độ) rồi mới trộn, khung
       xem trộn RGB ⇒ C2 46 dB; lớp không núm màu lại trộn gbrp. Ép `format=gbrp` cuối nhánh + `scale,format=gbrp`
       trên nhánh gốc (scale để `split` vẫn ở miền nguồn cho `eq`) ⇒ MỘT miền trộn, `F_TRON` chép với `tronRgb`.
       `frameHeight ?? 1920`: cùng quy ước vắng-probe của khe clip. */
    const cum = chuoiHieuUng(hu, nhan, num, i + 1, chieuCaoKhung ?? 1920);
    chains.push(...cum.chains, `[${cum.nhan}]format=gbrp[${p}_hu]`, `[${goc}]scale,format=gbrp[${p}_gocRgb]`);
    nhan = `${p}_hu`;
    goc = `${p}_gocRgb`;
  }
  const doMo = clamp(lop.opacity, 0, 1);
  chains.push(`[${goc}][${nhan}]blend=all_mode=normal:all_opacity=${num(1 - doMo)}:${cua}[${p}_ra]`);
  return { chains, nhan: `${p}_ra` };
}

/** Overlay masks retain the source alpha and reveal lower layers. Shape work runs once. */
function chuoiMatNaLop(m: MatNa, vao: string, ra: string, chiSoMaskPng?: number): string[] {
  const shapeChain =
    m.hinh === 'tuDo' && chiSoMaskPng !== undefined
      ? [
          `[${ra}_s]trim=end_frame=1,setpts=PTS-STARTPTS[${ra}_r1]`,
          `[${chiSoMaskPng}:v]format=gray[${ra}_mp]`,
          `[${ra}_mp][${ra}_r1]scale=rw:rh,loop=loop=-1:size=1:start=0,setpts=N/FRAME_RATE/TB[${ra}_shape]`,
        ]
      : [
          `[${ra}_s]trim=end_frame=1,setpts=PTS-STARTPTS,format=gray,geq=lum='${bieuThucAlphaMatNaLop(m)}',loop=loop=-1:size=1:start=0,setpts=N/FRAME_RATE/TB[${ra}_shape]`,
        ];
  return [
    `[${vao}]format=rgba,split=3[${ra}_v][${ra}_a][${ra}_s]`,
    `[${ra}_a]alphaextract[${ra}_alpha]`,
    ...shapeChain,
    `[${ra}_alpha][${ra}_shape]blend=all_mode=multiply:shortest=1[${ra}_merged]`,
    `[${ra}_v][${ra}_merged]alphamerge[${ra}]`,
  ];
}

/* MẶT NẠ CỦA CLIP: chuỗi ghép (năm hình, một phép «tấm che») ở `engine/chuoiMatNa.ts` (HM-FC-24). */

/* ══════════════════════════════════════════════════════════════════════════════════════════
 * PHỤ ĐỀ ĐỐT LÊN HÌNH — `ass=`, mắt lọc SAU MÀU và TRƯỚC CHỮ
 * ══════════════════════════════════════════════════════════════════════════════════════════ */

/**
 * Ký tự mà một đường `.ass` được phép mang khi đi vào `-filter_complex`.
 *
 * CÙNG cái bẫy của `DUONG_CUBE_AN_TOAN` ngay trên, và cố ý là MỘT HẰNG RIÊNG chứ không dùng chung:
 * hai mắt lọc do hai lượt dọn sân khác nhau nuôi (`stage_lut_cube` bên Rust, `stagePlanPhuDe` bên TS),
 * nên chúng phải hỏng RIÊNG và đỏ RIÊNG. Gộp một hằng là ngày ai đó nới nó cho một mắt thì nới luôn
 * cho mắt kia mà không hay.
 *
 * `ass=` unescape giá trị tuỳ chọn HAI LẦN y như `lut3d=file=` — hỏng ở đây không phải «mất phụ đề»
 * mà là ffmpeg **bỏ CẢ CLIP**. `TMPDIR` là thư mục của HỆ, không của app: một máy có dấu cách trong
 * đường tạm là ca có thật, không phải phòng xa.
 */
const DUONG_ASS_AN_TOAN = /^[A-Za-z0-9/_.-]+$/;

/**
 * Cái băng phụ đề thật sự dựng được thành mắt lọc, hay `null`.
 *
 * HAI CỬA, cả hai đều là «bỏ qua» chứ không phải «ném» — cùng luật `lutDungDuoc` ngay trên, và
 * cùng lý do: hàm này chạy trong `planAddIns`, nơi một ngoại lệ làm ĐỎ CẢ LÔ vì một clip.
 *   · chưa dọn sân (`assPath` vắng) — `resolveClipAddIns` mô tả phụ đề trước khi có ai ghi file;
 *   · đường KHÔNG an toàn — xem `DUONG_ASS_AN_TOAN` ngay trên.
 *
 * KHÔNG có cửa «đếm cue»: `stagePlanPhuDe` chỉ ghi file khi băng có dòng, nên một `assPath` có
 * mặt đã là bằng chứng có chữ. Đếm lại ở đây là hai chỗ cùng trả lời một câu hỏi.
 */
function phuDeDungDuoc(phuDe: PhuDeAddIn | null | undefined): (PhuDeAddIn & { assPath: string }) | null {
  if (!phuDe?.assPath) return null;
  if (!DUONG_ASS_AN_TOAN.test(phuDe.assPath)) return null;
  return phuDe as PhuDeAddIn & { assPath: string };
}

/** Matches the preview, which draws an overlay image at 18% of the picture height. */
const DEFAULT_OVERLAY_HEIGHT_PERCENT = CO_MAC_DINH_PHAN_TRAM;

/*
 * The preview's second rule — the width ceiling — belongs to the overlay's SIZE-RULE GENERATION
 * (`luatCo`, see `core/coKhungHinh.ts`), read by preview and export alike. Do not keep a copy of the
 * ceiling here: a second copy is exactly how the two ends drift apart.
 */

/**
 * Turns the clip's add-ins into an FFmpeg filter graph, or returns null when there is nothing to
 * burn in — in which case `buildCutArgs` must emit exactly the argument vector it always has.
 *
 * Returning null is also the honest answer when an overlay image has no path FFmpeg can open, or a
 * caption was never rasterised: the clip keeps its lossless stream copy instead of being re-encoded
 * to add nothing.
 *
 * **Captions are composited exactly like overlay images**, from a PNG drawn by the browser
 * (`cut/services/textRender.ts`). There is no `drawtext` and no fallback to one: `drawtext` exists
 * only in builds configured with libfreetype, which the bundled binary is not, so it kills the whole
 * clip. The PNG works on any build, renders Vietnamese diacritics with the browser's fonts, and needs
 * no escaping for a `:` or a `'` in a product name.
 */
function planAddIns(request: CutRequest): AddInPlan | null {
  const addIns: ClipAddIns = request.addIns ?? {};
  const normalise = request.normaliseForConcat ?? null;
  /* Chuẩn hoá CHỈ-TIẾNG không được chạm nhánh hình: `normaliseHinh` là cái mà mọi cửa bên hình
     hỏi, `normalise` là cái mà nhánh tiếng hỏi. Một tên cho mỗi câu hỏi, không một cờ đọc hai
     nghĩa ở tám chỗ. */
  const normaliseHinh = normalise && !normalise.chiTieng ? normalise : null;
  /* HẠ KHỔ là mắt lọc của LÔ, không phải add-in của clip — nên nó phải mở được cửa này một mình.
     Thiếu dòng này thì bấm «1080p» cho một lô clip trơn sẽ đi thẳng `-c copy` và giao lại nguyên
     master 4K (công tắc sáng lên, file ra y hệt file cũ, không một dòng lỗi). fps và bitrate KHÔNG mở
     cửa này vì chúng không dựng mắt lọc nào — chúng ép nén lại ở `buildCutArgs`/`encodeArgs`. */
  const khoHinhRa = chuoiKhoHinhRa(request.settings.khoHinhRa);
  /* BẢN DỌC (HM-AI-22) — mắt lọc của LÔ như hạ khổ, nên cũng phải mở được cửa này một mình. Chỉ clip
     NGANG theo probe (`banDocApDung`); clip dọc đi tiếp như cũ (vẫn nén lại qua `epNenLai`). */
  const banDoc = banDocApDung(request.settings.banDoc, request.probe?.video?.width, request.probe?.video?.height);
  /* MÀU NGUỒN (HM-FC-15/36/16, `engine/mauNguon.ts`) — mắt ĐẦU chuỗi hình. Hai cách mở cửa, KHÁC nhau có chủ ý:
       · GHI ĐÈ DẢI là hiệu ứng người dựng bật cho clip ⇒ mở cửa một mình (ép nén lại), cùng hạng LUT;
       · HDR / gam BT.2020 thì KHÔNG mở cửa một mình: clip copy giữ đường `-c copy` và HDR gốc của nó. Nó chỉ
         đi theo khi clip ĐẰNG NÀO CŨNG nén lại — chế độ precise, lô ép nén (`epNenLai`), hay có hiệu ứng khác
         (cửa dưới). Thiếu vế precise/`epNenLai` thì mảnh trơn bị ép precise trong một nhóm gộp nén lại mà
         KHÔNG map, nối cạnh mảnh đã map — một băng lẫn HLG với 709. */
  const daiMau = daiMauHopLe(request.addIns?.daiMau);
  const mauNguon = chuoiMauNguon({
    video: request.probe?.video,
    daiMau,
    muoiBit: muoiBitHieuLuc(request.settings, request.hwEncoder),
  });
  const moCuaMauNguon = mauNguon !== null && (daiMau !== null || request.mode === 'precise' || epNenLai(request.settings));
  if (!request.addIns && !normalise && !khoHinhRa && !banDoc && !moCuaMauNguon) return null;

  const frameHeight = request.probe?.video?.height;
  // Needed as well as the height so an overlay image can be held to the preview's width ceiling.
  const frameWidth = request.probe?.video?.width;
  const images = (addIns.images ?? []).filter((image) => !!image.path);
  const music = (addIns.music ?? []).filter((track) => !!track.path);
  const captions = (addIns.text ?? []).filter(isRasterised);
  /* B-ROLL — cùng cửa lọc «có đường dẫn mới tính» với ảnh: overlay video chưa chọn file là overlay
     CHƯA XONG, không phải lỗi, nên bị bỏ im lặng chứ không đẻ ra `-i ''` làm ffmpeg chết cả lô. */
  const videos = (addIns.videos ?? []).filter((broll) => !!broll.path);

  /*
   * With no probe the source is assumed to have audio: dropping real dialogue silently is the
   * failure this codebase already paid for once, while referencing a stream that is not there
   * fails loudly and points at the cause. Asked once, here, so the denoise and music branches
   * cannot disagree.
   */
  const sourceHasAudio = request.probe ? !!request.probe.audio : true;
  /* Độ dài clip, cho `afade=t=out` biết đứng ở đâu — cùng con số `-t` phía trên dùng. */
  const doDaiClip = Math.max(0, request.end - request.start);
  /* TỐC ĐỘ. Hai đồng hồ: nhánh HÌNH giữ giờ NGUỒN từ `trim` tới `setpts=PTS/rate` (mọi mắt đứng TRƯỚC
     nó — `enable=` của overlay/lớp, `ass=` — đọc giờ nguồn, nên cửa sổ overlay ×rate); mắt đứng SAU
     nó — `fade=` hình — đọc giờ RA (xếp fade vào nhóm giờ nguồn là clip 0,5× đen nửa sau). Nhánh TIẾNG
     retime NGAY SAU `asetpts` nên fade/âm lượng theo giờ RA, và bed `amix` (giờ timeline) trộn lên
     tiếng đã retime. `doDaiRa` là độ dài đầu ra. */
  /* ĐƯỜNG TỐC ĐỘ (HM-FC-08, 24/09): clip có ramp retime hình NGAY ĐẦU nhánh (xem khối «ĐƯỜNG TỐC ĐỘ» dưới
     `[vbase]`), nên từ đó mọi mắt hình — cửa sổ lớp phủ, B-roll, lớp hiệu chỉnh, đường cong biến đổi, `tpad`,
     `fade` — đọc thẳng giờ RA: `rate` của NHÁNH HÌNH là 1. `rateClip` = tốc độ trung bình (độ dài RA). Không
     ramp ⇒ `rate === rateClip` = đúng `kepTocDo(rate)` cũ, argv không nhích một byte. */
  const duong = addIns.tocDo?.duong ?? null;
  const rateClip = rateCuaClip(addIns);
  const rate = duong ? 1 : rateClip;
  const coTocDo = !laTocDoThuong(addIns.tocDo);
  const doDaiRa = doDaiClip / rateClip;
  /* GIỮ KHUNG (HM-FC-07) — số đã chuẩn hoá (`chuanGiuKhung`, cùng số ô 21 con dấu băm). Ba độ dài:
     `doDaiRa` = phần FOOTAGE ra (tiếng gốc dài đúng chừng này — phần giữ im tiếng) · `doDaiNen` = đồng hồ
     nhánh hình TRƯỚC `setpts=PTS/rate`, sau khi `tpad` chèn phần giữ (+ (đầu+cuối) × rate) · `doDaiTong` =
     FILE RA (= `-t`). Không giữ ⇒ hai số sau trùng từng bit số cũ, argv không nhích một byte. */
  const giu = chuanGiuKhung(addIns.giuKhung) ?? null;
  const giuDau = giu?.dau ?? 0;
  const giuCuoi = giu?.cuoi ?? 0;
  /* Ramp: đồng hồ nhánh hình là giờ RA ngay từ đầu ⇒ footage dài `doDaiRa` trên đồng hồ ấy (không ramp: đoạn nguồn). */
  const doDaiClipHinh = duong ? doDaiRa : doDaiClip;
  const doDaiNen = giu ? doDaiClipHinh + (giuDau + giuCuoi) * rate : doDaiClipHinh;
  const doDaiTong = giu ? doDaiRa + giuDau + giuCuoi : doDaiRa;

  /*
   * ══════════════════════════════════════════════════════════════════════════════════════════
   * CỬA `planAddIns` — mọi hiệu ứng CHỈ-LỌC phải mở được nó
   * ══════════════════════════════════════════════════════════════════════════════════════════
   * Hàm này trả `null` khi clip không có gì để dựng; `buildCutArgs` đọc `null` là đi thẳng `-c copy`,
   * KHÔNG dựng filtergraph nào. Một hiệu ứng không được tính vào cái cửa `return null` ở dưới thì bật
   * lên vẫn cho **file ra y hệt file cũ** — công tắc không làm gì, không một dòng lỗi. Mỗi hiệu ứng
   * (khử ồn, LUT, chỉnh màu, mịn da, chống rung, phụ đề, fade, lớp hiệu chỉnh, mặt nạ…) mở cửa qua
   * một câu trả lời của riêng nó ngay dưới đây.
   *
   * BA CỬA CON của hiệu ứng TIẾNG GỐC (khử ồn, fade, âm lượng — cả ba là mắt lọc trên `[0:a]`, và
   * `coHieuUngTiengGoc` là một câu trả lời cho cả ba):
   *   · có hiệu ứng;
   *   · KHÔNG tắt tiếng — `muteSource` bỏ hẳn tiếng gốc, lọc một thứ sắp bị vứt là trả tiền encode
   *     lại để nhận đúng file câm mà đường copy đã cho không;
   *   · nguồn CÓ tiếng — `[0:a]` trong filtergraph là lỗi CỨNG khi file không có luồng tiếng.
   *
   * Cái giá phải nói thẳng ra giao diện: clip qua cửa này bị ép sang `precise` (`buildCutArgs:mode`)
   * ⇒ MẤT «tốc độ đĩa». Thẻ clip đeo badge ENC và hộp RENDER đếm «N mảnh sẽ nén lại» — gate
   * `check:cut:nenlai` canh đúng hai điều đó.
   */
  const hieuUngTieng = !addIns.muteSource && sourceHasAudio && coHieuUngTiengGoc(addIns);

  /* LUT: ba cửa con nằm trong `lutDungDuoc` (đã dọn sân · đường an toàn · cường độ > 0) — không cửa
     nào hỏi tới tiếng, vì `lut3d` không đụng nhánh âm. */
  const lut = lutDungDuoc(addIns.lut);

  /* CHỈNH MÀU: cửa duy nhất là «có núm nào khác 0 không», và `mauSteps` trả lời bằng số mắt lọc nó
     dựng được. Tính ở ĐÂY chứ không ở chỗ dùng, vì cửa `return null` ngay dưới phải biết câu trả lời:
     một clip CHỈ có chỉnh màu mà rơi vào `-c copy` là giao lại nguyên bản gốc. */
  const buocMau = mauSteps(addIns.chinhMau);

  /* MỊN DA: `probe` được ĐỌC (chiều cao khung định cỡ mọi σ) nhưng không được ĐÒI — thiếu probe thì
     `chuoiMinDa` lấy 1920 làm mốc chứ không bỏ mắt lọc; bỏ ở đây là giao lại nguyên bản gốc. */
  const minDa = minDaDungDuoc(addIns.minDa);

  /* CHỐNG RUNG: hai cửa con nằm trong `chongRungDungDuoc` (đã dọn sân · đường an toàn); không cửa
     nào hỏi tới tiếng, vì `vidstabtransform` không đụng nhánh âm. */
  const chongRung = chongRungDungDuoc(addIns.chongRung);

  /* PHỤ ĐỀ: hai cửa con nằm trong `phuDeDungDuoc` (đã dọn sân · đường an toàn); không cửa nào hỏi
     tới tiếng, vì `ass=` không đụng nhánh âm. */
  const phuDe = phuDeDungDuoc(addIns.phuDe);

  /* FADE HÌNH: kẹp vào độ dài clip ngay ở đây (fade ra kẹp vào phần còn lại sau fade vào, cùng bẫy
     `st` âm của `afade`); cả hai bằng 0 ⇒ null ⇒ clip trơn giữ `-c copy`. */
  const moHinh = moHinhDungDuoc(addIns.moHinh, doDaiTong);

  /* LỚP HIỆU CHỈNH: lớp không dựng được mắt nào (không núm màu nào khác 0, không LUT dọn được, không
     mịn da, không hiệu ứng hình) thì không được tính vào cửa `return null` ở dưới. */
  const lopDieuChinh = (addIns.dieuChinh ?? []).filter(
    (lop) => mauSteps(lop.mau).length > 0 || lutDungDuoc(lop.lut) !== null || minDaDungDuoc(lop.minDa) !== null ||
      hieuUngDungDuoc(lop.hieuUng).length > 0,
  );

  /* MẶT NẠ: cửa con nằm trong `matNaCuaClip` — mặt nạ phủ trọn khung và không đảo KHÔNG che gì, nên
     nó không được tính vào cửa `return null` ở dưới và clip giữ được `-c copy`. */
  const matNaMoTa = matNaCuaClip(addIns.matNa);
  /* HM-FC-24: mặt nạ TỰ DO chỉ dựng được khi đã có PNG che (`matNa.pngPath`, `stagePlanMatNaTuDo`
     điền — `matNaCuaClip` lột nó ra khỏi hình học nên đọc TRƯỚC khi chuẩn hoá); chưa có ⇒ coi như
     vắng, cùng luật caption chưa có `pngPath` — đường script/bản web không dọn sân được thì clip giữ
     nguyên đường của nó thay vì dựng một mắt lọc trỏ vào hư không. */
  const anhMatNa = matNaMoTa?.hinh === 'tuDo' ? addIns.matNa?.pngPath : undefined;
  /* HM-AI-27 · HM-AI-15: «Người»/«Vật» chưa tính xong (chưa có `chuoi`) cùng luật tự do thiếu PNG — coi như vắng. */
  const matNa =
    (matNaMoTa?.hinh === 'tuDo' && !anhMatNa) || (laMatNaChuoi(matNaMoTa?.hinh) && !matNaMoTa?.chuoi) ? null : matNaMoTa;
  const bienDoi = dauBienDoi(addIns.bienDoi) ? chuanBienDoi(addIns.bienDoi) : undefined;
  /* HIỆU ỨNG HÌNH MỚI (HM-KT-07): cửa con nằm trong từng bản khai (`laIdentity`) — hiệu ứng ở mặc định,
     hay id mà bản này không biết, không được tính vào cửa `return null` ở dưới. */
  const hieuUng = hieuUngDungDuoc(addIns.hieuUng);

  if (
    images.length === 0 &&
    videos.length === 0 &&
    music.length === 0 &&
    captions.length === 0 &&
    !hieuUngTieng &&
    !lut &&
    buocMau.length === 0 &&
    !minDa &&
    !chongRung &&
    !phuDe &&
    !moHinh &&
    !matNa &&
    !bienDoi &&
    lopDieuChinh.length === 0 &&
    hieuUng.length === 0 &&
    !coTocDo &&
    !giu &&
    !normalise &&
    !banDoc &&
    !moCuaMauNguon &&
    /* HẠ KHỔ ở CẢ cửa này: thiếu dòng này thì cửa trên (`!request.addIns && !normalise && !khoHinhRa`)
       cho lô đi qua, rồi cửa này lại ném nó về `-c copy` và file ra nguyên 4K trong khi màn hình ghi
       «1080p». Phép đo đọc FILE THẬT (hay argv) bắt được lỗi này; phép chỉ đọc MÃ NGUỒN thì không. */
    !khoHinhRa
  ) {
    return null;
  }

  const chains: string[] = [];

  // Inputs are assigned up front, images first, so a clip carrying images and no caption emits the
  // same argument vector it did before this module learned about caption PNGs.
  const extraInputs: string[] = [];
  images.forEach((image) => extraInputs.push('-i', image.path));
  captions.forEach((caption) => extraInputs.push('-i', caption.pngPath));
  // B-roll đứng SAU caption, nên một clip chưa có B-roll giữ nguyên từng chỉ số `-i` nó vẫn có.
  videos.forEach((broll) => extraInputs.push('-i', broll.path));
  /* PNG che của mặt nạ tự do đứng SAU B-roll: clip không có nó giữ nguyên từng chỉ số `-i` cũ. */
  const chiSoAnhMatNa = 1 + images.length + captions.length + videos.length;
  const coAnhMatNa = matNa?.hinh === 'tuDo' && !!anhMatNa;
  if (coAnhMatNa) extraInputs.push('-i', anhMatNa!);
  /* HM-AI-27: chuỗi mặt nạ NGƯỜI chiếm CÙNG chỉ số (một clip một hình) — đầu vào ảnh 10/s bắt đầu ở mẫu cai
     quản khung đầu của clip (`dauVaoXuat`, CÙNG phép đổi giờ mà khung xem dùng). */
  const chuoiNguoi = laMatNaChuoi(matNa?.hinh) ? matNa?.chuoi ?? null : null;
  const vaoNguoi = chuoiNguoi ? dauVaoXuat(chuoiNguoi, request.start) : null;
  if (chuoiNguoi && vaoNguoi) {
    extraInputs.push('-framerate', String(chuoiNguoi.fps), '-start_number', String(vaoNguoi.startNumber), '-i', chuoiNguoi.mau);
  }

  /*
   * BAO NHIÊU `-i` ĐÃ DÙNG, ĐẾM MỘT LẦN: mọi nhánh tiếng ở dưới cộng từ đây. Gõ tay
   * `1 + images.length + …` ở từng chỗ thì mỗi bản chép chỉ đúng chừng nào không ai thêm một họ đầu vào.
   *
   * Caption KHÔNG cộng từ hằng này, cố ý — nó nằm TRƯỚC B-roll trong thứ tự `-i`, nên công thức
   * `1 + images.length + index` của nó vẫn đúng và không đổi một byte.
   */
  /* PNG mặt nạ tự do (`tuDo`) của lớp điều chỉnh · ảnh · B-roll — đứng sau mặt nạ clip nên dự án
     chưa dùng mặt nạ tự do trên lớp giữ nguyên từng chỉ số `-i` cũ. */
  let chiSoMaskLop = 1 + images.length + captions.length + videos.length + (coAnhMatNa || chuoiNguoi ? 1 : 0);
  const maskLopDc = new Map<number, number>();
  lopDieuChinh.forEach((lop, idx) => {
    const m = matNaCuaClip(lop.matNa);
    if (m?.hinh === 'tuDo' && lop.matNa?.pngPath) {
      extraInputs.push('-i', lop.matNa.pngPath);
      maskLopDc.set(idx, chiSoMaskLop++);
    }
  });
  const maskLopAnh = new Map<number, number>();
  images.forEach((img, idx) => {
    const m = matNaCuaClip(img.matNa);
    if (m?.hinh === 'tuDo' && img.matNa?.pngPath) {
      extraInputs.push('-i', img.matNa.pngPath);
      maskLopAnh.set(idx, chiSoMaskLop++);
    }
  });
  const maskLopBroll = new Map<number, number>();
  videos.forEach((br, idx) => {
    const m = matNaCuaClip(br.matNa);
    if (m?.hinh === 'tuDo' && br.matNa?.pngPath) {
      extraInputs.push('-i', br.matNa.pngPath);
      maskLopBroll.set(idx, chiSoMaskLop++);
    }
  });

  const SO_INPUT_DA_DUNG = chiSoMaskLop;

  // ── Picture ────────────────────────────────────────────────────────────────
  let videoLabel: string | null = null;

  if (
    captions.length > 0 ||
    images.length > 0 ||
    videos.length > 0 ||
    lut ||
    buocMau.length > 0 ||
    minDa ||
    chongRung ||
    phuDe ||
    moHinh ||
    !!matNa ||
    !!bienDoi ||
    lopDieuChinh.length > 0 ||
    hieuUng.length > 0 ||
    coTocDo ||
    giu ||
    normaliseHinh ||
    banDoc ||
    khoHinhRa ||
    /* Tới được đây là clip NÉN LẠI; nguồn HDR/ghi đè dải thì nhánh hình phải qua mắt màu nguồn kể cả khi
       không hiệu ứng hình nào khác (clip chỉ có nhạc/khử ồn mà để `0:v` đi thẳng là giao HLG trong vỏ 709). */
    mauNguon !== null
  ) {
    // `setpts=PTS-STARTPTS` pins the graph's clock to the clip's own first frame, which is what
    // every `enable='between(t,…)'` below is measured against. Fast seek already rebases the input,
    // so this is belt and braces — but an add-in that appears at the wrong second looks exactly
    // like a broken feature, and the filter costs nothing.
    /* MÀU NGUỒN đứng NGAY SAU `setpts`, cùng nhãn `[vbase]`: mọi mắt phía sau (chống rung, mịn da, màu, LUT…)
       nhận khung BT.709 dải hẹp như một clip SDR điện thoại. `null` ⇒ chuỗi trùng từng byte hôm qua. */
    chains.push(mauNguon ? `[0:v]setpts=PTS-STARTPTS,${mauNguon}[vbase]` : '[0:v]setpts=PTS-STARTPTS[vbase]');
    videoLabel = 'vbase';
  }

  /*
   * ══════════════════════════════════════════════════════════════════════════════════════════
   * ĐƯỜNG TỐC ĐỘ (HM-FC-08, 24/09) — MỘT `setpts` theo hàm ngược đóng của diện tích dưới đường, ĐẦU nhánh hình
   * ══════════════════════════════════════════════════════════════════════════════════════════
   * Tốc độ HẰNG retime ở MẮT CUỐI (`[vspeed]` dưới kia) vì giờ nguồn ↔ giờ ra chỉ lệch một hệ số — mọi cửa sổ
   * nhân `rate` là xong. Đường thì KHÔNG tuyến tính: giữ retime ở cuối là mọi `enable=`, mọi biểu thức đường
   * cong biến đổi/độ mờ, `tpad`, B-roll phải dịch qua hàm ngược căn bậc hai — hàng chục chỗ, mỗi chỗ một bản
   * chép. Đặt retime ở ĐẦU thì cả nhánh sau nó đọc giờ RA (`rate` = 1 ở trên): một phép, một chỗ.
   * An toàn với các mắt đứng sau: `setpts` không thêm/bớt khung nào (chỉ đổi nhãn giờ), nên `vidstabtransform`
   * (tra theo THỨ TỰ khung) vẫn thấy đúng chuỗi khung; `tpad` giữ khung chèn phần giữ bằng giây RA như ý.
   * Khung nguồn quá đuôi đoạn (luồng vào chạy tiếp quá `endTime`) được ngoại suy theo tốc độ cuối, rồi `-t`/
   * `trim` cắt như mọi clip. Đo 24/09 (gate `check:cut:tocdo:ramp` §F, nguồn mã hoá chỉ số khung): pts ra ≡
   * `giayRaTheoDuong` ≤ 2 ms trên sáu preset.
   */
  if (duong && videoLabel) {
    chains.push(`[${videoLabel}]setpts='(${bieuThucGiayRaDuong(duong, doDaiClip)})/TB'[vramp]`);
    videoLabel = 'vramp';
  }

  /*
   * MÀU ĐI TRƯỚC CHỮ VÀ LOGO — một BẤT BIẾN, không phải sở thích. `lut3d` nhuộm MỌI pixel nó nhận:
   * đặt nó sau vòng caption/overlay là nhuộm luôn logo studio và chữ trắng của caption — logo có mã
   * màu thương hiệu cố định sẽ ra một màu khác ở mỗi clip. Hình cân màu trước, rồi mới đặt chữ và logo.
   */
  /*
   * ══════════════════════════════════════════════════════════════════════════════════════════
   * CHỐNG RUNG ĐI TRƯỚC MÀU, TRƯỚC CHỮ, TRƯỚC LOGO — MẮT ĐẦU TIÊN CỦA CHUỖI HÌNH
   * ══════════════════════════════════════════════════════════════════════════════════════════
   * Một BẤT BIẾN với HAI lý do độc lập — mỗi lý do một mình đã đủ:
   *
   *   1. CHỮ VÀ LOGO KHÔNG ĐƯỢC RUNG THEO HÌNH. `vidstabtransform` dịch và XOAY cả khung; đặt nó sau
   *      vòng caption/overlay là chữ nghiêng và trôi theo từng cú giật của máy quay.
   *   2. MÉP ẢNH KHÔNG ĐƯỢC KHÁC MÀU. `crop=black` + `zoom` cắt mép SAU khi nhận hình. Đặt sau
   *      `lut3d` thì viền đen chưa nuốt hết là đen NGUYÊN BẢN cạnh một khung đã đổi màu — một đường
   *      viền lệch màu quanh clip, không đỏ gate nào khác và chỉ lộ ra trên băng đã giao. Gate
   *      `check:cut:chongrung` canh đúng thứ tự này, và phép nghịch của nó là đảo hai dòng.
   */
  if (chongRung && videoLabel) {
    chains.push(
      `[${videoLabel}]vidstabtransform=input=${chongRung.trfPath}:` +
        `${THAM_SO_CHONG_RUNG[chongRung.muc].nan},unsharp=5:5:0.8:3:3:0.4[vstab]`,
    );
    videoLabel = 'vstab';
  }

  /*
   * ══════════════════════════════════════════════════════════════════════════════════════════
   * GIỮ KHUNG (HM-FC-07) — `tpad` clone NGAY SAU mắt ghim đồng hồ (+ chống rung), TRƯỚC mọi mắt
   * đọc cửa sổ thời gian
   * ══════════════════════════════════════════════════════════════════════════════════════════
   * Đặc tả đề xuất `tpad` SAU `setpts=PTS/rate` (và ghi «vị trí cần chốt»). Chốt ở ĐÂY, ba lý do đo được:
   *   1. MỌI CỬA SỔ ĐÃ Ở ĐÚNG HỆ. Lớp phủ, B-roll, lớp hiệu chỉnh, đường cong biến đổi đặt theo giây THƯỚC
   *      và đi xuống đây qua `cuaSoGioNguon` (× rate). Chèn phần giữ bằng `(giây giữ) × rate` giây ĐỒNG HỒ
   *      NGUỒN ở đầu chuỗi thì giây thước t vẫn ứng đúng t × rate — không cửa sổ nào phải dời. Đặt sau
   *      `setpts` thì mọi cửa sổ phải trừ `dau`, và chữ/logo ĐỨNG HÌNH trong phần giữ trong khi khung xem
   *      vẽ chúng chạy theo thước — xem thử nói dối file.
   *   2. CHỐNG RUNG ĐỌC THEO SỐ KHUNG. `vidstabtransform` tra phép biến đổi theo THỨ TỰ khung của file `.trf`
   *      (đo bằng `buildDoRungArgs` trên đúng đoạn nguồn); khung nhân bản chen trước nó là lệch cả chuỗi.
   *   3. `fade=` hình đứng sau `setpts` đọc `doDaiTong` — khung đứng tối dần như mọi khung khác.
   * `trim=end` BẮT BUỘC khi giữ cuối: `-t` là tuỳ chọn ĐẦU RA, luồng vào chạy tiếp quá `endTime`, và `tpad`
   * chỉ nhân bản khi gặp EOF — thiếu `trim` là đuôi «giữ» chiếu tiếp phần footage đã cắt bỏ (không lỗi nào).
   * Phụ đề `ass=` đứng sau mắt này nên file `.ass` được dời `dau × rate` (`stagePlanPhuDe`).
   */
  if (giu && videoLabel) {
    const buocGiu: string[] = [];
    if (giuCuoi > 0) buocGiu.push(`trim=end=${num(doDaiClipHinh)}`);
    const thamSo: string[] = [];
    if (giuDau > 0) thamSo.push(`start_mode=clone:start_duration=${num(giuDau * rate)}`);
    if (giuCuoi > 0) thamSo.push(`stop_mode=clone:stop_duration=${num(giuCuoi * rate)}`);
    buocGiu.push(`tpad=${thamSo.join(':')}`);
    chains.push(`[${videoLabel}]${buocGiu.join(',')}[vgiu]`);
    videoLabel = 'vgiu';
  }

  /*
   * ══════════════════════════════════════════════════════════════════════════════════════════
   * CHỈNH MÀU ĐI TRƯỚC LUT — BẤT BIẾN, KHÔNG PHẢI CHỖ TRỐNG CÒN LẠI
   * ══════════════════════════════════════════════════════════════════════════════════════════
   * LUT LÀ BƯỚC «NHÌN CUỐI»: một `.cube` là BẢNG TRA theo đúng cái nhìn người dựng LUT đã chấm. Đặt
   * `lut3d` trước cụm chỉnh màu thì kéo phơi sáng đẩy pixel ra khỏi dải LUT vừa đặt chúng vào, và một
   * LUT phim có vai (highlight rolloff) bị kéo cháy đúng chỗ nó cố giữ. Cân hình cho ĐÚNG trước, rồi
   * mới áp cái nhìn — chiều của mọi phòng màu.
   *
   * SAU `vidstabtransform`: viền đen chưa nuốt hết mà đi qua cụm chỉnh màu sẽ thành viền XÁM hoặc ÁM
   * MÀU cạnh một khung đã cân. TRƯỚC caption / phụ đề / overlay / watermark: chín núm nhuộm MỌI pixel
   * chúng nhận — chữ trắng ngả vàng theo Nhiệt màu, logo ra màu khác ở mỗi clip. Đừng dời cụm này
   * xuống «cho gần chỗ dùng»: gate `check:cut:args` canh hai thứ tự này, và phép nghịch của nó là đảo
   * hai khối.
   *
   * KHÔNG có cửa «chưa dọn sân» như `lutDungDuoc`: cụm này không đọc file nào. Không núm nào khác 0 là
   * KHÔNG một mắt lọc — đường không-chỉnh giữ nguyên argv tới từng byte.
   */
  /*
   * ══════════════════════════════════════════════════════════════════════════════════════════
   * MỊN DA ĐI TRƯỚC CHỈNH MÀU VÀ TRƯỚC LUT — BẤT BIẾN, KHÔNG PHẢI CHỖ TRỐNG CÒN LẠI
   * ══════════════════════════════════════════════════════════════════════════════════════════
   * Mặt nạ da ĐỌC Cb/Cr CỦA CHÍNH KHUNG HÌNH nó nhận (sáu dốc `NGUONG_DA` là số đo trên footage CHƯA
   * nhuộm). Đặt SAU `lut3d` hay sau núm Nhiệt màu là đo ngưỡng da trên hình đã dịch màu: LUT ngả ấm
   * kéo nền và tóc VÀO mặt nạ, LUT ngả lạnh đẩy da RA — cả hai không đỏ gate nào, chỉ làm cái núm
   * ngừng hoạt động trên đúng những clip đã cân màu.
   *
   * SAU `vidstabtransform` — cùng hai lý do của khối chống rung. TRƯỚC caption / phụ đề / overlay: một
   * logo studio màu hồng nhạt LỌT ĐÚNG dải Cb/Cr của da; đặt sau vòng overlay là làm mịn luôn logo.
   */
  if (minDa && videoLabel) {
    /* Chuỗi RỖNG là có thể (núm trắng chưa dọn sân, hai núm kia 0): khi ấy KHÔNG đổi nhãn, nếu
       không `[vda]` là một nhãn chưa ai dựng và ffmpeg từ chối cả đồ thị. */
    const cumDa = chuoiMinDa(minDa, videoLabel, 'vda', frameHeight);
    if (cumDa.length > 0) {
      chains.push(...cumDa);
      videoLabel = 'vda';
    }
  }

  if (buocMau.length > 0 && videoLabel) {
    chains.push(`[${videoLabel}]${buocMau.join(',')}[vmau]`);
    videoLabel = 'vmau';
  }

  if (lut && videoLabel) {
    chains.push(...chuoiLut(lut, videoLabel, 'vlut'));
    videoLabel = 'vlut';
  }

  /*
   * ══════════════════════════════════════════════════════════════════════════════════════════
   * LỚP HIỆU CHỈNH — SAU màu của chính clip, TRƯỚC phụ đề/caption/logo
   * ══════════════════════════════════════════════════════════════════════════════════════════
   * VỊ TRÍ NÀY LÀ MỘT BẤT BIẾN: lớp áp lên COMPOSITE của visual phía dưới trong phạm vi thời gian, không
   * ảnh hưởng lớp trên hay audio. «Lớp trên» ở chuỗi này là phụ đề, caption và logo — chúng được vẽ SAU;
   * đặt lớp hiệu chỉnh sau chúng là nhuộm luôn chữ trắng của phụ đề và logo của studio.
   *
   * SAU `lut3d` của clip: LUT là bước «nhìn cuối» của CLIP; lớp hiệu chỉnh là một tầng NỮA ở trên, và
   * nó phải thấy đúng cái người dựng thấy sau khi clip đã cân màu xong.
   *
   * THỨ TỰ CÁC LỚP = THỨ TỰ MẢNG (`state.overlays`), giữ nguyên qua `resolveClipAddIns` — không có
   * trường `z` thứ hai để hai vật cùng mang một sự thật.
   */
  if (videoLabel) {
    lopDieuChinh.forEach((lop, i) => {
      const cum = chuoiLopDieuChinh(lop, videoLabel as string, i, rate, frameHeight, maskLopDc.get(i));
      if (cum.chains.length === 0) return;
      chains.push(...cum.chains);
      videoLabel = cum.nhan;
    });
  }

  /*
   * HIỆU ỨNG HÌNH MỚI (HM-KT-07) — SAU `lut3d` + lớp hiệu chỉnh, TRƯỚC biến đổi / mặt nạ / chữ / logo
   * (quyết định 17; `docs/WS-FAST-CUT-XUAT.md` §1). Hiệu ứng là bước hoàn thiện của hình đã chấm
   * màu; đặt sau vòng caption/overlay là tối góc luôn logo studio. Thứ tự TRONG khe = `bac` của từng bản
   * khai (sổ `hieuUng/`), nhãn trung gian mang tiền tố `hu0_<i>` nên không đụng nhãn nào ở đây.
   */
  if (hieuUng.length > 0 && videoLabel) {
    /* `frameHeight ?? 1920`: CÙNG quy ước vắng-probe của mịn da / mặt nạ ngay trên (một quy ước, không hai). */
    const cum = chuoiHieuUng(hieuUng, videoLabel, num, 0, frameHeight ?? 1920);
    chains.push(...cum.chains);
    videoLabel = cum.nhan;
  }

  // Biến đổi video chính trước mặt nạ khung và lớp phủ; nền đen giữ nguyên khổ xuất.
  // HM-AI-07: cờ `muot` có hiệu lực ⇒ MỘT mắt `perspective` dưới điểm ảnh (chuyenDongMuot.ts), cùng nhãn ra.
  // Soi phủ kín trên `doDaiNen` (HM-FC-07: đồng hồ nhánh này đã gồm phần giữ; = `doDaiClip` khi không giữ).
  const muot = bienDoi && videoLabel
    ? chuoiChuyenDongMuot({ bienDoi, vao: videoLabel, ra: 'vmotion', rate, fps: request.probe?.video?.fps, doDaiNguon: doDaiNen })
    : null;
  if (muot) {
    chains.push(muot);
    videoLabel = 'vmotion';
  } else if (bienDoi && videoLabel) {
    const dc = bienDoi.duongCong;
    const value = (k: 'x' | 'y' | 'co' | 'xoay' | 'mo', fallback: number) => hangCuaKenh(dc, k) ?? bienDoi[k] ?? fallback;
    /* HM-FC-09: zoom bezier «nảy» vượt mốc ⇒ kẹp về dải của núm [10, 200] — cùng phép `bienDoiTai` kẹp ở
       khung xem; đường không vượt mốc giữ chuỗi từng byte (`kepZoomBezier`). */
    const sizeExpr = kepZoomBezier(bieuThucKenh(dc, 'co', 0, rate), dc);
    const prepare = ['format=rgba'];
    if (sizeExpr) {
      if (!frameWidth || !frameHeight) throw new Error('Read the source dimensions before rendering motion.');
      const peak = Math.min(dinhCuaKenh(dc, 'co', 100), GIOI_HAN_BIEN_DOI.co[1]) / 100;
      const even = (n: number) => Math.max(2, Math.ceil(n / 2) * 2);
      prepare.push(`scale=w='iw*(${sizeExpr})/100':h='ih*(${sizeExpr})/100':eval=frame`,
        `pad=w=${even(frameWidth * peak)}:h=${even(frameHeight * peak)}:x='(ow-iw)/2':y='(oh-ih)/2':color=black@0:eval=frame`);
    } else if (value('co', 100) !== 100) {
      prepare.push(`scale=w='iw*${num(value('co', 100) / 100)}':h='ih*${num(value('co', 100) / 100)}'`);
    }
    const rotation = chuoiXoay({ rotationDeg: value('xoay', 0), duongCong: dc }, 0, rate);
    if (rotation) prepare.push(rotation);
    if (bieuThucKenh(dc, 'mo', 0, rate)) prepare.push(...chuoiDoMoDong(dc?.mo ?? [], 0, doDaiNen, rate));
    else if (value('mo', 1) < 1) prepare.push(`colorchannelmixer=aa=${num(value('mo', 1))}`);
    chains.push(`[${videoLabel}]split=2[motion_src][motion_bg]`,
      '[motion_bg]drawbox=x=0:y=0:w=iw:h=ih:color=black:t=fill[motion_black]',
      `[motion_src]${prepare.join(',')}[motion_picture]`,
      `[motion_black][motion_picture]overlay=x=${truc(dc, 'x', value('x', 50), 'W', 'w', 0, rate)}:y=${truc(dc, 'y', value('y', 50), 'H', 'h', 0, rate)}:shortest=1[vmotion]`);
    videoLabel = 'vmotion';
  }

  /*
   * ══════════════════════════════════════════════════════════════════════════════════════════
   * MẶT NẠ — SAU màu và lớp hiệu chỉnh, TRƯỚC phụ đề/caption/logo
   * ══════════════════════════════════════════════════════════════════════════════════════════
   * SAU MÀU: mặt nạ quyết PIXEL NÀO CỦA CLIP còn lại, phần bị bỏ ra nền đen. Đặt TRƯỚC màu thì
   * `eq=brightness` nâng luôn nền đen ấy lên xám — người dựng kéo phơi sáng và thấy vùng ngoài mặt nạ
   * sáng theo.
   * TRƯỚC PHỤ ĐỀ VÀ LOGO: mặt nạ thuộc về CLIP, còn chữ và logo nằm TRÊN clip. Đặt sau chúng là cắt
   * mất luôn chữ ở vùng ngoài mặt nạ — chữ không ăn màu của hình, và cũng không ăn hình học của hình.
   */
  if (matNa && videoLabel) {
    chains.push(
      ...(matNa.hinh === 'tuDo'
        ? chuoiMatNaTuDo(chiSoAnhMatNa, videoLabel, 'vmatna')
        : chuoiNguoi && vaoNguoi
          ? chuoiMatNaNguoi(chiSoAnhMatNa, videoLabel, 'vmatna', matNa, vaoNguoi.lech, chuoiNguoi.h)
          : chuoiMatNaHinh(matNa, videoLabel, 'vmatna', frameHeight ?? 1920)),
    );
    videoLabel = 'vmatna';
  }

  /*
   * ══════════════════════════════════════════════════════════════════════════════════════════
   * PHỤ ĐỀ SAU MÀU, TRƯỚC CAPTION PNG — vị trí này là một BẤT BIẾN, không phải chỗ trống còn lại
   * ══════════════════════════════════════════════════════════════════════════════════════════
   * SAU `lut3d` — `lut3d` nhuộm MỌI pixel nó nhận. Đặt `ass=` trước nó là nhuộm luôn chữ trắng và
   * viền đen của phụ đề: một LUT ngả ấm cho phụ đề màu kem ở clip này và màu khác ở clip kia, trong
   * khi màu chữ được chọn một lần cho cả băng. Phụ đề là CHỮ, và chữ không được ăn màu của hình.
   *
   * SAU `vidstabtransform` (nó ở trên `lut3d`, nên điều này tự có) — chữ không được rung theo hình.
   *
   * TRƯỚC mọi lớp phủ (caption PNG · logo/ảnh · B-roll — Boss chốt: phụ đề tự động nằm dưới
   * mọi lớp phủ) — hai lý do độc lập:
   *   1. libass tự đặt phụ đề ở ĐÁY khung (`\an` 1·2·3), còn caption/logo đặt được bất kỳ đâu. Khi
   *      chồng nhau thì thứ người dựng KÉO TAY phải nằm TRÊN thứ máy tự đặt — người dựng sửa được cái
   *      mình kéo, không sửa được chỗ libass chọn.
   *   2. `overlay` của caption/logo là chuỗi cuối của nhánh hình và sinh nhãn theo chỉ số; chèn
   *      `ass=` vào GIỮA vòng lặp ấy là thêm một chỗ để lệch nhãn mà không được gì.
   *
   * MỘT MẮT LỌC CHO CẢ BĂNG, KHÔNG PHẢI MỘT `overlay` MỖI DÒNG: đây là cả lý do đường libass tồn
   * tại. 400 dòng thoại qua đường PNG là 400 `-i` và 400 `overlay` trong một filtergraph — chạy chậm
   * hơn hàng chục lần và đụng trần argv.
   */
  if (phuDe && videoLabel) {
    chains.push(`[${videoLabel}]ass=${phuDe.assPath}[vsub]`);
    videoLabel = 'vsub';
  }

  /*
   * ══════════════════════════════════════════════════════════════════════════════════════════
   * BA HỌ LỚP PHỦ, MỘT VÒNG GHÉP THEO THỨ TỰ CHỒNG (HM-FC-01)
   * ══════════════════════════════════════════════════════════════════════════════════════════
   * Ba hàm dưới dựng mắt `overlay` cho MỘT lớp của từng họ; vòng `thuTuGhepLop` ngay sau chúng gọi
   * đúng hàm theo thứ tự mảng `state.overlays` — thứ tự khung xem vẽ. Bản trước có ba vòng `forEach`
   * chạy cố định chữ → ảnh → B-roll: thả B-roll trước rồi gõ chữ là khung xem có chữ, file ra thì
   * B-roll che chữ (đo bằng `check:cut:zorder`). Add-in không mang `thuTu` ⇒ đúng thứ tự họ cũ,
   * argv trùng từng byte. Số hiệu `-i` KHÔNG đổi theo thứ tự chồng (ảnh → caption → B-roll ở trên).
   */
  const ghepChu = (caption: (typeof captions)[number], index: number): void => {
    const inputIndex = 1 + images.length + index;
    const cuaSoTxt = cuaSoGioNguon(caption, rate);

    // The PNG already carries its alpha, its colour and its opacity; `format=rgba` only guarantees
    // the mixer sees that alpha rather than a flattened copy.
    // Độ mờ ĐỘNG nối thêm sau đó — PNG mang độ mờ TĨNH sẵn (rasteriser vẽ vào), nên
    // khi có đường cong thì `colorchannelmixer` nhân THÊM lên trên, không thay thế.
    const moChu = bieuThucKenh(caption.duongCong, 'mo', cuaSoTxt.startSec, rate);
    // Caption CŨNG là một tấm PNG, nên nó cũng không có giờ — cùng ba mắt với ảnh overlay.
    /* Lát HẰNG cũng phải được áp: rasteriser đã vẽ PNG ĐỤC khi caption có mốc (xem
       `resolveClipAddIns`), nên không nối mắt nào ở đây là chữ nung vào hình ở 100 % — chữ định
       làm mờ nền lại che kín mặt người. */
    const hangChu = hangCuaKenh(caption.duongCong, 'mo');
    /* CỠ ĐỘNG (HM-FC-33) đứng SAU `format=rgba` và sau đồng hồ, TRƯỚC độ mờ — cùng thứ tự nhánh ảnh.
       Kênh cỡ vắng ⇒ `coChu.buoc` rỗng, `dong` false ⇒ chuỗi trùng TỪNG BYTE với trước. Nhịp đo trên `doDaiNen`
        (HM-FC-07: footage + phần giữ — bằng `doDaiClip` khi không giữ) như nhánh ảnh. */
    const coChu = chuoiCoChu(caption, cuaSoTxt.startSec, rate);
    const buocChu = [
      ...(moChu || coChu.dong ? chuoiNhipChoAnh(doDaiNen) : []),
      ...coChu.buoc,
      ...(moChu
        ? chuoiDoMoDong(caption.duongCong?.mo ?? [], cuaSoTxt.startSec, cuaSoTxt.endSec, rate)
        : hangChu !== null && hangChu < 1
          ? [`colorchannelmixer=aa=${num(clamp(hangChu, 0, 1))}`]
          : []),
    ];
    chains.push(`[${inputIndex}:v]${['format=rgba', ...buocChu].join(',')}[otxt${index}]`);

    // No `scale`: the caption was rasterised at the output's own resolution, so resizing it here
    // would be the blur the browser was used to avoid. (Ngoại lệ duy nhất: cỡ động HM-FC-33 ở trên
    // — chỉ THU NHỎ một tấm vẽ ở đỉnh, không bao giờ phóng.)
    const next = `vtxt${index}`;
    chains.push(
      `[${videoLabel}][otxt${index}]` +
        `overlay=x=${truc(caption.duongCong, 'x', caption.positionX, 'W', 'w', cuaSoTxt.startSec, rate)}` +
        `:y=${truc(caption.duongCong, 'y', caption.positionY, 'H', 'h', cuaSoTxt.startSec, rate)}` +
        `:${enableExpr(cuaSoTxt)}[${next}]`,
    );
    videoLabel = next;
  };

  const ghepAnh = (image: (typeof images)[number], index: number): void => {
    const inputIndex = 1 + index;
    const cuaSo = cuaSoGioNguon(image, rate);

    const prepare: string[] = [];
    /* CỠ ĐỘNG: `scale` phải đứng SAU `format=rgba` (đo: đặt trước thì khổ đóng băng ở giây 0),
       và phải có đồng hồ trước nó — nên nhánh động dựng theo thứ tự khác hẳn nhánh tĩnh. */
    /* KHÔNG BIẾT KHỔ KHUNG ⇒ KHÔNG có cỡ động, và phải nói ra bằng hành vi chứ không bằng im
       lặng: `scale` tính pixel từ phần trăm, mà phần trăm của một khung chưa đo được thì không
       ra số nào. Rơi về cỡ TĨNH lấy ĐỈNH của đường cong — lớp phủ ít nhất đúng hạng cỡ người
       dựng đã đặt, thay vì lặng lẽ giữ 18 % mặc định. */
    const coDong =
      frameWidth && frameHeight ? bieuThucKenh(image.duongCong, 'co', cuaSo.startSec, rate) : null;
    // Lát HẰNG của kênh cỡ vẫn phải thắng trường tĩnh — cùng luật `hangCuaKenh`.
    const scale = coDong
      ? null
      : overlayScaleFilter(
          { heightPercent: coMocMoc(chuanHoaMoc(image.duongCong?.co)) ? dinhCuaKenh(image.duongCong, 'co', DEFAULT_OVERLAY_HEIGHT_PERCENT) : image.heightPercent, luatCo: image.luatCo, coDong: image.coDong },
          frameWidth,
          frameHeight,
        );
    if (scale) prepare.push(scale);
    // rgba before the mixer, or there is no alpha channel for the opacity to act on — a JPEG has
    // none, and `colorchannelmixer=aa=` on an opaque format silently does nothing.
    prepare.push('format=rgba');
    // XOAY sau `format=rgba` và sau `scale`: sau rgba vì `c=black@0` chỉ để lại nền TRONG SUỐT khi
    // luồng đã có kênh alpha (JPEG chưa có, và bốn góc thừa sẽ ra ĐEN — logo đóng khung đen);
    // sau scale vì xoay ít pixel hơn thì rẻ hơn, và trần bề ngang là luật đo trên ảnh CHƯA
    // xoay, cùng thứ preview kẹp.
    /* MỘT ĐỒNG HỒ, ĐẶT TRƯỚC MỌI MẮT ĐỘNG: `rotate` trên một tấm ẢNH đọc `t` của một luồng MỘT khung
       (PTS 0), nên thiếu đồng hồ đứng trước nó thì góc xoay ĐỘNG giữ nguyên góc của giây 0. B-roll
       không cần khối này (video thật mang PTS của chính nó). */
    const xoayDong = bieuThucKenh(image.duongCong, 'xoay', cuaSo.startSec, rate);
    const moDong = bieuThucKenh(image.duongCong, 'mo', cuaSo.startSec, rate);
    if (xoayDong || moDong || coDong) prepare.push(...chuoiNhipChoAnh(doDaiNen));
    if (coDong && frameWidth && frameHeight) {
      prepare.push(...chuoiCoDong(sanCoDong(coDong, image.duongCong, 1), dinhCuaKenh(image.duongCong, 'co', DEFAULT_OVERLAY_HEIGHT_PERCENT), frameWidth, frameHeight, image));
    }
    const rotate = chuoiXoay(image, cuaSo.startSec, rate);
    if (rotate) prepare.push(rotate);
    if (moDong) {
      prepare.push(...chuoiDoMoDong(image.duongCong?.mo ?? [], cuaSo.startSec, cuaSo.endSec, rate));
    } else {
      // Lát HẰNG ⇒ dùng giá trị CỦA MỐC, không phải trường tĩnh (xem `hangCuaKenh`).
      const opacity = clamp(hangCuaKenh(image.duongCong, 'mo') ?? image.opacity, 0, 1);
      if (opacity < 1) prepare.push(`colorchannelmixer=aa=${num(opacity)}`);
    }

    const maskImage = matNaCuaClip(image.matNa);
    const dungMaskImage = maskImage && (maskImage.hinh !== 'tuDo' || maskLopAnh.has(index));
    const nguonAnh = dungMaskImage ? `imgmask${index}` : `${inputIndex}:v`;
    if (dungMaskImage && maskImage) chains.push(...chuoiMatNaLop(maskImage, `${inputIndex}:v`, nguonAnh, maskLopAnh.get(index)));
    chains.push(`[${nguonAnh}]${prepare.join(',')}[oimg${index}]`);

    const next = `vov${index}`;
    /* HM-FC-11: lớp có chế độ hoà trộn thay ĐÚNG mắt overlay này (cùng x/y/enable) — engine/chuoiHoaTron.ts. */
    const tronAnh = laHoaTron(image.hoaTron) ? image.hoaTron : null;
    if (tronAnh) {
      chains.push(...chuoiGhepHoaTron({
        cheDo: tronAnh, nen: `${videoLabel}`, lop: `oimg${index}`, ra: next, tien: `hti${index}`, enable: enableExpr(cuaSo),
        x: truc(image.duongCong, 'x', image.positionX, 'W', 'w', cuaSo.startSec, rate),
        y: truc(image.duongCong, 'y', image.positionY, 'H', 'h', cuaSo.startSec, rate),
      }));
    } else
    chains.push(
      `[${videoLabel}][oimg${index}]` +
        `overlay=x=${truc(image.duongCong, 'x', image.positionX, 'W', 'w', cuaSo.startSec, rate)}` +
        `:y=${truc(image.duongCong, 'y', image.positionY, 'H', 'h', cuaSo.startSec, rate)}` +
        `:${enableExpr(cuaSo)}[${next}]`,
    );
    videoLabel = next;
  };

  /*
   * ═══ B-ROLL ══════════════════════════════════════════════════════════
   *
   * CÙNG VÒNG với chữ và ảnh (theo thứ tự chồng) và TRƯỚC `normalise`, vì cùng một lẽ với ảnh: hai
   * luật đặt chỗ (18 % chiều cao, trần bề ngang theo đời luật) tính theo khung hình CỦA NGUỒN, nên
   * phải ghép xong rồi mới co cả khung — đảo lại là B-roll trượt chỗ trên mọi clip khác khổ.
   *
   * BỐN MẮT, VÀ MẮT THỨ HAI LÀ MẮT DUY NHẤT ẢNH KHÔNG CÓ:
   *
   *   trim=start=…:end=…        cắt ra đúng dải người dựng muốn, tính theo giờ CỦA FILE B-ROLL
   *   setpts=PTS-STARTPTS+X/TB  dời dải ấy về đúng giây X trên đồng hồ CỦA CLIP NỀN
   *   scale · format=rgba · rotate · colorchannelmixer   y hệt ảnh
   *   overlay=…:enable=…        ghép, và chỉ trong cửa sổ
   *
   * BỎ `setpts` LÀ B-ROLL BIẾN MẤT, KHÔNG PHẢI LỆCH VÀI GIÂY: `trim` giữ nguyên timestamp nguồn,
   * nên một dải cắt từ giây 40 của file B-roll vào một clip nền dài 8 giây có PTS 40…48 — ngoài
   * mọi cửa `enable='between(t,0,8)'`, và `overlay` ghép một dòng đã hết từ lâu. Không exit code
   * nào khác 0; file ra chỉ đơn giản không có B-roll.
   *
   * ═══ B-ROLL KHÔNG BỊ CUỐN THEO TỐC ĐỘ CỦA CLIP NỀN, VÀ ĐÓ LÀ MỘT PHÉP BÙ CÓ CHỦ Ý ═══════
   *
   * Chuỗi này đứng TRƯỚC `setpts=PTS/rate` cuối nhánh hình, nên MẶC ĐỊNH VẬT LÝ là B-roll bị
   * chia PTS y như hình nền: clip 2× thì B-roll cũng 2×. Đó KHÔNG phải nếp của một bàn dựng —
   * ở Premiere/Resolve tốc độ thuộc về CLIP MANG NÓ, không lan sang làn khác. Nên nhánh B-roll
   * NHÂN TRƯỚC `*rate` để phép chia cuối trả nó về đúng 1×.
   *
   * Cái giá của lựa chọn ngược lại không chỉ là «nhìn lạ»: nếu B-roll chạy theo clip thì mép cắt
   * đầu của một đoạn trải qua ba clip KHÁC TỐC ĐỘ là một tích phân tốc độ, mà khung xem trước
   * (canvas, không có ffmpeg) sẽ phải tính lại bằng một công thức thứ hai — đúng khuôn «hai vật
   * cùng mang một sự thật» đã đẻ ra mọi lỗi tái phát của kho này. Với phép bù, cả hai đầu chỉ
   * còn MỘT phép cộng: `giây trong file = sourceInSec + (giây thước − startTime)`.
   *
   * `rate === 1` cho ra đúng chuỗi `setpts=PTS-STARTPTS+X/TB` không có mắt nhân — clip thường
   * không trả một byte nào cho tính năng này.
   */
  const ghepBroll = (broll: (typeof videos)[number], index: number): void => {
    const inputIndex = 1 + images.length + captions.length + index;
    const cuaSo = cuaSoGioNguon(broll, rate);
    const batDau = Math.max(0, cuaSo.startSec);
    // Bao nhiêu giây TRÊN ĐỒNG HỒ NỀN cửa sổ này chiếm…
    const daiNen = Math.max(0, cuaSo.endSec - batDau);
    // …và bao nhiêu giây NỘI DUNG B-roll bị ăn. Hai số này chỉ bằng nhau khi clip chạy 1×; phép
    // chia `rate` ở đây là vế còn lại của phép nhân `*rate` trong `setpts` ngay dưới.
    const tocBroll = kepTocDo(broll.tocDo?.rate ?? 1);
    const daiNoiDung = (daiNen / rate) * tocBroll;
    // Một cửa sổ dài 0 giây không dựng mắt nào được: `trim` với end = start cho ra dòng rỗng và
    // `overlay` treo chờ một khung không bao giờ tới. `-i` vẫn đã được nạp ở trên nên chỉ số của
    // các B-roll sau nó không xê dịch.
    if (daiNen <= 0) return;
    const doc = Math.max(0, soHopLe(broll.sourceInSec, 0));

    const prepare: string[] = [
      `trim=start=${num(doc)}:end=${num(doc + daiNoiDung)}`,
      Math.abs(rate / tocBroll - 1) > 1e-6
        ? `setpts=(PTS-STARTPTS)*${num(rate / tocBroll)}+${num(batDau)}/TB`
        : `setpts=PTS-STARTPTS+${num(batDau)}/TB`,
    ];
    /* KHÔNG BIẾT KHỔ KHUNG ⇒ KHÔNG có cỡ động, và phải nói ra bằng hành vi chứ không bằng im
       lặng: `scale` tính pixel từ phần trăm, mà phần trăm của một khung chưa đo được thì không
       ra số nào. Rơi về cỡ TĨNH lấy ĐỈNH của đường cong — lớp phủ ít nhất đúng hạng cỡ người
       dựng đã đặt, thay vì lặng lẽ giữ 18 % mặc định. */
    const coDongBr =
      frameWidth && frameHeight ? bieuThucKenh(broll.duongCong, 'co', cuaSo.startSec, rate) : null;
    const scaleBr = coDongBr
      ? null
      : overlayScaleFilter(
          { heightPercent: coMocMoc(chuanHoaMoc(broll.duongCong?.co)) ? dinhCuaKenh(broll.duongCong, 'co', DEFAULT_OVERLAY_HEIGHT_PERCENT) : broll.heightPercent, luatCo: broll.luatCo, coDong: broll.coDong },
          frameWidth,
          frameHeight,
        );
    if (scaleBr) prepare.push(scaleBr);
    prepare.push('format=rgba');
    // B-roll là video thật — nó đã có đồng hồ, nên không cần `chuoiNhipChoAnh`.
    if (coDongBr && frameWidth && frameHeight) {
      prepare.push(...chuoiCoDong(sanCoDong(coDongBr, broll.duongCong, 1), dinhCuaKenh(broll.duongCong, 'co', DEFAULT_OVERLAY_HEIGHT_PERCENT), frameWidth, frameHeight, broll));
    }
    const rotate = chuoiXoay(broll, cuaSo.startSec, rate);
    if (rotate) prepare.push(rotate);
    const moDong = bieuThucKenh(broll.duongCong, 'mo', cuaSo.startSec, rate);
    if (moDong) prepare.push(...chuoiDoMoDong(broll.duongCong?.mo ?? [], cuaSo.startSec, cuaSo.endSec, rate));
    else {
      // Lát HẰNG ⇒ dùng giá trị CỦA MỐC, không phải trường tĩnh (xem `hangCuaKenh`).
      const opacity = clamp(hangCuaKenh(broll.duongCong, 'mo') ?? broll.opacity, 0, 1);
      if (opacity < 1) prepare.push(`colorchannelmixer=aa=${num(opacity)}`);
    }

    const lutBroll = lutDungDuoc(broll.lut);
    let nguonBroll = `${inputIndex}:v`;
    if (lutBroll) {
      const daMau = `brlut${index}`;
      chains.push(...chuoiLut(lutBroll, nguonBroll, daMau));
      nguonBroll = daMau;
    }
    const maskBroll = matNaCuaClip(broll.matNa);
    if (maskBroll && (maskBroll.hinh !== 'tuDo' || maskLopBroll.has(index))) {
      const masked = `brmask${index}`;
      chains.push(...chuoiMatNaLop(maskBroll, nguonBroll, masked, maskLopBroll.get(index)));
      nguonBroll = masked;
    }
    chains.push(`[${nguonBroll}]${prepare.join(',')}[obr${index}]`);

    const next = `vbr${index}`;
    const tronBroll = laHoaTron(broll.hoaTron) ? broll.hoaTron : null;
    if (tronBroll) {
      chains.push(...chuoiGhepHoaTron({
        cheDo: tronBroll, nen: `${videoLabel}`, lop: `obr${index}`, ra: next, tien: `htb${index}`, enable: enableExpr(cuaSo),
        x: truc(broll.duongCong, 'x', broll.positionX, 'W', 'w', cuaSo.startSec, rate),
        y: truc(broll.duongCong, 'y', broll.positionY, 'H', 'h', cuaSo.startSec, rate),
      }));
    } else
    chains.push(
      `[${videoLabel}][obr${index}]` +
        `overlay=x=${truc(broll.duongCong, 'x', broll.positionX, 'W', 'w', cuaSo.startSec, rate)}` +
        `:y=${truc(broll.duongCong, 'y', broll.positionY, 'H', 'h', cuaSo.startSec, rate)}` +
        `:${enableExpr(cuaSo)}[${next}]`,
    );
    videoLabel = next;
  };

  for (const buoc of thuTuGhepLop(captions, images, videos)) {
    if (buoc.ho === 'text') ghepChu(captions[buoc.i], buoc.i);
    else if (buoc.ho === 'image') ghepAnh(images[buoc.i], buoc.i);
    else ghepBroll(videos[buoc.i], buoc.i);
  }

  /*
   * CROSS-SOURCE MERGE NORMALISATION MUST BE LAST.
   *
   * Captions and overlays are authored as percentages of each source frame. Compositing them first
   * and scaling the finished frame preserves that visual contract. The four operations below make
   * every staged piece agree on coded size, sample aspect ratio and time base before concat-copy.
   * Letterboxing is deliberate: stretching a portrait source into landscape would technically join
   * but visibly distort the footage.
   */
  /* BẢN DỌC 9:16 (HM-AI-22) — ngay TRƯỚC chuẩn hoá: vẫn là hình học cuối trên giờ nguồn (`t` của
     quỹ đạo là giây nguồn từ đầu clip, đứng trước `setpts=PTS/rate`). Lý do vị trí ở engine/banDoc.ts.
     GIỮ KHUNG ĐẦU (HM-FC-07): `tpad` đã chèn `giuDau × rate` giây ĐỒNG HỒ NGUỒN trước footage, mà
     quỹ đạo lấy mẫu trên footage (`stagePlanBanDoc`: đoạn [start, end]) ⇒ dời mọi mốc chừng ấy, cùng hệ mọi cửa
     sổ khác của nhánh này. Trước mốc đầu biểu thức giữ mốc đầu (= khung đứng), sau mốc cuối giữ mốc cuối (= phần
     giữ cuối) — không cần mốc thêm. Không giữ đầu ⇒ mảng nguyên văn, argv không nhích một byte. Thiếu phép dời:
     giữ đầu 2 s ở 1× thì cửa sổ đã chạy hết quỹ đạo trong lúc khung còn đứng và đứng ở mốc CUỐI suốt phần footage. */
  if (banDoc && videoLabel) {
    const quyDaoDoc = giuDau > 0 && addIns.quyDaoDoc?.length
      ? addIns.quyDaoDoc.map((moc) => ({ ...moc, tSec: moc.tSec + giuDau * rate }))
      : addIns.quyDaoDoc;
    const doc = chuoiBanDoc(
      request.settings.banDoc,
      videoLabel,
      'vdoc',
      frameWidth,
      frameHeight,
      quyDaoDoc,
      'bd',
      request.settings.encoder === 'prores' ? 'yuv422p10' : 'yuv420',
    );
    if (doc) {
      chains.push(...doc);
      videoLabel = 'vdoc';
    }
  }

  if (normaliseHinh && videoLabel) {
    const width = Math.max(2, Math.round(normaliseHinh.width / 2) * 2);
    const height = Math.max(2, Math.round(normaliseHinh.height / 2) * 2);
    const fps = clamp(normaliseHinh.fps, 1, 240);
    /* NỀN MỜ (HM-FC-14 · HM-AI-29) THAY viền đen, ĐÚNG CHỖ NÀY — vẫn là mắt hình học cuối,
       vì lý do ở khối chú thích trên áp y nguyên cho phần trống. Ảnh chính co bằng CÙNG phép của
       viền đen (engine/nenMo.ts), nên cờ tắt ⇒ chuỗi dưới trùng từng byte bản trước. */
    if (normaliseHinh.nenMo) {
      /* ProRes ghi 4:2:2 10-bit: ghép ở `yuv422p10` để ảnh chính không bị ép qua 4:2:0 8-bit — thứ
         đường viền đen (pad giữ khổ gốc tới encoder) không làm. H.264/HEVC ra 4:2:0 nên ghép 420. */
      const ghep = request.settings.encoder === 'prores' ? 'yuv422p10' : 'yuv420';
      chains.push(...chuoiNenMo(videoLabel, 'nm_ra', width, height, 'nm', ghep));
      chains.push(`[nm_ra]setsar=1,fps=${num(fps)}[vnorm]`);
    } else {
      chains.push(`[${videoLabel}]${chuoiVienDen(width, height)},setsar=1,fps=${num(fps)}[vnorm]`);
    }
    videoLabel = 'vnorm';
  }

  /* Retime hình ở MẮT CUỐI — sau mọi mắt theo giờ nguồn. Encoder CFR tự bỏ/lặp khung theo
     timestamp mới; tiếng đã retime riêng ở `sourceAudioSteps`. */
  if (coTocDo && !duong && videoLabel) {
    chains.push(`[${videoLabel}]setpts=PTS/${num(rate)}[vspeed]`);
    videoLabel = 'vspeed';
  }

  /*
   * FADE HÌNH ĐỨNG CUỐI CÙNG — sau chữ, sau logo, sau cả chuẩn hoá khổ.
   *
   * Dip-to-black là «cả khung tối dần», và cả khung gồm chữ + logo đã đặt lên: đặt `fade` trước
   * vòng overlay là hình tối mà logo studio vẫn sáng trên nền đen — nhìn ra ngay. Sau `normalise`
   * vì `fade` không đổi hình học (chuẩn hoá vẫn là mắt hình học cuối), còn `st` đo trên đồng hồ
   * clip mà `setpts` đã ghim, cùng số `-t` phía trên — `fps=` của chuẩn hoá không xê dịch nó.
   */
  if (moHinh && videoLabel) {
    const buoc: string[] = [];
    /* GIỜ RA, không phải giờ nguồn: mắt này nối SAU `[vspeed]` — tức sau `setpts=PTS/rate` — nên `t`
       của nó đã là giây của FILE RA. Nhân `rate` ở đây là clip 0,5× fade-ra 2 s ĐEN từ giây 10 tới hết
       20 s. `moHinhDungDuoc` kẹp theo `doDaiRa` và bảng thuộc tính kẹp theo độ dài trên thước — cả ba
       cùng hiểu fade là giây RA. Ở 1× hai hệ cho cùng con số. */
    if (moHinh.vao > 0) buoc.push(`fade=t=in:st=0:d=${num(moHinh.vao)}`);
    if (moHinh.ra > 0) buoc.push(`fade=t=out:st=${num(doDaiTong - moHinh.ra)}:d=${num(moHinh.ra)}`);
    chains.push(`[${videoLabel}]${buoc.join(',')}[vfade]`);
    videoLabel = 'vfade';
  }

  /*
   * HẠ KHỔ ĐỨNG CUỐI CÙNG CỦA NHÁNH HÌNH — sau chữ, sau logo, sau chuẩn hoá, sau
   * tốc độ, sau fade. Hai lý do, mỗi lý do một mình đã đủ:
   *
   *  1. LOGO KHÔNG ĐƯỢC LẤY MẪU LẠI HAI LẦN. Thu nhỏ khung TRƯỚC vòng overlay là: logo được
   *     `scale` một lần để vừa 18 % chiều cao khung GỐC, rồi cả khung (kèm logo) bị thu nhỏ lần
   *     nữa — hai lượt nội suy trên đúng cái vật có nét sắc nhất trong khung. Caption còn tệ hơn:
   *     nó là PNG app vẽ ở đúng khổ nguồn, thu nhỏ sau khi nung là chữ nhoè.
   *  2. MỌI MẮT THEO PHẦN TRĂM KHUNG PHẢI ĐỌC CÙNG MỘT KHUNG. `overlayScaleFilter`, `chuoiMinDa`,
   *     `chuoiMatNaHinh` đều lấy cỡ theo `probe` (khổ NGUỒN). Chen `scale` vào giữa là nửa chuỗi tính
   *     theo khổ nguồn còn nửa kia nhận khổ đã hạ — mặt nạ lệch chỗ, mịn da sai bán kính.
   *
   * Đứng SAU `fade` cũng là cố ý và rẻ hơn: fade làm việc trên khung nhỏ hơn.
   */
  if (khoHinhRa && videoLabel) {
    /* KHÔNG kèm `setsar=1`, cố ý: `scale` tự sửa SAR để GIỮ tỉ lệ hiển thị, nên nguồn anamorphic
       (DV 720×480 SAR 8:9, ống anamorphic 2×) vẫn ra đúng hình. Với nguồn pixel vuông `scale` một mình
       đã ra SAR 1:1, nên ghim `setsar=1` không mua thêm gì mà lại bóp nguồn anamorphic về pixel vuông. */
    chains.push(`[${videoLabel}]${khoHinhRa}[vkho]`);
    videoLabel = 'vkho';
  }

  // ── Sound ──────────────────────────────────────────────────────────────────
  // A filter graph is only built when music is actually mixed in. `-map 0:a:0?` is optional and
  // therefore safe on a silent source; `[0:a]` in a graph is not — it aborts the render. So the
  // plain map is kept for every case that does not need mixing.
  const maps: string[] = ['-map', videoLabel ? `[${videoLabel}]` : '0:v:0'];
  let kenhVom: number | undefined;

  /* TIẾNG CỦA B-ROLL (HM-FC-27) — nhánh `[N:a]` của CHÍNH `-i` B-roll đã nạp ở trên (không `-i` mới,
     chỉ số không nhích), vào CÙNG `amix normalize=0` với nhạc. Hai cửa: `tiengBrollDungDuoc` (bật tiếng VÀ
     lượt dọn sân đã thấy luồng tiếng — `[N:a]` vào file câm là ffmpeg chết cả clip) và cửa sổ dài > 0 (cùng
     cửa `ghepBroll`). Nhóm gộp đã quyết «không tiếng» (`withAudio` false) ⇒ không nhánh nào: một mảnh đẻ
     luồng tiếng giữa nhóm câm là concat lệch bố cục luồng. Không lớp nào qua cửa ⇒ nhánh cũ nguyên văn. */
  const tiengBroll =
    normalise && !normalise.withAudio
      ? []
      : videos.flatMap((broll, index) =>
          tiengBrollDungDuoc(broll) && broll.endSec - Math.max(0, broll.startSec) > 0 ? [{ broll, index }] : [],
        );

  if (music.length === 0 && tiengBroll.length === 0) {
    if (normalise?.withAudio) {
      if (sourceHasAudio && !addIns.muteSource) {
        chains.push(`[0:a]${sourceAudioSteps(addIns, doDaiRa).join(',')}[asrc]`);
        maps.push('-map', '[asrc]');
      } else {
        // A silent piece still needs an audio stream when another member has one. Without this,
        // concat changes stream layout at the join and later audio either disappears or drifts.
        const inputIndex = SO_INPUT_DA_DUNG;
        extraInputs.push(
          '-f',
          'lavfi',
          '-t',
          toFFmpegTime(Math.max(0.001, doDaiTong)),
          '-i',
          'anullsrc=channel_layout=stereo:sample_rate=48000',
        );
        chains.push(`[${inputIndex}:a]asetpts=PTS-STARTPTS,${AUDIO_MIX_FORMAT}[asilence]`);
        maps.push('-map', '[asilence]');
      }
    } else if (normalise && !normalise.withAudio) maps.push('-an');
    else if (addIns.muteSource) maps.push('-an');
    else if (hieuUngTieng) {
      // Không nhạc, chỉ hiệu ứng tiếng gốc: một nhánh, một nhãn, không `amix`. `amix` với MỘT
      // nguồn là một phép cộng thừa và một chỗ để `normalize` cãi nhau với chính nó.
      // F2: nguồn vòm GIỮ bố cục ở đây (một đầu vào, mắt theo từng kênh) — `kenhVomGiuDuoc`.
      kenhVom = kenhVomGiuDuoc(addIns, request.probe, normalise, request.settings.haStereo);
      chains.push(`[0:a]${sourceAudioSteps(addIns, doDaiRa, kenhVom !== undefined).join(',')}[asrc]`);
      maps.push('-map', '[asrc]');
    } else maps.push('-map', '0:a:0?');
  } else {
    const keepSource = sourceHasAudio && !addIns.muteSource;
    const labels: string[] = [];

    if (keepSource) {
      chains.push(`[0:a]${sourceAudioSteps(addIns, doDaiRa).join(',')}[asrc]`);
      labels.push('asrc');
    }

    /* NỀN IM cho mảnh CÂM của nhóm gộp có tiếng mà chỉ mang tiếng B-roll (HM-FC-27): tiếng B-roll chỉ phủ
       cửa sổ của nó, mà mảnh nhóm gộp phải có luồng tiếng dài ĐỦ mảnh (cùng lẽ `asilence` ở nhánh trên) —
       thiếu là concat trôi tiếng từ mối nối. Chỉ khi không nhạc: nhánh nhạc giữ đúng argv cũ. */
    const nenIm = !keepSource && !!normalise?.withAudio && music.length === 0;
    if (nenIm) {
      extraInputs.push(
        '-f',
        'lavfi',
        '-t',
        toFFmpegTime(Math.max(0.001, doDaiTong)),
        '-i',
        'anullsrc=channel_layout=stereo:sample_rate=48000',
      );
      chains.push(`[${SO_INPUT_DA_DUNG}:a]asetpts=PTS-STARTPTS,${AUDIO_MIX_FORMAT}[asilence]`);
      labels.push('asilence');
    }

    music.forEach((track, index) => {
      // After the images, the caption PNGs and the B-roll, matching the order they were appended
      // above. `SO_INPUT_DA_DUNG` là phép đếm ấy, không phải một bản chép thứ hai của nó.
      const inputIndex = SO_INPUT_DA_DUNG + index;
      extraInputs.push('-i', track.path);
      chains.push(`[${inputIndex}:a]${musicSteps(track).join(',')}[amus${index}]`);
      labels.push(`amus${index}`);
    });

    // Tiếng B-roll đi SAU nhạc: clip có nhạc mà chưa bật tiếng B-roll giữ nguyên thứ tự nhãn `amix`.
    tiengBroll.forEach(({ broll, index }) => {
      chains.push(`[${1 + images.length + captions.length + index}:a]${tiengBrollSteps(broll).join(',')}[abr${index}]`);
      labels.push(`abr${index}`);
    });

    if (labels.length === 1) {
      maps.push('-map', `[${labels[0]}]`);
    } else {
      // `normalize=0`: amix divides by the number of inputs by default, so adding a quiet music bed
      // would halve the clip's own dialogue. `duration=first` follows the source audio when it is
      // present so a long music file cannot stretch the clip.
      chains.push(
        `${labels.map((label) => `[${label}]`).join('')}` +
          `amix=inputs=${labels.length}:duration=${keepSource || nenIm ? 'first' : 'longest'}` +
          `:dropout_transition=0:normalize=0[amix]`,
      );
      maps.push('-map', '[amix]');
    }
  }

  return { extraInputs, filterComplex: chains.join(';'), maps, kenhVom };
}

/**
 * CHUỖI LỌC CỦA NHÁNH TIẾNG GỐC — MỘT phép dựng, không nhiều bản chép tay.
 *
 * Nhiều người gọi cùng dùng nó trên MỘT lô: nhánh trộn nhạc của `planAddIns` (từng mảnh), lượt nghe
 * thử `buildNgheThuArgs` và lượt trộn bed cuối `buildBedMixArgs` (file đã nối). Thêm một mắt lọc vào
 * một bản chép mà quên bản kia là hai nửa của cùng một băng nghe khác nhau, và KHÔNG một exit code
 * nào khác 0. Cùng lẽ với `musicSteps`.
 *
 * THAM SỐ BẮT BUỘC, KHÔNG CÓ MẶC ĐỊNH — cố ý. Một người gọi mới quên truyền hiệu ứng thì `tsc` đỏ
 * ngay tại chỗ quên, thay vì lặng lẽ dựng một chuỗi «sạch» và giao một file còn nguyên tiếng ồn.
 * `undefined` là câu trả lời HỢP LỆ và phải viết ra tay (xem lời gọi trong `buildBedMixArgs`), chính
 * vì thế nó không được là mặc định.
 *
 * THỨ TỰ MẮT LỌC (KHÔNG ĐƯỢC ĐẢO):
 *
 *     asetpts → [tốc độ] → [khử ồn: aresample → apad → afftdn → atrim → asetpts] → afade vào → volume → afade ra → [giữ khung: atrim → apad → adelay]
 *             → aformat → amix (trộn nhạc) → loudnorm (lượt cuối)
 *
 * `afade`/`volume` đứng SAU `afftdn` — khử ồn phải thấy tín hiệu ở mức gốc; một dải đã fade về câm
 * là «sàn ồn» giả cho `afftdn` đo nhầm. `afade ra` đứng NGAY TRƯỚC `aformat`, để `st` của nó đo trên
 * đúng đồng hồ clip mà `asetpts` đã ghim. `lengthSec` bắt buộc vì `afade=t=out` không tự biết clip
 * dài bao nhiêu.
 *
 * `AUDIO_MIX_FORMAT` luôn đứng CUỐI: nó là lời hứa với `amix` về khổ mẫu, và một mắt lọc đặt sau nó
 * có thể trả về khổ khác. `asetpts` luôn đứng ĐẦU: nó ghim đồng hồ của đồ thị vào khung đầu của clip,
 * và mọi mắt lọc sau đó đo thời gian theo đồng hồ ấy.
 */
function sourceAudioSteps(fx: SourceAudioFx | undefined, lengthSec: number, giuBoCuc = false): string[] {
  const steps = ['asetpts=PTS-STARTPTS'];
  // Retime tiếng NGAY SAU asetpts — mọi mắt sau đọc giờ RA (`lengthSec` là độ dài ra).
  if (fx?.tocDo && !laTocDoThuong(fx.tocDo)) {
    /* HM-FC-08: ĐƯỜNG tốc độ ⇒ một `atempo` chạy liền đổi tempo theo lệnh (`chuoiAtempoDuong`), vẫn là chuỗi
       tuyến tính nên mọi mắt sau (khử ồn, fade, giữ khung, khổ mẫu) đứng y chỗ cũ. Đoạn nguồn S = độ dài RA ×
       tốc độ trung bình — `lengthSec` là `doDaiRa` ở mọi lời gọi của `planAddIns`. */
    if (fx.tocDo.duong) steps.push(...chuoiAtempoDuong(fx.tocDo.duong, lengthSec * tbDuong(fx.tocDo.duong)));
    else steps.push(...(fx.tocDo.giuCaoDo === false ? chuoiDoiCaoDo(fx.tocDo.rate) : chuoiAtempo(fx.tocDo.rate)));
  }

  // Khử ồn + bù trễ của chính nó (TAY-A22) — xem `chuoiKhuOnTiengGoc`.
  if (fx?.khuOn && THAM_SO_KHU_ON[fx.khuOn]) steps.push(...chuoiKhuOnTiengGoc(fx.khuOn));

  // Kẹp vào độ dài clip, và fade ra kẹp vào phần CÒN LẠI sau fade vào: hai dốc chồng nhau là bed
  // không bao giờ lên hết tiếng — cùng bẫy `fitFadePair` (Timeline) đã bịt cho nhạc nền.
  const dai = Number.isFinite(lengthSec) ? Math.max(0, lengthSec) : 0;
  const fadeIn = clamp(soHopLe(fx?.fadeInSec, 0), 0, dai);
  const fadeOut = clamp(soHopLe(fx?.fadeOutSec, 0), 0, Math.max(0, dai - fadeIn));
  const volume = clamp(soHopLe(fx?.volume, 1), 0, 2);

  if (fadeIn > 0) steps.push(`afade=t=in:st=0:d=${num(fadeIn)}`);
  if (volume !== 1) steps.push(`volume=${num(volume)}`);
  if (fadeOut > 0) steps.push(`afade=t=out:st=${num(dai - fadeOut)}:d=${num(fadeOut)}`);

  /* GIỮ KHUNG (HM-FC-07) — phần giữ IM TIẾNG, đứng SAU mọi mắt theo giờ tiếng (fade/âm lượng
     tác động lên TIẾNG, không lên phần im) và TRƯỚC `AUDIO_MIX_FORMAT` (lời hứa khổ mẫu vẫn là mắt cuối).
     `atrim=end` là BẮT BUỘC trước `apad`: `-t` là tuỳ chọn ĐẦU RA nên luồng vào chạy tiếp quá `endTime`
     — thiếu nó thì `apad` không bao giờ gặp EOF và đuôi giữ phát tiếp tiếng của phần đã cắt bỏ.
     `adelay` ms NGUYÊN (`chuanGiuKhung` làm tròn tới ms). Vắng ⇒ không mắt nào — argv y hệt. */
  const giu = chuanGiuKhung(fx?.giuKhung);
  if (giu?.cuoi) steps.push(`atrim=end=${num(dai)}`, `apad=pad_dur=${num(giu.cuoi)}`);
  /* `asetpts=N/SR/TB` SAU `adelay` (W03, đo 24/09): `adelay` của sidecar 8.1.2 có lúc phát các khung im mang pts
     NOPTS (tuỳ điểm cắt — nguồn đồng hồ màu cắt ở 1 s dựng lại được) ⇒ AAC/mp4 gộp phần im vào một gói dài và mọi bộ
     đọc liền mẫu (acrossfade/amix của nhóm gộp) nghe tiếng từ 0 — hình giữ 0,5 s mà tiếng sớm 0,5 s. Đánh lại pts
     theo SỐ MẪU là đúng cả khi `adelay` lành. Chỉ clip giữ ĐẦU; clip khác argv không nhích. Gate `check:cut:giukhung`. */
  if (giu?.dau) steps.push(`adelay=${Math.round(giu.dau * 1000)}:all=1`, 'asetpts=N/SR/TB');

  // `giuBoCuc` (F2): chỉ nhánh không trộn của `planAddIns` bật, khi `kenhVomGiuDuoc` nói nguồn vòm giữ được.
  steps.push(giuBoCuc ? AUDIO_GIU_BO_CUC : AUDIO_MIX_FORMAT);
  return steps;
}

/** Số thật hay giá trị mặc định — `null`, `undefined`, `NaN` đều là «không đặt». */
function soHopLe(value: number | null | undefined, macDinh: number): number {
  return value !== undefined && value !== null && Number.isFinite(value) ? value : macDinh;
}

/**
 * Tiếng gốc có mắt lọc nào không (fade vào/ra > 0 hay âm lượng ≠ 1) — KHÔNG hỏi khử ồn, và không
 * hỏi tắt tiếng / probe (người gọi hỏi). Cùng ngưỡng với `sourceAudioSteps`: nó nói «có» đúng khi
 * hàm kia dựng ít nhất một mắt lọc.
 */
export function coHieuUngTiengGoc(fx: SourceAudioFx | null | undefined): boolean {
  if (!fx) return false;
  return (
    !!fx.khuOn ||
    !laTocDoThuong(fx.tocDo) ||
    coGiuKhung(fx) ||
    soHopLe(fx.fadeInSec, 0) > 0 ||
    soHopLe(fx.fadeOutSec, 0) > 0 ||
    soHopLe(fx.volume, 1) !== 1
  );
}

/**
 * CÒN GÌ ĐỂ NUNG KHÔNG — MỘT câu trả lời cho «add-ins này có ép clip nén lại không».
 *
 * Mọi nơi cần câu ấy (`mediaExportService.ts` sau mỗi lượt dọn sân, `nhomGop.ts`, các bàn đo) hỏi
 * hàm này chứ không viết tay: một bản chép thiếu một hiệu ứng thì mảnh chỉ có hiệu ứng ấy không bị
 * `mustPrecise` ép, trong khi `buildCutArgs` vẫn nén lại nó ⇒ trộn mảnh copy với mảnh precise trong
 * một danh sách concat.
 *
 * THÊM HIỆU ỨNG MỚI LÀ THÊM MỘT DÒNG Ở ĐÂY. Thiếu dòng thì một lượt dọn sân hỏng (vd. `.cube` hỏng)
 * đưa `addIns` về `null` và clip về `copy` — mất luôn hiệu ứng ấy, trong khi câu báo trên màn hình
 * không hề nhắc tới nó.
 *
 * `muteSource` KHÔNG tính: `-an` không cần mắt lọc, clip câm vẫn copy ở tốc độ đĩa. Người gọi cần
 * «còn gì đáng giữ trong addIns» thì hỏi thêm `|| a.muteSource`.
 * `quyDaoDoc` (HM-AI-22) KHÔNG tính: chỉ là dữ liệu cho mắt `crop` khi LÔ chọn bản dọc — bản dọc tự ép nén lại
 * qua `epNenLai`, một mình quỹ đạo không dựng mắt nào (xem chú thích trường ở engine/types.ts).
 *
 * Trả lời ở mức KẾ HOẠCH (LUT chưa có `cubePath` vẫn là «có»); câu «ffmpeg có thật sự dựng được
 * không» là của `planAddIns`, nơi cầm probe.
 */
export function conGiDeNung(a: ClipAddIns | null | undefined): boolean {
  if (!a) return false;
  return (
    !!a.chinhMau ||
    !!a.minDa ||
    (a.text?.length ?? 0) > 0 ||
    (a.images?.length ?? 0) > 0 ||
    (a.videos?.length ?? 0) > 0 ||
    (a.music?.length ?? 0) > 0 ||
    (a.dieuChinh?.length ?? 0) > 0 ||
    !!a.matNa ||
    dauBienDoi(a.bienDoi) !== '' ||
    !!a.lut ||
    !!a.chongRung ||
    !!a.phuDe ||
    (a.hieuUng?.length ?? 0) > 0 ||
    !!a.daiMau ||
    coMoHinh(a.moHinh) ||
    /* Giữ khung (HM-FC-07): cùng phép `coGiuKhung` (đầu hoặc cuối > 0 sau chuẩn hoá), viết qua trường để
       phép kiến trúc của `check:cut:dieuchinh` (khối G) thấy `giuKhung` được đếm. */
    !!chuanGiuKhung(a.giuKhung) ||
    coHieuUngTiengGoc(a)
  );
}

/** Fade hình có mắt lọc nào không (vào hoặc ra > 0) — cùng ngưỡng với `moHinhDungDuoc`. */
export function coMoHinh(moHinh: MoHinh | null | undefined): boolean {
  if (!moHinh) return false;
  return soHopLe(moHinh.vaoSec, 0) > 0 || soHopLe(moHinh.raSec, 0) > 0;
}

/**
 * Fade hình đã KẸP vào độ dài clip, hoặc `null` khi không có gì để dựng. Fade ra kẹp vào phần
 * còn lại sau fade vào — hai dốc chồng nhau là khung không bao giờ sáng hết, và `fade=t=out` với
 * `st` âm là ffmpeg nuốt im lặng rồi cho ra một clip đen gần hết (cùng bẫy `afade`).
 */
function moHinhDungDuoc(moHinh: MoHinh | null | undefined, lengthSec: number): { vao: number; ra: number } | null {
  if (!coMoHinh(moHinh)) return null;
  const dai = Number.isFinite(lengthSec) ? Math.max(0, lengthSec) : 0;
  const vao = clamp(soHopLe(moHinh?.vaoSec, 0), 0, dai);
  const ra = clamp(soHopLe(moHinh?.raSec, 0), 0, Math.max(0, dai - vao));
  if (vao <= 0 && ra <= 0) return null;
  return { vao, ra };
}

/**
 * MẮT LỌC `xfade` CỦA MỘT CHUYỂN CẢNH — MỘT chỗ cho mối nối thật (`buildXfadeArgs`) và ô xem mẫu
 * (`engine/oMauChuyenCanh.ts`, HM-FC-13). Ô mẫu chỉ đáng tin khi nó đi qua đúng chuỗi này: dựng
 * `xfade=` lần thứ hai ở chỗ khác là để hai đường trôi nhau mà không ai thấy.
 */
export function matXfade(kieu: KieuXfade, d: number, offset: number): string {
  return `xfade=transition=${kieu}:duration=${num(d)}:offset=${num(offset)}`;
}

/**
 * CHUỖI LỌC CỦA MỘT MỐI NỐI, từ hai nhãn vào tới nhãn ra — MỘT hàm cho `buildXfadeArgs` và ô xem mẫu.
 * Kiểu `xfade` ⇒ đúng một mắt `matXfade` (chuỗi trùng từng byte bản trước HM-FC-13 lát B); hai kiểu
 * riêng của SKY («tim», «loesang») ⇒ đồ thị cửa sổ ở `engine/chuyenCanhRieng.ts`, cùng hợp đồng thời gian
 * (dài lenA + lenB − d). `khung` = khổ + fps mà cả hai đầu vào đã được chuẩn hoá về.
 */
export function chuoiChuyenCanh(
  vaoA: string,
  vaoB: string,
  ra: string,
  kieu: KieuChuyenCanh,
  d: number,
  offset: number,
  khung: KhungNoi,
): string[] {
  if (laKieuRieng(kieu)) {
    return chuoiChuyenCanhRieng(kieu, vaoA, vaoB, ra, d, offset, { ...khung, fps: clamp(khung.fps, 1, 240) }, { num });
  }
  return [`[${vaoA}][${vaoB}]${matXfade(kieu, d, offset)}[${ra}]`];
}

/**
 * MỘT MỐI NỐI xfade/acrossfade giữa hai mảnh ĐÃ CẮT của một nhóm gộp. Hai đầu vào phải cùng
 * khổ/fps/timebase và cùng khổ mẫu tiếng — `duToanNhomGop` bảo đảm bằng cách ép cả nhóm `precise`
 * + `normaliseForConcat` khi có bất kỳ chuyển cảnh nào.
 *
 * `offset = lenA − d`: xfade bắt đầu chồng ở giây ấy của A, nên file ra dài `lenA + lenB − d`.
 * `d` do người gọi đã kẹp (≤ min(lenA, lenB)). Không tiếng ở cả hai bên ⇒ không `acrossfade`,
 * `-an`; một bên thiếu tiếng thì `duToanNhomGop` đã bù `anullsrc` ở lượt cắt mảnh
 * (`normaliseForConcat.withAudio`), nên tới đây hai bên luôn cùng tình trạng.
 *
 * Đường file vào filtergraph KHÔNG có ở đây — hai mảnh đi qua `-i`, filter chỉ gọi `[0:v]`/`[1:v]`,
 * nên tên mảnh (sân tạm, `[A-Za-z0-9_-]`) không cần thoát ở lớp nào.
 */
export function buildXfadeArgs(request: {
  a: string;
  b: string;
  kieu: KieuChuyenCanh;
  d: number;
  lenA: number;
  outputPath: string;
  withAudio: boolean;
  settings: RenderSettings;
  hwEncoder?: HwEncoder | null;
  /** Profile nhóm — cùng `-r` mà các mảnh đã nhận, để mối nối không đổi fps giữa chừng. */
  normalise: ConcatNormalisation;
}): string[] {
  const d = Math.max(0.01, request.d);
  const offset = Math.max(0, request.lenA - d);
  const chains = chuoiChuyenCanh('0:v', '1:v', 'v', request.kieu, d, offset, {
    rong: request.normalise.width,
    cao: request.normalise.height,
    fps: request.normalise.fps,
  });
  const maps = ['-map', '[v]'];
  if (request.withAudio) {
    chains.push(`[0:a][1:a]acrossfade=d=${num(d)}[a]`);
    maps.push('-map', '[a]');
  } else maps.push('-an');
  const args = ['-y', '-hide_banner', '-loglevel', 'error', '-stats', '-i', request.a, '-i', request.b];
  args.push('-filter_complex', chains.join(';'), ...maps);
  args.push(
    ...encodeArgs({
      inputPath: request.a,
      outputPath: request.outputPath,
      start: 0,
      end: 0,
      mode: 'precise',
      settings: request.settings,
      hwEncoder: request.hwEncoder ?? null,
      normaliseForConcat: request.normalise,
    }),
  );
  if (isMp4Like(request.outputPath)) args.push('-movflags', '+faststart');
  args.push(request.outputPath);
  return args;
}

/**
 * The filter chain for one music bed, in the order the steps have to be applied.
 *
 * ═══ FADE ĐƯỢC CẮT, KHÔNG ĐƯỢC TÍNH LẠI ═══════════════════════════════
 * `headCutSec`/`fullDurationSec` (xem `MusicAddIn` và `core/nhacMoc.ts`) nói dải THẬT dài bao
 * nhiêu trên thước và clip này cắt mất mấy giây ĐẦU của nó. Bao fade dựng trên CẢ DẢI, rồi
 * `atrim` thứ hai lấy đúng lát thuộc clip — nên một dải dời đi, hay vắt qua một nhát cắt, vẫn
 * mang đúng đoạn dốc mà lane vẽ và khung xem trước phát.
 *
 * Dải nằm KHÍT clip (cắt đầu 0, dài đúng bằng lát) ⇒ không có `atrim` thứ hai, chuỗi lọc y hệt
 * trước từng byte — điều kiện để fixture `check:cut:args` không đổi.
 */
function musicSteps(track: MusicAddIn): string[] {
  const length = Math.max(0.001, track.endSec - track.startSec);
  const catDau = Math.max(0, track.headCutSec ?? 0);
  const caDai = Math.max(length + catDau, track.fullDurationSec ?? length + catDau);
  /* TỐC ĐỘ CỦA DẢI. `catDau`/`caDai`/fade/đường cong là giây THƯỚC; chỉ phép đọc FILE nhân `rate`.
     Dải tách từ clip 2× dài 5 s trên thước phải đọc 10 s nguồn rồi `atempo=2` — đọc 5 s nguồn ở 1×
     là lời thoại lệch hình và nửa sau trộn nhầm sang clip kề. Ở 1× nhân 1 là phép chính xác. */
  const rateDai = kepTocDo(track.tocDo?.rate ?? 1);
  const coTocDoDai = !laTocDoThuong(track.tocDo);
  // `sourceOffsetSec` đã GỒM phần đầu bị cắt (exporter cộng vào, đã ×rate), nên lùi lại để `atrim`
  // thứ nhất đọc từ ĐẦU DẢI — chỗ mà `afade=t=in:st=0` phải đo.
  const offset = Math.max(0, (track.sourceOffsetSec ?? 0) - catDau * rateDai);
  const fadeIn = clamp(track.fadeInSec ?? 0, 0, caDai);
  const fadeOut = clamp(track.fadeOutSec ?? 0, 0, caDai);

  const steps = [
    // Take only the stretch of the track this clip needs, then rebase it to zero so the fades below
    // are measured from the music's own beginning rather than from its offset into the file.
    `atrim=start=${num(offset)}:end=${num(offset + caDai * rateDai)}`,
    'asetpts=PTS-STARTPTS',
  ];
  /* Retime NGAY SAU `asetpts` — cùng chỗ và cùng hai chuỗi mà tiếng gốc của clip đổi tốc độ dùng
     (`sourceAudioSteps`): giữ cao độ ⇒ `atempo`, tắt ⇒ `asetrate`. Từ mắt này trở đi `t` là giây
     THƯỚC tính từ đầu dải — đúng hệ của fade, đường cong và lát `atrim` thứ hai. */
  if (coTocDoDai) {
    steps.push(...(track.tocDo?.giuCaoDo === false ? chuoiDoiCaoDo(rateDai) : chuoiAtempo(rateDai)));
  }

  if (fadeIn > 0) steps.push(`afade=t=in:st=0:d=${num(fadeIn)}`);
  if (fadeOut > 0) steps.push(`afade=t=out:st=${num(caDai - fadeOut)}:d=${num(fadeOut)}`);

  /* ÂM LƯỢNG: một số, hay một ĐƯỜNG.
     Đường cong THAY núm `volume`, không nhân thêm lên nó — nếu nhân thì kéo núm xuống 0,5 sẽ ép
     bẹp cả đường người dựng vừa vẽ, và họ không có cách nào nhìn ra vì sao. Núm là chế độ tĩnh;
     mốc là chế độ động; một món chỉ ở một chế độ.
     `eval=frame` BẮT BUỘC: thiếu nó ffmpeg tính biểu thức ĐÚNG MỘT LẦN lúc dựng graph (t = 0) và
     cho ra một dải phẳng ở giá trị đầu — không đỏ, không cảnh báo, chỉ là một đường cong không
     bao giờ cong.
     Chỗ đứng: SAU `atrim` thứ nhất (đã đổi gốc về ĐẦU DẢI) nên `t` ở đây
     đã là «giây thứ mấy kể từ đầu dải» — đúng hệ quy chiếu của mốc, không phải cắt lần nữa. */
  const btAmLuong = bieuThucKenh(track.duongCong, 'amLuong', 0, 1);
  const volume = clamp(hangCuaKenh(track.duongCong, 'amLuong') ?? track.volume, 0, 4);
  if (btAmLuong) steps.push(`volume='${btAmLuong}':eval=frame`);
  else if (volume !== 1) steps.push(`volume=${num(volume)}`);

  // LÁT thuộc clip này, cắt SAU khi bao fade đã áp trên cả dải. Chỉ xuất hiện khi thật sự phải
  // cắt — dải khít clip thì hai dòng này vắng và argv không đổi một byte.
  if (catDau > 1e-6 || caDai > length + 1e-6) {
    steps.push(`atrim=start=${num(catDau)}:end=${num(catDau + length)}`, 'asetpts=PTS-STARTPTS');
  }

  steps.push(AUDIO_MIX_FORMAT);

  // adelay is last: pushing the track to its place in the clip must not shift the fade windows,
  // which were computed against the trimmed piece.
  const delayMs = Math.round(Math.max(0, track.startSec) * 1000);
  if (delayMs > 0) steps.push(`adelay=${delayMs}:all=1`);

  return steps;
}

/**
 * CHUỖI TIẾNG CỦA MỘT B-ROLL (HM-FC-27) — anh em của `musicSteps`, cùng thứ tự mắt:
 *
 *     atrim (giây FILE) → asetpts → [atempo | asetrate: tốc độ RIÊNG của B-roll] → volume → aformat → adelay
 *
 * HỆ GIÂY: cửa sổ `startSec…endSec` là giây RA của clip (cùng hệ `musicSteps`/`adelay`); đoạn đọc trong file
 * là `sourceInSec … + dài × tốcB-roll` — ĐÚNG đoạn nhánh hình cắt (`ghepBroll`: `daiNoiDung = daiNen / rate ×
 * tocBroll`, `daiNen = dài × rate`). B-roll chạy theo tốc độ của NÓ, không theo clip nền — tiếng cũng vậy, nên
 * nhánh này không nhân `rate` của clip ở đâu cả. Không fade: hình B-roll cũng cắt thẳng ở mép cửa sổ.
 * `adelay` CUỐI, sau `aformat` — cùng lẽ `musicSteps`: đẩy tới chỗ không được xê dịch phép cắt.
 */
function tiengBrollSteps(broll: VideoAddIn): string[] {
  const batDau = Math.max(0, broll.startSec);
  const dai = Math.max(0, broll.endSec - batDau);
  const toc = kepTocDo(broll.tocDo?.rate ?? 1);
  const doc = Math.max(0, soHopLe(broll.sourceInSec, 0));
  const steps = [`atrim=start=${num(doc)}:end=${num(doc + dai * toc)}`, 'asetpts=PTS-STARTPTS'];
  if (!laTocDoThuong(broll.tocDo)) {
    steps.push(...(broll.tocDo?.giuCaoDo === false ? chuoiDoiCaoDo(toc) : chuoiAtempo(toc)));
  }
  const volume = clamp(soHopLe(broll.tieng, 0), 0, 1);
  if (volume !== 1) steps.push(`volume=${num(volume)}`);
  steps.push(AUDIO_MIX_FORMAT);
  const delayMs = Math.round(batDau * 1000);
  if (delayMs > 0) steps.push(`adelay=${delayMs}:all=1`);
  return steps;
}

/** Audio-lane export only. Exact timeline origin and gaps; no implicit video audio or clip stamps. */
export function buildAudioTracksArgs(tracks: readonly MusicAddIn[], duration: number, outputPath: string): string[] {
  if (!tracks.length || !(duration > 0) || !Number.isFinite(duration)) throw new Error('No audio tracks to export.');
  const args = ['-n', '-hide_banner', '-loglevel', 'error', '-stats', '-nostdin', '-filter_complex_threads', '1',
    '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo'];
  const chains: string[] = ['[0:a]anull[asilence]'];
  const labels = ['[asilence]'];
  tracks.forEach((track, i) => {
    args.push('-threads', '1', '-i', track.path);
    chains.push(`[${i + 1}:a]${musicSteps(track).join(',')}[atrack${i}]`);
    labels.push(`[atrack${i}]`);
  });
  // Silence is the first stream: EOF on any source cannot shorten later tracks or the output.
  chains.push(`${labels.join('')}amix=inputs=${labels.length}:duration=first:normalize=0:dropout_transition=0[out]`);
  args.push('-filter_complex', chains.join(';'), '-map', '[out]', '-vn', '-t', num(duration),
    '-ar', '48000', '-ac', '2', '-c:a', 'pcm_f32le', '-rf64', 'auto', outputPath);
  return args;
}

/**
 * Whether a caption has been rasterised and staged, and is therefore burnable.
 *
 * A caption without a PNG is left out entirely rather than re-encoding the clip to composite
 * nothing: `resolveClipAddIns` describes captions before they are drawn, and drawing one can fail.
 */
function isRasterised(item: TextAddIn): item is RenderedTextAddIn {
  const png = item.pngPath;
  return typeof png === 'string' && png.trim() !== '' && (item.text ?? '').trim() !== '';
}

/** Places an item's CENTRE at `percent` of the frame — the convention `VideoPlayer` previews with. */
function centreExpr(frameDim: string, itemDim: string, percent: number): string {
  return `(${frameDim}*${num(clamp(percent, 0, 100) / 100)}-${itemDim}/2)`;
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
 * ĐƯỜNG CONG THAM SỐ → CHUỖI LỌC
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * HAI LỚP, và ranh giới giữa chúng là một PHÉP ĐO chứ không phải một sở thích kiến trúc.
 *
 *   LỚP A — tuỳ chọn NHẬN biểu thức `t`: `overlay=x/y`, `rotate=a`, `volume` (với `eval=frame`).
 *           Một mắt lọc, một biểu thức, chi phí bằng không so với giá trị tĩnh.
 *   LỚP B — tuỳ chọn KHÔNG nhận: `colorchannelmixer=aa`. Đo trên sidecar của chính kho này
 *           (bảng docs/WS-FAST-CUT-TIMELINE.md §7): truyền `aa='if(...)'` không đỏ, không cảnh báo —
 *           ffmpeg đọc chuỗi thành số 0 và overlay BIẾN MẤT. Nên độ mờ động phải đi đường
 *           `enable=` từng lát: N mắt `colorchannelmixer` nối tiếp, mỗi mắt mở trong đúng lát
 *           của nó và là mắt câm ở mọi lát khác.
 *
 * Lằn ranh ấy phải nằm ở ĐÂY, trong mã, chứ không nằm trong đầu người sửa: một ngày ai đó thêm
 * kênh thứ năm và thử `aa='…'` thì cái họ nhận là một overlay mất tích, không phải một lỗi.
 */

/**
 * TOẠ ĐỘ `overlay=x=` (hay `y=`) của một add-in — TĨNH khi kênh phẳng, BIỂU THỨC khi không.
 *
 * Trả về đúng chuỗi `centreExpr` cũ khi không có đường cong, nên mọi clip chưa đụng tới mốc cho
 * ra argv trùng từng byte — cùng hợp đồng của đường tĩnh.
 */
function truc(
  dc: DuongCongAddIn | undefined,
  kenh: 'x' | 'y',
  phanTramTinh: number,
  frameDim: string,
  itemDim: string,
  batDauNen: number,
  rate: number,
): string {
  const bt = bieuThucKenh(dc, kenh, batDauNen, rate);
  // Lát HẰNG ⇒ vẫn là giá trị CỦA MỐC, không phải trường tĩnh (xem `hangCuaKenh`).
  if (!bt) return centreExpr(frameDim, itemDim, hangCuaKenh(dc, kenh) ?? phanTramTinh);
  // Dấu nháy đơn bọc CẢ biểu thức: bên trong có dấu phẩy (`if(lt(t,…),…,…)`), mà dấu phẩy trần
  // trong một giá trị tuỳ chọn là dấu kết thúc mắt lọc — graph sẽ parse ra một mắt tên `0.5)` và
  // chết với một câu không liên quan gì tới đường cong.
  return `'(${frameDim}*(${bt})/100-${itemDim}/2)'`;
}

/**
 * MẮT `rotate` của một add-in — TĨNH khi kênh `xoay` phẳng, BIỂU THỨC khi không, `null` khi cả hai
 * đều là 0 độ.
 *
 * KHỔ RA KHÁC NHAU GIỮA HAI CA, và đó là chỗ dễ hỏng nhất của mắt này. `ow=rotw(a)` được ffmpeg
 * tính MỘT LẦN lúc dựng graph, với giá trị `a` tại thời điểm ấy — đúng cho một góc cố định, sai
 * cho một góc đổi theo giờ: khung ra bị đóng cứng theo góc đầu tiên và ảnh bị CẮT CỤT ngay khi
 * nó quay qua góc rộng hơn. Nên góc động lấy khổ ra là ĐƯỜNG CHÉO (`hypot`), khổ đủ chứa ảnh ở
 * MỌI góc; nền thừa trong suốt vì `c=black@0` (và vì luồng đã là rgba trước mắt này).
 */
function chuoiXoay(
  item: { rotationDeg?: number; duongCong?: DuongCongAddIn },
  batDauNen: number,
  rate: number,
): string | null {
  const bt = bieuThucKenh(item.duongCong, 'xoay', batDauNen, rate);
  if (!bt) {
    const hang = hangCuaKenh(item.duongCong, 'xoay');
    return overlayRotateFilter(hang === null ? item : { rotationDeg: hang });
  }
  return `rotate=a='(${bt})*PI/180':ow='hypot(iw,ih)':oh='hypot(iw,ih)':c=black@0`;
}

/** Mốc đã cắt (giờ RA, gốc = đầu cửa sổ) đổi sang ĐỒNG HỒ NỀN của clip. */
function mocGioNen(diem: readonly DiemMoc[], batDauNen: number, rate: number): DiemMoc[] {
  return diem.map((d) => ({ ...d, tSec: batDauNen + d.tSec * rate }));
}

/**
 * Biểu thức của MỘT kênh, hoặc `null` khi kênh ấy phẳng (⇒ người gọi dùng giá trị tĩnh và argv
 * không đổi một byte).
 */
function bieuThucKenh(
  dc: DuongCongAddIn | undefined,
  kenh: KenhDuongCong,
  batDauNen: number,
  rate: number,
): string | null {
  const diem = chuanHoaMoc(dc?.[kenh]);
  if (laPhangMoc(diem)) return null;
  return bieuThucMoc(mocGioNen(diem, batDauNen, rate));
}

/**
 * GIÁ TRỊ HẰNG mà một kênh áp đặt, hoặc `null` khi kênh vắng (⇒ dùng trường tĩnh) hay khi nó
 * thật sự cong (⇒ dùng biểu thức).
 *
 * KHÔNG ĐƯỢC VỨT MỘT LÁT PHẲNG về trường tĩnh: từ lúc kênh có mốc, núm KHÔNG còn ghi vào trường
 * tĩnh, nên trường ấy đóng băng ở giá trị của lần đặt mốc đầu. Một lớp phủ «bay vào rồi đứng yên»
 * (x 50 → 90) phẳng ở mọi clip sau khi nó đứng lại — vứt lát phẳng là màn hình vẽ ở 90 % mà file
 * ra vẽ ở 50 %, không exit code nào khác 0. Lát phẳng là ca THƯỜNG GẶP NHẤT, không hiếm.
 *
 * TRẢ VỀ MỘT SỐ CHỨ KHÔNG PHẢI BIỂU THỨC HẰNG: người gọi đem số ấy đi qua ĐÚNG khuôn mắt lọc của
 * đường tĩnh (`centreExpr`, `overlayRotateFilter`, `colorchannelmixer=aa=`), nên argv giữ nguyên
 * hình dạng quen thuộc và không có mắt `if(lt(t,…))` nào phải dựng cho một giá trị không đổi.
 */
function hangCuaKenh(dc: DuongCongAddIn | undefined, kenh: KenhDuongCong): number | null {
  const diem = chuanHoaMoc(dc?.[kenh]);
  if (!coMocMoc(diem)) return null;
  return laPhangMoc(diem) ? diem[0].giaTri : null;
}

/**
 * ĐỘ MỜ ĐỘNG → N mắt `colorchannelmixer` có `enable=` (LỚP B).
 *
 * SỐ LÁT LÀ MỘT CÁI GIÁ, KHÔNG PHẢI MỘT HẰNG TIỆN TAY. Mỗi lát là một mắt lọc thật trong chuỗi,
 * nên số lát nhân với số overlay là số mắt ffmpeg phải dựng cho mỗi clip. `BUOC_LAT_GIAY` = 1/15 s
 * cho ra bậc thang mắt thường không bắt được trên một cú mờ dần (mỗi bậc ≤ 6,7 % của cả dốc trên
 * một giây), và `TRAN_LAT` chặn một overlay dài 40 giây không đẻ ra 600 mắt lọc — quá trần thì
 * lát thưa ra chứ không bỏ bớt dốc, tức dốc vẫn đi hết, chỉ bậc to hơn.
 */
const BUOC_LAT_GIAY = 1 / 15;
const TRAN_LAT = 240;
/** Đổi alpha nhỏ hơn một nấc 8-bit thì mắt không thấy, và một mắt lọc nữa là tiền vứt đi. */
const NGUONG_ALPHA = 1 / 255;
/** Lát dài hơn thế thì cắt, dù giá trị chưa nhích — để một dốc rất chậm vẫn mượt. */
const LAT_DAI_NHAT_GIAY = 0.5;

/**
 * CHO MỘT TẤM ẢNH MỘT CÁI ĐỒNG HỒ — ba mắt, và không có chúng thì độ mờ động trên ảnh KHÔNG CHẠY.
 *
 * `-i logo.png` cho ra ĐÚNG MỘT khung, PTS 0. Mọi `enable='between(t,…)'` đặt trên nhánh ấy vì
 * thế được tính tại `t = 0` và giữ nguyên kết quả mãi mãi: lát đầu bật, mọi lát sau tắt. Đo trên
 * sidecar: ba lát `aa=1` · `aa=0.5` · `aa=0.1` trên logo trắng ra `0xff` · `0xff` · `0xff` khi thiếu
 * ba mắt này, và `0xff` · `0x81` · `0x1a` khi có — không một cảnh báo ở cả hai lượt.
 *
 * B-ROLL KHÔNG CẦN, vì nó là video thật và mang PTS của chính nó — nên phép render của gate
 * `check:cut:duongcong` (chạy trên B-roll) không chứng minh gì cho ảnh: một phép render thật chỉ
 * chứng minh được cho ĐÚNG CÁI HỌ nó chạy trên.
 *
 * `trim` LÀ BẮT BUỘC: `loop=loop=-1` không kèm `trim` là một đồ thị VÔ TẬN — `overlay` mặc định
 * không cắt theo đầu vào ngắn nhất, nên ffmpeg ghi mãi không dừng. Cùng cái bẫy đã ghi ở
 * WS-FAST-CUT-TIMELINE §7.3.
 */
function chuoiNhipChoAnh(doDaiClip: number): string[] {
  return [
    'loop=loop=-1:size=1:start=0',
    'setpts=N/FRAME_RATE/TB',
    `trim=duration=${num(Math.max(0.001, doDaiClip))}`,
  ];
}
function chuoiDoMoDong(diem: readonly DiemMoc[], batDauNen: number, ketThucNen: number, rate: number): string[] {
  const moc = mocGioNen(chuanHoaMoc(diem), batDauNen, rate);
  const dai = Math.max(0, ketThucNen - batDauNen);
  if (!(dai > 0)) return [];
  /* ═══ CHIA THEO GIÁ TRỊ, KHÔNG CHIA ĐỀU THEO GIỜ ══════════════════════════════════════════
     Đi bộ theo giờ và ĐÓNG một lát khi alpha đã nhích quá một nấc 8-bit (mắt không thấy nhỏ hơn
     thế) hoặc khi lát đã dài quá nửa giây: dày ở chỗ dốc, thưa ở chỗ phẳng. Chia đều theo giờ thì
     một cú nháy 0,5 s nằm gọn trong một lát của lớp phủ dài và biến mất khỏi file ra trong khi khung
     xem vẫn nháy, còn một đường phẳng dài vẫn tốn mắt lọc rải đều. */
  const ra: string[] = [];
  const moc2 = moc;
  const mep: number[] = [batDauNen];
  // Pin exact step-jump boundaries for `hold` keyframes inside (batDauNen, ketThucNen)
  // so opacity transitions land on the exact keyframe time rather than quantising to BUOC_LAT_GIAY.
  const mocNhayHold: number[] = [];
  for (let k = 1; k < moc2.length; k += 1) {
    if (moc2[k - 1].kieu === 'hold') {
      const tJump = moc2[k].tSec;
      if (tJump > batDauNen + 1e-6 && tJump < ketThucNen - 1e-6) mocNhayHold.push(tJump);
    }
  }
  let neo = batDauNen;
  let gtNeo = giaTriTaiMoc(moc2, neo, 1);
  let holdIdx = 0;
  for (let t = batDauNen + BUOC_LAT_GIAY; t < ketThucNen - 1e-9; t += BUOC_LAT_GIAY) {
    while (holdIdx < mocNhayHold.length && mocNhayHold[holdIdx] <= t + 1e-9) {
      const tJump = mocNhayHold[holdIdx++];
      if (tJump > neo + 1e-6 && mep.length < TRAN_LAT) {
        mep.push(tJump);
        neo = tJump;
        gtNeo = giaTriTaiMoc(moc2, Math.min(ketThucNen, tJump + 1e-6), 1);
      }
    }
    if (t <= neo + 1e-6) continue;
    const gt = giaTriTaiMoc(moc2, t, 1);
    if (Math.abs(gt - gtNeo) >= NGUONG_ALPHA || t - neo >= LAT_DAI_NHAT_GIAY) {
      mep.push(t);
      neo = t;
      gtNeo = gt;
      if (mep.length >= TRAN_LAT) break;
    }
  }
  while (holdIdx < mocNhayHold.length && mep.length < TRAN_LAT) {
    const tJump = mocNhayHold[holdIdx++];
    if (tJump > neo + 1e-6) {
      mep.push(tJump);
      neo = tJump;
    }
  }
  mep.push(ketThucNen);
  const soLat = mep.length - 1;
  for (let i = 0; i < soLat; i += 1) {
    const tu = mep[i];
    const den = mep[i + 1];
    // Giá trị lấy ở GIỮA lát, không ở mép: lấy ở mép trái thì cả dốc lệch nửa bậc về một phía,
    // và một cú mờ-dần-tới-0 sẽ không bao giờ chạm 0 ở lát cuối.
    const gt = clamp(giaTriTaiMoc(moc, (tu + den) / 2, 1), 0, 1);
    /* ═══ `between` BAO GỒM CẢ HAI ĐẦU — nên hai lát kề nhau CÙNG BẬT ở đúng khung biên ═════
       Lát i mở [tu_i, den_i] và lát i+1 mở [den_i, …]; tại đúng khung có t = den_i cả hai mắt
       đều bật, và hai `colorchannelmixer` nối tiếp thì alpha bị NHÂN: 0,5 × 0,5 = 0,25. Mỗi cú
       mờ dần vì thế có tới 59 khung tối hơn hẳn rải đều trong dốc — nhấp nháy, không đỏ, không
       một cảnh báo. Dùng `gte(t,a)*lt(t,b)` để mỗi khung thuộc về ĐÚNG MỘT lát; riêng lát CUỐI
       đóng cả hai đầu, không thì khung cuối cùng rơi ra ngoài mọi lát và lớp phủ hiện ĐỤC đúng
       một khung ngay trước khi biến mất. */
    const cuaSo =
      i === soLat - 1
        ? `between(t,${num(tu)},${num(den)})`
        : `gte(t,${num(tu)})*lt(t,${num(den)})`;
    ra.push(`colorchannelmixer=aa=${num(gt)}:enable='${cuaSo}'`);
  }
  return ra;
}

/** Cửa sổ add-in (giờ RA của clip) đổi sang GIỜ NGUỒN vì retime hình đứng cuối chuỗi. */
function cuaSoGioNguon(window: { startSec: number; endSec: number }, rate: number): { startSec: number; endSec: number } {
  return { startSec: window.startSec * rate, endSec: window.endSec * rate };
}

/**
 * The window an add-in is visible for, relative to the clip.
 *
 * Quoted because the commas inside would otherwise end the filter and start a new one; the graph
 * parser strips the quotes before the expression is evaluated.
 */
function enableExpr(window: { startSec: number; endSec: number }): string {
  const from = Math.max(0, window.startSec);
  const to = Math.max(from, window.endSec);
  return `enable='between(t,${num(from)},${num(to)})'`;
}

/**
 * The `scale` step for an overlay image, sized the way the preview sizes it.
 *
 * Two rules, not one: 18% of the frame height, capped at the width ceiling of the overlay's size-rule
 * generation (35% of the frame for generation 1, 400% for generation 2). A bounding box with
 * `force_original_aspect_ratio=decrease` expresses both at once, keeps the aspect, and needs no
 * escaped comma — which matters, because a filtergraph unescapes an option value twice and getting
 * the count wrong aborts the render rather than degrading the overlay.
 *
 * Null when the frame's own size is unknown, in which case the image is composited at its native
 * size: a guessed scale that silently shrinks somebody's logo is worse than no scale.
 */
function overlayScaleFilter(
  /* Nhận HÌNH DÁNG chứ không nhận KIỂU: ảnh và B-roll co giãn theo cùng hai luật (18 % chiều cao,
     trần ngang theo đời luật), nên hàm này hỏi đúng cái nó đọc. Một bản chép thứ hai cho B-roll là
     chỗ để preview và file ra lệch nhau về sau — đúng khuôn lỗi mà `sourceAudioSteps` đã phải gỡ. */
  image: { heightPercent?: number; luatCo?: number; coDong?: boolean },
  frameWidth: number | undefined,
  frameHeight: number | undefined,
): string | null {
  if (!frameHeight || !Number.isFinite(frameHeight)) return null;
  /* `coDong` là cờ CỦA CẢ LỚP (`resolveClipAddIns` hỏi `laCoDong` trên đường cong nguyên vẹn): một lớp
     có đường cong cỡ mà lát trong clip này phẳng đi nhánh tĩnh ở đây — nhưng vẫn theo trần của cỡ
     động, đúng như khung xem vẽ nó. */
  const tran = tranCoCua(image, image.coDong === true);
  const percent = clamp(image.heightPercent ?? DEFAULT_OVERLAY_HEIGHT_PERCENT, 1, tran.cao);
  const height = Math.round((frameHeight * percent) / 100);
  if (height <= 0) return null;

  // Without a known frame width there is no ceiling to apply, so this is the height-only behaviour
  // the exporter has always had.
  if (!frameWidth || !Number.isFinite(frameWidth)) return `scale=-1:${height}`;

  // Đời 2 cỡ tĩnh: không trần ngang — `-1` để `scale` tự suy bề ngang từ tỉ lệ file.
  if (!Number.isFinite(tran.ngang)) return `scale=-1:${height}`;

  const maxWidth = Math.round((frameWidth * tran.ngang) / 100);
  if (maxWidth <= 0) return `scale=-1:${height}`;

  return `scale=w=${maxWidth}:h=${height}:force_original_aspect_ratio=decrease`;
}

/**
 * Giá trị LỚN NHẤT mà một kênh đạt tới — cận trên để dựng hộp `pad`. Tính trên ĐƯỜNG (mốc + điểm mẫu
 * bezier, `cucTriDuongCong`), không chỉ trên mốc: «nảy» vượt mốc đích ~8,7 % biên độ, và hộp nhỏ hơn
 * nội dung ở chỗ vượt là render chết (HM-FC-09). Không bezier ⇒ đúng max của mốc như trước.
 */
function dinhCuaKenh(dc: DuongCongAddIn | undefined, kenh: KenhDuongCong, macDinh: number): number {
  const diem = chuanHoaMoc(dc?.[kenh]);
  if (!coMocMoc(diem)) return macDinh;
  return cucTriDuongCong(diem).cao;
}

/** Kênh có mốc nào mang `bezier` không — cửa rẻ, không chuẩn hoá (đường không bezier khỏi cấp phát thêm). */
function coBezierTho(diem: readonly DiemMoc[] | undefined): boolean {
  return Array.isArray(diem) && diem.some((d) => d?.kieu === 'bezier');
}

/** Zoom của biến đổi clip có đoạn bezier vượt mốc ⇒ `min(max(bt, 10), 200)`; không thì `bt` y nguyên. */
function kepZoomBezier(bt: string | null, dc: DuongCongAddIn | undefined): string | null {
  if (!bt || !coBezierTho(dc?.co) || !coVuotMoc(chuanHoaMoc(dc?.co))) return bt;
  const [lo, hi] = GIOI_HAN_BIEN_DOI.co;
  return `min(max(${bt},${num(lo)}),${num(hi)})`;
}

/**
 * SÀN của biểu thức cỡ khi đoạn bezier đi XUỐNG QUÁ mốc thấp nhất (HM-FC-09) — `max(bt, san)`, chỉ
 * khi cần: đường không vượt mốc giữ chuỗi từng byte. `scale` đọc 0 là «giữ khổ vào» và số âm là
 * «giữ tỉ lệ» ⇒ một cú «nảy» co lớp về gần 0 sẽ BUNG lớp về khổ gốc đúng ở đáy, thay vì biến mất.
 */
function sanCoDong(bt: string, dc: DuongCongAddIn | undefined, san: number): string {
  if (!coBezierTho(dc?.co)) return bt;
  const diem = chuanHoaMoc(dc?.co);
  return coVuotMoc(diem) && cucTriDuongCong(diem).thap < san ? `max(${bt},${num(san)})` : bt;
}

/**
 * HAI MẮT CHO CỠ ĐỘNG: một `scale` đọc `t`, và một `pad` về HỘP CỐ ĐỊNH.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * VÌ SAO PHẢI CÓ `pad` — `overlay` ĐÓNG BĂNG w/h Ở KHUNG ĐẦU
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * `scale` với `eval=frame` ĐỔI khổ từng khung thật (đo: 432×108 → 672×168). Nhưng `overlay` đọc
 * `w`/`h` của lớp phủ MỘT LẦN, ở khung đầu tiên, rồi CẮT CỤT mọi khung lớn hơn — exit 0, không
 * một cảnh báo, và preview thì vẫn phóng to. Đo bằng `overlay=x='w'` (cho mép trái khối chính là
 * biến `w` mà overlay đang dùng): 432 px ở MỌI giây trong khi `showinfo` ngay trước đó báo khổ
 * đang lớn dần.
 *
 * `pad` về một hộp CỐ ĐỊNH trả lại cho `overlay` một `w`/`h` bất biến, nên công thức đặt chỗ
 * `(W*p/100 − w/2)` KHÔNG phải đổi một ký tự — hộp được căn giữa, nội dung căn giữa trong hộp.
 * Nền `black@0` (trong suốt) nên phần thừa không vẽ gì.
 *
 * HỘP PHẢI ĐỦ LỚN CHO GIÁ TRỊ LỚN NHẤT của đường cong: `pad` nhỏ hơn nội dung là ĐỎ CỨNG
 * («Padded dimensions cannot be smaller than input dimensions», mã thoát −22). Đỏ to còn hơn cắt
 * âm thầm, nhưng nó biến một phép tính cận trên sai thành một lượt render chết — nên cận trên
 * lấy thẳng từ mốc CAO NHẤT, không ước lượng.
 *
 * BA BẪY NỮA, ĐO ĐƯỢC, đã tránh trong công thức dưới:
 *  · `w=-2` đẻ ra SAR KHÔNG VUÔNG (logo 300×100 h=101 ⇒ 304×101, SAR 303/304) — lớp phủ bị kéo
 *    ngang ~0,3 % so với preview, không ai nhìn ra. KHÔNG dùng `-2`.
 *  · `w=-1` VƯỢT TRẦN NGANG với tỉ lệ cực đoan (ảnh 999×1: h làm tròn lên 1 ⇒ w = 999 > trần).
 *    Nên `w` tự mang phép `min` của chính nó thay vì để `-1` suy ra.
 *  · ẢNH phải có ĐỒNG HỒ trước mắt này, không thì `eval=frame` đóng băng ở t = 0 — cùng bẫy đã
 *    trả giá cho độ mờ và cho góc xoay.
 */
function chuoiCoDong(
  bieuThucPhanTram: string,
  caoNhatPhanTram: number,
  frameWidth: number,
  frameHeight: number,
  /* Đời luật cỡ — vắng = đời 1 (hộp rộng 35 % khung), chuỗi giữ nguyên từng byte. Đời 2
     cho hộp rộng 400 % khung: exporter KHÔNG biết tỉ lệ file ảnh, nên trần ngang là con số duy
     nhất cho bề ngang hộp — giá của nó là một hộp trong suốt to hơn khi lớp đời 2 có cỡ động. */
  luat: { luatCo?: number } = {},
): string[] {
  // Nhánh này CHỈ chạy cho cỡ động ⇒ trần của cỡ động (hộp `pad` cần một bề ngang hữu hạn).
  const tran = tranCoCua(luat, true);
  const maxWidth = Math.max(2, Math.round((frameWidth * tran.ngang) / 100));
  /* HỘP PHẢI CHẴN CẢ HAI CHIỀU. `overlay` kéo nhánh này về `yuva420p` (showinfo trước `pad` báo
     `fmt:yuva420p` dù chuỗi có `format=rgba`), và `pad` trên định dạng lấy mẫu màu 2×2 LÀM TRÒN
     XUỐNG khổ hộp về số chẵn: hộp 569 thành 568, khung phủ cao 569 không lọt ⇒ «Padded dimensions
     cannot be smaller than input dimensions», render chết.
     LÀM TRÒN THƯỜNG TRƯỚC, RỒI CHỈ NÂNG SỐ LẺ — không `ceil` lên số chẵn: `ceil` ĐỔI cả hộp vốn đã
     chẵn (18 % của 1080 = 194,4 ⇒ 196 thay vì 194), lớp phủ render lại thấp đi 2 px mà con dấu không
     đổi nên không clip nào được đánh dấu. `round` luôn ≥ khổ `scale` cắt sàn ra, nên ca lẻ vẫn được
     vá; ca chẵn giữ nguyên từng byte. (Hàm ở mức module — `chuoiCoChu` dùng chung, HM-FC-33.) */
  const chanLen = chanLenHop;
  /* Chiều cao pixel mà đường cong yêu cầu, dưới dạng biểu thức: phần trăm × chiều cao khung.
     ĐỈNH VƯỢT TRẦN ⇒ biểu thức cũng phải kẹp trần, như hộp `pad` dưới kia kẹp `tran.cao`: thiếu nó
     thì ảnh dọc 1:4 trên khung 4:3 với đường cong 50 → 533,4 % cao 1 280 > hộp 960 ⇒ render CHẾT,
     trong khi khung xem (`kichThuocKhungHinh`) vẫn kẹp 400 %. `min` chỉ được bọc khi đỉnh thật sự
     vượt: mọi đường cong nằm trong trần giữ argv từng byte. */
  const phanTramBt = caoNhatPhanTram > tran.cao ? `min(${bieuThucPhanTram},${num(tran.cao)})` : bieuThucPhanTram;
  const caoBt = `(${phanTramBt})*${num(frameHeight)}/100`;
  // Hai vế NHẤT QUÁN: khi cao chưa chạm trần thì w = cao×iw/ih; khi chạm thì w = trần và cao
  // rút theo. Viết ra cả hai (thay vì để `-1` suy) vì `-1` không biết tới trần.
  const h = `min(${caoBt},${maxWidth}*ih/iw)`;
  const w = `min(${maxWidth},(${caoBt})*iw/ih)`;
  const hopCao = chanLen((frameHeight * clamp(caoNhatPhanTram, 1, tran.cao)) / 100);
  return [
    `scale=w='${w}':h='${h}':eval=frame`,
    `pad=w=${chanLen(maxWidth)}:h=${hopCao}:x='(ow-iw)/2':y='(oh-ih)/2':color=black@0:eval=frame`,
  ];
}

/** Cạnh hộp `pad` cho nhánh lớp phủ: làm tròn thường, rồi chỉ nâng số LẺ lên chẵn — lý do ở `chuoiCoDong`. */
function chanLenHop(x: number): number {
  const r = Math.max(2, Math.round(x));
  return r % 2 === 0 ? r : r + 1;
}

/**
 * CỠ CHỮ ĐỘNG (HM-FC-33) — mắt co giãn cho tấm PNG caption; `buoc` rỗng khi kênh `co` vắng.
 *
 * Tấm PNG đã được vẽ ở ĐỈNH đường cong (`caption.fontSize` = `coChuDinh`, xem `core/coChu.ts`), nên
 * ở đây chỉ còn THU theo hệ số `co / fontSize` — không phóng một bitmap lên bao giờ, không làm mềm
 * nét chữ hơn mức thu nhỏ (đo: năng lượng mép 99 % của chữ vẽ thẳng cùng cỡ). Khuôn `chuoiCoDong`:
 * `scale` → `pad` về HỘP CỐ ĐỊNH = khổ PNG (`pngKho`, rasteriser đọc từ IHDR) vì `overlay` đóng băng
 * w/h ở khung đầu; tâm nội dung = tâm hộp ⇒ công thức đặt chỗ `W*p/100 − w/2` không đổi một ký tự.
 *
 * MỌI LÁT của một caption có mốc cỡ đi CÙNG khuôn hộp — lát cong (`eval=frame`, cần đồng hồ ⇒
 * `dong: true`) lẫn lát HẰNG (kể cả hằng đúng đỉnh): hai clip kề nhau đặt chữ qua cùng một hộp, cùng
 * phép làm tròn, nên mối nối không giật nửa pixel. Ba chi tiết đo được (24/09, sidecar, khung 720):
 *  · `format=rgba` SAU `pad`: không có nó, lượt thương lượng định dạng đẩy `yuva420p` lên tận `scale`,
 *    và `pad` trên định dạng lấy mẫu màu 2×2 CẮT cột/hàng lẻ của nội dung rồi làm tròn x/y XUỐNG số
 *    chẵn — khối 201×81 thu còn 186×74 (thiếu 2 px) và tâm lệch 3 px;
 *  · `round(…)` trong `scale`: `scale` cắt sàn biểu thức — thiên nhỏ nửa pixel mỗi chiều;
 *  · `ceil` cho x/y của `pad`: `overlay` trên nền yuv420p làm tròn chỗ đặt XUỐNG số chẵn (có sẵn, mọi
 *    caption); làm tròn LÊN nửa pixel lẻ trong hộp bù lại chiều ấy — tâm file ra lệch khung xem 1 px
 *    mỗi trục thay vì 1,5 px của caption tĩnh.
 * `max(1,…)`: `scale` đọc 0 là «giữ khổ vào» — hệ số 0 sẽ bung chữ về cỡ đỉnh thay vì biến mất.
 * Thiếu `pngKho` (caption dựng tay, không qua rasteriser) ⇒ không có hộp ⇒ nung tĩnh ở đỉnh.
 */
function chuoiCoChu(
  caption: RenderedTextAddIn,
  batDauNen: number,
  rate: number,
): { buoc: string[]; dong: boolean } {
  const dinh = caption.fontSize;
  const kho = caption.pngKho;
  const khong = { buoc: [] as string[], dong: false };
  if (!(dinh > 0) || !coMocMoc(chuanHoaMoc(caption.duongCong?.co))) return khong;
  if (!kho || !(kho.w > 0) || !(kho.h > 0)) return khong;
  const bt = bieuThucKenh(caption.duongCong, 'co', batDauNen, rate);
  const heSo = bt ? `(${bt})/${num(dinh)}` : num(Math.max(0, hangCuaKenh(caption.duongCong, 'co') ?? dinh) / dinh);
  const moiKhung = bt ? ':eval=frame' : '';
  // Lát vượt đỉnh (chỉ khi `fontSize` không phải đỉnh — caption dựng tay): hộp nới theo, không chết.
  const vuot = Math.max(1, dinhCuaKenh(caption.duongCong, 'co', dinh) / dinh);
  return {
    buoc: [
      `scale=w='max(1,round(iw*${heSo}))':h='max(1,round(ih*${heSo}))'${moiKhung}`,
      `pad=w=${chanLenHop(kho.w * vuot)}:h=${chanLenHop(kho.h * vuot)}:x='ceil((ow-iw)/2)':y='ceil((oh-ih)/2)':color=black@0${moiKhung}`,
      'format=rgba',
    ],
    dong: !!bt,
  };
}

/**
 * The `rotate` step for an overlay image, or null when the image is not rotated.
 *
 * WHY FFMPEG ROTATES THE IMAGE BUT THE BROWSER ROTATES A CAPTION. A caption is already a PNG this
 * app drew at the output's own resolution, so `rotate` there would resample crisp glyphs a second
 * time — the blur the whole rasterise-in-the-browser path exists to avoid. An overlay image is a
 * file on disk the app only ever sees through an `asset://` URL: rotating it here would mean
 * decoding it into a canvas, re-encoding a PNG and staging a temp file per overlay per clip, with
 * a tainted-canvas failure mode on top. `rotate` costs one filter and keeps the original pixels.
 *
 * `rotate` is a built-in filter, listed by `ffmpeg -filters` on the packaged sidecar
 * (`src-tauri/binaries/ffmpeg-aarch64-apple-darwin`) — not an optional external-library filter
 * the way `drawtext` (libfreetype) is.
 *
 * `ow=rotw(a)` / `oh=roth(a)` grow the output to the rotated bounding box, symmetrically about the
 * centre — which is what lets `centreExpr` stay exactly as it is: the centre of the rotated bitmap
 * is still the centre the operator positioned. `c=black@0` leaves the four new corners transparent
 * instead of black (verified: the corner pixel of a rotated overlay reads as the background, not as
 * fill). No commas, no quotes: nothing here has to survive filtergraph escaping.
 */
function overlayRotateFilter(image: { rotationDeg?: number }): string | null {
  const deg = image.rotationDeg;
  if (deg === undefined || !Number.isFinite(deg)) return null;
  // Cùng phép chuẩn hoá với `normaliseRotation` của overlayStage: một vòng, [-180, 180).
  const wrapped = (((deg + 180) % 360) + 360) % 360 - 180;
  if (wrapped === 0) return null;
  const rad = num((wrapped * Math.PI) / 180);
  return `rotate=a=${rad}:ow=rotw(${rad}):oh=roth(${rad}):c=black@0`;
}

/**
 * A plain decimal FFmpeg will accept — no exponent, no trailing zeros.
 *
 * XUẤT RA (HM-FC-02) cho lớp xem thử: `eq` của ffmpeg lượng tử hoá brightness theo đúng con số
 * nó ĐỌC từ chuỗi này, nên xem thử phải đi qua cùng phép làm tròn — một bản chép tay là một chỗ để lệch.
 */
export function num(value: number): string {
  if (!Number.isFinite(value)) return '0';
  return String(Number(value.toFixed(4)));
}

function encodeArgs(request: CutRequest, kenhRa?: number): string[] {
  const { settings, hwEncoder, probe } = request;
  const args: string[] = [];

  const wantsHevc = settings.encoder === 'hevc';
  const wantsProres = settings.encoder === 'prores';

  /* TÊN BỘ MÃ HÌNH THẬT SỰ ĐI VÀO ARGV — không suy lại từ `settings.encoder`. Cờ `-tag:v` phải
     hỏi CÁI SẼ CHẠY (`libx265` hay `hevc_videotoolbox`…), vì đường lùi phần mềm đổi bộ mã mà
     không đổi `settings`. */
  const videoCodec = wantsProres ? 'prores_ks' : hwEncoder ? hwEncoder : wantsHevc ? 'libx265' : 'libx264';

  /*
   * ══════════════════════════════════════════════════════════════════════════════════════════
   * BITRATE MỤC TIÊU: CHẾ ĐỘ RATE-CONTROL THỨ HAI, LOẠI TRỪ VỚI NẤC CHẤT LƯỢNG
   * ══════════════════════════════════════════════════════════════════════════════════════════
   * Khách đài/nhà in đòi «H.264 1080p25, tối đa 25 Mbps» thì CRF không trả lời được: CRF giữ
   * CHẤT, còn con số ra bao nhiêu thì tuỳ cảnh (đo trên master 4K dọc: cùng nấc «cân bằng» ra
   * 10,73 Mbps đường chip và 11,84 Mbps đường phần mềm — không ghim được).
   *
   * GỬI CẢ HAI LÀ HỎNG, không phải «chắc ăn»: mỗi encoder nghe một cờ, nên một lô sẽ ra hai luật
   * — libx264 nghe `-crf` và bỏ qua `-b:v`, nvenc nghe `-b:v` và biến `-cq` thành cái trần nó
   * không bao giờ chạm. Nên mỗi nhánh dưới đây RẼ HẲN: có bitrate thì KHÔNG cờ chất lượng nào đi
   * xuống, không có thì argv trùng từng byte như cũ.
   *
   * `-bufsize = 2×` là nếp của cả ngành (bộ đệm hai giây): nhỏ hơn thì encoder phải bóp từng
   * cảnh động và ra khối vuông, lớn hơn thì đỉnh bitrate vọt quá cái trần vừa hứa với đài.
   * `-maxrate = -b:v` để «mục tiêu» cũng là «trần» — đúng nghĩa câu khách đặt hàng.
   */
  const bitrateKbps =
    settings.bitrateRa === null || settings.bitrateRa === undefined || !Number.isFinite(settings.bitrateRa)
      ? null
      : Math.max(1, Math.round(clamp(settings.bitrateRa, 0.1, 400) * 1000));
  const coBitrate = bitrateKbps !== null;
  const buBitrate = (): string[] =>
    coBitrate
      ? ['-b:v', `${bitrateKbps}k`, '-maxrate', `${bitrateKbps}k`, '-bufsize', `${bitrateKbps * 2}k`]
      : [];

  if (wantsProres) {
    // ProRes 422 HQ. Used when the studio wants to keep an edit-friendly intermediate.
    /* BITRATE MỤC TIÊU KHÔNG TỚI ĐƯỢC ĐÂY, và đó là sự thật chứ không phải thiếu sót: ProRes là
       intra-frame ghi ở mức cố định của `-profile:v 3`, `-b:v` không có nghĩa với nó. Giao diện
       PHẢI khoá ô bitrate khi chọn ProRes — `coChatLuongThuc` trả `null` đúng để nói điều đó,
       cùng đường mà nấc chất lượng đã đi (luật app: không dựng nút không làm gì). */
    args.push('-c:v', 'prores_ks', '-profile:v', '3', '-pix_fmt', 'yuv422p10le');
  } else if (hwEncoder) {
    args.push('-c:v', hwEncoder);

    /**
     * **Four chips, four different quality dials, and none of them is CRF.**
     *
     * The trap this block exists to avoid: FFmpeg accepts a generic codec option whether or not the
     * encoder reads it. `-global_quality` on an encoder that ignores it does not error, does not
     * warn — the clip is simply written at that encoder's default rate control and default target
     * bitrate, which for 4K vertical is a fraction of what it needs. The render is fast, the file is
     * soft, and nothing in the log points at a flag. So each family is asked for its quality in the
     * words it actually understands, and the reasoning is written down here.
     *
     * `settings.quality` is a CRF-style number: lower is better, 0–51, defaulting to 20.
     */
    const q = clamp(settings.quality, 0, 51);

    if (coBitrate) {
      /*
       * BỐN CHIP, MỘT CÂU TRẢ LỜI — vì cả bốn đều hiểu `-b:v`, khác nấc chất lượng (mỗi chip một
       * thang). Chỉ hai chip cần thêm một lời: NVENC phải được đưa về `-rc vbr` (mặc định của nó
       * là constqp ở vài bản driver, và constqp thì bỏ qua `-b:v`), còn AMF phải là `vbr_peak` —
       * `cqp` của nó cũng điếc với bitrate. QSV và VideoToolbox mặc định đã là VBR theo bitrate.
       */
      if (hwEncoder.includes('nvenc')) args.push('-rc', 'vbr', '-preset', 'p5');
      else if (!hwEncoder.endsWith('videotoolbox') && !hwEncoder.includes('qsv')) args.push('-rc', 'vbr_peak');
      args.push(...buBitrate());
    } else if (hwEncoder.endsWith('videotoolbox')) {
      // VideoToolbox has no CRF; it takes a quality value in the 1–100 range where higher is better,
      // so the CRF-style number has to be inverted rather than passed through. This is the one
      // branch measured on real hardware — `scripts/cut/verify-cut.ts` cuts with it on every run.
      args.push('-q:v', String(clamp(Math.round(100 - q * 1.4), 10, 100)));
    } else if (hwEncoder.includes('nvenc')) {
      /**
       * NVIDIA. `-cq` on its own is NOT constant quality: NVENC's VBR still honours a target
       * bitrate, the target wins, and `-cq` degrades into a ceiling the encoder rarely reaches.
       * `-b:v 0` retires the target and leaves `-cq` in charge — the canonical NVENC constant-
       * quality invocation, and belt-and-braces on builds whose default target is already 0.
       *
       * `-cq 0` means "driver's choice", i.e. not constant quality either, so 1 is the floor rather
       * than 0. A CRF of 0 is a request for near-lossless, and silently answering it with the
       * driver's default would be the worst possible reading of it.
       *
       * `-preset p5` is the p1–p7 scale, which needs FFmpeg 4.4 or newer. An older Windows build
       * rejects the value outright — see `HW_ENCODER_FAILURE_PATTERNS` in `native.ts`, which treats
       * that rejection as grounds to fall back to software rather than failing the whole batch.
       */
      args.push('-rc', 'vbr', '-cq', String(Math.max(1, q)), '-b:v', '0', '-preset', 'p5');
    } else if (hwEncoder.includes('qsv')) {
      /**
       * Intel Quick Sync. `-global_quality` is the right dial here, but it only takes effect when
       * the encoder is in its ICQ mode, and it only enters ICQ when there is no bitrate target.
       * The QSV encoders ship a default target of their own, so without `-b:v 0` the quality is
       * quietly ignored and the clip is encoded to roughly a megabit. Same floor as NVENC: a
       * global_quality of 0 reads as "not set".
       */
      args.push('-global_quality', String(Math.max(1, q)), '-b:v', '0');
    } else {
      /**
       * AMD (AMF). `-global_quality` is a libavcodec-level option the AMF encoders never read: passing
       * it writes the clip with AMF's default rate control at AMF's default bitrate while this file
       * believes it asked for a quality. AMF's constant-quality mode is `-rc cqp` with an explicit QP per
       * frame type, on the same 0–51 scale CRF uses — so the number passes through unchanged, and 0 is a
       * legitimate value here (it means lossless, not "unset").
       *
       * `-qp_b` is H.264-only. HEVC on AMD has no B-frames and `hevc_amf` does not define the
       * option, so passing it there is not a harmless extra — FFmpeg rejects the unknown option and
       * the clip fails. The branch splits rather than sending it to both.
       */
      args.push('-rc', 'cqp', '-qp_i', String(q), '-qp_p', String(q));
      // The encoder's own name decides this, not `settings.encoder`: it is the binary that either
      // defines `-qp_b` or refuses it.
      if (!hwEncoder.startsWith('hevc')) args.push('-qp_b', String(q));
    }
  } else {
    args.push('-c:v', wantsHevc ? 'libx265' : 'libx264');
    /* ĐƯỜNG PHẦN MỀM: `-crf` và `-b:v` KHÔNG được đi cùng nhau. libx264 nhận cả hai thì `-crf`
       thắng và cái trần khách đặt bị bỏ im lặng — file giao ra vượt trần mà không một dòng lỗi.
       Nên ở đây rẽ hẳn, và `-preset medium` giữ nguyên cho cả hai chế độ. */
    if (coBitrate) args.push(...buBitrate());
    else args.push('-crf', String(clamp(settings.quality, 0, 51)));
    args.push('-preset', 'medium');
  }

  // HEVC vào họ mp4 mà thiếu `hvc1` là file macOS không mở được — xem `hevcTagArgs`.
  args.push(...hevcTagArgs(videoCodec, request.outputPath));

  // Match the source frame rate rather than letting ffmpeg guess, so a variable-frame-rate phone
  // recording does not come out with drifting audio sync.
  /* Chuẩn hoá CHỈ-TIẾNG không nói gì về fps — hỏi nó ở đây là để một con số của nhánh hình rơi
     vào một nhóm mà nhánh hình không hề được chuẩn hoá. */
  const normaliseHinh = request.normaliseForConcat?.chiTieng ? null : request.normaliseForConcat;
  /*
   * FPS MỤC TIÊU ĐỨNG TRƯỚC CẢ HAI NGUỒN CŨ, và nó dùng ĐÚNG cái cờ `-r` đã có ở đây chứ không thêm
   * một mắt `fps=` trong filtergraph. Hai vật cùng quyết một con số là hai vật sẽ lệch nhau: một mắt
   * `fps=30` rồi `-r 60` (lấy từ probe) là ffmpeg nhân đôi lại đúng những khung vừa bỏ — 60 fps giả,
   * file nặng gấp đôi mà không mượt hơn một khung nào.
   *
   * Trước chuẩn hoá nhóm gộp: đặt 25 fps cho cả lô thì nhóm gộp cũng phải ra 25 — nếu không, clip lẻ
   * 25 và nhóm gộp 30 nằm trong cùng một thư mục giao khách.
   */
  const fps = settings.fpsRa ?? normaliseHinh?.fps ?? probe?.video?.fps;
  if (fps && Number.isFinite(fps)) args.push('-r', fps.toFixed(6).replace(/0+$/, '').replace(/\.$/, ''));

  // 4:2:0 8-bit — the only combination every player and every downstream tool accepts.
  /* GIỮ 10-BIT (HM-FC-16): HEVC Main10 trên VideoToolbox khi lô bật — CÙNG câu `muoiBitHieuLuc` mà đuôi chuỗi
     màu nguồn hỏi, nên `-pix_fmt` và `format=` cuối chuỗi không nói hai độ sâu. Tắt/vắng ⇒ trùng từng byte. */
  if (!wantsProres) {
    if (muoiBitHieuLuc(settings, hwEncoder)) args.push(...CO_NEN_MUOI_BIT);
    else args.push('-pix_fmt', 'yuv420p');
  }

  // Audio is cheap to re-encode and AAC is universally accepted; copying it can fail when the cut
  // point falls mid-frame.
  args.push(...tiengGiaoKhachArgs(kenhRa, settings.haStereo === true));

  return args;
}

/*
 * Thêm `-b:v` vào danh sách là an toàn vì phép quét trả về cờ ĐẦU TIÊN gặp trong ARGV: ở chế độ CRF
 * hai nhánh chip mang `-b:v 0` đứng SAU `-cq`/`-global_quality` (cờ «bỏ mục tiêu bitrate» của
 * chúng), nên câu trả lời của hai nhánh ấy không đổi. Ở chế độ bitrate thì không nhánh nào sinh cờ
 * chất lượng nữa, và giao diện phải in ra `-b:v 8000k` chứ không phải một ô trống: người dùng đang
 * ghim một con số cho đài, và màn hình phải nói đúng con số sẽ chạy.
 */
const CO_CHAT_LUONG: readonly string[] = ['-crf', '-q:v', '-cq', '-global_quality', '-qp_i', '-b:v'];

/**
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * CỜ CHẤT LƯỢNG THẬT SỰ SẼ VÀO ARGV — để giao diện in ra CÁI SẼ CHẠY, không chép lại luật
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Hộp thoại RENDER phải nói ra người dùng đang đi đường nào: `-crf` CHỈ có nghĩa trên đường phần
 * mềm; trên chip VideoToolbox cùng con số ấy đi vào `-q:v` theo một thang KHÁC HẲN (nấc 18/20/26 ⇒
 * `-q:v 75/72/64`). Để «22» ở hai đường trông như một thứ là cái nhãn nói dối.
 *
 * VÌ SAO LÀ MỘT HÀM Ở ĐÂY CHỨ KHÔNG PHẢI HAI DÒNG `if` TRONG COMPONENT: luật «chip nào ăn cờ nào»
 * nằm trọn trong `encodeArgs`, với BỐN nhánh chip (videotoolbox · nvenc · qsv · amf) cộng nhánh
 * phần mềm. Chép bảng ấy sang React là một bản sao thứ hai sẽ lệch ngay lần đầu ai đó sửa một
 * nhánh — mà lệch ở đây KHÔNG làm đỏ gate nào: file ra vẫn đúng, chỉ dòng chữ trên màn hình sai.
 * Nên hàm này GỌI THẲNG `encodeArgs` rồi ĐỌC LẠI argv nó vừa dựng: giao diện không thể nói khác
 * argv, vì nó đọc chính argv.
 *
 * Trả `null` khi bộ nén không có cờ chất lượng nào — hôm nay đúng một trường hợp: ProRes 422 HQ
 * ghi ở mức cố định theo `-profile:v 3` và không đọc `settings.quality`. Giao diện PHẢI khoá ô
 * chọn lúc ấy chứ không để nó bấm được mà không làm gì (luật app cấm nút giả).
 */
export function coChatLuongThuc(
  settings: Pick<RenderSettings, 'encoder' | 'quality'> &
    Partial<Pick<RenderSettings, 'bitrateRa'>>,
  hwEncoder: HwEncoder | null,
): { co: string; giaTri: string } | null {
  // Đường dẫn/mốc thời gian rỗng: `encodeArgs` không đọc chúng, nó chỉ đọc `settings`, `hwEncoder`
  // và `probe`. Không truyền `probe` ⇒ không có `-r`, cũng không ảnh hưởng cờ chất lượng.
  const args = encodeArgs({
    inputPath: '',
    outputPath: '',
    start: 0,
    end: 0,
    mode: 'precise',
    settings: { ...settings, overwrite: true },
    hwEncoder,
  });
  for (let i = 0; i < args.length - 1; i += 1) {
    if (CO_CHAT_LUONG.includes(args[i])) return { co: args[i], giaTri: args[i + 1] };
  }
  return null;
}

function isMp4Like(path: string): boolean {
  return /\.(mp4|m4v|mov)$/i.test(path);
}

/**
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * BỘ NÉN NÀO CHUI VỪA HỘP CHỨA NÀO — BẢNG THUẦN, ĐO BẰNG SIDECAR THẬT, KHÔNG ĐOÁN
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Bảng này đặt CẠNH `encodeArgs` cố ý: nó mô tả đúng cái mà `encodeArgs` vừa chọn. Để nó ở
 * `mediaExportService` (nơi ghép tên file) là hai vật cùng mang một sự thật, và vật ghép tên
 * sẽ không bao giờ biết bộ nén thật sự sẽ ghi ra gì.
 *
 * Đo bằng CHÍNH argv của `buildCutArgs` ra từng đuôi trên sidecar `ffmpeg-aarch64-apple-darwin`:
 * đuôi CHỞ ĐƯỢC là đúng các tập dưới đây, mọi đuôi khác thử đều CHẾT. Câu báo của FFmpeg ở ba ca
 * hay gặp nhất — không ai đọc nổi, và không chỗ nào trên màn chỉ ra rằng chỉ cần đổi ô «Hộp chứa»:
 *   · .mxf  «Codec 'aac' (86018) is not supported by the bitstream filter 'pcm_rechunk'»
 *   · .webm «Only VP8 or VP9 or AV1 video and Vorbis or Opus audio … are supported for WebM»
 *   · prores→.mp4 «Could not find tag for codec prores in stream #0»
 *
 * ĐUÔI KHÔNG CÓ TRONG BẢNG ⇒ HẠ VỀ NHÀ AN TOÀN, không đoán là nó chở được. Cùng nếp «không biết
 * thì đừng đoán» của cả kho.
 */
const HOP_CHUA_CHO_NEN: Record<'h264' | 'hevc' | 'prores', { duoi: ReadonlySet<string>; nhaAnToan: string }> = {
  h264: {
    duoi: new Set(['mp4', 'm4v', 'mov', 'mkv', 'mts', 'm2ts', 'ts', 'avi', 'wmv', 'flv', '3gp', 'asf', 'f4v']),
    nhaAnToan: '.mp4',
  },
  hevc: {
    duoi: new Set(['mp4', 'mov', 'mkv', 'mts', 'm2ts', 'ts', 'avi', 'flv']),
    nhaAnToan: '.mp4',
  },
  prores: {
    duoi: new Set(['mov', 'mkv', 'mts', 'm2ts', 'ts', 'avi', 'wmv', 'asf']),
    nhaAnToan: '.mov',
  },
};

/**
 * ĐUÔI FILE RA cho một lượt NÉN LẠI — đuôi mong muốn nếu nó chở nổi bộ nén, không thì nhà an toàn.
 *
 * CHỈ dùng cho đường `precise`. Đường `-c copy` không đi qua đây và KHÔNG được đi qua đây: remux
 * không đụng bitstream nên hộp chứa của nguồn luôn chở được chính nó, và đổi đuôi ở đó là làm cả
 * kho clip cũ đổi tên mà không có lý do nào.
 *
 * `duoiMongMuon` nhận cả `.mp4` lẫn `mp4`, hoa hay thường.
 */
export function duoiRaKhiNenLai(
  encoder: RenderSettings['encoder'],
  duoiMongMuon: string,
): { duoi: string; doi: boolean } {
  const ho: 'h264' | 'hevc' | 'prores' =
    encoder === 'prores' ? 'prores' : encoder === 'hevc' ? 'hevc' : 'h264';
  const bang = HOP_CHUA_CHO_NEN[ho];
  const tran = duoiMongMuon.replace(/^\./, '').toLowerCase();
  if (bang.duoi.has(tran)) return { duoi: `.${tran}`, doi: false };
  return { duoi: bang.nhaAnToan, doi: bang.nhaAnToan !== `.${tran}` };
}

/**
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * TIẾNG GIAO KHÁCH NÉN THẾ NÀO — MỘT VẬT, KHÔNG BA BẢN CHÉP TAY
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Ba đường dùng nó trên MỘT lô: `encodeArgs` (mọi clip), lượt trộn bed cuối `buildBedMixArgs`
 * (file giao khách của một nhóm gộp) và mẩu nghe thử `buildNgheThuArgs` (thứ người dựng nghe để
 * quyết khử ồn). Nâng con số ở một bản chép mà quên hai bản kia là nghe thử một băng rồi nhận một
 * băng khác — và KHÔNG một exit code nào khác 0. Chỗ để nâng con số lên (Premiere giao 384k,
 * Resolve 320k) chỉ có MỘT.
 *
 * BỐ CỤC KÊNH (TAY-A3, chốt 26/09): GIỮ bố cục của luồng ra, bitrate theo SỐ KÊNH (`BITRATE_AAC_THEO_KENH`).
 * `kenhRa` là số kênh của luồng tiếng RA — nhánh `-map 0:a:0?` thẳng từ nguồn, và (F2) nhánh chỉ có hiệu ứng
 * tiếng gốc trên nguồn vòm (`kenhVomGiuDuoc`), mang số kênh nguồn; nhánh trộn kết ở `AUDIO_MIX_FORMAT` (stereo),
 * nên vắng ⇒ 192k như cũ, argv không nhích một byte. Hạ stereo (`-ac 2`) CHỈ khi lô bật `haStereo` — không bao
 * giờ im lặng.
 * `-ar 48000` cũng KHÔNG đặt ở đây: khổ mẫu tiếng chung là việc của `ConcatNormalisation`
 * (xem `khoTiengCuaManh`), đặt cả hai chỗ là hai vật lại cùng mang một sự thật.
 */
function tiengGiaoKhachArgs(kenhRa?: number, haStereo = false): string[] {
  if (haStereo && kenhRa !== undefined && kenhRa > 2) return ['-c:a', 'aac', '-ac', '2', '-b:a', '192k'];
  return ['-c:a', 'aac', '-b:a', `${bitrateAacTheoKenh(kenhRa)}k`];
}

/**
 * BẢNG BỐ CỤC ĐƯỢC HỖ TRỢ — kbps AAC theo số kênh (TAY-A3). Đo sidecar 8.1.2, bộ nén `aac` (không PCE,
 * PCE làm MẤT nhãn 3.0/4.0/5.0/5.1/7.1), 26/09, lặp lại bằng `check:cut:xuatchuan` (mọi bố cục chạy thật):
 *
 *   kênh  giữ NGUYÊN nhãn (ffprobe đọc lại)   giữ số kênh, nhãn đọc «unknown»          kbps
 *    1    mono                                  —                                         192  (như cũ)
 *    2    stereo                                —                                         192  (như cũ)
 *    3    2.1 · 3.0 · 3.0(back)                 —                                         256
 *    4    4.0 · quad                            quad(side) · 3.1                          384
 *    5    5.0                                   5.0(side) · 4.1                           448
 *    6    5.1                                   5.1(side) · 6.0 · 6.0(front) · hexagonal   512  (chốt)
 *    7    —                                     6.1 · 7.0 (mọi biến thể)                  576
 *    8    7.1                                   7.1(wide…) · octagonal                    640
 *
 * Ngoài bảng — bộ nén TỪ CHỐI («Unsupported channel layout», mã 234), clip đỏ có lời chỉ lối ra (bật «Hạ về
 * stereo» cho lô, `explainCutFailure`), không hạ lén: bố cục có kênh TRẦN (5.1.2 · 7.1.2 · 22.2) VÀ mọi nguồn
 * > 8 kênh (đo sidecar 26/09: 9 · 10 · 12 · 16 kênh — ffmpeg đọc 16 kênh máy thu hiện trường thành «9.1.6» — đều
 * đỏ; `check:cut:xuatchuan` E7/E8). Nên > 8 kênh xin trần 8 kênh (640k): con số chỉ để argv hợp lệ tới được lời
 * từ chối, không có file nào ra theo nó. Chế độ copy không qua đây: tiếng giữ nguyên từng byte.
 */
export const BITRATE_AAC_THEO_KENH: Readonly<Record<number, number>> = {
  1: 192, 2: 192, 3: 256, 4: 384, 5: 448, 6: 512, 7: 576, 8: 640,
};

/** kbps cho `kenhRa` kênh; vắng/không hợp lệ ⇒ 192 (stereo — đúng số của mọi đường trước TAY-A3). */
export function bitrateAacTheoKenh(kenhRa?: number): number {
  if (kenhRa === undefined || !Number.isInteger(kenhRa) || kenhRa < 1) return BITRATE_AAC_THEO_KENH[2];
  return BITRATE_AAC_THEO_KENH[Math.min(kenhRa, 8)];
}

/*
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * HEVC VÀO HỌ MP4 PHẢI MANG `-tag:v hvc1` — MỘT VẬT DUY NHẤT MANG LUẬT NÀY BÊN TS
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Muxer mp4 của FFmpeg ghi tag mặc định `hev1`. AVFoundation — lớp mà QuickTime, Finder,
 * Quick Look, Ảnh, Safari VÀ thẻ `<video>` của WKWebView (khung xem trước của chính app này)
 * đều đi qua — KHÔNG mở nổi `hev1`: file đúng từng byte theo ffprobe, mọi trình phát trên máy
 * im lặng từ chối. Đo bằng AVAssetImageGenerator: cả `hevc_videotoolbox` lẫn `libx265` ra `hev1`
 * ⇒ «Cannot Open»; cùng argv + `-tag:v hvc1` ⇒ mở được.

 * KHÔNG đẩy cho mkv: Matroska không có ô tag kiểu mp4, cờ này ở đó là thừa (và làm argv của
 * container khác nhích vô cớ). KHÔNG đẩy cho H.264/ProRes: chúng có tag riêng đã đúng. */
function hevcTagArgs(videoCodec: string, outputPath: string): string[] {
  const laHevc = videoCodec.startsWith('hevc') || videoCodec === 'libx265';
  return laHevc && isMp4Like(outputPath) ? ['-tag:v', 'hvc1'] : [];
}

/**
 * Nối các MẢNH của một nhóm merge thành một file — concat demuxer, stream copy.
 *
 * `listPath` là file danh sách do `stage_concat_list` (Rust) ghi, mỗi dòng `file '<mảnh>'`.
 * `-safe 0` vì danh sách chứa đường dẫn tuyệt đối (sân tạm của app, đã được Rust ép nằm trong
 * đó). `-c copy` là ĐIỀU KIỆN, không phải tối ưu: các mảnh phải đồng nhất tham số codec trước
 * khi vào đây — engine/native.ts ép «≥1 mảnh precise ⇒ cả nhóm precise» (cùng encodeArgs ⇒ cùng
 * SPS/PPS), còn all-copy thì vốn cùng source. Trộn mảnh copy với mảnh precise trong một danh
 * sách là file ra vỡ ở mối nối — đừng nới quy tắc đó rồi mong concat gánh.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * `ghiDe` — VÌ SAO THAM SỐ NÀY KHÔNG ĐƯỢC MẶC ĐỊNH LÀ `-y` (gate `check:cut:ghide`)
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Lệnh này ghi ra HAI loại đích khác hẳn nhau:
 *   · nhóm CÓ nhạc/chuẩn âm ⇒ đích là `duongNoi`, một file TRUNG GIAN trong sân tạm của app.
 *     Sân tạm là của app, retry hạ bậc phải ghi đè được ⇒ luôn `-y`.
 *   · nhóm KHÔNG có lượt cuối ⇒ đích chính là FILE GIAO NGƯỜI DÙNG trong thư mục xuất. Ép `-y`
 *     ở đây là xuất lại một nhóm cùng tên THAY MẤT bản cũ trong khi công tắc «Overwrite
 *     existing files» của CUT_CONFIG đang TẮT — đúng thứ mà công tắc ấy sinh ra để cấm.
 *
 * Vì thế người gọi PHẢI nói ra đích thuộc loại nào; `nhomGop.argvNoiNhom` là chỗ duy nhất biết
 * (`keHoach.duongNoi !== null` ⇒ sân tạm). `-n` gặp file có sẵn thì FFmpeg 8.1.2 thoát 0 và
 * KHÔNG ghi — `spawn_and_track` (src-tauri/src/cut.rs) đã bắt đúng ca ấy bằng «size+mtime không
 * đổi» và chuỗi "already exists", nên nó nổi lên thành lỗi có lời chứ không thành «đã xong».
 */
export function buildConcatArgs(listPath: string, outputPath: string, ghiDe = true): string[] {
  const args = [
    ghiDe ? '-y' : '-n',
    '-hide_banner',
    '-loglevel',
    'error',
    '-stats',
    '-f',
    'concat',
    '-safe',
    '0',
    '-i',
    listPath,
    '-c',
    'copy',
  ];
  if (isMp4Like(outputPath)) {
    // Cùng lý do với buildCutArgs: file bắt đầu phát được trước khi tải xong.
    args.push('-movflags', '+faststart');
  }
  args.push(outputPath);
  return args;
}

/**
 * MỘT MẨU NGHE THỬ — 10 giây tiếng của một clip, đã qua ĐÚNG chuỗi lọc mà lượt render sẽ dùng.
 *
 * Khử ồn là thứ MÁY KHÔNG CHẤM ĐƯỢC. Đo `ebur128` cho biết ồn nền tụt bao nhiêu LU, nhưng câu
 * quyết định là «tiếng vọng nhà thờ còn không?» — và câu ấy chỉ có tai trả lời. Bắt người dựng
 * render cả băng 40 phút rồi mới nghe được một nấc là bắt anh trả 40 phút cho mỗi lần đoán sai.
 *
 * ĐI QUA `sourceAudioSteps`, KHÔNG DỰNG CHUỖI RIÊNG: một bản chép tay ở đây nghĩa là mẩu nghe thử
 * và file giao khách đi qua hai chuỗi lọc khác nhau — duyệt một thứ rồi nhận một thứ khác, và
 * không exit code nào khác 0.
 *
 * CHỈ TIẾNG, KHÔNG HÌNH (`-map [asrc]` và không map hình nào): mẩu này để NGHE. Kèm hình là
 * encode lại 10 giây video 4K cho một việc không ai nhìn — và một nút chậm là một nút không ai
 * bấm lần thứ hai.
 *
 * `fx === undefined` là bản GỐC, và nó là nửa còn lại của phép nghe: một mẩu đã khử ồn nghe một
 * mình thì lúc nào cũng «có vẻ ổn». Phải nghe A/B mới biết cái gì đã mất.
 */
export function buildNgheThuArgs(request: {
  inputPath: string;
  outputPath: string;
  /** Giây bắt đầu TRONG NGUỒN. */
  start: number;
  /** Dài bao nhiêu giây. */
  lengthSec: number;
  /** Hiệu ứng tiếng của clip, hay `undefined` cho bản gốc để so sánh. */
  fx: SourceAudioFx | undefined;
}): string[] {
  const { inputPath, outputPath, start, lengthSec, fx } = request;
  return [
    '-y',
    '-hide_banner',
    '-loglevel',
    'error',
    '-stats',
    '-ss',
    toFFmpegTime(Math.max(0, start)),
    '-i',
    inputPath,
    '-t',
    toFFmpegTime(Math.max(0.1, lengthSec)),
    '-filter_complex',
    `[0:a]${sourceAudioSteps(fx, lengthSec).join(',')}[asrc]`,
    '-map',
    '[asrc]',
    ...tiengGiaoKhachArgs(),
    outputPath,
  ];
}

/** Bề ngang của ô mẫu màu, tính bằng pixel. Ô nằm trong cột phải ~300 px; 480 đủ cho màn Retina. */
export const RONG_O_MAU = 480;

/**
 * MỘT KHUNG HÌNH, ĐÃ ÁP LUT — argv của ô mẫu màu.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * DÙNG CHUNG `chuoiLut` VỚI LƯỢT RENDER, VÀ ĐÓ LÀ CẢ GIÁ TRỊ CỦA Ô NÀY
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Ô mẫu tồn tại để trả lời «màu này trông thế nào TRÊN CẢNH NÀY» trước khi người dựng cam kết cả lô.
 * Một ô mẫu vẽ bằng một phép xấp xỉ khác (WebGL, canvas, một bảng màu chép tay) trả lời một câu
 * KHÁC — và nó sai theo một chiều không ai kiểm được, vì hai đường không bao giờ gặp nhau. Ở đây
 * ô mẫu đi qua CHÍNH `lut3d` với CHÍNH cường độ mà `planAddIns` sẽ dựng, nên nó chỉ có thể sai
 * cùng lúc với file ra.
 *
 * ÁP LUT TRƯỚC RỒI MỚI THU NHỎ, không đảo lại dù thu nhỏ trước thì nhanh hơn: đảo lại là lấy
 * trung bình màu TRƯỚC khi tra bảng, tức một phép toán khác phép toán của lượt render. Cái giá
 * đúng bằng một khung hình 4K qua `lut3d` — vài chục mili giây, nằm gọn trong ngân sách 300 ms.
 *
 * `cubePath` là đường ĐÃ DỌN SÂN; `null` cho ô GỐC (vế so sánh). Người gọi không tự nối đường từ
 * id — xem `LutAddIn.cubePath`.
 */
export function buildXemThuMauArgs(request: {
  inputPath: string;
  outputPath: string;
  /** Giây TRONG NGUỒN. */
  atSec: number;
  /** LUT đã dọn sân, hay `null` để lấy khung gốc. */
  lut: (LutAddIn & { cubePath: string }) | null;
  /**
   * Chín núm chỉnh màu, hay `null`/vắng cho khung GỐC.
   *
   * ĐI QUA CHÍNH `chuoiChinhMau` MÀ LƯỢT RENDER DÙNG, và ĐÚNG THỨ TỰ ấy (chỉnh màu → LUT): ô mẫu
   * tồn tại để trả lời «cảnh này sẽ ra thế nào», nên nó chỉ có giá trị khi nó không thể lệch với
   * file ra. Dựng một đường thứ hai ở đây — dù chỉ là đảo hai mắt lọc cho tiện — là biến ô mẫu
   * thành một phép xấp xỉ sai theo một chiều không ai kiểm được.
   */
  mau?: ChinhMau | null;
  /**
   * Chuỗi MÀU NGUỒN của clip (`chuoiMauNguon` — HDR→BT.709 / ghi đè dải), hay `null`/vắng. Cùng chỗ đứng với lượt
   * render: TRƯỚC chỉnh màu và LUT. Vắng ⇒ argv trùng từng byte hôm qua.
   */
  mauNguon?: string | null;
}): string[] {
  const { inputPath, outputPath, atSec, lut, mau, mauNguon } = request;
  const dungDuoc = lut ? lutDungDuoc(lut) : null;

  const chains: string[] = mauNguon ? [`[0:v]${mauNguon}[vsrc]`] : [];
  const vao = mauNguon ? 'vsrc' : '0:v';
  const cumMau = chuoiChinhMau(mau, vao, 'vmau');
  chains.push(...cumMau);
  const sauMau = cumMau.length > 0 ? 'vmau' : vao;
  if (dungDuoc) chains.push(...chuoiLut(dungDuoc, sauMau, 'vlut'));
  chains.push(`[${dungDuoc ? 'vlut' : sauMau}]scale=${RONG_O_MAU}:-2[vout]`);

  return [
    '-y',
    '-hide_banner',
    '-loglevel',
    'error',
    // Fast seek trước `-i`, đúng lẽ với `buildCutArgs`: một cú seek giải mã từ 0 trên file 20 GB
    // là ô mẫu mất vài phút thay vì vài trăm mili giây.
    '-ss',
    toFFmpegTime(Math.max(0, atSec)),
    '-i',
    inputPath,
    '-frames:v',
    '1',
    '-filter_complex',
    chains.join(';'),
    '-map',
    '[vout]',
    // PNG chứ không JPEG: ô mẫu này để CHẤM MÀU, và nhiễu nén của JPEG rơi đúng vào vùng chuyển
    // sắc — chỗ mà một LUT gắt tự tố cáo mình. Một khung 480 px thì PNG cũng chỉ vài trăm KB.
    // `-update 1` ngăn image2 muxer hiểu nhầm `%d` trong tên file thành mẫu chuỗi ảnh.
    '-update',
    '1',
    '-c:v',
    'png',
    outputPath,
  ];
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
 * CHUẨN ÂM LƯỢNG CẢ BĂNG — `loudnorm` HAI LƯỢT
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Để mọi bản giao ra cùng một mức to nhỏ.
 *
 * ── VÌ SAO HAI LƯỢT, KHÔNG PHẢI MỘT ────────────────────────────────────────────────────────
 * Một lượt `loudnorm` chạy chế độ ĐỘNG: nó vừa đi vừa đoán. Trên băng lễ có đoạn im lặng dài
 * rồi organ vào, nó BƠM TIẾNG ỒN NỀN LÊN trong đoạn im lặng rồi thụt xuống khi organ vào — nghe
 * rõ, và không một con số nghiệm thu nào tố cáo. Lượt 1 đọc hết file để ĐO; lượt 2 nạp lại số đo
 * và chạy `linear=true`, tức một hệ số khuếch đại DUY NHẤT cho cả băng.
 *
 * ⚠️ `linear=true` LÀ CẢ LÝ DO TỒN TẠI CỦA LƯỢT HAI. Bỏ quên nó là trả tiền cho lượt đo rồi nhận
 * đúng cái hỏng của một lượt — và `ebur128` đo lại vẫn ra −14, tức KHÔNG phép đo nào bắt được.
 * Chỉ gate argv bắt được, và `check:cut:amluong` có phép đó.
 *
 * ⚠️ CHỈ BỐN THAM SỐ MANG TIỀN TỐ `measured_`. Cái thứ năm tên là `offset` (nạp từ
 * `target_offset` của JSON), KHÔNG phải `measured_offset`. Hai cách viết sai hỏng theo hai kiểu
 * khác hẳn nhau:
 *   · GÕ `measured_offset` ⇒ ffmpeg TỪ CHỐI cả lệnh («Option not found», exit 8). Ồn ào — reel
 *     không ra file, thấy ngay.
 *   · BỎ QUÊN `offset` ⇒ ffmpeg chạy ÊM, exit 0, và kết quả lệch đúng bằng con số ấy. Trên mẫu
 *     hiền (`target_offset` gần 0) `ebur128` đo lại không thấy gì; chỉ lộ ra trên băng có offset lớn.
 * Vì thế phép của gate là «đúng bốn `measured_` VÀ có `:offset=`», chứ không phải chỉ đếm tên.
 */

/**
 * HAI ĐÍCH, VÀ VÌ SAO MẶC ĐỊNH LÀ −14 CHỨ KHÔNG −23.
 *
 * Băng đi lên MẠNG (YouTube · Facebook · TikTok), không lên sóng truyền hình. Cả ba
 * nền tảng ấy chuẩn hoá về khoảng −14 LUFS. Giao ở −23 (chuẩn phát sóng EBU R128) thì nền tảng
 * KÉO TO LÊN 9 dB, và thứ nó kéo to gồm cả tiếng gió, tiếng ho của khách, tiếng ghế kéo.
 *
 * `TP=-1.5` chứ không `-1.0` ở nhánh mạng: mọi nền tảng đều nén lại sang AAC/Opus, và nén lossy
 * làm đỉnh VỌT LÊN so với file gốc. 1,5 dB là khoảng đệm. Nhánh phát sóng giữ `-1.0` vì đó là
 * trần của chính chuẩn R128 và bên nhận không nén lại lần nữa.
 *
 * `LRA=11` giữ được tương phản giữa lời thề thì thầm và tiếng vỗ tay — ép chặt hơn là băng lễ
 * nghe như quảng cáo.
 *
 * CHUỖI GHI THẲNG, KHÔNG NỘI SUY SỐ — cùng luật với `THAM_SO_KHU_ON`: fixture argv so TỪNG BYTE,
 * và một `${-1.5}` là một chỗ để `-1.5` biến thành `-1,5` hay `-1.500000001` sau một lần dọn.
 */
const DICH_AM_LUONG: Record<MucAmLuong, string> = {
  mang: 'I=-14:TP=-1.5:LRA=11',
  phatsong: 'I=-23:TP=-1.0:LRA=11',
};

/** Đích chuẩn âm lượng + số đo của lượt 1 (vắng = chưa đo). */
export interface ChuanAmLuong {
  muc: MucAmLuong;
  /** Kết quả lượt ĐO. `null` = chưa đo ⇒ lượt ghi KHÔNG cắm `loudnorm` (xem `NgoTronCuoi`). */
  doDuoc?: SoDoAmLuong | null;
}

/**
 * Số đo của lượt 1, GIỮ NGUYÊN CHUỖI ffmpeg đã in ra.
 *
 * Chuỗi chứ không `number`: đọc `"-41.75"` ra số rồi in lại có thể thành `-41.75000000000001`,
 * và argv của lượt hai là thứ fixture so từng byte. Không phép tính nào cần làm trên mấy con số
 * này — chúng chỉ đi từ stderr của lượt 1 vào argv của lượt 2.
 */
export interface SoDoAmLuong {
  /** `input_i` — độ to tích hợp đo được (LUFS). */
  i: string;
  /** `input_tp` — đỉnh thật đo được (dBTP). */
  tp: string;
  /** `input_lra` — dải động đo được (LU). */
  lra: string;
  /** `input_thresh` — ngưỡng cổng đo được (LUFS). */
  thresh: string;
  /** `target_offset` — ĐI VÀO THAM SỐ TÊN `offset`, không phải `measured_offset`. */
  offset: string;
}

/** Một mắt `loudnorm`: chế độ ĐO in JSON, chế độ GHI nạp lại số đo và khoá `linear=true`. */
function matLoudnorm(chuanAm: ChuanAmLuong, che: 'ghi' | 'do'): string {
  const goc = `loudnorm=${DICH_AM_LUONG[chuanAm.muc]}`;
  if (che === 'do') return `${goc}:print_format=json`;
  const d = chuanAm.doDuoc;
  if (!d) throw new Error('matLoudnorm(ghi) called without measurements.');
  return (
    `${goc}:linear=true:measured_I=${d.i}:measured_TP=${d.tp}:measured_LRA=${d.lra}` +
    `:measured_thresh=${d.thresh}:offset=${d.offset}`
  );
}

/**
 * LƯỢT 1 — ĐO, không ghi một byte nào lên đĩa.
 *
 * CÙNG ĐỒ THỊ LỌC với lượt ghi, và đó là điểm mấu chốt: đo phải đo ĐÚNG thứ sẽ được ghi ra. Đo
 * trên file đã nối rồi ghi ra file đã nối CỘNG nhạc nền là đo một băng khác. Vì cùng một hàm
 * dựng cả hai lượt nên hai đồ thị không thể lệch nhau — không có bản chép tay thứ hai để quên.
 */
export function buildDoAmLuongArgs(request: NgoTronCuoi): string[] {
  return dungLuotCuoi(request, 'do');
}

/**
 * Đọc JSON `loudnorm` in ra ở cuối stderr của lượt ĐO.
 *
 * Cắt từ dấu `{` CUỐI CÙNG: stderr của lượt đo còn có banner, dòng `Stream mapping`, dòng
 * `[Parsed_loudnorm_0 @ 0x…]` — và cái ngoặc nhọn đầu tiên trong đó có thể thuộc về bất cứ thứ
 * gì. Bản JSON là thứ CUỐI CÙNG filter in trước khi ffmpeg thoát.
 *
 * TRẢ `null` KHI MỘT SỐ ĐO KHÔNG HỮU HẠN, chứ không cố nạp bừa. Một file đã nối hoàn toàn im
 * lặng (nguồn câm, hoặc cả lô tắt tiếng) cho `input_i = "-inf"`; nhét `-inf` vào lượt hai là
 * ffmpeg từ chối cả lệnh và mất luôn file ra. Người gọi thấy `null` thì bỏ chặng chuẩn âm
 * và vẫn giao được băng — xem `native.ts`.
 */
export function docSoDoAmLuong(text: string): SoDoAmLuong | null {
  const mo = text.lastIndexOf('{');
  const dong = text.lastIndexOf('}');
  if (mo === -1 || dong === -1 || dong < mo) return null;

  let raw: unknown;
  try {
    raw = JSON.parse(text.slice(mo, dong + 1));
  } catch {
    return null;
  }
  if (typeof raw !== 'object' || raw === null) return null;
  const bang = raw as Record<string, unknown>;

  const lay = (ten: string): string | null => {
    const v = bang[ten];
    if (typeof v !== 'string') return null;
    // `Number.isFinite(Number('-inf'))` là false — đúng cái cần chặn. Chuỗi rỗng cho `Number('')`
    // ra 0 (hữu hạn!), nên phải hỏi riêng.
    const s = v.trim();
    if (s === '' || !Number.isFinite(Number(s))) return null;
    return s;
  };

  const i = lay('input_i');
  const tp = lay('input_tp');
  const lra = lay('input_lra');
  const thresh = lay('input_thresh');
  const offset = lay('target_offset');
  if (i === null || tp === null || lra === null || thresh === null || offset === null) return null;
  return { i, tp, lra, thresh, offset };
}

/**
 * LƯỢT TRỘN NHẠC CUỐI CÙNG — một lệnh, một dải nhạc liền mạch, trên file ĐÃ NỐI.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * BA QUYẾT ĐỊNH, MỖI CÁI LÀ MỘT BẤT BIẾN CHỨ KHÔNG PHẢI MỘT TUỲ CHỌN
 * ══════════════════════════════════════════════════════════════════════════════════════════
 *
 * 1. **`-c:v copy` — HÌNH KHÔNG ĐƯỢC ĐỤNG TỚI MỘT BIT NÀO.** Lượt này sinh ra để chữa ÂM THANH;
 *    encode lại hình ở đây là bắt người dựng trả giá chất lượng cho một lỗi ở nhánh khác. Nhờ
 *    thế nhóm all-copy vẫn là all-copy: 17 mảnh copy → concat copy → lượt này copy hình, và
 *    tổng chi phí chỉ là một lần encode AAC cho 30 giây nhạc.
 *
 * 2. **ĐÚNG MỘT `atrim` VÀ ĐÚNG MỘT CẶP `afade`.** Đây chính là chỗ hợp đồng sống hay chết:
 *    bed đi qua một chuỗi lọc DUY NHẤT, nên
 *    mẫu PCM ra khớp với nhạc gốc trên toàn dải (trừ hai đầu fade và hệ số volume). Gate
 *    `verify-highlight-nhac.ts` đo đúng điều đó bằng tương quan mẫu, không bằng lời.
 *
 * 3. **`amix` CHỈ XUẤT HIỆN KHI THẬT SỰ CÓ HAI NGUỒN ÂM.** `[0:a]` trong một filtergraph là lỗi
 *    cứng khi file không có track tiếng (reel dựng từ nguồn câm là ca thường), nên nhánh không
 *    giữ tiếng gốc KHÔNG hề nhắc tới `[0:a]`. Cùng bài học mà `planAddIns` đã học một lần.
 *
 * `probe` là probe của FILE ĐÃ NỐI khi có; vắng thì coi như CÓ tiếng gốc — cùng phía an toàn
 * với `planAddIns`: bỏ mất tiếng thật là lỗi im lặng, tham chiếu một track không có là lỗi ồn ào.
 */
export function buildBedMixArgs(request: NgoTronCuoi): string[] {
  return dungLuotCuoi(request, 'ghi');
}

/** Tham số của lượt cuối — dùng chung cho lượt ĐO và lượt GHI (xem `dungLuotCuoi`). */
export interface NgoTronCuoi {
  inputPath: string;
  outputPath: string;
  beds: readonly BedMix[];
  /** Bỏ tiếng gốc của file đã nối. */
  muteSource?: boolean;
  /**
   * Chính sách overwrite của THƯ MỤC XUẤT (gate `check:cut:ghide`) — `outputPath` của lượt trộn
   * cuối LUÔN là file giao người dùng, không bao giờ là sân tạm.
   *
   * Vắng = `true` để mọi người gọi cũ (gate, script kiểm) giữ nguyên argv; `duToanNhomGop` thì
   * BẮT BUỘC điền `settings.overwrite` vào đây — nếu không, nhóm có nhạc nền vẫn đè mất bản cũ
   * đúng như nhóm không nhạc từng đè. Lượt ĐO (`che === 'do'`) không đọc trường này: nó ghi ra
   * `-f null -`, không chạm một byte nào của đĩa.
   */
  ghiDe?: boolean;
  /** Có track tiếng trong file đã nối không. `null`/vắng = chưa đo ⇒ coi như CÓ. */
  hasSourceAudio?: boolean | null;
  /**
   * Chuẩn âm lượng cả băng. Vắng/`null` = không chuẩn, argv không đổi.
   *
   * `doDuoc` vắng ở lượt GHI nghĩa là «chưa đo» ⇒ hàm này KHÔNG cắm `loudnorm` vào. Cố ý: một
   * lượt `loudnorm` không có số đo là chế độ ĐỘNG, đúng cái hỏng mà hai lượt sinh ra để tránh —
   * thà không chuẩn còn hơn chuẩn kiểu bơm tiếng ồn nền lên trong đoạn im lặng.
   */
  chuanAm?: ChuanAmLuong | null;
}

function dungLuotCuoi(request: NgoTronCuoi, che: 'ghi' | 'do'): string[] {
  const { inputPath, outputPath, beds } = request;
  const chuanAm = request.chuanAm ?? null;
  if (beds.length === 0 && chuanAm === null) {
    throw new Error('buildBedMixArgs called with no bed.');
  }

  const keepSource = (request.hasSourceAudio ?? true) && !request.muteSource;
  if (beds.length === 0 && !keepSource) {
    // Không bed, không tiếng gốc ⇒ không có một mẫu âm nào để cân. Ném thay vì dựng một
    // filtergraph nhắc `[0:a]` trên file câm — ffmpeg giết cả lệnh, và thông điệp của nó không
    // nói được rằng lỗi nằm ở người gọi.
    throw new Error('buildBedMixArgs called with no audio at all.');
  }
  const chains: string[] = [];
  const labels: string[] = [];

  if (keepSource) {
    // Lượt trộn cuối chạy trên FILE ĐÃ NỐI, không trên một clip — không clip nào «sở hữu» nó, nên
    // nó KHÔNG mang hiệu ứng tiếng của clip nào cả. `undefined` ở đây là câu trả lời đúng, không
    // phải chỗ trống chờ điền: hiệu ứng theo clip đã nung vào từng mảnh TRƯỚC khi nối.
    // Không fx thì không có fade nào cần độ dài — 0 là «không có gì để kẹp», không phải độ dài reel.
    chains.push(`[0:a]${sourceAudioSteps(undefined, 0).join(',')}[asrc]`);
    labels.push('asrc');
  }

  // `-loglevel info` CHỈ ở lượt ĐO, và nó không phải chuyện thẩm mỹ: `loudnorm` in bản JSON số đo
  // ở mức INFO. Đo với sidecar 8.1.2 — cùng lệnh ở `-loglevel error` chạy xong sạch sẽ
  // và KHÔNG in một chữ nào, tức lượt hai sẽ không có số để nạp. Lượt GHI giữ nguyên `error`.
  const args: string[] = che === 'do'
    ? ['-hide_banner', '-loglevel', 'info', '-stats', '-i', inputPath]
    : [request.ghiDe === false ? '-n' : '-y', '-hide_banner', '-loglevel', 'error', '-stats', '-i', inputPath];

  beds.forEach((bed, index) => {
    args.push('-i', bed.path);
    // Bed dùng lại ĐÚNG `musicSteps` của nhánh add-in: một phép dựng chuỗi lọc, không hai bản
    // chép tay — hai bản là hai chỗ để `afade` lệch nhau và không ai so được bằng mắt.
    const steps = musicSteps({
      path: bed.path,
      startSec: bed.atSec,
      endSec: bed.atSec + bed.lengthSec,
      sourceOffsetSec: bed.sourceOffsetSec,
      volume: bed.volume,
      fadeInSec: bed.fadeInSec,
      fadeOutSec: bed.fadeOutSec,
      // Bao fade của bed dựng trên CẢ dải rồi mới cắt lấy lát của nhóm — hai số
      // này là toàn bộ phần «cắt chứ không tính lại», và chúng đi thẳng vào cùng `musicSteps`
      // mà đường clip dùng. Vắng ⇒ dải khít nhóm ⇒ không `atrim` thứ hai ⇒ argv y hệt trước.
      headCutSec: bed.headCutSec,
      fullDurationSec: bed.fullDurationSec,
      // Dải tách từ clip đổi tốc độ — cùng `musicSteps`, nên nhóm gộp retime y như clip lẻ.
      ...(bed.tocDo ? { tocDo: bed.tocDo } : {}),
      // Đường âm lượng của cả bed (HM-FC-28) — cùng `musicSteps`, nên nhóm gộp cong y như clip lẻ.
      ...(bed.duongCong ? { duongCong: bed.duongCong } : {}),
    });
    chains.push(`[${index + 1}:a]${steps.join(',')}[abed${index}]`);
    labels.push(`abed${index}`);
  });

  let audioLabel = labels[0];
  if (labels.length > 1) {
    // `duration=first` bám theo nhánh ĐẦU — tiếng gốc khi giữ, bed đầu khi không: cả hai đều dài
    // đúng bằng file ra, nên nhạc thừa không kéo dài file và nhạc thiếu không cắt cụt hình.
    chains.push(
      `${labels.map((label) => `[${label}]`).join('')}` +
        `amix=inputs=${labels.length}:duration=first:dropout_transition=0:normalize=0[amix]`,
    );
    audioLabel = 'amix';
  }

  // `loudnorm` LÀ MẮT CUỐI CÙNG, SAU `amix` — bất biến, và đây là chỗ nó được ghim.
  // Đặt trước `amix` là đo một thứ rồi ghi ra một thứ khác: số đo nói về tiếng gốc, còn file ra
  // là tiếng gốc CỘNG nhạc nền, và không một exit code nào tố giác chuyện đó.
  //
  // Thành một chặng RIÊNG trong filtergraph chứ không nối đuôi chuỗi trên: nhánh nào cũng có thể
  // là nhánh cuối (một mình tiếng gốc · một mình bed · `amix`), và nối đuôi thì mỗi nhánh phải
  // nhớ tự cắm — ba chỗ để quên một chỗ.
  if (chuanAm && (che === 'do' || chuanAm.doDuoc)) {
    chains.push(`[${audioLabel}]${matLoudnorm(chuanAm, che)}[anorm]`);
    audioLabel = 'anorm';
  }

  args.push('-filter_complex', chains.join(';'));
  if (che === 'do') {
    /* Lượt ĐO không ghi một byte nào: KHÔNG map hình (hình không cần giải mã để cân tiếng), ghi
       ra `null`. Nó vẫn phải ĐỌC HẾT file — đó là lý do chặng «Đang cân tiếng» phải có mặt trên
       thanh tiến độ, chứ không phải một khoảnh khắc app trông như treo.

       Map cả hình thì wall time gần như nhau nhưng CPU gần gấp ba (reel 1080p30 · 120 s: 7,0 s CPU so
       với 2,4 s; bảng số đo nền `docs/WS-FAST-CUT-XUAT.md` §7.1) — cái giá nằm ở chỗ nó giành lõi với
       những lane đang ENCODE cùng lúc. Vì thế `-map` chỉ nhắc nhãn ÂM. */
    args.push('-map', `[${audioLabel}]`, '-f', 'null', '-');
    return args;
  }
  args.push('-map', '0:v', '-map', `[${audioLabel}]`);
  // `-shortest` KHÔNG dùng: hình là thước đo của file này, và `duration=first` đã giữ nhánh âm
  // bám hình. `-shortest` thêm vào chỉ mở đường cho một bed ngắn hơn hình cắt cụt cả reel.
  args.push('-c:v', 'copy', ...tiengGiaoKhachArgs());
  if (isMp4Like(outputPath)) args.push('-movflags', '+faststart');
  args.push(outputPath);
  return args;
}

/**
 * REEL GHÉP CÓ TIẾNG VÒM SẼ HẠ VỀ STEREO Ở LƯỢT CUỐI — vì sao, hay `null` (lane FA, 26/09).
 *
 * Lượt cuối (`dungLuotCuoi`) đi `AUDIO_MIX_FORMAT` + `tiengGiaoKhachArgs()` ⇒ stereo 192k (chuỗi tiếng không đổi —
 * luật audio). Có lý do ⇒ CHẶN như `lyDoHaVomXuLy` (F2): hộp RENDER khoá nút, `runBulkExport` từ chối, tới khi người
 * dựng bật «Hạ tiếng vòm về stereo». Lượt cuối có khi nhóm có nhạc nền (bed) hoặc lô bật chuẩn âm lượng — cùng điều
 * kiện `duToanNhomGop` (mảnh vòm chưa tắt tiếng ⇒ luôn có âm để cân); gate `check:cut:hoprender` §M đối chiếu với
 * `ngoTronCuoi` thật. Lô đã bật «Hạ về stereo» (`haStereo`) ⇒ `null`: việc hạ đã tường minh.
 */
export function lyDoHaVomReel(
  item: {
    pieces?: ReadonlyArray<{ probe?: ProbeResult | null; addIns?: ClipAddIns | null }>;
    bedMix?: readonly BedMix[];
  },
  probeChung: ProbeResult | null | undefined,
  settings: Pick<RenderSettings, 'chuanAmLuong' | 'haStereo'>,
): { nhac: boolean; canAm: boolean } | null {
  if (!item.pieces?.length || settings.haStereo === true) return null;
  const coVom = item.pieces.some((m) =>
    m.addIns?.muteSource !== true && ((m.probe !== undefined ? m.probe : probeChung)?.audio?.channels ?? 0) > 2);
  const nhac = (item.bedMix?.length ?? 0) > 0;
  const canAm = settings.chuanAmLuong === true;
  return coVom && (nhac || canAm) ? { nhac, canAm } : null;
}

/**
 * TIẾNG VÒM CỦA CLIP / MẢNH KHÔNG GIỮ ĐƯỢC BỐ CỤC — vì sao, hay `null` (F2, 26/09; thay câu «chỉ nói ra» của fix2).
 *
 * Hạ kênh phải là lựa chọn TƯỜNG MINH: có lý do ⇒ hộp RENDER CHẶN nút (`resolvePrimary`) và `runBulkExport` từ chối
 * lô cho tới khi người dựng bật «Hạ tiếng vòm về stereo» (`haStereo` ⇒ `null`). Không suy ý từ việc thêm hiệu ứng,
 * không gỡ hiệu ứng. Clip vòm chỉ có hiệu ứng tiếng GỐC thì GIỮ bố cục (`kenhVomGiuDuoc`) ⇒ không lý do. Hai lý do:
 *   · `tron`     — clip/mảnh vòm trộn nhạc hay tiếng B-roll (hai bố cục vào một `amix`, ra stereo);
 *   · `chuanHoa` — reel ghép chuẩn hoá tiếng mọi mảnh về `KHO_MAU_TIENG_CHUNG` (stereo) vì nhiều nguồn · chuyển cảnh ·
 *                  mảnh lệch khổ tiếng (ba cửa `normaliseForConcat` của `duToanNhomGop`) mà có mảnh vòm.
 * Lượt cuối của reel (nhạc nền / chuẩn âm) là việc của `lyDoHaVomReel`. Gate `check:cut:hoprender` §N đối chiếu với
 * argv THẬT (`buildCutArgs` / mảnh của `duToanNhomGop`).
 * TIẾNG B-ROLL TRƯỚC LƯỢT DỌN SÂN: lớp bật tiếng mà chưa được `stagePlanTiengBroll` hỏi (`coTieng` vắng) tính là CÓ
 * trộn — hộp RENDER dựng dự báo trước khi có ffprobe; sau lượt hỏi, file câm mang `coTieng: false` và thôi tính.
 */
export function lyDoHaVomXuLy(
  item: {
    addIns?: ClipAddIns | null;
    pieces?: ReadonlyArray<{
      start: number;
      end: number;
      probe?: ProbeResult | null;
      addIns?: ClipAddIns | null;
      inputPath?: string;
      chuyenCanhRa?: ChuyenCanh | null;
    }>;
  },
  probeChung: ProbeResult | null | undefined,
  settings: Pick<RenderSettings, 'haStereo'>,
): { tron: boolean; chuanHoa: boolean } | null {
  if (settings.haStereo === true) return null;
  /* Lớp B-roll bật tiếng mà chưa hỏi ffprobe ⇒ coi như file có tiếng (dự báo trước lượt dọn sân). */
  const theoY = (a: ClipAddIns | null | undefined): ClipAddIns | null | undefined =>
    a?.videos?.some((v) => v.coTieng === undefined)
      ? { ...a, videos: a.videos.map((v) => (v.coTieng === undefined ? { ...v, coTieng: true } : v)) }
      : a;
  const manh = (item.pieces?.length ? item.pieces : [{ start: 0, end: 0, addIns: item.addIns }]).map((m) => ({ ...m, addIns: theoY(m.addIns) }));
  const probeCua = (m: { probe?: ProbeResult | null }) => (m.probe !== undefined ? m.probe : probeChung);
  // Cùng `coTiengCuaManh` của `duToanNhomGop`: không probe ⇒ coi như có tiếng.
  const kho = manh.map((m) => khoTiengCuaManh(m.addIns, probeCua(m) ? !!probeCua(m)?.audio : true));
  const vom = manh.map((m) => m.addIns?.muteSource !== true && (probeCua(m)?.audio?.channels ?? 0) > 2);
  const tron = manh.some((m, i) =>
    vom[i] && ((m.addIns?.music ?? []).some((t) => !!t.path) || (m.addIns?.videos ?? []).some(tiengBrollDungDuoc)));
  /* Cùng ba cửa `normaliseForConcat` của `duToanNhomGop` (nguồn qua `inputPath ?? ''` như `crossSource` của plan;
     chuyển cảnh qua CÙNG `kepChuyenCanh` + `doDaiRaCuaManh` mà `chuyenCanhDungDuoc` gọi). */
  const chuanHoaNhom =
    manh.length > 1 &&
    (new Set(manh.map((m) => m.inputPath ?? '')).size > 1 ||
      manh.some((m, i) => i + 1 < manh.length && kepChuyenCanh(m.chuyenCanhRa, doDaiRaCuaManh(m), doDaiRaCuaManh(manh[i + 1])) !== null) ||
      new Set(kho).size > 1);
  const chuanHoa = chuanHoaNhom && vom.some(Boolean);
  return tron || chuanHoa ? { tron, chuanHoa } : null;
}

/**
 * MỌI FILE CỦA LÔ MÀ TIẾNG VÒM SẼ PHẢI HẠ VỀ STEREO — một phép gom cho HAI người hỏi (F2): hộp RENDER (chặn nút, câu lý
 * do) và `runBulkExport` (từ chối lô). Mỗi người đưa phép giải probe của mình (`probeCua`), còn luật là CHÍNH
 * `lyDoHaVomXuLy` + `lyDoHaVomReel`. Rỗng khi lô đã bật «Hạ tiếng vòm về stereo».
 */
export function tiengVomPhaiHa<T extends Parameters<typeof lyDoHaVomXuLy>[0] & Parameters<typeof lyDoHaVomReel>[0]>(
  items: readonly T[],
  probeCua: (item: T) => ProbeResult | null | undefined,
  settings: Pick<RenderSettings, 'haStereo' | 'chuanAmLuong'>,
): Array<{ item: T; tron: boolean; chuanHoa: boolean; nhac: boolean; canAm: boolean }> {
  return items.flatMap((item) => {
    const p = probeCua(item);
    const xl = lyDoHaVomXuLy(item, p, settings);
    const rl = lyDoHaVomReel(item, p, settings);
    return xl || rl ? [{ item, tron: !!xl?.tron, chuanHoa: !!xl?.chuanHoa, nhac: !!rl?.nhac, canAm: !!rl?.canAm }] : [];
  });
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

// ─────────────────────────────────────────────────────────────────────────────
// Probe
// ─────────────────────────────────────────────────────────────────────────────

interface RawProbeStream extends MauLuongTho {
  index: number;
  codec_type?: string;
  codec_name?: string;
  width?: number;
  height?: number;
  r_frame_rate?: string;
  avg_frame_rate?: string;
  channels?: number;
  sample_rate?: string;
  start_time?: string;
}

/**
 * Parses `ffprobe -print_format json` output. Never throws; returns null when unusable.
 * The argv that produces it is Rust's (`cut.rs` › `probe_argv`, pinned by cargo test).
 */
export function parseProbeOutput(json: string): ProbeResult | null {
  let data: {
    format?: {
      duration?: string;
      size?: string;
      format_name?: string;
      bit_rate?: string;
      start_time?: string;
    };
    streams?: RawProbeStream[];
  };

  try {
    data = JSON.parse(json);
  } catch {
    return null;
  }

  if (!data.format && !data.streams) return null;

  const streams = (data.streams ?? []).map((s) => ({
    index: s.index,
    codecType: normaliseCodecType(s.codec_type),
    codecName: s.codec_name ?? 'unknown',
    width: s.width,
    height: s.height,
    fps: parseFrameRate(s.r_frame_rate) ?? parseFrameRate(s.avg_frame_rate),
    channels: s.channels,
    sampleRate: s.sample_rate ? Number(s.sample_rate) : undefined,
    /* HM-FC-15/16/36: ô màu CHỈ cho luồng hình, và chỉ khoá có giá trị — probe cũ/luồng tiếng giữ nguyên
       hình dạng object (fixture so sâu không lệch). */
    ...(s.codec_type === 'video' ? docMauLuong(s) : {}),
  }));

  // Mốc mẫu hình đầu — xem `ProbeResult.startTimeSec`. Lấy số LỚN HƠN giữa format và luồng
  // hình: có container ghi `format.start_time = 0` trong khi chính luồng v:0 mới bắt đầu muộn
  // (edit list nằm ở luồng). Chỉ nhận số hữu hạn và dương; mọi thứ khác quy về 0.
  const rawStart = Math.max(
    Number(data.format?.start_time ?? ''),
    Number((data.streams ?? []).find((s) => s.codec_type === 'video')?.start_time ?? ''),
  );

  return {
    durationSec: Number(data.format?.duration ?? 0) || 0,
    startTimeSec: Number.isFinite(rawStart) && rawStart > 0 ? rawStart : 0,
    sizeBytes: Number(data.format?.size ?? 0) || 0,
    formatName: data.format?.format_name ?? '',
    bitrateBps: Number(data.format?.bit_rate ?? 0) || 0,
    streams,
    video: streams.find((s) => s.codecType === 'video'),
    audio: streams.find((s) => s.codecType === 'audio'),
  };
}

function normaliseCodecType(value: string | undefined): ProbeStream['codecType'] {
  if (value === 'video' || value === 'audio' || value === 'subtitle' || value === 'data') return value;
  return 'other' as const;
}

/** `"30000/1001"` → 29.97. Returns undefined for the `"0/0"` ffprobe writes on non-video streams. */
function parseFrameRate(value: string | undefined): number | undefined {
  if (!value) return undefined;
  const [num, den] = value.split('/').map(Number);
  if (!Number.isFinite(num) || !Number.isFinite(den) || den === 0 || num === 0) return undefined;
  return num / den;
}

// ─────────────────────────────────────────────────────────────────────────────
// Keyframes
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Reads the `csv=p=0` list of keyframe `pts_time` that `keyframes_near` returns. The argv is
 * Rust's (`cut.rs` › `keyframes_argv`, a `-read_intervals` window, pinned by cargo test).
 */
export function parseKeyframeOutput(text: string): number[] {
  return text
    .split(/\r?\n/)
    .map((line) => Number(line.trim().replace(/,+$/, '')))
    .filter((n) => Number.isFinite(n))
    .sort((a, b) => a - b);
}

/**
 * The timestamp a `copy` cut will really start at, and how far that is from what was asked for.
 *
 * Being able to show this number per segment is what makes the hybrid cut mode usable: the user
 * sees "lệch 0.8s" on one row and switches just that row to `precise`, instead of re-encoding all
 * 31 clips to fix one.
 *
 * `startTimeSec` (cùng gốc với cú bù `-to` trong `buildCutArgs`): `requested` là GIỜ
 * NGƯỜI XEM còn `keyframes` là `pts_time` GỐC của ffprobe — nguồn có `start_time > 0` (MTS/M2TS,
 * .mov điện thoại) thì hai hệ lệch nhau đúng chừng ấy giây và badge drift nói dối theo. Cộng mốc
 * nguồn vào `requested` trước khi so; `actual`/`driftSec` trả về vẫn theo giờ người xem để UI và
 * manifest không phải biết gì về hệ gốc. Mặc định 0 nên mọi caller nguồn-mp4 cũ giữ nguyên số.
 */
export function resolveCopyStart(
  requested: number,
  keyframes: number[],
  startTimeSec = 0,
): {
  actual: number;
  driftSec: number;
} {
  if (keyframes.length === 0) return { actual: requested, driftSec: 0 };

  // So trong hệ toạ độ GỐC của keyframe, rồi quy kết quả về giờ người xem.
  const requestedRaw = requested + Math.max(0, startTimeSec);
  let candidate = keyframes[0];
  for (const kf of keyframes) {
    if (kf <= requestedRaw + 0.001) candidate = kf;
    else break;
  }

  const actual = candidate - Math.max(0, startTimeSec);
  return { actual, driftSec: Math.max(0, requested - actual) };
}
