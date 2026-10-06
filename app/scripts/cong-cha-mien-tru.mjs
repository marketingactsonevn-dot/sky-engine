/**
 * MIỄN TRỪ VÀ TRÙNG CỦA CỔNG CHA — MỘT chủ cho ba người đọc.
 *
 * `check-tatca.mjs` dùng hai bảng này để chọn gate lá; `check-so.mjs` đếm chúng để đối chiếu với
 * sổ (SO-4, SO-7); `check-cum.mjs` loại chúng khỏi phép «cụm không sót gate». Trước đây hai bảng
 * nằm trong thân `check-tatca.mjs` — file chạy cả vòng gate lúc được nạp — nên hai người đọc kia
 * phải cắt chữ nguồn bằng regex, và một lần cắt lệch đã đếm 27 thay vì 25. Nay cả ba `import`.
 *
 * MIEN_TRU — gate lá cổng cha KHÔNG chạy, mỗi cái vì một lẽ VẬT LÝ: cần bản `.app` đã build, cần
 * mạng thật, hoặc cần weights hàng trăm GB. Mỗi dòng phải nêu được lý do ấy và (khi có) gate NHẸ
 * hỏi cùng câu mà cổng cha vẫn chạy. Cổng cha in cả bảng mỗi lượt để «được miễn» không lặng lẽ
 * thành «bị quên»; `check:so` SO-7 đòi mỗi khoá có dòng chạy tay trong `docs/PHAT-HANH.md`.
 *
 * TRUNG — gate nằm TRỌN trong một gate khác (thân lệnh của cái sau chứa nguyên thân lệnh của cái
 * trước): chạy cả hai là tốn thời gian mà không mua thêm phép nào.
 */

/** @type {Record<string, string>} khoá gate → lý do vật lý (in ra cuối mỗi lượt cổng cha). */
export const MIEN_TRU = {
  'check:cut:doinguon:app':
    'chỉ có nghĩa TRONG BẢN DỰNG — phủ con bug 09/09 mà `check:cut:phat:app` (3 nguồn) bỏ lọt: ở ' +
    'NHIỀU nguồn, cửa tiên đoán của `autoAdvanceDecision` không tự gỡ ở ĐUÔI file (16 nguồn: chỉ ' +
    '4/16 lên hình, `isPlaying` vẫn true). Cần binary + fixture nhiều nguồn',
  'check:cut:nguon:app':
    'chỉ có nghĩa TRONG BẢN DỰNG: nạp NHIỀU nguồn thật rồi đo RSS / số thẻ media sống / thời gian ' +
    'dựng timeline — số để quyết trần nguồn. Cần binary + fixture dựng bằng ffmpeg sidecar',
  'check:cut:veanh:app':
    'chỉ có nghĩa TRONG BẢN DỰNG: đo nhịp vẽ dải phim trong WKWebView. Cùng lẽ vật lý với cut:nhip:app',
  'check:cut:keotay:app':
    'chỉ có nghĩa TRONG BẢN DỰNG: diễn cú kéo bằng CON TRỎ THẬT trên `<Timeline>` thật (gate jsdom ' +
    'dàn cảnh bằng một lời gọi store nên xanh cả trước lẫn sau con bug). Phủ kéo TRONG LÚC đang ' +
    'phát và bấm «Tách âm thanh» LẦN HAI sau khi lượt trích .m4a đã xong. Cần binary + dev server + ' +
    'fixture dựng bằng ffmpeg sidecar',
  'check:cut:khoahang:app':
    'chỉ có nghĩa SAU `tauri build`: khoá hàng tiếng + hàng lớp phủ bằng NÚT KHOÁ THẬT rồi bắn pointer/phím/chuột phải ' +
    'vào `<Timeline>` + hai bảng + hook phím THẬT trong WKWebView (nổi bọt, capture, `<fieldset disabled>`, portal) — mọi ' +
    'cửa từ chối, không bước undo rỗng, mở khoá thì sửa lại được. Hợp đồng nhẹ trong cổng cha: check:cut:track (C2b · C2c · ' +
    'C2d) + check:cut:stage (B2); đường khô không cần bản cài: `-- --kho` (cùng kịch bản trên jsdom)',
  'check:cut:nut':
    'cần `npm run desktop` ĐANG SỐNG (vite 5174): lái Chrome vào timeline thật, bắn chuỗi ' +
    'pointermove lên NÚT ZOOM và đo KHE rAF DÀI NHẤT — «tay có khựng không» chỉ đo được khi có nhịp ' +
    'vẽ thật. Đối chứng đỏ `--phachoi-veanh` dựng lại con bug 09/09 (khe nổ lên ~1 s)',
  'check:cut:xemthu:khop:app':
    'chỉ có nghĩa SAU `tauri build`: vế xem thử của «xem thử ≡ file ra» chạy trong WKWebView THẬT (WebGL · VideoToolbox · ' +
    'asset protocol) qua SKY_SELFTEST, so với CÙNG ma trận ca + CÙNG vế file ra của gate Chrome. Hợp đồng nhẹ trong cổng cha: ' +
    'check:cut:xemthu:khop (Chrome, năm họ R10 + tua lúc dừng); đối chứng người lái không cần bản cài: `-- --chrome`',
  'check:cut:fc2:app':
    'chỉ có nghĩa SAU `tauri build`: B-roll vẽ bằng `drawImage(<video>)`, đường cong đọc theo giờ ' +
    'rồi vẽ, hàng ẨN biến lớp phủ khỏi khung xem, màn chuyển cảnh `fillRect` có `globalAlpha` — ' +
    'jsdom không giải mã khung nào. Hợp đồng nhẹ trong cổng cha: check:cut:broll · ' +
    'check:cut:duongcong · check:cut:track · check:cut:chuyencanh',
  'check:cut:matna:app':
    'chỉ có nghĩa SAU `tauri build`: đọc PIXEL lớp phủ 2D thật trong WKWebView (jsdom không có ' +
    '`CanvasRenderingContext2D`) rồi CẮT THẬT cùng mặt nạ ấy, đọc file ra bằng ffmpeg từ ngoài ' +
    'webview. Hợp đồng nhẹ trong cổng cha: check:cut:matna',
  'check:cut:mo4k:app':
    'chỉ có nghĩa SAU `tauri build`: nguồn 4K có mẫu > 1 000 KB mở trong trình phát THẬT qua `asset://` của app ' +
    '(khúc Range), tua tới/lùi đọc mã khung trên pixel, B-roll 4K, quay lại workspace. Hợp đồng nhẹ: cargo test giao_thuc_asset',
  'check:cut:tocdo:app':
    'chỉ có nghĩa SAU `tauri build`: phát THẬT ở 2×/0,5× trong WKWebView và CẮT THẬT ở 2× qua IPC ' +
    'run_cut, ffprobe file ra từ ngoài webview. Hợp đồng nhẹ trong cổng cha: check:cut:tocdo',
  'check:cut:tocdo:ramp:app':
    'chỉ có nghĩa SAU `tauri build`: kéo chấm đường tốc độ «Tuỳ chỉnh» bằng PointerEvent ở toạ độ màn hình THẬT ' +
    '(`getScreenCTM` của SVG sống trong WKWebView, dưới CSS zoom) — jsdom phải cắm tay ma trận đơn vị. Một bước undo, ' +
    'nhấp đúp thêm/bỏ chấm, nam châm tắt + lấn clip kế ⇒ từ chối có lời, phát clip ramp và vắt mối nối. Hợp đồng nhẹ ' +
    'trong cổng cha: check:cut:tocdo:ramp',
  'check:cut:maugoi:app':
    'chỉ có nghĩa SAU `tauri build`: BA lần mở bản cài với `HOME` tạm — xuất gói mẫu qua `run_cut`/`save_text_file` ' +
    'thật, dời file gốc, nhập ở hồ sơ mới, khởi động lại, lấp ô ngắn + chữ dài, render thật; giải mã file ra từ ngoài ' +
    'webview. Hợp đồng nhẹ trong cổng cha: check:cut:mau (luật gói + argv chép trên sidecar); đối chứng không cần bản ' +
    'cài: `npx tsx scripts/tukiem/chay-do-maugoi.mjs --dry`',
  'check:download:speedtest:app':
    'chỉ có nghĩa SAU `tauri build` VÀ cần MẠNG THẬT: engine @cloudflare/speedtest chạy trong iframe ' +
    'qua CSP thật của bản cài. Hợp đồng nhẹ trong cổng cha: check:download:speedtest',
  'check:minimax:bocuc:app':
    'chỉ có nghĩa SAU `tauri build`: ba vùng MiniMax đo bằng TOẠ ĐỘ thật của WKWebView, PHÓNG TO qua ' +
    'ffmpeg sidecar thật, cửa sổ 1 024×640 thật. Hợp đồng nhẹ trong cổng cha: check:minimax:layout + ' +
    'check:minimax:create',
  'check:download:tailai:app':
    'chỉ có nghĩa SAU `tauri build`: bản .app ở chế độ SKY_SELFTEST với yt-dlp + ffmpeg sidecar THẬT ' +
    '— tải, bấm ↻, đổi định dạng, tải lại; file kiểm từ NGOÀI webview. Hợp đồng nhẹ trong cổng cha: ' +
    'check:download:bocuc + check:download:hangcho + check:download:row',
  'check:cut:wmnen:app':
    'chỉ có nghĩa SAU `tauri build`: worker LaMa THẬT — lô xoá watermark chạy nền, chip header sống ' +
    'qua đổi workspace, model nhả sau hạn idle. Hợp đồng nhẹ trong cổng cha: check:shell:tientrinh + ' +
    'cargo test worker_lama_ben_va_nha_model',
  'check:cut:nhip:app':
    'chỉ có nghĩa TRONG BẢN DỰNG: đo NHỊP VẼ (rAF/s) và KHE rAF DÀI NHẤT của timeline trong WKWebView ' +
    'thật — jsdom và Chrome đều không trả lời đúng. Cần binary + dev server + fixture nhiều nguồn',
  'check:cut:thumb:app':
    'chỉ có nghĩa TRONG BẢN DỰNG: gán `video.currentTime` trong WebKit chỉ ĐẶT HÀNG một cú seek, ' +
    'jsdom trả lại ngay giá trị vừa gán nên mù với đúng ca này. Cần binary + dev server. Bản jsdom ' +
    '`check:cut:thumbnail` hỏi phần hỏi được và VẪN nằm trong cổng cha',
  'check:download:live':
    'cần MẠNG THẬT — chạy tay trước mỗi lần đóng DMG, cùng lúc với dong-goi-ytdlp.sh',
  'check:bundle':
    'chỉ có nghĩa SAU `tauri build`: gọi từng sidecar TRONG bản .app đã ký. `desktop:dmg` gọi nó ' +
    'ngay sau bước build',
  'check:minimax:live':
    'cần MẠNG THẬT + Hugging Face sống (khói metadata model MiniMax) — chạy tay trước mỗi lần đóng ' +
    'DMG, cùng nhịp với check:download:live',
  'check:minimax:bundle':
    'chỉ có nghĩa SAU `tauri build`: chạy sky-h3-bridge TRONG bản .app đã ký + quét cấm weights — ' +
    'cùng lẽ vật lý với check:bundle. `desktop:dmg` gọi nó ngay sau check:bundle',
  'check:minimax:gen-that':
    'cần 268 GB weights MiniMax H3 NẰM SẴN TRÊN ĐĨA (FL2VA + Ref2VA) + vài phút GPU để sinh thật — ' +
    'chạy tay trước mỗi lần đóng DMG',
  'check:minimax:acc27':
    'cùng lẽ vật lý với check:minimax:gen-that: nhiều lượt generate THẬT để đo vòng đời ' +
    '(cancel/release/chết-theo-app) — nhiều phút GPU, chạy tay',
  'check:tukiem:app':
    'chỉ có nghĩa SAU `tauri build`: chạy CHÍNH bản .app đã ký ở chế độ SKY_SELFTEST=1 rồi đọc khung ' +
    'hình trong webview của nó (§L-6). Bản tĩnh `check:tukiem` canh hợp đồng của nó và VẪN nằm ' +
    'trong cổng cha',
  'check:cut:bed:app':
    'chỉ có nghĩa SAU `tauri build`: lái webview sang chính index.html rồi đo `VideoPlayer` THẬT ' +
    'phát một dải tiếng tách ra qua asset protocol thật, trên fixture dựng bằng ffmpeg sidecar. ' +
    'Gate jsdom KHÔNG thay được nó (§L-10)',
  'check:cut:phat:app':
    'chỉ có nghĩa SAU `tauri build`: ba nguồn video thật cộng một dải nhạc, PHÁT XUYÊN hai mối nối ' +
    'và lướt REC trong WKWebView — hồi quy FC-01/02/03 không đo được trong jsdom lẫn Chrome. Bản ' +
    'nhẹ canh cùng câu và KHÔNG được miễn: verify-tach-tieng §14 cùng verify-player-map/-swap',
  'check:retouch:crop:app':
    'chỉ có nghĩa SAU `tauri build`: bật cọ trên ảnh ĐÃ CROP rồi bắn con trỏ thật ở ba cỡ giao diện ' +
    'trong WKWebView — hồi quy RT-03 chỉ lộ ở đó. Bản CHROME hỏi cùng câu là ' +
    'check:design:cove:that, không được miễn',
  'check:design:cove:app':
    'chỉ có nghĩa SAU `tauri build`: lái webview sang `index.html?kichban=cove`, bấm nút Brush THẬT ' +
    '+ kéo con trỏ THẬT trên mặt vẽ trong WKWebView. Bản CHROME `check:design:cove:that` hỏi CÙNG ' +
    'bộ câu (chung `src/tukiem/coveThat.ts`), không được miễn',
  'check:design:gopben:app':
    'chỉ có nghĩa SAU `tauri build` (B-T1): HAI tiến trình bản cài nối nhau trên một hồ sơ tự kiểm bền, ' +
    'mỗi lượt một engine ĐÓNG GÓI trong `.app` (BiRefNet tách nền, `/jobs` xuất thật) — gộp/tách nền/PSD/' +
    '`.retouchdesign` phải sống qua tắt-mở. Bản CHROME hỏi cùng bộ câu trên engine giả là P11 của ' +
    'check:design:layerpro:that (chung `src/tukiem/gopBen.ts`), không được miễn',
};

/** @type {Record<string, string>} gate con → gate chứa trọn nó. */
export const TRUNG = {
  // Thân `check:i18n` chạy liền năm tsx: keys · labels · mocoi · vacham · chinhta.
  'check:i18n:labels': 'check:i18n',
  'check:i18n:mocoi': 'check:i18n',
};
