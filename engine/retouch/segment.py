"""
Tách vùng bằng model — nơi mask da lấy được VỊ TRÍ, thay vì suy ra từ đa giác landmark.

=================================================================================================
VÌ SAO FILE NÀY TỒN TẠI
=================================================================================================
Mask da hiện tại dựng từ FACE_OVAL: 36 điểm landmark nối thành đa giác, giao với một khoảng
YCrCb cố định. Hai chỗ hỏng, và không chỗ nào sửa được bằng cách vặn tham số:

1. FACE_OVAL LÀ XẤP XỈ ĐƯỜNG VIỀN MẶT, KHÔNG PHẢI ĐƯỜNG VIỀN MẶT.
   Ở góc hàm nó cắt vào trong da, ở gò má nó tràn ra nền. Bộ lọc màu KHÔNG chữa được một đường
   biên đặt sai chỗ — nó chỉ đục thêm lỗ vào chỗ đã sai. Muốn biên đúng thì phải có thứ biết
   pixel này là da mặt hay không, chứ không phải suy từ 36 mốc.

2. KHOẢNG YCrCb CỐ ĐỊNH CHỈ ĐÚNG VỚI MỘT TÔNG DA DƯỚI MỘT KIỂU ĐÈN.
   Bốn ảnh mẫu trong repo là MỘT buổi chụp, MỘT người mẫu, MỘT setup đèn. Hiệu chỉnh ngưỡng cho
   vừa bốn ảnh đó rồi tuyên bố xong là tự lừa mình.

   ĐO ĐƯỢC, không phải lo xa. Dịch tông trong Lab trên chính bốn ảnh đó (chỉ đổi màu, giữ nguyên
   texture và bố cục), rồi đo độ phủ trên LÕI khuôn mặt — bên trong oval đã co 0.15 IPD, đã trừ
   mắt/mày/môi, tức phần không ai cãi được là da:

        biến thể              mask cũ (YCrCb)      mask mới (segmenter)
        gốc                   0.963 – 0.974         0.964 – 0.996
        da sẫm  −40 L*        0.967 – 0.974         0.963 – 0.994
        da sáng +15 L*        0.931 – 0.974         0.964 – 0.996
        đèn ám vàng b*+18     0.965 – 0.976         0.964 – 0.996
        đèn ám xanh b*−18     0.251 – 0.284  ◄◄◄    0.964 – 0.997
        da đỏ hơn a*+15       0.893 – 0.939         0.963 – 0.996

   Hàng b*−18 là chỗ mask cũ gãy: mất 72–75% khuôn mặt. Không phải hỏng từ từ mà SẬP, và sập im
   lặng — người dùng chỉ thấy "hôm nay app không làm gì cả". Qua 32 trường hợp (4 ảnh × 8 biến
   thể), mask mới dao động nhiều nhất 0.7 điểm phần trăm so với ảnh gốc của chính nó.

   Bằng chứng tổng hợp yếu hơn bằng chứng thật — nói rõ. Ảnh dịch tông không thay được một buổi
   chụp thật với người mẫu da sẫm. Nhưng nó cô lập ĐÚNG MỘT biến, nên chỗ sập ở trên là có thật
   và quy được về đúng nguyên nhân: một khoảng màu cố định.

Model `selfie_multiclass_256x256.tflite` (Apache-2.0, đi kèm mediapipe) phân 6 lớp:
    0 background   1 hair   2 body-skin   3 face-skin   4 clothes   5 others
Nó cho VỊ TRÍ — biết đâu là da mặt, đâu là tóc, đâu là cổ — mà không cần biết trước tông da.

Nhưng nó KHÔNG cho biên mềm dùng được: model chạy 256×256 bên trong, nên ở khổ xuất 8192px mỗi
ô của nó phủ ~32 px. Sợi tóc rủ xuống trán nằm gọn trong một ô. Vì vậy file này làm hai việc
tách bạch:
    * SEGMENTER cho CẤU TRÚC — biên nằm ở đâu, tính MỘT LẦN ở một khổ cố định.
    * GUIDED FILTER cho CHI TIẾT — kéo biên đó bám vào cạnh sáng-tối thật của ĐÚNG khổ đang cần.

=================================================================================================
HỢP ĐỒNG ĐỘ PHÂN GIẢI — PHẦN KHÓ NHẤT, VÀ LÀ RỦI RO LỚN NHẤT CỦA CẢ THAY ĐỔI NÀY
=================================================================================================
Người dùng duyệt ở 1600px rồi xuất ở 8192px. Một segmenter chạy ở hai khổ khác nhau cho ra HAI
MASK KHÁC NHAU — đo được: cùng một ảnh, cho model ăn ở 256px và ở 2048px thì IoU tại ngưỡng 0.5
chỉ còn 0.955–0.977. Tức là ảnh xuất ra khác ảnh vừa duyệt, và khác ở chỗ khó chịu nhất: đường
viền hàm. Đó chính là lỗi nặng nhất một app retouch có thể mắc (xem quy ước 2 trong `core.py`).

Cách chặn, theo đúng thứ tự:

    1. SEGMENTER LUÔN CHẠY Ở `WORK_LONG_EDGE`, bất kể người gọi đưa khổ nào. Thu nhỏ bằng
       INTER_AREA, giữ nguyên tỉ lệ khung hình (model bóp về vuông bên trong, nên đổi tỉ lệ
       khung hình là đổi thứ nó nhìn thấy).

    2. KẾT QUẢ SỐNG Ở TOẠ ĐỘ CHUẨN HOÁ. `SkinField` giữ nguyên lưới làm việc; `alpha()` trải
       toàn bộ lưới đó lên toàn bộ khung của người gọi. Không có pixel nào trong file này được
       hiểu là "pixel của ảnh gốc".

    3. TINH CHỈNH BIÊN BẰNG GUIDED FILTER, HỆ SỐ TÍNH Ở MỘT LƯỚI CỐ ĐỊNH KHÁC (`COEF_LONG_EDGE`).
       Đây là mấu chốt, và nó là bản "fast guided filter" của He & Sun 2015 dùng theo một cách
       hơi khác thường: thay vì lấy mẫu thưa theo một hệ số cố định, mình thu về một khổ CỐ ĐỊNH.
       Hệ quả: hai hệ số a, b được tính trên cùng một lưới 1024px ở cả preview lẫn export, từ
       cùng một ảnh dẫn đường đã thu nhỏ — nên chúng GIỐNG NHAU THEO CẤU TRÚC. Bước cuối
       `q = a·I + b` mới dùng luma ĐỦ NÉT của khổ đang cần, nên biên bám chi tiết thật ở cả hai
       nơi. Cấu trúc giống nhau vì xây ra thế, chi tiết khác nhau vì đó là điều mong muốn.

    4. BÁN KÍNH LÀ TỈ LỆ, KHÔNG BAO GIỜ LÀ SỐ PIXEL. Tỉ lệ so với cạnh dài, có trần theo IPD —
       lý do chọn cạnh dài chứ không phải IPD nằm ở `EDGE_RADIUS_LONG`, kèm bảng số. Một bán kính
       "40 px" là cách kinh điển để preview và export lệch nhau âm thầm.

ĐO ĐƯỢC, trên bốn ảnh mẫu: tính alpha ở 1600px, tính alpha ở 8192px, thu bản 8192 về 1600 rồi so.

    có hợp đồng (file này)        mean|Δ| ≤ 0.00085   p99|Δ| ≤ 0.0241   IoU@0.5 ≥ 0.9950
    không hợp đồng (đối chứng)    mean|Δ|   0.00242   p99|Δ|   0.0824   IoU@0.5   0.9831

Đối chứng là cách làm hiển nhiên mà ai cũng viết đầu tiên: cho segmenter ăn thẳng ảnh của người
gọi ở khổ của người gọi. Hợp đồng cắt mean|Δ| xuống 2.8–3.2 lần, p99 xuống 3.4–3.7 lần, và phần
diện tích lệch nhau (1 − IoU) xuống 2.9–3.4 lần.

NGƯỠNG CHẤP NHẬN ĐƯỢC: p99|Δ| ≤ 0.03. Alpha là hệ số nhân của một hiệu ứng đã bị `amount` của
slider nhân thêm lần nữa; lệch 0.03 trên 1% pixel xấu nhất, ở những pixel nằm ngay trên đường biên,
là dưới nửa bậc lượng tử của một kênh 8-bit sau khi qua `blend()` với bất kỳ `amount` nào ≤ 1.
Con số này không thể bằng 0 và không nên đặt mục tiêu bằng 0: phần dư còn lại đến từ chỗ luma
8192px có chi tiết mà luma 1600px không có, và bám vào chi tiết đó chính là việc mình thuê
guided filter làm.

=================================================================================================
CONFIDENCE CHỨ KHÔNG PHẢI CATEGORY — ĐO RỒI MỚI CHỌN
=================================================================================================
Task API cho hai đường ra. Đo trên bốn ảnh mẫu, chạy ở 512 rồi phóng lên 4096:

    output_category_mask      nhãn cứng 0..5, mỗi pixel MỘT số nguyên
    output_confidence_masks   6 mặt phẳng float, cộng lại đúng 1.0 — hậu nghiệm softmax thật

                                        category (cứng)      confidence (mềm)
    entropy vị trí cắt 0.5 mod 8         0.811 – 0.916        0.998 – 0.999
    độ gợn đường biên (median |Δ²|)      0.21 – 0.26 px       0.04 px
    bề rộng dải chuyển tiếp              31 – 46 px           164 – 284 px

Hàng đầu là hàng quyết định. Nó hỏi: vị trí biên có mang thông tin DƯỚI một ô của lưới làm việc
không? Nếu có, vị trí cắt rải đều trong ô và entropy tiến về 1. Confidence được 0.998 — biên của
nó là một đại lượng liên tục thật. Category chỉ được 0.81–0.92: vị trí biên bị hút về mép ô, vì
nhãn cứng đã VỨT phần lẻ đi trước khi mình kịp dùng. Phóng to lên rồi thì không lấy lại được —
ra đúng cái bậc thang mà người dùng nhìn thấy ở viền hàm.

Confidence còn có một tính chất mà category không có: nó nội suy được. Trung bình của hai nhãn
cứng 2 và 3 là 2.5, vô nghĩa. Trung bình của hai xác suất là một xác suất.

Giá phải trả: softmax của model KHÔNG bão hoà về 0 và 1. Đo ở khổ làm việc: bên trong mặt bám
quanh 0.916 (p50) với p99 = 0.922; bên ngoài p50 = 0.0167. Lấy thẳng làm alpha thì nền nhận 0.017
hiệu ứng — nhỏ nhưng phủ TOÀN ẢNH — còn giữa mặt chỉ nhận 0.92. Nên phải kéo giãn, và kéo ĐỐI
XỨNG quanh 0.5 (`CONF_LO`/`CONF_HI`) để không dịch chính cái đường biên vừa mất công lấy cho đúng.

=================================================================================================
CẢNH BÁO CHO NGƯỜI TÍCH HỢP: "FACE-SKIN" CỦA MODEL BAO GỒM CẢ MẮT, LÔNG MÀY VÀ MÔI
=================================================================================================
Tên lớp là "face-skin" nhưng model gán nó cho cả KHUÔN MẶT như một vùng, không phải cho riêng
phần da. Đo alpha trung bình bên trong từng đa giác landmark, trên bốn ảnh mẫu:

        môi 0.9993      mắt trái 0.9993     mắt phải 0.9998
        lông mày trái 0.9537                lông mày phải 0.9816

Tức là gần như phủ KÍN. `masks.skin()` VẪN PHẢI TRỪ đa giác mắt / lông mày / môi y như hiện tại.
Bỏ bước đó vì "segmenter lo rồi" là làm mịn thẳng vào lông mày, môi và hàng mi — ba chỗ người xem
nhìn đầu tiên, và là lý do bước trừ đó được viết hoa trong docstring của `masks.skin`.

Cái segmenter thay thế được là ĐƯỜNG VIỀN NGOÀI (face oval + lọc YCrCb + nới trán). Cái nó KHÔNG
thay thế được là cấu trúc bên trong khuôn mặt, vì nó không có nhãn nào cho mắt hay môi.

=================================================================================================
BODY-SKIN CÓ GỘP VÀO FACE-SKIN KHÔNG — KHÔNG, VÀ ĐÂY LÀ THAM SỐ
=================================================================================================
Cổ và ngực cũng là da, người sửa ảnh nhiều khi muốn. Nhưng mask MẶT tuyệt đối không được lặng lẽ
chứa chúng, vì hai lý do đo được:

  * Đường phân chia face-skin / body-skin của model chạy ĐÚNG dọc theo đường hàm — chính là đường
    biên mà cả file này sinh ra để lấy cho đúng. Gộp hai lớp là xoá nó đi.
  * Diện tích đổi quá nhiều để coi là chi tiết. Đo ở 1600px, diện tích alpha > 0.5:
        ảnh 1  0.346 → 0.626 (×1.81)      ảnh 3  0.131 → 0.416 (×3.18)
        ảnh 2  0.122 → 0.187 (×1.53)      ảnh 4  0.136 → 0.153 (×1.12)
    Mọi tham số theo IPD hiệu chỉnh cho khuôn mặt — bán kính vá mụn, cường độ dodge/burn — sẽ
    tràn xuống cổ và ngực với đúng cường độ dành cho má. Bên TRONG face oval thì gộp hay không
    gần như không đổi gì (0.948–0.984 so với 0.957–0.988), nên gộp chỉ mua thêm rủi ro.

Nên: `include_body=False` là mặc định, và `SkinField.body` phơi ra riêng để `masks.body_skin()`
sau này thay bộ lọc YCrCb của nó bằng thứ tốt hơn nếu muốn. Người gọi phải NÓI RA thì hai lớp
mới gộp.

=================================================================================================
HỎNG THÌ LÙI, KHÔNG BAO GIỜ NÉM LỖI
=================================================================================================
Thiếu file model, không có mặt, nhiều mặt, ảnh nghiêng, bàn tay che mặt, ảnh không phải chân dung —
mọi trường hợp đều phải ra một mask hợp lý hoặc ra `None` để người gọi lùi về mask hình học.
`segment()` và `skin_alpha()` KHÔNG ném lỗi ra ngoài; chúng trả `None`.

`None` chứ không phải mảng 0: mảng 0 là một câu trả lời SAI mà người gọi không phân biệt được với
"không có da ở đây", và nó sẽ lặng lẽ tắt toàn bộ retouch thay vì lùi về đường cũ.

=================================================================================================
QUAN HỆ VỚI `matting.py`
=================================================================================================
`matting.refine()` là tầng tinh chỉnh biên DÙNG CHUNG, làm việc trên MỘT mask bất kỳ và giới hạn
trong dải quanh biên. Bước tinh chỉnh trong file này KHÔNG thay thế nó và cũng không cạnh tranh:
nó tồn tại để `SkinField.alpha()` một mình đã đủ đóng hợp đồng độ phân giải, kể cả khi không ai
gọi `matting`. Hai đường ra, người tích hợp chọn một:

    alpha = field.alpha(shape, guide=bgr, ipd=ipd)    # tự tinh chỉnh, số đo hợp đồng ở trên
    alpha = matting.refine(field.alpha(shape), bgr, ipd)   # đưa mask VỊ TRÍ thô cho matting

Đường thứ hai hợp lệ và có thể tốt hơn ở chân tóc (matting thay hẳn độ dốc trong dải thay vì làm
mịn nó). Nhưng CÁC SỐ ĐO HỢP ĐỒNG Ở TRÊN KHÔNG ÁP DỤNG CHO NÓ — chúng đo đúng đường thứ nhất.
Đi đường thứ hai thì phải đo lại, vì `matting` chọn lưới hệ số theo `r_full / sub_px`, tức lưới
đó KHÔNG cùng khổ ở preview và export (đo trên ảnh mẫu: ~800 so với 1024).
"""

from __future__ import annotations

import threading
from dataclasses import dataclass
from pathlib import Path

import cv2
import numpy as np

from . import nha_model

MODEL = Path(__file__).resolve().parent.parent / "models" / "selfie_multiclass_256x256.tflite"

# Nhãn lớp của selfie_multiclass. Đặt tên vì `confidence_masks[3]` ở giữa một hàm là thứ không ai
# đọc lại được sau ba tháng.
BACKGROUND, HAIR, BODY_SKIN, FACE_SKIN, CLOTHES, OTHERS = range(6)

#: Khổ CỐ ĐỊNH mà segmenter luôn chạy — cạnh dài, pixel. Đây là điều 1 của hợp đồng độ phân giải.
#:
#: Vì sao 512 chứ không phải khổ của người gọi: model bóp ảnh về 256×256 bên trong, nên cho ăn
#: 8192px không mua thêm được thông tin nào — đo được, thời gian nhảy từ 138ms lên 901ms trong
#: khi diện tích face-skin chỉ đổi từ 0.3456 sang 0.3461 (0.14%).
#:
#: Vì sao không phải 256: mảng trả về ĐƯỢC LẤY MẪU LẠI về khổ đầu vào, nên khổ đầu vào quyết định
#: mình lấy được bao nhiêu của trường liên tục 256×256 đó. Với khung 3:2, cho ăn 256px cạnh dài
#: thì cạnh ngắn chỉ còn 171 — thấp hơn lưới của chính model, mất mẫu. 512 lấy dư ở cả hai chiều.
#: Đo bằng cách so với bản chạy ở 2048 rồi phóng về cùng khổ:
#:      L=256  mean|d|=0.0081  p99=0.210  IoU=0.955–0.977
#:      L=512  mean|d|=0.0042  p99=0.105  IoU=0.976–0.988   ← chọn
#:      L=768  mean|d|=0.0028  p99=0.070  IoU=0.983–0.993
#: Từ 512 lên 768 chỉ đổi IoU ~0.005 nhưng cấu trúc thô của model thì không đổi thêm — phần chênh
#: còn lại là chi tiết mà GUIDED FILTER lấy tốt hơn nhiều, và lấy ở đúng khổ người dùng đang nhìn.
WORK_LONG_EDGE = 512

#: Khổ CỐ ĐỊNH để tính hệ số guided filter — cạnh dài, pixel. Đây là điều 3 của hợp đồng.
#:
#: Preview 1600px và export 8192px đều thu ảnh dẫn đường về đúng khổ này trước khi tính a, b. Cùng
#: một lưới, cùng một ảnh dẫn đường ⇒ cùng một cặp hệ số. Khác biệt duy nhất còn lại nằm ở bước
#: `q = a·I + b`, nơi mỗi khổ dùng luma của chính nó — và đó chính là thứ mình MUỐN khác nhau.
#:
#: 1024 chọn theo giá: box filter ở 1024×683 mất ~7ms, ở 8192×5464 mất ~1.6s. Chạy đủ ở khổ gốc
#: là thêm 1.6s vào mỗi lần export mà không đổi lại được gì — a và b theo giả thiết của guided
#: filter vốn là trường TRƠN, tính ở lưới thưa rồi phóng lên là đúng tinh thần của nó.
COEF_LONG_EDGE = 1024

#: Hai đầu kéo giãn hậu nghiệm → alpha. ĐỐI XỨNG quanh 0.5 để điểm quyết định không xê dịch.
#: 0.92 là mức bão hoà đo được của softmax ở khổ làm việc (p99 nội vùng = 0.921–0.923); 0.08 là
#: ảnh gương của nó, và nó nuốt gọn nền (p95 ngoại vùng = 0.026–0.056).
CONF_LO, CONF_HI = 0.08, 0.92

#: Bán kính guided filter — TỈ LỆ, không bao giờ là pixel. Một bán kính "40 px" là cách kinh điển
#: để preview và export lệch nhau âm thầm.
#:
#: THEO CẠNH DÀI, KHÔNG THEO IPD — và đây là chỗ đi ngược trực giác của engine, nên phải nói rõ.
#: Bán kính này không phải một đại lượng giải phẫu. Nó là TẦM VỚI mà bộ lọc cần để kéo đường biên
#: từ chỗ segmenter đặt về chỗ đúng, nên nó phải bằng SAI SỐ CỦA SEGMENTER — mà sai số đó tính
#: theo lưới làm việc, tức theo khung hình, không theo mặt to hay nhỏ. 0.004 × 512 = 2.05 ô lưới:
#: đúng bằng độ bất định của biên, không hơn.
#:
#: Đo trên bốn ảnh, ở khổ xuất 8192, eps = 1e-3. `E` = mức bám cạnh thật (Σ|∇α|·|∇I| / Σ|∇α|),
#: `leak` = alpha rò ra vùng model chắc chắn không phải mặt (cách biên ≥3 ô lưới), `W` = bề rộng
#: dải chuyển tiếp tính theo % diện tích ảnh:
#:
#:      bán kính        E (4 ảnh)                leak (max)   W (ảnh 1)
#:      raw (không lọc) 0.152 0.179 0.152 0.208   0.00000       3.19%
#:      0.002 (16px)    0.343 0.375 0.343 0.482   0.00000       3.81%
#:      0.004 (33px)    0.376 0.399 0.386 0.520   0.00000       4.58%   ← chọn
#:      0.006 (49px)    0.383 0.395 0.403 0.523   0.00010       5.45%
#:      0.012 (98px)    0.384 0.366 0.424 0.501   0.00169       8.28%
#:
#: Bước nhảy nằm ở cột đầu: bật tinh chỉnh lên là E gấp 2.2–2.3 lần. Sau đó lãi rất mỏng còn giá
#: thì có thật — từ 0.006 trở lên `leak` bắt đầu khác 0 và lõi mask bắt đầu tụt khỏi 1.0, tức là
#: bộ lọc đã bắt đầu kéo mask ra ngoài mặt. 0.004 lấy 97–99% của E cực đại với leak vẫn đúng bằng
#: 0. Nhìn bằng mắt ở crop góc hàm cũng khớp: 0.008 trở lên là một vệt xám loang dọc quai hàm.
EDGE_RADIUS_LONG = 0.004

#: TRẦN theo IPD — không phải giá trị chính, mà là chốt chặn cho ảnh có khuôn mặt NHỎ.
#:
#: 0.004 cạnh dài là hợp lý khi mặt chiếm 11–21% khung (bốn ảnh mẫu). Nhưng ảnh toàn thân hay ảnh
#: nhóm thì IPD có thể chỉ còn 2% cạnh dài, và lúc đó 33px là 16% chiều rộng khuôn mặt — bộ lọc
#: sẽ trộn mũi với má. Trần này giữ bán kính không bao giờ vượt 6% IPD. Với bốn ảnh mẫu nó KHÔNG
#: chạm (102px và 56px so với 33px đang dùng); nó chỉ bắt đầu có tác dụng khi IPD < 6.7% cạnh dài.
EDGE_RADIUS_IPD_MAX = 0.06

#: eps của guided filter, đơn vị là (độ tương phản luma)². Ảnh dẫn đường ở thang 0..1 nên con số
#: này KHÔNG phụ thuộc độ phân giải — điều kiện bắt buộc, y như bán kính.
#:
#: 1e-3 ≈ cạnh 3% độ sáng mới được coi là cạnh. E gần như phẳng trên hai bậc độ lớn (0.4825 →
#: 0.4857 khi eps đi từ 1e-5 tới 5e-4), nên chọn theo tiêu chí KHÁC: vân da lọt vào alpha. Đo năng
#: lượng tần số cao của alpha trong phần lõi mask ở khổ xuất, nơi lẽ ra phải phẳng tuyệt đối:
#:      eps=1e-4 → 0.0150    eps=1e-3 → 0.0137    eps=3e-3 → 0.0116    eps=1e-2 → 0.0075
#: nhưng tới 1e-2 thì E đã tụt 3%. 1e-3 là chỗ đổi được độ sạch mà chưa phải trả gì.
EDGE_EPS = 1e-3


# --------------------------------------------------------------------------------------
# Bộ tách vùng — nạp một lần, dùng lại
# --------------------------------------------------------------------------------------

_lock = threading.Lock()
_infer_lock = threading.Lock()
_segmenter = None
_load_failed = False


def _get_segmenter():
    """
    MediaPipe ImageSegmenter nạp model 16.4 MB và dựng đồ thị TFLite — tốn ~1s. Chỉ làm một lần.
    Có khoá vì pipeline có thể chạy nhiều ảnh song song. Cùng khuôn với `landmarks._get_detector`;
    hai cái giải cùng một bài toán nên nên trông giống nhau.

    KHÁC một điểm, và là điểm cố ý: hàm này KHÔNG ném lỗi khi thiếu model. `landmarks` được phép
    ném vì không có landmark thì không có gì để retouch cả. Ở đây thì có — mask hình học cũ vẫn
    chạy được. Nên thiếu model là một lần XUỐNG CẤP, không phải một lần hỏng. Cờ `_load_failed`
    để lần gọi thứ hai không phải trả lại 1s dựng đồ thị chỉ để thất bại y hệt.
    """
    global _segmenter, _load_failed
    if _segmenter is None and not _load_failed:
        with _lock:
            if _segmenter is None and not _load_failed:
                try:
                    from mediapipe.tasks import python as mpp
                    from mediapipe.tasks.python import vision
                    if not MODEL.exists():
                        raise FileNotFoundError(f"Thiếu model tách vùng: {MODEL}")
                    _segmenter = vision.ImageSegmenter.create_from_options(
                        vision.ImageSegmenterOptions(
                            # Bytes chứ không phải đường dẫn — cùng lý do V2 với landmarks.py:
                            # thư mục cài có dấu tiếng Việt làm tầng C mở file trượt trên Windows.
                            base_options=mpp.BaseOptions(model_asset_buffer=MODEL.read_bytes()),
                            running_mode=vision.RunningMode.IMAGE,
                            # Chỉ xin confidence. Nhãn cứng không dùng đến — xem phần
                            # "CONFIDENCE CHỨ KHÔNG PHẢI CATEGORY" ở đầu file.
                            output_confidence_masks=True,
                            output_category_mask=False))
                except Exception:
                    _load_failed = True
                    _segmenter = None
    return _segmenter


def is_available() -> bool:
    """
    Có dùng được segmenter không. Rẻ — chỉ hỏi hệ thống file, không dựng đồ thị.

    Sau một lần nạp hỏng thì trả False vĩnh viễn (đến khi `reset()`), để người gọi đi thẳng
    đường lùi thay vì thử lại mỗi ảnh.
    """
    return (not _load_failed) and MODEL.exists()


def reset() -> None:
    """
    Quên bộ tách vùng đã nạp và cờ hỏng.

    Có mặt vì `bootstrap.py` tải model lúc chạy: một tiến trình khởi động khi chưa có model sẽ
    kẹt ở `is_available() == False` cho tới khi khởi động lại, dù file đã về từ lâu.
    """
    global _segmenter, _load_failed
    with _lock:
        _segmenter = None
        _load_failed = False


# --------------------------------------------------------------------------------------
# Tiện ích nội bộ
# --------------------------------------------------------------------------------------


def _as_u8_rgb(bgr: np.ndarray) -> np.ndarray:
    """BGR uint8 hoặc float 0..1 → RGB uint8 liên tục trong bộ nhớ (mp.Image đòi vậy)."""
    if bgr.dtype != np.uint8:
        bgr = np.clip(bgr * 255.0 + 0.5, 0, 255).astype(np.uint8)
    if bgr.ndim == 2:
        bgr = cv2.cvtColor(bgr, cv2.COLOR_GRAY2BGR)
    return np.ascontiguousarray(cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB))


def _fit_long_edge(img: np.ndarray, long_edge: int) -> np.ndarray:
    """
    Đưa cạnh dài về đúng `long_edge`, GIỮ NGUYÊN tỉ lệ khung hình.

    Giữ tỉ lệ là bắt buộc chứ không phải cho đẹp: model bóp ảnh về 256×256 bên trong, nên đổi tỉ
    lệ khung hình là đổi hình dạng khuôn mặt mà nó nhìn thấy.

    Phóng TO cũng làm, không bỏ qua: ảnh nhỏ hơn khổ làm việc mà cho ăn nguyên bản thì model chạy
    ở một khổ khác, và hợp đồng "luôn cùng một khổ" gãy ngay ở trường hợp đầu tiên.
    """
    h, w = img.shape[:2]
    s = float(long_edge) / max(h, w)

    # CẠNH NGẮN LƯỢNG TỬ HOÁ THEO BỘI SỐ 8 — nếu không, hợp đồng độ phân giải RÒ MỘT PIXEL.
    #
    # Proxy và ảnh gốc có tỉ lệ khung hình KHÁC NHAU chút xíu, vì proxy được làm tròn về pixel
    # nguyên rồi. Đo trên đúng ảnh mẫu của dự án:
    #     5464×8192 (gốc)   tỉ lệ 0.666992  →  lưới 512×342
    #     1067×1600 (proxy) tỉ lệ 0.666875  →  lưới 512×341
    # Một pixel, nhưng nó nghĩa là preview và export chạy model trên HAI lưới khác nhau — và cả
    # file này tồn tại để chuyện đó không xảy ra. Không phải mọi tỉ lệ đều dính: đo 5 cặp thì 1
    # cặp lệch, đúng khi tỉ lệ đã làm tròn rơi qua bên kia mốc.
    #
    # Lượng tử 8 nuốt trọn sai lệch đó: hai tỉ lệ phải chênh hơn ~1.5% mới ra hai lưới khác nhau,
    # trong khi chênh do làm tròn proxy là dưới 0.02%. Chọn 8 vì nó cũng là bội số thân thiện với
    # phép resize và box filter ở dưới.
    q = 8
    short = max(q, int(round(min(h, w) * s / q)) * q)
    tw, th = (long_edge, short) if w >= h else (short, long_edge)
    if (tw, th) == (w, h):
        return img
    return cv2.resize(img, (tw, th),
                      interpolation=cv2.INTER_AREA if s < 1.0 else cv2.INTER_LINEAR)


def _smoothstep(x: np.ndarray) -> np.ndarray:
    t = np.clip(x, 0.0, 1.0)
    return (t * t * (3.0 - 2.0 * t)).astype(np.float32)


def _stretch(conf: np.ndarray) -> np.ndarray:
    """
    Hậu nghiệm softmax → alpha 0..1.

    Kéo giãn đối xứng quanh 0.5 rồi smoothstep. Đối xứng để 0.5 vẫn ánh xạ về 0.5: điểm quyết
    định của model là thứ cả file này dựng lên để lấy cho đúng, dịch nó đi là hỏng cả công.
    """
    return _smoothstep((conf - CONF_LO) / (CONF_HI - CONF_LO))


def _luma(guide) -> np.ndarray | None:
    """
    Ảnh dẫn đường → luma float32 thang 0..1, liên tục trong bộ nhớ. `None` nếu không dùng được.

    TRẢ None CHỨ KHÔNG NÉM. Bản trước gọi thẳng `cv2.cvtColor` trước mọi phép kiểm, nên một mảng
    rỗng, một mảng 1 chiều, hay số kênh lạ đều làm nó ném `cv2.error` — trên đúng đường mà
    `masks.skin` gọi. `masks.skin` có `try/except` nên app không chết, nhưng nó sẽ ÂM THẦM lùi về
    mask hình học cũ và không ai biết. Đó là kiểu hỏng tệ nhất: không báo gì cả.

    NaN/inf CŨNG BỊ CHẶN Ở ĐÂY. `_refine` chạy `box(g²) − mean(g)²`; một NaN duy nhất bị box
    filter lan ra cả bán kính kernel, và alpha trả về là NaN toàn cục. Ảnh EXR/TIFF float, hoặc
    một bước xử lý phía trên chia cho 0, là đủ để tạo ra nó.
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
    """Khổ của lưới hệ số guided filter cho một khung (h, w). Xem `COEF_LONG_EDGE`."""
    long_edge = max(h, w)
    c = min(COEF_LONG_EDGE, long_edge)
    scale = float(c) / long_edge
    return max(8, int(round(w * scale))), max(8, int(round(h * scale))), c


def _refine(conf: np.ndarray, guide: np.ndarray, radius_ratio: float,
            eps: float) -> np.ndarray:
    """
    Dựng alpha ở khổ của `guide`, biên bám vào cạnh thật của nó — guided filter (He et al. 2010),
    bản nhanh (He & Sun 2015) với LƯỚI HỆ SỐ CỐ ĐỊNH.

    VÌ SAO KHÔNG GỌI `core.guided`. Bản đó tính box filter ở khổ gốc: đo ở 8192×5464 mất 1.6s mỗi
    lần, và — quan trọng hơn — bán kính của nó là số pixel ở khổ gốc, nên preview và export chạy
    hai bộ lọc có bề rộng khác nhau tính theo tỉ lệ ảnh. Cả hai vấn đề biến mất khi hệ số được
    tính ở một lưới CỐ ĐỊNH:

        conf ─phóng lên─┐
                        ├─► a, b (lưới 1024) ─phóng lên khổ người gọi─► q = a·I + b
        I ────thu về────┘         ▲                                          ▲
                    giống hệt nhau ở preview và export        luma nét của CHÍNH khổ đó

    Giả thiết của guided filter là a và b TRƠN theo không gian (chúng là hệ số hồi quy tuyến tính
    cục bộ, không phải ảnh). Tính chúng ở lưới thưa rồi phóng lên là đúng tinh thần gốc, không
    phải cắt xén — He & Sun đo mất mát dưới ngưỡng nhìn thấy ở hệ số thưa 4×; ở đây export thưa 8×
    nhưng chi tiết vẫn về đủ qua `I` ở bước cuối.

    TRƯỜNG HẬU NGHIỆM ĐI THẲNG TỪ LƯỚI LÀM VIỆC (512) LÊN LƯỚI HỆ SỐ (1024), KHÔNG QUA KHỔ GỐC.
    Đây vừa là chỗ tiết kiệm lớn nhất — bỏ được một lần phóng 44.8 MP và một lần kéo giãn 44.8 MP,
    đo được 675ms → 90ms mỗi lần export — vừa là chỗ hợp đồng độ phân giải chặt thêm một nấc:
    `p` bây giờ được dựng trên CÙNG một lưới 1024 ở cả preview lẫn export, từ cùng một `conf`.
    Đường đi cũ (phóng lên 8192, kéo giãn, rồi thu về 1024 để tính hệ số) cho gần đúng kết quả đó
    nhưng qua hai phép lấy mẫu khác nhau ở hai khổ, tức là tự thêm sai khác vào đúng chỗ không nên.

    Kéo giãn ở 1024 chứ không ở 512: lưới hệ số mịn gấp đôi lưới làm việc, nên vị trí biên vẫn giữ
    được phần lẻ dưới một ô của segmenter — chính là thứ đo được entropy 0.998 ở đầu file. Kéo
    giãn ở 512 rồi mới nội suy là làm dốc sườn trước khi nội suy, và để lại vết gấp theo lưới 512.

    `radius_ratio` là tỉ lệ so với CẠNH DÀI CỦA KHỔ NGƯỜI GỌI. Nó được đổi sang pixel của lưới hệ
    số, nên cùng một ảnh ở 1600px và 8192px cho ra CÙNG một bán kính nguyên — đây là chỗ hợp đồng
    độ phân giải thật sự được đóng lại.
    """
    h, w = guide.shape[:2]
    cw, ch, c = _coef_grid(h, w)

    g_small = cv2.resize(guide, (cw, ch),
                         interpolation=cv2.INTER_AREA if cw < w else cv2.INTER_LINEAR)
    p_small = _stretch(cv2.resize(conf, (cw, ch), interpolation=cv2.INTER_LINEAR))

    # Bán kính ở LƯỚI HỆ SỐ. Sàn 1 để ảnh bé không rơi vào kernel 1×1 (guided filter suy biến
    # thành phép đồng nhất, tức là không tinh chỉnh gì).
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
class SkinField:
    """
    Kết quả segmenter ở LƯỚI LÀM VIỆC CỐ ĐỊNH — đây là dạng "toạ độ chuẩn hoá" của mask.

    Các mặt phẳng là hậu nghiệm softmax THÔ, chưa kéo giãn. Giữ thô vì mỗi người gọi kéo giãn
    theo kiểu khác nhau (gộp body hay không, chọn một mặt hay tất cả), mà kéo giãn hai lần thì
    méo. Hôm nay có bốn: `face`, `body`, `hair` và `clothes` (cái cuối có thể là None).

    Đối tượng này là thứ ĐÁNG CACHE: 138ms mỗi ảnh, không phụ thuộc slider, không phụ thuộc khổ
    người gọi. Một `Session`/`MaskCache` giữ một cái, rồi gọi `alpha()` bao nhiêu lần cũng được —
    `alpha()` chỉ còn resize và box filter ở lưới 1024.

    Lưới này KHÔNG mang ý nghĩa pixel của ảnh gốc. `alpha()` trải toàn bộ nó lên toàn bộ khung của
    người gọi, nên nó tương đương một hàm trên [0,1]×[0,1].
    """

    face: np.ndarray        # (h, w) float32 — hậu nghiệm lớp face-skin
    body: np.ndarray        # (h, w) float32 — lớp body-skin (cổ, ngực, tay)
    hair: np.ndarray        # (h, w) float32 — lớp hair; `strayhair` dùng làm prior, `contour` dùng cho hairline
    src_shape: tuple        # (H, W) của ảnh đã sinh ra trường này — chỉ để chẩn đoán
    #: Lớp VẢI (áo, khăn, bèo ren cổ áo). None khi model trả ít mặt phẳng hơn — người gọi phải
    #: coi None là "không biết", đừng suy ra "không có vải".
    #:
    #: Vì sao nó ở đây chứ không phải suy ra bằng hình học: detector tóc con cần biết đâu là vải
    #: để KHÔNG vá nếp gấp áo trắng thành "tóc bay" (xem `strayhair.BG_MAX_CLOTHES`). Trước bản
    #: này lớp clothes bị bỏ đi ngay tại `segment()` dù model vẫn trả về, nên tầng trên chỉ còn
    #: cách chặn theo toạ độ mặt-chuẩn — và trần đó phụ thuộc KHUNG HÌNH: cổ áo của ảnh bán thân
    #: nằm ở V ≥ 2.0 nhưng của ảnh cận (tì tay lên vai) leo tới V = 0.1, tức lọt trọn mọi trần
    #: hợp lý. Hậu nghiệm của model không phụ thuộc khung hình.
    clothes: np.ndarray | None = None
    #: Lớp OTHERS (mặt phẳng 6 của selfie_multiclass) — VẬT CẦM: chai lọ, son, cọ, phụ kiện.
    #: None khi model trả ít mặt phẳng hơn — "không biết", đừng suy ra "không có vật".
    #:
    #: Cùng số phận với `clothes` trước đây: model TRẢ VỀ mà `segment()` vứt đi, trong khi nó là
    #: bộ phân loại vật-cầm gần như hoàn hảo cho lớp bảo vệ bóp mặt — khảo sát 31/07 trên 43
    #: vùng khoanh tay / 8 ảnh: bắt vật 11/15, báo động nhầm 0/28 trên tay + tóc + nền
    #: (`engine/bench/OCCLUSION-AWARE-RESHAPE.md` §1.6). Lấy về là 0 ms — cùng một lần suy luận.
    others: np.ndarray | None = None

    @property
    def coverage(self) -> float:
        """
        Tỉ lệ diện tích được model coi là da mặt (ngưỡng 0.5).

        Người gọi dùng nó để quyết định có tin hay không: ảnh không phải chân dung, mặt quá nhỏ,
        hoặc mặt bị che gần hết đều rơi xuống gần 0, và lúc đó mask hình học cũ đáng tin hơn.
        Bốn ảnh mẫu cho 0.122–0.346.
        """
        return float((self.face > 0.5).mean())

    def _selected(self, include_body: bool, near) -> np.ndarray:
        """Mặt phẳng hậu nghiệm sau khi gộp/chọn, VẪN ở lưới làm việc."""
        conf = self.face if not include_body else np.clip(self.face + self.body, 0.0, 1.0)
        if near is None:
            return conf

        # NHIỀU MẶT TRONG MỘT ẢNH. Model chỉ có MỘT lớp face-skin, nên hai người trong khung ra
        # một mặt phẳng chung, còn engine thì xử lý từng khuôn mặt một. `near` là toạ độ CHUẨN
        # HOÁ (u, v) ∈ [0,1]² của khuôn mặt đang xét — thường là trung điểm hai mắt.
        #
        # Chọn theo thành phần liên thông chứ không cắt theo hộp: hộp bao quanh mặt này gần như
        # luôn liếm vào má người đứng cạnh khi hai người chụm đầu.
        h, w = conf.shape[:2]
        lab_n, lab = cv2.connectedComponents((conf > 0.5).astype(np.uint8), connectivity=8)
        if lab_n <= 1:
            return conf
        x = int(np.clip(round(near[0] * (w - 1)), 0, w - 1))
        y = int(np.clip(round(near[1] * (h - 1)), 0, h - 1))
        which = int(lab[y, x])
        if which == 0:
            # Điểm neo rơi vào chỗ model không cho là da mặt (mặt nghiêng gắt, kính râm to, tay
            # che). Không có căn cứ để chọn thành phần nào — trả nguyên, để người gọi cắt theo
            # viền mặt như cũ.
            return conf
        keep = (lab == which).astype(np.float32)
        # Làm mềm một pixel lưới làm việc: cắt cứng ở đây rồi phóng lên 8192 là một đường răng
        # cưa dài, đúng thứ cả file này sinh ra để tránh.
        keep = cv2.GaussianBlur(keep, (3, 3), 0, borderType=cv2.BORDER_REPLICATE)
        return conf * keep

    def alpha(self, shape: tuple, *, guide: np.ndarray | None = None,
              include_body: bool = False, near=None, ipd: float | None = None,
              radius_long: float = EDGE_RADIUS_LONG,
              radius_ipd_max: float = EDGE_RADIUS_IPD_MAX,
              eps: float = EDGE_EPS) -> np.ndarray:
        """
        Alpha float32 0..1 ở khổ `shape` = (H, W) của người gọi.

        `guide`  ảnh ở ĐÚNG khổ đó (BGR hoặc luma, uint8 hoặc float 0..1). Không có thì bỏ qua
                 bước tinh chỉnh biên và alpha chỉ mềm theo lưới làm việc — dùng được nhưng biên
                 sẽ nhoè ở khổ lớn.
        `ipd`    khoảng cách hai đồng tử TÍNH BẰNG PIXEL CỦA `shape`. Chỉ dùng làm TRẦN cho bán
                 kính tinh chỉnh, xem `EDGE_RADIUS_IPD_MAX`. Không có cũng chạy đúng.
        `near`   (u, v) ∈ [0,1]² — chọn riêng một khuôn mặt khi ảnh có nhiều người.

        THỨ TỰ CÁC BƯỚC LÀ CÓ CHỦ Ý: nội suy trường hậu nghiệm TRƯỚC, kéo giãn SAU. Kéo giãn
        trước là làm dốc sườn rồi mới nội suy, và nội suy tuyến tính một sườn dốc thì để lại đúng
        vết gấp khúc theo lưới làm việc. Nội suy trường trơn rồi mới làm dốc thì vị trí biên giữ
        được phần lẻ dưới một ô lưới — chính là thứ đo được entropy 0.998 ở đầu file. Khi có tinh
        chỉnh thì việc đó xảy ra ở lưới hệ số 1024 (xem `_refine`), không phải ở khổ gốc.
        """
        # Sàn 1: khổ 0 pixel làm `cv2.resize` ném lỗi, và một tấm ảnh lạ trong lô không được phép
        # làm hỏng cả lô. Mảng 1×1 vô dụng nhưng hợp lệ.
        h, w = max(1, int(shape[0])), max(1, int(shape[1]))
        conf = self._selected(include_body, near)

        if guide is None:
            return _stretch(cv2.resize(conf, (w, h), interpolation=cv2.INTER_LINEAR))

        g = _luma(guide)
        if g is None:
            # Guide không dùng được. Trả alpha CHƯA tinh biên thay vì ném — vẫn đúng vị trí, chỉ
            # kém bám cạnh, và đó là suy giảm chứ không phải hỏng.
            return _stretch(cv2.resize(conf, (w, h), interpolation=cv2.INTER_LINEAR))
        if g.shape[:2] != (h, w):
            # Ảnh dẫn đường sai khổ là lỗi của người gọi, nhưng ném lỗi ở đây thì một tấm ảnh lạ
            # làm hỏng cả lô. Đưa về đúng khổ rồi chạy tiếp: kém nét hơn, không sai chỗ.
            g = cv2.resize(g, (w, h), interpolation=cv2.INTER_LINEAR)

        # Bán kính = tỉ lệ so với cạnh dài, có TRẦN theo IPD khi biết khuôn mặt. Cả hai đều là
        # tỉ lệ, nên cùng một ảnh ở 1600px và 8192px cho ra cùng một `ratio` — và `_refine` đổi
        # `ratio` sang pixel của lưới hệ số CỐ ĐỊNH, nên ra cùng một số nguyên.
        long_edge = max(h, w)
        ratio = float(radius_long)
        if ipd and ipd > 0:
            ratio = min(ratio, radius_ipd_max * float(ipd) / long_edge)
        # Trần 0.02: người gọi truyền nhầm một con số lớn thì bộ lọc kéo mask sang tận vai, và
        # cách hỏng đó im lặng. Sàn thì `_refine` tự lo bằng `max(1, ...)`.
        ratio = float(np.clip(ratio, 0.0, 0.02))
        return _refine(conf, g, ratio, eps)


# --------------------------------------------------------------------------------------
# Bề mặt công khai
# --------------------------------------------------------------------------------------


@nha_model.dung("segment")
def segment(bgr: np.ndarray) -> SkinField | None:
    """
    Chạy segmenter MỘT LẦN ở khổ làm việc cố định. Trả `SkinField`, hoặc `None` nếu không chạy
    được vì bất cứ lý do gì.

    Đây là phần ĐẮT và phụ thuộc ẢNH: đo trên máy dev là 138ms, không đổi theo khổ đầu vào (vì
    khổ đầu vào luôn bị đưa về `WORK_LONG_EDGE`). Nó thuộc về `MaskCache`/`Session`, không thuộc
    về đường đi của một lần kéo slider.

    KHÔNG NÉM LỖI. Thiếu model, ảnh rỗng, ảnh một kênh, mediapipe đổi API — tất cả ra `None`, và
    người gọi lùi về mask hình học.
    """
    if bgr is None or bgr.size == 0 or bgr.ndim < 2:
        return None
    seg = _get_segmenter()
    if seg is None:
        return None
    try:
        import mediapipe as mp

        small = _fit_long_edge(bgr, WORK_LONG_EDGE)
        image = mp.Image(image_format=mp.ImageFormat.SRGB, data=_as_u8_rgb(small))
        # Khoá quanh CHÍNH lần suy luận, không chỉ quanh lúc dựng. Task API ở chế độ IMAGE chạy
        # đồng bộ trên một đồ thị dùng chung; hai luồng gọi cùng lúc trên cùng một instance là
        # hành vi không được bảo đảm. 138ms một ảnh, tranh khoá ở đây không đáng kể so với rủi ro.
        with _infer_lock:
            res = seg.segment(image)

        masks = list(getattr(res, "confidence_masks", None) or [])
        if len(masks) <= FACE_SKIN:
            return None

        def plane(i: int) -> np.ndarray:
            v = masks[i].numpy_view()
            v = v[..., 0] if v.ndim == 3 else v
            # `np.array(..., copy=True)` chứ KHÔNG phải `np.ascontiguousarray`. `numpy_view()`
            # trả một VIEW vào bộ đệm C++ của mediapipe, và bộ đệm đó được cấp phát lại/ghi đè ở
            # lần `segment()` sau. `ascontiguousarray` trên mảng vốn đã liên tục và đúng dtype thì
            # KHÔNG sao chép — nó trả về chính mảng cũ, nên `SkinField` sẽ trỏ vào vùng nhớ đã
            # chết. Đây không phải giả định: `Session` giữ một field cho preview rồi chạy
            # `segment()` lần nữa cho export, và lúc đó field preview biến thành rác — đo được
            # IoU giữa hai mask tụt từ 0.996 xuống 0.000.
            return np.array(v, dtype=np.float32, copy=True, order="C")

        return SkinField(face=plane(FACE_SKIN), body=plane(BODY_SKIN), hair=plane(HAIR),
                         src_shape=tuple(bgr.shape[:2]),
                         # Lấy nếu model có; bản cũ/lạ trả ít mặt phẳng hơn thì để None chứ
                         # không dựng một mặt phẳng zero — zero nghĩa là "chắc chắn không có
                         # vải/vật", và đó là điều duy nhất ở đây mình không được phép khẳng định.
                         clothes=(plane(CLOTHES) if len(masks) > CLOTHES else None),
                         others=(plane(OTHERS) if len(masks) > OTHERS else None))
    except Exception:
        return None


def skin_alpha(bgr: np.ndarray, *, guide: np.ndarray | None = None,
               include_body: bool = False, near=None, ipd: float | None = None,
               refine: bool = True, radius_long: float = EDGE_RADIUS_LONG,
               radius_ipd_max: float = EDGE_RADIUS_IPD_MAX,
               eps: float = EDGE_EPS) -> np.ndarray | None:
    """
    Alpha DA MẶT float32 0..1, ở đúng khổ của `bgr`. `None` nếu segmenter không dùng được.

    Đường tiện lợi cho người gọi chỉ có một ảnh và không cần cache. Ai gọi nhiều lần trên cùng một
    ảnh thì phải dùng `segment()` một lần rồi `SkinField.alpha()` nhiều lần — nếu không thì trả
    lại 138ms cho MỖI lần kéo slider, và đó là toàn bộ lý do `MaskCache` tồn tại.

    `guide` mặc định là chính `bgr` (đúng khổ theo định nghĩa). Đặt `refine=False` để lấy alpha
    thô chưa bám cạnh — chỉ dùng khi cần so sánh hoặc chẩn đoán.
    """
    field = segment(bgr)
    if field is None:
        return None
    return field.alpha(bgr.shape[:2],
                       guide=(guide if guide is not None else bgr) if refine else None,
                       include_body=include_body, near=near, ipd=ipd,
                       radius_long=radius_long, radius_ipd_max=radius_ipd_max, eps=eps)


# Vào sổ nhả-khi-rảnh (HM-AI-13) — dùng lại `reset()` sẵn có, xem `nha_model.py`.
nha_model.khai("segment", reset, lambda: _segmenter is not None)
