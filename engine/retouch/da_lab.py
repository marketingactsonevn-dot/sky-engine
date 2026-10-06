"""
BỘ NHẬN DA THEO Lab — một hàm trọng số TOÀN CỤC, không cần dò mặt (HM-RT-06).

=================================================================================================
VÌ SAO CÓ FILE NÀY
=================================================================================================
Trước HM-RT-06 thanh Vibrance nhận da bằng `(r − b) / r` trên RGB tuyến tính (`color.saturation`). Thước ấy
chỉ hỏi «đỏ hơn lam bao nhiêu», nên áo dài đỏ, váy cam, nội thất gỗ, hoa hồng đều bị coi là da và bị
«bảo vệ» y như má — kéo Vibrance để làm rực váy thì váy đứng im. Còn Saturation nhân đều, không chừa gì.
`masks.skin_tone` (YCrCb) cũng là hộp toàn cục nhưng CỨNG (0/1) và không biết độ sáng.

Ở đây da được nhận theo BA trục của Lab: độ sáng L*, sắc h = atan2(b*, a*) (radian), độ rực C* =
√(a*² + b*²). Một pixel là da khi nó nằm trong «hộp» (h, C*) của dải L* của nó; hộp khác nhau theo dải
L* vì da sáng thì nhạt màu (C* 8–22 ở L* ≥ 85), da trung bình rực hơn (C* 11–47 ở L* 52–70). Áo đỏ
rực (C* > 66) nằm NGOÀI mọi hộp ⇒ trọng số 0 ⇒ lên màu trọn vẹn.

=================================================================================================
NGUỒN — dữ liệu của RawTherapee, cách áp của SKY
=================================================================================================
Bảng hộp là DỮ LIỆU của RawTherapee (GPL-3): `rtengine/color.cc` `Color::SkinSat` (J. Desmis 2011 —
«trộn từ bảng màu da NX2, thang Von Luschan và ảnh người da trắng/đen/vàng»), cách dùng ở
`rtengine/ipvibrance.cc` (bảo vệ da của Vibrance). App SKY là công cụ nội bộ, phi thương mại; con số
chép lại được ghi nguồn tại đây. Mã KHÔNG chép — RT là một chuỗi if/elif trả bậc thang ba mức
(0,3 / 0,4 / 0,6) theo bảy dải L*; ở SKY:
    · bậc thang ĐƯỢC LÀM MỀM: mỗi biên hộp là một smoothstep (±`_MEM_H` rad trên h, ±`_MEM_C` trên C*),
      biên giữa hai dải L* trộn trong ±`_MEM_L` — không mềm thì ranh hộp hiện thành VIỀN trên má khi
      kéo mạnh (một nấc 0,3 ↔ 1,0 của hệ số Vibrance). Mềm thì đã KHÁC RT ⇒ số đo của SKY là số đo
      riêng, không mượn số của RT (đo 24/09, 54 ảnh demo @1200, chuẩn = mặt nạ da AI: precision 0,681 ·
      recall 0,955, thước `(r − b)/r` cũ 0,586 · 0,539; Vibrance +50 nâng C* da 3,91 → 2,00 khi mix 0 → 1);
    · if/elif của RT (hộp lõi → hộp rộng → hộp chuyển) = MAX của ba hộp nhân mức, vì mức giảm dần theo
      đúng thứ tự ưu tiên — viết thành max để làm mềm được;
    · trả TRỌNG SỐ DA 0..1 (lõi 1, hộp rộng 6/7, hộp chuyển 4/7) thay vì hệ số giảm: `1 − 0,7 · w` với
      `color_skin_protect` mặc định 0,7 cho lại ĐÚNG 0,3 / 0,4 / 0,6 của RT.

Lab ở đây là Lab của `core.to_lab` (cv2, D65). RT đo trong Lab D50 của không gian làm việc của nó; lệch
điểm trắng dịch h vài phần trăm radian — nhỏ hơn bề mềm của biên. RT cũng dặn: bảng giả định cân bằng
trắng ĐÚNG — da ám xanh/vàng nặng có thể trượt khỏi hộp (ghi ở rủi ro của đặc tả).

=================================================================================================
CÁCH TÍNH — BẢNG TRA 2D THEO (a*, b*), MỘT TẤM CHO MỖI DẢI L*
=================================================================================================
Tính thẳng 8 dải × 3 hộp × 4 smoothstep trên mọi pixel là ~100 phép toàn ảnh. Thay vào đó: với mỗi dải
L*, trọng số là hàm của (a*, b*) — dựng MỘT lần thành lưới `_BUOC` đơn vị Lab (ô nhớ tiến trình ~8,7 MB, dựng
~0,1 s ở lượt đầu), xếp chồng thành tám tấm HAI KÊNH (cặp dải liền nhau); mỗi pixel: một `cv2.remap` lân cận gần
nhất trên bảng 1D theo L* (tấm nào + β), một `cv2.remap` song tuyến tính lấy cặp dải, rồi trộn theo β. Ngoài
lưới ⇒ 0 (lưới đã phủ mọi (a*, b*) có trọng số > 0). Đo 24/09 @1600 (máy tải 24): ~10–13 ms, cộng to_lab∘gamma
~7 ms — chỉ trả khi bật núm/trường (xem `color.can_da_lab`). Là phép ĐIỂM (chỉ đọc màu của chính pixel) ⇒
`color.saturation` vẫn khai `diem`, gói được vào khối LUT kéo.

KHÔNG `core.pmap`: `cv2.remap` tự chia luồng (xem ghi chú `POOL` trong `core.py`).
"""
from __future__ import annotations

import math
import threading

import cv2
import numpy as np

# ── MỨC — trọng số da của từng loại hộp (RT: hệ số giảm 0,3 / 0,4 / 0,6 ⇒ w = (1 − giảm) / 0,7) ──
_LOI = 1.0
_RONG = (1.0 - 0.4) / (1.0 - 0.3)
_CHUYEN = (1.0 - 0.6) / (1.0 - 0.3)

# Hai hộp dùng chung của các dải giữa (20 ≤ L* < 85) và của hai dải tối (L* < 20) — RT viết lại chúng ở
# từng nhánh; ở đây khai một lần.
_RONG_GIUA = (-0.18, 1.50, 7.0, 56.0, _RONG)
_CHUYEN_GIUA = (-0.18, 1.65, 7.0, 63.0, _CHUYEN)
_RONG_TOI = (-0.18, 1.00, 7.0, 40.0, _RONG)
_CHUYEN_TOI = (-0.18, 1.60, 7.0, 50.0, _CHUYEN)

#: Tám dải L*: (biên DƯỚI của dải, hộp (h_từ, h_tới, C_từ, C_tới, mức), …). Biên dưới dải đầu là −∞.
#: Số của RT `Color::SkinSat` với các hằng H*/C* đã cộng sẵn (vd dải 70–85: hộp lõi 0,4 … 1,04 + 0,25).
DAI_L: tuple = (
    (-math.inf, ((-0.18, 1.00, 8.0, 28.0, _LOI), _RONG_TOI, _CHUYEN_TOI)),        # L* ≤ 10
    (10.0, ((-0.20, 1.05, 8.0, 28.0, _LOI), _RONG_TOI, _CHUYEN_TOI)),             # 10 < L* < 20
    (20.0, ((0.30, 1.22, 7.0, 40.0, _LOI), _RONG_GIUA, _CHUYEN_GIUA)),            # 20 – 35
    (35.0, ((0.30, 1.27, 13.0, 44.0, _LOI), _RONG_GIUA, _CHUYEN_GIUA)),           # 35 – 52
    (52.0, ((0.30, 1.37, 11.0, 47.0, _LOI), _RONG_GIUA, _CHUYEN_GIUA)),           # 52 – 70
    (70.0, ((0.40, 1.29, 8.0, 50.0, _LOI), _RONG_GIUA, _CHUYEN_GIUA)),            # 70 – 85
    (85.0, ((0.73, 1.23, 8.0, 22.0, _LOI), (0.70, 1.40, 7.0, 34.0, _RONG),        # 85 – 92
            (0.00, 1.65, 7.0, 43.0, _CHUYEN))),
    (92.0, ((0.73, 1.23, 8.0, 22.0, _LOI), (0.80, 1.65, 7.0, 15.0, _RONG),        # L* ≥ 92
            (-0.10, 1.65, 7.0, 18.0, _CHUYEN))),
)

#: Bề MỀM của biên (nửa bề rộng smoothstep, tâm đúng tại biên RT). Ước lượng của đặc tả, ĐÃ ĐO lại 24/09
#: (độ dốc trọng số theo từng trục — không bậc nào lớn hơn một nấc lưới).
_MEM_H = 0.05          # rad
_MEM_C = 3.0           # đơn vị C*
_MEM_L = 2.0           # đơn vị L*

# ── LƯỚI (a*, b*) — phủ trọn miền có trọng số > 0: C* ≤ 63 + 3, h ∈ [−0,23; 1,70] rad ──
_A0, _A1 = -16.0, 72.0
_B0, _B1 = -24.0, 72.0
_BUOC = 0.25
_NA = int(round((_A1 - _A0) / _BUOC)) + 1
_NB = int(round((_B1 - _B0) / _BUOC)) + 1

#: Biên dưới các dải 1…7 (dải 0 từ −∞).
_BIEN = tuple(d[0] for d in DAI_L[1:])

#: Bảng 1D theo L* (bước `_BUOC_L`) cho phần phụ thuộc độ sáng: (hàng đầu tấm, β). Tra LÂN CẬN GẦN NHẤT
#: — hàng đầu tấm là số nguyên, nội suy nó là trộn nhầm hai tấm. Chỗ tấm đổi (L* + mềm = biên) rơi đúng
#: chỗ β = 0 của cặp trên và β = 1 của cặp dưới ⇒ hai cặp cho CÙNG một trọng số: lượng tử L* không gây bậc.
_L0, _L1, _BUOC_L = -8.0, 108.0, 0.01

_bang: tuple | None = None
_bang_lock = threading.Lock()


def _mem(x: np.ndarray) -> np.ndarray:
    """Smoothstep đối xứng trên [−1, 1] → [0, 1]; 0,5 đúng tại 0 (tức đúng tại biên RT)."""
    t = np.clip((x + 1.0) * 0.5, 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def trong_so_dai(hop: tuple, h: np.ndarray, c: np.ndarray) -> np.ndarray:
    """Trọng số của MỘT dải L* tại (h, C*) — max của các hộp mềm nhân mức. float64, dùng để dựng bảng
    và làm bản tham chiếu trong test (không dùng trên ảnh)."""
    w = np.zeros(np.broadcast(h, c).shape, np.float64)
    for h0, h1, c0, c1, muc in hop:
        hopw = (_mem((h - h0) / _MEM_H) * _mem((h1 - h) / _MEM_H)
                * _mem((c - c0) / _MEM_C) * _mem((c1 - c) / _MEM_C))
        np.maximum(w, muc * hopw, out=w)
    return w


def beta_l(L: np.ndarray, bien: float) -> np.ndarray:
    """Phần của dải TRÊN biên `bien` tại L* (0 dưới xa, 1 trên xa, 0,5 đúng tại biên)."""
    return _mem((L - bien) / _MEM_L)


def _dung_bang() -> tuple[np.ndarray, np.ndarray]:
    """(tấm 2 kênh, bảng L*). Tấm k (k = 0…7, hàng k·NB + chỉ số b*, cột chỉ số a*) mang CẶP dải
    (k − 1, k): kênh 0 = dải dưới, kênh 1 = dải trên — một lần `remap` lấy đủ hai dải cần trộn. Tấm 0 là
    cặp (∅, dải 0): kênh 0 = 0, không bao giờ được dùng vì dưới biên đầu β = 1."""
    a = _A0 + np.arange(_NA, dtype=np.float64) * _BUOC
    b = _B0 + np.arange(_NB, dtype=np.float64) * _BUOC
    A, B = np.meshgrid(a, b)
    h, c = np.arctan2(B, A), np.hypot(A, B)
    dai = [np.zeros_like(h)] + [trong_so_dai(hop, h, c) for _, hop in DAI_L]
    tam = [np.stack([dai[k], dai[k + 1]], axis=-1) for k in range(len(DAI_L))]
    tam2 = np.ascontiguousarray(np.concatenate(tam, axis=0), dtype=np.float32)

    L = _L0 + np.arange(int(round((_L1 - _L0) / _BUOC_L)) + 1, dtype=np.float64) * _BUOC_L
    j = np.searchsorted(np.array(_BIEN), L + _MEM_L, side="right")      # dải chứa L* + mềm
    bien = np.array((-np.inf,) + _BIEN)[j]
    be = beta_l(L, bien)
    bl = np.stack([j * float(_NB), be], axis=-1)[None].astype(np.float32)  # (1, N, 2)
    return tam2, np.ascontiguousarray(bl)


def bang() -> tuple[np.ndarray, np.ndarray]:
    """Bảng tra (dựng lười, một lần mỗi tiến trình, ~8,7 MB)."""
    global _bang
    if _bang is None:
        with _bang_lock:
            if _bang is None:
                _bang = _dung_bang()
    return _bang


#: `cv2.remap` đòi MỌI cạnh (nguồn lẫn đích) < SHRT_MAX (đo 24/09: mảng 1×120 000 ném `-215`). Ảnh có cạnh
#: chạm trần (toàn cảnh ghép, lưới thử phẳng) đi đường dàn lại — phép ĐIỂM nên dàn hàng nào cũng cùng số.
_REMAP_TRAN = 32767
_DAN = 4096


def skin_weight_lab(lab: np.ndarray) -> np.ndarray:
    """
    Trọng số da 0..1 (float32, cùng H×W) của ảnh Lab (`core.to_lab`: L* 0..100, a*/b* đơn vị Lab).

    1 = lõi hộp da của dải L*; 6/7 hộp rộng; 4/7 hộp chuyển; 0 ngoài mọi hộp (xám, lam, lục, đỏ/cam
    rực). Liên tục theo cả ba trục (xem docstring đầu file). Chỉ đọc màu của chính pixel.
    """
    lab = np.asarray(lab, np.float32)
    if lab.ndim == 3 and max(lab.shape[:2]) < _REMAP_TRAN:
        return _trong_so(lab)
    phang = lab.reshape(-1, 3)
    n = phang.shape[0]
    ra = np.empty(n, np.float32)
    buoc = _DAN * (_REMAP_TRAN - 1)
    for i in range(0, n, buoc):
        m = phang[i:i + buoc]
        du = (-m.shape[0]) % _DAN
        if du:
            m = np.concatenate([m, np.zeros((du, 3), np.float32)])
        ra[i:i + buoc] = _trong_so(m.reshape(-1, _DAN, 3)).ravel()[:min(buoc, n - i)]
    return ra.reshape(lab.shape[:-1])


def _trong_so(lab: np.ndarray) -> np.ndarray:
    """Thân `skin_weight_lab` cho mảng (H, W, 3) có cạnh < `_REMAP_TRAN`."""
    tam, bl = bang()
    # Lát kênh là VIEW (không `cv2.split`: đo 24/09 mỗi lần tách ~4 ms @1600 — đắt hơn cả hai `remap`).
    L, a, b = lab[..., 0], lab[..., 1], lab[..., 2]
    # Phần theo L*: (hàng đầu tấm, β) — tra lân cận gần nhất trên bảng 1D.
    mx = (L - np.float32(_L0)) * np.float32(1.0 / _BUOC_L)
    lb = cv2.remap(bl, mx, np.zeros_like(mx), cv2.INTER_NEAREST, borderMode=cv2.BORDER_REPLICATE)
    x = (a - np.float32(_A0)) * np.float32(1.0 / _BUOC)
    y = (b - np.float32(_B0)) * np.float32(1.0 / _BUOC)
    # Kẹp b* TRONG tấm: tám tấm xếp chồng theo hàng, b* ngoài lưới mà không kẹp là đọc sang tấm kế bên (đo 24/09:
    # b* 85 ⇒ trọng số 0,21 thay vì 0). Hàng biên hai đầu tấm đều mang trọng số 0 (C* ≥ 72 / h < −0,23 rad) nên
    # kẹp về đó là đúng giá trị thật.
    np.clip(y, 0.0, float(_NB - 1), out=y)
    y += lb[..., 0]
    cap = cv2.remap(tam, x, y, cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT, borderValue=0.0)
    duoi = cap[..., 0]
    w = cap[..., 1] - duoi
    w *= lb[..., 1]
    w += duoi
    return w
