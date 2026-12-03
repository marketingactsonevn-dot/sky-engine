/**
 * MẢNH TỪ ĐIỂN VI — VÙNG «FAST CUT» (tách 04/09/2026).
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

export const VI_MANH_CUT: Record<string, string> = {
  'Drop a video here to start editing.': 'Thả video vào đây để bắt đầu dựng.',
  'Transform': 'Biến đổi',
  'Reset transform': 'Đặt lại biến đổi',
  'B-roll colour preview is unavailable. Check the LUT and retry.': 'Chưa xem được màu B-roll. Kiểm tra LUT rồi thử lại.',
  'Colour & LUT': 'Màu & LUT',
  /* ── HM-FC-03 + HM-RT-27 · nhóm look «Cưới & Chân dung» — tám `.cube` SKY tự nướng
     (`app/scripts/gen_look_cuoi.py`), MỘT bộ cho cả hai workspace: tên nhóm + lời dặn hiện ở «Show all»
     của tab LUT Retouch và ở tooltip từng dòng bảng màu clip Fast Cut. Tám TÊN look không dịch — như
     311 tên kia, nhãn suy bằng `lutLabel()`. Câu info khối Màu bỏ con số «311» (kho lên 319 là câu
     nói sai); khoá cũ đã rời `i18n.ts`. */
  'Wedding & Portrait': 'Cưới & Chân dung',
  'Eight looks SKY baked with its own colour engine for weddings and portraits. They keep skin within a few degrees of its hue and never clip a white dress.': 'Tám look SKY nướng bằng chính engine màu của mình cho ảnh cưới và chân dung: sắc da chỉ lệch vài độ, váy trắng không bị cháy.',
  'The same LUT library the photo workspace uses. A LUT changes every pixel, so the clip is re-encoded - it loses disk-speed copying.': 'Đúng kho LUT mà tab ảnh đang dùng. LUT đổi mọi điểm ảnh, nên clip phải nén lại — nó mất tốc độ chép thẳng của đĩa.',

  /* ── HM-KT-07 · nhóm «Hiệu ứng» của bảng thuộc tính clip — dựng từ sổ `cut/hieuUng/`; tên và núm
     của từng hiệu ứng là khoá của chính bản khai (thêm cùng lượt với bản khai). Tiêu đề «Effects» dùng
     chung khoá đã có của inspector lớp phủ. */
  'Finishing effects for the picture. They run after colour and LUT and before captions and logos, so a logo never picks them up. Any effect that is on re-encodes the clip.':
    'Hiệu ứng hoàn thiện cho hình. Chúng chạy SAU màu và LUT, TRƯỚC phụ đề và logo — logo không bao giờ bị nhuộm theo. Bật hiệu ứng nào là clip phải nén lại.',
  'The preview cannot draw this effect yet. The exported file has it.': 'Khung xem chưa vẽ được hiệu ứng này. File xuất ra vẫn có nó.',
  'Reset effects': 'Đặt lại hiệu ứng',
  /* ── HM-FC-12 lát 1 · hai hiệu ứng thật đầu tiên của sổ: tên và núm dùng CHUNG khoá của nhóm
     Tối góc / Hạt phim bên Retouch («Vignette», «Grain», «Amount», «Midpoint», «Roundness», «Feather» — cùng
     chữ ở hai workspace vì cùng công thức); chỉ lời giải thích là mới. */
  'Darkens or lightens the corners to lead the eye to the middle. Same formula as Vignette in the photo workspace, so a clip and a photo from the same wedding match.':
    'Làm tối hoặc sáng bốn góc để dẫn mắt vào giữa khung. Cùng công thức với Tối góc bên tab ảnh — clip và ảnh của cùng một đám cưới ra cùng một look.',
  /* ── HM-FC-12 lát 2 · quầng sáng + halation: «Radius» dùng chung khoá có sẵn. */
  'Glow': 'Quầng sáng',
  'Halation': 'Quầng phim',
  'A soft bloom around the bright parts, like a diffusion filter: white dresses and party lights glow while shadows stay deep. Radius is measured on a 1080-line frame and scales with the video. Adds export time, most on 4K.':
    'Quầng mềm quanh vùng sáng như kính khuếch tán: váy trắng và đèn tiệc toả sáng mà vùng tối vẫn sâu. Bán kính đo trên khung 1080 dòng và tự co giãn theo khổ video. Làm lâu thêm lúc xuất, nhiều nhất với 4K.',
  'The red-orange halo film leaves around strong highlights. Only what is brighter than the threshold bleeds. Adds export time, most on 4K.':
    'Quầng đỏ cam mà phim để lại quanh vùng sáng gắt. Chỉ phần sáng hơn ngưỡng mới loang ra. Làm lâu thêm lúc xuất, nhiều nhất với 4K.',
  'Film-like grain on brightness only, new on every frame. Grain is detail the encoder has to keep, so the file gets much larger and software encoding slower. The preview matches the file in how grainy it looks, not grain for grain.':
    'Hạt kiểu phim, chỉ trên độ sáng, đổi mới mỗi khung. Hạt là chi tiết bộ nén phải giữ, nên file nặng hơn nhiều và nén bằng phần mềm chậm hơn. Khung xem khớp file ở ĐỘ HẠT, không khớp từng hạt một.',

  'Preview unavailable': 'Chưa mở được bản xem trước',
  'Preview could not open {name}. Check the source file or use a compatible preview copy.': 'Chưa xem trước được {name}. Kiểm tra tệp nguồn hoặc dùng bản xem trước tương thích.',
  'A problem was recorded. Review the report for support.': 'Đã ghi nhận sự cố. Xem báo cáo để được hỗ trợ.',

  /* MŨI TRẦN-NGUỒN 08/09 — bản cài bỏ trần cứng 6 nguồn (đã đo, xem `store/sources.ts`).
     Câu cũ «Up to 6 sources …» chết theo, khoá của nó đã rời `i18n.ts`; câu mới mang {max} nên
     nó nói đúng con số của ĐỜI đang chạy thay vì một con số chép cứng vào lời. */
  'Up to {max} sources - remove one before adding another.':
    'Tối đa {max} nguồn — gỡ bớt một nguồn rồi hãy thêm.',
  'Now over {do} sources. The desktop app measured clean up to {do}; the first slowdown showed at about {nang}. Nothing is blocked - keep going if it still feels smooth.':
    'Đang mở hơn {do} nguồn. Bản cài đo sạch tới {do} nguồn; vết chậm đầu tiên hiện ra khoảng {nang}. Không chặn gì — thấy còn mượt thì cứ thêm.',
  // Mũi LÀM ĐẸP 05/09 — núm thứ ba nhóm Da (bảng trắng da GPUPixel) và câu lỗi khi không dọn được sân.
  'Whiten skin': 'Trắng da',
  'The skin-whitening table could not be prepared, so this clip keeps its original skin tone (smoothing still applies).':
    'Không chuẩn bị được bảng trắng da, clip này giữ màu da gốc (mịn da vẫn áp).',
  // Mũi THAY-KHỐI 06/09 — phím tắt mới của bảng phím tắt Fast Cut, và hai nhãn lịch sử mới
  // (Delete xoá cả vùng chọn; kéo nhóm chọn nhiều đổi thứ tự).
  'Select every clip': 'Chọn mọi clip',
  'Delete clips': 'Xoá các clip',
  'Reorder clips': 'Sắp lại các clip',
  /*
   * ĐÈ MỘT BẢN DỊCH CŨ, KHÔNG SỬA `i18n.ts` (mũi XEM-THỬ, 04/09).
   *
   * Câu tiếng Anh này nằm dưới cặp ô mẫu của `BangChonMau.tsx`, và bản Việt cũ nói «Khung xem
   * lớn bên trên CHƯA áp màu». Từ hôm nay câu ấy KHÔNG CÒN ĐÚNG: khung xem lớn có một lớp
   * WebGL2 áp đủ mịn da → chín núm màu → LUT, lệch trung bình ~2/255 so với file ra (đo tay 04/09:
   * mỗi núm TB 0,3–2,1/255, p99 ≤ 8; nay `check:cut:xemthu:khop` đo lại mỗi lượt). Để nguyên là app
   * nói dối theo chiều ngược lại.
   *
   * ĐÈ Ở MẢNH chứ không sửa `i18n.ts`, và đó là cách file này sinh ra để dùng (xem chú thích
   * đầu file): khoá tiếng Anh KHÔNG đổi nên `BangChonMau.tsx` không phải đụng tới — nó đang là
   * đất của mũi khác — và phép thử D của `check:cut:lut` (soi câu tiếng Anh trong TSX, soi
   * «CHƯA áp màu» trong `i18n.ts`) vẫn xanh trên chính hai file nó soi.
   *
   * Ô MẪU KHÔNG BỊ XOÁ và câu này KHÔNG BỊ XOÁ: lớp xem thử là XẤP XỈ (GPU float, một vòng
   * YCbCr↔RGB, `gblur` FIR thay IIR), còn ô mẫu đi qua CHÍNH ffmpeg. Vế «đâu là sự thật cuối»
   * vẫn cần một câu trả lời, chỉ là câu trả lời đổi giọng.
   */
  'The player above previews this colour only roughly. These two swatches are the real colour of the exported file.':
    'Khung xem lớn nay có xem thử màu (xấp xỉ). Hai ô này mới là màu thật của file xuất ra.',
  'files queued': 'file trong hàng',
  'About export': 'Về việc xuất file',
  'Why re-encode': 'Vì sao phải nén lại',
  'Re-encoding decodes and re-compresses every frame. It is slower and can reduce quality, but is required for exact cuts and content burned into the picture.': 'Nén lại là giải mã rồi nén lại từng khung hình. Chậm hơn và có thể giảm chất lượng, nhưng bắt buộc khi cắt chính xác từng khung hoặc có nội dung đốt lên hình.',
  'Render estimate': 'Ước lượng thời gian render',
  'Based on 4K reference footage. The first completed run replaces this estimate with a number measured on this machine.': 'Ước theo footage 4K tham chiếu. Lượt render đầu tiên xong sẽ thay bằng con số đo trên chính máy này.',
  'Based on this machine\'s last run: about {speed}x realtime.': 'Theo lượt gần nhất trên máy này: khoảng {speed}× thời gian thực.',
  'Write {count} file(s) into {folder}': 'Ghi {count} file vào {folder}',
  'Type a valid number for both Music In and Out.': 'Nhập số hợp lệ cho cả Nhạc vào và Nhạc ra.',
  'Music In must be smaller than Out, inside the {seconds}s track.': 'Nhạc vào phải nhỏ hơn Nhạc ra, trong bài dài {seconds}s.',
  'Custom duration must be between 3 and 3600 seconds.': 'Độ dài tuỳ ý phải từ 3 đến 3600 giây.',
  'Music range': 'Đoạn nhạc',
  'About subtitles': 'Về phụ đề',
  '{count} file(s) changed since — write just those again': '{count} file đã đổi từ lần cắt trước — chỉ ghi lại đúng những file đó',
  '{count} output file(s) have changed since the last render. Render again writes only those — the other files stay as they are.': '{count} file ra đã đổi kể từ lần render trước. Render lại chỉ ghi đúng những file đó — các file còn lại giữ nguyên.',
  'This is the only step that writes files. Check the list, press CONFIRM_LIST, and it writes {count} file(s) into {folder}; the source files are not changed.': 'Đây là bước duy nhất ghi file ra đĩa. Soát danh sách, bấm Xác nhận danh sách, app sẽ ghi {count} file vào {folder}; file gốc không bị đụng tới.',
  '{clips} kept clip(s) will produce {files} output file(s). Merge groups produce one file; section headers and source bars are never exported.': '{clips} clip đang giữ sẽ cho ra {files} file. Mỗi nhóm gộp ra một file; tiêu đề mục và thanh nguồn không bao giờ được xuất.',
  '{clips} clips · {files} files': '{clips} clip · {files} file',
  'Reorder merge group': 'Sắp lại thứ tự nhóm gộp',
  'Default': 'Mặc định',
  // ── Shooting log: configurable schema ─────────────────────────────────────────────────────
  'Start': 'Bắt đầu',
  'End': 'Kết thúc',
  'Part': 'Bước',
  'Product': 'Sản phẩm',
  'Required column(s) not found: {roles}': 'Không tìm thấy cột bắt buộc: {roles}',
  'The header on row {row} has no column for them, and no fallback position is set.': 'Hàng tiêu đề {row} không có cột nào cho vai này, và chưa đặt vị trí rơi về.',
  'No header row was recognised in the first {count} rows, and no fallback position is set.': 'Không nhận ra hàng tiêu đề trong {count} hàng đầu, và chưa đặt vị trí rơi về.',
  'Change the log layout in Config Hub, or add a header row to the file.': 'Đổi bố cục nhật ký trong Trung tâm cấu hình, hoặc thêm hàng tiêu đề vào file.',
  'Columns {start} and {end} are both empty': 'Cột {start} và {end} đều trống',
  'Column {col} is not a readable timecode: "{value}"': 'Cột {col} không phải timecode đọc được: "{value}"',
  'Column {col} is empty.': 'Cột {col} đang trống.',
  'Will use column {col} ("{part}") as the name instead.': 'Sẽ dùng cột {col} ("{part}") làm tên thay thế.',
  'The CSV has no valid data rows from row {row} onwards.': 'File CSV không có dòng dữ liệu hợp lệ nào từ dòng {row} trở đi.',
  'Check that columns {start} and {end} contain timecodes.': 'Kiểm tra cột {start} và {end} có chứa timecode không.',
  'Check columns {start} and {end} on this row.': 'Kiểm tra cột {start} và {end} ở dòng này.',
  'Column {col} contains characters the filesystem rejects, usually ":" and "/". A slash is the folder separator on macOS, so it would break the write entirely.': 'Cột {col} chứa ký tự hệ thống file không chấp nhận, thường là ":" và "/". Dấu gạch chéo là dấu phân cách thư mục trên macOS nên sẽ làm hỏng hoàn toàn việc ghi file.',
  'Nothing importable in this text. Data must start at row {row}, with a timecode in columns {start} and {end}.': 'Không có gì nhập được trong văn bản này. Dữ liệu phải bắt đầu từ hàng {row}, với timecode ở cột {start} và {end}.',
  'not used': 'không dùng',
  'Columns from row {row}: {mapping}': 'Cột từ hàng {row}: {mapping}',
  'No header row recognised - columns by position: {mapping}': 'Không nhận ra hàng tiêu đề — cột theo vị trí: {mapping}',
  '{roles} matched by position, not by a header - check the preview table before applying.': '{roles} khớp theo vị trí, không theo tiêu đề — soát bảng xem trước rồi hãy áp dụng.',
  'Change in Config Hub': 'Đổi trong Trung tâm cấu hình',
  'Import shooting log': 'Nhập nhật ký quay',
  'Clear log': 'Xoá nhật ký',
  'Detected clips ({count})': 'Clip nhận ra ({count})',
  'Apply ({count})': 'Áp dụng ({count})',
  'Preset': 'Preset',
  'Custom': 'Tuỳ chỉnh',
  'e.g. Studio log 2026': 'vd. Log studio 2026',
  'Save as preset…': 'Lưu thành preset…',
  'Delete preset': 'Xoá preset',
  'Header row': 'Hàng tiêu đề',
  'First data row': 'Hàng dữ liệu đầu',
  'none': 'không có',
  'Delimiter': 'Dấu ngăn cột',
  'Comma': 'Dấu phẩy',
  'Semicolon': 'Chấm phẩy',
  'Tab': 'Tab',
  'Columns': 'Cột',
  'Detect from file…': 'Dò từ file…',
  'Header found on row {row}; data from row {data}.': 'Thấy tiêu đề ở hàng {row}; dữ liệu từ hàng {data}.',
  'No header row recognised in the first {count} rows - roles fall back to their positions.': 'Không nhận ra hàng tiêu đề trong {count} hàng đầu — các vai rơi về vị trí.',
  'Column {letter}': 'Cột {letter}',
  // ── Template cột log THEO THỨ TỰ (lệnh Đại ca 04/09: «tôi muốn CHỦ ĐỘNG set-up template») ──
  'Add column': 'Thêm cột',
  'Remove column': 'Xoá cột',
  'Header text': 'Tiêu đề',
  'Header text for {column}': 'Tiêu đề của {column}',
  'Your file: {mapping}': 'File của bạn: {mapping}',
  'Save a template file…': 'Tải file mẫu…',
  'Template file saved: {path}': 'Đã lưu file mẫu: {path}',
  'No header row recognised in {name} - the column list is unchanged.': 'Không nhận ra hàng tiêu đề trong {name} — danh sách cột giữ nguyên.',
  'Measuring shake': 'Đang đo rung',
  'Fade in {seconds}s - drag to change': 'Fade vào {seconds}s — kéo để đổi',
  'Fade out {seconds}s - drag to change': 'Fade ra {seconds}s — kéo để đổi',
  'Edit clip audio': 'Sửa tiếng clip',
  'the clip audio is faded or its volume is changed - that needs a re-encode': 'tiếng gốc của clip có fade hoặc đổi âm lượng - phải nén lại',
  // ── Fade hình + chuyển cảnh + XLSX + nhãn sân khấu (04/09, lệnh «làm hết transition, XLSX») ──
  'Edit clip video fade': 'Sửa fade hình của clip',
  'Set transition': 'Đặt chuyển cảnh',
  'the picture fades in or out on this clip - that needs a re-encode': 'hình của clip có fade vào/ra - phải nén lại',
  'Whole timeline': 'Toàn timeline',
  'Opening preview…': 'Đang mở xem trước…',
  'About framing': 'Về khung xem',
  'Upload log (.csv, .xlsx)': 'Tải nhật ký (.csv, .xlsx)',
  'XLSX needs the installed app. Save the sheet as CSV first, or paste the rows.': 'Đọc XLSX cần bản cài. Lưu bảng thành CSV trước, hoặc dán các hàng vào ô bên dưới.',
  '{name} has no rows on its first sheet.': '{name} không có hàng nào ở sheet đầu.',
  // ── UX/UI standardisation — inspector & tools ─────────────────────────────────────────────
  // Nhãn câu thường thay định danh kiểu mã (PipelineBar · CutHeaderActions · Timeline)
  'Source': 'Nguồn',
  'Log': 'Nhật ký',
  'Open video': 'Mở video',
  'Deselect all': 'Bỏ chọn',
  'Merge': 'Gộp',
  'Merge ({n})': 'Gộp ({n})',
  'Merge all sources ({n})': 'Gộp tất cả nguồn ({n})',
  'Unmerge': 'Gỡ gộp',
  'Moved': 'Đã dời',
  'No clip': 'Không có clip',
  'Remove watermark': 'Xoá watermark',
  'Build reel': 'Dựng reel',
  'Build reel again': 'Dựng reel lại',
  'Magnet on: clips sit in one gapless line - moving or deleting one closes the gap behind it.': 'Nam châm bật: clip xếp liền một hàng — dời hay xoá một clip là khe phía sau tự khép.',
  'Magnet off: clips stay exactly where you drop them, gaps allowed.': 'Nam châm tắt: clip nằm đúng chỗ thả, được phép có khe trống.',
  'Snap on: edges jump to the playhead, the start or another clip while you drag.': 'Bắt dính bật: mép clip nhảy vào đầu phát, điểm đầu hoặc clip khác khi kéo.',
  'Snap off: nothing jumps - everything lands exactly where you let go.': 'Bắt dính tắt: không gì nhảy — thả đâu nằm đó.',
  'Linkage on: overlays and audio sitting on a clip move with it.': 'Liên kết bật: lớp phủ và âm thanh nằm trên clip đi theo clip.',
  'Linkage off: overlays and audio stay put when the clip under them moves.': 'Liên kết tắt: lớp phủ và âm thanh đứng yên khi clip bên dưới dời đi.',
  // Bảng thuộc tính clip
  'Name': 'Tên',
  'About this clip': 'Về clip này',
  'Rename, keep or skip, and tune the sound, colour and picture of this one clip. Cutting, moving and trimming happen on the timeline.': 'Đổi tên, giữ hay bỏ, và chỉnh tiếng, màu, hình của đúng clip này. Cắt, dời, trim làm trên timeline.',
  'Light': 'Nhẹ',
  'Strong': 'Mạnh',
  'Mute': 'Tắt tiếng',
  'Volume': 'Âm lượng',
  'Fade in': 'Fade vào',
  'Fade out': 'Fade ra',
  'Fades and volume act on the clip\'s own sound; music underneath has its own handles on the timeline.': 'Fade và âm lượng tác động lên tiếng gốc của clip; nhạc nền có tay nắm riêng trên timeline.',
  /* Mũi TÁCH-THẬT (05/09): tách tiếng nay TRÍCH RA một file tiếng riêng, nhẹ, để khung xem thử
     phát — nên nó có một lượt chạy nền, và một lượt chạy nền phải nói được nó đang làm gì. */
  'Detaching audio...': 'Đang tách tiếng...',
  'Pulling this clip\'s sound out into its own light audio file, so the preview does not have to seek inside the video.': 'Đang trích tiếng của clip ra một file tiếng riêng, nhẹ, để khung xem thử khỏi phải tua trong file video.',
  'Stop detaching the audio of this track': 'Dừng lượt tách tiếng của dải này',
  'Detach audio again': 'Tách lại tiếng',
  'Try detaching the audio of this track again': 'Thử tách tiếng dải này lần nữa',
  'You stopped the detach, so this track still plays from the video file.': 'Bạn đã dừng lượt tách nên dải này vẫn phát từ file video.',
  'The audio could not be pulled out, so this track still plays from the video file: {loi}': 'Không trích được tiếng ra nên dải này vẫn phát từ file video: {loi}',
  'Lift the clip\'s own sound onto the audio lane as its own track; the clip itself goes mute.': 'Đưa tiếng gốc của clip xuống làn âm thanh thành một track riêng; clip tắt tiếng.',
  'Picture': 'Hình',
  'No crop - a thin black edge can show where the camera jolts hardest.': 'Không cắt mép — có thể lộ viền đen mảnh ở chỗ máy giật mạnh nhất.',
  'Zoomed in {percent}%, so that much of every edge is cropped away.': 'Phóng vào {percent}%, nên mỗi mép mất đúng chừng ấy.',
  // Lớp phủ
  'Content': 'Nội dung',
  'Position & size': 'Vị trí & kích thước',
  'Drag the overlay on the picture, or type where its centre sits as a percentage of the frame.': 'Kéo lớp phủ trên hình, hoặc gõ vị trí tâm theo phần trăm khung.',
  'X (%)': 'X (%)',
  'Y (%)': 'Y (%)',
  // Dự án
  'sources': 'nguồn',
  // Phụ đề
  'MISSING': 'THIẾU',
  'Listen': 'Nghe',
  'Lines': 'Dòng',
  'Nothing transcribed yet': 'Chưa nghe ra chữ',
  /* ── HM-FC-20 · bảng phụ đề: nhập `.srt`/`.ass` có sẵn + dán lời thành dòng (`core/kichBanPhuDe.ts`).
     Hai nhãn bước ⌘Z («Import subtitles», «Paste script as subtitles») là nhãn lịch sử — gọi literal. */
  'Import .srt / .ass': 'Nhập .srt / .ass',
  'Paste words': 'Dán lời',
  'Times in the file count from the start of this clip, like Save .srt. A file timed to the whole source video is moved to this clip.': 'Mốc giờ trong file tính từ đầu clip này, giống «Lưu .srt». File canh giờ theo cả video nguồn thì được dời về đúng clip này.',
  'Only .srt, .ass and .ssa files can be imported.': 'Chỉ nhập được file .srt, .ass và .ssa.',
  'Every line in {name} falls outside this clip.': 'Mọi dòng trong {name} đều nằm ngoài clip này.',
  'No subtitle lines found in {name}.': 'Không thấy dòng phụ đề nào trong {name}.',
  'Import subtitles': 'Nhập phụ đề',
  'Imported {n} lines from {name}.': 'Đã nhập {n} dòng từ {name}.',
  'Replaced the {n} earlier lines.': 'Thay {n} dòng cũ.',
  'Its times follow the source video, so they were moved to this clip.': 'Mốc giờ của file tính theo video nguồn nên đã dời về clip này.',
  '{n} lines fall outside this clip and were left out.': '{n} dòng nằm ngoài clip này nên không nhập.',
  'Read as Windows-1258, not UTF-8.': 'Đọc theo bảng mã Windows-1258, không phải UTF-8.',
  'Paste script as subtitles': 'Dán lời thành phụ đề',
  'Added {n} lines.': 'Đã thêm {n} dòng.',
  'Replaced {n} earlier lines in that stretch.': 'Thay {n} dòng cũ trong quãng ấy.',
  'Words to turn into subtitle lines': 'Lời cần biến thành dòng phụ đề',
  'Paste the vows or the lyrics here. Each sentence becomes a line.': 'Dán lời thề, lời bài hát vào đây. Mỗi câu thành một dòng.',
  'Reading pace': 'Nhịp đọc',
  '{n} chars/s': '{n} ký tự/giây',
  '{n} lines · {dai} long · from {moc}': '{n} dòng · dài {dai} · từ {moc}',
  'Each sentence becomes a line of at most {k} characters, shown for its reading time.': 'Mỗi câu thành một dòng tối đa {k} ký tự, hiện đủ lâu để đọc kịp.',
  'The playhead is outside this clip, so the lines start at its beginning.': 'Đầu phát nằm ngoài clip này nên các dòng bắt đầu từ đầu clip.',
  'Only {dai} of the clip is left, so the lines are paced faster to fit.': 'Clip chỉ còn {dai} nên các dòng được đọc nhanh hơn cho vừa.',
  '{n} earlier lines in that stretch will be replaced.': 'Sẽ thay {n} dòng cũ trong quãng ấy.',
  'Only {dai} of the clip is left: too short for these words. Move the playhead earlier or paste fewer words.': 'Clip chỉ còn {dai}: quá ngắn cho chừng này lời. Lùi đầu phát lên sớm hơn hoặc dán ít lời hơn.',
  'Make subtitle lines': 'Tạo dòng phụ đề',
  /* ── HM-FC-18 · phụ đề nổi theo từng từ (`core/phuDeTheoTu.ts`): công tắc ghi mốc từ ở nhóm Phụ đề,
     ô «Cách chữ hiện» đầu khối Kiểu chữ. */
  'Word timing': 'Mốc từng từ',
  'Records when each word is spoken, for subtitles that follow the speech word by word. Listening takes up to about a fifth longer.':
    'Ghi thời điểm nói từng từ để phụ đề chạy theo lời. Nghe lâu hơn, tối đa chừng một phần năm.',
  'Words appear': 'Cách chữ hiện',
  'Whole line': 'Cả dòng',
  'Highlight as spoken': 'Tô màu dần',
  'Reveal word by word': 'Hiện dần',
  'Spoken color': 'Màu đã nói',
  '{n} of {m} lines have word timing.': '{n}/{m} dòng có mốc từng từ.',
  'Lines without word timing move evenly by letter count. Listen again with word timing to follow the speech.':
    'Dòng chưa có mốc từng từ thì chữ chạy đều theo số ký tự. Nghe lại kèm mốc từng từ để khớp tiếng.',
  'Listen again with word timing': 'Nghe lại kèm mốc từng từ',
  // Chặn ảo giác (04/09) — khoá xuất từ `phuDeService.ts` (`THONG_BAO_*`), inspector gọi `t(kq.thongBao, { n })`.
  'No speech was found in this clip.': 'Không thấy lời nói trong clip.',
  'Dropped {n} line(s) that looked like hallucinated text.': 'Đã bỏ {n} dòng nghi là ảo giác.',
  'Dropped {n} line(s) outside the detected speech.': 'Đã bỏ {n} dòng nằm ngoài vùng có tiếng nói.',
  'Install the listener in the Config Hub first.': 'Cài model nghe trong Trung tâm cấu hình trước.',
  'Model {name} ({size}) is not installed yet.': 'Chưa cài model {name} ({size}).',
  'Fonts checked for Vietnamese accents on this Mac. libass falls back silently to another font if it cannot find the one it is asked for, and the words then come out a different size.': 'Font đã soát dấu tiếng Việt trên máy này. libass không thấy font thì lặng lẽ rơi về font khác, và chữ ra khác cỡ.',
  'Shadow depth': 'Độ sâu bóng',
  'Background box': 'Hộp nền',
  'Box color': 'Màu hộp',
  'Box opacity': 'Độ đục hộp',
  'Bottom': 'Dưới',
  'Middle': 'Giữa',
  'Top': 'Trên',
  'Vertical margin': 'Lề dọc',
  'Side margin': 'Lề ngang',
  'Use project default': 'Dùng mặc định dự án',
  // Lớp phủ — khuôn 04/09 chiều (cùng giải phẫu bảng Clip)
  'About this overlay': 'Về lớp phủ này',
  'What it says, how the letters look, where it sits and when it shows. Drag and resize it on the picture; move it in time on the overlay lane.': 'Nó nói gì, chữ trông ra sao, nằm ở đâu và hiện lúc nào. Kéo và đổi cỡ ngay trên hình; dời theo thời gian trên làn lớp phủ.',
  'Timing': 'Thời gian',
  'Effects': 'Hiệu ứng',
  'Start (s)': 'Vào (giây)',
  'End (s)': 'Ra (giây)',
  'Shown from the first second to the second one, on the project timeline. Drag the pill on the overlay lane to do the same by eye.': 'Hiện từ giây đầu tới giây sau, tính trên timeline dự án. Kéo viên trên làn lớp phủ để làm cùng việc bằng mắt.',
  // Bảng Nhạc (04/09 chiều) — dời tắt tiếng / âm lượng / fade từ dải nhạc lên cột phải
  'Detached audio': 'Tiếng tách ra',
  'About this track': 'Về track này',
  'Mute, volume and fades of this one track, and which part of the file plays. Moving, trimming and the two fade handles stay on the timeline.': 'Tắt tiếng, âm lượng, fade của đúng track này, và phần nào của file được phát. Dời, tỉa và hai tay nắm fade vẫn ở trên timeline.',
  'A muted track is neither previewed nor mixed into the export. Fades are measured from each end of the track.': 'Track tắt tiếng không được xem trước và không trộn vào file xuất. Fade tính từ mỗi đầu của track.',
  'Start and end are seconds on the project timeline. Skip is how far into the audio file playback begins - the same thing as trimming the left edge on the timeline.': 'Vào và ra là giây trên timeline dự án. Cắt vào file là phát bắt đầu từ giây thứ mấy của file — đúng việc tỉa mép trái trên timeline làm.',
  'Skip into file (s)': 'Cắt vào file (giây)',
  'The file is {length} long.': 'File dài {length}.',
  'Replace music': 'Thay nhạc',
  'Pick another audio file. Position, length and fades are kept; playback starts from the top of the new file.': 'Chọn file âm thanh khác. Vị trí, độ dài và fade giữ nguyên; phát từ đầu file mới.',
  'Opening…': 'Đang mở…',
  'Could not read the length of {name}. Kept the old length - drag the right edge to fix it.': 'Không đọc được độ dài của {name}. Giữ độ dài cũ — kéo mép phải để sửa.',
  // Xoá watermark — «không thấy gì» là chip, không phải hàng (04/09 chiều)
  'No region found - press Draw': 'Chưa thấy vùng — bấm Vẽ',
  // Khe Highlight
  'on track': 'trên track',
  'Build settings': 'Tham số dựng',
  'The same settings as the Config Hub; changes apply to the next build and are remembered on this Mac.': 'Cùng bộ số với Trung tâm cấu hình; đổi là lượt dựng kế ăn ngay, và máy này nhớ.',
  'Target length': 'Độ dài đích',
  'BPM by hand': 'BPM gõ tay',
  '0 lets the app detect the beat. Type a number when the detector gets a rubato or tempo-change track wrong.': '0 là để máy dò nhịp. Gõ số khi máy đoán sai bài rubato hay đổi tempo.',
  'Beat offset (s)': 'Lệch pha (s)',
  // Khe Watermark
  'Applies to the next scan and clean; remembered on this Mac': 'Áp cho lượt dò và làm sạch kế; máy này nhớ',
  'The same settings as the Config Hub. Strength is how hard the patch is blended; padding and feather widen and soften its edge.': 'Cùng bộ số với Trung tâm cấu hình. Độ mạnh là mức hoà miếng vá; đệm và nhoè nới rộng và làm mềm mép.',
  'Clean settings': 'Tham số làm sạch',
  'Method': 'Cách xoá',
  'Padding (px)': 'Đệm (px)',
  'Feather (px)': 'Nhoè (px)',
  'Keep audio': 'Giữ tiếng',
  'Off writes a silent clip': 'Tắt là bản sạch câm',
  'Advanced · sensitivity {sensitivity} · {frames} frames': 'Nâng cao · độ nhạy {sensitivity} · {frames} khung',
  'Sensitivity': 'Độ nhạy',
  'Clean': 'Làm sạch',
  'Clean ({count})': 'Làm sạch ({count})',
  'Clean makes a preview copy of each clip inside the app and swaps it into the timeline - watch it in the preview and keep cutting. Undo restores the original; nothing is written to your folders until Start render.': 'Làm sạch tạo một bản xem trước trong app và thay vào timeline — xem ngay trên khung, cắt tiếp. Hoàn tác trả lại bản gốc; chưa gì ghi vào thư mục của bạn cho tới khi Bắt đầu render.',
  'Advanced settings: sensitivity {sensitivity}, padding {padding}px, strength {strength}, feather {feather}px, quality {quality}. Change them in the sidebar or the Config Hub.': 'Tham số nâng cao: độ nhạy {sensitivity}, đệm {padding}px, độ mạnh {strength}, nhoè {feather}px, chất lượng {quality}. Đổi ở cột phải hoặc Trung tâm cấu hình.',
  'Fade from black': 'Hiện dần từ đen',
  'Fade to black': 'Mờ dần về đen',
  'Transition to next clip': 'Chuyển cảnh sang clip kế',
  'Blends the end of this clip into the next clip of the same merge group; the join gets that many seconds shorter.': 'Hoà đuôi clip này vào clip kế trong cùng nhóm gộp; mối nối ngắn đi đúng chừng ấy giây.',
  'Last clip of its group — nothing to blend into.': 'Clip cuối nhóm — không có clip kế để hoà.',
  'Transition length': 'Độ dài chuyển cảnh',
  'None': 'Không',
  'Crossfade': 'Hoà tan',
  'Dissolve': 'Tan chậm',
  'Fade through black': 'Chìm qua đen',

  /* ── FC-2 mũi B7 · B-roll (11/09) ──────────────────────────────────────────────────────────
     «B-roll» GIỮ NGUYÊN, không dịch thành «cảnh phụ»: đó là từ nghề mà mọi bàn dựng tiếng Việt
     đang dùng, và dịch nó ra là bắt người dựng học lại một cái tên họ đã biết. Cùng lẽ với
     «LUT», «fade», «preset» ở các mảnh khác.
     `Clip size` KHAI Ở ĐÂY chứ không sửa `Image size`: hai nhãn cùng một slider nhưng khác họ,
     và sửa khoá cũ là đổi chữ của cả overlay ảnh. */
  '+ B-roll': '+ B-roll',
  'B-roll': 'B-roll',
  'B-roll {n}': 'B-roll {n}',
  'Clip size': 'Cỡ đoạn',
  'Start in file (s)': 'Đọc từ giây',
  'Which second of the B-roll file the clip plays from. The two boxes above place it on the timeline.': 'Đoạn phát từ giây thứ mấy trong file B-roll. Hai ô trên đặt nó ở đâu trên thước.',
  'Could not open the video picker: {error}': 'Không mở được hộp chọn video: {error}',

  /* ── Nợ 3 · Xem thử chuyển cảnh (11/09 tối) ────────────────────────────────────────────────
     Câu này là một LỜI THÚ NHẬN có chủ đích, không phải một cảnh báo lỗi: bốn kiểu còn lại đòi
     hình của mảnh kế, thứ khung xem chưa có. Vẽ sai còn tệ hơn không vẽ; im lặng cũng vậy. */
  '{kind} is not previewed yet - the exported file does blend it.': 'Chưa xem thử được {kind} — file xuất ra vẫn hoà đúng.',

  /* ── FC-2 mũi B2–B5 · Hàng trên thước (11/09) ──────────────────────────────────────────────
     «Hàng» chứ không «track»: trong app này chữ track đã bị dùng cho ba thứ khác nhau trong mã
     tiếng Anh (`MusicTrack`, `mainTrackMagnet`, `data-lane`), và bản tiếng Việt không cần thừa
     hưởng mớ ấy. Người dựng nhìn thấy các HÀNG xếp chồng nhau — đó là từ đúng. */
  'Rows on this lane': 'Các hàng của làn này',
  'Row name': 'Tên hàng',
  'Add a row': 'Thêm một hàng',
  'Lock row': 'Khoá hàng',
  'Unlock row': 'Mở khoá hàng',
  'Move row up': 'Đưa hàng lên',
  'Move row down': 'Đưa hàng xuống',
  'Delete row': 'Xoá hàng',
  'Hide row': 'Ẩn hàng',
  'Show row': 'Hiện hàng',
  'Mute row': 'Tắt tiếng hàng',
  'Unmute row': 'Bật tiếng hàng',
  'The last row of a lane cannot be deleted.': 'Không xoá được hàng cuối cùng của một làn.',
  // Hai câu này giải thích vì sao nút ▲▼ bị TẮT: hàng chỉ dời được trong khối cùng họ (12/09).
  'This row is already at the top of its lane.': 'Hàng này đã ở trên cùng của làn rồi.',
  'This row is already at the bottom of its lane.': 'Hàng này đã ở dưới cùng của làn rồi.',
  'Row': 'Hàng',
  /* «Locked» KHÔNG có trong từ điển GỐC (đã grep cả `i18n.ts` lẫn mọi mảnh) — khai ở đây là an
     toàn. Nếu một ngày nó xuất hiện ở từ điển gốc thì dòng này THẮNG và sẽ đổi chữ của cả app:
     đúng cái bẫy `Feather` đã gây ra hôm 11/09 với thanh hoà biên của Retouch. */
  'Locked': 'Đã khoá',
  'Hidden': 'Đang ẩn',
  'Muted': 'Đang tắt tiếng',
  'Overlay {n}': 'Lớp phủ {n}',
  'Audio {n}': 'Tiếng {n}',

  /* ── FC-2 mũi B8/B9 · Đường cong tham số (11/09) ───────────────────────────────────────────
     «Mốc» chứ không «keyframe»: trong app này chữ keyframe đã là khung I của bộ nén, và mượn lại
     nó cho một nghĩa thứ hai là dựng sẵn một chỗ để người sửa đọc nhầm (xem core/duongCong.ts).
     Chuỗi NGUỒN vẫn viết «keyframe» vì đó là từ người dùng tiếng Anh quen; tiếng Việt thì không
     có sẵn thói quen ấy, nên «mốc» vừa đúng vừa ngắn. */
  'Motion': 'Chuyển động',
  'Static': 'Tĩnh',
  'Keyframe': 'Mốc chuyển động',
  'Add keyframe': 'Đặt mốc tại đầu phát',
  'Remove keyframe': 'Gỡ mốc ở đây',

  /* ── FC-4 · Lớp hiệu chỉnh (11/09) ─────────────────────────────────────────────────────── */
  '+ Adjustment': '+ Lớp hiệu chỉnh',
  /* FC-4 · lớp hiệu chỉnh, mở nốt năm núm và LUT (11/09) */
  'More colour controls': 'Thêm núm màu',
  'Colour LUT': 'LUT màu',
  'LUT strength': 'Độ mạnh LUT',

  /* FC-4 nửa hai · Mặt nạ clip (11/09).
     NĂM KHOÁ KHÔNG KHAI Ở ĐÂY vì từ điển GỐC đã có chúng, và mảnh THẮNG khoá cùng tên: `Split` ·
     `Feather` · `Position X` · `Position Y` · `Strength`. Khai lại là đổi chữ của cả app —
     `Feather` chẳng hạn đang là «Độ loe mép» của thanh hoà biên bên Retouch, và một dòng thừa ở
     đây đã làm `check:retouch` đỏ hai phép trước khi kịp phát hiện. */
  Mask: 'Mặt nạ',
  'Keeps only the part of the picture inside the shape; the rest goes black. Captions and logos stay on top of it.':
    'Chỉ giữ phần hình NẰM TRONG hình vẽ; phần còn lại thành đen. Chữ và logo vẫn nằm TRÊN mặt nạ.',
  Ellipse: 'Elip',
  Rectangle: 'Chữ nhật',
  Rounded: 'Bo góc',
  Corner: 'Độ bo',
  Invert: 'Đảo',
  'Keeps what is OUTSIDE the shape instead, and blacks out the inside.':
    'Giữ phần NGOÀI hình thay vì phần trong, và bôi đen phần trong.',
  'Clip mask': 'Mặt nạ clip',

  /* FC-3 · tay cầm chuyển cảnh tại mối nối (11/09) */
  'Transition at this join': 'Chuyển cảnh ở mối nối này',
  'Transition {sec} — drag to change how long it is, double-click to remove it.':
    'Chuyển cảnh {sec} — kéo để đổi độ dài, bấm đôi để gỡ.',
  'No transition at this join — click to blend the two clips.':
    'Mối nối này chưa có chuyển cảnh — bấm để trộn hai clip.',
  /* Nhãn lịch sử (⌘Z) — `check:i18n` soi cả nhóm này. */
  'Duplicate adjustment layer': 'Nhân bản lớp hiệu chỉnh',
  Adjustment: 'Lớp hiệu chỉnh',
  'Adjustment layer': 'Lớp hiệu chỉnh',
  'Adjustment layer "{name}"': 'Lớp hiệu chỉnh «{name}»',
  'Duplicate this layer': 'Nhân bản lớp này',
  'Delete this layer': 'Xoá lớp này',
  'About this layer': 'Về lớp này',
  'It tints every clip it covers on the timeline, under any caption or logo. It carries no picture of its own, so there is nothing to drag on the preview - move it on the overlay lane.':
    'Lớp nhuộm MỌI clip mà nó phủ trên thước, nằm DƯỚI chữ và logo. Nó không mang hình riêng, nên không có gì để kéo trên khung xem — dời nó trên làn Lớp phủ.',
  'Strength of the whole layer. At 0 the layer does nothing at all - the clip is exported exactly as it would be without it.':
    'Độ mạnh của cả lớp. Ở 0 lớp KHÔNG làm gì cả — clip xuất ra đúng như khi chưa có lớp nào.',
  'Layer on': 'Bật lớp',
  'Off keeps the layer and its settings but leaves it out of the picture and out of the exported file.':
    'Tắt thì lớp và mọi thiết lập của nó vẫn còn, chỉ không vào hình và không vào file xuất ra.',
  /* Bốn núm của lớp hiệu chỉnh dùng CHUNG khoá với bốn núm cùng tên của clip (khai ở nhóm màu
     phía dưới) — cùng một chữ trên màn thì một khoá, không hai. */
  'Fade through white': 'Chìm qua trắng',
  'Wipe left': 'Gạt sang trái',
  'Wipe right': 'Gạt sang phải',
  'Slide left': 'Trượt sang trái',
  'Slide right': 'Trượt sang phải',
  // ── Vỏ Fast Cut (mũi VỎ 04/09): tay cầm kéo dãn dùng chung `ResizeGrip` ─────────────────────
  'Drag to resize the sidebar — double-click to reset': 'Kéo để đổi cỡ cột phải — nhấp đúp về mặc định',
  'Drag to resize the timeline — double-click to reset': 'Kéo để đổi cỡ timeline — nhấp đúp về mặc định',
  // ── Xoá watermark: thanh cùng khuôn Highlight (04/09, lệnh «design lại giống Build highlight») ──
  'Scan the selected clips again. Boxes you have drawn by hand are replaced by what the scan finds.': 'Dò lại các clip đang chọn. Hộp bạn vẽ tay sẽ bị thay bằng kết quả máy dò.',
  'Padding, feather, audio and scan settings': 'Đệm, nhoè, âm thanh và tham số dò',
  '{n} region(s)': '{n} vùng',
  'No region yet': 'Chưa có vùng',
  // ── Chỉnh màu cơ bản chín núm (mũi MÀU 04/09, lệnh «chỉnh màu giống CapCut») ────────────────
  '{n} adjusted': '{n} núm đã chỉnh',
  'Reset colour': 'Đặt lại màu',
  'Saturation': 'Bão hoà',
  'Vibrance': 'Rực',
  'Sharpen': 'Nét',
  'This build cannot draw the colour swatch. The colour is still applied when the clip is written.': 'Bản này không dựng được ô mẫu màu. Màu vẫn được nung khi ghi clip ra file.',
  // ── Mịn da hai núm (mũi DA 04/09, lệnh «chỉnh beauty da cho người … TỰ NHIÊN như CapCut») ──
  'Smooth skin': 'Mịn da',
  'Even skin tone': 'Đều màu da',
  'Reset skin': 'Đặt lại da',
  'Only the pixels this layer reads as skin are touched: hair, eyes, lips and the background keep every bit of the original. It runs before the colour and LUT of this layer.': 'Chỉ những điểm ảnh mà lớp này đọc ra là da mới bị đụng tới: tóc, mắt, môi và nền giữ nguyên từng bit của bản gốc. Bước này chạy trước màu và LUT của chính lớp.',
  'Only the pixels this clip reads as skin are touched: hair, eyes, lips and the background keep every bit of the original. Skin is found from its own colour, so this runs before any colour grading.': 'Chỉ những điểm ảnh mà clip này đọc ra là da mới bị đụng tới: tóc, mắt, môi và nền giữ nguyên từng bit của bản gốc. Da được tìm theo chính màu của nó, nên bước này chạy trước mọi phép chỉnh màu.',

  // ── THỨ TỰ CHỒNG LỚP OVERLAY (05/09, lỗi 2.4 của Đại ca: «vị trí trên timeline KHÔNG được
  //    ngầm quyết định z-order») — bốn câu trên thẻ overlay của lane Timeline.
  'Layer {index} of {total} - {place}': 'Lớp {index}/{total} — {place}',
  'top of the stack': 'trên cùng',
  'lower down': 'ở dưới',
  'Drag up or down to change which layer is on top': 'Kéo lên hoặc xuống để đổi lớp nào nằm trên',
  // Nhãn LỊCH SỬ của `doiThuTuOverlay` — đứng cạnh «Move overlay»/«Trim overlay» trong bảng UNDO.
  'Reorder overlay': 'Sắp lại thứ tự lớp phủ',
  /* Nhãn LỊCH SỬ của FC-2 (11/09) — chuỗi nguồn tiếng Anh giữ chữ «keyframe»/«track» vì đó là từ
     người dùng tiếng Anh quen; bản Việt dùng «mốc» và «hàng» như mọi chỗ khác của mũi này. */
  'Set keyframe': 'Đặt mốc',
  'Delete keyframe': 'Gỡ mốc',
  // HM-FC-28: nhãn lịch sử của cú kéo mốc âm lượng trên băng sóng.
  'Move keyframe': 'Dời mốc',
  /* HM-FC-09 — bộ chọn KIỂU CHUYỂN ĐỘNG của một đoạn mốc (nút cạnh nút mốc) + nhãn lịch sử.
     «Steady» chứ không «Linear»: khoá «Linear» đã thuộc Retouch («Tuyến tính»); ở đây người dựng cần
     một chữ nói dáng đi, không phải thuật ngữ toán. «Smooth motion» chứ không «Smooth»: khoá ấy đã là
     «Làm mượt» ở i18n.ts (check:i18n va chạm). */
  'Change easing': 'Đổi kiểu chuyển động',
  'Easing': 'Kiểu chuyển động',
  'Easing for {channel}': 'Kiểu chuyển động của {channel}',
  'Easing: {name}': 'Kiểu chuyển động: {name}',
  'Move the playhead between two keyframes to choose how this part moves.':
    'Đưa đầu phát vào giữa hai mốc để chọn kiểu chuyển động của đoạn ấy.',
  'Steady': 'Đều',
  'Smooth motion': 'Mượt',
  'Ease out': 'Chậm dần',
  'Ease in': 'Nhanh dần',
  'Ease in-out': 'Vào – ra',
  'Pop': 'Nảy',
  'Soft': 'Êm',
  'Hold': 'Giữ',
  'Custom curve': 'Đường tuỳ biến',
  /* HM-FC-10 — nhóm «Chuyển động» của Inspector lớp phủ: preset Vào · Ra · Lặp (ghi mốc vào
     đường cong). Nhãn preset là khoá RIÊNG từng cái («Pop in» chứ không «Pop»: khoá «Pop» đã là «Nảy» của
     bảng kiểu nối; «Fade up» chứ không «Fade in»: khoá ấy là «Fade vào» của tiếng). Tên hướng trượt đọc
     theo CHUYỂN ĐỘNG («trượt lên ra» = bay lên mà ra). */
  'Entrance': 'Vào',
  'Exit': 'Ra',
  'Loop': 'Lặp',
  'Entrance motion': 'Chuyển động vào',
  'Exit motion': 'Chuyển động ra',
  'Loop motion': 'Chuyển động lặp',
  'Motion length': 'Thời lượng',
  'Cycle length': 'Mỗi vòng',
  '{n} loops of {s} s': '{n} vòng, mỗi vòng {s} s',
  'Pick how the layer comes in, goes out and loops. Each pick writes keyframes into the layer, so the diamond next to each slider shows and edits them. Change the layer length, then press Reapply.':
    'Chọn cách lớp đi vào, đi ra và lặp. Mỗi lựa chọn ghi mốc vào lớp — nút mốc cạnh từng thanh hiện và sửa được chúng. Đổi độ dài lớp thì bấm Áp lại.',
  'The layer is now {now} s long; the motion was laid out for {was} s.':
    'Lớp nay dài {now} s; chuyển động vẫn đặt theo {was} s.',
  'Reapply': 'Áp lại',
  'Skipped {channels}: keyframes set by hand win over the motion preset.':
    'Bỏ qua {channels}: mốc đặt tay thắng chuyển động dựng sẵn.',
  'Clear hand keyframes and apply': 'Gỡ mốc tay rồi áp',
  'Apply motion': 'Áp chuyển động',
  'Fade up': 'Hiện dần',
  'Grow in': 'Phóng vào',
  'Shrink in': 'Thu vào',
  'Slide in from below': 'Trượt từ dưới lên',
  'Slide in from above': 'Trượt từ trên xuống',
  'Slide in from the right': 'Trượt từ phải sang',
  'Slide in from the left': 'Trượt từ trái sang',
  'Rise in': 'Trôi lên',
  'Pop in': 'Nảy vào',
  'Bounce in': 'Bật vào',
  'Drop in': 'Rơi vào',
  'Spin in': 'Xoay vào',
  'Fade away': 'Mờ dần',
  'Shrink away': 'Thu nhỏ dần',
  'Grow away': 'Phóng ra',
  'Slide out upward': 'Trượt lên ra',
  'Slide out downward': 'Trượt xuống ra',
  'Slide out to the left': 'Trượt sang trái ra',
  'Slide out to the right': 'Trượt sang phải ra',
  'Rise away': 'Trôi lên tan',
  'Pop out': 'Nảy ra',
  'Bounce out': 'Bật ra',
  'Spin out': 'Xoay ra',
  'Breathe': 'Thở',
  'Pulse': 'Nhịp',
  'Heartbeat': 'Nhịp tim',
  'Float': 'Bồng bềnh',
  'Sway': 'Đung đưa',
  'Wobble': 'Lắc lư',
  /* HM-FC-19 + HM-AI-19 — nhóm «Hộp chữ» của Inspector lớp chữ: kiểu studio dựng sẵn, xuống dòng
     theo hộp, tự co. Ba chữ mẫu `{{…}}` là ô chữ của mẫu dựng (C13) — bản Việt là tên ô người Việt sẽ thấy
     khi «Dùng mẫu»; `{…}` có khoảng trắng nên `fill` không coi là biến. */
  'Text box': 'Hộp chữ',
  'Lines break between words inside a set width, so a long name wraps or shrinks instead of running off the frame. Drag the left or right handle on the picture to change the width.':
    'Chữ xuống dòng giữa các từ trong một bề rộng cố định — tên dài thì xuống dòng hoặc co lại chứ không tràn khung. Kéo tay nắm mép trái hay phải trên khung xem để đổi bề rộng.',
  'Studio style': 'Kiểu có sẵn',
  'Choose a style…': 'Chọn kiểu…',
  'Wrap in a box': 'Xuống dòng theo hộp',
  'Box width': 'Bề rộng hộp',
  'The width is measured on a 720-line frame, like the font size.': 'Bề rộng đo trên khung 720 dòng, như cỡ chữ.',
  'Shrink to fit': 'Tự co cho vừa',
  '1 line': '1 dòng',
  'A word is wider than the box. Widen the box or turn on Shrink to fit.':
    'Có một từ rộng hơn hộp. Nới hộp hoặc bật Tự co cho vừa.',
  'Still wider than the box at the smallest size. Widen the box or allow more lines.':
    'Co tới cỡ nhỏ nhất vẫn rộng hơn hộp. Nới hộp hoặc cho thêm dòng.',
  'Title': 'Tiêu đề',
  'Lower third': 'Dải tên cuối khung',
  'Couple names': 'Tên dâu rể',
  'Wedding date': 'Ngày cưới',
  'Venue': 'Địa điểm',
  '{{Bride name}} & {{Groom name}}': '{{Tên cô dâu}} & {{Tên chú rể}}',
  '{{Wedding date}}': '{{Ngày cưới}}',
  '{{Venue}}': '{{Địa điểm}}',
  'Add track': 'Thêm hàng',
  'Delete track': 'Xoá hàng',
  'Rename track': 'Đổi tên hàng',
  'Reorder track': 'Sắp lại thứ tự hàng',
  /* «Lock track» (nhãn lịch sử) và «Lock row» (nút trong bảng hàng) là HAI khoá cho cùng một
     việc, cố ý: một cái kể chuyện đã xảy ra, một cái bảo sắp làm gì. Bản Việt trùng chữ là
     chuyện của tiếng Việt, không phải lý do để gộp khoá. */
  'Lock track': 'Khoá hàng',
  'Hide track': 'Ẩn hàng',
  'Mute track': 'Tắt tiếng hàng',

  // ── INSPECTOR CLIP + XOÁ WATERMARK (05/09, lỗi 2.6 · 2.7 · 2.8 của Đại ca) ──────────────────
  // 2.7: tiêu đề bảng Clip chính là ô đổi tên — bấm vào là sửa; «Name» riêng không còn.
  'Click to rename': 'Bấm để đổi tên',
  // 2.6: hàng chip của lô xoá watermark gập lại thành «+N» khi quá năm clip.
  'Show all {count} clips in this batch': 'Hiện cả {count} clip của lô',
  'Hide the list': 'Ẩn danh sách',

  /* ── Rà đêm 05/09 (Fast Cut, mã C-xx) ───────────────────────────────────────────────────────── */
  // C-03: gọi đúng nhãn chip mồ côi — `t('No clip')` = «Không có clip» — thay «huy hiệu cam CHƯA GẮN».
  'Added over a gap, so it is not attached to any clip and will not be exported. Drag it onto a clip and click the amber "No clip" chip on it.': 'Đã thêm trên khoảng trống nên chưa gắn vào clip nào và sẽ không được xuất. Kéo nó lên một clip rồi bấm chip cam «Không có clip» trên nó để gắn.',
  // C-04: chữ mặc định rỗng; placeholder của ô Nội dung và chữ mờ trên stage.
  'Enter text': 'Nhập chữ',
  // C-11: ghi chú của kế hoạch xuất (mediaExportService / textRender) — dịch lúc sinh.
  'Caption "{text}"': 'Chú thích "{text}"',
  'Caption': 'Chú thích',
  'Video overlay': 'Lớp phủ video',
  'Music "{title}"': 'Nhạc "{title}"',
  '{item} is not burned in: {reason}': '{item} không được nung: {reason}',
  /* «{item} cannot be burned in yet…» ĐÃ GỠ 11/09 (FC-2 mũi B7): câu ấy là lời từ chối B-roll của
     exporter, và từ hôm nay B-roll nung được thật nên không còn ai đọc nó. Gate `check:i18n`
     khối «mồ côi» bắt được ngay lượt chạy sau — sàn 0, không có ngoại lệ. */
  '{item} is muted, so it is not mixed in.': '{item} đang tắt tiếng nên không được trộn vào.',
  '{item} is not mixed in: {reason}': '{item} không được trộn vào: {reason}',
  '{item} is not attached to any clip, so it is not burned in anywhere. Click the amber "No clip" chip on it.': '{item} chưa gắn vào clip nào nên không được nung vào đâu cả. Bấm chip cam «Không có clip» trên nó để gắn.',
  '{item} does not overlap any exported clip, so it is not burned in anywhere.': '{item} không giao với clip nào được xuất nên không được nung vào đâu cả.',
  '{item} is not attached to any clip, so it is not mixed in anywhere. Click the amber "No clip" chip on it.': '{item} chưa gắn vào clip nào nên không được trộn vào đâu cả. Bấm chip cam «Không có clip» trên nó để gắn.',
  '{item} does not overlap any exported clip, so it is not mixed in anywhere.': '{item} không giao với clip nào được xuất nên không được trộn vào đâu cả.',
  'Caption "{text}" is not burned in: {reason}': 'Chú thích "{text}" không được nung: {reason}',
  'the app does not know where that file is on disk. Add it again with the image or music button on the timeline, so the picker records its path.': 'app không biết file ấy nằm đâu trên đĩa. Thêm lại bằng nút ảnh hoặc nhạc trên timeline để hộp chọn ghi được đường dẫn.',
  // C-11: lý do đổi tên file (core/naming.ts) — lên hàng «đổi tên: …» của hộp Xuất và Nhập nhật ký.
  'Column {name} empty - used column {step}': 'Cột {name} trống - đã dùng cột {step}',
  'This clip has no name - numbered instead': 'Clip này không có tên - đã đánh số thay',
  'Columns {name} and {step} both empty - numbered instead': 'Cột {name} và {step} đều trống - đã đánh số thay',
  'Shortened to fit the {limit}-character Windows path limit - this filename no longer matches the shooting log': 'Đã rút ngắn cho vừa giới hạn đường dẫn Windows {limit} ký tự - tên file này không còn khớp nhật ký quay',
  'Duplicate name - suffix added': 'Trùng tên - đã thêm hậu tố',
  // C-15: bốn cửa nuốt lỗi nay nói một câu lên màn hình (qua loa host `storeNotice`).
  'Colour preview is off for this video - its frames could not be read. The exported file is not affected.': 'Xem thử màu đã tắt cho video này - không đọc được khung hình. File xuất ra không bị ảnh hưởng.',
  'Playback did not start ({reason}). Press PLAY again.': 'Không phát được ({reason}). Bấm PHÁT lại.',
  'Saved keyboard shortcuts could not be read, so the defaults are in use. Open Keyboard shortcuts and press Reset all to clear the broken copy.': 'Không đọc được bộ phím tắt đã lưu nên đang dùng mặc định. Mở Phím tắt rồi bấm «Đặt lại tất cả» để xoá bản hỏng.',
  'Saved Fast Cut settings could not be read, so the defaults are in use. Change any setting once to overwrite the broken copy.': 'Không đọc được thiết lập Fast Cut đã lưu nên đang dùng mặc định. Đổi một thiết lập bất kỳ để ghi đè bản hỏng.',
  // C-16: nhóm «Phím cố định» trong bảng Phím tắt — có thật trong mã nhưng chưa từng được kê.
  'Esc': 'Esc',
  'Deselect the overlay or music you are editing; cancel a drag or trim; leave the blade tool; close a dialog': 'Bỏ chọn lớp phủ / nhạc đang chỉnh; huỷ cú kéo hay trim; thoát dao cắt; đóng hộp thoại',
  'Nudge it 1% of the frame; Shift = 5%': 'Dịch lớp phủ 1% khung; Shift = 5%',
  'Double-click a clip': 'Nhấp đôi một clip',
  'Rename it in place': 'Đổi tên ngay trên thẻ',
  'Double-click an overlay': 'Nhấp đôi một lớp phủ',
  'Open its properties with the text ready to edit': 'Mở thuộc tính, ô chữ sẵn sàng để gõ',
  // C-17: lý do một vai trò bị xám trong menu Cột nhật ký quay.
  '{role} — assigned to column {column}': '{role} — đã gán cho cột {column}',
  // C-19: tooltip nút lùi/tiến 5 s chỉ nói việc của NÚT; phím ở bảng Phím tắt.
  'Back 5 seconds': 'Lùi 5 giây',
  'Forward 5 seconds': 'Tiến 5 giây',
  // C-23: câu giới hạn của engine trình duyệt (engine/web.ts) — chỉ bản web thấy.
  'This build cannot cut video - a browser cannot run FFmpeg over a file this size. You can still check and fix everything here, then press "Export script" to run the cuts on your machine.': 'Bản này không cắt được video - trình duyệt không chạy được FFmpeg trên file cỡ này. Bạn vẫn kiểm và sửa mọi thứ ở đây được, rồi bấm «Xuất script» để chạy các lệnh cắt trên máy mình.',
  // 05/09 (feedback R2 mục 1): tiêu đề inspector Overlay là TÊN ĐỌC ĐƯỢC, bấm sửa tại chỗ (luật 2.7).
  'Image {n}': 'Ảnh {n}',
  'Overlay name': 'Tên lớp phủ',
  /* 05/09 (rà đồng bộ UI sau thay khối): bảng số trim viết CHỮ HOA «VÀO … RA …», trong khi
     CÙNG hai nhãn ấy ở panel Clip là `t('in')`/`t('out')` → «vào»/«ra» thường. Q2: chữ hoa chỉ
     còn ở chip ≤ 2 từ và wordmark, và không nướng HOA vào chuỗi nguồn. Khoá cũ viết hoa đã gỡ
     khỏi `i18n.ts`. */
  'in {inTc}   out {outTc}   {duration}   {delta}': 'vào {inTc}   ra {outTc}   {duration}   {delta}',
  /* FC-07 (05/09) — hộp render gom thông báo.
     · «MERGED {count}» thay «MERGED {count} PIECES»: chữ ĐOẠN lặp lại điều con số đã nói, và nó
       là thứ đẩy hàng clip thứ ba trong ảnh S4 rớt xuống dòng thứ hai. Khoá cũ vẫn còn trong
       `i18n.ts` cho mọi chỗ khác gọi tới nó.
     · «{count} thing(s) to check» là tiêu đề của MỘT hộp hổ phách gộp ba cảnh báo cũ. «việc cần
       xem» chứ không «lỗi»: ba mục ấy không chặn nút cắt, chúng đổi cái sẽ ra. */
  'MERGED {count}': 'GỘP {count}',
  '{count} thing(s) to check': '{count} việc cần xem',
  /* ── FC-05 vòng 4 (05/09) — thanh Xoá watermark gọn một hàng + giá của hai nấc ──────────
     Chip tác vụ thay cho dải tổng kết; hai `title` của Fast/Quality nói ra SỐ ĐO thật (đo trên
     Test Video00011.mp4: Nhanh 0,4 s cả clip · Đẹp 186,8 s cho 8 s hình), và `title` của thanh
     Độ mạnh nói ra rằng nấc Đẹp không dùng nó — `lama::doi_so_lama` không nhận `strength`. */
  '{done}/{total} · {percent}%': '{done}/{total} · {percent}%',
  '{done} done · {failed} failed': '{done} xong · {failed} hỏng',
  'FFmpeg interpolates the box from its edges. Under a second per clip.':
    'FFmpeg nội suy ô từ chính viền của nó. Dưới một giây mỗi clip.',
  'AI repaints the box frame by frame. Minutes per clip, not seconds - about 20x the clip length on a moving background.':
    'AI vẽ lại ô theo từng khung. Tính bằng phút mỗi clip chứ không phải giây — khoảng 20 lần thời lượng clip khi nền có chuyển động.',
  'Extra blur over the patch. Fast pass only - Quality pass repaints the area and ignores it.':
    'Làm mờ thêm lên miếng vá. Chỉ có tác dụng ở nấc Nhanh — nấc Đẹp vẽ lại cả vùng nên bỏ qua nó.',
  'Extra blur over the patch. 0 leaves the interpolated pixels alone.':
    'Làm mờ thêm lên miếng vá. Để 0 là giữ nguyên pixel do nội suy.',
  /* ── Mũi BA CỘT (06/09) — hộp «Xuất video» chia ba cột theo mẫu Đại ca gửi ────────────────
     Cột 3 «Tóm tắt» gom những con số trước đây nằm chen dưới danh sách file, cộng bốn trường
     mẫu có mà hộp cũ không hiện: độ phân giải · số khung · dung lượng mỗi clip · dung lượng
     cả lô. Ba trường đầu là số `ffprobe` đã đo; trường thứ tư là ƯỚC TÍNH và mọi câu dưới đây
     nói thẳng điều đó — app này không in một phỏng đoán như thể nó là số đọc từ đĩa. */
  'Summary': 'Tóm tắt',
  'clip(s) will be written': 'clip sẽ được ghi ra',
  'Total duration': 'Tổng thời lượng',
  'Resolution': 'Độ phân giải',
  'Copy (no re-encode)': 'Sao chép (không nén lại)',
  'Re-encode': 'Nén lại',
  'Estimated time': 'Thời gian ước tính',
  'Output size (estimated)': 'Dung lượng ước tính',
  "Worked out from the source bitrate times the length of each cut. A copied clip is the source's own bytes, so its figure is close; a re-encoded clip usually comes out smaller than this.":
    'Suy từ bitrate của nguồn nhân với độ dài từng đoạn cắt. Clip sao chép giữ nguyên byte của nguồn nên con số rất sát; clip nén lại thường ra nhỏ hơn số này.',
  '{count} clip(s) have no measured bitrate, so they are not counted in this total.':
    '{count} clip chưa đo được bitrate nên không được tính vào tổng này.',
  'Size is worked out from the source bitrate times the length of this cut - a copied clip is close, a re-encoded one usually comes out smaller.':
    'Dung lượng suy từ bitrate nguồn nhân độ dài đoạn cắt — clip sao chép thì sát, clip nén lại thường nhỏ hơn.',
  'Rendering': 'Đang xuất',
  'Finished with errors': 'Xong nhưng có lỗi',
  'Not ready yet': 'Chưa xuất được',
  'Ready to export': 'Sẵn sàng xuất',
  '{count} of {total} clip(s) will be processed': 'Sẽ xử lý {count} / {total} clip',
  '{fps} fps': '{fps} fps',
  /* ── Mũi UI-01 vòng 5 (06/09) — hộp «Xuất video» dựng lại phân cấp ────────────────────────
     Hai khoá mới, cả hai đều là hệ quả của việc GOM chứ không phải tính năng mới: câu mục đích
     dưới tiêu đề hộp (bậc 1b của thang năm bậc, cả bốn popup đều có một câu như thế), và dòng
     tóm của những thứ đắp thêm không tới được file — trước đây nó là một hộp hổ phách RIÊNG
     nằm cạnh hộp gom, nay là một dòng TRONG hộp gom (Đại ca: «gom thông báo lặp»). */
  'Render and write the clips to disk': 'Xuất và ghi clip ra đĩa',
  '{count} add-in(s) will not reach the clips': '{count} thứ đắp thêm sẽ không có trong clip',
  /* ── A SECOND WATERMARK PASS RUNS ON THE FIRST PASS'S CLEANED COPY ─────────────────────
     Ba khoá cho một sự thật mà màn hình trước nay giấu: lượt một đã thay nguồn sang bản sạch
     trong sân xem trước nhưng giữ nguyên TÊN GỐC, nên bấm lần hai là chạy trọn ffmpeg trên
     một file đã hết dấu (~186,8 s một clip ở nấc Đẹp, so với 0,4 s ở nấc Nhanh). Chỉ NÓI chứ
     không chặn — clip có dấu THỨ HAI là ca thật. Câu rút gọn là nhãn chip cuối hàng, câu dài
     là `title` của nó, câu thứ ba là dòng thêm vào tooltip của chính nút Clean. */
  '{n} already cleaned - Clean re-runs the whole file': '{n} đã sạch — bấm Xoá là chạy lại trọn file',
  '{count} clip(s) already play the cleaned copy of an earlier pass. Cleaning again re-runs the whole file (about 3 minutes per clip at Quality) even if nothing is left to remove - only continue if there is a second mark.':
    '{count} clip đang phát bản sạch của lượt trước. Xoá lần nữa là chạy lại TRỌN file (khoảng 3 phút mỗi clip ở nấc Đẹp) dù không còn gì để xoá — chỉ tiếp tục nếu có dấu thứ hai.',
  '{count} of them already play the cleaned copy of an earlier pass - cleaning again re-runs the whole file.':
    '{count} trong số đó đang phát bản sạch của lượt trước — xoá lần nữa là chạy lại trọn file.',
  /* ── FAST CUT COLOUR PRESETS ─────────────────────────────────────────────────────────────
     Khối «Màu» có LUT, có cường độ, có chín núm — không có chỗ CẤT một bộ
     đã cân, nên bộ ấy phải kéo lại bằng tay cho từng clip. Khuôn là `PresetSection` bên Retouch.
     Tám tên đầu là PRESET ĐÓNG KÈM: số của chúng do đo mà ra (bốn khung hình thật, qua chính
     `chuoiChinhMau`), xem `cut/core/presetMau.ts` và gate `check:cut:presetmau`. Dịch tên theo
     NGHĨA người dựng gọi, không dịch chữ: «Golden hour» là «Nắng chiều» chứ không «Giờ vàng». */
  'Colour presets': 'Preset màu',
  'Preset name': 'Tên preset',
  'Applies to all {n} selected clips.': 'Áp cho cả {n} clip đang chọn.',
  'Nothing to save yet — pick a colour or move a knob first.': 'Chưa có gì để lưu — chọn màu hoặc kéo một núm trước đã.',
  'This preset is removed from this machine. Undo does not bring it back.':
    'Preset này bị xoá khỏi máy. Hoàn tác không lấy lại được.',
  'Apply colour preset': 'Áp preset màu',
  'Clean & bright': 'Trong trẻo',
  'Warm skin': 'Da ấm',
  'Cool cinematic': 'Điện ảnh lạnh',
  'Golden hour': 'Nắng chiều',
  'Indoor lift': 'Trong nhà thiếu sáng',
  Crisp: 'Nét căng',
  'Faded film': 'Bạc màu',
  'Black & white': 'Đen trắng',
  /* The info row of an AUDIO BLOCK on the lane (Boss's mockup).
     «Detached» is a SMALL STATUS next to the track name, not a pill, so the Vietnamese must be just
     as short: «Đã tách», not «Đã tách khỏi video» — the row is 14 px tall and longer text eats the
     track name before it says anything more.
     The two speaker sentences: this button puts the mute control BACK on the lane (otherwise it
     lives only in the «Nhạc» table of the right column, which takes the eye off the ruler). */
  Detached: 'Đã tách',
  'Mute this track': 'Tắt tiếng dải này',
  'Not audible right now': 'Hiện KHÔNG ra tiếng',
  'This track cannot be played ({reason}), so it stays silent.': 'Dải này không phát được ({reason}) nên nó im.',
  'Unmute this track': 'Bật tiếng dải này',

  /* WM-02/WM-03 (10/09) — chip «việc nền» trên header và trạng thái nạp model của worker LaMa.
     Nhãn chip phải NGẮN (đứng cạnh wordmark, cỡ `micro`): «Xoá watermark · 2/4» là trần. Câu
     đầy đủ đi vào `title`. «Đang nạp model…» là câu brief đòi đúng chữ khi worker spawn lại. */
  'Removing watermark · {done}/{total}': 'Xoá watermark · {done}/{total}',
  'Removing the watermark from {total} clip(s) — {done} done. Click to open the batch.':
    'Đang xoá watermark {total} clip — xong {done}. Bấm để mở lại lô.',
  'Watermark removed': 'Đã xoá watermark',
  'Watermark removed from {total} clip(s).': 'Đã xoá watermark {total} clip.',
  'Done {done}/{total} · {failed} failed': 'Xong {done}/{total} · {failed} lỗi',
  'Watermark removal finished with errors — open Fast Cut to read why and retry.':
    'Xoá watermark xong nhưng có lỗi — mở Fast Cut để xem lý do và thử lại.',
  'Watermark removal stopped': 'Đã dừng xoá watermark',
  'Loading the AI model…': 'Đang nạp model…',
  'Close this panel — the batch keeps running in the background.': 'Đóng bảng này — lô vẫn chạy nền.',

  /* ── Tốc độ clip (FC-1, 10/09 — BangThuocTinhClip · SegmentCard · mediaExportService) ────── */
  Speed: 'Tốc độ',
  'Playback rate from 0.25× to 4×. The clip gets shorter or longer on the timeline; its source in/out points stay. Anything other than 1× re-encodes the clip.':
    'Tốc độ phát từ 0,25× đến 4×. Clip ngắn hay dài đi trên timeline; điểm vào/ra trong nguồn giữ nguyên. Khác 1× là clip phải nén lại.',
  '{sec} on the timeline': '{sec} trên timeline',
  'Back to normal speed': 'Về tốc độ thường',
  'Keep pitch': 'Giữ cao độ',
  'Voices keep their pitch when the speed changes. Off: pitch follows the speed, like a tape.':
    'Giọng giữ nguyên cao độ khi đổi tốc độ. Tắt: cao độ chạy theo tốc độ, như băng từ.',
  'Clip speed {rate} — set it in the clip panel on the right.': 'Tốc độ clip {rate} — chỉnh ở bảng clip bên phải.',
  'its speed is not 1×': 'tốc độ không phải 1×',
  'the clip speed is not 1x - that needs a re-encode': 'tốc độ clip khác 1× — phải nén lại',
  'Clip speed': 'Tốc độ clip',

  /* ── C04 (12/09): KHỔ HÌNH · FPS · BITRATE MỤC TIÊU của hộp «Xuất video» ─────────────────
     «Giống nguồn» KHÔNG khai lại ở đây — khoá ấy đã có một nhà trong `i18n.ts` (luật MỘT KHOÁ,
     MỘT NHÀ; cổng `check:i18n:vacham` canh). Ba nhãn nấc fps 60/30 không qua `t()` vì chúng là
     con số thuần, dịch ra vẫn là chính nó. */
  'Output size': 'Khổ hình ra',
  '2160p - 4K': '2160p — 4K',
  '1440p - 2K': '1440p — 2K',
  '1080p - Full HD': '1080p — Full HD',
  '720p - HD': '720p — HD',
  'Measured on the short edge, so a vertical master comes out {w} wide.':
    'Đo theo CẠNH NGẮN, nên băng dọc ra bề ngang {w}.',
  'The number is the SHORT edge, which is what every platform means by 1080p: a 3840x2160 master comes out 1920x1080, and a 2160x3840 vertical master comes out 1080x1920. Nothing is ever scaled up - a 720p source asked for 1080p stays 720p. Changing this marks every clip already cut as out of date, because the files on disk were written at the other size.':
    'Con số là CẠNH NGẮN — đúng cái mọi nền tảng gọi là 1080p: master 3840×2160 ra 1920×1080, còn master dọc 2160×3840 ra 1080×1920. Không bao giờ phóng to: nguồn 720p xin 1080p vẫn ra 720p. Đổi ô này là mọi clip đã cắt thành cũ, vì file trên đĩa được ghi ở khổ khác.',
  'Frame rate': 'Số hình mỗi giây',
  '25 fps - PAL, broadcast': '25 fps — PAL, phát sóng',
  '24 fps - cinema': '24 fps — điện ảnh',
  'Frames are dropped or repeated to reach the number you pick; nothing is invented. Going from 60 to 30 halves the frames and roughly halves the file. Changing this marks every clip already cut as out of date.':
    'Khung hình được bỏ bớt hoặc lặp lại để về đúng con số đã chọn; không có khung nào được bịa ra. Từ 60 xuống 30 là bỏ nửa số khung và file nhẹ đi khoảng một nửa. Đổi ô này là mọi clip đã cắt thành cũ.',
  'Target bitrate': 'Bitrate mục tiêu',
  'Follow the quality step (default)': 'Theo nấc chất lượng (mặc định)',
  '25 Mbps - broadcast delivery': '25 Mbps — giao đài',
  '16 Mbps - 4K upload': '16 Mbps — up bản 4K',
  '8 Mbps - 1080p upload': '8 Mbps — up bản 1080p',
  '4 Mbps - light for social': '4 Mbps — nhẹ cho mạng xã hội',
  'Custom - {n} Mbps': 'Tự đặt — {n} Mbps',
  'ProRes 422 HQ writes at one fixed level of its own, so a bitrate target does not reach it.':
    'ProRes 422 HQ ghi ở một mức cố định của riêng nó, nên bitrate mục tiêu không chạm tới được.',
  'A bitrate target and the quality step are two modes, not two dials: pick a target and the quality step stops being sent to FFmpeg. Use it when someone asked for a number - "H.264 1080p25, 25 Mbps maximum" - and leave it on the quality step otherwise, which keeps the picture even and lets the size fall where it falls.':
    'Bitrate mục tiêu và nấc chất lượng là HAI CHẾ ĐỘ, không phải hai cái núm: đặt mục tiêu là nấc chất lượng thôi được gửi xuống FFmpeg. Dùng nó khi khách đòi đúng một con số — «H.264 1080p25, tối đa 25 Mbps»; còn lại cứ để theo nấc chất lượng, hình đều hơn và dung lượng rơi đâu thì rơi.',
  'FAST COPY cannot resize, change the frame rate or hold a bitrate, so every clip in this batch will be re-encoded instead. Set all three back to "Same as source" to keep disk speed.':
    'FAST COPY không hạ được khổ, không đổi được số hình mỗi giây, không ghim được bitrate — nên cả lô này sẽ được NÉN LẠI. Đưa cả ba ô về «Giống nguồn» nếu muốn giữ tốc độ đĩa.',
  'the batch has a target size, frame rate or bitrate - that needs a re-encode':
    'cả lô đang ghim khổ hình, số hình mỗi giây hoặc bitrate — phải nén lại',
  /* HM-FC-31 — B-roll dài quá file: thẻ trên thước, inspector. «Hình đóng băng» cùng chữ với câu
     «Master chỉ dài {length}…» của thẻ clip — một ý, một cách gọi. */
  'The last {seconds}s runs past the end of the file - that part is a frozen frame':
    '{seconds}s cuối dài quá hết file — đoạn đó là hình đóng băng',
  'Could not read the length of this file, so its right edge is not held to it':
    'Chưa đọc được độ dài file này, nên mép phải chưa được giữ trong file',
  'Could not read the length of this file, so the clip is not held to it.':
    'Chưa đọc được độ dài file này, nên lớp chưa được giữ trong độ dài file.',
  'Runs past the end of its file': 'Dài quá hết file',
  'Trim to file end': 'Cắt về hết file',
  'The file is {length}s long, so the last {seconds}s of this clip is a frozen frame.':
    'File chỉ dài {length}s, nên {seconds}s cuối của lớp này là hình đóng băng.',
  'Start in file is past the end of the file ({length}s) - lower it to show real footage.':
    'Mép đọc đang ở sau hết file ({length}s) — hạ ô «Đọc từ giây» để lớp có hình thật.',
  'File length {length}s - this clip plays up to {used}s':
    'File dài {length}s — lớp này đọc tới giây {used}',

  /* NỀN MỜ + CLIP ẢNH (HM-FC-14 · HM-AI-05) — ô «Nối nguồn khác tỉ lệ» của hộp RENDER và hộp
     «Ảnh → clip» mở khi thả ảnh vào Fast Cut. */
  'Mixed frame shapes': 'Nối nguồn khác tỉ lệ',
  'Black bars (default)': 'Viền đen (mặc định)',
  'Blurred fill': 'Nền mờ',
  'Only merged clips that join sources of different shapes change; every other file renders as before.':
    'Chỉ file gộp nối các nguồn khác tỉ lệ thay đổi; mọi file khác ra y như trước.',
  'When a merged clip joins a horizontal source into a vertical reel (or the other way), the empty part of the frame is filled. Black bars are what every earlier version wrote. Blurred fill uses the same shot, zoomed to cover the frame, blurred and darkened slightly - those clips take about twice as long to render, because the empty part is now picture instead of black. Changing this marks every clip already cut as out of date.':
    'Khi file gộp nối nguồn ngang vào băng dọc (hoặc ngược lại), phần khung trống phải được lấp. Viền đen là cách mọi bản trước vẫn ghi. Nền mờ dùng chính cảnh ấy, phóng phủ kín khung, làm mờ và tối nhẹ — các clip ấy render lâu gấp khoảng hai lần, vì phần trống giờ là hình chứ không còn là màu đen. Đổi ô này là mọi clip đã cắt thành cũ.',
  'Turn photos into clips': 'Biến ảnh thành clip',
  '{n} photo(s)': '{n} ảnh',
  'Each photo becomes a short video in this frame and joins the sources like any other video. The photo file itself is not changed.':
    'Mỗi ảnh thành một video ngắn đúng khung này và vào danh sách nguồn như mọi video khác. File ảnh gốc không bị đổi.',
  'Frame': 'Khung',
  'Video 1': 'Video 1',
  'Video 1 uses the size of the first video in the project. The four ratios use its short edge (up to 2160), or 1080 when there is no video yet.':
    '«Video 1» lấy đúng khổ của video đầu tiên trong dự án. Bốn tỉ lệ lấy cạnh ngắn của video ấy (tối đa 2160), hoặc 1080 khi chưa có video nào.',
  '{n} s': '{n} giây',
  'Blurred': 'Mờ',
  'Black bars': 'Viền đen',
  'Blurred fill uses the same photo, zoomed to cover the frame, blurred and darkened slightly. Black bars leave the empty part black.':
    'Nền mờ dùng chính ảnh ấy, phóng phủ kín khung, làm mờ và tối nhẹ. Viền đen để phần trống màu đen.',
  'Make {n} clip(s)': 'Tạo {n} clip',
  'Building {i} of {n} · {name}': 'Đang dựng {i}/{n} · {name}',
  '{n} photo clip(s) added to the sources.': 'Đã thêm {n} clip ảnh vào danh sách nguồn.',
  'Photo clips need the desktop app - the browser build cannot run FFmpeg.':
    'Clip ảnh cần bản cài — bản trình duyệt không chạy được FFmpeg.',
  'The engine is not answering, and photo clips need it to read the photo. Restart the engine from the header, then try again.':
    'Engine không trả lời, mà clip ảnh cần engine để đọc ảnh. Khởi động lại engine trên thanh đầu rồi thử lại.',
  'This engine is older than photo clips. Update the engine, then try again.':
    'Engine này cũ hơn tính năng clip ảnh. Cập nhật engine rồi thử lại.',
  'Could not build the clip for {name}: {error}': 'Không dựng được clip cho {name}: {error}',

  /* ── HM-FC-28 · Đường âm lượng trên dải nhạc ─────────────────────────────────────────
     «Mốc» như mọi chỗ khác của đường cong (xem khối FC-2 ở trên). `{key}` là «⌥» trên Mac, «Alt» trên
     Windows (`formatShortcutChord('Alt')`) — không chép cứng phím vào lời. */
  '{key}-click the waveform to add a volume keyframe': '{key}-bấm lên sóng để đặt mốc âm lượng',
  'Plays {window} of the file, volume following {n} keyframes': 'Phát đoạn {window} của file, âm lượng theo {n} mốc',
  'Remove {n} volume keyframes': 'Gỡ {n} mốc âm lượng',
  'Track volume': 'Âm lượng dải',
  'Volume {value} - drag up or down to change, {key}-click to add a keyframe':
    'Âm lượng {value} — kéo lên/xuống để đổi, {key}-bấm để đặt mốc',
  'Volume keyframe at {time}s': 'Mốc âm lượng ở giây {time}',
  'Volume keyframe {value} at {time}s - drag to move, {key}-click to remove':
    'Mốc âm lượng {value} ở giây {time} — kéo để dời, {key}-bấm để gỡ',
  'Volume follows {n} keyframes on the timeline. The slider sets the one at the playhead; {key}-click the waveform to add more.':
    'Âm lượng đang theo {n} mốc trên thước. Thanh này chỉnh mốc tại đầu phát; {key}-bấm lên sóng để thêm mốc.',
  'Volume follows {n} keyframes on the timeline. Move the playhead into this track to change the one there.':
    'Âm lượng đang theo {n} mốc trên thước. Đưa đầu phát vào dải này để chỉnh mốc ở đó.',
  Apply: 'Áp dụng',

  /* HM-FC-04 — hộp «tìm lại file bị thiếu» khi mở dự án / khôi phục phiên
     (`components/HopNoiLaiNguon.tsx`, `services/noiLaiService.ts`). */
  'Find missing files': 'Tìm lại file bị thiếu',
  '{name} - {count} file(s) are not where the project expects them': '{name} — {count} file không còn ở chỗ cũ',
  'Skip relinking': 'Bỏ qua, không nối lại',
  'Found {count}/{total} file(s) · {clips} clip(s) use them': 'Tìm thấy {count}/{total} file · {clips} clip dùng chúng',
  'Relink {count} file(s)': 'Nối lại {count} file',
  'Searching {folder}…': 'Đang tìm trong {folder}…',
  'Pick the folder that holds the footage - subfolders are searched too.':
    'Chọn thư mục chứa footage — app tìm cả trong thư mục con.',
  'Search a folder…': 'Tìm trong thư mục…',
  'That folder is very large - the search stopped after {count} items. Pick a narrower folder.':
    'Thư mục quá lớn — đã dừng tìm sau {count} mục. Chọn một thư mục hẹp hơn.',
  'Missing files': 'File bị thiếu',
  'Search stopped - {count} items checked in {folder}': 'Đã dừng — đã xem {count} mục trong {folder}',
  '{count} items checked in {folder}': 'Đã xem {count} mục trong {folder}',
  '{count} folder(s) could not be opened': '{count} thư mục không mở được',
  'Not searched': 'Chưa tìm',
  'By name': 'Theo tên',
  'Matched by name only - the project does not record the size of this kind of file.':
    'Chỉ khớp theo tên — dự án không lưu dung lượng của loại file này.',
  'Found': 'Tìm thấy',
  'Chosen': 'Đã chọn',
  'Pick one': 'Chọn một',
  'Different size': 'Khác dung lượng',
  'Not found': 'Không thấy',
  'Choose the file for {name}': 'Chọn file cho {name}',
  '{count} files match - choose one': '{count} file trùng — chọn một',
  '{count} file(s) with this name, but a different size - not linked':
    '{count} file cùng tên nhưng khác dung lượng — không nối',
  'Not in the folders searched so far': 'Không có trong các thư mục đã tìm',
  'Relinked {count} of {total} missing file(s) - {clips} clip(s) use them.':
    'Đã nối lại {count}/{total} file bị thiếu — {clips} clip dùng chúng.',
  'The last session': 'Phiên trước',
  'Pick file…': 'Chọn file…',
  'Pick a replacement file for {name}': 'Chọn file thay thế cho {name}',
  'Check and relink missing source, overlay, or music files':
    'Kiểm tra và nối lại file nguồn, lớp phủ hoặc nhạc bị thiếu',
  'A render batch is still writing clips - stop it or let it finish before relinking files.':
    'Đang có lô xuất clip — dừng hoặc đợi xong trước khi nối lại file.',
  'No external files in this project yet.': 'Dự án chưa có file ngoài nào trên đĩa.',
  'Could not check project files: {error}': 'Không kiểm tra được file dự án: {error}',
  'All project files are present on disk.': 'Mọi file của dự án đều còn đủ trên đĩa.',
  'Current project': 'Dự án hiện tại',
  'Relink missing files': 'Nối lại file bị thiếu',
  /* HM-FC-11 — chế độ hoà trộn của lớp ảnh/B-roll, inspector. Tên chế độ giữ chữ Photoshop (không
     dịch — cùng luật ô Hoà trộn tab Thiết kế); nhãn ô «Blend» và nhóm «Contrast» dùng khoá sẵn có ở i18n.ts. */
  'Darken modes': 'Làm tối',
  'Lighten modes': 'Làm sáng',
  'How this layer mixes with the picture under it. Screen or Linear Dodge (Add) drops the black background of a light leak, bokeh or film-dust file and keeps only the light; Multiply keeps only the dark. The exported file blends the same way.':
    'Cách lớp này trộn với hình bên dưới. Screen hoặc Linear Dodge (Add) làm biến mất nền đen của file light leak, bokeh, bụi phim và chỉ giữ lại ánh sáng; Multiply chỉ giữ phần tối. File xuất trộn đúng như khung xem.',
  /* HM-FC-24 — mặt nạ TỰ DO (Bezier) của clip: ô hình ở bảng thuộc tính clip, tay nắm trên khung
     xem, câu báo của lượt dọn sân tấm che. */
  Freeform: 'Tự do',
  'Drag the points on the viewer (playhead on this clip). Click the outline to add a point, Option-click a point to remove it, double-click a point for a corner or a curve.':
    'Kéo các điểm trên khung xem (đầu phát nằm trên clip này). Bấm lên đường viền để thêm điểm, ⌥-bấm một điểm để xoá, bấm đôi một điểm để đổi góc nhọn ↔ cong.',
  'Click the outline to add a point': 'Bấm lên đường viền để thêm điểm',
  'Drag to move · Option-click to remove · double-click for corner / smooth':
    'Kéo để dời · ⌥-bấm để xoá · bấm đôi để đổi góc nhọn ↔ cong',
  'The freeform mask of "{tag}" could not be drawn ({reason}), so this clip is cut without it.':
    'Mặt nạ tự do của «{tag}» không vẽ được ({reason}), nên clip này được cắt KHÔNG có mặt nạ.',
  /* ── C10 · HM-AI-08 + HM-FC-17 · Làm sạch giọng MC/phát biểu ──────────────────────────────
     «Làm sạch giọng», không hứa «khôi phục» (đặc tả HM-AI-08). Luôn nói rõ tiếng gốc KHÔNG đổi. */
  'Clean up voice (new WAV)': 'Làm sạch giọng (tạo file WAV mới)',
  'Makes a new cleaned WAV for this track: clicks, pops, hum and room noise out, softer "s", clearer words, even level. The original sound is not changed.':
    'Tạo một file WAV mới đã làm sạch cho dải này: bớt tiếng lách cách, bật hơi, ù và ồn phòng, bớt xì chữ «s», lời rõ hơn, mức to đều. Tiếng gốc không bị đổi.',
  'Stop cleaning up the voice': 'Dừng làm sạch giọng',
  'Use the original voice again': 'Dùng lại giọng gốc',
  'The cleaned file is kept for this session, so Undo brings it back at once.':
    'File đã làm sạch còn giữ trong phiên này, bấm Hoàn tác là lấy lại ngay.',
  'Voice cleaned up: this track plays and exports a new WAV. The original sound is unchanged.':
    'Giọng đã làm sạch: dải này phát và xuất từ một file WAV mới. Tiếng gốc không đổi.',
  'Cleaning up voice...': 'Đang làm sạch giọng…',
  'Clean up voice again': 'Làm sạch lại',
  'The voice could not be cleaned up: {loi}': 'Chưa làm sạch được giọng: {loi}',
  'Cleaning up the voice into a new file - until it is ready, this track plays and exports the original.':
    'Đang làm sạch giọng ra file mới — xong mới dùng; trong lúc chờ, dải này phát và xuất tiếng gốc.',
  'The voice could not be cleaned up, so this track plays and exports the original.':
    'Chưa làm sạch được giọng, nên dải này vẫn phát và xuất tiếng gốc.',
  /* HM-FC-21 + HM-AI-14 — gợi ý điểm cắt khi chưa có CSV (`Timeline/NutGoiYCat.tsx`,
     `store/goiYCat.ts`, `services/goiYCatService.ts`) + chip số cắt cảnh của dải highlight. */
  'Cut suggestions': 'Gợi ý cắt',
  'Suggest cut points from scene changes and black frames - for footage with no shooting log.':
    'Gợi ý điểm cắt từ chỗ đổi cảnh và khung đen — cho băng không có nhật ký quay.',
  'Find scene changes and black frames': 'Tìm chỗ đổi cảnh và khung đen',
  'Reads every source on the timeline once, the same scan Build highlight uses. Marks appear on the ruler and the magnet snaps to them. Nothing is cut until you choose below.':
    'Đọc mỗi nguồn trên timeline một lượt — cùng lượt quét của Dựng highlight. Mốc hiện trên thước và nam châm hít vào chúng. Chưa cắt gì cho tới khi bạn chọn bên dưới.',
  '{cuts} scene cut(s) · {black} black stretch(es)': '{cuts} chỗ đổi cảnh · {black} đoạn đen',
  'Found {cuts} scene cut(s) and {black} black stretch(es).': 'Tìm thấy {cuts} chỗ đổi cảnh và {black} đoạn đen.',
  'Split at scene cuts': 'Chẻ theo cảnh',
  'Split every clip at the marked scene cuts and black edges, and untick the pieces that are only black. One undo step.':
    'Chẻ mọi clip tại các mốc đổi cảnh và mép đen, bỏ tick những mảnh chỉ toàn đen. Một bước hoàn tác.',
  'Drop black head and tail': 'Bỏ đầu/đuôi đen',
  'Cut off the black at the start and end of each source and untick it. Scene cuts are left alone. One undo step.':
    'Cắt phần đen ở đầu và cuối mỗi nguồn rồi bỏ tick nó. Không đụng chỗ đổi cảnh. Một bước hoàn tác.',
  'Nothing to change - every suggested cut already sits on a clip edge.':
    'Không có gì để đổi — mọi mốc gợi ý đã nằm đúng mép clip.',
  'Made {cuts} cut(s) and unticked {black} black piece(s). One undo puts it back.':
    'Đã chẻ {cuts} nhát, bỏ tick {black} mảnh đen. Hoàn tác một lần là về như cũ.',
  'Clear marks': 'Bỏ mốc',
  'Scan again': 'Quét lại',
  'The scan was cancelled - no cut suggestions were changed.': 'Đã huỷ lượt quét — gợi ý cắt giữ nguyên.',
  '{count} scene cut(s)': '{count} chỗ đổi cảnh',
  /* W02 — cắt cảnh rơi giữa lời (lời đã biết từ «Nghe ra chữ»): thước vẽ mờ, «Chẻ theo cảnh» không chẻ ở đó
     (`core/ranhCanh.ts::ganVungLoi`, `Timeline/NutGoiYCat.tsx`). */
  '{n} of the scene cuts fall inside speech (faint marks). Splitting leaves them whole.':
    '{n} chỗ đổi cảnh rơi giữa lời nói (mốc mờ). Chẻ theo cảnh sẽ để nguyên những chỗ ấy.',
  'Left {n} cut(s) inside speech whole.': 'Để nguyên {n} chỗ rơi giữa lời nói.',
  'Nothing was split - the {n} remaining cut(s) fall inside speech.':
    'Không chẻ gì — {n} mốc còn lại đều rơi giữa lời nói.',
  /* HM-FC-25 — tờ duyệt khung + ảnh bìa né khung đen: công tắc trong hộp Xuất video
     (`BulkRenderModal`, Nâng cao), nhãn chặng của hàng, câu băng-rôn cuối lô. Hàm: `engine/toDuyet.ts`. */
  'Contact sheet + cover image': 'Tờ duyệt khung + ảnh bìa',
  'Beside each clip: a 6 x 5 grid of 30 frames and one full frame for the cover that is never black.':
    'Cạnh mỗi clip: một lưới 6 × 5 gồm 30 khung, và một khung đầy đủ làm ảnh bìa, không bao giờ đen.',
  'Writes <name>_contact.jpg and <name>_poster.jpg next to each clip and lists them in manifest.json. The cover tries the first frame, 1 s in, then the middle, and skips black ones. Each clip is read once more after it is written.':
    'Ghi <tên>_contact.jpg và <tên>_poster.jpg cạnh mỗi clip, và liệt kê chúng trong manifest.json. Ảnh bìa thử khung đầu, giây thứ 1, rồi giữa clip, bỏ qua khung đen. Mỗi clip được đọc lại thêm một lượt sau khi ghi.',
  'Making contact sheet': 'Đang làm tờ duyệt',
  'Contact sheets: {sheets} · cover images: {posters}.': 'Tờ duyệt: {sheets} · ảnh bìa: {posters}.',
  '{count} clip(s) got no cover image - every frame tried was black.':
    '{count} clip không có ảnh bìa — mọi khung đã thử đều đen.',
  '{count} clip(s) are missing a contact sheet or cover image - the run log says why.':
    '{count} clip thiếu tờ duyệt hoặc ảnh bìa — nhật ký lô ghi lý do.',
  /* HM-AI-07 — Ken Burns bám mặt: bốn nút + biên độ + «áp lại» + công tắc mượt trong nhóm
     Biến đổi; ô «Chuyển động» trong hộp «Biến ảnh thành clip»; nhãn bước hoàn tác. */
  'Apply Ken Burns': 'Áp Ken Burns',
  'Ken Burns': 'Ken Burns',
  'Writes two keyframes for Zoom, Position X and Position Y across the whole clip, aimed at the faces the engine finds so heads are not cut. Edit them with the sliders above like any keyframe.':
    'Ghi hai mốc Cỡ, Vị trí X, Vị trí Y trải hết clip, hướng về khuôn mặt engine dò được để không cắt đầu. Sửa bằng các thanh phía trên như mọi mốc.',
  'Push in': 'Vào gần',
  'Pull out': 'Lùi xa',
  'Pan left': 'Lia trái',
  'Pan right': 'Lia phải',
  'Pan': 'Lia',
  'Alternate': 'Xen kẽ',
  'Amount of motion': 'Biên độ',
  'Subtle': 'Nhẹ',
  'Re-apply': 'Áp lại',
  'The motion spans {a} s but the clip is now {b} s.': 'Chuyển động trải {a} giây, clip giờ dài {b} giây.',
  'Sub-pixel motion': 'Chuyển động mượt',
  'Places the picture between pixels in the exported file, so slow zooms and pans do not step. Needs Rotation 0° and Opacity 100%. These clips take longer to render.':
    'File xuất đặt hình giữa các điểm ảnh, nên zoom và lia chậm không bị giật bậc. Cần Xoay 0° và Độ mờ 100%. Clip bật mục này render lâu hơn.',
  'No face was found, so the motion aims at the centre of the frame.': 'Không thấy khuôn mặt — chuyển động hướng vào giữa khung.',
  'Set Rotation to 0° first - Ken Burns frames an upright picture.': 'Đặt Xoay về 0° trước — Ken Burns chỉ canh khung cho hình thẳng.',
  'This clip is gone.': 'Clip này không còn nữa.',
  'Adds a slow Ken Burns move to every clip, aimed at the faces in the photo. Alternate cycles push in, pan, pull out and pan back so neighbouring photos move differently. Change any clip afterwards under Transform.':
    'Thêm chuyển động Ken Burns chậm cho từng clip, hướng về khuôn mặt trong ảnh. «Xen kẽ» lần lượt vào gần, lia, lùi xa, lia ngược để hai ảnh cạnh nhau không chuyển động giống nhau. Sửa từng clip sau ở mục Biến đổi.',
  /* HM-AI-25 + HM-FC-26 (C13) — «Mẫu dựng»: nút trên header Fast Cut, hộp ba màn (danh sách ·
     lưu làm mẫu · lấp ô), lý do chặn, nhãn bước hoàn tác «Create from template». */
  'Project templates': 'Mẫu dựng',
  'Templates - make a project from a saved recap, or save this one as a template':
    'Mẫu dựng — tạo dự án từ một recap đã lưu, hoặc lưu dự án này làm mẫu',
  'Create from template': 'Tạo từ mẫu',
  "Build a recap once, then pour each couple's photos and clips into its slots.":
    'Dựng recap một lần, rồi đổ ảnh và clip của từng cặp vào các ô.',
  '{n} template(s)': '{n} mẫu',
  'Save this project as a template': 'Lưu dự án này làm mẫu',
  'Templates need the desktop app.': 'Mẫu dựng cần bản cài.',
  'Templates need the desktop app: they point at real files on this Mac.':
    'Mẫu dựng cần bản cài: mẫu trỏ tới file thật trên máy này.',
  'The template library could not be read.': 'Không đọc được thư viện mẫu.',
  'The template library could not be read, so nothing was written: {error}':
    'Không đọc được thư viện mẫu nên chưa ghi gì: {error}',
  'Open or build a project first - a template is made from the project on the timeline.':
    'Mở hoặc dựng một dự án trước — mẫu được làm từ dự án đang trên timeline.',
  'No templates yet. Build a recap - music, cuts on the beat, titles, logo - then save it here as a template.':
    'Chưa có mẫu nào. Dựng một recap — nhạc, cắt theo nhịp, chữ, logo — rồi lưu nó làm mẫu ở đây.',
  '{n} slot(s) · {k} text field(s) · {s} s': '{n} ô · {k} ô chữ · {s} giây',
  'This template could not be read by this version of the app.': 'Bản app này không đọc được mẫu này.',
  'Use template': 'Dùng mẫu',
  'Delete template': 'Xoá mẫu',
  'Delete template {name}?': 'Xoá mẫu {name}?',
  'Only the template is removed. Projects already made from it are not touched.':
    'Chỉ xoá mẫu. Các dự án đã tạo từ mẫu không bị đụng tới.',
  'Save as template': 'Lưu làm mẫu',
  'Mark the sources that change for every couple. Everything else stays as designed.':
    'Đánh dấu những nguồn đổi theo từng cặp. Mọi thứ khác giữ nguyên như đã dựng.',
  'Back to templates': 'Về danh sách mẫu',
  'Give the template a name.': 'Đặt tên cho mẫu.',
  'Mark at least one source as a slot.': 'Đánh dấu ít nhất một nguồn là ô.',
  'Every slot needs a name.': 'Ô nào cũng cần một tên.',
  '{n} slot(s) · {k} text field(s)': '{n} ô · {k} ô chữ',
  'Replace template': 'Ghi đè mẫu',
  'Save template': 'Lưu mẫu',
  'Name of this template': 'Tên mẫu',
  'A template with this name exists - saving replaces it.': 'Đã có mẫu trùng tên — lưu sẽ ghi đè mẫu ấy.',
  'Slots': 'Ô nguồn',
  'Slot': 'Ô',
  'Slot name': 'Tên ô',
  'Slot {n}': 'Ô {n}',
  '{n} clip(s)': '{n} clip',
  'A slot is a source the next couple replaces with their own photo or clip. Sources left off - a studio intro, a logo clip - stay in every project made from the template.':
    'Ô là nguồn mà cặp sau thay bằng ảnh hay clip của họ. Nguồn không đánh dấu — intro studio, clip logo — nằm lại trong mọi dự án tạo từ mẫu.',
  'Text fields': 'Ô chữ',
  'None yet. Type {{Bride name}} or any {{name}} into a text layer to make a field.':
    'Chưa có. Gõ {{Tên cô dâu}} hay {{tên bất kỳ}} vào một lớp chữ để có ô chữ.',
  'Recap template': 'Mẫu recap',
  'Template {name} saved - {n} slot(s).': 'Đã lưu mẫu {name} — {n} ô.',
  'Could not save the template: {error}': 'Không lưu được mẫu: {error}',
  'Fill every slot, then make a new project from this template.': 'Lấp đủ các ô rồi tạo dự án mới từ mẫu này.',
  'Make project': 'Tạo dự án',
  'The new project replaces the one that is open now. Save it first if you want to keep it.':
    'Dự án mới sẽ thay dự án đang mở. Lưu dự án đang mở trước nếu cần giữ.',
  'Every clip that uses a slot keeps its place, length and speed from the template, so the cuts stay on the beat. The earliest clip of a slot starts at "From" in the new file; the others keep their distance from it.':
    'Mọi clip dùng một ô giữ nguyên vị trí, độ dài và tốc độ của mẫu, nên cắt vẫn trúng nhịp. Clip sớm nhất của ô bắt đầu ở «Từ giây» trong file mới; các clip khác giữ khoảng cách với nó như mẫu.',
  'Choose several files…': 'Chọn nhiều file…',
  'needs {s} s': 'cần {s} giây',
  'Template file: {file}': 'File mẫu: {file}',
  '{file} · photo → {s} s clip': '{file} · ảnh → clip {s} giây',
  '{file} · {s} s': '{file} · {s} giây',
  'From (s)': 'Từ giây',
  'Each {{name}} typed in a text layer of the template becomes a field here, and every layer that uses it gets what you type.':
    'Mỗi {{tên}} gõ trong một lớp chữ của mẫu thành một ô ở đây; mọi lớp dùng tên ấy nhận đúng chữ bạn gõ.',
  'Keep the song of the template, or pick another one for this couple. A new song plays from its start; cuts stay where the template put them.':
    'Giữ bài của mẫu, hoặc chọn bài khác cho cặp này. Bài mới phát từ đầu bài; điểm cắt vẫn ở chỗ mẫu đặt.',
  'New song · {s} s': 'Bài mới · {s} giây',
  'Song of the template · plays {s} s': 'Bài của mẫu · phát {s} giây',
  'Keep template song': 'Giữ bài của mẫu',
  'Building photo clip {i} of {n} · {name}': 'Đang dựng clip ảnh {i}/{n} · {name}',
  'Opening the new project…': 'Đang mở dự án mới…',
  '{filled}/{n} slot(s) · {k} text field(s) · ready': '{filled}/{n} ô · {k} ô chữ · sẵn sàng',
  'Choose a file for slot "{name}".': 'Chọn file cho ô «{name}».',
  'The file for slot "{name}" could not be read. Choose another file.': 'Không đọc được file của ô «{name}». Chọn file khác.',
  'Slot "{name}" needs {need} s from its start point, but the file is only {have} s long.':
    'Ô «{name}» cần {need} giây tính từ điểm vào, nhưng file chỉ dài {have} giây.',
  'Fill in the text field "{name}".': 'Điền ô chữ «{name}».',
  'The new song for "{name}" could not be read. Choose another file.': 'Không đọc được bài mới cho «{name}». Chọn file khác.',
  'The music track "{name}" plays {need} s, but the new song is only {have} s long.':
    'Dải nhạc «{name}» phát {need} giây, nhưng bài mới chỉ dài {have} giây.',
  'New project made from template {name} - {n} slot(s) filled.': 'Đã tạo dự án mới từ mẫu {name} — lấp {n} ô.',
  '{n} detached audio track(s) were removed because their slot now holds a photo, which has no sound.':
    'Đã bỏ {n} dải tiếng tách vì ô của chúng giờ là ảnh, không có tiếng.',
  '{n} file(s) were left over - every empty slot already has a file.': 'Thừa {n} file — mọi ô trống đã có file.',
  '{n} file(s) of the template are no longer where the template expects them':
    '{n} file của mẫu không còn ở chỗ mẫu trỏ tới',
  'The new project will miss them until you pick them again: {files}':
    'Dự án mới sẽ thiếu chúng cho tới khi chọn lại: {files}',
  /* C13 lát 2 · tư liệu ngắn hơn ô ⇒ «Chặn» (mặc định) hay «Giữ khung cuối» (dùng HM-FC-07). */
  'Footage shorter than its slot': 'Tư liệu ngắn hơn ô',
  'Block keeps the button off and says which slot is short. Hold last frame cuts the clip where the new file ends and holds that frame for the missing seconds, silent - the same freeze frame as in the clip panel, up to 10 s per clip. Every slot that holds says for how long.':
    'Chặn: nút Tạo dự án mờ và nói ô nào ngắn. Giữ khung cuối: clip cắt ở chỗ file mới hết rồi đứng ở khung ấy trong phần giây còn thiếu, im tiếng — đúng «Giữ khung» ở bảng clip, tối đa 10 giây mỗi clip. Ô nào giữ thì dòng của ô nói giữ bao lâu.',
  'Block': 'Chặn',
  '{file} · {s} s · holds the last frame {h} s': '{file} · {s} giây · giữ khung cuối {h} giây',
  'Slot "{name}" is {miss} s short, and one of its clips would hold its last frame longer than {max} s.':
    'Ô «{name}» thiếu {miss} giây, và có clip phải giữ khung cuối lâu hơn {max} giây.',
  'Slot "{name}" is {miss} s short for the B-roll taken from it - a B-roll layer cannot hold a frame.':
    'Ô «{name}» thiếu {miss} giây cho lớp B-roll lấy từ chính file ấy — lớp B-roll không giữ khung được.',
  'Slot "{name}" is {miss} s short, and one of its clips starts after the new file ends - there is no frame to hold.':
    'Ô «{name}» thiếu {miss} giây, và có clip bắt đầu sau khi file mới đã hết — không còn khung nào để giữ.',
  '{n} clip(s) hold their last frame because the new footage is shorter than the slot. The held part is silent.':
    'Có {n} clip giữ khung cuối vì tư liệu mới ngắn hơn ô. Phần giữ im tiếng.',
  /* C13 lát 2 · chữ khách rộng quá khung ⇒ hộp chữ HM-FC-19; gói mẫu xuất/nhập mang theo tài nguyên. */
  '{n} text layer(s) got a text box: the new text is wider than the frame, so it wraps and shrinks to fit.':
    'Có {n} lớp chữ được gắn hộp chữ: chữ mới rộng hơn khung nên tự xuống dòng và co cho vừa.',
  'Import template…': 'Nhập mẫu…',
  'Import a template folder exported from SKY, with its files.': 'Nhập một thư mục mẫu đã xuất từ SKY, kèm các file của nó.',
  'Export template {name}…': 'Xuất mẫu {name}…',
  'Export to a folder with its music, logo and other files, for another machine.':
    'Xuất ra một thư mục kèm nhạc, logo và các file khác của mẫu, để mang sang máy khác.',
  'Template {name} exported with {n} file(s) to {path}': 'Đã xuất mẫu {name} kèm {n} file vào {path}',
  'Template {name} imported with {n} file(s).': 'Đã nhập mẫu {name} kèm {n} file.',
  'Cannot export: {n} file(s) of this template are missing: {files}':
    'Không xuất được: {n} file của mẫu không còn trên máy: {files}',
  'Could not copy {file}: {error}': 'Không chép được {file}: {error}',
  'This template package was made by a newer version of the app.': 'Gói mẫu này do bản app mới hơn tạo ra.',
  '{file} is not a template package exported by this app.': '{file} không phải gói mẫu xuất từ app này.',
  'This template package is missing {n} file(s): {files}': 'Gói mẫu thiếu {n} file: {files}',
  /* HM-FC-05 — hít nhịp trên timeline (công tắc cạnh SNAP) + đường gióng khi kéo lớp trên khung xem. */
  'Beat snap': 'Hít nhịp',
  Beat: 'Nhịp',
  'Beat snap works while Snap is on.': 'Hít nhịp chỉ chạy khi Bắt dính đang bật.',
  'Beat snap on: dragged edges also stick to the beats of the music track.':
    'Hít nhịp bật: mép đang kéo còn dính vào nhịp của dải nhạc.',
  'Beat snap off: edges ignore the beats of the music track.': 'Hít nhịp tắt: mép bỏ qua nhịp của dải nhạc.',
  '⌘ + drag on the viewer': '⌘ + kéo trên khung xem',
  'Move an overlay without snapping to the centre or the edges': 'Dời lớp phủ mà không hít vào tâm hay mép',
  /* HM-FC-34 — ⌘C / ⌘V clip và lớp phủ (bảng phím + lời báo của store + nhãn bước lịch sử). */
  'Copy the selected clips or overlay': 'Chép các clip hoặc lớp phủ đang chọn',
  'Paste at the playhead': 'Dán tại đầu phát',
  Paste: 'Dán',
  'Overlay copied. Press ⌘V to paste it at the playhead.': 'Đã chép lớp phủ. Bấm ⌘V để dán tại đầu phát.',
  'Copied {count} overlay(s). Press ⌘V to paste at the playhead.':
    'Đã chép {count} lớp phủ. Bấm ⌘V để dán tại đầu phát.',
  'Delete overlays': 'Xoá các lớp phủ',
  'Copied {count} clip(s). Press ⌘V to paste at the playhead.': 'Đã chép {count} clip. Bấm ⌘V để dán tại đầu phát.',
  'Every overlay track is locked, so nothing was pasted. Unlock a track and paste again.':
    'Mọi hàng lớp phủ đang khoá nên chưa dán gì. Mở khoá một hàng rồi dán lại.',
  'The copied clips come from a video that is not open in this project, so nothing was pasted.':
    'Các clip đã chép thuộc một video không mở trong dự án này nên chưa dán gì.',
  'Pasted {count} clip(s); {skipped} came from a video that is not open in this project and were left out.':
    'Đã dán {count} clip; {skipped} clip thuộc video không mở trong dự án này nên bị bỏ qua.',
  /* HM-FC-13 — mười hai kiểu chuyển cảnh mới (tên ffmpeg giữ ở giá trị lưu, đây chỉ là nhãn),
     ba nhóm của bộ chọn, và ô xem mẫu dựng bằng ffmpeg dưới bộ chọn. */
  'Fade through grey': 'Chìm qua xám',
  'Horizontal blur': 'Nhoè ngang',
  'Soft wipe left': 'Gạt mềm sang trái',
  'Soft wipe right': 'Gạt mềm sang phải',
  'Cover left': 'Phủ sang trái',
  'Cover right': 'Phủ sang phải',
  'Reveal left': 'Lộ sang trái',
  'Reveal right': 'Lộ sang phải',
  'Circle open': 'Mở tròn',
  'Circle close': 'Khép tròn',
  'Radial sweep': 'Quét tròn',
  'Zoom-in blend': 'Phóng vào',
  Heart: 'Trái tim',
  Flash: 'Loé sáng',
  Blends: 'Hoà',
  'Wipes and slides': 'Gạt và trượt',
  'Shape reveals': 'Theo hình',
  'Transition sample': 'Mẫu chuyển cảnh',
  'Building the sample…': 'Đang dựng mẫu…',
  'Sample made by FFmpeg from the source frames': 'Mẫu dựng bằng FFmpeg trên khung nguồn',
  'The transition sample could not be made': 'Không dựng được mẫu chuyển cảnh',
  /* HM-AI-06 — recap tự rải ảnh theo nhịp nhạc: hàng «Cách dựng» + các ô recap trong hộp «Biến ảnh
     thành clip», tên năm bước tiến độ, tổng kết, nhãn bước hoàn tác «Build recap». */
  'Photo recap to music': 'Recap ảnh theo nhạc',
  'Build as': 'Cách dựng',
  'Music Out': 'Nhạc ra',
  'Use only part of the track: the recap starts at Music In and ends by Music Out. Cuts still land on the beats found in that part.':
    'Chỉ dùng một đoạn của bài: recap bắt đầu ở Nhạc vào và kết thúc trước Nhạc ra. Cú cắt vẫn rơi đúng nhịp dò được trong đoạn ấy.',
  'Or type a BPM in the Config Hub to build without beat detection.': 'Hoặc gõ BPM ở Config Hub để dựng không cần dò nhịp.',
  'One clip per photo': 'Từng clip',
  'Recap to music': 'Recap theo nhạc',
  'One clip per photo adds each photo to the sources. A recap lays all the photos on the beats of one track, as one merged clip with the music attached - edit it on the timeline like any clip.':
    '«Từng clip» thêm mỗi ảnh vào danh sách nguồn. «Recap» rải mọi ảnh lên nhịp của một bài nhạc, thành một clip gộp có nhạc gắn sẵn — sửa tiếp trên timeline như mọi clip.',
  'The photos become one video cut on the beat of the track. The photo files and the track are not changed.':
    'Các ảnh thành một video cắt đúng nhịp bài nhạc. File ảnh và file nhạc gốc không bị đổi.',
  'No track yet': 'Chưa chọn bài',
  'Pick a track…': 'Chọn bài…',
  'Pick a track first.': 'Chọn bài nhạc trước.',
  'Finding the beat…': 'Đang dò nhịp…',
  'Each recap uses the track you pick now.': 'Mỗi lần dựng recap dùng bài bạn chọn lúc này.',
  'BPM typed in the Config Hub: {bpm}': 'BPM gõ tay ở Config Hub: {bpm}',
  '{n} beats · track {s} s': '{n} nhịp · bài {s} giây',
  'This track has a loose beat (rubato or tempo changes), so some cuts may sit off the beat. Fix them on the timeline, or type a BPM in the Config Hub.':
    'Bài này nhịp lỏng (rubato hoặc đổi tempo) nên vài cú cắt có thể lệch nhịp. Sửa trên timeline, hoặc gõ BPM ở Config Hub.',
  '{n} photo(s) will not fit this track and will be left out. Pick a longer track, or fewer beats per photo.':
    '{n} ảnh không vừa bài này và sẽ bị bỏ. Chọn bài dài hơn, hoặc ít nhịp hơn cho mỗi ảnh.',
  '{n} photo(s) did not fit the track and were left out. Pick a longer track, or fewer beats per photo.':
    '{n} ảnh không vừa bài nên đã bị bỏ. Chọn bài dài hơn, hoặc ít nhịp hơn cho mỗi ảnh.',
  'Order': 'Thứ tự',
  'Capture time': 'Giờ chụp',
  'As picked': 'Như lúc chọn',
  'Capture time sorts by the time in each photo (EXIF). A photo without one stays right after the photo before it. Picked order keeps the order you dropped them in.':
    '«Giờ chụp» xếp theo giờ ghi trong từng ảnh (EXIF); ảnh không có giờ đứng ngay sau ảnh đứng trước nó. «Như lúc chọn» giữ đúng thứ tự bạn thả ảnh.',
  'Beats per photo': 'Nhịp mỗi ảnh',
  'Auto spreads the photos over the whole track in pairs of beats (2 to 8 each). A fixed number gives every photo the same beats; photos past the end of the track are left out.':
    '«Tự động» trải ảnh hết bài theo từng cặp nhịp (2 tới 8 nhịp mỗi ảnh). Chọn một con số thì mọi ảnh cùng số nhịp; ảnh vượt quá cuối bài bị bỏ.',
  'Alternate cycles push in, pan, pull out and pan back, aimed at the faces in each photo. Change any clip afterwards under Transform.':
    '«Xen kẽ» lần lượt vào gần, lia, lùi xa, lia ngược, hướng về khuôn mặt trong từng ảnh. Sửa từng clip sau ở mục Biến đổi.',
  '{n} photos · {k} beats each · {s} s': '{n} ảnh · {k} nhịp mỗi ảnh · {s} giây',
  'Build recap': 'Dựng recap',
  'Reading photos': 'Đang đọc ảnh',
  'Building the photo video': 'Đang dựng video ảnh',
  'Joining': 'Đang nối',
  'Finding faces': 'Đang dò khuôn mặt',
  'Laying clips on the timeline': 'Đang đặt clip lên timeline',
  'The track is too short for even one photo on two beats. Pick a longer track.':
    'Bài quá ngắn, không đủ hai nhịp cho lấy một ảnh. Chọn bài dài hơn.',
  'None of the photos could be read, so there is nothing to lay out.': 'Không đọc được ảnh nào nên không có gì để rải.',
  'One photo would stay on screen for over a minute (a long intro or outro without a beat). Trim the track, then try again.':
    'Có ảnh phải đứng trên màn hơn một phút (đoạn mở/kết dài không có nhịp). Cắt bớt bài rồi thử lại.',
  'Could not build the recap: {error}': 'Không dựng được recap: {error}',
  'The recap video came out {got}s long instead of {want}s, so the photos would not line up with the beats.':
    'Video recap ra dài {got} giây thay vì {want} giây, nên ảnh sẽ không khớp nhịp.',
  '{n} photos laid on the beat - {s} s in one file with the music. Press UNDO once to take it back.':
    'Đã rải {n} ảnh đúng nhịp — {s} giây, một file có nhạc. Bấm HOÀN TÁC một lần để gỡ.',
  // HM-AI-22 — bản dọc 9:16 từ nguồn ngang: ô trong hộp RENDER + hai câu cảnh báo hàng đợi.
  'Vertical 9:16 version': 'Bản dọc 9:16',
  'Keep the source frame (default)': 'Giữ khung nguồn (mặc định)',
  '9:16 - follow faces': '9:16 — bám mặt',
  '9:16 - whole shot, blurred fill': '9:16 — trọn khung, nền mờ',
  'Faces are read in every horizontal clip before the batch starts. Anything outside the window, such as a logo in a corner or a long caption line, is cut off.':
    'Máy dò mặt trong từng clip ngang trước khi lô chạy. Thứ nằm ngoài cửa sổ, như logo ở góc hay dòng phụ đề dài, sẽ bị cắt mất.',
  'Horizontal clips sit whole in the middle of a vertical frame over a blurred copy of themselves.':
    'Clip ngang nằm trọn giữa khung dọc, phần trống lấp bằng chính khung ấy làm mờ.',
  'For reels from a drone or a horizontal camera. Only horizontal clips change; vertical clips keep their frame but are re-encoded with the batch. Follow faces cuts a 9:16 window the full height of the shot and slides it smoothly after the main face (sampled 5 times a second); the file keeps the source height, so a 4K master comes out 1216x2160 - pick 1080p above for 1080x1920. Blurred fill keeps the whole shot and renders about twice as long. Changing this marks every clip already cut as out of date.':
    'Cho reels từ flycam hay máy quay ngang. Chỉ clip ngang đổi khung; clip dọc giữ khung nhưng vẫn nén lại cùng lô. «Bám mặt» cắt một cửa sổ 9:16 cao trọn cảnh và trượt êm theo khuôn mặt chính (dò 5 lần mỗi giây); file giữ chiều cao nguồn, nên master 4K ra 1216×2160 — chọn 1080p ở trên để ra 1080×1920. «Nền mờ» giữ trọn cảnh và render lâu gấp khoảng hai lần. Đổi ô này thì mọi clip đã cắt thành cũ.',
  'Face tracking for the vertical version needs the engine, which is not running or is too old, so the 9:16 window stays at the centre of each horizontal clip.':
    'Bám mặt cho bản dọc cần engine, mà engine đang tắt hoặc là bản cũ — cửa sổ 9:16 đứng giữa khung ở mọi clip ngang.',
  'Faces could not be read in "{tag}", so its 9:16 window stays at the centre.':
    'Không dò được mặt trong «{tag}», cửa sổ 9:16 của clip này đứng giữa khung.',
  'No face was detected in "{tag}", so its 9:16 window stays at the centre.':
    'Không thấy khuôn mặt nào trong «{tag}», cửa sổ 9:16 của clip này đứng giữa khung.',

  /* HM-AI-20 · nút gợi ý chữ của ô chữ trong hộp Mẫu dựng (lát 1: trạng thái thật, chưa bấm được). */
  'Suggest text with local AI': 'Gợi ý chữ bằng AI trên máy',

  /* ── HM-AI-21 · Giọng đọc AI — menu «+» của lane Audio + hộp gõ lời (`Timeline/GiongDocAi.tsx`);
     câu lý do/lỗi ở `core/giongDoc.ts` (`CAU_LY_DO_GIONG_DOC`, `cauLoiGiongDoc`). «AI voice-over» còn là nhãn
     loại tiến trình ở hộp «việc nền còn chạy từ lần trước» (`lib/tienTrinhMoCoi.ts`). */
  'Audio file…': 'Tệp âm thanh…',
  'AI voice-over': 'Giọng đọc AI',
  'AI voice-over…': 'Giọng đọc AI…',
  'Voice-over': 'Giọng đọc',
  'Type a script and this Mac reads it in Vietnamese: a new WAV file in the project folder, placed on the Audio lane at the playhead.':
    'Gõ lời, máy Mac đọc bằng tiếng Việt: một file WAV mới trong thư mục dự án, đặt lên lane Audio tại đầu phát.',
  'A new WAV file in the project folder, on the Audio lane at the playhead.': 'Một file WAV mới trong thư mục dự án, đặt lên lane Audio tại đầu phát.',
  'Voice-over text': 'Lời đọc',
  'e.g. A day in Da Lat, just the two of you - book your pre-wedding shoot this month.':
    'vd: Một ngày Đà Lạt chỉ có hai người — đặt lịch chụp pre-wedding ngay trong tháng này.',
  'Voice': 'Giọng',
  'Vietnamese voices of this Mac. Add better ones in System Settings › Accessibility › Spoken Content › System Voice › Manage Voices. Apple licenses these voices for personal, non-commercial content (macOS licence, section «Voices»).':
    'Giọng tiếng Việt của máy Mac này. Thêm giọng tốt hơn ở Cài đặt hệ thống › Trợ năng › Nội dung được đọc › Giọng hệ thống › Quản lý giọng. Apple cấp phép các giọng này cho nội dung cá nhân, phi thương mại (giấy phép macOS, mục «Voices»).',
  'Reading speed': 'Tốc độ đọc',
  'Make voice-over': 'Tạo giọng đọc',
  'Reading the script aloud…': 'Đang đọc lời thành tiếng…',
  '{n}/{max} characters': '{n}/{max} ký tự',
  'Enhanced': 'Nâng cao',
  'Premium': 'Cao cấp',
  'Compact': 'Gọn',
  'Super-compact': 'Siêu gọn',
  'Can Tho': 'Cần Thơ',
  'Hanoi': 'Hà Nội',
  'Ho Chi Minh City': 'TP. Hồ Chí Minh',
  'AI voice-over needs the desktop app: it uses the voices of this Mac.': 'Giọng đọc AI cần app trên máy: nó dùng giọng của máy Mac.',
  'Checking the Vietnamese voices of this Mac…': 'Đang hỏi các giọng tiếng Việt của máy Mac…',
  'AI voice-over uses the voices of macOS — this computer is not a Mac.': 'Giọng đọc AI dùng giọng của macOS — máy này không phải Mac.',
  'This Mac has no Vietnamese voice. Add one in System Settings › Accessibility › Spoken Content › System Voice › Manage Voices.':
    'Máy Mac này chưa có giọng tiếng Việt. Thêm ở Cài đặt hệ thống › Trợ năng › Nội dung được đọc › Giọng hệ thống › Quản lý giọng.',
  'Load a video or choose an output folder first — the voice file is saved next to the project.':
    'Mở video hoặc chọn thư mục xuất trước — file giọng đọc được lưu cạnh dự án.',
  'That voice is no longer on this Mac. Pick another one.': 'Giọng này không còn trên máy Mac. Chọn giọng khác.',
  'The voice produced no sound for this text.': 'Giọng này không đọc ra tiếng nào cho lời này.',
  'Could not write the voice file into the project folder.': 'Không ghi được file giọng đọc vào thư mục dự án.',
  'The voice file came out incomplete.': 'File giọng đọc ra không trọn.',
  'The text is too long.': 'Lời quá dài.',
  'The voices of this Mac did not answer.': 'Bộ giọng của máy Mac không trả lời.',
  'Could not make the voice-over.': 'Không tạo được giọng đọc.',

  /* ── HM-FC-07 · Giữ khung (freeze) đầu/cuối clip ─────────────────────────────────────────
     «Giữ khung» — cùng chữ CapCut Việt dùng cho Freeze. Luôn nói rõ phần giữ im tiếng. */
  'Freeze frame': 'Giữ khung',
  'Holds the first or last frame for up to 10 seconds, like a freeze frame. The held part is silent; music and overlays keep playing along the timeline. The clip gets longer on the timeline and re-encodes.':
    'Đứng hình ở khung đầu hoặc khung cuối, tối đa 10 giây mỗi đầu. Phần giữ im tiếng; nhạc và lớp phủ vẫn chạy theo timeline. Clip dài thêm trên timeline và phải nén lại.',
  'Hold first frame': 'Giữ khung đầu',
  'Hold last frame': 'Giữ khung cuối',
  'The playhead is on the frozen part of {name}. Cut on the moving footage, or change the freeze in the clip panel.':
    'Đầu đọc đang ở phần giữ khung của {name}. Cắt trên đoạn hình chạy, hoặc đổi phần giữ ở bảng clip.',
  'the clip holds a frame - that needs a re-encode': 'clip có giữ khung — phải nén lại',

  /* ── HM-FC-27 · Tiếng của B-roll trộn vào file xuất ─────────────────────────────────────
     Mặc định TẮT (câm như trước). Không hứa «đồng bộ» — chỉ nói cùng khoảng với hình. */
  'B-roll sound': 'Tiếng của B-roll',
  "Mixes the B-roll's own sound into the exported clip, in the same window as its picture. Off keeps it silent.":
    'Trộn tiếng của chính file B-roll vào clip xuất, đúng khoảng hình B-roll hiện. Tắt = B-roll câm như trước.',
  'B-roll "{name}" has no sound track, so its sound is not mixed in.':
    'B-roll «{name}» không có luồng tiếng nên không có gì để trộn.',
  /* SCOPE-FC — bảng scope CHUNG gắn vào khung xem Fast Cut (`cut/components/ScopeKhungXem.tsx`). «Scopes»,
     «Updates on release» và nhãn bốn cách xem đã có ở mảnh retouch — dùng lại, không khai lại. */
  'Scopes of the paused frame — vectorscope with skin tone line, waveform and RGB parade':
    'Scope của khung đang dừng — vectorscope có vạch tông da, dạng sóng và parade RGB',
  'Updates when paused': 'Cập nhật khi dừng',
  'No frame to measure': 'Chưa có khung để đo',
  'This frame cannot be read': 'Không đọc được khung này',
  'Scopes read the paused frame the way the viewer shows it — clip colour, LUT, adjustment layers and effects included; overlays, B-roll, transitions and subtitles are not — sampled at 320 px. They are read-only: nothing here changes the video or the export. While the video plays or a colour slider is being dragged, the scopes hold the last paused frame.':
    'Scope đọc khung đang dừng đúng như khung xem hiện — gồm màu clip, LUT, lớp hiệu chỉnh và hiệu ứng; không gồm lớp phủ, B-roll, chuyển cảnh và phụ đề — lấy mẫu ở 320 px. Chúng chỉ đọc số: không thứ gì ở đây đổi video hay file xuất. Trong lúc phát hoặc kéo một thanh màu, scope giữ khung dừng cuối.',
  /* ── HM-FC-15 + HM-FC-36 + HM-FC-16 · màu nguồn: hàng «Dải màu nguồn» đầu nhóm Hình của bảng thuộc tính
     clip, nhãn HDR trên dòng thông số hàng của hộp RENDER, công tắc «giữ 10-bit» (hộp RENDER + Config Hub). */
  'Source colour range': 'Dải màu nguồn',
  'As flagged': 'Theo cờ file',
  'Limited': 'Hẹp',
  'Full': 'Đủ',
  'Read as limited range, 16-235': 'Đọc như dải hẹp 16–235',
  'Read as full range, 0-255': 'Đọc như dải đủ 0–255',
  'The file says full range (0-255).': 'File khai dải đủ (0–255).',
  'The file says limited range (16-235).': 'File khai dải hẹp (16–235).',
  'The file does not state its range; players read it as limited.': 'File không khai dải; trình phát đọc nó là dải hẹp.',
  '{label} HDR source: brought to BT.709 whenever this clip is re-encoded. A fast copy keeps the HDR file as it is.':
    'Nguồn HDR {label}: tự đưa về BT.709 mỗi khi clip này nén lại. Sao chép nhanh thì giữ nguyên file HDR.',
  '{label} wide-gamut source: brought to BT.709 whenever this clip is re-encoded.':
    'Nguồn gam rộng {label}: tự đưa về BT.709 mỗi khi clip này nén lại.',
  'Applies to all {n} clips from this source. The clip is re-encoded.': 'Áp cho cả {n} clip của nguồn này. Clip sẽ nén lại.',
  'Only for a file that states its range wrongly: blacks crushed or whites clipped after colour means the file is really full range; a grey, washed-out picture means it is really limited. The preview plays the file as it is flagged - only the exported file and the colour swatches change.':
    'Chỉ dùng cho file khai sai dải: sau khi lên màu mà đen bệt hay trắng cháy thì file thật ra là dải đủ; hình xám, bạc màu thì file thật ra là dải hẹp. Khung xem trước vẫn phát theo cờ file — chỉ file xuất và ô mẫu màu đổi.',
  '{label}, kept as is': '{label}, giữ nguyên',
  '{label} → BT.709': '{label} → BT.709',
  '10-bit': '10-bit',
  'Keep 10-bit colour (HEVC Main10)': 'Giữ màu 10-bit (HEVC Main10)',
  'Pick HEVC as the encoder first - 10-bit H.264 does not play on Apple devices.':
    'Chọn bộ nén HEVC trước — H.264 10-bit không phát được trên máy Apple.',
  'Needs the Mac video chip (VideoToolbox). The software HEVC encoder in this build writes 8-bit only.':
    'Cần chip video của máy Mac (VideoToolbox). Bộ nén HEVC phần mềm của bản dựng này chỉ ghi được 8-bit.',
  'Re-encoded clips come out HEVC Main10: smoother skies and skin gradients from 10-bit phone footage, a slightly bigger file. Every clip of the batch gets it, 8-bit sources too, so merged reels join cleanly. Effects that work in 8-bit (colour dials, overlays) still round those clips to 8-bit steps.':
    'Clip nén lại ra HEVC Main10: trời và vùng da chuyển mượt hơn với footage điện thoại 10-bit, file nặng hơn chút. Mọi clip của lô đều ra 10-bit, kể cả nguồn 8-bit, để reel gộp nối liền. Hiệu ứng chạy 8-bit (núm chỉnh màu, lớp phủ) vẫn làm tròn clip ấy về bậc 8-bit.',
  'Takes effect only with HEVC on the Mac video chip - pick HEVC as the encoder in the Render dialog.':
    'Chỉ có tác dụng khi nén HEVC bằng chip video của máy Mac — chọn bộ nén HEVC trong hộp RENDER.',
  // HM-AI-27 — mặt nạ clip «Người»: nút hình thứ sáu + dòng trạng thái tách người (`TrangThaiTachNguoi`).
  'Person (found automatically)': 'Người (tự tách)',
  'Finding the person… {percent}%': 'Đang tách người… {percent}%',
  'Stopped. The mask stays off until the person is found.': 'Đã dừng. Mặt nạ tắt cho tới khi tách xong người.',
  'This engine cannot find people in video yet — update the engine.':
    'Engine này chưa tách được người trong video — hãy cập nhật engine.',
  'The engine is not answering, so the person could not be found.': 'Engine không trả lời nên chưa tách được người.',
  'Could not find the person: {error}': 'Không tách được người: {error}',
  'The person is found in every frame (10 times a second) — the rest goes black. Invert blacks out the person instead.':
    'Người được tách theo từng khung (10 lần mỗi giây) — phần còn lại phủ đen. «Đảo» thì phủ đen chính người.',
  'Waiting for the engine to find the person in this clip…': 'Đang chờ engine tách người trong clip này…',
  // R05 · khoá hàng tiếng trọn (24/09)
  'Every audio track is locked, so nothing was added. Unlock a track and try again.':
    'Mọi hàng tiếng đang khoá nên chưa thêm gì. Mở khoá một hàng rồi thử lại.',
  'Every audio track is locked, so the audio of {tag} was not detached. Unlock a track and try again.':
    'Mọi hàng tiếng đang khoá nên chưa tách tiếng của {tag}. Mở khoá một hàng rồi thử lại.',
  'The music from the last build is on a locked audio track, so nothing was rebuilt. Unlock that track and build again.':
    'Nhạc của lượt dựng trước nằm trên hàng tiếng đang khoá nên chưa dựng lại gì. Mở khoá hàng ấy rồi dựng lại.',
  'Every other row of this lane is locked, so this row was not deleted. Unlock a row first.':
    'Mọi hàng còn lại của làn này đang khoá nên chưa xoá hàng này. Mở khoá một hàng trước.',
  'Unlock the row before deleting it.': 'Mở khoá hàng trước khi xoá.',
  'This track sits on a locked row. Unlock the row to edit it.': 'Dải này nằm trên hàng đang khoá. Mở khoá hàng để sửa.',
  // B-T2 · khoá hàng LỚP PHỦ khớp khối tiếng (25/09)
  'Every overlay track is locked, so nothing was added. Unlock a track and try again.':
    'Mọi hàng lớp phủ đang khoá nên chưa thêm gì. Mở khoá một hàng rồi thử lại.',
  'This layer sits on a locked row. Unlock the row to edit it.': 'Lớp này nằm trên hàng đang khoá. Mở khoá hàng để sửa.',

  /* ── HM-FC-08 · Đường tốc độ (speed ramp) — sáu preset (24/09) ───────────────────────────────────
     Tên preset theo chữ dân dựng phim quen (CapCut Việt: Anh hùng, Viên đạn…). Nói rõ tiếng giữ cao độ. */
  'Speed ramp': 'Đường tốc độ',
  'Changes speed inside the clip: slow at the key moment, normal around it. Picture, sound and subtitles follow one curve, and the sound keeps its pitch. Picking a fixed speed above turns the ramp off.':
    'Đổi tốc độ ngay trong clip: chậm ở khoảnh khắc chính, bình thường quanh nó. Hình, tiếng và phụ đề đi chung một đường; tiếng giữ nguyên cao độ. Chọn một tốc độ cố định ở trên là tắt đường.',
  'Montage': 'Dồn dập',
  'Hero': 'Anh hùng',
  'Bullet': 'Viên đạn',
  'Jump Cut': 'Nhảy cắt',
  'Flash In': 'Lướt vào',
  'Flash Out': 'Lướt ra',
  'Average {rate} · {sec} on the timeline': 'Trung bình {rate} · {sec} trên timeline',
  'Speed ramp, average {rate} — set it in the clip panel on the right.':
    'Đường tốc độ, trung bình {rate} — chỉnh ở bảng clip bên phải.',
  'This clip has a speed ramp, and its audio cannot be moved to the audio track yet. Turn the ramp off first.':
    'Clip này có đường tốc độ nên chưa tách tiếng ra dải Audio được. Tắt đường tốc độ trước.',
  // W03 (HM-FC-08 lát 2): bộ sửa đường «Tuỳ chỉnh» trên đồ thị + lời từ chối khi Nam châm tắt.
  'Drag a point to change the speed. Double-click the graph to add a point; double-click a point in the middle to remove it.':
    'Kéo một chấm để đổi tốc độ. Nhấp đúp lên đồ thị để thêm chấm; nhấp đúp một chấm ở giữa để bỏ nó.',
  'Ramp point {n}': 'Điểm {n} của đường tốc độ',
  // Làn F 26/09: trạng thái bản xem mượt (bản dựng sẵn của clip ramp) dưới đồ thị.
  'Smooth preview ready': 'Bản xem mượt đã sẵn sàng',
  'Preparing smooth preview… playing with speed steps meanwhile': 'Đang chuẩn bị bản xem mượt… tạm phát theo nấc tốc độ',
  'Preview plays with speed steps (may stutter when crossing 2×)': 'Xem thử phát theo nấc tốc độ (có thể khựng khi qua 2×)',
  'Magnet is off, so this speed ramp would run {sec} into the next clip. Nothing was changed - make room after the clip or turn Magnet on.':
    'Nam châm đang tắt nên đường tốc độ này sẽ lấn {sec} sang clip kế. Chưa đổi gì — hãy chừa chỗ sau clip hoặc bật Nam châm.',
  // HM-AI-15 ≡ HM-FC-29 — mặt nạ clip «Vật (bám theo)»: ô hình thứ tám (năng lực trung thực), dòng trạng thái
  // (`TrangThaiBamVat`) và lớp chấm điểm trên khung xem (`ChamDiemVat`).
  'Object (tracked)': 'Vật (bám theo)',
  'Object (tracked) — unavailable: {reason}': 'Vật (bám theo) — chưa dùng được: {reason}',
  'checking the engine…': 'đang hỏi engine…',
  'the object-selection weights (SAM 2.1) are not installed — download them in Config Hub › Retouch › Select region':
    'máy chưa có trọng số chọn vùng SAM 2.1 — tải ở Trung tâm cấu hình › Retouch › Chọn vùng',
  'this engine cannot track objects yet — update the engine': 'engine này chưa bám được vật — hãy cập nhật engine',
  'the engine is not answering': 'engine không trả lời',
  'Edit points': 'Sửa điểm',
  'Pick the object': 'Chấm vật',
  'Track the object': 'Bám theo',
  'Click the object in the viewer (playhead on this clip). Option-click marks what is not the object; click a point again to remove it.':
    'Bấm lên vật trên khung xem (đầu phát trên clip này). ⌥-bấm đánh dấu phần KHÔNG phải vật; bấm lại một điểm để xoá.',
  'Object tracking needs the object-selection weights (SAM 2.1), which are not installed — download them in Config Hub › Retouch › Select region. The mask stays off.':
    'Bám vật cần trọng số chọn vùng SAM 2.1 mà máy chưa có — tải ở Trung tâm cấu hình › Retouch › Chọn vùng. Mặt nạ đang tắt.',
  'This engine cannot track objects yet — update the engine.': 'Engine này chưa bám được vật — hãy cập nhật engine.',
  'The engine is not answering, so the object could not be tracked.': 'Engine không trả lời nên chưa bám được vật.',
  'Choose the object to follow: press Pick the object, then click it in the viewer.':
    'Chọn vật cần bám: bấm «Chấm vật» rồi bấm lên vật trên khung xem.',
  'The picked frame is outside this clip now — pick the object again.': 'Khung đã chấm giờ nằm ngoài clip — chấm lại vật.',
  'Tracking the object… {percent}%': 'Đang bám vật… {percent}%',
  'Stopped. The mask stays off until the object is tracked.': 'Đã dừng. Mặt nạ tắt cho tới khi bám xong vật.',
  'Could not track the object: {error}': 'Không bám được vật: {error}',
  'Followed from {from} to {to} of the clip; outside that the object was lost (covered or out of frame), so those frames show no object.':
    'Bám được từ {from} tới {to} của clip; ngoài khoảng ấy vật bị mất (bị che hoặc ra khỏi khung) nên các khung đó không có vật.',
  'The object is followed in every frame (10 times a second) — the rest goes black. Invert blacks out the object instead.':
    'Vật được bám theo từng khung (10 lần mỗi giây) — phần còn lại phủ đen. «Đảo» thì phủ đen chính vật.',
  'Waiting for the engine to track the object in this clip…': 'Đang chờ engine bám vật trong clip này…',
  'Pick the object: click to add a point, Option-click for what is not the object':
    'Chấm vật: bấm để thêm điểm, ⌥-bấm cho phần không phải vật',
  'The points are on the frame at {time} — clicking here starts over on this frame.':
    'Các điểm nằm ở khung {time} — bấm ở đây là chấm lại từ khung này.',
  'Finding the object in this frame…': 'Đang tìm vật trong khung này…',
  'Could not preview the object: {error}': 'Không xem trước được vật: {error}',

  /* ── Gợi ý chữ bằng mô hình ngôn ngữ trên máy — lát 2: sinh + huỷ (HopMauDung, HM-AI-20) ── */
  'Stop suggesting': 'Dừng gợi ý',
  'Suggest text for “{field}” with local AI': 'Gợi ý chữ cho «{field}» bằng AI trên máy',
  'Writing suggestions for “{field}”…': 'Đang viết gợi ý cho «{field}»…',
  'Suggestions for “{field}”': 'Gợi ý cho «{field}»',
  'A suggestion is already being written.': 'Đang viết một lượt gợi ý rồi.',
  'The local text runtime could not load the model.': 'Bộ chạy chữ trên máy không nạp được mô hình.',
  'The local text model took too long to load.': 'Mô hình chữ trên máy nạp quá lâu.',
  'The model answered in the wrong shape — try again.': 'Mô hình trả lời sai khuôn — thử lại.',
  'Every suggestion broke a rule (invented numbers, too long…) — try again.':
    'Gợi ý nào cũng phạm luật (bịa số, quá dài…) — thử lại.',
  'Could not write a suggestion — try again.': 'Không viết được gợi ý — thử lại.',
  /* ── Làn F2 26/09: `WS-FAST-CUT-TIMELINE.md` §2.2 — nam châm tắt + đổi tốc độ làm lấn ⇒ từ chối, mời Ripple chủ ý ── */
  'Magnet is off, so {rate} would run this clip {sec} into the next one. Nothing was changed - make room after the clip, or choose Ripple to push the later clips along.':
    'Nam châm đang tắt nên {rate} sẽ làm clip này lấn {sec} sang clip kế. Chưa đổi gì — hãy chừa chỗ sau clip, hoặc chọn Ripple để đẩy các clip sau lùi theo.',
  'Not enough room: the clip would run {sec} into the next one.': 'Không đủ chỗ: clip sẽ lấn {sec} sang clip kế.',
  'Push every later clip along by the extra length; gaps between them stay.':
    'Đẩy mọi clip sau lùi đúng phần dài thêm; khe giữa chúng giữ nguyên.',
  'Ripple': 'Ripple',
  /* ── Làn F2 26/09: `WS-FAST-CUT-TIMELINE.md` §1.2 — dự án hỏng: mở thường nguyên khối, «Tạo bản cứu» là hành động riêng ── */
  'clip «{tag}» used a source entry that was left out': 'clip «{tag}» dùng một nguồn đã bị bỏ',
  'Make a recovery copy': 'Tạo bản cứu',
  'Recovery copy of {name}': 'Bản cứu của {name}',
  'Left out ({count}):': 'Phần bị bỏ ({count}):',
  'Recovery copy written to {path} - {count} broken item(s) left out, listed in {report}. The original file was not changed.':
    'Đã ghi bản cứu vào {path} — bỏ {count} phần hỏng, liệt kê trong {report}. Bản gốc không bị đổi.',
  'Could not make a recovery copy of {name}: {error}': 'Không tạo được bản cứu của {name}: {error}',

  /* ── Lô F3 26/09 · TAY-A3 hạ stereo tường minh + TAY-A24 cảnh báo B-roll đứng hình trong hộp RENDER ── */
  'Downmix surround sound to stereo': 'Hạ tiếng vòm về stereo',
  '{count} B-roll(s) run past the end of their file - the last part will be a frozen frame':
    '{count} B-roll dài quá hết file — đoạn cuối sẽ là hình đóng băng',
  'Fix': 'Sửa',

  /* ── F2 26/09 · hạ tiếng vòm là lựa chọn TƯỜNG MINH: clip chỉ có hiệu ứng tiếng gốc giữ 5.1; trộn / reel chuẩn hoá ⇒ chặn RENDER ── */
  'Off: surround sound keeps every channel (5.1 at 512 kbps), also with volume, fade, noise reduction or speed on the clip. Music, B-roll sound and merged reels that mix it down cannot render until you switch this on. On: every re-encoded clip is downmixed. Copied clips always keep their sound untouched.':
    'Tắt: tiếng vòm giữ đủ mọi kênh (5.1 ở 512 kbps), kể cả khi clip có âm lượng, fade, khử ồn hay tốc độ. Nhạc, tiếng B-roll và reel ghép phải trộn tiếng về stereo thì chưa render được cho tới khi bật mục này. Bật: mọi clip nén lại đều hạ về stereo. Clip chép thẳng luôn giữ nguyên tiếng.',
  'Surround sound cannot be kept in {count} file(s): {reasons}. Switch on "Downmix surround sound to stereo" under Advanced to render them in stereo, or take those off the clips.':
    'Tiếng vòm không giữ được ở {count} file: {reasons}. Bật «Hạ tiếng vòm về stereo» trong Nâng cao để render chúng ở stereo, hoặc gỡ những thứ ấy khỏi clip.',
  'music or B-roll sound is mixed in': 'có trộn nhạc hay tiếng B-roll',
  'merged reels even out the sound of their pieces (several sources, transitions or sound effects on some pieces)':
    'reel ghép chuẩn hoá tiếng các mảnh (nhiều nguồn, chuyển cảnh hay hiệu ứng tiếng ở một số mảnh)',
  'a merged reel has a music bed': 'reel ghép có nhạc nền',
  'a merged reel is loudness-levelled': 'reel ghép được chuẩn âm lượng',

  /* ── Tự hạ nhạc khi có lời (Audio Ducking) ── */
  'Auto-duck under speech': 'Tự hạ khi có lời',
  'Generates smooth volume keyframes whenever subtitles, speech regions or detached dialogue overlap this track. You can drag or clear the keyframes afterwards.':
    'Tạo các mốc giảm âm lượng mượt mỗi khi phụ đề, vùng lời nói hoặc tiếng tách ra chồng lên dải nhạc này. Sau đó vẫn kéo chỉnh hoặc xoá mốc được.',
  'Duck depth': 'Mức hạ nhạc',
  'No speech, subtitles or detached dialogue overlap this music track yet.':
    'Chưa có phụ đề, vùng lời nói hay dải tiếng tách nào chồng lên dải nhạc này.',
  'Ducked music across {n} speech section(s) ({db} dB).':
    'Đã hạ nhạc theo {n} đoạn lời nói ({db} dB).',
  'Clear keyframes': 'Xoá mốc âm lượng',
  'Auto-duck music': 'Tự hạ nhạc theo lời',
  'Clear volume curve': 'Xoá đường âm lượng',
};
