"""
Levels, Curves, HSL và Selective Color — bốn công cụ chỉnh màu KIỂU PHOTOSHOP.

Khác `color.py` ở một điểm bản chất: `color.py` là Camera Raw, làm việc trên ánh sáng TUYẾN
TÍNH và mọi thanh trượt của nó mô tả một đại lượng vật lý (khẩu sáng, nhiệt độ màu). Bốn công cụ
ở đây làm việc trên dữ liệu ĐÃ MÃ HOÁ GAMMA và mọi tham số của chúng mô tả cái mà người dùng
NHÌN THẤY: "điểm đen ở 20" nghĩa là mức 20 trên thang 0..255 của biểu đồ đang hiện trên màn
hình, "điểm điều khiển ở (0.25, 0.35)" nghĩa là đúng chỗ đó trên ô vuông đường cong.

Chạy Levels trong không gian tuyến tính thì `gamma = 1.0` không còn là phép đồng nhất và người
dùng kéo một nấc đã thấy ảnh nhảy — số của Photoshop chỉ có nghĩa trong không gian của Photoshop.
Đó là lý do cả bốn bước này nằm SAU `core.gamma()` ở cuối `color.apply`, chứ không xen vào giữa
chuỗi tuyến tính.

=================================================================================================
BA QUYẾT ĐỊNH KỸ THUẬT
=================================================================================================

**1. Levels và Curves gộp thành MỘT bảng tra duy nhất.**
Cả hai đều là hàm vô hướng theo từng kênh — `out = f(in)` — nên chúng hợp thành được. Dựng một
LUT 65536 nấc rồi tra một lần rẻ hơn hẳn chạy hai phép trên toàn ảnh, và rẻ hơn RẤT nhiều so với
đánh giá spline trên từng pixel. Đo trên ảnh demo ở 1600×1067 (1.7 MP), ba lần chạy riêng biệt:
đúng phép chỉnh đó đánh giá trên từng pixel tốn 325–370 ms, qua LUT tốn 28–35 ms — nhanh gấp
9.3 đến 11.0 lần. Xem `build_lut`.

**2. Đường cong dùng spline ĐƠN ĐIỆU (Fritsch–Carlson), không phải cubic tự nhiên.**
Cubic tự nhiên vọt lố giữa hai điểm điều khiển. Trên đường cong tông, vọt lố nghĩa là ở chỗ người
dùng vừa vẽ một đoạn dốc lên êm ái thì ảnh lại có một vệt SÁNG HƠN cả hai đầu, hoặc một mảng bị
nghẽn đen — quầng sáng và vùng chết xuất hiện từ hư không. Đo trên bộ điểm
[(0,0), (0.5,0.05), (0.75,0.9), (1,1)] — một đường chữ S mạnh, hoàn toàn dựng được bằng ba cú kéo
chuột: cubic tự nhiên vọt lên 1.038 (vượt trần 9.7/255) và TỤT xuống −0.243 (thủng đáy 61.9/255,
tức gần một phần tư dải bị nghẽn thành đen tuyệt đối), với 38.7% miền x chạy NGƯỢC chiều đường
người dùng vẽ. Spline đơn điệu trên cùng bộ điểm: nằm gọn trong [0.000, 1.000] và 0% miền đi
ngược. Xem `_tangents`.

**3. Dải màu của HSL là trọng số MỀM và cộng lại bằng 1.**
Chia sắc độ thành tám ô cứng thì ở đúng ranh giới hai ô, hai thanh trượt khác nhau chạm nhau đột
ngột — trên một dải chuyển màu êm như da người hay bầu trời, chỗ đó hiện thành một đường. Ở đây
tám dải là một PHÂN HOẠCH ĐƠN VỊ: mỗi sắc độ chỉ nằm giữa hai tâm dải liền kề, trộn bằng
`smoothstep`, nên tổng trọng số bằng đúng 1.0 ở MỌI sắc độ và không có bậc nào cả.

=================================================================================================
PREVIEW ↔ EXPORT
=================================================================================================
Cả bốn công cụ ở đây là phép TỪNG PIXEL: không có bán kính, không có offset, nên không có gì để
quy theo tỉ lệ ảnh và không có gì lệch được giữa proxy và ảnh gốc. Đo trên ảnh demo 5464×8192,
so preview 1600px với ảnh xuất thu về cùng cỡ, đã trừ nền do chính phép thu nhỏ sinh ra (0.247/255):

    Levels affine (gamma=1)   drift 0.0000/255   ← BẰNG KHÔNG, đúng bằng số
    Levels gamma 1.4          drift 0.0266/255   (0.17% biên độ hiệu ứng)
    Đường cong chữ S          drift 0.0542/255   (0.48%)
    HSL                       drift 0.0543/255   (1.55%)
    Selective Color           drift 0.0005/255   (0.02%)

Con số 0.0000 của trường hợp affine là bằng chứng thẳng: phần dư ở các dòng dưới KHÔNG phải do
tham số nào đó tính theo pixel, mà là hệ quả toán học của việc `thu nhỏ ∘ f ≠ f ∘ thu nhỏ` với
mọi `f` phi tuyến — thu nhỏ là lấy trung bình, và trung bình không giao hoán với hàm phi tuyến.
Không có cách nào khử nó, và ở mức nửa phần trăm biên độ thì cũng không cần.
"""

from __future__ import annotations

import dataclasses

import cv2
import numpy as np

from . import core
from .params import CurveParams, HSLParams, LevelsParams, SelectiveColorParams

# =================================================================================================
# Hằng số
# =================================================================================================

#: Số nấc của bảng tra Levels+Curves. 65536 chứ không phải 256, và đây không phải sự cầu toàn:
#: bảng 256 nấc lượng tử hoá đầu ra về đúng 8 bit, mà sau bước này còn HSL và Selective Color
#: chạy tiếp — sai số 8 bit đi qua một phép nhân độ rực sẽ nở ra thành vệt bậc (banding) trên nền
#: chuyển màu.
#:
#: Đo sai số so với đánh giá trực tiếp, trên đầu vào float LIÊN TỤC (phải đo trên dữ liệu liên
#: tục: ảnh JPEG vào engine đã là bội của 1/255, nên bảng 256 nấc trả về sai số 0 một cách giả
#: tạo và phép đo không nói lên điều gì): 256 nấc lệch 0.763/255, 1024 nấc 0.190/255, 4096 nấc
#: 0.051/255, 16384 nấc 0.017/255, 65536 nấc 0.005/255.
#:
#: Và bảng lớn KHÔNG tốn thêm gì: đo được 23.6 ms ở 256 nấc, 23.6 ms ở 4096, 23.7 ms ở 65536 —
#: nút cổ chai là phép gom ngẫu nhiên 5.1 triệu phần tử, không phải kích thước bảng.
LUT_SIZE = 65536

#: Dưới ngưỡng này coi bảng tra là phép đồng nhất và BỎ HẲN bước tra bảng.
#: Bắt buộc phải có: bản thân phép tra bảng lượng tử hoá đầu vào về 16 bit, nên nếu vẫn chạy nó
#: với một bảng đồng nhất thì "preset rỗng đổi 0 pixel" sẽ thành "preset rỗng đổi 0.00002/255" —
#: vô hình với mắt nhưng làm hỏng đúng bất biến «preset rỗng = ảnh gốc»
#: (`tests/test_bat_bien_du_an.py`).
#: Ngưỡng 1e-6 trên thang 0..1 tức 0.00026 mức của thang 255 — thấp hơn nhiễu làm tròn của phép
#: đánh giá Hermite vài bậc, nhưng vẫn nhỏ hơn nấc nhỏ nhất mà UI cho phép kéo hàng nghìn lần.
_IDENTITY_EPS = 1e-6

#: Hai điểm điều khiển gần nhau hơn mức này coi như một điểm. Kéo chồng hai điểm là thao tác
#: BÌNH THƯỜNG trong mọi UI đường cong; không gộp thì `h = x[k+1] - x[k]` bằng 0 và cả bảng tra
#: thành NaN — tức toàn ảnh đen, từ một cú kéo chuột hợp lệ.
_X_EPS = 1e-4

#: Bề rộng tối thiểu giữa in_black và in_white, trên thang 0..1. Cùng lý do như `_X_EPS`.
_MIN_SPAN = 1.0 / 255.0

#: Kênh BGR (OpenCV) ứng với tên kênh trong preset.
_CHANNEL = {"b": 0, "g": 1, "r": 2}


# =================================================================================================
# Spline đơn điệu (Fritsch–Carlson / PCHIP)
# =================================================================================================


def _sanitize(points) -> tuple[np.ndarray, np.ndarray] | None:
    """
    Danh sách phẳng [x0,y0,x1,y1,...] → hai mảng x, y đã sắp xếp và gộp trùng.

    Bốn thứ phải chịu được, vì cả bốn đều sinh ra từ thao tác kéo chuột hợp lệ:
      · điểm không theo thứ tự x  — người dùng kéo một điểm vượt qua điểm bên cạnh
      · hai điểm trùng x          — kéo chồng lên nhau; xem `_X_EPS`
      · toạ độ ra ngoài 0..1      — kéo vượt mép ô vuông
      · danh sách lẻ phần tử      — preset hỏng hoặc do bản cũ ghi ra

    Trả về None nếu còn dưới hai điểm phân biệt, tức là không dựng nổi đường cong.
    """
    a = np.asarray(points, dtype=np.float64).ravel()
    a = a[: (a.size // 2) * 2]
    if a.size < 4:
        return None

    xs = np.clip(a[0::2], 0.0, 1.0)
    ys = np.clip(a[1::2], 0.0, 1.0)
    order = np.argsort(xs, kind="stable")
    xs, ys = xs[order], ys[order]

    # Gộp cụm điểm trùng x thành một điểm ở trung bình y. Lấy trung bình chứ không lấy điểm đầu:
    # khi người dùng kéo điểm A chồng lên điểm B, đường cong phải đi qua chỗ giữa hai điểm chứ
    # không nhảy về vị trí cũ của một trong hai.
    kx: list[float] = []
    ky: list[float] = []
    i = 0
    while i < xs.size:
        j = i
        while j + 1 < xs.size and xs[j + 1] - xs[i] <= _X_EPS:
            j += 1
        kx.append(float(xs[i:j + 1].mean()))
        ky.append(float(ys[i:j + 1].mean()))
        i = j + 1

    if len(kx) < 2:
        return None
    return np.array(kx, dtype=np.float64), np.array(ky, dtype=np.float64)


def _edge_tangent(h0: float, h1: float, d0: float, d1: float) -> float:
    """
    Độ dốc ở điểm ĐẦU MÚT, công thức ba điểm có chốt (Fritsch–Carlson 1980, mục 4).

    Ở hai đầu không có điểm bên kia để lấy trung bình, nên phải ngoại suy — và ngoại suy chính là
    chỗ đường cong dễ vọt lố nhất. Hai chốt: nếu độ dốc ngoại suy ra NGƯỢC chiều với đoạn đầu tiên
    thì ép về 0 (đầu mút thành điểm cực trị phẳng, không phải một cú vọt), và nếu nó dốc hơn ba
    lần đoạn đầu tiên trong khi đường cong đang đổi chiều thì kẹp ở đúng ba lần.
    """
    m = ((2.0 * h0 + h1) * d0 - h0 * d1) / (h0 + h1)
    if np.sign(m) != np.sign(d0):
        return 0.0
    if np.sign(d0) != np.sign(d1) and abs(m) > 3.0 * abs(d0):
        return 3.0 * d0
    return float(m)


def _tangents(x: np.ndarray, y: np.ndarray) -> np.ndarray:
    """
    Độ dốc tại mỗi điểm điều khiển sao cho spline Hermite KHÔNG BAO GIỜ vọt lố.

    Hai lớp bảo đảm, và giữ cả hai là cố ý:

    1. **Trung bình điều hoà có trọng số** cho các điểm bên trong. Trung bình CỘNG
       `(d[k-1]+d[k])/2` — thứ mà cubic Catmull-Rom dùng — không đơn điệu: nếu một đoạn gần
       phẳng nằm cạnh một đoạn rất dốc, trung bình cộng cho điểm chung một độ dốc lớn hơn nhiều
       lần độ dốc của đoạn phẳng, và spline phải vọt lên rồi vòng xuống mới nối được. Trung bình
       điều hoà bị chi phối bởi số NHỎ hơn, nên đoạn phẳng luôn thắng. Tại điểm đổi chiều
       (`d[k-1]*d[k] <= 0`) độ dốc bị ép về 0 — đó là định nghĩa của một cực trị cục bộ.

    2. **Chốt vùng đơn điệu Fritsch–Carlson.** Điều kiện đủ để đoạn `k` đơn điệu là
       `(m[k]/d[k])² + (m[k+1]/d[k])² <= 9`. Lớp 1 đã thoả điều kiện đó về mặt lý thuyết; lớp 2
       kiểm lại bằng số và co độ dốc về nếu lệch. Nó rẻ (vòng lặp trên ~16 điểm, không phải trên
       pixel) và nó biến "đường cong không vọt lố" từ một lập luận thành một điều được KIỂM TRA.
    """
    n = x.size
    h = np.diff(x)
    d = np.diff(y) / h
    m = np.zeros(n, dtype=np.float64)

    if n == 2:
        m[:] = d[0]
    else:
        for k in range(1, n - 1):
            if d[k - 1] * d[k] > 0.0:
                w1 = 2.0 * h[k] + h[k - 1]
                w2 = h[k] + 2.0 * h[k - 1]
                m[k] = (w1 + w2) / (w1 / d[k - 1] + w2 / d[k])
        m[0] = _edge_tangent(h[0], h[1], d[0], d[1])
        m[-1] = _edge_tangent(h[-1], h[-2], d[-1], d[-2])

    for k in range(n - 1):
        if d[k] == 0.0:
            # Đoạn phẳng: hai đầu phải phẳng theo, nếu không spline sẽ võng xuống rồi vồng lên
            # giữa hai điểm cùng cao độ.
            m[k] = m[k + 1] = 0.0
            continue
        a = m[k] / d[k]
        b = m[k + 1] / d[k]
        if a < 0.0:
            a, m[k] = 0.0, 0.0
        if b < 0.0:
            b, m[k + 1] = 0.0, 0.0
        s = a * a + b * b
        if s > 9.0:
            tau = 3.0 / np.sqrt(s)
            m[k] = tau * a * d[k]
            m[k + 1] = tau * b * d[k]
    return m


def prepare(points) -> tuple[np.ndarray, np.ndarray, np.ndarray] | None:
    """Điểm điều khiển → (x, y, độ dốc), dựng MỘT lần rồi dùng lại cho mọi lần đánh giá."""
    k = _sanitize(points)
    if k is None:
        return None
    x, y = k
    return x, y, _tangents(x, y)


def evaluate(knots: tuple[np.ndarray, np.ndarray, np.ndarray], t: np.ndarray) -> np.ndarray:
    """
    Đánh giá spline Hermite đã dựng tại các hoành độ `t`.

    Ngoài khoảng [x0, xn] thì GIỮ PHẲNG ở giá trị đầu mút, không ngoại suy. Ngoại suy một cubic
    ra ngoài miền dữ liệu là cách chắc chắn nhất để đường cong lao ra khỏi 0..1 ngay tại vùng
    sáng nhất và tối nhất của ảnh — đúng hai chỗ mắt soi kỹ nhất.
    """
    x, y, m = knots
    i = np.clip(np.searchsorted(x, t, side="right") - 1, 0, x.size - 2)
    h = x[i + 1] - x[i]
    s = (t - x[i]) / h
    s2 = s * s
    s3 = s2 * s
    out = ((2.0 * s3 - 3.0 * s2 + 1.0) * y[i]
           + (s3 - 2.0 * s2 + s) * h * m[i]
           + (-2.0 * s3 + 3.0 * s2) * y[i + 1]
           + (s3 - s2) * h * m[i + 1])

    out = np.where(t < x[0], y[0], out)
    out = np.where(t > x[-1], y[-1], out)
    return np.clip(out, 0.0, 1.0)


def spline(points, t: np.ndarray) -> np.ndarray | None:
    """Dựng rồi đánh giá trong một lời gọi. Tiện cho kiểm thử; chuỗi thật dùng `prepare`."""
    k = prepare(points)
    return None if k is None else evaluate(k, t)


# =================================================================================================
# Levels
# =================================================================================================


def _bo_cham(p) -> bool:
    """MỘT bộ năm số (bộ chung của `LevelsParams` hoặc một `LevelsKenh`) có lệch khỏi đồng nhất không."""
    return (p.in_black != 0.0 or p.in_white != 255.0 or p.gamma != 1.0
            or p.out_black != 0.0 or p.out_white != 255.0)


def _bo_kenh(p: LevelsParams | None) -> tuple:
    """Ba bộ riêng từng kênh (HM-RT-11) ĐÃ CHẠM, dạng `(chỉ số BGR, bộ)`. Vật thiếu trường (dựng tay kiểu cũ) ⇒ ()."""
    if p is None:
        return ()
    out = []
    for ten, c in _CHANNEL.items():
        k = getattr(p, ten, None)
        if k is not None and _bo_cham(k):
            out.append((c, k))
    return tuple(out)


def levels_touched(p: LevelsParams | None) -> bool:
    """Có núm nào lệch khỏi ánh xạ đồng nhất không — bộ chung HOẶC một trong ba bộ kênh (HM-RT-11).
    `channel` một mình KHÔNG đổi gì."""
    if p is None:
        return False
    return _bo_cham(p) or bool(_bo_kenh(p))


def _levels_map(v: np.ndarray, p: LevelsParams) -> np.ndarray:
    """
    Công thức Levels của Photoshop, trên thang 0..1 (tham số vào vẫn là 0..255).

        t   = clip((v - in_black) / (in_white - in_black), 0, 1)
        t   = t ** (1 / gamma)
        out = out_black + t * (out_white - out_black)

    Số mũ là `1/gamma` chứ không phải `gamma`, đúng quy ước núm giữa của Photoshop: kéo núm sang
    TRÁI thì số hiện ra LỚN HƠN 1 và ảnh SÁNG lên. Đảo lại là mọi preset nhập từ Photoshop cho
    kết quả ngược chiều.

    `in_white` bị ép cách `in_black` ít nhất một mức 8 bit: hai núm chồng nhau là thao tác kéo
    hợp lệ, và không chặn thì phép chia cho 0 làm cả bảng tra thành NaN.
    """
    lo = float(np.clip(p.in_black, 0.0, 255.0)) / 255.0
    hi = float(np.clip(p.in_white, 0.0, 255.0)) / 255.0
    hi = max(hi, lo + _MIN_SPAN)
    g = float(np.clip(p.gamma, 0.10, 10.0))
    ob = float(np.clip(p.out_black, 0.0, 255.0)) / 255.0
    ow = float(np.clip(p.out_white, 0.0, 255.0)) / 255.0

    t = np.clip((v - lo) / (hi - lo), 0.0, 1.0)
    if g != 1.0:
        t = t ** (1.0 / g)
    return ob + t * (ow - ob)


def levels(bgr: np.ndarray, p: LevelsParams | None) -> np.ndarray:
    """Levels đứng một mình. Trong chuỗi thật nó đi chung LUT với Curves — xem `apply_tone`."""
    return apply_tone(bgr, p, None)


# =================================================================================================
# Curves
# =================================================================================================

#: Đường chéo — hai điểm ở hai góc. Đây là giá trị mặc định của `CurveParams`.
_DIAGONAL = [0.0, 0.0, 1.0, 1.0]


def curve_touched(p: CurveParams | None) -> bool:
    """So cấu trúc với đường chéo. Chỉ là cửa thoát nhanh — chốt thật nằm ở `build_lut`."""
    if p is None:
        return False
    return (any(list(getattr(p, c)) != _DIAGONAL for c in ("rgb", "r", "g", "b"))
            or parametric_touched(p))


# =================================================================================================
# Đường cong THAM SỐ — bốn thanh trượt thay cho việc kéo điểm
# =================================================================================================

#: Biên độ dao động của LOG ĐỘ DỐC ứng với một thanh ở ±100.
#:
#: 0.85 nghĩa là độ dốc đường cong chạy trong khoảng e^±0.85 ≈ 0.43× .. 2.34× so với đường chéo.
#:
#: Đo lệch tối đa khỏi đường chéo khi kéo MỘT thanh hết cỡ, mốc chia mặc định:
#:
#:      para_shadows      0.093  (24/255)      para_lights       0.129  (33/255)
#:      para_darks        0.151  (39/255)      para_highlights   0.054  (14/255)
#:
#: Bốn thanh KHÔNG mạnh bằng nhau, và đó là hệ quả hình học chứ không phải lỗi: hai vùng ngoài
#: nằm sát đầu mút, mà đầu mút bị ghim cứng (y(0)=0, y(1)=1), nên chúng còn ít chỗ để đi. Đường
#: cong tham số của Lightroom lệch cùng kiểu và vì cùng lý do. Cào bằng bốn thanh chỉ làm được
#: bằng cách đẩy tâm hai vùng ngoài vào giữa, và khi đó tên thanh không còn khớp với vùng nó
#: thực sự đụng tới.
PARA_LOG_SLOPE = 0.85

#: Số nấc dựng đường cong trước khi nội suy về bảng tra. 4096 là thừa cho một hàm trơn; sai số
#: nội suy tuyến tính ở mức này nhỏ hơn bước lượng tử của bảng 16 bit.
_PARA_GRID = 4096

_PARA_FIELDS = ("para_shadows", "para_darks", "para_lights", "para_highlights")


def _para_centers(p: CurveParams) -> list[float]:
    """
    Tâm của bốn vùng, suy ra từ ba mốc chia.

    Ba mốc được SẮP LẠI và tách nhau tối thiểu, vì UI cho kéo tự do và người dùng kéo mốc giữa
    vượt qua mốc phải là chuyện thường. Không sắp thì `right < left` và hàm cơ sở lật ngược —
    ảnh đổi theo kiểu không giải thích được thay vì đơn giản là chạm trần.
    """
    a, b, c = sorted((float(np.clip(p.split_shadow, 0.02, 0.98)),
                      float(np.clip(p.split_mid, 0.02, 0.98)),
                      float(np.clip(p.split_highlight, 0.02, 0.98))))
    b = max(b, a + 0.04)
    c = max(c, b + 0.04)
    return [a * 0.5, (a + b) * 0.5, (b + c) * 0.5, (c + 1.0) * 0.5]


def _para_basis(x: np.ndarray, centers: list[float]) -> list[np.ndarray]:
    """
    Bốn hàm cơ sở hình lều, mỗi hàm bằng 1 tại tâm vùng của nó và 0 tại tâm hai vùng kề.

    Về 0 ở HAI ĐẦU x=0 và x=1 là ràng buộc bắt buộc: hai đầu mút của đường cong tông phải đứng
    yên, nếu không thanh `para_highlights` sẽ nhấc luôn điểm trắng và ảnh mất hẳn vùng trắng
    tuyệt đối — đó là việc của Levels, không phải của đường cong.

    Sườn dựng bằng `smoothstep` chứ không phải đoạn thẳng: hình lều nhọn có đạo hàm nhảy bậc tại
    tâm, và bậc đó hiện lên ảnh thành một đường viền mảnh chạy dọc theo một mức sáng cố định —
    thấy rõ nhất trên bầu trời và trên má.
    """
    edges = [0.0] + centers + [1.0]
    out = []
    for k in range(4):
        left, c, right = edges[k], edges[k + 1], edges[k + 2]
        b = np.zeros_like(x)
        up = (x > left) & (x <= c)
        u = (x[up] - left) / max(c - left, 1e-6)
        b[up] = u * u * (3.0 - 2.0 * u)
        dn = (x > c) & (x < right)
        u = (x[dn] - c) / max(right - c, 1e-6)
        b[dn] = 1.0 - u * u * (3.0 - 2.0 * u)
        out.append(b)
    return out


def parametric_touched(p: CurveParams | None) -> bool:
    """Chỉ bốn thanh mới tính. Ba mốc chia một mình không đổi pixel nào — chúng nhân với 0."""
    return p is not None and any(float(getattr(p, f, 0.0)) for f in _PARA_FIELDS)


def parametric_curve(p: CurveParams) -> tuple[np.ndarray, np.ndarray]:
    """
    Dựng đường cong tham số trên lưới đều. Trả `(x, y)`, cả hai dài `_PARA_GRID`.

    =============================================================================================
    ĐƠN ĐIỆU DO CẤU TẠO, KHÔNG PHẢI DO KẸP
    =============================================================================================
    Cách hiển nhiên — cộng thẳng bốn hình lều vào đường chéo — KHÔNG dùng được, và đây là số đo
    chứ không phải lo xa. Quét 486 tổ hợp (6 bộ mốc chia × 3^4 cực trị) với biên độ 0.16:
    **361 ca cho đường cong đảo chiều**. Trần biên độ còn giữ được đơn điệu ở mọi tổ hợp chỉ là
    **0.0067** — nhỏ hơn 24 lần, tức thanh trượt kéo hết cỡ cũng gần như không thấy gì.

    Lý do: hai thanh kề nhau ở hai cực ngược chiều cộng đạo hàm với nhau, và đạo hàm của hình
    lều tỉ lệ nghịch với bề rộng vùng. Kéo hai mốc chia lại gần nhau là bề rộng về 0 và đạo hàm
    ra vô cùng. Không có biên độ cố định nào sống sót qua trường hợp đó.

    Nên ở đây bốn thanh KHÔNG điều khiển độ cao, chúng điều khiển **log của ĐỘ DỐC**:

            y'(x) = exp( Σ aₖ · S · Dₖ(x) )          rồi chuẩn hoá để y(1) = 1

    `exp` luôn dương, nên `y` đơn điệu tăng với MỌI biên độ và MỌI cách đặt mốc chia — không cần
    kẹp, không cần dò hệ số co, không có trường hợp biên nào phải chặn riêng.

    `Dₖ` là đạo hàm của hình lều thứ k, chuẩn hoá về đỉnh ±1. Nó là một nhịp "tăng rồi giảm", nên
    một thanh kéo lên làm đường cong vọt lên trong vùng của nó **rồi quay lại đường chéo** — đúng
    hành vi người dùng chờ đợi ở một thanh mang tên một vùng tông. Chuẩn hoá về đỉnh ±1 là chỗ
    dập tắt hẳn sự phụ thuộc vào bề rộng vùng: mốc chia đặt sát nhau cho một nhịp HẸP, không phải
    một nhịp MẠNH.
    """
    x = np.linspace(0.0, 1.0, _PARA_GRID)
    basis = _para_basis(x, _para_centers(p))
    log_slope = np.zeros_like(x)
    for f, b in zip(_PARA_FIELDS, basis):
        a = float(np.clip(getattr(p, f, 0.0), -100.0, 100.0)) / 100.0
        if not a:
            continue
        d = np.gradient(b, x)
        peak = float(np.abs(d).max())
        if peak > 1e-9:
            log_slope += (a * PARA_LOG_SLOPE) * (d / peak)

    slope = np.exp(log_slope)
    y = np.concatenate(([0.0], np.cumsum((slope[1:] + slope[:-1]) * 0.5 * np.diff(x))))
    return x, y / y[-1]


def parametric(v: np.ndarray, p: CurveParams | None) -> np.ndarray:
    """
    Áp bốn thanh lên một thang giá trị `v` (thường là 65536 nấc của bảng tra).

    Nhận thang chứ không nhận ảnh — đó là điểm mấu chốt khiến bước này MIỄN PHÍ lúc chạy: nó
    được gộp vào cùng bảng tra với Levels và Curves, nên dù có bật hay không, ảnh vẫn chỉ chịu
    đúng một lần tra bảng.
    """
    if not parametric_touched(p):
        return v
    x, y = parametric_curve(p)
    return np.interp(np.clip(v, 0.0, 1.0), x, y)


def _prepare_unless_diagonal(points):
    """`prepare`, nhưng bỏ qua hẳn đường chéo mặc định — ba trong bốn kênh thường là nó."""
    return None if list(points) == _DIAGONAL else prepare(points)


def curve(bgr: np.ndarray, p: CurveParams | None) -> np.ndarray:
    """Curves đứng một mình. Xem `apply_tone`."""
    return apply_tone(bgr, None, p)


# =================================================================================================
# Bảng tra gộp: Levels ∘ Curves
# =================================================================================================


def build_lut(lv: LevelsParams | None, cv_: CurveParams | None,
              n: int = LUT_SIZE) -> np.ndarray | None:
    """
    Dựng bảng tra (3, n) cho ba kênh B, G, R. Trả về None nếu kết quả là phép đồng nhất.

    THỨ TỰ BÊN TRONG BẢNG: Levels → Curve RGB → Curve từng kênh.

    · **Levels trước Curves.** Levels quyết định đâu là đen tuyệt đối và trắng tuyệt đối; Curves
      tạo hình phần nằm giữa. Đảo lại thì Levels sẽ đi CẮT CỤT hai đầu của đường cong người dùng
      vừa vẽ — vai sáng họ dựng công phu bị xén thành một đoạn phẳng, và không có gì trên UI cho
      biết vì sao. Đây cũng là thứ tự mặc định khi xếp hai adjustment layer trong Photoshop.

    · **Curve RGB trước curve từng kênh.** Đường RGB là đường TÔNG; ba đường kia là đổ màu (nhấc
      chân đen của kênh lam để ra vẻ phim bạc màu, chẳng hạn). Người đổ màu nghĩ theo tông CUỐI
      CÙNG: "nhấc vùng tối" nghĩa là vùng tối của ảnh sau khi đã lên tông, không phải trước.

    Cả ba bước hợp thành được vì đều là hàm vô hướng một biến, nên toàn bộ chỉ tốn MỘT lần tra
    bảng trên ảnh. Đo ở 1600×1067: dựng bảng 2.3 ms (KHÔNG phụ thuộc kích thước ảnh — nó chỉ
    chạy trên 65536 nấc), tra bảng 23.9 ms. Cùng phép chỉnh đó đánh giá thẳng trên từng pixel:
    325–370 ms.

    Chừng nào ba kênh còn GIỐNG HỆT nhau thì chỉ dựng MỘT hàng rồi phát ra ba — và đó là trường
    hợp thường gặp nhất, vì Levels và đường cong RGB đều tác động chung cả ba kênh. Chỉ khi gặp
    một phép theo kênh riêng (`channel="r"`, hay đường cong kênh lam) mới tách ra ba hàng. Đo
    trên preset Levels RGB + đường cong RGB: 5.7 ms nếu luôn dựng ba hàng, 2.3 ms nếu chia sẻ.
    Bảng dựng lại ở MỖI lần kéo slider, nên 3.4 ms đó nằm thẳng trên đường đi người dùng cảm nhận.
    """
    ramp = np.linspace(0.0, 1.0, n, dtype=np.float64)
    shared: np.ndarray | None = ramp        # hàng dùng chung, khi ba kênh còn y hệt nhau
    rows: list[np.ndarray] | None = None    # ba hàng riêng, chỉ dựng khi có phép theo kênh

    def split() -> list[np.ndarray]:
        nonlocal shared, rows
        if rows is None:
            rows = [shared.copy(), shared.copy(), shared.copy()]
            shared = None
        return rows

    def all_channels(fn) -> None:
        nonlocal shared, rows
        if rows is None:
            shared = fn(shared)
        else:
            rows = [fn(x) for x in rows]

    # BA BỘ KÊNH TRƯỚC, BỘ CHUNG SAU (HM-RT-11 — thứ tự Photoshop/Compositor `Levels.swift`: «individual
    # channels, followed by the composite RGB adjustment»). Ống hút đen/trắng/xám đặt điểm từng kênh trên
    # ĐẦU VÀO của Levels; bộ chung nắn tông của kết quả đã cân kênh. Công thức cũ: ba bộ đồng nhất ⇒ vòng này
    # không làm gì và mọi phép dưới đây chạy đúng như trước — trùng bit.
    for c, k in _bo_kenh(lv):
        rs = split()
        rs[c] = _levels_map(rs[c], k)

    if lv is not None and _bo_cham(lv):
        ch = str(getattr(lv, "channel", "rgb") or "rgb").lower()
        if ch in _CHANNEL:
            c, rs = _CHANNEL[ch], split()
            rs[c] = _levels_map(rs[c], lv)
        else:
            all_channels(lambda v: _levels_map(v, lv))

    if cv_ is not None:
        comp = _prepare_unless_diagonal(cv_.rgb)
        if comp is not None:
            all_channels(lambda v: evaluate(comp, v))

        # ĐƯỜNG CONG THAM SỐ ĐỨNG SAU ĐƯỜNG CONG ĐIỂM, cùng lập luận đã dựng nên thứ tự
        # "RGB trước, từng kênh sau" ở trên: bốn thanh này chọn pixel theo VÙNG TÔNG, và vùng
        # tông phải là vùng tông của ảnh người dùng đang nhìn — tức sau khi đường cong điểm đã
        # định hình xong. Đảo lại thì kéo một điểm trên đường cong là bốn thanh tự đổi tác dụng.
        if parametric_touched(cv_):
            all_channels(lambda v: parametric(v, cv_))

        for name, c in _CHANNEL.items():
            per = _prepare_unless_diagonal(getattr(cv_, name))
            if per is not None:
                rs = split()
                rs[c] = evaluate(per, rs[c])

    lut = np.clip(np.repeat(shared[None, :], 3, axis=0) if rows is None
                  else np.stack(rows), 0.0, 1.0)
    # Chốt cuối, và là chốt DUY NHẤT đáng tin: `levels_touched` / `curve_touched` chỉ so cấu trúc
    # nên bỏ sót các trường hợp "khác mặc định nhưng vẫn là đường chéo" — ví dụ người dùng thêm
    # một điểm giữa rồi đặt nó đúng trên đường chéo, hay `gamma=1` kèm `channel="r"`. Không có
    # chốt này thì những preset đó vẫn chui qua phép tra bảng và ăn một lần lượng tử hoá 16 bit.
    if float(np.abs(lut - ramp[None, :]).max()) <= _IDENTITY_EPS:
        return None
    return np.ascontiguousarray(lut.astype(np.float32))


def apply_lut(bgr: np.ndarray, lut: np.ndarray) -> np.ndarray:
    """
    Tra bảng (3, n) lên ảnh float32 BGR.

    Chỉ số lấy bằng cách LÀM TRÒN chứ không nội suy giữa hai nấc: với 65536 nấc, sai số làm tròn
    đo được là 0.005 trên thang 255 — dưới ngưỡng nhìn thấy vài chục lần. `np.interp` (có nội
    suy) đo được 263 ms, tức chậm hơn mười lần và không đổi lại được gì mắt thấy.

    `cv2.addWeighted` chứ không phải `np.clip(...).astype(np.uint16)`, dù hai bên cho cùng một
    kết quả: OpenCV gộp nhân, làm tròn và KẸP BIÊN (`saturate_cast`) vào một lượt duyệt bộ nhớ,
    đo được 1.4 ms so với 8.1 ms. Kẹp biên là bắt buộc chứ không phải phòng xa — `astype(uint16)`
    của numpy trên số âm QUẤN VÒNG thành 65535, nên một pixel dưới 0 lọt vào đây sẽ ra trắng tinh
    thay vì đen. `saturate_cast` của OpenCV chặn đúng chỗ đó, kiểm được: (-1, 2, 0.5) ra
    (0, 65535, 32768).

    RÀNG BUỘC: bảng không quá 65536 nấc, vì chỉ số đi qua `uint16`. Đó cũng là `LUT_SIZE`, và ở
    đó sai số làm tròn đã dưới ngưỡng nhìn thấy vài chục lần nên không có lý do muốn hơn.
    """
    n = lut.shape[1]
    idx = cv2.addWeighted(bgr, n - 1.0, bgr, 0.0, 0.0, dtype=cv2.CV_16U)
    planes = cv2.split(idx)
    return cv2.merge([lut[c].take(planes[c]) for c in range(3)])


def apply_tone(bgr: np.ndarray, lv: LevelsParams | None,
               cv_: CurveParams | None) -> np.ndarray:
    """
    Levels + Curves. Chế độ "standard" (mặc định): MỘT bảng tra duy nhất, đúng từng bit như trước
    HM-RT-04. Hai chế độ giữ màu: ba nấc — xem `build_tone`. Trả thẳng `bgr` nếu tất cả là đồng nhất.
    """
    return apply_built_tone(bgr, build_tone(lv, cv_))


# =================================================================================================
# CHẾ ĐỘ ÁP ĐƯỜNG CONG — HM-RT-04
# =================================================================================================
#
# ÁP TỪNG KÊNH LÀM DA NGẢ CAM. S-curve «standard» đẩy ba kênh của một pixel da (R > G > B) theo ba độ
# dốc khác nhau của cùng một đường, nên tỉ lệ giữa chúng đổi ⇒ sắc độ trôi. Đo 24/09 (20 ảnh demo, mặt
# nạ da YCrCb, S-curve [.25→.18, .75→.84]): Δhue Lab trung vị 2,99° (tới 5,35°).
#
# Hai chế độ giữ màu, chỉ cho ĐƯỜNG TÔNG (đường RGB + bốn thanh tham số — cùng một hàm một biến):
#
#   filmlike   — tham khảo RawTherapee (GPL-3) `rtengine/curves.h` `AdobeToneCurve::RGBTone`: áp đường
#                cho kênh LỚN NHẤT và NHỎ NHẤT của pixel, kênh giữa NỘI SUY theo đúng vị trí tương đối
#                cũ: med' = min' + (max' − min')·(med − min)/(max − min). Tỉ số (med−min)/(max−min) chính là
#                sắc độ HSV ⇒ sắc độ giữ NGUYÊN (trong không gian gamma). Viết gọn cho cả ba kênh một lượt:
#                c' = f(min) + (c − min)·k, k = (f(max) − f(min))/(max − min); pixel xám (max = min) ⇒
#                k = 0, c' = f(c) — trùng «standard» đúng từng bit (cùng hàng bảng, cùng phép làm tròn).
#   luminance  — chỉ đổi ĐỘ SÁNG: Y = Rec.709 (`color._LUMA_BGR`, một nguồn), Y' = f(Y), mọi kênh cộng
#                cùng Y' − Y, rồi kẹp vào gam QUANH Y' (co chênh lệch về Y' đúng mức cần để min ≥ 0,
#                max ≤ 1 — độ sáng và sắc độ giữ nguyên). Đây là «SetLum/ClipColor» của W3C Compositing
#                and Blending Level 1 §9.3 — đúng thứ thợ Photoshop quen gọi «lớp Curves chế độ
#                Luminosity». KHÔNG dùng công thức nhân Y'/Y của RawTherapee (`LuminanceToneCurve`): đo
#                24/09, đường cong nhấc chân đen (matte, rất hay dùng cho ảnh cưới) biến nhiễu vùng tối
#                thành màu — C* p99 của pixel L* < 8 lên 23,5 (tới 30,4) so với 11,9 ở bản cộng và 7,3 ở
#                «standard»: pixel (0,003; 0; 0) có Y ≈ 6e-4, nhân Y'/Y ≈ 160 ⇒ đỏ rực.
#
# KHÁC RawTherapee, CÓ CHỦ Ý: RT áp các chế độ này trên working space tuyến tính; SKY áp đường cong
# trên dữ liệu GAMMA (lý do ở đầu file — số trên ô đường cong là số người dùng nhìn thấy) nên «giữ sắc
# độ» ở đây là giữ sắc độ HSV của ảnh gamma. Đo Lab trên da: filmlike 0,56° · luminance 0,31° (so 2,99°).
#
# THỨ TỰ BA NẤC khi chế độ ≠ standard: [bảng Levels] → [phép giữ màu với hàng ĐƯỜNG TÔNG] → [bảng ba
# đường kênh]. Đúng thứ tự bên trong `build_lut` (Levels → RGB → tham số → từng kênh), chỉ nấc giữa đổi
# cách áp. Cả ba bảng dựng bằng CHÍNH `build_lut` (phần ngoài nấc đặt về đồng nhất) — thứ tự và cách
# dựng từng đường không bị chép ra lần thứ hai. Vẫn là phép ĐIỂM ⇒ khối LUT 33³ của khung KÉO (`lut_keo`)
# gói được nó; đo 24/09 (3 ảnh thật, S-curve, nội suy ba chiều như shader app) |kéo − áp thẳng|: standard max
# 0,49/255 (chỉ lượng tử 8 bit) · filmlike TB 0,30 max 1,40 · luminance TB 0,29 p99 1,59 max 9,2/255 (nếp gãy
# của ClipColor ở vài pixel sát trần) — khung CHỐT và file xuất không đi qua khối.
# Đường tông là đường chéo ⇒ ba chế độ trùng nhau về toán, và `build_tone` đi thẳng đường một bảng.
#
# GIÁ (đo 24/09 @1600, máy tải 13, xen kẽ): standard cũ 18,7 ↔ mới 18,9 ms (một lời gọi hàm thêm — trong
# nhiễu); filmlike 29,7 · luminance 33,0 · filmlike + Levels 45,5 ms (Levels thành một lượt tra riêng vì nó
# phải chạy TRƯỚC phép giữ màu). Chỉ trả khi người dùng chọn chế độ — mặc định không đổi gì.

#: Ba chế độ của `CurveParams.mode`. Thứ tự = thứ tự trên UI.
CURVE_MODES = ("standard", "filmlike", "luminance")


def curve_mode(p: CurveParams | None) -> str:
    """Chế độ đã chuẩn hoá. Thiếu trường (công thức cũ) / giá trị lạ (JSON sửa tay) ⇒ "standard"."""
    m = getattr(p, "mode", "standard") if p is not None else "standard"
    return m if m in CURVE_MODES else "standard"


def build_tone(lv: LevelsParams | None, cv_: CurveParams | None,
               n: int = LUT_SIZE) -> tuple[tuple[str, np.ndarray], ...]:
    """
    Levels + Curves thành CHUỖI NẤC tra — `()` = đồng nhất. Mỗi nấc là `(loại, bảng)`:
    `("lut", (3, n))` tra từng kênh (`apply_lut`); `("filmlike" | "luminance", (n,))` phép giữ màu
    với hàng đường tông. Áp bằng `apply_built_tone`.

    "standard", hoặc đường tông là đường chéo: MỘT nấc `build_lut(lv, cv_)` — đúng bảng, đúng phép tra
    của bản trước HM-RT-04. Công cụ nào cần dừng giữa chuỗi (chấm «kéo trên ảnh», `lay_mau._ba_bang`)
    gọi hàm này với phần sau điểm cắt đặt đồng nhất — chế độ tự theo.
    """
    mode = curve_mode(cv_)
    if mode != "standard":
        cheo = list(_DIAGONAL)
        tong = build_lut(None, dataclasses.replace(cv_, r=cheo, g=list(cheo), b=list(cheo)), n)
        if tong is not None:
            lv_lut = build_lut(lv, None, n)
            kenh = build_lut(None, dataclasses.replace(
                cv_, rgb=list(cheo), **{f: 0.0 for f in _PARA_FIELDS}), n)
            # Không Levels và không đường kênh: ba hàng của `tong` giống hệt nhau (nhánh `shared` của
            # `build_lut`) — lấy một hàng.
            return tuple(b for b in (("lut", lv_lut), (mode, np.ascontiguousarray(tong[0])), ("lut", kenh))
                         if b[1] is not None)
    lut = build_lut(lv, cv_, n)
    return () if lut is None else (("lut", lut),)


def apply_built_tone(bgr: np.ndarray, buoc: tuple[tuple[str, np.ndarray], ...]) -> np.ndarray:
    """Áp chuỗi nấc của `build_tone`. `()` ⇒ trả thẳng `bgr` (cùng đối tượng, như `apply_tone` cũ)."""
    out = bgr
    for loai, bang in buoc:
        if loai == "lut":
            out = apply_lut(out, bang)
        elif loai == "filmlike":
            out = _giu_sac_do(out, bang)
        else:
            out = _giu_do_sang(out, bang)
    return out


def _tra_hang(v: np.ndarray, hang: np.ndarray) -> np.ndarray:
    """Tra MỘT hàng (n,) lên mảng một kênh — cùng phép làm tròn + kẹp biên `saturate_cast` của `apply_lut`."""
    idx = cv2.addWeighted(v, hang.shape[0] - 1.0, v, 0.0, 0.0, dtype=cv2.CV_16U)
    return hang.take(idx)


#: Mẫu số tối thiểu của hai phép giữ màu. Chỉ chạm pixel XÁM (max = min), nơi tử số cũng đúng bằng 0 ⇒
#: kết quả 0 hoặc tỉ số vô hại — xem từng hàm. Thay cho `np.divide(where=…)`: cùng kết quả, rẻ hơn ~3 ms
#: ở 1,7 MP vì không dựng mặt nạ.
_MAU_MIN = 1e-12


def _giu_sac_do(bgr: np.ndarray, hang: np.ndarray) -> np.ndarray:
    """
    Chế độ "filmlike" — xem khối chú thích đầu mục. c' = f(min) + (c − min)·k, k = (f(max) − f(min))/(max − min).

    Không kẹp đầu vào: hai phép tra bảng tự kẹp (`saturate_cast`) và (c − min)/(max − min) ∈ [0, 1] với MỌI
    đầu vào, nên c' luôn nằm giữa f(min) và f(max) — kể cả pixel gần xám có max − min rất nhỏ (k lớn nhưng
    nhân với c − min còn nhỏ hơn). Pixel xám: max = min ⇒ cùng ô bảng ⇒ tử số 0 đúng tuyệt đối ⇒ k = 0 ⇒
    c' = f(c) — trùng "standard" từng bit. Chỉ kẹp trần 1: nhân-cộng làm tròn có thể trả f(max) + 1 ulp.
    """
    kenh = cv2.split(np.asarray(bgr, dtype=np.float32))
    b, g, r = kenh
    lon, nho = cv2.max(cv2.max(b, g), r), cv2.min(cv2.min(b, g), r)
    f_lon, f_nho = _tra_hang(lon, hang), _tra_hang(nho, hang)
    k = cv2.divide(cv2.subtract(f_lon, f_nho), cv2.max(cv2.subtract(lon, nho), _MAU_MIN))
    out = cv2.merge([cv2.add(f_nho, cv2.multiply(cv2.subtract(c, nho), k)) for c in kenh])
    return np.minimum(out, 1.0, out=out)


def _giu_do_sang(bgr: np.ndarray, hang: np.ndarray) -> np.ndarray:
    """
    Chế độ "luminance" — xem khối chú thích đầu mục. SetLum + ClipColor viết thành MỘT hệ số co mỗi pixel:

        c' = Y' + (c − Y)·s,   s = min(1, Y'/(Y − min), (1 − Y')/(max − Y))

    Pixel trong gam có Y'/(Y − min) ≥ 1 và (1 − Y')/(max − Y) ≥ 1 ⇒ s = 1 đúng tuyệt đối ⇒ c' = Y' + (c − Y)
    (SetLum thuần, x·1.0 = x trong IEEE). Tràn dưới/trên thì tỉ số tương ứng < 1 là đúng hệ số co của
    ClipColor; hai lần kẹp tuần tự của W3C gộp đúng thành `min` (lần hai chỉ xảy ra khi hệ số của nó nhỏ
    hơn). Không mặt nạ, không chỉ số rời: ảnh nền trắng studio có ~49 % pixel tràn trên với S-curve (đo
    demo_train_1) — đường «chỉ sửa pixel tràn» bằng chỉ số rời tốn 47 ms, đường này ~1/2.

    Y = G + kr·(R − G) + kb·(B − G) — cùng Rec.709 (tổng hệ số = 1) nhưng viết theo HIỆU: pixel xám cho
    R − G = B − G = 0 đúng tuyệt đối ⇒ Y = c, c' = Y' = f(c) — trùng "standard" từng bit. Viết theo tổng
    (`cv2.transform`) thì làm tròn đẩy Y lệch c một ulp và đổi ô bảng ở vài mức (đo 24/09: 1,6e-5).
    """
    from .color import _LUMA_BGR          # một nguồn cho Rec.709 (color nhập tonecurve ⇒ nhập muộn)
    kb, kr = float(_LUMA_BGR[0]), float(_LUMA_BGR[2])
    kenh = cv2.split(np.asarray(bgr, dtype=np.float32))
    b, g, r = kenh
    y = cv2.scaleAdd(cv2.subtract(b, g), kb, cv2.scaleAdd(cv2.subtract(r, g), kr, g))
    y2 = _tra_hang(y, hang)
    lech = [cv2.subtract(c, y) for c in kenh]
    duoi = cv2.max(cv2.max(cv2.max(-lech[0], -lech[1]), -lech[2]), _MAU_MIN)   # Y − min
    tren = cv2.max(cv2.max(cv2.max(lech[0], lech[1]), lech[2]), _MAU_MIN)      # max − Y
    s = cv2.min(cv2.min(cv2.divide(y2, duoi), cv2.divide(cv2.subtract(1.0, y2), tren)), 1.0)
    out = cv2.merge([cv2.add(y2, cv2.multiply(e, s)) for e in lech])
    return np.clip(out, 0.0, 1.0, out=out)


# =================================================================================================
# HSL — tám dải màu
# =================================================================================================

#: Thứ tự trường của `HSLParams`. Đừng đổi — `_band_table` dựa vào đúng thứ tự này.
HSL_BANDS = ("red", "orange", "yellow", "green", "aqua", "blue", "purple", "magenta")

#: Tâm của tám dải, tính bằng ĐỘ trên vòng màu HSV. Bộ số của Lightroom Color Mixer, và nó KHÔNG
#: chia đều 360°: khoảng red→orange→yellow chỉ rộng 30° mỗi bước còn green→aqua→blue rộng 60°.
#: Chia đều là sai với thị giác — mắt người phân biệt được nhiều sắc hơn hẳn ở vùng đỏ-cam-vàng
#: (và đó cũng đúng là dải của tông da), nên vùng đó cần nhiều dải hơn trên cùng một cung.
HSL_CENTERS = (0.0, 30.0, 60.0, 120.0, 180.0, 240.0, 285.0, 315.0)

#: Số nấc bảng tra theo sắc độ. 2048 nấc trên 360° là 0.176°/nấc, trong khi dải chuyển tiếp hẹp
#: nhất giữa hai tâm dải rộng 30° — tức 170 nấc cho một lần chuyển. Thừa xa mức thấy bậc.
_HUE_N = 2048

#: Biên độ khi thanh Hue kéo hết cỡ, tính bằng độ. 30° là khoảng cách giữa hai tâm dải hẹp nhất
#: (red→orange): kéo hết cỡ thì một sắc đúng tâm dải này dịch tới tâm dải bên cạnh, không hơn.
#: Cho vượt quá là màu chạy vòng qua dải kế tiếp rồi bắt đầu chịu tác động của thanh trượt KHÁC.
_HUE_MAX_DEG = 30.0

#: Biên độ thanh Luminance khi kéo hết cỡ, tính bằng KHẨU. ±1 khẩu là ±2× / ÷2 độ sáng của dải.
_LUM_STOPS = 1.0

#: Dưới mức bão hoà này thì HSL không đụng tới pixel. BẮT BUỘC phải có: sắc độ của một pixel gần
#: xám là do nhiễu quyết định, nên nếu không chặn thì phông vải xám và vùng sáng trên da sẽ nhận
#: các giá trị Luminance khác nhau tuỳ theo nhiễu rơi vào dải nào — kết quả là lấm tấm màu.
_HSL_NEUTRAL_S = 0.10


def _hue_axis() -> tuple[np.ndarray, np.ndarray]:
    """Chỉ số dải dưới và trọng số trộn, dựng sẵn một lần cho toàn bộ thang sắc độ."""
    h = np.arange(_HUE_N, dtype=np.float64) * (360.0 / _HUE_N)
    # Nối thêm 360° = tâm dải `red` lần nữa, để cung 315°→360° trộn magenta sang red đúng như
    # mọi cung khác. Thiếu điểm nối này thì vòng màu bị hở đúng ở màu đỏ.
    edges = np.array(HSL_CENTERS + (360.0,), dtype=np.float64)
    i = np.clip(np.searchsorted(edges, h, side="right") - 1, 0, len(HSL_CENTERS) - 1)
    t = (h - edges[i]) / (edges[i + 1] - edges[i])
    return i, (t * t * (3.0 - 2.0 * t))


_HSL_IDX, _HSL_MIX = _hue_axis()


def _band_table(values: list[float]) -> np.ndarray:
    """
    Tám giá trị theo dải → bảng tra theo sắc độ, đã trộn mềm.

    Đây chính là chỗ "trọng số cộng lại bằng 1" được hiện thực: mỗi sắc độ chỉ nằm giữa hai tâm
    dải liền kề, và trọng số của chúng là `1-s` và `s`. Không cần dựng tám bản đồ trọng số rồi
    cộng — chỉ cần nội suy tám con số, một lần, trên 2048 nấc.
    """
    v = np.asarray(values + [values[0]], dtype=np.float32)
    return (v[_HSL_IDX] * (1.0 - _HSL_MIX) + v[_HSL_IDX + 1] * _HSL_MIX).astype(np.float32)


def _dai_cua(H: np.ndarray, S: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """
    Pixel thuộc dải nào và HSL được chạm nó bao nhiêu: `(idx, guard)` từ H (độ) và S (0..1) của HSV.

    `idx` = chỉ số nấc trên thang sắc độ `_HUE_N` — dải dưới `_HSL_IDX[idx]`, dải trên kế nó, trọng
    số trộn `_HSL_MIX[idx]`. `guard` = cửa chặn vùng trung tính (0 ở xám, 1 từ S ≥ `_HSL_NEUTRAL_S`).

    MỘT NGUỒN cho hai người đọc: `hsl()` (đổi màu) và `hsl_trong_so()` (công cụ kéo trên ảnh — HM-RT-09
    hỏi «pixel này thuộc dải nào»). Hai bản chép của phép chọn dải là hai câu trả lời có ngày lệch: TAT
    khoá dải X trong khi thanh trượt thật đổi dải Y.
    """
    idx = np.minimum((H * (_HUE_N / 360.0)).astype(np.int32), _HUE_N - 1)
    # Cửa chặn vùng trung tính. `smoothstep` chứ không phải ngưỡng cứng: ngưỡng cứng để lại
    # một đường viền đúng ở mức bão hoà 0.10, chạy vòng quanh mọi vùng chuyển từ màu sang
    # xám.
    t = np.clip(S * (1.0 / _HSL_NEUTRAL_S), 0.0, 1.0)
    return idx, t * t * (3.0 - 2.0 * t)


def hsl_trong_so(bgr: np.ndarray) -> np.ndarray:
    """
    Trọng số TÁM DẢI tại từng pixel — đúng lượng mà một thanh của dải ấy tác động lên pixel đó.

    Trả mảng `(..., 8)` theo thứ tự `HSL_BANDS`. Với thanh Saturation của dải `b` đặt `s`, `hsl()` nhân
    S của pixel với `1 + s·w_b` (trước khi kẹp) — nên đây KHÔNG phải một ước lượng «gần màu cam» mà là
    chính hệ số của phép đổi màu (`tests/test_tat.py` canh bằng phép so ấy). Tổng tám trọng số = `guard`
    (≤ 1): pixel xám có tổng 0 — không thanh HSL nào chạm được nó.

    Dùng cho công cụ kéo trên ảnh (HM-RT-09): ô lấy mẫu ở đầu vào của `hsl()` ⇒ trung bình trọng số ⇒
    dải lớn nhất là dải sẽ bị kéo.
    """
    hsv = cv2.cvtColor(np.clip(np.asarray(bgr, dtype=np.float32), 0.0, 1.0), cv2.COLOR_BGR2HSV)
    idx, guard = _dai_cua(hsv[..., 0], hsv[..., 1])
    lo = _HSL_IDX[idx]
    mix = _HSL_MIX[idx].astype(np.float32)
    n = len(HSL_BANDS)
    w = np.zeros(idx.shape + (n,), dtype=np.float32)
    for k in range(n):
        # Dải trên của nấc cuối (magenta → red) là `red` — cùng điểm nối 360° của `_band_table`.
        w[..., k] = (np.where(lo == k, 1.0 - mix, 0.0) + np.where((lo + 1) % n == k, mix, 0.0)) * guard
    return w


def hsl_touched(p: HSLParams | None) -> bool:
    if p is None:
        return False
    return any(getattr(p, b).hue or getattr(p, b).saturation or getattr(p, b).luminance
               for b in HSL_BANDS)


def hsl(bgr: np.ndarray, p: HSLParams | None) -> np.ndarray:
    """
    Color Mixer tám dải: dịch sắc, đổi độ rực, đổi độ sáng — theo từng dải màu.

    Làm trong HSV chứ không trong Lab, và đó là lựa chọn về CHI PHÍ chứ không phải về chất lượng:
    `cv2.cvtColor` sang HSV đo được 0.5 ms ở 1600px trong khi vòng Lab tốn hơn 15 ms mỗi chiều
    (xem ghi chú gộp Lab trong `color.apply`). Ba thanh trượt này đều định nghĩa trực tiếp theo
    H, S, V nên không mất gì khi ở lại trong HSV.

    Độ sáng làm bằng cách nhân kênh V. Trong HSV, H và S đều BẤT BIẾN với phép nhân cả ba kênh
    RGB, nên nhân V là một phép phơi sáng thuần trên đúng những pixel thuộc dải — không kéo theo
    sắc và không kéo theo độ rực. Cộng vào V thì không được như vậy: cộng làm S đổi theo, và một
    dải màu bị "làm sáng" sẽ đồng thời nhạt màu đi.
    """
    if not hsl_touched(p):
        return bgr

    bands = [getattr(p, b) for b in HSL_BANDS]
    hue_v = [float(np.clip(b.hue, -100.0, 100.0)) / 100.0 for b in bands]
    sat_v = [float(np.clip(b.saturation, -100.0, 100.0)) / 100.0 for b in bands]
    lum_v = [float(np.clip(b.luminance, -100.0, 100.0)) / 100.0 for b in bands]

    # Bảng tra dựng MỘT lần cho cả khung, ngoài band — ba bảng giống hệt nhau ở mọi dải.
    tab_hue = _band_table(hue_v) if any(hue_v) else None
    tab_sat = _band_table(sat_v) if any(sat_v) else None
    tab_lum = _band_table(lum_v) if any(lum_v) else None

    def band(a: np.ndarray) -> np.ndarray:
        # Từng-pixel trọn vẹn: cvtColor HSV là phép theo pixel, `take(idx)` đọc BẢNG chứ không
        # đọc hàng xóm. Đo 3,93× ở 10 luồng. Hàng kiểm: tests/test_pmap.py.
        hsv = cv2.cvtColor(np.clip(a, 0.0, 1.0), cv2.COLOR_BGR2HSV)
        H, S, V = hsv[..., 0], hsv[..., 1], hsv[..., 2]

        # Chỉ số dải lấy từ sắc độ GỐC và dùng lại cho cả ba thanh. Lấy lại sau khi đã dịch sắc
        # thì thanh Saturation của một dải sẽ tác động lên tập pixel khác với thanh Hue của
        # chính nó. Chỉ số + cửa chặn trung tính: MỘT nguồn `_dai_cua` (chung với `hsl_trong_so`).
        idx, guard = _dai_cua(H, S)

        if tab_hue is not None:
            shift = tab_hue.take(idx) * (_HUE_MAX_DEG * guard)
            # Quấn vòng về [0, 360). Không quấn thì sắc độ âm hoặc vượt 360 làm `cvtColor` trả
            # về màu rác ở đúng vùng đỏ — vùng của tông da.
            hsv[..., 0] = np.mod(H + shift, 360.0)
        if tab_sat is not None:
            hsv[..., 1] = np.clip(S * (1.0 + tab_sat.take(idx) * guard), 0.0, 1.0)
        if tab_lum is not None:
            hsv[..., 2] = np.clip(
                V * np.exp2(tab_lum.take(idx) * (_LUM_STOPS * guard)), 0.0, 1.0)

        return np.clip(cv2.cvtColor(hsv, cv2.COLOR_HSV2BGR), 0.0, 1.0)

    return core.pmap(band, bgr)


# =================================================================================================
# Selective Color
# =================================================================================================

#: Thứ tự trường CMYK trong `SelectiveBand`.
_INKS = ("cyan", "magenta", "yellow", "black")

#: Chín dải của Photoshop, đúng thứ tự trong `SelectiveColorParams`.
SELECTIVE_BANDS = ("reds", "yellows", "greens", "cyans", "blues", "magentas",
                   "whites", "neutrals", "blacks")


def selective_touched(p: SelectiveColorParams | None) -> bool:
    if p is None:
        return False
    return any(getattr(getattr(p, b), ink)
               for b in SELECTIVE_BANDS for ink in _INKS)


def _selective_weight(name: str, b: np.ndarray, g: np.ndarray, r: np.ndarray,
                      mx: np.ndarray, mn: np.ndarray, md: np.ndarray) -> np.ndarray:
    """
    Trọng số của MỘT dải. Sáu dải màu lấy từ phép PHÂN TÍCH MỰC, ba dải trung tính lấy từ độ sáng.

    Phân tích mực: mọi màu RGB tách được ĐÚNG MỘT cách thành trắng + một màu bậc hai + một màu
    bậc nhất. Ví dụ r > g > b:

        (r, g, b) = b·(1,1,1) + (g-b)·(1,1,0) + (r-g)·(1,0,0)
                    ─trắng─    ────vàng────    ────đỏ─────

    Nên "lượng đỏ" của pixel này là `max - mid` và "lượng vàng" là `mid - min`. Đây không phải
    xấp xỉ — nó là một đẳng thức, và nó chính là cách máy in tách mực. Dải bậc nhất là kênh ĐẠT
    CỰC ĐẠI; dải bậc hai là phần bù của kênh đạt CỰC TIỂU (kênh lam nhỏ nhất ⇒ vàng, vì vàng =
    trắng trừ lam).

    Ba dải trung tính là một phân hoạch đơn vị theo độ sáng: với pixel xám tuyệt đối
    (`mx = mn = v`) thì `blacks + neutrals + whites = 1` ở mọi `v` — kiểm được bằng đại số, và
    nó là lý do kéo `neutrals` không để lại vệt ở chỗ giáp với `whites`.

    Dựng từng dải MỘT chứ không dựng cả chín rồi chọn. Đo ở 1600px: chỉnh một dải tốn 24.4 ms,
    chỉnh cả chín tốn 49.7 ms — tức mỗi dải thừa là 3 ms, và một lần chỉnh màu điển hình chỉ đụng
    tới một hoặc hai dải.
    """
    if name == "whites":
        return np.clip((mn - 0.5) * 2.0, 0.0, 1.0)
    if name == "blacks":
        return np.clip((0.5 - mx) * 2.0, 0.0, 1.0)
    if name == "neutrals":
        return np.clip(1.0 - np.abs(mx - 0.5) - np.abs(mn - 0.5), 0.0, 1.0)

    # Dải bậc NHẤT: kênh đạt cực đại, lượng mực = max - mid.
    if name == "reds":
        return (mx - md) * ((r >= g) & (r >= b))
    if name == "greens":
        return (mx - md) * ((g > r) & (g >= b))
    if name == "blues":
        return (mx - md) * ((b > r) & (b > g))

    # Dải bậc HAI: phần bù của kênh đạt cực tiểu, lượng mực = mid - min.
    if name == "cyans":
        return (md - mn) * ((r <= g) & (r <= b))
    if name == "magentas":
        return (md - mn) * ((g < r) & (g <= b))
    return (md - mn) * ((b < r) & (b < g))          # yellows


#: Mực màu ↔ kênh mà nó là phần bù. Cyan là phần bù của đỏ, magenta của lục, vàng của lam.
_INK_CHANNEL = {"cyan": 2, "magenta": 1, "yellow": 0}


def selective_color(bgr: np.ndarray, p: SelectiveColorParams | None) -> np.ndarray:
    """
    Selective Color của Photoshop: chỉnh bốn mực C/M/Y/K bên trong từng dải màu.

    HAI KHÔNG GIAN MỰC, và dùng hai cái là bắt buộc chứ không phải cho tiện:

    · **C, M, Y là PHẦN BÙ TỪNG KÊNH** — `c = 1 - r`, `m = 1 - g`, `y = 1 - b`.
      Bản đầu của hàm này tách đen hoàn toàn kiểu máy in (`c = (max - r) / max`) và nó SAI im
      lặng: theo định nghĩa đó, mọi pixel có kênh đỏ trội đều có `c = 0` đúng bằng 0, nên ở chế
      độ relative thanh Cyan của dải Reds KHÔNG BAO GIỜ đổi được một pixel nào — mà đó lại đúng
      là thanh dân retouch chân dung kéo nhiều nhất, vì nó là thanh chỉnh sắc da. Đo được: pixel
      đỏ (0.9, 0.1, 0.1) với `reds.cyan = +100` cho ra đúng chính nó.

    · **K là ĐEN TÁCH RA** — `k = 1 - max(r,g,b)`, dựng lại bằng `ch · (1 - k') / (1 - k)`.
      Ở đây thì tách đen mới là cái đúng, vì hai lý do. Phép dựng lại là một phép NHÂN ĐỀU lên
      cả ba kênh, nên thanh Black làm dải màu đậm hay nhạt đi mà không dịch sắc — đo được sắc độ
      lệch 0.00°. Và pixel đen tuyệt đối có `k = 1`, nên `blacks.black = -100` NÂNG được nó lên
      xám; nếu coi đen là "không có mực" thì nhân bao nhiêu cũng vẫn là 0 và thanh Black chết
      lặng ở đúng vùng nó sinh ra để chỉnh.

    Hai chế độ, đúng như Photoshop:
      · `relative` — lượng thêm tỉ lệ với lượng mực ĐANG CÓ: 50% magenta cộng 10% ra 55%. Không
        tạo ra mực từ chỗ trống, nên vùng trắng tinh không bị ngả màu (Photoshop ghi rõ điều này
        trong tài liệu). Đây là mặc định.
      · `absolute` — cộng thẳng điểm phần trăm: 50% cộng 10% ra 60%. Trắng tinh CÓ ngả màu.

    Nhiều dải cộng dồn được vì trọng số là hệ số nhân: một pixel cam nằm một phần trong `reds`,
    một phần trong `yellows`, và nó nhận đúng tổng có trọng số của hai chỉnh sửa — không có bậc
    nhảy ở chỗ giáp ranh.

    Kênh nào KHÔNG có mực nào tác động thì đi thẳng qua, không qua một phép tính nào. Đó là chốt
    giữ cho `1 - (1 - r)` (vốn không khứ hồi chính xác trên float32: 0.1 ra 0.100000024) không
    bao giờ chạm vào một kênh mà người dùng không hề đụng tới.
    """
    if not selective_touched(p):
        return bgr

    # Lượng mực từng dải là VÔ HƯỚNG — tính một lần ngoài band, band chỉ làm phần theo pixel.
    active = []
    for name in SELECTIVE_BANDS:
        sel = getattr(p, name)
        amounts = {ink: float(np.clip(getattr(sel, ink), -100.0, 100.0)) / 100.0
                   for ink in _INKS}
        if any(amounts.values()):
            active.append((name, amounts))
    if not active:
        return bgr
    relative = str(getattr(p, "mode", "relative") or "relative").lower() != "absolute"

    def _band(px_in: np.ndarray) -> np.ndarray:
        # Trọng số dải và cả bốn mực đều đọc ĐÚNG pixel của mình — không hàng xóm, không thống
        # kê toàn khung. Đo 2,54–3,02× ở 10 luồng. Hàng kiểm: tests/test_pmap.py.
        out = np.clip(px_in, 0.0, 1.0)
        b, g, r = out[..., 0], out[..., 1], out[..., 2]
        mx = np.maximum(np.maximum(b, g), r)
        mn = np.minimum(np.minimum(b, g), r)
        md = b + g + r - mx - mn

        acc: dict[str, np.ndarray | None] = {ink: None for ink in _INKS}
        for name, amounts in active:
            w = _selective_weight(name, b, g, r, mx, mn, md)
            for ink, a in amounts.items():
                if a == 0.0:
                    continue
                acc[ink] = w * a if acc[ink] is None else acc[ink] + w * a

        chans = [b, g, r]
        for ink, ci in _INK_CHANNEL.items():
            d = acc[ink]
            if d is None:
                continue
            v = 1.0 - chans[ci]
            chans[ci] = 1.0 - np.clip(v * (1.0 + d) if relative else v + d, 0.0, 1.0)

        if acc["black"] is not None:
            # `max` phải đo LẠI sau bước C/M/Y: hai bước nối tiếp nhau và lượng đen của pixel
            # đã đổi.
            top = np.maximum(np.maximum(chans[0], chans[1]), chans[2])
            d = acc["black"]
            k = 1.0 - top
            gain = 1.0 - np.clip(k * (1.0 + d) if relative else k + d, 0.0, 1.0)

            # Chia cho `top` đưa pixel về phần MỰC MÀU thuần (bỏ lớp đen ra), rồi nhân lại theo
            # lượng đen mới. Cả ba kênh chia và nhân cùng một số, nên đây là phép nhân đều —
            # sắc độ và độ rực đứng yên, chỉ độ đậm đổi.
            #
            # Ở `top = 0` (đen tuyệt đối) tỉ số là 0/0. Quy ước phần mực màu bằng 1, tức coi đen
            # tuyệt đối là trắng thuần bị phủ 100% đen — đúng như CMYK mô tả nó, và là ĐIỀU KIỆN
            # để `blacks.black = -100` nhấc được vùng đen lên xám. Nhân thẳng thì 0 nhân gì cũng
            # là 0 và thanh Black chết lặng ở đúng vùng nó sinh ra để chỉnh.
            black_px = top <= 0.0
            f = gain / np.maximum(top, 1e-12)
            chans = [np.where(black_px, gain, c * f) for c in chans]

        return np.clip(np.stack(chans, axis=-1), 0.0, 1.0)

    return core.pmap(_band, bgr)


# =================================================================================================
# Chuỗi bốn bước
# =================================================================================================


def apply(bgr: np.ndarray, lv: LevelsParams | None = None, cv_: CurveParams | None = None,
          hsl_p: HSLParams | None = None, sel: SelectiveColorParams | None = None) -> np.ndarray:
    """
    Cả bốn bước, đúng thứ tự chuỗi. Đầu vào và đầu ra đều là float32 BGR 0..1 ở sRGB gamma.

    Vì sao TÔNG trước rồi mới tới MÀU, và vì sao HSL trước Selective Color: xem khối chú thích
    ngay trước lời gọi hàm này trong `color.apply`.
    """
    out = apply_tone(bgr, lv, cv_)
    out = hsl(out, hsl_p)
    return selective_color(out, sel)


def touched(lv: LevelsParams | None = None, cv_: CurveParams | None = None,
            hsl_p: HSLParams | None = None, sel: SelectiveColorParams | None = None) -> bool:
    """Có nhóm nào trong bốn nhóm lệch khỏi mặc định không."""
    return (levels_touched(lv) or curve_touched(cv_)
            or hsl_touched(hsl_p) or selective_touched(sel))
