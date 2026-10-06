"""
Chỉnh màu kiểu Camera Raw — chạy TRƯỚC mọi thao tác chân dung.

Ba quyết định định hình cả file này.

**1. Làm việc trong không gian TUYẾN TÍNH.**
Ánh sáng cộng tuyến tính; sRGB thì không. Nhân đôi số trong sRGB không phải là tăng một khẩu
sáng, nên `exposure` làm trong sRGB sẽ cho kết quả sai ở vùng tối và bệt ở vùng sáng. Mọi bước
tại đây chạy trên linear rồi mới trả về gamma một lần ở cuối — đúng như ACR, RawTherapee và
darktable đều làm.

**2. Bán kính theo TỈ LỆ ẢNH, không theo pixel.**
Cùng lý do như tham số theo IPD ở các module chân dung: người dùng duyệt trên proxy 1600px rồi
xuất ở 5464px. `clarity` bán kính "40 pixel" sẽ là hai hiệu ứng hoàn toàn khác nhau ở hai độ
phân giải đó, và ảnh xuất ra sẽ không giống ảnh vừa duyệt. Ở đây mọi bán kính là phần trăm cạnh
dài của ảnh.

**3. Mặt nạ phải MỀM.**
`highlights` và `shadows` là chỉnh có mặt nạ theo độ sáng. Dùng ngưỡng cứng là thấy ngay đường
viền ở chỗ mặt nạ đổi giá trị — trên da người thì đó là vệt loang rất dễ nhận ra. Mặt nạ ở đây
dựng bằng `smoothstep` trên log độ sáng, nên độ dốc đều theo cảm nhận mắt và không có bậc.

Thứ tự các bước theo đúng ACR, và thứ tự này là một phần của thuật toán chứ không phải sở
thích: cân bằng trắng → phơi sáng → highlight/shadow → white/black → tương phản → local
contrast → độ rực. Đổi chỗ `contrast` lên trước `highlights` chẳng hạn, thì `highlights` sẽ đi
cứu những pixel mà `contrast` vừa đẩy lên — hai thanh trượt đánh nhau và người dùng thấy thanh
này làm hỏng thanh kia.
"""
from __future__ import annotations

import dataclasses
import os
import threading
import weakref

import cv2
import numpy as np

from . import core, da_lab, grading, tonecurve
from .params import (CalibrationParams, ColorGradingParams, ColorParams, CurveParams, HSLParams,
                     LevelsParams, SelectiveColorParams)
from .tuning import EngineTuning, DEFAULT

# Xám trung tính 18% — mốc quy chiếu của nhiếp ảnh. Mọi phép xoay quanh trung gian đều lấy mốc
# này, nên vùng trung gian đứng yên khi kéo `contrast`, đúng như một đường cong chữ S thật.
MID_GRAY = 0.1841

# Hệ số độ sáng Rec.709 theo thứ tự BGR (OpenCV để ảnh là BGR).
_LUMA_BGR = np.array([0.0722, 0.7152, 0.2126], dtype=np.float32)


def luminance(bgr: np.ndarray) -> np.ndarray:
    """Độ sáng tuyến tính. Một kênh, cùng shape H×W."""
    return np.tensordot(bgr, _LUMA_BGR, axes=([2], [0])).astype(np.float32)


def _smoothstep(edge0: float, edge1: float, x: np.ndarray) -> np.ndarray:
    """Chuyển tiếp mượt 0→1. Đạo hàm bằng 0 ở hai đầu, nên mặt nạ không để lại bậc."""
    t = np.clip((x - edge0) / max(edge1 - edge0, 1e-6), 0.0, 1.0)
    return (t * t * (3.0 - 2.0 * t)).astype(np.float32)


#: Số mũ đường phản hồi cho `blacks` và `contrast`. KHÔNG phải số chọn bừa — giải ngược từ số đo.
#:
#: Đo trước khi chỉnh: kéo tới mức 10 (tức 10% hành trình) đã cho 18.6% toàn bộ hiệu ứng ở
#: `blacks` và 20.3% ở `contrast`, trong khi mốc hợp lý là ~10%. Thử số mũ 2 thì lại quá tay —
#: rơi xuống 2.3% và 2.1%. Nội suy trên thang log giữa hai lần đo đó ra 1.30 cho cả hai thanh.
#:
#: `whites`, `shadows`, `highlights`, `temperature`, `vibrance` KHÔNG dùng đường này: đo được
#: 8.3–11.5%, tức đã tuyến tính sẵn. Bôi một đường phản hồi lên thanh vốn đã đều là tự tạo ra
#: đúng cái lỗi vừa sửa, chỉ theo chiều ngược lại.
RESPONSE_GAMMA = 1.30


def _response(v: float) -> float:
    """
    Làm ĐỀU cảm nhận của thanh trượt: luỹ thừa có dấu, xem `RESPONSE_GAMMA`.

    `blacks` dịch điểm đen bằng một phép cộng trong không gian TUYẾN TÍNH, mà gần đen thì một
    lượng cộng bé xíu lại là bước nhảy lớn sau khi về sRGB; `contrast` nhân độ dốc trong log.
    Cả hai vì thế dồn phần lớn tác dụng vào một khúc ngắn ở đầu thang, và người dùng nhích một
    chút đã thấy ảnh đổi rất mạnh — đúng như phản hồi nhận được.

    Luỹ thừa có dấu giữ nguyên hai đầu (0 vẫn là 0, ±100 vẫn là ±100) và chỉ kéo giãn phần
    giữa. Biên độ tối đa không đổi; đây là hiệu chỉnh ĐƯỜNG PHẢN HỒI, không phải giảm sức mạnh.
    """
    n = core.bipolar(v)
    return float(np.sign(n) * abs(n) ** RESPONSE_GAMMA * 100.0)


def _radius(shape: tuple[int, ...], fraction: float) -> int:
    """Bán kính theo phần trăm cạnh dài → số pixel LẺ. Đây là chốt khớp preview ↔ export."""
    long_edge = max(shape[0], shape[1])
    r = int(round(long_edge * fraction))
    return max(3, r) | 1


# =================================================================================================
# Cân bằng trắng
# =================================================================================================


def wb_gain(temperature: float, tint: float) -> np.ndarray | None:
    """
    Vector hệ số BGR của cân bằng trắng, ĐÃ chuẩn hoá độ sáng. `None` = cả hai thanh ở 0.

    MỘT NGUỒN CHO BA NGƯỜI DÙNG (HM-RT-01): `white_balance` (đường CPU), `color_gpu._scalars`
    (đường MLX) và `auto._giai_wb` (bộ giải Newton của Tự cân màu và ống hút). Trước ngày này công
    thức nằm ở BA bản chép tay — bản ở `auto.py` còn ghi «CHÉP ĐÚNG mô hình… lệch một chi tiết là
    nghiệm hết còn là phép đảo». Bộ giải nào không đi qua đúng hàm này thì nghiệm của nó không
    còn là phép đảo của thanh trượt; `tests/test_wb_pick.py` canh bằng AST rằng hằng số của công
    thức chỉ còn sống ở đây.

    KẸP ±100 qua `core.bipolar` — đúng như thanh trượt. Bản chép cũ ở `auto` chia 100 KHÔNG kẹp;
    vô hại ở đó (Newton kẹp ±60, bước sai phân 4 ⇒ không quá ±64) nhưng bộ giải của ống hút đi tới
    ±100 thì phải «thấy» đúng cái trần mà ảnh thật thấy.
    """
    t, g = core.bipolar(temperature), core.bipolar(tint)
    if t == 0.0 and g == 0.0:
        return None

    # Xấp xỉ trục hổ phách↔lam của quỹ đạo ban ngày. Kênh lục gần như đứng yên trên trục này,
    # đúng với cách quỹ đạo Planck chạy trong vùng nhiệt độ máy ảnh hay gặp (2000–10000 K).
    gain = np.array([1.0 - 0.32 * t, 1.0 + 0.02 * t, 1.0 + 0.32 * t], dtype=np.float32)
    # Trục lục↔hồng vuông góc với trục trên: hồng là đẩy đỏ và lam cùng lúc, hạ lục xuống.
    gain *= np.array([1.0 + 0.10 * g, 1.0 - 0.22 * g, 1.0 + 0.10 * g], dtype=np.float32)

    # Giữ nguyên độ sáng: chia lại cho độ sáng của chính bộ hệ số vừa dựng.
    gain /= float(np.dot(gain, _LUMA_BGR))
    return gain


def white_balance(bgr: np.ndarray, temperature: float, tint: float) -> np.ndarray:
    """
    Nhiệt độ màu và sắc thái, làm bằng phép thích nghi sắc trên linear.

    `temperature` dương = ấm hơn (thêm hổ phách, bớt lam), giống ACR: kéo sang phải thì ảnh ấm
    lên. `tint` dương = ngả hồng, âm = ngả lục.

    Đây KHÔNG phải nhân thẳng hệ số vào từng kênh rồi thôi. Nhân xong thì độ sáng tổng thể đổi
    theo, nên kéo `temperature` cũng làm ảnh sáng/tối lên — hai thanh trượt dính vào nhau. Ở đây
    chuẩn hoá lại theo độ sáng sau khi nhân, nên nhiệt độ chỉ đổi MÀU. Công thức: `wb_gain`.
    """
    gain = wb_gain(temperature, tint)
    if gain is None:
        return bgr
    # Chia dải: nhân một vector 3 hệ số là phép TỪNG PIXEL thuần — đo 2,65× ở preview,
    # max|Δ| = 0. Hàng kiểm tương ứng: tests/test_pmap.py.
    return core.pmap(lambda a: a * gain, bgr)


# =================================================================================================
# Tông
# =================================================================================================


def exposure(bgr: np.ndarray, ev: float) -> np.ndarray:
    """Phơi sáng theo khẩu. Trên linear đây đúng là một phép nhân — không hơn."""
    if ev == 0.0:
        return bgr
    return bgr * float(2.0 ** np.clip(ev, -5.0, 5.0))


def highlights_shadows(bgr: np.ndarray, highlights: float, shadows: float,
                       t: EngineTuning) -> np.ndarray:
    """
    Kéo lại vùng sáng và nâng vùng tối, mỗi bên một mặt nạ mềm theo độ sáng.

    `highlights` âm = kéo vùng sáng xuống (cứu chi tiết mây, cứu vùng da bị cháy). `shadows`
    dương = nâng vùng tối lên. Đây là cặp thanh trượt dân chụp ảnh dùng nhiều nhất, thường đặt
    đối xứng (+50 / −50) để mở rộng dải sáng mà không đụng vào trung gian.

    Mặt nạ dựng trên LOG độ sáng chứ không trên độ sáng thẳng: mắt người cảm nhận sáng theo log,
    nên mặt nạ log mới cho dải chuyển tiếp đều đặn về mặt thị giác. Làm trên tuyến tính thì gần
    như toàn bộ dải chuyển tiếp dồn vào vùng sáng và vùng tối gần như không được che.
    """
    h, s = core.bipolar(highlights), core.bipolar(shadows)
    if h == 0.0 and s == 0.0:
        return bgr

    def band(a: np.ndarray) -> np.ndarray:
        # TOÀN BỘ là phép từng-pixel (luminance/log/smoothstep/nhân) nên chia dải trùng bit.
        # Đo 3,60× ở 10 luồng — hàm đắt nhất chuỗi màu. Hàng kiểm: tests/test_pmap.py.
        lum = luminance(a)
        # Cộng epsilon để log không nổ ở pixel đen tuyệt đối.
        stops = np.log2(np.maximum(lum, 1e-5) / MID_GRAY)
        out = a

        if h != 0.0:
            # Che từ mốc bắt đầu tới trắng. Mặc định 0 → +4 khẩu trên xám trung tính.
            mask = _smoothstep(t.color_hi_from, t.color_hi_to, stops)
            out = out * _log_gain(-h * t.color_hi_strength, mask,
                                  t.color_hi_to - t.color_hi_from)[..., None]

        if s != 0.0:
            mask = 1.0 - _smoothstep(t.color_lo_from, t.color_lo_to, stops)
            out = out * _log_gain(s * t.color_lo_strength, mask,
                                  t.color_lo_to - t.color_lo_from)[..., None]

        return np.maximum(out, 0.0)

    return core.pmap(band, bgr)


def _log_gain(gain: float, mask: np.ndarray, span: float) -> np.ndarray:
    """
    Đổi một mặt nạ theo-khẩu thành HỆ SỐ NHÂN, và bảo đảm đường cong tông không bao giờ đảo.

    VÌ SAO KHÔNG CỘNG THẲNG. Bản trước nâng vùng tối bằng `out + s*k*MID*mask`. Mặt nạ định
    nghĩa trên LOG độ sáng nhưng phép nâng lại làm trên tuyến tính, nên đạo hàm của lượng nâng
    theo độ sáng chứa thừa số `1/(L·ln2)` — nó tiến ra vô cực khi L về 0. Với bất kỳ `s` dương
    nào cũng tồn tại một dải mà mặt nạ tụt nhanh hơn tín hiệu tăng, và ở đó **ảnh sáng hơn ánh
    xạ thành tối hơn**. Đo được: `shadows=+25` cho input 32 → 83 nhưng input 64 → 82; ở +100 cả
    dải input 32..88 bị đảo. Đó là solarisation, và nó cũng chính là cảm giác "kéo nhẹ một xíu
    mà đổi rất mạnh" — vì cạnh dải đảo, độ dốc cục bộ lớn hơn 1 rất nhiều.

    Làm phép nâng NGAY TRONG không gian log chữa tận gốc: `L·2^(gain·mask(stops))`. Đạo hàm trở
    thành `2^(gain·m)·(1 + gain·m')`, trong đó `m'` là đạo hàm theo KHẨU — bị chặn, vì đạo hàm
    lớn nhất của smoothstep là `1.5/span`. Nên chỉ cần `|gain| < span/1.5` là đơn điệu, và ta
    kẹp đúng ở đó thay vì hy vọng.

    Phần thưởng kèm theo: hệ số nhân bị chặn, nên đen tuyệt đối vẫn đen. Bản cộng thì `shadows`
    chỉ +10 đã kéo đen 0 lên 48/255 — Lightroom không làm vậy, và đó là việc của thanh Blacks.
    """
    limit = span / 1.5
    g = float(np.clip(gain, -limit, limit))
    return np.exp2(g * mask).astype(np.float32)


def whites_blacks(bgr: np.ndarray, whites: float, blacks: float, t: EngineTuning) -> np.ndarray:
    """
    Đặt điểm trắng và điểm đen — tức là hai ĐẦU MÚT của dải, không phải độ sáng chung.

    Chạy SAU `highlights_shadows` là cố ý và đúng thứ tự ACR: hai thanh kia lo phần thân của
    biểu đồ, hai thanh này quyết định đâu là trắng tuyệt đối và đen tuyệt đối. Đảo thứ tự thì
    `highlights` sẽ đi kéo lại đúng vùng mà `whites` vừa đặt.
    """
    # `whites` đo được đã tuyến tính sẵn nên đi thẳng; chỉ `blacks` cần đường phản hồi.
    w, b = core.bipolar(whites), core.bipolar(_response(blacks))
    if w == 0.0 and b == 0.0:
        return bgr

    white_point = max(1.0 - w * t.color_white_range, 1e-3)
    black_point = -b * t.color_black_range
    return (bgr - black_point) / (white_point - black_point)


def contrast(bgr: np.ndarray, amount: float, t: EngineTuning) -> np.ndarray:
    """
    Đường cong chữ S quanh xám trung tính, làm trong không gian log.

    Trong log, "tăng tương phản" chính là nhân độ dốc quanh mốc quy chiếu — nên vùng trung gian
    dốc lên còn hai đầu tự thoải ra. Đó là hình chữ S, và là lý do ảnh không bị cháy hai đầu như
    khi kéo giãn thẳng trên tuyến tính.
    """
    c = core.bipolar(_response(amount))
    if c == 0.0:
        return bgr

    slope = 1.0 + c * t.color_contrast_slope
    # `MID*exp2(log2(x/MID)*slope)` rút gọn ĐÚNG BẰNG `MID*(x/MID)**slope` — cùng một hàm, nhưng
    # một phép luỹ thừa thay cho một log cộng một exp. Đo ở 1600px: 71.7ms xuống còn 34ms, và
    # `contrast` là thanh gần như preset nào cũng đụng tới.
    return (MID_GRAY * cv2.pow(np.maximum(bgr, 1e-5) / MID_GRAY, slope)).astype(np.float32)


# =================================================================================================
# Brilliance — đường cong chữ S NGƯỢC, ĐỌC VÙNG XUNG QUANH (kiểu Apple Photos)
# =================================================================================================
#
# MỌI HẰNG SỐ DƯỚI ĐÂY GIẢI NGƯỢC TỪ SỐ ĐO, KHÔNG PHẢI CHỌN CHO ĐẸP.
# Nguồn: video quay màn hình iPhone kéo đúng thanh này trên một ảnh chân dung studio, khung khớp
# ±0,05 px (đo 05–06/08/2026). Bảng đường truyền, bảng cục bộ và script khớp hằng số là hồ sơ đo
# nháp, không còn trong kho — những số cần giữ đã chép vào các khối ①–④ dưới đây.
#
# ĐỔI HỆ QUY CHIẾU TRƯỚC KHI SO. Apple đo trong không gian HIỂN THỊ (đã gamma); chuỗi này chạy
# TUYẾN TÍNH. Bảng đo được giải mã sRGB rồi đổi thành HỆ SỐ NHÂN theo khẩu, và chính bảng khẩu đó
# mới là thứ được khớp. Bỏ qua bước đổi hệ thì lệch hoàn toàn — ở vùng tối một bước hiển thị 0,05
# là hơn một khẩu.
#
# ── ① HAI CHUÔNG, KHÔNG PHẢI HAI BẬC ────────────────────────────────────────────────────────────
# Đây là chỗ Brilliance KHÁC HẲN cặp Highlights/Shadows đã có. Mặt nạ của `highlights_shadows` là
# smoothstep BÃO HOÀ: càng tối càng nâng mạnh, tới đen tuyệt đối là nâng hết cỡ. Số đo của Apple
# nói ngược lại — hệ số nâng ĐẠT ĐỈNH ở −2,4 khẩu rồi TỤT XUỐNG khi xuống sâu hơn:
#       S = −4,78 khẩu → +0,820 khẩu     S = −2,89 → +1,049 (đỉnh)     S = −1,58 → +0,933
# Tức là hai đầu dải được CHỪA RA. Đó là lý do Brilliance của Apple không làm lộ nhiễu ở vùng tối
# sâu và không làm bệt vùng gần cháy, còn kéo Shadows thì có. Nên mặt nạ ở đây là CHUÔNG.
#
# Chuông LỆCH (hai sigma) chứ không đối xứng: vế kéo tụt rất nhanh về phía trắng
# (`_BRIL_PULL_SIG_HI` = 0,368 khẩu) để chừa vùng sát cháy, nhưng thoải về phía trung gian
# (0,805 khẩu). Chuông đối xứng khớp kém hẳn: RMS 0,064 khẩu so với 0,018 khẩu của chuông lệch,
# và sai lệch dồn hết vào đúng vùng da.
#
# ── ② HAI CHIỀU KHÔNG ĐỐI XỨNG ──────────────────────────────────────────────────────────────────
# Lật dấu là SAI. Cùng bộ hình chuông đó, biên độ đo được ở chiều âm khác hẳn chiều dương:
# vế nâng ×1,293 còn vế kéo ×0,674. Nói cách khác kéo sang trái thì Apple ĐÀO vùng tối mạnh hơn
# nhiều so với mức nó nâng, và nới vùng sáng nhẹ tay hơn. Dùng chung một biên độ cho hai chiều làm
# chiều âm hụt tới 0,047 mức hiển thị ở vùng tối — nhìn thấy được.
#
# ── ③ CỤC BỘ: MẶT NẠ ĐỌC NỀN, VÀ HAI VẾ ĐỌC KHÁC NHAU ───────────────────────────────────────────
# Bảng cục bộ của Apple (cùng độ sáng vào, đổi nền xung quanh, @ +100):
#       vào 0,12 → nền tối 0,170 · nền trung 0,175 · nền sáng 0,165   (biên độ 0,009)
#       vào 0,66 → nền tối 0,651 · nền trung 0,615 · nền sáng 0,511   (biên độ 0,140)
# Đọc kỹ hai dòng đó ra được luật: **vế KÉO đọc nền, vế NÂNG gần như không.** Một pixel rất tối
# nằm giữa nền sáng (sợi tóc trên phông) vẫn được nâng gần đủ, chứ không bị nền lôi xuống. Nên
# `_BRIL_LOCAL_LIFT` = 0,28: vế nâng chỉ pha 28% lượng cục bộ của vế kéo.
#
# Bản cài ngây thơ nhất — trộn hai MẶT NẠ (một tính trên pixel, một trên nền) — HỎNG đúng ở dòng
# đầu: nó cho pixel 0,12 giữa nền sáng một lượng kéo bằng đúng pixel 0,66 giữa nền sáng, biên độ
# ra 0,39 thay vì 0,009. Trộn phải làm BÊN TRONG đối số của chuông, không phải trên kết quả.
#
# ── ④ NỀN LẤY BẰNG GUIDED FILTER, BÁN KÍNH THEO % CẠNH DÀI ──────────────────────────────────────
# Gaussian thì sinh quầng: prototype đo được 64 mức u8 quầng quanh một biên 5,5 khẩu, guided cho 1
# mức. Bán kính đi qua `_radius()` (phần trăm cạnh dài) — để pixel thì preview và bản xuất lệch.
#
# BÁN KÍNH 20% CẠNH DÀI, KHÔNG PHẢI 8%. Đây là chỗ đợt khớp thứ hai đổi ý, và nó đổi bằng số chứ
# không bằng lập luận. Bảng quét `radius` × `eps` trên 4 ảnh chân dung thật (script quét đợt khớp
# thứ hai, không còn trong kho), cột "biên độ cục bộ" so bảng Apple ở khối ③, cột
# "vành" là chênh hệ số nhân của phông giữa sát đầu và xa — tức mức nhìn thấy được của cái vòng
# ôm quanh chủ thể:
#
#       radius   eps    cục bộ 0,66    thứ tự nền    vành (khẩu)
#        0,08   0,35       0,086          SAI           0,203      ← bản trước
#        0,11   0,35       0,094          SAI           0,183
#        0,15   0,35       0,111          SAI           0,171
#        0,20   0,35       0,122         ĐÚNG           0,138      ← rộng hơn mà VÀNH NHỎ HƠN
#        0,20   0,50       0,127         ĐÚNG           0,147      ← chọn
#        Apple              0,140        ĐÚNG             —
#
# Bán kính RỘNG RA thì vành NHỎ ĐI — ngược với trực giác, và đó là lý do bản trước dừng ở 8%. Cơ
# chế: vành sinh ra vì mái tóc sẫm kéo tụt ước lượng nền của phần phông sát đầu. Cửa sổ càng rộng
# thì phần tóc càng loãng trong cửa sổ, nên biên độ tụt nhỏ đi, và phần tụt còn lại trải trên một
# dải rộng gấp đôi — mà mắt bắt dốc chứ không bắt độ lệch.
#
# "Thứ tự nền" là cổng định tính của Apple: nền càng SÁNG thì pixel càng bị KÉO XUỐNG. Ở 8% bản
# trước KHÔNG giữ được thứ tự đó ở mức vào 0,66 và 0,78 (nền tối cho đầu ra THẤP hơn nền trung),
# vì cửa sổ hẹp + `eps` nhỏ làm guided bám biên gần như tuyệt đối: quanh một mảng tương phản cao
# thì S_nền ≈ S và phần cục bộ tự triệt tiêu, đúng chỗ cần nó nhất.
#
# Số đo Apple "R² đỉnh ở 6–10% cạnh dài" KHÔNG mâu thuẫn: R² của Apple gần như phẳng trên cả dải
# (0,9149 ở 1% … 0,9209 ở 10% … 0,9178 ở 30%), tức phép khớp đó không phân biệt được 10% với 20%.
# Bảng ③ thì phân biệt được, và chính bảng ③ đo ở bán kính 15%.
_BRIL_S_FLOOR, _BRIL_S_CEIL = -8.0, 4.0

# HÌNH CHUÔNG KHỚP LẠI, đợt hai. Bản trước để sai lệch DỒN 0,021 mức hiển thị vào đúng vào
# 0,325–0,426 — vùng da tối của ảnh chân dung, chỗ mắt soi kỹ nhất. Khớp lại với hàm mục tiêu L∞
# (max|Δ| trên 13 mốc, hai chiều) thay vì RMS, và ràng buộc CỨNG rằng ba tính chất khác không được
# xấu đi một li: đơn điệu, mức nâng ở đen sâu −8 khẩu, và trần cháy trắng ở chiều âm.
# Kết quả: L∞ 0,0215 → 0,0125, và cả ba ràng buộc đều TỐT HƠN chứ không chỉ bằng
# (đen sâu 0,180/0,275 → 0,154/0,199 khẩu). Script: `khop/m_fit.py`.
_BRIL_LIFT_MU, _BRIL_LIFT_SIG_LO, _BRIL_LIFT_SIG_HI = -2.125, 2.923, 1.123
_BRIL_PULL_MU, _BRIL_PULL_SIG_LO, _BRIL_PULL_SIG_HI = 1.750, 0.805, 0.368

#: Biên độ chiều ÂM so với chiều dương. Xem ②.
#
#  KÉO HẾT −100 THÌ PHÔNG STUDIO CHÁY TRẮNG — ĐÃ BIẾT, ĐÃ CHẤP NHẬN (chủ dự án, 06/08/2026).
#  Đo được: mức vào 0,955 ra 0,999, tức phông bệt thành trắng tinh mất hết chuyển; Apple ở −91
#  chỉ đưa lên 0,993. Đã cân nhắc thêm vai mềm ở đầu sáng để chặn, và CHỌN KHÔNG — vì làm thế là
#  cố ý đi khác Apple ở đúng chỗ vừa bỏ công đo cho khớp. Ai thấy phông cháy thì kéo bớt về −60,
#  đừng sửa hai hằng số này.
_BRIL_NEG_LIFT, _BRIL_NEG_PULL = 1.293, 0.674

#: Vế nâng pha bao nhiêu phần lượng cục bộ của vế kéo. Xem ③. Hạ 0,40 → 0,28 cùng đợt khớp bán
#: kính: ở bán kính 20% thì lượng cục bộ tổng lớn hơn hẳn, và giữ 0,40 làm mức vào 0,35 vọt lên
#: biên độ 0,144 trong khi Apple đo 0,095. Quét 6 mức (0,00 · 0,15 · 0,25 · 0,40 · 0,55 · 0,70)
#: cho L∞ so bảng ③ lần lượt 0,054 · 0,030 · 0,028 · 0,049 · 0,074 · 0,088 — đáy phẳng ở 0,2–0,3.
_BRIL_LOCAL_LIFT = 0.28

#: `eps` của guided filter, đơn vị KHẨU². **ĐÂY LÀ NÚM ĐÁNH ĐỔI CỤC BỘ ↔ VÀNH**, và nó là chỗ
#: duy nhất của cả thanh này không thể suy ra từ số đo Apple — phải đo trên ảnh chân dung thật.
#:
#: Guided filter tự dẫn đường cho hệ số `a = var/(var+eps)`. eps rất nhỏ ⇒ nền BÁM biên tuyệt đối
#: ⇒ trong mọi mảng có viền thì S_nền ≈ S ⇒ **KHÔNG CÒN CỤC BỘ**. eps rất lớn ⇒ nền tiến về trung
#: bình hộp ⇒ cục bộ mạnh, nhưng phông quanh đầu bị tóc kéo theo và sinh một VÀNH ôm lấy chủ thể.
#:
#: Đo thật, 4 ảnh chân dung trong `Ảnh Raw demo/`, @ +100 (script quét là nháp, không giữ). "L∞ cục bộ"
#: là sai lệch lớn nhất so với CẢ BA hàng của bảng ③ (Apple 0,095 / 0,140 / 0,114 ở mức vào
#: 0,35 / 0,66 / 0,78); "vành" là chênh hệ số nhân của phông giữa sát đầu và xa, ảnh xấu nhất.
#: Bảng dưới đo Ở BÁN KÍNH 20%, `color_brilliance_local`=0,70, `_BRIL_LOCAL_LIFT`=0,28 — đổi bán
#: kính là bảng này vô nghĩa, vì hai núm không độc lập (xem bảng lưới ở khối ④):
#:
#:      eps    L∞ cục bộ    vành (khẩu)    thứ tự nền
#:      0,20      0,062         0,110          SAI
#:      0,35      0,027         0,126         ĐÚNG
#:      0,50      0,013         0,147         ĐÚNG   ← chọn
#:      1,00      0,097         0,208         ĐÚNG
#:      2,00      0,110         0,208         ĐÚNG
#:
#: Chọn 0,50: khớp bảng ③ sát nhất (0,013), và vành 0,147 khẩu vẫn dưới hẳn ngưỡng nhìn thấy.
#: Ngưỡng đó là 0,25 khẩu, và nó có gốc: trên mảng phông mức 0,96, 0,25 khẩu là 3,6 mức u8 trải
#: trên một dải rộng bằng bán kính nền — vừa dưới ngưỡng bắt được của một dốc thoải trên nền
#: phẳng (thí nghiệm Mach band cho 2–4 mức). Bản trước ở 0,203 khẩu, tức sát ngưỡng hơn.
_BRIL_EPS = 0.50

#: Trần cho `min(1 + dgain/dS)`. Còn 0,15 nghĩa là đường tông vẫn tăng, chỉ dốc bằng 15% ban đầu ở
#: chỗ phẳng nhất. Xem `_bril_guard`.
_BRIL_SLOPE_FLOOR = 0.15

#: Cạnh dài của ảnh LÀM VIỆC cho riêng bước lọc nền. Xem `_bril_nen`.
_BRIL_NEN_CANH = 512


def _bril_nen(S: np.ndarray, r: int, eps: float) -> np.ndarray:
    """
    Trường ĐỘ SÁNG NỀN: guided filter tự dẫn đường, chạy ở khổ nhỏ rồi nâng mẫu HAI HỆ SỐ.

    VÌ SAO KHÔNG GỌI THẲNG `core.guided`: bán kính 20% cạnh dài cho nhân 641×641 ở ảnh 1600px.
    `cv2.boxFilter` mang tiếng O(1) theo bán kính, nhưng đo thật thì không — 29,5 ms cho nhân đó
    so với 13 ms cho nhân 257×257, vì tổng chạy trên hàng dài làm hỏng cache và phần biên
    `BORDER_REPLICATE` phình theo bán kính. Ở 6000px thì nó thành nửa giây.

    Cách chữa là bản NHANH của chính guided filter (He & Sun 2015): hạ mẫu ảnh dẫn đường, tính
    `a` và `b` ở khổ nhỏ, rồi nâng mẫu HAI TRƯỜNG HỆ SỐ ĐÓ chứ không nâng mẫu kết quả, và áp
    `a·S + b` ở khổ đầy. Được phép làm vậy vì `a`, `b` vốn là hai trường mượt theo thiết kế —
    nâng mẫu song tuyến gần như không mất gì. Đo trên ảnh chân dung thật, so với guided đúng:
    max|Δ| 0,046 khẩu trên trường nền, và trên ẢNH RA thì dưới 1 mức u8.

    KHỔ LÀM VIỆC CỐ ĐỊNH, KHÔNG PHẢI HỆ SỐ HẠ MẪU CỐ ĐỊNH. Đây là chỗ dễ hỏng IM LẶNG: lấy
    `s = r // 96` thì ảnh 512px chạy đường guided đúng còn ảnh 1024px chạy đường hạ mẫu, và hai
    khổ của CÙNG một ảnh ra khác nhau — đúng thứ mà `_radius()` sinh ra để chặn. Ghim khổ làm
    việc thì tỉ lệ hạ mẫu tự tỉ lệ với ảnh, nên bán kính hiệu dụng theo % cạnh dài giữ nguyên và
    preview vẫn khớp bản xuất. Ảnh nhỏ hơn khổ làm việc thì chạy thẳng, không hạ mẫu.
    """
    h, w = S.shape
    canh = max(h, w)
    if canh <= _BRIL_NEN_CANH:
        return core.guided(S, S, r, eps)

    k = _BRIL_NEN_CANH / canh
    hs, ws = max(8, int(round(h * k))), max(8, int(round(w * k)))
    g = cv2.resize(S, (ws, hs), interpolation=cv2.INTER_AREA)
    rr = max(1, int(round(r * k)))
    ker = (rr * 2 + 1, rr * 2 + 1)
    box = lambda a: cv2.boxFilter(a, -1, ker, borderType=cv2.BORDER_REPLICATE)  # noqa: E731

    mg = box(g)
    # `np.maximum(..., 0)`: phương sai tính bằng E[g²]−E[g]² có thể ra âm vài phần tỉ do sai số
    # float32 trên mảng phẳng tuyệt đối (phông studio). Âm thì `a` ra âm và trường nền ĐẢO DẤU
    # trên đúng mảng phẳng — hỏng thành từng đốm, và không lỗi nào được ném.
    a = np.maximum(box(g * g) - mg * mg, 0.0)
    a /= a + np.float32(eps)
    b = mg - a * mg
    A = cv2.resize(box(a), (w, h), interpolation=cv2.INTER_LINEAR)
    B = cv2.resize(box(b), (w, h), interpolation=cv2.INTER_LINEAR)
    return A * S + B


def _bump(x: np.ndarray, mu: float, sig_lo: float, sig_hi: float) -> np.ndarray:
    """Chuông Gauss LỆCH: sigma một bên trái, một bên phải. Liên tục cả hàm lẫn đạo hàm tại đỉnh."""
    s = np.where(x < mu, np.float32(sig_lo), np.float32(sig_hi))
    return np.exp(-0.5 * ((x - mu) / s) ** 2).astype(np.float32)


def _bril_guard(a: float, p: float) -> tuple[float, float]:
    """
    Hạ biên độ vừa đủ để đường tông KHÔNG BAO GIỜ ĐẢO — đo thật, không ước lượng.

    `gain(S) = a·chuông_nâng(S) − p·chuông_kéo(S)`, và ảnh ra theo khẩu là `S + gain(S)`. Nó đơn
    điệu khi và chỉ khi `1 + gain'(S) > 0`. Cận trên rời rạc (cộng độ dốc lớn nhất của từng chuông)
    ra 1,11 ở mặc định — tức "có thể đảo" — nhưng đó là cận LỎNG: hai đỉnh chuông cách nhau 3,9
    khẩu nên hai chỗ dốc nhất không bao giờ trùng. Đo thẳng trên lưới 4097 điểm cho `min(1+gain')`
    = 0,37 ở +100 và 0,30 ở −100, tức còn dư.

    Vì `gain` TUYẾN TÍNH theo cặp (a, p), thu nhỏ cả hai theo cùng một hệ số là đủ để kéo
    `min(1+gain')` lên tới sàn. Ở mặc định hàm này không làm gì; nó chỉ có việc khi ai đó vặn
    `color_brilliance_lift`/`_pull` lên cao trong Control Center — và khi đó nó chặn IM LẶNG
    thay vì để ảnh sáng hơn hoá ra tối hơn.
    """
    x = np.linspace(_BRIL_S_FLOOR, _BRIL_S_CEIL, 4097, dtype=np.float32)
    g = a * _bump(x, _BRIL_LIFT_MU, _BRIL_LIFT_SIG_LO, _BRIL_LIFT_SIG_HI) \
        - p * _bump(x, _BRIL_PULL_MU, _BRIL_PULL_SIG_LO, _BRIL_PULL_SIG_HI)
    worst = float(np.gradient(g, x).min())
    if worst >= 0.0 or 1.0 + worst >= _BRIL_SLOPE_FLOOR:
        return a, p
    k = (1.0 - _BRIL_SLOPE_FLOOR) / (-worst)
    return a * k, p * k


def brilliance(bgr: np.ndarray, amount: float, t: EngineTuning) -> np.ndarray:
    """
    Chữ S ngược: nâng tông tối-vừa, kéo tông sáng, chừa hai đầu dải.

    Kéo dương thì ảnh "trong" ra — vùng bóng mở, vùng sáng bệt lấy lại khối. Hình dạng đường cong
    khớp Brilliance của iPhone rất sát: đo lại trên 13 mốc, cả hai chiều, LỆCH TỐI ĐA 0,02 (bảng
    dựng 05–06/08 từ video quay màn hình iPhone thật; số cần giữ ở khối chú thích đầu mục Brilliance).

    ┌─ ĐỌC KỸ TRƯỚC KHI "SỬA CHO ĐÚNG APPLE" ────────────────────────────────────────────────┐
    │ Hàm này CỐ Ý là một đường cong GẦN NHƯ TOÀN ẢNH, và đó là QUYẾT ĐỊNH CỦA CHỦ DỰ ÁN     │
    │ (06/08/2026), không phải thiếu sót còn nợ.                                             │
    │                                                                                        │
    │ Brilliance thật của Apple CÓ tính cục bộ mạnh — đo được: cùng mức vào 0,66, nền tối    │
    │ cho 0,651 còn nền sáng cho 0,511, biên độ 0,140. Bản này chỉ đạt 0,002–0,008 trên ảnh   │
    │ chân dung thật, và hệ số hồi quy theo nền là +0,035 trong khi Apple −0,278 — SAI CẢ     │
    │ DẤU. Đừng đọc mấy dòng "đọc độ sáng nền" bên dưới rồi tưởng phần cục bộ đang chạy tốt.  │
    │                                                                                        │
    │ VÌ SAO VẶN NÚM KHÔNG CỨU ĐƯỢC: hệ số nhân là hàm của một HOÀ TRỘN giữa S và S_nền. Trên │
    │ ảnh có kết cấu, guided filter bám sát ảnh nên S_nền ≈ S và phần cục bộ tự triệt tiêu.   │
    │ Đã quét `_BRIL_EPS` tới 12 (gần như mờ trơn hoàn toàn) cũng chỉ lên 0,03 — vẫn kém 4,5  │
    │ lần, mà đổi lại là vành sáng ôm quanh đầu trên phông studio.                            │
    │                                                                                        │
    │ Muốn cục bộ THẬT thì phải đổi CẤU TRÚC, không phải hằng số: tách nền/chi tiết, áp đường │
    │ cong lên NỀN, rồi cộng chi tiết lại nguyên vẹn — `ra = f(S_nền) + (S − S_nền)` — chứ    │
    │ không phải `hệ_số = f(trộn(S, S_nền))` như đang làm. Chủ dự án đã cân nhắc và CHỌN      │
    │ KHÔNG làm. Đừng tự khởi công.                                                          │
    │                                                                                        │
    │ Thanh này vẫn có lý do tồn tại dù gần như toàn ảnh: hạ toạ độ cả 5 thanh tông cũ        │
    │ (highlights · shadows · whites · blacks · contrast) để đuổi theo nó chỉ dựng lại được   │
    │ 67% — một phần ba đến từ HÌNH DẠNG đường cong (chuông lệch, hai chiều biên độ riêng).   │
    └────────────────────────────────────────────────────────────────────────────────────────┘

    Ba việc hàm này CỐ Ý KHÔNG làm:

    · **Không tăng chi tiết cục bộ.** Hệ số nhân là hàm của (S, S_nền) chứ không đụng tới phần dư
      `S − S_nền`, nên vân da và sợi tóc đi qua nguyên vẹn. Muốn thêm chi tiết đã có Clarity và
      Texture; chồng thêm ở đây là ra vẻ "HDR" mà không ai bật được ra.
    · **Không tăng màu ở chỗ được NÂNG.** Chỉ chỗ BỊ KÉO TỐI mới được bù sắc độ — xem khối
      "BÙ SẮC ĐỘ MỘT CHIỀU" trong `band` bên dưới.
    · **Không đụng đen sâu và trắng sát cháy.** Chuông đã tắt ở đó — xem ① của khối chú thích.
    """
    b = core.bipolar(amount)
    if b == 0.0:
        return bgr

    # Chiều âm KHÔNG phải lật dấu — hai vế có biên độ riêng, xem ②.
    lift = b * t.color_brilliance_lift * (_BRIL_NEG_LIFT if b < 0 else 1.0)
    pull = b * t.color_brilliance_pull * (_BRIL_NEG_PULL if b < 0 else 1.0)
    lift, pull = _bril_guard(lift, pull)

    lum = luminance(bgr)
    # Kẹp thang khẩu TRƯỚC khi lọc: một pixel đen tuyệt đối cho log2 = −∞, và ngay cả sau khi cộng
    # epsilon thì −14 khẩu vẫn là giá trị ngoại lai đủ sức kéo lệch trung bình của cả cửa sổ nền
    # rộng 20% ảnh. −8 khẩu đã là 1/256 của xám trung tính, dưới ngưỡng nhìn thấy.
    S = np.clip(np.log2(np.maximum(lum, 1e-5) / MID_GRAY),
                _BRIL_S_FLOOR, _BRIL_S_CEIL).astype(np.float32)

    r = _radius(bgr.shape, t.color_brilliance_radius)
    # Guided tự dẫn đường (guide = chính nó): hệ số `a = var/(var+eps)` tiến về 1 ở chỗ có biên nên
    # nền BÁM biên, và tiến về 0 ở chỗ phẳng nên nền mượt. Đây là thứ chặn quầng.
    #
    # Đây là bước DUY NHẤT của hàm không phải phép từng-pixel, nên nó nằm ngoài `core.pmap` bên
    # dưới — và cũng là lý do nó chạy ở khổ thu nhỏ, xem `_bril_nen`.
    sb = _bril_nen(S, r, _BRIL_EPS)

    k = float(np.clip(t.color_brilliance_local, 0.0, 1.0))
    chroma = float(t.color_brilliance_chroma)

    def band(a: np.ndarray) -> np.ndarray:
        # `a` là 5 kênh ghép: [B, G, R, S, S_nền]. Ghép lại như vậy vì `core.pmap` chia dải theo
        # HÀNG trên MỘT mảng, mà đoạn này cần đọc cả ảnh lẫn hai trường vô hướng ở cùng toạ độ.
        # TOÀN BỘ ở đây là phép từng-pixel nên kết quả chia dải trùng từng bit — điều kiện dùng
        # `pmap` mà `core.py` đã dặn.
        px, s_px, s_bg = a[..., :3], a[..., 3], a[..., 4]
        # Trộn NẰM TRONG đối số của chuông, không phải trên kết quả — xem ③ của khối chú thích:
        # trộn hai mặt nạ đã tính rồi thì một pixel rất tối giữa nền sáng (sợi tóc trên phông)
        # lĩnh nguyên lượng kéo của nền, và bảng cục bộ của Apple nói rõ là KHÔNG.
        s_pull = s_px + k * (s_bg - s_px)
        s_lift = s_px + k * _BRIL_LOCAL_LIFT * (s_bg - s_px)
        m_lift = _bump(s_lift, _BRIL_LIFT_MU, _BRIL_LIFT_SIG_LO, _BRIL_LIFT_SIG_HI)
        m_pull = _bump(s_pull, _BRIL_PULL_MU, _BRIL_PULL_SIG_LO, _BRIL_PULL_SIG_HI)
        gain = lift * m_lift - pull * m_pull
        g = np.exp2(gain).astype(np.float32)

        if chroma == 0.0:
            return np.maximum(px * g[..., None], 0.0)

        # ── BÙ SẮC ĐỘ MỘT CHIỀU ─────────────────────────────────────────────────────────────
        # Luật bất đối xứng đo được ở Apple, và là chỗ dễ làm sai nhất của cả thanh này. So ảnh
        # Apple với ảnh giả định "chỉ đổi độ sáng, giữ nguyên tỉ lệ màu":
        #     ρ = ra/vào > 1 (được nâng) → bội sắc độ 0,96–0,99  ⇒ KHÔNG tăng màu
        #     ρ < 1        (bị kéo tối)  → bội sắc độ 1,7 … 2,8  ⇒ tăng màu MẠNH
        # Kéo một mảng nền sáng bệt xuống mà chỉ hạ độ sáng thì nó ra XÁM ĐỤC — mắt đọc mảng đó
        # là "bẩn". Bung sắc độ trở lại biến nó thành một mặt phẳng CÓ MÀU; đó là lý do nền tím
        # trong video ở +100 ra tím đậm chứ không ra xám.
        #
        # CỔNG CHẶN LÀ TÍCH CỦA HAI ĐIỀU KIỆN, KHÔNG PHẢI MỘT: phải đang bị kéo tối (`gain < 0`)
        # VÀ phải nằm trong chuông vùng sáng (`m_pull`). Cổng thứ hai mới là cổng thật — ở chiều
        # ÂM thì vùng tối cũng bị kéo tối, và nếu chỉ xét `gain < 0` thì đúng TÓC lại bị bung
        # màu: tăng sắc độ trong tóc và bóng cằm là lôi thẳng nhiễu màu cảm biến lên, đúng ca tệ
        # nhất của một app chân dung.
        #
        # KHÔNG ĐUỔI TỚI CON SỐ CỦA APPLE, VÀ ĐÂY LÀ LÝ DO. Biên độ mặc định 0,45 cho bội sắc độ
        # ×1,25 ở chỗ kéo mạnh nhất, chứ không phải ×2,3–2,8 như đo được. Ba căn cứ:
        #   · Đo trên 3 ảnh chân dung thật: ở 0,45 thì độ rực C* của DA và của VẢI/PHÔNG sau khi
        #     chỉnh bằng 1,03–1,06 lần ảnh gốc — tức thanh này chỉ đổi TÔNG. Ở 0,85 tỉ lệ đó lên
        #     1,14–1,21 và ảnh cận mặt thấy rõ má ửng đỏ; muốn chạm ×2,8 phải đặt khoảng 4,0, và
        #     ở đó cả khuôn mặt ra màu cam.
        #   · Số của Apple đo trên video HEVC `yuvj420p` — chroma lấy mẫu 4:2:0, nửa độ phân
        #     giải. Chính tài liệu đo đã ghi rõ chỉ tin được trên VÙNG LỚN.
        #   · Không có cách nào tách "phông màu" khỏi "da" bằng sắc độ: da và áo hồng nằm cùng
        #     một góc trên vòng màu, nên mẹo chừa tông da của `saturation` không dùng lại được ở
        #     đây. Đã thử, và nó chừa luôn cái áo — đúng thứ cần giữ màu nhất.
        boost = chroma * np.maximum(-gain, 0.0) * m_pull

        y = np.tensordot(px, _LUMA_BGR, axes=([2], [0])).astype(np.float32)
        lo = px.min(axis=2)
        # `room` chặn kênh ÂM: bung sắc độ là đẩy các kênh ra xa độ sáng, kênh thấp nhất chạm 0
        # trước. Vượt qua đó thì kênh âm bị cắt và MÀU ĐỔI HẲN (tím hoá đỏ) — hỏng theo kiểu
        # trông vẫn "có tác dụng" nên rất khó bắt.
        #
        # Tính trên ảnh VÀO chứ không phải ảnh đã nhân hệ số: cả `y` lẫn `lo` đều nhân cùng một
        # `g`, nên `g` triệt tiêu trong `y/(y−lo)`. Nhờ vậy khỏi phải dựng ảnh trung gian rồi đo
        # lại độ sáng của nó — bớt một tensordot và một mảng 3 kênh cho mỗi lượt.
        room = np.where(y > lo + 1e-7, y / np.maximum(y - lo, 1e-9), np.float32(1e9))
        kk = np.clip(np.minimum(1.0 + boost, room * 0.999), 0.0, None).astype(np.float32)

        # out = g·(Y + (px − Y)·kk). Gộp hệ số tông và hệ số sắc độ vào MỘT lượt nhân cuối.
        yv = y[..., None]
        return np.maximum((yv + (px - yv) * kk[..., None]) * g[..., None], 0.0)

    return core.pmap(band, np.concatenate([bgr, S[..., None], sb[..., None]], axis=2))


# =================================================================================================
# Tương phản cục bộ
# =================================================================================================


def _unsharp(channel: np.ndarray, radius: int, amount: float) -> np.ndarray:
    """Mặt nạ mờ kinh điển: cộng thêm phần chênh giữa ảnh và bản mờ của chính nó."""
    base = cv2.GaussianBlur(channel, (radius, radius), 0)
    return channel + amount * (channel - base)


def _texture_L(L: np.ndarray, a: float, shape: tuple[int, ...], t: EngineTuning) -> np.ndarray:
    """Phần lõi của `texture`, làm thẳng trên kênh L để `apply` gộp chung một vòng Lab."""
    return _unsharp(L, _radius(shape, t.color_texture_radius), a * t.color_texture_strength)


def _clarity_L(L: np.ndarray, a: float, shape: tuple[int, ...], t: EngineTuning) -> np.ndarray:
    """Phần lõi của `clarity`. Xem `clarity` để biết vì sao có mặt nạ trung gian."""
    boosted = _unsharp(L, _radius(shape, t.color_clarity_radius), a * t.color_clarity_strength)
    mid = np.exp(-(((L - 50.0) / t.color_clarity_falloff) ** 2)).astype(np.float32)
    return L + (boosted - L) * mid


def texture(bgr: np.ndarray, amount: float, t: EngineTuning) -> np.ndarray:
    """
    Chi tiết tần số CAO — và CHỈ chi tiết.

    Điểm phân biệt `texture` với `clarity`, theo đúng cách Adobe tách hai thanh này: `texture`
    KHÔNG được làm ảnh tối đi hay rực lên. Nên nó chạy trên riêng kênh L của Lab; a* và b* giữ
    nguyên nên màu không đổi, và bán kính nhỏ nên độ sáng vùng lớn cũng không đổi.
    """
    a = core.bipolar(amount)
    if a == 0.0:
        return bgr

    lab = core.to_lab(core.gamma(bgr))
    lab[..., 0] = _unsharp(lab[..., 0], _radius(bgr.shape, t.color_texture_radius),
                           a * t.color_texture_strength)
    return core.linear(core.from_lab(lab))


def clarity(bgr: np.ndarray, amount: float, t: EngineTuning) -> np.ndarray:
    """
    Tương phản trung tần, tập trung vào vùng trung gian.

    Khác `texture` ở ba điểm, và cả ba đều cố ý: bán kính lớn hơn khoảng mười lần, được phép
    đổi độ sáng, và bị GIỚI HẠN trong vùng trung gian bằng một mặt nạ hình chuông. Không có mặt
    nạ đó thì `clarity` sẽ đào rỗng vùng tối và tạo quầng sáng quanh mọi viền tương phản mạnh —
    đúng cái vẻ "ảnh HDR" mà không ai muốn.
    """
    a = core.bipolar(amount)
    if a == 0.0:
        return bgr

    lab = core.to_lab(core.gamma(bgr))
    L = lab[..., 0]
    boosted = _unsharp(L, _radius(bgr.shape, t.color_clarity_radius), a * t.color_clarity_strength)

    # Chuông quanh trung gian: 1.0 ở L=50, tắt dần về 0 ở hai đầu.
    mid = np.exp(-(((L - 50.0) / t.color_clarity_falloff) ** 2)).astype(np.float32)
    lab[..., 0] = L + (boosted - L) * mid
    return core.linear(core.from_lab(lab))


def dehaze(bgr: np.ndarray, amount: float, t: EngineTuning) -> np.ndarray:
    """
    Cắt mù — dải tần thấp nhất trong ba thanh này.

    Mù khí quyển là một lớp phủ gần như đều, sáng và nhạt màu, đè lên toàn ảnh. Nó lộ ra ở
    "kênh tối": ảnh trong trẻo thì hầu như mọi vùng đều có ít nhất một kênh màu rất thấp, còn
    vùng bị mù thì cả ba kênh đều bị nâng lên. Đo kênh tối ra được độ dày lớp mù, trừ nó đi rồi
    chuẩn hoá lại — đây là mô hình của He, Sun & Tang (2009), cũng là nền của thanh Dehaze.
    """
    a = core.bipolar(amount)
    if a == 0.0:
        return bgr

    r = _radius(bgr.shape, t.color_dehaze_radius)
    dark = cv2.erode(bgr.min(axis=2), np.ones((3, 3), np.uint8))
    # Làm mượt bằng guided filter chứ không Gaussian: bản đồ mù phải bám theo VIỀN vật thể, nếu
    # không thì quanh mỗi mép trời/núi sẽ có một vành sáng.
    veil = core.guided(dark, luminance(bgr), r, 1e-3)
    veil = np.clip(veil * t.color_dehaze_strength, 0.0, 0.9)[..., None]

    if a > 0:
        return np.maximum((bgr - a * veil) / (1.0 - a * veil), 0.0)
    return bgr + (-a) * veil * (1.0 - bgr)


# =================================================================================================
# Độ rực
# =================================================================================================


#: TRƯỜNG PHỤ của `ColorParams` → trường CHỦ (HM-RT-06): trường phụ chỉ có nghĩa khi trường chủ ≠ 0, nên
#: nó KHÔNG mở cổng `_raw_cham` — một công thức mang «Bảo vệ da 50» mà Saturation = 0 vẫn là ảnh chưa
#: chỉnh màu: không chạy đoạn tuyến tính, trùng bit ảnh gốc (mặc định 0 — recipe 7 GIỮ 0, người dùng tự bật;
#: bản nào đặt mặc định khác 0 thì đây là thứ giữ ảnh chưa kéo Saturation khỏi tốn ~100 ms/khung).
#: Test đọc bảng này để dựng nền thử (`test_gpu_khai`, `test_lut_khong_keo_doan`, `test_da_lab`).
TRUONG_PHU = {"saturation_skin_protect": "saturation"}


def _mix_da_lab(t: EngineTuning) -> float:
    """Núm `color_skin_lab_mix` kẹp 0..1 (NaN ⇒ 0 = công thức cũ, cùng lẽ với `core.norm`)."""
    m = float(t.color_skin_lab_mix)
    return float(np.clip(m, 0.0, 1.0)) if np.isfinite(m) else 0.0


def can_da_lab(vibrance_amount: float, saturation_amount: float, skin_protect: float,
               t: EngineTuning) -> bool:
    """
    Lượt này có cần BỘ NHẬN DA THEO Lab (`da_lab.skin_weight_lab`) không — MỘT câu hỏi cho hai người
    hỏi: `saturation` (rẽ nhánh) và `color_gpu.du_dieu_kien` (đường GPU chưa port ⇒ rơi CPU).

    Cần khi: Vibrance ≠ 0 VÀ núm `color_skin_lab_mix` > 0; hoặc Saturation DƯƠNG VÀ «Bảo vệ da» > 0.
    Saturation âm không bảo vệ gì (xem `saturation`) nên không cần.
    """
    v, s = core.bipolar(vibrance_amount), core.bipolar(saturation_amount)
    return (v != 0.0 and _mix_da_lab(t) > 0.0) or (s > 0.0 and core.norm(skin_protect) > 0.0)


def saturation(bgr: np.ndarray, vibrance_amount: float, saturation_amount: float,
               t: EngineTuning, skin_protect: float = 0.0) -> np.ndarray:
    """
    Hai thanh, hai hành vi khác hẳn nhau.

    `saturation` nhân đều mọi pixel. `vibrance` thì nâng mạnh những màu ĐANG NHẠT và gần như
    không đụng vào màu đã rực — nên bầu trời và áo quần lên màu trong khi da người đứng yên.
    Đó là lý do dân chụp chân dung gần như luôn dùng `vibrance` thay cho `saturation`, và là
    lý do hai thanh này không thể gộp làm một.

    Thêm một lớp bảo vệ TÔNG DA riêng: sắc màu vùng cam-đỏ bị giảm tác động, vì đó đúng là dải
    màu của da và đẩy nó lên là ra ngay vẻ "ảnh chỉnh quá tay".

    BỘ NHẬN DA THEO Lab (HM-RT-06, `da_lab.py`) — hai cửa, cả hai MẶC ĐỊNH TẮT (trùng bit bản trước):
      · núm `color_skin_lab_mix` (0..1): da của Vibrance = trộn `(r−b)/r` (0) ↔ trọng số Lab (1).
        Thước cũ nhầm áo đỏ/cam, gỗ, hoa với da; thước Lab hỏi cả độ rực và độ sáng nên váy đỏ rực
        nằm ngoài hộp da và lên màu;
      · `skin_protect` (0..100, trường `ColorParams.saturation_skin_protect`): Saturation DƯƠNG nhân
        da ít hơn — hệ số `1 + s · (1 − k · w)`. Âm thì không: kéo về đen trắng mà da còn màu là hiệu
        ứng tô màu chọn lọc, không phải bảo vệ (RawTherapee `transitred` cũng chỉ bảo vệ khi tăng).
    Không cửa nào mở ⇒ đúng thân cũ, không một phép nào chen vào (`can_da_lab`).
    """
    v, s = core.bipolar(vibrance_amount), core.bipolar(saturation_amount)
    if v == 0.0 and s == 0.0:
        return bgr
    if can_da_lab(vibrance_amount, saturation_amount, skin_protect, t):
        return _saturation_da_lab(bgr, v, s, core.norm(skin_protect) if s > 0.0 else 0.0,
                                  _mix_da_lab(t), t)

    def band(a: np.ndarray) -> np.ndarray:
        # Từng-pixel cả (kể cả `max(axis=2)` — trục KÊNH, không phải trục không gian).
        # Đo 2,67× ở 10 luồng. Hàng kiểm: tests/test_pmap.py.
        lum = luminance(a)[..., None]
        # Độ lệch khỏi xám = thành phần màu. Nhân nó lên chính là nhân độ rực.
        chroma = a - lum
        factor = 1.0 + s

        if v != 0.0:
            # Độ rực hiện tại, 0 (xám) .. 1 (rực tối đa). `max(|chroma|)` theo kênh tính bằng
            # ba mảng MỘT kênh thay vì `np.abs(chroma)` toàn ba kênh (EN-02: bớt một bản sao
            # toàn dải — tracemalloc 19 × 512 MB tại dòng này ở 45 MP); max là max, trùng bit.
            mx = np.abs(chroma[..., 0])
            np.maximum(mx, np.abs(chroma[..., 1]), out=mx)
            np.maximum(mx, np.abs(chroma[..., 2]), out=mx)
            level = np.clip(mx / np.maximum(lum[..., 0], 1e-4), 0.0, 1.0)
            weight = 1.0 - level  # càng nhạt càng được nâng nhiều

            # Bảo vệ tông da. Sắc độ da nằm quanh 20–50° trên vòng màu; đo bằng chính BGR để
            # khỏi phải đổi sang HSV chỉ vì một hệ số.
            b, g, r = a[..., 0], a[..., 1], a[..., 2]
            skin = np.clip((r - b) / np.maximum(r + 1e-4, 1e-4), 0.0, 1.0)
            weight = weight * (1.0 - t.color_skin_protect * skin)

            factor = factor + v * t.color_vibrance_strength * weight[..., None]

        # Tại chỗ trên `chroma` (mảng mới của chính band): `chroma*factor` rồi `+ lum` — phép
        # nhân/cộng float32 cùng thứ tự toán hạng, cộng giao hoán nên trùng bit `lum + c*f`.
        chroma *= factor
        chroma += lum
        return chroma

    return core.pmap(band, bgr)


def _saturation_da_lab(bgr: np.ndarray, v: float, s: float, k: float, mix: float,
                       t: EngineTuning) -> np.ndarray:
    """
    Nhánh CÓ bộ nhận da Lab của `saturation` — chỉ chạy khi `can_da_lab`. Cùng công thức với thân cũ,
    khác đúng hai chỗ: da của Vibrance là `(1 − mix)·(r−b)/r + mix·w`, và Saturation dương nhân
    `1 + s·(1 − k·w)` thay cho `1 + s`.

    `w` tính NGOÀI `pmap` (`to_lab` + hai `cv2.remap` tự chia luồng — ghi chú `POOL` của core) trên ảnh
    ĐANG Ở bước này (tuyến tính → gamma → Lab): da được nhận theo màu sau WB/phơi sáng/tông, đúng màu
    người dùng đang nhìn, không theo ảnh gốc.
    """
    w_da = da_lab.skin_weight_lab(core.to_lab(core.gamma(bgr)))

    def band(a: np.ndarray, w: np.ndarray) -> np.ndarray:
        lum = luminance(a)[..., None]
        chroma = a - lum
        factor = (1.0 + s * (1.0 - k * w))[..., None] if k > 0.0 else 1.0 + s

        if v != 0.0:
            mx = np.abs(chroma[..., 0])
            np.maximum(mx, np.abs(chroma[..., 1]), out=mx)
            np.maximum(mx, np.abs(chroma[..., 2]), out=mx)
            level = np.clip(mx / np.maximum(lum[..., 0], 1e-4), 0.0, 1.0)
            weight = 1.0 - level
            if mix < 1.0:
                b, r = a[..., 0], a[..., 2]
                skin = np.clip((r - b) / np.maximum(r + 1e-4, 1e-4), 0.0, 1.0)
                if mix > 0.0:
                    skin = skin + mix * (w - skin)
            else:
                skin = w
            weight = weight * (1.0 - t.color_skin_protect * skin)
            factor = factor + v * t.color_vibrance_strength * weight[..., None]

        chroma *= factor
        chroma += lum
        return chroma

    return core.pmap(band, bgr, w_da)


# =================================================================================================
# Memo ĐOẠN TUYẾN TÍNH — cứu nhóm Camera Raw, nhóm duy nhất PortraitCache cứu 0 ms
# =================================================================================================
#
# WHY IT EXISTS. The colour sliders sit at the START of the chain, so every drag frame recomputes
# from scratch — PortraitCache is keyed by params, and changing a colour slider is a miss. Measured
# on demo_train_1 @1600 with a heavy preset: the linear segment (linear → white_balance → … →
# gamma) takes ~130 ms of a 155 ms frame, of which 35.3 ms are 6 colour-space conversions (linear
# ×2 10.71 · gamma ×2 10.13 · to_lab 7.66 · from_lab 6.84). Dragging a slider AFTER that segment
# (HSL, Curve, Selective, Grading, LUT) recomputes all 130 ms on the same input with the same
# parameters — that is what gets reused.
#
# HAI TẦNG, cùng khoá theo NỘI DUNG nguồn:
#   · tầng 1: `linear(nguồn)` — dùng lại cho MỌI khung kéo thanh Camera Raw (đầu vào của phép
#     đổi đắt nhất không đổi giữa các khung, chỉ tham số phía sau đổi);
#   · tầng 2: đầu ra CẢ ĐOẠN — dùng lại cho khung kéo các nhóm đứng sau đoạn tuyến tính.
#
# VÌ SAO SO TỪNG BYTE CHỨ KHÔNG `id()`. `pipeline._portrait` gọi `to_float(bgr)` MỖI khung —
# `astype` cấp mảng mới, nên `id()` đổi từng khung dù nội dung y nguyên. Đo @1600: so từng byte
# 1,23 ms, bản sao 20,4 MB 0,42 ms — đều rẻ so với 3,8 ms của riêng `linear` và ~130 ms của cả
# đoạn. So BẰNG TUYỆT ĐỐI là điều kiện trùng bit: byte khác một li là bỏ memo, tính lại đủ.
#
# BA CHỐT AN TOÀN, mỗi cái chặn một cách hỏng có thật:
#   · Mọi mảng memo giữ là BẢN SAO RIÊNG đã khoá chỉ-đọc; đầu ra trả cho chuỗi luôn là mảng GHI
#     ĐƯỢC mới — vì các stage sau `color` trong pipeline chưa từng được kiểm với mảng chỉ-đọc,
#     và một cú ghi-tại-chỗ lên mảng memo dùng chung sẽ hỏng IM LẶNG ở khung sau.
#   · Trần 96 MB: ảnh xem trước 1600 (20,4 MB) và 900 lọt; ảnh xuất 45 MP (537 MB) KHÔNG —
#     memo giữ 3 mảng, ở khổ xuất là +1,6 GB RAM cho một đường chỉ chạy một lần.
#   · Khoá tham số lấy TỰ ĐỘNG từ `dataclasses.fields` của cả ColorParams (trừ `lut_path`/
#     `lut_amount` — LUT đứng SAU đoạn, đổi nó không được phép làm trượt memo), CalibrationParams
#     lẫn EngineTuning: ai thêm trường mới là trường đó tự vào khoá — hướng sai duy nhất còn lại
#     là TRƯỢT THỪA (chậm một khung), không bao giờ là trúng nhầm (sai ảnh).
_MEMO_CAP_BYTES = 96 * 1024 * 1024

#: TẮT MEMO ĐỂ ĐO ĐỐI CHỨNG: `RETOUCH_NO_COLOR_MEMO=1` — cùng khuôn với `RETOUCH_NO_PORTRAIT_CACHE`
#: và `RETOUCH_NO_GEOM_CACHE`. Mọi con số «nhanh hơn bao nhiêu» phải là hai lần chạy cùng một mã,
#: khác đúng biến này; và khi nghi memo ôi thì đây là đường loại trừ đầu tiên, không phải sửa mã.
_MEMO_OFF = os.environ.get("RETOUCH_NO_COLOR_MEMO") == "1"

#: `lut_stage` (HM-RT-31) cùng họ: nó chỉ nói LUT đứng ở đâu — không đọc gì của đoạn tuyến tính.
_LUT_FIELDS = ("lut_path", "lut_amount", "lut_stage")

#: Lời khai của lượt `_doan_qua_memo` gần nhất — đường GPU Đích 2 (đoạn Camera Raw trên MLX,
#: thân + số đo 06/08 tóm ở đầu `color_gpu.py`). Cùng hợp đồng với
#: `reshape.GPU_LAST`: chỉ ghi, không ai đọc trong đường tính toán — để test và khối `gpu`
#: của `GET /health` nói được đường nào vừa chạy (mặt cắt có thật từ 24/08).
#:   used=True            → đoạn VỪA TÍNH trên GPU (không phải trúng memo)
#:   used=False, reason:  "cong-dong"  = cờ/cổng chung đóng (mặc định — không cờ là không gì đổi)
#:                        "dk:<lý do>" = điều kiện riêng Đích 2 chặn (dehaze≠0 / calibration /
#:                                       ảnh quá nhỏ — chỗ không port thì KHÔNG nối)
#:                        "memo-trung" = lượt này không tính gì, trả bản memo
#:                        "loi:<tên>"  = GPU nổ giữa chừng, đã rơi CPU lặng lẽ
GPU_LAST: dict = {"used": False, "reason": "chua-chay"}


class _DoanMemo:
    """MỘT ô memo. `src` đổi là hai tầng dưới trống theo.

    TỪ 10/08/2026 (UNIFY PHA 3) lớp này KHÔNG còn là biến toàn cục duy nhất: mỗi `Session`
    tự giữ một ô (`pipeline.OMemoPhien`), ô module bên dưới chỉ còn là Ô DỰ BỊ cho đường
    XUẤT/tile và mọi người gọi trần (test, bench). Xem `tao_memo`.
    """

    __slots__ = ("lock", "src", "lin", "key", "out", "vua")

    def __init__(self) -> None:
        self.lock = threading.Lock()
        self.src: np.ndarray | None = None    # bản sao nguồn, chỉ-đọc
        self.lin: np.ndarray | None = None    # linear(src), chỉ-đọc
        self.key: tuple | None = None         # tham số của đoạn ứng với `out`
        self.out: np.ndarray | None = None    # đầu ra cả đoạn, chỉ-đọc
        #: Tham chiếu YẾU tới nguồn vừa được xác nhận trùng TỪNG BYTE `src` (so, hoặc chính nó vừa được chép) —
        #: `pipeline._portrait` hỏi nó để neo «trước màu» trỏ vào `src` thay vì giữ thêm một khung (làn Y, 25/09).
        #: Yếu: không níu RAM, và chết theo nguồn nên không bao giờ «trùng» nhầm một mảng khác cùng `id`.
        self.vua: "weakref.ref | None" = None

    def clear(self) -> None:
        """Nhả cả ba mảng. `pipeline` gọi khi phiên mất quyền giữ ô hoặc bị đuổi."""
        with self.lock:
            self.src = self.lin = self.key = self.out = self.vua = None


#: Ô DỰ BỊ TOÀN-TIẾN-TRÌNH — chỗ ở cũ (trước PHA 3 đây là ô DUY NHẤT). Nay chỉ phục vụ
#: người gọi KHÔNG có phiên: `_render_full` (xuất file + ô soi 1:1), `compare_quality`,
#: bench, test. Giữ nguyên chỗ này chứ không ép mọi người gọi phải cầm ô là có chủ ý — đổi
#: đường xuất là đổi rủi ro bit/tốc độ ở đúng chỗ không được phép đổi.
#: Hệ quả phải biết: preview KHÔNG còn hâm ô này hộ đường xuất, nên với ảnh
#: nguồn ≤ khổ preview (hai đường cùng khổ, cùng byte) lượt xuất mất một cú TRÚNG mà trước
#: đây nó vô tình được hưởng — bit không đổi, chỉ tốn lại đoạn tuyến tính đúng một lần.
_MEMO = _DoanMemo()


def tao_memo() -> _DoanMemo:
    """Ô memo RIÊNG cho một phiên (UNIFY PHA 3 — `pipeline.OMemoPhien` gọi).

    VÌ SAO PHẢI RỜI KHỎI TOÀN-TIẾN-TRÌNH: ô K=1 dùng chung nghĩa là liếc ảnh B rồi quay lại
    ảnh A là ô của A đã bị B chiếm — đo: 0,8–1,0 s/khung thành 5,4–7,3 s/khung.
    Mỗi phiên một ô thì mỗi ảnh × mỗi tầng giữ phần của mình; trần RAM do `pipeline` canh
    bằng đúng hạn mức «2 phiên chủ» của `GeomCache`/`PortraitCache`, không phải bằng may rủi.
    """
    return _DoanMemo()


def _khoa_doc(a: np.ndarray) -> np.ndarray:
    a.setflags(write=False)
    return a


def _nguon_trung(m: _DoanMemo, bgr: np.ndarray) -> bool:
    """So nguồn với bản memo giữ, TỪNG BYTE. Gọi khi đang cầm `m.lock`."""
    s = m.src
    return (s is not None and s.shape == bgr.shape and s.dtype == bgr.dtype
            and bool((s.view(np.uint8) == bgr.view(np.uint8)).all()))


def _doan_key(p: ColorParams, calibration: CalibrationParams | None,
              t: EngineTuning) -> tuple:
    """Chụp đúng các tham số mà đoạn tuyến tính ĐỌC. So `==` với khoá cũ, không cần hash."""
    return (
        tuple(getattr(p, f.name) for f in dataclasses.fields(p) if f.name not in _LUT_FIELDS),
        None if calibration is None else dataclasses.astuple(calibration),
        dataclasses.astuple(t),
    )


def _tong_toan_cuc(out: np.ndarray, p: ColorParams, t: EngineTuning,
                   calibration: CalibrationParams | None, cal_on: bool) -> np.ndarray:
    """
    Nửa đầu đoạn tuyến tính — cân bằng trắng → calibration → phơi sáng → S/H → trắng/đen → tương phản.

    Tách khỏi `_doan_camera_raw` (HM-RT-07) để bản đồ dải tông (`tong_cuc_bo.ban_do_overlay`) đọc ĐÚNG ảnh
    mà bước tông cục bộ đọc, không chép thứ tự sáu bước sang chỗ thứ hai. Nguyên văn thân cũ: trùng bit.
    """
    out = white_balance(out, p.temperature, p.tint)

    # CALIBRATION NGAY SAU CÂN BẰNG TRẮNG, TRƯỚC PHƠI SÁNG. Nó đổi định nghĩa của ba màu
    # gốc, nên mọi bước sau — kể cả mặt nạ tông da của `saturation` và tám dải của HSL —
    # phải đọc màu qua định nghĩa MỚI. Đặt nó muộn hơn là biến nó thành một bộ lọc màu tầm
    # thường và mất đúng cái làm nên tác dụng của nó.
    if cal_on:
        out = grading.calibrate(out, calibration)

    out = exposure(out, p.exposure)
    out = highlights_shadows(out, p.highlights, p.shadows, t)
    out = whites_blacks(out, p.whites, p.blacks, t)
    return contrast(out, p.contrast, t)


def _doan_camera_raw(out: np.ndarray, p: ColorParams, t: EngineTuning,
                     calibration: CalibrationParams | None, cal_on: bool) -> np.ndarray:
    """
    Đoạn tuyến tính của chuỗi, NGUYÊN VĂN từ thân `apply` cũ — nhận ảnh ĐÃ qua `core.linear`,
    trả ảnh đã về gamma. Không đổi một phép nào: đây là điều kiện trùng bit của memo bên trên,
    và là lý do hàm này không tự gọi `core.linear` (tầng 1 của memo cấp sẵn).
    """
    out = _tong_toan_cuc(out, p, t, calibration, cal_on)

    # TÔNG CỤC BỘ (HM-RT-07) — SAU `contrast`, TRƯỚC Brilliance: mặt nạ đọc độ sáng NỀN, và nền ấy phải
    # là của ảnh đã qua chuỗi tông toàn cục (cùng lý lẽ đặt Brilliance ngay dưới). Bảy thanh = 0 ⇒ bỏ qua.
    from . import tong_cuc_bo
    if tong_cuc_bo.touched(p):
        out = tong_cuc_bo.apply(out, p, t)

    # BRILLIANCE ĐỨNG SAU CONTRAST, TRƯỚC DEHAZE/CLARITY/TEXTURE. Hai lý do, cả hai là hệ quả
    # đo được chứ không phải sở thích xếp chỗ.
    #
    # SAU `contrast`: Brilliance là một phép ÁNH XẠ TÔNG CỤC BỘ, và mặt nạ của nó đọc độ sáng
    # để biết đâu là "vùng sáng cần kéo". Vùng sáng đó phải là vùng sáng SAU khi chuỗi tông
    # toàn cục đã chốt. Đặt nó trước `contrast` thì chữ S của `contrast` đi banh lại đúng dải
    # mà Brilliance vừa bóp vào, và người dùng thấy kéo Contrast là Brilliance tự mất tác
    # dụng — đúng loại "hai thanh đánh nhau" mà docstring đầu file đã dặn.
    #
    # TRƯỚC ba thanh local contrast: Clarity/Texture/Dehaze làm việc trên phần DƯ tần cao, mà
    # Brilliance cố ý không đụng tới phần dư đó. Chạy chúng trước thì Brilliance sẽ đi nén lại
    # đúng lượng chi tiết vừa được thêm; chạy sau thì chi tiết nằm trên bản tông cuối cùng,
    # đúng thứ tự thô→mịn của cả file.
    out = brilliance(out, p.brilliance, t)

    # Ba thanh local contrast cần ảnh đã kẹp biên: chúng chuyển qua Lab, mà Lab không định
    # nghĩa cho giá trị âm hay vượt 1.
    out = np.clip(out, 0.0, 1.0)
    out = dehaze(out, p.dehaze, t)  # tần thấp nhất, làm trên RGB tuyến tính

    # Clarity và Texture đều chỉ đụng vào kênh L. Gọi hai hàm rời nhau thì mỗi hàm tự chuyển
    # linear→gamma→Lab rồi ngược lại — bốn lần đổi không gian màu, mà riêng chúng đã tốn hơn
    # 100ms ở 1600px. Ở đây đổi MỘT lần và chỉnh cả hai trên cùng một mảng L.
    if p.clarity or p.texture:
        lab = core.to_lab(core.gamma(out))
        L = lab[..., 0]
        if p.clarity:
            L = _clarity_L(L, core.bipolar(p.clarity), out.shape, t)
        if p.texture:
            L = _texture_L(L, core.bipolar(p.texture), out.shape, t)
        lab[..., 0] = L
        out = core.linear(core.from_lab(lab))

    out = saturation(out, p.vibrance, p.saturation, t, p.saturation_skin_protect)
    return np.clip(core.gamma(np.clip(out, 0.0, 1.0)), 0.0, 1.0)


def _doan_tinh(lin: np.ndarray, p: ColorParams, t: EngineTuning,
               calibration: CalibrationParams | None, cal_on: bool,
               gpu_act: bool, ly_do_cpu: str) -> "tuple[np.ndarray, bool]":
    """
    Tính đoạn — GPU nếu `gpu_act`, hỏng thì rơi CPU LẶNG LẼ. Trả `(out, gpu_đã_dùng_thật)`.

    KHÔNG NÉM: chuỗi màu không được phép chết vì một đường tăng tốc tuỳ chọn — GPU nổ thì
    khung này tính lại trên CPU, chậm hơn ~90 ms và không ai mất gì ngoài 90 ms đó (cùng
    khế ước với nhánh `except` của `reshape.mls_rigid`).
    """
    if gpu_act:
        from . import color_gpu, reshape
        try:
            out = color_gpu.doan_camera_raw(reshape._mlx_core(), lin, p, t)
            GPU_LAST.clear()
            GPU_LAST.update(used=True, reason="")
            return out, True
        except Exception as exc:
            GPU_LAST.clear()
            GPU_LAST.update(used=False, reason=f"loi:{type(exc).__name__}")
            return _doan_camera_raw(lin, p, t, calibration, cal_on), False
    GPU_LAST.clear()
    GPU_LAST.update(used=False, reason=ly_do_cpu)
    return _doan_camera_raw(lin, p, t, calibration, cal_on), False


def _doan_qua_memo(bgr: np.ndarray, p: ColorParams, t: EngineTuning,
                   calibration: CalibrationParams | None, cal_on: bool,
                   *, gpu: bool = False, moi_duong: bool = False,
                   memo: "_DoanMemo | None" = None,
                   tier: tuple | None = None) -> np.ndarray:
    """
    Đoạn tuyến tính đi qua memo. Luôn trả mảng GHI ĐƯỢC không bí danh với memo.

    `memo` = ô của PHIÊN gọi (UNIFY PHA 3). None ⇒ ô dự bị toàn-tiến-trình `_MEMO` — đúng
    hành vi trước PHA 3, và là đường của xuất/tile/test.

    `tier` = nhãn TẦNG của người gọi (`("preview", cạnh_dài, nháp?)` — xem
    `pipeline.OMemoPhien`). Nó nằm TRONG khoá chứ không chỉ trong danh tính ô: ô theo phiên
    thì mỗi phiên đã là một tầng, nhưng ô DỰ BỊ thì nhiều tầng dùng chung, và một khoá không
    mang tầng là cửa cho cùng bộ params ở hai khổ khác nhau trúng nhau khi byte nguồn tình cờ
    trùng. Chi phí: một phần tử tuple trong phép so `==`.

    Đường trượt trần (ảnh xuất 45 MP, mảng không liền khối) đi thẳng vào `_doan_camera_raw`
    với đúng lời gọi `core.linear` cũ — không so byte, không giữ gì, không tốn gì.

    `gpu=True` là lời khai «TÔI ĐANG Ở ĐƯỜNG XEM TRƯỚC» — Đích 2 của đường GPU (thân
    MLX và số đo tóm ở đầu `color_gpu.py`). Nó chỉ MỞ cổng ④; ba cổng
    còn lại nằm trong `reshape.gpu_dang_dung` (cờ `RETOUCH_GPU` tắt mặc định · `mlx` nạp
    được · darwin+arm64) + điều kiện riêng `color_gpu.du_dieu_kien` (dehaze≠0 / calibration
    → CPU). Cờ tắt thì `gpu_dang_dung` trả False trước khi import mlx — không máy nào phải
    trả tiền cho đường này khi không dùng, và ảnh trùng bit như hôm nay.
    """
    # ── CỔNG GPU ĐÍCH 2 — hỏi đúng bộ cổng của reshape, KHÔNG dựng bộ thứ hai ────────────────
    #
    # HAI CỬA, MỘT THÂN (23/08/2026):
    #   · cửa cũ `gpu=True`  → cờ `RETOUCH_GPU`, CHỈ đường xem trước (cổng ④). Giữ nguyên.
    #   · cửa mới `moi_duong=True` → cờ `RETOUCH_GPU_MAU` (mặc định TẮT), mở cho CẢ preview
    #     nét LẪN export. Người gọi khai `moi_duong` nghĩa là «khung này không phải khung
    #     nháp»; mở cả hai đường CÙNG LÚC là điều kiện để không đẻ ra «duyệt một đằng nhận
    #     một nẻo» — xem khối chú thích `reshape.gpu_mau_dang_dung`.
    # Hai cửa cùng dẫn tới đúng một thân và cùng một `gpu_act`, nên nhãn memo (dưới) không
    # cần biết cửa nào đã mở: cái nó phải phân biệt là ĐÃ TÍNH TRÊN GPU HAY CHƯA.
    gpu_act, ly_do = False, "cong-dong"
    if gpu or moi_duong:
        from . import reshape
        if (gpu and reshape.gpu_dang_dung(True)) or (moi_duong and reshape.gpu_mau_dang_dung()):
            from . import color_gpu
            dk = color_gpu.du_dieu_kien(p, t, cal_on, bgr.shape)
            if dk:
                ly_do = f"dk:{dk}"
            else:
                gpu_act = True

    if _MEMO_OFF or bgr.nbytes > _MEMO_CAP_BYTES or not bgr.flags.c_contiguous:
        out, _ = _doan_tinh(core.linear(bgr), p, t, calibration, cal_on, gpu_act, ly_do)
        return out

    # NHÃN GPU NẰM TRONG KHOÁ MEMO — cùng cái bẫy mà `reshape.gpu_dang_dung` đã tả: ảnh nguồn
    # nhỏ hơn 1600 px thì khổ xem trước BẰNG khổ xuất, và một `out` tính trên GPU cho lượt xem
    # trước sẽ được lượt xuất (CPU) nhặt lại nguyên xi nếu khoá không phân biệt. Nhét nhãn vào
    # khoá thì bất biến thành: mục mang nhãn False luôn là mục tính trên CPU — lượt xuất chỉ
    # trúng mục CPU, sha256 ảnh xuất trùng cờ-tắt. Hàng kiểm: tests/test_gpu_camera_raw.py.
    m = memo if memo is not None else _MEMO
    # THỨ TỰ TRONG KHOÁ: `tier` chèn TRƯỚC nhãn GPU, không phải sau. Nhãn GPU phải ở lại
    # VỊ TRÍ CUỐI vì `tests/test_gpu_camera_raw.py` đọc `_MEMO.key[-1]` để chứng minh «mục
    # nhãn False luôn là mục CPU» — đổi chỗ là một bất biến có test bị hỏng lặng.
    key = _doan_key(p, calibration, t) + (tier, gpu_act)
    with m.lock:
        if _nguon_trung(m, bgr):
            m.vua = weakref.ref(bgr)
            if key == m.key and m.out is not None:
                # TRÚNG CẢ ĐOẠN. Bản sao 0,42 ms đổi lấy ~130 ms tính lại (preset nặng @1600).
                GPU_LAST.clear()
                GPU_LAST.update(used=False, reason="memo-trung")
                return m.out.copy()
            lin0 = m.lin
        else:
            # Nguồn ĐỔI (ảnh khác / phiên khác / heal vừa chạy): thay cả ô, hai tầng trống theo.
            m.src = _khoa_doc(bgr.copy())
            m.lin = m.key = m.out = None
            m.vua = weakref.ref(bgr)
            lin0 = None
        src_snap = m.src

    # Tính NGOÀI khoá — đoạn này 18–130 ms, cầm khoá suốt là hai phiên render bóp cổ nhau.
    #
    # KHOÁ `lin` CHỈ-ĐỌC *TRƯỚC* KHI ĐOẠN CHẠY TRÊN NÓ, kể cả ở khung đầu. Bản đầu chỉ khoá lúc
    # cất vào memo — tức khung đầu chạy đoạn trên mảng GHI ĐƯỢC rồi giữ chính mảng đó: bất biến
    # «không hàm nào trong đoạn ghi-tại-chỗ lên đầu vào» khi ấy chỉ được tôn trọng bằng QUY ƯỚC,
    # ai sau này thêm một phép in-place là memo tầng 1 ôi im lặng (phản biện độc lập 06/08 chỉ
    # ra). Khoá trước thì cú ghi lậu ném ValueError NGAY Ở KHUNG ĐẦU — cùng kiểu hỏng ồn ào ở
    # mọi khung, không có ca «đúng lần đầu, sai từ lần hai». An toàn vì đoạn không bao giờ trả
    # chính mảng vào: `np.clip` vô điều kiện giữa đoạn luôn cấp mảng mới.
    lin = lin0 if lin0 is not None else _khoa_doc(core.linear(bgr))
    out, gpu_da_dung = _doan_tinh(lin, p, t, calibration, cal_on, gpu_act, ly_do)
    if gpu_da_dung != gpu_act:
        # GPU nổ giữa chừng → `out` là hàng CPU. Khoá phải tả ĐÚNG mảng đang giữ, không phải
        # dự định ban đầu — thiếu dòng này thì một `out` CPU đội nhãn GPU nằm chờ trong memo.
        key = _doan_key(p, calibration, t) + (tier, gpu_da_dung)

    with m.lock:
        # Chỉ ghi nếu nguồn CHƯA bị luồng khác thay trong lúc mình tính — so bằng danh tính là
        # đủ vì mỗi lần thay nguồn đều cấp một mảng bản sao mới.
        if m.src is src_snap:
            if m.lin is None:
                m.lin = _khoa_doc(lin)
            m.key = key
            # Bản sao chứ không giữ thẳng `out`: `out` đi tiếp vào phần gamma của chuỗi và trả
            # về pipeline dưới dạng ghi được — giữ thẳng là memo bị ghi đè im lặng từ ngoài.
            m.out = _khoa_doc(out.copy())
    return out


# =================================================================================================
# Chuỗi
# =================================================================================================


def apply(bgr: np.ndarray, p: ColorParams, t: EngineTuning | None = None, *,
          levels: LevelsParams | None = None, curve: CurveParams | None = None,
          hsl: HSLParams | None = None,
          selective: SelectiveColorParams | None = None,
          grade: ColorGradingParams | None = None,
          calibration: CalibrationParams | None = None,
          gpu: bool = False, moi_duong: bool = False,
          memo: "_DoanMemo | None" = None,
          tier: tuple | None = None) -> np.ndarray:
    """
    Chạy toàn bộ chuỗi màu trên ảnh float32 BGR 0..1 ở không gian sRGB gamma.

    `memo`/`tier` (UNIFY PHA 3): ô memo của PHIÊN gọi + nhãn tầng — xem `_doan_qua_memo`.
    Bỏ trống là dùng ô dự bị toàn-tiến-trình, tức đúng hành vi cũ từng bit; chỉ
    `pipeline._portrait` (đường preview, có `Session`) truyền.

    Trả về ảnh cùng dạng. Không cần khuôn mặt, không cần mask — đây là bước TOÀN CỤC, và nó
    phải chạy được cả trên ảnh không có người.

    `gpu=True` = «đang ở đường XEM TRƯỚC» — mở cổng ④ cho đường MLX của đoạn Camera Raw
    (xem `_doan_qua_memo`). Mặc định `False` để mọi người gọi chưa biết chuyện này — kể cả
    `bench/` và các test cũ — ở nguyên trên CPU; chỗ duy nhất truyền `True` là
    `pipeline._portrait` khi `quality == "fast"`, cùng khuôn với `reshape.warp`.

    `moi_duong=True` = «khung này KHÔNG phải khung nháp» (preview nét HOẶC export). Nó mở
    cửa thứ hai của Đích 2, sau cờ `RETOUCH_GPU_MAU` — MẶC ĐỊNH TẮT, lý do đầy đủ ở khối
    chú thích `reshape.gpu_mau_dang_dung`. Cờ tắt thì tham số này không đổi một bit nào.

    Bốn nhóm sau (`levels`, `curve`, `hsl`, `selective`) là tuỳ chọn và nằm trong `tonecurve`.
    Chúng ĐỘC LẬP với chuỗi Camera Raw ở trên, và cái `if` bao quanh chuỗi đó là cố ý: kéo một
    điểm trên đường cong khi mọi thanh Camera Raw còn ở 0 thì chuỗi tuyến tính KHÔNG chạy, chỉ
    tốn một lần tra bảng. Đo ở 1600px: ~30 ms thay vì ~170 ms của chuỗi tuyến tính. Và đó đúng là
    cách người ta dùng đường cong — kéo đi kéo lại hàng chục lần liên tiếp trước khi đụng tới
    thanh nào khác.
    """
    t = t or DEFAULT
    out = bgr
    cal_on = grading.calibration_touched(calibration)

    # `cal_on` cũng mở chuỗi tuyến tính, dù mọi thanh Camera Raw còn ở 0: Calibration là một
    # phép nhân ma trận trên ÁNH SÁNG và chỉ đúng ở tuyến tính. Chạy nó trên dữ liệu gamma cho
    # ra màu khác hẳn — sai theo kiểu trông vẫn "có tác dụng" nên rất khó bắt.
    #
    # Toàn bộ đoạn tuyến tính (linear → white_balance → … → gamma) nằm trong `_doan_camera_raw`
    # và đi qua memo hai tầng — xem khối chú thích «Memo ĐOẠN TUYẾN TÍNH» ở trên. Kéo một thanh
    # ĐỨNG SAU đoạn này (HSL/Curve/Selective/Grading/LUT) thì đoạn không tính lại nữa. Đo
    # 06/08, demo_train_1, preset nặng §4, p50/17 khung: kéo HSL @1600 175,5 → 49,0 ms (3,6×),
    # kéo Curve 194,7 → 68,8 ms (2,8×); @900 lần lượt 2,7× và 2,9×. Phản biện độc lập đo lại
    # bằng preset nhẹ cho cùng bậc: HSL @1600 3,3× · @900 2,9×; lặp nguyên params @1600 9,3×.
    # Kéo chính thanh Camera Raw thì GẦN NHƯ KHÔNG lãi — phản biện đo 1,03× @1600 / 1,12× @900
    # (bản khai đầu ghi «1,3–1,4×» KHÔNG tái lập được, đã sửa lời): phần sau tầng `linear` phụ
    # thuộc tham số đang kéo, không có gì hợp lệ để tái dùng.
    # Trùng bit: 13 bộ × 3 khung (người dựng) + 12 bộ × 2 cỡ × 2 lượt (phản biện độc lập, so
    # với HEAD qua worktree) — max|Δ| = 0.0 tuyệt đối toàn bộ.
    #
    # CỔNG LÀ `_raw_cham` CHỨ KHÔNG PHẢI `touched` (E4 27/08): `touched()` gánh thêm
    # `lut_path` (bản sửa 29/07) để PIPELINE khỏi bỏ qua cả bước màu khi preset chỉ nạp LUT —
    # vai trò đó giữ nguyên ở cổng ngoài. Nhưng ở ĐÂY, trong lòng `apply`, dùng lại nó nghĩa
    # là: preset CHỈ có LUT (mọi thanh Camera Raw = 0, không Calibration) vẫn bắt ảnh đi trọn
    # vòng linear→gamma — hai lần `cv2.pow` + ba lần clip trên toàn khung, ~0,66 s ở ảnh xuất
    # 60,2 MP (đo E4 trên chính ảnh Đại ca) — chỉ để mọi bước giữa vòng ấy no-op và trả lại
    # chính ảnh vào. Vòng pow đi-về không phải phép đồng nhất từng bit (lệch 1–2 ULP
    # float32), nên BỎ vòng là ảnh đổi ở mức đó — ĐO 27/08 (fixture mat_demo + fuji_160c
    # 29%): max|Δ| f32 = 2,4e-7 ≈ 0,00006/255; sau lượng tử hoá u8 chỉ những pixel rơi ĐÚNG
    # ranh làm tròn mới lật 1 nấc: 11/2 286 591 pixel (0,0005 %), |Δ|u8 tối đa = 1 — nằm
    # trong khuôn «≤1/255 có phân bố + lý do» của mọi lát E (test_lut_khong_keo_doan.py canh
    # cả ba số bằng chính đường `color.apply` cũ dựng lại tại chỗ). Kéo bất kỳ thanh Camera
    # Raw nào ≠ 0 hoặc bật Calibration thì `_raw_cham`/`cal_on` mở cổng và đường cũ giữ
    # nguyên TỪNG BIT.
    if _raw_cham(p) or cal_on:
        out = _doan_qua_memo(bgr, p, t, calibration, cal_on, gpu=gpu,
                             moi_duong=moi_duong, memo=memo, tier=tier)

    # ── LEVELS · CURVES · HSL · SELECTIVE COLOR ──────────────────────────────────────────────
    #
    # Bốn bước này chạy SAU `core.gamma()`, tức trên dữ liệu ĐÃ MÃ HOÁ, và đó là điều kiện để
    # chúng có nghĩa. Cả chuỗi Camera Raw ở trên mô tả ÁNH SÁNG nên phải ở tuyến tính; bốn bước
    # này mô tả thứ NGƯỜI DÙNG NHÌN THẤY — "điểm đen ở mức 20" là mức 20 trên biểu đồ đang hiện
    # trên màn hình, "điểm điều khiển ở (0.25, 0.35)" là đúng chỗ đó trong ô vuông đường cong.
    # Chạy Levels ở tuyến tính thì `gamma = 1.0` không còn là phép đồng nhất và mọi con số nhập
    # từ Photoshop cho ra một ảnh khác.
    #
    # TÔNG TRƯỚC, MÀU SAU — cùng một lập luận đã dựng nên thứ tự của chuỗi Camera Raw ở đầu file.
    # Levels và Curves quyết định độ sáng cuối cùng của từng pixel; HSL và Selective Color chọn
    # pixel theo MÀU của nó (sắc độ, hoặc dải mực chiếm ưu thế). Đảo lại thì đường cong sẽ đi
    # dịch chuyển đúng những pixel mà hai bước màu vừa chọn xong, nên `whites` của Selective
    # Color trỏ vào một tập pixel khác với tập người dùng nhìn thấy — và họ chỉ phát hiện ra khi
    # kéo thanh Curves rồi thấy phần chỉnh màu tự đổi theo.
    #
    # HSL TRƯỚC SELECTIVE COLOR. HSL XOAY SẮC ĐỘ, nên một pixel cam có thể trôi từ dải `reds`
    # sang dải `yellows`. Selective Color phải nhìn sắc độ CUỐI CÙNG, nếu không người dùng chỉnh
    # `reds` lại thấy nó ăn vào những pixel giờ đã hiện ra màu vàng.
    #
    # Levels và Curves gộp chung MỘT bảng tra 65536 nấc và tra một lần, vì cả hai đều là hàm vô
    # hướng theo từng kênh. Đo ở 1600px: 28 ms cho cả hai, so với 53 ms nếu chạy rời nhau
    # (25 + 27) và 325–370 ms nếu đánh giá spline trên từng pixel. Xem `tonecurve.build_lut`.
    out = tonecurve.apply_tone(out, levels, curve)
    out = tonecurve.hsl(out, hsl)
    out = tonecurve.selective_color(out, selective)

    # ── COLOR GRADING · LUT ──────────────────────────────────────────────────────────────────
    # Bốn bánh xe đứng SAU cả Levels/Curve/HSL/Selective vì mặt nạ ba vùng tông của chúng đọc độ
    # sáng để biết đâu là "vùng tối" — và vùng tối phải là vùng tối của ảnh NGƯỜI DÙNG ĐANG NHÌN.
    # Chạy trước thì kéo một điểm trên đường cong là cả bốn bánh xe tự đổi tác dụng.
    #
    # LUT đứng cuối cùng, sau tất cả: file `.cube` mô tả một phép ánh xạ màu ĐÃ HOÀN CHỈNH,
    # thường dựng từ một ảnh đã grading xong. Chèn thêm bước chỉnh nào sau nó là phá đúng cái
    # nó mô tả.
    if grading.grading_touched(grade):
        out = np.clip(grading.color_grade(out, grade), 0.0, 1.0)
    # «Áp look cuối chuỗi» (HM-RT-31): LUT KHÔNG áp ở đây mà ở bước hoàn thiện muộn của pipeline
    # (`pipeline._hoan_thien_muon`) — sau son, nhuộm tóc, phông. Cùng một hàm `ap_look`, hai chỗ gọi.
    if giai_doan_look(p) == "cuoi":
        return out
    return ap_look(out, p)


#: Hai giai đoạn áp look (HM-RT-31) — thứ tự là thứ tự app vẽ công tắc; phần tử đầu là mặc định.
GIAI_DOAN_LOOK = ("mau", "cuoi")


def giai_doan_look(p: ColorParams) -> str:
    """`lut_stage` đã chuẩn hoá: "cuoi" chỉ khi ghi đúng thế; thiếu / lạ ⇒ "mau" (hành vi mọi bản trước)."""
    return "cuoi" if getattr(p, "lut_stage", "mau") == "cuoi" else "mau"


def look_cuoi(p: ColorParams) -> bool:
    """Công thức có LUT phải áp ở bước hoàn thiện muộn không — câu hỏi DUY NHẤT, `color.apply`,
    `touched` và `pipeline` cùng hỏi."""
    return bool(p.lut_path) and giai_doan_look(p) == "cuoi"


def ap_look(out: np.ndarray, p: ColorParams) -> np.ndarray:
    """Áp LUT `p.lut_path` cường độ `p.lut_amount` — MỘT hàm cho cả hai giai đoạn («mau» ở cuối
    `apply`, «cuoi» ở `pipeline._hoan_thien_muon`).

    `lut_amount` PHA LOÃNG kết quả LUT với ảnh ngay trước nó (`out`), chứ không phải với ảnh
    gốc — nếu trộn với ảnh gốc thì kéo thanh cường độ xuống sẽ hoàn tác luôn cả Levels, Curve,
    HSL và bốn bánh grading, và thanh này hoá ra là một cái công tắc tắt cả tầng màu.

    Ở 100 lời gọi này TRÙNG với lời gọi cũ không kèm tham số: `apply_cube` khai
    `amount: float = 100.0` và thoát sớm bằng `return out` khi a ≥ 1.0, nên không có một phép
    nhân-cộng nào chen vào để làm lệch bit."""
    return grading.apply_cube(out, grading.cube_for(p.lut_path), p.lut_amount)


def _raw_cham(p: ColorParams) -> bool:
    """
    CHỈ 14 thanh Camera Raw có lệch 0 không — cổng của ĐOẠN TUYẾN TÍNH trong `apply`.

    Đây là `touched(p)` TRỪ `lut_path`, và phần trừ đó là toàn bộ lý do tồn tại: LUT đứng
    SAU đoạn tuyến tính, không đọc gì từ nó, nên không được phép mở cổng cho nó chạy —
    xem chú thích tại chỗ gọi trong `apply`. `touched()` ngay dưới GỌI LẠI hàm này cho vế
    14 thanh — một danh sách duy nhất, hai cổng không thể lệch nhau; thêm thanh Camera Raw
    mới chỉ thêm Ở ĐÂY (test_lut_khong_keo_doan.py có phép đối chứng «kéo từng thanh một →
    đoạn phải chạy» canh việc quên).
    """
    if any((
        p.temperature, p.tint, p.exposure, p.brilliance, p.contrast, p.highlights, p.shadows,
        p.whites, p.blacks, p.texture, p.clarity, p.dehaze, p.vibrance, p.saturation,
    )):
        return True
    # Bảy thanh tông cục bộ (HM-RT-07) nằm trong đoạn ⇒ cũng mở cổng; danh sách của chúng sống ở MỘT chỗ
    # (`tong_cuc_bo.TRUONG`) — bước và cổng đọc cùng tên. Nhập muộn: `tong_cuc_bo` nhập `color` ở mức module.
    from . import tong_cuc_bo
    return tong_cuc_bo.touched(p)


def touched(p: ColorParams, levels: LevelsParams | None = None,
            curve: CurveParams | None = None, hsl: HSLParams | None = None,
            selective: SelectiveColorParams | None = None,
            grade: ColorGradingParams | None = None,
            calibration: CalibrationParams | None = None) -> bool:
    """
    Có thanh nào lệch khỏi mặc định không — kể cả bốn nhóm của `tonecurve` nếu được truyền vào.

    `pipeline` gọi hàm này để quyết định có chạy `apply` hay không, nên nó phải biết về CẢ TÁM
    nhóm tham số màu. Sáu tham số sau mặc định None để lời gọi cũ `touched(p.color)` vẫn đúng.

    `lut_path` nằm trong danh sách này từ bản sửa 2026-07-29. Trước đó nó KHÔNG có, nên một
    preset chỉ nạp LUT mà không kéo thanh nào sẽ bị `pipeline` bỏ qua cả bước màu — LUT khai báo
    đủ, engine cài đủ, mà ảnh không đổi. Đúng loại lỗi "khai báo nhưng không ai đọc" mà docstring
    của `apply` đã dặn, chỉ là lần này nằm ngay trong hàm canh cổng.
    """
    # Vế 14 thanh dùng CHUNG `_raw_cham` — một danh sách, hai cổng, không thể lệch nhau
    # (E4 27/08; trước đó danh sách nằm nguyên văn tại đây).
    # LUT «cuối chuỗi» (HM-RT-31) KHÔNG mở bước màu: nó chạy ở bước hoàn thiện muộn — công thức chỉ có
    # LUT ở giai đoạn ấy thì bước màu không có gì để làm.
    return _raw_cham(p) or tonecurve.touched(levels, curve, hsl, selective) \
        or grading.grading_touched(grade) or grading.calibration_touched(calibration) \
        or (bool(p.lut_path) and not look_cuoi(p))


def histogram(bgr: np.ndarray, bins: int = 256) -> dict:
    """
    Biểu đồ tần suất cho UI: bốn đường (đỏ, lục, lam, độ sáng) cộng các mốc cắt.

    Tính trên ảnh ĐÃ hiển thị (sRGB gamma), không phải trên linear — biểu đồ phải khớp với
    những gì mắt đang nhìn thấy trên màn hình, chứ không phải với dữ liệu bên trong.
    """
    u8 = core.to_u8(bgr) if bgr.dtype != np.uint8 else bgr
    out: dict = {"bins": bins}
    for i, name in enumerate(("b", "g", "r")):
        out[name] = cv2.calcHist([u8], [i], None, [bins], [0, 256]).ravel().astype(int).tolist()

    lum = np.clip(luminance(core.to_float(u8)) * 255.0, 0, 255).astype(np.uint8)
    out["l"] = cv2.calcHist([lum], [0], None, [bins], [0, 256]).ravel().astype(int).tolist()

    total = int(u8.shape[0] * u8.shape[1])
    out["total"] = total
    # Tỉ lệ pixel chạm hai đầu — đây là con số người chỉnh ảnh thật sự cần, vì nó nói cho họ
    # biết đã mất chi tiết ở đâu, thứ mà nhìn hình dạng biểu đồ không nói ra được.
    out["clipped"] = {
        "shadows": round(float((u8.min(axis=2) <= 0).sum()) / total, 5),
        "highlights": round(float((u8.max(axis=2) >= 255).sum()) / total, 5),
    }
    return out
