/**
 * MẢNH TỪ ĐIỂN VI — VÙNG «CONFIG HUB & MODEL» (tách 04/09/2026).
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

export const VI_MANH_HUB: Record<string, string> = {
  /* ── CÂU LỖI TẢI MODEL — MỘT CÂU CHO MỖI MÃ (12/09, phát hiện C41) ─────────────────────
     Trước hôm nay bảy thẻ Retouch in ĐÚNG MỘT câu cho NĂM mã lỗi, và hai ca câu ấy nói dối:
     đĩa đầy thì chưa tải một byte nào mà màn hình hứa «tiếp tục từ chỗ đang dở», sai băm thì
     Rust vừa XOÁ bản tải dở mà màn hình vẫn hứa nối tiếp. Bảng chọn câu ở
     `lib/model/loiTaiCopy.ts`, canh bởi `check:model:loitai`.
     Khoá cũ «The download stopped before finishing…» ở `i18n.ts` được DÙNG LẠI cho ca
     `thieu-byte` (ở đó nó đúng) — không khai lại ở đây, luật MỘT KHOÁ MỘT NHÀ. */
  'Not enough room in the model folder — {conLai} still to download but only {trong} free. Free up space, then press Retry.':
    'Thư mục model không đủ chỗ — còn {conLai} phải tải mà chỉ trống {trong}. Dọn bớt chỗ rồi bấm Tải lại.',
  'The downloaded file did not match its signature, so it was removed — Retry starts over and downloads {tong} again.':
    'File tải về không khớp chữ ký nên đã bị xoá — bấm Tải lại là tải lại {tong} từ đầu.',
  'The downloaded file did not match its signature, so it was removed — Retry starts the download over from the beginning.':
    'File tải về không khớp chữ ký nên đã bị xoá — bấm Tải lại là tải lại từ đầu.',
  'The download could not finish — check the network, then press Retry to continue from where it left off.':
    'Không tải xong được — xem lại mạng rồi bấm Tải lại để tiếp tục từ chỗ đang dở.',
  'The downloader could not start on this machine — restart the app, then press Retry.':
    'Bộ tải không khởi động được trên máy này — mở lại app rồi bấm Tải lại.',

  /* ── Từ vựng trạng thái — MỘT KIỂU VIẾT, CÂU THƯỜNG (đổi 07/09 v8, lệnh Boss) ─────────
     Trước hôm nay bộ này viết HOA («INSTALLED», «READY») trong khi chip trạng thái của khối
     tổng quan engine — thêm ở v7 — viết thường («Ready»). Hai kiểu viết cho cùng một vai, đứng
     cách nhau vài chục pixel trong cùng một tab. Boss: «cần quy định lại 1 dạng viết là viết
     thường (vd: Ready) chứ ko phải cái viết hoa và cái viết thường».
     KHOÁ LÀ CHÍNH CHỮ TIẾNG ANH, nên đổi kiểu viết là đổi khoá — mọi lời gọi `t('INSTALLED')`
     đã đổi cùng lượt, kể cả trong gate `verify-ui-shell.ts` (bảng state → nhãn). Giá trị trạng
     thái NỘI BỘ (`status === 'READY'` ở `BangTomTatDuAn`) KHÔNG đổi: đó là dữ liệu, không phải chữ. */
  'Waiting': 'Đang chờ',
  'Missing': 'Thiếu',
  'Moving…': 'Đang dời…',
  'Fast only': 'Chỉ nhanh',

  /* ── Drawer + thẻ Trung tâm cấu hình ───────────────────────────────────────────────── */
  'Config Hub': 'Trung tâm cấu hình',
  'Face overlay': 'Lớp phủ khuôn mặt',
  'Fast Cut': 'Fast Cut',
  'MiniMax': 'MiniMax',
  'Retouch': 'Retouch',
  'Free up disk space': 'Giải phóng dung lượng',
  'Maintenance & logs': 'Bảo trì & nhật ký',
  'Unfinished features': 'Chức năng chưa hoàn thiện',
  'API': 'API',

  /* ── Năm section ───────────────────────────────────────────────────────────────────── */
  'Engine & model': 'Engine & model',
  'Folders': 'Thư mục',
  'Defaults': 'Mặc định',
  /* ── Bốn tab của Config Hub (design lại 05/09, feedback mục 3) ──────────────────────── */
  'Config Hub sections': 'Các mục của Trung tâm cấu hình',
  'Parameters the render actually runs on: the shoot-log columns, the watermark scan and the highlight builder.':
    'Tham số mà lượt render thật sự chạy trên đó: cột nhật ký quay, lượt quét watermark và bộ dựng highlight.',
  /* ── Thiết kế trang album (07/09 v11) ─────────────────────────────────────────────── */
  'Page design': 'Thiết kế trang',
  'Gutter': 'Khe giữa ảnh',
  'Cell border': 'Viền ô',
  'Page background': 'Nền trang',
  'Apply to all pages': 'Áp cho mọi trang',
  'Move page up': 'Đưa trang lên trước',
  'Move page down': 'Đưa trang xuống sau',
  /* ── Màu giao diện (07/09 v9) ─────────────────────────────────────────────────────── */
  'Interface colour': 'Màu giao diện',
  'Custom colour': 'Màu tuỳ chọn',
  'Changes the accent colour across the whole app. Light and dark each get their own shades, worked out from the colour you pick.':
    'Đổi màu nhấn của cả app. Nền sáng và nền tối mỗi bên một bộ sắc độ, suy ra từ màu bạn chọn.',
  /* ── Màn Album (07/09 v8) ─────────────────────────────────────────────────────────── */
  'Grid 5': 'Lưới 5',
  'Grid 6': 'Lưới 6',
  'List': 'Danh sách',
  'Album layout': 'Kiểu bày album',
  'Engine overview': 'Tổng quan engine',
  'Video downloader': 'Bộ tải video',
  'For videos that need an account': 'Cho video cần đăng nhập',
  'Update when convenient': 'Nên cập nhật khi tiện',
  'Ready': 'Sẵn sàng',
  'AI models': 'Model AI',
  '{n} models': '{n} model',
  '{n} packs': '{n} gói',
  'Cutting & timeline': 'Cắt & timeline',
  'Adding links': 'Thêm link',
  'Build': 'Bản dựng',
  'Released': 'Phát hành',
  'Pinned revision': 'Revision ghim',
  'Browser cookies': 'Cookie trình duyệt',
  'The app asks before adding a link it finds. It never adds anything on its own.': 'App hỏi trước khi thêm link tìm thấy. Không bao giờ tự thêm.',

  /* ── ModelCard / ModelRootRow / ConfirmDownloadDialog ───────────────────────────────── */
  'Resume': 'Tiếp tục',
  'Delete…': 'Xoá…',
  'Keep': 'Giữ lại',
  'Use another model…': 'Dùng model khác…',
  'Delete {name} from disk?': 'Xoá {name} khỏi đĩa?',
  'Frees {size}. Download it again from here when you need it.': 'Giải phóng {size}. Cần lại thì tải về từ đây.',
  'Not chosen': 'Chưa chọn',
  'Download {name}?': 'Tải {name}?',
  /* «Dung lượng» cho một số BYTE, không phải «Cỡ» — `Size`/«Cỡ» là nhãn của kênh CỠ lớp phủ
     (phần trăm chiều cao khung hình). Hai nghĩa, hai khoá; dùng chung một khoá là chỗ mà
     lượt dọn 12/09 vừa gỡ ra được rồi suýt đặt lại vào chỗ khác. */
  'File size': 'Dung lượng',
  'Needs': 'Cần thêm',
  'Free after download': 'Còn trống sau khi tải',
  'License': 'Giấy phép',
  'I accept the license': 'Tôi chấp nhận giấy phép',
  'A download is running — wait for it to finish first.': 'Đang có lượt tải — đợi xong trước.',
  'Not enough free space on that drive.': 'Ổ đĩa không đủ chỗ trống.',
  'MiniMax H3 model license': 'Giấy phép model MiniMax H3',

  /* ── sd.cpp (Retouch) ──────────────────────────────────────────────────────────────── */
  'Image generation (sd.cpp)': 'Sinh ảnh (sd.cpp)',
  'Image generation in the AI tab': 'Sinh ảnh ở tab AI',
  'Needs about 16 GB of free RAM while generating.': 'Cần ~16 GB RAM trống khi sinh ảnh.',
  'The image-generation weights (~7 GB) live outside the app, next to the MiniMax packs, so an app update never re-downloads them.': 'Trọng số sinh ảnh (~7 GB) nằm ngoài app, cạnh gói MiniMax, nên cập nhật app không phải tải lại.',

  /* ── Fast Cut ──────────────────────────────────────────────────────────────────────── */
  'Speech model (whisper)': 'Model nghe (whisper)',
  'Auto subtitles': 'Phụ đề tự động',
  'The file on disk has the wrong size — download it again.': 'File trên đĩa sai kích thước — tải lại.',
  'Needs about {gb} GB of free RAM while transcribing.': 'Cần ~{gb} GB RAM trống khi nghe ra chữ.',
  'Speech models live outside the app, so an app update never re-downloads them. Move… copies the files, then removes the old copy.': 'Model nghe nằm ngoài app nên cập nhật app không phải tải lại. Dời… chép file sang chỗ mới rồi xoá bản cũ.',
  'Clips are written here.': 'Clip được ghi vào đây.',
  'Cut mode for this session': 'Chế độ cắt cho phiên này',
  'A copy cut can only begin on a keyframe, so a clip may open up to one keyframe interval early. The end is always exact. Nothing is re-encoded.': 'Cắt copy chỉ bắt đầu được ở keyframe, nên clip có thể mở sớm tối đa một quãng keyframe. Điểm cuối luôn chính xác. Không encode lại.',
  'Shoot log columns': 'Cột nhật ký quay',
  'threshold {n}': 'ngưỡng {n}',
  '{n} frames': '{n} khung',
  'auto bpm': 'bpm tự dò',

  /* ── Nhật ký engine (04/09) — thẻ «Bảo trì & nhật ký» ───────────────────────────────── */
  'Engine log folder': 'Thư mục nhật ký engine',
  'Not written yet': 'Chưa ghi dòng nào',
  'Only inside the app': 'Chỉ có trong app',
  'The engine writes engine.log here: four levels, rotated over 5 files × 2 MB. Client photo paths are cut down to the filename and tokens are masked before anything is written.': 'Engine ghi engine.log ở đây: bốn cấp độ, xoay vòng 5 file × 2 MB. Đường dẫn ảnh của khách chỉ còn tên file và token bị che TRƯỚC khi ghi.',
  'Show the folder above in Finder': 'Hiện thư mục trên trong Finder',
  '{n} log files · {size} in total': '{n} file nhật ký · tổng {size}',
  /* ── Kho trọng số PHÓNG TO AI (04/09) — thẻ Retouch, `MO_TA_KHO.esrgan` ───────────────── */
  'Enlarge ×2/×4 on export': 'Phóng to ×2/×4 khi Xuất',
  'Only ×{list} works — still missing: {files}': 'Mới dùng được ×{list} — còn thiếu: {files}',
  'Two photo ONNX files (~64 MB each) and one video ONNX file (~5 MB) live outside the app, next to the image-generation weights, so an app update never re-downloads them.': 'Hai file ONNX cho ảnh (~64 MB mỗi cái) và một file ONNX cho video (~5 MB) nằm ngoài app, cạnh trọng số sinh ảnh, nên cập nhật app không tải lại chúng.',
  'Video (MiniMax)': 'Video (MiniMax)',
  'Photo ×2/×4 ready — MiniMax AI video upscaling still needs {file}': 'Ảnh ×2/×4 đã dùng được — phóng to video bằng AI của MiniMax còn cần {file}',
  /* ── Kho trọng số DÒ VẬT THỂ (04/09) — thẻ Retouch, `MO_TA_KHO.yolox` ─────────────────── */
  'Object finding': 'Dò vật thể',
  /* NGẮN dưới 25 ký có chủ ý: `check:chu` đếm mọi chuỗi ≥ 25 ký hiện thường trực ở Config Hub
     Retouch vào một trần 325 ký, và bản dài hơn của câu này đã đẩy màn lên 345. Câu đầy đủ
     («bấm một vật là mặt nạ điền sẵn») nằm ở chính chỗ dùng, trong tab AI. */
  'Fills the erase mask': 'Điền sẵn mặt nạ xoá',
  'Text-prompted detection is the card right below.': 'Dò theo mô tả là thẻ ngay dưới.',
  /* ── Kho trọng số DÒ THEO MÔ TẢ (05/09) — thẻ Retouch, `MO_TA_KHO.gdino`. Hai chuỗi đầu dưới 25
     ký có chủ ý — cùng trần `check:chu` với các thẻ trên; hai chuỗi dài chỉ hiện khi đã cài /
     khi mở thư mục gập. (Trước 06/09 là BỐN: «Text finder» và «2 files» rời mặt chính ở vòng 4
     CH-01 — sự thật kỹ thuật xuống khối chi tiết — và khoá dịch của chúng nằm lại tới lượt dọn
     này.) ── */
  'Find by description': 'Dò theo mô tả',
  'Type what to erase': 'Gõ thứ cần xoá',
  'Finds things the 80-class detector cannot name — glasses, a microphone, a hand.':
    'Tìm được thứ bộ dò 80 lớp không gọi tên nổi — kính, micro, bàn tay.',
  'One ONNX file plus the BERT vocabulary live outside the app, next to the other weights, so an app update never re-downloads them.':
    'Một file ONNX cùng bảng chữ BERT nằm ngoài app, cạnh các trọng số khác, nên cập nhật app không tải lại chúng.',
  'One ONNX file lives outside the app, next to the other weights, so an app update never re-downloads it.': 'Một file ONNX nằm ngoài app, cạnh các trọng số khác, nên cập nhật app không tải lại nó.',
  /* ── Kho trọng số CHỌN VÙNG (04/09 chiều) — thẻ Retouch, `MO_TA_KHO.sam` ─────────────────
     BỐN chuỗi, và cả bốn đều DƯỚI 25 ký có chủ ý: `check:chu` gộp mọi chuỗi ≥ 25 ký hiện
     thường trực ở Config Hub Retouch vào một trần 325 ký, và thẻ này là thẻ thứ SÁU đứng chung
     màn ấy. Câu đầy đủ (nó làm gì, chấm thế nào) nằm ở chính chỗ dùng, trong tab AI. */
  'Region picking': 'Chọn vùng',
  'Picker': 'Bộ chọn',
  '{n} of {m} missing': 'thiếu {n}/{m}',
  'Click-tight erase masks': 'Mặt nạ ôm sát vật',
  /* Chuỗi này ≥ 25 ký nhưng KHÔNG vào trần `check:chu`: `ModelCard` chỉ vẽ nó khi thẻ ở trạng
     thái «chưa cài», tức là nó không đứng THƯỜNG TRỰC trên màn của một máy đã tải xong. */
  'The brush still works without it — this only fills the mask for you.': 'Không có nó thì cọ vẫn chạy — nó chỉ điền sẵn mặt nạ hộ.',
  'Four ONNX files live outside the app, next to the other weights, so an app update never re-downloads them.': 'Bốn file ONNX nằm ngoài app, cạnh các trọng số khác, nên cập nhật app không tải lại chúng.',
  /* ── Kho trọng số PHỤC HỒI CHI TIẾT (04/09) — thẻ Retouch, `MO_TA_KHO.facerestore` ────── */
  /* Nhãn của KHỐI — chữ thường vì `SectionLabel` tự viết hoa. Cả ba chuỗi dưới đây đều dưới 25
     ký có chủ ý: `check:chu` gộp mọi chuỗi ≥ 25 ký hiện THƯỜNG TRỰC ở Config Hub Retouch vào một
     trần chung, và thẻ này là thẻ thứ NĂM đứng chung màn ấy. Câu dài (nó làm gì, tốn bao lâu)
     nằm ở chỗ dùng — tooltip của nhóm trong tab Chỉnh chân dung. */
  'Detail restoration': 'Phục hồi chi tiết',
  'Face + skin detail knobs': 'Mở hai núm phục hồi',

  /* ── Hệ thống › Khởi động lại engine, bản cho Download/MiniMax (05/09, R-12) ─────────────
     Vế «ảnh đang xem giữ nguyên, khung mới dựng lại» là chuyện của Retouch; hai workspace kia
     không có ảnh nào đang xem. */
  'Stop the Python engine and start it again — use after updating the app so the engine picks up new code. Takes a few seconds.':
    'Tắt engine Python rồi mở lại — dùng sau khi cập nhật app để engine nạp mã mới. Mất vài giây.',
  /* ══ VÒNG 3, MỤC 2 — BẢNG DẪN ĐƯỜNG THAY CÂU «CHƯA KÊ: 9 NHÓM» ═══════════════════════════
     Câu trên còn trong từ điển vì bản dựng cũ vẫn có thể gọi nó; màn hình 2.5 thì không.
     Mỗi khoá dưới đây là một ĐÍCH THẬT — xem `lib/hubDich.ts`. */
  'Configured elsewhere': 'Chỉnh ở nơi khác',
  'No setting yet — this engine runs on fixed values.':
    'Chưa có chỗ chỉnh — engine này chạy bằng giá trị cố định.',
  'Engine & model › AI upscaling': 'Engine & model › Phóng to bằng AI',
  'Engine & model › Models shipped inside the app': 'Engine & model › Model đóng kèm bản cài',
  'Engine & model › Image generation (sd.cpp)': 'Engine & model › Sinh ảnh (sd.cpp)',
  'Defaults › Export': 'Mặc định › Xuất ảnh',
  'Defaults › Face overlay': 'Mặc định › Lớp phủ khuôn mặt',
  'System › Free up disk space': 'Hệ thống › Giải phóng dung lượng',
  'System › Maintenance & logs': 'Hệ thống › Bảo trì & nhật ký',
  'Download, delete or move the Real-ESRGAN weights; ×2/×4 is switched on per batch in the Export dialog.':
    'Tải, xoá hoặc dời trọng số Real-ESRGAN; bật ×2/×4 cho từng lô ở hộp thoại Xuất.',
  'Seven files inside the installer: name, size, licence and whether each is on disk.':
    'Bảy file nằm trong bản cài: tên, dung lượng, giấy phép, và file nào đang có trên đĩa.',
  'The heavy local AI stores — generation weights and the detail-restoration model.':
    'Hai kho AI nặng chạy tại máy — trọng số sinh ảnh và model phục hồi chi tiết.',
  'Output folder, file format and JPEG quality — the same settings the Export dialog and ⌘E use.':
    'Thư mục xuất, định dạng và chất lượng JPEG — đúng bộ mà hộp thoại Xuất và ⌘E dùng.',
  'The diagnostic layers drawn over the face. They change what you see, never the exported pixels.':
    'Các lớp phủ chẩn đoán vẽ lên khuôn mặt. Chúng đổi thứ Đại ca THẤY, không đổi pixel xuất ra.',
  'What the engine is holding in RAM, and the button that hands it back.':
    'Engine đang giữ bao nhiêu RAM, và nút nhả nó ra.',
  'Log detail, the log folder, and the bundle the “Collect logs” button writes to the Desktop.':
    'Mức chi tiết nhật ký, thư mục log, và gói mà nút «Gom log để gửi» ghi ra Desktop.',

  /* ── Mặc định › Xuất ảnh (nhóm `export`) ─────────────────────────────────────────────── */
  'Where every batch lands unless the Export dialog says otherwise. The same setting ⌘E uses, so it is worth setting once.':
    'Nơi mọi lô rơi vào, trừ khi hộp thoại Xuất chỉ chỗ khác. Đúng thiết lập mà ⌘E dùng — đặt một lần là xong.',
  'Where batches land and in what format. The Export dialog can still override any of it for one batch; this is what it starts from.':
    'Lô ảnh rơi vào đâu và ở định dạng nào. Hộp thoại Xuất vẫn đè được cho từng lô; đây là chỗ nó bắt đầu.',
  /* «Desktop» giữ nguyên: đó là TÊN thư mục macOS hiện trong Finder, không phải một từ để dịch —
     dịch nó thành «Màn hình nền» là chỉ người dùng tới một thư mục không tồn tại. */
  'Desktop': 'Desktop',
  'File format': 'Định dạng file',
  'Smallest files — the studio default': 'File nhẹ nhất — mặc định của studio',
  'Lossless, keeps transparency — much larger files': 'Không mất dữ liệu, giữ nền trong — file nặng hơn nhiều',
  '16-bit, for print and further editing': '16-bit, để in và chỉnh tiếp',
  'Below 85 the 8×8 block artefacts show at hair edges and eyelids on a large portrait.':
    'Dưới 85, vết nén ô 8×8 bắt đầu thấy được ở biên tóc và mí mắt trên ảnh chân dung khổ lớn.',

  /* ── Hệ thống › cấp độ nhật ký (nhóm `logging`) ──────────────────────────────────────── */
  'Log detail': 'Mức chi tiết nhật ký',
  'How much the engine writes to engine.log. DEBUG is for chasing a bug — it fills the 5 × 2 MB rotation in minutes, so put it back on INFO afterwards.':
    'Engine ghi bao nhiêu vào engine.log. DEBUG là để truy một lỗi — nó lấp đầy 5 × 2 MB trong vài phút, xong việc thì trả về INFO.',
  '{env} is set in this session — it wins over the saved setting.':
    '{env} đang được đặt ở phiên này — nó thắng thiết lập đã lưu.',
  'The engine did not accept that log level.': 'Engine không nhận cấp độ nhật ký đó.',

  /* ── Engine & model › hàng model gọn (mục 3): runtime sd.cpp KHÁC trọng số ───────────── */
  'sd.cpp Metal runtime is missing': 'thiếu bộ chạy sd.cpp Metal',

  /* ══ VÒNG 4, CH-01 — «THƯ MỤC & CHI TIẾT KỸ THUẬT»: MỘT ĐỊA CHỈ CHO SỰ THẬT KỸ THUẬT ═════
     Sáu nhãn micro-caps dưới đây là toàn bộ từ vựng của khối `ChiTietKho`. Chúng NGẮN có chủ
     ý — một `StatRow` trong drawer 448 px chỉ có ~150 px cho nhãn — và chúng KHÔNG vào trần
     `check:chu`: khối gập đóng sẵn nên chữ trong đó không đứng thường trực trên màn. */
  /* 18 KÝ, DƯỚI 25 CÓ CHỦ Ý — và đó là một luật, không phải một mẹo lách gate. Dòng `summary`
     của một `Disclosure` là NHÃN của một control (bấm vào là mở ra), nên nó phải đọc như một
     nhãn; `check:chu` đếm mọi chuỗi ≥ 25 ký có dấu cách là VĂN XUÔI THƯỜNG TRỰC, và bản dài
     («Thư mục & chi tiết kỹ thuật», 27 ký) đã đẩy Config Hub Retouch 276 → 303 / trần 290 và
     Fast Cut 293 → 320 / trần 310 — bảy khối cùng một nhãn nhưng máy đếm gộp trùng nên chỉ tính
     một lần. Đợt này đi DỌN chữ ở mặt chính; kết thúc bằng một cái trần cao hơn là đi ngược. */
  'Folder & technical details': 'Thư mục & kỹ thuật',
  'Packs': 'Số gói',
  'Architecture': 'Kiến trúc',
  'Files': 'Số file',
  'Runtime': 'Bộ chạy',
  'Scales': 'Tỉ lệ',
  'Classes': 'Số lớp',
  'Engine binary': 'File chạy engine',

  /* ══ VÒNG 4, CH-02 — BỐN HUB MỘT NGÔN NGỮ ═══════════════════════════════════════════════
     «Model packs» là nhãn mục của hai gói MiniMax, đối xứng với «Model AI · 7» của Retouch.
     Hai khả năng dưới nó là VAI CHÍNH của hai thẻ (khuôn ② của §Q10) — tên gói («Core Video
     Pack») và mã («FL2VA») không mất, chúng xuống dòng danh tính. */
  'Model packs': 'Gói model',
  'Image engine knobs': 'Núm engine ảnh',
  'Every knob the image engine exposes, grouped the way the engine groups them. Changes here apply to the next render; nothing is written until you press Save.':
    'Mọi núm mà engine ảnh chìa ra, xếp đúng cách engine xếp chúng. Đổi ở đây có hiệu lực từ lượt dựng sau; chưa gì được ghi cho tới khi bấm Lưu.',
  'Video generation': 'Sinh video',
  'Generate from a reference': 'Sinh theo tham chiếu',
  /* Câu ở chấm «?» của mục «Nâng cao» (Fast Cut) — KHÔNG thường trực, nên không vào trần
     `check:chu`; nó trả lời «ba cái chevron này là gì» ở một tab trước đây mở thẳng vào chúng. */

  /* ── Engine & model › model đóng kèm bản cài (nhóm `ai_models`) ──────────────────────── */
  'Models shipped inside the app': 'Model đóng kèm bản cài',
  'These ship inside the installer — nothing to download, delete or move.':
    'Chúng nằm sẵn trong bản cài — không có gì để tải, xoá hay dời.',
  '{n} model files are missing — reinstall the app to get them back.':
    'Thiếu {n} file model — cài lại app để lấy về.',

  /* ── HM-AI-20 · CHỮ AI CHẠY TRÊN MÁY (lát 1) — `lib/llm/hopDong.ts` `CAU_LY_DO_LLM` ── */
  'Local text AI': 'Chữ AI trên máy',
  'Needs llama.cpp': 'Cần llama.cpp',
  'Text model missing': 'Thiếu model chữ',
  'Checking the local text model…': 'Đang hỏi mô hình chữ trên máy…',
  'Needs the local text runtime (llama.cpp) — this build does not ship it yet.':
    'Cần bộ chạy chữ trên máy (llama.cpp) — bản cài này chưa có.',
  'Needs the text model — download it in Config Hub (Retouch) › AI models › Image generation (sd.cpp).':
    'Cần model chữ — tải ở Trung tâm cấu hình (Retouch) › Model AI › Sinh ảnh (sd.cpp).',

  /* ── Mặc định › Luật EXIF → preset (HM-RT-26) — `hub/LuatExifBlock.tsx`. Câu dài nằm sau chấm «?»,
     không thường trực (trần `check:chu`). «Lens» đã là «Áp tròng» của tab Trang điểm ⇒ khoá riêng
     «Camera lens». */
  'Auto presets on import': 'Tự áp preset khi nhập ảnh',
  'When photos are added, each rule whose camera, serial, lens, ISO, aperture, focal length or folder matches applies its presets — only to photos nobody has edited yet, as one undo step. Rules run top to bottom; a later rule wins on the same tab.':
    'Khi thêm ảnh, luật nào khớp máy, seri, ống kính, ISO, khẩu, tiêu cự hoặc thư mục sẽ áp preset của nó — chỉ cho ảnh chưa ai chỉnh, gộp thành một bước hoàn tác. Luật chạy từ trên xuống; cùng một tab thì luật sau thắng.',
  'This engine cannot read camera data in batches — only folder rules will match.':
    'Engine này chưa đọc được thông số chụp cả lô — chỉ luật theo thư mục khớp được.',
  'Add rule': 'Thêm luật',
  'Rule {n}': 'Luật {n}',
  'Every photo': 'Mọi ảnh',
  'Pick a preset to make it work': 'Chọn preset để luật chạy',
  'Turn rule on': 'Bật luật',
  'Turn rule off': 'Tắt luật',
  'Edit rule': 'Sửa luật',
  'Delete rule': 'Xoá luật',
  'Delete rule «{name}»?': 'Xoá luật «{name}»?',
  'Photos it already changed keep their edits.': 'Ảnh luật đã áp vẫn giữ chỉnh sửa.',
  'Rule name': 'Tên luật',
  'Camera': 'Máy ảnh',
  'e.g. Canon EOS R5m2': 'vd: Canon EOS R5m2',
  'Matches when the camera name contains this text. Start with re: for a regular expression.':
    'Khớp khi tên máy chứa đoạn chữ này. Mở đầu bằng re: để dùng biểu thức chính quy.',
  'Body serial': 'Seri thân máy',
  'Must match exactly — the only way to tell two bodies of the same model apart.':
    'Phải trùng hẳn — cách duy nhất phân biệt hai thân máy cùng đời.',
  'Camera lens': 'Ống kính',
  'Fill from the open photo': 'Lấy từ ảnh đang mở',
  'This photo carries no camera data.': 'Ảnh này không có thông số máy.',
  'ISO from': 'ISO từ',
  'ISO to': 'ISO đến',
  'Aperture f/': 'Khẩu f/',
  'Aperture from': 'Khẩu từ',
  'Aperture to': 'Khẩu đến',
  'Focal mm': 'Tiêu cự mm',
  'Focal length from': 'Tiêu cự từ',
  'Focal length to': 'Tiêu cự đến',
  /* Chữ mờ trong hai ô của một khoảng số (ISO · khẩu · tiêu cự) — ô trống là không chặn vế đó. */
  'from': 'từ',
  'to': 'đến',
  'Folder contains': 'Thư mục chứa',
  'Compared with the folder the photo sits in, including parent folders. Start with re: for a regular expression.':
    'So với thư mục chứa ảnh, gồm cả các thư mục cha. Mở đầu bằng re: để dùng biểu thức chính quy.',
  'Outdoor': 'Ngoại cảnh',
  'Presets to apply': 'Preset sẽ áp',
  'One saved preset per tab. A later rule replaces an earlier one on the same tab.':
    'Mỗi tab một preset đã lưu. Cùng một tab thì luật sau thay luật trước.',
  'Save a preset in a tab first.': 'Lưu một preset ở tab trước đã.',
  '— none —': '— không —',
  '{n} chosen preset no longer exists — it is skipped.': '{n} preset đã chọn không còn — luật bỏ qua nó.',

  /* ── LÔ KHÔNG MỞ APP (HM-KT-21) — khối `hub/LoKhongAppBlock.tsx`, tab Mặc định ─────────── */
  'Batch without opening the app': 'Xuất lô không mở app',
  'Builds a command for Terminal: export a whole folder with your presets overnight, or watch a tethering folder and export each new photo as it lands. The app does not need to stay open, and does not run it for you.':
    'Dựng một câu lệnh cho Terminal: xuất cả thư mục với preset của bạn qua đêm, hoặc canh thư mục tether và xuất từng ảnh mới vừa đổ vào. Không cần để app mở, và app không tự chạy lệnh.',
  'Watch a folder': 'Canh thư mục',
  'Export once': 'Xuất một lần',
  'Runs until you press Ctrl-C; every new photo that lands in the folder is exported once':
    'Chạy tới khi bấm Ctrl-C; mỗi ảnh mới đổ vào thư mục được xuất đúng một lần',
  'Exports every photo in the folder, then stops': 'Xuất mọi ảnh trong thư mục rồi dừng',
  'Photos folder': 'Thư mục ảnh',
  'The folder the tethering software or the card reader writes into.':
    'Thư mục mà phần mềm tether hoặc đầu đọc thẻ ghi ảnh vào.',
  'The output folder sits inside the watched folder — exports would be picked up as new photos. Choose another output folder.':
    'Thư mục xuất nằm trong thư mục đang canh — ảnh xuất sẽ bị coi là ảnh mới. Chọn thư mục xuất khác.',
  'Applied to each new photo exactly as clicking the preset in its tab would. Format and quality follow the Export section above.':
    'Áp lên từng ảnh mới y như bấm preset ở tab của nó. Định dạng và chất lượng theo mục Xuất ở trên.',
  'Choose the photos folder and the output folder to build the command.':
    'Chọn thư mục ảnh và thư mục xuất để dựng câu lệnh.',
  'Interrupted batches are offered for resuming the next time the app opens.':
    'Lô bị ngắt giữa chừng sẽ được hỏi chạy tiếp ở lần mở app sau.',
  'Copy command': 'Chép lệnh',
  'Command copied — paste it into Terminal.': 'Đã chép lệnh — dán vào Terminal.',
  'This engine build has no batch command — reinstall the app to get it.':
    'Bản engine này chưa có lệnh xuất lô — cài lại app để có.',
};
