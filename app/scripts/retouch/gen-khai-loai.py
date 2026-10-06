#!/usr/bin/env python3
"""
Sinh `app/src/lib/khaiLoaiPhep.ts` từ BẢN KHAI LOẠI PHÉP của engine (HM-RT-25).

    cd app && ../engine/.venv/bin/python scripts/retouch/gen-khai-loai.py           # ghi file
    cd app && ../engine/.venv/bin/python scripts/retouch/gen-khai-loai.py --kiem    # chỉ so; lệch ⇒ mã 1

Nguồn DUY NHẤT là `metadata=khai(...)` trên trường trong `engine/retouch/params.py` + chữ ký `color.apply`
(`engine/retouch/khai_loai.bang_khai`). Chạy lại sau mỗi lần thêm/đổi trường của một nhóm chuỗi màu —
sửa thẳng file `.ts` là mất ở lần sinh sau, và `tests/test_khai_loai.py` (trong `check:retouch:khai-loai`)
đỏ khi file trên đĩa lệch nguồn. Cùng khuôn với `app/scripts/gen_lut_library.py` → `lutLibrary.ts`.

VÌ SAO FILE SINH MÀ KHÔNG HỎI ENGINE LÚC CHẠY: `laNhomMauLut` quyết ĐỒNG BỘ trên mỗi sự kiện kéo; hỏi
`/health` thì trước khi engine trả lời phải có một bảng dự phòng — tức vật thứ hai mang cùng sự thật. File
sinh đi cùng bản build (engine và app đóng gói một lượt), không tốn gì lúc chạy, và app đọc theo lối CHỈ CHO
QUA trường `diem`: file cũ hơn engine thì trường mới bị coi như không gian — chậm, không bao giờ sai.
"""
from __future__ import annotations

import sys
from pathlib import Path

GOC = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(GOC / "engine"))
RA = GOC / "app" / "src" / "lib" / "khaiLoaiPhep.ts"

DAU = """/**
 * BẢN KHAI «LOẠI PHÉP» CỦA CHUỖI MÀU — FILE SINH, ĐỪNG SỬA TAY (HM-RT-25).
 *
 * Nguồn: `metadata=khai(...)` trên từng trường trong `engine/retouch/params.py` + chữ ký `color.apply`
 * (luật và từ vựng ở đầu `engine/retouch/khai_loai.py`). Sinh lại sau khi đổi trường một nhóm chuỗi màu:
 *
 *     cd app && ../engine/.venv/bin/python scripts/retouch/gen-khai-loai.py
 *
 * `npm run check:retouch:khai-loai` đỏ khi file này lệch nguồn. Người đọc: `lutKeo.laNhomMauLut` — chỉ trường
 * khai `diem` được đi đường khối LUT khi nó đổi; trường KHÔNG có ở đây (engine thêm mà chưa sinh lại) bị coi
 * như không gian: cú kéo đi khung nét — chậm, không bao giờ sai.
 */
export type LoaiPhep = 'diem' | 'khong_gian';

/** Nhóm của chuỗi màu (thứ tự chữ ký `color.apply`) → trường cấp 1 → loại phép. Nhóm lồng (dải HSL,
 *  bánh xe grading…) là `diem` khi MỌI trường lá của nó `diem`. */
export const KHAI_CHUOI_MAU: Readonly<Record<string, Readonly<Record<string, LoaiPhep>>>> = {
"""


def sinh() -> str:
    from retouch import khai_loai

    dong = [DAU.rstrip("\n")]
    for nhom, bang in khai_loai.bang_khai().items():
        dong.append(f"  {nhom}: {{")
        dong += [f"    {ten}: '{loai}'," for ten, loai in bang.items()]
        dong.append("  },")
    dong.append("};")
    return "\n".join(dong) + "\n"


def main() -> int:
    moi = sinh()
    if "--kiem" in sys.argv[1:]:
        cu = RA.read_text(encoding="utf-8") if RA.exists() else ""
        if cu != moi:
            print(f"✗ {RA.relative_to(GOC)} LỆCH bản khai engine — chạy lại scripts/retouch/gen-khai-loai.py")
            return 1
        print(f"✓ {RA.relative_to(GOC)} khớp bản khai engine")
        return 0
    RA.write_text(moi, encoding="utf-8")
    print(f"đã ghi {RA.relative_to(GOC)} ({moi.count(chr(10))} dòng)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
