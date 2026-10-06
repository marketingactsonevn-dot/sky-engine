"""
CẮT KHUNG TỰ ĐỘNG — bố cục nói ra được, không phải hộp đen.

=================================================================================================
VÌ SAO MODULE NÀY KHÔNG DÙNG MỘT MODEL "SALIENCY" NÀO
=================================================================================================
Cắt khung tự động thường được làm bằng một model chấm điểm thẩm mỹ: đưa vào một trăm khung ứng
viên, model trả về một trăm con số, lấy khung điểm cao nhất. Nó chạy được, và nó KHÔNG NÓI ĐƯỢC
vì sao. Khi Đại ca bấm nút và khung nhảy ra sai, câu trả lời duy nhất là "model chấm thế" — không
sửa được, không cãi được, không học được gì cho tấm sau.

Ở đây làm ngược lại. Bốn quy tắc chụp chân dung đã có từ trước máy tính, viết thẳng thành bất
đẳng thức, và mỗi khung trả về kèm MỘT CÂU nói rõ quy tắc nào đã quyết định nó:

    1. ĐƯỜNG MỘT PHẦN BA   hai mắt nằm trên đường ngang 1/3 TRÊN của khung
    2. KHOẢNG ĐỈNH ĐẦU     giữ trọn đỉnh đầu (kể cả tóc) và chừa một khoảng thở phía trên
    3. GIỮ CẰM             cạnh dưới không bao giờ liếm vào cằm
    4. KHÔNG CẮT NGANG KHỚP cạnh dưới tránh chỗ THẮT của bóng chủ thể (cổ tay/khuỷu/gối)

Và một luật nền, cao hơn cả bốn cái trên: KHUNG LUÔN HỢP LỆ. Không bao giờ ra ngoài biên ảnh,
không bao giờ rỗng, không bao giờ NaN. Ảnh không có mặt cũng ra khung; ảnh không có cả chủ thể
cũng ra khung — chỉ là câu lý do đổi và điểm tin cậy tụt xuống.

=================================================================================================
BỐN MODEL ĐÃ CÓ, KHÔNG TẢI THÊM GÌ
=================================================================================================
    landmarks.detect   MediaPipe Face Landmarker → hai mống mắt (đường mắt), viền mặt (cằm),
                       `ipd` (ĐƠN VỊ ĐO của mọi hằng số dưới đây), `yaw` (chỗ nhìn)
    subject.detect     BiRefNet_lite → mặt nạ chủ thể ở lưới 1024². Ba việc: (a) ĐỈNH ĐẦU thật
                       (kể cả tóc bay) mà landmark không có, (b) bóng người để dò chỗ thắt của
                       quy tắc 4, (c) khi KHÔNG có mặt thì nó là toàn bộ chỗ dựa.

`segment` và `faceparse` KHÔNG được gọi ở đây, và đó là quyết định chứ không phải bỏ sót: cả hai
trả bản đồ theo LỚP (tóc/da/áo). Bố cục chỉ cần biết chủ thể ở ĐÂU và mắt cao bao nhiêu — thêm
một model 138 ms nữa để lấy lại đúng cái hộp bao mà BiRefNet đã cho là trả tiền cho một câu trả
lời đã có.

=================================================================================================
KÍCH THƯỚC KHUNG DO NỘI DUNG QUYẾT, KHÔNG PHẢI "GIỮ CÀNG NHIỀU PIXEL CÀNG TỐT"
=================================================================================================
Bản nháp đầu lấy khung LỚN NHẤT còn đặt được mắt lên đường 1/3. Nghe hợp lý — cắt ít nhất thì
mất ít nét nhất — nhưng với tỉ lệ tự do nó luôn trả về đúng cả tấm ảnh, tức một cái nút không
làm gì. Người bấm "Cắt tự động" không xin một phép cắt nhỏ nhất; họ xin một BỐ CỤC.

Nên chiều cao khung là chiều cao NHỎ NHẤT còn thoả cả bốn quy tắc (`_chieu_cao_can`), rồi mới bị
kẹp bởi biên ảnh. Hệ quả đo được: ảnh bán thân thì khung ôm lấy đầu và vai; ảnh toàn thân thì
khung tự nới ra vì cằm và bề ngang nhóm mặt đẩy con số lên.

=================================================================================================
MỌI HẰNG SỐ ĐO BẰNG IPD, KHÔNG BẰNG PIXEL VÀ KHÔNG BẰNG % KHUNG
=================================================================================================
Cùng lý do đã viết ở `params.py`: khoảng cách hai đồng tử là thước duy nhất bất biến theo khổ
ảnh VÀ theo việc người trong ảnh đứng gần hay xa. "Chừa 40 px trên đầu" đúng ở ảnh 1600px và sai
ở ảnh 8192px; "chừa 0,25 IPD" đúng ở cả hai. Khi không dò được mặt (không có IPD), đơn vị rơi về
bề ngang hộp bao chủ thể — và điểm tin cậy tụt theo, vì đó là một cái thước ước lượng.
"""
from __future__ import annotations

import threading
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import cv2
import numpy as np

from . import core, landmarks, subject
from .params import CropParams

# =================================================================================================
# HAI KHOẢNG CHỪA LÀ NÚM CỦA TRUNG TÂM CẤU HÌNH
# =================================================================================================
# Nhóm «Cắt & xoay» của sổ đăng ký khai 0 núm với lý do «tham số của từng ảnh». Đúng cho góc
# xoay, hộp cắt, phối cảnh — SAI cho hai con số dưới đây: `KHOANG_DINH_DAU_IPD` và `LE_CAM_IPD`
# không thuộc về một tấm ảnh, chúng là GU BỐ CỤC của cái studio, và mọi tấm ảnh đi qua nút «Cắt
# tự động» đều bị chúng quyết định. Một studio chụp hồ sơ muốn khoảng thở chặt hơn studio chụp
# nghệ thuật — trước đợt này họ phải sửa Python.
#
# Khuôn `_tk` dùng lại nguyên `background._tk` / `backdrop_shadow._tk`: theo `mtime` để vặn núm
# có tác dụng ngay, và không có file cấu hình thì trả về đúng hằng viết ở dưới.
_tuning_cache: "tuple[float, object] | None" = None
_tuning_lock = threading.Lock()


def _tk(name: str, default: float) -> float:
    """Giá trị núm `name` của Trung tâm cấu hình, hoặc `default` khi chưa có gì đè lên."""
    global _tuning_cache
    try:
        from . import tuning as _tuning_mod

        cfg = Path(__file__).resolve().parents[1] / "config" / "tuning.json"
        if not cfg.exists():
            return float(getattr(_tuning_mod.DEFAULT, name, default))
        stamp = cfg.stat().st_mtime
        with _tuning_lock:
            if _tuning_cache is None or _tuning_cache[0] != stamp:
                _tuning_cache = (stamp, _tuning_mod.EngineTuning.load(cfg))
            t = _tuning_cache[1]
        return float(getattr(t, name, default))
    except Exception:                                          # noqa: BLE001
        return float(default)


def _chua_dinh_dau() -> float:
    """Khoảng thở trên đỉnh đầu đang hiệu lực (IPD)."""
    return _tk("crop_headroom_ipd", KHOANG_DINH_DAU_IPD)


def _chua_cam() -> float:
    """Khoảng chừa dưới cằm đang hiệu lực (IPD)."""
    return _tk("crop_chin_ipd", LE_CAM_IPD)

# =================================================================================================
# HẰNG SỐ BỐ CỤC — mọi con số của module nằm ở đây, không rải trong thân hàm
# =================================================================================================

#: Đường ngang mà hai mắt phải rơi vào, tính từ MÉP TRÊN của khung. Đây là "quy tắc một phần ba"
#: của nhiếp ảnh chân dung: mắt là chỗ người xem nhìn trước tiên, và đặt nó ở giữa khung làm ảnh
#: chết cứng, đặt quá cao thì mặt như bị đẩy ra khỏi khung.
DUONG_MOT_PHAN_BA = 1.0 / 3.0

#: Dải cho phép quanh đường 1/3. Biên ảnh gốc không phải lúc nào cũng cho đặt đúng 0,333 — mắt
#: ở 12% chiều cao ảnh thì không có gì phía trên để mà chừa. Thay vì trả một khung sai biên,
#: module trượt trong dải này và NÓI RA con số đạt được (`eye_line` trong payload).
#: 0,28..0,40 là dải mà mắt người còn đọc ra là "bố cục một phần ba"; ra ngoài nó thì hoặc là
#: ảnh cận (mắt sát mép trên), hoặc là ảnh toàn cảnh (mắt gần giữa) — hai thứ khác hẳn.
DAI_MAT_MIN = 0.28
DAI_MAT_MAX = 0.40

#: Khoảng thở phía TRÊN đỉnh đầu, đo bằng IPD. 0,25 IPD ≈ 1,6 cm trên người thật — đủ để đỉnh
#: đầu không dính mép khung (lỗi bố cục dễ thấy nhất), chưa đủ nhiều để thành một mảng trống.
KHOANG_DINH_DAU_IPD = 0.25

#: ĐỈNH ĐẦU khi mặt nạ chủ thể im lặng (BiRefNet thiếu model, hoặc ảnh quá lạ). Viền mặt của
#: MediaPipe dừng ở trán/chân tóc, KHÔNG có đỉnh sọ và không bao giờ có tóc. Đo trên bộ demo,
#: khoảng chân-tóc → đỉnh tóc rơi vào 0,45..0,70 IPD tuỳ kiểu tóc; lấy 0,55 là giữa dải.
#: Đây là ƯỚC LƯỢNG, nên nhánh dùng nó phải trừ điểm tin cậy — xem `TRU_DINH_DAU_UOC`.
DINH_DAU_UOC_LUONG_IPD = 0.55

#: Khoảng chừa DƯỚI cằm. Cạnh dưới liếm đúng vào cằm là lỗi nặng hơn cắt hẳn nửa người: nó
#: trông như một tai nạn. 0,35 IPD đủ để thấy rõ là "cắt ở cổ/ngực", một lựa chọn có chủ ý.
LE_CAM_IPD = 0.35

#: Khoảng chừa hai BÊN nhóm mặt. Nhỏ hơn khoảng đỉnh đầu vì mắt người chịu được mặt sát mép
#: ngang hơn nhiều so với sát mép trên.
LE_HONG_IPD = 0.45

#: CHỖ NHÌN (look room): mặt quay ngang thì chừa thêm chỗ về phía đang nhìn, nếu không người
#: trong ảnh như sắp đâm vào mép khung. Chỉ áp cho ảnh MỘT mặt — với nhóm, "nhóm nhìn về đâu"
#: không có định nghĩa, và dịch khung theo mặt đầu tiên là hất mặt cuối ra ngoài.
NOI_NHIN_IPD_MAX = 0.30
#: Góc quay (độ) coi là "quay hẳn" — tại đó chỗ nhìn đạt trọn `NOI_NHIN_IPD_MAX`. Dưới nó thì
#: tuyến tính. 30° là mốc mà một khuôn mặt đọc ra là nhìn nghiêng chứ không phải nhìn thẳng.
YAW_DAY_DU_DO = 30.0

#: Ngưỡng nhị phân hoá mặt nạ chủ thể khi lấy hộp bao và bóng người. 0,5 là mốc "quá bán" —
#: cùng ngưỡng mà `subject.STRAND_SEED_ALPHA` gọi là lõi chắc chắn.
NGUONG_CHU_THE = 0.5

#: QUY TẮC KHỚP. Cạnh dưới được phép trượt trong dải ±0,55 IPD để tránh chỗ thắt của bóng người.
#: 0,55 IPD ≈ 3,5 cm — đủ để đi từ cổ tay ra giữa cẳng tay, chưa đủ để đổi hẳn bố cục.
KHOP_QUET_IPD = 0.55
#: Coi là "thắt" khi bề ngang bóng tại cạnh dưới nhỏ hơn 82% bề ngang lớn nhất trong dải quét.
#: Trên 82% thì cái thắt đã nhạt tới mức không ai đọc ra là một khớp bị cắt ngang.
KHOP_HEP = 0.82

#: Khổ ẢNH LÀM VIỆC cho phép dò mặt. Landmark của MediaPipe lệch vài pixel giữa các khổ (xem
#: `Face.scaled`), nhưng bố cục làm việc ở thang IPD chứ không ở thang pixel nên sai số đó vô
#: hại; cái đắt là chạy detector trên ảnh 44 MP. 1024 là khổ mà `subject` cũng dùng.
CANH_LAM_VIEC = 1024

#: Trần số mặt. Quá 6 mặt thì đây không còn là ảnh chân dung mà là ảnh tập thể, và "đặt mắt lên
#: đường một phần ba" không còn nghĩa gì — nhánh nhóm chỉ còn lo ôm trọn cả nhóm.
SO_MAT_TOI_DA = 6

#: Trừ điểm tin cậy theo từng khiếm khuyết. Cộng dồn rồi kẹp — xem `_diem_tin_cay`.
DIEM_CO_MAT = 0.90          # có landmark thật: đường mắt là ĐO, không phải đoán
DIEM_CHI_CHU_THE = 0.60     # chỉ có mặt nạ chủ thể: đường mắt là suy ra từ hộp bao
DIEM_KHONG_THAY_GI = 0.15   # không thấy gì: khung giữa, thành thật nói là đoán
TRU_MAT_DINH_DAU = 0.15     # đỉnh đầu bị cắt
TRU_MAT_CAM = 0.15          # cằm bị cắt
TRU_HUT_NHOM = 0.12         # nhóm mặt không lọt hết vào khung
TRU_LECH_DUONG_BA = 0.10    # đường mắt lệch quá `LECH_DUONG_BA_CHO_PHEP`
TRU_KHOP = 0.05             # vẫn cắt ngang chỗ thắt sau khi đã thử trượt
TRU_DINH_DAU_UOC = 0.08     # đỉnh đầu là ước lượng vì mặt nạ chủ thể im lặng
LECH_DUONG_BA_CHO_PHEP = 0.04

#: Vị trí ước lượng của ĐƯỜNG MẮT trong hộp bao chủ thể khi KHÔNG dò được mặt nào. Đo trên bộ
#: demo (hộp bao BiRefNet của ảnh bán thân): mắt rơi vào 0,10..0,16 chiều cao hộp. Lấy 0,12.
#: Con số này là chỗ yếu nhất của module — nó giả định chủ thể là một người đứng thẳng — nên
#: nhánh này không bao giờ được quá `DIEM_CHI_CHU_THE`.
MOC_MAT_THAY_THE = 0.12

#: Tỉ lệ khung được đặt tên. Giá trị là BỀ NGANG / BỀ DỌC tính bằng pixel — cùng quy ước với
#: `CropParams.aspect` và với `parseAspect` phía app. Chuỗi lạ vẫn đọc được qua `"W:H"`.
TI_LE_DAT_TEN: dict[str, float] = {
    "1:1": 1.0,
    "4:5": 4 / 5, "5:4": 5 / 4,
    "3:4": 3 / 4, "4:3": 4 / 3,
    "2:3": 2 / 3, "3:2": 3 / 2,
    "9:16": 9 / 16, "16:9": 16 / 9,
}

#: Bề ngang/bề dọc chấp nhận được. Ngoài dải này là dữ liệu rác (chuỗi "1:0", "1e9:1") và phải
#: bị từ chối ở cửa chứ không được đi tiếp thành một khung 0 pixel ở cuối đường.
TI_LE_MIN = 0.05
TI_LE_MAX = 20.0


def phan_tich_ti_le(aspect: str | float | None) -> float | None:
    """
    Chuỗi tỉ lệ → bề ngang/bề dọc. `None` = TỰ DO (giữ tỉ lệ khung của chính ảnh).

    Nhận cả số (app có thể gửi 1.777…) lẫn chuỗi `"16:9"`. Rác trả `None` chứ không ném: một
    preset viết tay có `aspect: "16/9"` phải cho ra khung tự do, không phải một lỗi 500.
    """
    if aspect is None:
        return None
    if isinstance(aspect, (int, float)):
        r = float(aspect)
        return r if TI_LE_MIN <= r <= TI_LE_MAX else None
    s = str(aspect).strip()
    if not s:
        return None
    if s in TI_LE_DAT_TEN:
        return TI_LE_DAT_TEN[s]
    if ":" in s:
        a, _, b = s.partition(":")
        try:
            w, h = float(a), float(b)
        except ValueError:
            return None
        if h <= 0 or w <= 0:
            return None
        r = w / h
        return r if TI_LE_MIN <= r <= TI_LE_MAX else None
    return None


# =================================================================================================
# KẾT QUẢ
# =================================================================================================

@dataclass(frozen=True)
class KhungCat:
    """
    Một khung cắt đề xuất, kèm LÝ DO.

    Hai hệ toạ độ đi cùng nhau có chủ ý:
      · `rect` (0..1) là thứ ghi thẳng vào `CropParams.rect` — bất biến theo khổ, đúng hợp đồng
        "hộp cắt đo bằng tỉ lệ" của `params.py`.
      · `box` (pixel) là thứ bộ kiểm đo được và con người đọc được. Nó thuộc về KHUNG ĐÃ XOAY/LẬT
        (`frame_w`/`frame_h`), không phải ảnh gốc — cùng khung mà `rect` sống trong đó.
    """

    #: (x, y, w, h) chuẩn hoá 0..1 của khung đã xoay/lật — ghi thẳng vào `crop.rect`.
    rect: tuple[float, float, float, float]
    #: (x, y, w, h) pixel nguyên trong khung đã xoay/lật.
    box: tuple[int, int, int, int]
    frame_w: int
    frame_h: int
    #: 0..1. Xem `_diem_tin_cay` — không phải xác suất, là "mức chắc chắn có thể bảo vệ được".
    confidence: float
    #: `"faces"` | `"subject"` | `"center"` — quy tắc nào đã cầm lái.
    basis: str
    n_faces: int
    #: Vị trí ĐẠT ĐƯỢC của đường mắt trong khung, 0..1 tính từ mép trên. `None` khi không có
    #: chủ thể nào (nhánh khung giữa) — trả 0.333 ở đó là bịa một phép đo.
    eye_line: float | None
    aspect: str
    reason_vi: str
    reason_en: str

    def to_json(self) -> dict[str, Any]:
        x, y, w, h = self.box
        return {
            "rect": [round(float(v), 6) for v in self.rect],
            "box": {"x": x, "y": y, "w": w, "h": h},
            "frame": {"w": self.frame_w, "h": self.frame_h},
            "confidence": round(float(self.confidence), 3),
            "basis": self.basis,
            "faces": self.n_faces,
            "eyeLine": None if self.eye_line is None else round(float(self.eye_line), 4),
            "aspect": self.aspect,
            "reason_vi": self.reason_vi,
            "reason_en": self.reason_en,
        }


# =================================================================================================
# ĐO CHỦ THỂ
# =================================================================================================

@dataclass(frozen=True)
class _MocDo:
    """Mọi con số đo được từ ảnh, tính bằng PIXEL của khung làm việc."""

    y_mat: float            # đường mắt (hoặc mốc thay thế)
    y_dinh_dau: float       # đỉnh đầu, kể cả tóc
    y_cam: float            # điểm thấp nhất của viền mặt
    x_trai: float           # hộp bao NHÓM mặt (hoặc chủ thể) theo trục ngang
    x_phai: float
    ipd: float              # đơn vị đo
    n_mat: int
    dinh_dau_uoc_luong: bool   # đỉnh đầu là ước lượng chứ không đọc từ mặt nạ chủ thể
    x_nhin: float           # dịch ngang cho "chỗ nhìn"; 0 khi không áp dụng


def _hop_bao_chu_the(alpha: np.ndarray | None) -> tuple[int, int, int, int] | None:
    """Hộp bao (x0, y0, x1, y1) của phần mặt nạ vượt ngưỡng. `None` = không có gì."""
    if alpha is None or alpha.size == 0:
        return None
    m = alpha >= NGUONG_CHU_THE
    if not m.any():
        return None
    ys = np.flatnonzero(m.any(axis=1))
    xs = np.flatnonzero(m.any(axis=0))
    return int(xs[0]), int(ys[0]), int(xs[-1]) + 1, int(ys[-1]) + 1


def _dinh_dau_tu_mat_na(alpha: np.ndarray | None, x0: float, x1: float,
                        y_gioi_han: float) -> float | None:
    """
    ĐỈNH ĐẦU thật: hàng cao nhất của mặt nạ chủ thể TRONG dải ngang của nhóm mặt.

    Vì sao phải giới hạn dải ngang: mặt nạ chủ thể ôm cả người. Lấy hàng cao nhất của TOÀN mặt nạ
    thì một cánh tay giơ lên sẽ đóng vai đỉnh đầu, và khung bị đẩy lên trời. Giới hạn theo dải
    ngang của mặt là điều kiện rẻ nhất loại được ca đó.

    `y_gioi_han` (thường là đường mắt) chặn nhánh ngược lại: mặt nạ hỏng, phần "trên" tìm được
    lại nằm dưới mắt. Trả `None` để người gọi rơi về ước lượng theo IPD.
    """
    if alpha is None or alpha.size == 0:
        return None
    h, w = alpha.shape[:2]
    a = max(0, int(np.floor(x0)))
    b = min(w, int(np.ceil(x1)))
    if b <= a:
        return None
    dai = alpha[:, a:b] >= NGUONG_CHU_THE
    hang = np.flatnonzero(dai.any(axis=1))
    if hang.size == 0:
        return None
    y = float(hang[0])
    return y if y < y_gioi_han else None


def _moc_tu_mat(faces: list, alpha: np.ndarray | None) -> _MocDo:
    """Mốc đo khi CÓ mặt — nhánh chính, và là nhánh duy nhất đo thật đường mắt."""
    mats = [np.asarray((f.eye_l + f.eye_r) / 2.0, np.float64) for f in faces]
    y_mat = float(np.mean([p[1] for p in mats]))
    ipd = float(np.median([max(1e-6, float(f.ipd)) for f in faces]))

    ovals = np.concatenate([np.asarray(f.oval, np.float64) for f in faces], axis=0)
    x_trai, x_phai = float(ovals[:, 0].min()), float(ovals[:, 0].max())
    y_oval_tren = float(ovals[:, 1].min())
    y_cam = float(ovals[:, 1].max())

    # Đỉnh đầu ưu tiên ĐỌC từ mặt nạ chủ thể (có tóc); ước lượng theo IPD chỉ là lưới đỡ.
    dinh = _dinh_dau_tu_mat_na(alpha, x_trai, x_phai, y_mat)
    uoc = dinh is None
    if uoc:
        dinh = y_oval_tren - DINH_DAU_UOC_LUONG_IPD * ipd

    # Chỗ nhìn: chỉ MỘT mặt, và chỉ khi mặt thật sự quay. `yaw` dương = quay sang trái ảnh, nên
    # chỗ trống phải mở về phía trái ⇒ tâm khung dịch theo chiều ÂM của trục x.
    x_nhin = 0.0
    if len(faces) == 1:
        yaw_do = float(np.degrees(float(faces[0].yaw)))
        k = float(np.clip(yaw_do / YAW_DAY_DU_DO, -1.0, 1.0))
        x_nhin = -k * NOI_NHIN_IPD_MAX * ipd

    return _MocDo(y_mat=y_mat, y_dinh_dau=float(dinh), y_cam=y_cam,
                  x_trai=x_trai, x_phai=x_phai, ipd=ipd, n_mat=len(faces),
                  dinh_dau_uoc_luong=uoc, x_nhin=x_nhin)


def _moc_tu_chu_the(hop: tuple[int, int, int, int]) -> _MocDo:
    """
    Mốc đo khi KHÔNG có mặt nào — mọi con số suy từ hộp bao chủ thể.

    Đây là phần ước lượng nhất của module và nó phải tự khai điều đó: `ipd` giả lấy theo bề ngang
    hộp bao (một cái đầu người rộng khoảng 2 IPD, và bề ngang bán thân khoảng 4 IPD), `y_mat` đặt
    ở `MOC_MAT_THAY_THE` chiều cao hộp. Đúng cho một người đứng thẳng; sai cho một con mèo. Điểm
    tin cậy của nhánh này bị chặn trần ở `DIEM_CHI_CHU_THE` vì thế.
    """
    x0, y0, x1, y1 = hop
    bw, bh = float(x1 - x0), float(y1 - y0)
    ipd = max(1e-6, bw / 4.0)
    y_mat = y0 + MOC_MAT_THAY_THE * bh
    return _MocDo(y_mat=y_mat, y_dinh_dau=float(y0), y_cam=y_mat + 1.2 * ipd,
                  x_trai=float(x0), x_phai=float(x1), ipd=ipd, n_mat=0,
                  dinh_dau_uoc_luong=False, x_nhin=0.0)


# =================================================================================================
# GIẢI KHUNG
# =================================================================================================

def _chieu_cao_can(m: _MocDo, r_wh: float) -> float:
    """
    Chiều cao NHỎ NHẤT của khung còn thoả cả ba ràng buộc kích thước, tính ở f = 1/3.

    Ba bất đẳng thức, viết thẳng ra:

        đỉnh đầu   y_mắt − f·H ≤ y_đỉnh − chừa      ⇒ H ≥ (y_mắt − y_đỉnh + chừa) / f
        cằm        y_mắt + (1−f)·H ≥ y_cằm + chừa   ⇒ H ≥ (y_cằm − y_mắt + chừa) / (1−f)
        bề ngang   r·H ≥ bề_ngang_nhóm + 2·lề       ⇒ H ≥ (bề_ngang_nhóm + 2·lề) / r

    Lấy `max` vì cả ba phải cùng đúng. Tính ở f = 1/3 cố định chứ không ở f đạt được: f đạt được
    lại phụ thuộc H, và giải vòng tròn ấy để đổi lấy vài pixel là đắt hơn giá trị của nó — dải
    `DAI_MAT_MIN..MAX` phía sau đã hấp thụ phần sai lệch.
    """
    f = DUONG_MOT_PHAN_BA
    can_dinh = (m.y_mat - m.y_dinh_dau + _chua_dinh_dau() * m.ipd) / f
    can_cam = (m.y_cam - m.y_mat + _chua_cam() * m.ipd) / (1.0 - f)
    can_ngang = ((m.x_phai - m.x_trai) + 2.0 * LE_HONG_IPD * m.ipd) / max(r_wh, 1e-6)
    return float(max(1.0, can_dinh, can_cam, can_ngang))


def _chon_f(lo: float, hi: float, f_dinh_min: float, f_cam_max: float) -> float:
    """
    Chọn vị trí đường mắt trong khoảng khả thi `[lo, hi]`, THEO THỨ TỰ ƯU TIÊN ĐÃ KHAI.

    `[lo, hi]` là khoảng mà khung còn nằm trong ảnh (giao với dải thẩm mỹ). Trong khoảng đó còn
    hai mong muốn nữa, và chúng có thể chọi nhau:

        f ≥ f_dinh_min   khung phải bắt đầu TRÊN đỉnh đầu — mắt càng thấp trong khung thì mép
                         trên càng cao, nên giữ đỉnh đầu là một CẬN DƯỚI của f
        f ≤ f_cam_max    khung phải kết thúc DƯỚI cằm — cận trên của f

    Thứ tự nhượng bộ: CẰM trước, ĐỈNH ĐẦU sau. Cạnh dưới liếm vào cằm trông như một tai nạn;
    đỉnh đầu bị xén là một lối cắt mà nhiếp ảnh chân dung vẫn dùng có chủ ý (headshot cận). Khi
    cả hai không cùng thoả được, bỏ đỉnh đầu và giữ cằm.

    Trong mọi khoảng còn lại, lấy điểm GẦN 1/3 NHẤT — quy tắc gốc chỉ nhượng bộ đúng bằng phần
    mà biên ảnh ép phải nhượng, không hơn.
    """
    for a, b in ((max(lo, f_dinh_min), min(hi, f_cam_max)),   # cả hai
                 (lo, min(hi, f_cam_max)),                    # chỉ giữ cằm
                 (max(lo, f_dinh_min), hi),                   # chỉ giữ đỉnh đầu
                 (lo, hi)):                                   # chỉ còn ràng buộc biên
        if a <= b:
            return float(min(max(DUONG_MOT_PHAN_BA, a), b))
    return float(lo)


def _giai_doc(hf: float, wf: float, m: _MocDo, r_wh: float,
              h_can: float) -> tuple[float, float, float]:
    """
    Giải chiều DỌC: trả (y_trên, H, f_đạt_được).

    Hai ràng buộc CỨNG, không bao giờ được vi phạm:
        khung nằm trong ảnh   0 ≤ y_trên  và  y_trên + H ≤ hf
        khung không quá khổ   H ≤ hf  và  r·H ≤ wf

    Với một H đã chọn, ràng buộc thứ nhất khoá f vào khoảng
        f ∈ [ (y_mắt − (hf − H)) / H ,  y_mắt / H ]
    Giao khoảng ấy với dải thẩm mỹ `DAI_MAT_MIN..MAX` rồi đưa cho `_chon_f`. Giao RỖNG nghĩa là
    chiều cao đang chọn không đặt nổi mắt vào dải đẹp — cách chữa duy nhất là NỚI H lên trần
    (khung cao hơn thì mắt có nhiều chỗ hơn để rơi vào đúng chỗ), nên thử lại đúng một lượt với
    H = trần. Vẫn rỗng thì ảnh gốc không cho phép: lấy f khả thi gần 1/3 nhất và để
    `_diem_tin_cay` trừ điểm — trả một khung lòi khỏi biên thì tệ hơn nhiều.
    """
    tran = max(1.0, min(hf, wf / max(r_wh, 1e-6)))
    H = float(min(max(h_can, 1.0), tran))
    y_mat = m.y_mat

    f = DUONG_MOT_PHAN_BA
    for lan in (0, 1):
        # Cận từ hai quy tắc nội dung, viết theo H hiện tại (xem `_chon_f`).
        f_dinh = (y_mat - m.y_dinh_dau + _chua_dinh_dau() * m.ipd) / H
        f_cam = 1.0 - (m.y_cam - y_mat + _chua_cam() * m.ipd) / H
        lo = max(DAI_MAT_MIN, (y_mat - (hf - H)) / H)
        hi = min(DAI_MAT_MAX, y_mat / H)
        if lo <= hi:
            f = _chon_f(lo, hi, f_dinh, f_cam)
            break
        if lan == 0 and H < tran - 1e-6:
            H = tran
            continue
        f = _chon_f((y_mat - (hf - H)) / H, y_mat / H, f_dinh, f_cam)
        break

    y_tren = float(min(max(y_mat - f * H, 0.0), max(0.0, hf - H)))
    return y_tren, H, (y_mat - y_tren) / max(H, 1e-6)


def _giai_ngang(wf: float, W: float, m: _MocDo) -> tuple[float, bool]:
    """
    Giải chiều NGANG: trả (x_trái, nhóm_lọt_hết).

    Canh giữa theo TÂM NHÓM MẶT, cộng dịch "chỗ nhìn", rồi kẹp biên. Khung hẹp hơn cả nhóm thì
    bỏ luôn dịch chỗ nhìn và canh đúng giữa nhóm — mất chỗ trống trước mặt còn hơn mất một người.
    """
    tam = (m.x_trai + m.x_phai) / 2.0
    x = tam + m.x_nhin - W / 2.0
    x = min(max(x, 0.0), max(0.0, wf - W))
    lot = (x <= m.x_trai + 1e-6) and (x + W >= m.x_phai - 1e-6)
    if not lot:
        x = min(max(tam - W / 2.0, 0.0), max(0.0, wf - W))
        lot = (x <= m.x_trai + 1e-6) and (x + W >= m.x_phai - 1e-6)
    return x, lot


def _tranh_khop(alpha: np.ndarray | None, x: float, W: float, y_tren: float, H: float,
                hf: float, y_mat: float, ipd: float) -> tuple[float, bool]:
    """
    QUY TẮC 4 — cạnh dưới không cắt ngang chỗ THẮT của bóng chủ thể.

    Cổ tay, khuỷu và đầu gối không có toạ độ nào trong hai model đang có: BiRefNet trả một mặt nạ
    người, không phải một bộ xương. Nhưng chúng có một dấu hiệu HÌNH HỌC đọc được thẳng từ mặt nạ:
    bề ngang bóng người theo từng hàng có một CỰC TIỂU ĐỊA PHƯƠNG ngay tại khớp — cẳng tay hẹp
    hơn bắp tay, cổ tay hẹp hơn cẳng tay. Cắt đúng ở đó cho ra cảm giác cụt chi; cắt ở chỗ phình
    (giữa một đốt) thì mắt đọc ra là "khung dừng ở đây", không phải "tay bị mất".

    Nên: đo bề ngang bóng theo hàng TRONG dải ngang của khung, nếu hàng ở cạnh dưới hẹp hơn
    `KHOP_HEP` lần bề ngang lớn nhất trong dải quét thì TRƯỢT cả khung (giữ nguyên H) tới hàng
    rộng nhất. Trượt cả khung chứ không kéo dài khung: kéo dài là đổi tỉ lệ, thứ người dùng đã
    chọn.

    Trả (y_trên_mới, còn_cắt_ngang_khớp). Mọi ca không đủ dữ kiện — không có mặt nạ, cạnh dưới đã
    ở đáy ảnh, chủ thể kết thúc trước cạnh dưới — đều trả nguyên trạng và `False`: không có khớp
    nào bị cắt thì không có gì phải chữa.
    """
    if alpha is None or alpha.size == 0 or ipd <= 0:
        return y_tren, False
    ah, aw = alpha.shape[:2]
    a = max(0, int(np.floor(x)))
    b = min(aw, int(np.ceil(x + W)))
    if b <= a:
        return y_tren, False

    be_ngang = (alpha[:, a:b] >= NGUONG_CHU_THE).sum(axis=1).astype(np.float64)
    y_duoi = y_tren + H
    hang_duoi = int(round(min(max(y_duoi, 0.0), ah - 1.0)))
    if be_ngang[hang_duoi] <= 0.0:
        return y_tren, False          # cạnh dưới đã nằm dưới chân chủ thể — không cắt vào gì

    quet = max(1, int(round(KHOP_QUET_IPD * ipd)))
    lo = max(0, hang_duoi - quet)
    hi = min(ah, hang_duoi + quet + 1)
    dai = be_ngang[lo:hi]
    if dai.size == 0 or float(dai.max()) <= 0.0:
        return y_tren, False
    if be_ngang[hang_duoi] >= KHOP_HEP * float(dai.max()):
        return y_tren, False          # không phải chỗ thắt

    # Ứng viên: hàng rộng nhất trong dải, nhưng chỉ nhận nếu khung mới còn hợp lệ VÀ đường mắt
    # còn trong dải thẩm mỹ. Một cú trượt chữa được khớp mà phá bố cục là một cú trượt tồi.
    for hang in np.argsort(-dai) + lo:
        y_moi = float(hang) - H
        if y_moi < -1e-6 or y_moi + H > hf + 1e-6:
            continue
        y_moi = min(max(y_moi, 0.0), max(0.0, hf - H))
        f_moi = (y_mat - y_moi) / max(H, 1e-6)
        if DAI_MAT_MIN - 1e-6 <= f_moi <= DAI_MAT_MAX + 1e-6:
            return y_moi, False
    return y_tren, True


# =================================================================================================
# ĐIỂM TIN CẬY + LÝ DO
# =================================================================================================

def _diem_tin_cay(nen: float, tru: list[float]) -> float:
    """Điểm nền trừ dần theo từng khiếm khuyết, kẹp về 0,05..0,95.

    Không bao giờ trả 1.0: một con số tuyệt đối trên một phép đoán bố cục là nói dối. Không bao
    giờ trả 0: khung vẫn hợp lệ và vẫn dùng được, chỉ là đừng tin nó."""
    return float(min(0.95, max(0.05, nen - sum(tru))))


def _cau_ly_do(viet: list[tuple[str, str]]) -> tuple[str, str]:
    """Ghép các mệnh đề thành một câu VI và một câu EN. Dấu «·» vì UI hiện nó trên MỘT dòng."""
    return (" · ".join(v for v, _ in viet), " · ".join(e for _, e in viet))


# =================================================================================================
# CỬA CHÍNH
# =================================================================================================

def de_xuat(bgr: np.ndarray, aspect: str | float | None = "", *,
            faces: list | None = None, alpha: np.ndarray | None = None,
            dung_chu_the: bool = True) -> KhungCat:
    """
    Đề xuất khung cắt cho MỘT ảnh (đã ở khung đã xoay/lật — xem `de_xuat_file`).

    `faces` / `alpha` cho phép người gọi ĐƯA SẴN kết quả đã đo: `Session` của pipeline đã giữ cả
    hai, và chạy lại BiRefNet lần nữa cho một cú bấm nút là trả tiền hai lần cho cùng một câu
    trả lời. `None` = tự đo. `dung_chu_the=False` tắt hẳn BiRefNet (nhánh test nhanh, và nhánh
    máy chưa có model): module vẫn chạy, chỉ mất đỉnh đầu thật và quy tắc khớp.

    KHÔNG NÉM. Ảnh rỗng, model thiếu, mặt nạ hỏng — tất cả rơi về khung giữa hợp lệ. Một nút
    "Cắt tự động" ném ngoại lệ là một nút không ai dám bấm lần thứ hai.
    """
    if bgr is None or not hasattr(bgr, "shape") or bgr.ndim < 2 or bgr.size == 0:
        raise ValueError("ảnh rỗng")
    hf, wf = int(bgr.shape[0]), int(bgr.shape[1])
    nhan_ti_le = "" if aspect is None else str(aspect)
    r = phan_tich_ti_le(aspect)
    r_wh = float(r) if r is not None else (wf / max(hf, 1))

    # ── ĐO ─────────────────────────────────────────────────────────────────────────────────
    # Ảnh làm việc: dò mặt ở khổ vừa phải (xem `CANH_LAM_VIEC`), rồi quy mọi con số về khung
    # THẬT bằng một phép nhân. Mặt nạ chủ thể cũng được kéo về đúng khổ ảnh làm việc để hai
    # nguồn đo cùng một hệ toạ độ — trộn hai hệ là loại lỗi im lặng đắt nhất của module này.
    k = min(1.0, float(CANH_LAM_VIEC) / max(hf, wf))
    lam_viec = bgr if k >= 1.0 else cv2.resize(
        bgr, (max(1, round(wf * k)), max(1, round(hf * k))), interpolation=cv2.INTER_AREA)
    lv = core.to_float(lam_viec)
    hv, wv = lv.shape[:2]

    if faces is None:
        try:
            faces = landmarks.detect(lv, max_faces=SO_MAT_TOI_DA)
        except Exception:                                  # noqa: BLE001 — model lỗi ≠ nút hỏng
            faces = []
    faces = list(faces or [])

    a = alpha
    if a is None and dung_chu_the:
        try:
            tho = subject.detect(lv)
        except Exception:                                  # noqa: BLE001
            tho = None
        if tho is not None:
            a = cv2.resize(tho.astype(np.float32), (wv, hv), interpolation=cv2.INTER_LINEAR)
    elif a is not None and a.shape[:2] != (hv, wv):
        a = cv2.resize(np.asarray(a, np.float32), (wv, hv), interpolation=cv2.INTER_LINEAR)

    # ── KHÔNG THẤY GÌ → khung giữa, và nói thẳng ra ────────────────────────────────────────
    hop_ct = _hop_bao_chu_the(a)
    if not faces and hop_ct is None:
        return _khung_giua(wf, hf, r_wh, nhan_ti_le)

    m = _moc_tu_mat(faces, a) if faces else _moc_tu_chu_the(hop_ct)  # type: ignore[arg-type]

    # ── GIẢI ───────────────────────────────────────────────────────────────────────────────
    h_can = _chieu_cao_can(m, r_wh)
    y_tren, H, f = _giai_doc(float(hv), float(wv), m, r_wh, h_can)
    W = r_wh * H
    x_trai, nhom_lot = _giai_ngang(float(wv), W, m)
    y_tren, con_cat_khop = _tranh_khop(a, x_trai, W, y_tren, H, float(hv), m.y_mat, m.ipd)
    f = (m.y_mat - y_tren) / max(H, 1e-6)

    # ── VỀ KHUNG THẬT + LÀM TRÒN PIXEL ────────────────────────────────────────────────────
    # Làm tròn ở khổ THẬT chứ không ở khổ làm việc: sai số tỉ lệ phải ≤ 1 px trên khung mà người
    # dùng nhận, và một hộp đã tròn ở 1024px rồi nhân lên 8192px thì sai số nhân theo.
    s = 1.0 / max(k, 1e-9)
    box = _lam_tron_hop(x_trai * s, y_tren * s, W * s, H * s, wf, hf, r_wh)
    bx, by, bw, bh = box

    # ── LÝ DO + ĐIỂM ──────────────────────────────────────────────────────────────────────
    mat_dinh_dau = y_tren > m.y_dinh_dau + 1e-6
    mat_cam = (y_tren + H) < m.y_cam - 1e-6
    tru: list[float] = []
    viet: list[tuple[str, str]] = []

    if faces:
        if m.n_mat == 1:
            viet.append(("1 khuôn mặt", "1 face"))
        else:
            viet.append((f"{m.n_mat} khuôn mặt — khung ôm trọn nhóm",
                         f"{m.n_mat} faces — frame holds the whole group"))
        viet.append((f"mắt trên đường {f * 100:.0f}% (đích 33%)",
                     f"eyes on the {f * 100:.0f}% line (target 33%)"))
        nen = DIEM_CO_MAT
        if m.dinh_dau_uoc_luong:
            tru.append(TRU_DINH_DAU_UOC)
            viet.append(("đỉnh đầu ước lượng theo IPD (không có mặt nạ chủ thể)",
                         "crown estimated from IPD (no subject mask)"))
    else:
        viet.append(("không thấy khuôn mặt — bám mặt nạ chủ thể",
                     "no face found — framed on the subject mask"))
        nen = DIEM_CHI_CHU_THE

    if mat_dinh_dau:
        tru.append(TRU_MAT_DINH_DAU)
        viet.append(("ảnh gốc không đủ chỗ phía trên: đỉnh đầu bị cắt",
                     "source has no room above: the crown is cut"))
    else:
        viet.append(("giữ trọn đỉnh đầu", "crown kept"))
    if mat_cam:
        tru.append(TRU_MAT_CAM)
        viet.append(("tỉ lệ đích ép cạnh dưới lên trên cằm",
                     "the target ratio forces the bottom above the chin"))
    if not nhom_lot:
        tru.append(TRU_HUT_NHOM)
        viet.append(("khung hẹp hơn nhóm mặt — đã canh giữa nhóm",
                     "frame narrower than the face group — centred on it"))
    if abs(f - DUONG_MOT_PHAN_BA) > LECH_DUONG_BA_CHO_PHEP:
        tru.append(TRU_LECH_DUONG_BA)
    if con_cat_khop:
        tru.append(TRU_KHOP)
        viet.append(("cạnh dưới vẫn rơi vào chỗ thắt của bóng người",
                     "the bottom edge still lands on a narrowing of the silhouette"))
    elif a is not None:
        viet.append(("cạnh dưới tránh chỗ thắt (cổ tay/khuỷu/gối)",
                     "bottom edge clear of wrist/elbow/knee"))
    if abs(m.x_nhin) > 1e-6:
        viet.append(("chừa chỗ nhìn theo hướng mặt", "look room added on the gaze side"))

    vi, en = _cau_ly_do(viet)
    return KhungCat(
        rect=(bx / wf, by / hf, bw / wf, bh / hf),
        box=(bx, by, bw, bh), frame_w=wf, frame_h=hf,
        confidence=_diem_tin_cay(nen, tru),
        basis="faces" if faces else "subject",
        n_faces=m.n_mat, eye_line=float(f), aspect=nhan_ti_le,
        reason_vi=vi, reason_en=en,
    )


def _khung_giua(wf: int, hf: int, r_wh: float, nhan: str) -> KhungCat:
    """Khung LỚN NHẤT đúng tỉ lệ, canh giữa. Nhánh thành thật: không thấy gì thì nói không thấy."""
    H = min(float(hf), wf / max(r_wh, 1e-6))
    box = _lam_tron_hop((wf - r_wh * H) / 2.0, (hf - H) / 2.0, r_wh * H, H, wf, hf, r_wh)
    bx, by, bw, bh = box
    return KhungCat(
        rect=(bx / wf, by / hf, bw / wf, bh / hf),
        box=box, frame_w=wf, frame_h=hf,
        confidence=DIEM_KHONG_THAY_GI, basis="center", n_faces=0, eye_line=None,
        aspect=nhan,
        reason_vi="Không thấy chủ thể — khung giữa, đúng tỉ lệ đích. Hãy tự kéo hộp cắt.",
        reason_en="No subject found — centred frame at the target ratio. Drag the box yourself.",
    )


def _lam_tron_hop(x: float, y: float, w: float, h: float, wf: int, hf: int,
                  r_wh: float) -> tuple[int, int, int, int]:
    """
    Về pixel NGUYÊN, giữ đúng tỉ lệ (sai số ≤ 1 px) và KHÔNG BAO GIỜ ra ngoài biên.

    Thứ tự có ý nghĩa: chốt chiều cao trước, suy bề ngang từ nó, rồi mới kẹp vị trí. Làm tròn hai
    cạnh độc lập thì `w/h` trôi khỏi tỉ lệ đích và người dùng thấy một hộp "4:5" không phải 4:5.
    Bề ngang vượt khung thì co CHIỀU CAO lại rồi tính lại bề ngang — vẫn giữ tỉ lệ, thay vì cắt
    cụt bề ngang và phá nó.
    """
    bh = int(max(1, min(hf, round(h))))
    bw = int(max(1, round(r_wh * bh)))
    if bw > wf:
        bh = int(max(1, min(hf, int(wf / max(r_wh, 1e-6)))))
        bw = int(max(1, min(wf, round(r_wh * bh))))
    bx = int(min(max(round(x), 0), max(0, wf - bw)))
    by = int(min(max(round(y), 0), max(0, hf - bh)))
    return bx, by, bw, bh


# =================================================================================================
# ĐƯỜNG VÀO TỪ FILE — thứ mà route HTTP gọi
# =================================================================================================

def de_xuat_file(path: str, aspect: str | float | None = "", *,
                 crop: dict[str, Any] | None = None,
                 dung_chu_the: bool = True) -> dict[str, Any]:
    """
    Đọc ảnh từ đĩa, đưa về ĐÚNG khung mà `crop.rect` sống trong đó, rồi đề xuất.

    VÌ SAO PHẢI CHẠY `geometry.apply` TRƯỚC. `CropParams.rect` là "0..1 của ảnh SAU khi đã xoay và
    lật" (nguyên văn `params.py`), và chuỗi hình học còn có cả sửa phối cảnh lẫn xoay tự do —
    mỗi bước đổi khổ khung. Đề xuất trên ảnh GỐC rồi ghi vào `rect` là ghi một hộp thuộc hệ toạ
    độ khác: một nấc xoay 90° thôi đã đủ để hộp nằm ngang thành nằm dọc. Dựng lại đúng khung ấy
    bằng chính hàm mà đường render dùng là cách duy nhất không có bảng hình học thứ hai để lệch.

    `rect` của params dựng ở đây bị ép về full khung có chủ ý: ta đang ĐỀ XUẤT một hộp cắt mới,
    nên phải nhìn toàn bộ khung chứ không nhìn qua hộp cũ. `subject_locate` cũng tắt vì nó chỉ
    dời `rect` — việc mà module này đang làm thay.

    Ném `FileNotFoundError` khi không đọc được ảnh; mọi lỗi khác của model đã bị `de_xuat` nuốt.
    """
    from . import geometry

    src = core.imread(path)
    if src is None:
        raise FileNotFoundError(f"không đọc được ảnh: {path}")
    bgr = core.to_float(src)

    c = dict(crop or {})
    p = CropParams(
        rect=[0.0, 0.0, 1.0, 1.0],
        angle=float(c.get("angle") or 0.0),
        quarter_turns=int(c.get("quarter_turns") or 0),
        flip_h=bool(c.get("flip_h")),
        flip_v=bool(c.get("flip_v")),
        perspective_v=float(c.get("perspective_v") or 0.0),
        perspective_h=float(c.get("perspective_h") or 0.0),
        eye_alignment=bool(c.get("eye_alignment")),
        subject_locate=False,
    )
    khung = geometry.apply(bgr, p)
    return de_xuat(khung, aspect, dung_chu_the=dung_chu_the).to_json()
