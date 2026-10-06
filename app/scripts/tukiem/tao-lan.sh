#!/bin/bash
# LÀN = git worktree (19/09, thay bản sao rsync của 18/09): /tmp/sky-lan2-<tên> trên nhánh lan/<tên> từ HEAD.
# Mọi thứ git IGNORE mà làn cần (node_modules, .venv, models, ảnh bench, Demo…) là SYMLINK về kho chính — CHỈ ĐỌC.
# Tích hợp: `git merge lan/<tên>` ở kho chính (3 chiều thật, có lịch sử).
set -euo pipefail
KHO="/Users/nguyenle/Documents/Code App/App SKY Engine"; G=/Applications/Xcode.app/Contents/Developer/usr/bin/git
TEN="$1"; DICH="/tmp/sky-lan2-$TEN"
$G -C "$KHO" worktree add -q -b "lan/$TEN" "$DICH" HEAD
cd "$KHO"
$G ls-files -z -o -i --exclude-standard --directory | while IFS= read -r -d '' e; do
  e="${e%/}"
  case "$e" in
    *__pycache__*|*.pytest_cache*|*.DS_Store|*.pyc|scratchpad-wf|scratchpad-wf/*|releases/*|_RAC*|tmp|tmp/*|logs|logs/*|.claude*|.agents*|app/dist|app/src-tauri/target*|app/src-tauri/engine-payload*) continue;;
  esac
  # `-L` cùng `-e`: symlink (kể cả symlink trỏ thư mục) đã có thì BỎ QUA. `ln -sn` (không lần theo): đích là symlink
  # tới thư mục thì `ln -s` thường sẽ đặt link MỚI vào BÊN TRONG thư mục ấy — chính cách `engine/models/models` tự trỏ
  # về mình đã mọc trong kho chính hai lần (19/09, 23/09 18:53) và làm mọi phép duyệt cây chết ELOOP.
  { [ -e "$DICH/$e" ] || [ -L "$DICH/$e" ]; } && continue
  mkdir -p "$(dirname "$DICH/$e")"; ln -sn "$KHO/$e" "$DICH/$e"
done
# Hậu kiểm: KHÔNG được có symlink nào trong kho chính trỏ về chính thư mục chứa nó.
VONG=$(find "$KHO" -maxdepth 4 -type l -not -path '*/node_modules/*' 2>/dev/null | while read -r l; do
  if [ "$(readlink "$l")" = "$(dirname "$l")" ]; then echo "$l"; fi; done)
[ -z "$VONG" ] || { echo "tao-lan: SYMLINK TỰ VÒNG trong kho chính — gỡ tay rồi chạy lại: $VONG" >&2; exit 3; }
echo "$DICH  (nhánh lan/$TEN @ $($G -C "$DICH" rev-parse --short HEAD))"
