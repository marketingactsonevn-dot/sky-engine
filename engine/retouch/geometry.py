"""
Hình học: xoay nấc 90°, lật gương, sửa phối cảnh, xoay tự do, rồi cắt.

=================================================================================================
VÌ SAO BƯỚC NÀY CHẠY CUỐI CÙNG — ĐÂY LÀ RÀNG BUỘC THUẬT TOÁN, KHÔNG PHẢI SỞ THÍCH
=================================================================================================
`pipeline.apply()` cắt từng mảnh quanh mặt bằng toạ độ trong `faces`, và `Session` dựng sẵn
`MaskCache` trên ảnh CHƯA xoay (xem `pipeline.Session.__init__`). Xoay trước khi retouch thì:

    · mọi toạ độ trong `faces` lệch đi đúng góc xoay → mảnh cắt rơi vào phông nền;
    · `MaskCache` phải dựng lại — 435ms ở 1600px, ở MỖI nấc của thanh Angle. Session sinh ra
      chính là để không phải trả khoản đó.

Chạy cuối thì cache còn nguyên giá trị. Chi phí đo được: 10-306ms ở 44.8 MP tuỳ thao tác (cắt
thuần 10-52ms, có xoay tự do 60-306ms, có sửa phối cảnh 61-157ms — bảng đầy đủ ở mục NỘI SUY),
so với 51197ms cho một lần export đủ preset — tức
0.02-0.6%. Ở proxy 1600px thì bằng 0 trong sai số đo: render một preset nữ đầy đủ mất 492.9ms
khi không có hình học và 491.1ms khi bật cả cắt, xoay, eye_alignment và subject_locate.

=================================================================================================
THỨ TỰ TRONG CHÍNH BƯỚC NÀY
=================================================================================================
    1  quarter_turns   cv2.rotate — hoán vị chỉ số, KHÔNG nội suy, lossless bit-exact
    2  flip_h / flip_v cv2.flip   — cũng chỉ hoán vị chỉ số
    3  perspective_v/h xạ ảnh (homography) + cắt vào trong (xem hai mục riêng bên dưới)
    4  angle           xoay tự do quanh tâm, warpAffine + cắt vào trong (xem dưới)
    5  rect            hộp cắt, toạ độ 0..1 của khung SAU bước 4

Thứ tự này là thứ tự người dùng nghĩ, và `params.CropParams` đã chốt nửa sau của nó: "rect
trong 0..1 của ảnh SAU khi đã xoay và lật". Đảo 1 và 2 cho ra ảnh KHÁC (xoay-rồi-lật ≠
lật-rồi-xoay), nên nó phải được ghi ra chứ không để mỗi người đoán một kiểu.

Quy ước dấu của `angle`: DƯƠNG = ngược chiều kim đồng hồ, khớp thẳng với
`cv2.getRotationMatrix2D` để không có chỗ nào phải đổi dấu.

`CropParams.aspect` CỐ Ý không được đọc ở đây. Nó là ràng buộc của UI trong lúc kéo bốn góc
hộp cắt — khi `rect` tới được engine thì nó đã thoả tỉ lệ đó rồi. Ép lại lần nữa ở đây là áp
cùng một ràng buộc hai lần trên hai khổ ảnh khác nhau, và làm tròn ở hai bên sẽ đẩy preview và
export ra hai tỉ lệ lệch nhau vài pixel. Một ràng buộc, một nơi thi hành.

=================================================================================================
GÓC LÒI RA KHI XOAY TỰ DO: CẮT VÀO TRONG, KHÔNG VIỀN
=================================================================================================
Xoay một khung chữ nhật thì bốn góc lòi ra ngoài khung cũ. Hai lối xử lý:

    viền (đen / replicate / reflect)   giữ nguyên khổ ảnh, nhưng NHÉT PIXEL BỊA vào file xuất
    cắt vào trong                      mất một phần rìa, nhưng mọi pixel ra đều từ cảm biến

Chọn CẮT VÀO TRONG. Đây là ảnh chân dung đi in và đi giao cho khách; một dải đen hay một vệt
replicate ở mép là lỗi phải sửa tay, còn mất 15% rìa là thứ người dùng đã ngầm chấp nhận khi
kéo thanh Angle. Lightroom mặc định cũng vậy ("Constrain to Image").

Hộp cắt vào trong GIỮ NGUYÊN TỈ LỆ KHUNG GỐC. Lấy hộp diện tích lớn nhất (không ràng buộc tỉ
lệ) thì được thêm ~8% diện tích nhưng khổ ảnh đổi theo góc xoay — kéo thanh Angle mà tỉ lệ
khung nhảy là thứ không ai muốn.

Hệ số thu nhỏ k chỉ phụ thuộc TỈ LỆ khung và góc, không phụ thuộc số pixel — đó là điều kiện
để preview 1600px và export 5464px cắt đúng cùng một vùng ảnh (bất biến #2).

=================================================================================================
NỘI SUY: INTER_CUBIC
=================================================================================================
Đo `warpAffine` 7° trên đúng ảnh 5464×8192, ba lần chạy: INTER_CUBIC 150 / 195 / 219ms,
INTER_LANCZOS4 541 / 687 / 723ms — Lanczos đắt gấp 3.3-3.6 lần, ổn định qua cả ba lần.

Xoay là phép lấy mẫu GẦN-ĐỒNG-NHẤT (tỉ lệ 1:1, chỉ lệch pha), không phải thu nhỏ — đây đúng là
trường hợp mà cửa sổ 8×8 của Lanczos gần như không hơn được cửa sổ 4×4 của cubic. Trên lô 500
ảnh, khoản chênh 390-500ms/ảnh là 3.3-4.2 phút chờ thuần tuý. Cubic.

`warpPerspective` dùng CÙNG lựa chọn đó, nhưng phải ĐO LẠI RIÊNG chứ không suy từ số của xoay:
phép chiếu có một phép chia cho MỖI pixel mà `warpAffine` không có. Đo trên đúng ảnh 5464×8192
float32 BGR, perspective_v=60 (k=0.8742, khung ra 4777×7162), ba lần chạy:

    INTER_CUBIC     0.078 / 0.055 / 0.054 s
    INTER_LANCZOS4  0.432 / 0.439 / 0.438 s        — đắt gấp 5.6-8.0 lần

Tỉ lệ này CÒN TỆ HƠN của xoay (3.3-3.6 lần), nên kết luận càng chắc, không cần lập luận mới.
Bản chất cũng y hệt: keystone ở đầu thanh chỉ giãn/nén tối đa 1.30 lần, vẫn là lấy mẫu
gần-đồng-nhất chứ không phải thu nhỏ mạnh — đúng vùng mà cửa sổ 8×8 của Lanczos không mua được
gì. Cubic.

Một chuyện đo được ngược với trực giác, ghi lại để người sau khỏi tối ưu nhầm: phép chia mỗi
pixel KHÔNG làm `warpPerspective` đắt hơn `warpAffine`. Cùng một tiến trình, cùng tấm ảnh
5464×8192, `geometry.apply()` đủ bước:

    chỉ cắt                    43 / 23 / 14 ms      (khớp khoảng 10-52ms ghi ở trên)
    phối cảnh v=60             77 / 87 / 61 ms
    xoay tự do 7° (đối chứng) 132 / 145 / 143 ms
    phối cảnh v=60 + xoay 7°  156 / 156 / 157 ms

Tức bật thêm sửa phối cảnh lên một ảnh vốn đã xoay tốn thêm ~13ms, không phải cộng thêm một
lần warp đầy đủ — vì bước phối cảnh chạy TRƯỚC và đã thu khung lại còn 87% cạnh, nên bước xoay
sau đó warp ít pixel hơn hẳn. Đây là món quà kèm theo của thứ tự đã chọn, không phải lý do
chọn nó.

=================================================================================================
SỬA PHỐI CẢNH: VÌ SAO NÓ ĐỨNG TRƯỚC XOAY TỰ DO, KHÔNG PHẢI SAU
=================================================================================================
`perspective_v` / `perspective_h` là phép XẠ ẢNH (homography 3×3), không phải affine như ba
bước còn lại: chúng dời cả điểm tụ, nên hai đường song song trong ảnh vào có thể cắt nhau trong
ảnh ra. Đó đúng là thứ cần để chữa "chụp ngước làm người choãi chân" — không góc xoay nào chữa
được, vì đó không phải xoay.

Nó chạy TRƯỚC xoay tự do vì `perspective_v` được định nghĩa là keystone THEO TRỤC DỌC CỦA
KHUNG. Sau khi xoay tự do 7°, trục dọc của khung không còn trùng trục dọc của máy ảnh, nên cùng
một giá trị núm sẽ kéo lệch 7° so với phương hội tụ thật: sửa không hết mà còn thêm một lượng
méo xiên, và lượng méo ấy ĐỔI THEO thanh Angle. Người dùng chỉnh phối cảnh xong rồi nắn ngang
chân trời sẽ thấy phối cảnh tự hỏng lại — hai núm ràng buộc chéo nhau là thứ không debug được
bằng mắt. Đặt phối cảnh trước thì chúng độc lập.

`quarter_turns` và lật KHÔNG gây chuyện đó dù cũng đổi trục: chúng là bội số của 90° nên trục
khung vẫn trùng trục pixel, và người dùng kéo núm phối cảnh trên đúng cái khung họ đang NHÌN.
Cùng lập luận với `_roll_correction` cố ý bỏ qua `quarter_turns`.

Chi phí cắt thì HAI THỨ TỰ BẰNG NHAU — đừng lấy đó làm lý do như bản nháp đầu đã làm. Cả hai
bước đều cắt vào hộp nội tiếp GIỮ NGUYÊN TỈ LỆ khung, mà cả hai hệ số k chỉ phụ thuộc tỉ lệ
khung (không phụ thuộc khổ), nên tổng vẫn đúng bằng k_phối_cảnh × k_xoay dù xếp kiểu nào.

=================================================================================================
HÌNH DẠNG CỦA KEYSTONE, VÀ VÌ SAO MỖI NÚM CHỈ CẦN MỘT CON SỐ
=================================================================================================
Bốn góc khung → bốn góc đã kéo, rồi `cv2.getPerspectiveTransform`. Cách kéo:

    perspective_v > 0   mép TRÊN rộng ra r lần, mép DƯỚI hẹp lại đúng 1/r lần
    perspective_h > 0   mép TRÁI cao lên r lần, mép PHẢI thấp xuống đúng 1/r lần

Dấu DƯƠNG = sửa cảnh chụp từ phía DƯỚI (mép dưới gần ống kính hơn nên phình ra → phải bóp lại),
và tương tự chụp từ phía PHẢI. Mẹo nhớ: núm dương làm to cái mép Ở XA.

Cặp (r, 1/r) chứ KHÔNG phải (1+a, 1−a). Hai lý do đo được:
  · tích hai hệ số bằng 1 → phép biến đổi trung tính về diện tích ở tâm khung, ảnh không tự
    to/nhỏ đi khi kéo núm;
  · ±cùng một giá trị núm cho hai phép NGHỊCH ĐẢO nhau. Kéo +40 rồi −40 đưa hình về đúng chỗ
    cũ. Cặp cộng-trừ không làm được: 1.4 × 0.6 = 0.84, tức lệch 16%.

    r = 1.30 ^ (núm / 100)

1.30 ở đầu thanh đã là một góc chúc/ngước rất lớn: quy về mô hình chiếu với tiêu cự bằng đường
chéo khung thì r=1.30 ứng với nghiêng ~38°. Cái giá là hộp nội tiếp còn k = 0.8176, mất 18%
cạnh — ngang một cú xoay tự do 9°. Thử 1.50: k tụt còn 0.7647 (mất 24%), và trên ảnh chân dung
đứng thì phần mất đó ăn thẳng vào đỉnh đầu. Giữ 1.30.

Mỗi núm chỉ cần MỘT con số vì phần còn lại của homography tự sinh ra, không có chỗ để chọn:
KHÔNG tồn tại homography nào vừa giãn bề rộng theo y vừa giữ nguyên y. (Ép y' = y vào dạng tổng
quát y' = (dx + ey + f)/(gx + iy + 1) thì bắt buộc g = i = 0, tức nó thoái hoá thành affine.)
Nên độ nén dọc — phần ảnh "ở xa" bị dồn lại — đi kèm miễn phí VÀ đúng vật lý: với r > 1 thì
đường giữa khung tụt xuống y' = h·r²/(1+r²), tức 0.590·h ở r=1.2.

=================================================================================================
HỘP NỘI TIẾP CỦA MỘT TỨ GIÁC BẤT KỲ
=================================================================================================
`_inscribed_scale` (dùng cho xoay) có công thức đóng vì khung đã xoay vẫn là hình chữ nhật. Tứ
giác keystone thì không, và khi bật CẢ HAI núm nó thậm chí không còn là hình thang. Thay vì đi
tìm công thức đóng cho từng trường hợp, `_inscribed_quad_scale` dùng đúng một quan sát: hộp chữ
nhật đồng tâm nằm gọn trong một tứ giác LỒI khi và chỉ khi bốn đỉnh hộp thoả cả bốn nửa mặt
phẳng cạnh, và với pháp tuyến n của một cạnh thì đỉnh "xa nhất" của hộp cho đúng
k·(|nx|·w/2 + |ny|·h/2). Vậy k = min trên bốn cạnh của d/(|nx|·w/2 + |ny|·h/2). Chính xác, không
lặp, và nó là CÙNG MỘT hàm cho mọi tổ hợp hai núm.

Kiểm chéo bằng tay: thả hình thang của keystone dọc thuần vào công thức này ra đúng
k = (ρ²+1)/(ρ²+2ρ−1) với ρ = max(r, 1/r) — con số 0.8176 ở trên chính là ρ = 1.30 của nó.

k bị chặn trên bằng 1: khi tứ giác trùm ra ngoài khung cũ thì vẫn KHÔNG phóng ảnh to lên. Phóng
to là bịa pixel, và nó còn làm khổ file xuất phình theo núm phối cảnh — người dùng kéo một
thanh "sửa phối cảnh" mà file xuất to lên là chuyện không giải thích được.

=================================================================================================
`eye_alignment` / `subject_locate` VÀ MỘT CÁI BẪY ĐO ĐƯỢC
=================================================================================================
Hai tính năng này đọc khuôn mặt, và khuôn mặt do MediaPipe đo — mà MediaPipe cho KẾT QUẢ KHÁC
NHAU Ở CÁC ĐỘ PHÂN GIẢI KHÁC NHAU. Đo trên 4 ảnh demo, chênh lệch `roll` giữa bản 45 MP và
proxy 1600px:

    BCPP_03062026   -9.829°  vs  -10.550°     lệch 0.721°
    BCPP_09072026   +2.572°  vs   +2.290°     lệch 0.281°
    BCPP_16062026  -10.267°  vs  -10.283°     lệch 0.016°
    BCPP_24062026   -2.627°  vs   -2.998°     lệch 0.371°

Với các bước khác, 0.7° chỉ làm mask lệch vài pixel. Với bước XOAY CẢ KHUNG thì nó dịch pixel
ở mép đi 0.0126 × 4096 ≈ 51px — preview và export ra hai ảnh khác hẳn nhau, đo được delta
10.378/255. Đó đúng là lỗi mà bất biến #2 cấm.

Cách chữa: KHÔNG dùng `faces` do pipeline truyền vào (mỗi đường đo ở một khổ khác nhau), mà đo
lại một lần trên bản thu về ĐÚNG 1024px cạnh dài — giống nhau cho cả hai đường. Cùng phép đo
trên cùng 4 ảnh, ở 1024px:

    lệch 0.028°  ·  0.055°  ·  0.059°  ·  0.067°      — giảm hơn 10 lần

0.067° còn lại dịch mép ~4.8px ở 45 MP, tức dưới 1px khi quy về preview. Chấp nhận được.

Kết quả đo lại sau khi chữa, trên ảnh BCPP_03062026 (preview 1067×1600 so với export 5464×8192
thu về cùng khổ): delta của `eye_alignment` từ 10.378/255 xuống 1.693/255 — bằng đúng nền của
phép so sánh (1.338/255, tức chi phí lấy mẫu hai lần khi cắt CHÍNH XÁC cùng một vùng).

Cái giá là một lần dò mặt: 22ms. Theo bất biến #3 nó vẫn phải chạy MỘT LẦN cho mỗi ảnh chứ
không phải mỗi nấc slider — một khung preview cũng chỉ mất 19-22ms, nên đo lại mỗi lần là nhân
đôi thời gian phản hồi. `Session.anchor` giữ nó lại. `apply()` vẫn tự đo được nếu không ai
truyền: thà chậm còn hơn hai đường đi lặng lẽ dùng hai con số khác nhau.
"""

from __future__ import annotations

from dataclasses import dataclass

import cv2
import numpy as np

from .params import CropParams

#: Xoay ít hơn ngần này thì coi như không xoay. 0.01° trên cạnh 8192px dịch mép 0.7px — dưới
#: ngưỡng đó thì một lần resample bicubic làm mất nét nhiều hơn là góc nghiêng còn lại.
_ANGLE_EPS = 1e-3

#: Núm phối cảnh nhỏ hơn ngần này thì coi như tắt. Núm đo trong -100..100, và độ dời góc khung
#: là W·(r−1) ≈ W·(núm/100)·ln(1.30) = W·núm·2.624e-3. Ở cạnh 8192px (W = 4096) thì núm = 1e-3
#: dời góc đi 0.0107px — dưới ngưỡng đó một lần lấy mẫu bicubic phá nét nhiều hơn hẳn phần
#: phối cảnh còn sót. Cùng lập luận, cùng bậc độ lớn với `_ANGLE_EPS`.
_PERSP_EPS = 1e-3

#: Tỉ số giãn của mép ở ĐẦU THANH (núm = ±100). Xem mục "HÌNH DẠNG CỦA KEYSTONE": đổi con số
#: này là đổi cả chi phí cắt (k = 0.8176 ở 1.30, k = 0.7647 ở 1.50) — đo lại rồi hãy sửa.
_PERSP_MAX_R = 1.30

_IDENTITY_RECT = (0.0, 0.0, 1.0, 1.0)

#: Khổ chuẩn để đo khuôn mặt cho hai tính năng bám mặt. Xem phần bẫy ở đầu file: con số này là
#: thứ duy nhất giữ cho preview và export xoay cùng một góc. Không đổi nó một cách tuỳ tiện —
#: đo lại bảng lệch ở trên trước đã. 512px cho lệch tới 0.32°, tệ hơn hẳn; 1600px là 0.72°.
_ANCHOR_PX = 1024


# =================================================================================================
# Kiểm tra rỗng
# =================================================================================================


def is_identity(p: CropParams) -> bool:
    """
    True nếu không thao tác hình học nào được bật — pipeline trả thẳng mảng vào.

    Bất biến #1 của engine (preset rỗng đổi ĐÚNG 0 pixel) sống hoặc chết ở đây: `CropParams()`
    mặc định là rect [0,0,1,1] + góc 0, và nếu vẫn cho nó đi qua `warpAffine` thì một lần
    resample bicubic đã đủ đổi vài chục nghìn pixel dù về mặt hình học không có gì xảy ra.

    HAI NÚM PHỐI CẢNH PHẢI CÓ MẶT TRONG DANH SÁCH NÀY. Quên chúng thì preset rỗng đi thẳng qua
    `warpPerspective` với ma trận đơn vị — về hình học không có gì xảy ra, nhưng đó vẫn là một
    lần lấy mẫu bicubic đầy đủ, và bất biến "preset mặc định ⇒ max|Δ| = 0" vỡ ngay ở ảnh đầu
    tiên. Đây là kiểu lỗi không ai nhìn thấy trên màn hình, chỉ phép kiểm mới thấy.
    """
    rect = tuple(float(v) for v in (list(p.rect) + [0.0, 0.0, 1.0, 1.0])[:4])
    return (
        rect == _IDENTITY_RECT
        and abs(float(p.angle)) < _ANGLE_EPS
        and abs(float(p.perspective_v)) < _PERSP_EPS
        and abs(float(p.perspective_h)) < _PERSP_EPS
        and int(p.quarter_turns) % 4 == 0
        and not p.flip_h
        and not p.flip_v
        and not p.eye_alignment
        and not p.subject_locate
    )


# =================================================================================================
# Các phép nguyên tử
# =================================================================================================


def _mat(a: float, b: float, c: float, d: float, e: float, f: float) -> np.ndarray:
    """Ma trận affine 3×3 thuần nội bộ, để GHÉP các bước lại thành một phép ánh xạ điểm."""
    return np.array([[a, b, c], [d, e, f], [0.0, 0.0, 1.0]], np.float64)


def _quarter(img: np.ndarray, q: int) -> tuple[np.ndarray, np.ndarray]:
    """
    Xoay 90° từng nấc theo CHIỀU KIM ĐỒNG HỒ. Trả về (ảnh, ma trận ánh xạ điểm).

    `cv2.rotate` chỉ hoán vị chỉ số — không có phép nội suy nào, nên ảnh ra bit-exact với ảnh
    vào. Đó là lý do quarter_turns là một trường RIÊNG chứ không phải `angle = 90`: đi qua
    `warpAffine` thì cùng một góc 90° đó lại mất nét vì bị resample vô cớ.

    Ánh xạ chỉ số (đo bằng numpy, không suy đoán): với ảnh cao h, ROTATE_90_CLOCKWISE cho
    dst[i][j] = src[h-1-j][i], tức điểm (x, y) → (h-1-y, x).
    """
    m = np.eye(3)
    for _ in range(q % 4):
        h = img.shape[0]
        img = cv2.rotate(img, cv2.ROTATE_90_CLOCKWISE)
        m = _mat(0.0, -1.0, h - 1.0,
                 1.0, 0.0, 0.0) @ m
    return img, m


def _flips(img: np.ndarray, flip_h: bool, flip_v: bool) -> tuple[np.ndarray, np.ndarray]:
    """Lật gương ngang/dọc. Cũng chỉ hoán vị chỉ số → lossless."""
    m = np.eye(3)
    if flip_h:
        w = img.shape[1]
        img = cv2.flip(img, 1)
        m = _mat(-1.0, 0.0, w - 1.0, 0.0, 1.0, 0.0) @ m
    if flip_v:
        h = img.shape[0]
        img = cv2.flip(img, 0)
        m = _mat(1.0, 0.0, 0.0, 0.0, -1.0, h - 1.0) @ m
    return img, m


def _persp_ratio(knob: float) -> float:
    """
    Núm -100..100 → tỉ số giãn r của mép "xa". Mép đối diện luôn lấy đúng 1/r.

    Hàm MŨ chứ không phải tuyến tính: r(-x) = 1/r(x) đúng theo định nghĩa, nên +40 rồi -40 là
    hai phép nghịch đảo nhau chính xác. Dạng tuyến tính (1 + a) thì nghịch đảo của +40 là
    -40/(1+a) — một con số người dùng không bao giờ gõ ra được, nên núm thành ra một chiều.

    Kẹp về [-1, 1] chứ không tin `params`: một preset viết tay với perspective_v = 400 cho
    r = 28.6, và hộp nội tiếp khi đó còn k = 0.035 — ảnh xuất ra 191×287 pixel từ một file 45MP.
    """
    t = float(np.clip(float(knob) / 100.0, -1.0, 1.0))
    return float(_PERSP_MAX_R ** t)


def _persp_quad(w: float, h: float, pv: float, ph: float) -> np.ndarray:
    """
    Bốn góc đích (TL, TR, BR, BL) của khung w×h sau keystone. Toạ độ pixel, cùng hệ với khung vào.

    `pv` chỉ đụng bề RỘNG của hai mép ngang, `ph` chỉ đụng bề CAO của hai mép dọc — hai núm ghi
    vào hai toạ độ khác nhau của cùng bốn điểm, nên chúng GIAO HOÁN và không có "thứ tự đúng"
    nào phải chọn giữa chúng. Nếu thay bằng nhân hai homography rời thì pv∘ph ≠ ph∘pv và người
    dùng sẽ thấy kết quả đổi khi họ chỉnh lại núm đầu — cùng một cặp giá trị, hai tấm ảnh.

    Hệ số viết dạng r^(-v) / r^(-u) với u, v ∈ {-1, +1}: mép âm (trên / trái) được nhân r, mép
    dương (dưới / phải) nhân 1/r. Không có nhánh `if` nào, nên không có nhánh nào để cài lệch
    dấu giữa hai núm — chính là loại lỗi mà bốn bánh xe Color Grading đã dính.
    """
    rv, rh = _persp_ratio(pv), _persp_ratio(ph)
    cx, cy, hw, hh = w / 2.0, h / 2.0, w / 2.0, h / 2.0
    pts = []
    for u, v in ((-1.0, -1.0), (1.0, -1.0), (1.0, 1.0), (-1.0, 1.0)):
        pts.append((cx + u * hw * rv ** (-v), cy + v * hh * rh ** (-u)))
    return np.array(pts, np.float64)


def _inscribed_quad_scale(w: float, h: float, quad: np.ndarray) -> float:
    """
    Hệ số k của hộp lớn nhất, ĐỒNG TÂM với khung w×h và ĐÚNG TỈ LỆ w:h, nằm gọn trong `quad`.

    Bản tổng quát của `_inscribed_scale`: xoay giữ khung là chữ nhật nên ở đó có công thức đóng,
    còn keystone thì không — và bật cả hai núm thì tứ giác không còn cả tính hình thang.

    Với mỗi cạnh, lấy pháp tuyến n và giá trị d của cạnh đó tính từ TÂM khung. Đỉnh hộp "xa
    nhất" theo hướng n cho k·(|nx|·w/2 + |ny|·h/2), nên cạnh đó chặn k ≤ d / (…). Bốn cạnh, lấy
    min. Bốn đỉnh hộp thoả cả bốn nửa mặt phẳng ⟺ hộp nằm trong tứ giác lồi — không cần lặp,
    không cần dò nhị phân.

    Chặn trên k = 1 (xem mục hộp nội tiếp ở đầu file): tứ giác trùm ra ngoài khung cũ cũng không
    được phóng ảnh to lên.

    Trả 0.0 khi tứ giác suy biến (tâm khung rơi ra ngoài nó, d ≤ 0). Người gọi coi đó là "bỏ qua
    phối cảnh" — module hình học KHÔNG ném ngoại lệ ra ngoài, hỏng thì trả lại ảnh vào.
    """
    cx, cy = w / 2.0, h / 2.0
    k = 1.0
    for i in range(4):
        x0, y0 = float(quad[i][0]), float(quad[i][1])
        x1, y1 = float(quad[(i + 1) % 4][0]), float(quad[(i + 1) % 4][1])
        nx, ny = (y1 - y0), -(x1 - x0)           # pháp tuyến của cạnh, chưa chuẩn hoá
        d = nx * (x0 - cx) + ny * (y0 - cy)      # giá trị cạnh, đo từ tâm khung
        if d < 0.0:                              # xoay pháp tuyến ra phía ngoài
            nx, ny, d = -nx, -ny, -d
        reach = abs(nx) * (w / 2.0) + abs(ny) * (h / 2.0)
        if reach <= 0.0:
            return 0.0                           # hai góc trùng nhau → tứ giác suy biến
        k = min(k, d / reach)
    return float(k) if np.isfinite(k) and k > 0.0 else 0.0


def _persp_plan(w: float, h: float, pv: float,
                ph: float) -> "tuple[np.ndarray | None, float]":
    """
    `(quad, k)` của keystone — hoặc `(None, 1.0)` nếu suy biến, tức "đừng làm gì cả".

    Tách riêng khỏi `_perspective` vì `output_size()` cần ĐÚNG con số k này mà không được đụng
    một pixel nào. Hai đường dùng chung một hàm thì chúng không thể lệch nhau — đây đúng là bài
    học của lỗi 5.8% mà `_crop_plan` sinh ra để chặn, chỉ khác chỗ xảy ra.
    """
    quad = _persp_quad(w, h, pv, ph)
    k = _inscribed_quad_scale(w, h, quad)
    if k <= 0.0:
        return None, 1.0
    return quad, k


def _perspective(img: np.ndarray, pv: float, ph: float) -> tuple[np.ndarray, np.ndarray]:
    """
    Keystone dọc/ngang rồi cắt ngay vào hộp nội tiếp. Trả về (ảnh, ma trận ánh xạ điểm).

    MA TRẬN TRẢ VỀ LÀ HOMOGRAPHY THẬT — hàng thứ ba KHÔNG còn là [0, 0, 1]. Ai nhân điểm qua nó
    phải chia cho thành phần thứ ba; xem `_map_point`. Bỏ phép chia đó thì triệu chứng lại đúng
    là "khung mặt trượt khỏi mặt" — y hệt lỗi mẫu số 5.8% đã sửa, chỉ khác nguyên nhân, và lần
    này nặng hơn hẳn: đo trên proxy 1067×1600, chỉ perspective_v=30 đã đẩy landmark lệch 289px
    trên khung xem cao 1400px, còn ở đầu thanh là 1223px — tức gần trọn chiều cao khung.

    Warp THẲNG vào khung đã cắt (dsize = hộp nội tiếp) chứ không warp cả khung rồi slice: ở
    44.8 MP với k = 0.82 thì 33% số pixel warp ra sẽ bị vứt đi, và warp là phần đắt nhất.

    `BORDER_REPLICATE` cùng lý do với `_rotate_free`: hộp nội tiếp bảo đảm mọi TÂM pixel đích
    nằm trong tứ giác, nhưng cửa sổ 4×4 của bicubic vẫn với ra ngoài 1-2px ở sát bốn góc, và
    border đen ở đó là một vệt tối mảnh chỉ lộ ra khi zoom 100% vào đúng góc ảnh.
    """
    h, w = img.shape[:2]
    quad, k = _persp_plan(float(w), float(h), pv, ph)
    if quad is None:
        return img, np.eye(3)

    w2, h2 = max(1, int(round(w * k))), max(1, int(round(h * k)))
    src = np.array([[0.0, 0.0], [w, 0.0], [w, h], [0.0, h]], np.float32)
    m = cv2.getPerspectiveTransform(src, quad.astype(np.float32))
    # Dời gốc về góc trên-trái của hộp nội tiếp (hộp đồng tâm với khung), y như `_rotate_free`.
    m = _mat(1.0, 0.0, -(w - w2) / 2.0, 0.0, 1.0, -(h - h2) / 2.0) @ m

    out = cv2.warpPerspective(img, m, (w2, h2), flags=cv2.INTER_CUBIC,
                              borderMode=cv2.BORDER_REPLICATE)
    return out, m


def _inscribed_scale(w: float, h: float, angle_deg: float) -> float:
    """
    Hệ số k của hộp lớn nhất, ĐỒNG TÂM và ĐÚNG TỈ LỆ w:h, nằm gọn trong khung w×h đã xoay.

    Suy ra trực tiếp: một điểm p nằm trong khung đã xoay khi và chỉ khi |R(-θ)·p| ≤ (w/2, h/2)
    theo từng thành phần. Thay bốn góc của hộp con (k·w/2, k·h/2) vào, với c=|cosθ| s=|sinθ|:

        k·(w·c + h·s) ≤ w      và      k·(w·s + h·c) ≤ h

    nên k = min( w/(w·c + h·s), h/(w·s + h·c) ). Ở θ=0 ra đúng k=1, tức không xoay thì không
    mất một pixel nào — điều kiện để bất biến #1 không bị bước này phá.

    k CHỈ phụ thuộc tỉ lệ w:h và góc. Đó là toàn bộ lý do preview và export cắt trùng nhau:
    ảnh 5464×8192 và proxy 1067×1600 có cùng tỉ lệ, nên cùng k, nên cùng vùng ảnh.
    """
    a = np.radians(angle_deg)
    c, s = abs(np.cos(a)), abs(np.sin(a))
    return float(min(w / (w * c + h * s), h / (w * s + h * c)))


def _rotate_free(img: np.ndarray, angle_deg: float) -> tuple[np.ndarray, np.ndarray]:
    """
    Xoay tự do quanh tâm rồi cắt ngay vào hộp nội tiếp. Trả về (ảnh, ma trận ánh xạ điểm).

    Warp THẲNG vào khung đã cắt thay vì warp cả khung rồi slice: ở 44.8 MP với k=0.85 thì
    28% số pixel warp ra sẽ bị vứt đi, và warp là phần đắt nhất của bước này.

    `BORDER_REPLICATE` chứ không phải mặc định BORDER_CONSTANT(đen): hộp nội tiếp bảo đảm mọi
    TÂM pixel đích nằm trong ảnh nguồn, nhưng cửa sổ 4×4 của bicubic vẫn với ra ngoài 1-2px ở
    sát bốn góc. Với border đen thì đó là một vệt tối mảnh ở góc — lỗi kinh điển của "xoay rồi
    cắt", và nó chỉ lộ ra khi zoom 100% vào đúng góc ảnh.
    """
    h, w = img.shape[:2]
    k = _inscribed_scale(w, h, angle_deg)
    w2, h2 = max(1, int(round(w * k))), max(1, int(round(h * k)))

    m = cv2.getRotationMatrix2D((w / 2.0, h / 2.0), angle_deg, 1.0)
    # Dời gốc về góc trên-trái của hộp nội tiếp (hộp đồng tâm với khung).
    m[0, 2] -= (w - w2) / 2.0
    m[1, 2] -= (h - h2) / 2.0

    out = cv2.warpAffine(img, m, (w2, h2), flags=cv2.INTER_CUBIC,
                         borderMode=cv2.BORDER_REPLICATE)
    return out, np.vstack([m, [0.0, 0.0, 1.0]])


# =================================================================================================
# Hai tính năng bám khuôn mặt
# =================================================================================================


@dataclass(frozen=True)
class Anchor:
    """
    Tất cả những gì bước hình học cần biết về khuôn mặt — và không hơn.

    Ba con số, đo MỘT LẦN ở khổ chuẩn `_ANCHOR_PX`, KHÔNG PHỤ THUỘC ĐỘ PHÂN GIẢI: góc nghiêng
    tính bằng độ, và tâm khuôn mặt theo tỉ lệ 0..1. Nhờ vậy cùng một `Anchor` dùng được cho cả
    preview 1067×1600 lẫn export 5464×8192 — đó chính là điều kiện để hai đường đi khớp nhau.

    `found=False` khi không có mặt nào: ảnh sản phẩm, ảnh hậu trường, ảnh toàn cảnh. Cả hai
    tính năng bám mặt thành no-op, còn cắt/xoay/lật vẫn chạy như thường.
    """

    found: bool = False
    roll_deg: float = 0.0    # đã gói về (-90, 90]
    cx: float = 0.5          # tâm hộp bao viền mặt, tỉ lệ 0..1 của ảnh VÀO
    cy: float = 0.5


NO_FACE = Anchor()


def face_anchor(bgr: np.ndarray, *, sap_truoc_cat: bool = False) -> Anchor:
    """
    Đo khuôn mặt Ở KHỔ CHUẨN, không phải ở khổ ảnh đang cầm.

    ĐÂY LÀ CẢ LÝ DO HÀM NÀY TỒN TẠI — xem phần "cái bẫy đo được" ở đầu file. Dùng thẳng
    `faces` mà pipeline truyền vào thì preview đo ở 1600px, export đo ở 8192px, và hai đường
    xoay lệch nhau tới 0.72°.

    Đo được 22ms ở 44.8 MP (7ms thu nhỏ + 15ms dò), với điều kiện model MediaPipe đã nạp —
    lần gọi ĐẦU TIÊN của cả tiến trình còn cõng thêm ~1s dựng đồ thị TFLite. 22ms nghe nhỏ,
    nhưng một khung preview chỉ mất 19-22ms, nên gọi hàm này mỗi nấc slider là NHÂN ĐÔI thời
    gian phản hồi. Nó là việc phụ thuộc ẢNH: tính một lần rồi giữ (xem `Session.anchor`).

    `sap_truoc_cat` = luật mặt công thức ≥ 7 (`landmarks.detect`): ảnh > 4 mặt neo vào mặt LỚN NHẤT thật, không
    vào mặt lớn nhất trong 4 mặt MediaPipe chọn theo điểm tin.
    """
    from . import landmarks               # nạp trễ: kéo theo MediaPipe, nặng ~1s lần đầu

    h, w = bgr.shape[:2]
    s = _ANCHOR_PX / max(w, h)
    # Thu về ĐÚNG 1024 cạnh dài, kể cả khi phải phóng lên: nếu để "chỉ thu khi lớn hơn" thì một
    # proxy 900px sẽ được đo ở 900 còn export đo ở 1024, và cái lệch vừa chữa xong quay lại.
    # INTER_AREA chỉ đúng khi thu nhỏ — phóng lên nó hành xử như nearest và làm răng cưa mép mắt.
    small = cv2.resize(bgr, (max(1, round(w * s)), max(1, round(h * s))),
                       interpolation=cv2.INTER_AREA if s < 1.0 else cv2.INTER_CUBIC)

    faces = landmarks.detect(small, sap_truoc_cat=sap_truoc_cat)
    if not faces:
        return NO_FACE

    f = faces[0]                          # `detect` đã sắp theo IPD giảm dần → mặt lớn nhất,
                                          # gần như luôn là chủ thể chính của ảnh chân dung.
    # Đường nối hai mắt là một ĐƯỜNG, không phải vector có hướng — quay 180° vẫn là đường đó.
    # Gói về (-90, 90] ngay tại đây để mọi chỗ dùng sau khỏi phải nhớ.
    deg = (float(np.degrees(f.roll)) + 90.0) % 180.0 - 90.0

    # Tâm hộp bao viền mặt, tính TRỰC TIẾP TỪ `f.oval` chứ không qua `Face.bbox()`. Cùng một
    # định nghĩa hình học, nhưng `bbox()` ép về `int` — ở khổ 1024px thì làm tròn xuống pixel
    # nguyên là lượng tử hoá tâm mặt theo bước ~0.1% khổ ảnh, và preview với export rơi vào
    # hai bậc khác nhau. Đo trên 4 ảnh demo, lệch tâm full-vs-proxy: 0.146% khổ khi qua
    # `bbox()`, còn 0.074% khi giữ float. Bỏ một phép `int` được gấp đôi độ ổn định.
    lo, hi = f.oval.min(axis=0), f.oval.max(axis=0)
    sh, sw = small.shape[:2]
    c = (lo + hi) / 2.0
    return Anchor(True, deg, float(c[0]) / sw, float(c[1]) / sh)


def _roll_correction(a: Anchor, flip_h: bool, flip_v: bool) -> float:
    """
    Góc (độ) cần cộng thêm để hai mắt nằm ngang, tính trong khung ĐÃ lật.

    HAI CHỖ DỄ SAI:

    · Lật gương MỘT lần (ngang XOR dọc) đổi dấu góc nghiêng; lật cả hai là xoay 180°, giữ dấu.
      Bỏ qua chuyện này thì bật eye_alignment trên ảnh đã lật sẽ xoay đúng chiều NGƯỢC LẠI,
      tức nhân đôi độ nghiêng thay vì triệt tiêu nó.

    · `quarter_turns` CỐ Ý bị bỏ qua. Về mặt hình học nó cộng 90° vào roll, nhưng xoay nấc 90°
      là quyết định dàn khung có chủ ý của người dùng; nếu tính vào đây thì eye_alignment sẽ
      xoay ngược lại 90° và HUỶ nấc xoay vừa bấm. Độ nghiêng CÒN DƯ mới là thứ cần sửa, và nó
      bất biến qua các nấc 90°.

    Dấu: `cv2.getRotationMatrix2D(θ)` ánh xạ (x,y) → (x·cosθ + y·sinθ, −x·sinθ + y·cosθ). Đặt
    θ = roll thì thành phần y của vector nối hai mắt thành −|d|·cos·sin + |d|·sin·cos = 0 —
    đúng nằm ngang. Nên hệ số là +roll, không phải −roll.
    """
    return -a.roll_deg if (bool(flip_h) != bool(flip_v)) else a.roll_deg


def _map_point(m: np.ndarray, xy: np.ndarray) -> np.ndarray:
    """
    Đưa một điểm qua ma trận 3×3 tích luỹ — CHIA CHO THÀNH PHẦN THỨ BA.

    Trước khi có sửa phối cảnh thì `m` luôn affine, `v[2]` luôn bằng 1, và phép chia này là vô
    nghĩa. Từ khi `_perspective` vào chuỗi thì không: hàng thứ ba của homography khác [0, 0, 1],
    và ở núm đầu thanh `v[2]` chạy từ 1/1.69 tới 1.69 (đo được 1.6555 ở góc dưới của khung
    1067×1600). Bỏ phép chia thì `subject_locate` ngắm lệch tới 66% khổ ảnh ở mép xa — mà nó
    vẫn "chạy", vẫn dời hộp cắt, chỉ dời sai chỗ. Không có ngoại lệ nào được ném ra, không có
    gì trên màn hình nói rằng đã sai.

    Bên nào cũng phải nhớ: `pipeline.landmark_overlay()` cũng nhân điểm qua `point_matrix()` và
    hiện KHÔNG chia — xem cảnh báo trong docstring của `point_matrix`.

    Chỉ chia khi `v[2]` đủ xa 0: điểm nằm đúng trên đường chân trời của phép chiếu có v[2] = 0
    (ảnh của nó ở vô cực). Không thể xảy ra với r ≤ 1.30 trong khung, nhưng thà trả lại toạ độ
    chưa chuẩn hoá còn hơn ném ZeroDivisionError ra khỏi module.
    """
    v = m @ np.array([float(xy[0]), float(xy[1]), 1.0], np.float64)
    wgt = float(v[2])
    return v[:2] / wgt if abs(wgt) > 1e-12 else v[:2]


def _recentre(rect: tuple[float, float, float, float],
              cx: float, cy: float) -> tuple[float, float, float, float]:
    """
    Dời hộp cắt cho tâm nó trùng (cx, cy) — toạ độ 0..1 — mà vẫn nằm trọn trong khung.

    GIỮ NGUYÊN w, h. subject_locate là "ngắm lại", không phải "cắt sâu hơn"; đổi kích thước hộp
    ở đây thì tỉ lệ khung người dùng khoá (`aspect`) sẽ bị phá.

    Kẹp biên chứ không để hộp thò ra: hộp thò ra ngoài khung là pixel không tồn tại, và ở export
    nó sẽ thành viền đen. Mặt sát mép ảnh thì hộp dừng ở mép — lệch tâm còn hơn có viền đen.
    """
    _, _, w, h = rect
    w = min(max(w, 1e-6), 1.0)
    h = min(max(h, 1e-6), 1.0)
    x = min(max(cx - w / 2.0, 0.0), 1.0 - w)
    y = min(max(cy - h / 2.0, 0.0), 1.0 - h)
    return (x, y, w, h)


# =================================================================================================
# Đường vào duy nhất
# =================================================================================================


def apply(bgr: np.ndarray, p: CropParams, anchor: Anchor | None = None) -> np.ndarray:
    """
    Áp `CropParams` lên một ảnh float32 BGR. Trả về mảng mới (hoặc chính nó nếu không đổi gì).

    `anchor` là kết quả `face_anchor()` — đo một lần cho mỗi ảnh, dùng lại cho mọi lần render.
    Truyền `None` thì hàm TỰ ĐO khi cần: chậm hơn, nhưng không đường đi nào có thể lặng lẽ
    dùng số khác đường kia. Truyền `NO_FACE` để nói rõ "ảnh này không có mặt, đừng đo lại".
    """
    if is_identity(p):
        return bgr

    q = int(p.quarter_turns) % 4
    flip_h, flip_v = bool(p.flip_h), bool(p.flip_v)

    needs_face = bool(p.eye_alignment or p.subject_locate)
    if needs_face and anchor is None:
        anchor = face_anchor(bgr)
    a = anchor if (anchor is not None and anchor.found) else None

    angle = float(p.angle)
    if p.eye_alignment and a is not None:
        angle += _roll_correction(a, flip_h, flip_v)

    # ── 1-2. Nấc 90° rồi lật. Cả hai lossless, cả hai chỉ hoán vị chỉ số. ────────────────
    out, m = _quarter(bgr, q)
    out, m2 = _flips(out, flip_h, flip_v)
    m = m2 @ m

    # ── 3. Sửa phối cảnh + cắt vào hộp nội tiếp ──────────────────────────────────────────
    # TRƯỚC xoay tự do, không phải sau — xem mục "VÌ SAO NÓ ĐỨNG TRƯỚC XOAY TỰ DO" ở đầu file:
    # keystone được định nghĩa theo trục khung, mà xoay tự do làm trục khung lệch khỏi trục
    # máy ảnh.
    pv, ph = float(p.perspective_v), float(p.perspective_h)
    if abs(pv) >= _PERSP_EPS or abs(ph) >= _PERSP_EPS:
        out, mp = _perspective(out, pv, ph)
        m = mp @ m

    # ── 4. Xoay tự do + cắt vào hộp nội tiếp ─────────────────────────────────────────────
    # Bỏ HẲN khi góc ~0: đi qua warpAffine với góc 0 vẫn là một lần resample bicubic, và ảnh
    # ra sẽ khác ảnh vào dù về hình học không có gì xảy ra.
    if abs(angle) >= _ANGLE_EPS:
        out, m3 = _rotate_free(out, angle)
        m = m3 @ m

    # ── 5. Hộp cắt, toạ độ tỉ lệ của khung vừa dựng xong ─────────────────────────────────
    h, w = out.shape[:2]
    rect = tuple(float(v) for v in (list(p.rect) + [0.0, 0.0, 1.0, 1.0])[:4])

    if p.subject_locate and a is not None:
        # Tâm hộp bao viền mặt, đưa qua ĐÚNG chuỗi biến đổi ở trên rồi chuẩn hoá về 0..1 của
        # khung mới. Phải map QUA ma trận chứ không dùng thẳng (a.cx, a.cy): sau một nấc xoay
        # 90° cộng lật cộng 7° nghiêng, mặt đã ở một góc khác hẳn của khung.
        src_h, src_w = bgr.shape[:2]
        cx, cy = _map_point(m, np.array([a.cx * src_w, a.cy * src_h]))
        rect = _recentre(rect, cx / max(w, 1), cy / max(h, 1))

    # Làm tròn HAI MÉP rồi lấy hiệu, không làm tròn bề rộng — `output_size()` phải khớp từng
    # pixel với chỗ này, xem ghi chú ở đó.
    #
    # Kẹp mép TRÁI về w-1 TRƯỚC: một `rect` hỏng với x=1.0 (preset viết tay, hoặc UI kéo hộp về
    # bề rộng 0) sẽ cho px0 = px1 = w, tức lát cắt rỗng và một mảng 0 pixel. Triệu chứng khi đó
    # không phải ngoại lệ ở đây mà là `imencode` trả về False tận trong `core.imwrite`, báo
    # "không ghi được file" — một thông báo chẳng chỉ vào đâu cả.
    x, y, rw, rh = rect
    px0 = min(int(round(np.clip(x, 0.0, 1.0) * w)), w - 1)
    py0 = min(int(round(np.clip(y, 0.0, 1.0) * h)), h - 1)
    px1 = min(max(int(round(np.clip(x + rw, 0.0, 1.0) * w)), px0 + 1), w)
    py1 = min(max(int(round(np.clip(y + rh, 0.0, 1.0) * h)), py0 + 1), h)

    if (px0, py0, px1, py1) != (0, 0, w, h):
        # `ascontiguousarray`: slice của numpy là view, và các bước sau (imencode, resize)
        # chạy chậm hơn hẳn trên mảng không liền mạch.
        out = np.ascontiguousarray(out[py0:py1, px0:px1])

    return out


def _crop_plan(shape: tuple[int, int], p: CropParams,
               anchor: "Anchor | None" = None):
    """
    Chạy lại ĐÚNG chuỗi của `apply()` trên một ảnh giả, trả `(ma trận, px0, py0, px1, py1)`.

    Tồn tại để `point_matrix` và `output_size_exact` không còn là hai bản chép của cùng một
    phép tính. Trước bản sửa 2026-07-29 chúng LÀ hai bản, và chúng đã lệch nhau thật: bản này
    tính cả `eye_alignment`, bản kia không, nên `pipeline.landmark_overlay()` chuẩn hoá toạ độ
    landmark bằng một mẫu số lệch **5.8%** — trên preview 1400px là khung mặt trượt tới 77 pixel,
    và nó trông y hệt "AI dò sai", đúng cái mà `point_matrix` sinh ra để chặn.

    Ảnh giả 1 kênh uint8 chứ không phải mảng thật: `_quarter`/`_flips`/`_rotate_free` cần một
    mảng để suy ra khổ, và khổ mới là thứ quyết định cả ma trận lẫn hộp cắt.
    """
    h, w = int(shape[0]), int(shape[1])
    q = int(p.quarter_turns) % 4
    flip_h, flip_v = bool(p.flip_h), bool(p.flip_v)
    a = anchor if (anchor is not None and anchor.found) else None

    angle = float(p.angle)
    if p.eye_alignment and a is not None:
        angle += _roll_correction(a, flip_h, flip_v)

    probe = np.zeros((h, w, 1), np.uint8)
    probe, m = _quarter(probe, q)
    probe, m2 = _flips(probe, flip_h, flip_v)
    m = m2 @ m
    pv, ph = float(p.perspective_v), float(p.perspective_h)
    if abs(pv) >= _PERSP_EPS or abs(ph) >= _PERSP_EPS:
        probe, mp = _perspective(probe, pv, ph)
        m = mp @ m
    if abs(angle) >= _ANGLE_EPS:
        probe, m3 = _rotate_free(probe, angle)
        m = m3 @ m

    oh, ow = probe.shape[:2]
    rect = tuple(float(v) for v in (list(p.rect) + [0.0, 0.0, 1.0, 1.0])[:4])
    if p.subject_locate and a is not None:
        cx, cy = _map_point(m, np.array([a.cx * w, a.cy * h]))
        rect = _recentre(rect, cx / max(ow, 1), cy / max(oh, 1))

    x, y, rw, rh = rect
    px0 = min(int(round(np.clip(x, 0.0, 1.0) * ow)), ow - 1)
    py0 = min(int(round(np.clip(y, 0.0, 1.0) * oh)), oh - 1)
    px1 = min(max(int(round(np.clip(x + rw, 0.0, 1.0) * ow)), px0 + 1), ow)
    py1 = min(max(int(round(np.clip(y + rh, 0.0, 1.0) * oh)), py0 + 1), oh)
    return m, px0, py0, px1, py1


def point_matrix(shape: tuple[int, int], p: CropParams,
                 anchor: "Anchor | None" = None) -> np.ndarray:
    """
    Ma trận 3×3 đưa MỘT ĐIỂM của ảnh vào sang toạ độ ảnh ra của `apply()`.

    VÌ SAO CẦN: lớp hiển thị khung mặt vẽ landmark lên ảnh ĐÃ render. Landmark thì đo trên ảnh
    CHƯA cắt xoay (xem `Session.__init__`), nên nếu vẽ thẳng thì hễ người dùng xoay 5° hay cắt
    một góc là toàn bộ khung mặt trượt khỏi mặt — và cái sai đó trông y hệt "AI dò sai".

    Cặp đôi bắt buộc của nó là `output_size_exact()`: ma trận cho TOẠ ĐỘ, hàm kia cho MẪU SỐ, và
    người vẽ cần cả hai khớp nhau. Cả hai đi qua `_crop_plan` nên chúng không thể lệch.

    ĐỌC KỸ CHỖ NÀY TRƯỚC KHI DÙNG — từ khi có sửa phối cảnh, ma trận trả về là HOMOGRAPHY, không
    còn affine. Hàng thứ ba khác [0, 0, 1] ngay khi `perspective_v` hoặc `perspective_h` khác 0.
    Người gọi BẮT BUỘC phải chia hai thành phần đầu cho thành phần thứ ba:

        v = m @ [x, y, 1];   x' = v[0] / v[2];   y' = v[1] / v[2]

    Bỏ phép chia thì mọi thứ vẫn "chạy" và vẫn đúng y như cũ khi hai núm phối cảnh bằng 0 — nó
    chỉ sai khi người dùng kéo núm. Đo trên proxy 1067×1600, sai lệch lớn nhất của landmark quy
    về khung xem cao 1400px:

        perspective_v =  30   →   289 px
        perspective_v =  60   →   641 px
        perspective_v = 100   →  1223 px      — gần trọn chiều cao khung xem

    Tức chỉ cần kéo núm một phần ba là khung mặt đã rời hẳn khỏi mặt, và triệu chứng trông y hệt
    "AI dò sai" — đúng cái mà hàm này sinh ra để chặn.

    TÌNH TRẠNG NGÀY 2026-07-30: `pipeline.landmark_overlay()` (hàm `nrm` cục bộ) đang lấy thẳng
    `v[:, :2]` mà KHÔNG chia. Đúng cho tới hôm nay vì ma trận luôn affine; sai ngay khi ai đó nối
    dây hai núm phối cảnh vào UI. `pipeline.py` không thuộc quyền sửa của người viết mục này.
    """
    if is_identity(p):
        return np.eye(3, dtype=np.float64)
    m, px0, py0, _, _ = _crop_plan(shape, p, anchor)
    return _mat(1, 0, -float(px0), 0, 1, -float(py0)) @ m


def output_size_exact(shape: tuple[int, int], p: CropParams,
                      anchor: "Anchor | None" = None) -> tuple[int, int]:
    """
    Khổ (w, h) `apply()` sẽ cho ra, ĐÚNG TỚI TỪNG PIXEL, kể cả khi bám mặt.

    Dùng khi con số này là MẪU SỐ chứ không phải một dòng chữ trên màn hình — tức là lớp vẽ đè
    landmark. `output_size()` rẻ hơn nhưng chỉ là ước lượng khi `subject_locate` bật.
    """
    if is_identity(p):
        return (int(shape[1]), int(shape[0]))
    _, px0, py0, px1, py1 = _crop_plan(shape, p, anchor)
    return (max(1, px1 - px0), max(1, py1 - py0))


def output_size(shape: tuple[int, int], p: CropParams,
                anchor: "Anchor | None" = None) -> tuple[int, int]:
    """
    Khổ ảnh (w, h) mà `apply()` sẽ cho ra, tính bằng số học thuần — không đụng pixel nào.

    UI cần con số này để hiện "5464 × 8192 → 3949 × 5924" ngay trong lúc kéo thanh Angle, và
    `render_file` cần nó để báo đúng kích thước file xuất thay vì kích thước ảnh gốc.

    Truyền `anchor` thì `eye_alignment` được tính đủ — nó chỉ cộng thêm một góc, mà góc thì
    hàm này xử lý được bằng số học. KHÔNG có `anchor` thì bỏ qua, và sai số không hề nhỏ: đo
    được **5.8%** trên ảnh mẫu, tức 51 pixel trên một khung 883×1323.

    SỬA PHỐI CẢNH THÌ VẪN ĐÚNG TỪNG PIXEL, không phải ước lượng: hệ số k của hộp nội tiếp keystone
    chỉ phụ thuộc hai núm và TỈ LỆ khung, và nó ra từ đúng `_persp_plan` mà `_perspective` dùng.
    Điều kiện duy nhất là LÀM TRÒN ĐÚNG THỨ TỰ — `_perspective` trả về một ảnh có khổ nguyên,
    rồi `_rotate_free` mới đọc khổ nguyên ĐÓ để tính k của nó. Tính k xoay trên khổ chưa làm
    tròn là lệch 1px, và 1px giữa con số UI hứa với file thực tế là loại lỗi khiến người ta mất
    niềm tin vào mọi con số khác trên màn hình.

    `subject_locate` thì vẫn chỉ gần đúng, ±1 pixel: nó DỜI hộp cắt chứ không đổi bề rộng, mà
    hai mép được làm tròn riêng nên bề rộng ra có thể lệch một pixel. Cần đúng tuyệt đối thì
    gọi `output_size_exact()` — nó dựng ảnh giả nên đắt hơn, và đó là lý do hai hàm cùng tồn
    tại: hàm này chạy ở mỗi khung khi người dùng kéo thanh Angle.
    """
    h, w = int(shape[0]), int(shape[1])
    a = anchor if (anchor is not None and anchor.found) else None
    angle = float(p.angle)
    if p.eye_alignment and a is not None:
        angle += _roll_correction(a, bool(p.flip_h), bool(p.flip_v))
    if int(p.quarter_turns) % 2 == 1:
        w, h = h, w
    pv, ph = float(p.perspective_v), float(p.perspective_h)
    if abs(pv) >= _PERSP_EPS or abs(ph) >= _PERSP_EPS:
        _, kp = _persp_plan(float(w), float(h), pv, ph)
        w, h = max(1, int(round(w * kp))), max(1, int(round(h * kp)))
    if abs(angle) >= _ANGLE_EPS:
        k = _inscribed_scale(w, h, angle)
        w, h = max(1, int(round(w * k))), max(1, int(round(h * k)))
    # Làm tròn HAI MÉP rồi trừ, KHÔNG làm tròn bề rộng. Nghe như chuyện nhỏ nhưng nó sai thật:
    # với w=7433 và rect x=0.05 w=0.9 thì round(0.95·w) − round(0.05·w) = 7061 − 372 = 6689,
    # còn round(0.9·w) = 6690. Lệch 1px giữa con số UI hứa và file thực tế là loại lỗi khiến
    # người ta mất niềm tin vào mọi con số khác trên màn hình.
    x, y, rw, rh = (float(v) for v in (list(p.rect) + [0.0, 0.0, 1.0, 1.0])[:4])
    cw = int(round(min(x + rw, 1.0) * w)) - int(round(max(x, 0.0) * w))
    ch = int(round(min(y + rh, 1.0) * h)) - int(round(max(y, 0.0) * h))
    return (max(1, cw), max(1, ch))
