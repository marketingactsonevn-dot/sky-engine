#!/usr/bin/env bash
# Dựng `whisper-cli` TĨNH cho macOS arm64 — bộ nghe-ra-chữ của mũi F11 (phụ đề tự động).
# Viết theo khuôn build-ffmpeg-day-du-macos.sh cùng thư mục. Chạy được độc lập, nhưng đường
# thường là để `app/dong-goi-whisper.sh` gọi.
#
# VÌ SAO PHẢI TỰ DỰNG, KHÔNG TẢI BẢN CÓ SẴN:
#   · Release chính thức của whisper.cpp KHÔNG có bản macOS arm64 dạng binary rời — chỉ có
#     xcframework (cho Xcode), Ubuntu và Windows.
#   · `brew install whisper-cpp` cho một binary liên kết dylib trong /opt/homebrew — đúng thứ mà
#     chốt `otool -L` của repo cấm, và là thứ làm bản cài chết trên máy Mac của khách.
#
# ⚠️ `-DGGML_METAL_EMBED_LIBRARY=ON` LÀ CỜ SỐNG-CHẾT, ĐỪNG BỎ:
#   thiếu nó, ggml đi tìm file shader `ggml-metal.metal` NGAY CẠNH BINARY lúc chạy. Máy dev có
#   file ấy trong cây build nên thấy mọi thứ bình thường; trong `.app` đã ký thì không có, và
#   Metal IM LẶNG rơi về CPU (chậm 3–5 lần) hoặc gãy hẳn. Đúng kiểu bẫy `deno` mà workspace
#   Download đã dính một lần. Gate `check:whisper:bundle` canh chính chuyện này.
#
# Giấy phép whisper.cpp + ggml: MIT — sạch, không ràng buộc như GPL của ffmpeg đầy đủ.
set -euo pipefail

TAG="${WHISPER_TAG:-v1.9.3}"
HERE="$(cd "$(dirname "$0")" && pwd)"
OUT="$HERE/whisper-cli-aarch64-apple-darwin"
# Cây nguồn dựng NGOÀI repo: nó ~500 MB sau khi build, không có việc gì trong git ignore cả.
WORK="${WHISPER_WORK:-$HOME/.cache/sky-engine/whisper.cpp}"

echo "▸ whisper.cpp $TAG → $OUT"

if [ ! -d "$WORK/.git" ]; then
  echo "… clone whisper.cpp $TAG (nông, 1 commit)"
  mkdir -p "$(dirname "$WORK")"
  git clone --depth 1 --branch "$TAG" https://github.com/ggml-org/whisper.cpp.git "$WORK"
else
  echo "✓ đã có cây nguồn $WORK"
  git -C "$WORK" fetch --depth 1 origin "refs/tags/$TAG:refs/tags/$TAG" 2>/dev/null || true
  git -C "$WORK" checkout -q "$TAG"
fi

cd "$WORK"
# BUILD_SHARED_LIBS=OFF: một binary tự chứa, không .dylib đi kèm — bất biến của binaries/README.md
# «cài lên máy Mac khác không cần Homebrew».
cmake -B build \
  -DCMAKE_BUILD_TYPE=Release \
  -DCMAKE_OSX_DEPLOYMENT_TARGET=11.0 \
  -DGGML_METAL=ON \
  -DGGML_METAL_EMBED_LIBRARY=ON \
  -DBUILD_SHARED_LIBS=OFF \
  -DWHISPER_BUILD_TESTS=OFF \
  -DWHISPER_BUILD_SERVER=OFF \
  -DWHISPER_BUILD_EXAMPLES=ON >/dev/null
cmake --build build --config Release -j "$(sysctl -n hw.ncpu)" --target whisper-cli

BIN="$WORK/build/bin/whisper-cli"
[ -x "$BIN" ] || { echo "✗ không thấy $BIN"; exit 1; }

# Chốt 1 — KHÔNG dylib Homebrew. Cùng luật với hai binary ffmpeg.
if [ "$(otool -L "$BIN" | grep -c "/opt/homebrew\|/usr/local/lib" || true)" -gt 0 ]; then
  echo "✗ binary liên kết dylib ngoài hệ thống:"; otool -L "$BIN"; exit 1
fi
# Chốt 2 — shader Metal có NHÚNG thật không. Đây là chốt quan trọng nhất của script này:
# nó bắt đúng cái lỗi mà máy dev không bao giờ nhìn thấy.
# DẤU VẾT LÀ CHUỖI `kernel void kernel_add` — một dòng mã nguồn shader Metal, chỉ có mặt khi
# nguồn .metal được NHÚNG NGUYÊN VĂN vào binary. ĐO THẬT 31/08 trên hai bản dựng cạnh nhau:
#     -DGGML_METAL_EMBED_LIBRARY=ON   → 1 lần  (binary 3 331 464 byte)
#     -DGGML_METAL_EMBED_LIBRARY=OFF  → 0 lần  (binary 2 662 056 byte, và cmake nhả thêm
#                                               ggml-metal.metal ra CẠNH binary — đúng cái file
#                                               sẽ biến mất khi vào .app đã ký)
# ⚠️ ĐỪNG dùng `metal_stdlib` (ON=5 / OFF=2 — có ở cả hai, chỉ khác số lượng) và đừng dùng tên hàm
# C như `ggml_backend_metal_init`: mấy tên ấy là mã C của backend, có ở CẢ HAI bản.
#
# 📌 LƯU Ý: `GGML_METAL_EMBED_LIBRARY` ở whisper.cpp v1.9.3 KHÔNG phải cờ
# phải-nhớ-bật — ggml/CMakeLists.txt:241 khai `option(... ${GGML_METAL})`, tức MẶC ĐỊNH BẬT khi
# Metal bật. Bản dựng «quên cờ» vẫn nhúng. Chốt này vẫn phải có: nó canh ngày mà ggml đổi mặc
# định, hoặc ai đó thêm =OFF, và nó là thứ duy nhất bắt được lỗi mà máy dev không bao giờ thấy.
if [ "$(strings -a "$BIN" | grep -c "kernel void kernel_add" || true)" -eq 0 ]; then
  echo "✗ không thấy mã nguồn shader Metal nhúng trong binary — GGML_METAL_EMBED_LIBRARY bị tắt?"
  exit 1
fi

cp "$BIN" "$OUT"
chmod +x "$OUT"
# Ký ad-hoc như hai binary ffmpeg: chép file xong là chữ ký cũ hỏng, macOS 15+ từ chối chạy.
codesign -f -s - "$OUT" >/dev/null 2>&1 || true
echo "✓ $OUT"
"$OUT" --help >/dev/null 2>&1 || true
shasum -a 256 "$OUT"
