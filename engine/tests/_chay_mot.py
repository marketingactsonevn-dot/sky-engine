#!/usr/bin/env python3
"""
CHẠY MỘT FILE TEST ĐÚNG NHƯ `python tests/<file>` — VÀ GHI LẠI HÀM NÀO CỦA CHÍNH FILE ẤY ĐÃ THẬT SỰ CHẠY.

    python tests/_chay_mot.py tests/test_x.py <ra.json> [tham số của file…]

VÌ SAO CÓ (19/09, audit 2.0 mục A). `run_all.py` từng tin DUY NHẤT exit code của `python <file>`. Một file
pytest thiếu khối `if __name__ == "__main__"` chỉ ĐỊNH NGHĨA hàm rồi thoát 0 — 0 assert, LUÔN XANH. Đo 19/09:
16 file / 142 case như thế, dù luật §C-24 đã cấm từ 23/08. Luật trên giấy không chặn được; phải ĐẾM.

PHẠM VI (19/09 chiều, sau review Codex): chỉ còn phục vụ file KIỂU CŨ (pytest gom 0 case). File pytest
gom được thì `run_all` phán bằng kết quả node thật của pytest, KHÔNG bằng dấu vết ở đây — «hàm đã được
gọi» không chứng minh case ĐẠT (tham số bị bỏ, phương thức trùng tên nhập làm một, assert của hàm bọc
không được soi). Với file kiểu cũ, dấu vết này chỉ trả lời một câu: file có chạy hàm nào của nó không.

Cơ chế: `sys.monitoring` (PEP 669, Python 3.12). Một callback PY_START ghi tên hàm có `co_filename` là file
đích rồi trả `DISABLE` cho CHÍNH chỗ ấy — mỗi hàm chỉ tốn một lần gọi callback, nên bộ kiểm chạy gần như
nguyên tốc độ (khác `sys.setprofile`, cái bắn ở MỌI lần gọi kể cả hàm C của numpy).

Mô phỏng lối gọi thẳng: `sys.path[0]` = thư mục của file đích (không phải cwd), `sys.argv[0]` = file đích,
`__name__ == "__main__"`. Nhờ thế một file thiếu dòng nạp `engine/` vào `sys.path` vẫn HỎNG ở đây y như
khi người ta gõ `python tests/<file>` — trình chạy không được «sửa hộ» lỗi nhập của file.
"""
from __future__ import annotations

import json
import os
import runpy
import sys
import traceback


def main() -> int:
    dich = os.path.realpath(sys.argv[1])
    ra = sys.argv[2]
    goi: set[str] = set()
    chuan: dict[str, bool] = {}          # co_filename → có phải file đích không (realpath một lần mỗi tên)

    M = sys.monitoring
    tool = next(i for i in range(6) if M.get_tool(i) is None)
    M.use_tool_id(tool, "run_all")

    def bat_dau(code, _offset):
        f = code.co_filename
        la = chuan.get(f)
        if la is None:
            la = chuan[f] = (f == dich or os.path.realpath(f) == dich)
        if la:
            goi.add(code.co_name)
        return M.DISABLE

    M.register_callback(tool, M.events.PY_START, bat_dau)
    M.set_events(tool, M.events.PY_START)

    sys.argv = [dich] + sys.argv[3:]
    sys.path[0] = os.path.dirname(dich)
    ma = 0
    try:
        runpy.run_path(dich, run_name="__main__")
    except SystemExit as e:
        ma = e.code if isinstance(e.code, int) else (0 if e.code is None else 1)
    except BaseException:  # noqa: BLE001 — lỗi nhập / lỗi cấp module phải thành HỎNG có dấu vết
        traceback.print_exc()
        ma = 1
    finally:
        M.set_events(tool, 0)
        M.register_callback(tool, M.events.PY_START, None)
        M.free_tool_id(tool)
        with open(ra, "w", encoding="utf-8") as fh:
            json.dump({"goi": sorted(goi), "ma": ma}, fh, ensure_ascii=False)
    return ma


if __name__ == "__main__":
    raise SystemExit(main())
