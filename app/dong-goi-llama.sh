#!/usr/bin/env bash
# Fetch + ghim + dựng `llama-server` (repo ggml-org/llama.cpp, MIT) BẢN METAL TĨNH — bộ chạy của
# Chữ AI local (HM-AI-20, `src-tauri/src/chu_llm.rs`). Chép khuôn dong-goi-sdcpp.sh (dựng từ nguồn
# ghim + cổng Metal ba lớp) và sổ khoá kiểu whisper.lock.json (binary KHÔNG vào git, sổ thì có).
#
# NGUỒN SỰ THẬT CỦA GHIM: `src-tauri/binaries/llama-server.lock.json` (tag + commit). Script đọc
# ghim từ đó, dựng, rồi GHI LẠI chính file ấy với sha256/kích thước/cây nguồn của binary vừa dựng.
# Muốn nâng llama.cpp thì sửa tag + commit trong sổ CÓ CHỦ ĐÍCH rồi chạy lại.
#
# BẢN VÁ GHIM (27/09, L1): `src-tauri/binaries/llama-server.patch` — bỏ việc đọc config.ini (/etc/llama.cpp +
# người dùng) mà pin này làm vô điều kiện, không cờ nào tắt. Áp SAU khi chứng minh nguồn ghim, TRƯỚC khi dựng;
# sổ ghi sha256 của bản vá CÙNG lượt với sha256 binary. Nâng pin mà bản vá không còn áp được ⇒ đỏ ở bước 5b.
#
# ⛔ KHÔNG PHÂN PHỐI BINARY CỦA LM STUDIO (TAY-B8): bộ chạy mượn đo hôm 24/09 chỉ là máy đo. Bản
# đóng kèm PHẢI ra từ đúng nguồn ghim này — cổng 4 dưới đây so tag trên remote chính thức.
# ⛔ KHÔNG TẢI MODEL: model chữ là Qwen3-4B của kho Sinh ảnh (/Users/Shared/AI_LIBRARY/...), không
# bao giờ vào .app (check-bundle.mjs cấm *.gguf trong bản cài).
#
# Cờ dựng, và vì sao:
#   GGML_METAL=ON + GGML_METAL_EMBED_LIBRARY=ON — shader NHÚNG; không nhúng thì trong .app ký Metal
#     im lặng rơi về CPU (bẫy whisper 31/08).
#   BUILD_SHARED_LIBS=OFF — một file, không dylib @rpath đi lạc.
#   LLAMA_OPENSSL=OFF — không HTTPS, không liên kết OpenSSL Homebrew (server chỉ nghe 127.0.0.1).
#     LLAMA_CURL đã bị upstream bỏ ở pin này (chỉ còn cảnh báo khử) — nên «không curl» là mặc định.
#   LLAMA_USE_PREBUILT_UI=OFF + LLAMA_BUILD_UI=OFF — mặc định upstream TẢI web UI dựng sẵn từ HF
#     lúc build: bản dựng phải chỉ ăn nguồn ghim; app chạy `--no-webui` nên bảng tài sản rỗng.
#   GGML_NATIVE=OFF — không `-mcpu=native` của máy dựng (M-đời-mới) chạy lỗi lệnh trên máy cũ.
#   CMAKE_OSX_DEPLOYMENT_TARGET=13.3 — trùng `minimumSystemVersion` của tauri.conf.json.
#   LLAMA_BUILD_NUMBER=<số của tag> — clone nông đếm commit ra 1; `--version` phải nói đúng bản.
#
# Cách dùng:  bash app/dong-goi-llama.sh
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
REPO_URL="https://github.com/ggml-org/llama.cpp"
LOCK="$HERE/src-tauri/binaries/llama-server.lock.json"
PATCH="$HERE/src-tauri/binaries/llama-server.patch"
CACHE_SRC="$HOME/Library/Caches/SKYEngine/llama/src"
OUT="$HERE/src-tauri/binaries/llama-server-aarch64-apple-darwin"
RES="$HERE/src-tauri/resources/llama"

TAG="$(python3 -c 'import json,sys;print(json.load(open(sys.argv[1]))["tag"])' "$LOCK")"
PIN="$(python3 -c 'import json,sys;print(json.load(open(sys.argv[1]))["commit"])' "$LOCK")"
printf '%s' "$PIN" | grep -qE '^[0-9a-f]{40}$' || { echo "✗ commit trong sổ không phải SHA 40 hex: '$PIN'" >&2; exit 1; }
printf '%s' "$TAG" | grep -qE '^b[0-9]+$' || { echo "✗ tag trong sổ không phải bNNNN: '$TAG'" >&2; exit 1; }

# ── 1–3. Clone nông / fetch đúng tag, checkout detached ──────────────────────
if [ ! -d "$CACHE_SRC/.git" ]; then
  mkdir -p "$(dirname "$CACHE_SRC")"
  git clone --depth 1 --branch "$TAG" "$REPO_URL" "$CACHE_SRC"
else
  git -C "$CACHE_SRC" fetch --depth 1 origin "refs/tags/$TAG:refs/tags/$TAG"
  # `-f`: lượt trước đã ÁP bản vá vào cây cache — bỏ nó để bước 4 chứng minh trên cây nguồn NGUYÊN.
  git -C "$CACHE_SRC" checkout -f --detach "refs/tags/$TAG"
fi

# ── 4. Chứng minh nguồn: HEAD == ghim, và tag TRÊN REMOTE CHÍNH THỨC == ghim ─
HEAD_SHA="$(git -C "$CACHE_SRC" rev-parse HEAD)"
[ "$HEAD_SHA" = "$PIN" ] || { echo "✗ FAIL LLAMA_PIN — HEAD=$HEAD_SHA khác ghim=$PIN" >&2; exit 1; }
REMOTE_SHA="$(git ls-remote "$REPO_URL" "refs/tags/$TAG" "refs/tags/$TAG^{}" | awk '{print $1}' | tail -1)"
[ "$REMOTE_SHA" = "$PIN" ] || { echo "✗ FAIL LLAMA_PIN — tag $TAG trên $REPO_URL trỏ '$REMOTE_SHA', ghim=$PIN" >&2; exit 1; }
TREE="$(git -C "$CACHE_SRC" rev-parse 'HEAD^{tree}')"
[ -z "$(git -C "$CACHE_SRC" status --porcelain)" ] || { echo "✗ FAIL LLAMA_PIN — cây nguồn cache bị sửa" >&2; exit 1; }
echo "PASS LLAMA_PIN $TAG $PIN (cây $TREE)"

# ── 5. Giấy phép: MIT của llama.cpp + hai thư viện MIT mà server liên kết ────
grep -q "MIT License" "$CACHE_SRC/LICENSE" || { echo "✗ FAIL LLAMA_LICENSE — LICENSE upstream không phải MIT" >&2; exit 1; }
mkdir -p "$RES"
cp "$CACHE_SRC/LICENSE" "$RES/LICENSE"
cp "$CACHE_SRC/licenses/LICENSE-jsonhpp" "$RES/LICENSE-jsonhpp"
cp "$CACHE_SRC/vendor/cpp-httplib/LICENSE" "$RES/LICENSE-cpp-httplib"
echo "PASS LLAMA_LICENSE"

# ── 5b. Áp bản vá ghim (sau bước 4: nguồn đã chứng minh là NGUYÊN) ───────────
git -C "$CACHE_SRC" apply --check "$PATCH" || { echo "✗ FAIL LLAMA_PATCH — bản vá không áp được vào $TAG (upstream đổi chỗ này?)" >&2; exit 1; }
git -C "$CACHE_SRC" apply "$PATCH"
echo "PASS LLAMA_PATCH $(shasum -a 256 "$PATCH" | cut -c1-12)…"

# ── 6. Dựng sạch, CHỈ đích llama-server ─────────────────────────────────────
CO_CMAKE=(
  -DCMAKE_BUILD_TYPE=Release
  -DCMAKE_OSX_ARCHITECTURES=arm64
  -DCMAKE_OSX_DEPLOYMENT_TARGET=13.3
  -DGGML_METAL=ON
  -DGGML_METAL_EMBED_LIBRARY=ON
  -DGGML_NATIVE=OFF
  -DBUILD_SHARED_LIBS=OFF
  -DLLAMA_OPENSSL=OFF
  -DLLAMA_BUILD_UI=OFF
  -DLLAMA_USE_PREBUILT_UI=OFF
  -DLLAMA_BUILD_TESTS=OFF
  -DLLAMA_BUILD_EXAMPLES=OFF
  -DLLAMA_BUILD_SERVER=ON
  "-DLLAMA_BUILD_NUMBER=${TAG#b}"
)
rm -rf "$CACHE_SRC/build"
cmake -S "$CACHE_SRC" -B "$CACHE_SRC/build" "${CO_CMAKE[@]}"
cmake --build "$CACHE_SRC/build" --config Release --target llama-server -j "$(sysctl -n hw.ncpu)"
BUILT="$CACHE_SRC/build/bin/llama-server"
[ -x "$BUILT" ] || { echo "✗ FAIL LLAMA_BUILD — không thấy $BUILT" >&2; exit 1; }

# ── 7. rm TRƯỚC cp (inode giữ chữ ký cũ ⇒ «Killed: 9», bẫy H3 28/08), ký ad-hoc ─
rm -f "$OUT"
cp "$BUILT" "$OUT"
codesign -f -s - "$OUT"
"$OUT" --version 2>&1 | grep -c "(build ${TAG#b}, commit ${PIN:0:7})" >/dev/null || { echo "✗ FAIL LLAMA_BUILD — --version lạ: $("$OUT" --version 2>&1 | head -2)" >&2; exit 1; }
echo "PASS LLAMA_BUILD"

# ── 8. Cổng Metal ba lớp + không dylib ngoài hệ thống (đếm `grep -c`, KHÔNG `grep -q`: SIGPIPE
#       + pipefail đỏ oan — bẫy dong-goi-sdcpp.sh 31/08) ───────────────────────
SO_METAL="$(strings -a "$OUT" | grep -c "ggml_backend_metal" || true)"
SO_SHADER="$(strings -a "$OUT" | grep -c "kernel void kernel_add" || true)"
SO_FW="$(otool -L "$OUT" | grep -c "Metal.framework" || true)"
NGOAI="$(otool -L "$OUT" | tail -n +2 | grep -vE '^\s*(/System/Library/|/usr/lib/)' || true)"
[ "$SO_METAL" -ge 1 ] || { echo "✗ FAIL LLAMA_METAL — không có backend Metal" >&2; exit 1; }
[ "$SO_SHADER" -ge 1 ] || { echo "✗ FAIL LLAMA_METAL — shader không nhúng" >&2; exit 1; }
[ "$SO_FW" -ge 1 ] || { echo "✗ FAIL LLAMA_METAL — otool -L không thấy Metal.framework" >&2; exit 1; }
[ -z "$NGOAI" ] || { echo "✗ FAIL LLAMA_TINH — liên kết thư viện ngoài hệ thống:" >&2; echo "$NGOAI" >&2; exit 1; }
MINOS="$(otool -l "$OUT" | awk '/LC_BUILD_VERSION/{f=1} f&&/minos/{print $2; exit}')"
[ "$MINOS" = "13.3" ] || { echo "✗ FAIL LLAMA_TINH — minos=$MINOS, cần 13.3" >&2; exit 1; }
echo "PASS LLAMA_METAL (backend $SO_METAL · shader $SO_SHADER · Metal.framework) · tĩnh · minos $MINOS"

# ── 8b. Bản vá có hiệu lực: config.ini ở đường người dùng (CÙNG hàm đọc /etc) KHÔNG được đọc ─
#       Đối chứng: binary b11191 chưa vá in «using config file: …» với đúng phép này (đo 27/09).
CFG="$(mktemp -d)"
mkdir -p "$CFG/llama.cpp"
printf 'n-gpu-layers = 1\n' > "$CFG/llama.cpp/config.ini"
DOC_CFG="$(env -i XDG_CONFIG_HOME="$CFG" "$OUT" --version 2>&1 | grep -c "using config file" || true)"
rm -rf "$CFG"
[ "$DOC_CFG" = "0" ] || { echo "✗ FAIL LLAMA_KHONG_CONFIG — binary vẫn đọc config.ini" >&2; exit 1; }
echo "PASS LLAMA_KHONG_CONFIG"

# ── 9. Ghi sổ: SỐ do chính script đo (§N-bis-2) ─────────────────────────────
python3 - "$LOCK" "$OUT" "$TREE" "$PATCH" "${CO_CMAKE[@]}" <<'PY'
import hashlib, json, os, sys, datetime
lock_path, bin_path, tree, patch_path, co = sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4], sys.argv[5:]
lock = json.load(open(lock_path))
h = hashlib.sha256()
with open(bin_path, 'rb') as f:
    for k in iter(lambda: f.read(1 << 20), b''):
        h.update(k)
ten = os.path.basename(bin_path)
lock.update({
    "cay_nguon": tree,
    "ban_va": {os.path.basename(patch_path): hashlib.sha256(open(patch_path, 'rb').read()).hexdigest()},
    "co_cmake": co,
    "ngay_dong_goi": datetime.date.today().isoformat(),
    "sha256": {ten: h.hexdigest()},
    "kich_thuoc": {ten: os.path.getsize(bin_path)},
})
with open(lock_path, 'w') as f:
    json.dump(lock, f, ensure_ascii=False, indent=2)
    f.write('\n')
print(f"{ten}: {os.path.getsize(bin_path)} byte · sha256 {h.hexdigest()}")
PY
