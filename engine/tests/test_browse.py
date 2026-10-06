#!/usr/bin/env python3
"""
`/browse` — `list_photos()` (22/08, RT-03 + RT-04).

  RT-04  `._IMG_1.JPG` (AppleDouble trên ổ exFAT/NAS) và `.DS_Store` KHÔNG được liệt kê: chúng mang
         đúng đuôi ảnh nên lọc theo đuôi không bắt được — trước sửa, thư mục 200 ảnh hiện 400 ô,
         một nửa đỏ «không đọc được».
  RT-03  `depth=0` chỉ tầng ngoài (hành vi cũ, nhưng báo `subdirs` để app biết ảnh nằm trong thư
         mục con); `depth=2` gom hai tầng con theo thứ tự Finder; thư mục ẩn và symlink thư mục
         bị bỏ; quá `limit` thì dừng và báo `truncated`.
  F0     (30/08) KHÔNG có đuôi RAW trong `Handler.IMAGE_EXT`, nên thư mục studio «RAW+JPG» chỉ
         trả JPG. Trước hôm nay engine giữ thêm `.cr2 .cr3 .nef .arw .raf .dng .orf` «để về sau
         còn mở», mà build OpenCV này không có LibRaw và venv không có rawpy — nên `/browse` nạp
         RAW vào dải phim rồi mở ra không được. Hộp chọn FILE bên app chặn đúng bảy đuôi ấy; chỉ
         đường chọn THƯ MỤC là lọt, vì nó lọc bằng danh sách BÊN ENGINE. Xem thêm gate
         `check:raw:doikhop` (so hai danh sách bằng chữ) — file này đo HÀNH VI THẬT của
         `list_photos`, hai phép bổ nhau chứ không thay nhau.

VÌ SAO FILE NÀY PHẢI NẰM TRONG `package.json`: tới 30/08 nó vẫn mồ côi — không gate nào gọi, nên
`check:tatca` xanh mà không một máy nào canh hành vi của `/browse`. Nay là `npm run check:browse`.

Chạy: engine/.venv/bin/python tests/test_browse.py
"""
from __future__ import annotations

import os
import sys
import tempfile
from pathlib import Path

_ENGINE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(_ENGINE))
sys.path.insert(0, str(_ENGINE / "server"))

from server import service  # noqa: E402

EXT = service.Handler.IMAGE_EXT


def _touch(p: Path, n: int = 16) -> None:
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_bytes(b"x" * n)


def main() -> int:
    fails: list[str] = []

    def check(name: str, ok: bool, detail: str = "") -> None:
        print(f"  {'✓' if ok else '✗'} {name}{' — ' + detail if detail else ''}")
        if not ok:
            fails.append(name)

    with tempfile.TemporaryDirectory() as td:
        root = Path(td)
        # RT-04: cặp AppleDouble + .DS_Store cạnh ảnh thật
        _touch(root / "IMG_1.JPG")
        _touch(root / "._IMG_1.JPG", 4096)
        _touch(root / ".DS_Store")
        _touch(root / "IMG_2.png")
        _touch(root / "ghi-chu.txt")
        files, subdirs, trunc = service.list_photos(root, EXT, 0, 2000)
        names = [f["name"] for f in files]
        check("RT-04 twin AppleDouble + .DS_Store bị loại", names == ["IMG_1.JPG", "IMG_2.png"], str(names))
        check("tầng ngoài không thư mục con → subdirs=0", subdirs == 0 and not trunc)

        # RT-03: buổi chụp chỉ có thư mục con
        shoot = root / "Lan&Nam"
        _touch(shoot / "RAW" / "A_1.jpg")
        _touch(shoot / "RAW" / "._A_1.jpg")
        _touch(shoot / "JPG" / "B_1.jpg")
        _touch(shoot / "JPG" / "Ngày 2" / "C_1.jpg")
        _touch(shoot / "JPG" / "Ngày 2" / "sâu" / "D_1.jpg")   # tầng 3 — ngoài trần depth=2
        _touch(shoot / ".hidden" / "E_1.jpg")                  # thư mục ẩn — bỏ
        os.symlink(shoot, shoot / "vòng", target_is_directory=True)  # symlink lên cha — không theo
        files0, subdirs0, _ = service.list_photos(shoot, EXT, 0, 2000)
        check("RT-03 depth=0: 0 ảnh nhưng báo 2 thư mục con", len(files0) == 0 and subdirs0 == 2, f"files={len(files0)} subdirs={subdirs0}")
        files2, subdirs2, trunc2 = service.list_photos(shoot, EXT, 2, 2000)
        names2 = [f["name"] for f in files2]
        check("RT-03 depth=2: gom JPG/ rồi RAW/ (thứ tự tên), 2 tầng, bỏ ẩn/symlink/AppleDouble",
              names2 == ["B_1.jpg", "C_1.jpg", "A_1.jpg"] and subdirs2 == 2 and not trunc2, str(names2))
        # trần số file
        filesL, _, truncL = service.list_photos(shoot, EXT, 2, 2)
        check("trần limit=2 → cắt và báo truncated", len(filesL) == 2 and truncL, f"files={len(filesL)} trunc={truncL}")

        # ── F0 (30/08): thư mục studio «RAW+JPG» — dạng thư mục Đại ca mở hằng ngày ──────────
        #
        # Trước khi bịt: 3 `.CR3` + 5 `.jpg` trả về 8 ô, ba ô đỏ «không đọc được ảnh».
        # Sau khi bịt:   trả về đúng 5.
        #
        # Viết `.CR3` HOA cố ý: máy Canon đặt tên đuôi hoa, và `list_photos` so bằng suffix đã
        # `lower()` — chữ hoa là ca thật, không phải ca dựng cho đẹp.
        raw_jpg = root / "Buoi chup 30-08"
        for i in range(3):
            _touch(raw_jpg / f"IMG_{i}.CR3")
        for i in range(5):
            _touch(raw_jpg / f"IMG_{i}.jpg")
        filesR, _, _ = service.list_photos(raw_jpg, EXT, 0, 2000)
        namesR = [f["name"] for f in filesR]
        check("F0 thư mục RAW+JPG: 3 .CR3 + 5 .jpg → ĐỦ 8 ảnh (Boss mở RAW 12/09)",
              len(filesR) == 8 and sum(n.lower().endswith(".cr3") for n in namesR) == 3, str(namesR))

        # ⚠️ QUYẾT ĐỊNH 30/08 ĐÃ BỊ ĐẢO NGƯỢC NGÀY 12/09 THEO LỆNH BOSS — và hai phép dưới đây đổi
        # theo, KHÔNG bị xoá. Luật cũ: «engine không mở được RAW nên đừng bày nó ra, thà thiếu
        # còn hơn bày ba ô đỏ». Luật mới: engine ĐÃ mở được RAW qua `rawpy`/LibRaw, nên bày ra là
        # đúng. Cái KHÔNG đổi là câu hỏi nền: **chỉ được liệt kê đuôi engine THẬT SỰ mở được**.
        # Vì thế phép này nay CHẶT HƠN bản cũ: nó đòi đúng bốn đuôi có đường giải mã, và vẫn cấm
        # ba đuôi chưa có đường (`.raf .dng .orf`) — nhét chúng vào là quay lại đúng ca «ba ô đỏ»
        # mà luật 30/08 sinh ra để chặn. Đối chứng ở `check:raw:giaima` RG-N3 hỏi cùng câu.
        RAW_MO_DUOC = {".cr2", ".cr3", ".nef", ".arw"}
        RAW_CHUA_CO_DUONG = {".raf", ".dng", ".orf"}
        thieu = sorted(RAW_MO_DUOC - set(EXT))
        thua = sorted(RAW_CHUA_CO_DUONG & set(EXT))
        check("F0 IMAGE_EXT có ĐỦ bốn đuôi RAW mở được, và KHÔNG có đuôi chưa có đường giải mã",
              not thieu and not thua,
              ("thiếu: " + ", ".join(thieu) if thieu else "") + ("  thừa: " + ", ".join(thua) if thua else "") or "4/4, 0/3")
        check("F0 IMAGE_EXT khác rỗng và còn đủ đuôi nền (jpg/jpeg/png/tif/tiff)",
              {".jpg", ".jpeg", ".png", ".tif", ".tiff"} <= set(EXT), f"{len(EXT)} đuôi")

    print(f"\n{'ĐẠT' if not fails else 'HỎNG: ' + ', '.join(fails)}")
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())
