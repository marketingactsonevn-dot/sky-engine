#!/usr/bin/env python3
"""
Lưới an toàn TÊN FILE DÀI của `render_file` (V10 đợt 7 — chuẩn bị Windows).

Windows chặn ĐƯỜNG DẪN ở 260 ký tự, macOS chặn TÊN FILE ở 255 byte — khuôn {customer} dài
cộng tên gốc dài là vượt cả hai, và trước lưới này người dùng nhận một OSError không lời.
Bài này canh bốn lời hứa:

  1. Stem 300 ký tự → file VẪN RA, tên ≤ 180 ký tự và ≤ 240 byte, mang hậu tố băm ~6 hex,
     kết quả trả `nameTruncated` + `requestedName` để UI nói được với người dùng.
  2. Hai stem dài KHÁC NHAU (chỉ khác ở đoạn bị cắt) → hai tên file KHÁC NHAU — cắt tên
     không được trở thành ghi đè im lặng trong cùng một lô xuất.
  3. ĐỐI CHỨNG: tên thường đi qua NGUYÊN VẸN từng ký tự, kết quả KHÔNG có `nameTruncated`.
  4. Đường dẫn tuyệt đối quá dài (thư mục sâu — engine không tự chữa được) → OSError phải
     thành câu có nghĩa «Đường dẫn xuất dài N ký tự — Windows giới hạn 260», N thật.

Render dùng ảnh demo với maxLongEdge 512 + fastResize cho nhanh — bài này đo TÊN, không đo
pixel.

Chạy:  engine/.venv/bin/python tests/test_ten_file_dai.py
"""
from __future__ import annotations

import errno
import re
import shutil
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "engine"))

from retouch import pipeline  # noqa: E402

DEMO = ROOT / "Demo" / "Ảnh Raw demo" / "demo_train_1.JPG"
# fastResize + maxLongEdge 512: bài này kiểm tên file, không kiểm chất ảnh — khổ nhỏ nhất
# hợp lệ cho pipeline chạy trọn đường xuất là đủ.
SETTINGS_BASE = {"maxLongEdge": 512, "fastResize": True, "format": "jpg", "quality": 90}


def _render(out_dir: Path, out_name: str | None) -> dict:
    photo = {"path": str(DEMO), "params": {}}
    if out_name is not None:
        photo["outName"] = out_name
    return pipeline.render_file(photo, {**SETTINGS_BASE, "outputDir": str(out_dir)})


def main() -> int:
    ok = True
    tmp = Path(tempfile.mkdtemp(prefix="ten_file_dai_", dir=None))
    try:
        # ── Ca 1: stem 300 ký tự — file ra, tên trong ngưỡng, có báo ─────────────────────
        stem_a = "khach_hang_" + "a" * 289                     # 300 ký tự chẵn
        r_a = _render(tmp, stem_a)
        name_a = Path(r_a["output"]).name
        good = (Path(r_a["output"]).is_file()
                and len(name_a) <= 180
                and len(name_a.encode("utf-8")) <= 240
                and re.search(r"~[0-9a-f]{6}\.jpg$", name_a) is not None
                and r_a.get("nameTruncated") is True
                and r_a.get("requestedName") == f"{stem_a}.jpg")
        ok &= good
        print(f"  {'ĐẠT' if good else 'HỎNG'}  stem 300 ký tự          tên ra {len(name_a)} ký tự"
              f" · băm={bool(re.search(r'~[0-9a-f]{6}', name_a))}"
              f" · nameTruncated={r_a.get('nameTruncated')}")

        # ── Ca 2: hai stem dài chỉ khác ở ĐUÔI (đoạn sẽ bị cắt) — không được đụng tên ────
        stem_b = "khach_hang_" + "a" * 288 + "b"               # khác stem_a đúng 1 ký tự cuối
        r_b = _render(tmp, stem_b)
        name_b = Path(r_b["output"]).name
        good = name_b != name_a and Path(r_b["output"]).is_file()
        ok &= good
        print(f"  {'ĐẠT' if good else 'HỎNG'}  hai stem dài khác nhau  "
              f"{name_a[-14:]} ≠ {name_b[-14:]}: {name_a != name_b}")

        # ── Ca 3 (đối chứng): tên thường không bị đụng một ký tự nào ─────────────────────
        r_c = _render(tmp, "Nguyễn Văn A - chân dung 01")
        name_c = Path(r_c["output"]).name
        good = (name_c == "Nguyễn Văn A - chân dung 01.jpg"
                and "nameTruncated" not in r_c and "requestedName" not in r_c)
        ok &= good
        print(f"  {'ĐẠT' if good else 'HỎNG'}  tên thường nguyên vẹn   ra «{name_c}»"
              f" · có cờ cắt={('nameTruncated' in r_c)}")

        # Đối chứng thứ hai: KHÔNG có outName → đường cũ {tên gốc}{hậu tố} giữ từng ký tự.
        r_d = _render(tmp, None)
        name_d = Path(r_d["output"]).name
        good = name_d == f"{DEMO.stem}_retouched.jpg" and "nameTruncated" not in r_d
        ok &= good
        print(f"  {'ĐẠT' if good else 'HỎNG'}  đường cũ không outName  ra «{name_d}»")

        # ── Ca 4: đường dẫn tuyệt đối quá dài → lỗi CÓ LỜI, N thật ───────────────────────
        # Không cần dựng thật một cây thư mục 300 ký tự (macOS cho phép tới PATH_MAX 1024
        # nên có dựng cũng không vỡ) — kiểm thẳng người phiên dịch lỗi: ENAMETOOLONG phải
        # thành câu có N thật và con số 260, còn lỗi KHÔNG-phải-độ-dài phải đi qua im lặng.
        duong_sau = Path("/xuat/" + "thu_muc_rat_sau/" * 20 + "anh.jpg")   # ~330 ký tự
        try:
            pipeline._neu_duong_dan_dai(duong_sau, OSError(errno.ENAMETOOLONG, "File name too long"))
            good, loi = False, "(không ném gì)"
        except RuntimeError as exc:
            loi = str(exc)
            good = (f"dài {len(str(duong_sau))} ký tự" in loi) and "260" in loi and "nông hơn" in loi
        ok &= good
        print(f"  {'ĐẠT' if good else 'HỎNG'}  thư mục sâu có lời      «{loi[:72]}…»")

        # Lỗi khác (đầy đĩa, thiếu quyền) trên đường NGẮN không được đội lốt lỗi dài.
        try:
            pipeline._neu_duong_dan_dai(Path("/xuat/anh.jpg"), OSError(errno.EACCES, "Permission denied"))
            good = True
        except RuntimeError:
            good = False
        ok &= good
        print(f"  {'ĐẠT' if good else 'HỎNG'}  lỗi khác giữ nguyên     EACCES đường ngắn không bị dịch")
    finally:
        shutil.rmtree(tmp, ignore_errors=True)

    print("=" * 64)
    print("ĐẠT HẾT" if ok else "CÓ MỤC HỎNG")
    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
