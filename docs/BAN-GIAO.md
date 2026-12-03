# Bản cài SKY Engine hiện tại

[SKY Engine 1.3.dmg](../releases/SKY%20Engine%201.3.dmg) · Apple Silicon · ký ad-hoc · build nội bộ từ source đang chỉnh ngày 02/12/2026.

| Phiên bản | Build | Kích thước | SHA-256 |
|---|---|---|---|
| 1.3.0 · seq 4010300 | `9d62305+ 2026-12-02T06:32` | 1.017.435.365 byte | `df033a8daa3bf52a9762a706e04a26fffb952946b1223bff67ad65503cfd298a` |

Đã xác minh checksum DMG, chữ ký app và mở trực tiếp từ volume chỉ đọc. Ba workspace đã được chọn qua thanh điều hướng trên cửa sổ app.

| Workspace | Thao tác đã kiểm trên bản đóng gói |
|---|---|
| Fast Cut | Xem B-roll và chuyển cảnh. Xuất clip 4 giây ở tốc độ 2×, đo được 2 giây hình và 2 giây tiếng. |
| Retouch | Kiểm tra thao tác cọ trên ảnh crop. Preview đổi khi tăng phơi sáng và engine đóng gói xuất PNG 384 × 256. |
| Download | Tải clip mẫu qua HTTP nội bộ thành MP3, tải lại thành MP4. Đã đọc lại hai file bằng ffprobe và kiểm tra lịch sử. |
