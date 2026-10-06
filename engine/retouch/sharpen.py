"""
Làm nét kiểu Camera Raw — bốn núm, chạy trên ĐÚNG MỘT kênh: kênh sáng L của Lab.

=================================================================================================
VÌ SAO CHỈ ĐỤNG KÊNH SÁNG
=================================================================================================
Làm nét cả ba kênh BGR là cách viết ngắn hơn và SAI ở mọi cạnh có tương phản MÀU. Ở một cạnh áo
đỏ trên nền lục, ba kênh có ba profile khác nhau; unsharp từng kênh riêng đẩy mỗi kênh một lượng
khác nhau, và cái còn lại trên cạnh là một sợi viền đổi màu.

ĐO ĐƯỢC, cạnh đỏ(0.72R)↔lục(0.62G), amount 100 radius 1.0:

        làm nét ba kênh BGR              max|Δa*| = 1.4688     max|Δb*| = 0.7188
        làm nét trên L                   max|Δa*| = 0.0781     max|Δb*| = 0.1406
        (đối chứng) chỉ đổi qua Lab
        rồi đổi về, KHÔNG sửa gì          max|Δa*| = 0.1719

Hàng thứ ba là hàng quan trọng. Lệch sắc mà bản làm-trên-L để lại còn NHỎ HƠN sai số của chính
phép đổi không gian màu — tức nó không đo được. Bản làm ba kênh thì lệch gấp 18.8 lần cái sàn
ấy. Và ở những pixel mà mặt nạ che kín, lệch là ĐÚNG 0 (max|ΔBGR| = 0.0e+00, xem `apply`).

Camera Raw làm trên L, và đây là lý do.

=================================================================================================
BỐN NÚM, BỐN CÂU HỎI KHÁC NHAU
=================================================================================================
    radius   Viền nét rộng bao nhiêu?        → sigma của unsharp, THEO TỈ LỆ CẠNH DÀI
    amount   Đẩy mạnh cỡ nào?                → hệ số nhân vào lớp chi tiết
    detail   Chi tiết NHỎ tới đâu được qua?  → chặn trên của dải tần được làm nét
    masking  Chỗ nào được làm nét?           → che vùng phẳng theo độ mạnh cạnh

Ba núm sau KHÔNG có tác dụng riêng khi `amount = 0` — xem `touched`.

HM-RT-20 thêm phương thức thứ hai `method = "rld"` (giải chập Richardson–Lucy: radius thành σ PSF
bằng pixel ẢNH GỐC, detail thành số vòng) + hai núm dùng chung `threshold` (ngưỡng) và `halo` (khống chế
quầng, chỉ USM) — xem khối cuối file. Mặc định `usm`/0/0 chạy ĐÚNG chuỗi phép cũ, trùng bit.

=================================================================================================
BẤT BIẾN ĐỘ PHÂN GIẢI — Ở ĐÂY NÓ KHÓ HƠN MỌI MODULE KHÁC
=================================================================================================
Các module chân dung quy mọi bán kính theo IPD. Làm nét thì KHÔNG có khuôn mặt để bám: nó chạy
trên toàn khung, kể cả ảnh phong cảnh không có người. Nên mốc quy chiếu ở đây là CẠNH DÀI, và
`REF_LONG_EDGE = 1600` được chọn đúng bằng khổ proxy mà người dùng duyệt.

Hệ quả bắt buộc: `sigma = radius × cạnh_dài / 1600`. Ở proxy (1067×1600, cạnh dài 1600),
`radius = 1.0` cho sigma đúng 1 pixel — trùng trực giác "radius 1.0 ≈ 1 pixel" của Lightroom.
Ở bản xuất (5464×8192, cạnh dài 8192 — cặp khổ này lấy từ `geometry.py`) cùng tham số cho sigma
5.12 px, tức viền nét chiếm ĐÚNG cùng một tỉ lệ khung hình. CẠNH DÀI chứ không phải chiều rộng:
ảnh dọc và ảnh ngang phải nhận cùng một xử lý.

ĐO ĐƯỢC (cạnh bậc đơn, cùng nội dung ở bốn khổ; bề rộng viền tính bằng equivalent width
Σ|Δ|/max|Δ|, quy về phần nghìn cạnh dài — chỉ số này liên tục dưới pixel, khác với "đếm số cột
vượt 5% đỉnh" vốn nhảy theo nấc nguyên và không đo nổi chênh lệch dưới một pixel):

        radius    800px     1600px    3200px    6400px       sigma tại 800 / 1600 / 3200 / 6400
        3.0       5.0197    4.9231    4.8971                  1.50  3.00  6.00  12.00
        2.0       3.3151    3.2897    3.2819                  1.00  2.00  4.00   8.00
        1.5       2.6743    2.5098    2.4615                  0.75  1.50  3.00   6.00
        1.0       2.4973    1.6575    1.6449    1.6409        0.50  1.00  2.00   4.00
        0.5       2.2500    1.2486    0.8288    0.8224        0.35  0.50  1.00   2.00

Bảng này phải đọc theo ĐƯỜNG CHÉO, không theo hàng. Quy tắc rút ra: hai khổ khớp nhau khi CẢ
HAI đều có sigma ≥ 1 px, và khớp rất chặt — 0.2% ở radius 1.0 (3200↔6400), 0.8% ở radius 0.5
(3200↔6400), 0.8% ở radius 2.0 (800↔1600). Chỗ lệch nặng luôn là chỗ khổ nhỏ tụt xuống dưới
sigma 1 px: radius 1.0 ở 800px là sigma 0.5, và một lưới rời rạc không vẽ nổi viền rộng nửa
pixel nên bề rộng đo được bị SÀN quanh 2 px và tỉ lệ phồng lên 50.7%.

Đây là giới hạn của DỮ LIỆU chứ không phải của phép quy đổi, và nó không sửa được bằng số: ảnh
800px đơn giản không chứa tần số mà radius 1.0 nhắm tới.

Hệ quả thực dụng cho đúng cặp khổ của app này. Proxy cạnh dài 1600 cho sigma 0.50..3.00 trên cả
hành trình thanh trượt; bản xuất cạnh dài 8192 cho 2.56..15.36. Cả hai đầu của bản xuất đều trên
1 px, nên bản xuất luôn nằm trong vùng khớp. Phía proxy chỉ có ĐÚNG đầu mút radius 0.5 (sigma
0.50) rơi dưới mốc, và ở đó bản xuất sẽ nét hơn proxy một chút — hướng lệch AN TOÀN, vì người
dùng nhận được nhiều chi tiết hơn thứ họ duyệt chứ không phải ít hơn.

Mặt nạ `masking` cũng phải bất biến, và chỗ đó tinh vi hơn: `cv2.Sobel` là đạo hàm của một nhân
3×3 CỐ ĐỊNH, nên trên ảnh lớn một cạnh trải rộng hơn và Sobel trả về đáp ứng nhỏ hơn — cùng bức
ảnh, cùng thanh trượt, hai mặt nạ khác hẳn nhau. Bản đầu tiên viết bằng Sobel.

Phép đo phải cẩn thận ở chỗ chọn ảnh thử. Lần đo đầu dùng ảnh nửa phẳng-có-nhiễu nửa sọc và cho
Sobel lệch 7.31× / đạo hàm Gaussian lệch 1.93× — nhưng con số 1.93× ấy KHÔNG có ý nghĩa, vì nửa
phẳng là nhiễu, mà nhiễu không phải nội dung bất biến tỉ lệ: thu nhỏ hai lần thì biên độ nhiễu
tự giảm, và mặt nạ có quyền đổi theo. Đo lại trên nội dung bất biến thật (tám dải tương phản từ
0.03 đến 0.60, dựng ở 1600² rồi thu nhỏ chính nó về 800²), lấy giá trị trung bình của mặt nạ:

        masking      đạo hàm Gaussian              Sobel 3×3
                     800px    1600px   lệch        800px    1600px   lệch
        25           0.025854 0.025889  0.1%       0.018148 0.009645   88.2%
        50           0.020234 0.020110  0.6%       0.013701 0.005886  132.8%
        75           0.018446 0.018143  1.7%       0.012014 0.004704  155.4%

Chênh hai bậc độ lớn. Với Sobel, cùng một preset cho ra da được làm nét ở preview và da KHÔNG
được làm nét ở bản xuất — mà người dùng không có cách nào biết trước.

Bản hiện tại dùng đạo hàm Gaussian giải tích ở đúng sigma đã chọn, chuẩn hoá theo sigma
(gamma = 1) — cùng cách `wrinkle._hessian` làm, và vì cùng một lý do.
"""
from __future__ import annotations

import cv2
import numpy as np

from . import core
from .params import SharpenParams

# =================================================================================================
# Hằng số
# =================================================================================================

#: Cạnh dài của ảnh quy chiếu. `radius = 1.0` cho sigma 1 pixel ở đúng khổ này.
#: 1600 chứ không phải 1024 hay 2048: đây là khổ proxy mà `pipeline` thu về, tức khổ người dùng
#: thật sự nhìn khi kéo thanh trượt.
REF_LONG_EDGE = 1600.0

#: Sàn của sigma, tính bằng pixel. DƯỚI ngưỡng này Gaussian rời rạc suy biến thành Dirac và cả
#: module hỏng IM LẶNG. Nhân 1D 3-tap mà OpenCV dựng ra, và biên độ lớn nhất của `l − blur(l)`
#: trên một cạnh bậc 0.15↔0.85:
#:
#:      sigma 0.20 → [0.0000, 1.0000, 0.0000]   max|l − blur(l)| = 0.000003   (KHÔNG làm nét gì)
#:      sigma 0.25 → [0.0003, 0.9993, 0.0003]   max|l − blur(l)| = 0.000240
#:      sigma 0.35 → [0.0163, 0.9673, 0.0163]   max|l − blur(l)| = 0.011669
#:      sigma 0.50 → [0.1065, 0.7870, 0.1065]   max|l − blur(l)| = 0.076258
#:
#: 0.35 là mốc đầu tiên còn cho lớp chi tiết một biên độ dùng được. Thấp hơn thì thanh amount kéo
#: hết cỡ cũng không đổi một pixel nào, và không có thông báo lỗi nào cả.
#:
#: Hệ quả phải nói rõ: trên ảnh nhỏ hơn ~1120px cạnh dài, `radius = 0.5` bị sàn này nuốt và núm
#: radius bão hoà ở đầu dưới.
SIGMA_MIN = 0.35

#: `amount = 100` nhân lớp chi tiết lên bao nhiêu lần.
#:
#: 1.25 chứ không phải 1.0: đo trên cạnh bậc 0.35↔0.65 (tương phản vừa, chưa chạm trần gamut) ở
#: radius 1.0 / detail 100 tại khổ 1600px, biên độ viền nét đỉnh theo amount là
#:
#:      amount   25      50      100     150
#:      Δ đỉnh   2.93 L  5.73 L  9.19 L  10.28 L
#:
#: amount 100 cho 9.19 đơn vị L ≈ 23/255 quanh tông trung — mức "nét rõ mà chưa gắt", đúng chỗ
#: amount 100 của Lightroom rơi vào. Từ 100 lên 150 chỉ thêm 1.09 L vì kẹp mềm đã ăn vào; đó là
#: chủ ý, đầu trên của thanh trượt phải khó phá ảnh. Ba nấc đầu gần như tuyến tính (2.93 / 5.73
#: — tỉ lệ 1.96 cho đúng hai lần amount), tức núm vẫn "đọc" được ở khoảng người ta hay dùng.
AMOUNT_GAIN = 1.25

#: Ở `detail = 0`, lớp chi tiết được dựng từ hiệu HAI Gaussian: sigma×hệ số này, trừ sigma.
#:
#: QUÉT ĐO ĐƯỢC (ảnh nhiễu trắng 2048², radius 2.0 tức sigma 2.56; HF = phần năng lượng phổ nằm
#: trên nửa trên dải tần; biên độ = độ lệch chuẩn của Δ):
#:
#:      FINE    HF ở detail 0 → 100      biên độ detail 0 / detail 100
#:      0.25    0.479 → 0.834  (1.7×)    0.44
#:      0.45    0.080 → 0.834 (10.4×)    0.19
#:      0.70    0.061 → 0.834 (13.6×)    0.07
#:
#: Đây là một đánh đổi, không phải một cực trị. FINE nhỏ thì hai đầu núm chỉ cách nhau 1.7 lần
#: về phân bố tần — người dùng kéo cả hành trình mà không thấy đổi CHẤT, chỉ thấy đổi lượng.
#: FINE lớn thì ở detail 0 lớp chi tiết chỉ còn 7% biên độ, và núm bị đọc thành công tắc tắt
#: tiếng; hơn nữa 0.70 chỉ mua thêm được 1.3 lần tách tần so với 0.45 (13.6× so với 10.4×) mà
#: phải trả bằng gần hết biên độ còn lại. 0.45 giữ 10.4 lần tách tần với 19% biên độ ở đầu dưới.
DETAIL_FINE = 0.45

#: Trần của lượng nét cộng vào MỘT pixel, đơn vị L đã chuẩn hoá (0.12 = 12 đơn vị L).
#: Xem `_soft_clamp` để biết vì sao là kẹp MỀM chứ không phải `np.clip`.
HALO_LIMIT = 0.12

#: Kẹp mềm bắt đầu bẻ ở đâu, tính theo tỉ lệ của `HALO_LIMIT`. Dưới mốc này là ĐỒNG NHẤT tuyệt
#: đối — chi tiết nhỏ (lỗ chân lông, sợi tóc, vân vải) không bị đụng tới chút nào. Đo trên cạnh
#: 0.15↔0.85, so bản có kẹp với bản đặt `HALO_LIMIT = ∞`:
#:
#:      amount    25       50       100      150
#:      có kẹp    6.68 L   9.63 L   10.84 L  11.19 L
#:      không     6.68 L  13.42 L   15.12 L  15.12 L
#:
#: Ở amount 25 hai hàng TRÙNG NHAU tuyệt đối — bộ kẹp chưa tồn tại. Nó chỉ vào cuộc từ amount 50.
#: (Hàng "không kẹp" đứng yên ở 15.12 từ amount 100 trở đi vì lúc đó chính GAMUT là cái chặn —
#: tức bỏ kẹp mềm không có nghĩa là không kẹp, chỉ có nghĩa là để một phép clip CỨNG khác làm
#: thay, ở chỗ tệ hơn.)
HALO_KNEE = 0.55

#: Sigma của phép đo cạnh, tính theo bội của sigma làm nét.
#:
#: 1.5 chứ không phải 1.0: viền unsharp trải tới khoảng ±2 sigma quanh cạnh, còn sống gradient ở
#: sigma bằng nhau chỉ rộng ±1.2 sigma. Dùng 1.0 thì mặt nạ hụt mất phần NGOÀI của viền, và ở
#: masking cao cái còn lại là một sợi nét lõi có rìa bị cắt cụt — nhìn như viền bị "gặm".
MASK_SCALE = 1.5

#: Độ mạnh cạnh (đã chuẩn hoá theo sigma) được coi là "cạnh mạnh hết cỡ".
#:
#: Đạo hàm Gaussian chuẩn hoá gamma = 1 của một cạnh bậc biên độ H cho đỉnh đúng H/√(2π) =
#: 0.3989·H, KHÔNG phụ thuộc sigma — đó chính là lý do chọn cách chuẩn hoá này, và nó đo được:
#:
#:      cạnh (BGR)     H (đơn vị L/100)   gm ở σm=1.50   gm ở σm=4.50   lý thuyết H/√2π
#:      0.00 → 1.00    1.000              0.3835         0.3969         0.3989
#:      0.25 → 0.75    0.504              0.1935         0.2002         0.2012
#:      0.35 → 0.65    0.300              0.1150         0.1190         0.1196
#:      0.42 → 0.58    0.158              0.0607         0.0629         0.0632
#:
#: Sai 1% ở sigma lớn, 4% ở sigma nhỏ (rời rạc hoá nhân). 0.15 ứng với H ≈ 0.376, tức một cạnh
#: chênh 37.6 đơn vị L: mi mắt (L≈25) trên da (L≈65) rơi đúng vào đó, và mọi cạnh mạnh hơn thế
#: bão hoà về 1.0 nên KHÔNG bị masking đụng tới dù kéo hết cỡ.
MASK_EDGE_FULL = 0.15

#: Số mũ của mặt nạ ở `masking = 100`.
#:
#: Mặt nạ là `gn ** (t · MASK_GAMMA_MAX)` với `gn` là độ mạnh cạnh đã chuẩn hoá về 0..1.
#: Dạng luỹ thừa chứ không phải `smoothstep(lo, hi)` là một lựa chọn có lý do đắt: bản smoothstep
#: viết trước cho mặt nạ = 0 ở vùng phẳng ngay từ masking = 10, vì vùng phẳng có gn ≈ 0.005 và
#: mọi ngưỡng dưới đều đã nằm trên nó. Núm trở thành công tắc bật/tắt ở một phần mười hành trình.
#: Luỹ thừa thì liên tục theo `t`, cho ĐÚNG mặt nạ hằng 1.0 tại t = 0 (số mũ 0), và bão hoà đúng
#: 1.0 ở mọi cạnh mạnh. Số 6.0: ở masking = 100, gn = 0.5 còn lại 1.6%, gn = 0.9 còn 53%.
MASK_GAMMA_MAX = 6.0


# =================================================================================================
# Tiện ích
# =================================================================================================


def _gauss(a: np.ndarray, sigma: float) -> np.ndarray:
    """Gaussian theo SIGMA (không phải theo kernel như `core.blur`) — kernel để OpenCV tự suy."""
    return cv2.GaussianBlur(a, (0, 0), sigmaX=float(sigma), sigmaY=float(sigma),
                            borderType=cv2.BORDER_REPLICATE)


def _dog_kernels(sigma: float) -> tuple[np.ndarray, np.ndarray]:
    """
    Nhân 1D `g` và `g'` dựng GIẢI TÍCH.

    Chép lại ý của `wrinkle._gauss_kernels` thay vì import chéo, cùng lý do `grading._LUMA_BGR`
    lặp lại `color._LUMA_BGR`: sáu dòng dựng nhân không đáng để buộc hai module vào nhau, và
    `wrinkle` còn kéo theo cả Frangi.
    """
    s = float(sigma)
    r = int(max(1, round(3.5 * s)))
    x = np.arange(-r, r + 1, dtype=np.float32)
    g = np.exp(-(x * x) / (2.0 * s * s))
    g /= g.sum()
    return g.astype(np.float32), ((-x / (s * s)) * g).astype(np.float32)


def _soft_clamp(x: np.ndarray, lim: float) -> np.ndarray:
    """
    Kẹp MỀM biên độ về `lim`: ĐỒNG NHẤT dưới `HALO_KNEE·lim`, rồi cong tiệm cận lên `lim`.

    VÌ SAO KHÔNG DÙNG `np.clip`. Clip cứng biến mọi đỉnh viền vượt ngưỡng thành một mặt PHẲNG có
    đúng giá trị ngưỡng. Trên một cạnh CONG — vành tai, sống mũi, viền tóc — cả một dải dài dọc
    cạnh bị ép về cùng một số, và cái hiện ra là một sợi chỉ trắng đều tăm tắp viền quanh vật,
    tức đúng cái halo đang muốn tránh, chỉ có điều giờ nó phẳng nên còn lộ hơn.

    ĐO ĐƯỢC, amount 150 radius 1.5, đếm số pixel có |Δ| nằm trong 0.1% của đỉnh:

        đĩa tròn bán kính 180 px, tương phản ĐỀU dọc chu vi (chu vi ≈ 1131 px)
            clip cứng   1016 px dính trần   (90% chu vi hàn vào một giá trị)
            kẹp mềm      420 px             (37%)
        đĩa tròn, tương phản ĐỔI DẦN dọc chu vi
            clip cứng      8 px             kẹp mềm  2 px

    Hàng đầu là ca xấu nhất và cũng là ca thật nhất: một vật có viền tương phản đều quanh nó.

    VÌ SAO KHÔNG DÙNG `tanh`. Không phải vì tốc độ — đo trên mảng float32 2048², `np.tanh` mất
    6.8 ms còn dạng hữu tỉ này 7.5 ms, tanh còn NHANH HƠN một chút. Lý do là hình dạng: tanh bẻ
    ngay từ 0, nên nó bào cả những chi tiết nhỏ vốn chẳng liên quan gì tới halo. Ở x = 0.05
    (biên độ chi tiết da bình thường, `lim` = 0.12) tanh trả 0.0473 — mất 5.4%; dạng có đầu gối
    trả đúng 0.0500. Halo chỉ xảy ra ở đỉnh; bộ kẹp cũng chỉ nên có mặt ở đỉnh.

    VÌ SAO KHÔNG CÓ `np.where`. Bản đầu viết `where(a <= knee, a, knee + span·over/(span+over))`
    và mất 18.1 ms — gấp 2.4 lần bản không nhánh. Mẹo bỏ nhánh: `over = max(a − knee, 0)` bằng 0
    ở nhánh dưới, nên `min(a, knee) + span·over/(span+over)` tự cho ra `a` ở dưới đầu gối và cho
    ra công thức cong ở trên, bằng MỘT biểu thức. Hết nhánh, hết một lượt quét.

    VÌ SAO `min(a, knee)` CHỨ KHÔNG PHẢI `a − over²/(span+over)`. Hai cái bằng nhau về đại số, và
    bản thứ hai rẻ hơn một phép (9.4 ms so với 9.8 ms ở 2048²). Nó vẫn bị bỏ, vì nó TRỪ HAI SỐ
    GẦN BẰNG NHAU: với `a` lớn thì `over²/(span+over) ≈ a`, và hiệu của chúng mất hết chữ số có
    nghĩa. Đo được, `lim` = 0.12:

            x = 1e6         dạng trừ → 0.12500000   dạng min → 0.12000000
            |x| ≤ 20·lim    dạng trừ: min(diff) = −2.4e-07   dạng min: +6.0e-08

    Cột thứ hai mới là cột giết nó: độ dốc ÂM nghĩa là hàm kẹp KHÔNG đơn điệu, tức ở đỉnh viền
    có chỗ cộng thêm biên độ lại cho ra ít nét hơn — đảo tương phản, đúng thứ một bộ chống-halo
    phải tuyệt đối không được làm. Nó chỉ lộ ra ở biên độ lớn, tức đúng chỗ bộ kẹp tồn tại để
    phục vụ. 0.4 ms cho một hàm đơn điệu thật là món hời.

    `np.maximum(over, 0)` KHÔNG phải phòng xa: thiếu nó thì mẫu số `span + over` đổi dấu ngay
    tại `|x| = lim − 2·knee` (âm khi knee > lim/2) và ra `inf` giữa vùng phẳng.
    """
    knee = np.float32(HALO_KNEE * lim)
    span = np.float32(lim - HALO_KNEE * lim)
    a = np.abs(x)
    over = np.maximum(a - knee, np.float32(0.0))
    return np.copysign(np.minimum(a, knee) + span * (over / (span + over)), x)


# =================================================================================================
# Bốn núm
# =================================================================================================


def sigma_for(shape, radius: float) -> float:
    """
    `radius` (0.5..3.0) → sigma tính bằng pixel cho ĐÚNG khổ ảnh này.

    Đây là hàm giữ bất biến số một của cả repo. Xem `REF_LONG_EDGE` và `SIGMA_MIN`.
    """
    long_edge = float(max(int(shape[0]), int(shape[1])))
    r = float(np.clip(float(radius), 0.5, 3.0))
    return max(SIGMA_MIN, r * long_edge / REF_LONG_EDGE)


def detail_layer(l: np.ndarray, soft: np.ndarray, sigma: float, detail: float) -> np.ndarray:
    """
    Tách lớp chi tiết, với `detail` quyết định BAO NHIÊU PHẦN TẦN CAO được cho qua.

    CÁCH CÀI, VÀ VÌ SAO. `l − blur(l, σ)` là một bộ lọc THÔNG CAO: nó cho qua mọi thứ trên tần
    cắt 1/σ, kể cả nhiễu một pixel. Muốn `detail` chặn được đầu TRÊN của dải đó thì phải có một
    tần cắt THỨ HAI ở phía trên. Nên lớp chi tiết ở đây là

        d = [ t·l + (1−t)·blur(l, σ·DETAIL_FINE) ] − blur(l, σ)        với t = detail/100

    Ở `t = 1` số hạng đầu là chính `l`: thông cao thuần, mọi chi tiết nhỏ đều qua.
    Ở `t = 0` nó thành `blur(l, 0.45σ) − blur(l, σ)`, một hiệu-hai-Gaussian, tức bộ lọc THÔNG
    DẢI chỉ giữ dải giữa 1/σ và 1/(0.45σ). Thành phần một-hai pixel bị chặn, chỉ còn viền lớn.
    `t` ở giữa nội suy tuyến tính giữa hai bộ lọc đó — và vì cả hai đều là "cái gì đó trừ đi
    cùng một `soft`", phép nội suy chỉ tốn MỘT lượt Gaussian phụ chứ không phải hai lần cả chuỗi.

    ĐO ĐƯỢC — phần năng lượng phổ của Δ nằm trên nửa trên dải tần (ảnh nhiễu trắng 2048²,
    amount 100), cùng độ lệch chuẩn của Δ để thấy nó KHÔNG chỉ là một núm âm lượng:

        radius  σ      detail 0   25      50      100        std 0 → std 100
        1.0     1.28   0.774      0.837   0.874   0.911      1.73 → 3.87 L
        2.0     2.56   0.080      0.544   0.729   0.834      0.78 → 4.07 L
        3.0     3.84   0.021      0.605   0.750   0.817      0.52 → 4.11 L

    Cột HF là phép đo PHÂN BỐ — nó chia cho tổng năng lượng, nên một núm chỉ đổi âm lượng sẽ cho
    cả hàng BẰNG NHAU. Ở radius 3.0 nó đi từ 0.021 lên 0.817 (39 lần), tức gần như toàn bộ dải
    tần cao bị chặn ở detail 0 và được mở ở detail 100. Ở radius 1.0 khoảng cách hẹp hơn nhiều
    (0.774 → 0.911) vì σ = 1.28 px đã sát Nyquist — phía trên nó gần như không còn dải nào để mà
    chặn thêm. Đó là hành vi ĐÚNG, không phải khuyết điểm: `detail` chỉ có nghĩa khi `radius` đã
    chừa ra một dải tần ở phía trên để nó cắt.

    CÁCH ĐÃ THỬ MÀ HỎNG: cho `detail` chỉnh thẳng sigma, σ_eff = σ·(2 − t). Nó đổi tần cắt DƯỚI
    chứ không phải tần cắt TRÊN, nên nó chỉ là một bản sao mờ hơn của núm `radius`. Đo được:

        σ_eff        bề rộng viền (eqw)   HF trên ảnh nhiễu
        2.00 px      3.90 px              0.834
        4.00 px      7.05 px              0.811

    Bề rộng viền đổi 1.81 lần trong khi phân bố tần đứng yên (0.834 → 0.811, tức 2.8%). Nghĩa là
    cái núm ấy chỉ đang làm lại công việc của `radius`. Hai núm cùng làm một việc thì tệ hơn một
    núm — người dùng mất cả buổi để phát hiện ra chúng chồng lấn.
    """
    t = core.norm(detail)
    if t >= 1.0:
        return l - soft
    fine = _gauss(l, sigma * DETAIL_FINE)
    if t <= 0.0:
        return fine - soft
    return (l * np.float32(t) + fine * np.float32(1.0 - t)) - soft


def edge_mask(l: np.ndarray, sigma: float, masking: float) -> np.ndarray | None:
    """
    Mặt nạ "chỉ làm nét chỗ có cạnh". Trả `None` khi `masking = 0` (không mặt nạ, làm nét đều).

    ĐÂY LÀ NÚM QUAN TRỌNG NHẤT VỚI CHÂN DUNG, và lý do rất cụ thể: da người là một mặt gần phẳng
    phủ nhiễu biên độ thấp. Làm nét đều tay thì lượng nét rót vào da bằng đúng lượng rót vào sợi
    mi, mà da không có gì để làm nét — cái được khuếch đại chỉ là nhiễu cảm biến và lỗ chân lông.
    Kết quả là làn da RỖ.

    ĐO ĐƯỢC — ảnh 1600² nửa trái phẳng (xám 0.5 + nhiễu σ = 1.5/255), nửa phải sọc 0.25/0.75
    chu kỳ 60 px; amount 100, radius 1.0, detail 50; đơn vị L:

        masking     |Δ| nửa phẳng    |Δ| nửa cạnh    tỉ lệ phẳng/cạnh
          0           0.436276         0.476092        0.916370
         25           0.006497         0.427321        0.015204
         50           0.003269         0.397646        0.008222
         75           0.001751         0.379713        0.004612
        100           0.000954         0.362968        0.002630

    Tỉ lệ giảm **348 lần** từ đầu này sang đầu kia của núm, và giảm ĐƠN ĐIỆU — không có nấc nào
    đảo chiều. Hai cột đầu mới là chỗ đáng đọc: nửa PHẲNG tụt 457 lần (0.4363 → 0.000954) trong
    khi nửa CẠNH chỉ tụt 1.31 lần (0.4761 → 0.3630). Mặt nạ che vùng phẳng chứ không hạ âm lượng
    chung — nếu nó hạ âm lượng chung thì hai cột phải tụt cùng một hệ số và tỉ lệ sẽ đứng yên.

    Trên một vùng phẳng ĐỦ XA cạnh, `masking = 100` cho `max|Δ| = 0.0e+00` — không phải nhỏ mà
    ĐÚNG BẰNG KHÔNG, từng bit. Xem `apply`, phần công thức hiệu.

    CÁCH DỰNG. Độ mạnh cạnh = biên độ gradient của L, đo bằng đạo hàm Gaussian giải tích ở
    sigma = σ·MASK_SCALE rồi nhân lại sigma đó (chuẩn hoá gamma = 1). Phép nhân ấy là thứ làm nó
    BẤT BIẾN ĐỘ PHÂN GIẢI — xem bảng Sobel ở docstring đầu file, và bảng gm ở `MASK_EDGE_FULL`.

    "Làm mượt nhẹ" mà spec yêu cầu nằm SẴN trong phép đo, không phải một lượt blur thêm: đạo hàm
    Gaussian ở sigma lớn hơn σ chính là gradient đã được làm mượt. Bản đầu tiên làm hai bước
    (Sobel rồi blur) và phải bù lại đỉnh bị blur ăn mất bằng một hệ số √(1+k²) tính tay — thừa
    một lượt lọc toàn ảnh và một hằng số không ai kiểm chứng được.
    """
    t = core.norm(masking)
    if t <= 0.0:
        return None
    s = float(sigma) * MASK_SCALE
    g, g1 = _dog_kernels(s)
    b = cv2.BORDER_REPLICATE
    gx = cv2.sepFilter2D(l, cv2.CV_32F, g1, g, borderType=b)
    gy = cv2.sepFilter2D(l, cv2.CV_32F, g, g1, borderType=b)
    gm = cv2.magnitude(gx, gy) * np.float32(s / MASK_EDGE_FULL)
    gn = np.clip(gm, 0.0, 1.0)
    # `cv2.pow` chứ không phải `**`: cùng lý do đã ghi ở `core.linear`, và ở đây mảng chạy trên
    # mỗi khung preview nên khoản chênh rơi thẳng vào chỗ người dùng cảm nhận được.
    return cv2.pow(gn, float(t) * MASK_GAMMA_MAX)


# =================================================================================================
# API
# =================================================================================================


def touched(p: SharpenParams | None) -> bool:
    """
    Chỉ `amount` mở được bước này.

    `radius`, `detail`, `masking` một mình KHÔNG tính là đã chạm: cả ba chỉ định hình lớp chi
    tiết và mặt nạ, rồi tất cả được nhân với `amount`. Tính chúng vào đây là bắt cả chuỗi
    BGR→Lab→lọc→Lab→BGR chạy để cộng một mảng toàn số 0 — 30 ms ở 1600×1067, 227 ms ở 12 MP, và
    không đổi nổi một pixel. Tệ hơn cả cái giá đó: vòng Lab tự nó lệch tới 1.15/255 (bảng trong
    `apply`), nên bất biến "preset mặc định ⇒ max|Δ| = 0" sẽ chết ở đúng đây.
    """
    return p is not None and float(p.amount) > 0.0


def apply(bgr: np.ndarray, p: SharpenParams | None,
          kich_khung: "tuple[int, int] | None" = None,
          canh_goc: "int | None" = None) -> np.ndarray:
    """
    Làm nét. `bgr` là float32 BGR 0..1 ở GAMMA; trả về MẢNG MỚI.

    `kich_khung` (h, w) là KHỔ QUY CHIẾU cho sigma khi `bgr` chỉ là MỘT MẢNH của khung —
    đường ROI đuôi (pipeline `_thu_roi_duoi`) cắt cửa sổ quanh nét cọ
    rồi gọi vào đây. Bất biến số một của module là `sigma = radius · cạnh_dài / 1600`
    (xem `sigma_for`): để mặc nó đọc `src.shape` của mảnh thì sigma co theo cỡ mảnh và viền
    nét trong mảnh KHÁC viền nét toàn khung — lệch lộ liễu, không phải lệch một bit. Mặc định
    `None` giữ nguyên đường cũ từng bit: mảng vào chính là cả khung.

    ================================================================================
    CÔNG THỨC HIỆU — chỗ khác biệt lớn nhất so với bản viết thẳng
    ================================================================================
    Cách hiển nhiên là `to_lab → sửa L → from_lab` rồi trả thẳng kết quả. Nó SAI ở một
    chỗ không nhìn ra được nếu chỉ đo `max|Δ|` của cả ảnh: vòng BGR→Lab→BGR của OpenCV ở
    float32 KHÔNG khép kín. Đo trên ba ảnh, chỉ đổi qua Lab rồi đổi về, không sửa gì:

            ảnh nhiễu quanh 0.5    max|Δ| BGR = 0.506/255    max|ΔL| = 0.134
            ảnh ngẫu nhiên đều     max|Δ| BGR = 1.150/255    max|ΔL| = 0.226
            xám phẳng 0.5          max|Δ| BGR = 0.004/255    max|ΔL| = 0.000

    Nghĩa là bản viết thẳng rắc một lớp nhiễu tới 1.15/255 lên TOÀN BỘ ảnh, kể cả những
    pixel mà mặt nạ đã che kín. Đúng chỗ núm `masking` hứa là "không đụng tới da", nó vẫn
    đụng. Đo lại được: ở masking = 100, |Δ| trung bình ở nửa phẳng bị SÀN ở 0.0036 L và
    không giảm thêm dù kéo núm — cái sàn đó chính là vòng Lab, không phải phép làm nét.

    Nên ở đây trả về `bgr + (from_lab(L mới) − from_lab(L cũ))`. Vòng Lab xuất hiện ở CẢ
    HAI số hạng nên nó tự triệt tiêu: chỗ nào `add` bằng 0 thì hai lần `from_lab` nhận
    ĐÚNG cùng một mảng đầu vào từng bit, ra đúng cùng một kết quả từng bit, hiệu bằng 0
    tuyệt đối, và pixel ra là pixel vào KHÔNG SUY SUYỂN.

    ĐO LẠI SAU KHI ĐỔI:
            sàn |Δ| ở nửa phẳng, masking 100      0.0036 L  →  0.000954 L
            max|Δa*| trên cạnh màu                0.1719    →  0.0781
            max|ΔBGR| ở vùng mặt nạ che kín       ~0.004    →  0.0e+00  (đúng bằng 0)

    GIÁ PHẢI TRẢ, đo thật (đã làm nóng, lấy trung vị của 7 lần — số đo một-phát-lạnh ở đây
    phồng lên gấp ba và không dùng được): thêm một lượt `from_lab` là 3 ms ở 1600×1067, tức
    11% của cả bước (30 ms); ở 4000×3000 là 21 ms trên 227 ms, tức 9%. Đổi một phần mười lấy
    việc module không còn đụng vào pixel mà nó không có quyền đụng là đáng.

    Đây cũng là thứ làm phần headroom tự lo được. `core.to_lab` kẹp đầu vào về 0..1, nên
    một pixel 1.30 vào sẽ thành L = 100 ở cả hai số hạng; nếu `add` đẩy L lên nữa thì
    `np.clip(·, 0, 100)` giữ nguyên, hiệu bằng 0, và `bgr + 0` trả lại đúng 1.30. Kiểm
    chứng: ảnh vào trải [-0.2000, 1.2000] cho ảnh ra trải [-0.2029, 1.2000] — không có
    giá trị nào bị ép về 0..1. Bản trước phải quét `min`/`max` toàn ảnh rồi cộng bù một
    mảng `spill` riêng mới làm được đúng việc đó.

    ================================================================================
    KHÔNG KẸP BIÊN TÔNG
    ================================================================================
    Hai chỗ `clip` trong thân hàm đều là điều kiện HỢP LỆ CỦA KHÔNG GIAN MÀU chứ không phải
    cắt tông: `L` phải nằm trong 0..100 để `cv2.cvtColor` có nghĩa. Vùng sáng vượt 1.0 của
    ảnh vào đi qua nguyên vẹn nhờ công thức hiệu ở trên.

    KHÔNG NÉM. Mọi hỏng hóc trả về `bgr` nguyên vẹn — người dùng còn 40 thanh trượt khác
    đang đúng, không có lý do gì để hỏng cả lần render vì một bước làm nét.

    `canh_goc` (HM-RT-20) — cạnh dài của ẢNH GỐC (px), chỉ phương thức `rld` đọc: bán kính giải
    chập tính bằng điểm ảnh THẬT của file gốc, nên khung xem 1600 phải quy nó xuống theo tỉ lệ
    khung/gốc. `None` = khung này CHÍNH LÀ ảnh gốc. Phương thức `usm` không đọc — đường cũ y nguyên.
    """
    if not touched(p):
        return bgr
    try:
        src = np.asarray(bgr, dtype=np.float32)
        if src.ndim != 3 or src.shape[2] != 3:
            return bgr
        kich = kich_khung if kich_khung is not None else src.shape
        nguong, quang = _nguong_of(p), _quang_of(p)
        if method_of(p) == "rld":
            sigma = sigma_rl(kich, p.radius, canh_goc)
            if sigma < SIGMA_MIN:
                # Khổ này không chứa tần số mà bán kính giải chập nhắm tới (khung xem 1600 của ảnh
                # 45 MP: σ 1 px gốc = 0,2 px ở đây) — xem `sigma_rl`. Trả ĐÚNG mảng vào.
                return bgr
            # `halo` KHÔNG áp cho RL — xem `_khong_che_quang` (nó chặn đúng việc giải chập làm).
            return _net_tren_L(src, sigma, p.amount, p.detail, p.masking,
                               nguong=nguong, rl_vong=rl_iterations(p.detail))
        sigma = sigma_for(kich, p.radius)
        if nguong > 0.0 or quang > 0.0:
            return _net_tren_L(src, sigma, p.amount, p.detail, p.masking,
                               nguong=nguong, quang=quang)
        return _net_tren_L(src, sigma, p.amount, p.detail, p.masking)
    except Exception:
        return bgr


def _net_tren_L(src: np.ndarray, sigma: float, amount: float, detail: float,
                masking: float, *, nguong: float = 0.0, quang: float = 0.0,
                rl_vong: int = 0) -> np.ndarray:
    """
    LÕI làm nét trên L với `sigma` ĐÃ TÍNH SẴN (px) — dùng chung cho `apply` và `output_sharpen`.

    Tách ra (HM-RT-03) để bước làm nét đầu ra KHÔNG dựng bản thứ hai của công thức hiệu,
    kẹp mềm và mặt nạ cạnh: hai bản là hai chỗ để một bên được sửa còn bên kia thì không. Khác
    nhau duy nhất giữa hai người gọi là CÁCH RA SIGMA — `apply` quy theo cạnh dài
    (`sigma_for`), `output_sharpen` tính thẳng bằng pixel đầu ra. Thân hàm là thân cũ của
    `apply`, chép nguyên thứ tự phép — `apply` trùng từng bit bản trước khi tách (đo bằng
    `engine/tests/test_net_xuat.py` + `test_sharpen.py`). Công thức hiệu: xem docstring `apply`.

    HM-RT-20 thêm ba khoá, cả ba mặc định TẮT và khi tắt thân hàm chạy ĐÚNG chuỗi phép cũ:
        `rl_vong > 0`  lớp chi tiết là `u − l` của giải chập RL thay cho `detail_layer` (xem `rl_L`);
        `nguong > 0`   nhân trọng số ngưỡng lên lớp chi tiết TRƯỚC kẹp mềm (`_trong_so_nguong`);
        `quang > 0`    kẹp phần vượt khoảng [min, max] láng giềng SAU kẹp mềm (`_khong_che_quang`).
    Mặt nạ cạnh vẫn nhân SAU CÙNG — khuôn RawTherapee `intp(blend, L mới, L cũ)`.
    """
    lab = core.to_lab(src)
    l = lab[..., 0] * np.float32(0.01)

    m: "np.ndarray | None"
    if rl_vong > 0:
        # Mặt nạ dựng TRƯỚC để RL bỏ qua các ô mà mặt nạ che kín (không làm việc cho số 0).
        m = edge_mask(l, sigma, masking)
        d = rl_L(l, sigma, rl_vong, m)
        d -= np.maximum(l, np.float32(RL_EPS))
        k = float(np.clip(float(amount), 0.0, 150.0)) / 100.0
    else:
        soft = _gauss(l, sigma)
        d = detail_layer(l, soft, sigma, detail)
        k = float(np.clip(float(amount), 0.0, 150.0)) / 100.0 * AMOUNT_GAIN

    x = d * np.float32(k)
    if nguong > 0.0:
        x *= _trong_so_nguong(d, nguong)
    add = _soft_clamp(x, HALO_LIMIT)
    if quang > 0.0:
        add = _khong_che_quang(l, add, sigma, quang)

    if rl_vong <= 0:
        m = edge_mask(l, sigma, masking)
    if m is not None:
        add = add * m

    # `from_lab` với L GỐC. Phải chụp trước khi sửa `lab` — nó là mẫu số của công thức hiệu.
    base = core.from_lab(lab)

    # Cộng thẳng vào `lab[..., 0]` (thang 0..100) chứ không dựng lại từ `l`.
    #
    # Đã ĐO cụ thể chỗ này vì nó trông như bắt bẻ vặt: trên 262144 giá trị L ngẫu nhiên,
    # `(L·0.01f)·100f` trả về đúng `L` từng bit ở **100%** số pixel, nên hai cách viết cho
    # cùng một ảnh. Vẫn giữ cách này, vì cái cần ở đây là một BẢO ĐẢM chứ không phải một
    # may mắn làm tròn: `x + 0.0 == x` đúng với mọi x hữu hạn theo định nghĩa IEEE-754, còn
    # `(x·0.01f)·100f == x` chỉ đúng cho đúng cặp hằng số này trên đúng dải này. Toàn bộ
    # công thức hiệu ở trên dựng lên để có tính chất "add = 0 ⇒ pixel không đổi TỪNG BIT";
    # để nó treo vào một sự trùng hợp là hỏng chính thứ vừa xây.
    lab[..., 0] = np.clip(lab[..., 0] + add * np.float32(100.0), 0.0, 100.0)
    out = core.from_lab(lab)

    del lab
    out -= base
    del base
    out += src
    return out


# =================================================================================================
# LÀM NÉT ĐẦU RA (HM-RT-03) — bù độ mềm của phép THU về khổ xuất
# =================================================================================================
#
# Xuất 2048 px từ ảnh 45 MP là thu 4 lần bằng `INTER_AREA` (`pipeline._fit_export`). Phép trung
# bình hộp một-pixel-đầu-ra có MTF sinc(f): còn 0,64 ở Nyquist, nên mi, sợi tóc, ren váy tới tay
# khách mềm hơn chính tấm ảnh đã duyệt. Đây là bước «Output Sharpening» của Lightroom — học ý từ
# RawTherapee (GPL-3, chỉ tham khảo, không chép mã): `rtengine/simpleprocess.cc:2060-2104` (làm nét
# riêng SAU khi resize, bằng bộ tham số riêng) và `rtengine/procparams.cc:2895-2901` (mặc định RL
# deconvolution bán kính 0,45). SKY chọn USM trên L thay cho RL: dùng LẠI đúng lõi `_net_tren_L`
# (công thức hiệu + kẹp mềm + mặt nạ cạnh) đã đo ở đầu file, không đẻ bộ làm nét thứ hai.
#
# BA KHÁC BIỆT với `apply`, cả ba có lý do:
#   1. SIGMA THEO PIXEL ĐẦU RA, không theo cạnh dài: bước này bù cho LƯỚI PIXEL của file, không
#      cho nội dung ảnh — 0,6 px là 0,6 px dù file 1350 hay 5315 px.
#   2. KHÔNG CHẠY TRÊN KHUNG XEM: nó chỉ có nghĩa sau một phép thu, và khung xem đã là ảnh thu
#      (1600 px) — áp ở đó là làm nét hai lần thứ người dùng đang duyệt. UI nói rõ điều này.
#   3. MẶC ĐỊNH TẮT (quyết định 27 của Boss): bật mặc định là đổi file của mọi lô cũ.

#: Mức hợp lệ của `settings.lamNetXuat` / `kenh[i].lamNetXuat`. `tat` ĐỨNG ĐẦU và là mặc định.
#: `server/service.py::_NET_XUAT_HOP_LE` chép tay bộ này (service không import retouch) — gate
#: `engine/tests/test_net_xuat.py` cửa 8 so hai bản.
MUC_NET_XUAT: tuple[str, ...] = ("tat", "web", "in")

#: Tham số từng mức, THEO PIXEL ĐẦU RA: (sigma px, amount thang `apply`, detail, masking).
#: Số chốt bằng bàn đo `engine/bench/do_net_xuat.py` — xem bảng ở docstring `output_sharpen`.
_THAM_SO_NET_XUAT: dict[str, tuple[float, float, float, float]] = {
    "web": (0.6, 100.0, 100.0, 20.0),
    "in": (0.8, 100.0, 100.0, 20.0),
}


def chuan_muc_net(v: object) -> str:
    """
    Giá trị thô từ JSON → một mức hợp lệ. Lạ (None, rỗng, chữ hoa, số, object) ⇒ `tat`.

    Chiều-để-sai về phía TẮT, cùng lẽ `exif.chuan_muc`: gõ nhầm thì mất một tính năng người dùng
    thấy ngay trên file, chứ không phải lặng lẽ đổi pixel của cả lô. Tầng HTTP (`_jobs_post`)
    thì ngược lại — nó trả 400 cho giá trị lạ, vì ở đó «âm thầm về tắt» là nói dối người dùng.
    """
    return v if isinstance(v, str) and v in MUC_NET_XUAT else "tat"


def output_sharpen(bgr: np.ndarray, muc: str) -> np.ndarray:
    """
    Làm nét ĐẦU RA mức `muc` (`web` | `in`) — trả MẢNG MỚI; `tat`/lạ ⇒ trả đúng `bgr`.

    Người gọi (`pipeline._net_dau_ra`) lo phần «có thật sự thu nhỏ không» và «có phóng to AI
    không»; hàm này chỉ làm nét. Không ném: hỏng thì trả `bgr` nguyên vẹn, như `apply`.
    """
    ts = _THAM_SO_NET_XUAT.get(chuan_muc_net(muc))
    if ts is None:
        return bgr
    try:
        src = np.asarray(bgr, dtype=np.float32)
        if src.ndim != 3 or src.shape[2] != 3:
            return bgr
        sigma, amount, detail, masking = ts
        return _net_tren_L(src, max(SIGMA_MIN, sigma), amount, detail, masking)
    except Exception:
        return bgr


# =================================================================================================
# GIẢI CHẬP RICHARDSON–LUCY + NGƯỠNG + KHỐNG CHẾ QUẦNG (HM-RT-20)
# =================================================================================================
#
# Học ý từ RawTherapee (GPL-3, chỉ tham khảo, không chép mã): `rtengine/ipsharpen.cc` (hàm
# `deconvsharpening` — RL trên kênh L với PSF Gauss, bắt đầu từ CHÍNH ảnh; `sharpenHaloCtrl` — kẹp
# L mới vào khoảng [min, max] láng giềng; ngưỡng hình thang `threshold` nhân lên hiệu USM) và
# `rtengine/capturesharpening.cc` (chia ô, bỏ ô phẳng). Viết lại theo SKY: MỘT lõi `_net_tren_L`
# cho cả hai phương thức — công thức hiệu, kẹp mềm, mặt nạ cạnh dùng chung, không đẻ bộ làm nét
# thứ hai.
#
# VÌ SAO KHÔNG GỌI THẲNG `skimage.restoration.richardson_lucy` (thư viện đã ghim, đặc tả ưu tiên nó).
# Đã đo (24/09, máy tải ~20/18 nhân, 30 vòng, σ 0,75): 1067×1600 skimage 1 595 ms / cv2 196 ms;
# 2732×4096 skimage 10 941 ms / cv2 672 ms — skimage chập bằng `scipy.signal.convolve` (không tách
# được nhân) nên chậm 8–16 lần, 45 MP ước ~45 s. Thêm hai khác biệt đổi ẢNH: skimage bắt đầu từ
# mảng hằng 0,5 (cần nhiều vòng mới về lại ảnh — với làm nét phải bắt đầu từ chính ảnh như RT) và
# đệm biên bằng 0 (viền ảnh tối dần). Nên vòng lặp ở đây là ĐÚNG ba dòng cập nhật của thư viện,
# chập bằng `cv2.GaussianBlur` (tách được, đa luồng, biên lặp). Gate `test_sharpen_rld.py` cửa 3
# dựng lại điều kiện của skimage (bắt đầu 0,5, biên 0) và so với chính `richardson_lucy` — trùng tới
# sai số float32 — để «tự viết» không trôi khỏi thuật toán của thư viện.

#: Hai phương thức. `usm` ĐỨNG ĐẦU và là mặc định — mọi preset cũ trùng bit. `app/src/lib/types.ts`
#: (`SharpenMethod`) chép tay bộ này; gate `test_sharpen_rld.py` so hai bản.
METHODS: tuple[str, ...] = ("usm", "rld")


def method_of(p: SharpenParams | None) -> str:
    """Phương thức ĐÃ CHUẨN HOÁ. Preset cũ không có khoá ⇒ `usm`; rác (None, số, chữ lạ) ⇒ `usm`."""
    v = getattr(p, "method", "usm")
    return "rld" if isinstance(v, str) and v.strip().lower() == "rld" else "usm"


def _so_0_100(v: object) -> float:
    """Thanh 0..100 của trường MỚI — đọc nhẹ tay: rác/NaN/âm ⇒ 0 (tắt), không ném."""
    try:
        x = float(v)  # type: ignore[arg-type]
    except (TypeError, ValueError):
        return 0.0
    if not np.isfinite(x):
        return 0.0
    return float(min(max(x, 0.0), 100.0))


def _nguong_of(p: SharpenParams | None) -> float:
    return _so_0_100(getattr(p, "threshold", 0.0))


def _quang_of(p: SharpenParams | None) -> float:
    return _so_0_100(getattr(p, "halo", 0.0))


# ── RL: bán kính theo điểm ảnh GỐC ───────────────────────────────────────────────────────────────


def sigma_rl(shape, radius: float, canh_goc: "int | None" = None) -> float:
    """
    `radius` (0.5..3.0) → sigma PSF bằng pixel CỦA KHUNG NÀY, cho phương thức `rld`.

    KHÁC `sigma_for` và khác có chủ ý. USM là phép «làm nét cảm nhận»: viền của nó phải chiếm cùng
    một phần khung ở mọi khổ nên bán kính đo theo cạnh dài. Giải chập thì trả lại độ nhoè của ỐNG
    KÍNH + cảm biến — thứ có kích thước bằng ĐIỂM ẢNH GỐC (≈ 0,5–1 px ở máy 45 MP), không bằng phần
    khung. Nên `radius` ở đây là σ tính bằng pixel của FILE GỐC, và khung nhỏ hơn gốc quy xuống
    theo đúng tỉ lệ: khung xem 1600 của ảnh 8192 thấy σ 1 px gốc thành 0,195 px — dưới `SIGMA_MIN`,
    `apply` trả nguyên khung. Đó là hành vi ĐÚNG chứ không phải thiếu: thu 45 MP về 1600 bằng trung
    bình diện tích đã xoá sạch dải tần mà RL phục hồi, nên bản xuất THU VỀ khổ xem trông như khung
    xem (đo: `test_sharpen_rld.py` cửa 6). Muốn thấy tác dụng thì soi 1:1 — nút «100%» gọi `/tile`,
    đi qua `_render_full` ở khổ gốc (UI nói thẳng điều này).

    Hướng lệch AN TOÀN, cùng lẽ radius 0.5 của USM ở docstring đầu file: bản xuất nhiều chi tiết
    hơn thứ người dùng thấy, không bao giờ ít hơn. `canh_goc` = None ⇒ khung này là ảnh gốc.
    """
    long_edge = float(max(int(shape[0]), int(shape[1])))
    goc = float(canh_goc) if canh_goc else long_edge
    r = float(np.clip(float(radius), 0.5, 3.0))
    return r * long_edge / max(goc, long_edge)


#: Số vòng RL theo núm `detail` (0..100): `RL_VONG_MIN + (RL_VONG_MAX − RL_VONG_MIN)·detail/100`.
#: Cùng ngữ nghĩa «chi tiết nhỏ tới đâu được qua» của núm ở USM: mỗi vòng RL đẩy phục hồi lên tần
#: cao hơn một nấc (Lightroom cũng để Detail cao = nghiêng về giải chập). Đo (`bench/do_sharpen_rld.py
#: --quet`, sao Siemens 2048² nhoè σ 1 BIẾT TRƯỚC, RL σ 1; MTF50 gốc 0,420 · nhoè 0,174):
#:      vòng           5       10      20      30      50      80
#:      biên độ 0,35   0,234   0,247   0,255   0,257   0,259   0,260   (kẹp mềm ghìm — xem dưới)
#:      biên độ 0,10   —       0,262   0,285   —       0,311   —       (dưới trần kẹp)
#:      vọt đỉnh cạnh  8,8%    9,8%    10,2%   10,4%   10,4%   10,1%
#: Lãi phục hồi chững sau ~50 vòng, vọt đỉnh gần như không đổi ⇒ trần 50; sàn 10 vì dưới đó thanh
#: Detail hết tác dụng thấy được. Giá: 45 MP 20 vòng ~1,3–1,5 s, 50 vòng ~2,1–2,3 s (máy tải ~20–30).
#: Biên độ lớn bị kẹp mềm `HALO_LIMIT` ghìm (bỏ kẹp: 50 vòng 0,312 nhưng vọt đỉnh 16,6% thay 10,4%) —
#: giữ kẹp cho RL cùng lẽ USM: đầu trên của thanh phải khó phá ảnh.
RL_VONG_MIN = 10
RL_VONG_MAX = 50


def rl_iterations(detail: float) -> int:
    return int(round(RL_VONG_MIN + (RL_VONG_MAX - RL_VONG_MIN) * core.norm(detail)))


#: Sàn chia của RL (thang L 0..1). RL đòi ảnh DƯƠNG; điểm đen tuyệt đối (L = 0) mà không có sàn
#: là chia cho 0. 1e-4 = 0,01 đơn vị L — dưới bậc lượng tử 8-bit ~40 lần.
RL_EPS = 1e-4

#: Cạnh ô RL (px). 512: đo 45 MP, 20 vòng, σ 1 — ô 256 1 230 ms (704 ô), 512 619 ms (176 ô),
#: 1024 675 ms (48 ô); cả khung một mạch 5 044 ms (NumPy một luồng cho phép chia/nhân).
RL_O = 512

#: Lề ô theo bội σ. RL lan ảnh hưởng ra ngoài ô mỗi vòng thêm một bán kính nhân; đo vết nối (ô 256,
#: max |ô − cả khung|, đơn vị L 0..100) trên mảng 2048² của ảnh 45 MP thật:
#:      σ 0,75 · 20 vòng   lề 8 → 0,0068   lề 16 → 0,0000
#:      σ 1,0  · 30 vòng   lề 8 → 0,0927   lề 16 → 0,0006   lề 24 → 0,0001
#:      σ 1,5  · 50 vòng   lề 16 → 0,1026  lề 24 → 0,0014   lề 32 → 0,0001
#:      σ 3,0  · 50 vòng   lề 24 → 0,2374  lề 32 → 0,0911   lề 48 → 0,0032
#: ⇒ lề = max(16, ⌈16σ⌉) giữ vết nối ≤ 0,003 L (≈ 0,008/255) ở mọi góc thanh — thấp hơn bậc 8-bit
#: hơn trăm lần. Gate cửa 4 đo lại mỗi lượt.
RL_LE_SIGMA = 16.0


def _rl_manh(d: np.ndarray, sigma: float, vong: int, *, bat_dau: "float | None" = None,
             bien: int = cv2.BORDER_REPLICATE) -> np.ndarray:
    """
    RL trên MỘT mảnh (float32 dương). Bắt đầu từ chính ảnh; PSF Gauss đối xứng nên nhân lật = nhân.

    Ba dòng cập nhật y hệt `skimage.restoration.richardson_lucy`: `c = u ⊛ psf`, `r = d / c`,
    `u *= r ⊛ psf_lật`. Mảng tạm tái dụng tại chỗ — mỗi vòng hai lượt Gauss + hai phép từng pixel.

    `bat_dau` / `bien` CHỈ để gate dựng lại điều kiện của skimage (mảng hằng 0,5, đệm biên 0) mà so
    trùng với chính thư viện — đường sản xuất không truyền.
    """
    u = d.copy() if bat_dau is None else np.full_like(d, np.float32(bat_dau))
    c = np.empty_like(d)
    eps = np.float32(RL_EPS)
    for _ in range(int(vong)):
        cv2.GaussianBlur(u, (0, 0), sigmaX=float(sigma), sigmaY=float(sigma), dst=c,
                         borderType=bien)
        np.maximum(c, eps, out=c)
        np.divide(d, c, out=c)
        u *= cv2.GaussianBlur(c, (0, 0), sigmaX=float(sigma), sigmaY=float(sigma),
                              borderType=bien)
    return u


def rl_L(l: np.ndarray, sigma: float, vong: int, mask: "np.ndarray | None" = None) -> np.ndarray:
    """
    Giải chập RL cả khung kênh L (0..1) — trả MẢNG MỚI `u` (đã sàn `RL_EPS`).

    CHIA Ô `RL_O` + lề `max(16, ⌈16σ⌉)`, chạy song song trên `core.POOL` (xem `RL_O`, `RL_LE_SIGMA`).
    Ô mà `mask` che kín (max < 1e-3) BỎ QUA: ở đó `u = l` ⇒ lớp chi tiết 0 ⇒ pixel trùng bit —
    đúng phép «bỏ ô phẳng» của capture sharpening, chỉ khác tiêu chí phẳng là mặt nạ cạnh SKY
    (người dùng chỉnh bằng núm Masking) thay cho phương sai ô tự dò.
    """
    d = np.maximum(l, np.float32(RL_EPS)).astype(np.float32, copy=False)
    H, W = d.shape[:2]
    ra = np.array(d, copy=True)
    le = int(max(16, int(np.ceil(RL_LE_SIGMA * float(sigma)))))
    viec = []
    for y in range(0, H, RL_O):
        for x in range(0, W, RL_O):
            y1, x1 = min(H, y + RL_O), min(W, x + RL_O)
            if mask is not None and float(mask[y:y1, x:x1].max()) < 1e-3:
                continue
            viec.append((y, y1, x, x1))

    def _o(v: "tuple[int, int, int, int]") -> None:
        y, y1, x, x1 = v
        ya, yb = max(0, y - le), min(H, y1 + le)
        xa, xb = max(0, x - le), min(W, x1 + le)
        u = _rl_manh(np.ascontiguousarray(d[ya:yb, xa:xb]), sigma, vong)
        ra[y:y1, x:x1] = u[y - ya:y1 - ya, x - xa:x1 - xa]

    # Trong một dải `pmap` (cờ `_IN_BAND`) thì chạy tuần tự: nộp thêm việc vào CÙNG pool từ một
    # worker của nó là khoá chết — xem `core._IN_BAND`.
    if len(viec) <= 1 or getattr(core._IN_BAND, "on", False):
        for v in viec:
            _o(v)
    else:
        list(core.POOL.map(_o, viec))
    return ra


# ── Ngưỡng + khống chế quầng (dùng chung hai phương thức) ────────────────────────────────────────

#: Ngưỡng ở thanh 100, thang L 0..1: lớp chi tiết có |d| dưới T bị bỏ hẳn, từ T tới 2T tăng dần
#: (smoothstep), trên 2T đi nguyên. Đây là SƯỜN TRÁI của «ngưỡng hình thang» RawTherapee; sườn PHẢI
#: (bớt làm nét ở biên độ lớn) SKY đã có sẵn và là MỘT vật duy nhất: kẹp mềm `_soft_clamp`/`HALO_LIMIT`
#: — không dựng sườn thứ hai.
#:
#: 0,015 (1,5 đơn vị L ở thanh 100) chốt bằng đo, hai phép:
#:   · ảnh nửa phẳng-nhiễu (σ 1,5/255) nửa sọc 0,3/0,7, USM amount 100: với T tối đa 0,025 thì thanh 25
#:     còn 11% nét ở nửa phẳng / 84% ở nửa sọc, thanh 50 còn 0,1% / 33%, thanh 100 giết SẠCH cả sọc (0%)
#:     — nửa trên của thanh vô dụng. 0,015 dời điểm «sọc còn ~1/3» về cuối thanh.
#:   · 3 ảnh 45 MP khổ gốc (`bench/do_sharpen_rld.py --quet`, T tối đa 0,04): T = 1 L giữ 12–27% nét ở
#:     ô má, 67–69% ở hộp mắt; T = 2 L giữ 2–4% / 38–41%. Với 0,015 thì T = 1 L rơi vào thanh ~67.
NGUONG_MAX = 0.015


def _trong_so_nguong(d: np.ndarray, nguong: float) -> np.ndarray:
    """
    Trọng số 0..1 theo |d| — smoothstep từ T tới 2T, `T = NGUONG_MAX · nguong/100`.

    Sườn MỀM chứ không cắt cứng: cắt cứng biến ranh T thành một đường viền đốm — pixel bên này
    được làm nét đủ, bên kia không chút nào (vân da loang lổ). RT nội suy tuyến tính giữa hai
    góc thang; smoothstep cho đạo hàm liên tục ở cả hai đầu.
    """
    T = np.float32(NGUONG_MAX * core.norm(nguong))
    t = np.clip((np.abs(d) - T) / T, 0.0, 1.0)
    return t * t * (np.float32(3.0) - np.float32(2.0) * t)


#: Bán kính cửa sổ min/max của khống chế quầng = max(1, round(σ·QUANG_R)) px — cùng thước với σ
#: nên cùng một phần khung ở mọi khổ. Đo (`--quet`, thanh 100): cạnh bậc σ 1 USM amount 150 vọt đỉnh
#: 9,5% → 0,00% ở mọi R 0,5 · 1 · 2 · 3; sao Siemens MTF50 0,246 → 0,194 / 0,194 / 0,197 / 0,199 —
#: cửa sổ rộng hơn không mua thêm gì đáng kể mà tốn thêm dilate/erode ⇒ R = 1 (≈ RT: 3×3 ở σ ~1).
QUANG_R = 1.0


def _khong_che_quang(l: np.ndarray, add: np.ndarray, sigma: float, quang: float) -> np.ndarray:
    """
    Kẹp L MỚI vào khoảng [min, max] của L GỐC trong cửa sổ quanh pixel: phần VƯỢT nhân (1 − quang/100).

    Quầng của làm nét là chỗ L mới vượt RA NGOÀI mọi giá trị láng giềng vốn có (viền trắng quanh
    tóc đen). Làm dốc một cạnh — việc chính của làm nét — thì giữ L trong khoảng ấy nên không bị
    đụng. Đây là `sharpenHaloCtrl` của RT viết lại cho mảng: min/max bằng `cv2.erode/dilate` (O(1)
    mỗi điểm với nhân chữ nhật) thay vòng lặp hàng đợi ba cột. Thanh 100 ⇒ không còn quầng nào vượt
    khoảng láng giềng; thanh 0 không bao giờ tới đây.

    Không nhánh: `vượt_trên = max(l + add − hi, 0)`, `vượt_dưới = max(lo − l − add, 0)` bằng 0 ở
    pixel không vượt, nên một biểu thức cho cả ba ca.

    ĐO (gate cửa 6, cạnh bậc 0,2→0,8 nhoè σ 1, USM amount 150): vọt đỉnh 8,99% · 4,26% · 0,99% · 0,00%
    ở thanh 0 · 50 · 85 · 100, độ dốc lớn nhất của cạnh 0,3644 ở CẢ BỐN — cạnh dốc y nguyên, chỉ viền
    vọt bị cắt. Giá phải trả ở VÂN nhỏ: đỉnh của một sọc mảnh chính là max láng giềng của nó, nên làm
    đậm sọc cũng bị coi là vượt (sao Siemens MTF50 0,246 → 0,194 ở thanh 100). Vì vậy KHÔNG áp cho RL
    (`apply` bỏ `halo` khi `rld`): giải chập làm đúng việc «trả lại biên độ của chi tiết mảnh» — mi,
    ren — thứ bộ kẹp này cắt (RL 50 vòng: MTF50 0,259 → 0,196). RT cũng chỉ có halo control ở USM.
    """
    r = int(max(1, round(float(sigma) * QUANG_R)))
    nhan = np.ones((2 * r + 1, 2 * r + 1), np.uint8)
    hi = cv2.dilate(l, nhan, borderType=cv2.BORDER_REPLICATE)
    lo = cv2.erode(l, nhan, borderType=cv2.BORDER_REPLICATE)
    s = np.float32(core.norm(quang))
    moi = l + add
    tren = np.maximum(moi - hi, np.float32(0.0))
    duoi = np.maximum(lo - moi, np.float32(0.0))
    return add - s * tren + s * duoi
