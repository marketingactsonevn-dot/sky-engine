#!/usr/bin/env bash
# Đặt hai binary tĩnh ffmpeg/ffprobe (arm64) vào app/src-tauri/binaries/ để Tauri đóng gói kèm
# (bundle.externalBin). Xem app/src-tauri/binaries/README.md. Chạy từ gốc repo hoặc từ app/.
#
# ⚠️ CẬP NHẬT 31/08/2026 — binary chuẩn nay là bản GPL v3 ĐẦY ĐỦ, KHÔNG còn là bản LGPL.
# Script này chỉ CHÉP KHI THIẾU (có sẵn thì báo «đã có» và không đụng), nên nó KHÔNG thể
# hạ cấp bản đang cài. Nhưng nếu thư mục trống thì nguồn chép ở dưới là bản CŨ của
# App Live Engine — thiếu libx264/libx265/vidstab/libass/zimg VÀ thiếu cả libmp3lame.
# Muốn dựng đúng bản đang dùng: bash app/src-tauri/binaries/build-ffmpeg-day-du-macos.sh --cai
# (≈ 2 phút trên máy 18 nhân; đọc README.md §4 cùng thư mục trước khi chạy).
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
DEST="$HERE/src-tauri/binaries"
SRC="${FFMPEG_SIDECAR_SRC:-$HERE/../../App Live Engine/ai-live-studio-v3.4/src-tauri/binaries}"
mkdir -p "$DEST"
ok=1
for name in ffmpeg-aarch64-apple-darwin ffprobe-aarch64-apple-darwin; do
  if [ -f "$DEST/$name" ]; then
    echo "✓ đã có $name"
    continue
  fi
  if [ -f "$SRC/$name" ]; then
    cp "$SRC/$name" "$DEST/$name" && chmod +x "$DEST/$name" && echo "✓ chép $name từ $SRC"
    echo "  ⚠ Bản của App Live Engine THIẾU NHIỀU so với bản app đang dùng (bản đầy đủ 31/08):"
    echo "    · libmp3lame  → workspace Download «chỉ âm thanh → mp3» sẽ gãy"
    echo "    · libx264/libx265 → đường lùi nén bằng CPU và CRF thật sẽ gãy"
    echo "    · vidstab / libass / libzimg → chống rung, phụ đề nung, zscale đều không có"
    echo "    Dựng bản ĐÚNG bằng: bash $DEST/build-ffmpeg-day-du-macos.sh --cai"
    echo "    (README.md §4 cùng thư mục — nhớ nghĩa vụ GPL v3 trước khi phát hành)."
  else
    echo "✗ thiếu $name — không tìm thấy ở $SRC"; ok=0
  fi
done
if [ "$ok" = 0 ]; then
  echo "  Dựng lại từ nguồn: bash $DEST/build-ffmpeg-day-du-macos.sh --cai (xem README.md §4 cùng thư mục),"
  echo "  hoặc đặt biến FFMPEG_SIDECAR_SRC trỏ tới thư mục có sẵn hai binary tĩnh arm64."
  exit 1
fi
"$DEST/ffmpeg-aarch64-apple-darwin" -version | head -1
