/**
 * CHÉP MỘT FILE TÀI NGUYÊN CỦA MẪU DỰNG (logo, nhạc nền, intro) — argv cho cửa `run_cut` SẴN CÓ.
 *
 * Gói mẫu (xuất/nhập, `core/mauDung.ts` mục «GÓI MẪU») phải mang file thiết kế theo. App không có lệnh
 * IPC chép file tuỳ ý, và không mở thêm một cái chỉ cho việc này: `run_cut` đã chạy FFmpeg đi kèm, tự tạo
 * thư mục cha của đích (`ensure_output_parent`), báo lỗi bằng câu của FFmpeg, huỷ được bằng `cancel_cut`.
 *
 * SAO CHÉP LUỒNG (`-c copy`), không mã hoá lại:
 *   · ảnh tĩnh (PNG/JPEG/…): gói ảnh đi nguyên khối ⇒ file đích TRÙNG TỪNG BYTE (gate đo);
 *   · nhạc/video: luồng trùng từng gói (gate đo bằng `streamhash`), vỏ file được ghi lại (metadata
 *     vỏ có thể khác byte) — mẫu chỉ đọc luồng, nên đủ.
 * Chỉ lấy luồng hình và tiếng (`0:v?`, `0:a?`): luồng dữ liệu kiểu `mebx`/`tmcd` của máy quay không phải
 * thứ mẫu dùng, và vài vỏ đích từ chối chúng.
 *
 * ẢNH ĐI QUA `image2` VỚI ĐƯỜNG NGUYÊN VĂN (25/09, B-T5). `image2` đọc `%d`/`%03d` trong ĐƯỜNG như khuôn
 * dãy số, ở cả hai đầu (đo trên sidecar 8.1.2):
 *   · vào: `logo%03d.png` nằm cạnh `logo000.png` ⇒ FFmpeg chép `logo000.png` — sai file, thoát 0;
 *   · ra: thư mục (Boss chọn, hoặc tên thư mục dữ liệu) chứa `%03d` ⇒ FFmpeg ghi vào `…000/…` không có
 *     thật ⇒ thoát 254, gói hỏng.
 * `-f image2 -pattern_type none` (vào) và `-f image2 -update 1` (ra) bắt nó dùng đường NGUYÊN VĂN. Chỉ cho
 * đuôi mà `image2` đọc làm MỘT gói nguyên file (không giải mã) — ảnh ra vẫn trùng từng byte. GIF đi đường
 * cũ: nó có demuxer/muxer riêng không đọc khuôn `%`. Nhạc/video KHÔNG được mang `-pattern_type`: demuxer
 * khác từ chối tuỳ chọn lạ (`Option pattern_type not found`, thoát 8).
 *
 * `-xerror` ĐI KÈM nhánh ảnh (soát lane 25/09): `image2 -pattern_type none` chỉ mở file LÚC ĐỌC GÓI, không
 * lúc mở đầu vào — ảnh không đọc được (quyền 000, mất giữa chừng) thì FFmpeg in «Error during demuxing:
 * Permission denied» rồi THOÁT 0, không ghi gì (đo trên sidecar 8.1.2; argv cũ thoát 243). Rust vẫn bắt
 * «không có file ra», nhưng lý do thật mất và câu báo trỏ nhầm sang đích. Có `-xerror` ⇒ thoát khác 0 với
 * đúng câu của FFmpeg; ảnh đọc được thì không đổi gì (gate đo trùng từng byte).
 */
const DUOI_ANH_IMAGE2 = /\.(png|jpe?g|bmp|tiff?|webp)$/i;

export function argvChepTaiNguyen(tu: string, toi: string): string[] {
  const anh = DUOI_ANH_IMAGE2.test(tu) && DUOI_ANH_IMAGE2.test(toi);
  return [
    '-hide_banner', '-nostdin', '-y',
    ...(anh ? ['-xerror', '-f', 'image2', '-pattern_type', 'none'] : []),
    '-i', tu, '-map', '0:v?', '-map', '0:a?', '-c', 'copy', '-map_metadata', '0',
    ...(anh ? ['-f', 'image2', '-update', '1'] : []),
    toi,
  ];
}
