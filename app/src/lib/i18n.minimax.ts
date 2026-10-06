/**
 * MẢNH TỪ ĐIỂN VI — VÙNG «MINIMAX» (HM-AI-01).
 *
 * Cùng luật với `i18n.download.ts` / `i18n.shell.ts`: khoá là CHÍNH CÂU TIẾNG ANH trên màn; mỗi
 * khoá một dòng, thụt đúng HAI khoảng trắng (`check:i18n` đọc khoá bằng regex đầu dòng); `{ten}`
 * giữ nguyên ở cả hai bản; không gọi `t()` ở đây. Khoá cũ của MiniMax vẫn ở `i18n.ts` (literal
 * gốc) — mảnh này chỉ nhận khoá SINH SAU khi mảnh ra đời, và khoá trong mảnh THẮNG khoá cùng tên (nhưng
 * `check:i18n:vacham` cấm cùng một khoá có hai nhà: muốn đổi chữ một khoá cũ thì XOÁ dòng cũ).
 *
 * THÊM MẢNH LÀ CHẠM BA CHỖ CÙNG LƯỢT: import + spread trong `i18n.ts`, và danh sách vật lúc chạy
 * ở `scripts/retouch/tudien-luc-chay.ts`. Quên chỗ thứ ba thì `check:i18n:vacham` đỏ (phép «mọi
 * file từ điển trong src/lib đều có mặt trong bàn đo lúc chạy»).
 */

export const VI_MANH_MINIMAX: Record<string, string> = {
  /* ── «Tiếp cảnh từ khung cuối» trên sân khấu đã xong (PreviewPanel, HM-AI-01) ────────────── */
  'Continue scene': 'Tiếp cảnh',
  'Set up the next scene: this video’s real last frame becomes the start frame (F2V), with the same prompt, seed, quality, size and length. Nothing runs until you press Generate.':
    'Dựng cảnh kế: khung cuối thật của video này thành khung đầu (F2V), giữ nguyên prompt, seed, chất lượng, kích thước và độ dài. Chưa chạy gì cho tới khi bạn bấm TẠO VIDEO.',
  'This video has no saved run to continue from.': 'Video này không có lượt chạy đã lưu để tiếp cảnh.',
  'Could not read the last frame of this video — try again, or pick a start frame by hand.':
    'Không đọc được khung cuối của video này — thử lại, hoặc tự chọn khung đầu.',
  /* Mục «Tiếp cảnh» trong menu «…» của thẻ Thư viện/Lịch sử (LibraryPanel, 26/09) — mờ khi đang sinh. */
  'A video is being generated — continue the scene after it finishes.':
    'Đang tạo một video — tiếp cảnh sau khi lượt ấy xong.',

  /* ── Nháp theo tab: file trong nháp cất đã mất khi quay lại tab (CreateAction, 26/09) ──────── */
  'No longer on disk, removed from the draft: {names}': 'Không còn trên đĩa, đã gỡ khỏi bản nháp: {names}',

  /* ── Hàng chờ nhiều lượt, chạy qua đêm (HangChoPanel + nút cạnh TẠO VIDEO, HM-AI-16) ─────── */
  'Add to queue': 'Thêm vào hàng chờ',
  'Added to the queue — {n} waiting.': 'Đã thêm vào hàng chờ — {n} mục đang chờ.',
  'Add this prompt to the queue — runs one after another, even overnight.':
    'Thêm prompt này vào hàng chờ — chạy lần lượt từng video, chạy được qua đêm.',
  'The queue runs in the desktop app.': 'Hàng chờ chỉ chạy trên bản cài.',
  'The queue is empty — add prompts with the button next to Generate, then start the queue.':
    'Hàng chờ trống — thêm prompt bằng nút cạnh TẠO VIDEO, rồi bấm Chạy hàng chờ.',
  '{cho} waiting · {chay} running · {xong} done · {hong} not finished':
    '{cho} đang chờ · {chay} đang chạy · {xong} xong · {hong} không xong',
  'Start the queue': 'Chạy hàng chờ',
  'Pause the queue': 'Tạm dừng hàng chờ',
  'Open the full queue': 'Mở trọn hàng chờ',
  'Queued runs, in order': 'Các lượt đang xếp hàng, theo thứ tự',
  'Runs one after another; a failed run is marked and the queue moves on.':
    'Chạy lần lượt từng mục; mục nào hỏng thì được đánh dấu và hàng đi tiếp.',
  'Running now': 'Đang chạy',
  'Run failed': 'Hỏng',
  'Interrupted run': 'Gián đoạn',
  'continues from #{n}': 'nối từ #{n}',
  'Add the current prompt as the next scene — it starts from this scene’s real last frame.':
    'Thêm prompt đang soạn làm cảnh kế — cảnh ấy bắt đầu từ khung cuối thật của cảnh này.',
  'Cancel this run': 'Huỷ lượt này',
  'Remove from queue': 'Bỏ khỏi hàng chờ',
  'Every item has finished.': 'Mọi mục đã chạy xong.',
  'The app was closed during this run — the partial video was not kept.':
    'App đã tắt giữa lượt này — video dở không được giữ.',
  'This run ended without a result.': 'Lượt này kết thúc mà không có kết quả.',
  'The scene it continues from did not finish — nothing to continue from.':
    'Cảnh trước nó không xong — không có khung cuối để nối.',
  'The scene it continues from is no longer in the queue.': 'Cảnh trước nó không còn trong hàng chờ.',
  'Could not read the last frame of the scene it continues from.': 'Không đọc được khung cuối của cảnh trước nó.',
  'The queue is full — remove finished items first.': 'Hàng chờ đã đầy — bỏ bớt các mục đã xong trước.',
  'A continued scene must keep the size of the scene before it.': 'Cảnh nối phải giữ đúng khổ của cảnh trước nó.',
  'Other scenes continue from this one — remove them first.': 'Còn cảnh khác nối từ cảnh này — bỏ chúng trước.',
  'Cancel this run first, then remove it.': 'Huỷ lượt này trước rồi mới bỏ khỏi hàng.',

  /* ── Tab Phóng to: bộ phóng AI Real-ESRGAN compact bên cạnh Lanczos (UpscalePanel, HM-AI-30) ── */
  'AI upscaling (Real-ESRGAN compact) rebuilds detail frame by frame. Each frame is processed on its own, so fine texture can flicker between frames, and it is much slower than Lanczos.':
    'Phóng to bằng AI (Real-ESRGAN compact) dựng lại chi tiết từng khung. Mỗi khung được xử lý riêng nên kết cấu mịn có thể nhấp nháy giữa các khung, và chậm hơn Lanczos rất nhiều.',
  'Enlarge with': 'Phóng bằng',
  'Lanczos — not AI': 'Lanczos — không phải AI',
  'AI — Real-ESRGAN': 'AI — Real-ESRGAN',
  'Checking the AI upscaler…': 'Đang kiểm bộ phóng to AI…',
  'The app engine was not found — reinstall the app to use the AI upscaler.':
    'Không tìm thấy engine của app — cài lại app để dùng bộ phóng to AI.',
  'Needs {file} (about 5 MB) — download it in Config Hub › Retouch › Real-ESRGAN.':
    'Cần {file} (khoảng 5 MB) — tải trong Trung tâm cấu hình › Retouch › Real-ESRGAN.',
  'Enlarged with AI (Real-ESRGAN compact).': 'Phóng to bằng AI (Real-ESRGAN compact).',

  /* ── Chất lượng: giới hạn của Draft ở F2V (TAY-A9 I3, GenerateControls) ── */
  'Fewer steps: the F2V subject can drift from the start frame.':
    'Ít bước: chủ thể F2V có thể trôi khỏi khung đầu.',
};
