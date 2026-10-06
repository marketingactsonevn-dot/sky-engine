"""
Dodge & Burn tự động — làm đều sắc độ (`even`) và tạo khối (`sculpt`).

=================================================================================================
VÌ SAO HAI PHÉP NÀY NẰM CHUNG MỘT FILE
=================================================================================================
Chúng là CÙNG MỘT thao tác của thợ retouch: vẽ lên một lớp xám 50%, chỗ nào muốn sáng thì tô
trắng, chỗ nào muốn tối thì tô đen. Khác nhau ở chỗ lấy bản đồ tô ở đâu:

    even    →  bản đồ ĐO ĐƯỢC từ chính khuôn mặt (mảng đỏ, mảng thâm, bóng loang)
    sculpt  →  bản đồ CÓ SẴN theo giải phẫu (viền hàm, cánh mũi, vùng T, dưới mắt)

Cả hai đều là dodge & burn TẦN SỐ THẤP. Đó là điểm mấu chốt: mọi thứ ở đây chỉ đụng vào biến
thiên chậm của độ sáng. Lỗ chân lông, sợi tơ, hạt nhiễu nằm ở tần số cao và đi qua nguyên vẹn —
không phải vì ta cẩn thận tránh chúng, mà vì trường hiệu chỉnh trơn tới mức không thể chạm tới.

=================================================================================================
BIÊN ĐỘ TÍNH BẰNG L*, KHÔNG PHẢI "HỆ SỐ NHÂN"
=================================================================================================
Dodge & burn quá tay ra mặt "trang điểm sân khấu" — và ranh giới đó rất hẹp. Cách duy nhất để
canh được nó là đo bằng đơn vị mà mắt người cảm nhận tuyến tính: L* trong Lab. Kinh nghiệm thợ
ảnh: khối mặt đẹp nằm trong khoảng 4–6 L*; quá 8 L* là thấy ngay "được vẽ lên".

Nên mọi phép ở đây làm THẲNG trên kênh L của Lab, và có trần cứng tính bằng L*. Không dùng
blend mode Multiply/Screen của Photoshop vì biên độ của chúng phụ thuộc độ sáng nền, không đo
được, và ở vùng tối thì vọt lên gấp đôi.

CÁCH ĐỔI "hệ số" THÀNH L*: nhân độ sáng tuyến tính Y với (1+g) tương đương một phép AFFINE trên
L*, vì L* = 116·(Y/Yn)^(1/3) − 16 trong toàn dải da:

    L' = (L + 16)·(1+g)^(1/3) − 16

Nhờ đẳng thức này, `sculpt_contour_gain = 0.16` KHÔNG phải một con số tuỳ tiện — nó là "burn 16%
độ sáng", đúng thứ thợ retouch nghĩ trong đầu. Đo trên bốn ảnh mẫu ở slider 100/100/100: đỉnh
burn 5.2–5.8 L*, đỉnh dodge 4.0–4.1 L*. Ở preset nữ mặc định (even 40, sculpt 25) toàn bộ thay
đổi nằm trong ±3.1 L*.
"""

from __future__ import annotations

import cv2
import numpy as np

from .core import blur, from_lab, norm, px, to_lab
from .landmarks import Face
from .masks import MaskCache, spec_for

# --------------------------------------------------------------------------------------
# Mặc định tạm cho các núm CHƯA có trong tuning.py.
#
# Đọc qua `getattr(t, ...)` để module chạy được với tuning.py hiện tại, và tự dùng giá trị
# của Control Center ngay khi các trường này được thêm vào `EngineTuning`. Xem báo cáo cuối
# nhiệm vụ — sáu núm này cần được đưa vào tuning.py, nhóm "Dodge & Burn".
# --------------------------------------------------------------------------------------

_EVEN_KNEE = 10.0          # L*  — độ lệch coi là "mảng loang" chứ không phải "khối sáng của mặt"
_EVEN_BASE_RADIUS = 0.55   # ipd — thang đo của ÁNH SÁNG trên mặt, cỡ nửa bề ngang khuôn mặt
_EVEN_KEEP_LIGHT = 0.85    # tỉ lệ — giữ lại bao nhiêu phần khối sáng-tối của đèn
_SCULPT_BLUR = 0.55        # ipd — làm mềm lớp D&B để ra ánh sáng chứ không ra vệt
_SCULPT_NOSE_SIDE = 0.45   # tỉ lệ — bề rộng dải tối chạy dọc hai bên sống mũi
_SCULPT_MAX_L = 6.0        # L*  — trần cứng. Quá đây là mặt trang điểm sân khấu.

# KHÔNG phải núm tuning — đây là chi tiết hiệu năng thuần tuý, và nó KHÔNG đổi kết quả.
# Lớp dodge & burn là một trường cực trơn (xem `_soft_field`), nên tính nó ở độ phân giải mà
# khuôn mặt chỉ còn ngần này pixel IPD rồi phóng lên là đủ chính xác tới ~0.01 L*, trong khi
# nhân Gauss 0.55·IPD ở ảnh 45 MP thì kernel lên tới 1200px.
_FIELD_IPD = 72.0


def _knob(t, name: str, fallback: float) -> float:
    v = getattr(t, name, None)
    return fallback if v is None else float(v)


# --------------------------------------------------------------------------------------
# Tiện ích dùng chung
# --------------------------------------------------------------------------------------


def _masked_lowpass(x: np.ndarray, m: np.ndarray, radius: int) -> np.ndarray:
    """
    Lọc thông thấp CHỈ TÍNH TRÊN vùng mask (normalized convolution).

    Blur thẳng kênh L rồi lấy hiệu là sai ở đúng chỗ quan trọng nhất: sát chân tóc và viền hàm,
    nhân Gaussian bán kính lớn hút cả tóc đen lẫn phông nền vào trung bình. Kết quả là engine
    tưởng dải da sát chân tóc bị tối, rồi dodge nó lên — ra một quầng sáng viền quanh mặt, đúng
    kiểu lỗi "halo" mà ai cũng nhận ra.

    Chia hai lần blur khắc phục triệt để: tử số là tổng có trọng số của các pixel DA, mẫu số là
    tổng trọng số. Pixel ngoài da không đóng góp vào cả hai.
    """
    num = blur(x * m, radius)
    den = blur(m, radius)
    return num / np.maximum(den, 1e-4)


def _soft_field(field: np.ndarray, ipd: float, k: float) -> np.ndarray:
    """
    Biến một mask hình học thành một trường ÁNH SÁNG: blur rất mạnh, bán kính `k` theo IPD.

    HAI CÁI BẪY ở đây, và cái thứ hai là lý do hàm này tồn tại.

    Bẫy 1 — `core.blur` nhận KÍCH THƯỚC KERNEL, không phải sigma. OpenCV suy sigma ≈ 0.15·kernel
    khi sigma=0. Nên "bán kính 0.07·IPD" thực ra chỉ là sigma 0.01·IPD — gần như không làm mềm
    gì cả. Bản đầu tiên của module này dùng đúng con số đó, và bản đồ D&B in ra vẫn còn nguyên
    mép thẳng của đa giác viền mặt 140 cạnh, cùng cái lỗ hình lông mày khoét giữa vùng T. Trông
    y như ai đó dán hình lên mặt. Phải để 0.55 mới ra sigma ≈ 0.08·IPD, tức đủ để mọi mép biến
    mất và chỉ còn gradient.

    Bẫy 2 — kernel 0.55·IPD trên ảnh gốc là kernel 1200px (IPD ở 45 MP cỡ 2200px). Gaussian tách
    được nên vẫn chạy, nhưng tốn vô ích: trường này trơn tới mức lấy mẫu ở IPD 72px đã thừa
    chính xác. Nên hạ mẫu, blur, rồi phóng lên. Làm vậy còn khiến kết quả BỚT phụ thuộc độ phân
    giải chứ không hơn, vì phép blur luôn chạy ở đúng một tỉ lệ.
    """
    h, w = field.shape[:2]
    s = min(1.0, _FIELD_IPD / max(ipd, 1e-3))
    if s > 0.9:
        return blur(field, px(ipd, k))

    sw, sh = max(16, int(round(w * s))), max(16, int(round(h * s)))
    small = cv2.resize(field, (sw, sh), interpolation=cv2.INTER_AREA)
    small = blur(small, px(ipd * s, k))
    return cv2.resize(small, (w, h), interpolation=cv2.INTER_LINEAR)


def _masked_lowpass_soft(x: np.ndarray, m: np.ndarray, ipd: float, k: float) -> np.ndarray:
    """Như `_masked_lowpass` nhưng cho bán kính RẤT lớn — tính ở độ phân giải thấp cho nhanh."""
    return _soft_field(x * m, ipd, k) / np.maximum(_soft_field(m, ipd, k), 1e-4)


def _gain_to_delta_l(lab_l: np.ndarray, gain: np.ndarray) -> np.ndarray:
    """
    Đổi "hệ số nhân độ sáng" thành mức dịch L*.

    `gain` dương = dodge, âm = burn. Xem phần đầu file: nhân Y với (1+g) là affine trên L*,
    nên mức dịch tỉ lệ với (L+16) — tức là ở vùng sáng dịch nhiều hơn vùng tối một chút, đúng
    hành vi của D&B thật và khác hẳn phép cộng đều.
    """
    k = np.cbrt(np.maximum(1.0 + gain, 1e-4))
    return (lab_l + 16.0) * (k - 1.0)


# --------------------------------------------------------------------------------------
# EVEN — làm đều sắc độ
# --------------------------------------------------------------------------------------


def even(bgr: np.ndarray, face: Face, p, t, mc: MaskCache) -> np.ndarray:
    """
    "Even (Dodge & Burn)" — xoá mảng đỏ, mảng thâm, bóng loang; KHÔNG chạm lỗ chân lông.

    Bốn bước:
      1. Lọc thông thấp kênh L trong vùng da, bán kính `t.even_radius` (theo IPD) → bản đồ
         mảng loang. Chi tiết nhỏ hơn bán kính này biến mất khỏi bản đồ, nên không bao giờ
         bị hiệu chỉnh. Đây là toàn bộ lý do lỗ chân lông an toàn.
      2. Dựng MỐC để so.
      3. Bù ngược độ lệch so với mốc, có chọn lọc theo biên độ.
      4. Chỉ động vào kênh L, trong vùng da.

    BƯỚC 2 LÀ CHỖ CẢ PHÉP NÀY THÀNH HAY BẠI.

    Mốc hiển nhiên là TRUNG VỊ L của vùng da (trung vị chứ không phải trung bình: một vệt bóng
    dầu hay một mảng tóc lọt mask đủ kéo trung bình lệch vài L*, và khi đó cả khuôn mặt bị
    dodge/burn sai hướng — trung vị miễn nhiễm). Nhưng chỉ dùng trung vị thì SAI, và đo được:

        bản đầu tiên viết theo cách đó làm std độ sáng vùng da giảm 7%, nghe thì tốt — nhưng
        tách riêng ra thì 5 điểm phần trăm trong đó đến từ việc ÉP PHẲNG khối sáng của đèn
        softbox, còn mảng loang cục bộ chỉ giảm 0.7–3.6%. Trên hai trong bốn ảnh mẫu, mảng
        loang cục bộ còn TĂNG ở mức 100.

    Vì sao: độ lệch được đo so với một hằng số toàn cục, nên một đốm thâm nằm trên nửa mặt tối
    có độ lệch tổng −16 L* → bị hàm trọng số coi là "bóng đổ" và bỏ qua, trong khi một mảng da
    hoàn toàn bình thường ở nửa sáng lệch +3 L* thì bị bù sạch. Phép này hoá ra làm đúng ngược
    thứ nó phải làm ở đúng nửa mặt cần nó nhất.

    Sửa đúng: mốc phải là CHÍNH ÁNH SÁNG TRÊN MẶT, tức bản thông thấp ở thang lớn hơn hẳn
    (`even_base_radius` ≈ nửa bề ngang khuôn mặt). Hiệu của hai lớp thông thấp là một bộ lọc
    THÔNG DẢI: nó chỉ chứa thứ có kích thước giữa "lỗ chân lông" và "nửa khuôn mặt" — đúng
    định nghĩa của mảng đỏ, mảng thâm, bóng loang, và không chứa gì khác.

    `even_keep_light` quyết định giữ lại bao nhiêu phần khối sáng của đèn: 1.0 = thông dải
    thuần, đèn giữ nguyên tuyệt đối; 0.0 = quay về bản chỉ-trung-vị. Mặc định 0.85 — chủ yếu
    giữ đèn, chừa 15% để mặt vẫn được cân bằng đôi chút giữa hai bên. Phần cân bằng tông toàn
    cục là việc của `SkinToneParams.unify_face`, không phải của phép này.

    BƯỚC 3 — vì sao có hàm trọng số Gauss thay vì kẹp biên độ:

        corr = dev · exp(−½·(dev/knee)²)

    Kẹp biên độ (clip) để lại một đường gờ ở đúng chỗ chạm trần. Hàm Gauss thì trơn khắp nơi,
    và tiện lợi hơn: nó có cực đại tại knee/√e, nên biên độ hiệu chỉnh TỰ CHẶN ở 0.607·knee
    ≈ 6 L* mà không cần trần cứng nào. Ánh xạ dev ↦ dev − corr đơn điệu không giảm, nên không
    bao giờ đảo thứ tự sáng-tối của hai vùng cạnh nhau.
    """
    amt = norm(getattr(p, "even", 0.0))
    if amt <= 0.0:
        return bgr.copy()

    skin = mc.skin
    sel = skin > 0.5
    if not sel.any():
        return bgr.copy()

    lab = to_lab(bgr)
    lum = lab[:, :, 0]

    low = _masked_lowpass(lum, skin, px(face.ipd, t.even_radius))
    base = _masked_lowpass_soft(lum, skin, face.ipd,
                                _knob(t, "even_base_radius", _EVEN_BASE_RADIUS))

    keep = float(np.clip(_knob(t, "even_keep_light", _EVEN_KEEP_LIGHT), 0.0, 1.0))
    med = float(np.median(lum[sel]))
    dev = low - (med + (base - med) * keep)

    knee = max(1e-3, _knob(t, "even_knee", _EVEN_KNEE))
    corr = dev * np.exp(-0.5 * (dev / knee) ** 2)

    lab[:, :, 0] = np.clip(lum - corr * (amt * skin), 0.0, 100.0)
    return from_lab(lab)


# --------------------------------------------------------------------------------------
# SCULPT — tạo khối
# --------------------------------------------------------------------------------------


def _nose_sides(face: Face, t, mc: MaskCache) -> np.ndarray:
    """
    Hai dải chạy dọc CÁNH mũi — không có sẵn trong `REGIONS` nên dựng tại chỗ.

    `REGIONS['nose']` là một ellipse đặc phủ cả sống mũi. Burn nguyên khối đó thì mũi bị bẹt đi,
    ngược hẳn thứ ta muốn: sống mũi phải SÁNG (việc của `tzone`), chỉ hai bên mới tối. Nên lấy
    toạ độ mặt-chuẩn và dựng một dải Gauss bám quanh đường |u| = bán kính ngang của ellipse, tức
    đúng mép mũi, rồi giới hạn theo chiều dọc trong phạm vi mũi.

    Toàn bộ tính trên `mc.grid` — lưới mặt-chuẩn đã cache — nên không có phép nào chạy lại.
    """
    def build() -> np.ndarray:
        gu, gv = mc.grid
        cu, cv_, ru, rv, _ = spec_for(mc.face, "nose")
        u = np.abs(gu - cu) / max(ru, 1e-6)
        v = (gv - cv_) / max(rv, 1e-6)

        width = max(1e-3, _knob(t, "sculpt_nose_side", _SCULPT_NOSE_SIDE))
        band = np.exp(-0.5 * ((u - 1.0) / width) ** 2)

        # Cửa sổ dọc: đầy đủ trong thân mũi, tắt dần ở hai đầu. Không dùng ellipse vì dải phải
        # chạy hết chiều cao mũi với bề rộng đều, chứ không thắt lại ở hai đầu.
        s = np.clip(2.0 * (1.0 - np.abs(v)), 0.0, 1.0)
        vert = s * s * (3.0 - 2.0 * s)

        return (band * vert * mc.clip_mask).astype(np.float32)

    return mc._memo(f"dodgeburn:nose_sides:{_knob(t, 'sculpt_nose_side', _SCULPT_NOSE_SIDE)}",
                    build)


#: Regions of the TWO Sculpt strokes — declared here, outside the function body, because makeup
#: reads the SAME table ("one single shading system"). Changing the table changes both paths, and
#: there is no way for them to drift apart — that is the point of pulling it out.
DODGE_REGIONS = ("tzone", "undereye_l", "undereye_r")
BURN_REGIONS = ("jaw_l", "jaw_r")


def _raw_field(face: Face, t, mc: MaskCache, names: tuple[str, ...],
               extra_key: str, extra) -> np.ndarray:
    """
    Trường trọng số THÔ của một nét D&B: hợp các vùng → `_soft_field`. CHƯA nhân rào oval.

    `maximum` chứ không phải cộng: hai vùng cạnh nhau (hàm trái giáp cằm, vùng T giáp dưới
    mắt) chồng lấn ở rìa, và cộng ở đó ra một điểm nóng đậm gấp đôi phần còn lại.

    Memo trong `mc` — trường này chỉ phụ thuộc ẢNH + MẶT + núm `sculpt_blur`, đúng hợp đồng
    MaskCache. Trước đợt 2 nó được dựng lại mỗi lần `sculpt` chạy; giờ hai người dùng
    (`sculpt` và `makeup._sculpt_color`) chia nhau một bản, nên bật cả hai nhóm KHÔNG tốn
    gấp đôi. Khoá gồm `k` vì đổi núm trong Control Center phải ra trường mới.
    """
    k = _knob(t, "sculpt_blur", _SCULPT_BLUR)

    def build() -> np.ndarray:
        w = extra() if extra is not None else np.zeros(mc.shape, np.float32)
        for n in names:
            w = np.maximum(w, mc.region(n))
        return _soft_field(w, face.ipd, k)

    return mc._memo(f"dodgeburn:raw:{extra_key}:{'+'.join(names)}:{k}", build)


def dodge_field(face: Face, t, mc: MaskCache) -> np.ndarray:
    """Trường LÀM SÁNG thô của Sculpt (vùng T + tam giác dưới hai mắt)."""
    return _raw_field(face, t, mc, DODGE_REGIONS, "-", None)


def burn_field(face: Face, t, mc: MaskCache) -> np.ndarray:
    """Trường LÀM TỐI thô của Sculpt (viền hàm hai bên + hai bên cánh mũi)."""
    return _raw_field(face, t, mc, BURN_REGIONS, "nose_sides",
                      lambda: _nose_sides(face, t, mc))


def sculpt_fields(face: Face, t, mc: MaskCache) -> tuple[np.ndarray, np.ndarray]:
    """
    (dodge, burn) ĐÃ nhân rào viền mặt — trường mà một người dùng ngoài `sculpt` phải lấy.

    This is the OFFICIAL door for extending the shading system (one single system). `makeup`
    calls exactly this function, so the Makeup tab's highlight/contour covers EXACTLY what Sculpt
    has tuned — no copy of the region table, of `sculpt_blur` or of `sculpt_nose_side` lives in
    another file to drift away from the original after a few edits.

    VÌ SAO KHÔNG trả luôn mức dịch L*: biên độ là việc của người gọi. `sculpt` quy ra L*
    qua `_gain_to_delta_l` với núm `sculpt_*_gain`; makeup dùng núm riêng của nó với trần
    riêng, vì hai thanh trượt khác nhau thì phải kéo được độc lập.
    """
    lim = _sculpt_limit(face, _knob(t, "sculpt_blur", _SCULPT_BLUR), mc)
    return dodge_field(face, t, mc) * lim, burn_field(face, t, mc) * lim


def _sculpt_limit(face: Face, k: float, mc: MaskCache) -> np.ndarray:
    """
    Rào chặn lớp D&B sau khi blur: viền mặt làm mềm CÙNG bán kính với lớp.

    Cùng bán kính là có chủ ý — rào phải mềm đúng bằng thứ nó chặn, nếu không chính cái rào lại
    trở thành cạnh sắc duy nhất còn sót lại trong trường. Và vì cùng bán kính, nó phải đi qua
    `_soft_field` chứ không phải `core.feather`: `feather` gọi thẳng Gaussian, và ở ảnh 20 MP
    kernel 0.55·IPD là 623px — đo được 1.61s cho riêng một cái mask.

    KHÔNG nhân `mc.protect` ở đây, và đây là một ngoại lệ có tính toán chứ không phải bỏ sót.
    `mc.region()` đã nhân protect rồi — tức mống mắt được khoét TRƯỚC khi blur, và cái lỗ đó
    được khuếch tán đi cùng phần còn lại. Nhân thêm lần nữa SAU khi blur thì khoét lại một cái
    đĩa mép cứng: mống mắt giữ nguyên độ sáng trong khi cả vùng quanh nó được dodge lên 4 L*,
    ra một quầng tối viền quanh tròng mắt. Đo trên bản đồ D&B thì thấy ngay hai cái đĩa.

    Đó chính là loại "lộ" mà protect sinh ra để ngăn, nên nhân hai lần là phản tác dụng. Điều
    protect thật sự cấm — làm mịn và bóp méo mống mắt — thì phép này không làm; nó chỉ dịch độ
    sáng bằng một trường trơn, và một trường trơn thì phải đi qua tròng mắt liên tục.
    """
    return mc._memo(f"dodgeburn:limit:{k}",
                    lambda: np.clip(_soft_field(mc.oval, face.ipd, k), 0.0, 1.0))


def sculpt(bgr: np.ndarray, face: Face, p, t, mc: MaskCache) -> np.ndarray:
    """
    Tạo khối — thứ khiến ảnh trông "đắt tiền".

        contours (`t.sculpt_contour_gain`)  LÀM TỐI  viền hàm hai bên + hai bên cánh mũi
        features (`t.sculpt_feature_gain`)  LÀM SÁNG vùng T + tam giác dưới hai mắt

    Đây là bốn nét cơ bản của contour makeup, và lý do nó hiệu quả là hình học: mắt người đọc
    hình khối từ gradient sáng-tối. Tối dọc hàm → mặt thon lại. Tối hai bên mũi + sáng sống mũi
    → mũi cao lên. Sáng tam giác dưới mắt → mặt tươi và mở ra. Không cần đụng một pixel hình
    học nào, khác hẳn `reshape.py`.

    BA ĐIỀU KIỆN BẮT BUỘC, và cả ba đều là điều kiện KHÔNG-LỘ:

    1. TẦN SỐ THẤP THẬT SỰ. Lớp trọng số đi qua `_soft_field` với bán kính `sculpt_blur`. Đọc
       docstring hàm đó — bản đầu tiên để 0.07 và bản đồ D&B in ra vẫn còn nguyên mép thẳng của
       đa giác viền mặt.

    2. DỰNG TỪ VÙNG HÌNH HỌC (`mc.region`), KHÔNG PHẢI TỪ MASK DA (`mc.skin_region`).
       Đây là chỗ ngược trực giác. Mask da bị KHOÉT LỖ ở lông mày, mắt và môi — đúng cho phép
       làm mịn, sai hoàn toàn cho dodge & burn. Vùng T chạy qua giữa hai chân mày, nên lấy giao
       với mask da thì được một trường sáng có hai cái lỗ hình lông mày; blur xong lỗ thành hai
       vết xám nhạt nằm chình ình giữa trán. Mask da còn mang theo nhiễu của bộ lọc tông YCrCb,
       và nhiễu đó in thẳng vào trường ánh sáng.

       Về mặt nhiếp ảnh thì dùng vùng hình học mới đúng: người thợ đánh khối KHÔNG dừng cọ ở
       chân mày. Ánh sáng phủ lên cả lông mày lẫn da quanh nó — đó chính là thứ khiến nó là
       ánh sáng chứ không phải một lớp sơn.

    3. GIỚI HẠN SAU KHI BLUR, KHÔNG PHẢI TRƯỚC. Blur bán kính 0.55·IPD làm trường tràn ra ngoài
       mặt cả trăm pixel, đủ để làm tối cả tóc và phông sau gáy. Nên nhân với viền mặt đã làm
       mềm SAU khi blur. Thứ tự này quan trọng: mềm × mềm = mềm, còn nếu cắt trước rồi blur thì
       vệt tối vẫn tràn ra ngoài.

    Và trần cứng `sculpt_max_l` kẹp mức dịch ở ±6 L* bất kể núm tuning vặn tới đâu. Ở giá trị
    mặc định trần này KHÔNG chạm tới — đo trên bốn ảnh mẫu ở slider 100/100/100 thì đỉnh là
    5.21 / 5.63 / 5.51 / 5.76 L*, và số pixel da chạm trần là 0. Nên nó không bao giờ tạo mảng
    phẳng; chỉ là rào chắn cho trường hợp Control Center bị vặn quá tay (ở gain 0.5 thì 15%
    pixel da chạm trần, và lúc đó mảng phẳng là vấn đề nhỏ nhất).

    Dodge và burn gộp vào MỘT trường trọng số rồi áp MỘT lần. Áp hai lần liên tiếp thì lần sau
    chạy trên kết quả của lần trước, và ở chỗ hai vùng chồng nhau (cánh mũi giáp vùng T) biên
    độ nhân lên chứ không cộng lại.
    """
    amt = norm(getattr(p, "sculpt", 0.0))
    if amt <= 0.0:
        return bgr.copy()

    w_contour = norm(getattr(p, "sculpt_contours", 100.0)) * amt
    w_feature = norm(getattr(p, "sculpt_features", 100.0)) * amt

    g_contour = float(t.sculpt_contour_gain) * w_contour
    g_feature = float(t.sculpt_feature_gain) * w_feature
    if g_contour <= 0.0 and g_feature <= 0.0:
        return bgr.copy()

    k = _knob(t, "sculpt_blur", _SCULPT_BLUR)
    gain = np.zeros(mc.shape, np.float32)

    # Hai trường thô nay nằm ở `dodge_field`/`burn_field` (đợt 2) — CÙNG một bản mà makeup
    # đọc. Thứ tự phép giữ nguyên từng bước so với bản cũ (cộng/trừ theo gain rồi mới nhân
    # rào), nên kết quả của Sculpt không nhúc nhích một bit nào vì lần tách này.
    if g_feature > 0.0:
        gain += dodge_field(face, t, mc) * g_feature
    if g_contour > 0.0:
        gain -= burn_field(face, t, mc) * g_contour
    gain *= _sculpt_limit(face, k, mc)

    lab = to_lab(bgr)
    cap = max(0.0, _knob(t, "sculpt_max_l", _SCULPT_MAX_L))
    delta = np.clip(_gain_to_delta_l(lab[:, :, 0], gain), -cap, cap)

    lab[:, :, 0] = np.clip(lab[:, :, 0] + delta, 0.0, 100.0)
    return from_lab(lab)
