#!/usr/bin/env python3
"""
Đo MỘT khung kéo thanh MÀU (reshape đứng yên) — đúng kịch bản ô nhớ nhiều khe phục vụ.

    engine/.venv/bin/python bench/time_drag.py "<đường dẫn ảnh>" [số khung]

In: thời gian từng khung + MIN. Ảnh 2 mặt ở bản một-ô sẽ thấy displacement chạy lại mỗi khung.
Số đo 02/08 trên ảnh ghép 2 mặt 1600px: bản một-ô 1 190 ms/khung, bản `_Slots` 671 ms (1,77×).

BẪY ĐÃ DẪM (giữ nguyên trong mã): phải dựng params MỚI mỗi khung. Mutate một object tại chỗ
thì `GeomCache` (khoá là bản sao NÔNG — chung object con) so `==` luôn bằng → trúng đệm oan
→ 0,0 ms/khung và kết luận sai. App thật không dính vì mỗi request build params riêng.
"""
import sys
import time
from pathlib import Path

ENGINE = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ENGINE))
sys.path.insert(0, str(ENGINE / "bench"))

from retouch import pipeline          # noqa: E402
from profile_drag import realistic    # noqa: E402

photo = sys.argv[1]
n = int(sys.argv[2]) if len(sys.argv) > 2 else 7

s = pipeline.Session(photo, 1600).warm()
print(f"{Path(photo).name}: {len(s.faces)} mặt, khổ {s.bgr.shape[1]}x{s.bgr.shape[0]}")

p = realistic(reshape_on=True)
t0 = time.perf_counter()
s.render(p)
print(f"  first  {(time.perf_counter() - t0) * 1e3:8.1f} ms")

times = []
for i in range(n):
    # PARAMS MỚI MỖI KHUNG — như app thật (mỗi request build một RetouchParams riêng).
    # Mutate tại chỗ thì trúng GeomCache oan: khoá lưu bản sao NÔNG, chung object con.
    p = realistic(reshape_on=True)
    p.color.temperature = 8.0 + 0.5 * (i + 1)      # chỉ kéo thanh màu — reshape đứng yên
    t0 = time.perf_counter()
    s.render(p)
    dt = (time.perf_counter() - t0) * 1e3
    times.append(dt)
    print(f"  khung  {dt:8.1f} ms")
print(f"  MIN    {min(times):8.1f} ms   (qua {n} khung)")
