"""
Bộ kiểm Vignette sau khi cắt.

=================================================================================================
MỖI NÚM ĐO BẰNG ĐẠI LƯỢNG RIÊNG CỦA NÓ — `max|Δ|` KHÔNG DÙNG ĐƯỢC Ở ĐÂY
=================================================================================================
Phép đo đầu tiên khi nối vignette vào chuỗi cho ra:

    amount=-80  96.6    midpoint=10  96.6    roundness=-100  96.0
    roundness=+100  96.6    feather=0  96.6                        (đơn vị /255)

Năm cấu hình khác hẳn nhau về HÌNH DẠNG, một con số. Lý do: chúng đều làm góc ảnh tối tới sàn,
và `max|Δ|` chỉ nhìn thấy cái sàn đó. Một bản cài trong đó `roundness` và `feather` không nối
vào đâu cả vẫn cho đúng năm con số ấy.

Nên ở đây không đo ảnh, mà đo TRƯỜNG HỆ SỐ trực tiếp, bằng ba đại lượng hình học:

    roundness  tỉ lệ (bán kính dọc CHÉO) / (bán kính dọc TRỤC) tại đường đẳng trị 0.5
               — ê-líp thật cho đúng 1.000, bám khung chữ nhật cho > 1
    midpoint   bán kính nơi hiệu ứng bắt đầu ăn vào
    feather    bề rộng giữa hai mức 90% và 25% của BIÊN ĐỘ THẬT

Chú ý cái cuối: bản đầu của phép kiểm này đo giữa mức 0.9 và 0.1 tuyệt đối, và ra bề rộng ÂM ở
mọi cấu hình — vì sàn của trường là 0.18, nó không bao giờ chạm 0.1, nên `argmax` trả 0. Ngưỡng
phải tính theo biên độ thật của từng cấu hình, không phải theo hằng số.

Chạy:  engine/.venv/bin/python tests/test_vignette.py
"""
from __future__ import annotations

import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from retouch import vignette                       # noqa: E402
from retouch.params import VignetteParams as V     # noqa: E402

H, W = 600, 900


def _cross_axis(f: np.ndarray, level: float = 0.5) -> float | None:
    """Bán kính (chuẩn hoá theo nửa cạnh dài) nơi trường tụt dưới `level`, dọc trục ngang."""
    line = f[H // 2, W // 2:]
    i = int(np.argmax(line < level))
    return None if i == 0 else i * 2.0 / max(H, W)


def _cross_diag(f: np.ndarray, level: float = 0.5) -> float | None:
    """Như trên, nhưng dọc đường chéo về góc trên-trái."""
    cy, cx = H // 2, W // 2
    n = min(cy, cx)
    ys = np.linspace(cy, 0, n).astype(int)
    xs = np.linspace(cx, cx - n, n).astype(int)
    line = f[ys, xs]
    i = int(np.argmax(line < level))
    if i == 0:
        return None
    return float(np.hypot(cx - xs[i], cy - ys[i]) * 2.0 / max(H, W))


def test_identity_is_exact():
    """`amount = 0` ⇒ KHÔNG một pixel nào đổi, và `touched` phải nói không."""
    rng = np.random.default_rng(4)
    img = rng.random((80, 120, 3), dtype=np.float32)
    p = V(midpoint=0.0, roundness=100.0, feather=0.0, highlights=100.0)   # bốn núm kia kéo hết
    assert not vignette.touched(p), "bốn núm tạo hình một mình không được tính là đã chạm"
    assert float(np.abs(vignette.apply(img, p) - img).max()) == 0.0


def test_centre_is_the_brightest_point():
    """
    Tâm khung phải là điểm SÁNG NHẤT của trường, ở mọi cấu hình. Đó là bất biến thật.

    Bản đầu của phép kiểm này đòi tâm bằng ĐÚNG 1.0 và nó sai: ở `midpoint = 0` hiệu ứng bắt đầu
    ăn ngay từ bán kính 0, nên tâm bị kéo tối 12% — đo được 0.878. Đó là hành vi ĐÚNG và
    Lightroom cũng vậy; `midpoint = 0` nghĩa là "kéo vùng tối vào tận giữa".

    Cái phải canh là hình dạng: trường không bao giờ được có một điểm nào sáng hơn tâm. Mất tính
    chất đó thì vignette hết là vignette — nó thành một vòng sáng quanh một tâm tối.
    """
    for r in (-100.0, 0.0, 100.0):
        for m in (0.0, 50.0, 100.0):
            f = vignette.field((H, W), V(amount=-100.0, roundness=r, midpoint=m))
            c = float(f[H // 2, W // 2])
            assert c == float(f.max()), f"tâm {c:.4f} không phải điểm sáng nhất ({f.max():.4f})"

    # Và khi hiệu ứng KHÔNG với tới giữa thì tâm phải đúng bằng 1.0, không phải xấp xỉ: nếu
    # không, vignette là một phép chỉnh phơi sáng lén lút đánh nhau với thanh Exposure.
    for m in (45.0, 60.0, 100.0):
        f = vignette.field((H, W), V(amount=-100.0, midpoint=m, feather=20.0))
        assert float(f[H // 2, W // 2]) == 1.0, f"midpoint={m}: tâm = {f[H // 2, W // 2]}"


def test_roundness_passes_through_a_true_ellipse():
    """
    Ở `roundness = 0` đường bao phải là ê-líp THẬT: bán kính chéo bằng bán kính trục.

    Đây là chốt cho phép nội suy số mũ trên thang log ở `_exponent`. Nội suy thẳng cũng đi qua
    2.0 ở giữa, nên phép kiểm này một mình không phân biệt được hai cách — nhưng nó bắt được mọi
    lỗi lệch điểm giữa, và đó là lỗi dễ mắc nhất khi ai đó sửa hai hằng số biên.
    """
    ratios = []
    for r in (-100.0, -50.0, 0.0, 50.0, 100.0):
        f = vignette.field((H, W), V(amount=-100.0, roundness=r, feather=20.0, midpoint=45.0))
        rx, rd = _cross_axis(f), _cross_diag(f)
        assert rx and rd, f"không tìm được đường đẳng trị ở roundness={r}"
        ratios.append(rd / rx)

    assert abs(ratios[2] - 1.0) < 0.02, f"roundness=0 không cho ê-líp thật: tỉ lệ {ratios[2]:.3f}"
    assert ratios == sorted(ratios, reverse=True), f"tỉ lệ không đơn điệu: {ratios}"
    assert ratios[0] > 1.15, f"roundness=-100 chưa bám hình khung: {ratios[0]:.3f}"
    assert ratios[-1] < 0.90, f"roundness=+100 chưa đủ tròn: {ratios[-1]:.3f}"


def test_midpoint_moves_where_the_effect_starts():
    where = []
    for m in (0.0, 25.0, 50.0, 75.0):
        f = vignette.field((H, W), V(amount=-100.0, midpoint=m, feather=20.0))
        r = _cross_axis(f)
        assert r, f"hiệu ứng không chạm trục ở midpoint={m}"
        where.append(r)
    assert where == sorted(where), f"midpoint không đẩy hiệu ứng ra ngoài đơn điệu: {where}"
    assert where[-1] - where[0] > 0.5, f"midpoint dịch quá ít: {where[0]:.3f} → {where[-1]:.3f}"


def test_feather_widens_the_transition():
    """
    Bề rộng đo theo BIÊN ĐỘ THẬT của từng cấu hình, không theo ngưỡng tuyệt đối — xem đầu file.
    """
    widths = []
    for fe in (0.0, 25.0, 50.0, 75.0, 100.0):
        f = vignette.field((H, W), V(amount=-100.0, feather=fe, midpoint=45.0))
        line = f[H // 2, W // 2:]
        floor = float(line.min())
        a = int(np.argmax(line < 1.0 - 0.10 * (1.0 - floor)))
        b = int(np.argmax(line < 1.0 - 0.75 * (1.0 - floor)))
        assert a > 0 and b > a, f"không đo được vùng chuyển ở feather={fe}"
        widths.append((b - a) * 2.0 / max(H, W))
    assert widths == sorted(widths), f"feather không nới vùng chuyển đơn điệu: {widths}"
    assert widths[0] < 0.06, f"feather=0 vẫn quá mềm: {widths[0]:.3f}"
    assert widths[-1] > 0.4, f"feather=100 chưa đủ mềm: {widths[-1]:.3f}"


def test_resolution_invariance():
    """
    Cùng tham số, ba khổ cách nhau 4 lần: trường lấy mẫu theo TỈ LỆ phải trùng nhau.

    Đây là bất biến số một của cả engine, và ở module này nó gần như miễn phí vì mọi phép tính
    chạy trên toạ độ chuẩn hoá. Phép kiểm vẫn cần thiết: chỉ cần ai đó đưa một con số pixel vào
    (một bán kính blur, một `cv2.GaussianBlur` với ksize cố định) là nó vỡ ngay, và nó vỡ THẦM.
    """
    p = V(amount=-70.0, midpoint=40.0, feather=30.0, roundness=-40.0)
    ref = None
    for hh, ww in ((300, 450), (600, 900), (1200, 1800)):
        f = vignette.field((hh, ww), p)
        pts = [float(f[int(hh * y), int(ww * x)])
               for y in (0.05, 0.25, 0.5, 0.75, 0.95) for x in (0.05, 0.25, 0.5, 0.75, 0.95)]
        if ref is None:
            ref = pts
            continue
        worst = max(abs(a - b) for a, b in zip(ref, pts))
        assert worst < 0.01, f"{ww}×{hh} lệch {worst:.4f} khỏi khổ chuẩn"


def test_darkening_happens_in_linear_light():
    """
    Làm tối phải ở TUYẾN TÍNH, và phép kiểm này phân biệt được hai cách cài.

    Nhân hệ số `g` thẳng trên sRGB cho `out = in · g` — tức tỉ lệ `out/in` bằng đúng `g` ở MỌI
    mức sáng. Nhân ở tuyến tính rồi trả về gamma thì tỉ lệ ấy PHỤ THUỘC mức sáng, và ở vùng tối
    nó xa `g` hơn hẳn. Đo tỉ lệ tại hai mức sáng khác nhau trong cùng một cấu hình là đủ để nói
    bản cài đang ở không gian nào.
    """
    p = V(amount=-100.0, midpoint=0.0, feather=0.0)
    g = float(vignette.field((H, W), p)[4, 4])
    assert g < 0.95, "góc ảnh chưa bị làm tối, phép kiểm vô nghĩa"

    ratios = []
    for level in (0.10, 0.85):
        img = np.full((H, W, 3), level, dtype=np.float32)
        out = vignette.apply(img, p)
        ratios.append(float(out[4, 4, 0]) / level)

    assert abs(ratios[0] - ratios[1]) > 0.05, (
        f"tỉ lệ giống nhau ở hai mức sáng ({ratios[0]:.3f} vs {ratios[1]:.3f}) — "
        "đang nhân trên sRGB chứ không phải trên tuyến tính")
    assert ratios[0] < ratios[1], "vùng tối phải bị kéo mạnh hơn khi làm tối ở tuyến tính"


def test_highlights_protects_the_bright_end():
    """`highlights` phải tha vùng SÁNG mà không đụng vùng tối — nếu không nó chỉ là nút giảm amount."""
    p0 = V(amount=-100.0, midpoint=0.0, feather=20.0)
    p1 = V(amount=-100.0, midpoint=0.0, feather=20.0, highlights=100.0)
    keep = {}
    for level in (0.15, 0.95):
        img = np.full((H, W, 3), level, dtype=np.float32)
        a = float(vignette.apply(img, p0)[4, 4, 0])
        b = float(vignette.apply(img, p1)[4, 4, 0])
        keep[level] = (b - a) / max(level - a, 1e-6)
    assert keep[0.95] > 0.5, f"vùng sáng chưa được tha: chỉ lấy lại {keep[0.95]:.2f}"
    assert keep[0.15] < 0.1, f"rò xuống vùng tối: lấy lại {keep[0.15]:.2f}"


def test_positive_amount_is_weaker_than_negative():
    """
    Làm SÁNG góc phải yếu hơn làm tối, có chủ ý: vượt 1.0 là cháy trắng vĩnh viễn.

    Phép kiểm này canh một quyết định thiết kế, không canh một công thức. Nó tồn tại để ngày ai
    đó "cân bằng lại hai chiều cho đối xứng" thì họ phải xoá nó và đọc được lý do ngay tại đây.
    """
    dark = float(vignette.field((H, W), V(amount=-100.0, midpoint=0.0, feather=0.0))[4, 4])
    light = float(vignette.field((H, W), V(amount=100.0, midpoint=0.0, feather=0.0))[4, 4])
    assert 1.0 - dark > (light - 1.0) * 1.5, f"tối {1 - dark:.2f} vs sáng {light - 1:.2f}"


def test_never_throws():
    """Tham số quái dị trả về ảnh vào, không ném — hợp đồng chung của mọi module engine."""
    img = np.full((30, 40, 3), 0.5, dtype=np.float32)
    for p in (V(amount=float('nan')), V(amount=-100.0, midpoint=float('inf')),
              V(amount=-100.0, feather=-999.0), V(amount=1e9, roundness=1e9)):
        out = vignette.apply(img, p)
        assert out.shape == img.shape
        assert np.isfinite(out).all(), f"sinh NaN với {p}"


# Phát hiện của lượt phản biện đối kháng 30/07: `np.clip(NaN) = NaN` nên tham số NaN từ preset
# hỏng (json.loads CHẤP NHẬN literal NaN) đi xuyên mọi cổng kẹp. Vá tại `core.norm`/`core.bipolar`
# (không hữu hạn → 0 = "chưa kéo") cộng chặn riêng tại các cổng so sánh trực tiếp.
def test_nan_amount_is_untouched():
    """`amount=NaN` phải là KHÔNG CHẠM tuyệt đối — trước vá nó mở cổng rồi trả rác 1.4e+16."""
    img = np.random.default_rng(2).random((40, 60, 3)).astype(np.float32)
    p = V(amount=float("nan"), midpoint=float("nan"), feather=float("nan"))
    assert not vignette.touched(p)
    assert float(np.abs(vignette.apply(img, p) - img).max()) == 0.0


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
