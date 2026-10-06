#!/bin/bash
# ═══════════════════════════════════════════════════════════════════════════════════════════════
# ĐỐI CHỨNG CHO `check-engine-payload.mjs` — DỰNG MỘT CA «PAYLOAD CŨ» CÓ KIỂM SOÁT
# ═══════════════════════════════════════════════════════════════════════════════════════════════
#
# VÌ SAO CÓ FILE NÀY (ASTRA-AUD-008, 06/09/2026)
# ----------------------------------------------
# Audit nói cổng payload có thể cho lọt một file cùng tên khác byte. Câu ấy KHÔNG được phép chỉ
# là một suy luận đọc source, và cũng KHÔNG được chứng minh bằng cách phá gói thật (1,2 GB, thứ
# lượt dựng phát hành kế tiếp đang cần). Nên: clone gói thật bằng `cp -c` của APFS — tức thì,
# không tốn thêm một byte đĩa nào — rồi làm hỏng BẢN CLONE.
#
# CÁCH LÀM HỎNG đúng như ngoài đời: đổi nội dung một file `.py` trong gói rồi `touch -r` trả lại
# mtime cũ. Đó chính là dấu vết mà `tar -x`, `rsync -t`, `cp -p` hay một cú khôi phục từ bản lưu
# để lại — cùng tên, cùng tuổi, khác ruột.
#
# MƯỜI LƯỢT CHẠY, mỗi lượt một câu trả lời bắt buộc (đếm bằng số dòng ✱ dưới đây, đừng đếm tay —
# con số ở câu này đã sai một lần: nó ghi «TÁM» khi bảng đã có chín):
#   ① clone NGUYÊN VẸN      → cổng XANH   (bản clone là bản thế thân trung thực)
#   ② clone ĐÃ ĐỔI BYTE     → cổng ĐỎ     (phép so nội dung 06/09 bắt được, in đúng tên file)
#   ④ cùng TÊN, cùng CỠ, khác MỘT BYTE → ĐỎ (lý do phép so phải băm, không dừng ở `size`)
#   ③ phép MTIME cũ trên chính clone ② → XANH (chứng minh lỗ hổng audit nêu là CÓ THẬT)
#
# NĂM LƯỢT SAU — đối chứng của phép `.venv` (thứ phép byte cố ý mù):
#   ⑤ gói THIẾU mediapipe   → ĐỎ vì .venv   (mã Python không đổi một byte, sha256 vẫn xanh)
#   ⑥ gói LỆCH BẢN numpy    → ĐỎ vì .venv   (ca `pip install -U` rồi quên gói lại — ca mlx 19/08)
#   ⑦ hình dạng mồi hỏng    → ĐỎ vì .venv   (pyvenv.cfg quay lại + python3 thành lối tắt)
#   ⑨ bin/python trỏ ra ngoài → ĐỎ vì .venv (luật ấy cố ý NỚI cho .app — lượt này chứng minh
#                                            nới không phải bỏ)
#   ⑩ gói dựng trên Python khác → ĐỎ vì .venv (mồi chép cứng «python3.12» ở bốn chỗ trong
#                                            dong-goi-engine.sh, cây .venv thì chép nguyên trạng)
#   ⑧ trả clone lại nguyên  → XANH LẠI      (phanh: năm con đỏ trên không phải đỏ tồn dư)
#
# Dùng: bash app/scripts/fixture-payload-cu.sh
set -euo pipefail

GOC="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
THAT="$GOC/app/src-tauri/engine-payload"
CLONE="${TMPDIR:-/tmp}/sky-fixture-payload-$$"
NAN_NHAN="retouch/tuning.py"      # một file mã thật, nhỏ, luôn có mặt trong gói

don_dep() { rm -rf "$CLONE"; }
trap don_dep EXIT

[ -f "$THAT/server/serve.py" ] || { echo "✗ chưa có gói engine để clone — chạy dong-goi-engine.sh trước"; exit 1; }

echo "▸ Clone gói thật (APFS clonefile — không tốn đĩa, không đụng bản gốc)…"
# `-c` = clonefile. Rơi về chép thường trên hệ tệp không phải APFS.
cp -cR "$THAT" "$CLONE" 2>/dev/null || cp -R "$THAT" "$CLONE"

# ── BƯỚC A: cho clone thành một gói VỪA ĐÓNG, trung thực với mã ────────────────────────────────
# Gói thật trên đĩa có thể đang cũ hơn mã (luật: mỗi lần đổi engine là phải gói lại), mà
# fixture này đo PHÉP SO chứ không đo tình trạng gói hôm nay. Nên đồng bộ mọi file lệch trước —
# đúng việc `dong-goi-engine.sh` làm, chỉ khác là làm trên clone. `cmp -s` chỉ chép cái thật sự
# lệch, nên `models/` 636 MB gần như không bị đụng.
#
# CHÚ Ý MỘT HỆ QUẢ CỐ Ý: những file chép ở bước này mang mtime CỦA BÂY GIỜ, nên sau bước A cây
# clone luôn "tươi" hơn mọi file nguồn. Đó chính là điều kiện mà audit mô tả — «một file khác
# trong payload mới hơn file nguồn mới nhất» — và cũng là điều kiện có thật mỗi khi ai đó chép
# tay một file vào gói. Bước ③ đo phép mtime cũ TRONG đúng điều kiện ấy.
# Gói thành HÀM chứ không viết thẳng một lần (08/09): mã nguồn có thể ĐỔI GIỮA HAI LƯỢT — một
# lượt chạy đủ mười bước mất vài chục giây, thừa chỗ cho một cú lưu file (hoặc một agent khác
# đang sửa engine cùng lúc). Lượt ⑧ hỏi về `.venv`, KHÔNG hỏi về mã, nên nó gọi lại hàm này
# trước khi hỏi; nếu không, một cú sửa `retouch/pipeline.py` ở phút thứ hai làm ⑧ đỏ vì lý do
# chẳng liên quan và cả đối chứng thành vô nghĩa. Hàm chỉ chạm mã — nó KHÔNG đụng `.venv`.
dong_bo_ma() {
  DA_CHEP=0
  for cay in retouch server tools models config/presets; do
    [ -d "$GOC/engine/$cay" ] || continue
    while IFS= read -r -d '' f; do
      rel="${f#./}"
      a="$GOC/engine/$cay/$rel"; b="$CLONE/$cay/$rel"
      if ! cmp -s "$a" "$b" 2>/dev/null; then
        mkdir -p "$(dirname "$b")"; cp "$a" "$b"; DA_CHEP=$((DA_CHEP + 1))
      fi
    done < <( cd "$GOC/engine/$cay" && find . -type f ! -name "*.pyc" ! -name "*.md" \
                ! -name ".DS_Store" ! -path "*/__pycache__/*" -print0 )
    # File mã đã XOÁ khỏi nguồn mà gói cũ còn giữ: dong-goi-engine.sh dựng gói từ số không (`rm -rf`),
    # nên clone cũng bỏ — không thì ① đỏ vì gói cũ chứ không vì phép so.
    while IFS= read -r -d '' f; do
      rel="${f#./}"
      [ -e "$GOC/engine/$cay/$rel" ] || { rm -f "$CLONE/$cay/$rel"; DA_CHEP=$((DA_CHEP + 1)); }
    done < <( cd "$CLONE/$cay" && find . -type f ! -name "*.pyc" ! -name "*.md" \
                ! -name ".DS_Store" ! -path "*/__pycache__/*" -print0 )
  done
  for f in bootstrap.py config/tuning.json; do
    [ -f "$GOC/engine/$f" ] || continue
    cmp -s "$GOC/engine/$f" "$CLONE/$f" || { cp "$GOC/engine/$f" "$CLONE/$f"; DA_CHEP=$((DA_CHEP + 1)); }
  done
}

echo "▸ Bước A — đồng bộ clone với mã (chỉ chép file lệch)…"
dong_bo_ma
echo "   $DA_CHEP file được làm mới trong clone"

echo
echo "═══ ① CLONE NGUYÊN VẸN — cổng phải XANH ═══"
CHECK_PAYLOAD_ROOT="$CLONE" node "$GOC/app/scripts/check-engine-payload.mjs" \
  && MOT="XANH" || MOT="ĐỎ"

echo
echo "═══ ② ĐỔI BYTE của $NAN_NHAN trong clone, GIỮ NGUYÊN mtime ═══"
CU="$CLONE/$NAN_NHAN"
printf '\n# byte lạ do fixture ASTRA-AUD-008 chèn vào\n' >> "$CU"
touch -r "$GOC/engine/$NAN_NHAN" "$CU"          # trả lại đúng mtime của file nguồn
echo "   cỡ mã : $(stat -f%z "$GOC/engine/$NAN_NHAN") B"
echo "   cỡ gói: $(stat -f%z "$CU") B    mtime hai bên: $(stat -f%m "$GOC/engine/$NAN_NHAN") / $(stat -f%m "$CU")"
CHECK_PAYLOAD_ROOT="$CLONE" node "$GOC/app/scripts/check-engine-payload.mjs" \
  && HAI="XANH" || HAI="ĐỎ"

echo
echo "═══ ④ CA KHÓ NHẤT — cùng TÊN, cùng CỠ, cùng MTIME, khác MỘT BYTE ═══"
# Nếu chỉ so `size` thì ca này lọt. Đây là lý do phép so phải băm nội dung chứ không dừng ở cỡ.
CU2="$CLONE/retouch/autocrop.py"
CO_TRUOC=$(stat -f%z "$CU2")
printf 'X' | dd of="$CU2" bs=1 seek=0 conv=notrunc status=none    # đổi ĐÚNG một byte đầu file
touch -r "$GOC/engine/retouch/autocrop.py" "$CU2"
echo "   cỡ hai bên: $(stat -f%z "$GOC/engine/retouch/autocrop.py") B / $(stat -f%z "$CU2") B (cỡ trước khi đổi: $CO_TRUOC B)"
CHECK_PAYLOAD_ROOT="$CLONE" node "$GOC/app/scripts/check-engine-payload.mjs" \
  && BON="XANH" || BON="ĐỎ"

echo
echo "═══ ③ PHÉP MTIME CŨ trên chính clone đã hỏng ở ② ═══"
BA=$(node -e '
const {readdirSync,statSync}=require("fs"),{join}=require("path");
const SKIP=new Set([".venv","__pycache__","bench",".pytest_cache","config"]);
const moi=(r)=>{let n=0;const w=(d)=>{for(const x of readdirSync(d)){if(SKIP.has(x))continue;
  const p=join(d,x),s=statSync(p);s.isDirectory()?w(p):(s.mtimeMs>n&&(n=s.mtimeMs));}};w(r);return n;};
process.stdout.write(moi(process.argv[1])>moi(process.argv[2])?"ĐỎ":"XANH");
' "$GOC/engine" "$CLONE")
echo "   phép cũ nói: $BA"

# ══════════════════════════════════════════════════════════════════════════════════════════════
# NĂM LƯỢT `.venv` — đối chứng cho phép DANH SÁCH GÓI + HÌNH DẠNG MỒI
# ══════════════════════════════════════════════════════════════════════════════════════════════
# Vì sao phải sửa clone về nguyên vẹn trước: lượt ② và ④ CỐ Ý để lại vết (lượt ③ cần đúng cái
# vết ấy). Nếu chạy tiếp ⑤⑥⑦ trên clone đang hỏng thì cổng đỏ vì `retouch/tuning.py`, không phải
# vì `.venv` — một đối chứng đỏ vì lý do khác là một đối chứng NÓI DỐI. Nên: sửa về xanh trước,
# rồi mỗi lượt hỏng ĐÚNG MỘT THỨ, và đòi câu đỏ phải có chữ «.venv:».
echo
echo "═══ SỬA CLONE VỀ NGUYÊN VẸN trước năm lượt .venv ═══"
cp "$GOC/engine/$NAN_NHAN" "$CU"
cp "$GOC/engine/retouch/autocrop.py" "$CU2"
dong_bo_ma          # mã có thể đã đổi từ bước A tới đây — xem chú thích ở hàm
if CHECK_PAYLOAD_ROOT="$CLONE" node "$GOC/app/scripts/check-engine-payload.mjs" >/dev/null 2>&1; then
  echo "   clone lại XANH — năm lượt dưới đo đúng phép .venv, không dính dư âm ②/④"
else
  echo "✗ sửa clone không về được XANH — dừng ở đây, đọc lại bước A"; exit 1
fi

# Trả về "XANH" / "ĐỎ(.venv)" / "ĐỎ(khác)". Phân biệt hai loại đỏ là toàn bộ giá trị của hàm này.
KQ=""
chay_cong() {
  local ra rc=0
  ra="$(CHECK_PAYLOAD_ROOT="$CLONE" node "$GOC/app/scripts/check-engine-payload.mjs" 2>&1)" || rc=$?
  printf '%s\n' "$ra" | grep -F '.venv' | head -3 | sed 's/^ */   ↳ /' || true
  if [ "$rc" -eq 0 ]; then KQ="XANH"
  elif printf '%s' "$ra" | grep -qE '\.venv[:/]'; then KQ="ĐỎ(.venv)"
  else KQ="ĐỎ(khác)"; fi
}

SP="$(ls -d "$CLONE"/.venv/lib/python3.*/site-packages 2>/dev/null | head -1)"
SP_THAT="$(ls -d "$THAT"/.venv/lib/python3.*/site-packages 2>/dev/null | head -1)"
[ -n "$SP" ] || { echo "✗ không thấy site-packages trong clone — fixture này vô nghĩa"; exit 1; }

echo
echo "═══ ⑤ .venv — GÓI THIẾU một thư viện (xoá dist-info của mediapipe) ═══"
# Ca thật: gói lại từ một venv đã `pip uninstall`, hoặc một cú chép tay hụt. Mã Python không đổi
# MỘT BYTE nên phép sha256 vẫn xanh — chỉ phép danh sách gói bắt được.
DI_MP="$(ls -d "$SP"/mediapipe-*.dist-info 2>/dev/null | head -1)"
[ -n "$DI_MP" ] || { echo "✗ clone không có mediapipe-*.dist-info — đọc lại bước A"; exit 1; }
echo "   xoá: $(basename "$DI_MP")"
rm -rf "$DI_MP"
chay_cong; NAM="$KQ"
cp -R "$SP_THAT/$(basename "$DI_MP")" "$DI_MP"          # trả lại clone

echo
echo "═══ ⑥ .venv — GÓI LỆCH BẢN (đổi tên numpy-<bản> thành 99.0.0) ═══"
# Ca thật và đúng ca mlx 19/08: `pip install -U` thẳng vào engine/.venv rồi quên gói lại — hai
# bên cùng tên, khác bản. Lượt này đồng thời đo câu ② (dòng ghim bootstrap.py) vì numpy có ghim.
DI_NP="$(ls -d "$SP"/numpy-*.dist-info 2>/dev/null | head -1)"
[ -n "$DI_NP" ] || { echo "✗ clone không có numpy-*.dist-info — đọc lại bước A"; exit 1; }
GIA="${DI_NP%-*.dist-info}-99.0.0.dist-info"
echo "   $(basename "$DI_NP")  →  $(basename "$GIA")"
mv "$DI_NP" "$GIA"
chay_cong; SAU="$KQ"
mv "$GIA" "$DI_NP"                                       # trả lại clone

echo
echo "═══ ⑦ .venv — HÌNH DẠNG MỒI hỏng (pyvenv.cfg quay lại + python3 thành lối tắt) ═══"
# Ca thật: ai đó `cp -R engine/.venv` đè lên gói, hoặc sửa dong-goi-engine.sh làm rơi hai bước
# biến đổi. Bản cài khi đó KHÔNG khởi động nổi Python trên máy khách («Library not loaded»),
# trong khi mọi gate trên máy dev vẫn xanh vì máy dev không chạy bằng gói.
echo "home = /khong/co/that" > "$CLONE/.venv/pyvenv.cfg"
rm -f "$CLONE/.venv/bin/python3"
ln -s /usr/bin/python3 "$CLONE/.venv/bin/python3"
chay_cong; BAY="$KQ"
rm -f "$CLONE/.venv/pyvenv.cfg" "$CLONE/.venv/bin/python3"
cp "$THAT/.venv/bin/python3" "$CLONE/.venv/bin/python3"; chmod +x "$CLONE/.venv/bin/python3"

echo
echo "═══ ⑨ .venv — bin/python trỏ RA NGOÀI gói ═══"
# Luật của `bin/python` cố ý NỚI (nhận cả lối tắt lẫn bản sao đúng byte, vì Tauri đi theo lối tắt
# khi chép resources vào .app — đo 08/09). Lượt này chứng minh nới KHÔNG phải là bỏ: cái thật sự
# nguy — một lối tắt trỏ về Python ngoài gói — vẫn ĐỎ.
rm -f "$CLONE/.venv/bin/python"
ln -s /usr/bin/python3 "$CLONE/.venv/bin/python"
chay_cong; CHIN="$KQ"
rm -f "$CLONE/.venv/bin/python"
ln -s python3 "$CLONE/.venv/bin/python"

echo
echo "═══ ⑩ .venv — GÓI DỰNG TRÊN BẢN PYTHON KHÁC (đổi tên lib/python3.xx) ═══"
# Ca thật, và là ca ĐẮT NHẤT trong bốn ca `.venv`: dựng lại `engine/.venv` bằng một Python khác
# (đợt 3.9 → 3.12 ngày 19/08 đã đi qua đúng đường này) rồi gói lại. `dong-goi-engine.sh` chép cây
# `.venv` NGUYÊN TRẠNG nhưng chép cứng «python3.12» ở BỐN chỗ (:95 :107 :125 :133) — nên gói ra
# đời với mồi trỏ PYTHONPATH vào một thư mục KHÔNG TỒN TẠI, còn pip/setuptools thì ở lại vì lệnh
# xoá trượt đường trong im lặng (`2>/dev/null || true`). Bản cài khởi động Python sạch, không thư
# viện, `import cv2` nổ ngay — trong khi MỌI phép khác ở cổng này vẫn xanh: phép danh sách gói tự
# dò `python3.*` ở mỗi bên nên hai bên khác bản vẫn so tên+bản với nhau bình thường.
BAN_PY="$(basename "$(dirname "$SP")")"          # ví dụ python3.12
# `python3.99` chứ không phải một tên bừa: nó vẫn khớp khuôn `^python3\.\d+$` mà `timSitePackages`
# dò, nên lượt này đo ĐÚNG hai phép mới (mồi trỏ hụt + hai bên lệch bản), không phải đo lại phép
# «không thấy site-packages» đã có sẵn.
echo "   $BAN_PY  →  python3.99   (mồi vẫn trỏ $BAN_PY)"
mv "$CLONE/.venv/lib/$BAN_PY" "$CLONE/.venv/lib/python3.99"
chay_cong; MUOI="$KQ"
mv "$CLONE/.venv/lib/python3.99" "$CLONE/.venv/lib/$BAN_PY"

echo
echo "═══ ⑧ clone trả lại nguyên vẹn — cổng phải XANH LẠI ═══"
dong_bo_ma          # ⑧ hỏi về `.venv`, không hỏi về mã — xem chú thích ở hàm
# Lượt này là cái phanh của ba lượt trên: nếu «trả lại» mà không xanh thì ba con ĐỎ vừa rồi có
# thể là đỏ tồn dư chứ không phải đỏ do đúng thứ vừa bẻ.
chay_cong; TAM="$KQ"

echo
echo "───────────────────────────────────────────────────────────────"
printf "① clone nguyên vẹn      → %s\n" "$MOT"
printf "② clone đổi byte, PHÉP MỚI  → %s\n" "$HAI"
printf "④ cùng cỡ khác 1 byte, PHÉP MỚI → %s\n" "$BON"
printf "③ clone đổi byte, PHÉP MTIME CŨ → %s\n" "$BA"
printf "⑤ .venv — gói THIẾU mediapipe   → %s\n" "$NAM"
printf "⑥ .venv — gói LỆCH BẢN numpy    → %s\n" "$SAU"
printf "⑦ .venv — hình dạng mồi hỏng    → %s\n" "$BAY"
printf "⑨ .venv — bin/python trỏ ra ngoài → %s\n" "$CHIN"
printf "⑩ .venv — gói dựng trên Python khác → %s\n" "$MUOI"
printf "⑧ clone trả lại nguyên vẹn      → %s\n" "$TAM"
echo "───────────────────────────────────────────────────────────────"
DAT=1
[ "$MOT" = "XANH" ] || DAT=0
[ "$HAI" = "ĐỎ" ]   || DAT=0
[ "$BON" = "ĐỎ" ]   || DAT=0
# Năm lượt .venv phải đỏ ĐÚNG VÌ .venv — "ĐỎ(khác)" nghĩa là fixture bẻ nhầm chỗ, không phải
# nghĩa là cổng biết đỏ. Và ⑧ phải XANH LẠI, không thì năm con đỏ trên là đỏ tồn dư.
[ "$NAM" = "ĐỎ(.venv)" ] || DAT=0
[ "$SAU" = "ĐỎ(.venv)" ] || DAT=0
[ "$BAY" = "ĐỎ(.venv)" ] || DAT=0
[ "$CHIN" = "ĐỎ(.venv)" ] || DAT=0
[ "$MUOI" = "ĐỎ(.venv)" ] || DAT=0
[ "$TAM" = "XANH" ]      || DAT=0
if [ "$DAT" = "1" ]; then
  echo "✓ Đối chứng đạt: cổng bắt được cả ca «cùng tên khác byte» lẫn năm ca .venv mà phép byte mù."
else
  echo "✗ Đối chứng KHÔNG đạt — đọc lại các lượt trên."; exit 1
fi
