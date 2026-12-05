# Bản cài SKY Engine hiện tại

[SKY Engine 1.4.dmg](../releases/SKY%20Engine%201.4.dmg) · Apple Silicon · ký ad-hoc · build sạch từ commit `6f9e6e1` ngày 06/12/2026 · phát hành tại [GitHub Releases](https://github.com/marketingactsonevn-dot/sky-engine/releases/tag/v1.4.0).

| Phiên bản | Build | Kích thước | SHA-256 |
|---|---|---|---|
| 1.4.0 · seq 4010400 | `6f9e6e1 2026-12-06T02:57` | 1.017.023.287 byte | `0922f08a6c91582a7629fffa301e7ef234b7d2e9ea5232eb1b925c0a6639dbf0` |

Đã xác minh trên bản đóng gói `1.4.0`:
- `check:bundle`: đủ 7 sidecar (`yt-dlp` + plugin `no-impersonate`, `deno`, `ffmpeg` có `libmp3lame`, `ffprobe`, `whisper-cli` + VAD Silero, `sd-cli` Metal, `llama-server` đúng lock + patch + không đọc `config.ini`), 319 LUT `.cube`, 0 file trọng số model, `engine/` trong `.app` khớp từng byte với mã nguồn + `.venv`, `LSMinimumSystemVersion` `13.3`.
- Máy kiểm DMG (§5): `codesign -v --deep --strict` xanh, `CDHash` (`bf68af66d8344796eafd70b7f5df630a6b222513`) trùng sân build, `0` `__pycache__`/`.pyc`, `VERSION = 1.4.0`, `PIPELINE_VERSION_CURRENT = 8`, `SHA-256` khớp `releases/updates.json`, kênh cập nhật trỏ `https://github.com/marketingactsonevn-dot/sky-engine/releases/latest/download/updates.json` (`cargo test vongdoi` xanh).
- Bố cục DMG Terminal Branding: `kiem-bocuc-dmg.py` xanh (`0` lỗi — `iconSize = 80`, `textSize = 11`, nền `.background/nen.png`, 4 tọa độ khớp `make-dmg.sh`, `.DS_Store` trong DMG trùng byte bản mẫu repo) và đã kiểm mắt trực tiếp qua cửa sổ Finder thật.
- Tối ưu & vá lỗi engine kèm theo: giữ nguyên highlight vượt `1.0` ở `defringe.apply`, cắt đỉnh RAM và tăng tốc 3× ở `vignette.apply` (24 MP: 489 ms → 162 ms, 2.47 GB → 552 MB), giảm đỉnh RAM −57% ở `noise.reduce` (2.02 GB → 865 MB), cache luma theo dải ở `localadj`, qua `111/111` pytest.
- Chưa chạy nghiệm thu giao diện thủ công 3 workspace trên bản `1.4.0` mới (phần mở app kiểm tay dành cho lượt duyệt sau cài).
