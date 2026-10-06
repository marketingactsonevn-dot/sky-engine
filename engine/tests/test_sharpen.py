"""
Bộ kiểm module làm nét.

=================================================================================================
VÌ SAO KHÔNG CÓ MỘT PHÉP `max|Δ|` NÀO Ở ĐÂY LÀM BẰNG CHỨNG "NÚM NÀY CHẠY"
=================================================================================================
Bài học đắt nhất của phiên trước: bốn bánh xe Color Grading đều cho đúng 56.10/255 dù chúng đụng
bốn vùng tông khác nhau, và một bản cài sai — cả bốn dùng CHUNG một mặt nạ — vẫn cho đúng bốn con
số ấy. `max|Δ|` không phân biệt được.

Làm nét còn dễ mắc bẫy đó hơn, vì cả bốn núm đều nhân vào cùng một lớp chi tiết. Kéo `radius`,
kéo `detail`, kéo `masking` — cả ba đều làm `max|Δ|` đổi, nên cả ba đều "có vẻ chạy". Một bản
cài trong đó `detail` chỉ là một hệ số nhân thứ hai bên cạnh `amount` sẽ qua sạch mọi phép kiểm
biên độ. Nên ở đây mỗi núm bị đo bằng ĐẠI LƯỢNG RIÊNG của nó:

    radius   → BỀ RỘNG viền, đo bằng equivalent width Σ|Δ|/max|Δ| (liên tục dưới pixel)
    detail   → PHÂN BỐ TẦN của Δ, đo bằng phần năng lượng phổ ở nửa trên dải tần
    masking  → TỈ LỆ tác động giữa vùng phẳng và vùng cạnh, không phải biên độ của từng vùng
    amount   → biên độ (chỉ ở đây `max|Δ|` mới là đại lượng đúng)

Phép đo `detail` còn kèm một ĐỐI CHỨNG ÂM tường minh: nhân Δ của detail = 100 cho đúng hệ số để
nó có cùng biên độ với Δ của detail = 0, rồi đo lại. Nếu `detail` chỉ là núm âm lượng thì hai con
số phải trùng. Xem `test_detail_shifts_the_frequency_balance`.

Chạy:  engine/.venv/bin/python tests/test_sharpen.py
"""
from __future__ import annotations

import sys
from pathlib import Path

import cv2
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from retouch import core, sharpen                       # noqa: E402
from retouch.params import SharpenParams                # noqa: E402


# =================================================================================================
# Ảnh thử và phép đo
# =================================================================================================


def _step(w: int, h: int = 8, lo: float = 0.15, hi: float = 0.85) -> np.ndarray:
    """Một cạnh bậc DỌC duy nhất, giữa khung. Ảnh đơn giản nhất còn đo được bề rộng viền."""
    a = np.full((h, w, 3), lo, dtype=np.float32)
    a[:, w // 2:] = hi
    return a


def _flat_vs_edge(size: int = 1600, seed: int = 5) -> np.ndarray:
    """
    Nửa trái PHẲNG (xám 0.5 + nhiễu σ = 1.5/255), nửa phải sọc tương phản mạnh.

    Nhiễu 1.5/255 chứ không phải 10/255: đây phải là "da mịn của một file ISO thấp", tức đúng thứ
    mà làm nét đều tay sẽ biến thành mặt rỗ. Nhiễu mạnh thì mặt nạ nào cũng bắt được nó, và phép
    kiểm mất hết ý nghĩa.
    """
    r = np.random.default_rng(seed)
    a = np.full((size, size), 0.5, dtype=np.float32)
    a[:, :size // 2] += r.standard_normal((size, size // 2)).astype(np.float32) * (1.5 / 255.0)
    bar = np.indices((size, size // 2))[1] // max(4, size * 60 // 1600) % 2
    a[:, size // 2:] = np.where(bar == 0, 0.25, 0.75)
    return np.repeat(a[:, :, None], 3, axis=2)


def _mono_noise(size: int = 2048, seed: int = 3) -> np.ndarray:
    """
    Nhiễu trắng ĐƠN SẮC quanh 0.5.

    Đơn sắc vì phép đo phổ chạy trên kênh L: ba kênh độc lập thì L nhận trung bình của chúng và
    biên độ tụt √3 lần mà không nói thêm được gì. Trắng vì phổ phẳng — đáp ứng tần số của bộ lọc
    hiện ra trực tiếp trong phổ của Δ, không phải gỡ khỏi phổ của ảnh gốc.
    """
    r = np.random.default_rng(seed)
    a = np.clip(0.5 + r.standard_normal((size, size, 3)).astype(np.float32) * 0.06, 0, 1)
    a[:] = a.mean(axis=2, keepdims=True)
    return a


def _lum(img: np.ndarray) -> np.ndarray:
    """Kênh L của Lab, thang 0..100."""
    return core.to_lab(img)[..., 0]


def _delta_l(img: np.ndarray, p: SharpenParams) -> np.ndarray:
    """Lượng thay đổi ĐỘ SÁNG mà một bộ tham số gây ra, đơn vị L."""
    return _lum(sharpen.apply(img, p)) - _lum(img)


def _eqw(profile: np.ndarray) -> float:
    """
    Bề rộng tương đương của một profile viền: Σ|Δ| / max|Δ|.

    Dùng cái này thay cho "đếm số cột vượt 5% đỉnh" là một sửa chữa BẮT BUỘC, không phải làm đẹp.
    Phép đếm cho ra số NGUYÊN: ở radius 0.5 nó trả 2 px, ở radius 1.0 trả 4 px, và giữa hai giá
    trị đó nó không phân biệt được gì. Khi so 800px với 1600px thì đúng cái nấc nguyên ấy tạo ra
    một sai lệch 33% hoàn toàn giả — bộ kiểm bất biến độ phân giải đầu tiên đỏ vì lý do đó, và
    lỗi nằm ở PHÉP ĐO chứ không ở code. Equivalent width là tích phân chia cho đỉnh nên nó liên
    tục dưới pixel, và cùng phép kiểm ấy chuyển sang lệch 0.8%.
    """
    a = np.abs(profile)
    m = float(a.max())
    return float(a.sum() / m) if m > 0 else 0.0


def _halo_width(w: int, radius: float, amount: float = 60.0) -> float:
    """Bề rộng viền nét trên ảnh cạnh bậc rộng `w`, quy về phần nghìn cạnh dài."""
    img = _step(w)
    p = SharpenParams(amount=amount, radius=radius, detail=100.0)
    return _eqw(_delta_l(img, p)[0]) / w * 1000.0


def _hf_fraction(d: np.ndarray, cut: float = 0.5) -> float:
    """
    Phần năng lượng phổ của `d` nằm trên `cut`×Nyquist.

    CHIA CHO TỔNG NĂNG LƯỢNG là toàn bộ giá trị của phép đo này: nhân `d` với một hằng số bất kỳ
    cho ra ĐÚNG cùng một con số. Nhờ vậy nó không thể bị một núm âm lượng đánh lừa.
    """
    f = np.fft.fftshift(np.fft.fft2(d.astype(np.float64)))
    power = np.abs(f) ** 2
    h, w = d.shape
    yy, xx = np.mgrid[0:h, 0:w]
    r = np.sqrt(((xx - w / 2) / (w / 2)) ** 2 + ((yy - h / 2) / (h / 2)) ** 2)
    total = float(power.sum())
    return float(power[r > cut].sum() / total) if total > 0 else 0.0


# =================================================================================================
# amount — bất biến số hai của repo
# =================================================================================================


def test_amount_zero_is_exactly_identity():
    """
    `amount = 0` ⇒ KHÔNG một pixel nào đổi, kể cả khi ba núm kia kéo hết cỡ.

    Đây là bất biến số hai của cả repo, và nó phải đúng TUYỆT ĐỐI chứ không phải "dưới một nấc
    8 bit". Chỗ dễ vỡ nằm ở vòng BGR→Lab→BGR: nó lệch tới 1.15/255 chỉ vì đi qua rồi đi về. Nếu
    `touched` tính cả `radius`/`detail`/`masking` thì một preset chỉ chạm ba núm đó sẽ kéo cả
    vòng Lab chạy và rắc đúng lượng nhiễu ấy lên ảnh — trong khi lẽ ra không có gì xảy ra.
    """
    rng = np.random.default_rng(9)
    img = rng.random((96, 96, 3), dtype=np.float32)

    for p in (SharpenParams(),
              SharpenParams(radius=3.0, detail=100.0, masking=100.0),
              SharpenParams(radius=0.5, detail=0.0, masking=50.0)):
        assert not sharpen.touched(p), f"`touched` mở bước làm nét khi amount = 0: {p}"
        err = float(np.abs(sharpen.apply(img, p) - img).max())
        assert err == 0.0, f"amount = 0 vẫn đổi ảnh {err * 255:.4f}/255 với {p}"

    assert sharpen.touched(SharpenParams(amount=1.0)), "`touched` không thấy amount = 1"


def test_amount_scales_the_peak():
    """`amount` phải đổi BIÊN ĐỘ — đại lượng riêng của nó — và gần tuyến tính ở khoảng hay dùng."""
    img = _step(1600, lo=0.35, hi=0.65)
    peak = {a: float(np.abs(_delta_l(img, SharpenParams(amount=a, radius=1.0, detail=100.0))).max())
            for a in (25.0, 50.0, 100.0, 150.0)}
    vals = [peak[a] for a in (25.0, 50.0, 100.0, 150.0)]
    assert vals == sorted(vals), f"biên độ không tăng đơn điệu theo amount: {peak}"
    ratio = peak[50.0] / peak[25.0]
    assert 1.7 < ratio < 2.3, f"gấp đôi amount phải gần gấp đôi biên độ, đo được {ratio:.2f}× ({peak})"


# =================================================================================================
# radius — đại lượng riêng là BỀ RỘNG
# =================================================================================================


def test_radius_widens_the_halo():
    """
    `radius` phải đổi BỀ RỘNG viền nét, không phải chỉ đổi độ đậm của nó.

    Đo trên ảnh có ĐÚNG MỘT cạnh bậc, nên "bề rộng vùng bị đổi" là một đại lượng không nhập
    nhằng. Một bản cài trong đó `radius` chỉ vào hệ số nhân (biên độ) sẽ cho ba bề rộng BẰNG
    NHAU và chết ở đây, dù `max|Δ|` của nó đổi rất đẹp theo thanh trượt.
    """
    w = {r: _halo_width(1600, r) for r in (0.5, 1.5, 3.0)}
    vals = [w[0.5], w[1.5], w[3.0]]
    assert vals == sorted(vals), f"bề rộng viền không tăng đơn điệu theo radius: {w}"
    for a, b in ((0.5, 1.5), (1.5, 3.0)):
        assert w[b] / w[a] > 1.3, (f"radius {a} → {b} chỉ nới viền {w[b] / w[a]:.2f} lần "
                                   f"({w[a]:.3f}‰ → {w[b]:.3f}‰) — quá ít để gọi là đổi bề rộng")


def test_sigma_follows_the_long_edge():
    """
    Bất biến số một, đo thẳng trên hàm quy đổi.

    Cặp khổ lấy từ `geometry.py`: proxy 1067×1600, xuất 5464×8192. Tỉ lệ sigma giữa hai khổ phải
    đúng bằng tỉ lệ CẠNH DÀI (8192/1600 = 5.12) với MỌI radius — nếu không thì ảnh xuất ra không
    giống ảnh vừa duyệt, lỗi nặng nhất app này có thể mắc.
    """
    assert sharpen.sigma_for((1067, 1600), 1.0) == 1.0, "radius 1.0 ở proxy phải cho đúng sigma 1 px"
    for r in (0.5, 1.0, 1.5, 2.0, 3.0):
        proxy = sharpen.sigma_for((1067, 1600), r)
        export = sharpen.sigma_for((5464, 8192), r)
        if proxy <= sharpen.SIGMA_MIN:
            continue                       # đầu mút bị sàn nuốt — xem `SIGMA_MIN`
        got = export / proxy
        assert abs(got - 5.12) < 1e-4, f"radius {r}: tỉ lệ sigma {got:.4f}, phải là 5.12"

    # Ảnh DỌC và ảnh NGANG cùng cạnh dài phải nhận cùng sigma.
    assert sharpen.sigma_for((1600, 1067), 2.0) == sharpen.sigma_for((1067, 1600), 2.0)


def test_resolution_invariance_of_halo_width():
    """
    CÙNG nội dung, CÙNG tham số, hai độ phân giải ⇒ viền nét chiếm cùng TỈ LỆ khung hình.

    Ngưỡng 15%. Kiểm ở radius 1.5 / 2.0 / 3.0 giữa 800px và 1600px, và ở radius 1.0 giữa 1600px
    và 3200px.

    VÌ SAO KHÔNG KIỂM radius 1.0 Ở CẶP 800/1600, và đây là chỗ phải nói thẳng: nó KHÔNG đạt —
    lệch 50.7%. Lý do không phải phép quy đổi sai mà là ảnh 800px không chở nổi yêu cầu: radius
    1.0 ở đó là sigma 0.5 pixel, và một lưới rời rạc không vẽ được viền rộng nửa pixel, nên bề
    rộng đo được bị sàn quanh 2 px. Bảng đầy đủ (eqw quy về ‰ cạnh dài):

            radius   800px    1600px   3200px   6400px
            1.0      2.4973   1.6575   1.6449   1.6409
            0.5      2.2500   1.2486   0.8288   0.8224

    Đọc theo đường chéo thì quy luật hiện ra: hai khổ khớp nhau khi CẢ HAI có sigma ≥ 1 px, và
    khớp rất chặt (radius 1.0 giữa 3200 và 6400 lệch 0.2%; radius 0.5 giữa 3200 và 6400 lệch
    0.8%). Nên phép kiểm này khẳng định đúng cái khẳng định được, và hàng dưới đây khoá luôn cái
    quy luật ấy lại để không ai lặng lẽ làm hỏng nó.
    """
    for r in (1.5, 2.0, 3.0):
        small, big = _halo_width(800, r), _halo_width(1600, r)
        off = abs(small - big) / big * 100.0
        assert off < 15.0, f"radius {r}: 800px {small:.4f}‰ vs 1600px {big:.4f}‰ — lệch {off:.1f}%"

    for r, (a, b) in ((1.0, (1600, 3200)), (0.5, (3200, 6400))):
        lo, hi = _halo_width(a, r), _halo_width(b, r)
        off = abs(lo - hi) / hi * 100.0
        assert off < 15.0, f"radius {r}: {a}px {lo:.4f}‰ vs {b}px {hi:.4f}‰ — lệch {off:.1f}%"


# =================================================================================================
# detail — đại lượng riêng là PHÂN BỐ TẦN
# =================================================================================================


def test_detail_shifts_the_frequency_balance():
    """
    `detail` phải đổi DẢI TẦN được làm nét, không phải cường độ.

    PHÉP ĐO. Chạy trên nhiễu trắng (phổ phẳng, nên phổ của Δ chính là đáp ứng tần số của bộ lọc),
    lấy phần năng lượng phổ của Δ nằm ở nửa trên dải tần. Đây là một TỈ LỆ, nên nhân Δ với hằng
    số nào cũng cho cùng kết quả.

    ĐỐI CHỨNG ÂM, và đây là phần khiến phép kiểm này khác một phép kiểm biên độ trá hình: lấy
    chính Δ của detail = 100, nhân cho đúng hệ số để nó có cùng độ lệch chuẩn với Δ của
    detail = 0, rồi đo lại. Một bản cài trong đó `detail` chỉ là hệ số nhân thứ hai sẽ cho hai
    con số TRÙNG NHAU sau bước chuẩn hoá đó. Bản đúng thì con số của detail = 0 vẫn thấp hơn hẳn.

    ĐO ĐƯỢC (nhiễu 2048², radius 3.0 tức sigma 3.84, amount 100): 0.021 ở detail = 0 và 0.817 ở
    detail = 100 — 39 lần, trong khi biên độ chỉ đổi 7.9 lần.
    """
    img = _mono_noise(2048)
    d0 = _delta_l(img, SharpenParams(amount=100.0, radius=3.0, detail=0.0))
    d100 = _delta_l(img, SharpenParams(amount=100.0, radius=3.0, detail=100.0))

    hf0, hf100 = _hf_fraction(d0), _hf_fraction(d100)
    assert hf100 > 0.70, f"detail = 100 phải cho hầu hết chi tiết nhỏ đi qua, đo được HF {hf100:.3f}"
    assert hf0 < 0.10, f"detail = 0 phải chặn dải tần cao, đo được HF {hf0:.3f}"
    assert hf100 / hf0 > 8.0, f"phân bố tần chỉ đổi {hf100 / hf0:.1f} lần: {hf0:.3f} → {hf100:.3f}"

    # ĐỐI CHỨNG ÂM: cùng biên độ, phân bố tần vẫn phải khác.
    scaled = d100 * float(d0.std() / d100.std())
    assert abs(scaled.std() - d0.std()) < 1e-4 * max(d0.std(), 1e-9), "chuẩn hoá biên độ hỏng"
    hf_scaled = _hf_fraction(scaled)
    assert abs(hf_scaled - hf100) < 1e-6, (f"phép đo phổ không bất biến theo tỉ lệ "
                                           f"({hf100:.6f} → {hf_scaled:.6f}) — phép đo sai, không phải code")
    assert hf_scaled / hf0 > 8.0, (f"sau khi cân bằng biên độ, detail = 0 và 100 cho cùng phân bố "
                                   f"tần ({hf0:.3f} vs {hf_scaled:.3f}) — `detail` chỉ là núm âm lượng")

    # Và núm phải ĐƠN ĐIỆU trên cả hành trình, không phải chỉ khác nhau ở hai đầu.
    prof = [_hf_fraction(_delta_l(img, SharpenParams(amount=100.0, radius=3.0, detail=t)))
            for t in (0.0, 25.0, 50.0, 100.0)]
    assert prof == sorted(prof), f"phân bố tần không tăng đơn điệu theo detail: {prof}"


def test_detail_is_not_a_second_radius():
    """
    `detail` phải đổi tần cắt TRÊN, `radius` đổi tần cắt DƯỚI — hai núm, hai việc.

    Bản đầu tiên cho `detail` chỉnh thẳng sigma (σ_eff = σ·(2 − t)) và bộ kiểm phổ ở trên vẫn
    xanh, vì đổi sigma dĩ nhiên cũng đổi phổ. Cái phân biệt được hai bản là BỀ RỘNG VIỀN: bản
    hỏng nới viền 1.81 lần khi kéo `detail` (3.90 px → 7.05 px) — tức nó đang làm lại việc của
    `radius`. Bản đúng phải giữ bề rộng gần như nguyên, vì tần cắt dưới không đổi.
    """
    img = _step(1600)
    w = {t: _eqw(_delta_l(img, SharpenParams(amount=60.0, radius=2.0, detail=t))[0])
         for t in (0.0, 100.0)}
    drift = max(w.values()) / min(w.values())
    assert drift < 1.5, (f"kéo `detail` nới bề rộng viền {drift:.2f} lần "
                         f"({w[0.0]:.2f} px → {w[100.0]:.2f} px) — nó đang làm việc của `radius`")


# =================================================================================================
# masking — đại lượng riêng là TỈ LỆ giữa hai vùng
# =================================================================================================


def test_masking_hides_flat_areas():
    """
    `masking` phải CHE vùng phẳng, và phép đo phải là TỈ LỆ giữa hai vùng chứ không phải biên độ.

    Vì sao tỉ lệ: một bản cài trong đó `masking` chỉ hạ cường độ toàn ảnh cũng làm biên độ ở vùng
    phẳng tụt xuống, và một phép kiểm đo riêng vùng phẳng sẽ xanh. Chỉ khi chia cho vùng cạnh mới
    lộ ra rằng bản ấy hạ cả hai bằng nhau. Bởi vậy phép kiểm này khẳng định CẢ HAI vế: tỉ lệ sụp,
    mà vùng cạnh gần như đứng yên.
    """
    img = _flat_vs_edge(1600)
    half = 800
    stat = {}
    for mk in (0.0, 100.0):
        d = np.abs(_delta_l(img, SharpenParams(amount=100.0, radius=1.0, detail=50.0, masking=mk)))
        stat[mk] = (float(d[:, :half].mean()), float(d[:, half:].mean()))

    r0 = stat[0.0][0] / stat[0.0][1]
    r1 = stat[100.0][0] / stat[100.0][1]
    assert r0 / r1 > 50.0, (f"masking chỉ hạ tỉ lệ phẳng/cạnh {r0 / r1:.1f} lần "
                            f"({r0:.6f} → {r1:.6f}) — chưa đủ để gọi là che vùng phẳng")

    flat_drop = stat[0.0][0] / stat[100.0][0]
    edge_drop = stat[0.0][1] / stat[100.0][1]
    assert flat_drop > 100.0, f"vùng phẳng chỉ tụt {flat_drop:.1f} lần"
    assert edge_drop < 2.0, (f"vùng CẠNH cũng tụt {edge_drop:.1f} lần — `masking` đang hạ âm lượng "
                             f"toàn ảnh chứ không phải che vùng phẳng")


def test_masking_is_monotone_across_the_travel():
    """
    Tỉ lệ phẳng/cạnh phải giảm ĐƠN ĐIỆU trên cả hành trình, không phải chỉ khác nhau ở hai đầu.

    Bản dựng mặt nạ bằng `smoothstep(lo, hi)` đạt hai đầu rất đẹp nhưng sụp hết ngay ở masking
    = 25 rồi đi ngang — vùng phẳng có độ mạnh cạnh ≈ 0.005 nên mọi ngưỡng dưới đều đã nằm trên
    nó. Núm biến thành công tắc ở một phần tư hành trình, và phép kiểm hai đầu KHÔNG bắt được.
    """
    img = _flat_vs_edge(1600)
    half = 800
    ratio = []
    for mk in (0.0, 25.0, 50.0, 75.0, 100.0):
        d = np.abs(_delta_l(img, SharpenParams(amount=100.0, radius=1.0, detail=50.0, masking=mk)))
        ratio.append(float(d[:, :half].mean()) / float(d[:, half:].mean()))
    assert ratio == sorted(ratio, reverse=True), f"tỉ lệ không giảm đơn điệu theo masking: {ratio}"
    for i in range(1, 4):
        assert ratio[i] / ratio[i + 1] > 1.2, (f"nấc masking {i * 25}→{(i + 1) * 25} gần như không "
                                               f"đổi gì ({ratio[i]:.6f} → {ratio[i + 1]:.6f})")


def test_masked_flat_area_is_bit_exact():
    """
    Ở `masking = 100`, vùng phẳng xa cạnh phải đổi ĐÚNG 0 — từng bit, không phải "dưới ngưỡng".

    Đây là thứ công thức hiệu trong `apply` sinh ra để có. Bản viết thẳng (`to_lab → sửa L →
    from_lab`) không đạt nổi: chỉ riêng vòng đổi không gian màu đã rắc tới 1.15/255 lên mọi pixel,
    kể cả pixel mà mặt nạ che kín. Núm `masking` hứa "không đụng tới da"; hoặc nó đúng từng bit,
    hoặc nó là một lời hứa gần đúng.
    """
    img = np.full((256, 256, 3), 0.5, dtype=np.float32)
    img[:, 128:] = 0.9
    out = sharpen.apply(img, SharpenParams(amount=150.0, radius=1.0, masking=100.0))
    far = np.abs(out[:, :100] - img[:, :100]).max()
    assert float(far) == 0.0, f"vùng phẳng xa cạnh vẫn đổi {float(far) * 255:.4f}/255"
    assert float(np.abs(out - img).max()) > 0.0, "không đổi gì cả — cạnh cũng phải được làm nét"


def _contrast_bands(size: int = 1600) -> np.ndarray:
    """
    Tám dải tương phản từ 0.03 đến 0.60 quanh xám 0.5 — ảnh thử BẤT BIẾN TỈ LỆ.

    Không có nhiễu, và đó là điểm mấu chốt. Nhiễu KHÔNG phải nội dung bất biến tỉ lệ: thu nhỏ
    hai lần thì biên độ nhiễu tự giảm, nên một phép kiểm bất biến độ phân giải dùng ảnh nhiễu sẽ
    đo lẫn cả cái đó vào và cho ra một con số không kết luận được gì. Dải tương phản thì thu nhỏ
    bao nhiêu vẫn là đúng ngần ấy tương phản.

    Tám mức chứ không phải một: mặt nạ phải nhận cả một PHỔ giá trị giữa 0 và 1 thì phép so mới
    có nghĩa. Một cạnh duy nhất, tương phản mạnh, sẽ bão hoà mặt nạ về 1.0 ở cả hai độ phân giải
    và mọi bản cài sai đều qua.
    """
    a = np.full((size, size), 0.5, dtype=np.float32)
    step = size // 8
    for i, c in enumerate((0.03, 0.06, 0.10, 0.16, 0.24, 0.34, 0.46, 0.60)):
        a[:, i * step:(i + 1) * step] = 0.5 + (c if i % 2 == 0 else -c)
    return np.repeat(a[:, :, None], 3, axis=2)


def test_masking_is_resolution_invariant():
    """
    CÙNG nội dung ở hai độ phân giải ⇒ `masking` phải cho CÙNG một mặt nạ.

    Đây là bất biến số một áp cho núm `masking`, và nó là phép kiểm mà bộ này thiếu ở vòng đầu:
    thay `edge_mask` bằng một bản dựng trên `cv2.Sobel` 3×3 cố định thì mọi phép kiểm khác vẫn
    xanh — mặt nạ vẫn che vùng phẳng, vẫn đơn điệu, vẫn đúng ở một độ phân giải. Cái hỏng chỉ
    lộ ra khi so HAI độ phân giải.

    Ảnh 1600² được THU NHỎ về 800² chứ không dựng lại bằng cùng công thức, để nội dung thật sự
    là một. Đo giá trị trung bình của mặt nạ:

        masking      đạo hàm Gaussian (bản này)    Sobel 3×3 cố định
        25           0.1% lệch                     88.2% lệch
        50           0.6%                         132.8%
        75           1.7%                         155.4%
    """
    big = _contrast_bands(1600)
    small = cv2.resize(big, (800, 800), interpolation=cv2.INTER_AREA)
    for mk in (25.0, 50.0, 75.0):
        vals = []
        for img in (small, big):
            l = _lum(img) * 0.01
            m = sharpen.edge_mask(l, sharpen.sigma_for(img.shape, 2.0), mk)
            assert m is not None, "masking > 0 phải trả về mặt nạ"
            assert 0.0 <= float(m.min()) and float(m.max()) <= 1.0, "mặt nạ ra ngoài 0..1"
            vals.append(float(m.mean()))
        off = abs(vals[0] - vals[1]) / vals[1] * 100.0
        assert off < 15.0, (f"masking = {mk}: mặt nạ trung bình 800px {vals[0]:.6f} vs "
                            f"1600px {vals[1]:.6f} — lệch {off:.1f}%")

    # Và mặt nạ phải nhận cả một phổ giá trị, nếu không phép so trên là so hai hằng số.
    m = sharpen.edge_mask(_lum(big) * 0.01, sharpen.sigma_for(big.shape, 2.0), 50.0)
    assert float(m.min()) < 0.05 and float(m.max()) > 0.9, \
        f"mặt nạ không trải hết 0..1 ({float(m.min()):.3f}..{float(m.max()):.3f}) — ảnh thử vô dụng"


def test_masking_zero_means_no_mask():
    """`masking = 0` phải trả `None`, không phải một mảng toàn 1.0 — đỡ hẳn một lượt nhân toàn ảnh."""
    l = _lum(_step(512)) * 0.01
    assert sharpen.edge_mask(l, 1.0, 0.0) is None
    assert sharpen.edge_mask(l, 1.0, 1.0) is not None


def test_edge_measure_is_scale_free():
    """
    Phép đo độ mạnh cạnh phải cho CÙNG con số ở mọi sigma — đây là gốc của bất biến độ phân giải
    cho núm `masking`.

    Đạo hàm Gaussian chuẩn hoá gamma = 1 của một cạnh bậc biên độ H cho đỉnh H/√(2π) không phụ
    thuộc sigma. Nếu ai đó thay nó bằng `cv2.Sobel` (nhân 3×3 CỐ ĐỊNH) thì đỉnh tụt tỉ lệ nghịch
    với sigma, và cùng một thanh trượt sẽ cho hai mặt nạ khác nhau ở preview và ở bản xuất —
    đo được lệch 7.31 lần giữa 800px và 1600px trên cùng nội dung.
    """
    img = _step(1600, 16, 0.25, 0.75)
    l = _lum(img) * 0.01
    h = float(l.max() - l.min())
    peaks = []
    for radius in (1.0, 2.0, 3.0):
        s = sharpen.sigma_for(img.shape, radius) * sharpen.MASK_SCALE
        g, g1 = sharpen._dog_kernels(s)
        b = cv2.BORDER_REPLICATE
        gx = cv2.sepFilter2D(l, cv2.CV_32F, g1, g, borderType=b)
        gy = cv2.sepFilter2D(l, cv2.CV_32F, g, g1, borderType=b)
        peaks.append(float((cv2.magnitude(gx, gy) * s).max()))
    spread = max(peaks) / min(peaks)
    assert spread < 1.10, f"đỉnh gradient trôi {spread:.3f} lần theo sigma: {peaks}"
    want = h / np.sqrt(2.0 * np.pi)
    assert abs(peaks[-1] - want) / want < 0.05, f"đỉnh {peaks[-1]:.4f}, lý thuyết H/√(2π) = {want:.4f}"


# =================================================================================================
# Chỉ đụng kênh sáng
# =================================================================================================


def test_only_the_lightness_channel_moves():
    """
    Kênh a*/b* của Lab KHÔNG được đổi.

    Đo so với SÀN của chính phép đổi không gian màu: chỉ `to_lab` rồi `from_lab`, không sửa gì,
    đã làm a* lệch 0.1719 trên ảnh này. Nên khẳng định đúng đắn không phải "a* không đổi chút
    nào" — điều đó không đo được — mà là "a* đổi ít hơn cái sàn ấy". Bản làm nét ba kênh BGR thì
    vượt hẳn: 1.4688, tức gấp 8.5 lần sàn.
    """
    img = np.zeros((16, 400, 3), dtype=np.float32)
    img[:, :200] = (0.12, 0.16, 0.72)      # BGR — đỏ
    img[:, 200:] = (0.14, 0.62, 0.18)      # BGR — lục
    lab_in = core.to_lab(img)

    floor = core.to_lab(core.from_lab(core.to_lab(img)))
    p = SharpenParams(amount=100.0, radius=1.0, detail=100.0)
    mine = core.to_lab(sharpen.apply(img, p))
    sigma = sharpen.sigma_for(img.shape, 1.0)
    naive = core.to_lab(np.clip(img + 1.25 * (img - sharpen._gauss(img, sigma)), 0, 1))

    for ch, name in ((1, "a*"), (2, "b*")):
        f = float(np.abs(floor[..., ch] - lab_in[..., ch]).max())
        m = float(np.abs(mine[..., ch] - lab_in[..., ch]).max())
        n = float(np.abs(naive[..., ch] - lab_in[..., ch]).max())
        assert m <= f + 1e-6, f"{name} lệch {m:.4f}, vượt sàn vòng Lab {f:.4f}"
        assert n > 4.0 * max(f, 1e-6), (f"đối chứng hỏng: bản ba kênh chỉ lệch {name} {n:.4f}, "
                                        f"không đủ khác sàn {f:.4f} để phép kiểm có nghĩa")

    # Và L thì PHẢI đổi — nếu không thì "a*/b* đứng yên" chỉ nghĩa là không làm gì cả.
    assert float(np.abs(mine[..., 0] - lab_in[..., 0]).max()) > 0.2, "kênh L không đổi gì"


# =================================================================================================
# Chống halo, headroom, và các kiểu hỏng
# =================================================================================================


def test_soft_clamp_shape():
    """
    Kẹp mềm: ĐỒNG NHẤT dưới đầu gối, đơn điệu, và không bao giờ vượt trần.

    Vế "đồng nhất dưới đầu gối" là vế quan trọng nhất — nó là lý do không dùng `tanh`. Chi tiết
    nhỏ trên da có biên độ quanh 0.05 (thang L đã chuẩn hoá); `tanh` trả 0.0473 ở đó, tức bào mất
    5.4% của mọi chi tiết nhỏ trong ảnh chỉ để chặn halo ở vài trăm pixel trên cạnh mạnh.
    """
    lim = sharpen.HALO_LIMIT
    knee = sharpen.HALO_KNEE * lim

    # ĐỒNG NHẤT dưới đầu gối — không phải "gần đồng nhất".
    x = np.linspace(-knee, knee, 100001, dtype=np.float32)
    assert float(np.abs(sharpen._soft_clamp(x, lim) - x).max()) == 0.0, \
        "dưới đầu gối phải là đồng nhất TUYỆT ĐỐI (đây là lý do không dùng tanh)"

    # ĐƠN ĐIỆU NGHIÊM NGẶT. Đây là phép so phân biệt "kẹp MỀM" với `np.clip`, và nó là phép duy
    # nhất làm được việc đó: clip cứng qua hết mọi khẳng định khác — nó cũng đồng nhất dưới đầu
    # gối, cũng không vượt trần — nhưng nó tạo ra một CAO NGUYÊN, tức `diff` bằng đúng 0 trên cả
    # một dải. Đo được: `np.clip` cho min(diff) = 0.000e+00, bản kẹp mềm cho 4.336e-06.
    # Đơn điệu nghiêm ngặt cũng là thứ chặn đảo tương phản ở đỉnh viền.
    x = np.linspace(-3.0 * lim, 3.0 * lim, 4001, dtype=np.float32)
    y = sharpen._soft_clamp(x, lim)
    step = float(np.diff(y).min())
    assert step > 0.0, f"hàm kẹp có cao nguyên (min(diff) = {step:.3e}) — đó là clip CỨNG"
    assert not np.isnan(y).any() and not np.isinf(y).any()
    assert float(sharpen._soft_clamp(np.float32([0.0]), lim)[0]) == 0.0

    # TRẦN, kể cả ở biên độ vô lý. Dạng `a − over²/(span+over)` (đại số thì tương đương) trả
    # 0.125 ở x = 1e6 vì trừ hai số gần bằng nhau — vượt trần 0.12. Xem `_soft_clamp`.
    for probe in (1.0, 1e3, 1e6):
        got = float(sharpen._soft_clamp(np.float32([probe]), lim)[0])
        assert got <= lim, f"x = {probe:g} cho {got:.8f}, vượt trần {lim}"
        assert got > knee, f"x = {probe:g} cho {got:.8f}, tụt xuống dưới cả đầu gối"


def test_halo_clamp_limits_the_peak():
    """
    Ở cạnh tương phản cao, lượng nét cộng vào phải bị chặn — và chặn MỀM.

    Đo trên cạnh 0.15↔0.85, so với bản đặt `HALO_LIMIT` vô hạn:

            amount    25       50       100      150
            có kẹp    6.68 L   9.63 L   10.84 L  11.19 L
            không     6.68 L  13.42 L   15.12 L  15.12 L

    Ở amount 25 hai hàng trùng nhau tuyệt đối: bộ kẹp chưa tồn tại ở biên độ chi tiết bình
    thường. Nó chỉ vào cuộc từ amount 50 trở lên.
    """
    img = _step(1600)
    keep = sharpen.HALO_LIMIT
    try:
        low = SharpenParams(amount=25.0, radius=1.0, detail=100.0)
        high = SharpenParams(amount=150.0, radius=1.0, detail=100.0)
        on_low = float(np.abs(_delta_l(img, low)).max())
        on_high = float(np.abs(_delta_l(img, high)).max())
        sharpen.HALO_LIMIT = 1e9
        off_low = float(np.abs(_delta_l(img, low)).max())
        off_high = float(np.abs(_delta_l(img, high)).max())
    finally:
        sharpen.HALO_LIMIT = keep

    assert on_low == off_low, f"kẹp đã đụng vào biên độ nhỏ: {on_low:.3f} vs {off_low:.3f} L"
    assert on_high < off_high * 0.85, f"kẹp không chặn được đỉnh: {on_high:.2f} vs {off_high:.2f} L"
    assert on_high < keep * 100.0 * 1.02, f"đỉnh {on_high:.2f} L vượt trần {keep * 100.0:.2f} L"


def test_headroom_is_not_clipped():
    """
    Ảnh vào vượt biên 0..1 phải đi qua NGUYÊN VẸN phần vượt — module không được clip giữa chuỗi.

    `pipeline` kẹp đúng MỘT lần ở cuối, và ghi rõ lý do: bước chỉnh màu đẩy giá trị vượt 1.0 một
    cách hợp lệ, kẹp giữa chuỗi là cắt cụt vùng sáng vĩnh viễn. `sharpen` tình cờ đứng ngay trước
    lượt kẹp ấy, nhưng module không có quyền dựa vào vị trí của mình trong chuỗi.
    """
    rng = np.random.default_rng(4)
    img = rng.random((128, 128, 3), dtype=np.float32) * 1.4 - 0.2
    out = sharpen.apply(img, SharpenParams(amount=100.0, radius=1.0))
    assert float(out.max()) > 1.15, f"vùng sáng bị cắt cụt: max {float(out.max()):.4f}"
    assert float(out.min()) < -0.15, f"vùng tối bị cắt cụt: min {float(out.min()):.4f}"
    assert not np.isnan(out).any()


def test_no_nan_on_hostile_inputs():
    """Không NaN, không Inf, và không ném — với mọi thứ có thể rơi vào đây."""
    cases = {
        "đen tuyền": np.zeros((64, 64, 3), np.float32),
        "trắng tuyền": np.ones((64, 64, 3), np.float32),
        "nửa đen nửa trắng": np.concatenate(
            [np.zeros((32, 64, 3), np.float32), np.ones((32, 64, 3), np.float32)]),
        "một dòng": np.random.default_rng(1).random((1, 64, 3), dtype=np.float32),
        "một cột": np.random.default_rng(2).random((64, 1, 3), dtype=np.float32),
        "3×3": np.random.default_rng(3).random((3, 3, 3), dtype=np.float32),
    }
    p = SharpenParams(amount=150.0, radius=3.0, detail=100.0, masking=100.0)
    for name, img in cases.items():
        out = sharpen.apply(img, p)
        assert out.shape == img.shape, f"{name}: đổi khổ {img.shape} → {out.shape}"
        assert not np.isnan(out).any(), f"{name}: sinh NaN"
        assert not np.isinf(out).any(), f"{name}: sinh Inf"

    # Tham số ngoài miền hợp đồng phải bị kẹp, không được làm hỏng.
    img = np.random.default_rng(5).random((64, 64, 3), dtype=np.float32)
    for p in (SharpenParams(amount=1e9, radius=1e9, detail=1e9, masking=1e9),
              SharpenParams(amount=50.0, radius=-5.0, detail=-20.0, masking=-30.0)):
        out = sharpen.apply(img, p)
        assert not np.isnan(out).any() and not np.isinf(out).any(), f"tham số {p} sinh NaN/Inf"


def test_failures_return_the_input():
    """
    Hỏng thì trả lại ảnh vào, KHÔNG ném.

    Cùng lý do `grading.load_cube` trả `None` thay vì ném: người dùng còn 40 thanh trượt khác
    đang đúng, không có lý do gì để hỏng cả lần render vì một bước làm nét.
    """
    p = SharpenParams(amount=100.0)
    assert sharpen.apply(None, p) is None
    grey = np.random.default_rng(6).random((32, 32), dtype=np.float32)      # 2 chiều, không phải BGR
    assert sharpen.apply(grey, p) is grey
    four = np.random.default_rng(7).random((32, 32, 4), dtype=np.float32)   # có kênh alpha
    assert sharpen.apply(four, p) is four
    img = np.random.default_rng(8).random((32, 32, 3), dtype=np.float32)
    assert sharpen.apply(img, None) is img


def test_input_is_never_modified_in_place():
    """Quy ước bất di bất dịch số ba của `core`: không module nào sửa ảnh đầu vào tại chỗ."""
    img = _flat_vs_edge(256)
    before = img.copy()
    out = sharpen.apply(img, SharpenParams(amount=120.0, radius=2.0, detail=40.0, masking=60.0))
    assert float(np.abs(img - before).max()) == 0.0, "ảnh đầu vào bị sửa tại chỗ"
    assert out is not img


# Phát hiện của lượt phản biện đối kháng 30/07: `np.clip(NaN) = NaN` nên tham số NaN từ preset
# hỏng (json.loads CHẤP NHẬN literal NaN) đi xuyên mọi cổng kẹp. Vá tại `core.norm`/`core.bipolar`
# (không hữu hạn → 0 = "chưa kéo") cộng chặn riêng tại các cổng so sánh trực tiếp.
def test_nan_secondary_knobs_do_not_poison():
    """`detail/masking = NaN` khi amount>0: đầu ra hữu hạn và không phải rác biên độ."""
    img = np.random.default_rng(3).random((60, 80, 3)).astype(np.float32)
    for kw in ({"detail": float("nan")}, {"masking": float("nan")}, {"radius": float("nan")}):
        out = sharpen.apply(img, SharpenParams(amount=60.0, **kw))
        assert np.isfinite(out).all(), f"NaN lọt ra với {kw}"
        assert float(np.abs(out).max()) < 4.0, f"biên độ rác với {kw}"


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
