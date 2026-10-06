#!/usr/bin/env python3
"""
CÔNG THỨC BẢN 8 — hai nhóm khe mi GIAO ĐÚNG biên độ spec khai (Q1/E4, 26/09; cờ `eye_exact`).

The corpus symmetry-residual gate was red on studio `eye_size` 5.49 / `eye_height` 5.04 (> 5.0). Probing
11 frontal studio photos found TWO geometric mechanisms, not the models' anatomy:
  · YÊU CẦU — `anatomy.field` của `eye_size` chỉ đòi 0,82–0,98 biên độ khai cho VÀNH, mỗi bên một
    khác (tâm trọng số bị mày kéo lên ⇒ điểm vành xa nhất rơi ngoài lõi) ⇒ `rim_plateau`.
  · GIAO — lưới MLS 192² neo khung giao 83–99 % yêu cầu của `eye_height` ⇒ cửa sổ lưới mịn.
Bản 8 trên 11 ảnh ấy: eye_size 5,49 → 1,06 · eye_height 5,04 → 2,38 · eye_width 3,38 → 1,07.

Mỗi mục có đối chứng: cờ TẮT (bản 1–7) phải cho thấy đúng cái bệnh mà cờ BẬT chữa.
Ảnh: `demo_train_1.JPG` (= corpus `studio_demo_train_1`, calibration), thu về 1024 như corpus.
Chỉ dò landmark, không phân vùng (nhóm mắt là nhóm đường cong). ~5 s.
Chạy: engine/.venv/bin/python engine/tests/test_reshape_ban8_mat.py
"""
from __future__ import annotations

import sys
from pathlib import Path

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "bench" / "corpus"))

from retouch import anatomy, core, landmarks, reshape, tuning   # noqa: E402
from retouch.params import ReshapeParams                        # noqa: E402

ANH = ROOT.parent / "Demo" / "Ảnh Raw demo" / "demo_train_1.JPG"
T = tuning.EngineTuning()
_CACHE: dict = {}


def _mat():
    if "f" not in _CACHE:
        bgr = core.imread(str(ANH))
        k = 1024 / max(bgr.shape[:2])
        bgr = cv2.resize(bgr, (round(bgr.shape[1] * k), round(bgr.shape[0] * k)),
                         interpolation=cv2.INTER_AREA)
        _CACHE["f"] = (bgr.shape[:2], landmarks.detect(bgr, int(T.oval_points))[0])
    return _CACHE["f"]


def _vanh_tren_khai(face, key: str, rim: bool) -> float:
    sp = anatomy.SPEC[key]
    uv = anatomy.canonical(face)
    idx, duv = anatomy.field(face, key, 100.0, uv, rim_plateau=rim)
    _, hag = anatomy.pose_gain(face, key, uv)
    vanh = np.isin(idx, sp.scale_ref)
    return float(np.linalg.norm(duv[vanh], axis=1).max()) / (sp.max_disp * hag)


def test_vanh_trong_binh_nguyen():
    _, face = _mat()
    for key in ("eye_size_l", "eye_size_r", "eye_height_l", "eye_height_r"):
        tat, bat = _vanh_tren_khai(face, key, False), _vanh_tren_khai(face, key, True)
        print(f"  {key}: vành / khai  bản 7 {tat:.4f} · bản 8 {bat:.4f}")
        assert abs(bat - 1.0) < 1e-4, key
    # đối chứng: trên ảnh này bản 7 THẬT SỰ thiếu ở vành (đo 26/09: eye_size_l 0,863)
    assert _vanh_tren_khai(face, "eye_size_l", False) < 0.95
    # phạm vi: mũi/miệng KHÔNG đổi (xem docstring `anatomy.field`) — dù chúng cũng thiếu ở vành
    uv = anatomy.canonical(face)
    for key in ("nose_tip_size", "mouth_size", "eyeball_size_l"):
        a = anatomy.field(face, key, 100.0, uv)[1]
        b = anatomy.field(face, key, 100.0, uv, rim_plateau=True)[1]
        assert np.array_equal(a, b), key


def _dinh_tho(shape, face, key: str, exact: bool) -> float:
    h, w = shape
    fade, (y0, y1, x0, x1) = reshape._fade_field((h, w), face, T)
    tx = np.zeros((y1 - y0, x1 - x0), np.float32)
    ty = np.zeros_like(tx)
    p = reshape.normalize_params(ReshapeParams(**{key: 100.0}))
    for _n, _gp, lx, ly, _c in reshape._group_grid_fields(shape, face, p, T, eye_exact=exact):
        tx += cv2.resize(lx, (w, h), interpolation=cv2.INTER_CUBIC)[y0:y1, x0:x1] * fade
        ty += cv2.resize(ly, (w, h), interpolation=cv2.INTER_CUBIC)[y0:y1, x0:x1] * fade
    return float(np.hypot(tx, ty).max())


def test_luoi_min_giao_du_yeu_cau():
    shape, face = _mat()
    uv = anatomy.canonical(face)
    for key in ("eye_height_l", "eye_height_r"):
        _, duv = anatomy.field(face, key, 100.0, uv, rim_plateau=True)
        yeu_cau = float(np.linalg.norm(duv, axis=1).max()) * float(face.ipd)
        tat, bat = _dinh_tho(shape, face, key, False) / yeu_cau, _dinh_tho(shape, face, key, True) / yeu_cau
        print(f"  {key}: giao / yêu cầu  lưới thô {tat:.3f} · cửa sổ mịn {bat:.3f}")
        assert bat >= 0.95, key
    # đối chứng: lưới thô giao thiếu rõ ở bên phải của ảnh này (đo 26/09: 0,92)
    _, duv = anatomy.field(face, "eye_height_r", 100.0, uv)
    assert _dinh_tho(shape, face, "eye_height_r", False) / (
        float(np.linalg.norm(duv, axis=1).max()) * float(face.ipd)) < 0.95


def test_cua_so_bat_bien_kho():
    """Cửa sổ chọn theo TỈ LỆ khung ⇒ khổ 1024 và khổ 2048 cho cùng trường (quy về px khổ lớn)."""
    (h, w), face = _mat()
    face2 = reshape.dataclasses.replace(
        face, pts=face.pts * 2, pts3=face.pts3 * 2, oval=face.oval * 2, ipd=face.ipd * 2,
        eye_l=face.eye_l * 2, eye_r=face.eye_r * 2, iris_r_px=face.iris_r_px * 2,
        regions={n: v * 2 for n, v in face.regions.items()})
    p = reshape.normalize_params(ReshapeParams(eye_height_l=100.0, eye_size_r=100.0))
    loi = {}
    for exact in (False, True):
        f1 = reshape._group_grid_fields((h, w), face, p, T, eye_exact=exact)
        f2 = reshape._group_grid_fields((2 * h, 2 * w), face2, p, T, eye_exact=exact)
        q = face.pts[:468]
        e = []
        for (_, _, x1, y1, _), (_, _, x2, y2, _) in zip(f1, f2):
            a = np.stack([cv2.resize(x1, (w, h), interpolation=cv2.INTER_CUBIC),
                          cv2.resize(y1, (w, h), interpolation=cv2.INTER_CUBIC)], -1)
            b = np.stack([cv2.resize(x2, (2 * w, 2 * h), interpolation=cv2.INTER_CUBIC),
                          cv2.resize(y2, (2 * w, 2 * h), interpolation=cv2.INTER_CUBIC)], -1)
            ia = np.clip(np.round(q).astype(int), 0, [w - 1, h - 1])
            ib = np.clip(np.round(q * 2).astype(int), 0, [2 * w - 1, 2 * h - 1])
            e.append(np.linalg.norm(a[ia[:, 1], ia[:, 0]] * 2 - b[ib[:, 1], ib[:, 0]], axis=1).max())
        loi[exact] = float(max(e))
    print(f"  lệch 1024↔2048 tại landmark (px khổ lớn): bản 7 {loi[False]:.3f} · bản 8 {loi[True]:.3f}")
    assert loi[True] <= loi[False] + 0.25


if __name__ == "__main__":
    for name, fn in list(globals().items()):
        if name.startswith("test_"):
            print(name)
            fn()
    print("OK")
