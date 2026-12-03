/**
 * MẢNH TỪ ĐIỂN VI — VÙNG «DOWNLOAD» (tách 10/09/2026, gói B của lượt UPGRADE).
 *
 * Cùng luật với `i18n.shell.ts`: khoá là CHÍNH CÂU TIẾNG ANH trên màn; mỗi khoá một dòng, thụt
 * đúng HAI khoảng trắng (`check:i18n` đọc khoá bằng regex đầu dòng); `{ten}` giữ nguyên ở cả hai
 * bản; không gọi `t()` ở đây. Khoá cũ của Download vẫn ở `i18n.ts` (khối «Thanh nhập link» …
 * «Dải tổng») — mảnh này chỉ nhận khoá SINH SAU 10/09, và khoá trong mảnh THẮNG khoá cùng tên.
 */

export const VI_MANH_DOWNLOAD: Record<string, string> = {
  /* ── Lỗi thư mục đích, ba bệnh ba câu + nút chữa ngay trên dòng (17/09, P3) ──────────────── */
  'This folder is on a read-only disk — pick another folder.': 'Thư mục này nằm trên ổ chỉ đọc — chọn thư mục khác.',
  'The disk holding this folder is full — free some space or pick a folder on another disk.': 'Ổ đĩa chứa thư mục này đã đầy — dọn bớt chỗ hoặc chọn thư mục trên ổ khác.',
  'Choose another folder…': 'Chọn thư mục khác…',
  /* ── Dải tóm tắt bốn ô bento (DaiTomTat.tsx — dựng lại 11/09 theo ảnh demo của Boss) ───── */
  'Queue summary': 'Tóm tắt hàng đợi',
  'Active downloads': 'Đang tải',
  '{n} reading': '{n} đang đọc',
  waiting: 'đang chờ',
  /* «Ready» đã có bản dịch toàn app ('Sẵn sàng') — dùng lại, không khai. */
  'of {total}': 'trên {total}',
  Finished: 'Đã tải xong',
  completed: 'đã xong',
  '{n} failed': '{n} lỗi',
  'Total speed': 'Tốc độ tổng',
  'Download speed samples': 'Mẫu tốc độ tải',

  /* ── Màn rỗng + lịch sử trong cột tuỳ chọn ──────────────────────────────────────────────── */
  'Paste a link to start': 'Dán link để bắt đầu',

  /* ── Cột tuỳ chọn: mặc định vs mục đang chọn ────────────────────────────────────────────── */
  'Applies to items that have not started': 'Áp cho các mục chưa bắt đầu',
  'Select an item': 'Chọn một mục',

  /* ── DL-01 · Tốc độ Internet (InternetSpeedCard.tsx, gói D 10/09) ─────────────────────── */
  'Internet speed': 'Tốc độ Internet',
  /* «Download» · «Upload» · «Ping» · «Could not measure» đã có bản dịch toàn app — dùng lại. */
  'Run test': 'Đo thử',
  'Test again': 'Đo lại',
  'Run the speed test': 'Đo tốc độ Internet',
  'Stop the speed test': 'Dừng đo tốc độ',
  'Stop — the numbers measured so far stay': 'Dừng — giữ các số đã đo được',
  'Uses about 85 MB of traffic and up to 40 seconds': 'Tốn khoảng 85 MB lưu lượng và tối đa 40 giây',
  'The test sends and receives its own traffic through Cloudflare speed servers. Results depend on their location and on your line right now — nothing from your downloads is sent.':
    'Phép đo tự gửi và nhận lưu lượng của nó qua máy chủ đo của Cloudflare. Kết quả phụ thuộc vị trí máy chủ và đường truyền lúc này — không gửi gì từ các lượt tải của bạn.',
  /* «Download» dùng khoá đã có toàn app ('Tải về') — không khai lại để không đè nút tải model. */
  Upload: 'Tải lên',
  Ping: 'Ping',
  'Download samples': 'Mẫu tải về',
  'Upload samples': 'Mẫu tải lên',
  'Could not measure': 'Không đo được',
  'Measuring ping…': 'Đang đo ping…',
  'Measuring download…': 'Đang đo tải xuống…',
  'Measuring upload…': 'Đang đo tải lên…',
  Stopped: 'Đã dừng',
  'Could not measure — check the connection': 'Không đo được — kiểm tra kết nối mạng',
  'Measured {time}': 'Đo lúc {time}',
  'Partly measured {time}': 'Đo một phần lúc {time}',
  'Not measured yet': 'Chưa đo',
  'A download is running — the result may read low': 'Đang có lượt tải — kết quả có thể thấp hơn thật',
  /* 13/09 — thẻ dựng lại: thanh tiến độ cả lượt và đồng hồ giây của lượt đang chạy. */
  'Speed test progress': 'Tiến độ đo tốc độ',
  '{seconds} s': '{seconds} giây',

  /* ── DL-02 · Tải lại (TaiLaiPopover.tsx · QueueItemRow.tsx) ────────────────────────────── */
  'Re-download': 'Tải lại',
  'Re-download with another quality or folder — the finished file stays on disk':
    'Tải lại với chất lượng hoặc thư mục khác — file đã tải vẫn nằm trên đĩa',
  'Start the re-download': 'Bắt đầu tải lại',
  'Starts a new attempt for this link — the previous file is not touched':
    'Mở một lượt tải mới cho link này — file lượt trước không bị đụng',
  'Kept from the last run: {file}': 'Giữ từ lượt trước: {file}',
  'Show the previous file in Finder': 'Hiện file lượt trước trong Finder',

  /* ── Phân biệt lỗi TLS và quá hạn phản hồi khỏi lỗi mất mạng chung ──────────────────────── */
  'The site failed a secure (TLS) handshake — the provider may be blocked, misconfigured, or unreachable on this network.':
    'Trang web lỗi bắt tay bảo mật (TLS) — nhà cung cấp có thể đang bị chặn, cấu hình sai hoặc không truy cập được từ mạng này.',
  'The site timed out — the server is too slow or not responding on this network; try again later.':
    'Trang web phản hồi quá hạn — máy chủ quá chậm hoặc không phản hồi trên mạng này; thử lại sau.',
};
