"""
Mask da và mask theo vùng giải phẫu.

=================================================================================================
ĐÂY LÀ NƠI 25 SLIDER TRỞ THÀNH 6 PHÉP XỬ LÝ
=================================================================================================
Evoto có ~25 thanh trượt trong bảng Portrait Retouching. Chúng KHÔNG phải 25 thuật toán — chúng
là tổ hợp của một nhúm phép xử lý dùng chung, áp lên các VÙNG khác nhau:

    1 lần face mesh  →  ~20 mask vùng giải phẫu  ×  6 phép xử lý  =  toàn bộ bảng điều khiển

Nên file này là hạ tầng, không phải tiện ích. Thêm một slider mới thường chỉ là thêm một vùng
ở đây, không phải viết thuật toán mới.

=================================================================================================
VÙNG ĐỊNH NGHĨA TRONG KHÔNG GIAN MẶT CHUẨN
=================================================================================================
Mọi vùng khai báo bằng toạ độ (u, v) với gốc ở trung điểm hai mắt, trục hoành theo đường nối hai
mắt, đơn vị = IPD. Không phải pixel, không phải chỉ số landmark.

Vì sao không dùng chỉ số landmark: chỉ số cho một ĐƯỜNG BIÊN, còn thứ cần ở đây là một MẢNG có
độ mềm ở rìa. Vùng "dưới mắt" không có đường biên giải phẫu nào cả — nó là một vệt mờ dần. Định
nghĩa bằng ellipse trong không gian chuẩn cho ra đúng thứ đó, và tự đúng ở mọi độ phân giải,
mọi độ nghiêng đầu.
"""

from __future__ import annotations

import itertools
import logging
import time

import cv2
import numpy as np

from .core import dilate_ellipse, feather, poly_mask, px
from .landmarks import Face

_LOG = logging.getLogger(__name__)

# --------------------------------------------------------------------------------------
# Bản đồ vùng giải phẫu — (tâm_u, tâm_v, bán_kính_u, bán_kính_v, xoay_độ)
#
# u dương = về phía mắt TRÁI trong ảnh, v dương = xuống dưới. Số liệu lấy từ tỉ lệ khuôn mặt
# chuẩn rồi hiệu chỉnh trên bốn ảnh mẫu.
#
# Vùng có hậu tố _l / _r là cặp trái-phải RIÊNG BIỆT. Mặt người không đối xứng, và ảnh chụp
# góc 3/4 thì hai nửa chiếu lên mặt phẳng ảnh với tỉ lệ khác hẳn nhau — một slider áp đều hai
# bên là chỉnh vừa bên này thì quá tay bên kia.
# --------------------------------------------------------------------------------------

class FaceFrame:
    """
    Đo các mốc giải phẫu THẬT của một khuôn mặt, trong không gian mặt chuẩn.

    Đây là thứ thay cho bảng số cứng trước đây. Bảng cũ khai `nose` ở v=0.36 và `perioral` ở
    v=0.98; đo trên bốn ảnh mẫu thì mũi thật nằm ở v=0.70 và môi thật ở v=1.19–1.28. Tức là
    vùng mũi bị đặt cao hơn mũi 0.34 IPD (113 px ở ảnh mẫu) và vùng quanh miệng cao hơn môi
    0.21 IPD — nên "chỉnh môi" thật ra đang chỉnh cánh mũi, đúng như người dùng báo.

    Bảng cứng sai vì nó chỉ đúng với MỘT tỉ lệ khuôn mặt ở MỘT góc chụp. Không gian chuẩn chỉ
    khử được tịnh tiến, xoay nghiêng và tỉ lệ (4 bậc tự do); nó KHÔNG khử được mặt quay ngang,
    mặt ngẩng cúi, hay chuyện người này trán cao hơn người kia. Bốn ảnh mẫu đều quay ngang
    10–21°, và đó là lý do má một bên chỉ được phủ 36–55% trong khi bên kia được 64–77%.

    Đo từ landmark thì mọi thứ đó tự đúng, vì landmark ĐÃ nằm trên khuôn mặt thật ở góc thật.
    """

    def __init__(self, face: Face):
        t = face.to_canonical
        self.oval = t(face.oval)
        self.eye = {"l": t(face.regions["eye_l"]), "r": t(face.regions["eye_r"])}
        self.brow = {"l": t(face.regions["brow_l"]), "r": t(face.regions["brow_r"])}
        self.nose = t(face.regions["nose"])
        self.lips = t(face.regions["lips"])

        self.oval_top = float(self.oval[:, 1].min())
        self.oval_bottom = float(self.oval[:, 1].max())
        self.brow_top = float(min(self.brow["l"][:, 1].min(), self.brow["r"][:, 1].min()))
        self.nose_bottom = float(self.nose[:, 1].max())
        self.nose_half_w = float(np.abs(self.nose[:, 0]).max())
        self.lips_top = float(self.lips[:, 1].min())
        self.lips_bottom = float(self.lips[:, 1].max())
        self.lips_c = self.lips.mean(axis=0)
        self.lips_half_w = float((self.lips[:, 0].max() - self.lips[:, 0].min()) / 2)

    def side(self, s: str) -> float:
        """
        Dấu của trục `u` cho hậu tố bên: `'l'` → +1, `'r'` → −1.

        QUY ƯỚC BÊN — ĐỌC KỸ, BẢN TRƯỚC GHI NGƯỢC Ở ĐÂY:

            hậu tố `_l` = MediaPipe LEFT = bên trái CỦA NGƯỜI ĐƯỢC CHỤP (subject_left)
                        = u DƯƠNG trong `Face.to_canonical`

        Đo được: landmark 473 (tâm mống mắt LEFT của MediaPipe) nằm ở `u = +0.500`, đúng bằng
        nửa IPD theo định nghĩa của không gian chuẩn.

        Trên ảnh KHÔNG lật, bên đó hiện ra ở nửa **PHẢI** của khung hình — vì người mẫu quay mặt
        về phía máy ảnh. Bình luận cũ ("+1 cho bên trái ảnh") lẫn hai hệ quy chiếu này với nhau
        và nói ngược: `u` dương là subject_left, KHÔNG phải image_left.

        Code vẫn luôn đúng; chỉ có bình luận sai. Nhưng một bình luận sai ở đúng chỗ định nghĩa
        quy ước thì nguy hiểm hơn không có bình luận: người sửa sau sẽ tin nó và đổi dấu cho
        "khớp", rồi mọi slider trái/phải đảo bên mà không có gì ném ngoại lệ.

        Khi viết API, report hay overlay, LUÔN ghi rõ đang dùng `subject_left/right` hay
        `image_left/right` — hai hệ này chỉ trùng nhau khi ảnh bị lật ngang.
        """
        return 1.0 if s == "l" else -1.0

    def nose_u(self, s: str) -> float:
        """
        Mép cánh mũi bên `s`, ĐO RIÊNG từng bên.

        Không dùng `nose_half_w` (là `max|u|`) cho cả hai: khi mặt quay, mũi lệch khỏi trục
        giữa của ảnh. Đo được trên ảnh mẫu — mép trái +0.374 nhưng mép phải chỉ −0.249. Lấy
        con số lớn hơn áp cho cả hai là ăn lẹm vào má bên hẹp đúng 0.125 IPD (41 px).
        """
        col = self.nose[:, 0]
        return float(col.max() if s == "l" else col.min())

    def eye_c(self, s: str) -> np.ndarray:
        return self.eye[s].mean(axis=0)

    def eye_outer_u(self, s: str) -> float:
        """Khoé mắt NGOÀI. Bên nào quay ra xa thì giá trị này tự nhỏ lại — đó là điều cần."""
        col = self.eye[s][:, 0]
        return float(col.max() if s == "l" else col.min())

    def eye_bottom(self, s: str) -> float:
        return float(self.eye[s][:, 1].max())

    def eye_half_w(self, s: str) -> float:
        return float((self.eye[s][:, 0].max() - self.eye[s][:, 0].min()) / 2)

    def oval_u_at(self, v: float, s: str) -> float:
        """
        Mép ngoài của khuôn mặt ở độ cao `v`, bên `s`.

        Đây là mấu chốt để vùng má và vùng hàm bám đúng khi mặt quay: nửa mặt quay ra xa bị co
        lại theo phối cảnh, và viền mặt thật co theo nó. Một bán kính cố định thì không.
        """
        sel = self.oval[np.abs(self.oval[:, 1] - v) < 0.35]
        if len(sel) == 0:
            sel = self.oval
        col = sel[:, 0]
        return float(col.max() if s == "l" else col.min())


def _blob(c_u: float, c_v: float, r_u: float, r_v: float, ang: float = 0.0):
    """Một ellipse mềm: (tâm_u, tâm_v, bán_kính_u, bán_kính_v, xoay_độ). Bán kính có sàn."""
    return (c_u, c_v, max(abs(r_u), 0.04), max(abs(r_v), 0.04), ang)


#: Tên mọi vùng. Giữ nguyên danh sách cũ để `wrinkle.py`, `dodgeburn.py`, `auto.py` không đổi.
REGION_NAMES = (
    "forehead", "glabella", "undereye_l", "undereye_r", "crowsfeet_l", "crowsfeet_r",
    "cheek_l", "cheek_r", "nasolabial_l", "nasolabial_r", "nose", "nostril_l", "nostril_r",
    "perioral", "marionette_l", "marionette_r", "chin", "jaw_l", "jaw_r", "tzone", "neck",
)

OUTSIDE_FACE = {"neck"}


def spec_for(face: Face, name: str) -> tuple[float, float, float, float, float]:
    """
    Tham số ellipse của một vùng, ĐO TỪ khuôn mặt này chứ không tra bảng.

    Mọi con số dưới đây là tỉ lệ giữa các mốc giải phẫu thật, không phải toạ độ tuyệt đối. Nhờ
    vậy trán cao thì vùng trán tự cao theo, mặt quay thì má bên xa tự hẹp lại theo viền mặt.
    """
    if name not in REGION_NAMES:
        raise KeyError(f"Vùng không tồn tại: {name!r}. Có: {sorted(REGION_NAMES)}")
    f = FaceFrame(face)

    if name == "forehead":
        # Từ ngay trên chân mày tới đỉnh viền mặt. `oval_top` là chỗ face mesh dừng lại, xem
        # ghi chú ở `skin()` về phần trán nằm CAO HƠN mốc đó.
        top, bot = f.oval_top, f.brow_top
        return _blob(0.0, (top + bot) / 2, f.oval_u_at((top + bot) / 2, "l") * 0.92,
                     max((bot - top) / 2, 0.12))

    if name == "glabella":
        inner_l = f.brow["l"][np.argmin(np.abs(f.brow["l"][:, 0]))]
        inner_r = f.brow["r"][np.argmin(np.abs(f.brow["r"][:, 0]))]
        c = (inner_l + inner_r) / 2
        return _blob(c[0], c[1], max(abs(inner_l[0] - inner_r[0]), 0.12), 0.16)

    if name in ("undereye_l", "undereye_r"):
        s = name[-1]
        c = f.eye_c(s)
        w = f.eye_half_w(s)
        # Ngay dưới bờ mi dưới. Bám mắt THẬT nên mặt quay thì bên xa tự hẹp lại — bản cũ dùng
        # bán kính cố định 0.32/0.17 cho CẢ HAI bên bất kể góc mặt.
        #
        # Hệ số 1.45/0.80 hiệu chỉnh từ số đo: `eye_half_w` trên bốn ảnh mẫu là 0.20–0.25 IPD,
        # nên muốn giữ đúng bề rộng giải phẫu mà bảng cũ đã dò ra (0.32) thì cần ×1.45. Bản đầu
        # tôi để ×1.02 và vùng chỉ còn 39% diện tích — rãnh lệ nằm ngoài mask, quầng thâm gần
        # như không được xử lý. Vị trí thì neo landmark, chỉ KÍCH THƯỚC mới lấy từ hiệu chỉnh.
        return _blob(c[0], f.eye_bottom(s) + w * 0.42, w * 1.45, w * 0.80,
                     -8 * f.side(s))

    if name in ("crowsfeet_l", "crowsfeet_r"):
        s = name[-1]
        c = f.eye_c(s)
        w = f.eye_half_w(s)
        # ×1.07 cùng lý do như `undereye`: khớp bề rộng 0.24 mà bảng cũ đã dò ra.
        return _blob(f.eye_outer_u(s) + f.side(s) * w * 0.45, c[1] + w * 0.15,
                     w * 1.07, w * 0.89, -20 * f.side(s))

    if name in ("cheek_l", "cheek_r"):
        s = name[-1]
        # Trên: bờ mi dưới. Dưới: mép trên của môi. Trong: cánh mũi. Ngoài: viền mặt Ở ĐÚNG
        # ĐỘ CAO ĐÓ. Bốn mốc đều là landmark thật, nên vùng tự co theo phối cảnh.
        v_top = f.eye_bottom(s) + 0.10
        v_bot = f.lips_top
        v_c = (v_top + v_bot) / 2
        u_in = f.nose_u(s) * 0.85
        u_out = f.oval_u_at(v_c, s) * 0.97
        return _blob((u_in + u_out) / 2, v_c, abs(u_out - u_in) / 2,
                     max((v_bot - v_top) / 2, 0.14), -8 * f.side(s))

    if name in ("nasolabial_l", "nasolabial_r"):
        s = name[-1]
        # Rãnh cười: từ cánh mũi chạy xuống khoé miệng.
        top = np.array([f.nose_u(s) * 0.95, f.nose_bottom])
        bot = np.array([f.side(s) * f.lips_half_w * 1.05, f.lips_bottom])
        c = (top + bot) / 2
        d = bot - top
        ang = float(np.degrees(np.arctan2(d[1], d[0]))) - 90.0
        return _blob(c[0], c[1], 0.16, max(np.linalg.norm(d) / 2, 0.14), ang)

    if name == "nose":
        c = f.nose.mean(axis=0)
        return _blob(c[0], c[1], f.nose_half_w * 1.05,
                     max((f.nose[:, 1].max() - f.nose[:, 1].min()) / 2, 0.16))

    if name in ("nostril_l", "nostril_r"):
        s = name[-1]
        half = abs(f.nose_u(s))
        return _blob(f.nose_u(s) * 0.62, f.nose_bottom - half * 0.18, half * 0.42, half * 0.32)

    if name == "perioral":
        # Bao quanh MÔI THẬT. Bản cũ đặt cố định ở v=0.98 trong khi môi thật ở v=1.19–1.28.
        return _blob(f.lips_c[0], (f.lips_top + f.lips_bottom) / 2,
                     f.lips_half_w * 1.45, max((f.lips_bottom - f.lips_top) / 2 * 1.7, 0.16))

    if name in ("marionette_l", "marionette_r"):
        s = name[-1]
        return _blob(f.side(s) * f.lips_half_w * 1.05,
                     f.lips_bottom + (f.oval_bottom - f.lips_bottom) * 0.35,
                     f.lips_half_w * 0.42,
                     max((f.oval_bottom - f.lips_bottom) * 0.32, 0.14), -12 * f.side(s))

    if name == "chin":
        # Từ dưới môi tới đáy viền mặt. Bản cũ khai v=1.30, trong khi cằm thật ở v=1.77–2.00 —
        # nên mask "cằm" đọc 0.000 ngay tại cằm và 49–77% trọng lượng của nó rơi lên MÔI.
        top, bot = f.lips_bottom, f.oval_bottom
        c_v = top + (bot - top) * 0.62
        return _blob(0.0, c_v, f.oval_u_at(c_v, "l") * 0.72, max((bot - top) * 0.38, 0.14))

    if name in ("jaw_l", "jaw_r"):
        s = name[-1]
        v_c = f.lips_bottom + (f.oval_bottom - f.lips_bottom) * 0.30
        u_out = f.oval_u_at(v_c, s)
        return _blob(u_out * 0.72, v_c, abs(u_out) * 0.34,
                     max((f.oval_bottom - f.lips_bottom) * 0.45, 0.16), -25 * f.side(s))

    if name == "tzone":
        # Trán + sống mũi: dải dọc giữa mặt, nơi hay bóng dầu.
        top, bot = f.oval_top, f.nose_bottom
        return _blob(0.0, (top + bot) / 2, f.nose_half_w * 1.5, (bot - top) / 2)

    # neck — dưới viền mặt, vùng DUY NHẤT nằm ngoài khuôn mặt theo định nghĩa.
    return _blob(0.0, f.oval_bottom + 0.55, f.oval_u_at(f.oval_bottom, "l") * 1.05, 0.55)


def canonical_grid(shape: tuple[int, int], face: Face) -> tuple[np.ndarray, np.ndarray]:
    """
    Lưới toạ độ mặt-chuẩn cho MỌI pixel của ảnh. Tính MỘT LẦN rồi dùng lại cho mọi vùng.

    Trước khi tách hàm này ra, mỗi vùng tự dựng lại `np.mgrid` rồi chạy `to_canonical` trên
    1.7 triệu điểm — nhân 21 vùng thành 907ms chỉ để vẽ mask. Nhưng phép biến đổi đó KHÔNG phụ
    thuộc vào vùng, chỉ phụ thuộc khuôn mặt. Tính một lần còn 43ms, và 21 vùng sau đó chỉ còn
    vài phép số học trên mảng có sẵn.

    Viết thẳng phép quay ở đây thay vì gọi `face.to_canonical` để tránh cấp phát mảng trung
    gian cỡ (H·W, 2) — ở 45 MP mảng đó là 360 MB.
    """
    h, w = shape
    ys, xs = np.mgrid[0:h, 0:w]
    dx = xs.astype(np.float32) - np.float32(face.center[0])
    dy = ys.astype(np.float32) - np.float32(face.center[1])
    c, s_ = np.float32(np.cos(-face.roll)), np.float32(np.sin(-face.roll))
    inv = np.float32(1.0 / face.ipd)
    u = (dx * c - dy * s_) * inv
    v = (dx * s_ + dy * c) * inv
    return u, v


#: Ngưỡng đi GPU cho `_ellipse`, tính bằng PIXEL của lưới. Dưới ngưỡng thì một vòng
#: np→GPU→np (phí cố định ~3–5 ms) ăn hết phần thắng: ở khổ xem trước 1600 px lưới chỉ
#: ~2,5 MP và bản CPU float32 đã ~9 ms. Ngưỡng 4 MP trùng đúng `reshape.MEMO_PREVIEW_PX` —
#: cùng một ranh giới «khổ nháp / khổ xuất» mà §K10 đã dùng cho ngân sách RAM.
_ELLIPSE_GPU_PX = 4_000_000

#: Lời khai của lượt `_ellipse` gần nhất — CÙNG HỢP ĐỒNG với `color.GPU_LAST` và
#: `reshape.GPU_LAST`: chỉ GHI, không ai đọc trong đường tính toán.
#:
#: VÌ SAO PHẢI CÓ (thêm 23/08/2026, mũi soát phiên 4). Bất biến 3 đòi «GPU hỏng ⇒ rơi CPU
#: LẶNG LẼ», và bản đầu hiểu «lặng lẽ» thành `except Exception: pass` — không log, không đếm,
#: không một biến nào. Đo được hậu quả: giả lập bốn kiểu hỏng (`mx.array` nổ · MemoryError ·
#: máy không có mlx · cờ tắt) thì cả bốn ra ảnh TRÙNG BIT và không ném — đúng — nhưng cũng
#: **không để lại một dòng nào**. Nghĩa là một máy khách mà Metal hỏng sau lời gọi đầu sẽ trả
#: giá 8,7× cho MỖI vùng, mỗi ảnh, mãi mãi, và không ai có cách nào biết. «Lặng lẽ với NGƯỜI
#: DÙNG» không có nghĩa là «vô hình với người sửa máy»: `color._doan_tinh` đã phân biệt đúng
#: hai thứ đó từ Đích 2, đây chỉ là chép lại đúng khế ước ấy.
#:   used=True            → vùng này VỪA tính trên GPU
#:   used=False, reason:  "luoi-nho"   = lưới < `_ELLIPSE_GPU_PX` (tấm chắn R2, cố ý)
#:                        "cong-dong"  = cờ `RETOUCH_GPU_XUAT=0` hoặc không có mlx/nền sai
#:                        "loi:<tên>"  = GPU nổ giữa chừng, đã rơi CPU — ảnh vẫn trùng bit
GPU_LAST: dict = {"used": False, "reason": "chua-chay"}

#: Đã kêu một tiếng về GPU hỏng chưa. Kêu ĐÚNG MỘT LẦN mỗi tiến trình: một lượt xuất gọi
#: `_ellipse` 22 lần và một lô 500 ảnh gọi 11 000 lần — cảnh báo mỗi lần là biến log thành
#: rác, mà rác thì không ai đọc. Lần đầu vào log, phần còn lại nằm ở `GPU_LAST`.
_ELLIPSE_DA_KEU = False


def _ellipse_vo_huong(spec, softness: float) -> tuple:
    """Bộ vô hướng của một ellipse, ÉP SẴN VỀ float32 — dùng chung cho cả CPU lẫn GPU.

    ÉP KIỂU LÀ CHỦ ĐÍCH, KHÔNG PHẢI DỌN DẸP. `np.radians` trả `np.float64`, và theo NEP 50
    một vô hướng numpy float64 nhân vào mảng float32 sẽ NÂNG CẢ CHUỖI lên float64 — đó
    chính là điều mã cũ làm, im lặng, ở mọi khổ ảnh. Giá của nó ở khổ xuất: mỗi tạm thời là
    8 byte/pixel (267 MB thay vì 133 MB trên hộp mặt 33 MP) và mọi phép chạy ở nửa thông
    lượng SIMD. Đo 23/08 trên hộp mặt 12,15 MP: 6 vùng **677 ms (f64) → 335 ms (f32), 2,02×**
    — trước khi có một dòng GPU nào.

    Giá đổi lại: kết quả không còn trùng bit với bản f64. Đo trên 6 vùng, hộp mặt 12,15 MP:
    **max|Δ| = 7,45e-07 … 1,49e-06** trên thang 0..1, tức **3,8e-04 mức u8** — thấp hơn ngưỡng
    nhìn ba bậc rưỡi độ lớn, và thấp hơn NGƯỠNG 1/255 của luật thi công 2 600 lần. Sai lệch
    này áp CHO CẢ preview lẫn export (cùng hàm), nên bất biến «duyệt nháp = nhận xuất» không
    bị đụng tới.
    """
    cu, cv_, ru, rv, ang = spec
    a = np.float32(np.radians(ang))
    return (np.float32(cu), np.float32(cv_),
            np.float32(np.cos(a)), np.float32(np.sin(a)),
            np.float32(1.0 / max(ru, 1e-6)), np.float32(1.0 / max(rv, 1e-6)),
            np.float32(1.0 / max(softness, 1e-6)), np.float32(1.0 - softness))


def _ellipse_cpu(gu: np.ndarray, gv: np.ndarray, vh: tuple) -> np.ndarray:
    """Thân float32 trên CPU. Bản GPU dưới đây phải là BẢN CHÉP TỪNG PHÉP của hàm này."""
    cu, cv_, ca, sa, inv_ru, inv_rv, inv_soft, inner = vh
    u = gu - cu
    v = gv - cv_
    ur = (u * ca + v * sa) * inv_ru
    vr = (v * ca - u * sa) * inv_rv
    d = np.sqrt(ur * ur + vr * vr)
    t = np.clip((np.float32(1.0) - d) * inv_soft + inner, np.float32(0.0), np.float32(1.0))
    return t * t * (np.float32(3.0) - np.float32(2.0) * t)      # smoothstep


def _ellipse_gpu(mx_, gu: np.ndarray, gv: np.ndarray, vh: tuple) -> np.ndarray:
    """
    Thân trên GPU (mlx) — CHÉP TỪNG PHÉP của `_ellipse_cpu`, không viết lại công thức.

    TRÙNG BIT, ĐÃ ĐO: 8 vùng × hộp mặt 33 MP và 6 vùng × hộp mặt 12 MP, `max|Δ| = 0,000e+00`
    so với `_ellipse_cpu`. Lý do nó trùng được (và Đích 1/Đích 2 thì không): chuỗi này chỉ
    có `-`, `*`, `+`, `sqrt`, `clip` — sáu phép mà mlx float32 khớp numpy từng bit trên máy
    này; không có `pow`, không có `exp`, không có phép gộp-tổng đổi thứ tự.

    LƯỚI NẠP LẠI MỖI LỜI GỌI, KHÔNG GIỮ THƯỜNG TRÚ. Đo 23/08 trên hộp mặt 33 MP (lưới 2×133
    MB): nạp mỗi lần 24,5 ms/vùng vs lưới-thường-trú 20,1 ms/vùng — mua 4,4 ms mỗi vùng để
    KHỎI giữ 266 MB suốt lượt xuất. Đúng luật §K10 «không đệm khi w×h > 4 MP»: bộ đệm GPU
    cũng là bộ đệm.

    `_GPU_LOCK` (§K8): toàn thân — nạp, tính, `eval`, đọc về — nằm trong ĐÚNG khoá của
    reshape. Hai luồng cùng vào Metal là sập tiến trình, và đường xuất chạy luồng khác đường
    preview (`ThreadingHTTPServer`), nên đây chính là kịch bản K8 mô tả.
    """
    from . import reshape
    cu, cv_, ca, sa, inv_ru, inv_rv, inv_soft, inner = vh
    with reshape._GPU_LOCK:
        try:
            U = mx_.array(gu) - float(cu)
            V = mx_.array(gv) - float(cv_)
            ur = (U * float(ca) + V * float(sa)) * float(inv_ru)
            vr = (V * float(ca) - U * float(sa)) * float(inv_rv)
            d = mx_.sqrt(ur * ur + vr * vr)
            t = mx_.clip((1.0 - d) * float(inv_soft) + float(inner), 0.0, 1.0)
            r = t * t * (3.0 - 2.0 * t)
            mx_.eval(r)
            # `copy=True` NÓI RA CHỨ KHÔNG ĐỂ NGẦM (làm rõ 23/08, mũi soát). `np.array()` vốn
            # đã copy theo mặc định, nên dòng này không đổi một bit — nhưng ở ĐÂY nó là điều
            # kiện SỐNG CÒN chứ không phải thói quen: `finally` ngay dưới gọi `clear_cache()`,
            # và một mảng còn chia bộ đệm với mlx sau lời gọi đó là đọc vào vùng đã nhả — hỏng
            # IM LẶNG, ra ảnh rác không ném. `color_gpu.doan_camera_raw` đã khai rõ vì đúng lý
            # do này; chỗ này thì đang dựa vào mặc định của numpy, tức dựa vào một thứ nằm
            # ngoài kho. Viết ra là khoá lại.
            return np.array(r, dtype=np.float32, copy=True)
        finally:
            # NHẢ NGAY, ĐỪNG ĐỂ «ĐUỔI SAU» (§K10). mlx giữ buffer đã cấp trong một cache riêng
            # theo mặc định; ở 33 MP một lượt vùng chạm đỉnh 1,86 GB bộ nhớ hợp nhất, và 16
            # vùng liên tiếp mà không nhả là đúng kiểu phình mà K10 cấm.
            mx_.clear_cache()


def _ellipse(shape: tuple[int, int], face: Face, spec, softness: float = 0.35,
             grid: tuple[np.ndarray, np.ndarray] | None = None) -> np.ndarray:
    """
    Vẽ một ellipse trong không gian mặt chuẩn ra mask ảnh, biên mềm dần.

    Biên mềm KHÔNG làm bằng cách blur mask cứng — làm vậy thì độ mềm phụ thuộc kích thước ảnh.
    Ở đây tính trực tiếp: khoảng cách chuẩn hoá tới tâm ellipse, rồi cho suy giảm bằng
    smoothstep. Nhờ vậy độ mềm là một TỈ LỆ của vùng, giống nhau ở mọi độ phân giải.

    HAI ĐƯỜNG, MỘT KẾT QUẢ (23/08/2026). Node này là khoản lớn thứ hai của một lượt xuất
    45 MP — **22 lời gọi** (16 trong đó qua `region`), **1 903 ms (7,6 %) ở ảnh mặt 27 % khung
    · 6 259 ms (11,6 %) ở ảnh mặt 74 %** — và nó là phép TỪNG PIXEL thuần tuý, không rẽ nhánh,
    không tuần tự. Đường GPU đi
    qua `reshape.gpu_xuat_dang_dung()` (mặc định BẬT, tắt bằng `RETOUCH_GPU_XUAT=0`) và
    **trùng bit tuyệt đối** với đường CPU ngay dưới nó, nên không có bất kỳ «preview khác
    export» nào để mà canh. GPU nổ giữa chừng ⇒ rơi CPU LẶNG LẼ (bất biến 3), cùng khế ước
    với `color._doan_tinh`.
    """
    gu, gv = grid if grid is not None else canonical_grid(shape, face)
    vh = _ellipse_vo_huong(spec, softness)

    global _ELLIPSE_DA_KEU
    ly_do = "luoi-nho"
    if gu.size >= _ELLIPSE_GPU_PX:
        from . import reshape
        ly_do = "cong-dong"
        if reshape.gpu_xuat_dang_dung():
            try:
                r = _ellipse_gpu(reshape._mlx_core(), gu, gv, vh)
                GPU_LAST.update(used=True, reason="")
                return r
            except Exception as exc:
                # KHÔNG NÉM: mask không được phép chết vì một đường tăng tốc tuỳ chọn. Rơi
                # xuống bản CPU ngay dưới — CÙNG TỪNG BIT, chỉ chậm hơn.
                # Nhưng «không ném» ≠ «không để lại dấu»: kêu MỘT tiếng ở mức WARNING cho lần
                # đầu (người sửa máy cần biết máy này đang chạy chậm 8,7× vì Metal hỏng) rồi
                # im, và để `GPU_LAST` mang lý do cho khối `gpu` của `GET /health` + test
                # (route có thật từ 24/08 — trước đó chú thích này hứa một `/debug` không
                # tồn tại, gate ở `test_health_gpu.py`). Xem khối chú thích của
                # `GPU_LAST` về vì sao bản đầu (`except: pass` trần) là một lỗ quan sát.
                ly_do = f"loi:{type(exc).__name__}"
                if not _ELLIPSE_DA_KEU:
                    _ELLIPSE_DA_KEU = True
                    _LOG.warning(
                        "masks._ellipse: GPU nổ (%s: %s) — rơi về CPU, ảnh KHÔNG đổi một bit, "
                        "chỉ chậm hơn ~8,7×. Chỉ kêu một lần mỗi tiến trình; "
                        "đặt RETOUCH_GPU_XUAT=0 để tắt hẳn đường GPU.",
                        type(exc).__name__, exc)
    GPU_LAST.update(used=False, reason=ly_do)
    return _ellipse_cpu(gu, gv, vh)


def region(shape, face: Face, name: str, softness: float = 0.35,
           clip: bool | None = None, grid=None, clip_mask=None) -> np.ndarray:
    """
    Mask của một vùng trong `REGION_NAMES` (ellipse đo bởi `spec_for`), mặc định CẮT THEO VIỀN MẶT.

    Vì sao phải cắt: bản đồ vùng là các ellipse ĐỐI XỨNG trong không gian mặt chuẩn, nhưng
    khuôn mặt thật chiếu lên ảnh thì không đối xứng. Đo trên ảnh mẫu có đầu hơi quay: vùng
    `jaw_l` chỉ còn 36% nằm trong viền mặt trong khi `jaw_r` được 96% — nửa bị quay ra xa bị
    co lại theo phối cảnh, còn ellipse thì không co theo.

    Cắt theo viền là cách sửa ĐÚNG chứ không phải chắp vá, vì mệnh đề "một vùng trên khuôn mặt
    không thể nằm ngoài khuôn mặt" luôn đúng. Nắn toạ độ ellipse cho vừa một tấm ảnh cụ thể thì
    chỉ đúng với tấm đó.
    """
    m = _ellipse(shape, face, spec_for(face, name), softness, grid)
    if clip is None:
        clip = name not in OUTSIDE_FACE
    if clip:
        # `clip_mask` cho phép người gọi truyền vào bản đã tính sẵn. Không có nó thì 21 vùng
        # sẽ dựng lại cùng một fillPoly + Gaussian 21 lần — chiếm gần nửa thời gian dựng mask.
        m = m * (clip_mask if clip_mask is not None
                 else feather(face_oval(shape, face), px(face.ipd, 0.02)))
    return m


def _poly(shape, pts: np.ndarray, grow: float = 0.0) -> np.ndarray:
    """
    Tô đặc một đa giác, có thể nở thêm `grow` pixel.

    Thân hàm dọn sang `core.poly_mask` — CÙNG phép tính, chỉ khác chỗ làm việc (xem ghi chú ở
    đó). Kết quả trùng từng pixel với bản cũ; ở ảnh 44,8 MP nhanh hơn 2,1–7,2 lần.
    """
    return poly_mask(shape, pts, grow)


def face_oval(shape, face: Face, grow: float = 0.0) -> np.ndarray:
    return _poly(shape, face.oval, grow)


def skin_tone(bgr: np.ndarray, cr=(133.0, 173.0), cb=(77.0, 127.0)) -> np.ndarray:
    """
    Lọc tông da trong YCrCb.

    Dùng để TINH CHỈNH mask hình học, không phải để thay nó: bộ lọc tông da một mình sẽ bắt
    nhầm phông nền màu be, tay, và tóc nâu sáng. Nhân với mask khuôn mặt thì phần nhầm biến mất,
    còn phần nó thật sự giỏi — cắt chính xác quanh viền tóc và lông mày — thì giữ lại.
    """
    u8 = bgr if bgr.dtype == np.uint8 else np.clip(bgr * 255, 0, 255).astype(np.uint8)
    ycc = cv2.cvtColor(u8, cv2.COLOR_BGR2YCrCb)
    m = cv2.inRange(ycc, (0, int(cr[0]), int(cb[0])), (255, int(cr[1]), int(cb[1])))
    return m.astype(np.float32) / 255.0


def protect(shape, face: Face, iris_scale: float = 1.15) -> np.ndarray:
    """
    Mask BẢO VỆ — trả về 1 ở nơi được phép xử lý, 0 ở nơi cấm.

    Cấm ở đâu: mống mắt và con ngươi. Đây là vùng nhạy nhất trên toàn ảnh. Làm mịn con ngươi
    thì mắt mất sức sống; bóp mặt mà mống mắt méo theo thì lộ ngay lập tức, kể cả người không
    biết gì về retouch cũng thấy "sai sai". Mọi phép trong engine phải nhân với mask này.

    =============================================================================================
    CHỈ DỰNG TRONG HỘP QUANH HAI MẮT — ảnh ra không đổi một bit
    =============================================================================================
    Đo ở khổ đầy 45 MP: mặt nạ này chặn **0,214 % số pixel**, mà bản trước cấp phát và làm mờ cả
    44,8 triệu pixel để có được chúng — 80 ms mỗi lần dựng.

    MỘT CÁI BẪY ĐÃ SUÝT DẪM PHẢI, ghi lại vì nó sẽ quay lại: "ngoài hộp thì mask bằng 1, mà làm
    mờ số 1 thì vẫn ra 1" là SAI. Quét cả 200 cỡ kernel lẻ từ 1 tới 399: **78 cỡ cho ra
    0,99999982–0,99999994 chứ không phải 1,0** — kernel Gauss của OpenCV được chuẩn hoá bằng
    phép chia float, và tổng các hệ số đã chuẩn hoá không tròn về đúng 1 ở mọi cỡ. Điền 1,0 ra
    ngoài hộp là đổi ảnh ở chữ số cuối, trên khắp khung, cho MỌI phép nhân với mặt nạ này.

    Nên hằng số điền ngoài hộp KHÔNG được viết tay: nó được ĐO bằng đúng lời gọi OpenCV đó trên
    một mảnh toàn 1 (`_blur_of_ones`), tức chính con số mà bản cũ đặt ở đấy.

    Hộp phải rộng hơn hai vòng tròn ÍT NHẤT một kernel: pixel nào còn "nhìn thấy" phần mask khác
    1 trong cửa sổ Gauss của nó thì phải nằm trong hộp. Mép hộp lúc đó toàn 1,0, nên
    `BORDER_REPLICATE` của mảnh nhân bản đúng cái mà ảnh đầy đủ cũng có ở đó.
    """
    h, w = int(shape[0]), int(shape[1])
    r = float(face.iris_r_px) * float(iris_scale)
    k = px(face.ipd, 0.012)                       # cạnh kernel Gauss, luôn lẻ
    reach = int(np.ceil(r)) + int(k) + 2          # bán kính vòng + cả kernel + lề an toàn

    xs = [float(c[0]) for c in (face.eye_l, face.eye_r)]
    ys = [float(c[1]) for c in (face.eye_l, face.eye_r)]
    x0 = max(0, int(np.floor(min(xs))) - reach)
    x1 = min(w, int(np.ceil(max(xs))) + reach + 1)
    y0 = max(0, int(np.floor(min(ys))) - reach)
    y1 = min(h, int(np.ceil(max(ys))) + reach + 1)

    out = np.full((h, w), _blur_of_ones(k), np.float32)
    if x1 <= x0 or y1 <= y0:
        return out                                # hai mắt nằm ngoài khung — không cấm gì cả
    sub = np.ones((y1 - y0, x1 - x0), np.float32)
    for c in (face.eye_l, face.eye_r):
        cv2.circle(sub, (int(round(c[0])) - x0, int(round(c[1])) - y0),
                   int(round(r)), 0.0, -1, cv2.LINE_AA)
    out[y0:y1, x0:x1] = feather(sub, k)
    return out


#: Giá trị mà `feather` trả về ở một vùng toàn 1 — xem khối bẫy trong `protect`. Đo một lần cho
#: mỗi cỡ kernel (dăm cỡ trong cả phiên), trên một mảnh 8×8 nên gần như miễn phí.
_ONES_BLUR: dict[int, float] = {}


def _blur_of_ones(k: int) -> float:
    v = _ONES_BLUR.get(int(k))
    if v is None:
        v = float(feather(np.ones((8, 8), np.float32), int(k))[4, 4])
        _ONES_BLUR[int(k)] = v
    return v


def forehead_extension(bgr: np.ndarray, face: Face, base: np.ndarray, *,
                       reach: float = 0.85, tol: float = 2.2,
                       grid=None) -> np.ndarray:
    """
    Phần TRÁN nằm NGOÀI face oval — thứ MediaPipe cố ý không mô hình hoá.

    VÌ SAO PHẢI CÓ. Face mesh dừng ở khoảng chân tóc thấp, không phải ở chân tóc thật. Đo dọc
    trục giữa trên bốn ảnh mẫu: mask da dừng ở 0.44–0.50 IPD trên chân mày, trong khi da còn
    chạy tiếp tới 0.83–0.98 IPD. Thiếu 0.39–0.50 IPD, tức 414–660 px ở kích thước xuất — một
    dải trán thật nhận ĐÚNG 0 hiệu ứng nằm sát một vùng nhận đủ, và mắt đọc ra là một đường kẻ
    ngang. Đó chính là vệt xám cắt ngang trán mà người dùng chụp lại.

    Đa giác landmark KHÔNG chữa được: không có landmark nào ở trên đó để mà nối.

    CÁCH LÀM. Nới vùng TÌM KIẾM lên trên theo không gian mặt chuẩn, rồi lọc trong đó bằng chính
    MÀU DA đo được của người này — không phải bằng một ngưỡng định sẵn. Tóc trượt phép lọc vì nó
    tối hơn và lệch sắc; phông nền cũng vậy. Ngưỡng đo từ ảnh nên nó tự đúng với mọi tông da và
    mọi kiểu ánh sáng, đúng nguyên tắc đã dùng cho `shine_base_pct` và `undereye`.

    Đây là công việc phụ thuộc ẢNH, không phụ thuộc slider, nên nó nằm trong `MaskCache` và chạy
    một lần cho mỗi ảnh.
    """
    h, w = bgr.shape[:2]
    gu, gv = grid if grid is not None else canonical_grid((h, w), face)
    ff = FaceFrame(face)

    # Dải tìm kiếm: từ đỉnh oval đi lên `reach`, rộng bằng bề ngang oval ở đỉnh.
    half = max(abs(ff.oval_u_at(ff.oval_top + 0.15, "l")),
               abs(ff.oval_u_at(ff.oval_top + 0.15, "r"))) * 1.05
    band = ((gv < ff.oval_top + 0.05) & (gv > ff.oval_top - reach) &
            (np.abs(gu) < half)).astype(np.float32)
    if band.sum() < 16:
        return np.zeros((h, w), np.float32)

    # Tông da tham chiếu: lấy từ chính phần mask đã CHẮC CHẮN đúng.
    lab = cv2.cvtColor(np.clip(bgr, 0, 1).astype(np.float32), cv2.COLOR_BGR2Lab)
    seed = base > 0.6
    if seed.sum() < 64:
        return np.zeros((h, w), np.float32)
    ref = np.array([np.median(lab[..., i][seed]) for i in range(3)], np.float32)
    # Độ tản của chính vùng da đó quyết định ngưỡng — da loang lổ thì nới, da đều thì siết.
    spread = np.array(
        [max(float(np.percentile(np.abs(lab[..., i][seed] - ref[i]), 75)), 1e-3) for i in range(3)],
        np.float32)

    # Khoảng cách chuẩn hoá. a* và b* nặng gấp đôi L*: tóc và da có thể trùng độ sáng dưới đèn
    # studio, nhưng gần như không bao giờ trùng sắc.
    d = np.stack([(lab[..., i] - ref[i]) / spread[i] for i in range(3)], axis=-1)
    dist = np.sqrt(d[..., 0] ** 2 + 2.0 * d[..., 1] ** 2 + 2.0 * d[..., 2] ** 2)
    keep = np.clip((tol - dist) / max(tol * 0.45, 1e-3), 0.0, 1.0)
    keep = (keep * keep * (3 - 2 * keep)).astype(np.float32)

    m = band * keep
    # Dọn đốm: sợi tóc lẻ lọt lưới màu sẽ để lại lỗ nhỏ trong mask, và lỗ nhỏ trên trán đọc ra
    # là vết lấm tấm sau khi làm mịn. Đóng theo bán kính tỉ lệ IPD nên mọi độ phân giải như nhau.
    k = px(face.ipd, 0.035, minimum=3)
    m = cv2.morphologyEx(m, cv2.MORPH_CLOSE,
                         cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k, k)))
    return feather(m, px(face.ipd, 0.03))


def _forehead_band(shape, face: Face, reach: float, grid=None) -> np.ndarray:
    """
    DẢI TRÁN phía trên đỉnh oval, biên mềm — phần khuôn mặt mà face mesh cố ý không mô hình
    hoá (xem `forehead_extension`: da thật chạy tới 0.83–0.98 IPD trên chân mày trong khi
    oval dừng ở 0.44–0.50).

    Dùng làm MIẾNG NỐI cho viền cắt của mask da nhánh model: viền `face_oval` nở 0.25 IPD
    tự nó CẮT CỤT dải trán mà chính model đã phân loại đúng là da — đo 08/08/2026 trong
    hành lang chân tóc (băng ±0.15·IPD quanh ranh tóc-da): Henry-Winkler mất 14 729 px,
    BCPP_03062026_L3_8 mất 23 062 px alpha-da>0.5 chỉ vì viền cắt. Hình dạng dải lấy
    NGUYÊN VĂN theo dải tìm kiếm của `forehead_extension` (cùng half, cùng mốc oval_top);
    feather 0.10 IPD đúng bằng feather của viền oval để hai mép cùng độ mềm.
    """
    h, w = int(shape[0]), int(shape[1])
    gu, gv = grid if grid is not None else canonical_grid((h, w), face)
    ff = FaceFrame(face)
    half = max(abs(ff.oval_u_at(ff.oval_top + 0.15, "l")),
               abs(ff.oval_u_at(ff.oval_top + 0.15, "r"))) * 1.05
    band = ((gv < ff.oval_top + 0.10) & (gv > ff.oval_top - reach) &
            (np.abs(gu) < half)).astype(np.float32)
    return feather(band, px(face.ipd, 0.10))


#: Trần lớp hair của segment cho phép thu hồi — nằm GIỮA hai đám đo được trên mảnh cắt
#: Henry: vùng hụt thái dương p50 = 0.026 / p90 = 0.541, tóc ĐẶC p50 = 0.913. Ngưỡng cao
#: hơn ăn vào khối tóc thật; thấp hơn bỏ đói cụm tóc-lơ-thơ-trên-da mà cả hai model toàn
#: khung đều gọi là da (số quét trong bảng nghiệm thu 08/08/2026).
_RECLAIM_HAIR_MAX = 0.45


def moc_geodesic_mem(cur: np.ndarray, eligible: np.ndarray, r: int, fk: int,
                     ra: np.ndarray | None = None) -> np.ndarray | None:
    """
    MỌC GEODESIC 4 bước từ `cur`, chỉ trong `eligible`, rồi làm mềm mép — trả None nếu không
    mọc được pixel nào. `ra` là khung float32 toàn 0 để ghi kết quả (tránh cấp phát lần nữa).

    Mỗi bước là `dilate(grown, r) ∧ eligible ∨ cur`: hạt gốc luôn được giữ, và chỉ ô nào
    `eligible` cho phép mới được đứng lại — nên vùng thu hồi bám liền mạch vào mask da hiện
    có thay vì nhảy cóc sang tai/vật thể rời (xem `hairline_reclaim`).

    ═══ CHỈ TÍNH TRONG HỘP CỦA `eligible`, NỚI r — và ảnh ra KHÔNG ĐỔI MỘT BIT ═══
    Kết quả cuối là `grown ∧ eligible`, nên chỉ pixel NẰM TRONG `eligible` có tiếng nói.
    Ngoài hộp `eligible` thì `eligible = 0`, nên ở đó MỌI vòng rút gọn về `grown = cur`:
    không có gì lan ra rồi lan ngược vào. Quy nạp theo vòng: nếu `grown` đúng trên cả lát
    cắt ở vòng k, thì ở vòng k+1 mỗi pixel TRONG hộp `eligible` đọc xa nhất r ô — vẫn nằm
    trong lát cắt — nên nó đúng; còn pixel trong LỀ có `eligible = 0` nên nó bằng `cur`, thứ
    lát cắt đã mang sẵn. Vòng 1 đúng vì `cur` được chép nguyên trong lát cắt.

    Feather cũng chỉ chạy trong hộp, nới thêm `fk`: ngoài đó `added` bằng 0, mà làm mờ toàn
    số 0 vẫn ra 0 — lề `fk` rộng gấp đôi bán kính hạt nhân (`core.blur` lấy `fk` làm CẠNH),
    nên pixel nào có giá trị khác 0 đều đọc trọn cửa sổ Gauss của nó bên trong lát cắt. Mép
    lát cắt trùng mép ảnh thì `BORDER_REPLICATE` của hai bên cũng là một.

    VÌ SAO ĐÁNG: `grown` khởi đầu bằng CẢ mask da, nên `dilate_ellipse` tự cắt hộp bao theo
    khuôn mặt, trong khi hành lang chân tóc hẹp hơn. ĐO 26/08 trên `BCPP_03062026_L3_8` 45 MP
    (r = 85), hai lượt cũ/mới xen kẽ trong cùng cửa sổ đo — tổng `dilate_ellipse` của cả lượt
    xuất 3 228 / 3 310 ms → 2 820 / 2 903 ms (−12,5 %), `hairline_reclaim` 7 902 / 8 108 →
    7 346 / 7 393 ms (−8,4 %). Đừng hứa hơn thế: lợi này nhỏ hơn nhiễu của TỔNG lượt xuất
    (±5 % khi máy có tải), nên nó chỉ đọc được ở mức NODE. Đối chứng trùng bit (sha256 file
    giao khách của 4 ảnh BCPP không đổi): `tests/test_hairline_hop.py`.
    """
    h, w = eligible.shape[:2]
    if not eligible.any():
        return None
    ys, xs = np.nonzero(eligible)
    hy0, hy1 = max(int(ys.min()) - r, 0), min(int(ys.max()) + r + 1, h)
    hx0, hx1 = max(int(xs.min()) - r, 0), min(int(xs.max()) + r + 1, w)
    # `ascontiguousarray`: lát cắt là view có sải bước — `cv2.bitwise_*` sẽ tự chép lại ở mỗi
    # vòng, tức trả lại đúng cái vừa tiết kiệm được.
    el_h = np.ascontiguousarray(eligible[hy0:hy1, hx0:hx1])
    cur8 = np.ascontiguousarray(cur[hy0:hy1, hx0:hx1]).astype(np.uint8)
    grown = cur8
    for _ in range(4):
        grown = cv2.bitwise_or(
            cv2.bitwise_and(dilate_ellipse(grown, r).astype(np.uint8), el_h), cur8)
    add_h = (grown > 0) & (el_h > 0)
    if not add_h.any():
        return None
    fy0, fy1 = max(hy0 - fk, 0), min(hy1 + fk, h)
    fx0, fx1 = max(hx0 - fk, 0), min(hx1 + fk, w)
    added = np.zeros((fy1 - fy0, fx1 - fx0), np.float32)
    added[hy0 - fy0:hy1 - fy0, hx0 - fx0:hx1 - fx0] = add_h
    out = np.zeros((h, w), np.float32) if ra is None else ra
    out[fy0:fy1, fx0:fx1] = feather(added, fk)
    return out


def hairline_reclaim(bgr: np.ndarray, face: Face, base: np.ndarray, alpha: np.ndarray,
                     bound: np.ndarray, *, tol: float = 2.2, grid=None,
                     field=None) -> np.ndarray:
    """
    Thu hồi DẢI CHÂN TÓC mà parser bỏ sót trên MẢNH CẮT — phần cộng thêm cho mask da.

    VÌ SAO PHẢI CÓ (đo 08/08/2026, không đoán). Pipeline dựng `MaskCache` trên hộp cắt
    quanh mặt (pad 0.55 IPD), nên faceparse chạy trên MẢNH CẮT — mất ngữ cảnh mái tóc bị
    hộp xén. Đo alpha-da THÔ hai ngữ cảnh trên 5 ảnh demo, trong hành lang chân tóc
    (±0.15·IPD quanh ranh tóc-da): mảnh cắt HỤT MỘT CHIỀU so với toàn khung —
    Henry-Winkler 10 124 px, demo_train_20 8 698 px (chiều ngược lại ≤153 px) — và cái hụt
    tụ thành vệt tóc mai/thái dương (u≈±0.9) + mép trán: đúng chỗ vệt ridge «trán sát chân
    tóc» không nhận lực (đo 08/08 trên Henry-Winkler, riêng phần DA THẬT loại tóc>0.3: forehead_100
    att +0.516, đích +0.654 — hụt 0.138).

    HÀNH LANG LÀ VÙNG TRỘN, MÀU TỪNG PIXEL KHÔNG TÁCH ĐƯỢC — đo rồi mới bỏ: tóc mai lơ
    thơ phủ trên da làm pixel lệch sắc (dist Lab p50 = 3.51, lọc tol 2.2 chỉ giữ 10.3%
    hành lang), trong khi CẢ hai model nhìn toàn khung đều gọi cả dải là DA ở mức vùng.
    Việc né từng SỢI tóc là của mask tóc con + dải cấm viền phía hạ nguồn (wrinkle W1a),
    không phải của mask da — mask da mà đục lỗ theo sợi thì blemish/skintone loang lổ.

    TRỌNG TÀI LÀ MODEL THỨ HAI. Hai model sai theo hai kiểu khác nhau: EasyPortrait trên
    mảnh cắt xói mòn hành lang; selfie-segmenter (lưới 256, có LỚP TÓC riêng) thì không —
    đo trên chính mảnh cắt Henry: lớp hair tại vùng hụt thái dương p50 = 0.026, tại tóc
    ĐẶC p50 = 0.913. Tách một trời một vực, và nó rẻ (memo một lần mỗi ảnh). Một pixel
    chỉ được thu hồi khi ĐỦ NĂM điều:

      * bám liền mạch vào mask da hiện có (mọc geodesic từ biên, mỗi bước 0.05·IPD,
        4 bước — tầm với 0.20·IPD phủ độ xói mòn đo được p99 0.150 / max 0.177·IPD,
        không cho mask trôi tự do, không nhảy cóc sang tai/vật thể rời);
      * parser nói KHÔNG-phải-da (`alpha < 0.5`) — đúng tập pixel bị xói mòn; nhờ điều
        này cổ/ngực (parser nói LÀ da, viền oval cố ý cắt) không bao giờ bị thu hồi;
      * KỀ TÓC (cách khối `hair > 0.5` ≤ 0.25·IPD) hoặc nằm trong dải trán trên oval —
        «hành lang chân tóc» theo đúng nghĩa đen. Thiếu điều kiện này thì bốn điều kia
        vô tình khớp cả VÀNH MI MẮT, viền lỗ mũi, khoé miệng (par thấp, màu như da,
        hair = 0) — đo bcpp8 preset nặng: 9 607 px đổi >5/255 ngoài hành lang, tụ đúng
        mi mắt/lỗ mũi; thêm điều kiện kề-tóc thì về ~0. Nhánh dự phòng không có lớp
        hair thì chỉ cho thu hồi trong dải trán;
      * màu MỨC VÙNG (Lab trên ảnh đã mượt 0.04·IPD — sợi lơ thơ trung bình về tông da)
        cách tông da đo được < 2.5·tol: vai trò CHẶN NỀN/ÁO (nền dist > 10, tóc đặc p10
        = 7.1, hành lang p50 = 3.8 — trần 5.5 nằm giữa hai đám), KHÔNG phải tách tóc;
      * nằm trong `bound` (viền mặt đã nới + dải trán) và TRÊN đường `lips_top − 0.10`
        — hành lang chân tóc của chiến dịch trán/thái dương sống Ở TRÊN miệng; dưới mốc
        đó là lãnh địa vùng nở marionette/perioral của wrinkle (đo 08/08: cho thu hồi
        tới lips_bottom+0.30 thì vệt tóc mai v≈1.2–1.9 lọt vào vùng nở, chuẩn hoá vùng
        xê dịch và marionette_50 tụt +0.366 → +0.352 dưới đích +0.361; siết về
        lips_top−0.10 thì hết), và cũng không cho mọc xuống cằm/cổ áo.

    KHÔNG có segment (chưa bootstrap) thì lùi về lọc màu CHẶT từng pixel (tol nguyên) —
    thu hồi ít đi chứ không thu hồi bừa: suy giảm, không sập, đúng khế ước model phụ trợ.

    Giá trị vùng thu hồi = 1.0 (đã lọc tóc bằng ngưỡng lớp hair ở trên — xem chú thích
    tại chỗ gán) + feather 0.03·IPD ở mép. Trả về phần CỘNG THÊM (0 ở nơi không thu hồi);
    người gọi `np.maximum` vào mask. Chỉ phụ thuộc ảnh + face — đúng hợp đồng MaskCache,
    không đọc slider.
    """
    h, w = bgr.shape[:2]
    zero = np.zeros((h, w), np.float32)
    seed = base > 0.6
    if int(seed.sum()) < 64:
        return zero
    cur = base > 0.5
    if not cur.any():
        return zero

    # ═══ BLUR σ68 + Lab + dist CHỈ TRONG HỘP CẦN — và ảnh ra KHÔNG ĐỔI MỘT BIT (27/08) ═══
    # VÌ SAO: cụm smooth→Lab→dist bên dưới trước đây chạy trên CẢ khung — ở 45 MP riêng cú
    # GaussianBlur σ = 0.04·IPD ≈ 68–90 là ~1,7 s MỖI lời gọi (mà mỗi lượt xuất gọi reclaim
    # hai lần). Nhưng MỌI người đọc của `lab`/`dist` đều sống trong hộp `bound`:
    #   · `ref`/`spread` đọc `lab` tại `seed` — seed = base>0.6, base = par·bound ≤ bound
    #     nên seed ⊂ (bound>0.5); phòng hờ hợp đồng đổi, hộp lấy cả seed|cur vào;
    #   · `dist` chỉ được tiêu qua `eligible` (⊂ bound>0.5) và qua `val·out` — mà `out` của
    #     `moc_geodesic_mem` chỉ khác 0 trong bbox(eligible) nới (r mọc + fk feather).
    # Nên chỉ cần dist ĐÚNG trong hộp N = bbox(bound>0.5 | seed | cur) nới (r + fk); ngoài N
    # đặt +inf: `anti` thành False (inf < ngưỡng là False) và `keep` clip về 0 — y hệt số
    # phận của các pixel đó ở bản cả-khung (bị eligible/out = 0 nuốt), từng bit.
    # Lề blur: hộp tính W = N nới đúng bán kính kernel cv2 TỰ SUY (cùng công thức
    # `wrinkle._ban_kinh_gauss` — không import được vì wrinkle import masks; hụt MỘT pixel
    # là hàng sát mép N đọc biên replicate của mảnh thay vì hàng xóm thật, tức ảnh đổi).
    # Mép W trùng mép ảnh thì BORDER_REPLICATE hai bên là một. Đối chứng trùng bit: sha256
    # mảng render 2 ảnh BCPP 45 MP preset nặng khớp trước/sau (đo 27/08, mũi E3; thêm so mảng
    # từng-call cũ↔mới 4/4 `np.array_equal`) + test_hairline_hop.
    sig = 0.04 * float(face.ipd)
    fk_pad = px(face.ipd, 0.03)                      # cạnh feather của reclaim (≥ 2·bán kính)
    r_moc = max(3, int(round(0.05 * face.ipd)))      # đúng r mọc geodesic bên dưới
    kg = (int(round(sig * 8.0 + 1.0)) | 1) // 2 + 2  # bán kính kernel cv2 (float, ksize=0) + lề
    mb = (bound > 0.5) | seed | cur
    ys_b, xs_b = np.nonzero(mb)
    pad_can = r_moc + fk_pad
    ny0, ny1 = max(int(ys_b.min()) - pad_can, 0), min(int(ys_b.max()) + pad_can + 1, h)
    nx0, nx1 = max(int(xs_b.min()) - pad_can, 0), min(int(xs_b.max()) + pad_can + 1, w)
    wy0, wy1 = max(ny0 - kg, 0), min(ny1 + kg, h)
    wx0, wx1 = max(nx0 - kg, 0), min(nx1 + kg, w)
    # Màu mức vùng: mượt 0.04·IPD rồi mới sang Lab — đo cho thấy mượt thêm KHÔNG kéo tóc
    # đặc lại gần da (p10 7.14 ở 0.04 so với 6.54 thô) mà giữ nguyên tách lớp.
    # `ascontiguousarray`: lát cắt 3 kênh có sải bước hàng — chép một lần cho cv2 đọc thẳng.
    smooth = cv2.GaussianBlur(
        np.clip(np.ascontiguousarray(bgr[wy0:wy1, wx0:wx1]), 0, 1).astype(np.float32),
        (0, 0), sig, borderType=cv2.BORDER_REPLICATE)
    lab = cv2.cvtColor(smooth, cv2.COLOR_BGR2Lab)
    # `seed` ⊂ N ⊂ vùng-đúng của W (cách mép W ≥ kg trừ chỗ trùng mép ảnh) — median/percentile
    # ăn cùng MỘT tập giá trị với bản cả-khung, thứ tự không đổi kết quả của hai phép đó.
    seed_w = seed[wy0:wy1, wx0:wx1]
    ref = np.array([np.median(lab[..., i][seed_w]) for i in range(3)], np.float32)
    spread = np.array(
        [max(float(np.percentile(np.abs(lab[..., i][seed_w] - ref[i]), 75)), 1e-3)
         for i in range(3)],
        np.float32)
    # KHÔNG `np.stack` rồi mới đọc lại từng kênh: bản trước dựng một mảng (h, w, 3) chỉ để
    # `d[..., i]` cắt lại ra — ở 33 MP đó là 400 MB cấp phát thừa, và ba lát cắt ấy có sải
    # bước 3 nên mọi phép sau đọc bộ nhớ nhảy cóc. Viết thẳng ba số hạng thì CÙNG những phép
    # ấy, CÙNG thứ tự, trên mảng liền khối → trùng bit (đối chứng `tests/test_hairline_hop.py`).
    _d0 = (lab[..., 0] - ref[0]) / spread[0]
    _d1 = (lab[..., 1] - ref[1]) / spread[1]
    _d2 = (lab[..., 2] - ref[2]) / spread[2]
    dist_w = np.sqrt(_d0 ** 2 + 2.0 * _d1 ** 2 + 2.0 * _d2 ** 2)
    del _d0, _d1, _d2
    # Dán về khung: chỉ vùng N (giá trị trong lề kg của W đọc biên replicate — KHÔNG đúng,
    # và cũng không ai được phép đọc chúng). Ngoài N là +inf — xem lập luận ở đầu khối.
    dist = np.full((h, w), np.inf, np.float32)
    dist[ny0:ny1, nx0:nx1] = dist_w[ny0 - wy0:ny1 - wy0, nx0 - wx0:nx1 - wx0]
    del dist_w, lab, smooth

    hair = None
    if field is not None:
        try:
            hp = getattr(field, "hair", None)
            if hp is not None:
                hair = cv2.resize(hp, (w, h), interpolation=cv2.INTER_LINEAR)
        except Exception:
            hair = None

    if hair is not None:
        anti = (hair < _RECLAIM_HAIR_MAX) & (dist < tol * 2.5)
        # Giá trị 1.0 chứ không phải (1 − hair): model toàn khung — chuẩn hành vi đã
        # chấp nhận — gán alpha ≈ 1.0 cho CẢ dải (đã lọc hair < ngưỡng ở trên); phanh
        # theo TỪNG SỢI là việc của (1 − tóc con) trong wrinkle W1a, phanh ở đây nữa là
        # phanh hai lần (đo forehead_100 pipeline: giá trị 1−hair để lại vệt ridge
        # mask-thấp — att da thật +0.559; giá trị 1.0 → +0.571, att zone +0.587).
        # `None` ĐÚNG BẰNG «toàn 1.0» ở đây, chỉ không cấp phát 132 MB rồi đi qua 33 triệu
        # pixel để nhân với 1 — xem chỗ trả về ở cuối hàm.
        val = None
    else:
        keep = np.clip((tol - dist) / max(tol * 0.45, 1e-3), 0.0, 1.0)
        keep = (keep * keep * (3 - 2 * keep)).astype(np.float32)
        anti = keep > 0.5
        val = keep

    gu, gv = grid if grid is not None else canonical_grid((h, w), face)
    ff = FaceFrame(face)
    # KỀ TÓC hoặc trong dải trán — xem docstring (không có nó, mi mắt/lỗ mũi/khoé miệng
    # cũng khớp bốn điều kiện kia). Bán kính kề 0.25·IPD phủ tầm với mọc (0.20) + lề.
    band_tran = gv < ff.oval_top + 0.10
    if hair is not None:
        # KHỐI TÓC ĐỦ LỚN mới mở hành lang (phản biện 08/08 đêm): một SỢI LẺ vắt thái dương
        # cũng là hair>0.5, nở 0.25·IPD quanh nó là mở lại đúng lớp lỗi vành mi/đuôi mày mà
        # điều kiện kề-tóc sinh ra để chặn (đo dt7/dt34: Δmask 91–102/255 tụ đuôi mày, mi
        # trên, mép tai). Khối ≥ (0.08·IPD)² mới đáng gọi là «mái tóc» — sợi lẻ vài chục px
        # bị loại, khối tóc chính hàng vạn px không suy suyển.
        hb = (hair > 0.5).astype(np.uint8)
        n_cc, lbl, stats, _ = cv2.connectedComponentsWithStats(hb, 8)
        min_area = max(64, int(round((0.08 * float(face.ipd)) ** 2)))
        khoi = np.zeros_like(hb)
        for ci in range(1, n_cc):
            if stats[ci, cv2.CC_STAT_AREA] >= min_area:
                khoi[lbl == ci] = 1
        rh = max(3, int(round(0.25 * face.ipd)))
        # `dilate_ellipse` trùng bit cv2.dilate kernel ellipse (2rh+1)² nhưng O(N) — ở ảnh
        # cận mặt rh = 420–575 thì cv2.dilate là 27–73 s, đây là dưới 1 s (xem docstring).
        near_hair = dilate_ellipse(khoi, rh)
        corridor = near_hair | band_tran
    else:
        corridor = band_tran
    # `alpha < 0.95` chứ không phải `< 0.5`: xói mòn trên mảnh cắt có VÀNH BÁN PHẦN —
    # parser hạ alpha xuống 0.5–0.9 ở vành quanh phần nó bỏ hẳn. Vành đó đã nằm trong mask
    # (>0.5) nên không cần «mọc» tới, nhưng phải được NÂNG cùng — đo trên Henry: bỏ vành
    # thì 35 px ridge mạnh nhất còn sót có par p50 0.43/p90 0.89, và feather cuối kéo cả
    # dải thu hồi lẫn vành xuống 0.45 → lực về một nửa. Lõi mặt (par ≈ 1.0) không bị đụng.
    # VÙNG CẤM GIẢI PHẪU (phản biện 08/08 đêm — mũi thứ hai, min-blob không đủ): chùm tóc
    # dính liền khối chính vẫn mở hành lang qua đuôi mày/mi, và các lớp trừ mày/mi của
    # `skin()` chạy SAU reclaim nên không đỡ được (đo dt7/dt34 sau min-blob: vẫn ~3,0–3,2k px
    # >5/255 ngoài hành lang, tụ đuôi mày + mi trên). `protect()` chỉ che mống mắt — dùng
    # thẳng đa giác landmark 5 vùng, nở 0.03·IPD: reclaim là chuyện CHÂN TÓC, không có lý gì
    # đứng trong vành mắt/mày/môi.
    cam = np.zeros((h, w), np.float32)
    for _key in ("eye_l", "eye_r", "brow_l", "brow_r", "lips"):
        cam = np.maximum(cam, _poly((h, w), face.regions[_key], px(face.ipd, 0.03)))
    # NỢ LÔNG-TƠ-TRÊN-MÀY — ĐO XONG 09/08/2026, KẾT LUẬN GIỮ NGUYÊN (điểm cân bằng): sau
    # min-blob + vùng-cấm còn 2 491/2 774 px Δmask>5/255 ngoài hành lang đo trên dt7/dt34
    # (render ≤27/255). Soi giá trị tại chính các px đó trước khi vá: lớp hair của segment
    # ≈ 0.016–0.05 — model KHÔNG thấy lông tơ, nên hạ `_RECLAIM_HAIR_MAX` cục bộ quanh mày
    # là vô dụng (px lỗi đã dưới mọi ngưỡng); dist mức-vùng thì có tách lớp (px lỗi p50 =
    # 1.49·tol, px hợp lệ p50 = 0.88–0.93·tol) NHƯNG hai bản thử «trần màu chặt trong vành
    # quanh đa giác mày» đều thua khi đo cả hai vế: (vành 0.20·IPD, trần 1.0·tol) cắt được
    # 13–15% px lỗi mà Henry forehead att da-thật tụt 0.6069→0.5667 (−0.040, gấp 4 mức cho
    # phép 0.01 — chính vành đó chứa phần thu hồi hợp lệ đuôi mày/thái dương đang gánh att);
    # (vành 0.12·IPD, trần 1.5·tol) giữ Henry (−0.006) nhưng px lỗi 2 487/2 774 — không cắt
    # được gì. Cùng một nút vặn phục vụ cả hai phía, không có điểm đặt nào thắng cả đôi —
    # muốn cắt nốt lông tơ cần trọng tài KHÁC (model thấy được lông tơ), không phải siết
    # điều kiện hiện có.
    eligible = (anti & corridor & (alpha < 0.95) & (bound > 0.5)
                & (cam < 0.5) & (gv < ff.lips_top - 0.10)).astype(np.uint8)
    if not eligible.any():
        return zero

    # Mọc geodesic: dilate rồi giao với `eligible`, giữ hạt gốc — 4 bước × 0.05·IPD.
    # Kernel cạnh 2r+1 để MỖI BƯỚC đúng bán kính r (px() trả cạnh lẻ, không phải bán kính).
    # Cùng `dilate_ellipse` (trùng bit kernel ellipse) — r = 0,05·IPD ≈ 85–115 px ở ảnh cận
    # mặt, mỗi vòng cv2.dilate 0,6–1,2 s × 4; hộp bao + DT dải cắt còn một phần.
    r = max(3, int(round(0.05 * face.ipd)))
    out = moc_geodesic_mem(cur, eligible, r, px(face.ipd, 0.03), ra=zero)
    if out is None:
        return zero
    # Nhánh có lớp tóc đặt `val` bằng ĐÚNG mảng toàn 1.0 — nhân với nó là cấp phát 132 MB rồi
    # đi qua 33 triệu pixel để không đổi gì (1.0 × x == x với mọi float hữu hạn, và `feather`
    # đã kẹp 0..1 nên không có NaN/inf nào để phép nhân làm khác đi).
    return out if val is None else val * out


def skin(bgr: np.ndarray, face: Face, *, feather_k: float = 0.035,
         cr=(133.0, 173.0), cb=(77.0, 127.0), iris_scale: float = 1.15,
         forehead_reach: float = 0.85, forehead_tol: float = 2.2, grid=None,
         field=None, parse=None, delta_out: dict | None = None) -> np.ndarray:
    """
    Mask da mặt — mảng nền của gần như mọi phép trong engine.

    Dựng theo thứ tự: viền mặt → giao với tông da → TRỪ mắt, môi, lông mày → nhân mask bảo vệ
    → làm mềm biên.

    TRỪ MẮT MÔI LÔNG MÀY LÀ BƯỚC KHÔNG ĐƯỢC BỎ. Làm mịn tràn vào lông mày thì sợi mày nhoè
    thành một vệt; tràn vào môi thì mất vân môi; tràn vào mí thì mất hàng mi. Ba chỗ đó là nơi
    người xem nhìn đầu tiên, nên sai ở đó là hỏng cả tấm ảnh.
    """
    h, w = bgr.shape[:2]

    # ── BIÊN NGOÀI ───────────────────────────────────────────────────────────────────────
    # HAI VIỆC KHÁC NHAU, HAI NGUỒN KHÁC NHAU. Segmentation biết da KẾT THÚC ở đâu — nó thấy
    # tóc, thấy nền, thấy bàn tay che mặt. Landmark thì không: face oval chỉ là xấp xỉ mép mặt,
    # có chỗ cắt vào trong da có chỗ tràn ra nền, và không bộ lọc màu nào chữa được một đường
    # biên đặt sai chỗ.
    #
    # Ngược lại, segmenter KHÔNG tách được mắt, chân mày, môi, lỗ mũi — với nó cả khuôn mặt là
    # một lớp "face-skin" duy nhất. Nên phần loại trừ bên dưới VẪN phải do landmark làm.
    #
    # `field` là kết quả segmenter đã cache (`MaskCache.field`). Không có model, hoặc ảnh không
    # đoán được, thì `field` là None và ta lùi về đường hình học cũ — app phải chạy được kể cả
    # khi người dùng chưa bootstrap.
    # `near` neo mask vào ĐÚNG khuôn mặt đang xử lý. Không có nó thì hai người đứng sát nhau
    # dùng chung một mask, và mọi phép chân dung của người này tràn sang người kia.
    near = (float(face.center[0]) / max(w, 1), float(face.center[1]) / max(h, 1))

    par = None
    if parse is not None:
        try:
            par = parse.skin((h, w), guide=bgr, ipd=face.ipd, near=near)
        except Exception:
            par = None

    seg = None
    if par is None and field is not None:
        try:
            seg = field.alpha((h, w), guide=bgr, ipd=face.ipd, near=near)
        except Exception:
            seg = None

    if par is not None or seg is not None:
        # Cắt theo oval nới rộng: cả hai model đều KHÔNG tách da mặt khỏi da cổ/ngực/tay
        # (EasyPortrait chỉ có MỘT lớp da — đo 3.9–7.5% diện tích lớp da rơi ra ngoài oval đã
        # nới 0.25 IPD; selfie segmenter trả cả cổ và tay trong vài tư thế). Đây là mask MẶT.
        #
        # NHƯNG viền cắt phải NỐI THÊM DẢI TRÁN (`_forehead_band`): oval mesh dừng ở chân tóc
        # THẤP, trán thật vươn 0.39–0.50 IPD cao hơn — nới 0.25 quanh oval là cắt cụt phần
        # trán mà model đã phân loại ĐÚNG là da (đo trong docstring `_forehead_band`), và vệt
        # trán sát chân tóc nhận 0 hiệu ứng. Ranh da/tóc trong dải này do CHÍNH model quyết
        # (dải chỉ là viền cắt, không phải nguồn da) — cổ/ngực vẫn bị cắt y như cũ.
        clip = feather(face_oval((h, w), face, grow=px(face.ipd, 0.25)), px(face.ipd, 0.10))
        if forehead_reach > 0:
            np.maximum(clip, _forehead_band((h, w), face, forehead_reach, grid), out=clip)
    if par is not None:
        m = par * clip
        if forehead_reach > 0:
            # Parser chạy trên MẢNH CẮT của pipeline xói mòn hành lang chân tóc (mất ngữ
            # cảnh mái tóc bị hộp xén) — thu hồi với trọng tài là lớp hair của `field`,
            # số đo và năm điều kiện trong docstring `hairline_reclaim`.
            rec = hairline_reclaim(bgr, face, m, par, clip,
                                   tol=forehead_tol, grid=grid, field=field)
            if delta_out is not None:
                # DA ĐÒI LẠI TỪ CHÂN TÓC — phần CHỈ có nhờ reclaim. Người dùng nó (wrinkle
                # LaMa 08/08 đêm) cần biết «đâu là da thật, đâu là da đòi lại»: vùng đòi lại
                # được tần-số nhưng CẤM gieo ô inpaint (sợi tóc lơ thơ trên đó là mồi cho
                # model vẽ bậy — nghiệm thu ô loại 100%, chỉ tổ đốt 2s/ô mỗi khung kéo màu).
                delta_out["hairline"] = np.clip(rec - m, 0.0, 1.0)
            m = np.maximum(m, rec)
    elif seg is not None:
        m = seg * clip
    else:
        m = face_oval((h, w), face)
        m = m * np.maximum(skin_tone(bgr, cr, cb), 0.25)   # sàn 0.25: đừng để bộ lọc tông xoá
                                                           # sạch vùng bóng đổ trên mặt

    # ── LOẠI TRỪ BÊN TRONG ────────────────────────────────────────────────────────────────
    grow = px(face.ipd, 0.02)
    if par is not None:
        # EasyPortrait có lớp riêng cho mắt / mày / môi / răng, và chúng bám sát hơn hẳn đa giác
        # landmark. Đo được: mắt của model nằm TRỌN trong đa giác (precision 0.994–0.998) ở 2/3
        # diện tích — tức đa giác phình khoảng 50%. Phần da bị đa giác ăn oan: 1.28–2.67% diện
        # tích viền mặt, tụ thành một vành quanh mắt và chân mày. Đúng chỗ người dùng khoanh đỏ.
        m = m * (1.0 - parse.features((h, w), guide=bgr, ipd=face.ipd, near=near))

        # NHƯNG CHÂN MÀY THÌ NỚI THÊM. Đo được model để lọt 4–8% cường độ làm mịn vào lõi chân
        # mày (đa giác chỉ để lọt ~0.3%), và sợi mày bị làm mịn thì nhoè thành vệt — hỏng nặng
        # hơn nhiều so với việc chừa oan một vạt da. Lấy HÌNH DẠNG của model rồi nới ra, thay vì
        # quay lại đa giác vốn sai hình.
        brows = np.zeros((h, w), np.float32)
        for key in ("brow_l", "brow_r"):
            try:
                brows = np.maximum(brows, parse.region((h, w), key, face=face, guide=bgr))
            except Exception:
                brows = np.maximum(brows, _poly((h, w), face.regions[key], grow))
        k = px(face.ipd, 0.018, minimum=3)
        brows = cv2.dilate(brows, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k, k)))
        m = m * (1.0 - feather(brows, px(face.ipd, 0.01)))
    else:
        for key in ("eye_l", "eye_r", "brow_l", "brow_r", "lips"):
            m = m * (1.0 - _poly((h, w), face.regions[key], grow))

    m = m * protect((h, w), face, iris_scale)
    m = feather(m, px(face.ipd, feather_k))

    # Trán nằm ngoài oval — xem `forehead_extension`. Cộng SAU khi đã trừ mắt/mày/môi, vì dải
    # này nằm hoàn toàn phía trên chúng và không có gì để trừ.
    #
    # CHỈ chạy trên đường dự phòng HÌNH HỌC. Nhánh model đã có dải trán trong viền cắt
    # (`_forehead_band`) + thu hồi chân tóc (`hairline_reclaim`) ở trên — ranh da/tóc ở đó do
    # model quyết, nới thêm bằng màu thuần chỉ có thể làm hỏng thứ model đã làm đúng.
    if forehead_reach > 0 and seg is None and par is None:
        ext = forehead_extension(bgr, face, m, reach=forehead_reach, tol=forehead_tol, grid=grid)
        m = np.maximum(m, ext * protect((h, w), face, iris_scale))
    return m


def body_skin(bgr: np.ndarray, faces: list[Face], cr=(133.0, 173.0),
              cb=(77.0, 127.0), field=None) -> np.ndarray:
    """
    Vùng da NGOÀI khuôn mặt — cổ, vai, tay. Dùng cho Body Blemishes và Neck Wrinkles.

    Không có mốc giải phẫu nào ở đây, nên nguồn là tông da × MODEL, rồi trừ đi các khuôn mặt
    để hai nhóm slider không giẫm lên nhau.

    VÌ SAO PHẢI CÓ CỔNG MODEL (`field`) — căn bệnh đã đo, đừng hồi quy: YCrCb là bộ lọc SẮC,
    không phải bộ lọc "da người" — vành mũ VÀNG của ffhq_13180 nằm gọn trong dải Cr/Cb da và
    thành "cổ", rồi Neck Wrinkles sửa mép VẢI (đo 31/07: neck_texture_keep 0.846, delta hiện
    nguyên một vệt dọc biên vàng/đen trên diff 8x). Đầu `segment.py` đã ghi từ trước:
    "`SkinField.body` phơi ra riêng để `masks.body_skin()`" — bản này mới thật sự nối dây đó.

    Cổng là `include_body=True` (face + body-skin của selfie multiclass): phần face bị trừ
    ngay dưới bằng `(1 − face_oval)` như cũ, còn đường ranh face/body của model chạy đúng dọc
    hàm (xem đầu `segment.py`) nên lấy mỗi lớp body sẽ tự cắt cụt phần cổ sát cằm. KHÔNG dùng
    `faceparse` làm cổng dù nó rẻ hơn: đo 31/07 trên demo_train_26 @900px, `FaceField.skin`
    trả đúng 0.000 tại lõi cổ (EasyPortrait coi cổ là nền) — cổng đó bóp slider neck về no-op
    trên MỌI ảnh, tệ hơn cả không có cổng. Thiếu `field` (chưa bootstrap) thì lùi về đường
    màu thuần như cũ — suy giảm, không sập, đúng khế ước mọi model phụ trợ.
    """
    h, w = bgr.shape[:2]
    m = skin_tone(bgr, cr, cb)
    m = cv2.morphologyEx(m, cv2.MORPH_OPEN,
                         cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (9, 9)))
    ipd = faces[0].ipd if faces else max(h, w) * 0.08
    if field is not None:
        # `near` neo vào khuôn mặt đang xử lý — cùng lý do với `skin()`: hai người đứng cạnh
        # nhau không được dùng chung một mask.
        near = ((float(faces[0].center[0]) / max(w, 1), float(faces[0].center[1]) / max(h, 1))
                if faces else None)
        try:
            m = m * field.alpha((h, w), guide=bgr, include_body=True, ipd=ipd, near=near)
        except Exception:
            pass
    for f in faces:
        m = m * (1.0 - face_oval((h, w), f, grow=px(f.ipd, 0.05)))
    return feather(m, px(ipd, 0.05))


def crop_box(shape, face: Face, pad: float = 0.55) -> tuple[slice, slice]:
    """
    Hộp cắt quanh khuôn mặt để chỉ xử lý phần cần thiết.

    Ảnh gốc 44.8 MP nhưng khuôn mặt thường chỉ chiếm 5-15% diện tích. Chạy bilateral hay Frangi
    trên toàn khung là phí 85% thời gian vào phông nền. Cắt ra xử lý rồi ghép lại nhanh hơn
    khoảng một bậc độ lớn, và cho kết quả giống hệt vì mọi phép ở đây đều cục bộ.
    """
    h, w = shape
    x0, y0, x1, y1 = face.bbox(pad)
    return (slice(max(0, y0), min(h, y1)), slice(max(0, x0), min(w, x1)))


#: Trần bytes cho TỔNG các ô LaMa trong một MaskCache (mỗi mặt × mỗi phiên) — xem
#: `MaskCache._lama_tran`. 64 MB ≈ 12–16 ô @1600 (mỗi ô 4–5 MB), đủ cho «đổi qua lại giữa
#: hai tập thanh» trúng lại memo mà vẫn chặn được rò 78 MB/cú-kéo đo 09/08.
_LAMA_LRU_CAP_BYTES = 64 * 1024 * 1024

#: Họ khoá nào được coi là Ô LaMa (và chịu trần). Cả hai nhà cùng khuôn khoá nội-dung.
_LAMA_KEY_PREFIXES = ("retouch:blemish-lama:", "wrinkle:lama:")

#: Ô RIDGE của `wrinkle._ridge_cached` — cũng khoá theo NỘI DUNG (vá 10/08/2026) nên cũng đẻ
#: khoá mới mỗi khung khi kéo thanh màu, tức cùng bệnh rò với ô LaMa và cùng cần trần.
#:
#: SỔ RIÊNG, KHÔNG chung trần với LaMa: một ô LaMa là 2–8 s chạy model, một ô ridge là ~15 ms
#: Frangi. Nhét chung một hạn mức thì một cú kéo màu (ridge mới mỗi khung) sẽ đuổi sạch ô LaMa
#: đắt tiền để giữ chỗ cho thứ tính lại gần như miễn phí — đúng chiều sai.
#:
#: TRẦN 4 Ô: memo này chỉ ăn ở ca nhiều mặt (`_LOP_MEMO` K=1 bị hai mặt đập lẫn nhau, đo được
#: trúng 14/18 khi kéo thanh wrinkle trên ảnh 2 mặt), và cái đỡ được luôn là ô VỪA dựng trong
#: chính khung đó. Giữ 4 ô là thừa cho 2–4 mặt mà vẫn chặn đứng đường rò; ảnh một mặt gần như
#: không bao giờ trúng ô này nên trần không ảnh hưởng. Đếm theo Ô chứ không theo byte: ridge
#: là một mảng float32 cỡ hộp cần-tính (~1,1 MB @1600), nhỏ và đồng cỡ, không cần cân byte.
_RIDGE_KEY_PREFIX = "wrinkle:ridge:"
_RIDGE_LRU_CAP = 4


class MaskCache:
    """
    Tính mask một lần, dùng lại nhiều lần.

    ĐÂY LÀ LÝ DO ENGINE CHẠY REALTIME. Face mesh và các mask vùng là phần CHẬM (vài chục ms
    mỗi mask, và có ~20 vùng). Nhưng chúng chỉ phụ thuộc vào ẢNH và KHUÔN MẶT — không phụ
    thuộc vào giá trị slider. Nên khi người dùng kéo một thanh trượt, không có mask nào cần
    tính lại; chỉ còn phép lọc trên mask đã có.

    Đó chính xác là cơ chế khiến Evoto có 25 slider mà vẫn phản hồi tức thì. Nếu mỗi lần kéo
    slider lại chạy lại face mesh thì không cách nào dưới 200ms.
    """

    def __init__(self, bgr: np.ndarray, face: Face, tuning=None):
        from .tuning import DEFAULT
        self.bgr = bgr
        self.face = face
        self.t = tuning or DEFAULT
        self.shape = bgr.shape[:2]
        self._cache: dict[str, np.ndarray] = {}
        #: Sổ LRU của RIÊNG các ô LaMa trong `_cache`: {key: bytes}, thứ tự chèn = độ cũ,
        #: chạm lại (qua `_memo`/`_tham`) thì dời về cuối. Xem `_lama_tran`.
        self._lama_lru: dict[str, int] = {}
        #: Sổ LRU RIÊNG của ô ridge (`wrinkle:ridge:*`), đếm theo Ô. Tách khỏi sổ LaMa có chủ
        #: ý — xem `_RIDGE_LRU_CAP`. Chỉ giữ khoá, giá trị không dùng tới.
        self._ridge_lru: dict[str, int] = {}
        #: TUỔI TOÀN CỤC của từng ô LaMa: {key: số thứ tự lần chạm gần nhất}. Thứ tự chèn của
        #: `_lama_lru` chỉ so được các ô TRONG CÙNG một MaskCache; trần TỔNG (`don_tran`,
        #: UNIFY PHA 5) phải chọn ô cũ nhất giữa NHIỀU mặt × NHIỀU phiên, nên cần một cái
        #: đồng hồ chung. Giữ đồng bộ với `_lama_lru` qua đúng một cửa: `_lama_cham`.
        self._lama_tuoi: dict[str, int] = {}

    def _lama_cham(self, key: str, nbytes: "int | None" = None) -> None:
        """
        Ghi «ô LaMa này VỪA được dùng» vào cả hai sổ — cửa DUY NHẤT chạm sổ LaMa.

        Hai sổ vì hai câu hỏi khác nhau: `_lama_lru` (thứ tự chèn) trả lời «trong CÁI
        MaskCache này ai cũ nhất» cho trần 64 MB/mặt·phiên; `_lama_tuoi` (đồng hồ tiến
        trình) trả lời «giữa MỌI mặt của MỌI phiên ai cũ nhất» cho trần TỔNG 480 MB. Gộp
        vào một hàm để không tái diễn lớp bug «hai sổ lệch nhau» — quên cập nhật một cái là
        LRU đuổi nhầm, tức tính lại một lượt model 2–8 s chứ không sai bit.
        """
        if nbytes is None:
            nbytes = self._lama_lru.pop(key, 0)
        else:
            self._lama_lru.pop(key, None)
        self._lama_lru[key] = int(nbytes)
        self._lama_tuoi[key] = next(_DONG_HO_LAMA)

    def _memo(self, key: str, make) -> np.ndarray:
        if key not in self._cache:
            self._cache[key] = make()
            self._lama_tran(key)
            self._ridge_tran(key)
        else:
            if self._lama_lru and key in self._lama_lru:
                self._lama_cham(key)                # chạm = mới dùng, về cuối sổ
            if self._ridge_lru and key in self._ridge_lru:
                self._ridge_lru[key] = self._ridge_lru.pop(key)
        return self._cache[key]

    def _ridge_tran(self, key: str) -> None:
        """
        TRẦN LRU cho ô ridge (vá 10/08/2026, cùng lớp bug §1.2 với ô LaMa).

        Từ khi khoá ridge mang DẤU NỘI DUNG (`wrinkle._ridge_cached`), kéo một thanh màu là
        một khoá mới mỗi khung — ô cũ không ai hỏi lại nữa mà vẫn nằm trong `_cache` tới hết
        phiên. Đó đúng đường rò mà `_lama_tran` đã phải chặn cho họ LaMa (613 MB/3 phiên đo
        09/08); ridge nhẹ hơn (~1,1 MB/ô @1600) nhưng cùng hình dạng, và ở khổ đầy thì một ô
        không còn nhẹ.

        Đuổi CŨ NHẤT trước, không bao giờ đuổi chính ô vừa ghi.
        """
        if not key.startswith(_RIDGE_KEY_PREFIX):
            return
        self._ridge_lru[key] = 1
        while len(self._ridge_lru) > _RIDGE_LRU_CAP:
            k0 = next(iter(self._ridge_lru))
            if k0 == key:
                break
            self._ridge_lru.pop(k0)
            self._cache.pop(k0, None)

    def _tham(self, key: str, default=None):
        """
        THĂM-DÒ không-tính: trả ô nếu ĐÃ có trong `_cache`, `default` nếu chưa — không bao
        giờ gọi `make`. Đường preview nét của blemish-LaMa nền dùng nó để hỏi «patch về
        chưa» mà không kích một lượt model (khuôn `chi_memo` của wrinkle). Ô LaMa trúng
        thăm-dò cũng được tính là «mới dùng» trong sổ LRU.
        """
        if key in self._cache:
            if self._lama_lru and key in self._lama_lru:
                self._lama_cham(key)
            return self._cache[key]
        return default

    def _lama_tran(self, key: str) -> None:
        """
        TRẦN LRU cho ô LaMa (UNIFY PHA 1; luật ở `docs/BAY-RETOUCH.md` §K4–K5).

        VÌ SAO PHẢI CÓ: ô LaMa khoá theo NỘI-DUNG-SAU-MÀU — kéo một thanh màu là byte đổi
        → khoá MỚI mỗi khung, ô cũ không bao giờ được hỏi lại mà vẫn nằm trong `_cache`
        vĩnh viễn. Đo 09/08: +72,9…+78,2 MB cho MỖI cú kéo 17 khung, `bytesHeld` 613 MB
        sau 3 phiên trong khi mức danh nghĩa ~180 MB. Mọi ô KHÁC của MaskCache đúng luật
        «mask không phụ thuộc slider» nên hữu hạn theo phiên — chỉ họ LaMa cần trần.

        CHẶN Ở MỘT CỬA: cả hai nhà (blemish `retouch:blemish-lama:*` lẫn wrinkle
        `wrinkle:lama:*`) đều ghi ô qua `_memo`, nên sổ + trần đặt tại đây phủ đủ.
        Đường đọc thẳng `_cache[key]` (thăm-dò `chi_memo` của wrinkle) không cập nhật
        recency — LRU xấp xỉ, chấp nhận: sai lệch chỉ tốn một lượt model tính lại, không
        bao giờ sai bit (ô content-keyed, tính lại là trùng bit).

        Trần 64 MB/mặt·phiên (~12–16 ô @1600); đuổi CŨ NHẤT trước,
        không bao giờ đuổi chính ô vừa ghi (trần mềm — ô đơn to hơn trần vẫn được giữ).
        """
        if not key.startswith(_LAMA_KEY_PREFIXES):
            return
        v = self._cache.get(key)
        self._lama_cham(key, int(getattr(v, "nbytes", 0)))
        tong = sum(self._lama_lru.values())
        while tong > _LAMA_LRU_CAP_BYTES and len(self._lama_lru) > 1:
            k0 = next(iter(self._lama_lru))
            if k0 == key:
                break
            tong -= self._lama_lru.pop(k0)
            self._lama_tuoi.pop(k0, None)
            self._cache.pop(k0, None)
        # TRẦN TỔNG (UNIFY PHA 5): trần 64 MB ở trên là trần của MỘT MaskCache. Sáu phiên ×
        # nhiều mặt thì tổng vẫn trôi (đo 10/08: 542 MB cho 3 phiên). Ghi một ô LaMa là đúng
        # cái mốc RAM vừa mọc thêm nhiều nhất, nên quét trần tổng ngay tại đây — có van thời
        # gian bên trong (`_QUET_GIAN_CACH_S`) nên nó không thành thuế mỗi khung.
        don_tran()

    def lama_so(self) -> "list[tuple[int, str, int]]":
        """Sổ ô LaMa của cache này: [(tuổi, khoá, bytes)], TUỔI TRƯỚC để xếp thẳng được.

        Tuổi lấy từ `_DONG_HO_LAMA` — đồng hồ CHUNG của tiến trình, nên `don_tran` xếp chung
        sổ của mọi mặt × mọi phiên rồi đuổi đúng ô lâu-không-ai-hỏi nhất, thay vì đuổi bừa
        cache nào đang to nhất (một ô LaMa vừa dựng cho khung ĐANG vẽ mà bị đuổi là 2–8 s
        chạy lại model ngay trước mắt người dùng)."""
        return [(self._lama_tuoi.get(k, 0), k, int(n)) for k, n in self._lama_lru.items()]

    def lama_duoi(self, key: str) -> int:
        """Đuổi MỘT ô LaMa theo khoá, trả số bytes vừa nhả. Dọn cả ba sổ cùng lúc.

        AN TOÀN VỀ PIXEL: ô LaMa khoá theo NỘI DUNG (băm mảnh ảnh sau màu + mask), nên đuổi
        đi chỉ tốn một lượt model tính lại và kết quả tính lại là CÙNG bytes — trần này mua
        tốc độ/RAM, không bao giờ đổi một pixel."""
        n = int(self._lama_lru.pop(key, 0))
        self._lama_tuoi.pop(key, None)
        self._cache.pop(key, None)
        return n

    @property
    def parse(self):
        """Phân vùng theo BỘ PHẬN (EasyPortrait 1024). Cache một lần cho mỗi ảnh, ~340ms."""
        if "parse" not in self._cache:
            try:
                from . import faceparse
                self._cache["parse"] = faceparse.parse(self.bgr)
            except Exception:
                self._cache["parse"] = None
        return self._cache["parse"]

    @property
    def field(self):
        """
        Kết quả segmenter, cache MỘT LẦN cho mỗi ảnh.

        138 ms và KHÔNG phụ thuộc slider — đúng định nghĩa thứ thuộc về đây. Gọi lại mỗi lần kéo
        slider là trả 138 ms cho mỗi khung hình, tức phá đúng cái mà `MaskCache` sinh ra để giữ.
        """
        if "field" not in self._cache:
            # CHỈ chạy khi `faceparse` không dùng được. Hai model là 138ms + 340ms, và
            # `faceparse` thay được toàn bộ vai trò của `segment` ở đường mask da. Giữ
            # `segment` làm lớp dự phòng, không chạy song song.
            try:
                from . import faceparse, segment
                self._cache["field"] = None if self.parse is not None else segment.segment(self.bgr)
            except Exception:
                self._cache["field"] = None
        return self._cache["field"]

    @property
    def seg_field(self) -> object | None:
        """
        `segment.SkinField` BẤT KỂ `parse` có hay không — memo dưới khoá `contour:field`,
        ĐÚNG khoá mà `contour.extract` và `body_skin` dùng, nên cả ba chỗ chỉ trả tiền
        model một lần mỗi ảnh.

        Vì sao cần khi đã có `parse`: EasyPortrait KHÔNG có lớp tóc (tóc là background),
        còn `hairline_reclaim` cần một trọng tài «đây có phải tóc đặc không» độc lập với
        chính parser đang bị xói mòn trên mảnh cắt. Lớp hair của selfie-segmenter là lớp
        tóc DUY NHẤT trong cả stack. ~140–200 ms một lần mỗi ảnh, không nằm trên đường
        kéo slider — cùng bậc giá mà `body_skin`/`contours` đã chấp nhận.
        """
        field = self.field
        if field is None:
            try:
                from . import segment
                field = self._memo("contour:field", lambda: segment.segment(self.bgr))
            except Exception:
                field = None
        return field

    @property
    def skin(self) -> np.ndarray:
        # `field=self.seg_field` chứ không phải `self.field`: nhánh dựng da vẫn ưu tiên
        # `parse` (xem `skin()` — `seg` chỉ được dùng khi `par is None`), nhưng
        # `hairline_reclaim` bên trong cần lớp hair của segment làm trọng tài.
        return self._memo_skin()[0]

    @property
    def hairline_delta(self) -> "np.ndarray | None":
        """
        Mask «da ĐÒI LẠI từ chân tóc» của `hairline_reclaim` — None khi reclaim không chạy.
        Người dùng duy nhất (08/08 đêm): hạt giống LaMa của wrinkle CẤM gieo trên vùng này —
        sợi tóc lơ thơ ở đó là mồi cho model vẽ bậy, nghiệm thu ô loại 100% và mỗi khung kéo
        màu đốt ~2s/ô vô ích. Tần-số vẫn ăn vùng này bình thường (đó là mục đích của reclaim).
        """
        return self._memo_skin()[1]

    def _memo_skin(self) -> "tuple[np.ndarray, np.ndarray | None]":
        def _dung():
            delta: dict = {}
            m = skin(
                self.bgr, self.face,
                feather_k=self.t.skin_feather,
                cr=tuple(self.t.skin_cr_range), cb=tuple(self.t.skin_cb_range),
                iris_scale=self.t.protect_iris,
                forehead_reach=self.t.forehead_reach, forehead_tol=self.t.forehead_tol,
                grid=self.grid, field=self.seg_field, parse=self.parse,
                delta_out=delta)
            return (m, delta.get("hairline"))
        return self._memo("skin:goi", _dung)

    @property
    def protect(self) -> np.ndarray:
        return self._memo("protect", lambda: protect(self.shape, self.face, self.t.protect_iris))

    @property
    def oval(self) -> np.ndarray:
        return self._memo("oval", lambda: face_oval(self.shape, self.face))

    @property
    def grid(self):
        """Lưới mặt-chuẩn, tính một lần cho cả 21 vùng."""
        return self._memo("grid", lambda: canonical_grid(self.shape, self.face))

    @property
    def clip_mask(self) -> np.ndarray:
        """Viền mặt đã làm mềm — mọi vùng dùng chung để cắt."""
        return self._memo("clip", lambda: feather(self.oval, px(self.face.ipd, 0.02)))

    def region(self, name: str, softness: float = 0.35) -> np.ndarray:
        """Mask một vùng, đã cắt theo viền mặt và nhân mask bảo vệ."""
        key = f"r:{name}:{softness}"
        return self._memo(key, lambda: region(
            self.shape, self.face, name, softness,
            grid=self.grid, clip_mask=self.clip_mask) * self.protect)

    def skin_region(self, name: str, softness: float = 0.35) -> np.ndarray:
        """Vùng GIAO với mask da — dùng cho mọi phép chỉ được động vào da."""
        key = f"s:{name}:{softness}"
        return self._memo(key, lambda: self.region(name, softness) * self.skin)

    @property
    def body_skin(self) -> np.ndarray:
        """
        Da NGOÀI khuôn mặt (cổ, vai, tay) — memo một lần mỗi ảnh, KHÔNG phụ thuộc slider.

        Đây là bản memo của `body_skin()` ở trên, đúng hợp đồng MaskCache: chỉ phụ thuộc
        ảnh + khuôn mặt + tuning. Mọi phép cần da ngoài mặt (Neck Wrinkles, Body Blemishes)
        phải đọc qua đây thay vì gọi lại hàm mỗi frame kéo slider.
        """
        def make() -> np.ndarray:
            # Cổng model cho miền ngoài mặt BẮT BUỘC là `segment` (lớp body-skin) — property
            # `field` cố ý trả None khi `parse` dùng được, mà `parse` thì KHÔNG thấy cổ (đo
            # 31/07: FaceField.skin = 0.000 tại lõi cổ demo_train_26). `seg_field` chạy
            # segment memo dưới khoá `contour:field` — ĐÚNG khoá `contour.extract` dùng
            # (xem `contour.extract`), để contour gọi sau không chạy lại model.
            field = self.seg_field
            return body_skin(
                self.bgr, [self.face],
                cr=tuple(self.t.skin_cr_range), cb=tuple(self.t.skin_cb_range), field=field)
        return self._memo("body_skin", make)

    def body_region(self, name: str, softness: float = 0.35) -> np.ndarray:
        """
        Vùng NGOÀI khuôn mặt (hiện tại: `neck`) giao với da NGOÀI mặt — nguồn ĐÚNG cho
        các slider làm việc dưới cằm.

        VÌ SAO KHÔNG dùng `skin_region` cho neck (căn bệnh đã đo, đừng hồi quy): `skin()`
        là mask DA MẶT — cả ba nhánh (parse / seg / fallback) đều cắt theo `face_oval` nới
        0.25 IPD + feather 0.10 IPD, nên `region("neck") × skin` chỉ còn phần mép TRÊN của
        ellipse cổ đè lên vành oval nới: đo demo_train_26 @900px được 0.012 IPD² so với
        1.29 IPD² của `region("neck")` — slider Neck Wrinkles thành no-op với cổ thật.
        Docstring của `body_skin()` ghi rõ nó sinh ra cho Neck Wrinkles; `faceregions.py`
        cũng quy định neck KHÔNG được giao da mặt.

        Công thức: `region(name)` (ellipse ngoài mặt × protect — KHÔNG cắt oval vì name nằm
        trong `OUTSIDE_FACE`) × `body_skin` (giới hạn vào da thật, loại tóc/áo/phông)
        × `(1 − skin)` (trừ phần giao với da MẶT để mép cằm không bị hai nguồn xử lý chồng
        nhau — vùng đó thuộc các slider mặt và mask editable của analyzer quản). Mọi bán
        kính bên trong các mask thành phần đều đã theo tỉ lệ IPD.
        """
        key = f"b:{name}:{softness}"
        return self._memo(key, lambda: self.region(name, softness)
                          * self.body_skin * (1.0 - self.skin))

    @property
    def contours(self):
        """
        `contour.ContourSet` của khuôn mặt này — ĐO MỘT LẦN cho mỗi ảnh, rồi dùng lại.

        Đây đúng là dữ liệu mà endpoint landmark vẽ thành overlay ("Face frame skin-aware"),
        chỉ khác chỗ nó được memo ở đây để đường xử lý ảnh (Rosy) dùng được mà không chạy
        lại model mỗi lần kéo slider. Trả None khi model phụ trợ thiếu/lỗi — người gọi phải
        có đường lùi, y như mọi thứ khác trong file này.

        Giá phải trả MỘT LẦN mỗi ảnh: `segment` (~140–200 ms, memo dưới khoá `contour:field`
        — cùng khoá mà chính `contour.extract` dùng, nên endpoint landmark gọi sau KHÔNG chạy
        lại) cộng bắn tia (~vài chục ms). `parse` thì `skin` đằng nào cũng cần.
        """
        def make():
            try:
                from . import contour as _contour
                return _contour.extract(self.bgr, self.face, cache=self)
            except Exception:
                return None
        return self._memo("contour:set", make)

    def frame_u_at(self, v: float, s: str) -> float:
        """
        Mép NGOÀI của KHUNG MẶT THẬT (face frame) ở độ cao `v`, bên `s` — bản đo-từ-ảnh của
        `FaceFrame.oval_u_at`.

        `oval_u_at` đọc mép từ vòng oval GIẢI PHẪU của mesh, mà vòng đó không phải biên da
        nhìn thấy: ở mặt nghiêng, nửa xa camera của nó nằm SAU đường bao thật (đầu `contour.py`
        đo được lệch trung bình 4%, p95 14% bề rộng mặt). Vùng nào cần bám khung mặt thật thì
        đọc mép từ `contours.estimated_full` — ĐÚNG đường "Face frame (skin-aware)" mà overlay
        vẽ, đã bắc qua sợi tóc con (`MIN_OUTSIDE_RUN`) và ước lượng phần bị che.

        VÌ SAO KHÔNG đo từ biên `self.skin`: đã thử, đã đo trên `demo_train_20` — mask da bị
        tóc con cắt NGAY TRONG mép má, cho mép hẹp hơn cả oval giải phẫu (−4% má gần, −12% má
        có tóc rủ), tức là "sửa" xong má hồng còn cụt hơn trước. Biên mask da là biên DA THẤY
        ĐƯỢC TỪNG PIXEL; khung mặt là HÌNH DẠNG — hai thứ khác nhau đúng ở chỗ có tóc.

        Dải dò ±0.35 IPD quanh `v` lấy ĐÚNG theo `FaceFrame.oval_u_at` để hai con số so được
        với nhau. Không có contour (thiếu model) thì lùi về số giải phẫu — thà hẹp đúng còn
        hơn rộng bừa.
        """
        cs = self.contours
        if cs is not None:
            uv = self.face.to_canonical(
                np.asarray(cs.estimated_full.points_xy, np.float64))
            sel = uv[np.abs(uv[:, 1] - float(v)) < 0.35]
            if len(sel):
                col = sel[:, 0]
                return float(col.max() if s == "l" else col.min())
        return FaceFrame(self.face).oval_u_at(v, s)

    def frame_region(self, name: str, softness: float = 0.35) -> np.ndarray:
        """
        Như `skin_region` nhưng mép ngoài của vùng bám theo FACE FRAME (khung mặt đo được,
        `frame_u_at`) thay vì vòng oval giải phẫu, và KHÔNG cắt theo `clip_mask` — phần nào
        của ellipse là tóc/nền thì `skin` (vẫn được nhân vào) tự loại.

        VÌ SAO PHẢI CÓ. Ellipse `cheek_*` của `spec_for` lấy mép ngoài từ `oval_u_at`, tức
        TỰ TẮT đúng tại vòng oval mesh; `region()` lại cắt thêm lần nữa cũng theo vòng đó.
        Trên mặt nghiêng vòng oval nằm lọt TRONG má bên xa camera (đo 8 ảnh demo:
        frame ngoài oval trung bình +1.3…+5.5% bề rộng mặt ở má xa), nên hiệu ứng nào giới
        hạn bằng vùng đó đều bị CẮT CỤT giữa má — đúng phản hồi "má hồng không phủ đủ mặt".

        Ở đây chỉ thay MỘT ĐẦU VÀO của công thức vùng: mép ngoài đọc từ frame thay vì oval.
        Tâm dọc, chiều cao, góc xoay, độ mềm, hệ số chừa mép 0.97 — giữ nguyên `spec_for`.
        Nhân `protect` và `skin` y như `skin_region`, nên tóc/nền/mắt vẫn bị loại và rìa vẫn
        tắt mềm theo mask da.

        CHỈ vùng có mép ngoài là VIỀN MẶT mới cần bản này (hiện tại: cheek_l/r cho Rosy —
        xem `skintone._frame_zone`). Vùng khác dùng `skin_region` như cũ.
        """
        key = f"f:{name}:{softness}"

        def make() -> np.ndarray:
            sp = spec_for(self.face, name)
            if name in ("cheek_l", "cheek_r"):
                s = name[-1]
                side = 1.0 if s == "l" else -1.0
                cu, cv_, ru, rv, ang = sp
                # Nghịch đảo đúng công thức cheek của `spec_for`: c = (u_in+u_out)/2,
                # r = |u_out−u_in|/2  ⇒  u_in = c − side·r. Chỉ `u_out` đổi nguồn.
                u_in = cu - side * ru
                u_out = self.frame_u_at(cv_, s) * 0.97
                sp = _blob((u_in + u_out) / 2.0, cv_, abs(u_out - u_in) / 2.0, rv, ang)
            m = _ellipse(self.shape, self.face, sp, softness, self.grid)
            return m * self.protect * self.skin

        return self._memo(key, make)


# =================================================================================================
# SỔ RAM TỪNG Ô + TRẦN TỔNG — UNIFY PHA 5 (luật ở `docs/BAY-RETOUCH.md` §K5–K6, số hiện hành §K10)
# =================================================================================================
#
# VÌ SAO NÓ Ở ĐÂY, TRONG masks.py. Cho tới pha 4, mỗi trần là trần của MỘT ô: 64 MB cho ô LaMa
# của MỘT MaskCache (`_lama_tran`), 4 ô ridge, 2 phiên giữ ô khung (`_CACHE_OWNER_LIMIT`), 6
# phiên trong `_SESSIONS`. Không ai cộng chúng lại. Đo 10/08 sau pha 1+2, kịch bản thrash 3
# phiên của `do_unify.py`: `bytesHeld` **532,7 MB** — mỗi trần con đều ĐÚNG mà tổng vẫn trôi,
# vì phần lớn RAM không nằm ở ô nào có trần cả (mask vùng của từng mặt ~6,8 MB/ô ở khổ 1600,
# `parse` 22 MB, ô phân tích 8,5 MB). Trần TỔNG là thứ duy nhất nói được câu «app đang giữ bao
# nhiêu», và nó phải đứng cạnh cái sổ chi tiết nói «giữ ở đâu» — nếu không thì lần sau lại là
# một buổi ngồi đoán như buổi đo ra con số 613 MB.
#
# BA MỆNH ĐỀ NÓ CANH:
#   1. `so_ram()['bytesHeld']` KHỚP TỪNG BYTE với `pipeline.cache_stats()['bytesHeld']`
#      (= `sum(Session.nbytes())`). Một cái sổ chi tiết mà tổng lệch với con số đang đi ra
#      `X-Retouch-Meta` thì hai bên cãi nhau và không ai tin bên nào — nên phép đi đồ thị dưới
#      đây là BẢN SAO ĐÚNG LUẬT của `Session.nbytes` (sâu 6, khử trùng theo `base`), chỉ thêm
#      việc GHI CÔNG cho từng ô. Bàn đo `engine/bench/do_bytes_phien.py` khẳng định lại đẳng thức
#      này mỗi lần chạy (lúc dựng pha 5 là bộ đo riêng `do_pha5.py`, không còn trong kho).
#   2. Vượt trần thì DỌN, theo đúng thứ tự §K5: ô LaMa (LRU toàn cục) trước, ô của
#      phiên KHÔNG-CHỦ sau.
#   3. Dọn KHÔNG BAO GIỜ ĐỔI MỘT PIXEL. Mọi thứ bị đuổi ở đây đều là ô nhớ-lại-được: ô LaMa
#      khoá theo nội dung, mask là hàm thuần của ảnh nguồn + khuôn mặt. Đuổi = trả tiền tính
#      lại, không phải đổi kết quả. Đây là điều kiện biên của cả pha, và nó được nghiệm thu
#      bằng sha ảnh xuất chứ không bằng lời hứa ở đây.
#
# GIÁ CỦA CHÍNH CÁI SỔ: phép đi sâu 6 tốn ~1,8 ms cho 6 phiên (số đo của `frame_cache_bytes`,
# lý do con số đi ra header hôm nay là con số O(1)). Nên sổ này có VAN THỜI GIAN
# (`_QUET_GIAN_CACH_S`): quét thật nhiều nhất 1 lần/giây, giữa hai lần thì trả lại bản chụp
# gần nhất kèm tuổi của nó. Một cú kéo 17 khung/2 s vì thế trả tối đa 2 lần quét, không phải 17.

#: TRẦN TỔNG cho `bytesHeld` (mọi phiên cộng lại). 480 MB THẬP PHÂN — cùng hệ với con số 613
#: MB/532,7 MB đã đo và với `bytesHeld` đang đi ra header, để hai bên so được thẳng (trần
#: LaMa `_LAMA_LRU_CAP_BYTES` là nhị phân vì nó đứng một mình, không so với ai).
_TRAN_TONG_BYTES = 480 * 1000 * 1000

#: Van thời gian của phép quét sổ (giây). Xem khối trên: sổ sâu ~1,8 ms/6 phiên, không được
#: phép thành thuế mỗi khung.
_QUET_GIAN_CACH_S = 1.0

#: Đồng hồ CHUNG cho tuổi ô LaMa — xem `MaskCache._lama_cham`.
_DONG_HO_LAMA = itertools.count(1)

#: Bản chụp sổ gần nhất + mốc thời gian, cho những lượt gọi rơi vào lúc van chưa mở.
_SO_GAN_NHAT: dict = {}
_QUET_LUC: float = 0.0

#: Ô ĐOẠN của một phiên: tên thuộc tính trên `Session` → nhãn đoạn (D1…D5, OMEMO).
#: BA Ô CÓ THẬT HÔM NAY: D3+D4 = `PortraitCache`, D5 = `GeomCache`, OMEMO = `OMemoPhien`
#: (bộ memo pha 3, được `_TEN_OMEMO` ngay dưới bổ đôi ra hai đoạn).
#:
#: ĐÍNH CHÍNH 23/08/2026 — dòng cũ ở đây khai «D1 và D2 đều CHƯA hạ cánh, sổ khai số 0» và
#: điều đó SAI một nửa từ ngày pha 3 vào: `_TEN_OMEMO` đổ phần `OMemoPhien.mau` vào **D1**,
#: nên D1 có số THẬT mỗi khi phiên đã dựng memo màu. Chỉ **D2 «da-sớm»** mới thật sự còn
#: trống. `_DOAN_TRONG` vẫn liệt kê đủ năm nhãn để bảng đọc ra ngay «đoạn này chưa có ô»
#: thay vì im lặng thiếu một dòng.
_TEN_DOAN = {"_portrait": "D3D4", "_geom": "D5", "_omemo": "OMEMO"}
_DOAN_TRONG = ("D1", "D2", "D3D4", "D5", "OMEMO")

#: TÊN THUỘC TÍNH mà ô tự khai nhãn đoạn của mình (Đ2, 23/08/2026). Bảng `_TEN_DOAN` trên
#: kia chỉ biết những ô ĐÃ CÓ; ô D2 của pha 2–3 chưa tồn tại nên không ai đặt trước tên
#: thuộc tính của nó được — đoán một cái tên ở đây còn tệ hơn nhãn xấu, vì đoán trật thì sổ
#: im lặng gán nhầm đoạn thay vì kêu lên. Lối ra: để CHÍNH Ô tự khai, lớp ô chỉ cần mang
#: `_DOAN = "D2"` là hiện ra trong sổ với nhãn tử tế mà KHÔNG phải sửa file này.
#: Thứ tự tra: `_TEN_DOAN` (bảng của sổ, thắng) → `o._DOAN` (ô tự khai) → nhãn xấu `D?:` +
#: một dòng log. Bậc chót giữ nguyên luật «quên khai = ồn chứ không im».
#: ĐỪNG NHẦM với `pipeline._DOAN` — cái kia là SỔ ĐOẠN cấp mô-đun (tên đoạn → `DoanSpec`),
#: cái này là thuộc tính trên MỘT ô đệm. Cùng chữ, khác tầng, không đụng nhau.
_KHOA_TU_KHAI = "_DOAN"

#: `OMemoPhien` (pha 3) là MỘT thuộc tính nhưng BA ô của hai đoạn khác nhau. Bảng này tách nó
#: ra để `doanBytes` nói đúng đoạn nào đang ăn RAM (đo 10/08: cụm này 73,7 MB/phiên chủ — ô
#: to nhất của cả phiên, to hơn cả ô đoạn D3D4). Thiếu thuộc tính nào (pha 3 còn đang sửa) thì
#: phần đó rơi về nhãn gộp `OMEMO` chứ sổ không nổ.
_TEN_OMEMO = (("mau", "D1"), ("lop", "D3D4"), ("shine", "D3D4"), ("da_som", "D2"), ("da_muon", "D3D4"))

#: Thuộc tính LƯỜI của phiên — dựng khi ai đó cần, hàm thuần của ảnh nguồn, bỏ đi thì chỉ mất
#: tiền dựng lại. Đây là bậc 2 của đường dọn (chỉ áp cho phiên KHÔNG-CHỦ).
_O_LUOI_PHIEN = ("_backdrop", "_skinfield", "_reshape_caches", "_neck_caches")

#: Đã kêu tên ô đoạn lạ chưa (chỉ kêu MỘT lần cho mỗi tên, không spam log mỗi khung).
_DA_KEU: set = set()

#: Ô ĐƠN LẺ to từ đây trở lên thì được gọi TÊN trong sổ (`oLon`). 4 MB ≈ nửa một mask vùng
#: @1600 — đủ thấp để không bỏ sót thủ phạm, đủ cao để sổ không dài thành vô dụng.
_O_LON_BYTES = 4 * 1000 * 1000

#: Van riêng cho DÒNG KÊU «vẫn quá trần» (giây). Hai phiên nặng đang mở là trạng thái kéo dài
#: hàng phút; kêu mỗi lượt quét (tối đa 1/giây) thì log thành tiếng ồn và người ta tắt nó đi —
#: mất luôn cái cảnh báo. 30 giây: đủ để thấy, đủ thưa để còn đọc được.
_KEU_GIAN_CACH_S = 30.0
_KEU_LUC = [0.0]

#: Số ô LaMa MỚI NHẤT (theo `_DONG_HO_LAMA`) mà đường dọn KHÔNG được đụng — xem `_don_lama`.
#: HAI: ô của khung đang vẽ, và ô thứ hai cho ảnh hai mặt.
_CHUA_LAMA_MOI = 2


class _Di:
    """
    Phép đi đồ thị để CÂN từng ô — bản sao đúng luật của `pipeline.Session.nbytes`.

    Ba luật phải giống nguyên văn, nếu không thì tổng của sổ này không khớp `bytesHeld` và
    cả hai con số cùng mất giá trị (xem mệnh đề 1 ở đầu mục):
      · sâu tối đa 6 tính từ chính đối tượng `Session`;
      · mảng cân theo `base` (view không bị tính hai lần) — `seen[id(base)] = nbytes`;
      · đối tượng đã đi qua thì không đi lại (`walked`), kể cả khi tới từ nhánh khác.

    Cái THÊM là `do(o, sau)`: trả về số bytes MỚI mà nhánh này mang vào sổ. Mảng dùng chung
    giữa hai ô vì thế được ghi công cho ô CHẠM TRƯỚC — cùng cách engine cộng, và đó là lý do
    thứ tự gọi trong `so_ram` (ẢNH NGUỒN → ô đoạn → ô mask → phần còn lại) là một phần của
    định nghĩa sổ chứ không phải tuỳ hứng: thứ KHÔNG nhả được phải đứng đầu hàng ghi công.
    """

    __slots__ = ("seen", "walked")

    def __init__(self) -> None:
        self.seen: dict = {}
        self.walked: set = set()

    def do(self, o, sau: int = 0) -> int:
        truoc = sum(self.seen.values())
        self._di(o, sau)
        return sum(self.seen.values()) - truoc

    def _di(self, o, sau: int = 0) -> None:
        if sau > 6 or o is None or isinstance(o, (str, bytes, int, float, bool)):
            return
        if isinstance(o, np.ndarray):
            base = o
            while base.base is not None:
                base = base.base
            self.seen[id(base)] = int(getattr(base, "nbytes", 0))
            return
        if id(o) in self.walked:
            return
        self.walked.add(id(o))
        if isinstance(o, (list, tuple, set)):
            for x in o:
                self._di(x, sau + 1)
            return
        if isinstance(o, dict):
            for x in list(o.values()):
                self._di(x, sau + 1)
            return
        d = getattr(o, "__dict__", None)
        if d is not None:
            for x in list(d.values()):
                self._di(x, sau + 1)
        for ten in getattr(o, "__slots__", ()) or ():
            self._di(getattr(o, ten, None), sau + 1)


def _phien_song() -> "list[tuple[tuple, object]]":
    """
    Bản chụp `(khoá, phiên)` của `pipeline._SESSIONS` — CỐ Ý KHÔNG CẦM `_SESSION_LOCK`.

    Vì sao không cầm: hàm này được gọi từ TRONG lượt render (`_lama_tran` vừa ghi một ô LaMa),
    tức từ luồng đang cầm `Session._lock`. Còn `Session.release` chạy theo chiều ngược lại —
    cầm `_SESSION_LOCK` rồi mới thử `Session._lock`. Hai chiều gặp nhau là một vòng khoá.
    Một hàm SỔ SÁCH không đáng để mở ra khả năng đó.

    Cái giá của việc không khoá là bản chụp có thể bắt gặp sổ đang bị sửa (`RuntimeError:
    dictionary changed size`) — thử lại vài lượt, vẫn không được thì trả rỗng: một lượt quét
    trần bị bỏ lỡ chỉ hoãn việc dọn tới lượt sau (van 1 giây), không sai gì cả.
    """
    try:
        from . import pipeline
    except Exception:                                     # pragma: no cover - vòng import
        return []
    for _ in range(3):
        try:
            return list(pipeline._SESSIONS.items())
        except Exception:
            # `RuntimeError` = sổ đang bị sửa; `AttributeError` = `pipeline` mới nhập được
            # nửa chừng (file này bị CHÍNH `pipeline` nhập vào, nên trong lúc nó còn đang
            # chạy phần thân module thì `_SESSIONS` có thể chưa tồn tại).
            continue
    return []


def _phien_chu() -> set:
    """`id()` của các phiên ĐANG GIỮ QUYỀN ô khung (`pipeline._CACHE_OWNERS`, tối đa 2).

    Phiên CHỦ là phiên vừa render — đường dọn bậc 2 phải chừa nó ra, nếu không thì trần này
    tự tay rút ô của đúng cú kéo đang diễn ra. Không đọc được sổ chủ (lỗi/vòng import) thì
    coi MỌI phiên là chủ: bậc 2 không dọn ai, thà không dọn còn hơn dọn nhầm."""
    try:
        from . import pipeline
        chu = [r() for r in list(pipeline._CACHE_OWNERS) if r() is not None]
        ra = {id(s) for s in chu}
        # PHIÊN NHÁP CÙNG ẢNH với một phiên chủ = tầng KHUNG TƯƠNG TÁC của đúng ảnh đang kéo (B1, 19/09). Nó dựng khung
        # bằng `khong_dem` nên KHÔNG BAO GIỜ giành ghế chủ — thiếu dòng này thì cứ mỗi lượt quét (1 lần/giây, khi tổng
        # vượt trần) bậc 2 vét cache bóp mặt của nó, và khung tạm kế trả lại đường viền/trường/dải vá: đo native 19/09
        # K3 Bóp mặt 293–301 ms mỗi ~1,1 s giữa các khung 62–76 ms (engine chạy tuần tự không có trần: 61–77, không gai).
        # CHỈ phiên nháp DÙNG GẦN NHẤT của ảnh ấy (review tích hợp 19/09): sổ `_SESSIONS` là LRU (trúng ô là dời về
        # cuối, khung tạm nào cũng chạm phiên tương tác), nên mục nháp CUỐI của một đường dẫn là phiên đang phục vụ cú
        # kéo; phiên nháp khổ CŨ (đổi cỡ khung xem, lật bit chẵn-lẻ tuning) cùng ảnh là rác — che nó thì bậc 2 hết đường dọn.
        duong = {getattr(s, "path", None) for s in chu}
        moi_nhat: dict = {}
        for _k, s in _phien_song():
            if getattr(s, "draft", False) and getattr(s, "path", None) in duong:
                moi_nhat[s.path] = s                      # mục sau trong sổ LRU dùng gần hơn ⇒ ghi đè
        ra.update(id(s) for s in moi_nhat.values())
        return ra
    except Exception:                                     # pragma: no cover
        return {id(s) for _, s in _phien_song()}


def _ten_phien(k) -> str:
    """Nhãn phiên y hệt `cache_stats()['order']` — hai sổ phải gọi cùng một phiên cùng tên."""
    try:
        return f"{str(k[0]).rsplit('/', 1)[-1]}@{k[1]}{'d' if k[2] else ''}"
    except Exception:                                     # pragma: no cover
        return str(k)


def _mask_caches(s) -> list:
    """Mọi `MaskCache` một phiên đang giữ: bộ gốc + bộ hộp-neck + bộ toàn khung của bóp mặt."""
    ra = [m for m in (getattr(s, "caches", None) or []) if isinstance(m, MaskCache)]
    for ten in ("_neck_caches", "_reshape_caches"):
        for m in (getattr(s, ten, None) or []):
            if isinstance(m, MaskCache) and not any(m is x for x in ra):
                ra.append(m)
    return ra


def _bytes_o_doan(o) -> int:
    """Bytes một ô đoạn đang giữ. `PortraitCache` khai `nbytes()`, `GeomCache` chỉ có `_arr`
    — nhận cả hai kiểu để sổ không phải biết trước lớp nào có hàm gì."""
    f = getattr(o, "nbytes", None)
    if callable(f):
        try:
            return int(f())
        except Exception:                                 # pragma: no cover
            return 0
    a = getattr(o, "_arr", None)
    return int(a.nbytes) if a is not None else 0


def _o_doan_cua(s) -> "list[tuple[str, str, object]]":
    """
    [(nhãn đoạn, tên thuộc tính, ô)] của một phiên.

    BA Ô KHAI SẴN (`_TEN_DOAN`) cộng với PHÉP DÒ THEO HÌNH DÁNG: thuộc tính nào của phiên
    biết `clear()` và biết tự cân (`nbytes()` hoặc `_arr`) thì LÀ một ô đệm — vào sổ ngay,
    không cần ai nhớ sửa file này. (Dò theo hình dáng chứ không theo tên lớp vì ô của pha 3
    tên là `OMemoPhien`, không có chữ «Cache» nào — một phép dò theo tên lớp đã bỏ sót đúng
    ô TO NHẤT của phiên.)

    NHÃN ĐOẠN tra theo BA BẬC (Đ2, sửa 23/08/2026):
      1. `_TEN_DOAN` — bảng của sổ, thắng tất cả. Ô nào đã có tên ở đó thì hành vi y hệt
         hôm qua, không đổi một chữ trong sổ RAM.
      2. `o._DOAN` — Ô TỰ KHAI. Ô D2 «da-sớm» của pha 2–3 chưa tồn tại nên không ai đặt
         trước tên thuộc tính của nó vào bảng trên được; đoán một cái tên là mở đường cho
         sổ gán nhầm đoạn trong im lặng. Để lớp ô mang `_DOAN = "D2"` thì ngày nó hạ cánh
         là hiện ra với NHÃN TỬ TẾ ngay, mà `masks.py` không phải sửa. Nhãn tự khai phải là
         chuỗi không rỗng, nếu không thì coi như không khai (rơi xuống bậc 3).
      3. Nhãn xấu `D?:<tên>` kèm MỘT dòng log — luật «quên khai = ồn chứ không im» của hồ
         sơ §3.1. Nhãn xấu là LỜI NHẮC đặt tên, không phải chỗ nghỉ chân.
    """
    ra = []
    for ten, v in list(vars(s).items()):
        if v is None or isinstance(v, (MaskCache, dict, list, tuple, set)):
            continue
        if not callable(getattr(v, "clear", None)):
            continue
        if not (callable(getattr(v, "nbytes", None)) or hasattr(v, "_arr")):
            continue
        nhan = _TEN_DOAN.get(ten)
        if nhan is None:
            # Bậc 2 — ô tự khai. `getattr` bọc try vì thuộc tính có thể là property ném lỗi;
            # sổ sách không được phép làm sập render vì một cái nhãn.
            try:
                tu_khai = getattr(v, _KHOA_TU_KHAI, None)
            except Exception:                             # pragma: no cover
                tu_khai = None
            if isinstance(tu_khai, str) and tu_khai.strip():
                nhan = tu_khai.strip()
            else:
                nhan = f"D?:{ten}"
                if ten not in _DA_KEU:
                    _DA_KEU.add(ten)
                    _LOG.info(
                        "sổ RAM: ô đoạn chưa khai tên — Session.%s (%s), tạm ghi nhãn %s. "
                        "Đặt tên tử tế: thêm vào masks._TEN_DOAN, hoặc cho lớp ô mang "
                        "thuộc tính %s = \"D…\"", ten, type(v).__name__, nhan, _KHOA_TU_KHAI)
        ra.append((nhan, ten, v))
    return ra


def _tach_omemo(o) -> tuple:
    """Các phần của `OMemoPhien` chia được về đoạn nào (`_TEN_OMEMO`) — rỗng nếu ô này không
    phải bộ memo của pha 3 (hoặc pha 3 đã đổi hình dáng): khi ấy nó vào sổ nguyên cục."""
    return tuple((t, d) for t, d in _TEN_OMEMO if getattr(o, t, None) is not None)


def so_ram() -> dict:
    """
    SỔ RAM TỪNG Ô của toàn bộ phiên đang mở. Tổng KHỚP `cache_stats()['bytesHeld']`.

    Trả về (bytes, không phải MB — đổi đơn vị là việc của chỗ hiển thị):

        {"bytesHeld",    tổng — khớp `cache_stats()['bytesHeld']`
         "bytesDem",     phần trần này ĐỤNG TỚI ĐƯỢC VỀ NGUYÊN TẮC (ô đoạn + memo phiên
                         + LaMa + ridge) — KHÔNG phải phần nhả được thật;
         "bytesNhaDuoc", phần THỰC SỰ nhả được ở lượt dọn tới: `bytesDem` TRỪ phần thuộc
                         phiên CHỦ (bậc 2 chừa phiên chủ ra — nó là phiên người dùng đang
                         kéo). Phản biện 10/08 đo: bytesDem 303,6 MB nhưng thực nhả 103,3 MB
                         — nói quá 3×, nên tách hẳn hai tên;
         "tran", "sessions",
         "doanBytes":     {"D1","D2","D3D4","D5", …}   ô đoạn, cộng qua mọi phiên
         "lamaBytes",     "lamaBySession": {tên phiên: bytes}
         "ridgeBytes", "maskBytes", "anhBytes", "khacBytes",
         "ngoaiSession": {"tileFrameBytes","subjectBytes","cubeBytes","depthBytes"}
                         — các ô NGOÀI `_SESSIONS` (Đ5), KHÔNG nằm trong bytesHeld/bytesDem
         "phien": [ {tên, chu, bytes, doan{…}, lama, ridge, mask, anh, khac, oLon{…}} … ]}

    `oLon` là những ô ĐƠN LẺ trên `_O_LON_BYTES` — phần «sổ chi tiết từng ô» của nghiệm thu
    pha 5: nó là thứ trả lời được câu «532 MB nằm ở đâu» bằng tên ô (`parse` 22 MB,
    `retouch_analysis:v1` 8,5 MB, mask vùng ~6,8 MB/ô @1600) thay vì bằng phỏng đoán.

    THỨ TỰ GHI CÔNG là một phần của định nghĩa (xem `_Di`): ô đoạn → ô mask → ảnh nguồn →
    phần còn lại của phiên. Mảng dùng chung (mảnh cắt của `MaskCache` là VIEW của `bgr`) chỉ
    tính một lần, cho nhánh chạm trước.
    """
    phien = _phien_song()
    chu = _phien_chu()
    tong = {
        "bytesHeld": 0, "bytesDem": 0, "bytesNhaDuoc": 0,
        "tran": _TRAN_TONG_BYTES, "sessions": len(phien),
        "doanBytes": {d: 0 for d in _DOAN_TRONG},
        "lamaBytes": 0, "lamaBySession": {}, "ridgeBytes": 0,
        "maskBytes": 0, "anhBytes": 0, "khacBytes": 0, "phien": [],
        # VÙNG MÙ NGOÀI PHIÊN (§3.6 Đ5, 20/08/2026): các ô sống ngoài `_SESSIONS` —
        # `_TILE_FRAME`/`_SUBJECT` (pipeline) + `_CUBE_CACHE` (grading) + `_DEPTH_CACHE`
        # (background). KHÔNG cộng vào `bytesHeld`/`bytesDem`: hai tên đó có người đọc
        # nghĩa cũ (xem docstring `meta_ram`) — đây là khoá RIÊNG, ai muốn tổng thì tự cộng.
        "ngoaiSession": {},
    }
    try:
        # Import trễ y hệt `_phien_song` — masks bị chính pipeline nhập vào, import cứng
        # ở đầu file là vòng; hàm đếm đặt bên pipeline vì các ô là của bên đó.
        from . import pipeline as _pl
        tong["ngoaiSession"] = _pl.ngoai_session_bytes()
    except Exception:
        pass  # sổ sách không được phép làm sập render — thiếu khoá này chỉ là sổ bớt chi tiết
    for k, s in phien:
        di = _Di()
        ten = _ten_phien(k)
        hang = {"ten": ten, "chu": id(s) in chu, "bytes": 0, "doan": {},
                "lama": 0, "ridge": 0, "mask": 0, "anh": 0, "khac": 0, "oLon": {}}
        # (0) ẢNH NGUỒN trước hết — mảnh cắt của `MaskCache` và ô memo có thể là VIEW của nó,
        #     và ô nào chạm trước thì ô đó bị ghi công. Ảnh nguồn là thứ KHÔNG ô nào nhả được,
        #     nên nó phải đứng đầu hàng ghi công, nếu không sổ sẽ đổ 20 MB ảnh lên đầu một ô
        #     đệm và người đọc tưởng dọn ô đó là đòi lại được 20 MB.
        hang["anh"] += di.do(getattr(s, "bgr", None), 1)
        # (1) Ô ĐOẠN — đi ở SÂU 1 đúng như engine đi từ `Session` xuống thuộc tính.
        for nhan, _ten, o in _o_doan_cua(s):
            phan = _tach_omemo(o) if nhan == "OMEMO" else ()
            for ten_phan, nhan_phan in phan:
                n = di.do(getattr(o, ten_phan, None), 2)
                hang["doan"][nhan_phan] = hang["doan"].get(nhan_phan, 0) + n
                tong["doanBytes"][nhan_phan] = tong["doanBytes"].get(nhan_phan, 0) + n
            n = di.do(o, 1)                                # phần còn lại của ô (nếu có)
            hang["doan"][nhan] = hang["doan"].get(nhan, 0) + n
            tong["doanBytes"][nhan] = tong["doanBytes"].get(nhan, 0) + n
        # (2) Ô MASK — sâu 4 đúng chặng `Session → caches(1) → MaskCache(2) → __dict__(3)
        #     → _cache values(4)`, để tổng không lệch với engine ở các ô lồng nhau.
        for mc in _mask_caches(s):
            for key, val in list(getattr(mc, "_cache", {}).items()):
                n = di.do(val, 4)
                if key.startswith(_LAMA_KEY_PREFIXES):
                    hang["lama"] += n
                elif key.startswith(_RIDGE_KEY_PREFIX):
                    hang["ridge"] += n
                else:
                    hang["mask"] += n
                if n >= _O_LON_BYTES:
                    hang["oLon"][key] = hang["oLon"].get(key, 0) + n
            hang["mask"] += di.do(mc, 2)
        # (3) Mọi thứ còn lại — kể cả những ô LƯỜI chưa có tên đoạn.
        #     `di.do(s, 0)` ở cuối quét nốt phần chưa chạm để tổng khớp engine.
        for ten_tt, v in list(vars(s).items()):
            if ten_tt in ("bgr", "caches", "_neck_caches", "_reshape_caches"):
                continue
            n = di.do(v, 1)
            if n:
                hang["khac"] += n
                if n >= _O_LON_BYTES:
                    hang["oLon"][f"s.{ten_tt}"] = n
        hang["khac"] += di.do(s, 0)
        hang["bytes"] = sum(hang["doan"].values()) + sum(
            hang[f] for f in ("lama", "ridge", "mask", "anh", "khac"))
        # PHẦN TRẦN NÀY CẦM ĐƯỢC: ô đoạn + memo phiên + LaMa + ridge. Phần còn lại (ảnh
        # nguồn + mask của phiên đang mở) là địa hạt của `_SESSION_LIMIT` — xem `don_tran`.
        hang["dem"] = sum(hang["doan"].values()) + hang["lama"] + hang["ridge"]
        # Phiên CHỦ được bậc 2 chừa ra ⇒ phần của nó KHÔNG nhả được ở lượt dọn tới. Bậc 1
        # (LaMa) thì vẫn với tới mọi phiên, nên nó ở lại trong `nha` kể cả với phiên chủ.
        hang["nha"] = hang["dem"] if not hang.get("chu") else hang["lama"]
        for f in ("lama", "ridge", "mask", "anh", "khac"):
            tong[f + "Bytes"] += hang[f]
        tong["bytesDem"] += hang["dem"]
        tong["bytesNhaDuoc"] += hang["nha"]
        if hang["lama"]:
            tong["lamaBySession"][ten] = hang["lama"]
        tong["bytesHeld"] += hang["bytes"]
        tong["phien"].append(hang)
    return tong


def _don_lama(can_nha: int) -> "tuple[int, int]":
    """
    BẬC 1 — đuổi ô LaMa CŨ NHẤT trước, xếp chung sổ của mọi mặt × mọi phiên.

    Ô LaMa đứng đầu hàng dọn vì nó là ô ĐẮT NHẤT mà cũng RẺ NHẤT để mất: đắt vì mỗi ô 4–5 MB
    và khoá theo nội-dung-sau-màu nên một cú kéo màu đẻ ra một ô mới mỗi khung (đó chính là
    đường rò 78 MB/cú kéo mà pha 1 phải chặn); rẻ vì đường LaMa đã có trạm nền + fallback
    Telea — mất ô thì khung tới trả bản tần-số và ô về sau ~lượt poll, KHÔNG kẹt khung.

    CHỪA HAI Ô MỚI NHẤT (`_CHUA_LAMA_MOI`): ô vừa ghi là ô của khung ĐANG vẽ (và ảnh hai mặt
    thì hai ô cùng lứa). Đuổi đúng nó là bắt model chạy lại ngay lập tức cho cùng một khung —
    trần biến thành máy sinh lag. Trả về (bytes đã nhả, số ô đã đuổi).
    """
    sos = []
    for _k, s in _phien_song():
        for mc in _mask_caches(s):
            for tuoi, key, n in mc.lama_so():
                sos.append((tuoi, n, mc, key))
    if not sos:
        return 0, 0
    sos.sort(key=lambda x: x[0])                      # cũ nhất trước
    sos = sos[:max(0, len(sos) - _CHUA_LAMA_MOI)]
    da, o = 0, 0
    for _tuoi, _n, mc, key in sos:
        if da >= can_nha:
            break
        da += mc.lama_duoi(key)
        o += 1
    return da, o


def _don_phien_khong_chu(can_nha: int) -> "tuple[int, int]":
    """
    BẬC 2 — dọn ô của phiên KHÔNG-CHỦ, phiên ÍT DÙNG NHẤT trước.

    «Chủ» = phiên đang giữ quyền ô khung (`pipeline._CACHE_OWNERS`, tối đa 2) — tức phiên
    người dùng đang kéo. Chừa nó ra là điều kiện để trần này không bao giờ rút thảm dưới chân
    cú kéo đang diễn ra; và vì `_claim_frame_caches` trao quyền NGAY ĐẦU lượt render, phiên
    đang render luôn là chủ, kể cả khi bậc này chạy từ trong lòng lượt render đó.

    BA LOẠI Ô, theo thứ tự rẻ-mất-trước:
      (a) ô đoạn (`PortraitCache`/`GeomCache` và các ô đoạn pha sau) — với phiên không-chủ
          chúng gần như luôn RỖNG SẴN (`_claim_frame_caches` đã thu hồi), nên bậc này thường
          không nhặt được gì ở đây; giữ lại vì ô đoạn của pha 2–3 có thể sống theo phiên
          KHÁC hợp đồng đó, và một đường dọn phải đúng cả với ô chưa hạ cánh;
      (b) ô LƯỜI của phiên (`_backdrop` 138 ms, `_skinfield` 138 ms, cache bóp mặt, cache
          hộp-neck) — dựng lại được từ ảnh nguồn, và phiên không-chủ theo định nghĩa là phiên
          không ai đang kéo;
      (c) ô MASK của phiên đó, TO TRƯỚC (`parse` 22 MB, mask vùng ~6,8 MB @1600). Đây là
          nhát cắt nặng nhất — trả bằng một lượt warm (~vài trăm ms) khi người dùng quay lại
          tấm ảnh đó — nên nó đứng CUỐI và chỉ chạy khi (a)+(b) chưa đủ.

    KHÔNG ĐỔI MỘT PIXEL: cả ba loại đều là hàm thuần của (ảnh nguồn, khuôn mặt, bảng núm) —
    mask không phụ thuộc slider là hợp đồng gốc của file này. Đuổi = trả tiền tính lại.
    Điều KHÔNG được phép làm ở đây là đụng vào `Session.bgr` hay sổ `_SESSIONS`: đuổi phiên
    là chính sách của `pipeline` (LRU 6 ô), không phải của cái trần này.
    """
    chu = _phien_chu()
    da, o = 0, 0
    for _k, s in _phien_song():                       # `_SESSIONS`: ít dùng nhất ở ĐẦU
        if da >= can_nha:
            break
        if id(s) in chu:
            continue
        if int(getattr(s, "_pins", 0)) > 0:
            # ĐÃ TRAO RA, CHƯA RENDER XONG. `_pins` canh đúng cửa sổ mà ghế chủ chưa canh
            # được: phiên vừa `session_for` trả về (đã `warm()` xong, chưa render lần nào)
            # chưa phải chủ, và vét ô của nó là ném đúng lượt warm vừa trả tiền — người dùng
            # thấy khung ĐẦU TIÊN của ảnh mới chậm hẳn mà không hiểu vì sao.
            continue
        # MỘT sổ cân cho cả phiên, và ĐI QUA ẢNH NGUỒN TRƯỚC: mảnh cắt trong `MaskCache` và
        # cache bóp mặt là VIEW của `s.bgr`, mà `s.bgr` thì bậc này KHÔNG nhả. Không seed như
        # vậy thì mỗi ô lười «tính công» thêm 20 MB không có thật, `da` chạm `can_nha` sớm và
        # lượt dọn tự dừng khi chưa nhả đủ — một cái thước nói dối theo chiều tự khen.
        di_p = _Di()
        di_p.do(getattr(s, "bgr", None))
        for _nhan, _ten, cell in _o_doan_cua(s):      # (a)
            n = _bytes_o_doan(cell)
            if n and hasattr(cell, "clear"):
                cell.clear()
                da += n
                o += 1
        for ten in _O_LUOI_PHIEN:                     # (b)
            if da >= can_nha:
                break
            v = getattr(s, ten, None)
            if v is None:
                continue
            n = di_p.do(v)
            setattr(s, ten, None)
            # `_backdrop`/`_skinfield` có cờ ĐÃ-DỰNG đi kèm; xoá mảng mà để cờ bật là ô đó
            # KHÔNG BAO GIỜ dựng lại nữa (bốn thanh làm sạch phông im lặng mất tác dụng).
            # Hai cache kia lười theo `is None` nên không có cờ nào phải trả.
            if ten in ("_backdrop", "_skinfield") and hasattr(s, ten + "_done"):
                setattr(s, ten + "_done", False)
            da += n
            o += 1
        # (c) Ô MASK — TẮT theo phản biện 10/08, xem khối lý do ngay dưới.
    return da, o


# ── VÌ SAO BẬC 2 DỪNG Ở (a)+(b), KHÔNG ĐỤNG Ô MASK (c) ───────────────────────────────────────
# Bản đầu có thêm nhánh (c) vét ô mask của phiên không-chủ. Phản biện 10/08 ĐO ra nó là một
# HỒI QUY, không phải một khoản tiết kiệm:
#
#   3 phiên 1600 preset nặng, máy rảnh          trần BẬT (có (c))   trần TẮT
#   bytesHeld                                      681,6 MB          784,9 MB
#   nhả được                                       103,3 MB / 32 ô        0
#   QUAY LẠI chính tấm ảnh đó                    4 151,7 ms          299,1 ms   ← 13,9× (+3,85 s)
#
# Và nó KHÔNG phải một lần: dọn xong vẫn 578 MB > trần 480, nên van mở lại là vét tiếp phiên
# vừa rời ghế chủ. Ở đúng nhịp làm việc thật (mở 3 ảnh, đảo qua lại), MỖI cú đảo ảnh trả thêm
# ~3,9 giây — đắt hơn hẳn thứ nó mua, vì mask là hợp đồng gốc của file này («mask không phụ
# thuộc slider» chính là thứ khiến engine chạy realtime).
#
# Số học của cái trần cũng nói vậy: trong 682 MB thì ~347 MB là ẢNH NGUỒN + MASK của 3 phiên
# đang mở — hai thứ chỉ chết khi PHIÊN chết. Muốn tổng thật sự xuống thì hạ `_SESSION_LIMIT`
# (giết cả phiên, đòi ~200 MB/phiên) chứ không phải vét mask lẻ (103 MB) mà vẫn giữ nguyên
# `Session.bgr` — trả gần hết giá một lượt mở lạnh để đòi lại một phần ba.
#
# ⇒ Trần này nay chỉ nhả thứ DỰNG LẠI RẺ: ô đoạn (a) và ô lười (b). Vượt trần mà (a)+(b) không
# đủ thì nó KÊU TRONG SỔ (`donBac`) và dừng — thà khai thật «đang vượt» còn hơn tự làm chậm app
# để cuốn sổ đẹp. Ai muốn mở lại (c): phải đo lại đúng bảng trên và có lệnh.


def don_tran(bat_buoc: bool = False) -> dict:
    """
    Quét sổ RAM, và nếu vượt `_TRAN_TONG_BYTES` thì DỌN theo thứ tự bậc (`donBac`).

    Trả về chính cuốn sổ (`so_ram()` đo LẠI sau khi dọn) kèm ba trường của lượt quét:
    `donBytes` (đã nhả), `donO` (số ô), `donBac` (bậc nào đã phải chạy), `soTuoiMs` (bản
    chụp này già bao nhiêu — 0 nghĩa là vừa quét thật).

    TRẦN NÀY CẦM ĐƯỢC TỚI ĐÂU — nói thẳng bằng số đo 10/08 (thrash 3 phiên, preset nặng,
    ảnh 44,8 MP): `bytesHeld` 627 MB, trong đó phần trần này có quyền nhả (`bytesDem` = ô
    đoạn + memo phiên + LaMa + ridge) là **280 MB**, còn **347 MB là ẢNH NGUỒN + MASK của 3
    phiên đang mở**. Mask là hợp đồng gốc của file này («mask không phụ thuộc slider» —
    thứ khiến engine chạy realtime) và ảnh nguồn thì không ô nào nhả được; cả hai chỉ chết
    khi PHIÊN chết, tức thuộc `_SESSION_LIMIT` (6 ô) chứ không thuộc trần này. Ngân sách đo
    được nói đúng điều đó ở hai dòng — «đệm khung + memo ≤356 MB» VÀ «`_SESSIONS` 6 phiên
    ~406 MB không đổi» — hai dòng cộng lại đã 762 MB, nên
    một con số 480 áp cho TỔNG chỉ đạt được khi số phiên nặng đang mở ít hơn ba. Vì vậy:
    trần vẫn so với `bytesHeld` như lệnh, dọn hết những gì được phép, và nếu vẫn dư thì KÊU
    (log) kèm thành phần — không bao giờ tự tiện rút ô của phiên người dùng đang kéo.

    VAN THỜI GIAN: gọi lại trong vòng `_QUET_GIAN_CACH_S` thì trả bản chụp cũ, không quét lại
    (`bat_buoc=True` để ép — dùng cho test và bộ đo). Lý do ở đầu mục: phép đi sâu tốn ~1,8 ms
    cho 6 phiên, mà hai chỗ gọi nó là *mỗi lượt ghi ô LaMa* và *mỗi request preview*.

    KHÔNG NÉM RA NGOÀI. Một cái sổ làm hỏng một lượt render là một cái sổ tệ hơn không có
    sổ — mọi lỗi lạ ở đây chỉ ghi log và trả bản chụp cuối cùng.
    """
    global _SO_GAN_NHAT, _QUET_LUC
    gio = time.monotonic()
    if not bat_buoc and _SO_GAN_NHAT and (gio - _QUET_LUC) < _QUET_GIAN_CACH_S:
        cu = dict(_SO_GAN_NHAT)
        cu["soTuoiMs"] = int((gio - _QUET_LUC) * 1000)
        return cu
    _QUET_LUC = gio
    try:
        so = so_ram()
        da, o, bac = 0, 0, 0
        if so["bytesHeld"] > _TRAN_TONG_BYTES:
            can = so["bytesHeld"] - _TRAN_TONG_BYTES
            bac = 1
            d1, o1 = _don_lama(can)
            da, o = da + d1, o + o1
            if da < can:
                bac = 2
                d2, o2 = _don_phien_khong_chu(can - da)
                da, o = da + d2, o + o2
            so = so_ram()                              # con số SAU khi dọn, không phải ước
            if so["bytesHeld"] > _TRAN_TONG_BYTES and (gio - _KEU_LUC[0]) >= _KEU_GIAN_CACH_S:
                _KEU_LUC[0] = gio
                # Hết đồ để nhả mà vẫn quá trần: phần còn lại là ảnh nguồn + mask của các
                # phiên ĐANG DÙNG — thứ chỉ `_SESSIONS` (LRU 6) mới được phép đụng. Nói ra
                # chứ không tự tiện đuổi phiên: một cái 500 vì rút phiên dưới chân request
                # đắt hơn nhiều so với 60 MB quá trần.
                _LOG.warning("trần RAM: còn %.0f MB > trần %.0f MB sau khi dọn %.0f MB/%d ô "
                             "— phần trần cầm được (đoạn+memo+LaMa+ridge) %.0f MB, phần dư "
                             "%.0f MB là ảnh+mask của %d phiên đang mở (địa hạt _SESSIONS)",
                             so["bytesHeld"] / 1e6, _TRAN_TONG_BYTES / 1e6, da / 1e6, o,
                             so["bytesDem"] / 1e6,
                             (so["bytesHeld"] - so["bytesDem"]) / 1e6, so["sessions"])
        so["donBytes"], so["donO"], so["donBac"], so["soTuoiMs"] = da, o, bac, 0
        _SO_GAN_NHAT = so
        return so
    except Exception as e:                             # pragma: no cover - sổ không được nổ
        _LOG.warning("sổ RAM/trần tổng lỗi, bỏ qua lượt này: %s", e)
        cu = dict(_SO_GAN_NHAT)
        cu["soTuoiMs"] = int((time.monotonic() - _QUET_LUC) * 1000)
        return cu


def meta_ram() -> dict:
    """
    Phần sổ RAM đi ra `X-Retouch-Meta` — gọn, phẳng, đủ để nghiệm thu tại chỗ.

    Khai: `doanBytes` từng đoạn, `lamaBytes` từng phiên, và tổng
    `bytesHeldAll` đứng cạnh `bytesTran` để người đọc header thấy NGAY còn cách trần bao xa.
    `bytesDem` đi kèm vì hai con số trả lời hai câu khác nhau: `bytesHeldAll` là «app đang
    giữ bao nhiêu», `bytesDem` là «trong đó trần này nhả được bao nhiêu» — xem `don_tran`.
    Tên `bytesHeldAll` chứ không giành lại `bytesHeld`: `bytesHeld` trong header hôm nay là
    byte HAI Ô ĐỆM KHUNG (`frame_cache_bytes`, O(1), có từ bản 04/08) và app/QA đã đọc nó
    theo nghĩa đó — đổi nghĩa một cái tên đang có người dùng là kiểu bẫy tệ nhất trong file
    này. Hai con số, hai tên, cùng một header.
    """
    so = don_tran()
    return {
        "bytesHeldAll": int(so.get("bytesHeld", 0)),
        "bytesDem": int(so.get("bytesDem", 0)),
        "bytesTran": int(so.get("tran", _TRAN_TONG_BYTES)),
        "doanBytes": so.get("doanBytes", {}),
        "lamaBytes": int(so.get("lamaBytes", 0)),
        "lamaBySession": so.get("lamaBySession", {}),
        "ridgeBytes": int(so.get("ridgeBytes", 0)),
        "maskBytes": int(so.get("maskBytes", 0)),
        # Vùng mù ngoài phiên (Đ5) — đứng riêng, KHÔNG nằm trong bytesHeldAll/bytesDem.
        "ngoaiSessionBytes": so.get("ngoaiSession", {}),
        "ramDonBytes": int(so.get("donBytes", 0)),
        "ramDonBac": int(so.get("donBac", 0)),
        "ramTuoiMs": int(so.get("soTuoiMs", 0)),
    }
