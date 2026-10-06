"""
HEAD POSE — ba trục xoay đầu: gật (pitch), lắc (yaw), nghiêng (roll).

=================================================================================================
VÌ SAO PHẢI ĐI QUA 3D CHỨ KHÔNG NẮN 2D
=================================================================================================
Gật và lắc là chuyển động RA/VÀO mặt phẳng ảnh. Cùng một cú lắc 8°, chóp mũi — nhô ra trước
1.49 IPD so với trục cổ — chạy ngang 0.17 IPD, còn hai mang tai nằm ngay trên trục thì gần như
đứng yên. Không có toạ độ z thì không thể ra chuyện đó: mọi cách nắn 2D đều đẩy cả khuôn mặt đi
CÙNG một lượng, và mắt người đọc ra ngay "cái mặt bị dán lệch" chứ không phải "cái đầu quay".

MediaPipe đã cho sẵn z cho cả 478 điểm (`Face.pts3`, cùng thang với x — xem `landmarks.detect`),
nên phần khó nhất của việc này là thứ có sẵn không mất gì. Đo trên ảnh demo: lưới trải từ
z = −0.54 IPD (chóp mũi, phía camera) tới +1.15 IPD (mang tai), trọng tâm z đúng bằng 0.

=================================================================================================
TÂM XOAY LÀ LỖ TAI, KHÔNG PHẢI TÂM KHUÔN MẶT
=================================================================================================
Cả ba trục đi qua MỘT điểm: giữa hai lỗ tai, ước bằng cặp landmark 234/454 (mấu bình tai, hai
điểm rộng nhất của viền mặt). Đúng giải phẫu — khớp chẩm-đội nằm ngay đó — và đo được nó nằm sâu
0.99 IPD sau trọng tâm lưới, khớp với ước lượng thô "đầu dày ~3 IPD, trục cổ nằm giữa".

Hậu quả nếu đặt tâm ở giữa khuôn mặt (z ≈ 0) cho tiện: viền mặt và hai mang tai (z lớn) sẽ chạy
NGƯỢC chiều chóp mũi, tức silhouette đổi chỗ ngay khi kéo một chút — tóc buộc phải chạy theo và
warp nhoè cả mảng. Đặt đúng ở tai thì viền ngoài gần như đứng yên còn ngũ quan trượt bên trong
khung đầu: đúng cái ảo giác cần, và là phương án RẺ NHẤT cho tầng warp phía sau.

=================================================================================================
BIÊN ĐỘ ĐO BẰNG DỊCH CHUYỂN, KHÔNG BẰNG GÓC
=================================================================================================
Con số có nghĩa ở đây là DỊCH CHUYỂN chứ không phải góc. Với tâm xoay ở lỗ tai, cánh tay đòn dài
nhất của cả ba trục đo được 1.34–1.57 IPD (chóp mũi tính theo chiều sâu; cằm và đỉnh trán tính
theo chiều cao), nên MỘT độ xoay đã là 0.023–0.027 IPD. MLS không dựng lại được mặt bên bị che
khuất; kéo quá tay là nhoè, không phải là quay.

Trần hiện hành — hai đường mang hai bộ số (xem «HAI ĐƯỜNG» dưới):
     đường B (đang chạy)   `MESH_MAX_PITCH/YAW/ROLL_DEG` = 2.5 / 2.5 / 2.5
     đường A (cờ = 0)      `MAX_PITCH/YAW/ROLL_DEG`      = 1.75 / 1.75 / 0.75
Đo 18/09 trên `demo_train_36` khổ 1400, kéo hết ±100 từng trục qua đúng đường ống:
     gật 12.53 px · lắc 12.22 px · nghiêng 13.10 px  (cả ba cùng lúc 23.6–25.2 px)
tức 7.06–7.57 %IPD một trục, 13.6–14.5 %IPD cả ba. Hàng rào, váy và ngưỡng gấp nếp tính từ các
số này; ai hạ/nâng `MESH_MAX_*_DEG` thì phải đo lại, đừng suy tỉ lệ (`pose_gate` không tuyến tính).

Ba trần của đường B bằng nhau không phải cho gọn mà là hệ quả của việc dùng chung một tâm xoay:
cùng cánh tay đòn thì cùng góc mới ra cùng biên độ, kéo hết ba thanh mới "nặng" ngang nhau. Muốn
nới thì nới ở ĐÂY, đừng nhân hệ số ở tầng warp — mọi con số trong khối này sẽ nói dối ngay.

=================================================================================================
TRỤC XOAY THEO ĐẦU, KHÔNG THEO KHUNG ẢNH
=================================================================================================
Người mẫu nghiêng đầu 15° trong ảnh thì trục "gật" của họ cũng nghiêng 15°; gật quanh trục ngang
của KHUNG ẢNH sẽ ra một cú vừa gật vừa lắc. Nên pitch/yaw chạy trong hệ đã khử roll bằng
`Face.roll` — đúng nguyên tắc `to_canonical` mà cả engine dựng trên đó.

KHÔNG khử yaw/pitch sẵn có của đầu: `Face.roll` đo từ hai mống mắt (hai điểm đáng tin nhất trên
mặt), còn yaw/pitch lấy từ ma trận tư thế và nhiễu hơn hẳn; phần chúng sửa được ở đây là bậc hai
(cos 6° = 0.994), không đáng đổi lấy rủi ro lệch trục trên ảnh khó.

=================================================================================================
HAI ĐƯỜNG SỐNG SONG SONG TRONG FILE NÀY — ĐỌC TRƯỚC KHI SỬA BẤT CỨ GÌ
=================================================================================================
    ĐƯỜNG A (nửa trên, tới `control_points`)  `depth_surface` → `displace(nghich=True)`
        Chiều sâu là một ĐA THỨC BẬC 3 khớp vào 468 đỉnh; trường biến dạng có giá trị ở MỌI điểm
        mặt phẳng nên áp thẳng lên lưới warp được. Bất biến (a)…(f) phát biểu trên nó
        (`tests/test_headpose_bat_bien.py`).
        KHÔNG CÒN LÀ ĐƯỜNG ĐANG CHẠY — chỉ bật khi `HEADPOSE_TAM_GIAC=0` trong môi trường.

    ĐƯỜNG B (nửa dưới, từ `mesh_topology`)    `depth_mesh` → `render_inverse`
        Chiều sâu là z THẬT của 468 đỉnh đã làm trơn Taubin; trường biến dạng dựng bằng cách
        RASTERIZE LƯỚI TAM GIÁC ĐÍCH và giải toạ độ trọng tâm — nghịch đảo CHÍNH XÁC chứ không
        xấp xỉ. Bất biến (g)…(k) phát biểu trên nó (cùng file test).
        ĐÂY LÀ ĐƯỜNG MẶC ĐỊNH (`reshape.HEADPOSE_TAM_GIAC` mặc định "1"; cờ đọc MỘT LẦN lúc
        import nên đừng lật giữa tiến trình).

Sửa đường A thì KHÔNG được đụng đường B và ngược lại — nếu không thì phép so A/B đo hai thứ khác
nhau ở hai chỗ và không kết luận được gì. Vì sao phải có đường B: xem khối dẫn ngay trên
`mesh_topology`, ở đó có số đo của cái hỏng.

=================================================================================================
GIỚI HẠN CỦA FILE NÀY — ĐỌC TRƯỚC KHI NỐI VÀO LÕI
=================================================================================================
1. ĐƯỜNG A chỉ trả CẶP ĐIỂM ĐIỀU KHIỂN nằm trên lưới 478 — tức trong phạm vi da mặt. Đầu phải
   xoay CẢ KHỐI kể cả TÓC, nhưng việc lan trường ra ngoài lưới là của TẦNG WARP.
   ĐƯỜNG B thì có VÀNH VÁY 36 đỉnh ảo ra ngoài viền — và đó không phải đổi ý: váy KHÔNG đoán z,
   nó mượn z của đỉnh viền tương ứng, nên nó không hề khai một cú xoay khác. Xem `SKIRT_IPD`.
2. Điểm nguồn nằm ĐÚNG trên landmark, trùng chỉ số với tập của `anatomy.build`. Ghép hai bộ thì
   phải CỘNG dịch chuyển trên điểm trùng, đừng nối đuôi hai mảng — hai ràng buộc chọi nhau trên
   cùng một toạ độ nguồn làm MLS trả về trung bình của hai ý muốn, tức không ý nào thành.
3. Chiếu PHỐI CẢNH, `CAM_DIST_IPD = 12` — cả HAI đường đều chia phối cảnh; bất biến (e) là phép
   kiểm bắt buộc phải xanh cho chuyện đó.
"""

from __future__ import annotations

import numpy as np

#: Mấu bình tai hai bên (cặp gương của nhau: MIRROR[234] = 454). Hai điểm SÂU NHẤT và RỘNG NHẤT
#: của viền mặt, nên chúng là ước lượng rẻ nhất cho trục cổ — xem khối "TÂM XOAY" ở đầu file.
EAR_R, EAR_L = 234, 454

#: Viền mặt của MediaPipe, 36 chỉ số theo đúng thứ tự đi vòng quanh (chép từ
#: `landmarks._ring_from_connections(FACE_LANDMARKS_FACE_OVAL)`; chép chứ không gọi để file này
#: đứng một mình được, kể cả khi chạy thẳng bằng `-m`).
OVAL_RING: tuple[int, ...] = (
    10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378,
    400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109,
)

#: Bước lấy thưa lưới trong. Trường biến dạng của một phép xoay là TRƠN và gần như tuyến tính
#: theo vị trí, nên nó không cần mật độ điểm như các slider gọt viền; chi phí MLS lại là
#: O(điểm lưới × điểm điều khiển). 12 cho 37 điểm trong, cộng 36 điểm viền là 73 — đủ để ghép
#: chung với ngân sách 149 của `anatomy` mà không thổi bay thời gian một khung hình.
INNER_STRIDE = 12

#: Trần GÓC của ba trục ĐƯỜNG A tại slider = ±100, đơn vị độ (đường B: `MESH_MAX_*_DEG`).
#:
#: Cả ba đều là GÓC vì cả ba đều là phép xoay thật (xem `control_points`). Tịnh tiến (mọi điểm đi
#: CÙNG một quãng) không có gì để mắt đọc ra là "xoay" — nó thành trượt nguyên cụm đầu, đã bị bác.
#:
#: Định cỡ theo ảnh chụp màn hình Evoto (demo_train_1, khung 0 / ±100 từng trục):
#:   1. Evoto NHẸ. Kéo hết cỡ ±100 mà tóc, tai, nền đứng y nguyên tới từng sợi; thay đổi chỉ vài
#:      pixel trên khung xem 4000px. Kéo hết cỡ là "chỉnh xong", không phải "kéo tới giới hạn kỹ
#:      thuật".
#:   2. Up/Down chủ yếu là CO DỌC: khuôn mặt ngắn lại rồi dài ra, cằm lên xuống trong khi hai mắt
#:      gần như đứng yên — thành phần `cos θ`, không phải thành phần tịnh tiến.
#:   3. Chi tiết bên trong không méo một chút nào.
#:
#: Đây là núm ĐỘ MẠNH, sửa không đụng gì tới hình học.
MAX_PITCH_DEG = 1.75
MAX_YAW_DEG = 1.75

#: Trần góc NGHIÊNG (đường A) thấp hơn hai trục kia để BA THANH NẶNG NGANG NHAU: kéo hết Tilt mà
#: mạnh hơn hai thanh còn lại thì người dùng không có cách nào đoán ra từ giao diện. Trên ảnh chụp
#: Evoto, cả dải Tilt −100…+100 chỉ chừng vài độ.
#:
#: Nghiêng là phép xoay TRONG mặt phẳng ảnh nên nó không có phần co ngắn, và nó là trục duy nhất
#: mà biên độ TĂNG theo bán kính — tức trục dễ lộ ra ngoài viền mặt nhất trong ba trục. Việc chặn
#: là của `reshape.HEAD_FADE_IN_IPD` / `HEAD_FADE_OUT_IPD` (0.0 → 0.18 tính từ oval), cộng vành
#: váy `SKIRT_IPD` phủ quá hàng rào.
MAX_ROLL_DEG = 0.75

#: Khoảng cách ỐNG KÍNH tới mặt phẳng giữa khuôn mặt, đơn vị IPD — mẫu số của phép chia phối cảnh.
#:
#: Đây là thứ biến một cú xoay thành một cú xoay THẤY ĐƯỢC LÀ 3D. Chiếu trực giao (tức
#: `CAM_DIST_IPD = ∞`) thì lắc đầu chỉ làm khuôn mặt hẹp đều lại; có phối cảnh thì nửa mặt xoay
#: LẠI GẦN ống kính NỞ RA còn nửa xoay RA XA NÉN LẠI — yêu cầu của chủ app: bên gần camera mở rộng
#: nhẹ, bên xa camera nén nhẹ.
#:
#: 12 IPD ≈ 76 cm với IPD người lớn 63 mm — khoảng chụp chân dung bằng ống 85 mm. Nhỏ hơn thì
#: phối cảnh gắt như ống góc rộng (mũi phình, tai teo); lớn hơn thì tiến dần về trực giao và mất
#: chính cái hiệu ứng vừa nói. Đây là núm để chỉnh theo mắt: hạ xuống nếu cú lắc chưa "3D" đủ.
CAM_DIST_IPD = 12.0

# ── ĐỪNG NỐI LẠI (đã thử, hỏng) ──────────────────────────────────────────────────────────────
#
# 1. Mặt VÒM chiều sâu bịa `z = BULGE·√(1 − (u/ru)² − (v/rv)²)`: `z` biến thiên theo điểm ⇒ phép
#    chiếu sau khi xoay KHÔNG còn affine ⇒ mỗi điểm đi một quãng khác nhau theo một hàm phi tuyến
#    — tức biến dạng CHI TIẾT BÊN TRONG mặt (đo: chóp mũi 23 px, viền mặt 4 px); kéo Up/Down và
#    Left/Right cùng lúc thì hai cú kéo giãn chồng nhau và mặt chảy. Evoto giữ nguyên phần bên
#    trong khuôn mặt và chỉ warp cả khối.
#
# 2. Vòng NEO 48 điểm trên ellipse 1,30 lần viền mặt, đích trùng nguồn: cộng với `z = 0` ở viền,
#    nó biến khuôn mặt thành một cái KHUÔN CỨNG để phần ruột trượt bên trong; trường dịch chuyển
#    có ở mọi điểm trên mặt nên vòng đứng yên sát viền chọi thẳng với nó — phá độ cứng lõi tới 49,6%.
#
# Việc chặn tầm với là của HÀNG RÀO bên `reshape.py` (`HEAD_FADE_IN_IPD` → `HEAD_FADE_OUT_IPD`,
# 0.0 → 0.18 tính từ oval): nó nhân TRƠN và tắt dần trên quãng dài, chứ không phải một ràng buộc
# cứng cắm sát mép mặt.

#: Kẹp chiều sâu tâm xoay, tính từ trọng tâm z của lưới, đơn vị IPD. z của hai mấu bình tai là
#: số ĐO nên nó theo được từng khuôn mặt, nhưng trên ảnh khó (tai bị tóc che, mặt quay gắt) nó
#: trôi được. Nông quá thì cú lắc thoái hoá thành trượt ngang cả mặt; sâu quá thì cả đầu tịnh
#: tiến và không còn gì để đọc ra là "quay".
PIVOT_DEPTH_MIN, PIVOT_DEPTH_MAX = 0.6, 1.6


def _point_indices() -> np.ndarray:
    """Chỉ số landmark làm điểm điều khiển: cả vòng viền mặt + lưới trong lấy thưa."""
    ring = set(OVAL_RING)
    inner = [i for i in range(0, 468, INNER_STRIDE) if i not in ring]
    # Bỏ 468..477 (mống mắt): chúng nằm trên mặt CẦU nhãn cầu, z của chúng không cùng một khối
    # cứng với hộp sọ, và kéo riêng con ngươi theo là cách nhanh nhất để mắt lé đi một chút.
    return np.array(sorted(ring | set(inner)), dtype=np.int32)


#: Tính một lần — tập điểm là hằng, và nó phải TẤT ĐỊNH giữa các khung hình (đổi tập điểm giữa
#: hai lần preview là đổi trường biến dạng, tức ảnh nhảy khi người dùng không đụng gì).
POINTS = _point_indices()



def head_ellipsoid(face):
    """
    Khối cầu dẹt khớp vào viền mặt: `(e_u, e_v, tâm_px, cu, cv, ru, rv)`.

    `e_u/e_v` là KHUNG CỦA ĐẦU, không phải khung ảnh — sang phải và xuống dưới THEO TRỤC ĐẦU của
    người mẫu. Trên ảnh mà người ta vốn đã nghiêng đầu sẵn, "lên" của thanh trượt phải là "lên
    theo đầu người ta"; lấy theo cạnh tấm ảnh thì kéo Ngẩng/Cúi ra một cú gật chéo.

    Bán trục lấy từ độ trải THẬT của viền mặt, không từ hằng số gõ tay: mặt dài và mặt tròn là
    hai khối khác nhau, mà cùng một góc xoay thì phải cho cùng một CẢM GIÁC trên cả hai.

    Tâm lấy giữa HỘP BAO của viền chứ không lấy trọng tâm — mật độ đỉnh quanh cằm dày hơn quanh
    trán, nên trọng tâm bị kéo tụt xuống và cả khối xoay quanh một điểm thấp hơn thực tế.
    """
    ca, sa = np.cos(face.roll), np.sin(face.roll)
    e_u = np.array([ca, sa])            # sang PHẢI theo trục đầu
    e_v = np.array([-sa, ca])           # XUỐNG theo trục đầu (hệ ảnh có y hướng xuống)
    oval = np.asarray(face.oval, np.float64)
    ou, ov = oval @ e_u, oval @ e_v
    cu = float(ou.min() + ou.max()) * 0.5
    cv = float(ov.min() + ov.max()) * 0.5
    ru = max(float(ou.max() - ou.min()) * 0.5, 1e-6)
    rv = max(float(ov.max() - ov.min()) * 0.5, 1e-6)
    return e_u, e_v, e_u * cu + e_v * cv, cu, cv, ru, rv


def _poly3(u: np.ndarray, v: np.ndarray) -> np.ndarray:
    """Ma trận thiết kế đa thức bậc 3 hai biến — 10 cột, thứ tự cố định."""
    return np.stack([np.ones_like(u), u, v, u * u, u * v, v * v,
                     u ** 3, u * u * v, u * v * v, v ** 3], axis=1)


def depth_surface(face):
    """
    Mặt CHIỀU SÂU của khuôn mặt: `(hệ_số_đa_thức_bậc_3, z_min, z_max)`, đơn vị IPD.

    ═══ ĐÂY LÀ CHỖ ĐÃ GIẾT BẢN 3D LẦN ĐẦU, VÀ LÀ CÁCH CHỮA ═══

    MediaPipe trả z cho cả 478 đỉnh, cùng thang với x. Bản 3D đầu tiên đọc THẲNG z đó rồi xoay
    — và hỏng nặng: khoảng cách hai đồng tử TĂNG 3,8% dưới một cú quay ngang. (`depth_mesh` của
    đường B đo lại và chỉ ra chẩn đoán này sai — đọc docstring ở đó trước khi dựa vào nó.)

    Lý do không phải viết sai. `pts3.z` là ĐẦU RA HỒI QUY, không phải chiều sâu đo được: sai số
    TỪNG ĐỈNH cỡ vài phần trăm bề rộng mặt. Xoay một đám mây điểm có z nhiễu rồi chiếu xuống thì
    nhiễu z BIẾN THÀNH nhiễu x,y ngay trong ảnh — với cánh tay đòn ~1,5 IPD, vài phần trăm z đủ
    đẩy từng điểm đi vài pixel theo hướng NGẪU NHIÊN, và MLS trung thực nội suy đúng đám nhiễu đó.

    Nhưng nhiễu ấy là nhiễu TẦN SỐ CAO, còn HÌNH của khuôn mặt là tần số thấp: mũi nhô ra, thái
    dương lùi vào, cằm hơi lùi. Khớp một mặt đa thức bậc 3 (10 hệ số) vào 468 điểm là phép lọc
    thông thấp bằng bình phương tối thiểu — nó giữ trọn cái hình và vứt trọn cái nhiễu, vì 10 bậc
    tự do không đủ chỗ để chép lại nhiễu của 468 đỉnh.

    Nên bản này KHÁC CẢ HAI bản trước:
        bản 03/08  z THẬT, nhiễu       → nhiễu thành biến dạng
        bản 04/08  z BỊA (mặt vòm)     → mất hình thật, và z = 0 ở viền nên viền bị ghim
        bản này    z THẬT ĐÃ LÀM TRƠN  → có hình thật, không nhiễu, không ghim gì cả

    Bậc 3 chứ không phải bậc 2: bậc 2 là một mặt bậc hai, nó tả được "mặt cong ra trước" nhưng
    không tả nổi sống mũi nhô hẳn lên giữa hai hốc mắt lõm. Bậc 4 trở lên bắt đầu chép nhiễu.

    `z_min/z_max` trả kèm để người gọi KẸP khi ngoại suy ra ngoài viền mặt: đa thức bậc 3 ra
    ngoài miền khớp thì phóng đi rất nhanh, mà lưới warp có điểm nằm ngoài mặt.

    Quy ước dấu: z DƯƠNG là về phía ống kính (MediaPipe khai ngược nên có dấu trừ ở dưới). Trừ
    trung bình để tâm xoay nằm đúng giữa khối, không lệch ra trước hay ra sau.
    """
    e_u, e_v, _, cu, cv, _, _ = head_ellipsoid(face)
    ipd = max(float(face.ipd), 1e-6)
    p = np.asarray(face.pts3, np.float64)[:468]
    u = (p[:, :2] @ e_u - cu) / ipd
    v = (p[:, :2] @ e_v - cv) / ipd
    z = -p[:, 2] / ipd
    z = z - z.mean()
    coef = np.linalg.lstsq(_poly3(u, v), z, rcond=None)[0]

    # ── GỐC CHIỀU SÂU ĐẶT Ở TRỤC HAI LỖ TAI, KHÔNG Ở TRỌNG TÂM KHỐI ──────────────────────────
    # Lấy gốc ở trọng tâm thì hai mang tai nằm sâu 0,77 IPD SAU gốc, còn chóp mũi chỉ nhô 0,29 IPD
    # TRƯỚC gốc — tay đòn của tai dài gấp 2,6 lần tay đòn của mũi, nên lắc đầu làm HAI TAI VĂNG
    # MẠNH HƠN CHÓP MŨI (đo: mũi 11,2 px, gò má và mang tai 21,2 px). Khớp chẩm-đội — chỗ cái đầu
    # thật gật và lắc quanh nó — nằm ngang tầm lỗ tai (khối «TÂM XOAY» đầu file). Đặt gốc ở đó thì
    # viền mặt hai bên gần như đứng yên còn ngũ quan trượt bên trong khung đầu. Ba phép kiểm bất
    # biến canh chuyện này.
    ue = (np.asarray(face.pts, np.float64)[[EAR_R, EAR_L]] @ e_u - cu) / ipd
    ve = (np.asarray(face.pts, np.float64)[[EAR_R, EAR_L]] @ e_v - cv) / ipd
    z0 = float((_poly3(ue, ve) @ coef).mean())
    coef = coef.copy()
    coef[0] -= z0                                   # hạ cả mặt xuống, gốc về đúng trục tai
    fit = _poly3(u, v) @ coef
    return coef, float(fit.min()), float(fit.max())


def _rot(pitch: float, yaw: float, roll: float) -> np.ndarray:
    """
    Ma trận xoay 3×3 trong KHUNG ĐẦU: u sang phải, v xuống dưới, z về phía ống kính.

    Thứ tự nhân R = Rz·Ry·Rx — nghiêng áp SAU CÙNG, vì nghiêng là phép xoay trong mặt phẳng ảnh
    và người dùng đọc nó là "xoay cái ảnh đã gật/lắc", không phải "gật quanh một trục đã nghiêng".
    """
    cx, sx = np.cos(pitch), np.sin(pitch)
    cy, sy = np.cos(yaw), np.sin(yaw)
    cz, sz = np.cos(roll), np.sin(roll)
    rx = np.array([[1, 0, 0], [0, cx, -sx], [0, sx, cx]])      # quanh trục u — gật
    ry = np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]])      # quanh trục v — lắc
    rz = np.array([[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]])      # trong mặt phẳng ảnh — nghiêng
    return rz @ ry @ rx


def displace(face, pitch: float, yaw: float, roll: float,
             xy: np.ndarray, cam: float | None = None,
             nghich: bool = False) -> np.ndarray | None:
    """
    Dịch chuyển PIXEL tại các điểm ảnh bất kỳ `xy` (N, 2). `None` khi cả ba thanh bằng 0.

    `nghich=True` trả ÁNH XẠ NGƯỢC (đích → nguồn) — thứ mà tầng warp cần. Xem khối «CHIỀU» dưới.

    Đây là hàm LÕI — cả `control_points` lẫn tầng warp đều gọi nó, nên chỉ có MỘT phép biến hình
    trong file này. Nhận toạ độ bất kỳ chứ không riêng landmark, vì `reshape` áp thẳng lên lưới
    warp thay vì giải MLS: chiều sâu ở đây là một ĐA THỨC, tức có giá trị ở mọi điểm của mặt
    phẳng, nên không cần nội suy từ landmark ra lưới.

    ═══ BỐN BƯỚC ═══

        1. Nâng mỗi điểm ảnh lên 3D bằng mặt chiều sâu đã làm trơn  → (u, v, z)
        2. Xoay quanh TRỌNG TÂM KHỐI MẶT: P' = R·P
        3. Chiếu PHỐI CẢNH, không phải trực giao: q = P'.uv · D/(D − P'.z)
        4. Trả về HIỆU q' − q, chứ không phải q'

    Bước 4 là chỗ bảo đảm bất biến "ba thanh bằng 0 thì ảnh không đổi một pixel": ở R = I thì
    P' = P nên hiệu bằng đúng 0, kể cả khi mô hình chiếu có sai lệch. Trả thẳng q' thì mọi sai
    số của mô hình chiếu đổ hết vào ảnh ngay cả khi người dùng chưa kéo gì.

    Hệ quả của bước 3 — thứ một phép affine KHÔNG có:
    dưới một cú lắc, nửa mặt xoay LẠI GẦN ống kính nở ra, nửa xoay RA XA nén lại. Chóp mũi (z lớn)
    chạy nhiều hơn hẳn gò má (z nhỏ), và viền mặt hai bên đi hai đường khác nhau. Không có một
    vectơ dịch chuyển chung nào cả.

    ═══ CHIỀU — ĐỌC KỸ ═══

    `cv2.remap` hỏi *"pixel ĐÍCH này lấy màu từ đâu trong ảnh nguồn"*, nên trường mà tầng warp
    cộng vào lưới phải là ánh xạ NGƯỢC (đích → nguồn). Mọi nhóm khác đạt điều đó bằng cách gọi
    `mls_rigid(dst, src, grid)` — TRÁO thứ tự tham số.

    Nhóm này thì không, và nó là nhóm DUY NHẤT không đi qua MLS nên không ai tráo hộ. Đo được
    04/08 trên `demo_train_36`, `head_pitch = +100` (ngẩng, mũi phải đi LÊN):

        ý muốn tại điểm điều khiển : chóp mũi Δy = −13,17 px  (âm = lên)
        thực tế trên ảnh đã render : chóp mũi Δy = +14,56 px  (đi XUỐNG)

    Tức Head Pose chạy NGƯỢC — và mắt không bắt được, vì một cú gật ngược vẫn đọc ra là một cú gật.

    Hệ quả thứ hai mới là chỗ đau, và nó là NGUỒN CỦA SHEAR: dùng trường thuận làm trường nghịch
    nghĩa là chiều sâu được tra TẠI VỊ TRÍ ĐÍCH thay vì tại vị trí NGUỒN. Sai chỗ tra chiều sâu
    thì mỗi điểm bị xoay theo một z không phải của nó.

    Cách chữa ĐÚNG không phải đảo dấu — đảo dấu chỉ đúng tới bậc nhất. Nghịch đảo thật của một
    phép xoay là phép xoay góc ÂM, nên `nghich=True` xoay bằng `Rᵀ` và tra chiều sâu tại chính
    điểm đích. Hai việc, không phải một.
    """
    a_pitch = np.radians(float(np.clip(pitch, -100.0, 100.0)) / 100.0 * MAX_PITCH_DEG)
    a_yaw = np.radians(float(np.clip(yaw, -100.0, 100.0)) / 100.0 * MAX_YAW_DEG)
    a_roll = np.radians(float(np.clip(roll, -100.0, 100.0)) / 100.0 * MAX_ROLL_DEG)
    if a_pitch == 0.0 and a_yaw == 0.0 and a_roll == 0.0:
        return None

    e_u, e_v, _, cu, cv, _, _ = head_ellipsoid(face)
    ipd = max(float(face.ipd), 1e-6)
    coef, z_lo, z_hi = depth_surface(face)

    q = np.asarray(xy, np.float64)
    u = (q @ e_u - cu) / ipd
    v = (q @ e_v - cv) / ipd
    # KẸP chiều sâu vào đúng khoảng đo được trên mặt. Lưới warp có điểm nằm ngoài viền, mà đa
    # thức bậc 3 ra ngoài miền khớp thì phóng đi rất nhanh — không kẹp thì một ô lưới ở góc ảnh
    # nhận z hàng chục IPD và phép chia phối cảnh nổ tung ngay tại đó.
    z = np.clip(_poly3(u, v) @ coef, z_lo, z_hi)

    p0 = np.stack([u, v, z], axis=1)
    # `Rᵀ` là nghịch đảo của `R` vì ma trận xoay trực giao. Không viết `_rot(-p, -y, -r)`: thứ tự
    # nhân `Rz·Ry·Rx` không giao hoán nên đảo dấu ba góc mà giữ nguyên thứ tự KHÔNG cho nghịch
    # đảo — nó cho một phép xoay khác, sai ở bậc hai theo góc.
    rot = _rot(a_pitch, a_yaw, a_roll)
    p1 = p0 @ (rot if not nghich else rot.T).T

    # Chia phối cảnh. `CAM_DIST_IPD` lớn hơn nhiều so với bề dày mặt nên mẫu số không bao giờ tới
    # 0; vẫn kẹp để một z bất thường không sinh vô cực chạy vào ánh xạ warp.
    # `cam` là THAM SỐ chứ không đọc thẳng hằng số module: bất biến (e) chạy cùng một cú xoay hai
    # lần, một lần phối cảnh một lần trực giao (`cam=1e6`). «Vá hằng số module rồi gọi lại» ĐÃ HỎNG
    # một lần (04/08): hai bản module cùng nạp thì vá bản nào bản kia không biết, và phép đo trả
    # về đúng 0,00 px một cách rất thuyết phục.
    d = float(CAM_DIST_IPD if cam is None else cam)
    s0 = d / np.maximum(d - p0[:, 2], 0.25 * d)
    s1 = d / np.maximum(d - p1[:, 2], 0.25 * d)
    duv = p1[:, :2] * s1[:, None] - p0[:, :2] * s0[:, None]
    return (np.outer(duv[:, 0], e_u) + np.outer(duv[:, 1], e_v)) * ipd


def control_points(face, pitch: float, yaw: float, roll: float
                   ) -> tuple[np.ndarray, np.ndarray]:
    """
    Cặp (nguồn, đích) trên landmark, toạ độ PIXEL. Ba thanh bằng 0 → hai mảng RỖNG.

    Chỉ còn dùng cho bộ bất biến đường A (`tests/test_headpose_bat_bien.py`): tầng warp gọi thẳng
    `displace` lên lưới. Giữ nó vì mọi bất biến của file này phát biểu trên landmark, và landmark
    là thứ đối chiếu được với giải phẫu.

    QUY ƯỚC DẤU — kiểm bằng bất biến (d), không được tin suông:
        pitch > 0  NGẨNG lên   ·  yaw > 0  quay sang PHẢI ảnh
        roll  > 0  nghiêng theo chiều kim đồng hồ
    """
    empty = np.empty((0, 2), dtype=np.float32)
    src = face.pts[POINTS].astype(np.float64)
    d = displace(face, pitch, yaw, roll, src)
    if d is None:
        return empty, empty
    return src.astype(np.float32), (src + d).astype(np.float32)
# --------------------------------------------------------------------------------------


# =================================================================================================
#
#   ĐƯỜNG THỨ NĂM — LƯỚI TAM GIÁC ĐÍCH.  Mọi thứ từ đây xuống là ĐƯỜNG MỚI, chạy SONG SONG với
#   `depth_surface` + `displace` ở trên. Đường trên KHÔNG bị sửa một ký tự nào: nó là bản A của
#   phép so A/B, và sáu bất biến (a)…(f) vẫn phát biểu trên nó.
#
#   ─── VÌ SAO PHẢI ĐỔI ĐƯỜNG, NÓI BẰNG SỐ ───
#
#   Triệu chứng của đường A: Up/Down làm hốc mắt, mắt, sống mũi, cánh mũi, má và hàm co giãn
#   không đều; Left/Right thì hình cục bộ của mắt, mũi, miệng bị stretch/shear. Hai nguyên nhân,
#   cả hai đo được:
#
#   1. ĐA THỨC BẬC 3 CHỈ CÓ 10 BẬC TỰ DO cho 468 đỉnh. Đo trên `demo_train_36` (IPD 173,1 px):
#          dải chiều sâu khớp được của đa thức   1,318 IPD
#          dải chiều sâu THẬT của lưới           1,912 IPD          ⇒ đa thức NÉN 1,45 lần
#          chóp mũi 1 − mang tai 234/454: thô +1,558 IPD → đa thức +0,600 IPD (nén 2,6 lần)
#          chóp mũi 1 − gốc mũi 168:      thô +0,279 IPD → đa thức −0,018 IPD  ⇒ ĐỔI DẤU
#      Dòng cuối là bản án: mô hình đang chạy khai chóp mũi LÕM HƠN gốc mũi. Dưới cú lắc, chóp
#      mũi chạy đúng bằng da má — đó chính là "sống mũi, cánh mũi bị stretch".
#
#   2. `displace(nghich=True)` tra chiều sâu tại toạ độ ĐÍCH, trong khi nghịch đảo thật cần chiều
#      sâu tại toạ độ NGUỒN CHƯA BIẾT. Đó là xấp xỉ bậc nhất, và phần dư của nó ĐO ĐƯỢC — lấy đỉnh
#      nguồn S, đi thuận ra D, rồi hỏi đường cũ D quay về đâu:
#          Ngẩng/Cúi +100   |d|max 17,44 px   dư trung vị 1,328 px  p95 3,180 px  = 29,2 % biên độ
#          Trái/Phải +100   |d|max 17,98 px   dư trung vị 0,534 px  p95 4,533 px  = 38,4 % biên độ
#          Nghiêng  +100    |d|max 14,98 px   dư trung vị 0,022 px  p95 0,064 px  =  1,1 % biên độ
#      Nghiêng là phép xoay TRONG mặt phẳng ảnh — nó không đọc z, và nó gần như không sai. Hai
#      trục kia đọc z, và chúng sai 29–38 %. Phần dư ĐÚNG BẰNG cái đọc sai chiều sâu. Ở riêng cụm
#      mắt, cú lắc để lại 3,374 px = 22,2 % biên độ cụm — đó là "local shape của mắt bị shear",
#      đo bằng pixel chứ không bằng cảm giác.
#
#   ─── ĐƯỜNG MỚI KHÔNG XẤP XỈ CHỖ NÀO ───
#
#   Với mỗi tam giác, gọi Sₐ,S_b,S_c là ba đỉnh NGUỒN và Dₐ,D_b,D_c ba đỉnh ĐÍCH. Phép biến hình
#   thuận trên tam giác đó là phép affine A duy nhất thoả A(S_i) = D_i. Toạ độ trọng tâm BẤT BIẾN
#   qua affine, nên với q = λ₀Dₐ + λ₁D_b + λ₂D_c thì A⁻¹(q) = λ₀Sₐ + λ₁S_b + λ₂S_c. Rasterize tam
#   giác ĐÍCH, giải λ theo bộ D, ghi tổ hợp λ của bộ S — trường sinh ra CHÍNH LÀ A⁻¹, chính xác.
#
#   Chiều sâu chỉ vào cuộc ĐÚNG MỘT LẦN, lúc tính D_i = S_i + d(S_i) với phép xoay THUẬN, mà ở đó
#   S_i là landmark ĐÃ BIẾT. Cái "chưa biết" biến mất khỏi bài toán chứ không được xấp xỉ. Đo lại
#   phần dư nghịch đảo trên đường mới ở khổ 1400: trung vị 0,025 px, p95 0,120 px — phần còn lại
#   là làm tròn về pixel nguyên của chính phép đo.
#
# =================================================================================================

#: Số đỉnh của lưới mặt THẬT (0…467). 468…477 là mống mắt — chúng nằm trên mặt CẦU nhãn cầu, KHÔNG
#: cùng một khối cứng với hộp sọ, nên chúng không được vào phép làm trơn chiều sâu.
MESH_N = 468

#: Ba đỉnh TRỤC QUẠT bịt ba lỗ thủng của lưới, và 36 đỉnh VÀNH VÁY — xem `mesh_topology`.
HUB_EYE_R, HUB_EYE_L, HUB_LIP = 468, 469, 470
SKIRT_0 = 471
VERT_N = SKIRT_0 + 36                       # 507

#: Bộ lọc TAUBIN trên đồ thị lưới 468 đỉnh: λ lượt CO, μ lượt NỞ, lặp N lượt.
#:
#: ═══ VÌ SAO KHÔNG LÀM TRƠN BẰNG LAPLACIAN THUẦN, VÀ VÌ SAO KHÔNG BỎ LÀM TRƠN ═══
#:
#: Hệ số truyền của một cặp λ|μ theo tần số đồ thị k là (1−λk)(1−μk): xấp xỉ 1 ở tần thấp, tắt
#: nhanh ở tần cao. Laplacian thuần KHÔNG có lượt nở nên nó rút biên độ ở MỌI tần — đó đúng là
#: "làm trơn đến mức mất cấu trúc chiều sâu cục bộ". ĐIỀU KIỆN BẮT BUỘC: 0 < λ < −μ; sai điều kiện
#: đó thì bộ lọc KHUẾCH ĐẠI tần cao thay vì tắt.
#:
#: Bảng đo trên 20 ảnh demo, ba thước: ① phần cấu trúc giữ lại, ② độ nhám bậc 2 (mIPD), ③ shear dư
#: (px, khớp KHÔNG CHIA phần phản đối xứng của z theo phần phản đối xứng của u):
#:      z THÔ chưa làm trơn        giữ 100,0 %   nhám 32,67   shear 0,238
#:      Laplacian đều λ0,5 N2      giữ  94,9 %   nhám  9,87   shear 0,281
#:      Laplacian đều λ0,5 N8      giữ  83,3 %   nhám  2,03   shear 0,330
#:      TAUBIN 0,60/−0,62 N6       giữ  98,5 %   nhám  8,34   shear 0,311     ← bản này
#:      đa thức bậc 3 (đường cũ)   giữ  52,9 %   nhám 23,49   shear 1,366
#: Đa thức bị ÁP ĐẢO trên CẢ HAI trục cùng lúc: giữ ít cấu trúc hơn mọi ứng viên VÀ shear gấp 5,7
#: lần z thô. Không có đánh đổi nào mà nó thắng.
#:
#: ĐÃ THỬ VÀ LOẠI, ghi lại để đừng ai đi lại: trọng số 1/|e| (giữ 81,7 % / shear 0,448 — cụm đỉnh
#: dày ở mắt và môi tự trộn với nhau mạnh hơn là vươn ra ngoài, ngược điều mong muốn); trọng số
#: COTAN (shear 0,674, tệ nhất bảng — tessellation chiếu xuống 2D có 525/2562 góc cho cotan ÂM,
#: cạnh dài nhất / ngắn nhất = 60,6 lần, trọng số cotan cần lưới đẹp mà lưới này không đẹp);
#: khuếch tán nhiệt ẩn cotan + khối lượng (shear 0,781, cùng bệnh lưỡi dao); đa thức + phần dư đã
#: làm trơn (shear 0,803 — cộng một số hạng đúng vào một nền sai thì vẫn sai).
#:
#: Và một điều đi ngược trực giác, phải nói ra: MỌI mức làm trơn đều làm shear TĂNG, đơn điệu
#: (Taubin N3 0,278 → N20 0,351). Lưới có bốn vòng biên, 88 đỉnh biên chỉ có láng giềng phía
#: TRONG nên bị kéo tụt — và kéo tụt không đối xứng khi đầu đang lắc. Làm trơn không miễn phí;
#: N = 6 là chỗ đứng giữa "còn 98,5 % cấu trúc" và "nhám đã xuống bốn lần".
TAUBIN_LAMBDA, TAUBIN_MU, TAUBIN_PASSES = 0.60, -0.62, 6

#: Bề rộng VÀNH VÁY nối ra ngoài viền mặt, đơn vị IPD — xem `mesh_topology` mục váy.
#:
#: 0,207 = 1,15 × `reshape.HEAD_FADE_OUT_IPD` (0,18). KHÔNG import ngược từ `reshape` — file này
#: cố ý đứng một mình; nguồn sự thật vẫn ở bên đó, đây là bản chép có ghi nguồn, và
#: `render_inverse(..., skirt_ipd=...)` cho người gọi truyền thẳng số bên kia vào để hai bên khỏi
#: trôi khỏi nhau.
#:
#: ═══ VÁY PHẢI RỘNG HƠN HÀNG RÀO, VÀ ĐÂY LÀ SỐ ĐO CHỨNG MINH ═══
#:
#: Hệ số 1,15 KHÔNG phải làm đẹp. Hàng rào bên `reshape` đo khoảng cách bằng
#: `cv2.distanceTransform(DIST_L2, 3)`, mà chính chú thích của nó đã ghi là XẤP XỈ Euclid sai vài
#: phần trăm. Váy đúng bằng hàng rào thì có một vành mỏng nơi `fade > 0` mà raster đã bằng 0 → một
#: cái VÁCH mọc lại ngay trên silhouette, đúng thứ vành váy sinh ra để dẹp.
#:
#: Nới hàng rào mà giữ nguyên váy làm mọi thứ TỆ HƠN — ngược trực giác, và lý do đúng là cái
#: vách: chỗ raster hết mà hàng rào chưa tắt thì trường rơi từ giá trị đầy về 0 trong một pixel.
#:
#: ═══ LUẬT ĐỦ CÓ HAI SỐ HẠNG, VÀ 0,207 KHÔNG PHẢI BỀ RỘNG ĐƯỜNG ĐANG CHẠY DÙNG ═══
#:
#: (a) SỐ HẠNG THỨ HAI. Raster vẽ tam giác ĐÍCH, nên mép váy cũng DỜI theo cú xoay; phía cú xoay
#:     đẩy VÀO thì mép váy đích lùi vào trong hàng rào và để hở lại đúng cái vách. Luật đủ là
#:     `váy_nguồn ≥ 1,15 × hàng_rào + quãng_dời_của_viền`, và bề rộng ấy phải đo VUÔNG GÓC với
#:     viền (hướng toả lấy từ tâm ellipsoid nên trên mặt lắc sẵn nó nằm xiên). Số đo, cách tính
#:     và hai hằng mới ở `rim_reach_ipd`, `_skirt_offsets` và `reshape.SKIRT_REACH_MARGIN`.
#:     Đếm «pixel hàng rào còn mở mà raster không phủ» trên 80 ca (4 ảnh × 10 cú × 2 khổ):
#:     váy cố định 0,207 hở 80/80 ca, tới 31 379 px; luật đủ hở 0/80.
#:
#: (b) 0,207 CHỈ LÀ MẶC ĐỊNH CỦA NGƯỜI GỌI KHÔNG KHAI GÌ. Đường đang chạy
#:     (`reshape._headpose_raster_field`) truyền `skirt_ipd=reshape._head_skirt_ipd(...)`, đo
#:     được 0,261–0,290 IPD trên `demo_train_36` tuỳ cú kéo. Ai đọc 0,207 rồi tính hàng rào từ
#:     nó sẽ tính trên một con số sản phẩm không dùng. Số đo hàng rào hiện hành chỉ ở MỘT chỗ —
#:     `reshape.py` khối `HEADPOSE_TAM_GIAC`; đừng chép sang đây.
SKIRT_IPD = 0.207

#: Trần GÓC của ĐƯỜNG LƯỚI tại slider ±100, đơn vị độ. Ba trục BẰNG NHAU, và đó là kết luận chứ
#: không phải cho gọn. Có HAI trần tách bạch: trần AN TOÀN HÌNH HỌC 10° (`pose_gate` canh) và trần
#: THẨM MỸ = 25 % của nó = 2,5° (giá trị dưới đây — xem khối «ĐỘ MẠNH» cuối).
#:
#: ═══ VÌ SAO TRẦN HÌNH HỌC LÀ 10° ═══
#:
#: (1) Chỉ dẫn chủ app cho ba dải: Pitch ±8–12°, Yaw ±10–15°, Roll ±10–15°. GIAO của ba dải là
#:     [10°, 12°]. 10° là số THẤP NHẤT thoả cả ba cùng lúc bằng MỘT hằng số.
#:
#: (2) Một hằng số cho cả ba là thứ làm BA THANH NẶNG NGANG NHAU — nguyên tắc đã ghi ở
#:     `MAX_ROLL_DEG`: cùng tâm xoay thì cùng góc mới ra cùng biên độ. Đo p95 dịch chuyển trên 468
#:     đỉnh, bốn ảnh demo (đơn vị IPD):
#:         Ngẩng/Cúi 10°   0,259 · 0,240 · 0,267 · 0,244
#:         Trái/Phải 10°   0,248 · 0,236 · 0,255 · 0,245
#:         Nghiêng   10°   0,249 · 0,229 · 0,291 · 0,230
#:     Ba hàng trùng nhau trong 10 %. Ở đường CŨ thì không: pitch/yaw 7° cho 0,086–0,104 IPD còn
#:     roll 3° cho 0,080–0,087 — và ba số đó chỉ cân nhau vì đã GÕ TAY ba trần khác nhau (7/7/3).
#:     Phải gõ tay là vì đa thức nén chiều sâu ở hai trục CÓ z mà không đụng trục KHÔNG có z; bỏ
#:     phép nén đi thì một trần duy nhất tự cân.
#:
#: (3) 10° là chỗ CỔNG AN TOÀN chưa cắn. Đo trên 46 ảnh demo, tỉ lệ DIỆN TÍCH mặt hiện có
#:     σ₁/σ₂ > 4 khi kéo hết cả ba thanh: ở 10° là 1,04 % (trung vị) / 1,71 % (tệ nhất 46 ảnh);
#:     ở 12° là 1,46 / 2,32 %; ở 15° là 2,22 / 3,49 %. Ngưỡng cổng đặt 2,5 %
#:     (xem `GATE_AREA_FRAC`), nên 10° còn 46 % dư địa còn 15° thì cổng cắn thật.
#:
#: Biên độ ở 10° gấp ~2,9 lần đường A (maxΔ 50,4 / 47,2 / 52,0 px so 17,4 / 18,0 / 15,0 px trên
#: `demo_train_36` @1400) — chỉ ~1,4 lần do góc, phần còn lại do dải chiều sâu THẬT rộng gấp
#: 1,45–1,68 lần dải đa thức (mục 1 ở khối trên).
#:
#: ═══ CƠ CHẾ GẤP NẾP CỦA HÀNG RÀO ═══
#:
#: Hàng rào `reshape.HEAD_FADE_OUT_IPD = 0.18` nhân trường bằng một smoothstep, mà smoothstep có
#: độ dốc lớn nhất `1,5 / W`. Trường cuối là `d · f`, nên phần Jacobi mà RIÊNG hàng rào thêm vào
#: cỡ `|d| · 1,5 / W`. Quá 1 là GẤP NẾP — số học, không phải số đo. Ở trần 2,5° chỉ ca «cả ba
#: thanh ±100» vượt 1 (1,14–1,21 trên `demo_train_36` @1400) và guard dọn hết (`fold_after = 0`).
#: Bảng số hiện hành nằm MỘT CHỖ, ở `reshape.py` khối `HEADPOSE_TAM_GIAC`; đừng chép lại đây.
#:
#: KHÔNG chữa bằng cách nới riêng hàng rào mà giữ nguyên váy — xem `SKIRT_IPD`, làm thế thì chỗ
#: raster hết mà rào chưa tắt lại thành vách.
#:
#: Biên độ đi theo góc lắc SẴN CÓ của người mẫu (so đường A: 1,35 lần ở yaw 2° → 2,15 lần ở yaw
#: 26°): lưới thật trung thực với vật lý, nên kéo hết cỡ trên ảnh mặt nghiêng MẠNH GẤP RƯỠI ảnh
#: chính diện. Chưa chuẩn hoá theo dải z đo được — quyết định của chủ app, để ngỏ.
#:
#: ═══ ĐỘ MẠNH: 25 % TRẦN HÌNH HỌC — chủ app chốt, đọc trước khi nâng lại ═══
#:
#: Thanh vẫn chạy −100…+100 nhưng kéo HẾT CỠ chỉ bằng 25 % của 10° = 2,5° (chủ app kéo thử 15 %
#: rồi chốt 25 %). Hạ trần góc chứ KHÔNG kẹp thanh trượt: kẹp thanh thì con số trên màn hình lệch
#: khỏi mọi thanh khác của app và người dùng phải nhớ hai thang số. Đo `demo_train_36` @1400 kéo
#: hết cỡ: ~12,5 px (gốc 10° ~50 px) — khớp Evoto: kéo hết ±100 mà tóc, tai, nền đứng y nguyên.
MESH_MAX_PITCH_DEG = 2.5
MESH_MAX_YAW_DEG = 2.5
MESH_MAX_ROLL_DEG = 2.5

#: ═══ CỔNG AN TOÀN — HAI CÂU HỎI, ĐO TRÊN TỪNG TAM GIÁC ═══
#:
#: Câu 1: `det(J) > 0` cho MỌI tam giác HIỆN. J là ma trận Jacobi 2×2 của phép affine nguồn→đích
#: của tam giác đó. `det(J) ≤ 0` nghĩa là phép biến hình GẤP NẾP ngay tại đó — texture bị lật
#: gương. Không có dung sai nào cho câu này.
#:
#: Câu 2: tỉ lệ DIỆN TÍCH mặt hiện thuộc về những tam giác có σ₁/σ₂ > `GATE_ANISO` không được
#: vượt `GATE_AREA_FRAC`. σ₁, σ₂ là hai giá trị kỳ dị của J: σ₁ là hệ số giãn theo phương giãn
#: nhất, σ₂ theo phương nén nhất, và tỉ số của chúng KHÔNG phụ thuộc phóng đại chung — nó đúng
#: bằng phần "giãn/shear" mà chủ app gọi tên.
#:
#: ═══ "TAM GIÁC HIỆN" — ĐỊNH NGHĨA NÀY LÀ CHỖ CẢ CỔNG ĐỨNG LÊN, ĐỌC KỸ ═══
#:
#: Đo lần đầu KHÔNG lọc gì: 10°/10°/10° cho 15–126 tam giác `det(J) ≤ 0` trên mỗi ảnh. Nhìn ra
#: thì cả đám nằm ở dải quanh SILHOUETTE XA và vành lỗ mũi — đúng những tam giác đang gần vuông
#: góc với ống kính. Đó KHÔNG phải lỗi warp: một mặt cong quay đi thì phần rìa của nó QUAY LƯNG
#: lại, và một mặt quay lưng thì không được vẽ. Thêm phép LOẠI MẶT SAU (dấu diện tích có hướng
#: của tam giác ĐÍCH phải cùng dấu với đa số) là con số về **0 trên cả 46 ảnh, ở cả 15°**.
#:
#: Nên "hiện" = front-facing ở CẢ nguồn lẫn đích, VÀ diện tích ≥ `GATE_AREA_IPD2` ở cả hai đầu.
#: Bỏ điều kiện diện tích thì cổng đo phải nhiễu làm tròn của mấy lưỡi dao ở vành lỗ mũi (tam giác
#: nhỏ nhất đo được 2,44e-07 IPD² — ở IPD 173 px là 0,007 px²), chứ không đo hình.
#:
#: `GATE_ANISO = 4.0`: quá 4:1 thì một mảng texture bị bóp còn một phần tư theo một phương, không
#: phép lấy mẫu nào dựng lại được. Dưới 4:1 vẫn là thứ một cú quay đầu thật sinh ra (nửa mặt xa
#: co lại theo cosin).
#:
#: `GATE_AREA_FRAC = 0.025`: đo trên 46 ảnh ở 10°/10°/10° (và năm tổ hợp dấu khác), tệ nhất là
#: 1,71 %. 2,5 % = 1,46 lần cái tệ nhất trong 46 ảnh — cổng chỉ cắn khi gặp khuôn mặt LỆCH HẲN so
#: với cả bộ demo (lắc rất gắt, một bên bị tóc/tay che, landmark trôi). Đặt bằng đúng 1,7 % thì
#: cổng thành thứ cắn hằng ngày và thanh trượt hết đều tay; đặt 5 % thì nó không còn chặn gì.
#:
#: `GATE_AREA_IPD2 = 3e-4`: ở IPD 173 px là 9 px². Dưới cỡ đó thì một pixel làm tròn đã đổi hẳn
#: hình tam giác, và σ₁/σ₂ của nó là số đo của phép đo chứ không của mã.
GATE_ANISO = 4.0
GATE_AREA_FRAC = 0.025
GATE_AREA_IPD2 = 3.0e-4

#: Thang TỰ HẠ GÓC. Cổng không chặn cú kéo — nó HẠ góc rồi warp tiếp, vì "không warp gì cả" là
#: thứ người dùng đọc ra là thanh trượt chết.
#:
#: Bước 0,05 chứ không 0,10: mỗi nấc là một bước NHẢY trong ảnh khi người dùng kéo ngang qua chỗ
#: cổng bắt đầu cắn, và 0,05 × 10° = 0,5° ≈ 2,5 px ở khung 1400 — dưới ngưỡng đọc ra được. Sàn
#: 0,20 chứ không 0: ở 5°/5°/5° thì tỉ lệ diện tích hỏng tệ nhất trong 46 ảnh chỉ còn 0,34 %, tức
#: chia đôi góc là thừa sức qua cổng; xuống dưới 0,20 nghĩa là mặt hỏng vì lý do khác (landmark
#: trôi), và lúc đó hạ thêm cũng không chữa được gì.
GATE_STEPS = tuple(round(1.0 - 0.05 * i, 2) for i in range(17))    # 1.00 … 0.20

#: Hồ sơ lần chạy cổng gần nhất — cùng khuôn với `LAST_GUARD` bên `reshape`. Người gọi đọc để
#: ghi vào metadata: nhìn số là biết khung đó do góc nào dựng, không phải đoán.
LAST_GATE: dict = {}


# ── TOPOLOGY: BẢNG TAM GIÁC TĨNH ─────────────────────────────────────────────────────────────
_MESH_TOPO: dict | None = None


def mesh_topology() -> dict:
    """
    Bảng tam giác của lưới mặt, đã BỊT LỖ và đã nối VÀNH VÁY. Hằng theo tiến trình.

    Trả `{"tris": (976,3) int32, "oval": (36,) int32, "front": ...}` — xem cuối hàm.

    ═══ 1. LẤY TAM GIÁC: ĐỌC BƯỚC 3, KHÔNG SUY 3-CHU-TRÌNH ═══

    `FACE_LANDMARKS_TESSELATION` bị gọi là "danh sách cạnh". Không phải. Nó là danh sách cạnh ĐÃ
    SẮP THEO TAM GIÁC: 2556 phần tử = 852 bộ ba liên tiếp, mỗi bộ là một chu trình khép kín
    (a,b) (b,c) (c,a). Đọc bước 3 là ra mặt. Kiểm được 852/852 bộ ba khép kín, 0 bộ hỏng.

    ĐỪNG suy 3-chu-trình từ tập cạnh: nó cho 854, thừa đúng hai chu trình GIẢ đối xứng gương của
    nhau — (49,64,129) và (279,294,358) — ba đỉnh nối đôi một nhưng bên trong còn đỉnh khác. Và
    ĐỪNG lọc chúng bằng phép chứa-điểm trên landmark THẬT: chạy thử trên bốn ảnh demo cho
    810 / 821 / 827 / 829 tam giác, MỖI ẢNH MỘT TẬP KHÁC NHAU, đều thủng lỗ — mặt nghiêng thì nửa
    xa bẹp lại, hàng chục tam giác thành lưỡi dao và phép chứa-điểm đảo kết luận. Bảng tam giác
    phải TẤT ĐỊNH; đổi bảng giữa hai khung là ảnh nhảy khi người dùng không đụng gì.

    Ba con số TỰ NGHIỆM THU, khẳng định bằng `assert` ngay dưới:
        3 × 852 = 2556 = len(TESSELATION)         ⇒ đúng số mặt
        incidence cạnh {2: 1234, 1: 88}, 0 cạnh 3 ⇒ manifold, không mặt chồng
        cạnh CÓ HƯỚNG lặp = 0                     ⇒ cả 852 mặt CÙNG CHIỀU QUẤN
        Euler V−E+F = 468−1322+852 = −2 = 1−3     ⇒ ĐÚNG BA LỖ, không hơn

    ═══ 2. LƯỚI THỦNG BA LỖ — KHÔNG BỊT THÌ CON NGƯƠI VÀ RĂNG ĐỨNG YÊN ═══

    88 cạnh biên tách thành BỐN vòng kín, không đuôi cụt:
        36 đỉnh  viền mặt (trùng đúng tập với `OVAL_RING`)   — biên NGOÀI, phải nối váy
        16 đỉnh  khe mi mắt phải người
        16 đỉnh  khe mi mắt trái người
        20 đỉnh  khe môi trong
    Để nguyên thì pixel đích nằm trong khe mi và khe miệng KHÔNG được tam giác nào phủ → lấy ánh
    xạ đồng nhất → MÍ MẮT DỜI CÒN CON NGƯƠI ĐỨNG YÊN, MÔI DỜI CÒN RĂNG ĐỨNG YÊN. Đó đúng kiểu
    hỏng "hai hốc đen" đã ghi trong `reshape._grouped_protected_displacement`, và nó chỉ lộ ra ở
    góc lớn nên rất dễ bỏ sót.

    Bịt bằng QUẠT từ một TRỤC nằm trong lỗ: 16 + 16 + 20 = 52 tam giác.
      · hai mắt lấy trục là TÂM MỐNG MẮT THẬT (landmark 468 / 473) — điểm có sẵn, nằm đúng giữa
        lỗ, và là đúng thứ phải đi theo mí mắt như khối cứng khi đầu xoay;
      · miệng lấy TRỌNG TÂM vòng 20 đỉnh.
    Chiều sâu của ba trục lấy TRUNG BÌNH vòng bao quanh, KHÔNG lấy z của mống mắt từ MediaPipe:
    mống mắt nằm trên mặt cầu nhãn cầu, z của nó không cùng khối cứng với hộp sọ.
    Đây KHÔNG phải "z bịa" kiểu bản «mặt cầu dẹt» đã chết: bản đó bịa z cho CẢ khuôn mặt và ghim
    z = 0 ở viền nên viền bị đóng đinh; đây là nội suy tuyến tính qua một lỗ 0,06 IPD² (mắt) và
    0,0003 IPD² (miệng ngậm). Khác nhau ba bậc độ lớn.

    ═══ 3. VÀNH VÁY — 72 TAM GIÁC, VÀ VÌ SAO KHÔNG GHIM NÓ VỀ 0 ═══

    Ngay tại viền oval, biên độ đo được là 0,07–0,10 IPD (12–18 px ở khung 1400) mà hàng rào
    `reshape._head_fade_field` còn đúng bằng 1,00 — nó mới bắt đầu tắt TỪ viền
    (`HEAD_FADE_IN_IPD = 0.0`). Nên "trong tam giác thì dịch 18 px, ra ngoài lấy đồng nhất" là một
    VÁCH 18 px đặt đúng trên silhouette — chỗ tương phản cao nhất khung hình.

    Nối 36 đỉnh ảo ra ngoài theo pháp tuyến, thành 36 tứ giác = 72 tam giác. Đích của đỉnh váy
    tính bằng CHÍNH phép xoay-chiếu đó, mượn z của đỉnh viền tương ứng — KHÔNG ghim về 0. Ghim 0
    thì trường bị tắt HAI LẦN trong vành khuyên (tuyến tính của váy × smoothstep của hàng rào):
    giữa vành còn 0,5 × 0,5 = 0,25 thay vì 0,50, tức đổi luôn ĐỘ MẠNH của thanh trượt ở silhouette
    — và bản A/B sẽ so hai thứ khác nhau ở HAI chỗ thay vì một.

    ═══ 4. CHIỀU QUẤN CỦA 124 TAM GIÁC THÊM VÀO ═══

    Suy từ chính hướng của cạnh biên, không gõ tay: mỗi cạnh biên xuất hiện ĐÚNG MỘT LẦN có hướng
    (a→b) trong một tam giác mặt, nên mặt vá phải đi ngược, tức chứa cạnh b→a. Nhờ vậy cả 976 tam
    giác cùng chiều quấn và phép LOẠI MẶT SAU ở `render_inverse` đọc được bằng một phép so dấu.
    """
    global _MESH_TOPO
    if _MESH_TOPO is not None:
        return _MESH_TOPO

    from mediapipe.tasks.python.vision.face_landmarker import FaceLandmarksConnections as _C

    conn = [(int(c.start), int(c.end)) for c in _C.FACE_LANDMARKS_TESSELATION]
    assert len(conn) % 3 == 0, f"TESSELATION {len(conn)} không chia hết cho 3"
    tris = []
    for i in range(0, len(conn), 3):
        (a, b), (b2, c), (c2, a2) = conn[i], conn[i + 1], conn[i + 2]
        assert b2 == b and c2 == c and a2 == a, f"bộ ba {i // 3} không khép kín"
        tris.append((a, b, c))
    assert len(tris) == 852, f"chờ 852 tam giác, được {len(tris)}"

    # incidence + cạnh có hướng — ba phép tự nghiệm thu ở mục 1
    dirn: dict[tuple[int, int], int] = {}
    undir: dict[tuple[int, int], int] = {}
    for a, b, c in tris:
        for x, y in ((a, b), (b, c), (c, a)):
            assert (x, y) not in dirn, f"cạnh có hướng {x}→{y} lặp — chiều quấn không nhất quán"
            dirn[(x, y)] = 1
            k = (x, y) if x < y else (y, x)
            undir[k] = undir.get(k, 0) + 1
    cnt = {}
    for v in undir.values():
        cnt[v] = cnt.get(v, 0) + 1
    assert cnt == {2: 1234, 1: 88}, f"incidence lạ: {cnt}"

    # bốn vòng biên, ĐI THEO HƯỚNG của cạnh mặt
    nxt = {}
    for k, v in undir.items():
        if v != 1:
            continue
        a, b = k if k in dirn else (k[1], k[0])
        nxt[a] = b
    seen: set[int] = set()
    loops: list[list[int]] = []
    for s in nxt:
        if s in seen:
            continue
        loop, cur = [], s
        while cur not in seen:
            seen.add(cur)
            loop.append(cur)
            cur = nxt[cur]
        loops.append(loop)
    by_len = {len(x): x for x in loops}
    assert sorted(len(x) for x in loops) == [16, 16, 20, 36], \
        f"chờ bốn vòng biên 36/20/16/16, được {sorted(len(x) for x in loops)}"

    oval = by_len[36]
    lip = by_len[20]
    eyes = [x for x in loops if len(x) == 16]
    # mắt PHẢI NGƯỜI nằm bên trái ảnh ⇒ chỉ số nhỏ (33, 133, 157…); mắt trái người là 362, 263…
    eyes.sort(key=min)
    eye_r, eye_l = eyes[0], eyes[1]
    assert 33 in eye_r and 263 in eye_l, "hai vòng mi không nhận ra được"
    assert set(oval) == set(OVAL_RING), "vòng biên ngoài không trùng OVAL_RING"

    # QUẠT bịt lỗ: cạnh mặt đi a→b, nên mặt vá đi hub→b→a (mục 4)
    for hub, ring in ((HUB_EYE_R, eye_r), (HUB_EYE_L, eye_l), (HUB_LIP, lip)):
        for i in range(len(ring)):
            a, b = ring[i], ring[(i + 1) % len(ring)]
            tris.append((hub, b, a))

    # VÁY: quad a-b-sb-sa lật thành (b,a,sa) + (b,sa,sb)
    for i in range(36):
        a, b = oval[i], oval[(i + 1) % 36]
        sa, sb = SKIRT_0 + i, SKIRT_0 + (i + 1) % 36
        tris.append((b, a, sa))
        tris.append((b, sa, sb))

    t = np.array(tris, dtype=np.int32)
    assert t.shape == (976, 3), f"chờ 976 tam giác, được {t.shape}"
    assert t.max() < VERT_N and t.min() >= 0
    _MESH_TOPO = {"tris": t, "oval": np.array(oval, np.int32),
                  "eye_r": np.array(eye_r, np.int32), "eye_l": np.array(eye_l, np.int32),
                  "lip": np.array(lip, np.int32)}
    return _MESH_TOPO


_NBR: tuple[np.ndarray, np.ndarray, np.ndarray] | None = None


def _neighbours() -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """`(i, j, bậc)` của đồ thị 1322 cạnh trên 468 đỉnh — hằng, dựng một lần cho cả tiến trình."""
    global _NBR
    if _NBR is None:
        t = mesh_topology()["tris"][:852]
        e = set()
        for a, b, c in t.tolist():
            for x, y in ((a, b), (b, c), (c, a)):
                e.add((x, y) if x < y else (y, x))
        ed = np.array(sorted(e), np.int32)
        i = np.concatenate([ed[:, 0], ed[:, 1]])
        j = np.concatenate([ed[:, 1], ed[:, 0]])
        deg = np.bincount(i, minlength=MESH_N).astype(np.float64)
        deg[deg <= 0] = 1.0
        _NBR = (i, j, deg)
    return _NBR


def depth_mesh(face) -> np.ndarray:
    """
    Chiều sâu THẬT của 468 đỉnh lưới, đơn vị IPD. Dương = về phía ống kính.

    Gốc đặt ở TRỤC HAI LỖ TAI (trung bình z của 234/454), y hệt `depth_surface` — xem khối "GỐC
    CHIỀU SÂU" ở đó: lấy gốc ở trọng tâm thì tay đòn của tai dài gấp 2,6 lần tay đòn của mũi và
    lắc đầu làm HAI TAI VĂNG MẠNH HƠN CHÓP MŨI.

    ═══ HAI CÂU MÀ `depth_surface` ĐỨNG LÊN, CẢ HAI ĐỀU SAI. ĐO ĐƯỢC. ═══

    Câu 1 — *"z là đầu ra hồi quy, nhiễu TỪNG ĐỈNH vài phần trăm bề rộng mặt"*. Nhiễu độc lập từng
    đỉnh thì phần đối xứng qua gương phải bằng phần phản đối xứng, tỉ số 1,00. Tách băng tần cao
    của z rồi soi gương trên `demo_train_26` (mặt thẳng):
            lọc bỏ dưới λ0,5 N3    băng cao 47,0 mIPD   đối xứng 47,9   phản đx 3,1   tỉ số 15,4
            lọc bỏ dưới λ0,5 N8    băng cao 82,6 mIPD   đối xứng 83,9   phản đx 3,5   tỉ số 23,9
            lọc bỏ dưới λ0,5 N20   băng cao 126,3 mIPD  đối xứng 127,6  phản đx 4,9   tỉ số 25,9
    Kiểm độc lập thứ hai: rung ảnh dưới một pixel rồi dò lại sáu lần — z chỉ đổi 2,4 mIPD, trong
    khi băng tần cao lớn 47–87 mIPD. Cái gì không nhúc nhích khi ảnh nhúc nhích thì không phải
    nhiễu. Băng tần cao của `pts3.z` là HÌNH THẬT: hai cánh mũi cùng gồ, hai hốc mắt cùng lõm.
    (Giới hạn của phép này: nó chỉ chặn được nhiễu ĐỘC LẬP từng đỉnh — đúng thứ file kia khai.)

    Câu 2 — *"khoảng cách hai đồng tử TĂNG 3,8 % dưới cú quay ngang, việc phép chiếu không bao giờ
    được làm"*. Tái hiện được chính xác con số bằng z THÔ, chiếu trực giao:
            ảnh              yaw sẵn có   lắc +7°     lắc −7°     trung bình hai chiều
            demo_train_26      +1,9°      −1,403 %    −0,088 %         −0,745 %
            demo_train_36     +19,0°      −5,304 %    +3,814 %         −0,745 %
            demo_train_25     +29,0°     −18,688 %   +17,197 %         −0,745 %
    Trung bình hai chiều = −0,745 % = cos7°−1 trên MỌI ảnh — đồng nhất thức của một phép xoay
    tuyến tính thuần. "+3,8 %" là câu trả lời ĐÚNG cho việc xoay một cái đầu vốn đã lắc +19° quay
    LẠI phía chính diện: nó phải nở ra. Luật "chiếu trực giao phải làm nó giảm theo cosin" chỉ
    đúng trên mặt THẲNG, mà `demo_train_36` là ảnh lắc gắt thứ tư trong 54 ảnh demo. Bản 3D ngày
    03/08 bị xử oan, và cả nhánh đa thức mọc ra từ bản án đó.
    """
    ipd = max(float(face.ipd), 1e-6)
    z = -np.asarray(face.pts3, np.float64)[:MESH_N, 2] / ipd
    i, j, deg = _neighbours()
    for _ in range(TAUBIN_PASSES):
        z += TAUBIN_LAMBDA * (np.bincount(i, weights=z[j], minlength=MESH_N) / deg - z)
        z += TAUBIN_MU * (np.bincount(i, weights=z[j], minlength=MESH_N) / deg - z)
    return z - float(z[[EAR_R, EAR_L]].mean())


def mesh_vertices(face, skirt_ipd: float | None = None) -> tuple[np.ndarray, np.ndarray]:
    """
    `(src (507,2) px, z (507,) IPD)` — 468 đỉnh lưới + 3 trục quạt + 36 đỉnh váy.

    Thứ tự đỉnh khớp `mesh_topology()["tris"]`: 0…467 lưới, 468/469 tâm mống mắt phải/trái,
    470 trọng tâm khe môi, 471…506 vành váy theo đúng thứ tự `mesh_topology()["oval"]`.

    `skirt_ipd` mặc định `SKIRT_IPD` (0,207). Người gọi nào biết hàng rào thật thì truyền bề rộng
    ĐỦ vào đây: `1,15 × HEAD_FADE_OUT_IPD + quãng dời của viền` — hai số hạng, không phải một.
    Đường đang chạy tính nó ở `reshape._head_skirt_ipd` và đo được 0,261–0,290 IPD. Chỉ số hạng
    thứ nhất thì hở hàng rào 80/80 ca — xem `rim_reach_ipd` cho số hạng thứ hai.

    Pháp tuyến váy lấy `P − tâm_ellipsoid` rồi làm mượt ba điểm — không làm mượt thì ở hai góc
    hàm (chỗ viền đổi hướng gắt nhất) hai đỉnh váy kề nhau chĩa lệch nhau hàng chục độ và tứ giác
    váy tự cắt chính nó.
    """
    topo = mesh_topology()
    ipd = max(float(face.ipd), 1e-6)
    pts = np.asarray(face.pts, np.float64)
    z468 = depth_mesh(face)

    src = np.empty((VERT_N, 2), np.float64)
    z = np.empty(VERT_N, np.float64)
    src[:MESH_N] = pts[:MESH_N]
    z[:MESH_N] = z468

    for hub, ring, iris in ((HUB_EYE_R, topo["eye_r"], 468),
                            (HUB_EYE_L, topo["eye_l"], 473),
                            (HUB_LIP, topo["lip"], -1)):
        # Tâm mống mắt THẬT nếu dò được (`refine_landmarks`), không thì trọng tâm vòng. Trọng tâm
        # vòng mi cũng nằm trong lỗ, chỉ kém chính xác vài pixel — không đáng một lần nổ.
        src[hub] = pts[iris] if (iris >= 0 and len(pts) > iris) else pts[ring].mean(0)
        z[hub] = float(z468[ring].mean())

    oval = topo["oval"]
    centre = head_ellipsoid(face)[2]
    P = pts[oval]
    n = P - centre
    n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
    n = np.roll(n, 1, 0) + n + np.roll(n, -1, 0)
    n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
    wide = float(SKIRT_IPD if skirt_ipd is None else skirt_ipd) * ipd
    src[SKIRT_0:] = P + n * _skirt_offsets(P, n, wide)[:, None]
    z[SKIRT_0:] = z468[oval]
    return src, z


#: Trần nới của MỘT đỉnh váy khi hướng toả của nó nằm xiên so với viền — xem `_skirt_offsets`.
SKIRT_OBLIQUE_MAX = 3.0


def _ring_distance(q: np.ndarray, ring: np.ndarray) -> np.ndarray:
    """Khoảng cách Euclid từ từng điểm `q` (M,2) tới ĐA GIÁC KÍN `ring` (N,2), px."""
    a = ring[None, :, :]
    ab = (np.roll(ring, -1, 0) - ring)[None, :, :]
    aq = q[:, None, :] - a
    t = np.clip((aq * ab).sum(2) / np.maximum((ab * ab).sum(2), 1e-12), 0.0, 1.0)
    return np.linalg.norm(aq - ab * t[..., None], axis=2).min(1)


def _skirt_offsets(P: np.ndarray, n: np.ndarray, wide: float) -> np.ndarray:
    """
    Quãng đẩy của 36 đỉnh váy dọc hướng toả `n`, sao cho khoảng cách VUÔNG GÓC tới viền ≥ `wide`.

    ═══ VÌ SAO KHÔNG ĐẨY ĐỀU `wide` NHƯ TRƯỚC (đo 18/09/2026) ═══
    Hướng toả lấy từ TÂM ellipsoid chứ không phải pháp tuyến của viền. Mặt chính diện thì hai thứ
    gần trùng nhau; mặt lắc sẵn thì KHÔNG: trên `demo_train_11` (lắc −23°) dải thái dương phía xa
    có hướng toả xiên tới mức đẩy 0,306 IPD mà mép váy chỉ cách viền 0,165 IPD — THẤP HƠN hàng
    rào 0,18 mà váy sinh ra để phủ. Hàng rào thì đo khoảng cách VUÔNG GÓC (`_guard_distance`),
    nên luật «váy ≥ hàng rào» chỉ có nghĩa khi bề rộng váy cũng đo vuông góc.

    Hai lượt nhân `wide / khoảng_cách_đo_được` là đủ (lượt 2 đổi dưới 1 %); CHỈ NỚI, không bao
    giờ thu, và kẹp ở `SKIRT_OBLIQUE_MAX` lần để một viền dò hỏng không phóng đỉnh váy ra khỏi
    ảnh. Hướng toả giữ nguyên nên hai đỉnh váy kề nhau không thể bắt chéo (viền lồi ⇒ hướng toả
    phân kỳ). Chi phí: 36 × 36 phép chiếu điểm-lên-đoạn, ~0,05 ms.
    """
    off = np.full(len(P), float(wide))
    if wide <= 0.0:
        return off
    for _ in range(2):
        d = _ring_distance(P + n * off[:, None], P)
        off = np.minimum(off * np.maximum(wide / np.maximum(d, 1e-6), 1.0),
                         wide * SKIRT_OBLIQUE_MAX)
    return off


def _mesh_project(face, rot: np.ndarray, src: np.ndarray, z: np.ndarray,
                  cam: float | None = None) -> tuple[np.ndarray, np.ndarray]:
    """
    Xoay + chiếu phối cảnh, trả `(dst px, z_đích IPD)`. Phép biến hình THUẬN — nguồn → đích.

    Bốn bước y hệt `displace`, kể cả bước cuối: trả về HIỆU rồi mới cộng vào `src`. Đó là chỗ bảo
    đảm bất biến "ba thanh bằng 0 thì ảnh không đổi một pixel" — ở R = I thì hiệu bằng ĐÚNG 0 theo
    dựng, kể cả khi mô hình chiếu có sai lệch. Trả thẳng toạ độ đã chiếu thì mọi sai số của mô
    hình chiếu đổ vào ảnh ngay cả khi người dùng chưa kéo gì.

    `z_đích` là thành phần z SAU khi nhân R, CHƯA chia phối cảnh — nó chỉ dùng để so thứ tự trong
    z-buffer. Nội suy tuyến tính z trong không gian màn hình là xấp xỉ (đúng ra nội suy 1/w), và
    đây là số cho biết xấp xỉ đó vô hại: `CAM_DIST_IPD = 12` với bề dày mặt 1,9 IPD cho mẫu số
    chia phối cảnh biến thiên dưới 17 % — không đủ để đảo thứ tự hai bề mặt cách nhau bất kỳ
    khoảng nào đáng kể. Ghi ra đây để người sau khỏi "sửa cho đúng lý thuyết" một thứ không sai.
    """
    e_u, e_v, _, cu, cv, _, _ = head_ellipsoid(face)
    ipd = max(float(face.ipd), 1e-6)
    u = (src @ e_u - cu) / ipd
    v = (src @ e_v - cv) / ipd
    p0 = np.stack([u, v, z], axis=1)
    p1 = p0 @ rot.T
    d = float(CAM_DIST_IPD if cam is None else cam)
    s0 = d / np.maximum(d - p0[:, 2], 0.25 * d)
    s1 = d / np.maximum(d - p1[:, 2], 0.25 * d)
    duv = p1[:, :2] * s1[:, None] - p0[:, :2] * s0[:, None]
    dst = src + (np.outer(duv[:, 0], e_u) + np.outer(duv[:, 1], e_v)) * ipd
    return dst, p1[:, 2]


def _signed_area2(p: np.ndarray, tris: np.ndarray) -> np.ndarray:
    """Diện tích CÓ DẤU nhân 2 của từng tam giác. Dấu = chiều quấn trong hệ ảnh (y hướng xuống)."""
    a = p[tris]
    return ((a[:, 1, 0] - a[:, 0, 0]) * (a[:, 2, 1] - a[:, 0, 1])
            - (a[:, 2, 0] - a[:, 0, 0]) * (a[:, 1, 1] - a[:, 0, 1]))


def _jacobians(src: np.ndarray, dst: np.ndarray, tris: np.ndarray
               ) -> tuple[np.ndarray, np.ndarray]:
    """
    `(det J, σ₁/σ₂)` của phép affine nguồn→đích trên từng tam giác.

    J = [f₀ f₁]·[e₀ e₁]⁻¹ với e là hai cạnh nguồn, f hai cạnh đích. Giải thẳng nghịch đảo 2×2 chứ
    không gọi `np.linalg.inv` cho 976 ma trận — nhanh hơn một bậc và không ném khi tam giác suy
    biến (chỗ đó mẫu số bị thay bằng 1 và `det J` ra rác, nhưng tam giác suy biến đã bị loại bằng
    ngưỡng diện tích trước khi ai đọc tới).

    Tỉ số σ₁/σ₂ tính bằng CÔNG THỨC ĐÓNG, không gọi `np.linalg.svd`. Với ma trận 2×2:
        σ₁² + σ₂² = ‖J‖²_F        σ₁σ₂ = |det J|
        ⇒ t ≔ ‖J‖²_F / |det J| = k + 1/k   với k = σ₁/σ₂ ≥ 1
        ⇒ k = (t + √(t²−4)) / 2
    Chính xác, không lặp — so lại với `np.linalg.svd` trên chính 976 tam giác này: lệch tương đối
    lớn nhất 4,0e-14. Đo được: `pose_gate` một nấc từ 2,2 ms xuống 0,60 ms, mà cổng có tới 17 nấc
    — tức nó cắt 27 ms khỏi trường hợp xấu nhất của mỗi khung hình. `np.linalg.svd` trên 976 ma
    trận 2×2 ngốn gần hết thời gian của cả cái cổng, để trả về một con số đã có công thức đóng.
    """
    a, b = src[tris], dst[tris]
    e0, e1 = a[:, 1] - a[:, 0], a[:, 2] - a[:, 0]
    f0, f1 = b[:, 1] - b[:, 0], b[:, 2] - b[:, 0]
    det = e0[:, 0] * e1[:, 1] - e1[:, 0] * e0[:, 1]
    den = np.where(np.abs(det) > 1e-12, det, 1.0)
    i00, i01 = e1[:, 1] / den, -e1[:, 0] / den
    i10, i11 = -e0[:, 1] / den, e0[:, 0] / den
    j = np.empty((len(tris), 2, 2))
    j[:, 0, 0] = f0[:, 0] * i00 + f1[:, 0] * i10
    j[:, 0, 1] = f0[:, 0] * i01 + f1[:, 0] * i11
    j[:, 1, 0] = f0[:, 1] * i00 + f1[:, 1] * i10
    j[:, 1, 1] = f0[:, 1] * i01 + f1[:, 1] * i11
    detj = j[:, 0, 0] * j[:, 1, 1] - j[:, 0, 1] * j[:, 1, 0]
    fro = (j * j).sum((1, 2))
    t = fro / np.maximum(np.abs(detj), 1e-12)
    t = np.maximum(t, 2.0)                              # t < 2 chỉ có thể là làm tròn — kẹp về 2
    return detj, 0.5 * (t + np.sqrt(t * t - 4.0))


def _mesh_angles(pitch: float, yaw: float, roll: float) -> tuple[float, float, float]:
    """Ba góc RADIAN của đường lưới. Trần riêng — xem `MESH_MAX_PITCH_DEG`."""
    return (np.radians(float(np.clip(pitch, -100.0, 100.0)) / 100.0 * MESH_MAX_PITCH_DEG),
            np.radians(float(np.clip(yaw, -100.0, 100.0)) / 100.0 * MESH_MAX_YAW_DEG),
            np.radians(float(np.clip(roll, -100.0, 100.0)) / 100.0 * MESH_MAX_ROLL_DEG))


def rim_reach_ipd(face, pitch: float, yaw: float, roll: float,
                  cam: float | None = None) -> float:
    """
    Quãng dời LỚN NHẤT của 36 đỉnh viền dưới phép xoay THUẬN ở góc ĐẦY ĐỦ (chưa qua cổng), IPD.

    ═══ VÌ SAO CÓ HÀM NÀY — LUẬT «VÁY ≥ 1,15 × HÀNG RÀO» THIẾU MỘT SỐ HẠNG (đo 18/09/2026) ═══

    Luật ở `SKIRT_IPD` so bề rộng váy NGUỒN với hàng rào. Nhưng raster vẽ tam giác ĐÍCH: đỉnh váy
    cũng dời theo cú xoay, và ở phía cú xoay đẩy VÀO trong thì mép váy đích lùi vào đúng bằng
    quãng dời ấy. Đo mép váy đích gần oval nhất (váy 0,207): Trái/Phải ±100 còn 0,145–0,177 IPD,
    cả ba −100 còn 0,127 IPD — tức THẤP HƠN hàng rào 0,18, và trong dải hở đó `fade > 0` mà
    raster đã hết: đúng cái VÁCH mà váy sinh ra để dẹp, mọc lại. Đếm pixel «hàng rào còn mở mà
    raster không phủ» trên đường ống thật: 285 px (`demo_train_36` @1400 Trái/Phải −100) ·
    1 911 px (cả ba −100) · 3 083–4 606 px ở khổ 3000. `topology_guard` vá hết trước khi ra ảnh
    (`fold_after = 0` cả 64 cú thử) nhưng phải trả bằng nhánh `smoothed_velocity_flow` — nhánh
    DUY NHẤT để trường rỉ ra ngoài mép váy (đo 0,011–0,057 px).

    Luật đủ là: váy NGUỒN ≥ 1,15 × hàng rào + quãng dời của viền. Hàm này trả số hạng thứ hai.
    Lấy ở góc ĐẦY ĐỦ chứ không ở góc đã qua cổng: cổng chỉ HẠ góc nên đây là cận TRÊN, và váy
    rộng dư vài phần trăm IPD không đổi gì trong ảnh (hàng rào vẫn tắt ở 0,18) — còn váy thiếu
    thì thủng. Rẻ: 36 đỉnh, một phép xoay, ~0,3 ms, không đổi theo khổ ảnh.
    """
    ang = _mesh_angles(pitch, yaw, roll)
    if not any(ang):
        return 0.0
    oval = mesh_topology()["oval"]
    src = np.asarray(face.pts, np.float64)[oval]
    dst, _ = _mesh_project(face, _rot(*ang), src, depth_mesh(face)[oval], cam)
    return float(np.linalg.norm(dst - src, axis=1).max()) / max(float(face.ipd), 1e-6)


def pose_gate(face, pitch: float, yaw: float, roll: float,
              cam: float | None = None,
              skirt_ipd: float | None = None) -> tuple[float, dict]:
    """
    CỔNG AN TOÀN. Trả `(hệ_số_hạ_góc, hồ_sơ)`; 1.0 nghĩa là không phải hạ.

    Hai câu hỏi và ba ngưỡng nằm ở `GATE_ANISO` / `GATE_AREA_FRAC` / `GATE_AREA_IPD2` — đọc khối
    chú thích ở đó, nó nói vì sao từng con số.

    Cổng HẠ GÓC rồi warp tiếp chứ không từ chối warp: một thanh trượt không làm gì cả là thứ người
    dùng đọc ra là hỏng, còn một cú xoay nhẹ hơn yêu cầu thì họ chỉ thấy "hơi nhẹ". Thang hạ là
    `GATE_STEPS`, bước 0,05.

    RẺ: mỗi nấc chỉ là một phép xoay 507 đỉnh + 976 Jacobi vector hoá — đo được 0,60 ms cho cả
    hàm khi qua ngay nấc đầu, và nó KHÔNG đổi theo khổ ảnh. Cổng chạy TRƯỚC rasterize, nên nấc bị
    loại không tốn một pixel nào; trường hợp xấu nhất 17 nấc là 10 ms, so với 230 ms rasterize ở
    khổ xuất.

    ĐO TRÊN 46 ẢNH DEMO × 6 tổ hợp thanh trượt: ở trần 10°/10°/10° cổng trả ×1,00 cho **cả 46/46
    ảnh**, tệ nhất còn cách ngưỡng 32 % (1,71 % so với trần 2,5 %). Tức nó là LƯỚI AN TOÀN chứ
    không phải cái phanh dùng hằng ngày — đúng thứ nó phải là. Nếu nó cắn trên ảnh thật thì ảnh
    đó lệch hẳn khỏi bộ demo, và `LAST_GATE["bad_area"]` nói ngay lệch bao nhiêu.
    """
    topo = mesh_topology()
    tris = topo["tris"]
    src, z = mesh_vertices(face, skirt_ipd)
    ipd = max(float(face.ipd), 1e-6)
    amin = 2.0 * GATE_AREA_IPD2 * ipd * ipd            # ngưỡng trên diện tích ×2, đơn vị px²

    a0 = _signed_area2(src, tris)
    front = 1.0 if a0.sum() >= 0 else -1.0             # chiều quấn "mặt trước" của ẢNH NÀY
    ang = np.array(_mesh_angles(pitch, yaw, roll))
    rep = {"scale": 1.0, "steps": 0, "flip": 0, "bad_area": 0.0, "aniso_p99": 0.0,
           "front": front, "visible": 0}
    if not np.any(ang):
        return 1.0, rep

    big0 = a0 * front > amin
    for n, s in enumerate(GATE_STEPS):
        dst, _ = _mesh_project(face, _rot(*(ang * s)), src, z, cam)
        a1 = _signed_area2(dst, tris)
        vis = big0 & (a1 * front > amin)
        detj, aniso = _jacobians(src, dst, tris)
        flip = int((detj[vis] <= 0.0).sum())
        k = aniso[vis]
        w = np.abs(a0[vis])
        frac = float(w[k > GATE_ANISO].sum() / max(w.sum(), 1e-12))
        rep.update(scale=float(s), steps=n, flip=flip, bad_area=frac,
                   aniso_p99=float(np.percentile(k, 99)) if k.size else 0.0,
                   visible=int(vis.sum()))
        if flip == 0 and frac <= GATE_AREA_FRAC:
            return float(s), rep
    return float(GATE_STEPS[-1]), rep


def _raster_inverse(src: np.ndarray, dst: np.ndarray, zd: np.ndarray, tris: np.ndarray,
                    front: float, box: tuple[int, int, int, int]
                    ) -> tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray]:
    """
    Rasterize tam giác ĐÍCH, trả `(map_x, map_y, mask, zbuf)` cỡ hộp — toạ độ TUYỆT ĐỐI cho
    `cv2.remap`. `zbuf` KHÔNG đi ra ngoài `render_inverse`; nó chỉ để bất biến (g2) tách được
    "đỉnh này bị chính khuôn mặt che" khỏi "ánh xạ sai" — hai chuyện khác hẳn nhau.

    ═══ LOẠI MẶT SAU, RỒI MỚI Z-BUFFER ═══

    Tam giác đích có dấu diện tích NGƯỢC chiều quấn chung là tam giác đã QUAY LƯNG lại ống kính —
    không vẽ. Không loại thì ở 10°/10°/10° có 15–126 tam giác `det(J) ≤ 0` mỗi ảnh, cả đám nằm ở
    dải quanh silhouette xa và vành lỗ mũi, và chúng vẽ texture LỘN GƯƠNG lên má xa. Loại rồi thì
    con số về 0 trên cả 46 ảnh demo, ở cả 15°.

    Z-buffer vẫn cần cho phần CÒN LẠI: hai tam giác cùng quay mặt về ống kính vẫn chồng nhau được
    ở chỗ lưới gập gần silhouette. Không có z-buffer thì tam giác nào vẽ SAU thắng — tức kết quả
    phụ thuộc thứ tự trong bảng, mà bảng thì tĩnh nên nó sẽ luôn sai ở CÙNG MỘT CHỖ.

    Ngoài vùng phủ: `map` = ĐỒNG NHẤT (chính toạ độ pixel đó) và `mask` = False. Đồng nhất chứ
    không phải 0 — người gọi có thể dùng thẳng mảng này cho `cv2.remap` mà không phải vá gì.
    """
    x0, y0, x1, y1 = box
    h, w = y1 - y0, x1 - x0
    xs = np.arange(x0, x1, dtype=np.float32)
    ys = np.arange(y0, y1, dtype=np.float32)
    mx = np.broadcast_to(xs[None, :], (h, w)).copy()
    my = np.broadcast_to(ys[:, None], (h, w)).copy()
    mask = np.zeros((h, w), bool)
    zbuf = np.full((h, w), -np.inf, np.float32)

    d = dst[tris]                                       # (T,3,2)
    s = src[tris]
    zz = zd[tris]
    a2 = ((d[:, 1, 0] - d[:, 0, 0]) * (d[:, 2, 1] - d[:, 0, 1])
          - (d[:, 2, 0] - d[:, 0, 0]) * (d[:, 1, 1] - d[:, 0, 1])) * front
    lo = np.floor(d.min(1)).astype(np.int64)
    hi = np.ceil(d.max(1)).astype(np.int64) + 1
    lo[:, 0] = np.clip(lo[:, 0], x0, x1)
    lo[:, 1] = np.clip(lo[:, 1], y0, y1)
    hi[:, 0] = np.clip(hi[:, 0], x0, x1)
    hi[:, 1] = np.clip(hi[:, 1], y0, y1)

    for t in range(len(tris)):
        # Ngưỡng 1e-9 px² chứ không 0: tam giác đích diện tích 0 thì λ chia cho 0. Đây KHÔNG phải
        # ngưỡng của cổng an toàn (`GATE_AREA_IPD2`) — cái kia hỏi "có đáng đo không", cái này hỏi
        # "có chia được không". Trộn hai câu đó lại là bỏ vẽ mất một dải mesh thật ở vành lỗ mũi.
        if a2[t] <= 1e-9:
            continue                                    # quay lưng, hoặc suy biến
        bx0, by0 = lo[t]
        bx1, by1 = hi[t]
        if bx1 <= bx0 or by1 <= by0:
            continue
        px = np.arange(bx0, bx1, dtype=np.float64)[None, :]
        py = np.arange(by0, by1, dtype=np.float64)[:, None]
        d0, d1, d2 = d[t, 0], d[t, 1], d[t, 2]
        # Hàm cạnh, cùng quy ước dấu với `a2` (đã nhân `front`).
        w0 = ((d2[0] - d1[0]) * (py - d1[1]) - (d2[1] - d1[1]) * (px - d1[0])) * front
        w1 = ((d0[0] - d2[0]) * (py - d2[1]) - (d0[1] - d2[1]) * (px - d2[0])) * front
        w2 = ((d1[0] - d0[0]) * (py - d0[1]) - (d1[1] - d0[1]) * (px - d0[0])) * front
        inside = (w0 >= 0.0) & (w1 >= 0.0) & (w2 >= 0.0)
        if not inside.any():
            continue
        inv = 1.0 / a2[t]
        l0, l1, l2 = w0 * inv, w1 * inv, w2 * inv
        zq = (l0 * zz[t, 0] + l1 * zz[t, 1] + l2 * zz[t, 2]).astype(np.float32)
        sl = (slice(by0 - y0, by1 - y0), slice(bx0 - x0, bx1 - x0))
        take = inside & (zq > zbuf[sl])
        if not take.any():
            continue
        sx = l0 * s[t, 0, 0] + l1 * s[t, 1, 0] + l2 * s[t, 2, 0]
        sy = l0 * s[t, 0, 1] + l1 * s[t, 1, 1] + l2 * s[t, 2, 1]
        np.copyto(mx[sl], sx.astype(np.float32), where=take)
        np.copyto(my[sl], sy.astype(np.float32), where=take)
        np.copyto(zbuf[sl], zq, where=take)
        mask[sl] |= take
    return mx, my, mask, zbuf


def _render_full(face, pitch: float, yaw: float, roll: float,
                 shape: tuple[int, int], box: tuple[int, int, int, int] | None = None,
                 cam: float | None = None, skirt_ipd: float | None = None):
    """
    Ruột của `render_inverse`. Trả `(map_x, map_y, mask, zbuf, src, dst, z_dst, box)` — bốn thứ
    cuối chỉ bất biến (g2) dùng, để nó tách được "đỉnh bị chính khuôn mặt che" khỏi "ánh xạ
    sai". `None` khi ba thanh bằng 0 hoặc hộp rỗng.
    """
    ang = _mesh_angles(pitch, yaw, roll)
    if not any(ang):
        LAST_GATE.clear()
        return None

    scale, rep = pose_gate(face, pitch, yaw, roll, cam, skirt_ipd)
    topo = mesh_topology()
    tris = topo["tris"]
    src, z = mesh_vertices(face, skirt_ipd)
    dst, zd = _mesh_project(face, _rot(*(np.array(ang) * scale)), src, z, cam)

    h, w = int(shape[0]), int(shape[1])
    if box is None:
        bx = (0, 0, w, h)
    else:
        bx = (max(int(box[0]), 0), max(int(box[1]), 0), min(int(box[2]), w), min(int(box[3]), h))
    if bx[2] <= bx[0] or bx[3] <= bx[1]:
        return None

    a0 = _signed_area2(src, tris)
    front = 1.0 if a0.sum() >= 0 else -1.0
    mx, my, mask, zbuf = _raster_inverse(src, dst, zd, tris, front, bx)
    LAST_GATE.clear()
    LAST_GATE.update(rep, box=bx, covered=int(mask.sum()))
    return mx, my, mask, zbuf, src, dst, zd, bx


def render_inverse(face, pitch: float, yaw: float, roll: float,
                   shape: tuple[int, int], box: tuple[int, int, int, int] | None = None,
                   cam: float | None = None, skirt_ipd: float | None = None):
    """
    ÁNH XẠ NGƯỢC của cú xoay đầu: `(map_x, map_y, mask)`, hoặc `None` khi ba thanh bằng 0.

    `shape = (h, w)` là khổ ẢNH. `box = (x0, y0, x1, y1)` cắt vùng tính; `None` = cả khung.
    `map_x/map_y` là toạ độ TUYỆT ĐỐI trong ảnh NGUỒN, đúng thứ `cv2.remap` hỏi. Ngoài `mask` là
    ánh xạ ĐỒNG NHẤT, nên mảng dùng thẳng được không phải vá.

    Hồ sơ cú chạy nằm ở `LAST_GATE`: hệ số cổng đã hạ, số tam giác lật, tỉ lệ diện tích hỏng, hộp,
    số pixel được phủ. Người gọi nên đổ nó vào metadata — nhìn số là biết khung đó dựng bằng góc
    nào, không phải đoán từ tên file.

    ═══ GIÁ TIỀN — ĐO THẬT TRÊN `demo_train_36`, M1 Pro, venv của kho ═══

        khổ ảnh              hộp        có hộp    cả khung
        934×1400   1,3 MP   0,36 MP     36,8 ms    44,0 ms
        1868×2800  5,2 MP   1,43 MP     56,7 ms    70,0 ms
        3735×5600 20,9 MP   5,71 MP    132,4 ms   188,9 ms
        5464×8192 44,8 MP  12,23 MP    230,2 ms   404,1 ms
    Cổng an toàn 0,60 ms và dựng 507 đỉnh 0,25 ms — cả hai KHÔNG đổi theo khổ ảnh.

    Hộp ăn đúng 27 % khung ở mọi khổ (nó là oval + 0,207 IPD, tỉ lệ với mặt chứ không với ảnh),
    nhưng nó tiết kiệm nhiều hơn 27 %: ở 45 MP là 174 ms, vì phần bỏ đi toàn là tô mảng đồng nhất
    chứ không phải rasterize. Ba mảng khổ đầy đủ ở 45 MP còn là 540 MB. Người gọi ĐÃ có hộp đó
    (`reshape` cắt theo hàng rào `_head_fade_field`) — truyền vào, đừng để mặc định.

    Chi phí BỊ CHẶN DƯỚI bởi vòng lặp Python trên 976 tam giác (~22 ms ở BẤT KỲ khổ nào). Nên
    KHÔNG rasterize ở khổ thấp rồi nội suy lên: đo sai số tái tạo tại chính landmark (khung
    934×1400, IPD 173) cho thấy p95 ĐỨNG YÊN ở 1,24–1,31 px cho MỌI lưới thô (192² · 384² · 768²)
    và chỉ sụp xuống 0,120 px ở khổ native. Không phải "thô hơn thì tệ dần" — trường biến dạng
    của phép xoay LIÊN TỤC BẬC 0 chứ không bậc 1 ở cạnh tam giác, mà nhân bicubic đọc 4×4 ô ngang
    qua cạnh thì làm trơn mất đúng cái gãy mà mắt / mũi / miệng cần. Hạ khổ ở preview chỉ tiết
    kiệm chừng 15 ms mà đổi p95 từ 0,12 px lên 1,29 px — bán đúng thứ vừa mua.
    """
    out = _render_full(face, pitch, yaw, roll, shape, box, cam, skirt_ipd)
    return None if out is None else (out[0], out[1], out[2])
