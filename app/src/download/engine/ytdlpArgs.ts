/**
 * DỰNG THAM SỐ CHO yt-dlp — CHỖ DUY NHẤT TRONG APP LÀM VIỆC NÀY.
 *
 * Hàm thuần, không I/O, không đọc store, không biết React. Bản sao vai trò của
 * `cut/engine/ffmpegArgs.ts`, và §I-bis-5 của file luật đã ghi về bản kia: «là chỗ DUY NHẤT dựng
 * lệnh». Lý do bắt buộc tách khỏi UI: `npm run check:download:args` so từng chuỗi args với bảng
 * mong đợi, và chỉ so được khi việc dựng lệnh là một hàm gọi thẳng từ một script Node.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * AN ARGV ARRAY, NOT A SHELL COMMAND LINE
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * In a Terminal you type `-f "bv*+ba/b"`. Here there is no shell: Rust's `Command::args` passes
 * each element straight to `execve`, so the value is `bv*+ba/b` WITHOUT quotes. Adding quotes makes
 * yt-dlp read a format selector literally named `"bv*+ba/b"` (quotes included), which matches
 * nothing. For the same reason folder paths need NO escaping — a Vietnamese folder name with
 * spaces passes through unchanged.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * FOUR DELIBERATE CHOICES (approved by Boss)
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * 1. `--progress-template` prints EVERY VALUE AS A JSON STRING. With `%(…)d`, a missing field makes
 *    yt-dlp print `NA` — `{"t":NA}` is not valid JSON, so `serde_json` would drop EVERY line of a
 *    livestream/HLS download: exactly the case the indeterminate bar exists for. Wrapped in double
 *    quotes, `"NA"` is still valid JSON and Rust turns it into `None`.
 * 2. NO `%(progress._percent_str)s`. It returns a string with leading spaces, a `%` sign and
 *    possibly ANSI colour codes. A percentage recomputed from `d`/`t` in Rust cannot go wrong.
 * 3. `--print after_move:filepath` to KNOW WHERE THE FINAL FILE IS. Without it, «open file» and
 *    «open folder» have no path to open, and `QueueItem.outputPath` has no source at all. It drags
 *    in `--no-simulate`, `--no-quiet`, `--progress`: `--print` alone turns on `--simulate`
 *    (downloads nothing) and `--quiet` (silences all progress).
 * 4. `--flat-playlist` ONLY ON THE PROBE. `--no-playlist` does not stop a URL that *is only* a
 *    playlist/channel, so `--dump-single-json` would extract every video of 200 entries before the
 *    app could print its polite refusal. `--flat-playlist` returns `_type: "playlist"` almost
 *    instantly and changes NOTHING for a single-video URL (it only changes how a *playlist* is
 *    extracted). The DOWNLOAD command does not carry this flag.
 */

import type {
  AudioFormat,
  CookieBrowser,
  DownloadSettings,
  ProbeFormat,
  QualityLevel,
  QueueItem,
} from '../core/types';
import { isVideoOnlyFormat } from '../core/formatKind';

/* ══════════════════════════════════════════════════════════════════════════════════════════
   HỢP ĐỒNG VỚI RUST — hai tiền tố, và chúng phải khớp `download.rs` từng chữ
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/** Dòng tiến độ. Rust cắt tiền tố này rồi `serde_json::from_str` phần còn lại. */
export const PROGRESS_PREFIX = 'DLJSON:';

/** Dòng báo đường dẫn file cuối cùng, in một lần sau khi file đã được dời vào đúng chỗ. */
export const OUTPUT_PATH_PREFIX = 'DLPATH:';

/**
 * Mẫu tiến độ. Mọi trường là CHUỖI — xem ghi chú 1 ở đầu file.
 *
 * `f`/`fc` (chỉ số và tổng số mảnh) là thứ cứu được thanh tiến độ của HLS: TikTok và Facebook rất
 * hay không khai `total_bytes` nhưng luôn biết mình có bao nhiêu mảnh, nên thay vì một bar chạy
 * vô định, app đọc được 34/120 mảnh. Không có thì rơi về indeterminate như cũ.
 */
export const PROGRESS_TEMPLATE =
  `download:${PROGRESS_PREFIX}{` +
  '"d":"%(progress.downloaded_bytes)s",' +
  '"t":"%(progress.total_bytes)s",' +
  '"te":"%(progress.total_bytes_estimate)s",' +
  '"s":"%(progress.speed)s",' +
  '"e":"%(progress.eta)s",' +
  '"f":"%(progress.fragment_index)s",' +
  '"fc":"%(progress.fragment_count)s"' +
  '}';

/** Mẫu `--print`. `after_move:` chạy SAU khi file đã ở đúng tên cuối cùng, kể cả sau khi ghép. */
export const OUTPUT_PATH_TEMPLATE = `after_move:${OUTPUT_PATH_PREFIX}%(filepath)s`;

/* ══════════════════════════════════════════════════════════════════════════════════════════
   CỜ LUÔN CÓ MẶT
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/**
 * Có mặt trong MỌI bộ args tải. `check:download:args` có một phép thử riêng khẳng định
 * `--no-playlist` nằm trong mọi tổ hợp, không trừ ca nào — đó là bất biến quan trọng nhất của bản
 * này.
 *
 * VÌ SAO `--no-playlist` QUAN TRỌNG ĐẾN THẾ, và lý do không hiển nhiên: link YouTube copy từ thanh
 * địa chỉ trình duyệt rất hay kèm `&list=…`. Thiếu cờ này thì người dùng dán MỘT link và yt-dlp
 * tải về HAI TRĂM video — họ không bấm sai gì cả.
 *
 * `--no-mtime`: giữ ngày sửa file là ngày TẢI, không phải ngày video được đăng. Thư mục Tải về sắp
 * theo thời gian thì file mới phải nằm trên cùng; một video 2019 tải hôm nay mà mang mtime 2019 sẽ
 * rơi xuống tận đáy danh sách và người dùng tưởng app không tải gì.
 */
/**
 * CLIENT YOUTUBE — KHÔNG CÒN CỌC (22/08). Mảng này cố ý RỖNG, và giữ lại làm chỗ ghi sử.
 *
 * LỊCH SỬ: 18/08 đo trên yt-dlp 2026.07.04 thấy client mặc định (`android vr`) bị 403 lúc tải còn
 * `mweb` tải được → ép `player_client=mweb`. Bốn ngày sau (22/08), cũng bản 2026.07.04 ấy, YouTube
 * đổi luật: `mweb` đòi GVS PO Token, yt-dlp BỎ HẾT format https của client này và chỉ còn format
 * 18 (360p) — «Tốt nhất», «1080p», «720p» đều ra file 360p, bảng định dạng chỉ còn một dòng, và vì
 * probe mang `--no-warnings` nên lời cảnh báo bị nuốt, app im lặng. Đo lại bảng client 22/08 bằng
 * chính selector + `-S` của app (aqz-KE-bpKQ, sidecar 2026.07.04):
 *
 *     mặc định        → best 401+258 2160p av01 · 1080 299+258 avc1 · range-GET URL = HTTP 206
 *     mweb            → 18 360p ở MỌI mức (WARNING: …require a GVS PO Token…)
 *     web_safari      → best 301 1080p, mức 1080 «Only images are available» → lỗi
 *     default,-mweb   → best như mặc định, mức 1080 lại ra 301 — không ổn định
 *
 * KẾT LUẬN: để yt-dlp TỰ chọn client. Bộ chọn client mặc định là thứ thượng nguồn vá hằng tuần
 * theo YouTube, còn một cái cọc trong app thì chỉ đúng vào ngày nó được đóng — và nút «Cập nhật
 * yt-dlp» chỉ có tác dụng khi app không tự trói tay bằng cọc. Nếu YouTube lại gãy (mọi link 403
 * hoặc chỉ 360p): (1) «Cập nhật yt-dlp»; (2) chạy `npm run check:download:live` (bảng thử thật,
 * khẳng định height ≥ 720) rồi mới cân nhắc thêm cọc ở đây — kèm ngày đo và bảng thử như trên.
 *
 * Probe nay KHÔNG mang `--no-warnings` nữa: dòng `WARNING:` của yt-dlp được Rust gom vào
 * `probeWarnings` và hiện trên dòng hàng đợi, để lần sau YouTube đổi luật thì app NÓI RA.
 */
export const YOUTUBE_CLIENT_ARGS: readonly string[] = Object.freeze([]);

export const ALWAYS_ARGS: readonly string[] = Object.freeze([
  '--no-playlist',
  // MỘT DÒNG HÀNG ĐỢI = ĐÚNG MỘT FILE (18/08). `--no-playlist` chỉ gỡ `&list=` khỏi một link
  // video; nó KHÔNG cứu được ca extractor `Generic` mò thấy nhiều media trong MỘT trang. Đo thật
  // trên một bài báo tienphong.vn: 6 dòng DLPATH cho một dòng hàng đợi — một video thật cộng năm
  // cái `.gif.mp4` trang trí, và app thì chỉ vẽ được một kết quả. Với cờ này: đúng 1 file, 14 MB,
  // h264 1280×720. Trên video đơn lẻ (YouTube/TikTok/Facebook) cờ này KHÔNG đổi gì — đã đo, SHA
  // của file tải về giống hệt khi có và không có cờ.
  '--playlist-items',
  '1',
  ...YOUTUBE_CLIENT_ARGS,
  '--no-overwrites',
  '--newline',
  '--no-mtime',
  '--color',
  'never',
  '--progress-template',
  PROGRESS_TEMPLATE,
  '--no-simulate',
  '--print',
  OUTPUT_PATH_TEMPLATE,
  '--no-quiet',
  '--progress',
]);

/* ══════════════════════════════════════════════════════════════════════════════════════════
   MẪU TÊN FILE
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/**
 * `.80s` cắt tiêu đề ở 80 ký tự.
 *
 * Không phải con số thẩm mỹ: giới hạn tên file của APFS là 255 byte, tiêu đề tiếng Việt/Trung là
 * 3 byte một ký tự sau khi UTF-8 hoá, và yt-dlp còn nối thêm đuôi lẫn hậu tố ngôn ngữ phụ đề
 * (`.vi.srt`). 80 ký tự × 3 byte = 240 byte, vẫn còn chỗ cho phần đuôi.
 */
export const FILENAME_TEMPLATE = '%(title).80s.%(ext)s';
export const FILENAME_TEMPLATE_WITH_ID = '%(title).80s [%(id)s].%(ext)s';

/**
 * MANG MỨC KHỔ TRONG TÊN khi người dùng chọn một mức KHÁC «Tốt nhất» hoặc chỉ tay một format
 * (DL-11, 22/08). `--no-overwrites` + tên không có khổ = tải 480p xem thử rồi muốn 1080p là «đã có
 * sẵn, bỏ qua» — không có đường nào lấy bản đẹp ngoài đổi tên tay.
 *
 * `%(height& [{}p]|)s` là cú pháp thay-thế của yt-dlp: có height thì in ` [1080p]` (dấu cách nằm
 * TRONG phần thay thế nên thiếu height không để lại dấu cách thừa), không có — format chỉ tiếng,
 * nguồn không khai — thì in rỗng. Đã đo bằng `--print filename` trên sidecar 2026.08.
 */
const HEIGHT_SUFFIX = '%(height& [{}p]|)s';
export const FILENAME_TEMPLATE_WITH_HEIGHT = `%(title).80s${HEIGHT_SUFFIX}.%(ext)s`;
export const FILENAME_TEMPLATE_WITH_HEIGHT_AND_ID = `%(title).80s${HEIGHT_SUFFIX} [%(id)s].%(ext)s`;

/** Mẫu tên cho một mục: khổ vào tên khi KHÔNG phải mức «Tốt nhất» (hoặc đã chỉ tay một format). */
export function filenameTemplate(
  settings: Pick<DownloadSettings, 'idInFileName' | 'quality'>,
  formatId: string | undefined,
): string {
  const tagHeight = formatId !== undefined || (settings.quality !== 'best' && settings.quality !== 'audio');
  if (tagHeight) return settings.idInFileName ? FILENAME_TEMPLATE_WITH_HEIGHT_AND_ID : FILENAME_TEMPLATE_WITH_HEIGHT;
  return settings.idInFileName ? FILENAME_TEMPLATE_WITH_ID : FILENAME_TEMPLATE;
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   CHỌN ĐỊNH DẠNG
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/**
 * Selector cho bốn mức hình.
 *
 * Đuôi `/b[height<=N]/b` là hai đường lui, và chúng có lý do: `bv*+ba` cần nguồn có luồng hình và
 * luồng tiếng RỜI nhau (YouTube DASH). TikTok, Facebook, Instagram trả về một file đã trộn sẵn —
 * không có gì để ghép — nên nếu chỉ có `bv*+ba` thì yt-dlp báo «Requested format is not available»
 * ở đúng ba nền tảng người dùng dùng nhiều nhất. `b[height<=N]` bắt file trộn sẵn đúng khổ, và `b`
 * trần bắt file trộn sẵn ở khổ bất kỳ khi nguồn không có bản nào dưới ngưỡng.
 */
/**
 * LOẠI VP8/VP9 RA KHỎI HAI NHÁNH ĐẦU — vì macOS KHÔNG mở được chúng (18/08).
 *
 * Ca thật Đại ca gửi: một file 868 KB tải từ Facebook, HỢP LỆ hoàn toàn — 1080×1920, đủ 574 khung,
 * có tiếng — mà bấm đúp không xem được. Codec là **VP9 trong vỏ .mp4**: `--merge-output-format mp4`
 * chỉ đổi CÁI VỎ, không đụng codec, nên nó ngoan ngoãn đổ VP9 vào hộp mp4. Đo bằng chính
 * AVFoundation (tầng QuickTime dùng): `isPlayable=false`, lỗi −11869 «Cannot Open»; và
 * `VTIsHardwareDecodeSupported`: h264 ✓ hevc ✓ av01 ✓ **vp09 ✗**.
 *
 * KHÔNG PHẢI CHUYỆN RIÊNG MỨC «TỐT NHẤT»: đo trên YouTube, mã cũ chọn vp9 ở CẢ BỐN mức
 * (best 313+251 · 1080 248+251 · 720 247+251 · 480 244+251) — tức mọi lượt tải có luồng rời đều
 * ra file không xem được.
 *
 * VÌ SAO LOẠI ĐÚNG `vp`, KHÔNG loại av01: AV1 macOS mở được (đo ở trên), và trên Facebook reel thì
 * khổ 1080×1920 CHỈ có ở av01 — ép về h264 là tụt xuống 720×1280, mất một nửa số điểm ảnh mà chẳng
 * được gì. Loại đúng codec hỏng, giữ mọi codec chạy được.
 *
 * VÌ SAO CÓ NHÁNH CUỐI `bv*+ba/b` KHÔNG LỌC: đó chính là selector của bản cũ. Nguồn nào chỉ có
 * VP9 thì vẫn tải được như trước — bộ lọc không bao giờ gây «Requested format is not available».
 * Đã đo ca xấu nhất (nguồn chỉ có ĐÚNG MỘT format): rơi xuống nhánh cuối sạch sẽ, không lỗi.
 *
 * `-S` đi kèm ở `buildDownloadArgs` là XẾP HẠNG chứ không lọc — xem `MACOS_PLAYABLE_SORT`.
 */
function videoSelector(quality: Exclude<QualityLevel, 'audio'>): string {
  // `!^=?vp` chứ không phải `!^=vp` (19/08): dấu `?` SAU toán tử = none-inclusive — format
  // KHÔNG khai vcodec vẫn được giữ lại. Instagram giấu codec ở các format progressive (thực
  // chất h264): thiếu dấu `?` là hai nhánh đầu trống, rơi nhánh cuối chọn vp9 1080p và người
  // dùng nhận một file «tải thành công» mà QuickTime không mở nổi — đúng ca 344KB Đại ca gửi.
  // Đo 19/08: IG ra h264 720×1280 xem được; YouTube/Facebook/TikTok không đổi lựa chọn.
  // TUYỆT ĐỐI không viết `vp?` sau giá trị — sai cú pháp, yt-dlp chết ở MỌI trang.
  if (quality === 'best') return 'bv*[vcodec!^=?vp]+ba/b[vcodec!^=?vp]/bv*+ba/b';
  const h = `[height<=${quality}]`;
  return `bv*${h}[vcodec!^=?vp]+ba/b${h}[vcodec!^=?vp]/bv*${h}+ba/b${h}/b`;
}

/**
 * XẾP HẠNG ĐỊNH DẠNG — `-S` là ƯU TIÊN, không phải bộ lọc, nên nó không loại ứng viên nào.
 *
 * Thứ tự ba trường có ý nghĩa, đừng đổi chỗ:
 *   res         — khổ lớn nhất trước (giữ nguyên kỳ vọng «Tốt nhất» của người dùng)
 *   vcodec:h264 — CÙNG một khổ thì lấy H.264, codec duy nhất mọi máy Mac đều mở được
 *   acodec:aac  — tiếng AAC, để bước ghép vào mp4 là chép nguyên luồng, không mã hoá lại
 *
 * Đo được vì sao `res` phải đứng TRƯỚC `vcodec`: đảo lại thành `vcodec:h264,res` thì Facebook reel
 * tụt từ 1080×1920 (av01) xuống 720×1280 (h264).
 *
 * ĐỪNG viết `-S codec:avc1:m4a` như nhiều hướng dẫn trên mạng: `codec` là trường GỘP vcodec+acodec
 * nên mọi luồng hình RỜI (acodec=none) đều thua một file trộn sẵn bé tí — đo thật trên YouTube:
 * tụt thẳng xuống format 18, 640×360.
 */
const MACOS_PLAYABLE_SORT = 'res,vcodec:h264,acodec:aac';

/** `-x` không tự chọn được nguồn tốt nhất; `ba/b` bảo nó ưu tiên luồng tiếng rời nếu có. */
const AUDIO_SELECTOR = 'ba/b';

/**
 * `-f …` (+ `-S …` cho nhánh hình) — CHỖ DUY NHẤT quyết định «app sẽ tải đúng cái gì».
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * VÌ SAO LỆNH PROBE CŨNG GỌI HÀM NÀY (DL-C14, 12/09)
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Probe cũ KHÔNG mang `-f` nào, nên `filesize_approx` ở tầng trên cùng của `--dump-single-json` là
 * cỡ của định dạng yt-dlp TỰ chọn theo mặc định của nó — không dính gì tới mức người dùng chọn.
 * Cột dung lượng của dòng hàng đợi đọc thẳng con số ấy. Đo thật 12/09, sidecar 2026.08.19, link
 * `aqz-KE-bpKQ`:
 *     màn hình in     722 647 490 B  (~723 MB) ở MỌI mức
 *     mức 480p tải     38 478 640 B  ⇒ sai 18,8 lần
 *     mức Chỉ âm thanh 10 202 210 B  ⇒ sai 70,8 lần
 *     ĐỐI CHỨNG DƯƠNG — mức «Tốt nhất» 722 716 776 B, lệch 0,01%: đường ống đọc số KHÔNG hỏng,
 *     chỉ có câu hỏi là sai.
 * Cách chữa KHÔNG phải là mô phỏng lại bộ chọn bằng JS — đó là vật thứ hai mang cùng một sự thật,
 * và nó sẽ lệch ngay lần yt-dlp đổi luật xếp hạng. Cách chữa là HỎI ĐÚNG CÂU: đưa cùng bộ `-f`/`-S`
 * vào lệnh probe. Đo 12/09 với `-f` của mức 480p: top-level `filesize_approx` = 38 478 640,
 * `format_id` = `135+140`, `formats` vẫn đủ 53 dòng, thời gian probe 7,18 s so với 7,29 s khi
 * không có `-f` — KHÔNG tốn thêm một lượt mạng nào. Với link playlist, `--flat-playlist` vẫn trả
 * `_type: playlist` + 194 `entries` y như cũ, nên câu từ chối tử tế không đổi.
 *
 * `check:download:args` canh bất biến ấy: lát `-f`/`-S` của lệnh probe phải TRÙNG TỪNG BYTE với
 * lát `-f`/`-S` của lệnh tải ở mọi mức.
 */
export function formatSelectorArgs(quality: QualityLevel): string[] {
  if (quality === 'audio') return ['-f', AUDIO_SELECTOR];
  return ['-f', videoSelector(quality), '-S', MACOS_PLAYABLE_SORT];
}

function audioArgs(format: AudioFormat): string[] {
  // `--audio-quality 0` là mức tốt nhất của bộ mã hoá (VBR ~245 kbps với mp3), không phải «0 chất
  // lượng». Với m4a/wav thì cờ này vô hại.
  return ['-x', '--audio-format', format, '--audio-quality', '0'];
}

/** Dòng format `formatId` trong bảng probe là luồng CHỈ HÌNH (`acodec=none`) — xem `isVideoOnlyFormat`. */
function isVideoOnly(formats: ProbeFormat[] | undefined, formatId: string): boolean {
  const row = formats?.find((f) => f.formatId === formatId);
  return row !== undefined && isVideoOnlyFormat(row);
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   HAI HÀM CÔNG KHAI
   ══════════════════════════════════════════════════════════════════════════════════════════ */

export interface BinaryPaths {
  /**
   * Đường dẫn TUYỆT ĐỐI tới ffmpeg đã đóng gói kèm app.
   *
   * Bỏ trống thì yt-dlp tự dò trên PATH — chấp nhận được lúc dev, KHÔNG chấp nhận được trên bản
   * cài, vì máy người dùng không có Homebrew và thiếu ffmpeg thì mọi mức chất lượng có ghép
   * hình+tiếng đều gãy. `download.rs` luôn truyền.
   */
  ffmpegPath?: string | null;

  /**
   * Thư mục tạm của RIÊNG mục này, cho `-P temp:`.
   *
   * ══════════════════════════════════════════════════════════════════════════════════════════
   * ĐÂY LÀ THỨ LÀM CHO «HUỶ GIỮA CHỪNG» SẠCH ĐƯỢC
   * ══════════════════════════════════════════════════════════════════════════════════════════
   * Mặc định yt-dlp để file dở (`.part`, và các mảnh `title.f137.mp4` chờ ghép) NGAY TRONG thư mục
   * đích. Huỷ một mục rồi thì trong thư mục Tải về của người dùng còn lại vài file rác, và không có
   * cách nào chắc chắn biết file nào là rác của mục nào — hai mục cùng tải một video khác chất
   * lượng là đủ để một phép dọn theo tên xoá nhầm.
   *
   * `-P temp:<thư mục riêng>` đẩy toàn bộ phần dở sang một chỗ app sở hữu hoàn toàn; xong việc thì
   * yt-dlp tự DỜI file hoàn chỉnh sang thư mục đích. Huỷ = xoá nguyên thư mục đó, không đoán gì cả.
   *
   * Người gọi phải đặt nó NẰM TRONG thư mục đích (`<outputDir>/.retouch-download-tmp/task-<id>`),
   * không phải trong `/tmp`: khác ổ đĩa thì bước «dời» cuối cùng biến thành một cú chép 2 GB.
   */
  tempDir?: string | null;
}

function ffmpegArgs(paths: BinaryPaths | undefined): string[] {
  const p = paths?.ffmpegPath;
  return p ? ['--ffmpeg-location', p] : [];
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   COOKIE TRÌNH DUYỆT (DL-09, 22/08)
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/**
 * `--cookies-from-browser <trình duyệt>`, hoặc KHÔNG CỜ NÀO khi công tắc tắt.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * `'off'` PHẢI RA MẢNG RỖNG, KHÔNG PHẢI MỘT GIÁ TRỊ «off»
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * yt-dlp không có trình duyệt nào tên `off`; `--cookies-from-browser off` là lỗi «unsupported
 * browser» ở MỌI link, tức là bật một tính năng mặc-định-tắt lại làm hỏng đường tải mặc định. Đây
 * cũng là thứ giữ cho mọi bộ args cũ KHÔNG ĐỔI MỘT BYTE: `check:download:args` so từng phần tử,
 * và một mảng rỗng nối vào giữa thì không để lại dấu vết nào.
 *
 * VÌ SAO CHỈ TRUYỀN ĐÚNG TÊN TRÌNH DUYỆT, KHÔNG TRUYỀN HỒ SƠ/KEYRING: cú pháp đầy đủ của yt-dlp là
 * `BROWSER[+KEYRING][:PROFILE][::CONTAINER]`. Mỗi phần thêm vào là một chỗ người dùng gõ sai mà
 * app không kiểm được, và với studio ảnh cưới thì «trình duyệt tôi đang đăng nhập» là hồ sơ mặc
 * định — chưa có ca thật nào cần hơn. Cần thì mở rộng ở ĐÂY, không mở rộng bằng một ô gõ tự do.
 *
 * KHÔNG BAO GIỜ ĐƯA GIÁ TRỊ NÀY VÀO LOG — xem `core/redact.ts` về việc vì sao, và về cái chốt.
 */
export function cookieArgs(browser: CookieBrowser | undefined): string[] {
  return browser && browser !== 'off' ? ['--cookies-from-browser', browser] : [];
}

/**
 * Lệnh PROBE — hỏi yt-dlp «đây là cái gì», không tải một byte nội dung nào.
 *
 * KHÔNG `--no-warnings` (22/08): stdout là JSON thuần, còn cảnh báo đi đường stderr — Rust đọc
 * stderr ở luồng riêng và gom các dòng `WARNING:` vào `ProbeResult.warnings`. Bản cũ nuốt cảnh
 * báo nên ca «mweb cần PO Token → chỉ còn 360p» sống âm thầm bốn ngày (DL-01).
 */
export function buildProbeArgs(
  url: string,
  /* MỨC CHẤT LƯỢNG LÀ THAM SỐ BẮT BUỘC, đứng ngay sau url — không có giá trị mặc định, cố ý:
     quên truyền là lỗi typecheck, chứ không phải một cột dung lượng nói dối 71 lần (DL-C14). */
  quality: QualityLevel,
  paths?: BinaryPaths,
  cookieBrowser?: CookieBrowser,
  socketTimeoutSec: number = 15,
): string[] {
  return [
    '--dump-single-json',
    '--no-playlist',
    // CÙNG client với lệnh TẢI — probe và tải phải nhìn cùng một bảng format, không thì formatId
    // chọn ở đây có thể không tồn tại bên kia. Mảng nay rỗng (xem `YOUTUBE_CLIENT_ARGS`) nhưng
    // vẫn rải ở cả hai chỗ để bất biến «cùng client» không bị quên khi có cọc trở lại.
    ...YOUTUBE_CLIENT_ARGS,
    '--flat-playlist',
    '--no-colors',
    // Một trang treo không được ôm một làn probe vô hạn — 15 s cho MỖI thao tác socket là quá đủ
    // cho một lượt đọc metadata; lệnh TẢI thì không mang cờ này (mạng chậm vẫn được tải chậm).
    '--socket-timeout',
    String(socketTimeoutSec),
    ...ffmpegArgs(paths),
    // COOKIE Ở CẢ HAI LỆNH, KHÔNG CHỈ Ở LỆNH TẢI — và điều này quan trọng hơn vẻ ngoài của nó:
    // probe là thứ dựng ra BẢNG ĐỊNH DẠNG người dùng nhìn và chỉ tay vào. Probe không cookie trên
    // một video riêng tư thì hoặc lỗi ngay (dòng chết ở trạng thái `failed`, không bao giờ tới
    // được lệnh tải có cookie), hoặc — tệ hơn — trả về bảng format của bản xem-thử công khai, rồi
    // lệnh tải có cookie thấy một `formatId` không tồn tại. Cùng lẽ với bất biến «tải và probe
    // dùng CÙNG client YouTube» ở `YOUTUBE_CLIENT_ARGS`.
    ...cookieArgs(cookieBrowser),
    // CÙNG bộ chọn với lệnh TẢI — xem khối dài ở `formatSelectorArgs`. Không có nó thì cỡ file
    // trả về là cỡ của một định dạng app không hề định tải.
    ...formatSelectorArgs(quality),
    url,
  ];
}

/**
 * Lệnh TẢI cho một mục.
 *
 * Thứ tự các nhóm cờ là cố định và `check:download:args` so từng phần tử, nên đổi chỗ hai nhóm là
 * gate đỏ — đúng như phải thế: một bộ args «tương đương về nghĩa» vẫn là một bộ args chưa ai đo.
 *
 * `settings` là bản CHỤP của mục nếu nó đã bắt đầu (`item.settings`), nếu chưa thì là thiết lập
 * hiện thời. Người gọi quyết định truyền cái nào — hàm này không đọc store nên không tự biết.
 */
export function buildDownloadArgs(
  /* `formats` là KEY BẮT BUỘC (giá trị vẫn được phép `undefined`), không phải `Pick` ba trường:
     `QueueItem.formats` là trường optional nên `Pick` giữ nguyên dấu `?` — call site quên truyền
     thì TypeScript im lặng, và đó chính là cách fix DL-03 bị vô hiệu suốt 21→24/08 (runItem chỉ
     truyền url+formatId, `isVideoOnly(undefined, id)` luôn false → `-f <id>` trần → file CÂM).
     Bắt buộc KEY là biến mọi lần quên tiếp theo thành lỗi typecheck — chân đầu tiên của
     `check:download`. */
  item: Pick<QueueItem, 'url' | 'formatId'> & { formats: ProbeFormat[] | undefined },
  settings: DownloadSettings,
  paths?: BinaryPaths,
): string[] {
  const args: string[] = [...ALWAYS_ARGS, ...ffmpegArgs(paths), ...cookieArgs(settings.cookieBrowser)];

  /* --- Định dạng ------------------------------------------------------------------------
     Người dùng chọn tay một dòng trong danh sách format của CHÍNH mục này thì cái đó thắng mọi
     mức chất lượng chung — họ đã nhìn vào bảng thật và chỉ đúng một dòng, không việc gì app phải
     đoán lại. Vẫn ghép sang mp4 nếu dòng đó là luồng hình rời.

     LUỒNG CHỈ-HÌNH (DL-03, 22/08): 22/33 dòng YouTube là DASH `acodec=none`. `-f 313` trần cho ra
     một file mp4 CÂM — không lỗi, không cảnh báo. Nên khi dòng được chọn không có tiếng thì ghép
     tiếng: `ba[ext=m4a]` TRƯỚC (AAC — chép nguyên vào mp4, QuickTime mở được; đo 22/08: `+ba` trần
     lấy opus 251 và macOS câm y như không ghép), rồi `+ba` bất kỳ, rồi đường lui `/<id>` cho nguồn
     không có luồng tiếng rời. */
  if (item.formatId) {
    const id = item.formatId;
    const selector = isVideoOnly(item.formats, id) ? `${id}+ba[ext=m4a]/${id}+ba/${id}` : id;
    args.push('-f', selector, '--merge-output-format', 'mp4');
  } else if (settings.quality === 'audio') {
    args.push(...formatSelectorArgs('audio'), ...audioArgs(settings.audioFormat));
  } else {
    args.push(...formatSelectorArgs(settings.quality), '--merge-output-format', 'mp4');
  }

  /* --- Phụ đề ---------------------------------------------------------------------------
     FILE RỜI, KHÔNG NHÚNG. Team dựng cần `.srt` để kéo thẳng vào Premiere/CapCut; một phụ đề đã
     nhúng vào mp4 thì phải bóc ra lại bằng ffmpeg, và đó là một bước không ai nhớ. */
  if (settings.subtitles) {
    args.push('--write-subs');
    if (settings.autoSubtitles) args.push('--write-auto-subs');
    args.push('--sub-langs', settings.subtitleLangs, '--convert-subs', 'srt');
  }

  // `--convert-thumbnails jpg` (DL-10, 22/08): YouTube trả ảnh bìa .webp — Lightroom không nhập
  // được, Photoshop cũ mở kém. ffmpeg đi kèm có encoder mjpeg nên đổi sang jpg là miễn phí.
  if (settings.thumbnail) args.push('--write-thumbnail', '--convert-thumbnails', 'jpg');

  /* --- Chỗ ghi ---------------------------------------------------------------------------
     THƯ MỤC ĐI QUA `-P`, TÊN FILE ĐI QUA `-o`. Nối đường dẫn vào `-o` cũng chạy, nhưng lúc đó mọi
     ký tự đặc biệt trong đường dẫn (dấu `%`, dấu ngoặc) trở thành cú pháp của mẫu tên — một thư
     mục tên «Ảnh 100% Raw» là đủ để yt-dlp ghi vào một chỗ không ai đoán được. Hai cờ tách bạch
     thì đường dẫn là dữ liệu, mẫu tên là cú pháp. */
  if (settings.outputDir) args.push('-P', settings.outputDir);
  if (paths?.tempDir) args.push('-P', `temp:${paths.tempDir}`);
  args.push('-o', filenameTemplate(settings, item.formatId));

  // URL luôn là phần tử cuối — `download.rs` không dựa vào điều này, nhưng đọc log thì dễ hơn nhiều.
  args.push(item.url);
  return args;
}
