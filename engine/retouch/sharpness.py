"""
VÙNG NÉT HAI THANG — tín hiệu «chỗ này có nét không» cho khâu GỢI Ý lọc ảnh (HM-AI-28 · HM-RT-17).

Công thức tham khảo RawTherapee (GPL-3) `rtgui/cropwindow.cc`, lớp phủ «focus mask» (tác giả gốc
ghi năm 2011 ngay trong khối ấy) — VIẾT LẠI theo cách SKY, không chép mã. Nguồn làm trên pixbuf
HIỂN THỊ bằng hai vòng lặp lồng; ở đây là bốn lượt `boxFilter` (tổng và tổng bình phương, hai cỡ
cửa), vì đó là đúng cùng một đại lượng mà OpenCV tính bằng tổng cộng dồn.

=================================================================================================
ĐIỀU KIỆN «NÉT» — BA VẾ, ĐỌC TỪ NGUỒN
=================================================================================================
Độ sáng kiểu Rec.601 trên thang 0..255 (`0,299 R + 0,587 G + 0,114 B`). Với mỗi pixel, σ₃ = độ
lệch chuẩn trong cửa 3×3, σ₉ = trong cửa 9×9 (cùng tâm). Pixel là «nét» khi

    NGUONG_TREN ≥ σ₃ > σ₉ > NGUONG_TREN / 10          (nguồn: 80 và 80/10)

  · σ₃ > σ₉ là vế then chốt: chi tiết mịn (lông mi, vân mống mắt, sợi tóc) làm biến thiên ở thang
    NHỎ lớn hơn ở thang lớn. Làm mờ Gauss xoá thang nhỏ trước ⇒ vế này rơi trước tiên.
  · σ₃ ≤ 80 loại các cạnh tương phản gắt (viền áo đen trên nền trắng) — chúng «nét» ở mọi thang
    nên không nói gì về lấy nét.
  · σ₉ > 8 loại vùng phẳng (da mịn, nền trơn) nơi nhiễu cảm biến tự tạo ra σ₃ > σ₉.

Nguồn tự ghi hai TODO mà SKY xử lý khác: (1) ngưỡng CỐ ĐỊNH theo thang 8 bit — giữ nguyên, nhưng
SKY đo TRÊN MỘT THANG CHUẨN THEO IPD (`culling.py`) nên cỡ cửa 3/9 px luôn ứng với cùng một cỡ chi
tiết trên mặt; (2) phụ thuộc zoom của khung xem — SKY không vẽ theo zoom, nó tính trên ô đã chuẩn hoá.

=================================================================================================
HỢP ĐỒNG
=================================================================================================
Hàm thuần, chỉ ĐỌC: không ghi đĩa, không đổi mảng vào (bất biến 1 — «gợi ý» không bao giờ đổi
một bit ảnh). Đầu vào BGR uint8. Rủi ro đã biết (spec): nhiễu ISO cao cũng thoả σ₃ > σ₉ ⇒ tính
nhầm là nét — tức nó nghiêng về phía KHÔNG báo mờ, đúng hướng «ưu tiên báo nhầm ít».
"""

from __future__ import annotations

import cv2
import numpy as np

#: Ngưỡng của nguồn (`focus_thresh`). Vế dưới = một phần mười của nó (`focus_threshby10`).
NGUONG_TREN = 80.0
NGUONG_DUOI = NGUONG_TREN / 10.0
#: Cỡ hai cửa: nhỏ 3×3 (bán kính 1), lớn 9×9 (= 3 ô nhỏ mỗi chiều, như nguồn ghép).
CUA_NHO = 3
CUA_LON = 9


def do_sang(bgr: np.ndarray) -> np.ndarray:
    """Độ sáng Rec.601 thang 0..255, float32 — đúng trọng số nguồn dùng."""
    b, g, r = cv2.split(bgr.astype(np.float32))
    return 0.299 * r + 0.587 * g + 0.114 * b


def _sigma(L: np.ndarray, L2: np.ndarray, k: int) -> np.ndarray:
    """Độ lệch chuẩn QUẦN THỂ trong cửa k×k: √(E[L²] − E[L]²), kẹp âm do làm tròn về 0."""
    m = cv2.boxFilter(L, cv2.CV_32F, (k, k), normalize=True, borderType=cv2.BORDER_REFLECT)
    m2 = cv2.boxFilter(L2, cv2.CV_32F, (k, k), normalize=True, borderType=cv2.BORDER_REFLECT)
    return np.sqrt(np.maximum(m2 - m * m, 0.0))


def sigma_hai_thang(bgr: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """(σ₃, σ₉) theo từng pixel, cùng cỡ ảnh vào."""
    L = do_sang(bgr)
    L2 = L * L
    return _sigma(L, L2, CUA_NHO), _sigma(L, L2, CUA_LON)


def mat_na_vung_net(bgr: np.ndarray) -> np.ndarray:
    """Mặt nạ bool «pixel nét» theo ba vế ở đầu file. Mép ảnh đi theo BORDER_REFLECT."""
    s3, s9 = sigma_hai_thang(bgr)
    return (s3 <= NGUONG_TREN) & (s3 > s9) & (s9 > NGUONG_DUOI)


def ti_le_vung_net(bgr: np.ndarray, mask: np.ndarray | None = None) -> float:
    """
    Tỉ lệ pixel «nét» (0..1) — trên cả ô, hoặc chỉ trong `mask` (bool, cùng cỡ) nếu có.

    Ô rỗng / mặt nạ rỗng ⇒ 0.0 (không có gì để nói là nét). Người gọi đọc kèm cỡ ô để biết con số
    có đáng tin không — hàm này không tự đoán.
    """
    if bgr.size == 0:
        return 0.0
    net = mat_na_vung_net(bgr)
    if mask is None:
        return float(net.mean())
    n = int(mask.sum())
    return float(net[mask].sum()) / n if n else 0.0


def phuong_sai_laplace(bgr: np.ndarray) -> float:
    """
    var(Laplacian 3×3) trên độ sáng 0..255 — tín hiệu nét THỨ NHẤT của HM-AI-04, kinh điển và rẻ.
    Phụ thuộc tương phản nội dung, nên chỉ so được giữa các ô CÙNG thang (người gọi chuẩn theo IPD).
    """
    if bgr.size == 0:
        return 0.0
    return float(cv2.Laplacian(do_sang(bgr), cv2.CV_32F, ksize=3).var())
