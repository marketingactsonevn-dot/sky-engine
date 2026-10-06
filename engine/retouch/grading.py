"""
Color Grading · Calibration · LUT 3D — ba tầng màu mà `color.py` không làm.

=================================================================================================
BA TẦNG NÀY ĐỨNG Ở BA CHỖ KHÁC NHAU TRONG CHUỖI, VÀ ĐÓ LÀ TOÀN BỘ Ý NGHĨA CỦA CHÚNG
=================================================================================================

    calibrate()   TUYẾN TÍNH, ngay sau cân bằng trắng, TRƯỚC exposure
    color_grade() GAMMA, sau Levels/Curve/HSL/Selective
    apply_cube()  GAMMA, CUỐI CÙNG, sau tất cả

Đổi chỗ chúng cho nhau là ra ba engine khác nhau, không phải ba cách viết một engine.

**Vì sao Calibration phải đứng trước.** Nó không chỉnh pixel — nó đổi ĐỊNH NGHĨA của ba màu gốc
bằng một ma trận 3×3. Mọi bước sau đó, kể cả mặt nạ tông da của `saturation` và tám dải của HSL,
đọc màu qua định nghĩa mới. Đặt nó ở cuối thì nó chỉ còn là một bộ lọc màu tầm thường, và mất
đúng cái làm nên tác dụng của nó: preset "chất phim" bán trên mạng phần lớn chỉ là vài con số ở
đây, và chúng chỉ hoạt động vì chúng chạy TRƯỚC.

**Vì sao Color Grading phải đứng sau.** Mặt nạ ba vùng tông của nó đọc độ sáng để quyết định đâu
là "vùng tối". Nếu chạy trước Levels và Curve thì "vùng tối" được đo trên một ảnh khác với ảnh
người dùng đang nhìn: kéo đường cong lên là mọi bánh xe tự đổi tác dụng mà không ai kéo chúng.
Chạy trên dữ liệu đã mã hoá gamma cũng vì lý do đó — histogram trên màn hình là thang gamma, và
mặt nạ phải khớp với thứ người dùng thấy trên histogram.

**Vì sao LUT đứng cuối.** File `.cube` mô tả một phép ánh xạ màu ĐÃ HOÀN CHỈNH, thường được dựng
từ một ảnh đã grading xong. Chèn thêm bước chỉnh nào sau nó là phá đúng cái nó mô tả.

=================================================================================================
KHÔNG CÓ BƯỚC NÀO Ở ĐÂY ĐƯỢC PHÉP ĐỔI ẢNH KHI THAM SỐ Ở MẶC ĐỊNH
=================================================================================================
Cả ba đều dựng quanh một phép đồng nhất chính xác: ma trận đơn vị, mặt nạ nhân với 0, LUT không
nạp. `touched()` chặn ở ngoài, nhưng bên trong vẫn phải đúng — nếu không thì một preset chỉ kéo
`shadows.lum` cũng kéo theo một phép nhân ma trận thừa, và sai số float dồn lại thành lệch màu
mà không ai truy ra được.
"""
from __future__ import annotations

import os
import re
import threading
from pathlib import Path

import numpy as np

from . import core
from .params import CalibrationParams, ColorGradingParams, GradeWheel

# Hệ số độ sáng Rec.709 theo thứ tự BGR. Trùng với `color._LUMA_BGR` — cố ý lặp lại thay vì
# import chéo, vì `color` import module này thì thành vòng.
_LUMA_BGR = np.array([0.0722, 0.7152, 0.2126], dtype=np.float32)


# =================================================================================================
# Hiệu chỉnh ba màu gốc
# =================================================================================================

#: Góc xoay sắc tối đa của một màu gốc, tính bằng độ, ứng với thanh trượt ở ±100.
#:
#: 25° chứ không phải 60°: một màu gốc xoay 60° là đi hẳn sang màu gốc kế bên, và ảnh không còn
#: cứu được. 25° đủ để đỏ ngả sang cam-đất hoặc sang đỏ-hồng — đúng khoảng mà preset phim dùng —
#: mà vẫn còn là đỏ.
CAL_HUE_DEG = 25.0

#: Co giãn độ rực của một màu gốc ở ±100. 0.5 nghĩa là 0.5× .. 1.5×.
CAL_SAT = 0.5

#: Biên độ ám màu vùng tối, trên thang tuyến tính 0..1.
CAL_SHADOW_TINT = 0.035

#: Vùng tối của `shadow_tint` kết thúc ở đâu, trên thang ĐỘ SÁNG TUYẾN TÍNH.
#: 0.06 tuyến tính ≈ 0.27 sau gamma — tức khoảng một phần tư dưới của histogram.
CAL_SHADOW_EDGE = 0.06


def _hue_rotation(deg: float) -> np.ndarray:
    """
    Ma trận xoay quanh trục xám (1,1,1), theo thứ tự kênh BGR.

    Xoay quanh trục xám thay vì cộng vào H của HSV: HSV nhiễu và nhảy lung tung ở vùng gần xám,
    còn phép xoay này liên tục ở mọi nơi.

    CHÚ Ý: phép xoay này giữ nguyên màu xám khi áp cho CẢ BA màu gốc cùng một góc. Ở đây mỗi màu
    gốc xoay một góc RIÊNG, nên tính chất đó KHÔNG còn — xem `calibration_matrix`.
    """
    a = np.deg2rad(deg)
    c, s = np.cos(a), np.sin(a)
    k = (1.0 - c) / 3.0
    r3 = np.sqrt(1.0 / 3.0) * s
    return np.array([
        [c + k,      k - r3,  k + r3],
        [k + r3,     c + k,   k - r3],
        [k - r3,     k + r3,  c + k],
    ], dtype=np.float32)


def calibration_matrix(p: CalibrationParams) -> np.ndarray:
    """
    Dựng ma trận 3×3 (BGR) từ sáu thanh hue/sat của ba màu gốc.

    Mỗi màu gốc là một CỘT. Xoay cột đó quanh trục xám rồi co giãn nó ra/vào khỏi điểm xám của
    chính nó. Ma trận ghép từ ba cột đã sửa chính là phép biến đổi cần tìm — vì nhân ma trận với
    một pixel chính là tổ hợp tuyến tính của ba cột theo ba thành phần của pixel đó.

    Tham số mặc định cho ĐÚNG ma trận đơn vị, không phải xấp xỉ: xoay 0° là ma trận đơn vị, và
    co giãn hệ số 1.0 là phép đồng nhất.
    """
    # Thứ tự cột theo BGR để khớp bố cục ảnh của OpenCV.
    spec = ((p.blue_hue, p.blue_sat), (p.green_hue, p.green_sat), (p.red_hue, p.red_sat))
    cols = []
    for i, (hue, sat) in enumerate(spec):
        v = np.zeros(3, dtype=np.float32)
        v[i] = 1.0
        h, s = core.bipolar(hue), core.bipolar(sat)
        if h != 0.0:
            v = _hue_rotation(h * CAL_HUE_DEG) @ v
        if s != 0.0:
            g = float(v.mean())
            v = g + (v - g) * (1.0 + s * CAL_SAT)
        cols.append(v)
    m = np.stack(cols, axis=1)

    # ── CHUẨN HOÁ HÀNG: BẮT BUỘC, KHÔNG PHẢI TINH CHỈNH ─────────────────────────────────────
    # Bản đầu tiên bỏ bước này và bộ kiểm bắt được ngay: xám 0.5 ra (0.394, 0.638, 0.469) khi
    # kéo `red_hue = -100`. Lý do là phép xoay quanh trục (1,1,1) chỉ giữ nguyên xám khi xoay
    # CẢ BA màu gốc cùng một góc; xoay riêng một cột thì tổng ba cột không còn là (1,1,1).
    #
    # Hậu quả nếu để nguyên: kéo bất kỳ thanh Calibration nào cũng ám màu toàn bộ bức ảnh, kể cả
    # tường trắng và tóc bạc, và người dùng không có cách nào gỡ ra — họ sẽ đi kéo Cân bằng
    # trắng để bù, rồi hai thanh đánh nhau vĩnh viễn.
    #
    # Ép mỗi HÀNG cộng lại bằng 1 là điều kiện `M @ (1,1,1) = (1,1,1)`, tức mọi màu trung tính
    # là điểm bất động CHÍNH XÁC. Đây đúng là cách chuẩn hoá ma trận màu máy ảnh trong DNG, và
    # nó không làm yếu hiệu ứng: cái bị bỏ đi chỉ là thành phần lệch trắng, thứ vốn thuộc về
    # thanh Cân bằng trắng.
    rows = m.sum(axis=1, keepdims=True)
    m = m / np.where(np.abs(rows) < 1e-4, 1.0, rows)
    return m.astype(np.float32)


def calibrate(bgr: np.ndarray, p: CalibrationParams | None) -> np.ndarray:
    """
    Áp hiệu chỉnh màu gốc. Ảnh phải ở TUYẾN TÍNH; trả về mảng mới cùng dạng.

    Không kẹp biên ở đây. Ma trận có thể đẩy một kênh vượt 1.0 một cách hợp lệ, và chuỗi màu
    còn nhiều bước phía sau — kẹp giữa chừng là cắt cụt vùng sáng vĩnh viễn, đúng cái lỗi mà
    `pipeline` đã ghi rõ là chỉ kẹp một lần duy nhất ở cuối.
    """
    if p is None or not calibration_touched(p):
        return bgr

    out = bgr
    m = calibration_matrix(p)
    if not np.allclose(m, np.eye(3, dtype=np.float32), atol=1e-7):
        # `m @ pixel` cho từng pixel = `pixel_row @ m.T` cho cả ảnh. Một phép nhân ma trận
        # 3×3 trên toàn ảnh, không vòng lặp Python.
        out = out.reshape(-1, 3) @ m.T
        out = out.reshape(bgr.shape).astype(np.float32)

    tint = core.bipolar(p.shadow_tint)
    if tint != 0.0:
        lum = np.tensordot(out, _LUMA_BGR, axes=([2], [0])).astype(np.float32)
        # Trọng số 1 ở đen, giảm mượt về 0 tại `CAL_SHADOW_EDGE`. Bình phương để đuôi mảnh hơn:
        # ám màu phải ở HẲN trong vùng tối, không được bò lên tới tông da.
        w = np.clip(1.0 - lum / CAL_SHADOW_EDGE, 0.0, 1.0)
        w = (w * w)[..., None]
        # Dương = hồng (đẩy lam và đỏ, hạ lục). Âm = lục. Đúng chiều thanh Tint của ACR.
        axis = np.array([1.0, -1.0, 1.0], dtype=np.float32)
        out = out + w * (tint * CAL_SHADOW_TINT) * axis
    return out


def calibration_touched(p: CalibrationParams | None) -> bool:
    # `any()` trên giá trị thô coi NaN là "đã chạm" (NaN truthy). Đi qua `bipolar` trước thì
    # NaN thành 0 và cổng đóng — preset hỏng cho ra ảnh không đổi thay vì ảnh NaN.
    return p is not None and any(core.bipolar(v) for v in
                                 (p.shadow_tint, p.red_hue, p.red_sat, p.green_hue,
                                  p.green_sat, p.blue_hue, p.blue_sat))


# =================================================================================================
# Color Grading — bốn bánh xe
# =================================================================================================

#: Biên độ dịch màu tối đa của MỘT bánh xe ở `sat = 100`, trên thang gamma 0..1.
#:
#: 0.22 là mức mà một bánh xe kéo hết cỡ nhìn thấy rõ ràm nhưng ảnh vẫn dùng được. Cao hơn thì
#: hai bánh xe cùng kéo hết là ra ảnh loang màu — mà bốn bánh xe CỘNG DỒN được, nên trần của
#: từng cái phải tính cho trường hợp cả bốn cùng bật.
GRADE_CHROMA = 0.22

#: Biên độ nâng/hạ sáng của một bánh xe ở `lum = ±100`. Đây là phép CỘNG (lift) chứ không nhân:
#: kéo `shadows.lum` lên phải nhấc được cả vùng đen tuyệt đối, mà phép nhân thì không bao giờ
#: nhấc nổi số 0.
GRADE_LUM = 0.15

#: Bề rộng vùng chuyển tiếp giữa mặt nạ sáng và mặt nạ tối, ứng với `blending` 0 và 100.
GRADE_BLEND_MIN, GRADE_BLEND_MAX = 0.10, 0.70

#: `balance` ở ±100 dịch điểm cắt đi bao nhiêu trên thang độ sáng.
GRADE_BALANCE = 0.30


def _wheel_direction(w: GradeWheel) -> np.ndarray | None:
    """
    Sắc độ + độ rực của một bánh xe → một vector dịch màu BGR có ĐỘ SÁNG BẰNG KHÔNG.

    Trừ đi độ sáng là bước không được bỏ. Màu thuần từ vòng sắc mang sẵn độ sáng riêng — vàng
    sáng gấp bốn lần lam — nên cộng thẳng nó vào ảnh thì bánh xe vàng vừa ám màu vừa làm sáng
    ảnh, còn bánh xe lam vừa ám vừa làm tối. Người dùng kéo hai bánh xe cùng bán kính và nhận
    hai lượng thay đổi độ sáng khác nhau mà không hiểu vì sao. Sau khi trừ, mọi bánh xe chỉ còn
    đổi MÀU, và cột `lum` là nơi DUY NHẤT đổi sáng.

    Chuẩn hoá theo thành phần lớn nhất để mọi sắc độ có cùng biên độ — nếu không thì cùng một
    `sat = 50`, bánh xe lục dịch mạnh gấp đôi bánh xe hồng.
    """
    # `core.norm` đã nuốt NaN → 0, nên bánh xe mang `sat: NaN` từ preset hỏng TẮT thay vì lan
    # NaN ra toàn ảnh. `hue` thì phải chặn riêng: nó không đi qua norm (là GÓC, không phải
    # lượng), và `int(NaN)` ở dòng tra bảng dưới NÉM ValueError xuyên qua `color.apply` lên tận
    # service — cả lượt render chết vì một con số hỏng trong preset. Đã đo được ca này thật.
    sat = core.norm(w.sat)
    if sat <= 0.0:
        return None
    hue = float(w.hue)
    if not np.isfinite(hue):
        hue = 0.0
    # Màu thuần trên vòng sắc, dựng thẳng bằng công thức HSV(h, 1, 1) → RGB.
    h = (hue % 360.0) / 60.0
    x = 1.0 - abs(h % 2.0 - 1.0)
    rgb = [(1, x, 0), (x, 1, 0), (0, 1, x), (0, x, 1), (x, 0, 1), (1, 0, x)][int(h) % 6]
    v = np.array([rgb[2], rgb[1], rgb[0]], dtype=np.float32)   # RGB → BGR
    v = v - float(np.dot(v, _LUMA_BGR))
    peak = float(np.abs(v).max())
    if peak < 1e-6:
        return None
    return (v / peak) * (sat * GRADE_CHROMA)


def zone_weights(lum: np.ndarray, blending: float, balance: float):
    """
    Ba mặt nạ tông từ một kênh độ sáng. Trả `(tối, trung gian, sáng)`, mỗi cái H×W.

    Dựng sao cho **tối + sáng = 1 ở mọi pixel**: hai mặt nạ là hai nửa của cùng một `smoothstep`,
    và `smoothstep(x) + smoothstep(1−x) = 1` là đẳng thức đúng chính xác. Nhờ đó không có pixel
    nào bị bỏ sót giữa hai vùng, cũng không có pixel nào bị cả hai cùng ăn trọn.

    Trung gian = `2·min(tối, sáng)`. Đây là một mái lều đạt đúng 1.0 tại điểm cắt và về 0 ở cả
    hai đầu — nghĩa là ở đen tuyệt đối chỉ bánh xe tối có tiếng nói, ở trắng tuyệt đối chỉ bánh
    xe sáng, và tại điểm cắt chỉ bánh xe trung gian. Đó đúng là hành vi người dùng chờ đợi khi
    nhìn ba bánh xe xếp cạnh nhau.

    `balance` dịch điểm cắt: dương thì điểm cắt HẠ XUỐNG, tức vùng "sáng" nuốt thêm phần trung
    gian — giống hệt chiều của thanh Balance trong Lightroom.
    """
    b = core.bipolar(balance)
    pivot = 0.5 - b * GRADE_BALANCE
    blend = core.norm(blending)
    width = GRADE_BLEND_MIN + (GRADE_BLEND_MAX - GRADE_BLEND_MIN) * blend

    u = np.clip((lum - pivot) / (2.0 * width) + 0.5, 0.0, 1.0)
    hi = (u * u * (3.0 - 2.0 * u)).astype(np.float32)
    sh = (1.0 - hi).astype(np.float32)
    mid = (2.0 * np.minimum(sh, hi)).astype(np.float32)
    return sh, mid, hi


def color_grade(bgr: np.ndarray, p: ColorGradingParams | None) -> np.ndarray:
    """
    Áp bốn bánh xe. Ảnh ở GAMMA 0..1; trả về mảng mới, KHÔNG kẹp biên.

    Ba bánh xe vùng đi qua mặt nạ, bánh xe `master` thì không — nó cộng đều mọi pixel. Nhờ vậy
    `master` dùng được như một lớp phủ màu toàn ảnh, việc mà ba bánh kia không làm được dù kéo
    cả ba về cùng một sắc độ (tổng ba mặt nạ không phải hằng số).
    """
    if p is None or not grading_touched(p):
        return bgr

    lum = np.tensordot(bgr, _LUMA_BGR, axes=([2], [0])).astype(np.float32)
    sh, mid, hi = zone_weights(lum, p.blending, p.balance)

    delta = np.zeros_like(bgr)
    for wheel, w in ((p.shadows, sh), (p.midtones, mid), (p.highlights, hi)):
        d = _wheel_direction(wheel)
        lift = core.bipolar(wheel.lum) * GRADE_LUM
        if d is None and lift == 0.0:
            continue
        wm = w[..., None]
        if d is not None:
            delta += wm * d
        if lift != 0.0:
            delta += wm * lift

    d = _wheel_direction(p.master)
    if d is not None:
        delta += d
    lift = core.bipolar(p.master.lum) * GRADE_LUM
    if lift != 0.0:
        delta += lift

    return bgr + delta


def _wheel_on(w: GradeWheel) -> bool:
    # `!=` với NaN là True — tức một `lum: NaN` sẽ MỞ cổng rồi đổ NaN vào ảnh. So bằng giá trị
    # đã chuẩn hoá thì NaN thành 0 và cổng đóng đúng.
    return bool(core.norm(w.sat) > 0.0 or core.bipolar(w.lum) != 0.0)


def grading_touched(p: ColorGradingParams | None) -> bool:
    """
    `blending` và `balance` một mình KHÔNG tính là đã chạm.

    Chúng chỉ định hình mặt nạ; không có bánh xe nào bật thì mặt nạ nhân với vector 0. Tính
    chúng vào đây là bắt cả chuỗi chạy để cộng một mảng toàn số 0 — chậm mà không đổi pixel nào.
    """
    return p is not None and any(_wheel_on(w) for w in
                                 (p.shadows, p.midtones, p.highlights, p.master))


# =================================================================================================
# LUT 3D — file .cube
# =================================================================================================

#: Trần kích thước lưới. LUT thật hầu hết là 17, 25, 33 hoặc 64; 129³ đã là 8.6 triệu điểm.
#: Đây là chặn đầu vào, không phải giới hạn kỹ thuật — file lỗi khai LUT_3D_SIZE khổng lồ sẽ
#: nuốt hết RAM trước khi kịp báo lỗi.
CUBE_MAX = 129

_NUM = re.compile(r"[-+]?\d*\.?\d+(?:[eE][-+]?\d+)?")


class Cube:
    """Một LUT 3D đã nạp. `grid` là mảng (n,n,n,3) theo BGR, `lo`/`hi` là miền xác định."""

    __slots__ = ("grid", "lo", "hi", "size", "path")

    def __init__(self, grid: np.ndarray, lo: np.ndarray, hi: np.ndarray, path: str):
        self.grid, self.lo, self.hi = grid, lo, hi
        self.size = int(grid.shape[0])
        self.path = path


def load_cube(path: str | Path) -> Cube | None:
    """
    Nạp file Adobe `.cube`. Trả `None` nếu file không đọc được — KHÔNG ném.

    Không ném là quyết định có chủ đích: đường dẫn LUT nằm trong preset, và preset đi theo file
    JSON từ máy này sang máy khác. Một preset trỏ tới LUT không còn tồn tại phải cho ra ảnh
    không-LUT, chứ không phải làm hỏng cả lần render — người dùng vẫn còn 40 thanh trượt khác
    đang đúng.

    Thứ tự dữ liệu trong file `.cube` là ĐỎ CHẠY NHANH NHẤT. Đọc thẳng vào mảng rồi
    `reshape(n,n,n,3)` sẽ cho trục 0 là lam, trục 2 là đỏ — nên phải hoán vị. Đây là chỗ sai
    kinh điển khi tự viết bộ nạp `.cube`, và nó cho ra ảnh đảo hẳn màu chứ không phải lệch nhẹ.
    """
    try:
        text = Path(path).read_text(encoding="utf-8", errors="ignore")
    except OSError:
        return None

    size = 0
    lo = np.zeros(3, dtype=np.float32)
    hi = np.ones(3, dtype=np.float32)
    rows: list[tuple[float, float, float]] = []
    for raw in text.splitlines():
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        parts = line.split()
        head = parts[0].upper()
        # Tách số từ phần SAU tên khoá, không quét cả dòng. Bản đầu tiên quét cả dòng và
        # `LUT_3D_SIZE 17` cho ra size = 3 — regex bắt đúng chữ "3" nằm trong chính tên khoá.
        # Mọi file `.cube` hợp lệ đều bị từ chối, và `apply_cube` im lặng trả lại ảnh gốc.
        if head == "LUT_3D_SIZE":
            if len(parts) > 1 and _NUM.fullmatch(parts[1]):
                size = int(float(parts[1]))
        elif head == "DOMAIN_MIN":
            v = parts[1:]
            if len(v) >= 3 and all(_NUM.fullmatch(x) for x in v[:3]):
                lo = np.array([float(x) for x in v[:3]], dtype=np.float32)
        elif head == "DOMAIN_MAX":
            v = parts[1:]
            if len(v) >= 3 and all(_NUM.fullmatch(x) for x in v[:3]):
                hi = np.array([float(x) for x in v[:3]], dtype=np.float32)
        elif head in ("TITLE", "LUT_1D_SIZE", "DOMAIN"):
            continue
        elif line[0].isdigit() or line[0] in "+-.":
            v = _NUM.findall(line)
            if len(v) >= 3:
                rows.append((float(v[0]), float(v[1]), float(v[2])))

    if size < 2 or size > CUBE_MAX or len(rows) != size ** 3:
        return None

    rgb = np.asarray(rows, dtype=np.float32).reshape(size, size, size, 3)
    # Sau reshape: trục 0 = lam (chạy chậm nhất), trục 1 = lục, trục 2 = đỏ.
    # Muốn tra bằng chỉ số (b, g, r) thì trục đã đúng thứ tự rồi; chỉ cần đảo kênh RGB → BGR.
    grid = np.ascontiguousarray(rgb[..., ::-1])
    if not np.isfinite(grid).all():
        return None
    return Cube(grid, lo[::-1].copy(), hi[::-1].copy(), str(path))


def _cube_than(bgr: np.ndarray, cube: Cube) -> np.ndarray:
    """
    THÂN phép tra LUT 3D — nội suy ba tuyến tính, CƯỜNG ĐỘ ĐẦY (chưa pha `amount`).

    Ba tuyến tính chứ không phải láng giềng gần nhất: một LUT 33³ chỉ có 33 mức mỗi trục, và
    tra thô sẽ hiện thành các dải màu trên vùng chuyển mượt — đúng loại lỗi mà thanh `debanding`
    bên tab Phông nền sinh ra để chữa. Không việc gì tự tạo thêm.

    TOÀN THÂN là phép TỪNG PIXEL (dựng chỉ số, gom 8 góc bằng fancy-indexing, cộng trọng số) —
    điều kiện để `_cube_tra` bọc `core.pmap` mà kết quả chia dải TRÙNG BIT.

    Hai chỗ khác bản trước 09/08 — cả hai GIỮ NGUYÊN GIÁ TRỊ từng bit, đã kiểm
    `np.array_equal` trên 1,7M pixel ngẫu nhiên:
      · chỉ số 8 góc = `base` + hằng dịch (thay vì tính lại `(bi*n+gi)*n+ri` tám lần) —
        số học SỐ NGUYÊN, chính xác tuyệt đối, bớt 24 phép trên mảng (H,W);
      · `t - i0.astype(f32)` thay cho `(t - i0).astype(f32)` — bản cũ trộn f32 với i32 nên
        NumPy đẻ một mảng float64 trung gian 40 MB rồi mới ép về f32; hiệu hai số này biểu
        diễn ĐÚNG trong f64 (≤31 bit có nghĩa) nên «trừ f64 rồi làm tròn» và «trừ thẳng f32»
        (IEEE trừ đúng-làm-tròn) cho CÙNG một kết quả bit.
    """
    n = cube.size
    span = np.maximum(cube.hi - cube.lo, 1e-6)
    t = np.clip((bgr - cube.lo) / span, 0.0, 1.0) * (n - 1)

    i0 = np.floor(t).astype(np.int32)
    np.clip(i0, 0, n - 2, out=i0)
    f = t - i0.astype(np.float32)

    g = cube.grid.reshape(-1, 3)
    b0, g0, r0 = i0[..., 0], i0[..., 1], i0[..., 2]
    fb, fg, fr = f[..., 0:1], f[..., 1:2], f[..., 2:3]

    base = (b0 * n + g0) * n + r0    # góc (b0,g0,r0); trục r kề nhau nên +1 là (…,r1)
    dB, dG = n * n, n
    c00 = g[base] * (1 - fr) + g[base + 1] * fr
    c01 = g[base + dG] * (1 - fr) + g[base + dG + 1] * fr
    c10 = g[base + dB] * (1 - fr) + g[base + dB + 1] * fr
    c11 = g[base + dB + dG] * (1 - fr) + g[base + dB + dG + 1] * fr
    c0 = c00 * (1 - fg) + c01 * fg
    c1 = c10 * (1 - fg) + c11 * fg
    return (c0 * (1 - fb) + c1 * fb).astype(np.float32)


def _cube_tra(bgr: np.ndarray, cube: Cube) -> np.ndarray:
    """Áp bảng, chia dải ngang qua `core.pmap` — thân từng-pixel nên trùng bit với chạy liền.
    Đo @1600 (1598×1066), LUT 32³: 273 ms → 53 ms (M1 Pro). Ảnh nhỏ pmap tự rơi về chạy liền."""
    return core.pmap(lambda b: _cube_than(b, cube), bgr)


# =================================================================================================
# Memo ĐẦU-LUT — tách «dựng bảng» (cube_for đã memo) khỏi «tra bảng» (đắt) khỏi «pha amount» (rẻ)
# =================================================================================================
#
# VÌ SAO TỒN TẠI. LUT đứng CUỐI chuỗi màu nên kéo THANH CƯỜNG ĐỘ (`lut_amount`) là ảnh vào của
# phép tra Y NGUYÊN từng byte giữa các khung — chỉ hệ số pha đổi. Mà `amount` KHÔNG đổi phép
# tra: `apply_cube = bgr·(1−a) + tra(bgr)·a`, tức `tra(bgr)` là hằng số của cả chuỗi kéo. Đo
# 09/08 @1600: tra 271 ms/khung bị tính lại vô ích suốt chuỗi kéo intensity — memo K=1 này trả
# nó về một lần pha ~15 ms. Kéo thanh ĐỨNG TRƯỚC (temperature…) thì nguồn đổi từng khung, memo
# trượt và chỉ tốn một lần so byte (~1,2 ms @20 MB) — không có đường nào chậm đi.
#
# CÙNG BA CHỐT AN TOÀN với `color._DoanMemo` (xem khối chú thích bên đó):
#   · mảng memo giữ là BẢN SAO chỉ-đọc; trả ra luôn là bản sao GHI ĐƯỢC;
#   · trần 96 MB — ảnh xuất 45 MP (537 MB) đi thẳng, không so, không giữ;
#   · khoá theo NỘI DUNG nguồn (so từng byte) + DANH TÍNH `Cube` (`is`) — memo cầm ref mạnh
#     nên id không bao giờ bị tái cấp; `cube_for` trả cùng object cho cùng (path, mtime).
_CUBE_MEMO_CAP = 96 * 1024 * 1024

#: Tắt để đo đối chứng — cùng khuôn `RETOUCH_NO_COLOR_MEMO`/`RETOUCH_NO_LAYER_CACHE`.
_CUBE_MEMO_OFF = os.environ.get("RETOUCH_NO_LUT_MEMO") == "1"


class _CubeMemo:
    """Một ô memo duy nhất cho tiến trình: (nguồn, cube) → tra(nguồn) cường độ đầy."""

    __slots__ = ("lock", "src", "cube", "full")

    def __init__(self) -> None:
        self.lock = threading.Lock()
        self.src: np.ndarray | None = None    # bản sao nguồn, chỉ-đọc
        self.cube: Cube | None = None         # ref mạnh — danh tính là một phần của khoá
        self.full: np.ndarray | None = None   # tra(src) @100, chỉ-đọc


_CUBE_MEMO = _CubeMemo()


def _cube_qua_memo(bgr: np.ndarray, cube: Cube) -> np.ndarray:
    """`tra(bgr)` qua memo. Luôn trả mảng GHI ĐƯỢC không bí danh với memo — kết quả này là
    đầu ra cuối của `color.apply`, pipeline được phép ghi đè tại chỗ."""
    if (_CUBE_MEMO_OFF or bgr.nbytes > _CUBE_MEMO_CAP or not bgr.flags.c_contiguous):
        return _cube_tra(bgr, cube)

    m = _CUBE_MEMO
    with m.lock:
        s = m.src
        if (m.cube is cube and m.full is not None and s is not None
                and s.shape == bgr.shape and s.dtype == bgr.dtype
                and bool((s.view(np.uint8) == bgr.view(np.uint8)).all())):
            # TRÚNG: bản sao ~0,4 ms đổi lấy ~270 ms tra lại. Cùng nguồn + cùng cube ⇒ cùng
            # phép tính thuần ⇒ cùng bit — không có tham số nào khác đi vào `_cube_tra`.
            return m.full.copy()
        # Nguồn/cube đổi: thay ô dưới khoá, tính NGOÀI khoá (~53 ms — không cầm khoá suốt,
        # cùng lý do với `color._doan_qua_memo`).
        src_snap = bgr.copy()
        src_snap.setflags(write=False)
        m.src, m.cube, m.full = src_snap, cube, None

    out = _cube_tra(bgr, cube)
    with m.lock:
        # Chỉ ghi nếu nguồn chưa bị luồng khác thay trong lúc mình tính — so danh tính đủ,
        # vì mỗi lần thay nguồn đều cấp một bản sao mới.
        if m.src is src_snap:
            keep = out.copy()
            keep.setflags(write=False)
            m.full = keep
    return out


def apply_cube(bgr: np.ndarray, cube: Cube | None, amount: float = 100.0) -> np.ndarray:
    """
    Tra LUT 3D. Ảnh ở GAMMA 0..1. Xem `_cube_than` (thuật toán) và `_cube_qua_memo` (memo).

    `amount` pha kết quả tra với ảnh vào NGOÀI memo — phép rẻ (~15 ms @1600), chạy mỗi khung.
    Biểu thức pha GIỮ NGUYÊN VĂN bản trước (`bgr*(1-a) + out*a`) — điều kiện trùng bit; a ≥ 1
    trả thẳng bản tra như cũ.
    """
    if cube is None:
        return bgr
    a = core.norm(amount)
    if a <= 0.0:
        return bgr

    out = _cube_qua_memo(bgr, cube)
    return out if a >= 1.0 else (bgr * (1.0 - a) + out * a)


def apply_cube_patch(bgr: np.ndarray, cube: Cube | None, amount: float = 100.0) -> np.ndarray:
    """
    Tra LUT cho một MẢNH NHỎ (ô 96–192px của bảng chọn) — CÙNG phép tính với `apply_cube`, nhưng
    KHÔNG đi qua `_cube_qua_memo` và không qua `core.pmap`.

    VÌ SAO PHẢI CÓ HÀM RIÊNG thay vì gọi `apply_cube`: `_CUBE_MEMO` là ô memo **K=1 sống toàn
    tiến trình**, và nó đang phục vụ chuỗi kéo thanh cường độ ở khổ 1600 (nó cứu 271 ms/khung,
    xem khối «Memo ĐẦU-LUT» ngay trên). Một lô 24 mảnh 192px chạy qua đó sẽ ghi đè ô ấy 24 lần
    liên tiếp — bảng chọn LUT tự tay làm chậm chính khung `/preview` mà nó đứng cạnh. Đây đúng
    lớp bẫy §K2 của `BAY-RETOUCH.md` («memo K=1 toàn-tiến-trình là một cái bẫy»), và cách
    tránh rẻ nhất là mảnh nhỏ thì ĐỪNG đụng vào memo: tra thẳng một mảnh 192² tốn ~3,9 ms, ít
    hơn cả một lần so byte của memo trên ảnh 1600.

    Bỏ `core.pmap` vì cùng lý do đảo chiều: `_cube_tra` chia dải cho ảnh lớn, còn với 192² thì
    chi phí điều phối luồng lớn hơn phép tính — và `_cube_than` là phép TỪNG PIXEL nên bỏ chia
    dải KHÔNG đổi một bit nào của kết quả.

    Biểu thức pha `amount` GIỮ NGUYÊN VĂN của `apply_cube` (`bgr*(1-a) + out*a`, `a ≥ 1` trả
    thẳng bản tra): ô mẫu và ảnh thật phải là cùng một phép, nếu không thì người dựng chọn theo
    một màu rồi nhận một màu khác.
    """
    if cube is None:
        return bgr
    a = core.norm(amount)
    if a <= 0.0:
        return bgr
    out = _cube_than(bgr, cube)
    return out if a >= 1.0 else (bgr * (1.0 - a) + out * a)


#: Bộ nhớ đệm LUT đã nạp, khoá theo (đường dẫn, thời điểm sửa file).
#:
#: Khoá có `mtime` để người dùng ghi đè file `.cube` rồi render lại là thấy ngay LUT mới — nếu
#: chỉ khoá theo đường dẫn thì họ phải khởi động lại engine mà không hiểu vì sao.
_CUBE_CACHE: dict[tuple[str, float], Cube | None] = {}


def cube_for(path: str) -> Cube | None:
    """Nạp `.cube` qua bộ nhớ đệm. Trả `None` cho đường dẫn rỗng hoặc file hỏng."""
    if not path:
        return None
    try:
        mt = Path(path).stat().st_mtime
    except OSError:
        return None
    key = (str(path), mt)
    if key not in _CUBE_CACHE:
        if len(_CUBE_CACHE) > 8:
            _CUBE_CACHE.clear()
        _CUBE_CACHE[key] = load_cube(path)
    return _CUBE_CACHE[key]
