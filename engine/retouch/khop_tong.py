"""
KHỚP TÔNG THEO ẢNH MẪU — CDF → điểm đường cong RGB sửa được (HM-RT-18, 24/09/2026).

==========================================================================================
LUẬT CỦA MỌI NÚT TỰ ĐỘNG: CHỈ GHI VÀO ĐIỂM
==========================================================================================
Cùng luật với `auto.py` và `tu_can_levels.py`: máy ĐO hai ảnh rồi trả về ĐIỂM cho đường RGB sẵn có
(`params.CurveParams.rgb`) + chế độ áp (`CurveParams.mode`, HM-RT-04). App ghi hai trường ấy trong MỘT bước
undo; người dùng thấy điểm trên CurveEditor và kéo lại được. Không trường mới, không bước pipeline mới,
không recipe mới — ảnh xuất là ảnh của đường cong.

==========================================================================================
KHỚP CÁI GÌ VỚI CÁI GÌ
==========================================================================================
  ẢNH MẪU  (đã chỉnh chuẩn): độ sáng Rec.709 ở ĐẦU RA chuỗi tông của chính nó — Levels + Curves (cả đường tham
           số, đường kênh, chế độ áp). Mọi thứ đứng trước (phơi sáng, WB, Camera Raw) đã nằm trong đó.
  ẢNH ĐÍCH : độ sáng ở ĐẦU VÀO đường RGB — sau Levels của chính nó (Levels giữ nguyên, chỉ đường RGB đổi).
Đường RGB mới biến phân bố độ sáng (CDF có trọng số mặt nạ chủ thể) của ảnh đích thành của ảnh mẫu:
m(x) = Q_mẫu(F_đích(x)). Đường tham số + ba đường kênh của ảnh đích GIỮ NGUYÊN — vòng hiệu chỉnh bên dưới
đo cả chúng.

Học RawTherapee (GPL-3) `rtengine/histmatching.cc` — viết lại, không chép: RT khớp ảnh RAW với JPEG nhúng của
CHÍNH file (`getAutoMatchedToneCurve`), rồi rút điểm thưa từ bảng ánh xạ (`mappingToCurve`: nhịp đều, bỏ điểm
làm lõm nửa trên chữ S, < 4 điểm ⇒ đường thẳng) cho spline Catmull-Rom/DCT CỦA RT. SKY khác ở ba chỗ, có lý do:
  1. Khớp CHÉO hai ảnh do người chọn + mặt nạ chủ thể mềm (phông khác nhau giữa hai ảnh không được định tông).
  2. Rút điểm bằng CHÍNH spline Fritsch–Carlson của SKY (`tonecurve.prepare/evaluate`): cùng bộ điểm, hai spline
     ra hai đường khác nhau — điểm RT đặt cho spline RT. Thêm điểm tham lam ở chỗ sai số (có trọng số mật độ
     pixel) lớn nhất cho tới khi dưới `SAI_SO_DUNG` hoặc đủ `SO_DIEM_TOI_DA` (đường cong THƯA, tay sửa được).
     Không cần luật «bỏ điểm lõm»: CDF có trọng số đã trơn, và spline SKY giữ đơn điệu.
  3. VÒNG HIỆU CHỈNH: chế độ Film-like không cho Y' = f(Y) đúng (nó áp đường cho kênh lớn/nhỏ nhất), còn đường
     tham số + đường kênh của ảnh đích đứng sau đường RGB. Nên dựng đường, CHẠY THẬT chuỗi tông
     (`tonecurve.build_tone` — cùng hàm xem thử/xuất dùng), đo CDF đầu ra, sửa ánh xạ c∘g rồi rút điểm lại —
     tối đa `VONG_HIEU_CHINH` vòng, giữ vòng có sai số nhỏ nhất.

MẶT NẠ CHỦ THỂ: một nguồn với Levels tự động — `tu_can_levels.mat_na_chu_the` (matte BiRefNet nếu đã có,
segmenter của phiên, segmenter tại chỗ; không bao giờ kích model lạnh) + `tu_can_levels.trong_so` với sàn
`SAN_NEN` = 0 (chỉ chủ thể — lý do ở hằng). Hai đầu đường cong NEO vào mức đen/trắng mà chuỗi tông của ảnh mẫu
cho ra (`dau_mut_mau`) — phông ngoài dải chủ thể không bị kéo theo áo của ảnh mẫu.

CHẾ ĐỘ GHI: ảnh đích đang «Chuẩn» ⇒ ghi «Kiểu phim» (khớp độ sáng mà không kéo da ngả cam — số đo HM-RT-04);
người dùng đã chọn Kiểu phim / Độ sáng ⇒ giữ lựa chọn của họ (vòng hiệu chỉnh đo theo đúng chế độ ấy).

==========================================================================================
LƯỢT C (25/09): CHẶN DỐC + ĐỘ TIN — MỘT CÚ BẤM KHÔNG ĐƯỢC TẠO DẢI HAY TƯƠNG PHẢN QUÁ ĐÀ
==========================================================================================
Bàn đo 24/09: giữa hai ảnh KHÁC nhau p90 ΔL* xấu đi 10,2 → 14,0 và đường sinh ra dốc tới 15,6× (nguồn 8 bit ⇒ bậc
15 mã trên phông trơn). Khớp CDF chỉ đúng khi hai ảnh cùng TỈ LỆ nội dung; áo đen ↔ áo trắng thì nó chuyển nội dung.
  1. `deu_hoa`: thay ánh xạ thô bằng đường HỢP LÝ gần nó nhất — bình phương tối thiểu có chặn dốc 1/3…3, trọng số
     theo mật độ pixel (`MAT_DO_KHOP`), neo hai đầu, làm trơn nhẹ. `duong_co_chan` đo lại spline thưa và siết chặn
     nếu spline vượt (`DUNG_SAI_DOC`).
  2. `du` = phần phân bố KHÔNG đường hợp lý nào tạo ra được (RMS, thang 0..255) ⇒ `do_tin`: đủ tin thì ghi; tin một
     phần thì TRỘN về đường RGB đang có («khớp nhẹ tay», `giam`); không tin ⇒ `KhacNoiDung` (route `ok:false`).
  Giới hạn còn lại (ghi thật, không đoán): histogram không phân biệt được «áo sáng hơn» với «ảnh sáng hơn» khi phân bố
  vẫn hợp lý — cặp khác người nhưng cùng kiểu áo vẫn được khớp như cùng buổi; cách dùng đúng vẫn là ảnh mẫu CÙNG buổi.
"""
from __future__ import annotations

import dataclasses
import time
from pathlib import Path

import cv2
import numpy as np

#: Số bin histogram (thang 8 bit — cùng thang của thanh Levels / trục CurveEditor).
N_BIN = 256
#: Khổ làm việc (cạnh dài) để đo phân bố — histogram không cần nét; vòng hiệu chỉnh chạy chuỗi tông trên khổ này.
KHO_DO = 640
#: Tối đa điểm trên đường RGB (kể cả hai đầu) — «đường cong thưa»: tay sửa được, không phải bảng tra trá hình.
SO_DIEM_TOI_DA = 8
#: Dừng thêm điểm khi sai số lớn nhất (có trọng số mật độ) dưới mức này — 1 mức 8 bit.
SAI_SO_DUNG = 1.0 / 255.0
#: Hai điểm không gần nhau hơn khoảng này trên trục hoành (điểm chồng nhau = tay không kéo được).
KHOANG_DIEM = 0.05
#: Ánh xạ cách đường chéo không quá mức này (có trọng số) ⇒ trả đường THẲNG (ảnh đã khớp — đối chứng tự khớp).
NGUONG_THANG = 1.5 / 255.0
#: Bin có mật độ ≥ phần này của mật độ đều thì sai số tính đủ; thưa hơn thì giảm theo tỉ lệ (vùng không có pixel
#: không được kéo điểm về phía nó).
MAT_DO_DU = 0.25
#: TRỌNG SỐ CỦA PHÉP KHỚP CÓ CHẶN (lượt C, 25/09): tỉ lệ với mật độ pixel tới `MAT_DO_KHOP` × mật độ đều (khác
#: `MAT_DO_DU` của phép rút điểm, bão hoà sớm ở 0,25×). Chỗ đông pixel (da, áo chính) quyết định đường; đuôi thưa (tóc,
#: bóng) do chặn dốc + làm trơn lo — đuôi thưa là chỗ tỉ lệ nội dung giữa hai khung hình lệch nhau nhiều nhất. Quét
#: 0,25 / 1 / 2 / 4 / 8 trên bàn đo 25/09 (528 cặp ảnh): 4 cho trung vị và p90
#: ΔL* thấp nhất ở cả bộ cùng buổi lẫn bộ cố ý lệch.
MAT_DO_KHOP = 4.0
#: Số vòng hiệu chỉnh tối đa (vòng 0 = ánh xạ thô).
VONG_HIEU_CHINH = 3
#: Sàn trọng số NỀN trong CDF (0 = chỉ chủ thể, 1 = cả ảnh). KHÁC Levels tự động (0,25): ở đó phông góp điểm trắng
#: của CHÍNH ảnh ấy; ở đây phông của ảnh mẫu và ảnh đích là HAI phông khác nhau — mọi phần trọng số của phông là
#: một phần phân vị bị định bởi thứ không liên quan (gate D: phông đen mẫu / phông trắng đích, sàn 0,10 kéo chủ thể
#: 0,42 về 0,28 thay vì 0,62). Ngoài dải chủ thể đường cong đi theo hai đầu neo (`rut_diem`). Số đo: ghi chú làn.
SAN_NEN = 0.0
#: PHÂN BỐ SUY BIẾN (W04, 24/09): độ rộng phân vị 2–98 % (có trọng số) dưới mức này ⇒ TỪ CHỐI, không ghi điểm. Đo
#: 24/09: ảnh mẫu một màu cho đường ép mọi trung tông về MỘT mức (0,16→0,398 … 0,93→0,402 — ảnh đích thành mảng
#: xám); đích một màu thì ánh xạ chỉ là một điểm đơn lẻ, kéo giãn nhiễu. 8/255 ≈ 3 % — ảnh chụp thật có chủ thể
#: rộng hơn nhiều; chỉ ảnh trơn/trống/đen kịt rơi dưới ngưỡng.
DAI_TOI_THIEU = 8.0 / 255.0
#: ĐỘ DỐC CHẶN của đường RGB sinh ra (lượt C, 25/09): 1/3 ≤ y' ≤ 3 trên CẢ dải 0..1. Đo 24/09 (bàn đo HM-RT-18): khớp
#: CDF thô giữa hai ảnh KHÁC nội dung (áo đen ↔ áo trắng) đòi dốc 15,6× — nguồn JPEG 8 bit thành bậc 15 mã trên dải
#: chuyển trơn (banding), còn chỗ dốc ~0 ép trung tông thành một mảng. Đường tay hợp lý (S mạnh, Levels kéo giãn,
#: lệch ±1 EV) nằm trong khoảng này. Quét 2,5 / 3 / 4 (25/09): 4 để lại p90 13,3 ở bộ khác ảnh (tệ hơn dán y chang
#: 10,2), 2,5 từ chối 14/144 ca cùng buổi (3: 5/144) và trung vị cùng buổi xấu đi 3,9 → 4,5.
DOC_TOI_DA = 3.0
DOC_TOI_THIEU = 1.0 / DOC_TOI_DA
#: Lưới thô của phép khớp có chặn dốc (33 nút, 8 bin một đoạn) — đường cuối còn ≤ `SO_DIEM_TOI_DA` điểm nên lưới mịn hơn
#: không đổi gì; 33 biến ⇒ giải < 1 ms.
LUOI_DH = 33
#: Trọng số hai đầu neo trong phép khớp có chặn (so với trọng số 0..1 của từng bin): đủ lớn để neo gần như cứng.
NEO_DH = 100.0
#: Trọng số làm trơn (sai phân bậc hai của độ dốc trên lưới thô): vùng KHÔNG có pixel chủ thể có nghiệm duy nhất (đường
#: thẳng từ đầu neo tới dải chủ thể), và đuôi thưa không bẻ được đường theo nội dung lệch. Quét 0,001 / 0,01 / 0,03 /
#: 0,1 (25/09): 0,03 hạ đuôi lỗi (p90 ΔL* từng pixel) cùng buổi 9,5 → 8,8 mà trung vị còn ~4,3; 0,1 đẩy trung vị cùng
#: buổi lên 4,4–4,9 và từ chối 14 thay vì 9/144 ca cùng buổi.
TRON_DH = 0.03
#: Sàn trọng số khi rút điểm từ đường ĐÃ điều hoà: ngoài dải chủ thể spline vẫn phải bám đường có chặn dốc (không
#: tự do vọt giữa đầu neo và điểm chủ thể gần nhất).
SAN_RUT = 0.1
#: Dung sai độ dốc của SPLINE THƯA cuối cùng so với chặn (spline Hermite qua ≤ 8 điểm có thể dốc hơn dây cung tới
#: 1,5×): vượt quá thì siết chặn của phép khớp rồi rút điểm lại (`duong_co_chan`).
DUNG_SAI_DOC = 0.05
#: ĐỘ TIN (lượt C, 25/09) từ `du` của `deu_hoa` — phần phân bố KHÔNG đường tông hợp lý nào tạo ra được (RMS có trọng
#: số, thang 0..255): du ≤ `DU_TIN` ⇒ tin đủ; giữa hai ngưỡng ⇒ trộn tuyến tính về đường RGB HIỆN TẠI của ảnh đích (độ
#: tin 1 → 0, «khớp nhẹ tay»); du ≥ `DU_BO` ⇒ TỪ CHỐI (`KhacNoiDung`, route `ok: false`, không ghi gì). Số đo 25/09
#: (bàn đo 528 ca, `test_khop_tong.py` ghim các ngưỡng): cặp cùng buổi du trung vị 3,6–3,9 (p75
#: 5,2–5,4), từ chối 1/120 và 9/144; cặp cố ý lệch (áo đen ↔ áo trắng, cận mặt ↔ nửa người) trung vị 14,0, từ chối
#: 87/144 — ca lệch còn được khớp không ca nào tệ hơn dán công thức quá 3 ΔL*.
DU_TIN = 4.0
DU_BO = 10.0
#: Cờ `giam` (app hiện lời nhắn «khớp nhẹ tay») chỉ bật khi độ tin dưới mức này — trộn nhẹ hơn thì đường gần như là
#: đường khớp đủ, câu nhắc thành tiếng ồn (đo 25/09: 40 % ca cùng buổi có độ tin < 1, 17 % < 0,75).
TIN_BAO_GIAM = 0.75
#: Lưới phân vị đo sai số khớp (bỏ 2 % mỗi đầu — đuôi cực trị không nói gì về tông).
_PHAN_VI = np.linspace(0.02, 0.98, 49)

_TAM = np.arange(N_BIN, dtype=np.float64) / (N_BIN - 1)              # tâm bin (bin k = giá trị làm tròn k/255)
_MEP = np.clip((np.arange(N_BIN + 1, dtype=np.float64) - 0.5) / (N_BIN - 1), 0.0, 1.0)   # mép bin
_TANG = np.arange(N_BIN + 1, dtype=np.float64) * 1e-12                # làm CDF tăng NGẶT (nghịch đảo được)


# =================================================================================================
# Phân bố độ sáng
# =================================================================================================

def do_sang(bgr: np.ndarray) -> np.ndarray:
    """Độ sáng Rec.709 trên giá trị gamma, 0..1 — hệ số từ `color._LUMA_BGR` (một nguồn với chế độ Độ sáng)."""
    from .color import _LUMA_BGR
    return np.clip(np.tensordot(np.asarray(bgr, dtype=np.float32), _LUMA_BGR, axes=([2], [0])), 0.0, 1.0)


def bieu_do(y: np.ndarray, w: np.ndarray | None = None) -> np.ndarray:
    """Histogram 256 bin (float64) của một kênh 0..1; `w` = trọng số từng pixel hoặc None (đếm đều)."""
    idx = cv2.convertScaleAbs(np.asarray(y, dtype=np.float32), alpha=255.0).ravel()
    ww = None if w is None else np.asarray(w, dtype=np.float64).ravel()
    return np.bincount(idx, weights=ww, minlength=N_BIN)[:N_BIN].astype(np.float64)


class PhanBoSuyBien(ValueError):
    """Một trong hai phân bố quá hẹp (hoặc rỗng) để khớp — `ben` = "mau" | "dich". Route trả `ok: false`."""

    def __init__(self, ben: str):
        super().__init__(f"phân bố {ben} suy biến")
        self.ben = ben


class KhacNoiDung(ValueError):
    """Hai ảnh khác nội dung tới mức không đường tông hợp lý nào đưa được phân bố chủ thể của ảnh này về ảnh mẫu
    (`du` ≥ `DU_BO`) — khớp nữa là chuyển NỘI DUNG (áo, tóc, khung hình) chứ không phải tông. Route trả `ok: false`.
    Cũng ném khi độ tin thấp tới mức phép TRỘN về đường đang có (thẳng) xoá hết thay đổi (`du` < `DU_BO`): kết quả
    thật là «không đổi gì vì khác nội dung» — báo «đã khớp sẵn» (`thang`) là sai (duyệt làn c-tone 25/09)."""

    def __init__(self, du: float):
        super().__init__(f"hai ảnh khác nội dung (du {du:.1f})")
        self.du = du


def do_tin(du: float) -> float:
    """Độ tin 0..1 từ `du` (`DU_TIN` → 1, `DU_BO` → 0, tuyến tính giữa)."""
    return float(np.clip((DU_BO - du) / (DU_BO - DU_TIN), 0.0, 1.0))


def do_rong(h: np.ndarray) -> float:
    """Q(98 %) − Q(2 %) của histogram (0..1); rỗng ⇒ 0."""
    if float(h.sum()) <= 0.0:
        return 0.0
    q = phan_vi(h, np.array([0.02, 0.98]))
    return float(q[1] - q[0])


def _cdf(h: np.ndarray) -> np.ndarray:
    """CDF tuyến tính từng khúc ở 257 mép bin (pixel coi như rải đều trong bin), tăng ngặt."""
    tong = float(h.sum())
    if tong <= 0.0:
        raise ValueError("histogram rỗng")
    return np.concatenate([[0.0], np.cumsum(h) / tong]) + _TANG


def cdf_tai(h: np.ndarray, x: np.ndarray) -> np.ndarray:
    """F(x) — phần khối nằm dưới `x`."""
    return np.interp(x, _MEP, _cdf(h))


def phan_vi(h: np.ndarray, q: np.ndarray) -> np.ndarray:
    """Q(q) — nghịch đảo của `cdf_tai`."""
    return np.interp(q, _cdf(h), _MEP)


def anh_xa(h_dich: np.ndarray, h_mau: np.ndarray, x: np.ndarray = _TAM) -> np.ndarray:
    """m(x) = Q_mẫu(F_đích(x)) — đơn điệu không giảm (hợp của hai hàm đơn điệu)."""
    return phan_vi(h_mau, cdf_tai(h_dich, x))


def sai_so_khop(h_ra: np.ndarray, h_mau: np.ndarray) -> float:
    """Trung bình |Q_ra(q) − Q_mẫu(q)| trên lưới phân vị 2–98 %, thang 0..255 — «hai phân bố cách nhau bao xa»."""
    return float(np.mean(np.abs(phan_vi(h_ra, _PHAN_VI) - phan_vi(h_mau, _PHAN_VI))) * 255.0)


# =================================================================================================
# Rút điểm dưới spline SKY
# =================================================================================================

def _lien_quan(h: np.ndarray) -> np.ndarray:
    """Trọng số sai số từng bin: 1 khi mật độ ≥ `MAT_DO_DU` × mật độ đều, giảm tuyến tính về 0 khi thưa hơn."""
    d = h / max(float(h.sum()), 1e-12) * N_BIN
    return np.clip(d / MAT_DO_DU, 0.0, 1.0)


def _trong_so_khop(h: np.ndarray) -> np.ndarray:
    """Trọng số từng bin cho `deu_hoa`: mật độ / (`MAT_DO_KHOP` × mật độ đều), chặn ở 1."""
    d = h / max(float(h.sum()), 1e-12) * N_BIN
    return np.clip(d / MAT_DO_KHOP, 0.0, 1.0)


def _ma_tran_luoi() -> tuple[np.ndarray, np.ndarray]:
    """(nút lưới thô, ma trận biến → 256 tâm bin). Biến = [y(nút 0), bước 1, …, bước G−1]; y tại tâm bin = nội suy
    tuyến tính của tổng dồn — viết bằng cumsum ngược (không matmul: numpy 2.0 + Accelerate báo cờ FP giả)."""
    g = LUOI_DH
    xg = np.linspace(0.0, 1.0, g)
    p = np.zeros((N_BIN, g), dtype=np.float64)
    j = np.minimum((_TAM * (g - 1)).astype(int), g - 2)
    t = _TAM * (g - 1) - j
    p[np.arange(N_BIN), j] = 1.0 - t
    p[np.arange(N_BIN), j + 1] = t
    return xg, np.cumsum(p[:, ::-1], axis=1)[:, ::-1]


def deu_hoa(m: np.ndarray, r: np.ndarray, dau: tuple[float, float] = (0.0, 1.0),
            doc: tuple[float, float] | None = None) -> tuple[np.ndarray, float]:
    """
    ĐƯỜNG HỢP LÝ GẦN ÁNH XẠ THÔ NHẤT (lượt C, 25/09). Khớp CDF cho `m` dốc tuỳ ý: hai ảnh khác nội dung (áo đen ↔ áo
    trắng) ra dốc 15× ở một chỗ và ~0 ở chỗ khác. Ở đây tìm đường y trên lưới thô `LUOI_DH` nút:
        min  Σ r_k (y_k − m_k)²  +  NEO_DH·[(y(0) − dau0)² + (y(1) − dau1)²]  +  TRON_DH·Σ (Δ² y)²
        với  DOC_TOI_THIEU ≤ y' ≤ DOC_TOI_DA  trên mọi đoạn lưới (bình phương tối thiểu có chặn — `scipy` bvls).
    `r` = trọng số từng bin (`khop` truyền `_trong_so_khop` — tỉ lệ mật độ).
    Trả (y ở 256 tâm bin, `du` = độ lệch RMS có trọng số r giữa `m` và y, thang 0..255): `du` là phần phân bố mà
    KHÔNG đường tông hợp lý nào tạo ra được — lớn ⇒ hai ảnh khác nội dung, không phải lệch tông (`do_tin`).
    `doc` = (dốc nhỏ nhất, lớn nhất) — vắng ⇒ (`DOC_TOI_THIEU`, `DOC_TOI_DA`). Thuần: cùng đầu vào ⇒ cùng kết quả.
    """
    from scipy.optimize import lsq_linear
    g = LUOI_DH
    xg, pc = _ma_tran_luoi()
    m = np.clip(np.asarray(m, dtype=np.float64), 0.0, 1.0)
    w = np.sqrt(np.clip(np.asarray(r, dtype=np.float64), 0.0, None))
    neo = np.zeros((2, g))
    neo[0, 0] = 1.0
    neo[1, :] = 1.0
    tron = np.zeros((g - 2, g))
    idx = np.arange(g - 2)
    tron[idx, idx + 1] = -1.0
    tron[idx, idx + 2] = 1.0
    a = np.vstack([w[:, None] * pc, np.sqrt(NEO_DH) * neo, np.sqrt(TRON_DH) * (g - 1) * tron])
    b = np.concatenate([w * m, np.sqrt(NEO_DH) * np.asarray(dau, dtype=np.float64), np.zeros(g - 2)])
    h = 1.0 / (g - 1)
    lo, hi = doc if doc is not None else (DOC_TOI_THIEU, DOC_TOI_DA)
    lb = np.full(g, lo * h)
    ub = np.full(g, hi * h)
    lb[0], ub[0] = 0.0, 1.0
    with np.errstate(all="ignore"):
        x = lsq_linear(a, b, bounds=(lb, ub), method="bvls").x
    y = np.clip(np.interp(_TAM, xg, np.cumsum(x)), 0.0, 1.0)
    tr = float(np.sum(r))
    du = float(np.sqrt(np.sum(r * (m - y) ** 2) / tr) * 255.0) if tr > 0 else 0.0
    return y, du


def rut_diem(m: np.ndarray, r: np.ndarray, dau: tuple[float, float] = (0.0, 1.0)) -> list[float]:
    """
    Điểm thưa [x0, y0, x1, y1, …] cho `CurveParams.rgb` sao cho spline Fritsch–Carlson của SKY đi sát `m` (256 giá
    trị trên tâm bin) ở nơi có pixel chủ thể (`r` > 0). Hai ĐẦU NEO (0, dau[0]) · (1, dau[1]) — mức đen/trắng mà
    chuỗi tông của ảnh mẫu cho ra (`dau_mut_mau`; ảnh mẫu không nhấc chân đen thì (0, 0) · (1, 1), đúng neo của RT).
    Không lấy hai đầu từ `m`: ngoài dải chủ thể, CDF phẳng ⇒ `m` phẳng — phông trắng ngoài dải sẽ bị kéo về độ sáng
    của áo mẫu (đo ở gate D). Ngoài dải chủ thể đường cong đi từ đầu neo tới điểm chủ thể gần nhất.
    Tham lam: thêm điểm tại bin có sai số × r lớn nhất (cách các điểm đã có ≥ `KHOANG_DIEM`) tới khi dưới
    `SAI_SO_DUNG` hoặc đủ `SO_DIEM_TOI_DA`. Ánh xạ gần đường chéo + đầu neo (0, 1) ⇒ đường thẳng [0, 0, 1, 1].
    """
    from .tonecurve import evaluate, prepare
    m = np.clip(np.asarray(m, dtype=np.float64), 0.0, 1.0)
    co = np.nonzero(r > 0.0)[0]
    y0, y1 = float(dau[0]), float(dau[1])
    if co.size:
        # Đầu neo không được vượt điểm chủ thể gần nhất (đường cong đảo chiều ở vùng tối/sáng).
        y0, y1 = min(y0, float(m[co[0]])), max(y1, float(m[co[-1]]))
    if (float(np.max(np.abs(m - _TAM) * r)) < NGUONG_THANG and abs(y0) < NGUONG_THANG
            and abs(1.0 - y1) < NGUONG_THANG):
        return [0.0, 0.0, 1.0, 1.0]
    mm = m.copy()
    mm[0], mm[-1] = y0, y1
    chon = {0, N_BIN - 1}
    while True:
        ks = sorted(chon)
        knots = prepare([v for k in ks for v in (_TAM[k], mm[k])])
        loi = np.abs(evaluate(knots, _TAM) - mm) * r
        if len(chon) >= SO_DIEM_TOI_DA or float(loi.max()) < SAI_SO_DUNG:
            break
        xa = np.min(np.abs(_TAM[:, None] - _TAM[np.array(ks)][None, :]), axis=1)
        loi = np.where(xa >= KHOANG_DIEM, loi, -1.0)
        k = int(np.argmax(loi))
        if loi[k] < SAI_SO_DUNG:
            break
        chon.add(k)
    return [round(float(v), 4) for k in sorted(chon) for v in (_TAM[k], mm[k])]


def do_doc(rgb) -> tuple[float, float]:
    """
    (dốc lớn nhất trên CẢ dải 0..1, dốc nhỏ nhất trong 5–95 %) của spline SKY qua `rgb`, lưới 1/1024. Dốc nhỏ nhất
    bỏ hai đầu: điều kiện đầu mút Fritsch–Carlson (`tonecurve._edge_tangent`) được phép ép tiếp tuyến đầu về 0 — vai
    mềm ở 2–3 % sáng/tối nhất là của SPLINE, không phải thứ phép khớp thêm vào, và siết chặn không sửa được nó (đo
    25/09: 5/415 đường «vi phạm» chỉ vì vai đầu mút). Dốc lớn thì đo cả dải: bậc banding ở đâu cũng là bậc.
    """
    from .tonecurve import evaluate, prepare
    x = np.linspace(0.0, 1.0, 1025)
    d = np.diff(evaluate(prepare(rgb), x)) * 1024.0
    giua = (x[:-1] >= 0.05) & (x[1:] <= 0.95)
    return float(d.max()), float(d[giua].min())


def duong_co_chan(m: np.ndarray, r: np.ndarray, dau: tuple[float, float] = (0.0, 1.0),
                  rk: np.ndarray | None = None,
                  chan: tuple[float, float] | None = None) -> tuple[list[float], float]:
    """
    `deu_hoa` (trọng số `rk`, vắng ⇒ `r`) → `rut_diem` (trọng số `r` + sàn `SAN_RUT`: ngoài dải chủ thể spline cũng
    bám đường có chặn). Spline thưa có
    thể dốc hơn dây cung ⇒ đo lại (`do_doc`); vượt chặn quá `DUNG_SAI_DOC` thì SIẾT chặn của phép khớp 12 % rồi làm
    lại (≤ 4 lượt). `chan` = (dốc nhỏ nhất, lớn nhất) — vắng ⇒ (`DOC_TOI_THIEU`, `DOC_TOI_DA`). Trả (điểm, `du` của
    lượt đầu — chặn gốc).
    """
    lo0, hi0 = chan if chan is not None else (DOC_TOI_THIEU, DOC_TOI_DA)
    lo, hi = lo0, hi0
    r_rut = np.maximum(r, SAN_RUT)
    du0: float | None = None
    diem: list[float] = [0.0, 0.0, 1.0, 1.0]
    for _ in range(5):
        m_dh, du = deu_hoa(m, r if rk is None else rk, dau, (lo, hi))
        if du0 is None:
            du0 = du
        diem = rut_diem(m_dh, r_rut, dau)
        dmax, dmin = do_doc(diem)
        vuot_tren = dmax > hi0 * (1.0 + DUNG_SAI_DOC)
        vuot_duoi = dmin < lo0 / (1.0 + DUNG_SAI_DOC)
        if not (vuot_tren or vuot_duoi):
            break
        if vuot_tren:
            hi = max(1.0, hi * 0.88)
        if vuot_duoi:
            lo = min(1.0, lo / 0.88)
    return diem, float(du0 or 0.0)


def dau_mut_mau(lv, cv_) -> tuple[float, float]:
    """Độ sáng mà chuỗi tông (Levels + Curves theo chế độ) của ảnh mẫu cho ra ở đen tuyền và trắng tinh."""
    from .tonecurve import apply_built_tone, build_tone
    hai = np.array([[[0.0, 0.0, 0.0], [1.0, 1.0, 1.0]]], dtype=np.float32)
    y = do_sang(apply_built_tone(hai, build_tone(lv, cv_)))[0]
    return float(y[0]), float(y[1])


# =================================================================================================
# Khớp
# =================================================================================================

def _thu_nho(a: np.ndarray, kho: int = KHO_DO) -> np.ndarray:
    h, w = a.shape[:2]
    s = kho / float(max(h, w))
    if s >= 1.0:
        return a
    return cv2.resize(a, (max(1, round(w * s)), max(1, round(h * s))), interpolation=cv2.INTER_AREA)


def che_do_ghi(cv_) -> str:
    """Chế độ ghi kèm điểm: «Chuẩn» ⇒ filmlike; người dùng đã chọn chế độ giữ màu ⇒ giữ."""
    from .tonecurve import curve_mode
    m = curve_mode(cv_)
    return "filmlike" if m == "standard" else m


def khop(anh_dich: np.ndarray, w_dich: np.ndarray | None, lv_dich, cv_dich,
         h_mau: np.ndarray, dau: tuple[float, float] = (0.0, 1.0)) -> dict:
    """
    Lõi thuần (không file, không mặt nạ): `anh_dich` = ĐẦU VÀO Levels của ảnh đích (float32 BGR 0..1), `w_dich` =
    trọng số (cùng khổ) hoặc None, `lv_dich`/`cv_dich` = Levels/Curves hiện tại của ảnh đích, `h_mau` = histogram độ
    sáng (có trọng số) ở đầu ra chuỗi tông của ảnh mẫu, `dau` = mức đen/trắng của chuỗi tông mẫu (`dau_mut_mau`).
    Trả `{"rgb", "mode", "thang", "vong", "saiSo": {truoc, sau}, "doTin", "duThua", "giam"}` (`giam` = độ tin <
    `TIN_BAO_GIAM` — đã trộn đáng kể, app báo). Phân bố suy biến ⇒ ném
    `PhanBoSuyBien`; hai ảnh khác nội dung (`du` ≥ `DU_BO`, hoặc độ tin thấp tới mức trộn về đường thẳng đang có
    xoá hết thay đổi) ⇒ ném `KhacNoiDung`.

    LƯỢT C (25/09): mỗi vòng khớp đi qua `duong_co_chan` (dốc 1/3…3 — hết banding/ép phẳng một cú bấm); độ tin
    `do_tin(du)` < 1 ⇒ trộn đường đã khớp với đường RGB HIỆN TẠI của ảnh đích theo độ tin rồi rút điểm lại.
    """
    from .params import CurveParams
    from .tonecurve import apply_built_tone, build_lut, build_tone, evaluate, prepare
    mode = che_do_ghi(cv_dich)
    cv0 = cv_dich if cv_dich is not None else CurveParams()
    lut_lv = build_lut(lv_dich, None)
    vao = anh_dich if lut_lv is None else apply_built_tone(anh_dich, (("lut", lut_lv),))
    h_vao = bieu_do(do_sang(vao), w_dich)
    if do_rong(h_mau) < DAI_TOI_THIEU:
        raise PhanBoSuyBien("mau")
    if do_rong(h_vao) < DAI_TOI_THIEU:
        raise PhanBoSuyBien("dich")
    r = _lien_quan(h_vao)
    rk = _trong_so_khop(h_vao)

    def chay(rgb: list[float]) -> np.ndarray:
        cv_ = dataclasses.replace(cv0, rgb=list(rgb), mode=mode)
        return bieu_do(do_sang(apply_built_tone(anh_dich, build_tone(lv_dich, cv_))), w_dich)

    h_cu = bieu_do(do_sang(apply_built_tone(anh_dich, build_tone(lv_dich, cv0))), w_dich)
    truoc = sai_so_khop(h_cu, h_mau)
    m = anh_xa(h_vao, h_mau)
    du0: float | None = None
    tot: tuple[float, list[float], int] | None = None
    for vong in range(VONG_HIEU_CHINH + 1):
        diem, du = duong_co_chan(m, r, dau, rk)
        if du0 is None:
            du0 = du
            if do_tin(du0) <= 0.0:
                raise KhacNoiDung(du0)
        h_ra = chay(diem)
        loi = sai_so_khop(h_ra, h_mau)
        if tot is None or loi < tot[0] - 1e-9:
            tot = (loi, diem, vong)
        if vong == VONG_HIEU_CHINH:
            break
        # c∘g: đầu ra đang ở g(x) (xấp xỉ) — ánh xạ phân bố đầu ra về phân bố mẫu rồi hợp với đường hiện tại.
        g = evaluate(prepare(diem), _TAM)
        m = anh_xa(h_ra, h_mau, g)
    loi, diem, vong = tot
    thang_du = diem == [0.0, 0.0, 1.0, 1.0]
    tin = do_tin(float(du0 or 0.0))
    if tin < 1.0:
        # KHỚP NHẸ TAY: trộn về đường RGB đang có của ảnh đích (độ tin 0 = không đổi gì) rồi rút điểm lại — cũng qua
        # `duong_co_chan` (spline thưa của đường trộn có thể vọt quá chặn, đo 25/09: 2/415 ca). Chặn nới theo đường
        # đang có của NGƯỜI DÙNG (đường tay dốc hơn 3× là lựa chọn của họ, không phải thứ máy thêm vào).
        k0 = prepare(cv0.rgb)
        g0 = _TAM if k0 is None else evaluate(k0, _TAM)
        yb = tin * evaluate(prepare(diem), _TAM) + (1.0 - tin) * g0
        c0max, c0min = do_doc(cv0.rgb) if k0 is not None else (1.0, 1.0)
        diem, _ = duong_co_chan(yb, r, (float(yb[0]), float(yb[-1])), np.maximum(r, SAN_RUT),
                                (min(DOC_TOI_THIEU, c0min), max(DOC_TOI_DA, c0max)))
        loi = sai_so_khop(chay(diem), h_mau)
        if diem == [0.0, 0.0, 1.0, 1.0] and not thang_du and float(np.max(np.abs(g0 - _TAM))) < NGUONG_THANG:
            # Độ tin thấp + ảnh đích chưa có đường RGB: trộn về đường thẳng xoá HẾT thay đổi (đo duyệt 25/09: họ G1
            # σ 0,02 · khối 0,5 · rộng 0,4 — du 9,46, độ tin 0,09, sai số trước 11,0 mà trả `thang` ⇒ app báo «ảnh
            # đã khớp ảnh mẫu»). Thật ra là KHÔNG khớp vì khác nội dung ⇒ nói đúng điều ấy.
            raise KhacNoiDung(float(du0 or 0.0))
    thang = diem == [0.0, 0.0, 1.0, 1.0]
    if thang:
        # Đã khớp sẵn ⇒ không đổi chế độ người dùng đang dùng (đường thẳng thì chế độ nào cũng như nhau — ghi
        # «Kiểu phim» lúc này chỉ là một bước undo đổi chữ mà không đổi pixel).
        from .tonecurve import curve_mode
        mode = curve_mode(cv_dich)
    return {"rgb": diem, "mode": mode, "thang": thang, "vong": vong,
            "saiSo": {"truoc": round(truoc, 2), "sau": round(loi, 2)},
            "doTin": round(tin, 2), "duThua": round(float(du0 or 0.0), 2), "giam": tin < TIN_BAO_GIAM}


def _dau_ra_tong(anh: np.ndarray, p) -> np.ndarray:
    """Đầu ra chuỗi tông (Levels + Curves theo chế độ) của công thức `p` — CÙNG hàm `color.apply` gọi."""
    from .tonecurve import apply_built_tone, build_tone
    return apply_built_tone(anh, build_tone(p.levels, p.curve))


def _do_anh(path: str | Path, p, max_size: int | None) -> tuple[np.ndarray, np.ndarray | None, str, str]:
    """Đầu vào Levels (khổ đo) + trọng số mặt nạ + nguồn mặt nạ + nguồn ảnh — cửa chung cho hai ảnh."""
    from . import lay_mau, pipeline, tu_can_levels
    anh, nguon = lay_mau.dau_vao_levels(path, p, pipeline._tuning(), max_size)
    alpha, mat_na = tu_can_levels.mat_na_chu_the(path, anh, max_size)
    anh = _thu_nho(np.asarray(anh, dtype=np.float32))
    if alpha is not None:
        alpha = cv2.resize(alpha, (anh.shape[1], anh.shape[0]), interpolation=cv2.INTER_AREA)
    w = tu_can_levels.trong_so(alpha, SAN_NEN)
    if w is None:
        mat_na = "ca-anh" if mat_na != "khong" else "khong"
    return anh, w, mat_na, nguon


def khop_file(path: str | Path, params: dict | None, ref_path: str | Path, ref_params: dict | None,
              max_size: int | None = None) -> dict:
    """`POST /tone/match` — đo hai ảnh (mượn memo phiên nếu khớp), khớp, trả điểm + chế độ."""
    from .params import RetouchParams
    t0 = time.perf_counter()
    for f in (path, ref_path):
        if not Path(f).is_file():
            raise FileNotFoundError(str(f))
    p = RetouchParams.from_dict(params) if params else RetouchParams()
    q = RetouchParams.from_dict(ref_params) if ref_params else RetouchParams()
    anh_mau, w_mau, nm_mau, _ = _do_anh(ref_path, q, max_size)
    h_mau = bieu_do(do_sang(_dau_ra_tong(anh_mau, q)), w_mau)
    anh, w, nm, nguon = _do_anh(path, p, max_size)
    kq = khop(anh, w, p.levels, p.curve, h_mau, dau_mut_mau(q.levels, q.curve))
    return {"ok": True, "curve": {"rgb": kq["rgb"], "mode": kq["mode"]}, "thang": kq["thang"],
            "diem": len(kq["rgb"]) // 2, "saiSo": kq["saiSo"], "doTin": kq["doTin"], "giam": kq["giam"],
            "duThua": kq["duThua"], "matNa": {"dich": nm, "mau": nm_mau},
            "nguon": nguon, "ms": round((time.perf_counter() - t0) * 1000.0, 1)}
