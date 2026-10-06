"""
Bộ kiểm THANH BACKGROUND BLUR — xoá phông kiểu khẩu độ mở.

=================================================================================================
VÌ SAO MỘT FILE RIÊNG, KHÔNG NHÉT VÀO `test_background_replace.py`
=================================================================================================
Hai file hỏi hai câu khác nhau. Bên kia hỏi "ghép người lên nền mới có ra ảnh cắt dán không";
file này hỏi "làm mờ hậu cảnh có ăn mất sợi tóc không". Chúng dùng chung `background.py` nhưng
không dùng chung một phép đo nào — đo `max|Δ|` cho cả hai là cách chắc chắn nhất để không đo
được gì (xem đầu file kia).

=================================================================================================
PHÉP ĐO CHÍNH: HỆ SỐ CỦA F TRONG DẢI CHUYỂN TIẾP
=================================================================================================
Một pixel sợi tóc là hỗn hợp  I = F·s + B·(1−s)  với `s` là alpha CHỦ THỂ. Kết quả đúng của một
phép xoá phông là  O = F·s + nền_mờ·(1−s)  — tức hệ số của F phải bằng ĐÚNG `s`.

Cách đo hệ số đó mà không cần biết `nền_mờ`: chạy hai lần với hai giá trị F khác nhau trên CÙNG
mọi thứ còn lại, rồi lấy hiệu. Mọi số hạng không chứa F triệt tiêu, còn lại đúng hệ số. Đây là
lý do các bài dưới đây dựng ảnh chứ không mở ảnh — với ảnh thật thì `F` không biết được.

Chạy:  engine/.venv/bin/python tests/test_background_blur_dof.py
"""
from __future__ import annotations

import sys
from pathlib import Path

import cv2
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from retouch import background                    # noqa: E402
from retouch.params import BackgroundParams, RetouchParams   # noqa: E402

H, W = 300, 420


def _ramp_alpha(soft: float = 5.0) -> np.ndarray:
    """Alpha CHỦ THỂ: nửa trái là người, nửa phải là nền, nối nhau bằng một dải mềm."""
    a = np.zeros((H, W), np.float32)
    a[:, : W // 2] = 1.0
    return cv2.GaussianBlur(a, (0, 0), soft)


def _stripes(period: int = 10) -> np.ndarray:
    """Phông CÓ CẤU TRÚC NÉT — thứ mà một phép mờ đúng phải xoá sạch."""
    x = np.arange(W)
    v = np.where((x // (period // 2)) % 2 == 0, 0.2, 0.8).astype(np.float32)
    return np.repeat(np.repeat(v[None, :], H, axis=0)[..., None], 3, axis=2)


def _mix(F: np.ndarray, B: np.ndarray, s: np.ndarray) -> np.ndarray:
    return F * s[..., None] + B * (1.0 - s[..., None])


def _f_coefficient(s: np.ndarray, B: np.ndarray, **kw):
    """Hệ số của F tại từng pixel, đo bằng hiệu hai lần chạy F = 1 và F = 0."""
    a_bg = (1.0 - s).astype(np.float32)
    hi = background._blur(_mix(np.ones((H, W, 3), np.float32), B, s), a_bg, 1.0, **kw)
    lo = background._blur(_mix(np.zeros((H, W, 3), np.float32), B, s), a_bg, 1.0, **kw)
    return (hi - lo)[..., 0]


# ==================================================================================================
# BIÊN NGƯỜI
# ==================================================================================================


def test_transition_band_keeps_the_subject():
    """
    Trong dải chuyển tiếp, hệ số của F phải bám `s` — đó là "sợi tóc còn nguyên độ đậm".

    Công thức cũ (`ảnh·(1−α) + nền_mờ·α`) cho hệ số **(1−α)² = s²**: ở s = 0.5 sợi tóc chỉ còn
    một nửa, và chỗ thiếu được lấp bằng màu phông cũ. Bài này chốt mức đã đo được của bản gỡ
    trộn và chặn đường quay lại.
    """
    s = _ramp_alpha()
    band = (s > 0.15) & (s < 0.85)
    assert band.sum() > 500, "ca dựng sai: không có dải chuyển tiếp để đo"
    coef = _f_coefficient(s, _stripes())
    err = float(np.mean(coef[band] - s[band]))
    naive = float(np.mean(s[band] ** 2 - s[band]))
    assert err > naive * 0.6, (
        f"gỡ trộn không còn tác dụng: sai lệch {err:.4f}, mức của công thức cũ {naive:.4f}")


def test_pure_background_is_untouched_by_the_unmix():
    """
    Phép gỡ trộn KHÔNG được bôi màu chủ thể ra vùng nền thuần.

    Đây là cách hỏng của bản gỡ trộn không có cửa: `L − B_nền` khác 0 ở cả những pixel nền nằm
    cạnh sợi tóc, và cộng nó vào đó là dựng đúng cái quầng mà cả `_blur` sinh ra để tránh. Ca
    đối chứng: chủ thể TRẮNG trên nền PHẲNG — mọi thứ sáng hơn nền ở vùng nền thuần là quầng.
    """
    s = _ramp_alpha()
    flat = np.full((H, W, 3), 0.5, np.float32)
    out = background._blur(_mix(np.ones((H, W, 3), np.float32), flat, s), 1.0 - s, 1.0)
    pure = s < 0.01
    assert pure.sum() > 500
    # `_blur` chạy trên lưới cố định nên luôn có sai số thu-phóng; ngưỡng là mức đo được của
    # đường KHÔNG gỡ trộn, tức bài này bắt mọi phần dôi ra do phép gỡ.
    assert float(np.abs(out[..., 0][pure] - 0.5).max()) < 0.05


def test_hard_mask_is_bit_identical_to_the_old_formula():
    """
    Mask CỨNG (0/1, không có pixel nào ở giữa) ⇒ không có gì để gỡ ⇒ phải trùng bit công thức cũ.

    Đây là bất biến giữ cho mọi con số đã đo trong docstring `_blur` (bảng "vành 0–1σ / 1–3σ")
    còn nguyên giá trị: chúng được đo trên alpha lý tưởng.
    """
    rng = np.random.default_rng(11)
    img = rng.random((H, W, 3), dtype=np.float32)
    hard = np.zeros((H, W), np.float32)
    hard[:, W // 2:] = 1.0

    long_edge = max(H, W)
    ratio = background.BLUR_MAX_LONG
    gh, gw = background._grid_shape((H, W), background._blur_grid(long_edge, ratio))
    sigma = ratio * max(gh, gw)
    a_small = np.clip(background._shrink(hard, (gh, gw)), 0.0, 1.0)
    w = a_small ** background.BLUR_SOURCE_POWER
    src = background._shrink(img, (gh, gw))
    num = background._gauss(src * w[..., None], sigma)
    den = background._gauss(w, sigma)[..., None]
    filled = num / np.maximum(den, background.BLUR_DEN_FLOOR)
    filled = np.where(den < background.BLUR_DEN_FLOOR, src, filled)
    old = img + (background._grow(filled, (H, W)) - img) * hard[..., None]

    assert float(np.abs(background._blur(img, hard, 1.0) - old).max()) == 0.0


def test_subject_core_never_moves():
    """Lõi chủ thể (alpha nền = 0) phải giữ NGUYÊN từng bit, ở mọi tổ hợp núm."""
    rng = np.random.default_rng(3)
    img = rng.random((H, W, 3), dtype=np.float32)
    s = _ramp_alpha()
    a_bg = (1.0 - s).astype(np.float32)
    # `alpha nền == 0` CHÍNH XÁC, không phải "gần 0": ở α = 5e-4 phép ghép vẫn được phép nhúc
    # nhích 5e-4, và bắt nó bằng 0 là bắt sai thứ. Bất biến thật là "α = 0 ⇒ không đụng".
    core = a_bg == 0.0
    assert core.sum() > 1000
    for kw in ({}, {"bokeh": 1.0}, {"highlights": 1.0}, {"bokeh": 0.5, "highlights": 0.5}):
        out = background._blur(img, a_bg, 1.0, **kw)
        assert float(np.abs(out - img)[core].max()) == 0.0, f"lõi bị đụng với {kw}"
        # Và ngay cạnh lõi, mức đụng phải BỊ CHẶN BỞI alpha — đây là thứ giữ cho biên người sắc.
        d = np.abs(out - img).max(axis=2)
        assert float((d - a_bg * 1.05).max()) < 1e-3, f"đụng vượt trần alpha với {kw}"


# ==================================================================================================
# HAI NÚM MỚI
# ==================================================================================================


def test_new_knobs_default_to_the_old_picture():
    """Preset cũ (không có hai khoá mới) phải cho ra ảnh Y HỆT — không "cải tiến" sau lưng."""
    rng = np.random.default_rng(5)
    img = rng.random((H, W, 3), dtype=np.float32)
    a = 1.0 - _ramp_alpha()
    old = background.apply(img, BackgroundParams(blur=55.0), alpha=a)
    new = background.apply(img, BackgroundParams(blur=55.0, blur_bokeh=0.0,
                                                 blur_highlights=0.0), alpha=a)
    assert float(np.abs(old - new).max()) == 0.0


def test_bokeh_changes_the_shape_not_the_amount():
    """
    Kéo `blur_bokeh` phải đổi DÁNG vòng mờ mà KHÔNG đổi độ mờ.

    Đo bằng phương sai của chính nhân, và đối chiếu với NHÂN GAUSSIAN RỜI RẠC (mix = 0), không
    với `σ²` lý thuyết: Gaussian bị cắt ở 3σ nên nó vốn đã thiếu 2.2% so với lý thuyết, và bắt
    đĩa bám lý thuyết là cố tình để lại 2.2% chênh giữa hai đầu thanh trượt.

    Lệch quá 1% nghĩa là thanh "hình khẩu độ" đã kiêm luôn thanh "độ mờ" — kéo một thứ, được hai.
    """
    for sigma in (4.0, 8.0, 16.0):
        r = int(round(3.0 * sigma))
        y, x = np.mgrid[-r:r + 1, -r:r + 1].astype(np.float32)
        r2 = x * x + y * y
        ref = None
        for mix in (0.0, 0.35, 0.7, 1.0):
            k = background._disc_gauss_kernel(sigma, mix)
            assert abs(float(k.sum()) - 1.0) < 1e-5, "nhân chưa chuẩn hoá"
            var = float((k * r2).sum()) / 2.0        # phương sai MỖI TRỤC
            if ref is None:
                ref = var
                continue
            assert abs(var - ref) / ref < 0.01, (
                f"σ={sigma} mix={mix}: phương sai {var:.3f} lệch khỏi Gaussian {ref:.3f}")


def test_bokeh_actually_reaches_the_pixels():
    """Núm được nối dây thật — `blur_bokeh` = 100 phải cho ảnh KHÁC `blur_bokeh` = 0."""
    rng = np.random.default_rng(9)
    img = rng.random((H, W, 3), dtype=np.float32)
    a = 1.0 - _ramp_alpha()
    d = np.abs(background._blur(img, a, 1.0) - background._blur(img, a, 1.0, bokeh=1.0))
    assert float(d.max()) > 2.0 / 255.0, f"đĩa không đổi được pixel nào (max {d.max():.5f})"


def test_highlight_bloom_keeps_a_bright_spot_bright():
    """
    Một chấm sáng nhỏ trên phông tối: mờ bằng trung bình CỘNG pha loãng nó thành xám, mờ trong
    miền luỹ thừa giữ đỉnh của nó lại. Đó là khác biệt giữa "vệt mờ" và "vòng bokeh".
    """
    img = np.full((H, W, 3), 0.05, np.float32)
    img[H // 2 - 2:H // 2 + 3, 3 * W // 4 - 2:3 * W // 4 + 3] = 1.0
    a = np.ones((H, W), np.float32)               # cả khung là nền: đo thuần phép mờ
    flat = background._blur(img, a, 0.35)
    bloom = background._blur(img, a, 0.35, highlights=1.0)
    assert float(bloom.max()) > float(flat.max()) * 1.15, (
        f"đỉnh chấm sáng: thường {flat.max():.4f} → bloom {bloom.max():.4f}, gần như không đổi")


def test_negative_input_does_not_become_nan():
    """
    `apply()` chạy TRƯỚC bước clip cuối, nên đầu vào có thể âm — và `(−0.01)^2.2` là NaN.

    Một NaN ở đây lan ra cả bán kính kernel ở mọi phép lọc phía sau, và ảnh xuất ra có một mảng
    đen mà không ai lần được về đây.
    """
    rng = np.random.default_rng(13)
    img = rng.random((H, W, 3), dtype=np.float32) * 1.6 - 0.3
    a = 1.0 - _ramp_alpha()
    for kw in ({"highlights": 1.0}, {"bokeh": 1.0, "highlights": 1.0}):
        out = background._blur(img, a, 1.0, **kw)
        assert np.isfinite(out).all(), f"NaN/inf với {kw}"


# ==================================================================================================
# CỔNG MẶT NẠ — hai đầu của một quyết định
# ==================================================================================================


def test_needs_matte_opens_for_blur_but_replaces_does_not():
    """
    `blur > 0` phải mở cổng BiRefNet, mà KHÔNG được biến thành "đang đổi nền".

    Lẫn hai câu hỏi này là hỏng ngay: `replaces()` còn quyết định có dựng tấm nền mới, có khử ám
    màu, và cọ rà mang nghĩa "đục mặt nạ" hay nghĩa "vá phông". Một thanh làm mờ không được phép
    đổi nghĩa của cọ rà.
    """
    blur_only = BackgroundParams(blur=30.0)
    assert background.needs_matte(blur_only) is True
    assert background.replaces(blur_only) is False
    assert background.needs_matte(BackgroundParams()) is False
    assert background.needs_matte(None) is False
    assert background.needs_matte(BackgroundParams(mode="color")) is True
    # Ba thanh làm sạch KHÔNG mở cổng — chúng khớp một mặt đa thức, biên vài pixel không đổi gì.
    assert background.needs_matte(BackgroundParams(clean_backdrop=100.0)) is False
    assert background.needs_matte(BackgroundParams(debanding=100.0)) is False


def test_preset_carries_the_new_keys():
    """
    `from_dict` BỎ QUA khoá lạ IM LẶNG. Khoá mới mà quên khai trong dataclass thì thanh trượt
    kéo được, ghi được vào preset, và không đổi một pixel nào — không lỗi, không log.
    """
    p = RetouchParams.from_dict({"background": {"blur": 40, "blur_bokeh": 70,
                                                "blur_highlights": 55}})
    assert float(p.background.blur_bokeh) == 70.0
    assert float(p.background.blur_highlights) == 55.0
    assert "blur_bokeh" in p.to_json() and "blur_highlights" in p.to_json()


def test_apply_passes_the_knobs_through():
    """Nối dây từ `apply()` xuống `_blur` — cùng bẫy `writeParam` đã gặp ở 24 thanh HSL."""
    rng = np.random.default_rng(17)
    img = rng.random((H, W, 3), dtype=np.float32)
    a = 1.0 - _ramp_alpha()
    base = background.apply(img, BackgroundParams(blur=80.0), alpha=a)
    for key in ("blur_bokeh", "blur_highlights"):
        p = BackgroundParams(blur=80.0, **{key: 100.0})
        d = float(np.abs(background.apply(img, p, alpha=a) - base).max())
        assert d > 1.0 / 255.0, f"{key} không đi tới `_blur` (max|Δ| {d:.6f})"


# ==================================================================================================
# ĐỢT 2 — ĐƯỜNG CONG (D3) · ĐỘ SÂU (D1) · HẠT (D2)
# ==================================================================================================


def test_curve_keeps_the_ceiling_and_stays_monotone():
    """
    Đường cong được phép uốn NỬA DƯỚI, KHÔNG được hạ TRẦN — D3 nói rõ điều đó.

    Trần là thứ giữ cho "vẫn có đường lên khi cần mạnh". Một đường cong lặng lẽ trả về 0.98 ở
    thanh 100 sẽ không ai phát hiện bằng mắt, và nó biến `BLUR_MAX_LONG` thành một con số nói dối.
    """
    assert background._blur_curve(0.0) == 0.0
    assert background._blur_curve(1.0) == 1.0
    prev = -1.0
    for i in range(101):
        v = background._blur_curve(i / 100.0)
        assert v > prev, f"nấc {i} không tăng: {v} ≤ {prev}"
        prev = v
    # Nửa dưới phải NHẸ hơn hẳn thang thẳng, nếu không thì đường cong chỉ là trang trí.
    assert background._blur_curve(0.5) < 0.40, background._blur_curve(0.5)


def test_curve_leaves_at_most_one_dead_step():
    """
    Bài học `fs_texture_min_px`: nối một thang phi tuyến mà không đếm nấc chết thì thanh trượt
    câm ở đúng những nấc đó. Đếm trên 30 nấc đầu — chỗ duy nhất đường cong ép mạnh.

    ĐO Ở KHỔ 1600px, KHÔNG Ở KHỔ `H×W` CỦA CÁC BÀI KHÁC, và đây không phải chuyện tiện tay:
    bán kính mờ là một TỈ LỆ cạnh dài, nên số nấc chết phụ thuộc thẳng vào khổ ảnh. Trên khung
    420px của các bài khác thì cả nấc 6 vẫn dưới một phần ba pixel và bài này đếm ra năm nấc
    chết — một con số đúng nhưng trả lời sai câu hỏi. 1600 là khổ preview mà người dùng THẬT SỰ
    kéo thanh trượt trên đó (`pipeline._load`), nên nó là khổ phải đếm.

    Ngưỡng 0.5/255 là mức một bậc lượng tử 8-bit bắt đầu đổi.
    """
    gh, gw = 1067, 1600
    rng = np.random.default_rng(23)
    img = rng.random((gh, gw, 3), dtype=np.float32)
    a = np.zeros((gh, gw), np.float32)
    a[:, gw // 2:] = 1.0
    a = cv2.GaussianBlur(a, (0, 0), 12.0)
    prev = background.apply(img, BackgroundParams(blur=1.0, blur_depth=0.0, blur_grain=0.0),
                            alpha=a)
    dead = []
    for n in range(2, 31):
        cur = background.apply(img, BackgroundParams(blur=float(n), blur_depth=0.0,
                                                     blur_grain=0.0), alpha=a)
        if float(np.abs(cur - prev).max()) * 255.0 < 0.5:
            dead.append(n)
        prev = cur
    assert len(dead) <= 1, f"{len(dead)} nấc không đổi được ảnh ở khổ 1600px: {dead}"


def test_depth_off_is_bit_identical_to_the_flat_blur():
    """
    `blur_depth = 0` phải cho ĐÚNG đường mờ đều cũ, từng bit.

    Đây là bất biến giữ cho mọi con số trong docstring `_blur` còn đọc được: chúng đo trên
    đường mờ đều, và nếu đường đó lệch đi một chút thì cả bảng thành vô nghĩa.
    """
    rng = np.random.default_rng(29)
    img = rng.random((H, W, 3), dtype=np.float32)
    a = 1.0 - _ramp_alpha()
    got = background.apply(img, BackgroundParams(blur=100.0, blur_depth=0.0, blur_grain=0.0),
                           alpha=a)
    want = background._blur(img, a, background._blur_curve(1.0))
    assert float(np.abs(got - want).max()) == 0.0


def test_depth_gives_near_background_a_smaller_radius():
    """
    Cả bài toán D1 nằm ở một câu: gần thì mờ ÍT, xa thì mờ ĐỦ.

    Ca dựng riêng để không phụ thuộc model: `depth` truyền thẳng vào `_blur` là bản đồ hệ số.
    Nửa trên của nền cho hệ số 0.15, nửa dưới cho 1.0 — nửa nào mờ ít hơn thì năng lượng cạnh
    còn lại phải CAO hơn.
    """
    img = _stripes(period=8)
    a = np.ones((H, W), np.float32)
    q = np.full((H, W), 1.0, np.float32)
    q[: H // 2] = 0.15
    out = background._blur(img, a, 1.0, depth=q)

    def energy(band):
        return float(np.abs(np.diff(out[band, :, 0], axis=1)).mean())

    near = energy(slice(10, H // 2 - 10))
    far = energy(slice(H // 2 + 10, H - 10))
    assert near > far * 3.0, f"nền gần {near:.5f} không nét hơn nền xa {far:.5f}"
    # Và nền XA vẫn phải nhận TRỌN bán kính — bật độ sâu không được làm thanh trượt yếu đi.
    flat = background._blur(img, a, 1.0)
    e_flat = float(np.abs(np.diff(flat[H // 2 + 10:H - 10, :, 0], axis=1)).mean())
    assert abs(far - e_flat) < 0.002, f"nền xa {far:.5f} lệch khỏi mờ đều {e_flat:.5f}"


def test_depth_zero_leaves_the_pixel_untouched():
    """Hệ số 0 nghĩa là "đừng mờ chỗ này" — và phải đúng TUYỆT ĐỐI, không phải gần đúng."""
    rng = np.random.default_rng(31)
    img = rng.random((H, W, 3), dtype=np.float32)
    a = np.ones((H, W), np.float32)
    q = np.zeros((H, W), np.float32)
    assert float(np.abs(background._blur(img, a, 1.0, depth=q) - img).max()) == 0.0


def test_depth_map_falls_back_without_the_model(monkey=None):
    """Thiếu model ⇒ mờ ĐỀU, im lặng và đúng. Không ném, không trả bản đồ rác."""
    saved = (background._depth_session, background._depth_tried)
    background._depth_session, background._depth_tried = None, True
    try:
        rng = np.random.default_rng(37)
        img = rng.random((H, W, 3), dtype=np.float32)
        assert background.depth_map(img) is None
        assert background.depth_scale(None, 1.0 - _ramp_alpha(), 1.0, (H, W)) is None
        a = 1.0 - _ramp_alpha()
        got = background.apply(img, BackgroundParams(blur=60.0, blur_grain=0.0), alpha=a)
        want = background.apply(img, BackgroundParams(blur=60.0, blur_depth=0.0,
                                                      blur_grain=0.0), alpha=a)
        assert float(np.abs(got - want).max()) == 0.0
    finally:
        background._depth_session, background._depth_tried = saved


def test_grain_lands_on_the_background_only():
    """
    Hạt trả về là để bù cho phép mờ, nên nó chỉ được rơi vào chỗ ĐÃ MỜ.

    Rải lên cả khung là biến một núm sửa lỗi thành thanh grain thứ hai — và thanh grain thật đã
    có sẵn ở tab Detail.
    """
    rng = np.random.default_rng(41)
    img = rng.random((H, W, 3), dtype=np.float32) * 0.2 + 0.4
    a = 1.0 - _ramp_alpha()
    base = background.apply(img, BackgroundParams(blur=60.0, blur_depth=0.0, blur_grain=0.0),
                            alpha=a)
    got = background.apply(img, BackgroundParams(blur=60.0, blur_depth=0.0, blur_grain=100.0),
                           alpha=a)
    d = np.abs(got - base).max(axis=2)
    assert float(d[a == 0.0].max()) == 0.0, "hạt rơi vào lõi chủ thể"
    amp = float((got - base)[a > 0.99].std()) * 255.0
    assert 3.0 < amp < 8.0, f"biên độ hạt {amp:.2f}/255 nằm ngoài dải trần 6/255 đã khai"


def test_grain_amplitude_matches_between_two_sizes():
    """
    HỢP ĐỒNG PREVIEW = EXPORT cho núm hạt.

    Bản đầu tính "phép mờ đã xoá mấy phần hạt" bằng sigma tính theo PIXEL, và ở cùng một giá trị
    thanh trượt nó cho trọng số 0.373 ở preview so với 0.817 ở khổ xuất — tức lượng hạt duyệt
    trên màn hình không phải lượng hạt xuất ra file. Đơn vị đúng là Ô HẠT, không phải pixel.
    """
    rng = np.random.default_rng(43)
    img = rng.random((H, W, 3), dtype=np.float32) * 0.2 + 0.4
    a = 1.0 - _ramp_alpha()
    big = cv2.resize(img, (W * 2, H * 2), interpolation=cv2.INTER_CUBIC)
    a_big = cv2.resize(a, (W * 2, H * 2), interpolation=cv2.INTER_LINEAR)
    for n in (5.0, 60.0):
        def amp(x, aa, mask):
            g = background.apply(x, BackgroundParams(blur=n, blur_depth=0.0, blur_grain=100.0),
                                 alpha=aa)
            f = background.apply(x, BackgroundParams(blur=n, blur_depth=0.0, blur_grain=0.0),
                                 alpha=aa)
            return float((g - f)[mask].std()) * 255.0
        small = amp(img, a, a > 0.99)
        large = amp(big, a_big, a_big > 0.99)
        assert abs(small - large) < 0.25, (
            f"thanh {n}: hạt @{W}px {small:.3f}/255 ≠ @{W*2}px {large:.3f}/255")


def test_grain_stays_off_where_the_blur_removed_none():
    """
    Bán kính dưới ~0.28 ô hạt thì phép mờ CHƯA xoá hạt, nên trả hạt vào đó là CỘNG nhiễu.

    Xem `BG_GRAIN_SIGMA_FLOOR`: nhiễu trắng qua Gaussian σ còn lại `1/(2σ√π)`.
    """
    rng = np.random.default_rng(47)
    img = rng.random((H, W, 3), dtype=np.float32) * 0.2 + 0.4
    a = 1.0 - _ramp_alpha()
    lo = background.apply(img, BackgroundParams(blur=1.0, blur_depth=0.0, blur_grain=100.0),
                          alpha=a)
    ref = background.apply(img, BackgroundParams(blur=1.0, blur_depth=0.0, blur_grain=0.0),
                           alpha=a)
    assert float(np.abs(lo - ref).max()) == 0.0


def test_grayscale_image_survives_every_new_knob():
    """
    `apply()` khai nhận CẢ ẢNH XÁM, nên mọi nhánh mới phải đi được đường hai chiều.

    Bản đầu của `_bg_grain` cộng một mảng (h, w, 1) vào một mảng (h, w): numpy căn trục từ PHẢI
    sang nên nó KHÔNG cộng từng pixel — nó ném, `apply()` nuốt ngoại lệ theo hợp đồng "hỏng thì
    lùi", và núm hạt câm HOÀN TOÀN trên ảnh xám mà không một dòng log nào. Đúng kiểu hỏng im
    lặng mà cả file này viết chú thích để tránh.
    """
    rng = np.random.default_rng(59)
    gray = rng.random((H, W), dtype=np.float32)
    a = 1.0 - _ramp_alpha()
    base = background.apply(gray, BackgroundParams(blur=60.0, blur_depth=0.0, blur_grain=0.0),
                            alpha=a)
    assert base.shape == gray.shape and np.isfinite(base).all()
    got = background.apply(gray, BackgroundParams(blur=60.0, blur_depth=0.0, blur_grain=100.0),
                           alpha=a)
    assert got.shape == gray.shape and np.isfinite(got).all()
    assert float(np.abs(got - base).max()) > 1.0 / 255.0, "núm hạt câm trên ảnh xám"
    # Và trên nhánh có độ sâu (bản đồ dựng sẵn, không cần model).
    q = np.full((H, W), 0.4, np.float32)
    out = background._blur(gray, a, 1.0, depth=q)
    assert out.shape == gray.shape and np.isfinite(out).all()


def test_new_dof_knobs_reach_the_pixels_and_live_in_presets():
    """
    Hai đầu của một núm: `params.from_dict` phải giữ khoá, VÀ `apply()` phải đọc tới nó.
    Thiếu đầu nào thì thanh trượt kéo được mà không đổi một pixel — không lỗi, không log.
    """
    p = RetouchParams.from_dict({"background": {"blur": 40, "blur_depth": 70,
                                                "blur_grain": 55}})
    assert float(p.background.blur_depth) == 70.0
    assert float(p.background.blur_grain) == 55.0
    assert "blur_depth" in p.to_json() and "blur_grain" in p.to_json()
    # Mặc định của dataclass PHẢI khớp mặc định của panel — lệch là preset thiếu khoá cho ra
    # một ảnh khác với thanh trượt đang hiển thị.
    d = BackgroundParams()
    assert (float(d.blur_depth), float(d.blur_grain)) == (100.0, 15.0)

    rng = np.random.default_rng(53)
    img = rng.random((H, W, 3), dtype=np.float32) * 0.2 + 0.4
    a = 1.0 - _ramp_alpha()
    base = background.apply(img, BackgroundParams(blur=60.0, blur_depth=0.0, blur_grain=0.0),
                            alpha=a)
    for key, val in (("blur_grain", 100.0),):
        p2 = BackgroundParams(blur=60.0, blur_depth=0.0, blur_grain=0.0)
        setattr(p2, key, val)
        d2 = float(np.abs(background.apply(img, p2, alpha=a) - base).max())
        assert d2 > 1.0 / 255.0, f"{key} không đi tới engine (max|Δ| {d2:.6f})"


def test_tuning_knobs_are_declared_and_read():
    """
    Núm mới phải khai ở CẢ HAI đầu. `EngineTuning.from_dict` bỏ khoá lạ im lặng đúng như
    `params.from_dict`, nên một núm khai thiếu một bên là một hàng trên Control Center không
    điều khiển gì.
    """
    from retouch.tuning import EngineTuning

    t = EngineTuning()
    pairs = {
        "bg_blur_curve_floor": background.BLUR_CURVE_FLOOR,
        "bg_blur_curve_power": background.BLUR_CURVE_POWER,
        "bg_unmix_eps": background.BLUR_UNMIX_EPS,
        "bg_depth_levels": background.DEPTH_LEVELS,
        "bg_grain_max": background.BG_GRAIN_MAX * 255.0,
    }
    for name, const in pairs.items():
        assert hasattr(t, name), f"{name} chưa có trong EngineTuning"
        assert abs(float(getattr(t, name)) - float(const)) < 1e-6, (
            f"{name}: tuning {getattr(t, name)} ≠ hằng số module {const}")
        assert abs(background._tk(name, -1.0) - float(const)) < 1e-6, f"{name} đọc không tới"
    rows = [r for r in EngineTuning.schema() if r.get("group") == "Phông nền"]
    assert len(rows) == len(pairs), f"schema có {len(rows)} hàng, cần {len(pairs)}"
    assert "Phông nền" in EngineTuning.groups_meta()


def test_blur_zero_still_changes_nothing():
    """Thanh ở 0 ⇒ `touched()` sai ⇒ trả về CHÍNH mảng vào, không sao chép."""
    rng = np.random.default_rng(19)
    img = rng.random((H, W, 3), dtype=np.float32)
    p = BackgroundParams(blur=0.0, blur_bokeh=100.0, blur_highlights=100.0)
    assert background.apply(img, p, alpha=1.0 - _ramp_alpha()) is img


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
