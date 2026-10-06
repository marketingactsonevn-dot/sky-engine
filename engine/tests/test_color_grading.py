"""
Bộ kiểm ba tầng màu mới: Calibration · Color Grading · đường cong tham số · LUT `.cube`.

=================================================================================================
VÌ SAO KHÔNG ĐO BẰNG `max|Δ|` — VÀ ĐÓ LÀ TOÀN BỘ LÝ DO FILE NÀY TỒN TẠI
=================================================================================================
Phép đo đầu tiên khi nối bốn bánh xe vào chuỗi cho kết quả này:

        shadows 56.10   midtones 56.10   highlights 55.52   master 56.10        (đơn vị /255)

Bốn con số gần như trùng nhau, và chúng ĐÚNG: mỗi mặt nạ đều chạm 1.0 ở đâu đó trong ảnh, nên
biên độ lớn nhất của cả bốn đều bằng trần `GRADE_CHROMA`. Nhưng phép đo đó KHÔNG phân biệt nổi
bản cài đúng với một bản cài trong đó cả bốn bánh xe dùng CHUNG một mặt nạ — lỗi nặng nhất có
thể xảy ra ở đây, mà vẫn cho đúng bốn con số ấy.

Nên ở đây không đo "có đổi không", mà đo **ĐỔI Ở ĐÂU**: chạy trên một thang xám 256 mức rồi bắt
buộc bánh xe tối phải tác động mạnh nhất ở đầu tối, bánh xe sáng ở đầu sáng, bánh xe trung gian
đạt đỉnh ở giữa, và bánh xe toàn cục phải PHẲNG.

Chạy:  engine/.venv/bin/python tests/test_color_grading.py
"""
from __future__ import annotations

import itertools
import sys
import tempfile
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from retouch import color, grading, tonecurve                      # noqa: E402
from retouch.params import (CalibrationParams, ColorGradingParams,  # noqa: E402
                            ColorParams, CurveParams, GradeWheel)

#: Thang xám 256 mức, mỗi mức một hàng. Đây là ảnh thử duy nhất cần cho phần mặt nạ tông: nó
#: chứa đúng một pixel cho mỗi độ sáng, nên "tác động tại độ sáng x" đo được trực tiếp.
_RAMP_V = np.linspace(0.0, 1.0, 256, dtype=np.float32)
_RAMP = np.repeat(_RAMP_V[:, None, None], 3, axis=2).repeat(4, axis=1)


def _profile(z: str, hue: float = 210.0) -> np.ndarray:
    """Biên độ tác động của MỘT bánh xe theo từng mức sáng, đơn vị /255. Dài 256."""
    p = ColorGradingParams()
    setattr(p, z, GradeWheel(hue=hue, sat=100.0))
    return np.abs(grading.color_grade(_RAMP, p) - _RAMP).max(axis=(1, 2)) * 255.0


# =================================================================================================
# Color Grading
# =================================================================================================


def test_zone_masks_partition_exactly():
    """
    `tối + sáng = 1` phải đúng CHÍNH XÁC, không phải xấp xỉ.

    Hai mặt nạ là hai nửa của cùng một `smoothstep`, và `smoothstep(u) + smoothstep(1−u) = 1` là
    đẳng thức đại số. Nếu chỗ nào đó viết lại chúng thành hai phép tính rời thì tổng sẽ lệch, và
    hệ quả không phải sai số nhỏ: những pixel ở khe giữa hai mặt nạ sẽ nhận ÍT hơn phần của
    chúng, hiện lên thành một dải nhạt màu chạy ngang vùng chuyển — trên má người là thấy ngay.
    """
    for blend, bal in itertools.product((0.0, 50.0, 100.0), (-100.0, 0.0, 100.0)):
        sh, mid, hi = grading.zone_weights(_RAMP_V, blend, bal)
        err = float(np.abs(sh + hi - 1.0).max())
        assert err == 0.0, f"blend={blend} balance={bal}: tối+sáng lệch 1 tới {err:.2e}"
        assert 0.0 <= float(mid.min()) and float(mid.max()) <= 1.0 + 1e-6


def test_zones_target_different_luminance():
    """Bốn bánh xe phải đụng vào BỐN chỗ khác nhau trên thang sáng — xem docstring đầu file."""
    sh, mid, hi, ma = (_profile(z) for z in ("shadows", "midtones", "highlights", "master"))

    assert sh[0] > 50 and sh[-1] < 1, f"bánh xe tối: đen {sh[0]:.1f}, trắng {sh[-1]:.1f}"
    assert hi[-1] > 50 and hi[0] < 1, f"bánh xe sáng: đen {hi[0]:.1f}, trắng {hi[-1]:.1f}"

    # Trung gian: đỉnh phải nằm ở khoảng giữa, và hai đầu phải tắt hẳn.
    peak = int(mid.argmax())
    assert 96 <= peak <= 160, f"đỉnh bánh xe trung gian ở mức {peak}/255, phải quanh 128"
    assert mid[0] < 1 and mid[-1] < 1, f"trung gian còn rò ở hai đầu: {mid[0]:.1f} / {mid[-1]:.1f}"

    # Toàn cục: PHẲNG. Đây là thứ phân biệt `master` với "ba bánh xe cùng màu" — tổng ba mặt nạ
    # vùng không phải hằng số, nên không cách nào dựng lại `master` từ chúng.
    assert float(ma.max() - ma.min()) < 0.6, f"bánh xe toàn cục không phẳng: {ma.min():.1f}..{ma.max():.1f}"


def test_balance_moves_the_crossover():
    """`balance` phải dịch điểm cắt, nếu không nó chỉ là một thanh trượt không nối vào đâu."""
    where = []
    for bal in (-100.0, 0.0, 100.0):
        _, mid, _ = grading.zone_weights(_RAMP_V, 50.0, bal)
        where.append(float(_RAMP_V[int(mid.argmax())]))
    assert where[0] > where[1] > where[2], f"điểm cắt không dịch đơn điệu theo balance: {where}"
    assert where[0] - where[2] > 0.3, f"balance dịch quá ít: {where[0]:.2f} → {where[2]:.2f}"


def test_blending_widens_the_transition():
    """`blending` phải nới vùng chồng lấn — đo bằng bề rộng của mái lều trung gian."""
    widths = []
    for blend in (0.0, 50.0, 100.0):
        _, mid, _ = grading.zone_weights(_RAMP_V, blend, 0.0)
        widths.append(float((mid > 0.5).sum()))
    assert widths[0] < widths[1] < widths[2], f"blending không nới vùng chuyển: {widths}"


def test_wheel_hue_points_the_right_way():
    """
    Bánh xe lam phải làm ảnh XANH hơn, bánh xe hổ phách phải làm ảnh ẤM hơn.

    Nghe hiển nhiên, nhưng đây đúng là chỗ dễ sai nhất trong cả file: `_wheel_direction` dựng màu
    theo RGB rồi phải đảo sang BGR cho OpenCV. Quên một lần đảo là bánh xe lam cho ra ảnh đỏ, và
    không có phép đo biên độ nào bắt được — biên độ vẫn đúng bằng `GRADE_CHROMA`.
    """
    grey = np.full((8, 8, 3), 0.5, dtype=np.float32)
    for hue, ch, name in ((210.0, 0, "lam"), (30.0, 2, "hổ phách")):
        p = ColorGradingParams(master=GradeWheel(hue=hue, sat=100.0))
        d = (grading.color_grade(grey, p) - grey)[0, 0]
        assert d[ch] == d.max(), f"bánh xe {name} ({hue}°) đẩy mạnh nhất kênh {int(d.argmax())}, phải là {ch}"


def test_grading_identity_at_defaults():
    """Bốn bánh xe ở mặc định: KHÔNG một pixel nào đổi, và `touched` phải nói không."""
    p = ColorGradingParams(blending=100.0, balance=-100.0)   # hai thanh mặt nạ kéo hết cỡ
    assert not grading.grading_touched(p), "blending/balance một mình không được tính là đã chạm"
    assert float(np.abs(grading.color_grade(_RAMP, p) - _RAMP).max()) == 0.0


# =================================================================================================
# Calibration
# =================================================================================================


def test_calibration_identity_is_exact():
    """Mặc định phải cho ĐÚNG ma trận đơn vị — không phải gần đúng."""
    m = grading.calibration_matrix(CalibrationParams())
    assert float(np.abs(m - np.eye(3)).max()) == 0.0, m


def test_calibration_preserves_neutral():
    """
    Xoay sắc màu gốc KHÔNG được làm lệch màu xám.

    Đây là lý do dùng phép xoay quanh trục (1,1,1) thay vì cộng vào H của HSV. Xám nằm trên trục
    xoay nên nó là điểm bất động. Mất tính chất này thì kéo thanh Calibration là cả bức ảnh ám
    màu, kể cả tường trắng — và người dùng không có cách nào gỡ ra.
    """
    for hue in (-100.0, -50.0, 50.0, 100.0):
        for f in ("red_hue", "green_hue", "blue_hue"):
            m = grading.calibration_matrix(CalibrationParams(**{f: hue}))
            grey = m @ np.full(3, 0.5, dtype=np.float32)
            spread = float(grey.max() - grey.min())
            assert spread < 2e-3, f"{f}={hue}: xám 0.5 → {grey}, lệch {spread:.4f}"


def test_shadow_tint_stays_in_shadows():
    """Ám màu vùng tối phải TẮT HẲN ở tông da, nếu không nó là một thanh cân bằng trắng thứ hai."""
    d = np.abs(grading.calibrate(_RAMP, CalibrationParams(shadow_tint=100.0)) - _RAMP).max(axis=(1, 2))
    lin = _RAMP_V ** 2.2      # xấp xỉ: thang thử là tuyến tính, mốc `CAL_SHADOW_EDGE` cũng vậy
    assert d[0] > 0.02, f"ám màu vùng tối quá yếu ở đen: {d[0]:.4f}"
    hi = d[_RAMP_V > 0.30]
    assert float(hi.max()) < 1e-6, f"còn rò lên vùng sáng: {float(hi.max()):.2e}"
    del lin


# =================================================================================================
# Đường cong tham số
# =================================================================================================

_SPLITS = ((0.25, 0.50, 0.75), (0.05, 0.10, 0.95), (0.05, 0.50, 0.95),
           (0.40, 0.45, 0.50), (0.02, 0.98, 0.98), (0.30, 0.35, 0.40), (0.02, 0.03, 0.04))


def test_parametric_never_inverts():
    """
    ĐƠN ĐIỆU trên TOÀN BỘ không gian tham số — 4375 tổ hợp, không lấy mẫu.

    Bản cài đầu tiên cộng thẳng bốn hình lều vào đường chéo với biên độ 0.16. Bộ quét này bắt
    được **361/486 ca đảo tông**, và cho thấy trần biên độ còn an toàn chỉ là 0.0067 — nhỏ hơn
    24 lần, tức thanh trượt kéo hết cỡ cũng gần như không thấy gì. Cách hiển nhiên không dùng
    được, và chính con số này là lý do `parametric_curve` chuyển sang tham số hoá theo log độ
    dốc. Xem docstring của nó.
    """
    v = np.linspace(0.0, 1.0, 65536)
    worst = 1.0
    for spl in _SPLITS:
        for sg in itertools.product((-100.0, -50.0, 0.0, 50.0, 100.0), repeat=4):
            p = CurveParams(split_shadow=spl[0], split_mid=spl[1], split_highlight=spl[2],
                            para_shadows=sg[0], para_darks=sg[1],
                            para_lights=sg[2], para_highlights=sg[3])
            y = tonecurve.parametric(v, p)
            worst = min(worst, float(np.diff(y).min()))
            assert y[0] == 0.0 and abs(y[-1] - 1.0) < 1e-9, f"đầu mút trôi: {y[0]} .. {y[-1]}"
    assert worst >= 0.0, f"đường cong đảo chiều, độ dốc âm nhất {worst:.3e}"


def test_parametric_regions_do_not_swap():
    """Thanh `shadows` phải đụng vùng tối, `highlights` phải đụng vùng sáng — không đảo chỗ."""
    v = np.linspace(0.0, 1.0, 4096)
    peak = {}
    for f in tonecurve._PARA_FIELDS:
        y = tonecurve.parametric(v, CurveParams(**{f: 100.0}))
        peak[f] = float(v[int(np.abs(y - v).argmax())])
    order = [peak[f] for f in ("para_shadows", "para_darks", "para_lights", "para_highlights")]
    assert order == sorted(order), f"bốn vùng không xếp theo thứ tự tăng dần: {peak}"
    assert order[0] < 0.25 and order[-1] > 0.75, f"hai vùng ngoài lệch vào giữa: {peak}"


def test_parametric_folds_into_the_lut():
    """
    Phải đi qua `build_lut`, không phải thành một bước riêng.

    Đây là chốt hiệu năng: gộp vào bảng tra 65536 nấc nghĩa là bốn thanh này MIỄN PHÍ lúc chạy.
    Tách ra thành một lượt tra bảng riêng là thêm ~24 ms mỗi khung preview.
    """
    p = CurveParams(para_darks=100.0)
    assert tonecurve.curve_touched(p), "`curve_touched` không thấy bốn thanh tham số"
    lut = tonecurve.build_lut(None, p)
    assert lut is not None and lut.shape[0] == 3
    ramp = np.linspace(0.0, 1.0, lut.shape[1], dtype=np.float32)
    assert float(np.abs(lut[0] - ramp).max()) > 0.05, "bảng tra dựng ra vẫn là đường chéo"
    assert float(np.diff(lut[0]).min()) >= 0.0, "bảng tra không đơn điệu"


# =================================================================================================
# LUT 3D
# =================================================================================================


def _write_cube(path: Path, n: int, fn) -> None:
    lines = [f"LUT_3D_SIZE {n}"]
    # Thứ tự chuẩn `.cube`: ĐỎ chạy nhanh nhất, LAM chậm nhất.
    for b in range(n):
        for g in range(n):
            for r in range(n):
                c = fn(r / (n - 1), g / (n - 1), b / (n - 1))
                lines.append(f"{c[0]:.6f} {c[1]:.6f} {c[2]:.6f}")
    path.write_text("\n".join(lines), encoding="utf-8")


def test_cube_identity_round_trip():
    """
    LUT đồng nhất phải trả lại ẢNH GỐC, sai số dưới một nấc 8 bit.

    Đây là phép bắt lỗi hoán vị trục. Thứ tự trong file `.cube` là đỏ-chạy-nhanh-nhất; đọc thẳng
    vào mảng rồi `reshape` cho trục 0 là LAM. Nhầm chỗ này thì LUT đồng nhất cho ra một ảnh ĐẢO
    kênh đỏ với kênh lam — sai rành rành, mà không có phép đo biên độ nào kêu lên.
    """
    with tempfile.TemporaryDirectory() as d:
        f = Path(d) / "identity.cube"
        _write_cube(f, 17, lambda r, g, b: (r, g, b))
        cube = grading.load_cube(f)
        assert cube is not None and cube.size == 17
        rng = np.random.default_rng(7)
        img = rng.random((64, 64, 3), dtype=np.float32)
        err = float(np.abs(grading.apply_cube(img, cube) - img).max())
        assert err < 1.0 / 255.0, f"LUT đồng nhất làm lệch ảnh {err * 255:.2f}/255"


def test_cube_channel_order():
    """LUT chỉ giữ lại kênh đỏ phải cho ra ảnh chỉ còn đỏ — chốt thứ hai cho hoán vị trục."""
    with tempfile.TemporaryDirectory() as d:
        f = Path(d) / "red.cube"
        _write_cube(f, 9, lambda r, g, b: (r, 0.0, 0.0))
        cube = grading.load_cube(f)
        img = np.full((4, 4, 3), 0.8, dtype=np.float32)      # BGR: cả ba bằng nhau
        out = grading.apply_cube(img, cube)[0, 0]
        assert out[2] > 0.7 and out[0] < 0.01 and out[1] < 0.01, f"BGR ra {out}, phải là (0,0,~0.8)"


def test_cube_bad_file_is_silent():
    """
    File hỏng phải cho `None`, KHÔNG được ném.

    Đường dẫn LUT nằm trong preset, và preset đi theo file JSON từ máy này sang máy khác. Một
    preset trỏ tới LUT không còn tồn tại phải cho ra ảnh không-LUT — người dùng vẫn còn 40 thanh
    trượt khác đang đúng, không có lý do gì để hỏng cả lần render vì một file thiếu.
    """
    with tempfile.TemporaryDirectory() as d:
        bad = Path(d) / "bad.cube"
        bad.write_text("LUT_3D_SIZE 8\n0.0 0.0 0.0\n", encoding="utf-8")   # thiếu 511 dòng
        assert grading.load_cube(bad) is None
        assert grading.load_cube(Path(d) / "khong-ton-tai.cube") is None
        assert grading.cube_for("") is None
        img = np.full((4, 4, 3), 0.5, dtype=np.float32)
        assert float(np.abs(grading.apply_cube(img, None) - img).max()) == 0.0


# =================================================================================================
# Bất biến chung
# =================================================================================================


def test_empty_preset_changes_nothing():
    """Ba tầng mới không được đụng vào bất biến gốc của cả engine."""
    rng = np.random.default_rng(11)
    img = rng.random((48, 48, 3), dtype=np.float32)
    out = color.apply(img, ColorParams(), grade=ColorGradingParams(),
                      calibration=CalibrationParams(), curve=CurveParams())
    assert float(np.abs(out - img).max()) == 0.0
    assert not color.touched(ColorParams(), grade=ColorGradingParams(),
                             calibration=CalibrationParams(), curve=CurveParams())


def test_lut_path_opens_the_colour_stage():
    """
    `lut_path` một mình phải mở được bước màu.

    Trước 2026-07-29 nó KHÔNG nằm trong `color.touched`, nên một preset chỉ nạp LUT sẽ bị
    `pipeline` bỏ qua cả bước màu: LUT khai báo đủ, engine cài đủ, mà ảnh không đổi.
    """
    assert color.touched(ColorParams(lut_path="/bat-ky/dau.cube"))


# Phát hiện của lượt phản biện đối kháng 30/07: `np.clip(NaN) = NaN` nên tham số NaN từ preset
# hỏng (json.loads CHẤP NHẬN literal NaN) đi xuyên mọi cổng kẹp. Vá tại `core.norm`/`core.bipolar`
# (không hữu hạn → 0 = "chưa kéo") cộng chặn riêng tại các cổng so sánh trực tiếp.
def test_nan_wheel_does_not_throw_or_poison():
    """
    `hue=NaN` từng NÉM ValueError xuyên `color.apply` lên tận service — cả lượt render chết vì
    một số hỏng trong preset. `lum=NaN` từng MỞ cổng (`NaN != 0` là True) rồi đổ NaN vào ảnh.
    """
    img = np.full((24, 24, 3), 0.5, dtype=np.float32)
    nan = float("nan")
    for p in (ColorGradingParams(master=GradeWheel(hue=nan, sat=50.0)),
              ColorGradingParams(shadows=GradeWheel(lum=nan)),
              ColorGradingParams(midtones=GradeWheel(hue=200.0, sat=50.0), balance=nan)):
        out = grading.color_grade(img, p)
        assert np.isfinite(out).all()
    assert not grading.calibration_touched(CalibrationParams(shadow_tint=nan))


# =================================================================================================
# BRILLIANCE — chữ S ngược CÓ ĐỌC VÙNG XUNG QUANH
# =================================================================================================
#
# Cả nhóm này canh đúng một câu hỏi: thanh Brilliance có phải là ĐƯỜNG CONG TOÀN ẢNH trá hình
# không. Nếu có, nó trùng việc với Highlights/Shadows đã có sẵn và là một thanh vô nghĩa —
# `test_brilliance_reads_the_surround` là cổng đạt/trượt số một, không phải mục phụ.


def _bril_flat(u_display: float, amount: float, size: int = 256) -> float:
    """Ánh xạ một mảng PHẲNG lớn: vào một mức hiển thị, ra một mức hiển thị."""
    lin = float(color.core.linear(np.full((1, 1, 3), np.float32(u_display)))[0, 0, 0])
    img = np.full((size, size, 3), np.float32(lin), dtype=np.float32)
    out = color.brilliance(img, amount, _T())
    y = float(color.luminance(out)[size // 2, size // 2])
    return float(color.core.gamma(np.full((1, 1, 3), np.float32(min(y, 1.0))))[0, 0, 0])


def _T():
    from retouch.tuning import EngineTuning
    return EngineTuning()


def test_brilliance_zero_is_bit_identical():
    """
    0 phải trùng TỪNG BIT, cả ở hàm lẫn ở cả chuỗi.

    Đây là bất biến chung của mọi thanh trong file này, nhưng Brilliance dễ vi phạm hơn hẳn: nó
    có một guided filter và một lượt bù sắc độ, và chỉ cần chúng chạy rồi mới nhân với biên độ 0
    là ảnh lệch vài LSB — không ai thấy, mà `test_empty_preset_changes_nothing` thì đỏ.
    """
    rng = np.random.default_rng(31)
    img = rng.random((48, 48, 3), dtype=np.float32)
    out = color.brilliance(img, 0.0, _T())
    assert out is img, "brilliance=0 phải trả THẲNG mảng vào, không sao chép"
    assert float(np.abs(color.apply(img, ColorParams()) - img).max()) == 0.0


def test_brilliance_opens_the_colour_stage():
    """
    Bẫy ①: `pipeline` chỉ chạy `color.apply` khi `touched()` True. Thiếu `p.brilliance` ở đó thì
    kéo RIÊNG thanh này là cả chuỗi màu bị bỏ qua — ảnh đứng im, không một dòng lỗi nào.
    """
    assert not color.touched(ColorParams())
    assert color.touched(ColorParams(brilliance=1.0))
    assert color.touched(ColorParams(brilliance=-1.0))


def test_brilliance_is_an_inverted_s_curve():
    """
    Hình phải là chữ S NGƯỢC quanh xám giữa hiển thị, và hai đầu dải phải được CHỪA RA.

    Mốc lấy thẳng từ số đo trên iPhone (số giữ ngay dưới, @ +100):
        vào 0,275 → +0,103 (đỉnh nâng) · vào 0,527 → −0,002 (điểm xoay) · 0,773 → −0,139 (đỉnh kéo)
    Sai số cho phép 0,03 mức hiển thị — rộng hơn sai lệch khớp thật (0,013 sau đợt khớp lần hai)
    đủ để không biến bài kiểm thành bản chụp của một lần hiệu chỉnh.
    """
    for u, want in ((0.076, +0.035), (0.275, +0.103), (0.527, -0.002),
                    (0.773, -0.139), (0.955, -0.057)):
        got = _bril_flat(u, 100.0) - u
        assert abs(got - want) <= 0.030, (
            f"vào {u}: Apple đổi {want:+.3f} mức hiển thị, ta đổi {got:+.3f} — lệch "
            f"{abs(got-want):.3f}, quá 0,030")

    # HAI ĐẦU DẢI PHẢI ĐƯỢC CHỪA RA — đây là chỗ Brilliance KHÁC hẳn Highlights/Shadows, vốn
    # càng ra biên càng ăn mạnh (mặt nạ của chúng là bậc bão hoà, của cái này là CHUÔNG). Mất
    # tính chất này là đen sâu bợt như phủ sương và trắng sát cháy bị bết.
    #
    # Ngưỡng đặt theo TỈ LỆ với đỉnh chứ không phải một con số tuyệt đối: hai mốc 0,010 và 0,995
    # nằm NGOÀI bảng đo của Apple (bảng dừng ở 0,076 và 0,955) nên mọi con số tuyệt đối ở đây đều
    # là ngoại suy, còn phát biểu "ra biên thì nhẹ hơn đỉnh" thì đúng ngay trong bảng.
    peak_lo = abs(_bril_flat(0.275, 100.0) - 0.275)
    peak_hi = abs(_bril_flat(0.773, 100.0) - 0.773)
    assert abs(_bril_flat(0.010, 100.0) - 0.010) < 0.35 * peak_lo
    assert abs(_bril_flat(0.995, 100.0) - 0.995) < 0.35 * peak_hi


def test_brilliance_reads_the_surround():
    """
    **CỔNG ĐẠT/TRƯỢT SỐ MỘT.** Cùng một độ sáng vào, đổi NỀN xung quanh thì đầu ra phải khác.

    Số đo Apple @ +100, mức vào 0,66: nền tối 0,651 · nền trung 0,615 · nền sáng 0,511 — biên độ
    0,140, LỚN HƠN cả hiệu ứng toàn ảnh 0,053 ở cùng mức. Một bản cài kiểu đường cong toàn ảnh
    cho biên độ ĐÚNG 0 và vẫn qua được mọi phép kiểm hình dạng ở trên.

    Ngưỡng đặt ở "biên độ cục bộ ≥ hiệu ứng toàn ảnh": đó là phát biểu định tính không phụ thuộc
    hiệu chỉnh, và nó đúng là điều Apple đo được. Bản cài hiện tại đo được 0,122 so với 0,085.
    """
    n, p = 1024, 30                     # ô 6% cạnh dài, nằm trong bán kính nền 8%
    u = 0.66
    lin_u = float(color.core.linear(np.full((1, 1, 3), np.float32(u)))[0, 0, 0])
    outs = []
    for bg in (0.20, 0.80):
        lin_bg = float(color.core.linear(np.full((1, 1, 3), np.float32(bg)))[0, 0, 0])
        img = np.full((n, n, 3), np.float32(lin_bg), dtype=np.float32)
        img[n // 2 - p:n // 2 + p, n // 2 - p:n // 2 + p] = lin_u
        y = float(color.luminance(color.brilliance(img, 100.0, _T()))[n // 2, n // 2])
        outs.append(float(color.core.gamma(np.full((1, 1, 3), np.float32(min(y, 1.0))))[0, 0, 0]))

    span = abs(outs[0] - outs[1])
    globally = abs(_bril_flat(u, 100.0) - u)
    assert span >= globally, (
        f"biên độ CỤC BỘ {span:.3f} không lớn hơn hiệu ứng TOÀN ẢNH {globally:.3f} — thanh này "
        f"đã thoái hoá thành một đường cong toàn ảnh, tức bản sao của Highlights/Shadows")
    # Chiều: xung quanh càng SÁNG thì pixel càng bị KÉO XUỐNG (đo trên iPhone).
    assert outs[1] < outs[0], "nền sáng phải cho đầu ra THẤP HƠN nền tối"


def test_brilliance_radius_follows_image_size():
    """
    Bán kính phải theo % CẠNH DÀI, không theo pixel — nếu không, ảnh xuất khác ảnh vừa duyệt.

    Đo bằng cách chạy cùng NỘI DUNG ở hai khổ rồi thu về cùng khổ so. Dùng pixel cứng thì hiệu
    ứng cục bộ ở khổ lớn co lại còn một phần tư và hai ảnh lệch hẳn.
    """
    import cv2

    n, p = 512, 32
    lin_u = float(color.core.linear(np.full((1, 1, 3), np.float32(0.66)))[0, 0, 0])
    lin_bg = float(color.core.linear(np.full((1, 1, 3), np.float32(0.80)))[0, 0, 0])
    base = np.full((n, n, 3), np.float32(lin_bg), dtype=np.float32)
    base[n // 2 - p:n // 2 + p, n // 2 - p:n // 2 + p] = lin_u

    a = color.brilliance(base, 100.0, _T())
    big = cv2.resize(base, (n * 2, n * 2), interpolation=cv2.INTER_NEAREST)
    b = cv2.resize(color.brilliance(big, 100.0, _T()), (n, n), interpolation=cv2.INTER_AREA)
    d = float(np.abs(a - b).max()) * 255.0
    assert d <= 2.0, f"cùng nội dung ở hai khổ lệch {d:.2f}/255 — bán kính KHÔNG theo tỉ lệ ảnh"


def test_brilliance_never_inverts_tone():
    """
    Nêm bậc thang và dốc có vân: THỨ TỰ ĐỘ SÁNG PHẢI GIỮ NGUYÊN.

    Đây là án lệ của chính file `color.py` (xem `_log_gain`): một mặt nạ định nghĩa trên log mà
    phép chỉnh làm trên tuyến tính thì tồn tại dải mà ảnh SÁNG HƠN ánh xạ thành TỐI HƠN. Ở đây
    phép chỉnh làm ngay trong log nên đạo hàm bị chặn, và `_bril_guard` đo `min(1+gain')` trên
    lưới 4097 điểm rồi hạ biên độ nếu cần.
    """
    mid = color.MID_GRAY
    for amount in (100.0, 60.0, -60.0, -100.0):
        wedge = np.zeros((64, 1600, 3), dtype=np.float32)
        for i in range(16):
            wedge[:, i * 100:(i + 1) * 100] = mid * 2.0 ** (-7.0 + 9.0 * i / 15.0)
        lv = color.luminance(color.brilliance(wedge, amount, _T()))[32, ::100]
        assert all(lv[i] < lv[i + 1] for i in range(15)), (
            f"brilliance={amount}: nêm 16 bậc bị ĐẢO TÔNG — {list(np.round(lv, 5))}")

        s = np.repeat(np.linspace(-11.0, 2.5, 1200, dtype=np.float32)[None, :], 32, 0)
        s = s + 0.12 * np.sin(2 * np.pi * np.arange(1200, dtype=np.float32) / 9.0)[None, :]
        ramp = np.repeat((mid * np.exp2(s))[:, :, None], 3, axis=2)
        li = color.luminance(ramp)
        lo = color.luminance(color.brilliance(ramp, amount, _T()))
        need = li[:, 48:] > li[:, :-48] * 1.02
        bad = int((need & (lo[:, 48:] <= lo[:, :-48])).sum())
        assert bad == 0, f"brilliance={amount}: {bad} cặp pixel bị đảo tông trên dốc có vân"


def test_brilliance_chroma_law_is_one_sided():
    """
    Luật màu BẤT ĐỐI XỨNG: chỗ bị KÉO TỐI thì bung sắc độ, chỗ được NÂNG thì KHÔNG.

    Tăng đều hai chiều là ca tệ nhất cho app chân dung — vùng tối vừa được nâng chính là tóc và
    bóng, và bung màu ở đó là lôi thẳng nhiễu màu cảm biến lên. So với ảnh giả định "chỉ đổi độ
    sáng, giữ nguyên tỉ lệ màu", đúng cách Apple đo.
    """
    from retouch import core as _core

    hue = np.array([0.72, 0.30, 0.62], np.float32)          # BGR tím
    got = {}
    for tag, u in (("nâng", 0.30), ("kéo", 0.78)):
        lin = float(_core.linear(np.full((1, 1, 3), np.float32(u)))[0, 0, 0])
        img = np.tile((hue / float(np.dot(hue[::-1], (0.2126, 0.7152, 0.0722))) * lin)
                      .astype(np.float32), (256, 256, 1))
        out = color.brilliance(img, 100.0, _T())
        y0, y1 = color.luminance(img), color.luminance(out)
        ref = img * (y1 / np.maximum(y0, 1e-9))[..., None]
        la = _core.to_lab(_core.gamma(np.clip(out, 0, 1)))
        lb = _core.to_lab(_core.gamma(np.clip(ref, 0, 1)))
        got[tag] = (float(np.hypot(la[128, 128, 1], la[128, 128, 2])
                          / max(float(np.hypot(lb[128, 128, 1], lb[128, 128, 2])), 1e-6)),
                    float(y1[128, 128] / max(float(y0[128, 128]), 1e-9)))

    assert got["nâng"][1] > 1.0 and got["kéo"][1] < 1.0, "ảnh thử không rơi vào hai chế độ cần đo"
    assert abs(got["nâng"][0] - 1.0) <= 0.05, (
        f"chỗ ĐƯỢC NÂNG bị đổi sắc độ ×{got['nâng'][0]:.2f} — Apple đo 0,96–0,99, tức không đụng")
    # Ngưỡng 1,12 chứ không phải con số Apple đo (×1,7…2,8): xem ghi chú "KHÔNG ĐUỔI TỚI" trong
    # `color.brilliance`. Ở đây chỉ cần chứng minh luật MỘT CHIỀU còn nguyên, tức vế kéo có bù
    # thật và vế nâng thì không — chứ không khoá bộ kiểm vào một lần hiệu chỉnh.
    assert got["kéo"][0] >= 1.12, (
        f"chỗ BỊ KÉO TỐI chỉ giữ được sắc độ ×{got['kéo'][0]:.2f} — mảng sáng sẽ ra xám đục")


def test_brilliance_does_not_amplify_shadow_noise():
    """
    CA TÓC. Vùng tối sâu được nâng thì hạt nhiễu KHÔNG được nở ra theo.

    Hệ số nhân ở đây là hàm của (S, S_nền) chứ không đụng vào phần dư `S − S_nền`, nên biên độ
    nhiễu tính theo KHẨU đi qua gần như nguyên vẹn — chỉ đổi vì mặt nạ chuông có độ dốc, và độ
    dốc đó đã bị `_bril_guard` chặn. Trần 1,25× là mốc "không nhìn thấy hạt to lên".
    """
    rng = np.random.default_rng(3)
    for l0 in (0.004, 0.012):
        s = np.log2(l0) + rng.normal(0, 0.10, (384, 384)).astype(np.float32)
        img = np.repeat(np.exp2(s)[:, :, None], 3, axis=2)
        out = np.log2(np.maximum(color.luminance(color.brilliance(img, 100.0, _T())), 1e-9))
        ratio = float(out.std() / s.std())
        assert ratio <= 1.25, (
            f"nền {l0}: nhiễu nở ×{ratio:.3f} khi nâng vùng tối — đúng ca tóc/bóng cằm")


def main() -> int:
    fns = [(k, v) for k, v in sorted(globals().items())
           if k.startswith("test_") and callable(v)]
    bad = 0
    for name, fn in fns:
        try:
            fn()
            print(f"  ĐẠT   {name}")
        except AssertionError as e:                                   # noqa: PERF203
            bad += 1
            print(f"  HỎNG  {name}\n        {e}")
    print("=" * 78)
    print(f"{len(fns) - bad}/{len(fns)} ĐẠT" if bad else f"ĐẠT HẾT {len(fns)} mục")
    return 1 if bad else 0


if __name__ == "__main__":
    raise SystemExit(main())
