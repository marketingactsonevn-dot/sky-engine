#!/bin/bash
# Chờ máy RẢNH (không phím/chuột ≥ $1 giây) và màn hình KHÔNG khoá — rồi thoát 0. Hết hạn $2 giây ⇒ thoát 1.
# Dùng trước mọi lượt đo native ban đêm: cửa sổ đo luôn-nổi không được bật lên giữa lúc Boss đang dùng máy.
can="${1:-600}"; han="${2:-30000}"; t0=$(date +%s)
ranh() { ioreg -c IOHIDSystem | awk '/HIDIdleTime/ {print int($NF/1000000000); exit}'; }
# Boss xem video (Chrome «Video Wake Lock») thì không chạm phím mà vẫn đang nhìn màn hình ⇒ chưa phải rảnh.
video() { pmset -g assertions | grep -v caffeinate | grep -ciE "Video Wake Lock|NoDisplaySleepAssertion.*(video|media)"; }
khoa() { python3 -c "import subprocess,plistlib;d=plistlib.loads(subprocess.run(['ioreg','-n','Root','-d1','-a'],capture_output=True).stdout);print(1 if d['IOConsoleUsers'][0].get('CGSSessionScreenIsLocked',False) else 0)"; }
# Boss cho phép chạy ngay (lệnh trong chat) ⇒ `touch /private/tmp/sky-cho-ranh-boss-cho-phep`; cờ có hạn 3 giờ.
cho_phep() { f=/private/tmp/sky-cho-ranh-boss-cho-phep; [ -f "$f" ] && [ $(( $(date +%s) - $(stat -f %m "$f") )) -lt 10800 ]; }
# Boss CẤM chạy native lượt này (lệnh trong chat 27/09 01:3x: «ko cần chạy, ghi vào nợ») ⇒ `touch /private/tmp/sky-cho-ranh-boss-cam`.
if [ -f /private/tmp/sky-cho-ranh-boss-cam ]; then echo "Boss: không chạy native lượt này — ghi nợ ($(date +%H:%M:%S))"; exit 1; fi
while :; do
  [ -f /private/tmp/sky-cho-ranh-boss-cam ] && { echo "Boss: không chạy native — ghi nợ"; exit 1; }
  cho_phep && { echo "Boss cho phép chạy ngay — $(date +%H:%M:%S)"; exit 0; }
  r=$(ranh); k=$(khoa)
  v=$(video)
  # Có khoá video (tab Chrome phát dở) thì đòi rảnh ≥ 60 phút — không ai xem video mà một giờ không chạm máy.
  if [ "$k" = 0 ] && [ "${r:-0}" -ge "$can" ] && { [ "${v:-0}" = 0 ] || [ "${r:-0}" -ge 3600 ]; }; then echo "rảnh ${r}s, không khoá — $(date +%H:%M:%S)"; exit 0; fi
  [ $(( $(date +%s) - t0 )) -ge "$han" ] && { echo "hết hạn chờ — rảnh ${r}s khoá $k video $v $(date +%H:%M:%S)"; exit 1; }
  sleep 30
done
