"""
Nút "AI edit" — đoán nhóm chủ thể, rồi ĐO ảnh để chọn từng con số.

=================================================================================================
ĐÂY LÀ TOÀN BỘ PHẦN "AI" CỦA APP, VÀ NÓ CỐ TÌNH NHỎ
=================================================================================================
Không có model generative nào ở đây. Không có mạng nơ-ron nào ngoài face mesh đã có sẵn. Chuỗi
việc đúng bằng hai bước:

    1. ĐO      đếm đốm, đo độ lệch sắc độ, đo mật độ ridge từng vùng, đo bóng dầu, đo quầng thâm
    2. CHỌN SỐ nạp preset theo nhóm chủ thể rồi co giãn từng nhóm slider theo số vừa đo

Mọi thao tác lên pixel vẫn nằm ở `blemish`, `wrinkle`, `freqsep`, `skintone` — tất cả đều là
thuật toán tất định. Đó là lý do nút này nhanh (một lượt face mesh, một lượt DoG, một lượt
Frangi) và kết quả tự nhiên: nó không VẼ ra cái gì, nó chỉ vặn các thanh trượt mà người dùng
vặn được bằng tay, và vặn xong thì người dùng nhìn thấy thanh trượt ở đâu và kéo lại được.

Đó cũng là lý do kết quả GIẢI THÍCH ĐƯỢC. `classify_subject` trả về `evidence` — chính các số
đo đã dùng, kèm đơn vị và một câu nói rõ số đó nói lên điều gì. Một classifier không nói được
vì sao nó đoán vậy thì người dùng không có cách nào ngoài bấm lại và hy vọng.

=================================================================================================
BA CÁI BẪY ĐO ĐẠC, ĐỀU ĐÃ ĐO ĐƯỢC TRÊN BỐN ẢNH MẪU
=================================================================================================

1. MẬT ĐỘ PHẢI TÍNH TRÊN IPD², KHÔNG PHẢI TRÊN MEGAPIXEL.
   "Số đốm trên mỗi megapixel da" nghe có vẻ là một tỉ lệ, nhưng nó KHÔNG bất biến: `blemish.
   detect` cố ý dò ở một IPD cố định nên số đốm không đổi theo độ phân giải, trong khi diện
   tích da tính bằng pixel thì tăng theo bình phương. Đo trên ảnh có tàn nhang: 252 đốm/MP-da ở
   proxy 1600px nhưng chỉ 104 ở 2600px — cùng một làn da, hai con số cách nhau 2.4 lần. Quy
   theo IPD² thì ra 8.4 và 9.0. Không sửa chỗ này thì bấm "AI edit" lúc xem preview và lúc xuất
   ảnh cho hai bộ tham số khác nhau, và đó là lỗi không ai debug nổi vì ảnh vẫn "trông đúng".

2. FRANGI KHÔNG PHÂN BIỆT NỔI NẾP NHĂN VỚI SỢI TÓC.
   Cả hai đều là "đường tối thuôn dài" — đúng định nghĩa thứ Frangi được thiết kế để bắt. Đo
   trên bốn ảnh mẫu, đều là phụ nữ trẻ trán nhẵn: mật độ ridge vùng trán trải từ 0.0014 đến
   0.038, chênh nhau 26 lần, và hai ảnh cao nhất đúng là hai ảnh có tóc loà xoà trước trán.
   Cách tách chúng KHÔNG phải hướng — đã thử và HỎNG: sợi tóc rủ ngang trán cũng nằm ngang y
   như nếp nhăn trán, cổng hướng ±45° làm độ tản mác giữa bốn ảnh TĂNG từ 7.1 lên 14.2 lần.
   Cách tách đúng là ĐỘ SÂU: nếp nhăn là rãnh nông 2-8 L* dưới nền da cục bộ, sợi tóc và hàng
   mi là đường sâu 15-40 L*. Lọc theo dải độ sâu hạ tản mác trán còn 7.1 lần và tản mác vùng
   đuôi mắt còn 1.3 lần.

3. NGƯỠNG PHẢI SO VỚI NỀN DA CỤC BỘ, KHÔNG PHẢI TRUNG VỊ TOÀN MẶT.
   Bản đầu của phép lọc độ sâu so với trung vị L* của cả vùng da. Trên ảnh đánh sáng một bên
   thì nguyên nửa tối của khuôn mặt nằm dưới trung vị hơn 10 L*, nên bị coi là "cấu trúc tối"
   và bị vứt sạch — số đo của một ảnh mẫu tụt đúng về 0.00000 ở độ phân giải cao. Nền phải là
   ảnh đã làm mờ ở bán kính vài lần tầng Frangi lớn nhất, tức là "da quanh đây sáng bao nhiêu".

=================================================================================================
CÁI GÌ ĐO ĐƯỢC, CÁI GÌ KHÔNG
=================================================================================================
Phân nhóm tuổi và giới ở đây dựa trên đo đạc hình học và ảnh, KHÔNG dùng model ngoài. Nhưng
phải nói thẳng giới hạn: trên ảnh chân dung studio, phần lớn manh mối hình học của giới tính bị
TƯ THẾ CHỤP nuốt mất. Đo trên bốn ảnh mẫu cùng giới, cùng lứa tuổi: khoảng cách mày-mắt trải
0.16-0.27 IPD và tỉ lệ hàm/gò má trải 0.80-0.90 — biến thiên do góc chụp và hướng nhìn LỚN HƠN
biến thiên giữa hai giới. Nên hai số đó chỉ được làm manh mối phụ trọng số thấp, còn bằng chứng
chính là RÂU, thứ vừa sạm vừa ráp và không phụ thuộc góc chụp.

Khi manh mối mâu thuẫn hoặc vùng cần đo bị che, hàm trả về `confidence` thấp và ghi lý do vào
`evidence` thay vì đoán bừa. Người dùng đổi nhóm chủ thể bằng một cú bấm; cái họ không làm được
là đoán xem vì sao máy chọn sai.
"""

from __future__ import annotations

from typing import Any

import cv2
import numpy as np

from . import blemish, color, skintone, wrinkle
from .core import linear as to_linear, to_lab
from .landmarks import Face
from .params import RetouchParams, preset_for
from .tuning import DEFAULT, EngineTuning

# =================================================================================================
# Vùng đo, và MỨC NỀN CỦA TỪNG VÙNG
# =================================================================================================
#
# MỖI VÙNG CÓ MỨC NỀN RIÊNG, VÀ ĐÂY LÀ PHÁT HIỆN QUAN TRỌNG NHẤT CỦA CẢ FILE.
#
# Bản đầu dùng MỘT mức tham chiếu chung cho cả mười slider nếp nhăn. Kết quả: `eye_wrinkles`
# bị đẩy lên kịch trần ở CẢ BỐN ảnh mẫu — vì vùng đuôi mắt đo ra ~0.011 trong khi phần còn lại
# của khuôn mặt chỉ ~0.002. Không ai trong bốn người đó có vết chân chim; con số 0.011 là HÀNG
# MI VÀ EYELINER nằm lọt trong ellipse đuôi mắt. Một mức nền chung biến thứ đó thành "ai cũng
# có vết chân chim nặng".
#
# Nên mức nền phải theo từng vùng: nó trả lời "vùng này đọc ra bao nhiêu trên một khuôn mặt
# TRẺ, DA NHẴN, chụp studio" — tức là mức ứng với hệ số 1.0, nơi slider nhận đúng giá trị của
# preset nền.
#
# HIỆU CHỈNH BẰNG PHÂN VỊ 25 CHỨ KHÔNG PHẢI TRUNG VỊ, và đó là một lựa chọn có lý do: mọi thứ
# gây nhiễu phép đo này đều CỘNG THÊM chứ không bao giờ trừ bớt — tóc rủ xuống trán, hàng mi,
# dây chuyền, viền môi. Không có thứ gì làm da trông ÍT nếp nhăn hơn thực tế. Với một phân bố
# nhiễu một chiều như vậy, trung vị bị kéo lệch lên (vùng giữa hai chân mày: hai trong bốn ảnh
# mẫu có tóc vắt ngang, trung vị thành 0.0032 trong khi mẫu sạch chỉ đọc 0.0001), còn phân vị
# thấp thì bám lấy mẫu sạch nhất — đúng thứ định nghĩa "nền".
#
# Số dưới đây đo trên bốn ảnh mẫu studio 5464x8192. Studio khác, đèn khác, sắc da khác thì
# hiệu chỉnh lại bằng cách nhân cả bảng qua núm `auto_wrinkle_ref` trong Control Center.

#: Vùng giải phẫu của từng phép đo. Khoá là "vùng đo", KHÔNG phải tên slider — cặp trái/phải
#: dùng CHUNG một khoá vì chúng được đo CHUNG. Xem `SLIDER_ZONE`.
ZONES: dict[str, tuple[str, ...]] = {
    "forehead":     ("forehead",),
    "eleven_lines": ("glabella",),
    "eye_wrinkles": ("crowsfeet_l", "crowsfeet_r"),
    "nasal":        ("nose",),
    "smile_line":   ("nasolabial_l", "nasolabial_r"),
    "cheek":        ("cheek_l", "cheek_r"),
    "marionette":   ("marionette_l", "marionette_r"),
    "perioral":     ("perioral",),
    "neck":         ("neck",),
}

#: Slider nếp nhăn → vùng đo. CẶP TRÁI/PHẢI TRỎ VỀ CÙNG MỘT VÙNG, và đây là một quyết định
#: chứ không phải sự lười biếng.
#:
#: Đo trên bốn ảnh mẫu: rãnh cười bên phải đọc ra thấp hơn bên trái ĐÚNG BỐN LẦN ở CẢ BỐN ảnh
#: (trung vị 0.0008 so với 0.0031), trong khi góc nghiêng đầu của bốn ảnh đó trải từ -10.6° tới
#: +2.3°. Một thiên lệch cùng dấu ở cả bốn ảnh bất kể tư thế là thiên lệch của PHÉP ĐO, không
#: phải của những khuôn mặt: nửa mặt quay ra xa bị phối cảnh nén lại nên nếp nhăn ở đó ngắn đi
#: và nông đi trên mặt phẳng ảnh.
#:
#: Một tấm ảnh chụp từ MỘT góc không phân biệt nổi "bên này nếp sâu hơn" với "bên này quay về
#: phía ống kính". Nên phần tự động đặt hai bên BẰNG NHAU và để người dùng tự mở khoá cặp
#: slider nếu họ thấy mặt thật sự lệch — họ nhìn được người thật, thuật toán thì không.
SLIDER_ZONE: dict[str, str] = {
    "forehead": "forehead", "eleven_lines": "eleven_lines", "eye_wrinkles": "eye_wrinkles",
    "nasal": "nasal", "smile_line_l": "smile_line", "smile_line_r": "smile_line",
    "cheek": "cheek", "marionette": "marionette", "perioral": "perioral", "neck": "neck",
}

#: `vùng: (mật độ ridge nền, tỉ lệ che khuất nền)` — số đọc được trên da trẻ, nhẵn, không bị
#: che. Cột thứ hai cũng cần thiết y như cột thứ nhất: vùng đuôi mắt LÚC NÀO cũng có hàng mi
#: (nền 0.017) còn vùng gò má thì gần như không bao giờ có gì (nền 0.001), nên một ngưỡng che
#: khuất tuyệt đối sẽ hoặc bỏ sót nắm tóc trên trán, hoặc loại nhầm hàng mi của tất cả mọi người.
BASELINE: dict[str, tuple[float, float]] = {
    "forehead":     (0.00124, 0.00266),
    "eleven_lines": (0.00033, 0.00007),
    "eye_wrinkles": (0.01109, 0.01671),
    "nasal":        (0.00093, 0.00498),
    "smile_line":   (0.00147, 0.00487),
    "cheek":        (0.00193, 0.00116),
    "marionette":   (0.00118, 0.00112),
    "perioral":     (0.00363, 0.01540),
    "neck":         (0.00141, 0.00304),
}

#: Vùng dùng để đo tuổi. CHỈ nửa dưới khuôn mặt, và đây là một lựa chọn có đo đạc đằng sau:
#: trán và vùng giữa hai chân mày là nơi tóc rủ xuống (đo được: tản mác 7 lần và 62 lần giữa
#: bốn người trẻ ĐÁNG LẼ phải đọc ra giống nhau), còn vùng đuôi mắt thì lẫn hàng mi và eyeliner.
#: Bốn vùng dưới đây vừa là nơi tuổi tác hiện ra thật, vừa là nơi không có gì che: tản mác giữa
#: bốn ảnh mẫu chỉ còn 1.6 - 4.3 lần.
AGE_ZONES: tuple[str, ...] = ("smile_line", "marionette", "perioral", "cheek")

#: Vùng đo râu: ria mép, quanh miệng và cằm.
BEARD_REGIONS = ("perioral", "chin")

#: Vùng đối chứng cho cả râu lẫn quầng thâm — gò má, chỗ da trần rộng nhất trên mặt.
CHEEK_REGIONS = ("cheek_l", "cheek_r")


def _check_tables() -> None:
    """
    Ba bảng trên phải khớp nhau và khớp với `wrinkle.SLIDER_REGIONS`.

    Kiểm ngay lúc import chứ không để chạy mới lỗi: thêm một slider nếp nhăn ở `wrinkle` mà
    quên thêm dòng ở đây thì slider đó lặng lẽ KHÔNG BAO GIỜ được tự động chỉnh — không có
    exception, không có cảnh báo, chỉ là một thanh trượt mãi mãi đứng ở giá trị preset. Đúng
    loại lỗi phải mất hàng giờ mới lần ra.
    """
    missing = set(wrinkle.SLIDER_REGIONS) - set(SLIDER_ZONE)
    if missing:
        raise RuntimeError(f"Slider nếp nhăn chưa có vùng đo trong auto.SLIDER_ZONE: {sorted(missing)}")
    extra = set(SLIDER_ZONE) - set(wrinkle.SLIDER_REGIONS)
    if extra:
        raise RuntimeError(f"auto.SLIDER_ZONE trỏ tới slider không tồn tại: {sorted(extra)}")
    for zone in set(SLIDER_ZONE.values()) | set(AGE_ZONES):
        if zone not in ZONES:
            raise RuntimeError(f"Vùng đo không có trong auto.ZONES: {zone!r}")
        if zone not in BASELINE:
            raise RuntimeError(f"Vùng đo không có mức nền trong auto.BASELINE: {zone!r}")


_check_tables()


# =================================================================================================
# Tiện ích
# =================================================================================================


def _ss(x: np.ndarray | float, e0: float, e1: float):
    """Smoothstep. `e1` có thể nhỏ hơn `e0` để ra đường giảm dần."""
    if abs(e1 - e0) < 1e-12:
        return (np.asarray(x) >= e0).astype(np.float32)
    s = np.clip((np.asarray(x, dtype=np.float32) - e0) / (e1 - e0), 0.0, 1.0)
    return (s * s * (3.0 - 2.0 * s)).astype(np.float32)


def _cue(value: float, thresh: float, width: float, above: bool = True) -> float:
    """
    Một manh mối → điểm 0..1, chuyển tiếp mềm quanh ngưỡng.

    Mềm chứ không phải ngưỡng cứng vì mọi số đo ở đây đều có sai số vài phần trăm, và một
    quyết định lật hẳn khi số đo nhích 0.001 là quyết định không dùng được: cùng một người,
    chụp hai kiểu, ra hai preset khác nhau.
    """
    lo, hi = thresh - width * 0.5, thresh + width * 0.5
    s = float(_ss(float(value), lo, hi))
    return s if above else 1.0 - s


def _gain(measured: float, ref: float, t: EngineTuning) -> float:
    """
    Tỉ số (đo được / tham chiếu) → hệ số nhân cho slider, đã nén và đã kẹp.

    Nén bằng số mũ `auto_curve` < 1: gấp đôi khuyết điểm KHÔNG có nghĩa là gấp đôi mức xoá.
    Quan hệ giữa "mức khuyết điểm" và "mức can thiệp người ta thấy vừa mắt" là dưới tuyến
    tính — đó là lý do một người chỉnh ảnh giỏi không kéo thanh trượt lên 100 khi gặp ảnh xấu
    gấp đôi ảnh trước.
    """
    if not np.isfinite(measured) or ref <= 0:
        return 1.0
    r = max(float(measured), 0.0) / float(ref)
    g = r ** float(t.auto_curve) if r > 0 else 0.0
    return float(np.clip(g, t.auto_gain_lo, t.auto_gain_hi))


def _apply_gain(base: float, gain: float, t: EngineTuning, wake: float = 0.0) -> float:
    """
    Giá trị preset nền × hệ số, KẸP TRONG KHOẢNG HỢP LÝ CỦA PRESET NỀN.

    `wake` là trần cho trường hợp preset nền để slider ở 0. Nhân hệ số với 0 thì mãi là 0, nên
    một người có rãnh khoé miệng rõ sẽ không bao giờ được xử lý dù đo ra rất rõ. Nhưng đánh
    thức một slider đang tắt là quyết định mạnh tay hơn co giãn một slider đang bật, nên nó chỉ
    xảy ra khi đo được VƯỢT mức tham chiếu, và mức đánh thức tỉ lệ với phần vượt đó.
    """
    b = float(base)
    if b <= 0.0:
        if wake <= 0.0:
            return 0.0
        return float(np.clip(wake * np.clip(gain - 1.0, 0.0, 1.0), 0.0, wake))
    lo = b * float(t.auto_gain_lo)
    hi = min(b * float(t.auto_gain_hi), 100.0)
    return float(np.clip(b * gain, lo, hi))


# ── Quy đổi thang lực nhóm wrinkle (08/08/2026, ghim theo retune Chiến dịch W) ───────────
#
# Chiến dịch W đổi chuỗi lực slider của wrinkle.py: amount = norm(s)**_CONG_AMOUNT (0.62,
# trước: tuyến tính), wrinkle_max_reduce 0.80→0.95, cộng nở vùng B1 + chuẩn hoá soft0 +
# cong soft. Hệ số lực hiệu dụng vô hướng:
#
#     k_cũ(s)  = (s/100) · 0.80          k_mới(s) = (s/100)**0.62 · 0.95
#
# `_apply_gain` nhân hệ số trong KHÔNG GIAN SLIDER. Trên thang cũ slider tuyến tính với
# lực nên "×g slider" = "×g lực"; trên thang mới ×g slider chỉ còn ×g**0.62 lực — cùng một
# bảng auto sẽ co giãn yếu đi và lệch khỏi hành vi đã cân. Vì vậy nhóm wrinkle tính gain
# TRÊN THANG CŨ (tuyến tính với lực) rồi quy đổi kết quả sang thang mới:
#
#     s' = 100 · ((0.80/0.95) · γ · s/100)**(1/0.62)
#     (nghịch đảo: s = 100 · (s'/100)**0.62 · (0.95/0.80) / γ)
#
# Vào phép quy đổi: (1) đường cong amount + trần max_reduce (phần vô hướng theo slider,
# image-independent) và (2) hệ số phân bố γ per-slider — phần lực CỘNG THÊM của chuẩn hoá
# soft0/nở vùng B1/cong soft, KHÔNG viết được thành công thức nên ĐO trên bộ chuẩn
# Henry-Winkler (harness đo riêng lúc retune 08/08, khớp att từng vùng lệch ≤0.05; kiểm
# tầng-1-thuần lúc ấy: att lệch +0.07..+0.11 trên mask vùng — đó là phần γ khử).
# Bảng γ phải khớp khối chú thích SUBJECT_PRESETS trong params.py. `t.auto_wrinkle_wake`
# hiểu theo thang CŨ; kết quả đánh thức cũng được quy đổi. Preset nền trong params.py ĐÃ
# lưu giá trị thang mới nên phải nghịch đảo trước khi tính. Đổi _CONG_AMOUNT/max_reduce
# hoặc chuỗi soft0 thì đo lại γ và sửa các hằng dưới.

_W_MAX_CU = 0.80    # wrinkle_max_reduce mặc định TRƯỚC retune W
_W_MAX_MOI = 0.95   # wrinkle_max_reduce mặc định SAU retune W

#: Hệ số phân bố per-slider (đo Henry-Winkler 08/08/2026). eleven_lines/neck không có
#: vùng đo trên ảnh chuẩn → 1.0 (chỉ tầng công thức).
_GAMMA_PHANBO: dict[str, float] = {
    "forehead": 0.197, "eleven_lines": 1.0, "eye_wrinkles": 0.711, "nasal": 0.827,
    "smile_line_l": 0.470, "smile_line_r": 0.470, "cheek": 0.272, "marionette": 0.530,
    "perioral": 0.615, "neck": 1.0,
}


def _wrinkle_cu_sang_moi(s: float, slider: str) -> float:
    """Slider thang cũ → thang mới, cùng lực hiệu dụng đã ghim. 0 giữ nguyên 0."""
    if s <= 0.0:
        return 0.0
    g = _GAMMA_PHANBO.get(slider, 1.0)
    return float(np.clip(100.0 * ((_W_MAX_CU / _W_MAX_MOI) * g * s / 100.0)
                         ** (1.0 / wrinkle._CONG_AMOUNT), 0.0, 100.0))


def _wrinkle_moi_sang_cu(s: float, slider: str) -> float:
    """Nghịch đảo của `_wrinkle_cu_sang_moi`, kẹp 0..100 (đủ cho miền giá trị preset)."""
    if s <= 0.0:
        return 0.0
    g = _GAMMA_PHANBO.get(slider, 1.0)
    return float(np.clip(100.0 * (s / 100.0) ** wrinkle._CONG_AMOUNT
                         * (_W_MAX_MOI / _W_MAX_CU) / g, 0.0, 100.0))


def _zone(mc, names) -> np.ndarray:
    """Hợp của nhiều vùng da. Max chứ không cộng — cộng thì chỗ chồng lấn vượt 1."""
    out = mc.skin_region(names[0])
    for n in names[1:]:
        out = np.maximum(out, mc.skin_region(n))
    return out


def _pct(values: np.ndarray, mask: np.ndarray, q: float) -> float:
    """Phân vị của `values` trên vùng `mask` cao. NaN nếu vùng quá nhỏ để có nghĩa."""
    sel = values[mask > 0.5]
    if sel.size < 64:
        sel = values[mask > 0.05]
    return float(np.percentile(sel, q)) if sel.size >= 32 else float("nan")


def _E(value, unit: str, says: str) -> dict[str, Any]:
    """
    Một mục bằng chứng: số đo, đơn vị, và MỘT CÂU nói số đó có nghĩa gì.

    Cùng khuôn với `tuning.Knob`: mọi thứ trong engine tự mô tả được thì UI không phải viết
    tay bảng nào cả, và thêm một phép đo mới là thêm một dòng chứ không phải sửa hai chỗ.
    """
    v = float(value)
    return {"value": round(v, 5) if np.isfinite(v) else None, "unit": unit, "says": says}


# =================================================================================================
# Trường ridge đã lọc theo độ sâu
# =================================================================================================


def ridge_field(bgr: np.ndarray, face: Face, t: EngineTuning, mc) -> tuple[np.ndarray, np.ndarray]:
    """
    Trả `(ridge_nong, che_khuat)` — hai bản đồ 0..1 cùng shape với ảnh.

    `ridge_nong` là bản đồ Frangi đã NHÂN với một cửa sổ dải độ sâu, nên chỉ còn rãnh nông cỡ
    nếp nhăn. `che_khuat` là phần bị cấu trúc tối SÂU phủ lên — tóc, hàng mi, dây chuyền, bàn
    tay, vật cầm trên tay. Cái thứ hai không phải sản phẩm phụ: nó là thứ cho phép hàm gọi biết
    số đo của một vùng có đáng tin không, thay vì lặng lẽ trả về một con số đo từ nắm tóc.

    Độ sâu đo so với NỀN DA CỤC BỘ (ảnh L* làm mờ ở vài lần tầng Frangi lớn nhất), không phải
    trung vị toàn mặt — xem bẫy số 3 ở đầu file.

    Cache trên `MaskCache` vì kết quả chỉ phụ thuộc ảnh, khuôn mặt và tuning, không phụ thuộc
    một giá trị slider nào. Khoá cache mang theo mọi núm mà kết quả phụ thuộc vào; khoá cố định
    sẽ khiến vặn núm trong Control Center mà số đo không đổi.
    """
    def make():
        gray = cv2.cvtColor(np.ascontiguousarray(bgr), cv2.COLOR_BGR2GRAY)
        ridge = wrinkle.ridge_map(gray, face.ipd, t)

        L = to_lab(bgr)[:, :, 0]
        sigma_max = max(float(k) for k in t.wrinkle_scales) * face.ipd
        base = cv2.GaussianBlur(L, (0, 0), max(float(t.auto_ridge_base) * sigma_max, 1.0),
                                borderType=cv2.BORDER_REPLICATE)
        depth = base - L                       # dương ở trong rãnh

        floor, ceil = float(t.auto_ridge_floor), float(t.auto_ridge_ceil)
        # Hai MÉP MỀM của cửa sổ độ sâu. Trước 01/08 chúng là hằng số 0.25 và 1.6 chôn ngay
        # dòng này, trong khi `auto_ridge_band_soft` / `auto_ridge_occl_soft` đã có mặt trên
        # Control Center — kéo được, lưu được, và không đổi một pixel nào.
        #
        # `occl` DÙNG LẠI ĐÚNG dốc đóng của `band`, không phải một dốc riêng trùng số: phần bị
        # loại khỏi "nếp nhăn" phải đúng bằng phần được tính là "tóc, hàng mi, dây chuyền", nếu
        # không sẽ có một dải độ sâu rơi vào khoảng trống giữa hai bản đồ.
        soft_lo = float(t.auto_ridge_band_soft)
        soft_hi = float(t.auto_ridge_occl_soft)
        occl = _ss(depth, ceil, ceil * soft_hi)
        band = _ss(depth, floor * soft_lo, floor) * (1.0 - occl)
        return ridge * band, occl

    key = str(("auto_ridge", round(face.ipd, 2), tuple(t.wrinkle_scales), t.wrinkle_beta,
               t.wrinkle_gamma, t.wrinkle_sigma_min_px, t.auto_ridge_floor,
               t.auto_ridge_ceil, t.auto_ridge_base,
               # Hai núm mới phải nằm TRONG KHOÁ: khoá thiếu núm nào thì vặn núm ấy trên Control
               # Center sẽ trả về đúng bản đồ đã memo của lần trước — vẫn là một núm câm, chỉ
               # câm ở tầng khác.
               t.auto_ridge_band_soft, t.auto_ridge_occl_soft))
    memo = getattr(mc, "_memo", None)
    return memo(key, make) if callable(memo) else make()


def region_ridge(bgr, face: Face, t: EngineTuning, mc, names) -> tuple[float, float]:
    """
    Mật độ ridge nông và tỉ lệ che khuất của một vùng (hoặc hợp nhiều vùng).

    Mẫu số LUÔN là diện tích ĐẦY ĐỦ của vùng, kể cả phần bị che. Đây không phải chi tiết nhỏ:
    bản đầu chia cho diện tích CÒN LẠI sau khi loại phần che, và mẫu số co lại khiến số đo nhảy
    loạn — cùng một ảnh cho 0.00047 ở 1600px và 0.00119 ở 2600px, còn ảnh đánh sáng một bên thì
    mẫu số về gần 0 và kết quả thành vô nghĩa. Giữ mẫu số cố định biến phép đo thành "bao nhiêu
    phần của vùng này là nếp nhăn", một đại lượng có nghĩa kể cả khi một góc bị tóc che.
    """
    field, occl = ridge_field(bgr, face, t, mc)
    m = _zone(mc, names)
    a = float(m.sum())
    if a <= 1e-6:
        return float("nan"), 1.0
    return float((field * m).sum() / a), float((occl * m).sum() / a)


# =================================================================================================
# Đo
# =================================================================================================


def measure(bgr: np.ndarray, face: Face, mc, t: EngineTuning | None = None) -> dict[str, Any]:
    """
    Mọi số đo mà `classify_subject` và `auto_params` cần, tính MỘT LƯỢT.

    Tách ra làm một hàm riêng vì hai hàm kia dùng chung phần lớn số đo, và cả hai đều được gọi
    trong cùng một cú bấm nút. Tính hai lần là chạy Frangi hai lần trên cùng một ảnh.

    Mọi đại lượng ở đây BẤT BIẾN THEO ĐỘ PHÂN GIẢI: độ dài quy theo IPD, mật độ quy theo IPD²,
    màu quy theo L*a*b*. Kiểm chứng bằng cách chạy cùng một ảnh ở 1600px và 2600px.
    """
    t = t or DEFAULT
    lab = to_lab(bgr)
    L, A, B = lab[:, :, 0], lab[:, :, 1], lab[:, :, 2]
    skin = mc.skin
    sel = skin > 0.5
    if sel.sum() < 64:
        sel = skin > 0.05

    # ── hình học, trong KHÔNG GIAN MẶT CHUẨN (đơn vị IPD) ────────────────────────────────
    ov = face.to_canonical(face.oval)
    face_w = float(ov[:, 0].max() - ov[:, 0].min())
    face_h = float(ov[:, 1].max() - ov[:, 1].min())
    top_v, chin_v = float(ov[:, 1].min()), float(ov[:, 1].max())

    eyes = [face.to_canonical(face.regions[k]) for k in ("eye_l", "eye_r")]
    brows = [face.to_canonical(face.regions[k]) for k in ("brow_l", "brow_r")]
    eye_w = float(np.mean([e[:, 0].max() - e[:, 0].min() for e in eyes]))
    brow_v = float(np.mean([b[:, 1].mean() for b in brows]))
    brow_thick = float(np.mean([b[:, 1].max() - b[:, 1].min() for b in brows]))

    geom = {
        "face_h": face_h,
        "eye_w_over_face_w": eye_w / max(face_w, 1e-6),
        "forehead_frac": (brow_v - top_v) / max(face_h, 1e-6),
        "lower_frac": (chin_v - float(face.to_canonical(face.regions["lips"])[:, 1].mean()))
                      / max(face_h, 1e-6),
        "brow_thick": brow_thick,
    }

    # ── ridge theo vùng, quy về BỘI SỐ CỦA MỨC NỀN vùng đó ───────────────────────────────
    # Quy về bội số ngay tại đây chứ không để dành: mọi thứ ở dưới — co giãn slider, đoán
    # tuổi, chặn vùng bị che — đều chỉ có nghĩa khi so với nền của chính vùng đó. Giữ cả số
    # thô để evidence hiển thị được.
    ridge: dict[str, float] = {}
    occl: dict[str, float] = {}
    ridge_rel: dict[str, float] = {}
    occl_excess: dict[str, float] = {}
    for zone, names in ZONES.items():
        r, o = region_ridge(bgr, face, t, mc, names)
        r_ref, o_ref = BASELINE[zone]
        ridge[zone], occl[zone] = r, o
        ridge_rel[zone] = r / max(r_ref * float(t.auto_wrinkle_ref), 1e-9)
        # `auto_occlusion_ref` giữ cho CỘT THỨ HAI của `BASELINE` đúng vai trò mà
        # `auto_wrinkle_ref` giữ cho cột thứ nhất — một hệ số hiệu chỉnh cả cột cho studio khác.
        # Hạ núm là mức nền nhỏ đi ⇒ phần vượt lớn lên ⇒ vùng DỄ bị kết luận "đang bị che" và
        # slider của nó giữ nguyên giá trị preset.
        occl_excess[zone] = o - o_ref * float(t.auto_occlusion_ref)

    # ── ridge trung bình cho trục TUỔI, LOẠI TỪNG VÙNG BỊ CHE ───────────────────────────
    # Bản đầu lấy TRUNG BÌNH `occl_excess` trên bốn vùng rồi so một lần với ngưỡng. Cách đó
    # lỏng GẤP BỐN so với cổng của `auto_params`, vốn chặn TỪNG vùng: một vùng phải bị che tới
    # 4× ngưỡng thì trung bình mới trip.
    #
    # Hậu quả nằm đúng trong khoảng giữa: một vùng có `occl_excess` trong dải [ngưỡng, 4×ngưỡng]
    # sẽ bị `auto_params` loại ra khỏi slider nếp nhăn — nhưng ridge phồng của nó VẪN chảy vào
    # `ridge_age` và đẩy chủ thể về phía "lớn tuổi". Tức hàng phòng thủ ở trục tuổi yếu hơn hẳn
    # hàng phòng thủ ở slider, dù cả hai dựng lên để chống cùng một thứ (tóc, dây chuyền, tay).
    #
    # Giờ dùng CÙNG một luật: vùng nào bị che thì loại khỏi phép trung bình, thay vì làm loãng
    # nó bằng ba vùng sạch.
    gate = float(t.auto_occlusion_max)
    clean = [z for z in AGE_ZONES
             if np.isfinite(ridge_rel[z]) and occl_excess[z] <= gate]
    ridge_age = float(np.mean([ridge_rel[z] for z in clean])) if clean else float("nan")
    # Vẫn giữ số trung bình để đưa vào `evidence` — người dùng cần thấy vì sao nó quyết định.
    age_occl = float(np.mean([occl_excess[z] for z in AGE_ZONES]))
    age_zones_used = len(clean)

    # ── đốm ──────────────────────────────────────────────────────────────────────────────
    spots = blemish.detect(bgr, face, t, mc)
    skin_px = float(skin.sum())
    skin_ipd2 = skin_px / max(face.ipd ** 2, 1e-6)     # diện tích da tính bằng IPD² — BẤT BIẾN
    kinds: dict[str, int] = {}
    for s in spots:
        kinds[s["kind"]] = kinds.get(s["kind"], 0) + 1

    # ── sắc độ da ────────────────────────────────────────────────────────────────────────
    a_sd = float(np.std(A[sel])) if sel.any() else float("nan")
    b_sd = float(np.std(B[sel])) if sel.any() else float("nan")
    chroma_sd = float(np.hypot(a_sd, b_sd))

    # ── bóng dầu ─────────────────────────────────────────────────────────────────────────
    shine = float((skintone.shine_map(bgr, face, t, mc) * skin).sum() / max(skin_px, 1e-6))

    # ── quầng thâm: gò má sáng hơn vùng dưới mắt bao nhiêu ────────────────────────────────
    cheek = _zone(mc, CHEEK_REGIONS)
    under = _zone(mc, ("undereye_l", "undereye_r"))
    cheek_L = _pct(L, cheek, 50.0)
    dark_dL = cheek_L - _pct(L, under, 50.0)

    # ── râu: PHẢI VỪA SẠM VỪA RÁP ────────────────────────────────────────────────────────
    # Phân vị 75 chứ không phải trung vị: râu làm sạm TOÀN BỘ vùng nên cả phân vị cao cũng
    # tụt, còn bóng đổ dưới cằm hay bàn tay đưa lên che chỉ làm sạm một phần. Đo trên bốn ảnh
    # mẫu (đều là nữ, không ai có râu): trung vị cho tới 11.6 L* và suýt vượt ngưỡng 8.0, còn
    # phân vị 75 chỉ tới 6.8.
    beard = _zone(mc, BEARD_REGIONS)
    beard_dark = _pct(L, cheek, 75.0) - _pct(L, beard, 75.0)

    gray = cv2.cvtColor(np.ascontiguousarray(bgr), cv2.COLOR_BGR2GRAY)
    hf = np.abs(cv2.Laplacian(gray, cv2.CV_32F))
    def _hf(m):
        s = float(m.sum())
        return float((hf * m).sum() / s) if s > 1e-6 else float("nan")
    beard_tex = _hf(beard) / max(_hf(cheek), 1e-9)

    return {
        "geom": geom,
        "ridge": ridge, "occlusion": occl,
        "ridge_rel": ridge_rel, "occlusion_excess": occl_excess,
        "ridge_age": ridge_age, "age_occlusion": age_occl,
        "age_zones_used": age_zones_used,
        "spots": len(spots), "spot_kinds": kinds,
        "skin_ipd2": skin_ipd2,
        "spot_density": len(spots) / max(skin_ipd2, 1e-6),
        # Chỉ để hiển thị và đối chiếu với báo cáo cũ. KHÔNG được dùng để quyết định:
        # nó đổi theo độ phân giải — xem bẫy số 1 ở đầu file.
        "spot_per_mp_skin": len(spots) / max(skin_px / 1e6, 1e-9),
        "chroma_sd": chroma_sd, "a_sd": a_sd, "b_sd": b_sd,
        "shine": shine,
        "dark_dL": dark_dL,
        "beard_dark": beard_dark, "beard_tex": beard_tex,
        "ipd": float(face.ipd),
    }


# =================================================================================================
# Đoán nhóm chủ thể
# =================================================================================================


def classify_subject(bgr: np.ndarray, face: Face, mc, t: EngineTuning | None = None,
                     m: dict[str, Any] | None = None) -> dict[str, Any]:
    """
    Đoán nhóm chủ thể: female | male | child | elderly_female | elderly_male.

    KHÔNG dùng model ngoài. Suy từ đo đạc hình học và ảnh, theo ba trục ĐỘC LẬP nhau:

        trẻ em      tỉ lệ SỌ-MẶT      mặt ngắn theo IPD · trán cao · mắt lớn tương đối
        lớn tuổi    mật độ ridge      rãnh nông ở nửa dưới khuôn mặt
        giới tính   râu (+ chân mày)  vừa sạm vừa ráp ở vùng ria-cằm

    Ba trục tách rời nhau chứ không phải năm lớp cạnh tranh, vì chúng đo ba thứ khác nhau và
    một người vừa có thể lớn tuổi vừa là nam. Nhân chúng lại mới ra năm nhóm.

    Vì sao trục trẻ em dùng tỉ lệ chứ không dùng độ mịn da: da trẻ em mịn, nhưng da phụ nữ 25
    tuổi trang điểm nền cũng mịn y hệt — đo được trên bốn ảnh mẫu. Tỉ lệ sọ-mặt thì không trang
    điểm được: hộp sọ phát triển gần xong trước khi phần mặt dài ra, nên đo mặt bằng IPD thì
    mặt trẻ em NGẮN hơn hẳn. Đây cũng là lý do dùng IPD làm thước: nó là mốc dậy thì sớm nhất
    trên khuôn mặt.

    Trả `{subject, confidence, evidence}`. `evidence` là chính các số đo đã dùng, mỗi số kèm
    đơn vị và một câu nói rõ nó có nghĩa gì — người dùng phải hiểu được VÌ SAO máy đoán vậy thì
    mới biết khi nào nên bấm sửa lại.
    """
    t = t or DEFAULT
    m = m if m is not None else measure(bgr, face, mc, t)
    g = m["geom"]

    # ── trục 1: trẻ em ───────────────────────────────────────────────────────────────────
    # Ba manh mối lấy TRUNG BÌNH chứ không phải "một cái vượt là đủ": ảnh chụp góc 3/4 làm méo
    # từng tỉ lệ riêng lẻ vài phần trăm (đo được: chiều cao mặt trải 2.60-2.88 giữa bốn người
    # lớn), nhưng chúng méo theo các hướng khác nhau nên trung bình thì ổn định hơn nhiều.
    #
    # BỀ RỘNG DẢI lấy từ Control Center chứ không chôn ở đây. Ngưỡng mà không có bề rộng đi kèm
    # thì mới vặn được một nửa: hạ `auto_child_face_h` xuống trong khi dải kẹt ở ±0.15 nghĩa là
    # biên quyết định DỊCH nhưng độ DỨT KHOÁT thì không — mà độ dứt khoát mới là thứ quyết định
    # cùng một người chụp hai kiểu có ra hai preset hay không.
    c_face = _cue(g["face_h"], t.auto_child_face_h, float(t.auto_child_face_h_band),
                  above=False)
    c_fore = _cue(g["forehead_frac"], t.auto_child_forehead, float(t.auto_child_forehead_band))
    c_eye = _cue(g["eye_w_over_face_w"], t.auto_child_eye, float(t.auto_child_eye_band))
    child_score = float(np.mean([c_face, c_fore, c_eye]))

    # ── trục 2: lớn tuổi ─────────────────────────────────────────────────────────────────
    ridge_age = m["ridge_age"]
    # Chặn trục tuổi khi KHÔNG CÒN vùng nào sạch — `ridge_age` khi đó là NaN. Không dùng
    # `age_occlusion > ngưỡng` nữa: nó là số trung bình, và trung bình đã bị loại khỏi quyết
    # định vì lý do nêu ở `_measure`.
    age_blocked = m["age_zones_used"] == 0 or not np.isfinite(ridge_age)
    # Dải nhân với CHÍNH ngưỡng chứ không phải một con số tuyệt đối, nên nó co giãn theo ngưỡng
    # khi ai đó hiệu chỉnh lại bảng nền cho studio khác.
    elderly_score = 0.0 if age_blocked else _cue(
        ridge_age, t.auto_elderly_ridge,
        float(t.auto_elderly_ridge) * float(t.auto_elderly_ridge_band))

    # ── trục 3: giới tính ────────────────────────────────────────────────────────────────
    # Râu là phép GIAO của hai điều kiện, không phải phép hợp. Bóng đổ dưới cằm thì sạm mà
    # nhẵn; viền môi và răng hở thì ráp mà không sạm. Chỉ râu thật mới vừa sạm vừa ráp.
    b_dark = (_cue(m["beard_dark"], t.auto_beard_dark, float(t.auto_beard_dark_band))
              if np.isfinite(m["beard_dark"]) else 0.0)
    b_tex = (_cue(m["beard_tex"], t.auto_beard_texture, float(t.auto_beard_texture_band))
             if np.isfinite(m["beard_tex"]) else 0.0)
    beard_score = min(b_dark, b_tex)
    brow_score = _cue(g["brow_thick"], t.auto_brow_thick, float(t.auto_brow_thick_band))
    # Trọng số chân mày lấy từ núm, và râu nhận đúng phần CÒN LẠI — hai số cộng lại phải bằng 1
    # thì `auto_male_needs` mới còn đọc được như "bao nhiêu phần trăm bằng chứng là đủ". Khai
    # hai núm rời nhau sẽ cho phép tổng 1.4, và ngưỡng 0.55 khi đó không còn nghĩa gì.
    w_brow = float(t.auto_brow_weight)
    male_score = (1.0 - w_brow) * beard_score + w_brow * brow_score
    is_male = male_score >= float(t.auto_male_needs)

    # ── ghép ba trục ─────────────────────────────────────────────────────────────────────
    # NẾP NHĂN THẮNG TỈ LỆ SỌ-MẶT khi hai trục mâu thuẫn. Một khuôn mặt vừa có tỉ lệ trẻ em
    # vừa đầy nếp nhăn thì gần như chắc chắn không phải trẻ em — hoặc là người lớn mặt nhỏ,
    # hoặc là một phép đo hỏng. Và hai khả năng đó đều được phục vụ tốt hơn bởi preset lớn
    # tuổi (giảm nếp nhăn, giữ kết cấu) so với preset trẻ em (gần như không làm gì cả).
    if child_score >= 0.5 and elderly_score < 0.5:
        subject = "child"
    else:
        sex = "male" if is_male else "female"
        subject = f"elderly_{sex}" if elderly_score >= 0.5 else sex

    # ── độ tin cậy = khoảng cách tới quyết định SÁT NÚT nhất ─────────────────────────────
    # Lấy MIN chứ không phải trung bình: một kết luận chỉ chắc bằng mắt xích yếu nhất của nó.
    # Đoán đúng giới nhưng suýt lật ở trục tuổi thì vẫn là một kết luận đáng ngờ.
    def margin(score: float, thresh: float) -> float:
        return float(np.clip(abs(score - thresh) / max(thresh, 1e-6), 0.0, 1.0))

    margins = [margin(child_score, 0.5), margin(elderly_score, 0.5),
               margin(male_score, float(t.auto_male_needs))]
    # CHẶN NaN TẠI NGUỒN. `margins` suy từ các tỉ lệ hình học, và một tỉ lệ có mẫu số bằng 0
    # (hoặc landmark suy biến) sẽ đẻ ra NaN. NaN lan qua min(), qua np.clip(), qua round(), rồi
    # ra tới `json.dumps` — nơi nó phát ra token `NaN` trần không hợp lệ theo RFC 8259 và làm
    # `JSON.parse` của UI ném SyntaxError, mất TOÀN BỘ response chứ không chỉ trường này.
    #
    # Server đã có `allow_nan=False` làm lưới thứ hai, nhưng lưới đó biến một câu trả lời hơi
    # kém thành một lỗi 500. Chặn ở đây giữ được câu trả lời: không đo được thì trả về 0.5,
    # tức "không chắc chắn", đúng nghĩa của trường này.
    _m = [x for x in margins if np.isfinite(x)]
    conf = 0.5 + 0.49 * float(min(_m)) if _m else 0.5
    if age_blocked:
        # Không đo được tuổi thì mặc định coi là không lớn tuổi — nhưng phải nói ra rằng đó là
        # mặc định chứ không phải kết luận.
        conf *= 0.75

    evidence = {
        "face_height": _E(g["face_h"], "ipd",
                          f"Chiều cao mặt tính theo khoảng cách hai đồng tử. Dưới "
                          f"{t.auto_child_face_h:g} là tỉ lệ trẻ em."),
        "forehead_ratio": _E(g["forehead_frac"], "",
                             f"Phần khuôn mặt nằm trên chân mày. Trên "
                             f"{t.auto_child_forehead:g} là tỉ lệ trẻ em."),
        "eye_ratio": _E(g["eye_w_over_face_w"], "",
                        f"Bề rộng mắt chia bề rộng mặt. Trên {t.auto_child_eye:g} là tỉ lệ "
                        f"trẻ em."),
        "child_score": _E(child_score, "", "Trung bình ba tỉ lệ trên. Từ 0.5 là trẻ em."),
        "ridge_lower_face": _E(ridge_age, "×",
                               f"Mật độ nếp nhăn nông ở nửa dưới khuôn mặt, tính theo BỘI SỐ "
                               f"mức nền của da trẻ. Trên {t.auto_elderly_ridge:g} lần là mức "
                               f"của người lớn tuổi."
                               + (" KHÔNG DÙNG ĐƯỢC: vùng đo bị che." if age_blocked else "")),
        "elderly_score": _E(elderly_score, "", "Từ 0.5 là lớn tuổi."),
        "beard_darkness": _E(m["beard_dark"], "L*",
                             f"Gò má sáng hơn vùng ria-cằm bao nhiêu (phân vị 75). Trên "
                             f"{t.auto_beard_dark:g} là có râu."),
        "beard_texture": _E(m["beard_tex"], "×",
                            f"Độ ráp vùng ria-cằm so với gò má. Trên {t.auto_beard_texture:g} "
                            f"là có râu. Phải đạt CẢ hai điều kiện râu mới được tính."),
        "brow_thickness": _E(g["brow_thick"], "ipd",
                             f"Bề dày chân mày. Trên {t.auto_brow_thick:g} nghiêng về nam. "
                             f"Manh mối phụ, trọng số {w_brow:g}, vì kẻ chân mày làm sai lệch."),
        "male_score": _E(male_score, "",
                         f"Từ {t.auto_male_needs:g} là nam. Ngưỡng đặt cao vì manh mối hình "
                         f"học của giới tính bị tư thế chụp nuốt gần hết."),
        "occlusion": _E(m["age_occlusion"], "",
                        f"Phần vùng đo tuổi bị tóc, tay hoặc vật che phủ. Trên "
                        f"{t.auto_occlusion_max:g} thì số đo tuổi bị bỏ."),
    }

    return {"subject": subject, "confidence": round(float(np.clip(conf, 0.0, 1.0)), 3),
            "evidence": evidence}


# =================================================================================================
# Chọn số
# =================================================================================================


# =================================================================================================
# Màu tự động — não của nút AUTO COLOR
# =================================================================================================

#: Giới hạn của gợi ý màu. CỐ Ý HẸP hơn nhiều so với thang thanh trượt (±100 / ±5 EV): auto là
#: điểm BẮT ĐẦU, không phải câu trả lời, và một gợi ý kéo temperature tới 80 gần như chắc chắn
#: là phép đo hỏng (ước lượng từ nhầm vùng) chứ không phải bức ảnh lệch tới mức đó thật.
AUTO_TEMP_MAX = 40.0
AUTO_TINT_MAX = 40.0
AUTO_EV_MAX = 1.0


#: Mốc màu da chuẩn của studio, đo bằng TRUNG VỊ a*/b* vùng da trên bốn ảnh đã cân đúng:
#:
#:      a* = 16.25 · 15.56 · 16.81 · 15.38   →  16.0  (lệch chuẩn 0.57)
#:      b* = 12.41 · 10.73 · 10.28 · 11.83   →  11.3  (lệch chuẩn 0.85)
#:
#: Độ chụm dưới 1 đơn vị Lab giữa các buổi chụp khác nhau là thứ khiến mỏ neo này dùng được —
#: trong khi ám màu nhân tạo t=−35 kéo b* đi những 6 đơn vị. Đây là mốc CỦA STUDIO NÀY (một
#: người mẫu, một kiểu makeup); studio khác thì phải đo lại — ứng viên cho một núm Control
#: Center về sau.
AUTO_SKIN_AB = (16.0, 11.3)

#: Vùng chết: gợi ý dưới ngưỡng này coi như 0. Ảnh đã cân đúng đo ra 2–6 đơn vị quanh mốc do
#: khác biệt tự nhiên giữa các buổi chụp — "sửa" phần đó là auto tự tiêm một ám màu ngẫu nhiên
#: vào ảnh đúng, phá lòng tin nhanh hơn mười lần so với không gợi ý gì.
AUTO_WB_DEADBAND = 7.0


def suggest_color(bgr: np.ndarray, mc=None) -> dict[str, float]:
    """
    Đề xuất cân bằng trắng + phơi sáng, NEO VÀO DA. KHÔNG NÉM — hỏng thì trả toàn 0.

    ==========================================================================================
    HAI BẢN TRƯỚC DÙNG THỐNG KÊ TOÀN CẢNH VÀ ĐỀU HỎNG — GHI LẠI ĐỂ KHÔNG AI THỬ LẠI
    ==========================================================================================
    · White-patch lọc "gần trung tính": phông hồng-trắng THẬT của studio (BGR 255/228/227) lọt
      lưới và bị coi là ám hồng → gợi ý tint −29.5 cho ảnh không sai gì; còn ảnh ám lạnh thật
      thì mọi pixel sáng vượt ngưỡng lọc → bộ chọn rỗng → trả 0 đúng lúc cần lên tiếng.
    · White-patch không lọc + shades-of-grey (Minkowski p=6) + cổng đồng thuận: vẫn bị nội dung
      ảnh chi phối — tint ghim −40 trên ảnh đúng, ám lạnh trên ảnh 03062026 ra −38.2 (NGƯỢC
      dấu). Thống kê toàn cảnh giả định "trung bình cảnh là xám"; một studio phông hồng chụp
      người là vi phạm giả định đó ở mọi pixel.

    ==========================================================================================
    NEO VÀO DA, GIẢI NEWTON TRÊN ĐÚNG MÔ HÌNH GAIN
    ==========================================================================================
    Da là mảng màu ổn định nhất của ảnh chân dung studio (số đo ở `AUTO_SKIN_AB`). Lấy trung vị
    màu da ở TUYẾN TÍNH, rồi giải hệ 2 ẩn (t, g) sao cho sau khi đi qua ĐÚNG công thức gain của
    `color.white_balance` (kể cả bước chuẩn hoá độ sáng), a*/b* của màu đó về mốc studio.
    Newton 2×2 với Jacobian số, trên MỘT màu duy nhất — vài chục phép tính, hội tụ 3–4 vòng.

    Giải trên đúng mô hình nghĩa là vòng KÍN theo cấu tạo: ảnh bị ám bằng chính white_balance
    thì nghiệm là phép đảo chính xác. `test_auto_color.py` ghim tính chất đó bằng số.
    """
    out = {"temperature": 0.0, "tint": 0.0, "exposure": 0.0}
    try:
        if bgr is None or bgr.ndim != 3 or bgr.size == 0 or mc is None:
            return out
        h, w = bgr.shape[:2]
        skin = np.asarray(getattr(mc, "skin"), dtype=np.float32)
        if skin.shape[:2] != (h, w):
            skin = cv2.resize(skin, (w, h), interpolation=cv2.INTER_LINEAR)
        pick = skin > 0.6
        if int(pick.sum()) < 400:
            return out

        lin = to_linear(np.clip(bgr.astype(np.float32), 0.0, 1.0))
        skin_lin = np.array([float(np.median(lin[..., c][pick])) for c in range(3)],
                            dtype=np.float32)

        # Lõi Newton dùng chung với ống hút (HM-RT-01) — đích ở đây là mốc da của studio.
        t_fix, g_fix = _giai_wb(skin_lin, AUTO_SKIN_AB)
        if not (np.isfinite(t_fix) and np.isfinite(g_fix)):
            return out
        if abs(t_fix) < AUTO_WB_DEADBAND and abs(g_fix) < AUTO_WB_DEADBAND:
            t_fix = g_fix = 0.0
        out["temperature"] = float(np.clip(t_fix, -AUTO_TEMP_MAX, AUTO_TEMP_MAX))
        out["tint"] = float(np.clip(g_fix, -AUTO_TINT_MAX, AUTO_TINT_MAX))

        # ── phơi sáng: chỉ sửa khi TRUNG VỊ DA lệch rõ khỏi dải chuẩn, kéo về MÉP dải ──────
        # `color.luminance` thay hằng `_LUMA_BGR_LIN` cũ (HM-RT-01) — cùng giá trị, một tên.
        lum = color.luminance(lin)
        med = float(np.median(lum[pick]))
        lo_t, hi_t = 0.15, 0.52     # ≈ 0.46–0.75 gamma: từ low-key tới high-key của studio này
        target_ev = None
        if med < lo_t * 0.92:
            target_ev = lo_t
        elif med > hi_t * 1.08:
            target_ev = hi_t
        if target_ev is not None and med > 1e-4:
            ev = float(np.log2(target_ev / med))
            out["exposure"] = float(np.clip(round(ev / 0.05) * 0.05, -AUTO_EV_MAX, AUTO_EV_MAX))
    except Exception:
        return {"temperature": 0.0, "tint": 0.0, "exposure": 0.0}
    return out


def _gamma1(c: np.ndarray) -> np.ndarray:
    """sRGB gamma cho MỘT màu 1×1×3 — không đi qua `core.gamma`/pmap vì nó chia band theo hàng."""
    x = np.clip(c, 0.0, 1.0)
    lo = x <= 0.0031308
    return np.where(lo, x * 12.92, 1.055 * np.power(x, 1.0 / 2.4) - 0.055).astype(np.float32)


# =================================================================================================
# BỘ GIẢI CÂN BẰNG TRẮNG — một lõi cho Tự cân màu (đích = da) và ống hút (đích = xám)
# =================================================================================================
#
# Tách khỏi thân `suggest_color` (HM-RT-01), KHÔNG đổi một phép tính: lưới Newton, bước sai phân,
# giảm chấn, trần ±60 của Tự cân màu đi nguyên sang đây; mốc chụp trước/sau khi tách (bốn ảnh demo ×
# sáu ám) cho cùng từng bit.
# Ống hút gọi cùng lõi với đích a* = b* = 0 và trần ±100 — trần của chính thanh trượt.

#: Trần của thanh Nhiệt/Sắc — `core.bipolar` kẹp đúng chỗ này. Bộ giải chạm trần thì đạo hàm
#: phía ngoài bằng 0 (thanh không đi xa hơn được), nên bước sai phân ở sát trần phải quay vào trong.
_WB_TRAN = 100.0


#: sRGB tuyến tính (D65) → XYZ, cột theo thứ tự BGR của OpenCV. Điểm trắng lấy bằng TỔNG HÀNG của
#: chính ma trận (không gõ số D65 riêng): R = G = B ⇔ a* = b* = 0 đúng tuyệt đối, không lệch vài
#: phần nghìn vì hai bộ hằng làm tròn khác nhau.
_BGR2XYZ = np.array([[0.180423, 0.357580, 0.412453],
                     [0.072169, 0.715160, 0.212671],
                     [0.950227, 0.119193, 0.019334]], dtype=np.float64)
_TRANG_XYZ = _BGR2XYZ.sum(axis=1)


def _ab64(c_lin: np.ndarray) -> np.ndarray:
    """a*/b* float64 CHÍNH XÁC của một màu tuyến tính (BGR, 3 số) — không qua bảng tra của cv2."""
    xyz = (_BGR2XYZ @ np.asarray(c_lin, dtype=np.float64)) / _TRANG_XYZ
    d = 6.0 / 29.0
    f = np.where(xyz > d ** 3, np.cbrt(xyz), xyz / (3.0 * d * d) + 4.0 / 29.0)
    return np.array([500.0 * (f[0] - f[1]), 200.0 * (f[1] - f[2])], dtype=np.float64)


def _ab_sau_wb(mau_lin: np.ndarray, t_: float, g_: float, *, chinh_xac: bool = False) -> np.ndarray:
    """a*/b* của MỘT màu tuyến tính sau khi đi qua thanh WB (t_, g_) — đúng đường ảnh thật đi:
    `color.wb_gain` (kể cả chuẩn hoá độ sáng và kẹp ±100) → kẹp 0..1 → Lab.

    `chinh_xac=False` (Tự cân màu, NGUYÊN hành vi cũ): gamma → `cv2` Lab float — nhanh, nhưng
    lượng tử theo bảng tra, nên nghiệm chỉ đúng tới vài đơn vị thanh trượt (đủ cho mốc da ±8).
    `chinh_xac=True` (ống hút): `_ab64` trên chính màu tuyến tính — đo 24/09, đích xám: cv2 để lọt
    lệch Sắc tới 1,8 đơn vị ở xám 18 % và hai ca tối trôi sang nghiệm lạ (+13,5/+16,0); `_ab64`
    kéo cả hai về dưới 0,5 (`tests/test_wb_pick.py`)."""
    gain = color.wb_gain(t_, g_)
    c = np.clip(mau_lin if gain is None else mau_lin * gain, 0.0, 1.0)
    if chinh_xac:
        return _ab64(c)
    lab = to_lab(_gamma1(c[None, None, :]))
    return lab[0, 0, 1:3].astype(np.float64)


def _giai_wb(mau_lin: np.ndarray, dich_ab, *, vong: int = 5, tran: float = 60.0,
             dung: float = 0.10, chinh_xac: bool = False) -> tuple[float, float]:
    """
    Tìm (Nhiệt, Sắc) để màu tuyến tính `mau_lin` (BGR, 3 số) sau thanh WB có a*/b* = `dich_ab`.

    Newton 2×2 với Jacobian số, trên MỘT màu — vài chục phép tính. `tran` kẹp nghiệm mỗi vòng
    (Tự cân màu ±60, ống hút ±100); `vong`/`dung` là số vòng tối đa và ngưỡng dừng theo đơn vị Lab;
    `chinh_xac` chọn thước Lab — xem `_ab_sau_wb`. Có thể trả NaN khi đầu vào hỏng — người gọi
    kiểm `isfinite`.
    """
    target = np.array(dich_ab, dtype=np.float64)
    tg = np.zeros(2)
    # `eps = 4`: Lab của OpenCV lượng tử ở 1/64, nên đạo hàm số với bước 1 đơn vị slider
    # gãy về 0 ngay khi tới GẦN nghiệm — đo được ma trận suy biến ở vòng 3 với f0 còn 1.4.
    # Bước 4 đơn vị cho hiệu ~0.4–1.2 đơn vị Lab, thừa xa mức lượng tử.
    #
    # `pinv` có giảm chấn thay cho `solve`, và khi hỏng thì GIỮ nghiệm đang có chứ không
    # trả 0: bản đầu trả 0 ở nhánh LinAlgError và toàn bộ ước lượng câm lặng dù Newton đã
    # đi tới +30/+35 — đúng nghiệm, chỉ chết ở bước cuối.
    for _ in range(vong):
        f0 = _ab_sau_wb(mau_lin, tg[0], tg[1], chinh_xac=chinh_xac) - target
        if float(np.abs(f0).max()) < dung:
            break
        # Sát trần ±100 thì sai phân LÙI: đi tiến là hỏi thanh trượt ở chỗ nó không tới được, và
        # đạo hàm đo được bằng một nửa đạo hàm thật. Tự cân màu (trần ±60) không bao giờ vào nhánh
        # này — nghiệm của nó giữ nguyên từng bit.
        e0 = 4.0 if tg[0] + 4.0 <= _WB_TRAN else -4.0
        e1 = 4.0 if tg[1] + 4.0 <= _WB_TRAN else -4.0
        j00 = (_ab_sau_wb(mau_lin, tg[0] + e0, tg[1], chinh_xac=chinh_xac) - target - f0) / e0
        j01 = (_ab_sau_wb(mau_lin, tg[0], tg[1] + e1, chinh_xac=chinh_xac) - target - f0) / e1
        J = np.stack([j00, j01], axis=1)
        JtJ = J.T @ J + 1e-4 * np.eye(2)
        step_v = np.linalg.pinv(JtJ) @ (J.T @ -f0)
        if not np.isfinite(step_v).all():
            break
        tg = np.clip(tg + step_v, -tran, tran)
    return float(tg[0]), float(tg[1])


def auto_params(bgr: np.ndarray, face: Face, mc, t: EngineTuning | None = None,
                m: dict[str, Any] | None = None) -> RetouchParams:
    """
    Bộ tham số đề xuất cho một khuôn mặt: nạp preset theo nhóm chủ thể rồi co giãn theo ảnh.

    Mỗi nhóm slider bám vào MỘT đại lượng đo được, và chỉ một:

        blemish_amount   mật độ đốm trên IPD² da
        unify_face       độ lệch chuẩn a*/b* trong vùng da
        reduce_shine     tỉ lệ diện tích bóng dầu
        dark_circles     chênh L* giữa gò má và vùng dưới mắt
        10 slider nếp nhăn   mật độ ridge nông của CHÍNH vùng slider đó phụ trách

    Ánh xạ một-một là có chủ ý. Trộn nhiều số đo vào một slider thì khi kết quả sai không ai
    lần ra được vì sao, và người dùng mất khả năng đoán trước công cụ sẽ làm gì.

    MỌI GIÁ TRỊ ĐỀU BỊ KẸP TRONG KHOẢNG QUANH PRESET NỀN. Đây là ràng buộc quan trọng nhất của
    cả hàm: một ảnh da đã đẹp không được phép bị chỉnh mạnh chỉ vì phép đo lệch, và một ảnh da
    xấu không được phép kéo thanh trượt lên 100. Preset nền là ý kiến của người dựng preset về
    "mức can thiệp đúng cho nhóm người này"; phần đo đạc chỉ được nhích quanh ý kiến đó, không
    được thay thế nó.
    """
    t = t or DEFAULT
    m = m if m is not None else measure(bgr, face, mc, t)
    cls = classify_subject(bgr, face, mc, t, m)

    p = preset_for(cls["subject"])
    p.subject = cls["subject"]

    # ── màu: cân bằng trắng + phơi sáng ──────────────────────────────────────────────────
    # Ba trường này trước đây LUÔN là mặc định trong bộ đề xuất, và nút AUTO COLOR nối vào một
    # bộ đề xuất toàn mặc định là một nút không làm gì — lý do nó chưa từng được thêm vào UI.
    cs = suggest_color(bgr, mc)
    p.color.temperature = cs["temperature"]
    p.color.tint = cs["tint"]
    p.color.exposure = cs["exposure"]

    # ── khuyết điểm ──────────────────────────────────────────────────────────────────────
    p.blemish.blemish_amount = _apply_gain(
        p.blemish.blemish_amount, _gain(m["spot_density"], t.auto_blemish_ref, t), t)

    # ── tông da ──────────────────────────────────────────────────────────────────────────
    p.tone.unify_face = _apply_gain(
        p.tone.unify_face, _gain(m["chroma_sd"], t.auto_unify_ref, t), t)

    # ── bóng dầu ─────────────────────────────────────────────────────────────────────────
    p.blemish.reduce_shine = _apply_gain(
        p.blemish.reduce_shine, _gain(m["shine"], t.auto_shine_ref, t), t)

    # ── quầng thâm ───────────────────────────────────────────────────────────────────────
    p.blemish.dark_circles = _apply_gain(
        p.blemish.dark_circles, _gain(m["dark_dL"], t.auto_dark_ref, t), t)

    # ── nếp nhăn: từng vùng một ──────────────────────────────────────────────────────────
    # Vùng bị che thì GIỮ NGUYÊN giá trị preset. Đây không phải phòng xa lý thuyết: trong bốn
    # ảnh mẫu có một sợi dây chuyền vắt ngang vùng cổ (mật độ ridge 0.019, gấp 13 lần nền) và
    # hai nắm tóc vắt ngang vùng giữa hai chân mày (0.006 và 0.008, gấp 18-24 lần nền). Tin vào
    # ba con số đó là kéo thanh trượt lên vì một thứ không nằm trên da người ta.
    for slider, zone in SLIDER_ZONE.items():
        base = float(getattr(p.wrinkle, slider, 0.0))
        if m["occlusion_excess"].get(zone, 0.0) > float(t.auto_occlusion_max):
            continue
        rel = m["ridge_rel"].get(zone, float("nan"))
        if not np.isfinite(rel):
            continue
        # `rel` đã là bội số của mức nền, nên mức tham chiếu ở đây đúng bằng 1.0.
        # RÀNG BUỘC THANG LỰC: gain phải nhân trên thang CŨ (tuyến tính với lực hiệu dụng)
        # rồi quy đổi về thang mới — xem khối chú thích `_wrinkle_cu_sang_moi`. Preset nền
        # trong params.py lưu giá trị ĐÃ quy đổi nên nghịch đảo trước khi tính; nhờ vậy
        # kẹp [auto_gain_lo, auto_gain_hi] và `wake` giữ nguyên ngữ nghĩa đã cân trước W.
        base_cu = _wrinkle_moi_sang_cu(base, slider)
        s_cu = _apply_gain(base_cu, _gain(rel, 1.0, t), t, wake=t.auto_wrinkle_wake)
        setattr(p.wrinkle, slider, _wrinkle_cu_sang_moi(s_cu, slider))

    return p


def analyze(bgr: np.ndarray, face: Face, mc, t: EngineTuning | None = None) -> dict[str, Any]:
    """
    Một lượt đo → nhóm chủ thể, bằng chứng, và bộ tham số. Đường vào cho service.

    Gộp làm một hàm vì cả ba thứ đều sinh ra từ CÙNG một lượt đo, và gọi tách ra sẽ chạy Frangi
    với dò đốm hai lần cho một cú bấm nút.
    """
    t = t or DEFAULT
    m = measure(bgr, face, mc, t)
    cls = classify_subject(bgr, face, mc, t, m)
    p = auto_params(bgr, face, mc, t, m)
    return {"subject": cls["subject"], "confidence": cls["confidence"],
            "evidence": cls["evidence"], "measurements": m, "params": p}
