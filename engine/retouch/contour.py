"""
Bốn loại đường viền khuôn mặt — TÁCH BẠCH, không trộn.

=================================================================================================
VÌ SAO FILE NÀY TỒN TẠI
=================================================================================================
Overlay cũ vẽ MỘT đường và gọi nó là "viền mặt". Người dùng nhìn ảnh thật rồi nói đúng ba điều:

    "Viền mặt còn bị hở ở mép phải của khuôn mặt trong ảnh."
    "Viền phía trên trán chưa bám đúng vùng mặt/hairline."
    "Một số đường đang thể hiện contour giải phẫu nhưng lại dễ bị hiểu như biên da thật."

Câu thứ ba là gốc rễ của hai câu đầu. `FACE_LANDMARKS_FACE_OVAL` của MediaPipe KHÔNG PHẢI biên
da nhìn thấy — nó là một vòng landmark trên bề mặt sọ, chạy NGANG QUA trán ở đâu đó dưới chân
tóc, và ở mặt nghiêng thì nửa xa camera của nó nằm SAU đường bao nhìn thấy. Vẽ nó bằng cùng một
nét với biên da là hứa một điều mà nó không giữ được, nên nó luôn "hở" hoặc "không bám".

ĐO ĐƯỢC trên 4 ảnh demo (bàn đo `bench/do_contour.py`): khoảng cách giữa oval giải phẫu và biên da THẬT trung
bình 4.6% bề rộng mặt, p95 12.6%, và ở đỉnh trán lên tới 20%+. Đó không phải sai số cần vặn cho
nhỏ lại — đó là HAI ĐƯỜNG KHÁC NHAU. File này trả về cả bốn, mỗi đường nói rõ nó là gì:

    1. ANATOMICAL_OVAL  cấu trúc giải phẫu từ face mesh. KHÔNG phải biên da, KHÔNG phải hairline.
    2. VISIBLE_SKIN     biên da THỰC SỰ nhìn thấy — đã loại tóc, tay, kính, sản phẩm che mặt.
                        Đây là đường duy nhất dùng được để kiểm mask và đo rò rỉ.
    3. HAIRLINE         ranh giới trán/tóc, lấy từ GIAO của mask da và mask tóc. Không có một
                        landmark nào tham gia — xem `_classify`.
    4. ESTIMATED_FULL   viền hoàn chỉnh ước lượng khi mặt bị che. Từng ĐOẠN mang cờ `visible` và
                        confidence riêng, nên người dùng phân biệt được chỗ đo được với chỗ đoán.

=================================================================================================
FUSION — VÌ SAO KHÔNG DÙNG RIÊNG MESH HAY RIÊNG SEGMENTATION
=================================================================================================
Không nguồn nào tự đủ, và chúng hỏng theo những kiểu KHÁC nhau, nên hợp lại thì bù được:

    nguồn                     mạnh                             hỏng ở đâu
    ─────────────────────────────────────────────────────────────────────────────────────────
    face mesh (478 mốc)       hình dạng, hàm, cằm, tư thế       trán (cắt ngang), nửa xa camera
    EasyPortrait (1024)       biên SẮC, tách đúng sợi tóc rủ    gộp cổ + tay + ngực vào một lớp
    MediaPipe multiclass      tách được face / body / hair      lưới 256, biên thô, liếm vào tóc

Cách hợp: EasyPortrait cho VỊ TRÍ biên (nó sắc nhất), MediaPipe cho NGỮ NGHĨA (đây là mặt hay là
cổ/tay/tóc), face mesh cho HÌNH DẠNG TIÊN NGHIỆM khi hai model kia bị che. Cụ thể:

    m(x) = [P_ep(da) + P_ep(mắt,mày,môi,răng)] × gate(P_mp(face), P_mp(body))

Số hạng thứ hai của ngoặc vuông là bắt buộc: EasyPortrait coi mắt/mày/môi là lớp RIÊNG, không
phải da, nên thiếu nó thì hai hốc mắt và cái miệng thành "ngoài mặt" và mọi tia bắn qua đó dừng
sai chỗ. `gate` là thứ cắt cổ ra khỏi cằm — EasyPortrait một mình không làm được vì cổ và mặt
cùng lớp `skin`.

=================================================================================================
KHÔNG GIAN THAM SỐ HOÁ — TIA TỪ TÂM, ĐƠN VỊ IPD
=================================================================================================
Cả bốn đường dùng CHUNG một lưới góc trong hệ mặt-chuẩn (`Face.to_canonical`: gốc ở trung điểm
hai mắt, đã khử roll, đơn vị = IPD). Mỗi đường là một hàm r(θ). Lợi ích không phải cho gọn:

  · SO ĐƯỢC. "Oval giải phẫu lệch bao nhiêu so với biên da" là phép trừ theo từng θ, không phải
    bài toán khớp hai đa giác.
  · KHÔNG MIRROR. Bán kính của mỗi bên đo riêng từ dữ liệu của chính bên đó. Yêu cầu "mặt nghiêng:
    bên gần và bên xa camera KHÔNG được dùng cùng bán kính" được thoả theo cấu trúc, không phải
    theo một nhánh `if`.
  · SẴN CHO TEMPORAL. Hai khung liên tiếp trộn được bằng trung bình trượt trên chính r(θ) — cùng
    θ, cùng đơn vị, khác khung hình. Ảnh tĩnh không cần nên chưa có hàm nào làm việc đó.

Tia đòi vùng phải SAO-LỒI quanh gốc. ĐÃ KIỂM trên cả 4 ảnh: oval mesh sao-lồi quanh trọng tâm
của chính nó (bàn đo in ra `star=True`). Gốc tia là trọng tâm oval chứ không phải tâm mắt, vì
tâm mắt nằm lệch lên trên và tia xuống cằm sẽ quét quá xiên.

=================================================================================================
TRÁI VÀ PHẢI — GHI RÕ Ở MỌI CHỖ TRẢ VỀ
=================================================================================================
`subject_left` = bên trái CỦA NGƯỜI ĐƯỢC CHỤP = u DƯƠNG trong `to_canonical` (đo được: landmark
473, tâm mống mắt LEFT của MediaPipe, cho u = +0.500 trên cả 4 ảnh). Trên ảnh KHÔNG lật, bên đó
hiện ở nửa PHẢI khung hình. Vì vậy mọi trường trả về đều có tên đầy đủ `subject_left` /
`subject_right` / `image_left` / `image_right` — KHÔNG có `_l` / `_r` trần trong file này.

QUY ƯỚC z (đo được, không phải suy đoán): z ÂM = GẦN camera. Đầu mũi (mốc 1) cho z = −82…−152,
hai tai (454 / 234) cho z = +101…+347. Nhờ đó `_pose_confidence` biết bên nào đang quay đi.
=================================================================================================
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Iterable, Sequence

import cv2
import numpy as np

# --------------------------------------------------------------------------------------
# Hằng số — TẤT CẢ theo IPD, không có pixel tuyệt đối (luật repo 1)
# --------------------------------------------------------------------------------------

#: Số tia. 192 tia ≈ 1.9° mỗi tia; ở bề rộng mặt ~2 IPD thì hai tia cạnh nhau cách nhau ~0.03
#: IPD trên viền, tức dưới nửa bề rộng một sợi tóc dày. Tăng nữa chỉ tốn thời gian.
N_RAYS = 192

#: Khoảng bán kính quét, đơn vị IPD. Trần 2.4 vì oval mesh đo được max 1.58 IPD, và chân tóc ở
#: trán còn cao hơn oval; 2.4 chừa biên cho trán cao mà vẫn không quét tới vai.
R_MIN, R_MAX = 0.18, 2.4

#: Bước quét dọc tia. 0.0025 IPD = 0.7 px ở ipd 290 (ảnh demo lớn nhất) — dưới một pixel, nên
#: điểm cắt tìm được đã đúng tới mức nội suy tuyến tính có nghĩa.
R_STEP = 0.0025

#: Một khoảng "ngoài mặt" NGẮN HƠN thế này dọc tia thì KHÔNG được coi là biên ngoài — nó là một
#: cái LỖ, không phải mép. Sợi tóc rủ qua trán rộng ~0.02–0.05 IPD; ngón tay rộng ~0.4 IPD. Con
#: số 0.08 nằm giữa hai thang đó và không được vặn theo ảnh nào cả.
MIN_OUTSIDE_RUN = 0.08

#: Khoảng lùi/tiến quanh điểm cắt để đọc "trong là gì, ngoài là gì" và đo độ dứt khoát của biên.
PROBE_STEP = 0.05

#: Dưới tỉ lệ này so với bán kính giải phẫu thì một mép do tay/vật thể tạo ra được coi là CHE
#: KHUẤT chứ không phải viền mặt thật. 0.80 = mất từ 1/5 bán kính trở lên.
OCCLUSION_RATIO = 0.80

#: Bề rộng GÓC của phép đóng hình thái trên r(θ). Một vết lõm HẸP HƠN thế này là vật che, không
#: phải hình dạng mặt. Thang đo lấy từ vật thể thật: một búi tóc rủ qua trán chiếm 10–25° cung
#: nhìn từ tâm mặt, một bàn tay đỡ cằm chiếm 40°+. Đóng ở 18° bắc qua búi tóc mà không bắc qua
#: bàn tay — và đó đúng là điều mong muốn, vì bàn tay đã bị bắt bởi `OCCLUSION_RATIO`.
ANGULAR_CLOSE_DEG = 18.0

#: Lõm sâu hơn 12% so với bán kính đã đóng thì tính là XÂM LẤN. Hai ngưỡng (sâu và hẹp) phải
#: cùng thoả, nên một khuôn mặt gầy có cung lõm rộng không bị bắt nhầm.
INTRUSION_RATIO = 0.88

#: Bề rộng nhân làm trơn hệ số hiệu chỉnh bán kính khi ước lượng phần bị che, tính bằng độ.
#: Rộng vì nó phải BẮC QUA khoảng trống — một bàn tay che góc hàm chiếm 30–50° cung.
SMOOTH_SIGMA_DEG = 22.0

#: Làm trơn ĐƯỜNG estimated_full sau khi ghép đo-với-ước-lượng, tính bằng độ. Khác với
#: SMOOTH_SIGMA_DEG (làm trơn HỆ SỐ hiệu chỉnh để bắc qua vùng che, cần rộng), cái này làm trơn
#: chính r(θ) đầu ra: số đo per-tia thừa hưởng răng cưa của mask segmentation, và một đường
#: khung mặt răng cưa là thứ người dùng gọi đích danh là "zigzag quá nhiều". 3° trên lưới 192
#: tia ≈ ±1.6 tia — đủ giết răng cưa pixel, chưa đủ bo mất góc hàm thật (~30° cung).
EST_SMOOTH_SIGMA_DEG = 3.0

#: Mép CHÂN TÓC chỉ đáng tin khi nó nằm NGOÀI hình giải phẫu (chân tóc trán/ mai thật). Một mép
#: tóc ăn SÂU vào trong oval là TÓC ĐÈ LÊN MẶT — lọn tóc rủ che má — và biên da dừng ở mép lọn
#: tóc đó KHÔNG phải hình dạng khuôn mặt. Phản hồi thật: "do tóc cắt 1 phần mặt nên detect
#: thiếu". Dưới 92%% bán kính giải phẫu thì coi là tóc che → ước lượng lại bằng hình oval nhân
#: hệ số, y như vùng bị tay che. (Rãnh HẸP đã có INTRUSION_RATIO bắt; ngưỡng này bắt cung RỘNG.)
HAIR_TRUST_RATIO = 0.92

#: Làm trơn đường bao ngoài cùng `face_boundary`. Nhẹ hơn nữa vì đầu vào của nó đã trơn.
BOUNDARY_SMOOTH_SIGMA_DEG = 2.0

#: KẸP hệ số lấp cho cung KHÔNG đo được (tóc/tay/vật che). Hệ số hiệu chỉnh `ratio_s` nội suy
#: từ các cung đo được, mà cung đo được ở mặt nghiêng có silhouette má xa NẰM NGOÀI oval
#: (ratio > 1) — để hệ số đó tràn sang cung bị che là đường ước lượng PHÌNH ra ngoài mặt, lấn
#: vào khối tóc ("lưới bao phủ... thừa, check phần tôi khoanh đỏ"). Cung bị che không có số đo
#: nên khiêm tốn là đúng: bám sát hình giải phẫu, chỉ cho phép xê dịch ±4%.
RATIO_FILL_LO, RATIO_FILL_HI = 0.97, 1.04

#: Thang giảm confidence theo tư thế. Đọc là: một đỉnh nằm SÂU 1 IPD phía sau trung vị của oval,
#: trên khuôn mặt quay 90°, mất một nửa confidence. Không hiệu chỉnh theo ảnh nào.
POSE_WRAP_WEIGHT = 0.5

#: Hai model lệch nhau bao nhiêu IPD thì confidence đồng thuận rơi về 1/e.
AGREE_TAU = 0.05

# --------------------------------------------------------------------------------------
# Phân loại
# --------------------------------------------------------------------------------------

#: Bốn LOẠI đường. Đây là khoá công khai, UI và test dựa vào chuỗi này.
KIND_ANATOMICAL = "anatomical_oval"
KIND_VISIBLE = "visible_skin"
KIND_HAIRLINE = "hairline"
KIND_ESTIMATED = "estimated_full"
#: Đường bao NGOÀI CÙNG của khuôn mặt: hợp (max theo tia) của oval giải phẫu và khung ước
#: lượng, làm trơn. Bất biến của nó — thứ hai đường kia KHÔNG hứa — là ÔM TRỌN khuôn mặt ở mọi
#: tư thế: mặt nghiêng thì má xa lấy theo silhouette đo được (oval giải phẫu nằm sau), vùng bị
#: tóc/vật che thì lấy theo hình giải phẫu (đường đo được bị cụt). Sinh ra từ phản hồi thật:
#: "line màu cam không ôm trọn được khuôn mặt" ở ảnh nghiêng.
KIND_BOUNDARY = "face_boundary"
KINDS = (KIND_ANATOMICAL, KIND_VISIBLE, KIND_HAIRLINE, KIND_ESTIMATED, KIND_BOUNDARY)

#: Cái gì nằm NGAY BÊN NGOÀI biên da tại mỗi tia. Đây là thứ khiến "biên da" có nghĩa khác nhau
#: ở từng cung, và là lý do confidence không thể là một con số duy nhất cho cả đường.
EDGE_SILHOUETTE = "silhouette"      # ngoài là NỀN — mép thật, có cạnh sáng-tối, đáng tin nhất
EDGE_HAIRLINE = "hairline"          # ngoài là TÓC — chân tóc; mềm vì tóc con
EDGE_JAW_NECK = "jaw_neck"          # ngoài là DA THÂN (cổ) và bán kính khớp giải phẫu — ranh
                                    # giới mặt/cổ, KHÔNG có cạnh sáng-tối nào để bám
EDGE_OCCLUDED_SKIN = "occluded_skin"      # ngoài là da thân và bán kính CỤT — bàn tay che
EDGE_OCCLUDED_OBJECT = "occluded_object"  # ngoài không phải da/tóc và bán kính CỤT — kính, sản
                                          # phẩm, tóc giả, khăn
EDGE_UNKNOWN = "unknown"            # không tìm được điểm cắt nào

#: Confidence RIÊNG của từng loại mép, trước khi nhân với tư thế và độ đồng thuận. Đây là mức
#: tin cậy VỀ NGUYÊN TẮC: một mép giáp nền có cạnh ảnh thật để kiểm chứng, một ranh giới mặt/cổ
#: thì không có gì để kiểm chứng cả, còn chỗ bị tay che thì con số trả về là suy đoán.
EDGE_CONFIDENCE = {
    EDGE_SILHOUETTE: 1.00,
    EDGE_HAIRLINE: 0.85,
    EDGE_JAW_NECK: 0.60,
    EDGE_OCCLUDED_SKIN: 0.15,
    EDGE_OCCLUDED_OBJECT: 0.15,
    EDGE_UNKNOWN: 0.05,
}

#: Mép nào được coi là ĐO ĐƯỢC (đưa thẳng vào `estimated_full`), mép nào phải ước lượng lại.
TRUSTED_EDGES = (EDGE_SILHOUETTE, EDGE_HAIRLINE, EDGE_JAW_NECK)

# --------------------------------------------------------------------------------------
# Màu — XUẤT KHẨU ĐƯỢC, legend sinh từ chính bảng này
# --------------------------------------------------------------------------------------

#: Màu RGB 0..255 cho từng loại đường. `render()` và `legend_entries()` đọc CHUNG bảng này, nên
#: đổi một màu ở đây là đổi cả hình lẫn chú thích — không có chỗ nào chép tay màu ra nữa.
#: Chọn theo hai ràng buộc: (a) phân biệt được khi in đen trắng nhờ khác hẳn độ sáng, (b) không
#: trùng tông da và tông tóc nâu/đen của ảnh chân dung.
CONTOUR_COLORS_RGB: dict[str, tuple[int, int, int]] = {
    KIND_ANATOMICAL: (158, 158, 158),  # xám — cấu trúc nội bộ, nhường hổ phách cho đường bao
    KIND_VISIBLE: (0, 229, 118),       # lục — biên da thật
    KIND_HAIRLINE: (0, 176, 255),      # lam — chân tóc
    KIND_ESTIMATED: (34, 211, 238),    # cyan — khung mặt skin-aware chính
    KIND_BOUNDARY: (255, 196, 0),      # hổ phách — đường bao ôm trọn mặt, lớp mặc định của UI
}

#: Nhãn chú thích, cũng là nguồn duy nhất. Ghi thẳng "KHÔNG phải biên da" vào legend, vì đúng
#: chỗ đó là chỗ người dùng hiểu nhầm.
CONTOUR_LABELS: dict[str, str] = {
    KIND_ANATOMICAL: "anatomical oval (mesh) - NOT visible skin",
    KIND_VISIBLE: "visible skin boundary (measured)",
    KIND_HAIRLINE: "hairline (skin x hair)",
    KIND_ESTIMATED: "skin-aware face frame (dashed = estimated)",
    KIND_BOUNDARY: "face boundary (always encloses the face)",
}


#: MÔ TẢ ĐI KÈM DỮ LIỆU, không chỉ nằm trong docstring. `Contour.as_dict()` gắn đúng dòng của
#: loại mình vào trường `note`, nên UI nào hiển thị đường cũng cầm sẵn câu giải thích — và câu
#: hiểu nhầm mà người dùng đã nói ra ("đường giải phẫu bị hiểu như biên da") không lặp lại được
#: chỉ vì người viết UI chưa đọc file này.
KIND_DOC: dict[str, str] = {
    KIND_ANATOMICAL:
        "Vòng landmark FACE_OVAL của MediaPipe, tham số hoá lại theo tia. ĐÂY LÀ CẤU TRÚC GIẢI "
        "PHẪU, KHÔNG PHẢI BIÊN DA NHÌN THẤY VÀ KHÔNG PHẢI CHÂN TÓC: nó chạy ngang qua trán ở "
        "dưới chân tóc, và ở mặt nghiêng thì nửa xa camera của nó nằm SAU đường bao nhìn thấy. "
        "Đo trên 4 ảnh demo: lệch khỏi biên da trung bình 4.0% bề rộng mặt, p95 14.4%, tối đa "
        "21%. Dùng nó làm hình dạng tiên nghiệm thì đúng; dùng nó để kiểm mask là sai.",
    KIND_VISIBLE:
        "Biên da THỰC SỰ nhìn thấy, đo từ face parsing + segmentation. Đã loại tóc (kể cả sợi "
        "rủ qua trán), tay, kính, sản phẩm che mặt, và đã tách cổ khỏi cằm. Đây là đường DUY "
        "NHẤT dùng được để kiểm mask và đo rò rỉ.",
    KIND_HAIRLINE:
        "Ranh giới da/tóc, lấy từ GIAO của mask da và mask tóc. Không có landmark nào tham gia. "
        "Là các đoạn MỞ, không phải một vòng kín: một búi tóc rủ cắt nó thành nhiều mảnh.",
    KIND_ESTIMATED:
        "Viền hoàn chỉnh ước lượng. Đỉnh có visible=True là SỐ ĐO; visible=False là ƯỚC LƯỢNG "
        "từ hình dạng giải phẫu nhân hệ số hiệu chỉnh đo được ở các cung tin được. Mỗi đoạn "
        "mang confidence riêng — đừng đọc một con số trung bình cho cả đường.",
    KIND_BOUNDARY:
        "Đường bao NGOÀI CÙNG: max(oval giải phẫu, khung ước lượng) theo tia, làm trơn. Bất "
        "biến: ôm trọn khuôn mặt ở mọi tư thế — má xa camera theo silhouette đo được, vùng bị "
        "tóc/vật che theo hình giải phẫu. Dùng làm khung hiển thị chính và làm biên ngoài cho "
        "các hiệu ứng vùng-mặt; KHÔNG dùng để kiểm mask (việc của visible_skin).",
}


def legend_entries() -> list[tuple[str, str, tuple[int, int, int], bool]]:
    """
    Chú thích sinh từ `CONTOUR_COLORS_RGB` + `CONTOUR_LABELS`, không viết tay.

    Trả `(kind, label, rgb, dashed)`. `dashed` = True nghĩa là loại đó vẽ nét đứt ở phần ƯỚC
    LƯỢNG — hiện chỉ `estimated_full`.
    """
    return [(k, CONTOUR_LABELS[k], CONTOUR_COLORS_RGB[k], k == KIND_ESTIMATED) for k in KINDS]


def _bgr(kind: str) -> tuple[int, int, int]:
    r, g, b = CONTOUR_COLORS_RGB[kind]
    return (b, g, r)


# --------------------------------------------------------------------------------------
# Kiểu dữ liệu
# --------------------------------------------------------------------------------------


@dataclass(frozen=True)
class Segment:
    """
    Một CUNG liên tục cùng loại mép của một đường.

    `start`/`end` là chỉ số đỉnh, nửa mở, CÓ THỂ VÒNG QUA 0 (end <= start nghĩa là cung bao qua
    θ = −π). Dùng `indices()` thay vì tự cắt lát.
    """

    edge: str              # một trong EDGE_*
    start: int
    end: int
    n_points: int          # tổng số đỉnh của đường mẹ, để giải mã vòng
    visible: bool          # True = đo được từ ảnh; False = ước lượng
    confidence: float      # trung bình confidence của các đỉnh trong cung
    side: str              # 'subject_left' | 'subject_right' | 'both'

    def indices(self) -> np.ndarray:
        """Chỉ số đỉnh của cung, đã giải quyết trường hợp vòng qua điểm nối."""
        n = self.n_points
        k = (self.end - self.start) % n or n
        return (np.arange(self.start, self.start + k) % n).astype(np.int32)


@dataclass(frozen=True)
class Contour:
    """
    Một đường viền, tham số hoá theo tia.

    `points_xy` là PIXEL của ảnh đã truyền vào `extract()` — không phải ảnh gốc, không phải 0..1.
    Người gọi muốn toạ độ chuẩn hoá cho UI thì gọi `as_dict(shape=...)`, và nếu ảnh xem trước có
    cắt/xoay thì phải đưa qua `geometry.point_matrix()` TRƯỚC, y như `pipeline.landmark_overlay`.
    """

    kind: str                  # một trong KINDS
    points_xy: np.ndarray      # (N, 2) float32
    theta: np.ndarray          # (N,) radian, tăng dần, hệ mặt-chuẩn: 0 = subject_left, +π/2 = xuống
    radius_ipd: np.ndarray     # (N,) bán kính từ gốc tia, đơn vị IPD
    confidence: np.ndarray     # (N,) 0..1
    visible: np.ndarray        # (N,) bool — đo được (True) hay ước lượng (False)
    edge: tuple[str, ...]      # (N,) loại mép tại từng đỉnh
    segments: tuple[Segment, ...]
    closed: bool

    def __len__(self) -> int:
        return int(len(self.points_xy))

    @property
    def mean_confidence(self) -> float:
        return float(self.confidence.mean()) if len(self.confidence) else 0.0

    @property
    def visible_fraction(self) -> float:
        return float(self.visible.mean()) if len(self.visible) else 0.0

    def side_mask(self, side: str) -> np.ndarray:
        """
        Mặt nạ boolean chọn các đỉnh thuộc `side`.

        `side` PHẢI là 'subject_left' hoặc 'subject_right' — tên đầy đủ, không có `_l`/`_r`, vì
        chính chỗ viết tắt đó là nơi repo này đã ghi ngược một lần (xem `masks.FaceFrame.side`).
        """
        if side == "subject_left":
            return np.cos(self.theta) > 0.0
        if side == "subject_right":
            return np.cos(self.theta) < 0.0
        raise ValueError("side phải là 'subject_left' hoặc 'subject_right'")

    def as_dict(self, shape: tuple[int, int] | None = None, ndigits: int = 5) -> dict[str, Any]:
        """
        Dạng JSON-an toàn. `shape` = (H, W) thì toạ độ chuẩn hoá 0..1 theo khổ đó.

        KHÔNG BAO GIỜ trả NaN/Inf: một NaN lọt vào JSON là mất TOÀN BỘ response, không phải mất
        một trường (xem ghi chú allow_nan trong server/service.py).
        """
        p = np.asarray(self.points_xy, np.float64)
        if shape is not None:
            p = p / np.array([max(shape[1], 1), max(shape[0], 1)], np.float64)
        p = np.nan_to_num(p, nan=0.0, posinf=0.0, neginf=0.0)
        return {
            "kind": self.kind,
            "note": KIND_DOC.get(self.kind, ""),
            "coordinate_space": ("normalized_0_1_of_given_shape" if shape is not None
                                 else "pixels_of_processed_image"),
            "side_convention": "subject_left = cos(theta) > 0 = image_right on an unflipped image",
            "closed": bool(self.closed),
            "points": [[round(float(x), ndigits), round(float(y), ndigits)] for x, y in p],
            "theta": [round(float(t), 4) for t in self.theta],
            "radius_ipd": [round(float(np.nan_to_num(r)), 4) for r in self.radius_ipd],
            "confidence": [round(float(np.nan_to_num(c)), 3) for c in self.confidence],
            "visible": [bool(v) for v in self.visible],
            "edge": list(self.edge),
            "segments": [
                {"edge": s.edge, "start": s.start, "end": s.end, "visible": s.visible,
                 "confidence": round(float(s.confidence), 3), "side": s.side}
                for s in self.segments
            ],
            "mean_confidence": round(self.mean_confidence, 3),
            "visible_fraction": round(self.visible_fraction, 3),
        }


@dataclass(frozen=True)
class ContourSet:
    """
    Bốn đường của MỘT khuôn mặt, cùng một lưới góc.

    `hairline` là danh sách các đoạn MỞ (một búi tóc rủ có thể cắt chân tóc thành nhiều mảnh),
    rỗng nếu không tách được tóc — KHÔNG BAO GIỜ suy ra bằng cách nối landmark trên trán.
    """

    anatomical_oval: Contour
    visible_skin: Contour
    hairline: tuple[Contour, ...]
    estimated_full: Contour
    face_boundary: Contour

    origin_xy: tuple[float, float]     # gốc tia, pixel ảnh
    ipd_px: float
    face_width_px: float               # bề rộng mặt = khoảng u của oval × IPD; ĐƠN VỊ CỦA MỌI SAI SỐ
    yaw_deg: float
    pitch_deg: float
    roll_deg: float
    near_side: str                     # 'subject_left' | 'subject_right' | 'frontal'
    image_side_of_subject_left: str    # 'image_left' | 'image_right' — nói thẳng, không để ai đoán
    sources: tuple[str, ...]           # model nào thực sự chạy được: 'faceparse', 'segment', 'mesh'
    quality: dict[str, Any]

    def forehead_hairline(self, face) -> tuple[Contour, ...]:
        """
        Riêng phần chân tóc TRÊN TRÁN — tức các đoạn `hairline` nằm cao hơn hai đầu lông mày.

        Vì sao cần tách: `hairline` trả về TOÀN BỘ ranh giới da/tóc, và trên ảnh tóc dài thì
        ranh giới đó chạy dọc cả hai má xuống tận hàm (đo được: 114/192 và 127/192 tia trên hai
        ảnh demo tóc xoã). Đó là số liệu ĐÚNG — chỗ nào tóc giáp da thì chỗ đó là chân tóc. Nhưng
        thứ quyết định vùng trán dùng được (cho `forehead_extension`, cho làm mịn trán) chỉ là
        phần phía trên. Ngưỡng ở đây là ĐƯỜNG LÔNG MÀY THẬT lấy từ landmark, không phải một hằng
        số — nên nó đúng với cả trán cao lẫn trán thấp.
        """
        brow = np.concatenate([face.regions[k] for k in ("brow_l", "brow_r")
                               if k in face.regions]) if face.regions else None
        if brow is None or len(brow) == 0:
            return self.hairline
        v_brow = float(face.to_canonical(np.asarray(brow, np.float64))[:, 1].min())
        out = []
        for c in self.hairline:
            uv = face.to_canonical(c.points_xy.astype(np.float64))
            keep = uv[:, 1] < v_brow
            if keep.sum() >= 3:
                idx = np.flatnonzero(keep)
                out.append(Contour(
                    kind=KIND_HAIRLINE, points_xy=c.points_xy[idx], theta=c.theta[idx],
                    radius_ipd=c.radius_ipd[idx], confidence=c.confidence[idx],
                    visible=c.visible[idx], edge=tuple(c.edge[i] for i in idx),
                    segments=(Segment(EDGE_HAIRLINE, 0, len(idx), len(idx), True,
                                      float(c.confidence[idx].mean()),
                                      _side_of(c.theta[idx])),), closed=False))
        return tuple(out)

    def contour(self, kind: str) -> Contour | tuple[Contour, ...]:
        return {KIND_ANATOMICAL: self.anatomical_oval, KIND_VISIBLE: self.visible_skin,
                KIND_HAIRLINE: self.hairline, KIND_ESTIMATED: self.estimated_full,
                KIND_BOUNDARY: self.face_boundary}[kind]

    def as_dict(self, shape: tuple[int, int] | None = None) -> dict[str, Any]:
        return {
            "anatomical_oval": self.anatomical_oval.as_dict(shape),
            "visible_skin": self.visible_skin.as_dict(shape),
            "hairline": [c.as_dict(shape) for c in self.hairline],
            "estimated_full": self.estimated_full.as_dict(shape),
            "face_boundary": self.face_boundary.as_dict(shape),
            "origin_xy": [round(float(self.origin_xy[0]), 3), round(float(self.origin_xy[1]), 3)],
            "ipd_px": round(float(self.ipd_px), 3),
            "face_width_px": round(float(self.face_width_px), 3),
            "pose_deg": {"yaw": round(self.yaw_deg, 2), "pitch": round(self.pitch_deg, 2),
                         "roll": round(self.roll_deg, 2)},
            "near_side": self.near_side,
            "image_side_of_subject_left": self.image_side_of_subject_left,
            "sources": list(self.sources),
            "quality": self.quality,
        }


# --------------------------------------------------------------------------------------
# Lấy mẫu trường xác suất
# --------------------------------------------------------------------------------------


def _grid_xy(xy: np.ndarray, img_shape: tuple[int, int],
             grid_shape: tuple[int, int]) -> tuple[np.ndarray, np.ndarray]:
    """
    Toạ độ pixel ảnh → toạ độ pixel của lưới model.

    Dùng ĐÚNG quy ước căn của `cv2.resize`: hai lưới phủ CÙNG một khung liên tục, tâm pixel lệch
    nửa ô. Bỏ nửa ô đó nghe như chuyện nhỏ, nhưng lưới MediaPipe chỉ 512 điểm trên cạnh dài, nên
    nửa ô ở đó là 1.4 px ảnh — gần 1% bề rộng mặt, tức một nửa ngân sách sai số của cả file này.
    """
    ih, iw = img_shape
    gh, gw = grid_shape
    gx = (xy[..., 0] + 0.5) * (gw / max(iw, 1)) - 0.5
    gy = (xy[..., 1] + 0.5) * (gh / max(ih, 1)) - 0.5
    return gx.astype(np.float32), gy.astype(np.float32)


def _sample(plane: np.ndarray, xy: np.ndarray, img_shape: tuple[int, int]) -> np.ndarray:
    """Nội suy song tuyến một mặt phẳng xác suất tại các điểm ảnh `xy` (…, 2)."""
    gx, gy = _grid_xy(xy, img_shape, plane.shape[:2])
    out = cv2.remap(np.ascontiguousarray(plane, np.float32), gx, gy,
                    interpolation=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    return out.astype(np.float32)


@dataclass(frozen=True)
class _Fields:
    """Năm mặt phẳng đã lấy mẫu trên lưới tia, cộng cờ nguồn nào có thật."""

    ep_face: np.ndarray | None    # da + mắt/mày/môi/răng — bề mặt "người", biên SẮC
    mp_face: np.ndarray | None
    mp_body: np.ndarray | None
    mp_hair: np.ndarray | None

    @property
    def has_ep(self) -> bool:
        return self.ep_face is not None

    @property
    def has_mp(self) -> bool:
        return self.mp_face is not None


def _membership(f: _Fields, shape: tuple[int, ...] | None = None) -> np.ndarray:
    """
    Trường "điểm này thuộc BỀ MẶT MẶT NGƯỜI", 0..1.

    EasyPortrait cho vị trí, MediaPipe cho ngữ nghĩa. `gate` chỉ hỏi MỘT câu: trong hai lớp da
    (mặt / thân), model nghiêng về bên nào — nên nó tắt ở cổ, ở bàn tay, ở ngực, mà KHÔNG đụng
    tới chỗ EasyPortrait vốn đã bằng 0 (tóc, nền).

    Thiếu một trong hai model thì vẫn chạy, chỉ kém: thiếu MediaPipe là mất khả năng cắt cổ và
    mất phân loại chân tóc; thiếu EasyPortrait là biên rơi về lưới 256 của MediaPipe. Cả hai
    trường hợp được ghi vào `ContourSet.sources`, không im lặng.
    """
    if f.has_ep and f.has_mp:
        gate = _smoothstep(0.5 + 0.5 * (f.mp_face - f.mp_body))
        return np.clip(f.ep_face * gate, 0.0, 1.0)
    if f.has_ep:
        return np.clip(f.ep_face, 0.0, 1.0)
    if f.has_mp:
        return np.clip(f.mp_face, 0.0, 1.0)
    # KHÔNG CÓ MODEL NÀO. Không có gì để đo, và trả về một mảng sai khổ ở đây thì lỗi nổ ra tận
    # trong `_first_exit` với một thông báo vô nghĩa. Zeros đúng khổ nghĩa là "mọi tia đều nằm
    # ngoài mặt", và đường đi tiếp tự rơi về đúng chỗ: r_vis toàn NaN, mép toàn UNKNOWN, và cả
    # đường ước lượng thành 100% ước lượng từ oval giải phẫu.
    return np.zeros(shape if shape is not None else (1, 1), np.float32)


def _smoothstep(x: np.ndarray) -> np.ndarray:
    t = np.clip(x, 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


# --------------------------------------------------------------------------------------
# Bắn tia
# --------------------------------------------------------------------------------------


def _ray_grid(n_rays: int) -> np.ndarray:
    """Lưới góc CỐ ĐỊNH, [−π, π), tăng dần. θ = 0 hướng subject_left, θ = +π/2 hướng XUỐNG."""
    return (np.arange(n_rays, dtype=np.float64) / n_rays) * 2.0 * np.pi - np.pi


def _ray_points(face, origin_uv: np.ndarray, theta: np.ndarray,
                radii: np.ndarray) -> np.ndarray:
    """Điểm ảnh (n_rays, n_steps, 2) của toàn bộ lưới tia."""
    u = origin_uv[0] + np.cos(theta)[:, None] * radii[None, :]
    v = origin_uv[1] + np.sin(theta)[:, None] * radii[None, :]
    uv = np.stack([u, v], axis=-1).reshape(-1, 2)
    return face.from_canonical(uv).reshape(len(theta), len(radii), 2).astype(np.float32)


def _first_exit(m: np.ndarray, radii: np.ndarray, min_run_steps: int) -> np.ndarray:
    """
    Bán kính RA KHỎI mặt lần đầu, cho từng tia. `m` là (n_rays, n_steps).

    "Lần đầu" chứ không phải "lần cuối": vùng nhìn thấy là thành phần liên thông chứa gốc tia, và
    biên của nó chính là lần vượt ngưỡng đầu tiên. Lấy lần cuối thì một bàn tay giơ ngang mặt sẽ
    bị nhảy qua và viền ôm luôn cả bàn tay.

    NHƯNG một khoảng "ngoài" NGẮN không phải mép — nó là lỗ. Sợi tóc rủ qua trán rộng 0.02–0.05
    IPD; nếu tính nó là mép thì chân tóc tụt xuống giữa trán và cả đường viền răng cưa. Vì vậy
    chỉ chấp nhận lần vượt ngưỡng nào mà phía ngoài GIỮ NGUYÊN trạng thái ngoài đủ `min_run_steps`
    bước. Đây là phép đóng hình thái theo phương bán kính, thang đo là IPD chứ không phải pixel.

    Trả về bán kính nội suy tuyến tính tại chỗ cắt 0.5; NaN nếu tia không bao giờ ra (viền chạy
    ra ngoài R_MAX) hoặc gốc tia đã nằm ngoài mặt.
    """
    n_rays, n_steps = m.shape
    inside = m >= 0.5

    # Độ dài chuỗi "ngoài" tính TỪ mỗi vị trí trở đi. Vòng lặp này chạy theo BƯỚC BÁN KÍNH và mỗi
    # vòng là một phép trên vector 192 phần tử — không phải vòng lặp Python trên từng tia.
    run = np.zeros((n_rays, n_steps + 1), np.int32)
    for i in range(n_steps - 1, -1, -1):
        run[:, i] = np.where(inside[:, i], 0, run[:, i + 1] + 1)

    # Ứng viên = chỗ chuyển trong→ngoài mà phía ngoài GIỮ đủ lâu (hoặc không bao giờ vào lại).
    # Lỗ mỏng tự bị loại vì `run` của nó ngắn, nên "bỏ qua lỗ rồi quét tiếp" chính là "lấy ứng
    # viên hợp lệ ĐẦU TIÊN" — không cần vòng lặp Python nào cả.
    pos = np.arange(1, n_steps)
    cand = ((~inside[:, 1:]) & inside[:, :-1]
            & ((run[:, 1:n_steps] >= min_run_steps) | (pos[None, :] + run[:, 1:n_steps] >= n_steps)))
    has = cand.any(axis=1) & inside[:, 0]
    i = np.argmax(cand, axis=1) + 1

    a = np.take_along_axis(m, (i - 1)[:, None], 1).ravel().astype(np.float64)
    b = np.take_along_axis(m, i[:, None], 1).ravel().astype(np.float64)
    t = np.where(a == b, 0.5, (a - 0.5) / np.where(a == b, 1.0, a - b))
    r = radii[i - 1] + t * (radii[i] - radii[i - 1])
    return np.where(has, r, np.nan)


def _circ_filter(r: np.ndarray, k: int, op) -> np.ndarray:
    """Lọc trượt QUẤN VÒNG trên r(θ) — vòng tròn không có mép, nên không có gì để đệm."""
    n = len(r)
    idx = (np.arange(n)[:, None] + np.arange(-k, k + 1)[None, :]) % n
    return op(r[idx], axis=1)


def _angular_close(r: np.ndarray, deg: float, n_rays: int) -> np.ndarray:
    """
    Đóng hình thái trên r(θ): lấp các vết LÕM HẸP, giữ nguyên phần còn lại.

    Đây là song sinh theo phương GÓC của `MIN_OUTSIDE_RUN` (song sinh theo phương BÁN KÍNH). Một
    búi tóc rủ xuống trán không phải một sợi — nó dày, nên phép đóng theo bán kính không lấp
    được; nhưng nó HẸP nhìn từ tâm mặt, nên phép đóng theo góc lấp được. Hai phép cùng nói một
    điều: đường viền mặt trơn ở thang đo của cái đầu, còn vật che thì không.
    """
    k = max(1, int(round(deg / (360.0 / n_rays))))
    return _circ_filter(_circ_filter(r, k, np.max), k, np.min)


# CHỈ XỬ LÝ CHIỀU LÕM, KHÔNG XỬ LÝ CHIỀU LỒI — và đây là một quyết định có số đo đứng sau.
# Phép MỞ hình thái (đối xứng của phép đóng) nghe rất hợp lý cho mấu lồi: một khe hở giữa hai lọn
# tóc để lộ da đầu cũng làm viền vọt ra ngoài vài tia. Đã thử, đã đo: nó gắn cờ 32 và 28 tia trên
# hai ảnh demo thay vì 7 và 11, kéo tỉ lệ tia tin được từ 96% xuống 83%. Lý do là phép mở CẮT MỌI
# CỰC ĐẠI LỒI, mà cằm và điểm rộng nhất của gò má đều là cực đại lồi THẬT. Hai chiều không đối
# xứng về mặt giải phẫu: một vết lõm sâu hơn bao lồi cục bộ thì không có bộ phận nào của khuôn
# mặt giải thích được, còn một mấu lồi thì có. Đổi lấy 13% số tia để xoá một răng cưa nhìn thấy
# ở đúng một chỗ là lỗ vốn.


def _oval_radius(face, origin_uv: np.ndarray, theta: np.ndarray) -> np.ndarray:
    """
    Bán kính của oval GIẢI PHẪU tại từng góc — cùng lưới θ với mọi đường khác.

    Nội suy trên chính đa giác oval (đã sắp thứ tự vòng bởi `landmarks._outline`), không dựng lại
    hình dạng nào cả: đây là đường mesh nguyên bản, chỉ đổi cách tham số hoá.
    """
    uv = face.to_canonical(face.oval.astype(np.float64)) - origin_uv[None, :]
    a = np.arctan2(uv[:, 1], uv[:, 0])
    r = np.hypot(uv[:, 0], uv[:, 1])
    o = np.argsort(a)
    a, r = a[o], r[o]
    # Nối vòng: thêm bản sao ±2π ở hai đầu để `np.interp` không phải xử lý điểm nối.
    a_ext = np.concatenate([a - 2 * np.pi, a, a + 2 * np.pi])
    r_ext = np.concatenate([r, r, r])
    return np.interp(theta, a_ext, r_ext)


# --------------------------------------------------------------------------------------
# Phân loại mép và confidence
# --------------------------------------------------------------------------------------


def _classify(outside: dict[str, np.ndarray], r_vis: np.ndarray,
              r_anat: np.ndarray, has_mp: bool) -> list[str]:
    """
    Cái gì nằm ngay NGOÀI mỗi điểm cắt → loại mép.

    HAIRLINE SINH RA Ở ĐÂY, và chỉ ở đây: nó là điểm mà phía trong là da (mask da) và phía ngoài
    là tóc (mask tóc) — đúng nghĩa GIAO của hai mask. Không có một landmark nào tham gia, nên nó
    không thể "vẽ một đường ngang trán" như cách nối mốc vẫn làm.

    Phân biệt "viền thật" với "bị che" KHÔNG dựa vào cái gì che, mà dựa vào BÁN KÍNH CÓ CỤT KHÔNG:
    một bàn tay đỡ cằm cắt viền vào sâu hơn 20% so với hình dạng giải phẫu, còn cổ thì nằm đúng
    chỗ hàm vẫn luôn nằm. Nhờ vậy quy tắc không phải liệt kê trước các loại vật che.
    """
    n = len(r_vis)
    if not has_mp:
        # Không tách được tóc/thân: nói UNKNOWN chứ không đoán bừa là silhouette.
        return [EDGE_UNKNOWN if not np.isfinite(r_vis[i]) else EDGE_SILHOUETTE for i in range(n)]

    hair, body = outside["hair"], outside["body"]
    rest = np.clip(1.0 - outside["face"] - body - hair, 0.0, 1.0)
    truncated = r_vis < OCCLUSION_RATIO * r_anat

    kinds: list[str] = []
    for i in range(n):
        if not np.isfinite(r_vis[i]):
            kinds.append(EDGE_UNKNOWN)
            continue
        h, b, s = float(hair[i]), float(body[i]), float(rest[i])
        if h >= b and h >= s and h > 0.35:
            kinds.append(EDGE_HAIRLINE)
        elif b >= s and b > 0.35:
            kinds.append(EDGE_OCCLUDED_SKIN if truncated[i] else EDGE_JAW_NECK)
        else:
            kinds.append(EDGE_OCCLUDED_OBJECT if truncated[i] else EDGE_SILHOUETTE)
    return kinds


def _pose_confidence(face, theta: np.ndarray, origin_uv: np.ndarray) -> np.ndarray:
    """
    Confidence theo TƯ THẾ: đỉnh nào đang quay ra xa camera thì thấp hơn.

    Cơ sở đo được, không phải suy đoán: z ÂM là GẦN camera (đầu mũi −82…−152; hai tai +101…+347).
    Ở mặt nghiêng, các mốc oval của nửa XA camera có z lớn — chúng nằm SAU đường bao nhìn thấy,
    tức mesh ở đó mô tả một chỗ mà camera không nhìn thấy. Đó chính là lý do yêu cầu "hai bên
    không được dùng cùng bán kính": không phải vì bên trái khác bên phải, mà vì độ SÂU khác nhau.

    Công thức, đơn vị nhất quán và chỉ MỘT hằng số:
        c = 1 − POSE_WRAP_WEIGHT × |sin(yaw)| × clip((z − trung vị z của oval) / IPD, 0, 1)
    Đọc: quay 90°, một đỉnh nằm sâu 1 IPD phía sau trung vị thì mất một nửa confidence. Mặt nhìn
    thẳng (yaw = 0) thì KHÔNG phạt ai cả — đúng như phải thế.
    """
    ov3 = face.pts3[:, :3].astype(np.float64)
    oval_uv = face.to_canonical(face.oval.astype(np.float64)) - origin_uv[None, :]
    oval_a = np.arctan2(oval_uv[:, 1], oval_uv[:, 0])

    # z của đỉnh oval: `face.oval` đã được lấy mẫu lại nên không còn chỉ số mốc; lấy z của mốc
    # 3D GẦN NHẤT theo khoảng cách 2D. Oval dày 140 điểm nên "gần nhất" luôn là mốc viền.
    d = ((face.oval[:, None, :].astype(np.float64) - ov3[None, :, :2]) ** 2).sum(-1)
    z = ov3[np.argmin(d, axis=1), 2]
    z_med = float(np.median(ov3[:, 2]))
    depth = np.clip((z - z_med) / max(face.ipd, 1e-6), 0.0, 1.0)

    o = np.argsort(oval_a)
    a_ext = np.concatenate([oval_a[o] - 2 * np.pi, oval_a[o], oval_a[o] + 2 * np.pi])
    d_ext = np.concatenate([depth[o], depth[o], depth[o]])
    depth_at = np.interp(theta, a_ext, d_ext)
    return np.clip(1.0 - POSE_WRAP_WEIGHT * abs(np.sin(face.yaw)) * depth_at, 0.05, 1.0)


def _bridge_gaps(values: np.ndarray, keep: np.ndarray) -> np.ndarray:
    """
    Nội suy TRÒN qua các quãng `~keep`: mỗi lỗ nhận cầu tuyến tính giữa hai giá trị đo được ở
    hai mép lỗ. Dùng cho lỗ TÓC-ĐÈ-MẶT: khuôn mặt là bề mặt liên tục, mép da hai bên lọn tóc
    gần như cùng bán kính, nên cây cầu giữa chúng là hình dạng mặt trung thực hơn nhiều so với
    oval giải phẫu — ở má xa của mặt nghiêng oval nằm SÂU trong mép thật tới ~40%%, lấp bằng nó
    là đường bao sụt một vết lõm đúng chỗ người dùng khoanh đỏ.
    """
    n = len(values)
    idx = np.flatnonzero(keep)
    if len(idx) == 0 or len(idx) == n:
        return values.copy()
    # np.interp không hiểu vòng tròn — nhân ba chu kỳ rồi cắt khúc giữa.
    x = np.concatenate([idx - n, idx, idx + n]).astype(np.float64)
    y = np.tile(values[idx], 3)
    return np.interp(np.arange(n, dtype=np.float64), x, y)


def _circular_smooth(values: np.ndarray, weights: np.ndarray, sigma_deg: float) -> np.ndarray:
    """
    Làm trơn một hàm trên vòng tròn, có trọng số, KHÔNG chia nếu tổng trọng số bằng 0.

    Dùng để bắc qua khoảng bị che: các tia đáng tin kéo hệ số hiệu chỉnh sang các tia không đo
    được. Nhân Gauss quấn vòng, dựng bằng FFT vì n = 192 và làm việc này 4 lần mỗi ảnh.
    """
    n = len(values)
    k = np.exp(-0.5 * (((np.arange(n) + n // 2) % n - n // 2) * (360.0 / n) / sigma_deg) ** 2)
    k /= k.sum()
    fk = np.fft.rfft(k)
    num = np.fft.irfft(np.fft.rfft(values * weights) * fk, n)
    den = np.fft.irfft(np.fft.rfft(weights) * fk, n)
    return np.where(den > 1e-6, num / np.maximum(den, 1e-6), values)


# --------------------------------------------------------------------------------------
# Dựng Contour
# --------------------------------------------------------------------------------------


def _segments(edges: Sequence[str], visible: np.ndarray, conf: np.ndarray,
              theta: np.ndarray) -> tuple[Segment, ...]:
    """Gom các đỉnh liên tiếp cùng loại mép + cùng trạng thái nhìn thấy thành cung."""
    n = len(edges)
    if n == 0:
        return ()
    key = [(edges[i], bool(visible[i])) for i in range(n)]
    if all(k == key[0] for k in key):
        idx = np.arange(n)
        return (Segment(key[0][0], 0, 0, n, key[0][1], float(conf.mean()),
                        _side_of(theta[idx])),)

    start = 0
    while start < n and key[start] == key[start - 1]:
        start += 1                        # lùi về đúng chỗ đổi loại, kể cả khi vòng qua 0
    out: list[Segment] = []
    i = start
    for _ in range(n):
        j = (i + 1) % n
        run = [i]
        while key[j] == key[i] and j != start:
            run.append(j)
            j = (j + 1) % n
        idx = np.array(run)
        out.append(Segment(key[i][0], i, j, n, key[i][1],
                           float(conf[idx].mean()), _side_of(theta[idx])))
        i = j
        if i == start:
            break
    return tuple(out)


def _side_of(theta: np.ndarray) -> str:
    c = np.cos(theta)
    if np.all(c >= 0.0):
        return "subject_left"
    if np.all(c <= 0.0):
        return "subject_right"
    return "both"


def _build(kind: str, face, origin_uv: np.ndarray, theta: np.ndarray, radius: np.ndarray,
           conf: np.ndarray, visible: np.ndarray, edges: Sequence[str],
           closed: bool = True) -> Contour:
    uv = origin_uv[None, :] + np.stack([np.cos(theta), np.sin(theta)], axis=1) * radius[:, None]
    xy = face.from_canonical(uv).astype(np.float32)
    return Contour(kind=kind, points_xy=xy, theta=theta.astype(np.float64),
                   radius_ipd=radius.astype(np.float64), confidence=conf.astype(np.float64),
                   visible=visible.astype(bool), edge=tuple(edges),
                   segments=_segments(edges, visible, conf, theta), closed=closed)


def _hairline_pieces(base: Contour) -> tuple[Contour, ...]:
    """
    Cắt các cung HAIRLINE của biên da ra thành những đường MỞ riêng.

    Vì sao tách khỏi `visible_skin` thay vì chỉ gắn nhãn: chân tóc là thứ người dùng muốn nhìn
    RIÊNG (nó quyết định vùng trán dùng được cho làm mịn và cho `forehead_extension`), và nó gần
    như không bao giờ là một đường liền — một búi tóc rủ xuống thái dương cắt nó làm hai.
    """
    out: list[Contour] = []
    for s in base.segments:
        if s.edge != EDGE_HAIRLINE or not s.visible:
            continue
        idx = s.indices()
        if len(idx) < 3:
            continue                       # dưới 3 đỉnh thì đó là nhiễu phân loại, không phải chân tóc
        out.append(Contour(
            kind=KIND_HAIRLINE, points_xy=base.points_xy[idx], theta=base.theta[idx],
            radius_ipd=base.radius_ipd[idx], confidence=base.confidence[idx],
            visible=base.visible[idx], edge=tuple(base.edge[i] for i in idx),
            segments=(Segment(EDGE_HAIRLINE, 0, len(idx), len(idx), True,
                              float(base.confidence[idx].mean()), _side_of(base.theta[idx])),),
            closed=False))
    return tuple(out)


# --------------------------------------------------------------------------------------
# Bề mặt công khai
# --------------------------------------------------------------------------------------


def extract(bgr: np.ndarray, face, *, parse=None, field=None, cache=None,
            n_rays: int = N_RAYS, prev: "ContourSet | None" = None,
            temporal: float = 0.0, use_faceparse: bool = True,
            use_segment: bool = True) -> ContourSet:
    """
    Bốn đường viền của MỘT khuôn mặt trên ẢNH ĐANG XỬ LÝ.

    `bgr`    ảnh mà `face` được dò trên đó. Mọi toạ độ trả về là pixel CỦA ẢNH NÀY.
    `parse`  `faceparse.FaceField` đã cache. Không truyền thì tự chạy (~300–450 ms).
    `field`  `segment.SkinField` đã cache. Không truyền thì tự chạy (~140–200 ms).
    `cache`  `masks.MaskCache` — truyền cái này là ĐỦ và là cách ĐÚNG: hai model ở trên chỉ phụ
             thuộc ẢNH + MẶT, nên chúng thuộc về `MaskCache` chứ không thuộc về mỗi lần gọi
             (luật repo 2). Hàm này KHÔNG sửa `masks.py`; nó mượn đúng cơ chế memo có sẵn.
             LƯU Ý `MaskCache.field` CỐ Ý trả None khi `parse` dùng được, mà ở đây thì bắt buộc
             phải có lớp TÓC — thứ chỉ `segment` mới có — nên `segment` được memo riêng dưới
             khoá `contour:field`.
    `prev`   `ContourSet` của KHUNG TRƯỚC. Ảnh tĩnh để None. Cửa cho temporal consistency: cùng
             lưới θ, cùng đơn vị IPD, nên trộn hai khung chỉ là trộn hai vector r(θ).
    `temporal` 0..1 — trọng số của `prev`. 0 = bỏ qua hoàn toàn (mặc định, và là đúng cho ảnh tĩnh).
    `use_faceparse` / `use_segment`
             TẮT một nguồn. Không phải để dùng thật — để CHỨNG MINH ĐƯỢC rằng đường suy giảm
             chạy đúng: `tests/test_contour_bat_bien.py` gọi cả ba tổ hợp và kiểm rằng không tổ
             hợp nào ném lỗi, mà `sources` thì nói thật về việc thiếu. Một nhánh dự phòng không ai chạy được là một
             nhánh chưa bao giờ được chứng minh là chạy.

    KHÔNG NÉM LỖI vì thiếu model. Thiếu cái nào thì `sources` nói ra và confidence tụt xuống.
    """
    h, w = bgr.shape[:2]
    parse = parse if use_faceparse else None
    field = field if use_segment else None
    if (use_faceparse and parse is None) or (use_segment and field is None):
        parse, field = _resolve_models(bgr, parse, field, cache, use_faceparse, use_segment)

    sources: list[str] = ["mesh"]
    if parse is not None:
        sources.append("faceparse")
    if field is not None:
        sources.append("segment")

    theta = _ray_grid(int(n_rays))
    origin_xy = face.oval.astype(np.float64).mean(axis=0)
    origin_uv = face.to_canonical(origin_xy[None, :])[0]
    radii = np.arange(R_MIN, R_MAX, R_STEP)
    pts = _ray_points(face, origin_uv, theta, radii)

    ep_face = None
    if parse is not None:
        from . import faceparse
        ep_face = np.clip(_sample(parse.prob[faceparse.SKIN], pts, (h, w))
                          + _sample(parse.plane(*faceparse.FEATURES), pts, (h, w)), 0.0, 1.0)
    mp_face = mp_body = mp_hair = None
    if field is not None:
        mp_face = _sample(field.face, pts, (h, w))
        mp_body = _sample(field.body, pts, (h, w))
        mp_hair = _sample(field.hair, pts, (h, w))

    f = _Fields(ep_face, mp_face, mp_body, mp_hair)
    m = _membership(f, (len(theta), len(radii)))
    r_anat = _oval_radius(face, origin_uv, theta)

    min_run = max(1, int(round(MIN_OUTSIDE_RUN / R_STEP)))
    r_vis = _first_exit(m, radii, min_run)
    # Bán kính của TỪNG model riêng — chỉ để đo độ đồng thuận, không để dựng đường.
    r_ep = _first_exit(f.ep_face, radii, min_run) if f.has_ep else np.full_like(r_vis, np.nan)
    r_mp = _first_exit(f.mp_face, radii, min_run) if f.has_mp else np.full_like(r_vis, np.nan)

    # Đọc "ngoài là gì" tại r_vis + PROBE_STEP, và độ dứt khoát của biên tại ±PROBE_STEP.
    r_safe = np.where(np.isfinite(r_vis), r_vis, r_anat)
    out_pts = _probe_points(face, origin_uv, theta, r_safe + PROBE_STEP)
    in_pts = _probe_points(face, origin_uv, theta, np.maximum(r_safe - PROBE_STEP, R_MIN))
    outside = {"face": _zeros_like_theta(theta), "body": _zeros_like_theta(theta),
               "hair": _zeros_like_theta(theta)}
    if field is not None:
        outside = {"face": _sample(field.face, out_pts, (h, w)).ravel(),
                   "body": _sample(field.body, out_pts, (h, w)).ravel(),
                   "hair": _sample(field.hair, out_pts, (h, w)).ravel()}
    edges = _classify(outside, r_vis, r_anat, field is not None)

    m_in = _membership_at(f, in_pts, parse, field, (h, w))
    m_out = _membership_at(f, out_pts, parse, field, (h, w))
    crisp = np.clip(m_in - m_out, 0.0, 1.0)

    c_type = np.array([EDGE_CONFIDENCE[e] for e in edges], np.float64)
    c_pose = _pose_confidence(face, theta, origin_uv)
    both = np.isfinite(r_ep) & np.isfinite(r_mp)
    c_agree = np.where(both, np.exp(-np.abs(r_ep - r_mp) / AGREE_TAU), 0.5)
    conf = np.clip(c_type * c_pose * (0.5 + 0.5 * crisp) * (0.6 + 0.4 * c_agree), 0.0, 1.0)

    vis_r = np.where(np.isfinite(r_vis), r_vis, r_anat)
    visible_skin = _build(KIND_VISIBLE, face, origin_uv, theta, vis_r, conf,
                          np.isfinite(r_vis), edges)

    # XÂM LẤN HẸP: một búi tóc rủ qua trán tạo một cái rãnh sâu và HẸP trong r(θ). Rãnh đó là
    # biên da THẬT — `visible_skin` giữ nguyên nó, vì đó chính là chỗ da không nhìn thấy và mask
    # không được phép làm mịn. Nhưng nó KHÔNG phải hình dạng khuôn mặt, nên `estimated_full` phải
    # bắc qua. Đây là lý do hai đường tồn tại tách nhau chứ không phải một đường có cờ.
    r_closed = _angular_close(vis_r, ANGULAR_CLOSE_DEG, len(theta))
    intrusion = np.isfinite(r_vis) & (vis_r < INTRUSION_RATIO * r_closed)
    # TÓC ĐÈ LÊN MẶT ≠ CHÂN TÓC. Một lọn tóc rủ che má đẩy biên da vào SÂU trong hình giải
    # phẫu trên một cung RỘNG — INTRUSION (sâu + hẹp) không bắt được, và mép vẫn mang nhãn
    # hairline "đáng tin" nên đường khung thụt theo lọn tóc ("do tóc cắt 1 phần mặt nên detect
    # thiếu"). Chân tóc thật (trán, mai) nằm NGOÀI hoặc sát oval nên không dính ngưỡng này.
    hair_cut = (np.array([e == EDGE_HAIRLINE for e in edges]) & np.isfinite(r_vis)
                & (vis_r < HAIR_TRUST_RATIO * r_anat))
    trusted = (np.array([e in TRUSTED_EDGES for e in edges]) & np.isfinite(r_vis)
               & ~intrusion & ~hair_cut)

    # ── Đường ƯỚC LƯỢNG ────────────────────────────────────────────────────────────────
    # Ở cung ĐO ĐƯỢC thì lấy nguyên số đo. Ở cung bị che thì lấy HÌNH DẠNG của oval giải phẫu
    # nhân với hệ số hiệu chỉnh đo được ở các cung tin được, làm trơn quanh vòng. Hệ số này là
    # một hàm của θ chứ không phải một số — nên nửa gần camera và nửa xa camera tự nhận hai hệ
    # số khác nhau, KHÔNG có phép mirror nào ở đây.
    ratio = np.where(trusted & (r_anat > 1e-6), vis_r / np.maximum(r_anat, 1e-6), 1.0)
    wgt = np.where(trusted, conf, 0.0)
    ratio_s = _circular_smooth(ratio, wgt, SMOOTH_SIGMA_DEG) if wgt.sum() > 0 else np.ones_like(ratio)
    # Cung đo được dùng số đo. Cung KHÔNG đo được lấp theo ĐÚNG LOẠI LỖ — hai loại, hai sự
    # thật khác nhau:
    #   · lỗ TÓC-ĐÈ (hair_cut / xâm lấn hẹp): mặt thật LIỀN KỀ ngay sau lọn tóc, hai mép đo
    #     được hai bên lỗ gần cùng bán kính → cầu nội suy giữa chúng (`_bridge_gaps`), có oval
    #     làm sàn. Lấp bằng oval ở đây là SAI 40%% ở má xa — vết lõm người dùng khoanh đỏ.
    #   · lỗ VẬT CHE (tay, sản phẩm) / unknown: không có bằng chứng mặt liền kề — khiêm tốn
    #     bám hình giải phẫu nhân hệ số ĐÃ KẸP (RATIO_FILL_*), không cầu qua một bàn tay để
    #     rồi phình ra ngoài mặt ("lưới bao phủ... thừa").
    ratio_fill = np.clip(ratio_s, RATIO_FILL_LO, RATIO_FILL_HI)
    # Cầu đi theo HÌNH DẠNG RÃNH, không theo nhãn semantics: một lọn tóc mảnh rủ trước má bị
    # segmenter 256px gọi là "occluded_object" (quá mảnh để thành lớp hair) — nhưng `intrusion`
    # (sâu + HẸP) đã nói đúng bản chất "vật mảnh đè trên mặt liền kề". Đo được trên ca khoanh
    # đỏ: 4 tia r_vis=0.65 giữa hai mép 1.32, nhãn object, và nhánh cầu-theo-nhãn đứng nhìn.
    # Vật che RỘNG (bàn tay, hộp phấn) không bao giờ là intrusion nên vẫn đi nhánh giải phẫu.
    bridge_gap = hair_cut | intrusion
    bridge = _bridge_gaps(np.where(trusted, vis_r, np.nan), trusted)
    fill_bridge = np.maximum(np.nan_to_num(bridge, nan=0.0), r_anat * ratio_fill)
    r_est = np.where(trusted, vis_r,
                     np.where(bridge_gap, fill_bridge, r_anat * ratio_fill))
    est_conf = np.where(trusted, conf, np.clip(0.45 * c_pose, 0.05, 1.0))
    est_edges = [edges[i] if trusted[i] else "estimated" for i in range(len(theta))]

    # LÀM TRƠN CHÍNH ĐƯỜNG RA, không chỉ hệ số: cung "đo được" đưa thẳng số đo per-tia vào
    # đường, mà số đo đó thừa hưởng răng cưa mask ("zigzag quá nhiều"). 3° đủ giết răng cưa,
    # còn chỗ né vật che rộng 30–50° thì gần như không đổi — smooth không lấp được gap rộng.
    r_est = _circular_smooth(r_est, np.maximum(est_conf, 0.05), EST_SMOOTH_SIGMA_DEG)

    if prev is not None and temporal > 0.0 and len(prev.estimated_full) == len(theta):
        r_est = (1.0 - temporal) * r_est + temporal * prev.estimated_full.radius_ipd
        est_conf = (1.0 - temporal) * est_conf + temporal * prev.estimated_full.confidence

    estimated = _build(KIND_ESTIMATED, face, origin_uv, theta, r_est, est_conf, trusted, est_edges)

    # ── ĐƯỜNG BAO NGOÀI CÙNG — bất biến: ôm trọn mặt ở mọi tư thế ─────────────────────────
    # max theo tia: má xa camera lấy silhouette đo được (r_est > oval ở đó), vùng che lấy hình
    # giải phẫu (r_anat > đường đo bị cụt). Kẹp lại ≥ r_anat SAU smooth vì smooth có thể ăn vào
    # dưới oval một mẩu — "ôm trọn" là lời hứa, không phải xu hướng.
    r_fb = np.maximum(r_anat, r_est)
    r_fb = _circular_smooth(r_fb, np.ones_like(r_fb), BOUNDARY_SMOOTH_SIGMA_DEG)
    r_fb = np.maximum(r_fb, r_anat)
    fb_conf = np.clip(np.maximum(est_conf, 0.4 * c_pose), 0.05, 1.0)
    boundary = _build(KIND_BOUNDARY, face, origin_uv, theta, r_fb, fb_conf,
                      np.ones(len(theta), bool), [KIND_BOUNDARY] * len(theta))
    anatomical = _build(KIND_ANATOMICAL, face, origin_uv, theta, r_anat,
                        np.full_like(theta, 1.0) * c_pose, np.ones(len(theta), bool),
                        [KIND_ANATOMICAL] * len(theta))
    hairline = _hairline_pieces(visible_skin)

    oval_uv = face.to_canonical(face.oval.astype(np.float64))
    face_w = float(np.ptp(oval_uv[:, 0]) * face.ipd)
    near = _near_side(face)

    # CROSS-MODEL PHẢI TÁCH THEO LOẠI MÉP, vì hai model không trả lời cùng một câu hỏi ở mọi chỗ:
    #   · giáp NỀN     — cả hai đều hỏi "người hay không phải người". So được, và đây MỚI là
    #                    thanh sai số của phương pháp.
    #   · giáp TÓC     — EasyPortrait loại tóc khỏi lớp da; lớp face-skin của MediaPipe (lưới 256)
    #                    thì liếm lên tóc. Hiệu số ở đây phần lớn là ĐỘ THÔ của MediaPipe, và đó
    #                    đúng là lý do biên lấy từ EasyPortrait chứ không lấy trung bình hai bên.
    #   · MẶT/CỔ       — EasyPortrait không có khái niệm "hết mặt": cổ và mặt cùng lớp `skin`.
    #                    Hiệu số là KHÁC BIỆT ĐỊNH NGHĨA LỚP, không phải sai số định vị.
    # Gộp cả ba vào một con số là tự bịa ra một thanh sai số lớn gấp mấy lần sự thật — theo cả
    # hai chiều, tuỳ tấm ảnh có bao nhiêu tia thuộc loại nào.
    cross = np.abs(r_ep - r_mp) * face.ipd
    q = {
        "n_rays": int(n_rays),
        "trusted_fraction": round(float(trusted.mean()), 3),
        "intrusion_rays": int(intrusion.sum()),
        "edge_histogram": {k: int(sum(1 for e in edges if e == k))
                           for k in sorted(set(edges))},
        "cross_model_pct_face_width": {
            k: _pct_stats(cross[both & trusted & np.array([e == k for e in edges])], face_w)
            for k in (EDGE_SILHOUETTE, EDGE_HAIRLINE, EDGE_JAW_NECK)},
        # AI ĐANG QUYẾT ĐỊNH VỊ TRÍ. Hai con số này nói thẳng ra, thay vì để người đọc suy từ mô
        # tả kiến trúc. Đo được: viền hợp nhất bám EasyPortrait tới từng phần nghìn IPD ở cung
        # giáp nền và giáp tóc, còn MediaPipe lệch tới 0.5 IPD ở vùng trước tai — nó góp NGỮ
        # NGHĨA (mặt / cổ / tóc) chứ không góp toạ độ. Ai định thay MediaPipe bằng model khác thì
        # nhìn vào đây trước.
        "boundary_follows_pct_face_width": {
            "faceparse": _pct_stats(np.abs(vis_r - r_ep)[np.isfinite(r_ep) & trusted]
                                    * face.ipd, face_w),
            "segment": _pct_stats(np.abs(vis_r - r_mp)[np.isfinite(r_mp) & trusted]
                                  * face.ipd, face_w)},
        "anatomical_gap_pct_face_width": _pct_stats(
            np.abs(vis_r - r_anat)[trusted] * face.ipd, face_w),
        # TÁCH THEO BÊN — trả lời thẳng câu "oval vàng lệch má nào, bao nhiêu". Phản hồi thật
        # của người dùng: "oval không khớp frame ở má trái". Đo trên 8 ảnh demo + mirror test
        # (lật ảnh thì hai cột đổi chỗ): lệch ĐI THEO TƯ THẾ chứ không theo một bên cố định —
        # má bên XA camera: frame ngoài oval +1.3…+5.5% bề rộng mặt (oval là cấu trúc giải
        # phẫu, nửa xa nằm SAU đường bao thật — xem đầu file); má bị TÓC CHE: frame trong oval
        # tới −14%. Không có bug trái/phải nào — nhưng không có hai con số này trong payload
        # thì lần chẩn đoán nào cũng phải chạy lại phép đo đó bằng tay.
        "anatomical_gap_by_side_pct_face_width": {
            "subject_left": _pct_stats(
                np.abs(vis_r - r_anat)[trusted & (np.cos(theta) > 0)] * face.ipd, face_w),
            "subject_right": _pct_stats(
                np.abs(vis_r - r_anat)[trusted & (np.cos(theta) < 0)] * face.ipd, face_w),
        },
        "mean_confidence": round(float(conf.mean()), 3),
        # RMS của sai phân bậc hai quanh vòng — thước đo "zigzag" bằng số, để nghiệm thu độ
        # trơn không phải bằng cách nhìn ảnh. Đơn vị IPD.
        "estimated_roughness_ipd": round(float(np.sqrt(np.mean(
            (np.roll(r_est, -1) - 2.0 * r_est + np.roll(r_est, 1)) ** 2))), 5),
        "boundary_roughness_ipd": round(float(np.sqrt(np.mean(
            (np.roll(r_fb, -1) - 2.0 * r_fb + np.roll(r_fb, 1)) ** 2))), 5),
        "hair_cut_rays": int(hair_cut.sum()),
    }
    # Cửa chẩn đoán per-tia — CHỈ khi CONTOUR_DEBUG=1: đủ để trả lời "tia này vì sao untrusted"
    # mà không phình payload production. Chính nhờ thiếu nó mà vụ vết-lõm-má-xa phải đoán mò.
    import os
    if os.environ.get("CONTOUR_DEBUG") == "1":
        q["_debug"] = {
            "deg": [round(float(x), 1) for x in np.degrees(theta)],
            "edge_raw": list(edges),
            "trusted": trusted.astype(int).tolist(),
            "intrusion": intrusion.astype(int).tolist(),
            "hair_cut": hair_cut.astype(int).tolist(),
            "r_vis": [None if not np.isfinite(x) else round(float(x), 3) for x in r_vis],
            "r_anat": [round(float(x), 3) for x in r_anat],
        }
    return ContourSet(anatomical, visible_skin, hairline, estimated, boundary,
                      (float(origin_xy[0]), float(origin_xy[1])), float(face.ipd), face_w,
                      float(np.degrees(face.yaw)), float(np.degrees(face.pitch)),
                      float(np.degrees(face.roll)), near, "image_right",
                      tuple(sources), q)


def _zeros_like_theta(theta: np.ndarray) -> np.ndarray:
    return np.zeros(len(theta), np.float32)


def _probe_points(face, origin_uv: np.ndarray, theta: np.ndarray, r: np.ndarray) -> np.ndarray:
    uv = origin_uv[None, :] + np.stack([np.cos(theta), np.sin(theta)], axis=1) * r[:, None]
    return face.from_canonical(uv).astype(np.float32).reshape(-1, 1, 2)


def _membership_at(f: _Fields, pts: np.ndarray, parse, field,
                   shape: tuple[int, int]) -> np.ndarray:
    """Membership tại một tập điểm rời rạc — cùng công thức với `_membership`, khác lưới."""
    ep = mp_f = mp_b = None
    if parse is not None:
        from . import faceparse
        ep = np.clip(_sample(parse.prob[faceparse.SKIN], pts, shape)
                     + _sample(parse.plane(*faceparse.FEATURES), pts, shape), 0.0, 1.0)
    if field is not None:
        mp_f = _sample(field.face, pts, shape)
        mp_b = _sample(field.body, pts, shape)
    return _membership(_Fields(ep, mp_f, mp_b, None), pts.shape[:2]).ravel()


def _near_side(face) -> str:
    """
    Bên nào GẦN camera hơn, suy từ z của chính các mốc — không suy từ dấu của yaw.

    Vì sao không dùng yaw: dấu của yaw phụ thuộc quy ước phân rã ma trận tư thế, còn z thì đo
    trực tiếp. Trên 4 ảnh demo yaw đều +10…+21° và z cho subject_right gần hơn ở CẢ BỐN — nhất
    quán, nhưng một tấm ảnh lật ngang sẽ đổi dấu z chứ không đổi cách đọc.
    """
    uv = face.to_canonical(face.pts[:, :2].astype(np.float64))
    z = face.pts3[:, 2].astype(np.float64)
    left, right = uv[:, 0] > 0.15, uv[:, 0] < -0.15
    if not left.any() or not right.any():
        return "frontal"
    d = float(z[left].mean() - z[right].mean())
    if abs(d) < 0.02 * face.ipd:
        return "frontal"
    return "subject_right" if d > 0 else "subject_left"


def _pct_stats(values_px: np.ndarray, face_w: float) -> dict[str, float]:
    """Thống kê sai số theo % BỀ RỘNG MẶT. Trả cả p95 vì trung bình che mất đúng chỗ hỏng."""
    v = np.asarray(values_px, np.float64)
    v = v[np.isfinite(v)]
    if v.size == 0 or face_w <= 0:
        return {"n": 0, "mean": 0.0, "p50": 0.0, "p95": 0.0, "max": 0.0}
    p = 100.0 * v / face_w
    return {"n": int(v.size), "mean": round(float(p.mean()), 2),
            "p50": round(float(np.percentile(p, 50)), 2),
            "p95": round(float(np.percentile(p, 95)), 2),
            "max": round(float(p.max()), 2)}


def _resolve_models(bgr: np.ndarray, parse, field, cache,
                    use_faceparse: bool = True, use_segment: bool = True):
    """
    Lấy hai trường model, ưu tiên cache của người gọi. KHÔNG bao giờ ném.

    `MaskCache._memo` là cơ chế nhớ CÓ SẴN của `masks.py`; dùng nó nghĩa là hai model chạy đúng
    một lần cho mỗi ảnh, kể cả khi cả `contour` lẫn `masks` cùng cần — mà không phải sửa một
    dòng nào trong `masks.py` (xem quyền sở hữu file).
    """
    if not use_faceparse:
        parse = None
    elif parse is None and cache is not None:
        try:
            parse = cache.parse
        except Exception:
            parse = None
    if parse is None and use_faceparse:
        try:
            from . import faceparse
            parse = faceparse.parse(bgr)
        except Exception:
            parse = None
    if not use_segment:
        return parse, None
    if field is None and cache is not None:
        try:
            from . import segment
            field = cache._memo("contour:field", lambda: segment.segment(bgr))
        except Exception:
            field = None
    if field is None:
        try:
            from . import segment
            field = segment.segment(bgr)
        except Exception:
            field = None
    return parse, field


# --------------------------------------------------------------------------------------
# Vẽ
# --------------------------------------------------------------------------------------


def _polyline(img: np.ndarray, pts: np.ndarray, color, thick: int, closed: bool,
              dashed: bool = False, dash_px: int = 9) -> None:
    p = np.asarray(pts, np.float64)
    if len(p) < 2:
        return
    if closed:
        p = np.concatenate([p, p[:1]], axis=0)
    if not dashed:
        cv2.polylines(img, [p.astype(np.int32)], False, color, thick, cv2.LINE_AA)
        return
    # Nét đứt theo ĐỘ DÀI CUNG, không theo chỉ số đỉnh: các đỉnh cách nhau không đều (bán kính
    # khác nhau), nên gạch theo chỉ số sẽ dài ngắn lộn xộn và trông như lỗi vẽ.
    seg = np.hypot(*(np.diff(p, axis=0).T))
    cum = np.concatenate([[0.0], np.cumsum(seg)])
    for i in range(len(p) - 1):
        if int(cum[i] // dash_px) % 2 == 0:
            cv2.line(img, tuple(p[i].astype(int)), tuple(p[i + 1].astype(int)),
                     color, thick, cv2.LINE_AA)


def render(bgr: np.ndarray, cset: ContourSet, *, legend: bool = True,
           show: Iterable[str] = KINDS) -> np.ndarray:
    """
    Ảnh minh hoạ: bốn loại đường, bốn màu lấy từ `CONTOUR_COLORS_RGB`, phần ƯỚC LƯỢNG nét đứt.

    Thứ tự vẽ có chủ ý: giải phẫu dưới cùng và MẢNH, biên da trên cùng và DÀY. Nhìn vào hình phải
    thấy ngay đường nào là số đo và đường nào là cấu trúc — đó là toàn bộ phản hồi của người dùng.
    """
    out = bgr.copy()
    show = set(show)

    if KIND_ANATOMICAL in show:
        _polyline(out, cset.anatomical_oval.points_xy, _bgr(KIND_ANATOMICAL), 1, True)
    if KIND_ESTIMATED in show:
        e = cset.estimated_full
        for s in e.segments:
            idx = s.indices()
            if len(idx) < 2:
                continue
            _polyline(out, e.points_xy[idx], _bgr(KIND_ESTIMATED), 2, False,
                      dashed=not s.visible)
    if KIND_VISIBLE in show:
        v = cset.visible_skin
        for s in v.segments:
            if not s.visible or s.edge in (EDGE_OCCLUDED_SKIN, EDGE_OCCLUDED_OBJECT,
                                           EDGE_UNKNOWN):
                continue
            idx = s.indices()
            if len(idx) >= 2:
                _polyline(out, v.points_xy[idx], _bgr(KIND_VISIBLE), 3, False)
    if KIND_HAIRLINE in show:
        for c in cset.hairline:
            _polyline(out, c.points_xy, _bgr(KIND_HAIRLINE), 3, False)

    cv2.circle(out, tuple(np.int32(cset.origin_xy)), 3, (255, 255, 255), -1)
    if legend:
        _draw_legend(out, cset)
    return out


def _draw_legend(img: np.ndarray, cset: ContourSet) -> None:
    """Chú thích SINH RA từ `legend_entries()` — không có màu hay nhãn nào viết tay ở đây."""
    fs, th = 0.42, 1
    rows = legend_entries()
    lines = [f"yaw {cset.yaw_deg:+.0f} pitch {cset.pitch_deg:+.0f} roll {cset.roll_deg:+.0f}"
             f"  near={cset.near_side}  subject_left is {cset.image_side_of_subject_left}",
             f"face_width {cset.face_width_px:.0f}px  ipd {cset.ipd_px:.0f}px  "
             f"src={'+'.join(cset.sources)}"]
    pad, lh = 8, 16
    hgt = pad * 2 + lh * (len(rows) + len(lines))
    wid = 470
    box = img[4:4 + hgt, 4:4 + wid]
    if box.shape[:2] == (hgt, wid):
        img[4:4 + hgt, 4:4 + wid] = (box * 0.25).astype(img.dtype)
    y = 4 + pad + 11
    for kind, label, rgb, dashed in rows:
        col = (rgb[2], rgb[1], rgb[0])
        if dashed:
            for x0 in range(10, 40, 10):
                cv2.line(img, (x0, y - 4), (x0 + 5, y - 4), col, 3, cv2.LINE_AA)
        else:
            cv2.line(img, (10, y - 4), (40, y - 4), col, 3, cv2.LINE_AA)
        cv2.putText(img, label, (48, y), cv2.FONT_HERSHEY_SIMPLEX, fs, col, th, cv2.LINE_AA)
        y += lh
    for s in lines:
        cv2.putText(img, s, (10, y), cv2.FONT_HERSHEY_SIMPLEX, 0.38, (235, 235, 235), 1,
                    cv2.LINE_AA)
        y += lh


# --------------------------------------------------------------------------------------
# Đo
# --------------------------------------------------------------------------------------


#: Nửa bề rộng cửa sổ dò cạnh khi đo, đơn vị IPD. Cửa sổ hẹp thì mọi sai số lớn bị CẮT CỤT ở mép
#: cửa sổ và trung bình trông đẹp giả tạo; vì thế `evaluate` còn trả `saturated` để nói thẳng có
#: bao nhiêu tia chạm mép.
EVAL_WINDOW = 0.25

#: Tương phản tối thiểu (mức xám 0..255) giữa trong và ngoài để một tia được coi là ĐO ĐƯỢC.
#: Dưới mức này thì không có cạnh nào để định vị, và ép định vị chỉ tạo ra một con số ngẫu nhiên.
EVAL_MIN_CONTRAST = 10.0

#: Hai dải lấy mức "trong" và mức "ngoài", đơn vị IPD tính từ viền. BẤT ĐỐI XỨNG CÓ LÝ DO, và lý
#: do đó là một lỗi ĐO ĐƯỢC đã mắc phải: lấy mức "ngoài" ở cuối cửa sổ (+0.25 IPD) thì trên má
#: phải của BCPP_09072026 nó rơi qua khỏi lọn tóc và chạm NỀN sáng. Da sáng, nền sáng, tóc tối ở
#: giữa — thế là chỗ cắt 50% nhảy ra tận rìa ngoài lọn tóc và 11 tia bị báo sai 7–8% bề rộng mặt
#: trong khi viền vẫn nằm đúng chỗ da giáp tóc. Lấy mức "ngoài" NGAY SÁT viền thì mức đó là TÓC,
#: và chỗ cắt rơi đúng vào ranh giới da/tóc. Dải trong đi sâu hơn được vì phía trong luôn là da.
EVAL_IN_BAND = (0.10, 0.20)
EVAL_OUT_BAND = (0.06, 0.16)


def _profile_error(bgr: np.ndarray, face, cset: ContourSet, edges_wanted: tuple[str, ...]
                   ) -> tuple[dict[str, list[float]], int, int]:
    """
    Sai số ĐỊNH VỊ biên, đo bằng chỗ cắt 50% của trắc diện độ sáng dọc tia.

    Vì sao KHÔNG dùng "gradient mạnh nhất trong cửa sổ": chân tóc có hàng chục cạnh mạnh trong
    ±0.25 IPD (từng lọn tóc là một cạnh), nên argmax hay nhảy sang một lọn khác và con số thu
    được là khoảng cách tới một sợi tóc ngẫu nhiên, không phải sai số của viền. Chỗ cắt 50% thì
    hỏi đúng câu cần hỏi: đi từ trong ra ngoài, độ sáng chuyển từ mức DA sang mức NỀN ở đâu.

    Chỉ đo tia nào có tương phản thật (`EVAL_MIN_CONTRAST`). Trả thêm số tia BỎ vì thiếu tương
    phản và số tia CHẠM MÉP cửa sổ, để không ai đọc trung bình mà tưởng đã đo hết.
    """
    g = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY) if bgr.ndim == 3 else bgr
    g = cv2.GaussianBlur(g.astype(np.float32), (0, 0), max(face.ipd * 0.008, 1.0))

    v = cset.visible_skin
    origin_uv = face.to_canonical(np.array(cset.origin_xy, np.float64)[None, :])[0]
    win = np.arange(-EVAL_WINDOW, EVAL_WINDOW + 1e-9, R_STEP * 2)
    b_in = (win <= -EVAL_IN_BAND[0]) & (win >= -EVAL_IN_BAND[1])
    b_out = (win >= EVAL_OUT_BAND[0]) & (win <= EVAL_OUT_BAND[1])
    per_kind: dict[str, list[float]] = {k: [] for k in edges_wanted}
    skipped = saturated = 0

    sel = [i for i in range(len(v)) if v.edge[i] in per_kind and v.visible[i]]
    if not sel:
        return per_kind, 0, 0
    th = v.theta[np.array(sel)]
    r = v.radius_ipd[np.array(sel)][:, None] + win[None, :]
    uv = (origin_uv[None, None, :]
          + np.stack([np.cos(th)[:, None] * np.ones_like(r),
                      np.sin(th)[:, None] * np.ones_like(r)], axis=-1) * r[..., None])
    xy = face.from_canonical(uv.reshape(-1, 2)).astype(np.float32).reshape(len(sel), len(win), 2)
    prof = _sample(g, xy, bgr.shape[:2])

    for n, i in enumerate(sel):
        p = prof[n]
        lo, hi = float(np.median(p[b_in])), float(np.median(p[b_out]))
        if abs(lo - hi) < EVAL_MIN_CONTRAST:
            skipped += 1
            continue
        cross = (p - 0.5 * (lo + hi)) * np.sign(lo - hi)
        k = np.flatnonzero(cross[:-1] > 0)
        k = k[cross[k + 1] <= 0] if k.size else k
        if k.size == 0:
            skipped += 1
            continue
        j = int(k[np.argmin(np.abs(win[k]))])            # chỗ cắt GẦN viền nhất
        if j <= 1 or j >= len(win) - 2:
            saturated += 1
        per_kind[v.edge[i]].append(abs(float(win[j])) * face.ipd)
    return per_kind, skipped, saturated


def evaluate(bgr: np.ndarray, face, cset: ContourSet) -> dict[str, Any]:
    """
    Đo sai số của BIÊN DA NHÌN THẤY, đơn vị = % BỀ RỘNG MẶT.

    KHÔNG CÓ NHÃN TAY. Nói thẳng điều đó trước khi đọc bất cứ con số nào ở dưới: không ai trong
    repo này khoanh viền mặt bằng tay, nên không có "sai số thật". Ba con số dưới đây là ba cách
    kiểm chứng KHÔNG CẦN nhãn, mỗi cách bắt một kiểu hỏng khác nhau:

    `edge_error`     khoảng cách từ viền trả về tới chỗ độ sáng chuyển nửa chừng giữa mức trong
                     và mức ngoài, chỉ tính ở cung giáp NỀN và cung CHÂN TÓC — hai chỗ bắt buộc
                     phải có một cạnh sáng-tối thật. Đây là con số gần "sai số biên da" nhất mà
                     đo được không cần nhãn. Nó KHÔNG kiểm được cung mặt/cổ: ở đó da giáp da,
                     không có cạnh nào, và bất cứ ai báo sai số ở đó là đang báo số bịa.
    `cross_model`    hai model lệch nhau bao nhiêu tại cùng một tia, TÁCH THEO LOẠI MÉP. ĐỌC CHO
                     ĐÚNG: đây KHÔNG phải thanh sai số đối xứng của kết quả hợp nhất. Đo được,
                     con số này gần như một chiều — lớp face-skin của MediaPipe (lưới 256) tràn
                     lên tóc và vùng trước tai tới 0.5 IPD, trong khi EasyPortrait dừng đúng ở
                     da. Nó đo ĐỘ THÔ CỦA NGUỒN NGỮ NGHĨA, không đo độ đúng của viền.
    `boundary_follows` viền hợp nhất bám sát nguồn nào. Cặp số này mới nói ai quyết định vị trí.
    `anatomical_gap` oval mesh cách biên da bao xa. KHÔNG phải sai số — nó là bằng chứng định
                     lượng cho việc hai đường đó không được vẽ giống nhau.
    """
    per_kind, skipped, saturated = _profile_error(
        bgr, face, cset, (EDGE_SILHOUETTE, EDGE_HAIRLINE))
    v = cset.visible_skin
    fw = cset.face_width_px
    out = {
        "face_width_px": round(fw, 1),
        "edge_error": {k: _pct_stats(np.array(vals), fw) for k, vals in per_kind.items()},
        "edge_error_all": _pct_stats(np.array(sum(per_kind.values(), [])), fw),
        "edge_error_skipped_no_contrast": skipped,
        "edge_error_at_window_rim": saturated,
        "cross_model": cset.quality["cross_model_pct_face_width"],
        "boundary_follows": cset.quality["boundary_follows_pct_face_width"],
        "anatomical_gap": cset.quality["anatomical_gap_pct_face_width"],
        "trusted_fraction": cset.quality["trusted_fraction"],
        "intrusion_rays": cset.quality["intrusion_rays"],
        "edge_histogram": cset.quality["edge_histogram"],
    }
    # Bán kính trung bình mỗi bên: bằng chứng số cho "hai bên KHÔNG dùng cùng bán kính".
    for side in ("subject_left", "subject_right"):
        msk = v.side_mask(side) & v.visible
        a = cset.anatomical_oval
        out[f"radius_{side}"] = {
            "visible_ipd": round(float(v.radius_ipd[msk].mean()), 4) if msk.any() else 0.0,
            "anatomical_ipd": round(float(a.radius_ipd[a.side_mask(side)].mean()), 4),
            "mean_confidence": round(float(v.confidence[msk].mean()), 3) if msk.any() else 0.0,
        }
    return out
