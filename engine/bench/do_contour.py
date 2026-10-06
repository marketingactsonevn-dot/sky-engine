#!/usr/bin/env python3
"""
SOI ĐƯỜNG BAO MẶT (`retouch.contour`) TRÊN ẢNH DEMO — PNG minh hoạ vào `engine/bench/contour/` và mọi
số đo của `contour.evaluate` (mép · tin được · xâm lấn · lệch hai model · bán kính gần/xa camera).

Bàn đo, không phải cổng: bất biến phải-đúng (toạ độ hữu hạn, θ tăng đều, chân tóc có tóc phía ngoài,
đường suy giảm chạy được) là test ở `tests/test_contour_bat_bien.py`.

    engine/.venv/bin/python engine/bench/do_contour.py
"""
from __future__ import annotations

import glob
import sys
import time
from pathlib import Path

import cv2
import numpy as np

ENGINE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ENGINE))

from retouch import core, landmarks  # noqa: E402
from retouch.contour import EDGE_SILHOUETTE, evaluate, extract, render  # noqa: E402


def main() -> int:
    """
    Chạy trên mọi ảnh demo: xuất PNG minh hoạ vào `bench/contour/`, in mọi số đo.

    Cố ý KHÔNG có ngưỡng pass/fail cứng cho `edge_snap`: ảnh demo không đủ để tuyên bố một ngưỡng.
    Hàm này fail khi không dò được mặt, và IN RA số để người đọc tự kết luận; bất biến phải-đúng
    của đường bao ở `tests/test_contour_bat_bien.py`.
    """
    raw = sorted(glob.glob(str(ENGINE.parent / "Demo" / "Ảnh Raw demo" / "*.JPG")))
    out_dir = ENGINE / "bench" / "contour"
    out_dir.mkdir(parents=True, exist_ok=True)
    if not raw:
        print("không tìm thấy ảnh demo", file=sys.stderr)
        return 1

    agg: dict[str, list[float]] = {"snap_mean": [], "snap_p95": [], "cross_mean": [],
                                   "cross_p95": [], "anat_mean": [], "anat_p95": []}
    ok = True
    for p in raw:
        bgr = core.imread(p)
        h, w = bgr.shape[:2]
        s = 1400.0 / max(h, w)
        bgr = cv2.resize(bgr, (round(w * s), round(h * s)), interpolation=cv2.INTER_AREA)
        faces = landmarks.detect(bgr, 140)
        if not faces:
            print(f"FAIL {Path(p).name}: không dò được mặt")
            ok = False
            continue
        face = faces[0]
        t0 = time.time()
        cs = extract(bgr, face)
        dt = (time.time() - t0) * 1000.0
        ev = evaluate(bgr, face, cs)

        name = Path(p).stem
        cv2.imwrite(str(out_dir / f"{name}.png"), render(bgr, cs))

        print(f"\n=== {Path(p).name}  {dt:.0f} ms  src={'+'.join(cs.sources)}")
        print(f"    yaw {cs.yaw_deg:+.1f}  near={cs.near_side}  subject_left is "
              f"{cs.image_side_of_subject_left}  face_width={cs.face_width_px:.0f}px")
        print(f"    mép: {ev['edge_histogram']}  tin được {ev['trusted_fraction']*100:.0f}% tia"
              f"  xâm lấn {ev['intrusion_rays']} tia")
        print(f"    edge_error (% bề rộng mặt) {ev['edge_error_all']}"
              f"  bỏ vì thiếu tương phản {ev['edge_error_skipped_no_contrast']}"
              f"  chạm mép cửa sổ {ev['edge_error_at_window_rim']}")
        for k, vv in ev["edge_error"].items():
            print(f"        {k:<12} {vv}")
        for k, vv in ev["cross_model"].items():
            print(f"    hai model lệch nhau {k:<11} {vv}")
        for k, vv in ev["boundary_follows"].items():
            print(f"    viền hợp nhất bám  {k:<12} {vv}")
        print(f"    anatomical_gap             {ev['anatomical_gap']}")
        far = "subject_left" if cs.near_side == "subject_right" else "subject_right"
        rn, rf = ev[f"radius_{cs.near_side}"], ev[f"radius_{far}"]
        print(f"    bán kính GẦN camera  ({cs.near_side:<14}) {rn}")
        print(f"    bán kính XA  camera  ({far:<14}) {rf}")
        print(f"    → nhìn thấy/giải phẫu: gần {rn['visible_ipd']/rn['anatomical_ipd']:.3f}  "
              f"xa {rf['visible_ipd']/rf['anatomical_ipd']:.3f}  "
              f"(hai bên KHÔNG cùng bán kính, và không có phép mirror nào)")
        fh = cs.forehead_hairline(face)
        print(f"    chân tóc: {len(cs.hairline)} đoạn {[len(c) for c in cs.hairline]} đỉnh; "
              f"riêng TRÊN TRÁN: {len(fh)} đoạn {[len(c) for c in fh]} đỉnh")

        agg["snap_mean"].append(ev["edge_error_all"]["mean"])
        agg["snap_p95"].append(ev["edge_error_all"]["p95"])
        agg["cross_mean"].append(ev["cross_model"][EDGE_SILHOUETTE]["mean"])
        agg["cross_p95"].append(ev["cross_model"][EDGE_SILHOUETTE]["p95"])
        agg["anat_mean"].append(ev["anatomical_gap"]["mean"])
        agg["anat_p95"].append(ev["anatomical_gap"]["p95"])

    print(f"\n=== TỔNG ({len(raw)} ảnh demo — không đủ để tổng quát hoá)")
    for k, vv in agg.items():
        if vv:
            print(f"    {k:<11} trung bình {np.mean(vv):5.2f}%   xấu nhất {np.max(vv):5.2f}%")
    print(f"    PNG: {out_dir}")
    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
