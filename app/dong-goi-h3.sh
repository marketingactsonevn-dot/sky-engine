#!/usr/bin/env bash
# Fetch + ghim + build engine `h3-metal` (repo antirez/h3.c) cho workspace MiniMax — viết theo
# khuôn dong-goi-ytdlp.sh/dong-goi-ffmpeg.sh. Chạy từ gốc repo hoặc từ app/.
#
# VÌ SAO KHÔNG BUILD TỪ main: release SKY phải tái lập được. Commit ghim nằm ở
# app/vendor/h3-metal/PINNED_COMMIT.txt — muốn nâng engine thì đổi file đó CÓ CHỦ ĐÍCH rồi chạy
# lại gate MiniMax + benchmark (SPEC §4), không phải vô tình ăn main mới mỗi lần đóng gói.
#
# VÌ SAO SOURCE NẰM NGOÀI REPO (~/Library/Caches/SKYEngine/h3-metal/src): source upstream là đồ
# tái tạo được từ pin — vendor cả cây C vào repo chỉ phình git sử; cache thì xoá lúc nào cũng
# dựng lại được bằng đúng script này. Trong repo chỉ giữ PIN + LICENSE + biên bản build.
#
# TUYỆT ĐỐI KHÔNG TẢI MODEL: script này chỉ đụng source code C (<1 MB). Model weights MiniMax H3
# (144–288 GB) thuộc Plan 04, tải qua Model Manager, KHÔNG BAO GIỜ qua script đóng gói engine.
#
# Cách dùng:
#   bash dong-goi-h3.sh --fetch-only   # chỉ clone/fetch/checkout pin + chép LICENSE (Task 2)
#   bash dong-goi-h3.sh                # như trên, rồi make clean + make -j8 all (Task 3)
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"

REPO_URL="https://github.com/antirez/h3.c"
PIN_FILE="$HERE/vendor/h3-metal/PINNED_COMMIT.txt"
CACHE_SRC="$HOME/Library/Caches/SKYEngine/h3-metal/src"

# Pin đọc từ file — một nguồn sự thật, không chép SHA cứng vào script để hai chỗ khỏi lệch nhau.
PIN="$(tr -d '[:space:]' < "$PIN_FILE")"
if ! printf '%s' "$PIN" | grep -qE '^[0-9a-f]{40}$'; then
  echo "✗ PINNED_COMMIT.txt không phải SHA 40 hex: '$PIN'" >&2
  exit 1
fi

# ── 1. Clone nếu chưa có ─────────────────────────────────────────────────────
if [ ! -d "$CACHE_SRC/.git" ]; then
  echo "… clone $REPO_URL vào $CACHE_SRC"
  mkdir -p "$(dirname "$CACHE_SRC")"
  git clone "$REPO_URL" "$CACHE_SRC"
else
  echo "✓ đã có clone tại $CACHE_SRC"
fi

# ── 2. Fetch origin ──────────────────────────────────────────────────────────
# Fetch mỗi lần chạy: pin có thể trỏ tới commit mới hơn bản clone cũ trên máy — thiếu fetch là
# checkout gãy với lỗi "unknown revision" khó hiểu.
git -C "$CACHE_SRC" fetch origin

# ── 3. Checkout detached đúng pin ────────────────────────────────────────────
# Detached HEAD là CHỦ ĐÍCH: cache này không phải chỗ phát triển, không cần branch — chỉ cần
# đứng đúng một commit đã duyệt.
git -C "$CACHE_SRC" checkout --detach "$PIN"

# ── 4. Chứng minh HEAD đúng pin ──────────────────────────────────────────────
# Không tin bước 3 tự nó — bắt HEAD tự khai rồi so chuỗi. Lệch là fail, không có "chắc là đúng".
HEAD_SHA="$(git -C "$CACHE_SRC" rev-parse HEAD)"
if [ "$HEAD_SHA" != "$PIN" ]; then
  echo "✗ FAIL H3_PIN — HEAD=$HEAD_SHA khác pin=$PIN" >&2
  exit 1
fi
echo "PASS H3_PIN $PIN"

# ── 5. Chép LICENSE upstream vào vendor ──────────────────────────────────────
# h3-metal là MIT (SPEC §15) — notice phải sống trong repo SKY để lúc đóng gói .app có sẵn mà
# bundle, không phụ thuộc cache còn hay mất.
LICENSE_SRC=""
for TEN in LICENSE LICENSE.md LICENSE.txt COPYING; do
  if [ -f "$CACHE_SRC/$TEN" ]; then LICENSE_SRC="$CACHE_SRC/$TEN"; break; fi
done
if [ -z "$LICENSE_SRC" ]; then
  echo "✗ FAIL H3_LICENSE — không tìm thấy file LICENSE trong source upstream tại pin $PIN" >&2
  exit 1
fi
cp "$LICENSE_SRC" "$HERE/vendor/h3-metal/LICENSE"
echo "PASS H3_LICENSE"

if [ "${1:-}" = "--fetch-only" ]; then
  exit 0
fi

# ── 6. Build: h3 (CLI) + libh3.a (static lib) + h3.h ─────────────────────────
# `make clean` trước để không ăn object cũ của lần build khác flag/khác commit. -j8 theo Plan 02.
echo "… make clean + make -j8 all (clang + Metal/MPSGraph/Accelerate)"
make -C "$CACHE_SRC" clean
make -C "$CACHE_SRC" -j8 all

# Chứng minh sản phẩm CHẠY chứ không chỉ tồn tại (lệ của mọi dong-goi-*.sh trong repo này).
test -x "$CACHE_SRC/h3"
test -s "$CACHE_SRC/libh3.a"
test -s "$CACHE_SRC/h3.h"
file "$CACHE_SRC/h3" | grep -q arm64
# h3 in help ra stderr — chặn cả hai luồng, chỉ lấy mã thoát làm bằng chứng "chạy được".
"$CACHE_SRC/h3" --help >/dev/null 2>&1
echo "PASS H3_BUILD"
echo "  h3:      $(stat -f%z "$CACHE_SRC/h3") byte"
echo "  libh3.a: $(stat -f%z "$CACHE_SRC/libh3.a") byte"

# ── 7. Build sky-h3-bridge + stage sidecar/resources (Plan 05 Task 3/7) ──────
# Bridge RELINK libh3.a của cache — «reuse, do not duplicate»: không clone thêm bản h3 nào.
# Sidecar theo ĐÚNG lệ ffmpeg/yt-dlp: src-tauri/binaries/<tên>-<triple>, tauri.conf.json
# externalBin lo phần còn lại. Tài nguyên runtime duy nhất h3 cần lúc chạy là h3_shaders.metal
# (h3_gpu.m mở bằng đường TƯƠNG ĐỐI theo CWD — bridge được Rust spawn với CWD = thư mục này).
echo "… build sky-h3-bridge (link libh3.a từ cache pin)"
make -C "$HERE/native/h3-bridge" clean
make -C "$HERE/native/h3-bridge" H3_SRC="$CACHE_SRC"
BRIDGE="$HERE/native/h3-bridge/sky-h3-bridge"
test -x "$BRIDGE"
file "$BRIDGE" | grep -q arm64

# Bằng chứng chạy được + đúng vòng đời không-model: ready → shutdown, thoát 0.
printf '{"v":1,"id":"smoke","cmd":"shutdown"}\n' | "$BRIDGE" 2>/dev/null | head -1 | grep -q '"type":"ready"'
echo "PASS H3_BRIDGE_BUILD"

TRIPLE="aarch64-apple-darwin"
# XOÁ TRƯỚC KHI CHÉP + KÝ LẠI (bẫy bắt được 28/08, mũi H3). `cp` đè lên một binary đã từng chạy
# thì inode giữ nguyên, chữ ký mã đã cache của inode ấy không còn khớp nội dung mới, và macOS
# GIẾT tiến trình ngay khi exec — «Killed: 9», mã thoát 137, không một dòng lỗi nào giải thích.
# Triệu chứng ở tầng trên: mọi lượt generate chết tức thì sau khi vừa đóng gói lại engine.
rm -f "$HERE/src-tauri/binaries/sky-h3-bridge-$TRIPLE"
cp "$BRIDGE" "$HERE/src-tauri/binaries/sky-h3-bridge-$TRIPLE"
codesign -f -s - "$HERE/src-tauri/binaries/sky-h3-bridge-$TRIPLE"
mkdir -p "$HERE/src-tauri/resources/h3"
cp "$CACHE_SRC/h3_shaders.metal" "$HERE/src-tauri/resources/h3/h3_shaders.metal"
cp "$HERE/vendor/h3-metal/LICENSE" "$HERE/src-tauri/resources/h3/LICENSE"

# Ghi commit pin vào metadata build của bridge (Plan 05 Task 1 Step 3) — không ước lượng size,
# ba dòng dưới là NGUỒN SỰ THẬT kích thước engine MiniMax (Task 7 Step 3, spec §6).
BRIDGE_BYTES="$(stat -f%z "$HERE/src-tauri/binaries/sky-h3-bridge-$TRIPLE")"
RES_BYTES="$(stat -f%z "$HERE/src-tauri/resources/h3/h3_shaders.metal")"
{
  echo "H3_COMMIT=$PIN"
  echo "BRIDGE_BYTES=$BRIDGE_BYTES"
  echo "SHADERS_BYTES=$RES_BYTES"
  echo "BUILT_AT=$(date -u +%Y-%m-%dT%H:%M:%SZ)"
} > "$HERE/vendor/h3-metal/BRIDGE-BUILD-INFO.txt"
echo "H3 bridge: $BRIDGE_BYTES"
echo "H3 runtime resources: $RES_BYTES"
echo "Total MiniMax engine bundle: $((BRIDGE_BYTES + RES_BYTES))"
