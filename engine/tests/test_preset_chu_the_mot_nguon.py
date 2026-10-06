#!/usr/bin/env python3
"""
MỘT NGUỒN CHO PRESET THEO NHÓM CHỦ THỂ — `TAY-A2`, Codex chốt 26/09 theo quyền Boss giao: bảng ENGINE là chủ.

    engine/.venv/bin/python -m pytest engine/tests/test_preset_chu_the_mot_nguon.py -q
    engine/.venv/bin/python engine/tests/test_preset_chu_the_mot_nguon.py --ghi   # sinh lại file app

Tới 26/09 có HAI bảng: `SUBJECT_PRESETS` của `retouch/params.py` (đường Auto: `auto.py` → `preset_for`)
và bản chép tay trong `app/src/lib/types.ts` (chip chủ thể). Nhóm nếp nhăn lệch ở 4/5 chủ thể — bảng
engine đã quy đổi sang thang lực wrinkle mới (Nữ: forehead 1 · eye_wrinkles 5 · smile_line 2/2), bản
app còn số cũ (20 · 25 · 25/25). Nay app KHÔNG còn bảng riêng: `types.ts` đọc `presetChuThe.sinh.ts`,
file sinh từ chính bảng engine bằng lệnh `--ghi` trên. Phép ở đây:

  1. file sinh trên đĩa TRÙNG TỪNG BYTE với thứ bảng engine hiện tại sinh ra;
  2. đối chứng âm: đổi MỘT số trong bản sao bảng engine ⇒ văn bản sinh ra KHÁC file trên đĩa (cổng
     này thấy được lệch, không xanh vì so hai thứ luôn giống nhau);
  3. `types.ts` không còn khai lại bảng — `SUBJECT_PRESETS` lấy từ file sinh.

Preset chỉ áp ở cú bấm chip / Auto; số đã lưu trong ảnh hay preset người dùng không bị đọc lại theo
bảng mới (không mã nào ở đây chạm tới chúng).
"""
from __future__ import annotations

import copy
import json
import re
import sys
from pathlib import Path

ENGINE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ENGINE))

from retouch.params import SUBJECT_PRESETS  # noqa: E402

LIB = ENGINE.parent / "app" / "src" / "lib"
FILE_SINH = LIB / "presetChuThe.sinh.ts"

_DAU = """\
/**
 * PRESET THEO NHÓM CHỦ THỂ — FILE SINH, ĐỪNG SỬA TAY (`TAY-A2`, Codex chốt 26/09 theo quyền Boss giao).
 *
 * Sinh từ `SUBJECT_PRESETS` của `engine/retouch/params.py` — bảng engine là CHỦ (đã quy đổi thang lực
 * wrinkle mới). Đường Auto (`auto.py` → `preset_for`) và chip chủ thể (`lib/types.ts`) đọc cùng bộ số.
 * Sửa bảng engine rồi chạy `engine/.venv/bin/python engine/tests/test_preset_chu_the_mot_nguon.py --ghi`;
 * cổng cùng tên đỏ khi file này lệch bảng engine.
 */

export const SUBJECT_PRESETS_SINH = """


def sinh(bang: dict) -> str:
    return _DAU + json.dumps(bang, indent=2, ensure_ascii=False) + ";\n"


def test_file_sinh_trung_bang_engine():
    assert FILE_SINH.read_text(encoding="utf-8") == sinh(SUBJECT_PRESETS), (
        f"{FILE_SINH.name} lệch SUBJECT_PRESETS của engine — chạy lệnh --ghi ở đầu file này")


def test_doi_chung_am_bang_lech_thi_do():
    lech = copy.deepcopy(SUBJECT_PRESETS)
    lech["female"]["wrinkle"]["forehead"] = 20        # đúng số cũ của bản chép tay trong app
    assert sinh(lech) != FILE_SINH.read_text(encoding="utf-8"), "phép so mù: bảng lệch vẫn trùng file"


def test_types_ts_khong_khai_lai_bang():
    ts = (LIB / "types.ts").read_text(encoding="utf-8")
    assert "from './presetChuThe.sinh'" in ts
    assert re.search(r"SUBJECT_PRESETS\s*:[^=]*=\s*SUBJECT_PRESETS_SINH\s*;", ts), \
        "types.ts phải lấy SUBJECT_PRESETS từ file sinh, không khai bảng riêng"


if __name__ == "__main__":
    if "--ghi" in sys.argv:
        FILE_SINH.write_text(sinh(SUBJECT_PRESETS), encoding="utf-8")
        print(f"đã ghi {FILE_SINH}")
        raise SystemExit(0)
    import pytest
    raise SystemExit(pytest.main([__file__, "-q"]))
