#!/usr/bin/env python3
"""
CHI PHÍ `retouch.noise` — ảnh 1600×1600 float32, NHỎ NHẤT của 5 lần chạy mỗi ca.

Con số trong docstring đầu `retouch/noise.py` lấy từ đây. Chạy lại sau mỗi lần đổi thuật toán, và
SỬA docstring nếu lệch — một dòng "đo được 41 ms" không còn đúng còn tệ hơn không có dòng nào.

    engine/.venv/bin/python engine/bench/do_noise.py
"""
from __future__ import annotations

import sys
import time
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from retouch.noise import add, reduce  # noqa: E402
from retouch.params import NoiseParams  # noqa: E402


def _once(fn) -> float:
    t0 = time.perf_counter()
    fn()
    return time.perf_counter() - t0


def main() -> None:
    rng = np.random.default_rng(0)
    img = rng.random((1600, 1600, 3), dtype=np.float32)
    cases = (
        ("reduce color=60", lambda: reduce(img, NoiseParams(color=60.0))),
        ("reduce luminance=60", lambda: reduce(img, NoiseParams(luminance=60.0))),
        ("reduce cả hai", lambda: reduce(img, NoiseParams(color=60.0, luminance=60.0))),
        ("add film", lambda: add(img, NoiseParams(grain_amount=60.0))),
        ("add mono", lambda: add(img, NoiseParams(grain_amount=60.0, grain_kind="mono"))),
        ("add digital", lambda: add(img, NoiseParams(grain_amount=60.0, grain_kind="digital"))),
    )
    # LẤY NHỎ NHẤT của 5 lần, không lấy trung bình. Máy này chạy nhiều việc song song, và một
    # lần đo bị tranh CPU chỉ có thể làm con số TO RA chứ không bao giờ nhỏ đi — nên nhỏ nhất là
    # ước lượng đúng của chi phí thật, còn trung bình đo lẫn tải máy. Bản đầu lấy trung bình của
    # 2 lần và cho ra "reduce cả hai 151 ms" NHỎ HƠN "reduce chỉ màu 228 ms" — một kết quả bất
    # khả thi về mặt logic, và đó là dấu hiệu duy nhất cho thấy phép đo hỏng chứ không phải code.
    for name, fn in cases:
        fn()                                                   # làm nóng bộ đệm
        best = min(_once(fn) for _ in range(5))
        print(f"  {name:24s} {best * 1000:7.1f} ms")


if __name__ == "__main__":
    main()
