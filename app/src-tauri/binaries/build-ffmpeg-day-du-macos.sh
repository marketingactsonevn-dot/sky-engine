#!/usr/bin/env bash
# =============================================================================
#  DỰNG SIDECAR ffmpeg/ffprobe BẢN ĐẦY ĐỦ (macOS arm64)  —  MŨI F8
# =============================================================================
#  Bản đang chạy trong app (dựng 17/08 bằng build-ffmpeg-lame-macos.sh) THIẾU:
#    · vidstabdetect / vidstabtransform  → chống rung hai lượt (deshake sẵn có
#      KHÔNG đủ; why vid.stab and not deshake: app/src-tauri/binaries/README.md)
#    · libass / subtitles                → nung phụ đề .ass/.srt vào khung hình
#    · libx264 / libx265                 → mã hoá CPU (VideoToolbox không cho
#      CRF thật, không cho 2-pass chuẩn, chất lượng ở bitrate thấp kém hẳn)
#    · zscale (libzimg)                  → đổi không gian màu đúng chuẩn
#
#  ⚠️  ĐỔI GIẤY PHÉP — ĐỌC TRƯỚC KHI CHẠY  ⚠️
#  Bản hiện tại là LGPL v3 (lock cũ ghi rõ «no --enable-gpl, no libx264»).
#  Bản này bật --enable-gpl vì x264/x265/vid.stab đều là GPL-2.0-or-later.
#  Binary ra lò sẽ là **GPL v3** (GPL v2+ ∪ LGPL v3 do OpenSSL Apache-2.0).
#  Nghĩa vụ kéo theo khi PHÁT HÀNH app kèm binary này:
#    1. Phải chào mã nguồn ffmpeg + toàn bộ thư viện GPL và công thức dựng
#       (chính file này) cho người dùng cuối.
#    2. ffmpeg ở đây là tiến trình RIÊNG, app gọi qua sidecar/dòng lệnh — đây
#       là lý do phần mã đóng của app không bị GPL lây. ĐỪNG bao giờ nhúng
#       ffmpeg thành thư viện liên kết trực tiếp vào app.
#  → Việc này Đại ca đã duyệt. Nhưng trước khi PHÁT HÀNH, phải rà lại mục
#    LICENSES/ và trang «giấy phép» trong app.
#
#  ⛔ SCRIPT NÀY KHÔNG TỰ CHÉP ĐÈ BINARY ĐANG CHẠY.
#     Dựng xong nó để kết quả ở /tmp và in đường dẫn. Muốn cài thì chạy lại
#     với cờ --cai (có sao lưu bản cũ kèm dấu thời gian).
#
#  CÁCH DÙNG
#    bash build-ffmpeg-day-du-macos.sh --kiem-dung-cu   # chỉ soi thiếu gì
#    bash build-ffmpeg-day-du-macos.sh --tai            # chỉ tải + ghim hash
#    bash build-ffmpeg-day-du-macos.sh                  # dựng (≈ 30–45 phút)
#    bash build-ffmpeg-day-du-macos.sh --cai            # dựng rồi cài vào repo
#
#  THỜI GIAN ƯỚC TÍNH trên máy 18 nhân Apple Silicon (đo 31/08 là ước lượng,
#  CHƯA chạy thật — mũi F8 chỉ soạn, không chạy):
#    openssl ~2' · freetype ~30" · fribidi ~20" · harfbuzz ~1' · lame ~20"
#    libass ~30" · x264 ~1' · x265 ~6–10' (dài nhất) · vid.stab ~20" · zimg ~2'
#    ffmpeg ~6–10'                                     ⇒ TỔNG ≈ 20–30 phút
#  Cộng thời gian tải nguồn lần đầu (~120 MB) ⇒ để dành 45 phút cho chắc.
# =============================================================================
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO="$(cd "$SCRIPT_DIR/../.." && pwd)"
BIN="$SCRIPT_DIR"
LOCK_CU="$BIN/ffmpeg-sidecars.lock.json"   # nguồn cũ — hash đã ghim, tin được
LOCK_MOI="$BIN/ffmpeg-daydu.lock.json"     # nguồn mới của bản đầy đủ
WORK="/tmp/sky-ffmpeg-daydu"               # dựng trong /tmp: autotools kỵ dấu cách
PREFIX="$WORK/prefix"
JOBS="$(sysctl -n hw.ncpu)"
TARGET="aarch64-apple-darwin"

CHE_DO="dung"
case "${1:-}" in
  --kiem-dung-cu) CHE_DO="dungcu" ;;
  --tai)          CHE_DO="tai" ;;
  --cai)          CHE_DO="cai" ;;
  "")             ;;
  *) echo "Cờ lạ: $1 — xem phần CÁCH DÙNG ở đầu file."; exit 2 ;;
esac

# --------------------------------------------------------------------------
# 0. DỤNG CỤ PHẢI CÓ TRƯỚC
#    VÌ SAO không tự brew install: máy Đại ca là máy sản xuất, script không
#    được quyền tự ý đổi môi trường. Nó chỉ chỉ ra thiếu gì và in đúng lệnh.
# --------------------------------------------------------------------------
kiem_dung_cu() {
  local thieu=() t
  # cmake      — x265, vid.stab, harfbuzz đều dựng bằng cmake
  # pkg-config — ffmpeg dò thư viện tĩnh qua đây
  # autoconf/automake/libtool(glibtoolize) — zimg chỉ có autogen.sh, chưa có configure
  # meson/ninja — dự phòng: bản fribidi/zimg mới có thể chỉ còn meson
  for t in cmake pkg-config git curl shasum python3; do
    command -v "$t" >/dev/null || thieu+=("$t")
  done
  for t in autoconf automake glibtoolize; do
    command -v "$t" >/dev/null || thieu+=("$t")
  done
  for t in meson ninja; do
    command -v "$t" >/dev/null || thieu+=("$t")
  done
  echo "== dụng cụ =="
  printf '   cmake        %s\n' "$(cmake --version 2>/dev/null | head -1 || echo THIẾU)"
  printf '   pkg-config   %s\n' "$(pkg-config --version 2>/dev/null || echo THIẾU)"
  printf '   clang        %s\n' "$(clang --version 2>/dev/null | head -1 || echo THIẾU)"
  if [ "${#thieu[@]}" -gt 0 ]; then
    echo
    echo "✗ THIẾU: ${thieu[*]}"
    echo "  Cài bằng (chạy TAY, script cố tình không tự cài):"
    echo
    echo "      brew install autoconf automake libtool meson ninja cmake pkg-config"
    echo
    echo "  Ghi chú: gói brew tên «libtool» cài ra lệnh «glibtoolize»; /usr/bin/libtool"
    echo "  của Apple là thứ KHÁC và không thay thế được."
    return 1
  fi
  echo "✓ đủ dụng cụ"
  return 0
}

if [ "$CHE_DO" = "dungcu" ]; then kiem_dung_cu; exit $?; fi
kiem_dung_cu || exit 1

# --------------------------------------------------------------------------
# 1. LOCK NGUỒN MỚI
#    VÌ SAO tách file lock riêng thay vì sửa ffmpeg-sidecars.lock.json:
#    lock cũ là GIẤY KHAI SINH của binary ĐANG CHẠY trong app. Sửa nó là xoá
#    dấu vết của bản đang phát hành. Bản đầy đủ có lock của riêng nó.
# --------------------------------------------------------------------------
if [ ! -f "$LOCK_MOI" ]; then
  echo "✗ thiếu $LOCK_MOI"; exit 1
fi

get_moi() { python3 -c "import json;d=json.load(open('$LOCK_MOI'));print(d['sources']['$1'].get('$2',''))"; }
get_cu()  { python3 -c "import json;d=json.load(open('$LOCK_CU'));print(d['sources']['$1']['$2'])"; }

ghi_hash() {  # ghi_hash <ten> <sha>  — ghim hash lần đầu (tin-khi-tải-lần-đầu)
  python3 - "$LOCK_MOI" "$1" "$2" <<'PY'
import json, sys
duong, ten, sha = sys.argv[1], sys.argv[2], sys.argv[3]
d = json.load(open(duong))
d['sources'][ten]['sha256'] = sha
json.dump(d, open(duong, 'w'), indent=2, ensure_ascii=False)
open(duong, 'a').write('\n')
PY
}

mkdir -p "$WORK" && cd "$WORK"

tai_va_kiem() {   # tai_va_kiem <ten> <url> <sha-mong-doi hoặc rỗng> <lock cũ?>
  local ten="$1" url="$2" sha="$3" nguon="$4" that
  # VÌ SAO tách dòng: bash 3.2 của Apple (/bin/bash trên macOS) khai triển HẾT
  # các tham số của «local» TRƯỚC khi gán, nên «file="${url##*/}"» viết chung
  # một dòng với «url="$2"» sẽ đọc phải biến url CHƯA có ⇒ file rỗng ⇒ curl
  # gãy «blank argument». Đo được lần chạy đầu 31/08. Phải là câu lệnh riêng.
  local file="${url##*/}"
  [ -f "$file" ] || { echo "   tải $file"; curl -fsSLo "$file" "$url"; }
  that="$(shasum -a 256 "$file" | awk '{print $1}')"
  if [ -z "$sha" ] || [ "$sha" = "CHUA-GHIM" ]; then
    # TIN-KHI-TẢI-LẦN-ĐẦU. Không bịa hash: ghi lại cái vừa tải rồi báo to.
    echo "   ⚠ $ten chưa ghim hash — ghim lần đầu: $that"
    echo "     (đối chiếu tay với trang phát hành chính chủ trước khi tin hẳn)"
    [ "$nguon" = "moi" ] && ghi_hash "$ten" "$that"
  elif [ "$sha" != "$that" ]; then
    echo "   ✗ $ten SAI HASH"; echo "     chờ: $sha"; echo "     thật: $that"; exit 1
  else
    echo "   ✓ $ten hash khớp"
  fi
  case "$file" in
    *.tar.gz|*.tgz|*.tar.xz|*.tar.bz2) tar xf "$file" ;;
    *.zip) unzip -qo "$file" ;;
  esac
}

echo "== nguồn CŨ (giữ nguyên mọi năng lực bản đang chạy) =="
for s in ffmpeg freetype harfbuzz openssl lame; do
  tai_va_kiem "$s" "$(get_cu "$s" url)" "$(get_cu "$s" sha256)" "cu"
done

echo "== nguồn MỚI (bảy cờ Đại ca duyệt) =="
for s in fribidi libass x264 x265 vidstab zimg; do
  tai_va_kiem "$s" "$(get_moi "$s" url)" "$(get_moi "$s" sha256)" "moi"
done

FF_DIR="$(get_cu ffmpeg dir)"; FT_DIR="$(get_cu freetype dir)"
HB_DIR="$(get_cu harfbuzz dir)"; SSL_DIR="$(get_cu openssl dir)"
FB_DIR="$(get_moi fribidi dir)"; ASS_DIR="$(get_moi libass dir)"
X264_DIR="$(get_moi x264 dir)"; X265_DIR="$(get_moi x265 dir)"
VS_DIR="$(get_moi vidstab dir)"; ZI_DIR="$(get_moi zimg dir)"

if [ "$CHE_DO" = "tai" ]; then
  echo "== chỉ tải, dừng ở đây (hash mới đã ghim vào $LOCK_MOI) =="
  exit 0
fi

export PKG_CONFIG_PATH="$PREFIX/lib/pkgconfig"
BUOC=0
buoc() { BUOC=$((BUOC+1)); echo; echo "== [$BUOC] $1 =="; SEC=$SECONDS; }
xong() { echo "   ↳ $((SECONDS-SEC))s"; }

# --------------------------------------------------------------------------
# 2. THƯ VIỆN NỀN — thứ tự BẮT BUỘC
#    freetype → fribidi → harfbuzz(cần freetype) → libass(cần cả ba)
# --------------------------------------------------------------------------
buoc "openssl (RTMPS — giữ y bản cũ, xem «why» trong lock cũ)"
( cd "$SSL_DIR" && ./Configure darwin64-arm64-cc no-shared no-tests no-docs \
    --prefix="$PREFIX" --libdir=lib >/dev/null \
  && make -j"$JOBS" >/dev/null 2>&1 && make install_sw >/dev/null )
xong

buoc "freetype"
( cd "$FT_DIR" && ./configure --prefix="$PREFIX" --disable-shared --enable-static \
    --with-harfbuzz=no --with-png=no --with-brotli=no --with-bzip2=no >/dev/null \
  && make -j"$JOBS" >/dev/null && make install >/dev/null )
xong

buoc "fribidi (MỚI — chữ hai chiều; là CHÂN của libass, không có thì libass què)"
# Bản phát hành fribidi có lúc là autotools, có lúc chỉ còn meson ⇒ dò cả hai.
( cd "$FB_DIR"
  if [ -f configure ]; then
    ./configure --prefix="$PREFIX" --disable-shared --enable-static \
      --disable-debug --disable-deprecated --disable-docs >/dev/null \
    && make -j"$JOBS" >/dev/null && make install >/dev/null
  else
    meson setup build --prefix="$PREFIX" --default-library=static \
      --buildtype=release -Ddocs=false -Dbin=false >/dev/null \
    && meson compile -C build >/dev/null && meson install -C build >/dev/null
  fi )
xong

buoc "harfbuzz"
( cd "$HB_DIR" && cmake -B build -DCMAKE_BUILD_TYPE=Release -DBUILD_SHARED_LIBS=OFF \
    -DHB_HAVE_FREETYPE=ON -DHB_BUILD_SUBSET=OFF \
    -DCMAKE_PREFIX_PATH="$PREFIX" -DCMAKE_INSTALL_PREFIX="$PREFIX" >/dev/null \
  && cmake --build build -j"$JOBS" >/dev/null && cmake --install build >/dev/null )
xong

buoc "lame (bộ mã hoá MP3 — giữ y bản cũ)"
( cd lame-3.100 && ./configure --prefix="$PREFIX" --disable-shared --enable-static \
    --disable-frontend --disable-decoder >/dev/null \
  && make -j"$JOBS" >/dev/null && make install >/dev/null )
xong

buoc "libass (MỚI — dựng chữ .ass/.srt; mở ra bộ lọc «ass» và «subtitles»)"
# --disable-fontconfig: KHÔNG kéo fontconfig vào — nó lôi theo dylib Homebrew,
# bước kiểm otool ở dưới sẽ đá. Không sao: trên macOS libass dùng CoreText làm
# nhà cung cấp font hệ thống (bật sẵn), vẫn tra được font theo TÊN.
( cd "$ASS_DIR" && ./configure --prefix="$PREFIX" --disable-shared --enable-static \
    --disable-fontconfig >/dev/null \
  && make -j"$JOBS" >/dev/null && make install >/dev/null )
xong

buoc "x264 (MỚI — GPL; mã hoá H.264 bằng CPU, có CRF thật và 2-pass)"
( cd "$X264_DIR" && ./configure --prefix="$PREFIX" --enable-static --enable-pic \
    --disable-cli --disable-opencl >/dev/null \
  && make -j"$JOBS" >/dev/null && make install >/dev/null )
xong

buoc "x265 (MỚI — GPL; LÂU NHẤT, 6–10 phút, đừng tưởng treo)"
# ---- VÁ CMakeLists CỦA x265 — KHÔNG VÁ LÀ GÃY NGAY, ĐÃ ĐO 31/08 ----
# CMAKE_POLICY_VERSION_MINIMUM=3.5 CHỈ chữa được «cmake_minimum_required» cũ.
# Nó KHÔNG chữa được lời gọi «cmake_policy(SET ... OLD)» viết thẳng trong file:
# cmake 4.4.2 trả lỗi cứng «Policy CMP0025 may not be set to OLD behavior».
# x265 4.1 gọi OLD hai lần (dòng 10 và 16) ⇒ dừng trước cả khi dò trình biên dịch.
#   · CMP0025 OLD sinh ra để Apple Clang tự khai là «Clang» (bản OLD của cmake),
#     nhờ đó dòng «if(${CMAKE_CXX_COMPILER_ID} STREQUAL "Clang")» đặt CLANG=1.
#     Bật NEW thì id thành «AppleClang», STREQUAL trượt, CLANG=0 và x265 rơi vào
#     nhánh GCC — thêm cờ clang không hiểu. Nên phải vá KÈM: đổi STREQUAL thành
#     MATCHES "Clang" để bắt cả hai tên ⇒ GIỮ NGUYÊN ngữ nghĩa cũ, không đổi cờ.
#   · CMP0054 OLD: chỗ duy nhất x265 dùng đối số if() có nháy là
#     «if("${CMAKE_SIZEOF_VOID_P}" MATCHES 8)» — đã là khai triển biến sẵn nên
#     NEW cho cùng kết quả. Đổi thẳng sang NEW là an toàn.
# Vá tại chỗ trong /tmp (nguồn giải nén lại mỗi lần tải) — KHÔNG đụng tarball.
( cd "$X265_DIR/source"
  perl -0pi -e 's/cmake_policy\(SET CMP0025 OLD\)/cmake_policy(SET CMP0025 NEW)/;
                s/cmake_policy\(SET CMP0054 OLD\)/cmake_policy(SET CMP0054 NEW)/;
                s/if\(\$\{CMAKE_CXX_COMPILER_ID\} STREQUAL "Clang"\)/if(\$\{CMAKE_CXX_COMPILER_ID\} MATCHES "Clang")/' CMakeLists.txt
  grep -q 'CMP0025 NEW' CMakeLists.txt || { echo "   ✗ vá x265 KHÔNG ăn — dừng"; exit 1; }
  grep -q 'MATCHES "Clang"' CMakeLists.txt || { echo "   ✗ vá nhận diện Clang KHÔNG ăn — dừng"; exit 1; }
  echo "   ↳ đã vá CMakeLists của x265 (CMP0025/CMP0054 → NEW, nhận diện AppleClang)" )
( cd "$X265_DIR/source" && cmake -B build -DCMAKE_BUILD_TYPE=Release \
    -DCMAKE_INSTALL_PREFIX="$PREFIX" -DENABLE_SHARED=OFF -DENABLE_CLI=OFF \
    -DCMAKE_POLICY_VERSION_MINIMUM=3.5 >/dev/null \
  && cmake --build build -j"$JOBS" >/dev/null && cmake --install build >/dev/null )
xong

buoc "vid.stab (MỚI — GPL; ĐÂY LÀ THỨ F7 CẦN: chống rung hai lượt)"
# vid.stab 1.1.1 khai cmake_minimum_required(2.8) — cmake 4.x đá thẳng.
# Không có -DCMAKE_POLICY_VERSION_MINIMUM=3.5 là gãy ngay dòng đầu.
( cd "$VS_DIR" && cmake -B build -DCMAKE_BUILD_TYPE=Release \
    -DCMAKE_INSTALL_PREFIX="$PREFIX" -DBUILD_SHARED_LIBS=OFF -DUSE_OMP=OFF \
    -DCMAKE_POLICY_VERSION_MINIMUM=3.5 >/dev/null \
  && cmake --build build -j"$JOBS" >/dev/null && cmake --install build >/dev/null )
xong

buoc "zimg (MỚI — bộ lọc zscale, đổi không gian màu đúng chuẩn)"
( cd "$ZI_DIR"
  [ -f configure ] || ./autogen.sh >/dev/null
  ./configure --prefix="$PREFIX" --disable-shared --enable-static >/dev/null \
  && make -j"$JOBS" >/dev/null && make install >/dev/null )
xong

# --------------------------------------------------------------------------
# 3. FFMPEG
#    GIỮ NGUYÊN TOÀN BỘ CỜ CŨ, chỉ THÊM bảy cờ. Bỏ sót một cờ cũ là mất một
#    năng lực app đang dùng (videotoolbox, aac_at, rtmps, drawtext, mp3...).
# --------------------------------------------------------------------------
buoc "ffmpeg 8.1.2 — GPL v3 static, cũ + bảy cờ mới (6–10 phút)"
( cd "$FF_DIR" && PKG_CONFIG_PATH="$PREFIX/lib/pkgconfig" ./configure --prefix="$PREFIX" \
    --disable-shared --enable-static --disable-doc --disable-debug --disable-ffplay \
    --enable-videotoolbox --enable-audiotoolbox --enable-openssl --enable-version3 \
    --enable-libfreetype --enable-libharfbuzz \
    --enable-libmp3lame \
    --enable-gpl \
    --enable-libfribidi \
    --enable-libass \
    --enable-libx264 \
    --enable-libx265 \
    --enable-libvidstab \
    --enable-libzimg \
    --extra-cflags="-I$PREFIX/include" --extra-ldflags="-L$PREFIX/lib" \
    --extra-libs="-lc++" \
    --pkg-config-flags=--static | grep -E "^License" \
  && make -j"$JOBS" >/dev/null )
xong

# --------------------------------------------------------------------------
# 4. KIỂM NĂNG LỰC — đỏ ở đây là dựng hỏng, ĐỪNG cài
# --------------------------------------------------------------------------
echo; echo "== KIỂM NĂNG LỰC =="
FF="$FF_DIR/ffmpeg"; FP="$FF_DIR/ffprobe"
"$FF" -version | head -1
"$FF" -version | tr ' ' '\n' | grep -E "^--enable-(gpl|libass|libx26[45]|libvidstab|libzimg|libfribidi)$" | sort

echo "-- bộ lọc MỚI (bốn thứ Đại ca duyệt) --"
for f in vidstabdetect vidstabtransform ass subtitles zscale; do
  "$FF" -hide_banner -filters | grep -qE "[ ]$f[ ]" \
    && echo "   ✓ $f" || { echo "   ✗ THIẾU BỘ LỌC: $f"; exit 1; }
done
echo "-- bộ lọc CŨ (không được mất cái nào) --"
for f in drawtext overlay scale crop colorkey chromakey deshake; do
  "$FF" -hide_banner -filters | grep -qE "[ ]$f[ ]" \
    && echo "   ✓ $f" || { echo "   ✗ MẤT BỘ LỌC CŨ: $f"; exit 1; }
done
echo "-- bộ mã hoá --"
for e in libx264 libx265 libmp3lame h264_videotoolbox hevc_videotoolbox aac_at; do
  "$FF" -hide_banner -encoders | grep -q "$e" \
    && echo "   ✓ $e" || { echo "   ✗ THIẾU BỘ MÃ HOÁ: $e"; exit 1; }
done
echo "-- muxer + giao thức cũ --"
for m in tee matroska mp3; do
  "$FF" -hide_banner -muxers | grep -q " $m " || { echo "   ✗ THIẾU MUXER: $m"; exit 1; }
done
"$FF" -hide_banner -protocols | grep -qE "^\s+rtmps$" || { echo "   ✗ MẤT rtmps"; exit 1; }
echo "   ✓ tee/matroska/mp3/rtmps"

echo "-- không được dính dylib Homebrew (sidecar phải chạy trên máy sạch) --"
if otool -L "$FF" | grep -q "/opt/homebrew\|/usr/local"; then
  echo "   ✗ CÓ PHỤ THUỘC ĐỘNG CẤM"; otool -L "$FF"; exit 1
fi
echo "   ✓ tĩnh sạch"

# --------------------------------------------------------------------------
# 5. CHẠY THẬT — bốn năng lực mới phải xuất được file, không chỉ có tên
# --------------------------------------------------------------------------
echo; echo "== SMOKE: chạy thật bốn năng lực mới =="
T="$WORK/smoke"; mkdir -p "$T"
# clip rung tự bơm: nội dung đứng yên + cửa sổ cắt chạy theo hình sin nhiều tần
"$FF" -hide_banner -loglevel error -f lavfi -i "testsrc2=size=800x600:rate=30:duration=3" \
  -vf "crop=640:480:x=80+24*sin(2*PI*n/7)+12*sin(2*PI*n/3.1):y=60+24*cos(2*PI*n/5.3),format=yuv420p" \
  -c:v libx264 -crf 14 -y "$T/rung.mp4"
echo "   ✓ libx264 CRF ra file"
"$FF" -hide_banner -loglevel error -i "$T/rung.mp4" -vf "vidstabdetect=shakiness=8:accuracy=15:result=$T/vs.trf" -f null /dev/null
[ -s "$T/vs.trf" ] || { echo "   ✗ vidstabdetect không ra file .trf"; exit 1; }
echo "   ✓ vidstabdetect ra $(wc -l < "$T/vs.trf") dòng .trf"
"$FF" -hide_banner -loglevel error -i "$T/rung.mp4" \
  -vf "vidstabtransform=input=$T/vs.trf:smoothing=30:zoom=2:optzoom=1,unsharp=5:5:0.8" \
  -c:v libx265 -crf 20 -tag:v hvc1 -y "$T/da-chong-rung.mp4"
echo "   ✓ vidstabtransform + libx265 ra file"
printf '1\n00:00:00,200 --> 00:00:02,000\nthu phu de\n' > "$T/pd.srt"
"$FF" -hide_banner -loglevel error -i "$T/rung.mp4" \
  -vf "subtitles=$T/pd.srt:fontsdir=/System/Library/Fonts:force_style='FontName=Helvetica'" \
  -frames:v 1 -y "$T/phude.png"
echo "   ✓ subtitles (libass) nung được chữ"
# ⚠️ BẪY ĐÃ TRẢ GIÁ 31/08 — «no path between colorspaces» KHÔNG phải dựng hỏng.
# Chuỗi tiêu chuẩn «zscale=t=linear,…,zscale=p=bt709» ĐÒI nguồn phải KHAI colour
# primaries / transfer / matrix. Clip $T/rung.mp4 do testsrc2 + libx264 sinh ra
# KHÔNG mang metadata màu ⇒ zimg không có điểm xuất phát, trả code 3074 và cả
# lượt gãy — dù libzimg đã liên kết đúng và chạy tốt. Đo đủ 8 biến thể mới ra:
# thiếu metadata thì hỏng, có metadata thì chạy. Nên phép thử phải DÁN metadata
# vào trước bằng «setparams». Đây cũng là bài học cho ai làm tone-map HDR sau này.
"$FF" -hide_banner -loglevel error -i "$T/rung.mp4" \
  -vf "setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709,zscale=t=linear:npl=100,format=gbrpf32le,zscale=p=bt709:t=bt709:m=bt709:r=tv,format=yuv420p" \
  -frames:v 3 -f null /dev/null
echo "   ✓ zscale (libzimg) — vòng qua ánh sáng tuyến tính rồi về bt709"
# Phép thứ hai, CÔNG VIỆC THẬT của zscale: đổi hẳn không gian màu SDR→HDR. Nếu
# libzimg chỉ được liên kết nửa vời thì phép này đỏ trong khi phép trên vẫn xanh.
"$FF" -hide_banner -loglevel error -i "$T/rung.mp4" \
  -vf "zscale=tin=bt709:min=bt709:pin=bt709:rin=tv:m=bt2020nc:p=bt2020:t=smpte2084:r=tv,format=yuv420p10le" \
  -frames:v 3 -f null /dev/null
echo "   ✓ zscale đổi bt709 → bt2020/PQ 10-bit"
"$FF" -hide_banner -loglevel error -f lavfi -i "sine=frequency=440:duration=1" -c:a libmp3lame -q:a 0 -y "$T/smoke.mp3"
echo "   ✓ libmp3lame (năng lực cũ) còn nguyên"

strip "$FF" "$FP" || true
echo
echo "== XONG =="
echo "   ffmpeg : $FF"
echo "   ffprobe: $FP"
shasum -a 256 "$FF" "$FP"
ls -la "$FF" "$FP"

# --------------------------------------------------------------------------
# 6. CÀI — chỉ khi được bảo, và có sao lưu
# --------------------------------------------------------------------------
if [ "$CHE_DO" != "cai" ]; then
  echo
  echo "   Chưa cài vào repo (đúng ý). Muốn cài:"
  echo "       bash \"$BIN/build-ffmpeg-day-du-macos.sh\" --cai"
  echo "   Hoặc chép tay hai file trên vào $BIN/"
  echo "   SAU KHI CÀI phải đóng gói lại engine payload rồi chạy gate của vùng sidecar."
  exit 0
fi

DAU="$(date +%Y%m%d-%H%M%S)"
for n in ffmpeg ffprobe; do
  if [ -f "$BIN/$n-$TARGET" ]; then
    cp "$BIN/$n-$TARGET" "$BIN/$n-$TARGET.luu-$DAU"
    echo "   ↳ sao lưu bản cũ: $n-$TARGET.luu-$DAU"
  fi
done
# ⚠️ rm TRƯỚC cp — BẪY ĐÃ TRẢ GIÁ, xem docs/BAY-NATIVE.md §N-ter-5.
# «cp» đè lên một binary ĐÃ TỪNG CHẠY thì giữ NGUYÊN inode, chữ ký mã macOS đã
# cache cho inode ấy không còn khớp nội dung mới ⇒ lần exec sau kernel GIẾT:
# thoát 137, «Killed: 9», KHÔNG một dòng lỗi. Triệu chứng ở tầng app là mọi lượt
# render chết tức thì mà log sạch bong. Chữa: xoá hẳn file cũ, chép mới, rồi ký
# ad-hoc lại — đúng công thức dong-goi-h3.sh đã dùng cho sky-h3-bridge.
for n in ffmpeg ffprobe; do rm -f "$BIN/$n-$TARGET"; done
cp "$FF" "$BIN/ffmpeg-$TARGET"
cp "$FP" "$BIN/ffprobe-$TARGET"
chmod +x "$BIN/ffmpeg-$TARGET" "$BIN/ffprobe-$TARGET"
codesign -f -s - "$BIN/ffmpeg-$TARGET" "$BIN/ffprobe-$TARGET" 2>/dev/null \
  && echo "   ✓ đã ký ad-hoc lại (bắt buộc sau khi thay binary — §N-ter-5)" \
  || echo "   ⚠ codesign không chạy được — kiểm tay trước khi tin"
shasum -a 256 "$BIN/ffmpeg-$TARGET" "$BIN/ffprobe-$TARGET"
echo "   ✓ đã cài. NHỚ: chép hai hash trên vào $LOCK_MOI mục targetsBuilt."
echo "   ⚠ Bản sao lưu .luu-* KHÔNG được commit — xoá sau khi chốt."
