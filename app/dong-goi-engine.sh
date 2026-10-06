#!/bin/bash
# ═══════════════════════════════════════════════════════════════════════════════════════════════
# GÓI ENGINE VÀO BẢN CÀI — chạy TRƯỚC khi dựng .dmg
# ═══════════════════════════════════════════════════════════════════════════════════════════════
#
# VÌ SAO CẦN FILE NÀY: `app/src-tauri/src/lib.rs` tìm engine ở ba nơi, và nơi thứ hai là thư mục
# tài nguyên của bản cài (`resources/engine`). Nếu bản cài không mang engine theo thì app cài
# xong mở lên là một cái vỏ: bấm gì cũng báo «không tìm thấy engine». Đây đúng là lỗi V1 đã ghi
# trong sổ cho bản Windows — và nó đúng y hệt với macOS.
#
# ═══════════════════════════════════════════════════════════════════════════════════════════════
# GÓI CÁI GÌ, BỎ CÁI GÌ
# ═══════════════════════════════════════════════════════════════════════════════════════════════
# Thư mục `engine/` trên máy phát triển nặng 3,7 GB, nhưng phần lớn là đồ ĐO ĐẠC chứ không phải
# đồ chạy: `bench/` 1,5 GB (ảnh chụp dấu vân pixel, kết quả đo corpus), `config/imported/` 1 GB
# (ảnh người dùng đã nạp vào máy này). Người cài app không cần một byte nào trong đó.
#
# GÓI:  retouch/ server/ tools/ bootstrap.py  ← mã engine
#       models/                                ← 636 MB, KHÔNG BỎ ĐƯỢC: thiếu là mất dò khuôn
#                                                mặt, tách chủ thể, xoá vật thể bằng AI
#       config/tuning.json config/presets/     ← 142 núm chỉnh + preset dựng sẵn
#       .venv/                                 ← 578 MB thư viện Python (OpenCV, MediaPipe…)
# BỎ:   bench/ tests/ config/imported/ config/design/ baseline/ *.md __pycache__ *.pyc
#
# ═══════════════════════════════════════════════════════════════════════════════════════════════
# CÁI BẪY CỦA .venv: SYMLINK TRỎ RA NGOÀI MÁY
# ═══════════════════════════════════════════════════════════════════════════════════════════════
# `.venv/bin/python3` KHÔNG phải một chương trình — nó là lối tắt trỏ tới Python trên máy dev
# (giờ là framework 3.12 của python.org, hoặc brew). Chép nguyên lối tắt vào bản cài thì máy
# khách không có đúng Python đó ở đúng chỗ đó là lối tắt trỏ vào hư không, app im lặng không
# chạy. Nên script này THAY lối tắt bằng script mồi: trỏ PYTHONPATH vào site-packages trong gói
# rồi exec Python 3.12 của bộ cài (/Library/Frameworks — file «CAI PYTHON 3.12.pkg» trong DMG).
# `pyvenv.cfg` bị XOÁ khỏi gói: mồi không đi qua bộ máy venv nên file đó vô dụng — và sự vắng
# mặt của nó chính là dấu hiệu để lib.rs phân biệt «payload bản cài» với «venv máy dev» khi
# kiểm sớm framework 3.12 (xem spawn() trong lib.rs).
#
# Dùng: bash app/dong-goi-engine.sh
set -euo pipefail

GOC="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
NGUON="$GOC/engine"
DICH="$GOC/app/src-tauri/engine-payload"

echo "▸ Dọn gói cũ…"
rm -rf "$DICH"
mkdir -p "$DICH"

echo "▸ Chép mã engine…"
for m in retouch server tools bootstrap.py; do
  cp -R "$NGUON/$m" "$DICH/$m"
done

echo "▸ Chép mô hình AI (636 MB — lâu nhất ở bước này)…"
cp -R "$NGUON/models" "$DICH/models"

echo "▸ Chép cấu hình…"
mkdir -p "$DICH/config"
cp "$NGUON/config/tuning.json" "$DICH/config/tuning.json"
cp -R "$NGUON/config/presets" "$DICH/config/presets"
# HM-KT-19: sổ lịch sử preset (`presets/.lich-su/`) là lịch sử của MÁY ĐÓNG GÓI, không phải
# «preset dựng sẵn» — không đi theo bản cài. Máy khách tự có sổ của mình từ lần lưu đầu.
rm -rf "$DICH/config/presets/.lich-su"

echo "▸ Chép thư viện Python (578 MB)…"
# Sân build có thể trỏ .venv về kho dev. Chép NỘI DUNG để không mang symlink nguồn
# vào payload; các bước bỏ pip/đổi Python bên dưới tuyệt đối không được chạm nguồn.
mkdir -p "$DICH/.venv"
cp -R "$NGUON/.venv/." "$DICH/.venv/"
if [ "$(cd "$NGUON/.venv" && pwd -P)" = "$(cd "$DICH/.venv" && pwd -P)" ]; then
  echo "✗ Payload .venv trỏ về nguồn — dừng trước mọi bước dọn/ghi."
  exit 1
fi
# pyvenv.cfg trỏ vào Python máy dev — vô nghĩa trên máy khách (mồi tự trỏ framework), và phải
# VẮNG MẶT để lib.rs nhận diện payload bản cài (xem chú thích đầu file).
rm -f "$DICH/.venv/pyvenv.cfg"

echo "▸ Dựng mồi chạy Python (thay lối tắt trỏ ra ngoài máy)…"
# HAI CÁCH ĐÃ THỬ VÀ THẤT BẠI, ghi lại để không ai làm lại:
#
#   1. CHÉP THẲNG file python3 của Xcode sang. Gãy ngay: Python của Apple chỉ là cái vỏ mỏng,
#      nó nạp bộ khung Python nằm CẠNH nó theo đường tương đối (`@executable_path/../Python3`).
#      Tách khỏi chỗ cũ là «Library not loaded», app chết câm.
#   2. TRỎ LỐI TẮT về `/usr/bin/python3`. Chạy được nhưng KHÔNG thấy thư viện: `/usr/bin/python3`
#      bản thân nó cũng là vỏ chuyển tiếp, nó nhảy sang Python thật trong Xcode và ĐÁNH MẤT ngữ
#      cảnh venv — `import cv2` báo không có, dù cv2 nằm ngay trong gói.
#
# CÁCH CHẠY ĐƯỢC: một script mồi. Nó tự tìm thư mục gói theo vị trí của chính nó, chỉ đường cho
# Python tới kho thư viện, rồi gọi Python 3.12 của bộ cài (python.org .pkg, kèm trong DMG).
#
# VÌ SAO KHÔNG còn rơi về /usr/bin/python3 (đổi 19/08, đợt venv 3.9 → 3.12):
#   1. SAI ABI: site-packages trong gói giờ là cp312 — /usr/bin/python3 là 3.9, import cv2 nổ
#      «incompatible architecture/ABI» khó hiểu hơn nhiều so với một câu chỉ đường.
#   2. /usr/bin/python3 là VỎ XCRUN: máy chưa cài Command Line Tools sẽ bật hộp thoại cài CLT
#      ngay lần mở app đầu — chính là bug «app đòi tải Python» Đại ca báo 19/08.
# Thiếu framework thì exit 86 với MỘT câu tiếng người chỉ vào file pkg trong DMG. Phía app (22/08,
# SH-03): lib.rs kiểm framework TRƯỚC khi spawn và dịch cả mã 86 (vongdoi::EXIT_NO_PYTHON312 —
# đổi số ở đây phải đổi bên đó) thành lý do `no_python312`; Header hiện «Chưa cài Python 3.12»
# + nút «Mở bộ cài Python» ngay cạnh chip đỏ. (Không có component BackendGate nào — sổ cũ ghi sai.)
rm -f "$DICH/.venv/bin/python" "$DICH/.venv/bin/python3" "$DICH/.venv/bin/python3.9" "$DICH/.venv/bin/python3.12"
cat > "$DICH/.venv/bin/python3" <<'SH'
#!/bin/sh
# Mồi chạy Python cho bản cài — xem app/dong-goi-engine.sh để biết vì sao không dùng lối tắt.
DIR="$(cd "$(dirname "$0")/.." && pwd)"
# SKY_ENGINE_PYTHON: cửa cho máy DEV (smoke test của dong-goi-engine.sh) trỏ một Python 3.12
# khác chỗ (brew). Máy người dùng không bao giờ đặt biến này — đi thẳng framework của bộ cài.
PY="${SKY_ENGINE_PYTHON:-/Library/Frameworks/Python.framework/Versions/3.12/bin/python3}"
if [ ! -x "$PY" ]; then
  echo "SKY Engine: chua cai Python 3.12 — mo file «CAI PYTHON 3.12.pkg» trong bo cai .dmg roi mo lai app." >&2
  exit 86
fi
PYTHONPATH="$DIR/lib/python3.12/site-packages${PYTHONPATH:+:$PYTHONPATH}"
export PYTHONPATH
# CẤM ghi .pyc: engine chạy từ TRONG bundle .app đã ký — Python mà ghi __pycache__ vào
# site-packages là phá seal codesign («a sealed resource is missing or invalid», dính thật
# 21/08 ngay trên máy dev sau một cú smoke test). Trên máy người dùng thì đó còn là rác ghi
# thẳng vào /Applications. Giá phải trả chỉ là compile bytecode trong RAM mỗi lần mở (~1-2 s).
export PYTHONDONTWRITEBYTECODE=1
exec "$PY" "$@"
SH
chmod +x "$DICH/.venv/bin/python3"
ln -s python3 "$DICH/.venv/bin/python"

echo "▸ Vứt rác biên dịch và đồ đo…"
find "$DICH" -name "__pycache__" -type d -prune -exec rm -rf {} + 2>/dev/null || true
find "$DICH" -name "*.pyc" -delete 2>/dev/null || true
find "$DICH" -name "*.md" -delete 2>/dev/null || true
find "$DICH" -name ".DS_Store" -delete 2>/dev/null || true
# pip/setuptools chỉ dùng lúc CÀI thư viện, bản chạy không cần — bỏ đi nhẹ được vài chục MB.
rm -rf "$DICH/.venv/lib/python3.12/site-packages/pip" \
       "$DICH/.venv/lib/python3.12/site-packages/pip-"* \
       "$DICH/.venv/lib/python3.12/site-packages/setuptools" \
       "$DICH/.venv/lib/python3.12/site-packages/setuptools-"* 2>/dev/null || true
# mlx mang theo header C++ (include/, 2,9 MB) và file cmake (share/) — đồ để BIÊN DỊCH phần mềm
# khác dựa trên mlx, bản chạy không đụng tới. GIỮ LẠI `lib/` nguyên vẹn: `mlx.metallib` +
# `libmlx.dylib` trong đó là chính cái GPU chạy. Phản biện 07/08 xác nhận mlx không có symlink
# nào nên bước sửa symlink phía trên không đụng nó.
rm -rf "$DICH/.venv/lib/python3.12/site-packages/mlx/include" \
       "$DICH/.venv/lib/python3.12/site-packages/mlx/share" 2>/dev/null || true

echo "▸ Thử chạy engine bằng chính Python vừa gói…"
# Máy dev thường KHÔNG có framework python.org (brew ở /opt/homebrew) — smoke test mượn nó qua
# cửa SKY_ENGINE_PYTHON của shim. Cùng cp312 nên site-packages trong gói nạp y hệt máy user.
SMOKE_PY=""
if [ ! -x "/Library/Frameworks/Python.framework/Versions/3.12/bin/python3" ]; then
  for UNG_VIEN in /opt/homebrew/opt/python@3.12/bin/python3.12 /usr/local/opt/python@3.12/bin/python3.12; do
    [ -x "$UNG_VIEN" ] && SMOKE_PY="$UNG_VIEN" && break
  done
  [ -n "$SMOKE_PY" ] || { echo "✗ máy này không có Python 3.12 nào để thử gói (cài brew python@3.12 hoặc pkg python.org)"; exit 1; }
fi
SKY_ENGINE_PYTHON="$SMOKE_PY" "$DICH/.venv/bin/python3" -c "
import sys; sys.path.insert(0, '$DICH')
from retouch import pipeline
print('   engine nạp được, phiên bản Python', sys.version.split()[0])
"

# Dọn __pycache__ LẦN HAI, sau smoke test: chính cú smoke phía trên từng sinh lại 15 thư mục
# __pycache__ vào gói ĐÃ dọn (bắt được 21/08 khi chúng theo payload vào bundle ký). Shim mới đã
# PYTHONDONTWRITEBYTECODE=1 nên về lý là hết — dòng này là lưới cho ai sửa shim mà quên.
find "$DICH" -name "__pycache__" -type d -prune -exec rm -rf {} + 2>/dev/null || true

echo "✓ Xong. Gói nằm ở: $DICH  ($(du -sh "$DICH" | cut -f1))"

# Giữ lại file ghi chú (vào git) để thư mục luôn tồn tại sau khi dọn — xem nội dung của chính nó.
# 17/09: trên máy mà `/usr/bin/git` là shim xcrun chết (chưa đồng ý licence Xcode), bản cũ của dòng
# này ghi ĐÈ file thành 0 byte (redirect mở file trước khi git kịp hỏng) — file rỗng ấy đã lọt vào
# DMG 1.8. Nay ghi ra file tạm, chỉ chép khi có nội dung; thử cả git của Xcode.
GHI_TAM="$(mktemp)"
for GIT_THU in git /Applications/Xcode.app/Contents/Developer/usr/bin/git; do
  "$GIT_THU" -C "$GOC" show HEAD:app/src-tauri/engine-payload/GHI-CHU.md > "$GHI_TAM" 2>/dev/null || true
  [ -s "$GHI_TAM" ] && break
done
if [ -s "$GHI_TAM" ]; then cp "$GHI_TAM" "$DICH/GHI-CHU.md"; else echo "⚠ không lấy được GHI-CHU.md từ git — giữ thư mục bằng file rỗng" >&2; : > "$DICH/GHI-CHU.md"; fi
rm -f "$GHI_TAM"
