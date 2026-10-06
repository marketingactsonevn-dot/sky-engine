"""
Bộ kiểm AUTO COLOR — cân bằng trắng neo da + phơi sáng theo dải.

=================================================================================================
PHÉP KIỂM Ở ĐÂY LÀ VÒNG KÍN, KHÔNG PHẢI NGƯỠNG TỰ ĐẶT
=================================================================================================
Ám màu được TIÊM bằng chính `color.white_balance` với một giá trị đã biết, rồi đòi bộ ước lượng
trả về phép đảo. Sai số đo được so với sự thật đã biết — không có chỗ cho một ngưỡng "cho dễ qua".

Hai bản ước lượng trước bị chính phép kiểm này giết, ghi lại trong docstring của
`auto.suggest_color`: white-patch lọc trung tính (tin ảnh đang đúng để tìm bằng chứng nó sai —
vòng tròn), và thống kê toàn cảnh (giả định "trung bình cảnh là xám" — sai ở mọi pixel của một
studio phông hồng chụp người).

Chạy:  engine/.venv/bin/python tests/test_auto_color.py     (cần ảnh trong 'Ảnh Raw demo')
"""
from __future__ import annotations

import sys
from pathlib import Path

import cv2
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from retouch import auto, color, core, landmarks, masks, tuning   # noqa: E402

DEMO = Path(__file__).resolve().parents[2] / "Demo" / "Ảnh Raw demo"

_CACHE: dict = {}


def _load(name: str):
    """Ảnh + MaskCache, nạp một lần — dò mặt là phần đắt nhất của cả file kiểm."""
    if name not in _CACHE:
        t = tuning.EngineTuning()
        bgr = core.imread(str(DEMO / name))
        h, w = bgr.shape[:2]
        sc = 1200 / max(h, w)
        img = core.to_float(cv2.resize(bgr, (int(w * sc), int(h * sc)),
                                       interpolation=cv2.INTER_AREA))
        f = landmarks.detect(img, oval_points=t.oval_points)[0]
        _CACHE[name] = (img, masks.MaskCache(img, f, t))
    return _CACHE[name]


NAMES = ("BCPP_09072026_L1_12.JPG", "BCPP_03062026_L3_8.JPG", "BCPP_16062026_L1_11.JPG")


def test_correct_images_get_zero():
    """
    Ảnh ĐÃ cân đúng phải nhận gợi ý ĐÚNG BẰNG 0 — không phải "nhỏ".

    Đây là nửa quan trọng hơn của Auto: một gợi ý ±10 trên ảnh vốn đúng là auto tự tiêm một ám
    màu ngẫu nhiên, và người dùng mất lòng tin sau đúng một lần bấm. Vùng chết `AUTO_WB_DEADBAND`
    tồn tại cho chính phép kiểm này.
    """
    for name in NAMES:
        img, mc = _load(name)
        cs = auto.suggest_color(img, mc)
        assert cs["temperature"] == 0.0 and cs["tint"] == 0.0, f"{name}: {cs}"
        assert abs(cs["exposure"]) <= 0.10, f"{name}: ev {cs['exposure']}"


def test_closed_loop_recovers_known_casts():
    """Tiêm ám bằng chính mô hình gain → ước lượng phải trả phép đảo, sai số < 8 đơn vị slider."""
    cases = ((-35.0, 0.0), (30.0, 0.0), (0.0, -30.0), (0.0, 25.0))
    for name in NAMES:
        img, mc = _load(name)
        lin = core.linear(img)
        for tt, gg in cases:
            cast = core.gamma(np.clip(color.white_balance(lin, tt, gg), 0.0, 1.0))
            cs = auto.suggest_color(cast, mc)
            assert abs(cs["temperature"] - (-tt)) < 8.0, \
                f"{name} ám t={tt:+}: gợi ý {cs['temperature']:+.1f}"
            assert abs(cs["tint"] - (-gg)) < 8.0, \
                f"{name} ám g={gg:+}: gợi ý {cs['tint']:+.1f}"


def test_applying_the_suggestion_actually_fixes_the_photo():
    """
    Vòng kín TRỌN VẸN: ám → gợi ý → ÁP gợi ý → da phải về sát mốc studio.

    Khác phép kiểm trên ở chỗ nó đo KẾT QUẢ cuối trên ảnh, không đo con số gợi ý — nếu mô hình
    gain trong ước lượng lệch khỏi mô hình gain thật của `color.white_balance` thì chỉ phép
    kiểm này bắt được.
    """
    img, mc = _load(NAMES[0])
    skin = np.asarray(mc.skin, dtype=np.float32)
    pick = skin > 0.6
    lin = core.linear(img)
    cast = core.gamma(np.clip(color.white_balance(lin, -35.0, 0.0), 0.0, 1.0))
    cs = auto.suggest_color(cast, mc)
    fixed = core.gamma(np.clip(
        color.white_balance(core.linear(cast), cs["temperature"], cs["tint"]), 0.0, 1.0))
    lab = core.to_lab(fixed)
    a_ = float(np.median(lab[..., 1][pick]))
    b_ = float(np.median(lab[..., 2][pick]))
    ta, tb = auto.AUTO_SKIN_AB
    assert abs(a_ - ta) < 2.5 and abs(b_ - tb) < 2.5, \
        f"da sau sửa a*={a_:.1f} b*={b_:.1f}, mốc {ta}/{tb}"


def test_no_face_means_silence():
    """Không có mặt (mc=None) hoặc ảnh hỏng: trả toàn 0, KHÔNG ném — Auto im lặng khi không chắc."""
    img = np.random.default_rng(1).random((64, 64, 3)).astype(np.float32)
    assert auto.suggest_color(img, None) == {"temperature": 0.0, "tint": 0.0, "exposure": 0.0}
    assert auto.suggest_color(None, None) == {"temperature": 0.0, "tint": 0.0, "exposure": 0.0}


def test_suggestion_lands_in_analyze_output():
    """`auto_params` phải mang gợi ý màu ra ngoài — nút AUTO COLOR đọc từ `/analyze`."""
    img, mc = _load(NAMES[0])
    lin = core.linear(img)
    cast = core.gamma(np.clip(color.white_balance(lin, -35.0, 0.0), 0.0, 1.0))
    t = tuning.EngineTuning()
    f = landmarks.detect(cast, oval_points=t.oval_points)[0]
    mc2 = masks.MaskCache(cast, f, t)
    p = auto.auto_params(cast, f, mc2, t)
    assert p.color.temperature > 20.0, f"auto_params không mang gợi ý màu: {p.color.temperature}"


def main() -> int:
    fns = [(k, v) for k, v in sorted(globals().items()) if k.startswith("test_") and callable(v)]
    bad = 0
    for name, fn in fns:
        try:
            fn()
            print(f"  ĐẠT   {name}")
        except AssertionError as e:                          # noqa: PERF203
            bad += 1
            print(f"  HỎNG  {name}\n        {e}")
    print("=" * 78)
    print(f"{len(fns) - bad}/{len(fns)} ĐẠT" if bad else f"ĐẠT HẾT {len(fns)} mục")
    return 1 if bad else 0


if __name__ == "__main__":
    raise SystemExit(main())
