/**
 * KIỂU DỮ LIỆU CỦA WORKSPACE DOWNLOAD — không React, không I/O, không `invoke`.
 *
 * File này là chỗ DUY NHẤT khai hình dạng của một mục trong hàng đợi và của bộ thiết lập. Mọi tầng
 * khác (store, engine, component, Rust qua serde) đều đọc từ đây, nên một trường đổi tên là đỏ ở
 * `tsc` chứ không phải im lặng ở lúc chạy — cùng lẽ với `cut/core/types.ts`.
 */

/* ══════════════════════════════════════════════════════════════════════════════════════════
   NGUỒN
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/**
 * Nhãn nguồn TẦNG 1 — đoán từ hostname, hiện trong 200 ms đầu sau khi dán.
 *
 * ĐÂY LÀ THỨ ĐỂ ĐỌC, KHÔNG PHẢI THỨ ĐỂ QUYẾT. Không chặn link vì không khớp bảng, không đổi một
 * tham số tải nào theo nó. Trang lạ ra `web` và vẫn tải bình thường — đó là cả điểm của yt-dlp.
 * Sự thật đến sau, ở `QueueItem.extractorKey` (tầng 2, do chính yt-dlp khai).
 */
export type SourceKey =
  | 'youtube'
  | 'tiktok'
  | 'facebook'
  | 'instagram'
  | 'x'
  | 'vimeo'
  | 'douyin'
  | 'xiaohongshu'
  | 'bilibili'
  | 'web';

/* ══════════════════════════════════════════════════════════════════════════════════════════
   THIẾT LẬP
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/** The five quality levels (`WS-DOWNLOAD.md` §1). `audio` means «audio only», not a picture level. */
export type QualityLevel = 'best' | '1080' | '720' | '480' | 'audio';

export type AudioFormat = 'mp3' | 'm4a' | 'wav';

/**
 * NGUỒN COOKIE ĐĂNG NHẬP (DL-09, 22/08) — «Tắt» là một GIÁ TRỊ, không phải một công tắc riêng.
 *
 * VÌ SAO MỘT THANG BỐN Ô CHỨ KHÔNG PHẢI «công tắc bật/tắt + ô chọn trình duyệt»: hai control cho
 * một ý định là đúng cái bẫy mà nhóm «Chỉ lấy âm thanh» đã sập (xem chú thích ở `OptionsPanel`) —
 * người dùng bật công tắc rồi quên chọn trình duyệt, hoặc chọn trình duyệt rồi quên bật. Ở đây
 * `'off'` là một ô bấm được như ba ô kia, nên trạng thái luôn đọc được bằng đúng một cái liếc.
 *
 * BỐN GIÁ TRỊ NÀY ĐI THẲNG VÀO `--cookies-from-browser <giá trị>` (trừ `'off'` — không sinh cờ
 * nào). Chúng phải là tên yt-dlp hiểu, chữ thường, không có bản dịch: đây là ĐỐI SỐ của một lệnh,
 * không phải chữ trên màn hình. Nhãn tiếng người nằm ở component, qua `t()`.
 */
export type CookieBrowser = 'off' | 'safari' | 'chrome' | 'firefox';

/** Tập đóng để `settingsService` lọc giá trị lạ đọc từ đĩa, và để gate soi. Thứ tự = thứ tự hiện. */
export const COOKIE_BROWSERS: readonly CookieBrowser[] = Object.freeze([
  'off',
  'safari',
  'chrome',
  'firefox',
]);

/**
 * Bộ thiết lập CHUNG cho cả hàng đợi.
 *
 * Chung, chứ không phải từng dòng — đúng §3.5. Nhưng đổi mức lúc đang tải chỉ áp cho mục CHƯA bắt
 * đầu, nên mỗi mục phải giữ được bản sao của bộ này tại thời điểm nó khởi động; xem
 * `QueueItem.settings`.
 */
export interface DownloadSettings {
  /** Tuyệt đối. Rỗng nghĩa là chưa dò được `~/Downloads` — UI phải nói ra, không được đoán. */
  outputDir: string;
  quality: QualityLevel;
  /** Chỉ có tác dụng khi `quality === 'audio'`. Vẫn lưu khi đang tắt, để bật lại không mất lựa chọn
   *  — cùng lẽ với «công tắc tắt cả nhóm, giá trị thanh giữ nguyên» của tab Trang điểm. */
  audioFormat: AudioFormat;
  subtitles: boolean;
  /** `--write-auto-subs`. Chỉ đọc khi `subtitles` bật. */
  autoSubtitles: boolean;
  /** Danh sách ngăn bằng dấu phẩy, đúng cú pháp `--sub-langs`. Mặc định `vi,en,ko`. */
  subtitleLangs: string;
  thumbnail: boolean;
  /** BẬT thì mẫu tên đổi sang `%(title).80s [%(id)s].%(ext)s`. */
  idInFileName: boolean;
  /**
   * Đọc cookie đăng nhập của trình duyệt nào (DL-09). MẶC ĐỊNH `'off'`, và mặc định ấy là một
   * quyết định về QUYỀN RIÊNG TƯ chứ không phải về tiện dụng: cookie là chìa khoá tài khoản, app
   * không được tự ý cầm nó vì người dùng chưa từng nói có.
   */
  cookieBrowser: CookieBrowser;
}

export const DEFAULT_SUBTITLE_LANGS = 'vi,en,ko';

/**
 * BỘ CHỌN CỦA MỘT LƯỢT TẢI LẠI (DL-02, 10/09) — ba thứ hộp «Tải lại» hỏi: loại đầu ra/mức, định
 * dạng tiếng, thư mục. Không phải cả `DownloadSettings`: phụ đề/ảnh bìa/cookie đi theo thiết lập
 * chung như mọi mục khác. `runItem` trộn bộ này ĐÈ lên thiết lập chung khi chụp bản cho lượt.
 */
export type TaiLaiChon = Pick<DownloadSettings, 'quality' | 'audioFormat' | 'outputDir'>;

/**
 * Bảng format cũ hơn chừng này thì lượt tải lại PROBE LẠI trước (brief §4.4: «probe lại khi danh
 * sách format đã cũ»). 30 phút: URL có chữ ký của YouTube/TikTok hết hạn quanh mốc ấy, và một
 * `formatId` trỏ vào bảng đã đổi là một lượt tải chết với câu lỗi khó hiểu.
 */
export const PROBE_CU_SAU_MS = 30 * 60_000;

export const DEFAULT_SETTINGS: DownloadSettings = {
  outputDir: '',
  quality: 'best',
  audioFormat: 'mp3',
  subtitles: false,
  autoSubtitles: false,
  subtitleLangs: DEFAULT_SUBTITLE_LANGS,
  thumbnail: false,
  idInFileName: false,
  cookieBrowser: 'off',
};

/**
 * BA MỤC CÙNG LÚC, KHÔNG HƠN.
 *
 * Nhiều hơn thì băng thông chia nhỏ — mỗi mục chậm đi mà tổng không nhanh hơn — và vài nền tảng bắt
 * đầu chặn. Khai đúng một chỗ này; `store` và `native` cùng đọc từ đây.
 */
export const MAX_CONCURRENT_DOWNLOADS = 3;

/* ══════════════════════════════════════════════════════════════════════════════════════════
   PROBE
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/**
 * Một dòng trong `formats[]` của yt-dlp, đã lọc còn những trường UI thật sự đọc.
 *
 * `filesize` vắng là chuyện thường (HLS, DASH); `filesizeApprox` là ước lượng của yt-dlp và phải
 * hiện KHÁC với số đo thật — một dấu `~` — vì người dùng sẽ so nó với dung lượng file cuối cùng.
 */
export interface ProbeFormat {
  formatId: string;
  ext: string;
  height?: number;
  fps?: number;
  vcodec?: string;
  acodec?: string;
  filesize?: number;
  filesizeApprox?: number;
  /** Tổng bitrate, kbps. Thước phụ để xếp thứ tự khi hai dòng cùng `height`. */
  tbr?: number;
  /** Chuỗi yt-dlp tự mô tả dòng này (`format_note`), ví dụ `1080p60`. Chỉ để hiện. */
  note?: string;
}

/**
 * Kết quả một lượt probe. Khớp 1-1 với `ProbeResult` bên `download.rs` (serde camelCase).
 *
 * `isPlaylist` là trường quan trọng nhất ở đây: đúng thì item bị từ chối tử tế và KHÔNG có lệnh tải
 * nào được dựng.
 */
export interface ProbeResult {
  isPlaylist: boolean;
  /** `extractor_key` của yt-dlp. Đây mới là câu trả lời đúng về nguồn, bảng tra chỉ là phỏng đoán. */
  extractorKey?: string;
  title?: string;
  durationSec?: number;
  uploader?: string;
  thumbnailUrl?: string;
  /** `filesize`/`filesize_approx` của định dạng yt-dlp SẼ chọn với thiết lập hiện thời. */
  estimatedBytes?: number;
  formats: ProbeFormat[];
  /**
   * Các dòng `WARNING:` yt-dlp in khi probe (22/08). Probe không còn `--no-warnings`: «mweb client
   * https formats require a GVS PO Token… will be skipped» là lời giải thích duy nhất cho một bảng
   * format chỉ còn 360p — store đổ vào `QueueItem.logTail` để chip «⚠» + nút «Xem log» lộ ra.
   */
  warnings: string[];
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   MỘT MỤC TRONG HÀNG ĐỢI
   ══════════════════════════════════════════════════════════════════════════════════════════ */

export type QueueState =
  | 'queued'
  | 'probing'
  | 'ready'
  | 'downloading'
  | 'merging'
  | 'done'
  | 'failed'
  | 'cancelled';

/** Trạng thái đã kết thúc — không còn chiếm một làn trong ba làn song song. */
export const TERMINAL_STATES: ReadonlySet<QueueState> = new Set<QueueState>([
  'done',
  'failed',
  'cancelled',
]);

/** Đang chiếm một tiến trình con. `App.tsx` hỏi câu này để chặn đổi workspace. */
export const ACTIVE_STATES: ReadonlySet<QueueState> = new Set<QueueState>([
  'probing',
  'downloading',
  'merging',
]);

export interface QueueItem {
  id: string;
  url: string;
  /** Tầng 1 lúc dán; ghi đè bằng suy luận từ `extractorKey` sau probe. */
  source: SourceKey;
  extractorKey?: string;
  title?: string;
  durationSec?: number;
  uploader?: string;
  thumbnailUrl?: string;

  state: QueueState;
  /**
   * 0–100, hoặc `null` = KHÔNG BIẾT — livestream/HLS không khai dung lượng.
   *
   * `null` chứ không phải `0`, vì hai thứ đó là hai câu khác nhau: 0% là «chưa tải được gì»,
   * `null` là «không đo được» — và UI phải vẽ hai thứ đó khác nhau (bar indeterminate, không phải
   * bar ghim 0% trông như app treo).
   */
  percent: number | null;
  speedBytesPerSec?: number;
  etaSec?: number;
  downloadedBytes?: number;
  /** `total_bytes`, hoặc `total_bytes_estimate`. VẮNG LÀ CHUYỆN THƯỜNG — livestream, HLS. */
  totalBytes?: number;
  /**
   * NHÃN LỰA CHỌN mà con số `totalBytes` ĐO CHO, khi nó còn là ƯỚC LƯỢNG của lượt probe (DL-C14).
   *
   * Ước lượng đến từ lệnh probe, mà lệnh probe mang đúng `-f` của mức lúc ấy. Boss đổi mức sau đó
   * thì con số cũ không còn mô tả cái gì cả — sai tới 71 lần, đã đo. Nên mục nhớ luôn nhãn nó đo
   * cho (`nhanChonCuaMuc`), và cửa nào đổi lựa chọn thì cửa ấy xoá số. Vắng = số này không phải
   * ước lượng của probe (mục đang tải hoặc đã xong: số đến từ sự kiện tiến độ, luôn đúng).
   */
  uocNhan?: string;

  /**
   * Đường dẫn file cuối cùng, điền khi `done`.
   *
   * CÓ THỂ VẮNG NGAY CẢ KHI `done`, và đó không phải lỗi: yt-dlp chỉ in đường dẫn qua
   * `--print after_move:filepath`, và ở ca «file đã có sẵn, bỏ qua» nó có thể không chạy hook đó.
   * `download.rs` còn một đường vớt nữa (đọc câu «has already been downloaded»), nhưng nếu cả hai
   * cùng trượt thì UI phải LÀM MỜ hai nút mở-file/mở-thư-mục kèm tooltip nói vì sao — không được
   * bịa một đường dẫn, và cũng không được ẩn nút (§I-10).
   */
  outputPath?: string;
  /** Đúng khi mục kết thúc vì file trùng tên đã có sẵn. `done`, KHÔNG phải lỗi. */
  skippedExisting?: boolean;

  /**
   * Giai đoạn con của lượt chạy, nguyên văn từ event Rust (`downloading` · `merging` ·
   * `postprocessing`). Chỉ để CHỌN NHÃN trên dòng («ĐANG GHÉP» ↔ «ĐANG CHUYỂN MÃ») — máy trạng
   * thái vẫn đi bằng `state`.
   */
  stage?: string;

  /** Một câu TIẾNG NGƯỜI khi `failed`. Mã lỗi thô nằm ở `logTail`. */
  error?: string;
  /** 200 dòng cuối stdout/stderr. Lúc lỗi đây là toàn bộ manh mối. */
  logTail?: string[];

  /** Định dạng cụ thể người dùng chọn cho RIÊNG mục này (`-f <id>`), lấy từ `probe.formats`. */
  formatId?: string;
  formats?: ProbeFormat[];

  /**
   * Bản chụp thiết lập tại thời điểm mục này BẮT ĐẦU tải.
   *
   * `null` = chưa bắt đầu, nên nó sẽ dùng thiết lập hiện thời. Trường này tồn tại vì §3.5 nói đổi
   * mức chất lượng lúc đang tải «chỉ áp cho các mục chưa bắt đầu; mục đang chạy giữ nguyên mức của
   * nó», mà §3.6 lại bắt mỗi dòng in ra mức nó sẽ tải — hai điều đó chỉ cùng đúng nếu mục tự giữ
   * bản sao. Dòng nào cũng hiện `item.settings ?? settings hiện thời`.
   */
  settings: DownloadSettings | null;
  /** Số lần app TỰ thử lại vì lỗi thoáng qua (TikTok WAF theo đợt, Facebook «Cannot parse
   *  data» chốc lát) — trần 2; quá trần thì failed thật với câu lỗi đúng bệnh. */
  retryCount?: number;

  /**
   * ĐÃ ĐỊNH đọc cookie của trình duyệt này, ĐỌC KHÔNG ĐƯỢC, nên lượt chạy đã bỏ cookie đi tiếp
   * (29/08 — xem `isCookieReadFailure` ở core/explainError.ts cho cả câu chuyện).
   *
   * VÌ SAO KHÔNG DÙNG LẠI `settings.cookieBrowser` ĐỂ BIẾT ĐIỀU NÀY: sau cú rơi về, bản chụp của
   * mục được ghi đè thành `'off'` — CỐ Ý, vì chip COOKIE trên dòng phải nói SỰ THẬT về lượt đã
   * chạy, và lượt ấy không cầm cookie nào. Nhưng «không cầm cookie vì người dùng chọn Tắt» và
   * «không cầm cookie vì app đọc không nổi» là hai câu chuyện khác nhau với người đọc, nên cái thứ
   * hai cần một trường riêng để dòng nhắc mọc ra. Vắng = không có cú rơi nào.
   */
  cookieFallback?: CookieBrowser;

  /** Epoch ms lúc bảng `formats` được đọc — để lượt tải lại biết bảng đã cũ chưa (`PROBE_CU_SAU_MS`). */
  probedAt?: number;
  /**
   * Bộ chọn người dùng XÁC NHẬN trong hộp «Tải lại» (DL-02). Sống trên mục cho tới lượt tải lại
   * kế: «Thử lại» sau một lượt tải lại lỗi vẫn theo bộ này, không tụt về thiết lập chung. Chip
   * chất lượng của mục CHƯA chạy đọc nó trước thiết lập chung.
   */
  taiLai?: TaiLaiChon;
  /**
   * Thành phẩm của LƯỢT TRƯỚC khi mục được tải lại — đường file + nhãn chất lượng («MP3», «720p»).
   * Tồn tại vì brief §4.4: «giữ file kết quả cũ trên đĩa và giữ lịch sử lượt trước» — lịch sử thì
   * `historyService` đã ghi lúc done; dòng này để NGAY TRÊN HÀNG người dùng còn thấy file cũ ở đâu.
   */
  lanTruoc?: { outputPath: string; nhan: string };
}
