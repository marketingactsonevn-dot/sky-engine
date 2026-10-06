/**
 * MẢNH TỪ ĐIỂN VI — VÙNG «RETOUCH» (tách 04/09/2026).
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

export const VI_MANH_RETOUCH: Record<string, string> = {
  /* ── CORE-01b (19/09) — PHIÊN BẢN XỬ LÝ của công thức: khối mời nâng cấp ở tab Chân dung + nhãn
     bước undo của lệnh nâng cấp (`HistoryPanel.stepLabel`). */
  'Older processing order (1.9).': 'Thứ tự xử lý cũ (1.9).',
  /* 19/09 chiều — công thức bản 2 (chưa từng ra bản cài) cũng được mời nâng lên bản 3: nhãn KHÔNG gắn số bản app. */
  'Older processing order.': 'Thứ tự xử lý cũ.',
  'Upgrade': 'Nâng cấp',
  'Upgrade processing order': 'Nâng cấp thứ tự xử lý',
  'Saved edits keep their original processing. Upgrade for faster colour edits, less background movement with Face Size, consistent Head Pose processing across preview and export, the largest faces kept in group photos, and RAW highlights that no longer clip. Repaired regions, reshaped faces, RAW highlights and very strong Multi-scale smoothing near the hairline may look different. One undo step.':
    'Chỉnh sửa đã lưu giữ nguyên cách xử lý ban đầu. Nâng cấp để đổi màu nhanh hơn, giảm chuyển động nền khi chỉnh Kích thước mặt, xử lý Tư thế đầu nhất quán giữa xem trước và xuất ảnh, ảnh đông người giữ các khuôn mặt lớn nhất và vùng sáng ảnh RAW không còn cháy. Vùng đã vá, khuôn mặt đã chỉnh hình, vùng sáng ảnh RAW và làm mịn «Đa tầng» ở mức rất mạnh sát chân tóc có thể khác trước. Một bước hoàn tác.',
  /* ── RT-03 (06/09 tối) — CHIP «khung xem đang là ảnh gốc» trên `Viewer`. Ba câu title là ba
     lý do KHÁC NHAU, cố ý không gộp: người đọc cần biết TẮT CÁI GÌ thì khung quay lại. */
  'UNCROPPED FOR BRUSH': 'CỌ TRÊN ẢNH GỐC',
  'Eye Alignment and Subject Locate move the frame using the face the engine measured, and the app cannot reproduce that measurement — so the brush works on the untransformed photo to keep every stroke where you put it. Turn the two switches off to brush on the cropped frame.':
    'Bám mắt và Bám chủ thể dời khung theo khuôn mặt mà engine đo được, và app không dựng lại được phép đo ấy — nên cọ làm việc trên ảnh chưa biến đổi để mỗi nét rơi đúng chỗ bạn đặt. Tắt hai công tắc đó là cọ trở lại khung đã cắt.',
  'The photo size is not known yet, so the crop cannot be projected — brushing works on the untransformed photo until the preview lands.':
    'Chưa biết khổ ảnh nên chưa chiếu được khung cắt — cọ làm việc trên ảnh chưa biến đổi cho tới khi khung xem đầu tiên về.',
  'This crop cannot be inverted (degenerate box or perspective), so the brush works on the untransformed photo to keep every stroke where you put it.':
    'Khung cắt này không chiếu ngược được (hộp suy biến hoặc phối cảnh suy biến), nên cọ làm việc trên ảnh chưa biến đổi để mỗi nét rơi đúng chỗ bạn đặt.',
  /* ── Chỉnh nền › Dọn phông: thanh «Khử bóng trên phông» (04/09, nhóm shadow_engine) ── */
  'Backdrop Shadow Removal': 'Khử bóng trên phông',
  'Removes the shadow the subject casts on the backdrop. The engine measures how bright the backdrop would be with nobody standing in front of it, then multiplies the darkened area back up to that level — the exact inverse of what a shadow is, so the grain survives and the colour never shifts. A dark object or a printed pattern on the backdrop is left alone: to count as a shadow an area has to match the backdrop colour, have a soft penumbra edge, and touch the subject. A band right at the feet stays untouched on purpose — that is the safety margin that keeps the subject out of it. This is the shadow on the BACKDROP; the shadow on the face is under Portrait.':
    'Xoá cái bóng người đổ lên phông. Engine đo xem tấm phông SẼ sáng thế nào nếu không ai đứng chắn, rồi NHÂN vùng bị tối trở lại đúng mức ấy — đúng phép nghịch đảo của một cái bóng, nên hạt phim còn nguyên và màu không xê dịch. Vật sẫm hay hoa văn in trên phông thì không bị đụng: muốn được tính là bóng, một vùng phải cùng sắc với phông, có biên nửa tối mềm, và dính vào người. Một dải sát chân người được chừa ra có chủ ý — đó là lề an toàn giữ cho phép sửa không ăn vào mẫu. Đây là bóng trên PHÔNG; bóng trên mặt nằm ở tab Chân dung.',
  'Exported': 'Đã xuất',
  'Export failed': 'Xuất thất bại',
  'Export template': 'Khuôn xuất',
  /* ── HM-RT-03 — LÀM NÉT ĐẦU RA: hàng ở hộp Xuất + ô ở «Sửa khuôn» + toast đường ⌘E. ── */
  'Output sharpening': 'Làm nét đầu ra',
  'Web': 'Web',
  'For print': 'In',
  'Restores the crispness lost when a large photo is scaled down to the export size — brightness only, along edges only, so smoothed skin stays smooth. Runs only when the file comes out smaller than the edited photo; the preview never shows it; skipped with AI upscaling.':
    'Trả lại độ nét bị mất khi thu ảnh lớn về khổ xuất — chỉ trên kênh sáng, chỉ dọc các cạnh, nên da đã làm mịn vẫn mịn. Chỉ chạy khi file ra nhỏ hơn ảnh đã chỉnh; khung xem không có bước này; bỏ qua khi phóng to AI.',
  'Light, for screens: web, Facebook, Zalo': 'Nhẹ, cho màn hình: web, Facebook, Zalo',
  'Stronger, for prints — paper softens fine detail': 'Mạnh hơn, cho bản in — giấy in ăn bớt chi tiết nhỏ',
  'Export only, when scaled down — not on the preview': 'Chỉ áp khi xuất khổ nhỏ — khung xem không có bước này',
  'Full quality is not scaled down — no output sharpening': 'Chất lượng gốc không thu nhỏ — không làm nét đầu ra',
  'Skipped: AI upscaling rebuilds detail itself': 'Bỏ qua: phóng to AI tự dựng lại chi tiết',
  '{n} of {total} channels sharpen for output. Change it per channel in “Edit template…”.':
    '{n}/{total} kênh làm nét đầu ra. Đổi riêng từng kênh trong «Sửa khuôn…».',
  'This engine build cannot sharpen for output — those channels export without it. Restart the engine.':
    'Bản engine này chưa làm nét đầu ra được — các kênh ấy sẽ xuất không làm nét. Hãy khởi động lại engine.',
  'This engine build cannot sharpen for output — the batch is exported without output sharpening.':
    'Bản engine này chưa làm nét đầu ra được — lô này xuất không làm nét.',
  /* ── HM-RT-12 — VÁ GIỮ VÂN DA: nút thứ bảy của hàng vá (tab Chân dung), đoạn chọn kiểu,
     nhãn dòng nét, lý do nút mờ, nhãn trình đọc màn hình của lớp cọ. ── */
  'Texture heal': 'Vá giữ vân da',
  'Spot Healing Brush, content-aware. Brush over the flaw: the app finds nearby skin whose surroundings match, copies its real pores in, and blends the tone into the edge. Instant, no AI model.':
    'Cọ vá điểm, giữ vân. Rà lên vết: app tìm quanh đó một mảng da có viền khớp nhất, chép lỗ chân lông thật của mảng ấy vào, rồi hoà tông cho liền mép. Tức thì, không cần model AI.',
  'Texture heal type': 'Kiểu vá giữ vân',
  'Real texture': 'Vân thật',
  'Nearby': 'Lân cận',
  'Create texture': 'Tạo vân',
  'Copies the patch of skin nearby whose surroundings match best.':
    'Chép mảng da gần đó có viền khớp nhất.',
  'Only looks right next to the flaw — for spots by the eyes, lips or hairline, where a patch from further away can bring in the wrong detail.':
    'Chỉ tìm sát cạnh vết — cho vết gần mắt, môi hay chân tóc, nơi một mảng ở xa dễ mang chi tiết lạ vào.',
  'Copies nothing: fills smoothly from the edge and adds grain measured from the skin around it.':
    'Không chép mảng nào: lấp trơn từ mép rồi rắc hạt đo từ vùng da xung quanh.',
  'Needs the engine build with texture healing — this engine has not announced it.':
    'Cần bản engine có vá giữ vân — engine này chưa khai báo.',
  'Brush over the blemish — real skin texture is copied from nearby':
    'Rà lên vết — vân da thật được chép từ vùng lân cận',
  /* ── HM-KT-05 + HM-RT-16 — hộp «lô xuất bị ngắt giữa chừng» (`LoXuatDoDangDialog`) +
     toast của hai nút. Engine giữ sổ lô; app chỉ hỏi và hiện (quyết định 32a). */
  'An export was cut off': 'Lô xuất bị ngắt giữa chừng',
  'Queued at {when}': 'Bấm Xuất lúc {when}',
  'Later': 'Để sau',
  'Set it aside': 'Bỏ lô này',
  'Resume 1 photo': 'Chạy tiếp 1 ảnh',
  'Resume {n} photos': 'Chạy tiếp {n} ảnh',
  'Already written': 'Đã xuất',
  'Left to do': 'Còn lại',
  'Failed last time, will retry': 'Lỗi ở lượt trước, sẽ thử lại',
  '{fmt} · {n} channels': '{fmt} · {n} kênh',
  'Resuming uses the exact settings from when you pressed Export — edits made since then do not leak into this batch. Files already written are left untouched; the photo that was mid-way is redone under the same name.':
    'Chạy tiếp dùng đúng thông số lúc bấm Xuất — chỉnh sửa sau đó không lẫn vào lô này. File đã xuất giữ nguyên; ảnh đang dở lúc ngắt được làm lại đúng tên cũ.',
  '{n} photos are no longer where they were — each will be reported as an error:':
    '{n} ảnh không còn ở chỗ cũ — sẽ báo lỗi từng ảnh:',
  'Export set aside — the {n} photos already written stay where they are.':
    'Đã bỏ lô — {n} ảnh đã xuất vẫn nằm nguyên chỗ.',
  'Every photo of that export was already written.': 'Mọi ảnh của lô ấy đều đã xuất xong.',
  /* HM-KT-21: lô do lệnh `sky_lo.py` gửi khi app đóng — một hàng «Gửi từ» trong cùng hộp. */
  'Started by': 'Gửi từ',
  'Batch command': 'Lệnh xuất lô',
  'Hot-folder command': 'Lệnh canh thư mục',
  /* ── HM-RT-22 — KHỬ NHIỄU: hai hàng mới của nhóm «Khử nhiễu» (tab Màu), chỉ mọc khi engine có
     cờ `nrWavelet` — «Cách khử màu» (Chuẩn · ISO cao) và thanh «Khử đốm li ti». ── */
  'Color Method': 'Cách khử màu',
  'Standard': 'Chuẩn',
  'High ISO': 'ISO cao',
  'The method every earlier edit uses': 'Cách mọi chỉnh sửa trước đây vẫn dùng',
  'For dark photos at ISO 3200–12800': 'Cho ảnh tối chụp ISO 3200–12800',
  'How the Color slider removes colour noise. Standard is the method every earlier edit uses. High ISO measures the noise separately at each scale and keeps colour edges that sit on a brightness edge — made for dark reception photos at ISO 3200–12800.':
    'Cách thanh «Màu» khử nhiễu màu. «Chuẩn» là cách mọi chỉnh sửa trước đây vẫn dùng. «ISO cao» đo nhiễu riêng ở từng cỡ chi tiết và giữ những viền màu nằm trên viền sáng tối — dành cho ảnh tiệc tối chụp ISO 3200–12800.',
  'Speck Removal': 'Khử đốm li ti',
  'Hot pixels and dust specks on dark backdrops': 'Điểm ảnh nóng và bụi li ti trên phông tối',
  'Finds single pixels that stand out from every neighbour — hot pixels, dust on a dark backdrop — and replaces them with the colour of the clean pixels around them. Runs before the other noise sliders, so a speck is never smeared into a blotch; every other pixel stays exactly as it was. Low values touch almost nothing on a clean photo; near 100, fine texture such as fabric can start to be caught.':
    'Tìm những điểm ảnh đứng lẻ, khác hẳn mọi điểm quanh nó — điểm ảnh nóng, bụi trên phông tối — rồi thay bằng màu của các điểm sạch xung quanh. Chạy TRƯỚC các thanh khử nhiễu khác nên một đốm không bị trải thành vệt loang; mọi điểm ảnh khác giữ nguyên. Mức thấp gần như không chạm gì trên ảnh sạch; gần 100 thì vân mịn như vải có thể bắt đầu bị bắt nhầm.',
  /* ── HM-RT-20 — LÀM NÉT: «Cách làm nét» (Chuẩn · Khử nhoè), dòng «soi 1:1», hai thanh Ngưỡng · Khống chế
     quầng của nhóm «Làm nét» (tab Màu, `panels/LamNetRld.tsx`), chỉ mọc khi engine có cờ `sharpenRld`. «Standard»
     và «The method every earlier edit uses» DÙNG LẠI khoá của HM-RT-22 (cùng nghĩa). ── */
  'Sharpen Method': 'Cách làm nét',
  'Deconvolution': 'Khử nhoè',
  'Undoes lens blur — judge it at 1:1': 'Gỡ độ nhoè của ống kính — soi ở 1:1',
  'Standard draws a contrast rim along every edge, sized as a share of the frame — the method every earlier edit uses. Deconvolution undoes the blur of the lens itself, measured in the original photo’s own pixels: lashes, brows, lace and rings come back crisp with a thinner halo. That blur is far smaller than one preview pixel, so the preview barely changes — judge it at 1:1.':
    '«Chuẩn» vẽ một viền tương phản dọc mọi cạnh, cỡ viền tính theo phần khung ảnh — cách mọi chỉnh sửa trước đây vẫn dùng. «Khử nhoè» gỡ chính độ nhoè của ống kính, đo bằng điểm ảnh thật của ảnh gốc: mi, lông mày, ren váy, nhẫn nét lại mà quầng mảnh hơn. Độ nhoè ấy nhỏ hơn một điểm ảnh của khung xem rất nhiều nên khung xem gần như không đổi — soi ở 1:1 để đánh giá.',
  'Works on the original’s own pixels — check it at 1:1.': 'Chạy trên điểm ảnh thật của ảnh gốc — soi ở 1:1 mới thấy.',
  'Threshold': 'Ngưỡng',
  'Leaves the faintest detail alone — sensor noise, fine skin texture': 'Bỏ qua chi tiết mờ nhất — nhiễu cảm biến, vân da mịn',
  'Detail weaker than this level is not sharpened at all; just above it, sharpening fades in gradually so there is no hard boundary. Use it when sharpening makes skin look gritty or lifts noise in dark areas. 0 is off.':
    'Chi tiết yếu hơn mức này không được làm nét chút nào; nhích qua mức ấy thì độ nét tăng dần nên không có ranh cứng. Dùng khi làm nét khiến da sần hoặc làm nổi nhiễu ở vùng tối. 0 là tắt.',
  'Halo Control': 'Khống chế quầng',
  'Keeps edges from overshooting into bright or dark rims': 'Giữ cạnh không vọt thành viền sáng hay viền tối',
  'After sharpening, no pixel may end up brighter than the brightest, or darker than the darkest, of its neighbours before sharpening — the overshoot that shows as a white rim around dark hair is cut back by this share. Edges stay just as steep; fine texture gets a little less punch. Standard method only: on Deconvolution it would undo exactly what deconvolution restores.':
    'Sau khi làm nét, không điểm ảnh nào được sáng hơn điểm sáng nhất, hay tối hơn điểm tối nhất, trong các điểm quanh nó trước khi làm nét — phần vọt ra thành viền trắng quanh tóc đen bị cắt bớt theo tỉ lệ này. Cạnh vẫn dốc y như cũ; vân nhỏ bớt nổi một chút. Chỉ cho cách «Chuẩn»: ở «Khử nhoè» nó sẽ xoá đúng phần mà khử nhoè vừa trả lại.',
  'Width of the lens blur to undo, in pixels of the original photo': 'Bề rộng vết nhoè ống kính cần gỡ, tính bằng điểm ảnh của ảnh gốc',
  'More passes recover finer detail and take longer to export': 'Nhiều lượt hơn gỡ được chi tiết mịn hơn, xuất lâu hơn',
  /* ── HM-RT-35 (W06) — HỒ SƠ ICC ĐÍCH: hàng «Xem thử in» cuối tab Màu (`panels/SoftProofHang.tsx`), lớp mô phỏng
     trên Viewer (`SoftProofOverlay.tsx`), khối chọn hồ sơ dùng chung (`IccHoSoChon.tsx`) và mục «Hồ sơ máy in» của
     hộp Xuất album. «Choose…» và câu «Desktop build only…» DÙNG LẠI khoá có sẵn. ── */
  'ICC profile': 'Hồ sơ ICC',
  'No profile chosen': 'Chưa chọn hồ sơ',
  'Remove this profile': 'Bỏ hồ sơ này',
  'Choose the .icc or .icm file your print lab sent': 'Chọn file .icc hoặc .icm mà nhà in gửi',
  'Rendering intent': 'Ý đồ chuyển màu',
  'Relative colorimetric': 'So màu tương đối',
  'Perceptual': 'Cảm nhận',
  'Black point compensation': 'Bù điểm đen',
  'Black point compensation: keeps shadow detail when the paper’s black is lighter than the screen’s':
    'Bù điểm đen: giữ chi tiết vùng tối khi màu đen của giấy nhạt hơn màu đen của màn hình',
  'Print soft proof': 'Xem thử in',
  'Shows on screen how this photo will print with your lab’s ICC profile. It is a simulation only: the recipe and every export stay exactly as they are. Paper white is not simulated.':
    'Hiện trên màn ảnh này sẽ in ra thế nào theo hồ sơ ICC của nhà in. Chỉ là mô phỏng: công thức và mọi bản xuất giữ nguyên. Màu trắng của giấy không được mô phỏng.',
  'Soft proof': 'Xem thử in',
  'Gamut warning': 'Cảnh báo ngoài gamut',
  'Simulation · {profile}': 'Mô phỏng · {profile}',
  '{pct}% of the photo is outside what this profile can print': '{pct}% ảnh nằm ngoài dải màu hồ sơ này in được',
  'Printer profile': 'Hồ sơ máy in',
  'Converts every PDF page from sRGB to the .icc/.icm profile your print lab sent. The page JPEGs stay sRGB. This is separate from the soft proof in the Colour tab.':
    'Chuyển mọi trang PDF từ sRGB sang hồ sơ .icc/.icm nhà in gửi. JPG từng trang vẫn là sRGB. Mục này riêng với «Xem thử in» ở tab Màu.',
  'PDF pages are converted to the printer profile below. The profile itself is not embedded in the PDF — tell the lab which profile you used.':
    'Trang PDF được chuyển sang hồ sơ máy in bên dưới. Bản thân hồ sơ không được nhúng vào PDF — hãy báo nhà in bạn đã dùng hồ sơ nào.',
  /* W06 (25/09) — engine có cờ `iccNhung`: hồ sơ đích NẰM TRONG PDF (ảnh `/ICCBased` + ý định in GTS_PDFX cho hồ sơ máy
     in). Câu cũ ở trên giữ cho engine không cờ. «Không phải chứng nhận màu» là lời nói thật, không phải khiêm tốn. */
  'PDF pages are converted to the printer profile below, and that profile is embedded in the PDF so the lab’s software knows which profile the colours belong to. This is not a colour certification — ask the lab for a proof print.':
    'Trang PDF được chuyển sang hồ sơ máy in bên dưới, và hồ sơ ấy được nhúng vào PDF để phần mềm của nhà in biết màu thuộc hồ sơ nào. Đây không phải chứng nhận màu — hãy xin nhà in một bản in thử.',
  'ICC profile embedded': 'đã nhúng hồ sơ ICC',
  /* ── HM-RT-21 (24/09) — MỊN DA ĐA TẦNG: hàng «Cách làm mịn» (Tách tần số · Đa tầng) đầu nhóm Skin Retouching (tab
     Chân dung, `panels/portrait/MinDaDaTang.tsx`) và ba thanh cặp tầng, chỉ mọc khi engine có cờ `skinCbdl`.
     «Frequency Separation» (i18n.ts) và «The method every earlier edit uses» (HM-RT-22) DÙNG LẠI — cùng nghĩa. ── */
  'Smoothing Method': 'Cách làm mịn',
  'Multi-scale': 'Đa tầng',
  'Keeps pores, evens out blotches and patches separately': 'Giữ lỗ chân lông, làm đều đốm và mảng loang riêng từng cỡ',
  'Frequency Separation splits skin into colour and texture at one size and smooths the colour layer — the method every earlier edit uses. Multi-scale splits it into six sizes instead: pores and fine texture stay untouched, blotches and small marks are evened out, and a separate slider handles broad uneven patches. Strong edges such as the nose, cheek contour and jaw line are kept. The two methods reach different sizes, so the same number does not look the same — set the slider again after switching.':
    '«Tách tần số» chia da thành lớp màu và lớp vân ở một cỡ rồi làm mịn lớp màu — cách mọi chỉnh sửa trước đây vẫn dùng. «Đa tầng» chia da thành sáu cỡ: lỗ chân lông và vân mịn giữ nguyên, đốm và vết nhỏ được làm đều, còn mảng loang lớn có thanh riêng. Cạnh rõ như sống mũi, gò má, đường hàm được giữ. Hai cách chạm những cỡ khác nhau nên cùng một con số không cho cùng một vẻ — đổi cách thì chỉnh lại thanh.',
  'Multi-scale Smoothing': 'Làm mịn đa tầng',
  'Fine Texture': 'Vân mịn',
  'Pores, peach fuzz and fine skin texture — 0 keeps them exactly': 'Lỗ chân lông, lông tơ và vân da mịn — 0 là giữ nguyên',
  'Blotches': 'Đốm & thâm',
  'Small marks, old acne marks and patches a few millimetres across': 'Vết nhỏ, thâm mụn cũ và mảng cỡ vài milimét',
  'Broad Unevenness': 'Loang lớn',
  'Larger uneven patches of colour — face shape and shading are never flattened': 'Mảng màu loang lớn hơn — khối mặt và bóng đổ không bao giờ bị làm phẳng',
  /* ── HM-RT-15 — DÁN CỘNG THÊM + CHỈNH CÙNG LÚC nhiều ảnh: hộp Chép («Khi dán»), menu chuột
     phải dải phim (`MenuDaiPhim`), dòng xem trước (`TomTatCong`), chip trên dải phim, toast + nhãn
     bước của store. «Cộng» và «gán» phải đọc ra KHÁC nhau ở mọi chỗ — nhầm hai thứ là sai cả lô. */
  'When pasting': 'Khi dán',
  'Set values': 'Gán giá trị',
  'Add on top': 'Cộng thêm',
  'Every photo gets exactly these slider values': 'Mọi ảnh nhận đúng những con số này',
  'Each photo keeps its own edits; the change from default is added and clamped':
    'Mỗi ảnh giữ chỉnh sửa riêng; phần chênh so với mặc định được cộng vào rồi kẹp theo thanh',
  'Sliders add the difference from default to what each photo already has, clamped to the slider range. Switches, colours, curves and LUTs are set only where this photo changed them.':
    'Thanh trượt cộng phần chênh so với mặc định vào số mỗi ảnh đang có, kẹp trong dải của thanh. Công tắc, màu, đường cong và LUT chỉ được gán ở chỗ ảnh này có đổi.',
  'Pasting replaces the chosen tabs with exactly these values.': 'Dán sẽ thay các tab đã chọn bằng đúng những con số này.',
  'Nothing to add — every copied slider is at its default.': 'Không có gì để cộng — mọi thanh đã chép đều ở mặc định.',
  '+{n} sliders': '+{n} thanh',
  '1 setting set': '1 mục gán',
  '{n} settings set': '{n} mục gán',
  'Photo actions': 'Thao tác với ảnh',
  'Open this photo first — edits are copied from the photo on screen': 'Mở ảnh này trước — chỉnh sửa được chép từ ảnh đang hiện trên khung xem',
  'Paste as set values': 'Dán gán giá trị',
  'Paste as set values to {n} photos': 'Dán gán giá trị cho {n} ảnh',
  'Add edits on top': 'Dán cộng thêm',
  'Add edits on top of {n} photos': 'Dán cộng thêm cho {n} ảnh',
  'Add on top of all {n} shown': 'Cộng thêm cho cả {n} ảnh đang hiện',
  'Every slider you release on the open photo is added to the selected photos too':
    'Mỗi thanh bạn nhả tay trên ảnh đang mở cũng được cộng vào các ảnh đang chọn',
  'Every slider you release on the open photo is added to the selected photos too. Click to stop.':
    'Mỗi thanh bạn nhả tay trên ảnh đang mở cũng được cộng vào các ảnh đang chọn. Bấm để dừng.',
  'Edit {n} photos together': 'Chỉnh cùng lúc {n} ảnh',
  'Stop editing together': 'Dừng chỉnh cùng lúc',
  'Editing {n} together': 'Chỉnh cùng lúc {n}',
  /* HM-RT-15 pha 2b — câu trên ô «—» của thanh (`panels/oLech.ts`): nói CẢ hai hợp đồng. */
  'Photos differ here. Dragging adds the change to all {n}; typing a value or double-clicking sets them all.':
    'Các ảnh đang lệch nhau ở thanh này. Kéo: cộng phần thay đổi cho cả {n} ảnh · gõ số hoặc nhấp đúp: đặt cùng một giá trị.',
  'Add to {n}': 'Cộng cho {n}',
  'Add the copied edits on top of the selected photos — each keeps its own edits (⌘⇧V)':
    'Cộng chỉnh sửa đã chép vào các ảnh đang chọn — mỗi ảnh giữ chỉnh sửa riêng (⌘⇧V)',
  /* «CỘNG THÊM» đứng ĐẦU câu: toast cắt đuôi khi tên ảnh dài (đo 24/09: «…(1 t…»), và chữ phải
     còn trên màn là chữ nói bảng chép này sẽ CỘNG. */
  'Copied to ADD on top: edits from {name} ({n} tabs) — select photos and press ⌘⇧V':
    'Đã chép để CỘNG THÊM: chỉnh sửa từ {name} ({n} tab) — chọn ảnh rồi bấm ⌘⇧V',
  'Nothing changed — the copied edits add nothing to these photos.':
    'Không ảnh nào đổi — chỉnh sửa đã chép không cộng thêm được gì cho các ảnh này.',
  '{name} is the photo these edits were copied from — it already has them.':
    '{name} là ảnh nguồn của bảng chép — nó đã có sẵn các chỉnh sửa này.',
  'This is the photo the edits were copied from — it already has them':
    'Đây là ảnh nguồn của bảng chép — nó đã có sẵn các chỉnh sửa này',
  'Added the copied edits on top of 1 photo — each keeps its own edits': 'Đã cộng chỉnh sửa vào 1 ảnh — ảnh giữ chỉnh sửa riêng',
  'Added the copied edits on top of {n} photos — each keeps its own edits': 'Đã cộng chỉnh sửa vào {n} ảnh — mỗi ảnh giữ chỉnh sửa riêng',
  'Paste edits (add)': 'Dán cộng thêm',
  'Sync edits (add)': 'Cộng thêm cả lô',
  // ── Thẻ «Giải phóng dung lượng» — sổ RAM theo máy (hiệu năng 04/09) ──
  'Engine cache: {tran} MB ceiling · {n} sessions ({mode} GB mode)': 'Cache engine: trần {tran} MB · {n} phiên (chế độ {mode} GB)',

  /* ── TAB AI (04/09 — bảng `STR` của AiPanel dời về đây; chuỗi nguồn câu thường, không HOA) ──
     Gate `check:ai:noimay` đọc HAI dòng dưới bằng regex: nhãn «Chạy tại máy» và cụm «không tài
     khoản, không khoá API». Đổi chữ thì đổi gate cùng lượt. */
  'Runs on this Mac': 'Chạy tại máy',
  'Every path in this tab processes photos on this Mac. Your photos never leave this machine: no account, no API key, no credits. Only the one-time AI pack installation needs a network.':
    'Mọi đường trong tab này xử lý ảnh ngay trên máy. Ảnh KHÔNG rời khỏi máy: không tài khoản, không khoá API, không tín dụng. Chỉ lần cài bộ AI ban đầu cần mạng.',
  'Generate Image': 'Sinh ảnh',
  'e.g. a red apple on a white table': 'ví dụ: a red apple on a white table',
  'Image Size': 'Khổ ảnh',
  /* 04/09: bốn nhãn chữ Square/Portrait/Landscape/Story đã bỏ — ô khổ ảnh nay ghi TỈ LỆ mono
     (`1:1` `3:4` `4:3` `9:16`), không có gì để dịch. */
  'How many refinement passes. This model is distilled, so 4 steps already give an image; more steps cost almost linearly more time for very little gain.':
    'Bao nhiêu vòng vẽ lại. Model này đã chưng cất nên 4 bước đã ra ảnh; thêm bước thì lâu hơn gần như tuyến tính mà đổi lại rất ít.',
  'Prompt Adherence': 'Độ bám câu lệnh',
  'How tightly the engine follows your description. Too high burns and stiffens the image; for a distilled model around 1 is the right place.':
    'Engine bám sát câu lệnh tới mức nào. Cao quá thì ảnh cháy và cứng; với model chưng cất thì quanh 1 là đúng chỗ.',
  'Same prompt + same seed = the exact same image. Leave it at −1 for a different image every run. Press the dice to lock a seed and then tune the wording around it.':
    'Cùng một câu lệnh + cùng một seed ⇒ ĐÚNG tấm ảnh cũ. Để −1 là mỗi lượt một tấm khác. Bấm con xúc xắc để bốc một seed cố định rồi tinh chỉnh câu lệnh quanh nó.',
  '−1 · random': '−1 · ngẫu nhiên',
  'Roll': 'Bốc seed',
  'Roll a fixed seed, then tune the wording around it': 'Bốc một seed cố định, rồi tinh chỉnh câu lệnh quanh nó',
  /* Nút của tab AI dùng khoá `'Generate Image'` ở trên, KHÔNG dùng `'Generate'` — «Tạo video»
     của MiniMax là một câu khác. Lời dặn tay cũ («đừng khai trùng, mảnh sau sẽ đè») nay do máy
     canh: `check:i18n:vacham`, ngưỡng 0. */
  'Loading engine… the first run can take a while': 'Đang nạp engine… lượt đầu có thể lâu',
  'Drawing… step {b}/{t}': 'Đang vẽ… bước {b}/{t}',
  'FLUX.2-klein-4B is not installed — {n} file(s) missing, 6.97 GB one-time download.':
    'Chưa cài model FLUX.2-klein-4B — thiếu {n} file, tải một lần 6,97 GB.',
  'Open Config Hub': 'Mở Trung tâm cấu hình',
  'Type a description first.': 'Gõ câu lệnh trước đã.',
  'Cancelled.': 'Đã huỷ.',
  'The engine stopped: {m}': 'Engine dừng giữa chừng: {m}',
  'Generated: {name} — now on the canvas': 'Đã sinh: {name} — đang hiện trên canvas',
  'Keep This One': 'Giữ bản này',
  'Saved: {name}': 'Đã lưu: {name}',
  'Discard': 'Bỏ',
  'Erase Object': 'Xoá vật thể',
  'Runs on this Mac, nothing leaves it: the LaMa inpainter ships inside the app. Brush over the stranger or the object, then press Erase — the engine paints the hidden background back in. Hold Alt to un-paint, [ ] resizes the brush. The original is never overwritten: «Keep This One» writes a new file next to it, suffixed _AI_01.':
    'Chạy tại máy, không ra mạng: bộ vá LaMa đã đóng kèm trong app. Quét cọ lên người lạ hay vật lạ rồi bấm Xoá — engine sinh lại phần nền bị che. Giữ Alt để tô bớt, phím [ ] đổi cỡ cọ. Kết quả KHÔNG đè ảnh gốc: bấm «Giữ bản này» thì nó thành một file mới cạnh ảnh gốc, tên có đuôi _AI_01.',
  '512 px': '512 px',
  '1024 px': '1024 px',
  'Paint a region first.': 'Tô vùng cần thay trước.',
  'The photo is still processing. Wait for the preview, then try again.': 'Ảnh đang được xử lý. Đợi bản xem trước hoàn tất rồi thử lại.',
  'Image generation mode': 'Chế độ tạo ảnh',
  'Experimental: generated edges may be visible or differ in colour. Review the separate result before saving; the source stays unchanged.': 'Thử nghiệm: mép vùng tạo mới có thể lộ hoặc lệch màu. Xem ảnh kết quả riêng trước khi lưu; ảnh nguồn được giữ nguyên.',
  'Text to image': 'Tạo ảnh từ mô tả',
  'Restyle this photo': 'Biến đổi ảnh này',
  'Replace painted area': 'Thay vùng đã tô',
  'Expand canvas': 'Mở rộng khung ảnh',
  'Uses current Retouch adjustments, without design overlays. Creates a new image at the selected working size.': 'Dùng các chỉnh sửa Retouch hiện tại, không gồm lớp thiết kế. Tạo ảnh mới ở kích thước làm việc đã chọn.',
  'Aspect ratio is preserved; mirrored padding aligns the canvas to 64 pixels.': 'Giữ tỷ lệ ảnh; đệm soi gương để khung chia hết cho 64 pixel.',
  'Amount of change': 'Mức thay đổi',
  'Four actual levels at four steps. Higher values change more of the source.': 'Bốn mức thực ở bốn bước. Mức cao thay đổi ảnh gốc nhiều hơn.',
  'Paint on the full image; crop and rotation are temporarily hidden. Outside the painted mask stays unchanged in the working image. Results depend on the subject.': 'Tô trên toàn ảnh; tạm ẩn cắt và xoay. Ngoài vùng tô được giữ nguyên trên ảnh làm việc. Kết quả phụ thuộc chủ thể.',
  'Paint region': 'Tô vùng cần thay',
  /* HM-AI-18 — nhóm «Clip động» của tab AI: ảnh đã chỉnh làm khung đầu F2V của MiniMax. */
  'Motion Clip': 'Clip động',
  'Runs on this Mac: turns this edited photo into the start frame of a MiniMax F2V video. F2V stretches a start frame that does not match the video size, so the engine first exports the photo at the nearest MiniMax size (16:9 · 9:16 · 1:1 · 4:3 · 3:4), cropped around the faces, without design layers. You write the prompt and press Generate in MiniMax — nothing runs on its own. Every MiniMax video carries an AI label in its file metadata.':
    'Chạy tại máy: biến ảnh đã chỉnh này thành khung đầu của một video F2V trong MiniMax. F2V kéo giãn khung đầu nào lệch khổ video, nên engine xuất ảnh trước ở khổ MiniMax gần nhất (16:9 · 9:16 · 1:1 · 4:3 · 3:4), cắt lấy mặt làm tâm, không kèm lớp thiết kế. Bạn tự gõ prompt và bấm TẠO VIDEO trong MiniMax — không có gì tự chạy. Mọi video MiniMax đều mang nhãn AI trong metadata của file.',
  'Nearest MiniMax size, cropped around the faces. The video file carries an AI label in its metadata.':
    'Khổ MiniMax gần nhất, cắt lấy mặt làm tâm. File video mang nhãn AI trong metadata.',
  'Open in MiniMax': 'Mở trong MiniMax',
  'Exporting the start frame…': 'Đang xuất khung đầu…',
  'MiniMax runs only in the desktop app.': 'MiniMax chỉ chạy trên bản cài.',
  'MiniMax is generating a video — wait for it to finish, then try again.':
    'MiniMax đang tạo một video — đợi xong rồi thử lại.',
  'MiniMax is not available in this build.': 'Bản này không có MiniMax.',
  'Could not export this photo as a start frame — try again.': 'Không xuất được ảnh này làm khung đầu — thử lại.',
  'Opened in MiniMax as the F2V start frame — {aspect} · {w}×{h}. Write a prompt, then press Generate.':
    'Đã mở trong MiniMax làm khung đầu F2V — {aspect} · {w}×{h}. Gõ prompt rồi bấm TẠO VIDEO.',
  /* HM-AI-09 — «Thay vùng tô» ở khổ gốc: sinh trên vùng cắt quanh mặt nạ, engine ghép về khổ gốc. */
  'Result size': 'Khổ kết quả',
  'Working size': 'Khổ làm việc',
  'Full resolution': 'Khổ gốc',
  'Full resolution generates on a crop around the painted area, then blends it back into the original-size photo; outside the painted area stays pixel-identical. Working size is the previous behaviour, kept for comparison.':
    'Khổ gốc sinh trên vùng cắt quanh chỗ tô rồi ghép lại vào ảnh ở kích thước gốc; ngoài vùng tô giữ nguyên từng điểm ảnh. Khổ làm việc là cách cũ, giữ lại để so sánh.',
  'Uses current Retouch adjustments, without design overlays. Creates a new image at the original size.':
    'Dùng các chỉnh sửa Retouch hiện tại, không gồm lớp thiết kế. Tạo ảnh mới ở kích thước gốc.',
  'Describe what should fill the painted area (for example “plain studio backdrop”), not the object to remove. Naming nearby hair or people can make the model draw more of them.':
    'Tả thứ cần lấp vào vùng tô (ví dụ «phông studio trơn»), đừng tả vật cần xoá. Nêu tóc hay người ở gần có thể khiến model vẽ thêm chúng.',
  'Border on each side': 'Viền mỗi cạnh',
  'Open a photo first.': 'Mở một ảnh trước đã.',
  'Take Brush': 'Cầm cọ',
  'Drop Brush': 'Nhả cọ',
  '{n} strokes': '{n} nét',
  'Clear Strokes': 'Xoá nét',
  '~{o} tiles · {mp} MP masked': '~{o} ô · {mp} MP mặt nạ',
  '~{s}s': '~{s}s',
  'Nothing brushed yet — take the brush and paint over what should go.': 'Chưa quét nét nào — cầm cọ và tô lên vật cần xoá.',
  /* ── Danh sách vật thể đã dò (05/09, FEEDBACK §1.4 — thay dãy nút ghost bằng ListRow) ── */
  'Detected objects': 'Vật thể đã dò',
  '{p}% confidence · {a}% of frame': 'tin cậy {p}% · {a}% khung',
  'whole box': 'cả hộp',
  'Tap a row to select it — its mask shows on the canvas. Tap again to deselect; trim with the brush before erasing.':
    'Bấm một dòng để chọn — mặt nạ của nó hiện ngay trên canvas. Bấm lại để bỏ chọn; cầm cọ tô bớt trước khi xoá.',
  'Tap a row to select it — the whole box shows on the canvas. Tap again to deselect; trim with the brush before erasing.':
    'Bấm một dòng để chọn — cả hộp của nó hiện trên canvas. Bấm lại để bỏ chọn; cầm cọ tô bớt trước khi xoá.',
  'Will erase: {what}': 'Sẽ xoá: {what}',
  '{n} object(s)': '{n} vật thể',
  '{n} brush strokes': '{n} nét cọ',
  'Wide selection: the engine runs {o} patches back to back (512 px per tile). A tighter brush is much faster.':
    'Vùng quét rộng: engine phải chạy {o} lượt vá nối nhau (mỗi ô 512 px). Quét hẹp lại thì nhanh hơn nhiều.',
  'The running engine is older than the app and has no large-area inpainting, so this button is locked. Restart the engine in Config Hub.':
    'Engine đang chạy cũ hơn app và chưa có đường vá vùng lớn, nên nút khoá. Khởi động lại engine ở Trung tâm cấu hình.',
  'Building the mask…': 'Đang dựng mặt nạ…',
  'Inpainting… a wide area takes a while': 'Đang vá… ô lớn có thể lâu',
  'Writing the temp file…': 'Đang ghi bản tạm…',
  'Stopped waiting. The patch already in flight finishes on the engine side and then stops.':
    'Đã thôi chờ. Lượt vá đang dở bên engine chạy nốt rồi tự dừng.',
  'Nothing brushed yet.': 'Chưa quét nét nào.',
  'Done in {s}s': 'Xong trong {s}s',

  /* ── TAB NỀN (04/09 — hai nhóm đổi tên, hai đoạn văn cuối thành chấm «?») ── */
  'Backdrop cleanup': 'Dọn phông',
  'Three cheap passes on the coarse background mask — flatten creases, even out the lighting, remove banding. While the background is being replaced or blurred they follow the precise subject matte instead, so the same value gives a cleaner edge.':
    'Ba lượt rẻ trên mask nền thô — làm phẳng nếp, đều sáng, khử dải màu. Khi đang đổi nền hoặc làm mờ nền, chúng chuyển sang mask tinh của chủ thể, nên cùng một giá trị cho biên nét hơn.',
  'Background blur': 'Làm mờ nền',
  'Cuts the subject out at hair level first, then blurs only what is behind — the way a wide aperture does. The cutout runs once per photo and is cached: that is the wait shown above, paid once.':
    'Tách chủ thể tới từng sợi tóc trước, rồi chỉ làm mờ phần phía sau — như một khẩu độ mở rộng. Việc tách chạy một lần mỗi ảnh rồi cache: đó là lượt chờ ở trên, trả một lần.',

  /* ── TAB TRANG ĐIỂM (04/09 — hint dài + title dài gộp thành một chấm «?») ── */
  'Darkens and thickens the real upper lashes on their own matte — no stamped-on lash sprite. The first drag on a photo runs the lash model (~1.5 s per eye, once) — after that the sliders respond instantly.':
    'Làm đậm và dày chính hàng mi trên THẬT trên matte của nó — không dán sprite mi vẽ sẵn. Lần kéo đầu trên một ảnh chạy model dò mi (~1,5 s mỗi mắt, MỘT lần) — các lần kéo sau slider phản hồi tức thì.',
  'Dyes the whole head one color while every strand, rim light and shadow stays — it changes the SHADE, not the brightness, so a dark head of hair stays dark. The first drag segments the hair on the FULL frame (~0.3 s, once per photo) — after that the slider responds in about 60 ms.':
    'Nhuộm cả mái một màu mà từng sợi, ánh viền và bóng đổ vẫn còn — nó đổi SẮC chứ không đổi độ sáng, nên tóc đen vẫn là tóc đen. Lần kéo đầu phải tách mái tóc trên KHUNG ĐẦY ĐỦ (~0,3 s, một lần mỗi ảnh) — sau đó thanh phản hồi khoảng 60 ms.',
  'Recolors the iris and keeps its real texture — the pupil and the catchlight are held out so neither picks up a tint. The link button between the two rulers: drag one side and the other follows. The link lives in the UI — the engine only ever receives two numbers.':
    'Đổi màu mống mắt mà giữ nguyên vân mống thật — đồng tử và đốm bắt sáng được chừa ra nên không ăn màu. Nút khoá giữa hai thước: kéo một bên là bên kia đi theo. Khoá sống ở UI — engine chỉ nhận hai con số.',

  /* ── Khuôn cọ chung `ui/BrushToolbar` (04/09) — nút bật/tắt mới của Healing, chấm «?» của Design ── */
  'Heal by hand': 'Vá bằng tay',
  'Healing… drag on the photo': 'Đang vá… kéo trên ảnh',
  'About drawing': 'Về cách vẽ',

  /* ── TAB CẮT & XOAY · nút «Cắt tự động» (04/09) ──────────────────────────────────────────
     Câu LÝ DO dưới nút KHÔNG nằm ở đây: engine tự viết cả bản Việt lẫn bản Anh
     (`autocrop.py` → `reason_vi`/`reason_en`) và panel chọn theo ngôn ngữ đang dùng. Dịch lại
     ở app là dựng một bản sao thứ hai của cùng một luật, và bản sao ấy sẽ lệch ngay lần đầu
     ai đó chỉnh một hằng số bố cục. */
  'Auto crop': 'Cắt tự động',
  'Reading the frame…': 'Đang đọc khung…',
  'Engine places the box: eyes on the upper third, crown and chin kept, bottom edge off a joint':
    'Engine đặt hộp: mắt trên đường 1/3, giữ đỉnh đầu và cằm, cạnh dưới không cắt ngang khớp',
  'The engine returned a crop box that cannot be read.': 'Engine trả về một hộp cắt không đọc được.',
  'This engine build has no auto crop yet — restart the engine service and this button works.':
    'Bản engine này chưa có cắt tự động — khởi động lại dịch vụ engine là nút chạy.',
  /* ── Phóng to bằng AI trong hộp thoại Xuất (04/09) ──────────────────────────────────── */
  'AI upscaling': 'Phóng to bằng AI',
  'Export at the size above': 'Xuất đúng khổ ở trên',
  'Rebuilds detail with Real-ESRGAN — slower, larger files': 'Real-ESRGAN dựng lại chi tiết — chậm hơn, file nặng hơn',
  'AI upscaling ×2/×4 needs a one-time 128 MB download — Config Hub › Retouch.': 'Phóng to ×2/×4 cần tải một lần 128 MB — Trung tâm cấu hình › Retouch.',
  '{n}× the original resolution': 'gấp {n} lần khổ gốc',
  '+≈{s} per photo': '+≈{s} mỗi ảnh',
  'AI upscaling is off for this batch — the weights are not on disk. Download them in Config Hub › Retouch.': 'Lô này không phóng to — chưa có trọng số trên đĩa. Tải ở Trung tâm cấu hình › Retouch.',

  /* ── DÒ VẬT THỂ trong lối «Xoá vật thể» của tab AI (04/09) ──────────────────────────────
     Nhãn nút là «Dò vật thể» chứ không phải tên model: người bấm cần biết nút LÀM GÌ, còn tên
     YOLOX thì đứng ở thẻ model trong Trung tâm cấu hình, nơi giấy phép mới là chuyện. */
  'Find Objects': 'Dò vật thể',
  'Nothing found': 'Không thấy gì',
  '{n} found': 'thấy {n}',
  'Object finding needs a 36 MB model — download it in Config Hub › Retouch. Until then, brush by hand.':
    'Dò vật thể cần một model 36 MB — tải ở Trung tâm cấu hình › Retouch. Trong lúc chờ, cứ quét cọ tay.',

  /* ── CHỈ ĐỂ CHỌN (SAM 2.1, 04/09 chiều) — bước kế của «Dò vật thể» ngay trên ─────────────
     Nhãn nút nói VIỆC («Chỉ để chọn»), không nói tên model: tên SAM 2.1 đứng ở thẻ model trong
     Trung tâm cấu hình, nơi giấy phép và dung lượng mới là chuyện phải đọc.
     «Rộng hơn / Hẹp hơn» chứ không phải «Phương án 1/2/3»: ba mặt nạ lồng nhau thì thứ người
     dùng muốn nói là RỘNG hay HẸP, còn chỉ số kênh là chuyện của bản xuất ONNX. */
  'Point to Select': 'Chỉ để chọn',
  'Selecting…': 'Đang chọn…',
  '{p}% of frame': '{p}% khung',
  'Wider': 'Rộng hơn',
  'Tighter': 'Hẹp hơn',
  'Done Picking': 'Xong',
  'Dab the brush on what should go, then press. The eraser brush dabs mean “not this”.':
    'Chấm cọ lên thứ cần bỏ rồi bấm. Chấm bằng cọ tô bớt nghĩa là «không phải cái này».',
  'Dab again to refine, or trim with the brush before erasing.':
    'Chấm thêm để gọt cho đúng, hoặc tô bớt bằng cọ rồi hãy bấm Xoá.',
  'Point-to-select needs a 149 MB model — download it in Config Hub › Retouch. Until then, use the box list or the brush.':
    'Chỉ để chọn cần một model 149 MB — tải ở Trung tâm cấu hình › Retouch. Trong lúc chờ, dùng danh sách hộp hoặc cọ tay.',

  /* ── ÁNH SÁNG 3D (04/09) — nhóm thứ bảy của tab Chỉnh chân dung + thẻ model ở Config Hub ──
     Nhãn nhóm ghi «3D» để tách hẳn khỏi «Sáng-tối khối» (Dodge & Burn) ngay bên trên: hai thứ
     đều làm ảnh sáng lên, nhưng một cái vẽ theo đường nét mặt còn cái này đọc KHỐI thật của chủ
     thể. Người kéo phải phân biệt được hai nhóm ấy trước khi kéo. */
  '3D Lighting': 'Ánh sáng 3D',
  /* Nhãn của KHỐI trong Config Hub — chữ thường vì `SectionLabel` tự viết hoa. */
  '3D lighting': 'Ánh sáng 3D',
  'Relight Strength': 'Cường độ đèn',
  'Adds one virtual directional lamp onto the subject only. It works in luminance, so skin colour never shifts, and it soft-clips, so highlights never blow out.':
    'Thêm một ngọn đèn ảo có hướng, chỉ rọi lên chủ thể. Đèn làm việc ở độ sáng nên màu da không đổi, và kẹp mềm nên vùng sáng không cháy.',
  'Light Left / Right': 'Đèn trái / phải',
  'Light Low / High': 'Đèn thấp / cao',
  'Light Softness': 'Độ mềm của đèn',
  /* 05/09 (mục 3.6): thanh «Làm dịu đèn có sẵn» + câu «?» của nhóm đổi vì nay dời được đèn. */
  'Estimates the subject’s depth, derives surface normals from it, and lights that form. Fade the light the photo already has, then add a lamp from a new direction — that is how a light gets moved.':
    'Máy ước lượng chiều sâu của chủ thể, suy ra pháp tuyến bề mặt rồi rọi đèn theo đúng khối ấy. Làm dịu ngọn đèn vốn có trong ảnh rồi thêm một ngọn đèn từ hướng khác — đó là cách dời đèn.',
  'Fade Existing Light': 'Làm dịu đèn có sẵn',

  /* ── TAB MAKEUP › SON · MÁ: port GPUPixel (05/09) — hai câu «?» đổi vì hành vi đổi:
     độ sáng môi bám màu son (multiply ở tần thấp), đốm phấn má tan về mọi phía. ── */
  '0 leaves the lips untouched. 100 is the "natural" ceiling (a rich professional tint) — the knob that raises that ceiling lives in Control Center. Depth follows the swatch: a deep shade darkens the lip like real pigment, a pale one barely does.':
    '0 là môi nguyên vẹn. 100 = trần «tự nhiên» (tint đậm chuyên nghiệp) — núm nới trần nằm trong Trung tâm cấu hình. Độ đậm bám theo swatch: son trầm làm môi tối đi như sắc tố thật, son nhạt gần như không.',
  'Blush and «Rosy Complexion» over in Portrait share the cheek mask but stay independent: Rosy pushes the SKIN tone, Blush is a powder layer in a color you choose — a soft patch on the cheekbone that fades in every direction.':
    'Má hồng và «Sắc hồng» bên Portrait dùng chung mask má nhưng độc lập: Sắc hồng đẩy tông DA, Má hồng là lớp phấn có màu chọn được — một đốm mềm trên gò má, tan về mọi phía.',

  /* ── TAB MAKEUP › BA «LOOK» MỘT CHẠM (08/09, mục S6-look — mở lại thứ bị cất 31/07) ──
     Ba khoá một-từ này là NHÃN CHIP, cố ý ngắn: hàng chip nằm trong khối sticky rộng ~280px và
     phải đứng cùng hàng với nhau. `t()` gọi chúng qua biến (`t(look.label)`) nên `check:i18n:keys`
     — vốn chỉ quét chuỗi literal — KHÔNG với tới; chỗ canh ba khoá này là `npm run check:look`
     phép 7, tra thẳng vào từ điển. */
  'Natural': 'Tự nhiên',
  'Office': 'Công sở',
  'Evening': 'Dạ tiệc',
  'One tap sets every makeup slider to this look. Hair dye, contact lenses and the Makeup switch are left alone.':
    'Một chạm đặt mọi thanh trang điểm về bộ số của look này. Màu nhuộm tóc, lens và công tắc Trang điểm thì không bị đụng.',

  /* ── TAB MAKEUP › MẮT: KẺ MẮT MÍ TRÊN (05/09, mục 3.5 — nhóm makeup thứ mười) ── */
  'Eyeliner': 'Kẻ mắt',
  'Eyeliner Color': 'Màu kẻ mắt',
  'Wing': 'Đuôi mắt',
  'Upper lid only — a lower line reads as a dark circle in a portrait. The line hugs this face’s real lash line: thin at the inner corner, fuller toward the tail, and it never enters the eye or climbs onto the brow.':
    'Chỉ mí trên — kẻ mí dưới trên ảnh chân dung đọc ra là quầng thâm. Nét bám đúng bờ mi thật của khuôn mặt này: mảnh ở khoé trong, dày dần về đuôi, và không bao giờ rơi vào lòng mắt hay leo lên chân mày.',
  'Two eyes, two numbers — the eye further from the lens is usually lined a touch heavier to balance the perspective. The link button ties the two rulers together.':
    'Hai mắt, hai con số — mắt ở xa ống kính thường kẻ đậm hơn một chút để cân phối cảnh. Nút khoá nối hai thước lại với nhau.',
  'Length of the flick past the outer corner, along the lash line and tilted up. 0 stops the line at the corner; a wing is a look, not a default.':
    'Độ dài đuôi vuốt ra ngoài khoé mắt, theo bờ mi và hếch lên. 0 là nét dừng ngay khoé; đuôi mắt là một look, không phải mặc định.',
  'Charcoal': 'Than chì',
  'Deep Navy': 'Navy sẫm',
  'Flattens the directional shading the photo’s own key light left on the subject — fitted on the face’s real form, applied in proportion, so pores and hair strands stay. Hard-edged cast shadows and specular hot-spots are not touched: pair it with Remove Cast Shadows for those.':
    'San phẳng phần sáng-tối có hướng mà đèn chính của buổi chụp để lại trên chủ thể — khớp trên khối thật của khuôn mặt, nhân theo tỉ lệ nên lỗ chân lông và sợi tóc còn nguyên. Bóng đổ có biên cứng và điểm loá không bị đụng: kéo thêm «Khử bóng đổ» cho những chỗ ấy.',
  'Remove Cast Shadows': 'Khử bóng đổ',
  'Lifts the dark patches on skin that the face’s own shape cannot explain — a nose shadow on the cheek, a fringe across the forehead. The shaded side of a face is form, not a cast shadow, so it is left alone.':
    'Nâng những mảng tối trên da mà hình khối của chính khuôn mặt không giải thích được — bóng mũi hắt lên má, tóc mái đổ xuống trán. Nửa mặt tối vì quay khỏi đèn là KHỐI chứ không phải bóng đổ, nên được để yên.',
  '3D lighting needs a 99 MB depth model — download it in Config Hub › Retouch.':
    'Ánh sáng 3D cần một model chiều sâu 99 MB — tải ở Trung tâm cấu hình › Retouch.',
  'Light + shadow knobs': 'Mở hai núm ánh sáng',
  'READY': 'CÓ',

  /* ── PHỤC HỒI CHI TIẾT (04/09) — nhóm thứ tám của tab Chỉnh chân dung ────────────────────
     Nhãn nhóm KHÔNG có chữ «AI» dù nó chạy bằng mạng: cả tab này đã đầy thứ chạy bằng mạng
     (dò mặt, tách nền, vá LaMa) và không nhãn nào khoe điều đó. Chữ phải nói NÓ LÀM GÌ. */
  'Detail Restoration': 'Phục hồi chi tiết',
  'Rebuilds facial texture that compression, low light or a soft lens erased. It runs on the face you photographed — it does not generate a new one. Costs about 1.2 s per face, no matter how large the image is.':
    'Dựng lại kết cấu khuôn mặt mà nén ảnh, thiếu sáng hay ống kính mềm đã xoá đi. Nó chạy trên đúng khuôn mặt đã chụp — nó KHÔNG sinh ra một khuôn mặt mới. Tốn khoảng 1,2 giây mỗi mặt, ảnh to hay nhỏ cũng vậy.',
  'Face Detail': 'Chi tiết khuôn mặt',
  'Rebuilds the whole face inside the face outline — eyes, lashes, brows, lips, teeth and skin. Strong values let the network redraw a squinting eye, so keep it low on faces you must not change.':
    'Dựng lại cả khuôn mặt bên trong đường viền mặt — mắt, mi, mày, môi, răng và da. Kéo mạnh là cho mạng vẽ lại cả con mắt đang nheo, nên với ảnh không được phép đổi mặt thì để thấp.',
  'Skin Detail': 'Chi tiết da',
  'Same pass, skin only — eyes, brows, lips and teeth are excluded, and it is blended at half strength. This is the everyday setting: it cleans up texture without letting the network redraw the eyes.':
    'Cùng một lượt chạy, nhưng chỉ vùng da — mắt, mày, môi, răng được chừa ra, và pha yếu một nửa. Đây là núm dùng hằng ngày: nó dọn kết cấu da mà không cho mạng vẽ lại đôi mắt.',
  'Detail restoration needs a 292 MB model — download it in Config Hub › Retouch.':
    'Phục hồi chi tiết cần một model 292 MB — tải ở Trung tâm cấu hình › Retouch.',
  'Needs the depth model — get it in Config Hub.': 'Cần model chiều sâu — tải trong Trung tâm cấu hình.',
  'Needs the restore model — get it in Config Hub.': 'Cần model phục hồi — tải trong Trung tâm cấu hình.',
  'Needs the finder model — get it in Config Hub.': 'Cần model dò vật thể — tải trong Trung tâm cấu hình.',
  /* ── Tìm theo mô tả (05/09, Grounding DINO — nửa còn thiếu của «Dò vật thể») ── */
  'Find what?': 'Tìm gì?',
  'e.g. glasses, microphone, hand': 'ví dụ: kính, micro, bàn tay',
  'Type what to find, in English — kính, micro, tay are translated for you. Separate several with commas.':
    'Gõ thứ cần tìm, tiếng Anh dò tốt nhất — kính, micro, tay được dịch hộ. Nhiều thứ thì ngăn bằng dấu phẩy.',
  'Find': 'Tìm',
  'Finding…': 'Đang tìm…',
  'Finding “{q}”… about {s}s': 'Đang tìm «{q}»… khoảng {s}s',
  '{n} found for “{q}”': 'thấy {n} cho «{q}»',
  'Nothing found for “{q}” — try another word.': 'Không thấy gì cho «{q}» — thử chữ khác.',
  'by description': 'theo mô tả',
  'Needs the description model — get it in Config Hub.': 'Cần model dò theo mô tả — tải trong Trung tâm cấu hình.',
  'Finding by description needs a 719 MB model — download it in Config Hub › Retouch. Until then, use the object list or the brush.':
    'Tìm theo mô tả cần một model 719 MB — tải ở Trung tâm cấu hình › Retouch. Trước đó, dùng danh sách vật thể hoặc cây cọ.',
  'Needs the picker model — get it in Config Hub.': 'Cần model chọn vùng — tải trong Trung tâm cấu hình.',

  /* ── CHUẨN HOÁ HỘP THOẠI 05/09 — nhãn nhóm viết THƯỜNG thay chuỗi HOA cũ (luật chữ §1.5) ──
     Cột trái hộp «Khuôn xuất» từng in `TEMPLATES` — chuỗi HOA cuối cùng của mười hộp vừa chuyển
     sang `DialogShell`. Ba khoá HOA cũ (`EXPORT TEMPLATE` · `EXPORT TEMPLATES` · `TEMPLATES`) đã
     bị XOÁ khỏi `i18n.ts` ngày 10/09: sau lượt đổi 05/09 không còn nơi nào gọi chúng, và thứ duy
     nhất giữ `check:i18n` khỏi báo mồ côi là một dòng trong docs — cổng cố ý coi «được nhắc trong
     docs» là còn người đọc, nên một khoá chết có thể trốn sau một câu văn. */
  'Templates': 'Khuôn',

  /* ── HỘP XUẤT ẢNH gọn lại (05/09, mục 1.6) ─────────────────────────────────────────────
     Ba thẻ phạm vi in TÊN lô + SỐ riêng (`Selected`/`Edited` sẵn có ở i18n.ts); năm chip đặt tên
     mang nhãn NGƯỜI thay mã token — mã thật chỉ còn trong `title` («Chèn {name}»). */
  'Original name': 'Tên gốc',
  'Date': 'Ngày',
  'Time': 'Giờ',
  'Sequence number': 'Số thứ tự',
  'Saved templates': 'Đã lưu',
  'About the estimate': 'Về ước tính thời gian',
  /* Đè bản cũ «Chỉ những ảnh đánh dấu GIỮ»: không CHỮ HOA nhấn mạnh trong câu (luật chữ §1). */
  'Only the photos marked KEEP': 'Chỉ ảnh đã đánh dấu Giữ',

  /* ── TOAST SAU KHI XUẤT gọn lại (05/09, mục 1.5) ──────────────────────────────────────
     Câu chính chỉ nói KẾT QUẢ; «bỏ qua» / «đổi tên» xuống dòng phụ mờ (`Toast.detail`). Hai khoá
     «to «{dir}»» đè bản cũ («…vào «Desktop»») bằng mũi tên — ngắn hơn, và một mũi tên đọc ra
     «rơi vào đâu» nhanh hơn một giới từ. Bản đầy đủ (tên từng file, «không file nào bị đè») vẫn
     ở hộp thoại Xuất. */
  'Exported 1 photo to «{dir}»': 'Đã xuất 1 ảnh → {dir}',
  'Exported {n} photos to «{dir}»': 'Đã xuất {n} ảnh → {dir}',
  'Exported {done}/{total} photos → {dir}': 'Đã xuất {done}/{total} ảnh → {dir}',
  'Exported {done}/{total} photos': 'Đã xuất {done}/{total} ảnh',
  '{n} skipped': '{n} ảnh bị bỏ qua',
  '{n} renamed “ (2)” — same name was already in the folder': '{n} file đổi tên « (2)» — thư mục đã có file trùng tên',

  /* ── «Size» KHÔNG phải «Dung lượng» (05/09, R-04) ─────────────────────────────────────────
     Khoá `Size` của hub nghĩa là DUNG LƯỢNG FILE (hộp tải model), nhưng năm chỗ khác mượn nó cho
     KÍCH THƯỚC: khổ ảnh, cỡ hạt phim, cỡ cọ, cỡ emoji. Một khoá không mang được hai nghĩa — tách
     khoá theo ngữ cảnh; khổ ảnh dùng `Image size` («Khổ ảnh») và cỡ cọ dùng `Brush size` («Cỡ cọ»)
     đã có sẵn. */
  'Grain size': 'Cỡ hạt',
  'Emoji size': 'Cỡ emoji',
  /* Tooltip nút «Vá bằng tay» — cùng khuôn với «Nắn tay» của tab Bóp mặt (05/09, R-15). */
  'Free-hand healing. Paint over a blemish and the engine fills it from the skin around it. Every drag is saved as its own stroke.':
    'Vá tự do. Tô lên vết cần xoá, engine lấp bằng vùng da xung quanh. Mỗi nhát kéo là một nét riêng, hoàn tác được từng nét.',

  /* ── SHOOT & ALBUM (05/09, feedback vòng 2 mục 4) — header/điều hướng, danh sách, editor, hộp
     dựng album, đường mở buổi. Khoá cũ của album (`Album`, `All albums`, `New Album`, …) vẫn ở
     `i18n.ts`; ở đây chỉ có khoá MỚI của mũi này. */
  'Back to Retouch': 'Về Retouch',
  'Back to Retouch (Esc)': 'Về Retouch (Esc)',
  'Back to all albums (Esc)': 'Về Tất cả album (Esc)',
  'Album — lay the kept photos of the shoot onto printable pages': 'Album — xếp ảnh GIỮ của buổi thành trang in',
  'Open an album to arrange its pages, then export the PDF.': 'Mở một album để sắp trang, rồi xuất PDF.',
  'edited {when}': 'sửa {when}',
  'Open this album': 'Mở album này',
  'Delete the album «{name}»?': 'Xoá album «{name}»?',
  'Only the album layout goes — no photo file is touched.': 'Chỉ bố cục album bị xoá — không đụng một file ảnh nào.',
  '{n} photos are open — an album lays them onto printable pages.': '{n} ảnh đang mở — album xếp chúng thành những trang in được.',
  'Open the shoot’s photos first — an album is built from them.': 'Mở ảnh của buổi chụp trước đã — album dựng từ chính những ảnh ấy.',
  'Add photos…': 'Thêm ảnh…',
  'Add photos to the library — they land in this tray': 'Thêm ảnh vào thư viện — ảnh sẽ nằm trong khay này',
  'No photos open — add some, or drop files from Finder onto a cell.': 'Chưa có ảnh — thêm ảnh, hoặc thả file từ Finder vào một ô.',
  'Saving…': 'Đang lưu…',
  'Saved': 'Đã lưu',
  'Saved {time}': 'Đã lưu {time}',
  'Could not save — check disk space': 'Không lưu được — kiểm tra dung lượng đĩa',
  'Saved to disk, but the album list was not updated': 'Đã ghi quyển, nhưng chưa cập nhật được mục lục — quyển có thể không hiện trong danh sách',
  'Not saved — autosave needs the desktop app': 'Chưa lưu — tự lưu chỉ chạy trên bản cài',
  'Cell {n}': 'Ô {n}',
  /* ẢNH TRONG Ô ALBUM (07/09) — cụm dưới canvas. «Cắt đầy ô»/«Thấy trọn ảnh» dịch theo KẾT QUẢ
     chứ không theo thuật ngữ CSS: người làm album nghĩ bằng «ảnh phủ kín» và «thấy hết ảnh»,
     không nghĩ bằng cover/contain. */
  'Cell is empty — pick a photo in the tray and press Enter, or drag it in':
    'Ô trống — chọn một ảnh trong khay rồi Enter, hoặc kéo vào',
  'Zoom': 'Phóng',
  /* DẢI «CHƯA LƯU ĐƯỢC» của màn album (08/09, audit R2-002). Câu chính nói HAI sự thật cùng lúc:
     ghi hỏng, VÀ bản sửa vẫn còn — vế sau mới là thứ ngăn người dùng hoảng. */
  'This album could not be saved — your changes are still here, but not on disk yet.':
    'Chưa lưu được quyển này — bản sửa của bạn vẫn còn, chỉ là chưa nằm trên đĩa.',
  /* Hộp «Album mới» dựng lại theo họ ba hộp Tạo mới (08/09). */
  'Pick the photos': 'Chọn ảnh',
  'Cells per page': 'Ô mỗi trang',
  Bleed: 'Tràn lề',
  'Enter a size': 'Nhập khổ trang',
  'Try saving again': 'Thử lưu lại',
  'Discard changes': 'Bỏ thay đổi',
  'Discard the unsaved changes?': 'Bỏ những thay đổi chưa lưu?',
  'The edits since the last successful save will be gone. The album on disk keeps its previous version.':
    'Những sửa đổi từ lần lưu thành công gần nhất sẽ mất. Quyển trên đĩa giữ nguyên bản trước đó.',
  'Fill cell': 'Cắt đầy ô',
  'Reset the photo inside this cell': 'Trả ảnh trong ô về mặc định',
  'Back to fill cell, 1×, centred': 'Về cắt đầy ô, 1×, canh giữa',
  /* HAI NGHĨA CỦA CÙNG MỘT CÚ KÉO (08/09, audit §4.5) — hai câu, mỗi câu cho một trạng thái
     chọn. Câu nào cũng nói CẢ cách vào lẫn việc làm được, vì người dùng đọc nó đúng lúc đang
     phân vân «kéo cái này thì ra gì». */
  'Drag inside the cell to move · scroll to zoom · drop another photo to replace':
    'Kéo trong ô để dời · lăn chuột để phóng · thả ảnh khác vào để thay',
  'Drag a photo to another cell to swap · click a cell to edit the photo inside':
    'Kéo ảnh sang ô khác để đổi chỗ · bấm một ô để chỉnh ảnh bên trong',
  'Remove photo from cell': 'Bỏ ảnh khỏi ô',
  'Remove the photo from the selected cell (Delete) — it stays in the tray': 'Bỏ ảnh khỏi ô đang chọn (Delete) — ảnh vẫn còn trong khay',
  'Photos flagged Keep': 'Ảnh đã gắn cờ Giữ',
  'Photos selected in the filmstrip': 'Ảnh đang chọn trong dải phim',
  'Every photo of the open shoot': 'Mọi ảnh của buổi đang mở',
  'Every photo open in the library': 'Mọi ảnh đang mở trong thư viện',
  'No photos open yet — add the shoot’s photos first.': 'Chưa có ảnh nào đang mở — thêm ảnh của buổi chụp trước đã.',
  'Album of this shoot…': 'Album của buổi này…',
  'Shoot «{name}» has no photos open yet — open a folder and its photos join the shoot.':
    'Buổi «{name}» chưa có ảnh nào đang mở — mở một thư mục, ảnh sẽ tự vào buổi.',
  'Open this shoot — its folders are reopened if the photos are not loaded': 'Mở buổi này — ảnh chưa nạp thì mở lại thư mục của buổi',
  /* ── HỌ HỘP THOẠI TẠO MỚI / XUẤT — design lại 05/09 (FEEDBACK vòng 2 §2) ─────────────────────
     Phụ đề một dòng nói MỤC ĐÍCH dưới tiêu đề; dòng tóm tắt ở chân hộp; nhãn nhóm mới của hộp Xuất. */
  'Pick a size, then a background': 'Chọn khổ, rồi chọn nền',
  'Pick a size and a layout': 'Chọn khổ và bố cục',
  'Photos · format · file names': 'Ảnh nào · định dạng gì · tên file ra sao',
  'white background': 'nền trắng',
  'transparent background': 'nền trong suốt',
  'background {hex}': 'nền {hex}',
  'fill {n} photos': 'rót {n} ảnh',
  'Format & size': 'Định dạng & khổ',
  /* ── Hai hộp ALBUM về cùng khuôn năm bậc (05/09, vòng 2 §2 — `album/AlbumSetupDialog.tsx`,
     `album/AlbumExportDialog.tsx`): phụ đề mục đích, mảnh của dòng tóm tắt ở chân, hai ô định dạng,
     lý do «nhiều trang hơn ảnh», chấm «?» sRGB. Khoá cũ của album vẫn ở `i18n.ts`. */
  'Pick the photos, then a page size': 'Chọn ảnh, rồi khổ trang',
  '{p} pages': '{p} trang',
  '{cells} cells/page': '{cells} ô/trang',
  '{p} pages is more than {n} photos — every page needs at least one photo.':
    '{p} trang nhiều hơn {n} ảnh — mỗi trang cần ít nhất một ảnh.',
  '«{name}» — pick a folder, then export': '«{name}» — chọn thư mục, rồi xuất',
  '+ page JPGs': '+ JPG từng trang',
  'Page JPGs only': 'Chỉ JPG từng trang',
  'sRGB only, no CMYK — a print shop that needs CMYK must know it from here, not when the file comes back.':
    'Chỉ sRGB, không CMYK — nhà in cần CMYK thì phải biết từ đây, không phải lúc họ trả file về.',

  /* ── Chân dung › «Tóc & lông mi» (05/09, feedback R2 §3.1–3.2; `panels/portrait/TocLongMi.tsx`) ── */
  'Hair & Lashes': 'Tóc & lông mi',
  'Show masks': 'Xem mặt nạ',
  'Lashes': 'Lông mi',
  'Stray': 'Tóc con',
  'Mask request failed': 'Không lấy được mặt nạ',
  'No face found': 'Không thấy mặt',
  'Needs a newer engine — update it in Config Hub.': 'Cần engine mới hơn — cập nhật ở Trung tâm cấu hình.',
  'Lash model file missing from the engine install: {file}': 'Bản cài engine thiếu file model lông mi: {file}',
  'Segmenter model file missing from the engine install: {file}': 'Bản cài engine thiếu file model phân vùng: {file}',
  'The hair mass the engine edits: segmenter + guided filter, minus face skin. Hair dye and hair restoration write inside this exact mask.':
    'Khối tóc mà engine chỉnh: segmenter + guided filter, trừ da mặt. Nhuộm tóc và phục hồi tóc ghi đúng trong mặt nạ này.',
  'Per-strand lash matte from EyelashNet — the same matte mascara paints on.':
    'Matte từng sợi mi của EyelashNet — đúng matte mà mascara tô lên.',
  'Stray and flyaway hairs the detector found (on skin, forehead and backdrop) — what the Stray Hair Removal slider patches.':
    'Tóc con và tóc bay bộ dò tìm được (trên da, trán và phông) — thứ thanh «Xoá tóc con» sẽ vá.',
  'Three masks the engine really uses — hair mass, lashes, stray hairs — shown on the photo so you can see what dye, mascara and stray-hair removal will touch. The two sliders restore hair without a generative model: Smoothing spreads across-strand frizz along the measured strand direction; Fullness pulls visible scalp toward the neighbouring hair colour and switches itself off when hair and skin share a colour. Nothing outside the hair mask changes.':
    'Ba mặt nạ engine thật sự dùng — khối tóc, lông mi, tóc con — hiện trên ảnh để thấy nhuộm, mascara và xoá tóc con sẽ chạm vào đâu. Hai thanh phục hồi tóc không dùng model sinh ảnh: «Mượt» trải frizz ngang sợi dọc theo hướng sợi đo được; «Dày» kéo chỗ da đầu lộ về màu tóc lân cận và tự tắt khi tóc cùng màu da. Ngoài mặt nạ tóc không đổi gì.',
  'Hair Smoothing': 'Mượt tóc',
  'Hair Fullness': 'Dày tóc',
  'Spreads frizz and across-strand noise along the strand direction. Strands keep their own shine; areas with no clear direction (tight curls, deep shadow) are left alone.':
    'Trải frizz và nhiễu ngang sợi dọc theo hướng sợi. Sợi giữ bóng riêng; vùng không có hướng rõ (xoăn tít, bóng sâu) để nguyên.',
  'Fills visible scalp — parting, temples, thin crown — with the surrounding hair colour, keeping the original texture underneath. Does nothing when the hair is close to the skin colour, on purpose.':
    'Lấp chỗ da đầu lộ — đường ngôi, thái dương, đỉnh đầu thưa — bằng màu tóc xung quanh, giữ vân gốc bên dưới. Cố ý không làm gì khi tóc gần màu da.',
  /* Hai nhãn ô khổ rút chữ thừa (05/09 vòng 2): hình tỉ lệ 16px trước nhãn đã nói «ngang», và
     «đầu» đủ nghĩa «đầu tiên» — ô 133px của lưới 3 cột không chứa nổi bản dài, cắt ba chấm là
     giấu chữ. Đè khoá cũ của `i18n.ts` (mảnh spread sau thắng). */
  'Thumbnail': 'Thumbnail',
  'Match first photo': 'Theo ảnh đầu',
  'Match photo': 'Ảnh đang mở',
  /* ── Tab Thiết kế · canvas Fabric (05/09, thay khối) — aria-label của khung tương tác ── */
  'Design canvas': 'Khung thiết kế',

  /* ══════════════════════════════════════════════════════════════════════════════════════════
     BA HỘP THOẠI RETOUCH — DESIGN LẠI 06/09 theo bốn ảnh re-design của Đại ca
     ══════════════════════════════════════════════════════════════════════════════════════════
     Nhãn NGẮN cho rãnh phân loại của «Tài liệu mới»: ô rãnh 168px chừa ~90px cho chữ sau glyph
     và dấu ✓, mà «Khổ in · 300 DPI» cần ~105px. Bản ĐẦY ĐỦ (`Print · 300 DPI`) vẫn ở `i18n.ts`
     và vẫn là tiêu đề của lưới giữa — đó mới là chỗ con số 300 DPI nói được thành lời. */
  'Print': 'Khổ in',
  'ID photo': 'Ảnh thẻ',
  'Type a width and height on the right, then “Save this size”.':
    'Gõ Rộng × Cao ở cột phải, rồi bấm «Lưu khổ này».',

  /* Ba mục đánh số của hộp Xuất ảnh (`DialogStep`) — «Ảnh sẽ xuất» đã có ở `i18n.ts`, hai mục
     còn lại là nhãn MỚI: bản cũ gọi chúng bằng bốn nhãn rời («Lưu vào», «Khuôn tên file»,
     «Khuôn xuất», «Định dạng & khổ») nên không có tên chung cho từng bậc. */
  /* «How to export» đã có ở khối 05/09 phía trên (nhãn thẻ phải cũ) — dùng lại, không khai hai lần. */
  /* Nhãn đứng trước hai dòng xem trước tên file — ảnh mẫu có «Preview:», bản cũ chỉ có hai dòng
     mono trần mà người đọc phải tự đoán là tên trước → tên sau. */
  'Name preview': 'Xem trước tên',

  /* Ba mục đánh số của hộp Ghép ảnh mới + bảng số ở cột ba. */
  'Pick a size': 'Chọn khổ',
  'Pick a layout': 'Chọn bố cục',
  'Preview & settings': 'Xem trước & thiết lập',
  'Canvas size': 'Khổ canvas',
  'Tiles': 'Số ô',

  /* Rãnh trái của hộp Tài liệu mới, 06/09 vòng 5 — nay là MỤC LỤC của thư viện khổ chứ không
     còn là bộ lọc, nên nhãn a11y phải nói đúng việc nó làm. Chuỗi cũ mượn «Image size» («Khổ
     ảnh») là một lời khai sai: rãnh không chọn khổ nào cả. */
  'Preset groups': 'Nhóm khổ dựng sẵn',
  /* ── Dòng mô tả của bốn mục rãnh «Tài liệu mới» (06/09 v6, `PresetCard size="rail"` prop `note`).
     NGẮN là một RÀNG BUỘC, không phải một sở thích: ô chữ của rãnh rộng 124px, và một câu dài hơn
     thế là một câu bị cắt ba chấm — tức chữ có mà không đọc được. Đo bản VI cùng thước. ── */
  'Feed · story': 'Feed · story',
  'Prints & design': 'Ảnh in · thiết kế',
  'Official documents': 'Giấy tờ tuỳ thân',
  'Sizes you saved': 'Khổ bạn tự lưu',

  /* ── HỘP XUẤT ẢNH, 06/09 vòng 5 (mũi UI-02) ────────────────────────────────────────────
     Đại ca gọi tên ba nhóm bằng chính ba cụm này: «chọn ảnh / NƠI LƯU VÀ TÊN FILE / TUỲ CHỌN
     XUẤT». Hai nhãn cũ («File và tên file» · «Cách xuất») nói trượt một nhịp: cái đầu không
     nhắc tới THƯ MỤC — thứ chiếm nửa nhóm — còn cái sau nghe như một bài hướng dẫn chứ không
     phải một khối lựa chọn. Khoá cũ GIỮ LẠI ở trên: chúng còn là nhãn thẻ của bản 2.6 trong
     lịch sử ảnh chụp, và `check:i18n` không phạt khoá thừa. */
  'Where to save & file name': 'Nơi lưu & tên file',
  'Export options': 'Tuỳ chọn xuất',
  /* Chip đếm ở đầu mục nhóm 1 — SỐ CỦA LÔ THẬT (sau khi «Chỉ ảnh Giữ» lọc), khác con số trong
     từng ô phạm vi. Tiếng Việt không chia số nhiều nên hai khoá cùng một bản dịch; giữ hai khoá
     để bản Anh nói đúng «1 photo» / «12 photos». */
  '{n} photo': '{n} ảnh',
  '{n} photos': '{n} ảnh',

  /* ══ NHÃN CHO MÁY ĐỌC MÀN HÌNH (mũi i18n-NHAN, 12/09) ═══════════════════════════════════
     Bốn file dưới đây từng viết THẲNG chuỗi vào `aria-label`/`title`, và lệch theo CẢ HAI
     chiều: `ColorPickerPopover` + `CropOverlay` gõ cứng tiếng Anh (mắt đọc tiếng Việt, máy đọc
     màn hình đọc tiếng Anh — một `title` tiếng Anh còn hiện ra cho mắt thường ở khung xem trước
     chuyển sắc), còn `HealOverlay` + `MaskOverlay` gõ cứng tiếng VIỆT (bật tiếng Anh thì máy
     đọc vẫn đọc tiếng Việt). Khoá là câu TIẾNG ANH cho cả hai chiều — đúng chiều của
     `translate()`. Khuôn này không mở lại được nữa: `check:i18n:labels` nay quét
     aria-label/title/placeholder trên TOÀN cây `src` (mọi file .tsx, trừ `src/tukiem`). */
  '{name} saturation and brightness field. Saturation {s} of 100, brightness {v} of 100. Left and right arrows change saturation, up and down change brightness.':
    'Ô chọn {name}: độ bão hoà và độ sáng. Bão hoà {s}/100, sáng {v}/100. Phím trái–phải đổi bão hoà, lên–xuống đổi độ sáng.',
  '{name} hue': 'Sắc màu {name}',
  'Gradient centre, {x} percent across and {y} percent down. Arrow keys move it, hold shift for larger steps.':
    'Tâm chuyển sắc, cách mép trái {x} phần trăm và mép trên {y} phần trăm. Phím mũi tên dời tâm, giữ Shift để dời bước lớn.',
  'Drag to move the centre of the gradient': 'Kéo để dời tâm chuyển sắc',
  'Gradient preview': 'Xem trước chuyển sắc',
  /* Hộp cắt: câu VI đặt lại thứ tự bốn con số nên phải đi qua `t(…, vars)`, không ghép chuỗi. */
  'Crop box, {w} by {h} of the photo, {x} from the left and {y} from the top':
    'Hộp cắt, rộng {w} và cao {h} so với ảnh, cách mép trái {x} và mép trên {y}',
  'Drag the {edge} edge of the crop': 'Kéo cạnh {edge} của hộp cắt',
  /* Tám hướng của tay nắm hộp cắt (`CropOverlay.HANDLES.label`). `left`/`right` KHÔNG khai lại
     ở đây — chúng đã có ở `i18n.ts` («trái»/«phải») và `check:i18n:vacham` cấm khai hai nhà. */
  'top': 'trên',
  'bottom': 'dưới',
  'top left': 'trên trái',
  'top right': 'trên phải',
  'bottom left': 'dưới trái',
  'bottom right': 'dưới phải',
  /* ── SPOT-01 (18/09) — CHỌN TỪNG ĐỐM: hàng «Spot markers» của nhóm Blemish Removal
     (`panels/portrait/ChonDom.tsx`) + lớp dấu trên khung xem (`ChonDomOverlay.tsx`). ── */
  'Spot markers': 'Dấu từng đốm',
  'Show every spot the detector found. Click a marker to keep that one spot; click again to remove it as before. A spot you keep stays kept when you change the strength, switch photos, reload or export.':
    'Hiện mọi đốm bộ dò tìm thấy. Bấm vào một dấu để GIỮ lại đúng đốm ấy; bấm lần nữa để xoá lại như cũ. Đốm đã giữ thì vẫn được giữ khi đổi cường độ, đổi ảnh, mở lại app hay xuất file.',
  'Raise Freckles & Acne above 0 first — with the slider at 0 nothing is removed, so there is nothing to pick.':
    'Kéo «Tàn nhang & mụn» lên trên 0 trước — thanh ở 0 thì không đốm nào bị xoá, nên chưa có gì để chọn.',
  'Remove all again': 'Xoá lại tất cả',
  'Forget every spot you kept by hand on this photo — the detector’s full list is removed again. One undo step.':
    'Bỏ mọi đốm bạn đã giữ bằng tay trên ảnh này — cả danh sách của bộ dò lại bị xoá như cũ. Một bước hoàn tác.',
  'Spot list request failed': 'Không lấy được danh sách đốm',
  '{n} to remove': '{n} sẽ xoá',
  '{n} kept by hand': '{n} giữ bằng tay',
  '{n} to review': '{n} cần xem lại',
  'Freckle': 'Tàn nhang',
  'Mole': 'Nốt ruồi',
  'Dark spot': 'Đốm sẫm',
  'kept by hand': 'giữ bằng tay',
  'preserved': 'được bảo toàn',
  'will be removed': 'sẽ bị xoá',
  'Click to remove it again': 'Bấm để xoá lại',
  'Click to keep this spot': 'Bấm để giữ đốm này',
  'Face Mole Removal is off — moles stay': '«Xoá nốt ruồi» đang tắt — nốt ruồi được giữ',
  'This type is turned down to 0 — it stays': 'Loại này đang kéo về 0 — nó được giữ',
  'Needs review': 'Cần xem lại',
  'A spot you kept is no longer detected here, so nothing is excluded. Click to clear it.':
    'Đốm bạn từng giữ nay không còn được dò thấy ở đây, nên không có gì bị loại trừ. Bấm để dọn.',
  'Loupe: the original photo': 'Ô soi: ảnh gốc',
  'Spot markers cannot follow this crop — turn off Horizontal Eye Alignment / Subject Locate to pick spots.':
    'Dấu đốm không bám được khung cắt này — tắt Canh ngang hai mắt / Định vị chủ thể để chọn đốm.',
  /* Ba câu hướng dẫn của cọ vá (`HealOverlay`) và hai câu của cọ mặt nạ (`MaskOverlay`). */
  'Brush over the blemish to remove it with AI': 'Rà chuột lên vết cần xoá bằng AI',
  'Alt-click to pick a source, then brush over the blemish': 'Alt và bấm để chọn nguồn, rồi rà lên vết cần vá',
  'Brush over the blemish for a quick fix': 'Rà chuột lên vết cần xoá nhanh',
  'Brush over the area to take this group\u2019s effect AWAY — release Alt to paint it back on':
    'Rà chuột lên vùng cần BỚT hiệu ứng của nhóm này — nhả Alt để quay lại tô thêm',
  'Brush over the area to apply this group\u2019s effect — hold Alt to erase, [ ] resize the brush':
    'Rà chuột lên vùng cần áp hiệu ứng của nhóm này — giữ Alt để tô bớt, [ ] đổi cỡ cọ',
  /* ── VIEW-01 (18/09) — hai tam giác cảnh báo cháy / bết trên `Histogram` + nút sọc zebra. Hai câu
     dài là `title` (bản đầy đủ của tên nút) và CỐ Ý nói «ảnh đầu ra đang hiển thị»: phép đo này
     không biết file RAW còn cứu được gì. */
  'Highlight clipping warning': 'Cảnh báo vùng cháy',
  'Shadow clipping warning': 'Cảnh báo vùng bết',
  'Show highlight clipping on the photo — marks pixels where a channel is clipped in the displayed output. It cannot tell how much a RAW file could still recover.':
    'Tô vùng cháy lên ảnh — đánh dấu pixel có một kênh đã chạm trần ở ảnh đầu ra đang hiển thị. Không cho biết file RAW còn cứu được bao nhiêu.',
  'Show shadow clipping on the photo — marks pixels that are pure black in the displayed output. It cannot tell how much a RAW file could still recover.':
    'Tô vùng bết lên ảnh — đánh dấu pixel đã đen tuyệt đối ở ảnh đầu ra đang hiển thị. Không cho biết file RAW còn cứu được bao nhiêu.',
  'Zebra stripes': 'Sọc zebra',
  'Draw the clipping warning as zebra stripes instead of a solid tint': 'Vẽ cảnh báo bằng sọc chéo thay cho mảng màu đặc',
  /* ── RT-03 (18/09) — nút thứ SÁU của bộ heal: DỜI VẬT THỂ (`mode: 'move'`). «Dời» chứ không
     «Di chuyển»: hàng nút không có nhãn chữ, câu này là `aria-label` và tooltip, nên nó phải đọc
     lên nghe như một việc chứ không như một mục menu. Ba câu dài nói thẳng GIỚI HẠN (nguyên cỡ,
     không xoay, không chiếu sáng lại) — đó là thứ người dùng sẽ phát hiện sau cú kéo đầu tiên,
     nói trước thì rẻ hơn nhiều. */
  'Move': 'Dời',
  'Move object': 'Dời vật thể',
  'Draw a loop around an object, then drag it where it should go. AI repaints the backdrop it came from, and the object is composited in at the new place — one stroke, one ⌘Z. It moves the object as it is: no rescaling, no rotation, and it is not re-lit for the new spot.':
    'Khoanh một vòng quanh vật rồi kéo nó tới chỗ cần đặt. AI vẽ lại phông ở chỗ vật vừa rời đi, còn vật được đắp xuống chỗ mới — một nét, một ⌘Z. Vật đi NGUYÊN NHƯ NÓ ĐANG CÓ: không phóng to thu nhỏ, không xoay, và không được chiếu sáng lại theo chỗ mới.',
  'Draw a loop around the object, then drag it where it should go':
    'Khoanh một vòng quanh vật rồi kéo nó tới chỗ cần đặt',
  'Draw a loop around the object you want to move': 'Khoanh một vòng quanh vật cần dời',
  'Drag the object to where it should go · feather {pct}%': 'Kéo vật tới chỗ cần đặt · loe mép {pct}%',
  'Draw a loop around the object, then drag it to its new place. The backdrop it leaves behind is repainted by AI; the object itself moves as it is — same size, same angle, same lighting. ⌘Z, or ✕ on the stroke row, takes it back out.':
    'Khoanh một vòng quanh vật rồi kéo nó sang chỗ mới. Phông ở chỗ vật vừa rời đi do AI vẽ lại; còn chính cái vật thì đi nguyên như nó đang có — cùng cỡ, cùng góc, cùng ánh sáng. ⌘Z, hoặc ✕ trên dòng nét, rút nó ra.',

  /* ── RS-02 (18/09) — ĐÓNG BĂNG / RÃ BĂNG của «Nắn tay» (`ReshapePanel` · `LiquifyOverlay`).
     Một khối liền; mọi khoá của RS-02 nằm ở đây. ── */
  'Freeze': 'Đóng băng',
  'Thaw': 'Rã băng',
  'Paint the area that must not move — an eye, a straight line in the background. Hand strokes drawn after it slow to a stop at its edge instead of dragging it along. Only guards hand strokes, never the sliders':
    'Tô lên vùng KHÔNG được xê dịch — con mắt, một đường thẳng ở hậu cảnh. Các nét nắn vẽ SAU nó sẽ chậm dần rồi dừng ở mép vùng này thay vì kéo nó đi theo. Chỉ canh các nét nắn tay, không canh các thanh trượt',
  'Brush over a frozen area to release it, with a soft edge. Strokes drawn after it can move that area again':
    'Rà lên vùng đang đóng băng để gỡ băng, mép mềm. Các nét vẽ SAU nó lại nắn được vùng ấy',
  'Freeze and Thaw are all-or-nothing: the painted area is fully frozen or fully released. Amount applies to the reshaping tools':
    'Đóng băng và Rã băng là có-hoặc-không: vùng đã tô được băng trọn hoặc gỡ trọn. Cường độ chỉ áp cho các công cụ nắn',
  'Freeze and Thaw paint an area, so holding still adds nothing. Flow applies to the reshaping tools':
    'Đóng băng và Rã băng là tô một vùng, nên giữ yên thì không cộng thêm gì. Nhịp ra chỉ áp cho các công cụ nắn',
  'Clear freeze': 'Gỡ hết băng',
  'Remove every Freeze and Thaw stroke in one step. The reshaping strokes stay, but those drawn after a freeze are rebuilt without it':
    'Bỏ mọi nét Đóng băng và Rã băng trong một bước. Các nét nắn vẫn còn, nhưng nét nào vẽ sau một vùng băng sẽ được dựng lại như khi không có vùng băng ấy',
  'Brush over the area that must not move': 'Rà chuột lên vùng không được xê dịch',
  'Brush over a frozen area to release it': 'Rà chuột lên vùng đang đóng băng để gỡ băng',
  /* ── CORE-01 (18/09) — chip «khung đang hiện là bản tạm, engine còn vá (LaMa nền)» trên `Viewer`. ── */
  'Refining details': 'Đang vá chi tiết',
  /* ── MK-02 (18/09) — Makeup › Môi › nhóm «Làm trắng răng» (`MakeupPanel.TEETH_GROUPS`). Tránh chữ
     «Whiten» trơn: `i18n.cut.ts` đã có «Whiten skin», `check:i18n:vacham` cấm một khoá hai nhà. ── */
  'Teeth Whitening': 'Làm trắng răng',
  'Yellow Reduction': 'Giảm ố vàng',
  'Teeth Brightness': 'Độ sáng răng',
  'Only acts where teeth are clearly visible on this face — a closed or barely parted mouth is left untouched, and gums, tongue and lips are never brightened. Braces removal or reshaping teeth is not part of this tool.':
    'Chỉ tác động ở chỗ răng lộ rõ trên khuôn mặt này — miệng khép hoặc chỉ hé nhẹ thì để nguyên, và lợi, lưỡi, môi không bao giờ bị làm sáng. Gỡ niềng hay nắn lại răng không thuộc công cụ này.',
  'Pulls the yellow cast out of the enamel without touching its brightness, so tooth shading and the gaps between teeth stay exactly as shot. A little ivory is always kept — teeth never turn blue or grey.':
    'Rút sắc ố vàng khỏi men răng mà không đụng tới độ sáng, nên khối răng và kẽ răng giữ nguyên như lúc chụp. Luôn chừa lại một chút sắc ngà — răng không bao giờ ngả xanh hay xám.',
  'Lifts the teeth gently; highlights are protected so they never burn out. The ceiling of both sliders lives in Control Center.':
    'Nâng sáng răng nhẹ tay; đốm bắt sáng được bảo vệ nên không bao giờ cháy. Trần của cả hai thanh nằm ở Trung tâm cấu hình.',
  /* ── MK-03 (18/09) — Makeup › Mắt › nhóm «Trong mắt» (`MakeupPanel.EYE_GROUPS`). Tránh «Brightness»
     trơn: khoá ấy đã có nhà ở nhóm khác, `check:i18n:vacham` cấm một khoá hai nhà. ── */
  'Red-eye Removal': 'Khử mắt đỏ',
  'Iris Detail': 'Chi tiết mống mắt',
  'Catchlight Shape': 'Kiểu bắt sáng',
  'Catchlight Amount': 'Độ bắt sáng',
  'Round reflection': 'Đốm tròn',
  'Softbox reflection': 'Hộp sáng',
  'Window reflection': 'Cửa sổ',
  'Ring reflection': 'Đèn vòng',
  'Strip reflection': 'Dải sáng',
  'Double reflection': 'Hai đốm',
  'Reduces red flash reflections only inside the pupil. Neutral highlights and the iris colour are preserved. Closed or covered eyes are skipped.': 'Giảm phản chiếu đỏ do đèn flash trong đồng tử. Giữ đốm sáng trung tính và màu mống mắt. Bỏ qua mắt nhắm hoặc bị che.',
  'Enhances existing iris texture gently. Does not generate missing detail or change eye shape. Use a small amount on noisy photos.': 'Tăng nhẹ chi tiết mống mắt có sẵn. Không tạo chi tiết bị mất hay thay đổi dáng mắt. Dùng mức thấp với ảnh nhiễu.',
  'Adds a small studio reflection inside each visible iris. Both eyes share the same light direction. Start low to match the photo lighting.': 'Thêm đốm phản chiếu nhỏ trong mống mắt nhìn thấy được. Hai mắt cùng hướng đèn. Bắt đầu ở mức thấp để hợp ánh sáng ảnh.',
  'Reduce source lip colour': 'Giảm sắc môi gốc',
  'Reduce source cheek colour': 'Giảm sắc má gốc',
  'Reduce source eyelid colour': 'Giảm sắc mí gốc',
  'From reference face': 'Từ ảnh mẫu',
  'Gently reduces colour already present in the photo before adding lipstick. Preserves brightness and texture. This is manual colour attenuation, not recovery of bare lips.': 'Giảm nhẹ sắc có sẵn trong ảnh trước khi tô son. Giữ độ sáng và chi tiết. Đây là giảm màu thủ công, không phục hồi môi mộc.',
  'Gently moves region colour towards other visible facial skin, before new makeup. Keeps brightness and texture. Does not remove eyeliner, glitter or reconstruct bare skin.': 'Đưa nhẹ màu vùng chọn về gần da mặt xung quanh trước khi trang điểm mới. Giữ độ sáng và chi tiết. Không xoá kẻ mắt, nhũ hay tái tạo da mộc.',
  'Samples this region on the largest reference face. You choose the colour and strength; this does not detect or transfer a makeup look.': 'Lấy màu vùng này trên khuôn mặt lớn nhất của ảnh mẫu. Bạn chọn màu và cường độ; công cụ không tự nhận diện hay chuyển kiểu trang điểm.',
  'Colour sampled from the largest reference face. Choose it below, then adjust the makeup amount yourself.': 'Màu lấy từ khuôn mặt lớn nhất của ảnh mẫu. Chọn bên dưới, rồi tự chỉnh cường độ trang điểm.',
  'Eye Clarity': 'Trong mắt',
  'Eye White': 'Lòng trắng',
  'Eye Brightness': 'Độ sáng mắt',
  'Adjusts the visible white and iris. New corrections start at zero and work independently for each eye. Closed eyes or eyes without enough visible white are skipped. Catchlights add a reflection; they do not replace existing reflections.':
    'Chỉnh lòng trắng và mống mắt nhìn thấy được. Các công cụ mới bắt đầu ở mức 0 và chỉnh riêng từng mắt. Bỏ qua mắt nhắm hoặc không lộ đủ lòng trắng. Bắt sáng thêm phản chiếu mới, không thay đốm sáng sẵn có.',
  'Takes the yellow or red cast out of the white of the eye and lifts it very slightly. The ceiling is deliberately low — an eye white brighter than the brightest skin is the edit everyone spots. A little ivory is always kept, and the red vessels stay where they are.':
    'Rút sắc ố vàng hay ửng đỏ khỏi lòng trắng mắt và nâng sáng rất nhẹ. Trần cố ý đặt thấp — lòng trắng sáng hơn chỗ sáng nhất của da là dấu hiệu ảnh sửa ai cũng nhận ra. Luôn chừa lại một chút sắc ngà, và mạch máu đỏ giữ nguyên chỗ của nó.',
  'Opens up the whole eye — white and iris together, so the iris never ends up as a dark disc in a lifted white. Two numbers because one eye is usually in the shadow of the nose. The ceiling of both sliders lives in Control Center.':
    'Mở bừng cả con mắt — lòng trắng và mống mắt cùng lúc, nên mống không bao giờ thành một đĩa tối nằm giữa vùng trắng vừa được nâng. Hai số vì một bên mắt thường nằm trong bóng mũi. Trần của cả hai thanh nằm ở Trung tâm cấu hình.',
  /* ── MASK-01 + SHARED-C (18/09) — CỌ BẢO VỆ của tab Chân dung: mục «Protect» (PortraitPanel),
     cặp chữ Protect/Unprotect của `BrushBar`, hai câu aria của `MaskOverlay`, nút soi chốt chặn
     tự động. MỘT khối liền — đừng rải khoá của việc này ra chỗ khác. */
  'Protect': 'Bảo vệ',
  'Unprotect': 'Bỏ bảo vệ',
  'Protect by hand': 'Tô vùng bảo vệ',
  'Protecting… drag on the photo': 'Đang tô bảo vệ… rê trên ảnh',
  'Auto guard': 'Chốt tự động',
  'Paint areas that skin cleanup must not change. Hold Alt to unprotect.': 'Tô những vùng mà các phép dọn da không được đổi. Giữ Alt để bỏ bảo vệ.',
  'Paint the area skin cleanup must leave untouched': 'Tô vùng mà các phép dọn da phải để nguyên',
  'Paint protection away — same as holding Alt': 'Tô để bỏ bảo vệ — giống giữ Alt',
  'Remove every protection stroke from this photo': 'Xoá mọi nét bảo vệ của ảnh này',
  'Show where the engine already holds skin cleanup back on its own: eyes, brows, lips, nostrils and the hairline.': 'Hiện những chỗ engine TỰ không cho dọn da: mắt, mày, môi, lỗ mũi và chân tóc.',
  'Paint over anything skin cleanup must leave exactly as it is — a mole, a scar, a tattoo edge, a stray lock you want to keep. Blemish Removal, Wrinkles, Skin Retouching, Stray Hair Removal and Texture skip the protected area; Skin Tone, makeup, detail restoration and your own healing strokes still apply there. Strokes belong to this photo, not to presets.':
    'Tô lên bất cứ thứ gì các phép dọn da phải để NGUYÊN — nốt ruồi, vết sẹo, mép hình xăm, lọn tóc muốn giữ. Xoá khuyết điểm, Nếp nhăn, Làm mịn da, Xoá tóc con và Kết cấu bỏ qua vùng được bảo vệ; Tông da, trang điểm, phục hồi chi tiết và nét vá tay của bạn vẫn chạy ở đó. Nét thuộc về ảnh này, không đi theo preset.',
  'Brush over a protected area to unprotect it — release Alt to protect again':
    'Rà chuột lên vùng đang bảo vệ để BỎ bảo vệ — nhả Alt để quay lại tô bảo vệ',
  'Brush over the area skin cleanup must not touch — hold Alt to unprotect, [ ] resize the brush':
    'Rà chuột lên vùng các phép dọn da không được đụng — giữ Alt để bỏ bảo vệ, [ ] đổi cỡ cọ',
  /* ── HAIR-01 (18/09) — CỌ SỬA MASK TÓC CON: cặp chữ riêng của `BrushBar` nhóm 'cleanup' và hai
     câu aria của `MaskOverlay`. Chữ CỐ Ý không phải «Thêm/Bớt»: nét ở đây sửa MASK chứ không
     trộn hiệu ứng, nên «bớt» nghĩa là «sợi này không phải tóc con, giữ lại». */
  'Add hair': 'Thêm sợi',
  'Keep hair': 'Giữ sợi',
  'Mark a strand the detector missed — it gets patched like the ones it found':
    'Đánh dấu sợi máy bỏ sót — nó được vá y như những sợi máy tìm ra',
  'Take a strand back out of the mask so it stays — same as holding Alt':
    'Lấy một sợi ra khỏi mask để giữ nó lại — giống giữ Alt',
  'Drop every hand edit to the stray-hair mask on this photo':
    'Bỏ mọi sửa tay lên mask tóc con của ảnh này',
  'Brush over a strand to take it back out of the stray-hair mask — release Alt to add again':
    'Rà chuột lên một sợi để lấy nó RA khỏi mask tóc con — nhả Alt để quay lại tô thêm',
  'Brush over a stray hair the detector missed — hold Alt to take one back out, [ ] resize the brush':
    'Rà chuột lên sợi tóc con mà máy bỏ sót — giữ Alt để lấy một sợi ra, [ ] đổi cỡ cọ',
  'Surface, Glossiness, Texture, Clarity and a hand-set Grain Amount follow this group’s brush. Match Grain is the exception: it only replaces what smoothing removed, so it follows the Skin Retouching brush instead.':
    'Bề mặt, Độ bóng, Kết cấu, Độ nét và Lượng hạt đặt tay đều nghe theo cọ của nhóm này. Khớp hạt là ngoại lệ: nó chỉ trả lại phần bước làm mịn lấy đi, nên nó nghe theo cọ của nhóm Làm mịn da.',
  'Stray Hair Removal finds loose strands by itself. Hold the brush to correct it: paint over a strand it missed, hold Alt to take one back out so it stays. Inside what you paint only thin strands get patched — solid hair and plain skin are left alone, and brows, lashes, lips and the nose are never touched. Flying hairs over a plain studio backdrop repair best; over a patterned background the fill is guessed from the surroundings and stays rougher. The brush is only available while the slider is above 0, because that is when the engine reads the mask at all.':
    'Xoá tóc con tự tìm sợi lẻ. Cầm cọ lên để sửa lại nó: tô lên sợi máy bỏ sót, giữ Alt để LẤY RA một sợi cho nó ở lại. Trong vùng bạn tô, chỉ những vật MẢNH mới được vá — khối tóc và da trơn để nguyên, còn chân mày, lông mi, môi và mũi thì không bao giờ bị đụng tới. Tóc bay trên phông studio phẳng vá đẹp nhất; trên phông có vân thì màu vá phải suy từ lân cận nên còn thô. Cọ chỉ cầm được khi thanh trượt trên 0, vì dưới mức đó engine không hề đọc tới mask.',
  /* Nút Cọ của nhóm 'cleanup' mờ khi thanh trượt = 0 — cùng lối chữ với công tắc Khớp hạt. */
  'Only has an effect while Stray Hair Removal is above 0':
    'Chỉ có tác dụng khi Xoá tóc con trên 0',
  /* ── HM-KT-19 — «CÁC BẢN ĐÃ LƯU»: lịch sử chỉ-ghi-thêm của preset (nút đồng hồ ở mục
     Preset) và của bảng núm engine (cụm nút tab Nâng cao, Trung tâm cấu hình). MỘT component
     `LichSuCauHinh.tsx` vẽ cả hai, nên câu của cả hai nằm chung ở đây. */
  'Saved versions of «{name}»': 'Các bản đã lưu của «{name}»',
  'Saved versions — go back to an earlier save': 'Các bản đã lưu — quay lại một lần lưu trước',
  'Saved versions of the engine knobs': 'Các bản đã lưu của bảng núm engine',
  'Every save of these knobs is kept — go back to an earlier one': 'Mỗi lần lưu bảng núm đều được giữ — quay lại được một bản trước',
  'Going back saves a new version — the one in use stays in this list.':
    'Quay lại là lưu một bản MỚI — bản đang dùng vẫn nằm trong danh sách này.',
  'No saved versions yet — the next save starts the history.': 'Chưa có bản nào — lần lưu tới sẽ bắt đầu lịch sử.',
  'Saved version {n}': 'Bản {n}',
  'In use': 'Đang dùng',
  'Before history started': 'Trước khi có lịch sử',
  'Back to version {n}': 'Quay lại bản {n}',
  'Deleted': 'Đã xoá',
  'Defaults restored': 'Khôi phục mặc định',
  'Saved · 1 change': 'Đã lưu · đổi 1 mục',
  'Saved · {n} changes': 'Đã lưu · đổi {n} mục',
  'Restore': 'Quay lại',
  'Restoring…': 'Đang quay lại…',
  'Keeps up to the latest {n} versions.': 'Giữ tối đa {n} bản gần nhất.',
  'Preset «{name}» is back to version {n}': 'Preset «{name}» đã quay về bản {n}',
  'Could not restore that version.': 'Không quay lại được bản đó.',
  /* ── LAYER-PRO — bảng Layer chuyên nghiệp của tab Thiết kế (`panels/DesignLayers.tsx`):
     thư mục lồng nhau, ba khoá, độ đặc, ô tìm, menu chuột phải, thanh dưới. «Folder» = THƯ MỤC
     (hàng thư mục của bảng), «Group» giữ «Nhóm» như cũ cho tên mặc định. */
  'Group {n}': 'Nhóm {n}',
  ' copy': ' bản sao',
  'Show the folder': 'Hiện thư mục',
  'Hide the folder': 'Ẩn thư mục',
  'Lock the folder': 'Khoá thư mục',
  'Unlock the folder': 'Mở khoá thư mục',
  'Rename folder': 'Đổi tên thư mục',
  'Select every layer in the folder': 'Chọn mọi lớp trong thư mục',
  'Duplicate folder': 'Nhân bản thư mục',
  'Export folder as PNG': 'Xuất thư mục ra PNG',
  'Delete folder and its layers': 'Xoá thư mục và các lớp bên trong',
  'Deleted folder «{name}» and its layers': 'Đã xoá thư mục «{name}» và các lớp bên trong',
  'Nothing visible in this folder to export.': 'Thư mục này không có lớp nào đang hiện để xuất.',
  'Group into a new folder': 'Gom vào thư mục mới',
  'Duplicate layer': 'Nhân bản lớp',
  'Merge down': 'Gộp xuống',
  'Merged «{top}» into «{bottom}»': 'Đã gộp «{top}» vào «{bottom}»',
  'The merged layer is one image now; it is kept with your work. Undo brings back the two editable layers.':
    'Lớp gộp giờ là một ảnh, được lưu cùng phiên làm việc. Hoàn tác để lấy lại hai lớp sửa được.',
  /* Lý do không gộp được (`designCay.lyDoKhongGop`, R02) — chú thích nút/menu «Gộp xuống» và lời lỗi của `gopXuongLop`. */
  'There is no layer directly below to merge into.': 'Không có lớp nào ngay bên dưới để gộp vào.',
  'A locked layer cannot be merged — unlock it first.': 'Lớp đang khoá không gộp được — mở khoá trước.',
  'Show both layers before merging — a hidden layer would change the result.':
    'Bật hiện cả hai lớp trước khi gộp — lớp đang ẩn sẽ làm kết quả khác đi.',
  'The lower layer is clipped and the upper one is not — merging would clip the upper layer too.':
    'Lớp dưới đang cắt theo lớp nền còn lớp trên thì không — gộp lại sẽ cắt luôn lớp trên.',
  'A clipped layer above uses these layers as its base — merging would change what it clips to.':
    'Một lớp phía trên đang cắt theo hai lớp này — gộp sẽ đổi vùng cắt của nó.',
  'A blend mode here mixes with the layers underneath — set it to Normal before merging.':
    'Chế độ hoà trộn ở đây đang hoà với các lớp bên dưới — đặt về «Normal» trước khi gộp.',
  'The layers changed while merging — nothing was merged. Try again.': 'Các lớp đã đổi trong lúc gộp — chưa gộp gì. Thử lại.',
  'Could not save the merged image, so nothing was merged ({reason}).': 'Không lưu được ảnh gộp nên chưa gộp gì ({reason}).',
  '{file} was not opened — its images could not be saved for this session ({reason}).':
    'Chưa mở {file} — không lưu được ảnh của nó cho phiên làm việc ({reason}).',
  /* Kho ảnh «Thêm từ lớp đang chọn» — ảnh tách nền/gộp nay CÓ đường dẫn (R03), nên câu không nêu ví dụ ấy nữa. */
  'This layer no longer points at a file on disk — use «Add image…» to point at the original file':
    'Lớp này không còn trỏ vào file nào trên đĩa nữa — dùng «Thêm ảnh…» để trỏ lại vào file gốc',
  /* Lưu file dự án (`projectFile.embedAssets`, R01): ảnh nào không đọc được thành ảnh thì không ra file. */
  'Project not saved — could not read the image of: {layers}.': 'Chưa lưu dự án — không đọc được ảnh của: {layers}.',
  /* Mở file dự án (`projectFile.parseProjectFile`, B-T1): ảnh nhúng không giải mã được thì không mở gì. */
  '{file} was not opened — the embedded image of {layers} is damaged or is not an image.':
    'Chưa mở {file} — ảnh nhúng của {layers} bị hỏng hoặc không phải ảnh.',
  'Export layer as PNG': 'Xuất lớp ra PNG',
  'Saved {file} — check your downloads folder.': 'Đã lưu {file} — xem thư mục Tải về.',
  'Find a layer': 'Tìm lớp',
  'No layer matches «{q}».': 'Không lớp nào khớp «{q}».',
  'Layer actions': 'Thao tác lớp',
  'Lock': 'Khoá',
  'Lock all': 'Khoá tất cả',
  'Unlock all': 'Mở khoá tất cả',
  'Lock position': 'Khoá vị trí',
  'Unlock position': 'Mở khoá vị trí',
  'Lock image pixels': 'Khoá điểm ảnh',
  'Unlock image pixels': 'Mở khoá điểm ảnh',
  'Lock image pixels — no painting or content edits': 'Khoá điểm ảnh — không vẽ, không sửa nội dung',
  'Lock position — no moving, rotating or resizing': 'Khoá vị trí — không dời, không xoay, không co giãn',
  'Fill opacity': 'Độ đặc',
  'This layer is inside a locked folder — unlock the folder to edit it.': 'Lớp này nằm trong thư mục đang khoá — mở khoá thư mục để sửa.',
  'This layer is locked — unlock it to edit its properties.': 'Lớp này đang khoá — mở khoá để sửa thuộc tính.',
  'Unlock': 'Mở khoá',
  /* Câu lỗi của «Xuất PNG» / «Gộp xuống» raster (`design/lopRieng.ts`) — ném đã dịch, bảng Layer đưa vào toast. */
  'Could not open a 2D canvas for the design layer.': 'Không mở được canvas 2D cho lớp thiết kế.',
  'Could not open a 2D canvas to trim the layer.': 'Không mở được canvas 2D để cắt sát lớp.',
  'PNG encoding failed.': 'Mã hoá PNG thất bại.',
  'This layer has no visible pixels — nothing to export.': 'Lớp này không có điểm ảnh nào đang hiện — không có gì để xuất.',
  'No photo frame is open to merge on.': 'Chưa có khung ảnh nào đang mở để gộp.',
  'These two layers have no visible pixels — nothing to merge.': 'Hai lớp này không có điểm ảnh nào đang hiện — không có gì để gộp.',
  /* Câu lỗi vẽ/xuất Thiết kế — ném đã dịch qua `tr()` ở `design/xuat.ts` · `nguonAnh.ts` · `doiTuong.ts` ·
     `hieuUng.ts` · `lib/designRaster.ts` · `panels/DesignPanel.tsx`; caller đưa `message` ra toast / ô lỗi.
     «Could not open a 2D canvas for the design layer.» và «…temporary 2D canvas for the layer effect.» dùng
     lại khoá ở trên / khối HM-RT-29 (cùng nghĩa). */
  'PNG encoding of the design layer failed.': 'Mã hoá PNG lớp thiết kế thất bại.',
  'This webview can only build a canvas up to {ceiling} px on the long edge, and the design layer needs {w} px of width. Pick a smaller size in the “Image size” box.':
    'Webview này chỉ dựng được canvas tới {ceiling} px cạnh dài, lớp thiết kế cần {w} px bề ngang. Chọn khổ nhỏ hơn trong ô «Khổ ảnh».',
  'This webview can only build a canvas up to {ceiling} px on the long edge; the design layer is {h} px tall, so even 8 bands are still {band} px each. Pick a smaller size in the “Image size” box.':
    'Webview này chỉ dựng được canvas tới {ceiling} px cạnh dài; lớp thiết kế cao {h} px thì chia 8 dải vẫn còn {band} px mỗi dải. Chọn khổ nhỏ hơn trong ô «Khổ ảnh».',
  'The webview could not allocate a {w}×{h} compositing canvas for the design layer (OffscreenCanvas included). Pick a smaller size in the “Image size” box.':
    'Webview không cấp nổi canvas ghép {w}×{h} cho lớp thiết kế (kể cả OffscreenCanvas). Chọn khổ nhỏ hơn trong ô «Khổ ảnh».',
  'The browser refused to rasterise an SVG piece of the design layer ({kb} KB).':
    'Trình duyệt từ chối rasterise một mảnh SVG của lớp thiết kế ({kb} KB).',
  'Could not open a 2D canvas for the paint layer.': 'Không mở được canvas 2D cho lớp vẽ.',
  'The design layer is empty — no layer is visible.': 'Lớp thiết kế rỗng — không có lớp nào hiện.',
  'Could not read the layer image ({status}): {src}': 'Không đọc được ảnh của lớp ({status}): {src}',
  'Could not decode the layer image: {src}': 'Không giải mã được ảnh của lớp: {src}',
  'Could not open a 2D canvas to measure text.': 'Không mở được canvas 2D để đo chữ.',
  'Could not open the image: {src}': 'Không mở được ảnh: {src}',
  /* ── HM-RT-01 — ỐNG HÚT CÂN BẰNG TRẮNG: nút trên tiêu đề nhóm White Balance
     (`panels/OngHutWb.tsx`), lớp bắt chuột trên khung xem (`WbPickOverlay`), nhãn bước undo
     (`HistoryPanel.stepLabel`). Cảnh báo ngắn — chúng ở lại trong `Callout` sau khi nhả ống hút. */
  'White balance picker': 'Ống hút cân bằng trắng',
  'White balance picker — click a neutral grey or white area on the photo (Esc to cancel)':
    'Ống hút cân bằng trắng — bấm vào vùng xám hoặc trắng trung tính trên ảnh (Esc để thôi)',
  'The running engine is older than this picker — restart the engine':
    'Engine đang chạy cũ hơn ống hút này — khởi động lại engine',
  'Click a neutral grey or white area to set the white balance':
    'Bấm vào vùng xám hoặc trắng trung tính để cân bằng trắng',
  'Small': 'Nhỏ',
  'Small sample — a grey card far away, a ring': 'Ô nhỏ — thẻ xám ở xa, chiếc nhẫn',
  'Medium sample — the usual choice': 'Ô vừa — cỡ thường dùng',
  'Large sample — a white dress or a plain backdrop, averages out noise':
    'Ô lớn — váy trắng hay phông trơn, trung bình bớt nhiễu',
  'Click a neutral area': 'Bấm vào vùng trung tính',
  'The engine did not answer — try again': 'Engine không trả lời — thử lại',
  'That spot is blown out — pick a white area that still shows detail':
    'Chỗ đó cháy sáng — chọn vùng trắng còn chi tiết',
  'That spot is too dark to measure — pick a lighter grey': 'Chỗ đó tối quá, không đo được — chọn vùng xám sáng hơn',
  'Click inside the photo': 'Bấm vào trong ảnh',
  'That spot has a clear colour (skin, fabric) — the whole photo shifted to turn it grey. ⌘Z to undo':
    'Chỗ vừa chấm có màu rõ (da, vải màu) — cả ảnh đã lệch để biến nó thành xám. ⌘Z để hoàn tác',
  'The cast is stronger than the sliders reach — set to the limit, the spot is not fully neutral':
    'Ám màu vượt tầm hai thanh trượt — đã đặt tới giới hạn, vùng chấm chưa trung tính hẳn',
  'Dismiss this message': 'Ẩn thông báo này',
  /* ── HM-RT-09 — KÉO TRỰC TIẾP TRÊN ẢNH (TAT): nút trên tiêu đề nhóm HSL và Curves
     (`panels/TatNut.tsx`), lớp bắt chuột trên khung xem (`TatOverlay`, nhãn bộ đọc màn hình). Chữ trên thanh
     đứng thường trực trong lúc cầm công cụ — giữ ngắn. */
  'Adjust by dragging on the photo': 'Chỉnh bằng cách kéo trên ảnh',
  'Drag on the photo — up/down changes Saturation of the colour under the cursor; hold ⌘ for Hue, ⌥ for Luminance (Esc to stop)':
    'Kéo trên ảnh — lên/xuống đổi Bão hoà của màu dưới con trỏ; giữ ⌘ để đổi Sắc màu, ⌥ để đổi Sáng tối (Esc để thôi)',
  'Drag on the photo — up/down moves the curve at the tone under the cursor; hovering shows where that tone sits on the curve (Esc to stop)':
    'Kéo trên ảnh — lên/xuống dời đường cong ở đúng tông dưới con trỏ; rê chuột để thấy tông ấy nằm đâu trên đường cong (Esc để thôi)',
  'The running engine is older than this tool — restart the engine':
    'Engine đang chạy cũ hơn công cụ này — khởi động lại engine',
  'Drag on the photo to adjust': 'Kéo trên ảnh để chỉnh',
  'Drag up or down on the photo to change the colour under the cursor':
    'Kéo lên hoặc xuống trên ảnh để đổi màu dưới con trỏ',
  'Drag up or down on the photo to move the curve at that tone':
    'Kéo lên hoặc xuống trên ảnh để dời đường cong ở tông đó',
  'Point at the photo': 'Trỏ vào ảnh',
  'Neutral — no colour to adjust here': 'Vùng trung tính — không có màu để chỉnh',
  'In {in}': 'Vào {in}',
  '↕ Sat · ⌘ Hue · ⌥ Lum': '↕ Bão hoà · ⌘ Sắc màu · ⌥ Sáng tối',
  '↕ Drag to move': '↕ Kéo để dời',
  /* ── HM-RT-04 — CHẾ ĐỘ ÁP ĐƯỜNG CONG: ô «Chế độ» cuối nhóm Curves (`ColorPanel`, `CURVE_MODE_LABEL`).
     Nhãn đoạn giữ NGẮN (ba đoạn trong cột 320 px); câu giải thích nằm ở `title`. */
  'Film-like': 'Kiểu phim',
  'Luminosity': 'Độ sáng',
  'How the RGB curve and the Parametric Curve bend colour. The R, G and B curves always work channel by channel.':
    'Cách đường RGB và Đường cong tham số tác động lên màu. Ba đường R, G, B luôn áp riêng từng kênh.',
  'Each channel follows the curve on its own. Contrast also shifts colour: skin turns orange, a white dress takes a cast.':
    'Mỗi kênh đi theo đường cong riêng. Tăng tương phản là màu cũng trôi theo: da ngả cam, váy trắng bị ám.',
  'Keeps the hue of every pixel: the curve moves its brightest and darkest channel, the middle one follows. Contrast without the orange skin.':
    'Giữ nguyên sắc màu từng điểm ảnh: đường cong dời kênh sáng nhất và tối nhất, kênh giữa đi theo. Tăng tương phản mà da không ngả cam.',
  'Changes brightness only and keeps colour, like a Curves layer set to Luminosity in Photoshop.':
    'Chỉ đổi độ sáng, giữ nguyên màu — như lớp Curves đặt chế độ Luminosity trong Photoshop.',
  /* ── HM-RT-06 — «BẢO VỆ DA & ĐỎ» của Saturation: hàng con dưới Saturation, nhóm Presence (`ColorPanel`). */
  'Skin & Red Protection': 'Bảo vệ da & đỏ',
  'Positive Saturation lifts skin and soft reds less': 'Bão hoà dương nâng da và tông đỏ nhạt ít hơn',
  'Only works while Saturation is above 0. At 100, skin tones and soft orange-reds keep their colour while clothing, flowers and the backdrop take the full boost; very vivid reds are not held back. Skin is recognised by colour alone, so it also covers people too far away for face detection.':
    'Chỉ có tác dụng khi Bão hoà lớn hơn 0. Ở 100, tông da và các tông cam-đỏ nhạt giữ nguyên màu trong khi áo, hoa và phông nền lên màu đủ; đỏ thật rực thì không bị giữ lại. Da được nhận chỉ bằng màu, nên cả người đứng xa không dò được mặt cũng được bảo vệ.',
  /* ── HM-RT-07 — TÔNG CỤC BỘ: nhóm mới của tab Màu (`panels/TongCucBo.tsx`), chỉ mọc khi engine có cờ
     `toneLocal` — hai thanh S/H theo vùng, năm thanh cân tông theo dải EV, công tắc bản đồ dải tông. ── */
  'Local Tone': 'Tông cục bộ',
  'Tone adjustments that read the brightness of the surrounding area instead of each pixel. Lifting shadows here opens up a dark suit or hair without flattening its texture or the volume of a face; the five bands then set each brightness zone on its own. Slower than the Tone group — drags show the sharp frame after you let go.':
    'Chỉnh tông theo độ sáng của cả vùng xung quanh thay vì từng pixel. Nâng vùng tối ở đây mở được vest tối hay mái tóc mà không làm phẳng vân vải, vân tóc hay khối mặt; năm dải bên dưới chỉnh riêng từng vùng sáng. Chậm hơn nhóm Tông — lúc kéo, ảnh nét hiện sau khi buông tay.',
  'Regional Highlights': 'Vùng sáng cục bộ',
  'Regional Shadows': 'Vùng tối cục bộ',
  'Like Highlights, but by area — keeps texture': 'Như Vùng sáng nhưng theo mảng — giữ vân',
  'Like Shadows, but by area — keeps volume': 'Như Vùng tối nhưng theo mảng — giữ khối',
  'Same scale as Highlights in the Tone group, but the mask reads the brightness of the area around each pixel. A bright dress is pulled down as one piece, so its folds keep their contrast.':
    'Cùng thang với Vùng sáng ở nhóm Tông, nhưng mặt nạ đọc độ sáng của vùng quanh mỗi pixel. Váy sáng được hạ xuống cả mảng, nên nếp váy giữ nguyên độ tương phản.',
  'Same scale as Shadows in the Tone group, but the mask reads the brightness of the area around each pixel. A dark suit or head of hair is lifted as one piece, so fabric weave and strands keep their contrast instead of turning flat grey.':
    'Cùng thang với Vùng tối ở nhóm Tông, nhưng mặt nạ đọc độ sáng của vùng quanh mỗi pixel. Vest tối hay mái tóc được nâng cả mảng, nên vân vải và sợi tóc giữ độ tương phản thay vì thành một mảng xám phẳng.',
  'Blacks −8 EV': 'Đen −8 EV',
  'Shadows −6 EV': 'Tối −6 EV',
  'Midtones −4 EV': 'Trung −4 EV',
  'Lights −2 EV': 'Sáng −2 EV',
  'Whites 0 EV': 'Trắng 0 EV',
  'The deepest tones and everything darker': 'Tông sâu nhất và mọi thứ tối hơn',
  'Dark suits, hair, deep shade': 'Vest tối, tóc, bóng đậm',
  'Mid grey and the shaded side of a face': 'Xám trung tính và nửa mặt khuất sáng',
  'Where most lit skin sits': 'Nơi phần lớn da được chiếu sáng nằm',
  'White dresses, bright backdrops, clipping': 'Váy trắng, phông sáng, vùng sát cháy',
  'Show tone band map': 'Hiện bản đồ dải tông',
  'Colours each area by the tone band the five sliders read': 'Tô màu từng mảng theo dải tông mà năm thanh đọc',
  /* ── HM-RT-08 — CHỈNH CỤC BỘ: nhóm mới của tab Màu (`panels/ChinhCucBo.tsx`, chỉ mọc khi engine có cờ
     `localAdj`) + tay nắm trên khung xem (`LocalAdjOverlay.tsx`). Exposure/Temp/Tint/Saturation/Feather/Angle/
     Invert/Linear dùng lại khoá đã có (cùng nghĩa). ── */
  'Local Adjustments': 'Chỉnh cục bộ',
  'Linear and radial gradients, each with its own Exposure, Temp, Tint and Saturation. Darken a sky or floor with a gradient, brighten a face or warm a backdrop with an ellipse. Saved with this photo only — not with presets. Drags show the sharp frame after you let go.':
    'Gradient tuyến tính và gradient tròn, mỗi lớp có riêng Phơi sáng, Nhiệt màu, Sắc ám và Bão hoà. Tối dần trời hay sàn bằng một dải gradient, làm sáng mặt hay ấm phông bằng một vòng elip. Chỉ lưu theo ảnh này — không đi theo preset. Khi kéo, khung nét hiện sau lúc nhả tay.',
  'Radial': 'Tròn',
  'Add a linear gradient — full effect at the first line, fading out by the second':
    'Thêm gradient tuyến tính — đậm nhất ở đường thứ nhất, nhạt dần tới hết ở đường thứ hai',
  'Add a radial gradient — an ellipse with a soft edge; drag its handles on the photo':
    'Thêm gradient tròn — một vòng elip mép mềm; kéo các tay nắm của nó trên ảnh',
  'No local adjustments on this photo yet. Add a gradient, then drag its handles on the photo.':
    'Ảnh này chưa có lớp chỉnh cục bộ nào. Thêm một gradient rồi kéo các tay nắm của nó trên ảnh.',
  'Local adjustments': 'Các lớp chỉnh cục bộ',
  'Linear gradient {n}': 'Gradient tuyến tính {n}',
  'Radial gradient {n}': 'Gradient tròn {n}',
  'No change yet': 'Chưa chỉnh gì',
  'Hide this adjustment': 'Ẩn lớp chỉnh này',
  'Show this adjustment': 'Hiện lớp chỉnh này',
  'Delete this adjustment': 'Xoá lớp chỉnh này',
  'Apply outside the ellipse instead of inside': 'Áp ở ngoài vòng elip thay vì bên trong',
  'Apply on the far side of the gradient instead': 'Áp ở phía bên kia của gradient',
  'Pick an adjustment to edit its sliders and show its handles.':
    'Chọn một lớp để chỉnh các thanh của nó và hiện tay nắm trên ảnh.',
  'Move the ellipse': 'Dời vòng elip',
  'Resize and rotate the ellipse': 'Đổi cỡ và xoay vòng elip',
  'Resize the other axis of the ellipse': 'Đổi cỡ trục còn lại của vòng elip',
  'Full-effect line — drag to move': 'Đường đậm nhất — kéo để dời',
  'No-effect line — drag to move': 'Đường hết tác dụng — kéo để dời',
  'Move the gradient': 'Dời cả gradient',
  /* ── HM-RT-02 — BẢNG SCOPE dưới biểu đồ tab Màu (`components/scope/Scopes.tsx`), nút bật trên ô
     histogram, dấu điểm đo trên khung xem (`scope/LopDiemDoMau.tsx`). Dụng cụ đọc số: không câu nào
     hứa đổi ảnh. */
  'Scopes': 'Scope',
  'Scopes — vectorscope with skin tone line, waveform, RGB parade and colour samplers':
    'Scope — vectorscope có vạch tông da, dạng sóng, parade RGB và điểm đo màu',
  'Scope view': 'Cách xem scope',
  'Vector': 'Vector',
  'Lab': 'Lab',
  'Luma': 'Độ sáng',
  'RGB': 'RGB',
  'Vectorscope — hue around the circle, saturation outward. The dashed line is the skin tone line.':
    'Vectorscope — sắc độ chạy quanh vòng tròn, độ bão hoà tăng ra ngoài. Nét đứt là vạch tông da.',
  'Lab a*b* vectorscope — +a to the right, +b up, the rim is chroma 60. The dashed line is the skin tone line.':
    'Vectorscope Lab a*b* — +a sang phải, +b lên trên, vành ngoài là chroma 60. Nét đứt là vạch tông da.',
  'Waveform — each column of the photo, brightness from 0 at the bottom to 255 at the top.':
    'Dạng sóng — từng cột của ảnh, độ sáng từ 0 ở đáy tới 255 trên đỉnh.',
  'RGB parade — the waveform of the red, green and blue channels side by side.':
    'Parade RGB — dạng sóng của ba kênh đỏ, lục, lam đặt cạnh nhau.',
  'Add a colour sampler': 'Thêm điểm đo màu',
  'Add a colour sampler, then click on the photo — up to {n}. Drag a sampler to move it.':
    'Thêm điểm đo màu rồi bấm lên ảnh — tối đa {n} điểm. Kéo một điểm để dời nó.',
  'Measured on the preview': 'Đo trên bản xem',
  'About the scopes': 'Về bảng scope',
  'Scopes and samplers read the preview on screen — an 8-bit JPEG up to 1600 px — not the full-resolution file, so the export can differ by a unit or two. They are read-only: nothing here changes the photo or the export. While a colour slider is being dragged the scopes hold the last frame and update when you let go.':
    'Scope và điểm đo đọc bản xem trên màn — JPEG 8-bit tối đa 1600 px — không phải file đủ độ phân giải, nên ảnh xuất có thể lệch một hai đơn vị. Chúng chỉ đọc số: không thứ gì ở đây đổi ảnh hay bản xuất. Trong lúc kéo một thanh màu, scope giữ khung cuối và cập nhật khi bạn buông tay.',
  'Updates on release': 'Cập nhật khi buông tay',
  'Hue angle in Lab — the skin tone line sits at {deg}°': 'Góc sắc độ trong Lab — vạch tông da nằm ở {deg}°',
  'Remove sampler {n}': 'Xoá điểm đo {n}',
  'Click on the photo to place a colour sampler': 'Bấm lên ảnh để đặt điểm đo màu',
  'Click on the photo to place a colour sampler — Esc to cancel': 'Bấm lên ảnh để đặt điểm đo màu — Esc để huỷ',
  'Colour sampler {n}': 'Điểm đo màu {n}',
  'Colour sampler {n} — drag to move': 'Điểm đo màu {n} — kéo để dời',
  /* ── HM-RT-14 — SNAPSHOT CÓ TÊN ở đầu bảng Lịch sử (`BangSnapshot.tsx`) + ô «so với…» cạnh bốn nút chế
     độ xem (`soSanh/ChonNguonSoSanh.tsx`) + nhãn bên trái của A/B + nhãn bước undo khi áp một snapshot. */
  'Snapshots': 'Snapshot',
  'Snapshot {n}': 'Snapshot {n}',
  'Snapshot: {name}': 'Snapshot: {name}',
  'Take snapshot': 'Chụp snapshot',
  'Save the current edits as a named version of this photo — switch between versions without duplicating the photo.':
    'Lưu chỉnh sửa hiện tại thành một phương án có tên của ảnh này — chuyển qua lại giữa các phương án mà không phải nhân bản ảnh.',
  'No snapshots yet — take one to keep this look and try another.':
    'Chưa có snapshot — chụp một cái để giữ look này rồi thử look khác.',
  'This photo already has {n} snapshots — delete one first.': 'Ảnh này đã có {n} snapshot — xoá bớt một cái trước.',
  'Apply snapshot {name} — one undo step': 'Áp snapshot {name} — một bước hoàn tác',
  'Compare with {name}': 'So sánh với {name}',
  'Stop comparing with {name}': 'Thôi so sánh với {name}',
  'Rename snapshot': 'Đổi tên snapshot',
  'Snapshot name': 'Tên snapshot',
  'Delete snapshot': 'Xoá snapshot',
  'Click again to delete {name}': 'Bấm lần nữa để xoá {name}',
  'Matches the current edits': 'Trùng chỉnh sửa hiện tại',
  'Compare against': 'So với',
  'vs. original': 'so với ảnh gốc',
  'vs. previous step': 'so với bước trước',
  'vs. {name}': 'so với {name}',
  'What the left side of SPLIT and A/B shows. ORIGINAL and holding \\ always show the original.':
    'Thứ nằm bên trái của CHIA ĐÔI và A/B. GỐC và giữ phím \\ luôn là ảnh gốc.',
  'No previous step yet — comparing with the original': 'Chưa có bước trước — đang so với ảnh gốc',
  'Building the comparison image…': 'Đang dựng ảnh so sánh…',
  'PREVIOUS STEP': 'BƯỚC TRƯỚC',
  /* ── HM-RT-26 — LUẬT EXIF → PRESET: chip trên khung xem (`ChipLuatExif.tsx`), toast sau lượt nhập,
     nhãn bước undo trong bảng Lịch sử. Tên luật là chữ người dùng đặt — không dịch. */
  'Rule: {name}': 'Luật: {name}',
  'Rule: {name} +{n}': 'Luật: {name} +{n}',
  'Applied automatically on import by: {names}. Undo (⌘Z) removes it.':
    'Tự áp lúc nhập ảnh theo: {names}. Hoàn tác (⌘Z) để gỡ.',
  'Auto rules applied to {n} photo': 'Luật tự áp cho {n} ảnh',
  'Auto rules applied to {n} photos': 'Luật tự áp cho {n} ảnh',
  'Auto rules on import': 'Luật tự áp khi nhập',
  /* ── HM-KT-15 — hoàn tác Thiết kế trong ngăn xếp chung: nhãn bước (`lib/designLichSu.ts`,
     dịch lúc vẽ ở HistoryPanel + bảng Lịch sử của tab Thiết kế) và bảng Lịch sử/Phương án
     (`panels/DesignLichSu.tsx`). Tên layer đi nguyên văn trong «…». */
  'Merge layers': 'Gộp lớp',
  'Replace design': 'Thay thiết kế',
  'Reorder layers': 'Đổi thứ tự lớp',
  'Change folders': 'Đổi thư mục',
  'Brush stroke': 'Nét cọ',
  'Eraser stroke': 'Nét tẩy',
  'Clear strokes': 'Xoá hết nét',
  'Rotate': 'Xoay',
  'Resize': 'Đổi cỡ',
  'Edit text': 'Sửa chữ',
  'Hide layer': 'Ẩn lớp',
  'Show layer': 'Hiện lớp',
  'Clipping mask': 'Cắt theo lớp dưới',
  'Layer effects': 'Hiệu ứng lớp',
  'Edit layer': 'Sửa lớp',
  'Apply design to {n} photos': 'Áp thiết kế cho {n} ảnh',
  'Restore version {n}': 'Quay về phương án {n}',
  '{label} «{name}»': '{label} «{name}»',
  '{label} · {n} layers': '{label} · {n} lớp',
  'Undo the last step — brush strokes share one history with every other edit (Cmd/Ctrl+Z)':
    'Hoàn tác bước vừa làm — nét cọ chung một lịch sử với mọi chỉnh sửa khác (Cmd/Ctrl+Z)',
  'Redo (Shift+Cmd/Ctrl+Z)': 'Làm lại (Shift+Cmd/Ctrl+Z)',
  'Fold the design history away': 'Gập bảng lịch sử thiết kế',
  'Open the design history': 'Mở bảng lịch sử thiết kế',
  'Versions keep a layout for this session — trying another never loses them.':
    'Phương án giữ một bố cục trong phiên này — thử bố cục khác cũng không mất.',
  'Save the current layout as a version (up to {n} per photo; the oldest drops off)':
    'Lưu bố cục hiện tại thành một phương án (tối đa {n} mỗi ảnh; phương án cũ nhất sẽ rơi)',
  'Save version': 'Lưu phương án',
  'Versions': 'Phương án',
  'This is the current layout': 'Đây là bố cục đang hiện',
  'Go back to this version (one undo step)': 'Quay về phương án này (một bước hoàn tác)',
  'Version {n}': 'Phương án {n}',
  'Delete version {n}': 'Xoá phương án {n}',
  'No steps yet — every change to a layer lands here, and Cmd/Ctrl+Z steps back through it.':
    'Chưa có bước nào — mọi thay đổi trên lớp đều hiện ở đây, và Cmd/Ctrl+Z lùi lại từng bước.',

  /* HM-RT-29 — mặt nạ lớp + hiệu ứng theo hình của tab Thiết kế. */
  'Could not open a temporary 2D canvas for the layer effect.': 'Không mở được canvas 2D tạm cho hiệu ứng lớp.',
  'Stroke around the shape': 'Viền theo hình',
  'Stroke color': 'Màu viền',
  'Stroke width': 'Độ dày viền',
  'Stroke opacity': 'Độ đậm viền',
  'Color overlay': 'Phủ màu',
  'Overlay color': 'Màu phủ',
  'Overlay opacity': 'Độ đậm lớp phủ',
  'Inner shadow': 'Bóng trong',
  'Bevel': 'Vát nổi',
  'Bevel size': 'Độ rộng vát',
  'Bevel depth': 'Độ sâu vát',
  'Light angle': 'Góc nguồn sáng',
  'Layer mask': 'Mặt nạ lớp',
  'Layer mask (off)': 'Mặt nạ lớp (đang tắt)',
  'Reveal all': 'Hiện hết',
  'Hide all': 'Ẩn hết',
  'Add a white mask — everything shows; paint black to hide':
    'Thêm mặt nạ trắng — mọi thứ đều hiện; tô đen để giấu',
  'Add a black mask — everything hides; paint white to reveal':
    'Thêm mặt nạ đen — mọi thứ đều ẩn; tô trắng để hiện ra',
  'Invert the mask': 'Đảo mặt nạ',
  'Invert the mask — what was hidden shows, what showed hides': 'Đảo mặt nạ — chỗ đang giấu thì hiện, chỗ đang hiện thì giấu',
  'Turn the mask off': 'Tắt mặt nạ',
  'Turn the mask on': 'Bật mặt nạ',
  'Turn the mask off — the layer shows whole, the mask is kept': 'Tắt mặt nạ — lớp hiện nguyên vẹn, mặt nạ vẫn được giữ',
  'Delete the mask': 'Xoá mặt nạ',
  'Paint on the mask with a brush — X swaps hide/reveal, Alt flips one stroke, Esc puts the brush down':
    'Vẽ lên mặt nạ bằng cọ — phím X đổi ẩn/hiện, giữ Alt để đảo một nét, Esc để cất cọ',
  'Turn the mask on to paint it': 'Bật mặt nạ lên để vẽ',
  'Paint on the mask': 'Vẽ lên mặt nạ',
  'Painting the mask': 'Đang vẽ mặt nạ',
  'Hide (black)': 'Ẩn (đen)',
  'Reveal (white)': 'Hiện (trắng)',
  'Clear mask strokes': 'Xoá các nét mặt nạ',
  'This layer is locked — unlock it to paint its mask': 'Lớp này đang khoá — mở khoá để vẽ mặt nạ',
  'This layer is hidden — show it to paint its mask': 'Lớp này đang ẩn — hiện lớp lên để vẽ mặt nạ',
  'The mask is turned off — turn it on to paint it': 'Mặt nạ đang tắt — bật lên để vẽ',
  'Layer mask of {name}': 'Mặt nạ của lớp {name}',
  'Click to paint on the mask · Shift-click turns the mask off/on': 'Bấm để vẽ lên mặt nạ · Shift-bấm để tắt/bật mặt nạ',
  'This layer has layer effects — click to open them': 'Lớp này có hiệu ứng lớp — bấm để mở',
  'Open the layer effects of {name}': 'Mở hiệu ứng lớp của {name}',
  'Paint on the layer mask': 'Vẽ lên mặt nạ lớp',
  'Invert the layer mask': 'Đảo mặt nạ lớp',
  'Turn the layer mask off': 'Tắt mặt nạ lớp',
  'Turn the layer mask on': 'Bật mặt nạ lớp',
  'Delete the layer mask': 'Xoá mặt nạ lớp',
  'Add a layer mask (reveal all)': 'Thêm mặt nạ lớp (hiện hết)',
  'Add a layer mask (hide all)': 'Thêm mặt nạ lớp (ẩn hết)',
  'Layer effects…': 'Hiệu ứng lớp…',
  'From the selected layers': 'Từ các lớp đang chọn',
  'Cmd/Shift-click other layers first — the mask will show this layer only where their shapes are':
    'Cmd/Shift-bấm thêm các lớp khác trước — mặt nạ sẽ chỉ cho lớp này hiện ở chỗ hình của chúng phủ',
  'Make the mask from the shapes of the other selected layers — hidden everywhere else':
    'Tạo mặt nạ từ hình của các lớp đang chọn khác — mọi chỗ khác bị giấu',
  'The other selected layers do not cover this layer — no mask was made.':
    'Các lớp đang chọn khác không phủ lên lớp này — chưa tạo mặt nạ nào.',
  'Add a layer mask from the other selected layers': 'Thêm mặt nạ lớp từ các lớp đang chọn khác',
  /* ── HM-AI-04 · C16 — GỢI Ý LỌC ẢNH: mục «Gợi ý xem lại» trong popover Lọc & sắp xếp của dải
     phim + huy hiệu trên ô ảnh. Tên đúng khả năng: «có thể», không phải «AI chấm» (luật 🅥2 chỉ gợi ý). */
  'REVIEW HINTS': 'GỢI Ý XEM LẠI',
  'Review hints': 'Gợi ý xem lại',
  'Find photos to review': 'Tìm ảnh nên xem lại',
  'Checks every photo for closed eyes, soft focus and bad exposure. Suggestions only — nothing is rejected automatically.':
    'Soát từng ảnh tìm mắt nhắm, mờ nét, sai sáng. Chỉ là gợi ý — máy không tự loại ảnh nào.',
  'Checking {done}/{total}…': 'Đang soát {done}/{total}…',
  'Stop checking': 'Dừng soát',
  'Needs a second look': 'Nên xem lại',
  'Suggestions only — nothing is rejected automatically.': 'Chỉ là gợi ý — máy không tự loại ảnh nào.',
  '{n} photos could not be read': '{n} ảnh không đọc được',
  'Could not check photos: {error}': 'Không soát được ảnh: {error}',
  'Review hint: {reasons}': 'Gợi ý xem lại: {reasons}',
  'Eyes may be closed': 'Mắt có thể nhắm',
  'May be out of focus': 'Có thể mờ nét',
  'Eyes may be soft': 'Mắt có thể mờ',
  'Face may be too dark': 'Mặt có thể quá tối',
  'Skin may be blown out': 'Da có thể bị cháy sáng',
  /* HM-AI-28 (b) · HM-RT-17 — nút «Soi vùng nét» trên ô histogram + lớp phủ xanh trên khung xem. */
  'Focus peaking': 'Soi vùng nét',
  'Focus peaking — tints the sharp detail on the photo green, to check the eyes are in focus. A view aid only; it never reaches the export.':
    'Soi vùng nét — tô xanh chỗ có chi tiết nét trên ảnh, để kiểm mắt có nét không. Chỉ để xem, không bao giờ vào ảnh xuất.',
  /* ── HM-RT-05 — nhóm «Đen trắng» ở tab Màu (`ColorPanel.BW_GROUP`, gập sẵn) + HM-RT-31 công tắc
     «Áp look cuối chuỗi» ở tab LUT (`LutPanel.LookCuoiRow`). Sáu kênh dùng lại khoá Reds…Magentas của Selective. */
  'Convert to black & white': 'Chuyển đen trắng',
  'Runs after makeup, hair colour and backdrop': 'Chạy sau trang điểm, nhuộm tóc và phông',
  'Not a desaturation: each colour family picks its own grey. Reds and Yellows carry skin, Greens and Cyans foliage, Blues the sky. Runs after makeup, hair colour and backdrop, and after a look set to apply at the end — nothing later adds colour back.':
    'Không phải khử màu: mỗi họ màu tự chọn mức xám của nó. Đỏ và Vàng mang màu da, Lục và Lam ngọc mang cây lá, Lam là bầu trời. Chạy sau trang điểm, nhuộm tóc và phông, sau cả look đặt «áp cuối chuỗi» — không bước nào phía sau tô màu lại.',
  'Photoshop defaults: skin and foliage stay apart': 'Bộ số mặc định Photoshop: da và cây lá tách nhau',
  'Bright skin': 'Da sáng',
  'Lifts reds and yellows: brighter skin, texture reads softer': 'Nâng đỏ và vàng: da sáng hơn, vân da nhìn dịu hơn',
  'High contrast': 'Tương phản cao',
  'Warm colours bright, cool colours deep': 'Màu nóng sáng lên, màu lạnh trầm xuống',
  'Red filter': 'Kính lọc đỏ',
  'Dramatic skies, pale skin, dark foliage': 'Trời đậm kịch tính, da trắng, cây lá tối',
  'Orange filter': 'Kính lọc cam',
  'Darker sky, clearer skin — between red and yellow': 'Trời tối hơn, da trong hơn — giữa đỏ và vàng',
  'Yellow filter': 'Kính lọc vàng',
  'A touch darker sky, natural skin': 'Trời đậm hơn chút, da tự nhiên',
  'Toning': 'Phủ màu',
  'Colours the greys (sepia, cyanotype) — brightness unchanged': 'Phủ màu lên ảnh xám (nâu sepia, lam cyanotype) — giữ độ sáng',
  '40° is sepia, around 210° cyanotype': '40° là nâu sepia, quanh 210° là lam cyanotype',
  'Blends the black & white over the colour image': 'Pha ảnh đen trắng lên ảnh màu',
  'Apply look at the end': 'Áp look cuối chuỗi',
  'After makeup, hair colour and backdrop — they take the look too': 'Sau trang điểm, nhuộm tóc và phông — chúng cũng ăn look',
  'Off: the look is applied at the end of the colour chain, before lipstick, hair colour and the new backdrop — a black & white look keeps red lips. On: the look is applied last, after all of them, just before sharpening. Dragging colour sliders then renders full frames instead of the fast look preview.':
    'Tắt: look áp ở cuối chuỗi màu, TRƯỚC son, nhuộm tóc và phông mới — look đen trắng vẫn còn môi đỏ. Bật: look áp sau cùng, sau tất cả những bước ấy, ngay trước làm nét. Khi bật, kéo thanh màu sẽ dựng khung đầy đủ thay cho lớp xem nhanh của look.',
  /* ── HM-RT-10 + HM-RT-11 — nhóm Levels ở tab Màu: bốn bộ xếp chồng (bộ chọn kênh = bộ đang sửa), hàng
     «Tự động» ba chế độ, ba ống hút đen/xám/trắng trên tiêu đề nhóm (`ColorPanel.LevelsSection`, `LevelsNut.tsx`,
     thanh `TatBar` nhóm «levels»), nhãn bước undo (`HistoryPanel.stepLabel`). «Auto», «Contrast», «Color», «Channel»,
     «RGB» dùng lại khoá có sẵn. */
  'Which set the sliders below edit — RGB for all three channels, or one channel’s own set':
    'Các thanh dưới đây sửa bộ nào — RGB cho cả ba kênh, hoặc bộ riêng của một kênh',
  'The red channel’s own set — applied before RGB': 'Bộ riêng của kênh đỏ — áp trước RGB',
  'The green channel’s own set — applied before RGB': 'Bộ riêng của kênh lục — áp trước RGB',
  'The blue channel’s own set — applied before RGB': 'Bộ riêng của kênh lam — áp trước RGB',
  'Own set on: {list}': 'Có bộ riêng ở kênh: {list}',
  'Color + midtones': 'Màu + trung tông',
  'Measured on the subject, not the backdrop. Writes the four Levels sets — one undo step':
    'Đo trên chủ thể, không đo phông. Ghi bốn bộ Levels — một bước hoàn tác',
  'One black and one white point for all three channels — stretches the tones, colours unchanged':
    'Một điểm đen và một điểm trắng chung cho ba kênh — giãn tông, giữ nguyên màu',
  'A black and white point for each channel — removes a colour cast in the shadows and highlights':
    'Điểm đen và điểm trắng riêng từng kênh — khử ám màu ở vùng tối và vùng sáng',
  'Like Color, then turns near-grey midtones fully grey. A strong cast on a grey card is the grey picker’s job':
    'Như Màu, rồi làm vùng trung tông gần xám thành xám hẳn. Thẻ xám bị ám nặng thì dùng ống hút xám',
  'Set black point': 'Đặt điểm đen',
  'Set grey point': 'Đặt điểm xám',
  'Set white point': 'Đặt điểm trắng',
  'Click the area that should be pure black — each channel gets its own black point (Esc to stop)':
    'Bấm vào vùng phải là đen tuyền — mỗi kênh nhận điểm đen riêng (Esc để thôi)',
  'Click an area that should be neutral grey — removes the colour cast there without changing its brightness (Esc to stop)':
    'Bấm vào vùng phải là xám trung tính — khử ám màu ở đó mà giữ nguyên độ sáng (Esc để thôi)',
  'Click the area that should be pure white — each channel gets its own white point (Esc to stop)':
    'Bấm vào vùng phải là trắng tinh — mỗi kênh nhận điểm trắng riêng (Esc để thôi)',
  'Click on the photo to set a Levels point (Esc to stop)': 'Bấm lên ảnh để đặt một điểm Levels (Esc để thôi)',
  'Click on the photo to set a Levels point': 'Bấm lên ảnh để đặt một điểm Levels',
  'Click to set black': 'Bấm để đặt điểm đen',
  'Click to set grey': 'Bấm để đặt điểm xám',
  'Click to set white': 'Bấm để đặt điểm trắng',
  'In R {r} · G {g} · B {b}': 'Vào R {r} · G {g} · B {b}',
  'No near-grey midtones found — only the black and white points were set':
    'Không thấy vùng trung tông gần xám — chỉ đặt điểm đen và điểm trắng',
  'That spot already sits at a black or white point — pick a mid-grey area':
    'Chỗ đó đã chạm điểm đen hoặc điểm trắng — chọn một vùng xám trung bình',
  'The cast is stronger than the Gamma range — the spot is not fully grey':
    'Ám màu mạnh hơn tầm Gamma — chỗ đó chưa xám hẳn',
  'Auto levels': 'Levels tự động',
  'Levels picker': 'Ống hút Levels',
  /* ── HM-RT-18 (24/09) — khớp tông theo ảnh mẫu: hàng cuối nhóm Curves (`panels/KhopTongHang.tsx`), nhãn bước undo
     (`HistoryPanel.stepLabel`). «The engine did not answer — try again», «Dismiss this message», «This tool needs a
     photo», «The running engine is older than this tool…» dùng lại khoá có sẵn. */
  'Match tone to a reference': 'Khớp tông theo ảnh mẫu',
  'Pick a finished photo from this session as the reference. Match gives this photo’s subject the same spread of brightness — it writes RGB curve points in one undo step; the R, G, B curves and the Parametric Curve stay as they are':
    'Chọn một ảnh đã chỉnh xong trong phiên làm ảnh mẫu. «Khớp» cho chủ thể của ảnh này cùng phân bố độ sáng — ghi điểm đường RGB trong một bước hoàn tác; ba đường R, G, B và Parametric Curve giữ nguyên',
  'Reference photo': 'Ảnh mẫu',
  'Choose a reference photo…': 'Chọn ảnh mẫu…',
  'Match': 'Khớp',
  'Match this photo’s brightness to the reference, measured on the subject — writes RGB curve points, one undo step':
    'Khớp độ sáng ảnh này theo ảnh mẫu, đo trên chủ thể — ghi điểm đường RGB, một bước hoàn tác',
  'Pick a reference photo first': 'Chọn ảnh mẫu trước',
  'This photo is the reference — open another photo to match it': 'Ảnh này là ảnh mẫu — mở ảnh khác để khớp theo nó',
  'This photo already matches the reference — the curve stays straight': 'Ảnh này đã khớp ảnh mẫu — đường cong giữ thẳng',
  'The reference photo or this photo is no longer on disk — pick another reference':
    'Ảnh mẫu hoặc ảnh này không còn trên đĩa — chọn ảnh mẫu khác',
  'Match tone': 'Khớp tông',
  'The reference photo is almost a single tone — there is nothing to match; pick another reference':
    'Ảnh mẫu gần như chỉ một tông — không có gì để khớp; chọn ảnh mẫu khác',
  'This photo is almost a single tone — matching would flatten it, so nothing was changed':
    'Ảnh này gần như chỉ một tông — khớp sẽ làm phẳng ảnh, nên không đổi gì',
  /* Lượt C (25/09) — khớp có chặn dốc + độ tin: từ chối khi hai ảnh khác nội dung, «khớp nhẹ tay» khi độ tin < 1. */
  'This photo and the reference differ too much in content (clothing, framing) to match tone safely — nothing was changed; pick a reference from the same shoot':
    'Ảnh này và ảnh mẫu khác nhau quá nhiều về nội dung (trang phục, khung hình) để khớp tông an toàn — không đổi gì; hãy chọn ảnh mẫu cùng buổi chụp',
  'The two photos differ in content, so the match was applied at reduced strength — adjust the curve points if needed':
    'Hai ảnh khác nhau về nội dung nên đã khớp nhẹ tay — chỉnh lại điểm đường cong nếu cần',

  /* BIEN-DOI — nghiêng · phối cảnh · lưới + hít · canh theo vùng chọn của tab Thiết kế. */
  'Skew': 'Nghiêng',
  'Perspective': 'Phối cảnh',
  'Skew horizontal': 'Nghiêng ngang',
  'Skew vertical': 'Nghiêng dọc',
  'Transform on the canvas': 'Biến đổi trên khung',
  'Skew on the canvas': 'Nghiêng trên khung',
  'Skew on the canvas — drag the middle of an edge; hold Alt to skew both sides around the centre. Click again or press Esc when done.':
    'Nghiêng trên khung — kéo điểm giữa một mép; giữ Alt để nghiêng cả hai phía quanh tâm. Bấm lại hoặc Esc khi xong.',
  'Perspective on the canvas': 'Phối cảnh trên khung',
  'Perspective — drag each corner freely (a twisted shape is refused). Click again or press Esc when done.':
    'Phối cảnh — kéo từng góc tự do (hình bị xoắn sẽ không nhận). Bấm lại hoặc Esc khi xong.',
  'Reset skew and perspective': 'Đặt lại nghiêng và phối cảnh',
  'Drag the round handles in the middle of each edge. Alt = around the centre.':
    'Kéo các tay tròn ở giữa mỗi mép. Giữ Alt = nghiêng quanh tâm.',
  'Drag the corner handles. The effects of the layer bend with it.':
    'Kéo các tay ở góc. Hiệu ứng của lớp uốn theo cùng.',
  'Drag a corner handle to start the perspective.': 'Kéo một tay ở góc để bắt đầu phối cảnh.',
  'Snap to': 'Hít vào',
  /* 'Frame' → «Khung»: khai ở `i18n.cut.ts` (HM-AI-05, cùng chữ) — một khoá một nhà (`check:i18n:vacham`). */
  'Snap to the frame edges and centre': 'Hít vào mép và tâm khung ảnh',
  'Snap to the edges and centres of other layers, and to equal spacing between them':
    'Hít vào mép và tâm của các lớp khác, và vào khoảng cách đều giữa chúng',
  'Snap to the grid lines (only while the grid is shown)': 'Hít vào vạch lưới (chỉ khi lưới đang hiện)',
  'Show the grid': 'Hiện lưới',
  'Hide the grid': 'Ẩn lưới',
  'Layout grid — square cells, never printed into the file': 'Lưới bố cục — ô vuông, không bao giờ in vào file',
  'Grid cells on the short edge': 'Số ô lưới theo cạnh ngắn',
  '{n} cells across the short edge': '{n} ô theo cạnh ngắn',
  'Align to': 'Canh theo',
  'Selection': 'Vùng chọn',
  'Photo frame': 'Khung ảnh',
  'Several layers line up with the edges of the whole selection': 'Nhiều lớp cùng canh vào mép của cả vùng chọn',
  'Every selected layer lines up with the photo frame on its own': 'Từng lớp đang chọn canh riêng vào khung ảnh',
  'Distribute horizontal spacing': 'Chia đều khoảng cách ngang',
  'Distribute vertical spacing': 'Chia đều khoảng cách dọc',
  'equal gaps between the layers, the two outermost stay put': 'khe giữa các lớp bằng nhau, hai lớp ngoài cùng đứng yên',
  /* HM-RT-36 — nhập PSD mẫu album/thiệp + hộp báo cáo chuyển đổi (`panels/DesignNhapPsd.tsx`, câu báo cáo ở
     `lib/psd/psdSangDesign.ts` CAU_BAO_CAO, câu lỗi ở `lib/psd/nhapPsd.ts` cauLoiPsd). Tên tính năng Photoshop
     (Drop Shadow, Levels, Linear Dodge…) cố ý GIỮ tiếng Anh — người đọc đối chiếu với Photoshop đang mở. */
  'Import PSD…': 'Nhập PSD…',
  'Importing…': 'Đang nhập…',
  'Importing {xong}/{tong}…': 'Đang nhập {xong}/{tong}…',
  'Open a Photoshop template (.psd, 8-bit RGB) as a new canvas — layers, folders, masks and blend modes come along, and a report lists every layer that changed':
    'Mở một mẫu Photoshop (.psd, RGB 8-bit) thành canvas mới — giữ lớp, thư mục, mặt nạ và chế độ hoà trộn; một báo cáo kể tên mọi lớp bị đổi',
  'Photoshop import report': 'Báo cáo nhập file Photoshop',
  '{n} layers · {m} folders imported · {k} skipped': 'Đã nhập {n} lớp · {m} thư mục · bỏ {k}',
  'Document': 'Tài liệu',
  'Copied': 'Đã chép',
  'Copy report': 'Chép báo cáo',
  'Every layer came in as it was in Photoshop.': 'Mọi lớp vào nguyên như trong Photoshop.',
  '{n} layers changed on the way in — each one is listed below, top of the Photoshop layer stack first.':
    '{n} lớp bị đổi khi nhập — kể từng lớp bên dưới, lớp trên cùng của Photoshop đứng đầu.',
  'Imported layers are kept with your work and come back after a restart. «Save project file» makes one file you can take to another computer.':
    'Các lớp nhập được lưu cùng phiên làm việc, mở lại app vẫn còn. «Lưu file dự án» tạo một file để mang sang máy khác.',
  'Photoshop text became pixels and can no longer be retyped. The text was: «{chu}»':
    'Chữ Photoshop đã thành điểm ảnh, không gõ lại được. Nội dung chữ: «{chu}»',
  'Photoshop text became pixels and can no longer be retyped.': 'Chữ Photoshop đã thành điểm ảnh, không gõ lại được.',
  'The smart object became pixels — its contents can no longer be edited.':
    'Smart object đã thành điểm ảnh — không sửa được nội dung bên trong nữa.',
  'Layer effects were dropped ({ds}) — the look may differ from Photoshop.':
    'Hiệu ứng lớp bị bỏ ({ds}) — hình có thể khác Photoshop.',
  'The vector shape became pixels.': 'Hình vector đã thành điểm ảnh.',
  'The stroke of the vector shape was dropped.': 'Viền của hình vector bị bỏ.',
  'The solid colour fill became pixels.': 'Lớp tô màu đặc đã thành điểm ảnh.',
  'The gradient or pattern fill became pixels.': 'Lớp tô gradient/hoạ tiết đã thành điểm ảnh.',
  'The gradient or pattern fill has no pixels in the file and was skipped.':
    'Lớp tô gradient/hoạ tiết không có điểm ảnh trong file nên bị bỏ.',
  'Adjustment layer ({kieu}) is not supported and was skipped — colours may differ.':
    'Lớp chỉnh màu ({kieu}) chưa hỗ trợ nên bị bỏ — màu có thể khác.',
  'Blend mode «{ten}» is not supported — it is applied as Normal.': 'Chế độ hoà trộn «{ten}» chưa hỗ trợ — áp như Normal.',
  'Folder blend mode «{ten}» is not supported — the folder passes through.':
    'Chế độ hoà trộn «{ten}» của thư mục chưa hỗ trợ — thư mục để xuyên (Pass Through).',
  'Folder opacity {pt}% was multiplied into every layer inside — where those layers overlap the result can differ.':
    'Độ mờ thư mục {pt}% đã nhân vào từng lớp bên trong — chỗ các lớp ấy chồng lên nhau có thể khác.',
  'The folder mask is not supported and was dropped.': 'Mặt nạ của thư mục chưa hỗ trợ nên bị bỏ.',
  'Clipping to this base is not supported (a folder, an empty or a skipped layer) — clipping was dropped.':
    'Không cắt được theo nền này (nền là thư mục, lớp rỗng hoặc lớp đã bỏ) — bỏ cắt.',
  'This layer is a clipping base at {pt}% opacity — Photoshop fades the clipped layers with it; here they keep their own opacity.':
    'Lớp này là nền cắt với độ mờ {pt}% — Photoshop làm mờ cả các lớp bị cắt theo nó; ở đây các lớp ấy giữ độ mờ riêng.',
  'The vector mask became a pixel mask.': 'Mặt nạ vector đã thành mặt nạ điểm ảnh.',
  'The vector mask could not be drawn and was dropped.': 'Không vẽ được mặt nạ vector nên bị bỏ.',
  'Empty layer — skipped.': 'Lớp rỗng — bỏ qua.',
  'The pixel data of this layer is damaged — the layer was skipped.': 'Dữ liệu điểm ảnh của lớp này bị hỏng — bỏ lớp.',
  'The file has no layers — it was imported as one picture.': 'File không có lớp — nhập thành một ảnh.',
  'Embedded colour profile «{ten}» — the app treats pixels as sRGB, so colours may shift slightly.':
    'Hồ sơ màu nhúng «{ten}» — app coi điểm ảnh là sRGB nên màu có thể lệch nhẹ.',
  'No layer could be imported.': 'Không nhập được lớp nào.',
  '{ten} is not a Photoshop file.': '{ten} không phải file Photoshop.',
  '{ten} is a Large Document (.psb) — save it as .psd in Photoshop, then import again.':
    '{ten} là Large Document (.psb) — trong Photoshop lưu lại thành .psd rồi nhập lại.',
  '{ten} is not in RGB mode — in Photoshop choose Image › Mode › RGB Color, save, then import again.':
    '{ten} không ở chế độ RGB — trong Photoshop chọn Image › Mode › RGB Color, lưu rồi nhập lại.',
  '{ten} is not 8-bit — in Photoshop choose Image › Mode › 8 Bits/Channel, save, then import again.':
    '{ten} không phải 8-bit — trong Photoshop chọn Image › Mode › 8 Bits/Channel, lưu rồi nhập lại.',
  '{ten} uses a compression this app cannot read.': '{ten} dùng kiểu nén app chưa đọc được.',
  '{ten} is too large to import (over 30,000 px a side or 100 megapixels).':
    '{ten} quá lớn để nhập (cạnh quá 30 000 px hoặc quá 100 megapixel).',
  '{ten} could not be read — the file may be damaged or incomplete.': 'Không đọc được {ten} — file có thể hỏng hoặc chưa ghi xong.',
  '{ten} could not be imported: {loi}': 'Không nhập được {ten}: {loi}',
  'Could not open a {w}×{h} canvas to build a PSD layer.': 'Không mở được canvas {w}×{h} để dựng lớp PSD.',
  'Could not read {path} (HTTP {status}).': 'Không đọc được {path} (HTTP {status}).',
  /* ── HM-RT-30 — cọ làm mượt kiểu dây kéo + chuột phải kéo / `[` `]` đổi cỡ, độ mềm. Thanh
     «Làm mượt nét» ở bút vẽ + cọ mặt nạ tab Thiết kế và thanh cọ tô cục bộ Retouch; dòng cố định
     trong bảng phím Retouch. */
  'Stroke smoothing': 'Làm mượt nét',
  'The brush trails the pointer on a string this many screen pixels long and only moves when the string is pulled tight — hand shake shorter than that never reaches the stroke. Releasing the mouse finishes the stroke where the pointer is. 0 = off.':
    'Đầu cọ đi sau con trỏ trên một sợi dây dài chừng ấy pixel màn hình và chỉ nhúc nhích khi dây căng — run tay ngắn hơn thế không bao giờ tới được nét. Nhả chuột thì nét kết thúc đúng chỗ con trỏ. 0 = tắt.',
  'Brush size: [ ] or right-drag sideways on the photo · softness: Shift+[ ] or Shift+right-drag':
    'Cỡ cọ: [ ] hoặc chuột phải kéo ngang trên ảnh · độ mềm: Shift+[ ] hoặc Shift+chuột phải kéo',
  'Brush size smaller / larger; with Shift: softer / harder': 'Cọ nhỏ / to hơn; giữ Shift: mềm / cứng hơn',
  'Works while a brush is on the photo. Right-drag sideways on the photo does the same with the mouse (Shift: softness). Softness applies to the Design brushes; the Retouch local brush has size only.':
    'Dùng được khi đang cầm cọ trên ảnh. Chuột phải kéo ngang trên ảnh làm y như vậy bằng chuột (giữ Shift: độ mềm). Độ mềm áp cho cọ tab Thiết kế; cọ tô cục bộ Retouch chỉ có cỡ.',
  /* ── TAY-A18 (26/09) — engine kẹp thanh Bóp mặt: một dòng gọn dưới đúng thanh (`lib/kepBopMat.ts`). */
  'Requested {yeuCau} · applied {apDung}': 'Yêu cầu {yeuCau} · áp dụng {apDung}',
  'Left: requested {yeuCau} · applied {apDung}': 'Trái: yêu cầu {yeuCau} · áp dụng {apDung}',
  'Right: requested {yeuCau} · applied {apDung}': 'Phải: yêu cầu {yeuCau} · áp dụng {apDung}',
  'Kept {giu}% of the reshape strength so the image does not fold.': 'Giữ {giu}% biên độ bóp mặt để ảnh không bị gấp nếp.',
  'Reshape is off in this frame: any amount of it would fold the image.': 'Khung này không bóp mặt: mức nào cũng làm ảnh gấp nếp.',
  'Kept {giu}% of the head turn so the face does not fold.': 'Giữ {giu}% góc xoay đầu để mặt không bị gấp nếp.',
  /* ── TAY-A24 (26/09) — «Thay vùng tô», ca xoá vật: preset điền câu lệnh thấy được, sửa được (AiPanel). */
  'Remove object: suggest a prompt': 'Xoá vật: gợi ý câu lệnh',
  'Writes an editable description of the background into the prompt — nothing is sent that is not in this box.':
    'Điền vào ô câu lệnh một câu tả phần nền, sửa được — không gửi gì ngoài chữ trong ô này.',
  /* ── R1 (26/09) — nâng công thức không chuyển được makeup riêng từng mặt sang đúng người ⇒ ảnh KHÔNG nâng (`upgradePipeline`). */
  'Not upgraded: a face with its own makeup is not among the 4 faces the new processing keeps.':
    'Chưa nâng cấp: một khuôn mặt có trang điểm riêng không nằm trong 4 khuôn mặt mà cách xử lý mới giữ lại.',
  'Not upgraded: a face with its own makeup could not be matched safely in the new processing.':
    'Chưa nâng cấp: không ghép chắc chắn được khuôn mặt có trang điểm riêng sang cách xử lý mới.',
  'Not upgraded: could not check which face has its own makeup. Try again.':
    'Chưa nâng cấp: chưa kiểm được khuôn mặt nào có trang điểm riêng. Thử lại.',
  '{n} photos not upgraded: faces with their own makeup could not be carried over safely.':
    '{n} ảnh chưa nâng cấp: không chuyển an toàn được khuôn mặt có trang điểm riêng.',
};
