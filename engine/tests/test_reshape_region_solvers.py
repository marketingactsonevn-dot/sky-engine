"""Hợp đồng hình học gốc cho bốn solver Reshape vừa tách vùng."""
from __future__ import annotations

import sys
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from retouch import anatomy, reshape  # noqa: E402
from retouch.params import ReshapeParams  # noqa: E402


class FakeFace:
    """Mặt chuẩn tối giản; đủ để kiểm target trước MLS mà không nạp model."""

    def __init__(self, yaw_deg: float = 0.0) -> None:
        self.ipd = 1.0
        self.yaw = np.deg2rad(yaw_deg)
        self.pts = np.zeros((478, 2), np.float32)
        for i in range(478):
            partner = int(anatomy.MIRROR[i])
            key = min(i, partner)
            x = 0.18 + (key % 17) * 0.031
            y = -0.72 + (key % 29) * 0.083
            self.pts[i] = ((-x if i > partner else x), y)

        # Viền có thứ tự hình học thật để normal/spline có nghĩa.
        n = len(anatomy.OVAL_ORDER)
        for j, idx in enumerate(anatomy.OVAL_ORDER):
            angle = -np.pi / 2 + 2 * np.pi * j / n
            self.pts[idx] = (0.95 * np.cos(angle), 0.25 + 1.35 * np.sin(angle))

        # Một bất đối xứng nhỏ để Symmetrize có residual thật.
        self.pts[list(anatomy.EYE_RING_L), 0] += 0.035
        self.oval = self.pts[list(anatomy.OVAL_ORDER)]

    def to_canonical(self, points):
        return np.asarray(points, np.float32)

    def from_canonical(self, points):
        return np.asarray(points, np.float32)


def run() -> None:
    face = FakeFace()
    active = ReshapeParams(
        double_chin=30,
        forehead_height=45,
        feature_spacing=50,
        symmetrize=50,
    )
    names = {name for name, _, _ in reshape._group_params(active)}
    assert {"submental", "forehead", "feature_spacing", "symmetry"} <= names, names
    assert {"submental", "forehead", "feature_spacing", "symmetry"} <= reshape._CURVE_GROUPS

    # Double Chin là một cung mở: hai đầu đứng yên, đỉnh giữa dịch mạnh nhất, profile trơn.
    src, dst = reshape._submental_curve_uv(face, ReshapeParams(double_chin=30))
    delta = dst - src
    mag = np.linalg.norm(delta, axis=1)
    assert len(src) >= 7
    assert mag[0] <= 1e-7 and mag[-1] <= 1e-7, mag
    assert int(np.argmax(mag)) in {len(mag) // 2 - 1, len(mag) // 2}
    assert float(np.abs(np.diff(delta[:, 1], n=2)).max()) < 0.08

    # Feature Spacing dịch từng feature như một khối; không scale landmark bên trong.
    eye = tuple(anatomy.EYE_RING_L)
    brow = tuple(anatomy.BROW_LO_L)
    eye_delta = reshape._curve_delta_for_group(
        face, ReshapeParams(feature_spacing=50), "feature_spacing", eye,
    )
    brow_delta = reshape._curve_delta_for_group(
        face, ReshapeParams(feature_spacing=50), "feature_spacing", brow,
    )
    assert float(np.linalg.norm(eye_delta - eye_delta.mean(0), axis=1).max()) < 1e-7
    assert float(np.linalg.norm(brow_delta - brow_delta.mean(0), axis=1).max()) < 1e-7
    assert np.allclose(eye_delta.mean(0), brow_delta.mean(0), atol=1e-7)

    # Forehead solver có đường trán chuyển động và cage mày đứng yên.
    fore_defs = reshape._curve_definitions("forehead")
    fore_ids = {ids for ids, _, _, _ in fore_defs}
    assert tuple(anatomy.BROW_UP_L) in fore_ids
    brow_fixed = reshape._curve_delta_for_group(
        face, ReshapeParams(forehead_height=45), "forehead", tuple(anatomy.BROW_UP_L),
    )
    assert float(np.abs(brow_fixed).max()) <= 1e-7

    # Symmetry giảm mượt theo yaw; không ép mặt quay ngang vào đối xứng 2D.
    factors = [anatomy.symmetry_pose_factor(np.deg2rad(v)) for v in (0, 8, 14, 20, 28)]
    assert factors[0] == factors[1] == 1.0, factors
    assert 0.15 < factors[2] < 1.0, factors
    assert factors[3] == factors[4] == 0.15, factors
    assert all(a >= b for a, b in zip(factors, factors[1:])), factors


def test_reshape_region_solvers() -> None:
    run()


if __name__ == "__main__":
    run()
    print("ĐẠT · reshape region solvers")
