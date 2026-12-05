#!/bin/bash
#
# Đóng DMG 4 MỤC cho bộ cài macOS (19/08) — tauri KHÔNG làm được việc này: DmgConfig chỉ có
# 5 field (nền + 3 vị trí), không nhét thêm file nào vào DMG, không có hook sau bundle. Nên
# targets của tauri.conf.json chỉ còn ["app"], và script này nhận .app rồi tự dựng DMG:
#
#     ① SKY Engine.app          ② Applications (symlink — kéo ① vào đây)
#     ③ CAI PYTHON 3.12.pkg     ④ HUONG DAN.rtfd (README dạng note, mở TextEdit)
#
# Release procedure (docs/PHAT-HANH.md §3–§4): build the .app in the yard /tmp/sky-build, run the
# .app gates, then run this repo copy with SKY_APP_PATH pointing at the yard's .app:
#     SKY_APP_PATH="$SAN/app/src-tauri/target/release/bundle/macos/SKY Engine.app" bash app/scripts/make-dmg.sh
# (`npm run desktop:dmg` builds inside the repo tree, where the system blocks clonefile.)
# Lần đầu chạy từ terminal, macOS sẽ hỏi quyền Automation điều khiển Finder (osascript đặt vị
# trí icon) — bấm cho phép một lần. Headless/CI không có Finder thì bước osascript sẽ treo:
# script này là đồ chạy trên máy dev có màn hình.
set -euo pipefail

GOC="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"           # app/
# SKY_APP_PATH: the .app built in the yard outside the repo. The system blocks bulk writes into the
# repo tree (tauri build, cp -R and rsync of the 1.5 GB .app are all killed midway), so the .app is
# never copied back. Staging is a mktemp outside the repo. Unset, the repo's target/ path is used.
APP="${SKY_APP_PATH:-$GOC/src-tauri/target/release/bundle/macos/SKY Engine.app}"
PKG="$GOC/src-tauri/installer/python-3.12.10-macos11.pkg"
NEN="$GOC/src-tauri/dmg-background.png"
# The version is READ from tauri.conf.json, never typed here: a hard-coded volume and .dmg name
# once gave four different builds the same name. `phien-ban.mjs` keeps the six places that declare
# the number in step; this script only reads it.
# Rút còn X.Y cho tên hiển thị (2.1.0 → «2.1») — số đủ ba phần nằm trong Info.plist và manifest.
VER_DAY="$(node - "$GOC/src-tauri/tauri.conf.json" <<'NODE'
const { readFileSync } = require('node:fs');
const path = process.argv[2];
process.stdout.write(JSON.parse(readFileSync(path, 'utf8')).version);
NODE
)"
VER="$(printf '%s' "$VER_DAY" | cut -d. -f1,2)"
VOL="SKY Engine $VER"
# DMG name = «SKY Engine <X.Y>.dmg», with no date or time: every installer gets a new number
# (`phien-ban.mjs --minor`; docs/PHAT-HANH.md §5-bis), so the number alone tells builds apart.
# «Which build, built when» is answered by the build stamp in the binary, `/health.build` and About.
OUT="$GOC/../releases/SKY Engine $VER.dmg"
mkdir -p "$(dirname "$OUT")"

# QUÊN NÂNG SỐ THÌ DỪNG, ĐỪNG ĐÈ. Từ khi tên file bỏ ngày giờ, dựng lại mà quên
# `phien-ban.mjs --minor` là ghi đè thẳng lên bản cài đang phát hành — mất luôn cái bản mà máy
# khách đang cầm và đang được `updates.json` trỏ tới. Ép nâng số, hoặc nói rõ là cố ý đè.
if [ -f "$OUT" ] && [ "${GHI_DE_BAN_CU:-0}" != "1" ]; then
  echo "✗ Đã có sẵn: $OUT"
  echo "  Bản cài mới phải mang số mới — chạy:  node app/scripts/phien-ban.mjs --minor"
  echo "  rồi BUILD LẠI (số nằm trong binary + Info.plist + engine), sau đó chạy lại script này."
  echo "  Cố ý đè bản cũ (dựng lại đúng số ấy):  GHI_DE_BAN_CU=1 bash app/scripts/make-dmg.sh"
  exit 1
fi

[ -d "$APP" ] || { echo "✗ thiếu $APP — chạy npm run desktop:build trước"; exit 1; }
[ -f "$PKG" ] || { echo "✗ thiếu $PKG — chạy bash app/dong-goi-python.sh trước"; exit 1; }
# The background is not in git (the repo's *.PNG rule) and is REDRAWN every run: its subtitle
# prints the version read from tauri.conf.json. An old background on disk carries the old number,
# so «draw only when missing» would ship a DMG whose background names the wrong version.
"$GOC/../engine/.venv/bin/python" "$GOC/scripts/ve-nen-dmg.py"

# Chỉ nhả volume ĐÚNG bản sắp dựng; nếu đang bận thì dừng, không cưỡng bức.
# Boss có thể đang chạy bản cũ từ DMG. Manifest dùng mountpoint riêng nên không cần tháo nó.
if [ -d "/Volumes/$VOL" ]; then
  hdiutil detach "/Volumes/$VOL" || { echo "✗ $VOL đang bận — đóng cửa sổ/app của đúng bản này rồi thử lại."; exit 1; }
fi

# Guide: hand-written HTML → RTFD (a note that opens in TextEdit). It is short and written for studio
# users, not generated from developer docs.
echo "▸ Hướng dẫn HTML → RTFD (note mở TextEdit)…"
HTML="$GOC/src-tauri/huong-dan-ban-cai.html"
[ -f "$HTML" ] || { echo "✗ thiếu $HTML — nguồn của HUONG DAN.rtfd"; exit 1; }

STAGE="$(mktemp -d)"
RW_DIR="$(mktemp -d)"
# DỌN SÂN TẠM (31/08, audit M-7): trước đây mỗi lần đóng DMG rò ~2 GB trong /tmp (STAGE chứa
# trọn bản sao .app 1,5 GB + RW chứa ảnh DMG). 5 bản cài/ngày = ~10 GB rác. Bẫy này đăng ký
# DỌN khi script thoát — dù thoát bình thường, Ctrl-C, hay set -e bắt lỗi.
trap 'rm -rf "$STAGE" "$RW_DIR"' EXIT INT TERM
/usr/bin/textutil -convert rtfd -output "$STAGE/HUONG DAN.rtfd" "$HTML"

echo "▸ Xếp 4 mục vào sân dàn trang…"
cp -R "$APP" "$STAGE/SKY Engine.app"

# GÁC SEAL (21/08): một cú smoke-test là Python ghi __pycache__ vào TRONG bundle và seal
# codesign vỡ — DMG đóng từ app seal vỡ là bản cài Gatekeeper chê ngay trên máy khách. Dọn
# đúng loại rác đó khỏi bản CHÉP (bản gốc giữ nguyên làm bằng chứng), rồi bắt codesign phải
# xanh — đỏ thì DỪNG, vì mọi thứ sau bước này chỉ là đóng gói một cái app hỏng đẹp hơn.
find "$STAGE/SKY Engine.app" \( -name '__pycache__' -type d -prune -o -name '*.pyc' \) \
  -exec rm -rf {} + 2>/dev/null || true
if ! codesign -v --deep --strict "$STAGE/SKY Engine.app" 2>&1; then
  echo "✗ codesign ĐỎ trên app sắp vào DMG — app này đã bị sửa sau khi ký (không chỉ là .pyc)."
  echo "  Build lại (npm run desktop:build) rồi chạy lại script này; ĐỪNG chạy app giữa hai bước."
  exit 1
fi
echo "  ✓ codesign nguyên seal trên app sắp vào DMG"
cp "$PKG" "$STAGE/CAI PYTHON 3.12.pkg"
ln -s /Applications "$STAGE/Applications"
swift -target arm64-apple-macosx13.3 "$GOC/scripts/gan-icon-phu-dmg.swift" "$STAGE"
mkdir "$STAGE/.background"
cp "$NEN" "$STAGE/.background/nen.png"

# BẢN DÀN TRANG DỰ PHÒNG. Việc đặt icon phải nhờ Finder qua Apple event, và quyền đó là của
# TỪNG MÁY + từng tiến trình gọi: sau một lần khởi động lại máy nó có thể biến mất, trả về lỗi
# -1743 «Không được phép gửi các sự kiện Apple đến Finder» — đã xảy ra thật 20/08 ngay giữa một
# lượt đóng gói. Bố cục cuối cùng của Finder nằm gọn trong một file .DS_Store, nên bản đã duyệt
# được giữ trong repo: xin được quyền thì dàn trang tươi (và cập nhật lại file này), không xin
# được thì chép bản cũ vào — DMG vẫn ra đúng bố cục thay vì bốn icon xếp lung tung.
LAYOUT_MAU="$GOC/src-tauri/dmg-layout/DS_Store"

echo "▸ Dựng DMG đọc-ghi rồi dàn trang bằng Finder…"
RW="$RW_DIR/rw.dmg"
hdiutil create -volname "$VOL" -srcfolder "$STAGE" -fs HFS+ -format UDRW -ov "$RW" >/dev/null
hdiutil attach "$RW" -readwrite -noverify -noautoopen >/dev/null

# Toạ độ pt khớp app/scripts/ve-nen-dmg.py — đổi bên này phải đổi bên kia.
CO_QUYEN_FINDER=1
osascript -e 'tell application "Finder" to get name of home' >/dev/null 2>&1 || CO_QUYEN_FINDER=0

DS_SNAPSHOT="$RW_DIR/DS_Store.fresh"
if [ "$CO_QUYEN_FINDER" = "0" ]; then
  if [ -f "$LAYOUT_MAU" ]; then
    echo "  ⚠ không xin được quyền điều khiển Finder — dùng bản dàn trang đã duyệt trong repo."
    echo "    (muốn dàn trang tươi: System Settings → Privacy & Security → Automation → cho phép Finder)"
    cp "$LAYOUT_MAU" "$DS_SNAPSHOT"
  else
    echo "  ✗ không có quyền Finder và cũng không có bản dàn trang mẫu — DMG sẽ không có bố cục." >&2
  fi
else
osascript <<OSA
tell application "Finder"
  tell disk "$VOL"
    open
    delay 0.5
    set current view of container window to icon view
    set toolbar visible of container window to false
    set statusbar visible of container window to false
    -- Path bar ăn ~24pt vùng nội dung. Tắt được trên chính cửa sổ này thì tốt, nhưng đây là cài
    -- đặt của TỪNG MÁY nên máy người dùng vẫn có thể bật: nền đã chừa lề đáy an toàn cho ca đó.
    try
      set pathbar visible of container window to false
    end try
    -- 548 = 520 (vùng nội dung, đúng chiều cao nền) + 28 (thanh tiêu đề). Finder dán nền vào
    -- góc trên-trái VÙNG NỘI DUNG và không co giãn: quên cộng 28 là chừa một dải trắng dưới
    -- đáy cửa sổ (đã xảy ra thật, ảnh 20/08). Bốn vị trí dưới đây khớp từng số với ve-nen-dmg.py.
    set the bounds of container window to {200, 100, 900, 648}
    set vo to the icon view options of container window
    set arrangement of vo to not arranged
    set icon size of vo to 80
    set text size of vo to 11
    set shows icon preview of vo to false
    set background color of vo to {3598, 3598, 3598}
    set background picture of vo to (POSIX file "/Volumes/$VOL/.background/nen.png" as alias)
    set position of item "SKY Engine.app" of container window to {185, 224}
    set position of item "Applications" of container window to {515, 224}
    set position of item "CAI PYTHON 3.12.pkg" of container window to {102, 408}
    set position of item "HUONG DAN.rtfd" of container window to {432, 408}
    update without registering applications
    delay 2
    close
  end tell
end tell
OSA
  sync
  sleep 1
  # Chụp lại .DS_Store NGAY SAU khi Finder ghi xong, TRƯỚC KHI hdiutil detach: trên macOS 26/27,
  # quá trình detach kích Finder ghi đè lại icvp mặc định (iconSize=48, backgroundType=0, mất nền).
  if [ -f "/Volumes/$VOL/.DS_Store" ]; then
    cp "/Volumes/$VOL/.DS_Store" "$DS_SNAPSHOT"
  fi
fi

sync
hdiutil detach "/Volumes/$VOL" >/dev/null

# Gắn lại chỉ ở mức hệ thống (-nobrowse, Finder không đụng tới) để nạp .DS_Store sạch đã chụp,
# chặn dứt điểm lỗi Finder ghi đè mất ảnh nền lúc detach; đồng thời lưu làm bản mẫu trong repo.
if [ -f "$DS_SNAPSHOT" ]; then
  MNT_FIX="$RW_DIR/mnt-fix"
  mkdir -p "$MNT_FIX"
  hdiutil attach "$RW" -readwrite -nobrowse -noautoopen -noverify -mountpoint "$MNT_FIX" >/dev/null
  cp "$DS_SNAPSHOT" "$MNT_FIX/.DS_Store"
  sync
  hdiutil detach "$MNT_FIX" >/dev/null
  if [ "$CO_QUYEN_FINDER" = "1" ]; then
    mkdir -p "$(dirname "$LAYOUT_MAU")"
    cp "$DS_SNAPSHOT" "$LAYOUT_MAU"
  fi
fi

# CHI_THU_LAYOUT=1: gắn lại RW để người kiểm nhìn/chụp cửa sổ Finder mà không cần nén UDZO.
if [ "${CHI_THU_LAYOUT:-0}" = "1" ]; then
  hdiutil attach "$RW" -readonly -noverify -noautoopen >/dev/null
  echo "✓ Đã dàn trang xong, volume mount chỉ đọc tại /Volumes/$VOL (RW: $RW)"
  echo "  Kiểm xong thì:  hdiutil detach \"/Volumes/$VOL\""
  exit 0
fi

echo "▸ Nén UDZO…"
rm -f "$OUT"
hdiutil convert "$RW" -format UDZO -imagekey zlib-level=9 -o "$OUT" >/dev/null
swift -target arm64-apple-macosx13.3 "$GOC/scripts/gan-icon-dmg.swift" "$OUT" "$GOC/../assets/dmg-installer.icns"
python3 "$GOC/scripts/tukiem/kiem-bocuc-dmg.py" --dmg "$OUT"
echo "✓ $OUT ($(du -h "$OUT" | cut -f1 | tr -d ' '))"
# Dấu build của binary vừa đóng — in ra để ghi vào sổ cạnh tên DMG.
# BƯỚC ⑦ TỰ ĐỘNG: sinh `updates.json` cạnh .dmg — version + seq + build + url + notes + sha256 đều lấy
# trực tiếp từ bản vừa dựng và repo GitHub Releases. Thiếu `build`/`seq` là LỖI dừng lô.
node "$GOC/scripts/sinh-updates-json.mjs" "$OUT" || { echo "✗ không sinh được updates.json — DMG đã có nhưng manifest hỏng; chạy tay: node app/scripts/sinh-updates-json.mjs \"$OUT\""; exit 2; }

DAU_BUILD="$(strings "$STAGE/SKY Engine.app/Contents/MacOS/retouch-engine" 2>/dev/null | grep -oE '[0-9a-f]{7,12}\+? 20[0-9]{2}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}' | head -1 || true)"
[ -n "$DAU_BUILD" ] && echo "  dấu build trong binary: $DAU_BUILD"
