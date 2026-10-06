/**
 * Domain model for the scene splitter.
 *
 * One rule runs through everything here: a `Segment` is a *description of an intent to cut*, and it
 * is kept separate from the CSV row it came from. The raw row is preserved verbatim on
 * `Segment.source` so the UI can always show the user what the spreadsheet actually said, even
 * after they have dragged the in/out points around.
 */

import type { ColumnResolution } from './logSchema';
import type { KieuPhuDe } from '../services/phuDeService';

/** A row of the CSV exactly as read, before any interpretation. */
export interface RawRow {
  /** 1-based row number in the original file, so error messages match what the user sees in Sheets. */
  rowNumber: number;
  cells: string[];
}

/** Hàng dữ liệu đầu khi KHÔNG dò được tiêu đề lẫn timecode — hợp đồng gốc: 1 tên dự án, 2 tiêu đề. */
export const DATA_START_ROW = 3;

export type SegmentRole =
  /** A leaf: an actual scene to export. */
  | 'leaf'
  /** A section header that fully contains other rows. Not exported by default. */
  | 'parent';

export interface Segment {
  id: string;
  /** Seconds from the start of the merged source file. */
  start: number;
  end: number;

  /** Column F — the filename the user asked for, before sanitising. */
  rawName: string;
  /** Column C. */
  part: string;
  /** Column D. Often `-` or empty. */
  product: string;
  /** Column E. */
  detail: string;

  role: SegmentRole;
  /** Row numbers of the segments this one contains. Only meaningful for `role: 'parent'`. */
  childRowNumbers: number[];

  /** Whether this segment will be exported. Parents default to false. */
  enabled: boolean;

  /** Per-segment override of the global cut mode. `null` = follow the global setting. */
  cutModeOverride: CutMode | null;

  source: RawRow;
}

/**
 * How a cut is performed.
 *
 * `copy` never decodes a frame, so it runs at disk speed and loses nothing — but a cut can only
 * land on a keyframe, so the real start drifts backwards to the previous keyframe (typically
 * 0–2 s on camera footage, more on long-GOP files).
 *
 * `precise` re-encodes, so the cut lands on the exact frame at the cost of time and a generation
 * of quality loss.
 */
export type CutMode = 'copy' | 'precise';

export interface ProbeStream {
  index: number;
  codecType: 'video' | 'audio' | 'subtitle' | 'data' | 'other';
  codecName: string;
  width?: number;
  height?: number;
  /** Frames per second as a float, resolved from the `r_frame_rate` fraction. */
  fps?: number;
  channels?: number;
  sampleRate?: number;
  /*
   * TÍN HIỆU MÀU của luồng (HM-FC-15/16/36) — nguyên chuỗi ffprobe (`color_transfer`, `color_primaries`,
   * `color_space`, `color_range`, `pix_fmt`) + độ sâu bit suy ra. Khoá VẮNG khi file không khai (hoặc khai
   * `unknown`): «không khai» không phải «SDR chắc chắn», và giao diện phải nói được điều đó. Đọc bằng
   * `docMauLuong` (engine/mauNguon.ts); dịch sang argv chỉ qua danh sách trắng ở đó.
   */
  colorTransfer?: string;
  colorPrimaries?: string;
  colorSpace?: string;
  colorRange?: string;
  pixFmt?: string;
  bitDepth?: number;
}

/**
 * GHI ĐÈ DẢI MÀU NGUỒN (HM-FC-36): `'tv'` = đọc như dải hẹp 16–235, `'pc'` = đọc như dải đủ 0–255, thay cho cờ
 * file khai. Tên theo ffprobe (`color_range=tv|pc`) để ô «file khai» và ô «ghi đè» nói cùng một thứ tiếng.
 */
export type DaiMau = 'tv' | 'pc';

/** What `ffprobe` told us about the source file. */
export interface ProbeResult {
  durationSec: number;
  /**
   * Mốc của MẪU HÌNH ĐẦU TIÊN trong file, tính bằng giây (`start_time` của ffprobe).
   *
   * Không phải số trang trí — đây là sàn cho mọi cú seek. ĐO ĐƯỢC trên WKWebView với clip điện
   * thoại của studio (2160x3840, `start_time` 0,165990): seek tới 0 · 0,001 · 0,034 · 0,084 đều
   * KHÔNG trình được khung nào (WebKit vẫn bắn `seeked` và kéo readyState lên 4, nên nhìn từ JS
   * thì mọi thứ có vẻ ổn), còn seek 0,167 trở đi mới có ảnh. `video.seekable` báo [0, 15.133] —
   * nó nói dối, không dùng làm sàn được. File có edit list là chuyện thường của mọi máy quay.
   * 0 khi file bắt đầu ở đúng 0. KHÔNG BẮT BUỘC vì bản web và các chỗ dựng ProbeResult bằng tay
   * (test, nhánh web.ts) không có ffprobe để hỏi — thiếu thì mọi nơi đọc đều quy về 0.
   */
  startTimeSec?: number;
  sizeBytes: number;
  formatName: string;
  bitrateBps: number;
  streams: ProbeStream[];
  /** Convenience: the first video stream, if any. */
  video?: ProbeStream;
  audio?: ProbeStream;
}

export type IssueLevel = 'error' | 'warning' | 'info';

/**
 * Something the validator found. `error` blocks rendering; `warning` is shown but can be
 * overridden; `info` is a note.
 */
export interface Issue {
  id: string;
  level: IssueLevel;
  /** Row number in the CSV, when the issue belongs to a specific row. */
  rowNumber?: number;
  segmentId?: string;
  title: string;
  detail: string;
  /** What the app will do (or did) about it, in plain Vietnamese. */
  resolution?: string;
}

export interface ParseResult {
  segments: Segment[];
  issues: Issue[];
  /** Rows that were read but produced no segment, with the reason. */
  skipped: { rowNumber: number; reason: string }[];
  /** Total rows examined from `resolution.dataStartRow` onward. */
  rowsExamined: number;
  /** Cột nào đóng vai nào, tìm thấy ở hàng nào — để câu lỗi và Callout nhập nói đúng chữ cột. */
  resolution: ColumnResolution;
}

export type JobStatus = 'pending' | 'running' | 'done' | 'failed' | 'cancelled' | 'skipped';

export interface RenderJob {
  segmentId: string;
  /** Final on-disk filename, already sanitised and de-duplicated. */
  fileName: string;
  start: number;
  end: number;
  mode: CutMode;
  status: JobStatus;
  /** 0–100. */
  progress: number;
  /** Bytes written so far, when the engine can report it. */
  bytesWritten?: number;
  errorMessage?: string;
  startedAt?: number;
  finishedAt?: number;
}

export interface RenderSettings {
  /** Absolute path (native) or directory handle name (web). */
  outputDir: string;
  mode: CutMode;
  /** Container for the output. `same` keeps the source container, which is required for `copy`. */
  container: 'same' | 'mp4' | 'mov' | 'mkv';
  /** Only used by `precise`. */
  encoder: 'auto' | 'h264' | 'hevc' | 'prores';
  /** Only used by `precise`. Constant-quality value; lower is better. */
  quality: number;
  /** Run N cuts at once. Stream copy is I/O bound, so more is not always faster. */
  concurrency: number;
  /** Also write a manifest.json describing every exported clip. */
  writeManifest: boolean;
  /**
   * Replace a file that is already in the output folder.
   *
   * Read this as "may FFmpeg write over what is there", **not** as "skip what is already done".
   * There is no skip. With this off the argv carries `-n`, and on FFmpeg 8.1.2 `-n` against an
   * existing file prints "File '…' already exists. Exiting." to stderr and **exits zero** (measured,
   * in both copy and precise mode). The host reads a zero exit as success and reports the *old*
   * file's byte count, so the row goes green, the clip is written into manifest.json, and nothing
   * was written at all. Off is therefore not a safety net; it is a way to be told a batch succeeded
   * when it did nothing.
   */
  overwrite: boolean;
  /**
   * Prefix every output name with its playback order — `01_`, `02_`, …
   *
   * Here rather than in the render dialog's local state so the CSV importer's OUTPUT FILE column
   * plans from the same value. It did not: with the switch on, the preview showed `NAME.mp4` and the
   * export wrote `01_NAME.mov`, every character right except the two that decide the filename.
   */
  indexPrefix: boolean;
  /**
   * CHUẨN ÂM LƯỢNG CẢ BĂNG — `loudnorm` hai lượt trên REEL ĐÃ NỐI (mũi F5, 31/08).
   *
   * Thuốc cho câu Đại ca nêu: «hết cảnh mỗi bản giao một mức to nhỏ khác nhau».
   *
   * ⚠️ CHỈ ÁP CHO NHÓM GỘP (reel/highlight), KHÔNG áp cho từng clip rời — lý do đo được: chuẩn từng clip là mỗi clip to bằng nhau nhưng KHÁC CHẤT, nối lại nghe như
   * thang máy. Lô toàn clip rời thì ô này không đổi một byte nào của file ra; giao diện phải nói
   * ra điều đó chứ không để người dùng tự đoán.
   *
   * ⚠️ BẬT LÀ THÊM MỘT LƯỢT ĐỌC HẾT FILE. Lượt ĐO không ghi gì nhưng phải nghe cả băng.
   */
  chuanAmLuong: boolean;
  /** Đích của chuẩn âm lượng. Xem `DICH_AM_LUONG` (engine/ffmpegArgs.ts) để biết từng con số. */
  mucAmLuong: MucAmLuong;
  /** Kiểu phụ đề MẶC ĐỊNH của dự án (04/09) — clip không tự khai thì nghe theo đây;
   *  null = theo mặc định app. Vào con dấu qua `digestPhuDe(bang, phuDeKieu)` (chỉ clip CÓ dòng). */
  phuDeKieu: KieuPhuDe | null;
  /**
   * ĐỘ PHÂN GIẢI RA — số là CẠNH NGẮN mục tiêu; `null` = giữ nguyên khổ nguồn (C04, 12/09).
   *
   * ⚠️ CẠNH NGẮN, KHÔNG PHẢI CẠNH DÀI, và đây là chỗ bản đề xuất của C04 nói SAI — đo lại 12/09
   * mới thấy: master dọc của Boss là 2160×3840. Lấy CẠNH DÀI = 1080 thì «bản 1080p nhẹ để up
   * Facebook» ra một file **608×1080**, tức nhỏ hơn nửa cái khách chờ; lấy CẠNH NGẮN = 1080 ra
   * **1080×1920**, đúng cái mọi nền tảng gọi là 1080p. Ngang thì hai luật trùng nhau (3840×2160
   * ⇒ 1920×1080) nên chỉ băng dọc mới lộ ra sự khác nhau — và băng dọc là phần lớn việc của kho
   * này. Luật ấy sống trong MỘT chuỗi filter (`chuoiKhoHinhRa`, engine/ffmpegArgs.ts), không
   * chép sang JS: xoay máy (rotate metadata) làm `probe.width/height` nói khổ MÃ HOÁ trong khi
   * mắt lọc nhận khổ HIỂN THỊ — tính bằng JS là ca xoay bị bóp méo.
   *
   * KHÔNG BAO GIỜ PHÓNG TO: chuỗi mang sẵn `min(...)`, nên 720p xin 1080p ra đúng 720p (đo
   * 12/09: 1280×720 ⇒ 1280×720). Phóng to là bán cho khách một file nặng hơn mà không nét hơn.
   */
  khoHinhRa: KhoHinhRa;
  /**
   * FPS RA — `null` = theo nguồn (giữ nguyên nếp cũ: `-r` lấy từ `probe.video.fps`).
   *
   * Đặt số là ghi đè nguồn ấy ở `encodeArgs`, chứ KHÔNG thêm một mắt `fps=` thứ hai: hai vật
   * cùng quyết một con số là hai vật sẽ lệch nhau (`-r 60` sau một mắt `fps=30` sẽ nhân đôi lại
   * đúng những khung vừa bỏ).
   */
  fpsRa: FpsRa;
  /**
   * BITRATE MỤC TIÊU, Mbps — `null` = đi theo NẤC CHẤT LƯỢNG (CRF và các thang tương đương).
   *
   * HAI CHẾ ĐỘ LOẠI TRỪ NHAU, không phải hai núm cộng vào nhau: đặt số ở đây là `encodeArgs`
   * THÔI gửi cờ chất lượng xuống và gửi `-b:v/-maxrate/-bufsize`. Gửi cả hai là để encoder tự
   * chọn cái nó thích — nvenc nghe `-b:v`, libx264 nghe `-crf`, và cùng một lô ra hai luật.
   */
  bitrateRa: number | null;
  /**
   * PHẦN TRỐNG KHI NHÓM GỘP NỐI NGUỒN KHÁC TỈ LỆ (HM-FC-14 · HM-AI-29) — `'den'` = viền đen
   * như trước nay (MẶC ĐỊNH, quyết định 19 của Boss); `'mo'` = lấp bằng chính khung ấy phóng phủ
   * kín, làm mờ, tối nhẹ (`chuoiNenMo`, engine/ffmpegArgs.ts — MỘT hàm dùng chung với clip ảnh).
   *
   * Chỉ nhóm gộp NHIỀU NGUỒN mới có khối chuẩn hoá hình (`normaliseForConcat`), nên clip rời và
   * nhóm một nguồn ra đúng từng byte như cũ dù ô này là gì. TUỲ CHỌN, vắng = `'den'`, cố ý KHÔNG có
   * trong `DEFAULT_RENDER_SETTINGS` (cùng luật `toDuyetAnhBia`): khoá mặc định mới làm đổi byte MỌI file
   * dự án từ nay về sau; chọn lại «viền đen» thì gỡ khoá chứ không ghi `'den'`. `'den'` ⇒ argv trùng từng byte hôm qua
   * (gate `check:cut:nenmo` ghim chuỗi cũ).
   */
  nenKhacTiLe?: NenKhacTiLe;
  /**
   * TỜ DUYỆT KHUNG + ẢNH BÌA (HM-FC-25) — mỗi clip giao xong có thêm `<tên>_contact.jpg`
   * (lưới 6 × 5 khung) và `<tên>_poster.jpg` (một khung KHÔNG đen) nằm cạnh nó, và manifest.json
   * ghi tên hai file ấy. Hàm làm: `engine/toDuyet.ts`.
   *
   * TUỲ CHỌN, vắng = TẮT, và cố ý KHÔNG có trong `DEFAULT_RENDER_SETTINGS`: bộ ghi dự án chép
   * `{ ...cutSettings }`, nên một khoá mặc định mới là đổi byte mọi file dự án từ nay về sau dù
   * không ai đụng tới công tắc. Vắng thì dự án cũ và dự án mới-chưa-bật ra đúng từng byte như trước.
   *
   * KHÔNG vào con dấu (`RENDER_SETTINGS_DOI_BYTE` khai `false`): nó ghi THÊM file bên cạnh, không đổi
   * một byte nào của clip — cùng lẽ `writeManifest`.
   */
  toDuyetAnhBia?: boolean;
  /**
   * BẢN DỌC 9:16 TỪ NGUỒN NGANG (HM-AI-22) — `'tat'` = giữ khung nguồn như trước nay (hành vi
   * mặc định, quyết định 19: tuỳ chọn riêng). `'nenMo'` = cả khung ngang giữa khung dọc, nền mờ (`chuoiNenMo`);
   * `'bamMat'` = cửa sổ 9:16 trượt theo mặt (quỹ đạo engine, `core/banDoc.ts`). Chỉ clip NGANG đổi khung;
   * nhưng như `khoHinhRa`, bật là cả lô nén lại (`epNenLai`). TUỲ CHỌN, vắng = `'tat'`, cố ý KHÔNG có trong
   * `DEFAULT_RENDER_SETTINGS` (cùng luật `toDuyetAnhBia`/`nenKhacTiLe`); chọn lại «giữ khung» thì GỠ khoá.
   * Vắng/`'tat'` ⇒ argv trùng từng byte hôm qua (gate `check:cut:reframe` khối A).
   */
  banDoc?: BanDoc;
  /**
   * GIỮ 10-BIT (HM-FC-16) — nguồn 10-bit ra HEVC Main10 (`-profile:v main10 -pix_fmt p010le`) thay cho
   * 4:2:0 8-bit. Chỉ có hiệu lực khi bộ nén là HEVC trên chip VideoToolbox VÀ nguồn ≥ 10-bit — một câu trả lời
   * duy nhất `muoiBitHieuLuc` (engine/mauNguon.ts). Nguồn HDR thì đuôi chuỗi HDR→BT.709 cũng ra 10-bit.
   * TUỲ CHỌN, vắng = TẮT, cố ý KHÔNG có trong `DEFAULT_RENDER_SETTINGS` (`BAY-FAST-CUT.md` §C-63: khoá mặc
   * định mới đổi byte mọi file dự án); tắt lại thì GỠ khoá. Vắng ⇒ argv trùng từng byte bản chưa có trường này
   * (gate `check:cut:hdr` khối A).
   */
  giu10bit?: boolean;
  /**
   * HẠ VỀ STEREO (TAY-A3, chốt 26/09) — clip NÉN LẠI có tiếng nguồn > 2 kênh ra `-ac 2` 192k. Mặc định
   * giữ bố cục kênh (5.1 ⇒ AAC 512k, bảng `BITRATE_AAC_THEO_KENH`); hạ stereo chỉ là lựa chọn TƯỜNG MINH.
   * Clip copy giữ nguyên tiếng. TUỲ CHỌN, vắng = TẮT, cố ý KHÔNG có trong `DEFAULT_RENDER_SETTINGS` (§C-63);
   * tắt lại thì GỠ khoá. Vắng ⇒ argv trùng từng byte.
   */
  haStereo?: boolean;
}

/** Hai cách lấp phần trống khi khung ra khác tỉ lệ nguồn — xem `RenderSettings.nenKhacTiLe`. */
export type NenKhacTiLe = 'den' | 'mo';

/** Bản dọc 9:16 từ nguồn ngang — xem `RenderSettings.banDoc`. */
export type BanDoc = 'tat' | 'nenMo' | 'bamMat';

/**
 * CẠNH NGẮN MỤC TIÊU của file ra. Bốn nấc vì bốn nấc là cái khách gọi tên («4K», «2K», «1080p»,
 * «720p»); ô nhập tự do bị loại vì nó đẻ ra khổ lẻ, mà khổ lẻ + yuv420p là ffmpeg ĐỎ CỨNG.
 */
export type KhoHinhRa = 2160 | 1440 | 1080 | 720 | null;

/**
 * FPS RA. Bốn số là bốn nếp giao hàng thật: 60 (thể thao/đời thường), 30 (mạng), 25 (PAL, đài
 * Việt Nam), 24 (điện ảnh). Không cho số lẻ: `-r 23.5` là một băng không nền tảng nào nhận.
 */
export type FpsRa = 60 | 30 | 25 | 24 | null;

/**
 * ĐÍCH ĐỘ TO CỦA BĂNG GIAO KHÁCH.
 *
 *   · `mang`     −14 LUFS · TP −1,5 — YouTube · Facebook · TikTok. MẶC ĐỊNH.
 *   · `phatsong` −23 LUFS · TP −1,0 — chuẩn phát sóng EBU R128, cho đài/đơn vị đòi đúng chuẩn ấy.
 *
 * Vì sao mặc định là `mang`: giao ở −23 rồi đưa lên mạng thì nền tảng kéo to lên 9 dB, và thứ nó
 * kéo to gồm cả tiếng gió lẫn tiếng ho của khách. Cho đổi được vì có khách đòi giao theo chuẩn
 * phát sóng, và đổi một hằng số trong mã không phải là «cho đổi được».
 */
export type MucAmLuong = 'mang' | 'phatsong';

export const DEFAULT_RENDER_SETTINGS: RenderSettings = {
  outputDir: '',
  mode: 'copy',
  container: 'same',
  encoder: 'auto',
  quality: 20,
  // Measured, not guessed — `npx tsx scripts/benchmark-cut.ts` re-runs the whole thing.
  //
  // 21 clips / 6.53 GB out of the real 4K master, stream copy, best of 5 runs per lane count:
  //   1 lane 29.57s · 2 lanes 20.07s · 3 lanes 18.70s · 4 lanes 18.78s · 6 lanes 19.17s · 8 lanes 17.59s
  // A copy never decodes a frame, so this is the disk talking: it climbs steeply to 3-4 lanes
  // (226 → 356 MB/s) and then flattens. Above 3, the lane counts are inside each other's
  // run-to-run spread — lane 4 alone ranged 18.78-20.93s across rounds — so 8 being nominally
  // quickest is not a result worth defending. 4 is where the curve stops climbing, and it is
  // reliably ahead of the inherited 2 (mean 19.87s vs 21.84s).
  //
  // Deliberately NOT 8, even though 8 won the copy sweep by ~1.2s. The same number governs a
  // FRAME EXACT batch, and libx264 is hurt by every extra lane because one encode already
  // saturates all ten cores (633% CPU): 105s of footage took 156.5s at 1 lane, 212.4s at 4,
  // 206.0s at 8. On the real batch that is the difference between ~55 and ~75 minutes. Trading
  // twenty minutes off the slow path to win one second on the fast one is not a trade.
  // (h264_videotoolbox is indifferent — 58.6s / 57.2s / 57.2s at 1 / 4 / 8 lanes — because the
  // media engine serialises the work itself.)
  //
  // The honest headline: concurrency is not the lever. Every lane count above cuts this batch in
  // under 30 seconds. Choosing FRAME EXACT over FAST COPY costs ~50 minutes. That is the lever.
  concurrency: 4,
  writeManifest: true,
  // Default ON, reversing the old default, because of the `-n` exit-zero behaviour documented on the
  // field above. The old default let a re-run after a stopped batch report "7 clip(s) written" while
  // touching nothing — including leaving a truncated file in place under a correct clip name. A
  // re-run that really re-cuts is slower and true; the alternative is faster and false.
  overwrite: true,
  indexPrefix: false,
  // MẶC ĐỊNH BẬT. Cái giá là một lượt đọc thêm trên nhóm gộp; cái được là băng giao
  // khách nào cũng cùng một mức to. Đại ca tắt được ngay trong hộp RENDER nếu vội.
  chuanAmLuong: true,
  mucAmLuong: 'mang',
  phuDeKieu: null,
  // BA MẶC ĐỊNH «NHƯ NGUỒN» (C04, 12/09) — và cả ba phải là `null` chứ không phải một con số
  // «an toàn»: argv của một lô KHÔNG đụng tới ba ô này phải TRÙNG TỪNG BYTE argv của hôm qua,
  // không thì cả kho clip đã cắt thành stale và Boss phải cắt lại 31 clip để nhận đúng byte cũ.
  // Fixture `scripts/cut/fixtures/argv_cases.json` (`check:cut:args`) ghim đúng điều đó.
  khoHinhRa: null,
  fpsRa: null,
  bitrateRa: null,
  // Viền đen — hành vi của mọi bản trước (quyết định 19). Nền mờ là lựa chọn Boss bật trong hộp RENDER.
};
