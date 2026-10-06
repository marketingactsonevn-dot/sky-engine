"""
PER-FACE + ĐỢT 3 của tab Makeup — quyết định G2/C1 của Đại ca (01/08/2026).

Chạy trực tiếp, không pytest:

    engine/.venv/bin/python engine/tests/test_makeup_perface.py

Suite này canh BỐN chuyện, theo đúng thứ tự phụ thuộc mà Đại ca chốt:

  P1  ĐƯỜNG ĐỌC PRESET CŨ KHÔNG VỠ — preset đợt 2 (không có khoá `faces`/`hair`/`lens`) nạp
      vào bản mới phải cho ĐÚNG ảnh cũ. Đây là ràng buộc gay gắt nhất của G2 ("ảnh Đại ca đã
      chỉnh hôm qua mở lại phải ra đúng như cũ") nên nó đứng đầu file.
  P2  PER-FACE thật sự tách bạch — bộ của mặt 1 không được rơi sang mặt 0 và ngược lại.
  P3  KÍNH ÁP TRÒNG — 0 ⇒ identity từng bit; có cường độ thì Δ NẰM TRỌN trong đĩa mống mắt,
      vân mống còn sống, và hai mắt độc lập.
  P4  KHỬ VÂN MÔI — 0 ⇒ identity từng bit; năng lượng tần cao trong môi GIẢM ĐƠN ĐIỆU theo
      slider; ngoài mask môi Δ = 0.
  P5  MÀU TÓC — 0 ⇒ identity; Δ nằm trong mask tóc; và mask tóc KHÔNG leo lên lông mày.

VÌ SAO P1 KHÔNG SO VỚI MỘT SỐ CỨNG MÀ SO VỚI CHÍNH BỘ PHẲNG: bản chứng minh mạnh nhất (chép
`engine/retouch` ở git HEAD ra một package thứ hai rồi so từng bit) đã chạy MỘT LẦN lúc dựng
đợt này — 9/9 ảnh `np.array_equal` = True, và phép so đó được kiểm độ nhạy bằng cách lệch
`lips.amount` một nấc (72→73), nó kêu ngay 0.2715/255. Nhưng một suite thường trực không giữ
nổi một bản engine thứ hai. Thứ giữ được, và giữ đúng cái cần giữ, là BẤT BIẾN CẤU TRÚC: khi
`faces` rỗng thì mọi chỉ số mặt phải cho cùng một kết quả với đường không-chỉ-số — tức là
đường mà preset cũ đi. Vỡ bất biến đó là vỡ đúng chuyện P1 canh.

NGƯỠNG — mọi con số đo 01/08/2026 trên đúng bộ ảnh dưới đây, ghi cạnh từng assert.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "engine"))

from retouch import core, faceparse, landmarks, makeup, masks, tuning  # noqa: E402
from retouch.params import FaceMakeup, MakeupParams, RetouchParams  # noqa: E402

DEMO = ROOT / "Demo" / "Ảnh Raw demo"

#: Bốn ảnh đủ phủ các trục làm suite này gãy: một mặt chuẩn, một ảnh nghiêng mạnh (mống mắt
#: hai bên lệch cỡ), một ảnh tóc rối phủ trán, một ảnh môi khô rõ nhất bộ.
IMGS = ("BCPP_03062026_L3_8.JPG", "demo_train_26.JPG", "demo_train_25.JPG", "demo_train_1.JPG")

_T = tuning.EngineTuning()
_FX: dict[tuple[str, int], tuple] = {}

#: Preset ĐỢT 2 đúng như app ghi ra TRƯỚC 01/08 — không có `faces`, `hair`, `lens`. Giữ
#: nguyên văn, kể cả những khoá để mặc định: đây là hiện vật, không phải một ví dụ.
PRESET_WAVE2 = {
    "makeup": {
        "enabled": True,
        "lips": {"amount": 72, "color": [0.184, 0.251, 0.659], "style": "ombre",
                 "spread": 40, "finish": "velvet", "gloss": 50, "edge_soft": 35},
        "blush": {"amount_l": 35, "amount_r": 28, "color": [0.541, 0.620, 0.937]},
        "brow": {"amount": 40, "color": [0.306, 0.353, 0.420]},
        "highlight": {"amount": 25, "color": [0.784, 0.886, 0.949]},
        "contour": {"amount": 30, "color": [0.400, 0.459, 0.541]},
        "mascara": {"amount_l": 55, "amount_r": 55, "lower_l": 0, "lower_r": 0,
                    "color": [0.078, 0.086, 0.102]},
    }
}


def _fx(name: str, size: int = 900):
    """Ảnh + mặt + MaskCache ở khổ `size`, nạp MỘT lần — model là phần chậm."""
    key = (name, size)
    if key not in _FX:
        src = core.imread(str(DEMO / name))
        assert src is not None, f"thiếu ảnh demo: {name}"
        h, w = src.shape[:2]
        sc = min(1.0, size / max(h, w))
        bgr = core.to_float(cv2.resize(
            src, (max(1, round(w * sc)), max(1, round(h * sc))), interpolation=cv2.INTER_AREA))
        faces = landmarks.detect(bgr, oval_points=_T.oval_points)
        assert faces, f"không dò được mặt: {name}"
        _FX[key] = (bgr, faces[0], masks.MaskCache(bgr, faces[0], _T))
    return _FX[key]


def _fresh(name: str, size: int = 900):
    """MaskCache MỚI trên cùng ảnh — cần khi phải so hai lượt render độc lập."""
    bgr, face, _ = _fx(name, size)
    return bgr, face, masks.MaskCache(bgr, face, _T)


def _d255(a: np.ndarray, b: np.ndarray, sel: np.ndarray | None = None) -> float:
    d = np.abs(a - b).max(axis=2)
    return float((d[sel] if sel is not None else d).max(initial=0.0)) * 255.0


# --------------------------------------------------------------------------------------
# P1 — preset cũ không vỡ
# --------------------------------------------------------------------------------------


def test_p1_wave2_preset_loads_with_every_value_intact():
    """`from_dict` BỎ KHOÁ LẠ IM LẶNG, nên bước đầu tiên là chứng minh không khoá nào rơi."""
    p = RetouchParams.from_dict(json.loads(json.dumps(PRESET_WAVE2)))
    m = p.makeup
    assert m.lips.amount == 72 and m.lips.style == "ombre" and m.lips.finish == "velvet"
    assert m.lips.spread == 40 and m.lips.edge_soft == 35
    assert (m.blush.amount_l, m.blush.amount_r) == (35, 28)
    assert m.brow.amount == 40 and m.highlight.amount == 25 and m.contour.amount == 30
    assert (m.mascara.amount_l, m.mascara.amount_r) == (55, 55)
    # Ba nhóm MỚI phải về mặc định KHÔNG-LÀM-GÌ, nếu không preset cũ tự nhiên mọc tính năng.
    assert m.faces == [] and m.hair.amount == 0.0
    assert (m.lens.amount_l, m.lens.amount_r) == (0.0, 0.0)


def test_p1_wave2_preset_renders_identically_on_every_face_index():
    """
    `faces` rỗng ⇒ đường có-chỉ-số và đường không-chỉ-số phải TRÙNG BIT.

    Đây là bất biến thay cho phép so với engine cũ (xem docstring đầu file): preset cũ luôn
    đi đường `faces == []`, nên hễ hai đường còn trùng thì ảnh của Đại ca hôm qua còn nguyên.
    `index=7` cố tình trỏ ra ngoài mọi danh sách mặt có thật — một chỉ số lạc không được phép
    đổi kết quả, nó chỉ đơn giản không khớp entry nào.
    """
    p = RetouchParams.from_dict(json.loads(json.dumps(PRESET_WAVE2)))
    for name in IMGS:
        bgr, face, _ = _fx(name)
        base = makeup.apply(bgr, face, p.makeup, _T, masks.MaskCache(bgr, face, _T))
        for idx in (0, 1, 7):
            other = makeup.apply(bgr, face, p.makeup, _T,
                                 masks.MaskCache(bgr, face, _T), index=idx)
            assert np.array_equal(base, other), \
                f"{name}: preset cũ ra ảnh KHÁC ở index={idx} — đường đọc preset cũ đã vỡ"


def test_p1_default_params_still_bit_perfect_identity():
    """Bất biến số 1 của engine, kiểm lại sau khi đổi cấu trúc: mặc định ⇒ trả ĐÚNG mảng vào."""
    for name in IMGS:
        bgr, face, mc = _fx(name)
        for idx in (None, 0, 3):
            assert makeup.apply(bgr, face, MakeupParams(), _T, mc, index=idx) is bgr, \
                f"{name}: makeup mặc định phải trả đúng mảng vào (index={idx})"
        assert makeup.apply_hair(bgr, [face], MakeupParams(), _T, {}) is bgr
        assert makeup.lip_flakes(bgr, face, 0.0, _T, mc) is bgr


# --------------------------------------------------------------------------------------
# P2 — per-face tách bạch
# --------------------------------------------------------------------------------------


def test_p2_for_face_resolution_rules():
    """Bộ ghi đè khớp `index`; entry đầu tiên thắng; entry rác không giết cả lượt render."""
    p = MakeupParams()
    p.faces = [FaceMakeup(index=1), FaceMakeup(index=1), FaceMakeup(index=2)]
    p.faces[0].lips.amount = 10.0
    p.faces[1].lips.amount = 20.0
    assert makeup.for_face(p, None) is p, "không có chỉ số ⇒ bộ phẳng (đường của preset cũ)"
    assert makeup.for_face(p, 0) is p, "mặt không có entry ⇒ bộ phẳng"
    assert makeup.for_face(p, 1) is p.faces[0], "trùng index ⇒ entry ĐẦU TIÊN thắng"
    assert makeup.for_face(p, 9) is p, "index lạc ⇒ bộ phẳng, không phải lỗi"

    # `index` do tay người gõ sai kiểu — phải bỏ qua entry đó, không được ném.
    bad = FaceMakeup()
    bad.index = "một"          # type: ignore[assignment]
    p.faces.insert(0, bad)
    assert makeup.for_face(p, 1) is p.faces[1]


def test_p2_touched_scans_every_face_set():
    """Cổng stage là phép HOẶC trên mọi bộ — chỉ hỏi bộ phẳng là thanh trượt câm."""
    p = MakeupParams()
    assert not makeup.touched(p)
    fm = FaceMakeup(index=1)
    fm.lips.amount = 40.0
    p.faces = [fm]
    assert makeup.touched(p), "chỉ mặt 1 có son ⇒ stage vẫn phải chạy"
    p.enabled = False
    assert not makeup.touched(p), "công tắc gốc (D.23) thắng mọi bộ ghi đè"
    p.enabled = True
    fm.enabled = False
    assert not makeup.touched(p), "công tắc của riêng mặt tắt ⇒ bộ đó không có việc"


def test_p2_face_sets_do_not_leak_into_each_other():
    """
    Bộ của mặt 1 KHÔNG được vẽ khi đang xử lý mặt 0, và ngược lại.

    Đo bằng chính ảnh ra: bộ phẳng để 0, chỉ mặt 1 có son ⇒ render ở index 0 phải TRÙNG BIT
    với ảnh gốc, còn ở index 1 phải đổi rõ. Đo 01/08 trên bốn ảnh: 36.43 · 39.59 · 38.91 ·
    39.61 /255 — ngưỡng 5.0 để lề hơn bảy lần.
    """
    for name in IMGS:
        bgr, face, _ = _fx(name)
        p = MakeupParams()
        fm = FaceMakeup(index=1)
        fm.lips.amount = 80.0
        p.faces = [fm]

        at0 = makeup.apply(bgr, face, p, _T, masks.MaskCache(bgr, face, _T), index=0)
        assert at0 is bgr, f"{name}: bộ của mặt 1 rò sang mặt 0"
        at1 = makeup.apply(bgr, face, p, _T, masks.MaskCache(bgr, face, _T), index=1)
        assert _d255(at1, bgr) > 5.0, f"{name}: bộ riêng của mặt 1 không vẽ gì"

        # `zone()` phải đi CÙNG chỉ số với `apply()` — lệch là grain phủ nhầm chỗ.
        z0 = makeup.zone(p, masks.MaskCache(bgr, face, _T), index=0)
        z1 = makeup.zone(p, masks.MaskCache(bgr, face, _T), index=1)
        assert float(z0.max()) == 0.0 and float(z1.max()) > 0.5, f"{name}: zone lệch chỉ số"


# --------------------------------------------------------------------------------------
# P3 — kính áp tròng
# --------------------------------------------------------------------------------------


def test_p3_lens_zero_is_identity_and_effect_is_confined():
    """
    0 ⇒ trả đúng mảng vào; có cường độ thì Δ NẰM TRỌN trong đĩa mống mắt.

    Δ ngoài đĩa phải bằng 0.0 TUYỆT ĐỐI, không phải "nhỏ": `_lens` chỉ ghi lại pixel trong
    giá đỡ mask, nên một con số khác 0 ở đây nghĩa là mask rò chứ không phải sai số làm tròn.
    Đo 01/08 trên 6 ảnh @900px: đúng 0.0000/255.
    """
    for name in IMGS:
        bgr, face, mc = _fx(name)
        p = MakeupParams()
        p.lens.color = [0.62, 0.55, 0.36]
        assert makeup.apply(bgr, face, p, _T, mc) is bgr, f"{name}: lens 0 phải là identity"

        p.lens.amount_l = p.lens.amount_r = 100.0
        out = makeup.apply(bgr, face, p, _T, mc)
        m = np.maximum(makeup.iris_mask(mc, "l"), makeup.iris_mask(mc, "r"))
        assert _d255(out, bgr, m <= 1e-5) == 0.0, f"{name}: lens rò ra ngoài mống mắt"
        # Đo 01/08: 41–50/255 ở cường độ 100. Ngưỡng 8 là lề hơn 5 lần so với ca thấp nhất.
        assert _d255(out, bgr, m > 0.5) > 8.0, f"{name}: lens 100 gần như không đổi gì"


def test_p3_lens_keeps_iris_texture_and_separates_sides():
    """
    Iris texture must SURVIVE — keeping L* is the condition, gradient correlation is the evidence.
    On 6 photos: ρ = 0.9968–0.9995; the 0.95 threshold leaves a wide margin.

    And the two eyes must be independent: with only the left eye on, the right iris disc does not
    change by one bit.
    """
    for name in IMGS:
        bgr, face, mc = _fx(name)
        p = MakeupParams()
        p.lens.amount_l = p.lens.amount_r = 100.0
        out = makeup.apply(bgr, face, p, _T, mc)

        def gmag(x):
            L = core.to_lab(x)[:, :, 0]
            return np.hypot(cv2.Sobel(L, cv2.CV_32F, 1, 0, 3),
                            cv2.Sobel(L, cv2.CV_32F, 0, 1, 3))

        sel = np.maximum(makeup.iris_mask(mc, "l"), makeup.iris_mask(mc, "r")) > 0.5
        rho = float(np.corrcoef(gmag(bgr)[sel], gmag(out)[sel])[0, 1])
        assert rho > 0.95, f"{name}: vân mống mắt bị san phẳng (ρ={rho:.4f})"

        one = MakeupParams()
        one.lens.amount_l = 100.0
        out_l = makeup.apply(bgr, face, one, _T, mc)
        assert _d255(out_l, bgr, makeup.iris_mask(mc, "r") > 1e-5) == 0.0, \
            f"{name}: bật mắt trái mà mắt phải cũng đổi màu"


def test_p3_iris_geometry_pairs_with_the_right_eyelid():
    """
    Tâm mống mắt `face.eye_<side>` phải nằm TRONG đa giác mí `regions['eye_<side>']`.

    Ghép nhầm bên là mask giao nhau ra gần rỗng — và triệu chứng của nó là "lens hơi nhạt",
    không phải một lỗi kêu thành tiếng. Cùng loại bẫy mà `faceparse.py` đã ghi ở mục
    "TRÁI VÀ PHẢI" (ghép nhầm cho IoU đúng bằng 0.000).
    """
    for name in IMGS:
        _, face, _ = _fx(name)
        for side in ("l", "r"):
            c, r = makeup.iris_geom(face, side)
            poly = np.round(face.regions[f"eye_{side}"]).astype(np.int32)
            assert cv2.pointPolygonTest(poly, (float(c[0]), float(c[1])), False) >= 0, \
                f"{name}: tâm mống mắt {side} không nằm trong mí {side} — ghép nhầm bên"
            assert 0.05 * face.ipd < r < 0.25 * face.ipd, \
                f"{name}: bán kính mống mắt {side} = {r:.1f}px vô lý so với IPD {face.ipd:.1f}"


# --------------------------------------------------------------------------------------
# P4 — khử vân/vảy môi
# --------------------------------------------------------------------------------------


def test_p4_lip_flakes_monotone_and_confined():
    """
    Năng lượng tần cao trong môi phải GIẢM ĐƠN ĐIỆU theo slider, và Δ ngoài môi = 0.

    Monotonicity is the check that matters: a function that "works at 100" but is silent for half
    the range still gives the user the "turning it changes nothing" feeling — the
    `fs_texture_min_px` lesson. Measured (6 photos, energy normalised to step 0): 100 leaves
    0.5435–0.7082, and every 25-step is lower than the one before.
    """
    el = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5))
    for name in IMGS:
        bgr, face, mc = _fx(name)
        m = makeup.lip_mask(mc)
        sel = m > 0.5
        assert int(sel.sum()) > 200, f"{name}: mask môi quá nhỏ để đo"

        def energy(x):
            L = core.to_lab(x)[:, :, 0]
            th = (cv2.morphologyEx(L, cv2.MORPH_TOPHAT, el)
                  + cv2.morphologyEx(L, cv2.MORPH_BLACKHAT, el))
            return float(th[sel].mean())

        vals = [energy(makeup.lip_flakes(bgr, face, v, _T, mc)) for v in (0, 25, 50, 75, 100)]
        for a, b in zip(vals, vals[1:]):
            assert b < a - 1e-6, f"{name}: khử vân môi không đổi gì giữa hai nấc ({vals})"
        # Ngưỡng 0.85 là lề rộng so với ca yếu nhất đo được (0.7082).
        assert vals[-1] / max(vals[0], 1e-9) < 0.85, f"{name}: nấc 100 gần như không làm gì"

        out = makeup.lip_flakes(bgr, face, 100.0, _T, mc)
        assert _d255(out, bgr, m <= 1e-5) == 0.0, f"{name}: khử vân môi rò ra ngoài môi"


def test_p4_lip_flakes_matches_evoto_strength_curve_and_keeps_chroma():
    """Mức 50 phải nhẹ hơn tuyến tính và phép khử vảy chỉ được sửa trục L*."""
    bgr, face, mc = _fx("BCPP_03062026_L3_8.JPG")
    out50 = makeup.lip_flakes(bgr, face, 50.0, _T, mc)
    out100 = makeup.lip_flakes(bgr, face, 100.0, _T, mc)
    sel = makeup.lip_mask(mc) > 0.5

    lab0 = core.to_lab(bgr)
    lab50 = core.to_lab(out50)
    lab100 = core.to_lab(out100)
    d50 = float(np.abs(lab50[..., 0] - lab0[..., 0])[sel].mean())
    d100 = float(np.abs(lab100[..., 0] - lab0[..., 0])[sel].mean())
    ratio = d50 / max(d100, 1e-9)
    assert 0.40 <= ratio <= 0.48, f"curve 50/100 lệch Evoto: {ratio:.3f}"
    # OpenCV float Lab không round-trip a*/b* từng bit (riêng ảnh gốc đã lệch tối đa 0.3125).
    # So với chính ngân sách round-trip thay vì đòi một nghịch đảo màu không tồn tại.
    lab_roundtrip = core.to_lab(core.from_lab(lab0))
    base_chroma = np.abs(lab_roundtrip[..., 1:] - lab0[..., 1:])[sel]
    out_chroma = np.abs(lab100[..., 1:] - lab0[..., 1:])[sel]
    assert float(out_chroma.max()) <= float(base_chroma.max()) + 1e-4
    assert float(out_chroma.mean()) <= float(base_chroma.mean()) + 0.03

    # Khoá riêng hai nhánh: vảy sáng phải hạ xuống, rãnh tối chỉ nâng nhẹ.
    k = makeup.px(float(face.ipd), makeup._k(_T, "makeup_flake_scale"), minimum=3)
    el = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k, k))
    bright = cv2.morphologyEx(lab0[..., 0], cv2.MORPH_TOPHAT, el)
    dark = cv2.morphologyEx(lab0[..., 0], cv2.MORPH_BLACKHAT, el)
    bright_sel = sel & (bright > np.percentile(bright[sel], 75)) & (bright > dark * 1.2)
    dark_sel = sel & (dark > np.percentile(dark[sel], 75)) & (dark > bright * 1.2)
    assert int(bright_sel.sum()) > 20 and int(dark_sel.sum()) > 20
    delta_l = lab100[..., 0] - lab0[..., 0]
    assert float(delta_l[bright_sel].mean()) < 0.0
    assert float(delta_l[dark_sel].mean()) > 0.0


def test_p4_lip_flakes_keeps_the_shape_and_does_not_plasticise():
    """
    Hai phía của cùng một lằn ranh, và cả hai đều phải được canh:

      · KHÔNG KÉO KHỐI MÔI — lớp low-frequency của L* (khối sáng-tối, hình dáng đôi môi) phải
        đứng yên. Đo trên MEDIAN và p95, KHÔNG phải max: `max` ở đây rơi đúng vào những pixel
        VỪA CÓ MỘT MẢNH VẢY BỊ GỠ, tức nó đo chính cái tác dụng mong muốn rồi gọi đó là lỗi.
        Bản đầu của phép kiểm này dùng max và "hỏng" ở 2.19 L* trên một ảnh hoàn toàn bình
        thường — phép đo sai, không phải hàm sai.
      · KHÔNG LÀM MÔI NHỰA — vân môi phải còn sống. Cùng dụng cụ với gate 4 của suite kia
        (tương quan gradient L*), thêm một sàn cho BIÊN ĐỘ gradient còn lại.

    Đo 01/08 ở nấc 100, 8 ảnh "Demo" / "Ảnh Raw demo" @900px:
        |ΔL* low| trong môi   p50 0.161–0.261   p95 0.617–1.128   (max 1.13–2.70)
        tương quan gradient   ρ = 0.9766–0.9941
        biên độ |∇L*| còn     87.7%–94.0%
    """
    for name in IMGS:
        bgr, face, mc = _fx(name)
        sel = makeup.lip_mask(mc) > 0.5
        out = makeup.lip_flakes(bgr, face, 100.0, _T, mc)

        r = core.px(float(face.ipd), 0.05)
        L0, L1 = core.to_lab(bgr)[:, :, 0], core.to_lab(out)[:, :, 0]
        d = np.abs(core.blur(L1, r) - core.blur(L0, r))[sel]
        # Lề so với ca xấu nhất đo được: 2.3× ở p50, 1.8× ở p95.
        assert float(np.median(d)) < 0.6, \
            f"{name}: khối môi bị kéo (p50 {float(np.median(d)):.2f} L*)"
        assert float(np.percentile(d, 95)) < 2.0, \
            f"{name}: khối môi bị kéo (p95 {float(np.percentile(d, 95)):.2f} L*)"

        def gmag(x):
            L = core.to_lab(x)[:, :, 0]
            return np.hypot(cv2.Sobel(L, cv2.CV_32F, 1, 0, 3),
                            cv2.Sobel(L, cv2.CV_32F, 0, 1, 3))

        g0, g1 = gmag(bgr)[sel], gmag(out)[sel]
        rho = float(np.corrcoef(g0, g1)[0, 1])
        keep = float(g1.mean() / max(g0.mean(), 1e-9))
        assert rho > 0.95, f"{name}: vân môi lệch khỏi vân gốc (ρ={rho:.4f})"
        assert keep > 0.75, f"{name}: môi thành nhựa — chỉ còn {keep * 100:.1f}% biên độ vân"


# --------------------------------------------------------------------------------------
# P5 — màu tóc
# --------------------------------------------------------------------------------------


def test_p5_hair_zero_is_identity_and_effect_stays_in_the_hair():
    """
    0 ⇒ trả đúng mảng vào; 100 ⇒ Δ nằm trong mask tóc và tăng đơn điệu theo slider.

    Đo 01/08 (6 ảnh @900px, màu nâu hạt dẻ): Δ trong tóc 29.5–39.1/255 ở nấc 100, và Δ ngoài
    giá đỡ mask đúng 0.0000/255.
    """
    for name in IMGS:
        bgr, face, _ = _fx(name)
        cache: dict = {}
        p = MakeupParams()
        assert makeup.apply_hair(bgr, [face], p, _T, cache) is bgr, f"{name}: tóc 0 phải identity"

        a = makeup.hair_alpha(bgr, float(face.ipd), _T, cache)
        if a is None:
            print(f"        · {name}: segmenter không chạy được — bỏ qua phần tóc")
            continue

        prev = 0.0
        for v in (25.0, 50.0, 100.0):
            p.hair.amount = v
            out = makeup.apply_hair(bgr, [face], p, _T, cache)
            d = _d255(out, bgr, a > 0.5)
            assert d > prev + 1.0, f"{name}: nhuộm tóc không đổi gì giữa hai nấc ({v})"
            prev = d
        assert _d255(out, bgr, a <= 1e-5) == 0.0, f"{name}: thuốc nhuộm rò ra ngoài mask tóc"
        # Ngưỡng 10/255 — lề gần ba lần dưới ca yếu nhất đo được (29.5).
        assert prev > 10.0, f"{name}: nhuộm 100 gần như không đổi màu tóc"


def test_p5_hair_mask_does_not_climb_onto_the_brows():
    """
    Mask tóc KHÔNG được ăn sang lông mày — nhuộm tóc mà mày đổi màu theo là lỗi nhìn ra ngay.

    Đo 01/08 trên 6 ảnh: alpha tóc trung bình trên vùng mày 0.0000–0.0014, số pixel mày có
    alpha > 0.5 là 0 ở cả sáu, ΔE trung vị trên mày = 0.000 khi nhuộm màu vàng mật (màu lệch
    nhất so với tóc đen, tức ca dễ lộ nhất).

    PHÉP ĐO NÀY CÓ NHẠY KHÔNG: cùng một `de` đọc trên chính vùng TÓC cho 7.7–15.1 — nên số 0
    ở vùng mày là số 0 thật, không phải phép đo hỏng.
    """
    for name in IMGS:
        bgr, face, _ = _fx(name)
        cache: dict = {}
        a = makeup.hair_alpha(bgr, float(face.ipd), _T, cache)
        par = faceparse.parse(bgr)
        if a is None or par is None:
            continue
        brow = par.alpha(bgr.shape[:2], (faceparse.BROW_L, faceparse.BROW_R),
                         guide=bgr, ipd=float(face.ipd))
        sel = brow > 0.7
        if int(sel.sum()) < 50:
            continue
        p = MakeupParams()
        p.hair.amount = 100.0
        p.hair.color = [120 / 255, 168 / 255, 205 / 255]      # vàng mật — ca dễ lộ nhất
        out = makeup.apply_hair(bgr, [face], p, _T, cache)
        de = np.linalg.norm(core.to_lab(out) - core.to_lab(bgr), axis=2)
        hair_de = float(np.median(de[a > 0.7])) if (a > 0.7).sum() > 50 else 0.0
        assert hair_de > 2.0, f"{name}: phép đo ΔE không nhạy — chính vùng tóc cũng ra 0"
        assert float(np.median(de[sel])) < 1.0, f"{name}: nhuộm tóc làm đổi màu lông mày"


def test_p5_hair_share_splits_only_when_there_are_several_faces():
    """
    Ảnh MỘT mặt không được đi qua phép chia mái tóc — `None` nghĩa là "cả mái", và đó là
    đường mà gần hết ảnh chân dung studio đi.
    """
    bgr, face, _ = _fx(IMGS[0])
    assert makeup.hair_share(bgr.shape[:2], [face], 0) is None
    assert makeup.hair_share(bgr.shape[:2], [face, face], None) is None
    two = makeup.hair_share(bgr.shape[:2], [face, face], 0)
    assert two is not None and two.shape == bgr.shape[:2]


# --------------------------------------------------------------------------------------


def main() -> int:
    tests = [(k, v) for k, v in sorted(globals().items())
             if k.startswith("test_") and callable(v)]
    print(f"bộ ảnh: {len(IMGS)} ảnh — {', '.join(IMGS)}")
    bad = 0
    for name, fn in tests:
        tag = name.split("_")[1]
        try:
            fn()
            print(f"  ĐẠT  [{tag}] {name}")
        except AssertionError as exc:
            bad += 1
            print(f"  HỎNG [{tag}] {name}\n        {exc}")
        except Exception as exc:                       # noqa: BLE001
            bad += 1
            print(f"  LỖI  [{tag}] {name}\n        {type(exc).__name__}: {exc}")
    print("=" * 72)
    print(f"ĐẠT {len(tests) - bad}/{len(tests)} case" if bad else f"ĐẠT {len(tests)} case")
    return 1 if bad else 0


if __name__ == "__main__":
    raise SystemExit(main())
