"""
Khoá hành vi hai bản sửa 31/07/2026 (blemish: veto độ nổi; freqsep: trục `smooth` của Surface).

Chạy trực tiếp:  engine/.venv/bin/python engine/tests/test_blemish_surface_accuracy.py

1. BLEMISH
   · đốm nâu sẫm tròn vẽ lên má PHẢI được dò — recall cơ bản, trước giờ chưa có test nào giữ;
   · vết đỏ PHẲNG (ΔL* ≈ 0, toàn bộ chứng cứ nằm ở a*) PHẢI được dò là acne — đây là ca miễn
     trừ `haem` của veto độ nổi; mất nó là hồi sinh con bug "recall 15%" đã trả giá ở
     `_bandpass` (vết đỏ phẳng không có hố L* theo định nghĩa);
   · hồi quy trên ẢNH THẬT demo_train_19.JPG (neo theo toạ độ canonical của khuôn mặt nên
     bất biến với scale/crop): nốt ruồi sát chân mày PHẢI có trong danh sách (đường nhận
     vành-bẩn + cổng `deep`), còn ba dương tính giả bóng-giải-phẫu đã đo — bóng sống mũi,
     sườn mũi, vệt tóc trên hàm — PHẢI vắng mặt (veto độ nổi). Đã thử tái hiện họ FP này
     bằng rãnh tổng hợp vẽ tay và THẤT BẠI (rãnh trơn nhân tạo bị cổng roundness loại từ
     trước khi tới veto — FP thật sinh ra từ khúc cong/đầu mút của giải phẫu thật), nên ảnh
     thật là chỗ duy nhất test này có nghĩa.

2. SURFACE (trục `smooth` trong `_SURFACES`)
   · matte phải làm đều dải TRUNG TẦN ở pixel TRUNG VỊ vùng da (p50 > 0) — "cảm giác da mịn"
     nằm ở đó, không nằm ở đuôi p99 của vùng bóng;
   · năng lượng dải cao vùng da còn ≥ 95% — thước nghiệm thu của chính freqsep;
   · texture_preset 'none' giữ ảnh từng bit.

Mọi ngưỡng ở đây đều có lề ≥ 2× so với số đo thật (ghi cạnh từng assert) — test này canh
HÀNH VI, không canh chữ số lẻ.
"""

from __future__ import annotations

import sys
from pathlib import Path

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "engine"))

from retouch import blemish, core, freqsep, landmarks, masks, tuning  # noqa: E402
from retouch.params import BlemishParams, SkinParams  # noqa: E402

DEMO = ROOT / "Demo" / "Ảnh Raw demo" / "BCPP_03062026_L3_8.JPG"

_FIXTURE = None


def _fixture():
    """Ảnh mẫu thu về ≤900px + khuôn mặt, giống hệt fixture của foundation suite."""
    global _FIXTURE
    if _FIXTURE is None:
        src = core.imread(str(DEMO))
        h, w = src.shape[:2]
        scale = min(1.0, 900.0 / max(h, w))
        bgr = core.to_float(cv2.resize(
            src, (max(1, round(w * scale)), max(1, round(h * scale))),
            interpolation=cv2.INTER_AREA))
        t = tuning.EngineTuning()
        faces = landmarks.detect(bgr, oval_points=t.oval_points)
        assert faces, f"fixture không dò được mặt: {DEMO}"
        _FIXTURE = bgr, faces[0], t
    return _FIXTURE


def _paint_lab(bgr: np.ndarray, cx: float, cy: float, r: float,
               d_l: float, d_a: float, d_b: float) -> np.ndarray:
    """Vẽ một đĩa mềm lên ảnh bằng cách cộng (dL*, da*, db*) với biên smoothstep."""
    lab = core.to_lab(bgr)
    h, w = lab.shape[:2]
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    d = np.sqrt((xx - cx) ** 2 + (yy - cy) ** 2)
    f = np.clip((r - d) / max(r * 0.45, 1.0), 0.0, 1.0)
    f = f * f * (3.0 - 2.0 * f)
    lab[..., 0] += d_l * f
    lab[..., 1] += d_a * f
    lab[..., 2] += d_b * f
    return core.from_lab(lab)


def _blemish_scene():
    """Má trái: đốm nâu sẫm. Má phải: vết đỏ phẳng."""
    bgr, face, t = _fixture()
    img = bgr.copy()
    ipd = float(face.ipd)

    dark_xy = face.from_canonical(np.array([[-0.52, 0.62]], np.float32))[0]
    red_xy = face.from_canonical(np.array([[0.52, 0.62]], np.float32))[0]
    r = max(3.0, ipd * 0.018)
    # Đốm nâu sẫm: tối 10 L*, hơi ấm — biên độ cỡ tàn nhang đậm đo trên demo_train_19.
    img = _paint_lab(img, float(dark_xy[0]), float(dark_xy[1]), r, -10.0, 2.0, 3.0)
    # Vết đỏ PHẲNG: L* không đổi, a* +12 — đúng ca sinh lý mụn viêm xẹp trong docstring
    # `_bandpass`. Không có hố độ sáng nào để veto độ nổi bấu víu: phải sống nhờ miễn trừ.
    img = _paint_lab(img, float(red_xy[0]), float(red_xy[1]), r, 0.0, 12.0, 0.0)
    return img, face, t, (dark_xy, red_xy, r)


def test_blemish_finds_real_spots_and_flat_red_acne():
    img, face, t, (dark_xy, red_xy, r) = _blemish_scene()
    mc = masks.MaskCache(img, face, t)
    spots = blemish.detect(img, face, t, mc)

    def near(xy, tol):
        return [s for s in spots
                if abs(s["x"] - float(xy[0])) <= tol and abs(s["y"] - float(xy[1])) <= tol]

    tol = max(4.0, r * 1.5)
    dark_hits = near(dark_xy, tol)
    assert dark_hits, f"đốm nâu sẫm vẽ tại {dark_xy} không được dò ({len(spots)} spots)"
    red_hits = near(red_xy, tol)
    assert red_hits, f"vết đỏ phẳng tại {red_xy} không được dò — miễn trừ haem đã chết?"
    assert any(s["kind"] == "acne" for s in red_hits), \
        f"vết đỏ phẳng phải là acne, ra: {[s['kind'] for s in red_hits]}"


def test_blemish_detects_large_inflamed_acne_and_joined_cluster():
    bgr, face, t = _fixture()
    img = bgr.copy()
    p0, p1 = face.from_canonical(
        np.array([[-0.52, 0.58], [0.48, 0.58]], np.float32))
    # DoG contour co vào trong biên mềm khoảng 25%; 0.055 IPD bảo đảm contour đo được thật sự
    # vượt cổng blob_max 0.075 IPD (đường kính), thay vì chỉ vẽ đĩa lớn nhưng test nhầm nhánh.
    big_r = float(face.ipd) * 0.055
    img = _paint_lab(img, float(p0[0]), float(p0[1]), big_r, -4.0, 12.0, 0.0)
    small_r = float(face.ipd) * 0.037
    img = _paint_lab(
        img, float(p1[0] - small_r * 0.70), float(p1[1]), small_r,
        -3.0, 11.0, 0.0)
    img = _paint_lab(
        img, float(p1[0] + small_r * 0.70), float(p1[1]), small_r,
        -3.0, 11.0, 0.0)

    spots = blemish.detect(img, face, t, masks.MaskCache(img, face, t))

    assert any(
        s["kind"] == "acne" and s.get("large")
        and np.hypot(s["x"] - p0[0], s["y"] - p0[1]) < big_r
        for s in spots
    ), "mụn viêm lớn phải đi qua nhánh detector mở rộng"
    assert any(
        s["kind"] == "acne" and s.get("large")
        and np.hypot(s["x"] - p1[0], s["y"] - p1[1]) < big_r
        for s in spots
    ), "cụm hai nốt liền nhau phải được đánh dấu large"


def test_blemish_large_mask_uses_lama_falls_back_and_frontloads_strength():
    img, face, t, (_dark_xy, red_xy, r) = _blemish_scene()
    mc = masks.MaskCache(img, face, t)
    spot = {
        "x": float(red_xy[0]),
        "y": float(red_xy[1]),
        "r": float(r * 2.4),
        "kind": "acne",
        "score": 1.0,
        "large": True,
    }
    p = BlemishParams(
        blemish_amount=50.0,
        acne_weight=100.0,
        freckle_weight=100.0,
    )
    old = blemish.inpaint_lama.inpaint_region
    try:
        calls = []

        def constant_patch(bgr, mask):
            calls.append(mask.copy())
            return np.full_like(bgr, 0.5)

        blemish.inpaint_lama.inpaint_region = constant_patch
        out50 = blemish.remove(img, face, p, t, mc, spots=[spot])
        p.blemish_amount = 100.0
        out100 = blemish.remove(img, face, p, t, mc, spots=[spot])
        d50 = float(np.abs(out50 - img).sum())
        d100 = float(np.abs(out100 - img).sum())
        assert d100 > 0.0 and d50 / d100 >= 0.68, \
            "slider 50 phải tạo phần lớn lực xoá như Evoto"
        assert len(calls) == 1, "LaMa patch phải memo, không chạy lại theo mỗi nấc slider"
        assert set(np.unique(calls[0])).issubset({0, 1}) and int(calls[0].max()) == 1, \
            "LaMa phải nhận binary mask độc lập với acne/freckle weight"

        # Thay weight quanh 50 không được bật/tắt LaMa đột ngột do region_box dùng mask >0.5.
        weight_calls = []

        def weighted_patch(bgr, mask):
            weight_calls.append(mask.copy())
            return np.full_like(bgr, 0.5)

        blemish.inpaint_lama.inpaint_region = weighted_patch
        p.blemish_amount = 100.0
        deltas = []
        weight_mc = masks.MaskCache(img, face, t)
        for weight in (49.0, 50.0, 51.0):
            p.acne_weight = weight
            got = blemish.remove(img, face, p, t, weight_mc, spots=[spot])
            deltas.append(float(np.abs(got - img).sum()))
        assert len(weight_calls) == 1, "cùng binary mask chỉ được chạy LaMa một lần"
        assert deltas[0] < deltas[1] < deltas[2], deltas
        assert max(np.diff(deltas)) < deltas[1] * 0.06, \
            f"lực LaMa nhảy bậc quanh weight=50: {deltas}"

        def raises(_bgr, _mask):
            raise RuntimeError("backend phụ lỗi")

        invalid_backends = (
            lambda bgr, mask: None,
            lambda bgr, mask: np.zeros((2, 2, 3), np.float32),
            lambda bgr, mask: np.full_like(bgr, np.nan),
            raises,
        )
        telea_reference = None
        for backend in invalid_backends:
            blemish.inpaint_lama.inpaint_region = backend
            fallback = blemish.remove(
                img, face, p, t, masks.MaskCache(img, face, t), spots=[spot])
            assert fallback.shape == img.shape and np.isfinite(fallback).all()
            if telea_reference is None:
                telea_reference = fallback
                assert not np.array_equal(telea_reference, img), \
                    "fallback phải thật sự chạy Telea, không được trả nguyên ảnh"
            else:
                assert np.array_equal(fallback, telea_reference), \
                    "mọi dạng lỗi LaMa phải rơi về cùng một kết quả Telea"
    finally:
        blemish.inpaint_lama.inpaint_region = old


#: Các mốc hồi quy trên demo_train_19.JPG, toạ độ CANONICAL của khuôn mặt (đo 31/07/2026 ở
#: proxy 1600px rồi đổi qua `face.to_canonical` — bất biến với scale và crop). Dung sai tính
#: theo IPD. Nguồn: bảng đo trong phiên sửa detector (overlay blemish_detect_train19_*).
_T19 = str(ROOT / "Demo" / "Ảnh Raw demo" / "demo_train_19.JPG")
_T19_MOLE = (+0.362, -0.168)          # nốt ruồi nổi sát đuôi chân mày — TRƯỚC ĐÂY BỊ SÓT
_T19_SHADOW_FPS = {                   # ba dương tính giả bóng-giải-phẫu — TRƯỚC ĐÂY BỊ BẮT
    "bóng sống mũi": (+0.247, +0.003),
    "bóng sườn mũi": (+0.062, +0.695),
    "vệt tóc trên hàm": (-1.183, +0.768),
}


def test_blemish_regression_train19_mole_found_shadow_fps_gone():
    src = core.imread(_T19)
    assert src is not None, f"thiếu ảnh hồi quy: {_T19}"
    h, w = src.shape[:2]
    scale = min(1.0, 1600.0 / max(h, w))
    bgr = core.to_float(cv2.resize(
        src, (max(1, round(w * scale)), max(1, round(h * scale))),
        interpolation=cv2.INTER_AREA))
    t = tuning.EngineTuning()
    faces = landmarks.detect(bgr, oval_points=t.oval_points)
    assert faces, "không dò được mặt demo_train_19"
    # ĐI ĐÚNG ĐƯỜNG PIPELINE: dò trên MẢNH CẮT quanh mặt với MaskCache của mảnh đó — như
    # `pipeline.Session` và `analyzer.analyze` làm thật. Mask da dựng trên khung đầy cho ra
    # hình khác đôi chút quanh chân mày (faceparse nhìn bố cục khác), và nốt ruồi vốn nằm
    # sát biên cổng purity — test phải đo đúng con đường mà app chạy, không phải một đường
    # gần giống.
    from retouch import pipeline
    box = pipeline._crop_for(bgr.shape[:2], faces[0], t)
    sub, face = pipeline._crop(bgr, faces[0], box)
    mc = masks.MaskCache(sub, face, t)
    spots = blemish.detect(sub, face, t, mc)
    assert spots, "demo_train_19 phải có khuyết điểm (ảnh tàn nhang)"

    def hits(canon, tol_ipd):
        xy = face.from_canonical(np.array([list(canon)], np.float32))[0]
        tol = tol_ipd * float(face.ipd)
        return [s for s in spots
                if abs(s["x"] - float(xy[0])) <= tol and abs(s["y"] - float(xy[1])) <= tol]

    assert hits(_T19_MOLE, 0.055), \
        "nốt ruồi sát chân mày lại bị sót — đường nhận vành-bẩn (cổng deep) đã chết?"
    for name, canon in _T19_SHADOW_FPS.items():
        got = hits(canon, 0.035)
        assert not got, f"dương tính giả '{name}' quay lại: {got}"


def test_surface_matte_evens_midband_and_keeps_pores():
    bgr, face, t = _fixture()
    mc = masks.MaskCache(bgr, face, t)
    skin = np.asarray(mc.skin) > 0.5
    assert skin.any()

    p_none = SkinParams(texture_preset="none")
    out_none = freqsep.surface(bgr, face, p_none, t, mc)
    assert np.array_equal(out_none, np.asarray(bgr, np.float32)), \
        "'none' phải giữ ảnh từng bit"

    p = SkinParams(texture_preset="matte")
    out = freqsep.surface(bgr, face, p, t, mc)
    ipd = float(face.ipd)

    def gray(x):
        return cv2.cvtColor(np.asarray(x, np.float32), cv2.COLOR_BGR2GRAY)

    def midband(g):
        return (core.blur(g, core.px(ipd, 0.045)) - core.blur(g, core.px(ipd, 0.30)))

    d_mid = np.abs(midband(gray(out)) - midband(gray(bgr)))[skin]
    p50 = float(np.percentile(d_mid, 50)) * 255.0
    # Đo thật trên ba ảnh demo 1600px: p50 = 0.22–0.35/255. Lề >2×: đòi ≥ 0.08.
    assert p50 >= 0.08, f"matte không làm đều trung tần ở pixel trung vị: p50={p50:.3f}/255"

    e0 = freqsep.high_energy(bgr, ipd, t, mask=np.asarray(mc.skin))
    e1 = freqsep.high_energy(out, ipd, t, mask=np.asarray(mc.skin))
    keep = e1 / max(e0, 1e-12)
    # Đo thật: 0.968–0.995 ở mọi preset × gloss. Thước nghiệm thu của module: ≥ 0.95.
    assert keep >= 0.95, f"matte ăn vào dải lỗ chân lông: high energy còn {keep:.3f}"


TESTS = [
    ("blemish", "test_blemish_finds_real_spots_and_flat_red_acne",
     test_blemish_finds_real_spots_and_flat_red_acne),
    ("blemish", "test_blemish_detects_large_inflamed_acne_and_joined_cluster",
     test_blemish_detects_large_inflamed_acne_and_joined_cluster),
    ("blemish", "test_blemish_large_mask_uses_lama_falls_back_and_frontloads_strength",
     test_blemish_large_mask_uses_lama_falls_back_and_frontloads_strength),
    ("blemish", "test_blemish_regression_train19_mole_found_shadow_fps_gone",
     test_blemish_regression_train19_mole_found_shadow_fps_gone),
    ("surface", "test_surface_matte_evens_midband_and_keeps_pores",
     test_surface_matte_evens_midband_and_keeps_pores),
]


def main() -> int:
    ok = True
    for group, name, fn in TESTS:
        try:
            fn()
            print(f"  ĐẠT  [{group}] {name}")
        except Exception as exc:  # noqa: BLE001 — runner phải báo đủ mọi case
            ok = False
            print(f"  HỎNG [{group}] {name}: {type(exc).__name__}: {exc}")
    print("=" * 72)
    print(("ĐẠT" if ok else "HỎNG") + f" {len(TESTS)} case")
    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
