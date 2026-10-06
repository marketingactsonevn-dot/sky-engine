#!/usr/bin/env bash
# Dựng lại sidecar ffmpeg/ffprobe CÓ libmp3lame — đúng công thức ghim trong
# binaries/ffmpeg-sidecars.lock.json (LGPL v3, không GPL, không nonfree; LAME là LGPL nên hợp lệ).
# Chạy trong /tmp vì đường dẫn repo có dấu cách (autotools kỵ).
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO="$(cd "$SCRIPT_DIR/../.." && pwd)"
LOCK="$REPO/src-tauri/binaries/ffmpeg-sidecars.lock.json"
WORK="/tmp/sky-ffmpeg-lame"
PREFIX="$WORK/prefix"
JOBS="$(sysctl -n hw.ncpu)"
TARGET="aarch64-apple-darwin"

# LAME 3.100 — bản cuối, sha256 chuẩn của tarball sourceforge (ghim tay ở đây, sẽ chép vào lock).
LAME_URL="https://downloads.sourceforge.net/project/lame/lame/3.100/lame-3.100.tar.gz"
LAME_SHA="ddfe36cab873794038ae2c1210557ad34857a4b6bdc515785d1da9e175b1da1e"

if ! command -v cmake >/dev/null; then
  echo "✗ thiếu cmake. Hãy cài bằng tay rồi chạy lại; script không tự ý đổi môi trường máy."
  exit 1
fi

mkdir -p "$WORK" && cd "$WORK"

get() { python3 -c "import json;d=json.load(open('$LOCK'));print(d['sources']['$1']['$2'])"; }
fetch() {
  local url sha file
  url="$(get "$1" url)"; sha="$(get "$1" sha256)"; file="${url##*/}"
  [ -f "$file" ] || curl -fsSLo "$file" "$url"
  echo "$sha  $file" | shasum -a 256 -c -
  tar xf "$file"
}

echo "== nguồn ghim =="
fetch ffmpeg; fetch freetype; fetch harfbuzz; fetch openssl
[ -f lame-3.100.tar.gz ] || curl -fsSLo lame-3.100.tar.gz "$LAME_URL"
echo "$LAME_SHA  lame-3.100.tar.gz" | shasum -a 256 -c -
tar xf lame-3.100.tar.gz

FF_DIR="$(get ffmpeg dir)"; FT_DIR="$(get freetype dir)"; HB_DIR="$(get harfbuzz dir)"; SSL_DIR="$(get openssl dir)"

echo "== openssl =="
( cd "$SSL_DIR" && ./Configure darwin64-arm64-cc no-shared no-tests no-docs \
    --prefix="$PREFIX" --libdir=lib >/dev/null \
  && make -j"$JOBS" >/dev/null 2>&1 && make install_sw >/dev/null )

echo "== freetype =="
( cd "$FT_DIR" && ./configure --prefix="$PREFIX" --disable-shared --enable-static \
    --with-harfbuzz=no --with-png=no --with-brotli=no --with-bzip2=no >/dev/null \
  && make -j"$JOBS" >/dev/null && make install >/dev/null )

echo "== harfbuzz =="
( cd "$HB_DIR" && cmake -B build -DCMAKE_BUILD_TYPE=Release -DBUILD_SHARED_LIBS=OFF \
    -DHB_HAVE_FREETYPE=ON -DHB_BUILD_SUBSET=OFF \
    -DCMAKE_PREFIX_PATH="$PREFIX" -DCMAKE_INSTALL_PREFIX="$PREFIX" >/dev/null \
  && cmake --build build -j"$JOBS" >/dev/null && cmake --install build >/dev/null )

echo "== lame (MỚI — bộ mã hoá MP3, LGPL) =="
( cd lame-3.100 && ./configure --prefix="$PREFIX" --disable-shared --enable-static \
    --disable-frontend --disable-decoder >/dev/null \
  && make -j"$JOBS" >/dev/null && make install >/dev/null )

echo "== ffmpeg (LGPL static + libmp3lame) =="
( cd "$FF_DIR" && PKG_CONFIG_PATH="$PREFIX/lib/pkgconfig" ./configure --prefix="$PREFIX" \
    --disable-shared --enable-static --disable-doc --disable-debug --disable-ffplay \
    --enable-videotoolbox --enable-audiotoolbox --enable-openssl --enable-version3 \
    --enable-libfreetype --enable-libharfbuzz \
    --enable-libmp3lame \
    --extra-cflags="-I$PREFIX/include" --extra-ldflags="-L$PREFIX/lib" \
    --pkg-config-flags=--static | grep -E "^License" \
  && make -j"$JOBS" >/dev/null )

echo "== kiểm năng lực =="
FF="$FF_DIR/ffmpeg"; FP="$FF_DIR/ffprobe"
"$FF" -version | head -1
"$FF" -hide_banner -encoders | grep -E "libmp3lame|h264_videotoolbox|aac_at"
"$FF" -hide_banner -protocols | grep -E "^\s+rtmps?$" | sort -u
for f in drawtext overlay scale crop colorkey chromakey; do "$FF" -hide_banner -filters | grep -q " $f " || { echo "MISSING FILTER: $f"; exit 1; }; done
for m in tee matroska mp3; do "$FF" -hide_banner -muxers | grep -q " $m " || { echo "MISSING MUXER: $m"; exit 1; }; done
if otool -L "$FF" | grep -q "/opt/homebrew\|/usr/local"; then echo "FORBIDDEN dynamic dep"; otool -L "$FF"; exit 1; fi

echo "== smoke: mã hoá một mp3 thật =="
"$FF" -hide_banner -loglevel error -f lavfi -i "sine=frequency=440:duration=1" -c:a libmp3lame -q:a 0 "$WORK/smoke.mp3"
ls -la "$WORK/smoke.mp3"

echo "== cài vào repo =="
strip "$FF" "$FP" || true
rm -f "$REPO/src-tauri/binaries/ffmpeg-$TARGET" "$REPO/src-tauri/binaries/ffprobe-$TARGET"
cp "$FF" "$REPO/src-tauri/binaries/ffmpeg-$TARGET"
cp "$FP" "$REPO/src-tauri/binaries/ffprobe-$TARGET"
chmod +x "$REPO/src-tauri/binaries/ffmpeg-$TARGET" "$REPO/src-tauri/binaries/ffprobe-$TARGET"
codesign -f -s - "$REPO/src-tauri/binaries/ffmpeg-$TARGET" "$REPO/src-tauri/binaries/ffprobe-$TARGET"
shasum -a 256 "$REPO/src-tauri/binaries/ffmpeg-$TARGET" "$REPO/src-tauri/binaries/ffprobe-$TARGET"
echo "DONE"
