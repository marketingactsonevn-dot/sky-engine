#!/usr/bin/env python3
"""
CỌ TÔ HIỆU ỨNG CỤC BỘ (P0 đợt 9) — nhóm đầu tiên: Sharpening.

Năm lời hứa, mỗi lời một ca — và ca ĐẦU là bài học đắt nhất của repo:

1. `from_dict` KHÔNG nuốt nét cọ (bài học «bỏ khoá lạ im lặng» — thiếu ca này thì UI gửi nét
   mà engine lặng lẽ vứt, không ai hay).
2. Không nét nào → đường sharpen TRÙNG BIT hôm qua (blend trả thẳng `effected`).
3. Nét TÔ THÊM → hiệu ứng CHỈ trong vùng nét: ngoài nét trùng bit ảnh CHƯA sharpen.
4. Nét TÔ BỚT đơn độc → toàn khung TRỪ vùng bớt.
5. Nhóm lạ («noise») không rơi vào lời gọi của «sharpen» — mask chung nhưng không lẫn nhóm.

Chạy:  engine/.venv/bin/python tests/test_local_brush.py
"""
from __future__ import annotations

import sys
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "engine"))

from retouch import localmask, sharpen  # noqa: E402
from retouch.params import RetouchParams  # noqa: E402

rng = np.random.default_rng(7)
IMG = rng.random((400, 600, 3)).astype(np.float32)


def main() -> int:
    ok = True

    # 1 · from_dict giữ nét — con đường UI → engine phải sống.
    p = RetouchParams.from_dict({
        "sharpen": {"amount": 60.0},
        "local": {"strokes": [
            {"group": "sharpen", "radius": 0.05,
             "points": [0.1, 0.5, 0.3, 0.5], "erase": False},
            {"group": "sharpen", "radius": 0.04,
             "points": [0.8, 0.5, 0.9, 0.5], "erase": True},
        ]},
    })
    good = (len(p.local.strokes) == 2 and p.local.strokes[0].group == "sharpen"
            and abs(p.local.strokes[0].radius - 0.05) < 1e-9
            and p.local.strokes[1].erase is True)
    ok &= good
    print(f"  {'ĐẠT' if good else 'HỎNG'}  from_dict giữ nét: {len(p.local.strokes)} nét, "
          f"radius {p.local.strokes[0].radius if p.local.strokes else '—'}, "
          f"erase[1]={p.local.strokes[1].erase if len(p.local.strokes) > 1 else '—'}")

    base = IMG
    eff = sharpen.apply(base, p.sharpen)

    # 2 · Không nét → trùng bit đường cũ.
    m0 = localmask.build(base.shape[:2], localmask.strokes_for(RetouchParams().local, "sharpen"))
    out0 = localmask.blend(base, eff, m0)
    good = m0 is None and out0 is eff
    ok &= good
    print(f"  {'ĐẠT' if good else 'HỎNG'}  không nét → trùng bit (mask None, trả thẳng effected)")

    # 3 · Nét TÔ THÊM ở nửa trái: phải trái đổi, phải phải NGUYÊN.
    add_only = [s for s in p.local.strokes if not s.erase]
    m = localmask.build(base.shape[:2], add_only)
    out = localmask.blend(base, eff, m)
    left = np.abs(out[:, :200] - base[:, :200]).max()
    right = np.abs(out[:, 400:] - base[:, 400:]).max()
    good = m is not None and left > 1e-4 and right == 0.0
    ok &= good
    print(f"  {'ĐẠT' if good else 'HỎNG'}  tô thêm nửa trái: trong nét |Δ|max={left:.5f} (>0) · "
          f"ngoài nét |Δ|max={right} (phải đúng 0)")

    # 4 · Chỉ nét BỚT ở góc phải: toàn khung ăn hiệu ứng TRỪ vùng bớt.
    ers_only = [s for s in p.local.strokes if s.erase]
    m = localmask.build(base.shape[:2], ers_only)
    out = localmask.blend(base, eff, m)
    corner = np.abs(out[195:205, 505:515] - base[195:205, 505:515]).max()   # tâm nét bớt
    far = np.abs(out[:, :200] - eff[:, :200]).max()                          # xa nét bớt
    good = corner < 1e-4 and far == 0.0
    ok &= good
    print(f"  {'ĐẠT' if good else 'HỎNG'}  chỉ tô bớt: tâm vùng bớt |Δ so gốc|={corner:.6f} (≈0) · "
          f"xa vùng bớt trùng bản sharpen ({far})")

    # 5 · Nhóm không lẫn nhau.
    p2 = RetouchParams.from_dict({"local": {"strokes": [
        {"group": "noise", "radius": 0.05, "points": [0.1, 0.5, 0.3, 0.5]}]}})
    good = localmask.strokes_for(p2.local, "sharpen") == []
    ok &= good
    print(f"  {'ĐẠT' if good else 'HỎNG'}  nét nhóm «noise» không rơi vào lời gọi «sharpen»")

    print("=" * 64)
    print("ĐẠT HẾT" if ok else "CÓ MỤC HỎNG")
    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
