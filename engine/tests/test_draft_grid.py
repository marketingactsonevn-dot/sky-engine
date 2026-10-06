#!/usr/bin/env python3
"""
E2 — phiên NHÁP lưới MLS thô (Đại ca duyệt 02/08): kéo thanh bóp mặt mượt hơn, thả tay là nét.

Ba điều phải đúng, mỗi điều một ca:

1. Phiên nháp THẬT SỰ mang lưới 128 — không phải chỉ có cờ mà tuning vẫn 192 (họ lỗi
   «có mã mà không ai gọi»).
2. Cùng ảnh cùng params, bản nháp phải KHÁC bản nét — khác là bằng chứng lưới thô có
   hiệu lực. Nếu trùng bit thì cờ draft đang không làm gì cả.
3. KHÔNG LẪN CACHE: render nét → render nháp → render nét lại, hai bản nét phải trùng
   TỪNG BYTE. Lẫn phiên là người dùng thả tay xong vẫn nhìn ảnh lưới thô — lỗi câm.

Chạy:  engine/.venv/bin/python tests/test_draft_grid.py
"""
from __future__ import annotations

import sys
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "engine"))

from retouch import pipeline  # noqa: E402
from retouch.params import preset_for  # noqa: E402

DEMO = ROOT / "Demo" / "Ảnh Raw demo" / "BCPP_03062026_L3_8.JPG"


def main() -> int:
    ok = True

    p = preset_for("female")
    p.reshape.v_shape_l = 25.0
    p.reshape.v_shape_r = 25.0
    p.reshape.eye_size_l = 15.0
    p.reshape.eye_size_r = 15.0

    fine = pipeline.session_for(DEMO, 900)
    draft = pipeline.session_for(DEMO, 900, draft=True)

    good = fine.t.mls_grid != draft.t.mls_grid == pipeline.DRAFT_MLS_GRID
    ok &= good
    print(f"  {'ĐẠT' if good else 'HỎNG'}  phiên nháp mang lưới thật: nét {fine.t.mls_grid} · "
          f"nháp {draft.t.mls_grid} (kỳ vọng {pipeline.DRAFT_MLS_GRID})")

    a1 = fine.render(p)
    b = draft.render(p)
    d = float(np.abs(a1 - b).max())
    good = d > 0.0
    ok &= good
    print(f"  {'ĐẠT' if good else 'HỎNG'}  nháp KHÁC nét (lưới thô có hiệu lực): max|Δ| = {d:.6f}")

    # Cùng preset dựng lại từ đầu — như app gửi body mới mỗi khung.
    p2 = preset_for("female")
    p2.reshape.v_shape_l = 25.0
    p2.reshape.v_shape_r = 25.0
    p2.reshape.eye_size_l = 15.0
    p2.reshape.eye_size_r = 15.0
    a2 = pipeline.session_for(DEMO, 900).render(p2)
    leak = float(np.abs(a1 - a2).max())
    good = leak == 0.0
    ok &= good
    print(f"  {'ĐẠT' if good else 'HỎNG'}  không lẫn cache nét↔nháp: nét trước/sau bản nháp "
          f"max|Δ| = {leak:.6f} (phải đúng 0)")

    print("=" * 60)
    print("ĐẠT HẾT" if ok else "CÓ MỤC HỎNG")
    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
