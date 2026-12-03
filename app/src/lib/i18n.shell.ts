/**
 * MẢNH TỪ ĐIỂN VI — VÙNG «VỎ APP & HỘP THOẠI» (tách 04/09/2026).
 *
 * VÌ SAO TÁCH: `i18n.ts` là MỘT object literal 6 000 dòng; hai mũi thi công cùng thêm khoá vào nó
 * là ghi đè lẫn nhau (Edit ghi cả file), và hai khoá trùng trong cùng một literal là lỗi tsc
 * (TS1117). Mỗi vùng giữ một mảnh riêng; `i18n.ts` spread các mảnh vào CUỐI từ điển, nên khoá
 * trong mảnh THẮNG khoá cũ cùng tên — đó là cách đổi một bản dịch cũ mà không sửa file gốc.
 *
 * LUẬT (cùng luật với `i18n.ts`): khoá là CHÍNH CÂU TIẾNG ANH hiện trên màn; giá trị là bản Việt;
 * mỗi khoá một dòng, thụt đúng HAI khoảng trắng (`check:i18n` đọc khoá bằng regex đầu dòng);
 * `{ten}` giữ nguyên trong cả hai bản. Không gọi `t()` trong file này.
 */

export const VI_MANH_SHELL: Record<string, string> = {
  'Hide tools': 'Ẩn công cụ',
  'Show tools': 'Hiện công cụ',
  'Image viewer': 'Khung xem ảnh',
  'Source files': 'Tệp nguồn',
  'Clip index': 'Danh sách clip',
  'Find clip': 'Tìm clip',
  'No matching clips': 'Không tìm thấy clip',
  'No clips on timeline': 'Timeline chưa có clip',
  'Close project pane': 'Đóng ngăn dự án',
  'Project pane': 'Ngăn dự án',
  'Program monitor': 'Màn xem dựng',
  'Download views': 'Chế độ xem tải xuống',
  'Transfers': 'Tác vụ tải',
  'Filter transfers': 'Lọc tác vụ tải',
  'Needs attention': 'Cần xử lý',
  'No transfers in this view': 'Không có tác vụ khớp bộ lọc',
  'Network': 'Mạng',
  'Running': 'Đang chạy',
  'Show more': 'Xem thêm',
  'Settings': 'Cài đặt',
  'New document': 'Tài liệu mới',
  'Command palette': 'Bảng lệnh',
  'Find a command…': 'Tìm lệnh…',
  'Enter a video link': 'Nhập liên kết video',
  'No matching commands': 'Không tìm thấy lệnh',
  'Change appearance': 'Đổi giao diện sáng/tối',
  'Switch language': 'Đổi ngôn ngữ',
  '{n} photos in library': '{n} ảnh trong thư viện',
  '{n} clips on timeline': '{n} clip trên timeline',
  '{n} queue items': '{n} mục trong hàng đợi',
  /* ── Khung định dạng lưu (HM-KT-04): phiên của bản cài mới hơn + bản dự phòng `.prev`. */
  'The last session was saved by a newer version of Fast Cut (format {version}). This version did not open it and will not overwrite it - it was kept at {path}.':
    'Phiên lần trước do một bản Fast Cut mới hơn ghi (định dạng {version}). Bản này không mở nó và sẽ không ghi đè - đã cất nguyên vẹn ở {path}.',
  'The last Retouch session was saved by a newer version of the app (format {version}). This version did not open it and will not overwrite it - it was kept at {path}.':
    'Phiên Retouch lần trước do một bản app mới hơn ghi (định dạng {version}). Bản này không mở nó và sẽ không ghi đè - đã cất nguyên vẹn ở {path}.',
  'The last session file was damaged - restored the copy saved just before it. The last few seconds of work may be missing.':
    'File phiên lần trước bị hỏng - đã khôi phục bản lưu ngay trước đó. Có thể thiếu vài giây thao tác cuối.',

  /* Nút thứ ba của <PathField> (ui/PathField.tsx) — «Đổi…» và «Mở thư mục» đã có trong i18n.ts. */
  'Move…': 'Dời…',

  /* ── Hộp Xuất video (cut/BulkRenderModal.tsx) — nhãn câu thường, văn xuôi khớp tên nút (04/09). */
  'Encoder': 'Bộ nén',
  'Container': 'Container',
  'Parallel': 'Song song',
  'Loudness target': 'Đích âm lượng',
  'Choose folder…': 'Chọn thư mục…',
  'Measured speed': 'Tốc độ đo được',
  'Show': 'Hiện',
  'Cutting {n} / {total} - {percent}% -': 'Đang cắt {n} / {total} - {percent}% -',
  'Clip {n} / {total}': 'Clip {n} / {total}',
  'Save {name}': 'Lưu {name}',
  'Levelling audio': 'Đang cân tiếng',
  'Cutting': 'Đang cắt',
  'Only the clips that must be re-encoded anyway go through {name}.': 'Chỉ những clip dù sao cũng phải nén lại mới đi qua {name}.',
  'Fast copy re-compresses nothing, so this reaches only the clips that must be re-encoded anyway - the ones carrying an overlay, a caption or music.':
    'Sao chép nhanh không nén lại gì, nên ô này chỉ chạm tới những clip dù sao cũng phải nén lại - clip mang overlay, chữ hoặc nhạc.',
  'Fast copy re-compresses nothing, so this reaches only the clips that must be re-encoded anyway.':
    'Sao chép nhanh không nén lại gì, nên ô này chỉ chạm tới những clip dù sao cũng phải nén lại.',
  'Fast copy keeps the source bytes and is fastest. Exact frame re-compresses the picture and is only needed when the cut must land on an exact frame.':
    'Sao chép nhanh giữ nguyên byte gốc và nhanh nhất. Chính xác từng khung nén lại hình, chỉ cần khi vết cắt phải rơi đúng một khung hình.',
  'All {count} clip(s) in about {duration} - roughly {factor}x longer than Fast copy.':
    'Toàn bộ {count} clip trong khoảng {duration} - lâu hơn Sao chép nhanh khoảng {factor} lần.',
  'This batch is re-encoding {count} clip(s), which is why it is slow. Copying them instead would finish the whole batch in about {duration}. Stop render, set Cut mode to Fast copy, and start again - the clips already written are kept.':
    'Đợt này đang nén lại {count} clip, vì thế mới chậm. Nếu sao chép thay vào đó, cả đợt xong trong khoảng {duration}. Dừng render, đặt Chế độ cắt sang Sao chép nhanh rồi chạy lại - các clip đã ghi được giữ.',
  'That is re-encode speed. A pure copy on this machine runs at about {copySpeed}x. Set Cut mode to Fast copy, or remove the overlays and music from the clips that carry them, to get that back.':
    'Đó là tốc độ nén lại. Sao chép thuần trên máy này chạy khoảng {copySpeed}x. Đặt Chế độ cắt sang Sao chép nhanh, hoặc bỏ lớp phủ và nhạc nền khỏi các clip đang mang chúng, để lấy lại tốc độ đó.',
  'The only place files are written. Nothing before this step touched your disk.': 'Nơi duy nhất ghi file. Không bước nào trước đó động tới ổ đĩa của bạn.',
  'Use Export script below and run the file on a machine with FFmpeg.': 'Dùng Xuất script bên dưới và chạy file đó trên máy có FFmpeg.',
  'Export script saves these exact cuts as a file you run on a machine with FFmpeg.': 'Xuất script lưu đúng các điểm cắt này thành một file để chạy trên máy có FFmpeg.',
  'No source video is loaded, and no clip is marked KEEP. Load the master with Open video, then import the log.':
    'Chưa tải video gốc, và cũng chưa có clip nào được đánh dấu GIỮ. Tải video gốc bằng Mở video rồi nhập nhật ký quay.',
  'No source video is loaded. The script needs the master it cuts from - load it with Open video first.':
    'Chưa tải video gốc. Script cần video gốc để cắt - tải nó bằng Mở video trước.',
  'No source video is loaded. The cut points mean nothing without the file they point into - load the master with Open video.':
    'Chưa tải video gốc. Các điểm cắt vô nghĩa nếu không có file mà chúng trỏ tới - tải video gốc bằng Mở video.',
  'FFmpeg was not found on this machine, so nothing can be cut. Install it (macOS: brew install ffmpeg), restart the app - or use Export script and run the cuts where FFmpeg is.':
    'Không tìm thấy FFmpeg trên máy này nên không cắt được gì. Cài nó (macOS: brew install ffmpeg), khởi động lại app - hoặc dùng Xuất script và chạy các lệnh cắt ở máy có FFmpeg.',
  'This build cannot write into a folder you choose. Use Export script and run the file next to the source video.':
    'Bản build này không ghi được vào thư mục bạn chọn. Dùng Xuất script và chạy file đó cạnh video gốc.',
  'Choose where the clips are written, then press Render': 'Chọn nơi ghi các clip, rồi bấm Render',
  'Turning this on adds a measuring pass at render time - about half a minute on a long reel. The app is not stuck: it is listening to the whole tape to level it.':
    'Bật ô này thì lúc render có thêm một chặng đo, mất khoảng nửa phút cho một băng dài. App không treo — nó đang nghe cả băng để cân tiếng.',

  /* ── Thân Download (download/components/*) — snake_case về câu thường; «Control Center» → «Trung tâm cấu hình». */
  'Add link': 'Thêm link',
  'Nothing downloaded yet.': 'Chưa tải gì.',
  'Finished files are listed here, across sessions.': 'File đã tải xong được liệt kê ở đây, giữ qua các phiên.',
  'Stop all': 'Dừng tất cả',
  'In line': 'Chờ đọc',
  'Reading…': 'Đang đọc…',
  'Total {done} / {total}': 'Tổng {done} / {total}',
  'COVER IMAGE': 'ẢNH BÌA',
  'This item is downloaded with the login cookies of {browser} — turn it off in the Config Hub.':
    'Mục này được tải kèm cookie đăng nhập của {browser} — tắt trong Trung tâm cấu hình.',


  'Prompt': 'Câu lệnh',
  'Duration': 'Độ dài',
  'Memory': 'Bộ nhớ',
  'Seed': 'Seed',
  'Start frame': 'Frame đầu',
  'Source video': 'Video nguồn',
  'Scale': 'Mức phóng',
  'Generate': 'Tạo video',

  /* ── Hộp «Vẫn còn chạy từ lần trước» (components/TienTrinhMoCoiDialog.tsx, HM-KT-25) —
     tiến trình con mồ côi sau một lần app sập. 'Stop all' · 'Stopping…' · 'Stopped' · 'Close' ·
     'Done' · 'Motion scan' đã có sẵn, dùng lại. */
  'Still running from last time': 'Vẫn còn chạy từ lần trước',
  '{n} background task(s) outlived the app': '{n} việc nền vẫn chạy sau khi app tắt',
  'SKY closed before it could stop these, so they are still using the processor, the network or the disk. Stop them unless you left them running on purpose.':
    'SKY tắt trước khi kịp dừng chúng, nên chúng vẫn đang dùng CPU, mạng hoặc ổ đĩa. Hãy dừng, trừ khi bạn cố ý để chúng chạy.',
  'Leave running': 'Để chạy tiếp',
  'Still running': 'Vẫn chạy',
  'running for {time}': 'đã chạy {time}',
  'under a minute': 'chưa tới một phút',
  '{n} min': '{n} phút',
  '{h} h {m} min': '{h} giờ {m} phút',
  '{n} days': '{n} ngày',
  '{n} could not be stopped. Quit them in Activity Monitor (process numbers above).':
    'Không dừng được {n} tiến trình. Hãy thoát chúng trong Activity Monitor (số tiến trình ở trên).',
  'These files were only half written. Delete them before delivering: {files}':
    'Các file này mới ghi dở. Xoá chúng trước khi giao: {files}',
  'Video render': 'Xuất video',
  'Loudness measurement': 'Đo âm lượng',
  'Model download': 'Tải model',
  'AI image generation': 'Sinh ảnh AI',
  'Speech to text': 'Nghe ra chữ',
  'Video download': 'Tải video',
  'Reading a link': 'Đọc link',
  'Video conversion': 'Chuyển mã video',
  'Background task': 'Việc nền',

  /* ── Chip VIỆC NỀN trên header (components/ChipTienTrinhNen.tsx + bốn gương nguồn, HM-AI-02 ·
     HM-KT-26). Nhãn chip NGẮN (ô `max-w-40`, chữ micro): giữ ≤ 20 ký bản Việt. Câu dài
     chỉ nằm ở `title`. 'Stopping…' · 'Verifying…' · 'Video ready' · 'Model download' ·
     'Speech to text' đã có sẵn, dùng lại. */
  '{n} background tasks': '{n} việc nền',
  'Show all {n} background tasks': 'Xem cả {n} việc nền',
  'Rendering video': 'Đang tạo video',
  'Loading image engine': 'Đang nạp engine',
  'Generating image': 'Đang sinh ảnh',
  'Image ready': 'Ảnh đã xong',
  'Image generation failed': 'Sinh ảnh lỗi',
  'Image generation stopped': 'Đã dừng sinh ảnh',
  'Generating an image on this Mac. Click to open the AI tab.': 'Đang sinh ảnh ngay trên máy này. Bấm để mở tab AI.',
  'Subtitles ready': 'Đã có phụ đề',
  'Transcription failed': 'Nghe chữ lỗi',
  'Transcription stopped': 'Đã dừng nghe',
  'Transcribing a clip into subtitles. Click to open that clip.': 'Đang nghe một clip ra phụ đề. Bấm để mở clip ấy.',
  'Moving models': 'Đang dời model',
  'Download paused': 'Đã tạm dừng tải',
  'Model downloaded': 'Đã tải model',
  'Models moved': 'Đã dời model',
  'Model download failed': 'Tải model lỗi',
  'Download stopped': 'Đã dừng tải',
  '{name} — click to open the Config Hub.': '{name} — bấm để mở Trung tâm cấu hình.',

  /* ── «Có vẻ đứng» trên chip việc nền (HM-AI-10 + HM-KT-09 — Rust `giamsat.rs` canh khoảng
     im theo pha). Hai nhãn chip ≤ 20 ký bản Việt; 'Open' đã có sẵn trong i18n.ts. */
  'Seems stuck': 'Có vẻ đứng',
  'May have stalled': 'Có thể đã treo',
  'No new progress for over {n} min. This step normally goes quiet for up to {m} min.':
    'Hơn {n} phút không có tiến độ mới. Bước này thường im tối đa {m} phút.',
  'The app never stops a task by itself — you decide.': 'App không bao giờ tự dừng việc — bạn quyết.',
  'Still running fine': 'Vẫn chạy bình thường',
  'Cancel task': 'Huỷ việc',
};
