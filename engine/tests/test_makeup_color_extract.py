"""
Hợp đồng của endpoint trích màu từ ảnh SẢN PHẨM (feedback vòng 2, mục B.4).

    engine/.venv/bin/python tests/test_makeup_color_extract.py

Ảnh thử được DỰNG TẠI CHỖ từ pixel son thật của ảnh demo, đặt lên phông studio + vỏ hộp + chữ
in. Không kèm asset mới vào repo, và quan trọng hơn: màu tham chiếu là màu của ĐÚNG những pixel
đã dán vào, nên phép đo không so với một con số chép tay.
"""
from __future__ import annotations

import sys
from pathlib import Path

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from retouch import anatomy, core, landmarks, makeup, tuning  # noqa: E402

DEMO = ROOT.parent / "Demo" / "Ảnh Raw demo" / "BCPP_03062026_L3_8.JPG"

#: Ngưỡng ΔE76. ΔE ≈ 2.3 là mức mắt vừa nhận ra khác biệt; 12 là "cùng một tông son" — đủ chặt
#: để bắt lỗi lấy nhầm màu nền/vỏ (những thứ lệch ΔE 40–70) mà không đỏ vì chênh sáng-tối trong
#: chính vệt son. Đo được trên 5 ảnh thử: khớp nhất p50 = 5.34, max = 8.39.
MAX_DE = 12.0

_SCENE = None


def _lip_patch():
    """Vùng son thật, cắt theo ĐA GIÁC môi (không phải hộp bao — hộp bao dính cả da)."""
    global _SCENE
    if _SCENE is None:
        src = core.imread(str(DEMO))
        h, w = src.shape[:2]
        s = min(1.0, 1800.0 / max(h, w))
        bgr = core.to_float(cv2.resize(src, (round(w * s), round(h * s)),
                                       interpolation=cv2.INTER_AREA))
        faces = landmarks.detect(bgr, oval_points=tuning.EngineTuning().oval_points)
        assert faces, f"không dò được mặt: {DEMO}"
        _SCENE = (bgr, faces[0])
    bgr, face = _SCENE
    ring = list(anatomy.LIP_UP_ARC) + list(reversed(anatomy.LIP_LO_ARC[1:-1]))
    poly = np.rint(np.asarray(face.pts, np.float32)[ring]).astype(np.int32)
    m = np.zeros(bgr.shape[:2], np.uint8)
    cv2.fillPoly(m, [poly], 1)
    m = cv2.erode(m, np.ones((5, 5), np.uint8))          # bỏ vành viền lẫn da
    x0, y0 = poly.min(0)
    x1, y1 = poly.max(0)
    return bgr[y0:y1, x0:x1].copy(), m[y0:y1, x0:x1] > 0


def _product_image(bg_level: float, with_tube: bool):
    """(ảnh sản phẩm float32 0..1, BGR tham chiếu của chính vùng màu đã dán)."""
    patch, mask = _lip_patch()
    h = w = 700
    img = np.full((h, w, 3), np.float32(bg_level))
    img += np.linspace(0.0, 0.04, h, dtype=np.float32)[:, None, None]
    if with_tube:
        cv2.rectangle(img, (250, 190), (450, 610), (0.93, 0.94, 0.95), -1)

    bw, bh = 180, 230
    bullet = cv2.resize(patch, (bw, bh), interpolation=cv2.INTER_AREA)
    keep = cv2.resize(mask.astype(np.uint8), (bw, bh),
                      interpolation=cv2.INTER_NEAREST) > 0
    core_m = cv2.erode(keep.astype(np.uint8), np.ones((7, 7), np.uint8)) > 0
    y0, x0 = 150, 260
    win = img[y0:y0 + bh, x0:x0 + bw]
    win[keep] = bullet[keep]

    ref_mask = np.zeros((h, w), bool)
    ref_mask[y0:y0 + bh, x0:x0 + bw] = core_m
    img = np.clip(img, 0.0, 1.0)
    u8 = core.to_u8(img)
    cv2.putText(u8, "SHADE 07", (40, 660), cv2.FONT_HERSHEY_SIMPLEX, 1.0, (38, 38, 38), 3,
                cv2.LINE_AA)
    img = core.to_float(u8)
    ref = np.median(img[ref_mask], axis=0)
    return img, ref


def _lab(bgr01):
    return cv2.cvtColor(np.asarray(bgr01, np.float32).reshape(1, 1, 3),
                        cv2.COLOR_BGR2Lab)[0, 0]


def _de(a, b):
    return float(np.linalg.norm(_lab(a) - _lab(b)))


def test_extract_finds_shade_and_drops_studio_background() -> None:
    """Màu son phải có mặt trong bảng; phông/vỏ/chữ trung tính KHÔNG được lọt vào."""
    for bg, tube in ((0.97, True), (0.10, False), (0.55, True)):
        img, ref = _product_image(bg, tube)
        out = makeup.extract_colors(img, count=6)
        colors = out["colors"]
        assert colors, f"không trích được màu nào (nền {bg})"

        best = min(_de(c["bgr"], ref) for c in colors)
        assert best <= MAX_DE, (bg, best, [c["hex"] for c in colors])

        # Không màu nào được là trung tính: đó là phông, vỏ hộp hoặc chữ.
        for c in colors:
            assert c["chroma"] >= makeup.MIN_CHROMA - 1e-6, (bg, c)
        # …và cũng không được TRÙNG với chính màu nền.
        bg_bgr = [bg, bg, bg]
        for c in colors:
            assert _de(c["bgr"], bg_bgr) > 15.0, (bg, c["hex"])


def test_output_shape_is_ready_for_ui() -> None:
    """UI gán thẳng `bgr` vào `LipsParams.color`, nên hệ màu và khoảng giá trị phải đúng."""
    img, _ = _product_image(0.97, True)
    out = makeup.extract_colors(img, count=4)
    colors = out["colors"]
    assert 1 <= len(colors) <= 4

    ratios = [c["ratio"] for c in colors]
    assert ratios == sorted(ratios, reverse=True), ratios
    # Dung sai 1e-3 vì mỗi `ratio` đã làm tròn 5 chữ số trước khi trả ra — tổng lệch tới vài
    # đơn vị cuối là chuyện của phép làm tròn, không phải của phép đếm.
    assert sum(ratios) <= 1.0 + 1e-3, sum(ratios)

    for c in colors:
        assert len(c["bgr"]) == 3 and all(0.0 <= v <= 1.0 for v in c["bgr"]), c
        assert c["hex"].startswith("#") and len(c["hex"]) == 7, c
        # hex và bgr phải mô tả CÙNG một màu — đảo R↔B một lần là cả bảng sai mà không ai báo.
        r, g, b = (int(c["hex"][i:i + 2], 16) / 255.0 for i in (1, 3, 5))
        assert _de(c["bgr"], [b, g, r]) < 1.5, c


def test_deterministic_and_neutral_image_returns_nothing() -> None:
    """Người dùng ĐẶT TÊN cho màu rồi lưu — cùng một ảnh phải luôn ra cùng một bảng."""
    img, _ = _product_image(0.97, True)
    runs = [makeup.extract_colors(img, count=6)["colors"] for _ in range(3)]
    assert runs[0] == runs[1] == runs[2]

    flat = np.full((400, 400, 3), np.float32(0.72))
    out = makeup.extract_colors(flat, count=6)
    assert out["colors"] == []
    assert out["note"], "phải nói VÌ SAO rỗng, không trả im lặng"


def test_endpoint_is_wired() -> None:
    """Route và handler phải tồn tại — bộ kiểm Python gọi thẳng hàm, không qua HTTP."""
    src = (ROOT / "server" / "service.py").read_text(encoding="utf-8")
    assert '"/makeup/colors"' in src
    assert "extract_colors_file" in src


TESTS = [
    ("extract", test_extract_finds_shade_and_drops_studio_background),
    ("format", test_output_shape_is_ready_for_ui),
    ("determinism", test_deterministic_and_neutral_image_returns_nothing),
    ("wiring", test_endpoint_is_wired),
]


def run() -> int:
    bad = 0
    for group, fn in TESTS:
        try:
            fn()
            print(f"  ĐẠT  [{group}] {fn.__name__}")
        except AssertionError as exc:
            bad += 1
            print(f"  TRƯỢT [{group}] {fn.__name__}: {exc}")
    print("=" * 72)
    print(f"ĐẠT {len(TESTS) - bad} case" if not bad else f"TRƯỢT {bad}/{len(TESTS)} case")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(run())
