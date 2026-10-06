#!/usr/bin/env bash
# Full verification of the MiniMax h3-metal engine install.
#
# Run BY HAND after `bash dong-goi-h3.sh` finishes: re-checks every h3-metal build product and prints
# exactly 6 PASS lines. Any failing line exits ≠ 0 at that line.
#
# VÌ SAO KHÔNG ĐĂNG KÝ THÀNH check:* trong package.json: check-tatca.mjs tự gom MỌI gate lá
# check:*, mà script này phụ thuộc cache build NGOÀI repo (~/Library/Caches/SKYEngine) — máy
# chưa từng chạy dong-goi-h3.sh (máy mới, CI tương lai) sẽ đỏ oan cả check:tatca. Nó cùng hạng
# với check:download:live/check:bundle (miễn trừ vì lý do vật lý): chạy tay khi cần chứng minh
# engine, không nằm trong vòng gate thường trực. The standing gate for the engine build is
# check:minimax:h3-preflight (offline, <1s).
set -euo pipefail
HERE="$(cd "$(dirname "$0")/../.." && pwd)"   # -> app/
SRC="$HOME/Library/Caches/SKYEngine/h3-metal/src"
PIN="$(tr -d '[:space:]' < "$HERE/vendor/h3-metal/PINNED_COMMIT.txt")"

# 1. Build artifacts tồn tại + đúng commit ghim.
test -x "$SRC/h3" || { echo "✗ thiếu $SRC/h3 — chạy: bash dong-goi-h3.sh" >&2; exit 1; }
test -s "$SRC/libh3.a" || { echo "✗ thiếu libh3.a" >&2; exit 1; }
test -s "$SRC/h3.h" || { echo "✗ thiếu h3.h" >&2; exit 1; }
HEAD_SHA="$(git -C "$SRC" rev-parse HEAD)"
[ "$HEAD_SHA" = "$PIN" ] || { echo "✗ cache đứng ở $HEAD_SHA, khác pin $PIN — chạy lại dong-goi-h3.sh" >&2; exit 1; }
echo "PASS H3_BUILD"

# 2. Binary phải là Mach-O arm64 thật — không chấp nhận x86_64 chạy qua Rosetta.
file "$SRC/h3" | grep -q "arm64" || { echo "✗ h3 không phải arm64: $(file "$SRC/h3")" >&2; exit 1; }
echo "PASS H3_BINARY_ARM64"

# 3. CLI khởi động được KHÔNG cần model weights (--help thoát 0).
"$SRC/h3" --help >/dev/null 2>&1 || { echo "✗ h3 --help thoát ≠ 0" >&2; exit 1; }
echo "PASS H3_HELP"

# 4. Upstream tests không cần model: `make test` thoát 0. Các dòng `skip:` (thiếu weights/
#    fixture) are valid — the detailed report is vendor/h3-metal/BUILD-VERIFICATION.txt.
#    Log qua mktemp chứ không nướng cứng /tmp — luật check:windows về đường dẫn Unix.
LOG_TEST="$(mktemp -t sky-h3-verify-test)"
make -C "$SRC" test >"$LOG_TEST" 2>&1 \
  || { echo "✗ make test thoát ≠ 0 — xem $LOG_TEST" >&2; exit 1; }
grep -q "^ok:" "$LOG_TEST" \
  || { echo "✗ make test không in dòng ok: nào — xem $LOG_TEST" >&2; exit 1; }
echo "PASS H3_TESTS_NO_MODEL"

# 5. BUILD-INFO.txt phải có đủ 4 trường bắt buộc và số byte phải KHỚP file thật trên đĩa —
#    hồ sơ lệch thực tế là hồ sơ chết.
INFO="$HERE/vendor/h3-metal/BUILD-INFO.txt"
test -s "$INFO" || { echo "✗ thiếu $INFO" >&2; exit 1; }
for TRUONG in H3_COMMIT H3_BINARY_BYTES LIBH3_BYTES ARCH; do
  grep -q "^${TRUONG}=" "$INFO" || { echo "✗ BUILD-INFO.txt thiếu trường $TRUONG" >&2; exit 1; }
done
[ "$(grep '^H3_COMMIT=' "$INFO" | cut -d= -f2)" = "$PIN" ] \
  || { echo "✗ H3_COMMIT trong BUILD-INFO.txt khác pin" >&2; exit 1; }
[ "$(grep '^H3_BINARY_BYTES=' "$INFO" | cut -d= -f2)" = "$(stat -f%z "$SRC/h3")" ] \
  || { echo "✗ H3_BINARY_BYTES lệch file thật — cập nhật BUILD-INFO.txt" >&2; exit 1; }
[ "$(grep '^LIBH3_BYTES=' "$INFO" | cut -d= -f2)" = "$(stat -f%z "$SRC/libh3.a")" ] \
  || { echo "✗ LIBH3_BYTES lệch file thật — cập nhật BUILD-INFO.txt" >&2; exit 1; }
echo "PASS H3_BUILD_INFO"

echo "H3_ENGINE_INSTALL_VERIFY_PASS"
