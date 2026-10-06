#!/usr/bin/env bash
# Đặt binary `whisper-cli` vào app/src-tauri/binaries/ để Tauri đóng gói kèm (bundle.externalBin)
# cho mũi PHỤ ĐỀ TỰ ĐỘNG của workspace Fast Cut — viết theo khuôn dong-goi-ytdlp.sh.
#
# Có sẵn thì bỏ qua, thiếu thì DỰNG (không có bản tải sẵn cho macOS arm64 — xem
# src-tauri/binaries/build-whisper-macos.sh để biết vì sao), cuối cùng bắt binary tự chứng minh nó
# CHẠY, rồi ghi sha256 + ngày vào whisper.lock.json (file lock VÀO git, binary thì KHÔNG).
#
# ⚠️ MODEL KHÔNG ĐI THEO ĐƯỜNG NÀY. Nếp MiniMax: weights không bao giờ vào bản cài. Model
# PhoWhisper-medium (1,5 GiB) tải về appDataDir lần dùng đầu — manifest ghim ở
# src/cut/services/whisperModels.ts, tải bằng lệnh Rust `whisper_tai_model`.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
DEST="$HERE/src-tauri/binaries"
mkdir -p "$DEST"

BIN="$DEST/whisper-cli-aarch64-apple-darwin"

if [ -f "$BIN" ]; then
  echo "✓ đã có whisper-cli-aarch64-apple-darwin"
else
  echo "… dựng whisper.cpp từ nguồn (cmake + Metal, vài phút)"
  bash "$DEST/build-whisper-macos.sh"
fi

# Chứng minh nó CHẠY — không chỉ tồn tại. whisper-cli không có `--version`; `--help` trả về mã 0
# và in dòng usage, đủ để bắt một file tải đứt hoặc một binary sai kiến trúc.
if ! "$BIN" --help >/dev/null 2>&1; then
  echo "✗ whisper-cli không chạy được trên máy này"; exit 1
fi
echo "whisper-cli: chạy được (--help mã 0)"

python3 - "$BIN" <<'PY'
import hashlib, json, os, subprocess, sys, datetime
bin_path = sys.argv[1]
def sha(p):
    h = hashlib.sha256()
    with open(p, 'rb') as f:
        for chunk in iter(lambda: f.read(1 << 20), b''):
            h.update(chunk)
    return h.hexdigest()
here = os.path.dirname(bin_path)
lock = {
    "$comment": "Sổ ghim whisper-cli — binary KHÔNG vào git, file này thì có. Model KHÔNG ghim ở đây (xem src/cut/services/whisperModels.ts).",
    "nguon": "https://github.com/ggml-org/whisper.cpp",
    "tag": "v1.9.3",
    "giay_phep": "MIT",
    "cong_thuc": "build-whisper-macos.sh",
    "co_cmake": [
        "-DCMAKE_BUILD_TYPE=Release",
        "-DCMAKE_OSX_DEPLOYMENT_TARGET=11.0",
        "-DGGML_METAL=ON",
        "-DGGML_METAL_EMBED_LIBRARY=ON",
        "-DBUILD_SHARED_LIBS=OFF",
        "-DWHISPER_BUILD_TESTS=OFF",
        "-DWHISPER_BUILD_SERVER=OFF",
    ],
    "ngay_dong_goi": datetime.date.today().isoformat(),
    "sha256": {os.path.basename(bin_path): sha(bin_path)},
    "kich_thuoc": {os.path.basename(bin_path): os.path.getsize(bin_path)},
}
out = os.path.join(here, "whisper.lock.json")
with open(out, "w") as f:
    json.dump(lock, f, ensure_ascii=False, indent=2)
    f.write("\n")
print("✓ ghi", out)
PY
