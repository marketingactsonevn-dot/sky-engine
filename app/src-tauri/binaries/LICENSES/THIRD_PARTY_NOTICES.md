# Third-party notices

---

## ⛳ CẬP NHẬT 31/08/2026 — SIDECAR ffmpeg NAY LÀ **GPL v3**, KHÔNG CÒN LGPL

**Mọi câu «No GPL … no libx264» ở phần dưới file này KHÔNG còn đúng** với hai binary đang nằm
trong `app/src-tauri/binaries/`. Giữ lại làm hồ sơ lịch sử của bản 15/08 và 17/08.

Bản đang đóng gói dựng ngày **31/08/2026** bằng
`app/src-tauri/binaries/build-ffmpeg-day-du-macos.sh`, nguồn + sha256 ghim ở
`app/src-tauri/binaries/ffmpeg-daydu.lock.json`.

### Giấy phép kết quả: **GPL-3.0-or-later**

Vì sao lên GPL v3: `x264`, `x265`, `vid.stab` đều **GPL-2.0-or-later** ⇒ bắt buộc `--enable-gpl`;
cộng OpenSSL (Apache-2.0, đã `--enable-version3`) ⇒ hợp lại thành **GPL v3**.

### Thư viện liên kết TĨNH vào sidecar

| Thư viện | Phiên bản | Giấy phép | Văn bản |
|---|---|---|---|
| FFmpeg | 8.1.2 | GPL-3.0-or-later (cấu hình này) | `GPL-3.0.txt`, `FFmpeg-LICENSE.md` |
| x264 | ảnh chụp nhánh `stable` 31/08/2026 | GPL-2.0-or-later | `x264-GPL-2.0.txt` |
| x265 | 4.1 | GPL-2.0-or-later | `x265-GPL-2.0.txt` |
| vid.stab | 1.1.1 | GPL-2.0-or-later | `vid.stab-GPL-2.0.txt` |
| libass | 0.17.3 | ISC | `libass-ISC.txt` |
| FriBidi | 1.0.16 | LGPL-2.1-or-later | `FriBidi-LGPL-2.1.txt` |
| zimg | 3.0.5 | WTFPL | `zimg-WTFPL.txt` |
| LAME | 3.100 | LGPL-2.0-or-later | `LAME-LGPL-2.0.txt` |
| FreeType | 2.13.3 | FTL | `FreeType-LICENSE.txt` |
| HarfBuzz | 10.1.0 | MIT | `HarfBuzz-MIT.txt` |
| OpenSSL | 3.3.2 | Apache-2.0 | `OpenSSL-Apache-2.0.txt` |

### Nghĩa vụ khi PHÁT HÀNH — ba việc, chưa việc nào làm xong

1. **Chào mã nguồn.** Phải đưa được cho người dùng cuối mã nguồn FFmpeg + toàn bộ thư viện GPL
   **và công thức dựng** (`build-ffmpeg-day-du-macos.sh` + `ffmpeg-daydu.lock.json`). Cách nhẹ
   nhất: kèm hai file ấy trong DMG và ghi một dòng URL tải nguồn.
2. **Giữ ffmpeg ở dạng TIẾN TRÌNH RIÊNG.** App gọi sidecar qua dòng lệnh (`src/cut.rs::find_binary`).
   Đây chính là lý do mã đóng của app **không** bị GPL lây. **Tuyệt đối không** liên kết ffmpeg
   thành thư viện vào app.
3. **Trang «giấy phép» trong app** phải nêu GPL v3 và trỏ tới thư mục này. *Chưa kiểm — việc còn nợ.*

> Boss đã **duyệt** dùng bản GPL vì **không phát hành thương mại, chỉ chạy trên máy mình**.
> Ba việc trên là chuyện của ngày ĐEM CHO NGƯỜI KHÁC, ghi sẵn ở đây để lúc ấy khỏi phải tìm lại.

---

AI Live Studio bundles or depends on the following third-party software.

## Runtime dependencies (npm)

React, React DOM, React Router, Zustand, Motion, Lucide React, Tailwind CSS,
clsx, tailwind-merge, @google/genai, Vite, Tauri API/CLI and plugins — each
under its own license (MIT/Apache-2.0; see the packages' LICENSE files in
`node_modules/` or their repositories).

## FFmpeg 8.1.2 — BUNDLED in the macOS desktop build (LGPL v2.1+)

The macOS app bundles ffmpeg/ffprobe built from official source
(https://ffmpeg.org/releases/ffmpeg-8.1.2.tar.xz) with an LGPL-only
configuration — see `scripts/ffmpeg-sidecars.lock.json` for exact source
checksums and configure flags, and `scripts/build-ffmpeg-sidecar-macos.sh`
for the reproducible build. License text: `LICENSES/FFmpeg-LGPL-2.1.txt`.
No GPL or nonfree components; no libx264 (H.264 via Apple VideoToolbox);
TLS via Apple SecureTransport. Statically linked third-party libraries:
- FreeType 2.13.3 — FTL license (`LICENSES/FreeType-LICENSE.txt`)
- HarfBuzz 10.1.0 — MIT ("Old MIT") license (`LICENSES/HarfBuzz-MIT.txt`)

## FFmpeg for other targets (NOT yet bundled)

The v4 desktop broadcaster will bundle FFmpeg and ffprobe as Tauri sidecars.
Before shipping any build that includes FFmpeg:

1. Use a documented LGPL build (avoid GPL components unless the distribution
   decision has been explicitly reviewed).
2. Add `LICENSES/FFmpeg-LGPL.txt` with the exact license text.
3. Document the build source and configuration here.
4. Include these notices in the installer.

Development-only: local probing may use the developer's own FFmpeg install
(e.g. Homebrew). Those binaries are NEVER copied into release bundles — the
prepare script explicitly refuses them. Production sidecars must come from the
pinned, checksum-verified sources in `scripts/ffmpeg-sidecars.lock.json`.

Reference: https://ffmpeg.org/legal.html

## Fonts

Syne and JetBrains Mono are loaded from Google Fonts under the SIL Open Font
License. Offline usage falls back to system fonts; bundling the font files
locally is planned for the desktop build.

## OpenSSL 3.3.2 — Apache License 2.0
Statically linked into the FFmpeg sidecar for TLS/RTMPS (replaces Apple
SecureTransport, which stalls on Facebook Live ingest — verified 2026-07-23).
Apache-2.0 requires the FFmpeg sidecar to be distributed under LGPL v3
(--enable-version3). Still no GPL, no nonfree, no libx264.
Full text: OpenSSL-Apache-2.0.txt
