#!/bin/bash
# KHOÁ VIỆC NẶNG (18/09): native build/đo, suy luận model, bộ ảnh nặng — MỘT việc một lúc trên máy Boss.
# Dùng:  nang.sh <nhãn> <giây-tối-đa> -- <lệnh…>
# Khoá = thư mục (mkdir nguyên tử). Nhả trong trap ở MỌI đường ra. Khoá mồ côi (> 3 giờ, chủ đã chết) tự dọn.
KHOA=/tmp/sky-viec-nang.lock
NHAN="$1"; HAN="$2"; shift 2; [ "$1" = "--" ] && shift
DOI=0
while ! mkdir "$KHOA" 2>/dev/null; do
  CHU=$(cat "$KHOA/pid" 2>/dev/null)
  if [ -n "$CHU" ] && ! kill -0 "$CHU" 2>/dev/null; then rm -rf "$KHOA"; continue; fi
  sleep 5; DOI=$((DOI+5))
  if [ $DOI -ge 5400 ]; then echo "nang.sh: chờ khoá quá 90 phút (chủ: $(cat "$KHOA/nhan" 2>/dev/null)) — bỏ" >&2; exit 97; fi
done
echo $$ > "$KHOA/pid"; echo "$NHAN $(date +%T)" > "$KHOA/nhan"
trap 'rm -rf "$KHOA"' EXIT
trap 'exit 130' INT TERM
echo "[nang] $NHAN — giữ khoá từ $(date +%T) (chờ ${DOI}s), hạn ${HAN}s" >&2
perl -e 'alarm shift; exec @ARGV' "$HAN" "$@"
MA=$?
echo "[nang] $NHAN — xong mã $MA lúc $(date +%T)" >&2
exit $MA
