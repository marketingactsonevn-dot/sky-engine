# SKY Engine

Ứng dụng desktop mã nguồn mở xử lý media cục bộ cho macOS Apple Silicon bằng React, Tauri/Rust và Python 3.12.

- **Trang tải chính thức (GitHub Pages):** https://marketingactsonevn-dot.github.io/sky-engine/
- **Bản cài macOS & lịch sử phát hành:** https://github.com/marketingactsonevn-dot/sky-engine/releases/latest

| Workspace | Điểm vào | Chức năng |
|---|---|---|
| Fast Cut | [workspace](app/src/cut/workspace.ts) | `cut/core` quản lý thời gian, clip và lớp. `cut/components` hiển thị timeline/player. `cut/engine` dựng lệnh FFmpeg và gọi bộ phân tích ảnh, nhịp, mặt nạ. `cut/services` lưu dự án và điều phối xuất. |
| Retouch | [editor](app/src/retouch/RetouchWorkspace.tsx) | `retouch/` nối import, viewer, công cụ AI và export. `src/store` quản lý thư viện ảnh/undo. `src/retouch/preview/usePreviewScheduler.ts` điều phối preview. `engine/retouch` xử lý pixel. |
| Download | [workspace](app/src/download/workspace.ts) | `download/core` đọc URL, `download/store` quản lý hàng chờ/retry, `download/services` lưu lịch sử và thiết lập. `download/engine` tạo lệnh, `src-tauri/src/download.rs` chạy yt-dlp. |
| Dùng chung | [vỏ app](app/src/App.tsx) | `src/shell` quản lý điều hướng, bảng lệnh và kết nối cài đặt. `components/ui` chứa điều khiển, Bố cục riêng nằm trong `workbench.css` của từng workspace. Download chuyển file sang Fast Cut qua `lib/moTrongFastCut.ts`. |

## Sửa và kiểm tra

Trong `app/`, ví dụ sửa hàng chờ thì chạy `npm run verify -- download queue`. Với đường dẫn tệp, dùng `npm run verify -- --file src/download/engine/ytdlpArgs.ts`. Bỏ tên chức năng để xem các lựa chọn của một workspace. Nếu tệp chưa đăng ký, công cụ tìm các bài test import trực tiếp. Chế độ tra cứu liệt kê ứng viên rồi dừng để người sửa chọn theo hành vi. Danh mục từng workspace nằm trong `app/scripts/{cut,retouch,download,shell}/checks.mjs`.

Chọn phép kiểm ở tầng gây lỗi. Với Rust, chạy `cargo test <tên>` tại `app/src-tauri` và xem số test khớp. Với Python, chạy test của module bằng `engine/.venv/bin/python -m pytest engine/tests/<tệp>`. Dùng `npm run typecheck` khi đổi kiểu TypeScript. Nếu kết quả phụ thuộc bố cục, thiết bị hoặc gói cài, thử ở đúng môi trường đó.

## Chạy app

Tại `app/`, cài bằng `npm ci`, chạy `npm run desktop` cho Tauri hoặc `npm run dev` cho web. Trên checkout mới, từ gốc repo dùng `bash app/dong-goi-ytdlp.sh` để khôi phục công cụ tải. Thiết lập engine ảnh bằng `python3.12 engine/bootstrap.py`, sau đó `engine/.venv/bin/python -m pip install -r engine/requirements-lock.txt`.

Giữ dữ liệu cá nhân, model, preset và thay đổi đang làm. Các phép đo native nặng chạy tuần tự qua `app/scripts/tukiem/nang.sh`. [Tra cứu chuyên sâu](docs/DOC-TRUOC.md) · [Đóng gói macOS](docs/PHAT-HANH.md)
