#!/usr/bin/env python3
"""
R2 (26/09) — NÂNG CÔNG THỨC MỘT RAW ĐANG MỞ, rồi ⌘Z / ⌘⇧Z: đúng nhịp request của app (`usePreviewScheduler`: Before mang
`pipeline_version` của ảnh + crop, `khongDem`; After mang cả công thức) — engine phải

  · giữ đúng MỘT phiên nét cho mỗi danh tính giải mã (bản 6: đường cũ · bản 7: vai sáng nén) — cả chuỗi 6 → 7 → 6 → 7
    dựng HAI phiên, không phiên trùng;
  · trả Before khớp công thức hiện hành: Before bản 7 khác Before bản 6 (RAW), ⌘Z trả đúng byte Before 6, ⌘⇧Z đúng byte 7.
    Đối chứng dương: Before gửi THIẾU bản (`{}` — hình trước rà soát 26/09) dưới công thức 7 ra byte bản 6 ⇒ phép so byte
    bắt được Before lỗi thời.

Chạy:  cd engine && .venv/bin/python -m pytest tests/test_nang_cap_phien.py -q
"""
from __future__ import annotations

import sys
from pathlib import Path

import pytest

ENGINE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ENGINE))

CR3 = ENGINE / "bench" / "raw" / "canon_m50.CR3"
KHO = 640
CROP = {"rect": [0.1, 0.1, 0.9, 0.9]}


def test_nang_cap_raw_dang_mo_undo_redo():
    from retouch import pipeline
    if not CR3.exists():
        pytest.fail(f"thiếu {CR3.name} — lấy bằng: engine/.venv/bin/python engine/bench/lay_raw_mau.py", pytrace=False)
    p = str(CR3)

    def mo(ban: int) -> bytes:
        b, _ = pipeline.render_preview(p, {"pipeline_version": ban, "crop": CROP}, max_size=KHO, khong_dem=True)
        pipeline.render_preview(p, {"pipeline_version": ban, "crop": CROP, "color": {"exposure": 0.3}}, max_size=KHO)
        return b

    def so_phien() -> int:
        return len([k for k in pipeline._SESSIONS if k[0] == p and k[1] == KHO and not k[2]])

    pipeline.drop_sessions()
    try:
        b6 = mo(6)
        assert so_phien() == 1
        b7 = mo(7)                 # nâng cấp
        assert so_phien() == 2
        b6_lui = mo(6)             # ⌘Z
        b7_toi = mo(7)             # ⌘⇧Z
        n = so_phien()
        thieu, _ = pipeline.render_preview(p, {"crop": CROP}, max_size=KHO, khong_dem=True)
    finally:
        pipeline.drop_sessions()
    print(f"\n  phiên nét sau 6→7→6→7: {n}")
    assert n == 2, f"{n} phiên nét cho hai danh tính giải mã"
    assert b7 != b6, "Before RAW bản 7 phải là tấm giải mã sâu, không phải Before bản 6"
    assert b6_lui == b6 and b7_toi == b7, "⌘Z / ⌘⇧Z không trả đúng Before của công thức"
    assert thieu == b6 != b7, "đối chứng: Before thiếu bản dưới công thức 7 ra byte bản 6 (lỗi thời)"


if __name__ == "__main__":
    import pytest
    raise SystemExit(pytest.main([__file__, "-q"]))
