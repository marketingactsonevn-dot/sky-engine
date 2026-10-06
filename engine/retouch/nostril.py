"""
Lỗ mũi — bộ phận DUY NHẤT trên khuôn mặt mà không model nào trong repo này trả về.

=================================================================================================
MASK NÀY DÙNG ĐỂ LÀM GÌ — quyết định toàn bộ thiết kế bên dưới
=================================================================================================
Đây là mask LOẠI TRỪ, không phải mask hiệu ứng. Nó phục vụ đúng ba chỗ, và cả ba đều là "ĐỪNG
ĐỘNG VÀO ĐÂY":

  * `blemish`  — bộ dò khuyết điểm tìm ĐỐM TỐI TRÒN NHỎ trong dải tần trung. Lỗ mũi đúng là một
                 đốm tối tròn nhỏ. Không chặn thì nó bị vá bằng da xung quanh, và cái mũi mất lỗ.
  * `freqsep`  — làm mịn kéo lỗ mũi phẳng ra. Mũi phẳng không có lỗ là dấu hiệu số một của ảnh
                 "búp bê", rõ hơn cả mất lỗ chân lông.
  * `dodgeburn`— mọi phép nâng sáng vùng tối sẽ nâng luôn lỗ mũi. Lỗ mũi sáng lên là mũi bị bẹt,
                 vì độ sâu của mũi trong ảnh 2D CHỈ do hai lỗ đó và bóng cánh mũi tạo ra.

Hệ quả thiết kế, và đây là chỗ khác hẳn một mask hiệu ứng:

  1. THÀ TRẢ VỀ RỖNG CÒN HƠN TRẢ VỀ MỘT CỤC. Bản hiện tại (`masks.spec_for` → ellipse suy từ mép
     bao mũi) luôn trả về một cục, kể cả khi không có lỗ mũi nào ở đó. Đo trên ảnh mẫu: ellipse
     đó rộng 0.0215 IPD² trong khi lỗ mũi thật chỉ 0.005–0.015 IPD² — tức 1.5–4 lần. Một mask
     loại trừ rộng gấp ba tạo ra một VÀNH DA KHÔNG ĐƯỢC XỬ LÝ quanh mũi, và vành đó nhìn thấy
     được. Đúng chỗ chủ dự án khoanh đỏ.
  2. MỀM, KHÔNG NHỊ PHÂN. Vành lỗ mũi là một dải chuyển tiếp thật (da → bóng → lỗ). Mask nhị
     phân ở đó tạo viền cứng khi `freqsep` làm mịn phần bên ngoài mà không làm phần bên trong.
  3. MỘT LỖ MŨI BỊ CHE THÌ PHẢI TRẢ VỀ RỖNG CHO BÊN ĐÓ. Mặt quay 30° là mất hẳn một lỗ. Vẽ đại
     một ellipse ở chỗ đó là chặn nhầm một mảng má/cánh mũi hoàn toàn lành lặn.

=================================================================================================
VÌ SAO KHÔNG CÓ ĐƯỜNG HÌNH HỌC THUẦN TUÝ
=================================================================================================
EasyPortrait có 8 lớp: background / skin / brow×2 / eye×2 / lips / teeth. Không có lỗ mũi.

MediaPipe có nhóm `FACE_LANDMARKS_NOSE`, nhưng nó là ĐỒ THỊ CÓ NHÁNH (24 đỉnh, bậc 1–4), không
phải một chu trình — nên không tồn tại đường bao đơn, và `landmarks._outline` phải lùi về bao
lồi. Bao lồi của nhóm mũi trùm từ gốc mũi (giữa hai mắt) xuống tới nhân trung: nó là CẢ CÁI MŨI,
kể cả sống mũi. Không có landmark nào nằm trên viền lỗ mũi để mà nối.

Cái xác định lỗ mũi không phải hình dạng — mà là ĐỘ TỐI. Nên đây là bài toán TRẮC QUANG đặt trong
một VÙNG TÌM KIẾM HÌNH HỌC, cùng dạng với `masks.forehead_extension`: hình học khoanh chỗ để
nhìn, còn ngưỡng thì đo từ chính tấm ảnh đang xử lý.

=================================================================================================
BA CÁI BẪY CỦA PHÉP LẤY NGƯỠNG NGÂY THƠ, VÀ CÁCH NÉ
=================================================================================================
1. MŨI NẰM TRONG BÓNG. "Tối hơn L* = X" thì cả nửa dưới cái mũi đều đạt. Né bằng BLACK TOP-HAT:
   nền cục bộ = phép ĐÓNG hình thái với phần tử cấu trúc lớn hơn lỗ mũi nhưng nhỏ hơn thang biến
   thiên của ánh sáng. Bóng đổ rộng nằm trọn trong nền và bị trừ đi; chỉ cái LỖ còn lại. Đo được:
   nhân vùng mũi dưới với 0.35 (tối đi 12.9 L*) làm trọng tâm mask xê dịch 0.005 IPD.

2. MẶT QUAY MẠNH, MỘT LỖ BỊ CHE. Cổng độ sâu phải TRƯỢT ĐƯỢC. Xem `z_core` — nó là một cổng
   THẬT: bôi da đè lên một lỗ mũi thì bên đó trả về 0.000 IPD², bên kia không đổi.

3. KHUYÊN MŨI / ĐINH TÁN. Một hạt kim loại sáng nằm vắt qua khe lỗ sẽ CẮT ĐÔI vùng tối. Né bằng
   phép đóng nhỏ (0.03 IPD) trên mask mềm để nối lại. Còn một cái đinh TỐI thì sẽ được tính vào
   mask — và đó là hướng sai ĐÚNG: `blemish` xoá mất khuyên mũi của người ta còn tệ hơn nhiều
   so với việc chừa thêm 2 mm da quanh nó.

=================================================================================================
NỐI VÀO ĐÂU — module này KHÔNG tự gắn vào pipeline
=================================================================================================
    from . import nostril
    keep = nostril.protect(bgr, face, cache=mc)        # 1 = được xử lý, 0 = lỗ mũi
    m = m * keep                                        # nhân vào mask nền của từng bước

`cache=mc` truyền `MaskCache` vào để công việc phụ thuộc ẢNH chỉ chạy một lần (luật số 3). Đo
được: kéo thanh trượt lần thứ hai trở đi tốn 0.29 ms thay vì 5.25 ms — nhanh hơn 18 lần. Ở kích
thước xuất, cache TỰ BỎ QUA (xem `_CACHE_MAX_BYTES`).

`nostril.detect()` trả thêm số đo từng bên (`Finding`) để kiểm chứng và để UI báo "không thấy lỗ
mũi bên này" thay vì âm thầm bỏ qua.

=================================================================================================
PREVIEW = EXPORT
=================================================================================================
Mọi bán kính là tỉ lệ của IPD. Nhưng tỉ lệ thôi CHƯA đủ cho một phép trắc quang: MAD của nhiễu
KHÔNG bất biến theo tỉ lệ (thu nhỏ ảnh là trung bình hoá nhiễu). Nên toàn bộ phép đo chạy trên
một LƯỚI LÀM VIỆC CỐ ĐỊNH theo IPD (`WORK_IPD`), y như `segment.py` — và lượng tử hoá kích thước
lưới theo bội số 8 để không dính đúng cái bẫy mà review đã tìm ra ở `segment._fit_long_edge`
(preview và export rơi vào hai lưới khác nhau vì làm tròn).
"""

from __future__ import annotations

import weakref
from dataclasses import dataclass, field

import cv2
import numpy as np

from .core import blur, feather, norm, px, to_lab
from .landmarks import Face

# =================================================================================================
# HẰNG SỐ — đọc kỹ phần này trước khi đổi bất cứ số nào
# =================================================================================================
# Luật của dự án: không hằng số nào được hiệu chỉnh theo bốn ảnh mẫu. Dưới đây là những chỗ BUỘC
# phải chọn một con số, kèm phép đo đã dẫn tới nó và điều sẽ xảy ra trên buổi chụp khác.

#: Độ phân giải làm việc, tính bằng px IPD. Mọi phép trắc quang chạy ở đây rồi mask mới phóng về
#: kích thước ảnh. KHÔNG BAO GIỜ phóng TO ảnh lên mức này — với mặt nhỏ ta chạy ở độ phân giải
#: gốc, vì nội suy không sinh ra thông tin mà chỉ làm nhiễu trông như tín hiệu.
#: 160 chọn từ hình học: trục ngắn của lỗ mũi đo được 0.056 IPD → 9 px ở đây, đủ để một phép đóng
#: 25 px lấp kín và đủ để thống kê MAD có nghĩa. Máy khác/ống kính khác không đổi con số này vì
#: nó tính theo IPD chứ không theo pixel ảnh.
WORK_IPD = 160.0

#: Đường kính phần tử cấu trúc của phép đóng, theo IPD. Phải LỚN HƠN bề ngang lỗ mũi (0.056 IPD
#: đo trên ảnh mẫu, cho biên an toàn ~3×) và NHỎ HƠN thang biến thiên của ánh sáng trên mũi.
#: Quét 0.10 / 0.16 / 0.22 / 0.30 IPD trên bốn ảnh: 0.16 là chỗ duy nhất mà đỉnh z của lỗ mũi
#: (9.7–18.5) tách hẳn khỏi đỉnh z của mọi thứ khác trong dải (≤ 5.2) trên CẢ BỐN ảnh. Ở 0.22 lỗ
#: mũi XA của ảnh yaw 21° tụt xuống 5.9 và lẫn vào nền; ở 0.10 nếp gấp cánh mũi vọt lên 9.8.
#: (Phép quét đó chạy trước khi có bước nối trên z; con số cuối cùng ở `Z_CORE` khá hơn.)
SE_IPD = 0.16

#: Cổng độ sâu, tính bằng SỐ LẦN độ tản bền vững (MAD×1.4826) của chính đáp ứng top-hat trên da
#: mũi của người này dưới ánh sáng này. Đây là hằng số quan trọng nhất trong file.
#:
#: Đo bằng CHÍNH đường đi cuối cùng của file này, bốn ảnh mẫu, TÁM lỗ mũi. Đỉnh z:
#:     10.6 · 12.1 · 13.2 · 14.4 · 17.8 · 18.8 · 20.3 · 22.2      → nhỏ nhất 10.6
#: Đầu kia của khe hở: quét `z_core` từ 2.0 lên cho tới khi số thành phần rơi về đúng 2. Ảnh khó
#: nhất (BCPP_09072026) còn sinh thành phần thứ ba cho tới `z_core` = 5.0; ba ảnh kia sạch ngay
#: từ 2.0. Vậy khe hở đo được là 5.0 → 10.6, và 7.0 nằm trong đó với biên 2.0 dưới, 3.6 trên.
#:
#: TRÊN BUỔI CHỤP KHÁC: mẫu số là độ tản CỦA CHÍNH TẤM ẢNH ĐÓ, nên ánh sáng gắt (bóng mạnh → MAD
#: lớn) tự siết ngưỡng theo L* tuyệt đối, còn ánh sáng bẹt (MAD nhỏ) tự nới. Da sẫm màu: cả nền
#: lẫn lỗ đều tối đi nhưng lỗ mũi vẫn là một cái LỖ — độ tương phản top-hat giảm ít hơn nhiều so
#: với độ sáng tuyệt đối. Mũi nằm trong bóng: đo được nó chịu tốt tới hệ số 0.20 (tối đi 27 L*),
#: đỉnh z chỉ tụt 22.2 → 14.4 và trọng tâm xê dịch ≤ 0.025 IPD. Chỗ nó sẽ trượt là điểm LOÉ
#: trong dải — xem ghi chú dài ở phần "NỀN CỤC BỘ + TOP-HAT" trong `detect`.
Z_CORE = 7.0

#: Chân của dải chuyển tiếp mềm, tính theo tỉ lệ của `Z_CORE`. Mask đi từ 0 ở `Z_RIM×Z_CORE` lên
#: 1 ở `Z_CORE`. Không phải một con số hiệu chỉnh — nó chỉ nói "vành rộng bằng hơn một nửa độ sâu
#: của lõi", tức vành mềm thật sự thay vì một viền cứng.
Z_RIM = 0.45

#: Dải tìm kiếm: phần dưới của bao mũi, tính bằng TỈ LỆ CHIỀU CAO BAO MŨI của chính khuôn mặt đó.
#: Đo trên bốn ảnh: trọng tâm lỗ mũi nằm ở v = 0.774–0.845 trong khi đáy bao mũi v_bot =
#: 0.834–0.875 và chiều cao bao mũi 0.805–0.927 → lỗ mũi nằm trong 12% dưới cùng. Mọi vật tối
#: KHÁC bị bắt nhầm (nếp cánh mũi) nằm ở v = 0.517–0.617, tức 28–38% từ đáy lên.
#: 0.32 để chừa chỗ cho mặt NGẨNG — ngẩng cằm làm lỗ mũi lộ ra và trôi lên cao so với đáy bao mũi.
#: Nới rộng hơn nữa thì cổng `Z_CORE` vẫn đứng vững (nếp cánh mũi chỉ đạt 5.2), nhưng dải rộng
#: làm loãng phép đo MAD, nên giữ vừa đủ.
BAND_FRAC = 0.32

#: Nới bao mũi ra ngoài trước khi cắt dải, theo IPD. Bao lồi của nhóm mũi cắt VÀO TRONG ở mép
#: cánh mũi (nó là bao lồi của 24 điểm, không phải viền mũi thật), nên không nới thì mất rìa
#: ngoài của lỗ mũi.
BAND_GROW = 0.05

#: Diện tích cho phép của MỘT thành phần, theo IPD². Đo trên ảnh mẫu: 0.0026–0.0151 IPD².
#: Cận dưới 0.0006 = "nhỏ hơn cả một lỗ mũi teo nhất từng đo, chia bốn" — dưới đó là nhiễu.
#: Cận trên 0.055 = gần 4× cái lớn nhất từng đo. Cổng này KHÔNG bắt được lỗ mũi to bất thường;
#: nó bắt trường hợp cả vùng mũi dưới sụp thành một mảng tối (tóc rủ, tay che, ảnh cháy đen).
AREA_MIN = 0.0006
AREA_MAX = 0.055

#: Một thành phần không được chiếm quá tỉ lệ này của DẢI TÌM KIẾM. Cổng tương đối, không phụ
#: thuộc IPD, bắt đúng ca "cả dải tối đều" mà `AREA_MAX` có thể lọt khi mặt nhỏ.
BAND_SHARE_MAX = 0.35

#: Số pixel tối thiểu của dải tìm kiếm Ở LƯỚI LÀM VIỆC để phép thống kê có nghĩa. Dưới mức này
#: (mặt rất nhỏ) ta KHÔNG đoán mò bằng trắc quang mà lùi về hình học — xem `prior`.
#: 150 px cho MAD một sai số tương đối ~1/sqrt(150) ≈ 8%; dưới đó ngưỡng z bắt đầu nhảy theo
#: nhiễu chứ không theo ảnh.
MIN_BAND_PX = 150

#: Sàn của độ tản. Bước lượng tử của 8-bit quy ra L* là ~0.4 ở vùng trung tính; một "độ tản" nhỏ
#: hơn thế không phải tính chất của da mà là lượng tử hoá, và chia cho nó thì z nổ tung. Ảnh tổng
#: hợp phẳng lì rơi đúng vào đây.
SIGMA_FLOOR = 0.25

#: Phép đóng nối lại mask mềm khi một vật SÁNG (khuyên mũi, cọng tóc, phản quang) cắt ngang lỗ.
BRIDGE_IPD = 0.03

#: Làm mềm biên cuối cùng.
FEATHER_IPD = 0.025


@dataclass
class Finding:
    """Một lỗ mũi đã (hoặc không) tìm thấy, kèm số đo để kiểm chứng."""

    side: str                       # 'l' | 'r' — theo quy ước của repo: 'l' = phía mắt TRÁI ảnh
    source: str                     # 'photometric' | 'prior' | 'none'
    area_ipd2: float = 0.0          # diện tích mask mềm (tổng alpha) quy về đơn vị IPD²
    centroid: tuple = (float("nan"), float("nan"))   # trọng tâm trong không gian mặt chuẩn (u, v)
    peak_z: float = 0.0             # độ sâu lớn nhất, tính bằng số lần độ tản
    n_parts: int = 0                # số thành phần liên thông được nhận


@dataclass
class Nostrils:
    """
    Kết quả cho cả hai bên.

    Mask cỡ-ảnh-đầy-đủ được dựng LƯỜI. Ở kích thước xuất 45 MP mỗi mask là 180 MB; dựng sẵn cả
    ba (trái, phải, hợp) là 540 MB cho một thứ chỉ rộng bằng hai hạt đậu. Phần đã tính nằm ở
    `work` — mask trên lưới làm việc, luôn ~150×150 px — cộng với `box` để dán về chỗ cũ.
    """

    shape: tuple                    # (h, w) của ảnh gốc
    box: tuple                      # (x0, y0, x1, y1) hộp cắt, () nếu không có gì
    work: dict                      # 'l' | 'r' → mask ở lưới làm việc, hoặc None
    findings: dict = field(default_factory=dict)
    sigma: float = 0.0              # độ tản top-hat đo được trên da mũi, đơn vị L*
    band_px: int = 0                # kích thước dải tìm kiếm ở lưới làm việc
    work_scale: float = 1.0         # tỉ lệ ảnh gốc → lưới làm việc
    _full: dict = field(default_factory=dict, repr=False)

    def side(self, s: str) -> np.ndarray:
        """Mask cỡ ảnh gốc của một bên. Dựng một lần rồi nhớ."""
        if s not in self._full:
            h, w = self.shape
            full = np.zeros((max(h, 1), max(w, 1)), np.float32)
            m = self.work.get(s)
            if m is not None and self.box and m.any():
                x0, y0, x1, y1 = self.box
                back = cv2.resize(m, (x1 - x0, y1 - y0), interpolation=cv2.INTER_LINEAR)
                full[y0:y1, x0:x1] = np.clip(back, 0.0, 1.0)
            self._full[s] = full
        return self._full[s]

    @property
    def per_side(self) -> dict:
        return {s: self.side(s) for s in ("l", "r")}

    @property
    def mask(self) -> np.ndarray:
        if "both" not in self._full:
            self._full["both"] = np.clip(self.side("l") + self.side("r"),
                                         0.0, 1.0).astype(np.float32)
        return self._full["both"]

    @property
    def empty(self) -> bool:
        return not any(m is not None and m.any() for m in self.work.values())


# =================================================================================================
# Tiện ích nội bộ
# =================================================================================================


def _prepare(bgr):
    """
    Chọn kênh và quyết định thang, KHÔNG đụng vào dữ liệu. Trả (view, div) hoặc None.

    Tách khỏi phép đổi màu vì đây là chỗ chi phí từng nằm: bản đầu tiên đổi TOÀN ảnh sang Lab
    rồi mới cắt, và ở 45 MP nó tốn 573 ms — gấp 20 lần phần việc thật. Cắt trước, đổi màu sau,
    còn 1.6 ms. `view` là lát cắt, không sao chép.

    Thang suy từ MẪU THƯA của cả ảnh (`[::16, ::16]`), không từ riêng vùng mũi: một ảnh float
    thang 0..255 mà vùng mũi tình cờ tối hết cỡ sẽ bị đọc nhầm thành thang 0..1 nếu chỉ nhìn
    vùng mũi.
    """
    if bgr is None:
        return None
    a = np.asarray(bgr)
    if a.ndim == 3 and a.shape[2] == 1:
        a = a[..., 0]
    elif a.ndim == 3 and a.shape[2] == 4:
        a = a[..., :3]
    if a.size == 0 or a.ndim not in (2, 3):
        return None
    if a.ndim == 3 and a.shape[2] != 3:
        return None
    if a.dtype == np.uint8:
        return a, 255.0
    if not np.issubdtype(a.dtype, np.number):
        return None
    s = a[::16, ::16]
    try:
        hi = float(np.nanmax(s)) if s.size else 0.0
    except (TypeError, ValueError):
        hi = 0.0
    if not np.isfinite(hi):
        hi = float(np.nanmax(np.where(np.isfinite(s), s, 0.0))) if s.size else 0.0
    return a, (255.0 if hi > 1.5 else 1.0)


def _to_L(a: np.ndarray, div: float) -> np.ndarray | None:
    """
    L* (0..100) của một mảnh ảnh nhỏ. Trả None nếu không đọc nổi.

    KHÔNG gọi thẳng `cv2.cvtColor`: đó đúng là lỗi review đã tìm ra ở `segment._luma` —
    cvtColor ném exception trước khi kịp kiểm tra hình dạng, và luật số 4 của dự án là suy giảm
    chứ không crash. Ảnh xám, 1 kênh, RGBA, có NaN/inf đều phải ra kết quả.
    """
    x = np.nan_to_num(np.ascontiguousarray(a, dtype=np.float32),
                      nan=0.0, posinf=div, neginf=0.0)
    x = np.clip(x / div, 0.0, 1.0)
    if x.ndim == 2:
        # Ảnh xám: coi kênh xám là sRGB trung tính. Đường cong sRGB → L* giữ nguyên ý nghĩa
        # "độ sáng cảm nhận", nên ngưỡng theo độ tản vẫn đúng đơn vị.
        x = cv2.cvtColor(x, cv2.COLOR_GRAY2BGR)
    try:
        return np.ascontiguousarray(cv2.cvtColor(x, cv2.COLOR_BGR2Lab)[..., 0])
    except cv2.error:
        return None


def _nose_canonical(face: Face) -> np.ndarray | None:
    """Bao nhóm mũi trong không gian mặt chuẩn. None nếu khuôn mặt không có nhóm đó."""
    try:
        poly = face.regions.get("nose")
    except Exception:
        return None
    if poly is None or len(poly) < 3:
        return None
    p = np.asarray(poly, dtype=np.float32).reshape(-1, 2)
    if not np.isfinite(p).all():
        return None
    c = face.to_canonical(p)
    return c if np.isfinite(c).all() else None


def _smoothstep(t: np.ndarray) -> np.ndarray:
    t = np.clip(t, 0.0, 1.0)
    return (t * t * (3.0 - 2.0 * t)).astype(np.float32)


def _quantize(n: float) -> int:
    """
    Làm tròn kích thước lưới lên bội số 8.

    Review đã tìm ra ở `segment._fit_long_edge`: cạnh ngắn suy từ một cạnh dài ĐÃ làm tròn khiến
    preview và export rơi vào hai lưới khác nhau ở 1/5 số tỉ lệ khung. Lượng tử hoá theo bội số 8
    làm sai khác do làm tròn nhỏ hơn nhiều so với bước nhảy lưới, nên hai bên luôn gặp nhau.
    """
    return int(max(8, (int(round(n)) + 7) // 8 * 8))


def _work_geometry(shape, face: Face, nose_c: np.ndarray):
    """
    Hộp cắt quanh dải tìm kiếm + tỉ lệ về lưới làm việc.

    Trả (x0, y0, x1, y1, scale, out_w, out_h) trong toạ độ ảnh gốc, hoặc None nếu hộp rỗng.

    Vì sao phải cắt: ở kích thước xuất 45 MP, phép đóng với SE 0.16 IPD là một đĩa 180 px. Chạy
    nó trên toàn khung là vô nghĩa — cái mũi chiếm chưa tới 1% diện tích. Cắt xong còn ~0.9×0.9
    IPD, và ở lưới làm việc thì luôn là ~144×144 px BẤT KỂ ảnh gốc bao nhiêu MP. Đó là lý do chi
    phí của module này không tăng theo độ phân giải.
    """
    h, w = shape
    v_bot = float(nose_c[:, 1].max())
    v_top = float(nose_c[:, 1].min())
    hgt = v_bot - v_top
    if not np.isfinite(hgt) or hgt <= 1e-4:
        return None
    v_lo = v_bot - BAND_FRAC * hgt

    # Lề: phần tử cấu trúc phải nằm trọn trong hộp, nếu không phép đóng sẽ bị biên ảnh làm sai
    # nền cục bộ đúng ở mép lỗ mũi.
    m = SE_IPD * 0.75 + BAND_GROW + FEATHER_IPD + 0.02
    u0, u1 = float(nose_c[:, 0].min()) - m, float(nose_c[:, 0].max()) + m
    corners = np.array([[u0, v_lo - m], [u1, v_lo - m], [u1, v_bot + m], [u0, v_bot + m]],
                       dtype=np.float32)
    img = face.from_canonical(corners)
    if not np.isfinite(img).all():
        return None
    x0 = int(np.floor(img[:, 0].min()))
    x1 = int(np.ceil(img[:, 0].max())) + 1
    y0 = int(np.floor(img[:, 1].min()))
    y1 = int(np.ceil(img[:, 1].max())) + 1
    x0, y0 = max(0, x0), max(0, y0)
    x1, y1 = min(w, x1), min(h, y1)
    if x1 - x0 < 4 or y1 - y0 < 4:
        return None

    # KHÔNG BAO GIỜ phóng to. Nội suy không sinh ra thông tin; với mặt nhỏ thì thà chạy ở độ
    # phân giải gốc rồi để cổng `MIN_BAND_PX` quyết định là không đo nổi.
    scale = min(1.0, WORK_IPD / max(float(face.ipd), 1e-3))
    out_w = _quantize((x1 - x0) * scale)
    out_h = _quantize((y1 - y0) * scale)
    return x0, y0, x1, y1, scale, out_w, out_h


def _grid(x0: float, y0: float, sx: float, sy: float, hw, face: Face):
    """
    Lưới (u, v) mặt-chuẩn cho một ảnh CẮT ĐÃ ĐỔI TỈ LỆ.

    `masks.canonical_grid` chỉ làm được cho toàn khung; ở đây pixel (x, y) của lưới làm việc ứng
    với pixel (x0 + x/sx, y0 + y/sy) của ảnh gốc. Viết thẳng phép quay thay vì gọi
    `face.to_canonical` để tránh mảng trung gian (H·W, 2).
    """
    h, w = hw
    ys, xs = np.mgrid[0:h, 0:w]
    gx = xs.astype(np.float32) / np.float32(sx) + np.float32(x0)
    gy = ys.astype(np.float32) / np.float32(sy) + np.float32(y0)
    dx = gx - np.float32(face.center[0])
    dy = gy - np.float32(face.center[1])
    c, s = np.float32(np.cos(-face.roll)), np.float32(np.sin(-face.roll))
    inv = np.float32(1.0 / face.ipd)
    return (dx * c - dy * s) * inv, (dx * s + dy * c) * inv


def _prior_ellipse(gu, gv, face: Face, side: str) -> np.ndarray:
    """
    Ellipse hình học — CHỈ dùng khi không đo nổi (mặt quá nhỏ, ảnh hỏng).

    Cố ý gọi đúng `masks.spec_for` để đường dự phòng KHÔNG khác hành vi hiện tại: nếu ai đó sửa
    ellipse đó, đường dự phòng đi theo. Có nhánh tự dựng phòng khi `masks` đổi API.
    """
    try:
        from .masks import spec_for
        cu, cvv, ru, rv, ang = spec_for(face, f"nostril_{side}")
    except Exception:
        c = _nose_canonical(face)
        if c is None:
            return np.zeros(gu.shape, np.float32)
        col = c[:, 0]
        half = abs(float(col.max() if side == "l" else col.min()))
        cu = (float(col.max() if side == "l" else col.min())) * 0.62
        cvv = float(c[:, 1].max()) - half * 0.18
        ru, rv, ang = half * 0.42, half * 0.32, 0.0

    a = np.radians(ang)
    ca, sa = np.cos(a), np.sin(a)
    u, v = gu - cu, gv - cvv
    ur = (u * ca + v * sa) / max(abs(ru), 1e-6)
    vr = (-u * sa + v * ca) / max(abs(rv), 1e-6)
    d = np.sqrt(ur * ur + vr * vr)
    return _smoothstep((1.0 - d) / 0.35 + 0.65)


# =================================================================================================
# Phần chính
# =================================================================================================


def detect(bgr: np.ndarray, face: Face, *,
           se_ipd: float = SE_IPD, z_core: float = Z_CORE, z_rim: float = Z_RIM,
           band_frac: float = BAND_FRAC, feather_ipd: float = FEATHER_IPD,
           allow_prior: bool = True) -> Nostrils:
    """
    Tìm hai lỗ mũi. Trả mask MỀM cỡ đúng bằng ảnh vào, cùng số đo để kiểm chứng.

    Trình tự — hình học khoanh vùng, trắc quang quyết định:

      1. Dải tìm kiếm = phần DƯỚI của bao nhóm mũi, cắt theo tỉ lệ chiều cao bao mũi của CHÍNH
         khuôn mặt này. Không phải một cái hộp cố định.
      2. Nền cục bộ = phép ĐÓNG hình thái. Hiệu `nền − L*` (black top-hat) là "tối hơn xung
         quanh BAO NHIÊU", đã trừ sạch mọi bóng đổ rộng hơn phần tử cấu trúc.
      3. Ngưỡng = bội số của độ tản BỀN VỮNG của chính đáp ứng đó trên da mũi người này. Không
         có một mốc L* tuyệt đối nào trong đường đi này.
      4. Trễ (hysteresis): lấy thành phần liên thông nào CÓ lõi vượt `z_core`, rồi để mask mềm
         chảy xuống tới `z_rim × z_core`. Đó là cái cho vành gradient thay vì viền cứng.
      5. Cổng hợp lý: diện tích theo IPD², và tỉ lệ so với dải. Cổng này TRƯỢT ĐƯỢC — xem
         `AREA_MAX` / `BAND_SHARE_MAX`.

    Mọi thất bại đều trả về một `Nostrils` hợp lệ, không bao giờ ném.
    """
    shp = getattr(bgr, "shape", ())
    h, w = (int(shp[0]), int(shp[1])) if len(shp) >= 2 else (0, 0)

    def _fail() -> Nostrils:
        return Nostrils(shape=(max(h, 1), max(w, 1)), box=(), work={"l": None, "r": None},
                        findings={s: Finding(s, "none") for s in ("l", "r")})

    if h < 2 or w < 2 or face is None:
        return _fail()
    ipd = float(getattr(face, "ipd", float("nan")) or 0.0)
    if not np.isfinite(ipd) or ipd < 1.0:
        return _fail()

    prep = _prepare(bgr)
    if prep is None:
        return _fail()
    arr, div = prep

    nose_c = _nose_canonical(face)
    if nose_c is None:
        return _fail()

    # HỘP CẮT TRƯỚC, ĐỔI MÀU SAU. Xem ghi chú ở `_prepare` — thứ tự ngược lại tốn 573 ms ở 45 MP.
    geo = _work_geometry((h, w), face, nose_c)
    if geo is None:
        return _fail()
    x0, y0, x1, y1, scale, ow, oh = geo

    # THU NHỎ TRƯỚC, ĐỔI MÀU SAU. Ở kích thước xuất, mảnh cắt là ~2200×2200 px; `cvtColor` trên
    # đó tốn 40 ms còn trên lưới làm việc 160×160 thì gần như bằng 0. Kết quả không đổi vì phép
    # đo diễn ra hoàn toàn ở lưới làm việc.
    #
    # Thu nhỏ bằng INTER_AREA (trung bình vùng) chứ không phải INTER_LINEAR: ở tỉ lệ 1/10 (ảnh
    # xuất) linear lấy mẫu điểm và bỏ qua 9/10 số pixel, nên nhiễu và cả lỗ mũi nhỏ đều nhảy múa
    # theo vị trí lấy mẫu. AREA cho cùng một con số bất kể tỉ lệ — đó là điều kiện để preview và
    # export khớp nhau.
    sub = arr[y0:y1, x0:x1]
    if sub.size == 0:
        return _fail()
    try:
        sub = (np.ascontiguousarray(sub) if sub.dtype == np.uint8
               else np.ascontiguousarray(sub, dtype=np.float32))
        interp = cv2.INTER_AREA if (ow < sub.shape[1] or oh < sub.shape[0]) else cv2.INTER_LINEAR
        small = cv2.resize(sub, (ow, oh), interpolation=interp)
        if small.dtype != np.uint8 and not np.isfinite(small).all():
            # NaN/inf trong nguồn LAN RA khi lấy trung bình vùng: một pixel hỏng đầu độc cả ô
            # 14×14 ở tỉ lệ xuất, và sau `nan_to_num` nó thành một ô ĐEN — tức một lỗ mũi giả.
            # Nên phải dọn ở ĐỘ PHÂN GIẢI GỐC. Nhánh này chỉ chạy khi thật sự có dữ liệu hỏng,
            # nên đường đi thường ngày không phải trả giá cho nó.
            small = cv2.resize(np.nan_to_num(sub, nan=0.0, posinf=div, neginf=0.0),
                               (ow, oh), interpolation=interp)
    except cv2.error:
        return _fail()
    Lw = _to_L(small, div)
    if Lw is None or Lw.size == 0:
        return _fail()
    sx = ow / float(x1 - x0)
    sy = oh / float(y1 - y0)

    gu, gv = _grid(x0, y0, sx, sy, (oh, ow), face)

    # ── DẢI TÌM KIẾM ────────────────────────────────────────────────────────────────────────
    v_bot = float(nose_c[:, 1].max())
    hgt = v_bot - float(nose_c[:, 1].min())
    v_lo = v_bot - band_frac * hgt

    # Bán kính ở LƯỚI LÀM VIỆC: IPD tại đó là `ipd * scale`. MỌI bán kính từ đây trở xuống tính
    # theo `ipd_w`, không theo `face.ipd` — nhầm chỗ này là preview và export lệch nhau.
    ipd_w = max(ipd * scale, 1.0)

    poly_img = face.from_canonical(nose_c)
    poly_w = np.stack([(poly_img[:, 0] - x0) * sx, (poly_img[:, 1] - y0) * sy], axis=1)
    hull = np.zeros((oh, ow), np.uint8)
    cv2.fillPoly(hull, [np.round(poly_w).astype(np.int32)], 255)
    k = px(ipd_w, BAND_GROW, minimum=3)
    hull = cv2.dilate(hull, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k, k)))
    band = (hull > 0) & (gv >= v_lo)
    band_px = int(band.sum())

    findings: dict = {}
    per_side = {"l": np.zeros((oh, ow), np.float32), "r": np.zeros((oh, ow), np.float32)}
    box = (x0, y0, x1, y1)

    if band_px < MIN_BAND_PX:
        # Không đo nổi — KHÔNG đoán mò bằng trắc quang. Ở đây (và chỉ ở đây) mask hình học là
        # lựa chọn đúng: mặt nhỏ tới mức này thì một cục hơi rộng chẳng ai thấy, còn để trống
        # thì `blemish` có thể vá mất lỗ mũi.
        for s in ("l", "r"):
            if allow_prior:
                per_side[s] = (_prior_ellipse(gu, gv, face, s) *
                               (hull > 0).astype(np.float32)).astype(np.float32)
            findings[s] = Finding(s, "prior" if allow_prior else "none",
                                  area_ipd2=float(per_side[s].sum()) / (ipd_w ** 2))
        return _assemble(per_side, findings, (h, w), box, 0.0, band_px, scale, ipd_w,
                         feather_ipd)

    # ── NỀN CỤC BỘ + TOP-HAT ───────────────────────────────────────────────────────────────
    # GIỚI HẠN ĐÃ ĐO, CHƯA SỬA — đọc trước khi ai đó định "cải tiến" chỗ này.
    #
    # Phép đóng lấy giá trị LỚN NHẤT trong bán kính SE, nên một điểm LOÉ (mũi bóng dầu dưới đèn
    # vòng, khuyên mũi kim loại) đội nền lên trong cả một đĩa 0.16 IPD quanh nó. Hậu quả không
    # nằm ở chỗ loé mà ở NGƯỠNG: `d` tăng trên toàn đĩa đó → MAD của dải tăng → z của MỌI thứ
    # tụt. Đo trên ảnh mẫu 1:
    #     đĩa loé cứng 0.20 IPD, cách lỗ mũi 0.22 IPD  → sigma ×1.07, diện tích −7…−8%   (chịu được)
    #     thanh trắng L*100 vắt NGANG khe lỗ mũi        → sigma ×1.38, diện tích −30…−75% (hỏng)
    #
    # ĐÃ THỬ VÀ ĐÃ BỎ: chặn đầu sáng của `L` trước khi đóng, ngưỡng lấy từ chính dải. Không dùng
    # được, và lý do là một phép đo chứ không phải cảm tính — trong dải mũi dưới, độ tản bền
    # vững của L* là 11.2 / 11.2 / 17.7 / 14.7 L* trên bốn ảnh (dải này ôm cả cánh mũi ăn sáng
    # lẫn bóng lỗ mũi), nên L*100 chỉ nằm 1.3–2.8σ trên trung vị, TRONG KHI da sáng nhất đã đạt
    # 1.3–2.4σ. Hai phân bố chồng lên nhau: không tồn tại ngưỡng tách được điểm loé khỏi da ăn
    # sáng. Bản có chặn làm sigma của ảnh SẠCH tăng 2.93 → 3.72 và đỉnh z tụt 22.2 → 17.2 — tức
    # trả giá trên mọi tấm ảnh bình thường để chữa một ca dựng tay. Không đánh đổi như vậy.
    kse = px(ipd_w, se_ipd, minimum=3)
    se = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (kse, kse))
    bg = cv2.morphologyEx(Lw, cv2.MORPH_CLOSE, se, borderType=cv2.BORDER_REPLICATE)
    d = bg - Lw                                  # ≥ 0 theo định nghĩa của phép đóng

    ref = d[band]
    med = float(np.median(ref))
    sigma = float(1.4826 * np.median(np.abs(ref - med)))
    sigma = max(sigma, SIGMA_FLOOR)
    z = (d - med) / sigma

    # NỐI TRÊN CHÍNH z, TRƯỚC KHI LẤY NGƯỠNG. Một vật SÁNG vắt ngang lỗ (khuyên mũi, sợi tóc,
    # phản quang trên vành ướt) tạo một RÃNH z thấp cắt vùng tối làm đôi. Phép đóng trên z lấp
    # đúng cái rãnh đó (đóng = giãn rồi co, tức lấp khe THẤP) mà không nới rộng vùng.
    #
    # Thứ tự quan trọng. Bản đầu tiên đóng trên mask MỀM sau khi đã lấy ngưỡng, nên mỗi nửa phải
    # tự chứa một pixel lõi và tự vượt `AREA_MIN`; ca thanh sáng vắt ngang mất 75% diện tích
    # (0.00281 → 0.00071 IPD²). Đóng trên z thì cái lõi được khôi phục trước khi ngưỡng chạy.
    #
    # Bán kính 0.03 IPD nhỏ hơn nhiều so với khoảng cách tới nếp cánh mũi gần nhất (~0.2 IPD),
    # nên phép nối này không thể kéo nhầm thứ khác vào.
    kb = px(ipd_w, BRIDGE_IPD, minimum=3)
    z = cv2.morphologyEx(z, cv2.MORPH_CLOSE,
                         cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (kb, kb)),
                         borderType=cv2.BORDER_REPLICATE)

    # ── TRỄ: lõi vượt z_core, vành chảy xuống z_rim×z_core ─────────────────────────────────
    lo = z_rim * z_core
    soft = _smoothstep((z - lo) / max(z_core - lo, 1e-6)) * band
    core = (z >= z_core) & band

    n, lbl, stats, _ = cv2.connectedComponentsWithStats((soft > 0.0).astype(np.uint8), 8)

    kept = []
    for i in range(1, n):
        sel = lbl == i
        if not core[sel].any():                  # không có lõi → chỉ là bóng nông
            continue
        area = float(soft[sel].sum()) / (ipd_w ** 2)
        if area < AREA_MIN:
            continue
        if area > AREA_MAX or stats[i, cv2.CC_STAT_AREA] > BAND_SHARE_MAX * band_px:
            # Cả mảng mũi dưới sụp thành một vùng tối (tóc rủ, bóng bàn tay, ảnh cháy đen).
            # Không phải lỗ mũi — và đây là cổng TRƯỢT ĐƯỢC, xem `AREA_MAX`.
            continue
        kept.append((sel, area, float(gu[sel].mean()), float(gv[sel].mean()),
                     float(z[sel].max())))

    # ── GÁN BÊN ────────────────────────────────────────────────────────────────────────────
    # Hai lỗ mũi nằm hai phía của trụ mũi THEO ĐỊNH NGHĨA. Nên khi còn đúng hai ứng viên thì
    # cái có u nhỏ hơn là bên 'r', không cần biết trục giữa ở đâu — quy tắc này đúng không điều
    # kiện và không có tham số nào để chỉnh sai.
    #
    # Chỉ khi số ứng viên KHÁC 2 (một lỗ bị che, hoặc có thêm một hạt đinh tối) mới phải dùng
    # trục giữa. Trục giữa lấy TRUNG ĐIỂM HAI MÉP CÁNH MŨI đo từ landmark, không lấy u = 0
    # (trung điểm hai mắt): mặt quay 21° đẩy cả cái mũi lệch +0.10 IPD khỏi trục đó, và lúc ấy
    # cả hai lỗ mũi rơi về cùng một bên. Đo trên bốn ảnh: biên an toàn nhỏ nhất còn 0.127 IPD.
    sides = {"l": [], "r": []}
    if len(kept) == 2:
        a, b = sorted(kept, key=lambda p: p[2])
        sides["r"].append(a)
        sides["l"].append(b)
    else:
        u_mid = (float(nose_c[:, 0].max()) + float(nose_c[:, 0].min())) / 2.0
        for p in kept:
            sides["l" if p[2] >= u_mid else "r"].append(p)

    for s in ("l", "r"):
        parts = sides[s]
        if not parts:
            findings[s] = Finding(s, "none")
            continue
        m = np.zeros((oh, ow), np.float32)
        for sel, _, _, _, _ in parts:
            m[sel] = soft[sel]
        per_side[s] = m
        wsum = max(sum(p[1] for p in parts), 1e-9)
        findings[s] = Finding(
            s, "photometric",
            area_ipd2=float(m.sum()) / (ipd_w ** 2),
            centroid=(sum(p[1] * p[2] for p in parts) / wsum,
                      sum(p[1] * p[3] for p in parts) / wsum),
            peak_z=max(p[4] for p in parts),
            n_parts=len(parts))

    return _assemble(per_side, findings, (h, w), box, sigma, band_px, scale, ipd_w,
                     feather_ipd)


def _assemble(per_side, findings, shape, box, sigma, band_px, scale, ipd_w,
              feather_ipd) -> Nostrils:
    """
    Làm mềm biên Ở LƯỚI LÀM VIỆC rồi giao kết quả kèm hộp dán.

    Làm mềm ở đây chứ không ở kích thước ảnh: độ mềm khi đó là một TỈ LỆ của khuôn mặt, giống hệt
    nhau ở preview 1600 px và ở bản xuất 5464 px. Phóng mask về cỡ ảnh là việc LƯỜI — xem
    `Nostrils.side`.
    """
    kf = px(ipd_w, feather_ipd, minimum=3)
    work = {}
    for s in ("l", "r"):
        m = per_side[s]
        work[s] = (cv2.GaussianBlur(m, (kf, kf), 0, borderType=cv2.BORDER_REPLICATE)
                   if m.any() else None)
    return Nostrils(shape=shape, box=box, work=work, findings=findings, sigma=sigma,
                    band_px=band_px, work_scale=scale)


# =================================================================================================
# API cho các module tiêu thụ
# =================================================================================================


def _box_of(bgr, face) -> tuple | None:
    """Hộp cắt mà `detect` sẽ dùng, tính riêng để `cached` chỉ phải so sánh đúng vùng đó."""
    shp = getattr(bgr, "shape", ())
    if len(shp) < 2 or face is None:
        return None
    try:
        nose_c = _nose_canonical(face)
        if nose_c is None:
            return None
        geo = _work_geometry((int(shp[0]), int(shp[1])), face, nose_c)
    except Exception:
        return None
    return None if geo is None else (geo[0], geo[1], geo[2], geo[3])

#: Cache theo GIÁ TRỊ, không theo `id()`. Đây đúng là lỗi mà review tìm ra ở `blemish.py`:
#: `id()` của một đối tượng vừa bị thu hồi có thể được cấp lại cho đối tượng khác, và cache sẽ
#: trả kết quả CŨ mà không có gì báo.
_CACHE: "weakref.WeakKeyDictionary" = weakref.WeakKeyDictionary()

#: Trần kích thước mảnh cắt để còn đáng nhớ. Xem ghi chú trong `cached`.
_CACHE_MAX_BYTES = 8 << 20


def cached(bgr: np.ndarray, face: Face, cache=None, **kw) -> Nostrils:
    """
    `detect` có nhớ, khoá theo đối tượng cache của người gọi (thường là `masks.MaskCache`).

    Đây là việc PHỤ THUỘC ẢNH, không phụ thuộc slider — luật số 3 của dự án. Đo được 1.8–2.6 ms
    mỗi lần gọi, nhưng nhân với mỗi khung kéo slider thì vẫn là tiền.
    """
    if cache is None:
        return detect(bgr, face, **kw)

    # So sánh bằng `np.array_equal` chứ không bằng chữ ký lấy mẫu thưa — cùng lý do đã ghi ở
    # `blemish._detect_cached`: hai ảnh khác nhau có thể trùng chữ ký thưa, và hậu quả (mask
    # nằm sai chỗ) rất khó truy. Nhưng chỉ so sánh HỘP CẮT, không so cả ảnh: kết quả chỉ phụ
    # thuộc vùng đó, và ở 45 MP so cả ảnh là 500 MB memcmp cho một vùng 0.3% diện tích.
    box = _box_of(bgr, face)
    try:
        sub = bgr[box[1]:box[3], box[0]:box[2]] if box else bgr
    except Exception:
        return detect(bgr, face, **kw)

    # VÀ KHÔNG NHỚ KHI PHÉP SO SÁNH ĐẮT HƠN PHÉP TÍNH. Đo được: ở kích thước xuất, mảnh cắt là
    # 26 MB và một lần "trúng cache" tốn 62 ms trong khi tính lại chỉ 44 ms — cache khi đó là
    # một khoản LỖ, cộng thêm 26 MB giữ sống vô ích. Cache sinh ra cho lúc KÉO THANH TRƯỢT, và
    # lúc đó ảnh là proxy 1600 px với mảnh cắt ~1 MB (so sánh 0.1 ms, tính lại 3–5 ms).
    if getattr(sub, "nbytes", 0) > _CACHE_MAX_BYTES:
        return detect(bgr, face, **kw)
    key = (float(getattr(face, "ipd", 0.0)), float(getattr(face, "roll", 0.0)),
           tuple(np.asarray(face.center).ravel().tolist()) if face is not None else None,
           getattr(bgr, "shape", None), box, tuple(sorted(kw.items())))
    try:
        ent = _CACHE.get(cache)
        if ent is not None and ent[0] == key and np.array_equal(ent[1], sub):
            return ent[2]
    except TypeError:
        return detect(bgr, face, **kw)
    res = detect(bgr, face, **kw)
    try:
        _CACHE[cache] = (key, np.array(sub, copy=True), res)
    except TypeError:
        pass
    return res


def mask(bgr: np.ndarray, face: Face, side: str | None = None, *, cache=None, **kw) -> np.ndarray:
    """Mask mềm của lỗ mũi. `side` None = cả hai."""
    r = cached(bgr, face, cache, **kw)
    return r.mask if side is None else r.side(side)


def protect(bgr: np.ndarray, face: Face, *, grow: float = 0.02, strength: float = 1.0,
            cache=None, **kw) -> np.ndarray:
    """
    Mask BẢO VỆ — 1 ở nơi được phép xử lý, 0 ở lỗ mũi. Nhân thẳng vào mask của
    `blemish` / `freqsep` / `dodgeburn`.

    `grow` nới thêm một chút ra ngoài vành (theo IPD) vì ba bên tiêu thụ có bán kính tác dụng
    riêng: `freqsep` làm mịn với bán kính tới 0.09 IPD, nên một mask khít đúng mép lỗ vẫn để phép
    mịn với tay vào được vành. 0.02 IPD là nửa bề rộng vành đo được, đủ để chặn mà chưa tạo quầng.
    """
    r = cached(bgr, face, cache, **kw)
    st = float(np.clip(strength, 0.0, 1.0))
    out = np.ones(r.shape, np.float32)
    if r.empty or st <= 0 or not r.box:
        return out

    # Dựng thẳng từ mask LƯỚI LÀM VIỆC, không đi qua `r.mask`. Ở 45 MP mỗi mask cỡ ảnh là 180 MB
    # và `r.mask` phải dựng ba cái; ở đây chỉ ghi vào đúng hộp cắt (~0.3% diện tích khung).
    x0, y0, x1, y1 = r.box
    u = None
    for s in ("l", "r"):
        m = r.work.get(s)
        if m is None:
            continue
        u = m if u is None else np.maximum(u, m)
    if u is None:
        return out
    sub = np.clip(cv2.resize(u, (x1 - x0, y1 - y0), interpolation=cv2.INTER_LINEAR), 0.0, 1.0)
    if grow > 0:
        k = px(float(face.ipd), grow, minimum=3)
        sub = cv2.dilate(sub, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k, k)))
    out[y0:y1, x0:x1] = np.clip(1.0 - sub * st, 0.0, 1.0)
    return out


# =================================================================================================
# LÀM SẠCH VÙNG CÁNH MŨI — `blemish.nostril_cleanup`, tab Retouch (đợt 2, 02/08)
# =================================================================================================
#
# NGƯỜI DÙNG THẤY GÌ: quanh hai cánh mũi bớt mấy chấm đen, mấy vệt bẩn và cái nếp gấp bị bóng
# đè thành một đường đen; hai LỖ MŨI thì đen y như cũ.
#
# ------------------------------------------------------------------------------------------------
# CẢ FILE NÀY LÀ MỘT MASK "ĐỪNG ĐỘNG VÀO" — VÌ SAO GIỜ LẠI CÓ MỘT HÀM ĐỘNG VÀO
# ------------------------------------------------------------------------------------------------
# Không mâu thuẫn, vì hai vùng KHÁC NHAU và hàm này chưa bao giờ chạm vào vùng kia:
#
#     lỗ mũi (mask `r.mask`)   ← ĐỪNG ĐỘNG. Đó là cái tạo ra chiều sâu của mũi trong ảnh 2D.
#     vành quanh lỗ            ← chính là chỗ khuyết điểm sống, và là chỗ hàm này làm việc.
#
# Vành = nở mask lỗ ra `CLEAN_BAND` IPD rồi TRỪ ĐI chính mask lỗ (đã nở nhẹ `CLEAN_KEEP` để chừa
# vành chuyển tiếp thật). Nhờ phép trừ đó, thanh trượt kéo hết cỡ vẫn KHÔNG nâng được một pixel
# nào trong lỗ — không phải nhờ một trần, mà nhờ giá đỡ bằng 0 ở đó.
#
# ------------------------------------------------------------------------------------------------
# HAI THÀNH PHẦN, VÀ VÌ SAO PHẢI TÁCH RA HAI
# ------------------------------------------------------------------------------------------------
# 1. CHẤM/SỢI TỐI HẸP — black top-hat, cùng phép mà `makeup.lip_flakes` dùng cho vảy môi, chỉ
#    ngược chiều. Nó lấy ra thứ TỐI HƠN lân cận VÀ HẸP HƠN kernel: đúng định nghĩa hình thái của
#    một chấm đen, một đầu sợi lông mũi ló ra, một hạt bụi. Bóng đổ của cánh mũi rộng gấp nhiều
#    lần kernel nên KHÔNG lọt vào phép trừ này — nó là việc của thành phần 2.
#
# 2. BÓNG ĐỔ RỘNG — kéo về mức tham chiếu đo trên chính da mũi quanh đó (phân vị `CLEAN_REF_PCT`),
#    cùng khuôn mẫu với `skintone.dark_circles`. Hệ số RIÊNG và THẤP (`CLEAN_SHADOW` = 0.30):
#    bóng ở nếp cánh mũi là một phần của khối cái mũi, xoá bằng tay với chấm đen là làm bẹt mũi —
#    đúng lỗi mà toàn bộ đầu file này dựng lên để tránh. Người dùng cần nó MỜ ĐI, không cần nó
#    biến mất.
#
# Cả hai đi qua `_soft_cap`: không có trần thì một chấm đen đậm bị nâng vọt lên thành một CHẤM
# SÁNG ngay chỗ vừa có chấm tối — đổi một khuyết điểm lấy một khuyết điểm khác, chỉ khác dấu.
#
# ------------------------------------------------------------------------------------------------
# CHỈ SỬA L*, KHÔNG SỬA a*/b*
# ------------------------------------------------------------------------------------------------
# Vùng cánh mũi là vùng ĐỎ NHẤT khuôn mặt trên gần như mọi khuôn mặt, và cái đỏ đó là việc của
# `skintone.unify` (kéo a*/b* về trung vị) chứ không phải của một thanh "làm sạch". Hai thanh cùng
# kéo a* ở cùng một chỗ là hai thanh cãi nhau, và người dùng không có cách nào biết thanh nào đang
# thắng.

#: Bề rộng vành làm việc tính từ MÉP lỗ mũi ra ngoài, theo IPD. Nếp gấp cánh mũi đo được nằm cách
#: mép lỗ 0.03–0.09 IPD (bốn ảnh mẫu, xem `BAND_FRAC` ở đầu file cho cách đo vùng mũi dưới), nên
#: 0.11 phủ trọn nó với lề. Rộng hơn nữa là bắt đầu ăn sang má và nhân trung — hai vùng đã có
#: `blemish` và `freqsep` lo, và chồng hai phép lên một chỗ là hai phép cãi nhau.
CLEAN_BAND = 0.11

#: Chừa thêm bao nhiêu quanh mép lỗ trước khi bắt đầu vành, theo IPD. Vành chuyển tiếp da→bóng→lỗ
#: là một dải THẬT (xem điểm 2 ở đầu file); nâng sáng vào đó là làm mờ chính cái mép lỗ mũi. Bằng
#: đúng `grow` mặc định của `protect` — cùng một vành, cùng một lý do.
CLEAN_KEEP = 0.02

#: Bề ngang lớn nhất của một CHẤM/SỢI được coi là bẩn, theo IPD. Top-hat với kernel cỡ này chỉ bắt
#: cấu trúc HẸP HƠN nó. 0.022 ≈ 4 px ở lưới làm việc `WORK_IPD` = 160 — cỡ một chấm đen hay một
#: đầu sợi lông mũi; nếp gấp cánh mũi (0.03–0.09 IPD, tức 5–14 px) nằm ngoài và đi vào thành phần
#: bóng rộng, đúng chỗ của nó.
CLEAN_SCALE = 0.022

#: Trần mềm của phần L* được nâng mỗi pixel. 8.0 vì độ sâu top-hat đo được của một chấm bẩn nằm
#: dưới mức đó; sâu hơn 8 L* trong vành này thì đó là mép lỗ mũi lọt vào, và nâng đủ chỗ đó là
#: vẽ một vệt sáng đè lên mép lỗ.
CLEAN_CAP = 8.0

#: Trần cường độ: thanh trượt 100 chỉ bù 80% biên độ đo được. Cùng lệ với `shine_max` của skintone
#: và `makeup_flake_max` — chừa lại một phần là điều kiện để chỗ đó còn ra chất da chứ không thành
#: một mảng nhựa nhẵn.
CLEAN_MAX = 0.80

#: Hệ số của thành phần BÓNG RỘNG so với thành phần chấm hẹp. Thấp có chủ ý — xem khối ghi chú.
CLEAN_SHADOW = 0.30

#: Phân vị L* của da quanh vành, dùng làm mức tham chiếu cho thành phần bóng rộng. 65 chứ không
#: phải 50: kéo về trung vị của một vành mà quá nửa diện tích ĐANG nằm trong bóng thì mức đích
#: cũng bị bóng kéo xuống, và thanh trượt gần như không làm gì.
CLEAN_REF_PCT = 65.0

#: Bán kính tách lớp low-frequency cho thành phần bóng rộng, theo IPD. Bóng là cấu trúc CỠ LỚN;
#: đo trên ảnh đầy đủ là nâng cả nhiễu lẫn đáy lỗ chân lông lên theo — cùng bài học đã ghi ở
#: `skintone` cho `radiance_radius`.
CLEAN_SHADOW_RADIUS = 0.045

#: Làm mềm biên vành trước khi dùng. Vành có mép trong (giáp lỗ) và mép ngoài (giáp má); cả hai
#: đều phải tắt dần, nếu không thanh trượt vẽ ra một cái vòng khuyên nhìn thấy được.
CLEAN_FEATHER = 0.020


def band(bgr: np.ndarray, face: Face, *, cache=None, **kw) -> np.ndarray:
    """
    Vành làm việc quanh hai lỗ mũi — 1 ở chỗ được làm sạch, 0 ở lỗ mũi và ở ngoài vành.

    Phơi ra riêng để đo được và để UI vẽ overlay được, cùng lệ với `skintone.shine_map`. Rỗng
    (toàn 0) khi `detect` không thấy lỗ mũi nào — người gọi phải trả ảnh nguyên vẹn ở ca đó chứ
    KHÔNG được đoán một vị trí, xem điểm 1 và 3 ở đầu file.
    """
    r = cached(bgr, face, cache, **kw)
    out = np.zeros(r.shape, np.float32)
    if r.empty or not r.box:
        return out

    ipd = float(face.ipd)
    x0, y0, x1, y1 = r.box
    u = None
    for s in ("l", "r"):
        m = r.work.get(s)
        if m is not None:
            u = m if u is None else np.maximum(u, m)
    if u is None:
        return out

    hole = np.clip(cv2.resize(u, (x1 - x0, y1 - y0), interpolation=cv2.INTER_LINEAR), 0.0, 1.0)
    grow = cv2.dilate(hole, cv2.getStructuringElement(
        cv2.MORPH_ELLIPSE, (px(ipd, CLEAN_BAND, minimum=3),) * 2))
    keep = cv2.dilate(hole, cv2.getStructuringElement(
        cv2.MORPH_ELLIPSE, (px(ipd, CLEAN_KEEP, minimum=3),) * 2))
    ring = np.clip(grow - keep, 0.0, 1.0)

    # `_box_of` chỉ bao dải tìm kiếm quanh mũi, mà vành nở ra `CLEAN_BAND` có thể vượt mép hộp.
    # Ghi vào một mảng cỡ ảnh rồi mới feather: feather TRONG hộp rồi dán ra là để lại một cạnh
    # cứng đúng ở mép hộp — một đường thẳng chạy ngang má, đúng loại lỗi mà `fs_crop_pad` của
    # pipeline sinh ra để tránh.
    out[y0:y1, x0:x1] = ring
    out = feather(out, px(ipd, CLEAN_FEATHER, minimum=3))
    # NHÂN LẠI (1 − lỗ) SAU KHI LÀM MỀM, và đây không phải thắt lưng-quần lửng: phép làm mềm
    # ngay trên bôi ngược VÀO trong, nên vành hở ra 0.02–0.04 alpha ngay tại mép lỗ. Đo trước
    # khi có dòng này (bốn ảnh, thanh trượt 100): Δ trong lỗ 1.84 · 2.84 · 3.23 · 3.97 /255.
    # Nhỏ, nhưng nó là đúng thứ cả file này tồn tại để chặn, và "nhỏ" không phải một hợp đồng.
    # Nhân với mask lỗ MỀM chứ không với bản nhị phân — nhân bản cứng là dựng lại một viền sắc
    # ngay chỗ vừa bỏ công làm mềm.
    out[y0:y1, x0:x1] *= (1.0 - hole)
    return np.clip(out, 0.0, 1.0)


def cleanup(bgr: np.ndarray, face: Face, amount, t=None, mc=None, **kw) -> np.ndarray:
    """
    Làm sạch vành quanh hai lỗ mũi. `amount` 0..100 — 0 ⇒ trả ĐÚNG mảng vào, không copy.

    `mc` là `masks.MaskCache` (hoặc bất cứ đối tượng nào dùng làm khoá cache cho `cached`) và
    được dùng cho CẢ HAI việc: nhớ kết quả `detect`, và lấy `mc.skin` để phép nâng sáng không
    tràn ra tóc/áo/phông lọt vào rìa vành. Thiếu `mc` thì hàm vẫn chạy đúng, chỉ chậm hơn và
    không có lá chắn da — đủ cho bộ kiểm và cho lời gọi trần.

    `t` chỉ để tương thích chữ ký với các stage khác; mọi hằng của phép này còn là hằng nội bộ
    (xem khối ghi chú ở trên) nên nó chưa đọc một núm nào.
    """
    # `core.norm` chứ không phải `np.clip` tay: một preset chép tay mang `NaN` đi lọt qua mọi
    # phép kẹp và ra tận ảnh — bài học đã trả giá, xem docstring của `norm`.
    a = norm(amount)
    if a <= 0.0:
        return bgr

    ring = band(bgr, face, cache=mc, **kw)
    if float(ring.max(initial=0.0)) <= 1e-4:
        return bgr
    skin = getattr(mc, "skin", None)
    if skin is not None and getattr(skin, "shape", None) == ring.shape:
        ring = ring * np.asarray(skin, np.float32)
        if float(ring.max(initial=0.0)) <= 1e-4:
            return bgr

    ipd = float(face.ipd)
    # `core.to_lab` chứ không phải `cv2.cvtColor` trần: nó chia mảnh và chạy song song
    # (`core.pmap`), thứ có nghĩa ở khổ xuất. Chiều về thì gọi cvtColor thẳng vì ta chỉ ghi lại
    # đúng các pixel có việc — cùng khuôn mẫu với `makeup.lip_flakes`.
    lab = to_lab(bgr)
    L = lab[:, :, 0]

    # ── 1. chấm/sợi tối HẸP ──────────────────────────────────────────────────────────────
    k = px(ipd, CLEAN_SCALE, minimum=3)
    el = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k, k))
    spec = _soft(cv2.morphologyEx(L, cv2.MORPH_BLACKHAT, el), CLEAN_CAP)

    # ── 2. bóng đổ RỘNG ──────────────────────────────────────────────────────────────────
    L_low = blur(L, px(ipd, CLEAN_SHADOW_RADIUS, minimum=3))
    sel = L_low[ring > 0.5]
    if sel.size < 32:
        sel = L_low[ring > 0.05]
    shadow = np.zeros_like(L)
    if sel.size:
        ref = float(np.percentile(sel, CLEAN_REF_PCT))
        shadow = _soft(ref - L_low, CLEAN_CAP) * CLEAN_SHADOW

    lift = (spec + shadow) * (a * CLEAN_MAX) * ring
    out_lab = lab.copy()
    out_lab[:, :, 0] = L + lift

    touched = lift > 1e-5
    if not touched.any():
        return bgr
    conv = cv2.cvtColor(out_lab, cv2.COLOR_Lab2BGR)
    out = bgr.copy()
    out[touched] = np.clip(conv[touched], 0.0, 1.0)
    return out


def _soft(d: np.ndarray, cap: float) -> np.ndarray:
    """Trần MỀM — xem `skintone._soft_cap`, cùng công thức và cùng lý do (không có đường gãy)."""
    c = max(float(cap), 1e-6)
    return (c * (1.0 - np.exp(-np.maximum(d, 0.0) / c))).astype(np.float32)
