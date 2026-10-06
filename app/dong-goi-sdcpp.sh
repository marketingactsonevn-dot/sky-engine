#!/usr/bin/env bash
# Fetch + ghim + build `sd-cli` (repo leejet/stable-diffusion.cpp, MIT) BẢN METAL cho tab AI.
# Modelled on dong-goi-h3.sh, the other `dong-goi-*.sh` script that BUILDS FROM A PINNED SOURCE.
#
# VÌ SAO KHÔNG BUILD TỪ master: release SKY phải tái lập được. Commit ghim nằm ở
# app/vendor/sdcpp/PINNED_COMMIT.txt — muốn nâng engine thì đổi file đó CÓ CHỦ ĐÍCH rồi chạy lại
# check:sdcpp:bundle, không phải vô tình ăn master mới mỗi lần đóng gói.
#
# VÌ SAO SOURCE NẰM NGOÀI REPO (~/Library/Caches/SKYEngine/sdcpp/src): source upstream là đồ tái
# tạo được từ pin — vendor cả cây C++ + ggml vào repo chỉ phình git sử; cache thì xoá lúc nào
# cũng dựng lại được bằng đúng script này. Trong repo chỉ giữ PIN + LICENSE + biên bản build.
#
# ⛔ NEVER DOWNLOAD MODELS HERE: this script only touches source code (<100 MB). The FLUX.2-klein-4B
# weights (6.97 GB) live in /Users/Shared/AI_LIBRARY/SKY_Engine/SDCPP, as MiniMax's do. Weights NEVER
# go into the .app: a signed .app is READ-ONLY, so a download there cannot resume and every install
# would fetch them again (`docs/BAY-NATIVE.md` §K12 and §L-3).
#
# ⛔ VÌ SAO CÓ BƯỚC 9 — CỔNG METAL (bước dong-goi-h3.sh KHÔNG có):
#   Bản phát hành sẵn cho Mac (sd-master-*-bin-Darwin-macOS-*-arm64.zip, 49,9 MB) được dựng bằng
#   kịch bản KHÔNG bật cờ Metal. Ai tải thẳng file ấy bỏ vào cho nhanh thì tab AI chạy bằng CPU,
#   và TRIỆU CHỨNG CHỈ LÀ «CHẬM QUÁ» — không một dòng lỗi đỏ nào, không ai truy ra nguyên nhân.
#   Nên phải soi CHÍNH BINARY, đúng nếp repo đã soi chuỗi `configuration` của ffmpeg để bắt
#   `--enable-gpl` và soi `kernel void kernel_add` của whisper-cli để bắt shader nhúng.
#
# Cách dùng:
#   bash dong-goi-sdcpp.sh --fetch-only   # chỉ clone/fetch/checkout pin + chép LICENSE
#   bash dong-goi-sdcpp.sh                # như trên, rồi cmake -DSD_METAL=ON + build + stage
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"

REPO_URL="https://github.com/leejet/stable-diffusion.cpp"
PIN_FILE="$HERE/vendor/sdcpp/PINNED_COMMIT.txt"
CACHE_SRC="$HOME/Library/Caches/SKYEngine/sdcpp/src"
TRIPLE="aarch64-apple-darwin"

# Pin đọc từ file — một nguồn sự thật, không chép SHA cứng vào script để hai chỗ khỏi lệch nhau.
PIN="$(tr -d '[:space:]' < "$PIN_FILE")"
if ! printf '%s' "$PIN" | grep -qE '^[0-9a-f]{40}$'; then
  echo "✗ PINNED_COMMIT.txt không phải SHA 40 hex: '$PIN'" >&2
  exit 1
fi

# ── 1. Clone nếu chưa có ─────────────────────────────────────────────────────
# --recursive vì ggml là submodule; thiếu nó là cmake gãy ở bước configure với lỗi
# "add_subdirectory ggml không có CMakeLists.txt" — khó hiểu hơn hẳn nguyên nhân thật.
if [ ! -d "$CACHE_SRC/.git" ]; then
  echo "… clone $REPO_URL vào $CACHE_SRC"
  mkdir -p "$(dirname "$CACHE_SRC")"
  git clone --recursive "$REPO_URL" "$CACHE_SRC"
else
  echo "✓ đã có clone tại $CACHE_SRC"
fi

# ── 2. Fetch origin ──────────────────────────────────────────────────────────
# Fetch mỗi lần chạy: pin có thể trỏ tới commit mới hơn bản clone cũ trên máy — thiếu fetch là
# checkout gãy với lỗi "unknown revision" khó hiểu.
git -C "$CACHE_SRC" fetch origin

# ── 3. Checkout detached đúng pin ────────────────────────────────────────────
# Detached HEAD là CHỦ ĐÍCH: cache này không phải chỗ phát triển, không cần branch — chỉ cần
# đứng đúng một commit đã duyệt. Submodule phải đi theo, không thì ggml lệch bản.
git -C "$CACHE_SRC" checkout --detach "$PIN"
git -C "$CACHE_SRC" submodule update --init --recursive

# ── 4. Chứng minh HEAD đúng pin ──────────────────────────────────────────────
# Không tin bước 3 tự nó — bắt HEAD tự khai rồi so chuỗi. Lệch là fail, không có "chắc là đúng".
HEAD_SHA="$(git -C "$CACHE_SRC" rev-parse HEAD)"
if [ "$HEAD_SHA" != "$PIN" ]; then
  echo "✗ FAIL SDCPP_PIN — HEAD=$HEAD_SHA khác pin=$PIN" >&2
  exit 1
fi
echo "PASS SDCPP_PIN $PIN"

# ── 5. Chép LICENSE upstream vào vendor ──────────────────────────────────────
# stable-diffusion.cpp là MIT — notice phải sống trong repo SKY để lúc đóng gói .app có sẵn mà
# bundle, không phụ thuộc cache còn hay mất.
LICENSE_SRC=""
for TEN in LICENSE LICENSE.md LICENSE.txt COPYING; do
  if [ -f "$CACHE_SRC/$TEN" ]; then LICENSE_SRC="$CACHE_SRC/$TEN"; break; fi
done
if [ -z "$LICENSE_SRC" ]; then
  echo "✗ FAIL SDCPP_LICENSE — không tìm thấy file LICENSE trong source upstream tại pin $PIN" >&2
  exit 1
fi
# Check the content, not just the file name: a file named LICENSE that carries a non-commercial
# licence puts the notice in the right place and the app on the wrong side of it — wedding photos
# are paid work.
grep -q "MIT License" "$LICENSE_SRC" || {
  echo "✗ FAIL SDCPP_LICENSE — LICENSE upstream không phải MIT: $(head -1 "$LICENSE_SRC")" >&2
  exit 1
}
cp "$LICENSE_SRC" "$HERE/vendor/sdcpp/LICENSE"
mkdir -p "$HERE/src-tauri/resources/sdcpp"
cp "$LICENSE_SRC" "$HERE/src-tauri/resources/sdcpp/LICENSE"
echo "PASS SDCPP_LICENSE"

if [ "${1:-}" = "--fetch-only" ]; then
  exit 0
fi

# ── 6. Build: cmake -DSD_METAL=ON ────────────────────────────────────────────
# SD_METAL=ON bật GGML_METAL (CMakeLists.txt:111-113 của upstream tại pin này).
# GGML_METAL_EMBED_LIBRARY=ON khai TƯỜNG MINH dù nó mặc định theo GGML_METAL: không nhúng thì
# ggml đi tìm file `ggml-metal.metal` CẠNH binary lúc chạy — máy dev có file ấy trong cây build
# nên thấy mọi thứ đúng, còn trong .app đã ký thì không có, và Metal IM LẶNG rơi về CPU. Đây
# đúng cái bẫy check-whisper-bundle.mjs đã đo thật hôm 31/08.
# SD_SERVER_BUILD_FRONTEND=OFF: the app never uses sd-server, so skip its web bundle.
# Build sạch từ đầu để không ăn object cũ của lần build khác cờ / khác commit.
echo "… cmake -DSD_METAL=ON + build Release"
rm -rf "$CACHE_SRC/build"
mkdir -p "$CACHE_SRC/build"
cmake -S "$CACHE_SRC" -B "$CACHE_SRC/build" \
  -DCMAKE_BUILD_TYPE=Release \
  -DSD_METAL=ON \
  -DGGML_METAL_EMBED_LIBRARY=ON \
  -DSD_BUILD_SHARED_LIBS=OFF \
  -DSD_SERVER_BUILD_FRONTEND=OFF
cmake --build "$CACHE_SRC/build" --config Release -j "$(sysctl -n hw.ncpu)"

# ── 7. Chứng minh sản phẩm CHẠY chứ không chỉ tồn tại ────────────────────────
# (lệ của mọi dong-goi-*.sh trong repo này)
BUILT=""
for UNGVIEN in "$CACHE_SRC/build/bin/sd" "$CACHE_SRC/build/bin/sd-cli" "$CACHE_SRC/build/bin/Release/sd"; do
  if [ -x "$UNGVIEN" ]; then BUILT="$UNGVIEN"; break; fi
done
if [ -z "$BUILT" ]; then
  echo "✗ FAIL SDCPP_BUILD — không thấy binary CLI trong $CACHE_SRC/build/bin" >&2
  ls -la "$CACHE_SRC/build/bin" >&2 || true
  exit 1
fi
test -x "$BUILT"
SO_ARM="$(file "$BUILT" | grep -c arm64 || true)"
test "$SO_ARM" -ge 1
"$BUILT" --help >/dev/null 2>&1
echo "PASS SDCPP_BUILD"

# ── 8. rm -f TRƯỚC KHI cp, rồi codesign ──────────────────────────────────────
# ⚠️ BẪY ĐÃ BẮT ĐƯỢC MỘT LẦN (28/08, mũi H3). `cp` đè lên một binary đã từng chạy thì inode giữ
# nguyên, chữ ký mã đã cache của inode ấy không còn khớp nội dung mới, và macOS GIẾT tiến trình
# ngay khi exec — «Killed: 9», mã thoát 137, KHÔNG MỘT DÒNG LỖI NÀO giải thích.
OUT="$HERE/src-tauri/binaries/sd-cli-$TRIPLE"
rm -f "$OUT"
cp "$BUILT" "$OUT"
codesign -f -s - "$OUT"

# ── 9. ⛔ CỔNG METAL — bước riêng của engine này ─────────────────────────────
# BA LỚP, vì `strings` một mình không đủ: một binary CPU vẫn có thể mang chuỗi "metal" trong một
# đường dẫn header nào đó. Lớp (a) đòi dấu vết CỤ THỂ của backend + shader NHÚNG; lớp (b) đòi
# Metal.framework trong `otool -L` — thứ một bản CPU KHÔNG BAO GIỜ có; lớp (c) bắt chính binary
# tự khai bằng đầu ra của nó, ghi vào biên bản build.
#
# ⚠️ ĐẾM BẰNG `grep -c`, KHÔNG DÙNG `grep -q` — bẫy đã bắt được ngay lượt chạy đầu (31/08).
# Với `set -o pipefail`, `strings -a` trên một binary 58 MB nối vào `grep -q` là: grep thoát ngay
# khi thấy dòng khớp ĐẦU TIÊN, đầu kia của ống đóng, `strings` ăn SIGPIPE và chết với mã ≠ 0 ⇒
# pipefail cho cả pipeline là THẤT BẠI, và cổng Metal báo «binary KHÔNG có Metal» trên đúng một
# binary CÓ Metal. Đây là kiểu đỏ oan tệ nhất: nó bảo người ta đi dựng lại thứ đã đúng.
# `grep -c` đọc HẾT đầu vào nên không có SIGPIPE; nó trả mã 1 khi đếm được 0, nên `|| true`.
SO_METAL="$(strings -a "$OUT" | grep -c "ggml_backend_metal_init" || true)"
if [ "$SO_METAL" -lt 1 ]; then
  echo "✗ FAIL SDCPP_METAL — binary KHÔNG có backend Metal (đây là bản CPU). Dựng lại với -DSD_METAL=ON" >&2
  exit 1
fi
# shader phải NHÚNG, không đi tìm ggml-metal.metal cạnh file lúc chạy (trong .app ký thì không có)
SO_SHADER="$(strings -a "$OUT" | grep -c "kernel void kernel_add" || true)"
if [ "$SO_SHADER" -lt 1 ]; then
  echo "✗ FAIL SDCPP_METAL — shader Metal KHÔNG nhúng. Dựng lại với -DGGML_METAL_EMBED_LIBRARY=ON" >&2
  exit 1
fi
# lớp thứ ba, thứ `strings` không giả được: bản CPU KHÔNG liên kết Metal.framework
SO_FW="$(otool -L "$OUT" | grep -c "Metal.framework" || true)"
if [ "$SO_FW" -lt 1 ]; then
  echo "✗ FAIL SDCPP_METAL — otool -L không thấy Metal.framework ⇒ đây là bản CPU" >&2
  exit 1
fi
# không được liên kết dylib Homebrew: binary sẽ chết trên máy Mac không có Homebrew
SO_BREW="$(otool -L "$OUT" | tail -n +2 | grep -cE '/opt/homebrew|/usr/local/lib' || true)"
if [ "$SO_BREW" -gt 0 ]; then
  echo "✗ FAIL SDCPP_METAL — liên kết dylib Homebrew:" >&2
  otool -L "$OUT" >&2
  exit 1
fi
# (b) tự khai bằng chính đầu ra của nó — ghi vào biên bản build, không tin strings một mình
"$OUT" --help > "$HERE/vendor/sdcpp/HELP-SNAPSHOT.txt" 2>&1 || true
echo "PASS SDCPP_METAL"

# ── 10. Biên bản build ───────────────────────────────────────────────────────
# SỐ BYTE DO CHÍNH SCRIPT IN RA, không ước lượng — luật §N-bis-2 của docs/BAY-NATIVE.md.
CLI_BYTES="$(stat -f%z "$OUT")"
{
  echo "SDCPP_COMMIT=$PIN"
  echo "CLI_BYTES=$CLI_BYTES"
  echo "BUILT_AT=$(date -u +%Y-%m-%dT%H:%M:%SZ)"
  echo "CMAKE_FLAGS=-DSD_METAL=ON -DGGML_METAL_EMBED_LIBRARY=ON -DSD_BUILD_SHARED_LIBS=OFF -DSD_SERVER_BUILD_FRONTEND=OFF"
} > "$HERE/vendor/sdcpp/BUILD-INFO.txt"
echo "sd-cli: $CLI_BYTES byte"
echo "⚠️  Trọng số KHÔNG nằm trong .app — tải riêng về /Users/Shared/AI_LIBRARY/SKY_Engine/SDCPP"
