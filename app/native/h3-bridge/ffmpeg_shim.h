/* SHIM FFMPEG CỦA BRIDGE — vì sao nó tồn tại (mũi H3, 28/08, ca của Đại ca).
 *
 * ĐO ĐƯỢC: một lượt 1344×768 · 124 frame · Draft chạy 1189,5 giây rồi CHẾT ở giây cuối cùng:
 *
 *   1189.38  progress {"phase":"FFmpeg","completed":0,"total":124}
 *   1189.39  stderr   Unrecognized option 'preset'.
 *   1189.39  stderr   Error splitting the argument list: Option not found
 *   1189.50  error    H3_GENERATE_FAILED "cannot stream generated A/V to FFmpeg: Broken pipe"
 *
 * NGUYÊN NHÂN GỐC: h3-metal (h3_ffmpeg.c ở pin 8974cc0, dòng 535 và 675) ĐÓNG CỨNG argv
 *   -c:v libx264 -preset fast -crf 18
 * còn ffmpeg SKY đóng gói được build KHÔNG có libx264 — và không thể có: libx264 là GPL, bản
 * sidecar của SKY cố ý dừng ở `--enable-version3` (xem configuration của
 * `ffmpeg -version`: có videotoolbox/audiotoolbox/mp3lame, KHÔNG có gpl/libx264). ffmpeg gặp
 * `-preset` của một encoder nó không có thì chết ngay khi đọc argv, h3 ghi vào ống đã đứt, và
 * bridge xoá file dở → «Nothing was saved» sau 20 phút. Đây là lỗi TẤT ĐỊNH: MỌI lượt generate
 * trên bản cài đều chết đúng chỗ này, bất kể prompt/khổ/preset.
 *
 * VÌ SAO KHÔNG SỬA BẰNG CÁCH KHÁC:
 *   · Đổi ffmpeg sang bản có libx264 = kéo GPL vào bản phát hành — một quyết định giấy phép,
 *     không phải một quyết định kỹ thuật của mũi này (bài học «giấy phép là ràng buộc kỹ thuật»).
 *   · Vá h3.c trong cache là vá một thứ dựng lại từ pin — lần `dong-goi-h3.sh` sau là mất.
 *   · Bỏ outputPath để h3 khỏi gọi ffmpeg thì h3 không trả PCM ra ngoài (h3_result không mang
 *     waveform) — video sẽ CÂM. H3 là model sinh ẢNH LẪN TIẾNG; câm là hỏng nửa sản phẩm.
 *
 * CÁCH SỬA: bridge là binary ĐA-CỬA (multi-call, khuôn busybox). Rust trỏ H3_FFMPEG vào CHÍNH
 * bridge và đưa đường ffmpeg thật qua SKY_H3_FFMPEG_REAL. h3 spawn «ffmpeg» → thật ra spawn
 * bridge → bridge viết lại argv cho encoder có thật rồi `execv` ffmpeg thật. execv giữ NGUYÊN
 * pid và MỌI file descriptor (h3 truyền hai ống qua `pipe:0` và `pipe:N` rồi `waitpid` đúng pid
 * đó) — một tiến trình con trung gian sẽ làm hỏng cả hai điều.
 */
#ifndef SKY_H3_FFMPEG_SHIM_H
#define SKY_H3_FFMPEG_SHIM_H

/* Encoder thay thế + chất lượng. h264_videotoolbox có mặt trong MỌI bản ffmpeg SKY đóng gói
 * (`--enable-videotoolbox`) và đẻ ra H.264/yuv420p mà QuickTime, WebView, Premiere đều mở.
 * `-crf` là cờ của x264; videotoolbox dùng thang `-q:v` 1…100 (cao hơn = đẹp hơn), 65 là mức
 * tương đương thị giác với crf 18 cho nội dung sinh ra từ model (không có grain phim). */
#define SKY_H3_VENC_THAY_THE "h264_videotoolbox"
#define SKY_H3_VQ_THAY_THE "65"

/* Tên hai biến môi trường của hợp đồng đa-cửa — Rust (minimax.rs) là nơi duy nhất đặt chúng. */
#define SKY_H3_ENV_FFMPEG_REAL "SKY_H3_FFMPEG_REAL"
#define SKY_H3_ENV_FFMPEG_X264 "SKY_H3_FFMPEG_X264"

/* Lượt chạy này có phải một cú gọi «ffmpeg» đội lốt không: có SKY_H3_FFMPEG_REAL và có tham số.
 * Bridge thật luôn được Rust chạy KHÔNG tham số, nên hai điều kiện này không bao giờ đụng nhau. */
int sky_h3_ffmpeg_shim_can_chay(int argc, char **argv);

/* Viết lại argv cho encoder có thật. THUẦN + test được (không đụng process nào):
 *   -c:v libx264   →  -c:v <SKY_H3_VENC_THAY_THE>
 *   -preset <x>    →  bỏ hẳn (cờ riêng của x264)
 *   -crf <x>       →  -q:v <SKY_H3_VQ_THAY_THE>
 * Mọi token khác giữ NGUYÊN VỊ TRÍ — kể cả `-c:a aac`, `pipe:N`, đường file.
 * `ra` phải chứa được argc + 1 con trỏ (bản viết lại không bao giờ dài hơn bản gốc + NULL).
 * Trả số token đã đổi (0 = argv không đụng gì tới x264, tức không cần shim). */
int sky_h3_ffmpeg_viet_lai(int argc, char **argv, char **ra, int *ra_len);

/* Chạy chế độ shim: viết lại (nếu ffmpeg thật KHÔNG có libx264) rồi execv ffmpeg thật.
 * KHÔNG trả về khi thành công. Trả mã thoát để main dùng khi execv hỏng. */
int sky_h3_ffmpeg_shim_chay(int argc, char **argv);

#endif /* SKY_H3_FFMPEG_SHIM_H */
