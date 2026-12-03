/**
 * DỊCH LỜI CUỐI CỦA yt-dlp THÀNH MỘT CÂU TIẾNG NGƯỜI.
 *
 * Khi lỗi, lý do hiện ngay tại mục đó «bằng tiếng người … Không phải toast bay mất,
 * không phải mã lỗi». yt-dlp nói bằng những câu như `ERROR: [youtube] abc: Private video. Sign in
 * if you've been granted access` — đúng về kỹ thuật, vô nghĩa với người không biết yt-dlp là gì.
 *
 * Hàm này TRẢ VỀ MỘT KHOÁ TIẾNG ANH CỐ ĐỊNH, không phải một câu ghép: mọi chuỗi UI của app đi qua
 * `t()` với khoá là câu tiếng Anh nguyên văn, nên câu trả về ở đây phải nằm trong một tập đóng để
 * `i18n.ts` dịch được hết. Chuỗi thô của yt-dlp KHÔNG mất — nó nằm nguyên trong `logTail`, đọc
 * được bằng nút «Xem log» trên dòng.
 *
 * Hàm thuần, có test trong `scripts/download/check-core.ts`. Mẫu so là chữ thường để không vỡ khi
 * yt-dlp đổi hoa/thường giữa các bản.
 */

/**
 * Câu Rust trả về khi CHÍNH yt-dlp là thứ hỏng — không phải video. Chúng ĐÃ là câu tiếng người có
 * bản dịch, và phải đi qua NGUYÊN VĂN: bản đầu để mẫu `not found` (dành cho video 404) nuốt câu
 * «yt-dlp was not found…» và người dùng đọc được «Video không còn nữa — link sai» trong khi thứ
 * thiếu là cả bộ tải. Kiểm TRƯỚC mọi mẫu, vì thứ tự trong PATTERNS là ưu tiên.
 */
const PASSTHROUGH_PREFIXES = ['yt-dlp was not found'] as const;

/** Câu riêng cho ca «binary không chạy được» — EACCES, khác hẳn «trang từ chối» hay «thư mục cấm». */
export const YTDLP_CANNOT_RUN =
  'yt-dlp cannot run on this machine — reinstall the app, or update yt-dlp in the Control Center.';

/* ══════════════════════════════════════════════════════════════════════════════════════════
   BA CÂU CỦA NHÓM COOKIE (DL-09, 22/08)
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/**
 * «Cần đăng nhập» KHI CÔNG TẮC COOKIE ĐANG TẮT — câu này MỜI người dùng bật nó.
 *
 * Bản cũ nói «the app downloads public videos only», và từ hôm nay câu đó là một lời NÓI DỐI: app
 * tải được video cần đăng nhập, chỉ là chưa được phép cầm chìa khoá. Một câu lỗi mô tả sai khả
 * năng của chính app là thứ khiến người dùng bỏ cuộc trước một việc làm được.
 */
export const NEEDS_SIGN_IN_COOKIES_OFF =
  'This video needs a signed-in account — turn on browser cookies in the Download settings, then try this item again.';

/**
 * «Cần đăng nhập» KHI COOKIE ĐÃ BẬT MÀ VẪN TRƯỢT — không được mời bật cái đang bật.
 *
 * Hai bệnh thật đứng sau ca này, và cả hai đều nằm ở phía TRÌNH DUYỆT chứ không ở app: chưa đăng
 * nhập trang đó trong đúng trình duyệt đã chọn, hoặc phiên đã hết hạn. Nên lời khuyên phải trỏ
 * sang trình duyệt, không trỏ ngược vào cài đặt của app.
 */
export const NEEDS_SIGN_IN_COOKIES_ON =
  'This video needs a signed-in account, and the browser cookies did not open it — sign in to that site in the chosen browser, then try this item again.';

/**
 * Safari + macOS chặn quyền — CÂU RIÊNG, và nó phải nói đúng đường bấm.
 *
 * Cookie của Safari nằm ở `~/Library/Cookies/Cookies.binarycookies`, một đường dẫn TCC canh: thiếu
 * Full Disk Access thì yt-dlp nhận `[Errno 1] Operation not permitted` và chết ngay trước khi
 * chạm tới video. Đây KHÔNG cùng bệnh với `OUTPUT_DIR_DENIED` (Files & Folders, một pane khác của
 * System Settings) — chỉ sai một dòng đường đi là người dùng bấm mãi vào đúng cái nút không giúp gì.
 */
export const COOKIES_NEED_FULL_DISK_ACCESS =
  'macOS is blocking the app from reading Safari cookies — allow Retouch Engine in System Settings → Privacy & Security → Full Disk Access, then reopen the app.';

/**
 * Cookie đọc không được vì lý do KHÁC quyền: chưa cài trình duyệt đó, chưa mở lần nào (chưa có hồ
 * sơ), Chrome đang khoá cơ sở dữ liệu, hoặc Keychain từ chối chìa giải mã.
 */
export const COOKIES_UNREADABLE =
  'The app could not read cookies from that browser — check it is installed and has been opened at least once, or pick another browser in the Download settings.';

/**
 * DÒNG NHẮC KHI ĐÃ RƠI VỀ TẢI KHÔNG COOKIE (29/08) — KHÔNG phải một câu lỗi.
 *
 * Mục này THÀNH CÔNG: file đã về, đúng thứ người dùng muốn. Nhưng im lặng ở đây là nói dối bằng
 * cách bỏ sót — thiết lập vẫn đang trỏ một trình duyệt app không đọc nổi, và mục TIẾP THEO nếu là
 * video đòi tài khoản sẽ trượt vì đúng lý do đó. Nên dòng này nói ba thứ, không thừa một chữ: đã
 * bỏ cookie · vì trình duyệt nào · thứ gì vẫn sẽ hỏng nếu không sửa.
 *
 * Có `{browser}`, nên nó đi qua `t(…, { browser })` ở chỗ vẽ — KHÔNG nhét sẵn tên trình duyệt vào
 * chuỗi rồi lưu, vì `QueueItem.error`/dòng nhắc là KHOÁ DỊCH, và một khoá có tên riêng ghép sẵn
 * thì `i18n.ts` không bao giờ tra trúng.
 */
export const COOKIES_FELL_BACK =
  'Could not read {browser} cookies, so this item was downloaded without them. Public videos are fine; anything needing a signed-in account will still fail until you fix or turn off that setting.';

/**
 * Ba câu mà nút «Mở cài đặt» trên dòng hàng đợi phải mọc ra.
 *
 * Khai Ở ĐÂY chứ không viết `error === '…'` ba lần trong `QueueItemRow`: câu lỗi và điều kiện vẽ
 * nút là MỘT sự thật, và hai bản chép của một sự thật là hai thứ sẽ lệch vào cái ngày ai đó sửa
 * câu chữ. `Set` chứ không phải mảng — chỗ gọi nằm trong thân render của một `React.memo`.
 */
export const COOKIE_SETTING_ERRORS: ReadonlySet<string> = new Set<string>([
  NEEDS_SIGN_IN_COOKIES_OFF,
  COOKIES_NEED_FULL_DISK_ACCESS,
  COOKIES_UNREADABLE,
]);

/**
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * «BỘ MÁY COOKIE HỎNG» — HAI CÂU MÀ APP PHẢI BỎ COOKIE CHẠY TIẾP, KHÔNG ĐƯỢC FAIL (29/08)
 * ══════════════════════════════════════════════════════════════════════════════════════════
 *
 * BỆNH ĐÃ GẶP THẬT trên máy Đại ca, bản 3.7: thiết lập cookie trỏ Firefox (giá trị còn lại từ một
 * phiên cũ, `download.settings.v1` giữ qua mọi lần mở app), mà máy KHÔNG CÀI Firefox. yt-dlp chết
 * ngay ở bước đọc cookie — TRƯỚC khi chạm tới video:
 *
 *   ERROR: could not find firefox cookies database in '/Users/…/Application Support/Firefox/Profiles'
 *
 * Cả hai mục trong hàng đợi FAILED, hàng đợi 0/2, không một file nào về — trong khi cả hai link
 * đều là video CÔNG KHAI, thứ tải được mà không cần một cái cookie nào.
 *
 * ĐÂY LÀ LỖI VỀ VAI TRÒ CỦA COOKIE, KHÔNG PHẢI LỖI VỀ CÂU CHỮ. Cookie là thứ TĂNG CƯỜNG: nó mở
 * thêm những video đòi tài khoản. Nó KHÔNG phải điều kiện cần để tải. Một thứ tăng cường hỏng thì
 * đúng ra phải rơi xuống mức không-tăng-cường, chứ không được kéo cả lượt tải chết theo. Bản cũ
 * làm ngược: một cái công tắc đặt nhầm ba tuần trước làm app mất sạch khả năng tải.
 *
 * HÀM NÀY LÀ CHỖ DUY NHẤT TRẢ LỜI «có phải bộ máy cookie hỏng không» — store đọc nó để quyết định
 * chạy lại KHÔNG cookie. Nó hỏi lại chính `explainDownloadError` thay vì giữ một bảng mẫu thứ hai:
 * hai bảng cùng đọc một dòng lỗi là hai thứ sẽ lệch, và cái lệch ấy im lặng (một bệnh cookie mới
 * thêm vào `PATTERNS` mà quên thêm ở đây = Đại ca lại nhận FAILED cứng).
 *
 * KHÔNG BAO GỒM `NEEDS_SIGN_IN_*`, và đó là ranh giới quan trọng nhất của hàm này: «video này cần
 * tài khoản» nghĩa là cookie ĐỌC ĐƯỢC nhưng chưa đủ quyền — chạy lại không cookie chỉ đổi một câu
 * lỗi đúng lấy một câu lỗi sai, và tốn thêm một lượt mạng. Hai bệnh, hai đường.
 */
export function isCookieReadFailure(raw: string): boolean {
  const sentence = explainDownloadError(raw);
  return sentence === COOKIES_UNREADABLE || sentence === COOKIES_NEED_FULL_DISK_ACCESS;
}

/** Từng cặp: mẫu (so trên chữ thường) → câu tiếng Anh cố định làm khoá dịch. Thứ tự = ưu tiên. */
const PATTERNS: ReadonlyArray<readonly [RegExp, string]> = [
  // Hai mẫu về CHÍNH yt-dlp đứng đầu — lỗi hạ tầng phải thắng mọi phép đoán về video.
  [/could not start yt-dlp/, YTDLP_CANNOT_RUN],
  /* ── HAI MẪU COOKIE ĐỨNG NGAY SAU, VÀ THỨ TỰ NÀY LÀ BẮT BUỘC (DL-09, 22/08) ────────────────
     Mẫu «cần đăng nhập» bên dưới bắt cả chuỗi `cookies-from-browser` (lời khuyên yt-dlp in ra
     khi nó nghĩ ta cần cookie). Nếu hai mẫu này đứng SAU nó thì một cú «Safari bị TCC chặn» —
     câu lỗi cũng có chữ `cookies` — sẽ bị dịch thành «video này cần tài khoản đăng nhập», tức
     là app chỉ người dùng đi bật một công tắc HỌ ĐÃ BẬT, trong khi bệnh thật nằm ở System
     Settings. Sai bệnh ở đây đắt hơn mọi mẫu khác trong bảng, vì cả hai câu đều nói về «đăng
     nhập» nên người dùng không có cách nào tự nhận ra là app đoán nhầm. */
  [
    // TCC chặn đọc cookie. Bắt bằng NGỮ CẢNH chứ không bằng «operation not permitted» trần:
    // Errno 1 xuất hiện ở mọi đường dẫn TCC canh (Desktop, Documents, ổ ngoài), và nuốt hết
    // chúng vào câu Full Disk Access là chỉ sai đường cho một lỗi ghi file thường.
    // Chuỗi thật đo trên yt-dlp 2026.07.04, Safari, chưa cấp FDA:
    //   «Unable to load cookies from safari: [Errno 1] Operation not permitted:
    //    '/Users/…/Library/Cookies/Cookies.binarycookies'»
    // `errno 1\]` chứ không phải `errno 1` trần — «[Errno 13] Permission denied» của một lỗi GHI
    // FILE bắt đầu bằng đúng chuỗi «errno 1», và một ngày nào đó sẽ có đường dẫn ghi file đi qua
    // thư mục tên «Cookies». Dấu ngoặc đóng là thứ tách 1 khỏi 13.
    /cookies\.binarycookies|(?:operation not permitted|permissionerror|errno 1\]).*cookie|cookie.*(?:operation not permitted|permissionerror)/,
    COOKIES_NEED_FULL_DISK_ACCESS,
  ],
  [
    // Cookie đọc không được vì lý do KHÁC quyền — chưa cài trình duyệt, chưa mở lần nào (không
    // có hồ sơ), Chrome đang giữ khoá cơ sở dữ liệu, Keychain từ chối chìa giải mã.
    // Không mẫu nào ở đây khớp câu gợi ý «Use --cookies-from-browser …» của yt-dlp — đó là ca
    // «cần đăng nhập» bên dưới, và trộn hai thứ là mời người dùng đổi trình duyệt cho một video
    // mà trình duyệt nào cũng chịu.
    /could not (?:find|copy|read|open) [^\n]*cookie|cookies? database (?:is )?(?:locked|not found)|unable to (?:load|read|extract) cookies|failed to decrypt|no such (?:file|table)[^\n]*cookie/,
    COOKIES_UNREADABLE,
  ],
  [
    // Mở rộng 22/08 (DL-04) — ba câu yt-dlp hay in nhất năm nay mà bản cũ bỏ lọt về câu chung:
    // YouTube bot-check «Sign in to confirm you're not a bot» (IP văn phòng rất hay dính),
    // Instagram «You need to log in» / «sent an empty media response» (reel riêng tư hoặc IG đòi
    // đăng nhập), và mọi gợi ý `--cookies-from-browser` của yt-dlp — tất cả đều là MỘT bệnh:
    // cần tài khoản, không phải app hỏng. Dấu nháy `'` so cả ' lẫn ’ vì yt-dlp in nháy cong.
    /private video|sign in if you've been granted|login required|requires authentication|account has been|members-only|subscriber-only|not a bot|cookies-from-browser|need to log in|empty media response|login to view|requires login/,
    // Câu MẶC ĐỊNH là bản «cookie đang tắt»; `explainDownloadError` đổi sang bản «đã bật mà vẫn
    // trượt» khi người gọi khai cờ. Bảng này chỉ nhận diện BỆNH, không biết thiết lập của app.
    NEEDS_SIGN_IN_COOKIES_OFF,
  ],
  [
    // DRM (22/08): không có gì để tải, không có nút nào chữa — nói thẳng thay vì «mở log ra xem».
    /drm protected|drm.?protected|protected by drm|this video is drm/,
    'This video is DRM-protected — it cannot be downloaded.',
  ],
  [
    // KHÔNG có mẫu trần `not found` ở đây — nó nuốt cả «yt-dlp was not found» lẫn «deno not
    // found». Chỉ những dạng nói rõ về VIDEO/HTTP mới được đoán là video biến mất.
    /video unavailable|no longer available|has been removed|http error 404|404: not found|video (?:does not|doesn't) exist|has been deleted/,
    'The video is gone — it may have been removed, or the link is wrong.',
  ],
  [
    // «The uploader has not made this video available in your country» (22/08) — câu geo thật
    // của YouTube không chứa «not available in your country» liền nhau; so lỏng hơn.
    /not available in your country|available in your country|geo.?restrict|blocked in your|unavailable from your location|not made this video available/,
    'The site blocks this video in your region.',
  ],
  [
    /age.?restricted|age.?gated|confirm your age/,
    'The video is age-restricted, and the app cannot sign in to confirm an age.',
  ],
  [
    /live event|premieres in|is a live stream|this live stream recording is not available/,
    'This is a live or upcoming stream — try again after it has ended.',
  ],
  [
    // TikTok trả trang RỖNG khi WAF chấm điểm bot theo đợt (19/08) — phải đứng TRƯỚC mẫu
    // `unable to extract` chung, không thì bị nuốt thành «không tìm thấy video» — sai bệnh:
    // video còn đó, chỉ là bị chặn tạm. Plugin đã tự thử 3 lượt; câu này hiện khi cả 3 trượt.
    /unexpected response from webpage request|unable to extract universal data/,
    'TikTok is temporarily blocking automated downloads — wait a minute and try again.',
  ],
  [
    // Facebook «Cannot parse data» (19/08): video bị gỡ / cần đăng nhập, HOẶC lỗi thoáng qua
    // (đo được: cùng link, vài giây sau chạy lại thì được — store đã tự thử lại 2 lượt).
    /cannot parse data/,
    'The video may have been removed or needs a signed-in account — open the link in a browser to check.',
  ],
  [
    // `no video formats found` thêm 18/08: xvideos (và vài trang khác) trả trang HTML mà extractor
    // không moi ra được luồng nào — trước đây rơi xuống câu chung «mở log ra mà xem», tức là bảo
    // người dùng đi đọc log để biết một điều app đã biết thừa.
    /unsupported url|no video could be found|unable to extract|no video formats found/,
    'yt-dlp could not find a video at this link.',
  ],
  [
    // ffmpeg thiếu bộ mã hoá / bước hậu kỳ đổ vỡ — đã gặp thật 17/08: sidecar LGPL đầu tiên không
    // có libmp3lame nên «chỉ lấy âm thanh → mp3» gãy ở đúng bước cuối, sau khi đã tải xong.
    /audio conversion failed|error selecting an encoder|unknown encoder|postprocessing[:.].*(?:failed|error)/,
    'Converting the audio failed — try M4A or WAV; if it keeps happening, update the app.',
  ],
  [
    /requested format is not available/,
    'The source has no file at the chosen quality — pick another level or a specific format.',
  ],
  [
    // Lỗi PHÍA TRANG (5xx) đứng TRƯỚC timeout/403: «HTTP Error 503» hay «504 Gateway Time-out» là
    // máy chủ đang quá tải, thử lại sau là đúng thuốc; khuyên «cập nhật yt-dlp» cho một cú 503 là
    // chỉ sai đường.
    /http error 5\d\d|service unavailable|internal server error|bad gateway|gateway time.?out/,
    'The site is having trouble right now (server error) — wait a bit and try again.',
  ],
  [
    // Lỗi TLS / chứng chỉ (vd. nhà cung cấp bị chặn ở tầng TLS hoặc cấu hình sai như missav.ws):
    // tách riêng khỏi lỗi mạng chung để người dùng không tưởng máy mất Internet, và tuyệt đối
    // KHÔNG tự tắt kiểm tra chứng chỉ.
    /ssl|tls|certificate|handshake|eof occurred in violation of protocol|curl:\s*\((?:35|56|60)\)/,
    'The site failed a secure (TLS) handshake — the provider may be blocked, misconfigured, or unreachable on this network.',
  ],
  [
    // Quá hạn phản hồi (cả socket timeout của yt-dlp lẫn deadline tổng của probe_url trong Rust).
    /probe timed out|timed out|read timeout|connect timeout|curl:\s*\(28\)/,
    'The site timed out — the server is too slow or not responding on this network; try again later.',
  ],
  [
    /getaddrinfo|network is unreachable|connection refused|connection reset|temporary failure in name resolution/,
    'The connection failed — check the network and try again.',
  ],
  [
    /http error 429|too many requests|rate.?limit/,
    'The site is rate-limiting downloads — wait a few minutes and try again.',
  ],
  [
    // ffmpeg vắng mặt (22/08): trên bản cài luôn có sidecar, nên câu này gần như chỉ xảy ra khi
    // bundle hỏng — nói ra đúng thứ cần làm là cài lại, không phải đổi thư mục hay thử lại.
    /ffmpeg not found|ffprobe and ffmpeg not found|ffmpeg is not installed/,
    'ffmpeg is missing, so the file could not be merged — reinstall the app.',
  ],
  [
    /http error 403|forbidden/,
    'The site refused the request (403) — updating yt-dlp in the Control Center usually fixes this.',
  ],
  [
    /no space left/,
    'The disk is full — free some space and try again.',
  ],
  [
    // Chỉ dạng «không mở được ĐỂ GHI» của yt-dlp — một `permission denied` trần còn khớp cả lỗi
    // spawn EACCES (đã bắt ở mẫu đầu) và sẽ khuyên nhầm «chọn thư mục khác» cho một binary hỏng.
    /unable to open for writing|read-only file system|errno 13.*(?:open|write)/,
    'The app cannot write into the chosen folder — pick another one.',
  ],
];

/**
 * LỖI THOÁNG QUA — cái đáng tự thử lại thay vì báo failed ngay.
 *
 * Đo được cả hai ca thật (19/08): TikTok WAF chấm điểm theo ĐỢT (cùng link, lượt sau chạy được),
 * Facebook thi thoảng «Cannot parse data» rồi vài giây sau lại ngon. Người quyết định thử lại là
 * `settleDownloadFailure` (store/useStore.ts) — trần 2 lượt, giãn `RETRY_DELAY_MS`.
 *
 * NẰM Ở ĐÂY, CẠNH `PATTERNS`, CHỨ KHÔNG GÕ TRẦN TRONG STORE (nối lại 26/08). Mẫu này và bảng
 * `PATTERNS` cùng đọc một chuỗi — dòng lỗi cuối của yt-dlp — nên chúng phải già đi cùng nhau: ai
 * thêm một bệnh «thoáng qua» mới mà chỉ sửa một trong hai chỗ sẽ được một mục vừa tự thử lại vừa
 * mang câu lỗi vĩnh viễn, hoặc ngược lại. Để cạnh nhau thì người sửa nhìn thấy cả hai trong một
 * màn hình, và `scripts/download/check-core.ts` nghiệm được nó như một hàm thuần bình thường.
 *
 * Không chữ thường hoá đầu vào (khác `explainDownloadError`): cờ `i` của regex đã lo, và giữ đúng
 * phép so cũ để hành vi không nhúc nhích một bit.
 */
const TRANSIENT_PATTERN =
  /unexpected response|universal data|cannot parse data|connection reset|remote end closed|incomplete read|read timed out|eof occurred in violation of protocol|http error 50[234]/i;

/** Dòng lỗi này có đáng cho yt-dlp một lượt nữa không? Hàm thuần — xem `TRANSIENT_PATTERN`. */
export function isTransientDownloadError(errorLine: string): boolean {
  return TRANSIENT_PATTERN.test(errorLine);
}

/** Câu chốt khi không nhận ra mẫu nào. Vẫn là một câu tiếng người, và log thô vẫn còn đó. */
export const GENERIC_DOWNLOAD_ERROR =
  'The download failed — open the log on this row for the raw details.';

/**
 * @param cookiesOn Lượt chạy này CÓ mang `--cookies-from-browser` hay không — lấy từ BẢN CHỤP
 *   thiết lập của mục (`item.settings.cookieBrowser`), không phải từ thiết lập hiện thời: người
 *   dùng có thể đã bật công tắc trong lúc mục đang chạy, và câu lỗi phải nói về lượt ĐÃ CHẠY.
 *   Mặc định `false` để mọi chỗ gọi cũ (probe, ca huỷ, script) biên dịch và cư xử y như trước.
 */
export function explainDownloadError(raw: string, cookiesOn = false): string {
  // Nháy cong → nháy thẳng TRƯỚC khi so: yt-dlp in «you’re not a bot» với ’ (U+2019), còn mẫu
  // regex viết bằng ' — không đổi là câu bot-check lọt qua mọi mẫu và rơi về câu chung.
  const lower = raw.toLowerCase().replace(/[\u2018\u2019]/g, "'");
  for (const prefix of PASSTHROUGH_PREFIXES) {
    if (lower.startsWith(prefix)) return raw;
  }
  for (const [pattern, sentence] of PATTERNS) {
    if (pattern.test(lower)) {
      // ĐỔI CÂU Ở ĐÚNG MỘT CHỖ, không nhân đôi bảng mẫu: cùng một bệnh («cần tài khoản»), hai
      // lời khuyên khác nhau tuỳ app đã được trao cookie hay chưa. Mời bật một công tắc ĐANG BẬT
      // là lời khuyên tệ nhất có thể — nó bảo người dùng rằng họ làm sai một việc họ làm đúng.
      if (sentence === NEEDS_SIGN_IN_COOKIES_OFF && cookiesOn) return NEEDS_SIGN_IN_COOKIES_ON;
      return sentence;
    }
  }
  return GENERIC_DOWNLOAD_ERROR;
}

/**
 * The playlist refusal sentence (the Vietnamese translation lives in `i18n.ts`).
 * Khai ở đây (core) vì cả store lẫn test cùng đọc; không được có bản chép thứ hai để lệch.
 */
export const PLAYLIST_REFUSAL =
  'This link is a playlist or a channel. The app downloads single videos — open the playlist, copy each video link, then paste them here.';

/** Câu cho ca thư mục đích biến mất giữa chừng — §3.7. */
export const OUTPUT_DIR_GONE =
  'The save folder is gone — pick another folder.';

/** Ca macOS chặn quyền ghi (TCC) — khác hẳn «thư mục biến mất»: đổi thư mục không giúp,
 *  thứ cần làm là cấp quyền. Cả hai vế trong một câu vì "denied" cũng phủ read-only/đĩa đầy. */
export const OUTPUT_DIR_DENIED =
  'macOS is blocking writes into this folder — allow the app in System Settings → Privacy & Security → Files & Folders, or pick another folder.';

/** Ổ chỉ-đọc (thẻ nhớ khoá, ổ mạng chỉ đọc) — cấp quyền không chữa được; chọn thư mục khác. */
export const OUTPUT_DIR_READONLY =
  'This folder is on a read-only disk — pick another folder.';

/** Đĩa đầy — không thư mục nào trên ổ ấy ghi được; dọn chỗ hoặc chọn ổ khác. */
export const OUTPUT_DIR_FULL =
  'The disk holding this folder is full — free some space or pick a folder on another disk.';

/** Bốn câu lỗi THƯ MỤC mà nút «Choose another folder…» trên dòng chữa được (cùng khuôn `COOKIE_SETTING_ERRORS`). */
export const DIR_ERRORS: ReadonlySet<string> = new Set([OUTPUT_DIR_GONE, OUTPUT_DIR_DENIED, OUTPUT_DIR_READONLY, OUTPUT_DIR_FULL]);
