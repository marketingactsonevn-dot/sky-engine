#!/usr/bin/env python3
"""
BẤT BIẾN ĐƯỜNG BAO MẶT (`retouch.contour.extract`) — phải đúng trên MỌI ảnh demo @1400.

    engine/.venv/bin/python -m pytest engine/tests/test_contour_bat_bien.py -q

Fail ở đây là HỎNG, không phải «số chưa đẹp»:
  1. toạ độ hữu hạn — một NaN đi vào JSON là mất cả response overlay;
  2. θ tăng đều — ba đường nằm trên CÙNG lưới góc, nếu không mọi phép trừ giữa hai đường vô nghĩa;
  3. CHÂN TÓC THẬT SỰ LÀ GIAO CỦA DA VÀ TÓC — phía ngoài mọi đỉnh «chân tóc» phải có tóc (một đường
     suy ra từ landmark trán trượt bài này ngay, vì ngoài nó không có tóc);
  4. đường suy giảm chạy được — tắt faceparse / segmenter / cả hai: không ném, không đổi số đỉnh.

Bản tự kiểm cũ trong `contour.py` (chưa từng chạy trong gate nào trước 23/09) còn một mệnh đề «ở
cung đo được, `estimated_full` TRÙNG `visible_skin` tới 1e-9» — đỏ trên mọi ảnh vì `estimated_full`
CỐ Ý làm trơn chính đường ra 3° (`EST_SMOOTH_SIGMA_DEG`, chữa «zigzag»). Mệnh đề ấy tả thiết kế đã
thay, nên KHÔNG chuyển sang đây. Số đo để người đọc tự kết luận ở `bench/do_contour.py`.
"""
from __future__ import annotations

import sys
from pathlib import Path

import cv2
import numpy as np
import pytest

ENGINE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ENGINE))

from retouch import core, landmarks, segment  # noqa: E402
from retouch.contour import PROBE_STEP, _sample, extract  # noqa: E402

DEMO = ENGINE.parent / "Demo" / "Ảnh Raw demo"
ANH = sorted(DEMO.glob("*.JPG"))


def _nap(p: Path):
    bgr = core.imread(str(p))
    h, w = bgr.shape[:2]
    s = 1400.0 / max(h, w)
    bgr = cv2.resize(bgr, (round(w * s), round(h * s)), interpolation=cv2.INTER_AREA)
    faces = landmarks.detect(bgr, 140)
    assert faces, f"không dò được mặt: {p.name}"
    return bgr, faces[0]


@pytest.mark.skipif(not ANH, reason=f"thiếu ảnh demo ở {DEMO}")
@pytest.mark.parametrize("p", ANH, ids=[p.name for p in ANH])
def test_bat_bien_duong_bao(p):
    bgr, face = _nap(p)
    cs = extract(bgr, face)
    loi: list[str] = []

    for c in (cs.anatomical_oval, cs.visible_skin, cs.estimated_full):
        if not np.isfinite(c.points_xy).all():
            loi.append(f"{c.kind} có toạ độ không hữu hạn")
        if not np.all(np.diff(c.theta) > 0):
            loi.append(f"{c.kind} có θ không tăng đều")

    sf = segment.segment(bgr)
    if sf is not None and cs.hairline:
        h, w = bgr.shape[:2]
        origin_uv = face.to_canonical(np.array(cs.origin_xy, np.float64)[None, :])[0]
        bad = tot = 0
        for c in cs.hairline:
            uv_out = origin_uv[None, :] + np.stack(
                [np.cos(c.theta), np.sin(c.theta)], 1) * (c.radius_ipd + PROBE_STEP)[:, None]
            hair = _sample(sf.hair, face.from_canonical(uv_out).astype(np.float32).reshape(-1, 1, 2),
                           (h, w))
            tot += len(c)
            bad += int((hair.ravel() < 0.35).sum())
        if bad:
            loi.append(f"{bad}/{tot} đỉnh «chân tóc» KHÔNG có tóc ở phía ngoài")

    for kw in ({"use_faceparse": False}, {"use_segment": False},
               {"use_faceparse": False, "use_segment": False}):
        try:
            d = extract(bgr, face, **kw)
        except Exception as exc:                       # noqa: BLE001 — đây chính là thứ đang kiểm
            loi.append(f"suy giảm {kw} ném lỗi: {exc}")
            continue
        if len(d.estimated_full) != len(cs.estimated_full):
            loi.append(f"suy giảm {kw} đổi số đỉnh")

    assert not loi, f"{p.name}: " + " · ".join(loi)


if __name__ == "__main__":
    raise SystemExit(pytest.main([__file__, "-q"]))
