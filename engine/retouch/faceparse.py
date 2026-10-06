"""
Phân vùng KHUÔN MẶT THEO BỘ PHẬN — EasyPortrait SegFormer-B0, chạy bằng onnxruntime.

=================================================================================================
QUAN HỆ VỚI `segment.py` — ĐỌC FILE ĐÓ TRƯỚC
=================================================================================================
`segment.py` giải đúng bài này với model `selfie_multiclass_256x256` và mọi bài học khó nhọc đều
ghi ở đó: lưới làm việc CỐ ĐỊNH, confidence chứ không phải nhãn cứng, hệ số guided filter tính ở
một lưới cố định khác, bán kính là TỈ LỆ, `copy=True` vì bộ đệm bị dùng lại, hỏng thì trả `None`.
File này lặp lại y hệt khuôn đó. Chỗ nào KHÁC là chỗ có số đo bắt phải khác, và mỗi chỗ như vậy
đều nói rõ số đo.

Cái nó thay thế:

    selfie_multiclass (segment.py)          EasyPortrait FP (file này)
    256×256 bên trong                       1024 cạnh dài, đúng khổ huấn luyện
    3 lớp dùng được: face-skin/body/hair    8 lớp: nền · da · 2 mày · 2 mắt · môi · răng
    "face-skin" TRÙM CẢ mắt/mày/môi         `skin` ĐÃ TRỪ SẴN mắt/mày/môi
    → phải trừ bằng đa giác landmark        → mắt/mày/môi có lớp RIÊNG, không cần suy từ 468 mốc

ĐO ĐƯỢC — alpha trung bình của lớp "da" BÊN TRONG đa giác landmark, trên bốn ảnh mẫu ở lưới 1024.
Gần 1 nghĩa là "model coi lông mày là da" (phải tự trừ); gần 0 nghĩa là model đã tự trừ:

        đa giác        mediapipe face-skin        EasyPortrait `skin`
        lông mày trái      0.954                   0.190 – 0.359
        lông mày phải      0.982                   0.214 – 0.331
        mắt trái           0.999                   0.026 – 0.242
        mắt phải          1.000                    0.036 – 0.232
        môi                0.999                   0.002 – 0.032

Đây là lý do duy nhất file này tồn tại. Cột phải KHÔNG bằng 0 vì đa giác landmark to hơn bộ phận
thật — nó là viền ngoài của mày/mắt cộng một vạt da quanh đó — nên phần dư chính là vạt da ấy, và
model gán nó là da thì model ĐÚNG. Cột trái là 0.95–1.00, tức mediapipe không phân biệt gì cả.

=================================================================================================
LƯỚI LÀM VIỆC 1024, CẠNH NGẮN LƯỢNG TỬ HOÁ THEO BỘI SỐ 32
=================================================================================================
Vì sao 1024, và vì sao đây KHÔNG phải một con số hiệu chỉnh theo bốn ảnh mẫu:

checkpoint tự khai trong `meta['config']` rằng nó huấn luyện trên `easyportrait_1024` và pipeline
kiểm thử KHÔNG có bước `Resize` nào — tức model nhìn ảnh ở đúng khổ 1024 cạnh dài, từ đầu đến
cuối. 1024 là KHỔ HUẤN LUYỆN, không phải khổ đẹp nhất trên bốn ảnh trong repo. Chọn theo khổ huấn
luyện là chọn theo tính chất của model; chọn theo bốn ảnh là chọn theo bốn ảnh.

Số đo đi kèm, trên bốn ảnh mẫu. Cột IoU là IoU giữa lớp `lips` của model và đa giác môi của
MediaPipe — một thước đo ĐỘC LẬP, không phải model tự chấm điểm mình. Thời gian là trung vị 7 lần,
chỉ tính phiên suy luận:

        L      lưới        thời gian     IoU môi TB
        512    352×512      63 – 66 ms      0.828
        768    512×768     146 – 149 ms     0.838
        1024   672×1024    277 – 288 ms     0.806     ← chọn: khổ huấn luyện
        1280   864×1280    495 – 1437 ms    0.815

Chú ý cột IoU: nó KHÔNG tăng theo L. Nếu chọn theo bốn ảnh này thì phải chọn 768. Không chọn, vì
chênh lệch 0.03 IoU nằm gọn trong dao động GIỮA bốn ảnh (0.755–0.888) và không có cơ sở nào nói nó
sẽ lặp lại trên tấm thứ năm — còn "khổ huấn luyện" thì có. Đây đúng là loại quyết định mà luật số
5 nói tới, và câu trả lời là: khi số đo KHÔNG tách bạch, dùng tính chất của MODEL, đừng dùng bốn
tấm ảnh của một buổi chụp.

Giá phải trả là thật và phải nói ra: `parse()` mất 392–612 ms trên ảnh 44.8 MP, so với 138 ms của
mediapipe. Trong đó ~280 ms là model, phần còn lại là thu ảnh 44.8 MP xuống lưới làm việc bằng
INTER_AREA — khoản đó `segment.py` cũng phải trả. Nó chạy MỘT LẦN mỗi ảnh trong `MaskCache`, không
nằm trên đường kéo slider (quy ước 3 của dự án). Nếu sau này thấy lâu quá thì hạ xuống 768 là sửa
một dòng — nhưng phải hạ vì HIỆU NĂNG và nói ra, chứ không phải vì "đo trên bốn ảnh thấy tốt hơn".

CẠNH NGẮN LƯỢNG TỬ HOÁ THEO BỘI SỐ 32, KHÔNG PHẢI 8 NHƯ `segment.py`. Hai lý do, lý do thứ hai
mới là lý do bắt buộc:

  1. Cùng lý do của `segment._fit_long_edge`: proxy 1600px và ảnh gốc 5464px có tỉ lệ khung hình
     lệch nhau ở chữ số thứ tư sau khi làm tròn về pixel nguyên, và điều đó đủ để đẩy cạnh ngắn
     sang một giá trị khác — preview và export chạy model trên HAI lưới khác nhau. Lượng tử nuốt
     sai lệch đó. (Đọc ghi chú ở `segment.py`, nó có bảng số.)

  2. CHỖ NÀY THÌ `segment.py` KHÔNG CÓ: attention của SegFormer nén key/value bằng một conv
     `kernel = stride = sr_ratio`, KHÔNG padding. Stage 0 chạy ở H/4 với sr_ratio 8, nên nó cần
     H/4 chia hết cho 8, tức H chia hết cho 32. Không chia hết thì conv bỏ phần dư:
         H = 688 → H/4 = 172 → floor((172−8)/8)+1 = 21 hàng, phủ 168/172
         → BỐN HÀNG CUỐI của bản đồ đặc trưng không bao giờ vào key/value của stage 0.
     Nó không ném lỗi, không ai thấy, và nó làm mép dưới khung hình yếu hơn phần còn lại. Bội số
     32 làm mọi tầng chia chẵn: H/4, H/8, H/16, H/32 đều nguyên.

  Với khung 3:2 thì lượng tử 32 nghĩa là hai tỉ lệ phải chênh hơn ~2.3% mới ra hai lưới khác nhau,
  trong khi chênh do làm tròn proxy là dưới 0.02%.

=================================================================================================
KHÔNG KÉO GIÃN HẬU NGHIỆM — ĐO RỒI MỚI BỎ
=================================================================================================
`segment.py` phải kéo giãn (`CONF_LO/CONF_HI = 0.08/0.92`) vì softmax của mediapipe không bão hoà:
trong mặt bám quanh 0.916, ngoài mặt 0.0167 — lấy thẳng làm alpha thì nền nhận 1.7% hiệu ứng trên
TOÀN ẢNH. Model này thì khác hẳn, đo trên lõi mặt và ngoài oval nới 0.5 IPD:

        vị trí                 p01/p05        p50        p95        p99
        trong lõi mặt      0.0000 / 0.2769   1.0000
        ngoài oval                           0.0000    0.0000    0.0006

Nó bão hoà HẾT. Không có gì để kéo giãn. Và kéo giãn thì có HẠI, đo được — entropy của vị trí cắt
0.5 trong một ô lưới làm việc (1.0 = thông tin dưới-ô còn nguyên, 0 = bậc thang):

        hậu nghiệm thô               0.999 – 1.000   ← dùng cái này
        sau stretch 0.08/0.92        0.995 – 0.999
        nhãn cứng (argmax)           0.644 – 0.707

Hàng cuối là lý do file này xin xác suất chứ không xin nhãn — y hệt kết luận của `segment.py`, đo
lại trên model mới: nhãn cứng vứt mất một phần ba thông tin vị trí biên, và phóng to lên rồi thì
không lấy lại được.

Nên mặc định `lo, hi = 0.0, 1.0`, tức KHÔNG đụng vào. Cơ chế vẫn còn (tham số `lo`/`hi` của
`alpha()`) vì một checkpoint khác, hoặc một lớp hiếm hơn, có thể không bão hoà như vậy — nhưng
mặc định phải là "không làm gì", và đó là kết luận của số đo chứ không phải mặc định cho tiện.

`p05 = 0.2769` in the face core is real and worth noting: 5 % of core points have low skin
probability. They are nostrils, lash roots and the inner brow edge — places where the model is RIGHT
to say "not skin". That is good news for the nostril handling: the model has no nostril class, but it
does not call nostrils skin either.

=================================================================================================
`skin` VẪN CHỨA CỔ, NGỰC VÀ BÀN TAY — VẪN PHẢI CẮT THEO VIỀN MẶT
=================================================================================================
Bộ lớp face-parsing của EasyPortrait không có lớp "body skin". Mọi vùng da đều là lớp 1. Đo phần
diện tích `skin > 0.5` nằm NGOÀI face oval đã nới 0.25 IPD, trên bốn ảnh mẫu:

        2.21% / 0.37% / 0.77% / 0.44% diện tích khung   =   3.9% – 7.5% tổng diện tích lớp da

Nghĩa là `masks.skin()` VẪN phải nhân với face oval nới rộng, y như nó đang làm với `segment.py`.
Cái thay được là bước TRỪ mắt/mày/môi bằng đa giác, không phải bước cắt viền ngoài.

=================================================================================================
MASK BỘ PHẬN CỦA MODEL SO VỚI ĐA GIÁC LANDMARK — CÁI GIÁ ĐANG PHẢI TRẢ MỖI TẤM ẢNH
=================================================================================================
Đo ở proxy 1600, alpha > 0.5, đa giác nới 0.02·IPD ĐÚNG NHƯ `masks.skin()` đang làm. Trung bình
bốn ảnh. `precision` = phần mask model nằm TRONG đa giác; `recall` = phần đa giác được model phủ:

        vùng      IoU     precision   recall   diện tích model / đa giác
        eye_l    0.666      0.994      0.669           0.674
        eye_r    0.659      0.998      0.660           0.662
        lips     0.811      0.971      0.832           0.858
        brow_l   0.472      0.743      0.569           0.771
        brow_r   0.485      0.823      0.541           0.658

Đọc bảng này cho đúng — nó KHÔNG nói "model kém hơn đa giác":

  * Hai hàng mắt: precision 0.994–0.998. Mask mắt của model nằm GỌN trong đa giác, và chỉ chiếm
    2/3 diện tích đa giác. Nghĩa là đa giác landmark to hơn con mắt thật khoảng một nửa. Không có
    ai sai ở đây: đa giác là viền mí, model là con mắt. Phần chênh là DA MÍ.
  * Hai hàng mày: precision 0.74–0.82 — thấp hơn hẳn, và đây là chỗ duy nhất model thò ra NGOÀI
    đa giác. `landmarks._outline` đã siết đa giác mày về topology thật (bỏ bao lồi, vốn phình
    13–18%), nên đa giác giờ ôm sát phần thân mày, còn model thì tính cả ĐUÔI MÀY và những sợi
    lẻ. Với `masks.skin()` thì model ĐÚNG hơn: làm mịn vào đuôi mày cũng làm nhoè sợi mày y như
    làm mịn vào thân.

Và đây là con số đáng giá nhất trong cả file. Phần diện tích NẰM TRONG các đa giác landmark mà
model nói LÀ DA — tức phần da lành bị bước trừ hiện tại xoá oan — tính theo % diện tích FACE_OVAL:

        1.28%   1.73%   2.00%   2.67%

1.3–2.7% khuôn mặt đang bị loại khỏi mọi phép làm mịn, dodge/burn và đều màu. Và nó không rải đều:
nó là vành da SÁT quanh mắt và quanh mày — đúng chỗ có quầng thâm và nếp mí, tức đúng chỗ người
sửa ảnh cần đụng vào nhất. Đó là lý do bước 2 của tích hợp không phải "cho đẹp".

=================================================================================================
HỢP ĐỒNG ĐỘ PHÂN GIẢI — ĐO, KHÔNG HỨA
=================================================================================================
Người dùng duyệt ở proxy 1600px rồi xuất ở 5464×8192. Tính alpha ở cả hai khổ, thu bản 8192 về
1600 rồi so. Bốn ảnh mẫu, `guide` là ảnh của chính khổ đó:

        nhóm lớp        mean|Δ|      p99|Δ|     max|Δ|     IoU@0.5
        da              ≤ 0.00083    ≤ 0.0232   ≤ 0.167    ≥ 0.9952
        6 bộ phận       ≤ 0.00029    ≤ 0.0088   ≤ 0.176    ≥ 0.9850
        riêng môi       ≤ 0.00009    ≤ 0.0004   ≤ 0.085    ≥ 0.9897

Ngưỡng chấp nhận được là p99|Δ| ≤ 0.03, kế thừa nguyên văn từ `segment.py` cùng với lý do (alpha
là hệ số nhân của một hiệu ứng đã bị `amount` nhân thêm lần nữa; 0.03 trên 1% pixel xấu nhất, ở
những pixel nằm ngay trên biên, là dưới nửa bậc lượng tử 8-bit sau `blend()`). `segment.py` đạt
mean ≤ 0.00085 / p99 ≤ 0.0241 / IoU ≥ 0.9950 — hai module ngang nhau, đúng như phải thế, vì cả
hai đóng hợp đồng bằng cùng một cơ chế.

`max|Δ|` 0.17 nghe to nhưng nó là MỘT pixel: chỗ luma 8192 có một sợi tóc mà luma 1600 không có,
và bám vào sợi tóc đó chính là việc mình thuê guided filter làm. Cột p99 mới là cột phải nhìn.

Điều kiện tiên quyết của cả bảng trên: lưới làm việc của proxy và của bản gốc phải TRÙNG NHAU.
Đo được: cả hai đều ra 672×1024 trên cả bốn ảnh. Đó là việc của `_fit_grid` và lượng tử 32.

=================================================================================================
TRÁI VÀ PHẢI CỦA EASYPORTRAIT NGƯỢC VỚI TRÁI VÀ PHẢI CỦA ENGINE
=================================================================================================
Đây là cái bẫy tích hợp thật sự của file này, và nó im lặng — hai bên mặt trông na ná nhau.

EasyPortrait đặt tên theo NGƯỜI XEM: "left eye" là con mắt ở phía trái KHUNG HÌNH.
`landmarks.Face.regions` đặt tên theo NGƯỜI ĐƯỢC CHỤP: `eye_l` là mắt trái CỦA MẪU, nằm ở phía
PHẢI khung hình. Hai quy ước ngược nhau. Đo trên bốn ảnh mẫu (IoU của lớp model với đa giác):

        lớp 4 "left eye"   ↔ regions["eye_r"]   IoU 0.707 – 0.829   (với eye_l: 0.000)
        lớp 5 "right eye"  ↔ regions["eye_l"]   IoU 0.658 – 0.882   (với eye_r: 0.000)
        lớp 2 "left brow"  ↔ regions["brow_r"]  IoU 0.476 – 0.503   (với brow_l: 0.000)
        lớp 3 "right brow" ↔ regions["brow_l"]  IoU 0.388 – 0.486   (với brow_r: 0.000)

0.000 ở cột sai không phải trùng hợp: hai bên mặt rời nhau nên ghép nhầm cho giao bằng rỗng. Đây
là dấu hiệu rõ ràng nhất có thể có, và nó cũng là cách phát hiện nếu sau này có ai đảo lại.

Hằng số `BROW_L/BROW_R/EYE_L/EYE_R` dưới đây đã ĐỔI BÊN sẵn, tức chúng theo quy ước CỦA ENGINE.
Nhưng đó vẫn là một hằng số, nên có thêm `FaceField.side_map(face)`: nó đo lại từ CHÍNH tấm ảnh
đang xử lý (so hoành độ trọng tâm của hai mặt phẳng với hoành độ hai mống mắt) và trả về ánh xạ
đúng cho tấm đó. Ảnh xoay 180°, ảnh chụp qua gương, hay một checkpoint sau này đổi quy ước — cả
ba đều đi qua `side_map` mà không cần sửa hằng số.

Với `masks.skin()` thì chuyện này KHÔNG quan trọng: nó trừ CẢ HAI mắt và CẢ HAI mày. Chỉ quan
trọng khi có ai đó làm slider cho riêng một bên.

=================================================================================================
HỎNG THÌ LÙI, KHÔNG BAO GIỜ NÉM LỖI
=================================================================================================
Y như `segment.py`: thiếu file model, thiếu onnxruntime, ảnh rỗng, ảnh một kênh, ORT đổi API —
tất cả ra `None`, và người gọi lùi về `segment.py` rồi lùi tiếp về mask hình học. `None` chứ không
phải mảng 0, vì mảng 0 là một câu trả lời SAI mà người gọi không phân biệt được với "không có da".

`onnxruntime` LÀ PHỤ THUỘC MỀM — về mặt MÃ (import trong `try`, hỏng thì `None`). Về mặt ĐÓNG GÓI thì
nó CÓ MẶT: `app/dong-goi-python.sh` ghim `onnxruntime 1.19.2` từ 18/08, và bản cài 2.0 mang nó trong
`.venv` cùng `models/segformer-fp-1024.onnx` (kiểm 19/09: `is_available()` = True trên cây dev lẫn gói).
Câu cũ «nó chưa nằm trong `engine/.venv`» là của lần bàn giao đầu và đã sai từ 18/08.

⚠️ «Người gọi lùi về mask hình học» KHÔNG đúng cho mọi người gọi. `makeup.teeth_mask` CỐ Ý không lùi:
`parse is None` ⇒ mặt nạ RỖNG, vì `mouth_inner` là CẢ khoang miệng và làm sáng nó là lỗi bị cấm — tức
thiếu model thì «Làm trắng răng» CÂM HOÀN TOÀN chứ không yếu đi. Cửa che khuất mắt của makeup thì đọc
selfie-segmenter, không phải file này. Ba kiểu hỏng của ba model: `docs/PHAT-HANH.md` §2.
"""

from __future__ import annotations

import threading
from dataclasses import dataclass
from pathlib import Path

import cv2
import numpy as np

from . import nha_model

# HAI HẰNG SỐ NÀY LÀ HỢP ĐỒNG DÙNG CHUNG, KHÔNG PHẢI TIỆN TAY IMPORT.
#
# `COEF_LONG_EDGE` là khổ lưới tính hệ số guided filter. Nếu `segment.py` dùng 1024 mà file này
# dùng số khác thì hai họ mask sẽ có biên mềm khác nhau TRÊN CÙNG MỘT TẤM ẢNH — người dùng thấy
# vùng da và vùng môi "bắt cạnh" khác nhau ở cùng một chỗ. Nên nó phải là MỘT con số, ở MỘT chỗ.
# Import thẳng chứ không `getattr(..., mặc định)`: hằng số biến mất nghĩa là hợp đồng đã đổi, và
# lúc đó vỡ ồn ào lúc import tốt hơn là lặng lẽ chạy bằng một con số cũ.
from .segment import COEF_LONG_EDGE, EDGE_EPS

MODEL = Path(__file__).resolve().parent.parent / "models" / "segformer-fp-1024.onnx"

# ── Nhãn lớp ────────────────────────────────────────────────────────────────────────────────
#: Chỉ số THÔ của EasyPortrait, giữ nguyên tên gốc của bộ dữ liệu để đối chiếu với checkpoint.
#: KHÔNG dùng trực tiếp ở nơi khác — "left" ở đây là trái của NGƯỜI XEM.
EP_BACKGROUND, EP_SKIN, EP_LEFT_BROW, EP_RIGHT_BROW = 0, 1, 2, 3
EP_LEFT_EYE, EP_RIGHT_EYE, EP_LIPS, EP_TEETH = 4, 5, 6, 7

#: Tên theo QUY ƯỚC CỦA ENGINE (`landmarks.Face.regions`) — trái là trái CỦA MẪU. Đã đổi bên.
#: Xem mục "TRÁI VÀ PHẢI" ở đầu file: ghép nhầm cho IoU đúng bằng 0.000, không phải "hơi lệch".
BACKGROUND, SKIN, TEETH, LIPS = EP_BACKGROUND, EP_SKIN, EP_TEETH, EP_LIPS
BROW_L, BROW_R = EP_RIGHT_BROW, EP_LEFT_BROW
EYE_L, EYE_R = EP_RIGHT_EYE, EP_LEFT_EYE

#: Ánh xạ sang đúng những khoá mà `masks.skin()` đang lặp qua. Nhờ nó, bước tích hợp là đổi
#: nguồn của cùng một vòng lặp chứ không phải viết lại vòng lặp.
REGION_CLASS = {"brow_l": BROW_L, "brow_r": BROW_R,
                "eye_l": EYE_L, "eye_r": EYE_R, "lips": LIPS}

#: Mọi thứ trên mặt KHÔNG phải da — đúng tập hợp mà `masks.skin()` đang trừ bằng đa giác, cộng
#: thêm răng (miệng hé thì răng lộ ra, và làm mịn vào răng cũng xấu y như làm mịn vào môi).
FEATURES = (BROW_L, BROW_R, EYE_L, EYE_R, LIPS, TEETH)

# ── Lưới làm việc ───────────────────────────────────────────────────────────────────────────
#: Cạnh dài CỐ ĐỊNH của lưới chạy model. Xem mục "LƯỚI LÀM VIỆC 1024" ở đầu file — con số này
#: là khổ HUẤN LUYỆN của checkpoint, lấy từ `meta['config']`, không phải kết quả dò trên ảnh mẫu.
WORK_LONG_EDGE = 1024

#: Lượng tử của cạnh ngắn. 32 = tổng sải bước của backbone, và là điều kiện để conv nén key/value
#: của stage 0 (kernel = stride = 8, chạy ở H/4) không cắt cụt phần dư. Xem đầu file.
WORK_QUANTUM = 32

#: Kéo giãn hậu nghiệm → alpha. MẶC ĐỊNH LÀ KHÔNG LÀM GÌ, và đó là kết luận của số đo (mục
#: "KHÔNG KÉO GIÃN HẬU NGHIỆM"): softmax của model này bão hoà hẳn về 0 và 1, còn kéo giãn thì
#: làm entropy vị trí biên tụt 0.999 → 0.995.
CONF_LO, CONF_HI = 0.0, 1.0

#: Bán kính guided filter — TỈ LỆ so với cạnh dài của khổ người gọi, không bao giờ là số pixel.
#:
#: SUY RA TỪ `segment.EDGE_RADIUS_LONG = 0.004`, KHÔNG PHẢI DÒ LẠI. Lập luận ở `segment.py` là:
#: bán kính phải bằng ĐỘ BẤT ĐỊNH CỦA BIÊN, mà độ bất định đó tính theo Ô LƯỚI LÀM VIỆC —
#: 0.004 × 512 = 2.05 ô. Lưới ở đây mịn gấp đôi (1024), nên vẫn 2 ô nhưng mỗi ô chỉ còn một nửa
#: ảnh: 2.05 / 1024 = 0.0020. Cùng một đại lượng vật lý, lưới khác nên con số khác.
#:
#: Kiểm lại bằng ĐO, ở khổ gốc 5464×8192, eps = 1e-3, lớp da. `E` = mức bám cạnh thật
#: (Σ|∇α|·|∇I| / Σ|∇α|), `leak` = alpha trung bình ở vùng cách biên của model ≥ 3 ô lưới ra phía
#: ngoài — tức chỗ model chắc chắn nói "không phải da":
#:      bán kính            E, bốn ảnh                    leak(max)
#:      raw (không lọc)     0.139 0.158 0.153 0.190        0.00108
#:      0.001 ( 8 px)       0.248 0.312 0.268 0.398        0.00127
#:      0.002 (16 px)       0.290 0.355 0.310 0.446        0.00165   ← chọn
#:      0.004 (33 px)       0.317 0.379 0.337 0.462        0.00295
#:      0.008 (66 px)       0.326 0.379 0.337 0.462        0.00472
#: Cùng hình dạng như bảng của `segment.py`: bật lọc lên là E gấp 1.8–2.3 lần, sau đó lãi mỏng
#: dần còn `leak` thì tăng đều. 0.002 lấy 81–94% của E cực đại, với phần leak THÊM so với raw chỉ
#: là +0.00057 — bằng một phần ba của 0.004 (+0.00187).
#:
#: Vì sao leak KHÔNG bằng 0 như bảng của `segment.py`, nói cho rõ kẻo tưởng là hồi quy: "3 ô lưới"
#: ở đây là 3 × 8 px = 24 px (lưới 1024 trên cạnh 8192), còn ở `segment.py` là 3 × 16 px = 48 px.
#: Vùng "chắc chắn không phải da" của mình bắt đầu gần biên hơn hai lần, nên nó vốn đã dính sẵn
#: một phần dải chuyển tiếp — thấy ngay ở hàng `raw`, vốn chưa lọc gì mà đã 0.00108. Cột đáng đọc
#: là mức TĂNG theo bán kính, không phải giá trị tuyệt đối.
EDGE_RADIUS_LONG = 0.002

#: TRẦN theo IPD — chốt chặn cho ảnh có khuôn mặt NHỎ, y hệt `segment.EDGE_RADIUS_IPD_MAX` và vì
#: đúng lý do đó: ảnh toàn thân hay ảnh nhóm thì 0.002 cạnh dài có thể là 10% bề rộng khuôn mặt,
#: và bộ lọc sẽ trộn cánh mũi với má. Giữ bán kính không vượt 3% IPD — bằng NỬA trần của
#: `segment.py`, vì bán kính chính ở đây cũng chỉ bằng nửa. Cùng tỉ lệ ⇒ CÙNG điểm bắt đầu có tác
#: dụng: khi IPD < 6.7% cạnh dài. Hai module chuyển sang chế độ "mặt nhỏ" ở cùng một chỗ, và đó là
#: điều mong muốn — không thì cùng một tấm ảnh sẽ có hai họ mask xử sự khác nhau.
#:
#: Bốn ảnh mẫu KHÔNG chạm trần (IPD 11.4–20.8% cạnh dài ⇒ trần 0.0034–0.0063, so với 0.002 đang
#: dùng). Nó chỉ bắt đầu cắn khi khuôn mặt nhỏ hơn ba lần so với bốn ảnh đó.
EDGE_RADIUS_IPD_MAX = 0.03


# --------------------------------------------------------------------------------------
# Phiên onnxruntime — nạp một lần, dùng lại
# --------------------------------------------------------------------------------------

_lock = threading.Lock()
_infer_lock = threading.Lock()
_session = None
_load_failed = False


def _get_session():
    """
    Dựng `InferenceSession` một lần. Cùng khuôn với `segment._get_segmenter` và
    `landmarks._get_detector` — ba cái giải cùng một bài toán nên phải trông giống nhau.

    KHÔNG NÉM khi thiếu model hoặc thiếu onnxruntime: thiếu thì vẫn còn `segment.py`, rồi còn
    mask hình học. Cờ `_load_failed` để lần gọi sau không trả lại chi phí dựng đồ thị chỉ để
    thất bại y hệt.
    """
    global _session, _load_failed
    if _session is None and not _load_failed:
        with _lock:
            if _session is None and not _load_failed:
                try:
                    import onnxruntime as ort

                    if not MODEL.exists():
                        raise FileNotFoundError(f"Thiếu model phân vùng mặt: {MODEL}")
                    so = ort.SessionOptions()
                    so.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_ALL
                    # Chỉ CPU. Model chạy MỘT LẦN mỗi ảnh (xem `MaskCache.field`), nên phần
                    # thắng của GPU không bù nổi rủi ro về driver trên máy người dùng — và
                    # `bootstrap.py` sẽ phải tải thêm một provider cho từng nền tảng.
                    # Bytes chứ không phải đường dẫn — cùng lý do V2 (landmarks.py): thư mục
                    # cài có dấu tiếng Việt trên Windows làm mở file trượt ở tầng C.
                    _session = ort.InferenceSession(MODEL.read_bytes(), so,
                                                    providers=["CPUExecutionProvider"])
                except Exception:
                    _load_failed = True
                    _session = None
    return _session


def is_available() -> bool:
    """
    Có dùng được không. Rẻ — chỉ hỏi hệ thống file và một lần `import`, không dựng đồ thị.

    Kiểm CẢ onnxruntime, không chỉ file model: một môi trường thiếu onnxruntime (venv dựng tay, sân
    CI tối giản) thì "file có mặt" không đủ để kết luận chạy được — dù venv đóng gói có sẵn nó từ 18/08.
    Sau một lần nạp hỏng thì trả False vĩnh viễn
    (đến khi `reset()`), để người gọi đi thẳng đường lùi thay vì thử lại mỗi ảnh.
    """
    if _load_failed or not MODEL.exists():
        return False
    try:
        import onnxruntime  # noqa: F401
        return True
    except Exception:
        return False


def reset() -> None:
    """
    Quên phiên đã nạp và cờ hỏng.

    Có mặt vì `bootstrap.py` tải model lúc chạy: một tiến trình khởi động khi chưa có model sẽ
    kẹt ở `is_available() == False` cho tới khi khởi động lại, dù file đã về từ lâu. Cùng lý do
    với `segment.reset()`.
    """
    global _session, _load_failed
    with _lock:
        _session = None
        _load_failed = False


# --------------------------------------------------------------------------------------
# Tiện ích nội bộ
# --------------------------------------------------------------------------------------


def _fit_grid(img: np.ndarray, long_edge: int = WORK_LONG_EDGE,
              quantum: int = WORK_QUANTUM) -> np.ndarray:
    """
    Đưa về lưới làm việc CỐ ĐỊNH: cạnh dài đúng `long_edge`, cạnh ngắn làm tròn về bội số
    `quantum`, GIỮ NGUYÊN tỉ lệ khung hình (gần đúng tới một bội số).

    Đây là điều 1 của hợp đồng độ phân giải, chép nguyên tinh thần từ `segment._fit_long_edge`.
    Khác một chỗ: lượng tử 32 thay vì 8, và lý do là conv nén key/value của SegFormer chứ không
    phải chuyện làm tròn — xem mục "LƯỚI LÀM VIỆC" ở đầu file.

    Phóng TO cũng làm, không bỏ qua: ảnh nhỏ hơn lưới làm việc mà cho ăn nguyên bản thì model
    chạy ở một khổ khác, và hợp đồng "luôn cùng một khổ" gãy ngay ở trường hợp đầu tiên.
    """
    h, w = img.shape[:2]
    s = float(long_edge) / max(h, w)
    short = max(quantum, int(round(min(h, w) * s / quantum)) * quantum)
    tw, th = (long_edge, short) if w >= h else (short, long_edge)
    if (tw, th) == (w, h):
        return img
    return cv2.resize(img, (tw, th),
                      interpolation=cv2.INTER_AREA if s < 1.0 else cv2.INTER_LINEAR)


def _as_f32_rgb_nchw(bgr: np.ndarray) -> np.ndarray:
    """
    BGR uint8 hoặc float 0..1 → float32 RGB NCHW thang 0..255, liên tục trong bộ nhớ.

    THANG 0..255 CHỨ KHÔNG PHẢI 0..1, và KHÔNG chuẩn hoá ở đây: mean/std của EasyPortrait
    (143.55/132.97/126.95, 60.26/60.33/59.31) đã được NHÉT VÀO GRAPH lúc chuyển đổi. Xem
    `bench/convert_easyportrait.py` — ba hằng số đó là thứ dễ chép sai nhất và chép sai thì
    không ném lỗi, chỉ ra một mask tệ hơn. Để chúng ở trong file `.onnx` thì không ai chép được.

    NaN/inf BỊ DIỆT Ở ĐÂY, và chỗ này nghiêm trọng hơn hẳn `_luma`. ĐO ĐƯỢC: cho một ảnh float
    có ~10% pixel NaN vào thì **100%** mặt phẳng xác suất trả về là NaN — không phải 10%.
    Lý do nằm ở kiến trúc: attention của SegFormer là TOÀN CỤC, mọi token nhìn thấy mọi key, nên
    một pixel hỏng lan ra cả ảnh ngay ở stage đầu. Một model thuần tích chập chỉ lan trong bán
    kính kernel; cái này thì không có bán kính.

    Và nó hỏng ÂM THẦM: `parse()` vẫn trả về một `FaceField` trông bình thường, `alpha()` vẫn trả
    một mảng đúng khổ, rồi NaN đi thẳng vào từng phép trộn của pipeline. Ảnh EXR/TIFF float, hoặc
    một phép chia cho 0 ở bước xử lý phía trên, là đủ để tạo ra nó.
    """
    if bgr.ndim == 2:
        bgr = cv2.cvtColor(bgr, cv2.COLOR_GRAY2BGR)
    elif bgr.ndim == 3 and bgr.shape[2] == 4:
        bgr = bgr[..., :3]
    if bgr.dtype == np.uint8:
        rgb = bgr[..., ::-1].astype(np.float32)
    else:
        rgb = bgr[..., ::-1].astype(np.float32)
        if not np.isfinite(rgb).all():
            rgb = np.nan_to_num(rgb, nan=0.0, posinf=1.0, neginf=0.0)
        rgb = np.clip(rgb * 255.0, 0.0, 255.0)
    return np.ascontiguousarray(rgb.transpose(2, 0, 1)[None])


def _smoothstep(x: np.ndarray) -> np.ndarray:
    t = np.clip(x, 0.0, 1.0)
    return (t * t * (3.0 - 2.0 * t)).astype(np.float32)


def _stretch(conf: np.ndarray, lo: float, hi: float) -> np.ndarray:
    """
    Hậu nghiệm → alpha. `lo, hi = 0, 1` (mặc định) là ĐƯỜNG THẲNG, không phải smoothstep.

    Đây là chỗ khác `segment._stretch` một cách có chủ ý. `segment.py` LUÔN chạy smoothstep vì
    softmax của mediapipe cần nắn. Ở đây softmax đã bão hoà sẵn (p50 trong = 1.0000, p50 ngoài =
    0.0000), nên smoothstep chỉ còn tác dụng làm dốc sườn ở giữa — tức làm mất chính phần thông
    tin dưới-ô mà cả file này dựng lên để giữ (entropy 0.999 → 0.995, đo ở đầu file).

    Khi người gọi ĐẶT lo/hi khác thì mới nắn, và lúc đó dùng smoothstep y hệt `segment.py` để hai
    module cho ra cùng một hình dạng biên.
    """
    if lo <= 0.0 and hi >= 1.0:
        return np.clip(conf, 0.0, 1.0).astype(np.float32, copy=False)
    return _smoothstep((conf - lo) / max(hi - lo, 1e-6))


def _luma(guide) -> np.ndarray | None:
    """
    Ảnh dẫn đường → luma float32 thang 0..1, liên tục trong bộ nhớ. `None` nếu không dùng được.

    Chép từ `segment._luma`, kể cả hai lớp phòng thủ mà file đó phải trả giá mới có — và chép
    thay vì import vì đó là một hàm riêng tư của module người khác sở hữu, còn đây là 15 dòng:

      * TRẢ None CHỨ KHÔNG NÉM. Gọi thẳng `cv2.cvtColor` trước khi kiểm kích thước làm mảng rỗng
        / mảng 1 chiều / số kênh lạ ném `cv2.error` trên đúng đường mà `masks.skin` gọi.
        `masks.skin` có `try/except` nên app không chết, nhưng nó sẽ ÂM THẦM lùi về mask cũ.
      * NaN/inf BỊ CHẶN Ở ĐÂY. `_refine` chạy `box(g²) − mean(g)²`; một NaN duy nhất bị box
        filter lan ra cả bán kính kernel và alpha trả về là NaN toàn cục. Ảnh EXR/TIFF float,
        hoặc một phép chia cho 0 ở bước trên, là đủ để tạo ra nó.
    """
    g = np.asarray(guide)
    if g.size == 0 or g.ndim not in (2, 3):
        return None
    if g.ndim == 3:
        if g.shape[2] == 4:
            g = g[..., :3]
        elif g.shape[2] == 1:
            g = g[..., 0]
        if g.ndim == 3 and g.shape[2] != 3:
            return None
    if g.ndim == 3:
        g = cv2.cvtColor(np.ascontiguousarray(g), cv2.COLOR_BGR2GRAY)
    if g.dtype == np.uint8:
        g = g.astype(np.float32) / 255.0
    elif g.dtype != np.float32:
        g = g.astype(np.float32)
    if not np.isfinite(g).all():
        g = np.nan_to_num(g, nan=0.0, posinf=1.0, neginf=0.0)
    return np.ascontiguousarray(g)


def _coef_grid(h: int, w: int) -> tuple:
    """Khổ lưới hệ số guided filter cho khung (h, w). `COEF_LONG_EDGE` import từ `segment`."""
    long_edge = max(h, w)
    c = min(COEF_LONG_EDGE, long_edge)
    scale = float(c) / long_edge
    return max(8, int(round(w * scale))), max(8, int(round(h * scale))), c


def _refine(conf: np.ndarray, guide: np.ndarray, radius_ratio: float, eps: float,
            lo: float, hi: float) -> np.ndarray:
    """
    Alpha ở khổ của `guide`, biên bám cạnh thật — guided filter (He et al. 2010), bản nhanh
    (He & Sun 2015) với LƯỚI HỆ SỐ CỐ ĐỊNH.

        conf ─phóng lên─┐
                        ├─► a, b (lưới 1024) ─phóng lên khổ người gọi─► q = a·I + b
        I ────thu về────┘         ▲                                          ▲
                    giống hệt nhau ở preview và export        luma nét của CHÍNH khổ đó

    Đây là bản sao gần như nguyên văn `segment._refine`, và việc SAO CHÉP thay vì import là một
    lựa chọn, không phải lười. `segment._refine` gọi `segment._stretch` BÊN TRONG, với hằng số
    0.08/0.92 gắn cứng. Model này không được kéo giãn (đo ở đầu file), nên dùng lại nó là nhận
    một phép nắn mình vừa chứng minh là có hại. Ba lựa chọn: bù trừ trước khi gọi (mong manh),
    xin đổi chữ ký của file người khác đang sửa (không được), hoặc chép 25 dòng và nói rõ. Chọn
    cái thứ ba. `COEF_LONG_EDGE` thì VẪN import, vì nó là hằng số hợp đồng dùng chung.

    `radius_ratio` là tỉ lệ so với CẠNH DÀI CỦA KHỔ NGƯỜI GỌI, và `_refine` đổi nó sang pixel của
    lưới hệ số CỐ ĐỊNH — nên cùng một ảnh ở 1600px và 5464px cho ra CÙNG một bán kính nguyên. Đây
    là chỗ hợp đồng độ phân giải thật sự được đóng lại.
    """
    h, w = guide.shape[:2]
    cw, ch, c = _coef_grid(h, w)

    g_small = cv2.resize(guide, (cw, ch),
                         interpolation=cv2.INTER_AREA if cw < w else cv2.INTER_LINEAR)
    # Nội suy hậu nghiệm TRƯỚC, kéo giãn SAU (nếu có kéo giãn). Ngược lại là làm dốc sườn rồi mới
    # nội suy, và nội suy tuyến tính một sườn dốc thì để lại vết gấp theo lưới làm việc.
    p_small = _stretch(cv2.resize(conf, (cw, ch), interpolation=cv2.INTER_LINEAR), lo, hi)

    # Sàn 1 để ảnh bé không rơi vào kernel 1×1 (guided filter suy biến thành phép đồng nhất).
    r = max(1, int(round(radius_ratio * c)))
    k = (2 * r + 1, 2 * r + 1)

    def box(a: np.ndarray) -> np.ndarray:
        return cv2.boxFilter(a, -1, k, borderType=cv2.BORDER_REPLICATE)

    mean_g = box(g_small)
    mean_p = box(p_small)
    var_g = box(g_small * g_small) - mean_g * mean_g
    cov = box(g_small * p_small) - mean_g * mean_p

    a = cov / (var_g + eps)
    b = mean_p - a * mean_g

    a_up = cv2.resize(box(a), (w, h), interpolation=cv2.INTER_LINEAR)
    b_up = cv2.resize(box(b), (w, h), interpolation=cv2.INTER_LINEAR)
    out = cv2.multiply(a_up, guide)
    cv2.add(out, b_up, dst=out)
    return np.clip(out, 0.0, 1.0, out=out)


# --------------------------------------------------------------------------------------
# Trường xác suất ở toạ độ chuẩn hoá
# --------------------------------------------------------------------------------------


@dataclass(frozen=True)
class FaceField:
    """
    Kết quả phân vùng ở LƯỚI LÀM VIỆC CỐ ĐỊNH — dạng "toạ độ chuẩn hoá" của mask, y như
    `segment.SkinField`.

    `prob` là hậu nghiệm softmax THÔ, chưa kéo giãn, đủ cả 8 lớp và cộng lại đúng 1.0 theo trục
    lớp. Giữ thô vì mỗi người gọi cần một tổ hợp lớp khác nhau, mà nắn hai lần thì méo.

    Đối tượng này là thứ ĐÁNG CACHE: 418–701 ms mỗi ảnh, không phụ thuộc slider, không phụ thuộc
    khổ người gọi. Một `MaskCache` giữ một cái rồi gọi `alpha()` bao nhiêu lần cũng được.

    CHI PHÍ BỘ NHỚ nói ra cho sòng phẳng: 8 × 1024 × 672 × 4 B ≈ 22 MB, so với 2 MB của
    `SkinField`. Nó nhỏ bên cạnh chính tấm ảnh 45 MP float32 (537 MB) mà pipeline vẫn đang giữ,
    nhưng nếu sau này cache nhiều ảnh cùng lúc thì đây là chỗ phải nhìn lại đầu tiên.

    Lưới này KHÔNG mang ý nghĩa pixel của ảnh gốc. `alpha()` trải toàn bộ nó lên toàn bộ khung
    của người gọi, nên nó tương đương một hàm trên [0,1]×[0,1].
    """

    prob: np.ndarray        # (8, h, w) float32 — hậu nghiệm softmax, thứ tự lớp THÔ EasyPortrait
    src_shape: tuple        # (H, W) của ảnh đã sinh ra trường này — chỉ để chẩn đoán

    @property
    def coverage(self) -> float:
        """
        Tỉ lệ diện tích được model coi là da (ngưỡng 0.5). Bốn ảnh mẫu cho 0.096 – 0.294.

        Người gọi dùng nó để quyết định có tin hay không. LƯU Ý nó KHÔNG so được trực tiếp với
        `SkinField.coverage`: lớp này gồm cả cổ, ngực, tay (xem đầu file) nhưng đã TRỪ mắt/mày/
        môi, còn lớp kia thì ngược lại ở cả hai điểm.
        """
        return float((self.prob[SKIN] > 0.5).mean())

    def plane(self, *classes: int) -> np.ndarray:
        """
        Hậu nghiệm THÔ của một hoặc nhiều lớp, VẪN ở lưới làm việc. Nhiều lớp thì cộng.

        Cộng là đúng chứ không phải xấp xỉ: 8 lớp là một softmax, chúng loại trừ nhau và cộng
        lại đúng 1.0, nên xác suất "thuộc một trong các lớp này" đúng bằng tổng. `clip` chỉ để
        chặn sai số float32 tích luỹ khi cộng 6 mặt phẳng.

        MỘT LỚP thì trả về VIEW vào mảng đã cache, không phải bản sao — đừng ghi đè lên nó. Người
        gọi bình thường không thấy điều này vì `alpha()` luôn `resize` trước khi đụng tới.
        """
        if not classes:
            raise ValueError("cần ít nhất một lớp")
        if len(classes) == 1:
            return self.prob[classes[0]]
        # `sum(generator)` chứ không phải `self.prob[list(classes)].sum(0)`: bản kia lập chỉ mục
        # kiểu fancy nên chép ra một mảng 6×1024×672 (16 MB) chỉ để cộng rồi vứt.
        acc = self.prob[classes[0]].copy()
        for c in classes[1:]:
            acc += self.prob[c]
        return np.clip(acc, 0.0, 1.0, out=acc)

    def side_map(self, face) -> dict:
        """
        Ánh xạ khoá vùng của engine → chỉ số lớp, ĐO TỪ CHÍNH TẤM ẢNH NÀY thay vì tin hằng số.

        Vì sao cần: `BROW_L`/`EYE_L`… ở trên đã đổi bên theo quy ước của EasyPortrait, nhưng đó
        vẫn là một hằng số suy từ quy ước đặt tên của một bộ dữ liệu. Ảnh chụp qua gương, ảnh bị
        xoay 180°, hay một checkpoint sau này đổi quy ước — cả ba làm hằng số đó sai. Ở đây thì
        so hoành độ trọng tâm của hai mặt phẳng với hoành độ hai mống mắt THẬT của tấm ảnh, nên
        nó tự đúng.

        `face` là một `landmarks.Face`. Không quyết được (một bên bị che, mặt nghiêng gắt, không
        đủ điểm ảnh trên 0.5) thì trả hằng số mặc định — suy giảm, không hỏng.

        SO THỨ TỰ, KHÔNG SO KHOẢNG CÁCH. Chỉ cần biết "mống mắt trái của mẫu nằm bên phải hay bên
        trái trong khung", và "trọng tâm lớp nào lớn hơn" — cả hai đều bất biến qua mọi phép co
        giãn dương. Nhờ vậy hàm này KHÔNG cần biết `face` được dò ở khổ nào: bản trước quy đổi
        toạ độ qua `src_shape` và sẽ sai lặng lẽ nếu ai đó `parse()` ảnh gốc nhưng `detect()` trên
        proxy — một cách dùng hoàn toàn hợp lý mà không có gì ngăn được.
        """
        out = dict(REGION_CLASS)
        try:
            xl, xr = float(face.eye_l[0]), float(face.eye_r[0])
            if not np.isfinite(xl) or not np.isfinite(xr) or xl == xr:
                return out
            subject_left_is_right_of_frame = xl > xr
            w = self.prob.shape[2]
            for a, b, key in ((EP_LEFT_EYE, EP_RIGHT_EYE, "eye"),
                              (EP_LEFT_BROW, EP_RIGHT_BROW, "brow")):
                ca, cb = self._centroid_x(a), self._centroid_x(b)
                # Sàn 1% bề rộng: mặt nghiêng gắt làm hai bên chồng lên nhau và thứ tự trọng tâm
                # thành ngẫu nhiên. Lúc đó thà giữ hằng số còn hơn đảo bên theo nhiễu.
                if ca is None or cb is None or abs(ca - cb) < 0.01 * w:
                    continue
                bigger_x = a if ca > cb else b
                left_cls = bigger_x if subject_left_is_right_of_frame else (
                    b if bigger_x == a else a)
                out[f"{key}_l"] = left_cls
                out[f"{key}_r"] = b if left_cls == a else a
        except Exception:
            return dict(REGION_CLASS)
        return out

    def _centroid_x(self, cls: int):
        """Hoành độ trọng tâm của một lớp, có trọng số bằng xác suất. `None` nếu lớp gần như vắng."""
        p = self.prob[cls]
        tot = float(p.sum())
        if tot < 1.0:                       # gần như không có điểm ảnh nào của lớp này
            return None
        return float((p.sum(axis=0) * np.arange(p.shape[1], dtype=np.float32)).sum() / tot)

    def _keep_near(self, near) -> np.ndarray | None:
        """
        Mặt nạ "giữ lại đúng khuôn mặt đang xét" khi ảnh có nhiều người. `None` nghĩa là giữ tất.

        Thành phần liên thông tính trên HỢP CỦA MỌI LỚP KHÔNG PHẢI NỀN, không phải trên riêng lớp
        da — và đây là chỗ phải khác `segment._selected`. Lớp `skin` ở model này ĐÃ TRỪ mắt và
        môi, nên nó là một vùng THỦNG LỖ: lấy thành phần liên thông của riêng nó thì hai con mắt
        và cái miệng rơi ra ngoài, và mọi mask bộ phận sẽ bị xoá sạch.

        Chọn theo thành phần liên thông chứ không cắt theo hộp: hộp bao quanh mặt này gần như
        luôn liếm vào má người đứng cạnh khi hai người chụm đầu.
        """
        if near is None:
            return None
        h, w = self.prob.shape[1:]
        blob = (1.0 - self.prob[BACKGROUND]) > 0.5
        lab_n, lab = cv2.connectedComponents(blob.astype(np.uint8), connectivity=8)
        if lab_n <= 1:
            return None
        x = int(np.clip(round(near[0] * (w - 1)), 0, w - 1))
        y = int(np.clip(round(near[1] * (h - 1)), 0, h - 1))
        which = int(lab[y, x])
        if which == 0:
            # Điểm neo rơi vào chỗ model cho là nền (mặt nghiêng gắt, kính râm to, tay che). Không
            # có căn cứ chọn thành phần nào — giữ tất, để người gọi cắt theo viền mặt như cũ.
            return None
        keep = (lab == which).astype(np.float32)
        # Làm mềm một pixel lưới làm việc: cắt cứng ở đây rồi phóng lên 5464 là một đường răng cưa
        # dài, đúng thứ cả file này sinh ra để tránh.
        return cv2.GaussianBlur(keep, (3, 3), 0, borderType=cv2.BORDER_REPLICATE)

    def alpha(self, shape: tuple, classes=SKIN, *, guide: np.ndarray | None = None,
              near=None, ipd: float | None = None,
              lo: float = CONF_LO, hi: float = CONF_HI,
              radius_long: float = EDGE_RADIUS_LONG,
              radius_ipd_max: float = EDGE_RADIUS_IPD_MAX,
              eps: float = EDGE_EPS) -> np.ndarray:
        """
        Alpha float32 0..1 ở khổ `shape` = (H, W) của người gọi, cho một lớp hoặc một nhóm lớp.

        `classes` một số nguyên, hoặc một dãy số nguyên (`FEATURES`, `(LIPS, TEETH)`, …).
        `guide`   ảnh ở ĐÚNG khổ đó (BGR hoặc luma, uint8 hoặc float 0..1). Không có thì bỏ bước
                  tinh biên: alpha vẫn ĐÚNG VỊ TRÍ, chỉ mềm theo lưới làm việc.
        `ipd`     khoảng cách hai đồng tử TÍNH BẰNG PIXEL CỦA `shape`. Chỉ dùng làm TRẦN cho bán
                  kính, xem `EDGE_RADIUS_IPD_MAX`. Không có cũng chạy đúng.
        `near`    (u, v) ∈ [0,1]² — chọn riêng một khuôn mặt khi ảnh có nhiều người.

        Gọi NHIỀU lớp trong MỘT lần rẻ hơn nhiều lần gọi một lớp: `_refine` là phần đắt (một box
        filter ở lưới 1024 + một phép nhân-cộng ở khổ gốc), và nó chạy một lần cho cả nhóm. Đó là
        lý do `FEATURES` tồn tại — `masks.skin()` chỉ cần MỘT lần gọi để thay cả năm đa giác.
        """
        # Sàn 1: khổ 0 pixel làm `cv2.resize` ném lỗi, và một tấm ảnh lạ trong lô không được phép
        # làm hỏng cả lô. Mảng 1×1 vô dụng nhưng hợp lệ.
        h, w = max(1, int(shape[0])), max(1, int(shape[1]))
        cls = (classes,) if isinstance(classes, (int, np.integer)) else tuple(classes)
        conf = self.plane(*cls)

        keep = self._keep_near(near)
        if keep is not None:
            conf = conf * keep

        g = _luma(guide) if guide is not None else None
        if g is None:
            return _stretch(cv2.resize(conf, (w, h), interpolation=cv2.INTER_LINEAR), lo, hi)
        if g.shape[:2] != (h, w):
            # Ảnh dẫn đường sai khổ là lỗi của người gọi, nhưng ném lỗi ở đây thì một tấm ảnh lạ
            # làm hỏng cả lô. Đưa về đúng khổ rồi chạy tiếp: kém nét hơn, không sai chỗ.
            g = cv2.resize(g, (w, h), interpolation=cv2.INTER_LINEAR)

        # Bán kính = tỉ lệ so với cạnh dài, có TRẦN theo IPD khi biết khuôn mặt. Cả hai đều là tỉ
        # lệ, nên cùng một ảnh ở 1600px và 5464px cho ra cùng một `ratio` — và `_refine` đổi
        # `ratio` sang pixel của lưới hệ số CỐ ĐỊNH, nên ra cùng một số nguyên.
        long_edge = max(h, w)
        ratio = float(radius_long)
        if ipd and ipd > 0:
            ratio = min(ratio, radius_ipd_max * float(ipd) / long_edge)
        # Trần 0.02: người gọi truyền nhầm một số lớn thì bộ lọc kéo mask sang tận vai, và cách
        # hỏng đó im lặng. Sàn thì `_refine` tự lo bằng `max(1, ...)`.
        ratio = float(np.clip(ratio, 0.0, 0.02))
        return _refine(conf, g, ratio, eps, lo, hi)

    def skin(self, shape: tuple, **kw) -> np.ndarray:
        """Alpha lớp DA. Đã trừ sẵn mắt/mày/môi; VẪN còn cổ, ngực, tay — xem đầu file."""
        return self.alpha(shape, SKIN, **kw)

    def features(self, shape: tuple, **kw) -> np.ndarray:
        """
        Alpha của MỌI bộ phận không phải da: hai mày, hai mắt, môi, răng — trong MỘT mặt phẳng.

        Đây là thứ thay thẳng cho vòng lặp trừ đa giác trong `masks.skin()`. Một lần gọi, một lần
        `_refine`, và biên đến từ model chứ từ 468 mốc.
        """
        return self.alpha(shape, FEATURES, **kw)

    def region(self, shape: tuple, name: str, *, face=None, **kw) -> np.ndarray:
        """
        Alpha một vùng theo ĐÚNG khoá mà `landmarks.Face.regions` dùng: `brow_l`, `brow_r`,
        `eye_l`, `eye_r`, `lips`.

        Truyền `face` thì bên trái/phải được ĐO LẠI từ tấm ảnh này (xem `side_map`); không truyền
        thì dùng hằng số đã đổi bên sẵn. Khoá lạ thì ném `KeyError` — đây là lỗi lập trình, không
        phải dữ liệu xấu, và im lặng trả về mask rỗng sẽ tắt một tính năng mà không ai biết.
        """
        table = self.side_map(face) if face is not None else REGION_CLASS
        return self.alpha(shape, table[name], **kw)


# --------------------------------------------------------------------------------------
# Bề mặt công khai
# --------------------------------------------------------------------------------------


@nha_model.dung("faceparse")
def parse(bgr: np.ndarray) -> FaceField | None:
    """
    Chạy model MỘT LẦN ở lưới làm việc cố định. Trả `FaceField`, hoặc `None` nếu không chạy được
    vì bất cứ lý do gì.

    Đây là phần ĐẮT và phụ thuộc ẢNH: 418–701 ms trên máy dev, không đổi theo khổ đầu vào (vì
    khổ đầu vào luôn bị đưa về `WORK_LONG_EDGE`). Nó thuộc về `MaskCache`/`Session`, không thuộc
    về đường đi của một lần kéo slider.

    KHÔNG NÉM LỖI. Thiếu model, thiếu onnxruntime, ảnh rỗng, ảnh một kênh, ORT đổi API — tất cả
    ra `None`, và người gọi lùi về `segment.py` rồi lùi tiếp về mask hình học.
    """
    if bgr is None or not isinstance(bgr, np.ndarray) or bgr.size == 0 or bgr.ndim < 2:
        return None
    sess = _get_session()
    if sess is None:
        return None
    try:
        x = _as_f32_rgb_nchw(_fit_grid(bgr))
        # Khoá quanh CHÍNH lần suy luận. `InferenceSession.run` an toàn đa luồng theo tài liệu,
        # nhưng hai lần chạy song song ở khổ 1024 là hai lần cấp phát ~200 MB bộ nhớ trung gian
        # trên cùng một máy — và pipeline có thể xử lý nhiều ảnh cùng lúc. Nửa giây một ảnh thì
        # tranh khoá ở đây rẻ hơn nhiều so với rủi ro nuốt hết RAM.
        with _infer_lock:
            out = sess.run(["prob"], {"image": x})[0]

        p = np.asarray(out)
        if p.ndim != 4 or p.shape[1] != 8:
            return None
        # PHÒNG THỦ TẦNG HAI cho NaN. `_as_f32_rgb_nchw` đã dọn đầu vào, nhưng đây là chỗ CUỐI
        # CÙNG còn phân biệt được "mask hỏng" với "không có mask" — qua khỏi đây thì NaN chỉ còn
        # là một mảng float trông bình thường. Trả `None` để người gọi LÙI, thay vì trả một
        # `FaceField` đúng khổ mà mọi phép trộn phía sau sẽ biến thành NaN.
        # `isfinite` trên 5.5 M số mất ~2 ms, một lần mỗi ảnh — rẻ hơn nguyên một lô ảnh hỏng.
        if not np.isfinite(p).all():
            return None
        # `copy=True` CHỨ KHÔNG PHẢI `ascontiguousarray`. Đây là đúng cái bẫy `segment.py` đã
        # dính với `numpy_view()` của mediapipe: `ascontiguousarray` trên mảng vốn đã liên tục và
        # đúng dtype thì KHÔNG sao chép, nó trả về chính mảng cũ. `Session` giữ một field cho
        # preview rồi chạy lại cho export, và field preview biến thành rác — đo được IoU giữa hai
        # mask tụt từ 0.996 xuống 0.000.
        #
        # Nói cho sòng phẳng: với `InferenceSession.run` hiện tại thì ORT trả mảng mới mỗi lần,
        # nên đây là phòng thủ chứ không phải sửa một lỗi đã tái hiện được. Nhưng ORT KHÔNG hứa
        # điều đó trong tài liệu API, `run_with_iobinding` thì dùng lại bộ đệm thật, và cái giá
        # là một lần chép 22 MB cho mỗi ẢNH (không phải mỗi slider). So với một mask hỏng âm thầm
        # thì đây là món rẻ nhất trong file.
        return FaceField(prob=np.array(p[0], dtype=np.float32, copy=True, order="C"),
                         src_shape=tuple(bgr.shape[:2]))
    except Exception:
        return None


def skin_alpha(bgr: np.ndarray, *, guide: np.ndarray | None = None, near=None,
               ipd: float | None = None, refine: bool = True,
               radius_long: float = EDGE_RADIUS_LONG,
               radius_ipd_max: float = EDGE_RADIUS_IPD_MAX,
               eps: float = EDGE_EPS) -> np.ndarray | None:
    """
    Alpha DA float32 0..1 ở đúng khổ của `bgr`. `None` nếu model không dùng được.

    Đường tiện lợi cho người gọi chỉ có một ảnh và không cần cache. Ai gọi nhiều lần trên cùng
    một ảnh thì phải dùng `parse()` một lần rồi `FaceField.alpha()` nhiều lần — nếu không thì trả
    lại nửa giây cho MỖI lần kéo slider, và đó là toàn bộ lý do `MaskCache` tồn tại.
    """
    field = parse(bgr)
    if field is None:
        return None
    return field.alpha(bgr.shape[:2], SKIN,
                       guide=(guide if guide is not None else bgr) if refine else None,
                       near=near, ipd=ipd, radius_long=radius_long,
                       radius_ipd_max=radius_ipd_max, eps=eps)


# Vào sổ nhả-khi-rảnh (HM-AI-13) — dùng lại `reset()` sẵn có, xem `nha_model.py`.
nha_model.khai("faceparse", reset, lambda: _session is not None)
