"""
Lớp DESIGN — dán logo/chữ/hình lên ảnh SAU KHI mọi filter đã chạy xong.

=================================================================================================
VÌ SAO ENGINE CHỈ *DÁN*, KHÔNG *DỰNG*
=================================================================================================
Cả tab Design (chữ có gradient/viền/bóng/tracking/uốn cong, watermark lưới, ảnh bo góc có
reflection) sống trong trình duyệt và được vẽ bằng Canvas2D. Nếu engine dựng lại đám đó bằng
Pillow/OpenCV thì có HAI bộ vẽ, và hai bộ vẽ luôn trôi khỏi nhau — đo được ở
`docs/BAY-RETOUCH.md` §C-19: DOM/CSS ↔ Canvas2D cùng khổ cho IoU 0.949, `p99|Δα|` 152, diện tích
phủ lệch 16%; trong khi CÙNG một bộ vẽ ở hai khổ chênh nhau 5.1 lần chỉ lệch IoU 0.986,
`p99|Δα|` 56. Tức "đổi bộ vẽ" đắt hơn "đổi khổ gấp năm".

Nên app dựng MỘT tấm PNG RGBA ở đúng khổ file, engine chỉ làm một việc: alpha-over. Toàn bộ
phần engine của design gói trong file này.

=================================================================================================
ALPHA LÀ *KHÔNG* NHÂN SẴN (straight / unassociated) — ĐÃ KIỂM, KHÔNG PHẢI GIẢ ĐỊNH
=================================================================================================
PNG lưu alpha KHÔNG nhân sẵn (spec PNG: "the alpha channel ... is not premultiplied"). Canvas2D
giữ pixel ở dạng nhân sẵn trong bộ nhớ nhưng `toBlob`/`toDataURL` khử nhân trước khi mã hoá.
Nên công thức đúng là

    out = base·(1 − a) + rgb·a          với a = alpha/255

Dùng nhầm công thức nhân sẵn (`out = base·(1−a) + rgb`) thì pixel ĐẶC vẫn đúng y hệt — sai chỉ
lộ ra ở vùng bán trong suốt (bóng đổ, khử răng cưa biên chữ) dưới dạng "sáng gấp đôi" ở rìa.
Đó là lỗi im lặng đúng kiểu repo này đã trả giá nhiều lần, nên có hàm `looks_premultiplied()`
để bắt tại chỗ nạp: ở ảnh nhân sẵn thì rgb ≤ alpha ở MỌI pixel; ảnh straight bình thường luôn
có pixel vi phạm (chữ trắng trên biên khử răng cưa: rgb 255, alpha 40).

=================================================================================================
GHÉP THEO DẢI — VÌ SAO KHÔNG LÀM MỘT PHÁT TOÀN KHUNG
=================================================================================================
Đo trên khung 44.76 MP (5464×8192), MacBook M1 Pro đang bận:

    f32 toàn khung        2075 ms   — đỉnh RAM ~5 mảng cỡ khung
    u16 nguyên toàn khung 1372 ms   — nhanh hơn nhưng sai 1/255 (làm tròn), không đáng
    f32 theo dải 512 dòng 1317 ms   ← CHỌN. Đỉnh RAM chỉ bằng MỘT dải, mà lại còn nhanh hơn
                                      vì mảng tạm nằm gọn trong cache L2 thay vì đi ra RAM

Tức chia dải ở đây không phải đánh đổi "chậm hơn để đỡ tốn RAM" — nó thắng cả hai chiều.

Bare «§N» labels in this file (§4 level 1/2, §6.x, §7.1) are section numbers of the original Design
export spec, which no longer exists; they survive only as labels. The live rules are §C-18, §C-19
and §D of `docs/BAY-RETOUCH.md`.
"""
from __future__ import annotations

import logging
from pathlib import Path
from typing import Any

import cv2
import numpy as np

from .core import imread

#: Nhật ký phía SERVER — cùng lý do với `pipeline._LOG`: engine chạy sau một endpoint HTTP,
#: nên một cảnh báo bị nuốt là một cảnh báo KHÔNG AI THẤY.
_LOG = logging.getLogger(__name__)

#: Chiều cao một dải khi alpha-over. 512 dòng × 5464 cột × 4 kênh f32 ≈ 45 MB mảng tạm —
#: đủ nhỏ để nằm trong cache, đủ lớn để không trả giá vòng lặp Python.
BAND_ROWS = 512

#: Dung sai TỈ LỆ KHUNG giữa lớp design và ảnh đã xử lý. App phải đoán khổ khung sau crop
#: (xoay tự do cắt vào hộp nội tiếp, làm tròn nửa pixel), nên không thể đòi khớp tuyệt đối;
#: nhưng lệch quá mức này là app đã hiểu SAI khung, và kéo méo cho vừa là biến một lỗi nhìn
#: thấy được (logo lệch chỗ) thành một lỗi không ai phát hiện (logo méo 3%).
ASPECT_TOL = 0.005


def wanted(photo: dict[str, Any], settings: dict[str, Any]) -> bool:
    """
    Có phải ghép design cho ảnh này không — BA cổng, tắt cổng nào cũng ra ảnh sạch.

    1. `settings["design"]` — công tắc "Kèm design" của hộp thoại Xuất, MẶC ĐỊNH BẬT (B.14).
       Đây là công tắc của cả LÔ.
    2. `photo["params"]["design"]["enabled"]/["amount"]` — công tắc của TỪNG ẢNH, đi cùng
       preset (xem `params.DesignParams`).
    3. `photo["design"]` — có tấm PNG nào để dán không.

    Thiếu bất kỳ cổng nào ⇒ đường render chạy y hệt bản chưa từng có design: hàm này trả False
    TRƯỚC khi đọc đĩa, nên không tốn một mili giây nào.
    """
    if settings.get("design") is False:
        return False
    d = photo.get("design")
    if not isinstance(d, dict) or not d.get("path"):
        return False
    dp = ((photo.get("params") or {}).get("design") or {})
    if dp.get("enabled") is False:
        return False
    # `amount` vắng mặt = 100 (mặc định của DesignParams). Chỉ 0 mới là "tắt".
    amt = dp.get("amount", 100.0)
    try:
        amt = float(amt)
    except (TypeError, ValueError):
        amt = 100.0
    return np.isfinite(amt) and amt > 0.0


def amount_of(photo: dict[str, Any]) -> float:
    """Độ mờ chung của lớp design, 0..1. NaN/rác → 1.0 ("chưa kéo"), cùng lệ với `core.norm`."""
    amt = ((photo.get("params") or {}).get("design") or {}).get("amount", 100.0)
    try:
        amt = float(amt)
    except (TypeError, ValueError):
        return 1.0
    if not np.isfinite(amt):
        return 1.0
    return float(np.clip(amt, 0.0, 100.0) / 100.0)


def looks_premultiplied(rgba: np.ndarray) -> bool:
    """
    True nếu KHÔNG có pixel nào rgb > alpha — dấu hiệu tấm PNG đã bị nhân sẵn alpha.

    Không phải phép chứng minh (một tấm design toàn màu tối trên nền trong suốt cũng thoả),
    nên chỗ gọi chỉ ghi CẢNH BÁO chứ không từ chối ghi file. Giá trị của nó là bắt được ca
    thường gặp nhất: app đổi sang đường xuất nhân sẵn mà quên báo, và bóng đổ sáng gấp đôi.
    """
    if rgba.ndim != 3 or rgba.shape[2] != 4:
        return False
    a = rgba[..., 3]
    # Chỉ xét pixel có alpha thật sự bán trong suốt: pixel đặc (a=255) và pixel rỗng (a=0)
    # thoả rgb ≤ alpha ở cả hai quy ước, không mang thông tin.
    m = (a > 2) & (a < 253)
    if not m.any():
        return False
    return bool((rgba[..., :3][m] <= a[m][:, None]).all())


def load_layer(path: str | Path, target_hw: tuple[int, int]) -> np.ndarray:
    """
    Đọc lớp design PNG RGBA và đưa về đúng khổ `target_hw = (H, W)` của ảnh đã xử lý.

    HAI QUY TẮC, VÀ CẢ HAI ĐỀU LÀ ĐỂ HỎNG *ỒN ÀO*:

    · Phải có kênh alpha. PNG 3 kênh nghĩa là app đã dựng sai (mất trong suốt), và dán một tấm
      đục lên ảnh là xoá trắng ảnh — không được đoán alpha=255 cho qua chuyện.
    · Tỉ lệ khung phải khớp trong ±0.5%. Lệch hơn ⇒ NÉM LỖI. Kéo cho vừa thì file vẫn ra, ảnh
      vẫn đẹp, chỉ có logo méo vài phần trăm và không ai biết vì sao — đúng loại lỗi im lặng
      mà `_import` đã trả giá một lần (hai ảnh cùng tên ghi đè nhau).

    Co giãn chỉ ĐỀU (một hệ số cho cả hai chiều). Thu nhỏ dùng `INTER_AREA`, phóng to dùng
    `INTER_CUBIC` — đo 31/07 khi dựng đường xuất Design: lanczos4 tốn gấp 2–3 lần thời gian mà
    `mean|Δα|` còn xấu hơn cubic ở mọi mốc phóng, vì ringing trên biên glyph cứng.
    """
    p = Path(path)
    rgba = imread(p, cv2.IMREAD_UNCHANGED)
    if rgba is None:
        raise FileNotFoundError(f"Không đọc được lớp design: {p}")
    if rgba.ndim != 3 or rgba.shape[2] != 4:
        raise ValueError(
            f"Lớp design phải là PNG RGBA 4 kênh, nhận được {rgba.shape} — app dựng thiếu alpha")
    if rgba.dtype != np.uint8:
        rgba = cv2.convertScaleAbs(rgba, alpha=255.0 / 65535.0) if rgba.dtype == np.uint16 \
            else rgba.astype(np.uint8)

    th, tw = int(target_hw[0]), int(target_hw[1])
    lh, lw = rgba.shape[:2]
    if lh <= 0 or lw <= 0 or th <= 0 or tw <= 0:
        raise ValueError(f"Khổ không hợp lệ: lớp {lw}×{lh}, ảnh {tw}×{th}")

    ar_layer, ar_img = lw / lh, tw / th
    if abs(ar_layer - ar_img) / ar_img > ASPECT_TOL:
        raise ValueError(
            f"Tỉ lệ lớp design {lw}×{lh} (={ar_layer:.4f}) lệch tỉ lệ ảnh {tw}×{th} "
            f"(={ar_img:.4f}) quá {ASPECT_TOL * 100:.1f}% — app đã đoán sai khung sau crop. "
            f"Không kéo méo cho vừa.")

    # Kiểm quy ước alpha TRƯỚC khi co giãn — sau khi co giãn thì mọi lớp alpha thẳng đều
    # TRÔNG như đã nhân sẵn (xem `_resize_rgba`), và cảnh báo sẽ bắn nhầm ở mọi lượt.
    if looks_premultiplied(rgba):
        _LOG.warning("lớp design %s trông như đã nhân sẵn alpha — nếu đúng thì bóng đổ và "
                     "biên chữ sẽ sáng gấp đôi; `design.over` dùng công thức alpha THẲNG", p)

    if (lh, lw) != (th, tw):
        rgba = _resize_rgba(rgba, (th, tw))
    return np.ascontiguousarray(rgba)


def _resize_rgba(rgba: np.ndarray, target_hw: tuple[int, int]) -> np.ndarray:
    """
    Co giãn RGBA alpha THẲNG cho ĐÚNG: nhân sẵn → nội suy → khử nhân.

    =============================================================================================
    VÌ SAO KHÔNG `cv2.resize(rgba, ...)` MỘT PHÁT
    =============================================================================================
    Nội suy thẳng trên alpha-thẳng là trộn màu của pixel ĐẶC với màu của pixel RỖNG. Pixel rỗng
    trong PNG mang rgb = (0,0,0) — không phải vì nó đen, mà vì nó KHÔNG CÓ MÀU và mã hoá phải
    ghi một cái gì đó. Trộn vào là bịa ra màu đen ở rìa: logo trắng thu nhỏ mọc viền xám, chữ
    sáng trên nền trong suốt bị bẩn biên. Lỗi này chỉ dày một pixel nên không ai chụp màn hình
    báo được, nhưng nó có mặt ở MỌI biên của MỌI layer.

    Cách đúng là nhân màu với alpha trước (lúc đó pixel rỗng đóng góp đúng 0 vào cả tử lẫn
    mẫu), nội suy, rồi chia lại.

    =============================================================================================
    VÌ SAO uint16 CHỨ KHÔNG PHẢI float32
    =============================================================================================
    Ở nhánh Full quality khung là 44.76 MP. float32 4 kênh là 716 MB cho mảng vào và ngần ấy
    cho mảng ra — 1.4 GB đứng thêm vào một lượt export vốn đã ăn ~1 GB. uint16 giữ tích
    `rgb·alpha` (tối đa 255·255 = 65025 < 65535) CHÍNH XÁC TUYỆT ĐỐI, không mất một bit nào,
    mà chỉ tốn một nửa. Khử nhân thì chia trong float32 trên từng dải.

    Nhánh này chỉ chạy khi khổ lớp ≠ khổ ảnh — tức đường lui §4 mức 2 (app không dựng nổi khổ
    gốc) hoặc lệch làm tròn vài pixel. Đường mặc định dựng lớp NATIVE ở khổ file nên không đi
    qua đây bao giờ.
    """
    th, tw = target_hw
    # Thu dùng INTER_AREA (phép lấy trung bình đúng), phóng dùng INTER_CUBIC — đo 31/07:
    # lanczos4 tốn gấp 2–3 lần mà `mean|Δα|` còn xấu hơn cubic ở mọi mốc, vì ringing trên biên
    # glyph cứng.
    interp = cv2.INTER_AREA if rgba.shape[1] > tw else cv2.INTER_CUBIC
    a = rgba[..., 3]
    pm = rgba[..., :3].astype(np.uint16) * a[..., None].astype(np.uint16)   # 0..65025, ĐÚNG
    pm = cv2.resize(pm, (tw, th), interpolation=interp)
    a2 = cv2.resize(a, (tw, th), interpolation=interp)

    out = np.zeros((th, tw, 4), np.uint8)
    out[..., 3] = a2
    # Khử nhân theo dải: mảng float tạm chỉ bằng một dải thay vì cả khung.
    for y0 in range(0, th, BAND_ROWS):
        y1 = min(th, y0 + BAND_ROWS)
        av = a2[y0:y1].astype(np.float32)
        # alpha 0 ⇒ màu không xác định; để 0 và không chia (chia cho 0 ra inf rồi thành 255,
        # tức viền TRẮNG quanh mọi hình — đúng cái lỗi đang đi tránh, chỉ đổi màu).
        safe = np.where(av > 0.5, av, 1.0)[..., None]
        rgb = pm[y0:y1].astype(np.float32) / safe
        out[y0:y1, :, :3] = np.clip(rgb + 0.5, 0, 255).astype(np.uint8)
        out[y0:y1, :, :3][av <= 0.5] = 0
    return out


def over(base: np.ndarray, rgba: np.ndarray, amount: float = 1.0,
         band_rows: int = BAND_ROWS) -> np.ndarray:
    """
    Alpha-over lớp `rgba` (u8, RGBA thẳng) lên `base` (f32 BGR 0..1), TẠI CHỖ theo dải.

    Trả về chính `base` đã bị ghi đè — gọi trên mảng còn dùng lại thì phải tự `.copy()` trước.
    Ghi tại chỗ là chủ ý: ở 44.76 MP một bản sao thêm là 660 MB.

    `amount` là độ mờ chung của cả lớp (0..1), nhân vào alpha. `amount <= 0` trả `base`
    NGUYÊN VẸN, không đụng một byte — đó là bất biến "kéo về 0 = như chưa từng có".

    HOÁN VỊ KÊNH: PNG đọc bằng OpenCV ra thứ tự B,G,R,A còn `base` cũng là BGR, nên KHÔNG
    phải đảo gì cả. Ghi ra đây vì đây là chỗ dễ sai nhất: `cv2.imread` trả BGR trong khi mọi
    tài liệu về canvas nói RGBA, và đảo nhầm thì logo đỏ thành logo xanh — nhìn thấy ngay,
    nhưng chỉ khi có người mở file ra nhìn.
    """
    if amount <= 0.0:
        return base
    if base.ndim != 3 or base.shape[2] != 3:
        raise ValueError(f"`base` phải là ảnh 3 kênh f32, nhận được {base.shape}")
    if rgba.shape[:2] != base.shape[:2]:
        raise ValueError(f"Khổ lớp design {rgba.shape[:2]} ≠ khổ ảnh {base.shape[:2]}")
    if base.dtype != np.float32:
        base = base.astype(np.float32)

    h = base.shape[0]
    k = float(amount) / 255.0
    step = max(1, int(band_rows))
    for y0 in range(0, h, step):
        y1 = min(h, y0 + step)
        a = rgba[y0:y1, :, 3:4].astype(np.float32)
        a *= k                                   # alpha 0..1 đã nhân độ mờ chung
        src = rgba[y0:y1, :, :3].astype(np.float32)
        src *= (1.0 / 255.0)
        dst = base[y0:y1]
        # dst = dst + a·(src − dst) — một phép nhân-cộng, ít mảng tạm hơn dst·(1−a) + src·a
        # và cho ĐÚNG `dst` khi a=0 (không có sai số làm tròn của (1−0)·dst).
        src -= dst
        src *= a
        dst += src
    return base


def alpha_union(subject_alpha_u8: np.ndarray, design_rgba: np.ndarray,
                amount: float = 1.0) -> np.ndarray:
    """
    Hợp nhất alpha cho nhánh PNG NỀN TRONG SUỐT: `max(alpha_chủ_thể, alpha_design)`.

    KHÔNG CÓ HÀM NÀY THÌ LOGO BIẾN MẤT. Ảnh tách nền có alpha = 0 ở mọi chỗ không phải người;
    người dùng đặt logo vào góc dưới-phải — tức đúng vùng alpha 0 — và ta vừa vẽ logo lên kênh
    màu ở đó xong. Nhưng kênh alpha vẫn nói "chỗ này rỗng", nên mọi trình xem ảnh đều bỏ đi
    phần màu ấy. File mở ra: ảnh tách nền đẹp, không có logo, không có thông báo lỗi nào.

    `max` chứ không phải cộng: logo đặt ĐÈ lên vai người thì vùng đó đã đục sẵn (alpha 255),
    cộng thêm chỉ tràn.
    """
    a_design = design_rgba[..., 3]
    if amount < 1.0:
        a_design = np.clip(a_design.astype(np.float32) * max(0.0, amount), 0.0, 255.0
                           ).astype(np.uint8)
    return np.maximum(subject_alpha_u8, a_design)


def stack_bands(paths: list[str | Path], target_hw: tuple[int, int]) -> np.ndarray:
    """
    Nhánh ĐƯỜNG LUI §4 mức 1: app không dựng nổi một canvas khổ gốc nên gửi N dải ngang.

    Mỗi dải được app vẽ với TOÀN BỘ tài liệu design (chỉ `translate` âm), không phải cắt tài
    liệu — cắt tài liệu là chỗ bóng đổ và reflection thò sang dải bên cạnh bị mất. Engine chỉ
    việc xếp dọc lại. Mất mát: 0 (đã đo — mỗi dải vẫn rasterise ở đúng độ phân giải cuối).

    Kiểm ở đây là kiểm CHIỀU RỘNG và TỔNG CHIỀU CAO, không phải tỉ lệ: từng dải riêng lẻ có
    tỉ lệ khung hoàn toàn khác ảnh, nên `load_layer` không dùng được cho dải.
    """
    if not paths:
        raise ValueError("`stack_bands` nhận danh sách rỗng")
    th, tw = int(target_hw[0]), int(target_hw[1])
    bands: list[np.ndarray] = []
    for p in paths:
        b = imread(Path(p), cv2.IMREAD_UNCHANGED)
        if b is None:
            raise FileNotFoundError(f"Không đọc được dải design: {p}")
        if b.ndim != 3 or b.shape[2] != 4:
            raise ValueError(f"Dải design phải là PNG RGBA: {p} có khổ {b.shape}")
        if b.shape[1] != tw:
            raise ValueError(f"Dải {p} rộng {b.shape[1]} px, ảnh rộng {tw} px")
        bands.append(b)
    out = np.vstack(bands)
    if out.shape[0] != th:
        raise ValueError(f"Tổng {len(bands)} dải cao {out.shape[0]} px, ảnh cao {th} px")
    return np.ascontiguousarray(out)
