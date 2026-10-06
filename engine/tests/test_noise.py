"""
Bộ kiểm module nhiễu — KHỬ và THÊM.

=================================================================================================
VÌ SAO KHÔNG CÓ MỘT PHÉP ĐO `max|Δ|` NÀO Ở ĐÂY NGOÀI PHÉP ĐO BẤT BIẾN MẶC ĐỊNH
=================================================================================================
Bài học của phiên trước: bốn bánh xe Color Grading đều cho đúng 56,10/255 dù chúng đụng bốn vùng
tông khác nhau — một bản cài trong đó cả bốn dùng CHUNG một mặt nạ vẫn cho đúng bốn con số ấy.
Module này còn dễ dính hơn, vì tám thanh trượt của nó đều được chuẩn hoá về cùng một biên độ
theo thiết kế:

    ba loại hạt, `grain_amount = 100`, đo trên nền xám phẳng 512×512:
        film 12,75/255      digital 12,75/255      mono 12,75/255

Ba con số TRÙNG KHÍT, và chúng đúng — `add` chuẩn hoá độ lệch chuẩn của trường nhiễu về 1 trước
khi nhân biên độ, chính là để ba loại có cùng cường độ. Một bản cài trong đó cả ba loại chạy
cùng một nhánh code vẫn cho đúng ba con số ấy.

Nên ở đây mỗi núm được đo bằng ĐÚNG ĐẠI LƯỢNG CỦA NÓ:

    grain_kind      → chữ ký ba chiều (tương quan không gian, phương sai màu, phụ thuộc độ sáng)
    grain_size      → bán kính tự tương quan, tính bằng pixel, phải ĐƠN ĐIỆU
    grain_size      → cùng bán kính đó tính theo TỈ LỆ ẢNH, phải khớp giữa 800 và 1600 px
    color           → phương sai kênh a/b so với phương sai kênh L, đo trong Lab
    luminance       → phương sai vùng phẳng so với biên độ bậc thang, đo tách riêng
    grain_roughness → nhọn (kurtosis) đổi trong khi độ lệch chuẩn ĐỨNG YÊN

Chạy:  engine/.venv/bin/python tests/test_noise.py
"""
from __future__ import annotations

import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from retouch import core, noise                                  # noqa: E402
from retouch.params import NoiseParams                           # noqa: E402


# =================================================================================================
# Dụng cụ đo
# =================================================================================================


def _flat(n: int, value: float = 0.5) -> np.ndarray:
    return np.full((n, n, 3), float(value), dtype=np.float32)


def _grain(kind: str = "film", size: float = 25.0, amount: float = 100.0,
           rough: float = 50.0, n: int = 512, base: float = 0.5) -> np.ndarray:
    """Chỉ riêng lớp hạt, tách khỏi ảnh nền. Nền phẳng nên hiệu chính là trường nhiễu."""
    img = _flat(n, base)
    p = NoiseParams(grain_kind=kind, grain_amount=amount,
                    grain_size=size, grain_roughness=rough)
    return noise.add(img, p) - img


def _acorr_radius(d2: np.ndarray, max_lag: int = 40) -> float:
    """
    Bán kính tự tương quan theo trục x: độ trễ nơi hệ số tương quan tụt qua 0,5, có NỘI SUY.

    Nội suy tuyến tính giữa hai độ trễ nguyên là bắt buộc chứ không phải làm đẹp: hạt mịn có
    bán kính dưới 2 px, và nếu chỉ trả về số nguyên thì phép kiểm đơn điệu sẽ thấy 1, 1, 1, 2, 2
    và báo hỏng cho một bản cài hoàn toàn đúng. Với nội suy, cùng dữ liệu đó ra 0,5 · 1,4 · 2,3.

    Tự tương quan chứ không phải phổ FFT: cả hai đều đo được, nhưng tự tương quan cho thẳng một
    con số có ĐƠN VỊ PIXEL, và pixel là thứ so được với `_cell_px`. Đỉnh phổ thì phải đổi đơn vị
    ngược lại, và mỗi lần đổi là một chỗ để sai dấu.
    """
    x = (d2 - d2.mean()).astype(np.float64)
    den = float((x * x).mean())
    if den <= 0.0:
        return 0.0
    prev = 1.0
    for lag in range(1, max_lag):
        r = float((x[:, :-lag] * x[:, lag:]).mean()) / den
        if r < 0.5:
            return (lag - 1) + (prev - 0.5) / max(prev - r, 1e-12)
        prev = r
    return float(max_lag)


def _signature(kind: str, n: int = 768):
    """
    Chữ ký ba chiều của một loại hạt. Ba chiều này ĐỘC LẬP với biên độ.

        corr    tương quan không gian ở độ trễ 1 — "hạt có kích thước hay không"
        chroma  phương sai của hiệu hai kênh màu — "hạt có màu hay không"
        toe     tỉ số cường độ hạt ở trung gian so với ở vùng gần cháy — "có bám độ sáng không"
    """
    d = _grain(kind, size=50.0, n=n, base=0.5)
    lum = d.mean(axis=2)
    x = (lum - lum.mean()).astype(np.float64)
    corr = float((x[:, :-1] * x[:, 1:]).mean()) / max(float((x * x).mean()), 1e-30)
    chroma = float(np.var((d[:, :, 0] - d[:, :, 2]).astype(np.float64)))
    hi = _grain(kind, size=50.0, n=n, base=0.95)
    toe = float(d.std()) / max(float(hi.std()), 1e-12)
    return corr, chroma, toe


def _kurt(x: np.ndarray) -> float:
    v = (x - x.mean()).astype(np.float64)
    m2 = float((v * v).mean())
    return float((v ** 4).mean()) / max(m2 * m2, 1e-30)


# =================================================================================================
# Bất biến số hai — mặc định KHÔNG đổi ảnh
# =================================================================================================


def test_defaults_change_nothing():
    """
    Mặc định ⇒ `max|Δ| = 0` TUYỆT ĐỐI, cả ba đường vào, và cả ba cổng phải nói không.

    Kiểm cả `apply` chứ không chỉ hai nửa: `apply` là chỗ duy nhất hai nửa gặp nhau, và một lỗi
    kiểu "reduce trả về ảnh đã kẹp biên" chỉ hiện ra khi chúng nối tiếp.
    """
    p = NoiseParams()
    assert not noise.touched(p) and not noise.reduces(p) and not noise.adds(p)
    rng = np.random.default_rng(4)
    img = rng.random((96, 96, 3), dtype=np.float32)
    for name, fn in (("reduce", noise.reduce), ("add", noise.add), ("apply", noise.apply)):
        d = float(np.abs(fn(img, p) - img).max())
        assert d == 0.0, f"{name} ở mặc định đổi ảnh {d * 255:.4f}/255"
    assert float(np.abs(noise.apply(img, None) - img).max()) == 0.0


def test_gates_are_separate():
    """
    Ba cổng phải TÁCH RIÊNG. Đây là hợp đồng với `pipeline`, không phải chi tiết nội bộ.

    `pipeline` gọi `reduce` trước khi dò mặt và `add` sau phép kẹp biên cuối. Nếu `reduces` trả
    về True khi chỉ có hạt, thì bước khử nhiễu chạy không ở đầu chuỗi; nếu `adds` trả về True
    khi chỉ khử nhiễu, thì chuỗi sinh hàng chục triệu số ngẫu nhiên để cộng 0 vào ảnh.
    """
    only_nr = NoiseParams(luminance=40.0)
    only_gr = NoiseParams(grain_amount=40.0)
    assert noise.reduces(only_nr) and not noise.adds(only_nr) and noise.touched(only_nr)
    assert noise.adds(only_gr) and not noise.reduces(only_gr) and noise.touched(only_gr)
    assert noise.reduces(NoiseParams(color=1.0))

    # Bốn thanh "detail"/"size"/"roughness"/"kind" một mình KHÔNG được tính là đã chạm — chúng
    # chỉ định hình, không sinh ra tác động nào khi biên độ bằng 0.
    shaping = NoiseParams(luminance_detail=0.0, color_detail=100.0,
                          grain_size=100.0, grain_roughness=100.0, grain_kind="digital")
    assert not noise.touched(shaping), "thanh định hình một mình không được mở cổng"


# =================================================================================================
# Tái lập
# =================================================================================================


def test_grain_is_bit_exact_reproducible():
    """
    Hai lần gọi cùng tham số phải cho mảng GIỐNG HỆT — `np.array_equal`, không phải `allclose`.

    Nhiễu khác nhau mỗi khung là preview NHẤP NHÁY: người dùng kéo một thanh bất kỳ, ảnh render
    lại, và toàn bộ lớp hạt được bốc lại từ đầu. Ảnh rung như nhiễu TV và không ai đánh giá nổi
    thanh trượt mình đang kéo. Seed suy từ kích thước ảnh là cách chặn duy nhất.
    """
    for kind in ("film", "digital", "mono"):
        p = NoiseParams(grain_kind=kind, grain_amount=70.0, grain_size=40.0)
        img = _flat(160, 0.45)
        a, b = noise.add(img, p), noise.add(img, p)
        assert np.array_equal(a, b), f"{kind}: hai lần render cho hai lớp hạt khác nhau"
    # Cả chuỗi `apply` cũng phải tái lập, không chỉ riêng `add`.
    rng = np.random.default_rng(9)
    img = rng.random((160, 160, 3), dtype=np.float32)
    p = NoiseParams(luminance=50.0, color=50.0, grain_amount=60.0)
    assert np.array_equal(noise.apply(img, p), noise.apply(img, p))


#: Một ULP của float32 ở mức 1,0. Ranh giới giữa "cùng một trường nhiễu" và "hai trường khác
#: nhau" khi phải suy ngược trường ra bằng phép trừ `ra − vào`.
#:
#: Bốn bài dưới đây từng dùng `np.array_equal` và HỎNG, dù code đúng. Lý do: trường nhiễu được
#: cộng vào hai nền có độ lớn khác nhau (0,30 và 0,70; hoặc kênh B = 0,9 và kênh R = 0,2), và
#: phép cộng float32 làm tròn khác nhau ở hai độ lớn ấy. Đo được đúng 1,19e-07 = 1 ULP(1,0),
#: không hơn. Đó là giới hạn của PHÉP ĐO, không phải sai lệch của trường nhiễu — nên sửa phép
#: đo. Chỗ nào trường nhiễu suy ra được mà KHÔNG qua phép trừ (nền phẳng, ba kênh bằng nhau)
#: thì vẫn đòi bằng 0 tuyệt đối: xem `test_three_kinds_have_three_signatures`.
_ULP = 2.0 * float(np.spacing(np.float32(1.0)))


def test_seed_follows_size_not_content():
    """
    Cùng kích thước ⇒ cùng trường hạt, bất kể nội dung ảnh.

    Nếu seed lỡ bị suy từ nội dung (ví dụ từ `img.sum()`), thì kéo thanh Exposure một nấc là
    trường hạt nhảy sang một trường khác hẳn — đúng cái nhấp nháy mà bài kiểm trên định chặn,
    chỉ là qua một cửa sau mà `array_equal` trên cùng một ảnh không thấy.

    Ngưỡng là 2 ULP chứ không phải 0: xem ghi chú ở `_ULP`. Nếu seed thật sự đổi theo nội dung
    thì hai trường không tương quan và sai lệch sẽ là cỡ 0,03 — lớn hơn ngưỡng này 250 nghìn
    lần, nên nới tới 2 ULP không hề làm phép kiểm yếu đi.
    """
    p = NoiseParams(grain_amount=80.0, grain_kind="mono", grain_size=30.0)
    a = noise.add(_flat(128, 0.30), p) - _flat(128, 0.30)
    b = noise.add(_flat(128, 0.70), p) - _flat(128, 0.70)
    d = float(np.abs(a - b).max())
    assert d <= _ULP, f"trường hạt đổi theo nội dung ảnh: lệch {d:.3e} (trần {_ULP:.3e})"


# =================================================================================================
# Khử nhiễu MÀU
# =================================================================================================


def test_colour_nr_hits_chroma_not_luma():
    """
    Dựng nhiễu MÀU đã biết trong Lab, rồi đo phương sai từng kênh trước/sau.

    Đo trong Lab chứ không trong BGR, và đó là toàn bộ điểm của bài này: trong BGR, một vệt
    nhiễu màu làm cả ba kênh dao động, nên "phương sai kênh B giảm" không nói được nó giảm vì
    khử màu hay vì khử sáng. Chỉ có Lab mới tách được hai câu hỏi đó ra.

    Nhiễu dựng vào a/b gấp sáu lần nhiễu dựng vào L, để nếu bản cài lỡ làm mượt cả L thì độ tụt
    của L cũng lộ ra rõ ràng chứ không lẫn vào sai số.
    """
    n = 384
    lab = core.to_lab(_flat(n, 0.5))
    rng = np.random.default_rng(21)
    lab[:, :, 0] += rng.normal(0.0, 1.0, (n, n)).astype(np.float32)
    lab[:, :, 1] += rng.normal(0.0, 6.0, (n, n)).astype(np.float32)
    lab[:, :, 2] += rng.normal(0.0, 6.0, (n, n)).astype(np.float32)
    img = core.from_lab(lab)

    out = noise.reduce(img, NoiseParams(color=100.0, color_detail=50.0))
    before, after = core.to_lab(img), core.to_lab(out)
    cut = [1.0 - float(np.var(after[:, :, c])) / float(np.var(before[:, :, c])) for c in range(3)]
    dL, da, db = cut

    assert da > 0.70 and db > 0.70, f"khử nhiễu màu quá yếu: a giảm {da:.1%}, b giảm {db:.1%}"
    assert abs(dL) < 0.15, f"kênh L bị đụng vào: phương sai đổi {dL:+.1%}"
    assert min(da, db) > 5.0 * abs(dL), \
        f"a/b không giảm HẲN hơn L: a {da:.1%} · b {db:.1%} · L {dL:+.1%}"


def test_colour_detail_sorts_edges_by_size():
    """
    `color_detail` là một NGƯỠNG, không phải một hệ số cường độ — nên phải đo bằng hai cạnh.

    Bản đầu của bài này chỉ dựng MỘT cạnh đỏ/lục và đòi `color_detail = 0` phải làm nó nhoè.
    Nó HỎNG, và nó đáng hỏng: cạnh ấy đo được 107 đơn vị a*, còn `CHROMA_EPS_MAX` khai rõ trần
    ngưỡng là 19 đơn vị và giải thích rằng ranh giới quần áo/nền PHẢI đứng yên ngay cả khi kéo
    hết cỡ — nếu không thì viền cổ áo đỏ loang ra nền 30 px. Tức là phép đo đang đòi ngược lại
    đúng cái mà thiết kế hứa. Sửa PHÉP ĐO, không sửa hằng số.

    Bây giờ đo hai cạnh nằm hai bên ngưỡng:
        · 12 đơn vị a* — cỡ chênh lệch giữa má hồng và trán trên cùng một khuôn mặt, tức đúng
          hạng của vệt nhiễu màu. `detail = 0` phải san nó.
        · 107 đơn vị a* — ranh giới vật thể. Phải sống sót ở CẢ HAI đầu thanh trượt.
    Một hằng số ngưỡng chỉ chứng minh được bằng hai mẫu ở hai phía của nó; một mẫu thì bất kỳ
    giá trị nào cũng "đạt".
    """
    n = 384

    def pair(amp: float):
        lab = core.to_lab(_flat(n, 0.5))
        lab[:, :n // 2, 1] += amp * 0.5
        lab[:, n // 2:, 1] -= amp * 0.5
        img = core.from_lab(lab)

        def step(x):
            a = core.to_lab(np.clip(x, 0, 1))[:, :, 1].mean(axis=0)
            return float(a[n // 2 - 1] - a[n // 2])   # bậc a* qua ĐÚNG một pixel ở ranh giới

        ref = step(img)
        lo = step(noise.reduce(img, NoiseParams(color=100.0, color_detail=0.0))) / ref
        hi = step(noise.reduce(img, NoiseParams(color=100.0, color_detail=100.0))) / ref
        return lo, hi

    small_lo, small_hi = pair(12.0)
    big_lo, big_hi = pair(107.0)

    assert small_lo < 0.45, f"detail=0 không san nổi cạnh màu 12 đơn vị: còn {small_lo:.1%}"
    assert small_hi > 0.98, f"detail=100 vẫn làm nhoè cạnh 12 đơn vị: còn {small_hi:.1%}"
    assert big_lo > 0.75, f"cạnh vật thể 107 đơn vị bị loang ở detail=0: còn {big_lo:.1%}"
    assert big_hi > 0.98, f"detail=100 làm nhoè cạnh vật thể: còn {big_hi:.1%}"
    assert big_lo > 1.6 * small_lo, \
        f"ngưỡng không phân loại theo biên độ cạnh: nhỏ {small_lo:.1%} · lớn {big_lo:.1%}"


# =================================================================================================
# Khử nhiễu SÁNG
# =================================================================================================


def test_luma_nr_preserves_the_edge():
    """
    Cạnh bậc + nhiễu: phương sai vùng phẳng phải TỤT MẠNH trong khi biên độ cạnh gần như đứng yên.

    Biên độ cạnh đo qua ĐÚNG MỘT PIXEL ở ranh giới, trên hồ sơ đã lấy trung bình theo cột. Đây
    là phép đo nhạy nhất có thể: một phép làm mờ hộp bán kính 2 px trải bậc thang ra 5 px, tức
    hiệu một-pixel tụt còn 1/5. Đo bằng "chênh lệch giữa hai vùng phẳng hai bên" thì làm mờ
    không đụng vào con số đó chút nào, và bài kiểm trở nên vô dụng.

    Lấy trung bình theo cột trước khi đo là để nhiễu tự triệt: 640 hàng đưa sai số ngẫu nhiên
    của hồ sơ về 0,02/√640 ≈ 0,0008, nhỏ hơn bậc thang 375 lần.
    """
    n = 640
    clean = np.zeros((n, n, 3), dtype=np.float32)
    clean[:, :n // 2] = 0.35
    clean[:, n // 2:] = 0.65
    rng = np.random.default_rng(33)
    # Nhiễu ĐƠN SẮC (một trường dùng chung ba kênh) để nó nằm gọn trong kênh L — bài này đo khử
    # nhiễu sáng, và nhiễu màu lẫn vào sẽ làm mờ kết luận.
    noisy = clean + rng.normal(0.0, 0.020, (n, n, 1)).astype(np.float32)

    out = noise.reduce(noisy, NoiseParams(luminance=100.0, luminance_detail=50.0))
    gi, go = noisy.mean(axis=2), out.mean(axis=2)

    flat = slice(20, n // 2 - 40)
    cut = 1.0 - float(np.var(go[:, flat])) / float(np.var(gi[:, flat]))
    pi, po = gi.mean(axis=0), go.mean(axis=0)
    keep = (po[n // 2] - po[n // 2 - 1]) / (pi[n // 2] - pi[n // 2 - 1])

    assert cut > 0.60, f"vùng phẳng chỉ sạch đi {cut:.1%}, quá yếu"
    assert keep > 0.85, f"biên độ cạnh tụt còn {keep:.1%} — bộ lọc không bảo toàn cạnh"


def test_luma_detail_100_flattens_nothing():
    """
    `luminance_detail = 100` phải cho `max|Δ| = 0` TUYỆT ĐỐI, không phải "gần như không đổi".

    Hợp đồng viết "ở 100 gần như không làm phẳng gì". Bản này làm mạnh hơn: ngưỡng co ngót về
    đúng 0 nên `w = 1` ở mọi nơi và công thức `nền + dư·1` dựng lại chính kênh L ban đầu. Đây là
    thứ đáng chốt bằng phép kiểm, vì nó chứng minh phép co ngót được viết dưới dạng "giữ lại"
    chứ không phải "trừ bớt" — dạng thứ hai không bao giờ về 0 tuyệt đối được.
    """
    rng = np.random.default_rng(41)
    img = (0.5 + rng.normal(0.0, 0.03, (256, 256, 3))).astype(np.float32)
    out = noise.reduce(img, NoiseParams(luminance=100.0, luminance_detail=100.0))
    lab_i, lab_o = core.to_lab(np.clip(img, 0, 1)), core.to_lab(np.clip(out, 0, 1))
    d = float(np.abs(lab_o[:, :, 0] - lab_i[:, :, 0]).max())
    assert d == 0.0, f"detail=100 vẫn đổi kênh L tới {d:.4f} đơn vị Lab"


def test_luma_strength_is_monotonic():
    """Kéo `luminance` mạnh dần phải làm phẳng dần — không có nấc nào đi ngược."""
    rng = np.random.default_rng(43)
    img = (0.5 + rng.normal(0.0, 0.025, (320, 320, 1))).astype(np.float32).repeat(3, axis=2)
    var = [float(np.var(noise.reduce(img, NoiseParams(luminance=s)).mean(axis=2)))
           for s in (0.0, 25.0, 50.0, 75.0, 100.0)]
    assert all(var[i] > var[i + 1] for i in range(len(var) - 1)), \
        f"phương sai không giảm đơn điệu theo `luminance`: {[f'{v:.2e}' for v in var]}"


# =================================================================================================
# Ba loại hạt
# =================================================================================================


def test_three_kinds_have_three_signatures():
    """
    Ba loại phải khác nhau ở BA ĐẠI LƯỢNG, không phải ba biên độ.

    Xem docstring đầu file: cả ba đều cho đúng 12,75/255 ở `grain_amount = 100`, theo thiết kế.
    Nên bài này đo tương quan không gian, phương sai màu và độ bám sáng — ba thứ mà một bản cài
    "ba loại chung một nhánh code" không thể nào cho ra ba giá trị khác nhau.
    """
    sig = {k: _signature(k) for k in ("film", "digital", "mono")}
    (cf, hf, tf), (cd, hd, td), (cm, hm, tm) = (sig["film"], sig["digital"], sig["mono"])

    # 1 · TƯƠNG QUAN KHÔNG GIAN — "digital" là nhiễu đọc từng photosite, phải TRẮNG.
    assert cd < 0.10, f"digital có tương quan không gian {cd:.3f}, phải gần 0 (nhiễu trắng)"
    assert cf > 0.40 and cm > 0.40, f"film/mono không có cỡ hạt: {cf:.3f} / {cm:.3f}"

    # 2 · PHƯƠNG SAI MÀU — "mono" phải bằng 0 CHÍNH XÁC, không phải nhỏ.
    assert hm == 0.0, f"mono có phương sai kênh màu {hm:.3e}, phải bằng đúng 0"
    assert hf > 0.0, "film mất hẳn thành phần màu — phim màu có ba lớp thuốc nhuộm"
    assert hd > 1.5 * hf, f"digital phải nhiễu màu nặng hơn film rõ rệt: {hd:.4f} vs {hf:.4f}"

    # 3 · BÁM ĐỘ SÁNG — chỉ "film" mới yếu đi ở vùng gần cháy.
    assert tf > 2.0, f"hạt film không bám độ sáng: trung gian/gần-cháy = {tf:.2f}"
    assert 0.90 < td < 1.10, f"digital phải đều khắp, đo được {td:.2f}"
    assert 0.90 < tm < 1.10, f"mono phải đều khắp, đo được {tm:.2f}"

    # Chốt lại: ba vectơ chữ ký đôi một khác nhau ở ít nhất một chiều.
    keys = list(sig)
    for i in range(3):
        for j in range(i + 1, 3):
            a, b = sig[keys[i]], sig[keys[j]]
            assert any(abs(x - y) > 0.15 * max(abs(x), abs(y), 1e-6) for x, y in zip(a, b)), \
                f"{keys[i]} và {keys[j]} cho cùng một chữ ký: {a} vs {b}"


def test_mono_touches_no_colour_channel():
    """
    "mono" trên ảnh MÀU: ba kênh phải nhận ĐÚNG CÙNG MỘT lượng cộng thêm, từng bit.

    Bài trên đo phương sai của hiệu hai kênh trên nền xám. Bài này đo trực tiếp trên ảnh có màu,
    vì một bản cài lỡ nhân trường nhiễu theo kênh (ví dụ theo tỉ lệ độ sáng từng kênh) sẽ cho
    phương sai hiệu bằng 0 trên nền xám mà vẫn sinh màu trên ảnh thật.

    Ngưỡng 2 ULP thay vì 0 — xem `_ULP`. Ba kênh của ảnh thử có độ lớn khác nhau nên phép cộng
    float32 làm tròn khác nhau; sai lệch đo được đúng 1 ULP. Một bản cài thật sự sinh màu sẽ
    lệch cỡ 0,02 — hơn ngưỡng này 170 nghìn lần.
    """
    rng = np.random.default_rng(55)
    img = rng.random((192, 192, 3), dtype=np.float32)
    d = noise.add(img, NoiseParams(grain_kind="mono", grain_amount=90.0)) - img
    for ch, name in ((1, "lục"), (2, "đỏ")):
        e = float(np.abs(d[:, :, 0] - d[:, :, ch]).max())
        assert e <= _ULP, f"mono sinh màu: kênh lam lệch kênh {name} {e:.3e} (trần {_ULP:.3e})"


def test_unknown_kind_falls_back_to_film():
    """Chuỗi lạ từ preset cũ phải rơi về "film", không được ném và không được tắt hạt."""
    img = _flat(96, 0.5)
    d = noise.add(img, NoiseParams(grain_kind="daguerreotype", grain_amount=100.0)) - img
    ref = noise.add(img, NoiseParams(grain_kind="film", grain_amount=100.0)) - img
    assert np.array_equal(d, ref), "loại hạt lạ không rơi về film"


# =================================================================================================
# Cỡ hạt — hai bất biến quan trọng nhất của phần THÊM
# =================================================================================================


def test_grain_size_really_changes_grain_size():
    """
    `grain_size` phải đổi CỠ HẠT THẬT, đo bằng bán kính tự tương quan, và phải ĐƠN ĐIỆU.

    Đây là chỗ mà `max|Δ|` mù hoàn toàn: trường nhiễu được chuẩn hoá về độ lệch chuẩn 1 ở mọi
    `grain_size`, nên biên độ là hằng số 12,75/255 cho cả năm nấc. Một bản cài bỏ quên tham số
    này vẫn cho đúng năm con số ấy.
    """
    r = [_acorr_radius(_grain(size=s, n=768, rough=50.0).mean(axis=2))
         for s in (0.0, 25.0, 50.0, 75.0, 100.0)]
    assert all(r[i] < r[i + 1] for i in range(len(r) - 1)), \
        f"bán kính tự tương quan không tăng đơn điệu theo `grain_size`: {[round(v, 2) for v in r]}"
    assert r[-1] > 3.0 * r[0], f"khoảng chỉnh quá hẹp: {r[0]:.2f} → {r[-1]:.2f} px"


def test_grain_size_is_resolution_invariant():
    """
    BẤT BIẾN SỐ MỘT. Hạt phải trông CÙNG CỠ khi xem vừa khung ở 800 px và ở 1600 px.

    Đo bán kính tự tương quan rồi chia cho cạnh ảnh — đó chính là "hạt to bằng bao nhiêu phần
    của bức ảnh", tức là bằng bao nhiêu trên màn hình khi xem vừa khung. Hai con số phải khớp
    trong 20%.

    Hai bức dùng hai seed khác nhau (seed suy từ kích thước), nên phép so này còn chứng minh
    thêm một điều: cỡ hạt là tính chất THỐNG KÊ của trường, không phải một hình vẽ cụ thể.

    `grain_size = 60` chứ không phải mặc định 25: ở 25 thì ô lưới chỉ còn 1,9 px trên ảnh 800 px,
    và lượng tử hoá theo pixel ăn mất 10% bán kính — giới hạn vật lý, không phải lỗi. Ghi rõ ở
    docstring của `_lattice`.
    """
    frac = []
    for n in (800, 1600):
        d = _grain(size=60.0, n=n, rough=50.0).mean(axis=2)
        frac.append(_acorr_radius(d) / n)
    dev = abs(frac[1] - frac[0]) / max(frac[0], 1e-12)
    assert dev < 0.20, \
        f"cỡ hạt lệch {dev:.1%} giữa 800 và 1600 px ({frac[0] * 800:.2f} px vs {frac[1] * 1600:.2f} px)"


def test_roughness_changes_shape_not_amplitude():
    """
    `grain_roughness` đổi HÌNH của hạt, KHÔNG đổi biên độ.

    Nếu nó cũng đổi biên độ thì nó là `grain_amount` thứ hai, và người dùng có hai núm làm cùng
    một việc. Đo bằng độ nhọn (kurtosis): số mũ >1 dồn giá trị về gần 0 nên đuôi phân bố nổi lên
    — hạt thưa, mềm; số mũ <1 đẩy giá trị ra hai biên nên phân bố bẹt đi — hạt đanh, gần nhị
    phân. Kurtosis phải GIẢM đơn điệu, còn độ lệch chuẩn phải đứng yên.
    """
    std, kur = [], []
    for r in (0.0, 25.0, 50.0, 75.0, 100.0):
        d = _grain(kind="mono", size=50.0, rough=r, n=512)
        std.append(float(d.std()))
        kur.append(_kurt(d[:, :, 0]))
    spread = (max(std) - min(std)) / max(np.mean(std), 1e-12)
    assert spread < 0.02, f"roughness kéo theo biên độ, lệch {spread:.2%}: {[round(s * 255, 3) for s in std]}"
    assert all(kur[i] > kur[i + 1] for i in range(len(kur) - 1)), \
        f"độ nhọn không giảm đơn điệu theo roughness: {[round(k, 3) for k in kur]}"


def test_grain_amount_is_linear_and_calibrated():
    """Biên độ phải tỉ lệ thẳng với `grain_amount` và chạm đúng trần đã khai trong docstring."""
    s = [float(_grain(kind="mono", amount=a, n=384).std()) for a in (25.0, 50.0, 100.0)]
    assert abs(s[2] * 255 - noise.GRAIN_SIGMA * 255) < 0.15, \
        f"biên độ ở amount=100 là {s[2] * 255:.2f}/255, khai báo {noise.GRAIN_SIGMA * 255:.2f}"
    assert abs(s[1] / s[2] - 0.5) < 0.02 and abs(s[0] / s[2] - 0.25) < 0.02, \
        f"biên độ không tuyến tính theo amount: {[round(v * 255, 3) for v in s]}"


# =================================================================================================
# Hợp đồng với engine
# =================================================================================================


def test_nothing_is_clipped():
    """
    Module KHÔNG được tự kẹp biên. `reduce` chạy giữa chuỗi, nơi giá trị vượt 1,0 là HỢP LỆ.

    `pipeline` ghi rõ: kẹp đúng MỘT lần, ở bước sau khi làm nét. Kẹp sớm ở đây là cắt cụt vùng
    sáng vĩnh viễn — và triệu chứng không phải lỗi mà là "vùng cháy hơi bệt", thứ không ai truy
    ngược được tới module nhiễu.

    Cái bẫy cụ thể ở đây: `core.to_lab` kẹp đầu vào và `core.from_lab` kẹp đầu ra. Trả thẳng ảnh
    dựng lại từ Lab là dính bẫy. `reduce` trả `ảnh_vào + Δ` chính là để né nó.
    """
    img = np.full((80, 80, 3), 1.35, dtype=np.float32)
    img[:, :40] = -0.22
    for name, p in (("reduce", NoiseParams(luminance=80.0, color=80.0)),
                    ("add", NoiseParams(grain_amount=100.0)),
                    ("apply", NoiseParams(luminance=80.0, color=80.0, grain_amount=100.0))):
        out = noise.apply(img, p) if name == "apply" else (
            noise.reduce(img, p) if name == "reduce" else noise.add(img, p))
        assert float(out.max()) > 1.0, f"{name} đã kẹp trần: max = {float(out.max()):.4f}"
        assert float(out.min()) < 0.0, f"{name} đã kẹp sàn: min = {float(out.min()):.4f}"


def test_nothing_escapes_as_an_exception():
    """
    Hỏng thì trả ảnh vào, KHÔNG ném. Một bức lạ trong lô 400 tấm không được làm chết cả lượt xuất.

    Quét cả tham số ngoài dải lẫn ảnh bé đến mức mọi bán kính đều lớn hơn chính bức ảnh — đó là
    ca mà box filter và `cv2.resize` dễ nổ nhất.
    """
    wild = NoiseParams(luminance=1e9, luminance_detail=-500.0, color=float("inf"),
                       color_detail=-1.0, grain_kind="", grain_amount=9999.0,
                       grain_size=-70.0, grain_roughness=1e6)
    for n in (1, 2, 3, 7, 33):
        img = np.full((n, n, 3), 0.5, dtype=np.float32)
        out = noise.apply(img, wild)
        assert out.shape == img.shape, f"{n}×{n}: đổi cả hình dạng mảng"
        assert np.isfinite(out).all(), f"{n}×{n}: sinh ra NaN/inf"
    # Ảnh không vuông, và ảnh một hàng — hai ca hay quên.
    for shape in ((1, 64, 3), (64, 1, 3), (5, 900, 3)):
        out = noise.apply(np.full(shape, 0.4, dtype=np.float32), wild)
        assert out.shape == shape and np.isfinite(out).all(), f"{shape} hỏng"


def test_apply_is_reduce_then_add():
    """
    Thứ tự trong `apply` phải là KHỬ rồi mới THÊM.

    Đảo lại thì lớp hạt vừa rải bị chính bước khử nhiễu xoá bớt — và tệ hơn, bộ ước lượng sàn
    nhiễu của `_denoise_luma` đo phải chính lớp hạt sáng tác đó, tưởng là nhiễu cảm biến, rồi
    đội ngưỡng lên và làm phẳng luôn vân da thật. Bài này chốt thứ tự bằng đẳng thức từng bit.
    """
    rng = np.random.default_rng(77)
    img = rng.random((128, 128, 3), dtype=np.float32)
    p = NoiseParams(luminance=70.0, color=70.0, grain_amount=80.0, grain_kind="film")
    assert np.array_equal(noise.apply(img, p), noise.add(noise.reduce(img, p), p))
    assert not np.array_equal(noise.apply(img, p), noise.reduce(noise.add(img, p), p))


def test_selfguided_matches_core():
    """
    `noise._selfguided(x, r, eps)` PHẢI cho cùng kết quả với `core.guided(x, x, r, eps)`.

    Bản rút gọn tồn tại vì trường hợp tự dẫn đường bỏ được hai trong sáu phép lọc hộp — 40,2 ms
    xuống 20,3 ms mỗi kênh, và nó chạy ba lần mỗi khung. Nhưng một hàm chép lại từ hàm khác là
    một hàm sẽ TRÔI DẠT: ai đó sửa `core.guided` (đổi kiểu viền, đổi công thức `b`) và bản ở đây
    lặng lẽ giữ nguyên hành vi cũ. Phép kiểm này là dây buộc duy nhất giữa hai bản.

    Sai số cho phép 1e-5 chứ không 0: hai bản cộng cùng những số hạng theo THỨ TỰ khác nhau, và
    float32 không giao hoán về làm tròn. Đo được lệch tối đa cỡ 1e-7.
    """
    rng = np.random.default_rng(101)
    x = rng.random((200, 260), dtype=np.float32)
    x[:, 130:] += 0.4                                   # thêm một cạnh thật để `eps` có việc làm
    for r, eps in ((2, 0.0036), (7, 0.0225), (13, 0.0056)):
        a = noise._selfguided(x, r, eps)
        b = core.guided(x, x, r, eps)
        e = float(np.abs(a - b).max())
        assert e < 1e-5, f"r={r} eps={eps}: lệch {e:.2e} so với core.guided"


def test_pipeline_contract_names_exist():
    """
    `pipeline` gọi sáu tên này thẳng, và nó bọc `import` trong `try/except ImportError`.

    Nghĩa là đổi tên một hàm ở đây KHÔNG gây lỗi import — `pipeline` lặng lẽ đặt `noise = None`
    và cả nhóm nhiễu biến mất khỏi engine. UI đủ tám thanh trượt, module đủ thuật toán, kéo thì
    ảnh không đổi. Bài kiểm này là thứ duy nhất bắt được nó.
    """
    for name in ("touched", "reduces", "adds", "reduce", "add", "apply"):
        assert callable(getattr(noise, name, None)), f"thiếu `noise.{name}`"


# Phát hiện của lượt phản biện đối kháng 30/07: `np.clip(NaN) = NaN` nên tham số NaN từ preset
# hỏng (json.loads CHẤP NHẬN literal NaN) đi xuyên mọi cổng kẹp. Vá tại `core.norm`/`core.bipolar`
# (không hữu hạn → 0 = "chưa kéo") cộng chặn riêng tại các cổng so sánh trực tiếp.
def test_nan_secondary_knobs_do_not_poison():
    """Trước vá: `luminance_detail=NaN` cho 18.432/18.432 pixel NaN. Giờ NaN = về mặc định 0."""
    img = np.random.default_rng(5).random((48, 64, 3)).astype(np.float32)
    o1 = noise.reduce(img, NoiseParams(luminance=60.0, luminance_detail=float("nan")))
    o2 = noise.reduce(img, NoiseParams(color=60.0, color_detail=float("nan")))
    o3 = noise.add(img, NoiseParams(grain_amount=50.0, grain_roughness=float("nan")))
    for i, o in enumerate((o1, o2, o3), 1):
        assert np.isfinite(o).all(), f"ca {i} còn NaN"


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
