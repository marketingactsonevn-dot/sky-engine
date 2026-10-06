/**
 * The engine boundary.
 *
 * Everything above this line — CSV parsing, validation, naming, the UI — is identical in all three
 * builds. Everything platform-specific lives behind this interface: the desktop builds run a real
 * FFmpeg binary, the web build cannot and says so.
 *
 * The interface is deliberately honest about that. Rather than pretending the browser can cut a
 * 6.5 GB file and failing halfway through a render, `capabilities` states up front what this engine
 * can do, and the UI adapts. A user on the web build gets EXPORT_SCRIPT as the primary action where
 * a desktop user gets CUT.
 */

import type { TocDoClip } from '../core/tocDo';
import type { MatNa } from '../core/matNa';
import type { CutMode, ProbeResult, RenderSettings } from '../core/types';
import type { CaptionAlign, CaptionFontFamily } from '../types';
import type { KetQuaToDuyet } from './toDuyet';

export interface EngineCapabilities {
  /** Can run FFmpeg against a real path on disk, at full speed and any file size. */
  canCut: boolean;
  /** Can read stream metadata and keyframe positions. */
  canProbe: boolean;
  /** Can open a native file/folder picker and write to an arbitrary directory. */
  canChooseOutputDir: boolean;
  /** Practical ceiling on the source file, in bytes. `Infinity` on desktop. */
  maxSourceBytes: number;
  /** Human-readable name shown in the UI. */
  label: string;
  /** Why the engine is limited, if it is. Shown to the user verbatim. */
  limitation?: string;
}

export interface SourceRef {
  /** Absolute path on desktop; an opaque handle id on web. */
  path: string;
  name: string;
  sizeBytes: number;
}

/**
 * BA HỌ TÀI SẢN THÊM VÀO mà người dựng chọn từ đĩa. `'video'` thêm 11/09 (FC-2 mũi B7 — B-roll).
 *
 * Ba họ này KHÔNG phải ba họ nguồn: `pick_sources` (footage chính của dòng thời gian) là cửa
 * khác. Đây là cửa của thứ ĐẶT LÊN TRÊN — logo, nhạc nền, và từ hôm nay một đoạn B-roll.
 */
export type MediaKind = 'image' | 'audio' | 'video';

/**
 * An overlay image or a music file the operator picked.
 *
 * The two fields exist because they answer two different questions and only one of them can be
 * answered on both platforms:
 *
 * - `path` is what **FFmpeg** opens. On desktop it is a real absolute path, which is the whole
 *   reason this type exists: the add-in pickers used to be a throwaway `<input type="file">`, and
 *   inside a Tauri webview that yields a `Blob` with no filesystem path at all — so an overlay
 *   could be previewed and never burned in. On web there is no path, so it stays the same `web:`
 *   sentinel the source picker uses and the exporter falls back to the script.
 * - `url` is what an `<img>` / `<audio>` element loads. A webview refuses `file://`, so on desktop
 *   this is `convertFileSrc(path)` (the asset protocol is enabled in tauri.conf.json) and on web it
 *   is an object URL over the picked `File`.
 *
 * Callers never branch on the platform: both engines return this same shape.
 */
export interface MediaRef {
  path: string;
  name: string;
  url: string;
  sizeBytes: number;
}

import type { DuongCong } from '../core/duongCong';

// ─────────────────────────────────────────────────────────────────────────────
// Add-ins — things composited INTO an exported clip
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Every time below is **relative to the clip**, in seconds, with 0 = the clip's first frame.
 *
 * That is not a stylistic choice. FFmpeg's `enable=` expressions and `afade` offsets are evaluated
 * against the filtered stream's own clock, which a pre-input `-ss` has already rebased to zero, so
 * a timeline-absolute number here would place every add-in at the wrong instant — usually far past
 * the end of the clip, where it silently never appears. The caller subtracts the clip's start.
 */
interface AddInWindow {
  startSec: number;
  endSec: number;
}

/**
 * HẠNG CHỒNG (HM-FC-01) của một add-in chữ/ảnh/B-roll trong clip: 0 = dưới cùng. Chép từ
 * thứ tự mảng `state.overlays` qua `hangChongCuaClip` (`core/thuTuLop.ts`) — thứ tự mà khung xem vẽ.
 *
 * VẮNG khi ghép theo họ cũ (chữ → ảnh → B-roll) đã ra đúng thứ tự mảng: argv trùng từng byte với
 * trước khi có trường này. `planAddIns` chỉ đổi THỨ TỰ các mắt `overlay` theo nó (`thuTuGhepLop`),
 * số hiệu `-i` không nhích.
 */
interface CoThuTuChong {
  thuTu?: number;
}

/**
 * CHẾ ĐỘ HOÀ TRỘN của một lớp ảnh / B-roll (HM-FC-11) — `resolveClipAddIns` chỉ ghi khi khác
 * Normal (`hoaTronCua`), nên add-in của lớp chưa ai đụng tới không mang khoá này và argv trùng từng byte.
 * `planAddIns` thay mắt `overlay` của lớp bằng `chuoiGhepHoaTron` (engine/chuoiHoaTron.ts).
 */
interface CoHoaTron {
  hoaTron?: import('../core/hoaTron').HoaTron;
}

/**
 * ĐƯỜNG CONG ĐÃ CẮT của một add-in (FC-2 mũi B9, 11/09) — mốc tính TỪ ĐẦU CỬA SỔ `startSec`.
 *
 * Vì sao lại là «đã cắt»: mốc trên `OverlayItem` tính từ đầu LỚP PHỦ, mà một lớp phủ có thể trải
 * qua ba clip. `resolveClipAddIns` cắt lấy phần rơi vào clip này (`chiaKhiCat`) và đổi gốc, nên
 * mọi thứ sau biên đọc chỉ còn một hệ quy chiếu duy nhất: «giây thứ mấy kể từ lúc add-in này
 * xuất hiện trong clip này». `planAddIns` nhân `rate` và cộng `startSec` để đổi sang đồng hồ nền.
 *
 * Vắng / mọi kênh phẳng = KHÔNG một mắt lọc nào thêm.
 */
export type DuongCongAddIn = DuongCong;

/**
 * A caption burned into the picture.
 *
 * `positionX` / `positionY` are 0–100 percentages of the frame and mark the **centre** of the text,
 * matching how `VideoPlayer` draws the preview — so what the operator positioned is what gets
 * rendered.
 */
export interface TextAddIn extends AddInWindow, CoThuTuChong {
  matNa?: import('../core/matNa').MatNa;
  text: string;
  positionX: number;
  positionY: number;
  /**
   * As authored in the preview, which draws against a 720-line reference frame. `buildCutArgs`
   * rescales it to the real output height so a 1080p burn-in is not two-thirds the size the
   * operator saw.
   */
  fontSize: number;
  /** `#rrggbb`. */
  color: string;
  /** 0–1. */
  opacity: number;
  /**
   * KIỂU CHỮ (FC-11, 22/08) — tuỳ chọn, chỉ rasteriser đọc (PNG mang sẵn), KHÔNG vào argv:
   * vắng mặt = pill slate-900 75%, sans 600. Xem `OverlayItem` cùng tên.
   */
  pill?: boolean;
  pillColor?: string;
  pillOpacity?: number;
  fontFamily?: CaptionFontFamily;
  /**
   * VIỀN · BÓNG · CANH LỀ · XOAY (FC-11 lát 3 + FC-12 xoay, 22/08) — cùng hợp đồng với bốn
   * trường ngay trên: CHỈ rasteriser đọc, KHÔNG vào argv. `rotationDeg` cũng vậy với caption —
   * PNG được vẽ sẵn nghiêng (textRender.ts), nên chuỗi lọc của một clip chỉ có chữ không đổi
   * một byte so với trước. Ảnh overlay thì ngược lại: xem `ImageAddIn.rotationDeg`.
   */
  strokeWidth?: number;
  strokeColor?: string;
  shadow?: boolean;
  align?: CaptionAlign;
  rotationDeg?: number;
  /** HỘP CHỮ (HM-FC-19) — px@720 + tự co 1–3 dòng; chỉ rasteriser đọc, CHỈ chép khi lớp có hộp. */
  hopRong?: number;
  tuCo?: 1 | 2 | 3;
  /**
   * Absolute path to the transparent PNG this caption was drawn into, once it has been staged.
   *
   * A caption is not text handed to FFmpeg. `drawtext` is an optional filter — the Homebrew build
   * this studio runs is not configured with libfreetype and does not have it — so the app rasterises
   * the caption in the browser (`src/services/textRender.ts`), writes it to the OS temp directory
   * and composites it with `overlay`, which exists in every build and renders Vietnamese diacritics
   * correctly because the browser drew the glyphs.
   *
   * Optional because `resolveClipAddIns` describes a caption before it has been drawn;
   * `rasterisePlanCaptions` fills this in before the batch runs, and `buildCutArgs` leaves any
   * caption still missing one out of the filter graph rather than re-encoding to composite nothing.
   */
  pngPath?: string;
  /**
   * KHỔ PIXEL của tấm PNG ở `pngPath` (HM-FC-33) — rasteriser đọc từ khối IHDR của chính file, và
   * CHỈ ghi khi kênh `co` của caption có mốc. `planAddIns` cần nó để dựng hộp `pad` cố định cho cỡ
   * động (`overlay` đóng băng w/h ở khung đầu — WS-FAST-CUT-TIMELINE §7.4); exporter không tự biết khổ ấy vì
   * bề rộng chữ do webview đo. Vắng mà kênh cỡ cong ⇒ caption nung TĨNH ở cỡ đỉnh (`fontSize`).
   */
  pngKho?: { w: number; h: number };
  /** Đường cong `x` · `y` · `co` · `mo` của caption này, đã cắt về cửa sổ. (`xoay` thì KHÔNG: PNG được
      vẽ sẵn nghiêng, nên góc động sẽ phải vẽ lại ảnh mỗi khung — xem `rotationDeg` ngay trên.)
      Có `co` thì `fontSize` ở trên là ĐỈNH của cả đường cong (`coChuDinh`), không phải cỡ tĩnh. */
  duongCong?: DuongCongAddIn;
}

/** A still image composited over the picture. `path` must be readable by FFmpeg. */
export interface ImageAddIn extends AddInWindow, CoThuTuChong, CoHoaTron {
  matNa?: import('../core/matNa').MatNa;
  path: string;
  /** Centre of the image, 0–100 percent of the frame. Same convention as `TextAddIn`. */
  positionX: number;
  positionY: number;
  /** 0–1. */
  opacity: number;
  /** Height as a percentage of the frame, aspect preserved. Matches the preview's 18% default. */
  heightPercent?: number;
  /** Đời luật cỡ (`core/coKhungHinh.ts`). Vắng = đời 1 (trần ngang 35 %) — argv cũ y từng byte. */
  luatCo?: 2;
  /** Cả lớp có cỡ ĐỘNG (`laCoDong`) — chỉ gửi ở đời 2, nơi nó đổi trần (tĩnh: không trần ngang). */
  coDong?: true;
  /**
   * XOAY ẢNH, ĐỘ, thuận chiều kim đồng hồ quanh tâm (FC-12 xoay, 22/08). Vắng/0 = không xoay,
   * và khi vắng thì chuỗi lọc của clip KHÔNG có mắt xích nào thêm — argv y hệt hôm nay.
   *
   * Khác caption ở chỗ ảnh do FFmpeg xoay (`rotate`), không phải trình duyệt: xem
   * `overlayRotateFilter` trong ffmpegArgs.ts.
   */
  rotationDeg?: number;
  /** Đường cong `x` · `y` · `xoay` · `mo` của ảnh này, đã cắt về cửa sổ. Vắng = ảnh đứng yên. */
  duongCong?: DuongCongAddIn;
}

/**
 * MỘT ĐOẠN B-ROLL ghép đè lên hình (FC-2 mũi B7, 11/09). `path` phải là thứ FFmpeg mở được.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * VÌ SAO KHÔNG DÙNG LẠI `ImageAddIn`
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Một tấm ảnh không có ĐỒNG HỒ. Ảnh vào chuỗi lọc là một khung hình bất động, `overlay` lặp nó
 * bao lâu cũng được, nên `ImageAddIn` chỉ cần biết «hiện từ giây nào tới giây nào». Một đoạn
 * video mang theo đồng hồ riêng, và hai câu hỏi mà ảnh không bao giờ phải trả lời:
 *
 *  1. ĐỌC TỪ ĐÂU trong file nguồn (`sourceInSec`) — người dựng muốn giây thứ 12 của đoạn B-roll,
 *     không phải giây 0.
 *  2. CHIẾU VÀO ĐÂU trên đồng hồ của clip nền — `trim` cắt ra một dải mang timestamp của NGUỒN,
 *     và nếu không dời về đúng chỗ thì `overlay` ghép hai dòng lệch giờ nhau: B-roll hoặc hiện
 *     sai giây, hoặc (khi timestamp nguồn lớn hơn độ dài clip) không bao giờ hiện.
 *
 * `setpts=PTS-STARTPTS+<winStart>/TB` trong `planAddIns` là chỗ trả lời câu 2. Xem thêm bảng
 * thứ tự mắt lọc trong docs/WS-FAST-CUT-TIMELINE.md §5.3.
 *
 * TIẾNG CỦA B-ROLL BỊ BỎ, cố ý: chỉ nhánh `:v` được lấy. Trộn thêm một nhánh tiếng ở đây là phá
 * bất biến «ĐÚNG MỘT atrim VÀ ĐÚNG MỘT CẶP afade» mà gate `check:cut:hlnhac` canh trên nhánh
 * nhạc, và người dựng muốn tiếng của B-roll thì đã có `MusicAddIn` — cùng file, đường riêng.
 */
export interface VideoAddIn extends AddInWindow, CoThuTuChong, CoHoaTron {
  matNa?: import('../core/matNa').MatNa;
  path: string;
  /**
   * ĐỌC TỪ GIÂY NÀO trong file B-roll. Vắng = 0 (đọc từ đầu), và khi vắng thì `trim` vẫn được
   * dựng — khác với `heightPercent`, ở đây không có ca «không mắt lọc nào», vì một đoạn video
   * luôn phải bị cắt cho vừa cửa sổ.
   */
  sourceInSec?: number;
  tocDo?: import('../core/tocDo').TocDoClip;
  /** Tâm của khung B-roll, 0–100 % khung hình. Cùng quy ước với `ImageAddIn`. */
  positionX: number;
  positionY: number;
  /** 0–1. */
  opacity: number;
  /** Chiều cao theo % khung hình, giữ tỉ lệ. Cùng mặc định 18 % với ảnh overlay. */
  heightPercent?: number;
  /** Đời luật cỡ — cùng nghĩa với `ImageAddIn.luatCo`. */
  luatCo?: 2;
  /** Cùng nghĩa với `ImageAddIn.coDong`. */
  coDong?: true;
  /** Xoay quanh tâm, độ, thuận chiều kim đồng hồ. Vắng/0 = không thêm mắt `rotate` nào. */
  rotationDeg?: number;
  /** Đường cong `x` · `y` · `xoay` · `mo` của đoạn này, đã cắt về cửa sổ. */
  duongCong?: DuongCongAddIn;
  /** LUT riêng của B-roll, xử lý trước khi chồng vào clip nền. */
  lut?: LutAddIn;
  /**
   * TIẾNG CỦA B-ROLL (HM-FC-27) — âm lượng 0…1 (`tiengBrollCua`). Vắng = câm: `planAddIns` không
   * dựng nhánh `[N:a]` nào, argv trùng từng byte bản cũ.
   */
  tieng?: number;
  /**
   * FILE CÓ LUỒNG TIẾNG — do lượt dọn sân `stagePlanTiengBroll` ghi sau khi hỏi ffprobe. BẮT BUỘC để dựng
   * nhánh tiếng: `[N:a]` trỏ vào một file không có tiếng là ffmpeg chết CẢ clip. Chỉ `true` mới dựng nhánh
   * tiếng; vắng (chưa hỏi — đường script, bản web) hay `false` (đã hỏi: file câm / hỏi không được) ⇒ lớp ra như
   * hôm qua, không bao giờ vỡ lô. Dự báo trước lượt hỏi (`lyDoHaVomXuLy`, F2) coi «vắng» là CÓ tiếng.
   */
  coTieng?: boolean;
}

/** A music bed mixed under the clip. `path` must be readable by FFmpeg. */
export interface MusicAddIn extends AddInWindow {
  path: string;
  /** Where inside the music file to start reading. Non-zero when the clip begins mid-track. */
  sourceOffsetSec?: number;
  /** 0–1. */
  volume: number;
  fadeInSec?: number;
  fadeOutSec?: number;
  /**
   * BAO NHIÊU GIÂY ĐẦU DẢI clip này cắt mất, và DẢI DÀI BAO NHIÊU trên thước (mũi AUDIO-3, 04/09).
   *
   * Hai số này tồn tại để `afade` được CẮT chứ không được TÍNH LẠI. Trước hôm nay exporter hỏi hai
   * câu nhị phân — «clip có chứa đầu dải không / đuôi dải không» — rồi cho fade hoặc cho 0; DỜI
   * dải sang phải một chút là đuôi thò khỏi clip và fade-ra người dựng vừa kéo bị xoá trắng khỏi
   * file ra (đo thật: RMS phẳng 0,0883 tới mẫu cuối), trong khi lane vẫn vẽ và khung xem trước
   * vẫn vuốt nhỏ. Xem `core/nhacMoc.ts` — nơi đặt một-công-thức-duy-nhất cho cả hai đường.
   *
   * VẮNG = 0 và = độ dài lát, tức «dải nằm khít clip»: chuỗi lọc dựng ra KHÔNG đổi một byte so
   * với trước, nên fixture của `check:cut:args` giữ nguyên.
   */
  headCutSec?: number;
  fullDurationSec?: number;
  /**
   * Đường cong `amLuong` của dải này (FC-2 mũi B9, 11/09). Mốc tính TỪ ĐẦU DẢI — KHÔNG cắt theo
   * clip, và đó là khác biệt duy nhất so với đường cong của lớp phủ.
   *
   * Vì sao khác: `volume` nằm giữa chuỗi `musicSteps`, SAU `atrim` thứ nhất (đã đổi gốc về đầu
   * dải) và TRƯỚC `atrim` thứ hai (lát của clip). Tại chỗ ấy `t` đã LÀ «giây thứ mấy kể từ đầu
   * dải», nên cắt trước là cắt hai lần. Cùng lẽ đã đặt `afade` ở đúng chỗ ấy (mũi AUDIO-3).
   */
  duongCong?: DuongCongAddIn;
  /**
   * TỐC ĐỘ CỦA DẢI — chỉ dải tách từ clip đổi tốc độ. Có mặt thì `sourceOffsetSec` là
   * giây FILE còn mọi số khác vẫn là giây THƯỚC; `musicSteps` cắt `fullDuration × rate` giây nguồn
   * rồi retime NGAY SAU `asetpts`, trước fade/âm lượng. Vắng ⇒ argv y từng byte như trước.
   */
  tocDo?: TocDoClip | null;
}

/**
 * Everything to burn into one clip.
 *
 * Absent or empty means the clip is cut exactly as it always was — see `buildCutArgs`, which is
 * required to produce a byte-identical argument vector in that case.
 */
/**
 * BA NẤC KHỬ ỒN của một clip (mũi F4, 31/08). Vắng / null = TẮT — mặc định, và đó là cả một
 * quyết định chứ không phải một chỗ trống.
 *
 * Tên nấc bằng tiếng Việt không dấu vì nó là GIÁ TRỊ LƯU vào file dự án và vào con dấu clip:
 * đổi tên nấc sau này là làm stale cả kho clip của Đại ca, nên nó phải là tên không ai muốn
 * «dịch lại cho đẹp». Chữ hiện trên màn hình đi qua `t()` như mọi chuỗi khác.
 *
 * VÌ SAO BA NẤC CHỨ KHÔNG MỘT CÔNG TẮC: khử ồn quá tay giết **tiếng vọng nhà thờ** trước khi nó
 * giết tiếng gió — giọng cha xứ nghe «như qua điện thoại». Một nút bật/tắt buộc người dựng chọn
 * giữa «ồn» và «méo», mà đúng cái anh cần là chọn được điểm giữa. Tham số của từng nấc ở
 * `THAM_SO_KHU_ON` (engine/ffmpegArgs.ts).
 */
export type MucKhuOn = 'nhe' | 'vua' | 'manh';

/**
 * PHIÊN BẢN CHUỖI KHỬ ỒN TIẾNG GỐC — con dấu ô 11 mang số này cạnh NẤC (`core/fingerprint.ts`). Đổi chuỗi mà
 * không đổi nấc (thêm/bớt mắt, đổi bù trễ) là đổi byte file ra ⇒ tăng số này để clip đã render theo chuỗi cũ
 * thành stale. 2 = bù trễ `afftdn` (TAY-A22, 24/09); con dấu cũ (chưa có số) = 1. Clip không khử ồn: ô rỗng, không đổi.
 */
export const PHIEN_BAN_CHUOI_KHU_ON = 2;

/**
 * BLEND-CHAIN VERSION OF A MASKED ADJUSTMENT LAYER — the `adjust` layer record in the seal (`addInsDigestOf`,
 * `core/addInCoverage.ts`) carries this number in the `mask=<shape>@v<n>` cell. Same rule as `PHIEN_BAN_CHUOI_KHU_ON`
 * above: changing the CHAIN without changing the layer's parameters changes the output bytes ⇒ bump the number ⇒
 * EXACTLY the clips with a masked adjustment layer built with `maskedmerge` go stale once; unmasked layers, masked
 * logos and the clip's own mask keep their seal byte for byte.
 *   1 — old seal, WITHOUT a number (epoch-3 installers ≤ 2.6): a bare `format=gray` mask; ffmpeg's format negotiation
 *       picks `gray` with a `yuv420p` output ⇒ the WHOLE frame comes out black and white (`BAY-FAST-CUT.md` §C-73).
 *   2 — R10 (epoch-3 installers from 2.7): three streams pinned to `yuv444p` + a three-equal-plane mask
 *       (`mergeplanes`) — `chuoiLopDieuChinh` (`engine/ffmpegArgs.ts`). 2.7 already built it correctly but its seal
 *       did not carry the number yet.
 */
export const PHIEN_BAN_TRON_MAT_NA_LOP = 2;

/**
 * Hiệu ứng đặt lên NHÁNH TIẾNG GỐC của một clip — thứ `sourceAudioSteps` dựng thành chuỗi lọc.
 *
 * Tách riêng khỏi `ClipAddIns` (dù `ClipAddIns` kế thừa nó) để `sourceAudioSteps` nhận đúng cái
 * nó cần và không nhận thứ nó không được đụng: một hàm nhận trọn `ClipAddIns` là một hàm có thể
 * lỡ tay đọc `music` rồi chèn mắt lọc vào nhánh nhạc — đúng chỗ mà gate `check:cut:hlnhac` cấm
 * (bất biến «ĐÚNG MỘT atrim VÀ ĐÚNG MỘT CẶP afade» của bed).
 *
 * Mũi sau (F5 `compand`) thêm trường của mình VÀO ĐÂY, không đẻ tham số thứ hai.
 */
export interface SourceAudioFx {
  /** TỐC ĐỘ CLIP (FC-1, 10/09): `setpts` cuối nhánh hình + `atempo`/`asetrate` đầu nhánh tiếng. Vắng/1× = không có mắt nào. */
  tocDo?: TocDoClip | null;
  /** Nấc khử ồn `afftdn`. Vắng / null = tắt. */
  khuOn?: MucKhuOn | null;
  /**
   * Fade tiếng gốc VÀO / RA, tính bằng giây. Vắng / null / 0 = không fade —
   * và đó là mặc định, để argv của mọi clip cũ không nhích một byte.
   *
   * `sourceAudioSteps` kẹp hai số này vào độ dài clip (fade ra còn bị kẹp vào phần còn lại sau
   * fade vào) trước khi dựng `afade`: một `afade=t=out` với `st` âm là ffmpeg nuốt im lặng rồi
   * cho ra một dải gần câm — cùng cái bẫy `musicSteps` đã gặp với bed.
   */
  fadeInSec?: number | null;
  fadeOutSec?: number | null;
  /** Âm lượng tiếng gốc, 0…2. Vắng / null / 1 = giữ nguyên (không dựng `volume=`). */
  volume?: number | null;
  /**
   * GIỮ KHUNG ĐẦU / CUỐI (HM-FC-07). Nhánh HÌNH: `tpad` clone ở đầu chuỗi (`planAddIns`); nhánh
   * TIẾNG: phần giữ IM — `atrim`+`apad` ở đuôi, `adelay` ở đầu (`sourceAudioSteps`). Vắng = argv y hệt.
   */
  giuKhung?: import('../core/giuKhung').GiuKhung | null;
}

/**
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * CHỈNH MÀU CƠ BẢN của một clip (mũi MÀU, 04/09) — chín núm kiểu CapCut, KHÔNG phải LUT
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Đại ca: «Fast Cut phải có thêm chức năng chỉnh màu cho video, giống như của CapCut». LUT trả
 * lời câu «cho tôi CÁI NHÌN này»; chín núm dưới đây trả lời câu «cảnh này hơi tối / hơi xanh /
 * hơi bệt» — hai việc khác nhau, nên chúng là hai thứ đứng cạnh nhau trong khối «Màu», không
 * phải một thứ thay thế thứ kia.
 *
 * MỘT OBJECT, KHÔNG PHẢI CHÍN TRƯỜNG RỜI TRÊN `VideoSegment`: chín trường rời là chín dòng phải
 * nhớ ở `projectSchema`, chín dòng ở con dấu, chín dòng ở `resolveClipAddIns` — và quên MỘT dòng
 * ở con dấu là đúng cái bẫy ô 10 (LUT) đã trả giá: núm xanh ở lần đầu rồi im lặng ở mọi lần
 * chỉnh sau. Một object đi qua MỘT phép chuẩn hoá (`chinhMauCuaClip`) là một chỗ duy nhất để sai.
 *
 * MỌI NÚM ĐỀU LÀ SỐ NGUYÊN −100…+100 (riêng `net` 0…100), và **0 = KHÔNG DỰNG MẮT LỌC NÀO**.
 * Đó là một BẤT BIẾN chứ không phải một tối ưu: đường không-chỉnh phải cho ra ĐÚNG argv của hôm
 * qua, tới từng byte, không thì cả kho clip đã cắt bỗng stale sau một lần cập nhật app (luật
 * WS-FAST-CUT §4.4 luật 4) và mọi phép so byte của các gate cũ đỏ một lượt. Gate `check:cut:args` canh đúng
 * chuyện này.
 *
 * KHÔNG có `path` nào phải dọn sân (khác `LutAddIn.cubePath` / `ChongRungAddIn.trfPath`): chín
 * núm chỉ ra SỐ, và số đi thẳng vào filtergraph. Nên add-in này không có cửa «chưa dọn thì bỏ
 * qua» — có giá trị là nung được.
 *
 * ÁNH XẠ SANG MẮT LỌC nằm ở `chuoiChinhMau` (engine/ffmpegArgs.ts), một dòng công thức mỗi núm,
 * kèm DẢI GIÁ TRỊ đọc thẳng từ `ffmpeg -h filter=<tên>` của chính binary đóng kèm.
 */
export interface ChinhMau {
  /** Phơi sáng — `eq=brightness`. */
  phoiSang?: number;
  /** Tương phản — `eq=contrast`. */
  tuongPhan?: number;
  /** Bão hoà — `eq=saturation`. */
  baoHoa?: number;
  /** Rực — `vibrance=intensity` (chỉ nâng màu nhạt, chừa da). */
  ruc?: number;
  /** Nhiệt màu — `colortemperature`; DƯƠNG = ẤM (Kelvin THẤP hơn). */
  nhietMau?: number;
  /** Sắc ám — `colorchannelmixer`; DƯƠNG = hồng tím, ÂM = ngả lục. */
  sacAm?: number;
  /** Vùng sáng — điểm 0.75 của `curves=master`. */
  vungSang?: number;
  /** Vùng tối — điểm 0.25 của `curves=master`. */
  vungToi?: number;
  /** Nét — `unsharp=luma_amount`. MỘT CỰC 0…100: không có «âm nét», làm mờ là việc khác. */
  net?: number;
}

/**
 * THỨ TỰ CHÍN NÚM — thứ tự người dựng quen đọc trong CapCut, và là thứ tự DUY NHẤT.
 *
 * Giao diện bày theo mảng này, phép chuẩn hoá duyệt theo mảng này, và con dấu (ô 18) nối chuỗi
 * theo mảng này. Một bản chép tay thứ hai của danh sách là một chỗ để chúng lệch nhau — và lệch
 * ở con dấu có hình dạng xấu nhất: cùng một bộ núm băm ra hai chuỗi tuỳ file nào đọc trước.
 *
 * `satisfies` chứ không chỉ `as const`: thêm một núm vào `ChinhMau` mà quên khai ở đây thì
 * TypeScript ĐỎ NGAY ở dòng này (thiếu khoá), thay vì im lặng bỏ núm ấy ra khỏi con dấu.
 */
export const KHOA_CHINH_MAU = [
  'phoiSang',
  'tuongPhan',
  'baoHoa',
  'ruc',
  'nhietMau',
  'sacAm',
  'vungSang',
  'vungToi',
  'net',
] as const satisfies readonly (keyof ChinhMau)[];

export type KhoaChinhMau = (typeof KHOA_CHINH_MAU)[number];

/**
 * NHÃN TIẾNG ANH của chín núm — khoá i18n, không phải chữ đã dịch.
 *
 * Ở ĐÂY chứ không trong `BangChonMau.tsx` (chỗ nó nằm từ 04/09): từ 11/09 có HAI bảng bày cùng
 * chín núm ấy — bảng màu của clip và bảng lớp hiệu chỉnh. Hai bản chép tay của cùng một danh sách
 * nhãn là hai chỗ để một ngày nào đó hai bảng gọi cùng một núm bằng hai cái tên. Và một file
 * component thì không được export một giá trị runtime (luật Fast Refresh, ghi ở `laneMetrics.ts`).
 */
export const NHAN_CHINH_MAU: Record<KhoaChinhMau, string> = {
  phoiSang: 'Exposure',
  tuongPhan: 'Contrast',
  baoHoa: 'Saturation',
  ruc: 'Vibrance',
  nhietMau: 'Temperature',
  sacAm: 'Tint',
  vungSang: 'Highlights',
  vungToi: 'Shadows',
  net: 'Sharpen',
};

/** Núm MỘT CỰC (0…100). Mọi núm còn lại lưỡng cực −100…+100. */
export const NUM_MOT_CUC: readonly KhoaChinhMau[] = ['net'];

/**
 * MỊN DA đặt lên NHÁNH HÌNH của một clip (mũi DA, 04/09) — lệnh Đại ca «chỉnh beauty da cho
 * người, quan trọng nhất là phần chỉnh da cần TỰ NHIÊN như CapCut».
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * HAI NÚM, KHÔNG BA — VÀ NÚM THỨ BA BỊ LOẠI BẰNG SỐ ĐO, KHÔNG BẰNG CẢM TÍNH
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * «Sáng da» đã dựng và đo thật (04/09). Ở mức tối đa
 * nó nâng L của vùng da +5,5 nhưng KÉO kết cấu tần cao xuống còn 84,6 % (hai núm dưới giữ 90 %)
 * và đẩy lem biên lên 6,1 (hai núm dưới 4,6) — tức nó BẾT đúng theo cái nghĩa Đại ca sợ. Nó cũng
 * trùng việc với núm «phơi sáng» của cụm CHỈNH MÀU, vốn đã có mặt cho cả khung hình. Nên nó
 * KHÔNG có ở đây, và lý do được ghi lại để lần sau không ai dựng lại nó mà không đo.
 *
 * KHÔNG có `path` nào phải dọn sân, cùng lẽ với `ChinhMau` ngay trên: hai núm chỉ ra SỐ, và số
 * đi thẳng vào filtergraph. Có giá trị là nung được.
 *
 * ÁNH XẠ SANG MẮT LỌC nằm ở `chuoiMinDa` (engine/ffmpegArgs.ts) — công thức từng bước, kèm số đo
 * của từng hằng số, đọc thẳng từ `ffmpeg -h filter=<tên>` của chính binary đóng kèm.
 */
export interface MinDa {
  /**
   * «Mịn da» 0…100 — nhân làm mịn PORT TỪ GPUPIXEL (05/09): kéo pixel da về trung bình hộp theo
   * độ lệch cục bộ (`kMin = θ/(v + θ)`), trong mặt nạ da. Công thức và số đo ở `chuoiMinDa`.
   */
  min?: number;
  /** «Đều màu da» 0…100 — làm mềm RIÊNG hai mặt phẳng màu trong vùng da, luma không đụng tới. */
  deu?: number;
  /**
   * «Trắng da» 0…100 (05/09, port nhánh `whiten` của GPUPixel) — tra bảng 25³ `trangDaLut.ts`
   * rồi trộn với gốc theo mặt nạ da. KHÁC núm «Sáng da» đã loại 04/09: đây là phép tra bảng theo
   * màu, không mờ, nên kết cấu tần cao giữ nguyên về mặt toán học; và chỉ trong mặt nạ da nên
   * không trùng việc với «Phơi sáng».
   */
  trang?: number;
}

/**
 * THỨ TỰ BA NÚM DA — cùng luật `KHOA_CHINH_MAU` ngay trên và vì cùng một lẽ: giao diện bày theo
 * mảng này, phép chuẩn hoá duyệt theo mảng này, con dấu (ô 19) nối chuỗi theo mảng này.
 */
export const KHOA_MIN_DA = ['min', 'deu', 'trang'] as const satisfies readonly (keyof MinDa)[];

export type KhoaMinDa = (typeof KHOA_MIN_DA)[number];

/**
 * MỊN DA như `planAddIns` nhận: ba con số + ĐƯỜNG BẢNG TRẮNG DA ĐÃ DỌN SÂN.
 *
 * `cubePath` cùng luật với `LutAddIn.cubePath` (xem ngay dưới): TUỲ CHỌN vì `resolveClipAddIns`
 * mô tả cụm da trước khi có ai ghi file, `stagePlanTrangDa` điền vào trước khi lô chạy, và
 * `chuoiMinDa` BỎ riêng núm «Trắng da» khi còn thiếu đường (giữ hai núm kia) thay vì ném
 * `lut3d=file=<hư không>` vào ffmpeg. KHÔNG vào con dấu — đường sân tạm đổi theo phiên.
 */
export interface MinDaAddIn extends MinDa {
  cubePath?: string;
}

/**
 * LUT MÀU đặt lên NHÁNH HÌNH của một clip (mũi F6, 31/08) — `lut3d`, kho `.cube` của `vendor/luts`.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * VÌ SAO CÓ `cubePath` RIÊNG, KHÔNG PHẢI NỐI TỪ `id` LÚC DỰNG ARGV
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Tên file trong kho CÓ DẤU CÁCH (`vendor/luts/seoul/After Hours 01.cube` — có thật, 15 file
 * nhóm seoul/melanin đều vậy), và filtergraph của FFmpeg **unescape giá trị tuỳ chọn HAI LẦN**.
 * Escape sai số lần thì ffmpeg BỎ CẢ CLIP, không phải bỏ cái LUT — đúng cái bẫy mà
 * `services/textRender.ts` kể là một trong ba lý do bỏ `drawtext`. Luật: **dọn
 * sân, không escape**. Nên đường đi vào đây là một đường ĐÃ ĐƯỢC DỌN — lệnh Rust
 * `cut::stage_lut_cube` chép file sang sân tạm dưới một cái tên chỉ có `[a-z0-9_.-]`.
 *
 * `id` vẫn phải có mặt bên cạnh: nó là thứ con dấu clip (ô 10) băm và là thứ giao diện hiện ra.
 * Đường dọn sân đổi theo từng phiên (tên có số thứ tự, thư mục mang pid) nên nó KHÔNG được vào
 * con dấu — băm nó là mọi clip stale sau mỗi lần mở app.
 *
 * TÙY CHỌN như `TextAddIn.pngPath`, và vì cùng một lẽ: `resolveClipAddIns` mô tả cái LUT trước
 * khi có ai chép file (nó là hàm ĐỒNG BỘ, còn chép file thì không), `stagePlanLuts` điền vào
 * trước khi lô chạy, và `planAddIns` bỏ qua LUT nào còn thiếu đường thay vì nén lại để chẳng áp
 * màu nào.
 */
export interface LutAddIn {
  /** id trong kho, ví dụ `seoul/After Hours 01`. Dùng cho con dấu + nhãn, KHÔNG dùng dựng đường. */
  id: string;
  /**
   * Cường độ 0…1. 1 = áp trọn (`lut3d` một mình); <1 = trộn với hình gốc bằng `blend`.
   *
   * CƯỜNG ĐỘ LÀ MỘT PHẦN CỦA MÀU, KHÔNG PHẢI MỘT TUỲ CHỌN HIỂN THỊ: `Portra 400` ở 40% và ở
   * 100% là hai file ra khác nhau, nên nó đi cùng `id` vào ô 10 của con dấu.
   */
  cuongDo: number;
  /** Đường `.cube` ĐÃ DỌN SÂN (tên an toàn). Vắng ⇒ `planAddIns` bỏ qua LUT này. */
  cubePath?: string;
}

/**
 * BA NẤC CHỐNG RUNG của một clip (mũi F10, 31/08). Vắng / null = TẮT — mặc định.
 *
 * Tên nấc tiếng Việt không dấu, cùng lẽ với `MucKhuOn`: đây là GIÁ TRỊ LƯU vào file dự án và
 * vào ô 12 của con dấu clip, nên nó phải là tên không ai muốn «dịch lại cho đẹp» sau này.
 * Tham số của từng nấc ở `THAM_SO_CHONG_RUNG` (engine/ffmpegArgs.ts).
 */
export type MucChongRung = 'nhe' | 'vua' | 'manh';

/**
 * CHỐNG RUNG HAI LƯỢT đặt lên NHÁNH HÌNH của một clip (mũi F10, 31/08) — `vidstab`.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * VÌ SAO CÓ `trfPath` RIÊNG — VÀ VÌ SAO NÓ LÀ THỨ KHIẾN MŨI NÀY KHÁC MỌI MŨI TRƯỚC
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * `lut3d` đọc một file có sẵn trong kho; `vidstabtransform` đọc một file **chưa tồn tại lúc
 * dựng argv**. Nó phải được SINH RA bởi một lượt ffmpeg thứ nhất (`vidstabdetect`) chạy hết
 * clip. Nên hình dạng của mũi này là: một lượt ĐO ghi ra `.trf`, rồi lượt CẮT nạp `.trf` ấy.
 *
 * Đường `.trf` KHÔNG vào con dấu (ô 12 chỉ băm NẤC): nó mang pid và số thứ tự của phiên, băm
 * nó là mọi clip stale sau mỗi lần mở app — cùng bài học `LutAddIn.cubePath` đã ghi ngay trên.
 *
 * TÙY CHỌN như `LutAddIn.cubePath`: `resolveClipAddIns` mô tả nấc trước khi có ai chạy lượt
 * đo, `stagePlanChongRung` (mediaExportService.ts) điền đường vào trước khi lô chạy, và
 * `planAddIns` BỎ QUA chống rung nào còn thiếu đường — thà cắt không chống rung còn hơn ném
 * `vidstabtransform=input=<hư không>` vào ffmpeg, thứ giết cả clip.
 */
export interface ChongRungAddIn {
  /** Nấc — thứ ô 12 của con dấu băm, và thứ giao diện hiện ra. */
  muc: MucChongRung;
  /**
   * Đường `.trf` lượt ĐO sẽ ghi (và lượt CẮT sẽ đọc), trong sân tạm.
   *
   * Vắng ⇒ `planAddIns` bỏ qua. CÓ mặt nghĩa là «đã có chỗ để ghi», không phải «đã ghi xong» —
   * người chạy lượt đo là `native.ts`, và nó chạy ngay trước lượt cắt của chính clip ấy.
   */
  trfPath?: string;
}

/**
 * PHỤ ĐỀ ĐỐT LÊN HÌNH (mũi F12, 31/08) — một mắt lọc `ass=` đọc MỘT file `.ass` đã dọn sân.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * VÌ SAO KHÔNG CHỞ CUE VÀO ĐÂY, MÀ CHỈ CHỞ MỘT ĐƯỜNG DẪN
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Một băng lễ 40 phút ra vài trăm cue. Nhét chúng vào `ClipAddIns` là nhét chúng vào MỌI chỗ
 * `ClipAddIns` đi qua: plan hiển thị, sổ phiên làm việc ghi mỗi giây, và `CutTask` đi qua IPC
 * sang Rust. Chữ chỉ cần tới ĐÚNG MỘT nơi — cái file `.ass` mà libass đọc. Nên add-in này chở
 * đường dẫn, và `soCue` chỉ để tầng trên đếm/hiện, không để dựng gì.
 *
 * TÙY CHỌN như `LutAddIn.cubePath` và `ChongRungAddIn.trfPath`, và vì cùng một lẽ:
 * `resolveClipAddIns` là hàm ĐỒNG BỘ nên nó chỉ nói «clip này có bao nhiêu dòng thoại»; ghi file
 * xuống sân tạm thì không đồng bộ được. `stagePlanPhuDe` (mediaExportService.ts) điền `assPath`
 * trước khi lô chạy, và `planAddIns` BỎ QUA phụ đề nào còn thiếu đường — thà cắt không phụ đề
 * còn hơn ném `ass=<hư không>` vào ffmpeg, thứ giết cả clip.
 *
 * ĐƯỜNG `.ass` KHÔNG VÀO CON DẤU: nó mang số thứ tự của phiên, băm nó là mọi clip stale sau mỗi
 * lần mở app. Ô 13 băm NỘI DUNG (`digestPhuDe`) — cùng bài học hai trường trên đã ghi.
 */
export interface PhuDeAddIn {
  /** Số dòng thoại. Để đếm và để hiện; KHÔNG dùng dựng mắt lọc. */
  soCue: number;
  /** Đường `.ass` ĐÃ DỌN SÂN (tên an toàn cho filtergraph). Vắng ⇒ `planAddIns` bỏ qua. */
  assPath?: string;
}

/**
 * FADE HÌNH (dip-to-black) VÀO / RA của một clip, tính bằng giây (lệnh 04/09 «làm hết transition»).
 *
 * Vắng / null / 0 = không fade — mặc định, để argv của mọi clip cũ không nhích một byte. Đứng ở
 * CUỐI nhánh hình (sau overlay/normalise) để chữ và logo mờ THEO hình — một dip-to-black mà logo
 * studio vẫn sáng trên nền đen là thứ nhìn ra ngay ở giây đầu. Không đổi thời lượng clip.
 */
export interface MoHinh {
  vaoSec?: number | null;
  raSec?: number | null;
}

/**
 * HAI MƯƠI KIỂU `xfade` giữa hai mảnh KỀ NHAU trong một nhóm gộp — đúng tên `xfade=transition=` (cộng
 * hai kiểu riêng ở `KieuChuyenCanhRieng` ngay dưới ⇒ 22 kiểu chọn được).
 *
 * `fadewhite` thêm 11/09 (FC-3, yêu cầu «fade through black/white» — bản 04/09 chỉ có
 * black). Cùng một mắt lọc, cùng một đường xuất, cùng một ô con dấu: không có gì phải làm thêm
 * ngoài mở tên ra, vì `xfade` của ffmpeg đã có sẵn `fadewhite`.
 *
 * MƯỜI HAI TÊN SAU (HM-FC-13) cũng đúng lẽ ấy: sidecar 8.1.2 có sẵn 58 kiểu (`ffmpeg -h
 * filter=xfade`), mở thêm những kiểu mềm hợp phim cưới — tròn mở/đóng, quét tròn, gạt mềm, phóng vào,
 * nhoè ngang, chìm qua xám, phủ/lộ. `check:cut:chuyencanh` hỏi lại sidecar từng tên (sidecar đổi bản
 * mà mất một kiểu là gate đỏ, không phải một clip đỏ lúc render). Tám tên cũ ĐỨNG ĐẦU, không đổi chỗ:
 * argv và con dấu của mọi mối nối cũ trùng từng byte.
 *
 * Tên là GIÁ TRỊ LƯU (file dự án + con dấu nhóm), nên là tên gốc của ffmpeg, không dịch. Chỉ hợp
 * lệ trong nhóm gộp: xfade cần HAI luồng cùng khổ/cùng fps trong một lệnh, thứ chỉ có khi hai
 * mảnh đã được cắt và chuẩn hoá về một profile (`normaliseForConcat`).
 */
export type KieuXfade =
  | 'fade'
  | 'dissolve'
  | 'fadeblack'
  | 'fadewhite'
  | 'wipeleft'
  | 'wiperight'
  | 'slideleft'
  | 'slideright'
  | 'fadegrays'
  | 'hblur'
  | 'smoothleft'
  | 'smoothright'
  | 'coverleft'
  | 'coverright'
  | 'revealleft'
  | 'revealright'
  | 'circleopen'
  | 'circleclose'
  | 'radial'
  | 'zoomin';

/**
 * HAI KIỂU RIÊNG CỦA SKY (HM-FC-13 lát B) — KHÔNG phải tên `xfade`: «tim» (trái tim mở từ tâm
 * khung) và «loesang» (loé trắng trên nền hoà tan). Dựng bằng đồ thị cửa sổ ở `engine/chuyenCanhRieng.ts`
 * (mặt nạ nhỏ + `maskedmerge`), vì `xfade=custom:expr` tính biểu thức TỪNG ĐIỂM ở khổ thật — đo 24/09:
 * ~0,3–0,4 s mỗi khung 1080p, chậm hơn đường mặt nạ ~20–40 lần. Tên tiếng Việt để không bao giờ trùng một
 * kiểu ffmpeg thêm sau này. ĐỔI CÔNG THỨC THÌ ĐỔI TÊN: ô con dấu nhóm chỉ mang tên kiểu.
 */
export type KieuChuyenCanhRieng = 'tim' | 'loesang';

export type KieuChuyenCanh = KieuXfade | KieuChuyenCanhRieng;

export const KIEU_CHUYEN_CANH: readonly KieuChuyenCanh[] = [
  'fade',
  'dissolve',
  'fadeblack',
  'fadewhite',
  'wipeleft',
  'wiperight',
  'slideleft',
  'slideright',
  'fadegrays',
  'hblur',
  'smoothleft',
  'smoothright',
  'coverleft',
  'coverright',
  'revealleft',
  'revealright',
  'circleopen',
  'circleclose',
  'radial',
  'zoomin',
  'tim',
  'loesang',
];

/** Chuyển cảnh từ mảnh này SANG mảnh kế: kiểu + độ dài chồng (giây). Rút tổng thời lượng đúng `giay`. */
export interface ChuyenCanh {
  kieu: KieuChuyenCanh;
  giay: number;
}

/**
 * MỘT LỚP HIỆU CHỈNH ĐÃ RƠI VÀO CLIP NÀY (FC-4, 11/09).
 *
 * Cửa sổ `startSec`/`endSec` là GIÂY TÍNH TỪ ĐẦU CLIP, y hệt mọi add-in khác (`AddInWindow`) —
 * `planAddIns` đổi sang giờ NGUỒN bằng `cuaSoGioNguon` trước khi ghi `enable=`, vì nhánh hình
 * đọc giờ nguồn (retime đứng cuối chuỗi).
 *
 * Lớp áp lên COMPOSITE của hình bên dưới trong phạm vi thời gian ấy: nó đứng SAU `lut3d` của
 * chính clip và TRƯỚC `ass=`/caption/logo — tức nó nhuộm hình, không nhuộm chữ và không đụng
 * tiếng. Đó đúng là luật: «áp lên composite của visual track phía dưới… không ảnh hưởng lớp
 * trên hoặc audio».
 */
export interface DieuChinhAddIn extends AddInWindow {
  matNa?: import('../core/matNa').MatNa;
  /**
   * Ba núm DA của lớp (13/09) — cùng hình với `ClipAddIns.minDa`, kể cả `cubePath` của núm trắng mà
   * `stagePlanTrangDa` điền. Vắng = lớp không đụng da, và chuỗi lọc của lớp y từng byte như trước.
   */
  minDa?: MinDaAddIn;
  /** Chín núm đã chuẩn hoá (`chinhMauCuaClip`), hay vắng nếu lớp chỉ có LUT. */
  mau?: ChinhMau | null;
  /** LUT của lớp, đã dọn sân (`cubePath`). Vắng = lớp không có LUT. */
  lut?: LutAddIn;
  /** Độ mạnh của cả lớp, 0…1. `resolveClipAddIns` đã bỏ lớp khi ≤ 0, nên tới đây luôn > 0. */
  opacity: number;
  /**
   * Hiệu ứng hình của LỚP (HM-FC-12 lát 3) — cùng hình với `ClipAddIns.hieuUng`. Vắng = lớp không mang hiệu
   * ứng, chuỗi lọc của lớp y từng byte như trước. Có ⇒ nhánh lớp chạy KHÔNG gác rồi một `blend` gác cửa sổ.
   */
  hieuUng?: readonly import('../hieuUng').HieuUngAddIn[];
}

/**
 * MẶT NẠ CLIP như lô xuất mang nó: hình học (`core/matNa.ts`) + đường PNG «tấm che» của hình TỰ DO
 * (HM-FC-24) mà `stagePlanMatNaTuDo` vẽ và dọn sân. `pngPath` cùng luật `LutAddIn.cubePath` /
 * `RenderedTextAddIn.pngPath`: TUỲ CHỌN vì `resolveClipAddIns` mô tả trước khi có ai chạm đĩa; hình
 * `tuDo` chưa có nó thì `planAddIns` KHÔNG dựng mắt lọc nào. Bốn hình cũ không đọc trường này.
 */
export interface MatNaAddIn extends MatNa {
  pngPath?: string;
}

export interface ClipAddIns extends SourceAudioFx {
  bienDoi?: import('../core/bienDoiClip').BienDoiClip;
  text?: TextAddIn[];
  images?: ImageAddIn[];
  /**
   * B-ROLL ghép đè lên clip này (FC-2 mũi B7). Vắng / rỗng = KHÔNG một mắt lọc nào và KHÔNG một
   * `-i` nào — điều kiện để một clip trơn giữ `-c copy` và để argv của mọi dự án cũ không nhích
   * một byte.
   */
  videos?: VideoAddIn[];
  /**
   * LỚP HIỆU CHỈNH phủ lên clip này (FC-4). Vắng / rỗng = không mắt lọc nào — và đó là điều kiện
   * để một clip trơn giữ được `-c copy`.
   */
  dieuChinh?: DieuChinhAddIn[];
  music?: MusicAddIn[];
  /** The clip's own audio is dropped; only the added music is heard. */
  muteSource?: boolean;
  /**
   * MẶT NẠ của clip (FC-4 nửa hai). Vắng / null = không dựng mắt lọc nào — và đó là điều kiện để
   * một clip trơn giữ được `-c copy`. Hình học ở `core/matNa.ts`.
   */
  matNa?: MatNaAddIn | null;
  /** Fade hình (dip-to-black) của clip. Vắng / null = không fade. */
  moHinh?: MoHinh | null;
  /**
   * CHỈNH MÀU CƠ BẢN của clip (mũi MÀU 04/09). Vắng / null = không chỉnh — KHÔNG mắt lọc nào.
   *
   * ĐỨNG TRƯỚC `lut` trong khai báo vì nó đứng trước trong FILTERGRAPH, và thứ tự ấy là một bất
   * biến có lý do (xem `planAddIns`): LUT là bước «nhìn cuối», nên nó phải nhận một hình đã cân.
   */
  chinhMau?: ChinhMau | null;
  /**
   * MỊN DA của clip (mũi DA 04/09). Vắng / null = không làm mịn — KHÔNG mắt lọc nào.
   *
   * ĐỨNG TRƯỚC `chinhMau` TRONG FILTERGRAPH dù khai sau nó ở đây (xem `planAddIns`): mặt nạ da
   * đọc Cb/Cr của hình GỐC, nên mọi thứ dịch màu — chín núm chỉnh màu lẫn `lut3d` — phải chạy
   * SAU, không thì ngưỡng da đo trên một tấm hình đã bị nhuộm.
   */
  minDa?: MinDaAddIn | null;
  /** LUT màu của clip (mũi F6). Vắng / null = không áp màu. */
  lut?: LutAddIn | null;
  /** Chống rung hai lượt của clip (mũi F10). Vắng / null = tắt. */
  chongRung?: ChongRungAddIn | null;
  /** Phụ đề đốt lên hình của clip (mũi F12). Vắng / null = không đốt chữ. */
  phuDe?: PhuDeAddIn | null;
  /**
   * QUỸ ĐẠO CỬA SỔ BẢN DỌC BÁM MẶT (HM-AI-22) — mốc (giây từ đầu clip, % khoảng trượt), do
   * `stagePlanBanDoc` (services/mediaExportService.ts) điền lúc XUẤT từ mẫu mặt của engine, cùng lệ
   * `cubePath`/`pngPath`: thứ sinh lúc xuất, không phải trường của clip. Chỉ có nghĩa khi lô chọn
   * `banDoc: 'bamMat'`; một mình nó KHÔNG mở cửa `planAddIns` và KHÔNG ép nén lại (`conGiDeNung` không
   * đếm). Vắng / rỗng ⇒ cửa sổ đứng giữa khung.
   */
  quyDaoDoc?: import('../core/duongCong').DiemMoc[] | null;
  /**
   * HIỆU ỨNG HÌNH MỚI của clip (HM-KT-07): id + tham số ĐẦY ĐỦ đã chuẩn hoá, theo bậc — dựng bởi
   * `hieuUngCuaClip` (sổ `cut/hieuUng/`). Vắng / rỗng = KHÔNG mắt lọc nào. `planAddIns` chuẩn hoá lại
   * một lần nữa (`hieuUngDungDuoc`) nên một mục từ sổ phiên cũ mang id lạ bị bỏ chứ không ném.
   */
  hieuUng?: readonly import('../hieuUng').HieuUngAddIn[];
  /**
   * GHI ĐÈ DẢI MÀU NGUỒN của clip (HM-FC-36) — `VideoSegment.daiMau` qua `daiMauHopLe`. Vắng / null = đọc cờ
   * file, KHÔNG mắt lọc nào. Có ⇒ một mắt `zscale=rin=…` đầu chuỗi hình (`chuoiMauNguon`) và clip bị ép nén lại
   * như mọi hiệu ứng hình khác.
   */
  daiMau?: import('../core/types').DaiMau | null;
}

/**
 * DẢI NHẠC NỀN LIỀN MẠCH của MỘT nhóm gộp — trộn MỘT LẦN, SAU khi các mảnh đã nối xong.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * VÌ SAO KIỂU NÀY PHẢI TỒN TẠI RIÊNG, THAY VÌ DÙNG `MusicAddIn` TRÊN TỪNG MẢNH
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Đại ca báo (bản 3.5, 29/08): «đáng lẽ nó phải cho cắt video và add vào music dựa trên beat,
 * nhưng nó cắt luôn cả video mà cắt luôn music thì đâu là gì là music».
 *
 * Đó KHÔNG phải lỗi đánh máy ở đâu đó — nó là hệ quả thẳng của kiến trúc cũ. `MusicAddIn` là
 * add-in CỦA MỘT MẢNH: `resolveClipAddIns` cắt bed theo phép giao với clip, rồi `buildCutArgs`
 * `atrim` đúng lát ấy và encode nó CÙNG mảnh. Một reel highlight 30 s có 17 mảnh ⇒ 17 lát nhạc
 * được encode ĐỘC LẬP (17 lần AAC priming/padding riêng), rồi `concat -c copy` nối chúng lại.
 * Ở mỗi mối nối có một khe im lặng cỡ vài chục mili giây do priming của lát sau — tai nghe ra
 * ngay là «nhạc bị băm», và không một exit code nào khác 0.
 *
 * Hợp đồng ĐÚNG, và nó là hợp đồng của TÍNH NĂNG chứ không phải chi tiết cài đặt: **nhạc nền là
 * MỘT dải liền mạch chạy suốt file ra; chỉ HÌNH bị cắt, và các điểm cắt rơi đúng nhịp.** Cách
 * duy nhất giữ được điều đó qua FFmpeg là trộn nhạc trong ĐÚNG MỘT lệnh, trên file đã nối —
 * một `atrim` duy nhất, một lần encode AAC duy nhất, một cặp fade duy nhất ở hai đầu.
 *
 * Cái giá: nhóm gộp có bed phải chạy thêm MỘT lượt FFmpeg sau concat. Lượt ấy `-c:v copy` (hình
 * không bị đụng tới một bit nào) và chỉ encode âm thanh, nên nó nhanh hơn hẳn bản cũ — bản cũ
 * bắt CẢ 17 mảnh re-encode HÌNH chỉ vì có nhạc (xem `segmentNeedsReencode`).
 */
export interface BedMix {
  /** Đường dẫn file nhạc trên đĩa. Bed không có path đã bị loại từ tầng plan. */
  path: string;
  /** Đọc từ giây nào trong FILE NHẠC. Trim trái của dải audio + mốc vào nhạc của highlight. */
  sourceOffsetSec: number;
  /** Bed bắt đầu ở giây nào của FILE RA (đã ghép). 0 = ngay từ khung đầu. */
  atSec: number;
  /** Dải nhạc dài bao nhiêu giây trong file ra. ĐÚNG MỘT lát, không bao giờ nhiều hơn. */
  lengthSec: number;
  /** 0–1. */
  volume: number;
  /**
   * BAO FADE CỦA CẢ BED, không phải của lát. Nhóm lấy phần của mình qua `headCutSec` /
   * `fullDurationSec`: fade được CẮT, không TÍNH LẠI — cùng một phép với `core/nhacMoc.ts` và
   * với `MusicAddIn` của đường clip.
   */
  fadeInSec: number;
  /** Nửa kia của bao fade. Đây là chỗ «cắt nhạc ĐÚNG MỘT LẦN ở cuối kèm fade». */
  fadeOutSec: number;
  /**
   * MẤY GIÂY ĐẦU BED bị nhóm này nuốt, và BED DÀI BAO NHIÊU trên thước.
   *
   * Cùng đôi số và cùng lẽ với `MusicAddIn.headCutSec` / `fullDurationSec` — chỉ khác là ở đây
   * người cắt là NHÓM GỘP chứ không phải clip. Trước hôm nay `bedChoNhom` hỏi hai câu nhị phân
   * («nhóm có chứa đầu bed không / đuôi bed không») rồi cho fade hoặc cho 0, nên MỌI nhóm có
   * chuyển cảnh và mọi nhóm highlight bỏ trống một ô nhịp đều bị chém ngang ở cuối: đo thật
   * trên file ra, 6 lát cuối phẳng lì 1,000 trong khi bao fade hứa 0,750 → 0,438 (lệch 0,563).
   *
   * VẮNG = 0 và = độ dài lát, tức «bed nằm khít nhóm»: `musicSteps` không mọc thêm `atrim` nào
   * và chuỗi lọc KHÔNG đổi một byte — nhờ thế mọi người gọi cũ dựng `BedMix` bằng tay
   * (`verify-am-luong`, `verify-ghi-de`) giữ nguyên argv từng byte.
   */
  headCutSec?: number;
  fullDurationSec?: number;
  /** Tốc độ của dải — cùng nghĩa `MusicAddIn.tocDo`. Vắng ⇒ argv y hệt. */
  tocDo?: TocDoClip | null;
  /**
   * Đường cong `amLuong` của CẢ BED (HM-FC-28) — cùng nghĩa `MusicAddIn.duongCong`: mốc tính từ ĐẦU
   * BED, không cắt theo nhóm (`musicSteps` đặt `volume` sau `atrim` thứ nhất, nơi `t` đã là giây kể từ đầu
   * bed; `headCutSec` lo phần nhóm nuốt). Bản trước `bedChoNhom` không chở nó: đo 24/09, bed hạ về
   * 25 % ở giây 5–9 thì khung xem nghe 0,25 còn file gộp ghi hằng 0,8 — to hơn 10,1 dB. Vắng ⇒ argv y hệt.
   */
  duongCong?: DuongCongAddIn;
}

export interface CutTask {
  id: string;
  outputName: string;
  start: number;
  end: number;
  mode: CutMode;
  /**
   * MULTI-SOURCE (Mũi M, 20/08): file nguồn của RIÊNG task này + probe của chính file ấy.
   * Vắng mặt = dùng `RunOptions.source`/`RunOptions.probe` (nguồn chính) — nhờ fallback này mọi
   * caller một-nguồn cũ, và mọi fixture argv của verify-cut, giữ nguyên từng byte. Probe đi kèm
   * per-task vì sàn seek/độ dài là CỦA MỘT FILE: đưa probe nguồn A vào lệnh cắt nguồn B là
   * `-ss` được «sửa» theo một edit-list không tồn tại.
   */
  inputPath?: string;
  probe?: ProbeResult | null;
  /**
   * Overlays and music to composite into this clip. A task carrying any of these is forced to a
   * re-encode by `buildCutArgs` — pixels and mixed audio cannot be stream-copied.
   */
  addIns?: ClipAddIns | null;
  /**
   * Task GỘP (merge, 19/08): có `pieces` nghĩa là file ra được ghép từ các mảnh này, theo đúng
   * thứ tự mảng (= thứ tự timeline lúc build plan). Khi đó `start`/`end`/`mode`/`addIns` cấp
   * task chỉ còn là đại diện cho hiển thị; điều thật sự chạy là từng mảnh — mỗi mảnh một lệnh
   * cắt riêng vào sân tạm, rồi một lệnh concat (xem engine/native.ts). Quy tắc đồng nhất codec
   * nằm ở đó, không phải ở đây.
   */
  /* Mỗi mảnh cũng mang inputPath?/probe? riêng (Mũi M) — nhóm gộp xuyên nguồn của phase sau
     cần chúng, và engine đã phải ép precise cả nhóm ngay khi thấy >1 inputPath (native.ts). */
  pieces?: Array<{
    start: number;
    end: number;
    mode: CutMode;
    addIns?: ClipAddIns | null;
    inputPath?: string;
    probe?: ProbeResult | null;
    /**
     * Chuyển cảnh SANG mảnh kế tiếp (04/09). Chỉ có nghĩa khi có mảnh kế; ở mảnh chót thì
     * `duToanNhomGop` bỏ qua. Có nó là cả nhóm ép `precise` + chuẩn hoá, và tổng thời lượng
     * file ra bớt đúng `giay` — mọi nơi đọc «dài = Σ mảnh» phải trừ nó (xem `tongGiayChuyenCanh`).
     */
    chuyenCanhRa?: ChuyenCanh | null;
  }>;
  /**
   * Nhạc nền của CẢ NHÓM — trộn một lần sau concat (xem `BedMix`). Chỉ có nghĩa cùng `pieces`.
   *
   * Có trường này thì các mảnh KHÔNG được mang `addIns.music` nữa: hai đường cùng đổ nhạc vào
   * một file là bed nghe đúp. `buildExportPlan` là chỗ giữ bất biến ấy, và gate
   * `verify-highlight-nhac.ts` canh nó.
   */
  bedMix?: BedMix[];
  /**
   * Tắt tiếng gốc của video trong lượt trộn cuối.
   *
   * Đứng ở cấp TASK chứ không cấp mảnh vì lượt trộn cuối chạy trên file ĐÃ NỐI: nó không còn
   * nhìn thấy từng mảnh nữa. `true` khi mọi mảnh của nhóm đều tắt tiếng — nửa nhóm tắt nửa
   * không thì tiếng gốc đã bị bỏ ngay lúc cắt mảnh, và ở đây không được bỏ thêm lần nữa.
   */
  bedMuteSource?: boolean;
}

export interface CutProgress {
  taskId: string;
  /** 0–100. FFmpeg reports the output timestamp, which maps cleanly onto a percentage. */
  percent: number;
  /** Output seconds produced so far. */
  outSeconds: number;
  speed?: string;
  /**
   * CHẶNG đang chạy, khi nó không phải là «đang cắt» (mũi F5, 31/08).
   *
   * `canTieng` = lượt ĐO của chuẩn âm lượng cả băng: ffmpeg đang đọc hết reel để đo độ to, không
   * ghi một byte nào. Không có nhãn này thì thanh tiến độ chạy lại từ đầu lần thứ ba trong cùng
   * một task và app trông như treo — mà nó đang làm đúng việc.
   *
   * `doRung` = lượt ĐO của chống rung hai lượt (P11, 04/09): ffmpeg đọc trọn clip để ghi đường đi
   * của máy quay, chưa cắt một khung nào. Cùng bệnh với `canTieng`: thang tiến độ chia 0…55 cho
   * lượt đo, và không có nhãn thì một clip bật chống rung trông như «cắt» chậm gấp 4,6 lần.
   *
   * `toDuyet` = tờ duyệt khung + ảnh bìa (HM-FC-25): clip ĐÃ ghi xong, ffmpeg đang đọc lại file ra
   * để làm hai file phụ bên cạnh nó. Không có nhãn thì hàng đứng ở 99 % mà không ai giải thích.
   *
   * Khoá chứ không phải câu tiếng Việt: chữ hiện ra là việc của giao diện, và giao diện có hai
   * ngôn ngữ.
   */
  chang?: 'canTieng' | 'doRung' | 'toDuyet';
}

export interface CutOutcome {
  taskId: string;
  ok: boolean;
  outputPath?: string;
  sizeBytes?: number;
  errorMessage?: string;
  elapsedMs: number;
  /**
   * Something the operator should know about a clip that nonetheless SUCCEEDED, in a sentence they
   * can read. Undefined on the ordinary case, which is nearly all of them.
   *
   * It exists for one thing today and that thing is worth naming: on Windows `ffmpeg -encoders`
   * lists chips the machine cannot actually open, so a batch can quietly step down from NVENC to
   * Quick Sync or all the way to libx264 (`afterFailure` in `src/engine/native.ts`) and every clip
   * still reports as a plain success. Without this field the only trace was the run being three
   * times slower than the dialog promised, which is a thing to notice rather than a thing to be
   * told. `errorMessage` could not carry it — that field means the clip failed.
   */
  note?: string;
  /**
   * Tờ duyệt khung + ảnh bìa của clip này (HM-FC-25) — chỉ có khi công tắc bật VÀ clip ghi xong.
   * TÁCH khỏi `note` có chủ ý: hộp Xuất gom `note` vào khối «Không dùng được chip video» (ghi chú
   * hạ bậc encoder), nên một câu về ảnh bìa đặt vào đó là đứng dưới sai tiêu đề.
   */
  toDuyet?: KetQuaToDuyet;
}

export interface RunOptions {
  source: SourceRef;
  tasks: CutTask[];
  settings: RenderSettings;
  probe: ProbeResult | null;
  onProgress?: (progress: CutProgress) => void;
  onTaskDone?: (outcome: CutOutcome) => void;
  /** Aborting stops after the current task; a half-written file is deleted. */
  signal?: AbortSignal;
}

export interface Engine {
  readonly capabilities: EngineCapabilities;

  /** Native file picker (desktop) or `<input type=file>` (web) — CHỌN ĐƯỢC NHIỀU (Mũi D,
   *  27/08): trả về theo đúng thứ tự hộp thoại trả, hộp bị đóng thì mảng rỗng. Trần 6 nguồn là
   *  luật của store — người gọi (`useLoadSource.loadSource`) cắt phần dư và nói ra, engine
   *  không tự quyết. */
  pickSources(): Promise<SourceRef[]>;
  /** Native folder picker. Web engines that cannot do this return null. */
  pickOutputDir(): Promise<string | null>;

  /**
   * Picks an overlay image or a music file.
   *
   * Separate from `pickSources` because the answer has to carry a `url` as well as a `path`: the
   * overlay lane previews the asset immediately, and the exporter needs a path FFmpeg can open.
   */
  pickMedia(kind: MediaKind): Promise<MediaRef | null>;

  probe(source: SourceRef): Promise<ProbeResult | null>;

  /**
   * Keyframe timestamps in a window around a point, used to predict how far a `copy` cut will
   * drift. Returning an empty array is valid — the clip card then shows no drift badge at all,
   * rather than a wrong number.
   */
  keyframesNear(source: SourceRef, atSeconds: number, windowSec: number): Promise<number[]>;

  /** Runs the batch. Resolves when every task has finished, failed, or been cancelled. */
  run(options: RunOptions): Promise<CutOutcome[]>;

  /*
   * ── File dự án `.fastcut.json` — thêm 15/08 cho app gộp (xem `services/projectFile.ts`) ──
   *
   * Hai phương thức TUỲ CHỌN, không bắt buộc, để một engine khác (hoặc một bản mock trong script
   * kiểm) cài `Engine` như trước vẫn biên dịch — luật «chỉ thêm, không sửa» của lần gộp. Cả hai
   * engine thật đều cài; `services/projectFile.ts` kiểm `undefined` rồi báo bằng lời.
   */

  /**
   * Hộp chọn một file dự án. Cùng `SourceRef` với `pickSources`: trên desktop `path` là đường dẫn
   * thật để `readTextFile` đọc; trên web là nhãn `web:` trỏ vào `File` engine giữ trong bộ nhớ.
   */
  pickProjectFile?(): Promise<SourceRef | null>;
  /** Đọc file chữ UTF-8 tại `path` (đường dẫn thật hoặc nhãn `web:` do `pickProjectFile` trả). */
  readTextFile?(path: string): Promise<string>;

  /**
   * NGHE THỬ hiệu ứng tiếng trên MỘT clip, trước khi cam kết cả lô (mũi F4, 31/08).
   *
   * Trả về một URL phát được (`asset://…` trong webview), hay `null` khi bản dựng này không chạy
   * được FFmpeg. TUỲ CHỌN đúng vì lẽ ấy: bản web không có gì để chạy, và ép nó cài một phương
   * thức chỉ để ném lỗi là bắt mọi bản mock trong script kiểm cùng cài theo.
   *
   * Người gọi KHÔNG dựng args: nó chỉ nói clip nào, từ giây nào, dài bao nhiêu, hiệu ứng gì —
   * `buildNgheThuArgs` dựng chuỗi lọc, và nó dựng bằng ĐÚNG `sourceAudioSteps` mà lượt render
   * dùng. Một người gọi tự dựng argv là một chỗ để cái Đại ca duyệt bằng tai khác cái app giao.
   */
  ngheThuTieng?(request: {
    inputPath: string;
    startSec: number;
    lengthSec: number;
    fx: SourceAudioFx | undefined;
  }): Promise<string | null>;

  /**
   * Ô MẪU MÀU — MỘT khung của clip, đã áp đúng LUT sắp nung (mũi F6, 31/08).
   *
   * ══════════════════════════════════════════════════════════════════════════════════════════
   * VÌ SAO PHẢI LÀ MỘT Ô ẢNH RIÊNG, KHÔNG PHẢI KHUNG XEM LỚN
   * ══════════════════════════════════════════════════════════════════════════════════════════
   * Khung xem của Fast Cut là thẻ `<video>` với một `<canvas>` TRONG SUỐT đè lên, và canvas ấy
   * chỉ vẽ overlay: cả `VideoPlayer.tsx` (3282 dòng) có ĐÚNG MỘT lời `drawImage`, và nó vẽ một
   * ảnh overlay — không bao giờ `drawImage(video, …)`. Pixel của video không đi qua canvas, nên
   * không có chỗ nào để áp LUT lên khung xem lớn mà không đổi kiến trúc một file đã đầy sẹo
   * (ba lối đã cân, đây là lối C — xem `BangChonMau`).
   *
   * Ô mẫu này đi qua CHÍNH ffmpeg và CHÍNH `chuoiLut` (ffmpegArgs) mà lượt render dùng, nên nó không thể
   * lệch màu với file ra — đó là cả giá trị của nó so với một phép xấp xỉ vẽ bằng WebGL.
   *
   * TUỲ CHỌN vì bản web không chạy được FFmpeg; người gọi ẩn ô mẫu thay vì hiện một ô hỏng.
   * `null` = bản dựng này không làm được. Trả về một URL ảnh xem được.
   */
  xemThuMau?(request: {
    inputPath: string;
    /** Giây TRONG NGUỒN để lấy khung. */
    atSec: number;
    /** id LUT trong kho, hay `null` để lấy khung GỐC làm vế so sánh. */
    lutId: string | null;
    /** Cường độ 0…1. Bỏ qua khi `lutId` là `null`. */
    cuongDo: number;
    /**
     * Chín núm chỉnh màu (mũi MÀU 04/09), hay `null` cho vế GỐC.
     *
     * CÙNG một ô mẫu, KHÔNG một đường thứ hai: khung xem lớn không áp được chỉnh màu vì đúng cái
     * lý do kiến trúc đã viết ngay trên cho LUT (pixel video không đi qua canvas). Dựng một cơ chế
     * xem thử thứ hai cho chín núm là hai đường xấp xỉ để lệch nhau — trong khi ô mẫu này đã đi
     * qua CHÍNH `chuoiChinhMau` và CHÍNH thứ tự (chỉnh màu → LUT) mà lượt render dùng.
     */
    mau?: ChinhMau | null;
    /** Chuỗi màu nguồn của clip (`chuoiMauNguon`, HM-FC-15/36) — cả hai vế ô mẫu đọc nguồn như lượt render. */
    mauNguon?: string | null;
  }): Promise<string | null>;

  /**
   * Ô XEM MẪU CHUYỂN CẢNH (HM-FC-13) — một đoạn video ngắn: khung A đứng yên → chuyển cảnh
   * `kieu` dài `giay` → khung B đứng yên, dựng bằng CHÍNH `chuoiChuyenCanh` của mối nối thật.
   *
   * Khung xem lớn chỉ vẽ lại được hai kiểu chìm qua màu (`xemThuDuoc`); hai mươi kiểu còn lại cần
   * hình B, thứ khung xem không có. Ô mẫu trả lời câu «mối nối NÀY sẽ trông thế nào» trước khi
   * render cả nhóm. Khung tham chiếu cache theo mối nối, video cache theo kiểu + giây — đổi qua lại
   * giữa các kiểu không đọc lại nguồn. TUỲ CHỌN như `xemThuMau`: bản web không có FFmpeg.
   */
  xemThuChuyenCanh?(request: {
    /** Khung A: file nguồn + giây TRONG NGUỒN (khung cuối trước khi chuyển cảnh bắt đầu). */
    a: { path: string; atSec: number };
    /** Khung B: file nguồn + giây TRONG NGUỒN (khung đầu sau khi chuyển cảnh xong). */
    b: { path: string; atSec: number };
    kieu: KieuChuyenCanh;
    /** Giây chồng ĐÃ KẸP (`chuyenCanhCuaClip`) — ô mẫu chạy đúng tốc độ của file ra. */
    giay: number;
    /** Khổ ô (chẵn): cả hai khung được đóng viền đen vào đúng khổ này như mảnh của nhóm gộp. */
    rong: number;
    cao: number;
  }): Promise<string | null>;
}
