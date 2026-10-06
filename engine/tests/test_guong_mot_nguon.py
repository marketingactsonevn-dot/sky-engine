#!/usr/bin/env python3
"""
MỘT NGUỒN GƯƠNG TRÁI↔PHẢI — `anatomy.MIRROR`, và nó phải đúng HÌNH HỌC.

    engine/.venv/bin/python -m pytest engine/tests/test_guong_mot_nguon.py -q

Tới 23/09 engine có HAI bảng gương: `anatomy.MIRROR` (478 id — reshape/protect/pipeline đọc) và
`keyframe.MIRROR` (160 id chép tay — faceregions đọc). Chúng lệch nhau ở 18 id, và đo trên ảnh trực
diện thì MỖI bảng sai một nửa: bảng khung cho 14 điểm cánh mũi tự soi gương (lệch 0,17–0,59 IPD),
bảng giải phẫu ghép vòng mống mắt 469↔474 / 471↔476 (lệch 0,205 IPD; cặp đúng 0,001–0,003).
Nay `keyframe.MIRROR` là `anatomy.MIRROR` thu hẹp, và file này canh ba điều:
  1. một nguồn — bảng khung TRÙNG bảng giải phẫu trên mọi id của nó;
  2. involution — gương của gương là chính nó, trên cả 478 id;
  3. đúng hình học trên ảnh trực diện (demo_train_26, yaw 1,8°): phản xạ u → −u của MỌI id rơi cách
     điểm cặp của nó dưới 0,15 IPD (bất đối xứng tự nhiên lớn nhất đo được 0,116 IPD ở 143↔265; bảng
     sai nhỏ nhất 0,168), và riêng vòng mống mắt thì cặp phải là điểm GẦN NHẤT của vòng bên kia.
"""
from __future__ import annotations

import sys
from pathlib import Path

import cv2
import numpy as np
import pytest

ENGINE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ENGINE))

from retouch import anatomy, core, keyframe, landmarks, tuning  # noqa: E402

ANH = ENGINE.parent / "Demo" / "Ảnh Raw demo" / "demo_train_26.JPG"
_UV: list = []


def _uv_truc_dien() -> np.ndarray:
    """Toạ độ chuẩn (u, v) của 478 id trên ảnh trực diện @900 — dò một lần."""
    if not _UV:
        if not ANH.exists():
            pytest.skip(f"thiếu ảnh kiểm {ANH}")
        src = core.imread(str(ANH))
        h, w = src.shape[:2]
        s = min(1.0, 900 / max(h, w))
        bgr = core.to_float(cv2.resize(src, (round(w * s), round(h * s)), interpolation=cv2.INTER_AREA))
        faces = landmarks.detect(bgr, oval_points=tuning.EngineTuning().oval_points)
        assert faces, f"không dò được mặt: {ANH.name}"
        f = faces[0]
        assert abs(float(np.rad2deg(f.yaw))) < 5.0, "ảnh kiểm phải trực diện"
        _UV.append(f.to_canonical(f.pts.astype(np.float64)))
    return _UV[0]


def test_mot_nguon():
    lech = {i: (m, int(anatomy.MIRROR[i])) for i, m in keyframe.MIRROR.items()
            if m != int(anatomy.MIRROR[i])}
    assert not lech, f"keyframe.MIRROR lệch anatomy.MIRROR: {lech}"
    assert set(keyframe.MIRROR) == set(keyframe.KEY_POINTS)


def test_involution():
    g = anatomy.MIRROR
    assert len(g) == 478
    hong = [i for i in range(len(g)) if int(g[int(g[i])]) != i]
    assert not hong, f"gương của gương không về chính nó: {hong[:10]}"


def test_dung_hinh_hoc_tren_anh_truc_dien():
    uv = _uv_truc_dien()
    g = anatomy.MIRROR
    phan_xa = uv * np.array([-1.0, 1.0])
    d = np.linalg.norm(phan_xa - uv[g], axis=1)
    te = np.argsort(-d)[:5]
    assert float(d.max()) < 0.15, \
        "cặp gương sai hình học: " + ", ".join(f"{i}↔{int(g[i])} {d[i]:.3f} IPD" for i in te)
    for vong, ben_kia in ((anatomy.IRIS_RING_L, anatomy.IRIS_RING_R),
                          (anatomy.IRIS_RING_R, anatomy.IRIS_RING_L)):
        for i in vong:
            gan = min(ben_kia, key=lambda j: float(np.linalg.norm(phan_xa[i] - uv[j])))
            assert int(g[i]) == gan, f"mống mắt {i}: gương là {int(g[i])}, điểm gần nhất là {gan}"


if __name__ == "__main__":
    raise SystemExit(pytest.main([__file__, "-q"]))
