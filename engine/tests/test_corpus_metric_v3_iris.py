#!/usr/bin/env python3
"""
THƯỚC CORPUS BẢN 3 — `iris_px` của Eyeball Size đo trên phần mống mắt NHÌN THẤY (Q1/E4, 26/09).

Hợp đồng của `eyeball_size_*`: mống mắt phóng đồng dạng TRONG khe mi, bờ mi đứng yên. Thước bản 2
khớp đồng dạng qua CẢ đĩa `iris_r_px` — gồm phần khuất dưới mi, tức da mi — nên hành vi ĐÚNG hợp
đồng bị chấm là méo. Bản 3 khớp trên đĩa ∩ vòng mi. Mọi mục có đối chứng hai chiều:
  · trường lý tưởng (đồng dạng trong khe mi, đứng yên ngoài) — bản 2 ĐỎ, bản 3 xanh (lỗi thước);
  · co dãn KHÔNG đều trong khe mi — bản 3 vẫn ĐỎ (thước không mù trước ellipse);
  · dải tắt sát mi nằm TRÊN mống mắt nhìn thấy — bản 3 vẫn ĐỎ (không miễn dải mi);
  · đường nối `measure_slider`: chỉ `protect.IRIS_SCALES` đổi thước; `face_size` giữ cả đĩa.
Tổng hợp, không model, < 1 s.   Chạy: engine/.venv/bin/python engine/tests/test_corpus_metric_v3_iris.py
"""
from __future__ import annotations

import sys
from pathlib import Path
from types import SimpleNamespace

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "bench" / "corpus"))

import metrics as X                                      # noqa: E402
from retouch import anatomy                              # noqa: E402

H, W = 300, 600
CONG = 0.5                     # `GATES["iris_px"]`, chép lại chủ ý (xem test_corpus_metrics_headpose)
C_L, C_R = np.array([200.0, 150.0]), np.array([400.0, 150.0])
R_IRIS = 24                    # đĩa MediaPipe: cao hơn khe mi ⇒ trên/dưới khuất


def _vong(c: np.ndarray, flip: bool) -> np.ndarray:
    """16 điểm vòng mi theo thứ tự EYE_RING: [0] khoé trong, 0..8 mi trên, [8] khoé ngoài, 8..15 mi dưới."""
    a_tren = np.linspace(np.pi, 0.0, 9)                  # trong → ngoài, qua đỉnh
    a_duoi = np.linspace(0.0, np.pi, 9)[1:-1]            # ngoài → trong, qua đáy
    tren = np.stack([np.cos(a_tren) * 60, -np.sin(a_tren) * 17], 1)
    duoi = np.stack([np.cos(a_duoi) * 60, np.sin(a_duoi) * 15], 1)
    v = np.vstack([tren, duoi])
    if flip:
        v[:, 0] *= -1
    return (v + c).astype(np.float32)


def _mat():
    pts = np.zeros((478, 2), np.float32)
    pts[list(anatomy.EYE_RING_L)] = _vong(C_L, False)
    pts[list(anatomy.EYE_RING_R)] = _vong(C_R, True)
    parts = []
    for c in (C_L, C_R):
        m = np.zeros((H, W), np.uint8)
        cv2.circle(m, (int(c[0]), int(c[1])), R_IRIS, 1, -1)
        parts.append(m.astype(bool))
    loop = np.zeros((H, W), np.uint8)
    cv2.fillPoly(loop, [np.round(pts[list(anatomy.EYE_RING_L)]).astype(np.int32)], 1)
    return pts, parts, loop.astype(bool)


def _truong(loop: np.ndarray, sx: float, sy: float, dai_px: float = 0.0):
    """Ánh xạ NGHỊCH quanh C_L: đồng dạng/co dãn trong khe mi, 0 ngoài; `dai_px` > 0 ⇒ tắt dần sát mi."""
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    dx = (xx - C_L[0]) * (1 / sx - 1)
    dy = (yy - C_L[1]) * (1 / sy - 1)
    k = loop.astype(np.float32)
    if dai_px > 0:
        din = cv2.distanceTransform(loop.astype(np.uint8), cv2.DIST_L2, 5)
        u = np.clip(din / dai_px, 0, 1)
        k = k * (u * u * (3 - 2 * u))
    return dx * k, dy * k


def test_iris_visible_chon_dung_vong():
    pts, parts, loop = _mat()
    vis = X.iris_visible(parts, pts, (H, W))
    assert len(vis) == 2
    assert np.array_equal(vis[0], parts[0] & loop)
    assert 0.5 < vis[0].sum() / parts[0].sum() < 0.95          # thật sự bị mi cắt
    assert not (vis[1] & loop).any() and vis[1].any()          # đĩa phải ghép với vòng phải


def test_ly_tuong_ban2_do_ban3_xanh():
    pts, parts, loop = _mat()
    vis = X.iris_visible(parts, pts, (H, W))[0]
    dx, dy = _truong(loop, 1.10, 1.10)
    v2 = X._rigid_residual(dx, dy, parts[0], allow_scale=True)
    v3 = X._rigid_residual(dx, dy, vis, allow_scale=True)
    print(f"  lý tưởng: bản 2 {v2:.3f} px · bản 3 {v3:.3f} px")
    assert v2 > CONG, "đối chứng: thước bản 2 phải kết tội hành vi đúng hợp đồng"
    assert v3 < 0.05


def test_ellipse_van_do():
    pts, parts, loop = _mat()
    vis = X.iris_visible(parts, pts, (H, W))[0]
    dx, dy = _truong(loop, 1.14, 1.0)
    v3 = X._rigid_residual(dx, dy, vis, allow_scale=True)
    print(f"  ellipse: bản 3 {v3:.3f} px")
    assert v3 > CONG


def test_dai_mi_tren_mong_mat_van_do():
    # Engine parameters at +100: measured core scale 1/0.886 = 1.128; lid band 0.030 IPD × IPD 253 =
    # 7.6 px (`reshape.EYEBALL_LID_FEATHER_IPD`, ffhq_49497). The synthetic case gives 0.603 px —
    # matching the REAL number for that photo (0.637): the residual is the lid band.
    pts, parts, loop = _mat()
    vis = X.iris_visible(parts, pts, (H, W))[0]
    dx, dy = _truong(loop, 1.128, 1.128, dai_px=7.6)
    v3 = X._rigid_residual(dx, dy, vis, allow_scale=True)
    print(f"  dải mi 7,6 px: bản 3 {v3:.3f} px")
    assert v3 > CONG, "bản 3 không được miễn dải tắt nằm trên phần mống mắt nhìn thấy"


def test_measure_slider_chi_eyeball_doi_thuoc(monkeypatch=None):
    pts, parts, loop = _mat()
    dx, dy = _truong(loop, 1.10, 1.10)
    th = np.linspace(0, 2 * np.pi, 36, endpoint=False)
    oval = np.stack([300 + 250 * np.cos(th), 150 + 140 * np.sin(th)], 1).astype(np.float32)
    face = SimpleNamespace(ipd=200.0, yaw=0.5, roll=0.0, pts=pts, oval=oval)  # yaw 29° ⇒ không đo đối xứng
    ctx = X.ImageCtx(id="tong_hop", bgr=np.zeros((H, W, 3), np.uint8), face=face, t=None, mc=None,
                     protect=np.ones((H, W), np.float32), zone=np.full((H, W), X.ZONE_FACE, np.uint8),
                     edge_dist=np.zeros((H, W), np.float32), iris=parts[0] | parts[1], teeth=None,
                     face_w_px=300.0, n_oval=0, iris_parts=tuple(parts),
                     iris_vis_parts=X.iris_visible(parts, pts, (H, W)),
                     bg_dist=np.zeros((H, W), np.float32))
    cu = X.field_of
    X.field_of = lambda *a, **k: (dx, dy)
    try:
        r_eye = X.measure_slider(ctx, "eyeball_size_l", recipe_version=X.PIPELINE_VERSION_CURRENT)
        r_fs = X.measure_slider(ctx, "face_size", recipe_version=X.PIPELINE_VERSION_CURRENT)
    finally:
        X.field_of = cu
    print(f"  eyeball_size_l iris_px {r_eye['iris_px']:.3f} (lid {r_eye['iris_lid_px']:.3f}) · "
          f"face_size iris_px {r_fs['iris_px']:.3f}")
    assert r_eye["iris_px"] < 0.05 and r_eye["iris_lid_px"] < 1e-6
    assert r_fs["iris_px"] > CONG and "iris_lid_px" not in r_fs   # face_size: cả đĩa như bản 2


if __name__ == "__main__":
    for name, fn in list(globals().items()):
        if name.startswith("test_"):
            print(name)
            fn()
    print("OK")


def test_ngoai_le_co_ten_eyeball_chi_cho_dung_cap():
    """Quyết định Boss 27/09: Eyeball Size giữ mí đứng yên ⇒ `iris_px` có trần RIÊNG 0,65; slider khác vẫn cổng chung 0,5,
    và Eyeball Size phình quá trần riêng vẫn đỏ. Gỡ ngoại lệ ⇒ ca 1 đỏ; nới cổng chung ⇒ ca 2 hết đỏ."""
    import metrics as X
    ca = lambda s, v: [r for r in X.verdict({s: {"iris_px_med": v}}) if r["check"] == "iris_px"]
    assert ca("eyeball_size_l", 0.598) == [] and ca("eyeball_size_r", 0.591) == []
    assert ca("head_yaw", 0.598) and ca("face_size", 0.55)
    assert ca("eyeball_size_l", 0.70)
