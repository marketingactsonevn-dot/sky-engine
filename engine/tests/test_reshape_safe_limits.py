"""Hợp đồng DẢI KẸP của Facial Reshape (`reshape._KEP`) — chạy độc lập, không cần model/ảnh.

Toàn dải là chốt cuối (23/09): trần thẩm mỹ 31/07 bị ngắt từ 03/08 và không bao giờ bật lại. Mọi
trường bị kẹp về ±100 (hai thanh một chiều về 0..100) và MỌI cú kẹp được báo (§A-8).

TIGHTENED CONTRACT. An earlier version pinned "a field NOT named in the table passes unchanged, even
beyond ±100" (`nose_width=120` gave 120). That clause only pinned the behaviour of the moment for a
bit-identity check: the 51 unlisted sliders were still `np.clip(…, −100, 100)`-ed in the geometry
layer, just SILENTLY. All 51 sliders at ±150 are bit-identical to ±100, so clamping at the door changes
no saved recipe's image — exactly what the old clause wanted to keep. The block's ORIGINAL purpose
(`v_shape_l=73`/`jaw_length=-88`: NO aesthetic ceiling — Boss wants the algorithm fixed, not clamped)
is still pinned; `nose_width=120` now gives 100 and IS REPORTED. The agreement between this range and
the geometry clamp is pinned in `test_anatomy_bat_bien.py` (h).
"""
from __future__ import annotations

import dataclasses
import re
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
PANEL = ROOT.parent / "app" / "src" / "components" / "panels" / "ReshapePanel.tsx"

from retouch import anatomy, reshape  # noqa: E402
from retouch.params import ReshapeParams  # noqa: E402

#: Hai thanh MỘT chiều: 0 = giữ nguyên, kéo về bản gương — mở xuống âm là nghịch đảo phép gương.
MOT_CHIEU = {"symmetrize", "eye_symmetry"}

#: Tập thanh lấy từ NƠI PIXEL ĐỌC (`anatomy.SPEC` + Head Pose), không từ dataclass như bảng của
#: engine — hai nguồn độc lập, lệch nhau là đỏ.
EXPECTED = {
    name: (0.0, 100.0) if name in MOT_CHIEU else (-100.0, 100.0)
    for name in (*anatomy.SPEC, *reshape.HEADPOSE_KEYS)
}

#: Trường CỐ Ý chưa có hàng trên panel (`ReshapePanel.tsx`, khối «EYEBALL SIZE CHƯA CÓ HÀNG»). Ghim
#: đúng tập: thêm hàng cho chúng thì phải xoá khỏi đây, và mất hàng của thanh khác là đỏ.
KHONG_HANG = {"eyeball_size_l", "eyeball_size_r"}


def run() -> None:
    # ── BẢNG KẸP: đúng tập tên, đúng dải, chỉ trường có thật ──────────────────────────────────
    assert reshape._KEP == EXPECTED, set(reshape._KEP.items()) ^ set(EXPECTED.items())
    fields = {f.name for f in dataclasses.fields(ReshapeParams)}
    assert set(EXPECTED) == fields, set(EXPECTED) ^ fields

    # ── KẸP HAI CHIỀU cho MỌI tên trong bảng (sinh từ bảng — không quên được tên nào) ────────
    over = {name: (hi + 50.0 if i % 2 == 0 else lo - 50.0)
            for i, (name, (lo, hi)) in enumerate(sorted(EXPECTED.items()))}
    source = ReshapeParams(**over)
    got = reshape.normalize_params(source)
    assert got is not source
    for name, (lo, hi) in EXPECTED.items():
        want = lo if float(getattr(source, name)) < lo else hi
        assert float(getattr(got, name)) == want, (name, getattr(got, name), want)
        assert reshape.safe_value(name, float(getattr(source, name))) == want, name

    # Trong dải thì đi nguyên — kể cả giá trị từng vượt trần thẩm mỹ cũ (face_l 50).
    assert reshape.normalize_params(ReshapeParams(face_l=100.0)).face_l == 100.0

    # KHÔNG trần thẩm mỹ: trong ±100 thì đi nguyên. Ngoài ±100 thì kẹp — kể cả mũi và Head Pose, hai
    # nhóm tới 24/09 bị kẹp im lặng ở tầng hình học.
    free = ReshapeParams(v_shape_l=73, jaw_length=-88, nose_width=120, head_yaw=-150)
    ra = reshape.normalize_params(free)
    assert (ra.v_shape_l, ra.jaw_length, ra.nose_width, ra.head_yaw) == (73, -88, 100, -100)
    assert reshape.safe_value("nose_width", 120.0) == 100.0
    with pytest.raises(KeyError):
        reshape.safe_value("nose_size", 120.0)   # tên lạ: lỗi gõ, không phải thanh được miễn kẹp

    # Idempotent và không sửa object đầu vào.
    assert reshape.normalize_params(got) == got
    assert source.double_chin == over["double_chin"]

    # ── CHẨN ĐOÁN: preview/API báo đúng giá trị bị kẹp, không đổi âm thầm ──────────────────────
    diagnostics = reshape.normalization_diagnostics(source, got)
    assert set(diagnostics) == set(EXPECTED), set(diagnostics) ^ set(EXPECTED)
    lo_fs, hi_fs = EXPECTED["face_size"]
    assert diagnostics["face_size"] == {
        "requested": over["face_size"],
        "effective": hi_fs if over["face_size"] > 0 else lo_fs,
        "min": lo_fs,
        "max": hi_fs,
    }
    assert reshape.normalization_diagnostics(free, ra) == {
        "nose_width": {"requested": 120.0, "effective": 100.0, "min": -100.0, "max": 100.0},
        "head_yaw": {"requested": -150.0, "effective": -100.0, "min": -100.0, "max": 100.0},
    }
    assert reshape.normalization_diagnostics(got, got) == {}

    # ── HỢP ĐỒNG VỚI UI ─────────────────────────────────────────────────────────────────────
    #   1. mọi trường bị kẹp phải CÓ MẶT trong panel, trừ đúng tập `KHONG_HANG` — nó bắt lỗi gõ sai
    #      tên trường (trường lạ ⇒ thanh câm) và một hàng rơi mất;
    #   2. literal `min:`/`max:` của panel KHÔNG ĐƯỢC RỘNG HƠN dải kẹp của engine. Rộng hơn là
    #      người dùng kéo tới 150, thanh hiện 150, engine chạy 100 — hỏng im lặng. Hẹp hơn thì
    #      chấp nhận: UI có quyền bảo thủ hơn engine.
    rows = PANEL.read_text(encoding="utf-8").splitlines()
    vang = {name for name in EXPECTED if not any(f"'reshape.{name}'" in row for row in rows)}
    assert vang == KHONG_HANG, f"UI thiếu/thừa hàng so với KHONG_HANG: {vang ^ KHONG_HANG}"
    for name, (lo, hi) in EXPECTED.items():
        if name in KHONG_HANG:
            continue
        path = f"reshape.{name}"
        at = next(i for i, row in enumerate(rows) if f"'{path}'" in row)
        block = "\n".join(rows[at:at + 8])
        for token, bound, wider in (("min", lo, lambda a, b: a < b),
                                    ("max", hi, lambda a, b: a > b)):
            hit = re.search(rf"\b{token}:\s*(-?\d+(?:\.\d+)?)", block)
            if hit is None:
                continue                      # panel không khai literal — dải mặc định của thanh
            declared = float(hit.group(1))
            assert not wider(declared, bound), (
                f"{path}: UI khai {token}={declared} RỘNG HƠN dải kẹp engine {bound}")


def test_reshape_safe_limits() -> None:
    run()


if __name__ == "__main__":
    run()
    print("ĐẠT · dải kẹp reshape")
