#!/bin/bash
#
# Tải installer Python 3.12.10 (python.org, universal2) về src-tauri/installer/ để make-dmg.sh
# nhét vào DMG làm mục «CAI PYTHON 3.12.pkg».
#
# VÌ SAO 3.12.10 mà không phải mới hơn (đừng "tiện tay" nâng):
#   • Ghim của engine (bootstrap.py): numpy 2.0.2 / scipy 1.13.1 / scikit-image 0.24.0 /
#     onnxruntime 1.19.2 — TẤT CẢ chỉ có wheel tới cp312 (đã query PyPI 18/08/2026).
#     Python 3.13+ là engine chết ImportError ngay khi mở app.
#   • 3.12.10 là bản 3.12 CUỐI CÙNG còn phát hành installer .pkg (3.12.11+ chỉ có source).
#
# Pkg có chữ ký + notarize của Python Software Foundation — kiểm bên dưới trước khi tin.
set -euo pipefail

GOC="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DICH="$GOC/src-tauri/installer"
mkdir -p "$DICH"

URL="https://www.python.org/ftp/python/3.12.10/python-3.12.10-macos11.pkg"
FILE="$DICH/python-3.12.10-macos11.pkg"
BYTES_MONG_DOI=45720356   # content-length đo thật 18/08/2026
# SHA256 ghim sau lần tải đầu tiên đã kiểm chữ ký (shasum -a 256 "$FILE") — trống = chưa ghim:
SHA256_GHIM="8373e58da4ea146b3eb1c1f9834f19a319440b6b679b06050b1f9ee3237aa8e4"

if [ ! -f "$FILE" ]; then
  echo "→ tải $URL"
  curl -fL --retry 3 -o "$FILE.tmp" "$URL"
  mv "$FILE.tmp" "$FILE"
fi

THUC_TE=$(stat -f %z "$FILE")
if [ "$THUC_TE" != "$BYTES_MONG_DOI" ]; then
  echo "✗ kích thước lạ: $THUC_TE byte (mong đợi $BYTES_MONG_DOI) — xoá file và tải lại" >&2
  exit 1
fi

if [ -n "$SHA256_GHIM" ]; then
  echo "$SHA256_GHIM  $FILE" | shasum -a 256 -c - >/dev/null || {
    echo "✗ SHA256 không khớp ghim — file đã bị thay đổi trên đường truyền?" >&2
    exit 1
  }
fi

pkgutil --check-signature "$FILE" | grep -q "Python Software Foundation" || {
  echo "✗ chữ ký không phải của Python Software Foundation — không dùng" >&2
  exit 1
}

echo "✓ $FILE sẵn sàng ($THUC_TE byte, chữ ký PSF hợp lệ)"
