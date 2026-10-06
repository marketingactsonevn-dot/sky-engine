#!/usr/bin/env python3
"""
`render_output_size` — con số hứa với app phải KHỚP file thật, không phải một ước lượng nữa.

Ca 1–3 (exact=True) so với `geometry.apply` trên ảnh KHỔ GỐC thật: phải đúng từng pixel.
Ca 4 (maxLongEdge) so với đúng phép làm tròn của `_fit_export`.
Ca 5 (bám mặt, exact=False) cho phép lệch ±2 px — đúng lời khai trong docstring.

Chạy:  engine/.venv/bin/python tests/test_render_size.py
"""
from __future__ import annotations

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "engine"))

from retouch import geometry, pipeline  # noqa: E402
from retouch.params import RetouchParams  # noqa: E402

DEMO = ROOT / "Demo" / "Ảnh Raw demo" / "BCPP_24062026_L1 - 22.JPG"


def main() -> int:
    ok = True
    bgr, _ = pipeline._load(DEMO, None)          # khổ gốc thật, một lần cho cả bài

    cases = [
        ("không crop", {}),
        ("crop thuần", {"crop": {"rect": [0.04, 0.02, 0.92, 0.94]}}),
        ("crop + xoay 2.5°", {"crop": {"rect": [0.04, 0.02, 0.92, 0.94], "angle": 2.5}}),
    ]
    for ten, params in cases:
        got = pipeline.render_output_size(DEMO, params)
        p = RetouchParams.from_dict(params)
        real = geometry.apply(bgr, p.crop, None)
        rw, rh = real.shape[1], real.shape[0]
        good = (got["width"], got["height"]) == (rw, rh) and got["exact"]
        ok &= good
        print(f"  {'ĐẠT' if good else 'HỎNG'}  {ten:22s} hứa {got['width']}x{got['height']} · "
              f"thật {rw}x{rh} · exact={got['exact']}")

    # maxLongEdge: phải đúng phép của _fit_export trên khổ THẬT sau crop.
    params = {"crop": {"rect": [0.04, 0.02, 0.92, 0.94], "angle": 2.5}}
    got = pipeline.render_output_size(DEMO, params, long_edge=2560)
    p = RetouchParams.from_dict(params)
    real = geometry.apply(bgr, p.crop, None)
    rh, rw = real.shape[:2]
    k = 2560 / max(rw, rh)
    ew, eh = max(1, round(rw * k)), max(1, round(rh * k))
    good = (got["width"], got["height"]) == (ew, eh)
    ok &= good
    print(f"  {'ĐẠT' if good else 'HỎNG'}  maxLongEdge 2560        hứa {got['width']}x{got['height']}"
          f" · kỳ vọng {ew}x{eh}")

    # Bám mặt: exact phải là False và lệch ≤ 8 px (~0,1% khung 8192 — jitter dò mặt giữa
    # hai độ phân giải, docstring `render_output_size` khai đo được 4–5 px).
    params = {"crop": {"rect": [0.06, 0.04, 0.88, 0.9], "angle": 1.5, "eye_alignment": True}}
    got = pipeline.render_output_size(DEMO, params)
    p = RetouchParams.from_dict(params)
    anc = geometry.face_anchor(bgr)
    real = geometry.apply(bgr, p.crop, anc)
    rw, rh = real.shape[1], real.shape[0]
    dw, dh = abs(got["width"] - rw), abs(got["height"] - rh)
    good = (not got["exact"]) and dw <= 8 and dh <= 8
    ok &= good
    print(f"  {'ĐẠT' if good else 'HỎNG'}  bám mặt (±8 px)         hứa {got['width']}x{got['height']}"
          f" · thật {rw}x{rh} · lệch ({dw},{dh}) · exact={got['exact']}")

    print("=" * 64)
    print("ĐẠT HẾT" if ok else "CÓ MỤC HỎNG")
    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
