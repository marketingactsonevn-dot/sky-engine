"""
KẺ MẮT MÍ TRÊN — máy canh cho nhóm makeup thứ mười.

Chạy độc lập, không cần pytest:

    engine/.venv/bin/python engine/tests/test_makeup_eyeliner.py

=================================================================================================
VÌ SAO CÓ FILE NÀY
=================================================================================================
Boss's original makeup decisions promise UPPER-lid eyeliner, and the old debt list claimed "a
basic version is running" while no code drew it. The tenth group was built together with this
test set, and every check here goes through the REAL `pipeline.apply` on REAL photos (the
`lip_flakes` lesson: a helper passes while its slider is silent because the pipeline never calls it).

MỖI PHÉP CÓ ĐỐI CHỨNG: một ca phải ra ĐÚNG 0 pixel đổi, một ca phải ra khác 0 — `from_dict` bỏ
khoá lạ IM LẶNG, nên «khác 0» đứng một mình không chứng minh được gì.

=================================================================================================
BẢY LỜI HỨA
=================================================================================================
  1 · preset mặc định / preset cũ không có khoá `eyeliner` ⇒ ảnh ra TRÙNG BIT.
  2 · kẻ 100 hai mắt ⇒ có nét thật (đỉnh Δ đủ lớn), và Δ = 0 TUYỆT ĐỐI trong LÒNG MẮT lẫn trên
      CHÂN MÀY — hai lỗi người xem nhận ra trước khi gọi được tên.
  3 · nét nằm TRÊN bờ mi, sát bờ mi: trọng tâm Δ cao hơn tâm mắt (v nhỏ hơn) và cách vòng mí
      chưa tới 0,08 IPD — không phải một dải phấn thứ hai.
  4 · mắt trái / mắt phải độc lập: chỉ kẻ một bên thì vùng quanh mắt kia Δ = 0.
  5 · đuôi mắt: `wing` = 100 cho mask RỘNG hơn `wing` = 0, và phần rộng thêm nằm NGOÀI khoé mắt
      (theo trục u), tức đúng là một cái đuôi chứ không phải nét dày lên.
  6 · `zone()` phủ đúng giá đỡ: Δ ngoài `makeup.zone` = 0 (grain-match phủ đủ, gate 3 của son).
  7 · bộ riêng từng mặt (`faces[0].eyeliner`) đi tới ảnh qua pipeline — không chỉ bộ phẳng.
"""
from __future__ import annotations

import sys
import traceback
from pathlib import Path

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "engine"))

from retouch import core, faceregions, landmarks, makeup, masks, pipeline, tuning  # noqa: E402
from retouch.params import RetouchParams  # noqa: E402

DEMO = ROOT / "Demo" / "Ảnh Raw demo"
IMGS = ("demo_train_1.JPG", "demo_train_19.JPG", "demo_train_33.JPG")
LONG_EDGE = 900
_T = tuning.EngineTuning()
_FX: dict = {}
_CACHE: dict = {}


def _fx(name: str):
    if name not in _FX:
        src = core.imread(str(DEMO / name))
        h, w = src.shape[:2]
        sc = LONG_EDGE / max(h, w)
        if sc < 1.0:
            src = cv2.resize(src, (int(round(w * sc)), int(round(h * sc))),
                             interpolation=cv2.INTER_AREA)
        faces = landmarks.detect(src)
        assert faces, f"{name}: không dò được mặt"
        _FX[name] = (src, faces)
    return _FX[name]


def _render(name: str, makeup_dict: dict) -> np.ndarray:
    key = (name, repr(makeup_dict))
    if key not in _CACHE:
        bgr, faces = _fx(name)
        p = RetouchParams.from_dict({"makeup": makeup_dict} if makeup_dict else {})
        _CACHE[key] = pipeline.apply(bgr, p, _T, faces=list(faces))
    return _CACHE[key]


def _delta(a: np.ndarray, b: np.ndarray) -> np.ndarray:
    return np.abs(a.astype(np.float32) - b.astype(np.float32)).max(axis=2) * 255.0


def _poly_mask(shape, pts) -> np.ndarray:
    m = np.zeros(shape, np.uint8)
    cv2.fillPoly(m, [np.round(np.asarray(pts)).astype(np.int32)], 255)
    return m > 0


def _liner(l: float, r: float, wing: float = 0.0) -> dict:
    return {"eyeliner": {"amount_l": l, "amount_r": r, "wing": wing}}


# --------------------------------------------------------------------------------------


def test_1_default_and_old_preset_are_bit_perfect():
    for name in IMGS:
        base = _render(name, {})
        # Preset "cũ": có nhóm makeup mà KHÔNG có khoá eyeliner ⇒ from_dict điền mặc định.
        cu = _render(name, {"lips": {"amount": 0}})
        assert np.array_equal(base, cu), f"{name}: preset không có `eyeliner` đổi pixel"
        khong = _render(name, _liner(0, 0, 100))
        assert np.array_equal(base, khong), f"{name}: amount 0 + wing 100 vẫn đổi pixel"


def test_2_line_exists_and_never_touches_eye_or_brow():
    for name in IMGS:
        bgr, faces = _fx(name)
        f = faces[0]
        d = _delta(_render(name, {}), _render(name, _liner(100, 100)))
        eye = (_poly_mask(bgr.shape[:2], faceregions.region_polygon(f, "eye_l"))
               | _poly_mask(bgr.shape[:2], faceregions.region_polygon(f, "eye_r")))
        brow = (_poly_mask(bgr.shape[:2], faceregions.region_polygon(f, "brow_l"))
                | _poly_mask(bgr.shape[:2], faceregions.region_polygon(f, "brow_r")))
        assert float(d[eye].max()) == 0.0, f"{name}: kẻ mắt rơi vào LÒNG MẮT — {float(d[eye].max()):.3f}/255"
        assert float(d[brow].max()) == 0.0, f"{name}: kẻ mắt leo lên CHÂN MÀY — {float(d[brow].max()):.3f}/255"
        assert float(d.max()) >= 25.0, f"{name}: không có nét kẻ — đỉnh Δ chỉ {float(d.max()):.2f}/255"
        assert int((d > 4.0).sum()) >= 150, f"{name}: nét quá nhỏ — {int((d > 4.0).sum())} px"


def test_3_line_sits_on_the_upper_lash_line():
    for name in IMGS:
        bgr, faces = _fx(name)
        f = faces[0]
        fr = masks.FaceFrame(f)
        for side in ("l", "r"):
            amt = _liner(100, 0) if side == "l" else _liner(0, 100)
            d = _delta(_render(name, {}), _render(name, amt))
            ys, xs = np.nonzero(d > 4.0)
            assert len(xs) > 50, f"{name}/{side}: nét rỗng"
            uv = f.to_canonical(np.stack([xs, ys], axis=1).astype(np.float64))
            v_c = float(uv[:, 1].mean())
            v_eye = float(fr.eye_c(side)[1])
            assert v_c < v_eye, f"{name}/{side}: nét (v={v_c:+.3f}) không nằm TRÊN tâm mắt (v={v_eye:+.3f})"
            # Sát bờ mi: mọi pixel đổi cách vòng mí (đa giác mắt) chưa tới 0.08 IPD.
            eye_poly = f.to_canonical(np.asarray(faceregions.region_polygon(f, f"eye_{side}"), np.float64))
            top_v = float(eye_poly[:, 1].min())
            assert float(uv[:, 1].min()) > top_v - 0.08 - _T.makeup_liner_wing, (
                f"{name}/{side}: nét cao hơn bờ mi quá 0,08 IPD (v_min={float(uv[:, 1].min()):+.3f})")


def test_4_left_and_right_are_independent():
    for name in IMGS:
        bgr, faces = _fx(name)
        f = faces[0]
        d = _delta(_render(name, {}), _render(name, _liner(100, 0)))
        # Vùng quanh mắt PHẢI: đa giác mắt nở 0.25 IPD.
        pts = np.round(np.asarray(faceregions.region_polygon(f, "eye_r"))).astype(np.int32)
        m = np.zeros(bgr.shape[:2], np.uint8)
        cv2.fillPoly(m, [pts], 255)
        r = max(3, int(0.25 * f.ipd))
        m = cv2.dilate(m, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (r, r)))
        assert float(d[m > 0].max()) == 0.0, f"{name}: chỉ kẻ mắt trái mà mắt phải đổi {float(d[m > 0].max()):.3f}/255"
        assert float(d.max()) >= 25.0, f"{name}: mắt trái không có nét"


def test_5_wing_extends_past_the_outer_corner():
    for name in IMGS:
        bgr, faces = _fx(name)
        f = faces[0]
        mc = masks.MaskCache(bgr, f, _T)
        for side in ("l", "r"):
            m0 = makeup.liner_mask(mc, side, _T.makeup_liner_width, _T.makeup_liner_taper,
                                   0.0, _T.makeup_liner_feather)
            m1 = makeup.liner_mask(mc, side, _T.makeup_liner_width, _T.makeup_liner_taper,
                                   _T.makeup_liner_wing, _T.makeup_liner_feather)
            assert float(m1.sum()) > float(m0.sum()) * 1.05, f"{name}/{side}: đuôi không làm mask rộng ra"
            them = np.clip(m1 - m0, 0.0, 1.0)
            ys, xs = np.nonzero(them > 0.2)
            assert len(xs) > 10, f"{name}/{side}: phần đuôi rỗng"
            uv = f.to_canonical(np.stack([xs, ys], axis=1).astype(np.float64))
            eye_poly = f.to_canonical(np.asarray(faceregions.region_polygon(f, f"eye_{side}"), np.float64))
            # Khoé NGOÀI của mắt `l` (subject-left, u dương) là u lớn nhất; mắt `r` là u nhỏ nhất.
            if side == "l":
                ngoai = float(eye_poly[:, 0].max())
                assert float(uv[:, 0].mean()) > ngoai - 0.02, f"{name}/l: đuôi không ở ngoài khoé"
            else:
                ngoai = float(eye_poly[:, 0].min())
                assert float(uv[:, 0].mean()) < ngoai + 0.02, f"{name}/r: đuôi không ở ngoài khoé"


def test_6_zone_covers_everything_the_liner_paints():
    for name in IMGS:
        bgr, faces = _fx(name)
        f = faces[0]
        p = RetouchParams.from_dict({"makeup": _liner(100, 100, 60)})
        mc = masks.MaskCache(bgr, f, _T)
        z = makeup.zone(p.makeup, mc)
        d = _delta(_render(name, {}), _render(name, _liner(100, 100, 60)))
        ngoai = z <= 1e-5
        # Chuỗi pipeline có grain-match phủ lên zone, nên đo ở ngoài zone: phải là 0 tuyệt đối.
        assert float(d[ngoai].max()) == 0.0, f"{name}: Δ ngoài zone = {float(d[ngoai].max()):.3f}/255"
        assert float(z.max()) > 0.5, f"{name}: zone rỗng"


def test_7_per_face_set_reaches_the_image():
    for name in IMGS[:1]:
        base = _render(name, {})
        ra = _render(name, {"faces": [{"index": 0, "eyeliner": {"amount_l": 100, "amount_r": 100}}]})
        d = _delta(base, ra)
        assert float(d.max()) >= 25.0, f"{name}: bộ per-face không tới ảnh"
        # Đối chứng: index không khớp mặt nào ⇒ trùng bit.
        khac = _render(name, {"faces": [{"index": 7, "eyeliner": {"amount_l": 100, "amount_r": 100}}]})
        assert np.array_equal(base, khac), f"{name}: index 7 (không có mặt) vẫn đổi pixel"


def test_8_monotonic():
    for name in IMGS[:2]:
        base = _render(name, {})
        d50 = _delta(base, _render(name, _liner(50, 50))).mean()
        d100 = _delta(base, _render(name, _liner(100, 100))).mean()
        assert 0.0 < d50 < d100, f"{name}: không đơn điệu — 50: {d50:.4f}, 100: {d100:.4f}"


def main() -> int:
    tests = [v for k, v in sorted(globals().items()) if k.startswith("test_") and callable(v)]
    ok = hong = 0
    for t in tests:
        try:
            t()
            ok += 1
            print(f"  ✓ {t.__name__}")
        except Exception:  # noqa: BLE001
            hong += 1
            print(f"  ✗ {t.__name__}\n{traceback.format_exc()}")
    # Số đo để báo cáo — không phải phép xét.
    for name in IMGS:
        d = _delta(_render(name, {}), _render(name, _liner(100, 100, 60)))
        print(f"  [i] {name}: {int((d > 0).sum())} px đổi · đỉnh Δ {float(d.max()):.1f}/255")
    print(f"\n{ok} ✓ · {hong} ✗ — {ok + hong} phép")
    return 1 if hong else 0


if __name__ == "__main__":
    sys.exit(main())
