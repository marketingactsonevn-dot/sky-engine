#!/usr/bin/env bash
# Đặt hai binary yt-dlp + deno vào app/src-tauri/binaries/ để Tauri đóng gói kèm (bundle.externalBin)
# cho workspace Download — viết theo khuôn dong-goi-ffmpeg.sh. Chạy từ gốc repo hoặc từ app/.
#
# VÌ SAO PHẢI CÓ CẢ DENO: yt-dlp cần một JS runtime để chạy yt-dlp-ejs — thiếu là YouTube gãy trên
# máy cài từ .dmg (máy dev có Node nên lúc dev không thấy gì sai). Đại ca chốt 15/08: chấp nhận
# nặng thêm ~40 MB. Bất biến của binaries/README.md: «cài lên máy Mac khác không cần Homebrew».
#
# Có sẵn thì bỏ qua, thiếu thì tải từ release chính thức, cuối cùng in --version để chứng minh nó
# CHẠY (một file tải đứt mạng vẫn là một file — phải bắt nó tự chứng minh), và ghi sha256 + ngày
# vào ytdlp.lock.json.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
DEST="$HERE/src-tauri/binaries"
mkdir -p "$DEST"

YTDLP="$DEST/yt-dlp-aarch64-apple-darwin"
DENO="$DEST/deno-aarch64-apple-darwin"
LOCK="$DEST/ytdlp.lock.json"
[ -f "$LOCK" ] || { echo "✗ thiếu $LOCK — không có version/hash để ghim"; exit 1; }

YTDLP_VER="$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["ytdlp"]["version"])' "$LOCK")"
YTDLP_SHA="$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["ytdlp"]["sha256"])' "$LOCK")"
DENO_VER="$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["deno"]["version"].split()[1])' "$LOCK")"
DENO_SHA="$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["deno"]["sha256"])' "$LOCK")"

kiem_hash() {
  local file="$1" expected="$2" actual
  actual="$(shasum -a 256 "$file" | awk '{print $1}')"
  if [ "$actual" != "$expected" ]; then
    echo "✗ sai SHA-256: $file"
    echo "  cần: $expected"
    echo "  có : $actual"
    exit 1
  fi
  echo "✓ hash khớp: $(basename "$file")"
}

DENO_TMP="$(mktemp -d)"
trap 'rm -rf "$DENO_TMP" "$YTDLP.download" "$DEST/deno.zip.download"' EXIT INT TERM

# yt-dlp_macos: binary PyInstaller universal2 (10.15+) từ release chính thức — KHÔNG phải bản
# Homebrew (bản đó là zipapp cần python3 của máy). Đổi tên theo lệ externalBin của Tauri.
if [ -f "$YTDLP" ]; then
  echo "✓ đã có yt-dlp-aarch64-apple-darwin"
  kiem_hash "$YTDLP" "$YTDLP_SHA"
else
  echo "… tải yt-dlp_macos $YTDLP_VER (~35 MB)"
  curl -fL --progress-bar -o "$YTDLP.download" \
    "https://github.com/yt-dlp/yt-dlp/releases/download/$YTDLP_VER/yt-dlp_macos"
  kiem_hash "$YTDLP.download" "$YTDLP_SHA"
  mv "$YTDLP.download" "$YTDLP"
  chmod +x "$YTDLP"
fi

# deno: bản arm64 macOS chính thức (MIT), giải nén lấy đúng một file.
if [ -f "$DENO" ]; then
  echo "✓ đã có deno-aarch64-apple-darwin"
  kiem_hash "$DENO" "$DENO_SHA"
else
  echo "… tải deno $DENO_VER (~40 MB nén)"
  curl -fL --progress-bar -o "$DEST/deno.zip.download" \
    "https://github.com/denoland/deno/releases/download/v$DENO_VER/deno-aarch64-apple-darwin.zip"
  unzip -q "$DEST/deno.zip.download" -d "$DENO_TMP"
  kiem_hash "$DENO_TMP/deno" "$DENO_SHA"
  mv "$DENO_TMP/deno" "$DENO"
  chmod +x "$DENO"
fi

# Chứng minh cả hai CHẠY — không chỉ tồn tại. `--version` fail là script fail (set -e).
echo "yt-dlp: $("$YTDLP" --version)"
"$DENO" --version | head -1

# Sổ ghim: sha256 + ngày đóng gói + phiên bản. Chip cảnh báo 45 ngày trong app đọc tuổi từ CHÍNH
# chuỗi phiên bản của yt-dlp (phiên bản của nó LÀ ngày phát hành) — file này là hồ sơ đóng gói để
# đối chiếu, không phải nguồn sự thật lúc chạy.
python3 - "$YTDLP" "$DENO" <<'PY'
import hashlib, json, subprocess, sys, datetime, os
ytdlp, deno = sys.argv[1], sys.argv[2]
def sha(p):
    h = hashlib.sha256()
    with open(p, 'rb') as f:
        for chunk in iter(lambda: f.read(1 << 20), b''):
            h.update(chunk)
    return h.hexdigest()
lock = {
    'packedAt': datetime.date.today().isoformat(),
    'ytdlp': {
        'version': subprocess.check_output([ytdlp, '--version'], text=True).strip(),
        'sha256': sha(ytdlp),
    },
    'deno': {
        'version': subprocess.check_output([deno, '--version'], text=True).splitlines()[0],
        'sha256': sha(deno),
    },
}
out = os.path.join(os.path.dirname(ytdlp), 'ytdlp.lock.json')
with open(out, 'w') as f:
    json.dump(lock, f, indent=2)
    f.write('\n')
print(f'✓ ghi {out}')
PY
