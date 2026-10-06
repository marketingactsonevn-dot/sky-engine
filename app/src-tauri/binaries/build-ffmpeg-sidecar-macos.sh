#!/usr/bin/env bash
# Reproducible LGPL FFmpeg sidecar build for macOS (Apple Silicon or Intel).
#
# Produces: src-tauri/binaries/ffmpeg-<target>  and  ffprobe-<target>
# License:  LGPL v3 (via --enable-version3, required by Apache-2.0 OpenSSL) —
#           still NO --enable-gpl, NO --enable-nonfree, NO libx264.
#           H.264 = h264_videotoolbox (Apple), AAC = native + audiotoolbox,
#           TLS/RTMPS = static OpenSSL (SecureTransport stalls on Facebook —
#           verified 2026-07-23), drawtext = static freetype+harfbuzz.
#
# IMPORTANT: run from a path WITHOUT SPACES (autotools break otherwise), e.g.:
#   mkdir -p /tmp/ailive-sidecar && cd /tmp/ailive-sidecar && \
#   bash <repo>/scripts/build-ffmpeg-sidecar-macos.sh <repo>
set -euo pipefail

REPO="${1:?usage: build-ffmpeg-sidecar-macos.sh /absolute/path/to/repo}"
LOCK="$REPO/scripts/ffmpeg-sidecars.lock.json"
WORK="$PWD"
PREFIX="$WORK/prefix"
JOBS="$(sysctl -n hw.ncpu)"
ARCH="$(uname -m)" # arm64 | x86_64
TARGET=$([ "$ARCH" = "arm64" ] && echo "aarch64-apple-darwin" || echo "x86_64-apple-darwin")

get() { python3 -c "import json;d=json.load(open('$LOCK'));print(d['sources']['$1']['$2'])"; }

fetch() { # name
  local url sha file
  url="$(get "$1" url)"; sha="$(get "$1" sha256)"; file="${url##*/}"
  [ -f "$file" ] || curl -fsSLo "$file" "$url"
  echo "$sha  $file" | shasum -a 256 -c - || { echo "CHECKSUM MISMATCH: $file"; exit 1; }
  tar xf "$file"
}

echo "== Fetch + verify pinned sources =="
fetch ffmpeg; fetch freetype; fetch harfbuzz; fetch openssl
FF_DIR="$(get ffmpeg dir)"; FT_DIR="$(get freetype dir)"; HB_DIR="$(get harfbuzz dir)"; SSL_DIR="$(get openssl dir)"

echo "== openssl (static) =="
( cd "$SSL_DIR" && ./Configure "darwin64-$ARCH-cc" no-shared no-tests no-docs \
    --prefix="$PREFIX" --libdir=lib >/dev/null \
  && make -j"$JOBS" >/dev/null 2>&1 && make install_sw >/dev/null )

echo "== freetype (static) =="
( cd "$FT_DIR" && ./configure --prefix="$PREFIX" --disable-shared --enable-static \
    --with-harfbuzz=no --with-png=no --with-brotli=no --with-bzip2=no >/dev/null \
  && make -j"$JOBS" >/dev/null && make install >/dev/null )

echo "== harfbuzz (static) =="
( cd "$HB_DIR" && cmake -B build -DCMAKE_BUILD_TYPE=Release -DBUILD_SHARED_LIBS=OFF \
    -DHB_HAVE_FREETYPE=ON -DHB_BUILD_SUBSET=OFF \
    -DCMAKE_PREFIX_PATH="$PREFIX" -DCMAKE_INSTALL_PREFIX="$PREFIX" >/dev/null \
  && cmake --build build -j"$JOBS" >/dev/null && cmake --install build >/dev/null )

echo "== ffmpeg (LGPL static) =="
( cd "$FF_DIR" && PKG_CONFIG_PATH="$PREFIX/lib/pkgconfig" ./configure --prefix="$PREFIX" \
    --disable-shared --enable-static --disable-doc --disable-debug --disable-ffplay \
    --enable-videotoolbox --enable-audiotoolbox --enable-openssl --enable-version3 \
    --enable-libfreetype --enable-libharfbuzz \
    --pkg-config-flags=--static | grep -E "^License" \
  && make -j"$JOBS" >/dev/null )

echo "== verify capabilities =="
FF="$FF_DIR/ffmpeg"; FP="$FF_DIR/ffprobe"
"$FF" -version | head -1
"$FF" -hide_banner -protocols | grep -E "^\s+rtmps?$" | sort -u
"$FF" -hide_banner -encoders | grep h264_videotoolbox
for f in drawtext overlay scale crop colorkey chromakey; do "$FF" -hide_banner -filters | grep -q " $f " || { echo "MISSING FILTER: $f"; exit 1; }; done
for m in tee matroska; do "$FF" -hide_banner -muxers | grep -q " $m " || { echo "MISSING MUXER: $m"; exit 1; }; done
if otool -L "$FF" | grep -q "/opt/homebrew\|/usr/local"; then echo "FORBIDDEN dynamic dependency detected"; otool -L "$FF"; exit 1; fi

echo "== install sidecars =="
strip "$FF" "$FP" || true
cp "$FF" "$REPO/src-tauri/binaries/ffmpeg-$TARGET"
cp "$FP" "$REPO/src-tauri/binaries/ffprobe-$TARGET"
shasum -a 256 "$REPO/src-tauri/binaries/ffmpeg-$TARGET" "$REPO/src-tauri/binaries/ffprobe-$TARGET"

echo "== activate externalBin for macOS builds =="
cat > "$REPO/src-tauri/tauri.macos.conf.json" <<'JSON'
{
  "bundle": {
    "externalBin": [
      "binaries/ffmpeg",
      "binaries/ffprobe"
    ]
  }
}
JSON
echo "DONE — rebuild the app with: npm run tauri build"
