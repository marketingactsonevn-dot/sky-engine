"""
Bộ kiểm phần TÁCH & ĐỔI NỀN của tab Phông nền.

=================================================================================================
VÌ SAO PHẢI ĐO TỪNG THANH BẰNG ĐẠI LƯỢNG RIÊNG CỦA NÓ
=================================================================================================
Đo `max|Δ|` trên cả năm cấu hình đổi nền cho ra ĐÚNG một con số: 229.5/255. Nó chỉ nói lên rằng
có ít nhất một pixel bị thay hẳn màu — điều luôn đúng khi đã đổi nền, bất kể ba thanh tinh biên
có được nối dây hay không.

Nên mỗi thanh ở đây được đo bằng thứ nó THỰC SỰ làm:

    edge_shift     DIỆN TÍCH alpha đổi, độ dốc biên gần như giữ nguyên
    edge_feather   diện tích KHÔNG đổi, độ dốc biên giảm
    spill          chỉ đổi trong dải trộn, ĐÚNG BẰNG KHÔNG trong lòng chủ thể

=================================================================================================
CA ĐỐI CHỨNG THẬT
=================================================================================================
`test_spill_recovers_known_foreground` không so với một ngưỡng ước lượng. Nó DỰNG một ảnh trộn
từ tiền cảnh và phông đã biết trước, rồi bắt phép khử ám màu giải ngược ra đúng tiền cảnh gốc.
Sai số đo được, không phải sai số cho phép.

Chạy:  engine/.venv/bin/python tests/test_background_replace.py
"""
from __future__ import annotations

import sys
import tempfile
from pathlib import Path

import cv2
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from retouch import background                    # noqa: E402
from retouch.params import BackgroundParams       # noqa: E402


def _disc(h: int = 240, w: int = 200, soft: float = 6.0) -> np.ndarray:
    """Alpha chủ thể giả: một hình tròn có biên mềm. Đủ để đo diện tích và độ dốc biên."""
    y, x = np.mgrid[:h, :w].astype(np.float32)
    a = ((y - h * 0.5) ** 2 / (h * 0.30) ** 2 + (x - w * 0.5) ** 2 / (w * 0.30) ** 2 <= 1.0)
    return cv2.GaussianBlur(a.astype(np.float32), (0, 0), soft)


def _slope(a: np.ndarray) -> float:
    """
    Độ dốc LỚN NHẤT trên biên. Càng nhỏ càng mềm.

    LỚN NHẤT chứ không phải trung bình, và đây không phải chuyện khẩu vị. Tổng biến thiên qua
    một biên bằng đúng độ cao của bậc — tức 1 — dù biên rộng một pixel hay ba mươi pixel. Trung
    bình |Sobel| trên cả ảnh vì thế gần như KHÔNG ĐỔI khi làm mềm, và phép đo đó về nguyên tắc
    không thể phát hiện được thứ nó định đo. Bản đầu của bộ kiểm này dùng trung bình và báo
    "làm mềm không có tác dụng" trong khi thanh trượt chạy đúng.
    """
    return float(np.abs(cv2.Sobel(a, cv2.CV_32F, 1, 0, ksize=3)).max())


# =================================================================================================
# Cổng: khi nào mới trả 9 giây cho BiRefNet
# =================================================================================================


def test_replaces_gate():
    """
    `replaces()` là cổng quyết định có chạy model 9 GIÂY hay không. Nó phải chặt.

    Sai theo chiều "quá rộng" ở đây không phải là một lỗi nhỏ: mọi ảnh mở ra đều đứng hình 9
    giây, kể cả khi người dùng chỉ định kéo thanh Exposure.
    """
    assert not background.replaces(None)
    assert not background.replaces(BackgroundParams())
    assert not background.replaces(BackgroundParams(mode="image"))          # thiếu đường dẫn
    assert not background.replaces(BackgroundParams(blur=100.0))            # thanh làm sạch
    assert not background.replaces(BackgroundParams(spill=100.0, edge_shift=-100.0))
    assert background.replaces(BackgroundParams(mode="color"))
    assert background.replaces(BackgroundParams(mode="image", image_path="/x.jpg"))


def test_empty_preset_changes_nothing():
    rng = np.random.default_rng(3)
    img = rng.random((64, 48, 3), dtype=np.float32)
    a = _disc(64, 48)
    assert not background.touched(BackgroundParams())
    out = background.apply(img, BackgroundParams(), subject_alpha=a)
    assert float(np.abs(out - img).max()) == 0.0


def test_no_alpha_means_no_change():
    """
    Không có mặt nạ ⇒ KHÔNG đổi nền.

    Đoán bừa là thay cả bức ảnh bằng một mảng màu phẳng — cách hỏng tệ nhất nghĩ ra được cho một
    thanh trượt. Xảy ra thật khi thiếu file model: `subject.detect` trả `None` một cách hợp lệ.
    """
    img = np.full((32, 32, 3), 0.4, dtype=np.float32)
    p = BackgroundParams(mode="color", color=[0.0, 0.0, 1.0])
    assert float(np.abs(background.replace(img, p, None) - img).max()) == 0.0
    assert float(np.abs(background.apply(img, p, subject_alpha=None, alpha=None) - img).max()) == 0.0


# =================================================================================================
# Ba thanh tinh biên — mỗi thanh một đại lượng
# =================================================================================================


def test_edge_shift_moves_the_edge_both_ways():
    a = _disc()
    area0 = float(a.sum())
    shrink = background.shape_alpha(a, BackgroundParams(edge_shift=-100.0))
    grow = background.shape_alpha(a, BackgroundParams(edge_shift=100.0))
    assert float(shrink.sum()) < area0 * 0.995, "co biên không ăn bớt diện tích"
    assert float(grow.sum()) > area0 * 1.005, "nở biên không thêm diện tích"


def test_feather_softens_without_moving():
    """
    Làm mềm phải GIỮ NGUYÊN vị trí biên. Đây là thứ phân biệt nó với thanh co/nở.

    Nếu làm mềm cũng dời biên thì hai thanh chồng chức năng, và người dùng kéo thanh này lại
    phải đi bù bằng thanh kia — vòng luẩn quẩn không có điểm dừng.
    """
    # Đĩa BIÊN NÉT trên khung lớn. Đĩa mềm sẵn thì làm mềm thêm gần như không đổi độ dốc: hai
    # sigma cộng theo bình phương, nên 6.0 ⊕ 1.4 = 6.17 — chênh 3%, dưới mọi ngưỡng đo được.
    # Đây là giới hạn của phép ĐO, không phải của thanh trượt.
    a = _disc(600, 500, soft=1.5)
    soft = background.shape_alpha(a, BackgroundParams(edge_feather=100.0))
    assert abs(float(soft.sum()) / float(a.sum()) - 1.0) < 0.01, "làm mềm làm dời biên"
    assert _slope(soft) < _slope(a) * 0.95, "làm mềm không hề làm biên mềm hơn"


def test_shape_alpha_does_not_touch_callers_array():
    """`Session` cache alpha và dùng lại cho mọi lần kéo. Sửa tại chỗ là hỏng mọi khung sau."""
    a = _disc()
    ref = a.copy()
    background.shape_alpha(a, BackgroundParams(edge_shift=-100.0, edge_feather=100.0))
    assert float(np.abs(a - ref).max()) == 0.0


# =================================================================================================
# Khử ám màu
# =================================================================================================


def test_spill_recovers_known_foreground():
    """
    CA ĐỐI CHỨNG: dựng `C = α·F + (1−α)·B` với `F` và `B` biết trước, rồi đòi lại `F`.

    Phông LỤC gắt trên tiền cảnh da người — trường hợp tệ nhất và cũng là trường hợp thật, vì
    phông xanh lá làm tóc ám lục ở rìa và ghép lên nền mới là thấy ngay một quầng lục quanh đầu.

    Phép so là với chính `F` đã dựng ra, nên đây là SAI SỐ ĐO ĐƯỢC chứ không phải một ngưỡng
    tự đặt cho dễ qua.
    """
    h, w = 200, 200
    F = np.zeros((h, w, 3), dtype=np.float32)
    F[..., :] = (0.42, 0.55, 0.78)                       # BGR — tông da
    B = np.zeros((h, w, 3), dtype=np.float32)
    B[..., 1] = 0.85                                     # phông lục gắt
    a = _disc(h, w, soft=10.0)
    C = F * a[..., None] + B * (1.0 - a[..., None])

    out = background.suppress_spill(C, a, 100.0)
    band = (a > 0.35) & (a < 0.85)
    before = float(np.abs(C - F)[band].mean())
    after = float(np.abs(out - F)[band].mean())
    assert after < before * 0.55, f"khử ám màu chỉ giảm sai lệch {before:.4f} → {after:.4f}"


def test_spill_leaves_the_core_untouched():
    """
    Trong lòng chủ thể α = 1, không có gì bị trộn vào, nên KHÔNG được đổi một chút nào.

    Đo trên ảnh thật: 0.00/255. Đây là chốt bắt lỗi khi ai đó biến phép khử ám màu thành một
    phép chỉnh màu toàn cục — thứ sẽ làm đổi màu da giữa mặt.
    """
    rng = np.random.default_rng(5)
    img = rng.random((160, 160, 3), dtype=np.float32)
    a = _disc(160, 160, soft=8.0)
    # Kernel Gauss float32 cộng lại ra 0.99999994, nên `a >= 1.0` là tập RỖNG và phép kiểm tự
    # bỏ qua chính thứ nó định kiểm. Ép lõi về đúng 1.0 để mệnh đề có nghĩa.
    a[a > 0.9999] = 1.0
    out = background.suppress_spill(img, a, 100.0)
    # ĐÚNG BẰNG KHÔNG tại α = 1, và đó là tính chất của phép toán chứ không phải của một hệ số
    # chặn: `(C − 0·B)/1 = C`. Sát dưới 1 thì đổi một chút là ĐÚNG — pixel có α = 0.99 thật sự
    # chứa 1% phông, và gỡ đúng 1% đó là việc của hàm này.
    core = a >= 1.0
    assert core.sum() > 100
    assert float(np.abs(out - img)[core].max()) < 1e-7, "đã đụng vào lòng chủ thể"
    near = a > 0.99
    assert float(np.abs(out - img)[near].max()) < 4.0 / 255.0, "rò quá mạnh ra sát lõi"


def test_spill_zero_is_identity():
    rng = np.random.default_rng(9)
    img = rng.random((48, 48, 3), dtype=np.float32)
    a = _disc(48, 48)
    assert float(np.abs(background.suppress_spill(img, a, 0.0) - img).max()) == 0.0


# =================================================================================================
# Tấm nền mới
# =================================================================================================


def test_colour_plate_is_exact():
    p = BackgroundParams(mode="color", color=[0.2, 0.4, 0.6])
    plate = background._plate(p, (12, 9))
    assert plate.shape == (12, 9, 3)
    assert np.allclose(plate[0, 0], (0.2, 0.4, 0.6))


def test_composite_uses_the_plate_where_alpha_is_zero():
    img = np.full((80, 80, 3), 0.9, dtype=np.float32)
    a = _disc(80, 80, soft=2.0)
    p = BackgroundParams(mode="color", color=[0.0, 0.0, 0.0])
    out = background.replace(img, p, a)
    assert float(out[a == 0.0].max()) < 1e-6, "vùng nền không nhận màu nền mới"
    # Ở α = 0.999 thì 0.1% pixel VẪN LÀ nền, nên `img·α + nền·(1−α)` lệch khỏi `img` đúng 0.1%.
    # Đó là phép ghép đúng, không phải rò rỉ — ngưỡng phải tính theo `1−α`, không phải theo 0.
    assert float(np.abs(out - img)[a > 0.999].max()) < 1.5e-3, "vùng chủ thể bị đổi"


def test_image_plate_fit_modes():
    """Ba kiểu khớp phải cho ba kết quả KHÁC NHAU, và đều đúng khổ yêu cầu."""
    with tempfile.TemporaryDirectory() as d:
        f = Path(d) / "bg.png"
        src = np.zeros((40, 120, 3), dtype=np.uint8)       # rất ngang, để ba kiểu tách rõ
        src[:, :60] = (255, 0, 0)
        cv2.imwrite(str(f), src)
        outs = {}
        for fit in ("cover", "contain", "stretch"):
            background._PLATE_CACHE.clear()
            plate = background._plate(BackgroundParams(mode="image", image_path=str(f), fit=fit),
                                      (100, 100))
            assert plate is not None and plate.shape == (100, 100, 3), fit
            outs[fit] = plate
        assert float(np.abs(outs["cover"] - outs["contain"]).max()) > 0.1
        assert float(np.abs(outs["cover"] - outs["stretch"]).max()) > 0.1
        # `contain` chừa lề, nên nó PHẢI có pixel đen mà `stretch` không có.
        assert float(outs["contain"].min()) < 1e-6


# =================================================================================================
# NỀN CHUYỂN SẮC
# =================================================================================================
#
# VÌ SAO KHÔNG CÓ MỘT PHÉP `max|Δ|` NÀO Ở MỤC NÀY
# Bài học đắt nhất của phiên trước: bốn bánh xe Color Grading đều cho đúng 56.10/255 dù chúng đụng
# bốn vùng tông khác nhau, nên một bản cài sai dùng chung một mặt nạ cho cả bốn vẫn qua được. Dốc
# chuyển sắc có ĐÚNG cái bẫy đó và còn tệ hơn: `gradient_angle` 0 và 90 cho CÙNG `max|Δ|`, cùng
# giá trị nhỏ nhất, cùng giá trị lớn nhất, cùng trung bình, cùng phương sai — chúng là hai hoán vị
# của cùng một tập giá trị. Một bản cài bỏ quên góc (luôn dựng dốc dọc) qua sạch mọi thống kê một
# biến. Thứ duy nhất phân biệt được chúng là TRỤC, nên ở đây phép đo là hai hồ sơ chiếu:
#
#     hồ sơ hàng = trung bình theo NGANG   →  biến thiên của dốc theo trục dọc
#     hồ sơ cột  = trung bình theo DỌC     →  biến thiên của dốc theo trục ngang
#
# Trung bình cũng đồng thời là bộ lọc khử dither, và không có nó thì phép kiểm không chạy nổi:
# dither cố tình xô mỗi pixel ±1 LSB = ±3.9e-3, trong khi một BƯỚC HÀNG của dốc chỉ là 5.0e-3
# (khung 200 hàng) hay 2.5e-3 (khung 400 hàng). Sai phân từng pixel vì thế đổi dấu liên tục và
# "đơn điệu" là mệnh đề sai với chính tấm nền ĐÚNG. Trung bình theo trục kia kéo nhiễu xuống cỡ
# 1e-4, tức nhỏ hơn 30 lần một bước hàng, và lúc đó mệnh đề mới có nghĩa.


def _grad(**kw) -> BackgroundParams:
    """Preset chuyển sắc TRẮNG → ĐEN, để hồ sơ chiếu trải trọn [0,1] và mọi ngưỡng đọc thẳng ra."""
    kw.setdefault("gradient_from", [1.0, 1.0, 1.0])
    kw.setdefault("gradient_to", [0.0, 0.0, 0.0])
    return BackgroundParams(mode="gradient", **kw)


def _profiles(p: BackgroundParams, h: int, w: int):
    """(hồ sơ theo hàng, hồ sơ theo cột) của kênh lục. Xoá cache trước: khoá đầy nên phải xoá."""
    background._PLATE_CACHE.clear()
    plate = background._plate(p, (h, w))
    assert plate is not None and plate.shape == (h, w, 3), "không dựng được tấm nền chuyển sắc"
    g = plate[..., 1]
    return g.mean(axis=1), g.mean(axis=0)


def test_gradient_opens_the_replace_gate():
    """
    Bỏ sót `gradient` ở `replaces()` là cách hỏng IM LẶNG: `_plate` dựng đúng tấm nền, `apply()`
    không bao giờ hỏi tới. Không log, không lỗi — thanh trượt chỉ đơn giản là không làm gì.

    Khác `image`, chế độ này không phụ thuộc file nào trên đĩa nên cổng mở VÔ ĐIỀU KIỆN.
    """
    assert background.replaces(BackgroundParams(mode="gradient"))
    assert background.replaces(BackgroundParams(mode="gradient", gradient_kind="radial"))
    assert background.touched(BackgroundParams(mode="gradient"))
    # Và cổng vẫn phải CHẶT: mặc định là `keep`, không ai phải trả 9 giây cho một tấm ảnh mà họ
    # chỉ định làm phẳng nếp phông.
    assert not background.replaces(BackgroundParams())
    assert not background.replaces(BackgroundParams(gradient_scale=10.0, gradient_angle=45.0))


def test_linear_90_ramps_down_the_frame_and_only_down():
    """
    θ = 90 nghĩa là TỪ TRÊN XUỐNG: đơn điệu theo trục dọc, gần như hằng theo trục ngang.

    "Gần như hằng" chứ không phải "hằng": dither còn sót lại sau khi trung bình 200 hàng, và ngưỡng
    phải chừa chỗ cho nó. 0.01 là gấp 14 lần mức nhiễu đo được (6.95e-4 = 0.18 LSB) và vẫn nhỏ hơn
    100 lần biên độ dốc (0.9987), nên nó phân xử được cả hai chiều mà không cần biết con số chính
    xác nào — có một khoảng trống hai bậc độ lớn ở giữa để ngưỡng rơi vào.
    """
    rows, cols = _profiles(_grad(gradient_angle=90.0), 200, 256)
    step = np.diff(rows)
    assert float(step.max()) < 0.0, f"dốc dọc không đơn điệu, bước dương lớn nhất {step.max():+.5f}"
    assert float(rows[0] - rows[-1]) > 0.9, "dốc dọc không trải hết khung ở scale = 100"
    assert float(cols.max() - cols.min()) < 0.01, "dốc rò sang trục ngang"


def test_gradient_angle_turns_the_axis_not_just_the_values():
    """
    0° và 90° phải đổi TRỤC của dốc.

    Đây là phép kiểm mà mọi thống kê một biến bỏ lọt: hai tấm nền này có cùng tập giá trị, chỉ
    khác cách xếp. Nên phép đo là hai hồ sơ chiếu, và mệnh đề là chúng HOÁN ĐỔI vai trò cho nhau.
    """
    v90, h90 = _profiles(_grad(gradient_angle=90.0), 200, 256)
    v0, h0 = _profiles(_grad(gradient_angle=0.0), 200, 256)
    span = lambda a: float(a.max() - a.min())            # noqa: E731
    assert span(v90) > 0.9 and span(h90) < 0.01, "θ = 90 không cho dốc DỌC"
    assert span(h0) > 0.9 and span(v0) < 0.01, "θ = 0 không cho dốc NGANG"


def test_radial_is_nearest_to_from_at_its_centre():
    """
    Toả tròn: `t = 0` tại tâm, nên giá trị ở đó GẦN `gradient_from` nhất trong cả khung.

    Đo bằng argmin của |Δ| tới `gradient_from`, trên tấm nền ĐÃ làm mượt bằng hộp 9×9. Làm mượt
    TRƯỚC rồi mới lấy |Δ| — làm ngược lại thì quanh tâm |Δ| ≈ |dither| chứ không ≈ 0, và argmin do
    một hạt nhiễu quyết định chứ không do hình học. Sau khi làm mượt, nhiễu còn 0.047 LSB trong
    khi mặt nón lên 0.0067 mỗi pixel (= 1.71 LSB), tức chênh 36 lần chỉ sau MỘT pixel. Đo được:
    argmin rơi vào (90, 153), tâm yêu cầu là (89.7, 153.3).

    "GẦN `from` NHẤT" ĐO TRÊN TẤM NỀN THÔ, KHÔNG TRÊN TẤM ĐÃ LÀM MƯỢT — hai việc khác nhau và bản
    đầu của phép kiểm này gộp chúng làm một rồi đỏ. Hộp 9×9 quanh đỉnh nón lấy trung bình các pixel
    cách tâm tới 5.7 px, nên nó tự đẩy |Δ| ở tâm lên 0.0231 (5.9 LSB) — đó là tính chất của PHÉP
    LÀM MƯỢT, không phải của tấm nền. Trên tấm thô thì `t = 0` tại tâm và |Δ| chỉ còn đúng phần
    dither bị kẹp, dưới 1 LSB. Làm mượt để tìm CHỖ, đọc giá trị ở tấm thô để biết GẦN BAO NHIÊU.
    """
    h, w, cx, cy = 220, 300, 0.30, 0.70
    background._PLATE_CACHE.clear()
    g = background._plate(_grad(gradient_kind="radial", gradient_center=[cx, cy]), (h, w))[..., 1]
    dist = np.abs(cv2.blur(g, (9, 9)) - 1.0)             # 1.0 = `gradient_from`
    iy, ix = np.unravel_index(int(np.argmin(dist)), dist.shape)
    assert abs(ix - cx * (w - 1)) <= 2 and abs(iy - cy * (h - 1)) <= 2, \
        f"chỗ gần `from` nhất là ({ix}, {iy}), tâm yêu cầu là ({cx * (w - 1):.0f}, {cy * (h - 1):.0f})"
    # Và nó phải gần THẬT, không chỉ gần hơn hàng xóm: tại tâm dưới 1 LSB, còn ở góc xa nhất thì
    # đã đi gần trọn quãng đường tới `gradient_to` (đo: 0.9992).
    assert float(np.abs(g[iy, ix] - 1.0)) < 1.5 / 255.0, "tâm không nằm ngay tại `gradient_from`"
    assert float(np.abs(g[0, w - 1] - 1.0)) > 0.5, "góc xa không rời khỏi `gradient_from`"


def test_gradient_scale_changes_the_slope():
    """
    `gradient_scale` đổi ĐỘ DỐC, và phép đo phải tránh đúng cái bẫy của chính nó.

    Độ dốc TRUNG BÌNH trên cả khung KHÔNG đo được thanh này, và đây là chuyện toán học chứ không
    phải chuyện ngưỡng: với scale ≤ 100 dốc bão hoà hai đầu, phần chưa bão hoà rộng đúng 1/m, nên
    tích (độ dốc m) × (bề rộng 1/m) là HẰNG SỐ. Đo trên khung 400×256, |∇t| trung bình toàn khung:

        scale     10        25        50       100       200
        |∇t|    0.5112    0.5091    0.5059    0.4994    0.2500

    Bốn giá trị đầu trải qua một dải scale 10 LẦN mà chênh nhau 2%. Bản đầu của phép kiểm này dùng
    trung bình toàn khung và báo "thanh scale không có tác dụng" trong khi nó chạy đúng — chỉ trên
    200 mới thấy khác, và đúng vì đó là giá trị duy nhất trong bảng không bão hoà.

    Nên đo ở DẢI GIỮA (40%–60% chiều cao), nơi không giá trị scale nào trong dải kiểm bão hoà tới.
    Đo được: 5.014e-3 · 2.508e-3 · 1.254e-3 cho scale 50 · 100 · 200, tức tỉ số 1.999 và 0.500 —
    độ dốc tỉ lệ nghịch với scale, đúng như định nghĩa của thanh này.
    """
    h, w = 400, 256

    def slope(scale: float) -> float:
        rows, _ = _profiles(_grad(gradient_angle=90.0, gradient_scale=scale), h, w)
        i0, i1 = int(h * 0.40), int(h * 0.60)
        return abs(float(rows[i0] - rows[i1])) / (i1 - i0)

    s50, s100, s200 = slope(50.0), slope(100.0), slope(200.0)
    assert s50 > s100 * 1.8, f"scale nhỏ không làm dốc gắt hơn: {s50:.2e} vs {s100:.2e}"
    assert s200 < s100 * 0.6, f"scale lớn không làm dốc thoải hơn: {s200:.2e} vs {s100:.2e}"


def test_dither_multiplies_the_distinguishable_steps():
    """
    Dither phải làm TĂNG HẲN số bậc phân biệt được trên một dốc dài — và "phân biệt được" là chỗ
    phép đo này dễ sai nhất.

    ĐẾM SỐ GIÁ TRỊ u8 KHÁC NHAU LÀ PHÉP ĐO SAI. Một dốc 0.50 → 0.42 đi qua 22 mức 8-bit dù có
    dither hay không: dither chỉ xô từng pixel ±1 LSB, nó KHÔNG tạo thêm mức nào. Đo thật: 22 giá
    trị u8 khi không dither, 23 khi có (hai cái thừa là hai đầu bị nhiễu đẩy ra ngoài) — chênh 4%,
    và phép kiểm sẽ kết luận dither vô dụng trong khi nó đang làm đúng việc của nó. Tệ hơn nữa:
    đếm mức của HỒ SƠ đã trung bình nhưng ở độ phân giải 1 LSB cho 22 so với 21, tức dither trông
    còn XẤU HƠN. Phép đo sai không chỉ mù, nó chỉ ngược hướng.

    Việc của dither là đánh đổi ĐỘ PHÂN GIẢI KHÔNG GIAN lấy ĐỘ PHÂN GIẢI BIÊN ĐỘ: mắt (và bất kỳ
    phép trung bình cục bộ nào) khôi phục lại được các mức DƯỚI một LSB. Nên phép đo phải nhìn
    được dưới một LSB: mã hoá 8-bit đúng cách `core.to_u8` làm tròn, trung bình theo trục vuông góc
    với dốc, rồi đếm số mức phân biệt được ở độ phân giải 1/8 LSB. Không dither thì trung bình của
    các hàng GIỐNG HỆT nhau vẫn là cái cầu thang 22 bậc cũ; có dither thì nó bám theo dốc thật gần
    như liên tục. Đo được: 22 so với 164, tức 7.45 lần. Ở 1/4 LSB là 22 so với 83 (3.77 lần) —
    cùng một kết luận, nên ngưỡng 4× dưới đây không phụ thuộc vào việc chọn đúng độ phân giải nào.

    Bản không-dither dựng bằng cách thay `_dither` bằng hàm trả 0 — đi qua ĐÚNG đường chạy thật,
    chứ không so với một dốc lý tưởng tính riêng trong bài kiểm.
    """
    h, w = 64, 1024
    p = _grad(gradient_angle=0.0, gradient_from=[0.50] * 3, gradient_to=[0.42] * 3)

    def levels(with_dither: bool) -> int:
        background._PLATE_CACHE.clear()
        keep = background._dither
        if not with_dither:
            background._dither = lambda shape, step: np.zeros(shape[:2], dtype=np.float32)
        try:
            plate = background._plate(p, (h, w))
        finally:
            background._dither = keep
        # Cùng phép làm tròn với `core.to_u8`: floor(x·255 + 0.5).
        u8 = np.floor(np.clip(plate[..., 1], 0.0, 1.0) * 255.0 + 0.5)
        return int(np.unique(np.rint(u8.mean(axis=0) * 8.0)).size)

    plain, dithered = levels(False), levels(True)
    assert dithered > plain * 4, f"dither không tăng số bậc phân biệt được: {plain} → {dithered}"


def test_plate_cache_key_covers_every_gradient_field():
    """
    Bộ đệm phải làm CẢ HAI việc, và mỗi mệnh đề một mình đều bị một bản cài sai qua mặt.

      "kéo `spill` trả về đúng object cũ"     — bản không cache bao giờ cũng trượt mệnh đề này…
      "đổi bất kỳ trường nào ra object khác"  — …nhưng lại qua mệnh đề này một cách hoàn hảo.

    Đo bằng ĐỊNH DANH (`is`), không bằng giá trị: hai tấm nền dựng từ cùng tham số bằng nhau tới
    từng bit, nên so giá trị không phân biệt nổi "lấy từ cache" với "dựng lại từ đầu" — mà dựng
    lại chính là thứ cần bắt (537 MB và một vòng lặp 44.8 triệu pixel cho mỗi lần nhích chuột).
    """
    base = dict(gradient_kind="linear", gradient_angle=33.0, gradient_scale=77.0,
                gradient_center=[0.31, 0.62],
                gradient_from=[0.90, 0.80, 0.70], gradient_to=[0.10, 0.20, 0.30])
    background._PLATE_CACHE.clear()
    a = background._plate(BackgroundParams(mode="gradient", **base), (120, 90))
    assert a is not None

    # Ba thanh tinh biên KHÔNG được dựng lại tấm nền — chúng không đụng tới một pixel nào của nó.
    same = background._plate(
        BackgroundParams(mode="gradient", spill=87.0, edge_feather=41.0, edge_shift=-12.0, **base),
        (120, 90))
    assert same is a, "kéo thanh spill/edge làm dựng lại tấm nền"

    for fname, value in (("gradient_kind", "radial"), ("gradient_from", [0.1, 0.1, 0.1]),
                         ("gradient_to", [0.9, 0.9, 0.9]), ("gradient_angle", 34.0),
                         ("gradient_center", [0.32, 0.62]), ("gradient_scale", 78.0)):
        other = background._plate(
            BackgroundParams(mode="gradient", **{**base, fname: value}), (120, 90))
        assert other is not a, f"đổi {fname} vẫn nhận lại tấm nền cũ"
    assert background._plate(BackgroundParams(mode="gradient", **base), (121, 90)) is not a, \
        "đổi khổ vẫn nhận lại tấm nền cũ"

    # `gradient_center` KHÔNG đổi được một pixel nào của dốc thẳng (nó chỉ có nghĩa với toả tròn),
    # nên với nó mệnh đề "khoá đổi" là tất cả những gì kiểm được. Năm trường còn lại thì phải đổi
    # ẢNH nữa — nếu không thì khoá đầy đủ mà hàm dựng bỏ qua tham số, và bộ đệm chỉ đang giấu đi
    # một thanh trượt chết.
    for fname, value in (("gradient_kind", "radial"), ("gradient_from", [0.1, 0.1, 0.1]),
                         ("gradient_to", [0.9, 0.9, 0.9]), ("gradient_angle", 34.0),
                         ("gradient_scale", 160.0)):
        background._PLATE_CACHE.clear()
        ref = background._plate(BackgroundParams(mode="gradient", **base), (120, 90))
        alt = background._plate(
            BackgroundParams(mode="gradient", **{**base, fname: value}), (120, 90))
        assert float(np.abs(alt - ref).max()) > 2.0 / 255.0, f"{fname} không đổi tấm nền"


def test_missing_image_is_silent():
    """Preset đi từ máy này sang máy khác. Ảnh nền thiếu ⇒ không đổi nền, KHÔNG hỏng cả lượt."""
    img = np.full((24, 24, 3), 0.5, dtype=np.float32)
    a = _disc(24, 24)
    p = BackgroundParams(mode="image", image_path="/khong/ton/tai.jpg")
    assert background._plate(p, (24, 24)) is None
    assert float(np.abs(background.replace(img, p, a) - img).max()) == 0.0


# =================================================================================================
# Tràn sáng từ nền mới vào rìa chủ thể
# =================================================================================================


def _composite(a: np.ndarray, subj: float, plate_v: float):
    """Dựng một phép ghép THẬT. Ảnh thử phải là kết quả ghép, không phải chủ thể nhân alpha."""
    h, w = a.shape
    subject = np.full((h, w, 3), subj, dtype=np.float32)
    plate = np.full((h, w, 3), plate_v, dtype=np.float32)
    return subject * a[..., None] + plate * (1.0 - a[..., None]), plate


def test_light_wrap_only_touches_the_inside_of_the_edge():
    """
    Ba vùng, ba yêu cầu khác nhau — và chỉ phép đo theo VÙNG mới phân biệt được chúng.

    Bản đầu của phép kiểm này đưa vào `comp = chủ_thể × α`, tức quên ghép nền vào. Kết quả: lõi
    chủ thể báo đổi 62/255 và nền báo đổi 7.6/255, cả hai đều "sai" — trong khi hàm chạy đúng.
    Ảnh thử phải là một phép GHÉP thật, vì `light_wrap` cộng theo `(1 − comp)` và giá trị đó ở
    vùng nền phụ thuộc hoàn toàn vào việc nền đã được ghép vào hay chưa.
    """
    h, w = 400, 300
    y, x = np.mgrid[:h, :w].astype(np.float32)
    a = cv2.GaussianBlur((((y - h * .5) ** 2 / (h * .3) ** 2
                           + (x - w * .5) ** 2 / (w * .3) ** 2) <= 1.).astype(np.float32), (0, 0), 3)
    comp, plate = _composite(a, 0.30, 0.95)
    out = background.light_wrap(comp, plate, a, 100.0)
    d = np.abs(out - comp).max(2)

    r = h * background.WRAP_RADIUS_LONG
    dist = cv2.distanceTransform((a > 0.995).astype(np.uint8), cv2.DIST_L2, 5)
    assert float(d[dist > 3 * r].max()) < 0.01, "ánh sáng hắt vào tận lõi chủ thể"
    assert float(d[a < 0.005].max()) < 0.01, "bôi sáng lên chính nền mới"
    band = (a > 0.2) & (a < 0.95)
    assert float(d[band].max()) > 0.2, "dải rìa gần như không nhận được gì"
    assert float(out.max()) <= 1.0, f"vượt 1.0: {out.max():.4f} — phải cộng kiểu screen"


def test_light_wrap_follows_the_new_backdrop_brightness():
    """
    Nền TỐI phải cho tràn sáng yếu hơn hẳn nền SÁNG.

    Đây là phép kiểm phân biệt "tràn ÁNH SÁNG" với "làm mềm mép". Một bản cài chỉ làm mờ mép sẽ
    cho cùng một biên độ trên mọi nền — mà ngoài đời, đứng trước một tấm phông đen thì không có
    ánh sáng nào liếm vào tóc cả.
    """
    h, w = 400, 300
    y, x = np.mgrid[:h, :w].astype(np.float32)
    a = cv2.GaussianBlur((((y - h * .5) ** 2 / (h * .3) ** 2
                           + (x - w * .5) ** 2 / (w * .3) ** 2) <= 1.).astype(np.float32), (0, 0), 3)
    band = (a > 0.2) & (a < 0.95)
    got = []
    for plate_v in (0.95, 0.05):
        comp, plate = _composite(a, 0.30, plate_v)
        d = np.abs(background.light_wrap(comp, plate, a, 100.0) - comp).max(2)
        got.append(float(d[band].max()))
    assert got[0] > got[1] * 5.0, f"nền sáng {got[0]:.3f} vs nền tối {got[1]:.3f} — chênh quá ít"


def test_light_wrap_zero_is_identity():
    h, w = 120, 90
    a = np.zeros((h, w), np.float32)
    a[30:90, 20:70] = 1.0
    a = cv2.GaussianBlur(a, (0, 0), 3)
    comp, plate = _composite(a, 0.3, 0.9)
    assert float(np.abs(background.light_wrap(comp, plate, a, 0.0) - comp).max()) == 0.0


# =================================================================================================
# Nền trong suốt · chấm điểm · vị trí ảnh nền
# =================================================================================================


def test_transparent_preview_shows_checker_and_export_does_not():
    """
    Cùng một preset, hai đường: preview ghép CARO, export giữ nguyên ba kênh (alpha ghi ở
    pipeline). Đây là chỗ hiếm hoi preview ĐƯỢC PHÉP khác export, và phép kiểm này ghim ranh
    giới đó: caro lọt vào đường export là nó lọt thẳng vào file PNG của khách.
    """
    h, w = 240, 200
    y, x = np.mgrid[:h, :w].astype(np.float32)
    a = cv2.GaussianBlur((((y - h * .5) ** 2 / (h * .3) ** 2
                           + (x - w * .5) ** 2 / (w * .3) ** 2) <= 1.).astype(np.float32), (0, 0), 3)
    img = np.full((h, w, 3), 0.31, dtype=np.float32)
    p = BackgroundParams(mode="transparent")

    prev = background.apply(img, p, subject_alpha=a, preview=True)
    exact = background.apply(img, p, subject_alpha=a, preview=False)

    bgz = a < 0.01
    assert float(np.abs(prev - img).max(2)[bgz].mean()) > 0.1, "preview không hiện caro"
    vals = np.unique(np.round(prev[..., 0][bgz], 3))
    assert len(vals) >= 2, "caro phải có HAI mức xám, không phải một màu phẳng"
    assert float(np.abs(exact - img).max(2)[bgz].max()) < 1e-6, "đường export bị dính caro"


def test_transparent_checker_only_for_transparent_mode():
    """
    `mode="image"` với file HỎNG phải giữ nguyên ảnh kể cả ở preview — không hiện caro.

    Chốt cho một lỗi suýt ship: nhánh caro ban đầu suy từ `plate is None`, mà `_plate` cũng trả
    `None` khi file ảnh nền đọc không được. Preset trỏ tới file đã xoá sẽ hiện caro như thể
    người dùng chọn None — sai cả về hành vi lẫn về lời hứa của `test_missing_image_is_silent`.
    """
    img = np.full((60, 60, 3), 0.5, dtype=np.float32)
    a = _disc(60, 60)
    p = BackgroundParams(mode="image", image_path="/khong/ton/tai.jpg")
    out = background.apply(img, p, subject_alpha=a, preview=True)
    assert float(np.abs(out - img).max()) == 0.0


def test_spots_remove_a_planted_defect():
    """
    CA ĐỐI CHỨNG: cấy một hạt bụi tối lên phông sáng, chấm đúng chỗ đó, và đòi phông sạch lại.

    Đo bằng giá trị THẤP NHẤT trong vùng bụi (hạt bụi là cực tiểu cục bộ) — trước vá phải tối,
    sau vá phải về gần mức phông. Và mọi pixel NGOÀI vùng vá phải đứng yên tuyệt đối: một công
    cụ chấm điểm mà rò ra ngoài điểm là một công cụ không ai dám dùng.
    """
    h, w = 300, 300
    img = np.full((h, w, 3), 0.9, dtype=np.float32)
    cy, cx = 80, 90
    img[cy - 4:cy + 4, cx - 4:cx + 4] = 0.12

    p = BackgroundParams(spots=[cx / w, cy / h, 0.02])
    assert background.touched(p), "spots một mình phải mở được cổng touched"
    out = background.apply(img, p, alpha=np.ones((h, w), np.float32))

    before = float(img[cy - 10:cy + 10, cx - 10:cx + 10].min())
    after = float(out[cy - 10:cy + 10, cx - 10:cx + 10].min())
    assert before < 0.2 and after > 0.7, f"bụi {before:.2f} → {after:.2f}, chưa sạch"

    far = np.abs(out - img)
    far[cy - 40:cy + 40, cx - 40:cx + 40] = 0
    assert float(far.max()) == 0.0, "vá rò ra ngoài vùng điểm"


def test_spots_respect_the_subject():
    """Điểm chấm đè lên chủ thể (alpha nền = 0) không được ăn vào chủ thể — chấm lệch tay vô hại."""
    h, w = 200, 200
    img = np.full((h, w, 3), 0.9, dtype=np.float32)
    img[90:110, 90:110] = 0.2                      # "chủ thể" tối
    alpha_bg = np.ones((h, w), np.float32)
    alpha_bg[85:115, 85:115] = 0.0                 # nền = 0 quanh chủ thể
    p = BackgroundParams(spots=[0.5, 0.5, 0.03])   # chấm ĐÚNG giữa chủ thể
    out = background.apply(img, p, alpha=alpha_bg)
    assert float(np.abs(out - img)[alpha_bg < 0.5].max()) == 0.0, "vá ăn vào chủ thể"


def test_image_offset_needs_overflow_and_zoom_gives_it():
    """
    `cover` + cùng tỉ lệ + zoom 100: offset bị kẹp về 0 — ĐÚNG thiết kế, vì dịch là lộ khe hở.
    Thêm zoom 150 là có phần thừa, và offset phải dịch thật. Phép kiểm ghim CẢ HAI vế: vế đầu
    mà thả ra là mép khung hở đen; vế sau mà hỏng thì hai thanh Position thành đồ trang trí.
    """
    with tempfile.TemporaryDirectory() as d:
        f = Path(d) / "bg.png"
        grad = np.tile(np.linspace(0, 255, 300, dtype=np.uint8)[None, :, None], (200, 1, 3))
        cv2.imwrite(str(f), grad)

        def plate(**kw):
            background._PLATE_CACHE.clear()
            return background._plate(
                BackgroundParams(mode="image", image_path=str(f), **kw), (200, 300))

        p0 = plate(image_zoom=100.0)
        p1 = plate(image_zoom=100.0, image_offset=[60.0, 0.0])
        assert float(np.abs(p1 - p0).max()) < 1e-6, "offset dịch được ở zoom 100 cùng tỉ lệ — khe hở đen sẽ lộ"

        z0 = plate(image_zoom=150.0)
        z1 = plate(image_zoom=150.0, image_offset=[60.0, 0.0])
        assert float(np.abs(z1 - z0).max()) > 0.1, "zoom 150 rồi mà offset vẫn đứng im"
        # Kẹp còn giữ: không một pixel nào là 'khe hở' — plate dựng từ gradient nên mọi giá trị
        # phải nằm trong dải của gradient, không có mảng 0 mới sinh.
        assert float(z1.min()) >= 0.0 and float(z1.max()) <= 1.0


# Phát hiện của lượt phản biện đối kháng 30/07: `np.clip(NaN) = NaN` nên tham số NaN từ preset
# hỏng (json.loads CHẤP NHẬN literal NaN) đi xuyên mọi cổng kẹp. Vá tại `core.norm`/`core.bipolar`
# (không hữu hạn → 0 = "chưa kéo") cộng chặn riêng tại các cổng so sánh trực tiếp.
def test_nan_edge_knob_does_not_kill_the_tab():
    """
    `edge_shift=NaN` từng làm `shape_alpha` ném, bị `except` của `apply()` nuốt, và CẢ TAB tắt
    câm — đổi nền biến mất, maxΔ = 0.0, không một dòng log. Đúng kiểu "hỏng câm" tệ nhất.
    """
    img = np.full((40, 40, 3), 0.5, dtype=np.float32)
    a = _disc(40, 40)
    p = BackgroundParams(mode="color", color=[0.0, 0.0, 1.0],
                         edge_shift=float("nan"), edge_feather=float("nan"),
                         light_wrap=float("nan"))
    out = background.apply(img, p, subject_alpha=a)
    assert np.isfinite(out).all()
    assert float(np.abs(out - img).max()) > 0.1, "tab nền bị NaN giết câm"


def test_light_wrap_never_darkens_headroom():
    """Pixel headroom > 1.0: `1 − comp` âm từng biến tràn sáng thành HÚT sáng (đo tụt 0.19)."""
    h, w = 100, 100
    a = _disc(h, w)
    comp = np.full((h, w, 3), 1.2, dtype=np.float32)
    plate = np.full((h, w, 3), 0.95, dtype=np.float32)
    out = background.light_wrap(comp, plate, a, 100.0)
    assert float((out - comp).min()) >= 0.0, "light wrap làm TỐI ảnh ở vùng headroom"


def test_spot_punches_the_matte_when_replacing():
    """
    CA NGƯỜI DÙNG KHOANH ĐỎ, đặc tả CHỐT SAU HAI VÒNG PHẢN HỒI: vòng chấm là VÙNG TÌM, không
    phải vùng xoá. Trong vòng, chỉ pixel GIỐNG MÀU PHÔNG CŨ (kể cả bản trong bóng — so Lab với
    L nửa trọng số) mới bị đục khỏi mặt nạ; da/tay trong CÙNG vòng phải đứng yên tuyệt đối.

    Bản đục-mù đầu tiên bị bác nguyên văn: "nó chỉ đang là giống như công cụ eraser, nó xoá
    luôn cả chủ thể". Phép kiểm này dựng đúng ca đó: vệt phông sót TỐI HƠN phông thật (trong
    bóng) nằm giữa vùng da, vòng chấm phủ CẢ HAI.
    """
    h, w = 300, 300
    y, x = np.mgrid[:h, :w].astype(np.float32)
    a = cv2.GaussianBlur((((y - h * .5) ** 2 / (h * .36) ** 2
                           + (x - w * .5) ** 2 / (w * .3) ** 2) <= 1.).astype(np.float32), (0, 0), 4)
    img = np.full((h, w, 3), 0.92, dtype=np.float32)
    img[..., 0] = 0.90
    img[a > 0.5] = (0.35, 0.42, 0.66)
    img[140:152, 180:200] = (0.80, 0.82, 0.83)      # vệt phông trong bóng, mặt nạ giữ nhầm

    spot = BackgroundParams(mode="color", color=[0.1, 0.1, 0.75],
                            spots=[190 / 300, 146 / 300, 0.06])   # vòng TO, phủ cả da
    out = background.apply(img, spot, subject_alpha=a)

    assert float(np.abs(out[146, 190] - np.array([0.1, 0.1, 0.75])).max()) < 0.06,         f"vệt sót chưa được phủ nền mới: {out[146, 190]}"
    assert float(np.abs(out[146, 160] - np.array([0.35, 0.42, 0.66])).max()) < 0.04,         f"DA trong vòng chấm bị ăn mất: {out[146, 160]} — lại thành eraser"


def test_spot_skin_shield_protects_finger_edge():
    """
    LÁ CHẮN DA — phản hồi thật: "khi xử lý các vùng biên chi tiết như ngón tay, thuật toán vẫn
    ăn nhẹ vào phần da".

    Vì sao khớp-màu một mình không đủ: pixel BIÊN của ngón tay là blend da↔phông (alpha mềm),
    phần blend nghiêng về phông có màu rơi vào dải khớp của mốc phông → bị coi là "vệt nền sót"
    và bị đục — đo được ở nhánh không-lá-chắn bên dưới. Lá chắn là nhân chứng ĐỘC LẬP (mặt
    phẳng face+body-skin của segmenter): nơi model nói "đây là người", cọ phải nhẹ tay — mà
    KHÔNG hạ ngưỡng khớp màu, nên vệt thật ngay cạnh ngón vẫn bay.

    Ba khẳng định, đúng thứ tự chuyện kể:
      1. KHÔNG lá chắn: mép ngón mất alpha rõ (chứng minh vấn đề tồn tại, không phải tự khen);
      2. CÓ lá chắn: mép ngón giữ ≥90% lượng alpha lẽ ra bị ăn;
      3. CÓ lá chắn: vệt nền sót (ngoài prior da) vẫn bị đục sạch.
    """
    h, w = 300, 300
    x = np.mgrid[:h, :w][1].astype(np.float32)

    # "Ngón tay": cột dọc x∈[120,180], alpha đúng với mép mềm 8px hai bên.
    a = np.clip(np.minimum((x - 112.0) / 8.0, (188.0 - x) / 8.0), 0.0, 1.0)
    img = np.empty((h, w, 3), np.float32)
    img[:] = (0.88, 0.86, 0.90)                       # phông sáng hơi hồng
    skin_col = np.array([0.45, 0.55, 0.75], np.float32)
    img[:] = img * (1.0 - a[..., None]) + skin_col * a[..., None]   # mép = blend thật

    # Vệt phông sót cạnh ngón: alpha giữ nhầm =1, màu là phông.
    a2 = a.copy()
    a2[:, 196:210] = 1.0

    # Prior da của segmenter: phủ đúng ngón (cả mép mềm), KHÔNG phủ vệt.
    skin = np.clip((x >= 110).astype(np.float32) * (x <= 190).astype(np.float32), 0.0, 1.0)

    # Nét rà đè CẢ mép ngón lẫn vệt.
    spots = []
    for yy in range(120, 181, 12):
        spots += [203 / 300, yy / 300, 0.045]
        spots += [185 / 300, yy / 300, 0.045]

    band = (slice(100, 200), slice(178, 190))         # dải mép ngón
    base_band = float(a2[band].sum())

    bare = background.punch_spots(a2, spots, img=img)
    shielded = background.punch_spots(a2, spots, img=img, skin=skin)

    eaten_bare = base_band - float(bare[band].sum())
    eaten_shield = base_band - float(shielded[band].sum())
    assert eaten_bare > 8.0,         f"ca kiểm không tái hiện được vấn đề: mép ngón chỉ mất {eaten_bare:.1f} alpha khi không có lá chắn"
    assert eaten_shield <= eaten_bare * 0.10 + 1e-6,         f"lá chắn chưa giữ được mép ngón: mất {eaten_shield:.1f} so với {eaten_bare:.1f} khi không chắn"
    assert float(shielded[140:160, 199:207].mean()) < 0.10,         f"vệt nền sót phải vẫn bị đục khi có lá chắn: alpha còn {float(shielded[140:160, 199:207].mean()):.3f}"


def test_spot_without_backdrop_evidence_stays_silent():
    """
    Chấm giữa lòng chủ thể — quanh đó không có pixel nền nào làm mốc so màu — thì KHÔNG đục gì.

    Một công cụ "tìm nền sót" thiếu bằng chứng phải im lặng; lùi về đục mù chính là hành vi
    vừa bị bác. Đo cả hai tầng: alpha không đổi, và ảnh ghép không đổi một pixel.
    """
    h, w = 300, 300
    y, x = np.mgrid[:h, :w].astype(np.float32)
    a = cv2.GaussianBlur((((y - h * .5) ** 2 / (h * .36) ** 2
                           + (x - w * .5) ** 2 / (w * .3) ** 2) <= 1.).astype(np.float32), (0, 0), 4)
    img = np.full((h, w, 3), 0.92, dtype=np.float32)
    img[a > 0.5] = (0.35, 0.42, 0.66)

    assert float(np.abs(background.punch_spots(a, [0.5, 0.5, 0.03], img=img) - a).max()) == 0.0
    base = background.apply(img, BackgroundParams(mode="color", color=[0.1, 0.1, 0.75]),
                            subject_alpha=a)
    spot = background.apply(img, BackgroundParams(mode="color", color=[0.1, 0.1, 0.75],
                                                  spots=[0.5, 0.5, 0.03]),
                            subject_alpha=a)
    assert float(np.abs(spot - base).max()) == 0.0


def test_punch_does_not_touch_callers_alpha():
    """Alpha nằm trong cache của Session — đục phải trả mảng MỚI, không sửa tại chỗ."""
    a = _disc(80, 80)
    ref = a.copy()
    background.punch_spots(a, [0.5, 0.5, 0.03], img=np.full((*a.shape, 3), 0.9, np.float32))
    assert float(np.abs(a - ref).max()) == 0.0


def test_khong_mat_van_doi_nen():
    """
    HỒI QUY 17/08 — ẢNH KHÔNG CÓ MẶT (sản phẩm, phong cảnh) VẪN PHẢI ĐỔI ĐƯỢC NỀN.

    Lỗi gốc: `_stages` có lối tắt `if not faces: return out` viết TRƯỚC ngày background được nối
    vào `_after_portrait` (08/08) — nên toàn bộ nhánh không-mặt bỏ qua bước phông nền: matte dựng
    xong, alpha chuẩn, mà preview đổi đúng 0.00% pixel. Người dùng đọc thành «app không tách được
    vật, chỉ tách được người», trong khi BiRefNet tách vật rất đẹp.

    Test đi qua ĐÚNG cửa bị hỏng (`pipeline.apply` → `_stages` với `faces=[]`), tiêm alpha thẳng
    nên không cần model. Hai phép đo:
      1. mode=color + alpha nửa trái  ⇒ nửa PHẢI (nền) phải đổi ≥ nửa số pixel của nó,
         nửa TRÁI (chủ thể) đổi rất ít;
      2. preset rỗng                  ⇒ trùng bit tuyệt đối (bất biến A-1 không được sứt mẻ).
    """
    from retouch import pipeline
    from retouch.params import RetouchParams

    rng = np.random.default_rng(7)
    bgr = np.clip(rng.random((240, 320, 3)).astype(np.float32) * 0.5 + 0.25, 0, 1)
    alpha = np.zeros((240, 320), dtype=np.float32)
    alpha[:, :160] = 1.0  # «chủ thể» = nửa trái

    p = RetouchParams.from_dict({"background": {"mode": "color", "color": [0.0, 0.0, 1.0]}})
    out = pipeline.apply(bgr.copy(), p, faces=[], subject_alpha=alpha, detect_subject=False)
    delta = np.abs(out - bgr).max(axis=2)
    phai_doi = float((delta[:, 160:] > 0.05).mean())
    trai_doi = float((delta[:, :160] > 0.05).mean())
    assert phai_doi > 0.5, (
        f"nền chỉ đổi {phai_doi:.0%} pixel — lối tắt không-mặt lại nuốt bước background rồi")
    assert trai_doi < 0.2, f"chủ thể bị tô đè {trai_doi:.0%} — alpha bị bỏ qua"

    rong = pipeline.apply(bgr.copy(), RetouchParams(), faces=[], detect_subject=False)
    assert float(np.abs(rong - bgr).max()) == 0.0, "preset rỗng phải trùng bit trên ảnh không mặt"

def test_alpha_chu_the_khong_tinh_lai_moi_khung():
    """
    RT-01 (06/09) — «chỉnh zoom/vị trí ảnh nền bị giật/lag».

    ĐO TRƯỚC KHI ĐOÁN. `cProfile` trên 6 khung `/preview` liên tiếp của đúng cú kéo đó
    (portrait 8192×5464, nền 1264×843, proxy 1600, mặt nạ ĐÃ nóng):

        một khung                        148 ms
        └─ Session.subject_alpha         130 ms   ← 88% của cả khung, chạy lại ở MỌI khung
        └─ background.apply               19 ms
        khổ nháp 600                     122 ms   ← tầng nháp không cứu được: phần đắt không
                                                    nằm ở khổ proxy

    ⇒ 6,4 khung/giây cho một thao tác CĂN CHỈNH BẰNG MẮT. Sau memo: 24 ms ⇒ 41 khung/giây,
    và 12/12 khung của cú kéo TRÙNG BIT với đường không memo (đo trong cùng phiên sửa).

    `subject_alpha()` chỉ đọc bốn thứ BẤT BIẾN trong đời một phiên — mặt nạ thô theo đường dẫn,
    `shape`, `self.bgr`, `faces[0].ipd`. Không một tham số nào của `params` chạm vào nó;
    `image_zoom`/`image_offset` là tham số của TẤM NỀN, áp SAU alpha.

    Bài này đếm số lần `subject.at` thật sự chạy, không đo đồng hồ (bẫy số đo trôi theo tải máy).
    ĐỐI CHỨNG ĐỎ nằm ngay trong bài: đổi `shape` PHẢI làm nó chạy lại — nếu không thì memo đang
    trả nhầm alpha của khổ khác, một cách hỏng tệ hơn hẳn chuyện chậm.
    """
    from retouch import pipeline, subject

    dem = {"n": 0}
    that_at = subject.at
    that_subject_at = pipeline.subject_at
    that_token = pipeline._matte_token

    def dem_at(coarse, shape, guide=None, ipd=None):
        dem["n"] += 1
        return np.zeros((int(shape[0]), int(shape[1])), np.float32)

    class PhienGia:
        """Chỉ đủ trường mà `Session.subject_alpha` đọc — không mở file, không dựng model."""
        path = "/khong-co-that/rt01.jpg"
        faces: list = []
        bgr = np.zeros((8, 8, 3), np.float32)
        _subalpha = None
        subject_alpha = pipeline.Session.subject_alpha

    try:
        subject.at = dem_at
        pipeline.subject_at = lambda path, compute=False: np.zeros((4, 4), np.float32)
        pipeline._matte_token = lambda path: "token-co-dinh"

        s = PhienGia()
        a0 = s.subject_alpha((1067, 1600))
        for _ in range(11):
            s.subject_alpha((1067, 1600))
        assert dem["n"] == 1, (
            f"alpha chủ thể tính lại {dem['n']} lần cho 12 khung cùng khổ — "
            "RT-01 quay lại (130 ms/khung trả cho một kết quả không đổi)")
        assert s.subject_alpha((1067, 1600)) is a0, "memo phải trả ĐÚNG mảng cũ, không phải bản chép"

        # ĐỐI CHỨNG ĐỎ 1 — đổi khổ thì PHẢI tính lại.
        s.subject_alpha((800, 1200))
        assert dem["n"] == 2, "đổi khổ mà memo vẫn trúng ⇒ alpha sai khổ chảy vào bước phông"

        # ĐỐI CHỨNG ĐỎ 2 — mặt nạ mới về (`/matte` xong) thì token đổi và PHẢI tính lại.
        pipeline._matte_token = lambda path: "token-sau-matte"
        s.subject_alpha((800, 1200))
        assert dem["n"] == 3, (
            "token mặt nạ đổi mà memo vẫn trúng ⇒ sau `/matte` người dùng vẫn thấy phông cũ")
    finally:
        subject.at = that_at
        pipeline.subject_at = that_subject_at
        pipeline._matte_token = that_token


def main() -> int:
    fns = [(k, v) for k, v in sorted(globals().items())
           if k.startswith("test_") and callable(v)]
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
