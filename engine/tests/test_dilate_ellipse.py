# -*- coding: utf-8 -*-
"""
GATE EN-01 (22/08/2026) — `core.dilate_ellipse` phải TRÙNG BIT `cv2.dilate` kernel ellipse
ở mọi bán kính, và phải rẻ ở bán kính lớn.

VÌ SAO CÓ FILE NÀY: xuất ảnh cận mặt (IPD 1,7–2,3k px ở 45 MP) mất 79–184 s thay vì ~18 s,
trong đó ba chỗ nở mask theo 0,25·IPD bằng cv2.dilate (hairline_reclaim, poly_mask, dải cấm
LaMa) ăn 30–60 s — kernel ~1 100² ô rê qua 33–45 MP. Đổi sang biến đổi khoảng cách trên lưới
2× (docstring `core.dilate_ellipse`) đưa mỗi lời gọi về dưới 1,2 s, và ảnh xuất TRÙNG BIT
(sha256 PNG BCPP_03062026_L3_8 + demo_train_47 trước/sau đo ngày 22/08: bằng nhau; thời gian
79→39 s và 184→69 s).

Cái được canh ở đây là hai vế, và vế 1 quan trọng hơn:
  1. TRÙNG BIT với cv2.dilate ở 9 bán kính × 3 mật độ × 4 lượt + các ca biên (hạt sát mép,
     mask rỗng, mask đầy, ảnh cao để chạy nhiều dải) — ai «tối ưu» tiếp mà lệch một pixel là
     đổi ảnh xuất, đỏ ngay ở đây chứ không phải ở tay khách.
  2. TỐC ĐỘ: r = 422 trên mask 5250×6296 phải dưới 4 s (đo 0,9 s; cv2.dilate cùng khổ 25–37 s).

Chạy:  engine/.venv/bin/python tests/test_dilate_ellipse.py   (~20 s)
"""
from __future__ import annotations

import sys
import time
from pathlib import Path

import cv2
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from retouch.core import dilate_ellipse, poly_mask  # noqa: E402


def _cu(m: np.ndarray, r: int) -> np.ndarray:
    k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1, 2 * r + 1))
    return cv2.dilate(m.astype(np.uint8), k) > 0


def _poly_cu(shape, pts, grow):
    """Biểu thức `poly_mask` TRƯỚC 22/08 — chép nguyên văn để so."""
    h, w = shape
    q = np.round(pts).astype(np.int32)
    k = (int(max(1, grow)) | 1) if grow > 0 else 0
    m = np.zeros((h, w), np.uint8)
    cv2.fillPoly(m, [q], 255)
    if k <= 1:
        return m.astype(np.float32) / 255.0
    return cv2.dilate(m, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k, k))).astype(np.float32) / 255.0


def main() -> int:
    rng = np.random.default_rng(2208)
    n = 0
    print("1 · trùng bit cv2.dilate — mask ngẫu nhiên")
    for r in (1, 2, 3, 5, 8, 13, 21, 50, 97):
        for dens in (0.0005, 0.002, 0.05):
            for _ in range(4):
                m = rng.random((300, 700)) < dens
                d = int((_cu(m, r) != dilate_ellipse(m, r)).sum())
                assert d == 0, f"r={r} dens={dens}: lệch {d} px"
                n += 1
    print(f"   {n} ca, 0 px lệch")

    print("2 · ca biên — hạt sát mép, nhiều dải, rỗng, đầy")
    m = np.zeros((3000, 200), bool)
    m[0, 0] = m[2999, 199] = m[1500, 100] = True
    for r in (5, 300):
        assert (_cu(m, r) == dilate_ellipse(m, r)).all(), f"mép r={r}"
    assert not dilate_ellipse(np.zeros((50, 50), bool), 9).any(), "mask rỗng phải ra rỗng"
    assert dilate_ellipse(np.ones((50, 50), bool), 9).all(), "mask đầy phải ra đầy"
    assert (dilate_ellipse(m, 0) == m).all(), "r=0 là chính mask"
    print("   đạt")

    print("3 · poly_mask trùng bit biểu thức cũ")
    for _ in range(30):
        pts = rng.uniform(50, 600, (12, 2))
        g = float(rng.choice([0, 1, 2, 3, 7, 30, 61, 200]))
        assert np.array_equal(_poly_cu((700, 900), pts, g), poly_mask((700, 900), pts, g)), f"grow={g}"
    print("   30 ca đạt")

    print("4 · tốc độ r=422 trên 5250×6296 (khổ mảnh cắt BCPP_03062026_L3_8)")
    big = np.zeros((5250, 6296), np.uint8)
    cv2.ellipse(big, (3000, 1200), (1800, 700), 10, 0, 360, 1, -1)
    cv2.ellipse(big, (900, 2600), (300, 1500), -20, 0, 360, 1, -1)
    t0 = time.perf_counter()
    out = dilate_ellipse(big, 422)
    dt = time.perf_counter() - t0
    assert out.sum() > big.sum(), "không nở gì cả"
    print(f"   {dt:.2f} s (cv2.dilate cùng khổ đo 25–37 s)")
    assert dt < 4.0, f"chậm bất thường: {dt:.1f} s"
    print("ĐẠT — dilate_ellipse trùng bit và rẻ")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
